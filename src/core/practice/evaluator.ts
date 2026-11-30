/** 따라 치기 평가 (PRC-61): 입력 음을 가장 가까운 미처리 기대 음에 매칭 */
export interface ExpectedNote {
  readonly id: string;
  readonly midi: number;
  readonly onSec: number;
  readonly beat: number;
}

export type InputVerdict = { readonly kind: 'hit'; readonly id: string; readonly errorMs: number } | { readonly kind: 'wrong'; readonly midi: number };

export interface FollowStats {
  /** 확정된 평가 대상 음 수 (맞힘 + 놓침) */
  readonly expected: number;
  readonly hits: number;
  readonly wrong: number;
  readonly missed: number;
  /** 맞힌 음의 평균 절대 타이밍 오차 */
  readonly meanAbsErrorMs: number;
  /** 늦게 친 비율 (맞힌 음 중) */
  readonly lateRatio: number;
  /** 맞힌 음 / (맞힘 + 놓침) */
  readonly completion: number;
}

export class FollowEvaluator {
  private readonly notes: readonly ExpectedNote[];
  private matched = new Set<string>();
  private missedIds = new Set<string>();
  private errors: number[] = [];
  private wrong = 0;
  private fromSec = -Infinity;
  private toSec = Infinity;
  private uptoSec = -Infinity;
  /** 재생 속도 배율: 허용 오차·표시 오차를 실제 시간 기준으로 맞추기 위함 */
  private scale = 1;

  constructor(notes: readonly ExpectedNote[], private readonly toleranceSec = 0.15) {
    this.notes = [...notes].sort((a, b) => a.onSec - b.onSec);
  }

  /** 평가 구간 [fromSec, toSec)을 새로 시작 */
  reset(fromSec: number, toSec = Infinity): void {
    this.matched = new Set();
    this.missedIds = new Set();
    this.errors = [];
    this.wrong = 0;
    this.fromSec = fromSec - 1e-9;
    this.toSec = toSec;
    this.uptoSec = this.fromSec;
  }

  setTempoScale(scale: number): void {
    this.scale = scale > 0 ? scale : 1;
  }

  private inRange(n: ExpectedNote) {
    return n.onSec >= this.fromSec && n.onSec < this.toSec;
  }

  /** 곡 시간 기준 허용 오차 (실제 시간 toleranceSec에 해당) */
  private get tol() {
    return this.toleranceSec * this.scale;
  }

  input(midi: number, sec: number): InputVerdict {
    let best: ExpectedNote | null = null;
    for (const n of this.notes) {
      if (!this.inRange(n) || n.midi !== midi || this.matched.has(n.id) || this.missedIds.has(n.id)) continue;
      const d = Math.abs(n.onSec - sec);
      if (d <= this.tol && (!best || d < Math.abs(best.onSec - sec))) best = n;
    }
    if (!best) {
      this.wrong++;
      return { kind: 'wrong', midi };
    }
    this.matched.add(best.id);
    const errorMs = Math.round(((sec - best.onSec) / this.scale) * 1000); // 실제 시간(ms)
    this.errors.push(errorMs);
    return { kind: 'hit', id: best.id, errorMs };
  }

  /** uptoSec까지 지나간(허용 오차 밖) 미처리 음을 놓침으로 확정 */
  finalize(uptoSec: number): void {
    this.uptoSec = Math.max(this.uptoSec, uptoSec);
    for (const n of this.notes) {
      if (this.inRange(n) && n.onSec + this.tol < uptoSec && !this.matched.has(n.id)) this.missedIds.add(n.id);
    }
  }

  /** 마디별 집계용: 평가 구간의 음과 결과 */
  results(): { readonly beat: number; readonly status: 'hit' | 'missed' | 'pending' }[] {
    return this.notes
      .filter((n) => this.inRange(n) && n.onSec <= this.uptoSec)
      .map((n) => ({ beat: n.beat, status: this.matched.has(n.id) ? 'hit' : this.missedIds.has(n.id) ? 'missed' : 'pending' }));
  }

  /** 지금까지 놓친 음 id (화면 표시용) */
  missed(): ReadonlySet<string> {
    return this.missedIds;
  }

  stats(): FollowStats {
    const hits = this.errors.length;
    const expected = hits + this.missedIds.size;
    return {
      expected,
      hits,
      wrong: this.wrong,
      missed: this.missedIds.size,
      meanAbsErrorMs: hits ? Math.round(this.errors.reduce((a, e) => a + Math.abs(e), 0) / hits) : 0,
      lateRatio: hits ? this.errors.filter((e) => e > 0).length / hits : 0,
      completion: expected ? hits / expected : 0,
    };
  }
}
