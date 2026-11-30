import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IdbLibrary } from './idb-library';

let lib: IdbLibrary;
let n = 0;
beforeEach(() => {
  lib = new IdbLibrary(`test-library-${n++}`);
});
const bytes = (s: string) => new TextEncoder().encode(s);
const meta = { title: '곡', format: 'midi' as const, durationSec: 10 };

describe('IdbLibrary (LIB-01~05, 12)', () => {
  it('파일 등록 → 목록, 원본 바이트를 그대로 보존 (LIB-05)', async () => {
    const src = new Uint8Array([0, 1, 2, 255, 254]);
    const song = await lib.addFile('a.mid', src, meta);
    expect(song).toMatchObject({ title: '곡', fileName: 'a.mid', format: 'midi', favorite: false, tags: [], sizeBytes: 5 });
    expect(song.sourceHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await lib.list()).toHaveLength(1);
    expect(await lib.getSource(song.id)).toEqual(src);
  });
  it('같은 내용 파일은 중복 등록하지 않음 (해시)', async () => {
    const a = await lib.addFile('a.mid', bytes('x'), meta);
    const b = await lib.addFile('copy.mid', bytes('x'), meta);
    expect(b.id).toBe(a.id);
    expect(await lib.list()).toHaveLength(1);
  });
  it('즐겨찾기·태그·최근 연 날짜 수정, 최근 순 정렬', async () => {
    const a = await lib.addFile('a.mid', bytes('a'), { ...meta, title: 'A' });
    await new Promise((r) => setTimeout(r, 2));
    const b = await lib.addFile('b.mid', bytes('b'), { ...meta, title: 'B' });
    await lib.update(a.id, { favorite: true, tags: ['바흐'], lastOpenedAt: Date.now() + 1000 });
    const list = await lib.list();
    expect(list.map((s) => s.title)).toEqual(['A', 'B']);
    expect(list[0]).toMatchObject({ favorite: true, tags: ['바흐'] });
    expect(b.id).not.toBe(a.id);
  });
  it('삭제하면 원본도 삭제', async () => {
    const a = await lib.addFile('a.mid', bytes('a'), meta);
    await lib.remove(a.id);
    expect(await lib.list()).toEqual([]);
    expect(await lib.getSource(a.id)).toBeNull();
  });
  it('없는 곡 수정은 오류', async () => {
    await expect(lib.update('nope', { favorite: true })).rejects.toThrow();
  });
  it('입력 검증: 빈 제목은 파일 이름으로, 태그 공백 제거·중복 제거', async () => {
    const a = await lib.addFile('my song.mid', bytes('q'), { ...meta, title: '  ' });
    expect(a.title).toBe('my song');
    const u = await lib.update(a.id, { tags: [' 연습 ', '연습', ''] });
    expect(u.tags).toEqual(['연습']);
  });
});
