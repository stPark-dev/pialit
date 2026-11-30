import { describe, expect, it } from 'vitest';
import { naturalNotes, staffPosition, describeNote, noteName, LETTERS } from './staff';
import { buildPool, itemKey, type QuizSettings } from './items';
import { gradeAnswer, medianMs } from './grading';
import { LeitnerScheduler, initialState } from './scheduler';
import { QuizSession } from './session';

describe('오선 위치 (staff)', () => {
  it('높은음자리표: E4 = 첫째 줄(0), F4 = 첫째 칸(1), F5 = 다섯째 줄(8)', () => {
    expect(staffPosition({ step: 'E', octave: 4 }, 'treble')).toBe(0);
    expect(staffPosition({ step: 'F', octave: 4 }, 'treble')).toBe(1);
    expect(staffPosition({ step: 'F', octave: 5 }, 'treble')).toBe(8);
    expect(staffPosition({ step: 'C', octave: 4 }, 'treble')).toBe(-2);
  });
  it('낮은음자리표: G2 = 첫째 줄(0), A3 = 다섯째 줄(8)', () => {
    expect(staffPosition({ step: 'G', octave: 2 }, 'bass')).toBe(0);
    expect(staffPosition({ step: 'A', octave: 3 }, 'bass')).toBe(8);
  });
  it('스크린리더 설명: 줄/칸/덧줄 (정답 계이름은 노출하지 않음)', () => {
    expect(describeNote({ step: 'G', octave: 4 }, 'treble')).toBe('높은음자리표, 둘째 줄');
    expect(describeNote({ step: 'A', octave: 4 }, 'treble')).toBe('높은음자리표, 둘째 칸');
    expect(describeNote({ step: 'C', octave: 4 }, 'treble')).toBe('높은음자리표, 아래 첫째 덧줄');
    expect(describeNote({ step: 'D', octave: 4 }, 'treble')).toBe('높은음자리표, 첫째 줄 아래');
    expect(describeNote({ step: 'A', octave: 5 }, 'treble')).toBe('높은음자리표, 위 첫째 덧줄');
    expect(describeNote({ step: 'B', octave: 3 }, 'treble')).toBe('높은음자리표, 아래 첫째 덧줄 아래');
    expect(describeNote({ step: 'G', octave: 5 }, 'treble')).toBe('높은음자리표, 다섯째 줄 위');
    expect(describeNote({ step: 'C', octave: 4 }, 'bass')).toBe('낮은음자리표, 위 첫째 덧줄');
  });
  it('계이름 표기: 고정도·영문·독일식', () => {
    expect(LETTERS.map((s) => noteName(s, 'solfege'))).toEqual(['도', '레', '미', '파', '솔', '라', '시']);
    expect(noteName('B', 'letter')).toBe('B');
    expect(noteName('B', 'german')).toBe('H');
  });
  it('naturalNotes: 범위 안 흰 건반 음, MIDI 포함', () => {
    expect(naturalNotes(60, 64).map((n) => [n.step, n.octave, n.midi])).toEqual([['C', 4, 60], ['D', 4, 62], ['E', 4, 64]]);
  });
});

describe('아이템·출제 범위 (QZ-01, 02)', () => {
  const base: QuizSettings = { types: ['T01'], clefs: ['treble'], includeLedger: false };
  it('덧줄 제외: 높은음자리표 E4~F5 (9음)', () => {
    const pool = buildPool(base);
    expect(pool.map((i) => `${i.note.step}${i.note.octave}`)).toEqual(['E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5']);
  });
  it('덧줄 포함: 위아래 덧줄 2개까지 (A3~C6)', () => {
    const pool = buildPool({ ...base, includeLedger: true });
    expect(pool[0]!.note).toMatchObject({ step: 'A', octave: 3 });
    expect(pool.at(-1)!.note).toMatchObject({ step: 'C', octave: 6 });
  });
  it('유형 × 음자리표 조합, 키는 고유', () => {
    const pool = buildPool({ types: ['T01', 'T02', 'T03'], clefs: ['treble', 'bass'], includeLedger: false });
    expect(pool).toHaveLength(3 * 2 * 9);
    expect(new Set(pool.map((i) => i.key)).size).toBe(pool.length);
    expect(itemKey('T02', 'bass', { step: 'G', octave: 2 })).toBe('T02:bass:G2');
  });
  it('빈 설정은 거부', () => {
    expect(() => buildPool({ types: [], clefs: ['treble'], includeLedger: false })).toThrow();
  });
});

describe('채점 등급 (QZ-10)', () => {
  it('오답 = again, 느린 정답 = hard, 보통 = good, 빠름 = easy (사용자 중앙값 기준)', () => {
    expect(gradeAnswer(false, 500, 2000)).toBe('again');
    expect(gradeAnswer(true, 3100, 2000)).toBe('hard');
    expect(gradeAnswer(true, 2000, 2000)).toBe('good');
    expect(gradeAnswer(true, 1100, 2000)).toBe('easy');
  });
  it('중앙값: 기록이 5개 미만이면 기본 2500ms', () => {
    expect(medianMs([1000, 2000])).toBe(2500);
    expect(medianMs([1000, 1200, 1400, 1600, 5000])).toBe(1400);
  });
});

const DAY = 86_400_000;

describe('Leitner 스케줄러 (QZ-11, 15)', () => {
  const s = new LeitnerScheduler();
  it('연속 정답이면 복습 간격이 줄지 않고 늘어나 2주 이상에 도달', () => {
    let st = initialState('T01:treble:E4');
    let now = 0;
    const gaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      st = s.review(st, 'good', 1500, now);
      gaps.push(st.due - now);
      now = st.due;
    }
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]!).toBeGreaterThanOrEqual(gaps[i - 1]!);
    expect(gaps[1]!).toBeGreaterThan(gaps[0]!);
    expect(gaps.at(-1)!).toBeGreaterThanOrEqual(14 * DAY);
  });
  it('리뷰 높음-3: 처음 맞히면 바로 복습 대상이 아니라 1일 뒤', () => {
    const st = s.review(initialState('k'), 'good', 1500, 1000);
    expect(st.due - 1000).toBe(DAY);
  });
  it('리뷰 중간-1: 느린 정답(hard)도 최소 10분 간격, 두 번 연속이면 상자 승급', () => {
    let st = s.review(initialState('k'), 'again', 1000, 0);
    st = s.review(st, 'hard', 5000, 1);
    expect(st.due - 1).toBeGreaterThanOrEqual(10 * 60_000);
    const box = st.box;
    st = s.review(st, 'hard', 5000, st.due);
    expect(st.box).toBeGreaterThan(box);
  });
  it('오답이면 상자 1로, 즉시 다시 복습 대상', () => {
    let st = initialState('k');
    st = s.review(st, 'good', 1000, 0);
    st = s.review(st, 'good', 1000, st.due);
    const t = st.due;
    st = s.review(st, 'again', 900, t);
    expect(st.box).toBe(1);
    expect(st.due).toBe(t);
    expect(st.streak).toBe(0);
    expect(st.wrong).toBe(1);
  });
  it('통계·숙련도·응답 시간(최근 10개) 기록, 입력 불변', () => {
    const st0 = Object.freeze(initialState('k'));
    const st1 = s.review(st0, 'easy', 800, 1000);
    expect(st0.attempts).toBe(0);
    expect(st1).toMatchObject({ attempts: 1, correct: 1, streak: 1, lastSeen: 1000 });
    expect(st1.mastery).toBeGreaterThan(0);
    let st = st1;
    for (let i = 0; i < 15; i++) st = s.review(st, 'good', i, 2000 + i);
    expect(st.responseTimes).toHaveLength(10);
  });
});

/** 결정적 의사난수 */
const rng = (seed = 1) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

describe('퀴즈 세션 (QZ-03, 12, 13)', () => {
  const pool = buildPool({ types: ['T01'], clefs: ['treble'], includeLedger: false });
  const sched = new LeitnerScheduler();

  it('정해진 문제 수만큼 출제 후 종료, 같은 아이템은 3문제 안에 다시 나오지 않음', () => {
    const q = new QuizSession(pool, {}, sched, { length: 20, now: () => 0, rng: rng() });
    const keys: string[] = [];
    for (let item = q.next(); item; item = q.next()) {
      keys.push(item.key);
      q.answer(true, 1500);
    }
    expect(keys).toHaveLength(20);
    for (let i = 0; i < keys.length; i++) for (let j = 1; j <= 3 && i + j < keys.length; j++) expect(keys[i + j]).not.toBe(keys[i]);
  });

  it('오답 아이템은 같은 세션에서 2~5문제 뒤 다시 출제', () => {
    const q = new QuizSession(pool, {}, sched, { length: 12, now: () => 0, rng: rng(3) });
    const first = q.next()!;
    q.answer(false, 3000);
    const after: string[] = [];
    for (let item = q.next(); item; item = q.next()) {
      after.push(item.key);
      q.answer(true, 1500);
    }
    const idx = after.indexOf(first.key);
    expect(idx).toBeGreaterThanOrEqual(1);
    expect(idx).toBeLessThanOrEqual(4);
  });

  it('복습 기한이 지난 아이템이 신규 아이템보다 먼저', () => {
    const due = pool[4]!;
    const states = { [due.key]: { ...initialState(due.key), box: 3, due: 10, attempts: 3, correct: 3, lastSeen: 5 } };
    const q = new QuizSession(pool, states, sched, { length: 5, now: () => 100 * DAY, rng: rng() });
    expect(q.next()!.key).toBe(due.key);
  });

  it('리뷰 높음-3: 기한 지난 복습은 틀린(낮은 상자) 아이템부터', () => {
    const [a, b] = [pool[2]!, pool[6]!];
    const states = {
      [a.key]: { ...initialState(a.key), box: 3, due: 5, attempts: 3, correct: 3 },
      [b.key]: { ...initialState(b.key), box: 1, due: 50, attempts: 2, correct: 1, wrong: 1 },
    };
    const q = new QuizSession(pool, states, sched, { length: 5, now: () => 100 * DAY, rng: rng() });
    expect(q.next()!.key).toBe(b.key);
  });

  it('리뷰 낮음: 응답 시간 기록이 모두 0이어도 가중치가 NaN이 되지 않음 (특정 문제만 반복 출제 안 됨)', () => {
    const states = Object.fromEntries(pool.map((i) => [i.key, { ...initialState(i.key), box: 5, due: 1e15, attempts: 2, correct: 2, responseTimes: [0, 0] }]));
    const seen = new Set<string>();
    const q = new QuizSession(pool, states, sched, { length: 30, now: () => 0, rng: rng(9), history: [0, 0, 0, 0, 0, 0] });
    for (let item = q.next(); item; item = q.next()) {
      seen.add(item.key);
      q.answer(true, 1000);
    }
    expect(seen.size).toBeGreaterThan(4);
  });

  it('시간 측정 무효 응답(timed=false)은 정답 여부만 반영하고 응답 시간 통계에 넣지 않음', () => {
    const q = new QuizSession(pool, {}, sched, { length: 2, now: () => 0, rng: rng() });
    const item = q.next()!;
    const rec = q.answer(true, 30_000, false);
    expect(rec.grade).toBe('good');
    expect(q.states()[item.key]!.responseTimes).toEqual([]);
  });

  it('출제 분포: 오답률 높은 아이템이 더 자주 (시뮬레이션)', () => {
    const weak = new Set([pool[0]!.key, pool[1]!.key]);
    let states = {};
    const counts = new Map<string, number>();
    let now = 0;
    for (let session = 0; session < 40; session++) {
      const q = new QuizSession(pool, states, sched, { length: 15, now: () => now, rng: rng(session + 7) });
      for (let item = q.next(); item; item = q.next()) {
        counts.set(item.key, (counts.get(item.key) ?? 0) + 1);
        q.answer(!weak.has(item.key), 1500);
      }
      states = q.states();
      now += DAY;
    }
    const avg = (keys: string[]) => keys.reduce((s, k) => s + (counts.get(k) ?? 0), 0) / keys.length;
    const strong = pool.map((i) => i.key).filter((k) => !weak.has(k));
    expect(avg([...weak])).toBeGreaterThan(2 * avg(strong));
  });

  it('요약: 정답률·응답 시간 중앙값·느렸던/틀린 아이템', () => {
    const q = new QuizSession(pool, {}, sched, { length: 4, now: () => 0, rng: rng() });
    const answers: [boolean, number][] = [[true, 1000], [false, 4000], [true, 6000], [true, 1200]];
    for (let item = q.next(), i = 0; item; item = q.next(), i++) q.answer(...answers[i]!);
    const s = q.summary();
    expect(s.total).toBe(4);
    expect(s.correct).toBe(3);
    expect(s.medianMs).toBe(2600);
    expect(s.wrongKeys).toHaveLength(1);
    expect(s.slowKeys[0]).toBeDefined();
  });

  it('answer 전에 next를 두 번 부르면 같은 문제 (상태 꼬임 방지), 문제 없이 answer는 오류', () => {
    const q = new QuizSession(pool, {}, sched, { length: 3, now: () => 0, rng: rng() });
    expect(() => q.answer(true, 100)).toThrow();
    const a = q.next();
    expect(q.next()).toBe(a);
  });
});

describe('리뷰 중간-3: 퀴즈 건반 범위는 음자리표별 고정 (정답이 가운데로 오지 않음)', () => {
  it('높은음자리표·덧줄 포함 범위는 문제 음과 무관하게 같음', async () => {
    const { quizKeyboardRange } = await import('./items');
    expect(quizKeyboardRange('treble', true)).toEqual(quizKeyboardRange('treble', true));
    const [lo, hi] = quizKeyboardRange('treble', true);
    expect(lo).toBeLessThanOrEqual(57);
    expect(hi).toBeGreaterThanOrEqual(84);
    const [blo, bhi] = quizKeyboardRange('bass', false);
    expect(blo).toBeLessThanOrEqual(43);
    expect(bhi).toBeGreaterThanOrEqual(57);
  });
});
