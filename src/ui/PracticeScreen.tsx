import { lazy, Suspense, useMemo, useState } from 'react';
import { keyboardLayout } from '../core/keyboard/layout';
import { useSession, useSnapshot } from './session-context';
import { keyboardRange } from './keyboard-range';
import { PianoRollCanvas } from './PianoRollCanvas';
import { VirtualKeyboard } from './VirtualKeyboard';
import { TransportBar } from './TransportBar';
import { StatusLine } from './StatusLine';
import { PracticeBar, PracticeStatus } from './PracticeBar';
import { FingeringPanel } from './FingeringPanel';
import { keyName } from './QuizKeyboard';
import { useQuizSnapshot } from './quiz-context';
import type { PracticeView } from '../app/practice-session';

// OSMD는 크기가 커서 악보 보기를 처음 열 때만 불러온다
const SheetView = lazy(() => import('./SheetView').then((m) => ({ default: m.SheetView })));

const VIEWS: { id: PracticeView; label: string; needsScore: boolean }[] = [
  { id: 'sheet', label: '악보', needsScore: true },
  { id: 'split', label: '함께', needsScore: true },
  { id: 'roll', label: '롤', needsScore: false },
];

export function PracticeScreen({ onBack }: { onBack: () => void }) {
  const session = useSession();
  const snap = useSnapshot();
  const naming = useQuizSnapshot().settings.naming;
  const [lo, hi] = keyboardRange(snap.song);
  const layout = useMemo(() => keyboardLayout(lo, hi, 1000), [lo, hi]);
  const hasScore = !!snap.notation;
  const showSheet = hasScore && snap.view !== 'roll';
  const showRoll = snap.view !== 'sheet' || !hasScore;
  const [exportNote, setExportNote] = useState<string | null>(null);

  // 최종 손가락 번호를 넣은 MusicXML 저장 (LIB-10, 악보 원본이 있는 곡만)
  const exportScore = () => {
    const out = session.exportMusicXml();
    if (!out) return;
    setExportNote(out.skipped.length ? `손을 바꾼 음 ${out.skipped.length}개는 보표를 옮길 수 없어 번호를 넣지 않았습니다` : null);
    const url = URL.createObjectURL(new Blob([out.xml], { type: 'application/vnd.recordare.musicxml+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = out.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-12 items-center gap-2 border-b border-line px-2 sm:px-4">
        <button className="h-10 rounded-control px-3 text-label font-medium hover:bg-surface-2" onClick={onBack} aria-label="악보함으로 돌아가기">
          ← <span className="hidden sm:inline">악보함</span>
        </button>
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold" data-testid="title">{snap.title ?? ''}</h1>
        <button
          className="h-10 rounded-control px-3 text-label font-medium hover:bg-surface-2 disabled:opacity-40"
          onClick={exportScore}
          disabled={!hasScore || !snap.fingering}
          title={hasScore ? '손가락 번호를 넣은 MusicXML로 저장' : 'MIDI 곡은 아직 악보로 내보낼 수 없습니다'}
          data-testid="export-musicxml"
        >
          내보내기
        </button>
        <div className="flex rounded-control border border-line p-0.5" role="group" aria-label="보기">
          {VIEWS.map((v) => {
            const disabled = v.needsScore && !hasScore;
            return (
              <button
                key={v.id}
                className="h-9 min-w-12 rounded-[6px] px-3 text-label font-semibold text-ink-muted aria-pressed:bg-accent aria-pressed:text-on-accent disabled:opacity-40"
                aria-pressed={snap.view === v.id && !disabled}
                disabled={disabled}
                title={disabled ? 'MIDI 파일의 악보 보기는 아직 지원하지 않습니다' : undefined}
                onClick={() => session.setView(v.id)}
                data-testid={`view-${v.id}`}
              >
                {v.label}
              </button>
            );
          })}
        </div>
      </header>
      {snap.error && <div className="px-4 py-2 text-label text-err" role="alert">✕ {snap.error}</div>}
      {exportNote && <div className="px-4 py-2 text-label text-review" role="status" data-testid="export-note">{exportNote}</div>}
      <StatusLine />
      <PracticeStatus snap={snap} naming={(m) => keyName(m, naming)} />
      <main className="flex min-h-0 flex-1 flex-col">
        {showSheet && (
          <div className={showRoll ? 'h-[45%] min-h-40 border-b border-line' : 'min-h-0 flex-1'}>
            <Suspense fallback={<div className="flex h-full items-center justify-center text-label text-ink-muted">악보 보기 준비 중…</div>}>
              <SheetView snap={snap} />
            </Suspense>
          </div>
        )}
        {showRoll && (
          <div className="relative min-h-0 flex-1">
            <PianoRollCanvas layout={layout} snap={snap} />
          </div>
        )}
      </main>
      <FingeringPanel snap={snap} naming={(m) => keyName(m, naming)} />
      <div className="h-[18vh] max-h-44 min-h-24 border-t border-line bg-surface-2">
        <VirtualKeyboard layout={layout} snap={snap} />
      </div>
      <PracticeBar snap={snap} />
      <TransportBar snap={snap} />
    </div>
  );
}
