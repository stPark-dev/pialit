/** IndexedDB 학습 기록 저장소: items(아이템 상태), events(응답 로그, append-only), settings */
import type { ItemState } from '../../core/quiz/scheduler';
import type { LessonProgress } from '../../core/lesson/types';
import { isItemState, isLessonProgress, isPracticeLog, isQuizEvent, validateSettings as validate } from '../../core/learning/guards';
import { DEFAULT_LEARNING_SETTINGS, type LearningRepository, type LearningSettings, type PracticeLog, type QuizEvent } from '../../core/learning/learning';

/** v1: items, events, settings / v2: lessons(레슨 진행) / v3: practice(연습 기록) */
const VERSION = 3;
function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('IndexedDB 요청 실패'));
  });
}

export class IdbLearning implements LearningRepository {
  private dbp: Promise<IDBDatabase> | null = null;

  constructor(private readonly name = 'pialit-learning') {}

  private db(): Promise<IDBDatabase> {
    this.dbp ??= new Promise((res, rej) => {
      const open = indexedDB.open(this.name, VERSION);
      open.onupgradeneeded = (ev) => {
        // 버전별 단계적 마이그레이션: 기존 저장소·데이터는 그대로 두고 필요한 것만 추가
        const db = open.result;
        if (ev.oldVersion < 1) {
          db.createObjectStore('items', { keyPath: 'key' });
          db.createObjectStore('events', { autoIncrement: true }).createIndex('at', 'at');
          db.createObjectStore('settings');
        }
        if (ev.oldVersion < 2) db.createObjectStore('lessons', { keyPath: 'lessonId' });
        if (ev.oldVersion < 3) db.createObjectStore('practice', { autoIncrement: true }).createIndex('songId', 'songId');
      };
      open.onsuccess = () => {
        // 다른 탭에서 스키마를 올리려 하면 연결을 닫아 업그레이드를 막지 않는다
        open.result.onversionchange = () => {
          open.result.close();
          this.dbp = null;
        };
        res(open.result);
      };
      open.onerror = () => rej(open.error ?? new Error('학습 기록 데이터베이스를 열 수 없습니다'));
      // 옛 버전이 열린 다른 탭이 업그레이드를 막으면 무한히 기다리지 않고 알린다
      open.onblocked = () => {
        this.dbp = null;
        rej(new Error('다른 탭에서 PIALIT이 열려 있어 업데이트를 마치지 못했습니다. 다른 탭을 닫고 새로고침해 주세요.'));
      };
    });
    return this.dbp;
  }

  private async run<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => Promise<T> | T): Promise<T> {
    const t = (await this.db()).transaction(stores, mode);
    const done = new Promise<void>((res, rej) => {
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error ?? new Error('학습 기록 저장 실패'));
      t.onabort = () => rej(t.error ?? new Error('학습 기록 저장이 취소되었습니다'));
    });
    let result: T;
    try {
      result = await fn(t);
    } catch (e) {
      try {
        t.abort();
      } catch {
        /* 이미 끝난 트랜잭션 */
      }
      await done.catch(() => undefined);
      throw e;
    }
    await done;
    return result;
  }

  async getStates(): Promise<Record<string, ItemState>> {
    const all = await this.run(['items'], 'readonly', (t) => req(t.objectStore('items').getAll() as IDBRequest<unknown[]>));
    return Object.fromEntries(all.filter(isItemState).map((s) => [s.key, s])); // 손상 기록은 무시
  }

  putStates(states: readonly ItemState[]): Promise<void> {
    return this.run(['items'], 'readwrite', (t) => {
      for (const s of states) t.objectStore('items').put(s);
    });
  }

  appendEvent(event: QuizEvent): Promise<void> {
    return this.run(['events'], 'readwrite', (t) => {
      t.objectStore('events').add(event);
    });
  }

  recordAnswer(event: QuizEvent, update: (prev: ItemState | undefined) => ItemState): Promise<ItemState> {
    return this.run(['items', 'events'], 'readwrite', (t) =>
      new Promise<ItemState>((res, rej) => {
        // 콜백 안에서 이어서 요청해야 트랜잭션이 끝나지 않는다 (await를 끼우지 않음)
        const get = t.objectStore('items').get(event.key);
        get.onsuccess = () => {
          let next: ItemState;
          try {
            next = update(get.result as ItemState | undefined);
          } catch (e) {
            rej(e);
            return;
          }
          t.objectStore('items').put(next);
          t.objectStore('events').add(event);
          res(next);
        };
        get.onerror = () => rej(get.error);
      }),
    );
  }

  listEvents(since = -Infinity): Promise<QuizEvent[]> {
    return this.run(['events'], 'readonly', (t) =>
      req(t.objectStore('events').index('at').getAll(Number.isFinite(since) ? IDBKeyRange.lowerBound(since) : undefined) as IDBRequest<unknown[]>),
    ).then((all) => all.filter(isQuizEvent));
  }

  recentResponseTimes(limit: number): Promise<number[]> {
    return this.run(['events'], 'readonly', async (t) => {
      const out: number[] = [];
      await new Promise<void>((res, rej) => {
        const cur = t.objectStore('events').index('at').openCursor(null, 'prev');
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c || out.length >= limit) return res();
          const e = c.value as QuizEvent;
          if (e.timed !== false) out.push(e.responseMs);
          c.continue();
        };
        cur.onerror = () => rej(cur.error);
      });
      return out.reverse();
    });
  }

  addPracticeLog(log: PracticeLog): Promise<void> {
    return this.run(['practice'], 'readwrite', (t) => {
      t.objectStore('practice').add(log);
    });
  }

  async listPracticeLogs(songId?: string): Promise<PracticeLog[]> {
    const all = await this.run(['practice'], 'readonly', (t) =>
      req((songId ? t.objectStore('practice').index('songId').getAll(songId) : t.objectStore('practice').getAll()) as IDBRequest<unknown[]>),
    );
    return all.filter(isPracticeLog);
  }

  async getLessonProgress(): Promise<Record<string, LessonProgress>> {
    const all = await this.run(['lessons'], 'readonly', (t) => req(t.objectStore('lessons').getAll() as IDBRequest<unknown[]>));
    return Object.fromEntries(all.filter(isLessonProgress).map((p) => [p.lessonId, p])); // 손상 기록은 무시
  }

  putLessonProgress(p: LessonProgress): Promise<void> {
    return this.run(['lessons'], 'readwrite', (t) => {
      t.objectStore('lessons').put(p);
    });
  }

  /** 백업 복원: 한 트랜잭션에서 모두 지우고 다시 채운다 (중간에 실패하면 이전 상태 그대로) */
  replaceAll(data: { settings: LearningSettings; items: readonly ItemState[]; events: readonly QuizEvent[]; lessons: readonly LessonProgress[]; practice?: readonly PracticeLog[] }): Promise<void> {
    const settings = validate({ ...DEFAULT_LEARNING_SETTINGS, ...data.settings });
    return this.run(['items', 'events', 'settings', 'lessons', 'practice'], 'readwrite', (t) => {
      // 연습 기록이 없는(예전) 백업이면 기존 연습 기록은 그대로 둔다
      for (const name of ['items', 'events', 'settings', 'lessons', ...(data.practice ? ['practice'] : [])]) t.objectStore(name).clear();
      for (const l of data.practice ?? []) t.objectStore('practice').add(l);
      t.objectStore('settings').put(settings, 'learning');
      for (const s of data.items) t.objectStore('items').put(s);
      for (const e of data.events) t.objectStore('events').add(e);
      for (const p of data.lessons) t.objectStore('lessons').put(p);
    });
  }

  /** 전체 초기화 */
  clearAll(): Promise<void> {
    return this.run(['items', 'events', 'settings', 'lessons', 'practice'], 'readwrite', (t) => {
      for (const name of ['items', 'events', 'settings', 'lessons', 'practice']) t.objectStore(name).clear();
    });
  }

  async getSettings(): Promise<LearningSettings> {
    const s = await this.run(['settings'], 'readonly', (t) => req(t.objectStore('settings').get('learning') as IDBRequest<LearningSettings | undefined>));
    try {
      return validate({ ...DEFAULT_LEARNING_SETTINGS, ...s });
    } catch {
      return DEFAULT_LEARNING_SETTINGS; // 저장된 설정이 손상되면 기본값
    }
  }

  async putSettings(patch: Partial<LearningSettings>): Promise<LearningSettings> {
    const next = validate({ ...(await this.getSettings()), ...patch });
    await this.run(['settings'], 'readwrite', (t) => {
      t.objectStore('settings').put(next, 'learning');
    });
    return next;
  }
}
