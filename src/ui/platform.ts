/**
 * 서비스 워커(오프라인 캐시·새 버전 알림)는 웹에서만 쓴다.
 * 안드로이드 앱(Capacitor)은 화면 파일이 APK 안에 들어 있고 업데이트는 APK 교체로 하므로,
 * 서비스 워커가 옛 화면을 캐시에 붙잡아 두지 않게 등록하지 않는다.
 */
export function shouldRegisterServiceWorker(nav: object, isNativeApp: boolean): boolean {
  return !isNativeApp && 'serviceWorker' in nav;
}

export type BackAction = 'leave-practice' | 'history-back' | 'exit';

/**
 * 안드로이드 뒤로 가기: 연습 화면 → 악보함, 앞 화면이 있으면 이전 화면, 첫 화면이면 앱 닫기.
 * (@capacitor/app 기본 동작은 첫 화면에서 아무것도 하지 않아 앱을 닫을 수 없다)
 */
export function backButtonAction(screen: string, canGoBack: boolean): BackAction {
  if (screen === 'practice') return 'leave-practice';
  return canGoBack ? 'history-back' : 'exit';
}

/** 앱 테마에 맞춘 상태바·내비게이션 바 아이콘 색 (Capacitor SystemBarsStyle 값: DARK = 어두운 배경용 밝은 아이콘) */
export function systemBarStyleFor(mode: 'system' | 'light' | 'dark'): 'DARK' | 'LIGHT' | 'DEFAULT' {
  return mode === 'dark' ? 'DARK' : mode === 'light' ? 'LIGHT' : 'DEFAULT';
}
