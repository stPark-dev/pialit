import { describe, expect, it } from 'vitest';
import { keyboardLayout, keyRect, isBlackKey } from './layout';

describe('keyboardLayout', () => {
  it('88건반: 흰 건반 52개, 검은 건반 36개, 폭을 정확히 채움', () => {
    const l = keyboardLayout(21, 108, 1040);
    expect(l.keys.filter((k) => !k.black)).toHaveLength(52);
    expect(l.keys.filter((k) => k.black)).toHaveLength(36);
    expect(l.whiteWidth).toBeCloseTo(20);
    const last = l.keys.filter((k) => !k.black).at(-1)!;
    expect(last.x + last.width).toBeCloseTo(1040);
  });
  it('범위 양 끝이 검은 건반이면 흰 건반까지 넓힘', () => {
    const l = keyboardLayout(61, 70, 300);
    expect(l.low).toBe(60);
    expect(l.high).toBe(71);
  });
  it('흰 건반은 겹치지 않고 연속, 검은 건반은 양옆 흰 건반 경계 위에 놓이고 서로 겹치지 않음', () => {
    const l = keyboardLayout(48, 84, 700);
    const whites = l.keys.filter((k) => !k.black);
    for (let i = 1; i < whites.length; i++) expect(whites[i]!.x).toBeCloseTo(whites[i - 1]!.x + whites[i - 1]!.width);
    const blacks = l.keys.filter((k) => k.black);
    for (const b of blacks) {
      const left = keyRect(l, b.midi - 1)!;
      const boundary = left.x + left.width;
      expect(b.x).toBeLessThan(boundary);
      expect(b.x + b.width).toBeGreaterThan(boundary);
    }
    for (let i = 1; i < blacks.length; i++) expect(blacks[i]!.x).toBeGreaterThanOrEqual(blacks[i - 1]!.x + blacks[i - 1]!.width);
  });
  it('범위 밖 음은 null', () => {
    expect(keyRect(keyboardLayout(60, 72, 200), 30)).toBeNull();
  });
  it('isBlackKey', () => {
    expect(isBlackKey(61)).toBe(true);
    expect(isBlackKey(60)).toBe(false);
  });
  it('잘못된 범위 거부', () => {
    expect(() => keyboardLayout(72, 60, 100)).toThrow();
    expect(() => keyboardLayout(60, 72, 0)).toThrow();
  });
});
