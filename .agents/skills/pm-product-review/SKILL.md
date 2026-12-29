---
name: pm-product-review
description: >-
  Conducts a Product Management (PM), workflow, and UX audit of any application,
  screen, or product specification. Use whenever the user asks for a PM review,
  product audit, UX critique, workflow research, feature prioritization, or
  pre-launch readiness check — especially to uncover control/agency flaws,
  real-world practitioner gaps, unnecessary UI bloat, and post-click scrolling friction.
---

# Product Management & Workflow Audit (`pm-product-review`)

Audit products from the perspective of the **real-world human operator**, not the software layout or top-down admin fantasies. Never confuse checking whether existing buttons work with questioning whether the product's mental model, user agency, and interaction flow make sense.

Before starting, read [Anti-Patterns, Agency Matrix & Review Rubric](./references/anti-patterns-and-rubric.md).

---

## Core Operating Principle

> **Software sees the database; the practitioner sees reality.**
> Never let an app steal operational decisions where humans hold critical off-screen context, and never let UI chrome or vertical bloat bury an action below the fold.

---

## Step-by-Step Audit Procedure

### 1. Anti-Anchoring & Real-World Decision Mapping (Do This First)

Before listing missing features or bugs, map reality **ignoring the current UI**:

1. **Identify the primary operator(s)** and secondary stakeholders (e.g., field worker, dispatch/manager, end-customer/approver).
2. **List the first 3 real-world decisions** the primary user makes before and right after opening the app (e.g., *"Which site/task should I tackle next?"*, *"What can I finish with what I have on hand?"*).
3. **List off-screen context invisible to the software** (physical constraints, traffic/parking, human availability, inventory in hand, client urgencies, informal calls/messages).
4. **Reset baseline assumptions**: Treat the existing home screen, navigation order, and hero cards as **unverified hypotheses**, never as given structure.

### 2. User Agency & Control Audit ("Who Decides?")

Inspect every screen and workflow for places where the app oversteps:

- **Spot Dispatch-First / Algorithm-Knows-Best Hubris**: Flag anywhere the app picks a single "Next Item", locks execution order, or auto-routes without explicit user selection.
- **Spot Hero-Card Control Theft**: Flag oversized "Recommended / Next Up" banners on landing views that push real choices off-screen and pressure users down one rigid path.
- **Apply the Agency Boundary Rule**:
  - **Enforce / Gate**: Hard safety, regulatory/compliance, permissions, and irreversible destructive actions.
  - **Assist / Recommend**: Routing, prioritization, next task selection, triage, and diagnostics — offer sorting, filters, badges, and comparisons, while letting the human choose and override effortlessly.
  - **Never Fake Consensus**: If the operator disagrees with an algorithmic default, they will work around the app (spreadsheets, WhatsApp, memory), destroying data integrity.

### 3. Domain Reality & Shadow-Workflow Research

Benchmark the product against actual practitioner workflows (local laws/customs + global best practices):

1. **Hunt for Shadow Workflows**: Where would a real user abandon the app for WhatsApp, phone calls, paper checklists, sticky notes, or external calculators? Every shadow workflow signals a missing or high-friction product flow.
2. **Audit Stress & Degraded States**: Check what happens offline, under time pressure/emergencies, on bright mobile screens, or with one hand free.
3. **Separate Practitioner Value from Vanity Chrome**: Distinguish operational tools that save minutes or prevent mistakes from manager-pleasing dashboards or decorative AI widgets.
4. **Prefer Familiar External Primitives Over Bespoke Clones**: When users already rely on an ecosystem standard (e.g., Google Maps / Waze for navigation and site pins, native dialers, standard export/share sheets), integrate or mirror the trusted primitive rather than inventing an unfamiliar custom widget unless domain physics strictly require it.

### 4. Cut List & Feature Value Audit

A real PM audit subtracts as decisively as it adds. For every major screen, ask:

- What widgets exist **only because someone thought of them once** or for sales demos?
- What status badges, metrics, or duplicate CTAs create noise without changing a single user decision?
- Produce an explicit **Cut / Demote List** alongside feature additions.

### 5. Interaction Friction & Zero-Scroll UX Audit

Verify ergonomics across **both Desktop (`1440×900`) and Mobile (`390×844`)**:

1. **Navigation Scroll Reset**: Switching primary tabs or entering/exiting detail pages MUST reset viewport scroll to the top (`scrollY === 0`) unless explicitly restoring a feed position.
2. **Post-Click Visibility (`Zero-Scroll Action-First`)**: Clicking a button, filter, selector, or quick tool must reveal its result **inside the current viewport** — never silently expand content 400px below the fold.
3. **Replace Vertical Stacking Bloat**:
   - Long vertical forms -> **Bounded multi-step wizards** with sticky header/footer and step validation.
   - Multi-section detail pages -> **Sticky compact header + segmented tabs** (3 tabs max where practical).
   - Inline accordions/drawers that push content down -> **Centered modal dialogs** (with Escape/close) or **in-place view switchers** (e.g., Queue ↔ Map on mobile).
   - Tall hero banners -> Compact greeting/KPI pills so primary actions stay above the fold.
4. **Zero Horizontal Overflow**: Verify `scrollWidth <= clientWidth` on all mobile and desktop states.

### 6. Mandatory Adversarial Self-Check Gate

Before drafting final recommendations, explicitly answer every item in the **5-Question Devil's-Advocate Gate** inside [Anti-Patterns, Agency Matrix & Review Rubric](./references/anti-patterns-and-rubric.md). If any screen fails Gate Q1 ("Does the app decide for the user where they know better?") or Q4 ("Did I just audit existing buttons instead of questioning the screen's purpose?"), revise the findings before proceeding.

### 7. Structured Output & Verification

Present findings using the **Standard PM Audit Output Template** in [Anti-Patterns, Agency Matrix & Review Rubric](./references/anti-patterns-and-rubric.md), ordered by impact:

1. **P0 — Mental Model & User Agency Flaws** ("Where the app fights reality or steals decisions")
2. **P0/P1 — Real-World Workflow Gaps & Cut List** ("Missing critical flows + clutter to remove")
3. **P1 — Interaction & Zero-Scroll UX Fixes** ("Post-click scrolling, bloated stacks, weak defaults")
4. **P1/P2 — Trust, Edge States, Offline & Security**

> **Visual Composition & Empty-State Companion**: For visual UX/UI polish (catching > 35% dead voids, replacing bare `"Loading..."` strings with skeletons, and upgrading bare empty states with branded SVG visuals and experiential starter/reference canvases), also apply the companion **`ux-ui-review`** skill (`C:\Users\yariv\.gemini\config\skills\ux-ui-review\SKILL.md`).

Whenever implementing approved fixes, verify behavior live in both **Desktop (`1440×900`) and Mobile (`390×844`)** viewports: confirm `scrollY === 0` after route/tab changes, confirm triggered targets sit inside the viewport, confirm zero console/page errors, and visually inspect rendered screenshots.
