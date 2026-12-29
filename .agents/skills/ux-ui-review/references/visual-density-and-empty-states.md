# Visual Density, Dead Void & Empty-State Patterns

Reference guide for [ux-ui-review](../SKILL.md).

---

## 1. Dead Void Diagnostic Matrix

| Pattern / Symptom | What It Looks Like | Right Remedy | Wrong Remedy (Never Do) |
|---|---|---|---|
| **Bare Tool Below-Fold Void** | Calculator or small widget occupies top 40% of screen; bottom 60% is blank gray | Add a **Contextual Field Reference Card** (live formula, standard reference benchmarks, domain verification tip) | Stretching inputs vertically with huge padding or inserting random stock photos |
| **Cold-Start Blank Chat / Workspace** | Empty chat area with 1 floating prompt pill and 400px empty white box | Build an **Experiential Welcome Canvas** (custom vector badge + 2×2 scenario starter cards + context hint) | Pre-populating fake user/AI chat messages pretending the user asked something |
| **Bare Text Empty State** | Single centered gray line: `"אין התראות עדיין"` / `"No orders found"` | **Branded `EmptyStateCard`**: custom SVG emblem + bold headline + 1-line why + 1–2 `min-h-[44px]` CTA buttons | Leaving bare text or showing broken/corny clip-art |
| **Bare Text Loading Box** | Single white box saying `"Loading..."` while layout jumps upon arrival | **Structured `CardSkeletonList`** mimicking exact card/map/chat rows (`animate-pulse`) | Blocking the entire viewport with a centered modal spinner |
| **Wide Desktop Asymmetric Empty Pane** | Right column has rich list; left preview pane sits empty until user taps | Render default live overview (all map pins, summary brief, or interactive quick-start guide) | Auto-selecting item #0 aggressively and pretending the user chose it |

---

## 2. Placeholder Photo vs. Branded Vector & Utility Rule

Ask before adding imagery to fill space:
- **Editorial / Marketing / Consumer Discovery** (hero banners, lifestyle landing pages, onboarding storytelling): High-craft domain imagery or rich interactive product previews add emotional warmth.
- **Daily Practitioner / Field / SaaS Workspaces** (dispatch tables, diagnostics, calculators, work queues): **Generic stock photos feel like bloat.** Prefer:
  1. **Bespoke inline SVG emblems/spot illustrations** locked to the product palette (e.g., charcoal + primary accent on soft tinted circle).
  2. **Contextual Cheat-Sheets & Live Previews** that turn empty space into genuine time-saving utility.
  3. **True Technical Visuals** (schematics, QR tags, maps, annotated diagrams) when real domain media applies.

---

## 3. Standard Empty-State & Skeleton Checklist

Verify across every screen, tab, and modal filter state:
- [ ] Zero bare-text `"Loading..."` / `"טוען..."` boxes — structured skeletons match the target card/list layout.
- [ ] Zero bare-text `"No results"` / `"אין נתונים"` states — all empty states render visual anchor + explanation + recovery/creation CTA.
- [ ] Filtered-empty state provides a **1-tap `"Reset Filters / Clear Search"`** button inside the empty card itself.
- [ ] Blank-start screens (Copilot/Studio/Calculators) fill dead voids with **starter scenarios or companion reference benchmarks**.
- [ ] Mobile (`390×844`) and Desktop (`1440×900`) screenshots visually inspected: zero dead voids > 35%, zero clipping, zero horizontal overflow (`scrollWidth <= innerWidth`).

---

## 4. Mandatory 5-Question Visual Critic Gate

1. **Dead Void Check**: *Looking at a `390×844` mobile screenshot and a `1440×900` desktop screenshot, does any screen look > 35% unfinished empty background?*
2. **Empty State Empathy**: *If a list, search, or tab has 0 items right now, does the UI explain why cleanly with a visual anchor and a 1-tap next step?*
3. **Loading Grace**: *Does every async fetch render skeleton geometry instead of a jarring single-line text jump?*
4. **Placeholder Honesty**: *Did I avoid cheesy stock photos and instead enrich empty areas with domain-authentic SVG craft, live maps, or useful field reference data?*
5. **Contrast & Craft**: *Are labels, badges, monospace codes, and touch targets (`>= 44px`) crisp and legible in both standard and high-contrast modes?*

---

## 5. Standard UX/UI Visual Audit Output Template

```markdown
# UX/UI Visual & Experiential Audit — <Product Name>

## 1. Dead Void & Composition Findings
- **[Screen / Viewport]**: Where empty void appears -> Why it feels sparse -> Chosen experiential/reference/visual fix.

## 2. Empty States & Zero-Match Paths
- **[Tab / Filter / State]**: Current bare message -> Branded illustration + context copy + recovery CTAs.

## 3. Loading Skeletons & Perceived Speed
- **[Screen / Async Block]**: Current `"Loading..."` fallback -> Structural skeleton variant to apply.

## 4. Hierarchy, Typography & Visual Craft
- ...

## 5. 5-Question Visual Critic Verification
1. Dead Void (< 35%): ...
2. Empty States (SVG + CTA): ...
3. Loading Skeletons: ...
4. Authenticity (No stock bloat): ...
5. Desktop & Mobile Visual Check: ...
```
