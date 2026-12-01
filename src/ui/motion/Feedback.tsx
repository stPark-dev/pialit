/**
 * 학습 결과·통계 모션 (DESIGN.md §5.4.2): 숫자 보간, 진행 막대, 체크 드로잉, 순차 노출.
 * 동작 줄이기면 최종 값을 바로 보여 준다. 스크린리더에는 최종 값만 전달한다(움직이는 숫자는 aria-hidden).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from 'motion/react';
import { cubicBezier, tween } from './tween';
import { DURATION, EASE, SPRING, bezier, cssDuration } from './tokens';
import { useMotionReady, useReducedMotionPref } from './MotionRoot';

/** from → value로 숫자를 보간해 보여 준다. from이 없으면 처음엔 그대로, 이후 값이 바뀔 때만 이전 값에서 보간 */
export function AnimatedNumber({ value, from, format = (n) => String(Math.round(n)), className }: { value: number; from?: number; format?: (n: number) => string; className?: string }) {
  const reduced = useReducedMotionPref();
  const [shown, setShown] = useState(reduced ? value : (from ?? value));
  // 지금 화면에 보이는 값 — 보간 중 값이 바뀌면 여기서 이어간다 (리뷰 M2: StrictMode 재실행에도 안전)
  const shownRef = useRef(shown);
  useEffect(() => {
    if (reduced || shownRef.current === value) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    return tween(shownRef.current, value, DURATION.achievement, cubicBezier(EASE.enter), (v) => {
      shownRef.current = v;
      setShown(v);
    });
  }, [value, reduced]);
  return (
    <span className={className}>
      <span aria-hidden="true" className="tabular">{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}

/** 진행 막대: 실제 값만큼 transform(scaleX)으로 늘어난다 */
export function ProgressBar({ value, from, label, className = '', tone = 'accent' }: { value: number; from?: number; label: string; className?: string; tone?: 'accent' | 'ok' }) {
  const reduced = useReducedMotionPref();
  const ready = useMotionReady();
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const v = clamp(value);
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-surface-2 ${className}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
      <m.div
        className={`h-full origin-left rounded-full ${tone === 'ok' ? 'bg-ok' : 'bg-accent'}`}
        initial={from === undefined || reduced || !ready ? false : { scaleX: clamp(from) }}
        animate={{ scaleX: v }}
        transition={SPRING.gentle}
      />
    </div>
  );
}

/** 체크 아이콘 드로잉 (학습 완료) */
export function CheckDraw({ size = 56, className = '' }: { size?: number; className?: string }) {
  // 동작 줄이기·기능 조각 전에는 완성된 체크를 바로 (pathLength는 MotionConfig가 끄지 않음, 리뷰 M6)
  const still = useReducedMotionPref() || !useMotionReady();
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" className={className} aria-hidden="true">
      <m.circle cx="28" cy="28" r="26" fill="currentColor" initial={still ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING.gentle} style={{ transformOrigin: '28px 28px' }} />
      <m.path
        d="M17 29l7.5 7.5L39.5 21"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={still ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: cssDuration('slow'), ease: bezier('enter'), delay: 0.12 }}
      />
    </svg>
  );
}

/** 자식들을 차례로 드러낸다 (결과 순차 노출) */
export function Reveal({ children, index = 0, className }: { children: ReactNode; index?: number; className?: string }) {
  const still = useReducedMotionPref() || !useMotionReady();
  return (
    <m.div className={className} initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING.gentle, delay: index * 0.07 }}>
      {children}
    </m.div>
  );
}
