import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { recommendFingering } from './engine';
import { sequenceCost, DEFAULT_PARAMS } from './cost';
import type { Finger, FingeringNote, Hand } from './types';

/** 음 시퀀스 헬퍼: 일정한 IOI(초), 레가토(다음 음 시작 직전까지 지속) */
function seq(midis: number[], ioi = 0.3): FingeringNote[] {
  return midis.map((midi, i) => ({
    id: `n${i}`,
    midi,
    onSec: i * ioi,
    offSec: i * ioi + ioi * 0.95,
  }));
}

function fingersOf(hand: Hand, notes: FingeringNote[], locks: Record<string, Finger> = {}): (Finger | null)[] {
  const res = recommendFingering({ hand, notes, constraints: locks, params: DEFAULT_PARAMS });
  return notes.map((n) => res.fingers[n.id] ?? null);
}

function expectOneOf(actual: (Finger | null)[], allowed: Finger[][]) {
  const ok = allowed.some((a) => a.length === actual.length && a.every((f, i) => f === actual[i]));
  if (!ok) {
    throw new Error(`운지 ${actual.join(' ')} 가 허용 집합 [${allowed.map((a) => a.join(' ')).join(' | ')}] 에 없음`);
  }
}

// MIDI 번호: C4 = 60
const C3 = 48, D3 = 50, E3 = 52, F3 = 53, G3 = 55, A3 = 57, B3 = 59;
const C4 = 60, D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69, B4 = 71;
const C5 = 72, D5 = 74, E5 = 76, F5 = 77, G5 = 79, A5 = 81, B5 = 83, C6 = 84;
const Fs4 = 66, Cs5 = 73, Bb4 = 70;
const Cs4 = 61, Ds4 = 63, Gs4 = 68, As4 = 70;

describe('골든 케이스 — 단선율 (TEST_PLAN §3.2)', () => {
  it('G01 RH 5손가락 포지션 C-G', () => {
    expectOneOf(fingersOf('R', seq([C4, D4, E4, F4, G4])), [[1, 2, 3, 4, 5]]);
  });

  it('G02 LH 5손가락 포지션 C-G', () => {
    expectOneOf(fingersOf('L', seq([C3, D3, E3, F3, G3])), [[5, 4, 3, 2, 1]]);
  });

  it('G03 RH C장조 상행', () => {
    expectOneOf(fingersOf('R', seq([C4, D4, E4, F4, G4, A4, B4, C5])), [[1, 2, 3, 1, 2, 3, 4, 5]]);
  });

  it('G04 RH C장조 하행', () => {
    expectOneOf(fingersOf('R', seq([C5, B4, A4, G4, F4, E4, D4, C4])), [[5, 4, 3, 2, 1, 3, 2, 1]]);
  });

  it('G05 LH C장조 상행', () => {
    expectOneOf(fingersOf('L', seq([C3, D3, E3, F3, G3, A3, B3, C4])), [[5, 4, 3, 2, 1, 3, 2, 1]]);
  });

  it('G06 LH C장조 하행', () => {
    expectOneOf(fingersOf('L', seq([C4, B3, A3, G3, F3, E3, D3, C3])), [[1, 2, 3, 1, 2, 3, 4, 5]]);
  });

  it('G07 RH C장조 2옥타브 상행', () => {
    expectOneOf(
      fingersOf('R', seq([C4, D4, E4, F4, G4, A4, B4, C5, D5, E5, F5, G5, A5, B5, C6])),
      [[1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5]],
    );
  });

  it('G08 RH F장조 상행 — B♭에 4', () => {
    expectOneOf(fingersOf('R', seq([F4, G4, A4, Bb4, C5, D5, E5, F5])), [[1, 2, 3, 4, 1, 2, 3, 4]]);
  });

  it('G09 RH D장조 상행 — 검은 건반에 엄지 없음', () => {
    expectOneOf(fingersOf('R', seq([D4, E4, Fs4, G4, A4, B4, Cs5, D5])), [[1, 2, 3, 1, 2, 3, 4, 5]]);
  });

  it('G10 RH B장조 상행', () => {
    const Ds = 63, Fs = 66, Gs = 68, As = 70, Cs = 61;
    expectOneOf(fingersOf('R', seq([B3, Cs, Ds, E4, Fs, Gs, As, B4])), [[1, 2, 3, 1, 2, 3, 4, 5]]);
  });

  it('G11 느린 반복음 — 결과가 유효하기만 하면 됨', () => {
    const f = fingersOf('R', seq([C4, C4, C4, C4], 1.0));
    expect(f.every((x) => x !== null)).toBe(true);
  });

  it('G12 빠른 반복음 — 인접 음이 같은 손가락이 아님', () => {
    const f = fingersOf('R', seq([C4, C4, C4, C4], 60 / 140 / 4));
    for (let i = 1; i < f.length; i++) expect(f[i]).not.toBe(f[i - 1]);
  });

  it('G13 RH C장조 아르페지오 상행', () => {
    expectOneOf(fingersOf('R', seq([C4, E4, G4, C5, E5, G5, C6])), [
      [1, 2, 3, 1, 2, 3, 5],
      [1, 2, 4, 1, 2, 4, 5],
    ]);
  });

  it('G14 LH C장조 분산화음', () => {
    expectOneOf(fingersOf('L', seq([C3, E3, G3, C4])), [
      [5, 4, 2, 1],
      [5, 3, 2, 1],
    ]);
  });

  it('G15 RH 옥타브 도약 C4-C5-C4', () => {
    expectOneOf(fingersOf('R', seq([C4, C5, C4])), [[1, 5, 1]]);
  });

  it('G16 RH 10도 도약 (2분음표 간격) — 손 이동으로 배정, 검토 플래그 없음', () => {
    const notes = seq([C4, E5], 1.2);
    const res = recommendFingering({ hand: 'R', notes, constraints: {}, params: DEFAULT_PARAMS });
    expect(res.fingers.n0).not.toBeNull();
    expect(res.fingers.n1).not.toBeNull();
    expect(res.infeasible).toEqual([]);
  });

  it('G22 잠금 — E4를 4로 고정하면 유지되고 나머지가 재계산됨', () => {
    const f = fingersOf('R', seq([C4, D4, E4, F4, G4, A4, B4, C5]), { n2: 4 });
    expect(f[2]).toBe(4);
    expect(f.every((x) => x !== null)).toBe(true);
    expect(f).not.toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
  });

  it('G23 원본 운지 일부(첫·다섯째 음) 보존, 나머지 채움', () => {
    const f = fingersOf('R', seq([C4, D4, E4, F4, G4, A4, B4, C5]), { n0: 1, n4: 2 });
    expect(f[0]).toBe(1);
    expect(f[4]).toBe(2);
    expect(f.every((x) => x !== null)).toBe(true);
  });

  it('검은 건반 패턴: C# D# 다음 흰 건반 — 엄지는 흰 건반에', () => {
    const f = fingersOf('R', seq([Cs4, Ds4, E4, Fs4, Gs4, As4]));
    const black = [true, true, false, true, true, true];
    f.forEach((x, i) => {
      if (black[i]) expect(x).not.toBe(1);
    });
  });
});

describe('엔진 계약', () => {
  it('빈 입력 → 빈 결과', () => {
    const res = recommendFingering({ hand: 'R', notes: [], constraints: {}, params: DEFAULT_PARAMS });
    expect(res.fingers).toEqual({});
    expect(res.engineId).toMatch(/^dp-rules@/);
  });

  it('단일 음 → 1~5 중 하나', () => {
    const f = fingersOf('R', seq([C4]));
    expect([1, 2, 3, 4, 5]).toContain(f[0]);
  });

  it('입력 객체를 변경하지 않음 (불변성)', () => {
    const notes = Object.freeze(seq([C4, D4, E4]).map((n) => Object.freeze(n)));
    const constraints = Object.freeze({ n1: 2 as Finger });
    expect(() =>
      recommendFingering({ hand: 'R', notes, constraints, params: DEFAULT_PARAMS }),
    ).not.toThrow();
  });

  it('시간 순서가 아닌 입력은 거부', () => {
    const notes = [seq([C4])[0]!, { id: 'x', midi: D4, onSec: -1, offSec: 0 }];
    expect(() => recommendFingering({ hand: 'R', notes, constraints: {}, params: DEFAULT_PARAMS })).toThrow();
  });

  it('잘못된 잠금 손가락 번호는 거부', () => {
    expect(() =>
      recommendFingering({
        hand: 'R',
        notes: seq([C4]),
        constraints: { n0: 6 as unknown as Finger },
        params: DEFAULT_PARAMS,
      }),
    ).toThrow();
  });
});

// ── 속성 기반 테스트 (TEST_PLAN §3.3) ─────────────────────────────

const fingerArb = fc.constantFrom<Finger>(1, 2, 3, 4, 5);

/** 시작음 + 인접 음정(±maxStep) 으로 만든 임의 단선율 */
function melodyArb(minLen: number, maxLen: number, maxStep: number) {
  return fc
    .tuple(
      fc.integer({ min: 48, max: 72 }),
      fc.array(fc.integer({ min: -maxStep, max: maxStep }), { minLength: minLen - 1, maxLength: maxLen - 1 }),
      fc.constantFrom(0.12, 0.3, 0.8),
    )
    .map(([start, steps, ioi]) => {
      const midis = [start];
      for (const s of steps) midis.push(Math.min(96, Math.max(36, midis[midis.length - 1]! + s)));
      return seq(midis, ioi);
    });
}

function* allFingerings(n: number): Generator<Finger[]> {
  const cur: Finger[] = new Array(n).fill(1);
  const total = 5 ** n;
  for (let k = 0; k < total; k++) {
    let x = k;
    for (let i = 0; i < n; i++) {
      cur[i] = ((x % 5) + 1) as Finger;
      x = Math.floor(x / 5);
    }
    yield cur;
  }
}

describe('속성', () => {
  it('P-OPT: DP 결과 비용 = 전수 탐색 최소 비용 (길이 ≤ 6)', () => {
    fc.assert(
      fc.property(melodyArb(1, 6, 7), fc.constantFrom<Hand>('L', 'R'), (notes, hand) => {
        const res = recommendFingering({ hand, notes, constraints: {}, params: DEFAULT_PARAMS });
        const chosen = notes.map((n) => res.fingers[n.id]!) as Finger[];
        let best = Infinity;
        for (const f of allFingerings(notes.length)) {
          best = Math.min(best, sequenceCost(hand, notes, f, DEFAULT_PARAMS));
        }
        const got = sequenceCost(hand, notes, chosen, DEFAULT_PARAMS);
        expect(got).toBeCloseTo(best, 9);
        expect(res.totalCost).toBeCloseTo(best, 9);
      }),
      { numRuns: 60 },
    );
  });

  it('P-LOCK: 모든 잠금이 결과에 반영됨', () => {
    fc.assert(
      fc.property(melodyArb(1, 30, 7), fc.array(fingerArb, { maxLength: 30 }), (notes, lockFs) => {
        const constraints: Record<string, Finger> = {};
        lockFs.forEach((f, i) => {
          if (i < notes.length && i % 3 === 0) constraints[notes[i]!.id] = f;
        });
        const res = recommendFingering({ hand: 'R', notes, constraints, params: DEFAULT_PARAMS });
        for (const [id, f] of Object.entries(constraints)) expect(res.fingers[id]).toBe(f);
      }),
    );
  });

  it('P-FEAS: 인접 음정 ±5 이내 선율은 불가능 전이 0건, 엄지 외 손가락 교차 없음', () => {
    fc.assert(
      fc.property(melodyArb(2, 40, 5), fc.constantFrom<Hand>('L', 'R'), (notes, hand) => {
        const res = recommendFingering({ hand, notes, constraints: {}, params: DEFAULT_PARAMS });
        expect(res.infeasible).toEqual([]);
        for (let i = 1; i < notes.length; i++) {
          const f1 = res.fingers[notes[i - 1]!.id]!;
          const f2 = res.fingers[notes[i]!.id]!;
          const up = notes[i]!.midi - notes[i - 1]!.midi;
          // 엄지가 낀 전이, 같은 손가락, 반복음(손가락 교체 허용)은 교차 판정 대상 아님
          if (f1 === 1 || f2 === 1 || f1 === f2 || up === 0) continue;
          const dir = hand === 'R' ? 1 : -1;
          // 높은 번호 손가락이 (오른손 기준) 더 높은 음에 있어야 함
          expect(Math.sign((f2 - f1) * up * dir)).toBe(1);
        }
      }),
    );
  });

  it('P-DET: 같은 입력 → 같은 출력', () => {
    fc.assert(
      fc.property(melodyArb(1, 20, 9), (notes) => {
        const a = recommendFingering({ hand: 'R', notes, constraints: {}, params: DEFAULT_PARAMS });
        const b = recommendFingering({ hand: 'R', notes, constraints: {}, params: DEFAULT_PARAMS });
        expect(a).toEqual(b);
      }),
    );
  });

  it('P-NOT-CYCLIC: 1→5 순환 할당이 아님 (C장조 상행이 1 2 3 4 5 1 2 3 이 아님)', () => {
    expect(fingersOf('R', seq([C4, D4, E4, F4, G4, A4, B4, C5]))).not.toEqual([1, 2, 3, 4, 5, 1, 2, 3]);
  });
});
