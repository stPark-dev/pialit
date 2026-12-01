import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibrarySong } from '../core/library/library';
import { useSession, useSnapshot } from './session-context';

const FORMAT_LABEL: Record<LibrarySong['format'], string> = { midi: 'MIDI', musicxml: 'MusicXML', mxl: 'MXL' };

function fmtDuration(sec?: number): string {
  if (sec === undefined) return '';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
const fmtDate = (t: number) => new Date(t).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });

export function LibraryScreen({ onOpen }: { onOpen: () => void }) {
  const session = useSession();
  const snap = useSnapshot();
  const fileRef = useRef<HTMLInputElement>(null);
  const [songs, setSongs] = useState<LibrarySong[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    session.library.list().then(
      (list) => {
        setSongs(list);
        setLoadError(null);
      },
      (e: unknown) => setLoadError(`악보함을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`),
    );
  }, [session]);
  const act = (p: Promise<unknown>) =>
    p.then(refresh, (e: unknown) => setLoadError(`악보함을 수정하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`));
  useEffect(refresh, [refresh]);

  const openFile = async (f: File | undefined) => {
    if (!f) return;
    await session.openFile(f);
    if (session.getSnapshot().song) onOpen();
    else refresh();
  };
  const openSong = async (id: string) => {
    await session.openFromLibrary(id);
    if (session.getSnapshot().song) onOpen();
  };

  return (
    <div
      className="flex h-full flex-col bg-bg"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void openFile(e.dataTransfer.files[0]);
      }}
    >
      <header className="flex h-14 items-center gap-3 border-b border-line px-4">
        <h1 className="flex-1 text-screen font-semibold">악보함</h1>
        <input
          ref={fileRef}
          type="file"
          accept=".mid,.midi,.musicxml,.xml,.mxl"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="file"
          onChange={(e) => {
            void openFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button className="h-11 rounded-control bg-accent px-4 text-label font-semibold text-on-accent" onClick={() => fileRef.current?.click()}>
          파일 추가
        </button>
      </header>
      {(snap.error || loadError) && <div className="px-4 py-2 text-label text-err" role="alert">✕ {snap.error ?? loadError}</div>}
      <main className="min-h-0 flex-1 overflow-auto p-4">
        {songs && songs.length === 0 && (
          <div className="mx-auto mt-16 max-w-md text-center text-ink-muted">
            <p className="text-title text-ink">아직 등록한 곡이 없습니다</p>
            <p className="mt-2 text-label">MIDI(.mid), MusicXML(.musicxml, .xml), MXL 파일을 추가하거나 이 화면에 끌어다 놓으세요. 원본 파일은 이 기기에만 저장됩니다.</p>
          </div>
        )}
        {/* grid-cols-1(minmax(0,1fr)): 열이 가장 긴 제목에 맞춰 화면보다 넓어지지 않게 */}
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="library-list">
          {songs?.map((s) => (
            <li key={s.id} className="flex items-stretch rounded-card border border-line bg-surface shadow-card">
              <button className="min-w-0 flex-1 p-4 text-left" onClick={() => void openSong(s.id)} data-testid="library-item">
                <div className="line-clamp-2 text-body font-semibold [overflow-wrap:anywhere]">{s.title}</div>
                <div className="truncate text-label text-ink-muted">{s.composer ?? '작곡가 정보 없음'}</div>
                <div className="tabular mt-2 flex gap-2 text-label text-ink-muted">
                  <span className="rounded-[4px] bg-surface-2 px-1.5">{FORMAT_LABEL[s.format]}</span>
                  {Number.isFinite(s.durationSec) && <span>{fmtDuration(s.durationSec)}</span>}
                  <span>{s.lastOpenedAt ? `최근 ${fmtDate(s.lastOpenedAt)}` : `추가 ${fmtDate(s.addedAt)}`}</span>
                </div>
              </button>
              <div className="flex flex-col border-l border-line">
                <button
                  className="h-12 w-12 text-title text-ink-muted aria-pressed:text-accent"
                  aria-pressed={s.favorite}
                  aria-label={`${s.title} 즐겨찾기`}
                  onClick={() => void act(session.library.update(s.id, { favorite: !s.favorite }))}
                >
                  {s.favorite ? '★' : '☆'}
                </button>
                <button
                  className="h-12 w-12 text-label text-ink-muted hover:text-err"
                  aria-label={`${s.title} 삭제`}
                  onClick={() => {
                    if (window.confirm(`'${s.title}'을(를) 악보함에서 삭제할까요? 저장된 원본 파일도 함께 삭제됩니다.`)) {
                      // 대기 중인 수정 저장이 끝난 뒤 지워야 지운 곡의 수정이 다시 생기지 않는다 (리뷰 M4)
                      void act(session.whenEditsSaved().then(() => session.library.remove(s.id)));
                    }
                  }}
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
