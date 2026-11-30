/**
 * Web Audio + smplr 피아노 샘플(SplendidGrandPiano, 퍼블릭 도메인) 어댑터.
 * Transport의 AudioSink와 가상 건반의 즉시 발음을 모두 담당한다.
 */
import { SplendidGrandPiano, CacheStorage } from 'smplr';
import type { AudioSink, ScheduledNote } from '../../core/playback/transport';

type Piano = ReturnType<typeof SplendidGrandPiano>;

export type PianoLoadState = 'idle' | 'loading' | 'ready' | 'error';

export class PianoAudio implements AudioSink {
  readonly ctx: AudioContext;
  private piano: Piano | null = null;
  private scheduled: { when: number; end: number; stopId: string }[] = [];
  /** 사용자 입력 음: 키 = `${source}:${pitch}` */
  private live = new Map<string, string>();
  private loading: Promise<void> | null = null;
  private seq = 0;
  state: PianoLoadState = 'idle';
  /** E2E·디버그용 누적 예약 수 */
  scheduledCount = 0;
  scheduledClicks = 0;
  private clicks: { when: number; node: OscillatorNode }[] = [];

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
  }

  /** 동시에 여러 번 불려도 같은 로딩을 기다린다. 실패 후에는 다시 시도한다 */
  load(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    if (this.state === 'ready') return Promise.resolve();
    if (this.loading) return this.loading;
    this.state = 'loading';
    this.loading = (async () => {
      try {
        const piano = SplendidGrandPiano(this.ctx, {
          storage: new CacheStorage(),
          onLoadProgress: (p) => onProgress?.(p.loaded, p.total),
        });
        await piano.load;
        this.piano = piano;
        this.state = 'ready';
      } catch (e) {
        this.state = 'error';
        throw new Error(`피아노 음원을 불러오지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        this.loading = null;
      }
    })();
    return this.loading;
  }

  /** 사용자 제스처 안에서 호출 (자동 재생 정책) */
  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  /** 오디오가 실제로 스피커에 닿기까지의 지연(초) */
  outputLatency(): number {
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
  }

  now(): number {
    return this.ctx.currentTime;
  }

  schedule(n: ScheduledNote): void {
    if (n.kind === 'click') return this.scheduleClick(n.when, !!n.accent);
    this.scheduledCount++;
    if (!this.piano) return;
    const stopId = `s${this.seq++}`;
    this.piano.start({ note: n.midi, velocity: Math.round(n.velocity * 127), time: n.when, duration: n.duration, stopId });
    this.scheduled.push({ when: n.when, end: n.when + n.duration, stopId });
    const t = this.ctx.currentTime;
    if (this.scheduled.length > 512) this.scheduled = this.scheduled.filter((s) => s.end > t);
  }

  /** 메트로놈: 짧은 발진음, 마디 첫 박은 높은 음 */
  private scheduleClick(when: number, accent: boolean): void {
    this.scheduledClicks++;
    if (typeof this.ctx.createOscillator !== 'function') return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = accent ? 1600 : 1100;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(when);
    osc.stop(when + 0.05);
    this.clicks.push({ when, node: osc });
    const t = this.ctx.currentTime;
    if (this.clicks.length > 64) this.clicks = this.clicks.filter((c) => c.when > t - 1);
  }

  private cancelClicks(time: number): void {
    for (const c of this.clicks) if (c.when >= time) c.node.disconnect();
    this.clicks = this.clicks.filter((c) => c.when < time);
  }

  cancelAfter(time: number): void {
    this.cancelClicks(time);
    const [cancel, keep] = [this.scheduled.filter((s) => s.when >= time), this.scheduled.filter((s) => s.when < time)];
    for (const s of cancel) this.piano?.stop({ stopId: s.stopId });
    this.scheduled = keep;
  }

  /** 재생으로 예약된 음(이미 울리는 음 포함)을 모두 멈춤. 사용자 건반 음은 유지 */
  stopPlayback(): void {
    this.cancelClicks(0);
    for (const s of this.scheduled) this.piano?.stop({ stopId: s.stopId });
    this.scheduled = [];
  }

  stopAll(): void {
    this.piano?.stop();
    this.scheduled = [];
    this.live.clear();
  }

  /** key: 입력 소스별로 구분되는 키 (같은 음을 두 소스로 눌러도 각자 멈출 수 있게) */
  noteOn(key: string, midi: number, velocity: number): void {
    if (!this.piano) return;
    const stopId = `k${midi}-${this.seq++}`;
    this.live.set(key, stopId);
    this.piano.start({ note: midi, velocity: Math.round(velocity * 127), stopId });
  }

  noteOff(key: string): void {
    const id = this.live.get(key);
    if (id) this.piano?.stop({ stopId: id });
    this.live.delete(key);
  }
}
