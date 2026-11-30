/** 숙련도 집계 (QZ-14, DATA-02·03): 음자리표별로 음마다 유형을 합친다 */
import { median } from './grading';
import type { ItemState } from './scheduler';
import type { QuizItem } from './items';
import type { Clef } from './staff';
import { LETTERS, midiOf, type Step } from './staff';

export interface NoteMastery {
  readonly attempts: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly medianMs: number;
  readonly mastery: number;
}

const parseKey = (key: string) => {
  const m = /^(T\d+):(treble|bass):([A-G])(-?\d+)$/.exec(key);
  if (!m || !LETTERS.includes(m[3] as Step)) return null;
  return { clef: m[2] as Clef, midi: midiOf({ step: m[3] as Step, octave: Number(m[4]) }) };
};

export function masteryByNote(states: Readonly<Record<string, ItemState>>, clef: Clef): Map<number, NoteMastery> {
  const groups = new Map<number, ItemState[]>();
  for (const s of Object.values(states)) {
    const k = parseKey(s.key);
    if (!k || k.clef !== clef || s.attempts === 0) continue;
    groups.set(k.midi, [...(groups.get(k.midi) ?? []), s]);
  }
  const out = new Map<number, NoteMastery>();
  for (const [midi, list] of groups) {
    const attempts = list.reduce((a, s) => a + s.attempts, 0);
    const correct = list.reduce((a, s) => a + s.correct, 0);
    out.set(midi, {
      attempts,
      correct,
      accuracy: correct / attempts,
      medianMs: median(list.flatMap((s) => s.responseTimes)),
      mastery: list.reduce((a, s) => a + s.mastery, 0) / list.length,
    });
  }
  return out;
}

export function countDue(states: Readonly<Record<string, ItemState>>, pool: readonly QuizItem[], now: number): number {
  return pool.filter((i) => {
    const s = states[i.key];
    return s && s.attempts > 0 && s.due <= now;
  }).length;
}
