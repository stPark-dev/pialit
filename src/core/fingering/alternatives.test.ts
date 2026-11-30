import { describe, expect, it } from 'vitest';
import { recommendFingering } from './engine';
import { DEFAULT_PARAMS } from './cost';
import { fingerSong } from './song-fingering';
import type { FingeringNote } from './types';
import type { SongNote } from '../model/song';

const seq = (midis: number[], ioi = 0.3): FingeringNote[] => midis.map((midi, i) => ({ id: `n${i}`, midi, onSec: i * ioi, offSec: i * ioi + ioi * 0.95 }));

describe('대안 운지와 신뢰도 (FNG-09, QZ-04, DESIGN §3.5)', () => {
  it('음마다 다른 선택지(최대 2개)와 비용 차이·이유, 신뢰도 0~1', () => {
    const res = recommendFingering({ hand: 'R', notes: seq([60, 62, 64, 65, 67]), constraints: {}, params: DEFAULT_PARAMS });
    for (const id of ['n0', 'n2', 'n4']) {
      const alts = res.alternatives[id]!;
      expect(alts.length).toBeGreaterThan(0);
      expect(alts.length).toBeLessThanOrEqual(2);
      expect(alts.every((a) => a.finger !== res.fingers[id] && a.deltaCost >= 0 && a.reasons.length > 0)).toBe(true);
      expect(res.confidence[id]).toBeGreaterThan(0);
      expect(res.confidence[id]).toBeLessThanOrEqual(1);
    }
  });
  it('검은 건반 엄지 대안에는 이유 "엄지가 검은 건반"', () => {
    const res = recommendFingering({ hand: 'R', notes: seq([62, 64, 66, 67, 69]), constraints: {}, params: DEFAULT_PARAMS });
    const alt1 = res.alternatives.n2!.find((a) => a.finger === 1);
    if (alt1) expect(alt1.reasons.join()).toMatch(/엄지가 검은 건반/);
    const all = Object.values(res.alternatives).flat().map((a) => a.reasons.join()).join();
    expect(all).toMatch(/검은 건반|교차|벌림|약한|같은 손가락/);
  });
  it('고정한 음에는 대안 없음, 신뢰도 1', () => {
    const res = recommendFingering({ hand: 'R', notes: seq([60, 62, 64]), constraints: { n1: 2 }, params: DEFAULT_PARAMS });
    expect(res.alternatives.n1).toEqual([]);
    expect(res.confidence.n1).toBe(1);
  });
});

const sn = (id: string, midi: number, beat: number, hand: 'L' | 'R' = 'R'): SongNote => ({ id, midi, beat, durationBeats: 1, onSec: beat * 0.3, offSec: beat * 0.3 + 0.28, velocity: 0.7, hand });

describe('fingerSong: 사용자 고정 번호 (FNG-05, 07)', () => {
  const notes = [60, 62, 64, 65, 67].map((m, i) => sn(`r${i}`, m, i));
  it('사용자 고정이 악보 원래 번호보다 우선하고, 주변은 다시 계산', () => {
    const f = fingerSong(notes, DEFAULT_PARAMS, { r2: 3 }, { r2: 4 });
    expect(f.fingers.r2).toBe(4);
    expect(f.fromUser).toEqual(['r2']);
    expect(f.fromScore).not.toContain('r2');
  });
  it('사용자 고정 음은 검토 필요 표시를 하지 않음', () => {
    const f = fingerSong([sn('held', 60, 0), { ...sn('m', 64, 1), onSec: 0.15 }], DEFAULT_PARAMS, {}, { m: 1 });
    expect(f.needsReview).not.toContain('m');
  });
  it('화음 안쪽 음(엔진 미지원)에도 사용자 번호를 표시', () => {
    const chord = [sn('a', 60, 0), sn('b', 64, 0), sn('c', 67, 0)];
    const f = fingerSong(chord, DEFAULT_PARAMS, {}, { b: 3 });
    expect(f.fingers.b).toBe(3);
    expect(f.unsupported).not.toContain('b');
  });
  it('결과에 신뢰도·대안 포함', () => {
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(Object.keys(f.alternatives).length).toBe(5);
    expect(Object.keys(f.confidence).length).toBe(5);
  });
});
