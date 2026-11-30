/** 정답 판정과 T03 보기 생성 */
import type { QuizItem } from './items';
import { noteAtPosition, staffPosition, type PitchedNote, type Step } from './staff';

export type QuizResponse =
  | { readonly kind: 'step'; readonly step: Step }
  | { readonly kind: 'midi'; readonly midi: number }
  | { readonly kind: 'note'; readonly step: Step; readonly octave: number };

const EXPECTED: Readonly<Record<QuizItem['type'], QuizResponse['kind']>> = { T01: 'step', T02: 'midi', T03: 'note' };

export function checkAnswer(item: QuizItem, r: QuizResponse): boolean {
  if (EXPECTED[item.type] !== r.kind) throw new Error(`${item.type} 문제에는 ${EXPECTED[item.type]} 응답이 필요합니다`);
  if (r.kind === 'step') return r.step === item.note.step;
  if (r.kind === 'midi') return r.midi === item.note.midi;
  return r.step === item.note.step && r.octave === item.note.octave;
}

/** 정답 ±3칸 안에서 서로 다른 오답 3개 + 정답, 섞어서 반환 */
export function noteChoices(item: QuizItem, rng: () => number): PitchedNote[] {
  const pos = staffPosition(item.note, item.clef);
  const offsets = [-3, -2, -1, 1, 2, 3];
  for (let i = offsets.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [offsets[i], offsets[j]] = [offsets[j]!, offsets[i]!];
  }
  const choices = [item.note, ...offsets.slice(0, 3).map((o) => noteAtPosition(pos + o, item.clef))];
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [choices[i], choices[j]] = [choices[j]!, choices[i]!];
  }
  return choices;
}
