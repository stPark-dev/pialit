import { useEffect, useRef } from 'react';
import { Formatter, Renderer, Stave, StaveNote } from 'vexflow/bravura';
import { describeNote, type Clef, type NaturalNote } from '../core/quiz/staff';
import { readPalette } from './theme';

/** 음표 하나를 크게 그리는 오선 위젯 (VexFlow, 밝은 종이 위 — DESIGN.md §5.1) */
export function StaffNote({ clef, note, scale = 1.6, label = true }: { clef: Clef; note: NaturalNote; scale?: number; label?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.replaceChildren();
    const w = 150;
    const h = 150;
    const renderer = new Renderer(el, Renderer.Backends.SVG);
    renderer.resize(w * scale, h * scale);
    const ctx = renderer.getContext();
    ctx.scale(scale, scale);
    const ink = readPalette().scoreInk;
    ctx.setFillStyle(ink);
    ctx.setStrokeStyle(ink);
    const stave = new Stave(4, 32, w - 8);
    stave.addClef(clef).setContext(ctx).draw();
    const n = new StaveNote({ keys: [`${note.step.toLowerCase()}/${note.octave}`], duration: 'w', clef });
    Formatter.FormatAndDraw(ctx, stave, [n]);
    el.querySelector('svg')?.setAttribute('aria-hidden', 'true');
  }, [clef, note.step, note.octave, scale]);
  return (
    <div
      ref={ref}
      role={label ? 'img' : undefined}
      aria-label={label ? describeNote(note, clef) : undefined}
      className="inline-block rounded-card bg-score-paper"
      data-testid="staff-note"
      data-note={`${note.step}${note.octave}`}
    />
  );
}
