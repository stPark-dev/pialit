/** 두 시계의 차이(네이티브 − 웹, ms): 왕복이 가장 짧았던 샘플에서 "보낸 시각과 받은 시각의 중간 = 네이티브가 잰 시각"으로 본다 */
export interface ClockSample {
  readonly sent: number;
  readonly received: number;
  readonly nativeMs: number;
}

/** @returns offsetMs 네이티브 − 웹, rttMs 그 샘플의 왕복 시간 (오프셋 오차는 최대 rtt/2 — 왕복이 비대칭일 수 있어서) */
export function clockOffsetMs(samples: readonly ClockSample[]): { offsetMs: number; rttMs: number } {
  if (samples.length === 0) throw new Error('시계 맞춤 샘플이 없습니다');
  const best = samples.reduce((a, b) => (b.received - b.sent < a.received - a.sent ? b : a));
  return { offsetMs: best.nativeMs - (best.sent + best.received) / 2, rttMs: best.received - best.sent };
}
