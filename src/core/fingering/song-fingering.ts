/**
 * 곡 전체 운지 (Phase 1): 손별로 "그 순간 가장 바깥쪽 음"(오른손 최고음·왼손 최저음)만 단선율 엔진으로 계산.
 * - 동시에 시작한 화음의 안쪽 음, 그리고 선율선 아래(위)에서 지속되는 음은 화음 엔진(Phase 3) 전까지 "미지원".
 * - 미지원 음과 같은 시간에 울리는 선율선 음은 엔진이 그 손가락 점유를 모르므로 "검토 필요".
 * 임의 번호를 넣지 않는다.
 */
import { recommendFingering } from './engine';
import type { Alternative, Finger, FingeringParams, Hand } from './types';
import type { SongNote } from '../model/song';
import { NoteTimeIndex } from '../model/time-index';

/** 이 시간(초) 안에 시작한 음은 동시 발음으로 본다 */
const CHORD_WINDOW_SEC = 0.03;
/** 이 이하의 겹침은 연주 MIDI의 레가토 겹침으로 보고 다성부로 취급하지 않는다 */
const LEGATO_OVERLAP_SEC = 0.08;

export interface SongFingering {
  readonly fingers: Readonly<Record<string, Finger>>;
  readonly unsupported: readonly string[];
  readonly needsReview: readonly string[];
  readonly infeasible: readonly string[];
  /** 악보에 원래 적혀 있던 번호 (FNG-06) */
  readonly fromScore: readonly string[];
  /** 사용자가 고정한 번호 (FNG-05, 07) */
  readonly fromUser: readonly string[];
  readonly confidence: Readonly<Record<string, number>>;
  readonly alternatives: Readonly<Record<string, readonly Alternative[]>>;
}

const outer = (hand: Hand, a: SongNote, b: SongNote) => (hand === 'R' ? b.midi > a.midi : b.midi < a.midi);

function melodyLine(notes: readonly SongNote[], hand: Hand): { line: SongNote[]; rest: SongNote[] } {
  const sorted = notes.filter((n) => n.hand === hand).sort((a, b) => a.onSec - b.onSec || a.midi - b.midi);
  const line: SongNote[] = [];
  const rest: SongNote[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j]!.onSec - sorted[i]!.onSec <= CHORD_WINDOW_SEC) j++;
    const group = sorted.slice(i, j);
    const pick = group.reduce((a, b) => (outer(hand, a, b) ? b : a));
    rest.push(...group.filter((n) => n !== pick));
    const cur = line[line.length - 1];
    const held = cur && cur.offSec - LEGATO_OVERLAP_SEC > pick.onSec;
    if (!held) line.push(pick);
    else if (outer(hand, cur, pick)) {
      rest.push(line.pop()!);
      line.push(pick);
    } else rest.push(pick);
    i = j;
  }
  return { line, rest };
}

/**
 * @param scoreFingers 악보에 적힌 번호 — 선율선 음은 고정 제약, 그 밖의 음은 그대로 표시 (FNG-06)
 */
export function fingerSong(
  notes: readonly SongNote[],
  params: FingeringParams,
  scoreFingers: Readonly<Record<string, Finger>> = {},
  userFingers: Readonly<Record<string, Finger>> = {},
): SongFingering {
  const fingers: Record<string, Finger> = {};
  const unsupported: string[] = [];
  const confidence: Record<string, number> = {};
  const alternatives: Record<string, readonly Alternative[]> = {};
  const fromUser = notes.filter((n) => userFingers[n.id]).map((n) => n.id);
  const fromScore = notes.filter((n) => scoreFingers[n.id] && !userFingers[n.id]).map((n) => n.id);
  // 사용자 고정 > 악보 원래 번호
  const fixed: Record<string, Finger> = { ...scoreFingers, ...userFingers };
  const needsReview = new Set<string>();
  const infeasible: string[] = [];
  for (const hand of ['R', 'L'] as const) {
    const { line, rest } = melodyLine(notes, hand);
    for (const n of rest) {
      const sf = fixed[n.id];
      if (sf) fingers[n.id] = sf;
      else unsupported.push(n.id);
    }
    if (line.length === 0) continue;
    const constraints = Object.fromEntries(line.filter((n) => fixed[n.id]).map((n) => [n.id, fixed[n.id]!]));
    const res = recommendFingering({
      hand,
      notes: line.map((n) => ({ id: n.id, midi: n.midi, onSec: n.onSec, offSec: Math.max(n.onSec, n.offSec) })),
      constraints,
      params,
    });
    Object.assign(fingers, res.fingers);
    Object.assign(confidence, res.confidence);
    Object.assign(alternatives, res.alternatives);
    res.needsReview.forEach((id) => needsReview.add(id));
    infeasible.push(...res.infeasible);
    const restIdx = new NoteTimeIndex(rest);
    for (const n of line) {
      const overlap = restIdx
        .overlapping(n.onSec, n.offSec)
        .some((u) => u.onSec < n.offSec - LEGATO_OVERLAP_SEC && u.offSec - LEGATO_OVERLAP_SEC > n.onSec);
      // 악보에 원래 적힌 번호는 의심하지 않는다
      if (overlap && !fixed[n.id]) needsReview.add(n.id);
    }
  }
  return { fingers, unsupported, needsReview: [...needsReview].filter((id) => !userFingers[id]), infeasible, fromScore, fromUser, confidence, alternatives };
}

/** 화면 표시용: 추천 번호와 검토 필요 여부. 운지가 없는 음(미지원)은 null */
export function fingerDisplay(f: SongFingering | null, id: string): { finger: Finger; review: boolean } | null {
  const finger = f?.fingers[id];
  if (!f || !finger) return null;
  return { finger, review: f.needsReview.includes(id) || f.infeasible.includes(id) };
}
