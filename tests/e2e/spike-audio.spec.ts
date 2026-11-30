import { expect, test } from '@playwright/test';

test('S2/AU-06: 실제 Web Audio 렌더 onset 오차 ≤ 1ms', async ({ page }) => {
  await page.goto('/spikes/audio-timing.html');
  await page.waitForFunction(() => (window as any).__result || (window as any).__error, null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as any).__error)).toBeUndefined();
  const r = await page.evaluate(() => (window as any).__result);
  console.log('AU-06 result', JSON.stringify(r, null, 2));
  expect(r.onsetCount).toBe(r.expectedCount);
  expect(r.scheduledCount).toBe(r.expectedCount);
  expect(r.maxErrorMs).toBeLessThanOrEqual(1);
  // 실시간이었다면 늦게 예약된 음은 즉시(늦게) 울린다 — 0건이어야 함
  expect(r.lateScheduled).toBe(0);
});
