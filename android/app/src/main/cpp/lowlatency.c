/*
 * 저지연 딸깍 소리 (지연 측정 시험). AAudio 저지연(가능하면 독점) 스트림의 콜백에서
 * 예약된 시각(CLOCK_MONOTONIC ns)에 맞춰 짧은 딸깍 소리를 샘플 단위로 넣는다.
 * 웹 쪽 측정과 같은 기준: "예약 시각 = 그 소리를 렌더링에 넣는 시각" (출력 지연은 그 뒤에 더해짐).
 * 콜백 지터(최대 약 1 burst)만큼 클릭 시각이 흔들릴 수 있다 — 측정 오차 범위.
 *
 * 스레드: 예약은 Java(쓰기 1개) → 콜백(읽기 1개). 이중 버퍼 + 세대 번호로 공개해 데이터 경쟁이 없다.
 */
#include <jni.h>
#include <aaudio/AAudio.h>
#include <math.h>
#include <stdatomic.h>
#include <stdbool.h>
#include <stdio.h>
#include <time.h>

#define MAX_CLICKS 64
#define CLICK_MAX_FRAMES 4800 /* 40ms @ 120kHz 여유 */

static AAudioStream *g_stream = NULL;
static int32_t g_rate = 48000;
static atomic_bool g_disconnected = false;

/* 예약 이중 버퍼: Java가 비어 있는 쪽에 쓰고 세대를 올려 공개 */
static int64_t g_buf[2][MAX_CLICKS];
static int g_bufCount[2];
static atomic_uint g_gen = 0;

/* 콜백 전용 상태 (콜백 스레드만 읽고 씀) */
static unsigned g_seenGen = 0;
static int g_next = 0;
static int32_t g_clickPos = -1;

/* 딸깍 파형 표 (스트림을 열 때 한 번 만든다) */
static float g_click[CLICK_MAX_FRAMES];
static int32_t g_clickLen = 0;

static int64_t now_ns(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (int64_t)t.tv_sec * 1000000000LL + t.tv_nsec;
}

static void build_click(void) {
  g_clickLen = g_rate / 25; /* 40ms */
  if (g_clickLen > CLICK_MAX_FRAMES) g_clickLen = CLICK_MAX_FRAMES;
  for (int32_t i = 0; i < g_clickLen; i++) {
    const float env = expf(-(float)i / (g_rate * 0.008f));
    g_click[i] = 0.5f * env * sinf(2.f * (float)M_PI * 1100.f * (float)i / (float)g_rate);
  }
}

static aaudio_data_callback_result_t on_audio(AAudioStream *s, void *user, void *data, int32_t frames) {
  (void)s;
  (void)user;
  float *out = (float *)data;
  const unsigned gen = atomic_load_explicit(&g_gen, memory_order_acquire);
  if (gen != g_seenGen) { /* 새 예약 */
    g_seenGen = gen;
    g_next = 0;
  }
  const int64_t *targets = g_buf[gen & 1];
  const int count = g_bufCount[gen & 1];
  const int64_t t0 = now_ns();
  /* 이 버퍼 안에서 다음 클릭이 시작할 프레임 (버퍼마다 한 번 계산) */
  int32_t startAt = -1;
  if (g_next < count) {
    const int64_t d = targets[g_next] - t0;
    if (d < (int64_t)frames * 1000000000LL / g_rate) startAt = d <= 0 ? 0 : (int32_t)(d * g_rate / 1000000000LL);
  }
  for (int32_t i = 0; i < frames; i++) {
    if (i == startAt) {
      g_clickPos = 0;
      g_next++;
    }
    float v = 0.f;
    if (g_clickPos >= 0) {
      v = g_click[g_clickPos];
      if (++g_clickPos >= g_clickLen) g_clickPos = -1;
    }
    out[i] = v;
  }
  return AAUDIO_CALLBACK_RESULT_CONTINUE;
}

/* 이어폰 분리·경로 변경 등으로 끊기면 표시만 한다 (콜백 안에서 닫으면 안 됨) */
static void on_error(AAudioStream *s, void *user, aaudio_result_t err) {
  (void)s;
  (void)user;
  if (err == AAUDIO_ERROR_DISCONNECTED) atomic_store(&g_disconnected, true);
}

static void close_stream(void) {
  if (!g_stream) return;
  AAudioStream_requestStop(g_stream);
  AAudioStream_close(g_stream);
  g_stream = NULL;
  g_clickPos = -1;
}

JNIEXPORT jstring JNICALL Java_io_github_stparkdev_pialit_LowLatencyClickPlugin_nativeStart(JNIEnv *env, jobject self) {
  (void)self;
  char info[320];
  if (g_stream && (atomic_load(&g_disconnected) || AAudioStream_getState(g_stream) == AAUDIO_STREAM_STATE_DISCONNECTED)) close_stream();
  if (!g_stream) {
    atomic_store(&g_disconnected, false);
    AAudioStreamBuilder *b = NULL;
    if (AAudio_createStreamBuilder(&b) != AAUDIO_OK) return (*env)->NewStringUTF(env, "{\"error\":\"builder\"}");
    AAudioStreamBuilder_setPerformanceMode(b, AAUDIO_PERFORMANCE_MODE_LOW_LATENCY);
    AAudioStreamBuilder_setSharingMode(b, AAUDIO_SHARING_MODE_EXCLUSIVE);
    AAudioStreamBuilder_setFormat(b, AAUDIO_FORMAT_PCM_FLOAT);
    AAudioStreamBuilder_setChannelCount(b, 1);
    AAudioStreamBuilder_setDataCallback(b, on_audio, NULL);
    AAudioStreamBuilder_setErrorCallback(b, on_error, NULL);
    aaudio_result_t r = AAudioStreamBuilder_openStream(b, &g_stream);
    AAudioStreamBuilder_delete(b);
    if (r != AAUDIO_OK) {
      g_stream = NULL;
      snprintf(info, sizeof info, "{\"error\":\"open %d\"}", r);
      return (*env)->NewStringUTF(env, info);
    }
    g_rate = AAudioStream_getSampleRate(g_stream);
    build_click();
    AAudioStream_setBufferSizeInFrames(g_stream, AAudioStream_getFramesPerBurst(g_stream) * 2);
    r = AAudioStream_requestStart(g_stream);
    if (r != AAUDIO_OK) {
      close_stream();
      snprintf(info, sizeof info, "{\"error\":\"start %d\"}", r);
      return (*env)->NewStringUTF(env, info);
    }
  }
  snprintf(info, sizeof info,
           "{\"sampleRate\":%d,\"framesPerBurst\":%d,\"bufferFrames\":%d,\"exclusive\":%s,\"lowLatency\":%s,\"xruns\":%d}",
           g_rate, AAudioStream_getFramesPerBurst(g_stream), AAudioStream_getBufferSizeInFrames(g_stream),
           AAudioStream_getSharingMode(g_stream) == AAUDIO_SHARING_MODE_EXCLUSIVE ? "true" : "false",
           AAudioStream_getPerformanceMode(g_stream) == AAUDIO_PERFORMANCE_MODE_LOW_LATENCY ? "true" : "false",
           AAudioStream_getXRunCount(g_stream));
  return (*env)->NewStringUTF(env, info);
}

JNIEXPORT jlong JNICALL Java_io_github_stparkdev_pialit_LowLatencyClickPlugin_nativeNow(JNIEnv *env, jobject self) {
  (void)env;
  (void)self;
  return now_ns();
}

/* 예약 공개: 콜백이 읽지 않는 쪽 버퍼에 쓰고 세대를 올린다 (Java 호출은 한 스레드씩) */
JNIEXPORT void JNICALL Java_io_github_stparkdev_pialit_LowLatencyClickPlugin_nativeSchedule(JNIEnv *env, jobject self, jlongArray targets) {
  (void)self;
  jsize n = (*env)->GetArrayLength(env, targets);
  if (n > MAX_CLICKS) n = MAX_CLICKS;
  const unsigned gen = atomic_load_explicit(&g_gen, memory_order_relaxed) + 1;
  (*env)->GetLongArrayRegion(env, targets, 0, n, (jlong *)g_buf[gen & 1]);
  g_bufCount[gen & 1] = n;
  atomic_store_explicit(&g_gen, gen, memory_order_release);
}

/* AAudio가 추정한 출력 지연(ms): 마지막으로 쓴 프레임이 스피커에 나갈 때까지. 알 수 없으면 -1 */
JNIEXPORT jdouble JNICALL Java_io_github_stparkdev_pialit_LowLatencyClickPlugin_nativeLatencyMs(JNIEnv *env, jobject self) {
  (void)env;
  (void)self;
  if (!g_stream) return -1;
  int64_t pos = 0, t = 0;
  if (AAudioStream_getTimestamp(g_stream, CLOCK_MONOTONIC, &pos, &t) != AAUDIO_OK) return -1;
  const int64_t written = AAudioStream_getFramesWritten(g_stream);
  const int64_t writeTime = t + (written - pos) * 1000000000LL / g_rate;
  return (double)(writeTime - now_ns()) / 1e6;
}

JNIEXPORT void JNICALL Java_io_github_stparkdev_pialit_LowLatencyClickPlugin_nativeStop(JNIEnv *env, jobject self) {
  (void)env;
  (void)self;
  close_stream();
}
