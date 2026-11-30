import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { BackupService } from './backup-service';
import { IdbLibrary } from '../adapters/storage/idb-library';
import { IdbLearning } from '../adapters/storage/idb-learning';
import { initialState } from '../core/quiz/scheduler';
import { parseBackup } from '../core/backup/backup';

let n = 0;
async function filled() {
  const library = new IdbLibrary(`bk-lib-${n}`);
  const learning = new IdbLearning(`bk-learn-${n++}`);
  const song = await library.addFile('a.mid', new Uint8Array([1, 2, 3, 250]), { title: '곡 A', format: 'midi', durationSec: 9 });
  await library.update(song.id, { favorite: true, tags: ['연습'] });
  await learning.putStates([{ ...initialState('T01:treble:E4'), box: 3, attempts: 2, correct: 2 }]);
  await learning.appendEvent({ key: 'T01:treble:E4', type: 'T01', clef: 'treble', midi: 64, correct: true, responseMs: 1200, grade: 'good', at: 5 });
  await learning.putSettings({ naming: 'letter' });
  await learning.putLessonProgress({ lessonId: 'reading-1', stepIndex: 2, passed: [3], completed: true, updatedAt: 7 });
  return { library, learning, songId: song.id };
}
const empty = () => ({ library: new IdbLibrary(`bk-lib-${n}`), learning: new IdbLearning(`bk-learn-${n++}`) });

describe('백업·복원 (DATA-07)', () => {
  it('내보낸 백업을 빈 기기에 복원하면 악보함(원본 바이트 포함)·학습 기록·설정·레슨 진행이 같음', async () => {
    const a = await filled();
    const text = await new BackupService(a.library, a.learning, () => 100).exportJson();
    const b = empty();
    await new BackupService(b.library, b.learning).importJson(text);
    const songs = await b.library.list();
    expect(songs).toHaveLength(1);
    expect(songs[0]).toMatchObject({ id: a.songId, title: '곡 A', favorite: true, tags: ['연습'] });
    expect(await b.library.getSource(a.songId)).toEqual(new Uint8Array([1, 2, 3, 250]));
    expect((await b.learning.getStates())['T01:treble:E4']!.box).toBe(3);
    expect(await b.learning.listEvents()).toHaveLength(1);
    expect((await b.learning.getSettings()).naming).toBe('letter');
    expect((await b.learning.getLessonProgress())['reading-1']!.completed).toBe(true);
  });
  it('복원은 기존 데이터를 대체 (합치지 않음)', async () => {
    const a = await filled();
    const text = await new BackupService(a.library, a.learning).exportJson();
    const b = await filled();
    await b.learning.appendEvent({ key: 'x', type: 'T01', clef: 'treble', midi: 60, correct: false, responseMs: 1, grade: 'again', at: 9 });
    await new BackupService(b.library, b.learning).importJson(text);
    expect(await b.learning.listEvents()).toHaveLength(1);
  });
  it('형식이 틀린 파일은 거부하고 기존 데이터는 그대로', async () => {
    const b = await filled();
    const svc = new BackupService(b.library, b.learning);
    await expect(svc.importJson('{"app":"other"}')).rejects.toThrow(/PIALIT 백업/);
    await expect(svc.importJson('not json')).rejects.toThrow();
    expect(await b.library.list()).toHaveLength(1);
  });
  it('전체 초기화', async () => {
    const b = await filled();
    await new BackupService(b.library, b.learning).resetAll();
    expect(await b.library.list()).toEqual([]);
    expect(await b.learning.listEvents()).toEqual([]);
    expect(await b.learning.getLessonProgress()).toEqual({});
  });
  it('parseBackup: 필수 필드·버전·원본 데이터 검증', () => {
    expect(parseBackup(JSON.stringify({ app: 'pialit', version: 99 })).ok).toBe(false);
    const bad = { app: 'pialit', version: 1, createdAt: 1, library: [{ song: { id: 's-1' }, sourceBase64: '!!!' }], learning: { settings: {}, items: [], events: [], lessons: [] } };
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });
});
