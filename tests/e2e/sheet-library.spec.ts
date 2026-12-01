import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

const dbg = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__session.debug());

test('MusicXML → 악보(대보표)·음표 매핑 누락 0·원본/추천 손가락 번호 표시', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
  await expect(page.getByTestId('title')).toHaveText('Minuet in G (simplified test arrangement)');
  await expect(page.getByTestId('view-split')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('status')).toContainText('악보 원래 번호 3개 유지');
  await expect.poll(() => page.evaluate(() => (window as any).__sheet?.unmatched?.length)).toBe(0);
  const first = page.locator('[data-note-id="x0-m0-n0"]');
  await expect(first).toHaveText('5');
  expect(await page.locator('[data-note-id]').count()).toBeGreaterThan(20);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'spikes/output/sheet-split.png' });
});

test('재생하면 악보 커서가 진행, 보기를 바꿔도 위치·속도 유지 (PRC-40)', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
  await page.getByLabel('재생 속도').selectOption('1.5');
  await page.getByTestId('play').click();
  await expect.poll(async () => (await dbg(page)).status, { timeout: 30_000 }).toBe('playing');
  await expect.poll(() => page.evaluate(() => (window as any).__sheet.cursorStep), { timeout: 10_000 }).toBeGreaterThan(3);
  await page.getByTestId('play').click();
  const pos = (await dbg(page)).position;
  await page.getByTestId('view-roll').click();
  await expect(page.getByTestId('sheet')).toHaveCount(0);
  await page.getByTestId('view-sheet').click();
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible();
  expect((await dbg(page)).position).toBeCloseTo(pos, 3);
  await expect(page.getByLabel('재생 속도')).toHaveValue('1.5');
});

test('악보함: 연 파일이 저장되고 새로고침 후에도 남아 다시 열 수 있음, MXL도 등록', async ({ page }) => {
  await page.goto('/#/library');
  await expect(page.getByText('아직 등록한 곡이 없습니다')).toBeVisible();
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.mxl');
  await expect(page.getByTestId('title')).toHaveText('Minuet in G (simplified test arrangement)');
  await page.getByLabel('악보함으로 돌아가기').click();
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  await expect(page.getByTestId('view-sheet')).toBeDisabled();
  await page.reload();
  const items = page.getByTestId('library-item');
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText('two-hand-scale');
  await expect(page.getByTestId('library-list')).toContainText('MXL');
  await items.nth(1).click();
  await expect(page.getByTestId('title')).toHaveText('Minuet in G (simplified test arrangement)');
});

test('악보함: 즐겨찾기 토글, 삭제(확인 후)', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await page.getByLabel('악보함으로 돌아가기').click();
  const star = page.getByRole('button', { name: 'two-hand-scale 즐겨찾기' });
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'two-hand-scale 삭제' }).click();
  await expect(page.getByRole('dialog', { name: '이 곡을 삭제할까요?' })).toBeVisible();
  await page.getByTestId('delete-confirm-confirm').click();
  await expect(page.getByText('아직 등록한 곡이 없습니다')).toBeVisible();
});

test('악보함: 휴대폰 폭에서 띄어쓰기 없는 긴 제목도 목록이 화면 폭에 맞고 즐겨찾기·삭제 버튼이 보임', async ({ page }) => {
  const W = 411;
  await page.setViewportSize({ width: W, height: 880 });
  await page.goto('/#/library');
  const name = 'The_Nightmare_Woods-_Shantae_and_the_Pirates_Curse_Piano_Extended_Version.mid';
  await page.getByTestId('file').setInputFiles({ name, mimeType: 'audio/midi', buffer: readFileSync('tests/fixtures/two-hand-scale.mid') });
  await expect(page.getByTestId('title')).toContainText('Nightmare_Woods'); // MIDI 제목은 파일 이름에서
  await page.getByRole('button', { name: '악보함으로 돌아가기' }).click();
  const item = page.getByTestId('library-list').locator('li').first();
  await expect(item).toBeVisible();
  const box = (await item.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(W);
  expect(await page.locator('main').evaluate((m) => m.scrollWidth - m.clientWidth)).toBe(0);
  await expect(item.getByRole('button', { name: /즐겨찾기$/ })).toBeInViewport();
  await expect(item.getByRole('button', { name: /삭제$/ })).toBeInViewport();
});
