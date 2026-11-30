/** 레슨 데이터 검증: 오류 메시지 목록을 돌려준다 (빈 배열 = 정상) */
import { LETTERS } from '../quiz/staff';
import type { Lesson, LessonStep, TryExpect, Visual } from './types';

const COURSES = new Set(['reading', 'keyboard', 'fingering']);
const CLEFS = new Set(['treble', 'bass']);
const inPiano = (m: number) => Number.isInteger(m) && m >= 21 && m <= 108;
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

function checkVisual(v: Visual, where: string, errors: string[]) {
  if (v.kind === 'staff') {
    if (!CLEFS.has(v.clef)) errors.push(`${where}: 알 수 없는 음자리표`);
    for (const n of v.notes) {
      if (!LETTERS.includes(n.step) || !Number.isInteger(n.octave) || n.octave < 0 || n.octave > 8) errors.push(`${where}: 잘못된 음 ${String(n.step)}${String(n.octave)}`);
    }
  } else if (v.kind === 'keyboard') {
    if (!inPiano(v.lo) || !inPiano(v.hi) || v.hi - v.lo < 11) errors.push(`${where}: 건반 범위는 88건반 안에서 한 옥타브 이상`);
    for (const h of v.highlight ?? []) if (!Number.isInteger(h.midi) || h.midi < v.lo || h.midi > v.hi) errors.push(`${where}: 강조 건반이 정수가 아니거나 범위 밖`);
  } else if (v.kind === 'hand') {
    if (v.hand !== 'L' && v.hand !== 'R') errors.push(`${where}: 손은 L 또는 R`);
  } else {
    errors.push(`${where}: 알 수 없는 그림 종류`);
  }
}

function checkExpect(e: TryExpect | undefined, range: readonly [number, number] | undefined, where: string, errors: string[]) {
  if (!Array.isArray(range) || range.length !== 2 || !inPiano(range[0]) || !inPiano(range[1]) || range[1] - range[0] < 11) {
    errors.push(`${where}: 건반 범위는 88건반 안에서 [낮은음, 높은음] 순서로 한 옥타브 이상이어야 합니다`);
    return;
  }
  if (!e || !Array.isArray(e.notes)) {
    errors.push(`${where}: 기대 음(expect.notes)이 없습니다`);
    return;
  }
  if (e.notes.length === 0) errors.push(`${where}: 기대 음이 없습니다`);
  if (!e.notes.every((m) => Number.isInteger(m))) errors.push(`${where}: 기대 음은 정수 MIDI 번호`);
  if (e.mode === 'chord' && new Set(e.notes).size !== e.notes.length) errors.push(`${where}: 화음에 중복된 음이 있습니다`);
  if (e.notes.some((m) => m < range[0] || m > range[1])) errors.push(`${where}: 기대 음이 건반 범위 밖입니다`);
  if (e.mode === 'chord' && (e.notes.length < 2 || e.notes.length > 5)) errors.push(`${where}: 화음은 2~5음이어야 합니다`);
  if (!['sequence', 'chord', 'any'].includes(e.mode)) errors.push(`${where}: 알 수 없는 판정 방식`);
}

function checkStep(s: LessonStep, where: string, errors: string[]) {
  switch (s.kind) {
    case 'explain':
      if (!Array.isArray(s.body) || s.body.length === 0 || !s.body.every(text)) errors.push(`${where}: 설명 문단이 비어 있습니다`);
      if (s.visual) checkVisual(s.visual, where, errors);
      break;
    case 'try':
      if (!text(s.prompt)) errors.push(`${where}: 안내 문구가 비어 있습니다`);
      checkExpect(s.expect, s.range, where, errors);
      if (s.visual) checkVisual(s.visual, where, errors);
      break;
    case 'quiz':
      if (!s.questions?.length) errors.push(`${where}: 문제가 없습니다`);
      for (const q of s.questions ?? []) {
        if (!['T01', 'T02'].includes(q.type) || !CLEFS.has(q.clef) || !LETTERS.includes(q.step) || !Number.isInteger(q.octave) || q.octave < 1 || q.octave > 7) {
          errors.push(`${where}: 잘못된 문제 (유형·음자리표·음 이름·옥타브)`);
        }
      }
      break;
    case 'checklist':
      if (!text(s.title) || !text(s.note) || !s.items?.length || !s.items.every(text)) errors.push(`${where}: 체크리스트 제목·안내·항목이 필요합니다`);
      break;
    default:
      errors.push(`${where}: 알 수 없는 스텝 종류 ${String((s as { kind?: unknown }).kind)}`);
  }
}

export function validateLesson(l: Lesson): string[] {
  const errors: string[] = [];
  const where = `레슨 ${l.id || '(id 없음)'}`;
  if (!text(l.id) || !/^[a-z0-9-]+$/.test(l.id)) errors.push(`${where}: id는 소문자·숫자·하이픈`);
  if (!COURSES.has(l.course)) errors.push(`${where}: 알 수 없는 과정`);
  if (!Number.isInteger(l.order) || l.order < 1) errors.push(`${where}: 순서는 1 이상의 정수`);
  if (!Number.isInteger(l.version) || l.version < 1) errors.push(`${where}: 버전은 1 이상의 정수`);
  if (!text(l.title) || !text(l.summary)) errors.push(`${where}: 제목·요약이 필요합니다`);
  if (!Array.isArray(l.steps) || l.steps.length === 0) errors.push(`${where}: 스텝이 없습니다`);
  (l.steps ?? []).forEach((s, i) => checkStep(s, `${where} 스텝 ${i + 1}`, errors));
  if (!(l.steps ?? []).some((s) => s.kind === 'try' || s.kind === 'quiz' || s.kind === 'checklist')) {
    errors.push(`${where}: 직접 해보기·미니 퀴즈·점검 스텝이 하나 이상 필요합니다 (읽기만으로 완료되지 않음)`);
  }
  return errors;
}
