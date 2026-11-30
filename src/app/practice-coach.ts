/**
 * 연습 모드 코치 (PRC-51~53, 61, 64): 따라 치기 평가, 대기 모드 진행, 반복 회차 합산, 연습 기록.
 * 재생은 Transport가, 소리는 PianoAudio가 맡고 여기서는 "사용자가 칠 손"의 음만 다룬다.
 */
import { FollowEvaluator, type FollowStats } from '../core/practice/evaluator';
import { WaitController, waitGroups } from '../core/practice/wait';
import { measureAt } from '../core/model/measures';
import type { Song } from '../core/model/song';
import type { Hand } from '../core/playback/transport';
import type { LearningRepository, PracticeLog } from '../core/learning/learning';

export type PracticeMode = 'listen' | 'follow' | 'wait';

export interface CoachView {
  /** 따라 치기: 이번 회차 평가 */
  readonly stats: FollowStats | null;
  /** 대기: 지금 기다리는 음 */
  readonly waitingFor: ReadonlySet<number>;
  readonly lastWrong: number | null;
}

const EMPTY: CoachView = { stats: null, waitingFor: new Set(), lastWrong: null };

const sum = (a: FollowStats, b: FollowStats): FollowStats => {
  const hits = a.hits + b.hits;
  const expected = a.expected + b.expected;
  return {
    expected,
    hits,
    wrong: a.wrong + b.wrong,
    missed: a.missed + b.missed,
    meanAbsErrorMs: hits ? Math.round((a.meanAbsErrorMs * a.hits + b.meanAbsErrorMs * b.hits) / hits) : 0,
    lateRatio: hits ? (a.lateRatio * a.hits + b.lateRatio * b.hits) / hits : 0,
    completion: expected ? hits / expected : 0,
  };
};

/** 대기 중 입력이 없으면 이 시간까지만 연습 시간으로 센다 (자리를 비운 시간 제외) */
const IDLE_WAIT_SEC = 10;

type Loop = { readonly startBeat: number; readonly endBeat: number } | null;

export class PracticeCoach {
  private song: Song | null = null;
  private mode: PracticeMode = 'listen';
  private hands: Readonly<Record<Hand, boolean>> = { L: true, R: true };
  private loop: Loop = null;
  private accompany = true;
  private scale = 1;
  private evaluator: FollowEvaluator | null = null;
  private wait: WaitController | null = null;
  private view: CoachView = EMPTY;
  private finished: FollowStats | null = null;
  private measureTotals = new Map<number, { expected: number; hits: number }>();
  private waitWrong = 0;
  private lastBeat = 0;
  private activeSec = 0;
  private lastTickNow: number | null = null;
  private lastStatus: 'playing' | 'waiting' | 'other' = 'other';
  private lastInputNow = 0;
  private startedAt: number | null = null;
  private saving: Promise<void> = Promise.resolve();

  constructor(private readonly logs: Pick<LearningRepository, 'addPracticeLog'> | null) {}

  get current(): CoachView {
    return this.view;
  }

  /** 곡·모드·손·구간이 바뀌면 다시 준비. 반환값: 대기 모드 장벽(없으면 null) */
  configure(song: Song | null, mode: PracticeMode, hands: Readonly<Record<Hand, boolean>>, fromBeat: number, loop: Loop): number | null {
    this.closePass();
    this.song = song;
    this.mode = mode;
    this.hands = hands;
    this.loop = loop;
    const mine = song?.notes.filter((n) => hands[n.hand]) ?? [];
    this.evaluator = song && mode === 'follow' ? new FollowEvaluator(mine.map((n) => ({ id: n.id, midi: n.midi, onSec: n.onSec, beat: n.beat }))) : null;
    this.evaluator?.setTempoScale(this.scale);
    this.wait = song && mode === 'wait' ? new WaitController(waitGroups(mine), loop) : null;
    return this.seek(fromBeat);
  }

  setAccompaniment(on: boolean): void {
    this.accompany = on;
  }

  setTempoScale(scale: number): void {
    this.scale = scale;
    this.evaluator?.setTempoScale(scale);
  }

  /** 소리 낼 손: 감상은 고른 손, 연습 모드는 사용자가 치지 않는 손(반주를 끄면 없음) */
  soundHands(): Record<Hand, boolean> {
    if (this.mode === 'listen') return { ...this.hands };
    return this.accompany ? { L: !this.hands.L, R: !this.hands.R } : { L: false, R: false };
  }

  private resetEvaluator(fromBeat: number) {
    if (!this.evaluator || !this.song) return;
    const tm = this.song.tempoMap;
    this.evaluator.reset(tm.secondsAt(fromBeat), this.loop ? tm.secondsAt(this.loop.endBeat) : Infinity);
  }

  seek(beat: number): number | null {
    this.closePass();
    this.resetEvaluator(beat);
    this.wait?.seek(beat);
    this.lastBeat = beat;
    this.update({ stats: this.evaluator?.stats() ?? null, waitingFor: new Set(this.wait?.waitingFor() ?? []), lastWrong: null });
    return this.wait?.barrier() ?? null;
  }

  /** 입력 처리. 반환값: 대기 모드에서 장벽이 바뀌었으면 새 장벽 */
  input(midi: number, songSec: number, active: boolean, nowSec: number): { barrier?: number | null } {
    if (!active) return {};
    this.lastInputNow = nowSec;
    if (this.evaluator) {
      const v = this.evaluator.input(midi, songSec);
      this.update({ ...this.view, stats: this.evaluator.stats(), lastWrong: v.kind === 'wrong' ? midi : null });
      return {};
    }
    if (this.wait) {
      const r = this.wait.press(midi);
      if (r.status === 'wrong') {
        this.waitWrong++;
        this.update({ ...this.view, lastWrong: midi });
        return {};
      }
      this.update({ ...this.view, waitingFor: new Set(this.wait.waitingFor()), lastWrong: null });
      if (r.status === 'advance') return { barrier: this.wait.barrier() };
    }
    return {};
  }

  clearWrong(): void {
    if (this.view.lastWrong !== null) this.update({ ...this.view, lastWrong: null });
  }

  /** 재생 중 주기 호출: 연습 시간 누적, 놓친 음 확정, 구간 반복 회차 경계 처리 */
  tick(beat: number, songSec: number, nowSec: number, status: string): { barrier?: number | null } {
    this.accumulate(nowSec);
    this.lastStatus = status === 'playing' ? 'playing' : status === 'waiting' ? 'waiting' : 'other';
    let result: { barrier?: number | null } = {};
    const wrapped = this.loop !== null && beat < this.lastBeat - 0.25;
    if (this.evaluator && this.song) {
      if (wrapped) {
        // 구간 반복이 처음으로 돌아감: 이번 회차(구간 안 음)를 모두 확정·합산하고 새 회차
        this.evaluator.finalize(this.song.tempoMap.secondsAt(this.loop!.endBeat) + 1);
        this.closePass();
        this.resetEvaluator(this.loop!.startBeat);
      } else {
        this.evaluator.finalize(songSec);
      }
      const s = this.evaluator.stats();
      const prev = this.view.stats;
      if (!prev || prev.hits !== s.hits || prev.missed !== s.missed || prev.wrong !== s.wrong) this.update({ ...this.view, stats: s });
    }
    if (this.wait && wrapped) {
      this.wait.seek(this.loop!.startBeat);
      this.update({ ...this.view, waitingFor: new Set(this.wait.waitingFor()) });
      result = { barrier: this.wait.barrier() };
    }
    this.lastBeat = beat;
    return result;
  }

  playStarted(nowSec: number): void {
    this.startedAt ??= Date.now();
    this.lastTickNow = nowSec;
    this.lastInputNow = nowSec;
    this.lastStatus = 'playing';
  }

  playStopped(nowSec: number): void {
    this.accumulate(nowSec);
    this.lastTickNow = null;
    this.lastStatus = 'other';
  }

  private accumulate(nowSec: number) {
    if (this.lastTickNow === null) {
      this.lastTickNow = nowSec;
      return;
    }
    const dt = Math.max(0, nowSec - this.lastTickNow);
    if (this.lastStatus === 'playing') this.activeSec += dt;
    else if (this.lastStatus === 'waiting') {
      const idleStart = this.lastInputNow + IDLE_WAIT_SEC;
      this.activeSec += Math.max(0, Math.min(nowSec, idleStart) - this.lastTickNow);
    }
    this.lastTickNow = nowSec;
  }

  /** 지금까지의 연습을 기록하고 초기화 (재생 중이면 시간은 이어서 센다) */
  save(meta: { songId: string | null; tempoScale: number; loop: Loop }, nowSec: number): Promise<void> {
    this.accumulate(nowSec);
    this.closePass();
    if (meta.songId && this.startedAt !== null && this.activeSec > 0.5) {
      const log: PracticeLog = {
        songId: meta.songId,
        startedAt: this.startedAt,
        endedAt: Date.now(),
        activeSec: Math.round(this.activeSec * 10) / 10,
        mode: this.mode,
        hands: { ...this.hands },
        tempoScale: meta.tempoScale,
        loop: meta.loop,
        stats: this.finished,
        waitWrong: this.waitWrong,
        measures: [...this.measureTotals].map(([index, v]) => ({ index, ...v })).sort((a, b) => a.index - b.index),
      };
      if (this.logs) this.saving = this.saving.then(() => this.logs!.addPracticeLog(log)).catch(() => undefined);
    }
    this.finished = null;
    this.measureTotals = new Map();
    this.waitWrong = 0;
    this.activeSec = 0;
    this.startedAt = this.lastTickNow !== null ? Date.now() : null;
    return this.saving;
  }

  flush(): Promise<void> {
    return this.saving;
  }

  /** 이번 회차의 확정된 평가(맞힘·놓침)를 누적 합계에 더한다 */
  private closePass(): void {
    if (!this.evaluator || !this.song) return;
    const s = this.evaluator.stats();
    if (s.expected === 0 && s.wrong === 0) return;
    this.finished = this.finished ? sum(this.finished, s) : s;
    for (const r of this.evaluator.results()) {
      if (r.status === 'pending') continue;
      const idx = measureAt(this.song.measures, r.beat);
      const m = this.measureTotals.get(idx) ?? { expected: 0, hits: 0 };
      this.measureTotals.set(idx, { expected: m.expected + 1, hits: m.hits + (r.status === 'hit' ? 1 : 0) });
    }
    this.resetEvaluator(this.lastBeat);
  }

  private update(v: CoachView) {
    this.view = v;
  }
}
