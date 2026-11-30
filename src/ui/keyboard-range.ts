import type { Song } from '../core/model/song';

/** 곡 음역에 맞춘 건반 범위: 여유 2반음, 최소 2옥타브, 88건반 안 */
export function keyboardRange(song: Song | null): [number, number] {
  if (!song) return [48, 84];
  let lo = Math.max(21, song.lowest - 2);
  let hi = Math.min(108, song.highest + 2);
  while (hi - lo < 24) {
    if (lo > 21) lo--;
    if (hi - lo < 24 && hi < 108) hi++;
  }
  return [lo, hi];
}
