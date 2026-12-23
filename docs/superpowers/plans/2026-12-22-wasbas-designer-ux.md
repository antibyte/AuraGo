# WasBas designer: build plan

Spec: `docs/superpowers/specs/2026-12-22-wasbas-designer-ux-design.md`. This plan fixes the points where the first
contract was open. Where both differ, this plan wins.

## Parts and owners

| Part | Files | Needs |
| --- | --- | --- |
| A foundation | catalog, geometry, templates, both stylesheets, `en.json`, `de.json`, Node checks | – |
| B core | `wasbas-designer.js`, `wasbas-layout.js`, `wasbas.js`, `module-loader.js`, `menus-and-routing.js`, `ui/desktop_wasbas_registration_test.go`, bundles by `npm run build:ui` | A |
| C surface | `wasbas-designer-canvas.js` | A, core API |
| D panels | `wasbas-designer-palette.js`, `wasbas-designer-inspector.js` | A, core API, canvas API |
| E languages | 14 other files in `ui/lang/wasbas/` | A |
| F tests, handbook, AGENTS.md | Go browser tests, handbook chapter and build | B, C, D |

Script order in the loader, after `wasbas-form-source.js`: catalog, geometry, templates, canvas, palette, inspector,
`wasbas-designer.js`, `wasbas.js`.

## Final contract

### Shell (made by core)

```html
<div class="wb-fd-bar" role="toolbar">…</div>
<section class="wb-fd-tools"></section>                      <!-- palette fills it -->
<div class="wb-fd-stage">                                    <!-- canvas adds work and overlay before the foot -->
  <div class="wb-fd-foot"><div class="wb-fd-hint" data-fd="info" role="status"></div><div class="wb-fd-tray" data-fd="tray" role="group"></div></div>
</div>
<section class="wb-fd-props"></section>                      <!-- inspector fills it -->
```

Core owns bar, hint line, shortcut sheet and keys. Canvas owns work, windows, overlay, action bar, in-place text,
template cards and the tray content. Hint texts use `**bold**`; core escapes first, then turns the markers into `<b>`.

### Parts

Every part returns `{ render(what), reset(), dispose() }`. `render` is called with `model`, `selection`, `live` or
`view`, tolerates a missing model, updates in place and keeps scroll position and focus. Parts never keep a control
object across `render('model')`; they look it up again.

- Canvas adds `fit()`, `zoom(value)` (absolute, around the center), `zoomBy(direction)`, `zoomValue()`, `fitted()`,
  `editText(c, firstCharacter)`, `drag(kind, pointerEvent)` (palette drag with ghost, returns nothing), `spot(kind)`
  (free place for a click insert), `cancel()` (true when it ended a gesture or in-place edit), `flush()` (applies an
  open in-place edit, cancels a pointer gesture), `focus()`.
- Palette and inspector add `show(tab)` and `flush()`. The inspector adds `focus(key)`.

### Core API

As in the spec, with these rules:

1. `model`, `form`, `selection` are getters. `form` is explicit state, not derived from the selection. Selecting a
   component keeps the active window. Selecting a control of another window activates that window.
2. `children(form)`: controls up to the next Form without components. New visuals go directly after the last child of
   the active form, new forms before the first trailing component, components at the end. `controls[0]` cannot be
   removed. Removing a window keeps components.
3. `edit(fn, { key, select })`: snapshot, `fn(model)`, sanitize, compare, history, write, render. `fn` may return the
   new selection. A no-op leaves history and text alone. With `key` the step joins the previous one within 800 ms and the
   text is written 200 ms after the last call or on `flush()`.
4. `gesture(kind)` with `kind` `pointer` or `field`: `update(fn)` restarts from the state at the beginning, works in
   place, must not change the number of controls, never generates or writes, and ends with `render('live')`.
   `commit(fn)` may insert or remove, then behaves like `edit`. `commit` and `cancel` are idempotent.
   Starting any gesture, edit, selection or command first commits an open field gesture. During a pointer gesture
   commands and keys are refused except Esc and modifiers.
5. Sanitizing on every change: x, y, w, h are integers; only controls touched by the change are clamped into their
   window; sizes at least 8; window at least 160 × 96 and at least its outermost content edge (if content already lies
   outside, the current size is the minimum), at most 2048 × 1536, position 0 to 4096. Line breaks in strings become
   spaces, `|` inside a list entry and `|` or `,` inside a table cell become spaces.
6. History entries hold a structured clone plus the indexes of form and selection. Undo restores all three.
7. `rename(c, name)`: checks `F.identifier` and uniqueness without case, uses `S.rename`, also updates `Target` and
   `GridTarget` of components. Returns false and shows `nameError` when refused.
8. `menu(x, y, items)`: desktop menu from the option `menu`; afterwards the focus returns to the surface unless the
   action moved it. Designer keys pause while a menu is open (`document.querySelector('.vd-context-menu')`).
9. `on(target, type, fn, options)`: listener removed on dispose. `flush()`: commits open fields, in-place text and
   pending writes, cancels a pointer gesture.
10. `open(text)`: text equal to the last known text only calls `render('view')`. Otherwise history, form and selection
    start fresh. Returns false for a modified block.
11. `handler(c, event)` returns null or `{ name, lines }`; it looks in `before` and `after`.

`IDE.createDesigner` returns `{ open, reset, dispose, flush }`. `reset` and `dispose` discard without writing.
`wasbas.js` calls `flush()` in `act`, before `syncCurrent()` in `showBuffer`, in `confirmClose`, `confirmDiscard` and for
F5 and Ctrl+S in `onKeydown` (replacing the blur of `[data-prop]`). Never inside `syncCurrent`.

### Frames and layers

- Contents of a frame: controls of the same window whose rectangle lies fully inside; of two equal rectangles the
  earlier one is the container. Contents are fixed at the start of a gesture. A selected control inside a selected frame
  moves once.
- Front and back move a frame together with its contents as a block in their order. A control sent to the back stays
  after the frame that contains it. `Remove frame, keep contents` deletes the frame only.

### Tab order

Only kinds with `C.focusable`. Entering the mode shows the current numbers. The first click removes `TabIndex` from the
window's other elements (values of -1 stay) and starts above the highest number used in other windows. Clicks count up.
The whole session is one undo step. Never write an empty `TabIndex`.

### Fields

- `input` shows live through `gesture('field')`, `change`, blur and Enter commit, Esc cancels and keeps the selection. A
  lone `change` event without `input` also works.
- Reset deletes a property on controls and writes the default on components.
- Invalid numbers restore the last valid value. Numbers are rounded and clamped by the core.
- `[data-prop="Theme"]` stays as an element with a `.value` next to the gallery (visually hidden select).
- Buttons react to `click`. Positions of the inspector move a frame alone.

### Keys

Enter, Space, Tab and typed characters act only with focus on the surface. Delete, arrows, clipboard and undo also work
with focus on buttons and list rows of the designer, not in text fields; arrows also skip tabs, lists and segmented
buttons.

## Acceptance

### B core, bar, keys

- Opening and selecting leaves the file clean. Code and back unchanged keeps history, selection and zoom.
- 40 controls, ArrowRight held 2 s: one undo step, one write after release.
- Typing in a field, then Ctrl+S, F5, Export or closing the window uses the new text.
- Undo during a drag does nothing; undo of rename, delete, template and window removal gives byte-identical source.
- After undo, dragging the selected element moves the visible one.
- Two windows plus a component: a new element lands in the active window and the program runs.
- Element 129 or a second canvas by insert, paste, duplicate: hint, source unchanged.
- Copying a frame into another WasBas window keeps offsets and gives fresh names.
- Esc closes a menu without deselecting; arrows work after a menu command. Enter on a bar button only presses it.

### C surface

- First open at 1280 × 820 and 900 × 560 is centered; resizing refits until the user zooms or pans.
- 50 % and 200 %, window at 300, 200, VB6 and Glass: outline within 1 px, the grab point stays under the pointer.
- 40-control drag: no writes and no widget rebuilds before release. Snap distance is equal on screen at every zoom.
- Shift, Ctrl and Alt may change during the drag; Esc leaves no copy. Lost pointer restores.
- Group resize from the top left keeps everything inside and at least 8 px. Window shrink stops at the outermost element.
- Clicking a dimmed window activates it; title drag is correct at 50 %.
- In-place text keeps the first typed character. Pressing the action bar never changes the selection.
- Pinch and two-finger pan work; a second finger never corrupts a drag.

### D panels

- Every kind and component appears; localized and BASIC names are found. Click, Enter and drag insert exactly once.
- Drop at 50 % into the inactive window: right window and position. Insert into a full window stays inside.
- Type, then Tab: next field has the focus, one undo step. Type, then click a switch: both apply.
- Width empty, `abc`, `-5`, `12.5`, `99999`: valid result or restored.
- Lists with `|`, tables with commas reopen as shown. Untouched *Mixed* fields change nothing.
- Reset works for Shape `BackColor`, HttpClient `Method`, `TabIndex`. Handlers and `Target` follow a rename.
- Undo with focus in the inspector updates the values and keeps the focus.

### At the end

- Every shipped designer example opens without a write; change plus undo is byte-identical.
- 128 controls: smooth drag, no visible pause on commit.
- Open and close WasBas 20 times: no leftover listeners or errors.
- German at 830, 1020 and 1340 px; console folded only in Design.
- `main.bundle.js` rebuilt without unrelated changes.
