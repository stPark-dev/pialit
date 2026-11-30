/**
 * 레슨 데이터 스키마 (LRN-01). 콘텐츠는 코드가 아니라 JSON(src/content/lessons/*.json)으로 정의하고
 * validateLesson으로 검사한다 — 형식이 틀리면 테스트가 실패해 배포되지 않는다.
 */
import type { Clef, Step } from '../quiz/staff';

export type CourseId = 'reading' | 'keyboard' | 'fingering';

export interface StaffVisualNote {
  readonly step: Step;
  readonly octave: number;
  /** 음표 아래 표시할 글자 (예: "도", "1") */
  readonly label?: string;
}

export type Visual =
  | { readonly kind: 'staff'; readonly clef: Clef; readonly notes: readonly StaffVisualNote[] }
  | { readonly kind: 'keyboard'; readonly lo: number; readonly hi: number; readonly highlight?: readonly { readonly midi: number; readonly label?: string }[] }
  | { readonly kind: 'hand'; readonly hand: 'L' | 'R' };

export type TryExpect =
  | { readonly mode: 'sequence'; readonly notes: readonly number[] }
  | { readonly mode: 'chord'; readonly notes: readonly number[] }
  | { readonly mode: 'any'; readonly notes: readonly number[] };

export type LessonStep =
  | { readonly kind: 'explain'; readonly title?: string; readonly body: readonly string[]; readonly visual?: Visual }
  | { readonly kind: 'try'; readonly prompt: string; readonly visual?: Visual; readonly range: readonly [number, number]; readonly expect: TryExpect; readonly hint?: string }
  | { readonly kind: 'quiz'; readonly prompt?: string; readonly questions: readonly { readonly type: 'T01' | 'T02'; readonly clef: Clef; readonly step: Step; readonly octave: number }[] }
  | { readonly kind: 'checklist'; readonly title: string; readonly note: string; readonly items: readonly string[] };

export interface Lesson {
  readonly id: string;
  readonly course: CourseId;
  readonly order: number;
  /** 스텝 구성이 바뀌면 올린다 — 이전 진행의 스텝 번호를 무효화 */
  readonly version: number;
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly LessonStep[];
}

export interface LessonProgress {
  readonly lessonId: string;
  /** 현재 보고 있는 스텝 */
  readonly stepIndex: number;
  /** 통과한(상호작용) 스텝 번호 */
  readonly passed: readonly number[];
  readonly completed: boolean;
  readonly updatedAt: number;
  /** 진행을 기록할 때의 레슨 버전 */
  readonly version?: number;
}

export const COURSE_TITLE: Readonly<Record<CourseId, string>> = { reading: '악보 읽기', keyboard: '건반 이해', fingering: '운지법 기초' };
