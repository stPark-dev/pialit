import { useEffect, useRef } from 'react';
import { Annotation, AnnotationVerticalJustify, Formatter, Renderer, Stave, StaveNote } from 'vexflow/bravura';
import { describeNote, type Clef } from '../core/quiz/staff';
import type { StaffVisualNote } from '../core/lesson/types';
import { readPalette } from './theme';

/** 레슨용 오선: 여러 음표 + 아래 라벨 (밝은 종이 위) */
export function StaffView({ clef, notes, scale = 1.3 }: { clef: Clef; notes: readonly StaffVisualNote[]; scale?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = notes.map((n) => `${n.step}${n.octave}${n.label ?? ''}`).join(',');
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren();
    const w = Math.max(220, 90 + notes.length * 70);
    const h = 170;
    const renderer = new Renderer(el, Renderer.Backends.SVG);
    renderer.resize(w * scale, h * scale);
    const ctx = renderer.getContext();
    ctx.scale(scale, scale);
    const ink = readPalette().scoreInk;
    ctx.setFillStyle(ink);
    ctx.setStrokeStyle(ink);
    const stave = new Stave(8, 30, w - 16);
    stave.addClef(clef).setContext(ctx).draw();
    if (notes.length) {
      const vf = notes.map((n) => {
        const note = new StaveNote({ keys: [`${n.step.toLowerCase()}/${n.octave}`], duration: 'q', clef });
        if (n.label) note.addModifier(new Annotation(n.label).setVerticalJustification(AnnotationVerticalJustify.BOTTOM), 0);
        return note;
      });
      Formatter.FormatAndDraw(ctx, stave, vf);
    }
    el.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  }, [clef, key, notes, scale]);
  const desc = notes.map((n) => `${describeNote(n, clef)}${n.label ? ` (${n.label})` : ''}`).join(', ');
  return <div ref={ref} role="img" aria-label={desc || (clef === 'treble' ? '높은음자리표 오선' : '낮은음자리표 오선')} className="inline-block max-w-full overflow-x-auto rounded-card bg-score-paper" data-testid="staff-view" />;
}
