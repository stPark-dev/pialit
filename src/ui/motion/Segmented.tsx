/**
 * 세그먼트 컨트롤 (DESIGN.md §5.4.2 탭·세그먼트): 값은 즉시 바뀌고, 선택 표시(흰 알약)만 snappy spring으로 미끄러진다.
 * 버튼형(aria-pressed)과 라디오형(name이 있으면 radio input — 폼·스크린리더에서 라디오 그룹) 두 가지.
 */
import { useId } from 'react';
import { m } from 'motion/react';
import { SPRING } from './tokens';
import { haptic } from '../haptics';

export interface SegmentOption<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly testId?: string;
}

interface Props<T extends string> {
  readonly options: readonly SegmentOption<T>[];
  readonly value: T | null;
  readonly onChange: (v: T) => void;
  readonly ariaLabel: string;
  /** 지정하면 라디오 그룹으로 렌더 */
  readonly name?: string;
  readonly className?: string;
  /** 칸 폭을 균등하게 (기본: 글자 폭) */
  readonly equal?: boolean;
}

const pill = 'absolute inset-0 rounded-[11px] bg-surface shadow-card';
const item =
  'relative flex h-11 min-w-11 items-center justify-center rounded-[11px] px-3 text-label font-semibold whitespace-nowrap text-ink-muted transition-colors duration-[var(--motion-quick)]';

export function Segmented<T extends string>({ options, value, onChange, ariaLabel, name, className = '', equal }: Props<T>) {
  const group = useId();
  const pick = (id: T) => {
    if (id === value) return;
    void haptic('selection');
    onChange(id);
  };
  const pillEl = () => <m.span layoutId={`seg-${group}`} className={pill} transition={SPRING.snappy} aria-hidden="true" />;

  if (name) {
    return (
      <div role="radiogroup" aria-label={ariaLabel} className={`flex gap-0.5 rounded-control bg-surface-2 p-1 ${className}`}>
        {options.map((o) => {
          const on = value === o.id;
          return (
            <label key={o.id} className={`${item} flex-auto cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${on ? 'font-bold text-accent' : ''}`}>
              {on && pillEl()}
              <input type="radio" name={name} className="absolute inset-0 z-10 cursor-pointer opacity-0" checked={on} onChange={() => pick(o.id)} data-testid={o.testId} />
              <span className="relative">{o.label}</span>
            </label>
          );
        })}
      </div>
    );
  }

  return (
    <div className={`flex shrink-0 gap-0.5 rounded-control bg-surface-2 p-1 ${className}`} role="group" aria-label={ariaLabel}>
      {options.map((o) => {
        const on = value === o.id && !o.disabled;
        return (
          <button
            key={o.id}
            type="button"
            className={`${item} ${equal ? 'flex-1' : ''} disabled:opacity-40 ${on ? 'font-bold text-accent' : ''}`}
            aria-pressed={on}
            disabled={o.disabled}
            title={o.title}
            onClick={() => pick(o.id)}
            data-testid={o.testId}
          >
            {on && pillEl()}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
