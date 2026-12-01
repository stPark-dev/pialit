/**
 * 바텀시트 (DESIGN.md §5.4.2, §8): smooth spring으로 올라오고, 손잡이를 끌어내리면 닫힌다(드래그 위치와 dim 동기화).
 * 닫기: 손잡이 드래그·dim 누르기·Esc·안드로이드 뒤로 가기(오버레이 스택)·닫기 버튼. 열리면 포커스를 시트 안에 가두고, 닫히면 원래 자리로 돌려준다.
 * 내용 스크롤과 충돌하지 않게 드래그는 손잡이(머리) 영역에서만 시작한다.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useDragControls, useIsPresent, useMotionValue, useTransform } from 'motion/react';
import { SPRING } from './tokens';
import { useMotionReady } from './MotionRoot';
import { pushOverlay, sheetShouldDismiss } from './logic';
import { IconClose } from '../icons';

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly testId?: string;
  /** 닫힌 뒤 포커스를 둘 곳 (연 버튼이 사라지는 경우, 예: 삭제). 없으면 연 버튼으로 */
  readonly returnFocus?: () => HTMLElement | null;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function BottomSheet(props: Props) {
  return createPortal(<AnimatePresence>{props.open && <SheetBody key="sheet" {...props} />}</AnimatePresence>, document.body);
}

function SheetBody({ onClose, title, description, children, testId, returnFocus }: Props) {
  const titleId = useId();
  const descId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const controls = useDragControls();
  const ready = useMotionReady();
  // 닫히는 중(exit 애니메이션)인 시트는 조작·단축키·뒤로 가기 대상에서 즉시 빠진다 (리뷰 H2)
  const present = useIsPresent();
  const [startY] = useState(() => (typeof window === 'undefined' ? 800 : window.innerHeight));
  const y = useMotionValue(ready ? startY : 0);
  const height = useRef(400);
  const dim = useTransform(y, (v) => Math.max(0, Math.min(1, 1 - v / Math.max(1, height.current))));
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const returnRef = useRef(returnFocus);
  returnRef.current = returnFocus;
  const popRef = useRef<() => void>(() => {});

  // 오버레이 스택 등록(뒤로 가기), 배경 비활성화(inert), 포커스 이동·복귀
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const root = document.getElementById('root');
    popRef.current = pushOverlay(() => closeRef.current());
    if (root) root.inert = true; // 스크린리더 가상 커서·Tab이 배경으로 나가지 않게 (시트는 body 직속 포털)
    height.current = sheetRef.current?.offsetHeight ?? height.current;
    const first = sheetRef.current?.querySelector<HTMLElement>('[data-autofocus]') ?? sheetRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? sheetRef.current)?.focus({ preventScroll: true });
    return () => {
      popRef.current();
      if (root) root.inert = false;
      const target = returnRef.current?.() ?? (before && document.contains(before) && before !== document.body ? before : null);
      target?.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (present) return;
    popRef.current();
    const root = document.getElementById('root');
    if (root) root.inert = false;
  }, [present]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !sheetRef.current) return;
    // Tab으로 갈 수 있는 것만: 라디오 그룹은 선택된 항목 하나만 Tab 대상
    const items = [...sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked && sheetRef.current!.querySelector(`input[type=radio][name="${el.name}"]:checked`)),
    );
    if (items.length === 0) return e.preventDefault();
    const [first, last] = [items[0]!, items.at(-1)!];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onKeyDown={present ? onKeyDown : undefined} inert={!present} style={present ? undefined : { pointerEvents: 'none' }}>
      <m.div
        className="absolute inset-0 bg-black/40"
        style={{ opacity: dim }}
        onClick={onClose}
        aria-hidden="true"
        data-testid={testId ? `${testId}-dim` : undefined}
      />
      <m.div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className="relative w-full max-w-lg rounded-t-[24px] bg-surface pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-8px_32px_rgb(0_0_0/0.12)] outline-none"
        style={{ y }}
        initial={ready ? { y: startY } : false}
        animate={{ y: 0 }}
        exit={ready ? { y: startY, transition: { ...SPRING.smooth, stiffness: 400 } } : undefined}
        transition={SPRING.smooth}
        drag="y"
        dragListener={false}
        dragControls={controls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.9 }}
        onDragEnd={(_, info) => {
          // 닫지 않으면 드래그 제약(top·bottom 0)이 제자리로 되돌린다
          if (sheetShouldDismiss({ offsetY: info.offset.y, velocityY: info.velocity.y, height: height.current })) onClose();
        }}
        data-testid={testId}
      >
        <div className="cursor-grab touch-none px-5 pt-2.5 pb-1 active:cursor-grabbing" onPointerDown={(e) => controls.start(e)} data-testid={testId ? `${testId}-handle` : undefined}>
          <div className="mx-auto h-1.5 w-10 rounded-full bg-line" aria-hidden="true" />
          <div className="mt-3 flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="text-title font-bold">{title}</h2>
              {description && <p id={descId} className="mt-1 text-label text-ink-muted">{description}</p>}
            </div>
            <button type="button" className="btn btn-plain -mr-2 h-11 w-11 min-w-11 rounded-full p-0" onClick={onClose} aria-label="닫기">
              <IconClose size={20} />
            </button>
          </div>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 pt-3">{children}</div>
      </m.div>
    </div>
  );
}

/** 확인 시트: 되돌릴 수 없는 작업 앞에서 (window.confirm 대신) */
export function ConfirmSheet({
  open, onClose, onConfirm, title, description, confirmLabel, destructive, testId, returnFocus,
}: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; description?: string; confirmLabel: string; destructive?: boolean; testId?: string;
  returnFocus?: () => HTMLElement | null;
}) {
  // 한 번 열릴 때 확인은 한 번만 (빠른 연타·닫히는 중 입력 방지, 리뷰 H2)
  const done = useRef(false);
  useEffect(() => {
    if (open) done.current = false;
  }, [open]);
  return (
    <BottomSheet open={open} onClose={onClose} title={title} description={description} testId={testId} returnFocus={returnFocus}>
      <div className="grid grid-cols-2 gap-2 pb-2">
        <button type="button" className="btn btn-ghost btn-lg" onClick={onClose} data-autofocus>
          취소
        </button>
        <button
          type="button"
          className={`btn btn-lg ${destructive ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => {
            if (done.current) return;
            done.current = true;
            onClose();
            onConfirm();
          }}
          data-testid={testId ? `${testId}-confirm` : undefined}
        >
          {confirmLabel}
        </button>
      </div>
    </BottomSheet>
  );
}
