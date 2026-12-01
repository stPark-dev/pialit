/**
 * 세그먼트 컨트롤 (DESIGN.md §5.4.2 탭·세그먼트): 값은 즉시 바뀌고, 선택 표시(흰 알약)만 snappy spring으로 미끄러진다.
 * 버튼형(aria-pressed)과 라디오형(name이 있으면 radio input — 폼·스크린리더에서 라디오 그룹) 두 가지.
 */
import { useId, type ReactNode } from 'react';
import { Tip } from '../Tip';
import { m } from 'motion/react';
import { SPRING } from './tokens';
import { haptic } from '../haptics';

export interface SegmentOption<T extends string> {
  readonly id: T;
  readonly label: string;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly testId?: string;
  /** 아이콘만 보이는 모드에서 쓸 아이콘 (이름은 꾹 누르면 말풍선, 스크린리더는 aria-label) */
  readonly icon?: ReactNode;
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
  /** 아이콘만 표시 (각 칸에 icon 필요) */
  readonly iconOnly?: boolean;
}

const pill = 'absolute inset-0 rounded-[11px] bg-surface shadow-card';
const item =
  'relative flex h-11 min-w-11 items-center justify-center rounded-[11px] px-3 text-label font-semibold whitespace-nowrap text-ink-muted transition-colors duration-[var(--motion-quick)]';

export function Segmented<T extends string>({ options, value, onChange, ariaLabel, name, className = '', equal, iconOnly }: Props<T>) {
  const group = useId();
  const pick = (id: T) => {
    if (id === value || options.find((o) => o.id === id)?.disabled) return;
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
        const button = (
          <button
            key={o.id}
            type="button"
            className={`${item} ${equal ? 'flex-1' : ''} aria-disabled:cursor-default aria-disabled:opacity-40 ${on ? 'font-bold text-accent' : ''}`}
            aria-pressed={on}
            aria-label={iconOnly ? (o.disabled && o.title ? `${o.label}, ${o.title}` : o.label) : undefined}
            // disabled 대신 aria-disabled: 눌러도 동작하지 않지만 꾹 누르면 이유 말풍선이 뜬다 (disabled 버튼은 터치 이벤트를 받지 않음)
            aria-disabled={o.disabled || undefined}
            title={iconOnly ? undefined : o.title}
            onClick={() => pick(o.id)}
            data-testid={o.testId}
          >
            {on && pillEl()}
            <span className="relative">{iconOnly ? o.icon : o.label}</span>
          </button>
        );
        return iconOnly ? (
          <Tip key={o.id} label={o.disabled && o.title ? `${o.label} — ${o.title}` : o.label}>
            {button}
          </Tip>
        ) : (
          button
        );
      })}
    </div>
  );
}
