import { describe, expect, it } from 'vitest';
import { cubicBezier } from './tween';

describe('cubicBezier (모션 토큰 이징을 JS 보간에 그대로)', () => {
  it('양 끝은 0과 1', () => {
    const e = cubicBezier([0, 0, 0.2, 1]);
    expect(e(0)).toBe(0);
    expect(e(1)).toBe(1);
  });
  it('linear(0,0,1,1)은 항등', () => {
    const e = cubicBezier([0, 0, 1, 1]);
    for (const t of [0.1, 0.37, 0.8]) expect(e(t)).toBeCloseTo(t, 3);
  });
  it('ease-enter(0,0,0.2,1)는 앞이 빠름 — 중간에서 이미 절반 넘게', () => {
    const e = cubicBezier([0, 0, 0.2, 1]);
    expect(e(0.5)).toBeGreaterThan(0.75);
    // 단조 증가
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const v = e(i / 20);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});
