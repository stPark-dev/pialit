/**
 * 모션 토큰 (DESIGN.md §5.4.1) — JS 쪽 단일 정의. 같은 값을 src/styles/app.css의 CSS 변수로도 둔다
 * (tokens.test.ts가 두 곳이 같은지 검사). 화면에서 지속시간·spring 값을 직접 적지 않는다.
 */
export const DURATION = { instant: 0, fast: 100, quick: 150, normal: 220, smooth: 300, slow: 450, achievement: 600 } as const;
export type DurationName = keyof typeof DURATION;

export const EASE = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export const PRESS_SCALE = 0.97;

/** Motion spring 프리셋 — 과한 바운스 없이 (감쇠비 ≥ 0.8) */
export const SPRING = {
  /** 버튼, 탭, 작은 선택 요소 */
  snappy: { type: 'spring', stiffness: 500, damping: 35, mass: 0.7 },
  /** 카드, 바텀시트, 화면 전환 */
  smooth: { type: 'spring', stiffness: 320, damping: 32, mass: 1 },
  /** 학습 완료, 통계 */
  gentle: { type: 'spring', stiffness: 180, damping: 26, mass: 1 },
} as const;

/** Motion은 초 단위 */
export const cssDuration = (name: DurationName) => DURATION[name] / 1000;

/** Motion용 cubic-bezier 배열 */
export const bezier = (name: keyof typeof EASE) => [...EASE[name]] as [number, number, number, number];
