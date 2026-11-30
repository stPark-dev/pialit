import { describe, expect, it } from 'vitest';
import { fingerSong, fingerDisplay } from './song-fingering';
import { DEFAULT_PARAMS } from './cost';
import type { SongNote } from '../model/song';

const n = (id: string, midi: number, onSec: number, offSec: number, hand: 'L' | 'R'): SongNote => ({
  id, midi, onSec, offSec, beat: onSec * 2, durationBeats: (offSec - onSec) * 2, velocity: 0.7, hand,
});

describe('리뷰 HIGH-1: 지속음 위의 움직이는 성부', () => {
  it('왼손 C3 지속 + 위 성부 이동: 선율선은 최저음(C3), 위 성부는 미지원, 그동안 C3는 검토 필요', () => {
    const notes = [n('bass', 48, 0, 3, 'L'), ...[55, 53, 52, 50, 52, 53].map((m, i) => n(`u${i}`, m, i * 0.4 + 0.2, i * 0.4 + 0.55, 'L'))];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.fingers.bass).toBeDefined();
    for (let i = 0; i < 6; i++) expect(f.fingers[`u${i}`]).toBeUndefined();
    expect(f.unsupported).toHaveLength(6);
    expect(f.needsReview).toContain('bass');
  });
  it('오른손 C4 지속 + 위 선율: 선율은 운지, 지속음은 미지원, 겹치는 선율 음은 검토 필요', () => {
    const notes = [n('held', 60, 0, 2, 'R'), ...[64, 65, 67].map((m, i) => n(`m${i}`, m, 0.5 + i * 0.5, 0.95 + i * 0.5, 'R'))];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.fingers.held).toBeUndefined();
    expect(f.unsupported).toContain('held');
    for (let i = 0; i < 3; i++) {
      expect(f.fingers[`m${i}`]).toBeDefined();
      expect(f.needsReview).toContain(`m${i}`);
    }
  });
  it('연주 MIDI의 짧은 레가토 겹침(≤80ms)은 다성부로 보지 않음', () => {
    const notes = [60, 62, 64, 65].map((m, i) => n(`r${i}`, m, i * 0.3, i * 0.3 + 0.36, 'R'));
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.unsupported).toEqual([]);
    expect(f.needsReview).toEqual([]);
    expect(notes.map((x) => f.fingers[x.id])).toEqual([1, 2, 3, 4]);
  });
  it('화음 최고음도 같은 손 미지원 음과 동시에 울리므로 검토 필요', () => {
    const notes = [n('a', 60, 0, 1, 'R'), n('b', 64, 0, 1, 'R'), n('c', 67, 0, 1, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.needsReview).toEqual(['c']);
  });
});

describe('리뷰 HIGH-2: 표시용 운지 정보', () => {
  const fing = { fingers: { a: 1, b: 2, c: 3 } as const, unsupported: ['d'], needsReview: ['b'], infeasible: ['c'], fromScore: [], fromUser: [], confidence: {}, alternatives: {} };
  it('확정 추천 / 검토 필요 / 불가능 / 미지원 구분', () => {
    expect(fingerDisplay(fing, 'a')).toEqual({ finger: 1, review: false });
    expect(fingerDisplay(fing, 'b')).toEqual({ finger: 2, review: true });
    expect(fingerDisplay(fing, 'c')).toEqual({ finger: 3, review: true });
    expect(fingerDisplay(fing, 'd')).toBeNull();
    expect(fingerDisplay(null, 'a')).toBeNull();
  });
});

describe('원본 운지 보존 (FNG-06)', () => {
  it('선율선 음의 원본 번호는 고정 제약으로 유지되고 주변이 재계산됨', () => {
    const notes = [60, 62, 64, 65, 67].map((m, i) => n(`r${i}`, m, i * 0.3, i * 0.3 + 0.28, 'R'));
    const f = fingerSong(notes, DEFAULT_PARAMS, { r2: 4 });
    expect(f.fingers.r2).toBe(4);
    expect(f.fromScore).toEqual(['r2']);
    expect(Object.keys(f.fingers)).toHaveLength(5);
  });
  it('화음 안쪽 음이라도 악보에 번호가 있으면 그 번호를 표시 (미지원 아님)', () => {
    const notes = [n('a', 60, 0, 1, 'R'), n('b', 64, 0, 1, 'R'), n('c', 67, 0, 1, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS, { a: 1 });
    expect(f.fingers.a).toBe(1);
    expect(f.unsupported).toEqual(['b']);
    expect(f.fromScore).toContain('a');
  });
});

describe('리뷰 낮음-1: 악보 원래 번호에는 "?"를 붙이지 않음', () => {
  it('지속음과 겹쳐도 원본 번호는 검토 필요가 아님', () => {
    const notes = [n('held', 60, 0, 2, 'R'), n('m0', 64, 0.5, 0.95, 'R'), n('m1', 65, 1.0, 1.45, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS, { m0: 2 });
    expect(f.needsReview).not.toContain('m0');
    expect(f.needsReview).toContain('m1');
  });
});
