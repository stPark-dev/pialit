/** 로컬 백업 형식 (DATA-07): 악보함(원본 파일 base64 포함) + 학습 기록 + 설정 + 레슨 진행 */
import type { LibrarySong } from '../library/library';
import { isUserEdits, type UserEdits } from '../editing/edits';
import type { LearningSettings, PracticeLog, QuizEvent } from '../learning/learning';
import type { ItemState } from '../quiz/scheduler';
import type { LessonProgress } from '../lesson/types';
import type { ParseResult } from '../model/performance';
import { isItemState, isLessonProgress, isLibrarySong, isPracticeLog, isQuizEvent, validateSettings } from '../learning/guards';
import { DEFAULT_LEARNING_SETTINGS } from '../learning/learning';

export interface BackupV1 {
  readonly app: 'pialit';
  readonly version: 1;
  readonly createdAt: number;
  readonly library: readonly { readonly song: LibrarySong; readonly sourceBase64: string; readonly edits?: UserEdits }[];
  readonly learning: {
    readonly settings: LearningSettings;
    readonly items: readonly ItemState[];
    readonly events: readonly QuizEvent[];
    readonly lessons: readonly LessonProgress[];
    /** 연습 기록 (나중에 추가된 항목 — 없는 백업도 허용) */
    readonly practice?: readonly PracticeLog[];
  };
}

export const MAX_BACKUP_BYTES = 150 * 1024 * 1024;
const MAX_BACKUP_CHARS = MAX_BACKUP_BYTES;
/** 형식별 원본 크기 상한 — 악보함에 직접 추가할 때와 같음 */
const SOURCE_LIMIT: Readonly<Record<string, number>> = { midi: 1024 * 1024, musicxml: 10 * 1024 * 1024, mxl: 10 * 1024 * 1024 };
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseBackup(text: string): ParseResult<BackupV1> {
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, error: '백업 파일이 너무 큽니다' };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, error: '백업 파일을 읽을 수 없습니다 (JSON 형식이 아님)' };
  }
  if (!isObj(v) || v.app !== 'pialit') return { ok: false, error: 'PIALIT 백업 파일이 아닙니다' };
  if (v.version !== 1) return { ok: false, error: `지원하지 않는 백업 버전입니다: ${String(v.version)}` };
  const learning = v.learning;
  if (!Array.isArray(v.library) || !isObj(learning) || !isObj(learning.settings) || !Array.isArray(learning.items) || !Array.isArray(learning.events) || !Array.isArray(learning.lessons)) {
    return { ok: false, error: '백업 파일의 구성이 올바르지 않습니다' };
  }
  for (const entry of v.library as unknown[]) {
    if (!isObj(entry) || !isLibrarySong(entry.song) || typeof entry.sourceBase64 !== 'string' || (entry.edits !== undefined && !isUserEdits(entry.edits))) {
      return { ok: false, error: '백업의 악보함 항목이 올바르지 않습니다' };
    }
    const b64 = entry.sourceBase64;
    if (b64.length % 4 !== 0 || !BASE64.test(b64)) return { ok: false, error: `백업의 원본 파일 데이터가 손상되었습니다: ${entry.song.fileName}` };
    if ((b64.length / 4) * 3 > SOURCE_LIMIT[entry.song.format]!) return { ok: false, error: `백업의 원본 파일이 너무 큽니다: ${entry.song.fileName}` };
  }
  try {
    validateSettings({ ...DEFAULT_LEARNING_SETTINGS, ...(learning.settings as object) } as never);
  } catch (e) {
    return { ok: false, error: `백업의 설정이 올바르지 않습니다: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!(learning.items as unknown[]).every(isItemState)) return { ok: false, error: '백업의 학습 기록이 올바르지 않습니다' };
  if (!(learning.events as unknown[]).every(isQuizEvent)) return { ok: false, error: '백업의 응답 기록이 올바르지 않습니다' };
  if (!(learning.lessons as unknown[]).every(isLessonProgress)) return { ok: false, error: '백업의 레슨 진행이 올바르지 않습니다' };
  if (learning.practice !== undefined && !(Array.isArray(learning.practice) && learning.practice.every(isPracticeLog))) return { ok: false, error: '백업의 연습 기록이 올바르지 않습니다' };
  return { ok: true, value: v as unknown as BackupV1, warnings: [] };
}
