import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IdbLearning } from './idb-learning';
import { initialState } from '../../core/quiz/scheduler';
import { DEFAULT_LEARNING_SETTINGS, type QuizEvent } from '../../core/learning/learning';

let n = 0;
const repo = () => new IdbLearning(`learning-test-${n++}`);
const ev = (at: number, ms: number, correct = true): QuizEvent => ({ key: 'T01:treble:E4', type: 'T01', clef: 'treble', midi: 64, correct, responseMs: ms, grade: correct ? 'good' : 'again', at });

describe('IdbLearning (GEN-05)', () => {
  it('아이템 상태 저장·조회 (덮어쓰기)', async () => {
    const r = repo();
    await r.putStates([{ ...initialState('a'), box: 2 }, initialState('b')]);
    await r.putStates([{ ...initialState('a'), box: 3 }]);
    const s = await r.getStates();
    expect(Object.keys(s).sort()).toEqual(['a', 'b']);
    expect(s.a!.box).toBe(3);
  });
  it('이벤트 로그는 추가만, 시각 이후 조회', async () => {
    const r = repo();
    await r.appendEvent(ev(1, 1000));
    await r.appendEvent(ev(2, 2000, false));
    await r.appendEvent(ev(3, 3000));
    expect(await r.listEvents()).toHaveLength(3);
    expect((await r.listEvents(2)).map((e) => e.at)).toEqual([2, 3]);
  });
  it('최근 응답 시간 N개 (오래된 → 최신)', async () => {
    const r = repo();
    for (let i = 1; i <= 5; i++) await r.appendEvent(ev(i, i * 100));
    expect(await r.recentResponseTimes(3)).toEqual([300, 400, 500]);
  });
  it('설정: 기본값 → 일부 수정 병합, 잘못된 값은 거부', async () => {
    const r = repo();
    expect(await r.getSettings()).toEqual(DEFAULT_LEARNING_SETTINGS);
    const s = await r.putSettings({ naming: 'letter' });
    expect(s).toEqual({ ...DEFAULT_LEARNING_SETTINGS, naming: 'letter' });
    expect((await r.getSettings()).naming).toBe('letter');
    await expect(r.putSettings({ sessionLength: 0 })).rejects.toThrow();
    await expect(r.putSettings({ naming: 'x' as never })).rejects.toThrow();
  });
});

describe('리뷰 중간-2·낮음: 원자적 기록과 설정 검증', () => {
  it('recordAnswer: 현재 상태를 읽어 갱신 함수 적용 후 상태·이벤트를 함께 저장', async () => {
    const r = repo();
    const s1 = await r.recordAnswer(ev(1, 1000), (prev) => ({ ...(prev ?? initialState('T01:treble:E4')), attempts: (prev?.attempts ?? 0) + 1 }));
    const s2 = await r.recordAnswer(ev(2, 1000), (prev) => ({ ...prev!, attempts: prev!.attempts + 1 }));
    expect([s1.attempts, s2.attempts]).toEqual([1, 2]);
    expect((await r.getStates())['T01:treble:E4']!.attempts).toBe(2);
    expect(await r.listEvents()).toHaveLength(2);
  });
  it('갱신 함수가 실패하면 상태·이벤트 모두 저장되지 않음', async () => {
    const r = repo();
    await expect(r.recordAnswer(ev(1, 1000), () => { throw new Error('boom'); })).rejects.toThrow();
    expect(await r.listEvents()).toEqual([]);
    expect(await r.getStates()).toEqual({});
  });
  it('알 수 없는 유형·음자리표·잘못된 boolean 설정은 거부', async () => {
    const r = repo();
    await expect(r.putSettings({ quiz: { types: ['T09' as never], clefs: ['treble'], includeLedger: false } })).rejects.toThrow();
    await expect(r.putSettings({ quiz: { types: ['T01'], clefs: ['alto' as never], includeLedger: false } })).rejects.toThrow();
    await expect(r.putSettings({ autoAdvance: 'yes' as never })).rejects.toThrow();
  });
});

describe('레슨 진행 저장 + 스키마 v1 → v2 마이그레이션', () => {
  it('레슨 진행 저장·조회', async () => {
    const r = repo();
    await r.putLessonProgress({ lessonId: 'reading-1', stepIndex: 2, passed: [3], completed: false, updatedAt: 5 });
    expect(await r.getLessonProgress()).toEqual({ 'reading-1': { lessonId: 'reading-1', stepIndex: 2, passed: [3], completed: false, updatedAt: 5 } });
  });
  it('v1 데이터베이스(레슨 저장소 없음)를 열면 기존 퀴즈 기록을 유지한 채 v2로 업그레이드', async () => {
    const name = `learning-v1-${n++}`;
    await new Promise<void>((res, rej) => {
      const open = indexedDB.open(name, 1);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore('items', { keyPath: 'key' }).put({ ...initialState('T01:treble:E4'), box: 4 });
        db.createObjectStore('events', { autoIncrement: true }).createIndex('at', 'at');
        db.createObjectStore('settings');
      };
      open.onsuccess = () => (open.result.close(), res());
      open.onerror = () => rej(open.error);
    });
    const r = new IdbLearning(name);
    expect((await r.getStates())['T01:treble:E4']!.box).toBe(4);
    expect(await r.getLessonProgress()).toEqual({});
    await r.putLessonProgress({ lessonId: 'x', stepIndex: 0, passed: [], completed: true, updatedAt: 1 });
    expect(Object.keys(await r.getLessonProgress())).toEqual(['x']);
  });
});

describe('리뷰 중간-2: 다른 탭이 업그레이드를 막을 때', () => {
  it('오래 기다리지 않고 "다른 탭을 닫아 주세요" 오류', async () => {
    const name = `learning-blocked-${n++}`;
    const old = await new Promise<IDBDatabase>((res, rej) => {
      const o = indexedDB.open(name, 1);
      o.onupgradeneeded = () => {
        o.result.createObjectStore('items', { keyPath: 'key' });
        o.result.createObjectStore('events', { autoIncrement: true }).createIndex('at', 'at');
        o.result.createObjectStore('settings');
      };
      o.onsuccess = () => res(o.result);
      o.onerror = () => rej(o.error);
    });
    // 옛 탭: versionchange를 무시하고 연결 유지
    await expect(new IdbLearning(name).getStates()).rejects.toThrow(/다른 탭/);
    old.close();
  });
});

describe('연습 기록 (v3)', () => {
  const log = (songId: string) => ({
    songId, startedAt: 1, endedAt: 2, activeSec: 30, mode: 'follow' as const, hands: { L: false, R: true }, tempoScale: 0.8, loop: null,
    stats: { expected: 10, hits: 8, wrong: 1, missed: 2, meanAbsErrorMs: 40, lateRatio: 0.5, completion: 0.8 }, waitWrong: 0, measures: [{ index: 0, expected: 4, hits: 3 }],
  });
  it('저장·곡별 조회, 손상 기록은 무시, 초기화 시 삭제', async () => {
    const r = repo();
    await r.addPracticeLog(log('a'));
    await r.addPracticeLog(log('b'));
    await r.addPracticeLog({ songId: 'a', mode: 'x' } as never);
    expect(await r.listPracticeLogs()).toHaveLength(2);
    expect((await r.listPracticeLogs('a')).map((l) => l.songId)).toEqual(['a']);
    await r.clearAll();
    expect(await r.listPracticeLogs()).toEqual([]);
  });
});
