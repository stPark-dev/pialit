# Design System: PIALIT

> PIALIT 브랜드 토큰(DESIGN.md v0.2 §5.1)으로 갱신 — 2026-11-30. 로고·아이콘: `design/brand/`. 실제 값의 원본은 `src/styles/app.css`, 대비는 `design/tokens.md`.

> Derived artifact. Source of truth is `../DESIGN.md` (§1, §5, §7, §10). Generated with the `taste-design` skill using the project overrides in DESIGN.md §10: Creativity 4, Variance 3, Motion 2, Density 5-6, no hero section, Pretendard, one accent + two functional hand colors. Status: ▣ mockup input only — not implemented.

## 1. Visual Theme & Atmosphere

A calm, quiet practice room rendered as software. The interface behaves like a well-made music stand: it holds the score, the falling-note roll and the keyboard, and otherwise gets out of the way. The sheet music, piano roll and keyboard own most of the screen area; chrome (top bar, navigation rail, transport bar) is thin, flat and neutral.

- **Creativity 4 — Restrained:** familiar, legible app patterns. No experimental layouts.
- **Variance 3 — Predictable Symmetric:** stable grids, aligned edges, consistent placement of controls across screens. Reading music requires a still frame.
- **Motion 2 — Static Restrained:** the only things that move continuously are the piano roll and the playback cursor while music plays. Everything else is still.
- **Density 5-6 — Daily App Balanced:** comfortable on the home screen, deliberately denser on the practice screen, which carries many controls.

The audience is adult self-learners. Tone is respectful and factual: progress is shown with plain numbers and small charts, never with stars, hearts, lives, mascots, confetti or celebratory animation. This is an application, not a landing page — there is no hero section anywhere. The home screen is a "today's tasks" list.

Primary device: Android tablet in landscape (about 1280×800 dp). Secondary: Android phone portrait (360×800 dp) and landscape (800×360 dp). All UI copy is Korean, polite form (존댓말), short and concrete.

## 2. Color Palette & Roles

Neutral warm-gray base, a single accent, and two hand colors that exist as a functional exception (left/right hand distinction is a product requirement). Every meaning carried by color is also carried by a letter, icon or pattern.

### Light
- **Paper Canvas** (#F7F5F0) — app background
- **Pure Surface** (#FFFFFF) — cards, panels, sheet-music area, piano roll background
- **Soft Stone** (#EFEEE9) — secondary areas, inactive segments, transport bar background
- **Charcoal Ink** (#141820) — body text and all notation symbols. Never pure black
- **Muted Graphite** (#586170) — secondary text, metadata, captions
- **Hairline** (#D8DCE2) — 1px dividers and card borders
- **Quiet Indigo accent** (#1459CF) — the only accent: current position, playback cursor, current measure highlight, primary buttons, focus rings, selected tab
- **Right-Hand Blue** (#2F6FDB) — right-hand notes in the roll, right-hand fingering, "R" labels. White finger numbers on it
- **Left-Hand Orange** (#C96A14) — left-hand notes in the roll, left-hand fingering, "L" labels. Charcoal Ink finger numbers on it. For small left-hand text on white use **Left-Hand Orange Text** (#A85A10)
- **Correct Green** (#2A7F4F) — correct answers, always with a ✓ icon
- **Error Red** (#BF3D35) — wrong answers, always with a ✕ icon
- **Review Ochre** (#8A6A00) — fingering that needs review, always with a `?` mark

### Dark
- Canvas #0D1015 · Surface #171C24 · Surface-2 #212834 · Ink #F7F5F0 · Muted #ABB5C5 · Hairline #343D4A
- Accent #6CA5FF (dark text #0D1015 on accent buttons) · Right hand #6FA3FF · Left hand #FFB066 · Correct #5CC48A · Error #FF7A70 · Review #E6C04A
- Depth in dark mode is expressed by surface steps, not shadows.

### Color rules
- One accent only. Hand colors are never used for buttons, links or decoration — only to mean "right hand" / "left hand".
- No gradients, no neon, no glows, no purple-blue AI aesthetic. Solid fills only.
- Right-hand notes are solid fills; left-hand notes may use a diagonal hatch pattern so the two hands differ without color.

## 3. Typography Rules

- **UI (Korean + Latin):** `Pretendard` (OFL). It is used instead of taste-design's Geist/Satoshi default because the UI needs Hangul glyphs. Fallback: `system-ui, "Noto Sans KR", sans-serif`.
- **Scale:** body 15px / 1.5 line height, labels 13px, section titles 20px Semibold, screen titles 24-28px Semibold. Hierarchy comes from weight and color, not huge sizes. Headlines are slightly tight (-0.01em).
- **Numbers** (tempo, measure numbers, timers, accuracy, statistics): Pretendard with `font-variant-numeric: tabular-nums`. No separate monospace font.
- **Music notation:** Bravura (SMuFL) via the score renderer. Never mix UI fonts into notation.
- **Finger numbers inside roll notes:** Pretendard Bold, 11-16px depending on note width.
- **Banned:** Inter, any serif in the UI, all-caps Korean, decorative display fonts.

## 4. Component Stylings

- **Buttons:** 8px radius, minimum 48×48dp touch target. Primary: accent fill, white text (dark mode: dark text). Secondary: Hairline outline on surface. Pressed state: slightly darker fill and 1px downward shift, 120ms ease-out. No glows, no gradients.
- **Cards:** 12px radius, 1px Hairline border, at most one very soft shadow in light mode (`0 1px 2px rgba(26,26,28,0.06)`), none in dark mode. Use cards only for grouped tasks; on dense screens use dividers instead.
- **Navigation:** tablet/desktop — 64px left icon rail with text labels under icons: 오늘 / 배우기 / 퀴즈 / 라이브러리 / 설정. Phone — 5-tab bottom bar with the same labels. Selected item uses the accent with a filled indicator.
- **Segmented control** (Roll | Sheet | Split, L | R | 양손): Soft Stone track, white selected segment, text labels always visible.
- **Virtual piano keyboard:** realistic proportions, white keys #FFFFFF with Hairline borders, black keys Charcoal Ink. Pressed key fills with the hand color (or accent when hand is unknown) within 50ms. Minimum white-key width 40dp on tablet, 32dp on phone; if narrower, show fewer octaves and allow horizontal swipe. Optional note-name labels (도 레 미) on C keys.
- **Piano roll:** notes are 3px-radius rounded bars falling toward the keyboard, aligned to keys. Finger number centered inside each note with a thin outline for legibility. A thin accent hit line sits just above the keyboard.
- **Sheet view:** grand staff on white, current measure tinted with a very light accent wash, playback cursor as a 2px accent vertical line.
- **Transport bar:** 56px tall. Previous / play-pause / next, seek bar with measure markers, "m.12 / 32", A-B loop, metronome, tempo "♩=96", mode dropdown ("감상"). Tabular numbers.
- **Recommendation card (home):** title, one-line reason in muted text ("낮은음자리표 덧줄 취약"), one action button on the right.
- **Inputs:** label above, helper or error text below, accent focus ring 2px. No floating labels.
- **Feedback:** correct/wrong shown with short color change + icon + text ("정답 · 0.8초"). No confetti, no shake, no sounds-only feedback.
- **Loading:** skeleton blocks matching the final layout. No spinners.
- **Badges:** small pill, 13px: "추천", "자동 추정", "검토 필요 ?".

## 5. Layout Principles

- 4px grid. Component padding 8/12/16px, section gaps 24/32px.
- Symmetric, predictable grids. Content aligned to a single left edge; no offset or zig-zag compositions.
- No hero section, no marketing banners, no decorative illustration.
- Practice screen (tablet landscape): 48px top bar → sheet (about 45%) → piano roll (about 35%) → keyboard (14-18%) → 56px transport bar. Navigation rail is hidden in practice (full-screen mode).
- Quiz screen: the staff is large and centered as the single focus; answer input (note-name buttons or a 2-octave keyboard) sits at the bottom within thumb reach.
- Keep 16dp free at the left/right screen edges for Android back gestures — no swipe-start zones there.
- Full-height layouts use `min-h-[100dvh]`, never `h-screen`.

## 6. Responsive Rules

- Compact (< 600px): bottom tab bar, single column. Practice shows Roll or Sheet, not both, with a gentle "가로 모드를 권장합니다" banner.
- Medium (600-1023px): navigation rail, Split practice view possible in landscape.
- Expanded (≥ 1024px): navigation rail, wide score, Split by default.
- Touch targets ≥ 48×48dp. Body text never below 14px. No horizontal page scroll (the keyboard may scroll inside its own strip).

## 7. Motion & Interaction

- Durations 120-200ms, `ease-out`. Screen transitions: 200ms fade + 4px translate.
- Continuous motion only for the piano roll and playback cursor (rAF-driven), during playback.
- No perpetual micro-animations, no pulse, shimmer loops, float or typewriter effects, no staggered list reveals.
- Input uses `pointerdown` for low latency; pressed state appears within 50ms.
- `prefers-reduced-motion`: keep fades only; auto-scroll may jump page by page.
- Animate only `transform` and `opacity`.

## 8. Anti-Patterns (Banned)

- No hero section, no landing-page patterns, no marketing copy.
- No gamification: no stars, hearts, lives, XP, streak flames, trophies, mascots, confetti, screen shake.
- No emojis in UI text.
- No Inter, no serif fonts in the UI.
- No pure black (#000000).
- No neon, glows, gradients or gradient text; no purple-blue "AI" look.
- No more than one accent color (hand colors are functional only).
- No color-only meaning — every color signal also has a letter, icon or pattern.
- No 3-equal-card feature rows.
- No AI copywriting clichés ("Elevate", "Seamless", "Unleash", "Next-Gen") and no cheerleading ("잘했어요!") — use factual copy ("정답 · 0.8초").
- No fabricated metrics or fake stat dashboards. Only numbers the product actually measures (practice minutes, accuracy, measure numbers).
- No generic names ("John Doe", "Acme"). Use real public-domain pieces (e.g. "Minuet in G").
- No spinners, no "scroll to explore", no bouncing chevrons.
- Fingering is always labeled "추천" (recommended), never presented as definitive.
