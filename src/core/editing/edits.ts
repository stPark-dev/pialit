/**
 * 사용자 수정 레이어 (LIB-06, ARCHITECTURE.md §4.1 ④): 원본(악보·MIDI)과 따로 저장한다.
 * 손가락 번호는 고정(잠금) 값으로 엔진에 제약으로 들어가고, 손 바꾸기는 곡의 손 할당을 덮어쓴다.
 */
import type { Finger, Hand } from '../fingering/types';
import { FINGERS } from '../fingering/types';
import type { Song } from '../model/song';
import { NoteTimeIndex } from '../model/time-index';

export interface UserEdits {
  readonly songId: string;
  /** 수정이 기준으로 한 원본 파일 해시 (원본이 바뀌면 재매칭 필요) */
  readonly basedOnSourceHash: string;
  readonly fingering: Readonly<Record<string, Finger>>;
  readonly hand: Readonly<Record<string, Hand>>;
  readonly updatedAt: number;
}

export function emptyEdits(songId: string, sourceHash: string, now: number): UserEdits {
  return { songId, basedOnSourceHash: sourceHash, fingering: {}, hand: {}, updatedAt: now };
}

export function setFinger(e: UserEdits, id: string, finger: Finger, now: number): UserEdits {
  if (!FINGERS.includes(finger)) throw new Error(`손가락 번호는 1~5입니다: ${String(finger)}`);
  return { ...e, fingering: { ...e.fingering, [id]: finger }, updatedAt: now };
}

export function clearFinger(e: UserEdits, id: string, now: number): UserEdits {
  const { [id]: _removed, ...rest } = e.fingering;
  return { ...e, fingering: rest, updatedAt: now };
}

export function setHand(e: UserEdits, ids: readonly string[], hand: Hand, now: number): UserEdits {
  const next = { ...e.hand };
  for (const id of ids) next[id] = hand;
  return { ...e, hand: next, updatedAt: now };
}

/** 손 수정만 지운다 (원래 손으로 되돌림) */
export function clearHands(e: UserEdits, ids: readonly string[], now: number): UserEdits {
  if (ids.length === 0) return e;
  const drop = new Set(ids);
  return { ...e, hand: Object.fromEntries(Object.entries(e.hand).filter(([id]) => !drop.has(id))), updatedAt: now };
}

/** 지정한 음들의 번호·손 수정을 지운다 ("이 구간 다시 계산") */
export function clearRange(e: UserEdits, ids: readonly string[], now: number): UserEdits {
  const drop = new Set(ids);
  return {
    ...e,
    fingering: Object.fromEntries(Object.entries(e.fingering).filter(([id]) => !drop.has(id))),
    hand: Object.fromEntries(Object.entries(e.hand).filter(([id]) => !drop.has(id))),
    updatedAt: now,
  };
}

export function lockedFingers(e: UserEdits | null): Readonly<Record<string, Finger>> {
  return e?.fingering ?? {};
}

/** 손 수정을 반영한 새 곡 (원래 곡은 그대로) */
export function withHandOverrides(song: Song, e: UserEdits | null): Song {
  if (!e || Object.keys(e.hand).length === 0) return song;
  const notes = song.notes.map((n) => (e.hand[n.id] && e.hand[n.id] !== n.hand ? { ...n, hand: e.hand[n.id]! } : n));
  return { ...song, notes, index: new NoteTimeIndex(notes) };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 저장·백업 데이터 형식 검사 */
export function isUserEdits(v: unknown): v is UserEdits {
  if (!isObj(v) || typeof v.songId !== 'string' || typeof v.basedOnSourceHash !== 'string' || typeof v.updatedAt !== 'number') return false;
  if (!isObj(v.fingering) || !isObj(v.hand)) return false;
  if (Object.keys(v.fingering).length > 100_000 || Object.keys(v.hand).length > 100_000) return false;
  return Object.values(v.fingering).every((f) => FINGERS.includes(f as Finger)) && Object.values(v.hand).every((h) => h === 'L' || h === 'R');
}
