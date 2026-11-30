import { createContext, useContext, useSyncExternalStore } from 'react';
import type { QuizService, QuizSnapshot } from '../app/quiz-service';

export const QuizContext = createContext<QuizService | null>(null);

export function useQuiz(): QuizService {
  const q = useContext(QuizContext);
  if (!q) throw new Error('QuizContext가 없습니다');
  return q;
}

export function useQuizSnapshot(): QuizSnapshot {
  const q = useQuiz();
  return useSyncExternalStore(q.subscribe, q.getSnapshot);
}
