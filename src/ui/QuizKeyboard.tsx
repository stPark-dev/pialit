import { useEffect, useMemo, useRef } from 'react';
import { keyboardLayout } from '../core/keyboard/layout';
import { useSession } from './session-context';
import { naturalNotes, noteName, type NamingSystem } from '../core/quiz/staff';
import { PC_KEYS } from './pc-keys';
import { isTypingTarget } from './dom';

export type KeyTone = 'target' | 'correct' | 'wrong';

/** 퀴즈용 건반: 누르면 소리 + onPress. 정답/오답/문제 건반 강조 (색 + 기호) */
const SHARP = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
const SHARP_LETTER = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MARK_LABEL: Record<KeyTone, string> = { target: '문제 건반', correct: '정답', wrong: '고른 답' };

/** 스크린리더용 건반 이름 (예: "솔4 건반") */
export function keyName(midi: number, naming: NamingSystem): string {
  const nat = naturalNotes(midi, midi)[0];
  const octave = Math.floor(midi / 12) - 1;
  if (nat) return `${noteName(nat.step, naming)}${octave}`;
  return `${naming === 'solfege' ? SHARP[midi % 12] : SHARP_LETTER[midi % 12]}${octave}`;
}

export function QuizKeyboard({ lo, hi, onPress, onRelease, marks = {}, disabled = false, naming = 'solfege' }: {
  lo: number;
  hi: number;
  onPress?: (midi: number) => void;
  onRelease?: (midi: number) => void;
  marks?: Readonly<Record<number, KeyTone>>;
  disabled?: boolean;
  naming?: NamingSystem;
}) {
  const session = useSession();
  const layout = useMemo(() => keyboardLayout(lo, hi, 1000), [lo, hi]);
  const total = layout.keys.at(-1)!.x + layout.keys.at(-1)!.width;
  const keys = [...layout.keys.filter((k) => !k.black), ...layout.keys.filter((k) => k.black)];
  const cb = useRef({ onPress, onRelease, disabled, lo, hi });
  cb.current = { onPress, onRelease, disabled, lo, hi };

  // PC 키보드(A~K = 가운데 도~한 옥타브 위, 물리 키 위치 기준)로도 누를 수 있게
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const m = PC_KEYS[e.code];
      const c = cb.current;
      if (m === undefined || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || isTypingTarget(e.target) || c.disabled || m < c.lo || m > c.hi) return;
      void session.ensureAudio();
      session.audio.noteOn(`quiz:pc:${m}`, m, 0.7);
      c.onPress?.(m);
    };
    const up = (e: KeyboardEvent) => {
      const m = PC_KEYS[e.code];
      if (m === undefined) return;
      session.audio.noteOff(`quiz:pc:${m}`);
      cb.current.onRelease?.(m);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [session]);
  const symbol: Record<KeyTone, string> = { target: '●', correct: '✓', wrong: '✕' };
  const tone: Record<KeyTone, string> = { target: 'bg-key-held text-on-key-held', correct: 'bg-ok text-on-accent', wrong: 'bg-err text-on-accent' };
  return (
    <div className="relative h-40 w-full touch-none select-none" role="group" aria-label="건반">
      {keys.map((k) => {
        const m = marks[k.midi];
        return (
          <button
            key={k.midi}
            type="button"
            disabled={disabled && !m}
            data-midi={k.midi}
            aria-label={`${keyName(k.midi, naming)} 건반${m ? `, ${MARK_LABEL[m]}` : ''}`}
            data-mark={m ?? ''}
            onPointerDown={(e) => {
              if (disabled) return;
              e.preventDefault();
              void session.ensureAudio();
              session.audio.noteOn(`quiz:${k.midi}`, k.midi, 0.7);
              onPress?.(k.midi);
            }}
            onClick={(e) => {
              // 키보드(Enter/Space)·스크린리더 활성화: 포인터 입력(detail > 0)은 pointerdown에서 이미 처리
              if (disabled || e.detail !== 0) return;
              void session.ensureAudio();
              session.audio.noteOn(`quiz:${k.midi}`, k.midi, 0.7);
              onPress?.(k.midi);
              setTimeout(() => {
                session.audio.noteOff(`quiz:${k.midi}`);
                onRelease?.(k.midi);
              }, 400);
            }}
            onPointerUp={() => {
              session.audio.noteOff(`quiz:${k.midi}`);
              onRelease?.(k.midi);
            }}
            onPointerCancel={() => {
              session.audio.noteOff(`quiz:${k.midi}`);
              onRelease?.(k.midi);
            }}
            onPointerLeave={() => {
              session.audio.noteOff(`quiz:${k.midi}`);
              onRelease?.(k.midi);
            }}
            // 배경 클래스는 하나만: 같은 속성 클래스가 둘이면 CSS 정의 순서로 결정돼 강조가 사라질 수 있다
            className={`absolute top-0 flex items-end justify-center pb-2 text-label font-semibold ${
              k.black ? 'z-10 h-[62%] rounded-b-[4px]' : 'h-full rounded-b-[6px] border border-line'
            } ${m ? tone[m] : k.black ? 'bg-key-black' : 'bg-key-white'}`}
            style={{ left: `${(k.x / total) * 100}%`, width: `${(k.width / total) * 100}%` }}
          >
            {m ? symbol[m] : ''}
          </button>
        );
      })}
    </div>
  );
}
