import { expect, test, type Page } from './fixtures';

/** 아이콘 이름 말풍선 — 실제 터치 이벤트(CDP Input.dispatchTouchEvent)로 검증 */
test.use({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });

async function touch(page: Page, selector: string, holdMs: number, end: 'touchEnd' | 'touchCancel' = 'touchEnd') {
  const box = (await page.locator(selector).boundingBox())!;
  const pt = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
  await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: end, touchPoints: end === 'touchEnd' ? [] : [] });
  await cdp.detach();
}

const openMidi = async (page: Page) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
};
const openScore = async (page: Page) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
  await expect(page.getByTestId('view-roll')).toHaveAttribute('aria-pressed', 'true');
};

test('실제 터치로 꾹 누르면 말풍선, 보기는 그대로 — 짧게 탭하면 바뀜', async ({ page }) => {
  await openScore(page);
  await touch(page, '[data-testid="view-sheet"]', 700);
  await expect(page.getByTestId('tip')).toHaveText('악보');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('view-roll')).toHaveAttribute('aria-pressed', 'true');
  await touch(page, '[data-testid="view-sheet"]', 60);
  await expect(page.getByTestId('view-sheet')).toHaveAttribute('aria-pressed', 'true');
});

test('긴 말풍선(MIDI 곡의 비활성 이유)도 화면 안에 들어오고 가로 스크롤이 생기지 않음', async ({ page }) => {
  await openMidi(page);
  for (const id of ['view-sheet', 'view-split', 'export-musicxml']) {
    await touch(page, `[data-testid="${id}"]`, 700);
    const tip = page.getByTestId('tip');
    await expect(tip, id).toHaveCount(1); // 한 번에 하나만
    const b = (await tip.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(412);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(412);
  }
});

test('꾹 누르다 취소돼도(스크롤 등) 다음 키보드 Enter는 바로 동작', async ({ page }) => {
  await openScore(page);
  await touch(page, '[data-testid="view-sheet"]', 700, 'touchCancel');
  await page.getByTestId('view-sheet').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('view-sheet')).toHaveAttribute('aria-pressed', 'true');
});

test('비활성 이유를 스크린리더 이름으로도 알려 줌', async ({ page }) => {
  await openMidi(page);
  await expect(page.getByTestId('view-sheet')).toHaveAttribute('aria-label', /악보.*MIDI 파일은 아직 악보로 볼 수 없습니다/);
  await expect(page.getByTestId('export-musicxml')).toHaveAttribute('aria-label', /내보내기.*MIDI/);
});
