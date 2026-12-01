import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DURATION, EASE, PRESS_SCALE, SPRING, cssDuration } from './tokens';

const css = readFileSync('src/styles/app.css', 'utf8');
const cssVar = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim();

describe('모션 토큰 (DESIGN.md §5.4.1) — CSS 변수와 JS 프리셋이 같은 값', () => {
  it('지속시간 7단계', () => {
    expect(DURATION).toEqual({ instant: 0, fast: 100, quick: 150, normal: 220, smooth: 300, slow: 450, achievement: 600 });
    for (const [k, ms] of Object.entries(DURATION)) expect([k, cssVar(`motion-${k}`)]).toEqual([k, `${ms}ms`]);
  });
  it('이징 3종', () => {
    expect(EASE).toEqual({ standard: [0.2, 0, 0, 1], enter: [0, 0, 0.2, 1], exit: [0.4, 0, 1, 1] });
    for (const [k, v] of Object.entries(EASE)) expect([k, cssVar(`ease-${k}`)]).toEqual([k, `cubic-bezier(${v.join(', ')})`]);
  });
  it('누름 배율', () => {
    expect(PRESS_SCALE).toBe(0.97);
    expect(cssVar('press-scale')).toBe('0.97');
  });
  it('spring 프리셋 3종 (과한 바운스 없음: 감쇠비 ≥ 0.8)', () => {
    expect(SPRING.snappy).toMatchObject({ type: 'spring', stiffness: 500, damping: 35, mass: 0.7 });
    expect(SPRING.smooth).toMatchObject({ type: 'spring', stiffness: 320, damping: 32, mass: 1 });
    expect(SPRING.gentle).toMatchObject({ type: 'spring', stiffness: 180, damping: 26, mass: 1 });
    for (const s of Object.values(SPRING)) expect(s.damping / (2 * Math.sqrt(s.stiffness * s.mass))).toBeGreaterThanOrEqual(0.8);
  });
  it('Motion용 초 단위 변환', () => {
    expect(cssDuration('smooth')).toBe(0.3);
  });
});
