import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';

/** 휴대폰 폭(360px)에서 짧아야 할 문구가 쓸데없이 두 줄로 꺾이지 않는지 — 본문 설명(레슨 내용)은 대상 아님 */
test.use({ viewport: { width: 360, height: 800 } });

// 높이로 판정 (글자 크기가 다른 인라인이 한 줄에 섞여도 정확). 말줄임(…)으로 잘린 것도 실패 — 문구 자체가 짧아야 함
const lines = (loc: Locator) =>
  loc.evaluate((el: Element) => {
    const h = el as HTMLElement;
    if (h.scrollWidth > h.clientWidth + 1) return 99;
    const lh = parseFloat(getComputedStyle(h).lineHeight) || 20;
    return h.getBoundingClientRect().height < lh * 1.5 ? 1 : 2;
  });

async function expectOneLine(loc: Locator) {
  // Pretendard 조각 파일을 받은 뒤 잰다 (대체 폰트로 재면 폭이 달라짐)
  await loc.page().evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await document.fonts.ready;
  });
  expect(await loc.page().evaluate(() => document.fonts.check('16px "Pretendard Variable"', '가'))).toBe(true);
  const n = await loc.count();
  expect(n).toBeGreaterThan(0);
  const wrapped: string[] = [];
  for (let i = 0; i < n; i++) if ((await lines(loc.nth(i))) > 1) wrapped.push((await loc.nth(i).textContent()) ?? '');
  expect(wrapped).toEqual([]);
}

test('오늘: 카드 제목·설명이 한 줄', async ({ page }) => {
  await page.goto('/#/today');
  await page.getByRole('button', { name: '건너뛰기' }).click();
  await expect(page.getByTestId('today-review')).toContainText('복습할 문제가 없어요'); // 로딩 문구가 아닌 실제 문구로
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
  await expect(page.getByText('아직 등록한 곡이 없어요')).toBeVisible();
  await expectOneLine(page.locator('[data-oneline]'));
});

test('운지 패널: 선택한 음 정보가 한 줄씩 (확인 필요·다시 계산 중 상태 포함)', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
  await page.getByTestId('view-split').click(); // 세로 폰은 롤로 열리므로 악보가 보이게
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
  const panel = page.getByTestId('fingering-panel');
  await page.locator('[data-kind="auto"]').first().click();
  await expectOneLine(panel.locator('[data-oneline]'));
  // 검토 필요 음이 있으면 그 음으로 (확인 필요 표시가 같은 줄에)
  const review = page.locator('[data-kind="review"]').first();
  if (await review.count()) {
    await review.click();
    await expect(panel).toContainText('확인 필요');
    await expectOneLine(panel.locator('[data-oneline]'));
  }
  // 다시 계산 중 문구가 붙어도 한 줄
  await page.evaluate(() => (window as any).__session.recomputeMeasure(0));
  await expectOneLine(panel.locator('[data-oneline]'));
});

test('설정: 항목 설명이 한 줄', async ({ page }) => {
  await page.goto('/#/settings');
  await expectOneLine(page.locator('[data-oneline]'));
});
