/**
 * 룩어헤드 재생 트랜스포트 (ARCHITECTURE.md §5.1 "두 개의 시계").
 *
 * 주기적으로 tick()이 불리면 [now, now + lookahead) 구간의 음을 오디오 시계 기준 시각으로 예약한다.
 * 실제 발음 타이밍은 오디오 스레드가 보장하므로 메인 스레드 지연(lookahead 이하)에 영향받지 않는다.
 * 오디오 출력은 AudioSink로 주입 → 단위 테스트에서는 가짜 시계, 브라우저에서는 Web Audio.
 */
import type { TempoMap } from './tempo-map';

export type Hand = 'L' | 'R';

export interface PlaybackEvent {
  readonly id: string;
  readonly beat: number;
  readonly durationBeats: number;
  readonly midi: number;
  readonly velocity: number;
  readonly hand: Hand;
}

export interface ScheduledNote {
  /** 'click' = 메트로놈 (midi·hand는 의미 없음) */
  readonly kind?: 'note' | 'click';
  readonly accent?: boolean;
  readonly id: string;
  readonly midi: number;
  readonly velocity: number;
  readonly hand: Hand;
  /** 오디오 시계 기준 시작 시각(초) */
  readonly when: number;
  readonly duration: number;
}

export interface AudioSink {
  /** 오디오 시계 현재 시각(초) — AudioContext.currentTime */
  now(): number;
  schedule(note: ScheduledNote): void;
  /** 시작 시각이 time 이상(when >= time)인 예약 음을 모두 취소 */
  cancelAfter(time: number): void;
}

export interface TransportOptions {
  readonly lookaheadSec: number;
  readonly startDelaySec: number;
}

/** waiting = 장벽(대기 모드)에서 멈춤 */
export type TransportStatus = 'stopped' | 'playing' | 'paused' | 'waiting';

interface Anchor {
  readonly audio: number;
  readonly beat: number;
}

const MIN_SCALE = 0.25;
/** 최소 루프 길이(박). 이보다 짧으면 한 tick에 수많은 회차가 예약된다 */
const MIN_LOOP_BEATS = 1 / 16;
const MAX_SCALE = 1.5;

export class Transport {
  private readonly events: readonly PlaybackEvent[];
  private readonly endBeat: number;
  private readonly opts: TransportOptions;
  private state: TransportStatus = 'stopped';
  private scale = 1;
  private loop: { startBeat: number; endBeat: number } | null = null;
  private hands: Readonly<Record<Hand, boolean>> = { L: true, R: true };
  private restBeat = 0;
  /** 재생 구간 앵커 (루프마다 추가). 위치 계산은 now 이전의 마지막 앵커 기준 */
  private anchors: Anchor[] = [];
  private scheduledUntil = 0;
  private clicks: readonly { beat: number; accent: boolean }[] = [];
  private metronome = false;
  /** 이 박에 도달하면 멈춘다 (대기 모드). 이 박 이후 음은 예약하지 않는다 */
  private barrier: number | null = null;

  constructor(
    events: readonly PlaybackEvent[],
    private readonly tempo: TempoMap,
    private readonly sink: AudioSink,
    opts: Partial<TransportOptions> = {},
  ) {
    this.events = [...events].sort((a, b) => a.beat - b.beat);
    this.endBeat = this.events.reduce((m, e) => Math.max(m, e.beat + e.durationBeats), 0);
    this.opts = { lookaheadSec: 0.12, startDelaySec: 0.05, ...opts };
  }

  get status(): TransportStatus {
    return this.state;
  }

  play(): void {
    if (this.state === 'playing') return;
    this.state = 'playing';
    this.reanchor(this.clampToLoop(this.restBeat), this.opts.startDelaySec);
    this.tick();
  }

  pause(): void {
    if (this.state === 'waiting') {
      this.state = 'paused';
      return;
    }
    if (this.state !== 'playing') return;
    this.restBeat = this.positionBeats();
    this.sink.cancelAfter(this.sink.now());
    this.state = 'paused';
  }

  seek(beat: number): void {
    const b = this.clampToLoop(Math.min(Math.max(0, beat), this.endBeat));
    // 대기 중 시크: 새 위치에서 이어 재생 (새 위치가 장벽이면 tick에서 다시 대기)
    if (this.state === 'waiting') this.state = 'playing';
    if (this.state !== 'playing') {
      this.restBeat = b;
      return;
    }
    this.sink.cancelAfter(this.sink.now());
    this.reanchor(b, this.opts.startDelaySec);
    this.tick();
  }

  setTempoScale(scale: number): void {
    if (!(scale >= MIN_SCALE && scale <= MAX_SCALE)) {
      throw new Error(`재생 속도는 ${MIN_SCALE * 100}%~${MAX_SCALE * 100}% 사이여야 합니다`);
    }
    this.restart(() => (this.scale = scale));
  }

  setLoop(loop: { startBeat: number; endBeat: number } | null): void {
    if (loop && !(loop.endBeat - loop.startBeat >= MIN_LOOP_BEATS && loop.startBeat >= 0)) {
      throw new Error('구간 반복의 끝은 시작보다 1/16박 이상 뒤여야 합니다');
    }
    this.restart(() => (this.loop = loop ? { ...loop } : null));
  }

  setActiveHands(hands: Readonly<Record<Hand, boolean>>): void {
    this.restart(() => (this.hands = { ...hands }));
  }

  setClicks(clicks: readonly { beat: number; accent: boolean }[]): void {
    this.restart(() => (this.clicks = [...clicks].sort((a, b) => a.beat - b.beat)));
  }

  setMetronome(on: boolean): void {
    if (on === this.metronome) return;
    this.restart(() => (this.metronome = on));
  }

  /** 대기 모드 장벽. 멈춰 있는 상태에서 더 뒤로 옮기거나 없애면 그 자리에서 바로 이어 재생 */
  setBarrier(beat: number | null): void {
    // 재생 중 새 장벽 뒤의 음이 이미 예약돼 있으면 취소하고 다시 예약 (사용자가 치기 전에 반주가 먼저 울리지 않게)
    if (this.state === 'playing' && beat !== null && this.scheduledUntil > beat + 1e-9 && beat >= this.positionBeats() - 1e-9) {
      this.restart(() => (this.barrier = beat));
      return;
    }
    this.barrier = beat;
    if (this.state === 'waiting' && (beat === null || beat > this.restBeat + 1e-9)) {
      this.state = 'playing';
      this.reanchor(this.restBeat, 0);
      this.tick();
    }
  }

  /** 재생 위치(박). at: 오디오 시각(기본 현재) — 화면은 출력 지연만큼 이전 시각을 넘겨 소리와 맞춘다 */
  positionBeats(at?: number): number {
    if (this.state !== 'playing') return this.restBeat;
    const now = at ?? this.sink.now();
    const a = this.currentAnchor(now);
    if (now <= a.audio) return a.beat;
    const pos = this.tempo.beatAt(this.tempo.secondsAt(a.beat) + (now - a.audio) * this.scale);
    return this.barrier !== null && this.barrier >= a.beat ? Math.min(pos, this.barrier) : pos;
  }

  /** seek(beat)가 실제로 옮겨 갈 위치 (범위·구간 반복 반영) */
  resolveSeek(beat: number): number {
    return this.clampToLoop(Math.min(Math.max(0, beat), this.endBeat));
  }

  /** 박 → 오디오 시각 (가장 최근 앵커 기준) */
  audioTimeAt(beat: number): number {
    if (this.anchors.length === 0) return this.audioTimeFrom({ audio: this.sink.now(), beat: this.restBeat }, beat);
    return this.audioTimeFrom(this.currentAnchor(this.sink.now()), beat);
  }

  tick(): void {
    if (this.state !== 'playing') return;
    const now = this.sink.now();
    const horizon = now + this.opts.lookaheadSec;

    for (;;) {
      const a = this.anchors[this.anchors.length - 1]!;
      const horizonBeat = this.tempo.beatAt(this.tempo.secondsAt(a.beat) + (horizon - a.audio) * this.scale);
      const limit = this.loop ? this.loop.endBeat : this.endBeat;
      const bar = this.barrier !== null && this.barrier >= a.beat - 1e-9 && this.barrier <= limit ? this.barrier : null;
      if (bar !== null && horizonBeat >= bar) {
        this.scheduleRange(this.scheduledUntil, bar, a);
        this.scheduledUntil = Math.max(this.scheduledUntil, bar);
        break;
      }
      if (horizonBeat < limit) {
        this.scheduleRange(this.scheduledUntil, horizonBeat, a);
        // 시작 지연 중(horizon이 앵커보다 앞)에는 예약 지점을 뒤로 되돌리지 않는다
        this.scheduledUntil = Math.max(this.scheduledUntil, horizonBeat);
        break;
      }
      this.scheduleRange(this.scheduledUntil, limit, a);
      if (!this.loop) {
        this.scheduledUntil = limit;
        break;
      }
      this.anchors.push({ audio: this.audioTimeFrom(a, limit), beat: this.loop.startBeat });
      this.scheduledUntil = this.loop.startBeat;
    }

    this.pruneAnchors(now);
    const anchorBeat = this.anchors[this.anchors.length - 1]!.beat;
    // 현재 구간보다 앞선(지난) 장벽은 무시 — 앞으로 시크했을 때 되돌아가지 않게
    if (this.barrier !== null && this.barrier >= anchorBeat - 1e-9 && this.positionBeats() >= this.barrier - 1e-9) {
      this.restBeat = this.barrier;
      this.state = 'waiting';
      return;
    }
    if (!this.loop && this.positionBeats() >= this.endBeat) {
      this.state = 'stopped';
      this.restBeat = 0;
    }
  }

  private restart(change: () => void): void {
    if (this.state !== 'playing') {
      change();
      return;
    }
    const pos = this.positionBeats();
    this.sink.cancelAfter(this.sink.now());
    change();
    this.reanchor(this.clampToLoop(pos), 0);
    this.tick();
  }

  /** 루프 끝 이후 위치는 루프 시작으로. 루프 시작 이전 위치는 그대로 두어 진행하며 루프에 들어간다 */
  private clampToLoop(beat: number): number {
    return this.loop && beat >= this.loop.endBeat ? this.loop.startBeat : beat;
  }

  private reanchor(beat: number, delay: number): void {
    this.anchors = [{ audio: this.sink.now() + delay, beat }];
    this.scheduledUntil = beat;
  }

  private audioTimeFrom(a: Anchor, beat: number): number {
    return a.audio + (this.tempo.secondsAt(beat) - this.tempo.secondsAt(a.beat)) / this.scale;
  }

  private currentAnchor(now: number): Anchor {
    for (let i = this.anchors.length - 1; i > 0; i--) if (this.anchors[i]!.audio <= now) return this.anchors[i]!;
    return this.anchors[0]!;
  }

  private pruneAnchors(now: number): void {
    const cur = this.currentAnchor(now);
    const i = this.anchors.indexOf(cur);
    if (i > 0) this.anchors = this.anchors.slice(i);
  }

  /** [from, to) 박 구간의 음을 예약 */
  private scheduleRange(from: number, to: number, a: Anchor): void {
    if (to <= from) return;
    for (let i = this.lowerBound(from); i < this.events.length; i++) {
      const e = this.events[i]!;
      if (e.beat >= to) break;
      if (!this.hands[e.hand]) continue;
      const when = this.audioTimeFrom(a, e.beat);
      const duration = (this.tempo.secondsAt(e.beat + e.durationBeats) - this.tempo.secondsAt(e.beat)) / this.scale;
      this.sink.schedule({ id: e.id, midi: e.midi, velocity: e.velocity, hand: e.hand, when, duration });
    }
    if (!this.metronome) return;
    for (const c of this.clicks) {
      if (c.beat < from) continue;
      if (c.beat >= to) break;
      this.sink.schedule({ kind: 'click', accent: c.accent, id: `click-${c.beat}`, midi: 0, velocity: c.accent ? 1 : 0.6, hand: 'R', when: this.audioTimeFrom(a, c.beat), duration: 0.05 });
    }
  }

  private lowerBound(beat: number): number {
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.events[mid]!.beat < beat) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
}
