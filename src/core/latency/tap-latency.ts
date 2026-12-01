/**
 * 터치에서 소리까지 지연 측정 (리듬 게임식 보정): 일정한 딸깍 소리에 맞춰 누르게 하고,
 * "소리를 예약한 시각 → 탭이 들어온 시각"의 차이를 모은다. 사람은 들리는 소리에 맞춰 누르므로
 * 이 차이 ≈ 소리 출력 지연 + 터치 입력 지연 = 건반을 눌렀을 때 소리가 늦게 나는 정도.
 * 시각은 모두 같은 시계(ms, performance.now 기준).
 *
 * 한계: 사람은 일정한 박에 맞춰 소리보다 20~50ms 먼저 누르는 경향이 있고, 탭 시각(event.timeStamp)은
 * 메인 스레드·소리 예약 처리를 포함하지 않는다. 그래서 결과는 실제 지연보다 조금 작은 "대략적인 체감 지연"이다.
 */
export type TapLatency =
  | { readonly ok: true; readonly latencyMs: number; readonly spreadMs: number; readonly used: number }
  | { readonly ok: false; readonly reason: 'few' | 'unsteady' };

const WARMUP = 2; // 처음 두 박은 박자를 잡는 중
const MIN_USED = 5;
const MAX_SPREAD_MS = 60;
const OUTLIER_MIN_MS = 40;
/** 박보다 이만큼까지 먼저 누른 것은 그 박으로 본다 (사람이 미리 누르는 폭은 수십 ms). 나머지 창은 늦은 쪽 — 블루투스처럼 큰 지연도 다음 박으로 착각하지 않게 (리뷰 H1) */
const EARLY_MS = 150;

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export function estimateTapLatency(clickTimes: readonly number[], tapTimes: readonly number[], periodMs: number): TapLatency {
  const used = new Set<number>();
  const offsets: number[] = [];
  for (const click of clickTimes.slice(WARMUP)) {
    // 박 기준 [-150ms, 주기-150ms) 안에서 가장 가까운, 아직 안 쓴 탭
    let best = -1;
    tapTimes.forEach((t, i) => {
      const d = t - click;
      if (used.has(i) || d < -EARLY_MS || d >= periodMs - EARLY_MS) return;
      if (best < 0 || Math.abs(t - click) < Math.abs(tapTimes[best]! - click)) best = i;
    });
    if (best >= 0) {
      used.add(best);
      offsets.push(tapTimes[best]! - click);
    }
  }
  if (offsets.length < MIN_USED) return { ok: false, reason: 'few' };
  // 튀는 값(놓침·두 번 누름) 버리기: 중앙값에서 3×MAD(최소 40ms)보다 먼 값
  const med = median(offsets);
  const mad = median(offsets.map((o) => Math.abs(o - med)));
  const kept = offsets.filter((o) => Math.abs(o - med) <= Math.max(3 * mad, OUTLIER_MIN_MS));
  const spreadMs = 1.4826 * median(kept.map((o) => Math.abs(o - median(kept))));
  if (kept.length < MIN_USED || spreadMs > MAX_SPREAD_MS) return { ok: false, reason: 'unsteady' };
  return { ok: true, latencyMs: Math.round(median(kept)), spreadMs: Math.round(spreadMs), used: kept.length };
}

/** 피아노 연주 체감 기준: 50ms 이하 좋음, 80ms 이하 보통(조금 늦게 느껴질 수 있음), 그 위 늦음 */
export function latencyVerdict(ms: number): 'good' | 'fair' | 'slow' {
  return ms <= 50 ? 'good' : ms <= 80 ? 'fair' : 'slow';
}
