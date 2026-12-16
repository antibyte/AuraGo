# Homepage Studio pro editor: implementation plan

Worktree: `C:\Users\Andi\Documents\repo\AuraGo\.worktrees\hp-editor`. Design: `docs/superpowers/specs/2026-12-15-homepage-builder-pro-design.md`, called "the spec" below. Paths are relative to the worktree. `<SCRATCH>` is the coordinator's scratch folder.

Rules for every task:
- Every JS file stays under 1100 lines.
- UI text goes only through `label('key')`, which maps to `homepage_studio.builder_<key>`.
- Each task records its new keys in `<SCRATCH>/i18n/<task-id>.json` as `{"homepage_studio.builder_x":{"en":"…","de":"…"}}`. German uses the informal "du".
- Before editing an existing function, run the GitNexus impact check that the project CLAUDE.md requires.
- Commit after every task.

---

## A. Spec corrections

Each item gives the finding and the decision to use. Where an item says "for free items", it means items inside a free section.

**A1. Gutters and the `--u` formula only hold if free sections drop the structured padding.** `.part{padding-inline:5cqw}` and `.inner{max-width:var(--width);margin:auto;padding-block:var(--pad)}` apply to the free section and to every item, because items are also `.part`. The spec's `(100cqw - 48px)` assumes the field spans the whole sheet. Decision: when at least one free section exists, `HomepageStudioFree.baseCSS()` emits this static block once, inside `designCSS`:
```
.sheet .part.free{padding-inline:0;overflow:clip}
.sheet .free>.inner{max-width:none;margin:0;padding-block:0}
.sheet .free>.inner>.field{display:grid;justify-content:start;align-content:start;text-rendering:geometricPrecision}
.sheet .field>.part{min-width:0;padding:0}
.sheet .field>.part>.inner{max-width:none;margin:0;padding:0;height:100%}
.sheet .field p{max-width:none}
.sheet .field>.image figure{display:flex;flex-direction:column;height:100%}
.sheet .field>.image :is(img,.art){flex:1;min-height:0;height:auto;aspect-ratio:auto}
.sheet .field>.button .cta{display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:0 .6em;text-align:center}
.sheet .field>.icon .glyph{display:block;width:100%;height:100%;background:currentColor;-webkit-mask:var(--m) center/contain no-repeat;mask:var(--m) center/contain no-repeat}
.sheet .field>.divider>.inner{display:flex;align-items:center}
.sheet .field>.gallery .grid{gap:calc(16*var(--u))}
```
Item padding is emitted per item as `padding:calc(<pad>*var(--u))`, only when `pad>0`. New leaf items created for free sections get `pad:0`.

**A2. Container units.** `cqw` resolves against the nearest query container: `.sheet`, or `.col` inside columns. Free sections are top-level only. They can never sit inside `.col`, and no item type may set `container-type`. So `100cqw` in the field and in every item means the sheet width, which equals the section width. `style.js` must never emit `container-type`.

**A3. Font sizes in free items need an explicit role table.** Several existing rules would override a single item font size:
- `clamp(...cqw)` on h1, h2, h3, blockquote and `.number`
- `.sized` and its 640 px variant `min(var(--size),10cqw)`
- `.sheet .cta{font-size:14px}` below 640 px
- the legacy `headingSize`, `tabletSize` and `mobileSize` rules at specificity (0,4,1)

Decision:
- For free items, the legacy `designCSS` loop skips `headingSize`, `tabletSize`, `mobileSize`, `tabletPad`, `mobilePad`, `inset`, `gap`, `ratio`, `valign`, `stack`, `layout`, `crop` and `shadow`.
- Validation rejects `inset`, `gap`, `ratio`, `valign`, `stack`, `layout`, `crop`, `shadow`, `tabletPad` and `mobilePad` on free items. Free items use `elevation` instead of `shadow`, and their frame instead of `crop`.
- `free.js` emits one rule per item, text role and breakpoint, with selector `.sheet .bP>.inner>.field>.bP-0-j>.inner <roleSel>` at specificity (0,6,1) or more. It is emitted after all legacy CSS, so it always wins. See C4.
- `.heavy` and `.slant` stay as they are; they change weight and style, not size.

**A4. The editor-only CSS changes geometry.** `.part{min-height:22px}` in the canvas `editing` string makes free items smaller than 22 px taller in the editor than in the export. Decision: remove that rule. Keep `.col{min-height:68px}`, which only affects empty columns. Make `[data-field]:empty::before` absolutely positioned. Editor CSS must never change a box size.

**A5. Hover, entry animation, sticky and the transform-scaled paper.**
- Hover transforms on items would move them under the pointer and break measurement.
- Entry animations would change the measured rects.
- `position:sticky` inside the scaled shadow host sticks at wrong offsets and covers content while editing.

Decision: change the signature to `designCSS(page, edit=false)`. With `edit` true, the `hover`, `enter` and `sticky` rules are not emitted. The canvas always calls `designCSS(page, true)`; preview and export call it with `false`.

Transforms are split so they never collide:
- rotation uses the individual `rotate` property;
- the drag preview uses the individual `translate` property, applied in parent space so it also works on rotated items;
- the resize preview uses inline absolute placement;
- the exported hover effects use `translate` (lift) and `scale` (grow), which never exist in the editor.

**A6. Image numbering.** `JSON.stringify` visits array order. Free items render in reading order. Decision: `serialize()` first walks the page in render order and builds a `Map` from block object to `{src:n, src2:n, src3:n}`. Within a block the order is `src`, `src2`, `src3`, and only truthy values count. The replacer must be a `function` (not an arrow function), so it can use `this`: `function(k,v){ return /^src[23]?$/.test(k) && v ? numbers.get(this)[k] : v }`. For every page without free sections this is the same order the old code produced. A page whose JSON key order disagreed with render order could never parse anyway.

**A7. Old pages must stay byte-identical.**
- The `styles` constant is unchanged.
- `render()` is unchanged for the old 23 types outside free sections.
- `designCSS()` returns exactly the old string when there are no free sections and no new design keys.
- `fonts` is only appended to.
- T3 records SHA-256 hashes of fixture outputs from the *unmodified* `blocks.js` before editing it (see T3).

**A8. Generated output is a file format.** `parse()` rejects any page whose re-serialization differs by a single byte. So once this ships:
- The output of `compile`, `flow`, `css`, the icon masks and the shape masks for a given model must never change.
- `HomepageStudioIcons` is append-only, and existing path data is frozen. The generator refuses to change an existing entry.
- Any later change to `flow()` needs a new section key, for example `fv:2`.
- All emitted numbers are integers or fixed literals, with no float formatting.

**A9. The burger menu needs a stored label.** An `aria-label` taken from the UI language would make `serialize()` depend on the editor language. A page saved in German would then fail to parse in English. Decision: add a nav field `menuLabel` (string of at most 40 characters). It is set from `label('menuLabel')` when the user picks `menu:'burger'`, and render uses only the stored value.

Markup: `<div class="links">…</div><details class="burger"><summary aria-label="<menuLabel>"><span class="glyph" aria-hidden="true"></span></summary><div class="links">…same links…</div></details>`. CSS hides `.burger` above 640 px and hides the plain `.links` at 640 px and below.

Unlinked icons are decorative and get `aria-hidden="true"`. `role` is not an allowed attribute, so an icon's label is only used when `href` is set: `<a class="glyph" href aria-label>`.

**A10. Hero and split as items.** The spec allows every type except nav, columns, thirds, free, footer and space, which would include hero and split. Both bring an h1, a two-column `.grid` and image layout. Decision: free items may be any of heading, text, quote, list, steps, button, divider, image, gallery, feature, price, stat, faq, contact, banner, shape or icon. Hero and split tiles are section tiles: they always go to section boundaries.

**A11. Principle 1 and drops on a gap.** Inserting a new section must push the following sections down. Decision: principle 1 (rect before drop equals rect after redraw; nothing else moves) holds for `free` and `convert` targets. For `gap` targets:
- the dropped item keeps its x;
- it lands at y = 40 inside the new section;
- the section height is `max(160, h+80)`;
- following sections move down by that height.

**A12. Conversion must keep tablet and mobile unchanged.** Measuring only at desktop would change the tablet and mobile look. Decision: convert measures the section offscreen at the desktop edit width, at 768 and at 390, and writes `f.d`, `f.t` and `f.m` for every item plus `h.d`, `h.t` and `h.m`. A converted section is therefore manual on tablet and mobile. The inspector offers "Back to automatic".

**A13. Section keys for `free`.**
- `pad` must be 0. `align` is accepted but unused. `radius` applies to the section.
- `minH` and `border` are rejected on free sections: `h` replaces `minH`, and a border would make 100cqw wider than the content box.
- `h.t` and `h.m` are ignored while that breakpoint is automatic. "Back to automatic" deletes `f.<bp>` from every item and deletes `h.<bp>`.

**A14. Visibility per breakpoint and the base grid.** An item with `visible:'noDesktop'` has no area in the desktop grid. At tablet width, auto placement would then create implicit tracks. Decision: every breakpoint block is self-contained:
- the base rule compiles the desktop grid;
- the tablet block (`@container website (640px < width <= 960px)`) is always emitted, with full tracks and areas for all items visible at tablet;
- the mobile block (`@container website (width <= 640px)`) is always emitted the same way.

In automatic tablet mode, the tablet block uses the desktop frames and the desktop unit formula.

**A15. Colours.** Theme tokens `@paper`, `@ink` and `@accent` are allowed in `bg`, `fg`, `design.edge` and `design.fill2`. Marks ink stays hex-only. Render goes through `B.cssColor(c)`, which returns hex unchanged, so old bytes stay the same, and turns `@x` into `var(--x)`. Contrast checks, colour inputs and conversions use `B.resolve(page,c)`.

A gradient rule (`fill2`) must win over the inline `background:` in the style attribute, so `style.js` emits it as `background:linear-gradient(...)!important`. The same applies to `glass`.

For button items inside free sections, `bg` and `fg` apply to the `.cta`, not to the part. Render emits `<a class="cta" style="background:…;color:…">` in that context only.

**A16. Images in free items.** An image item renders `<figure>` with `<figcaption>` only when `caption !== ''`. New free image items get `caption:''`. With a caption, the figure is a flex column (A1), so the frame keeps its height.

**A17. `.sheet` positioning and offsets in the editor.** Editor CSS adds `.sheet{position:relative}`, which changes no layout. With it, `offsetTop` and `offsetLeft` chains end at the sheet. Offsets are integer layout values that transforms do not affect. They are used for rotated items. For unrotated items, `getBoundingClientRect()/k` gives sub-pixel precision.

**A18. Edit widths.** Desktop edit width is `max(1280, maxW + 160)`, where `maxW = max(page.width, w of every free section)`. With this, one design px is one CSS px at desktop (u = 1), tablet manual (720/720) and mobile (350/350). Only automatic tablet, fluid mode and narrow export widths have u ≠ 1. Every conversion goes through `F.unit` (B.2).

**A19. Overflow clipping while dragging.** A free section clips with `overflow:clip`, and later sections paint over earlier ones. Decision: during a move, the source section gets the editor class `.lift`, defined as `overflow:visible!important;z-index:20`. Structured sections in a virtual conversion get the same class; it also beats the `overflow:hidden` of a cover layout. Lifting changes no layout.

**A20. Window zoom of the desktop shell.** Factors used everywhere:
- `k = host.getBoundingClientRect().width / host.offsetWidth` gives client px per paper px. It includes `transform:scale(s)` and any ancestor CSS `zoom`.
- `z = k / s` gives client px per overlay px.

Pointer thresholds (4 px, 8 px, 6 px snap, 10 px gap zone) are client px. Snap threshold in design px is `6/(k*u)`.

**A21. Overlapping intrinsic rows (known limitation, accepted).** An auto item spanning several rows that end in other auto items' `minmax(n,auto)` rows spreads its extra height equally over those rows. Settle (C9) keeps the frames equal to the real heights at the editing breakpoint, so in the editor no row ever grows. Growth only happens on other screens or fonts. The coordinator verified in Chrome that the single bottom row only pushes content below it and stretches spanning boxes.

**A22. Secret scanner and `validStudioPage`.**
- No CSS custom property, class or key may be named `key`, `pin`, `token`, `auth`, `secret`, `password` or `credential`.
- Mask URLs are percent-encoded for `<`, `>`, `#`, `"`, `'`, `%` and whitespace, so the attribute and the model never contain `<`.
- T3 extends `TestHomepageStudioPageRenderer` to save one page that uses every new feature through `tools.SaveHomepageStudioPage`, which runs `validStudioPage`, the scanner and the scrubber.

**A23. Contenteditable on demand.** `render(page, true)` no longer emits `contenteditable` or grips. Fields are `<span data-field="key">`. The canvas sets `contenteditable="plaintext-only"` on one field while it is being edited.

Existing tests that query `[contenteditable]` in edit mode get updated in T13: templates test lines 205, 214 and 219. The `!block('[contenteditable]')` checks in preview stay valid.

**A24. Inline commits and the morph fast path.** Inline commits do not redraw. So the canvas's last HTML string for that section is stale while the DOM is fresh. Without a fix, undoing back to the old text would compare equal to the stale string, skip the morph and leave the wrong text on screen. Decision: an inline commit calls `canvas.invalidate(sectionIndex)`, which forces the next draw to morph that section.

**A25. The renderer test loads `blocks.js` alone.** `blocks.js` reads `window.HomepageStudioFree`, `HomepageStudioStyle` and `HomepageStudioIcons` lazily, at call time. It needs them only when a page uses free sections, the new types or the new design keys. If they are missing, `check()` throws `'invalid'`. T3 changes the type loop in `TestHomepageStudioPageRenderer` to `B.types.filter(t => !['free','shape','icon'].includes(t))`. New-feature coverage moves to the Node test and to an extra Go save case that loads the four pure modules first.

---

## B. Interfaces

### B.0 Load order and globals

`module-loader.js` (the homepage-studio scripts list) gets the new files in this order:

```
…newpage, icons, free, snap, style, blocks, canvas, overlay, drag, arrange, inspector, controls,
workspace, layers, sections, media, drafts, templates, gallery, publish, builder, homepage-studio.js
```

This keeps the order that `TestHomepageStudioBuilderLocales` checks (blocks, canvas, inspector, workspace, templates, gallery, publish, builder, main).

`appStyles` gets four new files, each of which must read `--vd-mat-*` tokens:
- `desktop-app-homepage-studio-editor.css`
- `-panels.css`
- `-library.css`
- `-media.css`

### B.1 Data model (blocks.js)

```
B.groups = { layout:[…unchanged], text:[…], media:[…], shapes:['free','shape','icon'] }   // appended group
B.types  = Object.values(groups).flat()        // new types appended at the end
B.sectionTypes = ['nav','hero','split','columns','thirds','footer','space','free']
B.itemTypes    = ['heading','text','quote','list','steps','button','divider','image','gallery',
                  'feature','price','stat','faq','contact','banner','shape','icon']
B.itemOnly     = ['shape','icon']
B.columns(type) → 'columns' 2 | 'thirds' 3 | 'free' 1 | 0      // free has cols:[[items]]
B.shapeKinds = ['rect','ellipse','triangle','diamond','star','arrow','line','blob','wave']
B.fonts = [...8 old, ...appended system stacks]                 // never reorder
```

Free section, created by `makeBlock('free')`:
`{type:'free', pad:0, align:'left', radius:0, w:1120, h:{d:520}, cols:[[]]}`. The caller sets `w = page.width`.

Free item = any item type plus:
```
f:{d:[x,y,w,h], t?:[…], m?:[…]}   // integers; x in -4000..5600, y in 0..12000, w,h in 1..6000
rot?: int -180..180 (0 is omitted)   name?: string ≤ 80   lock?: true   group?: int 1..999
bleed?: 'x'|'all'                    // shape and image only
```
Leaf schemas:
- shape: `{type:'shape', pad:0, align:'left', radius:0, kind:'rect', bg:'@accent'}`
- icon: `{type:'icon', pad:0, align:'center', radius:0, icon:'star', href:'', label:''}`
- nav gains an optional `menuLabel`.

Validation (`check`):
- The count limit is 800.
- `f`, `rot`, `name`, `lock`, `group` and `bleed` are allowed only on items of a free section, and there `f.d` is required.
- Item-only types are rejected outside free sections.
- Non-item types are rejected inside free sections.
- `free` is rejected when nested.
- An icon id must satisfy `/^[a-z0-9-]{1,48}$/` and `HomepageStudioIcons.has(id)`.
- New design keys are checked against `HomepageStudioStyle.limits`, `.choices`, `.bools` and `.colors`. `font` must be an integer from 0 to `fonts.length-1`.
- The per-context reject lists from A3 and A13 apply.

New exports:
```
B.cssColor(c) → string                 // '#rrggbb' unchanged; '@paper' → 'var(--paper)' …
B.colorValue(c) → boolean              // hex or theme token
B.resolve(page, c) → '#rrggbb'          // tokens → page colours; hex unchanged
B.clone(v) → deep copy of objects/arrays; primitives (strings) shared
B.equal(a, b) → deep structural equality ('===' on primitives, key sets compared)
B.inFree(page, path) → boolean          // path has 3 parts and its section is free
B.render(page, edit=false, opts={})     // opts.image?: (dataURL) => url (editor blob mapping)
B.renderSection(page, index, edit=false, opts={}) → string   // one top-level section; render() = sheet wrapper + join
B.designCSS(page, edit=false)
B.walkRender(page, visit(b, path))      // render order (free sections: F.order)
```

Rendering contract:
- A free section renders as `<section class="part free bP" style="…">` + `<div class="inner"><div class="field">` + items in `F.order(section)` order + `</div></div></section>`.
- Every free item always gets the class `bP-0-j`, where `j` is its array index (= z-order).
- In edit mode, every part gets `data-block="<path>" tabindex="0"` and fields render as `<span data-field="k">`. The `<main>` gets the class `sheet editing`.
- Images in edit mode use `opts.image(src)`.
- Shapes render `aria-hidden="true"` on the part.
- Icons render `<div class="inner"><a class="glyph" href="…" aria-label="…" style="--m:url(&quot;…&quot;)"></a></div>` when linked, otherwise `<span class="glyph" aria-hidden="true" style="--m:…">`.

### B.2 HomepageStudioFree (pure, no DOM, no dependency on Blocks)

```
F.REF = {t:720, m:350}; F.GUTTER = {d:24, t:24, m:20}; F.BPS = ['d','t','m']
F.isAuto(type) → !['shape','image','icon','button','divider'].includes(type)
F.isBox(item) → ['feature','price','contact','banner'].includes(type) || !!(item.bg || item.tint || item.accent ||
                 item.design?.border || item.design?.fill2 || item.design?.glass)
F.isContainer(item) → (type==='shape' && kind!=='line') || type==='image' || F.isBox(item)
F.visibleAt(item, bp) → boolean        // design.visible semantics; d=desktop, t=tablet, m=mobile
F.mode(section, bp) → 'manual'|'auto'  // d: always manual; t/m: manual if some item has f[bp]
F.refWidth(section, bp) → d: w | t: manual ? 720 : w | m: 350
F.unit(bp, mode, cw, w) → paper px per design px:
     d: min(1,(cw-48)/w); t: manual ? (cw-48)/720 : min(1,(cw-48)/w); m: min(1.25,(cw-40)/350)
F.origin(bp, mode, cw, w) → paper x of design line 0 = (cw - refWidth*u)/2
F.order(section) → number[]            // reading order of ALL item indices (C2)
F.frames(section, bp) → { rects:(null|[x,y,w,h])[] by item index, height, width, hidden:Set<index>, mode }
F.flow(section) → { rects, height, hidden }   // C3
F.compile(rects, height, width, items, bp) → { cols:number[], rows:number[], autoRows:Set<int>, minX,
         areas:(null|{r1,c1,r2,c2, align:'start'|'stretch', fixedH:number|null, bleed:''|'x'|'all'})[] }
F.fontSize(item, bp, role='main') → int        // C4
F.roles(type) → [{role, sel}]                    // C4 table
F.baseCSS() → string                             // A1 block (constant)
F.sectionCSS(section, P) → string                // all CSS of free section at top-level index P (C5)
F.setFrame(section, index, bp, rect)             // writes f[bp] (ints); clamps y >= 0, w,h >= 1
F.materialize(section, bp, measured?)            // C8
F.adopt(item, from, to, bp, rect)                // C10, mutates item.f
F.findSpot(section, bp, w, h) → [x,y]            // C12
F.align(rects, how, ref) → rects                 // how: left|hcenter|right|top|vmiddle|bottom
F.distribute(rects, axis) → rects                // axis 'x'|'y', needs ≥ 3
F.groupScale(rects, from, to) → rects            // C11
F.toFree(block, page, measures) → freeSection    // C7 (pure part of convert)
F.defaults[type] → [w,h]                         // C12 default frame per type
```
All rects are design px relative to the section's design origin (line 0, top of the section).

### B.3 HomepageStudioSnap (pure)

```
Rect = {x,y,w,h}
S.move({ box:Rect, targets:[{x,y,w,h,id}], frame:{w,h}, t:number, disabled:boolean, lock:''|'x'|'y' })
   → { dx, dy, guides:[{axis:'x'|'y', pos, from, to}], gaps:[{axis, from, to, at}] }
S.resize({ rect:Rect, handle:'n'|'s'|'e'|'w'|'ne'|'nw'|'se'|'sw', dx, dy, keepRatio, fromCenter,
           targets, frame, t, disabled, min:8 }) → { rect, guides, sizes:[{axis, value}] }
S.distances(sel:Rect, other:Rect|null, frame) → [{axis, from, to, at, value}]
```
Inputs are design px, and `t` is in design px. Callers pass `lock` and zero the locked delta before calling.

### B.4 HomepageStudioStyle (pure)

```
St.limits  = {weight:[300,900], opacity:[10,100], angle:[0,360], minH:[0,1200]}   // weight step 100 checked separately
St.choices = {elevation:[none,soft,medium,strong], hover:[none,lift,grow,glow,dim], enter:[none,fade,up,left,right,zoom],
              filter:[none,gray,sepia,warm,contrast,soft], mask:[none,circle,arch,blob,hexagon], edgeShape:[none,slant,curve,wave],
              menu:[wrap,burger]}
St.bools   = ['caps','glass','sticky'];  St.colors = ['fill2'];  St.fontKey = 'font'
St.allowed(type, context:'section'|'item'|'column') → Set<key>   // which new keys may appear where
St.blockCSS(b, sel:{part, inner}, ctx:{edit, fonts, cssColor}) → string   // one block's rules for new keys
St.globalCSS(flags:{burger, enter}, ctx) → string                          // emitted once if used
St.shapeCSS(kind) → string     // clip-path / radius / mask declarations for a shape kind
St.maskURL(name) → 'url("data:image/svg+xml,…")'   // blob, wave, burger glyph; percent-encoded
```

### B.5 HomepageStudioIcons (generated)

```
Ic.ids → string[] (about 170, append-only); Ic.has(id) → boolean
Ic.url(id) → 'url("data:image/svg+xml,…")'       // 24×24, stroke 2, round caps, black, percent-encoded
Ic.svg(id, {size=18, stroke=1.8}={}) → '<svg …aria-hidden="true">…</svg>'   // for UI markup
```

### B.6 Editor state (owned by builder)

```
state = {
  page, preview:false,
  paths: string[],     // selection; primary = last. Invariant: every path resolves; if length>1 all are items of the same free section
  path: string,        // === paths.at(-1) || ''  ('' = page)
  slot: string,        // active column 'i.c' or ''
  group: '',           // entered group 'P:g' (section index : group id) or ''
  device: 'fluid'|'desktop'|'tablet'|'mobile', zoom: 'fit'|number(0.25..2), guides: true
}
```
Normalization, done after every commit and select:
1. drop unresolvable paths;
2. if more than one remains, keep only the paths that share the primary's section;
3. if `group` is not entered, expand to all items with the same `group` id;
4. set `path`.

A section path such as `'3'` is never combined with other paths.

### B.7 The shared editor object `ed` (created by builder, passed to every module)

```
ed = {
  state, label, tr, lang, signal, shell, q(sel), all(sel),
  B, F, S, St, Ic,                                                           // module globals
  canvas, overlay, drag, arrange, inspector, layers, sections, media, drafts,  // instances (builder assigns after create)
  bp() → 'd'|'t'|'m'                       // canvas.bp()
  canEdit() → !busy && !lock && !state.preview && !!state.page
  commit(change, opts) → boolean           // B.8
  select(paths, opts) → void               // paths: string|string[]; opts {slot, toggle, add, scroll, focus, silent}
  block(path) → block|null ; selected() → block[]
  message(key, isError=false)
  notice(key, {undo=true}={})              // message bar with an Undo button ([data-do=undo])
  refresh(what='all')                      // 'inspector'|'sidebar'|'overlay'|'all'
  on(type, fn) → off ; emit(type, detail)  // 'draw' {changed}, 'select', 'commit', 'device', 'zoom', 'gesture' {active}, 'policy'
  clipboard: { get() → payload|null, set(payload) }   // {kind:'blocks', blocks:[…clones], free:boolean} | {kind:'style', block}
  cancelGesture()                          // drag.cancel(); canvas.endEdit(true); overlay.menu close
  act(action)                              // builder action dispatcher (save, undo, redo, preview …)
}
```

Who owns what:
- builder: `ed`, history, commit, select, device and zoom state, top bar, footer, palette.
- canvas: the shadow DOM and text editing.
- overlay: all chrome drawn over the canvas.
- drag: every pointer gesture.
- arrange: every model command, drops, conversion, the context menu and shortcuts.

### B.8 Commit protocol

```
commit(change, { merge='', mode='', amend=false, settle=true, scroll=false } = {})
  mode: ''        full redraw + inspector refresh
        'inline'  no redraw; canvas.invalidate(section of state.editing.path)
        'control' redraw, no inspector rebuild (slider keeps focus)
        'format'  like '' but keeps the format bar
        'settle'  internal; always used with amend:true
  1  if (!ed.canEdit()) return false
  2  before = B.clone(state.page); sel0 = {paths:[...state.paths], slot:state.slot, group:state.group}
  3  change(state.page)                 // may set state.paths / slot / group directly
  4  normalizeSelection()
  5  same = B.equal(before, state.page)
     if (same && selection unchanged) return false
     if (same) { refresh selection only; return false }
  6  if (!amend) { if (!merge || merge !== group || Date.now() - lastInput > 900) undo.push({page:before, ...sel0});
                   if (undo.length > 200) undo.shift(); group = merge; lastInput = Date.now(); redo = [] }
  7  serial++; message(''); reports.delete(name); if (mode !== 'format') hideFormat()
  8  changed = mode === 'inline' ? [] : canvas.draw({scroll})      // indices of re-morphed sections
  9  if (mode !== 'control') inspector.refresh(); layers?.refresh(); overlay.update(); update(); drafts?.schedule(); emit('commit')
 10  if (settle && mode !== 'inline' && mode !== 'settle' && changed.length) settleSections(changed)   // C9
 11  return true
step(from, to): cancelGesture(); to.push({page:state.page, paths, slot, group}); e = from.pop();
                state.page = e.page (ownership moves, no clone); restore selection; canvas.draw(); refresh; never settles
dirty() = !!state.page && !B.equal(state.page, saved)   // saved = B.clone(page) on load and save
```

Rules:
- A gesture produces exactly one `commit`, at its end.
- Inspector sliders use `merge:'control:'+path+':'+key`.
- Nudges use `merge:'nudge:'+paths.join()`.
- Settle amends the entry just pushed.
- Loading, undo, redo, device switch and zoom never settle.

### B.9 Payload and target descriptors (drag and arrange)

```
Payload =
 | {from:'items',   section:P, indices:number[]}                // free items (the selection)
 | {from:'block',   path}                                       // structured block: column child or top-level leaf body drag
 | {from:'section', index}                                      // section via section-bar handle or layers
 | {from:'virtual', section:P, role:string, el}                 // element inside a convertible structured section
 | {from:'new',     blocks:block[], section:boolean}            // palette tile, preset, paste; section=true → only gap targets
 | {from:'file',    file:File}                                  // OS image (block prepared on drop)
Target =
 | {kind:'free',    section:P, bp, rects:Map<key, [x,y,w,h]>}  // key: item index (or 'n0','n1' for new blocks); final snapped design rects
 | {kind:'list',    slot:'P.c', index}                          // insert into column at index
 | {kind:'gap',     index, x}                                   // new section before blocks[index] (index = blocks.length → end); x = design x of the primary
 | {kind:'convert', section:P, bp, rects:Map}                   // convert P, then place like 'free' (rects in the would-be free section)
 | {kind:'replace', path, suffix:''|'2'|'3'}                    // OS file over an existing img/.art
 | null                                                         // no valid target: drop = cancel
```

Target rules (`drag.targetAt`):
- `section:true` payloads and `{from:'section'}` get only `gap`.
- `shape` and `icon` blocks never get `list`.
- `{from:'block'}` column children get `free`, `list` or `gap`, never `convert`.
- `file` adds `replace` when the pointer is over an `img` or `.art`.

### B.10 Module APIs

**Canvas.** `HomepageStudioCanvas.create(ed)` returns:
```
draw({scroll}={}) → number[]           // morph; first draw and page replace return all indices
invalidate(i); highlight()             // .selected on [data-block] in state.paths, .active on [data-slot=state.slot]
device(v); zoom(v|'fit'|'in'|'out', anchor?:{clientX,clientY}); scale() → s; paperWidth() → cw; bp()
k() → client px per paper px; toPaper(cx,cy) → {x,y}; toOverlay(px,py) → {x:px*s, y:py*s}
sectionBox(i) → {x,y,w,h} paper px; field(i) → {x0 (paper x of design line 0), y0, u, mode, ref}
itemBox(path) → {x,y,w,h,rot} paper px (untransformed layout box); blockBox(path) → paper rect
measureItems(i) → (null|[x,y,w,h])[] design px (null = not rendered at this bp)
el(path) → Element|null; sectionEl(i) → Element
hit(cx, cy, {alt=false}={}) → {path, kind:'item'|'block'|'section'|'paper', section, field?, el} | null
measureOffscreen(page, i, widths:number[]) → [{width, h, roles:{key:{rect:[x,y,w,h] paper px rel. section, fontSize, lineHeight,
                                                letterSpacing, fontWeight, textAlign}}}]
preview(css|null)                      // <style data-preview>, last in the shadow root
lift(i, on); translate(paths, dx, dy)  // paper px via style.translate; translate(paths, 0, 0) clears
place(path, rect|null)                 // resize preview: inline position:absolute in section coordinates; null restores
rotate(path, deg|null)                 // preview via style.rotate
ghost(blocks, page) → {w, h, move(px, py), remove()}   // exact preview in a nested shadow host (C14)
startEdit(path, key, {cx, cy, selectAll}={}) → boolean; endEdit(commit=true); editing() → {path,key}|null
imageURL(dataURL) → blob URL (cached); reveal(path); focus(path)
```

**Overlay.** `HomepageStudioOverlay.create(ed)` returns:
```
update(); hover(path|null); setDragging(on)
guides(list|null, P); gaps(list|null, P)     // design px of section P (converted via canvas.field)
labels(list|null)                            // [{x,y,text}] paper px
marquee(rect|null); insertion(line|null)     // line {x,y,w, kind:'list'|'gap'} paper px
target(P|null, kind); ghostBox(rect|null, text)
menu(items, cx, cy) → close                  // items [{key,label,shortcut?,disabled?,checked?,items?,run}]
dialog(node, {label}) → close
```

**Drag.** `HomepageStudioDrag.create(ed)` returns:
```
active() → boolean; cancel(); consumeClick() → boolean
startPalette(e:PointerEvent, factory:() => Payload)      // called by builder/sections on tile pointerdown
```
Drag internally owns: pointerdown on `.hpb-stage` (canvas and overlay handles), dragover and drop of OS files on the stage, keydown and keyup for Escape, Space, Shift, Ctrl and Alt during gestures, window blur, contextmenu during a gesture, and wheel with Ctrl (forwarded to `canvas.zoom`).

**Arrange.** `HomepageStudioArrange.create(ed)` returns:
```
drop(payload, target, {duplicate=false}={}) → boolean          // C6; one commit
applyFrames(P, rects:Map<index,[x,y,w,h]>, {bp, fonts?:Map<index,int>, rot?:Map<index,int>, merge?}) → boolean
convert(P) → boolean                                            // commit; uses canvas.measureOffscreen + F.toFree
make(type) → block                                              // free-ready defaults (pad 0 for leaf items)
insert(blocks, {section=false}={}) → void                       // click insert (C12)
run(cmd, arg)                                                   // align|distribute|order|group|ungroup|lock|hide|delete|duplicate|copy|cut|
                                                                // paste|copyStyle|pasteStyle|nudge|selectAll|selectParent|bleed|background|auto|edit|replaceImage
keydown(e) → boolean; menu(e, hit) → void; help() → void
```

**Inspector.** `HomepageStudioInspector = { create(ed) → {refresh(), hideFormat()}, pageFields, controls, change, formatting }`.
`HomepageStudioControls` (helpers for T9): `colour(key, value, page)`, `number(key, value, {inherited})`, `segmented(key, choices, value)`.

**Layers.** `HomepageStudioLayers.create(ed, container) → {refresh()}`.

**Sections.** `HomepageStudioSections.create(ed, container) → {refresh()}`; `HomepageStudioSections.presets → [{id, category, build(label, page) → block[]}]`.

**Media.** `HomepageStudioMedia.create(ed) → { prepare(file) → Promise<dataURL>, ready() → boolean, check(), upload(file, target), ai(trigger, target), pick(target), optimise() → Promise, focal(path), dispose() }`. Here `target = {path, suffix}` or a drop Target.

**Drafts.** `HomepageStudioDrafts.create(ed) → { schedule(), clear(siteId, page), offer(siteId, page, loaded) → Promise<page|null> }`.

### B.11 DOM and data contract

Light DOM (builder):
- `.hpb-stage > .hpb-world > (.hpb-paper [shadow host] + .hpb-overlay)`. `.hpb-message` gets an optional `[data-do=undo]` button.
- Palette tiles `[data-type]` (click inserts, pointer drag moves).
- Presets `[data-preset]`.
- Tabs `[data-tab=blocks|outline|checks]`. `outline` now shows Layers; the value is kept for tests.
- Kept as they are: `.hpb-props [data-key]`, `[data-design]`, `[data-unset]`, `[data-column]`, `[data-align]`, `[data-device]`, `[data-mark]` and `[data-do]`.
- New: `[data-zoom=in|out|fit]`, `[data-zoom-value]`, `[data-do=guides]`.
- Layer and check rows `[data-jump=path]`, layer actions `[data-layer=lock|hide|rename]`.

Shadow DOM (canvas):
- `<style data-base>` holds `B.styles` plus the canvas editing CSS. `<style data-design>` holds `designCSS(page,true)`. Then `<style data-preview>`.
- `<main class="sheet editing">`, whose top-level children carry `data-block="i"`.
- Parts: `[data-block][tabindex=0]`. Columns: `[data-slot]`. Fields: `[data-field]`, plus `contenteditable` only while editing.
- Classes: `.selected`, `.active`, `.lift`. Ghost: `.ghost-host` (nested shadow, `pointer-events:none`).

Overlay DOM (pointer-events off on the root, on for interactive children):
- frames and boxes: `.hpb-sel`, `.hpb-sel.is-primary`, `.hpb-group-box`
- handles `.hpb-h[data-h=n|s|e|w|ne|nw|se|sw|rot|sec-s]` inside a frame carrying `data-path` or `data-section`
- `.hpb-secbar` with `[data-sec=move|up|down|duplicate|delete|convert]`
- `.hpb-quick` with `[data-quick=<cmd>]`, `.hpb-plus[data-gap=i]`
- `.hpb-guide.is-x|.is-y`, `.hpb-gap`, `.hpb-label`, `.hpb-marquee`, `.hpb-insert`, `.hpb-hover`, `.hpb-target`, `.hpb-ghost`
- `.hpb-menu[role=menu]` with `[role=menuitem][data-menu=key]`, `.hpb-help[role=dialog]`

z-index inside `.hpb`: overlay 2, quick toolbar 3, format bar 4, context menu 8, help 9. These sit below `.hpb-ai` 5, `.hpt` 6 and `.hpu` 12 in stacking intent, and the dialogs stay on top.

---

## C. Algorithms

### C1. compile(rects, height, width, items, bp)

```
vis = indices i with rects[i] != null
xs = new Set([0, width]); ys = new Set([0])
for i of vis: if items[i].bleed !== 'all': ys.add(y_i); ys.add(y_i+h_i)
              if !items[i].bleed: xs.add(x_i); xs.add(x_i+w_i)
H = max(height, max over vis of y_i+h_i); ys.add(H)
X = [...xs].sort(num); Y = [...ys].sort(num)
cols = X.slice(1).map((v,k) => v - X[k]); rows = Y.slice(1).map((v,k) => v - Y[k])
autoRows = new Set()
for i of vis with F.isAuto(type) and bleed !== 'all': autoRows.add(Y.indexOf(y_i+h_i) - 1)
areas[i]:
  bleed 'all': {r1:1,c1:1,r2:-1,c2:-1, align:'stretch', fixedH:null, bleed:'all'}
  bleed 'x' : {r1:Y.indexOf(y)+1, r2:Y.indexOf(y+h)+1, c1:1, c2:-1, …}
  else      : {r1:Y.indexOf(y)+1, r2:Y.indexOf(y+h)+1, c1:X.indexOf(x)+1, c2:X.indexOf(x+w)+1}
  align/fixedH:
    auto && !isBox(item)                 → align 'start', fixedH null
    auto && isBox(item)                  → 'stretch', null
    shape|image containing (4 px tol.) any visible auto item's rect at this bp → 'stretch', null
    shape|image|icon|button|divider      → 'start', fixedH = h
minX = X[0]
CSS tracks: cols → 'calc(N*var(--u))'; rows → autoRows.has(k) ? 'minmax(calc(N*var(--u)),auto)' : 'calc(N*var(--u))'; join ' '
```

### C2. Reading order (XY cut) and containment

```
contains(a, b, tol=4) = a.x-tol <= b.x && a.y-tol <= b.y && b.x+b.w <= a.x+a.w+tol && b.y+b.h <= a.y+a.h+tol
containsBand(a,b) (a.bleed==='x') = b.y >= a.y-4 && b.y+b.h <= a.y+a.h+4
parent[i] = argmin over j < i of area(f_j) where isContainer(items[j]) && items[j].bleed !== 'all' && (bleed x ? containsBand : contains)
            ties → larger j; none → root
tree: children lists by parent; roots = items without parent and not bleed 'all'
cut(list) → node:
  list.length === 1 → {type:'leaf', i}
  g = split(list,'y'); if g.length > 1 → {type:'stack', children:g.map(cut)}
  g = split(list,'x'); if g.length > 1 → {type:'row',   children:g.map(cut)}
  → {type:'pile', children: list sorted by (y, x, index).map(leaf)}
split(list, axis): intervals [s, e] with s = start+2, e = end-2 (if e <= s use the centre point for both);
  sort by s; merge while next.s < current.e; one group per merged interval, members in sorted order
order(section): flat = [...bleedAll indices (array order)]; visit(cut(roots)); where visiting a leaf pushes i,
  then visit(cut(children[i])) if any
```
`order` uses desktop frames and all items, hidden ones included.

### C3. flow(section): automatic mobile stack

```
A = 350; W = section.w; vis = items visible at 'm'; build tree/cut on vis (C2, desktop frames)
gapClamp(d, top) = top ? clamp(d,24,44) : clamp(d,8,28)
place(node, x0, width, y, depth) → bottom:
 leaf i:  fr = f.d of item, it = items[i]
   if children[i]: inset = clamp(round(min distance from fr edges to bbox(children f.d)), 16, 24)
       b = place(cut(children), x0+inset, width-2*inset, y+inset, depth+1)
       h = b - y + inset; if image: h = max(h, round(min(width*fr.h/fr.w, width*1.25)))
       out[i] = [x0,y,width,h]; return y+h
   shape (no children): if kind === 'line' or bleed → out[i] = [x0,y,width,max(1,fr.h)]; return y+fr.h
                        else hidden.add(i); return y           // nothing placed
   bleed 'x' image: h = round(min(A*fr.h/fr.w, A*1.25)); out[i] = [0,y,A,h]
   image:   h = round(min(width*fr.h/fr.w, width*1.25)); out = [x0,y,width,h]
   button|icon: w = min(fr.w,width); x = centred(fr) ? x0+round((width-w)/2) : rightAligned(fr) ? x0+width-w : x0; out = [x,y,w,fr.h]
   divider: out = [x0,y,width,fr.h]
   auto:    h = ceil(lh(it)*F.fontSize(it,'m','main')) + 2*it.pad; out = [x0,y,width,h]
 stack: cur = y; prev = null
   for c of children: g = prev ? gapClamp(top(c) - bottom(prev), depth===0) : 0     // desktop bbox gap
       b = place(c, x0, width, cur+g, depth); if b > cur+g { cur = b; prev = c }     // hidden-only groups add no gap
   return cur
 row: if smallBand(children, width): ws = widths (fr.w); gs = clamp(next.x - right, 8, 28);
        total = Σws + Σgs; xs = centredBand ? x0+round((width-total)/2) : x0; minY = min fr.y
        each child at [xk, y + clamp(fr.y-minY,0,28), wk, hk]; return max bottom
      else return stack(children)
 pile: return stack(children)
smallBand: every child is a leaf without children, type ∈ {icon, button} or (isAuto && !isBox && fr.w ≤ 170), and total ≤ width
centred(fr) = |fr.x+fr.w/2 - W/2| ≤ 8; rightAligned(fr) = !centred && |fr.x+fr.w - W| ≤ 8
lh(it): heading/banner/feature/price/contact 1.04; quote 1.23; stat 1; else 1.6
top-level: minY = min f.d.y over vis; y0 = minY > 0 ? clamp(minY,16,44) : 0
bottom = place(cut(roots), 0, A, y0, 0)        // x0 = 0, width = A
tail = h.d - maxBottom_d; height = bottom + (tail > 0 ? clamp(tail,16,44) : 0)
bleed 'all' items: out[i] = [0,0,A,height]
all values Math.round
```

### C4. fontSize and the role table

```
roles(type) (selector relative to the item's .inner):
 heading: main ':is(h1,h2,h3)'           text: main 'p'                 quote: main 'blockquote', cite 'cite'
 stat: main '.number', body 'p'          button: main '.cta'            list/steps: main 'li'
 faq: main 'summary', body 'p'           image: caption 'figcaption'    banner: main ':is(h1,h2,h3)', cta '.cta'
 feature/contact: main ':is(h1,h2,h3)', body 'p', cta '.cta'            price: same + number '.number'
 gallery/divider/shape/icon: none
headingLed = heading, quote, stat, faq, feature, price, contact, banner   (main uses design.headingSize)
textLed    = text, list, steps, button                                     (main uses item.size)
defaults: main heading by level {h1:64, h2:44, h3:30} (feature/price/contact h3 30, banner h2 44); quote 40; stat 64; faq 20;
          text/list/steps 17; button 15; body 17 (item.size ?? 17); cta 15; cite 15; number 40; caption 14
fontSize(item, bp, role):
  n = role==='main' ? (headingLed ? design.headingSize ?? def : item.size ?? def) : role==='body' ? item.size ?? 17 : def[role]
  if bp==='t': n = role==='main' && design.tabletSize ? design.tabletSize : round(min(n, 15+(n-15)*.72))
  if bp==='m': n = role==='main' && design.mobileSize ? design.mobileSize : round(min(n, 16+(n-16)*.5))
  return n
floor(n) = n > 24 ? round(.6*n) : min(n, 15)
rule: font-size:max(calc(N*var(--u)),Fpx)
```

### C5. sectionCSS(section, P)

```
S = '.sheet .b'+P+'>.inner>.field'; I = j => S+'>.b'+P+'-0-'+j
block(bp):
  {rects, height, width, hidden, mode} = F.frames(section, bp); c = F.compile(rects, height, width, items, bp)
  u = bp==='d' || (bp==='t' && mode==='auto') ? 'min(1px,calc((100cqw - 48px)/'+width+'))'
      : bp==='t' ? 'calc((100cqw - 48px)/720)' : 'min(1.25px,calc((100cqw - 40px)/350))'
  out = S+'{--u:'+u+';margin-inline-start:calc((100cqw - '+width+'*var(--u))/2 + '+c.minX+'*var(--u));grid-template-columns:'+cols+';grid-template-rows:'+rows+'}'
  for j in 0..n-1:
    if hidden.has(j) (flow-hidden): out += I(j)+'{display:none}'; continue
    if !rects[j]: continue                                   // hidden by design.visible (legacy !important rule hides it)
    a = c.areas[j]
    decl = 'grid-area:'+a.r1+'/'+a.c1+'/'+a.r2+'/'+a.c2+';align-self:'+a.align+';height:'+(a.fixedH ? 'calc('+a.fixedH+'*var(--u))' : 'auto')
    if a.bleed: decl += ';justify-self:start;width:100cqw;margin-inline-start:calc(-1*((100cqw - '+width+'*var(--u))/2 + '+c.minX+'*var(--u)))'
    if bp==='d': decl += ';z-index:'+(j+1) + (pad ? ';padding:calc('+pad+'*var(--u))' : '') + (rot ? ';rotate:'+rot+'deg' : '')
    out += I(j)+'{'+decl+'}'
    for role of F.roles(type): n = F.fontSize(item,bp,role.role); out += I(j)+'>.inner '+role.sel+'{font-size:max(calc('+n+'*var(--u)),'+floor(n)+'px)}'
  return out
sectionCSS = block('d') + '@container website (640px < width <= 960px){'+block('t')+'}' + '@container website (width <= 640px){'+block('m')+'}'
designCSS(page, edit): css = legacy (skips per A3/A13) + St per block + St.globalCSS + (anyFree ? F.baseCSS() + each free sectionCSS : '')
                       return css ? '.sheet{container-name:website}'+css : ''
```
`height:auto` in the t and m blocks resets a fixed desktop height when the alignment changes.

### C6. frames(section, bp), including manual frames with missing items

```
d: rects[j] = visibleAt(j,'d') ? f.d : null; height = max(h.d, max bottom); width = w; mode 'manual'
t/m auto: t → as d but visibleAt(j,'t'); width = w; height = h.d-based max; mode 'auto'
          m → F.flow(section) (rects, hidden, height); width = 350
t/m manual: ref = 720|350; have = visible items with f[bp]; missing = visible items without f[bp], in F.order
  cur = have.length ? max bottom(have) + 24 : 24
  for j of missing:
    t: s = 720/w; r = [round(f.d.x*s), cur, round(f.d.w*s), round(f.d.h*s)]
    m: r = mobile leaf rule of C3 (x0 = 0, width = 350, no children, gaps ignored) with y = cur
    rects[j] = r; cur = r.y + r.h + 24
  height = max(h[bp] ?? 0, missing.length ? cur : max bottom(have)); width = ref
```

### C7. Convert (arrange.convert, pure part F.toFree)

DOM step (arrange):
```
E = desktop edit width (A18)
m = canvas.measureOffscreen(page, P, [E, 768, 390])
roles are measured with the per-type selectors below, relative to the section's top-left, in layout px
then: section = F.toFree(block, page, {d:m[0], t:m[1], m:m[2]})
      commit(p => { p.blocks[P] = section; select items })
```

Pure step (`F.toFree`):
```
W = clamp(page.width, 480, 1600)
for each bp: uB = F.unit(bp,'manual',width,W) (t uses 720), x0 = F.origin(…)
frame(rect) = [round((x - x0)/uB), round(y/uB), round(w/uB), ceil(h/uB - .01)]
section = {type:'free', pad:0, align:'left', radius:block.radius, w:W, h:{d,t,m from measured section heights/uB},
           bg/fg/anchor copied, design: subset {visible, edgeShape, fill2, angle, glass, elevation, opacity}, cols:[items]}
```

Mapping (items in z-order, back first; the selector is the measured role element):

| Source | Items | Transferred style |
|---|---|---|
| hero | image (`img,.art`: src, alt, focal, focalX, radius=block.radius); text (`.eyebrow`: eyebrow → text, size=12, design {caps:true, weight:600}); heading (`:is(h1,h2,h3)`: title + marks.title, heading=tag); text (`p`: text + marks.text); button (`.cta`: label, href, design.cta) | headingSize, tabletSize and mobileSize = measured font px / u at each width (clamped to limits); lineHeight and tracking from block.design onto the heading; body text: size, tabletSize and mobileSize measured; align = block.align |
| hero, cover layout | image gets `bleed:'all'`; add shape rect `bleed:'all'`, bg `#000000`, design.opacity = shade ?? 45 (above the image); text items get fg `#ffffff` unless block.fg | as above |
| split | heading (h2), text, image (crop dropped; frame keeps the measured aspect) | as hero |
| banner | heading (h2), button with bg `@paper` and fg `@ink` (applied to `.cta`, A15); if block.accent: section bg `@accent`, fg = `B.accentInk(page)` hex | |
| contact | heading (h3), text, button | |
| gallery | three image items (src/alt, src2/alt2, src3/alt3) from the three `img,.art` rects | radius |
| top-level heading, text, quote, list, steps, button, divider, image, feature, price, stat, faq | one item of the same type, all fields copied, pad 0, frame = `.inner` content box (rect minus padding) | block bg, tint (resolved tone hex = mix(ink 6 %, paper)) and accent move to the section bg; item keeps align, bold, italic, design minus the A3 reject list; main font sizes measured as above |

Convertible types are hero, split, banner, contact, gallery and the top-level leaves in the last row. nav, footer, space, columns and thirds are never convertible.

### C8. materialize(section, bp, measured)

```
precondition: bp ∈ {t,m} and F.mode(section,bp) === 'auto'
cur = F.frames(section, bp)                 // automatic frames
for each item j:
  r = measured?.[j] ?? cur.rects[j]         // measured = canvas.measureItems(P), the real rects incl. grown text
  if r: item.f[bp] = r.map(Math.round)
  else if flow-hidden at m:                 // keep it hidden after becoming manual
     item.f.m = [0, 0, 1, 1]; set design.visible so the visible device set = previous set minus 'mobile'
     (all → 'noMobile'; noTablet → 'desktop'; tablet → keep it visible instead of hiding everywhere)
section.h[bp] = round(max(cur.height, max bottom of r))
```
Callers (`arrange.applyFrames` and drop) call this inside the same commit, then call `ed.notice('madeManual')`.

### C9. settle(changed)

```
bp = ed.bp()
for P of changed where blocks[P].type === 'free':
  s = blocks[P]; if bp !== 'd' && F.mode(s,bp) === 'auto' continue
  m = canvas.measureItems(P); patch = []
  for j: fr = s.cols[0][j].f[bp]; if !fr || !m[j] continue                      // appended items stay unframed
    ny = Math.abs(m[j][1]-fr[1]) >= .5 ? Math.round(m[j][1]) : fr[1]
    nh = F.isAuto(type) && Math.abs(m[j][3]-fr[3]) >= .5 ? Math.ceil(m[j][3]-.01) : fr[3]
    if ny !== fr[1] || nh !== fr[3] → patch.push([j, ny, nh])
  if patch.length: commit(p => { apply; s.h[bp] = max(s.h[bp] ?? 0, max bottom) }, {mode:'settle', amend:true, settle:false})
```
`measureItems` uses `getBoundingClientRect` for unrotated items and offsets for rotated ones. It divides by `k*u` and subtracts the origin. Settle also runs from `canvas.endEdit()` after inline typing.

### C10. adopt(item, from, to, bp, rect)

```
remove from from.cols[0]; push onto to.cols[0] (top of z-order); remap group id if it collides in `to`
delete item.f.t, item.f.m                                 // frames of another section are meaningless
if bp === 'd': item.f.d = rect
else:
  if F.mode(to,bp) === 'auto': F.materialize(to, bp, canvas.measureItems(toIndex))   // caller passes measured
  item.f[bp] = rect
  s = w_to / F.refWidth(to,bp); fixed = button|icon
  w = fixed ? f_old.d.w : round(rect.w*s); h = fixed ? f_old.d.h : round(rect.h*s)
  item.f.d = [clamp(round(rect.x*s), 0, w_to - w), maxBottom_d(to) + 24, w, h]   // appended below on desktop
to.h.d = max(to.h.d, item.f.d bottom); for manual bps without a frame the item is appended by C6
```

### C11. Group resize and rotation

```
U = union of start rects; U' = S.resize({rect:U, handle, …}) (keepRatio for corners unless Shift inverts per type rule)
sx = U'.w/U.w, sy = U'.h/U.h
each r: [round(U'.x + (r.x-U.x)*sx), round(U'.y + (r.y-U.y)*sy), max(1,round(r.w*sx)), max(1,round(r.h*sy))]
fonts: single heading/text/quote/stat on a corner, or any group with sx === sy:
       main key (headingSize | size) = clamp(round(n*sx)); also scale tabletSize/mobileSize if set
side handles on text: width only; auto heights are re-measured by settle
keepRatio default: image → true on corners (Shift → false); everything else → false (Shift → true); Alt → fromCenter
rotation (single item): a = atan2(p.y-c.y, p.x-c.x)*180/π + 90; Shift → round(a/15)*15;
  else snap to 0/90/180/-90/180 if within 4°; normalize to -180..180; integer; preview canvas.rotate; commit rot (0 deletes)
section bottom (data-h=sec-s): h' = max(maxBottom(bp), round(h0 + dyDesign)); preview canvas.preview(F.sectionCSS(clone with h'))
```

### C12. Click insert, findSpot and defaults

```
defaults [w,h]: heading 560×60, text 480×110, quote 560×140, list 360×120, steps 360×120, button 180×52, divider 480×16,
  image 420×300, gallery 720×300, feature 320×260, price 320×300, stat 220×140, faq 560×120, contact 480×220,
  banner 720×160, shape 200×200, icon 48×48
insert(blocks, {section}):
  section || blocks[0] is a section type → splice after the current top-level section (or at the end)
  else if state.slot && none of blocks is item-only → append to that column
  else if the current selection is in a free section P (item or the section itself) → for each block: [x,y] = findSpot(P, bp, w, h); f[bp] = [x,y,w,h]
       (bp auto → materialize first, notice)
  else → new free section after the current section: h.d = h+80, item at [round((W-w)/2), 40, w, h]
  select the inserted paths
findSpot(P, bp, w, h): ref = refWidth; rects = visible frames
  xs = [0, ...rects.map(r => r.x+r.w+24)].filter(x => x+w <= ref); ys = [24, ...rects.map(r => r.y+r.h+24)]
  for y of sorted ys, x of sorted xs: if no rect intersects [x-16,y-16,w+32,h+32] → return [x,y]
  return [round((ref-w)/2), maxBottom + 24]   // the section grows to fit
```

### C13. Snapping

```
S.move:
  if disabled return {dx:0, dy:0, guides:[], gaps:[]}
  per axis (x with edges L=x, C=x+w/2, R=x+w; candidates: frame 0, w/2, w and each target's x, x+w/2, x+w;
            y likewise with frame 0, h/2, h):
    cands = for each moving edge e and candidate c with |c-e| <= t: {d:c-e, kind: same-type(e,c) ? 0 : 1, near: perpendicular distance
            between box and the target (0 for the frame), src: target index or -1}
    equal gaps (x): row = targets overlapping box vertically (overlap > 0); L = row item with max right <= box centre, R = min left >= centre
      gapsInRow = consecutive non-overlapping pairs in row sorted by x → g values
      L && R: x* = round((L.right + R.x - w)/2) if both gaps >= 0 → candidate kind 0.5
      L: for g of gapsInRow: x* = L.right + g;  R: x* = R.x - g - w        → candidate kind 0.5
      only candidates with |x*-x| <= t
    pick min by (|d|, kind, near, src === -1 ? 1 : 0, src)       // edges before gaps before mixed; nearest target; items before frame
  final = box + (dx, dy)
  guides: per snapped axis, every candidate c (all targets plus frame) with |c - any final edge| < .5 →
          {axis, pos:c, from:min(final top, target top), to:max(final bottom, target bottom)} (frame: 0..frame.h); merge equal pos
  gaps: for an equal-gap snap, emit a marker for the new gap and for each reference gap of equal size
S.resize: moving edges only (per handle); candidates as above plus sizes: |newW - target.w| <= t → width snap (kind 0);
  pick the best per axis, keepRatio → snap only the dominant axis (larger |Δ|/size), derive the other from the ratio,
  anchor the opposite edge (fromCenter: centre); clamp to ≥ min; round; sizes = matched target sizes
S.distances: other given → horizontal: separated → gap between facing edges; overlapping → |left-left| and |right-right|; vertical likewise;
  no other → distances to frame edges 0, w, 0, h. Labels at the middle of each measured segment
```

### C14. Drag loop, auto-scroll and the ghost

```
pointerdown(e) on stage (composedPath; ignore inside .hpb-menu, the editing field, scrollbars):
  if !ed.canEdit() → return
  if e.button === 1 || spaceHeld → startPan(e); return
  if e.button !== 0 → return
  overlay handle (data-h) → pending {type: resize|rotate|secResize}
  section bar move (data-sec=move) → pending {payload:{from:'section'}}
  else hit = canvas.hit(cx, cy, {alt:e.altKey}):
    null/paper → pending marquee (stage); section of a free section → marquee in P
    item → selection: ctrl/shift → ed.select(path,{toggle:true}) (toggled off → no drag);
           else if !state.paths.includes(path) → ed.select(path)
           payload {from:'items'}
    block in a column → payload {from:'block', path}
    element in a convertible structured section → payload {from:'virtual', section, role, el} (selects the block)
    top-level leaf section body → payload {from:'virtual'} (same conversion rule)
  e.preventDefault(); canvas.focus(state.path) (preventScroll); stage.setPointerCapture(e.pointerId)
  pending = {id, x0:cx, y0:cy, t0:now, touch: e.pointerType==='touch', wasSole: paths was [path] before, …}
  touch: a non-passive 'touchmove' listener calls preventDefault once the 180 ms hold has passed; movement ≥ 8 before 180 ms → abort (native scroll)
pointermove: last = {cx, cy, shift, ctrl, alt}
  pending && !active: dist = hypot(...); need = touch ? (now-t0 >= 180 && dist >= 8) : dist >= 4; if need → begin()
  active → requestFrame()
begin(): ed.emit('gesture',{active:true}); overlay.setDragging(true); session = {
   k: canvas.k(), s: canvas.scale(), sections: cached paper rects of all top-level sections (no change during the gesture),
   items: start design rects of the selection (or the measured rect for virtual/block/new), u, origin per section,
   targets: other visible items' rects at bp (snap), lift: canvas.lift(P, true) }
  new/file payload: ghost = canvas.ghost(blocks, page) (nested shadow host with styles + designCSS of a one-section fake page
                    {blocks:[{type:'free', w:Wtarget, h:{d:h}, cols:[[item with f.d=[0,0,w,h]]]}]}, sized to the paper width)
frame(): p = canvas.toPaper(last.cx, last.cy); d = {(p.x-p0.x)/u, (p.y-p0.y)/u} design px
  shift → zero the smaller component (re-evaluated each frame)
  target = targetAt(p, payload)          // gap zone ±10/k around section boundaries, below the last section → gap, then by kind (B.9)
  free/convert target: box = startUnion + d expressed in the target section's design space (origin difference / u);
    snap = S.move({box, targets of that section, frame:{w:ref, h:height}, t:6/(k*u), disabled:last.ctrl})
    final = box + snap; rects per item = start + (final - startUnion)
    preview: same section → canvas.translate(paths, (final.x-startUnion.x)*u, …) paper px
             other section/new → translate by the paper difference between the start origin and the target origin
    overlay.guides(snap.guides, P); overlay.gaps(...); overlay.target(P, kind)
  list/gap target: element/ghost follows the pointer (translate); overlay.insertion(line); overlay.ghostBox for section payloads
  overlay.labels([...]) for resize W×H and rotation
autoScroll loop (rAF while active): r = stage rect; edge = 40; v = 0
  if cy < r.top+edge → v = -ceil((edge-(cy-r.top))/edge*18); if cy > r.bottom-edge → v = +…; same for x
  if v: stage.scrollTop += vy; stage.scrollLeft += vx; frame()    // paper moved under a still pointer
pointerup: if active → result = currentTarget; cleanup(); ed.arrange.drop(payload, result, {duplicate: last.alt}) or applyFrames/resize commit
           else → if hit was sole-selected before and has a field under the pointer and no modifiers → canvas.startEdit(path, key, {cx, cy})
           mark consumeClick
cancel (Escape, pointercancel, window blur, ed.cancelGesture, policy): cleanup(); no commit
cleanup(): canvas.translate(all,0,0); canvas.place(*,null); canvas.rotate(*,null); canvas.preview(null); canvas.lift(P,false);
           ghost?.remove(); overlay.guides(null) … overlay.setDragging(false); releasePointerCapture; emit('gesture',{active:false})
marquee: rect in paper px → select items of P whose rect at bp intersects; Shift adds
pan: stage.scrollLeft -= dx/z; scrollTop -= dy/z
```

### C15. Drop commit per target kind (arrange.drop)

```
all kinds: one ed.commit(page => …); selection = moved or created items; return true
free, same section, payload items: for each index: F.setFrame(s, j, bp, rect) (bp auto → materialize(s, bp, measured) first, notice)
   duplicate (Alt): clones = W.copy(item); clone.f[bp] = rect, push on top; originals untouched; select clones
   s.h[bp] = max(s.h[bp], max bottom)        (auto m: height comes from flow, skip)
free, other section: for each item in payload order: F.adopt(item, from, to, bp, rect); duplicate → adopt clones instead
free, payload block/new/file: block = (block ? remove from list : clone new); strip nothing (it becomes an item): item.f = {}; F.setFrame(to, j, bp, rect)
   (new item at bp t/m: also f.d via the adopt scaling rule)
free, virtual: convert source P (C7) inside the same change; map role → item index; then as "free, same section" (or other section via adopt)
convert: newSection = F.toFree(target block) inside the change; then place payload items as in "free" with target.rects
list: block = remove from source (strip f, rot, lock, group, bleed, name); splice into column at index (adjust index when same list and source < index)
gap: payload section → move the top-level block to index (adjust index if source < index)
     payload new with section:true → splice blocks at index
     else → s = makeBlock('free'); s.w = page.width; item.f = {d:[clamp(target.x,-w/2,W-w/2), 40, w, h]}; s.h.d = max(160, h+80); splice at index
replace: block['src'+suffix] = dataURL (alt kept)
null: no commit (cancel)
```

### C16. Keyed morph (canvas.draw)

```
html = page.blocks.map((_, i) => B.renderSection(page, i, true, {image: canvas.imageURL}))
design = B.designCSS(page, true); if design !== lastDesign → styleDesign.textContent = design
changed = []
for i: if !invalid.has(i) && html[i] === lastHTML[i] && sheet.children[i]?.dataset.block === String(i) continue
       next = parse(html[i]) (template.innerHTML = html[i]; template.content.firstElementChild)
       cur = sheet.children[i]; cur ? morph(cur, next) : sheet.append(next); changed.push(i)
remove extra children; lastHTML = html; invalid.clear(); highlight(); restoreFocus()
morph(a, b):
  if a.nodeType !== b.nodeType || a.nodeName !== b.nodeName → a.replaceWith(b); return
  text/comment: if a.nodeValue !== b.nodeValue → a.nodeValue = b.nodeValue; return
  sync attributes (remove missing ones except contenteditable/spellcheck on the editing field; set changed ones)
  if a is the editing field → return (children untouched, caret kept)
  key(n) = n.nodeType === 1 && n.getAttribute('data-block') || ''
  pool = Map(key → a-child) for keyed a-children; ai = a.firstChild
  for bc of [...b.childNodes]:
    k = key(bc); m = k ? pool.get(k) : (ai && !key(ai) && ai.nodeName === bc.nodeName ? ai : null)
    if m: if m !== ai → a.insertBefore(m, ai) else ai = ai.nextSibling; pool.delete(k); morph(m, bc)
    else a.insertBefore(bc, ai)
  remove remaining nodes from ai onward that were not matched, and every unmatched pooled node
restoreFocus: if the focused part was disconnected → canvas.focus(state.path) with preventScroll
blob cache: Map(dataURL → blobURL) built from atob; after each draw, URLs unused for 2 draws are revoked; revoke all on abort
```
Sections are compared as strings. Styles are replaced only when they change. Images keep their element and src, so they are never decoded twice.

---

## D. Tasks

Contract to keep green until T13 updates the tests: palette `[data-type]` clicks insert; `[data-do]`, `[data-key]`, `[data-design]`, `[data-column]`, `[data-tab]` and `[data-mark]` keep their meaning; `.selected` is set on canvas parts; `.hpb-message`; `actions.inspect()`; save and conflict behaviour.

### Stage 1a (parallel)

**T1. Icons, snap and style (pure)**
- Files: create `ui/js/desktop/apps/homepage-studio-icons.js`, `scripts/gen-homepage-studio-icons.mjs`, `homepage-studio-snap.js` and `homepage-studio-style.js`; create `<SCRATCH>/tests/t1.mjs`.
- Dependencies: none.
- Steps:
  1. Write the generator. It reads `assets/storymaker/icons/lucide.json`, keeps a curated list of about 170 ids (toolbar plus content icons), fails on missing ids and never alters existing entries (A8). Output: B.5.
  2. Implement Snap as in B.3 and C13.
  3. Implement Style as in B.4: CSS per new key, shapes (rect radius, ellipse 50 %, polygons for triangle/diamond/star/arrow, masks for blob/wave), image masks, edge shapes on the section bottom, burger CSS (A9), and enter animations under `@supports (animation-timeline:view())` and `@media (prefers-reduced-motion:no-preference)`. With `edit` true, no hover, enter or sticky rules (A5). Hover uses `translate` and `scale` (A5).
- Acceptance (`node <SCRATCH>/tests/t1.mjs`):
  - equal-gap snap between two items, centred gap, and tie-breaking (an edge beats a gap at equal distance);
  - resize with keepRatio and size match;
  - `St.blockCSS` is deterministic;
  - `Ic.url` contains no `<`, `"`, `#`, `'` or whitespace.
- i18n: none.

**T2. Free layout core (pure)**
- Files: create `ui/js/desktop/apps/homepage-studio-free.js` and `<SCRATCH>/tests/t2.mjs`.
- Dependencies: none.
- Steps: implement B.2 with C1 to C8, C10 to C12 and C4.
- Acceptance:
  - compile of 3 items gives exact track strings and `minmax` only on auto bottom rows;
  - a negative x gives `minX < 0`;
  - flow of a text column beside a tall image keeps the column together;
  - three icons stay side by side; a decorative shape is hidden;
  - a parent inset falls in 16..24;
  - manual mobile with one missing item appends it;
  - fontSize matches the formula cases;
  - `toFree` with synthetic measures gives integer frames.
- i18n: none.

### Stage 1b

**T3. Blocks model and renderer**
- Files: modify `homepage-studio-blocks.js` and `internal/server/homepage_studio_page_test.go`; create `scripts/test-homepage-builder.mjs`.
- Dependencies: T1, T2.
- Steps:
  1. **Before any edit**, with the old `blocks.js`, compute SHA-256 hashes of `serialize()` for these fixtures and freeze them in the Node test: `newPage('service')`, `newPage('portfolio')`, a page with every old type, and every template from `homepage-studio-templates.js` with fixed fake photos and `key=>key` labels.
  2. Implement B.1 and A1, A3, A6, A9, A10, A13, A15, A16 and A25: lazy dependencies, `clone`/`equal`, `designCSS(page, edit)`, `renderSection`, edit render without grips or contenteditable, and the `menuLabel` render.
  3. Build `scripts/test-homepage-builder.mjs` from the T1 and T2 cases plus: byte identity (the frozen hashes), round trip of a free page in which an image at the back of the z-order is lower on the page than an image item in front (reading order ≠ array order), rejection cases (shape at top level, `f` outside free, unknown icon, bad tokens), and a check that tokens render as `var(--accent)`.
  4. In the Go renderer test: apply the type filter (A25), and add a second node run that loads icons, free, snap, style and blocks, serializes a page with every new feature, and saves it through `tools.SaveHomepageStudioPage`.
- Acceptance:
  - `node scripts/test-homepage-builder.mjs` passes;
  - `go test ./internal/server -run HomepageStudioPageRenderer` passes;
  - `go test ./ui -run "HomepageStudio(TemplateCatalogue|DesignModel)"` passes.
- i18n: `free`, `shape`, `icon`, `shapes`, `menuLabel`.

### Stage 2 (parallel; integration check by the coordinator at the end)

**T4. Canvas**
- Files: rewrite `homepage-studio-canvas.js`.
- Dependencies: T3.
- Steps:
  1. Implement B.10 Canvas and C16.
  2. Stage structure: the transform scale is set inline on the host; the world size follows a ResizeObserver on the host.
  3. Coordinates and measurements as in A17, A18 and A20; `measureOffscreen` uses a hidden host at `left:-99999px` with its own shadow root holding `styles` and `designCSS(page,true)`; the ghost as in C14.
  4. Inline editing with on-demand `contenteditable` (A23, A24): caret placed with `document.caretPositionFromPoint(x,y,{shadowRoots:[shadow]})` when available, otherwise at the end of the text; Escape blurs; blur ends editing, then settle.
  5. Click handler: synthetic clicks select when `drag.consumeClick()` is false. Preview link navigation as today. Editing CSS as in A4, A5 and A17.
- Acceptance (coordinator harness):
  - a commit that moves an item replaces no `<img>` node (MutationObserver);
  - `k()` is correct at zoom 0.5 and 1.5;
  - inline typing keeps the caret while the inspector redraws.
- i18n: none.

**T5. Overlay and editor CSS**
- Files: create `homepage-studio-overlay.js` and `ui/css/desktop-app-homepage-studio-editor.css`.
- Dependencies: T3.
- Steps:
  1. Implement B.10 Overlay and the B.11 classes. Positions come from `canvas.itemBox` and `canvas.field` multiplied by `s`. A rotated frame uses `transform:rotate()` on `.hpb-sel`. Handles are 8 px squares, the rotation handle sits 24 px above, and all sizes are constant on screen.
  2. Section bar on hover or selection of a section; quick toolbar above the selection; `+` buttons on section boundaries (`[data-gap]`, which call `arrange.insert` with a free section).
  3. Context menu rendering with roving focus and Escape. Help dialog.
  4. Editor CSS: `.hpb-world{position:relative;margin:0 auto}`, `.hpb-paper{position:absolute;left:0;top:0;transform-origin:0 0;background:#fff;box-shadow…}`, `.hpb-overlay{position:absolute;inset:0;pointer-events:none}`, every overlay part, `--vd-mat-*` tokens, coarse-pointer handle sizes (14 px) and reduced motion.
- Acceptance:
  - handles keep a constant screen size from 25 % to 200 %;
  - the frame of a rotated item matches the item visually;
  - the menu stays inside `.hpb` at a 390 px shell.
- i18n: `moveSection`, `sectionHeight`, `rotate`, `addHere`, `quickBar`, `contextMenu`, `shortcutsTitle`.

**T6. Drag**
- Files: create `homepage-studio-drag.js`.
- Dependencies: T3.
- Steps:
  1. Implement B.10 Drag and C14, with targets per B.9.
  2. Resize and rotate per C11 with previews (`canvas.place`, `canvas.preview`, `canvas.rotate`) and the W×H label; commit through `arrange.applyFrames`.
  3. Section bottom resize, marquee, pan, Ctrl+wheel zoom, OS files via `dragover`/`drop` (prepare on drop, then a revision check). Touch hold.
  4. Cancel paths (A19, A20, policy). Suppress the click after a drag.
- Acceptance (real mouse in the harness):
  - drop accuracy ≤ 1 px;
  - siblings unmoved;
  - Escape restores the start state;
  - auto-scroll while holding near the bottom edge moves the item with the page.
- i18n: none.

**T7. Arrange**
- Files: create `homepage-studio-arrange.js`.
- Dependencies: T3.
- Steps:
  1. Implement B.10 Arrange: `drop` (C15), `applyFrames` (materialize and notice), `convert` (C7, DOM part), `insert` and `make` (C12).
  2. Commands: align and distribute (`F.align` against the section when one item is selected); order (Ctrl+] / Ctrl+[, with Shift to front or back); group and ungroup (lowest free group id); lock; hide on this device (sets `design.visible`); delete; duplicate (offset +16/+16, on top); copy, cut and paste (also between pages, through `ed.clipboard`); copy and paste style (W.pasteStyle); nudge (merge key); select all, next and parent; bleed; use as background (image → `bleed:'all'`, sent to back); back to automatic.
  3. `keydown` for every shortcut in the spec's §7 that is not save, undo or zoom, plus the Escape chain (text → element → section → page).
  4. The context menu contents from §7. The shortcut help dialog.
- Acceptance:
  - a gesture is one undo step;
  - convert followed by undo restores the exact old bytes;
  - Ctrl+G then Ctrl+Shift+G round-trips;
  - paste on another page keeps the frames.
- i18n: `cut`, `duplicate`, `order`, `bringForward`, `sendBackward`, `bringToFront`, `sendToBack`, `align`, `alignLeft`, `alignCenter`, `alignRight`, `alignTop`, `alignMiddle`, `alignBottom`, `distributeH`, `distributeV`, `group`, `ungroup`, `lock`, `unlock`, `hideDevice`, `convert`, `editText`, `replaceImage`, `useAsBackground`, `copyStyle`, `pasteHere`, `selectParent`, `selectAll`, `shortcuts`, `madeManual`, `backToAuto`, `converted`, plus about 12 `help_*` keys for the help rows.

**T8. Builder wiring**
- Files: modify `homepage-studio-builder.js`, `homepage-studio-inspector.js` (move only), `ui/css/desktop-app-homepage-studio-builder.css`, `ui/js/desktop/core/module-loader.js`, `ui/homepage_studio_builder_browser_test.go` (script list only) and `ui/homepage_studio_templates_browser_test.go` (`loadHomepageStudioEditor` lists only).
- Creates: `homepage-studio-media.js` (moved code), and stubs `-controls.js`, `-layers.js`, `-sections.js` and `-drafts.js` with the B.10 no-op APIs; CSS stubs `-panels.css`, `-library.css` and `-media.css` (one rule each that reads `--vd-mat-panel`).
- Dependencies: T3.
- Steps:
  1. State, the `ed` object, the commit and history protocol (B.6 to B.8, `B.clone`/`B.equal`, 200 steps, settle hook C9) and selection normalization.
  2. Stage markup per B.11. Top bar with `Ic.svg` icons, zoom control and guides toggle.
  3. Footer breadcrumb (Page > Section > Element, clickable), size meter and help button.
  4. Palette: click calls `arrange.insert`; pointerdown calls `drag.startPalette`; remove HTML5 draggable.
  5. Move `inspector()`, `field`, `range`, `options`, `changeControl` and `mutate` verbatim into `Inspector.create(ed)`. Move `prepareImage`, `image`, `dropPhoto` and the AI dialog into `Media.create(ed)`.
  6. Delegate keydown: `arrange.keydown` first, then save, undo and zoom (Ctrl++, Ctrl+-, Ctrl+0). Policy, step, replace and close call `ed.cancelGesture()`.
  7. Loader and test script lists (B.0). Remove the old `.hpb-paper` and `.hpb-drop` rules.
- Acceptance:
  - `go test ./ui -run HomepageStudioBuilderLocales` passes;
  - the existing builder browser test passes up to the HTML5-drag steps (T13 rewrites those);
  - `builder.js` stays at 1000 lines or fewer.
- i18n: `zoom`, `zoomIn`, `zoomOut`, `zoomFit`, `guides`, `insert`, `elements`, `sections`, `layers`, `breadcrumb`, `pageSize`, `help`.

### Stage 3 (parallel)

**T9. Inspector**
- Files: modify `homepage-studio-inspector.js` and `-controls.js`; modify `-panels.css`.
- Dependencies: stage 2.
- Steps:
  1. Panels from §8, as `<details data-section>`: Arrange (X, Y, W, H at the current device with an inherited badge, rotation, align, distribute, order, bleed), Content, Typography (font, weight, caps, sizes per device), Fill (colour control: theme swatches, page colours in use, hex input, native picker; gradient and angle; glass; opacity), Image (focal point, filter, mask, replace), Border and effects (border, edge colour, radius, elevation, hover, enter), Spacing, Responsive (visible; "Back to automatic" when manual at t or m), Anchor.
  2. Multi-selection shows Arrange plus the shared controls. Shape kind and icon picker with search.
  3. Keep `[data-key]` and `[data-design]`. Text format bar unchanged.
- Acceptance:
  - editing W on mobile makes the section manual and shows the notice;
  - tokens display as hex in colour inputs;
  - the shell at 390 px does not overflow.
- i18n: `arrange`, `x`, `y`, `w`, `h`, `rotation`, `inherited`, `content`, `fill`, `gradient`, `angle`, `glass`, `opacity`, `elevation` (+ `soft`, `medium`, `strong`, `none`), `hover` (+ `lift`, `grow`, `glow`, `dim`), `enter` (+ `fade`, `up`, `zoom`, `fromLeft`, `fromRight`), `filter` (+ `gray`, `sepia`, `warm`, `contrastFilter`, `softFilter`), `mask` (+ `circle`, `arch`, `blob`, `hexagon`), `weight`, `caps`, `edgeShape` (+ `slant`, `curve`, `wave`), `sticky`, `menu` (+ `wrap`, `burger`), `effects`, `kind`, the shape kind keys (`rect`, `ellipse`, `triangle`, `diamond`, `star`, `arrow`, `line`), `iconPick`, `iconSearch`, `bleed` (+ `bleedX`, `bleedAll`), `themeColors`, `pageColors`, `hex`, `multiple`.

**T10. Layers, checks and drafts**
- Files: modify `-layers.js`, `-drafts.js`, `homepage-studio-workspace.js` and `-library.css`.
- Dependencies: stage 2.
- Steps:
  1. Layers tree (`data-tab="outline"`): type icon, name (double-click renames to `name`), lock, hide on this device, multi-selection, pointer-drag reorder and move between containers with an insertion line. z-order is shown front first.
  2. Workspace: contrast checks through `B.resolve`; outline code removed.
  3. Drafts: IndexedDB `aurago.homepage`, store `drafts`, key `siteId/page`, value `{page, version, time}`. Debounced 1500 ms after commits. Cleared on save. `offer` is called by `openPage` and `replace` (already wired by T8's stub call); it shows the message bar with Restore and Discard.
- Acceptance:
  - reordering in layers is one undo step;
  - a reload with unsaved work offers the draft;
  - a draft is never offered after a save.
- i18n: `rename`, `hideLayer`, `showLayer`, `draftFound`, `restoreDraft`, `discardDraft`.

**T11. Media**
- Files: modify `-media.js` and `-media.css`.
- Dependencies: stage 2.
- Steps:
  1. Upload. AI dialog (moved code, same tests).
  2. Gallery picker for `GET /api/image-gallery`: read the handler in `internal/server/image_generation_handlers.go` for the response shape; fetch images same-origin as the AI flow does.
  3. Focal-point mode: drag inside the selected image, preview through `canvas.preview`, one commit.
  4. "Optimise images" in the checks panel: re-encode each image to the largest needed width (frame w × 2 at desktop, capped at 1500) as WebP 0.82, in one commit, only where it gets smaller.
  5. Size meter.
- Acceptance:
  - optimise reduces the bytes of a 3000 px upload and is one undo step;
  - focal drag commits once.
- i18n: `pickImage`, `galleryEmpty`, `galleryFailed`, `optimise`, `optimised`, `focalMode`, `imageSize`.

**T12. Sections library and CSS polish**
- Files: modify `-sections.js` and `desktop-app-homepage-studio-builder.css`.
- Dependencies: stage 2.
- Steps:
  1. At least 18 presets in 8 categories, most of them free sections with overlaps, shapes and icons, built only from theme tokens and the page fonts, with texts from i18n.
  2. Live thumbnails: the gallery technique (scaled shadow frame, IntersectionObserver).
  3. Tiles insert at boundaries through `drag.startPalette` with `section:true`, or click.
  4. Polish: top bar, footer, stage background, all desktop themes, the 390 px shell, reduced motion.
- Acceptance:
  - every preset passes `serialize`/`parse`;
  - thumbnails render;
  - screenshots in every theme are reviewed by the coordinator.
- i18n: `cat_hero`, `cat_about`, `cat_services`, `cat_gallery`, `cat_testimonials`, `cat_prices`, `cat_faq`, `cat_cta`, `sec_<id>` for every preset, plus the preset sample texts (`sec_<id>_title` and `sec_<id>_text`).

### Stage 4 (parallel)

**T13. Tests**
- Files: modify `ui/homepage_studio_builder_browser_test.go`, `ui/homepage_studio_templates_browser_test.go`, `ui/homepage_studio_sites_browser_test.go`, `ui/homepage_studio_publish_browser_test.go` and the CI shard list; create `ui/homepage_studio_free_editor_browser_test.go`; append pure cases to `scripts/test-homepage-builder.mjs` if needed.
- Dependencies: stage 3.
- Steps:
  1. Update the existing tests for A23 and the pointer-based moves: columns via a real mouse drag, layers reorder via pointer.
  2. New `TestHomepageStudioFreeEditorBrowser` (real mouse, one test), covering: palette place, move with snapping, drop ≤ 1 px, siblings unmoved, Escape, a move across sections, resize, multi-selection, undo as one step, mobile manual frames, conversion accuracy (rects before and after ≤ 1 px), and export equals canvas at 1280, 768 and 390 px (item rects in a fresh page vs the editor, ≤ 1 px).
  3. Register the new test in exactly one Security Gates shard.
- Acceptance: all HomepageStudio tests pass; `TestUIBrowserCIShardsCoverEveryTest` passes.
- i18n: none.

**T14. i18n and docs**
- Files: modify `ui/lang/desktop/*.json` (16 files) and `ui/js/desktop/apps/AGENTS.md` (Homepage Studio builder bullets).
- Dependencies: stage 3.
- Steps:
  1. Merge all `<SCRATCH>/i18n/*.json`. Translate into the 14 other languages, keeping `{{name}}` placeholders.
  2. Rewrite the builder bullets: module ownership (B.0, B.7), the generated-output freeze (A8), test commands.
- Acceptance: `go test ./ui -run "HomepageStudioBuilderLocales|DesktopUsedI18nKeys"` passes.
- i18n: none.

---

## E. Risks

1. **Jump on drop.** Possible causes: fractional rounding, a ghost that differs from the result, adoption into a section with a different unit, or an unsettled text height. Countermeasures:
   - integer design px with u = 1 at every edit width (A18);
   - the moving element is the real element (translate) or an exact nested-shadow ghost;
   - adopt converts frames for every breakpoint;
   - settle stores real heights.

   Check: T13 measures `getBoundingClientRect` before `pointerup` and after redraw (≤ 1 px), and asserts that all other items are unchanged.

2. **Flicker and image reloads.** Countermeasures: keyed morph, the blob cache, style replaced only when it changes, no `innerHTML` on commit, and no model change during gestures. Check: a MutationObserver records zero removed `<img>` nodes during a move, and `img.complete` stays true.

3. **Text rewraps between the editor, the export and devices.** Countermeasures:
   - one CSS pipeline;
   - editor-only CSS that changes no geometry (A4, A5);
   - role-based scaled font sizes (A3, C4);
   - `p{max-width:none}`;
   - converting at three widths (A12).

   Check: T13 compares canvas rects with the exported page at 1280, 768 and 390 px.

4. **Focus and selection loss.** Causes: morph replacing the focused node, `contenteditable` toggling, `preventDefault` on pointerdown. Countermeasures:
   - the morph skips the editing field;
   - focus is restored to `state.path` with `preventScroll`;
   - parts get focus on pointerdown;
   - keyboard events are composed out of the shadow root.

   Check: type in an inline field while a control redraws, and the caret and text stay; Tab and arrow keys keep working after each commit.

5. **Slow drag on pages with many images.** Countermeasures:
   - rAF-coalesced frames;
   - snap targets and section rects cached at drag start;
   - `translate` only, with no layout or style writes per frame (except resize previews of one section);
   - no `elementFromPoint` in the move loop.

   Check: the coordinator drags across a page with 30 images and frame time stays under 16 ms; Escape leaves no `translate`, `.lift` or preview style behind.
