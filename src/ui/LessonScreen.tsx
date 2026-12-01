import { useEffect, useMemo, useRef, useState } from 'react';
import { IconBack, IconChevronRight } from './icons';
import { ScreenTransition } from './motion/ScreenTransition';
import { CheckDraw, ProgressBar, Reveal } from './motion/Feedback';
import { haptic } from './haptics';
import { useLessons, useLessonSnapshot } from './lesson-context';
import { useQuizSnapshot } from './quiz-context';
import { StaffView } from './StaffView';
import { StaffNote } from './StaffNote';
import { KeyboardDiagram } from './KeyboardDiagram';
import { HandDiagram } from './HandDiagram';
import { QuizKeyboard, keyName, type KeyTone } from './QuizKeyboard';
import { COURSE_TITLE, type CourseId, type Lesson, type LessonStep, type Visual } from '../core/lesson/types';
import { interactiveSteps, canAdvance } from '../core/lesson/progress';
import { TryChecker, type TryResult } from '../core/lesson/try-checker';
import { checkAnswer } from '../core/quiz/answer';
import { itemKey, quizKeyboardRange, type QuizItem } from '../core/quiz/items';
import { LETTERS, midiOf, noteName, type NamingSystem } from '../core/quiz/staff';

const primary = 'btn btn-primary';
const secondary = 'btn btn-ghost';

export function LessonScreen() {
  const lessons = useLessons();
  const snap = useLessonSnapshot();
  useEffect(() => {
    void lessons.init();
  }, [lessons]);
  // 목록 ↔ 레슨: 들어갈 때 앞으로, 나올 때 뒤로
  if (snap.current)
    return (
      <ScreenTransition id={`lesson-${snap.current.id}`} direction={1}>
        <LessonPlayer lesson={snap.current} />
      </ScreenTransition>
    );
  return (
    <ScreenTransition id="lesson-list" direction={-1}>
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-8 sm:px-6">
      <h1 className="px-1 pt-6 text-screen font-bold">레슨</h1>
      {snap.error && <p className="text-label text-err" role="alert">✕ {snap.error}</p>}
      {(Object.keys(COURSE_TITLE) as CourseId[]).map((course) => (
        <section key={course} aria-labelledby={`course-${course}`}>
          <h2 id={`course-${course}`} className="mb-2 px-1 text-label font-semibold text-ink-muted">{COURSE_TITLE[course]}</h2>
          <ul className="card divide-y divide-line overflow-hidden">
            {snap.lessons.filter((l) => l.course === course).map((l, idx) => {
              const p = snap.progress[l.id];
              const total = interactiveSteps(l).length;
              const status = p?.completed ? '✓ 완료' : p ? `진행 중 ${p.passed.length}/${total}` : '시작 전';
              return (
                <li key={l.id}>
                  <button className="flex w-full items-center gap-3 px-4 py-4 text-left transition-colors focus-visible:outline-offset-[-2px] active:bg-surface-2" onClick={() => lessons.open(l.id)} data-testid={`lesson-${l.id}`}>
                    <span className={`tabular flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-label font-bold ${p?.completed ? 'bg-ok text-on-accent' : 'bg-accent-weak text-on-accent-weak'}`} aria-hidden="true">
                      {p?.completed ? '✓' : idx + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-body font-bold">{l.title}</span>
                        {/* 진행 중·완료만 칩으로 (시작 전은 화면에 쓰지 않고 스크린리더에만) — 요약 폭을 넓혀 한 줄에 */}
                        {p ? (
                          <span className={`chip shrink-0 ${p.completed ? 'text-ok' : 'text-accent'}`}>{status}</span>
                        ) : (
                          <span className="sr-only">{status}</span>
                        )}
                      </span>
                      <span className="block text-label text-ink-muted" data-oneline>{l.summary}</span>
                    </span>
                    <IconChevronRight size={20} className="shrink-0 text-ink-muted" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
    </ScreenTransition>
  );
}

function VisualView({ visual }: { visual: Visual }) {
  if (visual.kind === 'staff') return <StaffView clef={visual.clef} notes={visual.notes} />;
  if (visual.kind === 'keyboard') return <KeyboardDiagram lo={visual.lo} hi={visual.hi} highlight={visual.highlight} />;
  return <HandDiagram hand={visual.hand} />;
}

function LessonPlayer({ lesson }: { lesson: Lesson }) {
  const lessons = useLessons();
  const snap = useLessonSnapshot();
  const naming = useQuizSnapshot().settings.naming;
  const i = snap.stepIndex;
  const step = lesson.steps[i]!;
  const progress = snap.progress[lesson.id] ?? { lessonId: lesson.id, stepIndex: i, passed: [], completed: false, updatedAt: 0 };
  const passed = progress.passed.includes(i);
  // 완료한 레슨을 다시 볼 때는 상호작용 스텝을 다시 해 볼 수 있게 (이동은 막지 않음)
  const interactivePassed = passed && !snap.review;
  const last = i === lesson.steps.length - 1;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), [i]);
  // 스텝 이동 방향 (다음 = 오른쪽에서, 이전 = 왼쪽에서)
  const prevStep = useRef(i);
  const stepDir = useRef<-1 | 1>(1);
  if (prevStep.current !== i) {
    stepDir.current = i > prevStep.current ? 1 : -1;
    prevStep.current = i;
  }
  const wasCompleted = useRef(progress.completed);
  useEffect(() => {
    if (progress.completed && !wasCompleted.current) void haptic('complete');
    wasCompleted.current = progress.completed;
  }, [progress.completed]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-4 pb-8 sm:px-6" data-testid="lesson-player">
      <div className="flex items-center justify-between text-label text-ink-muted">
        <button className="btn btn-plain btn-sm -ml-2" onClick={() => lessons.close()}><IconBack size={18} />레슨 목록</button>
        <span className="tabular" data-testid="lesson-step">스텝 {i + 1} / {lesson.steps.length}</span>
      </div>
      <ProgressBar value={(i + 1) / lesson.steps.length} label="레슨 진행" className="-mt-2" />
      <h1 ref={headingRef} tabIndex={-1} className="px-1 text-screen font-bold outline-none">{lesson.title}</h1>
      {snap.review && <p className="text-label text-ink-muted">✓ 완료한 레슨 — 복습 중입니다</p>}
      {snap.error && <p className="text-label text-err" role="alert">✕ {snap.error} (진행은 저장되지 않습니다)</p>}
      <ScreenTransition id={`${lesson.id}:${i}`} direction={stepDir.current}>
        <StepView step={step} passed={interactivePassed} naming={naming} onPass={() => void lessons.pass(i)} />
      </ScreenTransition>
      {progress.completed && last && (
        <Reveal className="card flex items-center gap-4 border-2 border-ok p-5">
          <CheckDraw size={48} className="shrink-0 text-ok" />
          <div role="status">
            <p className="text-title font-bold text-ok">✓ 레슨 완료</p>
            {snap.following && <p className="text-label text-ink-muted">다음 레슨: {snap.following.title}</p>}
          </div>
        </Reveal>
      )}
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <button className={secondary} disabled={i === 0} onClick={() => void lessons.goTo(i - 1)}>이전</button>
        {!last ? (
          <button className={primary} disabled={!canAdvance(lesson, progress, i)} onClick={() => void lessons.goTo(i + 1)} data-testid="lesson-next">다음</button>
        ) : snap.following && progress.completed ? (
          <button className={primary} onClick={() => lessons.open(snap.following!.id)} data-testid="lesson-next-lesson">다음 레슨</button>
        ) : (
          <button className={primary} disabled={!progress.completed} onClick={() => lessons.close()} data-testid="lesson-finish">목록으로</button>
        )}
      </div>
    </div>
  );
}

function StepView({ step, passed, naming, onPass }: { step: LessonStep; passed: boolean; naming: NamingSystem; onPass: () => void }) {
  if (step.kind === 'explain') {
    return (
      <section className="card flex flex-col gap-3 p-6">
        {step.title && <h2 className="section-title">{step.title}</h2>}
        {step.body.map((p, k) => <p key={k} className="text-body">{p}</p>)}
        {step.visual && <VisualView visual={step.visual} />}
      </section>
    );
  }
  if (step.kind === 'try') return <TryStep step={step} passed={passed} naming={naming} onPass={onPass} />;
  if (step.kind === 'quiz') return <MiniQuiz step={step} passed={passed} naming={naming} onPass={onPass} />;
  return <ChecklistStep step={step} passed={passed} onPass={onPass} />;
}

function TryStep({ step, passed, naming, onPass }: { step: Extract<LessonStep, { kind: 'try' }>; passed: boolean; naming: NamingSystem; onPass: () => void }) {
  const checker = useMemo(() => new TryChecker(step.expect), [step.expect]);
  const [res, setRes] = useState<TryResult | null>(passed ? { status: 'pass', progress: step.expect.notes.length } : null);
  const [showHint, setShowHint] = useState(false);
  const total = step.expect.mode === 'any' ? 1 : step.expect.notes.length;
  const marks: Record<number, KeyTone> = {};
  if (res?.status === 'wrong' && res.wrongMidi !== undefined) marks[res.wrongMidi] = 'wrong';

  const press = (midi: number) => {
    const r = checker.press(midi);
    setRes(r);
    if (r.status === 'pass' && !passed) {
      void haptic('correct');
      onPass();
    }
  };

  return (
    <section className="card flex flex-col items-center gap-4 p-6">
      <p className="self-start section-title">직접 해보기</p>
      <p className="self-start text-body">{step.prompt}</p>
      {step.visual && <VisualView visual={step.visual} />}
      <div className="w-full">
        <QuizKeyboard lo={step.range[0]} hi={step.range[1]} marks={marks} naming={naming} onPress={press} disabled={res?.status === 'pass'} />
      </div>
      <div className="min-h-12 text-center" aria-live="polite" data-testid="try-feedback">
        {res?.status === 'pass' && <p className="text-title font-bold text-ok">✓ 잘 쳤어요 — 통과</p>}
        {res?.status === 'wrong' && <p className="text-body text-err">✕ 누른 음: {keyName(res.wrongMidi!, naming)}{step.expect.mode === 'sequence' ? ` · ${res.progress}/${total}음까지 맞음` : ''}</p>}
        {res?.status === 'progress' && <p className="tabular text-body text-ink-muted">{res.progress} / {total}</p>}
      </div>
      <div className="flex gap-3">
        {step.hint && <button className={secondary} onClick={() => setShowHint((v) => !v)} aria-expanded={showHint}>도움말</button>}
        {res?.status !== 'pass' && step.expect.mode !== 'any' && (
          <button className={secondary} onClick={() => { checker.reset(); setRes(null); }}>처음부터</button>
        )}
      </div>
      {showHint && step.hint && <p className="text-label text-ink-muted">{step.hint}</p>}
    </section>
  );
}

function MiniQuiz({ step, passed, naming, onPass }: { step: Extract<LessonStep, { kind: 'quiz' }>; passed: boolean; naming: NamingSystem; onPass: () => void }) {
  const [q, setQ] = useState(passed ? step.questions.length : 0);
  const [wrong, setWrong] = useState<string | null>(null);
  const done = q >= step.questions.length;
  const question = step.questions[Math.min(q, step.questions.length - 1)]!;
  const note = { step: question.step, octave: question.octave, midi: midiOf(question) };
  const item: QuizItem = { key: itemKey(question.type, question.clef, note), type: question.type, clef: question.clef, note };

  const [lo, hi] = quizKeyboardRange(question.clef, true);
  const answer = (ok: boolean, chosen: string) => {
    if (!ok) return setWrong(chosen);
    setWrong(null);
    const nq = q + 1;
    setQ(nq);
    if (nq >= step.questions.length && !passed) onPass();
  };

  return (
    <section className="card flex flex-col items-center gap-4 p-6">
      <p className="self-start section-title">미니 퀴즈</p>
      {step.prompt && <p className="self-start text-body">{step.prompt}</p>}
      {done ? (
        <p className="text-title font-bold text-ok" role="status">✓ {step.questions.length}문제 모두 맞혔어요</p>
      ) : (
        <>
          <p className="tabular self-start text-label text-ink-muted" data-testid="mini-quiz-progress">{q + 1} / {step.questions.length}</p>
          <StaffNote clef={item.clef} note={note} scale={1.3} />
          {item.type === 'T01' ? (
            <div className="grid w-full max-w-xl grid-cols-7 gap-2" role="group" aria-label="계이름">
              {LETTERS.map((s) => (
                <button key={s} className="h-16 rounded-control bg-surface-2 text-title font-bold transition motion-ok:active:scale-95" onClick={() => answer(checkAnswer(item, { kind: 'step', step: s }), noteName(s, naming))} data-testid={`answer-${s}`}>
                  {noteName(s, naming)}
                </button>
              ))}
            </div>
          ) : (
            <div className="w-full">
              <QuizKeyboard lo={lo} hi={hi} naming={naming} onPress={(m) => answer(checkAnswer(item, { kind: 'midi', midi: m }), keyName(m, naming))} />
            </div>
          )}
          <div className="min-h-8" aria-live="polite">{wrong && <p className="text-body text-err">✕ {wrong} — 다시 해 보세요</p>}</div>
        </>
      )}
    </section>
  );
}

function ChecklistStep({ step, passed, onPass }: { step: Extract<LessonStep, { kind: 'checklist' }>; passed: boolean; onPass: () => void }) {
  const [checked, setChecked] = useState<boolean[]>(() => step.items.map(() => passed));
  const toggle = (k: number) => {
    const next = checked.map((v, j) => (j === k ? !v : v));
    setChecked(next);
    if (next.every(Boolean) && !passed) onPass();
  };
  return (
    <section className="card flex flex-col gap-3 p-6">
      <p className="section-title">{step.title}</p>
      <p className="text-label text-ink-muted">{step.note}</p>
      <ul className="flex flex-col gap-2">
        {step.items.map((item, k) => (
          <li key={k}>
            <label className="flex min-h-14 items-center gap-3 rounded-control bg-surface-2 px-4">
              <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={checked[k]} onChange={() => toggle(k)} />
              <span className="text-body">{item}</span>
            </label>
          </li>
        ))}
      </ul>
      {checked.every(Boolean) && <p className="text-body text-ok" role="status">✓ 점검 완료</p>}
    </section>
  );
}
