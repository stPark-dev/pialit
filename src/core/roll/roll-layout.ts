/** 피아노 롤 음 사각형 계산 (순수 함수). 바닥 = 현재 시각, 위 = 미래. 시간 축은 곡 시간(초). */
import { keyRect, type KeyboardLayout } from '../keyboard/layout';
import type { SongNote } from '../model/song';
import { NoteTimeIndex } from '../model/time-index';

export interface RollRect {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly black: boolean;
  readonly note: SongNote;
}

export function rollRects(
  notes: readonly SongNote[] | NoteTimeIndex<SongNote>,
  layout: KeyboardLayout,
  nowSec: number,
  opts: { readonly heightPx: number; readonly pxPerSec: number },
): RollRect[] {
  const horizon = nowSec + opts.heightPx / opts.pxPerSec;
  const out: RollRect[] = [];
  const candidates = notes instanceof NoteTimeIndex ? notes.overlapping(nowSec, horizon) : notes;
  for (const n of candidates) {
    if (n.offSec < nowSec || n.onSec > horizon) continue;
    const k = keyRect(layout, n.midi);
    if (!k) continue;
    const bottom = opts.heightPx - (n.onSec - nowSec) * opts.pxPerSec;
    const h = (n.offSec - n.onSec) * opts.pxPerSec;
    out.push({ id: n.id, x: k.x, y: bottom - h, w: k.width, h, black: k.black, note: n });
  }
  return out;
}

/** 롤 좌표(건반 레이아웃 x, 화면 y)에 있는 음. 겹치면 폭이 좁은(검은 건반) 음, 같으면 나중에 그린 음 */
export function hitRollRect(rects: readonly RollRect[], x: number, y: number): RollRect | null {
  let best: RollRect | null = null;
  for (const r of rects) {
    if (x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
    if (!best || r.w <= best.w) best = r;
  }
  return best;
}
