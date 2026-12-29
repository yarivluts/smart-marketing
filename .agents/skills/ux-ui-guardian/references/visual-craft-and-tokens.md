# Visual Craft, Design Tokens & Anti-Generic Rules

Code-verifiable Do / Don't rules distilled from Vercel Web Interface Guidelines, Anthropic `frontend-design`, and Material Design 3 (Layout & Typography).

---

## 1. Design Tokens & Surface System

- **Do**: Define a compact base palette of 4–6 semantic CSS custom properties (`--color-surface`, `--color-surface-elevated`, `--color-ink`, `--color-ink-muted`, `--color-border`, `--color-accent`) at `:root` / theme scope and reference tokens everywhere instead of raw hex values.
- **Do**: Enforce an 8px baseline spacing scale (`4px`, `8px`, `16px`, `24px`, `32px`, `48px` tokens; Material 3 `space100 = 8dp`).
- **Do**: Maintain hue consistency on non-neutral backgrounds—tint borders, shadows, and muted text toward the surface hue rather than pure grey.
- **Do**: Pair crisp semi-transparent borders (`1px solid rgba(...)`) with at least 2 shadow layers (ambient + direct key light) on elevated surfaces (`popover`, `dialog`, `menu`).
- **Do**: Enforce concentric corner nesting: `R_outer = R_inner + padding` (or `R_inner <= R_outer`) so curved borders align visually.
- **Do**: Declare `color-scheme: dark` on `<html>` for dark themes, set `<meta name="theme-color">` to match the page background, and explicitly set `background-color` and `color` on native `<select>` elements (fixes unreadable Windows dark-mode dropdowns).
- **Don't**: Hardcode raw hex/rgba colors inline across components, use a uniform `box-shadow: 0 2px 8px rgba(0,0,0,0.1)` across every card, or write conflicting element/class margin selectors (e.g., `.section` vs `.cta`) that cancel section spacing.
- **Don't**: Fade dark surfaces with CSS `mask-image` gradients prone to banding—use layered background gradients/images or solid surface stops instead.

## 2. Typographic Hierarchy & Micro-Typography

- **Do**: Commit to 1 typeface family (or 2 clearly distinct families) mapped to explicit functional roles (`Display`, `Headline`, `Title`, `Body`, `Label`), keeping `<= 3` font sizes and `<= 2` weights per card/component.
- **Do**: Constrain body prose measure to `45–75ch` (`< 80ch` max); apply `line-height: 1.55–1.65` for serif body text and `1.45–1.55` for sans-serif; set `text-wrap: balance` on headings and `text-wrap: pretty` on paragraphs.
- **Do**: Use proper typographic glyphs: true ellipsis `…` (not `...`), curly quotes `“` `”` in UI prose (not straight `"`), non-breaking spaces `&nbsp;` for glued pairs (`10&nbsp;MB`, `⌘&nbsp;K`, brand names), and `font-variant-numeric: tabular-nums` on all numeric columns, prices, counters, and KPIs.
- **Do**: Preload critical web fonts (`<link rel="preload" as="font">` with `font-display: swap`), subset via `unicode-range`, and set `scroll-margin-top` on anchored headings so sticky headers never cover jump targets.
- **Don't**: Highlight a single random word in a headline with italic/color as a default ornament, stamp tracked-out ALL-CAPS eyebrow labels above every heading, add numbered markers (`01 / 02 / 03`) to non-sequential content, or use monospace fonts purely as decorative labels.

## 3. Optical Alignment & Icon-Text Lockups

- **Do**: Apply `±1px` optical nudges where perception beats geometric centering (e.g., play triangles shifted `1–2px` toward apex, chevrons aligned to text x-height/cap-height).
- **Do**: Balance visual weight in icon + text lockups: match icon `stroke-width` to adjacent font weight (`1.5–1.75px` next to `400`, `2px` next to `500–600`) and keep icons inside solid buttons at full `currentColor` contrast.
- **Do**: Align every element deliberately to a visible grid column, baseline, container edge, or optical center; ensure interactive states (`:hover`, `:active`, `:focus-visible`) increase contrast over the rest state and meet WCAG AA (`>= 4.5:1` text, `>= 3:1` UI) / APCA perceptual contrast.
- **Don't**: Pair hairline `1px` icons with bold headings, dim solid-button icons with muted opacity, or measure layout in JS render paths (`getBoundingClientRect`, `offsetWidth`) when CSS flex/grid intrinsic sizing works.

## 4. Controlled, GPU-Safe Motion

- **Do**: Animate only compositor properties (`transform`, `opacity`), preferring CSS transitions/animations > Web Animations API > JS motion libraries; always list properties explicitly (e.g., `transition: transform 180ms cubic-bezier(0.2, 0, 0, 1), opacity 180ms ease`).
- **Do**: Anchor `transform-origin` to the physical trigger edge; for SVG elements, wrap animated shapes in `<g>` with `transform-box: fill-box; transform-origin: center` (prevents Safari origin miscalculation).
- **Do**: Spend non-user-triggered motion on at most **one** orchestrated focal reveal; keep every interactive animation interruptible mid-flight.
- **Do**: Scale text via a wrapper element (or promote with `will-change: transform`) to avoid anti-aliasing snap; honor `@media (prefers-reduced-motion: reduce)` by disabling non-essential transitions and stopping decorative loops; provide pause/stop/hide controls for any autoplay motion `> 5s`.
- **Do**: Prefer `<video autoplay muted loop playsinline>` (with still fallback and H.264 `<picture>` source where appropriate) over heavy animated GIFs.
- **Don't**: Use `transition: all`, animate layout-triggering properties (`width`, `height`, `top`, `left`, `margin`), or scatter generic fade-and-slide-up entrances across every scroll section and hover lift on every card.

## 5. Preventing Generic "AI Slop" Aesthetics

- **Do**: Ground palette, typography, hero treatment, and copy in the product's actual domain; spend visual boldness in **one** memorable focal element and keep surrounding chrome disciplined ("remove one accessory before leaving").
- **Do**: Run a pre-code check against these 5 common AI defaults—if an unconstrained design choice matches any of them, revise it before coding:
  1. Warm cream (`#F4F1EA`) + high-contrast serif display + terracotta/clay accent (`#D97757`).
  2. Near-black (`#0B0B0B` / `#111`) + single bright acid-green or vermilion accent.
  3. Unprompted broadsheet hairline grid with `0px` radii and dense newspaper columns.
  4. Uniform SaaS-card kit: identical rounded cards, single border-radius across all hierarchy levels, identical soft grey drop-shadows, and decorative gradient washes.
  5. Template chrome: ALL-CAPS eyebrow labels above every heading, `A · B · C` middot meta strings, `WORD — fragment` em-dash labels, or `→` appended to every button/link.
- **Don't**: Override an explicit user/brand brief that specifically asks for one of these styles (the brief always wins), ship placeholder copy (`Lorem ipsum`, `John Doe`, `test@test.com`), or put decorative emojis inside production buttons, nav items, or headings.
