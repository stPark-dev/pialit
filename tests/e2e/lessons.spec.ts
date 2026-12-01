import { expect, test } from './fixtures';

test('레슨: 설명 → 직접 해보기(통과해야 다음) → 완료 → 다음 레슨, 새로고침 후 진행 유지 (E2E-07)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/learn');
  await page.getByTestId('lesson-keyboard-1').click();
  await expect(page.getByTestId('lesson-step')).toHaveText('스텝 1 / 2');
  await expect(page.getByTestId('keyboard-diagram')).toBeVisible();
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-step')).toHaveText('스텝 2 / 2');
  // 틀린 음 → 누른 음 알려 줌, 통과 전에는 완료 불가
  await page.locator('[data-midi="62"]').dispatchEvent('pointerdown');
  await expect(page.getByTestId('try-feedback')).toContainText('✕ 누른 음: 레4');
  await expect(page.getByTestId('lesson-finish')).toBeDisabled();
  await page.locator('[data-midi="60"]').dispatchEvent('pointerdown');
  await expect(page.getByTestId('try-feedback')).toContainText('✓');
  await expect(page.getByRole('status').filter({ hasText: '레슨 완료' })).toBeVisible();
  await page.getByTestId('lesson-next-lesson').click();
  await expect(page.getByRole('heading', { name: '계이름과 건반 위치' })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('lesson-keyboard-1')).toContainText('✓ 완료');
  expect(errors).toEqual([]);
});

test('레슨: 미니 퀴즈는 틀리면 다시, 모두 맞히면 통과', async ({ page }) => {
  await page.goto('/#/learn');
  await page.getByTestId('lesson-reading-1').click();
  for (let i = 0; i < 3; i++) await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-step')).toHaveText('스텝 4 / 4');
  await expect(page.getByTestId('staff-note')).toHaveAttribute('data-note', 'G4');
  await page.getByTestId('answer-A').click();
  await expect(page.getByText('다시 해 보세요')).toBeVisible();
  await page.getByTestId('answer-G').click();
  await expect(page.getByTestId('staff-note')).toHaveAttribute('data-note', 'F3');
  await page.getByTestId('answer-F').click();
  await expect(page.getByText('2문제 모두 맞혔어요')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: '레슨 완료' })).toBeVisible();
});

test('레슨: 순서대로 치기는 진행 표시, 체크리스트는 모두 체크해야 통과', async ({ page }) => {
  await page.goto('/#/learn');
  await page.getByTestId('lesson-reading-5').click();
  await page.getByTestId('lesson-next').click();
  for (const m of [48, 60]) await page.locator(`[data-midi="${m}"]`).dispatchEvent('pointerdown');
  await expect(page.getByTestId('try-feedback')).toContainText('2 / 3');
  await page.locator('[data-midi="72"]').dispatchEvent('pointerdown');
  await expect(page.getByTestId('try-feedback')).toContainText('✓');
  await page.getByRole('button', { name: '레슨 목록' }).click();
  await page.getByTestId('lesson-fingering-1').click();
  await expect(page.getByTestId('hand-diagram')).toBeVisible();
  await page.getByTestId('lesson-next').click();
  await page.getByTestId('lesson-next').click();
  const boxes = page.getByRole('checkbox');
  await expect(boxes).toHaveCount(3);
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await expect(page.getByTestId('lesson-finish')).toBeDisabled();
  await boxes.nth(2).check();
  await expect(page.getByRole('status').filter({ hasText: '레슨 완료' })).toBeVisible();
  await expect(page.getByTestId('lesson-next-lesson')).toBeEnabled(); // 완료하면 '다음 레슨'(운지법 2)으로
});

test('첫 실행 온보딩: 수준 선택 → 안내 → 첫 레슨 바로 시작, 이후에는 다시 나오지 않음', async ({ page }) => {
  await page.goto('/#/today');
  const onb = page.getByTestId('onboarding');
  await expect(onb).toBeVisible();
  await onb.getByRole('radio', { name: /악보를 처음 봐요/ }).click();
  await onb.getByRole('button', { name: '다음' }).click();
  await expect(onb).toContainText('디지털 피아노');
  await onb.getByRole('button', { name: '다음' }).click();
  await onb.getByRole('button', { name: '첫 레슨 시작' }).click();
  await expect(page.getByRole('heading', { name: '오선과 음자리표' })).toBeVisible();
  await page.getByTestId('nav-today').click();
  await expect(page.getByTestId('today-lesson')).toContainText('오선과 음자리표');
  await expect(page.getByTestId('onboarding')).toHaveCount(0);
});

test('설정: 테마 선택은 새로고침 후에도 유지', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('radio', { name: '다크' }).check();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 14, 20)'); // --bg 다크 #0B0E14
  await page.getByRole('radio', { name: '시스템 설정 따름' }).check();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('설정: 백업 내보내기 → 전체 초기화 → 가져오기로 복원 (E2E-11)', async ({ page }, info) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  await page.getByLabel('악보함으로 돌아가기').click();
  await page.getByTestId('nav-settings').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('backup-export').click();
  const file = info.outputPath('backup.json');
  await (await download).saveAs(file);
  await page.getByRole('button', { name: '전체 초기화' }).click();
  await expect(page.getByRole('dialog', { name: '모든 데이터를 지울까요?' })).toBeVisible();
  await page.getByTestId('settings-confirm-confirm').click();
  await expect(page.getByText('✓ 전체 초기화 완료')).toBeVisible();
  await page.getByTestId('nav-library').click();
  await expect(page.getByText('아직 등록한 곡이 없습니다')).toBeVisible();
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('backup-file').setInputFiles(file);
  await page.getByTestId('settings-confirm-confirm').click();
  await expect(page.getByText('✓ 백업 가져오기 완료')).toBeVisible();
  await page.getByTestId('nav-library').click();
  await expect(page.getByTestId('library-item')).toContainText('two-hand-scale');
});

test('리뷰: 레슨 건반도 PC 키보드(A = 가운데 도)로 칠 수 있음', async ({ page }) => {
  await page.goto('/#/learn');
  await page.getByTestId('lesson-keyboard-1').click();
  await page.getByTestId('lesson-next').click();
  await page.keyboard.press('KeyA');
  await expect(page.getByTestId('try-feedback')).toContainText('✓');
});

test('리뷰 중간-3: 미니 퀴즈 건반 범위는 음자리표 기준 고정 (정답이 가운데로 오지 않음)', async ({ page }) => {
  await page.goto('/#/learn');
  await page.getByTestId('lesson-reading-2').click();
  for (let i = 0; i < 2; i++) await page.getByTestId('lesson-next').click();
  await page.locator('[data-midi="67"]').dispatchEvent('pointerdown');
  await page.getByTestId('lesson-next').click();
  for (const s of ['E', 'A', 'C', 'F']) await page.getByTestId(`answer-${s}`).click();
  await expect(page.getByTestId('staff-note')).toHaveAttribute('data-note', 'D5');
  await expect(page.locator('[data-midi="55"]')).toHaveCount(1);
  await expect(page.locator('[data-midi="86"]')).toHaveCount(1);
});

test('리뷰 치명적-2: 저장소에 손상된 기록이 있어도 앱이 깨지지 않음', async ({ page }) => {
  await page.goto('/#/learn');
  await expect(page.getByTestId('lesson-reading-1')).toBeVisible();
  await page.evaluate(async () => {
    await new Promise<void>((res, rej) => {
      const open = indexedDB.open('pialit-learning');
      open.onsuccess = () => {
        const t = open.result.transaction(['lessons', 'items'], 'readwrite');
        t.objectStore('lessons').put({ lessonId: 'reading-1', stepIndex: 'zz' });
        t.objectStore('items').put({ key: 'T01:treble:E4' });
        t.oncomplete = () => (open.result.close(), res());
        t.onerror = () => rej(t.error);
      };
      open.onerror = () => rej(open.error);
    });
  });
  await page.reload();
  await expect(page.getByTestId('lesson-reading-1')).toContainText('시작 전');
  await page.getByTestId('lesson-reading-1').click();
  await expect(page.getByTestId('lesson-step')).toHaveText('스텝 1 / 4');
  await page.getByTestId('nav-quiz').click();
  await expect(page.getByTestId('quiz-start')).toBeEnabled();
});
