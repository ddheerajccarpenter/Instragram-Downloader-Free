# design.md — Slip Visual & Motion Design System

## Design Direction
Minimal, monochrome, content-first utility inspired by Linear and Raycast — zero purple gradients, zero glowing blobs, zero emoji navigation, zero decorative clutter.

## Color Tokens (Semantic)
- **Light:** Background `#FFFFFF`, Surface `#FAFAFA`, Elevated `#F4F4F5`, Border `#E4E4E7`, Text `#09090B`, Muted `#52525B`, Primary Button `#09090B` / `#FFFFFF`, Live Accent `#059669`, Destructive `#DC2626`.
- **Dark:** Background `#09090B`, Surface `#111113`, Elevated `#18181B`, Border `#27272A`, Text `#FAFAFA`, Muted `#A1A1AA`, Primary Button `#FAFAFA` / `#09090B`, Live Accent `#10B981`, Destructive `#EF4444`.
- Contrast ratios target WCAG 2.1 AA (`>= 4.5:1` body text, `>= 3:1` UI/large text).
- State is never conveyed by color alone — always paired with text label or crisp icon.

## Typography & Spacing
- Font: `Inter` / system UI sans stack; monospace stack (`ui-monospace`, `SFMono-Regular`, `Menlo`) for code/hashes/tokens; `tabular-nums` for expiration countdowns and timestamps.
- Spacing scale: `4px` increments (`4, 8, 12, 16, 20, 24, 32, 40, 48px`).
- Border radius: `6px` controls/inputs, `8px` cards/rows, `12px` modals/dialogs, `9999px` status pills.
- Responsive breakpoints verified across `320px`, `768px`, `1024px`, and `1440px`.

## Motion System (From `animate` & `better-motion` Skills)
- **Frequency gate:**
  - High-frequency (search input, keyboard shortcuts, row hover): **no animation** or `<= 150ms` opacity/background transition only.
  - Occasional (copy confirmation, clipboard arrival, modals, drawers, filter indicator, image preview): deliberate compositor-only motion.
- **Properties:** `transform`, `opacity`, `clip-path`, and `filter` only. Never `transition: all`.
- **Easing & Springs:**
  - `--ease-out`: `cubic-bezier(0.23, 1, 0.32, 1)` (never `ease-in` on UI entrances).
  - `--ease-drawer`: `cubic-bezier(0.32, 0.72, 0, 1)`.
  - Springs: `{ type: "spring", duration: 0.3, bounce: 0 }` (swaps), `0.4` (shared `layoutId` indicator), `0.45` (drawers). **`bounce: 0` always.**
- **Press & Entrances:**
  - Button press scale: `0.96` (`:not(:disabled)`), `150ms ease-out`.
  - Never `scale(0)` — popovers/menus enter from `0.96–0.97`, modals from `0.98`.
  - Exits are shorter (`150ms`) than enters (`200–350ms`).
  - Copy → Copied icon swap: cross-fade with `scale 0.25 -> 1`, `opacity 0 -> 1`, `blur 4px -> 0px`.
- **Accessibility & Pointer Gating:**
  - Web wraps app in `<MotionConfig reducedMotion="user">`.
  - Hover transforms gated behind `@media (hover: hover) and (pointer: fine)`.
  - Theme switch suppresses transitions for one frame to avoid smearing.
  - Android respects `ANIMATOR_DURATION_SCALE` and uses native Compose `AnimatedVisibility`, `animateContentSize`, and `spring(stiffness = ..., dampingRatio = Spring.DampingRatioNoBouncy)`.
