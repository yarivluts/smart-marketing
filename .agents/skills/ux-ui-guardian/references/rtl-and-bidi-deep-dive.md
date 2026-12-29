# RTL & Bidirectional (BiDi) Deep Dive

Code-verifiable Do / Don't rules distilled from Material Design 3 Bidirectionality, Apple HIG Right-to-Left, and Ahmad Shadeed's *RTL Styling 101*.

---

## 1. Document Direction & Layout Flow

- **Do**: Set `dir="rtl"` and the matching `lang` (`lang="he"`, `lang="ar"`) on the root `<html>` element so browser layout, scrollbars, grid column order, flex axes, and native controls mirror natively.
- **Do**: Anchor primary reading starts, navigation rails/drawers, and leading icons to `inline-start` (right in RTL); place secondary utilities and dismiss (`X`) triggers at `inline-end` (left in RTL).
- **Don't**: Apply `direction: rtl` ad-hoc on isolated inner divs while leaving `<html dir="ltr">`.
- **Don't**: Use `justify-end` or `items-end` in RTL to push items to the right—when `dir="rtl"` is active, `start` already aligns to the right (`inline-start`); using `end` creates a double-negation bug that shoves content to the far left.

## 2. Mirroring Matrix: What Flips vs. What Stays LTR

| UI Element / Icon | RTL Behavior | Implementation Rule |
|---|---|---|
| Back / forward arrows, breadcrumbs, pagination chevrons, side-drawer chevrons | **MIRROR** | Apply `rtl:-scale-x-100` (or `[dir="rtl"] svg { transform: scaleX(-1); }`) |
| Directional action icons (Send, Reply, Forward, Undo/Redo, Indent, List bullets, External-link arrow) | **MIRROR** | Flip horizontally so flow matches `inline-start` → `inline-end` |
| Linear progress bars, sliders, steppers, wizard sequence, off-canvas drawer entry edge | **MIRROR** | Flow right-to-left; slide drawers from `inline-start` |
| Symmetrical / universal objects (Checkmark, Gear, Camera, Trash, Lock, Bell, User, Wi-Fi, Battery, Brand logos) | **DO NOT MIRROR** | Keep standard orientation |
| Magnifying glass (search) | **DO NOT MIRROR** (unless strongly angled as directional arrow) | Keep neutral orientation unless design system specifies mirrored variant |
| Media & time controls (Play, Pause, Rewind/Fast-Forward, Scrubbers, Clocks, Circular progress, Clockwise refresh) | **DO NOT MIRROR** | Time, clock hands, and media playback progress L→R universally |
| Data charts, numeric axes, and Hebrew/technical timelines | **DO NOT MIRROR** (by local convention) | Keep X-axis chronological L→R unless localized requirement states otherwise |

## 3. CSS Logical Properties vs. Physical CSS Traps

- **Do**: Exclusively use CSS Logical Properties for layout, spacing, borders, alignment, and corners:
  - Margin/Padding: `margin-inline-start/end` (`ms-*` / `me-*`), `padding-inline-start/end` (`ps-*` / `pe-*`), `margin-block-*`, `padding-block-*`.
  - Positioning: `inset-inline-start/end` (`start-*` / `end-*`), `inset-block-start/end`.
  - Borders & Radii: `border-inline-start/end` (`border-s-*` / `border-e-*`), `border-start-start-radius` (`rounded-ss-*`, `rounded-se-*`, `rounded-es-*`, `rounded-ee-*`).
  - Text Alignment: `text-align: start` / `text-align: end` (`text-start` / `text-end`).
- **Do**: Explicitly mirror CSS properties that **remain physical** even under `dir="rtl"` via `[dir="rtl"]` or `rtl:` variants:
  - `transform: translateX(-100%)` → `[dir="rtl"]`: `translateX(100%)` (off-canvas drawers, carousels, hover nudges).
  - `linear-gradient(to right, ...)` → `[dir="rtl"]`: `linear-gradient(to left, ...)` (edge fade masks, skeleton shimmers, scrims).
  - Horizontal `box-shadow` X-offsets (`4px 0 ...` → `-4px 0 ...`) and directional `background-position`.
- **Don't**: Use physical `left`, `right`, `ml-*`, `mr-*`, `pl-*`, `pr-*`, `text-left`, `text-right`, or `rounded-l-*` / `rounded-r-*` in layout code, or assume `translateX` and `linear-gradient` mirror automatically.

## 4. BiDi Token Isolation: Numbers, Currencies, Times, Phones, URLs

- **Do**: Wrap every signed number (`-67,100`), currency value (`-₪1,250`, `-$49.00`), ratio (`2/8`, `15/23`), time or range (`19:30–21:00`), phone number (`+972-50-123-4567`), email, URL, OTP code, and technical token inside `<span dir="ltr" style="unicode-bidi: isolate">` with `font-variant-numeric: tabular-nums`.
- **Do**: Wrap dynamic mixed-language user-generated strings (e.g., an English guest or company name embedded in a Hebrew sentence) in `<bdi>` so surrounding punctuation does not jump.
- **Do**: Format all numbers, currencies, percentages, and dates via `Intl.NumberFormat` and `Intl.DateTimeFormat`; keep numeral scripts consistent across the entire UI (never mix Eastern Arabic-Indic `٠١٢` with Western `012`) and keep currency decimals consistent within a view (`0` or `2` decimals, never mixed).
- **Do**: Add `translate="no"` on brand names, code tokens, and identifiers so browser auto-translate leaves them intact.
- **Don't**: Render un-isolated negative currency values in RTL flow (causes minus sign inversion such as `1,250₪-`), or mix raw integers (`1065`) alongside formatted numbers (`58,600`).

## 5. RTL Inputs, Truncation & Mixed Paragraphs

- **Do**: Force `dir="ltr"` on `<input>` fields expecting phone numbers (`type="tel"`), emails (`type="email"`), URLs (`type="url"`), and numeric/API codes so typed digits and symbols flow L→R; align localized RTL placeholders to `inline-start` while empty (`placeholder:text-right` or `text-start` when empty).
- **Do**: Add `dir="auto"` on single-line truncated elements (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap`) that may display either RTL or LTR content (filenames, emails, mixed titles) so the browser places the ellipsis at the true end of that string's reading direction.
- **Do**: Follow the Apple HIG paragraph direction rule: align short 1–2 line UI copy to the interface direction (`text-align: start`), but align multi-line paragraphs (`>= 3` lines) in an embedded foreign language to that paragraph's own language direction (`dir="auto"` or explicit `dir="ltr"`).
- **Don't**: Truncate LTR strings inside an RTL container without `dir="auto"` (clips the beginning of the string or places `…` on the wrong edge), or force phone/URL inputs to type right-to-left.
