/**
 * 퀴즈 아이템 (QZ-01): 키 = (유형, 음자리표, 음).
 * T01 오선 음표 → 계이름 / T02 오선 음표 → 건반 누르기 / T03 건반 위치 → 음표 고르기.
 * T04(음자리표 읽기)는 별도 유형이 아니라 음자리표 선택(높은음/낮은음)으로 구현한다.
 */
import { noteAtPosition, type Clef, type NaturalNote, type PitchedNote } from './staff';

export type QuizType = 'T01' | 'T02' | 'T03';

export interface QuizItem {
  readonly key: string;
  readonly type: QuizType;
  readonly clef: Clef;
  readonly note: PitchedNote;
}

export interface QuizSettings {
  readonly types: readonly QuizType[];
  readonly clefs: readonly Clef[];
  /** 위아래 덧줄 2개까지 포함 */
  readonly includeLedger: boolean;
}

export const itemKey = (type: QuizType, clef: Clef, n: NaturalNote) => `${type}:${clef}:${n.step}${n.octave}`;

export function buildPool(s: QuizSettings): QuizItem[] {
  if (s.types.length === 0 || s.clefs.length === 0) throw new Error('퀴즈 유형과 음자리표를 하나 이상 고르세요');
  const [lo, hi] = s.includeLedger ? [-4, 12] : [0, 8];
  const out: QuizItem[] = [];
  for (const type of s.types) {
    for (const clef of s.clefs) {
      for (let pos = lo; pos <= hi; pos++) {
        const note = noteAtPosition(pos, clef);
        out.push({ key: itemKey(type, clef, note), type, clef, note });
      }
    }
  }
  return out;
}

/** 퀴즈·레슨 건반 범위: 출제 음역(덧줄 포함 여부) ± 2반음 — 문제 음과 무관하게 고정 */
export function quizKeyboardRange(clef: Clef, includeLedger: boolean): [number, number] {
  const pool = buildPool({ types: ['T01'], clefs: [clef], includeLedger });
  return [pool[0]!.note.midi - 2, pool.at(-1)!.note.midi + 2];
}
