# Code Studio stage 1: implementation plan

Paths are relative to `C:\disposable\code-studio-dream\wt\`; `cs/` = `ui/js/desktop/apps/code-studio/`. Verified by reading only: I ran no build and no test. Points marked **(check)** are not proven; the owner checks them first.

Facts that correct the brief:
- The registry has 14 skins plus Standard and Fruity (`theme-runtime.js:5-22`). Only Fruity and Minimal have light and dark; **Standard is dark only**.
- Global menu bar: Fruity, Amiga, Lollipop. It is off in the compact viewport (`global-menu-runtime.js:10`).
- Window buttons on the left: Fruity (absolute, `desktop-shell-overrides.css:188-213`) and Amiga (close gadget only, `desktop-theme-amiga.css:398-403`). I found no left-side rule in the other skins.
- There is no embed list. `ui/embed.go:15` serves the directory.

---

## 1. Title bar slot service

### 1.1 API
`ctx.setWindowTitlebarSlot(windowId, element | null, options) -> boolean`, added to `officeAppContext` (`menus-and-routing.js:744-749`).
- Options: `{ inlineMenus: true, aiButton: false }`. The menu host is `element.querySelector('[data-window-menu-host]')`, else the wrapper.
- Returns `false` when the window or title bar does not exist. The app then uses its own bar (needed: `desktop_code_studio_repair_browser_test.go` renders into a bare host).

New file `ui/js/desktop/core/window-titlebar-slot.js`, listed in `desktopMainParts` right before `window-interactions-runtime.js` (`build-ui-bundles.js:45`):
- `TITLEBAR_CONTROLS = 'button, input, select, textarea, a[href], [role="button"], [contenteditable], .vd-window-menu-popover, [data-titlebar-nodrag]'`
- `isTitlebarControl(target)`
- `windowMenuHost(windowId)`: the slot's menu host with `inlineMenus`, else the title bar
- `setWindowTitlebarSlot(...)`: record on the window item: `win.titlebarSlot = { wrapper, element, menuHost, inlineMenus, aiButton }`

Mount: `<div class="vd-window-titlebar-slot">` goes **between** `.vd-window-title-group` and `.vd-window-actions` (markup `window-shell-runtime.js:1880-1891`). Tab order then matches the picture. It must not be the first child, because Fruity styles `> div:first-child` (`desktop-base.css:952-984`). Classes on the window: `has-titlebar-slot`, plus `slot-no-ai` when `aiButton:false`.

Replacing or removing: first move an existing `.vd-window-menubar` to the new host, then drop the old wrapper, then call `renderWindowMenus(windowId)`.

### 1.2 Changes in existing functions
| Place | Change |
|---|---|
| `menus-and-routing.js:1466-1470` `renderWindowMenus` | insert the nav into `windowMenuHost(windowId)`; keep the `has-window-menu` toggle at 1457 (tests and logic use it) |
| `global-menu-runtime.js:36` | return the bar with `windowMenuHost(previous.id).appendChild(old)` |
| `window-interactions-runtime.js:384, 444, 583` | use `isTitlebarControl(event.target)`; without this, `setPointerCapture` at 397/590 swallows clicks on non-button controls |
| `window-interactions-runtime.js:448` | `wireLongPress(bar, cb, { ignore: isTitlebarControl })` |
| `desktop-foundation.js:901` `wireLongPress` | `if (options.ignore && options.ignore(event.target)) return;`. A long press otherwise suppresses the next click (939-944) |
| `menus-and-routing.js:1389` | offer the `ai-context` item also when `titlebarSlot.aiButton === false`, so hiding the button loses nothing |
| `desktop-foundation.js:813-815` | remove `'code-studio'` from the wide-window list; on phones it becomes force-maximised like other apps |

Unchanged on purpose:
- Taskbar and global app name use `win.title`.
- `.vd-window-title` and `.vd-window-subtitle` stay in the DOM and are only visually hidden, so `workspaceUpdateWindowTitle` (`workspace.js:133`) keeps working.
- Right click on empty deck space opens the window menu (20-29). Deck controls with their own menu call `preventDefault()`.

**Lifetime:** `closeWindow` clears menus (949), then removes the element; `registerWindowCleanup` (1012) drops the record. A second `render()` on the same window replaces the slot. Session restore needs nothing: `openApp` renders the app again (1919) and Code Studio sets the slot synchronously at the start of `render()`, before the container wait.

**Interaction:** empty deck space drags, double-clicks to maximise and swipes down to close on touch. Snap (501/537) and maximise (647-682) are untouched. The deck always leaves at least 24 px of free space on each side of the command center.

### 1.3 CSS
New `ui/css/desktop-window-titlebar-slot.css`, after `desktop-materials-minimal.css` and before `desktop-cursors.css` (`build-ui-bundles.js:385-386`).

Selector base: `.desktop-body[data-theme] .vd-window.has-titlebar-slot:not(.no-titlebar)`. On the title bar that is specificity 0,6,0, equal to the strongest skin rules (Amiga 389, Minimal 873); the later file wins.
- **Window rows:** `grid-template-rows: var(--vd-titlebar-slot-height) minmax(0,1fr) !important`. `!important` is needed against `desktop-chrome.css:895`.
- **Title bar:** `display:flex; align-items:center; gap:0; margin:0; padding:0 8px 0 0; height` and `min-height: var(--vd-titlebar-slot-height); border-bottom:0; box-shadow:none; container-type:normal; background: var(--vd-titlebar-slot-bg, var(--vd-mat-canvas-color))`. Flex makes every skin's grid rows irrelevant (Amiga 365-392, Crazy 269-271, Lollipop 428, Orbit 229, Cyberpunk 325). Fruity's `padding: 0 14px !important` (shell-overrides 217) needs `!important` here too.
- **Fixed heights to beat:** Electronic Dreams 66/94/76/108 px plus 24 px bottom padding (116-136).
- **Decorations:** `::before, ::after { content:none }` on slotted bars (Black Gloss 303, Cyberpunk sweep, Dream strips, Slime bubbles, Lollipop hairline 414, Fruity hairline).
- **Order:** slot 1, actions 2. Fruity actions `order:0; position:static !important; transform:none !important; top:auto !important`, no 78 px lane. Amiga: close 0, slot 1, other gadgets 2.
- **Title group:** absolute, 1 px, `clip-path: inset(50%)`, `pointer-events:none`.
- **Menu bar in the slot:** `grid-row:auto; border:0; background:none; box-shadow:none; padding:0; height:auto; overflow:visible`.
- **Global menus:** `desktop-chrome.css:992` uses a child selector, so add `[data-global-menus="true"] .vd-window-titlebar-slot .vd-window-menubar { display:none }`.
- **Height token:** 44 px; coarse pointer 48 px; compact viewport 52 px. In compact hide the maximise button **(check: whether mobile mode already does)**.

### 1.4 Guards that stay green
Everything is opt-in, so these stay unchanged: `desktop_window_menu_test.go:94-143`, `desktop_fruity_theme_test.go`, `desktop_windows_xp_browser_test.go`, `desktop_sculpted_themes_browser_test.go`, `desktop_theme_orbit_browser_test.go`, `desktop_writer_shell_test.go`, `desktop_sheets_shell_test.go`, `desktop_theme_layering_test.go`, `desktop_window_manager_test.go`.

---

## 2. Layout engine

### 2.1 State
```js
instance.layout = {
  v: 2, layout: 'code',
  layouts: {
    code:   { left:{open:true, view:'files', size:264}, right:{open:true, view:'aura', size:348},  bottom:{open:true, view:'terminal', size:214} },
    debug:  { left:{open:true, view:'debug', size:304}, right:{open:false,view:'aura', size:348},  bottom:{open:true, view:'debug-console', size:214} },
    review: { left:{open:true, view:'git',   size:304}, right:{open:false,view:'aura', size:348},  bottom:{open:true, view:'git-history', size:232} }
  },
  sections: { outline:true, timeline:false },
  overlay: { left:false, right:false },   // transient, never saved
  scene: ''                               // 'start' | '' transient
}
```
- A wanted view that is not registered resolves to the first available view of the dock, but **the wish stays stored**. Stage 5 then works without a migration.
- Limits: left 200-520, right 280-640, bottom 120 to 70 % of the height, editor at least 320 px. `fit()` shrinks right, then left; it never writes the shrunk size back.
- Right dock default: open only if the first measured width is at least 1180 px.

`layout-model.js` (UMD, `window.CodeStudioLayoutModel`): `BREAK_RIGHT=900`, `BREAK_SIDES=640`, `LIMITS`, `defaults(width)`, `sanitize(raw)`, `migrate(v1, previewPrefs, width)`, `resolveView(model, dock, availableIds)`, `show(model, dock, view)`, `hide`, `toggle`, `setSize`, `fit(model, width, height)`, `mode(width)`.

### 2.2 Persistence
- New key `aurago.codeStudio.state.v2`: the layout object plus all v1 fields that stay (openTabs, activeTabIndex, recentFiles, split, editorFontSize with editorZoomExplicit).
- Read v2; if missing, migrate v1. **Never delete or write v1**, so going back to an old build works.
- `aurago.codeStudio.workspaceSessions.v1` and `workspaceSaveSession`/`workspaceApplySession` (`workspace.js:107`) stay exactly as they are. Docks and sizes are per browser, tabs per workspace. Keep the remote rule of `saveState` (`core.js:555-572`): a remote workspace must not overwrite the local tab list.
- Migration: `sidebarVisible/Width` to `code.left`; `sidebarView:'outline'` to `files` plus `sections.outline`; `panelVisible ?? terminalVisible`, `activePanel`, `terminalHeight` to `code.bottom`; preview `width` to `code.right.size`. Font size: keep only with `editorZoomExplicit`, or if the value is neither 11 nor 12 (`core.js:4,7,520-523`); otherwise the new default 13.

### 2.3 DOM and hosts
```
.code-studio[data-code-studio]
  [.cs-deck]                          only when the slot returned false
  .cs-ws-banner[data-ws-banner]
  .cs-body
    nav.cs-rail[data-activity-bar]    buttons keep data-activity="<viewId>"
    aside.cs-dock[data-dock=left] | .cs-resize[data-dock-resize=left]
    div.cs-center: main.cs-editor-isle (tabs, crumbs, editor, find) | .cs-resize | section.cs-dock[data-dock=bottom]
    .cs-resize | aside.cs-dock[data-dock=right]
  footer[data-statusbar]
  button[data-zen-exit]
```
Each view gets `<section class="cs-view" data-view="id" hidden>`, created once, **never moved, never re-created**. Hidden means `display:none`. Moving the preview iframe reloads it; reopening xterm loses the screen.

Keep the old hooks as attributes on the new hosts: `data-search`, `data-git-panel`, `data-agent-panel`, `data-html-preview`, `data-terminal`, `data-problems-panel`, `data-output-panel`, `data-tabs`, `data-editor`, `data-breadcrumbs`, `data-find-widget`. `shellPart()` (`core.js:2266-2301`) and most ported code then keep working.

### 2.4 Behaviour
- **Container queries** own the geometry: below 900 px the right dock is `position:absolute` over the center, below 640 px the left one too. A `ResizeObserver` with the model constants only drives behaviour: overlay state, close on outside press, Escape, and after a file was opened. One Go test checks that the CSS numbers equal the constants.
- **Resizers:** `role="separator"`, `tabindex=0`, `aria-valuenow/min/max`, arrows 16 px, Shift+arrows 64 px, Home/End limits, Enter or double click resets. Template: `wirePreviewResize` (`preview.js:631`). During a drag the preview iframe gets `pointer-events:none`.
- **Layout switch:** a segment is shown only if it has a purpose now. "Debug" stays hidden until a view with id `debug` is registered; `applyLayout('debug')` works anyway.

### 2.5 Hooks
- `createInstance` (20-123): replace the visibility fields with `layout`, add `views: Map`, `events: Map`, `deck: null`. Add **read-only getters** `sidebarVisible, panelVisible, activePanel, agentVisible, gitVisible, searchVisible` from the model, so ported code runs. Package I deletes the unused ones.
- `render` (577): mount deck, loadState, shell, then as today. Order after `prepareContainer` stays the same.
- `dispose` (626): each view's `dispose()`, close overlays, slot to `null`, observers through `disposers`.
- `on/emit` re-enter with `runWithInstance`. Emit points: `openFile` 1585, save queue 1748, `updateTabContent` (`editor.js:349`), `refreshGitStatus` (`git.js:269`), `setProblems` (`problems.js:62`), `workspaceActivate` (801), `updateEditorSettings` (`settings.js:39`), `sendAgentMessage` (`agent.js:166`), `focusRunTerminal` (2021).
- `refreshViews()` calls `update()` only for visible views.

---

## 3. Region by region

| Today | New | Moves / deleted |
|---|---|---|
| Toolbar `core.js:1016-1056` | deck. New file/folder/upload/refresh go to the Files header "+" and "..." menu; Insights becomes a command and an item in that menu | `renderToolbar` deleted. `[data-action="save"]` is the "ready" marker of `updatePolicyControls` (708): keep it on the deck root as a real, visually hidden save button |
| Menus 932-1014 | same menu ids, built from the command registry | `renderWindowMenus`, `studioMenuModel()` to `commands.js` |
| Search bar | left view `search`, replace row and grouped results always from `projectReplaceResultsMarkup` (`replace.js:307`) | second result renderer `search.js:52` deleted |
| Activity bar `sidebar.js:391-440` | rail from the registry; Home and Settings at the bottom | `renderActivityBar` deleted |
| Sidebar | view `files` with sections Outline and Timeline | `sidebar.js` replaced by `files-view.js`; tree loading `core.js:1416-1505` to `file-tree.js` |
| Outline replaces the tree | section; `toggleOutline` opens Files and focuses the section | `renderOutline` changes its host only |
| Tabs, crumbs | same behaviour, new look, crumb menus | `renderTabs` and context menu 1058-1165 to `tabs.js`; 1240-1280 to `breadcrumbs.js` |
| Bottom panel | bottom dock. `references` stays a dynamic view (`lsp-actions.js:619`) | `PANEL_VIEWS`, panel resize deleted; `appendOutput` (500 lines) to `output.js` |
| Terminal tabs | list on the right, 190 px; hidden with one session or below 640 px | head of `renderTerminal` rewritten, screen host kept |
| Agent, preview | right views `aura`, `preview` | `toggleAgentPanel` becomes a `showView`; preview's own column resize and `applyPreviewWidth` deleted, viewport presets stay |
| Git right | left view `git`, `git-history` as bottom view | the "close agent at 840 px" rule (`git.js:248`) deleted |
| Status bar 1290-1347 | status items | to `status.js`; the workspace chip stays the first item (`workspace.js:166`) |
| Palette | command center popover, no backdrop blur | `command-palette.js` rewritten, moved inside the closure before `shortcuts.js`; `window.CodeStudioCommandPalette {open, close, toggle, refresh}` stays |
| Settings dialog | editor kind `settings` | `openEditorSettings` opens the tab, dialog deleted |
| Zen | hides rail, docks, status and the deck's groups; exit button and Escape chain stay | |
| Empty state | start page (`scene:'start'`): docks hidden until the user opens one; also as editor kind `start` through Home | |

**Easy to lose, each owner ticks these off:**
1. Read-only mode disables per id (`policyDisables`) and on the live switch; "network off", "idle until" and container wait texts.
2. Drafts and scroll: `agentDraft`, commit message, Git scroll, tree focus after a re-render.
3. Tree: lazy folders, full keyboard path, drop upload into the hovered folder, `data-file-path`. Today a double click navigates **into** a folder and search runs below `currentPath`. New: double click only toggles; "Show only this folder" in the context menu sets the scope, with a visible chip and a way back.
4. Tabs: pin, reopen, tab picker, close saved, drag order, unsaved confirm; `renderTabs` causes one mutation for 20 edits (tested).
5. Terminal: stop sends Ctrl+C, a run reuses the busy-free session, reconnect after a container restart. It connects at first show or first run.
6. Preview: sandbox without `allow-same-origin`, the source and origin check (515), follow mode, eye button.
7. SSH: banner with retry countdown, trust dialog, sessions per workspace, "no Git here".
8. Logout participant, before-close confirm, email export, desktop file drops, the `CodeStudioApp` API (`shortcuts.js:388-411`), and `openPath(path, true, id)` from `window-shell-runtime.js:1745`.
9. WasBas run, format and outline. LSP status item and quick-fix key.

---

## 4. Files

### 4.1 JS, bundle order (`build-ui-bundles.js:264-306`)
Constants live in the file that opens the closure or in files listed before their first use (TDZ).

| # | File | Responsibility, exports |
|---|---|---|
| 1 | `core.js` | closure, instances, api, state, render/dispose, open/close/save, run |
| 2 | `extensions.js` | everything from CONTRACTS except layout: `registerCommand, runCommand, registerEditorExtension, reconfigureEditorExtension, registerEditorKind, openEditorKind, registerStatusItem, registerStartSection, on, emit`; the view table |
| 3 | `icons.js` | `CS_ICONS`, `csIcon`, `fileBadge` (paths from `mock/parts.js` line 1) |
| 4 | `layout-model.js` | UMD, section 2.1 |
| 5 | `overlays.js` | `openPopover(anchor, content, {placement, onClose})`, `openMenu(anchor, items)`, `closeOverlays(windowId)`; body-mounted, focus return, Escape |
| 6 | `layout.js` | `shellMarkup, renderShell, registerView, showView, hideDock, toggleDock, activeView, refreshViews, applyLayout, currentLayout` |
| 7 | `theme-tokens.js` | `COLOR_THEMES, applyColorTheme(id, {preview}), resolveColor(varName), terminalTheme(), studioHighlight(cm), watchStudioTheme()` |
| 8 | `deck.js` | `mountDeck, renderDeck, deckPart`, run control, menu button |
| 9 | `tabs.js`, `breadcrumbs.js`, `file-tree.js`, `files-view.js`, `outline.js`, `timeline.js` | |
| 10 | `editor.js`, `terminal.js`, `output.js` (was `panel.js`), `problems.js`, `find.js` | |
| 11 | `search.js`, `replace.js`, `agent.js`, the four `git*.js`, `panels.js` | |
| 12 | `settings.js` (model), `settings-view.js`, `format.js` | |
| 13 | `workspace-model.js`, `workspace.js`, `workspace-connect.js` (859-1540 cut out) | |
| 14 | `lsp*.js`, `preview-model.js`, `preview.js` | |
| 15 | `run-entries.js` (UMD `detectRunEntries({files, packageJson, makefile})`), `project-index.js` (`projectFiles()`), `status.js`, `start.js` | |
| 16 | `commands.js`, `command-palette-model.js` (UMD: `parseQuery, fuzzy, group`), `command-palette.js`, `shortcuts.js` (closes the closure) | |

`core.js` must keep these, because Node and Go tests cut slices out of the source: `isLiveInstance` to `runAsyncStep`, `saveAllFiles` followed by `mutatePath`, `canWrite` followed by `policyDisables`, `editorValue` followed by `activeTab` (`scripts/test-desktop-session-adapters.mjs:38-43`); `languageForPath`, `runCommandFor`, `runCurrentFile` followed by `toggleSidebar` (now one line: `toggleDock('left')`); the `AuraDesktopEmail` attach; `openFileFromDialog`; the byte-size strings. Target below 1,500 lines; it stays on the allow-list (`desktop_js_line_budget_test.go:25`). Remove `workspace.js` (47) from the list once it is below 1,100.

### 4.2 CSS
Registered in one place: `module-loader.js:408`. Package B registers all files at once: `code-studio.css` (tokens, shared classes, layout, overlays, `.cs-empty`, `.cs-modal*`, `.cs-context-menu`), `-deck`, `-files`, `-search`, `-git`, `-editor` (editor, find, LSP), `-chrome` (tabs, crumbs, status), `-panel` (terminal, problems, output), `-aura`, `-preview`, `-palette`, `-start`, `-settings`, `-workspace`. Area files must not depend on load order.

**Guard:** `TestDesktopAppMaterialsAdoptedByApps` (`desktop_app_materials_test.go:691`) requires `--vd-mat-` in every app stylesheet. Add a map `desktopAppMaterialsViaTokens`: area file to `code-studio.css`. The test then demands `var(--cs-` in the area file and `--vd-mat-` in the token file. Do not use the exempt list; its reason would be false.

Drop `hljs-github-dark.min.css` from Code Studio and style `.hljs-*` in Aura from `--cs-syn-*`. Two other apps still load the file (372, 919), so its exempt entry stays valid.

---

## 5. Theme mapping

**Put all `--cs-*` tokens on `.desktop-body`** instead of on five selectors. Deck, app and body-mounted overlays inherit the same values. `--vd-mat-*` are defined on the same element, so they resolve there. Colour theme and density become `data-cs-colors` and `data-cs-density` on `body` (settings are shared between windows already); the last `dispose` removes them.

Required first: delete `.code-studio` and lines 130-141 from the `!important` bridge (`desktop-app-common.css:115-186`), otherwise it overwrites `--cs-text` and `--cs-muted` inside the app but not in the deck. Also remove the three Code Studio entries at 54-56 (forced blur) and `.code-studio-toolbar` at 32, plus the blur in `desktop-shell-overrides.css:170`.

Keep the old names as aliases until package I (`--cs-bg: var(--cs-canvas)`, `--cs-panel: var(--cs-isle)`, `--cs-border: var(--cs-line)` ...); 459 lines use them. `learnings.css` reads `--cs-*` too, so the names it uses stay for good.

### 5.1 Surfaces (`x` = `var(--vd-mat-x-color)`; these variants are opaque)
| Theme | canvas | isle | raise | raise-2 |
|---|---|---|---|---|
| Standard | #0c0f14 | #141920 | #1a2029 | #212934 |
| default dark (`data-scheme="dark"`): Dimension, Giger, Fruity dark | well | canvas | card | btn |
| Cyberpunk, Electronic Dreams, Green Slime, Orbit, Minimal dark | well | canvas | card | selected |
| Black Gloss | well | canvas | card | btn + 6 % white |
| Crazy | well | canvas | bar | 60 % btn in bar |
| Organic | well | canvas | bar | card |
| default light: Amiga, Lollipop | canvas | field | well | bar |
| Fruity light | side | field | bar | side |
| Minimal light | well | field | bar | selected |
| Voxel World | side | field | canvas | bar |
| Windows XP | canvas | field | bar | side |

Never use `--vd-mat-selected` for row selection in Fruity, Amiga, Voxel or XP: there it is the accent itself.

### 5.2 Other tokens
- `--cs-text: var(--vd-text)`, `--cs-muted: var(--vd-theme-muted)`, `--cs-soft: color-mix(in srgb, var(--cs-text) 78%, var(--cs-muted))`, `--cs-faint`: 60 % muted in isle. Standard uses the spec literals.
- `--cs-line: var(--vd-mat-divider)`, `--cs-line-2`: 16 % text in transparent.
- `--cs-accent: var(--vd-accent)`. Primary button: `--vd-mat-primary-color` with `--vd-mat-primary-text` (contrast-tested pair). The five skins that set `--cs-accent-contrast` on `.code-studio` keep that line; the token file repeats the value on the body.
- `--cs-ai`, states and syntax: spec values, light set under `[data-scheme="light"]`. AI is a constant, not the skin's `accent-2`.
- `--cs-radius`: 0 Amiga, Cyberpunk, Voxel; 3 XP; 8 Minimal, Orbit, Electronic Dreams; 10 otherwise. Do not read `--vd-theme-radius-panel`: Green Slime's value has four parts and breaks `calc()`.
- `--cs-ui-font: var(--vd-font-ui)`; code font `'Geist Mono','JetBrains Mono','Cascadia Code',...` (both already shipped in `ui/fonts`).
- `--vd-titlebar-slot-bg: var(--cs-canvas)` on `.vd-window[data-app-id="code-studio"]`.

Text is guaranteed 4.5:1 on all material surfaces, muted only on canvas, bar, side and card (`desktop_app_materials_test.go:56-61`). Add one table test for text, soft and muted on isle, raise and raise-2 over all variants, reusing `desktopMaterialVariants`.

### 5.3 Editor, terminal, colour themes
- **CodeMirror:** the vendor entry exports neither `HighlightStyle` nor `tags`. Add both in `scripts/codemirror-entry.js` (61-78, plus `@lezer/highlight`, which is installed only as a transitive package: add it to devDependencies), rebuild with `npm run build:codemirror`, remove no export. One `HighlightStyle` with `color:'var(--cs-syn-keyword)'` serves every scheme and theme; only the dark flag still switches. Keep `usesLightEditorTheme()` and the observer with `data-scheme` in `editor.js` (`desktop_theme_registry_test.go:422-441`).
- **Terminal:** `Terminal` is created without a theme (`terminal.js:169`). xterm needs plain colours, but a custom property returns `color-mix(...)` as text. `resolveColor()` sets the variable as `color` on a hidden probe and reads one canvas pixel, giving `#rrggbb`. Update all open sessions through `term.options.theme` on scheme, theme, accent and colour-theme changes.
- **ANSI:** red, green, yellow, blue from danger, success, warning, info; cyan from type; magenta `#c792ea`/`#8b4fc0`; black and white from raise-2 and soft; bright = 25 % toward text.
- **Colour themes** swap only `--cs-syn-*`, each with a dark and a light set, because surfaces follow the desktop. Preview writes the attribute only; Escape restores it.

---

## 6. Work packages

Rules for all:
- Makers write code, the test-agent runs tests, one combined review per batch.
- GitNexus `impact` before changing existing functions, `detect_changes` before each commit. Go cache on D:. Stop only own processes.
- **A and B create all files and every registration.** Later packages never touch `core.js`, `build-ui-bundles.js`, `module-loader.js` or `ui/lang`.
- Later packages work in their own local worktrees from B's commit; the main session merges. Generated bundles: take either side, then rebuild.
- Strings: English fallback in `tr()`, plus one file per package `C:\disposable\code-studio-dream\i18n\<package>.json` with 16 languages (German "du"; tests reject "Sie/Ihre"). Package I merges them.
- Checks per package: bundle builds, own Node tests, own browser test, screenshots at 1600x1000, 1000x700 and 390x844 in Standard, Fruity light, Amiga and Crazy.

```
A (slot) ----+
             +--> C D E F G H K (parallel) --> I (finish)
B (base) ----+
```

**A. Title bar slot.** Owns the new slot JS and CSS, the shell edits of 1.2, the bridge edits of section 5, and the shell bundle lists.
Accept: a dummy app element works in Standard, Fruity, Amiga, Electronic Dreams and Lollipop, plus compact viewport: one row, buttons on their native side and clickable, drag, double click, long press only on empty space, menus open below the bar, global bar takes and returns the menus, `null` restores the old bar pixel for pixel, no change for a window without a slot.
Tests: new `desktop_titlebar_slot_browser_test.go`; adapt the mobile and theme-consistency tests (section 7).

**B. Base.** Owns `core.js`, `extensions.js`, `icons.js`, `layout-model.js`, `layout.js`, `overlays.js`, `deck.js`, `theme-tokens.js`, `code-studio.css`, `-deck.css`, both bundle lists, `module-loader.js`, the CodeMirror entry and bundle. Moves the functions of section 3 mechanically, splits the CSS by region, and registers every existing region as a view with its old inner look. Uses the fallback bar until A lands.
Out: all contract functions, shared classes, tokens, icons.
Accept: every existing feature reachable; layouts, resize by mouse and keyboard, reload keeps the arrangement; v1 migrates; SSH switch keeps tabs per workspace; two windows stay independent.
Tests: `layout-model.test.cjs`, `code_studio_tokens_test.go`, `code_studio_surface_browser_test.go` (docks, resize, reload, 900 and 640 px).

| Package | Owns | Accept |
|---|---|---|
| **C Files** | `file-tree, files-view, outline, timeline`, `-files.css` | 24 px rows, guides, Git colours, hover actions also by keyboard, sections. Timeline shows commits of the active file (`gitLog`) and saves of this session; hidden without either |
| **D Search and Git** | `search, replace, git*.js`, `-search.css`, `-git.css` | groups by file with counts, replace preview, works at 200 px width; commit, stage, stash, branch, sync as before; history as bottom view |
| **E Editor chrome** | `tabs, breadcrumbs, editor, find, status, panels, lsp*`, `-editor.css`, `-chrome.css` | tab strip with eye, split, "..." and `data-export-host`; crumb menus; split divider by keyboard; syntax colours in both schemes |
| **F Bottom dock** | `terminal, output, problems`, `-panel.css` | list, theme colours change live, resize fits, dock closed and reopened keeps the screen, no 0-column fit |
| **G Right dock** | `agent, preview, preview-model, workspace, workspace-connect`, `-aura.css`, `-preview.css`, `-workspace.css` | nothing clipped from 280 px; draft kept; iframe not reloaded by switching views or layouts; connect dialog in new style |
| **H Command center** | `commands, command-palette*, shortcuts, project-index`, `-palette.css` | all prefixes, groups, last row asks Aura, Ctrl+Enter to the side, IME safe, `?` sheet generated from the registry |
| **K Start and settings** | `start, run-entries, settings, settings-view, format`, `-start.css`, `-settings.css` | headline from real data, empty sections absent, colour theme preview, settings search, density |

**I. Finish.** Merge, strings, delete aliases, unused getters and dead CSS, adapt the remaining tests, update `ui/js/desktop/apps/AGENTS.md` 6060-6240 and 7898-7931 and `ui/AGENTS.md`, screenshots in all 16 themes plus the two extra schemes, combined review.

---

## 7. Existing tests

| Test | Action | Why |
|---|---|---|
| `desktop_layout_test.go:112-131` agent column | replace with "right view never clipped at 280 px" | asserts the old flex rules |
| `desktop_theme_consistency_test.go:37, 122-123` | adapt: `--cs-isle` from `--vd-mat-canvas-color`, bridge no longer lists Code Studio | tokens moved |
| `desktop_fruity_contrast_test.go:60, 198-204` | adapt the CSS part; keep the `usesLightEditorTheme` markers | `defaultHighlightStyle` and old aliases gone |
| `code_studio_assets_test.go:112-126` | extend with `HighlightStyle`, `tags` | new exports |
| `desktop_window_menu_test.go:293-343` | adapt to `commands.js` | function moved, zoom ids stay |
| `code_studio_status_search_test.go` | adapt: read `status.js` | `renderStatus` moved |
| `code_studio_empty_state_test.go` | adapt: `output.js` instead of `panel.js` | file renamed |
| `desktop_code_studio_cursor_i18n_test.go` | adapt: read the joined source instead of `core.js` | cursor string moves to `status.js` |
| `desktop_code_studio_shell_i18n_test.go` | adapt: zen string in `layout.js` | moved |
| `desktop_code_studio_test.go:13-223` | keep the run and terminal slices; adapt markers of moved functions | |
| `desktop_mobile_layout_test.go:178-199` | adapt: only `nasscad` is wide | decision 2 below |
| `desktop_mobile_browser_test.go:50, 93-159, 337` | adapt: Code Studio is not wide; replace the scrolling assertion with "no horizontal scroll, docks overlay" | |
| `desktop_mobile_regression_browser_test.go:121-130` | replace the same way | |
| `desktop_code_studio_browser_test.go:326-464` | adapt: Git in the left dock, default size 13, `[data-action="run"]` in the window instead of the root | |
| `desktop_code_studio_repair_browser_test.go` | adapt: save marker lookup in the window; backdrop class; width test at 600 px | the bare-host case stays and proves the fallback bar |
| `desktop_code_studio_ide_browser_test.go` | adapt: bottom tabs from the registry, outline as section | |
| preview, workspace, tabs browser tests | adapt bounds and selectors only | hooks stay |
| `desktop_app_materials_test.go` | extend (4.2) | area files |
| `desktop_js_line_budget_test.go` | drop `workspace.js` | shrinks |
| Must pass unchanged | `test-desktop-session-adapters.mjs`, `test-desktop-email-adapters.mjs`, `test-code-studio-replace.mjs`, `run-command`, `outline-wasbas`, `workspace-model`, `preview-model`, `lsp-*` tests, `desktop_theme_layering_test.go`, `desktop_email_test.go`, `desktop_mobile_layout_test.go:298` | |

One shared browser helper `csWindow()` (window element) replaces lookups below `[data-code-studio]` for deck controls.

---

## 8. Decisions and risks

**Decisions**
1. **Debug button and Debug segment** stay hidden until stage 5. "No buttons without function" outranks the mock.
2. **Phones:** Code Studio leaves the wide-window list. Overlay docks replace sideways scrolling.
3. **Deck order of collapse** (container query on the deck): below 1180 px the layout switch becomes one button; below 1000 px the dock toggles move into it; below 900 px menus become one button; below 640 px only menu button, command center and run remain, everything else is in the menu button. That button uses `studioMenuModel()`, not the shell's nav, and is hidden while a global menu bar is active.
4. **Run control:** entries are "Current file" plus `package.json` scripts, Makefile targets, `go run .`, `cargo run`, found by `detectRunEntries`. They run in the terminal. Script and target names that do not match `[A-Za-z0-9:._-]+` are left out, because the name goes into a shell line. Stage 4 replaces the source, not the control.
5. **Ctrl+P file list:** through the existing exec endpoint with `args` (`git ls-files -co --exclude-standard -z`, else `find`), at most 20,000 entries, cached per workspace, refreshed on file and Git events. In read-only mode exec is refused: use folders already loaded, open and recent files, and say so in the footer. **(check: output limit of exec; mark a cut list as partial.)**
6. **`#` project symbols:** `workspace/symbol` through `lspRequest` when a language server runs; otherwise one honest line that names the reason.
7. **TODOs on the start page:** one project search per workspace, at most 200 hits, first 6 shown.
8. **Email export** sits in the tab strip (`data-export-host`); the selector in `core.js:583` changes, the call stays there.
9. **Right dock** is open by default only from 1180 px, so the default 1280 px window matches the mock and small windows keep their code width.
10. **Agent button in the title bar** is hidden for Code Studio (the Aura view replaces it) and stays in the window menu.

**Risks**
| Risk | Handling |
|---|---|
| B is large and blocks seven packages | B moves code without redesign. The main session reviews B alone before the others start |
| A skin still paints the slotted bar | A's acceptance covers the four worst skins; I looks at all themes, especially glyph contrast of XP and Slime buttons on the new canvas |
| Async code writes into the wrong window | every event and view callback goes through `bindInstance`; the two-window test stays |
| Deck is outside the root | focus guard `shortcuts.js:27`, `updatePolicyControls` and `shellPart` must know `state.deck`; B adds `studioPart()` which looks in root and deck |
| Overlays above the title bar or behind modals | overlays are body-mounted with `--vd-z-context-menu` and `--vd-z-modal`; no `position:fixed` inside the deck |
| Hidden terminal measures 0 columns | `refitTerminal` (117) asks `activeView('bottom')==='terminal'` and a non-zero size |
| Parallel packages collide in generated bundles | packages do not commit bundles; I rebuilds and runs `--check` |
| v2 state damaged | `sanitize()` falls back per field, never as a whole |
