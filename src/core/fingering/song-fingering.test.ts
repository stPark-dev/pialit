import { describe, expect, it } from 'vitest';
import { fingerSong } from './song-fingering';
import { DEFAULT_PARAMS } from './cost';
import type { SongNote } from '../model/song';

const n = (id: string, midi: number, beat: number, hand: 'L' | 'R', len = 1): SongNote => ({
  id, midi, beat, durationBeats: len, onSec: beat * 0.5, offSec: (beat + len) * 0.5 - 0.01, velocity: 0.7, hand,
});

describe('fingerSong (P1: 손별 단선율 부분만)', () => {
  it('오른손 C장조 상행 → 엔진 결과, 지원 안 되는 음 없음', () => {
    const notes = [60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => n(`r${i}`, m, i, 'R'));
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(notes.map((x) => f.fingers[x.id])).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
    expect(f.unsupported).toEqual([]);
  });
  it('화음은 오른손 최고음·왼손 최저음만 운지, 나머지는 미지원으로 표시 (임의 번호 금지)', () => {
    const notes = [n('a', 60, 0, 'R'), n('b', 64, 0, 'R'), n('c', 67, 0, 'R'), n('d', 48, 0, 'L'), n('e', 55, 0, 'L')];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.fingers.c).toBeDefined();
    expect(f.fingers.d).toBeDefined();
    expect(f.fingers.a).toBeUndefined();
    expect(f.fingers.b).toBeUndefined();
    expect(f.fingers.e).toBeUndefined();
    expect([...f.unsupported].sort()).toEqual(['a', 'b', 'e']);
  });
  it('왼손·오른손을 각각 계산', () => {
    const five = [0, 2, 4, 5, 7];
    const notes = five.flatMap((d, i) => [n(`l${i}`, 48 + d, i, 'L'), n(`r${i}`, 60 + d, i, 'R')]);
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(five.map((_, i) => f.fingers[`l${i}`])).toEqual([5, 4, 3, 2, 1]);
    expect(five.map((_, i) => f.fingers[`r${i}`])).toEqual([1, 2, 3, 4, 5]);
  });
  it('30ms 이내로 거의 동시에 시작한 음도 화음으로 취급', () => {
    const notes = [n('a', 60, 0, 'R'), { ...n('b', 64, 0, 'R'), onSec: 0.02 }];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(f.unsupported).toEqual(['a']);
  });
});
