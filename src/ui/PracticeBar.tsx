import { useEffect, useRef } from 'react';
import { useSession } from './session-context';
import type { SessionSnapshot } from '../app/practice-session';
import type { PracticeMode } from '../app/practice-coach';
import { measureAt } from '../core/model/measures';
import { isTypingTarget } from './dom';

const MODES: { id: PracticeMode; label: string; hint: string }[] = [
  { id: 'listen', label: '감상', hint: '곡을 자동으로 재생합니다' },
  { id: 'follow', label: '따라 치기', hint: '정해진 속도로 진행하며 내가 친 음을 평가합니다' },
  { id: 'wait', label: '대기', hint: '맞는 음을 칠 때까지 기다립니다' },
];
const chip = 'inline-flex h-11 min-w-11 items-center justify-center rounded-control border border-line px-3 text-label font-semibold aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:text-on-accent disabled:opacity-40';

/** 연습 도구: 모드, 메트로놈, 구간 반복(A·B, 마디 단위), 마디 이동 */
export function PracticeBar({ snap }: { snap: SessionSnapshot }) {
  const session = useSession();
  const measureRef = useRef<HTMLSpanElement>(null);
  const song = snap.song;

  // 현재 마디 번호: 리렌더 없이 rAF로 갱신
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!song || !measureRef.current) return;
      const text = `${measureAt(song.measures, session.displayBeats()) + 1} / ${song.measures.length}마디`;
      if (measureRef.current.textContent !== text) measureRef.current.textContent = text;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session, song]);

  // 단축키 (DESIGN.md §4.1): ←/→ 마디, [ ] 구간 A·B, M 메트로놈
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      // 탐색 슬라이더에 포커스가 있으면 화살표는 슬라이더 조작에 양보
      const onRange = e.target instanceof HTMLInputElement && e.target.type === 'range';
      if (onRange && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return;
      if (e.key === 'ArrowRight') session.seekMeasure(1);
      else if (e.key === 'ArrowLeft') session.seekMeasure(-1);
      else if (e.key === '[') session.setLoopA();
      else if (e.key === ']') session.setLoopB();
      else if (e.code === 'KeyM' && !e.shiftKey) session.setMetronome(!session.getSnapshot().metronome);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  const loopLabel = (b: number) => (song ? measureAt(song.measures, b) + 1 : 0);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface px-2 py-1.5 sm:px-4" data-testid="practice-bar">
      <div className="flex rounded-control border border-line p-0.5" role="group" aria-label="연습 모드">
        {MODES.map((m) => (
          <button
            key={m.id}
            className="h-10 rounded-[6px] px-3 text-label font-semibold text-ink-muted aria-pressed:bg-accent aria-pressed:text-on-accent"
            aria-pressed={snap.mode === m.id}
            title={m.hint}
            onClick={() => session.setMode(m.id)}
            data-testid={`mode-${m.id}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <button className={chip} disabled={!song} onClick={() => session.seekMeasure(-1)} aria-label="이전 마디" aria-keyshortcuts="ArrowLeft">◀</button>
      <span ref={measureRef} className="tabular min-w-20 text-center text-label text-ink-muted" data-testid="measure">—</span>
      <button className={chip} disabled={!song} onClick={() => session.seekMeasure(1)} aria-label="다음 마디" aria-keyshortcuts="ArrowRight">▶</button>
      <div className="flex items-center gap-1" role="group" aria-label="구간 반복">
        <button className={chip} disabled={!song} onClick={() => session.setLoopA()} aria-keyshortcuts="[" title="지금 마디를 구간 시작으로">A</button>
        <button className={chip} disabled={!song} onClick={() => session.setLoopB()} aria-keyshortcuts="]" title="지금 마디를 구간 끝으로">B</button>
        {snap.loop ? (
          <button className={chip} onClick={() => session.clearLoop()} data-testid="loop-clear">
            🔁 {loopLabel(snap.loop.startBeat)}–{loopLabel(snap.loop.endBeat - 1e-6)}마디 해제
          </button>
        ) : (
          <span className="text-caption text-ink-muted">구간 없음</span>
        )}
      </div>
      {snap.mode !== 'listen' && (
        <button className={chip} aria-pressed={snap.accompaniment} onClick={() => session.setAccompaniment(!snap.accompaniment)} title="다른 손을 앱이 연주" data-testid="accompaniment">
          반주
        </button>
      )}
      <button className={chip} aria-pressed={snap.metronome} onClick={() => session.setMetronome(!snap.metronome)} aria-keyshortcuts="M" data-testid="metronome">
        메트로놈
      </button>
    </div>
  );
}

/** 연습 결과 줄: 따라 치기 평가 / 대기 모드 안내 */
export function PracticeStatus({ snap, naming }: { snap: SessionSnapshot; naming: (midi: number) => string }) {
  if (snap.mode === 'listen' || !snap.song) return null;
  const p = snap.practice;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1.5 text-label" data-testid="practice-status">
      {snap.mode === 'follow' && p.stats && (
        <span className="tabular">
          ✓ 맞힘 {p.stats.hits} · ✕ 틀림 {p.stats.wrong} · 놓침 {p.stats.missed}
          {p.stats.hits > 0 && ` · 타이밍 평균 ±${p.stats.meanAbsErrorMs}ms`}
          {p.stats.expected > 0 && ` · 완료 ${Math.round(p.stats.completion * 100)}%`}
        </span>
      )}
      {/* 스크린리더는 대기 안내·틀림만 읽는다 (맞힐 때마다 읽으면 소음) */}
      <span aria-live="polite" className="flex gap-x-4">
        {snap.mode === 'wait' && p.waitingFor.size > 0 && <span>칠 음: {[...p.waitingFor].sort((a, b) => a - b).map(naming).join(' · ')}</span>}
        {snap.mode === 'wait' && p.waitingFor.size === 0 && <span className="text-ok">✓ {snap.loop ? '구간 끝 — 처음으로 돌아갑니다' : '곡 끝'}</span>}
        {p.lastWrong !== null && <span className="text-err">✕ 누른 음: {naming(p.lastWrong)}</span>}
      </span>
      <span className="text-ink-muted">MIDI 신호에는 손가락 정보가 없어 운지는 채점하지 않습니다</span>
    </div>
  );
}
