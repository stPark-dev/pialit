/**
 * 곡 전체 운지: 손별로 "단선율 구간"과 "화음·다성부 구간"을 나눠 계산한다.
 * - 단선율 구간: 단선율 엔진(2차 Viterbi, 3음 규칙·신뢰도·대안 포함)
 * - 화음·다성부 구간(동시에 누르거나 지속음 위로 다른 음을 누르는 곳): 화음 엔진(시간 슬라이스 DP)
 * - 구간 경계: 앞 구간의 마지막 바깥 성부 음을 손가락 고정으로 다음 구간 앞에 붙여 이어지게 한다
 * 한 손 6음 이상 동시 시작은 번호를 넣지 않는다(미지원). 임의 번호를 넣지 않는다.
 */
import { recommendFingering } from './engine';
import { fingerPolyphonic } from './chord-engine';
import type { Alternative, Finger, FingeringNote, FingeringParams, Hand } from './types';
import type { SongNote } from '../model/song';

/** 이 이하의 겹침은 연주 MIDI의 레가토 겹침으로 보고 다성부로 취급하지 않는다 */
const LEGATO_OVERLAP_SEC = 0.08;
/** 이 시간(초) 안에 시작한 음은 동시 발음으로 본다 */
const CHORD_WINDOW_SEC = 0.03;

export interface SongFingering {
  readonly fingers: Readonly<Record<string, Finger>>;
  readonly unsupported: readonly string[];
  readonly needsReview: readonly string[];
  readonly infeasible: readonly string[];
  /** 악보에 원래 적혀 있던 번호 (FNG-06) */
  readonly fromScore: readonly string[];
  /** 사용자가 고정한 번호 (FNG-05, 07) */
  readonly fromUser: readonly string[];
  /** 단선율 구간의 음만 (화음 구간은 아직 없음) */
  readonly confidence: Readonly<Record<string, number>>;
  readonly alternatives: Readonly<Record<string, readonly Alternative[]>>;
}

interface Run {
  readonly poly: boolean;
  readonly notes: readonly FingeringNote[];
}

const toNote = (n: SongNote): FingeringNote => ({ id: n.id, midi: n.midi, onSec: n.onSec, offSec: Math.max(n.onSec, n.offSec) });

/** 아무 음도 눌려 있지 않은 지점에서 자르고, 한 음짜리 조각은 단선율, 여러 음 조각은 다성부로 묶는다 */
function runsOf(notes: readonly FingeringNote[]): Run[] {
  const sorted = [...notes].sort((a, b) => a.onSec - b.onSec || a.midi - b.midi);
  const pieces: FingeringNote[][] = [];
  let maxOff = -Infinity;
  let groupStart = -Infinity;
  for (const n of sorted) {
    const sameOnset = n.onSec - groupStart <= CHORD_WINDOW_SEC;
    if (!sameOnset && n.onSec >= maxOff - LEGATO_OVERLAP_SEC) {
      pieces.push([]);
      groupStart = n.onSec;
    }
    pieces.at(-1)!.push(n);
    maxOff = Math.max(maxOff, n.offSec);
  }
  const runs: { poly: boolean; notes: FingeringNote[] }[] = [];
  for (const piece of pieces) {
    const poly = piece.length > 1;
    const last = runs.at(-1);
    if (last && last.poly === poly) last.notes.push(...piece);
    else runs.push({ poly, notes: [...piece] });
  }
  return runs;
}

const pickOuter = (group: readonly FingeringNote[], hand: Hand) => group.reduce((a, b) => ((hand === 'R' ? b.midi > a.midi : b.midi < a.midi) ? b : a));

/** 구간의 마지막 / 첫 바깥 성부 음 (오른손 최고음, 왼손 최저음) */
function lastOuter(run: Run, hand: Hand): FingeringNote {
  const lastOn = run.notes.at(-1)!.onSec;
  return pickOuter(run.notes.filter((n) => lastOn - n.onSec <= CHORD_WINDOW_SEC), hand);
}
function firstOuter(run: Run, hand: Hand): FingeringNote {
  const firstOn = run.notes[0]!.onSec;
  return pickOuter(run.notes.filter((n) => n.onSec - firstOn <= CHORD_WINDOW_SEC), hand);
}

/**
 * @param scoreFingers 악보에 적힌 번호 — 고정 제약 (FNG-06)
 * @param userFingers 사용자가 고정한 번호 — 악보 번호보다 우선 (FNG-05, 07)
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
  const needsReview = new Set<string>();
  const infeasible = new Set<string>();
  const fromUser = notes.filter((n) => userFingers[n.id]).map((n) => n.id);
  const fromScore = notes.filter((n) => scoreFingers[n.id] && !userFingers[n.id]).map((n) => n.id);
  const fixed: Record<string, Finger> = { ...scoreFingers, ...userFingers };

  for (const hand of ['R', 'L'] as const) {
    let prev: { note: FingeringNote; finger: Finger } | null = null;
    const runs = runsOf(notes.filter((n) => n.hand === hand).map(toNote));
    runs.forEach((run, ri) => {
      const own = new Set(run.notes.map((n) => n.id));
      const first = run.notes[0]!;
      const constraints: Record<string, Finger> = Object.fromEntries(run.notes.filter((n) => fixed[n.id]).map((n) => [n.id, fixed[n.id]!]));
      const input: FingeringNote[] = [...run.notes];
      if (prev) {
        // 앞 구간 끝 음(손가락 고정)을 앞에 붙여 이어지게 한다. 이번 구간 첫 화음과 한 순간으로 묶이지 않게 당겨 둔다 (리뷰 L7)
        const onSec = Math.min(prev.note.onSec, first.onSec - CHORD_WINDOW_SEC - 1e-3);
        const id = `__prev__${prev.note.id}`;
        input.unshift({ ...prev.note, id, onSec, offSec: Math.max(onSec, Math.min(prev.note.offSec, first.onSec)) });
        constraints[id] = prev.finger;
      }
      const next = runs[ri + 1];
      const tail = next ? firstOuter(next, hand) : null;
      if (tail && fixed[tail.id]) {
        // 다음 구간 첫 바깥 음에 고정 번호가 있으면 뒤에 붙여 미리 본다 — 그 번호와 이어지는 끝 손가락을 고르게 (리뷰 M3).
        // 고정이 없을 때는 붙이지 않는다: 화음의 바깥 음 하나만으로는 화음 손 모양을 대표하지 못해 오히려 왜곡된다. 결과에서는 뺀다
        const id = `__next__${tail.id}`;
        input.push({ ...tail, id });
        constraints[id] = fixed[tail.id]!;
      }
      const keep = (ids: readonly string[]) => ids.filter((id) => own.has(id));
      if (run.poly) {
        const r = fingerPolyphonic({ hand, notes: input, constraints, params });
        for (const id of keep(Object.keys(r.fingers))) fingers[id] = r.fingers[id]!;
        unsupported.push(...keep(r.unassigned));
        keep(r.infeasible).forEach((id) => infeasible.add(id));
        keep(r.needsReview).forEach((id) => needsReview.add(id));
      } else {
        const r = recommendFingering({ hand, notes: input, constraints, params });
        for (const id of keep(Object.keys(r.fingers))) {
          fingers[id] = r.fingers[id]!;
          confidence[id] = r.confidence[id]!;
          alternatives[id] = r.alternatives[id]!;
        }
        keep(r.infeasible).forEach((id) => infeasible.add(id));
        keep(r.needsReview).forEach((id) => needsReview.add(id));
      }
      const outer = lastOuter(run, hand);
      const f = fingers[outer.id];
      prev = f ? { note: outer, finger: f } : null;
    });
  }
  // 악보·사용자 번호에는 "?"를 붙이지 않는다
  return {
    fingers, unsupported, infeasible: [...infeasible], fromScore, fromUser, confidence, alternatives,
    needsReview: [...needsReview].filter((id) => !fixed[id] && !infeasible.has(id)),
  };
}

/** 화면 표시용: 추천 번호와 검토 필요 여부. 운지가 없는 음(미지원)은 null */
export function fingerDisplay(f: SongFingering | null, id: string): { finger: Finger; review: boolean } | null {
  const finger = f?.fingers[id];
  if (!f || !finger) return null;
  return { finger, review: f.needsReview.includes(id) || f.infeasible.includes(id) };
}
