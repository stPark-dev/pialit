import { expect, test } from './fixtures';

/** 휴대폰 크기에서 연습 화면 배치 — 운지 패널 겹침(세로), 가로 모드 몰입 화면 */

const openMidi = async (page: import('@playwright/test').Page) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
};

test.describe('세로 폰 (360×780)', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('운지 패널을 열어도 선택한 음 정보가 악보·롤에 가려지지 않고, 건반·재생 바가 화면 안에 있음', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await page.getByTestId('view-split').click(); // 세로 폰은 롤로 열리므로 악보가 보이게
    await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-kind="auto"]').first().click();
    const head = page.getByTestId('edit-selected');
    await expect(head).toBeVisible();
    const b = (await head.boundingBox())!;
    const hit = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-testid="fingering-panel"]'), { x: b.x + 8, y: b.y + 8 });
    expect(hit).toBe(true);
    await expect(page.getByTestId('play')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
    // 고치는 동안에도 악보가 보일 자리가 남음
    expect((await page.getByTestId('sheet').boundingBox())!.height).toBeGreaterThanOrEqual(120);
  });
});

test.describe('가로 폰 (800×360) — 몰입 화면', () => {
  test.use({ viewport: { width: 800, height: 360 } });

  test('머리글·상태 줄·연습 바를 숨겨 롤이 화면 높이의 절반 이상', async ({ page }) => {
    await openMidi(page);
    await expect(page.getByRole('heading', { name: 'two-hand-scale' })).toBeHidden();
    await expect(page.getByTestId('practice-bar')).toBeHidden();
    const roll = (await page.getByTestId('roll').boundingBox())!;
    expect(roll.height).toBeGreaterThanOrEqual(180);
    await expect(page.getByTestId('play')).toBeInViewport();
  });

  test('악보가 있는 곡(함께 보기)도 롤이 충분히 보임', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('view-split')).toHaveAttribute('aria-pressed', 'true');
    expect((await page.getByTestId('roll').boundingBox())!.height).toBeGreaterThanOrEqual(100);
    expect((await page.getByTestId('sheet').boundingBox())!.height).toBeGreaterThanOrEqual(100);
  });

  test('연습 설정 시트를 연 채 세로로 돌렸다 다시 가로로 돌려도 시트가 저절로 열리지 않음', async ({ page }) => {
    await openMidi(page);
    await page.getByTestId('immersive-options').click();
    await expect(page.getByRole('dialog', { name: '연습 설정' })).toBeVisible();
    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.setViewportSize({ width: 800, height: 360 });
    await expect(page.getByTestId('immersive-options')).toBeVisible();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('떠 있는 뒤로 가기 버튼으로 악보함으로', async ({ page }) => {
    await openMidi(page);
    await page.getByTestId('immersive-back').click();
    await expect(page.locator('h1')).toHaveText('악보함');
  });

  test('연습 설정 시트에서 보기·모드·메트로놈을 바꿀 수 있고, 단축키도 그대로 (한 번만 반응)', async ({ page }) => {
    await openMidi(page);
    await page.getByTestId('immersive-options').click();
    const sheet = page.getByRole('dialog', { name: '연습 설정' });
    await expect(sheet).toBeVisible();
    await sheet.getByTestId('mode-follow').click();
    await expect(sheet.getByTestId('mode-follow')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    const metronome = () => page.evaluate(() => (window as any).__session.getSnapshot().metronome);
    expect(await metronome()).toBe(false);
    await page.keyboard.press('KeyM');
    expect(await metronome()).toBe(true);
  });
});

test.describe('데스크톱 (1280×720)', () => {
  test('음을 골라도 연습 바는 그대로 (세로 폰에서만 숨김)', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-kind="auto"]').first().click();
    await expect(page.getByTestId('fingering-panel')).toBeVisible();
    await expect(page.getByTestId('practice-bar')).toBeVisible();
  });
});

test('재생 중 건반에는 손(L/R)만 — 손가락 번호는 롤 막대 안에 (세로 폰에서 건반 위 번호가 안 보이던 문제)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMidi(page);
  await page.getByTestId('play').click();
  await expect
    .poll(() => page.evaluate(() => document.querySelectorAll('[data-play="L"], [data-play="R"]').length), { timeout: 15_000 })
    .toBeGreaterThan(0);
  const texts = await page.evaluate(() => [...document.querySelectorAll('[data-play="L"], [data-play="R"]')].map((k) => k.firstElementChild?.textContent ?? ''));
  for (const t of texts) expect(t).toMatch(/^[LR]?$/);
  await page.getByTestId('play').click();
});

test.describe('보기·내보내기 아이콘과 이름 말풍선', () => {
  test('세로 폰에서는 악보가 있는 곡도 롤로 열림', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('view-roll')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('sheet')).toHaveCount(0);
  });

  test('아이콘을 꾹 누르면 이름 말풍선이 뜨고 보기는 바뀌지 않음, 짧게 누르면 바뀜', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    const sheetBtn = page.getByTestId('view-sheet');
    await expect(sheetBtn).toHaveAttribute('aria-label', '악보');
    await expect(sheetBtn).toHaveText(''); // 글자 없이 아이콘만
    // 꾹 누르기 (터치)
    await sheetBtn.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true });
    await page.waitForTimeout(650);
    await expect(page.getByTestId('tip')).toHaveText('악보');
    await sheetBtn.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true });
    await sheetBtn.dispatchEvent('click');
    await expect(page.getByTestId('view-roll')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('tip')).toBeHidden({ timeout: 3_000 });
    // 짧게 누르기
    await sheetBtn.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true });
    await sheetBtn.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true });
    await sheetBtn.dispatchEvent('click');
    await expect(sheetBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('tip')).toHaveCount(0);
  });

  test('마우스를 올려 두면 이름이 보이고, 내보내기도 아이콘', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('export-musicxml')).toHaveAttribute('aria-label', '내보내기');
    await page.getByTestId('view-split').hover();
    await expect(page.getByTestId('tip')).toHaveText('함께 보기');
    await page.mouse.move(5, 400);
    await expect(page.getByTestId('tip')).toHaveCount(0);
  });
});
