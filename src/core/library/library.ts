import type { UserEdits } from '../editing/edits';
/** 악보함 저장소 인터페이스 (Repository 패턴, ARCHITECTURE.md §8). 구현체는 adapters/storage. */
export type SongFormat = 'midi' | 'musicxml' | 'mxl';

export interface LibrarySong {
  readonly id: string;
  readonly title: string;
  readonly composer?: string;
  readonly format: SongFormat;
  readonly fileName: string;
  /** 원본 파일 SHA-256 (무결성·중복 확인) */
  readonly sourceHash: string;
  readonly sizeBytes: number;
  readonly durationSec?: number;
  readonly addedAt: number;
  readonly lastOpenedAt?: number;
  readonly favorite: boolean;
  readonly tags: readonly string[];
}

export interface NewSongMeta {
  readonly title: string;
  readonly composer?: string;
  readonly format: SongFormat;
  readonly durationSec?: number;
}

export type SongPatch = Partial<Pick<LibrarySong, 'title' | 'favorite' | 'tags' | 'lastOpenedAt'>>;

export interface LibraryRepository {
  addFile(fileName: string, bytes: Uint8Array, meta: NewSongMeta): Promise<LibrarySong>;
  list(): Promise<LibrarySong[]>;
  getSource(id: string): Promise<Uint8Array | null>;
  update(id: string, patch: SongPatch): Promise<LibrarySong>;
  remove(id: string): Promise<void>;
  /** 사용자 수정 레이어 (원본과 따로) */
  getEdits(songId: string): Promise<UserEdits | null>;
  putEdits(edits: UserEdits): Promise<void>;
}

/** 태그 정규화: 공백 제거, 빈 값·중복 제거, 최대 20개·각 30자 */
export function normalizeTags(tags: readonly string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().slice(0, 30)).filter(Boolean))].slice(0, 20);
}

export function titleFromFileName(name: string): string {
  return name.replace(/\.(mid|midi|musicxml|xml|mxl)$/i, '').trim() || '제목 없음';
}
