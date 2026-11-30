import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:5179' },
  webServer: [
    { command: 'npx vite --port 5179 --strictPort', url: 'http://localhost:5179/', reuseExistingServer: true },
    // 서비스 워커(오프라인)는 빌드 결과물에서만 동작하므로 preview 서버로 따로 검사
    { command: 'npx vite build && npx vite preview --port 5180 --strictPort', url: 'http://localhost:5180/', reuseExistingServer: false, timeout: 120_000 },
  ],
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
});
