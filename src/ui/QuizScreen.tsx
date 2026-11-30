import { useEffect, useMemo } from 'react';
import { useQuiz, useQuizSnapshot } from './quiz-context';
import { useSession } from './session-context';
import { StaffNote } from './StaffNote';
import { QuizKeyboard, type KeyTone } from './QuizKeyboard';
import { buildPool, quizKeyboardRange, type QuizType } from '../core/quiz/items';
import { describeNote, LETTERS, noteName, type Clef, type NamingSystem, type Step } from '../core/quiz/staff';
import { masteryByNote } from '../core/quiz/stats';
import { isButtonTarget, isTypingTarget } from './dom';

const TYPE_LABEL: Record<QuizType, string> = { T01: '계이름 맞히기', T02: '건반 누르기', T03: '음표 고르기' };
const CLEF_LABEL: Record<Clef, string> = { treble: '높은음자리표', bass: '낮은음자리표' };
const NAMING_LABEL: Record<NamingSystem, string> = { solfege: '도레미', letter: 'C D E', german: 'C D E (H)' };
const chip = 'h-11 rounded-control border border-line px-4 text-label font-semibold aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-on-accent';
const primary = 'h-12 rounded-control bg-accent px-6 text-body font-semibold text-on-accent disabled:opacity-40';
const secondary = 'h-12 rounded-control border border-line px-6 text-body font-medium';
const sec = (ms: number) => `${(ms / 1000).toFixed(1)}초`;
const nameOf = (key: string, naming: NamingSystem) => {
  const m = /:(treble|bass):([A-G])(-?\d+)$/.exec(key);
  return m ? `${noteName(m[2] as Step, naming)}${m[3]} · ${CLEF_LABEL[m[1] as Clef]}` : key;
};

export function QuizScreen() {
  const quiz = useQuiz();
  const snap = useQuizSnapshot();
  useEffect(() => {
    if (snap.phase === 'idle') void quiz.init();
  }, [quiz, snap.phase]);
  // 화면이 가려지거나 퀴즈 화면을 떠나 있는 동안은 응답 시간 측정을 멈춘다
  useEffect(() => {
    quiz.resumeTiming();
    const onVis = () => (document.hidden ? quiz.pauseTiming() : quiz.resumeTiming());
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      quiz.pauseTiming();
    };
  }, [quiz]);
  return (
    <div className="mx-auto flex h-full max-w-4xl flex-col overflow-auto p-4 sm:p-6">
      {snap.error && <div className="mb-3 text-label text-err" role="alert">✕ {snap.error}</div>}
      {snap.phase === 'idle' && <QuizHome />}
      {(snap.phase === 'question' || snap.phase === 'feedback') && <QuizRunner />}
      {snap.phase === 'summary' && <QuizSummary />}
    </div>
  );
}

function QuizHome() {
  const quiz = useQuiz();
  const session = useSession();
  const snap = useQuizSnapshot();
  const s = snap.settings;
  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-card border border-line bg-surface p-5 shadow-card">
        <h1 className="text-screen font-semibold">악보 읽기 퀴즈</h1>
        <p className="mt-1 text-label text-ink-muted">
          자주 틀리거나 느린 음을 더 자주, 익숙한 음은 간격을 두고 다시 냅니다.
          {snap.dueCount > 0 ? ` 지금 복습할 문제 ${snap.dueCount}개.` : ''}
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="문제 유형">
          {(Object.keys(TYPE_LABEL) as QuizType[]).map((t) => (
            <button key={t} className={chip} aria-pressed={s.quiz.types.includes(t)} disabled={s.quiz.types.length === 1 && s.quiz.types.includes(t)} onClick={() => void quiz.toggleType(t)}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="음자리표">
          {(Object.keys(CLEF_LABEL) as Clef[]).map((c) => (
            <button key={c} className={chip} aria-pressed={s.quiz.clefs.includes(c)} disabled={s.quiz.clefs.length === 1 && s.quiz.clefs.includes(c)} onClick={() => void quiz.toggleClef(c)}>
              {CLEF_LABEL[c]}
            </button>
          ))}
          <button className={chip} aria-pressed={s.quiz.includeLedger} onClick={() => void quiz.toggleLedger()}>
            덧줄 포함
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-label">
          <label className="flex items-center gap-2">
            문제 수
            <select className="h-11 rounded-control border border-line bg-surface px-2" value={s.sessionLength} onChange={(e) => void quiz.updateSettings({ sessionLength: Number(e.target.value) })}>
              {[10, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            계이름 표기
            <select className="h-11 rounded-control border border-line bg-surface px-2" value={s.naming} onChange={(e) => void quiz.updateSettings({ naming: e.target.value as NamingSystem })}>
              {(Object.keys(NAMING_LABEL) as NamingSystem[]).map((n) => <option key={n} value={n}>{NAMING_LABEL[n]}</option>)}
            </select>
          </label>
          <label className="flex h-11 items-center gap-2">
            <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={s.autoAdvance} onChange={(e) => void quiz.updateSettings({ autoAdvance: e.target.checked })} />
            정답 후 자동 진행
          </label>
        </div>
        <button
          className={`${primary} mt-5`}
          disabled={!snap.ready}
          data-testid="quiz-start"
          onClick={() => {
            void session.ensureAudio();
            void quiz.start();
          }}
        >
          {snap.dueCount > 0 ? '복습 시작' : '시작'}
        </button>
      </section>
      <MasteryHeatmap />
    </div>
  );
}

function MasteryHeatmap() {
  const snap = useQuizSnapshot();
  const naming = snap.settings.naming;
  return (
    <section className="rounded-card border border-line bg-surface p-5 shadow-card" aria-labelledby="mastery-title">
      <h2 id="mastery-title" className="text-title font-semibold">음별 숙련도</h2>
      <p className="text-label text-ink-muted">정답률(%)과 푼 횟수. 아직 안 푼 음은 비어 있습니다.</p>
      {(['treble', 'bass'] as const).map((clef) => {
        const m = masteryByNote(snap.states, clef);
        const notes = buildPool({ types: ['T01'], clefs: [clef], includeLedger: true }).map((i) => i.note);
        return (
          <div key={clef} className="mt-4">
            <h3 className="text-label font-semibold">{CLEF_LABEL[clef]}</h3>
            <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-1" data-testid={`mastery-${clef}`}>
              {notes.map((n) => {
                const s = m.get(n.midi);
                const pct = s ? Math.round(s.accuracy * 100) : null;
                const tone = pct === null ? 'border-line' : pct >= 80 ? 'border-ok' : pct >= 50 ? 'border-review' : 'border-err';
                const mark = pct === null ? '' : pct >= 80 ? '✓' : pct >= 50 ? '?' : '✕';
                return (
                  <li key={n.midi} className={`rounded-control border-2 ${tone} px-1 py-1.5 text-center`} title={s ? `응답 시간 중앙값 ${sec(s.medianMs)}` : undefined}>
                    <div className="text-label font-semibold">{noteName(n.step, naming)}{n.octave}</div>
                    <div className="tabular text-caption text-ink-muted">{pct === null ? '—' : `${mark} ${pct}% · ${s!.attempts}`}</div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function QuizRunner() {
  const quiz = useQuiz();
  const session = useSession();
  const snap = useQuizSnapshot();
  const item = snap.item!;
  const last = snap.last;
  const naming = snap.settings.naming;
  const [lo, hi] = useMemo(() => quizKeyboardRange(item.clef, snap.settings.quiz.includeLedger), [item.clef, snap.settings.quiz.includeLedger]);
  const feedback = snap.phase === 'feedback';

  // 답한 뒤 정답 음을 들려주고, 정답이면 300ms 후 자동 진행 (DESIGN.md §3.4)
  useEffect(() => {
    if (!feedback || !last) return;
    session.audio.noteOn('quiz:answer', item.note.midi, 0.6);
    const off = setTimeout(() => session.audio.noteOff('quiz:answer'), 700);
    const adv = last.correct && snap.settings.autoAdvance ? setTimeout(() => quiz.next(), 300) : undefined;
    return () => {
      clearTimeout(off);
      clearTimeout(adv);
      session.audio.noteOff('quiz:answer'); // 빨리 넘어가도 음이 남지 않게
    };
  }, [feedback, last, item, quiz, session, snap.settings.autoAdvance]);

  // 단축키: 계이름 1~7, 보기 1~4, 다음 Enter/Space
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (feedback && (e.key === 'Enter' || (e.code === 'Space' && !isButtonTarget(e.target)))) {
        e.preventDefault();
        quiz.next();
        return;
      }
      const d = Number(e.key);
      if (feedback || !Number.isInteger(d) || d < 1) return;
      if (item.type === 'T01' && d <= 7) void quiz.answer({ kind: 'step', step: LETTERS[d - 1]! });
      if (item.type === 'T03' && snap.choices && d <= snap.choices.length) {
        const c = snap.choices[d - 1]!;
        void quiz.answer({ kind: 'note', step: c.step, octave: c.octave });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [feedback, item, quiz, snap.choices]);

  const marks: Record<number, KeyTone> = {};
  if (item.type === 'T03') marks[item.note.midi] = 'target';
  if (feedback && last && item.type === 'T02') {
    marks[item.note.midi] = 'correct';
    if (!last.correct && last.response.kind === 'midi') marks[last.response.midi] = 'wrong';
  }

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex w-full items-center justify-between text-label text-ink-muted">
        <span className="tabular" data-testid="quiz-progress">{snap.position} / {snap.length}</span>
        <span>{TYPE_LABEL[item.type]} · {CLEF_LABEL[item.clef]}</span>
        <button className="h-11 rounded-control px-3 hover:bg-surface-2" onClick={() => quiz.quit()}>그만하기</button>
      </div>

      {item.type !== 'T03' && <StaffNote clef={item.clef} note={item.note} />}
      {item.type === 'T03' && <p className="text-body">표시된 건반의 음을 오선에서 고르세요</p>}

      {item.type === 'T01' && (
        <div className="grid w-full max-w-xl grid-cols-7 gap-2" role="group" aria-label="계이름">
          {LETTERS.map((step, i) => {
            const isAnswer = feedback && step === item.note.step;
            const isWrong = feedback && last && !last.correct && last.response.kind === 'step' && last.response.step === step;
            return (
              <button
                key={step}
                disabled={feedback}
                onClick={() => void quiz.answer({ kind: 'step', step })}
                className={`h-14 rounded-control border text-title font-semibold disabled:cursor-default ${isAnswer ? 'border-transparent bg-ok text-on-accent' : isWrong ? 'border-transparent bg-err text-on-accent' : 'border-line bg-surface'}`}
                aria-keyshortcuts={String(i + 1)}
                data-testid={`answer-${step}`}
              >
                {isAnswer ? '✓ ' : isWrong ? '✕ ' : ''}
                {noteName(step, naming)}
              </button>
            );
          })}
        </div>
      )}

      {(item.type === 'T02' || item.type === 'T03') && (
        <div className="w-full max-w-3xl">
          <QuizKeyboard lo={lo} hi={hi} marks={marks} naming={naming} disabled={feedback || item.type === 'T03'} onPress={(midi) => item.type === 'T02' && void quiz.answer({ kind: 'midi', midi })} />
        </div>
      )}

      {item.type === 'T03' && snap.choices && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="group" aria-label="보기">
          {snap.choices.map((c, i) => {
            const isAnswer = feedback && c.midi === item.note.midi;
            const isWrong = feedback && last && !last.correct && last.response.kind === 'note' && last.response.step === c.step && last.response.octave === c.octave;
            return (
              <button
                key={`${c.step}${c.octave}`}
                disabled={feedback}
                onClick={() => void quiz.answer({ kind: 'note', step: c.step, octave: c.octave })}
                className={`relative rounded-card border-4 p-1 ${isAnswer ? 'border-ok' : isWrong ? 'border-err' : 'border-transparent'}`}
                aria-label={`보기 ${i + 1}: ${describeNote(c, item.clef)}${isAnswer ? ', 정답' : isWrong ? ', 고른 답' : ''}`}
                aria-keyshortcuts={String(i + 1)}
                data-testid="choice"
              >
                <StaffNote clef={item.clef} note={c} scale={0.9} label={false} />
                <span className="absolute left-2 top-1 text-label text-score-ink">{isAnswer ? '✓' : isWrong ? '✕' : i + 1}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="min-h-16 text-center" aria-live="polite" data-testid="quiz-feedback">
        {feedback && last && (
          last.correct ? (
            <div className="flex flex-col items-center gap-2">
              <p className="text-title font-semibold text-ok">✓ 정답 · {last.timed ? sec(last.responseMs) : '시간 측정 제외'}</p>
              {!snap.settings.autoAdvance && <button className={primary} onClick={() => quiz.next()} autoFocus>다음</button>}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <p className="text-title font-semibold text-err">✕ 오답 — 정답은 {noteName(item.note.step, naming)}{item.note.octave}</p>
              <button className={primary} onClick={() => quiz.next()} autoFocus>다음</button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function QuizSummary() {
  const quiz = useQuiz();
  const snap = useQuizSnapshot();
  const s = snap.summary!;
  const naming = snap.settings.naming;
  return (
    <section className="flex flex-col gap-4" data-testid="quiz-summary">
      <h1 className="text-screen font-semibold">세션 결과</h1>
      <div className="tabular grid grid-cols-3 gap-3">
        {[
          ['정답률', `${Math.round((s.correct / Math.max(1, s.total)) * 100)}%`],
          ['맞힌 문제', `${s.correct} / ${s.total}`],
          ['응답 시간 중앙값', sec(s.medianMs)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-card border border-line bg-surface p-4">
            <div className="text-label text-ink-muted">{k}</div>
            <div className="text-screen font-semibold">{v}</div>
          </div>
        ))}
      </div>
      {s.wrongKeys.length > 0 && <p className="text-body">✕ 틀린 음: {s.wrongKeys.map((k) => nameOf(k, naming)).join(', ')} — 다음 세션에서 먼저 다시 냅니다.</p>}
      {s.slowKeys.length > 0 && <p className="text-body text-ink-muted">느렸던 음: {s.slowKeys.map((k) => nameOf(k, naming)).join(', ')}</p>}
      <p className="text-label text-ink-muted">지금 복습할 문제 {snap.dueCount}개</p>
      <div className="flex gap-3">
        <button className={primary} onClick={() => void quiz.start()}>한 번 더</button>
        <button className={secondary} onClick={() => quiz.quit()}>퀴즈 홈</button>
      </div>
    </section>
  );
}
