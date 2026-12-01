/**
 * 화음·다성부 운지 (FINGERING.md §5.1) — 한 손.
 *
 * 곡을 "음이 시작되는 시점"(30ms 안은 하나로)으로 자르고, 각 시점의 상태를
 * "그 순간 눌려 있는 모든 음(새 음 + 지속 중인 음)의 손가락 배정"으로 둔다.
 *  - 같은 순간의 손가락은 음높이 순서를 따른다 (오른손 증가, 왼손은 거울 변환 후 같은 규칙) → 상태 수 ≤ C(5,k) ≤ 10
 *  - 지속 중인 음의 손가락은 앞 상태에서 그대로 이어져야 한다 → 그 손가락은 새 음에 쓸 수 없다
 *  - 노드 비용: 새 음의 손가락 비용 + 동시에 누른 인접 음 쌍의 벌림 (실용 한계 초과는 불가능)
 *  - 전이 비용: 앞 시점과 이번 시점의 새 음 중 바깥 성부(최고음)·안쪽 성부(최저음)를 단선율 규칙(pairCost)으로 연결
 * 한 손 6음 이상 동시 시작은 번호를 넣지 않는다(unassigned). 지속음까지 6음 이상이면 지속음을 뗀 것으로 보고 검토 필요.
 * 단선율 엔진의 3음 규칙은 쓰지 않는다 → 단선율 구간은 song-fingering이 단선율 엔진으로 보낸다.
 */
import { INFEASIBLE, nodeCost, pairCost, span } from './cost';
import { mirrorForLeftHand } from './keyboard';
import type { Finger, FingeringNote, FingeringParams, Hand } from './types';

export interface PolyphonicRequest {
  readonly hand: Hand;
  readonly notes: readonly FingeringNote[];
  readonly constraints: Readonly<Record<string, Finger>>;
  readonly params: FingeringParams;
}

export interface PolyphonicResult {
  readonly fingers: Readonly<Record<string, Finger>>;
  /** 벌림 한계 초과·고정 번호 충돌 등으로 물리적으로 불가능한 배정 */
  readonly infeasible: readonly string[];
  /** 연주 가능하지만 확인이 필요한 음 (지속음을 떼야 하는 경우 등) */
  readonly needsReview: readonly string[];
  /** 한 손 6음 이상 동시 시작 — 번호 없음 */
  readonly unassigned: readonly string[];
}

const CHORD_WINDOW_SEC = 0.03;
const LEGATO_OVERLAP_SEC = 0.08;
const MAX_NOTES = 5;
const LOCK_VIOLATION = 1e6;

interface Slice {
  readonly onSec: number;
  /** 이번에 새로 누른 음 (음높이 오름차순, 정규화된 음높이) */
  readonly fresh: readonly FingeringNote[];
  /** 그 순간 눌려 있는 모든 음 (음높이 오름차순) */
  readonly sounding: readonly FingeringNote[];
  readonly review: boolean;
}

interface State {
  readonly fingers: readonly Finger[]; // sounding과 같은 순서
  readonly cost: number;
  readonly prev: number;
  readonly bad: boolean;
}

/** 1~5에서 k개를 고르는 증가 수열 */
function increasing(k: number): Finger[][] {
  const out: Finger[][] = [];
  const rec = (start: number, acc: Finger[]) => {
    if (acc.length === k) return void out.push(acc);
    for (let f = start; f <= 5; f++) rec(f + 1, [...acc, f as Finger]);
  };
  rec(1, []);
  return out;
}
const COMBOS = [0, 1, 2, 3, 4, 5].map(increasing);

/**
 * @returns aliases: 같은 순간 같은 음높이(두 성부가 공유하는 음)는 대표 음 하나만 DP에 넣고, 나머지 id는 대표와 같은 번호 (리뷰 M2)
 */
function buildSlices(notes: readonly FingeringNote[]): { slices: Slice[]; unassigned: string[]; aliases: Map<string, string[]> } {
  const sorted = [...notes].sort((a, b) => a.onSec - b.onSec || a.midi - b.midi);
  const slices: Slice[] = [];
  const unassigned: string[] = [];
  const aliases = new Map<string, string[]>();
  let held: FingeringNote[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j]!.onSec - sorted[i]!.onSec <= CHORD_WINDOW_SEC) j++;
    const onSec = sorted[i]!.onSec;
    const group = sorted.slice(i, j).sort((a, b) => a.midi - b.midi);
    i = j;
    const fresh: FingeringNote[] = [];
    for (const x of group) {
      const rep = fresh.find((f) => f.midi === x.midi);
      if (rep) aliases.set(rep.id, [...(aliases.get(rep.id) ?? []), x.id]);
      else fresh.push(x);
    }
    if (fresh.length > MAX_NOTES) {
      unassigned.push(...group.map((x) => x.id));
      continue;
    }
    held = held.filter((h) => h.offSec - LEGATO_OVERLAP_SEC > onSec && !fresh.some((x) => x.midi === h.midi));
    let review = false;
    if (held.length + fresh.length > MAX_NOTES) {
      // 먼저 끝나는 지속음부터 필요한 만큼만 뗀 것으로 본다 (리뷰 L8)
      held = [...held].sort((a, b) => b.offSec - a.offSec).slice(0, MAX_NOTES - fresh.length);
      review = true;
    }
    const sounding = [...held, ...fresh].sort((a, b) => a.midi - b.midi);
    slices.push({ onSec, fresh, sounding, review });
    held = sounding;
  }
  return { slices, unassigned, aliases };
}

/** 동시에 누른 음들의 손 모양 비용 */
function shapeCost(s: Slice, fs: readonly Finger[], p: FingeringParams): number {
  const w = p.weights;
  let c = 0;
  const top = s.fresh.length >= 2 ? s.fresh.at(-1)! : null;
  s.sounding.forEach((note, i) => {
    if (!s.fresh.includes(note)) return;
    // 화음의 바깥 음을 5번으로 잡는 것은 자연스러운 손 모양 → 약한 손가락 비용을 매기지 않는다
    if (!(note === top && fs[i] === 5)) c += nodeCost(note, fs[i]!, p);
  });
  for (let i = 1; i < s.sounding.length; i++) {
    const { d, row } = span(s.sounding[i - 1]!.midi, fs[i - 1]!, s.sounding[i]!.midi, fs[i]!, p.handScale);
    if (d > row.maxPrac || d < row.minPrac) return INFEASIBLE;
    if (d > row.maxComf) c += w.stretch * (d - row.maxComf);
    if (d < row.minComf) c += w.stretch * (row.minComf - d);
    if (d > row.maxRel) c += 0.5 * w.largeSpan * (d - row.maxRel);
    if (d < row.minRel) c += 0.5 * w.smallSpan * (row.minRel - d);
  }
  return c;
}

/** 앞 시점과 이번 시점을 바깥·안쪽 성부로 잇는 비용 */
function linkCost(a: Slice, fa: readonly Finger[], b: Slice, fb: readonly Finger[], p: FingeringParams): number {
  const fin = (s: Slice, fs: readonly Finger[], note: FingeringNote) => fs[s.sounding.indexOf(note)]!;
  const aTop = a.fresh.at(-1)!;
  const bTop = b.fresh.at(-1)!;
  let c = pairCost(aTop, fin(a, fa, aTop), bTop, fin(b, fb, bTop), p);
  if (a.fresh.length >= 2 && b.fresh.length >= 2) c += pairCost(a.fresh[0]!, fin(a, fa, a.fresh[0]!), b.fresh[0]!, fin(b, fb, b.fresh[0]!), p);
  return c;
}

export function fingerPolyphonic(req: PolyphonicRequest): PolyphonicResult {
  const p = req.params;
  const norm = req.notes.map((x) => (req.hand === 'L' ? { ...x, midi: mirrorForLeftHand(x.midi) } : x));
  const built = buildSlices(norm);
  const { slices, unassigned, aliases } = built;
  if (slices.length === 0) return { fingers: {}, infeasible: [], needsReview: [], unassigned };
  // 대표 음의 고정 번호: 대표나 같은 음 중 하나라도 고정이면 그 번호
  const constraints: Record<string, Finger> = { ...req.constraints };
  for (const [rep, dups] of aliases) {
    const f = constraints[rep] ?? dups.map((d) => req.constraints[d]).find(Boolean);
    if (f) constraints[rep] = f;
  }

  const rows: State[][] = [];
  slices.forEach((s, t) => {
    const prevRow = rows[t - 1];
    const prevSlice = slices[t - 1];
    const row: State[] = [];
    for (const fs of COMBOS[s.sounding.length]!) {
      let own = shapeCost(s, fs, p);
      s.sounding.forEach((note, i) => {
        const fixed = constraints[note.id];
        if (fixed && s.fresh.includes(note) && fixed !== fs[i]) own += LOCK_VIOLATION;
      });
      if (!prevRow || !prevSlice) {
        row.push({ fingers: fs, cost: own, prev: -1, bad: own >= INFEASIBLE });
        continue;
      }
      let best: State | null = null;
      prevRow.forEach((ps, pi) => {
        // 지속 중인 음은 앞 상태와 같은 손가락이어야 한다
        const consistent = s.sounding.every((note, i) => {
          const k = prevSlice.sounding.indexOf(note);
          return k < 0 || ps.fingers[k] === fs[i];
        });
        // 이어지지 않는 배정(예: 지속음 아래로 새 음이 들어와 순서가 맞지 않음)도 불가능 비용으로 남겨 항상 해를 낸다
        const link = linkCost(prevSlice, ps.fingers, s, fs, p) + (consistent ? 0 : INFEASIBLE);
        const c = ps.cost + own + link;
        if (!best || c < best.cost) best = { fingers: fs, cost: c, prev: pi, bad: own >= INFEASIBLE || link >= INFEASIBLE };
      });
      row.push(best!);
    }
    rows.push(row);
  });

  // 역추적
  const fingers: Record<string, Finger> = {};
  const infeasible = new Set<string>();
  const review = new Set<string>();
  let si = rows.at(-1)!.reduce((bi, st, i, arr) => (st.cost < arr[bi]!.cost ? i : bi), 0);
  for (let t = slices.length - 1; t >= 0; t--) {
    const s = slices[t]!;
    const st = rows[t]![si]!;
    s.sounding.forEach((note, i) => {
      if (!s.fresh.includes(note)) return;
      const fixed = constraints[note.id];
      fingers[note.id] = fixed ?? st.fingers[i]!;
      if (st.bad || (fixed && fixed !== st.fingers[i])) infeasible.add(note.id);
      else if (s.review) review.add(note.id);
    });
    si = st.prev;
  }
  // 최종 번호(고정 번호로 덮어쓴 뒤) 기준으로 같은 순간의 손가락 순서를 다시 검사 (리뷰 M1)
  for (const s of slices) {
    const fs = s.sounding.map((x) => fingers[x.id]!);
    if (fs.some((f, i) => i > 0 && f <= fs[i - 1]!)) s.fresh.forEach((x) => infeasible.add(x.id));
  }
  const expand = (ids: Iterable<string>) => [...ids].flatMap((id) => [id, ...(aliases.get(id) ?? [])]);
  for (const [rep, dups] of aliases) for (const d of dups) if (fingers[rep]) fingers[d] = fingers[rep]!;
  const order = new Map(req.notes.map((x, i) => [x.id, i]));
  const sorted = (ids: string[]) => ids.sort((a, b) => order.get(a)! - order.get(b)!);
  return {
    fingers,
    infeasible: sorted(expand(infeasible)),
    needsReview: sorted(expand([...review].filter((id) => !infeasible.has(id)))),
    unassigned,
  };
}
