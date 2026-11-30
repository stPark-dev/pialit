/** Canvas 렌더러가 읽는 CSS 변수 색 (테마 변경 시 다시 읽음) */
export interface Palette {
  surface: string; surface2: string; line: string; ink: string; inkMuted: string;
  accent: string; rh: string; lh: string; onRh: string; onLh: string; review: string;
}

export function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    surface: v('--surface'), surface2: v('--surface-2'), line: v('--line'), ink: v('--ink'), inkMuted: v('--ink-muted'),
    accent: v('--accent'), rh: v('--hand-rh'), lh: v('--hand-lh'), onRh: v('--on-hand-rh'), onLh: v('--on-hand-lh'), review: v('--review'),
  };
}

export function onThemeChange(cb: () => void): () => void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
