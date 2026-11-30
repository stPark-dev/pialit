/**
 * 운지 비용 모델 — Parncutt et al.(1997) 규칙 기반 (FINGERING.md §4.2).
 *
 * 모든 함수는 "오른손 정규화" 음을 받는다. 왼손은 mirrorForLeftHand로 뒤집어 같은 규칙을 쓴다.
 * 스파이크 단순화: 거리는 반음 단위 (물리 좌표 환산은 Phase 1에서 평가 후 도입 여부 결정).
 */
import { isBlack, mirrorForLeftHand } from './keyboard';
import type { Finger, FingeringNote, FingeringParams, Hand } from './types';

/** 불가능 전이 비용. Infinity 대신 큰 유한값을 써서 잠금 충돌 시에도 항상 해를 낸다 */
export const INFEASIBLE = 1e4;

interface SpanRow {
  readonly minPrac: number;
  readonly minComf: number;
  readonly minRel: number;
  readonly maxRel: number;
  readonly maxComf: number;
  readonly maxPrac: number;
}

/**
 * 손가락 쌍별 벌림 한계 (오른손, 반음, 음수 = 교차).
 * 출처: Parncutt et al. 1997 표를 옮긴 초기값 — 원 논문 대조 필요 (FINGERING.md §4.2).
 * 스파이크 조정: 엄지 교차 실용 한계(1-2, 1-3, 1-4의 minPrac)를 넓혔다.
 * 원래 값으로는 아르페지오의 4도 엄지 넘기기(C-E-G-C의 3→1)가 불가능 판정되었다. PIG로 재검증 필요.
 */
const SPAN_TABLE: Readonly<Record<string, SpanRow>> = {
  '1-2': { minPrac: -7, minComf: -3, minRel: 1, maxRel: 5, maxComf: 8, maxPrac: 10 },
  '1-3': { minPrac: -7, minComf: -2, minRel: 3, maxRel: 7, maxComf: 10, maxPrac: 12 },
  '1-4': { minPrac: -6, minComf: -1, minRel: 5, maxRel: 9, maxComf: 12, maxPrac: 14 },
  '1-5': { minPrac: -1, minComf: 1, minRel: 7, maxRel: 10, maxComf: 13, maxPrac: 15 },
  '2-3': { minPrac: 1, minComf: 1, minRel: 1, maxRel: 2, maxComf: 3, maxPrac: 5 },
  '2-4': { minPrac: 1, minComf: 1, minRel: 3, maxRel: 4, maxComf: 5, maxPrac: 7 },
  '2-5': { minPrac: 2, minComf: 2, minRel: 5, maxRel: 6, maxComf: 8, maxPrac: 10 },
  '3-4': { minPrac: 1, minComf: 1, minRel: 1, maxRel: 2, maxComf: 2, maxPrac: 4 },
  '3-5': { minPrac: 1, minComf: 1, minRel: 3, maxRel: 4, maxComf: 5, maxPrac: 7 },
  '4-5': { minPrac: 1, minComf: 1, minRel: 1, maxRel: 2, maxComf: 3, maxPrac: 5 },
};

export const DEFAULT_PARAMS: FingeringParams = Object.freeze({
  handScale: 1,
  fastRepeatSec: 0.2,
  repositionSec: 0.5,
  phraseRestSec: 0.25,
  weights: Object.freeze({
    stretch: 2,
    smallSpan: 1,
    largeSpan: 1,
    positionChangeCount: 1,
    positionChangeSize: 1,
    weakFinger: 1,
    threeFourFive: 1,
    threeToFour: 1,
    fourOnBlack: 1,
    thumbOnBlack: 1,
    fiveOnBlack: 1,
    thumbPassing: 3, // Parncutt 원값 1 — 교차에서 Small-Span을 뺀 만큼 교차 1회 비용을 올림 (스파이크 튜닝)
    sameFingerNewKey: 10,
    fastRepeatSameFinger: 4,
    repeatFingerChange: 0.5,
    reposition: 4,
    fastLeap: 4,
    phraseResetFactor: 0.3,
  }),
});

/** 두 손가락 사이의 부호 있는 거리와 해당 벌림 한계 (낮은 번호 손가락 기준) */
export function span(m1: number, f1: Finger, m2: number, f2: Finger, scale: number) {
  const [lo, hi, d] = f1 < f2 ? [f1, f2, m2 - m1] : [f2, f1, m1 - m2];
  const row = SPAN_TABLE[`${lo}-${hi}`]!;
  return {
    d,
    thumb: lo === 1,
    // 손 크기는 벌림 한계(max*)와 교차 한계(음수 min*)만 늘리거나 줄인다.
    // 양수 최소값(인접 손가락 1반음 등)까지 곱하면 큰 손에서 반음 진행이 불가능해진다.
    row: {
      minPrac: row.minPrac < 0 ? row.minPrac * scale : row.minPrac,
      minComf: row.minComf < 0 ? row.minComf * scale : row.minComf,
      minRel: row.minRel,
      maxRel: row.maxRel * scale,
      maxComf: row.maxComf * scale,
      maxPrac: row.maxPrac * scale,
    },
  };
}

export function nodeCost(n: FingeringNote, f: Finger, p: FingeringParams): number {
  const w = p.weights;
  let c = 0;
  if (f === 4 || f === 5) c += w.weakFinger;
  if (f === 1 && isBlack(n.midi)) c += w.thumbOnBlack;
  return c;
}

/** 한 손가락이 미끄러지듯 옮길 수 있는 거리(반음). 이보다 멀면 손 이동 */
const SAME_FINGER_REACH = 2;

/** 손 이동의 시간 압박 비용 (R16): IOI가 repositionSec보다 짧을수록 커진다 */
function hurry(ioi: number, p: FingeringParams): number {
  return ioi < p.repositionSec ? p.weights.fastLeap * (p.repositionSec / Math.max(ioi, 1e-3) - 1) : 0;
}

/** 손 이동 비용. 쉼에 의한 감면(R17)을 받지 않는다 */
function moveCost(excess: number, ioi: number, p: FingeringParams): number {
  return p.weights.reposition + 0.5 * excess + hurry(ioi, p);
}

/** 시간이 부족한 손 이동(빠른 도약)인가 — 연주는 가능하지만 검토 필요 표시 대상 */
export function isFastLeap(a: FingeringNote, fa: Finger, b: FingeringNote, fb: Finger, p: FingeringParams): boolean {
  if (a.midi === b.midi || b.onSec - a.onSec >= p.repositionSec) return false;
  if (fa === fb) return Math.abs(b.midi - a.midi) > SAME_FINGER_REACH;
  const { d, row } = span(a.midi, fa, b.midi, fb, p.handScale);
  return d > row.maxPrac;
}

export function pairCost(a: FingeringNote, fa: Finger, b: FingeringNote, fb: Finger, p: FingeringParams): number {
  const w = p.weights;
  const ioi = b.onSec - a.onSec;
  const rest = b.onSec - a.offSec;
  let c = 0;
  let move = 0;

  if (a.midi === b.midi) {
    // 반복음: 빠르면 손가락 교체, 느리면 같은 손가락 선호
    if (fa === fb) c += ioi < p.fastRepeatSec ? w.fastRepeatSameFinger : 0;
    else c += ioi < p.fastRepeatSec ? 0 : w.repeatFingerChange;
  } else if (fa === fb) {
    // 같은 손가락으로 다른 건반: 레가토 단절, 멀면 손 이동이므로 시간 압박도 적용
    const dist = Math.abs(b.midi - a.midi);
    c += w.sameFingerNewKey + 0.25 * dist;
    if (dist > SAME_FINGER_REACH) move += hurry(ioi, p);
  } else {
    const { d, thumb, row } = span(a.midi, fa, b.midi, fb, p.handScale);
    if (d > row.maxPrac) {
      // 벌림 초과(도약): 손 이동으로 연주. 시간이 짧을수록 비용이 크다 (빠른 도약은 검토 필요 표시)
      move += moveCost(d - row.maxPrac, ioi, p);
    } else if (d < row.minPrac) {
      // 교차 한계 초과: 엄지 외 손가락 교차(R13)는 항상 불가능.
      // 엄지 교차는 손을 들어 옮길 쉼이 있을 때만 가능 (레가토 불가).
      if (!thumb || rest < p.phraseRestSec) return INFEASIBLE;
      move += moveCost(row.minPrac - d, ioi, p);
    } else {
      if (d > row.maxComf) c += w.stretch * (d - row.maxComf);
      if (d < row.minComf) c += w.stretch * (row.minComf - d);
      const tf = thumb ? 2 : 1;
      // 교차(d < 0)는 엄지 넘기기·편안 범위 규칙이 이미 처리하므로 Small-Span은 비교차일 때만 적용
      if (d >= 0 && d < row.minRel) c += w.smallSpan * tf * (row.minRel - d);
      if (d > row.maxRel) c += w.largeSpan * tf * (d - row.maxRel);
    }
    if (fa === 3 && fb === 4) c += w.threeToFour;
    const three = fa === 3 ? a : fb === 3 ? b : null;
    const four = fa === 4 ? a : fb === 4 ? b : null;
    if (three && four && !isBlack(three.midi) && isBlack(four.midi)) c += w.fourOnBlack;
    if (thumb && d < 0) {
      // 엄지 넘기기 / 엄지 위로 교차
      c += w.thumbPassing;
      const thumbNote = fa === 1 ? a : b;
      const other = fa === 1 ? b : a;
      if (isBlack(thumbNote.midi) && !isBlack(other.midi) && thumbNote.midi > other.midi) c += 2 * w.thumbPassing;
    }
  }

  // 검은 건반 문맥 규칙 (R10 가산분, R11)
  if (fb === 1 && fa !== 1 && isBlack(b.midi) && !isBlack(a.midi)) c += 2 * w.thumbOnBlack;
  if (fa === 1 && fb !== 1 && isBlack(a.midi) && !isBlack(b.midi)) c += 2 * w.thumbOnBlack;
  if (fb === 5 && fa !== 5 && isBlack(b.midi) && !isBlack(a.midi)) c += 2 * w.fiveOnBlack;
  if (fa === 5 && fb !== 5 && isBlack(a.midi) && !isBlack(b.midi)) c += 2 * w.fiveOnBlack;

  if (rest >= p.phraseRestSec) c *= w.phraseResetFactor;
  return c + move;
}

export function tripleCost(
  a: FingeringNote,
  fa: Finger,
  b: FingeringNote,
  fb: Finger,
  c: FingeringNote,
  fc: Finger,
  p: FingeringParams,
): number {
  const w = p.weights;
  let cost = 0;
  const set = new Set([fa, fb, fc]);
  if (set.size === 3 && set.has(3) && set.has(4) && set.has(5)) cost += w.threeFourFive;

  if (fa === fc) {
    // 첫·셋째 음을 같은 손가락으로 다른 건반에서 치면 그 사이에 손이 그만큼 이동한 것이다
    const shift = Math.abs(c.midi - a.midi);
    if (shift > 0) cost += w.positionChangeCount + w.positionChangeSize * shift;
  } else {
    const { d, row } = span(a.midi, fa, c.midi, fc, p.handScale);
    if (d > row.maxComf || d < row.minComf) {
      const between = (b.midi - a.midi) * (c.midi - b.midi) > 0;
      const full = fb === 1 && between && (d > row.maxPrac || d < row.minPrac);
      cost += (full ? 2 : 1) * w.positionChangeCount;
      cost += w.positionChangeSize * (d > row.maxComf ? d - row.maxComf : row.minComf - d);
    }
  }

  const phraseBreak = b.onSec - a.offSec >= p.phraseRestSec || c.onSec - b.offSec >= p.phraseRestSec;
  return phraseBreak ? cost * w.phraseResetFactor : cost;
}

export function normalizeNotes(hand: Hand, notes: readonly FingeringNote[]): FingeringNote[] {
  return hand === 'R' ? notes.map((n) => ({ ...n })) : notes.map((n) => ({ ...n, midi: mirrorForLeftHand(n.midi) }));
}

/** 운지 시퀀스 전체 비용 — DP와 전수 탐색 검증이 같은 정의를 공유한다 */
export function sequenceCost(
  hand: Hand,
  notes: readonly FingeringNote[],
  fingers: readonly Finger[],
  p: FingeringParams,
): number {
  const ns = normalizeNotes(hand, notes);
  let total = 0;
  for (let i = 0; i < ns.length; i++) {
    total += nodeCost(ns[i]!, fingers[i]!, p);
    if (i >= 1) total += pairCost(ns[i - 1]!, fingers[i - 1]!, ns[i]!, fingers[i]!, p);
    if (i >= 2) total += tripleCost(ns[i - 2]!, fingers[i - 2]!, ns[i - 1]!, fingers[i - 1]!, ns[i]!, fingers[i]!, p);
  }
  return total;
}
