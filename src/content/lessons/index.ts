/** 레슨 콘텐츠 로더: JSON을 읽어 검증한 뒤 과정·순서대로 정렬 */
import type { Lesson } from '../../core/lesson/types';
import { validateLesson } from '../../core/lesson/validate';
import { sortLessons } from '../../core/lesson/progress';

const modules = import.meta.glob<{ default: Lesson }>('./*.json', { eager: true });

export function loadLessons(): { lessons: Lesson[]; errors: string[] } {
  const all = Object.values(modules).map((m) => m.default);
  const errors = all.flatMap(validateLesson);
  const ids = all.map((l) => l.id);
  for (const id of new Set(ids)) if (ids.filter((x) => x === id).length > 1) errors.push(`레슨 id 중복: ${id}`);
  const keys = all.map((l) => `${l.course}:${l.order}`);
  for (const k of new Set(keys)) if (keys.filter((x) => x === k).length > 1) errors.push(`같은 과정에 같은 순서: ${k}`);
  return { lessons: sortLessons(all.filter((l) => validateLesson(l).length === 0)), errors };
}
