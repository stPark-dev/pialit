import { useEffect, useRef } from 'react';
import { fingerFontPx, fingerLabelY, needsChip, hitRollRect, rollRects, type RollRect } from '../core/roll/roll-layout';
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
  /** 마지막으로 그린 음 사각형과 가로 배율 (누른 위치의 음 찾기) */
  const hitRef = useRef<{ rects: RollRect[]; sx: number }>({ rects: [], sx: 1 });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let palette: Palette = readPalette();
    let lhFill: CanvasPattern | string = hatch(ctx, 'rgba(0,0,0,0.18)', palette.lh);
    // 손가락 번호 글자 폭 캐시 (글꼴 크기|글자). 웹폰트를 다 받으면 폭이 달라지므로 비운다
    const labelWidths = new Map<string, number>();
    const clearWidths = () => labelWidths.clear();
    document.fonts?.addEventListener?.('loadingdone', clearWidths);
    const offTheme = onThemeChange(() => {
      palette = readPalette();
      lhFill = hatch(ctx, 'rgba(0,0,0,0.18)', palette.lh);
      clearWidths();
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
      hitRef.current = { rects, sx };
      let curFont = 0; // 같은 크기면 글꼴을 다시 설정하지 않는다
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
        // 고정한 번호를 먼저 (다시 계산 중에도 바로 보이게, 리뷰 M7)
        const locked = s.edits?.fingering[r.id];
        const finger = s.showFingering ? (locked ?? s.fingering?.fingers[r.id]) : undefined;
        const showHandLabel = rh >= 34 && rw >= 12;
        // 막대의 보이는 부분 가운데 (아래 끝은 건반에 겹쳐 잘 안 보임). R/L 표시가 있으면 그 아래 영역의 가운데.
        // 좁은 막대(세로 폰·넓은 음역)는 글자를 줄여서라도 막대 안에 — 건반 위가 아니라 막대에서 읽히게
        const fontPx = finger ? fingerFontPx(rw) : null;
        const ty = fontPx ? fingerLabelY(r.y, rh, h, showHandLabel ? 16 : 0, fontPx + 2) : null;
        if (finger && fontPx && ty !== null) {
          const tx = x + rw / 2;
          if (fontPx !== curFont) {
            ctx.font = `700 ${fontPx}px "Pretendard Variable", Pretendard, system-ui, sans-serif`;
            curFont = fontPx;
          }
          const label = review.has(r.id) && locked === undefined ? `${finger}?` : String(finger);
          // 글자 폭은 크기·글자별로 몇 가지뿐이라 캐시 (매 프레임 measureText를 줄임)
          const wKey = `${fontPx}|${label}`;
          let tw = labelWidths.get(wKey);
          if (tw === undefined) labelWidths.set(wKey, (tw = ctx.measureText(label).width));
          const bw = tw + 6;
          const bh = fontPx + 2;
          if (locked !== undefined) {
            // 내 수정: 밝은 바탕 + 강조색 번호 + 실선 밑줄 (범례와 같은 모양)
            ctx.fillStyle = palette.surface;
            ctx.fillRect(tx - bw / 2, ty - bh / 2, bw, bh);
            ctx.fillStyle = palette.accent;
            ctx.fillText(label, tx, ty);
            ctx.fillRect(tx - bw / 2 + 3, ty + bh / 2 - 1.5, bw - 6, 1.5);
          } else if (review.has(r.id)) {
            // 검토 필요: "3?" + 점선 밑줄 (DESIGN.md §3.5)
            ctx.fillStyle = palette.surface;
            ctx.fillRect(tx - bw / 2, ty - bh / 2, bw, bh);
            ctx.fillStyle = palette.review;
            ctx.fillText(label, tx, ty);
            ctx.strokeStyle = palette.review;
            ctx.setLineDash([2, 2]);
            ctx.beginPath();
            ctx.moveTo(tx - bw / 2 + 2, ty + bh / 2 - 0.5);
            ctx.lineTo(tx + bw / 2 - 2, ty + bh / 2 - 0.5);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (needsChip(bw, rw)) {
            // 글자가 막대보다 넓으면(검은 건반 막대 등) 손 색 단색 칩 + 바탕색 테두리로 옆 막대와 구분 (빗금 위 작은 글자는 대비가 떨어짐)
            ctx.fillStyle = right ? palette.rh : palette.lh;
            ctx.beginPath();
            ctx.roundRect(tx - bw / 2, ty - bh / 2, bw, bh, 3);
            ctx.fill();
            ctx.strokeStyle = palette.surface;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = right ? palette.onRh : palette.onLh;
            ctx.fillText(label, tx, ty);
          } else {
            ctx.fillStyle = right ? palette.onRh : palette.onLh;
            ctx.fillText(label, tx, ty);
          }
        }
        if (showHandLabel) {
          ctx.fillStyle = right ? palette.onRh : palette.onLh;
          ctx.globalAlpha = dim ? 0.3 : 0.7;
          ctx.font = '500 10px "Pretendard Variable", Pretendard, system-ui, sans-serif';
          curFont = 0;
          ctx.fillText(right ? 'R' : 'L', x + rw / 2, r.y + 8);
        }
        ctx.globalAlpha = 1;
        if (r.id === s.selectedId) {
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = 3;
          ctx.strokeRect(x - 2, r.y - 2, rw + 4, rh + 4);
          ctx.lineWidth = 1;
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      offTheme();
      document.fonts?.removeEventListener?.('loadingdone', clearWidths);
    };
  }, [layout, session]);

  // 음을 누르면 편집 대상으로 선택 (빈 곳은 선택 해제)
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const { rects, sx } = hitRef.current;
    const hit = hitRollRect(rects, (e.clientX - box.left) / sx, e.clientY - box.top);
    session.select(hit?.id ?? null);
  };

  return (
    <canvas
      ref={ref}
      className="block h-full w-full cursor-pointer"
      aria-label="피아노 롤: 위에서 내려오는 음표. 음을 누르면 손가락 번호를 고칠 수 있습니다"
      role="img"
      onPointerDown={onPointerDown}
      data-testid="roll"
    />
  );
}
