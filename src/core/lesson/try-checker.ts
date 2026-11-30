/** "직접 해보기" 판정 (LRN-04): 순서대로 / 화음 / 아무 음 */
import type { TryExpect } from './types';

export interface TryResult {
  readonly status: 'progress' | 'wrong' | 'pass';
  readonly progress: number;
  readonly expectedNext?: number;
  readonly wrongMidi?: number;
}

/**
 * 화음은 "구성음을 모두 누르기"(순서 무관)로 판정한다. 화면 건반(마우스)·키보드로는 여러 음을 동시에 누를 수 없기 때문.
 * 틀린 음을 누르면 처음부터. (실제 동시 발음 판정은 외부 MIDI 기기 지원 시 추가)
 */
export class TryChecker {
  private progress = 0;
  private passed = false;
  private collected = new Set<number>();

  constructor(private readonly expect: TryExpect) {}

  reset(): void {
    this.progress = 0;
    this.passed = false;
    this.collected = new Set();
  }

  press(midi: number): TryResult {
    const e = this.expect;
    if (this.passed) return { status: 'pass', progress: this.total() };
    if (e.mode === 'any') {
      if (e.notes.includes(midi)) return this.pass();
      return { status: 'wrong', progress: 0, wrongMidi: midi };
    }
    if (e.mode === 'sequence') {
      const want = e.notes[this.progress]!;
      if (midi !== want) return { status: 'wrong', progress: this.progress, expectedNext: want, wrongMidi: midi };
      this.progress++;
      if (this.progress === e.notes.length) return this.pass();
      return { status: 'progress', progress: this.progress, expectedNext: e.notes[this.progress] };
    }
    if (!e.notes.includes(midi)) {
      this.collected = new Set();
      return { status: 'wrong', progress: 0, wrongMidi: midi };
    }
    this.collected.add(midi);
    if (e.notes.every((m) => this.collected.has(m))) return this.pass();
    return { status: 'progress', progress: this.collected.size };
  }

  private total() {
    return this.expect.mode === 'any' ? 1 : this.expect.notes.length;
  }

  private pass(): TryResult {
    this.passed = true;
    return { status: 'pass', progress: this.total() };
  }
}
