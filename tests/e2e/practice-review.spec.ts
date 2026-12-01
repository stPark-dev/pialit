import { expect, test } from './fixtures';

const held = (page: import('@playwright/test').Page, midi: number) => page.locator(`[data-midi="${midi}"]`);

test('MED-3: 시크 바를 한 번 만진 뒤에도 재생 위치를 따라감', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('status')).toContainText('추천 운지');
  await page.getByTestId('play').click();
  await expect.poll(() => page.evaluate(() => (window as any).__session.debug().status), { timeout: 30_000 }).toBe('playing');
  const slider = page.getByLabel('재생 위치');
  const box = (await slider.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.1, box.y + box.height / 2);
  const v1 = Number(await slider.inputValue());
  await page.waitForTimeout(1200);
  const v2 = Number(await slider.inputValue());
  expect(v2).toBeGreaterThan(v1 + 1);
});

test('MED-4: 누르던 건반이 사라져도(화면 전환) 음이 눌린 채 남지 않음', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  const key = held(page, 72);
  const box = (await key.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.85);
  await page.mouse.down();
  await expect(key).toHaveAttribute('data-held', '1');
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.querySelector('[aria-label="악보함으로 돌아가기"]') as HTMLButtonElement).click());
  await expect(page.getByTestId('library-list')).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => [...(window as any).__session.input.held()])).toEqual([]);
});

test('MED-5: 한글 입력기 상태(key=ㅁ, code=KeyA)에서도 PC 키보드로 연주, Shift+F는 음을 내지 않음', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ㅁ', code: 'KeyA' })));
  await expect(held(page, 60)).toHaveAttribute('data-held', '1');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ㅁ', code: 'KeyA' })));
  await expect(held(page, 60)).toHaveAttribute('data-held', '');
  await page.keyboard.press('Shift+F');
  await expect(held(page, 65)).toHaveAttribute('data-held', '');
});

test('같은 파일을 다시 선택해도 다시 열림', async ({ page }) => {
  await page.goto('/#/library');
  const input = page.getByTestId('file');
  await input.setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(input).toHaveValue('');
});

test('화음·지속음 곡 (P3 화음 엔진·손 분리): 모든 음에 번호, 미지원 없음, 손 구분은 자동 추정', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/single-track-mixed.mid');
  await expect(page.getByTestId('status')).toContainText('손 구분: 자동 추정');
  await expect.poll(() => page.evaluate(() => (window as any).__session.getSnapshot().fingeringState)).toBe('ready');
  const r = await page.evaluate(() => {
    const s = (window as any).__session.getSnapshot();
    return { total: s.song.notes.length, fingered: s.song.notes.filter((n: any) => s.fingering.fingers[n.id]).length, unsupported: s.fingering.unsupported.length };
  });
  expect(r.unsupported).toBe(0);
  expect(r.fingered).toBe(r.total);
  await expect(page.getByTestId('status')).not.toContainText('미지원');
  await page.screenshot({ path: 'spikes/output/practice-review-marks.png' });
});

test('비피아노 MIDI(현악 합주 트랙)를 열면 상태 줄에 "피아노 독주 편곡이 아닐 수 있습니다" 경고', async ({ page }) => {
  const { default: ToneMidi } = await import('@tonejs/midi');
  const m = new ToneMidi.Midi();
  const strings = m.addTrack();
  strings.instrument.number = 48; // String Ensemble 1
  for (let k = 0; k < 8; k++) strings.addNote({ midi: 60 + k, ticks: k * 480, durationTicks: 400 });
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles({ name: 'strings.mid', mimeType: 'audio/midi', buffer: Buffer.from(m.toArray()) });
  await expect(page.getByTestId('status')).toContainText('피아노 독주 편곡이 아닐 수 있습니다');
  await expect(page.getByTestId('status').getByText(/피아노 독주 편곡이 아닐/)).toHaveClass(/text-review/);
});

test('피아노 MIDI에는 비피아노 경고가 없음', async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('status')).toContainText('손 구분');
  await expect(page.getByTestId('status')).not.toContainText('피아노 독주 편곡이 아닐');
});
