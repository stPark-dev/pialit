# design/ — Phase 0 spike S6 (design system)

Everything in this folder is **▣ mockup / proposal**. Nothing here is implemented, imported by `src/`, or part of the app build. Source of truth stays `../DESIGN.md`.

## Contents

| File | What it is | Status |
|---|---|---|
| `stitch-design-system.md` | Stitch-format design system written with the `taste-design` skill, with the DESIGN.md §10 overrides applied (Creativity 4, Variance 3, Motion 2, Density 5-6, no hero, Pretendard, one accent + two functional hand colors, no gamification) | ▣ mockup input |
| `tokens.md` | Final token table, measured WCAG contrast ratios, and a paste-ready Tailwind v4 `@theme` + CSS-variable block (light, dark via `prefers-color-scheme`, and `.dark` class override) | ▣ proposal — not wired into `src/` |

## Stitch (step 2-3): NOT done — authentication failure

The Stitch MCP server rejected its credentials. Both attempts at `create_project` (title "Piano Self-Study") returned:

> MCP server "stitch" rejected the Authorization header in its config (update it, then run /mcp to reconnect)

and the server disconnected each time. So:

- No Stitch project, design system, or screen IDs exist.
- No screens were generated, nothing was downloaded, no `design/stitch/` folder.
- There are no mockup screens to assess yet.

To finish this step: fix the Stitch API key/Authorization header in the MCP config, run `/mcp` to reconnect, then:
1. `create_project` → "Piano Self-Study"
2. `upload_design_md` with `base64 -w 0 design/stitch-design-system.md`, then `create_design_system_from_design_md` with the returned screen instance
3. `generate_screen_from_text` ×3 using the design system id:
   - (a) Home/Today — TABLET, landscape 1280×800: left 64px rail (오늘 / 배우기 / 퀴즈 / 라이브러리 / 설정), "오늘" + "오늘 12분", "이어서 하기" card (낮은음자리표 읽기 · 스텝 3/7, [계속]), "다음 할 일" list with one-line reasons (복습 23개 대기 — 낮은음자리표 덧줄 취약 / "Minuet in G" 9~12마디 정확도 61% / 새 레슨: 조표 읽기), weekly bar chart row.
   - (b) Practice split — TABLET, landscape: 48px top bar (← Minuet in G, Roll|Sheet|Split, L R 양손, 80%, settings), grand staff ~45% with current measure highlighted, falling-note roll ~35% with finger numbers in notes (RH blue solid, LH orange hatched), 88-key keyboard 14-18%, 56px transport (⏮ ▶ ⏭, seek bar, m.12 / 32, A-B, loop, ♩=96, 감상 ▾). No nav rail.
   - (c) Quiz — MOBILE, portrait 360×800: "12 / 20" and "복습 · 낮은음", large bass-clef staff with one note, 2-octave keyboard at bottom, bottom tab bar.
4. `download_file` each screen's `html_code` and `screenshot` into `design/stitch/<screen>/` (do not execute any downloaded scripts), then add an honest review here: likely conflicts to check are Inter/Geist instead of Pretendard, gradients/glows, gamified badges, invented statistics, hero-like headers, and a non-proportional keyboard.

## What changed vs DESIGN.md §5 (needs owner sign-off)

Contrast measurement failed three light-mode tokens, so `tokens.md` proposes (details and ratios there):

- `--hand-lh` `#E07A1F` → `#C96A14` (old: 2.88:1 on bg, below the 3:1 non-text minimum)
- new `--hand-lh-ink` `#A85A10` for left-hand **text** (orange fill can't also pass 4.5:1)
- `--ok` `#2E8B57` → `#2A7F4F` (old 4.25:1)
- `--review` `#B58900` → `#8A6A00` (old 3.21:1)
- added `--on-accent`, `--on-hand-rh`, `--on-hand-lh` for text on colored fills

Dark mode: all DESIGN.md values pass; unchanged. DESIGN.md itself was not edited — §5 should be updated if the owner accepts these values.

## Self-assessment of the design-system doc

- Good: keeps the taste-design structure and bans (no Inter, no neon/gradients, no fabricated stats, no emoji), while the §10 overrides remove the parts that don't fit a learning tool (hero section, inline image typography, perpetual micro-motion, staggered reveals, asymmetric layouts, monospace numbers).
- Deliberate deviations from taste-design: Pretendard instead of Geist/Satoshi; 8/12px radii instead of 2.5rem cards; tabular Pretendard numbers instead of a mono font; 48dp touch targets (Android) instead of 44px; two hand colors in addition to the single accent.
- Open risk: right/left hand fills differ by hue only (luminance ratio 1.26:1), so the R/L label + hatch double encoding is mandatory, not optional.
