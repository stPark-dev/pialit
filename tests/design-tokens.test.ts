import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { contrast, readTokens } from '../tools/design/contrast';
import { REQS } from '../tools/design/requirements';

const css = readFileSync('src/styles/app.css', 'utf8');
const light = readTokens(css, /:root\s*\{/);
const dark = readTokens(css, /:root\.dark\s*\{/);
const darkMedia = readTokens(css, /:root:not\(\.light\)\s*\{/);

/** DESIGN.md §5.1 브랜드 기본 토큰 (조정이 필요하면 DESIGN.md와 함께 바꾼다) */
const BRAND = {
  light: { bg: '#F7F5F0', surface: '#FFFFFF', 'surface-2': '#EFEEE9', ink: '#141820', 'ink-muted': '#586170', line: '#D8DCE2', accent: '#1459CF', 'on-accent': '#FFFFFF', 'score-paper': '#FFFCF6', 'score-ink': '#16191F' },
  dark: { bg: '#0D1015', surface: '#171C24', 'surface-2': '#212834', ink: '#F7F5F0', 'ink-muted': '#ABB5C5', line: '#343D4A', accent: '#6CA5FF', 'on-accent': '#0D1015', 'score-paper': '#FFFCF6', 'score-ink': '#16191F' },
};

describe('디자인 토큰 (DESIGN.md §5.1, §13)', () => {
  for (const [theme, tokens] of [['라이트', light], ['다크', dark]] as const) {
    describe(theme, () => {
      it('DESIGN.md 브랜드 기본 토큰과 일치', () => {
        const brand = theme === '라이트' ? BRAND.light : BRAND.dark;
        for (const [k, v] of Object.entries(brand)) expect([k, tokens[k]]).toEqual([k, v]);
      });
      for (const [fg, bg, min, why] of REQS) {
        it(`${fg} / ${bg} ≥ ${min}:1 — ${why}`, () => {
          expect(tokens[fg], `--${fg} 없음`).toBeDefined();
          expect(tokens[bg], `--${bg} 없음`).toBeDefined();
          expect(contrast(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(min);
        });
      }
    });
  }
  it('다크 모드 정의 두 곳(:root.dark, prefers-color-scheme)이 같음', () => {
    expect(darkMedia).toEqual(dark);
  });
  it('악보·건반 전용 토큰은 테마와 무관하게 같음 (밝은 종이·실제 건반 유지)', () => {
    for (const k of ['score-paper', 'score-ink', 'score-accent', 'score-review', 'key-black', 'key-rh', 'key-lh', 'on-key-rh', 'on-key-lh']) {
      expect([k, dark[k]]).toEqual([k, light[k]]);
    }
  });
});

describe('대비 계산', () => {
  it('흑백 21:1, 같은 색 1:1', async () => {
    const { contrast: c } = await import('../tools/design/contrast');
    expect(c('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(c('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});
