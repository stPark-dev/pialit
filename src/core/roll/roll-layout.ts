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

/**
 * 롤 막대 안 손가락 번호의 세로 위치: 화면에 보이는 부분의 가운데.
 * 막대 아래 끝(건반에 닿는 곳)에 두면 건반 위에 겹쳐 잘 안 보이므로 가운데에 둔다.
 * @param topReserve 막대 위쪽에 R/L 표시가 차지하는 높이 (그 아래 영역의 가운데)
 * @returns 그릴 자리가 없으면 null
 */
export function fingerLabelY(y: number, height: number, canvasHeight: number, topReserve = 0): number | null {
  const top = Math.max(y + topReserve, 0);
  const bottom = Math.min(y + height, canvasHeight);
  // 번호 상자(높이 16px)가 들어갈 자리가 없으면 그리지 않는다 (화면 끝에서 잘린 번호 방지)
  if (bottom - top < LABEL_BOX) return null;
  return (top + bottom) / 2;
}

const LABEL_BOX = 16;
