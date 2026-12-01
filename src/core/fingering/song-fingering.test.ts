import { describe, expect, it } from 'vitest';
import { fingerSong } from './song-fingering';
import { DEFAULT_PARAMS } from './cost';
import type { SongNote } from '../model/song';

const n = (id: string, midi: number, beat: number, hand: 'L' | 'R', len = 1): SongNote => ({
  id, midi, beat, durationBeats: len, onSec: beat * 0.5, offSec: (beat + len) * 0.5 - 0.01, velocity: 0.7, hand,
});

describe('fingerSong (단선율 구간 + 화음·다성부 구간)', () => {
  it('오른손 C장조 상행 → 엔진 결과, 지원 안 되는 음 없음', () => {
    const notes = [60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => n(`r${i}`, m, i, 'R'));
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect(notes.map((x) => f.fingers[x.id])).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
    expect(f.unsupported).toEqual([]);
  });
  it('화음도 모든 음에 번호 (P3 화음 엔진): 오른손 1-3-5, 왼손 5도 화음', () => {
    const notes = [n('a', 60, 0, 'R'), n('b', 64, 0, 'R'), n('c', 67, 0, 'R'), n('d', 48, 0, 'L'), n('e', 55, 0, 'L')];
    const f = fingerSong(notes, DEFAULT_PARAMS);
    expect([f.fingers.a, f.fingers.b, f.fingers.c]).toEqual([1, 3, 5]);
    expect(f.fingers.d).toBeGreaterThan(f.fingers.e!);
    expect(f.unsupported).toEqual([]);
  });
  it('선율 중간에 화음이 있어도 선율 부분은 단선율 엔진 결과 그대로, 화음과 이어짐', () => {
    const scale = [60, 62, 64, 65, 67, 69, 71, 72].map((m, i) => n(`r${i}`, m, i, 'R'));
    const chord = [n('x', 67, 8, 'R'), n('y', 72, 8, 'R'), n('z', 76, 8, 'R')];
    const f = fingerSong([...scale, ...chord], DEFAULT_PARAMS);
    expect(scale.map((x) => f.fingers[x.id])).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
    expect([f.fingers.x, f.fingers.y, f.fingers.z]).toEqual([1, 3, 5]);
    expect(f.confidence.r0).toBeDefined();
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
    expect(f.unsupported).toEqual([]);
    expect(f.fingers.a).toBeLessThan(f.fingers.b!);
  });
});
