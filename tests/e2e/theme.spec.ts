import { expect, test } from '@playwright/test';

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

for (const scheme of ['light', 'dark'] as const) {
  test(`E2E-10 ${scheme}: 악보는 밝은 종이·악보 잉크, 검은 건반은 어둡게, 브랜드 배경`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/#/library');
    await expect(page.locator('body')).toHaveCSS('background-color', rgb(scheme === 'light' ? '#F7F5F0' : '#0D1015'));
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('sheet')).toHaveCSS('background-color', rgb('#FFFCF6'));
    await expect(page.locator('[data-note-id="x0-m0-n0"]')).toHaveCSS('color', rgb('#16191F'));
    await expect(page.locator('[data-midi="61"]')).toHaveCSS('background-color', rgb('#141820'));
    await page.screenshot({ path: `spikes/output/theme-${scheme}.png` });
  });
}
