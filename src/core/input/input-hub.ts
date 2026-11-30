/** 모든 입력(가상 건반, PC 키보드, 외부 MIDI)을 하나의 이벤트 형식으로 정규화 (ARCHITECTURE.md §6) */
export type InputSource = 'virtual' | 'pc-keyboard' | 'webmidi';

export interface NoteInputEvent {
  readonly type: 'noteon' | 'noteoff';
  readonly pitch: number;
  /** 0~1 */
  readonly velocity: number;
  /** performance.now() 기준 ms */
  readonly time: number;
  readonly source: InputSource;
}

type Listener = (e: NoteInputEvent) => void;

export class InputHub {
  private readonly listeners = new Set<Listener>();
  private readonly down = new Set<string>();

  subscribe(cb: Listener): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  emit(e: NoteInputEvent): void {
    if (!Number.isInteger(e.pitch) || e.pitch < 0 || e.pitch > 127) throw new Error(`잘못된 음높이: ${e.pitch}`);
    if (!(e.velocity >= 0 && e.velocity <= 1)) throw new Error(`잘못된 velocity: ${e.velocity}`);
    const key = `${e.source}:${e.pitch}`;
    if (e.type === 'noteon') {
      if (this.down.has(key)) return;
      this.down.add(key);
    } else {
      if (!this.down.has(key)) return;
      this.down.delete(key);
    }
    for (const cb of this.listeners) cb(e);
  }

  held(): Set<number> {
    return new Set([...this.down].map((k) => Number(k.split(':')[1])));
  }

  releaseAll(source: InputSource, time: number): void {
    for (const k of [...this.down]) {
      const [src, p] = k.split(':');
      if (src === source) this.emit({ type: 'noteoff', pitch: Number(p), velocity: 0, time, source });
    }
  }
}
