import { describe, expect, it } from 'vitest';
import { emptyEdits, setFinger, clearFinger, clearHands, setHand, clearRange, withHandOverrides, lockedFingers, isUserEdits } from './edits';
import { buildSongFromNotation } from '../model/song';
import type { NotationScore } from '../model/notation';

const score: NotationScore = {
  measures: [{ index: 0, number: '1', startBeat: 0, lengthBeats: 4, timeSig: [4, 4], keyFifths: 0 }],
  notes: [60, 62, 64].map((m, i) => ({ id: `n${i}`, midi: m, spelling: { step: 'C', alter: 0, octave: 4 }, measureIndex: 0, staff: 1, voice: '1', onsetBeats: i, durationBeats: 1, chord: false })),
  tempos: [{ beat: 0, bpm: 120 }],
  staves: 2,
};

describe('사용자 수정 레이어 (LIB-06, FNG-05·07)', () => {
  it('번호 지정은 잠금, 해제, 불변', () => {
    const e0 = Object.freeze(emptyEdits('s', 'h', 1));
    const e1 = setFinger(e0, 'n1', 3, 2);
    expect(e0.fingering).toEqual({});
    expect(e1.fingering).toEqual({ n1: 3 });
    expect(e1.updatedAt).toBe(2);
    expect(lockedFingers(e1)).toEqual({ n1: 3 });
    expect(clearFinger(e1, 'n1', 3).fingering).toEqual({});
  });
  it('잘못된 번호는 거부', () => {
    expect(() => setFinger(emptyEdits('s', 'h', 1), 'n1', 6 as never, 1)).toThrow();
  });
  it('손 바꾸기와 곡 반영 (여러 음 한 번에)', () => {
    const song = buildSongFromNotation(score);
    const e = setHand(emptyEdits('s', 'h', 1), ['n0', 'n2'], 'L', 5);
    const s2 = withHandOverrides(song, e);
    expect(s2.notes.map((n) => n.hand)).toEqual(['L', 'R', 'L']);
    expect(song.notes.map((n) => n.hand)).toEqual(['R', 'R', 'R']);
    expect(s2.index.sounding(0.1)[0]!.hand).toBe('L');
  });
  it('구간 초기화: 지정한 음들의 번호·손 수정만 지움', () => {
    let e = setFinger(emptyEdits('s', 'h', 1), 'n0', 1, 1);
    e = setFinger(e, 'n2', 5, 1);
    e = setHand(e, ['n2'], 'L', 1);
    const c = clearRange(e, ['n2'], 9);
    expect(c.fingering).toEqual({ n0: 1 });
    expect(c.hand).toEqual({});
  });

  it('clearHands: 손 수정만 지우고 번호는 유지, 빈 목록은 그대로', () => {
    let e = setHand(setFinger(emptyEdits('s', 'h', 0), 'a', 2, 1), ['a', 'b'], 'L', 2);
    expect(clearHands(e, [], 3)).toBe(e);
    e = clearHands(e, ['a'], 3);
    expect(e.hand).toEqual({ b: 'L' });
    expect(e.fingering).toEqual({ a: 2 });
  });

  it('isUserEdits: 정상 기록만 통과 (번호 1~5, 손 L/R, 필수 필드)', () => {
    const ok = setHand(setFinger(emptyEdits('s', 'h', 0), 'a', 2, 1), ['b'], 'L', 2);
    expect(isUserEdits(ok)).toBe(true);
    expect(isUserEdits({ ...ok, fingering: { a: 9 } })).toBe(false);
    expect(isUserEdits({ ...ok, hand: { a: 'X' } })).toBe(false);
    expect(isUserEdits({ ...ok, songId: 1 })).toBe(false);
    expect(isUserEdits({ ...ok, fingering: [] })).toBe(false);
    expect(isUserEdits(null)).toBe(false);
  });
});
