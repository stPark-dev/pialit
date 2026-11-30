/** 오선 위치·계이름 (퀴즈·레슨 공용). 위치 0 = 첫째 줄, 1 = 첫째 칸, … 8 = 다섯째 줄 */
export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
export type Step = (typeof LETTERS)[number];
export type Clef = 'treble' | 'bass';
export type NamingSystem = 'solfege' | 'letter' | 'german';

export interface NaturalNote {
  readonly step: Step;
  readonly octave: number;
}
export interface PitchedNote extends NaturalNote {
  readonly midi: number;
}

const STEP_SEMITONE: Readonly<Record<Step, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SOLFEGE: Readonly<Record<Step, string>> = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' };
/** 각 음자리표 첫째 줄의 음 (E4 / G2) */
const BOTTOM_LINE: Readonly<Record<Clef, NaturalNote>> = { treble: { step: 'E', octave: 4 }, bass: { step: 'G', octave: 2 } };
const CLEF_NAME: Readonly<Record<Clef, string>> = { treble: '높은음자리표', bass: '낮은음자리표' };
const ORDINAL = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째'];

const diatonic = (n: NaturalNote) => n.octave * 7 + LETTERS.indexOf(n.step);

export function midiOf(n: NaturalNote): number {
  return (n.octave + 1) * 12 + STEP_SEMITONE[n.step];
}

export function staffPosition(n: NaturalNote, clef: Clef): number {
  return diatonic(n) - diatonic(BOTTOM_LINE[clef]);
}

export function noteAtPosition(pos: number, clef: Clef): PitchedNote {
  const d = diatonic(BOTTOM_LINE[clef]) + pos;
  const note = { step: LETTERS[((d % 7) + 7) % 7]!, octave: Math.floor(d / 7) };
  return { ...note, midi: midiOf(note) };
}

/** 스크린리더용 위치 설명 — 정답 계이름은 말하지 않는다 (DESIGN.md §8) */
export function describeNote(n: NaturalNote, clef: Clef): string {
  const pos = staffPosition(n, clef);
  let where: string;
  if (pos >= 0 && pos <= 8) where = pos % 2 === 0 ? `${ORDINAL[pos / 2]} 줄` : `${ORDINAL[(pos - 1) / 2]} 칸`;
  else if (pos === -1) where = '첫째 줄 아래';
  else if (pos === 9) where = '다섯째 줄 위';
  else if (pos < 0) {
    const ledger = Math.floor(-pos / 2);
    where = -pos % 2 === 0 ? `아래 ${ORDINAL[ledger - 1]} 덧줄` : `아래 ${ORDINAL[ledger - 1]} 덧줄 아래`;
  } else {
    const ledger = Math.floor((pos - 8) / 2);
    where = pos % 2 === 0 ? `위 ${ORDINAL[ledger - 1]} 덧줄` : `위 ${ORDINAL[ledger - 1]} 덧줄 위`;
  }
  return `${CLEF_NAME[clef]}, ${where}`;
}

export function noteName(step: Step, system: NamingSystem): string {
  if (system === 'solfege') return SOLFEGE[step];
  if (system === 'german' && step === 'B') return 'H';
  return step;
}

/** [lo, hi] MIDI 범위의 흰 건반 음 */
export function naturalNotes(lo: number, hi: number): PitchedNote[] {
  const out: PitchedNote[] = [];
  for (let m = lo; m <= hi; m++) {
    const pc = ((m % 12) + 12) % 12;
    const step = (Object.keys(STEP_SEMITONE) as Step[]).find((s) => STEP_SEMITONE[s] === pc);
    if (step) out.push({ step, octave: Math.floor(m / 12) - 1, midi: m });
  }
  return out;
}
