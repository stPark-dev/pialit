import { useEffect, useRef } from 'react';
import { rollRects } from '../core/roll/roll-layout';
import type { KeyboardLayout } from '../core/keyboard/layout';
import { useSession } from './session-context';
import { onThemeChange, readPalette, type Palette } from './theme';
import type { SessionSnapshot } from '../app/practice-session';

const PX_PER_SEC = 140;
const MAX_DPR = 2;

function hatch(ctx: CanvasRenderingContext2D, color: string, base: string): CanvasPattern | string {
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const g = c.getContext('2d');
  if (!g) return base;
  g.fillStyle = base;
  g.fillRect(0, 0, 8, 8);
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(-2, 10);
  g.lineTo(10, -2);
  g.stroke();
  return ctx.createPattern(c, 'repeat') ?? base;
}

export function PianoRollCanvas({ layout, snap }: { layout: KeyboardLayout; snap: SessionSnapshot }) {
  const session = useSession();
  const ref = useRef<HTMLCanvasElement>(null);
  const snapRef = useRef(snap);
  snapRef.current = snap;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let palette: Palette = readPalette();
    let lhFill: CanvasPattern | string = hatch(ctx, 'rgba(0,0,0,0.18)', palette.lh);
    const offTheme = onThemeChange(() => {
      palette = readPalette();
      lhFill = hatch(ctx, 'rgba(0,0,0,0.18)', palette.lh);
    });
    let w = 0;
    let h = 0;
    const ro = new ResizeObserver(([e]) => {
      const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
      w = e!.contentRect.width;
      h = e!.contentRect.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    ro.observe(canvas);

    let raf = 0;
    let last = { now: NaN, w: 0, h: 0, snap: null as SessionSnapshot | null, palette };
    let reviewFor: SessionSnapshot['fingering'] = null;
    let review = new Set<string>();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!w || !h) return;
      const s = snapRef.current;
      const now = session.displaySeconds();
      // 바뀐 것이 없으면 다시 그리지 않음 (정지 중 배터리 절약, 리뷰 MED-7)
      if (now === last.now && w === last.w && h === last.h && s === last.snap && palette === last.palette) return;
      last = { now, w, h, snap: s, palette };
      if (s.fingering !== reviewFor) {
        reviewFor = s.fingering;
        review = new Set([...(s.fingering?.needsReview ?? []), ...(s.fingering?.infeasible ?? [])]);
      }
      const sx = w / (layout.keys.at(-1)!.x + layout.keys.at(-1)!.width);
      ctx.fillStyle = palette.surface;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      for (const k of layout.keys) {
        if (k.midi % 12 === 0) {
          ctx.beginPath();
          ctx.moveTo(Math.round(k.x * sx) + 0.5, 0);
          ctx.lineTo(Math.round(k.x * sx) + 0.5, h);
          ctx.stroke();
        }
      }
      if (!s.song) return;
      const rects = rollRects(s.song.index, layout, now, { heightPx: h, pxPerSec: PX_PER_SEC });
      ctx.font = '600 12px Pretendard, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const r of rects) {
        const x = r.x * sx + 1;
        const rw = Math.max(2, r.w * sx - 2);
        const rh = Math.max(3, r.h - 1);
        const right = r.note.hand === 'R';
        // 흐림 = 소리가 나지 않는 손 (감상 모드에서만 — 연습 모드의 다른 손은 반주로 소리가 남)
        const dim = s.mode === 'listen' && !s.hands[r.note.hand];
        ctx.globalAlpha = dim ? 0.3 : 1;
        ctx.fillStyle = right ? palette.rh : lhFill;
        ctx.beginPath();
        ctx.roundRect(x, r.y, rw, rh, 3);
        ctx.fill();
        const finger = s.showFingering ? s.fingering?.fingers[r.id] : undefined;
        if (finger && rh >= 16 && rw >= 10) {
          const tx = x + rw / 2;
          const ty = r.y + rh - 9;
          if (review.has(r.id)) {
            // 검토 필요: "3?" + 점선 밑줄 (DESIGN.md §3.5)
            ctx.fillStyle = palette.surface;
            ctx.fillRect(tx - 11, ty - 8, 22, 16);
            ctx.fillStyle = palette.review;
            ctx.fillText(`${finger}?`, tx, ty);
            ctx.strokeStyle = palette.review;
            ctx.setLineDash([2, 2]);
            ctx.beginPath();
            ctx.moveTo(tx - 9, ty + 7.5);
            ctx.lineTo(tx + 9, ty + 7.5);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            ctx.fillStyle = right ? palette.onRh : palette.onLh;
            ctx.fillText(String(finger), tx, ty);
          }
        }
        if (rh >= 34 && rw >= 12) {
          ctx.fillStyle = right ? palette.onRh : palette.onLh;
          ctx.globalAlpha = dim ? 0.3 : 0.7;
          ctx.font = '500 10px Pretendard, system-ui, sans-serif';
          ctx.fillText(right ? 'R' : 'L', x + rw / 2, r.y + 8);
          ctx.font = '600 12px Pretendard, system-ui, sans-serif';
        }
        ctx.globalAlpha = 1;
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      offTheme();
    };
  }, [layout, session]);

  return <canvas ref={ref} className="block h-full w-full" aria-label="피아노 롤: 위에서 내려오는 음표" role="img" />;
}
