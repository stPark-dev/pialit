import { expect, test } from './fixtures';

/** DESIGN.md v0.3 §5.4 인터랙션: 바텀시트·세그먼트·탭 인디케이터·화면 전환·동작 줄이기·햅틱이 실제로 동작하는지 */

/** 모션 기능 조각을 받아 애니메이션이 켜질 때까지 */
const motionReady = (page: import('@playwright/test').Page) => expect(page.locator('html')).toHaveAttribute('data-motion', 'ready');

const center = async (loc: import('@playwright/test').Locator) => {
  const b = (await loc.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width };
};

test.describe('바텀시트', () => {
  test('열면 포커스가 시트 안(현재 선택)으로, Tab은 시트 안에서만 돌고, Esc로 닫으면 연 버튼으로 포커스 복귀', async ({ page }) => {
    await page.goto('/#/settings');
    const opener = page.getByTestId('naming-open');
    await opener.click();
    const sheet = page.getByRole('dialog', { name: '계이름 표기' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('radio', { name: '도레미 (고정도)' })).toBeFocused();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('항목을 고르면 값이 바뀌고 시트가 닫힘', async ({ page }) => {
    await page.goto('/#/settings');
    await page.getByTestId('naming-open').click();
    await page.getByRole('dialog', { name: '계이름 표기' }).getByRole('radio', { name: 'C D E (영문)' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByTestId('naming-open')).toContainText('C D E (영문)');
  });

  test('손잡이를 충분히 끌어내리면 닫히고(곡은 그대로), 조금만 끌면 제자리로 돌아옴. 어두운 바탕을 눌러도 닫힘', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
    await page.getByLabel('악보함으로 돌아가기').click();
    await motionReady(page);
    const del = page.getByRole('button', { name: 'two-hand-scale 삭제' });
    const sheet = page.getByRole('dialog', { name: '이 곡을 삭제할까요?' });
    const handle = page.getByTestId('delete-confirm-handle');

    await del.click();
    await expect(sheet).toBeVisible();
    // 올라오는 spring이 자리 잡을 때까지 (위치가 더 바뀌지 않을 때)
    let restY = -1;
    await expect.poll(async () => {
      const y = (await sheet.boundingBox())!.y;
      const settled = Math.abs(y - restY) < 0.5;
      restY = y;
      return settled;
    }).toBe(true);
    let h = await center(handle);
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x, h.y + 30, { steps: 6 });
    await page.mouse.up();
    await expect(sheet).toBeVisible();
    await expect.poll(async () => Math.abs((await sheet.boundingBox())!.y - restY)).toBeLessThan(3);

    h = await center(handle);
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x, h.y + 260, { steps: 12 });
    await page.mouse.up();
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('library-item')).toHaveCount(1);

    await del.click();
    await expect(sheet).toBeVisible();
    await page.mouse.click(10, 10); // 시트 바깥 어두운 바탕
    await expect(sheet).toBeHidden();
    await expect(page.getByTestId('library-item')).toHaveCount(1);
  });

  test('시트가 열려 있는 동안 연습 단축키(숫자 운지)는 무시하고, Esc는 시트만 닫음', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('sheet').locator('svg')).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-kind="auto"]').first().click();
    await page.keyboard.press('Digit1');
    await page.getByTestId('edit-reset').click();
    await expect(page.getByRole('dialog', { name: '내 수정을 모두 되돌릴까요?' })).toBeVisible();
    await page.keyboard.press('Digit3'); // 운지 단축키는 무시돼야 함
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    const snap = await page.evaluate(() => (window as any).__session.getSnapshot());
    expect(Object.values(snap.edits.fingering)).toEqual([1]);
    expect(snap.selectedId).not.toBeNull(); // Esc는 시트만 닫고 음 선택은 그대로
  });
});

test.describe('세그먼트·탭 인디케이터', () => {
  test('연습 보기를 바꾸면 값은 즉시 바뀌고, 흰 선택 표시가 고른 칸으로 미끄러져 감', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await expect(page.getByTestId('view-split')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('view-roll').click();
    await expect(page.getByTestId('view-roll')).toHaveAttribute('aria-pressed', 'true'); // 즉시
    await expect(page.getByTestId('view-split')).toHaveAttribute('aria-pressed', 'false');
    const pill = page.getByRole('group', { name: '보기' }).locator('span[aria-hidden="true"]');
    await expect(pill).toHaveCount(1);
    await expect.poll(async () => Math.abs((await center(pill)).x - (await center(page.getByTestId('view-roll'))).x)).toBeLessThan(2);
  });

  test('하단 탭 인디케이터가 선택한 탭으로 이동', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/today');
    await page.getByTestId('nav-quiz').click();
    const indicator = page.getByTestId('nav-quiz').locator('span[aria-hidden="true"]');
    await expect(indicator).toHaveCount(1);
    await expect(page.getByTestId('nav-today').locator('span[aria-hidden="true"]')).toHaveCount(0);
    await expect.poll(async () => Math.abs((await center(indicator)).x - (await center(page.getByTestId('nav-quiz'))).x)).toBeLessThan(2);
  });
});

test.describe('화면 전환', () => {
  test('탭을 빠르게 연속으로 눌러도 마지막 화면 하나만 남고, 전환 중에도 바로 조작 가능', async ({ page }) => {
    await page.goto('/#/today');
    for (const t of ['learn', 'quiz', 'library', 'settings']) await page.getByTestId(`nav-${t}`).click();
    await page.getByTestId('naming-open').click(); // 전환 애니메이션을 기다리지 않고 바로
    await expect(page.getByRole('dialog', { name: '계이름 표기' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveText('설정');
  });

  test('들어오는 화면은 옆에서 미끄러져 들어와 제자리에 정착', async ({ page }) => {
    await page.goto('/#/today');
    await motionReady(page);
    // 매 프레임 화면 래퍼의 transform을 기록 — 실제로 이동이 있었는지 확인
    await page.evaluate(() => {
      const seen: string[] = ((window as any).__tx = []);
      const t0 = performance.now();
      const tick = () => {
        const h = [...document.querySelectorAll('h1')].find((x) => x.textContent === '설정');
        const w = h?.closest('[data-testid="screen"]');
        if (w) seen.push(getComputedStyle(w).transform);
        if (performance.now() - t0 < 1500) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.getByTestId('nav-settings').click();
    await expect.poll(() => page.evaluate(() => ((window as any).__tx as string[]).some((t) => /^matrix\(1, 0, 0, 1, (?!0,)[\d.]+, 0\)$/.test(t)))).toBe(true);
    const wrapper = page.getByTestId('screen');
    await expect.poll(() => wrapper.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await expect.poll(() => wrapper.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });
});

test.describe('동작 줄이기 (DESIGN.md §5.4.5)', () => {
  test('시스템 동작 줄이기: 화면 전환에 이동이 없음 (처음부터 제자리)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/#/today');
    await motionReady(page);
    await page.evaluate(() => {
      const seen: string[] = ((window as any).__tx = []);
      const t0 = performance.now();
      const tick = () => {
        const h = [...document.querySelectorAll('h1')].find((x) => x.textContent === '설정');
        const w = h?.closest('[data-testid="screen"]');
        if (w) seen.push(getComputedStyle(w).transform);
        if (performance.now() - t0 < 800) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.getByTestId('nav-settings').click();
    await page.waitForTimeout(900);
    const seen = await page.evaluate(() => (window as any).__tx as string[]);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)')).toBe(true);
  });

  test('앱 설정의 동작 줄이기: 켜면 저장되고 새로고침 후에도 유지, 버튼 누름 축소가 꺼짐', async ({ page }) => {
    await page.goto('/#/settings');
    await page.getByLabel('동작 줄이기').check();
    await expect(page.locator('html')).toHaveClass(/reduce-motion/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/reduce-motion/);
    await expect(page.getByLabel('동작 줄이기')).toBeChecked();
    const btn = page.getByRole('button', { name: '백업 내보내기' });
    await btn.scrollIntoViewIfNeeded();
    const b = await center(btn);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    expect(await btn.evaluate((el) => getComputedStyle(el).scale)).toBe('none');
    await page.mouse.up();
  });

  test('동작 줄이기가 아니면 버튼을 누르는 동안 살짝 줄어듦', async ({ page }) => {
    await page.goto('/#/settings');
    await motionReady(page);
    const btn = page.getByRole('button', { name: '백업 내보내기' });
    await btn.scrollIntoViewIfNeeded();
    const b = await center(btn);
    await page.mouse.move(b.x, b.y);
    await page.mouse.down();
    await expect.poll(() => btn.evaluate((el) => getComputedStyle(el).scale)).toBe('0.97');
    await page.mouse.up();
    await expect.poll(() => btn.evaluate((el) => getComputedStyle(el).scale)).not.toBe('0.97');
  });
});

test.describe('햅틱 (웹: navigator.vibrate)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__vibrations = [];
      Object.defineProperty(navigator, 'vibrate', { value: (p: number | number[]) => ((window as any).__vibrations.push(p), true), configurable: true });
    });
  });

  const answerFirstCorrectly = async (page: import('@playwright/test').Page) => {
    await page.goto('/#/quiz');
    await expect(page.getByTestId('quiz-start')).toBeEnabled({ timeout: 15_000 });
    await page.getByTestId('quiz-start').click();
    const note = await page.getByTestId('staff-note').first().getAttribute('data-note');
    await page.getByTestId(`answer-${note![0]}`).click();
    await expect(page.getByTestId('quiz-progress')).toHaveText(/^2 \//);
  };

  test('정답이면 짧게 진동', async ({ page }) => {
    await answerFirstCorrectly(page);
    expect(await page.evaluate(() => (window as any).__vibrations)).toContainEqual(10);
  });

  test('설정에서 햅틱을 끄면 진동하지 않음', async ({ page }) => {
    await page.goto('/#/settings');
    await page.getByLabel('햅틱').uncheck();
    await answerFirstCorrectly(page);
    expect(await page.evaluate(() => (window as any).__vibrations)).toEqual([]);
  });
});

test.describe('리뷰 반영: 모션이 기능을 막지 않음', () => {
  test('H1: 모션 기능 조각을 못 받아도 첫 화면·화면 이동·바텀시트가 정상 표시되고 조작 가능', async ({ page }) => {
    await page.route('**/src/ui/motion/features.ts*', (r) => r.abort());
    await page.route('**/assets/features-*.js', (r) => r.abort());
    await page.goto('/#/settings');
    const screen = page.getByTestId('screen');
    await expect(screen).toBeVisible();
    await expect.poll(() => screen.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await page.getByTestId('nav-library').click();
    await expect(page.locator('h1')).toHaveText('악보함');
    await expect.poll(() => page.getByTestId('screen').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await page.getByTestId('nav-settings').click();
    await page.getByTestId('naming-open').click();
    const sheet = page.getByRole('dialog', { name: '계이름 표기' });
    await expect(sheet).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('H2: 확인 버튼을 빠르게 두 번 눌러도 작업은 한 번만 (닫히는 시트는 조작되지 않음)', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
    await page.getByLabel('악보함으로 돌아가기').click();
    await page.evaluate(() => {
      const lib = (window as any).__session.library;
      const orig = lib.remove.bind(lib);
      (window as any).__removes = 0;
      lib.remove = (id: string) => ((window as any).__removes++, orig(id));
    });
    await page.getByRole('button', { name: 'two-hand-scale 삭제' }).click();
    await page.getByTestId('delete-confirm-confirm').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.getByText('아직 등록한 곡이 없어요')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__removes)).toBe(1);
  });

  test('M1: 곡을 삭제한 뒤 포커스가 사라지지 않고 악보함 안에 남음', async ({ page }) => {
    await page.goto('/#/library');
    await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
    await page.getByLabel('악보함으로 돌아가기').click();
    await page.getByTestId('file').setInputFiles('tests/fixtures/minuet-excerpt.musicxml');
    await page.getByLabel('악보함으로 돌아가기').click();
    await expect(page.getByTestId('library-item')).toHaveCount(2);
    await page.getByRole('button', { name: 'two-hand-scale 삭제' }).click();
    await page.getByTestId('delete-confirm-confirm').click();
    await expect(page.getByTestId('library-item')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  });
});
