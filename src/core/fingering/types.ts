export type Hand = 'L' | 'R';
export type Finger = 1 | 2 | 3 | 4 | 5;

export const FINGERS: readonly Finger[] = [1, 2, 3, 4, 5];

/** 운지 엔진 입력용 음 (한 손, 동시 발음 없음) */
export interface FingeringNote {
  readonly id: string;
  readonly midi: number;
  readonly onSec: number;
  readonly offSec: number;
}

export interface FingeringParams {
  /** 손 크기 배율: 작은 손 0.85 / 보통 1 / 큰 손 1.15 — 벌림 한계에 곱함 */
  readonly handScale: number;
  /** 이 IOI(초)보다 짧으면 "빠른" 반복음으로 보고 손가락 교체를 선호 */
  readonly fastRepeatSec: number;
  /** 이 시간(초) 이상 IOI면 실용 벌림 한계를 넘어도 손 이동으로 연주 가능 */
  readonly repositionSec: number;
  /** 앞 음이 끝나고 이 시간(초) 이상 쉬면 프레이즈 경계로 보고 전이 비용을 감면 */
  readonly phraseRestSec: number;
  readonly weights: Readonly<RuleWeights>;
}

export interface RuleWeights {
  stretch: number;
  smallSpan: number;
  largeSpan: number;
  positionChangeCount: number;
  positionChangeSize: number;
  weakFinger: number;
  threeFourFive: number;
  threeToFour: number;
  fourOnBlack: number;
  thumbOnBlack: number;
  fiveOnBlack: number;
  thumbPassing: number;
  sameFingerNewKey: number;
  fastRepeatSameFinger: number;
  repeatFingerChange: number;
  reposition: number;
  /** 시간이 부족한 손 이동(빠른 도약) 가중치 */
  fastLeap: number;
  phraseResetFactor: number;
}

export interface FingeringRequest {
  readonly hand: Hand;
  readonly notes: readonly FingeringNote[];
  /** 잠금·원본 운지: 하드 제약 */
  readonly constraints: Readonly<Record<string, Finger>>;
  readonly params: FingeringParams;
}

export interface FingeringResult {
  readonly engineId: string;
  readonly fingers: Readonly<Record<string, Finger>>;
  /** 물리적으로 불가능한 전이에 걸린 음 id (잠금 충돌 등) — 검토 필요 */
  readonly infeasible: readonly string[];
  /** 연주는 가능하지만 사람이 확인해야 할 음 id (빠른 도약 등) */
  readonly needsReview: readonly string[];
  readonly totalCost: number;
  /** 0~1: 주변을 고정했을 때 이 손가락이 다른 선택지보다 얼마나 확실히 나은지 (고정한 음은 1) */
  readonly confidence: Readonly<Record<string, number>>;
  /** 다른 선택지 (최대 2개, 비용 차이 작은 순) */
  readonly alternatives: Readonly<Record<string, readonly Alternative[]>>;
}

export interface Alternative {
  readonly finger: Finger;
  /** 추천 운지보다 늘어나는 비용 */
  readonly deltaCost: number;
  /** 사람이 읽을 이유 (예: "엄지가 검은 건반") */
  readonly reasons: readonly string[];
}
