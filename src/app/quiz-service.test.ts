import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { QuizService } from './quiz-service';
import { IdbLearning } from '../adapters/storage/idb-learning';

let n = 0;
function setup(start = 1_000_000) {
  let now = start;
  const repo = new IdbLearning(`quiz-service-${n++}`);
  let seed = 5;
  const svc = new QuizService(repo, { now: () => now, perfNow: () => now, rng: () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) });
  return { svc, repo, advance: (ms: number) => (now += ms) };
}

describe('QuizService', () => {
  it('시작 → 문제 → 답(응답 시간 측정) → 즉시 저장 → 다음 → 요약', async () => {
    const { svc, repo, advance } = setup();
    await svc.init();
    await svc.updateSettings({ sessionLength: 5 });
    await svc.start();
    let snap = svc.getSnapshot();
    expect(snap.phase).toBe('question');
    expect(snap.item).not.toBeNull();
    expect(snap.position).toBe(1);
    advance(1800);
    await svc.answer({ kind: 'step', step: snap.item!.note.step });
    snap = svc.getSnapshot();
    expect(snap.phase).toBe('feedback');
    expect(snap.last).toMatchObject({ correct: true, responseMs: 1800 });
    await svc.flush();
    expect(Object.keys(await repo.getStates())).toHaveLength(1);
    expect(await repo.listEvents()).toHaveLength(1);
    for (let i = 0; i < 4; i++) {
      svc.next();
      advance(1000);
      await svc.answer({ kind: 'step', step: 'C' });
    }
    svc.next();
    snap = svc.getSnapshot();
    expect(snap.phase).toBe('summary');
    expect(snap.summary!.total).toBe(5);
  });

  it('피드백 중에는 다시 답할 수 없음 (중복 기록 방지)', async () => {
    const { svc, repo } = setup();
    await svc.init();
    await svc.start();
    const step = svc.getSnapshot().item!.note.step;
    await svc.answer({ kind: 'step', step });
    await svc.answer({ kind: 'step', step });
    await svc.flush();
    expect(await repo.listEvents()).toHaveLength(1);
  });

  it('틀린 아이템은 다음 날 복습 대상 수(dueCount)에 잡힘', async () => {
    const { svc, advance } = setup();
    await svc.init();
    await svc.updateSettings({ sessionLength: 5 });
    await svc.start();
    const wrongStep = svc.getSnapshot().item!.note.step === 'C' ? 'D' : 'C';
    await svc.answer({ kind: 'step', step: wrongStep });
    svc.quit();
    advance(86_400_000);
    await svc.init();
    expect(svc.getSnapshot().dueCount).toBeGreaterThanOrEqual(1);
  });

  it('설정 변경은 저장되고 검증됨', async () => {
    const { svc, repo } = setup();
    await svc.init();
    await svc.updateSettings({ naming: 'letter', quiz: { types: ['T02'], clefs: ['bass'], includeLedger: true } });
    expect((await repo.getSettings()).naming).toBe('letter');
    await svc.updateSettings({ sessionLength: 0 });
    expect(svc.getSnapshot().error).toMatch(/5~100/);
  });

  it('T03 문제는 보기 4개를 함께 제공', async () => {
    const { svc } = setup();
    await svc.init();
    await svc.updateSettings({ quiz: { types: ['T03'], clefs: ['treble'], includeLedger: false } });
    await svc.start();
    expect(svc.getSnapshot().choices).toHaveLength(4);
  });
});
