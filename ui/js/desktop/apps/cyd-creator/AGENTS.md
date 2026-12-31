# CYD Creator

## Purpose

Design, code and build apps for Cheap Yellow Display boards with an isolated AuraGo agent.

## Ownership

- Files in `ui/js/desktop/apps/`: `cyd-creator*.js`. Styles in `ui/css/`: `desktop-app-cyd-creator*.css`.
- Related guides: `internal/cydcreator/AGENTS.md`, `assets/cyd-icons/AGENTS.md`.

## Local Contracts

- Builtin app `cyd-creator` (category dev, `Requires: cyd_creator`, opens maximized). It must stay a builtin
  loaded into the `/desktop` document, never an iframe app: flashing needs Web Serial there. Server contracts
  (HTTP API, SSE, step and message codes): `internal/server/AGENTS.md` (CYD Creator) and
  `internal/cydcreator/AGENTS.md`. The `inst` object and the 4a↔4b seam are also specified in the local plan
  overview `docs/superpowers/plans/2026-10-10-cyd-creator-overview.md` (git-ignored).
- Modules share `window.CYDCreatorParts` and load in the order of `DESKTOP_APP_ASSETS['cyd-creator']`
  (`ui/js/desktop/core/module-loader.js`): core, api, events; then the designer foundation and parts
  above the "plan 4b" marker comment: `geometry`, `model`, `render`, `ui` and `thumbs` (shared helpers:
  `P.ui` for controls and dialogs, `P.thumbs` for device thumbnails), `canvas`, `interact`, `palette`,
  `inspector-fields`, `icons`, `inspector`, `screens`, `designer`; then `code`, `simulator`, `dock`, `agent`, `home`;
  then the plan 5 group below the "plan 5" marker comment: `serial`, `firmware-md5`, `flasher`,
  `monitor`, `devices`, `transfer`; then `newproject`, `toolbar`, `panes` and `cyd-creator-app.js` last.
  Keep both marker comments. The shell finds
  `window.CYDCreatorApp = { render, dispose, instances }` through `appGlobalName`. Each shell module stays
  below 1100 lines and starts with a purpose comment, `'use strict'` and `window.CYDCreatorParts`
  (`checkCYDCreatorModule`; `knownOversizedContinuations` does not exempt them; `app.js` is near 900 lines).
- `cyd-creator-simulator.js` owns the Simulator mode, optional code view, selected build, native-pixel
  pointer mapping, serial tail and session socket. Keep a live run across mode changes. Newer builds
  must not replace its identity. Revoke the grant on stop, disposal and restart. Keep startup verdicts
  distinct from build outcomes in the dock, agent, USB and device actions. Test the narrow shell and
  screen input in `TestDesktopCYDCreatorShellBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`.
- When simulation is enabled and `toolchain.simulator_update_required` is true, the shared toolchain
  banner offers an explicit update through the existing pull action. Preserve read-only policy and build
  selection. Block new builds during a pull. Refresh Start and Test again on `toolchain:changed`
  without reopening the project.
- `cyd-creator-home.js` loads the versioned, transparent ImageGen logo from `ui/img/cyd-creator-home.webp`.
  Center it below recent projects within the scroll flow. Keep the alt text empty because the heading names the app.
  The start screen has action cards (`.cydc-action-card`, `--agent` variant; Import ZIP `data-cc-import`), a
  "Recent projects" list of cards (`li.cydc-project-row.cydc-home-card`; the whole card is the open button
  `.cydc-project-open`; rename and delete are icon buttons in `.cydc-card-tools`) and thumbnails loaded lazily
  (`IntersectionObserver`, `THUMB_PARALLEL = 2`, `THUMB_CACHE = 200`). A live filter (`.cydc-home-filter`) shows
  only for 5+ projects so 1–4-project height stays fixed. Rename is a dialog ("Rename project") that calls
  `inst.api.renameProject`. The logo `ui/img/cyd-creator-home.webp` sits below the list with empty alt text.
- `cyd-creator-newproject.js` (`P.newProject.open(inst, {mode: 'agent' | 'designer', owner, refresh, disposed})`,
  `P.newProject.themeName`) is the new-app dialog: board radios with status tags, theme cards, orientation as four
  segments over a hidden `select[data-cc-field="orientation"]`, device language, and a live `aside.cydc-np-preview`
  of the board. Enter in the name field creates. It enforces the NV3041A portrait exclusion and clears errors on input.
- `cyd-creator-dock.js` (`PREFS_KEY` `aurago.cydcreator.dock.v1`) hosts three tabs, `log` (Build log), `monitor`
  and `problems` (`TAB_ORDER`, `TAB_ICONS`). It shows build history (`duration_ms` in `usageLine`), status, Copy log
  (`data-cc-log-action="copy"`, 1.5 s `"Copied"`), cancel, download and a collapse toggle (`.cydc-dock-toggle`;
  double-click on the handle or bar also toggles). The height is `--cc-dock-h`, set by `setHeight` (default 220 px,
  minimum 120 px); `.cydc-app .cydc-dock` uses it. Without saved prefs the dock starts collapsed in a window
  narrower than 820 px or shorter than 560 px (`FOLD_WIDTH`, `FOLD_HEIGHT`), and in Design mode; its first Design-mode
  height is at most 30 % (`DESIGN_SHARE`). The log keeps 5000 lines (`LOG_MAX_LINES`). Opening it
  emits `dock:open`, on which the pane bar folds its sheet in a compact window.
- `cyd-creator-toolbar.js` builds the toolbar (`P.toolbar.build/wire/render/renderSave/mailSlot/stateCard/loading/
  toolchain`): home (`.cydc-toolbar-home`), project title and board chip, Design/Code mode segments (`.cydc-seg`,
  `aria-pressed`), read-only, reconnecting and save chips (`.cydc-save`, role status), then Versions, Export, Devices
  (the OTA dialog), Flash (normal), Build (primary) and a "More actions" button (`data-cc-action="more"`,
  `.cydc-toolbar-morebtn`). `COMPACT_WIDTH` is 620 px; the secondary toolbar buttons turn icon-only below 1180 px.
- `cyd-creator-panes.js` (`P.panes.create(inst, view)` returns `{el, show, sync}`) sets `data-cc-pane` on the
  workbench. Design panes are screens, widgets, properties and agent; Code panes are files and agent. In the compact
  layout (620 px and below) the pane bar (`.cydc-panebar`, `.cydc-pane-tab`) switches between them; `.cydc-pane-label`
  hides at 419 px.
- `cyd-creator-app.js` builds one `inst` per window and composes the toolbar, panes, dock, code, agent, home and,
  when `P.designer` exists, the designer. `renderToolbar` builds its Flash, Devices (OTA) and Export buttons from
  the `can` object and shows each only when its module loaded. `inst.flushAll()` → Promise<boolean> saves layout and code. `inst.api` is
  `Object.create(P.api)` whose `startJob` flushes first and throws the save error when that fails (override
  single methods, never replace `P.api`). `inst.uploadAsset(file)` (not `inst.api.uploadAsset`) flushes the
  layout first and then re-reads it. `inst.confirm` and every `P.dialog.open` pass `owner` (a `P.util.bag`),
  so dialogs close with their window or project; `inst.notify` stays safe after dispose. Dock, code, agent and
  designer exist per project and are disposed in `teardownProject`; app.js checks `inst.projectSeq` before
  async work touches the window.
- Designer seam (plan 4b): `inst.layoutStore` exists only when `P.model.createStore(project, {limit: 300,
  coalesceMs: 1200})` exists; only store changes with origin local, undo or redo autosave, and none while
  read-only. The designer is created only when `P.designer.create` and the store both exist and gets
  `mountScreens`, `mountPalette`, `mountCanvas` and `mountInspector`. Reveals go only through the bus event
  `designer:reveal`. For the designer the bus also carries `lock:changed(locked, jobId)`, `mode:changed`
  and `layout:issues`; it may call `inst.assetUrl(id)` and `inst.code.ensureHook({name, event})`.
- `P.api` wraps every endpoint and throws `ApiError {status, code, message, details}` (status 0: the
  request never reached AuraGo); `P.errors.message(t, err)` shows `cyd_creator.error.<CODE>` (`CYD_BUSY`
  with `details.reason` `publication_review` has its own sentence; `CYD_FILE_LIMIT` and `CYD_BUSY` `export` use
  the plan 5 transfer strings, "CYD Creator flash, monitor and devices").
- Event stream (`cyd-creator-events.js`): resumes with `?after=<last seq>`, coalesces the backlog until
  `stream_ready` and reconnects with 1–30 s backoff (±20 % jitter); parts listen to `sse:<type>` or the
  semantic bus events of the `inst` contract. An event without an id line (the browser keeps the previous
  `lastEventId`) counts as seq 0. `stream_ready` carries `{after}`; with `reload: true` the cursor moves to
  `after` and the window reloads through the internal `reloadProject(inst, {keepEdits: true})`: unsaved layout
  edits stay and meet the new version through the conflict choice (`inst.reloadProject()` always reloads the
  layout). A stream cut off during the catch-up resumes from the catch-up's
  start (`resumeFrom`, not `after`). Each failure in a row emits `events:failed(n)`; after 3 the app probes
  `GET /projects/{id}`: 404 returns to the start screen, 401, `unauthorized`, `desktop_scope_required` and
  `CYD_DISABLED` stop the stream with a banner and Retry (`data-cc-stream-stopped`,
  `data-cc-action="reconnect"`), anything else keeps reconnecting. The first `stream_ready` after a failure
  re-reads the summary. Apply its `locked_by_job` through `setLock` so the banner, editor, save queue and
  `lock:changed` observers also recover missed lock transitions.
- Publication review: a project with `publish_review` shows the danger banner (`data-cc-publish-review`,
  `cyd_creator.error.publication_review`) and Build stays disabled; a layout or code save refused for
  `publication_review` re-reads the summary, so the banner appears.
- `P.autosave` serialises saves (1 s debounce, If-Match version for the layout, sha for files). A 409
  asks Keep editing / Load saved version / Overwrite and never overwrites silently; while that choice is
  open, `flush()` returns it instead of sending the stale version again. 423 waits for the unlock;
  network/408/429/5xx and `CYD_BUSY` without a reason or with `file_open` retry after 5 s doubling to 60 s,
  `CYD_BUSY` `publication_review` fails at once. `flushAll` checks both editors again after concurrent saves
  until both are clean in the same project view. Home and window close ask before discarding failed saves.
  Switching files keeps one discard question open; the newest pick wins.
  The layout autosave also saves layouts with validation issues (the designer
  applies edits without a gate; the server answers with `issues`, the shell emits `layout:issues`); only a
  422 for an unparseable layout counts as failed. The project lock (`lock_changed`) makes layout and code
  read-only.
- Read-only: `inst.readonly` is the desktop policy (`ctx.readonly`, then `aurago:desktop-policy` events on
  `document`) or `caps.readonly`; a change re-renders toolbar, code editor, agent panel and start screen and
  emits `readonly:changed(bool)`. Read-only viewers can still cancel a job or a build (the server allows the
  cancel routes in read-only mode), so never gate a Cancel button on `inst.readonly`.
- The agent panel never moves the focus or switches the right panel by itself; a running job only shows
  the dot on its tab. Without plan 4b (`P.designer` absent) Design mode shows a placeholder. Job steps and
  system chat lines render `cyd_creator.step.<code>` / `cyd_creator.msg.<code>` with their `vars` (server
  table `internal/cydcreator/texts.go`; an `error_code` var shows that error's sentence), else the server's
  English `text`.
- Code uses full `cyd_creator.*` key literals (the i18n lint tests read them); strings live in
  `ui/lang/cyd_creator/<16>.json`. Plan 4b owns the families `theme.*`, `board.status_*`, `widget.*`,
  `group.*`, `prop.*`, `event.*`, `action.*`, `transition.*`, `issue.*` and `designer.*`; shell code reads
  them with `t.or(key, fallback)` / `t.has` (the dock falls back to the English Issue message). `t(key,
  vars)` fills `{{name}}` and `{name}`. Shell CSS classes stay distinct from the designer's global ones
  (`.cydc-tag`, `.cydc-pill`, `.cydc-form-*` here; `.cydc-chip`, `.cydc-field*` belong to 4b). No
  alert/confirm/prompt: `P.dialog` (core) and `inst.confirm` render inside the window, and one shared key
  listener lets only the newest dialog in the focused window handle Escape and Tab.
- Config section `ui/cfg/cyd_creator.js` (strings in `ui/lang/config/cyd_creator/`): `cyd_creator.model` is a
  provider ID from the shared provider dropdown ("" = main LLM); its sidebar icon is slot 123 of the 11×12
  sprite (`ui/AGENTS.md`).
- Styling: five stylesheets, loaded in this order by `appStyles(...)` in the module loader:
  `desktop-app-cyd-creator.css` (the `.cydc-app { --cc-* }` token block, base, scrollbars, icon art, controls,
  primitives, banners, dialogs), `-shell.css`, `-code.css`, `-designer.css` (between the "CYD Creator designer (plan
  4b) — begin/end" markers) and `-device.css` (plan 5 markers). Every selector starts at `.cydc-app`;
  the drag ghost `.cydc-drag-ghost` is the only body-level selector. Colours come only from `--cc-*` tokens, which
  alias the desktop material tokens (`--vd-mat-*`) through `--cc-mat-*`; the designer's token block
  `.cydc-app, .cydc-drag-ghost {…}` is the only place with literal colours.
- `.cydc-app` uses `overflow: clip`, not `hidden`: a hidden frame still scrolls when a control inside takes focus.
- Layout: `.cydc-app` is `container: cydc-app / inline-size`; shell breakpoints are max-width rules at 1179, 960,
  820, 700, 620, 560, 440 and 419 px. Named containers: `cydc-bar`, `cydc-stage`, `cydc-status`, `cydc-screens`,
  `cydcagent` (`container-type: size`), `cydcflash` and `cydcmon`. Height containers `cydc-left-top` (max-height
  380 px) and `cydc-left-bottom` (300 px) size the left column. Check marks and switch knobs are `::before` boxes
  on the input with `pointer-events: none`, so the input is the hit target.
- Text: sizes and decimals go through `P.format.number(v, digits, min)` and `P.format.bytes`, never `toFixed`
  (the exceptions are the fallback inside `P.format.number` and CSS custom properties in `cyd-creator-thumbs.js`).
  Long widget names and "Screen settings" carry soft hyphens (U+00AD) in the non-English locale files; `en.json`
  has none. `d.softLabel(type)` keeps them for the palette tile name (`cyd-creator-palette.js`); `d.label(type)`
  strips them for plain text and `aria-label`. Palette tiles are at least 100 px wide (`minmax(100px, 1fr)`).
  `TestDesktopCYDCreatorDesignerBrowser` checks that German names break only at spaces and soft hyphens.

### CYD Creator designer

- `cyd-creator-icons.js` loads before the inspector and provides the image/button
  library through `inst.iconCatalog` and `inst.importIcon`, with the same flush,
  project-switch and autosave protection as image upload. Double-clicking `.cydc-icon-choice`
  inserts immediately (when editable), and opening scrolls the active choice into view. Snapshot a selection
  before awaiting import. Commit assignment as one undoable transaction and
  retain imported assets during concurrent local edits. Lazy previews use
  RGB565 PNGs or alpha masks; animate only the selection, respect reduced
  motion, and dispose observers with the dialog. Names/filters/errors belong
  to all 16 CYD locales. Browser test: `TestDesktopCYDCreatorIconsBrowser`.
  Shared motif/artwork/export rules live in `assets/cyd-icons/AGENTS.md`; category translations follow the catalog's category IDs.
  For frame animations, pass `caps.icon_offsets` to both picker and canvas. Match firmware rounding
  in source pixels before scaling the translation to the rendered square. Leave posters and uploads in place.
  The Frame sequences filter selects `motion === 'frames'` across categories and leaves the still/animated choice intact.
- Inspector asset rows (`cyd-creator-inspector-fields.js`, `cyd-creator-inspector.js`) place the Icon library chip inside `.cydc-asset-row` next to Upload image with the format hint below. Multi-selection shows the combined bounding box in `.cydc-insp-sub`, quick-action chips (`.cydc-multi-actions` inside `<fieldset>`), and clickable `.cydc-multi-item` rows to narrow selection to one widget.
- Canvas toolbar & viewport (`cyd-creator-canvas.js`, `cyd-creator-interact.js`) include Undo/Redo (`canUndo`/`canRedo`), Duplicate, Lock/Hide `aria-pressed` sync, a live `.cydc-hud` coordinate/dimension readout during drag and resize, `Ctrl/Cmd+wheel` zoom, and widget double-click to select, open Properties, and focus the first editable field (`prop:text`, `prop:title`, `name`).
  Fit (`fit(auto)`) measures the viewport's border box (`offsetWidth`/`offsetHeight`, a zero width returns) and
  picks the largest `ZOOM_STEPS` value that fits; its ResizeObserver observes the viewport with
  `{ box: 'border-box' }`. The stage keeps `PAD` (24 px) and the device frame keeps `BEZEL` (14 px), which `fitZoom`
  subtracts together with the label height. In `.cydc-canvas-stage` a `@container cydc-stage` rule may lower
  `padding-block` (12 px and 8 px at narrow and short stages) but never raise it.
- Image widgets fit their source proportionally into the current widget rectangle, including live resize previews, masks and all animation frames. Icon insertion/replacement preserves that rectangle, including edits made during import. The picker size selects source resolution and memory use; it is independent of image widget geometry. Button icons retain their selected source size.
- The designer modules load right after `cyd-creator-events.js` in the order given in the module list above
  (`cydDesignerScripts`, `TestCYDCreatorDesignerModulesLoadInOrder`); `-geometry`, `-model` and `-render` are
  pure and run in Node, `-ui` and `-thumbs` are shared helpers, `-designer` loads last. Each stays below 1100 lines
  (`TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget`). `P.designer.create(inst)` returns
  `{mountCanvas, mountPalette, mountScreens, mountInspector, reveal, dispose, state}` (`state`: the internal
  designer object, read-only, for tests and diagnostics). Snap and grid persist in `localStorage`
  `aurago.cyd-creator.designer.view`; the clipboard is shared by all designer windows of the document and stores
  the source project id. Pasting into a different project (`sanitizeForeign`) drops catalog asset props whose id
  is not in that project, and with them `icon_frames`, `icon_animate` and `icon_origin`; drops `icon_frames` that
  are present but not exactly six known ids, and `icon_animate` with them; and removes `goto_screen` bindings
  `findScreen` cannot resolve. A paste that removed something announces `designer.paste_adjusted`. The same
  project, or a missing id, keeps the copied tree.
- Every edit is one `inst.layoutStore.change` through `d.commands.run`/`transact` with ops from `P.model.apply`;
  the store keeps frozen snapshots, at most 16 MiB of history and the origins `local`/`undo`/`redo`/`remote`. The
  ops are the structural part of Go `ApplyOps` (`internal/cydcreator/patch.go`: fresh ids, catalog default sizes,
  `goto_screen` names stored as ids, `tab` only under a tabview, `set_settings` takes settings keys only) plus the
  designer-only `set_project`, `reorder_widget`, `reorder_screen` and a last-screen guard. No validation gate (the
  server reports issues after the save); only a structurally impossible op throws (`ModelError`
  `CYD_INVALID_LAYOUT`, shown as `designer.op_failed`). New widgets come from `P.model.newWidget`/`cloneSubtree`:
  the server decodes layouts strictly (no unknown fields, integers only).
- Shell bus: an identical `layout:issues` list is ignored (a re-render would reset a name being typed and make
  gesture previews flicker); `lock:changed(locked, jobId)` and `readonly:changed(bool)` end a running gesture and
  re-render the parts (read-only = `inst.readonly || inst.isLocked()`, read at each use); `mode:changed` to `code`
  ends a gesture (the hidden canvas keeps its zoom and runs no keys); `designer:reveal` → `reveal({screen,
  widget})` opens the tab pages on the path, scrolls and flashes. Parts talk over the designer bus `d.bus`
  (`selection`, `screen`, `project`, `view`, `issues`, `lock`). A store change emits `project` `{before, label,
  origin, screenChanged}`; when it took the active screen away (deleted, Wi-Fi off), `screen` fires first and
  `screenChanged: true` lets a part that renders on both render once. Non-local changes end a gesture, remote
  ones flash the changed widgets.
- Uploads go only through `inst.uploadAsset(file)` (the static test forbids `P.api.`, `inst.api.`, `layoutSaver`,
  `innerHTML` and `insertAdjacentHTML` in every designer module). It saves pending edits, the server adds the asset
  to the layout and the window replaces the store remotely (`resetHistory: false`) before it answers; the
  inspector then sets the prop (an image also takes the asset's size) and pushes the asset only when it is missing
  (an edit during the upload kept the window's copy; the If-Match conflict choice follows). The browser refuses
  what the server would: only PNG/JPEG (magic bytes) or SVG (rasterised to PNG at the widget's size), at most 2 MiB.
- Gestures preview in the DOM and commit one change on release; `pointercancel`, lost capture, window blur, a
  screen switch, the lock and non-local changes cancel them. Coordinates are device pixels: the screen scales with
  `transform: scale(zoom)` (integer 1–4, images pixelated), the overlay does not, and children are relative to
  `P.model.contentBox` (as `validate.go` bounds them: the whole panel, a tabview minus its tab bar). Committed
  move, nudge, resize position and place (`align`/`distribute`) run through `P.geometry.clampInto` into that
  box: the size stays, a widget larger than the frame sticks to its top-left, and a group stays rigid through
  `clampDelta`. Snap runs first; an axis the clamp moves drops that axis's guide. The marquee and Ctrl+A use
  `P.model.visibleIds` (tree order, hidden widgets and their children out, only the active tab page) and
  absolute rects. Multi-select z-order follows each parent list, not click order: front is the unselected
  widgets then the selected ones, back is the reverse, and forward or backward is one shared step.
  `reorderIndexes` emits `reorder_widget` ops that stay valid under splice-out-then-insert; an unchanged order
  emits nothing. Locked widgets stay in the z-selection. Read-only:
  palette entries, inspector fieldsets and screen tools are disabled, no resize handles, commands return early;
  screens still open and layers still select.
- Keys: `interact.handleKey(e)` runs a designer shortcut and returns true when it used the key (Delete/Backspace,
  arrows nudge 1/8 px, Ctrl+Z/Y/Shift+Z/C/X/V/D/A, `+` `-` `0` zoom, Escape); `interact.gestureKey(e)` takes the
  keys while a gesture runs (Escape cancels, other designer keys are swallowed). The canvas listens itself;
  palette, screens panel and layer list forward their keys and on true call `preventDefault()` and
  `stopPropagation()`. Enter, Delete, Backspace and F2 outside form fields never leave the canvas (toolbar
  included), the palette or the screens panel, and the inspector stops Enter, Delete and F2 without
  Ctrl/Cmd/Alt; a button's native Enter click still runs (no `preventDefault()`). They keep the desktop from
  opening, deleting or renaming its selected icons; the desktop itself ignores keys from app windows since main's
  3ff6eed26, so after that lands this is belt-and-braces. Ctrl/Cmd+S, Alt combinations and Tab bubble on. The
  canvas is one tab stop with a live announcer and a shortcut hint; the layer list reaches every widget with a
  roving tab stop (ArrowUp/Down, Home/End win over nudging); Enter/Space on a palette entry adds the widget in the
  middle; F2 renames and Alt+ArrowUp/Down moves the focused screen. The browser smoke presses Enter, F2 and Delete
  (on the toolbar also Backspace) in the canvas, its toolbar, palette, layers, screens and inspector and checks
  that none reaches the document.
- Names match `^[a-z][a-z0-9_]{0,31}$`, are unique and not reserved (`P.model.RESERVED_NAMES`, prefixes and the
  `_series` suffix mirror `validate.go`); proposals (`btn_1` …) skip reserved names. The inspector keeps an
  invalid name visible with its message and stores only valid names.
- Layout values are untrusted (agent-written or imported), so `P.render` validates its input itself: colours reach
  CSS only through `hexOr` (`#RRGGBB`, `validate.go` `colorPattern`), numbers clamp to the catalog and
  `validate.go` ranges, widget sides to 1–2048 (`maxWidgetSide`), strings and lists to their limits, enums to
  their options; texts are text nodes. In the canvas, widget visuals come only from `P.render.widget(spec, w,
  theme, assetUrl, {activeTab, screenTitle, settings})`, the screen colour only through `P.render.colors`, and
  widget boxes reach CSS as finite integers clamped like the renderer clamps them. Device colours come only from
  `inst.caps.themes` and style overrides (no hex literal in render, canvas or interact). The Node test reads
  `limits.go`, `validate.go`, `ids.go` and `assets.go` and pins the mirrored values: `P.model` `LIMITS`,
  `NAME_RE`, `RESERVED_NAMES`/`_PREFIXES`/`_SUFFIXES`, `TRANSITIONS`, `ACTIONS`, `ORIENTATIONS`, `WIFI_MODES`;
  render's `HEX`, `ELEMENT_ID`, `MAX_SIDE`, `MAX_TEXT`; canvas `MAX_COORD`; `P.geometry.MAX_SIDE`;
  `P.designerInspector.LIMITS`; `P.designerFields.HEX` and `MAX_UPLOAD_BYTES`. Hand mirrors without a source
  check: render's inline style clamps (the values of the pinned `LIMITS.style`), `P.model.STYLE_KEYS` and the op
  semantics of `patch.go` (behaviour tests only).
- CSS: the designer rules live in `desktop-app-cyd-creator-designer.css` between `/* ==== CYD Creator designer
  (plan 4b) — begin` and `— end`; keep both markers. `TestCYDCreatorDesignerStaticContracts/css` checks: every
  selector starts at `.cydc-app` or the body-level `.cydc-drag-ghost`; literal colours (hex, `rgb()`/`hsl()`, named)
  stand only in the token block `.cydc-app, .cydc-drag-ghost {…}` (marks over the device preview that read on every
  device theme); every `var()` in the section is a `--cc-*` token the stylesheet defines, and the file has no
  `--ccd-*`; `.cydc-canvas-stage` padding = `PAD` (24), `.cydc-device-frame` padding = `BEZEL` (14) and
  `.cydc-device-label` margin-top + min-height = `LABEL_H` (the `cyd-creator-canvas.js` constants `fitZoom`
  subtracts); non-active screen rows stay on one line and their tools change only `visibility` on hover or focus;
  the dock's height is the `--cc-dock-h` token that `cyd-creator-dock.js` sets (the shell's `.cydc-dock` reads it;
  base default 220 px), and the first unsaved Design-mode height stays within 30 %; the `@container cydc-app
  (max-width: 820px)` rule shows `.cydc-left` again in Design mode. Conventions without a test: status text
  through the `*-ink` tokens, solid fills `--cc-accent-deep`/`--cc-on-accent`; at 820 px and below the designer's
  left column sits beside the canvas (`minmax(150px, 190px)`), and at 620 px and below the shell shows the pane bar
  (`.cydc-panebar`) instead; `@media
  (forced-colors: active)` keeps the device preview's own colours and marks selection, handles, pressed tools and
  chips and the shell's Design/Code switch with `Highlight`.
- Preview fonts `CYD Montserrat` 500 and `CYD JetBrains Mono` 400 (latin and latin-ext `woff2`, fontsource 5.3.0)
  live in `ui/fonts/` with their OFL texts (`Montserrat-LICENSE.txt`, `JetBrainsMono-LICENSE.txt`), are listed in
  `THIRD_PARTY_LIBRARIES.md` §6 and are declared in the designer section (loaded only with the app); Inter comes
  from `fonts/fonts.css`. `TestCYDCreatorDesignerFontsVendored` checks files, licences and inventory rows.
- Strings: `cyd_creator.designer.*`, the families `widget.`, `group.`, `prop.`, `event.`, `action.`,
  `transition.`, `theme.`, `board.status_`, `issue.` and `designer.align_`, `designer.z_`, `designer.font_`,
  `designer.wifi_`, `designer.opt_<prop>_<option>`; orientation labels reuse plan 4a's `cyd_creator.orientation.*`.
  `TestCYDCreatorDesignerKeysExistInAllLocales` takes the literal keys and `'prefix' +` families from the designer
  modules and the family members from the Go catalog, checks all 16 locales (English placeholders, German without
  the formal address) and runs in reverse: a family no designer module builds fails, and so does any key under the
  designer-owned prefixes (`designer.`, `widget.`, `group.`, `prop.`, `event.`, `action.`, `transition.`,
  `theme.`, `board.status_`, `issue.`) that no designer module uses, so plan 5 modules add no keys there. Every
  literal `t.or(key, 'fallback')` must equal `en.json`: change both together.

### CYD Creator flash, monitor and devices

- Plan 5's five modules `cyd-creator-serial`, `-flasher`, `-monitor`, `-devices`, `-transfer` load in this order
  below the "plan 5" marker comment, between `cyd-creator-home.js` and `cyd-creator-app.js`
  (`cydCreatorFlashModules`, also in `cydCreatorShellModules`). `app` attaches the monitor right after the dock
  (`inst.monitor = P.monitor.attach(inst)`, disposed with `inst.projectBag`), before the agent panel exists: the
  monitor looks `inst.agent` up when "Attach log" is used. Toolbar Flash, Devices (the OTA button, labelled "Devices")
  and Export and the start screen's Import ZIP card show only when their module loaded.
- Web Serial (`P.serial`): `P.serial.manager` is the page's single owner of the port (a port opens once per
  page). Owners are `flasher` (exclusive) and `monitor` (revocable: a flash makes the monitor close the port
  first, and the monitor reopens it afterwards). A lease closes the port also when it is released while
  opening; `release()` and `acquire()` wait until it is closed. It covers CYD Creator only: a port Quick Connect holds is
  `CYD_FLASH_PORT_BUSY`. `support()` returns `{ok, reason}` with reason `readonly` (read-only desktop), `disabled`
  (`virtual_desktop.serial_browser_enabled` off, admin-only, or not known yet), `insecure`, `unsupported` (no
  `navigator.serial`), `framed` (not the top-level `/desktop` document) or `policy` (Permissions-Policy). The
  desktop policy (decision D2, like Quick Connect) comes from `aurago:desktop-policy` events on `document`
  (`serial_browser_enabled`, `readonly`) and, while unknown, one `GET /api/desktop/bootstrap` (events win;
  `manager.ensure()` waits for it); a change re-renders an idle flash dialog and ends a monitor session it no
  longer allows. `manager.request()` (`requestPort`) must be the first await of a click (user activation). The
  reset pulses RTS for 100 ms with DTR (IO0/BOOT) released: BOOT held 5 s during the splash erases the Wi-Fi
  credentials.
- Flasher (`P.flasher.open(inst)`): esptool-js 0.8.0 is imported lazily from
  `/js/vendor/esptool-js/esptool-js.min.mjs` (`P.flasher.setLoader` injects a fake). It offers succeeded builds
  with merged.bin for the exact board shared by layout, summary and capabilities (default: the newest).
  Keep the dock's build numbers and show the selected firmware's link status. Recheck the board before
  minting and before the first write. Check each image against the build record's SHA-256
  and `X-CYD-SHA256` before anything is written. The build decides the AuraGo link: its image contains the
  heartbeat path literal `/api/cyd-creator/device/heartbeat` (only link firmware has it). When it does and the user
  may mint (not read-only, OTA on), the flasher mints a device after the download (`P.api.mintDevice`) and writes
  the blob at its `config_offset`, which must equal the board's `caps.boards[].config_offset`. For HTTP, ask
  after detecting the link in the downloaded build, before minting or writing. Send the exact displayed
  `confirmed_http_url` for that attempt only. Cancellation leaves the board and device record unchanged.
  Install modes
  (decision D1): Automatic (default) keeps the settings only when this browser's board record (`localStorage`
  `aurago.cydcreator.boards.v1`, per project and MAC: chip, board profile, minted device; server device rows have
  no MAC) matches the connected board's MAC, chip and board profile and the partition table on the board (MD5 of
  0x8000, 3 KiB, read back) equals merged.bin's. Otherwise Automatic performs a full install. Explicit Keep
  checks the same table even without a record. Mismatch or read failure stops before any write, record
  change or baud retry (`PARTITION_MISMATCH`). Keep settings writes firmware.bin at
  0x10000 and erases otadata (8 KiB 0xFF at 0xE000, so app0 boots even after an OTA into app1); Full install
  writes merged.bin at 0x0 (wipes touch calibration and Wi-Fi) and drops the board's records before writing.
  Every flash rewrites the cydcc config partition (the blob, else 4 KiB 0xFF at `config_offset`), so no earlier
  token survives. Rates 921600 → 460800 → 115200; a wrong chip, a lost board, a busy port or missing Web Serial
  end at once; esptool verifies every image by MD5 (`md5Hex`). With the monitor toggle on, esptool ends in the stub
  (`no_reset_stub`) and the monitor connects and resets the board through RTS (`handOff`; when it cannot, the
  flasher resets once). After a success `aurago.cydcreator.flashed.v1` remembers the build per project (backtrace
  decoding), the board record is written and the board's previous device of this project is revoked (its token is
  no longer on the board). A failed flash revokes the device it minted unless the blob was already transferred
  (`blobWritten`). Escape and the backdrop cannot close the dialog while a flash runs; a window closed after the
  first write lets the flash finish and hard-reset. `device_url` and `tls_pin` refusals show
  `flash.error_device_url` and `flash.error_tls_pin` (decision D4: set `cyd_creator.ota.public_url`). Without Web
  Serial the dialog says why (`flash.unsupported_<reason>`) and offers only "Download image" (merged.bin at 0x0).
- Monitor (`P.monitor`): dock tab `monitor` (order 1, `cyd_creator.dock.monitor`), states disconnected, connected,
  flashing and lost; 5000-line ring buffer, timestamps, filter, pause, clear, Copy (`data-cc-monitor-action="copy"`, copies
  visible filtered lines with timestamps when enabled, else sets `monitor.attach_empty` notice), reset, baud rates
  9600–921600 (default 115200; baud and timestamps remembered in `aurago.cydcreator.monitor.v1`). One connect
  runs at a time (both Connect buttons show busy); disconnect, revoke and dispose supersede it. `Backtrace:` lines get
  "Decode" (`POST builds/{id}/decode-backtrace` with the build last flashed from this browser, else the newest
  green one); "Attach log" hands at most 16 KiB of the selected or visible lines to `inst.agent.attachLog`.
- OTA dialog (`P.devices.open`): devices with state (pending, online, offline), board, build, last seen, target,
  IP, RSSI and the translated last error (`rolled_back[: …]` with `devices.rollback_hint`: re-picking the failed
  build is reset until the board restarts; `failed[: …]`); rename, "Update to" a succeeded build with
  `firmware.bin` and `aurago_link: true` for exactly the device's board, remove (asks first, revokes).
  If the current target is missing, require an explicit choice. Live `device:changed`, a refresh every 30 s while open and
  `readonly:changed` re-render it; read-only users see no actions; banners show OTA off, the device URL
  (`caps.ota.public_url`) and a plain `http://` warning. The device wrappers live on `P.api` (`listDevices`,
  `mintDevice`, `updateDevice`, `revokeDevice`); both dialogs pass `owner: inst.projectBag || inst.bag`.
- Transfer (`P.transfer`): Export flushes (`inst.flushAll()`), fetches `GET projects/{id}/export` and saves it
  under the `Content-Disposition` name; Import ZIP picks a file (`P.transfer.pickFile`, replaceable in tests),
  posts it to `/import` (`P.api.importZip`) and the start screen opens the new project. `CYD_IMPORT_INVALID` shows
  `transfer.import_<reason>` (`transfer.limit_asset_bytes` / `limit_app_files` for the size limits); other errors
  go to `P.errors.message`, which maps `CYD_FILE_LIMIT` by `details.limit` to `transfer.limit_<asset_bytes|
  export_bytes|app_files>` (`file_bytes`, `files` and `total_bytes` share `app_files`; `{{size}}` = `details.max`)
  and `CYD_BUSY` `export` to `transfer.busy_export`.
- Strings: `cyd_creator.flash.*`, `monitor.*`, `devices.*`, `transfer.*` and `dock.monitor` in all 16
  `ui/lang/cyd_creator` files; `TestCYDCreatorFlashKeysExistInAllLocales` lists the members of every dynamic family
  (`flash.unsupported_`, `flash.phase_`, `monitor.status_`, `devices.state_`, `transfer.limit_`, `transfer.busy_`,
  `transfer.import_`); errors reuse 4a's `error.<CODE>`.
- CSS: the plan 5 rules live in `desktop-app-cyd-creator-device.css` between `/* ==== CYD Creator flash, monitor and
  devices (plan 5) — begin` and `… — end` (both with U+2014); `TestCYDCreatorFlashStylesheetSection` allows no literal
  colour or colour function, only `--cc-*` tokens the stylesheet defines and only selectors scoped to `.cydc-app`.

## Work Guidance

## Verification

- Verify: `npm run test:cyd-creator-shell`, `go test ./ui -run '(?i)CYDCreator'` and, with
  `AURAGO_RUN_BROWSER_SMOKE=1`, `TestDesktopCYDCreatorShellBrowser` (screenshots in `reports/cyd-creator/`,
  backend `ui/testdata/cyd-creator-fixture.js`, whose EventSource keeps `lastEventId` like a browser) and
  `TestConfigCYDCreatorSectionBrowser` (the real config page, no screenshots).
- Verify: `npm run test:cyd-creator-designer` (pure modules, then the DOM parts with the real designer on a fake
  DOM), `go test ./ui -run '(?i)CYDCreatorDesigner'` (`TestCYDCreatorDesignerStaticContracts`, load order, keys,
  fonts, capabilities fixture) and, with `AURAGO_RUN_BROWSER_SMOKE=1`, `TestDesktopCYDCreatorDesignerBrowser` (real
  core and designer on `ui/testdata/cyd-creator-designer-fixture.js`, both `prefers-reduced-motion` modes,
  screenshots in `designer/<motion>/` under `AURAGO_BROWSER_ARTIFACT_DIR` or `reports/cyd-creator/`) and
  `TestDesktopCYDCreatorShellBrowser` (the real shell: a palette add autosaves with If-Match). After a catalog,
  theme, font, symbol, library, language or classic-CYD board change regenerate
  `ui/testdata/cyd_creator_designer_caps.json` with
  `go test ./ui -run TestCYDCreatorDesignerCapsFixtureMatchesCatalog -args -update-cyd-designer-caps`.
- Verify: `npm run test:cyd-creator-flash`, `go test ./ui -run '(?i)CYDCreator'` (plan 5 adds the module, offset,
  vendor, wiring, stylesheet, devices/transfer and key tests) and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestDesktopCYDCreatorFlashBrowser` (fixture `ui/testdata/cyd-creator-flash-fixture.js`: fake `navigator.serial`
  and esptool). After an esptool-js change: `npm run build:browser-vendor -- --check`.

## Child DOX Index

None.
