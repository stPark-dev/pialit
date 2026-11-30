/** WCAG 2.x 상대 휘도·대비비 계산과 CSS 토큰 파서 (디자인 토큰 대비 테스트용) */
export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`#RRGGBB 형식이 아닙니다: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** CSS 블록(선택자 바로 뒤 첫 { … })에서 `--이름: #hex;` 변수 추출 */
export function readTokens(css: string, selector: RegExp): Record<string, string> {
  const m = selector.exec(css);
  if (!m) throw new Error(`선택자를 찾지 못했습니다: ${selector}`);
  const start = css.indexOf('{', m.index) + 1;
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map((x) => [x[1]!, x[2]!.toUpperCase()]));
}
