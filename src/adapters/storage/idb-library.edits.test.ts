import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { IdbLibrary } from './idb-library';
import { emptyEdits, setFinger, setHand } from '../../core/editing/edits';

let n = 0;
describe('사용자 수정 저장 (LIB-06) + 악보함 DB v1→v2', () => {
  it('곡별 저장·조회·덮어쓰기, 곡 삭제 시 함께 삭제', async () => {
    const lib = new IdbLibrary(`edits-${n++}`);
    const song = await lib.addFile('a.mid', new Uint8Array([1, 2]), { title: 'A', format: 'midi' });
    expect(await lib.getEdits(song.id)).toBeNull();
    let e = setFinger(emptyEdits(song.id, song.sourceHash, 1), 'n1', 3, 2);
    await lib.putEdits(e);
    e = setHand(e, ['n2'], 'L', 3);
    await lib.putEdits(e);
    expect(await lib.getEdits(song.id)).toEqual(e);
    await lib.remove(song.id);
    expect(await lib.getEdits(song.id)).toBeNull();
  });
  it('손상된 수정 기록은 무시', async () => {
    const lib = new IdbLibrary(`edits-${n++}`);
    await lib.putEdits({ songId: 'x', fingering: { a: 9 } } as never);
    expect(await lib.getEdits('x')).toBeNull();
  });
  it('v1 데이터베이스(수정 저장소 없음)를 열면 기존 곡을 유지한 채 업그레이드', async () => {
    const name = `edits-v1-${n++}`;
    await new Promise<void>((res, rej) => {
      const o = indexedDB.open(name, 1);
      o.onupgradeneeded = () => {
        o.result.createObjectStore('songs', { keyPath: 'id' }).put({ id: 's-1', title: 'old' });
        o.result.createObjectStore('sources');
      };
      o.onsuccess = () => (o.result.close(), res());
      o.onerror = () => rej(o.error);
    });
    const lib = new IdbLibrary(name);
    expect(await lib.getEdits('s-1')).toBeNull();
    expect((await lib.list()).map((s) => s.id)).toEqual(['s-1']);
  });
});
