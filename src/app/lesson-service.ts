/** 레슨 애플리케이션 서비스: 콘텐츠 + 진행 저장 (LRN-04, 05) */
import { IdbLearning } from '../adapters/storage/idb-learning';
import type { LearningRepository } from '../core/learning/learning';
import { canAdvance, emptyProgress, markPassed, nextLesson, sortLessons } from '../core/lesson/progress';
import type { Lesson, LessonProgress } from '../core/lesson/types';

export interface LessonSnapshot {
  readonly ready: boolean;
  readonly lessons: readonly Lesson[];
  readonly progress: Readonly<Record<string, LessonProgress>>;
  /** 전체 기준 다음 레슨 (오늘 화면 추천) */
  readonly next: Lesson | null;
  readonly current: Lesson | null;
  /** 지금 레슨 다음 순서의 미완료 레슨 (없으면 전체 기준) — 레슨 안 "다음 레슨" 버튼 */
  readonly following: Lesson | null;
  readonly stepIndex: number;
  /** 이미 완료한 레슨을 다시 보는 중 (상호작용 스텝을 다시 해 볼 수 있음) */
  readonly review: boolean;
  readonly error: string | null;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class LessonService {
  private snap: LessonSnapshot;
  private readonly listeners = new Set<() => void>();
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly repo: Pick<LearningRepository, 'getLessonProgress' | 'putLessonProgress'> = new IdbLearning(),
    lessons: readonly Lesson[] = [],
    private readonly now: () => number = () => Date.now(),
  ) {
    this.snap = { ready: false, lessons, progress: {}, next: nextLesson(lessons, {}), current: null, following: null, stepIndex: 0, review: false, error: null };
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.snap;

  private set(patch: Partial<LessonSnapshot>) {
    const s = { ...this.snap, ...patch };
    this.snap = { ...s, following: this.followingOf(s.current, s.progress) };
    this.listeners.forEach((cb) => cb());
  }

  private followingOf(current: Lesson | null, progress: Readonly<Record<string, LessonProgress>>): Lesson | null {
    if (!current) return null;
    const sorted = sortLessons(this.snap.lessons);
    const after = sorted.slice(sorted.findIndex((l) => l.id === current.id) + 1).find((l) => !progress[l.id]?.completed);
    return after ?? nextLesson(sorted.filter((l) => l.id !== current.id), progress);
  }

  /** 진행 중인 저장이 끝난 뒤 읽는다. 실패하면 ready=false로 두어 진행을 덮어쓰지 않게 한다 */
  async init(): Promise<void> {
    await this.saving;
    try {
      const stored = await this.repo.getLessonProgress();
      const progress: Record<string, LessonProgress> = {};
      for (const l of this.snap.lessons) {
        const p = stored[l.id];
        if (!p) continue;
        // 레슨 구성이 바뀌었으면 이전 스텝 번호는 무효 (완료 표시는 유지)
        progress[l.id] = (p.version ?? 1) === l.version ? p : { ...p, stepIndex: 0, passed: [], version: l.version };
      }
      // 열려 있는 레슨은 그대로 둔다 (초기화·복원 후 닫기는 호출하는 쪽에서 close())
      this.set({ progress, next: nextLesson(this.snap.lessons, progress), ready: true, error: null });
    } catch (e) {
      this.set({ ready: false, error: `레슨 진행을 불러오지 못했습니다: ${message(e)}` });
    }
  }

  /** 완료한 레슨은 처음부터, 진행 중이면 이어서 */
  open(id: string): void {
    const lesson = this.snap.lessons.find((l) => l.id === id) ?? null;
    if (!lesson) return;
    const p = this.snap.progress[id];
    const stepIndex = p && !p.completed ? Math.min(p.stepIndex, lesson.steps.length - 1) : 0;
    this.set({ current: lesson, stepIndex, review: !!p?.completed });
  }

  close(): void {
    this.set({ current: null, stepIndex: 0, review: false });
  }

  private progressOf(l: Lesson): LessonProgress {
    return { ...(this.snap.progress[l.id] ?? emptyProgress(l.id)), version: l.version };
  }

  /** 앞으로 갈 때는 지나가는 스텝이 모두 통과 가능해야 한다 */
  goTo(index: number): Promise<void> {
    const l = this.snap.current;
    if (!l || index < 0 || index >= l.steps.length) return this.saving;
    if (!this.snap.ready) {
      // 진행을 못 불러온 상태: 화면 이동만 하고 저장하지 않는다
      this.set({ stepIndex: index });
      return this.saving;
    }
    const p = this.progressOf(l);
    for (let i = this.snap.stepIndex; i < index; i++) if (!canAdvance(l, p, i)) return this.saving;
    const next = { ...p, stepIndex: index, updatedAt: this.now() };
    this.set({ stepIndex: index, progress: { ...this.snap.progress, [l.id]: next } });
    return this.persist(next);
  }

  pass(stepIndex: number): Promise<void> {
    const l = this.snap.current;
    if (!l || !this.snap.ready) return this.saving;
    const p = markPassed(l, { ...this.progressOf(l), stepIndex: this.snap.stepIndex }, stepIndex, this.now());
    const progress = { ...this.snap.progress, [l.id]: p };
    this.set({ progress, next: nextLesson(this.snap.lessons, progress) });
    return this.persist(p);
  }

  private persist(p: LessonProgress): Promise<void> {
    this.saving = this.saving
      .then(() => this.repo.putLessonProgress(p))
      .catch((e: unknown) => this.set({ error: `레슨 진행을 저장하지 못했습니다: ${message(e)}` }));
    return this.saving;
  }
}
