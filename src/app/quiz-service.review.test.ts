import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { QuizService } from './quiz-service';
import { IdbLearning } from '../adapters/storage/idb-learning';
import type { LearningRepository } from '../core/learning/learning';

let n = 0;
function setup(repo: LearningRepository = new IdbLearning(`qsr-${n++}`)) {
  let wall = 1_000_000;
  let perf = 0;
  let seed = 3;
  const svc = new QuizService(repo, {
    now: () => wall,
    perfNow: () => perf,
    rng: () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31),
  });
  return { svc, repo, tick: (ms: number) => ((perf += ms), (wall += ms)), setWall: (v: number) => (wall = v) };
}
const answerRight = (svc: QuizService) => svc.answer({ kind: 'step', step: svc.getSnapshot().item!.note.step });

describe('리뷰 높음-1: 응답 시간 측정', () => {
  it('화면이 가려진 시간은 응답 시간에서 뺌', async () => {
    const { svc, tick } = setup();
    await svc.init();
    await svc.start();
    tick(1000);
    svc.pauseTiming();
    tick(600_000);
    svc.resumeTiming();
    tick(500);
    await answerRight(svc);
    expect(svc.getSnapshot().last!.responseMs).toBe(1500);
  });
  it('30초 넘으면 시간 측정 무효: 정답이면 good, 응답 시간 통계에서 제외', async () => {
    const { svc, repo, tick } = setup();
    await svc.init();
    await svc.start();
    tick(45_000);
    await answerRight(svc);
    await svc.flush();
    const [ev] = await repo.listEvents();
    expect(ev!.grade).toBe('good');
    expect(ev!.timed).toBe(false);
    expect(await repo.recentResponseTimes(10)).toEqual([]);
  });
  it('벽시계가 거꾸로 가도 응답 시간은 단조 시계 기준', async () => {
    const { svc, tick, setWall } = setup();
    await svc.init();
    await svc.start();
    tick(2000);
    setWall(0);
    await answerRight(svc);
    expect(svc.getSnapshot().last!.responseMs).toBe(2000);
  });
});

describe('리뷰 높음-2 / 중간-5: 저장 대기와 진행', () => {
  it('저장이 느려도 다음 문제의 답이 무시되지 않음', async () => {
    const base = new IdbLearning(`qsr-slow-${n++}`);
    let release!: () => void;
    let first = true;
    const slow: LearningRepository = Object.assign(Object.create(base), {
      recordAnswer: (...args: Parameters<LearningRepository['recordAnswer']>) => {
        if (!first) return base.recordAnswer(...args);
        first = false;
        return new Promise((r) => (release = () => r(base.recordAnswer(...args)))).then((x) => x as never);
      },
    });
    const { svc } = setup(slow);
    await svc.init();
    await svc.start();
    void answerRight(svc);
    svc.next();
    void answerRight(svc); // 첫 저장이 끝나지 않은 상태에서 답
    expect(svc.getSnapshot().phase).toBe('feedback');
    expect(svc.getSnapshot().position).toBe(2);
    await new Promise((r) => setTimeout(r, 0)); // 저장 체인이 첫 기록을 시작할 때까지
    release();
    await svc.flush();
    expect(await base.listEvents()).toHaveLength(2);
  });
  it('문제 중에 next()를 또 불러도 측정 시간·보기가 초기화되지 않음', async () => {
    const { svc, tick } = setup();
    await svc.init();
    await svc.updateSettings({ quiz: { types: ['T03'], clefs: ['treble'], includeLedger: false } });
    await svc.start();
    const choices = svc.getSnapshot().choices;
    tick(4000);
    svc.next();
    expect(svc.getSnapshot().choices).toBe(choices);
    await svc.answer({ kind: 'note', step: svc.getSnapshot().item!.note.step, octave: svc.getSnapshot().item!.note.octave });
    expect(svc.getSnapshot().last!.responseMs).toBe(4000);
  });
});

describe('리뷰 중간-2: 여러 탭', () => {
  it('두 탭이 같은 아이템에 답해도 시도 수가 모두 반영됨 (한 트랜잭션에서 읽고 갱신)', async () => {
    const name = `qsr-tabs-${n++}`;
    const a = setup(new IdbLearning(name));
    const b = setup(new IdbLearning(name));
    await a.svc.init();
    await b.svc.init();
    await a.svc.updateSettings({ quiz: { types: ['T01'], clefs: ['treble'], includeLedger: false } });
    await a.svc.start();
    await b.svc.start();
    const key = a.svc.getSnapshot().item!.key;
    // b의 현재 문제가 같은 아이템일 때까지 진행
    for (let i = 0; i < 20 && b.svc.getSnapshot().item!.key !== key; i++) {
      await answerRight(b.svc);
      b.svc.next();
    }
    expect(b.svc.getSnapshot().item!.key).toBe(key);
    const before = (await a.repo.getStates())[key]?.attempts ?? 0;
    await answerRight(a.svc);
    await answerRight(b.svc);
    await a.svc.flush();
    await b.svc.flush();
    expect((await a.repo.getStates())[key]!.attempts).toBe(before + 2);
  });
});

describe('리뷰 중간-6: 설정 경쟁·시작 시점', () => {
  it('유형 칩을 빠르게 두 번 눌러도 두 변경 모두 반영', async () => {
    const { svc } = setup();
    await svc.init();
    const p1 = svc.toggleType('T02');
    const p2 = svc.toggleType('T03');
    await Promise.all([p1, p2]);
    expect([...svc.getSnapshot().settings.quiz.types].sort()).toEqual(['T01', 'T02', 'T03']);
  });
  it('마지막 남은 유형·음자리표는 끌 수 없음', async () => {
    const { svc } = setup();
    await svc.init();
    await svc.toggleType('T01');
    expect(svc.getSnapshot().settings.quiz.types).toEqual(['T01']);
  });
  it('init 전에는 ready=false, start를 연달아 눌러도 세션은 하나', async () => {
    const { svc, repo } = setup();
    expect(svc.getSnapshot().ready).toBe(false);
    await svc.init();
    expect(svc.getSnapshot().ready).toBe(true);
    await Promise.all([svc.start(), svc.start()]);
    await answerRight(svc);
    await svc.flush();
    expect(await repo.listEvents()).toHaveLength(1);
    expect(svc.getSnapshot().position).toBe(1);
  });
});
