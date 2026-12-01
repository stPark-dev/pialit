import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { systemBarStyleFor } from './platform';
/** 테마 선택(시스템/라이트/다크): 기기별 표시 설정이라 localStorage에 저장. 접근이 막혀도 시스템 테마로 동작 */
export type ThemeMode = 'system' | 'light' | 'dark';
const KEY = 'pialit-theme';

export function getThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

const THEME_COLOR = { light: '#F2F4F6', dark: '#0B0E14' } as const;

export function applyThemeMode(mode: ThemeMode): void {
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
  // 상태 표시줄 색: 수동 선택이면 그 색, 시스템이면 미디어 쿼리별 원래 값
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const media = m.media.includes('dark') ? 'dark' : 'light';
    m.content = THEME_COLOR[mode === 'system' ? media : mode];
  });
  // 안드로이드 앱은 화면이 상태바 밑까지 그려지므로 아이콘 색을 앱 테마에 맞춘다 (시스템 테마와 다를 때 안 보이는 문제)
  if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: systemBarStyleFor(mode) as SystemBarsStyle }).catch(() => undefined);
}

export function setThemeMode(mode: ThemeMode): void {
  try {
    if (mode === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
  } catch {
    /* 저장 불가(사생활 보호 모드 등) — 이번 실행에만 적용 */
  }
  applyThemeMode(mode);
  window.dispatchEvent(new Event('pialit-theme'));
}
