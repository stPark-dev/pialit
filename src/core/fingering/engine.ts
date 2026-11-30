/**
 * 단선율 운지 추천 엔진 — 2차 Viterbi (상태 = (직전 손가락, 현재 손가락)).
 * 3음 규칙(손 위치 변경 등)까지 정확히 최적화한다. 복잡도 O(N · 125).
 */
import { INFEASIBLE, isFastLeap, nodeCost, normalizeNotes, pairCost, tripleCost } from './cost';
import { FINGERS, type Finger, type FingeringRequest, type FingeringResult } from './types';

export const ENGINE_ID = 'dp-rules@0.1.0';

const S = 5; // 손가락 수
const idx = (a: Finger, b: Finger) => (a - 1) * S + (b - 1);

function validate(req: FingeringRequest): void {
  const ids = new Set<string>();
  req.notes.forEach((n, i) => {
    if (!Number.isFinite(n.midi) || !Number.isFinite(n.onSec) || !Number.isFinite(n.offSec)) {
      throw new Error(`운지 입력 오류: 음 ${n.id}의 값이 유효하지 않습니다`);
    }
    if (n.offSec < n.onSec) throw new Error(`운지 입력 오류: 음 ${n.id}의 끝이 시작보다 앞섭니다`);
    if (ids.has(n.id)) throw new Error(`운지 입력 오류: 음 id ${n.id}가 중복됩니다`);
    if (i > 0 && n.onSec < req.notes[i - 1]!.onSec) {
      throw new Error(`운지 입력 오류: 음 ${n.id}가 시간 순서대로 정렬되어 있지 않습니다`);
    }
    ids.add(n.id);
  });
  for (const [id, f] of Object.entries(req.constraints)) {
    if (!ids.has(id)) throw new Error(`운지 입력 오류: 고정 대상 음 ${id}가 입력에 없습니다`);
    if (!FINGERS.includes(f)) throw new Error(`운지 입력 오류: 음 ${id}의 고정 손가락 ${String(f)}는 1~5가 아닙니다`);
  }
}

export function recommendFingering(req: FingeringRequest): FingeringResult {
  validate(req);
  const notes = normalizeNotes(req.hand, req.notes);
  const n = notes.length;
  const p = req.params;
  if (n === 0) return { engineId: ENGINE_ID, fingers: {}, infeasible: [], needsReview: [], totalCost: 0 };

  const allowed = req.notes.map((note) => {
    const lock = req.constraints[note.id];
    return lock ? [lock] : FINGERS;
  });

  if (n === 1) {
    let best = allowed[0]![0]!;
    for (const f of allowed[0]!) if (nodeCost(notes[0]!, f, p) < nodeCost(notes[0]!, best, p)) best = f;
    return { engineId: ENGINE_ID, fingers: { [req.notes[0]!.id]: best }, infeasible: [], needsReview: [], totalCost: nodeCost(notes[0]!, best, p) };
  }

  // cost[i][idx(a,b)]: 음 i-1에 a, 음 i에 b일 때 0..i 구간 최소 비용
  const cost: Float64Array[] = [];
  const back: Int8Array[] = []; // 음 i-2의 손가락
  for (let i = 0; i < n; i++) {
    cost.push(new Float64Array(S * S).fill(Infinity));
    back.push(new Int8Array(S * S));
  }

  for (const a of allowed[0]!) {
    for (const b of allowed[1]!) {
      cost[1]![idx(a, b)] =
        nodeCost(notes[0]!, a, p) + nodeCost(notes[1]!, b, p) + pairCost(notes[0]!, a, notes[1]!, b, p);
    }
  }

  for (let i = 2; i < n; i++) {
    for (const b of allowed[i - 1]!) {
      for (const c of allowed[i]!) {
        const local = nodeCost(notes[i]!, c, p) + pairCost(notes[i - 1]!, b, notes[i]!, c, p);
        let best = Infinity;
        let arg = 0;
        for (const a of allowed[i - 2]!) {
          const prev = cost[i - 1]![idx(a, b)]!;
          if (prev === Infinity) continue;
          const v = prev + tripleCost(notes[i - 2]!, a, notes[i - 1]!, b, notes[i]!, c, p);
          if (v < best) {
            best = v;
            arg = a;
          }
        }
        cost[i]![idx(b, c)] = best + local;
        back[i]![idx(b, c)] = arg;
      }
    }
  }

  // 역추적
  let bestState = 0;
  for (let s = 1; s < S * S; s++) if (cost[n - 1]![s]! < cost[n - 1]![bestState]!) bestState = s;
  const totalCost = cost[n - 1]![bestState]!;
  const fs: Finger[] = new Array(n);
  fs[n - 2] = (Math.floor(bestState / S) + 1) as Finger;
  fs[n - 1] = ((bestState % S) + 1) as Finger;
  for (let i = n - 1; i >= 2; i--) fs[i - 2] = back[i]![idx(fs[i - 1]!, fs[i]!)]! as Finger;

  const fingers: Record<string, Finger> = {};
  req.notes.forEach((note, i) => (fingers[note.id] = fs[i]!));

  const infeasible = new Set<string>();
  const needsReview = new Set<string>();
  for (let i = 1; i < n; i++) {
    const [a, b] = [notes[i - 1]!, notes[i]!];
    const ids = [req.notes[i - 1]!.id, req.notes[i]!.id];
    if (pairCost(a, fs[i - 1]!, b, fs[i]!, p) >= INFEASIBLE) ids.forEach((id) => infeasible.add(id));
    else if (isFastLeap(a, fs[i - 1]!, b, fs[i]!, p)) ids.forEach((id) => needsReview.add(id));
  }

  return { engineId: ENGINE_ID, fingers, infeasible: [...infeasible], needsReview: [...needsReview], totalCost };
}
