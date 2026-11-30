import { createContext, useContext, useSyncExternalStore } from 'react';
import type { LessonService, LessonSnapshot } from '../app/lesson-service';

export const LessonContext = createContext<LessonService | null>(null);

export function useLessons(): LessonService {
  const l = useContext(LessonContext);
  if (!l) throw new Error('LessonContext가 없습니다');
  return l;
}

export function useLessonSnapshot(): LessonSnapshot {
  const l = useLessons();
  return useSyncExternalStore(l.subscribe, l.getSnapshot);
}
