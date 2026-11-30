import { useEffect, useRef } from 'react';
import { useSession } from './session-context';
import type { SessionSnapshot } from '../app/practice-session';
import { isButtonTarget, isTypingTarget } from './dom';

const SPEEDS = [0.25, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5];

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const btn = 'inline-flex h-12 min-w-12 items-center justify-center rounded-control px-3 text-body font-medium text-ink hover:bg-surface-2 disabled:opacity-40';
const chip = 'inline-flex h-12 min-w-12 items-center justify-center rounded-control border border-line px-3 text-label font-semibold aria-pressed:border-transparent';

export function TransportBar({ snap }: { snap: SessionSnapshot }) {
  const session = useSession();
  const seekRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const dragging = useRef(false);
  const song = snap.song;

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!song) return;
      const text = `${fmt(session.displaySeconds())} / ${fmt(song.tempoMap.secondsAt(song.durationBeats))}`;
      // 사용자가 끄는 중일 때만 갱신을 멈춘다 (포커스 여부와 무관, 리뷰 MED-3)
      if (seekRef.current && !dragging.current) {
        seekRef.current.value = String(session.displayBeats());
        seekRef.current.setAttribute('aria-valuetext', text);
      }
      if (timeRef.current && timeRef.current.textContent !== text) timeRef.current.textContent = text;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session, song]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isButtonTarget(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        void session.togglePlay();
      } else if (e.key === 'F' || (e.key === 'f' && e.shiftKey)) {
        session.toggleFingering();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [session]);

  const playing = snap.status === 'playing' || snap.status === 'waiting';
  return (
    <div className="flex h-14 items-center gap-1 border-t border-line bg-surface-2 px-2 sm:gap-2 sm:px-4">
      <button className={btn} disabled={!song} onClick={() => void session.togglePlay()} aria-label={playing ? '일시정지' : '재생'} data-testid="play">
        {playing ? '❚❚' : '▶'}
      </button>
      <button className={btn} disabled={!song} onClick={() => session.stop()} aria-label="처음으로">■</button>
      <input
        ref={seekRef}
        type="range"
        min={0}
        max={song?.durationBeats ?? 1}
        step={0.25}
        disabled={!song}
        defaultValue={0}
        onChange={(e) => session.seekBeat(Number(e.target.value))}
        onPointerDown={() => (dragging.current = true)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onLostPointerCapture={() => (dragging.current = false)}
        className="mx-1 h-12 min-w-0 flex-1 accent-[var(--accent)]"
        aria-label="재생 위치"
      />
      <span ref={timeRef} className="tabular hidden w-24 text-right text-label text-ink-muted sm:inline">0:00 / 0:00</span>
      <label className="flex items-center gap-1 text-label text-ink-muted">
        <span className="hidden md:inline">속도</span>
        <select
          className="h-12 rounded-control border border-line bg-surface px-2 text-label text-ink"
          value={snap.tempoScale}
          onChange={(e) => session.setTempoScale(Number(e.target.value))}
          aria-label="재생 속도"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>{Math.round(s * 100)}%</option>
          ))}
        </select>
      </label>
      <div className="flex gap-1" role="group" aria-label={snap.mode === 'listen' ? '소리 낼 손' : '내가 칠 손 (나머지 손은 반주)'}>
        {(['L', 'R'] as const).map((h) => (
          <button
            key={h}
            className={`${chip} ${h === 'L' ? 'aria-pressed:bg-hand-lh aria-pressed:text-on-hand-lh' : 'aria-pressed:bg-hand-rh aria-pressed:text-on-hand-rh'}`}
            aria-pressed={snap.hands[h]}
            onClick={() => session.setHands({ ...snap.hands, [h]: !snap.hands[h] })}
          >
            {snap.mode === 'listen' ? '' : '내가 '}{h === 'L' ? '왼손' : '오른손'}
          </button>
        ))}
      </div>
      <button className={`${chip} aria-pressed:bg-accent aria-pressed:text-on-accent`} aria-pressed={snap.showFingering} onClick={() => session.toggleFingering()} aria-label="손가락 번호 표시">
        <span className="hidden md:inline">손가락&nbsp;</span>번호
      </button>
    </div>
  );
}
