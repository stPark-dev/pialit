import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS as P, INFEASIBLE, nodeCost, pairCost, tripleCost } from './cost';
import { isBlack, mirrorForLeftHand } from './keyboard';
import type { FingeringParams } from './types';

const note = (midi: number, on = 0, dur = 0.29) => ({ id: `m${midi}@${on}`, midi, onSec: on, offSec: on + dur });
const a = (midi: number) => note(midi, 0);
const b = (midi: number, ioi = 0.3) => note(midi, ioi);
const withW = (patch: Partial<FingeringParams['weights']>, extra: Partial<FingeringParams> = {}): FingeringParams => ({
  ...P,
  ...extra,
  weights: { ...P.weights, ...patch },
});

describe('keyboard', () => {
  it('검은 건반 판정', () => {
    expect([61, 63, 66, 68, 70].every(isBlack)).toBe(true);
    expect([60, 62, 64, 65, 67, 69, 71].some(isBlack)).toBe(false);
  });
  it('왼손 거울 변환은 건반 색을 보존', () => {
    for (let m = 21; m <= 108; m++) expect(isBlack(mirrorForLeftHand(m))).toBe(isBlack(m));
  });
});

describe('노드 규칙', () => {
  it('R6 약한 손가락(4,5)에 비용, 1~3에는 없음', () => {
    expect(nodeCost(a(60), 4, P)).toBe(P.weights.weakFinger);
    expect(nodeCost(a(60), 5, P)).toBe(P.weights.weakFinger);
    expect(nodeCost(a(60), 2, P)).toBe(0);
  });
  it('R10 엄지가 검은 건반이면 비용, 흰 건반이면 없음', () => {
    expect(nodeCost(a(61), 1, P)).toBe(P.weights.thumbOnBlack);
    expect(nodeCost(a(60), 1, P)).toBe(0);
  });
});

describe('쌍 규칙', () => {
  it('편안한 범위의 인접 손가락 진행은 비용 0', () => {
    expect(pairCost(a(60), 1, b(62), 2, P)).toBe(0);
  });
  it('R1 Stretch: 2-3이 4반음(MaxComf 3 초과)이면 비용', () => {
    expect(pairCost(a(60), 2, b(64), 3, P)).toBeGreaterThan(0);
  });
  it('R3 Large-Span: 1-2 6반음(MaxRel 5 초과)은 엄지 쌍이라 2배', () => {
    expect(pairCost(a(60), 1, b(66), 2, withW({ thumbOnBlack: 0 }))).toBe(2 * 1);
  });
  it('R2 Small-Span: 1-3 2반음(MinRel 3 미만)은 엄지 쌍이라 2배, 교차에는 미적용', () => {
    expect(pairCost(a(60), 1, b(62), 3, P)).toBe(2);
    // 3→1 아래로 1반음 교차(d=-1): Small-Span 없이 엄지 넘기기만
    expect(pairCost(a(64), 3, b(65), 1, P)).toBe(P.weights.thumbPassing);
  });
  it('R8 3 다음 4, R9 3(흰)→4(검)', () => {
    expect(pairCost(a(64), 3, b(65), 4, withW({ weakFinger: 0 }))).toBe(P.weights.threeToFour);
    expect(pairCost(a(65), 3, b(66), 4, P)).toBe(P.weights.threeToFour + P.weights.fourOnBlack);
    expect(pairCost(a(65), 4, b(64), 3, P)).toBe(0);
  });
  it('R10 가산: 흰 건반(비엄지) → 검은 건반(엄지)', () => {
    // E(2) → F#(1): 엄지 위 교차 + 검은 건반 엄지
    const c = pairCost(a(64), 2, b(66), 1, P);
    expect(c).toBeGreaterThanOrEqual(2 * P.weights.thumbOnBlack + P.weights.thumbPassing);
  });
  it('R11 5가 검은 건반, 앞이 흰 건반', () => {
    expect(pairCost(a(67), 4, b(68), 5, P)).toBe(2 * P.weights.fiveOnBlack);
    expect(pairCost(a(68), 5, b(67), 4, P)).toBe(2 * P.weights.fiveOnBlack);
  });
  it('R12 엄지 넘기기: 검은 건반 엄지가 위에 있으면 추가 비용', () => {
    const plain = pairCost(a(64), 3, b(65), 1, P);
    const black = pairCost(a(64), 3, b(66), 1, withW({ thumbOnBlack: 0 }));
    expect(black).toBeGreaterThan(plain);
  });
  it('R13 레가토에서 엄지 외 손가락 교차는 불가능', () => {
    expect(pairCost(a(64), 3, b(62), 4, P)).toBe(INFEASIBLE);
  });
  it('R13 쉼이 있어도 엄지 외 손가락 교차는 불가능 (FINGERING.md R13)', () => {
    const detached = { ...a(64), offSec: 0.1 };
    expect(pairCost(detached, 3, b(62, 1.0), 4, P)).toBe(INFEASIBLE);
  });
  it('도약: 1-5 16반음은 불가능이 아니라 손 이동 비용, 빠를수록 큼', () => {
    const fast = pairCost(a(60), 1, b(76, 0.2), 5, P);
    const slow = pairCost(note(60, 0, 1.15), 1, b(76, 1.2), 5, P);
    expect(fast).toBeLessThan(INFEASIBLE);
    expect(slow).toBeGreaterThanOrEqual(P.weights.reposition);
    expect(fast).toBeGreaterThan(slow);
  });
  it('R14 반복음: 빠르면 같은 손가락에 비용, 느리면 손가락 교체에 소비용', () => {
    expect(pairCost(note(60, 0, 0.09), 2, b(60, 0.1), 2, P)).toBe(P.weights.fastRepeatSameFinger);
    expect(pairCost(note(60, 0, 0.09), 2, b(60, 0.1), 3, P)).toBe(0);
    expect(pairCost(note(60, 0, 0.9), 2, b(60, 1.0), 2, P)).toBe(0);
    expect(pairCost(note(60, 0, 0.9), 2, b(60, 1.0), 3, P)).toBe(P.weights.repeatFingerChange);
  });
  it('R15 같은 손가락으로 다른 건반은 큰 비용', () => {
    expect(pairCost(a(60), 2, b(62), 2, P)).toBeGreaterThanOrEqual(P.weights.sameFingerNewKey);
  });
  it('R17 쉼 뒤에는 전이 비용 감면', () => {
    const legato = pairCost(a(60), 2, b(64), 3, P);
    const rested = pairCost({ ...a(60), offSec: 0 }, 2, b(64), 3, P);
    expect(rested).toBeCloseTo(legato * P.weights.phraseResetFactor);
  });
  it('손 크기: 작은 손은 같은 벌림에 더 큰 비용', () => {
    const normal = pairCost(a(60), 1, b(72), 5, P);
    const small = pairCost(a(60), 1, b(72), 5, { ...P, handScale: 0.85 });
    expect(small).toBeGreaterThan(normal);
  });
});

describe('3음 규칙', () => {
  it('R7 3-4-5 연속 사용', () => {
    expect(tripleCost(a(64), 3, b(65), 4, note(67, 0.6), 5, P)).toBe(P.weights.threeFourFive);
  });
  it('R4/R5 손 위치 변경: 첫·셋째 음 간격이 편안 범위를 벗어나면', () => {
    expect(tripleCost(a(60), 1, b(62), 2, note(64, 0.6), 3, P)).toBe(0);
    expect(tripleCost(a(60), 2, b(64), 1, note(72, 0.6), 3, P)).toBeGreaterThan(0);
  });
  it('완전 위치 변경(가운데 엄지, 실용 범위 밖)은 2점', () => {
    // 3 on E5(76) → 1 on C5(72) → 2 on C4(60)?  하행, 엄지 가운데, 1-3 간격 16반음 > maxPrac
    const c = tripleCost(a(76), 3, b(72), 1, note(60, 0.6), 2, withW({ positionChangeSize: 0 }));
    expect(c).toBe(2 * P.weights.positionChangeCount);
  });
  it('같은 손가락으로 첫·셋째 음이 다르면 손 이동으로 계산', () => {
    expect(tripleCost(a(60), 1, b(62), 2, note(64, 0.6), 1, P)).toBe(
      P.weights.positionChangeCount + P.weights.positionChangeSize * 4,
    );
    expect(tripleCost(a(60), 1, b(62), 2, note(60, 0.6), 1, P)).toBe(0);
  });
});
