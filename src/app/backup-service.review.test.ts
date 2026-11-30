import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BackupService } from './backup-service';
import { IdbLibrary } from '../adapters/storage/idb-library';
import { IdbLearning } from '../adapters/storage/idb-learning';
import { initialState } from '../core/quiz/scheduler';
import { parseBackup } from '../core/backup/backup';

let n = 0;
async function filled(title = 'A') {
  const library = new IdbLibrary(`bkr-lib-${n}`);
  const learning = new IdbLearning(`bkr-learn-${n++}`);
  await library.addFile(`${title}.mid`, new Uint8Array([1, 2, 3, title.charCodeAt(0)]), { title, format: 'midi', durationSec: 3 });
  await learning.putLessonProgress({ lessonId: 'reading-1', stepIndex: 1, passed: [1], completed: true, updatedAt: 1 });
  await learning.putStates([{ ...initialState('T01:treble:E4'), attempts: 3, correct: 3 }]);
  return { library, learning, svc: new BackupService(library, learning) };
}
const mutate = (text: string, fn: (b: any) => void) => {
  const b = JSON.parse(text);
  fn(b);
  return JSON.stringify(b);
};

describe('리뷰 치명적-1·2: 백업 엄격 검증과 원자적 복원', () => {
  it('설정 값이 잘못된 백업은 거부하고 기존 데이터는 그대로', async () => {
    const src = await filled('B');
    const bad = mutate(await src.svc.exportJson(), (b) => (b.learning.settings.naming = 'bogus'));
    const dst = await filled('A');
    await expect(dst.svc.importJson(bad)).rejects.toThrow();
    expect((await dst.library.list()).map((s) => s.title)).toEqual(['A']);
    expect(Object.keys(await dst.learning.getLessonProgress())).toEqual(['reading-1']);
  });
  for (const [what, fn] of [
    ['곡 제목 없음', (b: any) => delete b.library[0].song.title],
    ['작곡가가 숫자', (b: any) => (b.library[0].song.composer = 123)],
    ['태그가 문자열', (b: any) => (b.library[0].song.tags = 'x')],
    ['알 수 없는 형식', (b: any) => (b.library[0].song.format = 'pdf')],
    ['원본 base64 깨짐', (b: any) => (b.library[0].sourceBase64 = '%%%')],
    ['레슨 진행 stepIndex 문자열', (b: any) => (b.learning.lessons[0].stepIndex = 'zz')],
    ['레슨 진행 passed 없음', (b: any) => delete b.learning.lessons[0].passed],
    ['아이템 상태 필드 누락', (b: any) => (b.learning.items[0] = { key: 'T01:treble:E4' })],
    ['이벤트 형식 오류', (b: any) => (b.learning.events = [{ key: 'k', at: 'x' }])],
  ] as const) {
    it(`거부: ${what}`, async () => {
      const src = await filled('B');
      expect(parseBackup(mutate(await src.svc.exportJson(), fn as (b: any) => void)).ok).toBe(false);
    });
  }
  it('곡 원본이 형식별 크기 제한(MIDI 1MB)을 넘으면 거부', async () => {
    const src = await filled('B');
    const big = mutate(await src.svc.exportJson(), (b) => (b.library[0].sourceBase64 = 'A'.repeat(1.5 * 1024 * 1024)));
    expect(parseBackup(big).ok).toBe(false);
  });
  it('학습 DB 복원 중 실패하면(쓰기 오류) 학습 데이터는 이전 상태 그대로 (한 트랜잭션)', async () => {
    const dst = await filled('A');
    const orig = dst.learning.replaceAll.bind(dst.learning);
    let called = false;
    dst.learning.replaceAll = async (data) => {
      called = true;
      return orig({ ...data, events: [{ bad: Symbol('x') } as never] });
    };
    const src = await filled('B');
    await expect(dst.svc.importJson(await src.svc.exportJson())).rejects.toThrow();
    expect(called).toBe(true);
    expect(Object.keys(await dst.learning.getLessonProgress())).toEqual(['reading-1']);
  });
});

describe('리뷰 치명적-2: 읽을 때 손상 기록 걸러내기', () => {
  it('손상된 레슨 진행·아이템 상태는 무시', async () => {
    const name = `bkr-raw-${n++}`;
    const learning = new IdbLearning(name);
    await learning.putLessonProgress({ lessonId: 'ok', stepIndex: 0, passed: [], completed: false, updatedAt: 1 });
    await learning.putLessonProgress({ lessonId: 'bad', stepIndex: 'zz' } as never);
    await learning.putStates([initialState('T01:treble:E4'), { key: 'T01:treble:F4' } as never]);
    expect(Object.keys(await learning.getLessonProgress())).toEqual(['ok']);
    expect(Object.keys(await learning.getStates())).toEqual(['T01:treble:E4']);
  });
});

describe('리뷰 3차-1 낮음: 연습 기록 필드가 없는 예전 백업', () => {
  it('복원해도 기존 연습 기록은 유지', async () => {
    const dst = await filled('A');
    await dst.learning.addPracticeLog({
      songId: 's', startedAt: 1, endedAt: 2, activeSec: 9, mode: 'follow', hands: { L: true, R: true }, tempoScale: 1, loop: null, stats: null, waitWrong: 0, measures: [],
    });
    const src = await filled('B');
    const old = mutate(await src.svc.exportJson(), (b) => delete b.learning.practice);
    await dst.svc.importJson(old);
    expect(await dst.learning.listPracticeLogs()).toHaveLength(1);
  });
});
