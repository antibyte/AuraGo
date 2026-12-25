# Video Studio UI redesign: implementation plan

> **For agentic workers:** execute task by task (superpowers:subagent-driven-development). One task per agent, the main session reviews each
> result on screenshots before it is merged.

**Goal:** rebuild the interface of the Video Studio desktop app to the approved mockup without losing one function.

**Architecture:** a new shell with workspaces (start, plan, edit, colour, export) around the existing engine modules; registries in
`video-studio-core.js` let every region register its markup, handlers and renderers, so that regions are built in parallel in separate files.
Data model, API, undo and export results stay.

**Tech stack:** plain JavaScript modules on `window.VideoStudioParts`, plain CSS with material tokens and container queries, Go tests that run
Node scripts and headless Chrome. No new library.

**Spec:** `docs/superpowers/specs/2026-12-22-video-studio-ui-redesign-design.md`

Worktree: `D:\disposable\video-studio-ui\wt` (branch `video-studio-ui`). Reference: `C:\disposable\video-studio-ui\mock\`. All app paths below are relative to `D:\disposable\video-studio-ui\wt\ui\js\desktop\apps\` (scripts) or `...\ui\css\` (styles) unless a full path is given. `VS` = `video-studio.js`, `-stage` = `video-studio-stage.js` and so on. `BT` = `ui\desktop_video_studio_browser_test.go`, `PBT/SBT/EBT/ABT/CBT/KBT` = the plan / scopes / effects / anim / compositing / keyframes browser tests, `NT` = `ui\desktop_video_studio_navigation_test.go`, `SRV` = `internal\server\video_studio_browser_test.go`. Line numbers are those of the worktree before F1.

This plan was written from reading only. No test, build or browser was run for it. Items that a maker has to confirm first are marked **Check**.

## Decisions of the main session (they win over the text below)

1. **Eleven stylesheets, not ten.** `desktop-app-video-studio.css` holds tokens, frame, header, splitters, workspace visibility, dialogs and
   toasts. A new `desktop-app-video-studio-controls.css` (loaded directly after it) holds the shared controls: buttons, segments, picks, switches,
   sliders and values, property rows and sections, menus, popovers, tooltips, the command search, keycaps and focus rings.
2. **F2 is two tasks with separate files.** F2a shell: `video-studio.js`, `-layout`, `-core`, `-workspace`, `-fields`, `-editing`, `-preview`,
   `desktop-app-video-studio.css` and the small hooks in `-plan`, `-jobs`, `-scopes`. F2b controls: `-rows`, `-tips`, `-palette`, `-menus`,
   `desktop-app-video-studio-controls.css`. The main session itself writes `-icons.js`.
3. **Closed panels are kept.** `s.view` gets `libOpen` and `inspOpen` (default true), written only when the user opens or closes a panel at more
   than 920 px. The spec asks for it.
4. **Split view in Colour** has a line that can be dragged and moved with the arrow keys (role slider, default 50 %, not stored), and it also runs
   during playback: paint without grade, copy, paint with grade. Only if the mean of the last 30 double paints is over 10 ms the split pauses until
   playback stops, and a note at the picture says so.
5. **Worktrees and load.** The computer also serves other sessions. At most three or four agents work at the same time, each in a sparse worktree
   below `D:\disposable\video-studio-ui\`. No `node_modules` is needed there; the loader bundle is built by the main session.
6. **Harness.** Each agent has its own instance: `VS_INSTANCE=<letter> VS_REPO=<its worktree> node harness.mjs up main` in
   `C:\disposable\video-studio-ui\harness`, own ports and own project data. `tools\compare.mjs` measures the app against the mockup.
7. **`ui` tests do not embed the tree** (`ui/embed.go` reads from disk), so `go test ./ui -run ...` works in a sparse worktree.
8. GitNexus rates `setInspectorOpen` in `-stage` CRITICAL (586 symbols above it, because it hangs below the app's entry point). Its name and
   parameters stay; it only moves to `-workspace`. The index does not see calls through `P.x`: every moved or changed function is also checked with
   `git grep`.
9. **Definition of done, point 3** is checked by the main session with three projects.

## 0. Rules for every task

1. **Agents:** makers edit, test-agent tests, docs-agent writes docs and locale files. No general-purpose agents. The main session checks every acceptance list itself and takes a task over when the quality is not good enough.
2. **GitNexus:** `impact` upstream before editing any function; report HIGH/CRITICAL; `UNKNOWN` means "confirm with a text search", because most calls here go through `P.x`. `detect_changes` before each commit. Never rename by find-and-replace. If the worktree has no `.gitnexus\run.cjs`, use the index of the main checkout and say so in the report.
3. **Commit after every task**, only with explicit paths (`git add <files>`, `git commit -- <files>`).
4. **Parallel tasks run in their own git worktrees**, branched from the F2 commit, and are merged one by one. File lists are disjoint, so merges are conflict-free. A half-written file of another task can then never break the running app.
5. **Only F1 and F2 edit** `video-studio.js`, `-layout.js`, `-core.js`, `-workspace.js`, `-rows.js`, `-tips.js`, `-palette.js`, `-menus.js`, `-editing.js`, `-preview.js`, `-icons.js`, `module-loader.js` and `desktop-app-video-studio.css`. A region task that needs a change there reports it; the main session makes it on the integration branch.
6. **Texts:** region tasks never edit `ui\lang\desktop\*.json`. New keys go to `C:\disposable\video-studio-ui\i18n\<task>.json` as `{"videoStudio.key": {"en": "...", "de": "..."}}`. Look for an existing key first. A key with `{{count}}` needs `<key>_one`. Always call `P.tr(s, key, 'English fallback')` or a helper named `tr` or `label`.
7. **File rules:** below 1,100 lines; no `part` in file names; no `iconMarkup(`; no class prefix `cc-`; no external URL; every `<input type="file">` has `data-vd-picker`; every stylesheet reads at least one `--vd-mat-*` token; surface tokens only in the `background:` shorthand; no selector on `[data-theme]`; no new `!important`.
8. The Write tool decodes `\u` escapes. Use real characters, `\x5c`, `\xa0` or `String.fromCodePoint`.
9. **Tests per task:** only those named in the task. The browser suites run once, in Z4. `-run` patterns are grouped, `(?i)(a|b)`; count PASS lines as evidence. Executables built from the repo cannot start Chrome on this machine: use the Video Studio harness for screenshots. Never stop processes by image name.
10. App scripts are not bundled. Only `module-loader.js` is (`bundles/main.bundle.js`), so `scripts/build-ui-bundles.js` is needed after F1, F2 and Z4 only.

### 0.1 Order

```
F1 (move and split, no visual change) -> F2a shell + F2b controls -> R1..R8 (three or four at a time) -> R9 phone -> Z1 texts, Z2 contract and docs (parallel) -> Z3 theme and size polish -> Z4 tests, bundle
```

R9 comes after the regions because the phone changes the layout of every one of them.

### 0.2 Corrections to the given decisions

| Decision | Correction | Evidence |
|---|---|---|
| A2 "only the foundation edits `video-studio.js`" | Kept, but `layoutMarkup` leaves that file. Otherwise every region task would need it for its markup | VS is at 989 of 1,100 lines and holds the markup of all regions (VS:112-219) |
| A4 module list | Two modules added: `video-studio-layout.js` (skeleton) and `video-studio-fields.js` (field and text commits plus one gesture helper, from `-stage`:36-186) | `-stage` mixes inspector commits with stage overlays, so the viewer and inspector tasks would share a file |
| A4 "one property row" | The row is a look and a behaviour over the existing control markup, not new markup | About 15 Node tests pin the markup of sliders, fields and keyframe buttons (INVENTORY 4.4) |
| Preview pin "`.vs-preview-mat` is the area" | In the app `.vs-preview-mat` stays the picture. The dark area is `.vs-preview-stage` | All overlays use percent of the mat, JS sets its aspect ratio (VS:603), and BT:191-215 needs it to be 16:9 |
| Mock `.vs-phone-bar` breakpoint 640 | 650 | JS and tests use 650 (`-stage`:205, 293; BT at 650x900) |
| Mock pick buttons with menus | Native `<select>` elements in the mock's look | Tests set `.value` on `[data-blend]`, `[data-anim-preset]`, `[data-canvas]`; phones get their own picker |

---

## 1. Interfaces of the foundation

### 1.1 Files after F1

**New scripts.** F1 creates all of them, as stubs that register themselves where a later task fills them, so that no region task has to touch the load order.

| File | Content after F1/F2 | Owner later |
|---|---|---|
| `video-studio-fields.js` | moved: `-stage`:36-186; new: `P.gesture` | R3 (must not change `gesture`) |
| `video-studio-workspace.js` | moved: `-stage`:188-364; new: workspaces, view state, splitters, held pointer | F2 |
| `video-studio-rows.js` | sections, folds, value drag and typing, row menu | F2 |
| `video-studio-tips.js`, `video-studio-palette.js` | full | F2 |
| `video-studio-clip-canvas.js` | moved: `clipMedia` `-library`:274-311; timeline panel markup | R4 |
| `video-studio-clip-handles.js`, `video-studio-meter.js` | stub | R4 |
| `video-studio-jog.js` | stub | R2 |
| `video-studio-grade.js`, `video-studio-colour.js` | stub | R5 |
| `video-studio-export.js` | moved: `openExport` `-jobs`:295-352 | R6 |
| `video-studio-start.js` | moved: `renderEmptyProject` VS:539-549 | R8 |
| `video-studio-phone.js` | stub | R9 |
| `video-studio-layout.js` | moved: `layoutMarkup` VS:112-219 | F2 |

**Load order** (new names in bold): … `-colorwheel`, `-core`, **`-workspace`, `-tips`, `-rows`, `-fields`**, `-library`, `-effects-library`, `-artwork`, `-jobs`, **`-export`**, `-stage`, `-mask`, `-editing`, `-keyframes`, `-inspector-effects`, `-source`, `-tracks`, `-markers`, `-transport`, **`-jog`**, `-rangerender`, `-scopes`, **`-grade`, `-colour`, `-clip-canvas`, `-clip-handles`, `-meter`**, `-derive`, `-projects`, `-mediabin`, `-menus`, **`-start`, `-palette`, `-phone`**, `-plan-board`, `-plan`, **`-layout`**, `video-studio.js`.

`-derive` stays directly before `-projects` (`ui\desktop_video_studio_editing_source_test.go`:57). The order lives in five places: `module-loader.js`:489, BT:67, PBT:17-30, SRV:64-109, `ui\desktop_camera_handoff_browser_test.go`:206-248. The camera test loads without `-anim`, `-scope-math`, `-scopes`, `-plan-board`, `-plan`: new code must guard every use of those five.

**New stylesheets**, all in `styles: appStyles(...)` (`module-loader.js`:488) after `desktop-app-video-studio.css` and before `desktop-stickers.css`: `-library`, `-stage`, `-inspector`, `-timeline`, `-colour`, `-export`, `-plan`, `-start`, `-phone` (last). The fixtures of BT, PBT, SRV and `ui\desktop_camera_handoff_integration_browser_test.go`:28 link the same list.

### 1.2 Registries (`video-studio-core.js`)

```js
// Handler lists. An entry returns true when it handled the event; the rest of the chain is then skipped.
P.onClick    = P.onClick    || [];   // fn(s, event)
P.onInput    = P.onInput    || [];
P.onChange   = P.onChange   || [];
P.onKeyFirst = P.onKeyFirst || [];   // also without a project, before Escape handling: palette, sheets, start, tabs
P.onKey      = P.onKey      || [];   // after the text-field guard, undo, control guard and source branch
// Hooks. Return values are ignored.
P.onFrame      = P.onFrame      || [];   // fn(s, frame, playing)
P.onPlay       = P.onPlay       || [];   // fn(s, playing)
P.onPaint      = P.onPaint      || [];   // fn(s) after every painted preview frame
P.onWorkspace  = P.onWorkspace  || [];   // fn(s, next, previous)
P.onSelection  = P.onSelection  || [];   // fn(s)
P.onLayout     = P.onLayout     || [];   // fn(s) after fit()
P.onJobs       = P.onJobs       || [];   // fn(s) from renderJobs
P.onScopeFrame = P.onScopeFrame || [];   // fn(s, {width, height, data}) from readScopes
P.onProject    = P.onProject    || [];   // fn(s) after another project was opened or created
P.onDispose    = P.onDispose    || [];   // fn(s)
P.regions      = P.regions      || {};   // name -> { ws, markup(s, label), mount(s), render(s) }

function dispatch(list, s, event) { for (const fn of list || []) if (fn(s, event) === true) return true; return false; }
function notify(list, s, ...args) { for (const fn of list || []) fn(s, ...args); }
function slot(s, name) { const r = P.regions[name]; return r && r.markup ? r.markup(s, (key, fallback) => esc(s, tr(s, key, fallback))) : ''; }
function refuse(s) { if (!s.readonly) return false; showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); return true; }
```

Rules:

- Region modules register at load time and must also work in Node tests that stub `window.VideoStudioParts`: use `(P.onClick = P.onClick || []).push(fn)`. Core must never overwrite an existing list.
- Lists are global, `s` is per window. No module keeps per-window state in module variables, except in a `WeakMap` keyed by `s`.
- `P.onClick` entries run **before** the existing chain. Each entry checks read-only itself with `P.refuse(s)` when it edits.

**Order in `handleClick`** (VS:802): `P.onClick` -> existing chain unchanged. **`handleInput`** (VS:777) and **`handleChange`** (VS:785): lists first, then the chain. In VS every new call is guarded (`if (P.dispatch && P.dispatch(P.onClick, s, event)) return;`), because `ui\desktop_video_studio_open_project_test.go`:48 runs VS alone against a small stub.

**Order in `handleKeys`** (VS:879):

```
1  disposed / defaultPrevented / target in host
2  NEW  if (s.menu && s.menu.el.contains(target)) return;     // an open menu owns its keys
3  NEW  if (dispatch(P.onKeyFirst)) return;
4  no project and no modal -> return (as today)
5  modifier gate, Ctrl+S, Escape (conflict, modal, marker popover, popovers)
6  transition picker keys, drawer Escape, range, scope, crop, mask keys, Tab trap, modal stop
7  if (s.planMode) return;   NEW  if (s.workspace === 'start') return;
8  text-field guard, effect stack keys, keyframe keys, source Escape, undo/redo, control guard, source keys
9  NEW  if (dispatch(P.onKey)) return;
10 handleEditKeys, only when s.workspace is 'edit'
11 handleNavKeys, Space, arrows, Home, End, + - (edit only), ?
```

The literal lines pinned in VS stay as they are: range < crop < mask < text guard; effect stack before keyframes; the picker's Escape before the drawer's; `const trap = ` on one line.

Keys per workspace:

| Workspace | Active |
|---|---|
| edit | everything as today |
| colour | transport and navigation keys, undo/redo, Ctrl+S, Alt+K, Alt+Up/Down, `#`. No edit keys: Del would remove a clip that is not visible |
| export | transport, I / O / Alt+X, undo/redo, Ctrl+S |
| plan | only the plan's own keys (`-plan`:681-689), Ctrl+S |
| start | arrow keys in the gallery, Escape |

**Frame callback** (VS:267-273): existing lines, then `notify(P.onFrame, s, frame, playing)`. **Play callback** (VS:274-277): existing, then `P.onPlay`. **onPaint** (VS:278): `P.scopesAfterPaint`, then `P.onPaint`. **Preview project** (VS:267): `() => (P.previewProject ? P.previewProject(s) : s.project)`, the seam for "Before".

**`renderUI`** keeps its order. At its end: `Object.values(P.regions)` with `render`, whose `ws` contains `s.workspace`, then `if (P.syncWorkspace) P.syncWorkspace(s)`. `T().render` returns early while `options.visible()` is false and sets `s.timelineStale = true`; entering Edit calls `renderUI`. Reason: without a layout `laneWindow` returns null and all clips would be drawn.

**`P.onSelection`** fires from the start of `renderInspector` when `[selectedClipId, sorted selectionSet, selectedAssetId].join('|')` differs from `s.selectionSig`.

### 1.3 Held pointer: no rebuild under a pressed pointer (`-workspace`)

```js
P.whenFree(s, region, fn)   // runs fn now -> true; or queues the last fn for that region -> false
```

- `pointerdown` (capture, on `.vs-app`): `s.held = event.target.closest('[data-region]')?.dataset.region || ''`, `s.heldToken++`.
- `click` and `change` (capture): `s.held = ''`. The handlers of this event then render at once and can set focus in the new DOM.
- `pointerup`, `pointercancel`, window `blur`: `setTimeout(() => release(s, token), 0)`; release runs the queue in order.
- An immediate run removes a queued entry of the same region.
- `renderUI`, `renderJobs`, `scheduleMediaRefresh` and `VideoStudioPlan.render` go through `whenFree` for `library`, `inspector`, `looks`, `deck`, `exportForm`, `queue`, `plan`, `start`. The timeline is excluded; it has its own gesture state (`s.timelineDragging`).

### 1.4 State on `s` (new fields)

| Field | Meaning |
|---|---|
| `workspace` | `'edit'`; one of `start plan edit colour export` |
| `returnTo` | workspace to return to from export and start |
| `view` | persisted view settings, see below |
| `sheet` | phone sheet: `'' media titles effects clip more` |
| `held`, `heldToken`, `heldQueue` (Map) | 1.3 |
| `compare` | `'' before split` |
| `palette` | open command search or null |
| `selectionSig`, `timelineStale` | 1.2 |
| `muted` | monitor mute, not stored |
| `exportForm` | choices of the export workspace while the window lives |
| `exportFaces` | Map jobId -> data URL of the frame when the export started, memory only |

**localStorage**, new: `aurago.videoStudio.view` =

```js
{ v: 1, lib: null, insp: null, inspHalf: false, folds: {}, itab: { video: 'picture', title: 'text', image: 'picture', audio: 'sound' },
  libOpen: true, inspOpen: true, ltab: 'media', linked: true, keepSpeed: false, keepRamp: false, guides: { safe: false, title: false, centre: false },
  colourScopes: ['waveform', 'parade', 'vector'], sort: 'date' }
```

`aurago.videoStudio.zoom.<projectId>` holds the timeline zoom. `P.saveView(s)` writes 300 ms after the last change; a damaged value falls back to defaults per field. Existing keys keep name and format; `aurago.videoStudio.scopes` stays exactly `{open, show}`.

### 1.5 CSS custom properties (`desktop-app-video-studio.css`)

Take values and names from `mock\vs-pro.css`:11-128, with these additions.

- **Kept names:** `--vs-accent`, `--vs-border`, `--vs-control` (read by `desktop-stickers.css`:3, 7, 11), `--vs-accent-strong`, `--vs-accent-hover` (set by `desktop-theme-cyberpunk.css`:509 and `desktop-theme-organic.css`:841).
- **Written by JS, only by `fit()` and the splitters:** `--vs-timeline-h`, `--vs-top` (header plus banner), `--vs-lib-drag`, `--vs-insp-drag`, `--vs-notice-top`, `--vs-ar` (VS:604).
- **CSS consumes** `--vs-th: var(--vs-timeline-h, max(300px, 40cqh))`. The mock's `share`/`rest` formula is not repeated in CSS.
- `--vs-lib-now` is 0 with `.vs-hide-library`, `--vs-insp-now` is 0 with `.vs-hide-inspector` and at 920 px or less.
- `--vs-head-w`: 208 px; 44 px at 650 px or less. JS measures `.vs-ruler-label.offsetWidth`, so no JS constant changes.
- z-index scale: guides 3, transform/crop/mask 4, range overlay 6, inspector 12, splitters 14, header 20, phone sheet 28, phone bar 30, drawer scrim 47, drawer 48, popover 60, toast 70, drop overlay 80, modal and conflict 90, menu and marker popover 95, tooltip 99. Menus lie above dialogs because they are appended to `.vs-app`; that is what keeps a dialog's scroll area from cutting them.
- The global `kbd` selector (`desktop-app-video-studio.css`:128) becomes `.vs-app kbd`.

**Workspace visibility** (A1), attribute selectors only:

```css
.vs-app[data-mode="edit"]   [data-ws]:not([data-ws~="edit"]),
.vs-app[data-mode="plan"]   [data-ws]:not([data-ws~="plan"]),
.vs-app[data-mode="colour"] [data-ws]:not([data-ws~="colour"]),
.vs-app[data-mode="export"] [data-ws]:not([data-ws~="export"]),
.vs-app[data-mode="start"]  [data-ws]:not([data-ws~="start"]) { display: none; }
```

Specificity is (0,4,0), so region rules must stay below it. `[hidden]` keeps its rule (line 105), so the source monitor's `[data-stage]` logic (`-source`:108) works unchanged inside a visible region.

### 1.6 DOM skeleton (`video-studio-layout.js`)

`P.layoutMarkup(s)` composes it. `L(key, 'fallback')` = `esc(tr(...))`, `I(name, size)` = icon. `id` = `esc(s.id)`. `slot(x)` = `P.slot(s, 'x')`.

```html
<div class="vs-app" data-mode="edit" tabindex="0">
<header class="vs-toolbar" data-region="header">
 <div class="vs-tb-project">
  <button type="button" class="vs-back" data-action="back-to-project" data-ws="start">I(chevronLeft)<span data-back-name></span></button>
  <button type="button" class="vs-phone-back" data-action="ws-edit" data-ws="plan colour export">I(chevronLeft)<span data-mode-name></span></button>
  <div class="vs-menu-anchor" data-ws="plan edit colour export">
   <button type="button" class="vs-project-button" data-action="project-menu" aria-haspopup="dialog" aria-expanded="false" title="L(projects)">
    <canvas class="vs-project-poster" data-project-poster width="120" height="72" aria-hidden="true"></canvas>
    <span class="vs-project-name" data-project-name>L(noProject)</span>I(chevronDown,14)</button>
   <div class="vs-popover vs-project-popover" data-project-popover role="dialog" aria-label="L(projects)" hidden></div>
  </div>
  <button type="button" class="vs-save-chip" data-action="save" data-save-state data-ws="plan edit colour export" hidden></button>
 </div>
 <nav class="vs-workspaces" role="tablist" aria-label="L(workspaces)" data-ws="plan edit colour export">
  <span class="vs-plan-tab" role="presentation" data-plan-switch hidden><button type="button" role="tab" id="vs-ws-ID-plan" data-workspace="plan" data-plan-mode="plan" aria-selected="false" tabindex="-1">I(plan)<span>L(plan.modePlan)</span></button></span>
  <button type="button" role="tab" id="vs-ws-ID-edit" data-workspace="edit" data-plan-mode="edit" aria-selected="true">I(wsEdit)<span>L(plan.modeEdit)</span></button>
  <button type="button" role="tab" id="vs-ws-ID-colour" data-workspace="colour" aria-selected="false" tabindex="-1">I(colour)<span>L(workspaceColour)</span></button>
 </nav>
 <div class="vs-tb-actions">
  <button type="button" class="vs-icon-button" data-action="undo" data-ws="edit colour export" …disabled>I(undo)</button>
  <button type="button" class="vs-icon-button" data-action="redo" data-ws="edit colour export" …disabled>I(redo)</button>
  <div class="vs-menu-anchor">
   <button type="button" class="vs-command" data-action="palette" aria-haspopup="dialog" aria-expanded="false" aria-label="L(findCommand)">I(search)<span class="vs-command-word">L(findCommand)</span><kbd>Ctrl K</kbd></button>
   <div class="vs-popover vs-shortcuts-popover" data-shortcuts-popover role="dialog" aria-label="L(shortcuts)" hidden>…38 rows from VS:119-139…</div>
  </div>
  <div class="vs-menu-anchor">
   <button type="button" class="vs-jobs-button" data-action="jobs" aria-haspopup="dialog" aria-expanded="false" hidden><span class="vs-jobs-ring" data-jobs-ring><span data-jobs-icon></span></span><span data-jobs-label></span></button>
   <div class="vs-popover vs-jobs-popover" data-jobs-popover role="dialog" aria-label="L(backgroundJobs)" hidden><h3>L(backgroundJobs)</h3><section class="vs-jobs" data-jobs></section></div>
  </div>
  <button type="button" class="vs-export-button vs-primary" data-action="export" aria-pressed="false" data-ws="plan edit colour export" title="L(export)" aria-label="L(export)">I(deliver)<span>L(export)</span></button>
 </div>
</header>
<div class="vs-disabled" data-disabled hidden></div>
<section class="vs-start" data-start data-region="start" data-ws="start" aria-label="L(allProjects)">slot(start)</section>
<div class="vs-workspace" data-ws="plan edit colour export">
 <aside class="vs-library" id="vs-library-ID" data-region="library" data-ws="edit" aria-label="L(library)">slot(library)</aside>
 <aside class="vs-looks" data-looks data-region="looks" data-ws="colour" aria-label="L(looks)">slot(looks)</aside>
 <aside class="vs-export-form" data-region="exportForm" data-ws="export" aria-label="L(exportVideo)">slot(exportForm)</aside>
 <main class="vs-center" data-region="viewer" data-ws="edit colour export">slot(viewer)</main>
 <section class="vs-plan" data-plan-board data-region="plan" data-ws="plan" hidden>slot(plan)</section>
 <button type="button" class="vs-inspector-scrim" data-action="close-inspector" data-ws="edit" aria-label="L(close)"></button>
 <aside class="vs-inspector" id="vs-inspector-ID" data-inspector-root data-region="inspector" data-ws="edit" aria-label="L(inspector)">slot(inspector)</aside>
 <aside class="vs-scope-panel" data-scope-panel data-region="scopePanel" data-ws="colour" aria-label="L(scopes)">slot(scopePanel)</aside>
 <aside class="vs-queue" data-queue data-region="queue" data-ws="export" aria-label="L(exportQueue)">slot(queue)</aside>
 <div class="vs-split is-vertical" data-split="library" data-ws="edit" role="separator" tabindex="0" aria-orientation="vertical" aria-controls="vs-library-ID" aria-label="L(resizeLibrary)">
  <button type="button" class="vs-edge-tab vs-library-toggle" data-action="toggle-library" aria-controls="vs-library-ID" aria-expanded="true" aria-label="L(library)" title="L(library)">I(chevronLeft)</button></div>
 <div class="vs-split is-vertical" data-split="inspector" data-ws="edit" role="separator" tabindex="0" aria-orientation="vertical" aria-controls="vs-inspector-ID" aria-label="L(resizeInspector)">
  <button type="button" class="vs-edge-tab vs-inspector-toggle" data-action="toggle-inspector" aria-controls="vs-inspector-ID" aria-expanded="false" aria-label="L(inspector)" title="L(inspector)">I(chevronRight)</button></div>
</div>
<section class="vs-deck" data-deck data-region="deck" data-ws="colour" aria-label="L(colourDeck)">slot(deck)</section>
<div class="vs-resize vs-split is-horizontal" data-resize data-split="timeline" data-ws="edit" role="separator" aria-controls="vs-timeline-ID" aria-orientation="horizontal" tabindex="0" aria-label="L(resizeTimeline)" title="…"><span></span></div>
<section class="vs-timeline-panel" id="vs-timeline-ID" data-region="timeline" data-ws="edit" aria-label="L(timeline)"><div class="vs-timeline-body" data-timeline></div>slot(meter)</section>
<nav class="vs-phone-bar" data-phone-bar data-region="phone" data-ws="edit" aria-label="L(phoneBar)">slot(phone)</nav>
<div class="vs-toast" data-notice role="status" aria-live="polite" hidden></div>
<div class="vs-drop-overlay" data-drop-overlay hidden>…as VS:215…</div>
<div class="vs-tip" data-tooltip role="tooltip" hidden></div>
<div class="vs-layer" data-layer></div>
<div class="vs-modal-host" data-modal-host></div>
<div class="vs-conflict-host" data-conflict-host></div>
</div>
```

Slot content (the file that owns the markup string):

- **library** (`-library`): `.vs-sheet-head` (`[data-sheet-title]`, `[data-action="close-sheet"]`), `.vs-tabs.vs-rail[role=tablist][aria-orientation=vertical]` with six tabs, `.vs-panel` with the existing `[data-panel]` blocks. Tab values stay `media text stickers effects ai`; `transitions` is new. The strings `tab('effects', 'effects', 'effectsTab', 'Effects')`, `<div data-effects-library></div>` and the accept list stay literal.
- **viewer** (`-stage`):

```html
<div class="vs-monitor-bar">
 <div class="vs-stage-switch vs-text-tabs" data-stage-switch data-ws="edit" role="group" aria-label="L(monitor)"><button data-stage-mode="source" aria-pressed="false">…</button><button data-stage-mode="timeline" aria-pressed="true">…</button></div>
 <div class="vs-monitor-lead" data-monitor-lead data-ws="colour export"></div>
 <div class="vs-monitor-tools" data-stage="timeline">
  <button data-action="before" aria-pressed="false" data-ws="colour">…</button><button data-action="split-view" aria-pressed="false" data-ws="colour">…</button>
  <label class="vs-format vs-pick" data-ws="edit"><select data-canvas aria-label="L(format)"></select></label>
  <label class="vs-quality vs-pick"><select data-preview-quality aria-label="L(previewQuality)">…</select></label>
  <button data-action="view-menu" aria-haspopup="menu" aria-label="L(viewMenu)">I(view)</button>
  <button data-action="fullscreen" …>I(fullscreen)</button>
  <button class="vs-drawer-button" data-action="toggle-inspector" data-ws="edit" aria-controls="vs-inspector-ID" aria-expanded="false">I(panelRight)</button>
 </div>
</div>
<div class="vs-stage-row">
 <div class="vs-preview-stage" data-stage="timeline"><div class="vs-preview-mat">
  <canvas data-preview …></canvas><canvas class="vs-compare" data-compare aria-hidden="true" hidden></canvas>
  <div class="vs-stage-guides" data-stage-guides aria-hidden="true" hidden><i class="is-safe"></i><i class="is-title"></i><i class="is-cx" data-guide-cx></i><i class="is-cy" data-guide-cy></i></div>
  [data-preview-notice] [data-preview-empty] [data-transform] [data-range-overlay]   <!-- unchanged from VS:177 -->
 </div></div>
 <!-- wireScopes inserts .vs-scopes-dock here -->
</div>
slot(exportRange)
slot(source)          <!-- section.vs-source[data-source], owned by -source -->
<div class="vs-transport" data-stage="timeline">
 <div class="vs-transport-left"><div class="vs-time" aria-live="off"><button type="button" class="vs-time-button" data-action="goto-time" …>…</button><span class="vs-timecode" data-transport-time>/ 0:00.00</span></div><canvas class="vs-jog" data-jog role="slider" tabindex="0" width="264" height="44"></canvas></div>
 <div class="vs-transport-buttons">seek-start step-back play step-forward seek-end</div>
 <div class="vs-transport-right"><div class="vs-mark-buttons">mark-in mark-out loop add-marker</div>[scopes inserted here]<button data-action="range-render">…</button></div>
</div>
slot(filmstrip)
```

  Wrapping `.vs-stage-row` around the stage needs no change in `-scopes`: it inserts the dock with `insertAdjacentHTML('afterend')` on the stage, so it lands beside the picture.
- **inspector** (`-fields`): `.vs-insp-head[data-insp-head]`, `.vs-insp-tabs[role=tablist][data-insp-tabs]`, `.vs-inspector-body[data-inspector]`.

`.vs-timeline-panel` is a row: `[data-timeline]` (flex 1) and the meter, so the timeline's `innerHTML` never destroys the meter.

### 1.7 Workspaces (`-workspace`)

```js
P.setWorkspace(s, name, { focus = true } = {})  // -> boolean, false = refused and nothing changed
P.syncWorkspace(s)                              // reconciles s.workspace with s.project and s.planMode
P.inWorkspace(s, 'edit colour')                 // -> boolean
P.inspectorToggle(s)                            // the visible toggle: drawer button <= 920, phone bar item <= 650, else the edge tab
```

`setWorkspace`:

1. Same name: true. Refuse while `s.timelineDragging` or `s.fieldGesture`; any name but `start` without a project; `plan` when the plan is unavailable; `export` when the export button is disabled.
2. Leave the old one: close menu, marker popover, popovers, palette, sheet and drawer; `s.compare = ''`; crop mode off; mask mode off unless the target is `colour`; source monitor back to `timeline` when leaving `edit`; pause the preview when entering `plan` or `start`.
3. `plan`: `VideoStudioPlan.setMode(s, true)`; if it returns false, refuse. Any other name while `s.planMode`: `setMode(s, false)`.
4. Set `s.workspace` and `s.app.dataset.mode`, tab `aria-selected` and roving `tabindex`, `aria-pressed` on export. `s.returnTo` = previous name when entering `export` or `start`.
5. `notify(P.onWorkspace, s, next, prev)`, `renderUI(s)`, `fit()`.
6. Focus: tabs keep it; `start` focuses the current project's card, or the first format card; leaving export returns it to the export button.

`syncWorkspace` runs at the end of `renderToolbar` and from `VideoStudioPlan.setMode`: without a project the workspace is `start`; `!s.planMode` while the name is `plan` gives `edit`; `s.planMode` with another name gives `plan`. A flag `s.wsBusy` stops recursion.

Clicks: a `P.onClick` entry handles `[data-workspace]`. The plan's own listener (`-plan`:626) then also sees `[data-plan-mode]` and calls `setMode` with the same value, which is a no-op. `data-action="export"` toggles: enter export, or return to `s.returnTo`. The app starts in `edit`; `initialize` ends in `start` when there is no project.

Tab list keys (`P.onKeyFirst`): Left/Right/Home/End move and activate, only for `[data-workspace]`.

### 1.8 Panels, drawer, inert, focus

- `setLibraryOpen` and `setInspectorOpen` keep their signatures (`-stage`:203, 210). They set `aria-expanded` on **every** `[data-action="toggle-library"]` or `[data-action="toggle-inspector"]`. VS:846 and VS:910 focus `P.inspectorToggle(s)` instead of `.vs-inspector-toggle`, because a hidden element cannot take focus.
- Widths: over 920 px panels; 920 px or less: the inspector is a drawer (role dialog, `aria-modal`, scrim, Tab trap VS:921, Escape VS:910), as today; 650 px or less: sheets (R9). There `setInspectorOpen(s, true)` calls `P.openSheet(s, 'clip')` and `setLibraryOpen(s, true)` calls `P.openSheet(s, 'media')`.
- Full-height inspector at 1360 px and more: `bottom: 0`, the timeline panel gets `margin-right: var(--vs-insp-now)`. The class `vs-insp-half` (`data-action="inspector-size"`) ends it at the timeline.
- **`syncInert`** (`-stage`:196) becomes generic, so no new region can be forgotten:

```js
const modal = !!s.palette || !!s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal');
const drawer = s.app.classList.contains('vs-show-inspector'), covered = !!s.sheet;
s.app.querySelectorAll(':scope > .vs-toolbar, :scope > .vs-disabled, :scope > .vs-start, :scope > .vs-deck, :scope > .vs-resize, :scope > .vs-timeline-panel, :scope > .vs-phone-bar').forEach(el => {
    el.inert = modal || drawer || covered && el.matches('.vs-resize, .vs-timeline-panel'); });
s.q('.vs-workspace').querySelectorAll(':scope > *').forEach(el => {
    el.inert = modal || drawer && !el.matches('.vs-inspector, .vs-inspector-scrim'); });
```

  A phone sheet is not modal: the picture above it stays usable, only the timeline below it is inert. The palette lives in `[data-layer]`, which is never inert.
- **Splitters** (`wireSplits`): library 180 to `min(460, 34 %)`, inspector 288 to `min(460, 36 %)` of the app width; arrow keys 16 px; double-click or Enter resets; `aria-valuenow/min/max`; the value goes to `--vs-lib-drag` or `--vs-insp-drag` and to `s.view`. A press on the edge tab inside a splitter does not start a drag.
- **Popovers:** `POPOVERS.shortcuts = ['palette', '[data-shortcuts-popover]']`, because the header has no shortcuts button any more. The key `?`, a palette command and the More sheet open it.

### 1.9 Timeline height: `fit()` is the only owner

`wireResize` moves to `-workspace` and keeps its events (drag, Up/Down 24 px, Enter and double-click clear the key, saved value from 120 px, clamped without being overwritten). The calculation becomes:

```js
const W = app.clientWidth, H = app.clientHeight, phone = W <= 650, compact = H < 820;
const top = toolbar.offsetHeight + banner.offsetHeight;                 // -> --vs-top
if (panel.offsetHeight) {                                               // only in Edit
    const bar = monitorBar.offsetHeight, air = phone ? 0 : compact ? 6 : clamp(6 + (H - 860) * .1, 6, 12);
    if (transport.offsetHeight) transportHeight = transport.offsetHeight;   // stable while the source monitor hides it
    const available = H - top - phoneBar.offsetHeight;
    const overhead = bar + transportHeight + 2 * air + (phone ? scopesDock.offsetHeight : 0);
    const ratio = Math.min(.5625, project.height / project.width);
    const rest = available - overhead - (center.clientWidth - 2 * air) * ratio;      // what a full-width picture leaves
    const share = compact ? clamp(H - 456, 200, 285) : Math.max(300, H * .383 - 23);
    const auto = phone ? available - overhead - Math.min(W * .5625, H * .34) : Math.max(share, Math.min(H * .6, rest));
    minimum = Math.min(phone ? 180 : 156, Math.floor(available * .45));
    maximum = Math.max(minimum, Math.floor(available - overhead - Math.min(150, available * .26)));
    setHeight(phone ? auto : preferred ?? auto);
}
updateTransform(s); syncDrawer(s); notify(P.onLayout, s);
```

Calculated from the formula: 1440x776 gives timeline 285 and picture 628x353; 1280x900 gives timeline 356, area 720 wide and picture 700x394; 800x560 gives timeline 200 and picture height 222. The makers confirm these in the running app.

- Scopes beside the picture no longer count as overhead above 650 px.
- Colour, export, plan and start have CSS heights only (deck `clamp(200px, calc(22.6cqh + 38px), 304px)`); `fit()` skips the height there, but still sets `--vs-top` and fires `onLayout`.
- **Fullscreen** acts on `.vs-preview-mat` (VS:857). In fullscreen the mat gets `width: min(100vw, 100vh * var(--vs-ar))`; `fit()` runs through the ResizeObserver and must not write while `document.fullscreenElement` is set.
- Observed elements: app, center, `.vs-preview-stage`, mat, toolbar and, new, `[data-disabled]`.

### 1.10 Rows, values, sections (`-rows`)

The control markup stays: `.vs-kf-line > label.vs-slider > span + input[type=range] + output`, then `.vs-kf-tools`. CSS makes one line of it: `.vs-kf-line` is a grid `92px minmax(0,1fr) 58px 24px`, the label inside is `display: contents`. A lone `label.vs-slider` uses the same grid.

```js
P.rows.section(v, { id, itab, title, icon, note, reset, closed, cls, attrs }, body) // -> html
P.rows.arm(s, host)    // after each render: value roles, slider fill, keyframe state classes
P.rows.wire(s, host)   // once per host: drag, typing, wheel-free, reset, row menu, folds
P.rows.fill(input)     // sets --a and --b on a range input (bipolar when data-default lies inside)
```

`section` renders `<section class="vs-insp-section CLS" data-sec="ID" data-itab="ITAB" ATTRS><h3><button type="button" class="vs-section-toggle" data-fold="ID" aria-expanded="…">chevron<span>TITLE</span></button>NOTE<button data-reset="ID" hidden-until-hover>…</button></h3><div class="vs-section-body" hidden?>BODY</div></section>`. Folds come from `v.folds` (`s.view.folds`). A folded body stays in the DOM with `hidden`. `I.render` in Node gets no `v.folds`, so everything is open there.

`arm` turns each `<output>` beside a range input into the value: class `vs-value`, `role="spinbutton"`, `tabindex="0"`, `aria-valuenow/min/max`, and the row's name as `aria-label`. Number and time inputs get class `vs-value` too. So the Node pins of `<output>…</output>` stay valid.

**Value behaviour** (`mock-inspector.js`:238-355), one implementation:

- Drag sideways: 3 px slop, one slider step per px, Shift x5, Alt x0.2, `ew-resize` cursor, pointer capture.
- For `output` it sets the sibling range input and dispatches `input`, then `change` on release. So undo step, auto key, read-only and clamping stay in the existing code.
- For `x y width height`, crop and mask fields the drag is live through `P.gesture`. For start, duration, offset and speed the text follows and the edit runs on release (`change`), because those edits can be refused.
- Click opens typing after 230 ms; Enter commits, Escape restores, Tab commits and moves on. Double-click before that resets to `data-default`. Inside an open field neither a long second press nor a double-click resets anything.
- Keys on a focused value: arrows one step, Shift five, digits or Enter open typing, Delete resets.
- A typed value is limited to the slider's range, as today.
- `contextmenu` or Shift+F10 on a row opens the row menu: type a value, reset, keyframe at the playhead, previous and next keyframe, stop animating (clicks the hidden `stopwatch` button). Items call the existing buttons.

**Keyframe buttons:** all four `data-kf-action` buttons stay in the markup. CSS shows: not animated = `stopwatch`, drawn as an empty diamond; animated = `prev`, `key`, `next`; at 303 px panel width or less only `key`. `arm` sets `.is-animated` from `aria-pressed` of the stopwatch, and `syncKeyframeControls` (`-keyframes`:137) keeps it in step.

### 1.11 One gesture helper (`-fields`)

```js
const g = P.gesture(s);          // snapshot; s.fieldGesture = true; stops the autosave timer
g.live(project => true | reason) // applies in place; a reason restores the state and is shown once per gesture
g.commit()                       // -> boolean; validTimeline check, one history entry, draft, save, render
g.cancel()                       // restores the snapshot and renders
```

It is `liveField`/`commitField` (`-stage`:78-108, 144-156) without the field names; both functions use it afterwards. Users: value drags, fade grips, volume line, wheels in the deck. `live` counts `s.sessionActionRevision` like `-stage`:83. A gesture that ends unchanged creates no history entry.

### 1.12 Other foundation interfaces

- **`openMenu`** (`-menus`:26): items gain `checked` (boolean -> `role="menuitemcheckbox"`, `aria-checked`, keeps the menu open when `stay: true`), `{title}` (heading, not focusable), `attrs` (string of `data-*`). Headings and separators count in the index like separators today, so KBT's indexes 4, 6, 7 stay. The menu is placed inside the app and scrolls when it is higher than the app.
- **Tooltips** (`-tips`): `data-tip` and `data-keys="Ctrl Z"`. Without `data-tip` the element's `title` is taken: it is removed while the tooltip shows and put back afterwards, so pinned `title` attributes and native names stay. A trailing `(…)` that is a known key becomes key caps. 480 ms rest, 60 ms between neighbours, also on keyboard focus (`:focus-visible`), hidden on pointerdown, scroll, menu open and Escape. Every icon button keeps its `aria-label`. Touch pointers get none.
- **Palette** (`-palette`): `P.commands.push({ id, label: ['key', 'English'], keys, ws, enabled(s), run(s), words })`, a plain array with the `|| []` rule. Ctrl+K opens it unless a dialog is open; `preventDefault` and `stopPropagation`. Search field, arrow keys, Enter, recent commands first, disabled ones greyed out with the reason. Regions register their own commands. Core commands: every shortcut row that is an action, all window menu entries, workspaces, panels, versions. An item runs only after the palette is closed and focus is back in the app.
- **Preview mute:** `preview.setMuted(on)` in `-preview`, multiplied into the gain at `-preview`:274. View only.
- **Linked selection:** `P.unlinked(s, altKey)` = `altKey || s.view.linked === false`. Used in `onSelect`, `onSelectMany` (VS:679, 683; the pinned call text stays, the variable is reassigned before) and in `openClipMenu`. Speed and Ctrl+L ignore it.
- **`READ_ONLY_SAFE`** gains: `safe-guides`, `palette`, `view-menu`, `before`, `split-view`, `back-to-project`, `ws-edit`, `close-sheet`, `monitor-mute`, `linked`, `inspector-size`, `clip-menu`, `scopes`.
- **Toast:** `showNotice(s, key, fallback, error, options)` with `options.action = { label, run }` and `options.kind` `info|ok|error`. The icon follows the kind: a refusal shows the info icon, not the check (`-core`:271). A toast with an action is not replaced by a plain one for 4 s; the plain one waits.
- **Icons** (`-icons`): the mock's 20 px set replaces the drawings; `svg(name, size, cls)`, `transition(id, size)` and `names` stay; new `diamond(state, size)` with `none|animated|key`. Aliases keep old names: skipStart, skipEnd, stepBack, stepForward, scissors, copy, magnet, ripple, audio, text, sticker, sparkle, export, alert, film, eye, headphones, project, flag, transition. Redrawn on the 20 px grid: spinner, stopwatch, diamond, diamondFilled, sliders, ramp, lut, wheel, mask, key, blend, edit, save, panelLeft, panelRight. `edit` stays the pencil; the workspace icon is `wsEdit`.

### 1.13 Changed in F2a

The shell is built; where it differs from the text above, this list wins.

**Lists and renders**
- `P.refuse(s)` shows its reason as an information (`{ kind: 'info' }`), not as an error.
- `P.whenFree(s, region, fn)`: the region may name a part, `'header:jobs'` or `'header:projects'`. Everything before the colon decides whether it waits, the whole name decides which waiting render it replaces.
- `renderUI` calls `region.render(s)` through `whenFree(s, NAME, …)`. `NAME` is the key in `P.regions`, so the `data-region` of its container must have the same name.
- `T().render` returns early while the timeline is not visible and sets `s.timelineStale`; entering Edit draws it.
- `renderEmptyProject`, `openExport` and `openProjectManager` stay the names that R8 and R6 replace. Until `P.regions.exportForm.markup` exists, the export workspace opens the old dialog. Until R8 the start page is the card in `.vs-start`. An empty region host takes no room (`:empty`), so a slot appears as soon as its region has `markup`.

**Frame**
- No container of the frame may scroll by itself: `overflow: clip`, never `hidden`, because `focus()` and `scrollIntoView()` move a hidden box. Pinned in `ui/desktop_video_studio_shell_test.go`. A region that adds a full-size container does the same; only its list scrolls.
- Containers for width queries: `vs-app`, `vs-library` (`.vs-panel`), `vs-center`, `vs-stage`, `vs-inspector`, `vs-looks`, `vs-plan`. Always name the container.
- `.vd-window-content:has(> .vs-app)` has fixed grid tracks; without them every changed number laid out the whole editor.
- `[data-layer]` has no z-index and makes no stacking context; menus 95, command search 96 and tooltips 99 lie above a dialog (90).
- The rail is 62 px wide below 1352 px (mock: 60 px, "Übergänge" touched its edges); the panel beside it is 2 px narrower, so the sum stays 240 px at 1100 px. The library splitter starts at 178 px.
- Edge tabs tell their state with `aria-expanded`. The timeline splitter keeps 24 px keys, the vertical ones have 16 px.
- Below 1200 px: scope column of the colour workspace 236 px, export form 304 px, queue 292 px. 920 px and less: no scope column.

**Header**
- The right side holds one thing more than the mock: "send by e-mail" (`installEmailExports`), left of Export, visible only while there is an export to send. The grid is `minmax(0, 1fr) auto minmax(min-content, 1fr)`: the tabs stand in the exact middle down to 791 px and move aside below it, before anything could overlap.
- Words and glyphs go step by step: command word at 1299 px, save word at 1239 px, key cap at 1040 px, tab glyphs at 980 px.
- The command button uses the key `cmdSearch`, the tabs `cmdWsEdit` and `cmdWsColour` of F2b, the monitor tab `programMonitor`. Without F2b `palette` opens the key list.
- The poster in the header shows the picture of the first clip until the stage has painted, then the real picture once for each saved state.
- The project popover opens with the focus on its first action, not in the name field, so a key press cannot change the name.
- The save chip says "changed elsewhere" while the question about a conflict is open.
- A finished or failed task can be taken off the list in this window (`s.jobLocalStops`); the server keeps it.

**Phones (650 px and less), until R9**
- `slot('phone')` empty: a bar with library, inspector and commands. The library opens over the timeline (`s.libraryPhone`), the inspector is the drawer. Workspaces and saving are in the command search only. `P.openSheet`, once it exists, gets `'media'` and `'clip'`.
- `--vs-head-w` stays 118 px in `desktop-app-video-studio-phone.css` until R4 draws the 44 px heads.
- The transport keeps the order of 1.6: `/ total time` left of the jog. The mock shows the length at the far right; R2 decides.

---

## 2. Tasks

### F1 Move and split, no visual change

**Goal:** the files of 1.1 exist, all rules and functions are at their new place, the app looks and works exactly as before.

**Files**
- Create: the 14 scripts of 1.1, the 9 stylesheets of 1.1 and `desktop-app-video-studio-controls.css`.
- Modify: `video-studio.js`, `-stage`, `-library`, `-jobs`, `-source`, `-plan-board`, `desktop-app-video-studio.css`, `ui\js\desktop\core\module-loader.js`:488-489, `bundles\main.bundle.js` (built).
- Tests: load order in the five places; NT:430 order list; source paths of the table in 4.1.

**Moves**

| From | To | Note |
|---|---|---|
| VS:112-219 `layoutMarkup` | `-layout` | library VS:155-166 -> `-library` `regions.library.markup`; VS:169-181 -> `-stage` `regions.viewer`; VS:182-206 -> `-source` `regions.source`; VS:210 -> `-fields` `regions.inspector`; VS:213 -> `-clip-canvas` `regions.timeline` |
| `-stage`:36-186 | `-fields` | export all to `P`; `-stage` late-binds `boxAt`, `touchedBox`, `liveValues`, `updateOutput`, `mutateSelected` |
| `-stage`:188-364 | `-workspace` | `POPOVERS` too; VS reads it from `P` at load (VS:5), so `-workspace` loads before VS |
| `-library`:274-311 `clipMedia` | `-clip-canvas` | same output for now |
| `-jobs`:295-352 `openExport` | `-export` | `openModal`, `enabledEnd`, `exportName`, `fill` stay in `-jobs` and are used through `P` |
| VS:539-549 `renderEmptyProject` | `-start` | VS calls `P.renderEmptyProject`; the stub test does not reach it with projects |

**CSS split** by the section map of `desktop-app-video-studio.css`, keeping rule order inside each file: library 260-358, 641-742, 909-931, 1030-1045; stage 359-510, 1076-1091, 1147-1203, 1427-1435; inspector 511-606, 1246-1335; timeline 612-640, 765-862, 1092-1146, 1204-1245; plan 1336-1425; start 743-762; phone 967-1066; everything else stays. `-colour` and `-export` start with a token block and no other rules. Because later files now win over earlier ones at equal specificity, compare screenshots at 1440x776, 1100x720, 860x700 and 390x844 in Standard and Fruity before and after.

**Traps:** `const { PREF_TIMELINE } = P` runs at load time, so `-core` must come first. `desktop_video_studio_anim_test.go`:166 loads `-stage` with a stub `P` that has only `PREF_TIMELINE` and `tr`: after the move `-stage` must not read anything from `P` at load. `function updateTransform(s) {` must stay before `function syncPreviewNotice(s) {` in `-stage`.

**Tests:** all Node tests of the app, `go test ./ui -run "(?i)(TestVideoStudio|TestVirtualDesktopFirstParty|TestDesktopAppMaterials|TestDesktopNativeFileInputs)"`.

**Acceptance:** before/after screenshots at the four sizes are equal in both themes; no file over 1,000 lines; no console error in the harness; `git diff --stat` shows no locale file.

**Commit:** `refactor(video-studio): split layout, workspace, fields and styles into their own files`

### F2 Shell, workspaces and shared controls

**Goal:** section 1 in full. The frame, header, splitters, floating layers, tooltips, palette and rows have their final look; the regions inside work with their old content in it.

**Files:** modify all files of rule 5, plus `-fields` (`gesture`), `-inspector` and `-inspector-effects` (only: call `P.rows.arm` after `I().render` in VS; no markup), `-plan` (only `switchMarkup` removed, `sync` and `setMode`:106-133 call `P.syncWorkspace`, `aria-pressed` -> `aria-selected`), `-jobs` (only `renderJobs` -> `P.whenFree` and `notify(P.onJobs, s)`; ring in `renderJobsButton`), `-scopes` (only `notify(P.onScopeFrame, s, frame)` in `readScopes`:149). Tests as in 4.

**Reference:** `mock\index.html`:32-84; `vs-pro.css`:11-128 roles, 130-233 controls, 235-266 header, 268-312 frame, 735-801 layers, 808-831 widths; `mock.js`:43-105 commands, 135-228 palette, header, popovers, splitters; `mock-core.js`:119-223 drag, menu, tooltips, notice.

**VS functions that change**

| Function | Becomes |
|---|---|
| `dispose` 86 | plus `notify(P.onDispose, s)` first |
| `appRender` 235-396 | new state fields; `regions[*].mount(s)` after `wireSource`; hooks of 1.2; drop target `.vs-preview-stage` instead of the mat (301, 310) |
| `renderToolbar` 561 | chip `<i class="vs-save-dot"></i><span class="vs-save-word">`; class `vs-save-chip is-…` stays; poster drawn at most once per saved revision from `[data-preview]`; `syncWorkspace` last |
| `renderUI` 595 | 1.2 end block; `whenFree` for library and inspector |
| `renderInspector` 630 | passes `parts`, `folds`, `itab`, `view`; `onSelection`; then `rows.arm` |
| `syncInspectorLock` 656, read-only block 622 | selector for the whole `[data-inspector-root]`, except `[data-itab-button]`, `[data-fold]`, `[data-marker-jump]`, `inspector-size`, `clip-menu`, `close-sheet` |
| `timelineOptions` 670 | `visible`, `unlinked` |
| `handleInput/Change/Click/Keys` | 1.2; `export` toggles the workspace; `shortcuts` through the palette anchor |
| `initialize` 436 | without a project: `renderEmptyProject`, workspace `start` |

**Header controls and where they go:** project button and popover (with rename, settings, versions, project list, all projects, new project); save chip; tabs; undo; redo; command field; jobs; export. The format select moves to the monitor bar. Panel switches become edge tabs. Shortcuts move to palette, `?` and More sheet.

**Until R8 lands,** `start` shows the empty card in `.vs-start`; `all-projects` still opens the old manager dialog. **Until R6 lands,** `export` opens the moved dialog. Both are switched by the region tasks through `P.openProjectManager` and `P.openExport`, whose names stay.

**Traps:** `closePopoversOutside` works with `.vs-menu-anchor`; the project button needs that wrapper. `loadProjects` (VS:449) reads `[data-project-popover]`. `installEmailExports` attaches to `.vs-tb-actions`, so that class stays. A tab click must not move focus into the app through VS:283.

**Tests:** Node tests of 4.1; new `ui\desktop_video_studio_shell_test.go` (Node): dispatch order and stop, `whenFree` queue, `gesture` one history entry and refusal, view-state fallback for damaged JSON, menu indexes with headings, tip key parsing. Then BT once.

**Acceptance** (running app, Standard, 1440x776 unless noted)
1. Header 48 px high; at 1239 px and less the save and command words are hidden; nothing overflows at 1100, 860, 390.
2. Picture 628x353; at 1440x717 565x318; at 1280x900 stage at least 720 and timeline at least 325 (measure with `getBoundingClientRect`, 1 px tolerance).
3. Splitters: drag, 16 px keys, double-click and reload keep the size; the timeline splitter keeps 24 px keys and the key name.
4. Ctrl+K opens the palette in every workspace and in start; "split" + Enter splits; focus is back in the app.
5. Every icon button in the header, monitor bar and transport shows a tooltip with key caps after half a second; `document.querySelectorAll('.vs-app button:not([aria-label])')` contains only buttons with visible text.
6. Escape closes in this order: menu, palette, popover, drawer.
7. With reduced motion no transition runs (`getAnimations()` is empty while opening the drawer).
8. Undo history, dirty flag and server requests do not change when only panels, tabs, folds or workspaces are used.

**Commit:** `feat(video-studio): new shell with workspaces, splitters, command search and one row control`

### R1 Library

**Goal:** rail with six tabs; media as tiles or rows; effects and transitions as animated previews; one click applies.

**Files:** `-library`, `-mediabin`, `-effects-library`, `desktop-app-video-studio-library.css`; test `ui\desktop_video_studio_effects_library_test.go`; i18n `r1.json`.

**Reference:** `mock-library.js`:25-161; `vs-pro.css`:314-402; `mock-viewer.js`:18-43 (transition painters).

**Changes**

| Function | Becomes |
|---|---|
| library markup | rail 68/60 px with icon and word, AI tab hidden when no provider; ids `vs-tab-…`, `vs-panel-…` stay |
| `setTab` 437, `handleTabKeys` 443 | also Up/Down; `transitions` shows the shared `[data-panel="effects"]` with `data-kind="transition"`; `aria-controls` of both tabs points to that panel; stores `view.ltab` |
| `uploadFile` 334-372 | JPEG and GIF: `createImageBitmap` -> canvas -> PNG blob, name with `.png`; GIF uses the first frame; `imageOrientation: 'from-image'`; the size limit is checked after conversion; a failed decode shows the existing upload error |
| `gridCard` 175, `listRow` 184 | tile with picture, length badge, usage badge "2x", name; the add button `data-place-asset` stays |
| `renderAssets` 213 | tiles from 232 px panel width, rows below; `data-media-view` keeps both; list table with 8 columnheaders stays |
| hover skimming | pointer x over a tile picks the frame from `s.media.thumbs`; no layout change; none on touch |
| `renderEffectsLibrary` 108 | groups carry `data-kind="effect|look|transition"`; order pinned; look items show the look on the poster of the selected clip through `P.lookFace?.(…)` (R5), else a neutral sample |
| `wireEffectsLibrary` 208 | `click` with `event.detail <= 1` applies; the `dblclick` handler goes, so a double-click still adds exactly once |

**Every control of the region:** six tabs; `upload`, `browse`, `open-voiceover`, file input; search; filters `data-filter`; `media-view`; `data-media-sort`; `new-folder`; `remove-unused`; breadcrumb and folders `data-folder`; batch bar `media-batch-add/-move/-remove/-clear`; asset count and drop hint; card: select, Ctrl/Shift select, drag, Enter places, double-click opens the source, menu (open in source, add to timeline, rename, show in timeline, proxy, move to folder, remove); folder and blank menus; title presets `add-title`; sticker library host; `[data-effect-item]` drag and click; AI panel `open-ai`; upload and proxy progress. New: "Open in source monitor" on the hover bar of a tile, so it no longer needs the menu or a double-click.

**Traps:** `s.stickerPicker` is mounted once into `[data-sticker-library]`; never rebuild that panel. `_vsMarkup` caches must include the new `data-kind`. Focus restore `-library`:108-122. The search text must survive a render. `dragstart` needs `.vs-library [data-asset-id]`. Desktop files from "From files" are read by the server; the filter there stays as it is and JPEG is not offered.

**Tests:** `(?i)(TestVideoStudioEffectsLibrary|TestVideoStudioFolders|TestVideoStudioProxy|TestVideoStudioPlurals)`.

**Acceptance:** at 1440x776 two tile columns, at 1280x776 rows, no word cut in the rail in de, el and hi; a JPEG from the disk appears as PNG and can be exported; one click on a look on a selected clip gives one undo step, a double-click also exactly one; skimming shows at least five different frames of a video; read-only: add buttons disabled, views and search usable; the keyboard reaches every tile action.

**Commit:** `feat(video-studio): media rail, skimming tiles and one-click effects`

### R2 Viewer, transport, source monitor, scopes, range check

**Files:** `-stage`, `-source`, `-transport`, `-scopes`, `-rangerender`, `-mask`, `-jog`, `desktop-app-video-studio-stage.css`; tests `ui\desktop_video_studio_scopes_test.go`, `…_crop_handles_test.go`, `…_mask_handles_test.go`, `…_rangerender_test.go`, `…_scopes_browser_test.go`; i18n `r2.json`.

**Reference:** `mock-viewer.js`:186-298; `vs-pro.css`:404-467; `mock.js`:94 (view menu); `index.html`:86-142.

**Changes**
- **Markup** as in 1.6. The stage surface is `--vs-stage`; the mat has no border and no gradient. `.vs-preview-mat` width `min(100cqw - 2*air, (100cqh - 2*air) * var(--vs-ar))` with `.vs-preview-stage` as size container `vs-stage`.
- **Guides:** the four `<i>` of 1.6 replace the class mismatch (INVENTORY 9.1.1). `[data-stage-guides]` is shown when any of `s.view.guides` is on or a snap guide is active; `wireTransform` (407-492) toggles `is-snap` on `is-cx`/`is-cy` as today.
- **View menu** (`view-menu`): menuitemcheckbox safe area, title area, centre; entry "Export current frame (PNG)" with `attrs: 'data-action="export-frame"'`. `safe-guides` stays a command (palette) and toggles `guides.safe` and `guides.centre`. `syncRangeRender` (`-rangerender`:259-270) enables by selector, so the menu item asks `P.canExportFrame(s)`, extracted there.
- **Transform, crop, mask handles:** 11 px round, 1.5 px line, hit area 29 px through a pseudo element. Geometry functions and the pinned knob size 24 do not change.
- **Transport:** time left, jog, five centred buttons with a 36 px play button, marks right. The scopes toggle stays inserted before `range-render`.
- **Jog** (`-jog`): canvas 264x44, 5 px per frame, Shift 10 frames per step, wheel one frame, arrow keys one frame, `aria-valuetext` = timecode; it pauses playback and seeks through `s.preview.seek`; hidden below 700 px centre width.
- **Source monitor:** same frame, strip 48 px with film or waveform, in and out marks on it, `[data-source-scrub]` as transparent slider over the strip; same transport layout; tooltips of go-in, go-out and clear-marks name their keys. The two part buttons stay draggable buttons.
- **Scopes:** dock beside the picture as a 228 px column at more than 650 px, 96 px row on phones. `[data-scope]` buttons become a segment on top, each figure keeps its canvas size (256x100, 256x128, 128x128) and gets CSS size.
- **Range check:** the wipe works. `.vs-range-wipe` gets `position: absolute; top: 0; bottom: 0; width: 28px; margin-left: -14px; pointer-events: auto`, a 2 px line and a grip; pointer drag with capture; `Number.isFinite(pct) ? pct : 50` instead of `Number(pct) || 50`; no dimming in split view (`-rangerender`:64-96). The overlay's bar: rendered, split, live, retry, close.

**Controls of the region:** `data-stage-mode` (2); `data-canvas`; `data-preview-quality`; `safe-guides`; `export-frame`; `fullscreen`; drawer button; stage: click selects a clip, transform with snapping and Alt, crop handles (8) and keys, mask handles (10) and keys; `goto-time`; five transport buttons; `mark-in`, `mark-out`, `loop`, `add-marker`; `scopes`, `data-scope` (3); `range-render`, `range-view` (3), `range-retry`, `range-close`; all `data-source-action` (12), `data-source-drag` (2), `data-source-scrub`; preview notice; drop onto the picture. The go to timecode dialog keeps its form.

**Traps:** `updateTransform` directly before `syncPreviewNotice`. `[data-stage="timeline"]` elements use `hidden`; do not set `display` on them with more specificity than `[hidden]`. The jog must not steal Space or arrows from the app when it is not focused. Scopes read the frame only when open: with the colour workspace active, `readScopes` also runs when its panel is visible (`P.scopesWanted(s)` = dock open or workspace colour).

**Tests:** `(?i)(TestVideoStudioScopes|TestVideoStudioCrop|TestVideoStudioMask|TestVideoStudioRange|TestVideoStudioSource|TestVideoStudioReviewFixes)`.

**Acceptance:** picture sizes of F2.2 unchanged with scopes closed; with scopes open the timeline height does not change at all; safe area lines lie 5 % and 10 % inside (measure); dragging the wipe from 50 to 20 % moves line and picture edge together, at 0 % the whole picture is live; the split halves have equal brightness on the same frame; a jog drag of 50 px moves 10 frames; at 540 px centre width nothing overflows; the source monitor plays, marks, inserts and overwrites with keys and pointer.

**Commit:** `feat(video-studio): new viewer, transport with jog dial, docked scopes and a working split check`

### R3 Inspector

**Files:** `-inspector`, `-inspector-effects`, `-keyframes`, `-colorwheel`, `-fields`, `desktop-app-video-studio-inspector.css`; tests `…_effect_stack_test.go`, `…_anim_test.go`, `…_compositing_test.go`, `…_transitions_test.go`, `…_keyframes_test.go`, `…_audit_features_test.go`, `…_effects_browser_test.go`, `…_anim_browser_test.go`, `…_compositing_browser_test.go`; i18n `r3.json`.

**Reference:** `mock-inspector.js` whole; `vs-pro.css`:469-596.

**Structure**
- `I.render(host, v, parts)`: with `parts = { head, tabs }` head and tabs go to `[data-insp-head]` and `[data-insp-tabs]`; without it (Node) the head comes first in `host` and no tabs are written. Unchanged strings are not written again.
- **Head** 60 px: thumb 56x32, name, "Video, 6.4 s, 0:12.10"; enable switch (`data-action="clip-disable"`, `role="switch"`, `aria-checked` = enabled); more button `data-action="clip-menu"` -> `P.openClipMenu`; `inspector-size`; `close-inspector` in the drawer. Split, duplicate and delete are in that menu, in the timeline toolbar and on keys.
- **Tabs** `[data-itab-button]`: video Picture, Colour, Motion, Sound, Clip; image without Sound; title Text, Picture, Motion, Clip; audio Sound, Clip. Active tab per kind in `view.itab`; `data-itab` on `.vs-inspector` selects sections by CSS as in 1.5. `P.setInspectorTab(s, tab)` opens a tab and unfolds a section. Arrow keys, Home, End.
- **All sections stay in the DOM in the pinned order:** text, timing, speed, label, actions, position, crop, blend, effects, anim, ramp, sound, transition, medium. Hidden tabs only hide them.

| `data-sec` | Tab | Content |
|---|---|---|
| `text` | text | textarea, font, size, colour, alignment, bold, italic |
| `textback` | text | background colour and opacity, outline colour and width; status and Apply now |
| `timing` | clip | start, duration, offset |
| `speed` | clip | speed, Keep duration switch, silent hint |
| `label` | clip | nine 18 px dots in one row; also for titles |
| `actions` | clip | link, detach, reattach, reverse, freeze, export frame, disable |
| `medium` | clip | media facts, folded |
| `position` | picture | 9-point pad 72x48, X/Y and W/H values with keyframe buttons, size, rotation, opacity, fit segment, fill-frame |
| `crop` | picture | four values, crop-mode, flips |
| `blend` | picture | blend select and hint, mask segment, six mask fields, invert, mask-mode |
| `effects` | picture colour | effect stack `[data-fx-section]`; in Colour only `color` and `lut` entries |
| `look` | colour | host `[data-look-tiles]`, filled by `P.paintLookTiles?.(s, host)` (R5), and "Open in the Colour workspace" |
| `anim` | motion | in, out, lengths; class `vs-anim-section` |
| `ramp` | motion | five presets, Keep duration, ramp-edit; class `vs-ramp-section` |
| `transition` | motion | picker, length |
| `sound` | sound | volume, fades, clip waveform; for a linked clip the name of the sound track |

- **Fine tune** disappears: x, y, width, height are always visible in `position`. `toggle-fine` is unused afterwards.
- **Keep duration** reads and writes `s.view.keepSpeed` and `keepRamp`; it no longer resets on render.
- **Effect collapse:** key `clipId + ':' + effect.id + ':' + n-th occurrence` in a per-window Set instead of the WeakSet (`-inspector-effects`, `s.fxCollapsed`), so undo keeps it.
- **Transition picker:** stays open when the next selected clip also has a following clip. VS:644 closes it by clip id; R3 reopens it through the view flag it owns, and reports the VS line for removal.
- **Contrast and saturation** show -100 to 100: stored `v` 0..3, shown `v < 1 ? (v - 1) * 100 : (v - 1) * 50`. The input carries `data-scale="bipolar"`; `liveParam`/`commitParam` (347, 367) convert back. Stored values and `FXI.formatValue` do not change.
- **Multi-selection:** head "3 clips selected", count per kind; one body: opacity, speed, label, actions for all; a mixed value shows "Mixed". Opacity and speed apply to all in one undo step through `P.applyEdit` with a loop; a locked clip is skipped and named in the notice.
- **Media item selected:** facts plus actions: open in source, add to timeline, rename, move, remove (existing commands of `-mediabin`).
- **Nothing selected:** project facts, in and out, markers with jump and edit, tips.

**Traps:** `focusKey` (`-fields`, from `-stage`:36) needs entries for `crop`, `maskField`, `animPreset`, `animDuration`, `fold`, `itabButton`, `look`, and `kfPath`+`kfAction`. Never write `[data-inspector]` while typing (VS:642 rule stays). `wireEffectStack` listens on `[data-inspector]` only. Chroma key and LUT upload input keep `data-vd-picker`. The number of buttons in a row must not change while a pointer is down. Inspector width 288 to 460: no word may be cut at 288 in de, el, hi.

**Tests:** `(?i)(TestVideoStudioEffect|TestVideoStudioAnim|TestVideoStudioCompositing|TestVideoStudioTransition|TestVideoStudioKeyframe|TestVideoStudioAudit)`.

**Acceptance:** for a video clip each tab fits without scrolling at 1920x1000 except Picture with a mask; every one of the 93 controls of INVENTORY 3.2 is reachable, checked against the table in section 3; dragging "Opacity" 40 px gives one undo step and live picture; click, wait, type 50, Enter sets 50 %; double-click resets; the same double-click inside the open field selects text and changes nothing; Alt+K, Alt+Up/Down and the row menu work at 300 px width; undo keeps folds, tab, collapse and scroll position; the tab stays when selecting another clip of the same kind.

**Commit:** `feat(video-studio): inspector with tabs, one property row and multi-selection`

### R4 Timeline

**Files:** `-timeline`, `-ruler`, `-tracks`, `-markers`, `-clip-canvas`, `-clip-handles`, `-meter`, `desktop-app-video-studio-timeline.css`; tests `…_timeline_test.go`, `…_animation_test.go`, `…_clips_test.go`, `…_ramp_edit_test.go`, `…_keyframes_browser_test.go`; i18n `r4.json`.

**Reference:** `mock-timeline.js` whole; `vs-pro.css`:598-733.

**Changes**
- **Toolbar** stays inside `[data-timeline]`: three tools as segment (`data-action="tool-…"`, `aria-pressed` stays), split, duplicate, delete, add track; context help line; snap, magnetic, linked; zoom. `duplicate` gets its tooltip.
- **Zoom slider** 0..100, logarithmic: `zoom = 0.005 * 560^(value/100)`. Range 0.005 to 2.8 and `BASE_PX_PER_SECOND` 52 stay. Zoom starts at 1, or at the stored value of this project; on phones 24 s are in view.
- **Ruler** 36/28 px, marker flags with name, in/out bar. Marker and overview markup of NT:299-314 stays.
- **Track head** 208 px: colour edge, kind icon (target toggle), name; second line mute or hide, solo, lock, menu, 24 px each. Below row height 40 the buttons move into the first line and show on hover or focus. They are no longer hidden at 1180 px.
- **Row heights** from the panel height (`mock-timeline.js`:69-82): least 25/36/28, low 26/40/32, high 50/80/70 for title/video/audio; S and L from the track menu scale by 0.75 and 1.5. Written as `--vs-row-h` per row.
- **Clip canvases:** `clipMedia(...)` returns `<canvas data-clip-canvas="film|wave">`. Before `root.innerHTML` the canvases are detached into a `Map` per root, key `clipId + kind`, and put back afterwards; repaint only when the signature changes: asset, offset, duration, speed or ramp, visible window, width, height, thumb count, theme. Canvas width is at most the visible window plus margin and never over 4096 device px. Tints are read from hidden `.vs-tint` elements inside the timeline; they are read again when the theme attribute of the desktop root changes.
- **Rows under 44 px:** waveform over the full height, name on a tinted plate above the volume line (z-index), so a drag on the name moves the clip.
- **Handles** (`-clip-handles`): fade grips at the top edges, volume line with bubble; `P.gesture`; Shift fine; snap at 100 %; fades at most 5 s and at most the clip length; not on locked, read-only or text clips; none on clips narrower than 34 px. Volume range 0..200 %, as in the inspector.
- **`is-narrow`** under 72 px and `is-tiny` under 34 px, together with the CSS.
- **Transitions** on the clip with icon and name; click selects the clip and calls `P.setInspectorTab(s, 'motion')`.
- **Overview** 20/16 px at the bottom with real clip colours, window and edges; it replaces the sideways scrollbar; the native scroll stays for wheel and touch.
- **Level meter** (`-meter`): two bars from `s.media.peaks`, clip volume, fades, track mute and solo at the playhead; mono sources fill both bars equally; decay 24 dB/s, peak hold 1.3 s; zero while the shuttle is silent (over 2x or backwards) and for ramped linked sound; dimmed when `s.muted`. `monitor-mute` calls `preview.setMuted`.
- **Keyframe strip and speed lane:** restyled by CSS only; heights 22, 28 and 48 stay.

**Controls of the region:** all actions named above; `track-menu` and three `data-add-track`; `snap`, `magnetic`, new `linked`; `zoom-in`, `zoom-out`, `zoom-fit`, `[data-zoom]`; `data-track-action` target, mute, hide, solo, lock, menu; rename by double-click and F2; reorder by drag; clip menu, gap menu, track menu, marker menu, marker popover; trim, roll, ripple, slip, slide, blade, band select, Alt and Ctrl variants; drops from library, source, effects and transitions; strip `expand`, points, easing menus; ramp points; overview drag and edges; scrub.

**Traps:** drops of effects listen on the timeline root after the timeline's own listeners (VS:265). `[data-clip-id]` keeps role, tabindex and label. `focusSelector` must know `linked`. `.vs-ruler-label.offsetWidth` drives geometry; keep it equal to `--vs-head-w`. Keyboard + and - click the zoom buttons, so they must stay in the DOM and enabled. Playhead updates during playback must not read layout. A drag on a clip must never repaint canvases of other clips.

**Tests:** `(?i)(TestVideoStudioTimeline|TestVideoStudioClip|TestVideoStudioRuler|TestVideoStudioMarker|TestVideoStudioTrack|TestVideoStudioRamp|TestVideoStudioKeyframeStrip)` and new `ui\desktop_video_studio_clip_handles_test.go` (volume and fade maths, zoom mapping, meter decay, row heights).

**Acceptance:** six tracks fit without scrolling at 1440x776 and 1440x717; 52 px still are one second at zoom 1; with the 200-clip benchmark project scrolling and playback show no frame over 32 ms from this code in a performance trace; film strips and waveforms stay visible during a trim; theme change recolours waves and meter without reload; fade grip and volume line give one undo step each and match the inspector; every track action is reachable at 860 px.

**Commit:** `feat(video-studio): timeline with canvas clips, direct volume and fades, overview and level meter`

### R5 Colour workspace

**Files:** `-colour`, `-grade`, `desktop-app-video-studio-colour.css`; new test `ui\desktop_video_studio_grade_test.go`; i18n `r5.json`.

**Reference:** `mock-colour.js`, `mock-grade.js`:25-138, `vs-pro-colour.css`.

**Interfaces**

```js
P.lookFace(s, canvas, look, clip)      // paints one look on the clip's frame nearest to the playhead
P.paintLookTiles(s, host)              // builds and paints the tiles; also used by the inspector's look section
P.previewProject(s)                    // s.project, or a copy without color and lut on the clip while s.compare is 'before'
```

- **Target clip:** the selected picture clip when the playhead is in it; otherwise the topmost picture clip at the playhead, which becomes selected. While playing, the target changes only for the display, not the selection. No clip: the deck is disabled and says why.
- **Looks:** "No look" first, eight built-in looks (`videoStudio.look_*`), then the project's LUT files, "Load .cube". Tiles are drawn from `s.media.thumbs(asset)` at the time nearest to the playhead, or the poster, 160 px wide, with `VideoStudioPicture` and the clip's own colour values, one tile per idle slot. They repaint when the thumbnail, the grade or the look list changes, not on every frame. A click sets the clip's `lut` effect in one undo step (add, or change its `lut` parameter); "No look" removes it. LUT upload uses the existing input of the effect stack.
- **Deck:** three wheels (`VideoStudioColorWheel` geometry, disc 1/1.2 of the box) with master dial, numbers and reset; rows exposure, contrast, saturation, temperature, tint; effect stack of the clip with order, switch, add and remove; mask and key buttons that open the inspector section in Edit. Wheels and rows edit the first `color` effect through `VideoStudioKeyframeEdit.setEffectParams` in one `P.gesture`; without a colour effect the first change adds it inside the same gesture. Each value has its keyframe diamond.
- **Filmstrip:** all picture clips in time order, 112x63, number, name from 900 px height, dot when graded; click, arrows and Enter select and jump; needle at the playhead.
- **Scope panel:** waveform, RGB parade, vectorscope; each closable, menu to show it again (`view.colourScopes`). Data from `P.onScopeFrame`. The parade is new drawing in this file; the others use `VideoStudioScopeMath`, which may be missing in the camera fixture.
- **Before:** hold `#` or `\`, or the button. `split-view`: the compare canvas shows the left half without grade. It is drawn when paused: render "before", copy `[data-preview]` into `[data-compare]`, render the grade. During playback see decision 4 of the main session.

**Traps:** the deck is outside `[data-inspector]`, so `wireEffectStack` does not reach it; wire it here with the exported functions. Deck rows need `P.rows.wire` and `arm`. Read-only and locked track: everything visible, nothing editable. Leaving the workspace resets `s.compare`. A `lut` effect whose file is missing keeps its entry and shows the unavailable badge.

**Tests:** new Node test: tone mapping both ways, target clip choice, one history entry for first drag, "No look" removes only the look, `previewProject` identity when compare is off.

**Acceptance:** 1440x776: deck at least 200 px, wheels at least 108 px, viewer larger than in Edit; first drag on Gain on an ungraded clip gives exactly one undo step and undo removes the effect; the tile of the active look and the viewer show the same colours at the same source frame (mean difference per channel at most 6 of 255); holding `#` shows the ungraded picture and no history entry; at 1100 px the deck scrolls sideways inside itself, the app does not.

**Commit:** `feat(video-studio): colour workspace with looks, wheels, filmstrip and scopes`

### R6 Export workspace and jobs

**Files:** `-export`, `-jobs`, `desktop-app-video-studio-export.css`; tests `…_merge_test.go`, `…_voiceover_strings_test.go`; new `ui\desktop_video_studio_export_test.go`; i18n `r6.json`.

**Reference:** `mock-export.js`, `vs-pro-export.css`.

**Changes**
- `P.openExport(s)` -> `P.setWorkspace(s, 'export')`.
- **Form** `<form data-export-form>`: preset radio cards (Project, 1080p, 4K, 9:16, Square, Sound only), then rows: size `[data-export-size]`, quality `[data-export-quality]`, sound `[data-export-audio-bitrate]`, range as segment `[data-export-scope="whole|range"]` (range disabled without valid in and out), loudness `[data-export-normalize]`, name `[data-export-name]`; `.vs-facts` with length, file and format; submit button fixed at the bottom with length and estimated size.
- **`P.startExport(s, options)`** holds `-jobs`:323-351 unchanged: payload `{kind:'render', range?, audio_bitrate, normalize_audio?, audio_only? | quality}`, epoch checks, `flushArtwork`, `saveUntilClean`, one retry after a resolved conflict. Defaults stay standard, 192k, no loudness, whole project.
- **Size change is still an edit of the project** (`mutate(s, 'export canvas')`). Under the size row: "This changes the project format to 1080 x 1920. You can undo it." The change happens on start, not on choosing a card.
- **Name:** the server has no field for it. It is only the name of the downloaded file; default `exportName(s)`, characters cleaned like there; kept per job for this window.
- **Estimate:** mock formula (draft 6, standard 10, high 16, master 45 Mbit/s at 1080p30, scaled by pixels), always with "about".
- **Centre:** viewer plus `[data-export-range]`: strip with in and out grips and playhead. Dragging a grip sets the project's in or out through `P.setInOut`; one undo step per drag.
- **Queue** from `visibleJobs` through `P.onJobs`: running (name, bar, percent, cancel), generating (stop tracking), finished (picture, name, length, size, download, play in a dialog), failed (reason). Rows are kept by job id and only changed values are written, because polling runs every 1.2 s. **Check** which fields `job.result` and `job.artifact` carry (`internal\videostudio`, job type) and show only those. The start picture comes from `s.exportFaces`; after a reload an icon stands there.
- E-mail stays the button that `installEmailExports` attaches to `.vs-tb-actions`.
- The jobs popover stays for work started elsewhere, with the ring from F2 and a link "Open export".
- AI clip and voiceover dialogs keep fields, dictation and events and get the dialog style. Voiceover saving (`saveText`) is not touched.

**Traps:** `s.q('[data-canvas]').innerHTML` supplies the size options; the select now lives in the monitor bar and still exists in every workspace. In the form nothing may be rebuilt while the name field has focus. `renderJobs` still calls `VideoStudioPlan.jobsChanged`. `noteFinishedJob(s, job)` must appear at least twice in `-jobs` (`…_proxy_test.go`:167). `VideoStudioTime.clockSeconds` stays in `-jobs` (NT:412).

**Tests:** Node: payload for each preset and option compared with the payload of the old function; estimate; row reuse across polls. `(?i)(TestVideoStudioExport|TestVideoStudioMerge|TestVideoStudioVoiceover|TestVideoStudioProxy)`.

**Acceptance:** for the same choices the POST body is byte-identical to the old dialog's; an export runs to a download; cancelling works; choosing 9:16 and leaving the workspace changes nothing in the project; the cancel button keeps focus across ten polls; Export pressed again returns to the former workspace.

**Commit:** `feat(video-studio): export workspace with presets, range and queue`

### R7 Plan workspace

**Files:** `-plan`, `-plan-board`, `desktop-app-video-studio-plan.css`; tests `…_plan_browser_test.go`, `…_plan_strings_test.go`; i18n `r7.json`.

**Reference:** `mock-plan.js`, `vs-pro-plan.css`.

**Changes:** `shellMarkup` 53 returns only the inside of `[data-plan-board]`; `render` 57 -> main column (idea header, scene list, bar) and side panel with tabs Scene and Style. Scene row: number, shot picture, title, prompt, durations, narration, voice line directly below it, transition to the next. The side panel holds the fields that do not fit the row: negative prompt, start picture and its text, durations as values, transition; Style holds style, negative prompt of the plan, characters, voice, music, clip sound. At 920 px or less the side panel is a drawer opened from the row, on phones a sheet. Reorder by drag in addition to `up` and `down`.

**All functions stay:** create form (idea, dictation, 10 to 120 s), phases unsupported, damaged, error, loading, planning, review; `retry stop undo redo save voice voice-all replan revise add-character remove-character add-scene text-only up down add-after remove`; all `data-plan-field` values of INVENTORY 2.4; issue slots `[data-plan-issues="<scene|plan>:<slot>"]`; `[data-plan-blocking]`, `[data-plan-total]`, `[data-plan-source]`, `[data-plan-card]`, `details[data-plan-settings]`, `[data-plan-negative]`. Save, undo, redo, retry and stop are in the bottom bar; scene actions are in the row menu and on the row.

**Traps:** a field that exists in row and side panel may exist only once in the DOM; the row shows text, the panel holds the field, except title and narration, which are edited in the row. `data-plan-key` focus and caret. Audio elements keep playing by signature (`syncVoice` 144). Typing never rebuilds the list. The board is read-only while the agent works. `AuraDictation` stays in `-plan-board`. Selected scene: `ps.scene` in the plan state, never sent to the server.

**Tests:** `(?i)(TestVideoStudioPlan)` Node parts; the browser test changes here, runs in Z4.

**Acceptance:** with a 6-scene plan at 1440x776 at least three scenes are fully visible; every field of INVENTORY 2.4 can be edited and arrives in the PUT body unchanged in shape; 33 issue codes show at their field; at 390x844 no sideways scroll; leaving and returning keeps selection, scroll and drafts.

**Commit:** `feat(video-studio): plan workspace with scene list and side panel`

### R8 Start and projects

**Files:** `-start`, `-projects`, `desktop-app-video-studio-start.css`; tests `…_launcher_test.go`, `ui\desktop_camera_app_test.go`, `ui\desktop_camera_handoff_integration_browser_test.go`; i18n `r8.json`.

**Reference:** `mock-start.js`, `vs-pro-start.css`.

**Changes**
- `P.openProjectManager(s)` -> `setWorkspace(s, 'start')`, then `loadProjects(s, { sizes: true })`.
- **Markup order:** `[data-no-project]` first (shown only without projects), then "New project" with four format cards, then `[data-manager]` with search, sort (date, name) and cards `[data-manager-row]`. The first `[data-action="new-project"]` of the document is thus in the visible start page (SRV:158).
- **Format card** `[data-new-ratio="16:9|9:16|1:1|4:5"]` opens the existing new-project form with the size preselected; the form keeps `[data-new-project-form]`, `[data-settings-name]`, `[data-settings-rate]` and all other fields.
- **Card:** picture, name, length, format, changed date, storage size, menu. Click opens (`data-manager-open`), menu items carry `data-manager-rename`, `-duplicate`, `-delete` and versions as `attrs`. **Check** whether `GET /projects` delivers a picture; if not, the open project uses its stage picture and others the first asset's poster URL, else a drawing in the project's aspect ratio.
- **Versions** become a dialog `[data-manager-versions]` with `[data-version-restore]`, opened from card menu, project popover and palette.
- **Empty project** (project without clips): inside the viewer three ways in: upload, from files, storyboard. It replaces `[data-preview-empty]`'s content through `P.renderPreviewEmpty`'s existing host; storyboard only when `[data-plan-switch]` is visible.
- **`renderEmptyProject`:** no longer touches the stage; keeps clearing the timeline, `vs-without-project`, disabled actions, `renderAssets`, `renderEffectsLibrary`.
- Camera import dialogs keep their attributes and get the dialog style; they must work while `start` is active.

**Dialogs of this task:** project settings, new project, rename, duplicate, versions, delete confirmation (shell), camera import (project choice, new, cancel).

**Traps:** `openFirstProject` 241 and `leaveDeletedProject` 227 decide the next workspace: with a project `edit`, without `start`. `loadProject` returns to `edit` through `P.onProject`. Read-only: open and versions list usable, all else disabled. `Time().rescaleFits(…)`, `rateChangeLimit` and `Time().frameAtRate(…)` stay literally in `-projects` (NT:396). Feature disabled: the page shows the calm empty state with a disabled button.

**Tests:** `(?i)(TestVideoStudioRate|TestVideoStudioOpenProject|TestDesktopCamera)` Node parts.

**Acceptance:** no project: start page at once, button hit-testable at 1280x800 and 1910x760; two clicks from there to an open 9:16 project; with 40 projects search filters while typing; duplicate, rename, delete, restore work; unsaved work is saved before a switch; Escape or Back returns to the former workspace.

**Commit:** `feat(video-studio): project gallery and guided empty project`

### R9 Phone and narrow windows

**Files:** `-phone`, `desktop-app-video-studio-phone.css`. After all regions. i18n `r9.json`.

**Reference:** `mock-phone.js`, `vs-pro-phone.css` with 650 instead of 640.

**Content**
- `P.openSheet(s, id)`, `P.closeSheet(s, { focus })`. Bar: Media, Titles, Effects, Clip, More, 56 px. Clip is disabled without a selection.
- Media, Titles and Effects show `.vs-library` as a sheet with that tab; Clip shows `.vs-inspector`; More is a sheet in `[data-layer]` with: scopes, range check, export frame, guides, loop, in, out, clear, marker, snap, magnetic, linked, add track, zoom fit, format, quality, shortcuts, redo.
- Sheet from below the picture to the bar; head 44 px with title and close; a swipe down of more than 70 px closes; Escape closes; focus goes to the bar button.
- Selecting a clip does **not** open the sheet on phones; the Clip button lights up. At 651 to 920 px the drawer opens as today (VS:680).
- Track heads 44 px; hit areas 40 px; meter, overview, jog, edge tabs, splitters hidden; search and filters are now visible in the sheet; pinch zooms the timeline.
- Colour, export, plan and start in one column (their CSS defines the content, this file only the frame).

**Traps:** `touch-action` on the timeline (`pan-x pan-y` with own pinch). Rotation or resize across 650 px closes the sheet and restores panel state. `setLibraryOpen`/`setInspectorOpen` are called by other modules (`-mask`:185, `-keyframes`:328, `-stage`:614): they must close the sheet in crop and mask mode. Opening the scopes at 650 px or less closes a sheet.

**Acceptance:** 390x844 and 650x900 in Standard and Fruity: picture height at least 145 and 16:9 within 2 px, timeline scroll area at least 90 px, no overflow in the BT list, every bar button and every More entry hit-testable; 24 s in view on opening; every action of section 3 reachable on a phone, except those marked "keyboard or mouse only".

**Commit:** `feat(video-studio): phone layout with bottom bar and sheets`

### Z1 Texts (docs-agent)

Merge the fragments, remove duplicates and unused new keys, translate into all 16 locales (never copy the English sentence), `_one` forms, transition words at most 13 characters. Then `TestTranslations…`, the per-feature locale tests, and a check that no `videoStudio.` key used in the code is missing. **Commit:** `feat(video-studio): translate the new interface`

### Z2 Contract, documentation, dead code

- `ui\js\desktop\apps\AGENTS.md`:3903-4555: interfaces of section 1, load order, breakpoints, fine tune rule removed, menu rule, held-pointer rule. Before committing check `git ls-files -v` for this file; in this checkout `AGENTS.md` files may be marked assume-unchanged.
- `documentation\video-studio.md`: workspaces, places of controls (lines 154-156 and 658 are already wrong today), JPEG and GIF import, keys `Ctrl+K`, `#`. Manuals de and en if they describe the app.
- Remove what is unused after the regions: `toggle-fine` branch and `fineOpen` (VS:650, 871), `add-media`, `[data-sticker]` branch (VS:821), `P.STICKERS` and `stickerSVG` (keep `sticker_*` names), dead CSS of INVENTORY 8, dead locale keys only after a search of all JS and Go files.

**Commits:** `docs(video-studio): describe the new interface`, `refactor(video-studio): drop unused controls and styles`

### Z3 Look in all themes and sizes

Screenshots of edit (video, title, audio, nothing, multi), colour, export, plan, start, palette, menu, dialog in 16 themes at 1440x776; Standard and Fruity also at 1920x1000, 1440x717, 1280x900, 1100x720, 860, 390. Check: text contrast at least 4.5:1, controls 3:1; no text under 11.5 px; no hit area under 28 px (40 on phones); nothing cut in de, el, hi, ja; focus ring visible everywhere; canvases follow the theme. Fix in the owning stylesheet. **Commit:** `style(video-studio): theme and size polish`

### Z4 Tests and bundle

BT and SRV changes of section 4, then the final set (4.3), `node scripts/build-ui-bundles.js`, `detect_changes`. **Commit:** `test(video-studio): cover the new interface`

---

## 3. Coverage

"kbd/mouse only" = today also only by key or gesture; it additionally becomes a palette command where it has no place.

### 3.1 `data-action`

| Control | Task | New place |
|---|---|---|
| project-menu | F2 | header, project button |
| rename-project, project-settings | F2 | project popover, palette, window menu |
| all-projects | F2, R8 | project popover, palette, window menu -> start page |
| new-project | R8 | start page, popover, palette, window menu |
| back-to-project, ws-edit (new) | F2 | header in start / phone |
| save, undo, redo | F2 | header |
| jobs | F2 | header, ring |
| shortcuts | F2 | palette footer, `?`, More sheet |
| palette (new) | F2 | header, Ctrl+K |
| toggle-library, toggle-inspector | F2, R9 | edge tabs; drawer button at 920 px or less; bar on phones; palette |
| close-inspector | F2, R3 | drawer head, scrim |
| inspector-size, clip-menu (new) | R3 | inspector head |
| export | F2, R6 | header |
| dismiss-notice | F2 | toast |
| upload, browse, open-voiceover | R1 | media panel; empty project (upload, browse) |
| media-view, new-folder, remove-unused | R1 | media bar |
| media-batch-add/-move/-remove/-clear | R1 | batch bar |
| add-title | R1 | titles tab |
| open-ai | R1 | AI tab |
| safe-guides | R2 | view menu, palette |
| export-frame | R2 | view menu, palette, More sheet |
| view-menu (new), fullscreen | R2 | monitor bar |
| before, split-view (new) | R5, R2 | monitor bar in colour, `#` |
| seek-start, step-back, play, step-forward, seek-end | R2 | transport |
| goto-time | R2 | time display |
| mark-in, mark-out | R2, R3 | transport; inspector without selection; export strip |
| clear-inout | R3 | inspector without selection, palette |
| loop, add-marker | R2 | transport |
| scopes, range-render | R2 | transport right |
| range-view, range-retry, range-close | R2 | range overlay |
| crop-mode | R3 | Picture > Crop |
| mask-mode | R3, R5 | Picture > Mix and mask; colour deck |
| fill-frame | R3 | Picture > Position |
| toggle-fine | R3, Z2 | removed, values always visible |
| transition-picker | R3 | Motion > Transition |
| apply-text | R3 | Text > status line |
| clip-split, clip-duplicate, clip-delete | R3, R4 | inspector more menu, timeline toolbar, clip menu |
| clip-label | R3 | Clip > Label, clip menu, multi-selection |
| clip-link, clip-detach, clip-reattach | R3 | Clip > Actions, clip menu |
| clip-disable | R3 | switch in the head, Clip > Actions, clip menu |
| clip-reverse, clip-freeze, clip-export-frame | R3 | Clip > Actions, clip menu |
| ramp-edit | R3 | Motion > Speed ramp |
| tool-select, tool-trim, tool-blade | R4 | timeline toolbar |
| split, duplicate, delete | R4 | timeline toolbar |
| track-menu, data-add-track (3) | R4 | timeline toolbar |
| snap, magnetic; linked (new) | R4 | timeline toolbar |
| zoom-in, zoom-out, zoom-fit, data-zoom | R4 | timeline toolbar |
| monitor-mute (new) | R4 | level meter |
| close-sheet (new) | R9 | sheet head |
| add-media, data-sticker | Z2 | dead, removed |

### 3.2 Tracks, source, plan

| Control | Task | New place |
|---|---|---|
| track: target | R4 | kind icon |
| track: mute, hide, solo, lock | R4 | second line of the head |
| track: menu (rename, remove, add above/below, height S/M/L) | R4 | head, right-click |
| source: to-start, step-back, play, step-forward, to-end | R2 | source transport |
| source: mark-in, mark-out, go-in, go-out, clear-marks | R2 | source strip and transport |
| source: insert, overwrite; data-source-drag picture, sound | R2 | source transport right |
| data-source-scrub | R2 | over the strip |
| plan: retry, stop, undo, redo, save | R7 | bottom bar |
| plan: replan, revise, voice-all | R7 | idea header |
| plan: add-scene | R7 | below the list |
| plan: voice | R7 | voice line of the scene |
| plan: up, down, add-after, remove, text-only | R7 | scene menu; drag for order |
| plan: add-character, remove-character | R7 | side panel Style |
| plan field title, narration.text | R7 | scene row |
| plan fields video_prompt, negative_prompt, generate_seconds, use_seconds, keyframe.source, keyframe.image_prompt, keyframe.asset_id, transition.kind/.type/.seconds | R7 | side panel Scene (row shows them as text) |
| plan fields style, music.prompt, clip_audio, audio.voice, character.name, character.description | R7 | side panel Style |
| create form, dictation, target length | R7 | board without a plan |

### 3.3 Inspector fields

| Field | New place (tab > section) |
|---|---|
| data-field start, duration, offset | Clip > Timing |
| speed, data-speed-keep | Clip > Speed; speed also in multi-selection |
| x, y, width, height, data-position (9), size, rotation, opacity, data-fit (2) | Picture > Position |
| data-crop l t r b, data-flip h v | Picture > Crop |
| data-blend, data-mask-set, data-mask-field (6), data-mask-invert | Picture > Mix and mask |
| data-fx-action add on reset remove lut-upload, data-fx-head, data-fx-grip, data-fx-param, data-fx-key-preset, data-fx-lut-file | Picture > Effects; colour ones also in Colour and in the deck |
| data-wheel (3), data-look (new) | Colour tab, colour deck and looks panel |
| data-anim-preset, data-anim-duration (in, out) | Motion > Animation |
| data-ramp-preset (5), data-ramp-keep | Motion > Speed ramp |
| data-transition, data-transition-duration | Motion > Transition |
| volume, fade_in, fade_out | Sound; volume line and fade grips on the clip |
| data-text-field, data-text-style (7), data-text-align (3), data-text-toggle (2) | Text |
| data-kf-action stopwatch, key, prev, next | diamond in the row; row menu |
| data-kf-action expand | timeline strip |
| data-marker-jump, data-marker-edit | inspector without selection |

All of this is R3 except `volume`/fades on the clip and `expand` (R4) and the deck (R5).

### 3.4 Other commands

| Control | Task | New place |
|---|---|---|
| data-tab (5 + transitions) | R1 | rail |
| data-filter, data-folder, data-media-sort, data-place-asset, data-sticker-id, data-effect-item | R1 | library |
| data-project-id | F2 | project popover |
| data-cancel-job, data-stop-watch | R6 | queue, jobs popover |
| data-modal-close, data-conflict (3) | F2 | dialogs |
| data-scope (3) | R2 | scopes dock |
| data-stage-mode (2) | R2 | monitor bar |
| data-canvas, data-preview-quality | R2 | monitor bar |
| data-overview-edge, data-trim | R4 | timeline |
| data-handle (4), data-crop-handle (8), data-mask-handle (10) | R2 | picture |
| data-manager-open, -rename, -duplicate, -delete, data-version-restore | R8 | start page, versions dialog |
| data-camera-project, -new, -cancel | R8 | camera dialog |

### 3.5 Dialogs, popovers, menus

| Surface | Task | New form |
|---|---|---|
| export | R6 | workspace |
| AI clip, voiceover | R6 | dialog, new style |
| go to timecode | R2 | dialog |
| paste attributes | F2 (style) | dialog, unchanged content (`-editing`) |
| folder create, rename media, move to folder | R1 | dialog |
| save conflict | F2 | dialog in the conflict host |
| project settings, new project, rename, duplicate, camera import | R8 | dialog |
| project manager; versions | R8 | start page; dialog |
| plan start, plan revise | R7 | dialog |
| popovers project, jobs, shortcuts | F2 | header popovers |
| marker popover | R4 | popover, unchanged content |
| clip menu (20) and label menu, gap menu (4) | F2 | `-menus` |
| track menu, marker menu (5) | R4 | same items |
| media, folder, blank menu | R1 | same items |
| add effect menu | R3 | same items |
| keyframe and ramp point menus | R4 (style) | same items and indexes |
| shell confirmations (recover draft, delete folder, remove media, delete track, frame rate, delete project, restore version) | unchanged | shell dialog |
| window menus Project and Edit | F2 | unchanged, plus workspaces |

### 3.6 Only by key, gesture or menu today

| Function | Additional way from now on |
|---|---|
| J/K/L, edit points, marker jumps, go to in/out, Q/W, nudge, Alt+K, Alt+Up/Down | palette commands (F2); keyframe jumps also in the row menu |
| select forward, delete gap, paste here, marker to playhead | menu as today; select forward and delete gap also palette |
| media rename, show in timeline, proxy, move, remove | inspector of the media item (R3) |
| title label, link, disable | Clip tab of titles (R3) |
| trim modes, slip, slide, all-track blade | kbd/mouse only; the context help line names them (R4) |
| Alt = unlinked | `linked` toggle (R4) |
| Ctrl+drop = insert | kbd/mouse only; the drop preview says which edit happens (R4) |
| wheel and slider resets | reset buttons in section heads and deck (R3, R5) |

---

## 4. Tests

### 4.1 Changes

| Test | Pins today | New | Task |
|---|---|---|---|
| NT:430 | order of 44 files | new order of 1.1 | F1 |
| BT:67, PBT:17-30, SRV:59-109, camera handoff:206-248, camera integration:28 | script and style lists | new lists; camera list without the five optional files | F1 |
| NT:136-166 | time button markup in VS | same strings in `-stage`; the trap check stays on VS | F1 |
| NT:330 | `data-action="goto-time"`, `"loop"` in VS | these two in `-stage`, the rest in VS | F1 |
| effects_library:42-46 | tab call, panel, host, accept list, `'shortcutEffectMove'` in VS | first four in `-library`, shortcut in `-layout`, rest in VS | F1 |
| effects_library:217-229 | `applyTransition` in `-stage` | `-fields`, also required before `-stage` | F1 |
| crop_handles:47, mask_handles:65, painter2d_picture:184, anim:167 | require `-stage` | require `-fields` before it; anim must still work with its small stub | F1 |
| transitions:135 | picker rules in `desktop-app-video-studio.css` | `desktop-app-video-studio-inspector.css`; the "gone" rules are checked in all ten files | F1 |
| voiceover_strings:16 | file list | add `-library`, `-export`, `-layout` | F1 |
| app_materials:691-719 | every stylesheet reads tokens | no change; new files must pass | F1 |
| effects_library:99 ff. (markup) | groups | plus `data-kind`; order unchanged | R1 |
| scopes:162-362 | dock and toggle markup | adapt only where markup changes; canvas sizes stay | R2 |
| effect_stack:465 | Effects between `[picture]` and `[animation]` | between `data-sec="blend"` and `data-sec="anim"` | R3 |
| effect_stack:466-491 | entry markup, count, outputs | unchanged; collapsed test uses the new key | R3 |
| anim:415-416 | order fx < in < out < ramp | unchanged; ramp is its own section | R3 |
| compositing:368-510, audit_features, transitions:174-306, keyframes:418 | control markup | unchanged | R3 |
| timeline and clip markup tests | clip attributes | media host holds a canvas | R4 |
| KBT:207, 287 | stopwatch click; toggle-fine | click `stopwatch` by JS when animated; `toggle-fine` lines removed; `P.setInspectorTab` before geometry | R4 |
| EBT:119-231, 294-374, 388-512 | effect and crop controls | open the Picture tab first (default for video) | R3 |
| EBT:634-711 | effects tab, double-click adds once | unchanged for looks; transitions use `[data-tab="transitions"]`; the look tile must be on screen at 1280x900 | R3 |
| ABT:39-73, 240-448 | animation and transition in the flat list | `P.setInspectorTab(s, 'motion')` first | R3 |
| ABT:150-196 | whole Picture section at 900x900 | each of the five tabs without sideways overflow, en/de/el | R3 |
| ABT:540, 663-673 | transitions in the effects tab; label widths | `[data-tab="transitions"]` | R3 |
| CBT:75-104, 157-175, 249 | mask, blend, crop | Picture tab; stopwatch by JS when animated | R3 |
| SBT:299 | toggle position | unchanged | R2 |
| SBT:408 | dock heights 132/132/96, phone library | 228 px wide beside the stage at 1280 and 900, timeline height equal before and after; 96 px high at 390; no library strip | R2 |
| PBT:174-177 | `library:true`, `pressed` | `library:false`, `aria-selected` of the Plan tab | R7 |
| PBT:205-224 | 390 px board | same measures; the switch is the Plan tab | R7 |
| launcher:18-150 | card in `.vs-preview-stage.vs-no-project` | card in `.vs-start`; line 98 without `add-media` | R8 |
| camera integration:72-92, 314-328 | play button, dialogs | play after the project opened; dialogs unchanged | R8 |
| BT:155-190 | toggles, resize, no saves | unchanged | Z4 |
| BT:166 | mat at least 720, panel at least 325 | `.vs-preview-stage` at least 720, mat at least 690, panel at least 325 (done in F2a) | F2 |
| BT:175 | `[data-tab="text"]` | unchanged | – |
| BT:191-215 | no overflow; seven actions hit-testable | unchanged above 650; at 390: goto-time, play, fullscreen and five `[data-sheet]`; for actions with several nodes the visible one | Z4 |
| BT:237-247 | library 248/224, label 180 | rail plus panel 240 at 1100 and 860; label 208 | Z4 |
| BT:250-275 | phone library strip | open the Media sheet, first card fully inside, add button clickable | Z4 |
| BT:277-295 | drawer at 390 | at 860: drawer, Tab wrap, Escape; at 390: Clip sheet, Escape | Z4 |
| BT:298-312 | export dialog makes the app inert | project settings dialog for inert; export form submit for the POST | Z4 |
| BT:345-372 | manager from popover; `[data-export-scope]` select; `.vs-facts` | start page; scope buttons `[data-export-scope="range"]`; facts unchanged | Z4 |
| BT:373-448 | range overlay, duplicate, delete, versions, list view | same attributes; menu opened first where an item moved into it | Z4 |
| BT:702 | label swatch | Clip tab first | Z4 |
| BT:971-981 | read-only | unchanged | – |
| SRV:158, 191-192 | first new-project; export submit | unchanged by design | Z4 |

### 4.2 Smallest set per task

Given in each task. Region tasks run Node tests only, plus their acceptance list in the harness. The main session runs one combined review after R1 to R8.

### 4.3 Final set (Z4)

```
go test ./ui -run "(?i)(VideoStudio|TestTranslations|TestVirtualDesktopFirstParty|TestDesktopAppMaterials|TestDesktopNativeFileInputs|TestDesktopDictation|TestDesktopEmail|TestShippedWebAssets|TestFrontend_JS|TestUIAvoids|TestDesktopCamera)" -timeout 30m
go test ./internal/server -run "(?i)(VideoStudioBrowser)" -timeout 30m
```

Then one full `Desktop.*Browser` run, because the loader bundle and shared CSS changed.

---

## 5. Risks and contradictions

| # | Point | Decision |
|---|---|---|
| 1 | The preview pin names the mat, DESIGN means the area | `.vs-preview-stage` is the area; BT:166 changes. At 1280x900 the picture itself is 700 px wide, not 720 |
| 2 | Splitting CSS changes the winner at equal specificity | F1 compares screenshots at four sizes in two themes before anything else is built |
| 3 | The mock hides Plan when unavailable; Colour must stay | `data-plan-switch` wraps only the Plan tab |
| 4 | Export size changes the project; the mock treats it as an export setting | Behaviour stays (A6), the form says so and undo works. An export-only size would need the server |
| 5 | Export file name has no API field | Download name only. If the name must also be on the server, that is a separate backend task |
| 6 | Size estimate is not the encoder's result | Always "about"; hidden for sound only below 1 MB |
| 7 | Contrast and saturation -100..100, stored 0..3 | Display mapping only; steps above 0 are 0.02 of the stored value, typed decimals reach the rest |
| 8 | Colour effect in the deck is the first one of the stack | Several `color` effects stay possible; the deck names the one it edits |
| 9 | Split comparison while playing doubles the render work | Runs while playing; pauses itself when two paints take over 10 ms on average |
| 10 | Look tiles use the nearest thumbnail, not the exact frame | Accepted; exact frames would need one decode per seek |
| 11 | Single click applies effects; a click used to do nothing | A mistaken click is one undo step. Touch: a tap applies, a long press drags |
| 12 | Selecting a clip on a phone no longer opens the inspector | Otherwise the sheet covers the timeline after each tap. This changes today's behaviour: name it when showing the result |
| 13 | Level meter is calculated, not measured | No clip detection is claimed; tooltip "Level from the waveforms" |
| 14 | `linked` off could desynchronise sound | It affects selecting and dragging only, exactly like Alt; speed and link commands ignore it |
| 15 | GIF import takes the first frame | Said in the upload notice; the server does not know animated images |
| 16 | JPEG from "From files" stays unavailable | The server reads that path itself; browser conversion is impossible there. Needs a backend change if wanted |
| 17 | `whenFree` can delay a render that code after it expects | `click` and `change` release the hold first; code that sets focus after an edit runs in one of the two |
| 18 | Ctrl+K may be used by the desktop shell or browser | A search of `ui\js\desktop\core` for a Ctrl+K handler found none; the handler prevents the browser default. F2 tests it in the real desktop |
| 19 | Zoom per project changes the opening zoom | Only after the user changed it; new projects open at 1, which BT and SRV need |
| 20 | Tooltips take the `title` away while shown | Put back on hide; a test that reads `title` during a hover would see none |
| 21 | Project pictures for the gallery may not exist on the server | R8 checks first; fallbacks are defined, no API change |
| 22 | Plan side panel hidden at 920 px in the mock | Not allowed, fields would be lost; drawer and sheet instead |
| 23 | Canvas memory with many clips | Only clips in the visible window have canvases; the map drops entries that were not drawn in the last render |
| 24 | Contract rules that change | Fine tune with `hidden`, phone library strip of 184 px, plan switch on its own row at 600 px: removed in Z2, together with the tests |
| 25 | Another session works in the main checkout | All work stays in the worktree; merge to `main` only after Z4 and the user's approval of the result |

### Definition of done

1. Section 3 has been ticked off line by line in the running app, by pointer and by keyboard.
2. All tests of 4.3 pass; the number of PASS lines is in the report.
3. For three sample projects the export request and the saved project JSON are the same before and after the rebuild when nothing is edited.
4. Every screenshot of Z3 has been looked at by the main session and compared with the mockup at the same size.
