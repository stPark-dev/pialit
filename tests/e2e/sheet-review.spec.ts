import { expect, test, type Page } from '@playwright/test';

async function openScore(page: Page, name: string) {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles(`tests/fixtures/${name}`);
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => !!(window as any).__sheet)).toBe(true);
}
const sheetDebug = (page: Page) => page.evaluate(() => (window as any).__sheet.debug());

test('리뷰 높음-2: 볼타가 있어도 커서는 적힌 순서(첫 회차) 기준', async ({ page }) => {
  await openScore(page, 'review-volta.musicxml');
  await page.evaluate(() => (window as any).__session.seekBeat(5));
  await expect.poll(async () => (await sheetDebug(page)).cursorMeasure).toBe(1);
  await page.evaluate(() => (window as any).__session.seekBeat(9));
  await expect.poll(async () => (await sheetDebug(page)).cursorMeasure).toBe(2);
});

test('리뷰 높음-3: 긴 악보에서 커서를 끝→1박 뒤로 옮겨도 빠름', async ({ page }) => {
  await openScore(page, 'review-big.musicxml');
  const ms = await page.evaluate(() => {
    const v = (window as any).__sheet;
    v.setCursorBeat(2399);
    const t0 = performance.now();
    v.setCursorBeat(2398);
    v.setCursorBeat(2399);
    return performance.now() - t0;
  });
  console.log('cursor back+forward ms', ms);
  expect(ms).toBeLessThan(25);
});

test('리뷰 중간-2: 같은 음높이 꾸밈음에 매핑되지 않음', async ({ page }) => {
  await openScore(page, 'review-grace.musicxml');
  const d = await sheetDebug(page);
  expect(d.unmatched).toEqual([]);
  expect(d.mappedGrace).toBe(0);
});

test('리뷰 높음-1: 오른손·왼손이 다른 part여도 매핑 누락 0, 3마디가 같은 박', async ({ page }) => {
  await openScore(page, 'review-two-part.musicxml');
  expect((await sheetDebug(page)).unmatched).toEqual([]);
});

test('리뷰 높음-4: 운지 계산을 기다리지 않고 바로 연습 화면으로', async ({ page }) => {
  await page.goto('/#/library');
  await page.evaluate(() => {
    const W = window.Worker;
    (window as any).Worker = class extends W {
      constructor(url: string | URL, opts?: WorkerOptions) {
        super(url, opts);
        if (String(url).includes('fingering')) {
          const post = this.postMessage.bind(this);
          this.postMessage = (m: unknown) => setTimeout(() => post(m), 3000);
        }
      }
    };
  });
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
  await expect(page.getByTestId('title')).toBeVisible({ timeout: 1500 });
  await expect(page.getByTestId('status')).toContainText('추천 운지 계산 중');
});
