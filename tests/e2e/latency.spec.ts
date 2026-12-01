import { expect, test } from './fixtures';

/** 설정 > 소리 지연 측정: 딸깍 소리에 맞춰 누르면 결과를 보여 주고 기기에 저장 */

test('소리에 맞춰 고르게 누르면 지연(ms)과 판정을 보여 주고, 설정 줄에 남음', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/#/settings');
  await page.getByTestId('latency-open').click();
  const sheet = page.getByRole('dialog', { name: '소리 지연 측정' });
  await sheet.getByTestId('latency-start').click();
  const tap = sheet.getByTestId('latency-tap');
  await expect(tap).toBeVisible();
  // 페이지 안에서 고정 기준 시각으로 0.75초마다 누른다 (테스트 왕복 지연이 쌓이지 않게)
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="latency-tap"]')!;
    const t0 = performance.now();
    for (let i = 0; i < 12; i++) {
      setTimeout(() => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true })), 620 + i * 750 - (performance.now() - t0));
    }
  });
  const result = sheet.getByTestId('latency-result');
  await expect(result).toContainText(/약 -?\d+ms/, { timeout: 15_000 });
  await expect(result).toContainText('터치에서 소리까지');
  const ms = Number((await result.textContent())!.match(/약 (-?\d+)ms/)![1]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('latency-open')).toContainText(`${ms}ms`);
  await page.reload();
  await expect(page.getByTestId('latency-open')).toContainText(`${ms}ms`);
});

test('몇 번만 누르면 다시 해 보라고 안내 (저장하지 않음)', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/#/settings');
  await page.getByTestId('latency-open').click();
  const sheet = page.getByRole('dialog', { name: '소리 지연 측정' });
  await sheet.getByTestId('latency-start').click();
  await expect(sheet.getByTestId('latency-tap')).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(750);
    await sheet.getByTestId('latency-tap').dispatchEvent('pointerdown', { isPrimary: true });
  }
  await expect(sheet.getByTestId('latency-result')).toContainText('누른 횟수가 적어요', { timeout: 15_000 });
  await expect(sheet.getByTestId('latency-start')).toHaveText('다시 재기');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('latency-open')).toContainText('재기');
});

test('측정 중 창을 닫아도 오류 없이 정리되고, 다시 열면 처음부터', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/settings');
  await page.getByTestId('latency-open').click();
  await page.getByTestId('latency-start').click();
  await expect(page.getByTestId('latency-tap')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByTestId('latency-open').click();
  await expect(page.getByTestId('latency-start')).toHaveText('시작');
  expect(errors).toEqual([]);
});
