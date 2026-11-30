const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

export function isBlack(midi: number): boolean {
  return BLACK_PITCH_CLASSES.has(((midi % 12) + 12) % 12);
}

/**
 * 왼손 문제를 오른손 문제로 바꾸는 거울 변환.
 * D(62)를 축으로 뒤집으면 흰/검은 건반 배치가 그대로 보존된다
 * (C↔E, C#↔D#, F↔B, F#↔A#, G↔A, G#↔G#).
 */
export function mirrorForLeftHand(midi: number): number {
  return 124 - midi;
}
