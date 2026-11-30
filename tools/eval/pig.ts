/**
 * PIG(Piano Fingering Dataset) 운지 파일 파서.
 * 형식은 PIG README 기준(noteID onset offset spelledPitch onVel offVel channel finger) — 실제 파일로 재확인 필요.
 * PIG 데이터는 비영리·학술 용도만 허용되며 저장소에 커밋하지 않는다 (data/pig 는 .gitignore).
 */
import type { Finger, Hand } from '../../src/core/fingering/types';

export interface PigNote {
  readonly id: string;
  readonly onSec: number;
  readonly offSec: number;
  readonly midi: number;
  readonly hand: Hand;
  /** 손가락 교체("3_1")의 경우 첫 손가락 */
  readonly finger: Finger;
  readonly substitution?: readonly Finger[];
}

const STEP: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function spelledToMidi(s: string): number {
  const m = /^([A-G])([#b]*)(-?\d+)$/.exec(s);
  if (!m) throw new Error(`알 수 없는 음높이 표기: ${s}`);
  const alter = [...m[2]!].reduce((a, ch) => a + (ch === '#' ? 1 : -1), 0);
  return (Number(m[3]) + 1) * 12 + STEP[m[1]!]! + alter;
}

function toFinger(n: number, line: number): Finger {
  const f = Math.abs(n);
  if (!(f >= 1 && f <= 5)) throw new Error(`PIG ${line}번째 줄: 손가락 번호 ${n}가 범위를 벗어났습니다`);
  return f as Finger;
}

export function parsePigFile(text: string): PigNote[] {
  const out: PigNote[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('//')) return;
    const cols = line.split(/\s+/);
    if (cols.length < 8) throw new Error(`PIG ${i + 1}번째 줄: 열이 ${cols.length}개입니다 (8개 필요)`);
    const [id, on, off, pitch, , , channel, fingerCol] = cols as [string, string, string, string, string, string, string, string];
    const fingers = fingerCol.split('_').map((x) => toFinger(Number(x), i + 1));
    out.push({
      id,
      onSec: Number(on),
      offSec: Number(off),
      midi: spelledToMidi(pitch),
      hand: channel === '0' ? 'R' : 'L',
      finger: fingers[0]!,
      ...(fingers.length > 1 ? { substitution: fingers } : {}),
    });
  });
  return out;
}

/**
 * 단선율 엔진 평가용: 손별로 같은 시작 시각의 음 중 오른손은 최고음, 왼손은 최저음만 남긴다.
 * (화음 엔진은 Phase 3 — 그 전까지 PIG 평가는 이 부분집합에서만 수행)
 */
export function skyline(notes: readonly PigNote[], hand: Hand): PigNote[] {
  const byOnset = new Map<number, PigNote>();
  for (const n of notes) {
    if (n.hand !== hand) continue;
    const cur = byOnset.get(n.onSec);
    const better = !cur || (hand === 'R' ? n.midi > cur.midi : n.midi < cur.midi);
    if (better) byOnset.set(n.onSec, n);
  }
  return [...byOnset.values()].sort((a, b) => a.onSec - b.onSec);
}
