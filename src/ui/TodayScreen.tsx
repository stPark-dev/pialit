import { useEffect, useState } from 'react';
import type { LibrarySong } from '../core/library/library';
import type { QuizEvent } from '../core/learning/learning';
import { useQuiz, useQuizSnapshot } from './quiz-context';
import { useSession } from './session-context';
import { useLessons, useLessonSnapshot } from './lesson-context';
import { Onboarding } from './Onboarding';
import { IconChevronRight, PialitMark } from './icons';
import { AnimatedNumber, ProgressBar } from './motion/Feedback';
import { readStat, saveStat } from './motion/logic';

const WEEK = 7 * 86_400_000;

/** 오늘: 지금 할 일과 실제 학습 기록만 보여준다 (가짜 통계 금지) */
export function TodayScreen({ go }: { go: (screen: 'quiz' | 'library' | 'practice' | 'learn', lessonId?: string) => void }) {
  const quiz = useQuiz();
  const session = useSession();
  const snap = useQuizSnapshot();
  const lessonSvc = useLessons();
  const lessons = useLessonSnapshot();
  const [recent, setRecent] = useState<LibrarySong | null | Error>(null);
  const [week, setWeek] = useState<QuizEvent[] | null | Error>(null);

  useEffect(() => {
    void quiz.init();
    void lessonSvc.init();
    session.library.list().then((l) => setRecent(l[0] ?? null), (e: unknown) => setRecent(e instanceof Error ? e : new Error(String(e))));
    quiz.repo.listEvents(Date.now() - WEEK).then(setWeek, (e: unknown) => setWeek(e instanceof Error ? e : new Error(String(e))));
  }, [quiz, session, lessonSvc]);

  const correct = Array.isArray(week) ? week.filter((e) => e.correct).length : 0;
  const failed = (what: string) => <p className="mt-1 text-body text-err" role="alert">✕ {what}을(를) 불러오지 못했습니다</p>;
  // 첫 실행 안내: 아직 아무 기록도 없을 때만
  const fresh =
    snap.ready && lessons.ready && !snap.settings.onboarded && Array.isArray(week) && week.length === 0 &&
    Object.keys(snap.states).length === 0 && recent === null && Object.keys(lessons.progress).length === 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 pb-8 sm:px-6">
      <header className="flex items-center gap-2 pt-5 pb-1">
        <PialitMark size={26} className="text-ink" />
        <span className="text-[15px] font-extrabold tracking-[0.18em] text-ink">PIALIT</span>
      </header>
      <h1 className="px-1 pt-2 pb-2 text-screen font-bold">오늘</h1>
      {fresh && <Onboarding go={go} />}

      <section className="card p-6" data-testid="today-lesson">
        <h2 className="text-label font-semibold text-accent">레슨</h2>
        {lessons.error ? (
          failed('레슨 진행')
        ) : lessons.next ? (
          <>
            <p className="mt-1 text-title font-bold" data-oneline>{lessons.next.title}</p>
            <p className="mt-1 text-label text-ink-muted" data-oneline>{lessons.next.summary}</p>
            <button className="btn btn-primary btn-lg mt-5" onClick={() => go('learn', lessons.next!.id)}>
              {lessons.progress[lessons.next.id] ? '이어서 하기' : '시작하기'}
            </button>
          </>
        ) : (
          <p className="mt-1 text-body text-ok" data-oneline>✓ 준비된 레슨을 모두 마쳤어요</p>
        )}
      </section>

      <section className="card p-6" data-testid="today-review">
        <h2 className="text-label font-semibold text-accent">악보 읽기 복습</h2>
        {snap.error ? (
          failed('학습 기록')
        ) : (
          <>
            <p className="mt-1 text-title font-bold" data-oneline>
              {!snap.ready ? '불러오는 중…' : snap.dueCount > 0 ? `복습할 문제 ${snap.dueCount}개` : '복습할 문제가 없어요'}
            </p>
            {snap.ready && (
              <p className="mt-1 text-label text-ink-muted" data-oneline>
                {snap.dueCount > 0 ? '틀리거나 느렸던 음부터 다시 내요' : '새 문제로 연습해 보세요'}
              </p>
            )}
          </>
        )}
        <button className="btn btn-weak btn-lg mt-5" onClick={() => go('quiz')}>
          {snap.dueCount > 0 ? '복습하기' : '퀴즈 열기'}
        </button>
      </section>

      <section className="card overflow-hidden">
        <h2 className="px-6 pt-5 text-label font-semibold text-accent">연습곡</h2>
        {recent instanceof Error ? (
          <div className="px-6 pb-5">{failed('악보함')}</div>
        ) : recent ? (
          <button
            className="flex w-full items-center gap-3 px-6 pt-1 pb-5 text-left transition-colors focus-visible:outline-offset-[-2px] active:bg-surface-2"
            onClick={async () => {
              await session.openFromLibrary(recent.id);
              if (session.getSnapshot().song) go('practice');
            }}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-title font-bold">{recent.title}</span>
              <span className="block truncate text-label text-ink-muted">{recent.composer ?? '작곡가 정보 없음'} · 이어서 연습</span>
            </span>
            <IconChevronRight className="shrink-0 text-ink-muted" />
          </button>
        ) : (
          <div className="px-6 pb-5">
            <p className="mt-1 text-label text-ink-muted" data-oneline>추가한 곡을 여기서 바로 이어서 연습해요</p>
            <button className="btn btn-ghost btn-lg mt-4" onClick={() => go('library')}>악보함 열기</button>
          </div>
        )}
      </section>

      <section className="card p-6" data-testid="today-week">
        <h2 className="text-label font-semibold text-accent">지난 7일</h2>
        {week instanceof Error ? (
          failed('학습 기록')
        ) : (
          week !== null && week.length > 0 ? (
            <WeekStat count={week.length} pct={Math.round((correct / week.length) * 100)} />
          ) : (
            <p className="tabular mt-1 text-title font-bold" data-oneline>{week === null ? '불러오는 중…' : '아직 푼 문제가 없습니다.'}</p>
          )
        )}
      </section>
    </div>
  );
}

/** 지난 7일 통계: 지난번에 본 값과 다를 때만 숫자를 보간하고 막대를 키운다 (스크린리더에는 최종 문장만) */
function WeekStat({ count, pct }: { count: number; pct: number }) {
  const fromCount = readStat('week-count', count);
  const fromPct = readStat('week-pct', pct);
  useEffect(() => {
    saveStat('week-count', count);
    saveStat('week-pct', pct);
  }, [count, pct]);
  return (
    <>
      <p className="tabular mt-1 text-title font-bold" data-oneline>
        <span aria-hidden="true">
          퀴즈 <AnimatedNumber value={count} from={fromCount} />문제 · 정답률 <AnimatedNumber value={pct} from={fromPct} format={(n) => `${Math.round(n)}%`} />
        </span>
        <span className="sr-only">{`퀴즈 ${count}문제 · 정답률 ${pct}%`}</span>
      </p>
      <ProgressBar className="mt-3" value={pct / 100} from={fromPct / 100} tone="ok" label="지난 7일 정답률" />
    </>
  );
}
