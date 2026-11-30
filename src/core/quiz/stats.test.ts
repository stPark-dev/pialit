import { describe, expect, it } from 'vitest';
import { masteryByNote, countDue } from './stats';
import { initialState } from './scheduler';
import { buildPool } from './items';

describe('숙련도 통계 (QZ-14, DATA-02, 03)', () => {
  const states = {
    'T01:treble:E4': { ...initialState('T01:treble:E4'), attempts: 4, correct: 3, wrong: 1, responseTimes: [1000, 2000, 3000], mastery: 0.5, box: 3, due: 50 },
    'T02:treble:E4': { ...initialState('T02:treble:E4'), attempts: 2, correct: 2, wrong: 0, responseTimes: [500], mastery: 0.3, box: 2, due: 500 },
    'T01:bass:G2': { ...initialState('T01:bass:G2'), attempts: 1, correct: 0, wrong: 1, responseTimes: [4000], mastery: 1 / 6, box: 1, due: 0 },
  };
  it('음자리표별로 음(MIDI)마다 유형을 합쳐 정확도·시도·응답 시간 중앙값·숙련도', () => {
    const m = masteryByNote(states, 'treble');
    expect(m.get(64)).toEqual({ attempts: 6, correct: 5, accuracy: 5 / 6, medianMs: 1500, mastery: 0.4 });
    expect(m.has(43)).toBe(false);
    expect(masteryByNote(states, 'bass').get(43)!.accuracy).toBe(0);
  });
  it('복습 기한이 지난 아이템 수 (현재 출제 범위 안에서만)', () => {
    const pool = buildPool({ types: ['T01', 'T02'], clefs: ['treble'], includeLedger: false });
    expect(countDue(states, pool, 100)).toBe(1);
    expect(countDue(states, pool, 1000)).toBe(2);
  });
});
