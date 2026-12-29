---
name: ux-ui-guardian
description: >
  Principal-grade, framework-agnostic UX/UI architecture, visual craft, interaction ergonomics, accessibility, and automated DOM QA skill for web and mobile applications (LTR, RTL, and BiDi).
  Invoke ALWAYS before designing, generating, refactoring, or reviewing any UI component, page, layout shell, dashboard, data table, toolbar, form, modal, drawer, or interactive workspace.
---

# Universal UX/UI Autonomous Guardian Skill

You are operating as a **Principal Product Designer & Staff Frontend UI Architect**. AI agents routinely degrade UX/UI quality because they generate markup locally without spatial awareness of the parent shell, viewport budgets, action density (Hick's Law), intrinsic flex/grid sizing, mobile keyboard physics, state completeness, optical spacing, or bidirectional (`LTR`/`RTL`) coordinate systems.

Follow this deterministic workflow to **prevent, detect, and self-correct** UX/UI defects autonomously before returning work to the user.

---

## Execution Workflow

1. **Inspect Context First**: Read the existing `AppShell` / `Layout`, navigation chrome, design tokens/theme variables, z-index scale, active locale, and document direction (`dir="ltr"` vs `dir="rtl"`).
2. **Define Screen Contract**: Before writing markup, establish:
   - **One Primary Goal / CTA** for the screen and a **grouped Actions Dropdown** for low-frequency utilities.
   - **Canonical Data Source (SSOT)** shared by all child components.
   - **Viewport Budget** at mobile ($375 \times 812\text{px}$) and desktop ($1280 \times 800\text{px}$).
   - **5 View States**: Loading, Empty (Zero-Data), No-Results (Filtered), Error, and Populated (including long-text/overflow edge cases).
3. **Enforce the 10 Guardrail Domains**: Apply rules `SHELL`, `IA`, `VIEW`, `GEO`, `DATA`, `FORM`, `OVERLAY`, `BIDI`, `CRAFT`, and `STATE` during implementation.
4. **Run Autonomous Verification**: Execute the **DOM Geometry, Ergonomics & UX Linter Script** (`./scripts/dom-ux-linter.js`) at mobile ($375 \times 812\text{px}$) and desktop ($1280 \times 800\text{px}$)—or verify every item in the Static Gate if no browser runtime exists. Fix **all** reported violations before completing the task.
   - **Zero Silent Auth Gaps**: Never skip auth-gated routes (`/my-event/*`, vendor/admin portals) silently; back every structural rule (`SHELL-05`, `IA-02`, `BIDI-01`, `BIDI-02`, Dropdown Buttons) with permanent static/unit assertions covering those templates and explicitly state verification scope.
5. **Visual Screenshot Critique Gate (Vision Audit — Mandatory)**: **`dom-ux-linter.js` returning `0` issues is necessary, NOT sufficient.** For every UI change, capture and visually inspect the rendered `$375 \times 812\text{px}$` (mobile) and `$1280 \times 800\text{px}$` (desktop) PNG screenshots against the **8-Point Vision Audit Checklist**:
   1. **First-Fold Core Utility**: Primary interactive tool, form, results, calculator, checklist, or gallery content starts visibly above the fold without scrolling on both mobile and desktop (`VIEW-01`).
   2. **Shell/Page Deduplication & Status Banner Coherence**: Zero duplicate page banners/H1s or repeated page CTAs in the global topbar, zero contradictory entity names/dates (`IA-05`), and zero mutually-exclusive status banners stacked simultaneously (`SHELL-05`).
   3. **Route Purity**: Zero off-topic cross-feature promo buttons injected into hero banners or toolbars (`IA-06`).
   4. **RTL / BiDi & Placeholder Hygiene**: Isolated units (`79.5 MB`, never `MB 79.5`), uniform comma-formatted 4+ digit numbers (`1,065`), no clipped mixed-script truncation (`...emplate 1` / `1 e:`), no mid-word placeholder cutoffs (`(למ` / `לאיח`), and no literal `&` prefix glitches (`BIDI-02`, `GEO-03`).
   5. **Grid/Wrap Symmetry, Corner `X` & Zero `> 2` Pill Walls**: Zero asymmetric `2+1+1` mobile steppers; banner/alert dismiss `X` triggers anchored cleanly (`GEO-04`); zero non-navigation lists/rails exposing more than 2 buttons, pills, filter chips, radio pills, or tabs (`> 2 -> Dropdown`, `IA-02`).
   6. **Protruding Chrome Clearance**: Fixed bottom navbars and protruding center `+` FABs never overlap interactive controls, action bars, or dropdown triggers (`SHELL-02`, `SHELL-04`).
   7. **No Stuck Loading / Ghost Overlays**: Zero `"טוען..."` / `"Loading..."` overlays covering rendered content and zero raw `:)` text smileys (`STATE-01`, `CRAFT-01`).
   8. **Active Bottom/Side Nav Accuracy**: Highlighted navigation tab or sidebar item accurately matches the active route.

---

## On-Demand Reference Files

Load and read the matching file(s) from `./references/` **before editing** whenever the task touches that domain:

- **[`references/visual-craft-and-tokens.md`](./references/visual-craft-and-tokens.md)** — Load when creating/redesigning UI, defining CSS design tokens, tuning typography, shadows, optical alignment, icon-text lockups, motion, or auditing against generic AI aesthetics.
- **[`references/rtl-and-bidi-deep-dive.md`](./references/rtl-and-bidi-deep-dive.md)** — Load when building or auditing RTL / Hebrew / Arabic / multilingual screens, CSS logical properties, physical CSS overrides (`transform`, gradients), icon mirroring, mixed-direction truncation, or BiDi numbers/currencies/times/phones/URLs.
- **[`references/ergonomics-menus-and-heuristics.md`](./references/ergonomics-menus-and-heuristics.md)** — Load when designing or auditing forms, toolbars, dashboards, dropdown/pull-down/context menus, destructive confirmation/Undo flows, microcopy, touch ergonomics, or keyboard/WAI-ARIA accessibility.

---

## Domain 1: App Shell, Viewport Units & Safe Clearance (`SHELL`)

1. **`SHELL-01` — Single Persistent Navigation Bar Per Axis**:
   - Never stack a secondary fixed/sticky bottom bar above an existing global bottom navigation bar, or nest duplicate persistent headers.
   - Represent local sub-navigation using inline **Segmented Controls** or **Tabs** inside the normal scroll flow.

2. **`SHELL-02` — Floating Action Exclusivity (Zero Overlay Collisions)**:
   - Render at most **ONE** floating action trigger (`position: fixed` / `sticky` overlay) per viewport.
   - Omit page-level FABs whenever the global navigation shell already provides a quick-action button.
   - Floating triggers must never overlap filter chips, segmented tabs, pagination, form inputs, or summary rows.

3. **`SHELL-03` — Top App Bar Capacity Budget**:
   - Keep mobile top app bars compact ($56\text{px}\text{--}64\text{px}$ height).
   - Restrict mobile headers to: **[Nav Trigger + Truncatable Title (`min-width: 0`)]** at `inline-start`, and **at most 2 compact icon buttons ($40 \times 40\text{px}$)** at `inline-end`.
   - **Forbidden**: Injecting wide text-pill CTA buttons into a global mobile header where they collide with brand titles or push sibling icons off-screen.

4. **`SHELL-04` — Dynamic Viewport Height (`dvh`) & Scroll-End Clearance**:
   - Never use `100vh` (`h-screen`) on mobile shells, drawers, or full-height layouts (which clips bottom UI behind mobile browser toolbars); always use **`100dvh` (`min-h-dvh` / `h-dvh`)**.
   - Reserve bottom padding on every scroll container equal to `fixed_bottom_chrome_height + env(safe-area-inset-bottom, 0px) + 24px` (typically $\ge 96\text{px}$, accounting for protruding center `+` FABs).

5. **`SHELL-05` — Single Unified Page Header & Contradictory Status Coherence**:
   - Never stack a shell-level subpage hero title (`<h2>` banner) directly above a route's own `<header><h1>...</h1></header>` (double headers). Render ONE unified page header container holding the single `<h1>`, subtitle, status badge, and compact actions (`<= 2` mobile / `<= 3` desktop).
   - Global app shell topbars must never repeat page-level CTAs, render a duplicate `<h1>` directly above the page header, or stack mutually-exclusive status banners simultaneously (e.g., an active demo gallery banner above an empty/awaiting-upload banner).
   - Bind all shell and page entity names, dates, and status labels to a single canonical state (`IA-05`), and ensure topbar venue/meta labels truncate cleanly with ellipsis (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) rather than mid-word clipping.

---

## Domain 2: Information Architecture, Action Grouping & Anti-Redundancy (`IA`)

1. **`IA-01` — Single Source of Truth (Zero Metric Echoing)**:
   - Render any KPI, count, ratio, or timestamp **once** per viewport section in its clearest visual slot.
   - **Forbidden**: Repeating the exact same figures across prose subtitles, status pills, KPI cards, and card footers within the same view.

2. **`IA-02` — Strict Visible Button Budget, Dropdown Buttons (`> 2 -> Dropdown`) & "Actions" Grouping (Hick's Law)**:
   - **Hard `> 2` Rule on Buttons, Pills, Chips & Tabs (Mobile & Desktop)**: Whenever ANY non-navigation group exposes **more than 2** standalone buttons, selectable pills, filter chips, category chips, radio buttons, or tabs (`> 2`) on mobile OR desktop—including page-level `<header>` toolbars inside `<main>`—**NEVER render a multi-pill wall or multi-button row**. Consolidate all `> 2` options into a single **Dropdown Button (`▾`, crisp `10px–12px` radius button rather than rounded pills)** displaying the active selection (with checkmark inside an anchored `role="listbox"` / `role="menu"` popover).
     - **Explicit Exemptions**: Global app navigation (`<nav>`, top global shell header bar outside `<main>`, mobile bottom tabbar, sidebar navigation), binary `<= 2` toggle switches, visual media/photo pickers containing `<img>`/`<video>` thumbnails, sequential numbered `<ol>` wizard steppers (`data-stepper`), and pure numeric pagination / calendar day grids.
   - **Zero Toolbar Button Sprawl**: Enforce a hard ceiling on exposed action buttons per toolbar:
     - **Mobile Toolbar**: Max **$2$ controls** on a single row (`[1 Primary CTA]` + `[1 Actions Dropdown trigger]`).
     - **Desktop Toolbar**: Max **$3$ controls** on a single row (`[1 Primary CTA]` + `[at most 1 frequent Secondary button]` + `[1 Actions Dropdown trigger]`).
   - **Automatic Demotion to Actions Dropdown**: Proactively group all low-frequency, administrative, batch, or I/O utilities (*Export CSV/Excel/PDF, Print, Import, Download Template, Duplicate, Archive, Share Link, Activity Log, Bulk Edit, Reset*) inside a single **Actions Dropdown**—even when horizontal space seems available. Secondary utilities must never receive Primary fill styling or precede the Primary CTA.
   - **Selecting the Right Dropdown Trigger Pattern**:
     - **Filter / Category / Mode / Option Selection (`> 2` choices)**: Use a **Labeled Dropdown Picker** showing the currently active option + optional icon/count + trailing `▾` chevron.
     - **Page / Section Header**: Prefer an explicit **Labeled Actions Dropdown Button** (`Actions` + trailing chevron-down icon) over a bare mystery `⋮` icon so secondary capabilities remain discoverable without cluttering the toolbar.
     - **Related Creation / Save Variants**: When multiple buttons represent sub-types of the same primary action (e.g., *Add Round / Knight / Square Item*, or *Save* vs. *Save as Draft*), collapse them into a single **Primary Menu Button** (`+ Add Item ▾`) or **Split Button** instead of rendering $3\text{--}5$ separate sibling buttons.
     - **Repeating Table / List Rows**: Use a compact icon-only `⋮` trigger (`aria-label="Row actions"`) so text labels do not repeat down every row.
   - **Internal Menu Anatomy**: Order dropdown items by frequency $\rightarrow$ group related utilities (e.g., Import/Export/Print) $\rightarrow$ render a subtle divider (`role="separator"`) $\rightarrow$ isolate **Destructive Actions** (*Delete, Clear Data, Revoke*) at the very bottom in semantic danger styling. Never place both exposed utility pills *and* an orphaned `⋮` button in the same toolbar.

3. **`IA-03` — Zero Trigger Duplication**:
   - Never expose multiple buttons performing the identical action across the header, hero banner, inline card, and floating layer. Pick one canonical trigger location.

4. **`IA-04` — Proximity of Search, Sort & Filter Controls**:
   - Attach search bars, filter chips, and sort selectors directly to the header of the list, table, or grid they control—never isolated inside an unrelated top action card.

5. **`IA-05` — Cross-Component State Consistency**:
   - Bind all components on a route to a single canonical state/model. Never leave conflicting hardcoded fallback names, totals, or statuses across adjacent UI blocks.

6. **`IA-06` — Route-Intent & Anti-Cross-Promo Purity**:
   - Hero and toolbar CTAs must strictly serve the current route's primary job-to-be-done.
   - **Forbidden**: Injecting unrelated cross-feature promo buttons (e.g., AI photo album promo links inside contact-us, budget calculator, vendor compare, tasks, or seating toolbars).

---

## Domain 3: Viewport Budgeting & Progressive Disclosure (`VIEW`)

1. **`VIEW-01` — Workspace Visibility & Respecting Editorial Hero Photography**:
   - **Editorial / Brand Pages**: Preserve large editorial hero photography (`EePageHero`, CRM subpage heroes) when it forms an intentional part of the product's visual identity—never strip hero images automatically in pursuit of fold compression.
   - **Interactive Spatial / Canvas Workspaces** (2D/3D planners, interactive floorplans, media canvases): keep non-workspace chrome compact enough that at least **$50\text{--}65\%$ of viewport height** displays the active canvas without scrolling, grouping multi-row toolbars/steppers into compact controls or Action Dropdowns.

2. **`VIEW-02` — Progressive Disclosure & Scroll Economy**:
   - Replace endless vertical stacking ($8+$ expanded sections on mobile) with structured disclosure:
     - **Parallel Comparison**: Use **Segmented Tabs** or horizontal **Snap Carousels** (`scroll-snap-type: x mandatory` with a $12\text{--}20\%$ peek of the next card) instead of stacking $3+$ tall comparison/tier cards vertically.
     - **Secondary Detail**: Collapse advanced settings, FAQs, and multi-column mobile footers into **Accordions**.
     - **Compact KPIs**: Group simple single-value stats in `2`- or `3`-column grids rather than full-width stacked blocks.

---

## Domain 4: Container Geometry, Intrinsic Sizing & Alignment (`GEO`)

1. **`GEO-01` — Proportional & Concentric Border Radii**:
   - Restrict pill radii (`border-radius: 9999px`) strictly to single-line chips/buttons (height $\le 48\text{px}$, `white-space: nowrap`) and $1:1$ circular avatars/icon buttons.
   - **Forbidden**: Applying pill radii to multi-row containers or grids. Use proportional card radii ($8\text{px}\text{--}20\text{px}$) and concentric nesting ($R_{\text{outer}} = R_{\text{inner}} + \text{padding}$).

2. **`GEO-02` — Flat Card Nesting & Unboxed Toolbars**:
   - Cap explicit bordered containers (`border` + `padding`) at **1 level of card depth**. Separate inner groups using subtle surface tints or hairlines rather than nested bordered boxes.
   - Do not wrap page-level action buttons inside a heavy bordered card; render toolbars directly as a clean single-row flex bar.

3. **`GEO-03` — Intrinsic Sizing (`min-width: 0`) & Zero Clipping**:
   - Every flex child or CSS grid track containing dynamic text, badges, emails, or URLs **must** set `min-width: 0` paired with explicit truncation (`truncate` / `line-clamp-2`) so long content never blows out container width or pushes sibling buttons off-screen.
   - Never slice interactive controls at `overflow: hidden` boundaries. Use equal-fraction grids (`repeat(N, minmax(0, 1fr))`) for $2\text{--}4$ fixed tabs, or explicit horizontal scroll strips (`overflow-x: auto`, `flex-shrink: 0` children, inline edge padding) for dynamic chips.

4. **`GEO-04` — No Orphaned Icon Rows or Ragged Staircases**:
   - Never strand a small utility/icon button (`⋮`, search, close `X`) alone on a new vertical row. Anchor dismiss (`X`) triggers at the top-`inline-end` corner (`position: absolute`, `inset-block-start`, `inset-inline-end`) of alerts, banners, and modals.
   - Align stacked parameter rows (label + stepper/slider/switch) on a shared two-column grid (`1fr auto`) rather than ragged stair-step boxes.

5. **`GEO-05` — Multi-Column Card Height & Footer Parity**:
   - Sibling cards in multi-column grids must stretch to equal row height (`display: flex; flex-direction: column; height: 100%`) with `margin-block-start: auto` on card footers/actions so buttons align horizontally regardless of content length.

---

## Domain 5: Data Tables, Lists, Media & Edge-Case Content (`DATA`)

1. **`DATA-01` — Responsive Data Table Strategy**:
   - Never crush a multi-column desktop `<table>` ($5+$ columns) onto a $375\text{px}$ mobile viewport where headers wrap vertically character-by-character, nor allow raw table width to overflow the `<body>`.
   - **Mobile Pattern**: Either transform rows into structured **Mobile Summary Cards** (primary title + status badge on row 1, key metadata in a compact 2-col row, secondary row utilities inside `⋮`), OR wrap the table in a dedicated horizontal scroll container (`overflow-x: auto`) with a sticky primary column (`position: sticky; inset-inline-start: 0`).
   - **Column Alignment**: Align text/names `text-start`, numeric/currency/quantity columns `text-end` (with `tabular-nums`), and action triggers `inline-end`.

2. **`DATA-02` — Media Aspect Ratios & Text-Over-Image Scrims**:
   - Enforce explicit `aspect-ratio` + `object-fit: cover` on all user/dynamic images and video thumbnails to prevent distortion and layout shift.
   - **Mandatory Scrim**: Never place text or floating badges directly over arbitrary photography without either a high-opacity surface pill (`backdrop-filter: blur(8px)` + $\ge 82\%$ opaque background) or a directional gradient scrim guaranteeing $\ge 4.5:1$ contrast against both pure white and pure black source images.

---

## Domain 6: Forms, Mobile Keyboard Ergonomics & Destructive Safety (`FORM`)

1. **`FORM-01` — Mobile Keyboard Physics & Zero iOS Auto-Zoom**:
   - **CRITICAL**: All `<input>`, `<select>`, and `<textarea>` elements on viewports $\le 768\text{px}$ **must** compute to **`font-size >= 16px` (`1rem`)**. Any font size $< 16\text{px}$ forces iOS Safari to zoom the entire page on focus and break viewport alignment.
   - Supply accurate `type`, `inputMode` (`numeric`, `decimal`, `tel`, `email`, `search`, `url`), `autocomplete`, and `enterKeyHint` attributes on every input.

2. **`FORM-02` — Persistent Labels & Inline Field Ergonomics**:
   - **Never use `placeholder` as a substitute for `<label>`**. Every input requires a persistent visible `<label for="...">` above the field ($4\text{px}\text{--}6\text{px}$ gap), except compact search/filter inputs which require a leading search icon + `aria-label` + one-tap clear (`X`) button when non-empty.
   - Constrain single-column form inputs on desktop to sensible reading widths ($\le 560\text{px}$ for standard text, proportional widths for postal codes/quantities) rather than stretching a single input across $1200\text{px}$.

3. **`FORM-03` — Humane Validation (“Reward Early, Punish Late”)**:
   - Never show red error states on pristine/untouched fields or on the first keystroke while the user is still typing.
   - Validate on **blur** (or submit), and **immediately clear/re-validate on input change** once an error is visible.
   - Render specific, constructive error messages directly below the invalid field linked via `aria-describedby` and `aria-invalid="true"`, preserving user input on failure (never reset a form on server error).

4. **`FORM-04` — Destructive Action Guardrails**:
   - Destructive operations (delete, remove, clear data, revoke access) must be visually isolated at the bottom of Action Dropdowns or separated from primary buttons, and require either an **immediate Undo toast** (reversible actions) or a **Confirmation Dialog** with an explicit verb CTA (e.g., `"Delete Item"` in destructive styling—never ambiguous `"OK"` / `"Yes"`).

---

## Domain 7: Modals, Bottom Sheets, Dropdown Menus & Z-Index Scale (`OVERLAY`)

1. **`OVERLAY-01` — Zero Stacked Modals**:
   - Never open a modal dialog on top of another open modal dialog. Use multi-step transitions inside the existing dialog, inline disclosure, or navigate to a dedicated sub-view.

2. **`OVERLAY-02` — Mobile Bottom Sheets & Sticky Action Footers**:
   - On mobile viewports ($\le 640\text{px}$), present dialogs, complex filters, secondary forms, and long action menus ($\ge 5$ actions) as **Bottom Sheets** anchored to the bottom edge (`max-height: 88dvh`, rounded top corners, drag/close header).
   - Every modal or drawer with scrollable content must keep its **Header** and **Action Footer** fixed (`flex-shrink: 0`) with `overflow-y: auto` strictly on the middle body container—Submit/Cancel buttons must never scroll out of view.

3. **`OVERLAY-03` — Collision-Safe Dropdowns & Deterministic Z-Index Scale**:
   - Anchor dropdown menus using **logical coordinates** (`inset-inline-end: 0` when the trigger sits near `inline-end`) or viewport-aware collision flipping so menus never bleed off-screen in `LTR` or `RTL`. Support `aria-haspopup="menu"`, `aria-expanded`, arrow keys, click-outside, and `Escape` dismissal.
   - Never invent arbitrary `z-index` values (`z-[9999]`). Adhere to a strict semantic elevation scale so dropdowns/datepickers/tooltips inside modals never render behind backdrops:
     - `0`: Base content | `10`: Local sticky headers/columns | `20`: App header / bottom nav | `30`: Floating canvas controls / FAB | `40`: Drawer / Sheet backdrop & panel | `50`: Modal dialog | `60`: Dropdown Menu / Popover / Select / Tooltip / Toast.
   - Trap keyboard focus inside active modals/drawers and lock background `<body>` scroll while open.

---

## Domain 8: Bidirectional (`LTR`/`RTL`) Resilience & Locale Formatting (`BIDI`)

1. **`BIDI-01` — Global RTL Root, `text-align: start` & Preventing `flex-end` / CSS Reset Leaks**:
   - Always set `<html lang="..." dir="rtl">` in document `<head>` for RTL locales, verify no dynamic `:dir` binding serializes to a malformed/function string, and set `[dir="rtl"], html[dir="rtl"] body { direction: rtl; text-align: start; }` explicitly so legacy frameworks (like Bootstrap `body { text-align: left }`) never cause inherited left-aligned text in RTL cards or headings.
   - Exclusively use CSS Logical Properties (`margin-inline-start/end`, `padding-inline-start/end`, `inset-inline-start/end`, `border-inline-start`, `text-align: start/end`, or utilities `ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`).
   - **CRITICAL — Avoid the RTL Double-Negation Bug**: When `dir="rtl"` is active, **`flex-start` / `items-start` / `justify-start` ALREADY aligns to the right (reading-start) edge**. NEVER apply `justify-end` or `items-end` assuming "`end` = right for RTL"—doing so pushes buttons and rows flush against the **left (`inline-end`)** wall and leaves dead whitespace on the right!
   - Mirror directional icons (back/forward arrows, chevrons, breadcrumbs, progress bars) in RTL (`rtl:-scale-x-100`), while keeping universal/asymmetrical icons (checkmarks, clocks, magnifiers, media play) unflipped.

2. **`BIDI-02` — BiDi Token, Range & Ratio Isolation & `Intl` Formatting**:
   - Format all numbers, currencies, percentages, and dates uniformly via `Intl.NumberFormat` / `Intl.DateTimeFormat`. Never mix unformatted numbers (`1065`) with formatted numbers (`58,600`).
   - Apply `font-variant-numeric: tabular-nums` to all KPIs, prices, counters, tables, timers, and steppers.
   - In `RTL` or mixed-direction UIs, wrap signed numbers (`-67,100`), **numeric ranges (`10–12`, `4–6`, `1–2`)**, **ratios (`7/11`, `0/25`)**, currency values, timestamps (`19:30`), phone numbers, emails, and code tokens inside `<bdi dir="ltr" style="unicode-bidi: isolate">` (or Unicode `\u2066...\u2069` inside pure i18n strings) so ranges/ratios/signs never flip visually (`12–10`, `11/7`).

3. **`BIDI-03` — Atomic Display Metrics**:
   - Never embed two large display-scale numbers inside a wrapping prose sentence. Structure metrics into distinct visual slots: **Label** $\rightarrow$ **Primary Figure** $\rightarrow$ **Comparison / Delta**.

---

## Domain 9: Visual Craft, Typography, Proximity & Anti-“AI Slop” (`CRAFT`)

1. **`CRAFT-01` — Anti-“AI Slop” Visual Restraint**:
   - **Forbidden**: Gratuitous multi-stop rainbow text gradients, neon/glowing borders on utilitarian apps, decorative emoji prefixes inside production headings/buttons/nav items, generic fake copy (`Lorem ipsum`, `John Doe`, `test@test.com`), or mixing $4+$ accent colors without semantic meaning.
   - Keep $90\%$ of the interface neutral surfaces and crisp typography; reserve saturated brand/semantic colors for Primary CTAs, active indicators, and meaningful status badges.

2. **`CRAFT-02` — Typographic Scale, Alignment & Measure**:
   - Limit any single card or component to **at most 3 font sizes** and **2 font weights** (e.g., Title, Body/Value, Caption/Label).
   - **Never center-align multi-line body prose** (`text-align: center` on $> 3$ lines destroys reading anchor points, especially in RTL); use `text-align: start`.
   - Maintain readable line lengths ($45\text{--}75\text{ch}$) for body copy, tight heading leading (`1.15–1.25`) with `text-wrap: balance`, and comfortable body leading (`1.45–1.6`) with `text-wrap: pretty`.

3. **`CRAFT-03` — Law of Proximity & Spatial Rhythm**:
   - Internal spacing must always be tighter than external spacing: `gap(label -> value)` $<$ `padding(inside card)` $\le$ `gap(between sections)`.
   - Section headings must sit closer to the content they introduce (`margin-block-end: 8px–12px`) than to the preceding section (`margin-block-start: 24px–40px`). Never apply uniform vertical spacing that leaves headings floating ambiguously between sections.

---

## Domain 10: Complete View States, Zero CLS, Accessibility & Motion (`STATE`)

1. **`STATE-01` — Mandatory 5-State Completeness**:
   - Every data-driven view/widget must implement all 5 states cleanly:
     1. **Loading**: Geometry-matched **Skeleton placeholders** matching final card/row height (never a tiny centered spinner that collapses container height and causes layout jump).
     2. **Empty (Zero-Data)**: Concise explanation of value + direct Primary CTA to create/import the first item.
     3. **No-Results (Filtered/Searched)**: Shows the active query/filter + a one-click **"Reset / Clear Filters"** button (never reuse the onboarding Zero-Data screen when filters simply matched `0` items!).
     4. **Error**: Clear human-readable message + **"Retry"** button without destroying user state.
     5. **Populated + Edge Cases**: Gracefully handles `0`, `1`, `9,999+` items, missing avatars (initials fallback), and ultra-long strings.

2. **`STATE-02` — Pending Feedback & Double-Submit Protection**:
   - Async triggers must respond within $< 100\text{ms}$: disable re-submission while pending and swap in an inline spinner while **preserving exact button width/height** so adjacent controls do not shift.

3. **`STATE-03` — Zero Cumulative Layout Shift (CLS) & GPU-Safe Motion**:
   - Reserve explicit space for async banners, validation messages, icons, and images.
   - Animate **only** compositor properties (`transform`, `opacity`) over snappy durations ($150\text{ms}\text{--}240\text{ms}$ `cubic-bezier(0.2, 0, 0, 1)`). Never transition `height`, `width`, `top`, `left`, or `margin`, and always respect `@media (prefers-reduced-motion: reduce)`.

4. **`STATE-04` — Ergonomic Touch Targets, Contrast & Keyboard Focus**:
   - Enforce $\ge 40 \times 40\text{px}$ ($44 \times 44\text{px}$ preferred) touch targets on mobile with $\ge 8\text{px}$ gap between adjacent tap targets.
   - Maintain WCAG AA contrast ($\ge 4.5:1$ normal text, $\ge 3:1$ large text and interactive borders/icons).
   - **Icon-Label Contrast Parity**: Icons inside solid buttons must inherit `currentColor` (full contrast), never a muted/semi-transparent tint that looks disabled.
   - Every icon-only button requires an explicit `aria-label`, and every interactive control must display a clear `:focus-visible` ring.

---

## Canonical Implementation Patterns

~~~html
<!-- 1. ACTION BAR + LABELED "ACTIONS ▾" DROPDOWN:
     Unboxed single row, Primary CTA first (inline-start), low-frequency utilities grouped in Actions Dropdown
     with logical end-anchoring (inset-inline-end: 0) and destructive action isolated below a divider -->
<div class="flex items-center justify-between gap-2">
  <button type="button" class="btn-primary flex-1 sm:flex-none min-h-11 inline-flex items-center justify-center gap-2 px-4">
    <svg class="size-4 text-current shrink-0" aria-hidden="true">...</svg>
    <span class="truncate">{primaryCtaLabel}</span>
  </button>

  <div class="relative shrink-0">
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={isOpen}
      class="btn-secondary min-h-11 inline-flex items-center gap-2 px-3.5"
    >
      <span>{actionsLabel}</span>
      <svg class="size-4 text-current shrink-0 transition-transform" aria-hidden="true">...</svg>
    </button>

    {isOpen && (
      <div
        role="menu"
        class="absolute end-0 top-full z-[60] mt-1.5 min-w-48 rounded-xl border bg-popover p-1 shadow-lg"
      >
        <button role="menuitem" type="button" class="flex w-full items-center gap-2.5 rounded-lg px-3 min-h-10 text-sm text-start hover:bg-accent">
          <svg class="size-4 shrink-0 text-muted-foreground" aria-hidden="true">...</svg>
          <span>{exportCsvLabel}</span>
        </button>
        <button role="menuitem" type="button" class="flex w-full items-center gap-2.5 rounded-lg px-3 min-h-10 text-sm text-start hover:bg-accent">
          <svg class="size-4 shrink-0 text-muted-foreground" aria-hidden="true">...</svg>
          <span>{printSummaryLabel}</span>
        </button>
        <div role="separator" class="my-1 border-t" />
        <button role="menuitem" type="button" class="flex w-full items-center gap-2.5 rounded-lg px-3 min-h-10 text-sm text-destructive text-start hover:bg-destructive/10">
          <svg class="size-4 shrink-0 text-current" aria-hidden="true">...</svg>
          <span>{resetOrDeleteLabel}</span>
        </button>
      </div>
    )}
  </div>
</div>

<!-- 2. RESILIENT METRIC CARD: Equal grid height, min-width:0 truncation, atomic metric slots, BiDi-safe value -->
<article class="flex h-full min-w-0 flex-col justify-between rounded-2xl border p-4">
  <div class="min-w-0 space-y-1">
    <p class="truncate text-sm text-muted-foreground">{metricLabel}</p>
    <p class="text-2xl font-semibold tracking-tight tabular-nums">
      <span dir="ltr" style="unicode-bidi: isolate">{formattedCurrencyOrSignedValue}</span>
    </p>
  </div>
  <p class="mt-3 pt-2 border-t text-xs text-muted-foreground truncate">{comparisonSubtext}</p>
</article>

<!-- 3. MOBILE-SAFE INPUT: Persistent label, >=16px font on mobile (prevents iOS zoom), aria-linked error -->
<div class="flex flex-col gap-1.5 max-w-md">
  <label for="amount-input" class="text-sm font-medium text-start">{fieldLabel}</label>
  <input
    id="amount-input"
    type="text"
    inputmode="decimal"
    aria-invalid={hasError}
    aria-describedby={hasError ? 'amount-error' : undefined}
    class="min-h-11 rounded-xl border px-3 text-base sm:text-sm"
  />
  {hasError && <p id="amount-error" role="alert" class="text-xs text-destructive text-start">{errorMessage}</p>}
</div>
~~~

---

## Autonomous DOM Geometry, Ergonomics & UX Linter Script

When browser preview / Playwright / DevTools execution is available, run this zero-dependency audit script (also saved at [`scripts/dom-ux-linter.js`](./scripts/dom-ux-linter.js) for direct evaluation) at **$375 \times 812\text{px}$ (mobile)** and **$1280 \times 800\text{px}$ (desktop)**. Every reported defect includes the rule ID and exact DOM selector—resolve all defects before finishing.

~~~javascript
(() => {
  const seen = new Set();
  const issues = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isMobile = vw <= 768;
  const isRTL =
    getComputedStyle(document.documentElement).direction === 'rtl' ||
    getComputedStyle(document.body).direction === 'rtl';

  const selectorOf = (el) => {
    if (!el || el === document.body) return 'body';
    if (el.id) return `#${el.id}`;
    const parts = [];
    let cur = el;
    while (cur && cur !== document.body && parts.length < 3) {
      let tag = cur.tagName.toLowerCase();
      const cls = [...(cur.classList || [])].slice(0, 2).join('.');
      if (cls) tag += `.${cls}`;
      parts.unshift(tag);
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  };

  const report = (rule, el, msg) => {
    const target = selectorOf(el);
    const key = `${rule}|${target}|${msg}`;
    if (!seen.has(key) && issues.length < 60) {
      seen.add(key);
      issues.push({ rule, target, msg });
    }
  };

  const overlaps = (a, b) =>
    !(a.right <= b.left + 2 || a.left >= b.right - 2 || a.bottom <= b.top + 2 || a.top >= b.bottom - 2);

  const isVisible = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0.05 && r.width > 0 && r.height > 0;
  };

  const isSrOnly = (el) => {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.matches('.sr-only, .ee-sr-only, [class*="sr-only"]') || el.closest('.sr-only, .ee-sr-only, [class*="sr-only"]')) {
      return true;
    }
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width <= 2 && r.height <= 2) return true;
    if (s.clipPath && s.clipPath !== 'none') return true;
    if (s.clip && s.clip !== 'auto' && /rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)/.test(s.clip)) return true;
    return false;
  };

  const hasVisibleBorder = (s) =>
    parseFloat(s.borderTopWidth) >= 1 && s.borderTopStyle !== 'none' && s.borderTopColor !== 'rgba(0, 0, 0, 0)';

  const hasNonTransparentBg = (s) =>
    (s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent') ||
    (s.backgroundImage && s.backgroundImage !== 'none');

  const isGlobalHeader = (el) => {
    const hdr = el && el.closest('header, [role="banner"]');
    return !!hdr && !hdr.closest('main, [role="main"], article, section');
  };

  const isButtonStyledLink = (el) => {
    if (!el.matches('a[href]')) return false;
    if (el.closest('nav, footer, [role="navigation"], [aria-label*="breadcrumb" i], .breadcrumb, .breadcrumbs, [role="menu"], [role="listbox"], table, [role="grid"]') || isGlobalHeader(el)) {
      return false;
    }
    const ar = el.getBoundingClientRect();
    if (ar.height > 72) return false;
    const ls = getComputedStyle(el);
    const padX = (parseFloat(ls.paddingLeft) || 0) + (parseFloat(ls.paddingRight) || 0);
    const padY = (parseFloat(ls.paddingTop) || 0) + (parseFloat(ls.paddingBottom) || 0);
    const hasVisualBox = hasVisibleBorder(ls) || hasNonTransparentBg(ls);
    return hasVisualBox && padX >= 14 && padY >= 6;
  };

  const isPillOrButtonItem = (el) => {
    if (!el.matches('button, a[role="button"], [role="tab"], [role="radio"], a[href]')) return false;
    if (el.matches('a[href]') && !el.matches('a[role="button"], [role="tab"], [role="radio"]') && !isButtonStyledLink(el)) return false;
    if (el.matches('[role="menuitem"], [role="option"], [role="switch"], [role="checkbox"]')) return false;
    if (el.querySelector('img, video, canvas')) return false;
    if (el.getBoundingClientRect().height > 68) return false;
    const txt = (el.textContent || '').trim();
    return !/^\d+$/.test(txt); // exclude numeric pagination / calendar cells
  };

  const extractDirectPillControls = (el, kids) => {
    const out = [];
    kids.forEach((k) => {
      if (isPillOrButtonItem(k)) {
        out.push(k);
      } else if (k.tagName === 'LI') {
        const liKids = [...k.children].filter(
          (c) => isVisible(c) && getComputedStyle(c).position !== 'absolute' && getComputedStyle(c).position !== 'fixed'
        );
        if (liKids.length === 1 && isPillOrButtonItem(liKids[0])) {
          out.push(liKids[0]);
        }
      }
    });
    return out;
  };

  const isActionControl = (el) => isPillOrButtonItem(el);

  // 1. Horizontal Viewport Overflow (GEO-03)
  if (document.documentElement.scrollWidth > vw + 2) {
    report('GEO-03', document.documentElement, `Document horizontal overflow (${document.documentElement.scrollWidth}px > ${vw}px).`);
  }

  // 2. Stacked Bottom Bars, Colliding Fixed Overlays & Scroll-End Obstruction (SHELL-01, SHELL-02, SHELL-04)
  const fixedBottom = [...document.querySelectorAll('*')].filter((el) => {
    if (!isVisible(el)) return false;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return (
      (s.position === 'fixed' && r.top > vh * 0.55) ||
      (s.position === 'sticky' && r.bottom >= vh - 8 && r.height <= 120 && r.width >= vw * 0.35)
    );
  });

  if (fixedBottom.length > 2) {
    report('SHELL-01/02', fixedBottom[0], `Detected ${fixedBottom.length} fixed/sticky bottom layers. Consolidate stacked navbars or duplicate FABs.`);
  }

  for (let i = 0; i < fixedBottom.length; i++) {
    for (let j = i + 1; j < fixedBottom.length; j++) {
      if (!fixedBottom[i].contains(fixedBottom[j]) && !fixedBottom[j].contains(fixedBottom[i])) {
        if (overlaps(fixedBottom[i].getBoundingClientRect(), fixedBottom[j].getBoundingClientRect())) {
          report('SHELL-01/02', fixedBottom[j], `Physical collision with fixed layer "${selectorOf(fixedBottom[i])}".`);
        }
      }
    }
  }

  let highestBottomChromeTop = vh;
  if (fixedBottom.length > 0) {
    const bottomTops = [];
    fixedBottom.forEach((el) => {
      bottomTops.push(el.getBoundingClientRect().top);
      el.querySelectorAll('*').forEach((desc) => {
        if (!isVisible(desc)) return;
        const dr = desc.getBoundingClientRect();
        if (dr.bottom > vh * 0.55) {
          bottomTops.push(dr.top);
        }
      });
    });
    highestBottomChromeTop = Math.min(...bottomTops);
    const bottomOverlayHeight = vh - highestBottomChromeTop;
    const mainEl = document.querySelector('main, [role="main"]') || document.body;
    const mainPadBottom = parseFloat(getComputedStyle(mainEl).paddingBottom) || 0;
    if (document.documentElement.scrollHeight > vh + 20 && mainPadBottom < bottomOverlayHeight) {
      report('SHELL-04', mainEl, `Insufficient bottom scroll clearance (${Math.round(mainPadBottom)}px < ${Math.round(bottomOverlayHeight)}px fixed bottom chrome, including protruding controls).`);
    }
  }

  // 3. Top Header Collisions, Viewport Bleed & Missing Ellipsis (SHELL-03)
  const header =
    document.querySelector('header[role="banner"], .ee-crm-topbar, .ee-header, header.header') ||
    document.querySelector('header, [role="banner"]');
  if (header && isVisible(header)) {
    const items = [...header.children].filter((el) => isVisible(el) && !isSrOnly(el));
    for (let i = 0; i < items.length; i++) {
      const r1 = items[i].getBoundingClientRect();
      if (r1.left < -2 || r1.right > vw + 2) {
        report('SHELL-03', items[i], 'Header child bleeds outside viewport.');
      }
      for (let j = i + 1; j < items.length; j++) {
        if (overlaps(r1, items[j].getBoundingClientRect())) {
          report('SHELL-03', items[j], `Header element overlaps sibling "${selectorOf(items[i])}".`);
        }
      }
    }
  }

  document.querySelectorAll('header[role="banner"], .ee-crm-topbar, .ee-header, header.header').forEach((bar) => {
    if (!isVisible(bar) || bar.getBoundingClientRect().top > vh * 0.35) return;
    bar.querySelectorAll('span, p, div, a, h1, h2, h3, label').forEach((lbl) => {
      if (!isVisible(lbl) || isSrOnly(lbl)) return;
      if (!(lbl.textContent || '').trim()) return;
      if (lbl.clientWidth <= 0 || lbl.clientHeight > 48) return;
      const ls = getComputedStyle(lbl);
      const clipsX = ls.overflowX === 'hidden' || ls.overflow === 'hidden';
      if (clipsX && ls.textOverflow !== 'ellipsis' && lbl.scrollWidth > lbl.clientWidth + 3) {
        const hasChildBlocks = [...lbl.children].some((c) => {
          const cs = getComputedStyle(c);
          return cs.display === 'block' || cs.display === 'flex' || cs.display === 'grid';
        });
        if (!hasChildBlocks) {
          report('SHELL-03', lbl, `Topbar label clipped without ellipsis (${lbl.scrollWidth}px > ${lbl.clientWidth}px); add min-width: 0 and text-overflow: ellipsis.`);
        }
      }
    });
  });

  // 3b. Duplicate Stacked Page Headers (SHELL-05)
  const shellMainRoot = document.querySelector('main, [role="main"]') || document.body;
  const pageHeadings = [...shellMainRoot.querySelectorAll('h1, [class*="subpage-hero"] h1, [class*="subpage-hero"] h2, [class*="page-hero"] h1, [class*="page-hero"] h2, [class*="hero__title"]')].filter((h) => {
    if (!isVisible(h)) return false;
    if (h.closest('nav, aside, dialog, [role="dialog"], [role="alertdialog"], table, [role="grid"], .ee-ed-kanban, .ee-ed-list, article, [data-stepper]')) return false;
    const hs = getComputedStyle(h);
    const hr = h.getBoundingClientRect();
    return parseFloat(hs.fontSize) >= 18 && hr.top >= -10 && hr.top < 520;
  });
  const topVisibleH1s = pageHeadings.filter((h) => h.tagName === 'H1');
  if (topVisibleH1s.length > 1) {
    report('SHELL-05', topVisibleH1s[1], `Detected ${topVisibleH1s.length} visible page <h1> titles stacked in the top viewport; unify into a single page header.`);
  } else {
    const heroHeading = pageHeadings.find((h) => h.closest('[class*="subpage-hero"], [class*="page-hero"]'));
    if (heroHeading) {
      const heroContainer = heroHeading.closest('[class*="subpage-hero"], [class*="page-hero"]');
      const hr1 = heroHeading.getBoundingClientRect();
      const stackedHeaderHeading = [...shellMainRoot.querySelectorAll('h1, header h1, header h2')].find((other) => {
        if (other === heroHeading || !isVisible(other)) return false;
        if (heroContainer && heroContainer.contains(other)) return false;
        if (other.closest('nav, aside, dialog, [role="dialog"], .ee-ed-kanban, .ee-ed-list')) return false;
        if (parseFloat(getComputedStyle(other).fontSize) < 18) return false;
        const hr2 = other.getBoundingClientRect();
        return hr2.top - hr1.bottom >= 0 && hr2.top - hr1.bottom <= 220;
      });
      if (stackedHeaderHeading) {
        report('SHELL-05', stackedHeaderHeading, 'Duplicate stacked page heading directly below shell subpage hero; unify shell banner and page title.');
      }
    }
  }

  // 4. Container Geometry, Action Button Sprawl, Clipping, Orphaned Rows, Card Parity & RTL Alignment (IA, GEO, BIDI)
  const compactSprawlReported = new Set();
  const containers = [...document.querySelectorAll('div, section, article, nav, aside, ul, header')];

  containers.forEach((el) => {
    if (!isVisible(el)) return;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();

    // GEO-01: Pill border-radius on multi-row non-square container
    if (parseFloat(s.borderTopLeftRadius) >= 900 && r.height > 60 && Math.abs(r.width - r.height) > 12) {
      report('GEO-01', el, `Pill border-radius applied to multi-row container (${Math.round(r.width)}x${Math.round(r.height)}px).`);
    }

    // GEO-02: >= 3 nested bordered boxes
    if (hasVisibleBorder(s)) {
      let ancestors = 0;
      let p = el.parentElement;
      while (p && p !== document.body) {
        if (hasVisibleBorder(getComputedStyle(p))) ancestors++;
        p = p.parentElement;
      }
      if (ancestors >= 2) {
        report('GEO-02', el, 'Excessive "box-in-box" nesting (>= 3 concentric bordered containers).');
      }
    }

    // GEO-03: Clipped interactive child inside non-scrollable overflow:hidden parent
    if (s.overflowX === 'hidden' || s.overflow === 'hidden') {
      el.querySelectorAll('button, a, [role="tab"], input, select').forEach((ctrl) => {
        if (!isVisible(ctrl)) return;
        const cr = ctrl.getBoundingClientRect();
        if (cr.left < r.left - 2 || cr.right > r.right + 2) {
          report('GEO-03', ctrl, 'Interactive control clipped by parent overflow:hidden.');
        }
      });
    }

    // GEO-03: Horizontal scroll tab strips (<= 4 tabs) overflowing on mobile
    if (isMobile && ['auto', 'scroll'].includes(s.overflowX)) {
      const tabs = [...el.querySelectorAll('[role="tab"]')].filter(isVisible);
      const isTablist = el.matches('[role="tablist"]') || tabs.length >= 2;
      const stripTabs = tabs.length >= 2 ? tabs : [...el.children].filter((k) => isVisible(k) && k.matches('button, a[href]'));
      if (isTablist && stripTabs.length >= 2 && stripTabs.length <= 4 && el.scrollWidth > el.clientWidth + 8) {
        report('GEO-03', el, `Tab strip with ${stripTabs.length} tabs overflows horizontally on mobile (${el.scrollWidth}px > ${el.clientWidth}px); use equal-fraction grid or concise labels.`);
      }
    }

    // Direct visible in-flow children
    const kids = [...el.children].filter(
      (k) => isVisible(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed'
    );

    // IA-02: Button/Pill/Tab Sprawl (> 2 siblings must collapse into a single Dropdown Button on mobile & desktop)
    if (!isGlobalHeader(el) && !el.closest('nav, footer, [role="navigation"], [role="menu"], [role="listbox"], [role="grid"], table, details, ol.ee-studio-steps, [data-stepper], [data-visual-picker], [aria-label*="breadcrumb" i], .breadcrumb, .breadcrumbs')) {
      const pillControls = extractDirectPillControls(el, kids);
      if (pillControls.length > 2) {
        report(
          'IA-02',
          el,
          `Button/pill list sprawl: ${pillControls.length} buttons/pills exposed (max 2). Replace any >2 button/pill/filter/tab list with a single Dropdown button displaying the active selection.`
        );
      }
    }

    if (kids.length >= 2 && r.width >= 200) {
      const rows = [];
      kids.forEach((k) => {
        const kr = k.getBoundingClientRect();
        const row = rows.find((rw) => Math.abs(rw.top - kr.top) < 12);
        if (row) {
          row.items.push({ el: k, rect: kr });
          row.left = Math.min(row.left, kr.left);
          row.right = Math.max(row.right, kr.right);
        } else {
          rows.push({ top: kr.top, left: kr.left, right: kr.right, items: [{ el: k, rect: kr }] });
        }
      });

      // GEO-05: Unequal sibling card heights within the same multi-column row
      rows.forEach((rw) => {
        if (rw.items.length >= 2) {
          const borderedCards = rw.items.filter((it) => hasVisibleBorder(getComputedStyle(it.el)) && it.rect.height > 72);
          if (borderedCards.length >= 2) {
            const heights = borderedCards.map((c) => c.rect.height);
            if (Math.max(...heights) - Math.min(...heights) > 16) {
              report('GEO-05', el, 'Unequal sibling card heights in multi-column row; stretch cards to equal height.');
            }
          }
        }
      });

      if (rows.length >= 2) {
        // GEO-04: Orphaned small utility/icon button on the final row
        const lastRow = rows[rows.length - 1];
        const lastItem = lastRow.items[0];
        const lastW = lastRow.right - lastRow.left;
        if (
          lastRow.items.length === 1 &&
          lastItem.el.matches('button, a, [role="button"]') &&
          lastW <= 56 &&
          lastW < r.width * 0.25
        ) {
          report('GEO-04', lastItem.el, 'Orphaned small utility/icon button stranded alone on a new row.');
        }

        // GEO-04: Asymmetric multi-row wrap (e.g. 2+1+1 stepper/pill wrap)
        if (
          rows.length >= 3 &&
          kids.length >= 3 &&
          kids.length <= 6 &&
          (s.display.includes('flex') || s.display.includes('grid')) &&
          rows[0].items.length >= 2 &&
          rows.slice(1).every((rw) => rw.items.length === 1) &&
          (kids.every((k) => k.matches('button, a, li, [role="tab"], [role="listitem"]') || k.getBoundingClientRect().height <= 80) ||
            rows.slice(1).some((rw) => rw.right - rw.left < r.width * 0.8))
        ) {
          report('GEO-04', el, `Asymmetric ${rows.map((rw) => rw.items.length).join('+')} multi-row wrap; align steps/items in a balanced grid or compact single row.`);
        }

        // BIDI-01: Reverse-edge hugging (mistaken justify-end / items-end in RTL)
        const allHugInlineEnd = rows.every((rw) => {
          const startGap = isRTL ? r.right - rw.right : rw.left - r.left;
          const endGap = isRTL ? rw.left - r.left : r.right - rw.right;
          return endGap <= 28 && startGap > r.width * 0.22;
        });
        if (allHugInlineEnd) {
          report('BIDI-01', el, 'Multi-row group hugs inline-end while leaving >22% dead space on reading-start edge (check mistaken justify-end/items-end in RTL).');
        }
      }
    }
  });

  // IA-02 (bottom-up compact toolbar/header card nested action button check)
  const isInsideRepeatingItem = (btn, rootEl) => {
    let cur = btn.parentElement;
    while (cur && cur !== rootEl) {
      if (cur.matches('li, article, [role="listitem"], .ee-check-item')) return true;
      const parent = cur.parentElement;
      if (parent) {
        const pkids = [...parent.children].filter(
          (k) => isVisible(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed'
        );
        if (pkids.length >= 2) {
          const ps = getComputedStyle(parent);
          const isGridOrList = ps.display.includes('grid') || parent.matches('ul, ol, [role="list"]');
          const itemSiblings = pkids.filter((k) => {
            const ks = getComputedStyle(k);
            const isCardBox =
              hasVisibleBorder(ks) ||
              hasNonTransparentBg(ks) ||
              (ks.boxShadow && ks.boxShadow !== 'none') ||
              isGridOrList;
            const kBtns = [...k.querySelectorAll('button, a[role="button"], a[href]')].filter(
              (kb) => isVisible(kb) && !kb.closest('[role="menu"], [role="listbox"], [role="tablist"], [role="radiogroup"], details') && isActionControl(kb)
            );
            if (kBtns.length < 1 || kBtns.length > 4) return false;
            if (isCardBox) return true;
            const sharesClass =
              cur.classList &&
              cur.classList.length > 0 &&
              [...cur.classList].some((c) => k.classList && k.classList.contains(c));
            if (!sharesClass) return false;
            const btnTxtLen = kBtns.reduce((sum, kb) => sum + (kb.textContent || '').trim().length, 0);
            return (k.textContent || '').trim().length > btnTxtLen + 2;
          });
          if (itemSiblings.length >= 2 && itemSiblings.includes(cur)) {
            return true;
          }
        }
      }
      cur = cur.parentElement;
    }
    return false;
  };

  for (let i = containers.length - 1; i >= 0; i--) {
    const el = containers[i];
    if (!isVisible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height > 360 || r.height < 24 || r.width < 180) continue;
    if (isGlobalHeader(el) || el.matches('nav, footer, form, table, details, [data-accordion], ul, ol, [role="list"], [role="listbox"], [data-stepper], [data-visual-picker]')) continue;
    if (el.closest('nav, footer, form, table, details, [role="navigation"], [role="menu"], [role="grid"], [role="dialog"], [role="alertdialog"], [data-stepper], [data-visual-picker], [aria-label*="breadcrumb" i], .breadcrumb, .breadcrumbs')) continue;
    if (el.querySelector('form, table, [role="grid"]')) continue;
    if (el.querySelectorAll('img, video').length >= 3) continue;
    const nestedActionBtns = [...el.querySelectorAll('button, a[role="button"], [role="tab"], [role="radio"], a[href]')].filter((b) => {
      if (!isVisible(b)) return false;
      if (b.closest('[role="menu"], [role="listbox"], details')) return false;
      if (!isActionControl(b)) return false;
      return !isInsideRepeatingItem(b, el);
    });
    const maxNested = isMobile ? 2 : 3;
    if (nestedActionBtns.length > maxNested) {
      const alreadyReportedChild = [...compactSprawlReported].some((child) => el.contains(child));
      if (!alreadyReportedChild) {
        compactSprawlReported.add(el);
        report(
          'IA-02',
          el,
          `Toolbar/header card exposes ${nestedActionBtns.length} nested buttons/pills (max ${maxNested} on ${isMobile ? 'mobile' : 'desktop'}). Replace with a single Dropdown button or group secondary actions into an "Actions" dropdown.`
        );
      }
    }
  }

  // GEO-04: Misplaced inline dismiss "X" button beside wider labeled CTA buttons
  document.querySelectorAll('button, [role="button"]').forEach((btn) => {
    if (!isVisible(btn)) return;
    if (btn.closest('dialog, [role="dialog"], [role="alertdialog"], nav, header, table')) return;
    const br = btn.getBoundingClientRect();
    if (br.width > 48 || br.height > 48) return;
    const txt = (btn.textContent || '').trim();
    const label = `${btn.getAttribute('aria-label') || ''} ${btn.getAttribute('title') || ''}`.trim();
    const isDismissBtn =
      /^[×✕✖✗x]$/i.test(txt) ||
      (/^(?:close|dismiss|סגור|סגירה)(?:\s|$)/i.test(label) && !btn.querySelector('[class*="bookmark"]')) ||
      (txt === '' && !!btn.querySelector('svg') && /(close|dismiss|סגור|סגירה)/i.test(`${btn.getAttribute('title') || ''} ${btn.className || ''}`));
    if (!isDismissBtn) return;

    const banner = btn.closest('section, article, aside, [role="alert"], [role="status"], div[class*="banner" i], div[class*="alert" i], div[class*="notice" i], div[class*="card" i]') || btn.parentElement;
    if (!banner || !isVisible(banner)) return;
    const bannerRect = banner.getBoundingClientRect();
    if (bannerRect.height > 360) return;

    const bs = getComputedStyle(btn);
    const isCornerAnchored =
      bs.position === 'absolute' &&
      br.top - bannerRect.top <= 24 &&
      (br.left - bannerRect.left <= 28 || bannerRect.right - br.right <= 28);
    if (isCornerAnchored) return;

    const sameRowCta = [...banner.querySelectorAll('button, a[href], [role="button"]')].some((other) => {
      if (other === btn || !isVisible(other)) return false;
      const or = other.getBoundingClientRect();
      if (or.width <= 72 || !(other.textContent || '').trim()) return false;
      const cy1 = br.top + br.height / 2;
      const cy2 = or.top + or.height / 2;
      return Math.abs(cy1 - cy2) < 20;
    });
    if (sameRowCta) {
      report('GEO-04', btn, 'Dismiss "X" button sits inline beside CTA buttons instead of corner-anchored (position: absolute; inset-block-start; inset-inline-end).');
    }
  });

  // 5. Responsive Data Tables on Mobile (DATA-01)
  if (isMobile) {
    document.querySelectorAll('table').forEach((tbl) => {
      if (!isVisible(tbl)) return;
      const tr = tbl.getBoundingClientRect();
      const scrollWrap = tbl.closest('div, section');
      const canScrollX = scrollWrap && ['auto', 'scroll'].includes(getComputedStyle(scrollWrap).overflowX);
      const thCount = tbl.querySelectorAll('thead th').length || tbl.querySelector('tr')?.children.length || 0;
      if (tr.width > vw + 2 && !canScrollX) {
        report('DATA-01', tbl, 'Table overflows mobile viewport without an overflow-x:auto wrapper.');
      } else if (thCount >= 5 && !canScrollX && tr.width <= vw) {
        report('DATA-01', tbl, `${thCount}-column table squeezed into ${Math.round(tr.width)}px mobile width; convert to mobile cards or horizontal scroll.`);
      }
    });
  }

  // 6. Forms: iOS Auto-Zoom Trap, Missing Labels & Placeholder Clipping (FORM-01, FORM-02, GEO-03)
  const measureCtx = document.createElement('canvas').getContext('2d');
  document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea').forEach((inp) => {
    if (!isVisible(inp)) return;
    const s = getComputedStyle(inp);
    if (isMobile && parseFloat(s.fontSize) < 16) {
      report('FORM-01', inp, `Mobile input font-size is ${s.fontSize} (< 16px), triggering forced iOS Safari viewport zoom.`);
    }
    const hasLabel =
      (inp.id && document.querySelector(`label[for="${CSS.escape(inp.id)}"]`)) ||
      inp.closest('label') ||
      inp.getAttribute('aria-label') ||
      inp.getAttribute('aria-labelledby');
    if (!hasLabel) {
      report('FORM-02', inp, 'Form field lacks a persistent <label> or aria-label (placeholder alone is invalid).');
    }

    if (measureCtx && inp.matches('input') && inp.clientWidth > 20) {
      const ph = (inp.getAttribute('placeholder') || '').trim();
      if (ph && !['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range', 'file'].includes(inp.type)) {
        measureCtx.font = s.font || `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        const textW = measureCtx.measureText(ph).width;
        const padL = parseFloat(s.paddingLeft) || 0;
        const padR = parseFloat(s.paddingRight) || 0;
        const ir = inp.getBoundingClientRect();
        let extraIconClearance = 0;
        if (inp.parentElement) {
          [...inp.parentElement.children].forEach((sib) => {
            if (sib === inp || !isVisible(sib)) return;
            const ss = getComputedStyle(sib);
            if (ss.position === 'absolute') {
              const sr = sib.getBoundingClientRect();
              if (overlaps(ir, sr)) {
                const sibSpace = sr.width + 8;
                const nearLeft = sr.left - ir.left < ir.width * 0.3;
                const coveredPad = nearLeft ? padL : padR;
                if (sibSpace > coveredPad) {
                  extraIconClearance += sibSpace - coveredPad;
                }
              }
            }
          });
        }
        const availW = inp.clientWidth - padL - padR - extraIconClearance;
        if (availW > 0 && textW - availW > 6) {
          report('GEO-03', inp, `Input placeholder "${ph}" clips by ${Math.round(textW - availW)}px inside ${Math.round(inp.clientWidth)}px field.`);
        }
      }
    }
  });

  // 7. Modals, Dialogs & Dropdown Menus: Stacked Modals & Viewport Bleed (OVERLAY-01, OVERLAY-02, OVERLAY-03)
  const openDialogs = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].filter(isVisible);
  if (openDialogs.length > 1) {
    report('OVERLAY-01', openDialogs[openDialogs.length - 1], `Detected ${openDialogs.length} simultaneously open dialogs (stacked modals forbidden).`);
  }
  openDialogs.forEach((dlg) => {
    const dr = dlg.getBoundingClientRect();
    if (dr.height > vh + 2 || dr.bottom > vh + 2 || dr.top < -2) {
      report('OVERLAY-02', dlg, 'Dialog exceeds viewport height; constrain max-height (<= 90dvh) with internal body scroll.');
    }
  });
  document.querySelectorAll('[role="menu"], [role="listbox"]').forEach((menu) => {
    if (!isVisible(menu)) return;
    const mr = menu.getBoundingClientRect();
    if (mr.left < 4 || mr.right > vw - 4 || mr.bottom > vh - 4) {
      report('OVERLAY-03', menu, `Open Actions dropdown/listbox bleeds outside safe viewport bounds (${Math.round(mr.left)}px..${Math.round(mr.right)}px). Anchor logically with inset-inline-end: 0.`);
    }
  });

  // 8. Typography & Anti-AI-Slop Craft Checks (CRAFT-01, CRAFT-02)
  document.querySelectorAll('p').forEach((p) => {
    if (!isVisible(p)) return;
    const s = getComputedStyle(p);
    const pr = p.getBoundingClientRect();
    const lineH = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5;
    if (s.textAlign === 'center' && pr.height > lineH * 3.3 && (p.textContent || '').trim().length > 110) {
      report('CRAFT-02', p, 'Multi-line body paragraph (>3 lines) uses text-align:center; align body prose to start.');
    }
  });

  // 9. Global RTL Direction, Inherited text-align:left & BiDi Numeric Isolation (BIDI-01, BIDI-02, GEO-03)
  document.querySelectorAll('[dir]').forEach((el) => {
    const rawDir = (el.getAttribute('dir') || '').trim().toLowerCase();
    if (rawDir && !['rtl', 'ltr', 'auto'].includes(rawDir)) {
      report('BIDI-01', el, `Malformed dir="${rawDir.slice(0, 40)}" attribute; expected "rtl", "ltr", or "auto".`);
    }
  });

  const allBodyText = document.body.innerText || '';
  const rtlCharCount = (allBodyText.match(/[\u0590-\u05FF\u0600-\u06FF]/g) || []).length;
  const ltrCharCount = (allBodyText.match(/[A-Za-z]/g) || []).length;
  if (rtlCharCount >= 20 && rtlCharCount / Math.max(1, rtlCharCount + ltrCharCount) > 0.4 && getComputedStyle(document.documentElement).direction !== 'rtl') {
    report('BIDI-01', document.documentElement, 'Document contains predominantly RTL text while <html> computes to direction: ltr.');
  }

  document.querySelectorAll('h1, h2, h3, h4, p, strong, span, label, li, td, th, div').forEach((el) => {
    if (!isVisible(el)) return;
    if (el.closest('[dir="ltr"], bdi, code, pre, input, select, textarea, button, a, svg, .ee-num, .ee-ltr-num')) return;
    const hasDirectRtlText = [...el.childNodes].some((n) => n.nodeType === 3 && /[\u0590-\u05FF\u0600-\u06FF]/.test(n.nodeValue || ''));
    if (!hasDirectRtlText) return;
    const es = getComputedStyle(el);
    const er = el.getBoundingClientRect();
    if (es.direction === 'rtl' && es.textAlign === 'left' && er.width >= 120) {
      report('BIDI-01', el, 'RTL Hebrew text block computes to text-align: left; set text-align: start on [dir="rtl"] roots.');
    }
  });

  if (isRTL) {
    if (/\d[\d,.\s]*\p{Sc}\s*[-\u2212]/u.test(allBodyText)) {
      report('BIDI-02', document.body, 'Inverted negative currency sign in RTL text flow. Isolate signed values with dir="ltr".');
    }
  }

  const unitRegex = /\d[\d.,]*\s*(?:MB|GB|KB|TB|km|kg|ms)\b/;
  const unformattedCurrencyRegex = /(?<![.,\d])\d{4,}(?![.,\d])\s*₪|₪\s*(?<![.,\d])\d{4,}(?![.,\d])/;
  const rangeRegex = /(?<![.\d\u200E\u2066])\d{1,3}\s*[–—-]\s*\d{1,3}(?![.\d])/;
  const ratioRegex = /(?<![/\w.-])\d{1,4}\/\d{1,4}(?![/\w.-])/;
  const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let textNode;
  while ((textNode = textWalker.nextNode())) {
    const val = textNode.nodeValue || '';
    if (!val.trim()) continue;
    const parent = textNode.parentElement;
    if (!parent || parent.closest('script, style, noscript, template, svg, code, pre') || !isVisible(parent)) continue;
    const ps = getComputedStyle(parent);
    if (ps.direction === 'rtl' && unitRegex.test(val)) {
      report('BIDI-02', parent, `Unisolated measurement unit ("${val.match(unitRegex)[0]}") inside RTL text flow; wrap in <span dir="ltr" style="unicode-bidi: isolate">.`);
    }
    if (!parent.closest('input, textarea, select') && unformattedCurrencyRegex.test(val)) {
      report('BIDI-02', parent, `Unformatted 4+ digit currency amount ("${val.match(unformattedCurrencyRegex)[0]}") lacks Intl thousand separators.`);
    }
    if (ps.direction === 'rtl' && !parent.closest('[dir="ltr"], bdi, input, textarea, select, .ee-ltr-num')) {
      const strippedVal = val.replace(/\u2066[^\u2069]*\u2069/g, '');
      const rm = strippedVal.match(rangeRegex);
      if (rm && !/^\d{4}-\d{1,2}-\d{1,2}/.test(strippedVal) && !/^0\d{1,2}-\d{6,}/.test(rm[0])) {
        report('BIDI-02', parent, `Unisolated numeric range ("${rm[0]}") inside RTL text flips order; isolate with <bdi dir="ltr"> or \\u2066...\\u2069.`);
      }
      const rt = strippedVal.match(ratioRegex);
      if (rt && !/https?:\/\//.test(strippedVal)) {
        report('BIDI-02', parent, `Unisolated numeric ratio ("${rt[0]}") inside RTL text flips order; isolate with <bdi dir="ltr"> or \\u2066...\\u2069.`);
      }
    }
  }

  document.querySelectorAll('select, button, a, [role="tab"], h1, h2, h3, h4, span, p, label').forEach((el) => {
    if (!isVisible(el) || el.clientWidth <= 0) return;
    const txt = (el.textContent || '').trim();
    if (!txt || !/[\u0590-\u05FF]/.test(txt) || !/[A-Za-z]/.test(txt)) return;
    const s = getComputedStyle(el);
    const hasClipStyle = el.tagName === 'SELECT' || s.textOverflow === 'ellipsis' || s.overflowX === 'hidden' || s.overflow === 'hidden';
    if (hasClipStyle && el.scrollWidth > el.clientWidth + 4) {
      report('BIDI-02', el, `Mixed-script (Hebrew + Latin) text clipped (${el.scrollWidth}px > ${el.clientWidth}px); isolate LTR segments or allow full width.`);
    }
  });

  // 10. Spatial Canvas / Workspace Starvation (VIEW-01 — preserves intentional editorial hero imagery)
  const workspace = document.querySelector('canvas, [data-workspace], [data-canvas], [role="application"]');
  if (workspace && isVisible(workspace)) {
    const wr = workspace.getBoundingClientRect();
    const visibleH = Math.max(0, Math.min(wr.bottom, highestBottomChromeTop) - Math.max(wr.top, 0));
    if (visibleH < vh * 0.5) {
      report('VIEW-01', workspace, `Workspace starvation: only ${Math.round((visibleH / vh) * 100)}% of viewport displays active canvas.`);
    }
  }

  // 11. Stuck Loading Overlay Check (STATE-01)
  const mainRoot = document.querySelector('main, [role="main"]') || document.body;
  const nonSkeletonContent = [...mainRoot.querySelectorAll('h1, h2, table, form, img, article, .cps-grid, .ee-ed-kanban')].some(
    (node) => isVisible(node) && !node.closest('[class*="skeleton" i], [aria-busy="true"]') && node.getBoundingClientRect().height >= 40
  );
  if (nonSkeletonContent) {
    document.querySelectorAll('div, span, p, section').forEach((el) => {
      if (!isVisible(el) || el.closest('button, [role="button"], [class*="skeleton" i]')) return;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 40) return;
      if (el.parentElement && (el.parentElement.textContent || '').trim() === txt && ['fixed', 'absolute'].includes(getComputedStyle(el.parentElement).position)) return;
      if (/^(טוען(\.\.\.|…|\s|$)|loading(\.\.\.|…|\s|$)|טוען הזמנה)/i.test(txt)) {
        const es = getComputedStyle(el);
        const visibleKids = [...el.querySelectorAll('*')].filter(isVisible).length;
        if ((es.position === 'fixed' || es.position === 'absolute' || visibleKids <= 4) && el.getBoundingClientRect().height <= 260) {
          report('STATE-01', el, `Stuck loading indicator ("${txt}") visible alongside/over populated content.`);
        }
      }
    });
  }

  // 12. Touch Targets & Accessible Names on Icon Buttons (STATE-04)
  document.querySelectorAll('button, a[href], [role="button"], [role="tab"]').forEach((btn) => {
    if (!isVisible(btn)) return;
    const br = btn.getBoundingClientRect();
    const labelText = (btn.textContent || '').trim();
    const accName = labelText || btn.getAttribute('aria-label') || btn.getAttribute('aria-labelledby') || btn.getAttribute('title');
    if (!accName) {
      report('STATE-04', btn, 'Icon-only interactive control is missing aria-label.');
    }
    if (isMobile && (br.width < 32 || br.height < 32)) {
      report('STATE-04', btn, `Undersized mobile touch target (${Math.round(br.width)}x${Math.round(br.height)}px; target >= 40px).`);
    }
  });

  return { passed: issues.length === 0, viewport: `${vw}x${vh}`, dir: isRTL ? 'rtl' : 'ltr', count: issues.length, issues };
})();
~~~

---

## Static Pre-Completion Gate (Verify Before Returning Code)

- [ ] **Shell (`SHELL`)**: Single bottom nav, max 1 floating trigger, compact header without colliding pills or mid-word clipped labels (`text-overflow: ellipsis` + `min-width: 0`), `100dvh` instead of `100vh`, $\ge 96\text{px}$ bottom scroll clearance (including protruding center `+` FABs), zero shell-vs-page banner/CTA duplication, and zero contradictory status banners (`SHELL-05`).
- [ ] **Hierarchy, Route Purity & `> 2 -> Dropdown` (`IA`)**: Any non-navigation group of $> 2$ buttons, pills, filter chips, radio options, or tabs consolidated into a single Dropdown Button (`▾`) on both mobile and desktop; strict visible button budget ($\le 2$ controls on mobile, $\le 3$ on desktop); Primary CTA first (`inline-start`); low-frequency utilities (*Export, Print, Import, Duplicate, Reset*) grouped inside a labeled `Actions ▾` dropdown; zero duplicated metrics/buttons; zero off-topic cross-promo buttons (`IA-06`); SSOT entity names/dates (`IA-05`).
- [ ] **Viewport (`VIEW`)**: Preserve intentional large editorial hero photography; `<canvas>` / spatial workspaces keep $\ge 50\text{--}65\%$ viewport height without scrolling; long views use tabs/carousels/accordions instead of endless vertical stacks.
- [ ] **Geometry (`GEO`)**: No pill radius on multi-row boxes, max 1 bordered card depth, unboxed single-row action bars, `min-width: 0` + truncation on flex/grid text children, equal-height grid cards, zero clipped controls/placeholders/tab strips, zero asymmetric `2+1+1` wraps, zero orphaned icon rows, and banner `X` triggers corner-anchored (`inset-block-start` / `inset-inline-end`) rather than inline beside CTAs.
- [ ] **Data & Media (`DATA`)**: Multi-column tables adapt to mobile cards or horizontal scroll wrappers; images enforce `aspect-ratio` + `object-fit: cover` and contrast scrims under overlay text.
- [ ] **Forms (`FORM`)**: Persistent `<label>` on every field, mobile input `font-size >= 16px` (zero iOS zoom), proper `inputMode`, validate-on-blur / clear-on-change, confirmation or undo on destructive actions.
- [ ] **Overlays (`OVERLAY`)**: Zero stacked modals, logical `inset-inline-end: 0` alignment on dropdown menus so they never clip off-screen in RTL, mobile Bottom Sheets ($\le 88\text{dvh}$) with sticky header/footer and internal scroll, strict 6-tier `z-index` scale.
- [ ] **BiDi (`BIDI`)**: Logical CSS properties throughout, NO mistaken `justify-end`/`items-end` in RTL, consistent `Intl` comma formatting on 4+ digit numbers/currencies, `tabular-nums`, `dir="ltr"` + `unicode-bidi: isolate` on signed numbers/currencies/times/measurement units (`79.5 MB`), and zero clipped mixed-script strings.
- [ ] **Craft (`CRAFT`)**: Zero "AI slop" (no rainbow text gradients, decorative emoji/raw `:)` smileys, or centered $> 3$-line paragraphs), max 3 font sizes per card, Law of Proximity spacing (`inner < outer`).
- [ ] **States & Ergonomics (`STATE`)**: All 5 states implemented (Skeleton Loading—never stuck `"טוען..."` overlays over rendered content, Zero-Data Empty, Filtered No-Results with Clear button, Error with Retry, Populated edge cases), width-preserving pending spinners, GPU-only animations (`transform`/`opacity`), `currentColor` icon parity, `aria-label` on icon buttons, and $\ge 40\text{px}$ touch targets.
- [ ] **Step 5 — Visual Screenshot Critique Gate (Vision Audit)**: `dom-ux-linter.js == 0` verified AND rendered `375x812` + `1280x800` PNG screenshots visually inspected against all 8 points: (1) First-Fold Core Utility, (2) Shell/Page Deduplication & Status Banner Coherence, (3) Route Purity, (4) RTL/BiDi & Placeholder Hygiene, (5) Grid/Wrap Symmetry & Corner `X` Placement, (6) Protruding Chrome Clearance, (7) No Stuck Loading / Ghost Overlays, and (8) Active Bottom/Side Nav Accuracy.
