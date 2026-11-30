import { useEffect, useRef, useState } from 'react';
import { OsmdScoreView, type FingerMark, type ScoreColors } from '../adapters/render-osmd/osmd-score-view';
import { useSession } from './session-context';
import { onThemeChange, readPalette } from './theme';
import type { SessionSnapshot } from '../app/practice-session';

/** 악보는 테마와 무관하게 밝은 종이 위에 그린다 (DESIGN.md §5.1) */
const colors = (): ScoreColors => {
  const p = readPalette();
  return { ink: p.scoreInk, accent: p.scoreAccent, review: p.scoreReview, current: p.scoreAccent };
};

export function SheetView({ snap }: { snap: SessionSnapshot }) {
  const session = useSession();
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<OsmdScoreView | null>(null);
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const notation = snap.notation;

  // 악보 로드 / 해제
  useEffect(() => {
    if (!notation || !hostRef.current) return;
    let alive = true;
    setState('loading');
    const view = new OsmdScoreView(hostRef.current, colors());
    view.onSelect = (id) => session.select(id);
    viewRef.current = view;
    view
      .load(notation.xml, notation.score)
      .then(() => {
        if (!alive) return;
        setState('ready');
        if (import.meta.env.DEV) (window as unknown as { __sheet: OsmdScoreView }).__sheet = view;
      })
      .catch(() => alive && setState('error'));
    const offTheme = onThemeChange(() => view.setColors(colors(), notation.score));
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastWidth = 0;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e!.contentRect.width);
      if (!lastWidth) lastWidth = w;
      if (w === lastWidth) return;
      lastWidth = w;
      clearTimeout(timer);
      timer = setTimeout(() => view.render(notation.score), 200);
    });
    ro.observe(hostRef.current);
    return () => {
      alive = false;
      clearTimeout(timer);
      ro.disconnect();
      offTheme();
      view.dispose();
      viewRef.current = null;
    };
  }, [notation, session]);

  // 손가락 번호 오버레이 (원본·자동 추천·검토 필요)
  useEffect(() => {
    const view = viewRef.current;
    if (!view || state !== 'ready') return;
    const f = snap.fingering;
    if (!snap.showFingering || !f) return view.setFingerMarks(new Map());
    const review = new Set([...f.needsReview, ...f.infeasible]);
    const fromScore = new Set(f.fromScore);
    // 다시 계산이 끝나기 전에도 방금 고정한 번호를 보여 준다 (리뷰 M7)
    const locked = snap.edits?.fingering ?? {};
    const fromUser = new Set(Object.keys(locked));
    const marks = new Map<string, FingerMark>();
    for (const [id, finger] of Object.entries({ ...f.fingers, ...locked })) {
      const kind = fromUser.has(id) ? 'user' : fromScore.has(id) ? 'score' : 'auto';
      marks.set(id, { finger, kind, review: kind !== 'user' && review.has(id) });
    }
    view.setFingerMarks(marks);
  }, [snap.fingering, snap.edits, snap.showFingering, state]);

  useEffect(() => {
    if (state === 'ready') viewRef.current?.setSelected(snap.selectedId);
  }, [snap.selectedId, state]);

  // 커서·현재 음표 강조
  useEffect(() => {
    if (state !== 'ready') return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const view = viewRef.current;
      const s = snapRef.current;
      if (!view || !s.song) return;
      view.setCursorBeat(session.displayBeats());
      const ids = s.status === 'playing' || s.status === 'waiting' ? s.song.index.sounding(session.displaySeconds()).filter((n) => s.hands[n.hand]).flatMap((n) => n.memberIds ?? [n.id]) : [];
      view.highlight(ids);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state, session]);

  return (
    <div className="relative h-full overflow-auto bg-score-paper" data-testid="sheet">
      <div ref={hostRef} className="min-h-full px-2" />
      {state !== 'ready' && (
        <div className="absolute inset-0 flex items-center justify-center text-label text-score-ink">
          {state === 'loading' ? '악보 그리는 중…' : '악보를 그리지 못했습니다'}
        </div>
      )}
    </div>
  );
}
