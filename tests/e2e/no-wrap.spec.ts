import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';

/** 휴대폰 폭(360px)에서 짧아야 할 문구가 쓸데없이 두 줄로 꺾이지 않는지 — 본문 설명(레슨 내용)은 대상 아님 */
test.use({ viewport: { width: 360, height: 800 } });

const lines = (loc: Locator) =>
  loc.evaluate((el: Element) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    const n = new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size;
    // 말줄임(…)으로 잘린 것도 실패로 본다 — 문구 자체가 짧아야 함
    return (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1 ? 99 : n;
  });

async function expectOneLine(loc: Locator) {
  const n = await loc.count();
  expect(n).toBeGreaterThan(0);
  const wrapped: string[] = [];
  for (let i = 0; i < n; i++) if ((await lines(loc.nth(i))) > 1) wrapped.push((await loc.nth(i).textContent()) ?? '');
  expect(wrapped).toEqual([]);
}

test('오늘: 카드 제목·설명이 한 줄', async ({ page }) => {
  await page.goto('/#/today');
  await page.getByRole('button', { name: '건너뛰기' }).click();
  await expectOneLine(page.locator('[data-oneline]'));
});

test('레슨 목록: 요약이 한 줄', async ({ page }) => {
  await page.goto('/#/learn');
  await expect(page.getByTestId('lesson-reading-1')).toBeVisible();
  await expectOneLine(page.locator('[data-testid^="lesson-"] [data-oneline]'));
});

test('퀴즈 홈·악보함 빈 화면: 안내 문구가 한 줄', async ({ page }) => {
  await page.goto('/#/quiz');
  await expect(page.getByTestId('quiz-start')).toBeEnabled({ timeout: 15_000 });
  await expectOneLine(page.locator('[data-oneline]'));
  await page.goto('/#/library');
  await expect(page.getByText('아직 등록한 곡이 없습니다')).toBeVisible();
  await expectOneLine(page.locator('[data-oneline]'));
});

test('운지 패널: 선택한 음 정보가 한 줄씩', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-kind="auto"]').first().click();
  await expectOneLine(page.getByTestId('fingering-panel').locator('[data-oneline]'));
});

test('설정: 항목 설명이 한 줄', async ({ page }) => {
  await page.goto('/#/settings');
  await expectOneLine(page.locator('[data-oneline]'));
});
