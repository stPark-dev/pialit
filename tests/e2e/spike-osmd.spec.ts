import { expect, test } from '@playwright/test';

test('S1: OSMD 음표 ↔ noteId 1:1 매핑', async ({ page }) => {
  await page.goto('/spikes/osmd.html');
  await page.waitForFunction(() => (window as any).__result || (window as any).__error, null, { timeout: 30_000 });
  const err = await page.evaluate(() => (window as any).__error);
  expect(err).toBeUndefined();
  const r = await page.evaluate(() => (window as any).__result);
  console.log('S1 result', JSON.stringify(r, null, 2));
  await page.locator('#score').screenshot({ path: 'spikes/output/osmd-minuet.png' });
  expect(r.unmatchedOurs).toEqual([]);
  expect(r.unmatchedOsmd).toEqual([]);
  expect(r.svgMissing).toBe(0);
  expect(r.osmdCount).toBe(r.oursCount);
});
