/** 대기 모드 (PRC-52): 다음에 칠 음(화음은 구성음 전체)이 모두 입력될 때까지 재생을 멈춘다 */
export interface WaitGroup {
  readonly beat: number;
  readonly pitches: ReadonlySet<number>;
}

const SAME_BEAT = 0.02;

export function waitGroups(notes: readonly { beat: number; midi: number }[]): WaitGroup[] {
  const sorted = [...notes].sort((a, b) => a.beat - b.beat);
  const out: { beat: number; pitches: Set<number> }[] = [];
  for (const n of sorted) {
    const last = out[out.length - 1];
    if (last && n.beat - last.beat <= SAME_BEAT) last.pitches.add(n.midi);
    else out.push({ beat: n.beat, pitches: new Set([n.midi]) });
  }
  return out;
}

export type WaitResult = { readonly status: 'progress' | 'advance' | 'idle' } | { readonly status: 'wrong'; readonly midi: number };

export class WaitController {
  private idx = 0;
  private pending = new Set<number>();

  private readonly groups: readonly WaitGroup[];

  /** range가 있으면(구간 반복) 그 안의 묶음만 기다린다 — 구간 끝 이후에는 멈추지 않고 처음으로 돌아가게 */
  constructor(groups: readonly WaitGroup[], range?: { readonly startBeat: number; readonly endBeat: number } | null) {
    this.groups = range ? groups.filter((g) => g.beat >= range.startBeat - 1e-6 && g.beat < range.endBeat - 1e-6) : groups;
    this.load();
  }

  get done(): boolean {
    return this.idx >= this.groups.length;
  }

  /** 지금 멈춰야 할 박 (없으면 null) */
  barrier(): number | null {
    return this.groups[this.idx]?.beat ?? null;
  }

  /** 지금 기다리는 음 (화면 강조용) */
  waitingFor(): ReadonlySet<number> {
    return this.pending;
  }

  press(midi: number): WaitResult {
    const g = this.groups[this.idx];
    if (!g) return { status: 'idle' };
    if (!g.pitches.has(midi)) return { status: 'wrong', midi };
    this.pending.delete(midi);
    if (this.pending.size > 0) return { status: 'progress' };
    this.idx++;
    this.load();
    return { status: 'advance' };
  }

  seek(beat: number): void {
    this.idx = this.groups.findIndex((g) => g.beat >= beat - 1e-6);
    if (this.idx < 0) this.idx = this.groups.length;
    this.load();
  }

  private load() {
    this.pending = new Set(this.groups[this.idx]?.pitches ?? []);
  }
}
