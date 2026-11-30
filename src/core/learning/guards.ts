/** 저장 데이터 형식 검사 — 백업 복원과 DB 읽기에서 손상 기록을 걸러낸다 */
import type { ItemState } from '../quiz/scheduler';
import type { LessonProgress } from '../lesson/types';
import type { LearningSettings, PracticeLog, QuizEvent } from './learning';
import type { LibrarySong } from '../library/library';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const int = (v: unknown, min = 0): v is number => Number.isInteger(v) && (v as number) >= min;
const str = (v: unknown, max = 500): v is string => typeof v === 'string' && v.length <= max;
const optStr = (v: unknown, max = 500) => v === undefined || str(v, max);
const optFin = (v: unknown) => v === undefined || fin(v);

const TYPES = new Set(['T01', 'T02', 'T03']);
const CLEFS = new Set(['treble', 'bass']);
const NAMINGS = new Set(['solfege', 'letter', 'german']);
const GRADES = new Set(['again', 'hard', 'good', 'easy']);
const FORMATS = new Set(['midi', 'musicxml', 'mxl']);

export function isItemState(v: unknown): v is ItemState {
  return (
    isObj(v) && str(v.key, 100) && int(v.box) && fin(v.due) && int(v.attempts) && int(v.correct) && int(v.wrong) && int(v.streak) &&
    fin(v.lastSeen) && Array.isArray(v.responseTimes) && v.responseTimes.length <= 10 && v.responseTimes.every(fin) && fin(v.mastery)
  );
}

export function isQuizEvent(v: unknown): v is QuizEvent {
  return (
    isObj(v) && str(v.key, 100) && TYPES.has(v.type as string) && CLEFS.has(v.clef as string) && int(v.midi) && typeof v.correct === 'boolean' &&
    fin(v.responseMs) && GRADES.has(v.grade as string) && fin(v.at) && (v.timed === undefined || typeof v.timed === 'boolean') && optFin(v.answered)
  );
}

export function isLessonProgress(v: unknown): v is LessonProgress {
  return (
    isObj(v) && str(v.lessonId, 100) && int(v.stepIndex) && Array.isArray(v.passed) && v.passed.length <= 100 && v.passed.every((x) => int(x)) &&
    typeof v.completed === 'boolean' && fin(v.updatedAt) && (v.version === undefined || int(v.version, 1))
  );
}

export function isLibrarySong(v: unknown): v is LibrarySong {
  return (
    isObj(v) && str(v.id, 100) && str(v.title, 300) && (v.title as string).trim().length > 0 && optStr(v.composer, 300) &&
    FORMATS.has(v.format as string) && str(v.fileName, 300) && str(v.sourceHash, 64) && int(v.sizeBytes) && optFin(v.durationSec) &&
    fin(v.addedAt) && optFin(v.lastOpenedAt) && typeof v.favorite === 'boolean' && Array.isArray(v.tags) && v.tags.length <= 20 && v.tags.every((t) => str(t, 30))
  );
}

/** 학습 설정 검증 (잘못되면 예외) */
export function validateSettings(s: LearningSettings): LearningSettings {
  if (!isObj(s)) throw new Error('설정 형식이 올바르지 않습니다');
  if (!NAMINGS.has(s.naming)) throw new Error(`알 수 없는 계이름 표기: ${String(s.naming)}`);
  if (!(Number.isInteger(s.sessionLength) && s.sessionLength >= 5 && s.sessionLength <= 100)) throw new Error('문제 수는 5~100 사이여야 합니다');
  const q = s.quiz;
  if (!isObj(q) || !Array.isArray(q.types) || !Array.isArray(q.clefs) || q.types.length === 0 || q.clefs.length === 0) {
    throw new Error('퀴즈 유형과 음자리표를 하나 이상 고르세요');
  }
  if (!q.types.every((t) => TYPES.has(t))) throw new Error('알 수 없는 퀴즈 유형이 있습니다');
  if (!q.clefs.every((c) => CLEFS.has(c))) throw new Error('알 수 없는 음자리표가 있습니다');
  if (typeof q.includeLedger !== 'boolean' || typeof s.autoAdvance !== 'boolean' || typeof s.onboarded !== 'boolean') throw new Error('설정 값의 형식이 올바르지 않습니다');
  if (s.level !== null && !['new', 'some', 'practicing'].includes(s.level)) throw new Error('알 수 없는 수준 값입니다');
  return s;
}

export function isPracticeLog(v: unknown): v is PracticeLog {
  const hands = isObj(v) ? v.hands : null;
  const loop = isObj(v) ? v.loop : undefined;
  const stats = isObj(v) ? v.stats : undefined;
  return (
    isObj(v) && str(v.songId, 100) && fin(v.startedAt) && fin(v.endedAt) && fin(v.activeSec) && ['listen', 'follow', 'wait'].includes(v.mode as string) &&
    isObj(hands) && typeof hands.L === 'boolean' && typeof hands.R === 'boolean' && fin(v.tempoScale) &&
    (loop === null || (isObj(loop) && fin(loop.startBeat) && fin(loop.endBeat))) &&
    (stats === null || (isObj(stats) && ['expected', 'hits', 'wrong', 'missed', 'meanAbsErrorMs', 'lateRatio', 'completion'].every((k) => fin(stats[k])))) &&
    int(v.waitWrong) && Array.isArray(v.measures) && v.measures.length <= 10_000 &&
    v.measures.every((m) => isObj(m) && int(m.index) && int(m.expected) && int(m.hits))
  );
}
