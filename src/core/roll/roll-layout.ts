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
 * 롤 막대 안 손가락 번호의 세로 위치: 보이는 부분의 아래쪽 끝 바로 위 (레퍼런스 디자인 — 번호가 늘 "칠 순간" 쪽에).
 * 흰 글자 + 어두운 외곽선이라 건반 가까이에서도 읽힌다. 짧은 막대는 상자가 막대 안에 들어가게 올린다.
 * @param topReserve 막대 위쪽에 R/L 표시가 차지하는 높이 (그와 겹치지 않게)
 * @param boxHeight 번호 상자 높이 (글자 크기 + 2)
 * @returns 그릴 자리가 없으면 null (보이는 막대가 8px 미만)
 */
export function fingerLabelY(y: number, height: number, canvasHeight: number, topReserve = 0, boxHeight = 16): number | null {
  const top = Math.max(y + topReserve, 0);
  const bottom = Math.min(y + height, canvasHeight);
  if (bottom - top >= boxHeight) return Math.max(bottom - boxHeight / 2 - 3, top + boxHeight / 2);
  // 글자보다 짧은 막대(짧은 음): 보이는 막대의 가운데 (R/L 자리 무시 — 짧은 막대엔 R/L이 없거나 좁음). 너무 짧으면 생략
  const vTop = Math.max(y, 0);
  if (bottom - vTop < MIN_SHORT_BAR) return null;
  // 상자가 캔버스 위·아래로 잘리지 않게 안쪽으로
  return Math.min(Math.max((vTop + bottom) / 2, boxHeight / 2), canvasHeight - boxHeight / 2);
}

/** 이보다 짧은 막대에는 번호를 생략 (연속된 음의 번호끼리 겹침은 그릴 때 같은 세로줄을 보고 건너뜀) */
const MIN_SHORT_BAR = 8;

/** 손가락 번호 글자 크기(px): 보통 15px, 좁은 막대는 최소 12px (외곽선 덕에 막대 밖으로 나가도 읽힘). 3px 미만 막대에는 그리지 않음 */
export function fingerFontPx(barWidth: number): number | null {
  if (barWidth < 3) return null;
  return Math.max(12, Math.min(15, Math.floor(barWidth) + 2));
}
