/**
 * 간격 반복 스케줄러 (QZ-11, 15). 초기 구현: Leitner 상자.
 * Scheduler 인터페이스 뒤에 두어 FSRS 등으로 교체 가능.
 */
import type { Grade } from './grading';

export interface ItemState {
  readonly key: string;
  readonly box: number;
  /** 다음 복습 예정 시각(ms) */
  readonly due: number;
  readonly attempts: number;
  readonly correct: number;
  readonly wrong: number;
  readonly streak: number;
  readonly lastSeen: number;
  /** 최근 응답 시간(ms), 최대 10개 */
  readonly responseTimes: readonly number[];
  /** 0~1 숙련도 (표시용) */
  readonly mastery: number;
}

export interface Scheduler {
  /** responseMs가 null이면 시간 측정 무효 응답 — 응답 시간 기록에 넣지 않는다 */
  review(state: ItemState, grade: Grade, responseMs: number | null, now: number): ItemState;
}

export function initialState(key: string): ItemState {
  return { key, box: 0, due: 0, attempts: 0, correct: 0, wrong: 0, streak: 0, lastSeen: 0, responseTimes: [], mastery: 0 };
}

const DAY = 86_400_000;
const MIN = 60_000;
/** 상자별 복습 간격. 상자 1(틀린 문제)은 세션 안에서는 재출제로, 이후에는 다음 세션 맨 앞에서 */
const INTERVALS = [0, 10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 16 * DAY, 35 * DAY];
const MIN_HARD_GAP = 10 * MIN;
const MAX_BOX = INTERVALS.length - 1;

export class LeitnerScheduler implements Scheduler {
  review(s: ItemState, grade: Grade, responseMs: number | null, now: number): ItemState {
    const ok = grade !== 'again';
    let box: number;
    let due: number;
    if (grade === 'again') {
      box = 1;
      due = now;
    } else if (grade === 'hard') {
      // 느린 정답도 두 번 연속이면 한 상자 올린다 (영원히 머무는 것 방지)
      box = s.streak >= 1 ? Math.min(MAX_BOX, Math.max(1, s.box) + 1) : Math.max(1, s.box);
      due = now + Math.max(MIN_HARD_GAP, INTERVALS[box]! / 2);
    } else {
      // 처음 맞힌 문제는 바로 1일 뒤(상자 2)부터
      box = Math.min(MAX_BOX, Math.max(grade === 'easy' ? 3 : 2, s.box + (grade === 'easy' ? 2 : 1)));
      due = now + INTERVALS[box]!;
    }
    return {
      ...s,
      box,
      due,
      attempts: s.attempts + 1,
      correct: s.correct + (ok ? 1 : 0),
      wrong: s.wrong + (ok ? 0 : 1),
      streak: ok ? s.streak + 1 : 0,
      lastSeen: now,
      responseTimes: responseMs === null ? s.responseTimes : [...s.responseTimes, responseMs].slice(-10),
      mastery: box / MAX_BOX,
    };
  }
}
