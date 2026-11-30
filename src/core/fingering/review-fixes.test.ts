import { describe, expect, it } from 'vitest';
import { recommendFingering } from './engine';
import { DEFAULT_PARAMS as P, INFEASIBLE, pairCost } from './cost';
import type { Finger, FingeringNote, FingeringParams, Hand } from './types';

const seq = (midis: number[], ioi = 0.3): FingeringNote[] =>
  midis.map((midi, i) => ({ id: `n${i}`, midi, onSec: i * ioi, offSec: i * ioi + ioi * 0.95 }));
const run = (hand: Hand, notes: FingeringNote[], params: FingeringParams = P, constraints: Record<string, Finger> = {}) =>
  recommendFingering({ hand, notes, constraints, params });
const fingers = (hand: Hand, notes: FingeringNote[], params: FingeringParams = P) => {
  const r = run(hand, notes, params);
  return notes.map((n) => r.fingers[n.id]);
};

describe('리뷰 High-2: 손 크기 배율이 인접 손가락 반음을 막지 않음', () => {
  for (const handScale of [0.85, 1.15]) {
    const params = { ...P, handScale };
    it(`handScale ${handScale}: E→F 2→3 가능`, () => {
      const a = { id: 'a', midi: 64, onSec: 0, offSec: 0.29 };
      const b = { id: 'b', midi: 65, onSec: 0.3, offSec: 0.59 };
      expect(pairCost(a, 2, b, 3, params)).toBeLessThan(INFEASIBLE);
      expect(pairCost(a, 3, b, 4, params)).toBeLessThan(INFEASIBLE);
    });
    it(`handScale ${handScale}: 스케일 골든 케이스 동일`, () => {
      expect(fingers('R', seq([60, 62, 64, 65, 67]), params)).toEqual([1, 2, 3, 4, 5]);
      expect(fingers('R', seq([60, 62, 64, 65, 67, 69, 71, 72]), params)).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
      expect(fingers('R', seq([72, 71, 69, 67, 65, 64, 62, 60]), params)).toEqual([5, 4, 3, 2, 1, 3, 2, 1]);
      expect(fingers('L', seq([48, 50, 52, 53, 55, 57, 59, 60]), params)).toEqual([5, 4, 3, 2, 1, 3, 2, 1]);
    });
    it(`handScale ${handScale}: 반음계 상행에 불가능 전이 없음`, () => {
      expect(run('R', seq([60, 61, 62, 63, 64, 65, 66, 67]), params).infeasible).toEqual([]);
    });
  }
});

describe('리뷰 Med-1: 빠른 도약', () => {
  it('왼손 스트라이드 C2/C4 8분음표(0.25초): 한 손가락 반복이 아니라 손가락을 바꾸고, 검토 필요 표시', () => {
    const notes = seq([36, 60, 36, 60, 36, 60], 0.25);
    const r = run('L', notes);
    const f = notes.map((n) => r.fingers[n.id]);
    for (let i = 1; i < f.length; i++) expect(f[i]).not.toBe(f[i - 1]);
    expect(r.infeasible).toEqual([]);
    expect(r.needsReview.length).toBeGreaterThan(0);
  });
  it('같은 손가락 도약도 시간이 짧으면 비용이 커짐', () => {
    const a = { id: 'a', midi: 60, onSec: 0, offSec: 0.2 };
    const fast = pairCost(a, 1, { id: 'b', midi: 84, onSec: 0.25, offSec: 0.45 }, 1, P);
    const slow = pairCost({ ...a, offSec: 0.95 }, 1, { id: 'b', midi: 84, onSec: 1.0, offSec: 1.2 }, 1, P);
    expect(fast).toBeGreaterThan(slow);
  });
  it('느린 도약은 검토 필요 아님', () => {
    expect(run('R', seq([60, 76], 1.2)).needsReview).toEqual([]);
  });
});

describe('리뷰 Low-1: R13 엄지 외 손가락 교차는 쉼이 있어도 불가능', () => {
  it('G4(3) → 쉼 → F4(4)', () => {
    const a = { id: 'a', midi: 67, onSec: 0, offSec: 0.1 };
    const b = { id: 'b', midi: 65, onSec: 0.4, offSec: 0.6 };
    expect(pairCost(a, 3, b, 4, P)).toBe(INFEASIBLE);
  });
  it('엄지 교차 한계 초과는 쉼 뒤에만, 손 이동 비용은 쉼 감면 없음', () => {
    const a = { id: 'a', midi: 60, onSec: 0, offSec: 0.1 };
    const b = { id: 'b', midi: 69, onSec: 0.4, offSec: 0.6 }; // 3이 C, 1이 A로 9반음 위 교차
    const c = pairCost(a, 3, b, 1, P);
    expect(c).toBeLessThan(INFEASIBLE);
    expect(c).toBeGreaterThanOrEqual(P.weights.reposition);
  });
});

describe('리뷰 Low-7: 입력 검증', () => {
  it('중복 id 거부', () => {
    const notes = [...seq([60]), { ...seq([62])[0]!, onSec: 0.3, offSec: 0.5 }];
    expect(() => run('R', notes)).toThrow();
  });
  it('없는 음의 잠금 거부', () => {
    expect(() => run('R', seq([60]), P, { zz: 1 })).toThrow();
  });
  it('끝이 시작보다 앞선 음 거부', () => {
    expect(() => run('R', [{ id: 'a', midi: 60, onSec: 1, offSec: 0.5 }])).toThrow();
  });
});
