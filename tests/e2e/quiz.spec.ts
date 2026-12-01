import { expect, test, type Page } from './fixtures';

const MIDI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = (name: string) => (Number(name.slice(1)) + 1) * 12 + MIDI[name[0]!]!;

async function setup(page: Page, type: '계이름 맞히기' | '건반 누르기' | '음표 고르기', length = '10') {
  await page.goto('/#/quiz');
  await expect(page.getByTestId('quiz-start')).toBeVisible({ timeout: 15_000 });
  const btn = (t: string) => page.getByRole('button', { name: t, exact: true });
  // 원하는 유형을 먼저 켜고, 나머지를 끈다 (UI는 유형이 하나도 없게 되는 것을 막음)
  if ((await btn(type).getAttribute('aria-pressed')) !== 'true') await btn(type).click();
  await expect(btn(type)).toHaveAttribute('aria-pressed', 'true');
  for (const t of ['계이름 맞히기', '건반 누르기', '음표 고르기'].filter((x) => x !== type)) {
    if ((await btn(t).getAttribute('aria-pressed')) === 'true') {
      await btn(t).click();
      await expect(btn(t)).toHaveAttribute('aria-pressed', 'false');
    }
  }
  await page.getByLabel('문제 수').selectOption(length);
  await page.getByTestId('quiz-start').click();
  await expect(page.getByTestId('quiz-progress')).toHaveText(`1 / ${length}`);
}

const currentNote = (page: Page) => page.getByTestId('staff-note').first().getAttribute('data-note');

test('T01: 정답은 자동 진행, 오답은 정답 표시 후 "다음", 숫자 단축키, 요약·숙련도 저장', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await setup(page, '계이름 맞히기');
  await page.screenshot({ path: 'spikes/output/quiz-t01.png' });
  // 1번: 정답 클릭 → 자동 진행 (정답 표시는 300ms만 보여 부하가 있으면 놓칠 수 있으므로, 오답이면 멈추는 진행으로 확인)
  let note = (await currentNote(page))!;
  await page.getByTestId(`answer-${note[0]}`).click();
  await expect(page.getByTestId('quiz-progress')).toHaveText('2 / 10');
  // 2번: 오답
  note = (await currentNote(page))!;
  const wrong = note[0] === 'C' ? 'D' : 'C';
  await page.getByTestId(`answer-${wrong}`).click();
  await expect(page.getByTestId('quiz-feedback')).toContainText('✕ 오답');
  await expect(page.getByTestId(`answer-${note[0]}`)).toContainText('✓');
  await page.getByRole('button', { name: '다음' }).click();
  // 나머지: 숫자 단축키로 정답
  for (let i = 3; i <= 10; i++) {
    await expect(page.getByTestId('quiz-progress')).toHaveText(`${i} / 10`);
    note = (await currentNote(page))!;
    await page.keyboard.press(String('CDEFGAB'.indexOf(note[0]!) + 1));
    if (i < 10) await expect(page.getByTestId('quiz-progress')).toHaveText(`${i + 1} / 10`);
  }
  await expect(page.getByTestId('quiz-summary')).toBeVisible();
  await expect(page.getByTestId('quiz-summary')).toContainText('9 / 10');
  await expect(page.getByTestId('quiz-summary')).toContainText('틀린 음');
  await page.getByRole('button', { name: '퀴즈 홈' }).click();
  await page.reload();
  await expect(page.getByTestId('mastery-treble')).toContainText('%');
  await page.screenshot({ path: 'spikes/output/quiz-home.png', fullPage: true });
  await page.getByTestId('nav-today').click();
  // 틀린 음은 세션 안에서 다시 맞혔으므로 1일 뒤로 넘어가 지금 복습 대상은 없다 (맞힌 문제를 '복습 대기'로 세던 버그 수정 확인)
  await expect(page.getByTestId('today-review')).toContainText('지금 기한이 된 복습 문제는 없습니다');
  await expect(page.getByTestId('today-week')).toContainText('퀴즈 10문제 · 정답률 90%');
  expect(errors).toEqual([]);
});

test('T02: 오선 음표에 맞는 건반 누르기 (옥타브까지), 오답이면 정답·오답 건반 표시', async ({ page }) => {
  await setup(page, '건반 누르기');
  let note = (await currentNote(page))!;
  await page.locator(`[data-midi="${midiOf(note)}"]`).dispatchEvent('pointerdown');
  // 정답 표시는 300ms 뒤 자동 진행으로 사라지므로, 멈추지 않고 넘어갔는지로 확인 (오답이면 멈춤)
  await expect(page.getByTestId('quiz-progress')).toHaveText('2 / 10');
  note = (await currentNote(page))!;
  const target = midiOf(note);
  // 오답: 화면에 있는 다른 흰 건반 (출제 음역 ±2 여유가 있어 위·아래 이웃 중 하나는 항상 존재)
  const wrong = (await page.locator(`[data-midi="${target + 2}"]`).count()) ? target + 2 : target - 2;
  const wrongKey = page.locator(`[data-midi="${wrong}"]`);
  await expect(wrongKey).toHaveCount(1);
  await wrongKey.dispatchEvent('pointerdown');
  await expect(page.getByTestId('quiz-feedback')).toContainText('✕ 오답');
  await expect(page.locator(`[data-midi="${target}"]`)).toHaveText('✓');
  await expect(page.locator(`[data-midi="${target}"]`)).toHaveCSS('background-color', 'rgb(42, 127, 79)'); // --ok
  await expect(wrongKey).toHaveText('✕');
  await expect(wrongKey).toHaveCSS('background-color', 'rgb(191, 61, 53)'); // --err
});

test('T03: 표시된 건반의 음을 4개 보기에서 고르기', async ({ page }) => {
  await setup(page, '음표 고르기');
  const choices = page.getByTestId('choice');
  await expect(choices).toHaveCount(4);
  await page.screenshot({ path: 'spikes/output/quiz-t03.png' });
  const target = page.locator('[data-mark="target"]');
  await expect(target).toHaveCSS('background-color', 'rgb(20, 89, 207)'); // --key-held: 실제로 보여야 함
  const targetMidi = Number(await target.getAttribute('data-midi'));
  const notes = await choices.locator('[data-testid="staff-note"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-note')));
  const idx = notes.findIndex((n) => n && midiOf(n) === targetMidi);
  expect(idx).toBeGreaterThanOrEqual(0);
  await choices.nth(idx).click();
  await expect(page.getByTestId('quiz-progress')).toHaveText('2 / 10');
});

test('리뷰 높음-4: 건반을 키보드(포커스 + Enter)로 눌러 답하고, 건반·보기에 접근성 이름이 있음', async ({ page }) => {
  await setup(page, '건반 누르기');
  const note = (await currentNote(page))!;
  const key = page.locator(`[data-midi="${midiOf(note)}"]`);
  await expect(key).toHaveAttribute('aria-label', /건반$/);
  await expect(key).not.toHaveAttribute('aria-label', '건반');
  await key.focus();
  await page.keyboard.press('Enter');
  // 정답이면 자동 진행 (오답이면 "다음"을 기다리며 멈춤)
  await expect(page.getByTestId('quiz-progress')).toHaveText('2 / 10');
});

test('리뷰 높음-4: 음표 고르기 보기는 오선 위치를 읽어 줌', async ({ page }) => {
  await setup(page, '음표 고르기');
  await expect(page.getByTestId('choice').first()).toHaveAttribute('aria-label', /^보기 1: 높은음자리표, /);
});

test('정답 후 자동 진행을 끄면 "다음"으로 넘어감', async ({ page }) => {
  await page.goto('/#/quiz');
  await expect(page.getByTestId('quiz-start')).toBeEnabled({ timeout: 15_000 });
  const auto = page.getByLabel('정답 후 자동 진행');
  await expect(auto).toBeChecked();
  await auto.uncheck();
  await expect(auto).not.toBeChecked();
  await page.getByTestId('quiz-start').click();
  const note = (await currentNote(page))!;
  await page.getByTestId(`answer-${note[0]}`).click();
  await expect(page.getByTestId('quiz-feedback')).toContainText('✓ 정답');
  await page.waitForTimeout(800);
  await expect(page.getByTestId('quiz-progress')).toHaveText(/^1 \//);
  await page.getByRole('button', { name: '다음' }).click();
  await expect(page.getByTestId('quiz-progress')).toHaveText(/^2 \//);
});

test('휴대폰 뒤로 가기: 앱 안에서 이전 화면으로', async ({ page }) => {
  await page.goto('/#/today');
  await page.getByTestId('nav-quiz').click();
  await page.getByTestId('nav-library').click();
  await page.goBack();
  await expect(page.getByTestId('nav-quiz')).toHaveAttribute('aria-current', 'page');
});

test('정답 피드백 "✓ 정답"이 표시된 뒤 자동 진행 (시계를 멈춰 300ms 표시를 확인)', async ({ page }) => {
  await page.clock.install();
  await setup(page, '계이름 맞히기');
  const note = (await currentNote(page))!;
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.getByTestId(`answer-${note[0]}`).click();
  await expect(page.getByTestId('quiz-feedback')).toContainText('✓ 정답');
  await expect(page.getByTestId('quiz-progress')).toHaveText('1 / 10');
  await page.clock.runFor(400);
  await expect(page.getByTestId('quiz-progress')).toHaveText('2 / 10');
});
