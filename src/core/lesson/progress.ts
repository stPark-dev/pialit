/** 레슨 진행 계산 (LRN-05, DATA-06) */
import type { CourseId, Lesson, LessonProgress } from './types';

const COURSE_ORDER: readonly CourseId[] = ['reading', 'keyboard', 'fingering'];

export function interactiveSteps(l: Lesson): number[] {
  return l.steps.flatMap((s, i) => (s.kind === 'try' || s.kind === 'quiz' || s.kind === 'checklist' ? [i] : []));
}

/** 설명 스텝은 언제나, 상호작용 스텝은 통과해야 다음으로 */
export function canAdvance(l: Lesson, p: LessonProgress, stepIndex: number): boolean {
  return !interactiveSteps(l).includes(stepIndex) || p.passed.includes(stepIndex);
}

export function markPassed(l: Lesson, p: LessonProgress, stepIndex: number, now: number): LessonProgress {
  const passed = p.passed.includes(stepIndex) ? p.passed : [...p.passed, stepIndex].sort((a, b) => a - b);
  return { ...p, passed, completed: interactiveSteps(l).every((i) => passed.includes(i)), updatedAt: now };
}

export function emptyProgress(lessonId: string): LessonProgress {
  return { lessonId, stepIndex: 0, passed: [], completed: false, updatedAt: 0 };
}

export function sortLessons(lessons: readonly Lesson[]): Lesson[] {
  return [...lessons].sort((a, b) => COURSE_ORDER.indexOf(a.course) - COURSE_ORDER.indexOf(b.course) || a.order - b.order);
}

/** 과정·순서 기준으로 완료하지 않은 첫 레슨 */
export function nextLesson(lessons: readonly Lesson[], progress: Readonly<Record<string, LessonProgress>>): Lesson | null {
  return sortLessons(lessons).find((l) => !progress[l.id]?.completed) ?? null;
}
