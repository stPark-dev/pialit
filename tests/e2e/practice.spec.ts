import { expect, test } from '@playwright/test';

type Dbg = { scheduled: number; position: number; status: string; audio: string };
const debug = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__session.debug() as Dbg);

test('E2E-01: MIDI 열기 → 추천 운지 → 재생 → 위치 진행·음 예약', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  await expect(page.getByTestId('status')).toContainText('추천 운지', { timeout: 10_000 });
  await expect(page.getByTestId('status')).not.toContainText('계산 중');

  await page.getByTestId('play').click();
  await expect.poll(async () => (await debug(page)).status, { timeout: 30_000 }).toBe('playing');
  const a = await debug(page);
  await page.waitForTimeout(1500);
  const b = await debug(page);
  console.log('E2E-01', JSON.stringify({ a, b }));
  expect(b.position).toBeGreaterThan(a.position + 1);
  expect(b.scheduled).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'spikes/output/practice-playing.png' });

  // 일시정지하면 위치 고정
  await page.getByTestId('play').click();
  const p1 = (await debug(page)).position;
  await page.waitForTimeout(500);
  expect((await debug(page)).position).toBeCloseTo(p1, 3);
});

test('E2E-08: MIDI 장치 없이 가상 건반 입력 → 눌림 상태', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  const key = page.locator('[data-midi="60"]');
  const box = (await key.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.85);
  await page.mouse.down();
  await expect(key).toHaveAttribute('data-held', '1');
  await page.mouse.up();
  await expect(key).toHaveAttribute('data-held', '');
  // PC 키보드 A = C4
  await page.keyboard.down('a');
  await expect(key).toHaveAttribute('data-held', '1');
  await page.keyboard.up('a');
  await expect(key).toHaveAttribute('data-held', '');
});

test('MIDI 확장자지만 내용이 깨진 파일 → 오류 표시, 크래시 없음', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles({ name: 'bad.mid', mimeType: 'audio/midi', buffer: Buffer.from('not midi') });
  await expect(page.getByRole('alert')).toContainText('MIDI 파일을 읽을 수 없습니다');
});
