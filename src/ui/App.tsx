import { lazy, Suspense, useEffect, useRef, useState, type ReactElement } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { PracticeSession } from '../app/practice-session';
import { QuizService } from '../app/quiz-service';
import { LessonService } from '../app/lesson-service';
import { BackupService } from '../app/backup-service';
import { IdbLibrary } from '../adapters/storage/idb-library';
import { IdbLearning } from '../adapters/storage/idb-learning';
import { loadLessons } from '../content/lessons';
import { SessionContext } from './session-context';
import { QuizContext } from './quiz-context';
import { LessonContext } from './lesson-context';
import { LibraryScreen } from './LibraryScreen';
import { PracticeScreen } from './PracticeScreen';
import { TodayScreen } from './TodayScreen';
import { SettingsScreen } from './SettingsScreen';
import { ErrorBoundary } from './ErrorBoundary';
import { UpdateBanner } from './UpdateBanner';
import { backButtonAction } from './platform';
import { IconHome, IconLesson, IconLibrary, IconQuiz, IconSettings } from './icons';

// VexFlow(악보 폰트 포함)를 쓰는 화면은 처음 열 때만 불러온다
const QuizScreen = lazy(() => import('./QuizScreen').then((m) => ({ default: m.QuizScreen })));
const LessonScreen = lazy(() => import('./LessonScreen').then((m) => ({ default: m.LessonScreen })));

type Screen = 'today' | 'learn' | 'quiz' | 'library' | 'settings' | 'practice';
type NavScreen = Exclude<Screen, 'practice'>;
const NAV: { id: NavScreen; label: string; Icon: (p: { size?: number }) => ReactElement }[] = [
  { id: 'today', label: '오늘', Icon: IconHome },
  { id: 'learn', label: '레슨', Icon: IconLesson },
  { id: 'quiz', label: '퀴즈', Icon: IconQuiz },
  { id: 'library', label: '악보함', Icon: IconLibrary },
  { id: 'settings', label: '설정', Icon: IconSettings },
];
const NAV_IDS = new Set<string>(NAV.map((n) => n.id));

const fromHash = (): NavScreen => {
  const h = window.location.hash.replace(/^#\/?/, '');
  return NAV_IDS.has(h) ? (h as NavScreen) : 'today';
};

function createServices() {
  const library = new IdbLibrary();
  const learning = new IdbLearning();
  const { lessons, errors } = loadLessons();
  if (errors.length) console.error('레슨 데이터 오류', errors);
  return {
    session: new PracticeSession(library, learning),
    quiz: new QuizService(learning),
    lessons: new LessonService(learning, lessons),
    backup: new BackupService(library, learning),
  };
}

export function App() {
  const [svc] = useState(createServices);
  const { session, quiz, lessons, backup } = svc;
  const [screen, setScreen] = useState<Screen>(fromHash);
  if (import.meta.env.DEV) Object.assign(window as object, { __session: session, __quiz: quiz, __lessons: lessons });

  const go = (s: Screen, lessonId?: string) => {
    if (s === 'learn' && lessonId) lessons.open(lessonId);
    setScreen(s);
    // 화면 이동은 기록에 쌓아 안드로이드 뒤로 가기가 앱 안에서 동작하게 한다
    if (s !== 'practice' && fromHash() !== s) window.history.pushState(null, '', `#/${s}`);
  };

  // 안드로이드 앱(Capacitor)의 뒤로 가기 — 브라우저에서는 기록(popstate)이 대신한다
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = NativeApp.addListener('backButton', ({ canGoBack }) => {
      const action = backButtonAction(screenRef.current, canGoBack);
      if (action === 'leave-practice') {
        session.close();
        goRef.current('library');
      } else if (action === 'history-back') window.history.back();
      else void NativeApp.exitApp();
    });
    return () => void handle.then((h) => h.remove());
  }, [session]);

  useEffect(() => {
    const onNav = () => setScreen((cur) => (cur === 'practice' ? cur : fromHash()));
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => {
      window.removeEventListener('popstate', onNav);
      window.removeEventListener('hashchange', onNav);
    };
  }, []);

  // 앱이 백그라운드로 가면(안드로이드 앱 전환·화면 끄기) 연습을 멈추고 기록 저장
  useEffect(() => {
    const onVis = () => document.visibilityState === 'hidden' && void session.onBackground();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onVis);
    };
  }, [session]);

  // 기기 저장 공간이 부족해도 악보함·학습 기록(유일한 사본)이 지워지지 않도록 영속 저장 요청
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => undefined);
  }, []);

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

  const loading = <div className="p-6 text-label text-ink-muted">준비 중…</div>;
  return (
    <ErrorBoundary onReset={() => backup.resetAll()}>
    <SessionContext.Provider value={session}>
      <QuizContext.Provider value={quiz}>
        <LessonContext.Provider value={lessons}>
          {screen === 'practice' ? (
            <PracticeScreen
              onBack={() => {
                session.close();
                go('library');
              }}
            />
          ) : (
            <div className="flex h-full flex-col bg-bg">
            <UpdateBanner />
            <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
              <nav aria-label="주 메뉴" className="order-last flex bg-surface shadow-bar sm:order-first sm:w-22 sm:flex-col sm:gap-1 sm:pt-4 sm:shadow-none sm:border-r sm:border-line">
                {NAV.map((n) => (
                  <button
                    key={n.id}
                    aria-current={screen === n.id ? 'page' : undefined}
                    onClick={() => go(n.id)}
                    className="flex h-16 flex-1 flex-col items-center justify-center gap-1 text-caption font-medium text-ink-muted aria-[current=page]:font-bold transition-colors motion-safe:active:scale-95 aria-[current=page]:text-accent sm:h-18 sm:flex-none"
                    data-testid={`nav-${n.id}`}
                  >
                    <n.Icon size={24} />
                    {n.label}
                  </button>
                ))}
              </nav>
              <div className="min-h-0 flex-1 overflow-auto">
                {screen === 'today' && <TodayScreen go={go} />}
                {screen === 'learn' && <Suspense fallback={loading}><LessonScreen /></Suspense>}
                {screen === 'quiz' && <Suspense fallback={loading}><QuizScreen /></Suspense>}
                {screen === 'library' && <LibraryScreen onOpen={() => go('practice')} />}
                {screen === 'settings' && (
                  <SettingsScreen
                    backup={backup}
                    onDataChanged={() => {
                      lessons.close();
                      void quiz.init();
                      void lessons.init();
                    }}
                  />
                )}
              </div>
            </div>
            </div>
          )}
        </LessonContext.Provider>
      </QuizContext.Provider>
    </SessionContext.Provider>
    </ErrorBoundary>
  );
}
