/** 응답 등급 (QZ-10): 정답 여부 + 사용자 중앙값 대비 응답 시간 */
export type Grade = 'again' | 'hard' | 'good' | 'easy';

const DEFAULT_MEDIAN_MS = 2500;
const MIN_HISTORY = 5;

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** 등급 기준이 되는 사용자 응답 시간 중앙값 (기록이 적으면 기본값) */
export function medianMs(history: readonly number[]): number {
  return history.length < MIN_HISTORY ? DEFAULT_MEDIAN_MS : median(history);
}

export function gradeAnswer(correct: boolean, responseMs: number, userMedianMs: number): Grade {
  if (!correct) return 'again';
  if (responseMs > userMedianMs * 1.5) return 'hard';
  if (responseMs < userMedianMs * 0.6) return 'easy';
  return 'good';
}
