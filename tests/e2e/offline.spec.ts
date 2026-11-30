import { expect, test } from '@playwright/test';

// 서비스 워커는 빌드 결과물(preview 서버)에서만 동작
test.use({ baseURL: 'http://localhost:5180' });

test('오프라인: 한 번 연 뒤에는 인터넷 없이도 앱이 열림 (E2E-12, GEN-06)', async ({ page, context }) => {
  await page.goto('/#/today');
  await expect(page.getByTestId('nav-today')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // 서비스 워커가 페이지를 제어할 때까지 (첫 방문은 새로고침 후부터)
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('nav-today')).toBeVisible();
  await page.getByTestId('nav-learn').click();
  await expect(page.getByTestId('lesson-reading-1')).toBeVisible();
  await context.setOffline(false);
});

test('설치 정보(manifest): 이름·아이콘·시작 주소', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m).toMatchObject({ name: 'PIALIT', start_url: '/#/today', display: 'standalone' });
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
});
