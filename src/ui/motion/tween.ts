/** 작은 rAF 보간 (Motion의 animate() 전체 엔진을 번들에 넣지 않으려고) — 숫자 보간 전용 */

/** CSS cubic-bezier(x1, y1, x2, y2)와 같은 이징 함수 */
export function cubicBezier([x1, y1, x2, y2]: readonly [number, number, number, number]): (t: number) => number {
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // x(s) = t 인 s를 이분법으로 (단조 증가)
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid;
      else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}

/** from → to 를 duration(ms) 동안 보간하며 onUpdate. 반환 함수로 취소 */
export function tween(from: number, to: number, durationMs: number, ease: (t: number) => number, onUpdate: (v: number) => void): () => void {
  const t0 = performance.now();
  let raf = 0;
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / durationMs);
    onUpdate(from + (to - from) * ease(p));
    if (p < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
