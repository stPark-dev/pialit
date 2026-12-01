import { expect, test } from './fixtures';

/** 휴대폰 폭에서 누를 수 있는 요소는 44×44px 이상 (DESIGN.md §8 최소 터치 대상) */
const MIN = 44;

async function smallTargets(page: import('@playwright/test').Page) {
  return page.evaluate((min) => {
    const els = [...document.querySelectorAll<HTMLElement>('button, select, [role="radio"], label:has(input[type="radio"]), input[type="checkbox"]')];
    return els
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || style.visibility === 'hidden') return false; // 숨김
        if (el.closest('[data-midi]') || el.matches('[data-midi]')) return false; // 건반은 건반 크기를 따름
        if (el.matches('input[type="checkbox"]')) return el.closest('label') === null && (r.width < min || r.height < min); // 라벨 전체가 터치 대상
        return r.width < min - 0.5 || r.height < min - 0.5;
      })
      .map((el) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 20)}" ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`);
  }, MIN);
}

test.use({ viewport: { width: 360, height: 780 } });

for (const route of ['today', 'learn', 'quiz', 'library', 'settings']) {
  test(`터치 대상 ≥ ${MIN}px: ${route}`, async ({ page }) => {
    await page.goto(`/#/${route}`);
    await page.waitForLoadState('networkidle');
    expect(await smallTargets(page)).toEqual([]);
  });
}

test(`터치 대상 ≥ ${MIN}px: 연습 화면 (조작 바·운지 편집)`, async ({ page }) => {
  await page.goto('/#/library');
  await page.getByTestId('file').setInputFiles('tests/fixtures/two-hand-scale.mid');
  await expect(page.getByTestId('title')).toHaveText('two-hand-scale');
  expect(await smallTargets(page)).toEqual([]);
});
