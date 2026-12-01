import type { CapacitorConfig } from '@capacitor/cli';

/** 안드로이드 앱 포장 (웹 빌드 결과 dist/를 APK에 넣는다) */
const config: CapacitorConfig = {
  appId: 'io.github.stparkdev.pialit',
  appName: 'PIALIT',
  webDir: 'dist',
  android: {
    // 배경색: 앱이 뜨는 순간 흰 화면 대신 앱 바탕색
    backgroundColor: '#F2F4F6',
  },
  plugins: {
    // index.html이 viewport-fit=cover라 처음부터 알려 첫 화면에서 여백이 한 번 밀리지 않게
    SystemBars: { initialViewportFitValueHint: 'cover' },
  },
};

export default config;
