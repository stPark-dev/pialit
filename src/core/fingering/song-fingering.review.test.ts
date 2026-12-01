import { describe, expect, it } from 'vitest';
import { fingerSong, fingerDisplay } from './song-fingering';
import { DEFAULT_PARAMS } from './cost';
import type { SongNote } from '../model/song';

const n = (id: string, midi: number, onSec: number, offSec: number, hand: 'L' | 'R'): SongNote => ({
  id, midi, onSec, offSec, beat: onSec * 2, durationBeats: (offSec - onSec) * 2, velocity: 0.7, hand,
});

describe('리뷰 HIGH-1: 지속음 위의 움직이는 성부', () => {
  it('왼손 C3 지속 + 위 성부 이동 (P3 화음 엔진): 모두 번호, 위 성부는 베이스보다 작은 번호, 검토 필요 없음', () => {
    const notes = [n('bass', 48, 0, 3, 'L'), ...[55, 53, 52, 50, 52, 53].map((m, i) => n(`u${i}`, m, i * 0.4 + 0.2, i * 0.4 + 0.55, 'L'))];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    for (let i = 0; i < 6; i++) expect(f.fingers[`u${i}`]).toBeLessThan(f.fingers.bass!);
    expect(f.unsupported).toEqual([]);
    expect(f.needsReview).toEqual([]);
  });
  it('오른손 C4 지속 + 위 선율: 지속음도 번호, 선율은 그보다 큰 번호', () => {
    const notes = [n('held', 60, 0, 2, 'R'), ...[64, 65, 67].map((m, i) => n(`m${i}`, m, 0.5 + i * 0.5, 0.95 + i * 0.5, 'R'))];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    for (let i = 0; i < 3; i++) expect(f.fingers[`m${i}`]).toBeGreaterThan(f.fingers.held!);
    expect(f.unsupported).toEqual([]);
  });
  it('연주 MIDI의 짧은 레가토 겹침(≤80ms)은 다성부로 보지 않음', () => {
    const notes = [60, 62, 64, 65].map((m, i) => n(`r${i}`, m, i * 0.3, i * 0.3 + 0.36, 'R'));
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.unsupported).toEqual([]);
    expect(f.needsReview).toEqual([]);
    expect(notes.map((x) => f.fingers[x.id])).toEqual([1, 2, 3, 4]);
  });
  it('한 손 6음 화음은 번호 없음(미지원), 손 폭을 넘는 화음은 불가능 표시', () => {
    const six = [60, 62, 64, 65, 67, 69].map((m, i) => n(`k${i}`, m, 0, 1, 'R'));
    expect(fingerSong(six, DEFAULT_PARAMS).unsupported).toHaveLength(6);
    const wide = fingerSong([n('a', 60, 0, 1, 'R'), n('b', 77, 0, 1, 'R')], DEFAULT_PARAMS);
    expect([...wide.infeasible].sort()).toEqual(['a', 'b']);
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
  it('화음 안쪽 음의 원본 번호도 제약으로 지켜지고 나머지 음이 맞춰짐', () => {
    const notes = [n('a', 60, 0, 1, 'R'), n('b', 64, 0, 1, 'R'), n('c', 67, 0, 1, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS, { b: 2 });
    expect(f.fingers.b).toBe(2);
    expect(f.fingers.a).toBe(1);
    expect(f.fingers.c).toBeGreaterThan(2);
    expect(f.unsupported).toEqual([]);
    expect(f.fromScore).toEqual(['b']);
  });
});

describe('리뷰 낮음-1: 악보 원래 번호에는 "?"를 붙이지 않음', () => {
  it('지속음과 겹쳐도 원본 번호는 검토 필요가 아님, 지속음과 손가락이 겹치지 않음', () => {
    const notes = [n('held', 60, 0, 2, 'R'), n('m0', 64, 0.5, 0.95, 'R'), n('m1', 65, 1.0, 1.45, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS, { m0: 2 });
    expect(f.needsReview).not.toContain('m0');
    expect(f.fingers.held).toBe(1);
    expect(f.fingers.m1).toBeGreaterThan(1);
  });
});

describe('리뷰 지적 (구간 이음)', () => {
  it('M3: 화음 다음 선율의 악보 번호(4)가 있으면 화음 끝 손가락을 그에 맞춰 골라 가짜 불가능이 없음', () => {
    const notes = [n('c0', 72, 0, 0.4, 'R'), n('c1', 76, 0, 0.4, 'R'), n('m0', 74, 0.5, 0.9, 'R'), n('m1', 72, 1.0, 1.4, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS, { m0: 4 });
    expect(f.infeasible).toEqual([]);
    expect(f.fingers.m0).toBe(4);
    expect(f.fingers.c1).toBe(5);
  });
  it('L7: 앞 구간 끝 음이 다음 화음과 30ms 안이어도 이어 붙인 음이 화음에 섞이지 않음', () => {
    const notes = [n('A', 60, 0, 1.0, 'R'), n('B', 64, 0.5, 0.96, 'R'), n('C', 67, 0.95, 0.96, 'R'), n('D', 62, 0.97, 1.3, 'R'), n('E', 69, 0.97, 1.3, 'R')];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(Object.keys(f.fingers).sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(f.infeasible).toEqual([]);
  });
});
