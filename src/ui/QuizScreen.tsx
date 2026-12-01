import { m } from 'motion/react';
import { AnimatedNumber, CheckDraw, ProgressBar, Reveal } from './motion/Feedback';
import { SPRING } from './motion/tokens';
import { ScreenTransition } from './motion/ScreenTransition';
import { useMotionReady } from './motion/MotionRoot';
import { haptic } from './haptics';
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
const chip = 'seg';
const primary = 'btn btn-primary';
const secondary = 'btn btn-ghost';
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
    <div className="mx-auto flex h-full max-w-4xl flex-col overflow-auto px-4 pt-6 pb-6 sm:px-6">
      {snap.error && <div className="mb-3 text-label text-err" role="alert">✕ {snap.error}</div>}
      {/* 홈 → 문제 → 결과: 진행 방향으로 전환. 문제 사이(같은 세션)는 전환 없이 즉시 바뀐다 */}
      <ScreenTransition id={snap.phase === 'feedback' ? 'question' : snap.phase} direction={snap.phase === 'idle' ? -1 : 1}>
        {snap.phase === 'idle' && <QuizHome />}
        {(snap.phase === 'question' || snap.phase === 'feedback') && <QuizRunner />}
        {snap.phase === 'summary' && <QuizSummary />}
      </ScreenTransition>
    </div>
  );
}

function QuizHome() {
  const quiz = useQuiz();
  const session = useSession();
  const snap = useQuizSnapshot();
  const s = snap.settings;
  return (
    <div className="flex flex-col gap-3">
      <h1 className="px-1 pb-2 text-screen font-bold">악보 읽기 퀴즈</h1>
      <section className="card p-6">
        <p className="text-label text-ink-muted" data-oneline>틀리거나 느린 음을 더 자주 내요</p>
        {snap.dueCount > 0 && <p className="text-label font-semibold text-accent" data-oneline>지금 복습할 문제 {snap.dueCount}개</p>}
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
        <div className="mt-5 flex flex-col gap-3 text-body">
          <label className="flex items-center justify-between gap-3 font-medium">
            문제 수
            <select className="h-11 rounded-control border-0 bg-surface-2 px-3 font-semibold text-ink" value={s.sessionLength} onChange={(e) => void quiz.updateSettings({ sessionLength: Number(e.target.value) })}>
              {[10, 20, 30].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3 font-medium">
            계이름 표기
            <select className="h-11 rounded-control border-0 bg-surface-2 px-3 font-semibold text-ink" value={s.naming} onChange={(e) => void quiz.updateSettings({ naming: e.target.value as NamingSystem })}>
              {(Object.keys(NAMING_LABEL) as NamingSystem[]).map((n) => <option key={n} value={n}>{NAMING_LABEL[n]}</option>)}
            </select>
          </label>
          <label className="flex items-center justify-between gap-3 font-medium">
            정답 후 자동 진행
            <input type="checkbox" className="switch" checked={s.autoAdvance} onChange={(e) => void quiz.updateSettings({ autoAdvance: e.target.checked })} />
          </label>
        </div>
        <button
          className={`${primary} btn-lg mt-6`}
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
    <section className="card p-6" aria-labelledby="mastery-title">
      <h2 id="mastery-title" className="section-title">음별 숙련도</h2>
      <p className="text-label text-ink-muted" data-oneline>정답률과 푼 횟수 · 빈 칸은 안 푼 음</p>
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
                const tone = pct === null ? 'border-transparent bg-surface-2' : pct >= 80 ? 'border-ok' : pct >= 50 ? 'border-review' : 'border-err';
                const mark = pct === null ? '' : pct >= 80 ? '✓' : pct >= 50 ? '?' : '✕';
                return (
                  <li key={n.midi} className={`rounded-[12px] border-2 ${tone} px-1 py-2 text-center`} title={s ? `응답 시간 중앙값 ${sec(s.medianMs)}` : undefined}>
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
  const ready = useMotionReady();

  // 답한 뒤 정답 음을 들려주고, 정답이면 300ms 후 자동 진행 (DESIGN.md §3.4)
  useEffect(() => {
    if (!feedback || !last) return;
    session.audio.noteOn('quiz:answer', item.note.midi, 0.6);
    if (last.correct) void haptic('correct'); // 오답에는 진동하지 않는다 (DESIGN.md §5.4.3)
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
        <button className="btn btn-plain btn-sm" onClick={() => quiz.quit()}>그만하기</button>
      </div>
      <ProgressBar className="-mt-3 w-full" value={(snap.position - (feedback ? 0 : 1)) / Math.max(1, snap.length)} label="퀴즈 진행" />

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
                className={`h-16 rounded-control text-title font-bold shadow-card transition motion-ok:active:scale-95 disabled:cursor-default ${isAnswer ? 'bg-ok text-on-accent' : isWrong ? 'bg-err text-on-accent' : 'bg-surface'}`}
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
                className={`relative rounded-card border-4 bg-score-paper p-1 shadow-card transition motion-ok:active:scale-[0.98] ${isAnswer ? 'border-ok' : isWrong ? 'border-err' : 'border-transparent'}`}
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
            <m.div className="flex flex-col items-center gap-2" initial={ready ? { opacity: 0, y: 4 } : false} animate={{ opacity: 1, y: 0 }} transition={SPRING.snappy}>
              <p className="text-title font-bold text-ok">✓ 정답 · {last.timed ? sec(last.responseMs) : '시간 측정 제외'}</p>
              {!snap.settings.autoAdvance && <button className={primary} onClick={() => quiz.next()} autoFocus>다음</button>}
            </m.div>
          ) : (
            <m.div className="flex flex-col items-center gap-2" initial={ready ? { opacity: 0, y: 4 } : false} animate={{ opacity: 1, y: 0 }} transition={SPRING.snappy}>
              <p className="text-title font-bold text-err">✕ 오답 — 정답은 {noteName(item.note.step, naming)}{item.note.octave}</p>
              <button className={primary} onClick={() => quiz.next()} autoFocus>다음</button>
            </m.div>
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
  const pct = Math.round((s.correct / Math.max(1, s.total)) * 100);
  useEffect(() => void haptic('complete'), []);
  return (
    <section className="flex flex-col gap-4" data-testid="quiz-summary">
      <Reveal className="flex items-center gap-3 px-1">
        <CheckDraw size={44} className="text-ok" />
        <h1 className="text-screen font-bold">세션 결과</h1>
      </Reveal>
      <div className="tabular grid grid-cols-3 gap-3">
        <Reveal index={1} className="card p-4">
          <div className="text-label text-ink-muted">정답률</div>
          <AnimatedNumber className="block text-screen font-bold" value={pct} from={0} format={(n) => `${Math.round(n)}%`} />
          <ProgressBar className="mt-2" value={pct / 100} from={0} tone="ok" label="정답률" />
        </Reveal>
        <Reveal index={2} className="card p-4">
          <div className="text-label text-ink-muted">맞힌 문제</div>
          <AnimatedNumber className="block text-screen font-bold" value={s.correct} from={0} format={(n) => `${Math.round(n)} / ${s.total}`} />
        </Reveal>
        <Reveal index={3} className="card p-4">
          <div className="text-label text-ink-muted">응답 시간 중앙값</div>
          <div className="text-screen font-bold">{sec(s.medianMs)}</div>
        </Reveal>
      </div>
      <Reveal index={4} className="flex flex-col gap-2">
        {s.wrongKeys.length > 0 && <p className="text-body">✕ 틀린 음: {s.wrongKeys.map((k) => nameOf(k, naming)).join(', ')} — 다음 세션에서 먼저 다시 냅니다.</p>}
        {s.slowKeys.length > 0 && <p className="text-body text-ink-muted">느렸던 음: {s.slowKeys.map((k) => nameOf(k, naming)).join(', ')}</p>}
        <p className="text-label text-ink-muted">지금 복습할 문제 {snap.dueCount}개</p>
      </Reveal>
      <Reveal index={5} className="grid grid-cols-2 gap-2">
        <button className={primary} onClick={() => void quiz.start()}>한 번 더</button>
        <button className={secondary} onClick={() => quiz.quit()}>퀴즈 홈</button>
      </Reveal>
    </section>
  );
}
