import { useEffect, useRef } from 'react';
import { fingerFontPx, fingerLabelY, hitRollRect, rollRects, type RollRect } from '../core/roll/roll-layout';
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

/**
 * 손가락 번호 색 (롤 전용 고정색 — 테마와 무관하게 어두운 외곽선 위에서 같은 대비):
 * 흰 글자, 내 수정은 밝은 파랑(다크 테마 강조색 계열), 검토 필요 점선은 다크 테마 --review와 같은 노랑
 */
const LABEL_FILL = '#FFFFFF';
const LABEL_LOCKED = '#7DB0FF';
const LABEL_OUTLINE = 'rgba(11, 14, 20, 0.92)';
const REVIEW_MARK = '#E6C04A';

interface Label {
  readonly tx: number;
  readonly ty: number;
  readonly fontPx: number;
  readonly text: string;
  readonly dim: boolean;
  readonly kind: 'plain' | 'locked' | 'review';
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
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labels: Label[] = [];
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
        // 번호는 막대를 모두 그린 뒤 한꺼번에 (옆 막대에 가려지지 않게, 리뷰 H1)
        const fontPx = finger ? fingerFontPx(rw) : null;
        const ty = fontPx ? fingerLabelY(r.y, rh, h, showHandLabel ? 16 : 0, fontPx + 2) : null;
        if (finger && fontPx && ty !== null) {
          const isReview = review.has(r.id) && locked === undefined;
          labels.push({ tx: x + rw / 2, ty, fontPx, text: isReview ? `${finger}?` : String(finger), dim, kind: locked !== undefined ? 'locked' : isReview ? 'review' : 'plain' });
        }
        if (showHandLabel) {
          ctx.fillStyle = right ? palette.onRh : palette.onLh;
          ctx.globalAlpha = dim ? 0.3 : 0.7;
          ctx.font = '500 10px "Pretendard Variable", Pretendard, system-ui, sans-serif';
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
      drawLabels(labels);
    };

    /**
     * 손가락 번호 (레퍼런스 디자인): 막대의 보이는 부분 아래쪽 끝 바로 위에, 흰 굵은 글자 + 어두운 외곽선 — 막대 색·바탕과 상관없이,
     * 막대 밖으로 나가도 읽힌다. 내 수정은 밝은 파랑 글자 + 실선 밑줄, 검토 필요는 "3?" + 점선 밑줄 (DESIGN.md §3.5).
     * 같은 세로줄에서 번호가 겹치면(빠른 음표) 뒤의 것은 건너뛴다.
     */
    const drawLabels = (labels: readonly Label[]) => {
      if (labels.length === 0) return;
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      let font = 0;
      const lastY = new Map<number, number>();
      for (const l of labels) {
        const col = Math.round(l.tx);
        const prev = lastY.get(col);
        if (prev !== undefined && Math.abs(prev - l.ty) < l.fontPx + 2) continue;
        lastY.set(col, l.ty);
        if (l.fontPx !== font) {
          ctx.font = `800 ${l.fontPx}px "Pretendard Variable", Pretendard, system-ui, sans-serif`;
          font = l.fontPx;
        }
        ctx.globalAlpha = l.dim ? 0.45 : 1;
        ctx.lineWidth = Math.max(3, l.fontPx / 4.5);
        ctx.strokeStyle = LABEL_OUTLINE;
        ctx.strokeText(l.text, l.tx, l.ty);
        ctx.fillStyle = l.kind === 'locked' ? LABEL_LOCKED : LABEL_FILL;
        ctx.fillText(l.text, l.tx, l.ty);
        if (l.kind === 'plain') continue;
        // 밑줄 폭은 글자 폭 — 크기·글자별로 몇 가지뿐이라 캐시
        const wKey = `${l.fontPx}|${l.text}`;
        let tw = labelWidths.get(wKey);
        if (tw === undefined) labelWidths.set(wKey, (tw = ctx.measureText(l.text).width));
        const uy = l.ty + l.fontPx / 2 + 1.5;
        ctx.fillStyle = LABEL_OUTLINE;
        ctx.fillRect(l.tx - tw / 2 - 1.5, uy - 1.5, tw + 3, 5);
        if (l.kind === 'locked') {
          ctx.fillStyle = LABEL_LOCKED;
          ctx.fillRect(l.tx - tw / 2, uy, tw, 2);
        } else {
          ctx.strokeStyle = REVIEW_MARK;
          ctx.lineWidth = 2;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(l.tx - tw / 2, uy + 1);
          ctx.lineTo(l.tx + tw / 2, uy + 1);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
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
