import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // 오프라인(GEN-06): 앱 화면을 캐시. 피아노 음원은 smplr가 Cache Storage에 따로 저장한다
    VitePWA({
      // 새 버전은 배너로 알리고 사용자가 새로고침 (자동 교체 시 열려 있던 화면이 옛 조각을 못 불러오는 문제 방지)
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'PIALIT',
        short_name: 'PIALIT',
        description: '악보 읽기·운지 추천·연습을 한곳에서 — 성인 피아노 독학',
        lang: 'ko',
        start_url: '/#/today',
        display: 'standalone',
        orientation: 'any',
        background_color: '#F2F4F6',
        theme_color: '#F2F4F6',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // OSMD·VexFlow 청크가 커서 기본 한도(2MB)를 넘는다
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: '/index.html',
        // Pretendard 글자 조각(92개, 3MB)은 미리 받지 않고, 화면에 쓰인 조각만 처음 쓸 때 캐시
        globIgnores: ['**/PretendardVariable.subset.*'],
        runtimeCaching: [
          { urlPattern: /PretendardVariable\.subset\.[^/]+\.woff2$/, handler: 'CacheFirst', options: { cacheName: 'pialit-fonts', expiration: { maxEntries: 120 } } },
        ],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'tools/**/*.test.ts'],
    environment: 'node',
    coverage: { include: ['src/core/**'], exclude: ['**/*.test.ts'], thresholds: { lines: 80, branches: 80 } },
  },
});
