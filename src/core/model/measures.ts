/** 마디 격자: MIDI는 박자표로 만들고, 악보는 악보의 마디를 그대로 쓴다 */
export interface SongMeasure {
  readonly index: number;
  readonly number: string;
  readonly startBeat: number;
  readonly lengthBeats: number;
  readonly timeSig: readonly [number, number];
}

const valid = (s: { num: number; den: number }) => Number.isInteger(s.num) && s.num > 0 && Number.isInteger(s.den) && s.den > 0;

/** 박자표 변경은 그 박 이후 처음 시작하는 마디부터 적용 */
export function measuresFromTimeSignatures(sigs: readonly { beat: number; num: number; den: number }[], durationBeats: number): SongMeasure[] {
  const sorted = sigs.filter(valid).slice().sort((a, b) => a.beat - b.beat);
  const out: SongMeasure[] = [];
  let start = 0;
  do {
    const sig = [...sorted].reverse().find((s) => s.beat <= start + 1e-9) ?? { num: 4, den: 4 };
    const lengthBeats = (sig.num * 4) / sig.den;
    out.push({ index: out.length, number: String(out.length + 1), startBeat: start, lengthBeats, timeSig: [sig.num, sig.den] });
    start += lengthBeats;
  } while (start < durationBeats - 1e-9 && out.length < 100_000);
  return out;
}

export function measureAt(measures: readonly SongMeasure[], beat: number): number {
  let lo = 0;
  let hi = measures.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measures[mid]!.startBeat <= beat + 1e-9) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
