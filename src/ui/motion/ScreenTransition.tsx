/**
 * 화면 전환 (DESIGN.md §5.4.2): 들어오는 화면만 방향성 있는 fade + slide(12px)로 나타난다.
 * 나가는 화면은 바로 사라진다 — 전환이 끝나길 기다리지 않고 바로 조작할 수 있고, 두 화면이 겹쳐 남지 않는다.
 * direction: 1 = 앞으로(오른쪽에서), -1 = 뒤로(왼쪽에서), 0 = 아래에서 위로(집중 화면 진입)
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { m } from 'motion/react';
import { SPRING, bezier, cssDuration } from './tokens';
import { useMotionReady } from './MotionRoot';

export function ScreenTransition({ id, direction, children, className }: { id: string; direction: -1 | 0 | 1; children: ReactNode; className?: string }) {
  const from = direction === 0 ? { y: 16, x: 0 } : { x: 12 * direction, y: 0 };
  const ready = useMotionReady();
  // 처음 그려질 때(앱 시작, 탭 안의 첫 화면)는 전환 없이 바로 — 겹친 전환·첫 화면 지연을 피한다
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
  }, []);
  const animateIn = ready && mounted.current;
  return (
    <m.div
      key={id}
      className={className}
      data-testid="screen"
      initial={animateIn ? { opacity: 0, ...from } : false}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ ...SPRING.smooth, opacity: { duration: cssDuration('normal'), ease: bezier('enter') } }}
    >
      {children}
    </m.div>
  );
}
