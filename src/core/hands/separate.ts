/**
 * 비용 기반 손 분리 (FINGERING.md §6.2, FNG-10).
 *
 * 곡을 "음이 시작되는 시점"(30ms 안은 하나로)으로 자르고, 각 시점의 음을 음높이로 정렬한 뒤
 * 분할점 하나로 손을 나눈다(아래 = 왼손, 위 = 오른손 → 같은 순간 두 손은 교차하지 않음).
 * 분할점 열을 Viterbi로 고른다. 비용:
 *  - 한 손 폭(지속 중인 음 포함)이 편안 한계 초과 → 비용, 실용 한계 초과 또는 5음 초과 → 매우 큼
 *  - 손 이동: 그 손이 마지막으로 친 위치에서 멀수록, 시간이 짧을수록 큼 (손은 갑자기 멀리 뛰지 않음)
 *  - 음역 사전확률(약하게): 오른손은 낮은 음, 왼손은 높은 음일수록 조금씩 비용 — 가운데 도 고정 분할 아님
 *  - 왼손 위치가 오른손보다 높아지면(시간에 걸친 교차) 비용
 * 지속 중인 음과 손 위치는 각 상태의 최선 경로에서 이어받는다 (근사).
 * 손 교차 연주, 두 손이 같은 음역에서 얽히는 곡은 처리하지 못한다 (§7).
 */
import type { Hand } from '../fingering/types';

export interface HandNote {
  readonly id: string;
  readonly midi: number;
  readonly onSec: number;
  readonly offSec: number;
}

export interface SeparationResult {
  readonly hand: Readonly<Record<string, Hand>>;
  /** 한 손 폭·음 수 한계를 넘는 배정을 피할 수 없었던 음 (잠금 충돌 등) */
  readonly needsReview: readonly string[];
}

export interface SeparationOptions {
  /** 사용자가 정한 손 (하드 제약) */
  readonly locked?: Readonly<Record<string, Hand>>;
  /** 손 크기 배율 (운지 엔진과 같은 값) */
  readonly handScale?: number;
}

const CHORD_WINDOW_SEC = 0.03;
const LEGATO_OVERLAP_SEC = 0.08;
/** 엄지-새끼 벌림 한계 (반음, cost.ts 1-5 행과 같은 값) */
const MAX_COMF = 13;
const MAX_PRAC = 15;
const MAX_NOTES = 5;
const BIG = 1e4;
const LOCK_VIOLATION = 1e6;
const W = { stretch: 2, move: 3, moveFree: 2, range: 1, cross: 4 } as const;

interface Slice {
  readonly onSec: number;
  readonly notes: readonly HandNote[];
}

interface Held {
  readonly note: HandNote;
  readonly hand: Hand;
}

interface HandPos {
  readonly pos: number;
  readonly at: number;
}

interface Cell {
  readonly cost: number;
  readonly prev: number;
  readonly held: readonly Held[];
  readonly L: HandPos | null;
  readonly R: HandPos | null;
}

function slicesOf(notes: readonly HandNote[]): Slice[] {
  const sorted = [...notes].sort((a, b) => a.onSec - b.onSec || a.midi - b.midi);
  const out: Slice[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j]!.onSec - sorted[i]!.onSec <= CHORD_WINDOW_SEC) j++;
    // 로케일과 무관한 id 비교 (결정적 결과, 리뷰 L10)
    out.push({ onSec: sorted[i]!.onSec, notes: sorted.slice(i, j).sort((a, b) => a.midi - b.midi || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) });
    i = j;
  }
  return out;
}

/** 한 손에 동시에 놓인 음들의 비용 (폭·음 수) */
function handLoad(midis: readonly number[], scale: number): number {
  if (midis.length === 0) return 0;
  if (midis.length > MAX_NOTES) return BIG;
  const width = Math.max(...midis) - Math.min(...midis);
  if (width > MAX_PRAC * scale) return BIG;
  return width > MAX_COMF * scale ? W.stretch * (width - MAX_COMF * scale) : 0;
}

function rangePrior(hand: Hand, midi: number): number {
  return W.range * (hand === 'R' ? Math.max(0, 60 - midi) : Math.max(0, midi - 55)) / 12;
}

function moveCost(from: HandPos | null, to: number, now: number): number {
  if (!from) return 0;
  const dist = Math.abs(to - from.pos);
  return (W.move * Math.max(0, dist - W.moveFree)) / 12 / (1 + (now - from.at));
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function separateHands(notes: readonly HandNote[], opts: SeparationOptions = {}): SeparationResult {
  const locked = opts.locked ?? {};
  const scale = opts.handScale ?? 1;
  const slices = slicesOf(notes);
  if (slices.length === 0) return { hand: {}, needsReview: [] };

  const table: Cell[][] = [];
  let prevRow: Cell[] = [{ cost: 0, prev: -1, held: [], L: null, R: null }];
  for (const slice of slices) {
    const k = slice.notes.length;
    const row: Cell[] = [];
    for (let s = 0; s <= k; s++) {
      // 같은 음높이 사이는 분할점이 될 수 없다 (같은 건반을 두 손에 나누지 않음, 리뷰 L5)
      if (s > 0 && s < k && slice.notes[s - 1]!.midi === slice.notes[s]!.midi) {
        row.push({ cost: Infinity, prev: 0, held: [], L: null, R: null });
        continue;
      }
      const left = slice.notes.slice(0, s);
      const right = slice.notes.slice(s);
      let own = 0;
      for (const x of left) own += rangePrior('L', x.midi) + (locked[x.id] === 'R' ? LOCK_VIOLATION : 0);
      for (const x of right) own += rangePrior('R', x.midi) + (locked[x.id] === 'L' ? LOCK_VIOLATION : 0);
      let best: Cell | null = null;
      prevRow.forEach((p, pi) => {
        const held = p.held.filter((h) => h.note.offSec - LEGATO_OVERLAP_SEC > slice.onSec);
        const lMidis = [...held.filter((h) => h.hand === 'L').map((h) => h.note.midi), ...left.map((x) => x.midi)];
        const rMidis = [...held.filter((h) => h.hand === 'R').map((h) => h.note.midi), ...right.map((x) => x.midi)];
        const L = left.length ? { pos: mean(left.map((x) => x.midi)), at: slice.onSec } : p.L;
        const R = right.length ? { pos: mean(right.map((x) => x.midi)), at: slice.onSec } : p.R;
        let c = p.cost + own + handLoad(lMidis, scale) + handLoad(rMidis, scale);
        if (left.length) c += moveCost(p.L, L!.pos, slice.onSec);
        if (right.length) c += moveCost(p.R, R!.pos, slice.onSec);
        if (L && R && L.pos > R.pos) c += W.cross * (1 + (L.pos - R.pos) / 12);
        if (!best || c < best.cost) {
          best = { cost: c, prev: pi, L, R, held: capHeld([...held, ...left.map((note) => ({ note, hand: 'L' as const })), ...right.map((note) => ({ note, hand: 'R' as const }))]) };
        }
      });
      row.push(best!);
    }
    table.push(row);
    prevRow = row;
  }

  // 역추적
  const hand: Record<string, Hand> = {};
  let s = table.at(-1)!.reduce((bi, c, i, arr) => (c.cost < arr[bi]!.cost ? i : bi), 0);
  for (let t = slices.length - 1; t >= 0; t--) {
    slices[t]!.notes.forEach((x, i) => (hand[x.id] = locked[x.id] ?? (i < s ? 'L' : 'R')));
    s = table[t]![s]!.prev;
  }
  return { hand, needsReview: overloaded(slices, hand, scale) };
}

/**
 * 손마다 지속음은 늦게 끝나는 것부터 MAX_NOTES + 1개까지만 기억한다 — 그 이상은 어차피 "6음 이상"으로 같은 비용이고,
 * 끝까지 지속되는 음이 많은 곡에서 시간·메모리가 제곱으로 늘지 않게 한다 (리뷰 M4)
 */
function capHeld(held: readonly Held[]): readonly Held[] {
  const per = (h: Hand) => held.filter((x) => x.hand === h);
  if (per('L').length <= MAX_NOTES + 1 && per('R').length <= MAX_NOTES + 1) return held;
  const keep = (h: Hand) => per(h).sort((a, b) => b.note.offSec - a.note.offSec).slice(0, MAX_NOTES + 1);
  return [...keep('L'), ...keep('R')];
}

/** 최종 배정에서 한 손 한계(폭·음 수)를 넘거나 같은 순간 두 손이 교차한(잠금 때문에) 음 — 검토 필요 */
function overloaded(slices: readonly Slice[], hand: Readonly<Record<string, Hand>>, scale: number): string[] {
  const out = new Set<string>();
  let held: HandNote[] = [];
  for (const slice of slices) {
    held = held.filter((h) => h.offSec - LEGATO_OVERLAP_SEC > slice.onSec);
    const lMax = Math.max(-Infinity, ...slice.notes.filter((x) => hand[x.id] === 'L').map((x) => x.midi));
    const rMin = Math.min(Infinity, ...slice.notes.filter((x) => hand[x.id] === 'R').map((x) => x.midi));
    if (lMax >= rMin) slice.notes.filter((x) => (hand[x.id] === 'L' ? x.midi >= rMin : x.midi <= lMax)).forEach((x) => out.add(x.id)); // 리뷰 L6
    for (const h of ['L', 'R'] as const) {
      const fresh = slice.notes.filter((x) => hand[x.id] === h);
      if (fresh.length === 0) continue;
      const group = [...held.filter((x) => hand[x.id] === h), ...fresh];
      if (handLoad(group.map((x) => x.midi), scale) >= BIG) fresh.forEach((x) => out.add(x.id));
    }
    held = [...held, ...slice.notes];
    if (held.length > 2 * (MAX_NOTES + 1)) {
      const keep = (h: Hand) => held.filter((x) => hand[x.id] === h).sort((a, b) => b.offSec - a.offSec).slice(0, MAX_NOTES + 1);
      held = [...keep('L'), ...keep('R')];
    }
  }
  return [...out];
}
