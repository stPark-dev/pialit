import { useEffect, useState } from 'react';
import { PracticeSession } from '../app/practice-session';
import { SessionContext } from './session-context';
import { LibraryScreen } from './LibraryScreen';
import { PracticeScreen } from './PracticeScreen';

export function App() {
  const [session] = useState(() => new PracticeSession());
  const [screen, setScreen] = useState<'library' | 'practice'>('library');
  if (import.meta.env.DEV) (window as unknown as { __session: PracticeSession }).__session = session;

  // 첫 사용자 조작에서 오디오 잠금 해제 (안드로이드 자동 재생 정책)
  useEffect(() => {
    const unlock = () => void session.audio.resume();
    window.addEventListener('pointerup', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerup', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [session]);

  return (
    <SessionContext.Provider value={session}>
      {screen === 'library' ? (
        <LibraryScreen onOpen={() => setScreen('practice')} />
      ) : (
        <PracticeScreen
          onBack={() => {
            session.close();
            setScreen('library');
          }}
        />
      )}
    </SessionContext.Provider>
  );
}
