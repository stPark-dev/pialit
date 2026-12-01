/**
 * 소리 지연 측정 (설정): 딸깍 소리 12번에 맞춰 버튼을 누르면 "터치에서 소리까지"의 대략적인 체감 지연을 잰다.
 * 화면에는 박자 표시를 하지 않는다 — 눈으로 맞추면 소리가 아니라 화면 지연을 재게 된다.
 * 결과는 실제보다 조금 작게 나올 수 있다 (사람은 박보다 약간 먼저 누름, src/core/latency/tap-latency.ts).
 */
import { useEffect, useRef, useState } from 'react';
import { useSession } from './session-context';
import { estimateTapLatency, latencyVerdict, type TapLatency } from '../core/latency/tap-latency';
import { setLatencyResult } from './device-prefs';
import { cancelNativeClicks, nativeClickAvailable, nativeOutputMs, nativeProbeClicks, stopNativeClicks, type NativeProbe } from '../adapters/audio/native-click';
import { Segmented } from './motion/Segmented';

const COUNT = 12;
const PERIOD_SEC = 0.75;
/** 끝난 직후 습관적으로 한 번 더 눌러 바로 다시 시작되지 않게 */
const RESTART_GUARD_MS = 700;

const VERDICT_TEXT = {
  good: '연주하기에 충분히 빨라요',
  fair: '조금 늦게 느껴질 수 있어요',
  slow: '늦게 느껴져요 — 블루투스 이어폰이면 유선이나 폰 스피커로 다시 재 보세요',
} as const;

type Phase = 'idle' | 'starting' | 'running' | 'done' | 'error';

export function LatencyTest({ onSaved }: { onSaved: (ms: number, path: 'web' | 'native') => void }) {
  const session = useSession();
  const [phase, setPhase] = useState<Phase>('idle');
  const [taps, setTaps] = useState(0);
  const [result, setResult] = useState<TapLatency | null>(null);
  const [guard, setGuard] = useState(false);
  // 안드로이드 앱에서만: 같은 측정을 네이티브 저지연 소리(AAudio)로도 해 보고 비교 (시험)
  const canNative = nativeClickAvailable();
  const [path, setPath] = useState<'web' | 'native'>('web');
  const [nativeOut, setNativeOut] = useState<number | null>(null);
  const nativeProbe = useRef<NativeProbe | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const usedPath = useRef<'web' | 'native'>('web');
  const clicks = useRef<number[]>([]);
  const tapTimes = useRef<number[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const alive = useRef(true);
  const busy = useRef(false);

  // 창을 닫으면 남은 딸깍 소리와 타이머를 모두 정리 (리뷰 M3)
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      session.audio.cancelProbeClicks();
      if (canNative) void stopNativeClicks();
    };
  }, [session]);

  const start = async () => {
    if (busy.current || guard) return; // 중복 시작 방지 (리뷰 M4)
    busy.current = true;
    setPhase('starting');
    try {
      await session.audio.resume();
      if (!alive.current) return;
      tapTimes.current = [];
      setTaps(0);
      setResult(null);
      usedPath.current = path;
      nativeProbe.current = null;
      setNativeOut(null);
      setErrorText(null);
      if (path === 'native') {
        const probe = await nativeProbeClicks(COUNT, PERIOD_SEC);
        nativeProbe.current = probe;
        clicks.current = probe.clicks;
      } else {
        clicks.current = await session.audio.probeClicks(COUNT, PERIOD_SEC);
      }
      if (!alive.current) {
        session.audio.cancelProbeClicks();
        if (canNative) void cancelNativeClicks();
        return;
      }
      setPhase('running');
      const wait = clicks.current.at(-1)! + PERIOD_SEC * 1000 + 300 - performance.now();
      timer.current = setTimeout(() => void finish(), wait);
    } catch (e) {
      busy.current = false;
      if (canNative) void stopNativeClicks();
      if (alive.current) {
        setErrorText(e instanceof Error ? e.message : null);
        setPhase('error');
      }
    }
  };

  const finish = async () => {
    busy.current = false;
    if (!alive.current) return;
    // 네이티브: 출력 지연은 스트림이 자리 잡은 뒤(측정 끝)에 읽고, 스트림을 닫는다
    if (usedPath.current === 'native') {
      setNativeOut(await nativeOutputMs().catch(() => null));
      void stopNativeClicks();
      if (!alive.current) return;
    }
    const r = estimateTapLatency(clicks.current, tapTimes.current, PERIOD_SEC * 1000);
    setResult(r);
    setPhase('done');
    setGuard(true);
    timer.current = setTimeout(() => alive.current && setGuard(false), RESTART_GUARD_MS);
    if (r.ok) {
      const p = nativeProbe.current;
      setLatencyResult({
        ms: r.latencyMs,
        at: Date.now(),
        path: usedPath.current,
        ...(usedPath.current === 'native' && p ? { native: { exclusive: p.info.exclusive, bufferFrames: p.info.bufferFrames, rttMs: Math.round(p.rttMs * 10) / 10 } } : {}),
      });
      onSaved(r.latencyMs, usedPath.current);
    }
  };

  // event.timeStamp: 브라우저가 터치를 받은 시각. 주 손가락만 (멀티터치 중복 방지)
  const tap = (ts: number) => {
    if (phase !== 'running') return;
    tapTimes.current.push(ts);
    setTaps((n) => n + 1);
  };

  const isNative = usedPath.current === 'native';
  const outMs = isNative ? nativeOut : Math.round(session.audio.outputLatency() * 1000);
  const np = nativeProbe.current;
  const running = phase === 'running';
  return (
    <div className="flex flex-col gap-4 pb-3" data-testid="latency-test">
      {!running && <p className="text-label text-ink-muted">딸깍 소리 {COUNT}번에 맞춰 아래 버튼을 누르세요. 화면 말고 소리에 맞춰요.</p>}
      {!running && canNative && (
        <Segmented
          ariaLabel="소리 경로"
          value={path}
          onChange={setPath}
          options={[
            { id: 'web', label: '웹 오디오', testId: 'latency-path-web' },
            { id: 'native', label: '네이티브 (시험)', testId: 'latency-path-native' },
          ]}
        />
      )}
      {running && (
        <button
          type="button"
          className="flex h-40 w-full touch-none select-none items-center justify-center rounded-card bg-accent-weak text-title font-bold text-on-accent-weak"
          onPointerDown={(e) => e.isPrimary && tap(e.timeStamp)}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && (e.preventDefault(), tap(e.timeStamp))}
          autoFocus
          data-testid="latency-tap"
        >
          소리에 맞춰 누르기 · {taps}
        </button>
      )}
      {/* 결과 알림 영역은 항상 그려 두어야 스크린리더가 바뀐 내용을 읽는다 (리뷰 L4) */}
      <div aria-live="polite" data-testid="latency-result">
        {phase === 'done' && result?.ok && (
          <>
            <p className="text-screen font-bold">약 {result.latencyMs}ms</p>
            <p className="text-body">{VERDICT_TEXT[latencyVerdict(result.latencyMs)]}</p>
            <p className="mt-1 text-label text-ink-muted">
              {isNative ? '네이티브 소리 · ' : ''}터치에서 소리까지 대략적인 체감 지연{outMs !== null && result.latencyMs >= outMs ? ` · 그중 소리 출력 ${outMs}ms(${isNative ? 'AAudio' : '브라우저'} 보고)` : ''} · 흔들림 ±{result.spreadMs}ms
            </p>
          </>
        )}
        {phase === 'done' && result && !result.ok && (
          <p className="text-body text-review">
            {result.reason === 'few' ? '누른 횟수가 적어요. 소리마다 한 번씩 눌러 주세요' : '누른 간격이 고르지 않아요. 한 번 더 해 볼까요?'}
          </p>
        )}
        {phase === 'done' && result?.ok && isNative && np && (
          <p className="text-caption text-ink-muted" data-testid="latency-native-info">
            AAudio {np.info.exclusive ? '독점' : '공유'} · {np.info.lowLatency ? '저지연' : '일반'} 모드 · 버퍼 {Math.round((np.info.bufferFrames / np.info.sampleRate) * 1000)}ms · 시계 맞춤 오차 ±{(np.rttMs / 2).toFixed(1)}ms
          </p>
        )}
        {phase === 'error' && <p className="text-body text-err">✕ {errorText ?? '소리를 켜지 못했어요'}. 다시 시도해 주세요</p>}
      </div>
      {!running && (
        <button type="button" className="btn btn-primary btn-lg" disabled={phase === 'starting' || guard} onClick={() => void start()} data-testid="latency-start">
          {phase === 'done' || phase === 'error' ? '다시 재기' : phase === 'starting' ? '준비 중…' : '시작'}
        </button>
      )}
    </div>
  );
}
