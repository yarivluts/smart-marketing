# PM Audit Anti-Patterns, Agency Matrix & Review Rubric

Reference guide for [pm-product-review](../SKILL.md).

---

## 1. The 6 Cognitive Traps in PM Audits

| Trap | What It Looks Like | Why It Breaks Products | How to Catch It |
|---|---|---|---|
| **1. Anchoring Bias** | Auditing the existing home page layout line-by-line assuming the hero card, tabs, or column order are "correct" | Misses structural flaws in the core landing experience | Ask: *"If I deleted this screen and interviewed 5 users first, would I design this entry point?"* |
| **2. Dispatch-First / Top-Down Bias** | Designing around what managers wish happened (strict queue, fixed sequence, mandatory steps everywhere) | Workers with local field context ignore or game the system | Ask: *"What happens on-site today that never enters the database?"* |
| **3. Hero-Card Control Theft** | Putting one huge "Next Task / Recommended Action" card at the top of the screen | Subtly forces an algorithmic choice and hides alternatives below the fold | Check if picking an alternative takes >= 2 scrolls or more clicks than the default |
| **4. Feature-Checklist Tunnel Vision** | Auditing only domain checklists, compliance forms, and missing buttons | Ships compliant software with agonizing daily friction | Trace the first 30 seconds of a typical morning session step by step |
| **5. Demo-Driven Bloat** | Keeping flashy AI widgets, extra charts, or vanity KPIs that look good in screenshots | Crowds out real actions, increases cognitive load and vertical scroll | Ask for each card: *"Which exact decision changes if this disappears?"* |
| **6. Desktop-Only / No-Click Blindness** | Judging UX from static screenshots instead of clicking buttons on desktop + mobile | Misses post-click off-screen expansions, stale scroll positions, and deep forms | Click every primary CTA at `390×844` and `1440×900` and measure viewport position |

---

## 2. User Agency Decision Matrix

Use this matrix whenever deciding whether software should **Enforce**, **Assist**, or **Defer**:

| Decision Category | Software Role | UX Pattern to Use | Anti-Pattern to Avoid |
|---|---|---|---|
| **Safety / Compliance / Regulatory Gates** (e.g., lockout checks, unresolved active hazards, mandatory audit trails, permissions) | **Enforce (Hard Gate)** | Explicit checklist/gate blocking completion until cleared, with clear blocker reason | Soft warnings users click past blindly, or hidden blockers |
| **Work Order / Route / Queue Sequencing** (which client, site, or ticket to handle next) | **Assist (User Chooses)** | Selectable list + filter/sort + interactive map/pins + ETA/urgency badges -> user taps *"Select / Go"* | Auto-picking one top hero card or forcing a rigid "Next Job" order |
| **Navigation & External Context** (maps, directions, customer contact) | **Familiar Primitive** | Trusted map platform (e.g., Google Maps) + 1-tap handoff (`Waze`, `Google Maps`, call/WhatsApp) | Custom schematic SVG diagrams pretending to be maps |
| **Diagnostics & Next-Best-Action Suggestions** | **Recommend Only** | Ranked hints, likely causes, expandable playbooks with instant search | Locking the user into a single forced script without override |
| **Irreversible / Financial / Customer-Facing Actions** (billing, deletes, public notices) | **Confirm Explicitly** | Clear preview + explicit confirmation step | Silent auto-execution or buried toggles |

---

## 3. Zero-Scroll & Post-Click UX Rubric

Verify every audited flow against these concrete pass/fail rules on **Desktop (`1440×900`)** and **Mobile (`390×844`)**:

- [ ] **Top-Reset Guarantee**: Navigating to any new page, sub-page, or major tab resets `window.scrollY === 0`.
- [ ] **In-Place Selection Feedback**: Selecting an item in a list shows its action card / map pin / summary in the visible viewport without manual scrolling.
- [ ] **No Below-the-Fold Expanders**: Clicking *"Escalate"*, *"Add Item"*, *"Playbooks"*, or *"Filters"* either opens a **centered Modal Dialog** or switches an **in-place tab**, never appending content off-screen.
- [ ] **Sticky Compact Chrome**: Detail and emergency screens keep critical status/CTA headers compact so tabs and primary controls remain visible above the fold.
- [ ] **Segmented Tabs Over Vertical Walls**: Pages with 3+ distinct responsibilities (e.g., Overview / Safety / Specs, Status / Tickets / Quotes) split into tabs rather than stacking > 1.5× viewport height.
- [ ] **Bounded Multi-Step Wizards**: Completion/onboarding forms with > 4 fields or mixed sections use a sticky-header / sticky-footer step wizard rather than a single 600px+ scroll sheet.
- [ ] **Zero Horizontal Overflow**: `document.documentElement.scrollWidth <= window.innerWidth` on every screen and modal.

---

## 4. Mandatory 5-Question Devil's-Advocate Gate

Answer all 5 questions explicitly before finalizing any PM review:

1. **Agency Check**: *Where does this product currently decide something on the user's behalf that the user knows better in real life?*
2. **Workaround Check**: *If an experienced user uses this for 8 hours a day, which step will they bypass via WhatsApp, calls, spreadsheets, or memory — and why?*
3. **Hero/Default Bias Check**: *Does the landing screen force a single "Next Item" or bury equal alternatives below the fold?*
4. **Cut-List Check**: *Name at least 2 UI blocks, cards, or controls in this product that add visual noise or scrolling without pulling their weight.*
5. **Post-Click Friction Check**: *On a `390×844` mobile phone, after tapping the top 3 buttons in the app, is the resulting UI immediately visible without scrolling or losing context?*

---

## 5. Standard PM Audit Output Template

```markdown
# PM & UX Product Audit — <Product Name>

## 1. Real-World Operator Mental Model
- **Primary Operator**: ...
- **First 3 Decisions on App Open**: ...
- **Critical Off-Screen Context Software Cannot See**: ...

## 2. P0 — User Agency & Control Findings ("Who Decides?")
- **[Screen / Flow]**: What the app dictates today -> Why reality breaks -> Exact fix (Assist vs. Enforce).

## 3. P0/P1 — Domain Workflow Gaps & Shadow Workflows
- **Missing Real-World Flows**: ...
- **Cut / Demote List** (remove clutter, redundant cards, vanity widgets): ...

## 4. P1 — Zero-Scroll & Post-Click Friction Findings
- **Desktop (`1440×900`) & Mobile (`390×844`) issues**: ...
- **Component pattern changes** (segmented tabs, centered modals, step wizards, mobile view switchers): ...

## 5. Devil's-Advocate Self-Check Answers
1. Agency: ...
2. Workarounds: ...
3. Hero/Default Bias: ...
4. Cut List: ...
5. Mobile Post-Click Visibility: ...
```
