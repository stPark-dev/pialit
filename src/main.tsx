import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './styles/app.css';
import { applyThemeMode, getThemeMode } from './ui/theme-mode';

// 저장된 테마를 다시 적용 — 안드로이드 앱에서는 상태바 아이콘 색도 맞춘다 (index.html 인라인 스크립트는 화면 색만)
applyThemeMode(getThemeMode());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
