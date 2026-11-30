/**
 * 퀴즈 애플리케이션 서비스: 설정·세션·저장소 연결.
 * - 응답 시간: 단조 시계(performance.now) 기준, 화면이 가려진 동안은 멈춤, 30초 넘으면 "시간 측정 무효"
 * - 저장: 답마다 한 트랜잭션(상태 읽기·갱신·이벤트)으로 기록, 저장 작업은 순서대로 이어 붙여 입력을 막지 않음
 */
import { IdbLearning } from '../adapters/storage/idb-learning';
import { checkAnswer, noteChoices, type QuizResponse } from '../core/quiz/answer';
import { buildPool, type QuizItem, type QuizType } from '../core/quiz/items';
import { initialState, LeitnerScheduler, type ItemState, type Scheduler } from '../core/quiz/scheduler';
import { QuizSession, type SessionSummary } from '../core/quiz/session';
import { countDue } from '../core/quiz/stats';
import type { Clef, PitchedNote } from '../core/quiz/staff';
import { DEFAULT_LEARNING_SETTINGS, type LearningRepository, type LearningSettings } from '../core/learning/learning';

export type QuizPhase = 'idle' | 'question' | 'feedback' | 'summary';

/** 이보다 오래 걸린 응답은 시간 측정 무효 (자리를 비운 것으로 본다) */
export const MAX_TIMED_MS = 30_000;

export interface QuizSnapshot {
  readonly ready: boolean;
  readonly phase: QuizPhase;
  readonly settings: LearningSettings;
  readonly item: QuizItem | null;
  readonly choices: readonly PitchedNote[] | null;
  readonly position: number;
  readonly length: number;
  readonly last: { readonly correct: boolean; readonly responseMs: number; readonly timed: boolean; readonly response: QuizResponse } | null;
  readonly summary: SessionSummary | null;
  readonly dueCount: number;
  readonly states: Readonly<Record<string, ItemState>>;
  readonly error: string | null;
}

const INITIAL: QuizSnapshot = {
  ready: false, phase: 'idle', settings: DEFAULT_LEARNING_SETTINGS, item: null, choices: null, position: 0, length: 0,
  last: null, summary: null, dueCount: 0, states: {}, error: null,
};

export interface QuizEnv {
  /** 기록용 벽시계(ms) */
  readonly now: () => number;
  /** 응답 시간 측정용 단조 시계(ms) */
  readonly perfNow: () => number;
  readonly rng: () => number;
}

const browserEnv: QuizEnv = { now: () => Date.now(), perfNow: () => performance.now(), rng: Math.random };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class QuizService {
  private snap: QuizSnapshot = INITIAL;
  private readonly listeners = new Set<() => void>();
  private session: QuizSession | null = null;
  private askedAt = 0;
  private hiddenMs = 0;
  private pausedAt: number | null = null;
  private saving: Promise<void> = Promise.resolve();
  private settingsChain: Promise<void> = Promise.resolve();
  private starting: Promise<void> | null = null;

  constructor(
    readonly repo: LearningRepository = new IdbLearning(),
    private readonly env: QuizEnv = browserEnv,
    private readonly scheduler: Scheduler = new LeitnerScheduler(),
  ) {}

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.snap;

  private set(patch: Partial<QuizSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((cb) => cb());
  }

  private due(states: Readonly<Record<string, ItemState>>, settings = this.snap.settings) {
    return countDue(states, buildPool(settings.quiz), this.env.now());
  }

  /** 설정·학습 상태 불러오기 + 복습 대기 수 계산 */
  async init(): Promise<void> {
    try {
      const [settings, states] = await Promise.all([this.repo.getSettings(), this.repo.getStates()]);
      this.set({ settings, states, dueCount: this.due(states, settings), ready: true, error: null });
    } catch (e) {
      this.set({ error: `학습 기록을 불러오지 못했습니다: ${message(e)}` });
    }
  }

  /** 설정 변경은 순서대로, 항상 최신 설정을 기준으로 적용 (빠른 연속 입력에도 변경이 사라지지 않음) */
  updateSettings(patch: Partial<LearningSettings> | ((cur: LearningSettings) => Partial<LearningSettings>)): Promise<void> {
    this.settingsChain = this.settingsChain.then(async () => {
      const prev = this.snap.settings;
      const p = typeof patch === 'function' ? patch(prev) : patch;
      // 화면에 먼저 반영하고(입력 지연 없음), 저장에 실패하면 되돌린다
      this.set({ settings: { ...prev, ...p } });
      try {
        const settings = await this.repo.putSettings(p);
        this.set({ settings, dueCount: this.due(this.snap.states, settings), error: null });
      } catch (e) {
        this.set({ settings: prev, error: `설정을 저장하지 못했습니다: ${message(e)}` });
      }
    });
    return this.settingsChain;
  }

  /** 유형 켜기/끄기 — 마지막 하나는 끌 수 없음 */
  toggleType(t: QuizType): Promise<void> {
    return this.updateSettings((cur) => {
      const has = cur.quiz.types.includes(t);
      if (has && cur.quiz.types.length === 1) return {};
      return { quiz: { ...cur.quiz, types: has ? cur.quiz.types.filter((x) => x !== t) : [...cur.quiz.types, t] } };
    });
  }

  toggleClef(c: Clef): Promise<void> {
    return this.updateSettings((cur) => {
      const has = cur.quiz.clefs.includes(c);
      if (has && cur.quiz.clefs.length === 1) return {};
      return { quiz: { ...cur.quiz, clefs: has ? cur.quiz.clefs.filter((x) => x !== c) : [...cur.quiz.clefs, c] } };
    });
  }

  toggleLedger(): Promise<void> {
    return this.updateSettings((cur) => ({ quiz: { ...cur.quiz, includeLedger: !cur.quiz.includeLedger } }));
  }

  /** 연달아 눌러도 세션은 하나 */
  start(): Promise<void> {
    this.starting ??= this.doStart().finally(() => (this.starting = null));
    return this.starting;
  }

  private async doStart(): Promise<void> {
    try {
      if (!this.snap.ready) await this.init();
      await this.settingsChain;
      await this.saving;
      const { settings } = this.snap;
      const [states, history] = await Promise.all([this.repo.getStates(), this.repo.recentResponseTimes(50)]);
      this.session = new QuizSession(buildPool(settings.quiz), states, this.scheduler, {
        length: settings.sessionLength,
        now: this.env.now,
        rng: this.env.rng,
        history,
      });
      this.set({ states, summary: null, error: null });
      this.advance();
    } catch (e) {
      this.set({ error: `퀴즈를 시작하지 못했습니다: ${message(e)}` });
    }
  }

  /** 화면이 가려지거나 퀴즈 화면을 떠날 때 응답 시간 측정을 멈춘다 */
  pauseTiming(): void {
    if (this.pausedAt === null) this.pausedAt = this.env.perfNow();
  }

  resumeTiming(): void {
    if (this.pausedAt === null) return;
    this.hiddenMs += this.env.perfNow() - this.pausedAt;
    this.pausedAt = null;
  }

  answer(response: QuizResponse): Promise<void> {
    const s = this.session;
    const item = this.snap.item;
    if (!s || !item || this.snap.phase !== 'question') return this.saving;
    const now = this.env.perfNow();
    const paused = this.pausedAt !== null ? now - this.pausedAt : 0;
    const raw = Math.max(0, now - this.askedAt - this.hiddenMs - paused);
    const timed = raw <= MAX_TIMED_MS;
    const responseMs = Math.min(raw, MAX_TIMED_MS);
    const correct = checkAnswer(item, response);
    const rec = s.answer(correct, responseMs, timed);
    this.set({ phase: 'feedback', last: { correct, responseMs, timed, response }, states: s.states() });

    const answered = response.kind === 'midi' && !correct ? response.midi : undefined;
    const event = {
      key: item.key, type: item.type, clef: item.clef, midi: item.note.midi, correct, responseMs, grade: rec.grade, at: rec.at, timed,
      ...(answered !== undefined ? { answered } : {}),
    };
    this.saving = this.saving
      .then(() => this.repo.recordAnswer(event, (prev) => this.scheduler.review(prev ?? initialState(item.key), rec.grade, timed ? responseMs : null, rec.at)))
      .then((state) => {
        this.session?.syncState(state);
        this.set({ states: { ...this.snap.states, [state.key]: state } });
      })
      .catch((e: unknown) => this.set({ error: `답을 기록하지 못했습니다: ${message(e)}` }));
    return this.saving;
  }

  /** 진행 중인 저장이 모두 끝날 때까지 */
  flush(): Promise<void> {
    return this.saving;
  }

  /** 피드백 단계에서만 다음 문제로 (자동 진행과 사용자 입력이 겹쳐도 한 번만) */
  next(): void {
    if (this.snap.phase !== 'feedback') return;
    this.advance();
  }

  private advance(): void {
    const s = this.session;
    if (!s) return;
    const item = s.next();
    if (!item) {
      const states = s.states();
      this.set({ phase: 'summary', item: null, choices: null, summary: s.summary(), states, dueCount: this.due(states) });
      this.session = null;
      return;
    }
    this.askedAt = this.env.perfNow();
    this.hiddenMs = 0;
    if (this.pausedAt !== null) this.pausedAt = this.askedAt;
    this.set({
      phase: 'question',
      item,
      choices: item.type === 'T03' ? noteChoices(item, this.env.rng) : null,
      position: s.position,
      length: s.length,
      last: null,
      error: null,
    });
  }

  /** 세션 중단 (이미 답한 문제는 저장되어 있음) */
  quit(): void {
    this.session = null;
    this.set({ phase: 'idle', item: null, choices: null, last: null, dueCount: this.due(this.snap.states) });
  }
}
