import { useEffect, useRef } from 'react';
import type { KeyboardLayout } from '../core/keyboard/layout';
import { useSession } from './session-context';
import type { SessionSnapshot } from '../app/practice-session';
import { isTypingTarget } from './dom';
import { PC_KEYS } from './pc-keys';


export function VirtualKeyboard({ layout, snap }: { layout: KeyboardLayout; snap: SessionSnapshot }) {
  const session = useSession();
  const keyEls = useRef(new Map<number, HTMLDivElement>());
  const snapRef = useRef(snap);
  snapRef.current = snap;
  const total = layout.keys.at(-1)!.x + layout.keys.at(-1)!.width;

  // 재생 중 연주할 건반 강조 + 사용자 입력 눌림 표시 — React 리렌더 없이, 바뀐 건반만 DOM을 고친다
  useEffect(() => {
    let raf = 0;
    const shown = new Map<number, string>();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const s = snapRef.current;
      const active = new Map<number, { hand: string; finger?: number }>();
      if (s.song && (s.status === 'playing' || s.status === 'waiting')) {
        for (const n of s.song.index.sounding(session.displaySeconds())) {
          if (s.hands[n.hand]) active.set(n.midi, { hand: n.hand, finger: s.showFingering ? s.fingering?.fingers[n.id] : undefined });
        }
      }
      const held = session.input.held();
      const waiting = s.mode === 'wait' ? s.practice.waitingFor : null;
      const wrong = s.mode !== 'listen' ? s.practice.lastWrong : null;
      for (const [midi, el] of keyEls.current) {
        const a = active.get(midi);
        const w = waiting?.has(midi) ? '1' : '';
        const x = wrong === midi ? '1' : '';
        const state = `${a?.hand ?? ''}|${a?.finger ?? ''}|${held.has(midi) ? 1 : ''}|${w}|${x}`;
        if (shown.get(midi) === state) continue;
        shown.set(midi, state);
        el.dataset.play = a ? a.hand : '';
        el.dataset.held = held.has(midi) ? '1' : '';
        el.dataset.wait = w;
        el.dataset.wrong = x;
        const badge = el.firstElementChild as HTMLElement | null;
        // 손 구분은 색 + 글자 (L/R), 대기 음은 ●, 틀린 음은 ✕ — 색만으로 전달하지 않는다
        if (badge) badge.textContent = x ? '✕' : w ? '●' : a ? `${a.hand}${a.finger ? ` ${a.finger}` : ''}` : '';
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [session]);

  // 건반 범위가 바뀌거나(곡 열기) 창이 가려지면 가상 건반 입력을 모두 뗀다 (리뷰 MED-4)
  useEffect(() => {
    const releaseVirtual = () => session.input.releaseAll('virtual', performance.now());
    const onVis = () => document.visibilityState === 'hidden' && releaseVirtual();
    window.addEventListener('blur', releaseVirtual);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      releaseVirtual();
      window.removeEventListener('blur', releaseVirtual);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [session, layout]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || isTypingTarget(e.target)) return;
      const m = PC_KEYS[e.code];
      if (m === undefined) return;
      void session.ensureAudio();
      session.input.emit({ type: 'noteon', pitch: m, velocity: 0.75, time: performance.now(), source: 'pc-keyboard' });
    };
    const up = (e: KeyboardEvent) => {
      const m = PC_KEYS[e.code];
      if (m !== undefined) session.input.emit({ type: 'noteoff', pitch: m, velocity: 0, time: performance.now(), source: 'pc-keyboard' });
    };
    const blur = () => session.input.releaseAll('pc-keyboard', performance.now());
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [session]);

  const press = (midi: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* 이미 사라진 포인터 등 — 고정에 실패해도 입력은 처리 */
    }
    void session.ensureAudio();
    session.input.emit({ type: 'noteon', pitch: midi, velocity: 0.75, time: performance.now(), source: 'virtual' });
  };
  const release = (midi: number) => () => {
    session.input.emit({ type: 'noteoff', pitch: midi, velocity: 0, time: performance.now(), source: 'virtual' });
    // 안드로이드: 터치 pointerdown은 사용자 활성화로 인정되지 않을 수 있어 pointerup에서도 오디오 잠금 해제 시도
    void session.ensureAudio();
  };

  const keys = [...layout.keys.filter((k) => !k.black), ...layout.keys.filter((k) => k.black)];
  return (
    <div className="relative h-full w-full touch-none select-none" role="group" aria-label="가상 건반">
      {keys.map((k) => (
        <div
          key={k.midi}
          ref={(el) => {
            if (el) keyEls.current.set(k.midi, el);
            else keyEls.current.delete(k.midi);
          }}
          data-midi={k.midi}
          onPointerDown={press(k.midi)}
          onPointerUp={release(k.midi)}
          onPointerCancel={release(k.midi)}
          onLostPointerCapture={release(k.midi)}
          className={
            k.black
              ? 'absolute top-0 z-10 h-[62%] rounded-b-[4px] bg-key-black data-[held=1]:bg-key-held data-[play=L]:bg-key-lh data-[play=R]:bg-key-rh data-[wait=1]:bg-key-held data-[wrong=1]:bg-err group'
              : 'absolute top-0 h-full rounded-b-[6px] border border-line bg-key-white data-[held=1]:bg-key-held data-[play=L]:bg-key-lh data-[play=R]:bg-key-rh data-[wait=1]:bg-key-held data-[wrong=1]:bg-err group'
          }
          style={{ left: `${(k.x / total) * 100}%`, width: `${(k.width / total) * 100}%` }}
        >
          <span className="pointer-events-none absolute inset-x-0 bottom-1.5 text-center text-caption font-semibold text-on-key-rh group-data-[play=L]:text-on-key-lh group-data-[wait=1]:text-on-key-held group-data-[wrong=1]:text-on-accent" />
          {!k.black && k.midi % 12 === 0 && (
            <span className="pointer-events-none absolute inset-x-0 bottom-6 text-center text-caption text-key-label group-data-[play=L]:opacity-0 group-data-[play=R]:opacity-0 group-data-[held=1]:opacity-0 group-data-[wait=1]:opacity-0 group-data-[wrong=1]:opacity-0">C{k.midi / 12 - 1}</span>
          )}
        </div>
      ))}
    </div>
  );
}
