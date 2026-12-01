import { lazy, Suspense, useEffect, useMemo, useState, type ReactElement } from 'react';
import { keyboardLayout } from '../core/keyboard/layout';
import { useSession, useSnapshot } from './session-context';
import { keyboardRange } from './keyboard-range';
import { PianoRollCanvas } from './PianoRollCanvas';
import { VirtualKeyboard } from './VirtualKeyboard';
import { TransportBar } from './TransportBar';
import { IconBack, IconExport, IconRoll, IconSheet, IconSplit } from './icons';
import { Tip } from './Tip';
import { Segmented } from './motion/Segmented';
import { BottomSheet } from './motion/BottomSheet';
import { SHORT_LANDSCAPE, useMediaQuery } from './use-media-query';
import { StatusLine } from './StatusLine';
import { PracticeBar, PracticeStatus } from './PracticeBar';
import { FingeringPanel } from './FingeringPanel';
import { keyName } from './QuizKeyboard';
import { useQuizSnapshot } from './quiz-context';
import type { PracticeView } from '../app/practice-session';

// OSMD는 크기가 커서 악보 보기를 처음 열 때만 불러온다
const SheetView = lazy(() => import('./SheetView').then((m) => ({ default: m.SheetView })));

const VIEWS: { id: PracticeView; label: string; needsScore: boolean; Icon: (p: { size?: number }) => ReactElement }[] = [
  { id: 'sheet', label: '악보', needsScore: true, Icon: IconSheet },
  { id: 'split', label: '함께 보기', needsScore: true, Icon: IconSplit },
  { id: 'roll', label: '롤', needsScore: false, Icon: IconRoll },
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
  const [optionsOpen, setOptionsOpen] = useState(false);
  const short = useMediaQuery(SHORT_LANDSCAPE);
  // 시트를 연 채 세로로 돌리면 닫힌 것으로 (다시 가로로 돌려도 저절로 열리지 않게)
  useEffect(() => {
    if (!short) setOptionsOpen(false);
  }, [short]);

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

  // 아이콘 버튼 — 이름은 꾹 누르면 말풍선, 스크린리더는 aria-label
  const exportLabel = hasScore ? '내보내기 (손가락 번호를 넣은 MusicXML)' : '내보내기 — MIDI 곡은 아직 악보로 내보낼 수 없습니다';
  const exportButton = (
    <Tip label={exportLabel}>
      <button
        className="btn btn-plain h-11 w-11 min-w-11 p-0 text-ink aria-disabled:cursor-default aria-disabled:opacity-40"
        onClick={() => hasScore && snap.fingering && exportScore()}
        // disabled 대신 aria-disabled — 꾹 누르면 이유 말풍선이 뜨게 (disabled 버튼은 터치 이벤트를 받지 않음)
        aria-disabled={!hasScore || !snap.fingering || undefined}
        aria-label={hasScore ? '내보내기' : '내보내기, MIDI 곡은 아직 악보로 내보낼 수 없습니다'}
        data-testid="export-musicxml"
      >
        <IconExport size={22} />
      </button>
    </Tip>
  );
  const viewSwitch = (
    <Segmented
      ariaLabel="보기"
      iconOnly
      value={snap.view}
      onChange={(v) => session.setView(v)}
      options={VIEWS.map((v) => {
        const disabled = v.needsScore && !hasScore;
        return { id: v.id, label: v.label, icon: <v.Icon size={22} />, disabled, title: disabled ? 'MIDI 파일은 아직 악보로 볼 수 없습니다' : undefined, testId: `view-${v.id}` };
      })}
    />
  );

  // 가로로 눕힌 휴대폰: 머리글 대신 떠 있는 버튼 두 개 (몰입 화면). 함께 보기에서는 악보 첫 줄을 가리지 않게 롤 위에
  const immersiveButtons = short && (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between p-1.5">
      <button type="button" className="btn pointer-events-auto h-11 w-11 min-w-11 rounded-full bg-surface/90 p-0 text-ink shadow-card" onClick={onBack} aria-label="악보함으로 돌아가기" data-testid="immersive-back">
        <IconBack size={22} />
      </button>
      <button type="button" className="btn pointer-events-auto h-11 rounded-full bg-surface/90 px-4 text-label text-ink shadow-card" onClick={() => setOptionsOpen(true)} aria-haspopup="dialog" aria-expanded={optionsOpen && short} data-testid="immersive-options">
        연습 설정
      </button>
    </div>
  );

  return (
    <div className="flex h-full flex-col bg-bg">
      <header className="flex h-14 items-center gap-1.5 bg-surface px-2 short:hidden sm:px-4">
        <button className="btn btn-plain btn-sm px-2 text-ink" onClick={onBack} aria-label="악보함으로 돌아가기">
          <IconBack size={22} /> <span className="hidden sm:inline">악보함</span>
        </button>
        <h1 className="min-w-0 flex-1 truncate text-title font-bold" data-testid="title">{snap.title ?? ''}</h1>
        {exportButton}
        {viewSwitch}
      </header>
      {snap.error && <div className="px-4 py-2 text-label text-err" role="alert">✕ {snap.error}</div>}
      {exportNote && <div className="px-4 py-2 text-label text-review" role="status" data-testid="export-note">{exportNote}</div>}
      <div className="short:hidden">
        <StatusLine />
        <PracticeStatus snap={snap} naming={(m) => keyName(m, naming)} />
      </div>
      {/* overflow-hidden: 악보·롤 영역이 좁아져도 아래 운지 패널 위로 넘쳐 그려지지 않게 */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {!showRoll && immersiveButtons}
        {showSheet && (
          <div className={showRoll ? 'h-[45%] min-h-40 border-b border-line short:h-1/2 short:min-h-0' : 'min-h-0 flex-1 short:pt-14'}>
            <Suspense fallback={<div className="flex h-full items-center justify-center text-label text-ink-muted">악보 보기 준비 중…</div>}>
              <SheetView snap={snap} />
            </Suspense>
          </div>
        )}
        {showRoll && (
          <div className="relative min-h-0 flex-1">
            {immersiveButtons}
            <PianoRollCanvas layout={layout} snap={snap} />
          </div>
        )}
      </main>
      <FingeringPanel snap={snap} naming={(m) => keyName(m, naming)} />
      <div className="h-[18vh] max-h-44 min-h-24 bg-surface-2 short:h-[22vh] short:min-h-16">
        <VirtualKeyboard layout={layout} snap={snap} />
      </div>
      {/* 가로 몰입 화면에서는 숨기지만 단축키(←/→, [ ], M)가 계속 동작하게 마운트는 유지 */}
      {/* 세로 폰에서 음을 골라 운지를 고치는 동안에는 연습 바를 숨겨 악보가 보일 자리를 남긴다 (단축키는 계속 동작) */}
      <PracticeBar snap={snap} className={snap.selectedId ? 'short:hidden max-sm:hidden' : 'short:hidden'} />
      <TransportBar snap={snap} />
      <BottomSheet open={optionsOpen && short} onClose={() => setOptionsOpen(false)} title="연습 설정" description={snap.title ?? undefined} testId="practice-options">
        <div className="flex flex-col gap-3 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {viewSwitch}
            {exportButton}
          </div>
          <PracticeBar snap={snap} keys={false} className="!px-0" />
          <div className="-mx-4">
            <StatusLine />
            <PracticeStatus snap={snap} naming={(m) => keyName(m, naming)} />
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
