// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { LessonService } from './lesson-service';
import { IdbLearning } from '../adapters/storage/idb-learning';
import type { Lesson } from '../core/lesson/types';

const L1: Lesson = {
  id: 'l1', course: 'reading', order: 1, version: 1, title: 'A', summary: 's',
  steps: [{ kind: 'explain', body: ['x'] }, { kind: 'try', prompt: 'p', range: [60, 72], expect: { mode: 'any', notes: [60] } }, { kind: 'explain', body: ['끝'] }],
};
const L2: Lesson = { ...L1, id: 'l2', order: 2 };
let n = 0;
const setup = () => {
  const repo = new IdbLearning(`lesson-svc-${n++}`);
  return { repo, svc: new LessonService(repo, [L1, L2], () => 1000) };
};

describe('LessonService (LRN-04, 05)', () => {
  it('다음 레슨 추천 → 열기 → 설명 스텝은 넘어가고, 직접 해보기는 통과해야 다음', async () => {
    const { svc } = setup();
    await svc.init();
    expect(svc.getSnapshot().next!.id).toBe('l1');
    svc.open('l1');
    expect(svc.getSnapshot().stepIndex).toBe(0);
    await svc.goTo(1);
    await svc.goTo(2);
    expect(svc.getSnapshot().stepIndex).toBe(1);
    await svc.pass(1);
    await svc.goTo(2);
    expect(svc.getSnapshot().stepIndex).toBe(2);
    expect(svc.getSnapshot().progress.l1!.completed).toBe(true);
    expect(svc.getSnapshot().next!.id).toBe('l2');
  });
  it('진행은 저장되어 다시 열면 이어서 (LRN-05)', async () => {
    const { svc, repo } = setup();
    await svc.init();
    svc.open('l1');
    await svc.goTo(1);
    const again = new LessonService(repo, [L1, L2], () => 2000);
    await again.init();
    again.open('l1');
    expect(again.getSnapshot().stepIndex).toBe(1);
  });
  it('완료한 레슨은 처음부터 다시 볼 수 있고 완료 상태는 유지', async () => {
    const { svc } = setup();
    await svc.init();
    svc.open('l1');
    await svc.pass(1);
    svc.close();
    svc.open('l1');
    expect(svc.getSnapshot().stepIndex).toBe(0);
    expect(svc.getSnapshot().progress.l1!.completed).toBe(true);
  });
  it('없는 레슨·범위 밖 스텝은 무시', async () => {
    const { svc } = setup();
    await svc.init();
    svc.open('nope');
    expect(svc.getSnapshot().current).toBeNull();
    svc.open('l1');
    await svc.goTo(-1);
    await svc.goTo(99);
    expect(svc.getSnapshot().stepIndex).toBe(0);
  });
  it('레슨 안의 "다음 레슨"은 순서상 바로 뒤의 미완료 레슨 (다른 과정의 앞 레슨으로 돌아가지 않음)', async () => {
    const K1: Lesson = { ...L1, id: 'k1', course: 'keyboard', order: 1 };
    const K2: Lesson = { ...L1, id: 'k2', course: 'keyboard', order: 2 };
    const repo = new IdbLearning(`lesson-svc-${n++}`);
    const svc = new LessonService(repo, [L1, K1, K2], () => 1);
    await svc.init();
    svc.open('k1');
    await svc.pass(1);
    expect(svc.getSnapshot().following!.id).toBe('k2');
    expect(svc.getSnapshot().next!.id).toBe('l1');
    svc.open('k2');
    await svc.pass(1);
    expect(svc.getSnapshot().following!.id).toBe('l1');
  });
  it('리뷰 높음-1: 진행 불러오기 전·실패 시에는 진행을 덮어쓰지 않음', async () => {
    const { repo } = setup();
    await repo.putLessonProgress({ lessonId: 'l1', stepIndex: 1, passed: [1], completed: true, updatedAt: 1, version: 1 });
    let fail = true;
    const flaky = { getLessonProgress: () => (fail ? Promise.reject(new Error('x')) : repo.getLessonProgress()), putLessonProgress: (p: never) => repo.putLessonProgress(p) };
    const svc = new LessonService(flaky, [L1, L2], () => 5);
    await svc.init();
    expect(svc.getSnapshot().error).toBeTruthy();
    svc.open('l1');
    await svc.goTo(1);
    await svc.pass(1);
    expect((await repo.getLessonProgress()).l1!.completed).toBe(true);
    fail = false;
    await svc.init();
    expect(svc.getSnapshot().progress.l1!.completed).toBe(true);
  });
  it('리뷰 중간-1: init은 진행 중인 저장이 끝난 뒤 읽음 (화면 이동 직후에도 통과 기록 유지)', async () => {
    const { svc } = setup();
    await svc.init();
    svc.open('l1');
    void svc.pass(1);
    await svc.init();
    expect(svc.getSnapshot().progress.l1!.passed).toEqual([1]);
  });
  it('리뷰 중간-4: 레슨 콘텐츠 버전이 바뀌면 이전 진행의 통과 스텝은 무효 (완료 표시는 유지)', async () => {
    const { repo } = setup();
    await repo.putLessonProgress({ lessonId: 'l1', stepIndex: 2, passed: [1], completed: true, updatedAt: 1, version: 1 });
    const svc = new LessonService(repo, [{ ...L1, version: 2 }, L2], () => 5);
    await svc.init();
    expect(svc.getSnapshot().progress.l1).toMatchObject({ passed: [], completed: true });
  });
  it('완료한 레슨을 다시 열면 복습 모드 (스텝 0부터, 다시 쳐 볼 수 있음)', async () => {
    const { svc } = setup();
    await svc.init();
    svc.open('l1');
    await svc.pass(1);
    svc.close();
    svc.open('l1');
    expect(svc.getSnapshot().review).toBe(true);
  });
});

describe('회귀: 처음 사용자가 레슨을 연 직후 init이 와도 레슨이 닫히지 않음', () => {
  it('open → init → 여전히 열려 있음', async () => {
    const repo = new IdbLearning(`lesson-svc-reg-${n++}`);
    const svc = new LessonService(repo, [L1, L2], () => 1);
    await svc.init();
    svc.open('l1');
    await svc.init();
    expect(svc.getSnapshot().current?.id).toBe('l1');
  });
});
