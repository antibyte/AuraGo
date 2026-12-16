# Homepage Studio visual editor: professional free-form editor

Date: 2026-12-15. Branch: `feat/homepage-editor-pro`. Worktree: `.worktrees/hp-editor`.

Goal (user, German): improve the Homepage Studio WYSIWYG editor dramatically, so that it stands up to
professional products in features and power. Free arrangement with drag and drop must be perfect.

## 1. What is wrong today

- Blocks can only be stacked, or put in a 2/3 column row. Nothing can be placed freely.
- Drag uses HTML5 DnD: no live movement, no snapping, no guides, no Escape, no touch parity.
- No resize, no multi-selection, no z-order, no nudge, no zoom or pan, no context menu, no layers.
- Every change rebuilds the whole shadow DOM (`innerHTML`), re-decoding all embedded images. Undo stores the
  page as JSON text including every image, so a photo page keeps only a few steps.
- Only three element colours, eight fonts, no gradients, effects, shapes, icons, section presets or recovery.

## 2. Principles

1. **What you drop is what you get.** An element's on-screen rectangle just before the drop equals its rectangle
   after the redraw (tolerance 1 CSS px at zoom 1). Nothing else on the page moves on a drop.
2. **Free by default.** Elements dropped on the page stay where they were dropped. Structured sections keep
   working, and any of them can become a free section without changing how it looks.
3. **Static output.** Exported pages stay one HTML file without scripts. Free sections compile to CSS grid.
4. **Old pages stay byte-identical.** `parse()` re-serializes and compares. The `styles` constant and the output
   for pages without new features must not change by a single byte. New CSS is emitted only when used.
5. **No server change.** `validStudioPage` stays as it is: no new tags, no attributes besides
   `lang charset name content class style id alt aria-hidden aria-label rel open src href`. Icons and masks
   use CSS `mask` with `data:image/svg+xml` URLs in `style` attributes or the style element. Never emit the words
   key, secret, password, pin, token, auth or credential directly followed by `:` or `=` (secret scanner).
6. No external assets. All text through i18n (`homepage_studio.builder_*`, 16 languages). Theme tokens only.

## 3. Document model additions (format stays "AuraGo Builder v1")

Section block `free`, a container with exactly one column, so paths keep the `section.0.item` scheme:

```
{ type:'free', pad:0, align:'left', radius:0, bg?, fg?, anchor?, design?,
  w:1120,                      // design width in px = page.width when created, 480..1600
  h:{ d:520, t?:480, m?:700 }, // minimum height per breakpoint, 40..6000
  cols:[[ item, ... ]] }       // array order = z-order, first = back
```

Items are ordinary blocks (every type except nav, columns, thirds, free, footer, space) plus:

```
f:{ d:[x,y,w,h], t?:[x,y,w,h], m?:[x,y,w,h] }  // integers; x may be negative; y >= 0; w,h >= 1
rot?: -180..180     name?: string <= 80     lock?: true     group?: 1..999
bleed?: 'x' | 'all'  // shape and image only: full page width / whole section background
```

Breakpoints: `d` (> 960 px container), `t` (641..960), `m` (<= 640). Reference content widths: `d` = `w`,
`t` = 720 (768 minus 2 x 24), `m` = 350 (390 minus 2 x 20). Frames are in the px of their reference width,
origin = top left of the content box.

- No item has `f.t` -> tablet uses the desktop frames, scaled. No item has `f.m` -> mobile uses the automatic
  stack (section 5). As soon as one item has `f.t`/`f.m`, the section is *manual* for that breakpoint; items
  without a frame there are appended below the others by the pure layout function.

New leaf types:

- `shape`: `{ kind:'rect'|'ellipse'|'triangle'|'diamond'|'star'|'arrow'|'line'|'blob'|'wave' }`; fill = `bg`,
  default `@accent`. Rendered as an empty `div` with `aria-hidden="true"` (clip-path, radius or mask).
- `icon`: `{ icon:'<id>', href:'', label:'' }`, colour = `fg`, Lucide outline icon by CSS mask, linked if `href`.

New `design` keys for all blocks (limits and choices live in `blocks.js`, CSS in `style.js`):
`font` 0..fonts-1, `weight` 300..900 (step 100), `caps` bool, `opacity` 10..100, `elevation`
none|soft|medium|strong, `fill2` colour + `angle` 0..360 (linear gradient bg -> fill2), `glass` bool, `hover`
none|lift|grow|glow|dim, `enter` none|fade|up|left|right|zoom, `filter` none|gray|sepia|warm|contrast|soft,
`mask` none|circle|arch|blob|hexagon (images), `minH` 0..1200 (sections), `edgeShape` none|slant|curve|wave (bottom
edge of a section), `sticky` bool (nav), `menu` wrap|burger (nav; CSS-only `<details>` menu up to 640 px).

Colour values: `#rrggbb` or a theme token `@paper`, `@ink`, `@accent` (-> `var(--paper)` ...). Theme tokens follow the
page colours. `B.resolve(page, c)` returns the hex value (contrast checks, colour inputs).

Fonts: append system stacks to `fonts` (never reorder). The block limit rises from 300 to 800.

`serialize()` numbers image data in **render order**; a free section renders its items in reading order, which can
differ from the array order. The numbering therefore comes from a walk in render order. Old pages keep their bytes.

## 4. Rendering a free section

```html
<section class="part free b3" style="..."><div class="inner"><div class="field">
  <div class="part heading b3-0-2" style="...">...</div> ...
```

DOM order = reading order (accessibility), stacking = `z-index` from the array index. CSS per section and breakpoint
(`--u` is one design pixel):

```
.b3>.inner>.field { --u:min(1px,calc((100cqw - 48px)/1120)); display:grid; justify-content:start; align-content:start;
  margin-inline-start:calc((100cqw - 1120*var(--u))/2 + MINX*var(--u));
  grid-template-columns:<column tracks>; grid-template-rows:<row tracks>; }
```

`compile(frames, height)`:

- Vertical lines = sorted unique `x` and `x+w`, plus 0 and the reference width. Horizontal lines = sorted unique `y`
  and `y+h`, plus 0 and the section height (or the lowest bottom if larger). Track = `calc(n*var(--u))`.
- The row that ends at the bottom line of an item whose height depends on its content (*auto* items: everything
  except shape, image, icon, button, divider) is `minmax(calc(n*var(--u)),auto)`. If the text needs more room on
  another screen or font, only content below that line moves down, and boxes that span the line grow with it.
- Item: `grid-area:r1/c1/r2/c2; min-width:0`. Text: `align-self:start`. Composite boxes (feature, price, quote with
  background, ...): stretch. Shapes and images that geometrically contain an auto item: stretch; otherwise
  `align-self:start;height:calc(h*var(--u))`. Buttons fill their frame, label centred. Icons fill their frame.
- Field scale: desktop/tablet-auto `min(1px,(100cqw - 48px)/w)`; tablet manual `(100cqw - 48px)/720`; mobile
  `min(1.25px,(100cqw - 40px)/350)`. The field is centred when the cap applies.
- Font size: `max(calc(n*var(--u)), floor)`; `n` per breakpoint from `fontSize(item,bp)`: desktop
  `headingSize` / `size` / type default, tablet `tabletSize` or `min(n, 15+(n-15)*.72)`, mobile `mobileSize` or
  `min(n, 16+(n-16)*.5)`, rounded. Floor: `min(n,15)px` for body text, `.6*n` px for sizes over 24.
- `bleed:'x'`: full page width with its own y and h. `bleed:'all'`: covers the whole section, all rows.
- The section clips overflow (`overflow:clip`). `text-rendering:geometricPrecision` inside the field.

## 5. Automatic mobile stack (pure function `flow(section)`)

Input desktop frames, output mobile frames (350 space), hidden set and height:

1. Containment tree: the parent of an item is the smallest shape, image or composite below it in z-order whose frame
   contains it (4 px tolerance).
2. Reading order per level by recursive XY cut: split by horizontal gaps first, then by vertical gaps; if neither
   works sort by y, then x. A column of text next to a tall image therefore stays together.
3. A band of small single items (icon, button, text up to 170 px wide) whose widths and gaps fit in the available
   width stays side by side. Everything else stacks at full width.
4. Gaps: the desktop gap, clamped to 8..28 inside a group and 24..44 between groups. Images keep their aspect ratio
   (4:5 at the tallest). Buttons and icons keep their size; centred on desktop stays centred. A parent surrounds its
   children with an inset of 16..24. Decorative shapes without children are hidden, except lines and bleed items.
5. Text heights are a one-line minimum; the grid rows grow.

This one pipeline (`frames(section,bp)` -> `compile`) serves export, editor and thumbnails.

## 6. Editor architecture

All files `ui/js/desktop/apps/homepage-studio-*.js`, IIFE modules on `window.HomepageStudio*`, in load order:

| File | Global | Responsibility |
| --- | --- | --- |
| `-icons.js` | `HomepageStudioIcons` | generated subset (about 170) of `assets/storymaker/icons/lucide.json`, `url(id)`, `svg(id)` |
| `-free.js` | `HomepageStudioFree` | pure: kinds, frames, reading order, `flow`, `compile`, `css`, `fontSize`, align, distribute, adopt |
| `-snap.js` | `HomepageStudioSnap` | pure: snapping for move and resize, guides, equal gaps, distances |
| `-style.js` | `HomepageStudioStyle` | pure: CSS for the new `design` keys, shapes, masks, edges, burger menu |
| `-blocks.js` | `HomepageStudioBlocks` | model, validation, render, serialize, parse (existing, extended) |
| `-canvas.js` | `HomepageStudioCanvas` | paper, keyed DOM patching, blob image cache, device, zoom, pan, coordinates, inline text editing |
| `-overlay.js` | `HomepageStudioOverlay` | selection frames, handles, guides, distance labels, section bar, quick toolbar, "+" buttons |
| `-drag.js` | `HomepageStudioDrag` | all pointer gestures |
| `-arrange.js` | `HomepageStudioArrange` | commands on the selection, conversion, context menu, shortcuts help |
| `-inspector.js` | `HomepageStudioInspector` | all property panels (moved out of the builder), text format bar |
| `-layers.js` | `HomepageStudioLayers` | layers panel |
| `-sections.js` | `HomepageStudioSections` | ready-made section library |
| `-media.js` | `HomepageStudioMedia` | upload, AI image, server gallery picker, image optimiser, focal-point mode |
| `-drafts.js` | `HomepageStudioDrafts` | local draft recovery (IndexedDB) |
| `-workspace.js`, `-templates.js`, `-gallery.js`, `-publish.js` | existing | checks, ZIP, templates, publishing |
| `-builder.js` | `HomepageStudioBuilder` | shell, state, history, load/save, wiring |

Stage structure: `.hpb-stage` (scrolls) > `.hpb-world` (scaled size) > `.hpb-paper` (shadow host,
`transform:scale()`, origin 0 0) + `.hpb-overlay` (unscaled, same scroll container). Handles and guides stay crisp and
constant in size at every zoom. Client-to-paper conversion always uses `getBoundingClientRect().width/offsetWidth`.

Edit widths: desktop `max(1280, w+160)`, tablet 768, mobile 390, so one design pixel is exactly one CSS pixel. Preview
with desktop uses the available width. Zoom: fit (default, at most 100 %), 25..200 %, Ctrl+wheel at the pointer.

Performance: sections are diffed by their HTML string, changed ones are morphed (attributes and children, keyed by
`data-block`), and images use cached blob URLs in the editor, so no image is decoded twice. Styles are replaced only when
changed. History keeps structural clones that share immutable strings (200 steps). Dirty checks compare structurally.

**Settle.** After a commit, and when inline editing ends, the canvas measures auto items of the changed free section at
the current breakpoint and stores the real heights (and positions that the grid had to push). Loading never settles, so
opening a page never makes it dirty.

## 7. Interaction contract

Selection: click selects the innermost block; click on a selected text element, double-click or Enter edits text; Escape
leaves text -> element -> section -> page; Shift/Ctrl+click toggles; marquee from empty section space or stage;
Ctrl+A all items of the section; Tab/Shift+Tab next/previous. Grouped items select together, double-click enters the group.
Locked items ignore canvas clicks except with Alt, and stay reachable in the layers panel.

Move (pointer events, 4 px threshold, 8 px for touch after a 180 ms hold):

- Free items follow the pointer by `translate`, without layout work. Snapping within 6 screen px to: section content
  edges and centre, section top, bottom and middle, the edges and centres of other items, equal gaps. Guides are drawn
  across the aligned objects, with distance labels. Ctrl/Cmd suspends snapping. Shift locks the axis. Alt duplicates.
  Escape, pointercancel, a lost pointer capture and a hidden tab cancel the gesture and restore everything. A window losing focus does not cancel it; it only releases the modifier keys (deliberate). Auto-scroll near the stage edges runs on its own frame loop.
- Dropping on another free section moves the item there. Dropping in a column puts it into the column at the insertion line.
  Dropping on a boundary between sections (10 screen px zone) or below the last section creates a new free section.
  Dropping on a convertible structured section converts that section and places the item at the drop point.
- Dragging an element inside a convertible structured section (hero, split, banner, contact, gallery and single leaf
  blocks) converts the section and moves that element. Column children move as blocks between columns, free sections
  and gaps. Sections are moved by the section bar handle or the layers panel, with an insertion line and a ghost.
- Palette tiles use the same engine: ghost at real size and zoom, same snapping, same targets. A click inserts at a free
  spot in the selected free section, in the active column, or in a new free section after the current section.
  Section-type tiles and presets go to boundaries. Image files from the OS: same targets as an image tile.
- Every gesture is one undo step. During a gesture no model change happens.

Resize: 8 handles. Corners of heading/text/quote/stat scale the font size with the width; sides change the width. Images
keep their aspect ratio on corners unless Shift is held, shapes and others do the opposite. Alt resizes from the
centre. Snapping and equal-size snapping; a label shows W x H. Multi-selection scales as a group. Rotation handle snaps to
15 degrees with Shift and near 0/90/180/270. Section bottom edge resizes the section (not below its lowest item).

Keyboard: arrows 1 px, Shift+arrows 10 px; Ctrl+C/X/V (also between pages), Ctrl+D, Delete, Ctrl+G / Ctrl+Shift+G,
Ctrl+] / Ctrl+[ order (with Shift: front/back), Ctrl+Shift+L lock, Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, Ctrl+S, Ctrl++ / Ctrl+- /
Ctrl+0 zoom, Space+drag or middle button pan, `?` shortcut help. Alt+hover shows distances from the selection.
Keyboard parity for structured blocks (Alt+Up/Down) stays.

Context menu: copy, cut, paste here, duplicate, delete, order, align, group, lock, hide on this device, convert,
edit text, replace image, use as background, copy/paste style, select parent.

Device modes: in tablet or mobile the first layout change of an automatic section stores the measured frames and makes it
manual for that device; a notice offers undo, the inspector offers "Back to automatic".

## 8. Panels

- Top bar: site, page, new page, undo/redo, device switch, zoom control, grid/guides toggle, import/export, preview, save,
  publish. SVG icons from the Lucide subset instead of glyph characters.
- Left: Insert (elements, sections with live thumbnails, templates), Layers, Checks. Layers: tree with type icon, name
  (double-click renames), lock, hide, drag to reorder and to move between containers, multi-selection.
- Right: inspector in sections: Arrange (X Y W H, rotation, align, distribute, order, bleed), Content, Typography, Fill,
  Image, Border and effects, Spacing, Responsive, Anchor. Size fields edit the current device and show whether a value
  is inherited. Colour control: theme swatches, page colours in use, hex input, native picker. Multi-selection
  shows Arrange plus shared style controls.
- Footer: breadcrumb (Page > Section > Element, clickable), unsaved state, page size against the limit, shortcut help.

## 9. More features

- Section library: at least 18 presets in 8 categories (hero, about, services, gallery, testimonials, prices, FAQ and
  contact, call to action), most of them free sections with overlaps, shapes and icons, built from theme tokens, so they
  adopt the page colours and fonts.
- Media: upload, AI image, picker for `GET /api/image-gallery`, focal point by dragging inside the image, "Optimise
  images" in the checks panel that re-encodes to the needed resolution, size meter.
- Draft recovery: unsaved work is stored locally (debounced) and offered after a crash or reload.

## 10. Quality bar

- Pure modules have Node tests (`scripts/test-homepage-builder.mjs`): grid compile, automatic stack, snapping, byte
  identity of old pages, round trip of new ones.
- Real-mouse browser test (rod): place from the palette, move with snapping, drop accuracy <= 1 px, siblings unmoved,
  Escape, across sections, resize, multi-selection, undo as one step, mobile manual frames, conversion accuracy, export
  equals canvas at 1280, 768 and 390 px.
- Reduced motion, keyboard operation, visible focus, all desktop themes, narrow windows (390 px wide shell).
