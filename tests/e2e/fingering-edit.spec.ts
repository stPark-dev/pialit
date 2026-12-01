/** 운지 편집 (LIB-06·08·09·10, FNG-05·07·08) */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './fixtures';

async function openScore(page: Page, name = 'minuet-excerpt.musicxml') {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles(`tests/fixtures/${name}`);
  await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window as any).__session.getSnapshot().fingeringState)).toBe('ready');
}
const snap = (page: Page) => page.evaluate(() => {
  const s = (window as any).__session.getSnapshot();
  return { selectedId: s.selectedId, edits: s.edits, fingers: s.fingering?.fingers ?? {}, fromUser: s.fingering?.fromUser ?? [] };
});

test('악보에서 음표 번호를 눌러 선택 → 숫자키로 고정 → 내 수정 표시, 0으로 해제, Esc로 닫기', async ({ page }) => {
  await openScore(page);
  // 원본 번호가 없는(추천) 음 하나
  const mark = page.locator('[data-kind="auto"]').first();
  const id = await mark.getAttribute('data-note-id');
  await mark.click();
  await expect(page.getByTestId('fingering-panel')).toBeVisible();
  expect((await snap(page)).selectedId).toBe(id);
  await expect(page.getByTestId('sheet-selected')).toHaveAttribute('data-note-id', id!);

  const cur = (await snap(page)).fingers[id!];
  const f = cur === 4 ? 2 : 4;
  await page.keyboard.press(`Digit${f}`);
  await expect.poll(async () => (await snap(page)).fingers[id!]).toBe(f);
  await expect(page.locator(`[data-note-id="${id}"][data-kind="user"]`)).toHaveText(String(f));
  await expect(page.getByTestId(`edit-finger-${f}`)).toHaveAttribute('aria-pressed', 'true');

  await page.keyboard.press('Digit0');
  await expect.poll(async () => (await snap(page)).fromUser).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fingering-panel')).toBeHidden();
});

test('롤에서 음을 눌러 선택, L로 손 바꾸기 → 새로고침 후에도 유지', async ({ page }) => {
  await openScore(page);
  await page.getByTestId('view-roll').click();
  const roll = page.getByTestId('roll');
  const box = (await roll.boundingBox())!;
  // 첫 오른손 음: 건반과 롤은 같은 가로 배치 → 그 건반의 가로 중앙, 롤 바닥 바로 위
  const { id: target, midi } = await page.evaluate(() => (window as any).__session.getSnapshot().song.notes.find((n: any) => n.hand === 'R' && n.beat === 0));
  const key = (await page.locator(`[data-midi="${midi}"]`).boundingBox())!;
  // 보기 전환 직후엔 롤이 아직 한 번도 그려지지 않았을 수 있다 → 선택될 때까지 다시 누름
  await expect(async () => {
    await page.mouse.click(key.x + key.width / 2, box.y + box.height - 6);
    expect((await snap(page)).selectedId).toBe(target);
  }).toPass({ timeout: 5_000 });
  await page.keyboard.press('KeyL');
  await expect.poll(() => page.evaluate((id) => (window as any).__session.getSnapshot().song.notes.find((n: any) => n.id === id).hand, target)).toBe('L');

  await page.evaluate(() => (window as any).__session.whenEditsSaved());
  await page.goto('about:blank');
  await page.goto('/#/library');
  await page.getByTestId('library-item').first().click();
  await expect.poll(() => page.evaluate((id) => (window as any).__session?.getSnapshot().song?.notes.find((n: any) => n.id === id)?.hand, target), { timeout: 20_000 }).toBe('L');
});

test('다른 선택지와 이유 표시, 고르면 그 번호로 고정 / 마디 다시 계산·되돌리기', async ({ page }) => {
  await openScore(page);
  await page.locator('[data-kind="auto"]').nth(2).click();
  const alts = page.getByTestId('edit-alternatives');
  await expect(alts.locator('li').first()).toBeVisible();
  await expect(alts).toContainText(/[가-힣]/);
  await alts.locator('li button').first().click();
  await expect.poll(async () => Object.keys((await snap(page)).edits.fingering).length).toBe(1);
  await page.getByTestId('edit-recompute-measure').click();
  await expect.poll(async () => Object.keys((await snap(page)).edits.fingering).length).toBe(0);
  await page.keyboard.press('Digit1');
  await expect(page.getByTestId('edit-reset')).toBeEnabled();
  await page.getByTestId('edit-reset').click();
  await page.getByTestId('edit-reset-confirm-confirm').click();
  await expect.poll(async () => (await snap(page)).edits.fingering).toEqual({});
});

test('MusicXML 내보내기: 내려받은 파일을 다시 열면 같은 번호 (왕복)', async ({ page }) => {
  await openScore(page);
  const id = await page.locator('[data-kind="auto"]').first().getAttribute('data-note-id');
  await page.locator(`[data-note-id="${id}"]`).first().click();
  await page.keyboard.press('Digit5');
  await expect.poll(async () => (await snap(page)).fingers[id!]).toBe(5);
  const before = (await snap(page)).fingers;
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-musicxml').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.musicxml$/);
  const path = test.info().outputPath('exported.musicxml');
  await dl.saveAs(path);
  await page.getByRole('button', { name: '악보함으로 돌아가기' }).click();
  await page.getByTestId('file').setInputFiles({ name: 'exported.musicxml', mimeType: 'application/xml', buffer: readFileSync(path) });
  await expect.poll(() => page.evaluate(() => (window as any).__session.getSnapshot().fingeringState), { timeout: 20_000 }).toBe('ready');
  const after = await page.evaluate(() => {
    const f = (window as any).__session.getSnapshot().fingering;
    return { fingers: f.fingers, fromScore: f.fromScore };
  });
  expect(after.fingers).toEqual(before);
  expect(after.fromScore).toContain(id);
});

test('MIDI 곡은 내보내기 비활성', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).not.toHaveText('');
  await expect(page.getByTestId('export-musicxml')).toBeDisabled();
});

test('리뷰 M6: 키보드만으로 편집 시작 (. → 첫 음 선택 → 숫자로 고정), 고정값은 계산 전에도 바로 표시(M7)', async ({ page }) => {
  await openScore(page);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  await page.keyboard.press('Period');
  await expect(page.getByTestId('fingering-panel')).toBeVisible();
  const id = (await snap(page)).selectedId as string;
  await page.keyboard.press('Period');
  await page.keyboard.press('Comma');
  expect((await snap(page)).selectedId).toBe(id);
  const cur = (await snap(page)).fingers[id];
  const f = cur === 3 ? 1 : 3;
  await page.keyboard.press(`Digit${f}`);
  await expect(page.getByTestId('edit-selected')).toContainText(`${f}번`);
  await expect(page.locator(`[data-note-id="${id}"][data-kind="user"]`)).toHaveText(String(f));
});

test('리뷰 L12·M3: 악보 빈 곳을 누르면 선택 해제 / 손을 바꾼 음이 있으면 내보내기 안내', async ({ page }) => {
  await openScore(page);
  await page.locator('[data-kind="auto"]').first().click();
  await expect(page.getByTestId('fingering-panel')).toBeVisible();
  await page.keyboard.press('KeyL');
  const sheet = (await page.getByTestId('sheet').boundingBox())!;
  // 오른쪽 위 빈 곳 (운지 패널이 커져 악보 영역 아래쪽은 패널과 겹칠 수 있음)
  await page.mouse.click(sheet.x + sheet.width - 4, sheet.y + 8);
  await expect(page.getByTestId('fingering-panel')).toBeHidden();
  await expect.poll(() => page.evaluate(() => (window as any).__session.getSnapshot().fingeringState)).toBe('ready');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-musicxml').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.musicxml$/);
  await expect(page.getByTestId('export-note')).toContainText('1개');
});
