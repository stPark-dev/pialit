import { useEffect, useState } from 'react';
import type { LibrarySong } from '../core/library/library';
import type { QuizEvent } from '../core/learning/learning';
import { useQuiz, useQuizSnapshot } from './quiz-context';
import { useSession } from './session-context';
import { useLessons, useLessonSnapshot } from './lesson-context';
import { Onboarding } from './Onboarding';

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
  const card = 'rounded-card border border-line bg-surface p-5 shadow-card';
  // 첫 실행 안내: 아직 아무 기록도 없을 때만
  const fresh =
    snap.ready && lessons.ready && !snap.settings.onboarded && Array.isArray(week) && week.length === 0 &&
    Object.keys(snap.states).length === 0 && recent === null && Object.keys(lessons.progress).length === 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-screen font-semibold">오늘</h1>
      {fresh && <Onboarding go={go} />}
      <section className={card} data-testid="today-lesson">
        <h2 className="text-title font-semibold">레슨</h2>
        {lessons.error ? (
          failed('레슨 진행')
        ) : lessons.next ? (
          <>
            <p className="mt-1 text-body">다음 레슨: {lessons.next.title}</p>
            <p className="text-label text-ink-muted">{lessons.next.summary}</p>
            <button className="mt-4 h-12 rounded-control border border-line px-6 text-body font-medium" onClick={() => go('learn', lessons.next!.id)}>
              {lessons.progress[lessons.next.id] ? '이어서 하기' : '시작하기'}
            </button>
          </>
        ) : (
          <p className="mt-1 text-body text-ok">✓ 준비된 레슨을 모두 마쳤습니다.</p>
        )}
      </section>
      <section className={card} data-testid="today-review">
        <h2 className="text-title font-semibold">악보 읽기 복습</h2>
        {snap.error ? (
          failed('학습 기록')
        ) : (
          <p className="mt-1 text-body text-ink-muted">
            {!snap.ready ? '불러오는 중…' : snap.dueCount > 0 ? `지금 복습할 문제 ${snap.dueCount}개가 있습니다.` : '지금 기한이 된 복습 문제는 없습니다. 새 문제로 연습할 수 있어요.'}
          </p>
        )}
        <button className="mt-4 h-12 rounded-control bg-accent px-6 text-body font-semibold text-on-accent" onClick={() => go('quiz')}>
          {snap.dueCount > 0 ? '복습하기' : '퀴즈 열기'}
        </button>
      </section>
      <section className={card}>
        <h2 className="text-title font-semibold">연습곡</h2>
        {recent instanceof Error ? (
          failed('악보함')
        ) : recent ? (
          <>
            <p className="mt-1 text-body">{recent.title}</p>
            <p className="text-label text-ink-muted">{recent.composer ?? '작곡가 정보 없음'}</p>
            <button
              className="mt-4 h-12 rounded-control border border-line px-6 text-body font-medium"
              onClick={async () => {
                await session.openFromLibrary(recent.id);
                if (session.getSnapshot().song) go('practice');
              }}
            >
              이어서 연습
            </button>
          </>
        ) : (
          <>
            <p className="mt-1 text-body text-ink-muted">악보함에 곡을 추가하면 여기에서 바로 이어서 연습할 수 있습니다.</p>
            <button className="mt-4 h-12 rounded-control border border-line px-6 text-body font-medium" onClick={() => go('library')}>악보함 열기</button>
          </>
        )}
      </section>
      <section className={card} data-testid="today-week">
        <h2 className="text-title font-semibold">지난 7일</h2>
        {week instanceof Error ? (
          failed('학습 기록')
        ) : (
          <p className="tabular mt-1 text-body">
            {week === null ? '불러오는 중…' : week.length === 0 ? '아직 푼 문제가 없습니다.' : `퀴즈 ${week.length}문제 · 정답률 ${Math.round((correct / week.length) * 100)}%`}
          </p>
        )}
      </section>
    </div>
  );
}
