import { useMemo } from 'react';
import { keyboardLayout } from '../core/keyboard/layout';

/** 레슨용 건반 그림 (보기 전용): 강조 건반 + 라벨 */
export function KeyboardDiagram({ lo, hi, highlight = [] }: { lo: number; hi: number; highlight?: readonly { midi: number; label?: string }[] }) {
  const layout = useMemo(() => keyboardLayout(lo, hi, 1000), [lo, hi]);
  const total = layout.keys.at(-1)!.x + layout.keys.at(-1)!.width;
  const marks = new Map(highlight.map((h) => [h.midi, h.label ?? '●']));
  const keys = [...layout.keys.filter((k) => !k.black), ...layout.keys.filter((k) => k.black)];
  const desc = highlight.length ? `건반 그림: ${highlight.map((h) => h.label ?? '강조').join(', ')}` : '건반 그림';
  return (
    <div className="relative h-32 w-full max-w-2xl" role="img" aria-label={desc} data-testid="keyboard-diagram">
      {keys.map((k) => {
        const m = marks.get(k.midi);
        const bg = m ? 'bg-key-held text-on-key-held' : k.black ? 'bg-key-black' : 'bg-key-white';
        return (
          <div
            key={k.midi}
            aria-hidden="true"
            className={`absolute top-0 flex items-end justify-center pb-1.5 text-caption font-semibold ${k.black ? 'z-10 h-[62%] rounded-b-[4px]' : 'h-full rounded-b-[6px] border border-line'} ${bg}`}
            style={{ left: `${(k.x / total) * 100}%`, width: `${(k.width / total) * 100}%` }}
          >
            {m ?? ''}
          </div>
        );
      })}
    </div>
  );
}
