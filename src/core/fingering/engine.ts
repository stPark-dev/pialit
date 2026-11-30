/**
 * 단선율 운지 추천 엔진 — 2차 Viterbi (상태 = (직전 손가락, 현재 손가락)).
 * 3음 규칙(손 위치 변경 등)까지 정확히 최적화한다. 복잡도 O(N · 125).
 */
import { INFEASIBLE, isFastLeap, nodeCost, normalizeNotes, pairCost, span, tripleCost } from './cost';
import { isBlack } from './keyboard';
import { FINGERS, type Alternative, type Finger, type FingeringNote, type FingeringParams, type FingeringRequest, type FingeringResult } from './types';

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
  if (n === 0) return { engineId: ENGINE_ID, fingers: {}, infeasible: [], needsReview: [], totalCost: 0, confidence: {}, alternatives: {} };

  const allowed = req.notes.map((note) => {
    const lock = req.constraints[note.id];
    return lock ? [lock] : FINGERS;
  });

  if (n === 1) {
    let best = allowed[0]![0]!;
    for (const f of allowed[0]!) if (nodeCost(notes[0]!, f, p) < nodeCost(notes[0]!, best, p)) best = f;
    const id0 = req.notes[0]!.id;
    const ex = explain(notes, [best], p, new Set(req.constraints[id0] ? [0] : []));
    return { engineId: ENGINE_ID, fingers: { [id0]: best }, infeasible: [], needsReview: [], totalCost: nodeCost(notes[0]!, best, p), confidence: { [id0]: ex.confidence[0]! }, alternatives: { [id0]: ex.alternatives[0]! } };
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

  const locked = new Set(req.notes.flatMap((note, i) => (req.constraints[note.id] ? [i] : [])));
  const ex = explain(notes, fs, p, locked);
  const confidence: Record<string, number> = {};
  const alternatives: Record<string, readonly Alternative[]> = {};
  req.notes.forEach((note, i) => {
    confidence[note.id] = ex.confidence[i]!;
    alternatives[note.id] = ex.alternatives[i]!;
  });
  return { engineId: ENGINE_ID, fingers, infeasible: [...infeasible], needsReview: [...needsReview], totalCost, confidence, alternatives };
}

/** 신뢰도 계산 온도: 비용 차이 1 ≈ 확률 비 e */
const CONFIDENCE_T = 1;

/**
 * 국소 비교: 다른 음의 손가락은 그대로 두고 i번째 음만 바꿔 볼 때 비용이 얼마나 늘어나는지.
 * (FINGERING.md §4.4의 forward-backward 대신 — 단순하고, 어떤 규칙 때문인지 설명할 수 있다)
 */
function explain(notes: readonly FingeringNote[], fs: readonly Finger[], p: FingeringParams, locked: ReadonlySet<number>) {
  const n = notes.length;
  const at = (i: number, f: Finger, k: number) => (k === i ? f : fs[k]!);
  const local = (i: number, f: Finger) => {
    let c = nodeCost(notes[i]!, f, p);
    if (i > 0) c += pairCost(notes[i - 1]!, fs[i - 1]!, notes[i]!, f, p);
    if (i < n - 1) c += pairCost(notes[i]!, f, notes[i + 1]!, fs[i + 1]!, p);
    for (const s of [i - 2, i - 1, i]) {
      if (s < 0 || s + 2 >= n) continue;
      c += tripleCost(notes[s]!, at(i, f, s), notes[s + 1]!, at(i, f, s + 1), notes[s + 2]!, at(i, f, s + 2), p);
    }
    return c;
  };
  const confidence: number[] = [];
  const alternatives: Alternative[][] = [];
  for (let i = 0; i < n; i++) {
    if (locked.has(i)) {
      confidence.push(1);
      alternatives.push([]);
      continue;
    }
    const base = local(i, fs[i]!);
    const others = FINGERS.filter((f) => f !== fs[i])
      .map((f) => ({ finger: f, delta: local(i, f) - base }))
      .filter((o) => o.delta < INFEASIBLE / 2)
      .sort((a, b) => a.delta - b.delta);
    confidence.push(1 / (1 + others.reduce((s, o) => s + Math.exp(-Math.max(0, o.delta) / CONFIDENCE_T), 0)));
    alternatives.push(others.slice(0, 2).map((o) => ({ finger: o.finger, deltaCost: Math.round(Math.max(0, o.delta) * 10) / 10, reasons: reasonsFor(notes, fs, i, o.finger, o.delta, p) })));
  }
  return { confidence, alternatives };
}

/** 대안이 왜 덜 자연스러운지 사람이 읽을 이유 (오른손 정규화 기준 — 왼손도 대칭이라 같은 설명) */
function reasonsFor(notes: readonly FingeringNote[], fs: readonly Finger[], i: number, f: Finger, delta: number, p: FingeringParams): string[] {
  const out: string[] = [];
  const me = notes[i]!;
  if (f === 1 && isBlack(me.midi)) out.push('엄지가 검은 건반');
  if (f === 5 && isBlack(me.midi)) out.push('새끼손가락이 검은 건반');
  if ((f === 4 || f === 5) && fs[i]! < 4) out.push('약한 손가락(4·5) 사용');
  for (const j of [i - 1, i + 1]) {
    const other = notes[j];
    if (!other) continue;
    const g = fs[j]!;
    if (g === f && other.midi !== me.midi) {
      out.push('같은 손가락으로 연속');
      continue;
    }
    if (g === f) continue;
    const [a, fa, b, fb] = j < i ? [other, g, me, f] : [me, f, other, g];
    const { d, thumb, row } = span(a.midi, fa, b.midi, fb, p.handScale);
    if (d < 0 && !thumb) out.push('엄지 아닌 손가락끼리 교차');
    else if (d < 0 && thumb) out.push('엄지 넘기기 필요');
    else if (d > row.maxComf) out.push(`손가락 사이가 많이 벌어짐 (${Math.round(Math.abs(b.midi - a.midi))}반음)`);
  }
  const unique = [...new Set(out)];
  return unique.length ? unique : [`전체적으로 덜 자연스러움 (비용 +${Math.max(0, delta).toFixed(1)})`];
}
