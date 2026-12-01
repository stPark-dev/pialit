import { describe, expect, it } from 'vitest';
import { backButtonAction, shouldRegisterServiceWorker, systemBarStyleFor } from './platform';

describe('shouldRegisterServiceWorker', () => {
  it('브라우저에서 서비스 워커를 지원하면 등록한다', () => {
    expect(shouldRegisterServiceWorker({ serviceWorker: {} }, false)).toBe(true);
  });
  it('서비스 워커를 지원하지 않으면 등록하지 않는다', () => {
    expect(shouldRegisterServiceWorker({}, false)).toBe(false);
  });
  it('안드로이드 앱(Capacitor) 안에서는 등록하지 않는다 — 앱 파일이 APK에 들어 있어 캐시가 옛 화면을 붙잡지 않게', () => {
    expect(shouldRegisterServiceWorker({ serviceWorker: {} }, true)).toBe(false);
  });
});

describe('backButtonAction (안드로이드 뒤로 가기)', () => {
  it('연습 화면이면 악보함으로 나간다 (연습 화면은 기록에 쌓지 않으므로)', () => {
    expect(backButtonAction('practice', true)).toBe('leave-practice');
    expect(backButtonAction('practice', false)).toBe('leave-practice');
  });
  it('앞 화면이 있으면 이전 화면으로', () => {
    expect(backButtonAction('library', true)).toBe('history-back');
  });
  it('첫 화면이면 앱을 닫는다', () => {
    expect(backButtonAction('today', false)).toBe('exit');
  });
});

describe('systemBarStyleFor (상태바 아이콘 색)', () => {
  it('앱 테마가 다크면 밝은 아이콘(DARK), 라이트면 어두운 아이콘(LIGHT), 시스템이면 기기 설정(DEFAULT)', () => {
    expect(systemBarStyleFor('dark')).toBe('DARK');
    expect(systemBarStyleFor('light')).toBe('LIGHT');
    expect(systemBarStyleFor('system')).toBe('DEFAULT');
  });
});
