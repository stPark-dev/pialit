/**
 * 퀴즈 세션 (QZ-03, 12, 13): 출제 우선순위
 *  1) 세션 안 오답 재출제 (2~5문제 뒤, 바로 연달아는 아님)
 *  2) 복습 기한이 지난 아이템 (이번 세션에 아직 안 나온 것, 기한 오래된 순)
 *  3) 가중 무작위: 오답률·느린 응답이 높을수록, 새 아이템은 기본 가중치
 * 일반 출제는 최근 3문제에 나온 아이템을 피한다.
 */
import { gradeAnswer, median, medianMs, type Grade } from './grading';
import { initialState, type ItemState, type Scheduler } from './scheduler';
import type { QuizItem } from './items';

export interface SessionOptions {
  readonly length: number;
  readonly now: () => number;
  readonly rng: () => number;
  /** 사용자 과거 응답 시간 (등급 기준 중앙값용) */
  readonly history?: readonly number[];
}

export interface AnswerRecord {
  readonly key: string;
  readonly correct: boolean;
  readonly responseMs: number;
  /** false면 시간 측정 무효 (30초 초과 등) */
  readonly timed: boolean;
  readonly grade: Grade;
  readonly at: number;
}

export interface SessionSummary {
  readonly total: number;
  readonly correct: number;
  readonly medianMs: number;
  readonly wrongKeys: readonly string[];
  /** 정답이었지만 느렸던 아이템 (느린 순, 최대 3개) */
  readonly slowKeys: readonly string[];
  readonly records: readonly AnswerRecord[];
}

const RECENT_BLOCK = 3;

export class QuizSession {
  private readonly st = new Map<string, ItemState>();
  private readonly asked: string[] = [];
  private readonly records: AnswerRecord[] = [];
  private readonly reask: { key: string; eligibleAt: number }[] = [];
  private current: QuizItem | null = null;
  private readonly history: number[];
  private readonly byKey: ReadonlyMap<string, QuizItem>;

  constructor(
    private readonly pool: readonly QuizItem[],
    states: Readonly<Record<string, ItemState>>,
    private readonly scheduler: Scheduler,
    private readonly opts: SessionOptions,
  ) {
    if (pool.length === 0) throw new Error('출제할 문제가 없습니다');
    for (const [k, v] of Object.entries(states)) this.st.set(k, v);
    this.history = [...(opts.history ?? [])];
    this.byKey = new Map(pool.map((i) => [i.key, i]));
  }

  get position(): number {
    return this.asked.length;
  }

  get length(): number {
    return this.opts.length;
  }

  next(): QuizItem | null {
    if (this.current) return this.current;
    if (this.asked.length >= this.opts.length) return null;
    const item = this.pick();
    // 어떤 경로로 나왔든 대기 중인 재출제는 지운다 (일반 출제로 먼저 나온 뒤 곧바로 또 나오는 것 방지)
    for (let i = this.reask.length - 1; i >= 0; i--) if (this.reask[i]!.key === item.key) this.reask.splice(i, 1);
    this.current = item;
    this.asked.push(item.key);
    return item;
  }

  /** @param timed false면 시간 측정 무효: 등급은 정답 여부만, 응답 시간 통계에 넣지 않는다 */
  answer(correct: boolean, responseMs: number, timed = true): AnswerRecord {
    const item = this.current;
    if (!item) throw new Error('진행 중인 문제가 없습니다');
    const now = this.opts.now();
    const grade = timed ? gradeAnswer(correct, responseMs, medianMs(this.history)) : correct ? 'good' : 'again';
    const prev = this.st.get(item.key) ?? initialState(item.key);
    this.st.set(item.key, this.scheduler.review(prev, grade, timed ? responseMs : null, now));
    if (timed) this.history.push(responseMs);
    const rec = { key: item.key, correct, responseMs, timed, grade, at: now };
    this.records.push(rec);
    if (!correct) this.reask.push({ key: item.key, eligibleAt: this.asked.length + 1 + Math.floor(this.opts.rng() * 4) });
    this.current = null;
    return rec;
  }

  /** 저장소에서 확정된 상태로 맞춘다 (다른 탭의 기록이 반영된 값) */
  syncState(state: ItemState): void {
    this.st.set(state.key, state);
  }

  states(): Record<string, ItemState> {
    return Object.fromEntries(this.st);
  }

  summary(): SessionSummary {
    const times = this.records.filter((r) => r.timed).map((r) => r.responseMs);
    const med = median(times);
    const slow = this.records.filter((r) => r.correct && r.timed && r.responseMs > med).sort((a, b) => b.responseMs - a.responseMs);
    return {
      total: this.records.length,
      correct: this.records.filter((r) => r.correct).length,
      medianMs: med,
      wrongKeys: [...new Set(this.records.filter((r) => !r.correct).map((r) => r.key))],
      slowKeys: [...new Set(slow.map((r) => r.key))].slice(0, 3),
      records: [...this.records],
    };
  }

  private pick(): QuizItem {
    const n = this.asked.length;
    const last = this.asked[n - 1];
    const recent = new Set(this.asked.slice(-RECENT_BLOCK));

    const ri = this.reask.findIndex((r) => r.eligibleAt <= n && r.key !== last);
    if (ri >= 0) return this.byKey.get(this.reask[ri]!.key)!;

    const now = this.opts.now();
    const askedSet = new Set(this.asked);
    const due = this.pool
      .filter((i) => !askedSet.has(i.key) && !recent.has(i.key))
      .map((i) => [i, this.st.get(i.key)] as const)
      .filter(([, s]) => s && s.attempts > 0 && s.due <= now)
      // 틀린 문제(낮은 상자)부터, 같은 상자면 기한이 오래된 순
      .sort((a, b) => a[1]!.box - b[1]!.box || a[1]!.due - b[1]!.due);
    if (due.length) return due[0]![0];

    let candidates = this.pool.filter((i) => !recent.has(i.key));
    if (candidates.length === 0) candidates = this.pool.filter((i) => i.key !== last);
    if (candidates.length === 0) candidates = [...this.pool];
    const weights = candidates.map((i) => this.weight(i, askedSet.has(i.key)));
    let r = this.opts.rng() * weights.reduce((a, b) => a + b, 0);
    for (let k = 0; k < candidates.length; k++) {
      r -= weights[k]!;
      if (r <= 0) return candidates[k]!;
    }
    return candidates.at(-1)!;
  }

  private weight(item: QuizItem, askedThisSession: boolean): number {
    const s = this.st.get(item.key);
    let w: number;
    if (!s || s.attempts === 0) w = 1.5;
    else {
      const errorRate = s.wrong / s.attempts;
      const ratio = s.responseTimes.length ? median(s.responseTimes) / medianMs(this.history) : 1;
      const slow = Number.isFinite(ratio) ? Math.min(2, ratio) : 1;
      w = 0.5 + 6 * errorRate + Math.max(0, slow - 1) + (1 - s.mastery);
    }
    if (!Number.isFinite(w) || w <= 0) w = 0.5;
    return askedThisSession ? w * 0.3 : w;
  }
}
