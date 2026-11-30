/** IndexedDB 악보함 저장소. 원본 파일은 바이트 그대로 `sources`에, 메타데이터는 `songs`에 저장. */
import { isUserEdits, type UserEdits } from '../../core/editing/edits';
import { normalizeTags, titleFromFileName, type LibraryRepository, type LibrarySong, type NewSongMeta, type SongPatch } from '../../core/library/library';

/** v1: songs, sources / v2: edits(사용자 수정 레이어) */
const VERSION = 2;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('IndexedDB 요청 실패'));
  });
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class IdbLibrary implements LibraryRepository {
  private dbp: Promise<IDBDatabase> | null = null;

  constructor(private readonly name = 'piano-library') {}

  private db(): Promise<IDBDatabase> {
    this.dbp ??= new Promise((res, rej) => {
      const open = indexedDB.open(this.name, VERSION);
      open.onupgradeneeded = (ev) => {
        const db = open.result;
        if (ev.oldVersion < 1) {
          db.createObjectStore('songs', { keyPath: 'id' });
          db.createObjectStore('sources');
        }
        if (ev.oldVersion < 2) db.createObjectStore('edits', { keyPath: 'songId' });
      };
      open.onsuccess = () => {
        open.result.onversionchange = () => {
          open.result.close();
          this.dbp = null;
        };
        res(open.result);
      };
      open.onerror = () => rej(open.error ?? new Error('악보함 데이터베이스를 열 수 없습니다'));
      open.onblocked = () => {
        this.dbp = null;
        rej(new Error('다른 탭에서 PIALIT이 열려 있어 업데이트를 마치지 못했습니다. 다른 탭을 닫고 새로고침해 주세요.'));
      };
    });
    return this.dbp;
  }

  private async tx(mode: IDBTransactionMode) {
    const db = await this.db();
    const t = db.transaction(['songs', 'sources', 'edits'], mode);
    const done = new Promise<void>((res, rej) => {
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error ?? new Error('악보함 저장 실패'));
      t.onabort = () => rej(t.error ?? new Error('악보함 저장이 취소되었습니다'));
    });
    return { songs: t.objectStore('songs'), sources: t.objectStore('sources'), edits: t.objectStore('edits'), done };
  }

  async addFile(fileName: string, bytes: Uint8Array, meta: NewSongMeta): Promise<LibrarySong> {
    const hash = await sha256Hex(bytes);
    const id = `s-${hash.slice(0, 20)}`;
    const t = await this.tx('readwrite');
    const existing = (await req(t.songs.get(id))) as LibrarySong | undefined;
    if (existing) {
      await t.done;
      return existing;
    }
    const song: LibrarySong = {
      id,
      title: meta.title.trim() || titleFromFileName(fileName),
      ...(meta.composer ? { composer: meta.composer.trim() } : {}),
      format: meta.format,
      fileName,
      sourceHash: hash,
      sizeBytes: bytes.byteLength,
      ...(meta.durationSec !== undefined ? { durationSec: meta.durationSec } : {}),
      addedAt: Date.now(),
      favorite: false,
      tags: [],
    };
    t.songs.put(song);
    t.sources.put(bytes.slice(), id);
    await t.done;
    return song;
  }

  async list(): Promise<LibrarySong[]> {
    const t = await this.tx('readonly');
    const all = (await req(t.songs.getAll())) as LibrarySong[];
    await t.done;
    return all.sort((a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt));
  }

  async getSource(id: string): Promise<Uint8Array | null> {
    const t = await this.tx('readonly');
    const v = (await req(t.sources.get(id))) as Uint8Array | undefined;
    await t.done;
    return v ? new Uint8Array(v) : null;
  }

  async update(id: string, patch: SongPatch): Promise<LibrarySong> {
    const t = await this.tx('readwrite');
    const cur = (await req(t.songs.get(id))) as LibrarySong | undefined;
    if (!cur) {
      await t.done;
      throw new Error('악보함에서 곡을 찾을 수 없습니다');
    }
    const next: LibrarySong = {
      ...cur,
      ...patch,
      ...(patch.title !== undefined ? { title: patch.title.trim() || cur.title } : {}),
      ...(patch.tags ? { tags: normalizeTags(patch.tags) } : {}),
    };
    t.songs.put(next);
    await t.done;
    return next;
  }

  /** 백업 복원: 한 트랜잭션에서 모두 지우고 다시 채운다. id·해시는 원본 바이트로 다시 계산 */
  async replaceAll(entries: readonly { song: LibrarySong; bytes: Uint8Array; edits?: UserEdits }[]): Promise<void> {
    const prepared = await Promise.all(
      entries.map(async ({ song, bytes, edits }) => {
        const hash = await sha256Hex(bytes);
        const id = `s-${hash.slice(0, 20)}`;
        return { song: { ...song, id, sourceHash: hash, sizeBytes: bytes.byteLength }, bytes, edits: edits ? { ...edits, songId: id, basedOnSourceHash: hash } : undefined };
      }),
    );
    const t = await this.tx('readwrite');
    t.songs.clear();
    t.sources.clear();
    t.edits.clear();
    for (const { song, bytes, edits } of prepared) {
      t.songs.put(song);
      t.sources.put(bytes, song.id);
      if (edits) t.edits.put(edits);
    }
    await t.done;
  }

  /** 전체 초기화 */
  async clearAll(): Promise<void> {
    const t = await this.tx('readwrite');
    t.songs.clear();
    t.sources.clear();
    t.edits.clear();
    await t.done;
  }

  async getEdits(songId: string): Promise<UserEdits | null> {
    const t = await this.tx('readonly');
    const v = await req(t.edits.get(songId));
    await t.done;
    return isUserEdits(v) ? v : null; // 손상된 기록은 무시
  }

  async putEdits(edits: UserEdits): Promise<void> {
    const t = await this.tx('readwrite');
    t.edits.put(edits);
    await t.done;
  }

  async remove(id: string): Promise<void> {
    const t = await this.tx('readwrite');
    t.songs.delete(id);
    t.sources.delete(id);
    t.edits.delete(id);
    await t.done;
  }
}
