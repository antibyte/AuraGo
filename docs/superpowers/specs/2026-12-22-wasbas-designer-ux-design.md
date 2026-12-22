# WasBas form designer: new workspace

Status: approved by the user on 2026-12-22 from the mock-up (`C:/disposable/wasbas-designer/shots/mock`).

## Goal

The Design view of WasBas becomes a comfortable visual editor: the form sits in the middle, every action is one
gesture or one key away, and nobody needs to know BASIC property names to build a window. The file format, existing
projects and the VB6 habits (double-click opens the handler, F5 runs, arrow keys move) stay.

## What changes and what stays

| Stays | Changes |
| --- | --- |
| `wasbas-form-source.js`: format, checksum, API | `wasbas-designer.js`: rebuilt, split into parts |
| `runtime/gui.js`: kinds, widgets, skins | Toolbox, property table, theme strip, events dropdown |
| `IDE.createDesigner(host, options)` returning `{ open, reset, dispose }` | Options gain `menu` (the desktop context menu) |
| Undo history of 50 steps, refusal of modified blocks | Console fold state is separate for the Design view |

## Behavior

### Workspace

- Bar (44 px): toggle left panel, one tab per window, add window, undo, redo, grid, tab order, zoom out, zoom value
  (opens a menu: fit, 50, 100, 200 %), zoom in, fit, shortcut sheet, toggle right panel.
- Left panel (232 px): tabs *Elements* and *Structure*. Right panel (288 px): inspector.
- The console is folded in the Design view until the user opens it there. The other views keep their own state.
- App toolbar: Install, Export and Handbook show icons only below 1340 px, so the bar stays on one row in German.
- 830 to 1020 px: panels 200 and 260 px. Below 830 px both panels are overlays, closed at first, one at a time.

### Surface

- All windows of the program lie on one surface at their real positions. The active one is on top, the others are
  dimmed and become active on click. Dragging the title moves the window.
- Zoom 20 % to 400 % by transform. Wheel pans, Ctrl+wheel zooms at the pointer, Space+drag and middle drag pan, two
  fingers pan and zoom. The view fits the active window on open and on resize until the user zooms or pans.
- Selection, handles, guides, badges and the action bar live in a screen-space overlay and keep their size at any zoom.
- Click selects the topmost element. A frame is only hit where no other element is. Shift+click adds or removes.
  Dragging on empty space draws a selection box; frames are taken only when fully enclosed. Click on empty space
  selects the window.
- Moving: snaps to edges and centers of other elements, the window center, the 16 px margin and equal gaps; without a
  match to the 8 px grid. Guides and gap sizes are drawn. Shift locks the axis, Ctrl disables snapping, Alt drags a
  copy, Esc cancels. Elements stay inside the window.
- A frame takes the elements fully inside it along when moved, copied, duplicated or deleted. Position fields in the
  inspector move the frame alone. *Remove frame, keep contents* is in the menu.
- Resizing: eight handles, snapping as above, Shift keeps proportions. Several elements resize proportionally as a
  group. The window has handles right, bottom and corner and stops at its outermost element.
- A badge shows position while moving and size while resizing.
- Text is edited in place: F2, the text button or typing a character. Enter applies, Esc cancels, blur applies.
- The action bar appears next to the selection at the place that hides the fewest elements, and disappears during
  gestures. One element: code, text, duplicate, delete, more. Several: six alignments, two distributions, same width,
  same height, duplicate, delete, more.
- Right-click opens the desktop context menu with all actions that apply and their keys.
- Components without a visual part sit in a tray at the bottom of the surface.
- A line at the bottom left names the two or three most useful gestures for the current state. Errors appear there.
- An empty program shows four templates in the window: sign-in, calculator, settings, 3D example. The first element
  or any code hides them.

### Elements

- Tiles with a picture of the control, the localized name, search over localized and BASIC names, seven groups.
- Drag shows the real control under the pointer and snaps like a move. Click or Enter inserts at a free place: below
  the selected element if there is room, inside a selected frame, else the first gap from the top left.
- *Structure* lists the elements of the active window from front to back, and the components. Click selects, Shift and
  Ctrl select several, double-click opens the handler.

### Inspector

- Head: picture, editable name, kind. Tabs *Properties* and *Events* (with the number of handlers).
- Sections: design (window), content, position and size, font, colors, behavior, more properties.
- Switches for flags, segmented buttons for alignment and chart type, one entry per line for lists, a small table for
  `ListView` and `DataGrid`, comma-separated numbers for `Series`, a color popover with *From the design*, swatches,
  hex and the native picker. Dragging the letter in front of a number changes it.
- Every input shows its effect at once. The change becomes one undo step on blur, Enter or release. Esc restores.
- A changed value has a reset button. The tooltip of a label names the BASIC property.
- Several selected elements show their shared fields; different values read *Mixed*.
- Unknown properties in the source are listed under *More properties* and never dropped.
- Events: every event with its handler name; existing handlers come first with a two-line preview.

### Keys

Arrow keys move 8 px (Ctrl 1 px, Shift resizes), repeated presses are one undo step. Ctrl+A, C, X, V, D, Z, Y,
Shift+Ctrl+Z, Delete, Backspace, Esc (cancel, then deselect), Tab and Shift+Tab (next element, leaves the surface after
the last one), F2, Enter (handler), PageUp and PageDown (front, back), Ctrl+0 (fit or 100 %), Ctrl+plus and minus. They
work wherever the focus is inside the designer, except while a text field is edited. Delete never removes a window;
that is an explicit command on its tab and in the inspector.

## Structure

All parts are classic scripts in `ui/js/desktop/apps/wasbas/`, loaded before `wasbas-designer.js`, each under 1000
lines. Only `core` changes the model.

| File | Global | Task |
| --- | --- | --- |
| `wasbas-designer-catalog.js` | `IDE.designerCatalog` | pictures, icons, groups, field and event descriptions |
| `wasbas-designer-geometry.js` | `IDE.designerGeometry` | pure functions, tested in Node |
| `wasbas-designer-templates.js` | `IDE.designerTemplate(id, word, theme)` | complete models for empty programs |
| `wasbas-designer-canvas.js` | `IDE.createDesignerCanvas(core, stage)` | surface, gestures, overlay, in-place text |
| `wasbas-designer-palette.js` | `IDE.createDesignerPalette(core, node, canvas)` | elements and structure |
| `wasbas-designer-inspector.js` | `IDE.createDesignerInspector(core, node)` | properties and events |
| `wasbas-designer.js` | `IDE.createDesigner(host, options)` | core, bar, commands, keys, shortcut sheet |

### `core`

```text
host, t, esc, F, S, C, G
word(key, vars)            t('wasbas.form.' + key, vars)
name(kind) / eventName(e) / propName(k)   localized names
assets()                   project assets
menu(x, y, items)          desktop context menu; items { label, icon, shortcut, disabled, action } or { separator:true }
model, form, selection     live objects; selection [] means the window itself
snap, mode                 grid on or off; 'select' or 'order'
forms(), children(form), components(), isForm(c), isComponent(c)
contents(frame)            elements fully inside a frame
withContents(list)         list plus the contents of its frames, in model order, no duplicates
handler(c, event)          null or { name, lines } with the first two code lines
select(list, { form, focus })
edit(fn, { key, select })  one undo step; the same key within 800 ms joins the previous step
gesture()                  { update(fn), commit(), cancel() }; update shows live, commit writes one step
run(command, arg)          see below
note(text, kind)           hint line; kind 'error' stays for 5 s
hint(key)                  temporary hint during gestures, null restores
```

`core` calls every part with `render(what)`; `what` is `model`, `selection`, `live` (during a gesture) or `view`.

Commands: `undo redo clipCopy clipCut clipPaste duplicate remove dissolve selectAll front back alignLeft alignCenter
alignRight alignTop alignMiddle alignBottom spreadH spreadV sameWidth sameHeight code editText addWindow removeWindow
fitContent grid order insert template shortcuts`. `core.can(command)` tells whether it applies.

### Geometry (rectangles are `{ x, y, w, h }`)

```text
bbox(rects)  contains(outer, inner)  intersects(a, b)
hit(rects, x, y, isContainer)          index or -1, topmost first, containers last
pick(rects, box, isContainer)          indexes for the selection box
snapMove(box, others, area, o)         { x, y, guides, gaps }, o = { grid, reach, off, axis }
snapResize(box, edges, others, area, o) { x, y, w, h, guides }, o adds { ratio, min }
align(rects, how) spread(rects, axis) same(rects, side)   new rectangles
scale(rects, from, to)                 proportional group resize
freeSpot(rects, size, area, near)      { x, y } on the grid
placeBar({ sel, bar, view, win, others }) { left, top } with the least overlap, inside the view
fitView(win, view, o)  zoomAt(view, point, zoom)          { x, y, zoom }
```

### Hooks kept for tests and automation

`[data-tool]`, `[data-theme-choice]`, `[data-prop]` (BASIC names), `[data-fd]` for `sheet work tray windows undo redo
grid order addWindow removeWindow remove edit demo zoomIn zoomOut fit left right shortcuts`, `[data-event]`,
`[data-template]`, `.wb-fd-item[data-name]`, `.wb-fd-work .wbf-window[data-form]`.

## Errors and limits

- 128 elements per window and one canvas per program: insert, paste and duplicate refuse with a hint and change nothing.
- Invalid or duplicate names restore the old name with a hint.
- Paste and duplicate give fresh names. The clipboard is shared between WasBas windows of the desktop and stays in memory.
- A cancelled gesture restores the exact earlier model. Losing the pointer cancels.
- `open` with unchanged text keeps history, selection and view.

## Languages, help and tests

- New strings under `wasbas.form.*` in all 16 languages; keys that lose their use are removed.
- Handbook chapter `02-ide.md`, section *Designing a form*, describes the new workspace. `apps/AGENTS.md` follows.
- Node: geometry, catalog coverage (every kind, event and default property has an entry and a string), templates
  survive parse and generate. Templates and the 3D example pass `wasbas-dev check`.
- Browser: the two existing designer tests move to pointer gestures and cover drag, undo, save, reopen, run.
- Visual check in the mock-up scenes plus narrow windows, a 40-element form, VB6 and a light theme.

## Not included

Anchoring and responsive layouts, nested containers in the file format, copying code along with elements.
