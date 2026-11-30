import { describe, expect, it } from 'vitest';
import { validateLesson } from './validate';
import { TryChecker } from './try-checker';
import { interactiveSteps, markPassed, nextLesson, canAdvance } from './progress';
import type { Lesson, LessonProgress } from './types';

const base: Lesson = {
  id: 'l1', course: 'reading', order: 1, version: 1, title: '오선', summary: '요약',
  steps: [
    { kind: 'explain', body: ['설명'] },
    { kind: 'try', prompt: '도를 눌러 보세요', range: [60, 72], expect: { mode: 'any', notes: [60] } },
  ],
};

describe('validateLesson (LRN-01)', () => {
  it('정상 레슨은 오류 없음', () => {
    expect(validateLesson(base)).toEqual([]);
  });
  it('상호작용 스텝이 없으면 오류 (읽기만으로 완료 불가, LRN §3.1)', () => {
    expect(validateLesson({ ...base, steps: [{ kind: 'explain', body: ['x'] }] }).join()).toMatch(/직접 해보기/);
  });
  it('기대 음이 건반 범위 밖이거나 88건반 밖이면 오류', () => {
    const bad = { ...base, steps: [{ kind: 'try' as const, prompt: 'p', range: [60, 72] as const, expect: { mode: 'any' as const, notes: [80] } }] };
    expect(validateLesson(bad).join()).toMatch(/범위/);
    const bad2 = { ...base, steps: [{ kind: 'try' as const, prompt: 'p', range: [10, 20] as const, expect: { mode: 'any' as const, notes: [12] } }] };
    expect(validateLesson(bad2).join()).toMatch(/88/);
  });
  it('빈 문자열·알 수 없는 종류·잘못된 음 이름은 오류', () => {
    expect(validateLesson({ ...base, title: '' }).length).toBeGreaterThan(0);
    expect(validateLesson({ ...base, steps: [...base.steps, { kind: 'video' } as never] }).join()).toMatch(/종류/);
    expect(validateLesson({ ...base, steps: [...base.steps, { kind: 'explain', body: ['x'], visual: { kind: 'staff', clef: 'treble', notes: [{ step: 'H' as never, octave: 4 }] } }] }).join()).toMatch(/음/);
  });
  it('리뷰 중간-4: 깨진 문항·역순 범위·정수 아닌 강조·잘못된 손·중복 화음음·누락 필드는 오류 메시지 (예외 아님)', () => {
    const t = (step: unknown) => validateLesson({ ...base, steps: [...base.steps, step as never] });
    expect(t({ kind: 'quiz', questions: [{ type: 'T02', clef: 'treble', step: 'C' }] }).join()).toMatch(/문제/);
    expect(t({ kind: 'try', prompt: 'p', range: [72, 60], expect: { mode: 'any', notes: [65] } }).join()).toMatch(/범위/);
    expect(t({ kind: 'explain', body: ['x'], visual: { kind: 'keyboard', lo: 48, hi: 72, highlight: [{ midi: 60.5 }] } }).join()).toMatch(/강조/);
    expect(t({ kind: 'explain', body: ['x'], visual: { kind: 'hand', hand: 'X' } }).join()).toMatch(/손/);
    expect(t({ kind: 'try', prompt: 'p', range: [60, 72], expect: { mode: 'chord', notes: [60, 60] } }).join()).toMatch(/중복/);
    expect(() => t({ kind: 'try', prompt: 'p', range: [60, 72] })).not.toThrow();
    expect(t({ kind: 'try', prompt: 'p', range: [60, 72] }).join()).toMatch(/기대/);
    expect(validateLesson({ ...base, version: 0 }).join()).toMatch(/버전/);
  });
  it('화음 기대는 2~5음, 순서 기대는 1음 이상', () => {
    const chord1 = { ...base, steps: [{ kind: 'try' as const, prompt: 'p', range: [60, 72] as const, expect: { mode: 'chord' as const, notes: [60] } }] };
    expect(validateLesson(chord1).join()).toMatch(/화음/);
  });
});

describe('TryChecker (LRN-04)', () => {
  it('sequence: 순서대로 맞히면 통과, 틀린 음은 그 음을 알려 주고 진행은 유지', () => {
    const c = new TryChecker({ mode: 'sequence', notes: [60, 62, 64] });
    expect(c.press(60)).toMatchObject({ status: 'progress', progress: 1 });
    expect(c.press(65)).toMatchObject({ status: 'wrong', wrongMidi: 65, progress: 1, expectedNext: 62 });
    expect(c.press(62)).toMatchObject({ status: 'progress', progress: 2 });
    expect(c.press(64)).toMatchObject({ status: 'pass', progress: 3 });
  });
  it('chord: 구성음을 모두 누르면 통과 (순서 무관 — 화면 건반·키보드는 동시에 여러 음을 누를 수 없음), 틀린 음은 처음부터', () => {
    const c = new TryChecker({ mode: 'chord', notes: [60, 64, 67] });
    expect(c.press(64)).toMatchObject({ status: 'progress', progress: 1 });
    expect(c.press(60)).toMatchObject({ status: 'progress', progress: 2 });
    expect(c.press(66)).toMatchObject({ status: 'wrong', wrongMidi: 66, progress: 0 });
    c.press(67);
    c.press(60);
    expect(c.press(64).status).toBe('pass');
  });
  it('any: 목록의 음 중 하나면 통과', () => {
    const c = new TryChecker({ mode: 'any', notes: [60, 72] });
    expect(c.press(61).status).toBe('wrong');
    expect(c.press(72).status).toBe('pass');
  });
  it('통과 후 입력은 무시, reset으로 다시', () => {
    const c = new TryChecker({ mode: 'any', notes: [60] });
    c.press(60);
    expect(c.press(61).status).toBe('pass');
    c.reset();
    expect(c.press(61).status).toBe('wrong');
  });
});

describe('레슨 진행 (LRN-05, DATA-06)', () => {
  it('상호작용 스텝 = try·quiz·checklist', () => {
    expect(interactiveSteps(base)).toEqual([1]);
  });
  it('상호작용 스텝을 모두 통과하면 완료, 설명 스텝은 바로 넘어갈 수 있음', () => {
    let p: LessonProgress = { lessonId: 'l1', stepIndex: 0, passed: [], completed: false, updatedAt: 0 };
    expect(canAdvance(base, p, 0)).toBe(true);
    expect(canAdvance(base, p, 1)).toBe(false);
    p = markPassed(base, p, 1, 100);
    expect(p).toMatchObject({ passed: [1], completed: true, updatedAt: 100 });
    expect(canAdvance(base, p, 1)).toBe(true);
    expect(markPassed(base, p, 1, 200).passed).toEqual([1]);
  });
  it('다음 레슨: 완료하지 않은 첫 레슨(과정·순서 기준), 모두 완료면 null', () => {
    const l2 = { ...base, id: 'l2', order: 2 };
    const k1 = { ...base, id: 'k1', course: 'keyboard' as const, order: 1 };
    const lessons = [k1, l2, base];
    expect(nextLesson(lessons, {})!.id).toBe('l1');
    expect(nextLesson(lessons, { l1: { lessonId: 'l1', stepIndex: 1, passed: [1], completed: true, updatedAt: 1 } })!.id).toBe('l2');
    const all = Object.fromEntries(lessons.map((l) => [l.id, { lessonId: l.id, stepIndex: 0, passed: [], completed: true, updatedAt: 1 }]));
    expect(nextLesson(lessons, all)).toBeNull();
  });
});
