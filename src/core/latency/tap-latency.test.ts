import { describe, expect, it } from 'vitest';
import { estimateTapLatency, latencyVerdict } from './tap-latency';

const clicks = (n: number, period = 750, start = 1000) => Array.from({ length: n }, (_, i) => start + i * period);

describe('estimateTapLatency (딸깍 소리에 맞춰 누르기 → 터치에서 소리까지 지연)', () => {
  it('모든 탭이 70ms 늦으면 70ms', () => {
    const c = clicks(12);
    const r = estimateTapLatency(c, c.map((t) => t + 70), 750);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.latencyMs).toBe(70);
  });

  it('첫 2번은 박자를 잡는 중이라 빼고, 튀는 값(놓침·두 번 누름)은 버린 중앙값', () => {
    const c = clicks(12);
    const taps = c.map((t, i) => t + (i < 2 ? 250 : 60 + (i % 3) * 5));
    taps[7] = c[7]! + 280; // 한 번 늦게 누름
    const r = estimateTapLatency(c, taps, 750);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.latencyMs).toBeGreaterThanOrEqual(60);
      expect(r.latencyMs).toBeLessThanOrEqual(70);
      expect(r.used).toBe(9); // 12 - 앞 2 - 튄 값 1
    }
  });

  it('소리보다 먼저 눌러도(음수) 그대로 반영', () => {
    const c = clicks(10);
    const r = estimateTapLatency(c, c.map((t) => t - 20), 750);
    expect(r.ok && r.latencyMs).toBe(-20);
  });

  it('탭이 너무 적거나 들쭉날쭉하면 다시 해 보라고', () => {
    const c = clicks(10);
    expect(estimateTapLatency(c, c.slice(0, 4).map((t) => t + 50), 750)).toEqual({ ok: false, reason: 'few' });
    const messy = c.map((t, i) => t + [0, 200, -150, 260, -240, 120, -100, 280, -200, 90][i]!);
    expect(estimateTapLatency(c, messy, 750)).toEqual({ ok: false, reason: 'unsteady' });
  });

  it('블루투스처럼 300ms를 넘는 지연도 다음 박으로 착각하지 않음 (리뷰 H1)', () => {
    const c = clicks(12);
    for (const lat of [310, 400, 550]) {
      const r = estimateTapLatency(c, c.map((t) => t + lat), 750);
      expect([lat, r.ok && r.latencyMs]).toEqual([lat, lat]);
    }
  });

  it('박보다 150ms 넘게 먼저 누른 탭은 그 박이 아니라 앞 박의 늦은 탭으로 보지도 않고 버림', () => {
    const c = clicks(10);
    const taps = [...c.map((t) => t + 50), c[5]! - 200];
    const r = estimateTapLatency(c, taps, 750);
    expect(r.ok && r.latencyMs).toBe(50);
  });

  it('같은 박에 두 번 누르면 가까운 하나만, 나머지는 다른 박에 쓰지 않음', () => {
    const c = clicks(10);
    const taps = [...c.map((t) => t + 60), c[4]! + 90];
    const r = estimateTapLatency(c, taps, 750);
    expect(r.ok && r.latencyMs).toBe(60);
  });

  it('창 경계: 정확히 -150ms는 포함, 주기-150ms는 다음 박 쪽', () => {
    const c = clicks(10);
    const r1 = estimateTapLatency(c, c.map((t) => t - 150), 750);
    expect(r1.ok && r1.latencyMs).toBe(-150);
  });
});

describe('latencyVerdict', () => {
  it('50ms 이하 좋음, 80ms 이하 보통, 그 위 늦음', () => {
    expect(latencyVerdict(45)).toBe('good');
    expect(latencyVerdict(70)).toBe('fair');
    expect(latencyVerdict(120)).toBe('slow');
  });
});
