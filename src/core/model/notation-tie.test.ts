import { describe, expect, it } from 'vitest';
import { buildSongFromNotation } from './song';
import type { NotatedNote, NotationScore } from './notation';

const note = (id: string, midi: number, onset: number, dur: number, voice: string, tie?: NotatedNote['tie']): NotatedNote => ({
  id, midi, spelling: { step: 'C', alter: 0, octave: 5 }, measureIndex: Math.floor(onset / 4), staff: 1, voice, onsetBeats: onset, durationBeats: dur, chord: false, ...(tie ? { tie } : {}),
});
const score = (notes: NotatedNote[]): NotationScore => ({ measures: [], notes, tempos: [{ beat: 0, bpm: 120 }], staves: 1 });

describe('리뷰 높음-5: 붙임줄 합치기', () => {
  it('같은 보표·같은 음이라도 성부가 다르면 따로 합침', () => {
    const s = buildSongFromNotation(score([
      note('v1a', 72, 0, 4, '1', 'start'), note('v2a', 72, 2, 2, '2', 'start'),
      note('v1b', 72, 4, 4, '1', 'stop'), note('v2b', 72, 4, 4, '2', 'stop'),
    ]));
    expect(s.notes.map((n) => [n.id, n.beat, n.durationBeats])).toEqual([['v1a', 0, 8], ['v2a', 2, 6]]);
  });
  it('시작이 이어지지 않는 tie stop은 합치지 않고 새 음', () => {
    const s = buildSongFromNotation(score([note('a', 72, 0, 4, '1', 'start'), note('x', 74, 4, 4, '1'), note('b', 72, 12, 4, '1', 'stop')]));
    expect(s.notes.map((n) => [n.id, n.durationBeats])).toEqual([['a', 4], ['x', 4], ['b', 4]]);
  });
});
