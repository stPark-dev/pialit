import { expect, test, type Page } from './fixtures';

async function open(page: Page) {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
}
const status = (page: Page) => page.evaluate(() => (window as any).__session.getSnapshot().status as string);

test('마디 이동(←/→)·구간 반복(A·B, 마디 단위)·메트로놈 (PRC-13, 14, 34)', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('measure')).toHaveText('1 / 5마디');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('measure')).toHaveText('2 / 5마디');
  await page.keyboard.press('[');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press(']');
  await expect(page.getByTestId('loop-clear')).toContainText('2–3마디');
  await page.getByTestId('loop-clear').click();
  await expect(page.getByText('구간 없음')).toBeVisible();
  await page.keyboard.press('m');
  await expect(page.getByTestId('metronome')).toHaveAttribute('aria-pressed', 'true');
});

test('대기 모드: 내가 칠 손(오른손)의 다음 음에서 멈추고 ● 표시, 맞게 치면 진행 (PRC-52, 53)', async ({ page }) => {
  await open(page);
  await page.getByTestId('mode-wait').click();
  await page.getByRole('button', { name: '내가 왼손' }).click();
  await expect(page.getByRole('button', { name: '내가 왼손' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('play').click();
  await expect.poll(() => status(page), { timeout: 20_000 }).toBe('waiting');
  await expect(page.locator('[data-midi="60"]')).toHaveAttribute('data-wait', '1');
  await expect(page.getByTestId('practice-status')).toContainText('칠 음: 도4');
  // 틀린 음
  await page.locator('[data-midi="65"]').dispatchEvent('pointerdown');
  await page.locator('[data-midi="65"]').dispatchEvent('pointerup');
  await expect(page.getByTestId('practice-status')).toContainText('✕ 누른 음: 파4');
  // 맞는 음 → 진행 후 다음 음(레4)에서 다시 대기
  await page.locator('[data-midi="60"]').dispatchEvent('pointerdown');
  await page.locator('[data-midi="60"]').dispatchEvent('pointerup');
  await expect(page.locator('[data-midi="62"]')).toHaveAttribute('data-wait', '1', { timeout: 5000 });
  await expect.poll(() => status(page)).toBe('waiting');
});

test('따라 치기: 평가 줄에 맞힘·놓침 표시, 운지 채점 안 함 고지 (PRC-51, 61)', async ({ page }) => {
  await open(page);
  await page.getByTestId('mode-follow').click();
  await page.getByRole('button', { name: '내가 왼손' }).click();
  await page.getByTestId('play').click();
  await expect.poll(() => status(page), { timeout: 20_000 }).toBe('playing');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('practice-status')).toContainText('놓침');
  await expect(page.getByTestId('practice-status')).toContainText('운지는 채점하지 않습니다');
});
