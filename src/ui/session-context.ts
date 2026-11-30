import { createContext, useContext, useSyncExternalStore } from 'react';
import type { PracticeSession, SessionSnapshot } from '../app/practice-session';

export const SessionContext = createContext<PracticeSession | null>(null);

export function useSession(): PracticeSession {
  const s = useContext(SessionContext);
  if (!s) throw new Error('SessionContext가 없습니다');
  return s;
}

export function useSnapshot(): SessionSnapshot {
  const s = useSession();
  return useSyncExternalStore(s.subscribe, s.getSnapshot);
}
