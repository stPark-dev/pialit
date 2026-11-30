# Design Tokens — proposal (▣ mockup, not implemented)

Source: `../DESIGN.md` §5. This file is the Phase 0 spike S6 proposal for the Tailwind CSS v4 `@theme` block. It is **not** wired into `src/` yet; whoever owns the Tailwind setup should paste the block below into the main CSS entry and adjust.

Contrast was measured with the WCAG 2.x relative-luminance formula (small node script, run outside the project). Thresholds: text 4.5:1 (AA normal), non-text UI / graphical objects 3:1 (WCAG 1.4.11).

## 1. Changes vs DESIGN.md §5 (light mode only)

Dark-mode values are all unchanged — every dark pair passes.

| Token | DESIGN.md §5 | Proposed | Why |
|---|---|---|---|
| `--hand-lh` | `#E07A1F` | `#C96A14` | Old value was 3.01:1 on surface and **2.88:1 on bg** — fails 3:1 for roll notes / key fills on bg and 4.5:1 for any text. New value is ≥3.35:1 on all three light surfaces, and Charcoal Ink finger numbers on it reach 4.60:1. Still clearly orange. |
| `--hand-lh-ink` (new) | — | light `#A85A10` / dark `#FFB066` | Text-safe variant for small "L" labels / left-hand text on white (5.08:1). Needed because a fill orange that is light enough to look orange cannot also pass 4.5:1 as text. |
| `--ok` | `#2E8B57` | `#2A7F4F` | 4.25:1 on surface failed AA for the "정답" text. New 4.94:1. |
| `--review` | `#B58900` | `#8A6A00` | 3.21:1 on surface failed AA for "검토 필요 ?" text. New 5.07:1. |

All other hex values are kept as in DESIGN.md §5.

## 2. Final token table

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FAFAF8` | `#121214` | App background |
| `--surface` | `#FFFFFF` | `#1B1B1E` | Cards, panels, sheet & roll background |
| `--surface-2` | `#F2F1EE` | `#232327` | Secondary areas, transport bar, segmented track |
| `--ink` | `#1A1A1C` | `#ECECEA` | Body text, notation |
| `--ink-muted` | `#6B6B70` | `#9A9AA0` | Secondary text |
| `--line` | `#E3E2DE` | `#2E2E33` | Dividers, borders |
| `--accent` | `#4057D6` | `#8C9BFF` | Current position, cursor, primary button, focus |
| `--on-accent` | `#FFFFFF` | `#121214` | Text on accent buttons |
| `--hand-rh` | `#2F6FDB` | `#6FA3FF` | Right hand fill |
| `--on-hand-rh` | `#FFFFFF` | `#121214` | Finger numbers on RH notes |
| `--hand-lh` | `#C96A14` | `#FFB066` | Left hand fill |
| `--on-hand-lh` | `#1A1A1C` | `#121214` | Finger numbers on LH notes |
| `--hand-lh-ink` | `#A85A10` | `#FFB066` | Left-hand text labels |
| `--ok` | `#2A7F4F` | `#5CC48A` | Correct (+ ✓) |
| `--err` | `#C8433A` | `#FF7A70` | Wrong (+ ✕) |
| `--review` | `#8A6A00` | `#E6C04A` | Fingering review needed (+ `?`) |

Font: `Pretendard` (UI, Korean + Latin; `tabular-nums` for numbers), Bravura for notation (renderer-owned).
Type scale: label 13px, body 15px/1.5, section title 20px, screen title 24px / 28px, weight 600 for titles.
Spacing: 4px grid (Tailwind v4 default `--spacing: 0.25rem` already matches). Component padding 8/12/16, section gaps 24/32.
Radius: button/input 8px, card 12px, roll note 3px.
Shadow: light-mode cards only `0 1px 2px rgb(26 26 28 / 0.06)`; none in dark.
Motion: 120ms / 200ms, `ease-out` (`cubic-bezier(0, 0, 0.2, 1)`).

## 3. Contrast ratios (measured)

### Light
| Pair | Ratio | Result |
|---|---|---|
| ink on bg | 16.63 | AA text |
| ink on surface | 17.38 | AA text |
| ink-muted on bg | 5.07 | AA text |
| ink-muted on surface | 5.30 | AA text |
| ink-muted on surface-2 | 4.69 | AA text |
| accent on surface | 5.91 | AA text |
| accent on bg | 5.66 | AA text |
| accent on surface-2 | 5.23 | AA text |
| on-accent (#FFF) on accent | 5.91 | AA text |
| hand-rh on surface | 4.75 | AA text |
| hand-rh on bg | 4.55 | AA text (marginal) |
| hand-rh on surface-2 | 4.21 | non-text only |
| hand-lh `#C96A14` on surface / bg / surface-2 | 3.78 / 3.62 / 3.35 | non-text 3:1 only |
| hand-lh-ink `#A85A10` on surface / bg | 5.08 / 4.86 | AA text |
| finger # white on hand-rh | 4.75 | AA text |
| finger # ink on hand-lh | 4.60 | AA text |
| ok on surface / bg / surface-2 | 4.94 / 4.73 / 4.38 | AA on surface & bg only |
| err on surface / bg / surface-2 | 4.86 / 4.65 / 4.30 | AA on surface & bg only |
| review on surface / surface-2 | 5.07 / 4.49 | AA on surface only |
| *(old) hand-lh `#E07A1F` on surface / bg* | *3.01 / 2.88* | *failed* |
| *(old) ok `#2E8B57` on surface* | *4.25* | *failed* |
| *(old) review `#B58900` on surface* | *3.21* | *failed* |

### Dark
| Pair | Ratio | Result |
|---|---|---|
| ink on bg / surface | 15.82 / 14.53 | AA |
| ink-muted on bg / surface / surface-2 | 6.69 / 6.14 / 5.59 | AA |
| accent on surface / bg / surface-2 | 6.75 / 7.35 / 6.15 | AA |
| on-accent (#121214) on accent | 7.35 | AA |
| hand-rh on surface / surface-2 | 6.84 / 6.23 | AA |
| hand-lh on surface / surface-2 | 9.54 / 8.69 | AA |
| finger # #121214 on hand-rh / hand-lh | 7.45 / 10.38 | AA |
| ok / err / review on surface | 7.95 / 6.77 / 9.82 | AA |

### Usage rules derived from the numbers
1. In light mode, put semantic-colored **text** (ok / err / review / hand-rh) on `--surface` or `--bg`, not on `--surface-2`.
2. Use `--hand-lh-ink`, not `--hand-lh`, for left-hand text in light mode.
3. Finger numbers: white on RH notes, ink on LH notes (light); `#121214` on both (dark). Keep the thin outline from DESIGN.md §5.1.
4. RH and LH fills are close in luminance (1.26:1 against each other in light mode), so they only differ by hue. That is acceptable only because of the double encoding (R/L label, LH hatch pattern) required by DESIGN.md §5.1 — do not drop it.
5. Dark-mode accent `#8C9BFF` has high HSL saturation as a light tint; it reads as soft periwinkle, not neon, but avoid using it as a large fill area.

## 4. Paste-ready CSS (Tailwind v4)

Tailwind v4 dark mode follows `prefers-color-scheme` by default; the `@custom-variant` line switches the `dark:` variant to a `.dark` class. The variables below support both: the OS preference applies unless the user picks a theme explicitly (`.light` / `.dark` on `<html>`).

```css
@import "tailwindcss";

/* dark: variant = .dark class on an ancestor */
@custom-variant dark (&:where(.dark, .dark *));

/* Raw palette — read by Canvas/SVG renderers via getComputedStyle */
:root {
  --bg: #FAFAF8;
  --surface: #FFFFFF;
  --surface-2: #F2F1EE;
  --ink: #1A1A1C;
  --ink-muted: #6B6B70;
  --line: #E3E2DE;
  --accent: #4057D6;
  --on-accent: #FFFFFF;
  --hand-rh: #2F6FDB;
  --on-hand-rh: #FFFFFF;
  --hand-lh: #C96A14;
  --on-hand-lh: #1A1A1C;
  --hand-lh-ink: #A85A10;
  --ok: #2A7F4F;
  --err: #C8433A;
  --review: #8A6A00;
  --shadow-card: 0 1px 2px rgb(26 26 28 / 0.06);
  color-scheme: light;
}

@media (prefers-color-scheme: dark) {
  :root:not(.light) {
    --bg: #121214;
    --surface: #1B1B1E;
    --surface-2: #232327;
    --ink: #ECECEA;
    --ink-muted: #9A9AA0;
    --line: #2E2E33;
    --accent: #8C9BFF;
    --on-accent: #121214;
    --hand-rh: #6FA3FF;
    --on-hand-rh: #121214;
    --hand-lh: #FFB066;
    --on-hand-lh: #121214;
    --hand-lh-ink: #FFB066;
    --ok: #5CC48A;
    --err: #FF7A70;
    --review: #E6C04A;
    --shadow-card: none;
    color-scheme: dark;
  }
}

:root.dark {
  --bg: #121214;
  --surface: #1B1B1E;
  --surface-2: #232327;
  --ink: #ECECEA;
  --ink-muted: #9A9AA0;
  --line: #2E2E33;
  --accent: #8C9BFF;
  --on-accent: #121214;
  --hand-rh: #6FA3FF;
  --on-hand-rh: #121214;
  --hand-lh: #FFB066;
  --on-hand-lh: #121214;
  --hand-lh-ink: #FFB066;
  --ok: #5CC48A;
  --err: #FF7A70;
  --review: #E6C04A;
  --shadow-card: none;
  color-scheme: dark;
}

/* Tailwind utilities: bg-bg, bg-surface, text-ink, text-ink-muted, border-line,
   bg-accent, text-on-accent, bg-hand-rh, text-hand-lh-ink, text-ok, ... */
@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-ink: var(--ink);
  --color-ink-muted: var(--ink-muted);
  --color-line: var(--line);
  --color-accent: var(--accent);
  --color-on-accent: var(--on-accent);
  --color-hand-rh: var(--hand-rh);
  --color-on-hand-rh: var(--on-hand-rh);
  --color-hand-lh: var(--hand-lh);
  --color-on-hand-lh: var(--on-hand-lh);
  --color-hand-lh-ink: var(--hand-lh-ink);
  --color-ok: var(--ok);
  --color-err: var(--err);
  --color-review: var(--review);
  --shadow-card: var(--shadow-card);
}

@theme {
  --font-sans: "Pretendard Variable", Pretendard, system-ui, "Noto Sans KR", sans-serif;
  --font-music: Bravura, serif;

  --text-label: 13px;
  --text-body: 15px;
  --text-body--line-height: 1.5;
  --text-title: 20px;
  --text-screen: 24px;
  --text-screen-lg: 28px;

  --spacing: 0.25rem; /* 4px grid */

  --radius-control: 8px; /* buttons, inputs */
  --radius-card: 12px;
  --radius-note: 3px;

  --ease-out: cubic-bezier(0, 0, 0.2, 1);
  --duration-fast: 120ms;
  --duration-base: 200ms;
}

body {
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--text-body);
  line-height: 1.5;
}

.tabular { font-variant-numeric: tabular-nums; }
```

Notes:
- `@theme inline` is used for colors so utilities reference the runtime CSS variables (theme switching works without regenerating CSS).
- Pretendard is not bundled here; self-host the OFL webfont (dynamic subset) rather than a CDN so the PWA works offline.
- The light/dark blocks are duplicated on purpose (media query + explicit class); a build step or `light-dark()` could dedupe later, but `light-dark()` doesn't respect a `.dark` class override, so the duplication is the simplest correct form.
