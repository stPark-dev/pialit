import { describe, expect, it } from 'vitest';
import { checkAnswer, noteChoices } from './answer';
import { buildPool } from './items';

const rng = (seed = 1) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pool = buildPool({ types: ['T01', 'T02', 'T03'], clefs: ['treble'], includeLedger: false });
const item = (type: string, name: string) => pool.find((i) => i.type === type && `${i.note.step}${i.note.octave}` === name)!;

describe('정답 판정', () => {
  it('T01: 계이름(음이름)만 맞으면 정답', () => {
    expect(checkAnswer(item('T01', 'G4'), { kind: 'step', step: 'G' })).toBe(true);
    expect(checkAnswer(item('T01', 'G4'), { kind: 'step', step: 'A' })).toBe(false);
  });
  it('T02: 옥타브까지 같은 건반이어야 정답', () => {
    expect(checkAnswer(item('T02', 'G4'), { kind: 'midi', midi: 67 })).toBe(true);
    expect(checkAnswer(item('T02', 'G4'), { kind: 'midi', midi: 79 })).toBe(false);
  });
  it('T03: 고른 음표가 같으면 정답', () => {
    expect(checkAnswer(item('T03', 'C5'), { kind: 'note', step: 'C', octave: 5 })).toBe(true);
    expect(checkAnswer(item('T03', 'C5'), { kind: 'note', step: 'C', octave: 4 })).toBe(false);
  });
  it('유형과 맞지 않는 응답은 오류', () => {
    expect(() => checkAnswer(item('T01', 'G4'), { kind: 'midi', midi: 67 })).toThrow();
  });
});

describe('T03 보기 (음표 고르기)', () => {
  it('정답 포함 4개, 중복 없음, 정답 근처(±3칸) 음, 시드마다 정답 위치가 달라짐', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const it = item('T03', 'B4');
      const c = noteChoices(it, rng(seed));
      expect(c).toHaveLength(4);
      expect(new Set(c.map((n) => `${n.step}${n.octave}`)).size).toBe(4);
      expect(c.some((n) => n.step === 'B' && n.octave === 4)).toBe(true);
      for (const n of c) expect(Math.abs(n.midi - 71)).toBeLessThanOrEqual(6); // 오선 ±3칸 = 반음 최대 6
      positions.add(c.findIndex((n) => n.step === 'B'));
    }
    expect(positions.size).toBeGreaterThan(2);
  });
});
