/**
 * 아이콘 버튼의 이름 말풍선: 꾹 누르면(약 0.45초) 이름을 보여 주고, 그때 손을 떼도 버튼은 눌리지 않는다.
 * 마우스는 올려 두면 보인다. 읽을 수 있게 손을 뗀 뒤 1.2초 동안 남긴다.
 * - 한 번에 하나만 뜬다 (다른 말풍선이 뜨면 이전 것은 닫힘)
 * - 화면 밖으로 넘치면 안쪽으로 옮기고, 화살표는 버튼을 계속 가리킨다
 * - 스크린리더는 버튼의 aria-label로 이름(비활성 이유 포함)을 읽으므로 말풍선은 화면용(aria-hidden)
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING } from './motion/tokens';
import { useMotionReady } from './motion/MotionRoot';

const LONG_PRESS_MS = 450;
const HOVER_MS = 500;
const LINGER_MS = 1200;
/** 꾹 누른 뒤 손을 떼면서 오는 click만 막는다 (그 뒤 키보드·보조기기 클릭은 그대로) */
const SUPPRESS_CLICK_MS = 400;
/** 이만큼 손가락이 움직이면 꾹 누르기가 아니다 (스크롤 등) */
const MOVE_TOLERANCE_PX = 10;
const EDGE_PX = 8;

/** 지금 열린 말풍선 닫기 — 한 번에 하나만 */
let closeCurrent: (() => void) | null = null;

export function Tip({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const ready = useMotionReady();
  const bubble = useRef<HTMLSpanElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const suppressUntil = useRef(0);
  const pressing = useRef(false);
  const start = useRef({ x: 0, y: 0 });

  const close = () => {
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
    setOpen(false);
  };
  const show = () => {
    clearTimeout(hideTimer.current);
    if (closeCurrent && closeCurrent !== close) closeCurrent();
    closeCurrent = close;
    setOpen(true);
  };
  const hideLater = (ms: number) => {
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setOpen(false), ms);
  };

  useEffect(
    () => () => {
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
      if (closeCurrent === close) closeCurrent = null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // 화면 밖으로 넘치면 안쪽으로 (가로 스크롤·잘림 방지). 버튼 중심과 말풍선 원래 폭(offsetWidth — 등장 애니메이션의 크기 변화와 무관)으로만 계산
  useLayoutEffect(() => {
    if (!open || !bubble.current || !wrap.current) return;
    const btn = wrap.current.getBoundingClientRect();
    const w = bubble.current.offsetWidth;
    const vw = document.documentElement.clientWidth;
    const left = btn.left + btn.width / 2 - w / 2;
    let next = 0;
    if (left + w > vw - EDGE_PX) next = vw - EDGE_PX - (left + w);
    if (left + next < EDGE_PX) next = EDGE_PX - left;
    setShift(next);
  }, [open, label]);

  const cancelPress = () => {
    pressing.current = false;
    clearTimeout(showTimer.current);
  };

  return (
    <span
      ref={wrap}
      className={`relative inline-flex [-webkit-touch-callout:none] select-none ${className}`}
      onPointerDownCapture={(e) => {
        if (e.pointerType === 'mouse') return;
        pressing.current = true;
        start.current = { x: e.clientX, y: e.clientY };
        clearTimeout(showTimer.current);
        showTimer.current = setTimeout(() => {
          if (!pressing.current) return;
          pressing.current = false;
          suppressUntil.current = Infinity; // 손을 뗄 때까지 click을 막는다
          show();
        }, LONG_PRESS_MS);
      }}
      onPointerMoveCapture={(e) => {
        if (pressing.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_TOLERANCE_PX) cancelPress();
      }}
      onPointerUpCapture={() => {
        cancelPress();
        if (suppressUntil.current === Infinity) {
          suppressUntil.current = performance.now() + SUPPRESS_CLICK_MS;
          hideLater(LINGER_MS);
        }
      }}
      onPointerCancelCapture={() => {
        cancelPress();
        suppressUntil.current = 0; // 취소되면 다음 클릭(키보드 등)은 막지 않는다
        if (open) hideLater(LINGER_MS);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(showTimer.current);
        showTimer.current = setTimeout(show, HOVER_MS);
      }}
      onPointerLeave={(e) => e.pointerType === 'mouse' && hideLater(0)}
      // 꾹 눌러 이름을 본 직후의 click만 막는다
      onClickCapture={(e) => {
        if (performance.now() > suppressUntil.current) return;
        suppressUntil.current = 0;
        e.preventDefault();
        e.stopPropagation();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
      {open && (
        <m.span
          ref={bubble}
          aria-hidden="true"
          className="pointer-events-none absolute top-full left-1/2 z-40 mt-2 w-max max-w-[calc(100vw-16px)] -translate-x-1/2 rounded-[10px] bg-ink px-3 py-1.5 text-center text-label font-semibold text-bg shadow-card"
          style={{ marginLeft: shift }}
          initial={ready ? { opacity: 0, y: -4, scale: 0.96 } : false}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={SPRING.snappy}
          data-testid="tip"
        >
          {/* 화살표는 말풍선을 옮긴 만큼 반대로 — 늘 버튼을 가리킴 */}
          <span className="absolute -top-1 h-2 w-2 -translate-x-1/2 rotate-45 bg-ink" style={{ left: `calc(50% - ${shift}px)` }} aria-hidden="true" />
          {label}
        </m.span>
      )}
    </span>
  );
}
