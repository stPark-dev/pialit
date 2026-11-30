/**
 * 운지 일치율 (Nakamura, Saito, Yoshii 2020).
 * gen: 정답 운지별 일치율의 평균 / high: 최댓값 / soft: 어느 정답과든 일치한 음의 비율.
 * M_rec(정답 간 전환 허용)은 아직 구현하지 않았다.
 */
export interface MatchRates {
  readonly gen: number;
  readonly high: number;
  readonly soft: number;
  readonly notes: number;
  /** (음, 주석자) 쌍 중 주석자가 실제로 라벨한 비율. 다른 손으로 분류한 음 등은 그 주석자 계산에서 빠진다 */
  readonly coverage: number;
}

/**
 * 평가 대상 음 = 정답들에 한 번이라도 등장한 음. 추정값이 없는 음은 불일치.
 * 각 주석자의 일치율은 그 주석자가 라벨한 음만으로 계산한다.
 */
export function matchRates(
  estimate: Readonly<Record<string, number>>,
  groundTruths: readonly Readonly<Record<string, number>>[],
): MatchRates {
  if (groundTruths.length === 0) throw new Error('정답 운지가 하나 이상 필요합니다');
  const ids = [...new Set(groundTruths.flatMap((gt) => Object.keys(gt)))];
  if (ids.length === 0) throw new Error('평가할 음이 없습니다');
  const rates = groundTruths
    .map((gt) => ids.filter((id) => id in gt))
    .map((labeled, k) => (labeled.length === 0 ? null : labeled.filter((id) => estimate[id] === groundTruths[k]![id]).length / labeled.length))
    .filter((r): r is number => r !== null);
  const soft = ids.filter((id) => groundTruths.some((gt) => id in gt && gt[id] === estimate[id])).length / ids.length;
  const labeledPairs = groundTruths.reduce((n, gt) => n + ids.filter((id) => id in gt).length, 0);
  return {
    gen: rates.reduce((a, b) => a + b, 0) / rates.length,
    high: Math.max(...rates),
    soft,
    notes: ids.length,
    coverage: labeledPairs / (ids.length * groundTruths.length),
  };
}
