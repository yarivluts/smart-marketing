# Ergonomics, Action Menus & Usability Heuristics

Code-verifiable Do / Don't rules distilled from Apple HIG (Menus, Pull-Down/Pop-Up/Context Menus), Laws of UX (Hick, Fitts, Jakob, Miller), Nielsen Norman Group's 10 Usability Heuristics, and Vercel Web Interface Guidelines.

---

## 1. Decision Load, Chunking & Familiarity (Hick, Miller, Jakob)

- **Do**: Enforce toolbar action caps (`<= 2` controls on mobile, `<= 3` on desktop; Hick's Law) and chunk menus, navigation groups, and settings into sets of `3–5` items (max `7 ± 2`; Miller's Law) separated by `<div role="separator">` or clear section labels.
- **Do**: Apply Progressive Disclosure: show only primary task controls on initial view and move secondary/advanced controls into Accordions, Segmented Tabs, Actions Dropdowns, or Bottom Sheets; split dense multi-part forms into clear steps.
- **Do**: Honor Jakob's Law and web conventions: use `<a href>` / `<Link>` for navigation (preserving Cmd/Ctrl+click, middle-click, right-click new tab) and `<button type="button">` strictly for actions; persist filters, tabs, sort, pagination, and open panels in URL query params so Refresh and Back/Forward preserve state and scroll position.
- **Don't**: Attach click handlers to `<div>` or `<span>` for buttons/links, expose every feature as sibling toolbar buttons, or break browser Back/Forward navigation.

## 2. Action Menu Anatomy (Apple HIG Patterns)

- **Do**: Pick the exact menu pattern matching the interaction:
  - **Labeled Pull-Down / Actions Button** (`Actions ▾`): `>= 3` transient commands acting on the view/entity (selecting an item runs the command immediately and closes). Never hide the single Primary CTA inside it; if only `1–2` commands exist, render direct controls instead.
  - **Split / Primary Menu Button** (`+ Add ▾`): collapses sibling creation or save variants (*Add Round / Square*, *Save / Save Draft*) into one trigger.
  - **Pop-Up / Select Control**: chooses one mutually exclusive persistent state and displays the active selection with a checkmark.
  - **Row / Context `⋮` Menu**: concise set of item-specific frequent actions on repeating table/list rows (`aria-label="Row actions"`).
- **Do**: Order menu items deterministically: (1) highest frequency first, (2) grouped related utilities, (3) `<div role="separator">`, (4) **Destructive actions** isolated at the bottom in semantic danger styling.
- **Do**: Append an ellipsis `…` to a menu item **only** when it opens a follow-up dialog or prompt needing further user input (`"Rename…"`, `"Export as…"`), never on immediate commands (`"Copy link"`, `"Duplicate"`).
- **Do**: Anchor open menus with logical coordinates (`inset-inline-end: 0`) + viewport collision flipping; cap menu depth at `<= 1` level (avoid deep cascading submenus). For grouped tooltips, delay the first hover (`~400ms`) and open subsequent peer tooltips immediately (`0ms`).
- **Don't**: Render both exposed secondary utility buttons *and* an orphaned `⋮` menu in the same toolbar, or use a pull-down menu when users need to see a currently selected option.

## 3. Error Prevention, Slips vs. Mistakes & Recovery (NN/g #1, #3, #5, #9)

- **Do**: Prevent **slips** (accidental taps) by isolating destructive triggers away from primary CTAs, keeping `>= 8px` gap between adjacent controls, and trimming accidental trailing whitespace from text inputs on blur/submit.
- **Do**: Prevent **mistakes** (mental-model mismatches) with smart defaults, accurate `type` / `inputmode` / `autocomplete` / `spellcheck="false"` (on emails/codes/usernames), example placeholders ending in `…`, and inline help text beside fields (inline help first, tooltips last resort).
- **Do**: Keep the Submit button **enabled** until submission starts (clicking an incomplete form should reveal inline validation and focus the first invalid field); once submitted, disable re-submission in-flight, preserve button dimensions with an inline spinner, keep the original verb + `…` (`"Saving…"`), and guard with idempotency.
- **Do**: Match destructive guardrails to reversibility:
  - **Reversible** (archive, remove row, soft-delete): apply optimistically and surface an `aria-live="polite"` toast with an immediate **Undo** button (`5–10s` window); roll back cleanly if the request fails.
  - **Irreversible / High-stakes** (delete account, purge data, revoke access): require a Confirmation Dialog with an explicit verb CTA (`"Delete Guest"`—never `"OK"` or `"Yes"`).
- **Do**: Warn before leaving dirty forms (`beforeunload` / router guard); add a `150–300ms` show-delay and `300–500ms` minimum visible time for transient loaders/skeletons to prevent flicker.
- **Don't**: Block keystrokes on numeric inputs (`onKeyDown` preventing characters—allow typing and validate inline), block pasting (`onPaste` + `preventDefault`—breaks password managers and 2FA OTPs), validate red errors on the very first keystroke, or wipe user input on server error.

## 4. Active-Voice Microcopy & Constructive Errors

- **Do**: Write button and action labels in active, end-user domain language using specific verb + object (`"Save API Key"`, `"Publish Event"`—not `"Submit"`, `"Continue"`, or backend jargon like `"Webhook config"`).
- **Do**: Keep action vocabulary identical end-to-end (trigger `"Publish"` → pending `"Publishing…"` → confirmation toast `"Published"`).
- **Do**: Write error messages that state (1) what happened and (2) how to fix it, without apologizing (`"API key expired. Generate a new key in Account Settings."`), and end all loading/processing labels with `…`.
- **Do**: Use numerals for counts (`"8 guests"` not `"eight guests"`), concise second-person phrasing, and redundant status cues (icon/text + color, never color alone).
- **Don't**: Use vague errors (`"Invalid input"`, `"Something went wrong"` with no Retry/fix link), passive voice (`"Changes will be saved"`), or dead-end empty/error states with no primary next step.

## 5. Touch, Pointer & Keyboard Ergonomics (Fitts's Law & WAI-ARIA APG)

- **Do**: Enforce `>= 44×44px` touch targets on mobile (`40px` hard floor) and expand small desktop icon hit targets to `>= 24×24px`; make checkboxes/radios and their `<label>` a single continuous hit target with zero dead gaps; place frequent mobile CTAs in the bottom thumb zone.
- **Do**: Apply `touch-action: manipulation` on interactive controls (eliminates double-tap zoom delay), configure `-webkit-tap-highlight-color` intentionally, and set `overscroll-behavior: contain` inside modals, drawers, and bottom sheets.
- **Do**: Apply `overscroll-behavior: none` on `<html>` **only** inside `@media (pointer: fine)` to suppress desktop rubber-banding while preserving mobile pull-to-refresh on touch devices.
- **Do**: Disable text selection and set `inert` on surrounding/dragged elements during drag operations; ensure every drag, swipe, pinch, or path gesture also has a tap/click and keyboard alternative (WCAG 2.2).
- **Do**: Implement complete WAI-ARIA APG keyboard ergonomics: visible `:focus-visible` ring (never bare `outline: none`), `:focus-within` on compound controls, focus trap + focus restoration when dialogs/menus close, `Enter` submits single/last input, `Cmd/Ctrl+Enter` submits `<textarea>`, `Escape` closes overlays, `ArrowUp`/`ArrowDown` navigates menus, skip-to-content link, and ensure sticky headers/footers never obscure focused elements.
- **Don't**: Disable browser pinch-zoom (`user-scalable=no` or `maximum-scale=1`), use `autoFocus` on mobile inputs (causes keyboard viewport jump), or strip keyboard focus outlines without an accessible replacement.
