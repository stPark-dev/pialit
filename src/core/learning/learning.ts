/** 학습 기록 저장소 인터페이스 (ARCHITECTURE.md §8: quizItems, quizEvents, settings) */
import type { ItemState } from '../quiz/scheduler';
import type { QuizSettings, QuizType } from '../quiz/items';
import type { Clef, NamingSystem } from '../quiz/staff';
import type { Grade } from '../quiz/grading';
import type { LessonProgress } from '../lesson/types';

export interface QuizEvent {
  readonly key: string;
  readonly type: QuizType;
  readonly clef: Clef;
  readonly midi: number;
  readonly correct: boolean;
  readonly responseMs: number;
  readonly grade: Grade;
  readonly at: number;
  /** false면 시간 측정 무효 (응답 시간 통계에서 제외) */
  readonly timed?: boolean;
  /** 오답일 때 사용자가 고른 답 (음 MIDI 또는 계이름 인덱스) */
  readonly answered?: number;
}

export interface LearningSettings {
  readonly naming: NamingSystem;
  readonly quiz: QuizSettings;
  readonly sessionLength: number;
  /** 정답 후 자동 진행 (DESIGN.md §3.4 기본 300ms) */
  readonly autoAdvance: boolean;
  /** 첫 실행 안내를 마쳤는지 */
  readonly onboarded: boolean;
  /** 첫 실행 때 고른 수준 (추천에 사용) */
  readonly level: 'new' | 'some' | 'practicing' | null;
}

export const DEFAULT_LEARNING_SETTINGS: LearningSettings = {
  naming: 'solfege',
  quiz: { types: ['T01'], clefs: ['treble'], includeLedger: false },
  sessionLength: 20,
  autoAdvance: true,
  onboarded: false,
  level: null,
};

export interface LearningRepository {
  getStates(): Promise<Record<string, ItemState>>;
  putStates(states: readonly ItemState[]): Promise<void>;
  appendEvent(event: QuizEvent): Promise<void>;
  /** 한 트랜잭션에서: 현재 아이템 상태를 읽어 update 적용 → 상태 저장 + 이벤트 추가. 여러 탭에서도 기록이 사라지지 않는다 */
  recordAnswer(event: QuizEvent, update: (prev: ItemState | undefined) => ItemState): Promise<ItemState>;
  /** 최근 응답 시간(ms, 시간 측정 무효 응답 제외), 오래된 → 최신 순 */
  recentResponseTimes(limit: number): Promise<number[]>;
  listEvents(since?: number): Promise<QuizEvent[]>;
  getLessonProgress(): Promise<Record<string, LessonProgress>>;
  putLessonProgress(progress: LessonProgress): Promise<void>;
  getSettings(): Promise<LearningSettings>;
  putSettings(patch: Partial<LearningSettings>): Promise<LearningSettings>;
}
