import { useCallback, useEffect, useRef, useState } from 'react';
import type { LibrarySong } from '../core/library/library';
import { AnimatePresence, m } from 'motion/react';
import { ConfirmSheet } from './motion/BottomSheet';
import { useMotionReady } from './motion/MotionRoot';
import { SPRING, cssDuration } from './motion/tokens';
import { IconLibrary, IconPlus, IconQuiz, IconStar, IconTrash } from './icons';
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
  const [pendingDelete, setPendingDelete] = useState<LibrarySong | null>(null);
  const lastDeleted = useRef<string | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const ready = useMotionReady();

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
      <header className="screen-header">
        <h1 className="screen-title">악보함</h1>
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
        <button ref={addRef} className="btn btn-weak btn-sm" onClick={() => fileRef.current?.click()}>
          <IconPlus size={18} />
          파일 추가
        </button>
      </header>
      {(snap.error || loadError) && <div className="px-5 py-2 text-label text-err" role="alert">✕ {snap.error ?? loadError}</div>}
      <main className="min-h-0 flex-1 overflow-auto px-4 pb-6 sm:px-5">
        {songs && songs.length === 0 && (
          <div className="card mx-auto mt-6 max-w-md p-8 text-center text-ink-muted">
            <IconLibrary size={40} className="mx-auto text-accent" />
            <p className="mt-3 text-title font-bold text-ink">아직 등록한 곡이 없어요</p>
            <p className="mt-2 text-label" data-oneline>.mid · .musicxml · .xml · .mxl 지원</p>
            <p className="text-label" data-oneline>여기에 끌어다 놓아도 돼요</p>
            <p className="text-label" data-oneline>원본은 이 기기에만 저장돼요</p>
          </div>
        )}
        {/* grid-cols-1(minmax(0,1fr)): 열이 가장 긴 제목에 맞춰 화면보다 넓어지지 않게 */}
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="library-list">
          {/* 추가·삭제·즐겨찾기 정렬 변화는 레이아웃 전환으로 (DESIGN.md §5.4.2 카드·목록) */}
          {/* 첫 로드는 등장 애니메이션 없이 (탭에 들어올 때마다 다시 재생하지 않음, 리뷰 M5) */}
          {songs && (
          <AnimatePresence initial={false}>
          {songs.map((s) => (
            <m.li
              key={s.id}
              layout
              layoutDependency={songs}
              data-song-id={s.id}
              initial={ready ? { opacity: 0, scale: 0.98 } : false}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: cssDuration('quick') } }}
              transition={SPRING.smooth}
              className="card flex items-center overflow-hidden"
            >
              <button className="flex min-w-0 flex-1 items-center gap-3.5 py-4 pl-4 text-left transition-colors focus-visible:outline-offset-[-2px] active:bg-surface-2" onClick={() => void openSong(s.id)} data-testid="library-item">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-accent-weak text-on-accent-weak" aria-hidden="true">
                  <IconQuiz size={22} />
                </span>
                <span className="min-w-0 flex-1">
                <span className="line-clamp-2 block text-body font-bold [overflow-wrap:anywhere]">{s.title}</span>
                <span className="block truncate text-label text-ink-muted">{s.composer ?? '작곡가 정보 없음'}</span>
                <span className="tabular mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-ink-muted">
                  <span className="chip">{FORMAT_LABEL[s.format]}</span>
                  {Number.isFinite(s.durationSec) && <span>{fmtDuration(s.durationSec)}</span>}
                  <span>{s.lastOpenedAt ? `최근 ${fmtDate(s.lastOpenedAt)}` : `추가 ${fmtDate(s.addedAt)}`}</span>
                </span>
                </span>
              </button>
              <div className="flex shrink-0 flex-col pr-1.5">
                <button
                  className="flex h-12 w-12 items-center justify-center rounded-full text-ink-muted transition motion-ok:active:scale-90 aria-pressed:text-accent"
                  aria-pressed={s.favorite}
                  aria-label={`${s.title} 즐겨찾기`}
                  onClick={() => void act(session.library.update(s.id, { favorite: !s.favorite }))}
                >
                  <IconStar size={22} filled={s.favorite} />
                </button>
                <button
                  className="flex h-12 w-12 items-center justify-center rounded-full text-ink-muted transition hover:text-err motion-ok:active:scale-90"
                  aria-label={`${s.title} 삭제`}
                  onClick={() => {
                    lastDeleted.current = null;
                    setPendingDelete(s);
                  }}
                  aria-haspopup="dialog"
                >
                  <IconTrash size={20} />
                </button>
              </div>
            </m.li>
          ))}
          </AnimatePresence>
          )}
        </ul>
      </main>
      <ConfirmSheet
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        destructive
        testId="delete-confirm"
        title="이 곡을 삭제할까요?"
        description={pendingDelete ? `'${pendingDelete.title}' — 저장된 원본 파일과 고친 운지도 함께 삭제됩니다.` : undefined}
        confirmLabel="삭제"
        returnFocus={() =>
          // 지운 곡의 버튼은 곧 사라지므로 다음 곡(없으면 '파일 추가')으로 (리뷰 M1). 취소면 null → 삭제 버튼으로
          lastDeleted.current
            ? (document.querySelector<HTMLElement>(`[data-song-id]:not([data-song-id="${lastDeleted.current}"]) [data-testid="library-item"]`) ?? addRef.current)
            : null
        }
        onConfirm={() => {
          const target = pendingDelete;
          lastDeleted.current = target?.id ?? null;
          // 대기 중인 수정 저장이 끝난 뒤 지워야 지운 곡의 수정이 다시 생기지 않는다 (리뷰 M4)
          if (target) void act(session.whenEditsSaved().then(() => session.library.remove(target.id)));
        }}
      />
    </div>
  );
}
