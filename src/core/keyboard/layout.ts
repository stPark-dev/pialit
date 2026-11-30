/**
 * 건반 기하: 가상 건반과 피아노 롤이 같은 함수를 써서 픽셀 단위로 정렬된다 (PRC-21).
 */
export interface KeyRect {
  readonly midi: number;
  readonly x: number;
  readonly width: number;
  readonly black: boolean;
}

export interface KeyboardLayout {
  readonly low: number;
  readonly high: number;
  readonly whiteWidth: number;
  readonly keys: readonly KeyRect[];
}

const BLACK = new Set([1, 3, 6, 8, 10]);
const BLACK_WIDTH_RATIO = 0.6;
/** 검은 건반 중심의 흰 건반 경계 대비 오프셋 (흰 건반 폭 비율) — 실제 건반처럼 약간 비대칭 */
const BLACK_OFFSET: Readonly<Record<number, number>> = { 1: -0.08, 3: 0.08, 6: -0.12, 8: 0, 10: 0.12 };

export function isBlackKey(midi: number): boolean {
  return BLACK.has(((midi % 12) + 12) % 12);
}

export function keyboardLayout(low: number, high: number, widthPx: number): KeyboardLayout {
  if (!(high > low) || !(widthPx > 0)) throw new Error('건반 범위 또는 폭이 올바르지 않습니다');
  const lo = isBlackKey(low) ? low - 1 : low;
  const hi = isBlackKey(high) ? high + 1 : high;
  let whites = 0;
  for (let m = lo; m <= hi; m++) if (!isBlackKey(m)) whites++;
  const w = widthPx / whites;
  const keys: KeyRect[] = [];
  let wi = 0;
  for (let m = lo; m <= hi; m++) {
    if (!isBlackKey(m)) {
      keys.push({ midi: m, x: wi * w, width: w, black: false });
      wi++;
    } else {
      const boundary = wi * w;
      const bw = w * BLACK_WIDTH_RATIO;
      const center = boundary + BLACK_OFFSET[((m % 12) + 12) % 12]! * w;
      keys.push({ midi: m, x: center - bw / 2, width: bw, black: true });
    }
  }
  return { low: lo, high: hi, whiteWidth: w, keys };
}

export function keyRect(layout: KeyboardLayout, midi: number): KeyRect | null {
  if (midi < layout.low || midi > layout.high) return null;
  return layout.keys[midi - layout.low] ?? null;
}
