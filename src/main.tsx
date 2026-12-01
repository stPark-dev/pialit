import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
// Pretendard(OFL-1.1): 화면에 나온 글자의 조각 파일만 받는다
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/app.css';
import { applyThemeMode, getThemeMode } from './ui/theme-mode';
import { applyMotionPref, getMotionPref } from './ui/device-prefs';
import { MotionRoot } from './ui/motion/MotionRoot';
import { Capacitor } from '@capacitor/core';
import { lockViewportScale } from './ui/viewport';

// 저장된 테마를 다시 적용 — 안드로이드 앱에서는 상태바 아이콘 색도 맞춘다 (index.html 인라인 스크립트는 화면 색만)
applyThemeMode(getThemeMode());
applyMotionPref(getMotionPref());
// 안드로이드 앱: 화면 배율 1로 고정 (회전 뒤 화면이 커져 한 화면에 안 들어오던 문제)
if (Capacitor.isNativePlatform()) lockViewportScale();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionRoot>
      <App />
    </MotionRoot>
  </StrictMode>,
);
