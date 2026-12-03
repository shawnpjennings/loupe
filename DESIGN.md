# DESIGN.md — Loupe Design Spec

> The Loupe-local authority rule below (live code + this file win) is intentional.

> The working spec for finishing Loupe's UI. This file is the _implemented
> system_: the real tokens, the real class idioms, and a conformance checklist
> to hold remaining pages against. Where any other note disagrees, the live code
> (and this file, kept in sync with it) wins.
>
> Source of truth in code: `client/tailwind.config.ts` (token → class mapping)
> and `client/src/index.css` (CSS variables + component primitives).

## Overview

### 1. North star

**A jeweler's examination table — a precision instrument, not a dashboard.**

- The UI chrome is neutral and **recedes**. The only thing that carries color is
  the user's content (the pasted screenshot on the canvas) and a single accent.
- Dense, technical, monospace-forward. Small type, tight tracking, uppercase
  micro-labels. It should read like a readout, not a marketing page.
- Restraint over decoration. No gradients, no shadows-as-style, no rounded
  pill-everything. Hairline borders and registration marks do the structural work.

If a new screen looks like it could come from a generic Tailwind template, it is
wrong. The instrument identity comes from: monospace data, uppercase tracked
micro-labels, hairline borders, registration corner-marks, and the mustard
drag/drop affordance.

## Colors

### 2. Theming architecture (read this before touching color)

Color is **not** hardcoded. There are **two palettes × two themes = four
skins**, selected by attributes on the root element:

| Attribute      | Values                            |
| -------------- | --------------------------------- |
| `data-theme`   | `dark` (default) · `light`        |
| `data-palette` | `chalkboard` (default) · `carbon` |

Palette display names (from `lib/appearance.ts` — user-facing in Settings) vs.
the attribute id used in CSS/selectors:

| Display name | `data-palette` id | Description (from the picker)                 |
| ------------ | ----------------- | --------------------------------------------- |
| **Chalk**    | `chalkboard`      | Pure black & white — high-contrast instrument |
| **Carbon**   | `carbon`          | Warm neutrals, cream text, mustard accent     |

- **Chalk** (`chalkboard`, default) — pure black/white drafting-board.
  `--shell-fg` is white on `#000`, accent is white. High-contrast, neutral.
- **Carbon** (`carbon`) — the "Neutral Carbon" skin. Warm off-white text on
  near-black, **mustard accent**. Early notes called this palette locked; in the
  shipped app it is one of two, not the only one.

**Never write a raw hex in a component.** Reference tokens so all four skins keep
working. Every color must resolve through a `--shell-*` / `--priority-*` /
`--loupe-*` variable, reachable either as a Tailwind class or `var(--…)`.

#### Token reference (the real values)

Defined in `client/src/index.css`. Surfaced as Tailwind colors in
`client/tailwind.config.ts`.

| CSS variable          | Tailwind class root | Role                                 |
| --------------------- | ------------------- | ------------------------------------ |
| `--shell-void`        | `shell-void`        | Deepest background (behind panels)   |
| `--shell-bg`          | `shell-bg`          | Panel / surface background           |
| `--shell-border`      | `shell-border`      | Strong border / divider              |
| `--shell-border-soft` | `shell-border-soft` | Hairline border (the default border) |
| `--shell-fg`          | `shell-fg`          | Primary text                         |
| `--shell-muted`       | `shell-muted`       | Secondary text                       |
| `--shell-faint`       | `shell-faint`       | Tertiary / disabled text             |
| `--shell-inv`         | `shell-inv`         | Text **on** an accent fill           |
| `--shell-wash`        | `shell-wash`        | Subtle hover/zebra wash (6% fg)      |
| `--loupe-accent`      | `loupe-accent`      | **The one accent** (see §3)          |
| `--loupe-mustard`     | `loupe-mustard`\*   | Always `#c8a44a` — drag/drop only    |

`*` `--loupe-mustard` is used directly via `var(--loupe-mustard)` in CSS (drop
placeholders, resize grips), not as a Tailwind color.

Carbon dark values, for reference: void `#090a0b`, bg `#121416`, float-card bg
`#1c1f23`, border `#525a66`, border-soft `#484f59`, fg `#e8e2d9`, muted
`#8a8f98`, faint `#565c64`, accent `#c8a44a`.

### 3. The accent

There is exactly **one** accent token: `--loupe-accent` (`loupe-accent`). It is
**palette-dependent** — white in chalkboard, mustard (`#c8a44a`) in carbon. Use
it for, and only for:

- active tools / selected state
- primary CTAs
- focus / open state on interactive controls (borders go `loupe-accent` on hover/open)
- the active item in a menu (filled `bg-loupe-accent` + `text-shell-inv`)

Everything else is `shell-*` neutrals. If you find yourself reaching for a second
accent color, stop — the answer is a neutral or a priority dot.

#### The mustard double-duty rule

`#c8a44a` is simultaneously the carbon accent **and** the P2 priority color
**and** the drag-affordance color. They never collide because each appears in a
fixed, distinct shape/context:

- **accent** → fills/strokes/text on interactive elements
- **priority P2** → a small fixed-shape dot/bar only (§4)
- **drag/drop** → resize grips and the drop placeholder (`--loupe-mustard`), only
  while dragging

### 4. Priority & status language

#### Priority — a hot→cool ramp, dots only

Scoped to PRIORITY only. Rendered as a **small fixed-shape filled dot/bar**,
never as text color or background of a large area. Tokens: `priority-critical`
… `priority-low` (Tailwind) / `--priority-*` (CSS).

| Priority    | Token               | Carbon hue                     |
| ----------- | ------------------- | ------------------------------ |
| P0 critical | `priority-critical` | red `#a85858`                  |
| P1 high     | `priority-high`     | orange `#b8763e`               |
| P2 medium   | `priority-medium`   | mustard `#c8a44a`              |
| P3 low      | `priority-low`      | sage `#668c6c`                 |
| P4 backlog  | (none)              | neutral — colorless on purpose |

Desaturated, earthy — instrument readouts, not alert colors. **Pair the red/sage
poles with a glyph or letter** (colorblind safety — Loupe ships public).

#### Status — glyph language, not the priority ramp

Status is **not** colored from the priority ramp. Use the `StatusGlyph`
component (`client/src/components/shared/StatusGlyph.tsx`) — Tabler circle icons
keyed by bead status, colored via `currentColor` / `text-shell-*`. Only
`--status-in-progress` (sage) and `--status-blocked` (red) carry a status tint.

Status marks: `○ open · ◐ in-progress · ● blocked · ✓ closed` (conceptually —
rendered as Tabler icons via `StatusGlyph`, sized via the `size` prop, default 14).

## Typography

### 5. Typography

| Use                         | Family        | Tailwind              |
| --------------------------- | ------------- | --------------------- |
| Data, IDs, paths, controls  | IBM Plex Mono | `font-mono`           |
| Brand / headings / prose UI | Sora          | `font-sans` (default) |

Loupe is mono-forward: `font-mono` dominates real usage (it's an instrument).
Reach for Sora for headings and running prose; reach for mono for anything that
reads as data or a control label.

#### Type scale (what's actually used)

| Size  | Tailwind                  | Where                                       |
| ----- | ------------------------- | ------------------------------------------- |
| 8–9px | `text-[8px]`/`text-[9px]` | micro control labels (sort row, seg labels) |
| 10px  | `text-[10px]`             | control values, dense table cells           |
| 11px  | `text-[11px]`             | secondary dense text                        |
| 12px  | `text-xs`                 | **the workhorse body/label size**           |
| 14px  | `text-sm`                 | comfortable body / form text                |
| 18px  | `text-lg`                 | section headings                            |
| 24px  | `text-2xl`                | rare — page-level title                     |

Default to `text-xs`. Go smaller only for genuine instrument micro-labels.

#### Casing & tracking conventions

- Micro-labels and control chrome are **`uppercase tracking-wider`** (94 / 79
  real uses). Weight `font-bold` (700) on the smallest labels.
- Body / prose stays sentence case, normal tracking.
- Global: `letter-spacing: -0.011em` on body; antialiased.

## Layout

- **Spacing** is the 4px scale. Common: `px-3 py-2`, `gap-2`, `gap-1`/`gap-3`,
  `py-1.5`. Keep it tight — this is a dense UI.

## Elevation & Depth

### Z-index scale (don't fight it)

```
panels at rest ........ 1–4
focused panel ......... 100+
dragging panel ........ 200
hover popouts ......... 400  (incl. SegDropdown menu)
modals / palette ...... 1000
toasts ................ 1100
```

Any new portaled / `position: fixed` overlay MUST be ≥1000, or it renders behind
the last-focused panel.

## Shapes

- **Radius**: `rounded` (default) for most controls; `rounded-lg` for cards;
  cards/panels use 10px (`.float-card`); `rounded-full` only for dots/pills.

## Components

### 6. Layout & component primitives

These are the reusable structural motifs. Prefer composing these over inventing
new chrome.

- **`.float-card`** — the standard raised surface: `1px solid var(--shell-border)`,
  `border-radius: 10px`, `background: var(--shell-bg)`. Panels and chrome cards
  use it. (`carbon`/`light` skins override the card bg to the lighter surface.)
- **Registration marks** (`.reg-tl/.reg-tr/.reg-bl/.reg-br`) — 14px L-shaped
  hairline corner ticks, 18px inset, `--shell-border-soft`. The jeweler motif.
  Use to frame a focused region; decorative, `pointer-events: none`.
- **Panels** (`.shell-panel`, `.panel-grid`) — react-grid-layout draggable/
  resizable panels. Resize affordances appear as **mustard grab-bars on hover**
  (bottom/side edges, corners). Drop target is a 22%-opacity mustard placeholder.
- **SegDropdown** (`.seg-dd`, `client/src/components/shared/`) — the segmented
  instrument widget: an accent-filled `__label` + a `__value` segment (+ optional
  `__arrow`) with an absolutely-positioned `__menu` overlay. 24px tall, mono,
  9–10px uppercase. The signature control idiom.
- **Sort row** (`.sort-row` / `.sort-opt`) — inline one-glyph-per-dimension
  control (`□` hidden col · `■` shown col · `▲`/`▼` sort dir), shapes drawn in
  CSS so all states share height. 8px uppercase mono.
- **Inputs / controls** — inherit Sora (form controls explicitly reset to
  `font-family: inherit`). Borders `shell-border` / `shell-border-soft`, go
  `loupe-accent` on hover/focus/open.
- **Scrollbars** — thin (8px), thumb `--shell-border-soft`, transparent track.
  `.scrollbar-hidden` to hide entirely.

## Do's and Don'ts

### 8. Hard "do not"

- ❌ Raw hex / Tailwind default palette colors (`bg-gray-800`, `text-zinc-400`, …).
  Always tokens.
- ❌ A second accent color. One accent (`loupe-accent`); everything else neutral.
- ❌ Purple gradients, blue/white "dark theme" tints, drop-shadow-as-style.
- ❌ Inter / Roboto / Arial / Plus Jakarta / Outfit. Sora + IBM Plex Mono only.
- ❌ The word "amber". It is **mustard** (`#c8a44a`).
- ❌ Coloring status from the priority ramp, or priority as a large fill.
- ❌ Dark-only styling that breaks the `light` themes.

## Agent Prompt Guide

### 7. Conformance checklist — use this to tighten a page

Run a page against this list. Each ✗ is a fix.

**Color**

- [ ] No raw hex / named colors in the component — every color is a `shell-*` /
      `priority-*` / `loupe-*` token (class or `var(--…)`).
- [ ] Page renders correctly in all four skins (toggle `data-theme` ×
      `data-palette`). No skin shows invisible text or a hardcoded dark-only color.
- [ ] Accent (`loupe-accent`) appears only on active/selected/CTA/focus — not as
      decoration.
- [ ] Priority shown only as a fixed-shape dot/bar; red & sage poles paired with a
      glyph/letter. Status uses `StatusGlyph`, not the priority ramp.

**Type**

- [ ] Data / IDs / paths / control labels are `font-mono`; prose is Sora.
- [ ] Sizes come from the scale (default `text-xs`); no stray `text-base`/`text-lg`
      where dense `text-xs` belongs.
- [ ] Micro-labels are `uppercase tracking-wider` (+ `font-bold` at 8–10px).

**Structure**

- [ ] Raised surfaces use `.float-card` (or its tokens), not ad-hoc borders.
- [ ] Borders are hairline `shell-border-soft`; strong dividers `shell-border`.
- [ ] Hover/zebra uses `bg-shell-wash`, not a hardcoded translucent value.
- [ ] Spacing on the 4px scale; radii from §6; nothing pill-rounded that isn't a dot.
- [ ] Any new overlay respects the z-index scale (≥1000 if portaled/fixed).

**Instrument feel**

- [ ] Could this screen come from a generic template? If yes, it's not done —
      add the instrument cues (mono data, tracked uppercase labels, hairlines,
      reg-marks where a region needs framing).
