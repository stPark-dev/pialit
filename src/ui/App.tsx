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
import { m } from 'motion/react';
import { ScreenTransition } from './motion/ScreenTransition';
import { SPRING } from './motion/tokens';
import { closeTopOverlay } from './motion/logic';
import { COMPACT_PORTRAIT, useMediaQuery } from './use-media-query';

// VexFlow(악보 폰트 포함)를 쓰는 화면은 처음 열 때만 불러온다
const QuizScreen = lazy(() => import('./QuizScreen').then((m) => ({ default: m.QuizScreen })));
const LessonScreen = lazy(() => import('./LessonScreen').then((m) => ({ default: m.LessonScreen })));

type Screen = 'today' | 'learn' | 'quiz' | 'library' | 'settings' | 'practice';
type NavScreen = Exclude<Screen, 'practice'>;
const NAV: { id: NavScreen; label: string; Icon: (p: { size?: number; className?: string }) => ReactElement }[] = [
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
  // 세로 폰이면 곡을 열 때 기본 보기를 롤로 (DESIGN.md §4.2)
  const compact = useMediaQuery(COMPACT_PORTRAIT);
  useEffect(() => session.setCompactLayout(compact), [session, compact]);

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
      if (closeTopOverlay()) return; // 열린 바텀시트가 있으면 그것부터 닫는다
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

  // 화면 전환 방향: 탭 순서상 오른쪽이면 앞으로, 연습 화면은 아래에서, 연습에서 돌아오면 뒤로
  const prevScreen = useRef(screen);
  const direction = useRef<-1 | 0 | 1>(1);
  if (prevScreen.current !== screen) {
    const order = (x: Screen) => NAV.findIndex((n) => n.id === x);
    direction.current = screen === 'practice' ? 0 : prevScreen.current === 'practice' ? -1 : order(screen) > order(prevScreen.current) ? 1 : -1;
    prevScreen.current = screen;
  }

  const loading = <ScreenSkeleton />;
  return (
    <ErrorBoundary onReset={() => backup.resetAll()}>
    <SessionContext.Provider value={session}>
      <QuizContext.Provider value={quiz}>
        <LessonContext.Provider value={lessons}>
          {screen === 'practice' ? (
            // 연습 화면은 전환 없이 바로 (건반·롤·악보 위치를 움직이지 않음, DESIGN.md §5.4.4)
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
                    className="flex h-16 flex-1 flex-col items-center justify-center gap-1 text-caption font-medium text-ink-muted transition-colors duration-[var(--motion-quick)] motion-ok:active:scale-95 aria-[current=page]:font-bold aria-[current=page]:text-accent sm:h-18 sm:flex-none"
                    data-testid={`nav-${n.id}`}
                  >
                    {/* 선택 인디케이터: 탭 사이를 snappy spring으로 미끄러진다 (색 + 위치 + 굵기로 표시) */}
                    <span className="relative flex h-8 w-14 items-center justify-center">
                      {screen === n.id && <m.span layoutId="tab-indicator" className="absolute inset-0 rounded-full bg-accent-weak" transition={SPRING.snappy} aria-hidden="true" />}
                      <n.Icon size={24} className="relative" />
                    </span>
                    {n.label}
                  </button>
                ))}
              </nav>
              {/* layoutScroll: 스크롤된 상태에서도 목록 레이아웃 전환 위치가 맞게 */}
              <m.div layoutScroll className="min-h-0 flex-1 overflow-auto">
                <ScreenTransition id={screen} direction={direction.current}>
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
                </ScreenTransition>
              </m.div>
            </div>
            </div>
          )}
        </LessonContext.Provider>
      </QuizContext.Provider>
    </SessionContext.Provider>
    </ErrorBoundary>
  );
}

/** 지연 로딩 화면의 자리 표시 (실제 화면과 같은 틀, 반복 애니메이션 없음) */
function ScreenSkeleton() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 pt-6" aria-busy="true" aria-label="화면 준비 중">
      <div className="h-8 w-32 rounded-control bg-surface-2" />
      <div className="h-40 rounded-card bg-surface" />
      <div className="h-24 rounded-card bg-surface" />
    </div>
  );
}
