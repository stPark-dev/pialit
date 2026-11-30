import { describe, expect, it } from 'vitest';
import { measuresFromTimeSignatures, measureAt } from './measures';

describe('마디 격자 (PRC-14, PRC-34)', () => {
  it('박자표가 없으면 4/4, 곡 끝까지 마디 생성', () => {
    const m = measuresFromTimeSignatures([], 10);
    expect(m.map((x) => [x.index, x.startBeat, x.lengthBeats])).toEqual([[0, 0, 4], [1, 4, 4], [2, 8, 4]]);
    expect(m[0]!.number).toBe('1');
  });
  it('3/4, 6/8, 중간 박자 변경', () => {
    expect(measuresFromTimeSignatures([{ beat: 0, num: 3, den: 4 }], 6).map((x) => x.lengthBeats)).toEqual([3, 3]);
    expect(measuresFromTimeSignatures([{ beat: 0, num: 6, den: 8 }], 3).map((x) => x.lengthBeats)).toEqual([3]);
    const m = measuresFromTimeSignatures([{ beat: 0, num: 4, den: 4 }, { beat: 8, num: 3, den: 4 }], 14);
    expect(m.map((x) => x.startBeat)).toEqual([0, 4, 8, 11]);
    expect(m.map((x) => x.timeSig)).toEqual([[4, 4], [4, 4], [3, 4], [3, 4]]);
  });
  it('마디 중간에 오는 박자 변경은 다음 마디 시작으로 미룸', () => {
    const m = measuresFromTimeSignatures([{ beat: 0, num: 4, den: 4 }, { beat: 6, num: 3, den: 4 }], 12);
    expect(m.map((x) => x.startBeat)).toEqual([0, 4, 8, 11]);
  });
  it('measureAt: 박 위치가 속한 마디 (범위 밖은 양 끝)', () => {
    const m = measuresFromTimeSignatures([], 12);
    expect([measureAt(m, 0), measureAt(m, 3.99), measureAt(m, 4), measureAt(m, 99), measureAt(m, -1)]).toEqual([0, 0, 1, 2, 0]);
  });
  it('잘못된 박자표는 무시', () => {
    expect(measuresFromTimeSignatures([{ beat: 0, num: 0, den: 4 }], 4).map((x) => x.lengthBeats)).toEqual([4]);
  });
});
