---
name: ux-ui-review
description: >-
  Conducts a visual UX/UI aesthetic, spatial density, empty-state, and loading
  experience audit of any web or mobile application. Use whenever the user asks
  for a UX/UI review, says pages look empty or sparse, asks about placeholders
  or visual polish, or before finalizing frontend deliverables — specifically to
  catch dead voids, bare text empty states, bare loading labels, weak hierarchy,
  and mobile/desktop composition issues.
---

# Visual UX/UI & Experiential Polish Review (`ux-ui-review`)

Audit products with the eye of a **Principal Product Designer**: a screen should never feel half-built, awkwardly empty, or clinically dead — nor padded with pointless stock photos. Combine **functional clarity** (from `pm-product-review`) with **visual composition, deliberate density, purposeful empty states, and responsive loading feedback**.

Before auditing, read [Visual Density, Dead Void & Empty-State Patterns](./references/visual-density-and-empty-states.md).

---

## Core Operating Principle

> **Whitespace is intentional breathing room; Dead Void is accidental emptiness.**
> Never dump unbranded `"No items"` or `"Loading..."` strings onto a blank canvas, and never slap generic stock placeholder photos onto a professional tool. Fill emptiness with **domain-matched visual anchors, structured skeletons, or experiential companion content**.

---

## Step-by-Step Visual UX/UI Audit Procedure

### 1. Dead Void vs. Intentional Whitespace Audit (Desktop `1440×900` & Mobile `390×844`)

Inspect rendered screenshots of every main screen and modal:

1. **Measure Viewport Balance**: Flag any screen where **> 35% of the visible viewport** is flat background color with no functional, experiential, or grounding visual element (especially common at the bottom of focused calculators, empty chat states, single-card landing wrappers, or 2-column desktop splits when one pane is waiting/unselected).
2. **Diagnose Why the Space Is Empty**:
   - *Focused Single Tool* (e.g., calculator, converter, quick form): Add a **Contextual Companion / Field Reference Card** below the result (formula breakdown, domain benchmarks, sanity ranges, recent history).
   - *Cold Start / First-Run Screen* (e.g., blank AI chat, blank canvas): Replace tiny 1-button prompts with an **Experiential Welcome Canvas** (custom vector emblem + 3–4 tactile starter scenario cards in a crisp grid).
   - *Wide Desktop Asymmetric Split*: Ensure the secondary/preview pane never collapses into an empty box while items exist — show a live overview preview (e.g., all pins on a map, summary stats, or live visual preview).
   - *Centered Focus Dialog / Auth*: Keep intentional outer margins clean, crisp card shadows/borders, and balanced vertical proportions so the dialog floats with confidence.
3. **Reject Fake Placeholder Photos**: For operational/B2B tools, never insert generic stock photos just to "take up pixels". Use lightweight bespoke **inline SVG brand illustrations**, compact **contextual diagrams**, or **real utility cards** instead.

### 2. Purposeful Empty States Audit

Ban bare text boxes like `"אין נתונים עדיין"` or `"No results found."` sitting alone in whitespace. Every empty or zero-match state **MUST** have all 3 elements:

1. **Custom Visual Anchor**: A crisp, lightweight inline SVG illustration tailored to the product's palette and domain (distinctive icon composition, blueprint silhouette, muted background ring — never an oversized 5MB bitmap).
2. **Human-Centered Context**: One headline + one concise explanatory sentence stating *why* it's empty and *what* happens next (e.g., filtered out vs. truly empty vs. offline cache).
3. **1–2 Clear Recovery / Next Actions**: Direct `min-h-[44px]` buttons right inside the empty card (`"נקה סינון"`, `"פתח קריאה חדשה"`, `"עבור לקטלוג"`).

### 3. Loading & Perceived-Speed Audit

Ban bare `"טוען..."` / `"Loading..."` text paragraphs:

1. **Structural Skeletons**: Replace loading strings with `animate-pulse` Skeleton Cards that mirror the exact geometry of the real list, chat bubble, or map card (header pill, body lines, action chip).
2. **Non-Blocking Feedback**: Prefer partial/cached content with subtle sync indicators over full-screen spinners whenever local/stale data is already available.

### 4. Visual Hierarchy, Typography & Surface Craft

Check every rendered viewport for:

- **Clear Focal Anchor**: One unmistakable primary focal card/action per screen; secondary pills remain calm and recessed.
- **Typography & Directionality (`RTL / LTR`)**: Technical codes, SKUs, phone numbers, units (`V`, `A`, `m/s`, `Ω`), and numbers stay clean and un-garbled inside RTL prose (`dir="ltr"` / `font-mono` where appropriate).
- **Interactive Affordance & Density Rhythm**: Consistent border radii, subtle surface contrast (`surface` vs `surface-container-lowest`), clear separation between headers, filters, and data cards, `min-h-[44px]` hit areas, and zero horizontal overflow (`scrollWidth <= innerWidth`).
- **High-Contrast / Harsh-Environment Readiness**: Readable muted labels (avoid ultra-low-contrast `#D1D5DB` body text), plus `.high-contrast` support where field operators work in sunlight or dark spaces.

### 5. Mandatory 5-Question Visual Critic Gate

Before finishing any audit or UI task, pass all 5 questions in [Visual Density, Dead Void & Empty-State Patterns](./references/visual-density-and-empty-states.md):

1. Does any viewport look **> 35% dead background void** without deliberate sculptural calm?
2. Are **all empty/zero-search/zero-filter states** upgraded with visual SVG anchors + recovery CTAs?
3. Are **all loading states** rendered as structured skeleton placeholders instead of bare text?
4. Would replacing the empty void with a **stock placeholder photo** hurt trust or look generic — and did we instead supply domain-specific experiential or reference value?
5. Have both **Desktop (`1440×900`)** and **Mobile (`390×844`)** rendered screenshots been visually inspected after edits?

---

## Companion Workflow with `pm-product-review`

Run `pm-product-review` first or alongside `ux-ui-review`:
- `pm-product-review` ensures **what** the screen lets the human decide and zero post-click scroll friction.
- `ux-ui-review` ensures **how** every state — populated, cold-start, empty, filtered-out, and loading — feels cohesive, intentional, tactile, and alive.
