# Desktop App Modules - Child DOX Contract

## WasBas

- Insert asset offers whole fixed grids, action strips, named GLB clips and sound. Keep the selected preview and generated code on the same frame sequence and rate. Stop preview timers on selection changes, search and close. Honor reduced motion. Insert playback setup once and leave per-frame drawing to the user's game loop.

- Keep the `c64`, `zxspectrum` and `pico8` previews in Graphics & simulation. Their `gui` tag starts the editable forms on open. File selection stays an explicit guest action.
- The designer uses the shared `runtime/gui.js` control and component catalog. Keep visible controls on the form and nonvisual components in the tray. `wasbas-form-source.js` owns the checksummed BASIC block, generated operations and typed event bindings; preserve editable handlers outside the block. The reference interpreter mirrors GUI kinds and defaults.
- Component operations start explicitly. Keep device and model consent in the existing runtime, check HostCan for database and document operations, and release resources on close or cancellation. File downloads use the bounded parent confirmation bridge. Keep JSON/CSV at 16 KiB and validate P8 cartridge text at both boundaries before offering `export.p8`. Check `TestWasBasPico8Browser`. Verify the source round trip in `scripts/wasbas/test-editor-unit.mjs` and the live workflow in `TestWasBasDesignerComponentsBrowser`.

- `wasbas/wasbas-llm.js` owns one browser inference session. Accept only current-run `wb:ai-llm` requests for builds importing `wb_ai.llm`. The user chooses a trusted local GGUF or approves the pinned LFM3 download. Keep file access, weight verification and inference outside the BASIC frame. Release workers on cancellation of loading, unload, stop, replacement and disposal. Keep WebGPU and CPU WASM status distinct.
- Use one wllama slot and send only new text in `delta` to `runtime/ai.js`. Bound worker inactivity and cancellation, leave the user's choice untimed and retry a lost GPU on CPU only before any text. Discard late callbacks and clear readiness on terminal worker loss. Keep Blob loading independent of OPFS. Verify cancellation, blocked storage, CPU fallback, block integrity and streaming with `node scripts/wasbas/test-ai-unit.mjs`.
- In the IDE, `wasbas-llm.js` also runs as a dedicated WebGPU controller. Let it drain wllama without per-token acknowledgements from the UI. Keep the picker, request ownership and watchdog in the trusted parent. File exports use the direct controller. Check First Light with several consecutive questions and Escape, measuring time to first text separately from gaps between updates.
- Load wllama only for GGUF users. The HTML export embeds the runtime and download worker, never the weights. Keep the model controls translated and entries 55–57 in the devices group. Check the three demos with a local GGUF, the standalone file player, a declined load, a second streamed answer and the CPU path.

- `wasbas/wasbas-run.js` aborts pending build requests on Stop, replacement and disposal. Keep the sequence guard for late responses and start each run with fresh execution state. Send a random per-window `X-WasBas-Client` for build reuse when login is disabled. It grants no permissions. Verify with `node scripts/wasbas/test-runner-unit.mjs`.

- **Desktop or Android app** in `wasbas/wasbas-export.js` sends the offline page and encoded app name to the native export route. Keep the six desktop targets and the universal Android APK separate from backend choices. Do not send project sources or enable a backend. Check platform switching, extension changes, unsaved edits, asset exclusion and narrow viewports with `TestWasBasNativeExportBrowser`.

- `wasbas/wasbas-agent.js` owns Create with agent in the welcome view, library and command palette. Submit the description, optional provider/model and both explicit booleans. GUI and Game Maker assets are independent opt-ins and binding in both directions. Disable the asset option when unavailable. Preserve choices on failure and explain the possible model calls. Close the dialog immediately. Show streamed BASIC and changed draft files in a read-only CodeMirror editor with cancellation and no project callbacks or live checks. Review all returned files and flagged imports before adopting the compiled draft and catalog files. Keep the discard guard, Run and named Save explicit. Cancel on disposal. Verify `TestWasBasGenerateChoicesBrowser`.
- Preview tests reuse the selected chat profile and model. Require an explicit run, a separate test submission and positive image support. Show the latest frame and report, with Stop available during the six-step test. Abort on replacement or disposal. Only `wasbas-run.js` can connect the IDE to the current preview. Keep generated drafts and installed players outside this flow. Verify `TestWasBasPreviewBrowser`.
- Show elapsed time and distinguish waiting, model activity and visible BASIC in the agent preview. Only stream events establish model activity. Never display reasoning. Stop the timer on success, failure and cancellation. Check `TestWasBasGenerateBrowser`.
- `wasbas/wasbas-library.js` owns Insert asset. Insert client loaders in one editor transaction after directives and outside continued statements and generated form blocks. Keep preview files in memory until Keep. For saved projects, check conflicts and the mandatory byte total before creating notices and then media. Never overwrite changed files. Include imported files and notices in exports and installations. Scan client literals with `wasbas-lang.js` so comments cannot block export. Verify `TestWasBasGenerateBrowser`, `TestWasBasGenerateLimitBrowser`, `TestWasBasLibraryBrowser` and `TestWasBasInstallBrowser`.
- **Install** in the toolbar and palette uses the current buffers and the export asset picker. Keep the name, sensitive commands and replacement review explicit. Refresh the desktop on success and wait for an explicit launch. `wasbas/wasbas-player.js` mounts the verified client in the normal opaque runner, with its own SaveData root and no editor, SDK grants or project tools. Test install, update cancellation, desktop reload, shortcut launch and cleanup with `TestWasBasInstallBrowser`.
- Preview the shell's automatic or installed icon by app name. Let users choose a local PNG, JPEG or WebP up to 5 MiB or restore automatic artwork. Fit to 64 × 64 with transparent padding. Send only the RGBA thumbnail on replacement and reset approval whenever the icon changes. Keep this picker out of export modes.
- `wasbas/wasbas-layout.js` owns the searchable library, responsive view switching and resizable panes. Keep the editor and runner mounted through view changes. The welcome image `/img/wasbas-pulse.jpg` is a capture of the bundled PULSE 128 demo with its instruments hidden. The image launches Release. Open every example in memory, including its validated assets. GUI examples launch automatically. Keep edits on a repeat click. Only an explicit named save creates a project.
- List Lightworks and Glassworks in Graphics, Aether in the 3D group and Ember Ward and Rift Rush in Games. The exporter includes `effects.js` and `distortions.js` only for `wb_fx`, with Three loaded separately by 3D imports. Verify the exported galleries and games offline.
- Load `wasbas-effects.js` on demand for editable client BASIC. Its 2D and 3D previews run fixed programs in a dedicated runner. Keep commands, numeric layer tuples and ordered preset names aligned with the compiler catalogue. Reuse the runner within a dimension, dispose it on close or project change and recheck the document before inserting through `insertLines`. Test with `TestWasBasProjectLibraryBrowser`.
- Store up to 64 named mixes per dimension in the browser. Validate names and 1–8 numeric layers before use. Save copies under fresh names. Insert the call and its private procedure together, preserving existing code and reusing an unchanged definition. Keep the editable Solar Tide recipe aligned with `examples/glassworks/main.bas` and test with `scripts/wasbas/test-runner-unit.mjs`.
- Keep physics prelude completions in `wasbas-check.js` aligned with F1. Offer `Physics2D(sprite)` and `Physics3D(model)` with just the object argument. Check with `scripts/wasbas/test-editor-unit.mjs`.
- Group Moonhop, Starbowl, Pinwheel and Breakwater under `physics`. The offline exporter must embed just the requested solver bundles, their notices and one shared copy of `physics-tools.js`. Check with `scripts/wasbas/test-physics-browser.mjs`.
- Group WasBas gallery entries 41–45 under `music`. Accept `.mid`, `.midi`, `.mod` and `.bfxr` in preview assets within the existing gallery budgets. Mirror `runtime/core.js` audio dependencies in `wasbas-export.js`, including vendor notices only when required. Keep local browser speech independent of microphone access. Verify `TestWasBasMusicBrowser`.
- List sprite demo IDs in the `sprites` group of `wasbas/wasbas-examples.js`. Keep Koi Garden, Prism Pass and Silk Sky together and verify the unsaved previews and standalone players with pointer and keyboard input.
- WasBas supports HTTP, text WebSockets, JSON and XML in ordinary BASIC and form projects. Group the three interactive network examples ahead of the generic GUI tag match. Keep sample inspection offline and require a user action for demo traffic. `wasbas-run.js` validates messages against the current frame and run, checks methods, destinations and headers, and asks for a per-run grant per method and origin. Allow HTTPS/WSS and loopback HTTP/WS on localhost or 127.0.0.1. Reject the application host. Keep transport ports, grants and prompts scoped to the run. Never send secrets in telemetry or saved examples.
- `wasbas-examples.js` owns collapsible categories. Search includes hidden groups and restores expansion on clear. `wasbas-library.js` manages local pins, named saves and project actions through `wasbas-project.js`. Restrict actions to listed project folders, respect read-only mode and use confirmed Desktop trash. Preserve unsaved buffers and the session path on rename. `wasbas-commands.js` shares enabled toolbar actions and the editor's CodeMirror keymaps. Search open BASIC buffers with Ctrl+Shift+F, including unsaved edits. Verify Ctrl+P, Ctrl+Shift+P, search, F2 and Delete in a narrow and a wide window.
- WasBas forms share a design surface and one checksummed BASIC region. Support movable windows without a fixed window count. Each Form owns the following controls up to the next Form. Keep selection, insertion, layer order, theme and resizing local to that window. Preserve global identifiers and undo of a removed form with its controls. Initialize each Load handler and exit the generated loop only on the first form's Close. Test designer switching, title drag, save and offline playback.
- The form designer is classic scripts in `wasbas/`, loaded by `core/module-loader.js` in this order: `wasbas-form-source.js`, `wasbas-designer-catalog.js` (pictures, groups, field and event descriptions), `-geometry.js` (pure rectangle functions), `-templates.js` (complete models for empty programs), `-gestures.js` (pointer and keys on the surface), `-canvas.js` (surface, overlay, action bar, in-place text), `-palette.js` (elements and structure), `-editors.js` (field controls and theme tiles), `-inspector.js` (properties and events), `-tabs.js` (window tabs) and `wasbas-designer.js` (core, bar, commands, keys). Each file stays under 1000 lines. Only `core` changes the model. Other parts read it and change it through `core.edit`, `core.gesture` (live updates, one undo step on commit) or `core.run`. Update existing nodes in place and never generate or write source during a gesture. Pass text and names through the `esc` helper before they reach source or DOM. Keep strings in all 16 languages under `wasbas.form.*` and expose `[data-*]` hooks (`data-tool`, `data-prop`, `data-fd`, `data-event`, `data-template`) for tests. Frames carry the elements inside them, components sit in the tray, and Delete never removes a window. Preserve user code outside the generated block and refuse to rewrite a modified block. Verify with `scripts/wasbas/test-editor-unit.mjs` and the browser tests `TestWasBasFormBrowser` and `TestWasBasDesignerComponentsBrowser`.
- The form icon catalog in `runtime/gui.js` owns the 100 stable motif names, local SVG painters and per-control support. Keep the picker in `wasbas-designer-editors.js` and every WasBas locale aligned. Store `Icon` or pipe-separated `Icons` in BASIC, preserving empty item slots. Skin changes must leave existing controls and focus intact. Verify the editor and adapter scripts and `TestWasBasFormIconsBrowser`.
- Use the three-way `IconColor` selector on every icon host. Apply the same mode to the picker, design surface and compiled form, including item lists and title icons. Preserve the artwork name, mode and `Clickable` independently across theme changes.
- Insert standalone icons with `Clickable="0"`. Keep them selectable in Design, outside tab order and free of input handlers or disabled styling during playback. Preserve bindings when toggling. Missing `Clickable` keeps existing icons interactive. Icons attached to controls follow their host.
- Build the theme tiles from `WasBasForms.themes` in the shared runtime. Use the canonical name for VB6, iOS, Ubuntu and Amiga and localized labels for the other designs. Keep the nine swatches in `desktop-app-wasbas-designer.css` aligned with `wasbas-forms.css`. The stage follows the selected window in Design and the main window in the player. Preserve the BASIC file format.
- The Apps & servers group in `wasbas/wasbas-examples.js` and the server panel use the same authenticated application catalog and preview workflow. Keep its ten form projects distinct from the compiler examples. Group `c64` with `zxspectrum` under graphics. Localize the group and searchable descriptions in all WasBas locales. Start with local data and require deliberate actions for external calls or changes. Test `TestWasBasApplicationGalleryBrowser` and `TestWasBasProjectLibraryBrowser`.
- Use built-in theme icons on form titles and relevant actions in the four Designer templates. Leave a blank project undecorated. Check localized button captions in all themes with the icon present.
- The WasBas server panel in `wasbas/wasbas-export.js` edits the current manifest, server modules and table definitions. Keep server code out of the player build. Clear optional agent tools on project changes. Preview through the authenticated host routes, and use only release-pinned binaries for backend exports.
- `wasbas/wasbas-export.js` builds Release from the current buffers without saving. Retain the scalar fallback, negotiate SIMD, include only selected visible assets (16 MiB each, 64 MiB total) and omit saved state, source files and debug maps. Keep the fixed script list aligned with `runtime/core.js` and the runner page. Exported programs use the same opaque sandbox and permission-aware player in `/js/wasbas/standalone.js`. Verify `TestWasBasExportBrowser`, a downloaded HTML file offline, and both compact and wide layouts.
- `wasbas/wasbas.js` supplies the microphone button. `wasbas/wasbas-run.js` shows it only for a running build importing `wb_snd.mic_level`. Require a trusted click per run and keep the pending, active and denied states localized in `ui/lang/wasbas/`.
- Send four quantized level readings at most every 40 ms. Keep tracks and raw samples in the desktop. Stop on toggle, hidden document, page exit, track end, run stop, replacement or disposal. Stop late grants immediately. Verify with `node scripts/wasbas/test-runner-unit.mjs` and the WasBas browser tests.

## Layerling

- The editor's second view is a separate named browser window. Grant popup
  permission only to Layerling's generated iframe through its explicit
  `allowPopups` option; generic generated apps and Store frames remain
  popup-blocked. Keep the second-view route and visible canvas covered by
  `TestLayerlingDesktopBrowser`.

## Forma Studio

- Open the selected saved revision in a fresh writable Layerling window
  via the desktop app context. Fetch a bounded binary STL with `unit=mm`
  and discard late responses after scene changes. Fit the new STL body to
  the workspace width and depth when needed, with a uniform scale and
  centered placement. Show the scale for the unsaved copy. Keep the edit
  undoable and leave slicing and saving to the user. Normal downloads
  preserve source units. Verify `TestLayerlingDesktopBrowser`.
- **Open parts in Layerling** sends the selected revision to the same
  isolated editor through the millimetre 3MF path. Fit the whole model to
  the workspace dimensions with room for Layerling's 10 mm import offset.
  Import its named bodies with the saved base colors in one editor operation.
  Verify both launch paths in `TestDesktopFormaStudioBrowser`.

- `forma-studio.js` owns the native model library, prompt/change dialog, job
  progress, inspection, revision selection and exports. The `forma-studio`
  manifest requires the `forma` Desktop capability. Its lazy loader reuses
  the pinned local Three.js, GLTFLoader and OrbitControls scripts, then loads
  `forma-studio-viewer.js` and the app. Copy uses all sixteen `lang/forma` locales.
  The localized shell name is `desktop.app_forma_studio`.
  The app-owned cube artwork in `img/desktop-icons/forma-studio.svg` keeps a
  distinct launcher, title and taskbar identity across both Desktop themes.
- Keep the model visible when the library collapses. At 670 px and below the
  library opens over the stage and closes on selection or Escape. Open history
  from the revision and keep both Layerling actions in the model menu, including
  for historical revisions. Fit the camera clear of the floating view tools.
- The viewer's floor shader sends one pulse through the grid on empty startup,
  model load, the first checked draft and explicit grid reactivation. Subsequent
  draft stages keep the existing view. Respect reduced motion, disabled Desktop
  animations and hidden grids. Stop requesting frames after the pulse settles.
- Pin a model and revision for library previews, downloads and Desktop exports.
  Keep the saved selection while a live draft is displayed and disable its
  export and Layerling actions in that view. Use revision-bound
  mutations and explicit shell confirmations for delete and restore.
  Browser downloads use the artifact route. Desktop exports use the shared
  folder picker and report the returned workspace-relative path.
- The job poll loads the latest checked live draft into the existing viewer.
  Preserve orbit, pan, zoom and view controls as the geometry grows. Discard
  stale loads on selection changes, cancellation and window close. A failed
  stage keeps the last checked preview visible. Restore the saved selection on
  a stopped or failed job. A successful job selects its saved revision.
  The viewer renders on changes. For saved revisions, keep the loading indicator
  visible until the first 3D frame. Show the matching PNG on the stage only
  if GLB or WebGL fails. Library thumbnails remain independent.
  Dispose observers, controls, scene assets and the renderer on library
  selection change or window close. Reopening resumes observation by the stored
  job ID without resubmitting its prompt.
- The view tools own a **Rotate** popover with ±90° turns about X, Y and Z.
  Each turn posts the pinned current revision to `/models/{id}/rotate`, shows
  the returned revision and refreshes the library. Keep it disabled for a live
  draft, a historical revision and a read-only desktop, and translate
  `rotate_unsupported` with its own locale string.
- Translate known generation errors by API code and use the server message for
  other codes. Append unique inspection diagnostics as text. A terminal
  failure reports its reason once.
- `game-maker-studio-forma.js` adds a Forma library filter to Assets for 3D
  projects when `capabilities.forma_models` is true. The new-game form reuses
  the same picker for 3D and Voxel. The picker sends at most eight explicitly
  selected `{model_id,version}` entries with a new or changed 3D game.
  Preserve the selected version when a newer revision appears. These selections
  are window/draft-scoped and clear on job acknowledgement.
- Verify `TestDesktopFormaStudioBrowser`, `TestDesktopFormaGameMakerPickerBrowser`
  and `TestDesktopFormaLocales`. Rebuild and check the Desktop shell bundle.

## ESPSDR

- The native `espsdr` instrument, browser-owned radio connection, DSP worker, GPIO controls and firmware installation flow are covered by `espsdr/AGENTS.md`.

## TurboFlash

- The native `turboflash` window owns browser-local firmware flashing and its lifecycle. The profile, transport, write-plan and verification contracts live in `turboflash/AGENTS.md`.

## AuraGo DynDNS

- `dyndns.js` contacts only the same-origin `/api/desktop/dyndns` endpoint. Keep the 16 locales, three-name limit, explicit publishing choice and typed release confirmation aligned with `internal/dyndns`.
- Offer a name check before asking for email, with a direct sign-in path for existing names. Discard results after edits. Keep the checked label in the open window through verification and prefill it for explicit reservation.
- Show the router password only in the live input property. No credentials in URLs, markup, persisted app state or thumbnails. Dispose timers, listeners and fetches with the window. Live policy changes must preserve unfinished input while blocking writes. The server owns automatic updates even after the window closes.
- Test via the real Desktop loader, including a narrow window and both themes, with `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopDynDNS`.

## SystemGuard

- `systemguard.js` mounts the overview, paginated Guardian decisions and check-level scan report. Use the existing Desktop admin HTTP session. The action follows live read-only policy and scan state. Stop remains available during read-only. Cancel polling and requests when the window closes.
- The header tabs are a real tablist (`role`/`aria-selected`, roving tabindex, ArrowLeft/Right/Home/End). The slim status bar names the live phase with start time and elapsed time (or the idle ready/outcome state plus review model), shows an indeterminate progress bar while a scan runs and a Retry action on load errors. Overview leads with the last scan (finding count by severity, check tally, scope/platform), the Guardian counters with distinct block/quarantine tones, and the top prioritized findings. Guardian loading shows skeleton rows; filters reset through **Reset filters**.
- The scan view groups checks, firewall, updates and findings. Findings filter by severity and sockets by text, both client-side over the already delivered report; those controls live outside the re-rendered regions so filter value and focus survive polling. Socket tables use the translated Port header, binding dots and mono/tabular figures. Styling paints from the `--vd-mat-*` materials and the `--ds-color-*-fg` status tokens (no hard-coded chip colours).
- Render evidence as text. Use the systemguard locale in all sixteen languages and preserve the existing configuration hint text. Taskbar previews show the app icon rather than report contents. Verify `TestDesktopSystemGuardBrowser` and namespace parity.
- The fourth tab controls opt-in server monitoring and groups open, accepted and resolved alerts. Use the stable alert ID for seven-day or indefinite acceptance and reopening. Keep changes disabled on read-only. Closing the window only stops UI requests. Verify the controls and compact layout with `TestDesktopSystemGuardBrowser`.
- Show the dated weekly summary under Monitoring. Radar summary consent is separate from background monitoring and available for manual scans. Allow withdrawal when Radar is disabled. Preserve the limits of backup and file evidence in the report.

## Radar

- `radar/` is the Radar front end. `ui/js/desktop/core/module-loader.js` (entry `radar`) loads these files in this order: `radar-core.js` (pure logic, DOM-free), `radar-api.js` (HTTP and SSE client with polling fallback), `radar-audio.js` (sonar Web Audio, muted by default), `radar-ui.js` (`RadarUI`: `el`, `icon`, `popover`, formatters, prefs), `radar-scope-draw.js` (scope canvas routines), `radar-scope.js` (scope canvas and `bindNavigation`), `radar-topology.js` (topology canvas), `radar-stage.js` (stage: canvases, HUD, legend, tooltip, overlays), `radar-views.js` (cards, table, `RadarViews.util`), `radar-inspector-tabs.js` (dossier tab bodies), `radar-inspector.js` (dossier frame, actions, ping panel), `radar-overview.js` (network overview), `radar-strip.js` (status strip and filter bar), `radar-deck.js` (command deck, popovers, banners), `radar-actions.js` (side-effecting actions), `radar-monitors.js` (device editor, overview and delivery history), `radar.js` (`RadarApp` controller). A module that reads another global when it is created must come after that global in this list. A new file goes into the loader, into this list, and into `desktopLocalI18nHelpers` when it calls `tr(`.
- Stylesheets, in load order: `css/desktop-app-radar.css` holds the `--rdr-*` tokens on `.rdr-app`, the `[hidden]` reset, primitives (`.rdr-btn`, `.rdr-seg`, `.rdr-chip`, `.rdr-popover`, `.rdr-empty`), deck, banners, status strip, filter bar, KPI tiles, the workspace with its `.rdr-inspector` container (sheet, scrim), the disabled view and shell-level `@container rdr-root` blocks. `css/desktop-app-radar-stage.css` holds the stage surface, HUD, legend, tooltip and overlays (`@container rdr-stage`). `css/desktop-app-radar-views.css` holds panes, cards, table, dossier contents and overview (`rdr-pane` and `rdr-dossier` containers). `css/desktop-app-radar-monitors.css` owns the monitor dialog and launch control. Put a rule in the file that owns its component. The `.rdr-inspector` container stays in the main file; everything inside it goes to the views file.
- Monitor dialogs are per-window. Preserve unsaved fields across scan renders and invalidate pending responses on navigation or disposal. The overview is available without a scan and allows history access in read-only mode. Closing a window only stops that window’s work. Verify `TestDesktopRadarBrowser` and `TestDesktopEasyDragRadarBrowser`.
- CSS ordering trap: the main file loads first, so an equal-specificity base rule in a later file beats a responsive rule in the main file. When a `@container` block must override a base rule, put that base rule in the same file next to the block, or raise specificity. No `!important` except the `[hidden]` reset.
- Responsive decisions use container queries (`rdr-root` is the app root) and, in JS, `app.isNarrow()` (root width at most 920 px). Never use `window.innerWidth`. Palette rules key off `.rdr-app[data-palette]`.
- Contract: `window.RadarApp = {render, dispose}` (`radar.js`). `render(container, winId, ctx)` builds one instance; `dispose(winId)` runs the cleanup registered for that window. `radar.js` builds one `app` object and passes it to every module (`RadarDeck.create(app)`, `RadarStage.create(app)`, `RadarViews.renderCards(container, hosts, app)`). It holds `root`, `ctx`, `state`, `client`, `audio`, `tr`, `prefs`, `fmt`, `actions`, `refresh`, the host accessors (`hosts()`, `visibleHosts()`, `selectedHost()`), `viewMode()`, and the `deck` and `stage` instances. Add members to that literal in `radar.js`, not as globals.
- State lives in `app.state`, one object per instance. Scan, selection, filter, view and sort changes go through `app.actions` (`selectHost`, `setView`, `setFacet`, `setSearch`, `setSort`) so every pane re-renders. A module may write its own UI fields in `app.state` directly and must then call the matching `app.refresh` function.
- Per-instance state only: no module-level mutable state for UI. Per-window UI memory (dossier focus and tab press, copy and Wake-on-LAN feedback, saved flash, expanded overview categories) lives in `app.state.ui`; closures inside `create()` or `render()` hold the rest. Pure shared caches are allowed because they hold no per-window data (the measuring context `probeCtx` and the colour, glyph, sprite and text-width caches in `radar-scope-draw.js`, keyed by content).
- Shared helpers live only in `RadarCore`: `hostKey`, `hostName`, `ipToSortNum`, `own`, `catKey`, `catColor`, `mdCell`, `csvCell`, `safeWebUrl`. Do not write local copies. Category ids come from the server, so look them up only through `own(map, key, fallback)`, `catKey(category)` or `catColor(category)`; a plain `CATEGORY_*[id]` lookup returns junk for ids such as `constructor` or `__proto__`.
- Scan flow: the controller keeps a run generation. `app.nextRun()` bumps it and `app.runToken()` reads it; `startScan` and `openScan` bump it, and late `/state`, `getScan` and terminal responses of an older run are dropped. `state.starting` disables Start while a start request is in flight or the first `/state` load is pending, and `startScan` returns early while it is set. Mutating actions in `radar-actions.js` run through `once(key, fn)`, so a second click while one is in flight does nothing. Probe and metadata results are applied only to the run they started on.
- Polling fallback (`radar-api.js`, used when the event stream fails): chained timeouts of 1.2 s, `onSnapshot` only for a changed snapshot, and it stops after 5 failures in a row or on a 404. It then calls `handlers.onPollFail(err)`, and the controller ends the scanning state and shows a banner with Retry.
- While a scan streams, the dossier rebuilds at most once per 400 ms (`refreshDossierSoon`), skips the rebuild when the device JSON is unchanged, and waits while its More menu is open.
- Lifecycle: `RadarApp.dispose(winId)` is called by `callAppDispose` in `ui/js/desktop/core/desktop-foundation.js` on window close, and the controller also registers `ctx.registerWindowCleanup`. The controller cleanup is idempotent, so both paths may run it. It calls `RadarViews.dispose(container)` for the cards and table panes, which stops the visibility observer and the entrance timer.
- Announcements go through `app.actions.announce` only (the controller's sr-only live region). Do not put `aria-live` on counters or other UI text.
- Narrow sheet: while the side panel is an overlay sheet, `mainCol.inert` is set, focus moves to the sheet's close button (or its heading), and focus returns to the opener when the sheet closes.
- Large networks: above 120 visible devices, the scope and topology label only selected, hovered, cursor, gateway, new and alert devices (topology also hub and this host) until the zoom reaches 180 %. During a pan, zoom or tween the cached label layout is translated, and labels are placed again 120 ms after the gesture ends (`noteGesture`), not per frame.
- `data-act` hooks are the stable test and harness selectors. Every control that performs an action carries one: deck `start`, `stop`, `mode-quick`, `export-json`; filter bar `view-scope`, `search`, `facet-<id>`, `sort-dir`, `panel-toggle`; stage `zoom-in`, `palette-<id>`, `topo-filter-<id>`, `clear-filters`; table `sort-<column>`; dossier `act-probe`, `act-ping`, `tab-<id>`, `meta-save`; overview `ov-cat-<category>`. Keep a name when you restyle its control. `grep -rn data-act ui/js/desktop/apps/radar` lists all of them.
- DOM text goes through `textContent` or `el(tag, cls, text)`, which sets `textContent`. Device strings (hostnames, vendors, banners, titles, certificates, mDNS, UPnP, SMB, NetBIOS, SNMP) are attacker-controlled LAN data. `innerHTML` is allowed only for static icon markup: `RadarUI.icon()`, the stage `SYMBOLS` table, `RadarCore.categorySvg()` and the brand SVG in `radar-deck.js`.
- URLs: `RadarCore.firstWebUrl(host)` and `safeWebUrl(host, port)` are the only source of URLs that open. They accept dotted-quad IPv4 literals only (octets 0-255; IPv6 literals and host names are rejected), `http` or `https` only, and a valid port; they always build `scheme://ip[:port]/`, and anything else returns `''`. Never build a URL from device text. `window.open` uses `noopener,noreferrer`.
- Exports: `csvCell` (`radar-core.js`) prefixes CSV values that start with `=`, `+`, `-`, `@`, a tab or a carriage return with an apostrophe. `mdCell` backslash-escapes Markdown syntax and turns control, zero-width and bidi characters into spaces. Sonar audio stays muted by default.
- `radar-core.js` must stay DOM-free (no `window` or `document`) because `scripts/test-radar-ui.mjs` runs it in a Node `vm`. Keep the signatures and results of `filterHosts` (including the `category:<id>` token), `computeFacetCounts`, `sortHosts`, `safeWebUrl`, `csvCell` and the report builders.
- Keep the search input and facet strip mounted outside re-rendered result containers, so focus survives live SSE updates.
- JS: every first-party file under `ui/js/desktop` stays under 1100 lines (`TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget`). Aim for under 800 per Radar file. No `-part-` in file names.
- CSS: `rdr-` prefix only, no `cc-` prefix and no `ad` substring. Chrome paints from `--vd-mat-*` and status colours from `--ds-color-*-fg`; every Radar stylesheet reads at least one `--vd-mat-*` token (`TestDesktopAppMaterialsAdoptedByApps`). No `[data-theme]` or `[data-scheme]` selectors in app CSS. The stage stays dark in every theme and never takes surface colours from the theme. No inline `style=` for static styling; dynamic custom properties such as `--rdr-cat` go through `style.setProperty`. No external assets: no web fonts, CDN links or remote images.
- Motion: no looping or entrance animation under `prefers-reduced-motion: reduce` or `.desktop-body[data-animations="false"]`. State changes stay visible.
- i18n: user text comes from literal `tr('key')` calls with prefix `radar.` (`app.tr`). Keys are string literals; label families map through a `switch` (`catLabel`, `srcLabel`, `errorTitle`, `errorText`, `noteTitle`, `phaseLabel`). Every file that calls `tr(` is registered in `desktopLocalI18nHelpers` (`ui/i18n_lint_test.go`) as `{name: "tr", prefix: "radar."}`; eleven Radar files call it today. Keep all 16 `ui/lang/radar/*.json` files (cs, da, de, el, en, es, fr, hi, it, ja, nl, no, pl, pt, sv, zh) on the same keys with real translations, and keep `desktop.app_radar` and `desktop.app_radar_desc` in every `ui/lang/desktop/*.json`.
- Error and note text: `radar.js` maps known server codes (`errorText`) to literal `errmsg_*` keys and known security notes (`noteTitle`, `noteDetail`) to `note_*_title` and `note_*_detail` keys. An unknown server error shows `errmsg_generic` plus the raw code; an unknown note shows the server text. A new code needs a `case` and keys in all 16 locales.
- Preferences: `RadarUI.prefs()` keeps one JSON object under `aurago.radar.prefs.v1` (keys `mode`, `portProfile`, `speed`, `view`, `scopeMode`, `palette`, `sortKey`, `sortDir`, `panelShown`, `audio`, `legendOpen`, `dockerDismissed`). Never store scan data there.
- Read-only: `state.readonly` comes from `/state` and from the `aurago:desktop-policy` event. A blocked control is disabled with a `title` that says why. Cancelling a scan (`stopScan`) is the only mutating action allowed in read-only mode, by design. Start, delete, deep probe, live ping, Wake-on-LAN, inventory import and metadata save stay blocked in the UI and on the server. Export skips the desktop save dialog in read-only mode and downloads in the browser instead.
- Bundles: Radar files load one by one through `module-loader.js`. `scripts/build-ui-bundles.js` does not reference them, so editing Radar needs no bundle rebuild.
- Verify: `node scripts/test-radar-ui.mjs` (repo root); `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopRadarBrowser -count=1` (headless Chrome, 1440 px and 760 px); `go test ./ui -run 'TestDesktopAppMaterialsAdoptedByApps|TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget' -count=1`; and the i18n lint tests in `ui/i18n_lint_test.go`.
- Test pins in `ui/desktop_radar_browser_test.go`: `.rdr-app`; `.rdr-progress-pct` reads `100%` after a completed load and after a live scan; `.rdr-banner-warn` for the Docker notice; `.rdr-filterbar .rdr-seg-btn` 0-3 (scope, topology, cards, table) with no other `.rdr-seg-btn` in the filter bar; `.rdr-card` one per device in IP order, click selects; `.rdr-search-input` keeps focus while results update and `synology` narrows to one card; `.rdr-insp-name`; `.rdr-tab` 0-3; `.rdr-insp-actions .rdr-btn` matching "ping" starts Live Ping, then `.rdr-sparkline-svg`; `.rdr-deck .rdr-btn-primary` is Start (first match); no page errors at 760 px.

## Disk Management

- `disk-management.js` renders host disk inventory, assignments and File Manager launches. Show setup reasons below the toolbar and link actionable states directly to their config target. The `disk_disabled` link focuses the enable toggle. Unavailable or pairing states focus a labeled setup region. Keep both targets visibly highlighted and keyboard reachable. Use server-issued volume and assignment IDs, scope pending fetches to the window and signal changes through `aurago:disk-mounts`. Verify `TestDesktopDiskManagementBrowser` in Standard and Fruity plus `TestDesktopDiskManagementSetupNavigationBrowser` at desktop and mobile widths, including keyboard activation and navigation without config writes.
- Filter disks and volumes locally, including paths and assignment names. On compact windows switch between the drive list and the selected volume. Estimate used space only from a valid reported free value. Mounted File Manager access reflects the effective `writable` flag. Preserve failed edits, confirm discards, unmounts and assignment removal, and block changes on a stale inventory until refresh succeeds.

## Beyond

- `beyond/` holds four watch-only experiments. `app.js` is the window entry (`window.BeyondApp = {render, dispose}`): one session per window, the header and the programme and its experiment views. The module-loader entry `beyond` loads `core`, `i18n`, `net`, `store`, `art`, `home`, `stuhkreis`, `scene-sound`, `cinema`, `incognito`, `oracle`, `episode`, `studio`, `robinson-world`, `robinson-terrain`, `robinson-render`, `robinson-anim`, `robinson-log` and `app`, with `css/desktop-app-beyond.css`. Registration: the `beyond` row in `BuiltinApps` (`internal/desktop/types.go`), icon `/img/beyond/icon.webp`.
- `episode.js` plays accepted frames and lines in order. Cancel outstanding speech, audio, polling and animation on exit. The camera, tempo and coat reveal affect presentation only. `cinema.js` loads the selected pack from `img/beyond/scenes/` and shares the camera, mixer and drawing primitives across the three stages in their 1536 by 1024 coordinate space. Keep the stage accessible by pan and zoom with manual override. Reduced motion starts in overview. `scene-sound.md` and `img/beyond/sound/provenance.json` own the local recording sources and cue map. Keep village reset behind confirmation and the server revision check.
- All four experiments share `cinema.mixer` and `scene-sound.js`. Mix music, ambience, effects and optional Phonon independently. Lower music and ambience during speech. Keep ElevenLabs provenance in `assets/beyond/sound.json`. Robinson plays effects when live animation steps begin or immediately with reduced motion. Never replay a snapshot. Stop audio on cancellation, failure and disposal, drain visible final steps on completion and restart loops on a resumed run.
- `beyond/store.js` polls `GET run/{id}?since=N` every second while running and every five seconds when paused. Retry transient reads with backoff and the same cursor. Never replay a write. Rebuild snapshots via `onRebuild` and deliver only incremental events via `onEvent`. Set terminal state before notifying the view so local playback can finish.
- The header pauses the worker and presentation together. Keep only the run ID, kind and expiry in `sessionStorage` for confirmed pauses. Reopening from the programme loads the server snapshot without replaying speech or automatically resuming. Closing an active view requests Stop, including a late start response. A pause during remaining local playback after completion lasts only in the open window. Verify `TestDesktopBeyondPauseBrowser`, `TestDesktopBeyondDelayedStartBrowser` and `TestDesktopBeyondEpisodesBrowser`.
- A refreshed meta (`session.refreshMeta`) has to reach the view: `home.render` returns `{node, refresh, dispose}` and replaces its status block, so an administrator's saved model shows in the facts without losing the model box and its note.
- Stuhlkreis retains the `stuhkreis` wire ID. `studio.js` maps each seat's persona ID to paired seated and speaking poses. Portrait buttons focus the camera. The director follows narration, then typing, then the pending speaker. Preserve the numbered transcript, mood, addressee and separate summary. A second Start draws a fresh single-use cast.
- The typewriter respects reduced motion. When `meta.read_aloud` is true the studio desk offers a browser-local Vorlesen preference. Queue accepted turn and summary sequences once, including fresh events on resync. Play one local WAV at a time, duck the ambience and revoke the blob when done. Muting narration, stopping playback, replacing the discussion and disposing the window abort pending speech. Verify `TestDesktopBeyondBrowserReadAloud` and `TestDesktopBeyondStudioBrowser`.
- `robinson-terrain.js` builds the cached island and sea layers for each renderer and supplies the shoreline queries for shark movement. `robinson-render.js` owns the camera, picking and animated objects.
- Robinson draws the island on a 2D canvas from `atlas.json` and animates the queued actions; a rebuild from a snapshot draws the final state without animation. The area around the map is the same deep-water tile as a repeating pattern anchored at the map origin, so the island floats in open sea instead of ending at a dark band.
- The Robinson map is a view of its own. The wheel zooms between 1x and 4x about the pointer, a drag moves the island with a quarter of it staying in the canvas, a double click resets the view; a new run starts the view over. The −/+, overview and focus controls share the renderer camera. Unless the observer already selected a station, the first step of the agent brings the map to the closest zoom (`setZoom(MAX_ZOOM)`) and puts him in the middle of the canvas; while a zoom level is active, the map follows him when he moves (`centerOnAgent`), as far as the pan limit allows. Tiles stay whole, and the terrain layer is rebuilt for a new size up to 9 million pixels and an edge of 4096; while a zoom gesture runs, the old layer is scaled. `pick()` walks the same list `draw()` paints, backwards, so the tooltip names the thing in front; carried and hidden objects are not hit, and the two placeholders (root, cairn) are hit where they are drawn. The thought bubble over the figure shows the latest thought for five seconds through `core.plain`, cut at 160 characters, follows the animated figure and runs out even when the window is in the background. The tool list and the legend are folded by default; their titles are buttons with `aria-expanded`.
- The coast of the island is a true continuous organic curve: `extractContours` builds closed loops via Dual-Grid Marching Squares over tile centres for both the shallow-water lagoon reef and the island land (`landLoops`), plus interior biome layers (grass, jungle, rock, cliff, mountain, spring), and `smoothLoop` applies two Chaikin corner-cutting passes with gentle deterministic normal wobble. `drawTerrainTiled` mirror-flips adjacent ocean, lagoon and land tiles to remove square grid seams. `coast-shallows` and outer shoal foam draw under `landLoops`, painterly `coast-beach` strips and the wet-sand bevel clip cleanly inside `landLoops`, and `coast-rocks` (`art.COAST_FRAMES = 6`, drawn with `art.drawSpriteCentered`) accent rocky ledges. `sharkTiles` and `drawSharks` filter pinched shallow pockets and push shark fins clear of `landLoops` so fins never sit on sand. The shore carries the surf: `drawSpray` animates breaking `spray` foam rotated to the local shoreline normal and modulated by `world.tide`; `prefers-reduced-motion` freezes it on the first frame. The mountain is the ninth terrain (`TERRAIN.MOUNTAIN`, the last cell of the `terrain` sheet): slow to climb, standing on one side of the island with its cliff towards the sea, and named in the legend like every other ground.
- The weather, daylight phase, tide, weather forecast (when the upcoming slot differs), felt temperature with its level and the conditions of the agent are text chips in the HUD, without an icon sheet. `drawOverlays` uses `daylightTint` for dawn/dusk/night lighting plus lit torch and fire glows; `drawWeather` paints clouds, fog banks, heatwave shimmer, rain and storm flashes on the canvas; `drawHoles` fills rainwater holes from `world.water_holes`; the sheet has no `@keyframes`, and `prefers-reduced-motion` freezes the drift, lightning and rain. The log lists the facts the world produced during a step as sentences (`factText`); a fact kind without a sentence stays out of the log, and a reaction of the world (`kind: 'reaction'`) is set apart with `.by-log-fact-reaction`.
- Robinson pairs the diary and workshop in tabs above the log. Entries show island time and readiness events. Follow new entries only while the observer is near the bottom. The diary (`.by-side-journal`) holds the thoughts of the agent and what it did, the log of the actions is folded like the tool list and the legend. An entry of the diary is a thought with the plain text of its action below it (`.by-journal-action`): the sentence is built from the tool, its arguments and the types the server sent in the action event (`subject`, `target`), and its text is the key `desktop.beyond_action_<tool>` in the language of the diary. A step without a thought gets an entry of its own, a step that failed gets no action line, and the diary keeps the last 60 entries. The HUD shows the steps of the run and a button that fills them up: it asks the server for more steps and, when the run had run out of them, the run goes on where it stopped.
- A tile that burns is a flame from the `fire` sheet in the same list as the objects (`kind: 4`, so `pick()` and the tooltip name it), lights the night like a campfire and flickers out of step with its neighbours; the number of glows is capped. `world.fires` is replaced with every delta, so the island never shows a fire that is out; `palms` rebuilds the decoration and `removed_structures` drops what burned down.
- The sharks of the wreck are in the same list as the objects (`kind: 5`), so the pointer over the water where a fin swims names them; only the tiles that carry a fin answer. They come first in the list and swim under everything, so an object or a structure on the same tile keeps its own name. The fins and the pointer take the same list of tiles from `sharkTiles()`.
- The tiles the agent dug are holes: the snapshot carries them in `dug`, the delta of the step that dug them adds them, and `drawHoles()` paints a dark pit on each of them under everything that stands on the island.
- The death of the castaway is drawn, not only reported. The animation hint `death` of the server starts the fall: the frames of the `death` sheet show him going down on the tile he died on (`to` of the hint), and the body that lies there is the one of the cause that killed him (`art.CORPSE`, one body for every cause of death). The blood of the `blood` sheet spreads around him and dries up afterwards; its age comes from `anim.deathAt`. The body belongs to the state of the world (`world.agent.dead`), so a rebuild from a snapshot shows it without the animation, and the fall and the body have their own box in `pick()`. The log names the cause with `desktop.beyond_death_<cause>`.
- `createWorkshop` in `robinson-log.js` renders snapshot recipes, current server `workshop` stock, blockers, ready combinations and food values. Preserve scrolling during a run and reset it on a new island. Station buttons focus the map. Show production from structure progress and goal on the map and in the panel. Crafting stays with the agent.
- What the agent makes of the island comes from the `crafted` sheet (`art.CRAFTED`, six frames: torch, poultice, basket, cooked fish, cooked crab, rain catcher), the things of the shipwreck and the bandage from the `salvage` sheet (`art.SALVAGE`, eight frames) and the wreck with its shark and its fin from the `wreck` sheet (`art.WRECK`, three frames). `itemSprite()` maps objects, structures and meals to the same artwork on the map and in the workshop. `art.CAMP` adds the fish trap, garden, solar still, hammock, fruit ration and fish stew. The `builds` sheet carries the campfire, the wood pile, the lean-to and the wooden hut. The sharks swim in the water around the wreck: a fin on every water tile of their range, circling slowly.
- The studio rail moves below the stage at 800 px. Clip the upper 3% of the shared persona portraits to hide their atlas seams. At widths of 601–979 px the Robinson side panel moves below the canvas into a scrollable 26% strip with two columns. At 600 px and below its panels stack.
- Model and island text is untrusted: it is only ever set with `textContent`, bounded and passed through `core.plain`. Error messages are fixed sentences chosen by HTTP status and code; no server message, prompt or model text is shown.
- All copy uses `desktop.beyond_*` keys in all sixteen `lang/desktop` locales. Verify `node --check` for every `beyond/*.js`, rebuild and check the Desktop bundles, `go test ./ui -run 'TestBeyond' -count=1` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopBeyond.*Browser' -count=1`. Contracts: `internal/beyond/AGENTS.md`, `assets/beyond/AGENTS.md`, operator guide `documentation/beyond.md`.

## App start logos

- Chibi Sensei and HomeDash use versioned `ui/img/chibi-sensei-home.webp` and `ui/img/homedash-home.webp` artwork below their scrollable project or dashboard cards. HomeDash signs the end of its gallery with it, behind the cards (`z-index: -1`), and uses the same logo in its first-run art slot.
- Quick Connect renders versioned `ui/img/quick-connect-home.webp` behind the idle console instructions. The console that replaces the boot screen owns the whole area during a session.
- The logos are decorative and pointer-transparent. Use an empty alt attribute and keep growable lists and console controls in the foreground.

## Kaggle

- `kaggle.js` owns the shell, navigation, router, jobs tray and event hub wiring. Pages in `kaggle/*.js` register `window.KagglePages[name]`; benchmarks and forum topics register `window.KaggleItemPages`. `kaggle-notebook.js` and `kaggle/notebook-*.js` own nbformat-4 editing, revision conflicts, drafts and local-kernel observation. Local cells and full Kaggle versions remain separate actions; remote submission freezes document content and explicitly selects data sources.
- Reuse CodeMirror, keep unknown metadata/attachments/original MIME bundles, and match output to session, revision, cell and execution. A changed draft cannot receive stale output. Buffer early events while execution HTTP responses are pending. Reconnect never reruns code; expired replay windows are visible.
- Track document changes (including outputs) separately from source generations. Save acknowledgements only clear the exact saved content; execution refuses a source changed during its prerequisite save. Retire only an unchanged recovered draft after a successful save, preserving newer drafts in other windows.
- Creation dialogs keep invalid or conflicting input and inline errors visible, focus the invalid field and give it an accessible name. CodeMirror editors identify their cell. Browse uses filter chips; the API console keeps optional fields in a collapsed group.
- Share one event stream per window from the status cursor. Batch job events and resync on gaps. Reserve completion frames when buffering early output. Stop Run all on error, timeout, lost output or session loss. Keep notebook IDs aligned with `internal/notebooks`.
- Flush debounced drafts on close and page hide. Use IndexedDB for large drafts and show export advice if storage fails. Conflicting drafts stay exportable. A 409 on save shows the conflict line (`showConflict`) with its two exits, `keepMine` and `loadSaved`; never leave a stale revision without a way out. A recovered draft that equals the saved document is dropped (`isSaved`), because only the answer of its save was lost. Notebook saves pass `outlive: true` to `kit.api`, so closing the window does not abort them.
- HTML outputs use DOMPurify plus an opaque sandboxed iframe with CSP. Notebook JavaScript, widgets and remote resources stay inert. On close, dispose editors, requests, modal promises and SSE observers; backend jobs and kernels remain owned by their services.
- Report actions through toasts (`kit.toast`), inline dialog errors (`kit.fail`) and failure cards (`kit.failure`). Every view shows a loading state and a retry card when it fails. Required fields carry the `.kg-required` marker. The notebook marks the running cell, enables interruption only while a cell runs and labels outputs as standard output or error output.
- Keep read parameters immutable across Refresh and Load more. Invalidate controls and stale responses on input changes. Confirm deletions with the target name. Render operation-specific list keys alongside metadata. Competition topics advance a numeric page. Pin output downloads to a verified version or request an explicit version.
- Container queries: `.kg-host` is the container `kg`, `.kg-scroll` is `kgview`, and the notebook uses `kgnb`. All copy belongs to the sixteen `lang/kaggle` locale sets, checked by `TestKaggleLocalesComplete` in `ui/kaggle_locales_test.go`. Domain contracts: `internal/kaggle/AGENTS.md` and `internal/notebooks/AGENTS.md`.
- `TestKaggleWorkbenchBrowser` covers the shell, navigation, account, jobs tray, search, item pages, keyboard, dialogs, both layouts and first-run setup. `TestKaggleNotebookBrowser` covers notebook windows, save conflicts and both ways out, project navigation, dialog validation and early events. `node scripts/test-kaggle-notebook-model.mjs` checks the document model without a browser. Run browser tests with `AURAGO_RUN_BROWSER_SMOKE=1`.
- `TestKaggleNotebookDraftRacesBrowser` controls save acknowledgements and output timing. `AURAGO_KAGGLE_AUDIT_URL_FILE` on the main browser test exposes its local fixture for a bounded manual review; write `<file>.stop` to close it. The fixture uses no Kaggle account.
- `TestKaggleDesktopRegressionBrowser` covers the API console confirmation before delete, numbered topic pages, in-place job row updates and pinned output versions. `TestKaggleJobControlsBrowser` covers job controls in both themes.
- Jobs expose manual slot release only for `unknown` receipts when `status.can_resolve_unknown` is true. Require an unchecked confirmation that the administrator verified inactivity on Kaggle; explain that release stops no remote work and proves no outcome. Preserve dialog input on failure and prevent duplicate submissions. Remote cancel needs credentials and network; local cancellation and administrative cleanup remain possible with Kaggle disabled or read-only.

## EasyDrag editor and run stream

- Palette and quick-add search normalize internal step/operation IDs and match translated choices,
  visible node names, localized tool aliases, virtual-desktop tool-family aliases and operation-level
  aliases from all sixteen EasyDrag locales. Keep virtual-computer aliases separate from desktop
  aliases. An operation search result retains its exact selector name and value through click,
  keyboard, drag and wire split. Exact names rank ahead of description matches. Use conditional
  inputs from the catalog. Generic tools are fixture-only in simulation. Verify the real-schema
  German palette journey with `TestDesktopEasyDragLocalizedDynamicSearchBrowser` and the dynamic
  operation inventory with `node scripts/test-easydrag-coverage.mjs`; keep alias keys translated in
  every locale with `TestEasyDragSearchAliasesAreTranslatedInAllLocales`.
- Run results offer explicit app navigation for live app events. Only pass known identifiers to fixed
  local apps, never an event URL. Check `node scripts/test-easydrag.mjs` and the quick-add smoke test.

- `easydrag-mapping.js` owns bounded plain-text data previews; the inspector retains `ED.detail.previewText` as the same function for existing consumers. Keep the 8,000-character cap and primary output-field selection.
- `easydrag-core.js` owns the app-local SVG dictionary, including the library's
  pause and folder actions. Shared window/context menus use Desktop icon keys.
  `node scripts/test-desktop-icon-resolver.mjs` checks every literal `core.icon`
  call against that dictionary, separately from the shared theme catalogs.
- Node labels are limited to 80 Unicode code points by the shared model for edits and imported
  fragments. The detail input's HTML `maxlength` is 160 UTF-16 units to allow astral characters
  without weakening the model limit.
- Parse and apply run snapshots/events before resetting stream backoff or advancing `lastSeq`.
  Malformed snapshot, event or resync frames follow the normal close, reconnect and read-only
  probe path. Reconnect from the last applied event and never replay a run POST.
- Durable and approval reason allowlists include `runtime_unavailable`; both render translated
  restart guidance from `ui/lang/easydrag/` in all sixteen locales.

## FindIt

- Keep a single new-item entry in the header, with column selection, saved searches and CSV in the workbench menu. Shared favorite changes use `set_favorite`, the displayed item version and the ordinary command receipt. Readers can filter and compare. Keep favorite and comparison buttons separate from the item selection control.
- `findit-compare.js` owns the window's two-to-four item comparison across filters and pages. Fetch current items when opening, keep incompatible fields separate, display unknown values and preserve zero and false. `findit-locations.js` owns location editing and contents. Keep its search, direct/subtree scope and pagination separate from the workbench filter. QR, deep links, breadcrumbs and ordinary selection open the same view. Returning from a part restores the previous location.

- Arrow/Enter/Space item navigation belongs only to the active list/grid. Ignore already-handled events, dialogs, editable elements and unrelated controls; never move background focus while a dialog is open. Verify `TestDesktopFindItBrowser`.

- `findit.js` composes the lazy-loaded `findit-model.js`, dialogs, item, project, template, CSV and workflow modules. Each window owns its AbortController, drafts and observers; narrow mode follows the app host width, and close/disposal ignores late responses. Keep the list server-paginated and load complete location/template catalogs through bounded pages.
- API calls use `/api/desktop/findit`. Keep quantity values as decimal strings, send a stable
  `request_id` for every command, and retain it for an exact uncertain retry. Project/location,
  BOM and reservation forms keep submitted drafts open for an explicit retry or cancel after
  an unacknowledged write failure; replay the same payload with the same request ID. Once a
  write is acknowledged, a later refresh error must not retry the mutation. Create the item and opening
  stock separately; preserve the item ID and offer stock retry if the second command fails.
  Opening-stock receipts and uncertain stock/reservation commands survive FindIt window recreation
  in tab session storage with their exact immutable payloads and request IDs. Opening stock is keyed
  by item and request ID; remove only the matching acknowledged receipt. The bounded command queue
  never evicts unresolved writes, blocks a new mutation for the same item/project scope, and resolves
  only after acknowledgement or a definitive domain rejection. Other command request IDs remain
  window-scoped.
  Photo uploads accept JPEG, PNG or WebP within the server size limit; explicit photos/icons
  override the bundled realistic sprite atlas.
- Item package names refer to the physical electronic package (DIP-16, TQFP-100), not carton size. Typed template fields drive property filters and editor controls. Locations form the storage tree. Project edits require the backend lifecycle; only released BOMs can reserve stock, cancellation releases remaining holds, and completion does not consume them. The pick list groups active reservations by storage path; release and consume remain explicit.
- QR labels cover both items and locations. Accept only validated same-origin FindIt deep links or printed I-/L- identifiers; opening a record never mutates stock. Label visibility uses `status.can_print`, independently of FindIt read-only status. Camera/upload scanning uses the shared QR dialog. Keep print layouts at 50×30 mm and A4.
- Import/export flows preview and validate mapped CSV before all-or-nothing import. Keep row skip/resolution decisions explicit, paginate the full preview, and preserve request IDs for uncertain retries. Admin activation uses the status `config_revision`; settings drafts do not alter other desktop configuration.
- The workbench list addresses its columns by key, never by position: header and body cells carry `data-column`, and narrow layouts hide columns by that key so a user-selected column set keeps its meaning. The table marks the selected record with `aria-current` on the row; a plain table row does not carry `aria-selected`. Numeric columns are right-aligned with tabular figures, the location column truncates instead of wrapping, and a missing package renders a bare em dash rather than an empty badge frame.
- Every workbench filter stays reachable at narrow widths. The location filter belongs to the filter panel alongside category, package and template, because the sidebar tree is hidden on small screens; clearing filters resets it together with the others. The status bar reports the time the data was actually loaded, not the time the view was rendered.
- Keep visible copy in `ui/lang/findit/*.json` across all sixteen locales. The FindIt modules translate through a local helper, so they are registered in `desktopLocalI18nHelpers` in `ui/i18n_lint_test.go` under the `findit.` prefix; a new FindIt module needs that entry, otherwise the static i18n check reads its bare keys as global ones. Verify `go test ./ui -run TestDesktopFindIt -count=1`, JavaScript syntax checks for every `findit*.js`, and the real-handler browser flow `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestDesktopFindItBrowser -count=1`. The backend contract is `internal/findit/AGENTS.md`.

## HomeDash

- Files: `homedash.js` (`window.HomeDashApp = {render, dispose, visibilitySignal}`, the host: window chrome, banners, menus and the mount of the engine), `homedash-home.js` (`window.HomeDashHome`, the dashboard list and the first-run empty state) and `css/desktop-app-homedash.css` (host chrome). The engine files, the bundle `css/homedash.bundle.css` and their contracts are in `ui/js/homedash/AGENTS.md`. The module-loader entry `homedash` loads the engine files first, then `homedash-home.js` and `homedash.js`; the entry order is pinned by `TestHomeDashWiring`.
- Use the same target name for duplicate board cards, pinning, deletion, the switcher and the open title. Include the theme and update time when available, plus the position among equal names for ties. Never rename a saved board or identify it by its label instead of its ID.
- Registration: `BuiltinApps` row in `internal/desktop/types.go` (capability `homedash`, category `comms`, `Requires: ["homedash"]`). The icon `ui/img/desktop-icons/homedash.svg` is app-owned and reached through `logo_path` without a themed manifest entry (the ECalc precedent).
- Visibility rule (F11): the host's `visibilitySignal` reports visible while the document is shown, the `.vd-window` is not hidden, minimised, on another space (`vd-space-hidden`) and the app root intersects the viewport. The engine keeps entity subscriptions only while the signal is visible.
- Desktop policy: the `aurago:desktop-policy` event counts only the read-only flag, read from `readonly` or from the `read_only` alias (the alias mirrors `docker-manager-store`). On a read-only desktop the create menu items are disabled, the home view shows no create or delete buttons and its read-only note, and the dashboard view shows the read-only banner.
- Window context: `dashboard_id` and `page_id` are stored through `ctx.updateWindowContext` for session restore and passed back as the mount options.
- Menus (`ctx.setWindowMenus`): all dashboards, new starter, new empty dashboard and reload. The create items are disabled while the desktop is read-only, a request is busy, or the app is disabled or in error.
- Banners: the host draws `E.view.banners` in its own chrome (`.hdx-banners`). The retry action is `data-action="reconnect"`; the click handler ignores clicks inside the home view and the sheet layer.
- Delete: the confirmation is an `E.sheet` confirm with tone `danger`, mounted inside `.hdx-app` (the engine's sheet layer), starting on Cancel.
- Focus: `.hdx-app` sets `--accent` and `--accent-dim` to transparent, so the page-wide focus halo is gone and the theme focus outline (`--ds-focus-ring-width`, `--ds-color-border-focus`) is the only ring on the bar, banners, home and state buttons.
- The dashboard switcher owns its opening click. A cached list can resolve
  before the event reaches the document. Pass the switch button as the
  context-menu opener. Verify real mouse, Escape, Enter and arrow selection
  with `TestDesktopHomeDashSwitcherBrowser` and `npm run test:homedash`.
- Theme and scheme: the scheme comes from `document.body.dataset.scheme`. A MutationObserver on the body (`data-theme`, `data-scheme`, `data-fruity-mode`, `data-accent`, `data-animations`, `style`, `class`) calls `refreshLook` once per animation frame.
- Materials: chrome paints from `--vd-mat-*` tokens (buttons, bar, cards, canvas, headings) with `--vd-theme-*` and `--ds-*` fallbacks. `TestDesktopAppMaterialsAdoptedByApps` checks the adoption.
- HomeDash M3 host: the visibility signal treats an IntersectionObserver that has not reported yet as visible (`inView = null`); Home offers a third choice `create-ha` and a header button only when `state.templates` includes `home_assistant` and the desktop is not read-only (`onHa` -> `createHomeAssistant`); notices `template_empty` and `source_unavailable` (source named through the host's `sourceName`); banners `source_catalog_failed` and `template_omitted`; the window menu gains `homedash.menu.new_ha` under the same condition.
- Template re-read (M3): the host gets the template list from bootstrap (`state.templates`) and re-reads it (`refreshTemplates`) when Home is entered, when the window becomes visible again, and when the stream goes live after a drop. Each re-read clears the command locks (`clearLocks`), so a `403` lock does not outlive its cause. A Home Assistant create that omits entities shows the `template_omitted` banner with the count (`noticeCount`).
- Notices and live regions (M3): the Home notice is one `p.hdx-note.hdx-notice` with `role="status"`. It is always rendered and empty when there is nothing to say, so a new text is announced. The banner container is persistent for the same reason. Create buttons use `aria-disabled="true"` while a request is busy and keep their focus, and the click guard ignores clicks on them. A button whose own request is running also carries `aria-busy="true"`.
- Read-only from commands (M3): the engine's `readonly` event with `desktop: true` (a `desktop_readonly` answer to a command) switches the window to the read-only desktop: the create items are disabled, Home shows no create or delete buttons, and the dashboard view shows the read-only banner. The engine's per-entity locks are shown on the controls only, not as a window state.
- Tests: `npm run test:homedash` (the `host`, `home` and `app` suites), `TestHomeDashWiring`, `TestDesktopHomeDashControlsBrowser` (`ui/desktop_homedash_controls_browser_test.go`, run commands in `ui/js/homedash/AGENTS.md`) and `TestDesktopHomeDashBrowser` (`ui/desktop_homedash_browser_test.go`, run commands in `ui/js/homedash/AGENTS.md`), and `go test ./internal/desktop -count=1`.

- HomeDash M4 designer host (`homedash.js`; the engine side is in `ui/js/homedash/AGENTS.md`, "Designer (M4)"):
  - Mount options: `canEdit: true`; `ui.menu` maps to `ctx.showContextMenu` through `toDesktopItems`; `ui.focusWindow` to `ctx.focusWindow`;
    `ui.sheetHost` returns the host's `.hdx-app` element.
  - Window menus (`ctx.setWindowMenus`), item sets as in contract C3 of the engine guide: the Dashboard menu (home mode: New, Open,
    Import, Reload; with a dashboard: Rename, Duplicate, Delete, Export and Import added), the Edit menu (undo, redo, cut, copy,
    paste, duplicate, delete, select all, Look) and the View menu (Edit mode, Layout, Zoom to fit, Actual size, Fit to screen, Present).
    Zoom to fit and Actual size are checked items of one pair (`zoom_fit` is checked while the page is scaled, `zoom_actual` while it
    shows at 100 %); both are enabled only while the designer can scale the page (fit zoom below 1). Items come from
    `edit.actions`, so `disabled` and `checked` follow the engine. Keyboard shortcuts are display only: items carry `shortcutHint` and never `shortcut`, because
    `handleWindowMenuShortcut` only matches `shortcut`. The desktop shell keys stay in the engine's own root listener.
  - Context menus: `wireContextMenuBoundary(root, {onContextMenu})` asks `inst.contextMenu(ev)` and shows its items. `toDesktopItems`
    maps engine icon ids to desktop icon names with a text-glyph fallback, shows `shortcutHint` as the shortcut label, and leaves out
    items whose action is unavailable (plan rule B7; `{separator: true}` entries are kept).
  - Close guard: `ctx.setWindowBeforeClose(id, () => inst.beforeClose())`, cleared with `null` on dispose. A dirty lane or a lane at
    risk makes the close ask first (the engine's leave sheet, see the save lane in the engine guide).
  - Edit chrome in the host bar: `button.hdx-btn.hdx-edit[data-action=edit][aria-keyshortcuts="Control+E"]` (shown in view mode when the
    dashboard can be edited and no other window holds it); `div.hdx-elsewhere` with `button[data-action=show-editor]` when another
    window is editing; `div.hdx-save[data-phase]` in view mode when a lane of the open dashboard is not saved, with
    `button[data-action=retry-save]` while retrying. `.hdx-app[data-hdx-edit=design|view]` is written on every change, and
    `.hdx-app[data-hdx-edit="design"] > .hdx-bar` is hidden (the engine edit bar replaces it). Host banners stay visible in design mode.
  - Empty dashboard and first run: "Empty" on the home screen creates the dashboard and enters edit mode at once (`createEmptyAndEdit`,
    when `canEdit` and the view is not already editing). "Import…" is on the home screen (first run and list head) and in the
    Dashboard menu in home mode (`onImport` → `run('import')`).
  - Home-list delete keeps the host's own `sheet.confirm` and then removes the card (Q6). The open dashboard uses the engine confirm.
  - Sheets: the engine's `E.sheet` layer sits in `.hd-root` while a dashboard is open. On the home screen the engine root is hidden,
    so the import and other home-mode sheets are built on `.hdx-app` (`sheetHost`). The plan text says "inside `.hd-root`" only; the
    home-mode case is the code's behaviour (see "Plan differences" in the engine guide). Those sheets are styled under `.hdx-app`:
    the `.hd-sheet`, `.hd-btn` and `.hd-f-*` rules are scoped to `:is(.hd-root, .hdx-app)`, so the import sheets paint from the tokens
    on the host too.
  - Gate harness: the browser gates in `ui/desktop_homedash_designer_gates_test.go` are skipped unless `HOMEDASH_M4_SHOTS` is `1`
    or `all`; they need `HOMEDASH_M4_DIR` (the sheets go there, never into the repository), and `HOMEDASH_M4_LANG` and
    `HOMEDASH_M4_STATES` are optional. `HOMEDASH_M4_LANG` loads the desktop shell words of the same language as well as the HomeDash
    words, so one pass is one language end to end (the window menu follows it). The environment list and the run commands are in the
    engine guide, "Gate probes and the widget fit survey (M4)".
  - Tests: `npm run test:homedash` (the `host`, `home` and `app` suites), `TestHomeDashWiring`, `TestDesktopAppMaterialsAdoptedByApps`
    and the gate test above. The M4 browser tests are `TestDesktopHomeDashDesignerBrowser` (`ui/desktop_homedash_designer_browser_test.go`,
    the designer flow with the 60-widget drag budget and the zoom step), `TestDesktopHomeDashWidgetFitBrowser`
    (`ui/desktop_homedash_widget_fit_test.go`, the widget fit survey) and `TestDesktopHomeDashLiveHABrowser` (`internal/server`).

## ECalc

- `ecalc/` holds 31 classic scripts in this load order (module-loader entry `ecalc`, pinned by `TestECalcIsWiredIntoTheDesktopCore`; the count is checked as at least 21): the DOM-free core `ecalc-expr.js`, `ecalc-units.js`, `ecalc-eseries.js`, `ecalc-solve.js`, `ecalc-tables.js`, `ecalc-codes.js` (`window.ECalcCore`, a mirror of `internal/ecalc`; no `eval`, no `Function`), `ecalc-typeset.js`, `ecalc-symbols.js`, `ecalc-chart.js` (`window.ECalcChart.svg(spec, sample)`, a DOM-free SVG string builder), the twelve schematics files `ecalc-schematics-<category>.js` (basics first, then digital, drives, filters, opamps, passive, power, rf, semiconductors, sensors, timers, wiring; each exactly `window.ECalcSchematics = Object.assign(window.ECalcSchematics || {}, {JSON});`, one file per calculator category, ids unique across the files), `ecalc-store.js`, `ecalc-calc-page.js`, `ecalc-table-page.js`, `ecalc-materials.js` (`window.ECalcMaterials`, before the drawings), `ecalc-code-draw.js`, `ecalc-code-page.js`, `ecalc-pinout-draw.js`, `ecalc-pinout-page.js`, `ecalc-shell.js`, then the composition root `ecalc.js` (`window.ECalcApp = { render, dispose, launch }`). Style: `css/desktop-app-ecalc.css`, tokens only, motion gated. The catalog comes from `GET /api/ecalc/catalog?lang=` once per window; every string is a `desktop.ecalc_*` key.
- The core must give the results of Go. `scripts/test-ecalc-core.mjs` (`npm run test:ecalc`) runs `internal/ecalc/testdata/vectors/**` and `testdata/catalog.en.json` against it: change an expression rule, a unit or the solver in Go, in JavaScript and in the vectors together. Inputs persist as raw texts under `aurago.ecalc.v1`; a stored state with a text that no longer parses (under the unit stored for its field) is not used, the page opens with its defaults; a computed value that becomes an input keeps 12 significant digits, except that absolute temperatures retain a decimal that recovers the original SI value. Unit changes commit the new unit and its input together. Verify the Fahrenheit–Kelvin round trip with `TestDesktopECalcTemperatureUnitSwitchBrowser`. Lists keep the decimal point in every language because the comma separates their items.
- Tables and codes in the core: `ecalc-tables.js` (`window.ECalcCore.tables`, loaded after `ecalc-solve.js`; `register(items)` after the catalog loads); `ECalcCore.expr.evaluate(node, env, refs)` takes the table aliases of the selected choice options (`ECalcCore.solve.choiceRefs`); `ecalc-codes.js` (`window.ECalcCore.codes = {decode(item, code, units), encode(item, req, units)}`, DOM-free, loaded after `ecalc-eseries.js`, results `{kind, code, bands, value, dim, fields, warnings}` with `value` null for NaN, errors are `Error`s with `code` `invalid_code` | `invalid_value` | `unsupported`). The parity script also runs `table_functions`, `table_function_errors`, `table_solve` and `tables/*.json`; `scripts/test-ecalc-codes.mjs` runs `internal/ecalc/testdata/vectors/codes.json` against it and `npm run test:ecalc` runs four scripts: the core, codes and pinouts parity scripts and `scripts/test-ecalc-materials.mjs` (the inks' contrast on their faces, the fills, the defs and the ids of `ecalc-materials.js`).
- The page never observes itself (its layout changes its own height and would loop the ResizeObserver); the shell observes the page host and the root. Field chips sit at the anchors of the schematic only when the page is as wide as the drawing plus the stage padding, otherwise they are listed under it; below 720 px the shell is one stack with a back button. Ctrl/Cmd+K focuses the search and stops propagation so the desktop Spotlight stays closed.
- Page extensions, all driven by the catalog JSON: the `units` list of a variable narrows its unit dropdown (`""` admits the automatic prefix and the fixed prefixes, every other entry is an explicit unit); the `ignore` list of the selected choice option dims those fields (title `desktop.ecalc_unused_field`) and keeps them out of the copied results, the E-series suggestions and the computed/error tints; `finder: combine` adds the standard-value combiner under the fields (`ECalcCore.eseries.combine`, five series and five parallel pairs); `chart {x, y, to, samples}` adds the chart under the formula (y over x from 0 to `to`, every other value held at the page's value; it is hidden while y needs a value that is unknown or `to` is not above zero); radix fields (`integer` dimension, `hex`/`bin`/`oct`/`dec`) use the text keyboard, show examples from the selected base, distinguish invalid digits from values above 2^53-1, and mark prior results stale while an invalid draft remains.
- Pre-fill bridge: `ECalcApp.render(host, id, ctx)` reads `ctx.launch` and `ECalcApp.launch(windowId, payload)` applies `{page, values: {var: raw text}, choices: {choice: option}}` to an open window (a payload that arrives while the catalog loads waits for it). `ECalcCalcPage.launchState` builds the state: the defaults, then each given value entered as if typed (recency in the given order, no locks); unknown ids, vars, choices, options and unreadable texts are skipped; a bare launched number is read in the catalog unit of its variable (like `Catalog.Check` in Go), never in the display unit the user picked last, and the shell resets the stored display unit of every launched variable (`state.launched`) to the catalog default so the field shows what the agent meant; a page id alone just opens the page and keeps what it holds. The desktop core (not this app) fills `ctx.launch` and calls `launch`.
- The agent tool `ecalc` opens ECalc pre-filled through an `open_app` desktop event whose payload carries `ecalc: {page, values, choices}` (values in the order typed). `sdk-events-bootstrap.js` rebuilds it with `sanitizeECalcLaunch` (page `^[a-z][a-z0-9_]{0,63}$`; at most 32 values of at most 256 characters and 32 choices with ids of at most 32; names start with a letter) and passes it as `launch.launch` to `openApp`; a new window gets it as `ctx.launch` in `render`, a window that is already open as `ECalcApp.launch(windowId, payload)` (`window-shell-runtime.js`, ECalc is single-instance). The launch is one-shot and not part of `SESSION_CONTEXT_KEYS`. Verify `TestECalcLaunchBridgeSourceMarkers`, `TestECalcLaunchSanitizerRejectsWhatItDoesNotKnow` and `TestDesktopECalcLaunchBrowser`.
- A schematic is a grid spec (20 px units) keyed by the calculator id and kept in the file of its calculator's category. Symbols: `switch` (pins a, b) and `pot` (four units wide: a (0,0), b (4,0), wiper w (2,-2)); content parts may not add symbols. Keep a drawing at most 32 units wide: at the default 1100 px window the field chips stay anchored on the drawing up to 32 units (at 33 they no longer fit and are listed under it), and keep every chip clear of the wires. `TestECalcSchematicsMatchTheCatalog` reads all twelve files and checks ids (duplicates fail), the category of the file, anchors and symbols against the catalog; `TestDesktopECalcBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`) checks that the chips of every schematic stay apart (and those of the divider in every desktop skin), plus live solving, locks, the star-delta set switch, the compact stack and Ctrl+K.
- Pages by kind: the shell (`pageCreator`, `pageOptions`, `unavailablePage`) creates the page of the selected item with `ECalcCalcPage.create` (calculator), `ECalcTablePage.create` (table), `ECalcCodePage.create` (code) or `ECalcPinoutPage.create` (pinout) and one options object `{item, units, store, t, icon, schematics, uid, decimalComma, getItem, onFavorite, pinTypes, wires}`; a creator returns `{el, dispose}` and optionally `layout()`, `refresh()`, `focusFilter()`; a kind without a creator shows `desktop.ecalc_page_unavailable`. The shell registers the catalog tables with `ECalcCore.tables.register` once after the catalog loads (a throwing registry is ignored), sections the Tables and Pinouts lists by `group` (conductors, components, materials, general; data, audio, pc_power, boards, modules, displays, debug, ics, discretes, vehicle_mains (the ten pinout groups, `PINOUT_GROUPS` in `ecalc-shell.js`, equal to `PinoutGroups` in Go); then unknown groups by id), and sends `/` to the filter box of the open table or pinout page.
- Table page: the item JSON is read directly (rows in SI, `null`, localized strings; `key`, `finder`, `generate`, `guide`, `mains`, `notes`, `doc`, `source`). Cells go through `ECalcCore.units.format`: a generated table (`generate` set) follows the significant-digit setting, a transcribed one is a published number and is shown with at least 9 significant digits (`TRANSCRIBED_SIG`, the shortest decimal prints: 434.79 MHz, 2.4835 GHz) in the unit of its column, whatever the setting says, and a number converted into another unit of the dropdown (mil, AWG) follows the setting again; a column's unit (dropdown from its `units` list with the semantics of a variable's `units` list, or static text) is written once in the header and remembered per table and column in the store (`units` under the table id); a column without any value is hidden and counted under the table; the filter matches any shown cell text; sorting is ascending, descending, table order with empty cells last; "Copy table" copies the visible rows in the shown units as tab-separated text. The finder header is `ECalcCalcPage.create({item: <finder calculator>, header: {choices, onResult}})` on a store scoped to `<calculator id>@<table id>`: the fixed choices are pinned and hidden, the first row of `finder.column` equal to the solved `finder.var` within 1e-9 relative is highlighted (`data-match`, `aria-current`) and scrolled to the middle of the scroll area, and a finder without a value shows the warnings of its checks and highlights nothing (the solver skips a check whose condition depends on a non-finite quantity: write finder checks on the inputs).
- Verify `TestDesktopECalcTablesBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`): it injects fixture tables into the served catalog and, at the end, opens every table of the real catalog. Its fixture desktop `newECalcBrowserFixture` (`ui/desktop_ecalc_fixture_test.go`) is meant to be reused by browser tests of later ECalc pages.
- ECalc shell resize observers coalesce compact-mode and page layout writes into one animation frame; cancel that frame on disposal. Never change observed layout during ResizeObserver delivery.
- Drawing materials: `ecalc-materials.js` (`window.ECalcMaterials = {MATERIALS, INKS, ink, safeId, scope}`) holds the fixed colours of the real materials (tin, steel, gold, carbon, film, choke, epoxy, ceramic, pcb, glass (DO-35 body), lens (LED dome, ink `dark`), gloss and the rest). A material is data like the `hex` of a band or of a pin type: it reads the same in every desktop skin. New fixed colours go into `ecalc-materials.js` and nowhere else: `ecalc-code-draw.js` may hold no colour literal (`TestECalcCodeDrawIsADomFreeStringBuilder`), `ecalc-pinout-draw.js` only the fallbacks `FALLBACK_HEX` `#9e9e9e` and `FALLBACK_INK` `#000000` (`TestECalcPinoutDrawIsADomFreeStringBuilder`). A material that can carry print has an `ink` (a key of `INKS`: `light`, `dark`, `sepia`); `scripts/test-ecalc-materials.mjs` requires a contrast of at least 4.5 between the ink and every stop of the material, so print may sit anywhere on it. Every drawing takes `uid` from its page (unique per window and item) and passes it to `ECalcMaterials.scope(uid)` (gradient ids `<safeId(uid)>-<material>`, `-x` for the left-to-right run) and to its clip id (`<safeId(uid)>-body` on a band), because ids are document-wide and two windows can show the same drawing; the markup stays deterministic for the same spec (the code page's `setMarkup` skips a re-render when the string is unchanged). CSS beats presentation attributes: an element painted by attribute (the `fill` of a material, a band or a pin type, the `ink` of a print) must not match a CSS rule that sets the same property (e.g. `.ec-pin-body.ec-rim-stage` sets `stroke` only where no rim attribute is written), and `desktop-app-ecalc.css` stays tokens-only. A gradient in objectBoundingBox units paints nothing of zero width or height, so a lead is a filled rect or path, never a stroked line. Legibility in every skin comes from a thin edge in the text token on top of each silhouette: `ec-draw-edge` (code drawings) and `ec-shell-edge` (pinouts), `stroke-opacity: .55`; `TestDesktopECalcCodesSkinsBrowser` and `TestDesktopECalcPinoutSkinsBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`) require at least 3.0 against the stage in every skin, so re-run both before lowering the opacity. Pinouts: a text or mark drawn on a material takes that material's ink (field `on`: `fill` attribute and `data-on`); a contact lying entirely on a material takes its ink as rim (field `under`: `stroke` attribute and `data-on`); anything on the bare stage keeps the text token through the class `ec-on-stage` (marks and outside numbers) or `ec-rim-stage` (rim), as the header of `ecalc-pinout-draw.js` describes.
- Code drawing: `ecalc-code-draw.js` (`window.ECalcCodeDraw = {bandsSVG, chipSVG, safeColor, POSITIONS}`, DOM-free SVG string builders: the colour of a band is its `fill` attribute and comes from the `hex` of the code item's data and nowhere else; the bodies, leads, the chip body and the disc print are materials of the drawing's scope (`fill` attributes from `ECalcMaterials`, the print in the `ink` of its material); the edges, glints and captions use the `ec-draw-*`, `ec-band-*`, `ec-chip-*` classes of css/desktop-app-ecalc.css, tokens only).
- Code pages: `ecalc-code-page.js` (`window.ECalcCodePage = {create}`, after `ecalc-table-page.js`). `ECalcCodePage.create(options)` (the options object of every page creator) picks a controller by `item.code` (`resistor_bands`, `inductor_bands`, `smd_resistor`, `smd_inductor`, `capacitor`, `ceramic_temp`, `date_code`) and reads `item.data`. The two SMD kinds share `smdController(ctx, cfg)`: `smd_resistor` passes `SMD_RESISTOR` (`resistance`, sample code `472`, value `4k7`, tolerance `1 %`) and `smd_inductor` passes `SMD_INDUCTOR` (`inductance`, sample code `4R7`, value `4.7u`, tolerance `K`), so the dimension, the sample code and the value and tolerance placeholders come from the config; every reading and writing is `ECalcCore.codes.decode` / `encode`, whose errors (`invalid_code`, `invalid_value`, `unsupported`) are shown inline under a translated lead and tint the field they came from. The colour bands are buttons (`g.ec-band`, tab stops, `aria-haspopup="listbox"`): click, Enter, Space (on release) or ArrowDown opens `.ec-code-menu` (`role="listbox"`) with the colours of the band's role, arrows move, Enter picks, Escape closes. Result markup is written only when it changed (`setMarkup`). The values entered persist per item as `store.saveCalc(item.id, {inputs, choices})`.
- Field names of a result are translated by id (`desktop.ecalc_code_field_<id>`, listed one by one in the page); warnings, notation texts and error messages are the engine's English.
- A capacitor marking with several manufacturer ratings lists them until a rating is selected. Verify `TestDesktopECalcCodesBandsBrowser`, `TestDesktopECalcCodesMarkingsBrowser` and `TestDesktopECalcCodesSkinsBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`; the last measures the drawing in all 15 skins); `scripts/test-ecalc-materials.mjs` and `TestECalcMaterialsHoldTheOnlyDrawingColours` (no browser) check the material table; the loader tests pin the order of the scripts.
- Square packages use `layoutQuad` for QFP and QFN. Keep the four equal sides in counter-clockwise pin order from the dot at the upper left. Only QFP has projecting leads. Verify the contacts, orientation and leads with `scripts/test-ecalc-pinouts.mjs`.
- Pinout pages: `ecalc-pinout-draw.js` (`window.ECalcPinoutDraw = {layout, svg, OUTLINES, fitNumber, safeColor, textWidth}`) is a DOM-free layout and SVG builder that draws every one of the twenty outlines of `ecalc.PinoutOutlines`; `ecalc-pinout-page.js` (`window.ECalcPinoutPage = {create}`) is the page creator. A contact's fill is the `hex` and its number inside it the `ink` of its pin type, both as attributes from the catalog data (`pinTypes`), and a wire stub has the colours of `wires`. The shells are materials of the drawing's scope (the `mat` of each part, see Drawing materials; the contacts lie on the `face` material); the rest is tokens: the `ec-pin-*` and `ec-shell-*` classes of css/desktop-app-ecalc.css (`ec-shell-edge` on each silhouette, `ec-leader`, the names, the `ec-shell-hole` holes). The pinouts CSS section is the last one of the stylesheet. The `to` shape draws the packages of `pinoutToPackages` (Go, `internal/ecalc/pinouts.go`) in `ecalc-pinout-draw.js`, dispatched in `layoutTo`: `to92`, `to220`, `to247`, `to126` from the front with the leads down (`layoutTo`; `sip` from the front with a flat body, also `layoutTo`, the `key` is the chamfer); `to3` from the pin side (`layoutTo3`, flange with two holes, the case as a contact on the flange); `sot23`, `sot223`, `to252` and `to263` from above with the marking side up (`layoutSot`; where the package has a tab, it is the last pin, in tin); `sot23_5` and `sot23_6` from above, counter-clockwise from the lower left (`layoutSot6`); `do35`, `do41`, `do15`, `do201`, `sod123`, `sma`, `smb` and `smc` as two leads `[left, right]` (`layoutTwoLead`, the `TWO_LEAD` table; `do35` has the glass body, the others are epoxy with a tin band); `led5` from the front with leads down (`layoutLed`, the lens material, `key` is the flat side). The `key` of a `to` shape is read by these layouts only: `right` or `none` for the two-lead packages (the band at the right end), `left`, `right` or `none` for `led5` and `sip`; a package without a mark has `key` `null`. The shape `soic` is drawn by `layoutDip` (`LAYOUTS.soic`): like `dip`, notch at the top, pin 1 at the upper left, counter-clockwise, with a narrower body and gull-wing leads (`ec-shell-lead`). The `drawn` of a `to` shape is `front`, `top`, `side` or `bottom` as the package says. A hovered contact shows its details in the panel; a hovered row does not, because the height of the panel would move the rows under the pointer. `ROW_STYLE` sets the contact sizes of each `rows` outline; its optional `tune(number, dims, p)` hook gives one contact its own geometry (`{w, h, dx, dy, kind}`) or leaves it at the base size: `dvi` uses it for the flat C5 blade, and `card` for every pad except the long pads 4 and 6, which keep the base height.
- Key data (Kenndaten) on the pinout page: `ecalc-pinout-page.js` publishes `window.ECalcPinoutPage = { create, specValue, specGroups, SPEC_SIG }`. A `section.ec-pin-specs` sits between `.ec-pin-main` and the notes and stays `hidden` when the variant has no spec (`specsNow()`: the variant's `specs` when present, else the item's; the Go side already merged them). Its tables are the sections `info`, `limit`, `char` in that order (`desktop.ecalc_spec_info`, `_limits`, `_chars`), one row per spec with its symbol (`Typeset.labelHTML`) and name, the value and, only when a spec of that section has one, the condition column. `specValue` writes a text as it is, a `limit` plainly ("45 V"), a `char` with one bound with `min.`/`typ.`/`max.`, min and max as "110 … 800" and typ as a trailing "(typ. 290)". Numbers go through `units.format(v, dim, unit, SPEC_SIG)` with the decimal comma of the page. `renderAll` re-renders the block on a variant change, and the copied pinout text gets the block after the rows. Style: the `ec-pin-specs*`, `ec-pin-spec-*` and `ec-spec-*` classes of `css/desktop-app-ecalc.css`, tokens only.
- The other view of a pinout mirrors positions (x to width minus x, names swap sides), and no text carries a mirror transform; only the shell group, which holds no text, is flipped. The one exception inside a shell is `usb_a`, whose tongue depends on the view (upper half in the receptacle, lower half in the plug). A number sits inside its contact only if `fitNumber` says that it fits; one rule per drawing: when one number of a `rows` drawing does not fit, the numbers of all outer rows go outside. The real data was written against the outline orientations listed in `internal/ecalc/AGENTS.md`: changing a shell means checking the `rows` of every item that uses it.
- Verify `TestDesktopECalcPinoutsBrowser`, `TestDesktopECalcPinoutDrawingsBrowser`, `TestDesktopECalcPinoutCompactBrowser`, `TestDesktopECalcPinoutSkinsBrowser` (fixtures from `scripts/ecalc-pinout-fixtures.js`, also read by `scripts/test-ecalc-pinouts.mjs`) and `TestDesktopECalcPinoutRealBrowser`, which draws every real pinout in every variant and view and refuses overlapping names (`AURAGO_RUN_BROWSER_SMOKE=1`; `AURAGO_BROWSER_ARTIFACT_DIR` keeps screenshots). Also verify `TestDesktopECalcPinoutSpecsBrowser` (key data: the sections, the condition column, the variant switch; `AURAGO_RUN_BROWSER_SMOKE=1`), and the fixtures of the new packages and of the key data: `fx_pin_specs` (long spec names, conditions, variant specs), `fx_pin_discrete`, `fx_pin_display`, `fx_pin_to126`, `fx_pin_to247`, `fx_pin_to3`, `fx_pin_to252`, `fx_pin_dpak`, `fx_pin_to252_5`, `fx_pin_to263`, `fx_pin_to263_3`, `fx_pin_to263_5`, `fx_pin_to263_8`, `fx_pin_sot23_5`, `fx_pin_sot23_6`, `fx_pin_do35`, `fx_pin_do35_none`, `fx_pin_do41`, `fx_pin_do41_none`, `fx_pin_do15`, `fx_pin_do15_none`, `fx_pin_do201`, `fx_pin_do201_none`, `fx_pin_sod123`, `fx_pin_sod123_none`, `fx_pin_sma`, `fx_pin_sma_none`, `fx_pin_smb`, `fx_pin_smb_none`, `fx_pin_smc`, `fx_pin_smc_none`, `fx_pin_led5`, `fx_pin_led5_right`, `fx_pin_led5_none`, `fx_pin_led_rgb`, `fx_pin_sip`, `fx_pin_sip_right`, `fx_pin_sip_none`, `fx_pin_sip3`, `fx_pin_soic8`, `fx_pin_soic16`, `fx_pin_soic64` (`scripts/ecalc-pinout-fixtures.js`, read by `scripts/test-ecalc-pinouts.mjs`). The static checks `TestECalcPinoutDrawIsADomFreeStringBuilder` and `scripts/test-ecalc-materials.mjs` (`TestECalcMaterialsHoldTheOnlyDrawingColours`) need no browser.
- Pinout strings: the new strings must be in all 16 `ui/lang/desktop/*.json` and listed in `ecalcPinoutKeys` (`ui/desktop_ecalc_pinouts_test.go`), which `TestECalcPinoutLocaleKeys` checks: `desktop.ecalc_group_displays`, `desktop.ecalc_group_discretes`, `desktop.ecalc_spec_title`, `_info`, `_limits`, `_chars`, `_param`, `_value`, `_cond`, `_min`, `_typ`, `_max`, `_note`.
- Calc page without fields: a calculator with `dof: 0` (`choicesOnly` in `ecalc-calc-page.js`: no variable is an input) shows no input fields and no lock pins. Its only inputs are the choices, and `applyEdit` in `ecalc-solve.js` returns the state unchanged for `!calc.dof`. `logic_level_check` is the one such calculator.
- Table page symbol cells: a column with `dim: symbol` renders each cell as an `ec-sym-pair` of two `ec-sym` SVGs, IEC and ANSI, labelled `ec-sym-std`, inside `ec-sym-fig`. The figure's viewBox comes from `ECalcSymbols.box(sym, part)`, which returns the box of a symbol for a part (the table passes no part, so the library's sample part is used); `ECalcSymbols.sample(sym)` gives that sample part. The table always draws both standards; the Schematic symbols setting applies only to the calculator schematics.
- Code controllers: `CONTROLLERS` in `ecalc-code-page.js` maps `date_code` to `dateController`, which reads and writes through `ECalcCore.codes.decode` / `encode` like the other kinds.
- Symbol drawings: the polarised capacitor (IEC and ANSI), the zener (IEC) and the voltage and current source (IEC) are the corrected forms in `ecalc-symbols.js`.
- Open decision: the op-amp stays a triangle in both standards; IEC 60617 draws a rectangle, and the choice is the user's.

## Storymaker

- In writable catalog scenes the optional Forma library tab imports an
  exact revision, then inserts its returned project item. Only the editor
  can query the owner library. Resolve player requests for project models
  exclusively from current story references and verified project paths.
  Preserve pre-existing copies when the import grant is off. Check
  `TestStorymakerFormaPropBrowser` with real WebGL.

- Catalog v2 uses three fixed 3D pets, PNG thumbnails and catalog-listed `texture:<path>` / `model:<path>` dependencies. Retired human IDs are lookup aliases only; the picker lists canonical characters. `storymaker-assets.js` caches original buffers per catalog version; `storymaker-api.js` bounds streaming image reads, and each worker receives its own copy. Artwork ownership: `assets/storymaker/AGENTS.md` and `ASSET-CONTRACT.md`. The story document, library editing, pending/error feedback and Video Studio handoff retain their existing contracts.

- `storymaker*.js` are eighteen classic scripts in this load order (module-loader entry `storymaker`, pinned by `TestDesktopStorymakerRegistration` and `TestStorymakerLoaderListsEveryScript`): `storymaker-core.js` (the namespace `window.StorymakerParts`, the DOM builder `S.el` that has no html option, icons, the bus, error texts), `-model.js` (pure: JSON Pointer to text position, issue lists, the catalog index, the story edits), `-api.js`, `-assets.js` (catalog, fonts and code bundles for the player), `-player.js` (the iframe bridge), `-projects.js`, `-strip.js` (scene strip and transport), `-inspector.js` (inspector and library), `-code.js` (CodeMirror), `-export.js` (export panel and finished-job actions), `-audio.js` (preview audio, waveform model), `-voice.js` (voice panel, narration status, captions toggle), `-music.js` (music panel), `-agent.js` (agent panel and project-list start form), `-dialog.js` (export dialog), `-handoff.js` (tracks and handoff), `-issues.js` (issues panel), then the composition root `storymaker.js` (`window.StorymakerApp`). Style `css/desktop-app-storymaker.css`: `stm-` prefix, tokens only, container queries on the window, motion gated. The backend contract is `internal/storymaker/AGENTS.md`, the player `ui/js/storymaker/AGENTS.md`.
- Untrusted text (story, narration, names, issue messages, server errors) reaches the page only as `textContent`. `TestStorymakerSourcesAreSafeAndSmall` greps these modules and `ui/js/storymaker` for innerHTML, insertAdjacentHTML, template strings (app modules), eval, browser dialogs and storage, and holds every module under 1100 lines.
- The player iframe is `sandbox="allow-scripts"` and nothing else, `src` `/api/desktop/storymaker/player`. The parent accepts a message only from `iframe.contentWindow` and only in the schema of `S.player.checkIncoming` (contract section 8: fixed types, size caps, unknown fields dropped), posts with targetOrigin `'*'` (the iframe origin is opaque), sends `load` after every `ready` and answers `need_assets` only with what the catalog lists or the bundles of the story's code scenes. Ask for thumbnails after the first `time` message that follows a compile: the host cannot draw before its assets are in. The playhead is `inst.frame`: `requestSeek` moves it at once and sends the newest wanted frame to the host one seek at a time, never while the host loads (from the `load` message to its first `time` message, which the host answers out of order or drops); that first message brings the host to `inst.frame`. The bridge keeps no resume frame.
- Edits go through `inst.editScene(id, fn, {immediate})`: it clones the story, applies `fn` and saves with If-Match (700 ms debounce while typing, one save in flight, the server's story with its defaults replaces the local one when nothing newer was typed). 412 shows the conflict banner (reload, or keep mine), 422 keeps the text and shows the issues, `desktop_readonly` turns the window read-only. Never add a field the story format lacks: the server decodes strictly.
- The code tab keeps its drafts across tab and file switches, walks an issue's JSON Pointer to a text position (`S.model.locate`) and shows bundler errors at line and column. Attach 422 diagnostics to the exact submitted draft and clear them after a successful save. A new code scene is written from `S.codeTemplate` with If-None-Match before the story names it; when that answers 412 (the server keeps the file of a deleted code scene, there is no DELETE for code files) `addScene` tries the next id.
- `Back` asks whenever the last edit is not on the server (offline, read-only, 422, conflict), like closing the window does. `openProject` takes a sequence number: the list stays clickable while a project loads, and only the answer to the latest open builds the editor.
- Export (`S.createExport`): capability states come from `GET /status` (FFmpeg, browser, read-only, story errors, the duration limit), progress from the project's SSE stream with a 2.5 s poll as safety net, the result is a project-folder path with "show in Files" through `ctx.openApp('files', {path})`. All copy lives in `lang/storymaker/*.json` (16 locales); the catalog names are `lang/storymaker_catalog` and are never defined here.
- Voice selection: Storymaker uses Phonon only. Creating without speech sends explicit `silent:true`; omitting a language selects the UI language. The voice panel selects the off-screen narrator and explains automatic catalog-gender/language voices for characters. Applying a new project language clears cast voice overrides for server reselection; a narrator-only change preserves cast voices.
- Speech: `S.bindAudio(inst)` owns `inst.audioInfo`, `inst.audio` and `inst.refreshAudio()`. It refreshes on project open, on a successful save and on every terminal status of a narrate job, and it ignores an answer for another project. `reloadPlayer` sends `audio_info: {narration}`, and `bindAudio` reloads the player when the narration JSON of a fresh answer differs from the one last sent, because the player loads before any answer exists. The iframe stays without audio or connect access: the parent plays the pieces, decodes a window of 2 s back to 20 s ahead, and reschedules above 120 ms drift. Audio URLs come only from `api.narrationUrl` with values from the parent's own `/narration` answer, never from player-message text. Audition plays a stored piece and never synthesises, so no paid route exists outside the job loop. Generate and the audition run the stored voice, so both wait while the panel shows a voice the story does not hold. A Phonon voice that is not installed is listed only while the draft holds it. The export listener takes `kind === 'render'` only; the voice panel takes `narrate` and shows its own text for `interrupted` and `cancelled`. `err.data` carries the extra fields of an error body (`languages`, `alternatives`, `limit`, `missing`).
- Music (`S.createMusicPanel`, side tab `music`): generated music starts only from the button that shows the mood and the prompt, because autosave changes the key at every pause in typing and the call is paid. A file or a track starts one job per source without a click. `file` and `track` stay exclusive. `music_issue: "source_missing"` names the source and offers another file. A refused start shows the server's reason under the sentence, a film over `max_duration_seconds` closes Generate, and a file replaced on disk offers Try again, because its source already had its one job. Story-level edits go through `inst.editStory`.
- Storymaker's catalog library filters animated props and scene ambience. Audition only catalog WAV paths and stop on tab change, play or disposal. Add ambience as the first beat and effects alongside the previous beat. On seek, resume active loops modulo their duration and fade out by `end_ms`.
- Preview sound (`storymaker-audio.js`): a layer around the narration engine adds one `<audio>` bed through `MediaElementSource`, a WebAudio duck from stored levels (no carve) and SFX from `audio_events`. Bed and SFX take the gains of `computeMixLevels` from the stored speech levels, `music.loudness_i` and the catalog take, so the balance stays close to the export. Without `loudness_i` the bed plays the raw file at the story volume and the music panel says the level is approximate. SFX share the narration's anchor with no lead, and a sound up to 50 ms late still plays at once. An element that loses its `src` also calls `load()`, or it keeps its connection and the file handle. SFX URLs come only from `catalog.byId[ref].takes[take].file`, never from message text.
- Export refusals: 409 `narration_incomplete` and `music_incomplete` show what is missing and lead to the panel through `inst.showPanel(name)`. `storymaker.export.silent_film` shows only without narration, music and audio events.
- Silent switch (`data-stm="scene-silent"`, inspector): writes `scene.silent` or removes it, with an immediate save. It is the way past `narration_incomplete` that needs no audio, and the refusal names it.
- Agent panel (`S.createAgentPanel(inst) -> {el, paint, dispose}`): prompt, length, language, Start or Revise, a progress list, Cancel, the outcome card, "Export without voice" and "Restore speech". A running job also shows the busy bar `[data-stm="agent-busy"]` (a `role="progressbar"` named `storymaker.agent.working`): indeterminate while the job has no scene counts, the scenes' `scenes_done`/`scenes_total` as a real progress bar once they exist, and a quiet static fill under reduced motion (the animation lives in the stylesheet's motion gate). The server writes the story, so nothing here goes through `editStory`. A panel start runs `flushEdits()` first. Events come through `api.events(projectId, onJob, onState, onAgent)` and the bus event `agent`, deduped by `seq`. The panel reloads when `job.agent.story_etag` differs from `inst.etag`, throttled to once per 2 s and once more at the end. Model prose never reaches the panel while a job runs, and `agent.summary` arrives only with `ready` or `ready_unverified`.
- Lock during a job: `inst.agentLocked` makes the `readonly` getter true and a banner shows. `handleSaveError` treats `agent_job_active` as a conflict, so unsaved text stays and the existing banner offers reload or overwrite after the job. With no unsaved edits the app reloads by itself.
- The new-film and empty-project author forms support intentional silence. Only send `silent` for creation. Retain the usual revision flow and save current edits before switching projects.
- Project launch uses `ctx.projectId` and optional `ctx.storymakerExport`, also passed to `StorymakerApp.open` in running windows. The shell checks both UUIDs and the Storymaker app ID. Match a requested handoff against the project's latest successful render with stems and keep import on the explicit Video Studio button, since a broadcast can reach multiple desktops. Rebuild `main.bundle.js` after editing the shell.
- Verify: `go test ./ui -run 'Storymaker|TestDesktopStorymaker|TestConfigStorymaker -count=1` and the browser tour `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestStorymakerApp -count=1`. The fixture `desktop_storymaker_fixture_test.go` runs the real `internal/storymaker` package behind `/api/desktop/storymaker`; The same app runs against the real handlers in `internal/server` (`TestStorymakerAppRealServerBrowser`: FFmpeg, the installed Chrome, an export that ends in an MP4; `TestStorymakerAppRealServerStatesBrowser`: download-on-first-export, no FFmpeg, read-only, switched off, conflict, unreadable story.json). The model and the message schema run in Node inside `TestStorymakerAppModelInNode`.

### Storymaker export dialog and handoff

- `S.createExportDialog(inst) -> {open(), close(), dispose()}` is a native `<dialog>` built with `el()` and `showModal()`. Fields: quality, burn-in captions (preset from `style.captions`), SRT, VTT, stems, Open in Video Studio. Open in Video Studio forces `stems:true` and adds the job id to `inst.handoffWish` (a `Set`, session only). `createExport` keeps the button and the finished-job actions, and calls `inst.api.startRender(id, etag, key, options)`. Blockers gain `narration` and `music`, from `audioInfo`.
- Finished-job actions show stems, SRT, VTT and library paths when present, and each warning as text. A job without extras shows only the MP4. The start view reads `inst.api.listJobs` once and offers the newest `succeeded` or `interrupted` render as `data-stm="export-last"`, and `apply(job, true)` shows it in the same views. A replayed finished job stays out of the panel unless its id is in `inst.handoffWish`, and the wish ends with the job. A render that ended while no window tracked it stays on offer: `createExport` reads `inst.api.listJobs` once and follows `job` events, and the start view shows the newest finished render behind `data-stm="export-last"`. A replayed job never replaces the start view.
- `S.handoff.canOffer(job, vsStatus)`, `S.handoff.run(inst, job) -> Promise<{projectId}>` and the pure `S.handoff.buildTracks(project, assets, frameCount, names)`. Handoff is a client action on any finished job with stems, so a closed window cannot lose it, and no `handoff` render option exists. `run` uses only the existing `/api/desktop/video-studio` routes: `Idempotency-Key: storymaker-<job id>-<name>`, `folder` empty, job poll every 500 ms up to 120 s, a whole-project PUT with `If-Match` and version 3, then `inst.ctx.openApp('video-studio', {projectId})`.
- `window.VideoStudioApp.openProject(windowId, projectId)` stores `s.ctx.projectId` before `studioReady`. Once ready it runs `await loadProjects(s)` and then `switchProject` when the id is listed, so the dirty guard runs. `initialize` prefers a listed `s.ctx.projectId`. The reuse branch in `core/window-shell-runtime.js` calls `openProject` or stores `pendingProjectId`, and `core/menus-and-routing.js` merges it at launch. Both shell files are parts of `main.bundle.js`, so run `npm run build:ui` after an edit.
- Verify `go test ./ui -run '(?i)(storymaker|videostudio)' -count=1 -timeout 20m` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestStorymakerAppRealServerBrowser$' -count=1 -timeout 15m`. The track builder runs in Node against the Go validator in `ui/desktop_storymaker_handoff_test.go`, and the launch parameter in `ui/desktop_video_studio_open_project_test.go`.
## SVG Magic

- Load `js/shared/svg-magic-status.js` before `svg-magic.js` and use `desktop-app-svg-magic.css`. Poll automatic setup, show VRAM recovery as progress and use the shared conversion gate. Refresh status immediately after a memory failure. Accept one PNG or JPEG from the browser or a resolved Desktop path. Keep the pre-run `conversion_notice` visible: the model redraws the image, can change its appearance, and current preprocessing composites transparency onto white; preview background controls do not change output. Do not promise faithful or alpha-preserving conversion without a verified backend mode. Keep the notice in all sixteen `svg_magic` locales and verify it before generation in `TestDesktopSVGMagicBrowser`.
- Replace the right-hand progress display with the first `preview` and update its image object URL on each subsequent draft. Keep the latest preview on failure and show the reason above it. Only a final `result` enables copy, download, comparison and the Desktop save dialog. Revoke superseded URLs and discard drafts on cancellation, replacement and disposal. Verify `TestDesktopSVGMagicBrowser` at both widths.

## Chibi Sensei

- `chibi-sensei/` holds fourteen classic scripts in this load order (module-loader entry `chibi-sensei`, pinned by `TestDesktopChibiSenseiRegistration` and `TestChibiSenseiLoaderListsEveryScript`): `chibi-sensei-core.js` (namespace `window.ChibiSenseiParts`, `P.el` without an html option, icons including `copy`, `bag` with `remove`, bus, formatters, `ERROR_CODES`, `CHECK_IDS`, `FLAG_FILTER_IDS`, error and check wording, `runSignature` tracking progress bytes and `warning_args`), `-api.js` (the only file that fetches, reads the streamed chat POST through `createSseParser` or opens an EventSource; one method per route of `/api/desktop/chibi-sensei`, If-Match on project and row writes, reopening event stream; `chatStream` stops at `end` and closes once, a throwing handler closes with `bad_response`), `-mascot.js` (six SVG moods built with `createElementNS`, pure `moodFor`), `-projects.js` (list with loading indicator, client-side search when `>= 5` projects and updated timestamps, create dialog with `bag` cleanup and busy-`Escape` block, archive and typed-name delete, Goal step with profile-required error, dynamic suggestion update, Ctrl/Cmd+S, reload/keepDraft seq guards and profile cards), `-steps.js` (pure `derive`, `firstOpen`, `primaryFor`, `tipFor`; rail with vertical and horizontal arrow keys; guidance panel with exactly one primary button), `-table.js` (pure reducer including `edit_new` draft/dirty for Duplicate, paging, selection, row-flag filters and reset-filters button, `makeDialog` with `dlg.outside` seq guard, `setBusy`, and `bag.remove` cleanup, bulk/history busy locks, side-sheet editor with 412/422 handling, prev/next row buttons, duplicate, `data-editing`, undo and history), `-data.js` (toolbar, imports with filename/stale-preview hint and mapping preview, documents and export wrapping desktop file pickers in `dlg.outside` with duplicate-open, busy, and `projectSeq` staleness guards, checks list, split footer, in-place updating job strip), `-generate.js` (generation with capped seed count display, cleaning, suggestion review with summary/hide-unchanged toggle, drop indicator, readonly sync, and `projectSeq` staleness guards), `-training.js` (preflight grouped by area with block and note levels plus quick jump buttons for `dataset_ready` and `license_consent`, the admin dialog that enables Kaggle settings by flag name, in-place preset cards, advanced overrides mirroring `ValidateOverrides` with `inst.overridesDirty` guard, license acceptance skipping unchanged DOM, the confirmation built from `runs/prepare` with the plan token and a re-prepare on `plan_expired`; later states for Test and Use), `-chart.js` (pure SVG loss chart; Node-tested `layout` with adaptive Y decimals, buckets above 600 points), `-run.js` (run monitor: timeline over the run states and the trainer stages `boot, env_check, data, install, load_base, converter, base_eval, train, tuned_eval, save, gguf, manifest`, live progress bar, live or post-run chart preserving live SSE points, debounced `paintEvents`, log box with inline error/copy-log/auto-scroll when pinned, cancel and Stop-on-Kaggle with post-confirm checks, result, files, leftovers, history; every failure and warning code the orchestrator reports—including `smoke_failed`, `notebook_still_running`, and `submit_unknown_kept` in `WARNING_KEYS`—has its own `chibi_sensei.fail.*` or `chibi_sensei.warning.*` text, and the metrics reload once when the run leaves running, downloading or verifying; exports `fillReport`), `-chat.js` (runtime strip, admin install with post-confirm readonly check, streamed chat of one or two targets with a pure reducer and incremental turn append, answer Copy and Retry actions, own conversation per target, 20 turns and 16,000 code points per conversation, collapsible system prompt with active badge, advanced sampling, `setPrompt` always writing/clearing the system prompt and `wantFocus` deferring focus until ready), `-test.js` (Test step: run picker auto-loading more runs when ready, tab pattern hiding panels until data loads with examples auto-load and retry, report card from `P.run.fillReport`, paged examples with match marks and "Try in chat", report-seen only on a writable desktop), then the composition root `chibi-sensei.js` (`window.ChibiSenseiApp = { render, dispose, open }`; `aurago:desktop-policy` recovery clearing `forcedReadonly`/`meta.readonly`, `overridesDirty` leave guard, `checksError`/`runsError` tracking, trimmed renames, closing stray dialogs on `closeProject`). Style `css/desktop-app-chibi-sensei.css`: `csn-` prefix, `--vd-mat-*` tokens only, sticky editor sheet and bottom-dock seal, container queries on the window, motion gated. Backend contract: `internal/chibisensei/AGENTS.md`; design: `docs/superpowers/specs/2026-11-22-chibi-sensei-design.md`.
- The window is multi-instance (`matchesExistingAppWindow` exclusion list) and gets the file dialogs through `withDesktopFileDialogs`; confirmations use `ctx.confirmDialog`, typed input `ctx.modalDialog`, forms native `<dialog>` elements. Each window owns its AbortController, event stream and 2.5 s poll of active jobs and of the active run; `dispose` closes all three.
- Readiness: goal and data are derived in the browser (`P.steps.derive`) from the project, the latest check result and active jobs; training, test and use come from the server; the training primary action starts a run only when the preflight is ready and shows the active run while one exists; test follows the server (`ready` with a succeeded run, `done` after the report card was opened); the Test primary action opens the chat and needs a succeeded run; use stays `todo`. Check findings are worded from `chibi_sensei.check.<id>` with `value`/`threshold`; server `message_key`s are ignored, and server reason keys show only when the locale has them.
- Archived projects use the project read-only state and `project_archived` message. Restore remains available from the list. Only admins accept model licenses. Require a fresh import preview after any mapping change. A fresh checks event reloads the result for the current project. Retry an individual chat target in place with its earlier history, preserving the draft and other replies.
- Training: Kaggle settings change only through `POST /preflight/enable` with flag names after a dialog that lists every flag; others see what to ask for. A start needs a `prepare` answer and its plan token; the confirmation names dataset, notebook, rows, bytes, license, estimate, session limit, quota, the cancel promise and the cleanup. Cancel stays available on a read-only desktop. Outside links (license, Kaggle) appear as selectable text with copy and open buttons limited to https or same-origin paths (`P.safeLink`), never as embedded resources; the license section's class is `csn-license` (cookie-banner filters hide `consent`). `module-loader.js` is not part of `main.bundle.js`, so adding a module needs no bundle rebuild.
- Test: model output is untrusted and reaches the page only as `textContent`; nothing is downloaded until an administrator confirms the install dialog (source host, backend, size); a read-only desktop keeps the report card, the examples and Stop models, hides the composer and never sends `report/seen`; the tab pattern, the polite live region (start and end of an answer, never tokens), Enter/Shift+Enter, focus after Send and Stop, and the scroll pin are the accessibility contract. Backend labels (`chibi_sensei.runtime.backend_*`) are plain dictionary-form noun phrases without article, because three sentences insert them (after a colon or in parentheses).
- Guidance and layout (F2 audit batch): the preflight speaks of requirements ("Not met yet", "Still open: n of m requirements"); while `kaggle_enabled` is unmet one setup card above the groups holds the enable button (or the ask text) and the two Kaggle groups are closed `<details>` that show their open count (`P.training.groupOpen`); preset cards keep name, description, GPU time, split and download size and move the tuning values into a closed "Details" box (the pick button is `data-csn="preset-pick"`, the card `preset-card`); the goal hint names what is missing (`P.steps.goalMissing` / `goalHintKey`) and a required-field hint shows only after an edit or a save attempt; a disabled generator says why under the toolbar; the Hugging Face placeholders are gone (the Use step names what is planned); removing a source document asks through `ctx.modalDialog` mounted inside the documents dialog. The app is a full-height flex column (`.csn-project` > top bar, banners, `.csn-body`), `.csn-main` scrolls, the data table region (`.csn-table-wrap`) and the chat conversation grow with the window, the chat dock (`.csn-composer-dock`) sticks to the bottom of the main area, and the folded Sensei panel is one compact bar. Backend fields are read as optional: `limit_reached`, `calls_failed`, `cancel.remote_stop_unconfirmed`, `leftovers[].note`, run `progress.bytes_done/bytes_total`, `warning_args`, preflight `args.min_minutes`, error codes `too_many_projects` and `storage_failed`.
- A read-only desktop (context, policy event, `meta.readonly` or a `desktop_readonly` answer) disables every write control, including Check dataset. Every request error becomes a translated inline message. Untrusted text (rows, names, documents, suggestions, server messages) reaches the page only as `textContent`; `TestChibiSenseiSourcesAreSafeAndSmall` guards innerHTML, template strings, eval, browser dialogs, storage and the 1100-line budget.
- Live views stay put on a poll tick: `inst.applyJob` and `inst.applyRun` emit only when `P.jobSignature` / `P.runSignature` (the fields the views show) changed, the job strip and the run history keep rows with an unchanged signature, and the table keeps its rows while a reload runs (`aria-busy`) and debounces `rows` events by 400 ms. A project write in Training goes through `P.training.patchWithRetry` (412 or `conflict`: re-read, retry once, then "Reload"). The run history loads 20 runs and "Load more" asks the API for a longer list (no offset; the server caps it at 100). The Kaggle log reloads on open, on the refresh button and every 15 s while the run is active.
- Counted texts use `P.plural(t, key, count, vars)`: it looks up `key_one`, `key_few`, ... by `Intl.PluralRules` of the app locale and falls back to the plain key. Every `_one` exists in all 16 locales; Czech and Polish also carry `_few` (the plain text is their "many" form). Add a plural key for any text with a count directly before a noun.
- Copy lives in `lang/chibi_sensei/*.json` (16 locales, German with "Du"); the modules pass full literal keys to `t` and are registered in `desktopLocalI18nHelpers`. Config page: `cfg/chibi_sensei.js` (P1 fields, the training group and the local-testing group); the machine-shape allow-list is in `cfg/kaggle.js`.
- Verify `go test ./ui -run '(?i)(ChibiSensei)' -count=1`, `node scripts/test-chibi-sensei-model.mjs` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestChibiSenseiAppRealServerBrowser -count=1 -timeout 15m`; run `npm run build:ui` after shell edits.

## Email exports

- First-party file producers/viewers register `AuraDesktopEmail.attach(windowId, toolbar, getOptions[, scope])`. The main-bundle owner is `core/email-export-runtime.js`; app contexts also expose `emailExport`. Store apps and Tresor are excluded. A scoped dialog binding must dispose with its dialog. Native modal dialogs pass `dialogHost` so format/setup choices remain in their active focus scope; QR closes through `onHandoff` after the Mailer owns the files, or `onSetup` after explicit settings navigation.
- The shared toolbar control is an envelope icon. `desktop.email_export` and `desktop.email_preparing` stay its accessible name and tooltip; format and setup dialogs keep those strings as titles. EasyDrag's overflow menu keeps the label beside its mail icon.
- Apps supply formats and `createFiles(format, signal): Promise<File[] | false>`, preserving existing validation, loss warnings, editor snapshots, report revisions and source permissions. A false result means cancelled. Bind `key` to the active document/output and pass its lifetime signal. Do not implement sending in apps.
- The shared action checks fresh Mailer activation, Desktop readonly and send-capable accounts before export and before handoff. It opens a separate composer with empty recipients/body, consumes transient `exportFiles` exactly once, and uses the existing private draft upload queue. Send remains explicit; failed uploads keep Send blocked. Session snapshots must never contain export bytes.
- `AuraDesktopEmail.file/files` reads only existing same-origin authorized file endpoints with redirect refusal and bounded actual bytes; no server path/URL import API exists. `/api/desktop/mailer/state.attachment_limits` retains the existing per-file budget and 25 MiB outgoing aggregate cap.
- The Desktop router passes the built-in NASSCAD app's `metadata.workspace_entry` to `nasscad.js`. Accept only the 4.7.0 versioned entry (original, `-r2`, `-r3` or `-r4`) under `Apps/nasscad/`, falling back to `Apps/nasscad/index.html`. Both use `desktopEmbedURL` and the standard sandboxed frame. Verify `TestDesktopNasscadWorkspaceEntryBrowser` when revising the bundle.
- Pixel loads `pixel-email.js` after OpenRaster and binds exports to the history snapshot. NASSCAD's version-bound `nasscad-email-frame.js` is also injected into existing workspace frames, without replacing workspace files. Its native download/picker adapters are scoped to one export and restored on completion.
- The format/coverage matrix and operator behavior live in `documentation/desktop-email.md`. Verify `node scripts/test-desktop-email.mjs`, `node scripts/test-desktop-email-adapters.mjs`, `node scripts/test-desktop-email-browser.mjs`, `node scripts/test-nasscad-browser.mjs`, `TestDesktopEmail*`, `TestMailerStateAdvertisesExistingAttachmentLimits`, and existing app/export suites. Browser fixtures must never enqueue mail.

## Camera

- A photo or video handoff reuses the desktop upload. The request sends `unique=1` and `If-None-Match: *`, then keeps the returned `Pictures/` or `Videos/` path. The same capture is not uploaded again. A closed window drops a late result.
- Photo opens Pixel with `forceNew: true`. Video passes `importPath` and `importToken` once. Those fields are not stored on the window session context, so a restored window does not import again.
- Video Studio asks for an existing project, a new project, or cancel before import. Cancel leaves the file in `Videos`. Import uses one `Idempotency-Key`, the media library only, and the existing dirty-save guards. A second handoff does not replace an open choice or unrelated dialog. Escape follows the same cancellation path as the dialog buttons.
- While Video Studio loads, the window record retains one transient offer outside its session context; rendering consumes it once.
- Verify `TestDesktopCameraHandoffBrowser`, `TestDesktopVideoStudioCameraImportBrowser`, `TestDesktopCameraHandoffIntegrationBrowser` and `TestDesktopVideoStudioStartMenuBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1`.

## Pixel

Pixel is the image editor (`window.AuraPixelApp` is its namespace, `window.PixelApp = { render, dispose }` its entry point).
`module-loader.js` key `pixel` loads the styles `pixel.css`, `desktop-stickers.css`, `pixel-stickers.css`, `pixel-layers.css`,
`pixel-filters.css`, `pixel-generators.css`, `pixel-cutout.css`, `pixel-selection.css`, `pixel-tools-pro.css`,
`pixel-paint.css`, `pixel-smart.css` and `pixel-text3d.css`, and the scripts in the order given in the table below. Older notes in this file that say "layers (max
20)", describe a canvas-only history, or give the old 17-tool, 21-filter or 29-filter counts are obsolete. The current
limits are 64 layers and 60 history steps, and the catalogue holds 84 filters and 43 generators.

### Module structure

The loader starts with `shared/sticker-catalog.js` and `shared/sticker-library.js`, then:

| Layer | Files | Role |
|---|---|---|
| State and constants | `pixel-state.js` | `MAX_HISTORY` 60, `MAX_LAYERS` 64, `BLEND_MODES`, `IMAGE_EXTS` (includes `ora`), tool SVGs, tool groups, default tool shortcuts, the shortcut normaliser (`normalizeShortcut`, `shortcutFromEvent`) |
| Core | `pixel-core.js` | Registries (`registerModule`, `registerPanel`, `registerTool`, `registerMenuItems`, `registerCommand`), layers and masks, composition with blend modes and clipping, history with shared snapshots, selection masks, `commitLayerPixels`, `runJob`, overlays, events |
| Libraries (DOM-free) | `pixel-lib-core.js` (`AuraPixelLib` helpers, core ops), `pixel-lib-fx.js` (filters, histogram, auto tone, fade), `pixel-lib-gen.js` (`GENERATORS` catalog and renderers), `pixel-lib-cutout.js` (classic matting, colour key, refine, decontaminate, blur), `pixel-lib-inpaint.js` (PatchMatch fill), `pixel-lib-paint.js` (pigment model, papers, media table, bristle, dry and marker engines, `paint.registerEngine`), `pixel-lib-wet.js` (wet layer simulation, wet engine), `pixel-lib-text3d.js` (3D text catalogs, exact 2D SDF, deterministic procedural textures, 12 deformations, 3D projection, CPU raymarching fallback & `text3d.render` op) | Pure functions on `{ width, height, data }` images. They load in a window, in the worker and in a node `vm` |
| Worker | `pixel-worker.js` | Classic Worker, created lazily by `runJob`; NOT listed in the loader. It `importScripts` every `pixel-lib-*.js` (`TestPixelWorkerImportsEveryLib` keeps the list complete). Protocol `{ id, op, args }` → `{ id, progress }` / `{ id, result }` / `{ id, error }` |
| Shell | `pixel.js` (windows, instances, wiring, dispose), `pixel-view.js` (markup, the parameter-controls kit `defaultParams` / `buildParamControls` / `wireParamControls`, built-in panels, tools and menus), `pixel-events.js` (pointer and key dispatch, shortcuts modal, context menu) | The shell. Built-in tools, panels and menus are registered in `pixel-view.js`, and the brush tools in `pixel-brush.js` |
| Legacy paths | `pixel-canvas.js`, `pixel-tools.js`, `pixel-actions.js` | Pre-core composition, file I/O, the provider AI calls (`/api/pixel/generate`, `enhance`, `remove-bg`, `upscale`). Newer modules override parts of them; do not add features there |
| Feature modules | `pixel-brush.js` (stroke engine, `toolUi`, Brush tab), `pixel-tools-pro.js` (shapes, gradient, bucket, retouch, hand, zoom, grids), `pixel-transform.js` (move, free transform, crop), `pixel-selection.js` (selection tools, Select menu, `selectionKit`), `pixel-layers.js` (Layers dock, Layer menu), `pixel-filters.js` (Filters and Adjust tabs, Filter menu), `pixel-generators.js` (Generate tab and menu), `pixel-cutout.js` (Cutout tab, AI, classic and colour-key engines, cutout brush), `pixel-smart.js` (content-aware fill, remove-object tool, Colors tab, trim, auto-crop, canvas size), `pixel-commands.js` (command palette, fuzzy matcher, synonyms), `pixel-ora.js` (OpenRaster write and read, Save and Open glue), `pixel-paint.js` (Art brush `art-brush`, `Pixel.art`, wet manager, paper layer, commands), `pixel-paint-ui.js` (Atelier panel), `pixel-stickers.js` (sticker layers), `pixel-text3d-gl.js` (WebGL2/WebGL1 3D SDF raymarcher), `pixel-text3d.js` (`text3d` module, `text-3d` tool, interactive 3D gizmo, Generate menu/command, transient preview & raster commit), `pixel-text3d-ui.js` (`text3d` inspector panel, 3D trackball, 18 fonts, 18 texture swatches, 12 warps) | Feature modules call `Pixel.installX`/`registerModule` and register panels, tools, menu items and commands. They do not edit the shell. A module whose installer throws is logged and skipped, so a test must catch it |

Pixel scripts are classic scripts in the `window.AuraPixelApp` namespace (`Pixel`). Module installers run once per window,
after the built-in installers and before the markup exists. DOM work belongs in a panel `mount` or in `r.on('ready', …)`.

### Contracts

- **Filter stacks.** Load `pixel-filter-stack.js` before `pixel-filters.js`. The inspector edits up to eight
  independent, ordered steps (including duplicates), each with its own parameters, visibility, strength and blend.
  `pixel-lib-fx.js` owns the four Photo filters and the `fx.render` stack path. Apply the selection once after the
  last step in preview and once via `commitLayerPixels` on commit. Cancel, leaving Filters or changing layers drops
  the preview. Apply creates one raster history step. Repeat reuses a detached copy of the complete recipe.
  Three built-in recipes preview the current image. Save only explicitly named, schema-checked settings in the
  browser (`aurago.pixel.filter-recipes.v1`, up to 16). No images, selections or document references belong there.
  Stacks are not OpenRaster layer types. Verify `node scripts/test-pixel-stack.mjs` and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopPixelFilterStackBrowser$' -count=1`.

- **QR insertion.** `pixel-qrcode.js` registers immediately after `pixel-core.js`
  and adds Generate/menu-palette entries. It lazily opens shared key `qr`, captures
  the document, layers, history entry and selection, and rejects stale results.
  Insert a normal named document-sized raster layer with `commitLayerPixels`
  (`respectSelection:false`, `history:false`), then one `pushHistory`; existing
  layers and the selection descriptor survive. Placement uses bounded pixel
  dimensions/offsets and the preview aspect ratio. Existing transforms and
  OpenRaster own later editing/persistence; never add a parametric QR layer type.
  Decode the scaled PNG and original preview with the shared scanner before
  creating the layer; their complete payloads must match. Reject unreadable sizes
  without changing layers/history and recheck document and cancellation after
  verification. Commit the same verified pixels without resampling again.
  Wrap the existing `disposeCore` to abort the dialog before core cleanup.

- **Layers.** `layer = { id, name, canvas, visible, opacity, blend, lockPixels, lockAlpha, lockPosition, maskCanvas,
  maskEnabled, clip, rev, maskRev, sticker?, stickerImage? }`. Every layer owns a document-sized canvas. Create layers with
  `createLayer`, mark them with `markLayerDirty(layer, { mask })`, read through `getActiveReadCtx()` and write through
  `getActiveCtx()`. Do not reintroduce a null background canvas.
- **Pixel changes.** Route every pixel change through `commitLayerPixels(layer, source, { label, respectSelection, mask,
  history })`. It applies the feathered selection, refuses `lockPixels`, keeps the alpha under `lockAlpha` and writes
  history. The exception is an incremental stroke tool, which draws into the stroke buffer (`brush.js` `openSession`) and
  calls `pushHistory` on release.
- **History.** `pushHistory(label)` stores `{ label, width, height, activeLayerId, layers: [{ meta, snap, maskSnap }],
  selection }`. A `snap = { rev, canvas }` is shared with the previous entry while the layer's `rev` is unchanged.
  `restoreHistory` copies snapshots back into fresh canvases. Undo, redo and jump go through it. `HISTORY_BYTE_BUDGET` caps
  the unique snapshot memory at 768 MiB.
- **Selection.** `r.selection` is a descriptor (`rect`, `ellipse` or `mask`). Assign a new object instead of mutating one.
  `getSelectionMask()` returns `{ alpha, x, y, w, h }` (cached). `setSelectionMask(alpha, { mode })` takes `replace`, `add`,
  `subtract` or `intersect`.
- **Long work.** Anything per pixel × radius, iterative, or a preview goes through `r.runJob(op, args, { key, signal,
  onProgress })`. A second job with the same `key` replaces the first, which rejects with `AbortError`. The pool has two
  workers; `Worker` missing means a synchronous fallback. Ops are registered with `AuraPixelLib.registerOp(name, fn)`.
  Termination retains a cancelling error handler: aborting a worker during `importScripts` must not leak a late load error into the desktop. Active worker errors still reject the job or use the unproven-worker fallback.
- **Registries.** `Pixel.registerPanel({ id, labelKey, fallback, order, dock, build, mount, onShow, onHide })`,
  `Pixel.registerTool({ id, group, svg, shortcut, labelKey, fallback, raster, options, wireOptions, onDown, onMove, onUp,
  onHover, onKey, onActivate, onDeactivate, overlay })`, `Pixel.registerMenuItems(menuId, items, { order })` for the menus
  `file`, `edit`, `image`, `layer`, `select`, `filter`, `generate`, `view` and `ai`, and `Pixel.registerCommand({ id,
  labelKey, fallback, keywords, group, shortcut, run, enabled })`. Re-registering an id replaces the definition.
  Publish enabled and checked menu states immediately on a new or newly opened document.
  Cancel queued refreshes at that boundary so the next click keeps its menu and focus.
  Coalesce ordinary layer, history and selection changes. Verify
  `TestDesktopPixelClosedMenusDoNotScrollMaximizedBrowser` with the real shell.
- **Shortcuts.** A shortcut is a property of a menu item (`shortcut` or `shortcuts`), a tool (`shortcut`) or a command.
  Ctrl and Meta are the same modifier, letters are case-folded, and the newest enabled command wins. Shortcuts are ignored
  inside inputs, after `defaultPrevented`, and in windows that are not the active Pixel window.
- **Strings.** `t('pixel.key', 'English fallback')` (or `tx(r, key, fallback)` in the modules). Every key must exist in all 16
  `ui/lang/desktop/*.json` files (`TestDesktopUsedI18nKeysExistInAllLanguages`).
- **Parameter schemas.** `r.defaultParams`, `r.buildParamControls` and `r.wireParamControls` take fields `{ key, type,
  labelKey, fallback, default, min, max, step, unit, options, showIf }`. Types are `range`, `int`, `select`, `segmented`,
  `bool`, `color`, `angle`, `seed`, `point`, `gradient` and `custom`.
- **OpenRaster.** `Pixel.ora.write(layers, w, h)` and `Pixel.ora.read(buffer, { maxLayers })` in `pixel-ora.js`. The server
  (`internal/server/pixel_ora.go`) validates every archive again. Keep its limits and the client's in step: 32 MiB per file,
  128 entries, 512 MiB uncompressed, and 64 layers when opening.
- **Unsaved documents.** Pixel registers a window `beforeClose` guard and a desktop-session participant. Close prompts,
  document replacement, new images, templates and AI results that replace the canvas use the same guard; AI jobs recheck
  their document/history fence after the asynchronous prompt. Keep the document when Save is cancelled, fails or would discard
  unsupported ORA groups or metadata. Layer stacks, masks and edited single-layer metadata save through ORA; flattened
  export stays an explicit choice. Ctrl+S must route supported layers to an ORA-only Save As and block overwriting an ORA
  project with metadata the writer cannot preserve. The ORA-only picker starts with an `.ora` name and format filter and
  forces the extension; verify the saved request uses the ORA serializer. OpenRaster imports flag nested groups and unknown metadata that this
  writer cannot round-trip. Repeated renders during one close prompt keep the latest requested target. Browser teardown
  retains the native `beforeunload` prompt.
- **Mobile workspace.** Use the Pixel window width for the 560 and 800 px breakpoints. Keep both 32 px tool
  columns inside the rail's client area, including with a scrollbar. The
  inspector panel opens through its labelled toolbar toggle. The app and canvas area must shrink within the shell when a
  large document is open. Fit mode recalculates in a single animation frame after resize delivery. Cancel that frame on
  disposal and recheck fit mode before writing so manual zoom takes priority. Verify `TestDesktopPixelFilterStackBrowser`,
  `TestDesktopPixelMobileControlsBrowser` and `TestDesktopPixelRealWindowMobileBrowser`. Pixel
  windows have a 360 × 420 px minimum; desktop defaults stay unchanged. Export format and quality labels use
  explicit control ids, and PNG disables its unused quality control.

### Server and AI models

- Routes are in `internal/server/server_routes.go` (`/api/pixel/config`, `generate`, `enhance`, `remove-bg`, `upscale`,
  `save`, `cutout/status`, `cutout/prepare`, `cutout`). Handlers are in `pixel_handlers.go`, `pixel_cutout.go`,
  `pixel_ora.go` and `pixel_files.go`.
- The Cutout tab is the only path that downloads AI models, and only after the user clicks **Download model**. The matting
  package is `internal/pixelmatte` (`internal/pixelmatte/AGENTS.md`). The classic engine and colour key run in the worker.

### File ownership

- Shared (change with care, run the full Pixel suite): `pixel.js`, `pixel-state.js`, `pixel-core.js`, `pixel-view.js`,
  `pixel-events.js`, `pixel-lib-core.js`, `pixel-worker.js`, `ui/js/desktop/core/module-loader.js` (key `pixel`).
- Feature areas own their files: layers → `pixel-layers.js`; filters → `pixel-filter-stack.js`, `pixel-filters.js`, `pixel-lib-fx.js`; generators →
  `pixel-generators.js`, `pixel-lib-gen.js`; cutout → `pixel-cutout.js`, `pixel-lib-cutout.js`; selection →
  `pixel-selection.js`; brush and retouch → `pixel-brush.js`, `pixel-tools-pro.js`; Art brush and Atelier → `pixel-paint.js`, `pixel-paint-ui.js`, `pixel-lib-paint.js`, `pixel-lib-wet.js`; transform → `pixel-transform.js`;
  intelligence → `pixel-smart.js`, `pixel-commands.js`, `pixel-lib-inpaint.js`; project files → `pixel-ora.js`; stickers →
  `pixel-stickers.js`; QR insertion → `pixel-qrcode.js`; 3D Text generator → `pixel-lib-text3d.js`, `pixel-text3d-gl.js`,
  `pixel-text3d.js`, `pixel-text3d-ui.js`, `css/pixel-text3d.css`. Styles are
  `ui/css/pixel*.css`, one per feature area; QR chrome uses shared lazy
  `ui/css/desktop-qr.css`.
- Files that other apps read: `menus-and-routing.js` (`desktopIsImageFile`, bundled into
  `ui/js/desktop/bundles/main.bundle.js`) and `editor-filemenu.js` (`isPixelImageFile`). After editing either, run
  `npm run build:ui` and `npm run check:ui`.

### Tests

- `npm run test:pixel` runs `node scripts/test-pixel-all.mjs`, which runs every `scripts/test-pixel-*.mjs` and reports
  all failures at the end. `test-pixel-core.mjs` is a fake-DOM harness that loads every script and runs `render()`, so it
  catches module install errors. Run a single area with `node scripts/test-pixel-<area>.mjs` (areas: `core`, `lib`,
  `tools`, `layers`, `selection`, `fx`, `gen`, `cutout`, `inpaint`, `ora`, `text3d`). Syntax-check edited files with `node --check`.
- Unsaved-document regressions: `node scripts/test-pixel-unsaved-guard.mjs` and `node scripts/test-pixel-ora.mjs` cover
  close, replacement, Ctrl+S, save failure/cancel, session guard, latest-target render races and ORA group/metadata
  reporting. Run `npm run test:pixel` for the complete suite after shared Pixel shell changes.
- `go test ./ui -run '(TestPixel|TestDesktopPixel)' -count=1` runs the Go source-contract tests in `ui/desktop_pixel_*_test.go`
  (wiring, loader order, registrations, strings, CSS rules) and, with `AURAGO_RUN_BROWSER_SMOKE=1`, browser tests including `TestDesktopPixelText3DBrowser`. Both name prefixes are used.
- `go test ./internal/server -run TestPixel -count=1` and `go test ./internal/pixelmatte -count=1` cover the server.
- Do not run the full `./ui` suite for Pixel changes. The browser smoke is manual.

## Infra

- The inspector and context menu share `app.appLabel` and `model.appLinkContext`. The server's
  `docker-manager` link opens Containers on `local` with the full container ID or the host list for target
  `local`. It stays out of the manual picker. Verify `TestDesktopInfraDockerManagerTargetBrowser` and
  `TestDesktopInfraHeaderActionFitsBrowser`.
- The command bar owns view/search/edit controls; the bottom status bar keeps inventory totals, selection,
  synchronization and explicit Refresh reachable down to 360 px. Totals include unplaced assets, stay hidden until
  the first snapshot, and survive refresh failures. Passive sync updates are not live announcements; paused is neutral.
  Search's clear button keeps type/source/power filters and returns focus to the input. The status reset clears both
  query and filters and returns focus to the map or List view button. Reuse the existing sixteen-locale labels.
  Toasts stay above the canvas tools and status bar. Verify `TestDesktopInfraWorkspacePolishBrowser`,
  `TestDesktopInfraWorkspaceRefreshBrowser` and `TestDesktopInfraWorkspacePolishLocalesBrowser`.
  Screenshot checks wait for visible images only; collapsed shelves and offscreen cards keep lazy images unloaded. The full
  fleet/theme browser matrix uses a bounded two-minute page budget.
- The List distinguishes its first load, an unavailable snapshot, an empty inventory and no filter matches. Empty-state
  actions reuse the command bar's import/create/retry/reset handlers and permissions; resetting filters returns focus to
  the List button. Hide the empty table header, disable select-all without rows and retain known rows on refresh failure.
  The header labels filtered counts as shown; the footer keeps the inventory total. Polling updates status without replacing
  rows or focused actions. Empty-state actions and inspector tabs retain 44 px touch targets. Inspector tabs keep the 14 px font
  with tight padding so the four tabs fit at 360 px in German and English without a scrollbar (`scrollbar-width: none`);
  where they still overflow, the strip scrolls, shows a mask fade at the cut edge (`data-fade-start` / `data-fade-end`,
  set by `paintTabFade`) and reveals the active tab with a 24 px margin within its own horizontal scrollport, including a
  remembered tab after repaint; they never scroll the page. Verify `TestDesktopInfraListRecoveryBrowser`,
  `TestDesktopInfraListInitialStateBrowser` and `TestDesktopInfraInspectorTabVisibilityBrowser`.
- The reachability of an asset rides on its icon. `model.liveState(node)` reads the server's `live`
  projection (`live`, `offline`, `unknown`, or nothing without a signal). The map card and the List row
  show the `.infra-live-dot` next to the icon, and the inspector names the state in an
  `.infra-live-pill`. The dot is decorative (`aria-hidden`); the List row names the state for a screen
  reader. The legend lists the three states. Verify `TestDesktopInfraLiveIndicatorBrowser`.
- Load order (module-loader `infra`): `infra-model.js` (pure helpers: viewport math, geometry, regions, drop rules,
  guests, filters, scene builder, layout intents, history), `infra-lanes.js` (Topology lanes, auto layout; `window.InfraAppLanes`,
  `app.lanes`), `infra-store.js` (state, API, polling and visibility,
  layout queue, undo), `infra-canvas.js` (keyed map rendering), `infra-gestures.js` (pointer and keyboard), `infra-arrange.js` (Arrange and grouping; it loads after infra-gestures.js in both lists),
  `infra-library.js`, `infra-inspector.js`, `infra-table.js`, `infra-dialogs.js`, then `infra.js` (composition root).
  Styles: `desktop-app-infra.css` (shell, panels, dialogs) and `desktop-app-infra-canvas.css` (map). Every file stays
  below 1100 lines and no file touches the DOM at load time (the Node test runs them in a vm).
- World coordinates: an asset placement is the centre of its 216×64 card; a place placement is the top-left of its
  region plus `w`/`h`. Cards sit at `left`/`top` world px inside `[data-scene]`, which carries the only transform
  (`translate(x, y) scale(z)`, zoom 0.25–2).
- On the Map and in Topology, the full card's round 76 px glass lens projects above, below and to the left of the
  frame. Keep the 66 px artwork under the reflection and the indicators and west handle on the rim. Only the artwork
  and reflection move on hover or keyboard focus. Long names may wrap to two lines. Keep compact zoom's centred
  28 px lens, the one-line label and the world bounds unchanged. Verify `TestDesktopInfraLiveIndicatorBrowser`
  and `TestDesktopInfraSemanticZoomBrowser`.
- Every position, parent or size change goes through `store.dispatch` with an `InfraAppStore.commands` object. The
  store keeps one `PUT /layout` in flight per view, coalesces later moves, rebases once on 409 (fresh snapshot, same
  intents) and leaves a second failure unsaved behind `[data-action="retry-layout"]`. A conflict clears that view's
  history. Placing from the library is undoable when the server supports `unplace` (`features.layoutParent`); the
  revert queues `{unplace: true}` intents, which the queue sends as `{id, version, unplace: true}`. A command with a
  `partial()` hook (`setParent`, which writes node by node) keeps a history entry for the nodes it wrote before it failed.
  The connection dialog reads the stored version of the connection at Save and reloads on a 409, like the inline form.
- `PUT /layout` answers `{"nodes": [<changed nodes>]}` and is a patch: merge it through
  `InfraAppModel.applyLayoutPatch` (full nodes also set `parent_id`); only an explicit `snapshot` field replaces the
  atlas.
- The server rejects unknown body fields. `parent_id`, `w` and `h` go out only when the snapshot has `source_hosts`
  (`store.features.layoutParent`); node drafts never gain fields the snapshot did not send.
- Rendering is keyed by id; search and filters dim instead of re-rendering; a snapshot poll repaints the inspector
  only when its draft is clean and focus is outside it; gestures defer snapshot repaints until they end; keep the
  one-repaint-per-frame search guard.
- Verify `node scripts/test-infra-ui.mjs`, the UI line budget, the i18n and asset guards and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopInfra`. The browser fixture answers `/layout` like the
  server (version CAS, patch reply); never return a full snapshot there.
- Full load order: `infra-model.js`, `infra-lanes.js`, `infra-store.js`, `infra-picker.js`, `infra-canvas.js`, `infra-gestures.js`,
  `infra-library.js`, `infra-cleanup.js`, `infra-inspector-forms.js`, `infra-inspector.js`, `infra-table.js`,
  `infra-dialogs.js`, `infra-import.js`, `infra-menus.js`, `infra.js`. The module-loader list and the file list of
  `scripts/test-infra-ui.mjs` must match it.
- Plan C modules: `infra-picker.js` (ARIA combobox, popover and inline; options carry `data-app-target`,
  `data-node-option`, `data-place-option`), `infra-cleanup.js` (Cleanup/Ignored from `InfraAppModel.infraCleanup`,
  dismissals in `infra.dismissed.v1`), `infra-inspector-forms.js` (Details/Sources forms; all four tab panels are
  rendered and inactive ones hidden; app bindings live in the draft), `infra-import.js` (non-modal import sheet,
  `POST /import/batch`, `discoveryRelevance` groups; `InfraAppImport.dropItems` builds the items of a drop: the placement is
  `pinned: true` like a drag, and a discovery bound to an asset that is already placed in the view sends neither placement nor
  `parent_id`, because an import never enters the undo history; the asset is selected and revealed where it stands),
  `infra-menus.js` (context menus through `ctx.showContextMenu`,
  the inspector's more menu, the shortcut sheet and the legend).
- Snapshots always ask `?include_ignored=1`; ignored sources never count in the ledger and appear only under
  Ignored. Ignore, remove-and-ignore, engine hosts and batch import go through the store, which reloads the
  snapshot and says so on an uncertain outcome. `unplace` intents make library placing undoable (only when the
  snapshot has `source_hosts`). Inspector tab per kind persists in `infra.inspector.v1`, List sort in `infra.table.v1`.
- Menus: items are built when the menu opens, writes carry `disabledHint` in read-only windows, and every item hands
  the focus back to its anchor before it acts (the import sheet remembers that element). Shift+F10 and the
  context-menu key open the same menu; `?` (shortcut sheet) and those keys ignore text fields. Do not add global
  Delete or Ctrl A handlers: the table and the import sheet keep their own.
- Selections made with the List checkboxes carry `state.selectionOrigin === 'check'`: in the List view the inspector
  stays closed for them and the bulk bar is the surface (below 1100 px the inspector is an overlay whose scrim would
  cover it). Every other `store.select` resets the origin. Clicking anywhere in an asset's row (not the checkbox, the expander or a link) opens its panel; a double click on an unplaced asset does the same.
- Design QA batch D-fix-1 (amendments A1 to A16):
  - Cards are 216x64 (`CARD_W`, `CARD_H`); a stacked card lands 72 px away (`freeSlot` gap 8), `compactGrid` cells are
    240x96 and Arrange/Topology fall back to a 252x160 grid from (126, 100). The status glyph and the power dot ride on the icon.
  - Semantic zoom lives in `InfraAppModel.zoomLevels(zoom, previousForm)`; `paintLevels` in infra-canvas.js applies it once
    per level change. Classes on `[data-stage]`: `is-compact` (below 0.65, kept until 0.68), `is-tiny` (below 0.4),
    `is-no-handles` (below 0.5), `is-zoom-low` (edge labels, below 0.75), `is-form-switching` (the fade, only while
    `app.animationsEnabled()`). Names, region headers and lane labels are counter-scaled with a transform whose factor is the
    CSS variable `--infra-name-k`, `--infra-header-k` or `--infra-lane-k` on `[data-scene]` (12, 13 and 13 px on screen at
    the least); never change their font size per frame. `--infra-ring` keeps a compact icon's status ring visible. The
    compact form changes no geometry.
  - The minimap is a 168x112 panel without text; `model.sceneFits` hides it while the scene fits. Its toggle sits in the
    tools cluster; the shown count is the toggle's `title` and the cluster's `aria-description`.
  - A connection label that would sit on a card gets `is-label-clash` (`model.edgeLabelClash`) and shows on hover or
    selection only; labels are hidden with `visibility` so they can be measured.
  - Map connections (and the connect preview) are EasyDrag-style splines from `model.edgeCurve`: along the axis with the
    wider gap they leave the facing sides with tangents on that axis, control offset gap / 2 (at least min(48, gap), at
    most 240, never past the ends); overlapping shapes keep the straight centre line. The label anchor is the midpoint.
  - A viewport resize keeps the world where it was inside the app (`placement()`: size plus the viewport's top-left in
    the app root): opening the inspector or dragging the right splitter moves nothing unless the selected card would be covered (see Map polish below), collapsing the library shifts the
    view by the distance the left edge moved. The stored viewport (`infra.viewport.v1.*`) still keeps the centre.
  - Command bar: `fitFilterChips` shows the chips that fit and a `+N` chip (`data-filter-overflow`) that opens the filter
    popover, the search keeps 220 px from 760 px up; below 560 px the search is the `open-search` icon and opens over the bar
    (`data-search-open`, `app.focusSearch()`, which Ctrl K calls and which keeps the event from the desktop's Spotlight).
  - `model.sourceLabels(sources, kindLabel, nameOf)` tells several instances of a source kind apart: the name `nameOf(kind, instance)`
    gives (the import sheet passes the name of the engine's host device, "Docker · nas", shortened after 22 characters, full text in the
    title), else a number ("Docker 1"); a name two instances share counts as no name. The instance id only goes into a title.
    `model.APP_LINK_TARGETS` is the one list of linkable apps.
- Topology lanes (Plan D, amended by D-fix-2, A17 to A27). The pure helpers live in `infra-lanes.js` (`window.InfraAppLanes`,
  `app.lanes`); the model no longer knows lanes (`buildScene` returns no `lanes`, its `bounds` are the drawn cards only).
  - Lanes: four fixed world bands, `LANE_H` = 384 px from y = 0 (internet, network, compute, clients), `laneAt(y)` =
    clamp(floor(y / 384), 0, 3). They are drawn as swimlane stripes in `[data-lanes]` (the first scene layer,
    `aria-hidden`, pointer-events none): static elements 100000 px wide (`LANE_EXTENT` = 50000 each side of x = 0), an
    alternating neutral fill and a separator in `--infra-outline`. They never take part in bounds, fit, the minimap or hit
    tests. Labels are sticky: `paintView` calls `paintLaneLabels`, which sets `--infra-lane-x` (and `--infra-lane-w`) on
    the lanes layer once per frame so the pill sits 12 px from the viewport's left edge; `--infra-lane-k` counter-scales it.
  - A card saved `pinned: true` is in lane `laneAt(y)`; any other card is in `topologyLane(node)`: the network kind, the icon
    (`LANE_ICONS`, real ids of the icon catalog: servers, storage, NVR, database, UPS and PDU are compute, VPN and firewall
    network, modem-ont and cloud-service internet; a single-board computer (`sbc`) goes by its role or guests), words in the role, "has guests", else clients. Auto columns sit `LANE_CELL_W` = 240 px
    apart; a lane has at most two rows (centres at lane top + 96 and + 240, `LANE_ROW_H` = 144), columns per row =
    max(8, ceil(n / 2)), every row centred on x = 0.
  - Order inside a lane (A20): `topologyLayout` starts from the connection order (breadth first over Ethernet, fiber and Wi-Fi)
    and reorders each lane by the barycentre of the neighbours in the other lanes (one sweep down, one up; a card whose links
    stay in its lane borrows their key, unconnected cards go last, ties keep the connection order). `ordering: 'connection'`
    gives the plain order. It is deterministic; the Node test pins the crossing counts of the lab fixture (11 and 5).
  - Placements: Topology ignores a saved `pinned: false` placement (`store.effectivePlacement` returns null for it, A22): it is a
    leftover of the retired layered Arrange. The auto layout never writes: `topologyAutoPositions` slots every eligible asset
    without a placement (not a place, guest or hostless VM/container). The canvas memoizes it (`autoPositions()`,
    `isAutoPlaced(id)`); the library tree and the inspector read it. In Topology the library has no To place section and the
    placed one is titled "In topology". Cards the auto layout moves glide (`is-gliding`, `startGlide`) only while
    `app.animationsEnabled()`.
  - Connections (A19, A28): `topologyPaths(lines, cardAt, ids)` is the one source of every Topology path. Between lanes it is a
    cubic from the bottom edge of the upper card to the top edge of the lower one (control offset max(48, dy / 2)). Inside a
    lane it is the `edgeCurve` spline between the facing sides (flat on one row) while no other card is in the straight segment's way (a drawn card whose box, padded
    by 4 px, touches the segment; `ids` lists every drawn card, so pinned cards count by position and direct neighbours
    stay straight); otherwise it is an arc above the row from the top edge of the left card to that of the right one, rising
    clamp(24 + 0.12 dx, 32, 56) px. The connections on one card edge spread over the middle 60% in slots; on a top edge the
    arcs to the left come first, then the curves arriving from the lane above, then the arcs to the right (each group by the
    other end's x), so arcs never cross arrivals. A slot is kept for every connection of the view, so nothing moves when a
    hidden one appears (A29). The result carries the label anchor `mx, my` (the path's midpoint; `edgeLabelClash` reads it)
    for the A5 clash rule. The canvas draws it for the line, the hit area and the selection, and redraws all of them while a
    card is dragged. Cross-lane curves do not avoid cards of the lanes between.
  - Gestures: a drag or keyboard move highlights its lane (`setLaneTarget`) and announces a lane change. The first move of
    an auto-laid card undoes back to the automatic layout (`{unplace: true}` in `previousIntent`; without unplace support it
    is not undoable). Arrange in Topology (A22) is no layout: it hands the selection, or every card with a saved pin, back to the
    automatic layout as one undoable unplace save (`arrangeIds`, `removeFromMap`); it reads "Arrange automatically" and is
    disabled, with a reason title, without `store.features.unplace` (menu item, window menu and the inspector button).
  - Fit keeps 104 px below the cards (`FIT_PADDING`, `fitView` takes a padding object) so the tools and the names of compact
    cards stay clear. The compact icon is counter-scaled by `--infra-icon-k` (A24: `zoomLevels().icon`).
  - The empty-result action names its cause (A26: `clear-search`, `reset-filters` or `clear-search-filters` on the no-match
    box) and a library section that a query or filter emptied says "No matches". `fitSearchBadge` hides the Ctrl K badge when
    the placeholder would not fit next to it (A27).
  - A query or filter whose matches are all off the map does not say "No asset matches": the box counts them
    (`infra_no_match_unplaced[_one]`) and offers a primary `show-match` action beside the cause's clear action. The count, the
    asset revealed come from the library's own rows, `store.unplacedMatches(view)`: nothing in Topology; in the Map the To place
    rows (`store.toPlace`, `model.toPlaceNodes`: every unplaced asset that is no guest and no hostless vm or container, plus a host
    whose guest matches, since a guest has no row of its own) by name, then the Needs attention rows (`store.attention`, which the
    library section uses too) of hostless guests that are not on the map (`model.unplacedAttention`). Show match, and Enter in the
    search when no placed match exists (`revealUnplacedMatch`), open the first of them in the inspector and show its library row
    selected and in view, in whichever section lists it (`library.showRow`); they never place it. Anything else that matches
    nothing the library lists (a hostless guest with nothing to attend to, a place in Topology) keeps `infra_no_match` without that
    action. Never count or reveal from a second predicate.
- Map polish (perfection round, package 2):
  - `canvas.reveal(id, { sideways })` pans by the smallest distance that leaves 24 px clearance in `uncovered()` (the viewport minus
    absolute panels: overlay inspector, narrow library sheet, import sheet; layout offsets, not rects). The selection route in
    infra.js calls it with `sideways: true` (only when the card is cut at a side) and never while `gestures.active()` or
    `state.interacting`; a card focused with the keyboard (`:focus-visible`) reveals itself; `ensureVisible` is `reveal(id)`.
  - Library drops snap to the 24 px grid through `slotsAt` (infra-gestures.js), which also draws the dashed `[data-drop-slot]`; the
    ghost is centred on the pointer and drawn at the map's zoom clamped to 0.75 to 1.25 (0.5 was unreadable); its hint pill keeps its normal size. Only the map and a place row take a drop;
    any other end of the drag announces `infra_drop_cancelled`.
  - `edgePan` pans while the pointer sits in the 36 px band at a viewport edge (armed once the pointer was well inside); card drags
    subtract the view shift, the marquee keeps its start in world space. Do not tie it to a timer other than requestAnimationFrame.
  - Compact names are one line, at most 216 px wide; `paintNameClash` (infra-canvas.js) hides a name (`is-name-clash`) only when it
    would cover another card's compact icon (24 px x the icon scale) until its card is hovered, focused or selected (z-index only).
    Connection labels also avoid a host's guest badge (14 px below its card).
  - `[data-mode-banner]` (aria-hidden, no pointer events) names the Connect tool and the keyboard move (`canvas.setMode('move')`);
    Escape with no gesture first returns to the Select tool, then clears the selection; Delete with a selected connection and no
    selected card calls `app.dialogs.removeEdge`. Zoom buttons at a limit are disabled with a title; the keys announce a limit once.
    The Arrange label names its scope (`app.arrangeLabelKey()`: topology, selection or map).
- Import, dialogs, menus and feedback (perfection round, packages 3 and 5):
  - Feedback rule: a result the user cannot see where they look (a removal, ignore, restore, background save, partial import or
    deletion, any failure) goes through `store.notify` (toast plus announcement; never both); a result under the pointer (a card that
    lands where it was dropped, the connection popover) only `app.announce`s.
  - Import rows are one folded line (checkbox, icon, name, one meta line, `[data-candidate-toggle]` with `aria-expanded`). The link select,
    the reason and the Import and Ignore buttons sit in `[data-candidate-detail]`; a possible duplicate and a row with an error start open,
    the error `<p>` stays outside the detail. The toggle updates its row in place (focus stays); `restoreFocus` skips controls in a hidden
    detail. A failed first load shows `[data-import-error]` with `retry-import`, never the empty state; a failed background reload keeps
    the rows.
  - Dialogs: the create dialog is `novalidate` and says "enter a name" itself (`[data-name-error]`); a click beside a dialog closes it only
    while nothing was typed (`dataset.touched`, set by `input`). `dialogs.onCaps()` (called from the `caps` route) disables Save in the
    create and connection dialogs and the popover and shows `[data-dialog-readonly]` while the window is read-only. The PDF export always
    toasts the translated failure text. A power action toasts "{name}: {action} ..." for running, completed and failed and the generic
    status text for anything else.
  - Toolbar menus: items are `menuRow(glyph, label, kbd)` (glyph, `.infra-menu-label`, optional `.infra-menu-kbd`) with
    `.infra-menu-sep` separators; `paintArrange` writes the Arrange label into the label span and disables Arrange and Legend in the
    List with the `infra_map_only` title. Card menus show "Show details", the asset's power actions as their own group (`POWER_ICONS`),
    the Delete hint on Remove and distinct removal icons; the place menu says "Remove place".
  - History: `store.nextHistory(view, dir)` names the next step for the undo and redo titles (`historyTitle`); `app.stepHistory(dir)` is
    the one path for the toolbar, both menus and Ctrl Z and announces only what happened. `store.undo` of an optimistic step whose assets are
    all gone returns false and drops it; a conflict that clears a non-empty history toasts `infra_history_cleared`.
  - CSS: toasts (z-index 31) sit above `.infra-layer` (30); the filter popover is a two-column grid (labels, selects of 200 px);
    checkboxes of the import sheet and the List share one look (an 18 px box in a 24 px hit area).
- Design QA batch D-fix-3 (A28 to A31; A28 is in the Connections bullet above):
  - Which connections show (A29/A30) is one pure answer, `model.edgeState({view, kind, id, ends}, {selection, selectedEdge,
    near, dimmed})` -> `{off, linked, faded, dimmed}`, and `paintEdges` (infra-canvas.js) only toggles the classes `is-off`,
    `is-linked`, `is-faded`, `is-dimmed` on the connection groups: no scene render, so a hover costs no layout. `ends` holds
    the two cards of a line and the two assets the connection joins (a guest rides in its host's card). The canvas keeps
    `hoverId` (pointerover on a card, guest chip, host badge or region header) and `focusId` (keyboard focus only, tested with
    `:focus-visible`, so a clicked card does not keep its connections open); both are the `near` set.
  - Topology draws ethernet, fiber, wifi and the membership kinds (`member_of`, `runs_on`) always; `powered_by` and `depends_on`
    are `is-off` (opacity 0, no hit area) until an end is selected, hovered or focused, or the connection itself is selected.
    The Map draws every kind. Hidden connections keep their path and their slots on the card edges, so nothing moves when one
    appears. The inspector's Connections tab lists all of them.
  - A selection (cards, guests, a place or one connection) makes the connections that touch it `is-linked` (accent stroke,
    moved last in `[data-edge-layer]` so they paint above) and the other visible ones `is-faded` (35 %); a hover only reveals.
    A connection with a dimmed (filtered out) end is `is-dimmed` (28 %, like the cards), whether or not it is drawn. The
    opacity change is a transition only while `app.animationsEnabled()` and reduced motion is not asked for.
  - Scene paint order (A31): `.infra-lane-label` has `z-index: 1`, so the sticky lane labels paint above the connection layer
    (the `svg` has no z-index) and below the cards (z-index 1, later in the scene); nothing but z-index decides this.
  - `.infra-canvas-empty` and `.infra-canvas-nomatch` are centred boxes on their own surface (`--vd-theme-panel-bg-strong`, the surface of the tools and the minimap, with
    the theme blur, as the minimap) above the scene; only their buttons take the pointer.
- Visual review fixes (Plan D Task 10/11, screenshots in `reports/infra-ui-review/plan-d/`):
  - Status colours: `--infra-ok/warn/bad` stay the raw tokens for dots and strokes. Text and rings use `--infra-ok-text`,
    `--infra-warn-text`, `--infra-bad-text` and `--infra-ok-ring`, `--infra-warn-ring`, `--infra-bad-ring`, which are
    `light-dark(color-mix(token, --vd-text), token)`: the dark schemes keep the token (the danger text and the link are only
    lightened a little), the light schemes darken it, a belt-and-braces step now: every skin and Fruity light ship
    their own `--ds-color-*-fg` (4.5:1, `TestDesktopThemeTokenContrastBrowser`); Infra's own darkening could be dropped. Accent used as a
    text colour goes through `--infra-link`. Never use the raw tokens as text colour.
  - Surfaces that float over the canvas (tools, lane labels, minimap, empty and no-match boxes) use `--vd-theme-panel-bg-strong`;
    `--vd-theme-overlay-bg` is a modal scrim (the scrim and the dialog backdrop only).
  - The List's columns carry `data-col`. `layoutColumns` in `infra-table.js` measures the header labels once, at the first
    visible paint (the labels are fixed when the app is created; infra.js has no language-change hook), sets `--infra-col-*` widths
    and hides columns by priority (Power, Hardware, Source, Place, Type, Address, Status; the Power header is the short `infra_col_power`, its tooltip the full `infra_power_filter`) in `data-hidden-cols` until they fit the
    scroller beside a name of at least 170 px, so the List never scrolls sideways and no header is cut (a `ResizeObserver` on the
    scroller re-runs it). Spacer rows have no colspan (a colspan would keep the hidden columns' width). An empty inventory or a
    query with no match shows `[data-table-empty]`.
  - List rows: the body has one Tab stop (the name button of the roving row; checkbox and expander have `tabindex="-1"`). Up, Down,
    Home and End move between rows, Right and Left open and close a host (Left on a guest goes to its host), Space toggles the
    checkbox (Shift extends the range), Enter opens the inspector. Every column sorts, including Hardware. The status column
    shows reachability (Live, Offline, Unknown or a dash) plus a compact "!" pill for a stale or removed source, no "Manual" pill;
    sorting follows live, offline, unknown, then no signal last. Truncated cells carry the full text as `title`; the expander
    gutter is 24 px. Verify `TestDesktopInfraListViewBrowser`.
  - While the import sheet is open (`data-import-open`), the tools cluster moves right of it. Compact card names sit on a chip in
    the app colour so connections leaving the bottom edge do not strike through them.
  - Field labels are never capitalised by CSS. The inspector header stacks the kind and the breadcrumbs without a separator.
    Its action button sits left aligned in `.infra-head-cta` under the status pills: one compact button on one line with the
    short app label (the full sentence is `title` and `aria-label`), 44 px high on coarse pointers
    (`TestDesktopInfraHeaderActionFitsBrowser` checks all 16 locales).
  - Inspector forms (Plan perfection, package 1): the Details form is `novalidate` and Save stays enabled while the draft is
    dirty. `validateDetailForm` sets every message with `setCustomValidity` (CIDR, VLAN, IP, MAC, link, required, custom key);
    a message shows below its field after blur or after a save attempt (`aria-invalid`, `aria-describedby`), and a save attempt
    with an invalid field focuses the first one and saves nothing. The client checks (`model.validIP/validMAC/validVLAN`) are
    never stricter than `internal/infra/validate.go`. `inspector.rememberFocus()` plus `focusKey` return focus to the same
    control after a repaint (Save, Discard), or to the active tab. Leaving a dirty draft toasts once per asset. A directed
    connection read from its target uses the `_inverse` label; source-reported connections show a note instead of buttons.
- Focus return (Plan D Task 7): `app.focusReturnTarget(el)` names where focus goes back when a panel opened from `el` closes (a
  menu or popover item hands over to the trigger of its menu through `MENU_TRIGGERS`; anything outside the window, or nothing,
  hands over to the map, or to the active view button in the List) and `app.restoreFocus(el)` focuses it, falling back to the
  same place when `el` is gone or hidden. The dialog host remembers it in `openDialog` and restores it from the dialog's
  `close` event (skipped while another dialog is already open); the import sheet does the same with its own opener. The narrow
  library sheet (`openLibrarySheet` / `closeLibrarySheet`) focuses its first row when it opens and its toggle when it closes
  (toggle, scrim, Escape inside it; an inspector opening over it closes it without moving focus); the toggle's
  `aria-expanded` follows the sheet below 760 px and the docked library above. Live regions: only `[data-announce]` polite,
  `[data-layout-chip]`, the draft and review banners (`role="status"`) and the inline errors (`role="alert"`); `[data-live]`
  has none, so a poll never speaks. A failing poll reports once (`loadSnapshot`, `explicit` always reports). The only
  `role="toolbar"` is the canvas tools, with a roving tab stop and arrows, Home and End.
- UI/UX polish invariants: semantic kind accents (`--infra-kind`, derived strictly from theme tokens) tint map cards,
  library thumbnails, list type tags and the inspector header; `.infra-card:hover` must never alter `transform`
  (shifted bounding boxes break `TestDesktopInfraTopologyCurvesBrowser` and edge anchoring). Library thumbnails
  (`.infra-library-live-dot`, `.infra-library-power-dot`), list rows and minimap cards reflect reachability via
  `data-reach` (never add bare `data-live` to new elements, since `[data-live]` targets the footer sync indicator).
  Inspector Overview renders interactive facts inside `.infra-facts-card` (icon-only IP/MAC copy buttons reusing
  `desktop.copy`/`desktop.copied` so `<dd>` text stays exact for `TestDesktopInfraInspectorOverviewBrowser`, clickable
  place/locate/connections actions, plus hardware specs, tags, validated HTTP links and notes preview when populated).
  Double-clicking an `on-map` library row or a placed/hosted list row switches to the Map view centered on that asset.
  `scripts/test-infra-ui.mjs` guards every `glyph(...)` call across `infra*.js`.

## Docker Manager

- Infra launches with `section: 'containers'`, `host_id: 'local'` and optional `container_id`. Resolve the
  exact ID only after a successful container list read. Reveal its group and Overview without starting a
  terminal or action. A newer target or user navigation cancels a pending selection. The Desktop shell reuses
  a window unless it has an open form, unsaved stack, modal or active terminal. Verify
  `TestDesktopInfraDockerManagerTargetBrowser` and `TestDesktopInfraDockerManagerDraftBrowser`.
- **Clean up** in the toolbar and window menu opens the host and category picker in `docker-manager-dialogs.js`. A host or category change clears the selection. Page checkboxes select visible images only. Volume deletion also requires typing each name. Keep preview available in read-only mode, the size total an estimate, and per-item outcomes visible until refresh. Verify `TestDesktopDockerManagerCleanupBrowser`.

- Load order (module-loader `docker-manager`, pinned by `TestDockerManagerWiring`; `xterm.css`, `xterm.min.js` and `xterm-addon-fit.min.js`
  come first, no WebGL renderer): `docker-manager-model.js` (pure: container
  status and problem derivation, grouping by compose project, search and state filters, the multi-host merge, host health,
  the host form rules, error normalisation; `normalizeError` keeps the answer body in `data`), `docker-manager-stack-model.js`
  (pure: stack status and tone, rows and groups of the stack list, port links, lint helpers, the line diff, command palette
  ranking, `.env` helpers and the reducer that folds an operation's stream events into one entry), `docker-manager-groups.js` (pure: the image groups and the 200-entry caps of long
  lists, see "Long lists" below), `docker-manager-charts.js` (pure
  SVG and text: `sparkline`, `gauge`, `bytes`, `percent`, `loadCell`), `docker-manager-store.js`
  (every request through the desktop `api()` against `/api/docker-manager`, one request in flight per key, per-host container
  and stack listings, the open stack and the open external project, the operations with one `EventSource` each, the live stream,
  the disk usage of the selected host, polling only while the window is visible), `docker-manager-live.js` (the client of
  `/stream`, held by the store), `docker-manager-views.js` (HTML builders: rail with the Stacks and Containers sections and the
  host gauges, banners, table, empty states, detail drawer, line diff), `docker-manager-stacks.js` (HTML builders: stack list with its three groups and the host cards, stack
  pane header, overview, editor shell, the external project pane), `docker-manager-editor.js` (the YAML/.env editor, the debounced
  lint scheduler and the workbench that keeps the drafts of the open stack), `docker-manager-ops.js` (progress drawer and the
  commands that start an operation), `docker-manager-logs.js` (log model and follow panel), `docker-manager-terminal.js` (xterm
  panel), `docker-manager-panes.js` (mounts the follow panels, fills the load cells), `docker-manager-palette.js` (command palette), `docker-manager-dialogs.js` (one native `<dialog>` with a view
  stack: host manager, add/edit form with Test connection, import from nest, confirmations, delete and down-with-volumes lists,
  the revision-conflict diff), `docker-manager-newstack.js` (the new-stack flow), then `docker-manager.js` (composition root:
  skeleton, focus, keyboard, drop, context menus, window menus, toasts). Style: `css/desktop-app-docker-manager.css`. Every file
  stays below 1100 lines and no file touches the DOM at load (`scripts/test-docker-manager-ui.mjs` runs them in a vm). Phase 2
  adds Stacks (the default section, remembered as `section` in the prefs), phase 3 the live data (below); Images, Volumes,
  Networks and Templates come in later phases, and no placeholder is rendered for them.
- The app appears only while Docker is enabled (`docker` capability, `desktopCapabilities` in `internal/server`). `ctx.readonly`
  (read-only desktop) hides container actions and host editing. `docker.readonly` hides the container actions only (host management
  stays): every `GET /hosts` answer carries `docker_readonly` (read per request), `loadHosts` sets and clears
  `state.dockerReadonly` from it, and a `read_only` 403 still sets it at once. The `aurago:desktop-policy` event counts only its
  `readonly` flag, never `enabled`. Docker disabled answers 503 `docker_disabled` on every route and shows one
  explanatory state with a link to `/config#docker`.
- Repaints compare the new HTML with the last one and skip equal markup; controls carry `data-focus-id` and `keepFocus`
  restores the focus on the same control, so a poll never steals it (it calls `focus()` only when the focused element was removed by the repaint:
  `focus()` forces a synchronous style and layout pass). The numbers of the rail are `[data-rail-count]` slots (`views.railParts`: markup with empty slots plus
  their texts) written in place when only they changed, so a reload never replaces the rail buttons. Do not re-render the table from a timer. Sorting uses one cached `Intl.Collator` (`compareText` in the
  model and the stack model; `localeCompare` builds a collator per call, 250 ms for 3,000 containers), and `snapshot()` memoises the rows, the filtered and
  sorted groups, the chip counts and the stack groups on the identity of the listings they come from (the store replaces a host's entry on every load),
  the host list, the scope, the search and the filter (`model.memo`): a paint for anything else sorts nothing. `findRow` (drawer, actions, panes)
  reads a `Map` by container key that is rebuilt on the same terms, not all rows per call. The table is a
  `treegrid` with a roving tab stop: arrows move, Left/Right collapse and expand a group, Enter opens the drawer, Delete asks to
  remove, Escape closes the drawer, `/` focuses the search, Shift+F10 opens the row menu.
- Long lists (a host with thousands of containers; the app was measured with 3,306): nothing is rendered without a bound. The stopped single
  containers (no compose project, not running, paused or restarting, and neither protected nor a helper: those keep their own row and lock) of one image fold into ONE group entry from 5 of them on
  (`docker-manager-groups.js` `entries`; grouped after the search and filter, so fewer than 5 matches show as plain rows; running containers are
  never grouped; plain rows come first, then the groups by image; a list longer than one page is ranked first: running, paused, restarting and
  failed containers, then the groups that hold a failure, then the other rows, then the other groups, so the 200-entry cap hides only stopped
  containers that are fine). In the table the group is a treegrid parent row (`tr.dm-image-row`,
  `aria-expanded`, one `aria-level` below its section, its members one more; Enter, Space, Right open it, Left closes it, Left on a member goes to
  it); in the Stacks list it is a `li` with a button and a nested list (Right/Left work there too). A group is closed until opened; while a
  search (or, in the Containers section, a state filter) is active the groups with matches open by themselves and hold only the matches, but they share
  one page of rows (about 200 including the section's own rows: the groups with the most matches open first, the rest stay closed with their match
  counts, `autoOpen`); a click opens or closes one whatever the budget says and moves no other group, and that choice ends with the next change of the
  search or filter. The open state is shared by both sections, not saved, and
  `Groups.sync` ends the closings and the "show more" steps whenever the section, search or filter changes. Every section (project group,
  single containers, stacks, external projects) and every opened group renders at most 200 entries and ends with "Show 200 more (N hidden)"
  (`data-action="show-more"`; a row of its own in the table, a nested item in the list); Enter on that row works too. The table is patched row
  by row from `views.tbodyItems` (`panes.patchRows`: an unchanged row keeps its element, the roving tab stop and the load cells follow); the
  Stacks list, bounded now, is still replaced as a whole.
  The drawer never sits on a row that is not on the page: `openDetail` (row menu, palette Logs and Terminal, service link) first opens the image
  group that holds the container (`Groups.reveal`), the open drawer's row is pinned (listed after the first 200 of its group or section, left out of
  the hidden count), closing a group that holds the drawer's row closes the drawer, and closing the drawer focuses the row, or its group row or the
  show-more control when the row is not on the page. `Groups.layout` is the list of sections of the last paint that these lookups read.
- Container grouping memo keys use the listing array, excluding loading/error metadata.
  Detail paints and failed refreshes reuse the existing sorted groups.
- A failed container list keeps the last containers of that host and shows a banner with the reason code
  (`dns`, `refused`, `timeout`, `tls`, `auth`, `ssh_host_key`, `socket_missing`, `api_too_old`, `unknown`, texts
  `docker_manager.reason_*`); the browser giving up after 35 s counts as `host_unreachable` with reason `timeout`. A host
  status whose `checked_at` is the zero time (`0001-01-01…`) is "not checked yet", never a date. `GET /hosts` answers from cached
  statuses and refreshes stale ones in the background, so it is polled together with the container lists.
- Secrets are write-only. An edited host with stored credentials shows "stored" and a Replace action instead of empty secret
  fields; blank fields keep the stored value, the TLS PEM fields are sent only when typed (the server merges them one by one),
  and Test connection posts the draft with the host's `id` so the server reuses the stored secrets. A draft the server cannot test
  (400 `invalid_host` with a `field`, e.g. `ssh_secret` or `stacks_dir`) is shown on that field exactly like a rejected save
  (`revealField` opens the Replace secret inputs or the Advanced section); only a connection outcome is a test result. A stored SSH secret follows the
  endpoint it was saved for: when the address (trimmed, case-insensitive, no IPv6 brackets), the effective port (empty = 22) or the
  SSH user changes, or the kind becomes SSH, the server refuses to reuse it (`invalid_host`, field `ssh_secret`) and the form
  (`storedSecretUsable`) asks for it again up front and says why; TLS material is kept. The dialog content is emptied whenever the
  view stack is empty, so a typed password or PEM key never stays in the closed `<dialog>`; `docker-manager.ui.v1` holds prefs only.
  Plain TCP carries a visible warning. Names are unique ignoring case and "Local" is reserved (checked in the form, enforced by the server).
- Protected containers (lock icon) ask before stop, restart, pause, kill and remove. The server never confirms the first four;
  a protected remove answers 409 `container_protected_confirmation_required` with `owner` and `message` (the shared text of
  `/api/containers`, English, ending in the confirm=protected instruction). The dialog does not show that message: it maps the
  `owner` (`self`, `docker-endpoint`, `shared-network`, `unverified`, or an AuraGo owner name) to the same translated
  `protected_*` sentence a lock the client already knew about gets (`views.protectedLabelText`), and the request is repeated with
  `?confirm=protected` (plus `&force=1` when forcing).
- A container exit is labeled as requested only when the exact host and full container ID were listed as running before a successful
  Manager `stop` request, and the fresh list then reports that container exited with a nonzero code within 30 seconds. This is a
  transient in-memory association, not a cause diagnosis: keep the exit code and bad problem tone, including 137, and never infer
  OOM or success from the code. Failed requests, another host, an already-stopped or stale target, and exits outside the short window
  remain unattributed; older causes without retained evidence stay unknown. A changed host connection identity (kind, address,
  effective port or SSH user) clears pending attribution before refreshed containers render; network addresses compare without
  case, local socket paths remain case-sensitive, and non-connection edits do not. A stop action also compares the connection
  before POST with the one after its fresh list; a replacement endpoint cannot inherit the old endpoint's stop attribution.
- The on-demand container Inspect tab summarizes only Engine `state.StartedAt`, `state.FinishedAt`, `state.Health.Status`,
  and the last retained health-log entry with `ExitCode: 0`. Only while Docker reports `Running: true`, label a finish
  earlier than the current start as the previous run's finish. Omit missing, invalid and Go zero-date timestamps. Label health
  status as current or last reported and report when no result or successful result exists in the available log. Do not copy
  health-log output/error text into the summary or add another request. Keep these labels in all sixteen desktop locales and
  verify the synthetic stopped, running, empty and failed/successful records with `node scripts/test-docker-manager-ui.mjs`.
- In narrow or short Docker Manager windows, overlay container and stack details on the main panel. Reset their grid
  placement when positioning them absolutely. Keep 44 px tabs for coarse pointers. In short windows allow scrolling
  through the details and the Inspect panel down to the JSON view. Verify both panels with
  `TestDesktopDockerManagerResponsiveControlsBrowser`.
- Keep a visible stack list below the scrollable navigation, toolbar and warnings. In short windows
  compact the navigation and let the whole new-stack form scroll when its middle row would collapse.
  Keep the active editor line visible on Tab, indentation and resize across the two scrolling layouts.
  Wrap long values visually in new drafts, preserving logical lines in CodeMirror and the textarea fallback.
  Check both edges of the line in a maximized window without the host warning (`TestDesktopDockerManagerStackEditorLineBrowser`).
  Keep transient messages clear of the operations bar and expanded output. Keyboard activation
  opens the selected detail tab. A delayed response may transfer focus from the loading header
  only while the user is still there. Escape from CodeMirror returns to the visible editor tab.
  Leaving a pane restores the visible launcher. Verify `TestDesktopDockerManagerDelayedFocusBrowser`
  and `TestDesktopDockerManagerShortStacksBrowser` with mouse and touch layouts.
- Host colours are the eight `data-host-color` values mapped to theme tokens in the stylesheet; no literal colours, no
  uppercase labels, motion only inside `prefers-reduced-motion: no-preference` on `body:not([data-animations="false"])` (the
  Node test guards this like the Infra test). A modal `<dialog>` sits in the top layer, so toasts raised while it is open are
  moved inside it and moved back into the app when the dialog closes. Code surfaces (editor, diff, preview code) use
  `--dm-mono`; every other label keeps the UI font.
- Stacks section: the list has three groups (own stacks, external compose projects, single containers; the latter open the
  container drawer and a helper container of the Stacks feature carries the lock and "Docker Manager helper"). A host that
  answers 409 `host_not_prepared` shows a card with the helper image and a Prepare host button (a prepare operation), one that
  answers `api_too_old` or an unusable stacks folder shows its reason, and an unreachable host is explained by the banner. The
  Stacks section polls the stack listings with the container lists (every 5 s while visible); the Containers section never
  starts the lister container. The Refresh button, the end of an operation, a create and a project action ask the server to rescan
  (`?refresh=1`); polls and section switches use its 30 s cache. An external project is only started,
  stopped or restarted (`POST .../projects/{p}/{action}`); its row opens the Containers section filtered by the project name.
- Stack pane: header (name, host, folder, age), restart and stop icons, one accent button (Deploy for draft, stopped, partial and
  error, Update for running; the palette offers both for a partial stack), the more menu (pull, stop and remove, stop and remove
  with volumes, delete) and the tabs Overview, Compose and .env. The panels and the editors in them are built once
  per opened stack and only shown or hidden, so a poll never repaints an editor; `docker-manager-editor.js` keeps the drafts.
  Leaving a stack with unsaved edits asks (the stack list, the palette and the host scope all go through `leaveStack`). Deploy
  and Update save unsaved edits first. Ctrl/Cmd+S saves, Ctrl/Cmd+Enter saves and runs `up`.
  While the save is pending, the primary action on that stack shows the saving state and stays disabled.
  Until a save or creation returns, keep the stack and window open. The submitted new-stack form is inert.
  Disable submission while converting or reading dropped files. Apply supported files together after
  all reads succeed. A canceled form ignores late reads, including those finishing after it reopens.
  The window close guard checks both the existing stack and the new-stack draft. A queued close event
  must preserve a reopened dialog, its confirmation, notifications and focus. Four consecutive revision
  conflicts leave the draft editable and report the conflict. A repeated command reports a pending save
  without resubmitting. A later edit to a file being saved stays dirty
  and prevents the previous revision from being deployed. A save sends the revision the edit
  is based on; 409 `revision_conflict` opens the diff dialog (Overwrite with mine = resend with the host's revision, Take the
  host version, Keep editing). Delete lists the folder and the named volumes (`GET .../volumes`), needs the stack name typed
  and deletes the volumes only when asked; "stop and remove with volumes" lists the volumes and needs no typing.
- Editor: CodeMirror comes from `/js/vendor/codemirror-bundle.esm.js` (dynamic import like Code Studio) with `yaml()`,
  `lintGutter()`, `linter(null)` and `setDiagnostics`; a plain textarea is shown at once and is what stays when the bundle fails
  to load. Lint (`POST /hosts/{h}/lint`, 400 ms after the last edit, the newest request wins) feeds the gutter and a problems
  list below the editor. The file is decided by the code: `env_syntax` belongs to the .env editor (its `params.file` is `.env`
  too), every other code to the compose file. Texts are `lint_<code>` with the `service` of the diagnostic and `params` as
  placeholders (`detail`, `value`, `port`, `container`, `variable`); when a placeholder stays open or the code is unknown the
  server's English `message` is shown. A failed
  operation with `error_line` reopens the Compose tab with that line marked until the text changes.
- Progress drawer: a bottom panel that is a status line while nothing runs. It lists the operations started in this window,
  those found with `GET /operations?active=1` when the window opens and those a stack listing names (`operation`). That list
  has its output blanked by the server: for an operation already followed it only updates the state and never the output or
  the progress. One `EventSource` per active operation (`snapshot`, `output`, `progress`, `state`, `done`), closed on `done`; after an error the
  operation is read again and the stream reopened with a growing delay, and a finished operation is never streamed. A busy stack
  (409 `operation_in_progress`) attaches to the running operation. Output has the terminal colour codes removed. When an
  operation ends the listing and the open stack are reloaded.
- New stack: the view replaces the list and the pane (Back asks when the view is filled). The name is checked like the server
  (`^[a-z0-9][a-z0-9_-]{0,62}$`), the host is fixed under a host scope and a picker under All hosts; sources are Paste and
  Convert docker run (`POST /convert/docker-run`, warnings listed). The preview comes from the lint answer (services, ports and
  the containers that use them, storage by kind, variables with "Create random value in .env", hints). Files dropped on the
  window (`.yaml`, `.yml`, `.env`) fill the editors; a drag with files is claimed (`preventDefault` + `stopPropagation`, so the
  desktop does not upload it to the Desktop folder) only while the window may change things. Deploy answers 201 with
  `deploy_error` (`{code, message}`) and no operation when the files were written but the deployment could not start: the
  stack opens as a draft and an error toast names the reason (`error_<code>`, the server message only for unknown codes).
- Live data (phase 3): while the window is visible the store keeps one `DockerManagerLive` client on `GET /stream` (the `eventSource`
  option fakes it in tests, `live: false` switches it off). `hello` names the stream; what the window listens to (`syncLive`: the hosts
  in scope for events, status and operations, the containers whose load cells are on screen for 3 s stats, the selected host for the
  gauges) goes to `PUT /stream/subscriptions` 250 ms after the last change and again after every reconnect (a new stream starts
  empty). The client closes a broken stream itself and reopens it after 1, 2, 4, 8, 16, 30 s; a stream without any message for three
  heartbeats (at least 45 s; EventSource hides comment lines) is asked first: the wish is sent again, and only a 404, an error or no
  answer within 10 s counts as dead (so an idle stream does not flap); a `host_status` per host says `live`,
  `paused`, `unreachable` or `connecting`. A host that is `live` is polled only every 60 s (`stale()` in `pollOnce`); any other
  host, and every host while the stream is down, every 5 s. A container `event` or a `resync` reloads that host (the containers;
  the stacks in the Stacks section only for an event that names a compose project or a resync, because a container without a project
  cannot change a stack; the open stack when its project is named), coalesced to one reload per 300 ms and started at most every 2 s per host (the
  last event of a burst still leads to one; a reload that runs, or a poll in flight, is waited for, never cancelled by it: the containers and the stacks each wait for their own request, then ask again, because `loadStacks` joins a request that is in flight and would keep a state older than the event); `operation`
  messages go through `trackOperation`. A paused host shows the compact "Live updates paused" banner (not for one that has its own
  unreachable banner). Stats never go through `emit()`: the store hands them to `onStats` and `onHostStats` listeners and the app
  patches `[data-load="host/id12"]` cells in place (`panes.patchLoads`, only in the table, the stack or project pane and the drawer body, never in the
  whole app) and repaints only the gauge area; the markup of the table
  and of the stack overview holds empty placeholders, never numbers, so a stats message never repaints them. `panes.visibleLoads`
  collects the rendered cells inside the viewport (at most 50 ids per host, 12-character ids) after every paint and scroll.
- Follow panels: the container drawer (tabs Overview, Logs, Terminal, Inspect), the stack pane (Overview, Compose, .env, Logs,
  Terminal) and the external project pane (Overview, Logs; opened by the project row, closed with Escape like a stack) keep one log
  panel and one terminal panel per container, stack or project (`panes.drawer/stack/project`). A panel is built when its tab is first
  shown, kept while the pane stays on the same thing, and the log panel is told to follow only while its tab is visible, the pane is
  not covered and the window is visible. A connected terminal shell is the exception: it stays open while its pane exists (tab
  switch, covered pane, minimised or hidden window) and is ended (`end` frame, socket closed) when the pane, the container or the
  window closes or read-only is switched on. The log panel (`docker-manager-logs.js`) opens one `EventSource` on `.../logs?follow=1&tail=N` (container 200,
  stack and project 100 per container), keeps a ring of 5000 lines, filters by text and service chips, pauses following when the view
  is scrolled up ("New lines: n" resumes), strips ANSI, and after a broken connection asks for `tail=5000&since=<newest line>` and
  drops what it already has; an EventSource hides why a request failed, so `store.diagnose(path)` repeats it as a plain GET: any 4xx answer
  (and `docker_disabled`, `docker_hosts_unavailable`, `stacks_unavailable`) ends the retries, a 5xx answer, a timeout and a network
  failure are retried. The server's `not_followed` notices (one per failed container, one for the services the budget left out) are
  one line with every service once; `attached` and `detached` name the service. The terminal panel (`docker-manager-terminal.js`) uses
  xterm and the fit addon on `.../terminal` (binary frames, `{"type":"resize"}`, `{"type":"end"}` before it closes); it is created
  only when `window.Terminal` exists, never for a helper or stopped container or in read-only mode (messages instead), asks first for
  a protected container (`?confirm=protected`, also after a 409 found by `store.diagnose`), and takes its colours from the
  `--dm-term-*` properties of the stylesheet. Every keydown in the terminal stays inside it (Escape and Ctrl+K reach the shell);
  Ctrl+] or the Leave terminal button moves the focus to the toolbar. The old one-shot logs view (`loadLogs`) is gone; the route
  `GET .../logs` without `follow` stays on the server.
- Docker Manager clears the debounced result announcement when leaving the list and announces the restored total after filters reset. Keep selection boxes visible on narrow writable tables, remove collapsed sort buttons from the tab order and use the same sort state for the compact picker. Verify `TestDesktopDockerManagerResponsiveControlsBrowser`.
- Keyboard: Ctrl/Cmd+K opens the palette from inside the app and stops the event so Spotlight (a document keydown handler)
  does not open; the palette is a combobox with a listbox and refuses to open over a dialog. Escape closes the innermost of: the
  palette, a dialog, the operations drawer, the new-stack view, the container drawer, the stack pane (never from inside an
  editor). A button that opens a desktop context menu (`more`, `stack-more`) must stop its click: the desktop closes its menu on
  every click it sees. The palette also offers "Logs: <stack or container>" and, outside read-only mode, "Terminal: <container>".
- Strings: `desktop.app_docker_manager` and `docker_manager.*` in all 16 `lang/desktop/*.json` files, local helper `t` with the
  `docker_manager.` prefix (registered in `desktopLocalI18nHelpers`; the key families built at run time are in
  `desktopDynamicI18nPrefixes` in `ui/i18n_lint_test.go` and in the families table of the Node test, which also lists the keys
  passed through a conditional expression). A new string needs its key in all 16 files with the same `{{placeholders}}`;
  `TestDockerManagerLocalesAreComplete` and the Node test check this.
- Verify: `node scripts/test-docker-manager-ui.mjs` (or `npm run test:docker-manager`),
  `go test ./ui -run DockerManager -count=1`, and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopDockerManager -count=1`.
  Exercise the fallback editor, the stream, stats, gauges and list updates (`...LiveBrowser`), logs, terminals,
  project pane and palette (`...FollowBrowser`). Keep the fake streams short. The fixture routes `/stream`, the follow streams, `/df` and a
  gorilla WebSocket terminal in `desktop_docker_manager_live_browser_test.go`; the audit shell replaces `window.WebSocket` with a stub, so
  the live tests take the native one back from a fresh iframe. The CodeMirror bundle is built by `npm run build:codemirror` from
  `scripts/codemirror-entry.js`; phase 2 only added exports (`yaml`, `linter`, `lintGutter`, `setDiagnostics`), so Code Studio,
  OpenSCAD, notes, CYD Creator and skills keep working. After editing a core file
  (`module-loader.js`, `menus-and-routing.js`, `desktop-foundation.js`, `window-shell-runtime.js`) run `npm run build:ui` and
  `npm run check:ui`. API contract: `internal/server` (`/api/docker-manager`), host registry: `internal/dockerhost`.

## Music player

- `audio-player` is the native window for audio files. It is not the WebAmp launcher (`music-player`) and it never opens the gallery lightbox. Style: `css/desktop-app-audio-player.css`, prefix `vd-player`. The module loader lists the scripts in order: kit, tags, library, viz-signal, viz-gl, viz-cosmos, viz-matter, viz-worlds, viz-shapes, visualizer, eq, engine, list, wave, views, panels and `audio-player.js` last. `audio-player-visualizer-2d.js` and `audio-player-analysis-worker.js` load on demand by URL.
- `audio-player.js` owns the shell: queue, transport, stage, cinema mode, menus, shortcuts, media session and the saved session. `-views.js` draws the library pages, `-panels.js` the four tabs (queue, lyrics, sound, visuals), `-list.js` the virtual song list, `-wave.js` the waveform seek bar. Settings live in `aurago.audio-player.prefs.v1`.
- `audio-player-library.js` scans `Music` (all subfolders), reads tags in a small worker queue and caches tags, covers, analysis and play counts in IndexedDB `aurago-audio-player`. Playlists are plain `Music/Playlists/*.m3u8` files; `Favorites.m3u8` holds the favorites; lyrics are saved as `.lrc` next to the song. A playlist that could not be read keeps `paths = null` and must never be written back (`readable()`), and entries without a file stay in the list.
- A song object carries its track number in `track`; queue entries wrap the song as `{ track }`. Test for `path` to tell them apart.
- After importing one or more files, rescan even when a later file fails. Let a listing started before the import finish first. Verify `TestDesktopAudioPlayerPartialImportBrowser`.
- `audio-player-engine.js` plays on two `<audio>` decks for gapless joins and crossfades; the audible one carries `data-live`. Graph: deck, loudness, fade, EQ, effects (only while used), analyser, volume. `audio-player-eq.js` owns the 8-band chain, the presets, the response curve and the saved profiles (`aurago.audio-player.eq.v1`, at most 24).
- `audio-player-visualizer.js` controls ten WebGL2 scenes (`MODES`). The `-viz-*.js` files register a scene with `AudioPlayerGL.scene(id, factory)`; shared passes, noise, bloom and the GPU budget live in `-viz-gl.js`, the beat and band analysis in `-viz-signal.js`. Quality `auto` refuses software rendering and falls back to the 2D renderer, whose flat modes map through `FLAT_MODES`. Chrome ignores `failIfMajorPerformanceCaveat` without a graphics card, so `createKit` reads the renderer name from a spare canvas before the real one gets a context. Shaders are our own; do not paste third-party code. A new scene needs a `mode_*` text in all languages and a picture `ui/img/audio-player/<mode>.webp` (320x180).
- Only visible playback with motion enabled drives the frame loop. `data-animations="false"` and `prefers-reduced-motion` show a still picture; for the latter the stage offers a start button (`forceMotion`). Pausing lets the scene come to rest. Hidden and minimized windows stop drawing without stopping audio. `--pl-pulse` is written only on `.vd-player-glow`, and nothing over the canvas may use `backdrop-filter`.
- Media events publish idle/paused/playing/buffering/ended/error through the shared owner registration. Return asynchronous transport results, retain priority 60 and prevent late events or promises from claiming ownership after disposal.
- Visible copy uses `desktop.audio_player_*` keys across all 16 locales. Verify `node scripts/test-audio-player-eq.mjs`, `npm run check:ui`, and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestAudioPlayer|TestDesktopAudioPlayer.*Browser'`.

## Synth Studio

- RB-338, Tracker and SID use the panel audio helpers in `synth-studio-workspace.js`. Reuse an active opening gesture. On passive restore, wait silently for panel input. Show a panel-local sound prompt only when a requested resume leaves the context suspended. Retry on input and clear the prompt on recovery, deactivation or disposal. Pausing an idle panel must preserve the shared Arrange notice. Verify `TestDesktopSynthStudioBrowser`.

- The RB-338 panel bundle concatenates `synth-studio-rb338-rack.js` and `synth-studio-rb338-sequencer.js` in a single scope. Keep the workspace, model and host ahead of the panel in the module loader, and include both panel sources (`rack.js`, `sequencer.js`) when regenerating the corresponding-source archive with `scripts/build-rb338-vendor.mjs`. `rack.js` + `sequencer.js` default to **Focus View** (`layoutMode = 'focus'`, `fxTab = 'pcf'`, persisted alongside `focus`/`banks`/`insts`/`keys`/`bars` in `aurago:synth-studio:rb338:1`) with a sticky `.ss-rb-topdock` (`ss-rb-viewbar` machine focus tabs + Focus/Full Rack switcher), 4-channel strip (`CH 1–4`), tabbed FX (`[data-rb-fxtab]`), active-voice drum group highlights (`.ss-rb-grp.is-active-voice`), and rack fallback (`layoutMode = 'rack'`). Both `TestDesktopSynthStudioBrowser` (clicking `[data-rb-focus]` before editing a specific machine's steps) and `node scripts/test-synth-studio-rb338.mjs` cover it.

- RB-338, Tracker and SID Arrange clips share one cache shape (`clips` in the three `-host.js` files), used by every window. Pass the window id as owner to `retain`, `prepare` and `put`. `prepare` records the project's clips as everything that owner uses and returns the running queue while one of them is still `'pending'`, so exports wait for it. Settled entries no owner uses are pruned beyond the four most recently used (`KEEP_UNUSED`), never pending ones; `synth-studio.js` prepares again after undo/redo. All three panels get the window's session key as `windowId` and expose `guardClose()`, which the window close guard asks before `storage.guard()` (`rb_close_confirm`, `tk_close_confirm`, `sd_close_confirm`). Verify `node scripts/test-synth-studio-rb338.mjs`, `node scripts/test-synth-studio-tracker.mjs` and `node scripts/test-synth-studio-sid.mjs`.

- Tracker (`tracker`, Alt+7). Contracts live in `plans/2026-12-04-synth-studio-tracker-plan-0-overview.md`.
- Files: `synth-studio-tracker-abi.js` (tk_* ABI for every realm); `-model.js` (UMD MOD parse/serialize/edit/undo, the source of truth in the editor); `-host.js` (assets, live AudioWorklet engine, render Worker, `clips` cache, `arrangeRequest`, `audioBufferOfWav`); `-worklet.js` and `-worker.js` (fetched by URL, never bundled).
- The bundle `synth-studio-tracker.bundle.js` concatenates `-files.js`, `-editor.js`, `-samples.js`, `-player.js`, `-content.js` (Demos menu, Send to Arrange) and the panel `synth-studio-tracker.js` last.
- Arrange clips use `clip.audio.kind:'tracker'`. `synth-studio-model.js` limits the module to 1 MiB (512 KiB for `rb338`). `synth-studio.js` dispatches buffers, preparation, labels and the Edit button by kind through `CLIP_KINDS`.
- Keep clip renders identical to Send to Arrange: both go through `arrangeRequest` (editor load, worker defaults, pattern clips via `patternSong`).
- `tracker-demos/` is generated by `scripts/build-tracker-demos.mjs`; never edit it by hand.
- Classes are `ss-tk-*`, with one CSS section per plan in `desktop-app-synth-studio-tracker.css`; strings are `synthStudio.tk_*`.
- Verify `npm run test:synth-studio`, `node scripts/build-tracker-demos.mjs --check` and `TestDesktopSynthStudioBrowser`.

- SID Studio (`sid`, Alt+8). Contracts live in `plans/2026-12-05-synth-studio-sid-plan-0-overview.md`.
- Files: `synth-studio-sid-abi.js` (sd_* ABI for every realm); `-model.js` (UMD GoatTracker 2 song model and GTS5 writer, the source of truth in the editor); `-host.js` (assets, live AudioWorklet engines, render Worker, `clips` cache, `arrangeRequest`); `-worklet.js` and `-worker.js` (fetched by URL, never bundled).
- Three engines: `goat.wasm` plays and measures the editor song, `sidplay.wasm` plays files and renders Arrange clips, and `goatexport.wasm` does `.sid`/`.prg` export. Only `goatexport.wasm` may contain GoatTracker's `greloc.c` and the Exomizer `src/asm/` code (licence decision L1).
- The bundle `synth-studio-sid.bundle.js` concatenates `-files.js`, `-regs.js`, `-keys.js`, `-editor.js`, `-instruments.js`, `-library.js`, `-player.js`, `-arrange.js` (Demos menu, Send to Arrange) and the panel `synth-studio-sid.js` last.
- Arrange clips use `clip.audio.kind:'sid'` with `{song (base64 PSID/RSID), subtune, start, end (ms, at most 900000), frames}` and no `mode`; `synth-studio-model.js` limits the file to 128 KiB. Clip renders and Send to Arrange both go through `arrangeRequest` (sidplay, engine defaults); the editor exports with goatexport first.
- The Tracker Player hands PSID/RSID files to the SID Player with the `aurago:synth-studio-open-sid` event; `synth-studio.js` listens on the app root.
- `sid-demos/` and `ui/js/vendor/sid/` are generated (`build-sid-demos.mjs`, `build-sid-content.mjs`, `build-sid-vendor.mjs`); never edit them by hand.
- Classes are `ss-sd-*`, with one CSS section per plan in `desktop-app-synth-studio-sid.css`; strings are `synthStudio.sd_*`.
- Verify `npm run test:synth-studio`, `node scripts/build-sid-vendor.mjs --check`, `node scripts/build-sid-demos.mjs --check` and `TestDesktopSynthStudioBrowser`.
- Retro Speech (`speech`, Alt+9). Contracts live in `plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`.
- Files: `synth-studio-speech-abi.js` (rs_* ABI for every realm); `-worker.js` (render Worker, fetched by URL, never bundled); `-lexicon.js` (CMUdict, NRL rules, German rule engine) and `-text.js` (tokens, numbers, syllables, `parse`); `-chips.js` (phone mapping, measured durations, leads, gains); `-ti99.js` (own allophone data to CD2501E frames: formant tracks with consonant loci, energy from the engine's measured spectra; its segment names such as `T.c` or `AY.g` are internal to it); `-pitch.js` and `-score.js` (notes and syllables to chip event timelines, the Speak contour); `-host.js` (assets, two Workers: one for clips and Speak, one for live notes; `clips` cache, `live()`, `speak()`, `encodeWavMono`). Text and score run on the main thread; the Workers only render.
- One `speech.wasm` holds the three MAME cores (BSD-3-Clause). No GPL or LGPL code: MAME `speechsyn.cpp`, eSpeak-NG and GmEsoft code stay out; only the AL2 ROM bytes are pinned from GmEsoft's published source (`tools/speech-content/sources.json`).
- The bundle `synth-studio-speech.bundle.js` concatenates `-voice.js`, `-strip.js`, `-keys.js`, `-songs.js`, the six `speech-songs/*.js` files, `-demos.js` (the "Demo songs" menu) and the panel `synth-studio-speech.js` last. `PRESETS` lives in `-voice.js`; the panel re-exports it as `SynthStudioSpeech.PRESETS`.
- Demo songs: one file per song in `speech-songs/`, which calls `SynthStudioSpeechSongs.add`. To add a song, add its path to the speech bundle entry in `scripts/build-ui-bundles.js` (before `synth-studio-speech-demos.js`) and run `npm run build:ui`. `p5Songs` in `scripts/test-synth-studio-speech.mjs` checks every file in `speech-songs/`.
- Speech tracks are `instrument:'speech'` with `track.speech` (`chip, speed, glide, vibratoDepth, vibratoRate, clock`) and note clips with an optional `clip.speech` (`text`, `lang`), project format v5 (`SPEECH_CHIPS`, `SPEECH_DEFAULTS`, `SPEECH_TEXT_MAX`, `isSpeechTrack` in `synth-studio-model.js`). The audio engine plays them through `speechBuffer(track, clip, {tempo, ppq})`.
- `clips` in `-host.js` follows the SID cache (owner per window, `KEEP_UNUSED = 4`, failed entries retried, exports wait), keyed by `clipKey(track, clip, timing)`, the canonical JSON of the render inputs. It has no `put` and no `guardClose`. A failed clip never calls `onReady`. `clipProgressTracker` in `synth-studio.js` redraws at most once per interval while clips render and draws once at the end of a run.
- `ui/js/vendor/speech/` is generated (`build-speech-vendor.mjs`, `build-speech-content.mjs`); never edit it by hand. The one exception is `ti99-phones.json`, our own hand-written TI-99 allophone table: edit it, listen to `build-speech-ti99.mjs --audition`, then renew `ti99-golden.json` with `--pin`. The TI-99 energy depends on the sung pitch, so after a change of the table or `-ti99.js` also run `node tools/speech-wasm/measure.mjs --write` (it rewrites `measurements.json` and the MEASURED block of `-chips.js`) and check `LEVEL_DB.ti99`.
- Classes are `ss-rs-*` and data attributes `data-rs-*`, with one CSS section per plan in `desktop-app-synth-studio-speech.css`; strings are `synthStudio.rs_*` plus `mode_speech` and `shortcuts_speech`.
- Verify `npm run test:synth-studio`, `node scripts/build-speech-vendor.mjs --check`, `node scripts/build-speech-content.mjs --check`, `node scripts/build-speech-ti99.mjs --check` and `TestDesktopSynthStudioBrowser`.

- `synth-studio-strudel.js` owns the Strudel workbench, a 64 KiB browser-local
  scratch draft (`aurago:synth-studio:strudel:1`), explicit `.strudel` import/download,
  a collapsible snippet sidebar (`[data-strudel-ref-toggle]`) inserting into the
  code cursor, and ten sample-free showcase examples (`synthwave`, `acid`, `dnb`, `ambient`,
  `dub_techno`, `melody`, `groove`, `chiptune`, plus the two 48-cycle multi-movement suites
  `cyber_symphony` and `polyrhythm_odyssey`). Keep `status` as the sole `<output>`
  inside `.ss-strudel-workbench` (`TestSynthStudioStrudel*` queries the first `<output>`). `bd`, `sd`, `cp`, `hh`, `oh`,
  `rim`, `cb`, `lt`, `mt` and `ht` use local Web Audio / Strudel drum synthesis
  registered in `synth-studio-strudel-player.js`, which also bridges superdough's
  inlined `data:` AudioWorklet modules to temporary `blob:` URLs during `initAudio`
  under the existing `blob:` CSP so AudioWorklet synths and effects (`supersaw`,
  `pulse`, `ladder`, `distort`, `crush`, `phaser`) run without network access.
  Switching between unmodified examples replaces the editor text without a
  confirm prompt and re-evaluates automatically when already playing; modified
  drafts still prompt before replacement.
  Strudel 1.4.0 is bundled locally by
  `scripts/build-strudel-vendor.mjs`; its sources and notices ship alongside it.
  Both Synth Studio and StarTrader pass a fresh AudioContext to initStrudel.
  Strudel 1.4 closes the previous context during initialization.
  Code evaluates only in the opaque-origin frame at
  `/api/desktop/synth-studio/strudel`, never in the Desktop realm. The bridge
  accepts only its current frame, opaque origin and current request. No filesystem
  or network bridge is provided. Update preserves the running frame; Stop, tab
  hiding, policy revocation and disposal remove it, cancelling pending evaluations.
  Native transport start stops Strudel; Strudel start stops native transport.
  Its scratchpad is separate from `.aurasynth`, WAV, MIDI and stems. Never imply
  that external sample banks or offline arrangement exports include Strudel.
  Verify `TestSynthStudioStrudel*`, the existing Synth Studio browser tests,
  registration/recording checks and `node scripts/build-strudel-vendor.mjs --check`.
- `synth-studio` is a native Creative app with the `synthStudio.*` locale prefix.
  Keep its 120 factory presets (five banks of twenty-four), 128 synthesized GM
  programs and percussion bank local. `synth-studio.js` owns the 2-bar header/transport
  cockpit (including `[data-global-track]`/`M`/`S`, anchored `.ss-midi-panel` popover,
  `.ss-quick-strip` using `data-quick-param`, 3-zone Sound inspector + pinned
  `.ss-audition-dock`, and multi-track `.ss-mix-strip` Mixer using `data-mix-param` /
  `data-mix-volume`), keeping `[data-param]` exclusively inside `.ss-inspector` (8 controls).
  Preserve `const eventCount=` and `find`-safe MIDI LED updates inside `noteOn`/`noteOff`
  because `scripts/test-synth-studio-recording.mjs` extracts those functions via VM harness.
  See `documentation/synth-studio.md` for supported music formats, controls and resource limits.
- `synth-studio-designer.js` owns the programmable synthesizer: it normalizes
  drafts against the voice-engine bounds (including the fourteen periodic/base
  waveforms `organ`, `metallic`, `warm_saw`, `hollow`), provides browser-local
  draft `mutatePatch`/`randomPatch` helpers, keeps the browser-local user patch
  bank (max twenty-four, `aurago:synth-studio:patches:1`), registers the stored
  synths into `synth-studio-presets.js` (category `user` plus a runtime-only
  preview entry that never lists) and renders the sticky-header 3-column Signal-Flow
  editor (tabbed `[data-designer-tab="osc"|"sub"|"fm"]` source deck + Filter + Envelope +
  collapsible LFO/Pitch + pinned `.ss-audition-dock` preserving `sourceTab`, `octave` and
  open groups across Mutate/Randomize/Reset). Projects only reference the `user-*` instrument id; validation
  accepts well-formed user ids even when the patch is missing in that browser
  (plain-wave fallback, "Missing synth" option), and saving/assigning a synth to
  its track stays one undoable mutation. Keep `scripts/test-synth-studio-designer.mjs`
  green.
- `synth-studio-workspace.js` owns `[data-modes-slot]` mode tabs (`notes`, `sound`,
  `performance`, `mix`, `strudel`, `rb338`, `tracker`, `sid`, `speech`), Perform sub-tabs (`stage` | `compose`,
  marked on `performance.dataset.activePerformTab` so `[data-perform-tab]` remains unique
  to tab buttons), `.is-docked` on `[data-master-panel]` in `mix` mode vs floating drawer
  elsewhere, piano-roll grip resizing, templates and persisted `aurago:synth-studio:view:2`
  flags (`panel`, `height`, `library`, `quickStrip`, `performTab`, `noteExpanded`).
  `synth-studio-editor.js` adds compact `60 px` track rows, `.ss-track-fx-badge` quick-jump,
  melodic `[data-scale-fold]`, `[data-editor-expand]`, `[data-close-editor]` and live
  `.ss-roll-playhead`.
  Parameter gestures update existing audio buses and commit one
  undo step; cancellation restores the initial value. Structural edits wait for
  the next bar without restarting transport; cancel obsolete reserved voices even
  inside look-ahead. Stop/deadline takes priority over queued changes. Verify scheduler tests
  and responsive browser flows when changing these contracts.
- `synth-studio-music.js` owns deterministic scale/chord/arp/variation/rhythm,
  groove, transpose, reverse, chord-progression, bassline, motif `melody` and
  scale-locked `harmonize` transforms across all nine supported scales (`major`,
  `minor`, `dorian`, `phrygian`, `lydian`, `mixolydian`, `harmonic_minor`,
  `pentatonic_minor`, `hirajoshi`); `synth-studio-compose.js` splits Harmony into
  `[data-perform-harmony]`, Chord Pads + Arp Live/Latch into `[data-perform-panel="stage"]`
  (sharing Live Stage with `synth-studio-stage.js`), and the Master-Detail generator
  navigator + `[data-compose-clip]` dock into `[data-perform-panel="compose"]`, keeping all
  `<details>`/`[data-music=*]` hooks present in the DOM (falling back to single-host markup if mounted standalone). Preview/cancel never
  changes the project; Apply commits ordinary notes once and calls `options.showNotes()`. Groove humanisation
  and melody generation are seeded and repeatable; progression, bassline,
  melody and harmonizer follow the selected harmony rather than fixed pitches.
  The arpeggiator supports `up`, `down`, `pendulum`, `converge`, `diverge`,
  `pinky`, `random`, `chord` and `strum` orders; live and printed output share
  `arpPitches`/`arpeggio`.
  Format v2 stores harmony, bar-range scenes and track automation; all automation
  counts toward the event/byte limits. v1 validation preserves v1. Upgrade in
  memory and require a create-only v2 copy before enabling autosave.
- `synth-studio-fx.js` and the `FX_TYPES` table in `synth-studio-model.js` share
  one 21-insert rack, including `tape`, `autopan`, `ringmod`, `shimmer`,
  `pingpong`, `wavefold`, `formant`, `resonator` and `autofilter`. Every builder
  routes its wet path with zero idle DC/noise floor and works identically in
  live playback and offline WAV rendering. The inspector also supports single-undo
  insert reordering (`data-fx-move`) and curated multi-FX chain presets
  (`data-fx-preset`). The master strip owns the six momentary Live FX nodes
  (`filter`, `riser`, `stutter`, `tapestop`, `dub`, `roll`); idle bypass routes
  unity dry straight to `perfGate -> limiterPre`, and Live FX remain
  performance-only outside project data and offline renders. The transport
  analyser cycles between `spectrum` (with peak hold), triggered `scope`
  (`audio.waveform`) and `mirror` views (`aura:synth-studio:scope`) as visual
  feedback only.
- `renderWav` in `synth-studio-audio.js` creates voices one second at a time while the
  offline context is suspended (`planRender`, `renderInSlices`). A voice is planned
  complete in its slice, including bend, modulation and release. That is simple and
  keeps a render independent of where the slices fall. `releaseVoice` ends the running
  ramp with `linearRampToValueAtTime(held, at)`; a bare cancel holds the level the ramp
  started from. Automation and audio
  or speech clips stay up front: a stereo source switches the pan law of its
  bus. The fallback without `suspend()` must give the same samples. Verify with
  `node scripts/test-synth-studio-audio.mjs` and `TestDesktopSynthStudioAudioBrowser`.
- The inspector's add-effect control is a valueless `data-fx-add` marker. The
  delegated click handler in `synth-studio.js` must detect it with
  `hasAttribute`, never a truthy `dataset.fxAdd`: an empty dataset value is
  falsy and silently drops every click. `TestDesktopSynthStudioBrowser` pins the
  appended chorus insert and its single undo step.
- The master strip ends in a transparent brick-wall ceiling. `MASTER_CEILING`
  (0.966 / -0.3 dBFS) passes everything below `LIMITER_KNEE` (0.7) unchanged,
  then eases onto the ceiling; pre/post gains give the WaveShaper 2x full-scale
  headroom. The ceiling follows EQ, compression, the mid/side width matrix and
  the Live FX, so no downstream gain can reach the PCM rails. `encodeWav` in
  `synth-studio-audio.js` reuses the same constant as its final mixdown guard.
- `createWidthMatrix` is shared by the master strip and the width insert: width 1
  is exactly neutral for centred and hard-panned signals, 0 folds to mono and 2
  widens them. Never restore a side path that only reaches one output channel.
- `synth-studio-export.js` owns stem isolation, CRC-32 and the store-only ZIP
  writer. Stems solo one track, mute the rest, neutralize the master strip and
  reuse `SynthStudioAudio.renderWav`; tracks without notes are skipped.
- `synth-studio-performance.js` owns pure scene expansion, sustain-to-duration
  conversion, automation reduction and take limits. `synth-studio-stage.js` owns
  scene pads, XY/manual override, point editing and temporary take recovery.
  Takes preserve their source and become distinct unsaved projects. Bound them by
  64 bars and the same renderer/project budgets before scheduling; keep captured
  material on stop or failure. Store drafts through OfficeSession with conditional
  removal, and start recovery only after initial project loading completes.
- Tone/reverb automation uses arrangement ticks, native AudioParam smoothing and
  at most 20 capture samples/second plus gesture endpoints. Manual input suppresses
  that parameter's automation until release. Scene changes release held/sustained
  notes, chase controllers and retain effect tails; Stop cancels future actions.
- Model validation owns project trust boundaries. Notes/controllers use clip-local
  ticks; clips use arrangement ticks. Live playback and offline WAV rendering
  share the native Web Audio implementation. Never schedule musical timing from
  animation frames or copy an upstream live-only synthesizer into offline export.
  `synth-studio-voices.js` (patches, mix buses, voices, controllers) loads before
  `synth-studio-audio.js` (project timeline, live transport, WAV render) in the
  `module-loader.js` asset list and the browser fixtures.
- Reuse OfficeSession drafts/write queues and the conditional Desktop file API.
  Preserve the latest dirty revision on failures; fence asynchronous file, MIDI
  and render results after a project change, permission revocation or disposal.
  A reopened project is paused. Desktop minimization keeps playback; browser-tab
  hiding pauses it. Closing releases notes, input ports, timers and audio nodes.
- MIDI is input-only, explicitly permission-gated with SysEx disabled. The Desktop
  document alone receives `midi=(self)`; untrusted sandboxed app frames deny MIDI.
  Read-only policy changes stop recording and block all project mutations.
- `css/desktop-app-synth-studio.css` owns the app's visual identity. The
  `--ss-color-0` … `--ss-color-7` spectrum is mixed with the current text colour,
  so one token set stays legible in both desktop schemes. Track colours, clip
  headers, library category and tag chips, scene and chord pads, workbench tabs,
  effect-insert markers, master strip group headings and the pitch-hued
  piano-roll notes all take their colour from that spectrum. `--ss-accent` stays
  the app signal colour and `--ss-meter` feeds the analyser and output meter.
  Keep the Desktop accent for the shell and hard-code no colour outside the
  token layer.
- Hidden native range inputs stay anchored to their labels in
  `css/desktop-app-synth-studio-modern.css`. Keyboard focus must scroll the
  owning workbench, never the outer workspace or its clipping ancestors.
- The empty Arrange view reserves horizontal content through the loop end plus
  one bar, even without tracks. Tabbing to either loop handle scrolls its marker
  into the visible ruler. Keep the end-handle focus test in
  `TestDesktopSynthStudioBrowser` at 390, 768 and 1280 px.
- Verify the model/storage checks, `TestDesktopSynthStudioBrowser`,
  `TestDesktopSynthStudioAudioBrowser` and
  `TestSynthStudioMIDIPolicyOnlyAllowsDesktop`. The audio browser test measures
  the ceiling and neutral width through a real `OfflineAudioContext`;
  `scripts/test-synth-studio-audio.mjs` pins the limiter transfer curve and the
  master graph order. Keep all sixteen locales and both Desktop themes usable,
  including compact library/sound-panel controls.

## AuraPinball

Voxel Territory is the `voxel-territory` Games app. The sibling `voxel-territory.js`
owns the lazy `window.VoxelTerritoryApp` window adapter. Its child owns simulation,
rendering, controls, sound, persistence and play tests. Keep the desktop runtime and
resources local. Only an explicit Multiplayer action opens the standalone game.

<!-- pinball:start -->
AuraPinball is the separate `pinball` Games app. Its thin sibling `pinball.js` exposes
`window.PinballApp`; `pinball/AGENTS.md` owns the isolated runtime: a custom deterministic
480 Hz 2.5D physics engine, rules packs for three procedural three.js tables, lamps, the DMD,
synthesized audio, local multiplayer/training, input and lifecycle. Build with
`npm run build:pinball`; verify `npm run test:pinball` and `TestDesktopPinballBrowser`.
Retained ImageGen artwork belongs to `assets/pinball/`.
<!-- pinball:end -->

## AuraGolf

- `minigolf` is a native Games app. `minigolf.js` owns window instances and lazy
  imports the isolated bundle from `js/vendor/minigolf/`. Build it with
  `node scripts/build-minigolf.mjs`; never reuse another app's renderer. The bundle is committed and the desktop and the browser test load it, not the sources, so every change to `minigolf-*.js` must rebuild it with `npm run build:minigolf` in the same commit; `npm run test:minigolf` fails on a stale bundle.
- `minigolf-ball.js` owns the ball markings, player name sprite and shadow. The scene creates and disposes them with the course.
- Scene, fixed-step Rapier physics, round model, views and audio have separate
  modules. Visible obstacles use physics poses. Keep one active ball, transparent
  non-colliding opponents, true cup openings and collision geometry from the
  exported Blender scene. Authoring sources live in `assets/minigolf/` (README and
  `kit/AGENTS.md`); regeneration is deterministic: `generate.py -- --only kits,courses`
  (plus `--course N`, `--worlds <ids>` or `--only previews`) under Blender 5.3.0. The
  course count comes from the worlds, so a full run prints `Wrote <count> courses to <dir>`
  and `--course N` prints `Patched course N in <dir>`. On Windows rerun a courses build
  that hits a transient export lock until it reports the courses, then validate with
  `node scripts/test-minigolf-assets.mjs`.
- UI modules: `minigolf-shared.js` is DOM- and three-free (palette,
  `MAX_NAME_LENGTH` = 24 code points, `POWER_STOPS`, `FLOOR_SURFACES` for physics
  and the map, `aimAlongPath(path, ball, cup, options)` for the start-of-turn aim, which measures
  its distances in 3D so a deck crossing its own lane is not the path for a ball under it (a
  caller without a ball height is compared in the plan view), `createQualityGovernor`). `minigolf-views.js` builds the shell,
  imports `-hud`, `-menus`, `-scorecard` and `-tutorial`, and merges the menus and
  scorecard functions into its view; `-hud` imports `-minimap`. UI factories receive
  `tr`, `esc` and `icon` as arguments. Register each new `tr` module in
  `desktopLocalI18nHelpers` (`ui/i18n_lint_test.go`).
- P2 renderer modules: `minigolf-looks.js` (pure data: `LOOKS`, `TIERS`,
  `lookOf()` reading the manifest `world`, `placementMatrix()`),
  `minigolf-post.js` (`createGradePass()`, static scene-linear contrast,
  saturation and restrained radial vignette), `minigolf-camera.js` (pure intro-flight maths), `minigolf-sky.js` (per-look sky
  dome, `createEnvironment()` PMREM, and for the moon a seeded 1,250-star field with
  a galactic band, colour tints, high-tier twinkling with diffraction spikes, three
  GPU-timed shooting stars and an Earth with drifting clouds, night-side city lights
  and an ocean glint), `minigolf-water.js`
  (open disc and the `water-shore` material), `minigolf-props.js` (kit materials
  from glTF extras, `buildProps()` instancing, the shared shader clock) and
  `minigolf-fx.js` (fixed particle pools, ball trail, rings, fireworks).
  `minigolf-scene.js` stays the owner: it caches kits and environments (fetched through
  `minigolf-models.js` together with the optional model pack),
  loads courses, runs the composer and exposes the public API. New modules import
  only `three`, `minigolf-shared.js` and each other; the pure parts are covered by
  `scripts/test-minigolf-look.mjs`.
- Optional model pack (`ui/3d/minigolf/models-v1/`, not written by `generate.py`; see
  `assets/minigolf/models/`): `minigolf-models.js` fetches a props kit and the models of its look
  together (`createKitLoader()`) and swaps the kit node `prop-<look>-<prop>` for the pack node of
  the same name (`applyModelPack()` keeps the kit's `aurago_prop` tags, radius and spin, with the
  height and triangle count of the pack manifest). `kitFor(id)` in `minigolf-scene.js` is the cache,
  `stats().pack` counts the swapped props since the scene was created (it adds up over the kits of
  one session), and a missing pack or a model that fails to load leaves
  the kit prop in place. Verified by `scripts/test-minigolf-models.mjs` (part of
  `npm run test:minigolf`) and `TestDesktopMinigolfModelsBrowser`.
- Moon sky effects are data-driven from `LOOKS.moon.sky` (`stars`, `galaxy`, `bandPole`,
  `galaxyCore`, `meteors`, `earth`). The whole sky freezes with `golfTime`; `setReduced(true)`
  additionally hides the shooting stars, and the `low` tier keeps the static sky without
  twinkle/sparkle or shooting stars (its `twinkle`/`motion` flags). `scene.stats().sky`
  exposes `{stars, sparks, meteors, activeMeteors, meteorOn, reduced}`; the browser smoke
  checks the moon field, that the other five worlds keep a clear sky (their night stars
  are shader stars) and that the four weather worlds simulate weather.
- Pirate Bay sea life (`world === 'pirate'` only; `low` tier drops and clears it,
  switching to another world clears it): `minigolf-sealife-paths.js` (DOM- and
  three-free deterministic contour loops, superellipse shore clearance, boids
  habitats, surfacing/leap schedules, `seaRemap`, `place`), `minigolf-sealife-shaders.js`
  (reusing `chat/ocean-life-shaders.js` GLSL chunks with lagoon absorption,
  superellipse `insideIsle` discard, fog, `NeutralToneMapping` and sRGB output)
  and `minigolf-sealife.js` (`createPirateSeaLife`, caching the existing
  `system-world/sea-life/v1/`, `chat-ocean-life/v1/` and `screensaver/abyss/v1/`
  GLBs across courses, instancing merged meshes, shark-scattered boids schools,
  leaping fish, dorsal-fin surface wake rings, whale surfacing/blow, and reduced-motion
  pose freeze). Counts: `medium` 7 reef sharks, 3 hammerheads, 3 turtles, 2 mantas,
  1 whale, 4 moon jellies, 6 fish schools; `high` 10 reef sharks, 5 hammerheads,
  4 turtles, 3 mantas, 1 whale, 6 moon jellies, 11 fish schools. `stats().seaLife`
  exposes `{ active, loaded, failures, tier, sharks, hammerheads, turtles, mantas,
  whale, jellies, schools, fish, visibleBig, visibleFish, drawCalls }`. Verified by
  `scripts/test-minigolf-sealife.mjs` (included in `npm run test:minigolf`) and
  `TestDesktopMinigolfBrowser`.
- Desktop pet mascots (`world === 'temple'` only; the other worlds carry none):
  `minigolf-pet-decor.js` owns the roster (`MASCOTS`: `kroko` the crocodile at
  1.7 m, `rexi` the T-Rex at 2.6 m, `MASCOT_WORLDS`), the pure placement
  (`petDecorCandidates(course, {propBounds})`) and the runtime
  (`createPetDecor({scene, course, ground, assetURL, tier, reduced, propBounds})`).
  The models are the shared Desktop pet GLBs (`/3d/pets/<folder>/model.glb`) and
  the curated stationary spectator packs (`/3d/aura-drift/pets/<folder>.json`,
  the same ones Aura Drift uses); the module never writes them. The spots come
  from the manifest of the loaded hole, never from the Blender build: beside the
  lane (half the lane plus its rails and the body radius away from the main route
  and every branch of it), on the island (the body reaches past the shore), clear
  of the solid props (ground cover may lie under the feet) and `MASCOT_GAP` apart
  from the other mascot. The height comes from a ray against the visible meshes
  of the course GLB; a spot in the water or under a bridge takes the next
  candidate. The mascots react to the ball (idle, greeting under 7 m, cheer under
  3.5 m), reduced motion freezes the skeleton, and the nearest one (low tier) or the
  two nearest ones (medium and high) within 70 m are drawn; they cast no shadow.
  `stats().mascots`
  exposes `{loaded, failed, total, visible, animated, folders, spots}`. Verified by
  `scripts/test-minigolf-look.mjs` (included in `npm run test:minigolf`) and
  `TestDesktopMinigolfBrowser`.
- P3 physics modules, DOM- and three-free so Node tests cover them. `minigolf-collision.js`
  (`readColliders(glb)`, `colliderDigest(groups)`) reads physics meshes from the course GLB:
  mesh nodes with the extra `aurago_collider` (`grass|sand|wood|stone|metal`), world
  transform through TRS/matrix and the parent chain in the term order of
  `export.glb_fixed_colliders`, bit-identical Float32 vertices welded per surface in triangle
  order, collapsed triangles dropped (their vertices stay), groups in that surface order as
  typed arrays. The digest (contract V1 in the P3 plan) must equal the Python
  `glb_collision`. `minigolf-mechanics.js` imports nothing: obstacle poses
  (`rotate|slide|spin|gate|boulder`), `validateObstacle|Mechanic` and the zone logic
  (bumper kick, boost, teleport, cannon) that the live step and `predict()` share through a ball
  adapter. Physics accepts typed mesh arrays, `course.gravity` (finite, 0 < g <= 20, default
  9.81), `metal` rails (restitution 0.80), obstacle parts `box|ball|cylinder` and `mechanics`.
  Only `rest|cup|water|out` end a shot; `impact`, `bumper`, `boost`, `teleport` and `cannon`
  only report (`lip` and `capture` too), and `predict()` returns `zone: 'teleport'|'cannon'|null` and `cup`. Verify with
  `scripts/test-minigolf-collision.mjs` and the mechanics, loop prototype and seam cases in
  `scripts/test-minigolf-physics.mjs`; the loop cases run at the gravity of every world that
  carries one (4, 9.81, 3.71) and pin the boost speed each loop needs with the pad 1.5 m ahead
  of it: 9 m/s at R 1.3 (moon), 12 m/s at R 1.4 and R 1.5 (Earth), 9 m/s at R 1.3 and 11 m/s
  at R 1.5 (Mars).
- Physics payloads: `lip` `{ speed }` (non-terminal, once per shot, the ball leaves
  the cup opening without dropping); `capture` `{ id, muzzle }` (a cannon takes the
  ball, at the entry); `bumper` adds `at`, `radius` and `speed` (horizontal, before
  the kick); `water` and `out` add `speed`; `rest` with `forced: true` after
  `SHOT_TIMEOUT` (the ball stays where it is). `predict()` returns `cup` by the live
  `dropsIn` rule. Over the cup opening the rim may lift the ball at most `LIP_HOP` metres (live step and `predict()`, one shared helper), because the rim corner otherwise throws fast balls off the course; pinned by the overshoot cases in `scripts/test-minigolf-courses.mjs`.
- Existing shots stay bit-identical (`dropsIn` keeps its arithmetic; the new events
  only read state). The 36 recorded routes in `ROUTES` of
  `scripts/test-minigolf-courses.mjs` must replay unchanged; a time-limit change
  needs a note.
- Weather and time of day (`pirate`, `temple`, `volcano` and `frost`; Moon Station and Tharsis keep their own sky):
  `minigolf-weather.js` is pure data and maths (`WEATHER_WORLDS`, `WEATHER_KINDS`,
  `MAX_PUDDLES` = 24, `normalizeSeed`, `randomSeed`, `isWeatherWorld`,
  `weatherOrdinal(courseIds, courses, index)`, `sunHeight`, `dayPhase`,
  `weatherCondition(seed, ordinal)`, `puddleLayout(course, condition)` → `{ specs, count }`,
  `puddleSpecs`, `weatherLook(look, condition)`, `formatHour`, `weatherLine`).
  The round seed (`round.seed`, optional in `round.v2`; a save without one gets a random
  seed when it loads and is written back) fixes kind, clock, wind, wetness and puddles of
  every hole, so all players of a round play the same sky; a hole never repeats the kind
  of the hole before it and the clock advances, the night faster than the day.
  `minigolf-weather-fx.js` draws the rain, ash or snow streaks (GPU-animated `LineSegments`) and the puddles
  (one `InstancedMesh`); Ember Caldera shows ash and Glacier Crown snow instead of rain, and
  neither wets the lane nor leaves puddles. `minigolf-weather-scene.js` owns the derived look, the
  environment maps (LRU of 8, key `world:seed:ordinal`), the storm lightning and
  `flagFly`/`windFlags`. The scene exposes `setWeather(condition)`, `setPuddles(list)` and
  `stats().weather`; `minigolf-sky.js`, `minigolf-water.js` and `minigolf-sealife.js` take
  `setLook(next)`. Night stars are procedural in the dome shader (`sky.nightStars`), so
  `sky.stars` stays 0. Physics: `rollDistance(speed, surface, wetness)`,
  `createPhysics(course, { weather })`, `setWeather({ wetness, puddles, count })` and
  `getPuddles()`; the probe keeps the first `count` candidates whose centre and eight rim
  points lie flat on grass or sand, in a throwaway world, so the live world stays
  bit-identical without weather. Wetness scales rolling (`WET_BRAKE` .5, `WET_DRAG` .35),
  a puddle adds `PUDDLE_BRAKE` 1.0 and `PUDDLE_DRAG` 2.2 over `PUDDLE_EDGE` .1 m. Wind is
  visual only. The setting `weather` (default on) is defined in `normalizeSettings()` and
  applies at once. Verified by the weather sections of `scripts/test-minigolf-look.mjs`
  and `scripts/test-minigolf-physics.mjs`, the seed cases in
  `scripts/test-minigolf-model.mjs` and `TestDesktopMinigolfBrowser`.
- For each world, `minigolf-horizon.js` builds one seeded background mesh
  (under 20,000 triangles, no shadows). For Pirate Bay and Jungle Temple
  `minigolf-archipelago.js` places islets, harbours, boats, shrines and waterfalls.
  For Moon Station `minigolf-orbital.js` places ring stations, satellites and debris.
  Both use `minigolf-backdrop.js` for coloured geometry, lit windows and the
  shared motion clock. Keep all scenery beyond the shore and leave the view
  to Earth open. For the other three worlds `minigolf-landmark-lights.js`
  batches depth-tested lights, chimney wisps and sparks for present kit nodes. Share
  the kit's motion switch and clock. Keep both meshes under the course root for
  disposal and outside collision, floor and obstacle discovery. Keep light offsets
  aligned with the Blender props in `assets/minigolf/kit/`. No extra asset fetches.
- P3 scene and game: `overviewFor(course, aspect)` (`minigolf-camera.js`, pure) returns the overview
  pose, `shadowHalf`, `waterRadius` and `fogScale`. An island half-axis up to 5.5 m keeps the
  fixed (10, 13, 14) view of the tee/cup midpoint (shadow ±9, water 60, fog scale 1).
  For all shipped courses, target the plan box of `path` and every `corridors` line.
  Fit the projected routes including raised loops to the viewport at 43° vertical FOV
  with room for the HUD. Holes 1–18 keep at least 28 m distance and 2.45 times
  the island half-axis to include the offshore landmarks. The optional aim camera
  looks 3.4 m ahead of the ball. On holes 1–18 `buildProps().revealBall` checks
  the close sightline against kit bounds after camera updates, even without motion.
  Hide only obstructing instances, including every primitive and spinning part,
  and restore them on orbit or zoom out. Keep collision and obstacle nodes intact.
  For fixed cover, the scene's small screen-facing locator draws only behind opaque
  surfaces using the inverse depth test. Dispose it with the scene.
  `scripts/test-minigolf-look.mjs` checks both 4:3 and 16:9 projections.
  Shadow ±max(9, island
  half-axis + 1.5) and water radius max(60, 5 · island half-axis) still cover the whole island.
  `fogScale = min(1, 21.56 / distance)` multiplies the look's `FogExp2` density in `applyLook`, so
  the fog over the lane stays consistent across viewing distances. Cap heavy weather
  fog and retain cool fill light through dusk on Pirate Bay and Jungle Temple.
  The scene follows the pose (orbit `maxDistance`, camera `far`, sun target at
  the island centre). `scene.load(course)` always reads the colliders from the GLB (manifest v2 has no
  `course.colliders`; an unreadable GLB or one without a `grass` collision throws `course_collision`) and resolves to
  `{ colliders }`; the game passes `{ ...course, colliders }` to physics and the lane map. Nodes with
  the extra `aurago_spin: { axis, speed }` turn about their local axis unless motion is reduced.
  `boost`, `teleport`, `cannon` and `bumper` events only play sound and effects (`spark` bursts,
  `scene.resetTrail?.()` on teleport, the `bumper` burst and flash) and never end `busy`.
  Developer route search lives in `scripts/lib/minigolf-routes.mjs` (`loadCourses`, `runShot`,
  `progress`/`remaining` along `corridors`/`path`, `findRoute`, `timedRoute`, `replayRoute`) with the
  CLI `scripts/minigolf-route-search.mjs [--dir] [--course id|number|look-NN] [--json]`.
- `settings(values, track, focus)`, `audioSettings(settings, track)` and
  `credits(tracks)` in `minigolf-menus.js` are the stable entry points for the
  settings, sound and credits panels.
- Model and HUD: `cancelShot(round)` (`minigolf-model.js`) drops a discarded shot so
  `beginShot` works again; `underParStreak(player, round, courses)` counts holes under
  par in a row. A hole ends after `shotLimit(par)` = `max(12, 2 · par + 2)` shots and
  records at most `strokeLimit(par)` = `shotLimit(par) + 1` strokes; the same limits bound
  a saved round, every finished hole's score and a best (`normalizeBest` sums the
  `strokeLimit`s of the courses of a mode), and `recordHole(best, round, course)` takes the
  course for its limit. A course without a par keeps 12/13, so existing saves stay valid.
  `hud.plaqueInfo({ distance, best, weather }, lang?)`, `hud.toast(key, values?)`
  and `hud.update(round, course, busy)` (the chip shows `strokes + 1` while busy) are
  in `minigolf-hud.js` with `formatDistance`; `holeStars(strokes, par)` and
  `starTally(best, courses)` are in `minigolf-menus.js`. New keys go into all 16
  locales after `minigolf.tutorial_skip`.
- Audio: `effect` takes the cue types `bumper`, `capture`, `lip`, `poof`, `fanfare`,
  `chime`, `low`, `best` and `turn` (`delay` clamped to 0-2 s, sounds from `playCue()`
  in `minigolf-audio-synth.js`); `ui` adds `card`, `select`, `switch-on` and `switch-off`.
- The first-putt introduction lives in `minigolf-tutorial.js`: `tutorialNext()` and
  `tutorialView()` are pure, and `createCoach()` renders its single bubble.
- Controls cover keyboard, mouse and touch: held arrow keys scale with frame time
  (Shift keeps fine steps), a one-finger Aim drag putts from anywhere, and
  optional persisted settings add a four-degree aim assist, per-turn camera
  framing behind the ball and roll following — all still usable under reduced
  motion. Visuals add a dotted aim line (`aimDots`, instanced spheres sized in pixels) with a color-graded power ring, penalty
  rest markers, name tags on ghost balls, a lane map with a persisted toggle, and
  the animated scorecard with grade badges, on top of the P2 look below.
- Polish round: `C` (Camera/Aim), `M` (lane map), `F` (to the ball) and `O` (course overview via `glideToOverview()`) work as single keys while no panel is open
  (`key()` in `minigolf-game.js`; a text field keeps its letters, a focused button does not). The aim dots travel along the preview
  (`AIM_FLOW_SPEED`) and taper (`AIM_TAPER`), hazard-bound trajectories tint the final 30% of dots toward red, a ring marks the first
  rail contact, a 3D pullback tether (`pullLine`) links ball to drag length, and the power ring, the bounce ring and the end
  marker keep a pixel floor (`AIM_RING_MIN_PX`, `AIM_END_MIN_PX`, `AIM_BOUNCE_MIN_PX`) on large courses (with `previewEnd` hidden on cup-in previews and colored by teleport/cannon/hazard); dragging back inside `DRAG_DEAD_ZONE` enters `cancel-zone` (dimming the power ring, hiding aim previews, and setting `data-cancel="true"` on the HUD meter). All of that stands still
  under reduced motion, like the breathing rest marker. `markBall` draws a darker equator ring, pole dot and subtle object-space dimple shading on a glossy (`roughness <= 0.30`) ball, so
  a rolling ball visibly turns; a raycast-cached ground contact shadow (`updateBlob`) sits directly on the floor below the ball across all quality tiers and scales/fades with air height. `putter` pivots around its grip (`PUTTER_GRIP_Y`) for aim pullback and an animated backswing/follow-through (`SWING_DURATION`) on strike unless reduced. `setGhosts` reuses a ghost and its name tag for the same player between turns (no canvas texture per
  turn); `load()` clears them, and `fitTags` hides a ghost closer than `GHOST_OVERLAP` to the active ball (two spheres in one place
  fight over the depth). `scene.offscreenDirection()` feeds `hud.cupPointer()`/`placePointer` (pure, tested), which keeps the
  edge arrow clear of the plaque, map and chips (`hudZones`). `map.update(..., aim)` draws the predicted trajectory polyline when available (falling back to the flat roll distance). Rolling ball follow (`followEnabled`) translates both `controls.target` and `camera.position` smoothly so the current viewing direction and zoom stay intact. The hint line and the toast stack share `.mg-bottom`, so a toast never covers the hint. The progress track and the menu
  brand bar take the world colours (`--mg-world`).
- P2 look: `LOOKS` (exposure, sky, fog, sun, rim, environment intensity, bloom,
  grade, water mode, FX palette) drives each world. The renderer uses
  `THREE.NeutralToneMapping` with per-look exposure, no hemisphere light, and
  `scene.environment` from the look's PMREM (kept per look for the scene's
  lifetime). The sun shadow camera covers ±9 m around the island (wider for large P3
  islands, see `overviewFor` below). `TIERS` (read
  through `tierConfig(tier())`) sets pixel ratio, shadows and `shadowRadius`, bloom,
  `fxaa`, `bloomScale`, clouds, twinkle, water motion and glints, scatter, motion,
  particle caps and the trail; the governor still chooses `auto`. Low has no
  shadow maps and no composer: `renderer.render` keeps native antialias and a soft
  radial-gradient `CanvasTexture` plane shadows the ball.
- P2 post/tier contract: Medium and High run `RenderPass` → `UnrealBloomPass` →
  `minigolf-post.js` grade → `OutputPass` → `FXAAPass`. The grade is static,
  scene-linear and `toneMapped:false`, with no time, grain or noise; FXAA consumes
  the display-referred output. Bloom is one-third of the physical drawing buffer on
  Medium and one-half on High (`bloomScale` 1/3 and .5). `PCFShadowMap` stays in use, with
  `sun.shadow.radius` 0/1.25/2 from `TIERS.shadowRadius`; Low bypasses the composer.
- Kits and course data: `props-<look>.glb` is fetched once per look per scene
  (`kitFor`, in parallel with the course fetch). A failed fetch resolves to null and
  the course plays without props. The kit owns the geometry; `buildProps()` makes one
  `InstancedMesh` per prop primitive with cloned, patched materials. A course switch
  disposes the props, sky, water and course tree; `dispose()` also releases the
  PMREM targets, pending kit trees and effects. Manifest use: `world` is the look
  (`lookOf()`: `pirate|temple|moon|volcano|frost|mars`, and a course of an unknown world throws
  instead of being drawn in the wrong one; the manifest has no `look`
  field), `path` drives the intro flight
  (no path, no flight), `props` are `[name, x, y, z, yaw, scale]` placements, and
  `worlds[].preview` feeds the menu cards. The game does not read `kits`; the scene
  reads `island` for framing. The game accepts only manifest `version` 2 with one `worlds` entry
  per six courses (`courses.length === worlds.length * 6`),
  `course-NN.glb` models and a string `collision.digest` per course; there is no v1 branch and no
  legacy world id (`garden|coast|night`) anywhere: `LEGACY_LOOK`, `WORLD_ALIAS` and the old icons and accents are gone.
- Node contract: `aurago_hidden` on the `rail-wood|stone|metal` collision nodes hides them at
  load (the collision stays in physics). `rail-trim` is plain decor. `water-shore` takes the
  shore material (`TEXCOORD_0.x` is the distance to the shore; animated foam). Only nodes
  with `aurago_spin` turn (teleporter rings, radar arm); the temple sun wheel is a static
  prop and the scene has no windmill pivot. `flag` waves about its pole on every tier
  unless reduced: the hoist is the pivot and the fly turns about that vertical axis.
  Reduced motion returns the flag to rest. The cloth is authored in world space, so
  the scene moves the node origin onto the hoist before the turn.
- Material extras (`patchMaterial`): `aurago_kind` picks the response. `foliage`
  with `aurago_sway` bends with height. `cloth` with `aurago_sway` uses the same
  wind, but a vertex within 3.5 cm of solid geometry of the same prop stays put
  and the effect grows out to 22 cm, so a flag stays on its pole. Both are scaled
  by the `golfMotion` switch;
  `emissive` and `glow` multiply their emission by `COLOR_0` and take
  `aurago_flicker`; `glass` loses its transmission (transparent at 0.55 opacity).
  `aurago_strength` is not read at runtime; the exported emission is used.
- Water and sky shaders: `createWater(..., island)` centers the water disc on `island.center`, computes lagoon depth from the superellipse island contour (`uHasIsland`), derives analytic multi-octave wave normals, shallow caustics and directional sun specular glints (`high` tier), switches on the look's water mode (`lagoon` Pirate Bay, `jungle` Jungle Temple, `lava` Ember Caldera with flowing veins under basalt, `ice` Glacier Crown with wind streaks between the floes, `void` for Moon Station and Tharsis without any disc), and places `#include <fog_fragment>` before `#include <tonemapping_fragment>` / `#include <colorspace_fragment>`. `minigolf-sky.js` shades sunlit clouds, adds a second distant Jungle Temple silhouette ridge, and renders a warm twilight terminator band on Earth.
- Effects: `burst(type, position, speed, info)` types are `strike`, `impact`, `water`,
  `cup`, `ace`, `win`, `boost`, `teleport`, `cannon`, `spark` (fallback glow burst), `bumper` (gold flash ring sized by `info.radius`) and `dust`; `info.surface` (`sand`) selects the sand cloud on a strike, and `wood`, `stone`, `metal`, `grass` or `sand` select the impact particles. A `water` burst throws glowing blobs on the lava sea and bright shards on ice instead of the lagoon splash. A 6-slot reusable ring pool (`playRing`) avoids overwriting concurrent rings (eagle/birdie cups emit an extra outer gold ring and extra sparkles; teleporters, boost pads and cannons emit dedicated bursts). Ambient glints, fireflies, embers, snow and dust read `ctx.island` bounds so Pirate Bay water glints always spawn outside the island contour. The
  rolling sand plume follows `update(dt, snapshot)` and its optional
  `snapshot.surface`. The pools are fixed buffers capped by `TIERS.particles`
  (confetti: half); nothing allocates per frame. The ball trail is 28 points (`NormalBlending` with speed-scaled width), on
  medium and high only, and shows once the ball moves faster than 0.6 m/s.
- Camera and effects: `glideToBall()` (0.4 s, keeps the view direction and a hand
  zoom, `userZoomed`, otherwise 3-8 m; no-op during the intro), `orbitCup(seconds)`
  (120° at 35°, 4-7 m, `false` when reduced), `shake(strength)` (0.25 s, added after
  `controls.update()`), `popBall()` (0.3 s) and `kickFlag(amount)`. `burst()` takes
  `bumper`, `ace` and `dust`; `strike` clears the trail.
- Tunables: `CUP_SPEED` (2.4 m/s), `SHOT_TIMEOUT` (20 s), `LIP_MARGIN` (.02 m) and `LIP_HOP` (.03 m) in
  `minigolf-physics.js`; `NEAR_MISS_RADIUS` (.7 m), `HARD_HIT` (6 m/s),
  `ACE_SCORE_DELAY_MS` (2200) in `minigolf-game.js`; `AIM_DOT_*`, `TAIL_*`, `FLAG_*`,
  `GLIDE_TIME`, `SHAKE_TIME` and `POP_TIME` in `minigolf-scene.js`; toast durations in
  `TOASTS` (`minigolf-hud.js`).
- Intro flight: `createIntro()` follows the path at 2.2 m behind and 3.2 m above,
  looking 2.5 m ahead, for 0.35 s per metre clamped to 2.5–6 s, and then settles
  on the overview pose. `scene.skipIntro()` ends it (returns true when one was
  running): pointer down on the canvas, wheel, orbit start, a strike burst and
  `setReducedMotion(true)` call it. `focusBall()` ends a running flight as well, and
  `minigolf-game.js` calls `skipIntro` on any keydown without consuming the key. A
  `frameTurn` queued during the flight runs after it.
- Reduced motion (OS/Desktop preference, `data-animations="false"` or the checkbox)
  skips the flight, stops particles, fireworks, sway, flicker, spin, flags and
  water and sky animation, and keeps the gold ring static. It also skips the glide, orbit, shake and pop, opens
  the flag without waving, keeps the cup glow at .8 opacity, and leaves only the
  rings of the effects. The ball
  trail stays. Low tier also drops scatter props, sway, flicker and spin, the
  composer (bloom/grade/FXAA) and the trail, and freezes the water.
- `stats()` also reports `look`, `props` (placed instances), `env` (environment
  set), `intro` (flight running), `trail` (visible trail points),
  `post: {fxaa, grade, bloom, bloomScale}` and
  `shadows: {enabled, size, radius}`. The camera and aim fields
  are `aimDots` (visible dots), `cupGlow`, `flagLift`, `orbit`, `tween`, `shake` (seconds
  left), `ballScale` and `userZoomed`. `triangles` and
  `calls` count the whole frame: `renderer.info.autoReset` is false and the counters
  reset once per frame. Before P2 they covered only the last composer pass, so only
  frame rates compare with older runs.
- Saves contain settled shots only. Pause, minimization and hidden tabs stop
  simulation/audio; closing releases GPU, WASM, audio, observers and listeners.
  Respect reduced motion while retaining gameplay obstacle movement.
- Storage: `round.v2` keeps the saved round with each player's colour and the weather
  seed; `best.v2`
  holds `set`, `rounds` (full and worlds only) and `holes` (per course, any mode);
  `settings.v1` holds `tutorial` (0–2, where 2 hides the introduction), `showMap`
  and the other fields. `normalizeSettings()` is the only place that defines
  settings fields, and `saveSettings()` keeps unknown stored fields. The v1 round
  and best keys are removed without migration, with a one-time notice when no v2
  progress exists.
- World ids are `pirate` (holes 1-6), `temple` (7-12), `moon` (13-18), `volcano` (19-24), `frost` (25-30) and `mars` (31-36); `WORLD_ICONS`, the accent
  tables in `css/desktop-app-minigolf.css` and the locale keys `minigolf.<worldId>` cover exactly these six
  (the P1/P2 keys `minigolf.garden|coast|night` are removed from all 16 locales). Optional card previews come from manifest
  `worlds: [{ id, preview }]`; the game accepts only relative image paths (webp,
  png, jpg, avif) without `..`.
- Styling uses `--mg-*` tokens aliased to Desktop `--vd-*` theme tokens, with no
  theme-name selectors. UI timers advance with the `frame()` loop, never
  `setTimeout`. `data-reduced` on the app root disables transitions and animations.
- While the panel is `menu` the footer `.mg-controls` is not rendered (CSS on
  `data-panel`; the stage resizes through its observers). `showMenu()` calls
  `hud.clearToasts()` first, so later toasts such as `progress_reset` still show.
  Taken colour swatches carry a strike line besides the dimming. With two players
  the podium renders two steps centred as a pair (`data-count="2"`).
- `inspect()` is additive: `hud` (`meter`, `bannerCount`, `banner`, `toasts`,
  `map`), `tutorial` (current step), `menuStep` (menu panel only) and `weather`
  (kind, phase, hour, wetness, puddles, seed, ordinal) with `weatherSetting`.
- Scene helpers `frameTurn`, `skipIntro()`, `setFollow`, `setAimCamera`, `setRestMark`,
  `panAt`, `screenPosition()`, `cancelDrag()`, the optional `info` argument of
  `burst()` and `stats().tier` are optional-callable (the game calls them with `?.`).
  `cancelDrag()` restores a changed aim from before the press and reports `onAim` with
  `phase: 'cancel'`.
- Audio is the `minigolf-audio.js` facade over `minigolf-audio-engine.js` (context,
  buses, limiter, voices, loops, reverb), `minigolf-audio-music.js` (crossfades,
  ducking) and `minigolf-audio-synth.js` (UI blips, ambience, impulse responses).
  AuraGolf must not load Synth Studio. Create no `AudioContext` and make no `fetch`
  before a user gesture (`unlock()`). Persisted zero volumes stay zero.
- Scene files are `ui/3d/minigolf/course-NN.glb`, `props-<look>.glb`,
  `previews/<look>.webp` and `manifest.json` (contracts in `assets/minigolf/README.md`
  and `kit/AGENTS.md`). A missing preview falls back to the drawn placeholder.
- Audio comes only from `ui/3d/minigolf/audio/`, generated from
  `assets/minigolf/audio/sources.json` by `scripts/build-minigolf-audio.mjs`.
  `--check` verifies SHA-256, the licences (sound effects must come from a
  `CC0-1.0` source; music may also come from a locally generated master marked
  `unverified`), the budgets (SFX ≤ 2 MiB, music ≤ 6 MiB, manifest ≤ 128 KB) and
  stray files. Never hand-edit `manifest.json`; change the
  recipe and rebuild. `REQUIRED_GROUPS` must equal the manifest SFX groups and
  every `AUDIO_CREDITS` entry must carry the licence of its source, which the
  credits panel shows.
- `pause()` suspends the context and freezes `position`. `setMusic('menu'|world)`
  and `setAmbient(world)` take the world id as is (unknown ids select the menu track or no ambience). `cup`,
  `cannon` and `win` duck the music. `effect('cannon'|'boost'|'teleport')` exists
  and is played by the game from the matching physics events.
- The browser test's zero-tolerance underrun assertion can flake under heavy
  machine load; rerun once before suspecting a regression.
- Validate `npm run test:minigolf` (model, `scripts/test-minigolf-look.mjs`,
  `scripts/test-minigolf-sealife.mjs`, UI, physics, asset, course and audio checks), `npm run test:synth-studio`,
  `node scripts/build-minigolf-audio.mjs --check`, `node scripts/build-minigolf.mjs --check`
  (6 MiB cap, pinned Three.js 0.188.0 and Rapier 0.21.0), `TestDesktopMinigolf*`,
  `TestFrontend_StaticI18nKeysExistInEnglishBundle` and the desktop bundle checks.
- `TestDesktopMinigolfBrowser` needs `AURAGO_RUN_BROWSER_SMOKE=1`. Functional
  smoke without screenshots uses device scale 0.5 and selects Low through Settings
  after initial load and fresh-profile reset to bound software-GPU cost. CSS viewport
  sizes stay unchanged; screenshots and benchmarks retain device scale 1 and their
  requested quality. Keep all physics/audio/input/layout checks within a 22-minute
  page deadline and the 30-minute CI test budget. This machine's
  headless Chrome reports `prefers-reduced-motion: reduce`, so the smoke emulates
  `no-preference` only for its first intro check, resets it, and then requires that
  later loads under reduced motion start no flight. It loads the finale of each world of manifest v2
  (the highest course number of the world, today `pirate-06`, `temple-12`, `moon-18`, `volcano-24`,
  `frost-30` and `mars-36`;
  `AURAGO_MINIGOLF_ALL_COURSES=1` loads every course) through the menus
  (`graphics.look` equals the world id, props and environment present; the moon sky reports
  stars, sparkles and shooting stars and follows the motion preference, the other five worlds keep
  a clear sky, and the four weather worlds show a weather kind, a clock and the round seed while
  Moon Station and Tharsis show none), checks
  `graphics.post`/`graphics.shadows` against the effective tier, and checks that the ball rests on its tee
  floor, which proves that the collision came from the GLB; the world cards are `full,pirate,temple,moon,volcano,frost,mars,practice`. `AURAGO_MINIGOLF_BENCHMARK=1`
  logs 240-frame 1920×1080 measurements per tier (run with `go test -v`).
  Browser/GPU measurements and human listening remain separate acceptance steps.
  Keep `minigolf.*` in all sixteen Desktop locales, including the
  `follow_ball`/`aim_camera`/`magnet`/`hole_map` and score-grade keys; settings
  persist `follow`/`aimCamera`/`magnet`/`weather`/`tutorial`/`showMap` additively.
  See `documentation/minigolf.md`.

## Newspaper

- Keep one native audio player per window across reader redraws. Bind its source to the selected revision. Creation overrides, per-channel delivery formats and the single saved Chromecast with local daily or one-time playback use the server's Newspaper APIs. Disable mutations in read-only mode and keep archived playback available.
- Show the recording's localized failure reason beside its retry button, including model failures and spending limits.

- `newspaper.js` owns one window reader for today's immutable edition, articles, archive and preferences. When only an earlier issue exists, keep it readable and offer creation of today's issue; do not offer today's correction flow on older issues. Closing the window cancels only UI work; the server owns ongoing research and delivery.
- Preferences include section-bound RSS feeds. A new revision can carry an optional correction note; the reader displays it on the published issue without changing older revisions.
- Show configured research capabilities and actionable setup reasons separately from last-attempt errors. Preserve optional run counters (candidates/read pages/accepted stories) and missing-topic labels after completion or failure. Escape topic labels like all other external text; older run JSON without counters must remain readable. Config exposes `max_searches` with default 32 and range 1–64. Verify `TestNewspaperResearchTranslations` and `TestNewspaperConfigResearchBrowser` alongside the reader matrix.
- Escape all source text and allow only safe HTTP(S) source links. Show actual publication and source times, partial coverage, single-source disclosure, run progress and delivery uncertainty. Keep the same issue when moving between views and preserve reading position.
- A redraw must not steal reader input: restore focus, text selection and the confirmation code across repaints, and keep the unsaved-changes hint in step with the draft. Cite sources as numbered markers that match the numbered source list, and report delivery status as a coloured chip. Run counters stay visible after completion or failure. Verify with `TestDesktopNewspaperBrowser`.
- Show localized email-confirmation bounce suppression, rejection, configuration failure, uncertainty and cooldown messages from structured API codes. Send code first saves the selected sender account and recipient address, without saving unrelated draft preferences; never send through a stale stored account. Do not render raw AgentMail response text or repeat a blocked send automatically.
- Load `desktop-app-newspaper.css` lazily, use both Desktop themes, all 16 `newspaper.*` locale entries and the Papirus/WhiteSur Newspaper icons. Verify with `TestDesktopNewspaperBrowser` and `TestNewspaperTranslations`.
- The paper surface is print-like (masthead with ears and folio line, column rules, justified hyphenated excerpts with drop caps, Ressort flow, colophon); app controls (publish meta, PDF, revision, audio/Cast, delivery, research tools) live in desk cards outside `.np-paper`. Teasers are articles whose headline button carries `data-story` (stretched click area). Articles offer previous/next navigation (Alt+←/→). Verify with `TestDesktopNewspaperBrowser`.

## TubeWatch

- `tubewatch.js` reads its state through `ctx.api` with `If-None-Match`: the shell exposes the response `ETag` as `body.version` and reports `304` as an error with `status 304`, so an unchanged state costs no payload. All open TubeWatch windows share one refresh timer (`refreshSubscribers`) and one in-flight state request (`sharedState`); a mutation refreshes the peers. Every successful mutation calls `invalidateSharedState()` first (new generation, cleared `etag`, dropped in-flight request), so a state request that started before the mutation cannot answer the sidebar with a stale `304`: `loadSharedState` reports `stale` for such an answer and `refresh()` repeats it.
- The loaded list is capped at 200 videos (`LIST_CAP`): "Load more" is hidden at the cap, and an automatic refresh keeps the loaded rows instead of dropping them.
- A seen mark is applied only after the request succeeded (`seenPending`, `st.mutation`); the "New" view filters on `seen`, and a refresh that raced a mutation is repeated.
- `paint()` reuses unchanged markup for bar, banners, sidebar and list and keeps both scroll positions; a lost focus moves to the search field or the list container instead of `document.body`. Dialogs keep their key trap on the document, so Escape and Tab survive a read-only switch.
- Read-only locks the email fields as well; channel actions show `aria-busy`, disable their menu while running and report `tubewatch.updated`. Import failure reasons map `invalid_channel_id`, `channel_limit` and `store_failed` to `tubewatch.import_error_*` with an `import_error_unknown` fallback in all 16 locales.
- Verify `go test ./ui -run TubeWatch` with `AURAGO_RUN_BROWSER_SMOKE=1` (`TestDesktopTubeWatchContextMenuKeyboardBrowser`, `TestTubeWatchSourceRules`, `TestTubeWatchTranslations`).

## Personal Radio

- `personal-radio-player.js`, `personal-radio-runtime.js`,
  `personal-radio-settings.js` and `personal-radio.js` load in that order.
  Register `personalRadio` in the module loader's `APP_I18N_SECTIONS`; the
  desktop shell does not initially embed this app's translation prefix.
  Window disposal cancels only window work. The singleton desktop runtime owns
  playback, listener heartbeat and the mini control until explicit stop or
  pagehide; reopening must not create a second player.
- Show startup immediately in the central player with an explicit current task,
  actual ready tracks/minutes against both requirements, and the automatic-start
  explanation. Keep this visible throughout preparation, including after the
  opening. Do not use the small reserve/job label as the only startup feedback.
  Expose registry search, preparation and failure states. A zero minute reserve
  means automatic start with the required prepared track count; show available
  minutes without an invented 30-minute target or division by zero. Explain that
  matching existing music plays while new fitting music is produced in background.
- Use one Web Audio clock, bounded PCM windows and two prepared segments for
  initial music playback. A typed opening may play alone before `music_ready`,
  without priming/bypassing music preparation. A window that starts late plays
  from the elapsed offset; a fully elapsed window is dropped. A failed fetch
  still fails that segment. Fence asynchronous work by generation and server epoch.
  Never claim airtime from a server timer. Expired speech must not resume.
  A heartbeat rejected as `radio_device_busy` stops the local player, releases
  the desktop media session and dispatches `personal-radio-stopped`.
- Blend music into and out of speech on that clock. Keep speech clear above the
  ducked music; every third eligible moderation may retain a quiet outgoing music
  bed for up to 4.5 seconds. During overlaps, the newer segment owns the title
  and playback position.
- Keep Standard/Fruity tokens, reduced motion and all 16 locale dictionaries.
  The original Radio app, Noisemaker and Webamp retain their own lifecycles.
- The player window is a card deck: a state pill with the record, the current
  title with its playback position, the music reserve and three real tabs
  (`role="tablist"`, roving `tabindex`, arrow-key navigation, one
  `tabpanel`). The tab content scrolls independently of the transport and
  startup panel. The transport offers start, pause, skip and stop. Space/K,
  N and S are the playback shortcuts and must stay inactive while editing or
  inside a field.
  The library keeps the import genre across re-renders, filters by name and
  restores the focus of the action that changed a track. The four-step editor
  fills the app for both new and existing stations while playback continues.
  Fields scroll independently of the action footer. Existing stations keep
  the voice preview and station deletion in a separate danger area.
  `personalRadio.sections` labels the tab list and
  `personalRadio.playback_position` labels the scrub bar; both exist in all
  16 locale dictionaries.
- Verify `TestPersonalRadioBrowser` for creating and saving a station in a
  resized window while audio plays. Also run `TestPersonalRadioAudioContinuityBrowser`,
  `TestPersonalRadioVoiceMixBrowser` and `TestPersonalRadioTranslations`.
  Backend ownership is documented in `internal/personalradio/AGENTS.md`.

## RTL-SDR

- `rtl-sdr-runtime.js`, `rtl-sdr-panel.js`, `rtl-sdr-scope.js` and `rtl-sdr.js`
  load in that order. `rtl-sdr.js` resolves local `t('key')` calls under
  `rtlSdr.`; the built-in app name uses `desktop.app_rtl_sdr`. Keep both in all
  16 desktop locales. The panel and scope modules receive translated text and
  never call `t()` themselves; the static i18n checker resolves the app-local
  prefix for `t` in `rtl-sdr.js` and `tr` in `rtl-sdr-runtime.js`.
- The receive view is a graphite receiver front panel: station memory, display
  (status indicators, seven-segment frequency, station text, signal meter, band
  scope with waterfall), tuning column and key strip. It fits the default
  1000x760 window without scrolling; narrower windows stack the sections and
  scroll. Recordings, schedules and receiver setup are views of the same chassis.
- Keep the photographic graphite finish in `desktop-app-rtl-sdr.css`. The
  local WebP parts and USB receiver illustration under `ui/img/rtl-sdr/` use
  original ImageGen artwork. Keep the dial's reflected light fixed while its grip and
  index follow `--sdr-angle`. The grille uses spare station space only.
  Glass and hardware layers must not intercept input or paint signal data.
  On phones, keep the full frequency field, step selector and all mode keys
  reachable without horizontal scrolling.
- `s.tuning` is the single source of the pending tuning. Every control commits
  into it and `controls()` repaints all widgets. Mode keys and AGC/stereo are
  native radio/checkbox inputs, the four small knobs wrap native range inputs,
  and the gain knob steps through the tuner's reported gain list by index.
  A manual frequency or mode change drops the station label.
- Frequency digits are created once and repainted, so focus survives tuning.
  They accept wheel, arrow keys and typed digits. While the panel itself
  scrolls, the wheel only turns the control that has focus. The waterfall keeps
  its history across view changes and shifts old rows with the tuned frequency.
- The singleton runtime owns the desktop mini control. Windows report their
  visibility through `RTLSDRRuntime.present(id, visible)`; the mini control
  shows only while listening without a visible receiver window.
- Renew the lease independently of state polling delays. Retry one transient
  failure on the next poll. Ignore stale responses after retuning or stopping,
  release abandoned leases and send a keepalive Stop on page exit.
- Verify with `TestRTLSDRRuntimeHeartbeat`, `TestRTLSDRTranslations`,
  `TestFrontend_StaticI18nKeysExistInEnglishBundle` and the opt-in
  `TestRTLSDRDesktopBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`). Its
  `AURAGO_RTLSDR_SCREENSHOT` path also receives `-fruity` and `-compact` views.

## Bluetooth

- `bluetooth-views.js` precedes `bluetooth.js`; strings live under `bluetooth.*`
  plus `desktop.app_bluetooth` in all 16 desktop locales and load through
  `APP_I18N_SECTIONS`. Views use literal translation keys so the static i18n
  checker sees every call.
- Hardware-bound built-in apps declare `Requires` in their manifest; the
  server's `CapabilityProvider` decides visibility at read time and a
  capability change broadcasts `desktop_changed` with
  `operation: "app_availability"`. An open window is never closed by a
  capability change; it shows its unavailable state and resumes.
- The app never trusts event payloads: every `aurago:bluetooth-change` with a
  different revision re-fetches `GET /api/bluetooth/status`. Fetches never
  overlap. Server-owned state (scan, visibility, running operations) survives
  closing the window.
- Device and visibility menus focus their first command, preserve the current
  item across status refreshes and support arrows, Home, End and Escape.
  Escape returns to the matching trigger without posting a device action.
- Device actions post `wait: false`; progress and errors come back as
  `operation`/`error` codes on the device and are shown from
  `bluetooth.error_<CODE>` keys, never from English server text.
- Pairing questions render in an in-window dialog with a 20 s countdown;
  passkey/PIN fields validate locally. With the app closed, the shell shows a
  "Pairing request" notification.
- Verify `TestBluetoothTranslations`,
  `TestFrontend_StaticI18nKeysExistInEnglishBundle` and the opt-in
  `TestDesktopBluetoothBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`, screenshots via
  `AURAGO_BLUETOOTH_SCREENSHOT`). Backend: `internal/bluetooth/AGENTS.md`.

## Detective
- `detective-views.js` precedes `detective.js`; both use the native Desktop theme
  tokens and `desktop-app-detective.css`. Register the built-in `detective` app
  with the existing search icon. All sixteen locales use `desktop.detective_*`.
- The case view spends two bands above the report and no more: the topic, status,
  reason and case actions share the header band, the tabs and the export controls
  share the toolbar band, and the report pane owns the only scroll of the column.
  Glyphs are decorative (`aria-hidden`) and every control keeps its text label; a
  live poll rewrites a label span, never the button that carries the glyph. The
  sidebar lists the cases with a status dot and never grows a second column.
- The header band shows the spent budget as two meters — elapsed time and tool
  calls against the accepted profile — beside the status chip, the phase badge and
  the token counts. `v.progressMeters` renders them and stamps a `data-sig` of the
  four numbers; the poll replaces the meters only when that signature changes.
  The phase badge carries `data-phase` and hides itself while the phase is the
  research phase, because the status chip already says it.
- A clarification question gets its own panel inside the header band, above the
  action row: a heading, the `.dt-answer` field and a `data-do="answer"` button
  that posts the same `continue` action with the reply. An empty answer keeps the
  run waiting, marks the field with `aria-invalid` and focuses it instead of
  failing. The generic Continue action in the action row stays available.
- Without a report the report tab shows the live research state
  (`v.livePanel`): the newest activity entries and the number of recorded
  sources. It replaces the empty page, not the tabs.
- One primary action per state — Start, Continue or Finish — carries
  `.dt-btn-primary`; Deepen and Change model stay neutral, Delete is a
  `.dt-btn-danger` and is separated from the rest. The effort control keeps its
  label next to the select.
- The research form keeps **Start research** reachable: the action row is sticky
  at the bottom of the form. The automatic update settings appear only after its
  switch is on, and the form reveals the tools of the server as chips. Without a
  case the sidebar is empty and the form takes the whole width.
- The sidebar rows are reconciled in place. A poll must not replace the list
  markup, because that would drop a click that is on its way to the mouse. A
  running case carries its budget as a thin bar.
- `DetectiveApp` owns a per-window instance with cancellable polling. Disposal
  aborts that window's UI controller only; it does not stop the run. Research
  remains owned by the server. While a case is open, one refresh chain reads
  `GET …/state?after=` (live view plus new events in one round trip) and the case
  list, every 3 seconds while the case is queued, running or waiting, every 10
  seconds otherwise (`v.pollDelay`). A hidden document does no work at all; the
  `visibilitychange` listener polls once as soon as the window is visible again.
  With the research form open only the first list load happens, never a poll.
  Source text and the report render again only when that data changes. A missing
  report and `latest_revision` 0 are the same revision, so an empty report stays in
  place.
  An open source disclosure, a report text selection, scroll position, and a
  focused answer keep their text through a status-only poll. The reason
  paragraph tracks the live reason. `waiting_for_user` shows `.dt-answer` on
  the next poll and removes it when the run leaves that status; a focused
  answer keeps its text and focus while that status remains. Render evidence
  and structured report blocks as escaped text. Only HTTP(S) source links are
  clickable; private integration receipts never masquerade as website links.
  Source disclosures expose `data-id`. Activity items expose `data-event`, and a
  poll does not append an event id that is already in the list. A full load
  stores `latestSourceID` only after the loaded sources match that id, and an
  absent source list becomes an empty list so the next poll does not refetch it.
- Stop stays enabled for an active case when Detective or Virtual Desktop is
  read-only, and when the integration is enabled without a ready runner
  (`v.canStop(caps)` needs only `enabled`; Stop is a server state write). Finish,
  Start, Continue, Deepen, Delete and New stay disabled. A draft offers Start and
  the effort control, not Deepen. Continue does not post `effort`. Start and
  Deepen do. Disabled actions name their reason from `caps.block_reason`
  (`disabled`, `read_only`, `initializing`) through `desktop.detective_block_*`.
- An idle case offers **Change model** in its action row. The dialog reads the
  current case and eligible providers when opened, drops the previous model
  override when selecting a different provider, and shows that provider's
  default. Saving applies to future runs and preserves the current report view.
  Verify the provider switch and continuation in `TestDesktopDetectiveBrowser`.
- The revision selection is view state: `knownReports`/`chosenReport` in
  `detective-views.js` merge current reports, history and the pinned report, and a
  revision that is not in that set falls back to the newest one. A provisional revision (the
  partial a failed continue, deepen or update keeps) never becomes the default:
  `chosenReport` prefers the newest non-provisional revision, the selector marks it,
  and the report tab shows `desktop.detective_provisional_notice` with a button to the
  last full revision. `resetArchive()`
  clears `state.revision` (case switch, "New", and after creating a case, which also
  opens the report tab), so a stale selection can never leave the export bar without
  a report. Test it without a DOM in `scripts/test-ui-regressions.mjs`.
- Idempotency keys use `crypto.randomUUID` in a secure context and fall back to
  `crypto.getRandomValues` on a plain-HTTP LAN install (`Math.random` only without
  any crypto object), so Start/Continue never throw; the key stays under the
  server's 128-character limit.
- The case payload carries source metadata only. A source disclosure starts with a
  `<blockquote aria-busy="true">…</blockquote>` and the `toggle` listener fetches
  `GET …/source?id=` once, caches the text per case (`excerpts`, cleared by
  `resetArchive`), and fills that blockquote in place — no redraw, so the open
  disclosure and the scroll position survive. Archive pages already carry their
  excerpts and render inline.
- Export links name the revision on screen. A live poll rebuilds the export bar
  when the visible revision changes or when the revision set grows or shrinks,
  even if the chosen number stays the same. A poll that leaves both unchanged
  does not rebuild the bar. Autor
  opens a new, create-only DOCX copy. No private model continuation is returned
  to the UI.
- API refusals carry `code` in `err.body.code`; `v.errorText(tr, err)` shows
  `desktop.detective_error_<code>` and keeps the server text for an unknown code.
  `v.formats(caps)` orders the export links: with `caps.pdf_scripts === false`
  (the built-in PDF writer's truth) Word comes before PDF and the PDF link gets
  `aria-describedby` pointing at the `pdf_hint` note, so the limit is visible
  before the download fails.
- Answers and token counts are visible: `startLocked` writes an `answer` event, so the
  activity tab shows the question and the reply after the window was closed, and
  `v.tokenText(usage, tr)` renders `desktop.detective_tokens{,_in,_out,_cached}` in the
  status line, the case list total (`caseTokens`) and the automatic panel (usage of the
  last run). No pricing logic lives here; the budget tracker owns costs. Zero counts
  render nothing.
- Verify `TestDetectiveTranslations`, `TestDesktopDetectiveBrowser` and the
  Detective config section. Backend contracts: `internal/detective/AGENTS.md`.
- Automatic Update settings belong to each case (also available on creation):
  integer hours/days, append/rewrite and a separate update effort. Preserve unsaved
  settings, focus, selected revision, source disclosure and scroll across polls.
  Pause remains available in readonly mode; enabling/changing settings does not.
  Show due/checked/changed times and question/error/permission status. History and
  source pages load on demand; append ancestry loads incrementally. Each export
  stays bound to the selected revision, including all its ancestor additions.

## Local Wikipedia
- `local-wikipedia-views.js` precedes `local-wikipedia.js`; both use
  `desktop-app-local-wikipedia.css` and `--vd-mat-*` / `--vd-theme-*` tokens
  (no per-theme overrides). The builtin `local-wikipedia` app ("Wikipedia",
  icon `book`, category `office`) requires the `local_wikipedia` capability.
  All sixteen locales own `desktop.app_local_wikipedia` and
  `desktop.local_wikipedia_*`; views use literal keys.
- `LocalWikipediaApp` keeps one instance per window with an `AbortController`;
  disposal aborts requests, clears the 200 ms suggestion debounce, the status
  poll (1 s while the edition loads, 3 s while downloading/verifying, 15 s while
  unavailable, 5 s after a failed poll while reading, 5 min while readable),
  and the live theme `MutationObserver`/timers, and blanks the frame. Only
  `status.readable` decides whether content is shown.
- The article iframe loads `/api/desktop/local-wikipedia/content/<path>` with
  `sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"`,
  matching the server CSP (`script-src 'none'`, `object-src 'none'`, `base-uri 'none'`,
  `connect-src 'none'`): no ZIM script runs. Same-origin access reads the
  title and the `aurago-local-wikipedia-error` marker, adopts links (`ping`
  and `attributionsrc` go, external `http(s)` links get `target="_blank"
  rel="noopener noreferrer"`, `mailto:` stays, other schemes and same-origin
  links outside the content route lose their `href`), and applies the active
  theme. The known Kiwix internal landing title is replaced by the localized
  Wikipedia home title in the reader, iframe title, document title and matching heading.
  Hide only the non-interactive Kiwix parent label. Preserve article headings, links
  and the source archive. Ordinary articles retain their original title.
  The Desktop theme color scheme is applied via `<style id="aurago-lw-theme">`,
  `data-lw-scheme`, and `skin-theme-clientpref-day`/`night` (`resolveArticleTheme`
  and `ensureContrast` enforce >= 4.5:1 contrast for text, headings, and links;
  dark mode neutralizes inline light surfaces and inverts math/`.mw-invert`
  artwork). A `MutationObserver` on `html`/`body` plus `aurago:desktop-settings`
  updates the open article live without reloading. The app owns back/forward
  history (200 entries; app navigations use `location.replace`, entries are
  recorded on `load`, a redirect leaves one entry); paths with `.`/`..` segments
  are never addressed.
- Results and suggestions render escaped text only; Enter without an active
  suggestion searches; the toolbar is one tab stop (arrows, Home, End). Admin
  actions open `/config#local_wikipedia` in a new tab only when the status
  reports `can_manage`. Result titles and error text keep text contrast: no
  plain accent or coral text (too light on Fruity light).
- Verify `TestLocalWikipediaTranslations`, `TestLocalWikipediaViewHelpers`,
  `TestDesktopLocalWikipediaModuleContract`, `TestDesktopLocalWikipediaRegistration`
  and, with `AURAGO_RUN_BROWSER_SMOKE=1`, `TestDesktopLocalWikipediaBrowser` (fake
  API) and `TestDesktopLocalWikipediaShellBrowser` (real shell through
  `desktopAuditBrowserWithAPI`, 4.5:1 text contrast; screenshots in
  `reports/local-wikipedia*/`). Server contract: `internal/localwiki/AGENTS.md`.

## Retro Games
- Scripts, in load order (the `'retro-games'` entry in `module-loader.js`): `retro-games-views.js`
  (DOM builders of the hall), `retro-games-sfx.js` (hall sounds), `retro-games-attract.js` (attract
  monitor), `retro-games-player.js` (cabinet DOM and player) and `retro-games.js` (wiring and state).
  Stylesheets, in order: `desktop-app-retro-games.css` (shared base: tokens, platform and view colours,
  `.rg-btn`, `.rg-led`, focus ring; plus the hall) and `desktop-app-retro-games-cabinet.css` (everything
  inside `.rg-cabinet`, and `.rg-overlay`). The builtin `retro-games` app ("Retro Games", icon `arcade` →
  `run`, category `games`) requires the `retro_games` capability. Strings are `desktop.app_retro_games`
  and 89 `desktop.retro_games_*` keys in all sixteen locales.
- The app owns a scoped dark skin (`.rg-*`, arcade hall + cabinet player) that is identical under
  Standard and Fruity; fonts are the bundled Press Start 2P and Px437 IBM VGA ("Retro Games VGA").
  Scanlines exist only on the card tubes (`.rg-thumb::after`); there is no app-wide scanline layer.
  A list request sets `is-loading` on `.rg-app` until that response paints: with no results yet it
  shows `aria-hidden` unlit skeleton cabinets (`.rg-skeleton-grid`, `.rg-skeleton`, no `rg-card`
  class), while keeping old results it shows the thin `.rg-progressbar`
  under the head; a stale Load more is hidden. An empty All view before the index
  exists uses the index-updating/-empty message, not "no results". A failed list
  shows its message plus `Try again` (`.rg-retry`), restoring focus to the first
  card. Escape in the search clears a query. Arrow, Home and End movement in
  the grid scrolls the next card into view. The back label shrinks before the
  cabinet marquee overflows.
- No `innerHTML` in the five files: archive.org titles and makers reach the DOM
  only via `textContent`/attributes. Thumbnails load from
  `https://archive.org/services/img/<id>` with `referrerpolicy="no-referrer"`.
  Cards show the platform glyph on the thumbnail, the archive.org creator when
  present and the warning badge `.rg-thumb-broken` for games marked as not starting (every card holds it; CSS shows it only under `.rg-card.is-broken`; the platform
  badge is hidden while the missing-thumbnail glyph is shown). A game that is no
  longer on archive.org (`.is-unavailable`) gets the `.rg-card-note` paper note.
  Coarse pointers see the play affordance without hover.
- Hall DOM (`shell(t)`): `.rg-app[data-view]` carries the view colour and the root
  states `is-loading` and `is-disabled`. `header.rg-sign` holds `.rg-logo`, and
  `.rg-sign-board` holds `.rg-led.rg-readout` (`hidden` while the index size is 0,
  single-game labels use the unpadded total for the sign, results and dated index)
  and `button.rg-sfx`. `aside.rg-side` holds `nav.rg-nav` (`.rg-nav-item[data-view]`,
  `aria-current="page"` on the active one), `.rg-chips.rg-platforms` and
  `.rg-chips.rg-systems` (`.rg-chip` with `data-platform` or `data-system`,
  `aria-pressed`), and `.rg-index`. `section.rg-main` holds `.rg-head`, `.rg-banner`,
  `h2.rg-section-title`, `.rg-scroll` (`.rg-attract`, `.rg-grid`, `.rg-empty`,
  `.rg-retry`, `.rg-more`) and `.rg-floor` (`.rg-coin`, `.rg-credit`). The credit is
  static `CREDIT 00`. The sign's `.rg-sfx` is `hidden` when `sfx.available()` is
  false; its `aria-label` names the action, it has no `aria-pressed`, and it gets
  `.is-off` while muted. `renderSfxButton` writes only changed values and runs again on `pointerenter` and `focusin` of the root, because `window.DesktopSounds` has no change event, so a changed desktop sound setting shows up while the window is open.
- Cards (`card(t, game, options)`): `.rg-card[data-id][data-platform]` (role
  `listitem`) holds `button.rg-card-play` (`.rg-card-marquee > .rg-card-title`,
  `.rg-thumb`, `.rg-card-info`, `.rg-card-deck`) and the favourite `button.rg-card-fav`
  (`aria-pressed`). `.is-broken` marks a game as not starting; `.is-unavailable` adds
  the note.
- Attract monitor (`window.RetroGamesAttract.create({ t, sfx, onPlay })` returns
  `{ root, setGames(list), setPaused(on), dispose() }`): `root` is `.rg-attract[data-platform]`,
  hidden without games. The app calls `setGames` with the Hall of Fame list in the hall view
  and with `[]` only outside the hall (`reloadList`), so the monitor keeps its games while a hall list
  reloads. A list with the same identifiers keeps its position. A new list keeps the game on the tube
  when that game is still in it (no channel switch, no new random pick); otherwise it starts at a random
  game. `.rg-attract-play` (`aria-label` = play title) calls `onPlay(game)`.
  `.rg-attract-next` plays `sfx.play('blip')` and advances. The tube is a `.rg-thumb` with
  `.rg-attract-tube`, so `.rg-thumb` rules reach it too. The game changes every 8 s
  (`ROTATE_MS`) unless `setPaused` is on (the app sets it while a game runs), the pointer
  is over it or focus is inside it (read live with `:hover` and `document.activeElement`, no sticky
  flags), the page is hidden, there are fewer than two games, reduced motion is
  on or `data-animations="false"`. A change adds `.is-switching` for 180 ms. `setPaused(false)`
  re-arms the timer, `pointerleave` and `focusout` re-arm it too, and `dispose` clears both timers
  and removes the node.
- Hall sounds (`window.RetroGamesSfx.create()` returns `{ play(name), muted(), setMuted(on),
  available(), dispose() }`): the names are `coin`, `tab`, `blip`, `fav_on`, `fav_off`, `back`,
  `power` and `deny`, each a short oscillator recipe. `available()` is true only when
  `window.DesktopSounds.inspect().enabled === true`. `muted()` reads `localStorage` key
  `aurago.retroGames.sfxMuted` (`'1'` = muted; a memory fallback when storage is blocked). The
  `AudioContext` is made on the first `play`, with one master gain connected once (`play` only sets its
  level), and only where `navigator.userActivation.hasBeenActive` is not `false` (sticky activation, not
  `isActive`); `dispose` closes it. `play` is silent while the page is hidden, muted or when
  the desktop sounds are off. The app plays `coin` on a game start, `deny` with every notice,
  and the player plays `power` on each start. Nothing plays on hover.
- Cabinet DOM (`window.RetroGamesPlayer.mount(stage, game, options)` returns
  `{ setFavorite, setBroken, destroy }`; options `t`, `sfx`, `favorite`, `broken`, `onBack`,
  `onFavorite`, `onBroken`, `onMarkBroken`, `onExternal`, `stallMs` for tests): `.rg-cabinet[data-platform]`
  holds `header.rg-marquee` (`button.rg-btn.rg-back`, `.rg-marquee-title` with `.rg-marquee-name` and
  `.rg-marquee-meta`, and `.rg-led.rg-marquee-credit` reading `CREDIT 01`), `.rg-bezel` (the named size
  container, with `.rg-bezel-art.is-left|is-right` carrying `data-glyph`, and `.rg-screen` holding
  `iframe.rg-frame` and `.rg-overlay`), and `footer.rg-panel` (`.rg-stick`, `.rg-keys`, `.rg-plate`).
  `.rg-keys` holds six `span.rg-key.is-<name>` items, each with a `button.rg-btn` (`rg-player-fav`,
  `rg-player-broken`, `rg-mute`, `rg-restart`, `rg-full`, `rg-external`) and an `aria-hidden`
  `span.rg-key-cap` caption. Tab order: Back, the frame, the hint buttons while the strip shows
  them, then the keys. `start()` sets `is-booting` on `.rg-screen` every time and `animationend`
  removes it.
- Named containers: `rg-app` (`inline-size`, on `.rg-app`; the narrow layout is below 720 px) and
  `rg-bezel` (`size`, on `.rg-bezel`; the side art shows at `min-aspect-ratio: 15/8` with
  `min-height: 380px`).
- Narrow cabinet keys: below 720 px of `rg-app` the six keys are 58 px cells (`flex: 0 1 58px`, 2 px gap).
  The plain `(pointer: coarse)` rule sets 78 px later in the sheet, so a nested
  `@container rg-app (max-width: 720px) { @media (pointer: coarse) { … } }` block repeats 58 px. Touch
  buttons stay 44 px.
- Control sprites: the round keys (`.rg-key .rg-btn`, `.rg-sfx`, `.rg-chip-lamp`, `.rg-card-dot`, `.rg-card-fav`,
  `.rg-attract-next`) and the two joysticks (`.rg-stick`, `.rg-card-stick`) are pictures, not CSS gradients.
  Sheets: `ui/img/retro-games/keys.webp` (1408x384, 11 columns x 3 rows of 128 px cells) and
  `ui/img/retro-games/stick.webp` (800x160, 5 cells of 160 px). Tokens on `.rg-app` (`desktop-app-retro-games.css`):
  `--rg-keys-img`, `--rg-stick-img`, `--rg-spr: 8` (yellow). Platform rules set `--rg-spr` next to `--rg-hue`;
  the six cabinet keys set `--rg-spr` 0..5 (`desktop-app-retro-games-cabinet.css`, `.is-fav` 0 to `.is-external` 5).
- keys.webp column (`--rg-spr`): 0 pink, 1 amber, 2 cyan, 3 white, 4 green, 5 violet, 6 red, 7 orange, 8 yellow,
  9 periwinkle, 10 ice. Row (`--rg-row`): 0 released and lit, 1 pressed and lit, 2 released with the lamp off
  (off or not selected). New colours are appended as columns. The `1100% 300%` size and the `* 10%` step assume
  11 x 3, so change them together with the sheet.
- The sprite is the host's `::before` (`inset: -5%`, `z-index: -1`, host `isolation: isolate`); the glyph stays HTML
  text above it. Rows: `.rg-key .rg-btn` 0, toggles off (`rg-player-fav`, `rg-player-broken`, `rg-mute.is-muted`) 2,
  `.rg-full[aria-pressed="true"]` 1; `.rg-sfx` 0, `.is-off` 2; `.rg-chip-lamp` 2, pressed chip 0; `.rg-card-fav` 2,
  `aria-pressed="true"` 0; `.rg-card-dot` 0; `.rg-attract-next` always 2. Any `:active` sets row 1. A press only
  drops the glyph 2 px (`padding-top: 2px`); the control does not move.
- Joystick frames (`stick.webp`, `background-position-x: n * 25%`): 0 tilt left 25 deg, 1 left 12, 2 upright, 3 right 12,
  4 right 25. The dust washer is at the same place in every frame. `rg-stick-wiggle` (cabinet, 0.9 s, once while
  `.rg-screen.is-booting` is set and on hover) and `rg-stick-nudge` (card deck, 0.45 s, once on card hover or focus)
  step through the frames. Both are off for `prefers-reduced-motion` and `.desktop-body[data-animations="false"]`.
  The cabinet joystick is hidden below 720 px.
- Art: the masters `assets/retro-games-art/key-master.png` and `stick-strip.png` (transparent, Codex CLI image tool;
  prompts in `*.prompt.txt`). `python scripts/build_retro_games_sprites.py` (Pillow) rebuilds both sheets;
  `--preview <dir>` writes preview PNGs. All 11 colours come from the one red key master by hue rotation, so they share the same shape.
- Test: `ui/desktop_retro_games_sprites_test.go` (`TestDesktopRetroGamesControlSprites`: sheet sizes, tokens, index
  map, no `--rg-cap`, no old joystick-ball colour). `TestDesktopRetroGamesPlayerBrowser` checks that the key's `::before`
  shows the keys sheet and that the file is served (200).
- Traps for changes in this area:
  - The attract monitor never carries `rg-card*` classes. It sits before the grid, and the
    tests and the app take the first match of `.rg-card-play` and `.rg-card-fav`.
  - The cabinet sheet holds exactly one rule with the selector `.rg-overlay`, and the strip never
    takes pointer events (a static test parses this).
  - The mute button of the game keeps its exact text content (`🔊` or `🔇`) and has no
    `aria-pressed`. Key captions live outside the buttons (`span.rg-key-cap`, `aria-hidden`), so
    a caption never changes a button's name.
  - Every surface that carries measured text needs an opaque `background-color`. The browser test
    measures contrast against it; a gradient alone does not count.
  - Neither sheet may use `--vd-mat-*` tokens. Both are on the exemption list of
    `ui/desktop_app_materials_test.go`.
  - Animations stop under `prefers-reduced-motion: reduce` and `.desktop-body[data-animations="false"]`.
    The power-on layer (`.rg-screen::after`) has `opacity: 0` at rest and runs only while `is-booting`
    is set. Under those settings its animation is `none`, so `animationend` never fires and the class
    stays until the next start. The layer stays invisible either way.
  - Unnamed `@container` queries inside the bezel would measure the bezel, so always name the
    container (`rg-app`, `rg-bezel`).
  - A pixel-font label with TRANSLATED text uses `var(--rg-pixel-text)` at `calc(Npx * var(--rg-pixel-scale))`.
    Press Start 2P has Latin-1 only, so under `:lang()` cs, pl, el, hi, ja and zh (rule in the `.rg-app`
    token block) the text falls back to the VGA stack at 1.5x. Fixed Latin text (logo, `CREDIT 00` /
    `CREDIT 01`, glyph plates, the cabinet marquee title) stays on `var(--rg-pixel)`.
  - Both `GLYPHS` maps (views and player) are built on `Object.create(null)`, so a lookup by an unknown
    key never reaches `Object.prototype`.
- The emulator frame is AuraGo's own player page, never archive.org's `/embed/` page (that one starts
  every emulator muted, is cut off in a small frame and fires `load` long before the emulator runs). Its
  URL is `PLAYER_BASE + encodeURIComponent(id)` plus `&muted=0|1&sound=<label>` (`playerURL(id, muted,
  soundLabel)`; the label is `desktop.retro_games_click_for_sound`, rendered by the page as text), with
  exactly `sandbox="allow-scripts allow-pointer-lock"` and `allow="fullscreen; gamepad; autoplay"` (no
  clipboard, popups, forms or top navigation). The page (`internal/server/retro_games_player.go`) runs
  archive.org's Emularity loader. Without `allow-same-origin` (the page's CSP carries the same sandbox) the
  frame has an opaque origin: archive.org's code cannot read AuraGo cookies, storage, DOM or APIs and can
  only talk to archive.org hosts. Never add `allow-same-origin`, `allow-top-navigation` or `allow-popups`,
  and never point the frame at anything but the player route or `about:blank`. Back and window close
  (`dispose`) point the frame at `about:blank` and remove it. The player mount is the only place that
  frames it; the "open on archive.org" button still opens `https://archive.org/details/<id>` in a new tab.
- Message protocol (`{ rg: 1, ... }` both ways, `postMessage` with target `'*'` because the origin is
  opaque). Page -> app: `{ type: 'state', state: 'loading' | 'running' | 'failed' }` and
  `{ type: 'audio', blocked: boolean }` (the page shows its own click-for-sound pill; the app ignores it).
  App -> page: `{ type: 'mute', muted: boolean }` (the page also accepts `{ type: 'focus' }`; the app does
  not send it). `mount` registers exactly one `message` listener and `destroy` removes it. It accepts
  only `event.source === frame.contentWindow` with `data.rg === 1`, and then only `PLAYER_STATES`
  (`loading`/`running`/`failed`) and a boolean `blocked`: archive.org's code runs in the same realm as the
  page and can post any `{ rg: 1 }` message, so the content is untrusted, nothing from it is rendered or
  logged, and a flood or out-of-order states must change nothing. `phase` enforces that: `idle` -> `loading`
  (counted once) -> `running`; `failed` ends it from `idle` or `loading` (a script that cannot load fails
  the page before it reports `loading`) and is final until the next start; after `running` it is ignored,
  because a game that ran never shows "could not be started".
- Every start (mount and each restart) builds a FRESH iframe (`makeFrame()`, `start()`) and replaces the
  old element. Re-navigating the same iframe (`about:blank`, then the player URL) does not stop the old
  document: it stays alive and keeps posting until the new response commits, and its messages pass
  `event.source === frame.contentWindow` because the window object is the same (measured: dozens of stale
  messages up to ~300 ms after the restart, a stale `failed` then stuck over the running game). A removed
  iframe's window no longer matches `frame.contentWindow`, so what it still had queued is dropped. Never
  restart by changing the `src` of the existing frame; `destroy()` still unloads (`about:blank`, remove).
- States drive one bottom strip (`.rg-overlay`, `pointer-events: none`, only the hint buttons opt back
  in, so the game stays clickable): the loading bar (`desktop.retro_games_player_loading`) from mount
  until `running`; `failed` or no `running` within `STALL_MS` = 60 s show the hint with restart, open on
  archive.org and mark as not starting plus `desktop.retro_games_player_failed` or
  `desktop.retro_games_player_stalled` (a late `running` retires the stall hint). The strip is
  `aria-busy` while loading and carries `data-state="failed"|"stalled"` for its colour. The frame's
  `load` event and window focus/blur say nothing about the emulator and are not used.
  `mount(..., { stallMs })` shortens the delay for tests only; they wrap `RetroGamesPlayer.mount`.
- The fullscreen button reflects the active fullscreen state through `aria-pressed` (updated on
  `fullscreenchange` and removed with the mount), not a mute-style persistent class.
- Sound: the mute button (🔊/🔇) is the third of the six keys on the control panel, captioned
  `desktop.retro_games_cap_sound`. Its label (`aria-label` and `title`) names
  what a click does: `desktop.retro_games_sound_off` while sound plays, `desktop.retro_games_sound_on`
  while muted. It has NO `aria-pressed` (a pressed button labelled "Sound on" reads as the opposite); the
  icon and the `.is-muted` class show the state. The choice is kept in
  `localStorage` key `aurago.retroGames.muted` (read and write in try/catch; blocked storage means sound
  on), goes into the player URL (`muted=1`, also after a restart) and is posted to the running page on
  click. A click before the page listens is repeated once the page reports `loading` (`urlMuted`).
- The keyboard belongs to the game: `mount` focuses the frame (never Back), and restart, fullscreen,
  favorite, broken, mute and the hint's restart/mark-broken buttons return the focus to it through
  `focusFrame()` (the external link opens a tab and leaves it); the page moves it on to its canvas. Our
  buttons stay in the tab order.
- Launch argument `game` (validated `^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$`) opens the
  player directly: `openApp('retro-games', { game })`, the existing-window hook
  `RetroGamesApp.open`, and the `open_app` desktop event (agent tool `retro_games`).
- Refused library changes get their own notice through `ERROR_NOTICES` in `handleError`:
  409 `library_full` -> `desktop.retro_games_library_full`, 403 `desktop_readonly` ->
  `desktop.retro_games_readonly` (favorites, broken markers and the sync button). A failed
  toggle reverts, shows the notice and reloads the library and the current list. Recording a
  play never shows `desktop_readonly` (the game still runs).
- `showDisabled` keeps one slow passive poll (`status?passive=1`, every 30 s, on the shared
  `st.pollTimer`, so there is only ever one timer and `dispose` clears it). It also makes the
  browse side/head inert, disables the update button and dims both; `reenable` removes the
  inert/disabled state and runs the first-open path (library, status, current view). Never
  start a sync from that poll, and never touch `st.pollTimer` from `refreshStatus` while
  `st.disabled`.
- The config page's "Check index" uses `status?passive=1` too: a plain status request starts
  the first index download.
- Verify `TestDesktopRetroGamesTranslations`, `TestDesktopRetroGamesRegistration`,
  `TestDesktopRetroGamesViewsNeverRenderHTML`, `TestDesktopRetroGamesPlayerFrameIsLockedDown`,
  `TestDesktopRetroGamesPlayerTrustsOnlyItsOwnFrame`, `TestDesktopRetroGamesPlayerGivesEveryStartAFreshFrame`,
  `TestDesktopRetroGamesPlayerHasAMuteToggle`,
  `TestDesktopRetroGamesAppLifecycle`, `TestDesktopRetroGamesPlayerGivesTheGameTheKeyboard`,
  `TestDesktopRetroGamesStalledHintNeverCoversTheFrame`, `TestDesktopRetroGamesBrokenBadgeFollowsTheCardClass` and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestDesktopRetroGamesBrowser`, `TestDesktopRetroGamesPlayerBrowser`,
  `TestDesktopRetroGamesPlayerBrowserFailure`, `TestDesktopRetroGamesPlayerBrowserHostileMessages`,
  `TestDesktopRetroGamesListFailureOffersRetry`,
  `TestDesktopRetroGamesPlayerBrowserRestartIgnoresTheOldPage` (holds the player route and makes zero-delay
  timers microtasks, so the old-document race is certain instead of lucky) and
  `TestDesktopRetroGamesBrowserStalledHint`. They drive the real shell (`desktopAuditBrowserWith`) with the
  REAL player page (`server.ServeRetroGamesPlayerUngated`, headers included); only archive.org's
  `browserfs.min.js` and `loader.js` are hijacked (`page.HijackRequests()`: an empty script and a fake
  `IALoader` that draws a test pattern, can be held back, fail or post junk). A sandboxed frame is
  out-of-process by default and its requests never reach the page-level router, so these tests launch
  Chrome with site isolation off (`disable-site-isolation-trials`, `disable-features=...IsolateOrigins,
  IsolateSandboxedIframes`); reach into the frame with `el.MustFrame()`. Screenshots land in
  `reports/retro-games/`. Server contract: `internal/retrogames/AGENTS.md`.

## Network Cameras person detection
- `network-cameras-detection-views.js` (constants, pure helpers and string-only
  markup builders, no DOM; `window.NetworkCamerasDetectionViews`),
  `network-cameras-detection-zones.js` (camera tab controller and zone editor;
  `window.NetworkCamerasDetectionZones`) and `network-cameras-detection.js`
  (detection mode runtime and settings dialog) load in this order before
  `network-cameras.js`, with `desktop-app-network-cameras-detection.css`. Public
  API: `window.NetworkCamerasDetection = { mount, unmount, cameraSettingsMarkup,
  bindCameraSettings, validateCameraSettings }`; each file stays below the
  1100-line budget.
- `network-cameras.js` stores the mode `detections` (`coerceMode`), mounts into
  `[data-role="detection"]` from `draw` (`syncDetection`), unmounts with
  `{ keepState: true }` when the window is hidden or another mode is shown, and
  forgets the state in `dispose`. The manage modal shows General | Person
  detection tabs to admins (both panels rendered once, toggled with `hidden`);
  `PATCH streams/<id>` carries `detection` only when the tab changed it, after
  `commitDrawing()` (closes a zone being drawn; under 3 points it blocks the
  save with `zone_unfinished`) and `validateCameraSettings`. The server MERGES
  that object per key and rejects `null` and unknown keys, so `cameraPayload`
  sends exactly the C5 keys with the full `zones` list. `detection_enabled` is
  top-level in app/state and copied onto the stream for `cam_global_off`.
- Launch contexts `{event_id, camera_id}` (person detection toasts, kept by the
  notification center) open mode `detections` on that event: `render` reads
  them from its context, `open(windowId, context)` handles an open window and
  is called from `openApp` in `core/window-shell-runtime.js` (main bundle:
  `npm run build:ui`). `mount(…, { launch })` sets the camera filter and loads
  `events/<id>` even when the event is not on the loaded page. A 404 /
  `event_not_found` on `events/<id>` (the change feed has no tombstones)
  drops the event, closes the detail and shows `detection.event_gone`.
- The camera tab shows `detection.cam_restart_hint` under the detection switch
  (`aria-describedby`): while go2rtc runs, toggling recreates its container (a
  stopped go2rtc stays stopped).
- API base `/api/desktop/integrations/go2rtc/detection/`. The first mount of a
  window runs `state?since=0` (a snapshot: status + arm log; its events are
  ignored, they come paged from `events?…` with `before`), then
  `state?since=<cursor>` every 5 s only while mounted; a remount with kept state
  resumes the cycle. A settings save or "Activate" clears `lastPollAt`, so the
  remount from `reloadAppState` polls at once. The settings dialog and
  "Activate" need `detection_settings` from `GET app/state` and send the FULL
  object (`PUT settings` replaces); they never save guessed values.
- Ids are int64 around 1.8e12: read them only through `idOf()` (safe-integer
  check, no float parsing). Times are ms UTC; `next_change` shows in the browser
  zone, while the strip (when the zones differ) and the schedule editor show the
  server zone from `ArmState.time_zone`/`utc_offset` (`serverZone()`; a UTC
  server reads "UTC").
- Zone editor: points snap within 0.015 of a frame edge (the server maps with
  0.01); polygons keep the default nonzero fill rule (`evenodd` is forbidden);
  a zone under 0.01 % of the frame or with collinear points warns
  `zone_flat`; names are trimmed only when edited and carry `aria-invalid`
  over 48 runes; test results show localized texts, never server messages.
- Escaping: server strings only via `ctx.esc` or `textContent`; `innerHTML` only
  for region/skeleton strings, the zone SVG and the zone list (regression-
  tested); SVG from numbers; the test image only as `data:image/jpeg;base64,…`.
  No `alert/confirm/prompt`; deletion uses `ctx.confirmDialog`.
- Accessibility: `aria-pressed` arm and day buttons, ↑/↓/Home/End between
  timeline rows, ←/→ on the focused detail, Enter/Esc/Backspace in the zone
  stage, list-based zone rename/select/delete, one `aria-live` region, focus
  kept across re-renders via `data-focus-key`.
- Strings: `desktop.network_cameras.tab_general` and
  `desktop.network_cameras.detection.*` (including the server's alert
  keys, whose single-brace Go placeholders such as `{camera}` never go through
  the JS `{{…}}` interpolation) in all sixteen locales.
- Verify: `node scripts/test-ui-regressions.mjs` (four "Network Cameras person
  detection" contracts), `go test ./ui/ -run TestDesktopNetworkCamerasDetection`
  and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestDesktopNetworkCamerasDetectionBrowser`,
  `TestDesktopNetworkCamerasZoneEditorBrowser`,
  `TestDesktopNetworkCamerasDetectionActivateBrowser`,
  `TestDesktopNetworkCamerasDetectionLaunchBrowser` (fake API with the real C4/C6
  shapes, browser in Europe/Berlin against a UTC server; screenshots in
  `reports/network-cameras-detection/`).

## Looper
- `looper-monitor.js` precedes `looper.js`. The monitor owns the run view
  (`createRunView`), the log-delta merge (`mergeStatus`) and the history views;
  `looper.js` owns the form, presets, drafts and the action bar.
- `/api/desktop/looper/status` sends the whole state first and afterwards only
  log entries appended since (`logs_from` = absolute index of the first sent
  entry, `log_total`, `run_id`). A message without `logs_from` is a full
  replacement. The client merges by absolute index and never rebuilds the
  timeline: new entries are appended in place, finished rounds fold away, and
  following the newest entry stops as soon as the user scrolls up.
- While a run is active the editor is replaced by the summary card
  (`is-focus`); `Edit loop` brings the fields back and is disabled while a run
  is executing. Preset switches are blocked during a run. Unsaved edits show the
  `vd-looper-dirty` dot, are confirmed before being discarded and are kept as a
  draft in `localStorage` (`aurago.looper.draft.v1`, always wrapped in try/catch).
- A pending pause (`pause_requested`) disables the pause button and says so;
  Stop on a paused run discards it (the server files it as `stopped`). A review
  without a usable score is a `failed` evaluate entry, never score 0.
  A run that reaches its time budget parks itself with `pause_reason:
  "timeout"`; the note names the round it resumes with.
- Chart, gauge and hero use theme tokens; keep the grid rows explicit so the
  action bar cannot absorb the free row. Every new string needs all 16 locales.
- The unused run view shows the decorative transparent `img/looper-empty.png`
  illustration with the existing empty-state copy. It shares the monitor's idle
  predicate and disappears for running, paused and finished runs; keep it responsive.
- Costs come from the budget tracker's model rates (`EstimateCost`); `cost_approximate`
  marks a fallback price. Starting or resuming under an exhausted budget answers
  402 with `code: "budget_exceeded"`, and a running loop pauses itself with
  `pause_reason: "budget"`. API errors carry `code` in `err.body.code` (the shared
  `api()` helper sets no `status`), never match on the English message. A start
  while a run waits for a resume answers 409 `paused_run_exists`; a missing
  preset answers 404 `preset_not_found` and a builtin one 409 `preset_builtin`.
  The client translates each of these codes in all 16 locales.
- The active run is checkpointed to `desktop_looper_active` after every round and
  restored paused (`pause_reason: "interrupted"`) on the next start; a graceful
  shutdown keeps the checkpoint instead of filing the run as stopped. A window
  that finds an active run with an empty editor adopts `GET /api/desktop/looper/active`;
  Resume with an empty editor sends `{}` and the server uses the stored settings.
  `LooperRunner.checkpoint` only writes while the run is running or paused and shares
  `checkpointMu` with the removal in `persistFinishedRun`, so a discarded run cannot be
  brought back by a late write. `init()` waits for the first status (max 1.5 s) before
  `restoreDraft()`, otherwise a stale draft would shadow the settings of a restored run.
  A parked run keeps its checkpoint, so the server refuses another start until the run
  is resumed or stopped.
- History records keep their run settings (`config` on `GET .../runs/{id}`), which
  drive "Load into editor" and "Run again"; older records have none.
- The desktop opens a window only when a `virtual_desktop_event` arrives over SSE.
  Looper tool calls run with `looperDesktopBroker`, which forwards just those events
  and drops all other tool feedback; `open_app`/`open_widget` pass only in the finish
  step, because an early Writer window would merely be refocused there, still showing
  an old draft (`TestLooperFinishOpensTheResultInTheDesktop`). The work step gets the
  tool set without the open operations and the broker refuses an open with an error,
  so the model never gets the success of a window the run drops.
- Verify `TestDesktopLooperUIContract`, `TestDesktopLooperCostI18n`,
  `TestDesktopLooperDurationI18n`, `TestDesktopLooperActionButtonsShareConsistentStyle`
  and the opt-in `TestDesktopLooperBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`).
  Backend: `internal/desktop/looper.go`, `internal/server/looper_service.go`.

## EasyDrag
- `easydrag-groups.js` owns flat visual groups, their inspector and device-local collapsed/locked
  view state. Executable selection contains node IDs only. Group commands reuse model recorder,
  undo and saver; membership transfers and node deletion remove empty groups in the same command.
  Copy complete groups with remapped IDs; partial copies contain ordinary nodes. Layout locks
  constrain drag, alignment and position controls, not configuration or execution.
  Collapse retains real geometry/edges and draws boundary endpoints; Fit, minimap and outline use
  the visible presentation. Navigation expands before opening a hidden member. Run ticks patch
  affected counters through the append-only run change journal; never rebuild frames or outline.
  Invalid stored group data remains untouched behind a bounded review and explicit clear action.
  Readonly/history views can inspect, expand and lock locally, but cannot edit group metadata.
- Omitted/null groups preserve existing server metadata on ordinary draft PUT. Legacy load does
  not inject groups. Intentional removal (including acknowledged-save undo), reviewed AI document
  replacement, emergency-copy restore and conflict Keep local send explicit `[]` when group-free.
  Version restore replaces the complete document for both flow and block kinds; an old group-free
  version clears groups. Grouped export files use schema 2, group-free exports schema 1; stored
  drafts stay schema 1. Verify `test-easydrag-groups.mjs`, `test-easydrag-groups-save.mjs` and
  `TestDesktopEasyDragGroupsBrowser`, including mixed selection, local locks, collapse and readonly.
- `easydrag-batches.js` extends the existing pinned block form for `component.each`: one whole
  item goes to an explicitly selected typed input; shared bindings resolve once. Items in literal
  arrays remain data during field previews, key renames and clipboard rewrites. Only a top-level
  list expression and shared bindings use template semantics. Reuse ordinary caret/IME mappings.
  New Add/Insert operations explicitly initialize [], 100 items, concurrency 1 and stop; loading
  damaged documents never supplies missing required values. A longer list fails before any item;
  never truncate input. Pure batches run serially with retry zero and no nested batching or durable work.
  Direct JSON editing preflights 2 MiB UTF-8, 200,000 values and 64 levels; the whole document still
  obeys its existing bound. Keep invalid raw edits visible and decline actions until repaired.
  Stable `BATCH_WORK_LIMIT` issues target `max_items` with localized reduction guidance. Stop
  diagnostics parse only the exact backend index/code grammar under `FLOW_BATCH_ITEM_FAILED`,
  never user/child text, and promise no partial output. Collect output uses static list/count
  fields only; retained rows are bounded, escaped and distinct from processed totals. Missing or
  truncated records/counters remain unknown. Verify `test-easydrag-batches.mjs`, existing model/
  mapping/clipboard checks and the native batch browser journey in both themes and narrow layout.
- `easydrag-metadata.js` owns server-stored flat folders and case-sensitive tags for normal
  flows, plus version notes for flows and blocks. These resources use their own CAS revisions;
  never route metadata through the graph model, autosaver, undo or test-evidence invalidation.
  Selective library PUT omits untouched fields, preserving hidden server tags during folder moves.
  Masked notes/tags require explicit clean replacement; never submit redacted display values.
  Publish notes are atomic with a new version; same-draft repair displays the existing note and
  omits `note`. A partial publish already committed both version and note. Metadata-only
  `library`/`folders`/`version_note` broadcasts never reload editor documents or invalidate tests.
  Dialog requests are identity-bound, aborted on close/navigation and fenced against detached DOM.
  Conflict reload requires confirmation before discarding pending text. Write-403 locks writes
  and probes the same resource's GET without replay/rebase; GET-401/403 clears protected views
  and cached note previews. Successful probes preserve pending edits while scrubbing stale server
  values. UTF-8/codepoint/control checks reject broken surrogate pairs before sending.
  Home derives organization options on dataset reload, retains focused pickers during ordinary
  refresh, and immediately purges newly hidden options; saved filters never restore hidden raw
  tags into the DOM. Verify `test-easydrag-metadata.mjs` and `TestDesktopEasyDragMetadataBrowser`.
- The classic scripts (`easydrag-*.js` and `easydrag.js`) share `window.EasyDrag` and load in the
  order of `DESKTOP_APP_ASSETS.easydrag` (`core/module-loader.js`), `easydrag.js` last.
  `window.EasyDragApp = { render, open, dispose }`; `open` re-routes an existing window by
  `flowId`/`flow_id` and `runId`/`run_id`, and `{section: 'home'}` (Mission Control's New flow)
  shows the start page once the editor's `leave()` allowed it.
- `easydrag-extraction.js` owns the normal-flow selection/context command and bounded read-only
  extraction review. The server alone proves safe linear `logic.set` boundaries and transforms
  references; the UI shows selected labels/keys, typed boundaries, moved/shrunk groups and added
  graph work. Flush pending fields and CAS-save before preview. Apply uses the reviewed IDs/digest
  once, creating a published block and replacing only the parent draft atomically; it never runs
  or publishes the parent. Adopt exact acknowledged records with one recorder command and
  `saver.beginExternal`/`acknowledgeExternal`, preserving document order and Undo without another
  PUT. Undo/Redo edit the parent only; the published block remains. While Apply or reconciliation
  is uncertain, hold autosave and retain the emergency copy/proof. Never resend Apply, regenerate
  IDs, infer failure from missing records, or overwrite later local edits. Explicit recovery uses
  the existing Keep/Reload choice; a dismissed/failed choice retains the hold. Closing the review
  leaves a status/recovery banner; leaving warns even if the pre-transaction model was clean.
  Masked preview field names are bounded display text and never become bindings or Apply data.
  Verify `test-easydrag-extraction.mjs` through the canonical Node entry and the native extraction
  browser journey; inspect mobile/desktop themes and uncertain-reply recovery.
- `easydrag-blocks.js` adapts `/api/desktop/flow-blocks` to the existing editor/saver,
  with a separate paginated library, immutable version inspection, dependency review and isolated
  draft simulation. `blockId` opens a block; `{section: 'blocks'}` opens its library. Block editors
  use the trusted pure catalog and never expose Mission, activation, real run/history, AI or import.
  Publish and simulation require the exact reviewed saved revision and unchanged local model.
  Simulation is synchronous, local and unpersisted; close/cancel aborts and fences pending replies.
- `easydrag-block-fields.js` owns explicit typed boundaries and pinned `component.call` bindings.
  Preserve absent, null, false and zero separately. Required-value submission checks do not prevent
  repairing an incomplete draft. Incompatible legacy values remain visible until explicitly fixed;
  unknown bindings are removed only by an explicit action. Simulation raw JSON and aggregate data
  are preflighted before parse/clone (64 KiB, 10,000 values, 32 levels); rejected edits stay visible.
  Invalid stored boundary declarations use a bounded JSON repair view instead of coercing them
  to an empty list or rendering arbitrary rows. Only explicit Apply replaces them, as one undo;
  accept omitted bool flags as false, enforce 64 fields/32 KiB, and preserve readonly inspection.
  Child inputs resolve under the actual input key's `data` object; parent outputs are direct fields
  on the call key. Dynamic schemas come only from verified immutable server contracts, cached by
  exact block ID/revision. Metadata requests patch changed call IDs, never traverse on run ticks.
  Choosing a newer version requires contract review and one undoable Apply; publication never
  upgrades callers. Call retries stay zero: retain invalid imported counts through unrelated edits,
  and offer an explicit reset. Block editors reuse the same call picker and contract tracker;
  new choices exclude their own ID while invalid stored self-references remain visible for repair.
  Nested pure calls pin exact published versions. The backend rejects Flow-ID cycles and call
  depth over eight edges; never infer dependency validity from a locally loaded contract alone.
  Generic dependency issues remain safe; use node/field navigation only when the server supplies
  it, with local cycle/depth guidance instead of parsing free error text. Simulation retains
  bounded completed child-step evidence without creating child runs. No external steps or batching in blocks.
  Dependency owners may be flows or blocks and include indirect pins; kind published/run is the
  pin type, not the document kind or proof of a direct call. Keep deletion/upgrade wording neutral.
  Block/version/dependency lists retain cursor pagination; retained run pins are not published
  parent versions. Verify `test-easydrag-blocks.mjs` and `TestDesktopEasyDragBlocksBrowser`.
- `easydrag-child-history.js` owns one read-only invocation viewer, loaded after `testing` and
  before `runs`. Inspect from a parent step's Output pane; the same viewer works in the run
  details modal when its parent document is missing. Real requests use actual persisted
  `(run_id, child_history.parent_seq)`, never a node ID or array position. Simulation uses only
  inline `child_traces` and deduplicated `child_documents` from that response, with no run URL.
  Keep trace-local invocation IDs, parent links, item zero, call attempts and frame-local
  `{ordinal,step}` records distinct. Never merge children into the parent model, canvas or SSE.
  Trace reads are lazy and capped at 256 KiB, with local pages of 50 calls/100 records and only
  the selected bounded value rendered. Cache at most two exact block/revision/hash documents;
  requests are abortable and fenced to the current viewer/run. Read denial clears values and
  document labels; navigation, close and disposal invalidate late replies. Missing/redacted/
  oversized documents preserve recorded evidence and never fall back to today's live/draft.
  Larger or already-shortened values use whole-value omission, with no retained prefix or
  file/media preview. Show pending, incomplete, truncated, unavailable and legacy states
  truthfully; no missing record proves a skipped execution. Step times retain their existing
  node-lifetime meaning across retries. Selecting a record replaces its list/pager; Back returns
  to that list. Below 760 px use the same viewer in `core.modal`, promoting an already-open
  embedded view on resize; its original Inspector still owns navigation/disposal. Keep values,
  Back and Close visible together without scrolling past lists. Verify `test-easydrag-child-history.mjs` through the
  canonical Node entry and `TestDesktopEasyDragChildHistoryBrowser` in Standard/Fruity at
  desktop and 320/390 px. C11 durable graphs still exclude calls and batches.
- `easydrag-workspace.js` owns panel resizing, the visible step outline and path framing.
  Preferences contain only view choices in `aurago.easydrag.workspace`, never flow payloads.
  Resizers have keyboard and pointer controls. Keep the selected node visible when a panel
  opens; below 760 px retain graph/inspector turn-taking. Opening a populated flow may collapse
  the palette to preserve readable fit, but must respect an explicit preference. Outline updates
  must not add a full-document traversal to every run event.
  Resize observers schedule writes in animation frames and skip unchanged dimensions; disposal
  cancels those frames. Do not suppress browser observer-loop errors.
- Mapping has an explicit target selector. Never fall back to an arbitrary first field; preserve
  the selected field/caret and pending IME edits. Wide inspectors can show source and target
  together. Result text stays plain text and bounded; tree/table/JSON remain available.
- `easydrag-transform.js` builds up to eight registered template filters from explicit source
  and target choices. Reuse the lexer/evaluator; preserve its quoting rules, including raw CR
  and NUL field names. Mapping attributes receive original references through DOM APIs after
  parsing opaque IDs, for insert, drag and transform alike. Ignore detached/stale rows.
  Local samples have explicit provenance; absent data differs from JSON `null`. Keep sample
  edits window-local, preflight raw JSON and expansion before parsing/evaluating, bound input
  and intermediate JSON to 64 KiB and displayed output to 8 KiB. Explain preview limitations;
  date preview needs an explicit offset and timezone. Apply only the expression through the
  existing caret-aware form insertion, fenced by node, model version, target, IME and readonly
  state. End parameter coalescing around this single undo command. Closing disposes timers
  and drops sample state. Verify `test-easydrag-transform.mjs` and the native browser journey.
- Native canvas double-clicks can be retargeted by pointer capture. Re-hit-test only an exact
  canvas target; preserve port/tool/background actions and readonly inspection boundaries.
- Connection previews are SVG paths: toggle the `hidden` attribute, not the HTML-only
  `.hidden` property. `TestDesktopEasyDragConnectionPreviewBrowser` checks native pointer
  tracking, completed connections and cancelled rewires.
- Form refresh compares parameter/settings/key content, including same-object mutations. Data
  and validation-only refreshes retain existing controls, focus and caret; real content changes
  still update the form. Verify the flagship regression and Decisions browser journey.
- Recipe discovery filters by name/category and uses backend `effects_known`/`local_only`
  metadata. A nonlocal recipe does not imply a missing integration. The introductory local
  recipe provides first-success guidance without accounts, external actions or model calls.
- `easydrag-testing.js` extends the test dialog with clearly separate real/simulated execution.
  Unsaved simulation samples remain window-local; consume the synchronous isolated endpoint, never the
  real test endpoint or SSE. Label results as simulated. Refuse edited test data containing exact
  redaction/omission sentinels before real execution; ordinary text containing similar words is
  valid. An unchanged remembered sample can still use the server's authoritative data.
  Simulated FileRefs stay inert text: never open links, render media or fetch PDF thumbnails.
  Simulated failures never claim that external effects or model usage occurred.
- `easydrag-scenarios.js` owns structured sample fields, private scenario selection and result
  assertions. Stored snapshots are read-only in the client: replay sends only ID/version and
  draft revision; rename sends only the new name/version. Never resubmit scrubbed display data.
  Nested JSON survives simple-field edits; invalid numeric input blocks actions instead of
  using the previous JSON. Stale snapshots require a new scenario. Late responses and disposal
  cannot apply another selection. The private scenario store is separate from flow exports.
- `easydrag-authoring.js` owns goal-only AI proposal review. New-flow proposals create nothing
  before Apply; existing-flow proposals are revision/model-version-bound and apply as one undo
  operation. Never send current drafts, run records, fixtures or Vault data to this endpoint.
  Applying does not publish, activate or execute. Unavailable AI retains manual authoring.
- Run history supports explicit refresh and older retained pages, deduplicates run IDs, and
  searches the loaded rows only. Completed results expose a timeline and failure context without
  repainting it on every live event. Semantic publish review shows bounded before/after changes
  and exact-draft test evidence; a later edit invalidates that evidence. Unknown and omitted
  values remain visible as such. Tests and simulations never silently activate a paused flow.
- `easydrag-durable.js` validates bounded observed capability and checkpoint metadata; it owns
  no execution state. Abortable run-metadata reads have a 15-second deadline; their coalescing
  and visible-window polling lifecycle live here, while snapshot adoption remains in `runs.js`.
  The descriptor `logic.durable_wait` stays known while boot-disabled;
  separate no-store runtime reads gate current selection/admission after live disable. Processing
  remains opt-in and default-off. No checkpoint values/ciphertext, new credentials or automatic
  activation enter the UI. `runs.js` retains one run identity, authoritative committed snapshots,
  existing SSE cursors and old-source fences. Only an explicitly followed active durable run
  persists its `run_id` in window context; restore opens its exact stored RunView, never paints
  over a newer draft. Waiting/blocked are nonterminal metadata, and a nonterminal end/read never
  announces completion. Only visible durable work polls at a bounded cadence, not on every step.
  Stop requires observed generation/cancel_available and the existing administrator/Origin Stop
  exception. Accepted or uncertain Stop is not a terminal result; stale generations refresh
  without mutation replay. Incompatible legacy checkpoints can outlive terminal markerless runs:
  retain their original result, show checkpoint cleanup separately, and preserve known identity
  as unknown during storage diagnosis errors. Read-authority loss clears protected run data.
  Mission history labels Waiting separately; mission tile/activity counters retain their existing
  contract. This initial pure mode promises no completion follow-ups, JSON run-count increment
  or child invocation history. Verify `test-easydrag-durable.mjs`, Config/Mission Control cases
  and the durable browser journeys; all16 locale families and chapter24 EN/DE stay aligned.
- `easydrag-compare.js` compares completed retained runs from the loaded, filtered history.
  Match exact run/flow identities, fence late replies and close its dialog with the editor.
  Compare resolved `params`, outputs and branch/status metadata with bounded work; redacted,
  truncated or omitted values never prove equality. Diagnostic downloads include only whitelisted
  technical metadata, excluding names, documents, payloads and message text. Verify
  `scripts/test-easydrag-compare.mjs` and the history journey.
- Pure modules (template, model, geometry, start-page preview, shortcut table) run in Node; the
  template filters mirror `internal/flows`. Empty-separator split counts Unicode code points
  against its part limit; trim uses Go's whitespace set and preserves U+FEFF. Keep the matching
  Go/JS boundary cases; remaining preview differences are documented beside the filter catalog.
  Template errors keep Go's English message (the parity
  checks compare it) and carry `err.code` (`TPL_*`, `tplError`) with `err.params` ({name},
  {text}); the field preview shows `easydrag.ui.tpl_error_*` (`TPL_ERRORS` in
  `easydrag-forms.js`), an error without a known code the generic error, never the message. Every model command is one undo step. Pans and zooms
  change only `ed.view`, stored per flow on the device (`aurago.easydrag.view.<id>`): the model
  has no viewport command, so they never bump `model.version`, save, or count as unpublished
  changes; a document's own `viewport` (old drafts, imports) is kept as it came and not read.
- `easydrag-canvas.js` draws the world, dot grid and minimap in one animation frame. Keep the
  minimap layers and visible bounds keyed to model identity, document version and group view.
  Panning beyond the flow changes the map scale without scanning steps or rebuilding SVG.
  Verify `TestDesktopEasyDragPanBrowser` and `node scripts/test-easydrag-render-baseline.mjs`.
- State words match Mission Control and the missions page: `state_draft` reads "Not published yet"
  (never published), `state_inactive` and `home_filter_inactive` read "Paused" (published,
  switched off; the filter lists only those). "Draft" is the editable version. The MC hint
  `desktop.mc_flow_cancel_in_easydrag` uses EasyDrag's Stop.
- The editor follows `flows_changed` for its flow (`flow_id`): `enabled`/`published` re-read the
  record (`refreshRecord`: chip, Active switch, Run now), `deleted` goes home with a notice
  (`goneElsewhere`). An event without an id and reason `deleted` or `enabled` is "maybe mine": the
  record is read again and `FLOW_NOT_FOUND` means deleted. Every delete (editor, start-page card,
  elsewhere, a broadcast on the start page) calls `core.forgetFlow(id)`, which drops the five
  per-flow keys (`core.FLOW_KEYS`: emergency copy, view, effects-ok, test-trigger, group-view).
- `flows_changed` with reason `checked` (no flow id) follows the server's start-up check: the start page reloads and
  the editor re-reads its record. `live_issues` shows `state_live_outdated` (`.ed-chip--risk`, `live_outdated_hint`
  as title and `.ed-sr-only` text) on the card and in the header, the latter only while `ed.flow.live_revision` is
  the revision the issues came with; `timers_running: false` shows the `timers_stopped_*` banner (`.ed-home-stale`
  look) on the start page and a `.ed-chip--warn` in the header.
- The key-value editor (`ED.fields.keyValue`) compares trimmed keys; while two rows share one it emits nothing and
  marks them `aria-invalid` with `aria-describedby` on its one `[data-ed-kv-error]` message. An unedited value keeps
  its JSON type (an object is cloned); an edited value is the field's text.
- Below 900 px (`@container`) the header hides the text of Stop and of the Active switch, visually
  only (the `.ed-sr-only` pattern, not `display: none`). Both carry the same words as `aria-label`
  and `title`, so the visible label is part of the name; Stop's name follows its text to "Stopping…"
  (`setStopPending`). A new header button that loses its text needs the same.
- Every menu entry, card tool, header button and registry shortcut goes through the action
  registry (`easydrag-actions.js`, `ED.actions`, W1b): one row per action (label key, icon, glyph,
  shortcut, scope, risk, shared checks), the owning module binds it with `ED.actions.bind(id, impl,
  host)`, and `items`, `button`, `run` and `key` render or run it. A check that fails gives one fixed
  reason (`easydrag.ui.reason_*`), drawn as `disabledHint` in menus and as title plus
  `aria-description` on `aria-disabled` buttons; Run now of a paused flow says `reason_paused`, and a
  stale click gets the server's 409 `FLOW_DISABLED`. `TestEasyDragMenusUseTheActionRegistry` fails on
  a menu entry with its own label or shortcut. `ED.actions.display` alone spells a shortcut for the
  reader (⌘ and ⇧ on macOS, localized key names such as "Strg", "Umschalt", "Entf"); no surface
  translates keys itself.
- Undo affordances live in `easydrag-history.js` (`ED.history.create(ed, {host, toastHost, undo, redo, focusCanvas})`): the header group `[data-ed-history-host]` holds Undo/Redo (`data-ed-history`, `aria-disabled`, never `disabled`, hidden on a read-only desktop) and `.ed-toast` offers Undo after `interact.removeSteps` emits `steps-deleted` ({names}); the toast is no live region (the canvas announced the delete), closes after 8 s or on any other model change, and its Undo acts only on the version right after the delete. No delete confirmation.
- The header row (W1c): Back, the name and the pill (`[data-ed-pill]`, easydrag-pill.js) on the left; on the right a group of the Stop slot (`[data-ed-stop-slot]`, fixed width), Test, Publish, Undo, Redo and ⋯ (8 controls at most; `TestEasyDragControlBudgetsBrowser` counts the state with Publish). Publish ("Veröffentlichen · N Änderungen", plural key `publish_with_changes`) stays in place whenever there is something to publish and is hidden only on a clean live flow or read-only; `[data-ed-primary]` (the filled look) sits on Test until `ED.flowState.isTested` says the exact draft passed, then on Publish (`ED.pill.primaryOf`). Nothing in the header may move when a run starts or ends (`TestEasyDragStopPositions*Browser`). The pill says one thing in a fixed order (a run, a past run, a problem, a pause, the version) and stays at every width, cutting its text with an ellipsis. Its popover (`ED.kit.popover`) holds Active, the next run, Run now, Runs and the action that finishes a partial publish; its entries are `[data-ed-pop]` and run through the action registry. The server's facts (`next_run`, `tested`, `changes`) sit on `ed.flow` (easydrag-flow-state.js): taken from the GET, from every save answer and from every re-read; the popover reads the flow again when it opens. A skipped Run now (202 `{status: "skipped"}`) notifies `run_now_skipped`. The run view hides the revision line and a "Saved" chip; other save states explicitly say they belong to the draft, retaining the same saver and all failure warnings. Its banner offers `rerun-viewed` (Test again with this data: the run's `trigger_data` prefills the test dialog, which still lists effects and asks; nothing is remembered unless ticked). `canRerun` hides that button for stub trigger data (the store keeps oversized data as `{_preview}` or `{_preview: "", _omitted}`: a test would run real effects on the stub) and while a run is going (the viewed run is active, or a live run is parked: `runs.hasParked()`); a click that still finds a run going keeps the run view and notifies `run_going`. `GET runs/{id}?include=doc` without `doc` carries `doc_missing` (`version_pruned` shows `run_view_pruned`).
- The one Stop (W1c): `ED.runStop` (easydrag-run-stop.js: `focusRun`, `paint`, `sync`) paints the header's `[data-ed-cmd="cancel"]` in `[data-ed-stop-slot]` (10.5rem, never resized) for the run in focus: the viewed run while it can be stopped (a durable one by its checkpoint's `cancel_available`), else the editor's own run, also the one parked behind a past run. The run banner and the runs list have no Stop. Pending reads "Wird gestoppt…" with `aria-busy` (the registry adds `aria-disabled`), never `disabled`; when the Stop goes away under the focus, the focus moves to "Zurück zum Entwurf" or the canvas.
- Quick-add (W1c): the header "Schritte nach: X" / "Einfügen nach: X" (`.ed-quick-head`) and at most 5 suggestions (`[data-ed-quick-suggested]`): own history first (localStorage `aurago.easydrag.after`, `{sourceType: {type: count}}`, 8 types per source with the type just used always kept, 40 sources), then the catalog's curated `suggest`; never the source's own type. "Alle anzeigen" (`[data-ed-quick-all]`, Tab from the search) opens the palette scoped to the source over the bus event `palette-scope` (banner `[data-ed-palette-scope]` with Cancel). While scoped, Enter adds the first match that `fits` (no trigger, an input, an output on a wire), a step that does not fit keeps the scope and says why, one add or a drop ends it, and the focus goes back through the opener's `restoreFocus`.
- The JSON editor (`fields.jsonEditor`) keeps `aria-invalid` live on every input but writes the `role="alert"` text only when the error appears and never rewrites identical text (a screen reader would read it on every keystroke); change and blur announce a standing error afresh.
- The editor builds in two steps: `create` makes the shell and `build(app, loaded, opts, guard)` fills it. A build aborted by a dispose, a failure or a newer open cleans up what it made so far.
- Run events repaint in place without markup: `runs.js` logs touched steps in `ed.run.changes`, the canvas (`paintCard`) and wires (`onRun`, `syncPill`) follow that log; a new run object repaints all states. `ed.renderStats` ({cards, paints, wires}) is guarded by the b5 F6 check (300 steps, 1000 events: no card render). `model.incoming/outgoing/edge` use an adjacency index rebuilt on `docGen` and return copies.
- Storage: the clipboard fragment is stored as `{at, frag}` and expires after 24 h (unstamped counts as expired); refused emergency writes back off 0.5 to 8 s and stop after 6 (flushCopy/flush/dispose still write); the port tip is shown until `aurago.easydrag.hint.ports`. Quick-add chooses on `click` (a press only keeps focus).
- DOM modules get the editor state `ed` and talk over `ed.bus`, never through other modules'
  DOM. Focus moves synchronously when a popover or dialog opens; `.ed-app [hidden]` forces
  `display: none`. `ED.canvas.portLabel(t, node, port)` is the one port label. An edge whose
  source port the step does not have is drawn dashed under the card (`.ed-edge.is-broken`)
  and stays selectable; a missing step draws nothing. The server still reports
  `EDGE_PORT_INVALID`.
- `ai.decision` uses `dynamic_outputs: "decision_choices"`: route ports are keyed by stable
  option ID (`choice_<id>`) and move with their option; evaluate ports stay `out`/`uncertain`.
  Keep `model.outputs` and `canvas.portLabel` in sync, and never key a choice wire by its row
  number. The nested question and image-reference forms preserve order, stable IDs, templates
  for instructions/media references, and the server caps; the JSON state field can switch to a
  template. Its detail error-policy picker follows `error_modes` from the catalog.
  Converting `score` to `choice` removes option values while retaining IDs, labels and wires.
- The step inspector (`ED.detail`, `.ed-detail`, `role="region"`) is a non-modal pane appended to
  `.ed-body`. It is not portaled, not `aria-modal`, and has no focus trap or outside-click close.
  Input, Parameters and Output are tabs at every width. Below 760 px (`PANE_BREAK`, class
  `is-inspector`) the graph and the inspector take turns. EasyDrag is not a mobile wide window.
  `appWindowMinSize` is 360×480. The responsive check also uses a 320 px viewport. Supported
  appearances there are Standard, Fruity light and Fruity dark. There is no Standard-light theme.
- Inspector modules: `easydrag-inspector-layout.js` (head, tab row, marks, the two sections
  "Einstellungen" and "Notiz" under the fields, narrow layout), `easydrag-detail.js` (content and
  events), `easydrag-inspector-settings.js` (settings and connections) and `easydrag-output.js`.
  The last is the one output view: `ED.output.mount(ed, host)` then `show({node, step, simulation})`;
  every surface that shows step output mounts it, so bounds, inert simulation data and the
  `/files/`-only rule stay the same. The section heads carry `data-ed-pane` and are bound by the
  inspector (`head.edBound`). A problem param `settings:key` or `on_error` opens Einstellungen.
- Inspector large view (`[data-ed-detail-wide]`, from 1024 px of editor width): Eingabe, Parameter
  and Ausgabe stand side by side over rail, palette and canvas. The covered parts are `inert`;
  Escape and the Connections "Insert" button leave the view first; `frame.dispose()` gives the parts
  back before `detail-closed`. The canvas keeps its size.
- Opening the inspector focuses the inspector itself (step name as accessible name), never the
  name field; F2 or a click renames. The focus hairline shows only when a key brought the user
  (`is-kbd`; `:focus-visible` cannot tell after a scripted focus). A `sensitive_sink` field shows the
  `shield` mark with `field_sink_hint`, not a text character.
- Under a coarse pointer and below 480 px of panel width (`is-snug`) the head tile gives its room to the name.
- The inspector head draws its icon buttons 28 px wide so a normal step name stays whole at 400 px.
  "Test this step" shows its full words, then `detail_test_short`, then the icon; the short word
  must be part of the full one in every language (label in name).
- The settings section of the inspector ends with Connections (`[data-ed-connections]`, `renderConnections`
  in `easydrag-inspector-settings.js`): the step's incoming wires first, then the outgoing ones, each as "From/To
  {step}" with the port the wire leaves (`ED.canvas.portLabel`). It is the keyboard way to what the
  canvas shows on wire hover only: Remove (`core.removeConnection`) and Insert a step (the same
  quick-add as the wire's insert button, `ED.palette.requestInsert`, which takes a `restoreFocus`
  callback so the focus returns to the row, not the canvas). Both buttons name both ends in
  `aria-label`. A read-only desktop and the run view list the wires without buttons. The list redraws
  on every model change while the section is open (a signature of the rows keeps typing from
  redrawing it), also for an undo that touches no step; a redraw keeps the focus in the list (same wire,
  else the row now at that place, else the heading `[data-ed-conns-title]`).
- Keyboard model of the canvas: Tab, Space and Enter keep ordinary control behavior, so the canvas
  is not a focus trap and Tab does not add a step. The canvas is one tab stop and the zoom bar
  follows. With five steps and no selection the browser smoke test counts five stops (canvas plus
  four zoom buttons). A selected card's six tools join that order (`syncTools`; `tabindex="-1"`
  otherwise), eleven stops, and `.ed-node:focus-within` shows a focused tool's toolbar even on an
  unselected card. Arrow keys move the selection (announced through `core.announcer`). Enter opens
  the inspector. Delete/Backspace, D and Ctrl+D act on the selection. C opens the connect picker.
  Card tools are Add, Connect, Test step, Disable, Duplicate and Delete. Add, a port's Add button
  and a wire dropped in empty space open quick-add; Add uses the first outgoing port. Tapping a
  port without dragging opens the picker with that side and port fixed, without changing the
  document or undo/redo history. The picker lists every compatible endpoint and does not guess a side. Ctrl+K, with exactly
  one selected step that has an outgoing port and while the draft can change, opens quick-add
  already wired from that first outgoing port. Otherwise Ctrl+K focuses palette search. It does
  nothing in the run view, and it does not run when a pending field flush fails. Run events and
  hints change badges, run status and the error box in place (`paintState`); markup, tools
  included, is rebuilt only when the step itself changes, so a focused tool keeps focus during a
  run. A rebuild hands that focus to the new button with the same `data-ed-node-tool` while the
  card is selected, else to the canvas. D, Ctrl+D and Del remain keys; Test step is also in the
  inspector (Enter). The screen-reader step list (`.ed-node-list` in `section.ed-node-region`, `canvas.listRegion`,
  appended to `.ed-body` beside the canvas: `role="application"` would keep browse mode out of it) duplicates
  the arrow keys, so its buttons are `tabindex="-1"`. User actions are announced in the canvas's live region
  (`canvas.announce`, `ed.announce`, `core.say`; WCAG 4.1.3): steps added (palette, quick-add,
  paste, duplicate), deleted, turned off or on, moved by Shift+Arrow (one text 500 ms after the last
  key, never for a pointer drag), undo and redo (only when there was something to undo), a removed
  connection (wire button, Delete, inspector), a started test or live run and each step that fails
  during a live run (once per step). One step gives its name, several the count, as separate keys
  (`announce_*_one` takes {name}, `announce_*_many` {count}: languages count differently). Not
  announced: autosave (the save chip has its own live region), a cut (its copy says "Copied"), the
  inspector's switch for a step turned off (a switch speaks its own state), steps that went well.
  Do not add announcements to the model's change descriptor; announce from the user-action site.
  Accessibility acceptance requires screen-reader and user
  task checks, not screenshots alone. The minimap patches selection and run status on existing
  rects (`minimapMarks` / `selectionTick`) without rebuilding geometry. Performance acceptance
  requires measured p95 interaction latency at most 100 ms with the hardware, browser and
  document size recorded. Screen changes move the focus: leaving
  the run view to the canvas, the start page to New flow and then to the card of the flow just
  left (not for Mission Control's New flow or the templates link), the shell's error card to Retry.
- Home's Cards and Compact list reuse the same flow identities and actions. Device-local
  `aurago.easydrag.library` contains only view mode, favorite IDs (up to 1000) and named filters
  (up to 20; name 80 characters, query 4000; status/sort/favorites). Never store graph, run or
  sample payloads there. Normalize the preference allowlist, merge current storage before edits,
  and report refused storage as window-only choices. A disposed home releases its module-local
  change subscription; sibling windows share `core.emitter`, separate tabs follow `storage`.
  List/session access loss hides these controls without rewriting their stored choices. Verify
  `test-easydrag-library.mjs` and the library/phone paths in `TestDesktopEasyDragUXBrowser`.
- Home has four list states. A successful list shows the cards. A later refresh failure keeps that
  list in memory only, shows the stale banner, and turns creates off until retry (`staleError`).
  An empty successful list offers templates, New and Import. The first load, `FLOWS_DISABLED`, or
  auth loss (`authLoss`: every 401 and 403, plus `unauthorized`, `forbidden`, `permission_denied` and `desktop_scope_required`; not `desktop_readonly`) replaces
  the grid and does not keep protected cards; auth loss also clears templates. Nothing for those
  failures is written to storage. Create, import, duplicate, delete, toggle and run follow
  `createOff`. Opening a flow stays available when the list is only read-only.
- The home library's pause selection is temporary, explicit and limited to 50 published normal
  flows. It is never stored with library preferences; changing the query, filter or folder clears
  it. A flow that becomes hidden or unpublished after a live preference/list refresh is pruned
  before a new review. Review uses only `GET /api/desktop/flows/{id}/enabled` and freezes as candidates only the
  flows observed `enabled`. The user must confirm before any write. Execution serially rechecks
  each frozen candidate, sends one `POST {enabled:false}` at most, then makes exactly one status
  readback even when the write reply is lost. Never retry an uncertain write. Acknowledged write
  plus observed `disabled` is “Pause confirmed”; a failed or lost write plus observed `disabled`
  is “Currently paused; saving unconfirmed”. Both describe observation, not proof of causation.
  Missing, mismatch, already-disabled and unavailable states are shown per flow; auth/read-only
  loss, a failed write, any unresolved post-write status (including missing or mismatched ownership), cancellation or the 120-second operation
  deadline stop remaining writes and keep every target result. Review is capped at 60 seconds;
  individual requests at 8 seconds. Closing stops unsent work and fences late painting; teardown
  aborts outstanding requests. This operation only pauses future admission/recovery; accepted runs
  can continue and completed actions are not undone. The house modal keeps Cancel enabled while a
  write is in flight. Once the queue settles, refresh the home list once. When that refresh hides
  the Review control that opened the result, closing the dialog restores focus to library search.
  Verify `test-easydrag-library.mjs` and
  `TestDesktopEasyDragLibraryPauseBrowser` in Standard dark and Fruity light/dark, including 320/390
  pixel layouts, keyboard confirmation, cancellation during a held write, mixed outcomes and the
  long save-uncertain result.
  At widths up to 460px, review/result rows stack the name above a left-aligned full-width status.
  Final results lead with the summary and target rows; the repeated lifecycle intro stays in review
  and progress views.
- `easydrag-library-pause.js` owns the pause request timeout/deadline, authority classification,
  sequential precheck/write/readback queue, and per-target outcomes (`ED.libraryPause`). It loads
  immediately before `easydrag-home.js`, which owns selection and modal composition; keep the
  1,100-line home-module limit. The home module exposes `pauseOps` as a test seam. The canonical UI
  module list and every Node/browser fixture loader must retain this dependency order.
- `easydrag-pack.js` owns the bounded local-pack reader/review/import/reconciliation and attachment
  export. The loader places it after `easydrag-library-pause.js` and before `easydrag-home.js`;
  preserve that order and the 1,100-line home-module limit. The home page keeps plain v1/v2 flow
  import/export as separate actions. A `.easydrag-pack.json` suffix or exact format marker enters the
  pack path; recognized malformed/unsupported packs never fall through to legacy flow creation.
  Preview is read-only and shows the flow, each source block/revision and one escaped, bounded
  document at a time, with clear truncation. Require explicit Import to create a new inactive draft.
  Only an `applied` acknowledgement or matching read-only reconciliation can show Open draft;
  never auto-open, retry Import, publish or run. An ambiguous Import retains its proposal and
  compact local pin expectations in window memory keyed to the live app instance, not pack documents;
  closing the Desktop window or reloading the page releases that state. It offers read-only status checks. Closing aborts/fences UI work but cannot undo a
  server mutation that already completed. If status remains unconfirmed, a second explicit finish
  confirmation clears only the local proposal; it does not alter server state. Tell the user to
  inspect the flow library and Mission Control before importing another pack. Editor export flushes
  and validates pending edits, fetches one bounded attachment, then checks the exported source
  revision and unchanged model before download. Verify `test-easydrag-pack.mjs` and
  `TestDesktopEasyDragPackBrowser` at desktop and 320/390 px in Standard dark and Fruity light/dark,
  including hostile literal text, preview-only behavior, one Import, uncertain reconciliation,
  close fencing, pending-save export and unchanged legacy journeys.
- Strings: `easydrag.ui.*`, `easydrag.decision.*`, `easydrag.availability.*` in
  `ui/lang/easydrag/<16>.json` (shared with the server's catalog keys); built keys (`core.tr`)
  belong to a family of `TestEasyDragUIKeysExistInAllLocales`.
- `createApi` (`easydrag-core.js`) errors carry `err.body.code`, shown as
  `easydrag.ui.error_<code>`. SSE (`/runs/{id}/events?after=<seq>`) is idempotent and
  reconnects at once on `event: resync`. Only `FLOWS_DISABLED` (flows switched off) gets the
  lock card with "Open settings" (`easydrag.js` `showError`, the start page's `errorCard`); the
  other 503 codes (`FLOW_MISSION_CONTROL_UNAVAILABLE`, `FLOW_RUNNER_STOPPED`,
  `FLOW_VAULT_UNAVAILABLE`, `FLOW_REQUEST_CANCELLED`) show their own sentence with Try again
  (`a1008` checks in `scripts/test-easydrag-extra5.mjs`).
- Pure test scope/effect analysis lives in `testing.js`, loaded before `runs.js`; the public
  `ED.runs.effects`/`unknownEffects`/`triggers` entry points remain thin deferred delegates.
- Test effects (`ED.runs.effects`): each step that runs counts with its catalog effects (default
  params) and those of its real params from `GET publish-preview` (`CollectEffects`). Without
  the preview, or with a running step whose catalog entry is risky without effects (a failed
  effects hook), the dialog says so and never starts silently; an edit after the flush is checked
  again before Run. Run confirms the effects shown (`ed.effectsConfirmed`; with "Don't ask again"
  also `aurago.easydrag.effects-ok.<id>`) only once the test POST succeeded: a refused or failed
  test confirms nothing and the next attempt asks again (`a1008` checks in
  `scripts/test-easydrag-extra6.mjs`). The dialog warns that those effects are real
  (`easydrag.ui.effects_real_stop`). Stopping does not roll back steps that already ran. A step
  test counts what the engine runs (`engine_state.go` `run`, `fireTrigger`, `collectReady`); keep
  the two in step.
- `startTest` and `runLive` return without posting while the start dialog is open (`starting`),
  a start POST is in flight (`startPost`), or `isRunning()` (a live run in this editor, not a
  run view and not a stream that was given up). `trackStart` returns that in-flight promise
  instead of posting again. An uncertain result is not sent again. Autosave timing is unchanged.
- Runs that have not ended (`ED.runs.isActive`) get Stop in the drawer and the run-view banner
  (`runs.stopRun`: any run but a test asks first, 409 `FLOW_RUN_FINISHED` refreshes quietly, a
  run no stream here shows is asked for after 1 to 16 s); `run_finished` refreshes both
  (`runs.runFinished`: 250 ms, at most 1 s). The drawer (`aside.ed-drawer`) is appended to
  `.ed-body`, below the header and the run-view banner. The secret field deletes the chosen
  secret and warns with `used_by`.
- Saver: 1 s after the last change; network errors, 5xx, 429 and `FLOWS_DISABLED` go `offline`
  (retry 5 s, doubling to 60 s), `PERMANENT_CODES` and a 4xx without a code go `failed` (a retry
  button), `FLOW_INVALID` waits for the next change. The emergency copy is written at most once
  per 500 ms while changes keep coming (a drag); a held-back change is written by a later change,
  `saver.flushCopy()` (the interact bus event `gesture-end`, `pagehide`, a `visibilitychange`
  to hidden), the next save, `flush()`, `dispose()`, and at the latest by a trailing write
  500 ms later, so a crash loses less than 500 ms; never once the draft is saved. A failed
  `storage.set` leaves the copy pending (`copyPending` stays, `copyAt` does not move) so those
  same paths try again. `dispose` writes before it marks itself disposed when the model is newer
  than the saved version, including while an older save is still in flight. A refused write on
  dispose is tried once more immediately and arms no timer; a timer already waiting is cleared
  with the saver. Model change
  sets and `model.node` look ids up in Maps (`node` rebuilds its Map after each write of the
  node list); `test-easydrag-extra5.mjs` guards a 200-step drag and the 100-to-400-step scaling.
- Run view: `ed.model` is the stored run's document there, `ed.draftModel` always the draft. A
  dropped duplicate step is announced once, on the draft model only, with the existing
  `easydrag.ui.issue_node_id_duplicate` (also after a restore). The
  hints (`publish.refreshIssues`) validate the draft, wait while the run view shows and run again
  on exit; a live run that starts meanwhile is parked (`runs.attach`) and followed on exit. The
  issues foot button is `aria-disabled` in the run view and `openIssues` returns at once there;
  leaving the view renders the button again so it works.
- Dialog holds (`holdAction`, a 429's Retry-After) are kept per button and end when the dialog
  closes; a tree drag's document listeners (`dragend`, `drop`) end with the drag or the next one.
- `flushPendingEdits` runs before save, test, publish, switching steps, the run view and leave.
  It writes the debounced note, calls `form.flush()`, and commits the settings data name. Template
  `flush` writes the open edit and leaves the caret, suggestion list and `is-editing` in place;
  it returns false while an IME composition owns the text. `form.flush` also calls native
  `edCommit` on plain, number and JSON controls, including fields nested in the form. Nested
  decision inputs that have no `edCommit` commit on change, and only the focused one is flushed
  this way. Invalid JSON, a number outside its range, an IME composition, or a data name the
  model refuses stays in the control and blocks the action. The typed text is not replaced.
- A window menu entry the desktop dispatches carries the canonical `shortcut` ("Ctrl+S") plus the
  drawn `shortcutHint` ("Strg+S"); the desktop draws the hint when both are set. The shell
  dispatches a `shortcut` item before the editor sees the key, an entry with only a `shortcutHint`
  ("?") is only drawn. Mod+S is always prevented in the editor. It saves only when no real EasyDrag
  dialog (`.ed-modal-backdrop`) and no `.vd-context-menu` is open. The inspector is not that dialog:
  Ctrl+S, Ctrl+Enter and Ctrl+K still run. `unlessModal` waits for a real dialog or a context menu.
  `unlessOverlay` also waits for quick-add and the restore offer. Under a real dialog, Ctrl+Enter,
  Ctrl+K and Ctrl+F are prevented (the browser would take Ctrl+K to the address bar). Text fields
  keep native undo and IME. The start page disables New and Import while `createOff` is true
  (read-only desktop, `FLOWS_DISABLED`, a stale list, or a lost session). Reload stays enabled. A
  later list that succeeds enables New and Import again unless the desktop is read-only.
- `editor.leave()` aborts a drag, runs `flushPendingEdits` (false keeps the editor open),
  flushes the saver and shares one in-flight promise. `pagehide` and a hidden page flush a
  pending note before the emergency copy. Sessions
  and notification contexts keep `flowId` only when it matches `^flow_[a-z0-9]{10}$`.
- `easydrag-approvals.js` owns the bounded inbox and exact RunView review. The list and detail
  are GET-only; review fields are the direct gate DTO plus nested `review`. Validate the fixed
  state/reason set, server identifier/name bounds and complete review limits before display.
  Opening, refreshing and uncertainty recovery never decide. Approve/Reject require a separate
  explicit confirmation and one session-only POST; after a lost reply, offer GET status checks
  only. Bind late reads and acknowledgements to the exact editor, RunView, flow, run and revision;
  after POST also require the submitted gate, node, owner, generation and digest identity. A
  mismatch stays uncertain with decisions disabled. Historical terminal runs retain a valid gate
  route only when durable state matches the run result and cancellation is unavailable; reopening
  shows decision metadata without retained review data. Defer focus to the enabled status button.
  Close reviews on RunView replacement or exit. Keep the modal header and footer inside app content
  bounds on short viewports, stack title/state on narrow screens, and let the complete summary/data
  scroll as escaped text; never truncate it or enable decisions when the review is incomplete.
  Localize the server-derived `local_admin` actor and keep login-disabled distinct from a missing
  session. Verify `node scripts/test-easydrag-approvals.mjs` and the combined
  `TestDesktopEasyDragApprovalBrowser` journey in Standard dark and Fruity light/dark at 320/390 px.
- Opening: a stored view `{cx, cy, zoom}` per flow (editors wider than 560 px), else the readable
  fit (zoom ≥ 0.8, trigger first); below zoom 0.7 cards show labels only. Under 900 px the
  palette floats over the canvas; the run view keeps it hidden and inert. Do not add a portal
  or a pinned wide window for this layout.
- Other surfaces: Mission Control (`MissionControlTriggers.isFlow`/`isUnpublishedFlow`/
  `upcomingRun`), `ui/js/missions/main.js`, `ui/cfg/flows.js` and the dashboard's cron list
  (`managed_by: easydrag`). User docs: manual chapter 24.
- Verify: `node scripts/test-easydrag.mjs` (with `-extra.mjs` to `-extra7.mjs` and `-ux-batch5.mjs`),
  `node scripts/test-easydrag-approvals.mjs`,
  `npm run test:mission-control`, `npm run test:dashboard-cron`, `npm run test:missions-page`,
  `go test ./ui -run 'EasyDrag|MissionControlShowsFlow|StandaloneMissionsPage'` and the opt-in
  browser tests `TestDesktopEasyDragBrowser`, `TestDesktopEasyDragDecisionBrowser` and
  `TestDesktopEasyDragUXBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`;
  `ui/desktop_easydrag_browser_test.go`, `ui/desktop_easydrag_decision_browser_test.go`,
  `ui/desktop_easydrag_ux_browser_test.go`; screenshots in `reports/easydrag/`). Strings stay in
  all 16 `ui/lang/easydrag/<locale>.json` files. Backend: `internal/flows`,
  `internal/server/flows_*.go`. EasyDrag source stays owned by the parent UI contract.

## CYD Creator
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
- Verify: `npm run test:cyd-creator-shell`, `go test ./ui -run '(?i)CYDCreator'` and, with
  `AURAGO_RUN_BROWSER_SMOKE=1`, `TestDesktopCYDCreatorShellBrowser` (screenshots in `reports/cyd-creator/`,
  backend `ui/testdata/cyd-creator-fixture.js`, whose EventSource keeps `lastEventId` like a browser) and
  `TestConfigCYDCreatorSectionBrowser` (the real config page, no screenshots).

## CYD Creator designer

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
- Verify: `npm run test:cyd-creator-designer` (pure modules, then the DOM parts with the real designer on a fake
  DOM), `go test ./ui -run '(?i)CYDCreatorDesigner'` (`TestCYDCreatorDesignerStaticContracts`, load order, keys,
  fonts, capabilities fixture) and, with `AURAGO_RUN_BROWSER_SMOKE=1`, `TestDesktopCYDCreatorDesignerBrowser` (real
  core and designer on `ui/testdata/cyd-creator-designer-fixture.js`, both `prefers-reduced-motion` modes,
  screenshots in `designer/<motion>/` under `AURAGO_BROWSER_ARTIFACT_DIR` or `reports/cyd-creator/`) and
  `TestDesktopCYDCreatorShellBrowser` (the real shell: a palette add autosaves with If-Match). After a catalog,
  theme, font, symbol, library, language or classic-CYD board change regenerate
  `ui/testdata/cyd_creator_designer_caps.json` with
  `go test ./ui -run TestCYDCreatorDesignerCapsFixtureMatchesCatalog -args -update-cyd-designer-caps`.

## CYD Creator flash, monitor and devices
- Plan 5's five modules `cyd-creator-serial`, `-flasher`, `-monitor`, `-devices`, `-transfer` load in this order
  below the "plan 5" marker comment, between `cyd-creator-home.js` and `cyd-creator-app.js`
  (`cydCreatorFlashModules`, also in `cydCreatorShellModules`). `app` attaches the monitor right after the dock
  (`inst.monitor = P.monitor.attach(inst)`, disposed with `inst.projectBag`), before the agent panel exists: the
  monitor looks `inst.agent` up when "Attach log" is used. Toolbar Flash, Devices (the OTA button, labelled "Devices")
  and Export and the start screen's Import ZIP card show only when their module loaded.
- Web Serial (`P.serial`): `P.serial.manager` is the page's single owner of the port (a port opens once per
  page). Owners are `flasher` (exclusive) and `monitor` (revocable: a flash makes the monitor close the port
  first, and the monitor reopens it afterwards). A lease closes the port also when it is released while
  opening; `release()` and `acquire()` wait until it is closed. It covers CYD Creator only: a port Quick Connect
  holds is `CYD_FLASH_PORT_BUSY`. `support()` returns `{ok, reason}` with reason `readonly` (read-only desktop), `disabled`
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
- Verify: `npm run test:cyd-creator-flash`, `go test ./ui -run '(?i)CYDCreator'` (plan 5 adds the module, offset,
  vendor, wiring, stylesheet, devices/transfer and key tests) and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestDesktopCYDCreatorFlashBrowser` (fixture `ui/testdata/cyd-creator-flash-fixture.js`: fake `navigator.serial`
  and esptool). After an esptool-js change: `npm run build:browser-vendor -- --check`.

## RuView

- Ignore aborted replies and reject malformed success bodies. Recheck visibility before board follow-ups. Desktop read-only blocks an explicit probe even when the integration permits it. A timeout on a running service offers another probe.

- `ruview.js` owns one Desktop window. Overview and Devices poll status and known boards together while the window is visible, pause when it is hidden, and do not overlap requests. An idle tab waits for that snapshot before showing board ages. A tab switch during a refresh paints the last snapshot and does not start another request. The first summary value stays the service state. A failed status or node read keeps the previous board list. A successful status is still applied when the board read fails.
- Devices name CSI and RSSI and show a relative age. An offline RSSI is labelled as the last value for the same receiver. A measurement time the reply omitted stays blank. Each board can open the wizard with that node ID. Disabled actions share one visible reason. Rendering never starts a runtime or enables UDP.
- The upstream iframe sandbox is `allow-scripts` only. `relay.mjs` posts reviewed API calls and sensing sockets to this window and replies with target origin `*`; the frame accepts a reply only from this window and cannot open its own connections. Serial, camera, and microphone stay off the frame. Backend status and recording acknowledgement: `internal/ruview/AGENTS.md`. Verify `node scripts/ruview/browser.test.mjs`.

## Purpose

This subtree owns built-in virtual desktop app modules that are loaded lazily by
`ui/js/desktop/core/module-loader.js`.

- `ziro-designer.js` owns the `store_ui=ziro-designer` wrapper; `ziro-files.js`
  owns bounded Shared project reads and conditional binary uploads. Load them
  through the Store renderer, including its stylesheet. Only the parent owns
  API credentials, file versions, dialogs and Shared paths. Bind a MessageChannel
  to the exact Store iframe, origin and random document challenge, and revoke
  it on navigation/disposal. Keep version/draft state per window and preserve
  partial-save progress; a cancelled recovery must retain the original draft.
  Once bound to a project, New/Open launch a separate Desktop window to isolate
  pending editor callbacks; Save As retains the current editor's file set.
  Keep the iframe's minimum width at zero so narrow windows size its viewport to
  the available content area; the editor's own horizontal overflow remains
  scrollable inside the frame.
  Snapshot every mounted editor before explicit Save/Ctrl+S and before closing.
  Match dirty state to the snapshot generation so an older acknowledgement
  cannot hide later edits. The upstream image adapter owns strict serialization,
  binary/new-file preservation and local drafts. Read `documentation/ziro-designer.md`.
  Verify `node scripts/test-ziro.mjs`, `node scripts/test-ziro-bridge.mjs` and
  `node scripts/test-ziro-browser.mjs` against the built local image.

- `tresor.js` owns setup, recovery confirmation, note/file workflows, encrypted note autosave/draft recovery, the five-minute idle lock and window disposal. Desktop close awaits saves and reports failures. Explicit, idle and pagehide locks immediately clear decrypted state even during failed/pending writes; only completed ciphertext drafts survive. Late operations cannot alter a newer session. Commit note selection only after loading/decryption succeeds, and keep both draft fields in state across redraws. `perform()` clears `busy` before it forgets a session and always clears it afterwards: `forget()` bumps the epoch, so a `finally` that only ran under the task guard would leave every control disabled for good. Errors are classified by the server's `code`, never by status or prose: `desktop_readonly` and `desktop_disabled` show a message and keep the vault open (unsaved drafts survive a policy change), while `admin_required` and `https_required` lock it. Drafts are pruned when their entry is deleted and on every `refresh()` for records the list no longer has; a re-import resets the file input, and a selected row carries `aria-current`. A Desktop import goes through `readBounded`: `Content-Length` is only a hint, so the body is read in pieces and dropped past the 50 MiB limit instead of being buffered whole first (the browser fixture serves it chunked). `tresor-crypto.js` derives Argon2id keys with locally copied `argon2id@1.0.1` WASM, wipes its entire workspace and encrypts metadata and bodies with Web Crypto AES-256-GCM. `parseKdf` reads the stored label (empty means the frozen `KDF_V1` values) and bounds it, because a header cannot be authenticated; new headers always carry `KDF_LABEL`. Never send passwords, recovery keys or plaintext to `/api/desktop/tresor` or persistent browser storage. Sizes are translated through `desktop.bytes`/`desktop.kib`/`desktop.mib`, never hardcoded English units. The door artwork is decorative; forms stay keyboard-accessible and reduced motion disables the opening effect. Verify `TestDesktopTresorBrowser` (including `checkTresorFailureRecovery`) and `npm run test:tresor-crypto`.

- Studio Assets uses the compact pack index. Search all cards after a short
  debounce and render a scroll window for large grids. Keep selection outside
  the DOM. Load detailed manifests on demand and cancel pending work on close.
  Verify full-catalog scrolling and playback with TestGameMakerWorldAssetBrowser.
- Game Maker Studio previews fixed sheets, assemblies and pixel atlases in
  `game-maker-studio-assets.js`. Decode the selected clip and layers before
  advancing. Share one clock across parts, pause offscreen and resume at the
  displayed pose. Release the clock, observer and object URLs on viewer changes.
  Keep the sheet aspect ratio. Verify with `TestGameMakerWorldAssetBrowser`.
  The same browser filters audio by localized category and searches stable
  sound IDs, names and tags. Default `ui-*` selections to the `ui` event.
  Preserve up to 40 distinct sound bindings in selection snapshots and jobs.
  Stop preview playback on replacement or close. Verify with
  `GAMEMAKER_PRESENTATION_BROWSER=1` and `TestPresentationBrowser/studio`.
  `game-maker-studio-models.js` owns one disposable 3D viewer per modal,
  sharing the pinned local 0.188.0 runtime helper. Cancel pending fetches and
  release rigs, controls, shadow maps and renderer on replacement/close/dispose.
  Render only on interaction or while an animation is playing and visible.
  Selection uses up to 64 `model_asset_ids`, separate from sprite pack selection.
  Keep all labels in the sixteen desktop locales and preserve both import flows.

Shell chrome helpers live in the main desktop bundle (not lazy apps):
`core/sound-runtime.js` (opt-in UI sounds, see *Desktop UI sound contract*; the
lazy `bundles/desktop-sounds.bundle.js` holds the `sound/` modules),
`core/screensaver-runtime.js` (opt-in idle detection and wake
handling; the lazy overlay and scenes live in `js/desktop/screensavers/`,
see its child contract), `core/session-runtime.js` (session restore, dock pins, recent files, default
apps), `core/spaces-runtime.js` (three virtual desktops / Spaces v1: window
`spaceId`, hide-without-dispose, session snapshot v2, taskbar pager, Ctrl+Alt
arrows; disabled on compact viewport), `core/shell-chrome-runtime.js`
(notification center, clock popup, hold window switcher, shortcuts overlay),
`core/spotlight-runtime.js` (Ctrl+K mixed search), and
`core/window-shell-runtime.js` (widget frames, standalone widgets,
`openApp`). Widget-frame and standalone-widget empty-state load
failures use `desktop.load_failed`. Standalone Webamp notifications
map `desktop.winamp_unsupported`. Weather HTTP throws the sentinel
`HTTP` without a status; the catch interpolates
`desktop.weather_load_error` with `desktop.weather_network_error`
only. Widget persist toasts (location, auto-size, bounds) use
`desktop.widget_update_failed`. Styles:
`ui/css/desktop-chrome.css` (bundled into `desktop-shell.bundle.css`).
Persisted keys: `windows.restore_session`, `appearance.dock_pins`,
`session.windows` (snapshot v2 with `activeSpaceId` and per-window `spaceId`
plus optional `alwaysOnTop`),
and `files.default_apps` via `/api/desktop/settings`.
The shell owns its settings writer; the pet runtime's private writer is not
available to session, dock or default-app helpers. Enabling session restore
captures current windows immediately; `pagehide` flushes pending geometry with
a keepalive request. Startup restores before opening an `?app=` deep link,
preserving separate instances and the normal bounds of maximized windows.
Verify actual save/reload behavior with `TestDesktopSessionRestoreBrowser`.

### Desktop UI sound contract

- Opt-in via `sound.enabled` (default off). Persisted keys
  (`internal/desktop/types.go`): `sound.enabled`, `sound.theme` (`desktop`, which
  follows the desktop theme, or one of the 16 sound set ids), `sound.volume`, the
  category switches `sound.windows`, `sound.notifications`, `sound.navigation`,
  `sound.files`, `sound.interface` and `sound.startup` (all default on).
- Shell API: `desktopSound(eventId)` only. No playback when disabled, tab hidden,
  session restore, category off, or before the first user gesture unlocks audio.
  The start sound is the exception: it plays without a gesture only when the browser
  lets the audio context run (the runtime tries to resume it for up to 200 ms), and
  it is never played later. Preview in Settings
  may render/play without changing the saved theme.
- Event vocabulary: 26 shell events in 6 categories. `windows` (`window.*`),
  `notifications` (`notify.*`), `navigation` (`menu.*`, `space.switch`), `files`
  (`dialog.*`, `file.*`), `interface` (`ui.*`) and `startup` (`session.start`). Hooks
  live in window shell/interactions, notifications, menus, spaces, dialogs, file drops
  and the sound runtime's touch feedback — no business-logic changes.
- Adding an event: add it to `EVENTS` and `ROLES` in `sound-engine.js`; to
  `EVENT_CATEGORY`, `EVENT_VARIANTS` and `PREWARM_ORDER` in `sound-runtime.js`; give
  it a sound in all 16 `theme-*.js` files; and extend `TestDesktopSoundThemeEvents`.
- Sound sources in `ui/js/desktop/sound/` attach to `self`, because they run in a
  Worker and in Node. They use no `Math.random()`, no DOM and no Web Audio. The part
  list is `scripts/desktop-sound-bundle-parts.js`, read by `scripts/build-ui-bundles.js`
  and the Node tools.
- Themes are data only, validated by `DesktopSoundEngine.defineTheme`. Each
  `theme-<id>.js` makes one `defineTheme` call with plain data; local helpers that only
  build its note lists are allowed. `validateTheme` also rejects a note above a model's
  frequency ceiling (only `string`, 4000 Hz, plus a 54-cent detune allowance) and an item
  that starts within 0.01 s of the role maximum length. Lookups ignore inherited property
  names. Every theme defines all 26 events. Theme effects live
  in `fx` (Voxel World, Green Slime and Orbit only), and an effect never sets `space`
  (effects use no room reverb).
- Gates in `scripts/test-desktop-sounds.mjs` (run by `npm run test:desktop-sounds`, also
  in CI): loudness within ±0.5 LU of the target, or a peak-limited sound at most 3 LU
  under it; true peak at or below −3 dBTP; natural length within the role maximum; energy
  below 90 Hz at least 30 dB under the total; variants within 1 LU of each other; mirrored
  pairs and themes rendering different audio. A new theme or sound must pass them, and
  character is judged by listening, not by the gates.
- Rendering happens in a Worker (`bundles/desktop-sounds.bundle.js`) with a
  main-thread fallback, used after a Worker error or when the first reply takes over
  4 s. `window.DesktopSoundsRenderGate` is the test seam for delaying renders: while
  it holds a promise, each render reply waits for it to settle.
- A shell sound whose buffer arrives later than its category's `LATE_MS` limit after
  its request is dropped: 800 ms notifications, 400 ms files, 200 ms windows, 150 ms
  navigation, 120 ms interface, 150 ms for any other category. Notices and dialogs
  tolerate a cold cache; window, menu and touch sounds stay tight. `session.start` uses
  `START_WAIT_MS` and theme effects their `THEME_FX` expiry instead. Previews wait for
  their buffers.
- Touch feedback: `change` on `.vd-switch > input[type="checkbox"][data-setting-key]`
  and the Quick Settings checkboxes (`ui.toggle.on` / `ui.toggle.off`); `input` on
  `input[type="range"].vd-setting-range[data-setting-key]` and the Quick Settings range
  (`ui.tick`, at most one per 45 ms); `click` on `#vd-taskbar-apps .vd-dock-button` and
  `#vd-taskbar-apps .vd-task-button` (`ui.select`). An element inside
  `[data-sound="off"]` is skipped. Apps do not call `desktopSound` for their own clicks.
- Settings app section `sound` exposes master toggle, theme cards with preview,
  volume range, the category switches with a preview button on each row, and the
  start sound and click feedback switches. Keep `desktop.settings_sound_*` (including
  `_interface`, `_startup` and `_preview_category`, which takes `{{name}}`) in all 16
  desktop locales. Saving `sound.volume` must not rebuild the Settings pane
  (that resets scroll). Other setting saves restore `.vd-settings-pane` scroll.
  `sound-symbolic` maps to the speaker mini icon; theme-SVG fallbacks use a
  currentColor mask so they are not black on dark chrome.
- Verify with `npm run test:desktop-sounds`, `npm run check:ui`,
  `TestDesktopSoundRuntimeMarkers`, `TestDesktopSoundHookMarkers`,
  `TestDesktopSoundThemeEvents`, `TestDesktopThemeFxSoundRuntimeContract`,
  `TestGreenSlimeSoundFxContract`, `TestDesktopSoundSettingsUIMarkers`,
  `TestDesktopSoundTranslations`, `TestDesktopSettingsSymbolicIconAssetsStayCompact`
  (the speaker icon), the settings service test
  (`TestServiceSettingsUseDefaultsAndValidateWrites`), and the opt-in browser tests
  `TestDesktopSoundBrowser` and `TestDesktopThemeSensoryBrowser`
  (`AURAGO_RUN_BROWSER_SMOKE=1`).

Resize handles in `core/window-interactions-runtime.js` honor the shell's
per-window minimum width/height, including the fixed opposite edge on west/north drags.
Free titlebar/menubar space supports dragging and double-click maximizing;
buttons and menu popovers remain excluded from those gestures.

### Store app setup

- Agent connection dialogs share the Store integration endpoints. Show masked
  credential presence, connection state, explicit per-app grants and manual-binding
  conflicts. Use `AuraSecretInput` for editable Store passwords and API keys,
  including Beszel, PrintGuard and God’s Eye. Autofill cannot replace a saved
  value or mark the form dirty. Tests use saved settings only. Closing clears credentials and
  aborts requests. Preserve focus trapping and all sixteen `desktop.store.ig_*`
  translations. Distinguish an independently configured target from an explicit
  probe failure or unreadable status. Keep catalog reload distinct from package
  updates and include the app name in each update action. Explain the first
  owner's role for n8n and ByteStash without creating or claiming accounts.
  Verify `TestDesktopStoreConnectionStatesBrowser`, the Store disposal browser
  test and connection tests.

- Store Open WebUI connection settings expose the internal relay port and a
  write-only administrator token. Saving adds its provider; testing is read-only.
  Keep existing providers/chats and show saved-only test feedback in all locales.

- PrintGuard setup in `software-store.js` uses its admin config/test endpoints,
  CPU-first install, defined acceleration/network choices and explicit off/read/
  control grants. Never prefill tokens or test unsaved drafts. Clear credentials
  and ignore late requests on close/disposal; preserve focus trapping and status
  announcements. Show active compute, CPU fallback and pending runtime changes.
  Missing deployment prerequisites disable Install and block form submission.
  Keep their messages visible during edits, link to Server config and allow a
  fresh check. A valid network choice clears only the network prerequisite.
  Keep all `desktop.store.pg_*` texts in sixteen locales and the upstream icon /
  license under `img/desktop/store/`. Verify `TestPrintGuard*` and bundle `--check`.

- Store operation failures remain as escaped, accessible text on the app card
  until retry, including when install rollback removes the installed record.
  Notify before refreshing Desktop bootstrap; refresh failures must not hide
  the original operation error. Polling errors must remain visible as well.
- `software-store.js` adds `Einrichten` for installed `gods-eye-view` only.
  GET/PUT `/api/desktop/store/apps/gods-eye-view/config` returns flags/origins,
  never saved keys. Empty fields preserve, checkboxes explicitly delete, and
  pending changes remain visibly inactive after a failed container replacement.
  Keep the dialog keyboard accessible, focus trapped and disposed on app close. Every Store modal close clears credential values and attributes, removes its overlay, and ignores late asynchronous responses.
- Installation preselects the current AuraGo origin. The dialog accepts further
  exact HTTP(S) origins and explains optional LAN access/provider quota use,
  browser-visible Google/Cesium credentials, and secure-context microphone
  permission. Keep `desktop.store.gev_*` in all 16 Desktop locale files.
- `quickconnect-launchpad-chat.js` uses the existing sandboxed container-app
  frame, adds microphone only for this app, passes `aurago_lang` to the managed
  notice and keeps external-open disabled. No new proxy path or auto-start is
  introduced. Logo/license live under `img/desktop/store/gods-eye-view.*`.
  Papirus and WhiteSur register `gods-eye-view` with copies of that SVG carrying
  its MIT notice; keep them synchronized with the backend preferred-icon list.
- Verify `TestGodsEyeDesktopTranslations`, bundle `--check`, and opt-in
  `TestGodsEyeDesktopBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1` and
  `AURAGO_GEV_BROWSER=1`: reviewed image on 127.0.0.1:14173, allowed frame origin
  `http://127.0.0.1:18099`. The test exercises the globe, free live data, controls,
  resizing, close/reopen and key-free setup retrieval. Real provider acceptance
  remains separate from image adapter tests with synthetic responses.

### Spaces v1 contract

- Exactly three spaces (`1`, `2`, `3`); no create/delete in v1.
- Normal windows get `spaceId` from the active space at open time; session
  restore reads stored `spaceId` (fallback space `1`).
- Space switch hides other windows (`vd-space-hidden` / `data-space-hidden`) but
  does not dispose them; minimize and space-hide stay independent.
- Desktop icons, widgets, and gadgets stay global across spaces. Wallpaper is
  per space (`appearance.wallpaper_by_space`) and falls back to
  `appearance.wallpaper`; compact viewport keeps one shared wallpaper.
- Taskbar/dock pins stay global; running window buttons and Ctrl+Tab switcher
  list only the active space.
- Fruity lists every user-facing app with `dock_visible !== false`, with pins
  first and no fixed item limit. Hidden apps appear temporarily only while
  running on the active space. Keep hover-label headroom inside `.vd-dock-scroll`
  so its vertical overflow clip cannot leave label fragments above the dock.
  The headroom is transparent to the pointer (`pointer-events: none` on
  `.vd-dock-scroll`): clicks, hover and wheel above the bar reach the window
  behind it. `.vd-dock-track` takes the pointer instead and reaches over the
  bar's `--vd-dock-bar-pad-top`/`--vd-dock-bar-pad-bottom`, so wheel scrolls the
  dock anywhere on the bar; keep those properties equal to the bar's padding.
  Verify `TestDesktopDockHeadroomPassesThePointerToWindowsBrowser`.
- `findExistingAppWindow` prefers the current space; a match in another space
  triggers `switchSpace` then focus (no duplicate window).
- Compact viewport (`isCompactViewport()`) keeps single-space behavior and hides
  the pager.

### Spaces overview contract

- UI label is **Flächenübersicht / Spaces overview** — never reuse the Mission
  Control app name.
- Exactly three columns (`1`, `2`, `3`); overview does not create spaces.
- Window cards reuse `windowPreviewMarkup()` from the taskbar thumbnail helper;
  minimized windows stay visible as dimmed cards.
- Click column background switches space; click card switches, focuses, and
  closes; drag card to another column calls `moveWindowToSpace()` and re-renders.
- Shortcuts: `Ctrl+Alt+ArrowUp` and `F3` toggle; `Ctrl+Alt+ArrowDown` closes;
  `Ctrl+Alt+ArrowLeft/Right` keep cycling spaces.
- Pager: short click switches; ~400ms hold or second click on the active space
  opens overview.
- Show Desktop uses `toggleShowDesktop()` peek/restore for visible windows on the
  active space only; peek set clears on focus or `openApp()`.
- Compact viewport disables overview and keeps legacy single-window Show Desktop.
- Snap left/right entries in the window context menu call `applyWindowSnap()`.

### Window always-on-top contract

- Normal windows can pin above other windows via the window context menu.
  Pet and SIP gadgets keep their own always-on-top settings; they are not
  windows and stay siblings above `#vd-window-layer`.
- On-top windows use Z-band `200000` inside the window layer. Focusing a
  normal window must not jump that band. `normalizeWindowZIndexes` keeps both
  bands. Gadgets stay out of this band.
- Always-on-top stays space-scoped. Hidden on other spaces. Not global.
- Session snapshot v2 stores `alwaysOnTop` additively. No version bump to 3.

### Widget config contract

- Sticky notes are individual `type: sticky-note` records. Their manager and
  context-menu deletion uses `desktop.sticky_delete` / `sticky_delete_msg` to
  explain that only this note and its content are removed; creation remains
  available. Reserve `widget_delete_permanent` for custom widget registrations.

- `builtin-printer` is hidden by default and added through the widget drawer.
  It uses the shared 320px widget width, remembers the selected configured ID in browser storage,
  polls read-only status every 30 seconds while visible, and shows progress,
  available estimated remaining time, layers, nozzle/bed temperatures and filename.
  Elegoo `TotalTicks - CurrentTicks` is seconds; absent timing is never estimated
  from progress. Text uses `desktop.widget_printer_*` in all 16 desktop locales.

- `builtin-fritzbox` (`core/widget-fritzbox-runtime.js` plus the pure SVG/format
  helpers in `core/widget-fritzbox-charts.js`) is hidden by default, uses the
  shared 320px width at 300px height and reads only
  `GET /api/desktop/fritzbox/overview?sections=...`. Pages (connection, traffic,
  devices, telephony) are a pager with `role="tablist"` dots, arrows,
  Arrow/Home/End keys, horizontal wheel/trackpad gestures and touch/pen swipe;
  the last page persists in `localStorage` key `aurago.desktop.fritzbox.page`.
  The widget card captures every pointer on `pointerdown` so it can be moved,
  therefore a mouse never starts a swipe and swipe move/up/cancel handling
  listens on `window` in the capture phase (removed in the cleanup); a swipe
  aborts when the card enters `vd-dragging` or a long press triggers. Never
  attach the swipe's `pointerup` to the viewport alone. Sections whose capability
  is off are dropped; `fritzbox_disabled` shows `widget_fritzbox_disabled_hint`
  and stops polling. Polling: connection every 5 s while visible (keeps the
  traffic history continuous on every page), devices/telephony every 60 s plus
  a targeted refresh when their page opens with data older than 20 s, system
  every 5 min; `visibilitychange` pauses, `AbortController`
  cancels in-flight requests, and `registerWidgetCleanup` releases timers,
  observer and listeners. Traffic history is a client-only ring buffer
  (`fritzMergeMonitorSamples`, max 180 samples) seeded from the router online
  monitor; no backend sampler exists. All router text (host names, caller
  names, numbers, IPs, SSIDs) renders via `textContent`; `innerHTML` receives
  only the static shell, numeric SVG markup and trusted glyphs. Compact mode
  (`is-compact`) engages below 280px via `ResizeObserver`. Strings use
  `desktop.widget_fritzbox_*` plus reused `desktop.copy`, `desktop.copied`,
  `desktop.retry`, `desktop.load_failed`, `desktop.system_info_updated` and
  the sysmon byte/uptime formatters in all 16 desktop locales.
- Fritz!Box overview errors belong to individual sections. Preserve a failed
  section across unrelated partial polls and clear it only after its own
  successful read or capability removal. Name the affected sections in the
  banner; a telephony/device failure must not mark fresh connection data stale
  or claim the router is unreachable. Request failures use a neutral data-load
  message. Verify the partial-error and recovery cases in
  `TestDesktopFritzBoxWidgetBrowser`.

- All widget cards, including sticky notes and generated iframe widgets, use
  `widgetWidth()` (320px, reduced only for a narrower workspace). Content resize
  changes height only. Stored legacy widths must not override the shared width.
  `snapWidgetPosition()` applies an 8px grid during drag and restore, with edges
  rounded inward after workspace clamping. Default stacks stay on that grid;
  drag persistence stores the displayed position and dimensions.

- Weather location lives in `widget.Config.location` (`{ lat, lon, name, country }`).
  `localStorage` key `vd-weather-location` is a one-time import only. After a
  successful POST upsert, stop using it as the source of truth.
- Auto-size persists as `widget.Config.auto_size`. Default is on when the flag
  is missing. Top-level `auto_size` is dropped by the Go `Widget` struct — do
  not add a Go field unless Config cannot round-trip.
- POST `/api/desktop/widgets` replaces the entire `config_json`. Always send a
  merged full config. PATCH stays visibility-only.
- The widget context menu owns the auto-size toggle (`desktop.widget_auto_size`).
  Readonly denies the mutation. Weather location saves use `skipReload` so the
  card does not remount.
- Weather chrome and WMO labels use `desktop.weather_*` keys in all 16 desktop
  locales. Do not hardcode English weather UI or WMO labels.
- Builtin widget catalog titles are UI-only via `widgetDisplayTitle`. Stored
  `widget.Title` stays the seed. Do not send the translated title in POST/PATCH.
- Widget chrome errors and the sysmon host label use `desktop.quickchat_error`,
  `desktop.widget_update_failed`, and `desktop.system_info_host`. Weather
  HTTP throws the sentinel `HTTP` without a status. The weather catch
  interpolates `desktop.weather_load_error` with
  `desktop.weather_network_error` only. Persist toasts for location,
  auto-size, and bounds use `desktop.widget_update_failed`. Do not dump
  `err.message` or an HTTP status there. Do not hardcode English there.
- Sysmon uptime units and weather wind speed use
  `desktop.system_info_uptime_days_hours`,
  `desktop.system_info_uptime_hours_minutes`,
  `desktop.system_info_uptime_minutes`, and `desktop.weather_wind_kmh`. Do not
  hardcode `d`/`h`/`m` or `km/h`.
- Sysmon memory, disk, and network sizes use `desktop.bytes`,
  `desktop.kib`, `desktop.mib`, `desktop.gib`, and `desktop.tib`. Do not
  hardcode `B`/`KiB`/`MiB`/`GiB`/`TiB` there. Leave the `/s` rate suffix.
- The opt-in `builtin-meshcore` widget (`core/widget-meshcore-runtime.js`)
  reads only `GET /api/meshcore/messenger/bootstrap` (conversations, status,
  enabled) and refreshes on the metadata-only `aurago:meshcore-change`
  document event plus a 30 s visibility-gated poll; all listeners and timers
  are released via `registerWidgetCleanup`. Rows open the `meshcore` app with
  a validated 64-hex `conversation_id`. A protected conversation always shows
  the lock placeholder, including when a preview string is present, and is
  never revealed; radio text renders via `textContent` only. Strings use `desktop.widget_meshcore_*` plus reused
  `desktop.meshcore_*` keys in all 16 desktop locales.
- The System Info app reuses `hours_minutes` and `minutes`, and uses
  `desktop.system_info_uptime_days_hours_minutes` when days are present.
  Sysmon stays without minutes in the days/hours form.
- System Info network totals use `desktop.system_info_network_io` with
  `{{sent}}` and `{{recv}}`. Do not hardcode English `up / down`.
- System Info history-chart dataset labels reuse `desktop.system_info_cpu`,
  `desktop.system_info_memory`, and `desktop.system_info_disk`. Gauge
  dataset labels use `desktop.system_info_used` and
  `desktop.system_info_free`. Do not hardcode English CPU/Memory/Disk or
  Used/Free there. Leave Chart legend and tooltip off.
- System Info memory, disk, and network sizes use `desktop.bytes`,
  `desktop.kib`, `desktop.mib`, `desktop.gib`, and `desktop.tib`. Do not
  hardcode `B`/`KiB`/`MiB`/`GiB`/`TiB` there. Leave File Manager and
  OpenSCAD byte formatters unchanged.
- Log Viewer file-list sizes use `desktop.bytes`, `desktop.kib`,
  `desktop.mib`, `desktop.gib`, and `desktop.tib`. Do not hardcode
  `B`/`KiB`/`MiB` there.
- Sheets search match counts use `desktop.sheets_match_count` with
  `{{current}}` and `{{total}}`. Do not hardcode English `of` there.
- Writer search match counts use `desktop.writer_match_count` with
  `{{current}}` and `{{total}}`. The search-close tooltip uses
  `desktop.close`. Do not hardcode `1/5` or `Esc` there.
- Pet fallback `aria-label` uses `desktop.pet_aria_label`. After a pet
  loads, keep `display_name` / `id`. Pet Picker scale text uses
  `desktop.pet_scale_value` with `{{value}}`. Do not hardcode
  `Desktop pet` or `1.0x` there.
- Radio station click counts use `desktop.radio_compact_thousands` and
  `desktop.radio_compact_millions` with `{{count}}`. MediaSession title
  fallback uses `desktop.app_radio`; album uses `desktop.radio_album`.
  Pass `t` into `updateMediaSession`. Radio `t` stays key-only;
  interpolate via `.replace`. Do not hardcode `K`/`M`, `Radio`, or
  `AuraGo Radio` there.
- Mission Control formatting rules live in the "Mission Control contract"
  section. Keep Noisemaker duration formatting unchanged; the Phone app formats
  its call times with `SipPhonePeople` (`duration`, `clock`).
  System World shows localized timestamps; compact uptime reuses
  `desktop.system_info_uptime_days_hours`, `desktop.system_info_uptime_hours_minutes`
  and `desktop.system_info_uptime_minutes`. Budget uses `desktop.looper_cost`;
  success rate and identity rows use `sysworld.panel.success_rate` and
  `sysworld.panel.id`. Interpolation goes through `inst.ctx.t`.
- People birthday countdowns in the sidebar, cards, list, and detail
  use `desktop.people_today`, `desktop.people_tomorrow`, and
  `desktop.people_days_until_birthday`. Do not hardcode `d` or `days`
  there.
- People KG toggle, active label, and card badge use
  `desktop.people_kg`. Do not hardcode `KG` there.
- The Virtual Computers bundle concatenates the view, controls and operations sources in that order. Keep the workspace, terminal and VNC dependencies ahead of the bundle in the module loader.
- The Virtual Computers terminal mounts xterm into `.vc-terminal-canvas`, a box without
  padding. The fit addon measures the border-box height of the terminal's direct parent
  while the terminal only receives its content box, so padding on that parent fits one row
  too many and clips the last console line. Keep the resize observer on that canvas: the
  console area can shrink while the session frame keeps its size.
- Virtual Computers duration and expiry-day labels use
  `desktop.virtual_computers_duration_*` and
  `desktop.virtual_computers_expiry_days`. Volume TTL options use
  `formatDuration` for 1/7/30 days. Do not hardcode `s`/`min`/`h`/`d`
  there. Leave `tx` as a key-only helper.
- Virtual Computers setup timers render whole seconds below a minute. Only the
  `installed` result can announce completion. Keep the notification to the
  localized outcome. Render the bounded reason from `setup.last_message` in the
  banner for failed or unhealthy runs, including after reopening.
  Verify `TestVirtualComputersRunningSetupBannerBrowser` and
  `TestVirtualComputersRepairFailureStaysVisibleBrowser`.
- Virtual Computers reports a degraded shared status on every tab when workspace
  assignment or volume retention needs repair. With agent control enabled,
  explicit `workspace_ready=false` or
  `workspace_agent_upgrade_required=true` also degrades status and blocks agent
  jobs. Older status responses without those fields keep their prior behavior.
  Keep repair operator-initiated; confirm before a repair because it stops
  running computers. Block agent job starts while setup is running, failed, or
  required for workspace compatibility. The main toolbar, Workspace request
  picker and assignment/send execution paths use the shared job guard.
  A volume-retention-only repair keeps unrelated agent jobs and temporary volume
  operations available while explaining the unavailable permanent/locked options.
  Keep the repair guidance in all sixteen Desktop locales. Verify
  `TestVirtualComputersControlCenterTranslations` and
  `TestVirtualComputersRepairDegradesAndBlocksAffectedJobsBrowser`.
- Workspace refreshes retain the agent-request textarea node, focus and selection
  while rebuilding workspace choices, including an unavailable selected workspace.
- Virtual Computers volume sizes use `desktop.bytes`, `desktop.kib`,
  `desktop.mib`, and `desktop.gib`. Do not hardcode `KB`/`MB`/`GB` there.
- The New computer dialog shows the per-machine Network choice for both Python
  and Desktop templates. When the server reports Internet capability, default
  to Internet and allow Offline; otherwise explain why only Offline is available.
  Send the explicit selection on launch and keep labels in all 16 Desktop locales.
- Looper log durations use `desktop.looper_duration_ms` and
  `desktop.looper_duration_s`. Do not hardcode `ms`/`s` there. Leave Noisemaker
  `formatDuration` unchanged.
- OpenSCAD, Homepage Studio, and the first minute of Noisemaker elapsed time use
  `desktop.noisemaker_progress_elapsed` with `{{seconds}}`. Noisemaker switches
  to the library's minutes and seconds formatter after that. Do not
  hardcode `s` there. OpenSCAD `t` stays key-only; interpolate via
  `ctx.t`.
- Looper status cost and token labels use `desktop.looper_cost`,
  `desktop.looper_cost_under`, and `desktop.looper_tokens`. Sysworld
  HUD budget reuses `desktop.looper_cost` only. Do not hardcode `$` /
  `<$0.01` / `tok` there.
- Zipper status uses `zipper.selected` and `zipper.compressed_size`.
  Zipper sizes use `desktop.bytes`, `desktop.kib`, `desktop.mib`,
  `desktop.gib`, and `desktop.tib`. The open-dialog filter uses
  `desktop.file_dialog_zip`. Do not hardcode `selected`,
  `compressed`, `ZIP Archives`, or `B`/`KiB`/`MiB` there. Zipper
  `t` stays key-only.   Pixel open-dialog filter uses
  `desktop.file_dialog_images`. Pixel save-dialog filters use
  `desktop.file_dialog_png` and `desktop.file_dialog_jpeg` (the server validates
  the actual PNG/JPEG data). WebP remains an export format. Do not hardcode `Images`,
  `PNG Image`, `JPEG Image`, or `WebP Image` there. The OpenRaster filter of the
  open and save dialogs uses `desktop.file_dialog_ora`; the Pixel save dialog lists
  it first only when the document has several layers or masks.
  Pixel `t` stays key-only. Leave File Manager and
  OpenSCAD byte formatters unchanged.
- Quick Connect SFTP status uses `desktop.qc_sftp_items`. SFTP sizes
  use `desktop.bytes`, `desktop.kib`, `desktop.mib`, `desktop.gib`,
  and `desktop.tib`. Do not hardcode `items` or `B`/`KiB`/`MiB`/`GiB`
  there.
- Quick Connect SFTP navigation uses one `createSFTPNavigator` per open panel
  (`quickconnect-sftp-navigator.js`, bundled before `menus-and-routing.js`). A newer listing aborts the
  older request, the shown path changes only after a successful listing, rows carry their absolute
  `data-path` for every action, and closing the panel or window disposes the navigator. Verify with
  `npm run test:ui-regressions`.
- The Files tab is `quickconnect-files-panel.js`, uploads are `quickconnect-upload-queue.js`; the launchpad only creates them and calls `open`/`close`/`dispose`. SFTP copy and move pick their destination with the central save dialog over an absolute SFTP source of the panel's root (`chooseDestination`, `remember: false`) and send the dialog's `overwrite`, so it asks only once. Keep `nav.dialogController` aborted on dispose, as `quickconnect-sftp-navigator.js` does.
- The upload queue belongs to the window: closing the panel or switching the session never aborts it. Its dialogs pass `keepOnSessionSwitch`. It sets `win.beforeClose` and, because logout refuses a close guard without one, also registers a session action; keep the two together. A listing on screen stays when opening another folder fails; only access-wide errors replace it.
- `quickconnect-serial.js` owns the serial session controller: profiles, bounded
  in-memory RX/TX capture, ANSI/hex display and the browser/host connection
  lifecycle. `quickconnect-serial-model.js` (profile schema, hex codec, error
  keys), `-views.js` (markup) and `-transport.js` (control signals, teardown)
  precede it in `desktopMainParts`, all before the Quick Connect shell. Serial
  tests load the parts in that order through `readQuickConnectSerialSources`.
  Profiles use the versioned `quick_connect.serial_profiles` setting;
  payload bytes never reach logs, persistence or an LLM. See
  `documentation/quick-connect-serial.md` and `internal/desktop/AGENTS.md`.
- Quick Connect has one active connection per window. Serial, SSH and VNC switches
  invalidate old callbacks before cleanup; the Files tab serves SSH and RDP devices. Cancel
  pending device choices and close late opens after policy/auth/window disposal.
  Browser serial requires a trusted user gesture and always uses the browser's
  picker. No automatic reconnect. Embedded apps deny `serial` in their frame policy.
- Quick Connect requests `devices?quick_connect=1` and lists only explicit
  `ssh`/`vnc`/`rdp` entries with the server's `quick_connect: true` eligibility flag;
  device types and stored protocol flags alone never prove remote access.
  Unconfigured legacy discovery rows need a protocol greeting; configured offline
  connections remain listed. An explicit `device_id` launch may retain an
  ineligible target with connection disabled, including its direct-click path.
  Keep the synthetic AuraGo host and serial
  profiles. Verify `TestDesktopQuickConnectOnlyListsRemoteDevicesBrowser` in both themes.
- Keep serial writes ordered, capture and render queues bounded, initial DTR/RTS
  off, and clear Break after 250 ms including cleanup races. Device traffic never
  counts as user activity. Verify `TestQuickConnectSerialTranslations`, serial
  browser tests, existing Quick Connect/SFTP checks and both themes at narrow and
  wide window sizes. USB adapter acceptance is a separate hardware check.
- A missing serial grant never reads like a missing adapter. The host port list
  replaces its entries with `desktop.qc_serial_grant_disabled` naming the
  `virtual_desktop.serial_host_enabled` or
  `virtual_desktop.serial_browser_enabled` switch; the profile diagnostic and
  the editor status carry the same text, and a read-only desktop keeps its own
  message. `grantStatus(source)` owns that distinction, `portOptionsMarkup`
  takes the resulting text as its last argument and the policy event repaints
  the list and the port control without discarding an unsaved profile draft.
  Keep all sixteen `desktop.qc_serial_grant_disabled` translations aligned.
- Quick Connect synthetic AuraGo host uses `desktop.qc_aurago_host`
  and `desktop.qc_aurago_host_description`. Detect the host by
  `id === '__aurago-host__'`, matching IP, or the English sentinel
  `aurago host`. Do not hardcode `AuraGo Host` or
  `Current AuraGo web host` there. Shared `t(k, p)` interpolates
  `{{name}}`; call these keys without a second argument.
- Calculator backspace labels use `desktop.calc_back`. Do not hardcode
  English `Back` there.
- Calculator display maps the parser sentinel `Invalid expression` to
  `desktop.calc_invalid_expression`. Do not change the throw messages.
- Shell new-file and new-folder prompt defaults use
  `desktop.new_file_default` and `desktop.new_folder`. Do not hardcode
  `untitled.txt` or `New Folder` in those prompts. Leave editor path
  fallbacks as `untitled.txt`.
- File Manager new-file template labels use `desktop.fm.new_file_kind_*`
  and `desktop.fm.new_file_template_label`. ZIP/rename success toasts use
  `desktop.fm.zip_created`, `desktop.fm.zip_extracted`, and
  `desktop.fm.batch_rename_success`. Preview and Quick Look chrome use
  `desktop.fm.preview_loading`, `desktop.fm.preview_unavailable`,
  `desktop.fm.quick_look_close`, and `desktop.fm.quick_look_error`.   The new-folder
  prompt default uses `desktop.fm.new_folder`. The new-file prompt and
  template filename default use `desktop.new_file_default`. Do not
  hardcode `new-file.txt` there.
- `renderAppError` shows `desktop.app_error_title` plus `err.message` or
  `desktop.app_error_fallback`. Do not hardcode English `Error` there.
- Calendar, Todo, and Gallery empty-state load failures use
  `desktop.load_failed`. Do not dump raw `err.message` there.
- Quick Connect device-list, generated-app host, and People content
  empty-state load failures reuse `desktop.load_failed`. Do not dump
  raw `err.message` there. People `t` takes `(context, key)`.
- `quickconnect-console.js` (bundled before `quickconnect-sftp-navigator.js`)
  holds the console helpers: `statusBarMarkup`/`createStatusBar` (state, protocol,
  target, session timer, terminal size), `bootMarkup`, the phosphor switch
  (`wirePhosphor`, `readPhosphor`, `writePhosphor`), `quickConnectTerminalTheme`,
  `openDialog` (role, labelled title, focus in, Tab trap, Escape) and list keys
  (`wireKeyboard`, `wireTabs`). `renderQuickConnect` in
  `quickconnect-launchpad-chat.js` owns the session state and calls them. The
  module holds no session state; its module-level values are the phosphor choice
  (kept for re-renders when localStorage is blocked) and a dialog id counter. The
  launchpad file is on the line-budget list (`ui/desktop_js_line_budget_test.go`),
  so pure helpers belong in the console module.
- Quick Connect module roles (all bundled inside the Desktop shell IIFE):
  - `quickconnect-console.js` also owns the device list visibility (`createListView`),
    the end screen (`endScreen`), notices (`createNotifier`, role `status`, closed by a
    click) and the field errors of the server dialog (`aria-invalid`, focus on the
    first invalid field). The stylesheet alone decides the stacked layout through
    `--qc-layout` on `.vd-quick-connect`; the scripts read that value and never a width.
    The number 600 lives only in the stylesheet. In the stacked layout the covered
    session is `inert` and keeps its size.
  - `quickconnect-login.js` (`QuickConnectLogin`, after the console) owns the sign-in
    dialog (`prompt`), turns an `auth_prompt` message into it (`answerServer`) and maps
    SSH error and end codes to text (`errorText`). `QuickConnectRDP.promptPassword` is a
    thin call of `prompt`. Server texts (name, instruction, prompt labels) go through
    `cleanTerminalText` and are set as text in their own elements under a label that
    names the remote side; AuraGo's own sentence is a separate element. Answers live
    only in the inputs and the returned array.
  - `quickconnect-rdp.js` hands user, domain and password to IronRDP only through
    `backend.credentialsCallback`. Since 0.9.0 the client ignores `withUsername`,
    `withPassword` and `withServerDomain` and refuses every NLA connection without the
    callback. After changes to sign-in or IronRDP, run `TestDesktopQuickConnectRDPSignInBrowser`
    for domain and local accounts and `TestDesktopQuickConnectRDPPasswordRetryBrowser`
    for rejected attempts and reconnect through the Desktop shell.
  - **Use a different password** defaults to a single attempt. Only offer the
    update checkbox for a linked login whose password the ticket released.
    After explicit opt-in, wait for IronRDP's `connected` event, recheck the device
    and login revision and use the credential PUT through Desktop integrations.
    The change affects every device sharing that login. A save error leaves the
    session running. Verify `TestDesktopQuickConnectRDPPasswordUpdateBrowser`
    and server `TestRDPTicketAfterQuickConnectPasswordUpdate`.
  - `quickconnect-terminal.js` (`QuickConnectTerminal.attach`) owns the context menu,
    the find bar, the keys, the clipboard and the text size of the SSH and serial
    terminals. Ctrl+C interrupts unless text is selected; F5 and Ctrl+N are never
    taken, they belong to the remote program. `dispose` removes every listener and
    element; the owner disposes xterm.
  - The serial modules (`quickconnect-serial*.js`) never name the other Quick Connect
    modules. They take optional hooks from the launchpad: `isViewShown()` and
    `onTerminal(term, mount)`, which returns the dispose function of the terminal
    module.
  - Server text (device, SSH and RDP messages) is shown as text only, never as markup,
    and the server's detail stays a separate dim line (`desktop.qc_error_detail`).
- Quick Connect session status has one writer: `setSessionStatus({ state,
  protocol, deviceId, target, name })` in `renderQuickConnect`. Never write the
  status bar, `.vd-qc-session-name` or a row's `.active`/`data-conn` anywhere else.
  States are `idle`, `connecting`, `connected`, `disconnected`, `error`. SSH
  (`connectSSH`) sets `connecting` at start, `connected` on the first binary frame,
  `error` on a JSON `error` message or `ws.onerror`, and `disconnected` in
  `ws.onclose` unless the state is already `error`. VNC mirrors the four states
  of `setVNCStatus` while it is the connected protocol. Serial reports through the
  optional `onStatus(kind, message, info)` of `QuickConnectSerial.create`: `ready`
  maps to `idle`, the other kinds pass through, the protocol label is
  `desktop.qc_serial_filter` and the target is the profile name. `idle` comes from
  `closeRemoteSession`. The timer runs only in `connected`; window cleanup
  disposes it.
- `renderDeviceList` emits `.active` and `data-conn` on every `.vd-qc-device` from
  the session state, so the highlight survives search, filter and reload. The
  session's row is `.active` while the state is not `idle`, with `data-conn` set to
  the state (`disconnected` shows as `idle`). All other rows are `data-conn="idle"`.
- Quick Connect keyboard model: `wireKeyboard` on the app root maps `/` to the
  search field unless focus is in an input, textarea, select or contenteditable
  (xterm's helper textarea counts). A hidden device list is shown first (`revealList`). In the search field ArrowDown focuses the first
  visible row (first serial profile under the serial filter), Enter connects the
  first device row and Escape clears a non-empty query. Rows move with arrows, Home
  and End; ArrowUp on the first row returns to the search field. Tabs move with
  ArrowLeft and ArrowRight. Every Quick Connect dialog opens through
  `QuickConnectConsole.openDialog`, which keeps focus in the dialog and returns
  it to the opener on the `release()` it returns. Call `release()` before
  removing the overlay. In the server dialog, Enter in a single-line input (not the
  file input, a checkbox or the textarea) clicks save, and auto-repeat
  (`event.repeat`) is ignored. The save button is disabled while the request runs
  and enabled again only after an error. `/` does nothing while a dialog is open:
  the root key handler returns for targets inside `.vd-qc-modal-overlay`.
- Phosphor switch: `[data-qc-phosphor-toggle]` cycles auto, green, amber, ice and
  sets `data-qc-phosphor` on `.vd-quick-connect`. The choice is stored in
  localStorage under `aurago.quickConnect.phosphor`; invalid values read as
  `auto`. A change calls `refreshTerminalThemes`, which updates the open SSH
  terminal and `serialTerminal.refreshTheme()`.
- xterm colours come from the `--qc-term-bg`, `--qc-term-fg`, `--qc-term-cursor` and
  `--qc-term-selection` custom properties through `quickConnectTerminalTheme(root)`.
  It resolves them to concrete colours with a probe element and a 1x1 canvas, so
  `oklch()` and `color-mix()` values work, and it falls back to the built-in colours
  on failure. Change terminal colours in the stylesheet, not in JS. The ANSI palette
  is `ANSI_PALETTE` in `quickconnect-console.js`.
- The serial modules (`quickconnect-serial*.js`) must keep working without
  `quickconnect-console.js`: they must not reference `QuickConnectConsole`. The
  serial browser fixtures load only those files. `onStatus` and `terminalTheme` are
  optional options; without `terminalTheme` the serial terminal keeps its own
  default theme. `refreshTheme()` re-reads the theme from that option.
- Text that Quick Connect itself writes into the SSH xterm from device data or
  server messages passes through `QuickConnectConsole.cleanTerminalText`: the
  connecting line, the JSON `error` and `disconnected` messages, and the host-key
  prompt fields (`host`, `key_type`, `fingerprint`). It strips C0 and C1 control
  characters (0x00-0x1F, 0x7F, 0x80-0x9F), so tabs and newlines go too and server
  text cannot carry escape sequences. The binary WebSocket stream is written
  unfiltered. Pass any new device or server text through the same helper before
  `term.write`.
- Quick Connect stylesheet scoping: every rule in
  `ui/css/desktop-app-quick-connect.css` is scoped under `.vd-quick-connect`, or
  under `.vd-qc-window .vd-quick-connect` where it overrides a shared class; the
  container rule `.vd-qc-window` is the only exception. Agent Chat (`ui/js/desktop/apps/agent-chat.js`) reuses
  `vd-qc-modal-overlay`, `vd-qc-confirm*` and `vd-qc-btn*` with its own rules in
  `ui/css/desktop-app-chat.css`. For the same reason the shell's bridge entries and
  icon rules for those classes in `ui/css/desktop-app-common.css`,
  `ui/css/desktop-icons.css` and `ui/css/desktop-windows.css` stay; inside the app,
  the deck overrides them with the `.vd-qc-window .vd-quick-connect` prefix. Do
  not make a rule for these classes unscoped.
- Skin guards: desktop skins carry element rules that reach into app content (`kbd`
  colour, `:focus-visible` outlines, scrollbars, `::selection`, input font size and
  icon rendering). The block headed "Skin guards: desktop skins must not reach into
  the deck" at the end of `ui/css/desktop-app-quick-connect.css` sets these itself
  with doubled classes (`.vd-qc-window.vd-qc-window .vd-quick-connect.vd-quick-connect`)
  for higher specificity. `!important` is used only where a skin uses it. A new
  element type inside the deck needs the same check: grep the skin files
  (`ui/css/desktop-theme-*.css`) for its tag or class and add a guard to that block
  when a skin styles it.
- Editor fallback file-list empty-state load failures reuse
  `desktop.load_failed`. Do not dump raw `err.message` there.
- Webamp unsupported-browser errors use
  `desktop.winamp_unsupported`. `notifyError` maps the English
  sentinel `Webamp is not supported in this browser.` and the
  localized throw; other load failures reuse
  `desktop.load_failed`. Do not dump raw `err.message` there.
  Leave the Webamp skin unchanged.
- Widget-frame and standalone-widget empty-state load failures reuse
  `desktop.load_failed`. Standalone Webamp notifications map the
  same unsupported sentinel and reuse `desktop.load_failed` for
  other load failures. Do not dump raw `err.message` there.
- Missing Agent Chat / Live Speech renderers use
  `desktop.app_error_renderer_missing` with `{{app}}`. Do not hardcode
  English "renderer is not loaded" strings.
- Agent Chat and Live Speech missing-host throws reuse
  `desktop.load_failed`. `renderAppError` may show that localized
  message. Do not hardcode English `Desktop chat window content is
  not available` or `Live Speech window content is not available`.
  Agent Chat uses `desktopText(key)` with no second argument. Live
  Speech `text` stays `(key, fallback)`; call this key without a
  fallback.
- Agent Chat generic request errors use `desktop.chat_request_failed`.
  Homepage Studio chat-stream failures reuse the same key, including
  the missing stream-parser throw. Chat live-stream fallbacks use
  `desktop.chat_live_stream`. Unknown document-format badges use
  `desktop.chat_document_format_unknown`. Do not hardcode English
  `Request failed`, `Chat stream parser not loaded`, `Live stream`,
  or `FILE` there.
- Viewer missing-markdown-it errors show `viewer.error` only. Do
  not hardcode English `markdown-it not loaded` there.
- Pixel image-decode failures throw `pixel.error_load`. Pixel `t`
  stays key-only. Do not hardcode English `Failed to load image`.
- Teevee catalog timeouts and HTTP failures show
  `desktop.teevee_catalog_error`. `fetchJSON` throws the sentinel
  `iptv-org HTTP` without a status and must not call `t()` (it is
  module-level). `loadCatalog` must not dump `err.message`. Call
  Teevee `t(key)` with no second argument. Do not hardcode English
  `Catalog request timed out` or `iptv-org HTTP ` plus a status.
  Leave playback `formatPlaybackError`.
- Viewer 3D missing-STLLoader errors throw and map to
  `viewer.error`. Map the English sentinel
  `Three.js STLLoader is unavailable`. Other init failures may
  still use `viewer.error` plus `err.message`.
- Game Maker missing-modals throws use
  `game_maker.modules_load_failed` via `state.context.t(key)` with
  no placeholder map. Do not change `fail()` itself. Do not
  hardcode English `Game Maker Studio modules failed to load`.
- Radio catalog HTTP throws the sentinel `Radio Browser HTTP`
  without a status. `loadActive` and `searchStations` show
  `desktop.radio_catalog_error`. Playback `play()` shows
  `desktop.radio_error` only, including the player toggle.
  Radio `t` stays key-only. Do not dump `err.message` in those
  catalog catches or the play catches.
- People save/delete notifies and Notes `notifyError` use
  `desktop.request_failed`. Keep Notes rename conflicts on
  `desktop.notes_rename_exists` via `notesCode`. People uses
  `t(context, key)`. Notes uses `state.t(key)` with no fallback
  string. Do not dump `err.message` there except the rename
  conflict.
- Pet Picker load, activate, settings, and import notifies use
  `desktop.request_failed`. Call Pet `t(key)` with no fallback
  string as the second argument. Leave `desktop.pet_import_invalid`
  for a bad ZIP name. Leave `pet-runtime.js` setting toasts.
- Viewer and Sheets missing print-frame errors use
  `desktop.print_failed`. Viewer still prefixes `viewer.error`
  plus the throw message. Sheets notifies and returns.
  Call `t(key)` with no fallback string. Do not hardcode English
  `print frame unavailable`.
- Notes, Writer, Sheets and Viewer share `AuraDesktopPrint` from
  `core/print-runtime.js`. Set iframe sandbox before insertion to
  `allow-same-origin allow-modals`, never allow scripts; only the parent prints.
  `documentTitle` names a job: it goes on the frame's document and, while the job is open, on
  the page itself, because browsers take the proposed PDF file name from one of the two.
  Preserve sanitization, await fonts/images, bind the frame to its owner signal,
  and translate timeout errors at the caller. Browser regression:
  `TestDesktopPrintSandboxBrowser`.
- Store container-app frame errors, terminal-preview frame errors,
  store start toasts, and external-open notifications reuse
  `desktop.load_failed`. Do not dump raw `err.message` there.
- Generated-app iframe title fallback uses
  `desktop.embed_frame_title`. Host SDK error fallback uses
  `desktop.embed_bridge_failed`. Do not hardcode English
  `Aura Desktop app` or `Desktop bridge request failed` there.
  Leave `aura-desktop-sdk.js` last-resort English when the parent
  sends no error text.
- Store terminal-preview module load and in-preview stylesheet/script
  loads use `desktop.store_terminal_load_failed`. Wrap AuraLazyAssets
  and the fallback `onerror` so the asset URL does not leak. Call
  `t(key)` with no second argument. Leave
  `desktop.store_terminal_module_unavailable` for a loaded module
  without `render`.
- Host clipboard throws use `desktop.clipboard_read_unavailable` and
  `desktop.clipboard_write_unavailable`. Do not hardcode English
  `Clipboard read/write is not available` there. Leave other SDK
  throws and `aura-desktop-sdk.js` last-resort English unchanged.
- Chess result-modal fallbacks use `desktop.chess_new_game` and
  `desktop.ok`. Pass `t` into `createChessFx`. Callers may still
  pass localized labels. Do not hardcode English `New game` or
  `OK` there.
- Chess opponent-move toasts and status use
  `desktop.chess_agent_unavailable`, `desktop.chess_agent_no_move`,
  `desktop.chess_engine_unavailable`, `desktop.chess_engine_no_move`,
  `desktop.chess_engine_worker_failed`, `desktop.chess_engine_timeout`,
  `desktop.chess_engine_illegal`, `desktop.chess_opponent_illegal`,
  or `desktop.chess_move_failed`. Map `chessCode` or known English
  sentinels. Do not show raw Stockfish, worker, HTTP, or
  `err.message` text there.
- Chess vendor-load status uses `desktop.chess_load_failed`.
  Do not show raw vendor `err.message` there. Leave the hint
  path and opponent-error mapper unchanged. The missing-template
  HTML fallback reuses the same key via `ctx.t` and `ctx.esc`.
  Do not hardcode English `Chess UI failed to load.` there.
- Chess player plates and the keyboard legend use `desktop.chess_you`,
  `desktop.chess_skin_marble`, `desktop.chess_skin_slate` and
  `desktop.chess_shortcuts` in all sixteen locales; the engine plate composes
  `desktop.chess_opponent_computer` and `desktop.chess_strength`, local play
  the colour names. Clock digits, coordinates and material leads are numbers.
- Homepage Studio local webhost name fallback uses
  `homepage_studio.default_name`. Do not hardcode English `Homepage`
  there.

### Trash restore contract

- Restore is File Manager only. The desktop trash icon keeps Open, Empty, and
  Properties — never a Restore action (no single target).
- Restore only moves paths under `trash/…` through the batch `/api/desktop/trash`
  operation. Ordinary legacy entries restore to `Desktop/<name>`. Notes under
  `Trash/Notes/<uuid>/<subpath>` restore to `Documents/Notes/<subpath>`.
  No origin is guessed for legacy ordinary entries. Conflicts require the shared
  Replace / Keep copy / Cancel dialog; replacement rechecks the observed version.
- Trash drops from desktop icons and File Manager preflight the entire selection
  server-side before moving the first entry; Notes roots and ancestors are protected.
- Readonly denies restore and empty-trash mutations. Delete inside Trash stays
  a permanent DELETE.
- Shell callbacks `restoreFromTrash` and `emptyTrash` are injected from
  `menus-and-routing.js`. Empty Trash in the File Manager empty-folder menu
  calls that callback; do not reimplement emptying in the File Manager.

### Gallery contract

- Keep both Gallery tab names visible in tiny windows, including with empty counts.
  The selected tab is the single Tab stop. Left, Right, Home and End move focus
  and selection together without scrolling the desktop.
- The Gallery is a lazy app. `module-loader.js` `DESKTOP_APP_ASSETS.gallery`
  loads `/css/desktop-app-gallery.css` and, in this order,
  `gallery-library.js` (`window.GalleryLibrary`: item model, tab filtering, detail rows, prefs
  `aurago.desktop.gallery.v1`, `TILE_SIZES`, `countLabel`, `kindLabel`), `gallery-view.js`
  (`window.GalleryView`: shell/card/section/info HTML), `gallery-wallpaper.js`
  (`window.GalleryWallpaper`: "set as desktop background" menu item and
  action), `gallery-menus.js`
  (`window.GalleryMenus`), `gallery-lightbox.js` (`window.GalleryLightbox`)
  and `gallery.js` (`window.GalleryApp.render(host, windowId, ctx)` /
  `dispose(windowId)`). Keep every module below the desktop JS line budget.
- `planning-gallery-music.js` only delegates: `renderGallery` builds the ctx via
  `galleryAppContext(context)` (`t`, `esc`, `api`, `iconMarkup`, `fmtBytes`,
  `notify`, `mediaPreviewURL`, `mediaDownloadURL`, `mediaPreviewKind`,
  `readonly`, `pageSize`, `animationsEnabled`, window-menu and context-menu
  callbacks, `confirmDialog`, `promptDialog`, `settingBool`, `desktopSound`,
  `openApp`, `downloadMediaPath`, `afterFileChange`, and the shell's
  `saveDesktopWallpaper`). `openMediaLightbox` is
  the shared image/video/audio viewer; `openMediaPreview` in
  `editor-filemenu.js` routes media there and keeps `openLegacyMediaPreview`
  for documents/iframes.
- Every window-menu and context-menu item must carry a stable `id` (`open`,
  `download`, `sort-<sort>`, `tab-photos`, ...). `normalizeWindowMenuItems`
  derives action keys from `id`, so items without one collide. Context menus
  do not render `checked`; `withCheckIcons` mirrors the checked state into the
  `check`/`square` icon.
- The image context menu offers `set-wallpaper` for a single image only and
  disables it on a read-only Desktop. It writes `file:<desktop path>` through
  `saveDesktopWallpaper`, so photos keep their `Photos/…` mount path and the
  backend resolves that mount as the wallpaper read root; a localized toast
  confirms the change. Verify `TestDesktopGalleryWallpaperContextMenuBrowser`
  and `TestCustomWallpaperReadsGalleryMediaMount`.
- Interaction: plain click opens the lightbox, Ctrl/Cmd-click, Shift-click,
  the tile checkbox or selection mode select; arrow keys/Home/End navigate,
  Space toggles, Enter opens, Delete deletes, Ctrl/Cmd-A selects, Escape clears.
  Lightbox (image viewer): arrow keys/PageUp/PageDown/Home/End navigate,
  `+`/`-`/`0`/`1` zoom, `R`/`Shift+R` rotate, `F` in lower case flips,
  `Shift+F` toggles fullscreen, `C` copies the image, `I` info, `D` download,
  `F2` rename, Delete deletes, Space toggles the slideshow, Escape closes;
  the bottom dock offers zoom, rotate, flip, fullscreen, copy and Edit in
  Pixel for images; the header keeps the prominent Edit in Pixel action.
  Chrome auto-hides via `is-idle`, and backdrop clicks within 450 ms of
  opening are ignored (tile double-click).
- Lightbox zoom, 1:1 and pan use untransformed fractional image layout dimensions; swap axes
  exactly once for 90°/270° rotation. Flipping preserves screen-axis dragging;
  resize reclamps pan. The zoom limit permits at least native size even beyond 8×
  fit; preserve exact 1:1 at fractional layout sizes. Verify `TestDesktopGalleryPanUsesLayoutSizeBrowser`.
  Cached and asynchronous image loads publish natural dimensions through the same handler.
- Readonly omits rename/delete controls and shows the readonly hint instead of
  rendering disabled buttons. There is no upload because media mounts are
  server-side read-only.
- `gallery-metadata.js` loads after `gallery-library.js` and before the view.
  Descriptions/tags use the media registry via `/api/desktop/gallery/metadata`;
  category keyword rules use the validated `gallery.categories` Desktop setting.
  Keep optimistic version checks, rooted image reads, admin-only explicit vision,
  vision budget accounting and Desktop revocation gates. Analyze all snapshots
  the complete Photos library (not the filtered grid), warns above 20 photos,
  runs sequentially and cancels on Stop/disposal/revocation. Preserve prompts,
  source tags and unsaved editor drafts. Verify `TestGalleryMetadataBrowser`,
  `TestDesktopGallery*`, `TestGallery*` and all 16 locales.
- Width/height/duration are derived client-side from loaded `<img>`/`<video>`
  elements; `FileEntry` carries none. Live refresh listens to `desktop_changed`
  SSE payload paths, polls every 45 s and reloads on `visibilitychange`.
- Count strings use the `_one` singular convention through
  `GalleryLibrary.countLabel(t, key, count, vars)`:
  `desktop.gallery_item_count(_one)`, `desktop.gallery_status_summary(_one)`
  with `{{size}}`, `desktop.gallery_status_results(_one)` and
  `desktop.gallery_delete_failed(_one)`. Keep all `desktop.gallery_*` keys in
  every `ui/lang/desktop/*.json`.
- The `.vd-lightbox-close` rules in `css/desktop-modals.css` and the Fruity
  override in `css/desktop-base.css` belong to the chat image viewer and stay
  scoped to `.vd-lightbox-content`. The Gallery header reuses the button class
  in `.vd-lightbox-actions`; unscoped, the rule lifts it out of the row and
  clips it at the viewport edge. Verify
  `TestDesktopGalleryLightboxCloseStaysInsideTheHeaderRow` and
  `TestDesktopGalleryLightboxCloseButtonStaysInTheHeaderRowBrowser`.
- `.vd-gallery [hidden]` / `.vd-lightbox [hidden]` force `display: none`
  because author display rules otherwise beat the UA hidden default. Broken
  tiles (`.is-broken`) hide media, play glyph and badge.
- Verify with `go test ./ui -run 'Gallery|WindowMenu|ContextMenu'` and
  `go test ./internal/desktop -run RecursiveCacheInvalidated` (recursive list
  cache invalidation after desktop mutations). See
  `documentation/desktop-gallery.md` for the user-facing description.

### Video Studio contract

- Distinguish confirmed generation failures (including provider HTTP status when known) from terminal `external_status_unknown` tasks in both the task button and list.
- The AI tab and clip dialog share a localized warning above the prompt about possible extra charges. Show each unresolved generation's ID, last AuraGo read time and GET-only refresh, including after local Stop tracking hides the task. This refresh reads AuraGo's saved record without contacting the provider or starting a generation.
- Update both warnings in place. Preserve each draft and return focus within the same form after a row disappears. When removing a focused task-list row, prefer a visible remaining action or the list opener. Background updates must preserve dialog focus.
- Different job reads may overlap. Only the newest request for each job may update its state or timestamp, including when a full task-list request races an individual refresh. Verify parallel checks, local Stop tracking, both focus paths, correct warning removal and absence of generation POSTs in `TestDesktopVideoStudioBrowser`.
- Go-to-timecode validation keeps the modal and typed value open on invalid input, marks the field invalid, and shows its correction hint inline. A valid timecode seeks and closes the modal. Verify with `TestDesktopVideoStudioBrowser`.

- Video Studio is a lazy app. Load the styles `desktop-app-video-studio.css` (roles, header, frame, dialogs), then its
  `-controls`, `-library`, `-stage`, `-inspector`, `-timeline`, `-colour`, `-export`, `-plan`, `-start` and `-phone`
  sheets and `desktop-stickers.css`, then `shared/sticker-catalog.js`, `shared/sticker-library.js` and 60
  `video-studio-*` scripts (62 in all) in this order:
  - models, painters, timeline: `-icons`, `-time`, `-effects` (registry mirror, shared math), `-picture`, `-anim`,
    `-scope-math`, `-media`, `-gl` (WebGL2 helper), `-shaders`, `-compositor` (GL painter), `-painter2d`, `-preview`,
    `-timeline` (gestures), `-ruler`, `-edit`, `-keyframe-edit`, `-navigation`, `-source-edit`, `-folders`, `-inspector`,
    `-colorwheel`;
  - shell and controls: `-core` (requests, model, history, saving, conflicts, drafts, hooks), `-workspace` (workspaces,
    view state, panels, splitters, popovers, `inert`), `-tips`, `-rows` (value rows), `-fields` (inspector fields);
  - regions and commands: `-library`, `-effects-library`, `-artwork` (titles, stickers), `-jobs` (jobs, refresh, dialog
    frame, export queue, AI and voiceover dialogs), `-export`, `-stage` (viewer, transform box, crop), `-mask`,
    `-editing` (selection, clipboard, tools, edit keys), `-keyframes`, `-inspector-effects`, `-source`, `-tracks`,
    `-markers`, `-transport`, `-jog`, `-rangerender`, `-scopes`, `-grade` (colour deck, scope panel), `-colour` (looks,
    filmstrip, split picture), `-clip-canvas` (`P.TL`, the drawing side of the timeline), `-clip-handles` (fades, volume
    line), `-meter`, `-derive` (reverse, freeze frame and export frame as server jobs; the edit is applied by the
    `onSucceeded` hook of `createJob`/`pollJob`; always directly before `-projects`), `-projects` (settings, versions,
    copies), `-mediabin`, `-menus`, `-start`, `-palette` (command search), `-phone`, `-plan-board`, `-plan`, `-layout`
    (skeleton), `-header` (title bar, lookups, widths, places of the popovers), and `video-studio.js` last.

  The same order stands in `module-loader.js`, both browser fixtures and `TestVideoStudioNavigationLoadOrder`; lists only
  get insertions. The parts share `window.VideoStudioParts` (`P`): each registers its functions with
  `Object.assign(P, …)` and calls the others through call-time wrappers, so every file stays below the 1100-line budget;
  the shell exposes `VideoStudioApp.render(host, id, ctx)` and `dispose(id)`. The preview owns its media elements and
  shared frame clock and creates only `<video>`/`<audio>`/`Image` (the node test asserts it); dispose stops local
  playback, timers, uploads (XHR), thumbnail extraction and requests but does not cancel server-owned jobs.
- Shell contract:
  - Regions register themselves: `P.regions.<name> = { ws, markup(s, label), mount(s), render(s) }`, every member
    optional. `-layout.js` provides the hosts `[data-region]`; `data-ws` lists the workspaces that show an element.
  - Handler lists `P.onClick`, `onInput`, `onChange`, `onKeyFirst` and `onKey`: an entry returns `true` when it handled
    the event and stops the rest. Hooks: `onFrame(s, frame, playing)`, `onPlay(s, playing)`, `onPaint(s)`,
    `onWorkspace(s, next, previous)`, `onSelection(s)`, `onLayout(s)`, `onJobs(s)`, `onScopeFrame(s, frame)`,
    `onProject(s)`, `onDispose(s)`. Register with `(P.onX = P.onX || []).push(fn)`; the lists are global, `s` is per window.
  - Workspaces `start`, `plan`, `edit`, `colour`, `export` (`s.workspace`, `data-mode` on `.vs-app`). Change them only
    through `P.setWorkspace(s, name)`, which returns `false` when refused (a running drag or field gesture, no project,
    plan not offered, export disabled). It closes floating layers and ends crop mode, the source monitor and (except
    towards `colour`) mask mode; project, playhead and loaded media stay.
  - Per-viewer choices live in `s.view` (`P.readView`, `P.saveView`; localStorage `aurago.videoStudio.view`, each damaged
    field falls back alone) and never in the project.
  - `P.whenFree(s, region, fn)` delays a rebuild while the pointer is pressed inside that region.
  - Value gestures run through `P.gesture(s)`: `live(fn)` changes the project, `commit()` makes one undo step and saves,
    `cancel()` restores; nothing saves in between. `P.rows` turns sliders and number fields into values that are dragged,
    typed, stepped with arrows and reset with double-click or Delete; the native control keeps the value.
  - `P.commands` feeds the command search (Ctrl/Cmd+K, `P.palette`): `{ id, label: [key, English], ws, keys, enabled(s),
    run(s) }`; `enabled` returns `true`, `false` or a reason `[key, English]`. A later entry with the same id wins.
  - Styles: chrome colours come from `--vd-mat-*` through the `--vs-*` roles in `desktop-app-video-studio.css`, without
    `[data-theme]` selectors; picture areas stay neutral dark. The frame uses `overflow: clip`, never `hidden`, and every
    container query names its container.
  - Checks: `go test ./ui -run 'TestVideoStudio(ShellContractInNode|FrameNeverScrolls|ControlValues|TooltipKeys|MenuIndexes|CommandSearch|ClipHandles)' -count=1`.
- Editing (phase 1a): `VideoStudioEdit` (`video-studio-edit.js`, DOM-free) changes a project in place and
  returns `true` or a reason (`locked`, `media`, `bounds`, `nothing`, `limit`, `kind`, `transition`); the app
  runs operations through `applyEdit` (one `mutate` undo step; a reason shows an info toast). Overwrite is the
  default drop and move, Ctrl inserts; locked tracks never change; ripple delete closes only time that is empty
  on every affected track. The multi-selection is `selectionSet` + `selectionPrimary` and counts only while the
  primary equals `selectedClipId` (code that sets `selectedClipId` directly collapses it); `mutate` restores
  both. Tools V/T/B: the trim tool rolls at a cut (Shift: ripple), ripples a free edge and slips the body
  (Alt: slides); the blade cuts one track (Shift: all unlocked). Context menus use `openMenu` in
  `video-studio-menus.js` (`role="menu"`, arrows, Home/End, Escape returns focus). Node checks:
  `go test ./ui -run TestVideoStudioEdit`.
- Clips and derived media (phase 1b): link groups are the clips with one `link` id (`linkGroup`, `withLinks`,
  `linkedEdges`; edges on the same frame belong together, Alt unlinks). Speed changes go through `setSpeed` only;
  stills keep speed 1. Every split (blade, overwrite, insert) follows the blade rule: right parts split off one group
  at one frame share a new link id, a lone right part is unlinked, so no split grows a group; `finish` (reason `link`)
  and `validTimeline` refuse a group above `MAX_LINK_CLIPS` (16, Go's `MaxLinkClips`). A linked blade or split cuts a
  group whole or not at all (`transition`). Paste remaps link ids and clears `audio_detached` on a video copy pasted
  without its audio clip; `canReattach`/`reattachAudio` also give an orphaned detached clip (no audio clip of its
  asset in its group or overlapping it) its sound back. Disabled clips are never drawn, played or mixed, and a
  transition applies only when the clip after it is enabled. Derived jobs (`video-studio-derive.js`) call
  `createJob(…, onSucceeded)`: the hook waits in `s.jobHooks` (by job id, epoch-checked) until a `refreshProject` that
  applied the server project (it returns `true`; a timeline drag defers it to `onDragEnd` via `pendingRefresh`) and the
  new asset is in `s.project`; it re-finds its clips by id and never assumes they did not move. Reverse requests the
  union of the source ranges of the clip's same-asset group members (`E.reverseRange`, limit 300 s; also
  `clipCapabilities.reversible`; `P.reverseFits` also checks `E.reverseRamped`, so Reverse is disabled for ramped clips
  and their same-asset partners). `reverseClips` keeps the reversed clip (the anchor) in place and mirrors the other
  same-asset members around it (`start' = anchor.start + anchor.end − end`, offset mirrored within the union), so linked
  picture and sound stay in sync; a moved member that would overlap a clip, touch a transition or leave the project
  refuses with reason `room` (`reverseNoRoom`), before the job and when applying; freeze remembers the asset and
  source frame (`E.sourceFrameAt`) and refuses when the clip shows another frame at the cut. Still jobs (freeze and
  export frame) send the clip position (`stillPayload`: `offset`, `clip_frame`, `speed`) with that `frame`, so the
  server samples at the clip's speed like the renderer. Reverse sends `name: E.reversedName(display name, localized
  videoStudio.reversedSuffix)`, which toggles the suffix so a reversed copy reversed again gets its plain name back.
  Both edits are tried on a copy before the job starts. The inspector's label swatches share `data-action="clip-label"`
  and differ by `data-value`, which `focusKey` remembers so a re-render keeps focus on the clicked swatch.
  Node checks: `go test ./ui -run 'TestVideoStudioClipModelChecks|TestVideoStudioEditLinks'`.
- Navigation and tracks (phase 1c): `video-studio-navigation.js` is DOM-free (`VideoStudioNavigation`: the JKL
  shuttle controller, edit points, marker steps, loop ranges, overview geometry, track order). Transport keys live in
  one table, `navCommand` in `video-studio-transport.js`; edit keys stay in `editCommand` (`-editing.js`). Every project
  change goes through `mutate` (one undo step); targets, heights, the loop and solo are view state (targets and heights
  per viewer and project in localStorage, solo session only). The preview takes signed rates (`setRate`), a loop range
  (`setLoop`) and audio solo (`setSolo`); `pause()` resets the rate to 1x. Markers (`markers`, in/out) are validated by
  `validateMarkers` in Go and `validMarkers` in JS; markers never render. Array order is paint order: `arraySideFor`
  is the one place that maps "above/below" to array positions for visual and audio tracks. The timeline keeps
  elements only for clips near the visible window (`-clip-canvas.js`); the rubber band selects by time and track, drawn or
  not. A frame-rate change keeps markers and in/out (`rescaleProject`), is refused when a clip would pass 60 minutes
  (`rescaleFits`), and the playhead keeps its time through it and through undo and redo (`frameAtRate`). Node checks:
  `go test ./ui -run 'TestVideoStudio(Navigation|Ruler|Marker|Track|Rate)'`.
- Source monitor (phase 1d): `VideoStudioSourceEdit` (`video-studio-source-edit.js`, DOM-free) plans the 3-point
  placement (`plan`) and the clips it places (`placements`: linked pair, picture-only or sound-only); the source
  part (`video-studio-source.js`) mounts the item as a second `VideoStudioPreview` instance over a one-clip project,
  so playback elements come from preview.js (`stopAtEnd` keeps an item from wrapping). Source edits run through
  `applyEdit`. In source mode `handleKeys` routes every key to `P.handleSourceKeys` and stops; Escape returns to the
  timeline. The position slider `[data-source-scrub]` is exempt from the text-field guard for every key but its own
  (arrows, Home, End, Page Up/Down), and a mouse scrub hands focus back to `.vs-app` (pointerup/change); an action that
  disables its own button (Clear in and out) does the same through `keepKeyFocus`, since keys are ignored on `<body>`.
  Marks are per item and viewer in `aurago.videoStudio.sourceMarks.<projectId>` (seconds, at most 200 entries). The
  picture and sound handles set `application/x-video-studio-part`; the timeline drop passes it as the fifth argument of `onDropAsset`, and
  `addAssetToTrack` hands such a drop to `P.dropSourcePart`, which places only on the lane dropped on. The handles are
  buttons too: a click, Enter or Space (`activatePart`) runs `sourceEdit(s, 'overwrite', part)` at the 3-point position on
  the matching target track, Ctrl/Cmd (click or Enter) inserts; a drag never counts as that click. The ResizeObserver
  (`wireResize` in `video-studio-workspace.js`) watches `.vs-app` as well as the preview stage, because the stage is hidden
  in source mode and the narrow drawer's "widening closes it" logic depends on the app width. Node checks:
  `go test ./ui -run TestVideoStudioSource`.
- Media and projects (phase 1e): `VideoStudioFolders` (`video-studio-folders.js`, DOM-free) holds the folder rules
  (`normalizeFolder`, 1 to 4 segments of 1 to 64 runes, no control characters or `.`/`..`), the tree, usage counts, the
  list sort and the folder and name edits; edits return `true` or a reason. The bin (`video-studio-library.js`:
  breadcrumb, grid, list, folder rows, batch bar) and its actions (`video-studio-mediabin.js`: dialogs, item, folder,
  import, filter and sort menus, removal, drops, library metadata) run their edits through `folderEdit` (one `mutate` undo
  step). Names and folders are project-owned: `keepOwnedAssetFields` keeps the local values in `adoptServerMedia` and
  `refreshProject`. While a removal deletes files, `s.mediaRemoving` (a counter) makes `mutate` and `undo` refuse and
  disables undo/redo; afterwards `P.forgetMedia` strips the deleted media and its clips from the project and its history.
  The list view is an ARIA table: `[data-assets]` gets `role="table"` named after the open folder, the header row holds
  `role="columnheader"` cells with the sort buttons (`aria-sort` only on the sorted column), and item, folder and upload rows are
  `role="row"` with `role="cell"` children (the thumbnail is `aria-hidden`); the grid has no table roles. The project
  gallery is the start page (`video-studio-start.js`, `[data-start-page]`), versions live in `video-studio-projects.js`; a
  restore needs `If-Match` and a clean editor. Node checks: `go test ./ui -run TestVideoStudioFolderModel`.
- Export workspace (`video-studio-export.js`): `P.openExport(s)` shows it, `P.startExport(s, choice)` starts the job. It
  offers the in/out range when both points are set (`P.inOut(s)` clamped to the enabled length, as Go's
  `EnabledDuration`) and sends `range {start, end}`. Choosing a size only previews it; the project changes at the start,
  as one `mutate` undo step, followed by `flushArtwork` and `P.saveUntilClean`. The request carries `quality`
  (`draft`, `standard`, `high`, `master`) or `audio_only`, `audio_bitrate` (`128k`..`320k`) and `normalize_audio`
  (-14 LUFS). `exportName(s, job)` uses the name chosen in this browser, else the project name with ` (in-out)` for a
  range; the extension is `.mp4`, or `.m4a` for sound only, which the server serves as `audio/mp4`. Checks:
  `go test ./ui -run TestVideoStudioExportSendsTheSameRequests` and
  `go test ./internal/server -run 'TestVideoStudio(ExportFileServesVideoAndSound|FrameExportAndRenderAudioOnly)'`.
- Colour workspace (`video-studio-colour.js`, `video-studio-grade.js`): the graded clip is the selected picture clip at
  the playhead, else the topmost one there. Its first `color` effect holds the grade and its first `lut` effect the look;
  a missing one is added by the first change (`ensureEntry`). The inspector's Colour tab (`colourSections`) edits the same
  two effects. One movement is one undo step. `window.VideoStudioColour` and `window.VideoStudioGrade` hold the rules.
  - `P.previewProject(s)` returns a shallow copy for before/after pictures and unsaved export sizes; a preview never
    writes to the project. `s.compare` is `''`, `'before'` or `'split'` (`[data-action="split-view"]`,
    `canvas[data-compare]`, slider `[data-split-line]`).
  - `P.paintLookTiles(s, host)` draws the look tiles for the looks panel and the inspector's Colour tab.
    `P.studioPicture(s, picture, effects, again)` returns one shared canvas to copy at once, or `null` without WebGL2 or
    while a table loads (`again` runs later).
  - Checks: `go test ./ui -run TestVideoStudioGrade -count=1`.
- Preview engine, proxies and range check (phase 2a): `video-studio-preview.js` keeps the clock, media sync and audio
  and paints through a painter (`kind`, `canvas`, `frame(scene)`, `read(rect)`, `readScaled(width, height)` (2f),
  `release(clipId)`, `pending()` (2c), `dispose()`): `VideoStudioCompositor` (WebGL2; `video-studio-compositor.js` with `VideoStudioGL` and `VideoStudioShaders`, named
  stages `sourceTexture`, `clipPasses`, `placeClip`, `compositeClip`, `drawTransition`, `present`) or
  `VideoStudioPainter2D`. `describeFrame` builds the scene (visual tracks in paint order, items with
  `VideoStudioEffects.clipState`, one transition pair per layer). The painter is chosen only by `options.painter`
  (default `'2d'`; the stage passes `P.previewEngine(s)`, i.e. `'auto'` unless the hidden setting
  `aurago.videoStudio.previewEngine` is `2d`; the source monitor passes `'2d'`), never by probing `getContext`. Every
  fallback (no WebGL2, failed `create`, three `webglcontextlost` within 60 s, `fallback(reason)`) swaps in
  `canvas.cloneNode(false)`: never cache the canvas, re-query `[data-preview]`, hang overlays on `.vs-preview-mat`. The
  persistent notice `[data-preview-notice]` (`P.syncPreviewNotice`) shows `previewFallback` while the 2D painter
  draws, or `previewTransitionFallback` while the GL painter draws and `preview.failedPrograms()` lists a transition
  program (that transition then renders as a hard cut at p ≥ 0.5); otherwise, and with no project open, it is hidden.
  Smokes read pixels through `capture(rect)`, `settle(ms)`, `painterKind()` and
  `VideoStudioApp.capturePreview(id, rect)`, never `getContext('2d')`. Hold-last-frame is GL-only; the 2D painter keeps
  the earlier geometry. Paused seeks stay at frame starts; the preview adds no frame-centre seeking. `VideoStudioEffects` (DOM-free) mirrors the Go registry (`BUILTIN`, parity-tested), adopts
  `status.registry`/`unavailable`, feeds the inspector's transition buttons and `validTimeline`, and holds
  `fadeBlackWeights`, the measured fade-through-black curve (not linear; the GL shader takes it as `u_weights`).
  An image is ready (`Item.ready`) only when `naturalWidth && naturalHeight && complete !== false`, and
  `VideoStudioGL` refuses an incomplete image: a half-loaded PNG would upload as black and never refresh
  (`TestDesktopVideoStudioSlowImageBrowser`).
  Proxies (`video-studio-jobs.js`): `P.queueProxy`/`P.pumpProxies` keep at most one queued or running `preview` job
  per project; `P.previewMediaURL` plays the proxy for Auto/Half/Quarter once ready and originals for Full or after a
  failure; the media cache key includes the URL; `visibleJobs` hides `preview` and `range_render`, and `loadJobs` does
  not refresh the project for them; library cards carry `[data-proxy-state]` (in the list view the badge sits after
  the file name in the ellipsized name cell, so a very long name can clip it: known minor issue).
  Range check (`video-studio-rangerender.js`): `P.rangeRenderRange(s)` (both in/out points clamped to `P.enabledEnd`,
  the helper the export form shares; else 5 s around the playhead; more than 60 s is `{error: 'too_long'}`, notice
  `rangeTooLong`, never clamped); `P.startRangeRender(s, range?)` saves with `P.saveUntilClean`, posts
  `{kind: 'range_render', range}` with `If-Match` and polls without toasts; the overlay `[data-range-overlay]`
  (`data-range-state`, `data-range-view` = `rendered`, `split` or `live`) sits in `.vs-preview-mat` with
  `<video data-range-video>` (same-origin URL only), the wipe slider `[data-range-wipe]` and the actions `range-view`
  (`data-view`), `range-retry`, `range-close`. The rendered video follows the timeline and only one of the two sounds
  plays. An edit that changes `P.rangePrint` marks the result out of date and offers `range-retry`. Leaving Rendered seeks
  to `start + round(video.currentTime · fps)`; entering it puts the video at the playhead. Escape
  (`P.handleRangeKeys`, after dialogs, popovers and the narrow drawer) and Close cancel a running render; dispose and
  project switches close it with `keepJob`, so server jobs outlive the editor. Range results come back with
  alphabetically ordered JSON keys, so tests compare fields, not strings. Node checks:
  `go test ./ui -run 'TestVideoStudio(Effects|Canonical|Preview|Navigation|Proxy|RangeRender)|TestDesktopVideoStudioPreviewMediaLifecycle' -count=1`;
  browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVideoStudio -count=1 -timeout 30m` (GL tests,
  the fallback test and the goldens use `newWebGLSmokeBrowser`; missing WebGL2 there fails) and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run VideoStudioBrowser -count=1 -timeout 20m`. Both default
  smoke launchers on the development machine expose WebGL2, so a smoke that is not about the painter reads
  `painterKind()` instead of assuming one; the UI fixture also runs a forced-2D pass through the hidden setting. Never
  call `restoreContext()` in the same microtask as `webglcontextlost` (Chrome ignores it): wait a task first, and give
  every event wait a timeout.
- Keyframes and speed ramps (phase 2b), DOM-free part: `VideoStudioKeyframeEdit` (`video-studio-keyframe-edit.js`,
  directly after `-edit.js`) holds every keyframe and ramp operation, each returning `true` or a `VideoStudioEdit.REASON`:
  `keyFrame`, `atPlayhead`, `setAnimated`, `toggleKeyframe`, `setValues`, `neighbor`, `moveKeys`, `removeKeys`,
  `setEasing`, `copyKeys`, `pasteKeys`, `rampPreset`, `setRamp`, `applyRampPreset`, `addRampPoint`, `moveRampPoint`
  and `removeRampPoint`. The app runs them through `applyEdit`.
  - The shared math is in `VideoStudioEffects` (`ease`, `sample`, `sourceAt`/`timelineAt`, `rampPieces`, `clipSource`,
    `sourceExtent`, `speedAt`, `headShift`, `meanSpeed`, …; parity topics `easing`, `keyframes`, `ramp`).
  - Keyframe `f` is a source frame (the content anchor), so keys are never remapped on trims, split, slip, slide or
    speed changes. Head edits go through `headShift`.
  - `slip` and reverse refuse ramped clips with reason `ramp` (notice `editRamp`), and `setSpeed` replaces a ramp. On a
    ramped clip `setSpeed` keeps `round(sourceExtent / speed) + 1` frames; `'none'` is `setSpeed(1)`, which also resets
    a constant speed.
  - Presets start from `speedOf(clip)` (1 once ramped). By default they keep the source range: the duration whose
    ramped extent is closest, found by bisection. They then ripple the track like `setSpeed`; `keepDuration` keeps the
    length.
- Keyframes and speed ramps (phase 2b), UI part: `video-studio-keyframes.js` (DOM, directly after `-editing.js`) holds
  the inspector controls, the shortcuts and the strip.
  - Inspector controls: `[data-kf-path][data-kf-action="stopwatch|key|prev|next"]` (`P.keyframeView`,
    `P.handleKeyframeClick`, `P.syncKeyframeControls`; auto-key through `setValues`). A live drag whose auto-key is
    refused restores the clip in place (`liveValues` in `-fields.js`).
  - Shortcuts: `P.keyframeCommand`, `P.isKeyframeShortcut` and `P.handleKeyframeKeys` (Alt+K, Alt+↑/↓, matched by
    `event.code`). `handleKeyframeKeys` runs after the text-field guard, so the keys also work while a button has focus;
    inside number inputs Alt+↑ still steps the field natively.
  - Strip rendering: the rows show on demand (`s.view.keyRows`, `P.toggleKeyRows(s, clipId)`: diamond in the clip's head,
    clip menu, command search). `timelineOptions.stripAfter` then calls `P.keyframeStrip`, which draws
    `[data-kf-strip=<clipId>]` after the selected visual clip's track row while `P.hasKeyRows(s, clipId)` holds: the clip
    has keyframes or a ramp, or `s.kfBoard` holds copied keys. The rows are
    `.vs-kf-row[data-kf-row="summary|<path>|speed"]` and carry no `data-track-row` and no `.vs-track-lane`, so every
    timeline gesture (drag, band, drop, blade, context menu) passes them by. A key at the very first lane pixel is half
    hidden under the sticky row head (known cosmetic issue).
  - Strip geometry comes from `VideoStudioKeyframes.stripModel(project, clip, pps, view)`, which places keys at
    `timelineAt` and flags keys outside the clip.
  - Strip input: `P.wireKeyframeStrip` (listeners on the timeline root with `s.abort.signal`) handles the diamonds
    `button[data-kf-key][data-kf-path][data-kf-f]`; a summary diamond has `data-kf-path="summary"`. The selection is
    `s.kfStrip`. Drags move in timeline frames with playhead snap, and arrows move keys. Del/Backspace stop the event,
    so the clip stays. The menu goes through `openMenu`, with `menuitemradio` easings. The handler also covers the
    chevron `[data-kf-action="expand"]` and the ramp points `button[data-ramp-point]` (log-scale y, clamped to the
    clip; drags keep the last valid state). The strip restores focus after its own re-renders, because the timeline's
    `focusSelector` does not know the diamonds.
  - Speed ramp section (Motion tab): `[data-ramp-preset]`, `[data-ramp-keep]`, `[data-action="ramp-edit"]`
    (`P.applyRampPreset`; it opens the key rows), and the notice `[data-ramp-notice]` (`rampMuted`, also in Sound). While
    ramped, the speed field is empty with the placeholder `speedRampActive`. The clip badge is `.vs-clip-ramp`, and the
    timeline filmstrip samples `clipSource` (both `video-studio-clip-canvas.js`).
  - Preview: `clipState` evaluates keyframes for both painters, media sync uses `sourceAt`/`speedAt`, and linked audio of
    ramped video-track clips is muted (`rules.audioAllowed`).
  - Node checks: `go test ./ui -run 'TestVideoStudio(Keyframe|Ramp|Effects|Canonical|ValidTimeline|Preview|Navigation)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopVideoStudioKeyframesBrowser -count=1 -timeout 20m`.
- Colour and picture (phase 2c), DOM-free part: `VideoStudioPicture` (`video-studio-picture.js`, directly after
  `-effects.js`) holds the math of Go `picture_math.go` and `lut.go`: `whiteBalance`, `wheel`, `colorCoefficients`,
  `applyColor`, `saturationMatrix`, `cropRect`, `mirroredCrop`, `vignetteAngle`, `blurSigma`, `parseCube`, `sampleLUT`,
  `unitDomain`, `decodedSize`, `CAS_P0`/`CAS_P1` (= Go `casPeakP0`/`casPeakP1`), `capSize` and `passUniforms` (parity
  topics `color`, `wheels`, `picture`, `lut`).
  - `VideoStudioEffects` mirrors the 2c registry rows and Go's `validateCrop`/`validateEffects` (`validPicture`, called by
    `validTimeline`). `clipState` evaluates crop, flips and the `on` entries (`effects: [{index, id, values}]`).
  - `VideoStudioKeyframeEdit` adds the stack operations `addEffect`, `removeEffect`, `moveEffect`, `setEffectOn`,
    `resetEffect`, `setEffectParams`, `setCrop` and `setFlip`; every keyframe operation accepts `crop.*` and
    `effects.<i>.<param>`. Paste attributes has the groups `basePicture` (crop, flips; 2d adds blend and mask) and `effects`.
- Colour and picture (phase 2c), UI part:
  - Effects section (Picture tab; `video-studio-inspector-effects.js`, directly after `-keyframes.js`;
    `VideoStudioInspectorEffects`, `P.wireEffectStack`, `P.handleEffectStackKeys`, `P.effectCommand`, `P.addEffect`,
    `P.uploadLUT`): "Add effect" by category through `openMenu`, entries with collapse, on/off (`role="switch"`), remove,
    drag reorder and a menu (reset, move, LUT upload). Alt+↑/↓ on a focused entry header moves the entry and stops the
    event (`P.handleEffectStackKeys` runs before `P.handleKeyframeKeys`; elsewhere Alt+↑/↓ still jumps keyframes); Delete
    there removes the effect, never the clip. Unavailable effects are badged `No export`, and the inspector shows
    `effectsCropAnimatedHint` while the crop has keyframes. The section shows for every visual clip, titles included; the
    crop section, the flips, crop mode and the Colour tab skip titles (`clip.text`).
  - Effect key selection: selected `effects.<i>.<param>` diamonds in the keyframe strip are dropped by
    `P.dropEffectKeySelection(s)` (`video-studio-core.js`) when an edit moves, removes or replaces stack entries
    (`P.mutate`), and always on undo and redo (`P.undo`), since the stack indexes in those ids no longer match.
  - Colour wheels (`video-studio-colorwheel.js`, directly after `-inspector.js`; `VideoStudioColorWheel`): SVG,
    `role="slider"` with value text, arrows 0.01 (Shift 0.1), double-click and Delete (or Backspace) reset.
  - Crop handles (`video-studio-stage.js`): `P.setCropMode`, `P.updateCropBox` (called by `updateTransform`),
    `P.wireCropBox` and `P.handleCropKeys` (in `handleKeys` after `P.handleRangeKeys`). The overlay `[data-crop-box]`
    holds `[data-crop-source]`, `[data-crop-rect]` and eight `[data-crop-handle]` buttons; the inspector toggle is
    `[data-action="crop-mode"]`. A drag commits once through `setCrop` with the changed values only, and each arrow key
    is one edit. Shift on a corner keeps the shape, Ctrl moves the opposite edge too. The math (`P.cropGeometry`,
    `P.cropDrag`, `P.cropDragDelta`) is Node-tested. The source size comes from `VideoStudioPicture.decodedSize` with the
    size the preview's `mediaSize(clipId)` reports, so the overlay of a rotated phone video shows its upright aspect.
  - Typed crop and box values next to an animated side: when one side of a crop pair (l/r, t/b) or a box pair
    (x/width, y/height) is animated, a typed value on either side is clamped to the room its animated partner leaves at
    the playhead (`fitAnimatedPair` in `video-studio-keyframe-edit.js`). The static field of an animated path is never
    written. A typed key next to a static partner stays as typed, because keys are checked per parameter only.
  - Effects library (`video-studio-effects-library.js`, directly after `-library.js`; `VideoStudioEffectsLibrary`,
    `P.renderEffectsLibrary`, `P.wireEffectsLibrary`): tab `effects` with `[data-effects-library]`, items
    `[data-effect-item]` (`<effect id>` or `look:<id>`), drag MIME `application/x-aurago-vs-effect` with a delegated drop
    on `[data-timeline]` (wired after `T().attach`), and a click, Enter or Space that adds to the selected clip; a
    double-click adds once. Unavailable items are `aria-disabled` and greyed out.
  - LUT media: `.cube` imports by extension, the LUT filter entry shows only while LUTs exist, a LUT card dropped on a clip
    adds a lut effect (`P.dropLUTAsset`), effects that use a LUT count in `usageCounts`, and removing a LUT removes those
    effects in the same undo step (`removeLUTRefs` in `removeMediaFrom`; confirm copy `removeLUTUsedCopy`). `stripAssets`
    and `clipsUse` treat lut effect refs like clips. `dropRemovedMedia` (media removed in another window) treats a LUT
    that an effect still uses as a conflict instead of removing those effects.
  - Preview: the GL compositor runs `clipPasses` (crop/flip pass, effect passes, LUT textures through `loadLUT`);
    `pending()` counts LUT loads and keeps `settle` (through `painterIdle`) waiting; a failed effect program raises
    `previewEffectFallback`. The 2D painter crops and flips only.
  - Node checks: `go test ./ui -run 'TestVideoStudio(EffectStack|ColorWheel|EffectsLibrary|Effects|Picture|Canonical|KeyframeStrip|CropHandle|Painter2D|RemoveLUT)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopVideoStudioEffects(GL)?Browser' -count=1 -timeout 30m`.
- Compositing (phase 2d), DOM-free part:
  - `VideoStudioEffects` mirrors the 2d registry rows (`blend`, `mask.*`, the 14 blend modes, `chroma_key`) and Go's
    `validateBlend`/`validateMask` (`validPicture`). It adds `blendModes()`, `blendAvailable(id)`, `maskAnimated(clip)`
    and `MASK_PATHS`.
  - `clipState` gives `blend` (`'normal'` when absent) and `mask` (`null` or the eight values at the frame).
    `animatablePaths` lists `mask.*` only while the clip has a mask.
  - `VideoStudioPicture` holds the real-valued compositing forms of Go `compositing_math.go` (parity topics `blend`,
    `mask`, `key`): `BLEND_SWAPPED`, `blendChannel`, `compositeRGB`, `maskFrame`, `maskAt`, `keyColor`, `keyAlpha`,
    `despill`, `overlapBlend`, `passUniforms('chroma_key', …)`, `maskUniforms` and `boxRect`.
  - `VideoStudioKeyframeEdit` adds `setBlend`, `setMask`, `removeMask` (with its keys) and `pasteMask`. `setMask` takes
    any subset of the values (`shape`, `invert` and the six numbers, clamped to the registry ranges); animated paths get
    a key at the playhead, and a clip without a mask starts from the registry defaults. The internal `writeParams` accepts
    colour params (lowercased `#rrggbb`). `VideoStudioEdit`'s `ATTRIBUTE_GROUPS.basePicture` is crop, flips, blend and
    mask.
- Compositing (phase 2d), UI part:
  - Blend and mask section (Picture tab, `video-studio-inspector.js`):
    - `select[data-blend]`: unavailable modes are disabled, but the clip's own mode stays selected. `[data-blend-hint]`
      shows `blendTransitionHint` while a transition joins two modes (`blendJoins`).
    - The mask block (`.vs-mask`): `[data-mask-set="none|rect|ellipse"]` and
      `[data-mask-field="x|y|w|h|rotation|feather"]` with keyframe tools (`MASK_FIELDS`: percent of the box for x, y,
      width and height, degrees, percent of the box height for feather), then `[data-mask-invert]` and
      `[data-action="mask-mode"]` (`maskModeButton`).
    - Titles and stickers take both.
  - Edits (`video-studio-inspector-effects.js`), one undo step each:
    - `P.compositingChange`: the blend list, the mask fields (clamped to the registry range) and a chroma_key entry's
      colour input (`input[type="color"][data-fx-param]`);
    - `P.effectCommand`: the mask shape (`[data-mask-set]`), Invert (`[data-mask-invert]`) and the key presets
      (`[data-fx-key-preset="green|blue"]`, `KEY_PRESETS`).

    `VideoStudioInspectorEffects.addEntry` puts a new `chroma_key` at stack index 0 for Add effect and the effects
    library. `P.syncEffectControls` keeps the mask fields and the mask-mode button in step with the playhead.
  - Mask handles (`video-studio-mask.js`, directly after `-stage.js`):
    - Parts: `P.setMaskMode`, `P.updateMaskBox` (called by `updateTransform`), `P.wireMaskBox` and `P.handleMaskKeys`
      (in `handleKeys` after `P.handleCropKeys`). The DOM-free math `P.maskGeometry`, `P.maskDrag`, `P.maskDragDelta`
      and `P.maskNudge` is Node-tested.
    - The overlay `[data-mask-box]` is built once in `.vs-preview-mat`. It holds `[data-mask-shape]` (value `rect` or
      `ellipse`) and the `[data-mask-handle]` buttons `nw`, `n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `rotate` and `feather`.
    - Mask mode needs a mask, hides the transform box, and ends when the clip, its selection, the playhead, the lock or
      the mask goes away. It ends crop mode and is ended by it; entering it closes the narrow inspector drawer. It works
      in the edit and colour workspaces; the mask tab of the colour deck turns it on.
    - A drag moves only the overlay until pointerup, which commits once through `setMask` with the changed values;
      Escape takes a running drag back. Each arrow-key press is one `setMask` (`P.maskNudge`). `Enter` and `Escape`
      leave; `Delete` and `Backspace` are swallowed in the overlay.
  - Preview:
    - `clipPasses` runs the `KEY` pass (the chroma key). `placeClip` draws `PLACE_MASKED` for a clip with a mask (law L
      per fragment in box px, `maskUniforms` and `boxRect`). `MASK` is the GLSL `vsMask(p)` that `PLACE_MASKED` inlines.
      The masked program reports `('effect', 'mask')` once when it fails.
    - Non-normal modes and shared-mode transitions composite through `blendLayer(blendProgram(mode), layer, target)`,
      which copies back into the target (`BLEND_HEAD`, the mode's body in `BLENDS`, `BLEND_MAIN` in `shaders.js`).
      `transitionMode` is `overlapBlend`. A blended clip still goes through `placeClip`, so its mask works.
    - A failed blend program reports `('effect', 'blend:<mode>')` and the clip falls back to Normal. The preview notice
      for a failed effect is `previewEffectFallback`.
    - The 2D painter draws none of them; mask mode still shows the outline, because the overlay is DOM.
  - Node checks: `go test ./ui -run 'TestVideoStudio(Compositing|MaskHandles|Effects|Picture|Canonical|EffectStack|EffectsLibrary|KeyframeStrip|NavigationLoadOrder)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVideoStudioCompositing(GL)?Browser$' -count=1 -timeout 30m`.
- Transitions and animation (phase 2e), DOM-free part:
  - `VideoStudioAnim` (`video-studio-anim.js`, directly after `-picture.js`) holds the in/out animation math of Go
    `anim.go` (parity topic `anim`):
    - constants: `SECONDS`, `SLIDE`, `POP`, `BLUR_RADIUS` and `BLUR_NODE`;
    - functions: `frameRange`, `spans`, `at`, `blurMasks`, `box`, `revealPx`, `valid` (Go `validateAnim`), `rescale` and
      `blurUniforms`.

    `time.js` calls `rescale` on a frame-rate change.
  - `VideoStudioEffects` mirrors the 24 transitions and the 8 animation presets. It adds:
    - `animPresets()`, `animAvailable(id)` and `transitionGroups()`;
    - `clipState().anim` (null at rest);
    - the optional 5th `placement` argument. The GL compositor passes it; the 2D painter applies `state.anim` itself, and
      the transform, crop and mask overlays keep the keyed box;
    - `wipeEdge(type, index, duration, width)`, which takes the overlap frame and returns null for every type but the
      two 2a wipes.
  - D1 rule: no transition parameter is computed outside `VideoStudioPicture.transitionParams`.
    - It is float32 through `Math.fround` and equals Go `transitionFrameAt`; the parity topic `xfade` is exact.
    - GL gets the parameters only through `transitionUniforms(type, index, duration, {width, height})`.
    - The scene's `transition` carries `index` and `duration` (`VideoStudioPreview.rules.transitionPair`), and painters
      never derive a parameter from `progress`.
  - Edits:
    - `VideoStudioKeyframeEdit.setAnim(project, clipId, side, values)` and `pasteAnim(project, source, clip)`.
    - `VideoStudioEdit.ATTRIBUTE_GROUPS.animation` is `anim_in` and `anim_out`.
    - `piece()` keeps `anim_in` only on the piece that keeps the clip's start, and `anim_out` only on the one that keeps
      its end. Freeze frame gives the still none; detach gives the audio clip none.
- Transitions and animation (phase 2e), UI part:
  - Animation section (Motion tab, `video-studio-inspector.js`, every visual clip; the speed ramp section stays video-only):
    - `select[data-anim-preset="in|out"]`;
    - `input[type="range"][data-anim-duration="in|out"]` (frames, with the output in seconds);
    - the clamp hint `[data-anim-clamped="in|out"]`.

    The edits are `P.animChange` and `P.liveAnimDuration` in `video-studio-inspector-effects.js`, one undo step per
    commit.
  - Transition picker (`transitionSection`):
    - Tiles have an 84px minimum so localized labels remain readable in the narrow drawer; keep the German, Danish,
      Norwegian and Italian word-boundary browser checks.
    - the summary `[data-action="transition-picker"]` (aria-expanded) and the inline panel `[data-tx-picker]`, with
      `none` and one `role="group"` per `transitionGroups()` category;
    - buttons `button[data-transition][aria-pressed]`; unavailable ones are disabled with `transitionUnavailable`, but
      the current one stays enabled;
    - the open state is view state `s.transitionPickerOpen` (`P.setTransitionPicker` in `video-studio.js`). A choice
      and `Esc` close it and return focus to the summary; Esc is handled before the narrow drawer. It also closes when
      another clip is shown;
    - `VideoStudioInspector.transitionLength(project, clip, next)` gives the slider's step, its maximum and the default
      length.
  - Icons and timeline:
    - `VideoStudioIcons.transition(id, size)` is a 30×18 SVG per registry id: outgoing #4f5fd6, incoming #c66f31, the
      through colours, and white direction strokes. It has no gradients, ids or references, and unknown ids get the A|B
      split.
    - The timeline's transition tooltip reads the registry `label_key`.
  - Effects library:
    - Transitions have their own tab `transitions` in the same panel: items `transition:<id>`, drag MIME
      `application/x-aurago-vs-transition`.
    - Dragging over a clip marks its nearer cut (`is-cut-drop-before`, `is-cut-drop-after`) when the neighbour touches
      or overlaps (`VideoStudioEffectsLibrary.cutAt`). A drop elsewhere shows `effectsLibraryDropOnCut`.
    - Drops, clicks and Enter/Space go through `P.addTransitionTo(s, clipId, type)`. It calls
      `P.applyTransition(s, type, frames, clipId)`, whose 4th parameter is the outgoing clip, which the edit selects.
  - Preview:
    - `video-studio-shaders.js` holds the 20 transition programs of 2e.
    - PLACE and PLACE_MASKED read `v_box` and `u_reveal`, and `placeClip` always sets both.
    - The blur_in cascade (`blurPasses`, `blurCascade`) runs after the effects: two BLUR pairs at S and S/4, then two
      `ANIM_MIX` passes. It reports `('effect', 'anim:blur_in')` when the cascade fails.
    - The 2D painter draws offset, scale, opacity and the wipe, but no blur. It draws Dissolve, Through black and the two
      2a wipes as in the export, and the 20 transitions of 2e as a dissolve.
  - Node checks: `go test ./ui -run 'TestVideoStudio(Anim|Transition|Effects|EffectsLibrary|Canonical|Picture|Shaders|Painter|Preview|NavigationLoadOrder)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVideoStudio(TransitionsGL|AnimGL|Anim)Browser$' -count=1 -timeout 30m`.
- Scopes and polish (phase 2f), DOM-free part:
  - `VideoStudioScopeMath` (`video-studio-scope-math.js`, directly after `-anim.js`; index §4.26.3–§4.26.4):
    - constants `SIZE` (256 × 144), `HISTOGRAM`, `WAVEFORM`, `VECTORSCOPE`, `READ_INTERVAL_MS` (100), `KINDS` and
      `COLORS`;
    - functions `luma`, `chroma`, `skinAngle`, `analyse`, `histogramImage`, `waveformImage`, `vectorscopeImage`,
      `graticule`, `due` and `prefs`;
    - rules: BT.709 float luma, Cb/Cr scaled to ±0.5, the skin line on the NTSC I axis mapped into Cb/Cr, log
      intensity, fixed colours, no text in the canvases.
  - `VideoStudioPicture.EFFECT_CAP_LONG` (1280) and `effectSize(width, height, canvas, drawn, cap)` (O2, index §4.26.8).
    The target is the smallest of the canvas size, the drawn size and the cap on the long edge, never below 1 px. With
    `drawn` null and `cap` 0 it equals `capSize`.
  - `VideoStudioInspector.pickerMove(lists, current, key)`: the transition picker's arrow, Home and End rules over the
    measured columns. Disabled types are skipped and the moves never wrap.
- Scopes and polish (phase 2f), painters and preview:
  - Both painters have `readScaled(width, height) -> Promise<{width, height, data} | null>`: a point-sampled, top-down
    RGBA8 copy of the last frame, 1..1024 px per side. It never paints and never changes the canvas.
    - GL draws the composite through `scope-sample` (`VideoStudioShaders.SCOPE_SAMPLE`) into a pooled target and reads
      it with `ctx.readAsync(target, rect)` (`video-studio-gl.js`).
    - `readAsync` keeps one pack buffer per context generation and size, one fence per read, and one read in flight. It
      polls on the next animation frame or a 16 ms timer, and resolves null on a context loss, after 3000 ms or while
      another read is pending.
    - Nothing reads the WebGL canvas, and nothing reads back synchronously (spike S1: 11–32 ms stalls on iGPUs).
    - The 2D painter reads a reused `willReadFrequently` small canvas with smoothing off. Its own canvas is never
      `willReadFrequently`.
    - `pending()` still counts LUT loads only.
  - Preview:
    - mount option `onPaint()`: called last in every paint, inside try/catch; it must not paint;
    - mount option `effectCap()`: copied into `scene.effectCap`, 0 without the option;
    - instance method `readScaled(width, height)`. `capture(rect)` still paints first.
  - O2:
    - the stage passes `effectCap: () => P.previewEffectCap(s)` (`video-studio-core.js`: 0 at full, else
      `EFFECT_CAP_LONG`);
    - `clipPasses` sizes its targets with `effectSize(…, canvasSize(), drawn, cap)`. `drawn` (`passDrawn`) is placement's
      draw rect at rest for a static crop and a static width and height, and is used only while the cap is on;
    - PICTURE does the downscale, so `u_size` and the blur σ follow the target;
    - full quality and the golden engine page (no option) render exactly as before.
- Scopes and polish (phase 2f), UI part:
  - Scopes panel (`video-studio-scopes.js`, directly after `-rangerender.js`). `P.wireScopes` runs once from
    `appRender`, after `P.wireMaskBox`, and inserts:
    - the toggle `[data-action="scopes"]` (`aria-expanded`, `aria-controls`; edit workspace only) before
      `[data-action="range-render"]`;
    - the dock `.vs-scopes-dock[data-stage="timeline"]` beside the timeline stage in `.vs-stage-row`, holding
      `section.vs-scopes[data-scopes]` (`role="region"`).

    The colour workspace has its own scope panel (`-grade.js`), fed by the same readback through `P.onScopeFrame`; its
    kinds are kept in `s.view.colourScopes`. The dock's section holds the kind buttons
    `[data-scope="histogram|waveform|vectorscope"]` (`aria-pressed`; the last shown kind stays pressed), the focusable
    tile row `.vs-scopes-tiles`, and one `figure[data-scope-tile]` per kind with a `canvas[data-scope-canvas]`
    (`role="img"`).
    - View state `s.scopes = {open, show, last, pending, dirty}`; preference `aurago.videoStudio.scopes`, read through
      `prefs`.
    - Parts: `P.syncScopes` (from `renderUI`), `P.setScopesOpen` and `P.toggleScope`; `P.handleScopeClick` (in
      `handleClick` after `P.handleRangeClick`) and `P.handleScopeKeys` (Esc, in `handleKeys` after `P.handleRangeKeys`);
      `P.scopesAfterPaint` (the `onPaint` hook), `P.readScopes` and `P.drawScopes`.
  - Readback rule: without a visible scope (`P.scopesWanted(s)`) or in source mode nothing is read. While playing, a paint
    reads at most every `READ_INTERVAL_MS` (`due`); while paused, every paint reads. One read is in flight: a due paint
    during it sets `dirty`, and one trailing read of the last frame follows; a paint that is not due is dropped. Opening
    the panel reads at once.
  - Every 2f call in `video-studio.js` is guarded (`if (P.wireScopes) …`), because the camera handoff browser tests
    load shorter script lists.
  - Transition picker keys: `P.handleTransitionPickerKeys(s, event)` (`video-studio-inspector-effects.js`) runs in
    `handleKeys` directly after the picker's Esc line. It measures the columns (the buttons that share the first
    button's `offsetTop`), calls `pickerMove`, focuses the result and prevents the default. Choosing a type from None
    takes the length slider's value, whether or not the slider is disabled.
  - Library and labels: a transition drop or click without a picture clip shows `effectsLibraryTransitionNeedsClip`
    (`NEEDS_CUT` in `video-studio-effects-library.js`); effects keep `effectsLibraryNeedsClip`. Every word of a transition
    label has at most 13 characters, except in ja and zh (`TestVideoStudioTransitionLabelsFitThePicker`).
    `animClamped` has U+00A0 before the unit in every locale that has a space there (`\xa0` in `animClampText`'s
    fallback).
  - Job failures and media: `jobFailure` maps `render_too_many_luts` to `tooManyLUTsAtOnce`; `removeMediaFrom` calls
    `removeLUTRefs` alone, and `mutate` drops the strip's effect-key selection when the stack changes.
  - Node checks: `go test ./ui -run 'TestVideoStudio(ScopeMath|ScopesPanel|ScopesLocales|Painter2DReadScaled|PreviewEffectCap|PictureUniforms|TransitionLabels|TransitionPicker|AnimInspector|EffectsLibraryTransitions|EffectKeySelection|RangeRender|Proxy|NavigationLoadOrder)' -count=1`.
    Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopVideoStudio(ScopesBrowser|AnimBrowser|EffectsGLBrowser)' -count=1 -timeout 30m`.
    Preview benchmark (reported, never asserted): `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_VIDEO_STUDIO_BENCHMARK=1 go test ./ui -run '^TestDesktopVideoStudioPreviewBenchmarkOptIn$' -count=1 -v -timeout 60m`.
    - Variables: `AURAGO_VS_BENCH_LAUNCHERS` (default `gpu,swiftshader`), `AURAGO_VS_BENCH_BROWSER`,
      `AURAGO_VS_BENCH_GPU_FLAGS` (`force_low_power_gpu` for the local iGPU; Chrome's default adapter on the 2f
      measurement machine is that UHD chip, and `force_high_performance_gpu` selects the Arc B580),
      `AURAGO_VS_BENCH_REPS` (default 3), `AURAGO_VS_BENCH_SCENARIOS` (a comma list of scenario names; default all eight).
    - The Renoir container recipe is in plan index §6.
- Header (`video-studio-header.js`): one 44 px row in the title bar slot of the window, together with the window menus and
  window buttons, so that the editor gets the height. Where `setWindowTitlebarSlot` refuses, it is the first row of the app
  (`data-place` on the header and `data-bar` on `.vs-app` say which).
  - The header usually stands outside `.vs-app` and the host. Look up its parts with `s.q`/`s.qa`, register listeners that
    must hear it with `s.listen`, and ask `P.inside(s, node)` instead of `s.app.contains(node)`. `P.inside` leaves out the
    window menus, which belong to the shell. `data-mode` stands on both elements.
  - CSS for its parts takes no `.vs-app` ancestor: scope control rules with `:is(.vs-app, .vs-tb)`. Its widths come from
    `data-level` and `data-phone`, which `P.fitHeader` measures and writes, never from a container query. A new part must
    have a natural width under `data-measure` and a level at which it gives way; the project name goes last.
  - Popovers of the header live in `.vs-popovers` inside the app, because their sizes and clipping are those of the app;
    `P.placePopovers` puts them below their opener. Tooltips of the header open in the first row below the bar.
  - Verify `TestDesktopVideoStudioTitlebarBrowser`.
- Layout (`video-studio-layout.js`): the header holds the project popover with switch/rename/new, the save chip
  `[data-action="save"]`, workspace tabs `[data-workspace]`, undo/redo, command search, jobs popover with `[data-jobs]` and
  export; edit has the
  library, viewer, inspector and resizable timeline (`--vs-timeline-h`, per-viewer `localStorage`), colour the looks,
  scope panel and deck, export the form and queue. The library rail has the tabs media, text, stickers, effects,
  transitions and AI; all panels stay in the DOM. The inspector shows a clip's sections by tab (`data-itab`, kept per clip
  kind in `s.view.itab`); all its sections stay in the DOM. The format `[data-canvas]` sits in the monitor bar. The
  transform box shows only in the edit workspace while nothing plays; Escape takes its drag back. Icons come from
  `VideoStudioIcons`, never from the shell's `iconMarkup`. Notices are a toast in `[data-notice]` (info hides after 5 s, a
  toast with an action after 15 s, errors stay). An open dialog, the command search or the narrow drawer makes everything
  behind it `inert`, of the header only its three `.vs-tb` parts, so that window menus and window buttons stay usable
  (`syncInert`, driven by a MutationObserver on both dialog hosts); Tab cycles inside, Escape in the
  conflict dialog is "Keep editing", and a kept conflict shows in the save chip until resolved. Finished probe jobs are
  not listed; a finished render announces once with a download (`exportName`). A cancel answered with 409 `job_finished`
  (ended, or already saving its result) is not an error: the list reloads and polling reports it.
- `video-studio-media.js` extracts up to eight thumbnails per video with one
  hidden `<video>` and waveform peaks (`decodeAudioData`, ≤80 MB) sequentially;
  only the editor's own artwork names (`title-<Date.now()>.png`,
  `sticker-<canvas name>.png`) and built-in stickers (`sticker-<id>.webp`, plus older `.png` names) are hidden from the
  media bin. Key names and decimal seconds follow the UI language. Strings with `{{count}}` go through
  `P.trCount(s, key, count, one, other)`: the `<key>_one` string for exactly one (the Desktop convention of
  `GalleryLibrary.countLabel`), the key itself for every other count. Each such key has `_one` in all sixteen
  locales; Czech and Polish plurals stay count-neutral (`Položky: {{count}}`), since one/other cannot express
  their 2–4 forms. Checks: `go test ./ui -run 'TestVideoStudio(CountStrings|TrCount)'`.
  The inspector shows seconds (`m:ss.cc`, input also `4,5`) and percent; the
  model stays in integer frames at the project rate and 0..1 boxes. Its sections fold with `hidden`, not `<details>`:
  closed `<details>` content still reports client rects and breaks the drawer focus trap.
- A project loaded without tracks gets Video 1, Overlay 1 and Audio 1 once (no
  undo step). Placing media creates a missing track kind. The timeline lists
  visual tracks front-most first, then audio; array order stays the paint order.
- Persist the canonical project with strong `If-Match` ETags. Imports change the
  server copy's asset list and ETag, so a 412 save first reads the server copy:
  when its content (everything but `assets`) equals the last saved project, adopt
  its assets and the observed ETag and retry once (`adoptServerMedia`). Any other
  412/428 must present Reload, Replace latest or Keep editing; never retry a real
  conflict without an explicit choice and the observed latest ETag. Media removed in
  another window (missing from `GET …/media`, which also lists unprobed imports) leaves
  the local copy and its undo snapshots when no clip uses it: in `adoptServerMedia`, in a
  save answered 400 `project_asset_invalid` (`forgetServerRemovedMedia`, one retry) and in
  `recoverDraft`. A clip of removed media is a conflict, never a retry loop; Replace latest
  drops removed media with its clips (`forgetMedia`, notice `conflictMediaDropped`) and
  Reload discards the local draft. The canonical
  form normalizes `text_style` like the server's omitempty JSON (no false/0/empty
  values, sorted keys), or every refresh of a title project reports a conflict. Bind imports, jobs,
  project refreshes and draft recovery to the captured project ID and epoch.
  Window close awaits saving until clean or blocked by a visible failure or
  conflict choice.
- Timing goes through `window.VideoStudioTime` only (`rate`, `formatTime`, `parseTime`, `shortClock`,
  `formatSeconds(frames, project, locale)`, `framesAt`, `maxFrames`, `rescaleProject`); no part keeps an `FPS`
  constant. The inspector's wrapper has another argument order: `formatSeconds(frames, locale, project)`.
  Thumbnails are cached in seconds (`{time, url}`), waveform peaks per second. Changing the frame rate in
  Project settings rescales clip edges in one undo step after a confirm; durations are clamped by the source extent
  rule with the clip's speed. The preview canvas backing store follows the per-viewer quality
  (`aurago.videoStudio.previewQuality`: auto = long edge ≤ 1920 px, full, half, quarter); the transform box stays in CSS pixels. Every quality but full caps the GL effect passes at 1280 px on the
  long edge and sizes them to the drawn picture (`P.previewEffectCap`, 2f O2); full is the exact preview.
- Timing and transitions use integer frames at the project rate (24/25/30/50/60, NTSC ×1000/1001). The outgoing clip
  owns an exact overlap with the next clip on its track; transitions apply on change.
  `setTransition` moves the following clip and every later clip on the track
  together; `repairTransitions` runs after every edit (mutate, recordChange,
  dragClip) so a transition follows the actual overlap or disappears without one.
  Timeline gestures capture the pointer on the timeline container; a lost capture
  or window blur cancels them.
  Titles are PNGs cropped to their text block and positioned with the clip box
  like static stickers (both separate image overlays). Titles and stickers look
  for a free unlocked overlay track (`findOverlaySlot`) before their artwork is
  uploaded, adding an overlay track when allowed. Re-applying title artwork keeps
  the box center and the user's scale. The reference box is the one the clip shows at the playhead (`clipState`,
  clamped to the clip, so keyframed values count); the new box is written through `VideoStudioKeyframeEdit.setValues`,
  so animated values get a key. Preserve editable text/style metadata and
  use only same-origin staged media URLs.
- Bound preview media to the active/near clips during playback and release clips
  that leave that window. Preserve both players for an actual transition overlap;
  backward seeks must rehydrate released media and dispose must release all media.
  Dissolves, wipes and fade through black compose the clip pair in a track layer like the export's xfade
  (`VideoStudioPreview.rules.transitionPair` includes `black`; the 2D painter mixes out·w.out + in·w.inc + opaque
  black·w.black with `fadeBlackWeights`), so fade through black darkens the tracks below too, in both painters.
  Empty areas are black.
- A title's PNG is derived from its text and style. Edits mark the clip stale and
  start a per-clip 900 ms debounce (`markTextStale`), independent of the selection.
  Commit generated artwork only if its project, clip, text, normalized style and
  source asset still match and both the per-clip and the global Apply revision are
  current. The commit amends the current state without its own undo step; the text
  edit's pre-edit snapshot lives on `s.textBefore` (never on DOM nodes) and enters
  history when the field commits or another edit starts. Undo/Redo bump the global
  revision, cancel debounces and regenerate restored titles whose PNG key no longer
  matches (`resyncArtwork`). Results arriving during a drag wait for its end
  (`retryArtwork`); close, project switch and export await `flushArtwork`. While a
  title field or slider is being edited, re-renders only update the status line.
  Await PNG rendering before upload. Style comparison must ignore JSON key order
  and omitted default values. `refreshProject` waits for a running save and reads
  again if a save started meanwhile.
- Keep editor shortcuts off native controls: Space on buttons/links remains native,
  default-prevented events and unknown Ctrl/Meta/Alt shortcuts are ignored, while
  drawer Escape/Tab focus handling runs before control guards. Ctrl+Z remains
  available for editor Undo without intercepting text-field Undo. Clip edit and zoom keys act only in the edit workspace,
  keyframe keys not in export. Plan and start take no editor key except Ctrl/Cmd+S (in plan it saves the plan).
- Offer/send AI aspect ratio only when the provider supports it (MiniMax currently
  does not). Localize stable job error codes; a terminal
  `external_status_unknown` warning takes precedence over retry-safe failure text,
  but a running job must not show that warning.
- Prioritize the preview and full-width timeline. `wireResize` in `video-studio-workspace.js` fits the timeline to
  the window, picture aspect ratio and visible tools; it alone writes `--vs-timeline-h` and `--vs-top` (the header counts there only while it stands in the app), and other
  parts call `P.fit(s)`. Clamp a saved height to the available space without overwriting it on window resize; the same holds for
  the panel widths of the splitters `[data-split="library|inspector"]`. Drag or use the arrow keys to adjust, double-click
  or press Enter to restore automatic sizing. Measure the monitor controls against `vs-center`, with image tools above the
  picture and transport below.
- Library and inspector toggles work in read-only mode too. Above 920 px their state is kept per viewer in `s.view`;
  narrower it belongs to the window. Closing a panel must preserve its contents. At 920 px or less the inspector opens as
  a keyboard-dismissable drawer above the timeline.
  Width queries on `vs-library` choose the columns of the list, which never scrolls
  sideways: 640 px or more shows all, below that the frame rate, codec and use go, below 420 px one column stays beside the
  name; the sorted column always stays (`[data-assets][data-sort]` and the cells' `data-column`). At 231 px or less grid
  and list become rows with a small picture, name and facts. Use
  the real Standard/Fruity theme tokens and all sixteen Desktop locale dictionaries. Verify UI behavior with
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopVideoStudioBrowser$'` (its phone pass checks 390x844,
  390x640 and 650x900 in both themes, hit-tests every button of the bar and of More, and saves `phone-*.png` to `AURAGO_VIDEO_STUDIO_SCREENSHOTS`),
  `go test ./ui -run 'TestVideoStudio(Helpers|TimelineEdits)$'` and the real-FFmpeg
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestVideoStudioBrowserRealExport$'`.
- Phone layout (`video-studio-phone.js`, `-phone.css`): `P.isPhone(s)` is true at 650 px width or less, or 420 px height
  or less (a phone on its side); style sheets use `@container vs-app (max-width: 650px) or (max-height: 420px)`. Never test
  650 px alone in a shared file.
  - The bar (Media, Titles, Effects, Clip, More) opens the desktop panels as sheets under the picture: `P.openSheet(s, id)`
    and `P.closeSheet(s, {focus, animate})`; `s.sheet` is `media|titles|effects|stickers|transitions|ai|clip|more` or `''`.
    A tool that works in the picture or the timeline (crop, mask, speed lane, source monitor) closes the open sheet. A new
    function needs a place in the bar, a sheet or More (`buildMore`), and a press area of at least 40 px.
  - Fingers: `P.touchDown(s, event)` tells the timeline what a press is. A swipe scrolls, a tap selects, the end handles of
    the selected clip trim, a long press opens the menu or carries the clip, two fingers zoom around their middle. A slider
    changes only on a sideways swipe or a tap, so a sheet can be scrolled across it. Each edit stays one undo step.
  - On its side the picture stands on the left, the timeline and the sheets on the right, and the bar is a vertical rail.
- Without a project (zero projects or the feature switched off) the start workspace shows; `renderEmptyProject`
  (`video-studio-start.js`) empties the timeline and sets `vs-without-project` on `.vs-app`, which `renderUI` clears once
  a project loads. With zero projects the page shows the card `[data-no-project]` with New project.
  `TestDesktopVideoStudioStartMenuBrowser` asserts the card is visibly hit-testable at 1280x800 and 1910x760 in both
  themes. A project without clips shows the ways to begin in `[data-preview-empty]` (`P.renderPreviewEmpty`).
- Plan workspace (agent-planned clips, slice 1; spec `docs/superpowers/specs/2026-11-23-video-studio-plan-mode-design.md`
  §6) adds two globals, not `VideoStudioParts` members. `VideoStudioPlan` (`video-studio-plan.js`): `install(s)` (from
  `appRender`; host listeners with `s.abort.signal`), `sync(s)` (from `renderToolbar`: shows `[data-plan-switch]` only
  with an open project and `status.plan.enabled`, leaves plan mode otherwise and, in plan mode, loads the plan again on a
  project change), `setMode(s, on)`, `view(s)`, `load(s, conditional)`, `flush(s)` (the window close guard awaits it),
  `startAgent(s, body)`, `stopAgent(s)`, `jobsChanged(s)`, `dispose(s)` and the pure `totalSeconds(plan)` (Σ `use_seconds`
  minus the blend overlaps). `VideoStudioPlanBoard` (`video-studio-plan-board.js`, DOM only, draws from `view(s)`):
  `render(s, view)` patches the page in place, so the focused field, its caret, the scroll position and a playing
  narration stay; `placeIssues(view)`, `openStart`, `openRevise`.
  - Mode: `s.planMode` is per window session (default edit, never stored) and follows the `plan` workspace. The board
    `[data-plan-board]` replaces library, viewer, inspector and timeline; dialogs and Escape still work.
    On phones the plan is reached through More and has a back button.
  - Requests: GET `…/projects/{id}/plan` on entering plan mode (404 = empty state, or the unsupported state when
    `status.plan.supported` is false; 409 `plan_invalid` = the empty state with a damaged-plan notice, whose create
    sends `replace: true`). While `plan.status` is `planning` or `agent.state` is `running` the board is
    read-only and polls every 2 s with `If-None-Match` (304 keeps the board as drawn). POST `…/plan/agent`
    `{mode:'create', idea, target_seconds, language}` (`language` = the UI language; "Plan again" adds
    `replace: true` after its dialog) or `{mode:'revise', scene_id, note}`; POST `…/plan/agent/stop`.
  - Saving: text and number fields write the model on `input` without a redraw; selects write on `change` and redraw
    when the card changes shape. One PUT with `If-Match` 800 ms after the last edit (one in flight; a newer edit saves
    after it). A 412/428, `file_conflict`, `plan_not_found`, `plan_invalid` or a 409 `plan_agent_running` shows a notice
    and reloads the plan; `project_size_limit`, a 403 (read-only) and other failures show their own notice. Issues from
    every response render at their place (`scene_id` picks the scene, the code picks the slot, a missing slot falls back
    to the scene; title, prompt and narration issues stand in the scene's row, the others in the side panel with a link in
    the row; plan-level issues go to their section) and as the blocking count in the bottom bar, text
    `tr(s, 'plan.issue.' + code, message)`. Read-only shows the board with every field disabled and no edit or agent
    actions (only Try again on a failed load).
  - Every board control uses `data-plan-*` attributes only (the shell's handlers react to `data-action`, `data-field`,
    `data-transition` and similar names). The modal close and cancel buttons are the exception: they carry
    `data-modal-close`, which the shared modal wiring needs. Strings are `videoStudio.plan.*` in all sixteen desktop
    locales.
    Checks: `go test ./ui -run '(?i)VideoStudioPlan' -count=1` (strings, issue places) and
    `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '(?i)DesktopVideoStudioPlan' -count=1 -timeout 15m` (tour).
- Voiceover (`video-studio-jobs.js`, `video-studio-plan.js`, `video-studio-plan-board.js`): `[data-action="open-voiceover"]`
  in the library's AI tab and the entry in the import menu show only with `status.voiceover.available` and run
  `P.openVoiceover(s)`. Its voices come from `P.loadVoices(s)` (`GET …/voices`, cached 60 s per window and shared with
  the board; `force` bypasses). Submit calls `P.createJob(s, {kind:'voiceover', text, voice}, …, placeVoiceover)`; the
  hook (only while `[data-voiceover-place]` is checked) places the asset with `addAssetToTrack(s, id, '', frame)` at the
  frame captured at submit, once the refresh that loaded it ran. Board controls: `data-plan-field="audio.voice"`,
  `data-plan-action="voice"` / `"voice-all"`, `data-plan-voice`, `data-plan-audio`, `data-plan-measured`. `voiceScene`
  runs `flush` first (a failed save starts nothing), then posts `{kind, scene_id, text, voice}`; `voiceNext` runs the
  Read-all queue. `createJob` takes an optional sixth argument `onFailed(error, job)`, called when polling rejects
  (including a 404); the board passes `lost` to unlock the scene. A seventh, `onCreated(job)`, runs once the server
  accepted the job. Hiding the board (`board.hidden`) pauses its `<audio>` players. `renderJobs` calls
  `VideoStudioPlan.jobsChanged(s)` after every job list change, which runs `refreshNarration`; the 412 narration-only
  rebase is in `save()`. Plan mode also maintains a bounded undo/redo stack (up to 30 snapshots across structural edits,
  selects, and coalesced field typing) with bar controls (`[data-plan-action="undo|redo|save"]`) and `Ctrl+S` immediate
  flush. Strings: `videoStudio.voiceover.*` and `videoStudio.plan.*`. Checks:
  `go test ./ui -run '(?i)DesktopVideoStudioVoiceoverStrings' -count=1` and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '(?i)DesktopVideoStudioPlanVoiceoverBrowser' -count=1 -timeout 15m`.
- Hardening and smaller contracts:
  - WebGL compositor uses a bounded global LRU target pool (`16` targets / `128 MiB`) and clears custom LUTs on restore;
    preview sync ramps WebAudio gain via `setTargetAtTime` (falling back to direct `.gain.value` on test stubs) and
    pre-seeks `near` video elements when ready.
  - `P.exportCompositeFrame` (`video-studio-derive.js`, `[data-action="export-frame"]`) starts `frame_export` PNG renders;
    error mapping includes `budget_blocked`, `request_too_large`, `no_audio`, and `frame_export_failed`.
  - Text overlays support `outline_color`/`outline_width` in canonical `text_style` (`OutlineColor`/`OutlineWidth`); the
    effects library searches live (`s.fxSearch` for effects, `s.txSearch` for transitions, updating
    `[data-effects-groups]`); the view menu (`P.openViewMenu`) toggles safe area, title area and centre lines
    (`P.toggleGuides`, `s.view.guides`, `[data-stage-guides]`); sliders and number fields carry `data-default` for the
    reset; `VideoStudioEdit.slide` accepts linked clip arrays across tracks; the media bin has multi-select
    (`s.selectedAssets`, `[data-media-batch]`) and `Enter` key placement; shortcuts include `Ctrl+S` (save),
    `Ctrl+Y` (redo), and keyframe strip `Ctrl+C`/`Ctrl+V`. Checks:
    `go test ./ui -run '(?i)DesktopVideoStudio|TestVideoStudio' -count=1` and `node --check ui/js/desktop/apps/video-studio*.js`.

### Mission Control contract

- Mission Control is a master-detail workbench composed of
  `mission-control-schedule.js` (pure cron builder/describer),
  `mission-control-triggers.js` (grouped trigger catalog, picker, config
  panel), `mission-control-menus.js` (inline SVG icons, window + context menu
  builders), `mission-control-list.js`, `mission-control-detail.js`,
  `mission-control-editor.js` and the shell `mission-control.js`. Load order in
  `module-loader.js` is helpers first, shell last; there is no modal module.
  Keep `window.MissionControlApp = { render, dispose }` and every module below
  the desktop JS line budget.
- Mission Control UI text lives under `desktop.mc_*` (all 16 locales,
  `TestDesktopMissionControlTranslationsCoverAllLocales`); trigger labels and
  hints reuse `missions.*`, with leading legacy emoji stripped through
  `MissionControlTriggers.label`. Priorities use the emoji-free
  `desktop.mc_priority_*`, never `missions.form_priority_*`. Window menus use
  `desktop.menu_file` / `desktop.menu_view`; the trigger min-interval uses
  `desktop.rel_time_seconds` with `{{count}}`. Menu `icon` values are desktop
  icon keys (mini/Papirus); the inline `ICONS` map is for in-app markup only.
- The shell persists filter/sort/list width/collapsed state under
  `aurago.desktop.mission-control.prefs`, switches to single-pane below 720 px,
  registers a `beforeClose` dirty guard through `setWindowBeforeClose`, and
  scopes document shortcuts with `isActive()`. Local running missions can be
  cancelled via `POST /api/missions/v2/{id}/cancel`; `next_run` comes from the
  mission payload. The editor re-validates live after the first failed save.
- Operator command saves use the shared confirmation dialog and localized server
  message. Submit the confirmed payload only while the same editor revision is open.
- Aggregate Stop refuses saved durable runs before any effect. In this cancel context,
  `FLOW_DURABLE_GENERATION_CONFLICT` shows `desktop.mc_error_durable_cancel`, directing the
  user through the existing EasyDrag open action to an individual generation-checked Stop.
  Never replay cancellation, show raw server text or announce a partial aggregate success.
- History `status: unknown` is an unverified current state, not Idle or Running. Do not promote
  `last_known_status` to a current claim or show stale output/error prose and elapsed duration.
  Use the neutral Unknown label; confirmed terminal history keeps its existing result/output.
- `.vd-mc [hidden]` forces `display: none` because module display rules
  otherwise beat the UA hidden default; keep the stylesheet theme-native
  (`--vd-theme-*`, `--vd-accent`) and free of dark-only literals. The colour
  reset is `.vd-mc :where(button) { color: inherit }` at (0,1,0) so
  single-class button colours (link, back, tab, quick action, danger) apply,
  while `.vd-mc button { font: inherit }` keeps (0,1,1); accent and danger
  text on buttons and links uses `--mc-accent-ink` / `--mc-danger-ink`, never
  the raw accent or `#e5484d`.
- Verify with `go test ./ui -run 'MissionControl|RelTime'`,
  `npm run test:mission-control` (schedule, plus flow missions on a stub DOM in
  `scripts/test-mission-control-flows.mjs`), `npm run test:dashboard-cron` and
  the opt-in `TestDesktopMissionControlBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`).

### App theme bridge contract

- App materials. An app paints its structural regions from the `--vd-mat-*`
  tokens of the active theme, with its old value as the fallback, for example
  `background: var(--vd-mat-side, var(--ss-panel));`. The roles are canvas (app
  root and work area), bar (headers, toolbars, tab and status bars, rulers),
  side (sidebars, libraries, inspectors), card (cards, tiles, dialogs), well
  (recessed editors, lists, tables), field (inputs), btn and primary (buttons),
  selected and hover (selection), and heading, label and divider (type and
  rules). The adoption rules, the vocabulary and the test list are in
  `documentation/desktop-themes.md` (App materials). Skins with their own palette
  stay out of the material layer and read no `--vd-mat-*` token: the Radio receiver
  (`radio.css`), RTL-SDR, ESPSDR, TeeVee (`teevee.css`), Galaxa (`galaxa-deluxe.css`),
  Retro Games, Minigolf (its `--mg-*` aliases read the `--vd-theme-*` bridge
  tokens) and the Home Assistant switchboard
  cabinet (`ha-switchboard.css`). `desktop-app-common.css` forces no role on the
  regions that apps paint themselves: every app paints its own bars, sides, fields,
  buttons, cards, dialogs and roots in its own stylesheet, so its role wins. The file
  keeps a zero-specificity `:where()` default for those regions (the text colour, and
  the border colour of the whole-app containers and chips), a field fallback for plain
  inputs in the dialog roots, the modal overlay backdrops (`!important`), the alias
  groups of the apps that map their own tokens (`--cam-*`, `--cs-*`, `--nc-*` and
  similar, `!important`), the SDK toast (`.ad-toast`) as a card (`!important`), and
  shared geometry: toolbar padding and gap, control height and button type. Generic
  `.vd-toolbar` and `.office-toolbar` take the bar material.
  Do not add a selector of an app that paints itself to a bridge group, the
  app's role would lose. New apps adopt the tokens the same way, and
  `TestDesktopAppMaterialsAdoptedByApps` (`ui/desktop_app_materials_test.go`)
  fails for every stylesheet that `commonAppStyles` or `DESKTOP_APP_ASSETS` loads and
  that reads no `--vd-mat-*` token, unless it is listed in `desktopAppMaterialsExempt`
  (vendor CSS, the theme-independent skins above, `go2rtc-source-form.css` with no
  painted region). Kaggle, the QR dialog and the GOG source panels adopt the tokens.
- Everyday apps Writer/Sheets, Todo/Calendar, Settings, Calculator, Chat, File
  Manager, Mission Control, Software Store, Gallery, Notes,
  Viewer, Looper, Cheater, People, Launchpad, Zipper, Pixel, Log Viewer,
  System Info, Pet Picker, Personal Radio (the Radio receiver skin, `radio.css`,
  stays out), Camera, Code Studio, Network Cameras,
  Noisemaker, Live Speech, Homepage Studio, Game Maker, OpenSCAD, the Webamp
  launcher, Chess chrome, Nasscad, Mailer and Infra paint from `--vd-mat-*` (see the first bullet) and read `--vd-theme-*` for chrome,
  panels, controls, borders, and shadows. Infra's two stylesheets are held to that by a Node guard in
  `scripts/test-infra-ui.mjs` (spec §12): no hex or literal colour functions outside `color-mix()`, no named colours, no
  `--vd-font` (use `--vd-font-ui`), no uppercase or monospace labels, no `[data-theme…]` selectors, and every `transition` or
  `animation` sits inside `@media (prefers-reduced-motion: no-preference)` on selectors that start with
  `body:not([data-animations="false"])`.
- Fixed accents: an app that paints text on the raw accent exposes a root
  token that a fixed-accent skin overrides in an App tokens rule of its
  skin file (`.vs-app` `--vs-accent-strong`/`--vs-accent-hover`); Code Studio
  takes `--vd-accent-contrast`; Mission Control
  mixes `--mc-accent-ink` (30 % accent) and `--mc-danger-ink` (60 % danger,
  45 % under `[data-scheme="light"]`) with `--vd-text` instead and needs no
  skin rule.
- Standard and Fruity neutrality: a re-key of their shell tokens (the core tokens in `desktop-base.css` and the `--vd-theme-*` bridge in `desktop-shell-overrides.css`) must keep every `reports/desktop-audit-browser/` screenshot from `TestDesktopAuditAppearanceBrowser` pixel-identical. The app material sets in `css/desktop-materials.css` decide how app interiors look in Standard and Fruity, so a change there is a visual change: review it with the survey harness (`reports/desktop-app-materials-2026-10-31/`) instead of the pixel check.
- Apps read the colour scheme from `document.body.dataset.scheme` (`light` or `dark`), never the theme id, and observe `data-scheme` together with `data-theme` and `data-fruity-mode` to re-theme live (Code Studio editor, CYD Creator code, Layerling, Leafy). The Fruity check (`dataset.theme === 'fruity'` with `fruityMode`) is only a fallback for harnesses that set `data-theme` directly. Verify `TestDesktopThemeRegistryShellUsesCapabilities`.
- Calculator programmer display (`.vd-calc-prog-display`) and history chrome
  paint from the `--vd-mat-well` surface with `--vd-theme-panel-bg` as the fallback. HEX,
  DEC, OCT, and BIN labels stay muted. Do not put `.vd-calc-base button.active`
  or `.vd-calc-tabs button.active` in a bridge group of `desktop-app-common.css`.
- Writer page content may stay on a light paper surface (`--vd-editor-page-bg`);
  toolbars, status bars, and sheet chrome follow the active desktop theme.
- Chat user bubbles may keep an accent wash (`--vd-theme-accent-soft`); agent
  bubbles use theme panel material instead of fixed white glass.
- Quick Connect is a theme-independent console deck. Its whole interior is painted
  from the `--qc-*` tokens of `ui/css/desktop-app-quick-connect.css`, which must not
  read `--vd-mat-*` and is listed in `desktopAppMaterialsExempt`
  (`ui/desktop_app_materials_test.go`). The only theme input is `--vd-accent`, which
  becomes the HUD colour (`--qc-ph`); the phosphor switch can replace it with fixed
  Green, Amber or Ice. Connected, connecting, error and idle colours are fixed
  (`--qc-ok`, `--qc-warn`, `--qc-err`, `--qc-text-dim`) and never follow the accent.
- The built-in Terminal screen may stay on a dark terminal surface (the Modern
  screen's theme-derived background, which falls back to the built-in dark
  background when the theme has no well colour; retro screens keep their own dark
  backgrounds); toolbars follow theme.
- Gallery thumbnails (`.vd-gallery-thumb`), the info-panel preview
  (`.vd-gallery-info-preview`) and the lightbox stage (`.vd-lightbox-stage`)
  may stay dark for media contrast; card chrome, toolbar, info panel and the
  lightbox bar follow theme.
- Cheater code blocks keep a dark readable code surface (`--cheater-code-bg` /
  `--cheater-code-fg`); app chrome uses `--vd-theme-*` through `--cheater-*`.
- People status badges keep semantic colors (`#e8a020` / `#6495ed` / `#32cd32`);
  danger stays `#e74c3c`. Accent-on-white remains on primary People buttons.
- Zipper local `--zipper-*` aliases map to `--vd-mat-*` tokens with `--vd-theme-*` fallbacks; the in-app preview
  overlay uses `--vd-theme-panel-bg`.
- Pixel canvas, checkerboard, and image viewport stay a dark work surface
  (`#0e1117`); toolbars, rails, panels, and dialogs follow theme via
  `--pixel-*` aliases.
- Log Viewer level colors and log-line semantics stay readable; toolbar,
  sidebar, and pane chrome use theme tokens. System Info gauge and chart
  accents may stay.
- Radio keeps its compact 1980s stereo boombox independent of Desktop themes.
  Scope chrome to `.vd-window[data-app-id="radio"]` and retain shell menus and
  resize handlers. `radio.css` positions the speakers, cassette and spindles
  from the three-panel 3:1 `ui/img/radio/boombox.webp` (original ImageGen art).
  Keep presets and the narrow-window picker in sync, including empty favorites.
  Tuning only selects. Before the first stream, Play and Favorite act on the
  previewed station. Afterward they follow the current stream and pressing
  the tuner activates a selection. Late catalog/stream results and disposal
  must not resume playback. Animate reels and decorative meters only during
  playback and honor reduced motion. Verify `TestDesktopRadioBrowser` at
  360 × 540 and check six visible stations at the 960 × 660 default.
- RTL-SDR owns a theme-independent graphite receiver skin scoped under
  `.sdr-app` with local `--sdr-*` tokens and its own label/display faces. Keep
  all `.sdr-*` out of the theme bridge; the shell window chrome stays native.
- Camera viewport stays black (`#000`) for live preview; toolbar and controls
  use `--cam-*` aliases mapped to `--vd-theme-*`. Error banner keeps semantic
  danger colors.
- Network Cameras live tiles and detail video stay dark viewports (`#05080d` /
  `#030509`); toolbar, cards, and modal chrome use `--nc-*` aliases mapped to
  `--vd-theme-*`. Online/offline and danger badges stay semantic.
- Noisemaker primary actions (create, play, brand mark) use the theme
  material primary (`--vd-mat-primary` with its text, border and shadow).
  Genre stripes and the favorite mark use theme semantic colours and
  `--vd-mat-accent-2`. Chrome, library cards and the player bar use `--nm-*`
  aliases mapped to `--vd-theme-*` and `--vd-mat-*`. Cover play overlays may stay dark.
- Live Speech canvas FX stay decorative; the lab panel and realtime surface
  use `--vd-theme-panel-bg`. While the FX run, `live-speech.js` puts
  `is-fx-on` on `.vd-live-speech-app` and the header, lab panel and realtime
  panel turn glass over the canvas (`color-mix` of the `--vd-mat-*` card/bar
  tokens with `backdrop-filter` blur, denser in the light scheme); with the
  FX off they are opaque again.
- Homepage Studio preview letterbox (`.vd-hp-preview-zone`) and the website
  paper panel (`#f8fafc`) stay work surfaces; chrome uses `--hp-*` aliases
  mapped to `--vd-theme-*`. Icon filters stay light/dark aware. History type
  colors stay semantic.
- Game Maker preview checkerboard and iframe stay dark (`#0d0e14` / `#050509`);
  chrome uses `--gm-*` aliases mapped to `--vd-theme-*`. Brand purple/teal
  (`--gm-accent`, `--gm-accent-2`) and status badges stay.
- OpenSCAD chrome uses `--oscad-*` aliases mapped to `--vd-theme-*`. The 3D
  preview letterbox and panel stay dark work surfaces (`#071018` / `#050a10`);
  `light-preview` may flip the panel to `#f2f6f8`. Warm/danger and accent-on
  `#061014` stay semantic. Icon filters stay light/dark aware. Do not put
  `.oscad-primary` in a bridge group of `desktop-app-common.css`.
- Webamp launcher chrome paints from `--vd-mat-canvas` with `--vd-theme-app-bg` as the fallback. The embedded Winamp player skin
  stays authentic and stays out of this bridge.
- TeeVee is a theme-independent wood/metal CRT receiver. Its visual source is
  `documentation/assets/teevee-retro-reference.png`; retain the real shell menus
  and window actions. Keep all `.teevee-*` out of the theme bridge.
  CRT bezel/tube proportions follow the reference at every window size; fit the
  initial receiver bounds proportionally to the desktop, then enforce the
  1140x540 minimum so the left sidebar stays visible, including session restores.
  On smaller desktops, phones and tablets, use the native container-responsive
  layout without forcing a wide workspace; the tube remains proportional
  independently of window bounds.
  Free header space, including the decorative model logo, stays draggable.
  Hide the on-tube fullscreen button two seconds after the first `playing` event
  per stream; tube hover or keyboard focus reveals it. Reset the timer on source
  reset/stop/disposal, and preserve this behavior with reduced motion enabled.
  Material and icon provenance lives in `ui/img/teevee/README.md`. CRT and glass
  have separate, persisted View switches. The one existing video element owns decoding/audio;
  `teevee-crt.js` owns only rendering. Blocked texture access or WebGL failure
  preserves native playback with a labelled basic filter. Never force CORS or
  globally proxy all streams to enable effects. Explicit reconnect applies only
  to the current station. Cancel renderer work while hidden/minimized and dispose
  callbacks, observers and GPU resources. Keep `playbackID` and catalog guards.
  Browser DPR checks await decoded-frame buffer resizing rather than a fixed delay;
  retain the 1920x1440 buffer caps and native playback checks.
- Chess chrome uses `--chess-*` aliases mapped to `--vd-theme-*`. The wood
  frame (`--chess-board-frame*`) and felt (`--chess-felt`) stay the board
  surface; the six skins override them per `data-chess-skin`. Warn/danger/good
  stay semantic.
- Nasscad shell paints from `--vd-mat-canvas` with `--vd-theme-app-bg` as the fallback; the bundled iframe viewport stays
  `#111318`.
- Wikipedia (`local-wikipedia`) chrome and article iframe (`.lw-frame` +
  injected `#aurago-lw-theme`, `data-lw-scheme`, `skin-theme-clientpref-*`)
  follow the active Desktop theme's `--vd-mat-*` / `--vd-theme-*` colors with
  contrast-checked links and dark-mode math/invert filters, updating live on
  theme changes without reloading the frame.
- Sysworld HUD uses `--sw-*` aliases mapped to `--vd-theme-*`. The 3D canvas
  and vignette stay a dark work surface (`#020208`). Brand cyan
  (`--sw-accent`), event/tone semantics, and `.sw-btn.active` stay. Do not put
  `.sw-btn.active` in a bridge group of `desktop-app-common.css`.
- The narrow Sysworld layout measures the control bar and publishes its height
  as `--sw-bar-h`; the inspector, plan, tour, message, street help and the rail
  height derive from it. Do not hard-code a bottom offset for those panels.
  The email export in that bar is the same envelope icon as in every other app.
- Galaxa remains excluded.

### Desktop Phase 3 contract

- At 540 px and below, the Standard taskbar keeps the window overview and running
  app buttons reachable, moves tray controls into its More group, and leaves
  pinned-only launchers in Start. Its open state participates in frame-reported
  shell-menu dismissal. Escape closes More, restores focus to its trigger, and
  consumes the full key sequence through keyup so an active SDK frame receives
  no unmatched Escape. Verify both themes at 320, 390 and 430 px, then measure
  the Standard taskbar at 431, 460, 480, 540 and 640 px with
  `TestDesktopCompactTaskbarBrowser`.
- Standard-theme taskbar window buttons and Fruity dock app buttons show a
  hover/focus thumbnail preview (`.vd-taskbar-thumbnail`) for windows on the
  active space only. Compact viewport and coarse-pointer layouts disable
  previews. Dock hover must not call `findExistingAppWindow` (that switches
  spaces). Win/Meta+Arrow snaps the active window; Ctrl+Alt+Arrow keeps
  cycling spaces.
- Thumbnails use inert sanitized DOM when suitable; sensitive/editable content,
  iframe-heavy windows and live canvas/media use icon/title replacement cards.
- `AuraDesktopMediaSession` owns OS media handlers/metadata. Registrations are
  owner-bound; disposal releases only that owner. Priorities are Personal Radio
  100, native Audio Player 60, WebAmp 50 and Radio/TeeVee/RTL-SDR 10. Metadata
  refreshes do not steal ownership. Radio direct streams use native no-CORS
  audio; background TeeVee playback remains intentional. No global volume control.
- Chess disposes its AudioContext and scheduled tones. Galaxa cancels RAF while
  inactive and restarts at most one loop on visibility/focus return. Gallery
  errors use translated messages; Detective renders invalid URLs as text.

- `aura-drift-*.js` implements Aura Drift, a first-party offline Virtual Desktop racer:
  a three.js 3D view (default) with a Canvas 2D fallback. The `aura-drift` entry in
  `js/desktop/core/module-loader.js` loads `vendor/aura-drift/three-runtime.js` (three.js
  0.188.0 IIFE) first, then the app modules in the load order of `module-loader.js` (that list is
  the authority; it includes the career, surface, foliage and city modules), and last `aura-drift.js`, which exposes
  `window.AuraDriftApp = { render, dispose, stats }`. Shared state lives on
  `window.AuraDriftCore` (`CARS` 8, `DRIVERS` 8, `WEAPONS` 27, `TRICKS` 16, `MODES` 7,
  `QUALITY` tiers, `CAMERA_MODES` chase, high, drone, bumper, `CAR_VIEW` body heights).
  To stay below the 1100-line JS budget, `aura-drift-spider-ai.js` owns the spider loop planner
  (`AD.SPIDER_SIM`), `aura-drift-weapon-meshes.js` builds 3D weapon/hazard meshes,
  `aura-drift-fx-resources.js` owns `CAR_GEO`, `FEATHER_SETS`, `stepParticles` and `createSkidRibbon`,
  `aura-drift-shell-support.js` owns the stale-loader guard (`AD.shellMissingModules`), the no-op
  post pass, the menu labels and the daily seed, and `aura-drift-cars.js` owns `AD.drawWeapons2D`.
- `aura-drift-envmap.js` owns the sky shader and the PMREM environment (`AD.skyMaterial`, `AD.buildEnvMap`).
- `aura-drift-pictures.js` owns the painted picture pack (`ui/3d/aura-drift/pictures-v1`: driver
  portraits calm and angry, the marshal, the weapon icon sheet and the brand mascot sheet): it loads once
  on first use, scales every picture once per device pixel size, draws a neutral stand-in until then
  (`AD.drawPortrait`, `AD.drawWeaponGlyph`) and hands the DOM self-repainting canvases
  (`AD.driverBadgeNode`, `AD.weaponIconNode`). Users hold it with `AD.acquirePictures` and
  `AD.releasePictures` (the HUD, the last release calls `AD.disposePictures`). Guard:
  `scripts/test-aura-drift-pictures.mjs`.
- Roadside boards: `aura-drift-look.js` (second block, `AD.boards`) paints the sponsor boards (1280x448)
  and the comic sign atlas (2048x1024); `aura-drift-props.js` mounts them and repaints when
  `AD.boards.ready()` settles. The board painters live in `aura-drift-look.js`, not in props.
- `aura-drift-garage.js` owns the garage showcase (`AD.createGarage`), used by the 3D renderer.
- `aura-drift-paint.js`: car paint material: lacquer, flakes and sliding roadside reflections (`AD.paintReady`, stub).
- `aura-drift-pickups.js` owns the 3D drawing of item boxes, surprise gifts, their pickup burst and both boost
  pads (`AD.createPickups`, instanced, one material per part; the low tier drops the inner glass, motes and light
  quads). The simulation keeps positions, radius and respawn. Blends must leave the target alpha alone (wet road
  mirror). Pure part `AD.pickupMath`, guard `scripts/test-aura-drift-pickups.mjs`.
- `aura-drift-wet.js`: wet road: puddles, ripples and neon reflections (`AD.wetReady`, stub).
- `aura-drift-flames.js` (`AD.createFlames`, fixed pools, one draw call each): exhaust shells, shock discs,
  road pools and, on high and ultra, tail-lamp trails while boosting. Called by `aura-drift-fx.js`.
- `aura-drift-ambient.js` (`AD.createAmbient`, `gl()` quality): birds, motes, drones (metro), tumbleweeds,
  light shafts, harbour and metro searchlights, placed once from the seed and animated on the GPU. It is built
  once with the full amount; a tier change only sets draw counts (a rebuild cost 250 ms mid-race). Clouds
  and gusts are not here: they are `AD.atmos` in `aura-drift-sky.js`. Ground light at night is in
  `aura-drift-terrain.js` (`LAND_GLOW`). Not in `AD.sceneReady` (no `ready` promise).
- `aura-drift-heroes.js` (`AD.createHeroes`, `AD.heroBudget`, `AD.HERO_PACK`): eight textured hero props in
  corner groups, pack `ui/3d/aura-drift/heroes-v1`. Two levels per model, instanced, near and far instances
  with a fade. Its `ready` promise is part of `render3d.sceneReady()`.
- `aura-drift-fx-weapons.js` (`AD.createWeaponFx`, `AD.carRim`): frost decals and ice shards, oil film, the
  disco cones, spots and mirror ball (the sky only tints the hemisphere light for disco), popcorn, stun arcs
  over a stunned car and the overdrive rim. Presentation only, fixed pools.
- `aura-drift-pickups.js` (`AD.createPickups`, `AD.pickupMath`): item boxes, gifts, the burst shards and
  boost pads (super-turbo lightning plate). Draws the `fs.crates` and `fs.pads` of the simulation; never
  writes them. Low tier: one opaque box, no shell, no glow, no pad spill. Shadows for boxes and gifts only
  on `gl.casters === 2`. `AD.pickupMath` is also used by `aura-drift-zombie-view.js` (the road work
  barrier stand-in of the zombie is built from its rounded solids). No `ready` flag, no test of its own.
- `aura-drift-celebrate.js`: finish fireworks, confetti and podium light (`AD.celebrateReady`, stub).
- `aura-drift-space.js` (`AD.createAudioSpace`, `AD.AUDIO_SPACES`): the stage between the sound sources and the
  master. One input per kind (engine, sfx, amb, world, music, ui, hit, send). `SPACES` holds the reverb per
  biome and the `trim` in dB that brings a normal race to about -16 LUFS; `covered` is the short dense
  space under a bridge deck. Engines get a 4.8 kHz presence dip of -4.5 dB; music ducks by up to -5.5 dB
  while racing. Pass-by air of the roadside objects walks `AD.passPoints`.
- Career: `aura-drift-career.js` holds the pure rules (24 events, stars per goal, chapter gates,
  ranks, storage key `aurago.desktop.aura-drift.career.v1`); `aura-drift-ui-career.js` draws the
  chapter map, event card and podium. Guard: `scripts/test-aura-drift-career.mjs`.
- Surfaces and scenery: `aura-drift-surfaces.js` (`AD.surfaces`, stand-ins until the WebP arrives),
  `aura-drift-foliage.js` (card trees, treeline), `aura-drift-city.js` (Big City towers and street).
  Guards: `scripts/test-aura-drift-surfaces.mjs`, `scripts/test-aura-drift-foliage.mjs`.
- Aura Drift budgets (the validators are the authority): each car GLB at most 1.75 MiB and 36 000 triangles,
  car pack 14 MiB (`cars-v2`); `v1` kit 18 MiB; hero pack 5 MiB (`heroes-v1`, validator in
  `scripts/test-aura-drift-heroes.mjs`); picture pack 2 MiB (`pictures-v1`); songs 12.5 MiB in all (ten
  songs at 102 kbps), sfx 7 MiB, engines 2.5 MiB, manifest 192 KiB (`build-aura-drift-audio.mjs`).
- Must not break in Aura Drift:
  - The one text sprite rule: every HUD label is a cached sprite painted on a CPU canvas
    (`{ willReadFrequently: true }`, the `CPU` constant of `aura-drift-hud-widgets.js`). On an accelerated
    canvas Chrome sometimes draws the letters of a label that is new in this frame before the glyph atlas
    holds them, and the broken letters then stay in the cache. Never paint HUD text on a GPU canvas.
  - `AD.atmos` (`aura-drift-sky.js`) owns the shared clock and noise (`uAtT`, `uAtNoise`, `uAtCloud`) and the
    gust function (`gustGlsl`). Grass, trees, road shadows and ambient layers take these uniforms; a second
    clock would make the grass and the trees gust out of step.
  - `render3d.sceneReady()` waits for the parts of the scene: flora pack, heroes, pet decor, landmarks,
    spider, zombie, terrain, road, biome, surfaces and the shader compile. A new part that is first drawn
    in the opening race frames must join that list, or the intro swing stutters.
  - Pickups and the other effect layers read `race.features` and never write it (presentation only).
- Simulation: fixed 120 Hz via `AD.createScheduler` with a five-substep clamp. Only the seeded
  PRNG (`race.rng`, features rng) drives `AD.stepRace`, so input tapes replay identically at
  30, 60 and 144 render FPS. Presentation never writes simulation state; the ghost runs with
  `race.muteEvents` so it makes no sound or events. Physics, tricks and style never read the
  clock or `Math.random`.
- Steering contract: the chase camera rotates with the car heading, so holding right moves the
  car right on screen in every mode. The 2D fallback rotates the world (`AD.screenRotation`).
  The earlier fault was a fixed north-up camera, not the physics. Guard:
  `scripts/test-aura-drift-camera.mjs` and `TestDesktopAuraDriftSteeringBrowser`.
- A rival at the camera or between camera and player is taken away fully and quickly (`AD.carCamFade`, measured to
  its body, with hysteresis in the actors). Do not leave a trace: even 4 % keeps its lamps and contact shade.
- In GLSL never give `pow` a base that can be negative or rounds below zero: square by multiplying, clamp a dot first.
- Control feel (Andi's play-test): short corrections must be restrained, while a held key may
  wind on the full wheel lock. `readInput` tracks uncurved `rawSteer` (`AD.digitalSteer`)
  separately from `AD.steerCurve` (progressive, `AD.STEER_LINEAR` = 0.60, odd/clamped, ±1 still
  full scale) so holding a key reaches ±1 without feeding back into a ~0.64 cap; reset `rawSteer`
  on race start, menu, pause and focus loss. The AI writes its controller output straight into
  `stepVehicle`, so it shares the solver but not the keyboard ramp. `aura-drift-physics.js` owns
  the wider lock (`MAX_STEER` 0.58 rad), clamps longitudinal load transfer to ±0.15 g so
  throttle/boost keep front steering bite (`muFront` gently blended with `steerK`), and keeps
  `SPEED_TAPER` at 0.018 (a changed taper breaks the drift medal calibration); `cos(delta)` keeps
  full-lock cornering from getting stronger. `AD.SURFACES` keeps off-asphalt loose grip above 0.45
  and `aura-drift-core.js` floors weaker cars' handling stats while boosting pad/nitro/drift
  thrust. `stepActor`/`outroStep` sample the track after `stepVehicle`/`stepAir` moves the car
  and `AD.resolveWall` applies identical impact-scaled deceleration (`WALL_KEEP_BASE`..`WALL_KEEP_MIN`)
  and continuous scrape drag (`WALL_SCRAPE_RATE`) for player, AI and ghost. Bump `AD.GHOST_HANDLING`
  (`7` after post-step wall resolution and impact-scaled barrier slowdown) with every handling,
  booster or elevation/physics change: older tapes cannot replay. Guards: the tap, ratio,
  wheel-lock, full-throttle cornering, nitro punch, one-g and wall-parity checks in
  `scripts/test-aura-drift-physics.mjs`, plus the camera and browser direction checks above.
- Time-trial delta: `aura-drift-hud.js` shows the live gap in seconds against a reference lap
  under the sector boxes (green ahead, red behind, centre-zero bar). The reference is the
  running ghost when one is on track, otherwise the player's fastest completed lap of the race.
  Both traces are lap-relative, sampled once per HUD render and never written back, so the
  delta is presentation only. Each side is measured from its own line crossing (`traceTimeAt`
  at position 0), which cancels the standing start of lap one. The signed distance
  `car.progress` starts at `s - L` on the grid and counts `car.lap * L + s` after
  the first crossing. Use it for standings and elimination, never wrap a lead at
  half a lap. The HUD leaves time gaps open until both cars cross the line and
  the trailing car moves. Verify `scripts/test-aura-drift-hud.mjs` and
  `scripts/test-aura-drift-modes.mjs`.
  A lap becomes the reference only when it has samples and beats the stored time, so a starved
  frame cannot replace a good reference. `tally.topSpeed` (m/s, the deterministic maximum of
  `v.vx` in `stepActor`) feeds the `aura_drift.result.top_speed` results row, and the empty
  weapon slot draws a dim crate plate instead of a dashed placeholder. `aura_drift.hud.delta`
  and `aura_drift.result.top_speed` are required in all sixteen locales.
- Weapons (`aura-drift-weapons.js`, `aura-drift-projectiles.js`, `aura-drift-weapon-meshes.js`): forward projectiles (`rocket`,
  `mg`, `ducks`, `harpoon`, `shrink_bolt`) inherit shooter-relative forward speed so they overtake full-speed
  racers; `emp_charge` and `rail_charge`/`rail_aim` track the live shooter during charge; `air_horn`
  and `glove` shove rivals ahead laterally instead of boosting them forward; `hit`-source launches
  land with `wobble`/`crash` and never award perfect-landing bursts, nitro or tricks; `aura-drift-actors.js` `POOLS`
  includes `'bubblegum', 'stink', 'stinkShot', 'sticky', 'banana', 'trampoline', 'anvil', 'anvilShadow', 'shrinkBolt'`
  so all 3D weapon meshes recycle cleanly. Four slapstick gadgets join the mean three (`stink_bomb`,
  `nitro_thief`, `sticky_bomb`): `banana` (2 slippery peels dropped behind, 0.15 s arm, owner safe 1 s, spins rivals),
  `trampoline` (3-use spring pad dropped behind: bounces rivals into `hit`-source air, launches owner safely via `ramp`),
  `anvil` (`anvil_shadow` bullseye tracked until T-0.40 s, 0.95 s drop, flattens exposed cars under it with `v.squashed` for 1.6 s)
  and `shrink_ray` (homing `shrink_bolt` setting `v.shrunk` for 4.5 s: smaller car rig, reduced steer/top drive and `0.45x` collision mass
  in `resolveCarPair`). `AD.lockTarget` provides read-only live targeting for the HUD lock reticle; `AD.applyHit` tracks a 10 s
  `hitStreak` (x2+ emits `hit_streak` with `160 * streak` style points) and `updateProgress` awards `clean_lap` (+300 style points
  outside `drift_attack`) when a lap finishes with zero wall contacts. AI marshaling (`ai.pinnedTime > 2.6`) clears wall-pinned
  cars promptly. Guard: `scripts/test-aura-drift-weapons.mjs` and `scripts/test-aura-drift-balance.mjs`.
- Polish HUD, controls & garage: hold `Q` or `B` for `lookBack` rear-view camera (3D pose flipped 180° with `pose.lookBack`, 2D view
  keeps north/reverse transform clean); live HUD renders `AD.lockTarget` reticle, `HIT!` crosshair flash, transient 2.6 s weapon hint pill,
  `MINI`/`FLAT`/`REAR VIEW` status pills, and incoming `anvil_shadow`/`shrink_bolt` threat arrows (`aura-drift-hud.js`, `aura-drift-hud-fx.js`).
  Garage showcase (`render3d.orbitShowcase`, `honkShowcase`) supports pointer drag-to-orbit and click-to-honk; the Controls tab includes a
  27-weapon Arsenal reference grid (`aura-drift-ui.js`). Audio adds 11 SFX groups (ElevenLabs recordings; `weapon.banana_drop`, `weapon.banana_slip`,
  `weapon.trampoline_drop`, `weapon.trampoline_boing`, `weapon.anvil_drop`, `weapon.anvil_clang`, `weapon.shrink_fire`, `weapon.shrink_hit`,
  `sting.hit_confirm`, `sting.clean_lap`, `sting.hit_streak`). The pack now lists 272 files in
  `audio/manifest.json`; that round's `earshot` `measure`/`describe` check reported true peaks of
  -0.7 to -1.5 dBTP and 0 clipped samples.
- Hills and crest jumps: `aura-drift-track.js` supports $C^2$ `hills` (`z`, `slope`, `curveZ`
  on samples and `AD.evalHills` / `AD.roadProfileAt` / `AD.roadHeight`) on `alpenpass`,
  `wuesten-canyon`, `wald-rallye`, `gletscherpass`, `industrie-ring` and hilly `dailyTrack`
  routes, keeping start/finish zones and `neon-hafen` / `salzsee` / `metropolis` flat.
  `v.z` remains height clearance above `v.roadZ`; `stepAir` integrates world altitude across
  moving road elevation and `AD.updateVehicleTricks` launches fast cars (`source: 'hill'`)
  when convex crest curvature exceeds gravity while rolling onto a downhill drop.
  `aura-drift-terrain.js` (`field.info().roadZ` + `AD.terrainHeight`) elevates corridors
  to `roadZ + base` and blends embankments smoothly into biome terrain. `aura-drift-road.js`,
  `actors`, `carlight`, `fx`, `camera`, `props`, and `render` share `(v.roadZ || 0) + v.z`
  world elevation. Guards: `test-aura-drift-tracks.mjs`, `test-aura-drift-world.mjs`,
  `test-aura-drift-tricks.mjs`.
- Handling contract: the tyres bite harder than the surface grip alone (`AD.ARCADE_GRIP`), because
  the limit in a fast corner is the friction and not the steering angle - a bigger lock only makes
  the car turn wider. The solver then delivers the lateral force the pace model assumes
  (`CORNER_G` in the AI), so the rivals hold the line they aim for. The handbrake is the
  counterweight (`AD.ARCADE_HANDBRAKE_GRIP`, the rear friction while the lever is pulled): the
  allowance reaches the rear axle too, and a rear that never lets go costs the drift mode its
  score. Guard: `scripts/test-aura-drift-physics.mjs` (more than one g on dry asphalt, and a
  slide that only passes the drift threshold with the lever) and
  `scripts/test-aura-drift-balance.mjs` (the drift economy against the medal table).
- 3D: `aura-drift-render3d.js` owns the renderer and requires WebGL2. On `auto`, a software GL
  renderer (SwiftShader, llvmpipe, software) returns to the 2D view; an explicit tier still
  accepts it. `webglcontextlost` switches the window to 2D. Models are the 12 GLBs in
  `ui/3d/aura-drift/v1` (generated by `assets/aura-drift`, manifest-pinned) and the car pack
  `ui/3d/aura-drift/cars-v2` (8 GLBs, not MIT); no external URL.
  Each car embeds one WebP base colour: alpha 0.5 untinted / 1 livery paint.
  `carPaint` ignores atlas alpha for opacity, preserves the mask through quality changes and
  composes it with rim shading; shared textures are disposed only by the asset owner.
  Wheel nodes may scale front/rear radius and width independently; `createCarRig` includes local
  Y scale in the rolling radius and `carWheelInst` retains the complete node matrix.
  Tall cars raise the chase camera from `AD.CAR_VIEW` heights.
  Opaque glazing writes depth; transparent glazing and cloaked cars do not. Returning from
  cloak restores opaque depth handling.
- Mascots: `aura-drift-pet-decor.js` places six stationary skinned pets per track
  from nine reviewed models, with two biome-specific species. Three curated
  clips per species provide idle, greeting and suitable cheering gestures; root
  translation stays anchored. Reserve whole-body clearance from roads, furniture
  and scaled scatter. Show/animate at most one on Low, two otherwise, within 105 m;
  pause, reduced motion, late loads and shared-resource disposal stay guarded.
  Loading/model failure omits only mascots. Models reuse `3d/pets/`; motion and
  source rights belong to `../../../3d/aura-drift/pets/AGENTS.md`. Verify
  `node scripts/test-aura-drift-pets.mjs` and `TestDesktopAuraDriftPetDecorBrowser`.
- Landmarks and giant spider: `aura-drift-landmarks.js` owns the biome-to-landmark table
  (`AD.LANDMARKS`), the pure `AD.landmarkPlacements(track)` (one landmark at the end of the longest
  straight, a second on tracks of 2600 m or more; glacier and metro get none) and `AD.createLandmarks`,
  which loads `/3d/aura-drift/landmarks-v1/` through `AD.assets` and omits a model that fails.
  Placements keep clear of the road, furniture and pet decor, and the harbour serpent stands in the water.
  `aura-drift-spider.js` (`AD.createSpider`) renders `race.features.spiders` with the `walk`, `idle` and
  `rear` clips and a procedural stand-in until the GLB is ready or when it fails. The simulation
  (`AD.spiderSpot`, the loop pose — a pure function of race time: along one road half, U-turn, back on
  the other half — the approach warning and `spiderAmbience` `90` m proximity `spider_ambient`
  stepped by the trigger car, and `spiderStep` / `spiderLegs` / `spiderWebStep` in
  `aura-drift-features.js`) owns position, warning, web tethering and collision. The renderer only
  follows it. The eight feet (`AD.spiderFeet`, `AD.SPIDER_LEGS`) are solid: a foot column sets a
  car down beside it and stops it without damage, disable or hit event (player, opponents and ghost
  alike), a foot lifted 1.6 m or more, a car 3.2 m up and a cloaked car pass, and after a body hit
  the spider rears for 2 s with its two front leg pairs up so a car fits under them. Passing slow
  (`1.5 <= v.vx < 26` m/s within `32` m) triggers `AD.SPIDER_WEB` (`spiderWebStep` emits
  `spider_web`, cuts `v.vx` by `0.72x` and applies `1.25/s` exponential drag, `0.80x` for heavy
  cars, while `v.webbed` stays tracked in `AD.vehicleState` until strain/throttle/nitro/44 m/`3.4` s
  or shield/cloak/jump emits `spider_web_snap`; both 3D `aura-drift-fx.js` and 2D
  `aura-drift-render.js` draw the taut silk thread, and `aura-drift-hud.js` shows the `Webbed` bar
  and popups). Ghost physics stay identical without emitting events. `AD.spiderApproach` plans the way past like a driver (candidate speeds `SPIDER_CAPS`,
  strip between the leg reach and the far wall, grip-limited lateral hold, `SPIDER_HALT` short of the loop when
  no way through is clear, never an overtake inside it); `AD.aiOverrates` lets a driver over-estimate the
  spider (12 % of the laps, 30 % for a weak one), and `AD.aiInput` fires nitro when `v.webbed > 0`. Models, licence and budgets belong to
  `../../../../assets/aura-drift/landmarks/AGENTS.md` and `../../../3d/aura-drift/landmarks-v1/AGENTS.md`.
  Verify `node scripts/test-aura-drift-landmarks.mjs` and `TestDesktopAuraDriftLandmarksBrowser`.
- Zombie hazard: `aura-drift-zombie.js` owns the simulation: `AD.zombieSpot` (the spot on a straight),
  the pure `AD.zombieSchedulePose` (seeded gaits, pauses and turns on one road half, a function of race
  time), `AD.createZombie` and `AD.stepZombie` (flight, lying, get-up and the return to the schedule),
  the collision `AD.zombieHit` (fling and brake; the ghost gets the same physics without events),
  the groans `AD.zombieAmbience` and the AI nudge `AD.zombieLaneBias`. `createFeatures` places it
  (`rules.zombie`). `aura-drift-zombie-view.js` (`AD.createZombieView`) renders
  `race.features.zombies[0]` with the Zombert model and the seven clips from
  `/3d/aura-drift/zombie/zombert.json`, with a procedural stand-in until both load or when they fail.
  Model and clip contract: `../../../3d/aura-drift/zombie/AGENTS.md`. Verify
  `node scripts/test-aura-drift-zombie.mjs` and `TestDesktopAuraDriftZombieBrowser`.
- Rigged animals: `aura-drift-animals.js` owns `AD.createAnimalRig(T, kind, seed)` and the pure
  `AD.animalClipRate(speed, clipSpeed)`. A template of the optional pack `/3d/aura-drift/animals-v1/`
  (`cow`, `sheep`, `llama`, `penguin`, `crab`; one skinned GLB each with the clips `idle`, `walk`,
  `trot`, `flail`) becomes an actor shaped like the node models of `animals.glb` (group > tumble >
  model) with its own skeleton clone and mixer. `AD.assets.animalRig(kind)` owns the templates and
  releases them in `disposeAll`; without the pack, or when a model fails, `aura-drift-actors.js`
  keeps the node models, and a stage built before the pack arrived is rebuilt when
  `AD.assets.stats().rigged` changes. Modes `idle|walk|trot|fly` cross-fade to the matching clip;
  the gait rate follows the ground speed measured from the animal's position
  (`timeScale = v / clip.speed`, 0.6 to 2.4, smoothed), `fly` plays `flail` at rate 1, and `dt = 0`
  holds the mixer. The cow projectile and its trot-off are rigged as well; the roadside shows keep
  the node models. Models, clips and provenance belong to
  `../../../../assets/aura-drift/animals/AGENTS.md` and `../../../3d/aura-drift/animals-v1/AGENTS.md`.
  Verify `node scripts/test-aura-drift-animals.mjs` and `TestDesktopAuraDriftAnimalsBrowser`.
- Audio: `aura-drift-audio-bank.js` plays the Ogg pack under `ui/3d/aura-drift/audio`
  (priority loading, sfx variants, four-layer engines per car, one generated song per biome) and
  falls back to the live Web Audio synthesis in `aura-drift-engine.js` and `aura-drift-music.js` when a
  sample is missing or fails. Requested music loads before bulk effect preloads;
  the manifest still accepts aligned stems. Every file is an ElevenLabs recording except nine CC0 groups;
  the songs are ElevenLabs loops (`assets/aura-drift/audio/elevenlabs-songs.json`, the file the build reads).
  `aura-drift-music.js` `TEMPI` is the fallback tempo of the live synth and equals the song BPMs.
  Default music trim is 0.9 (score bus 0.54); engine beds are menu 0, results 0.24, race 0.8.
  Preserve saved music trims, master volume 0.65 and the voice commentary levels and ducking.
  Nine sfx groups are
  hash-pinned CC0 recordings declared in `assets/aura-drift/audio/sources.json` (8 sources, 9 overrides)
  and credited in the pack's `LICENSE.txt`. Adding a group means adding a seeded recipe under
  `scripts/aura-drift-synth/`, rebuilding the pack with `build-aura-drift-audio.mjs --write`,
  adding `spider.leg`, `spider.ambient`, `spider.web_shoot` and `spider.web_snap` from
  `scripts/aura-drift-synth/sfx-world.mjs` raises `AD.AUDIO_GROUPS` and `test-aura-drift-audio.mjs`
  together alongside `CORE_GROUPS`, `AD.GROUP_GAIN_DB` (`spider.hit` boosted `-1.5` dB plus
  `impact.heavy` layer on player impact, `spider_cross` falling back to `sp || CENTER`),
  `AD.SYNTH_FALLBACK`, `AD.SYNTH_LOOPS` and the event switch. Player engines also feed the biome `reverbSend` with car-specific `DRIVETRAIN` profiles,
  boost sub+noise afterburner and upshift throttle cuts; `aura-drift-audio.js` caches biome-tailored
  stereo convolver IRs (iterating `data.length` so 64-sample mock buffers stay safe) and drives
  airborne wind rush, `v.planing` hydro spray, stereo kerb rumbles and drift-charge harmonic hum;
  `aura-drift-music.js` keeps its node set within `{Gain, BiquadFilter, Oscillator, BufferSource}`
  so `scripts/test-aura-drift-audio.mjs` passes. `aura-drift-banter.js` covers `marshal.1..30`
  (`1..16` with 8 wordings, `17..30` with 6 wordings) and `banter.<driver>.{...,spider,zombie}`
  (102 lines / 644 English wordings rebuilt via `scripts/build-aura-drift-woof-lines.mjs`) including
  spider/zombie/weather/bonus/mean-weapon triggers and consecutive solo-mode marshal remarks.
- Conditions: `aura-drift-conditions.js` turns the seeded weather schedule into a live state
  (`blend` crossfade, `gust`, `wetness`, `visibility`, `grip`) and queues `events` (`lightning`,
  `gust`) that `aura-drift-race.js` re-emits for the presentation. Every value is closed-form in
  simulation time, so nothing reads the clock or the render rate; the contract is
  `scripts/test-aura-drift-weather.mjs`. Wetness keeps its grip penalty after the sky clears
  on purpose (wet roads linger), and grip never exceeds the dry base.
- `track.puddles` owns the oriented footprints. Both renderers and `AD.drivingSurface` use
  them for permanent pools and depressions that fill with rain. Wet braking, speed-dependent
  aquaplaning and the signed, decaying rear-tyre oil response run on fixed vehicle ticks.
  Include tyre state in replay hashes and clear it when airborne or rescued.
- Near passes sample each pair before collision resolution and pay on clean separation. The HUD
  reads the slingshot thresholds from `AD.TRICKS.slingshot`; reduced motion keeps its charge
  gauge and skips the wind streaks. Verify with `TestDesktopAuraDriftSlingshotBrowser`.
- `AD.digitalSteer` eases keyboard and touch input on the fixed simulation step. Boost pads
  give a forward impulse and timed thrust on activation. Time-trial records retain the historical
  time and car separately from the fastest complete tape and car for `AD.GHOST_HANDLING`.
- `AD.roadsideScenes` builds three reserved verge sites per track. The third hosts a three-act
  parade or juggling routine selected by biome and completed races modulo three. Both views use the same cast
  and race clock. Reduced motion freezes their poses. Only completed races advance the local
  finish count. Read-only windows keep that progress in memory. Verify the switch on a later
  visit in `TestDesktopAuraDriftRoadsideBrowser`. A nearby horn timestamps the cast for a
  staggered salute on the race clock. Both renderers use `AD.roadsidePose` for the response.
- Before draining race events, `AD.watchRoadside` updates nearby cast and grandstands from
  the player's approach, scored slide and local contact or near-miss events. Keep cues on the
  presentation objects. Both views use the race clock and skip reactions for reduced motion.
  Verify the driving sequence in `TestDesktopAuraDriftTracksideReactionsBrowser`.
- `AD.vergePlants` and `AD.vergeTriangles` own the seeded grass, flowers and seed heads for
  both views. Bake them into Canvas tiles and terrain chunks. Anchor 3D roots to the actual
  triangle for the current detail level so plants sit on sloping ground.
- Gold lightning plates select a sustained inside bend from spline curvature and leave the
  outside lane open. Gift parcels use alternate crate rows in unrestricted weapon modes.
  Their seeded instant bonuses preserve held ammunition. Both views share the plate and parcel
  artwork and the seeded verge triangles baked into terrain tiles. Keep grass and scrub clear
  of roads, marshals and mascots. Verify the pickups in `TestDesktopAuraDriftExtrasBrowser`.
- Polish: `aura-drift-fx.js` owns a quiet camera-relative biome mote layer (one `MOTES` profile
  per biome, scaled by the particle tier, disabled by `fx.setReducedMotion` from `render3d.js`)
  and one-shot feedback for near misses, style banks, sectors, cloak changes, bomb ticks and the
  weather events (a strike adds a ground ring, a gust a broad mote-and-leaf wave plus a ground
  ring, a shift a puff). The mote and
  rain layers lean with `conditions.state.gust`, wet roads throw headlamp-lit spray, spawn
  short-lived ripple rings only where `AD.sampleTrack` finds tarmac, and hard braking above 30
  units leaves glowing brake dust at the rear wheels.
  `aura-drift-fx-resources.js` loads before FX and owns the atlas builder, frame IDs and
  shader definitions. `AD.createFxResources` returns a new atlas per FX instance;
  `createFx` retains texture/material disposal. Missing resources safely omit optional
  FX, as when an older loader omits the FX module itself.
  Both renderers use `AD.createSurfacePrints` for the player's exhaust light and up to four
  tyre wakes. Sample water at the rear axle, leave crests at contact and age them on the race
  clock. Reduced motion clears the prints. Verify with `TestDesktopAuraDriftSurfaceEffectsBrowser`.
  The drift aura is its own presentation layer (`auraEmit`/`stepAura`, mesh `fx-aura-ground`):
  it reads only `driftLevel`, `overdrive`, `slip` and `driftCharge`, tints teal
  while charging and uses the drift-level palettes otherwise, and follows the yaw rate with its
  radius. Its ambient layers are gated by reduced motion, so probe screenshots need the
  harness `?reduced=0` (headless browsers report `prefers-reduced-motion: reduce`).
  `aura-drift-sky.js` crossfades its GLSL weather, leans precipitation, whitens the dome with the
  `uFlash` uniform and lifts the hemisphere light on a strike.
  `AD.SCATTER` (`aura-drift-look.js`) and `AD.furnitureProps` (`aura-drift-props.js`) place the
  twelve polish and weather props; every new prop needs a manifest node, a validator entry and
  a placement rule, otherwise it is only dead weight in the GLB. `AD.scatterProps` can only
  reach the biome's own kit, so a prop in `shared.glb` must be placed as furniture.
  The near field beside the road belongs to the detailed flora pack (`aura-drift-flora-pack.js`).
  The cheap plant models of the biome kits are far scenery only: they live in `AD.BACKDROP`
  (`aura-drift-look.js`) with a `far` band, and that band is a distance to the whole loop
  (`AD.roadClearance`, `aura-drift-track.js`), not only to the stretch a prop was placed on. A
  track that passes twice therefore keeps a crude tree out of the near field of the other
  stretch. Guard: `node scripts/test-aura-drift-props.mjs`.
  The flora pack is budget bound and streams: the plant that does not fit the triangle budget
  any more marks the cut, and every plant fades in from that cut (`aura-drift-flora-pack.js`,
  `FADE_SOLID`). A plant that enters the budget is therefore invisible and dissolves in on the
  way to the car - it must never appear at full size out of nothing. The fade is an alpha hash on
  a copy of the material per plant, so the plant keeps the depth of the scene. Guard:
  `node scripts/test-aura-drift-flora-pack-runtime.mjs`.
- Race start: the intro swing must not stutter. The first picture of a new scene compiles the
  programs of its materials and uploads their textures (a second on a slow GPU), and the flora
  pack adds two more uploads. Paid in the first race frame, that work lands in the three-second
  swing and the swing becomes a slideshow. The scene is therefore drawn before the race starts
  (`render3d.warmScene(race, pose, reduced)`), the pack waits for its models
  (`render3d.sceneReady()`, deadline `WARM_DEADLINE_MS`) and puts its textures on the GPU
  (`floraPack.warmTextures(renderer)`) before the first plant stands there. The race waits behind
  the loading screen until that is done; the countdown starts with the swing, and a quit or a new
  start during the wait cancels it (`startToken`). Guard: the swing frames must stay at the
  baseline frame time.
- Harbour ground: props stand on the ground the player sees. `AD.groundHeight`
  (`aura-drift-terrain.js`) reads the same distance field as the rendered terrain, so quay
  props, cranes, masts and signs sit on the quay, while boats and buoys float on the single
  water line `AD.HARBOUR_WATER_Y`. Land props need dry ground, water props need ground below
  the water. Guard: `scripts/test-aura-drift-world.mjs`.
- Prop height, grounding & environmental FX: `AD.propHeight` (`aura-drift-props.js`) is the single rule for where a prop
  stands, while `AD.propGroundOffset` (`aura-drift-props.js`) combined with `AD.terrainMeshHeight` and
  `AD.terrainSlopeAt` (`aura-drift-terrain.js`) filters steep slopes per prop class, separates hero
  structures, grades a level Start/Finish paddock terrace out to `e = 22 m`, computes exact `minY`
  plus harbour waterline draft (`WATER_DRAFT`) for boats/buoys without altering reviewed GLBs, and
  anchors every land footprint corner onto the lowest rendered terrain triangle (`sink <= 0`, never clamping upward).
  `aura-drift-terrain.js` uses padded smooth vertex normals, rotated macro-scale detail blending,
  biome-specific base roughness and procedural detail/bump maps (no per-triangle checkerboard noise
  or `flatShading`). `aura-drift-road.js` adds surface `bumpMap` micro-relief, `MeshPhysicalMaterial`
  reflective puddles (`transparent: true, depthWrite: false`), 3D beveled kerbs and instanced
  outer-corner apex chevrons outside the start straight. `aura-drift-props.js` sorts start-gantry
  lamps left-to-right matching HUD countdown indexing (`+1`) and scales sway amplitude with `gust`.
  `aura-drift-carlight.js` emits twin forward projector beams and rear wet-road brake-light bounce
  pools. `aura-drift-render3d.js` modulates sun/env lighting with weather & lightning flashes and
  feeds biome-specific PMREM reflections. `aura-drift-camera.js` and `aura-drift-hud.js` add corner
  banking, boost surge, landing dip and peripheral speed lines only when `!reduced`.
  `aura-drift-env-fx.js` (`AD.createEnvFx`) adds instanced ground contact shadows and biome optical
  highlights (volumetric sun shafts, circling sky birds, drifting valley mist, animated alpine
  cable-cars, harbour lighthouse searchlight, lantern cones/pools and water wakes, salt UFO tractor
  beam and geysers, industry power lines and plumes, glacier camp floodlights and spindrift, metro
  lamp light pools and sky beams) with `transparent: true, depthWrite: false` so Ultra GTAO skips
  them cleanly and skips mist/birds on `low`/reduced.
  Guard: `scripts/test-aura-drift-props.mjs` (every prop stands on its ground, Start/Finish grandstands sit
  level, and rendered footprints have zero ungrounded air gaps across all eight tracks).
- `AD.driftZonePaint` builds approach and scoring marks from the same zone boundaries used
  by style scoring. Batch its quads into the kerb mesh and cache its Canvas paths per track.
  The multiplier badge and rear-wheel sparks read `AD.earnedDriftZone`; reduced motion keeps
  the paint and badge. Verify with `test-aura-drift-tracks.mjs` and `TestDesktopAuraDriftZonePaintBrowser`.
- Road markings (curbs, dashed centre line, worn racing-line bands, checkered start/finish)
  are world-anchored: dash patterns scale with the camera zoom and never animate with frame
  time. Braking fades out at standstill; a held brake engages a bounded reverse, and steering
  is the same forward and in reverse. Nitro is deterministic: drifting refills it, boost
  spends it, and the AI only spends it on clean straights.
- Tracks are closed Catmull-Rom splines with a 64 m spatial grid and 320 m chunk canvases
  (2D) or chunk geometry (3D) capped per quality tier.
- AI pace matches the player: `AD.aiTerminalSpeed` solves the solver's own drive, drag and
  rolling force balance for each car, surface, active boost pad/overdrive and state, so rivals
  reach the same full-throttle speed as an identical player car. Corner speeds use `CORNER_G = 1.35`
  (matching `AD.ARCADE_GRIP`) over `track.curvature` (rad/m) at fixed metre distances, scaled by
  grip, handling, driver skill and deterministic pace/line rhythm (`phaseA..phaseC`). Smoothed
  steering response, relaxed barrier repulsion (`corridor > 0.62`), and post-wall-hit recovery
  (`wallJolt` easing throttle and suppressing nitro/handbrake briefly) keep opponents from driving
  like rails while preserving identical vehicle physics. A short pure-pursuit aim (`12 + 0.5 * speed`)
  replaces the speed-growing look-ahead that cut corners and scraped walls. The bounded,
  disclosed 6% catch-up, overtaking line, handbrake slides where grip allows, reverse recovery
  and deterministic marshal respawn are unchanged; `scripts/test-aura-drift-balance.mjs` pins
  the ceiling against the physics solver and the field against a full-throttle reference car.
  Drivers are imperfect on purpose: `AD.aiHubris` draws per driver and lap whether a corner is misjudged
  (about one lap in five, one in two for a weak driver, 1.4 to 1.7 times the braking envelope, never two
  corners on one lap), the wheel stays almost still past the turn-in point and the handbrake is not touched,
  so the car runs wide until the wall speaks; `hubrisPaid` ends the mistake for that lap and `wallJolt` lifts
  for a second. `AD.assignDriverForms` gives every race its form on its own rng stream (one weak driver with
  up to three rivals, one or two with four or more: 86 to 93 % skill), so the seeded grid, liveries and lanes
  never shift.
  `aura-drift-style.js` scores drift chains (multiplied up to x8, banked on exit), near misses
  and drift zones; `aura-drift-conditions.js` runs the seeded weather schedule, which changes
  grip for every driver equally.
- Modes live in `aura-drift-modes.js`: quick, cup and daily run a 45 s sweeper after the first
  finisher; elimination removes the last place at 45 s, then every 30 s; hot potato passes a
  bomb by contact (5 s start, 3 s gap, fuse 15 s shrinking to 10 s, 16 m blast). Drift Attack
  medals are 10 000, 22 000 and 40 000.
- Weapons and tricks are simulation state, with timers and counters only. Time trial refuses
  rescue (`T`) and weapons.
- One RAF per window, `isActive` gating, focus-loss pause with released input, reduced motion,
  read-only Desktop (no settings/best writes), keyboard focus and screen-reader affordances, and
  full disposal of listeners, RAF, AudioContext, WebGL resources, caches and observers. Visible
  strings use `aura_drift.*` plus `desktop.app_aura_drift` in all sixteen `ui/lang/desktop/*.json`
  files; English is the reference, and every value needs a non-empty translation with no U+FFFD.
- The track camera in `aura-drift-ui-cards.js` copies one 384×216 frame per race from the
  active renderer immediately after drawing. Keep the print in window memory through results.
  Its captions, horn guests and RNG belong to presentation. The game's reduced-motion setting
  and system preference suppress CSS motion for prints, menus and results. Verify
  `TestDesktopAuraDriftTrackPhotoBrowser` in 3D and the Canvas fallback.
- Radio wording history belongs to each game window and survives race restarts. Prefer unheard
  ready variants, then the least recently heard ready variant. Preserve the subtitle/voice index
  and the per-race speaker and event cooldowns. Verify `scripts/test-aura-drift-banter.mjs`.
- In the garage, `aura-drift-render3d.js` owns the pit wall, its floor reflection and the
  turntable. Dispose both canvas textures with the showcase. Keep the orbit clear at every
  angle, including with the temporary vehicle rig. Check the menu and the wheel review poses.
- While the track tab is open, the stage shows the selected track as a slowly panning picture with its map
  (`cards.createStagePhoto`); dragging and the horn belong to the other tabs. Keep pointer events on the stage.
- The race sky owns the horizon texture, projection and fog fade. Build it before the road.
  Mirrors and glossy road materials borrow those uniforms. Keep the distant conifer stands
  in the terrain tiles, clear of the entire loop, with roots on the rendered triangle.
  The six painted boxes follow `startGrid` and share the kerb mesh. Keep the count and go
  signal above the racing line and synchronised with the gantry lamps.
- `trackVisibility` batches static world-space road and terrain triangles by 64 m cells.
  Keep the union of the camera and active shadow volumes, including off-screen casters.
  Compact nearby pickup and obstacle instances without reordering simulation objects.
  Verify all five `TestDesktopAuraDriftQualityMatrixBrowser` cases and steering frames.
- A missing core must reach the reload panel before the shell reads any core property.
  Verify required and optional module failures with `TestDesktopAuraDriftStaleLoaderBrowser`.
- The post pipeline restores the render target, clear settings and scene override in `finally`; a failed normals pass also restores every renderable's visibility before fallback.
- The nitro/overdrive radial blur in `aura-drift-post.js` scales with the aspect-corrected distance from the
  focus point (`smoothstep(0.16, 0.72, r)`), so the car and the road ahead stay readable and the streak lives
  in the scenery at the sides. A plain linear ramp smeared the whole middle distance; keep the clear core when
  retuning it, and keep `calm` (reduced motion) at zero.
- The GTAO normals pass reuses the beauty pass's shadow maps; suppress shadow-map
  auto-update only during GTAO and restore it in `finally`, including render failures.
  Debug fast-forward advances the camera and result-delay clock on every simulation
  step even when rendering is skipped; RAF and debug batches share the result transition.
  GTAO tiers use 1024 m terrain tiles with unchanged near/far sample spacing;
  near-track classification uses the actual tile's half-diagonal.
- In `BEAM_FS`, keep the length coordinate and absolute distance from the beam axis
  in [0,1] before computing falloff. Ultra's MSAA can interpolate past the flame tip
  and sides. Negative bases in `pow` can spread NaNs through HDR bloom and black out
  the scene. `TestDesktopAuraDriftBeamShaderBoundsBrowser` probes the center and edges
  of all four beam styles. Hold Space past the pilot flame when checking the Toast Torch.
  `TestDesktopAuraDriftSteeringFrameBrowser` checks visible left/right drifts on High and Ultra.
- The frame buffer is the contract that keeps the screen alive: a tier change and a
  resize both reallocate the WebGL drawing buffer, and the browser composites
  whatever the buffer holds. The quality governor therefore changes the tier
  *before* the render of that frame, a resize repaints the view at once (the resize
  observer runs after the animation frame), and the renderer only reallocates the
  buffer when the size really changed. The canvases are sized by the stylesheet
  (absolute, inset 0, width/height 100% so replaced `<canvas>` elements do not size
  to their `dpr`-scaled backing store on HiDPI displays): never write an inline pixel
  size on them, it makes the window content overflow and feeds the resize loop. A failing HUD is caught and emptied,
  never left to the frame loop, which would read the error as a dead renderer and
  drop the race to the 2D view.
- A hidden or inactive window draws nothing, and the browser can drop the canvas texture
  while it is out of sight: the view is repainted when the tab becomes visible and when the
  window becomes active again, so the first frame back cannot be a black canvas.
- A reallocated drawing buffer is empty until the GPU delivers the next frame, and the
  browser composites the empty canvas in the meantime - a black play field that lasts as
  long as the GPU needs for one frame. The frame that follows a reallocation therefore
  waits for the GPU (`presentNow`, `gl.finish`). The wait costs the work the player would
  have seen as black; without it a tier change on a slow GPU costs a full second of black.
- The empty buffer must last no longer than the picture that follows it. A tier change
  rebuilds the scene (shadow map, light pool, environment, composer) and that rebuild
  costs a slow GPU about a second, so the reallocation waits for the draw that fills the
  buffer again (`commitSize`), and everything expensive runs before it: the programs of
  the new tier are compiled while the canvas still holds the old picture (`warmUp`), the
  environment is built once per biome instead of once per tier, and the composer follows
  the resolution of the tier. A drifting car is what makes the governor change the tier,
  so the black play field showed up exactly while steering.
- The server answers a request for an older asset set with 409 "Asset version changed.
  Reload this page.". The asset loader reloads the page on that answer - once per conflict,
  at most three times per session, so a server that keeps changing cannot become a reload
  loop. Without it the model kit never arrives and the race runs on stand-ins.
- The dev server must deliver the files on disk. A dev build carries no version, so
  its service worker cache key (`?v=dev`) never rotates and a cache-first worker pins
  the scripts of the very first visit: later edits never reach the browser and the old
  code keeps running. The dev worker therefore goes to the network first, and the Aura
  Drift harness unregisters the worker and clears the caches before it loads the app
  modules, then reloads once - unregistering does not release the page the worker
  already controls.
- All DOM classes use the `agdrift-` prefix: the original `ad-` prefix was hidden by
  AdGuard/EasyList `[class^="ad-"]` rules, leaving a running but invisible app with no console
  error. Never reintroduce a prefix containing `ad`; verify
  `TestAuraDriftAvoidsAdBlockerClassPrefix` (covers every `aura-drift-*.js`, including
  `aura-drift-ui-cards.js`) and `TestDesktopAuraDriftAdBlockerBrowser` (which injects a real
  blocker rule).
- A partially loaded module set is handled: the shell checks required factories before boot,
  shows a translated `aura_drift.load_error_hint` panel with the missing file names, and degrades
  the optional WebGL2 post pass to a no-op (`post.degraded` in stats). `TestDesktopAuraDriftStaleLoaderBrowser`
  covers both cases. `window.AuraDriftApp.stats()` is a read-only per-window diagnostic.
- Verify `TestAuraDrift*` and the browser checks `TestDesktopAuraDrift*Browser`
  (`AURAGO_RUN_BROWSER_SMOKE=1`), plus the Node checks listed in `documentation/aura-drift.md`
  (physics, tracks, balance, tricks, features, weapons, modes, camera, world, props, banter,
  assets, audio). The survey `TestAuraDriftSurveyBrowser` is opt-in (`AURAGO_AURA_DRIFT_SURVEY=1`).
  The technical guide is `documentation/aura-drift.md`.
- `galaxa-*.js` implements Galaxa Deluxe, a modular Canvas 2D arcade shooter
  with procedural audio, biomed progression, parry/super combat, and persistent
  meta-progression. The title, settings and pause controls in
  `galaxa-render-stage.js` retain their canvas panels and expose translated
  native controls for visible action names. Keep keyboard focus, pointer/touch
  clicks and gamepad selection aligned with the same game actions; a short
  Escape must pause or resume without waiting for a simulation frame, and native
  pause actions must not also enter the game input path. Restore focus to the
  game or title action after leaving pause. Verify `TestGalaxaMenuKeyboardBrowser`,
  `TestGalaxaPauseControlsBrowser` and `TestGalaxaArcadeInputBrowser`.
- `log-viewer*.js` implements Log Viewer, a first-party desktop app for
  browsing and tailing AuraGo log files. Load order is
  `log-viewer-filters.js`, `log-viewer-views.js`, then `log-viewer.js`. Exposes
  `window.LogViewerFilters`, `window.LogViewerViews`, and
  `window.LogViewerApp = { render, dispose }`. Every window owns its
  `EventSource` (with exponential backoff reconnect or 2s tail poll fallback),
  ring buffer, debounced whole-file search abort controller, resize observer,
  keyboard handlers, `aurago:desktop-policy` listener, and timers and must
  close them in `dispose`. Styles are scoped under `.vd-logviewer` with
  fixed window grid tracks (`.vd-window-content:has(> .vd-logviewer)`),
  container-query responsive drawers (`lv-root`), persistent banner slot
  outside the virtualized rows, and a bottom status bar. The virtualized log
  scroller keeps native incremental wheel movement in both directions; disable
  browser scroll anchoring where rows are replaced. Visible strings use
  `desktop.app_log_viewer` plus `desktop.log_viewer_*` in all 16
  `ui/lang/desktop/*.json` files. File-list sizes use `desktop.bytes`,
  `desktop.kib`, `desktop.mib`, `desktop.gib`, and `desktop.tib`.
  Download is hidden when the desktop is readonly; the backend also returns
  HTTP 403 for `/api/desktop/logs/download` in that mode. Verify
  `TestDesktopLogViewerRegistrationAndLifecycle`,
  `TestDesktopLogViewerBytesI18n`, `TestDesktopLogViewerWheelScrollBrowser`,
  and `TestDesktopLogViewerWorkbenchBrowser`.
- `chess*.js` implements Chess, a desktop chess app using `cm-chessboard`,
  `chess.js`, a local Stockfish WebWorker, and the optional AuraGo agent move
  endpoint. Features four opponent modes (Computer, Agent, Local 2P,
  Computer vs Computer),
  optional chess clocks (3/5/10 min) in the player plates, player plates with
  captured-material trays and material lead, material balance bar, board-skin
  selector (green/blue/wood/classic/marble/slate, persisted in
  `aurago.desktop.chess.boardSkin`), move-evaluation panel, hint engine
  (Stockfish), move-history click-to-review with first/prev/next/last scrubber,
  last-move, selection and check markers, engraved rim coordinates, resign/draw
  confirmation modals with cancel, game-over result overlay with win confetti,
  CSS move/capture/check/thinking effects (`prefers-reduced-motion` aware), Web
  Audio Staunton wood/baize move/capture/check/castle/promote/game-over sounds
  with a mute pill, a keyboard legend, and an optional sarcastic Phonon TTS
  commentator (`chess-commentary.js` → `POST /api/desktop/chess/commentary`,
  default off, `aurago.desktop.chess.commentary`). Split across `chess.js`
  (core game loop), `chess-fx.js` (template, effects, audio, chrome helpers via
  `window.ChessChrome`, skin helpers, the promotion dialog, the move list and
  the tab strip), `chess-table.js` (`window.ChessTable`: player plates, clocks,
  capture trays, rim coordinates and the accessible 2D board), `chess-commentary.js` (situation
  classifier and TTS client), `chess-engine.js` (Stockfish worker bridge),
  `chess-agent.js` (AuraGo agent move API client), `chess-coach.js`
  (`window.ChessCoach`: computer vs computer, the cheat button and the hint,
  driven through `window.ChessCoachApi`), `chess-3d-stage.js`
  (`window.ChessStage3D`: grain, studio environment, rim-label, lamp-pool,
  felt, contact-shadow and backdrop texture builders),
  `chess-3d-markers.js` (`window.ChessMarkers3D`: the flat marks on the
  squares), the capture duels (`chess-3d-duel*.js`, `chess-3d-grip.js`,
  `chess-3d-shatter.js`) and `chess-3d.js` (the optional 3D board).
- Tab from the commentary control enters the current 2D square directly.
  Skip the SVG group in both directions. Keep the coordinate, occupant, selection
  and legal destinations on the visible SVG squares when cm-chessboard
  replaces them. Arrows follow the board orientation. Enter and Space use
  the normal move validation, Escape cancels the selection. If Undo is activated
  while its button has focus and then becomes disabled, return focus to the
  current square only when that 2D square is displayed; otherwise focus the
  visible New Game action. Do not move focus there when Undo runs from another
  control or menu. Keep review and watching read-only.
  Verify with `node scripts/test-chess-browser.mjs`.
- Chess captures in the 3D view are staged duels. `chess-3d-duel.js` conducts:
  `chess-3d-figures.js` hands it each capture as one step of the move queue,
  and it runs the duel clock, slow motion, freezes and events.
  `chess-3d-duel-pack.js` loads `/3d/chess/duel-v1/`, `chess-3d-duel-camera.js`
  borrows the player's camera and must give it back in the same pose,
  `chess-3d-duel-fx.js` and `chess-3d-duel-kit.js` draw blood, sparks, fire and
  ash, `chess-3d-grip.js` closes the hands around the weapon, and
  `chess-3d-shatter.js` breaks the captured piece of the classic set. A click
  on the board or Escape skips a duel. New game, undo, review, flip, a set
  switch and dispose must end it with camera, light, materials and geometry
  restored. Reduced motion never starts one, and a missing pack falls back to
  the figures' own `attack` and `fall` clips. The camera, times, effects and
  sounds of a scene live in `assets/chess-3d/duel/scenes.py`, not in the
  runtime; its README has the build steps. Verify with
  `npm run test:chess-duel` and `go test ./ui/ -run TestDesktopChess`.
- `chess-coach.js` owns the computer vs computer loop, the cheat button and
  the hint; `chess.js` only wires them through `window.ChessCoachApi`. The
  loop plays the next engine move only after `window.ChessView3D.busy(state)`
  reports a finished board (a queued move, or living figures still walking,
  fighting or falling) and a `PAUSE_MS` breath; the 15 s retry cap keeps a
  stuck board from stalling the game, and a hidden page never waits. A cheat
  search (Skill Level 20, depth 16) must never start while the engine itself
  searches, and the hint keeps its own token so it never cuts a cheat short.
- `chess-engine.js` keeps one Stockfish search slot: a superseded or timed-out
  search is rejected, sent `stop`, and its late `bestmove` is consumed before
  `pendingSearch` may post the next `position`/`go`; a worker failure rejects
  ready and search waiters, and the next search respawns it. `newGame` cancels
  searches, sends `stop`, then `ucinewgame`. `strengthDepth` maps the 1..20
  slider to depth 3..15; normal moves carry a `movetime` cap (5 s, explicit
  depth analyses 12 s) below the caller's timeout. Stay on
  `stockfish-19-lite-single` (about 1.8 MB, no cross-origin isolation): the
  threaded lite build needs COOP/COEP and the full net is about 95 MB. Verify
  `npm run test:chess-engine` and `go test ./ui -run TestDesktopChessApp`.
- `chess-3d.js` owns the optional 3D board mode of the Chess app. It renders
  the live position with the original AuraGo piece kit from `/3d/chess/v1/`
  through the vendored global Three.js, GLTFLoader and OrbitControls, and
  exposes `window.createChess3D` plus `window.ChessView3D` (view switch, sync
  and disposal). The module never owns game state: `chess.js` owns the
  position, the turn, the board skin and the orientation, and the 3D view
  mirrors the snapshot it is given. Piece reconciliation keeps pieces that
  still match their square and code, retires every other previous piece by
  entry identity (a taken piece shares its target square with its captor, so a
  square-keyed sweep leaks it), animates the mover onto its target and swaps a
  promoted pawn for the promoted piece. Player intent (select, move) is reported
  back to `chess.js`, which applies the move through the regular player-move
  path including the promotion dialog. The 2D board stays the default and
  stays mounted; switching modes hides one surface and shows the other, and
  the 3D view is disposed with the window. A missing WebGL context or a failed
  asset load shows a localized note instead of a blank canvas. Its textures and
  the image-based lighting come from `chess-3d-stage.js` (no stage module, no
  3D view); the board stands on a round felt table with a wooden rim and a
  contact shadow, a gradient dome keeps the room behind it from being a black
  void, the squares share four offsets of one grain, and the camera glides in
  from a wider stand when the view opens or resets (starting after the first
  rendered frame, never under reduced motion). The marks on the squares (last
  move, selection, hover, legal targets, hint, check) belong to
  `chess-3d-markers.js`: they are kept by key, so a new position only adds and
  removes what changed, each mark fades in, and the hint and check marks pulse
  (steady under reduced motion); without the module the board simply shows no
  marks. Verify with `go test ./ui/ -run TestDesktopChess` and
  `node scripts/test-chess-assets.mjs`.
- The chess board surface is skin-driven: `chess-fx.js` writes the normalized
  skin to `data-chess-skin` on the app root, and `css/desktop-app-chess.css`
  holds one variable set per skin (square colours, wood of the rim, metal
  inlay, engraved coordinates, last-move tint, legal-move dots and the grain
  of both square families). `chess-3d.js` mirrors the square, frame and brass
  values of these sets in `SKINS`; add a skin to both, to the selector, to
  `normalizeBoardSkin` and to all sixteen locales. The vendor square colours
  stay overridden by the app stylesheet. The coordinates sit in the wood rim
  (`data-rim-coords`, a 10x10 grid built by `chess-table.js`), not inside the
  squares (`showCoordinates: false`), and `is-flipped` on the root swaps the
  grain parity. Markers: the last move tints both squares (`marker-square`),
  the selected piece carries `marker-circle-primary`, a checked king sits on
  `marker-circle-danger-filled`, the hint is a marching `marker-frame`; the
  vendor stylesheet dims every marker, so each app rule sets its own opacity.
- Chess layout is one centered board column: the view switch and material score
  share the pane head row, the status ribbon closes the column below it, and
  the table between them stacks the opponent plate, the board shell and the
  player plate (`.vd-chess-table`). The head, the plates and the ribbon follow
  the measured board width (`--chess-frame-size`, written by `chess.js` on the
  app root) and fall back to `--chess-column`, so head, plates, board and
  ribbon share one optical column at every window size; the ribbon uses
  `border-box`, so its padding never widens it. The board box fits the pane
  height (`container-type: size` on the shell plus `100cqh` in the frame
  width), so a tall window gets a bigger board and a short one never clips it;
  `chess.js` measures the shell only, so a taller plate costs board height.
  The 2D board is that square box; the 3D board is a perspective scene and
  takes the whole board area (`.vd-chess.is-3d`), so a wide pane lets it spread
  into the free width and head, plates and ribbon follow the full width there.
  The right sidebar widens with the window (`clamp(340px, 22vw, 420px)`),
  folds its settings away into a disclosure, pairs the open fields in two
  columns and scrolls instead of clipping when the window gets short. Up to
  820px the app stacks: the sidebar takes `clamp(150px, 34%, 280px)` of the
  window height and scrolls, both plates share one row under the board, and
  head and ribbon span the pane (following the board width there would wrap
  the head, shrink the shell and starve the board in a loop). The panels carry
  their own display rule, so the tab switch needs the explicit `[hidden]`
  reset. Never let a compact row stretch across the full pane and never size
  the board from the browser viewport (`vh`).
- `chess-table.js` renders from the state `chess.js` owns: `ChessTable.update`
  paints both plates (name, captured tray, material lead, clock, active and
  thinking state) and the sidebar's captured tab, and is called from
  `updateCaptured` and every clock tick; `chess.js` no longer formats clocks.
  `state.captured.w` lists the white pieces that were taken, so the tray of a
  side is the list of the other colour. In local play the plates carry the
  colour names; otherwise the human is `desktop.chess_you` and the engine is
  `desktop.chess_opponent_computer` · `desktop.chess_strength` plus its level.
- Chess keeps the board input in one state: `chess.js` disables the move input
  before it enables it again, because `cm-chessboard` refuses a second enable
  and the local 2P mode keeps the input after every move. Review jumps set the
  position without animation: the vendor queues animated position changes
  without cancelling them, so a backlog of review glides delayed the next
  real move's animation and kept the move input locked in `moveDone` while a
  quick click was dropped. The move list is a
  widget of `chess-fx.js` (`window.ChessMoveList`), the tab strip a second one
  (`window.ChessTabs`): a move is a real button and carries `aria-current` for
  the move the board shows, the tabs form a tablist with a roving tabindex and
  arrow-key navigation, the status line is a polite live region and the
  keyboard legend (`.vd-chess-keys`) names the F/M/V and arrow shortcuts.
  Actions
  that do not apply rest instead of doing nothing: undo, hint, resign and draw
  are disabled while the opponent thinks or the game is over. The draw action
  ends the game, so it carries `desktop.chess_draw` and is confirmed with
  `desktop.chess_confirm_draw`; the offer wording stays unused. Verify with
  `go test ./ui/ -run TestDesktopChess`, `node scripts/test-chess-assets.mjs`
  and `node scripts/test-chess-browser.mjs` (plates, rim order and flip, skins,
  clocks, selection and legal-move markers, capture trays, the stacked layout).
- Every chess glyph is an action icon: the template in `chess-fx.js` gives every
  icon the `vd-chess-action-icon` role, so the shell runtime draws it in the
  colour of its own control (a packed atlas or a symbol in the current colour).
  A plain theme image keeps the dark colour of its file and disappears on the
  dark chess chrome, so the review scrubber and the settings row keep the role.
  Verify with `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run
  TestDesktopChessIconsStayVisible`.
- `writer.js` owns Autor's native DOCX document, file operations and lifecycle;
  its `translate('editor.documentContent')` callback uses
  `desktop.writer_content` for the editable `.docx-pages` accessible name.
  Keep that name through page redraws and resize; localize the key in all
  sixteen desktop locales and verify it in the Writer browser and locale tests.
  `writer-commands.js` owns the command table every surface reads (menus,
  toolbar, shortcuts, tooltips), the one "blocked while suggesting" rule, the
  `can`/`run` gate and the colour conversion; `writer-toolbar.js` renders the
  toolbar from that table and owns its overflow popover and roving tabindex;
  `writer-menus.js` builds the window menus from it (`build`) and sets them again
  only when `menuSignature()` in `writer.js` changes, because the shell reads
  `disabled` and `checked` when menus are set and setting them closes an open menu;
  `writer-dialogs.js` holds the dialogs (table size, link, go to page, word count,
  writing goal, shortcut overview), all through `shared/form-dialog.js`. The status bar
  and Tools menu open the same statistics and goal dialogs. Count body words by
  locale, estimate reading time at 200 words/minute and report selection counts
  separately. A goal belongs to the open document in this window. Reset on load,
  keep on Save As, and never write it to the DOCX, draft or browser storage;
  `writer-context.js` owns the two context surfaces: the bar over the ruler (`kind(snapshot)` picks image, header/footer or table; `bars` lists its commands) and the right-click menu (`sections(target)`), both built from the registry. The engine moves its caret on a right-click, so the module keeps a right-button press from the engine while there is a selection or a selected image, and lets a plain caret follow the click. A right-click on an image that is not selected selects it first with a synthetic left press, because the engine acts on the selected image only. Items only the app can build (accept or reject the change under the pointer, unlink, update a table of contents) are the `@` entries; every context-menu item names an icon the shell has, because the shell draws an unknown key as text;
  Recent documents come from the shell's list: the shell hands Writer `recentFiles`,
  `recordRecentFile` and `forgetRecentFile` in its context. `remember()` in `writer.js` records a
  file that was loaded, renamed or saved under a new name, and a new document once a save finds
  text in it, so a blank launch never fills the list by itself; a file that answers 404 is
  forgotten. `WriterMenus.recent` picks Writer's own entries without the open document for
  File > Recent documents, and the list is part of the menu signature.
  `OfficeSession.drafts()` lists kept drafts without their bytes. File > Unsaved drafts
  (`drafts()` in `writer-dialogs.js`) restores one through `load(path, null, true)`, which skips
  the recovery question and starts a new document at the draft's path when the file is gone, or
  deletes it with `deleteIf`. In the form dialog a `select` with `size` is a list, and the extra
  button answers with the field values;
  `writer-layout.js` is the pure layout model: `units(locale, region)` gives centimetres, or
  inches for an English interface in a US browser, with comma or point on input; `papers` and
  `margins` are the catalogue; `pageFields`/`pageInput`/`pageCommand` and
  `paragraphFields`/`paragraphInput`/`paragraphCommand` turn the engine's state into the texts a
  dialog shows, keep dependent fields in step and build ONE command that carries only what the
  user changed, so an untouched dialog sends nothing and a mixed value is left alone. A length
  that shows like a paper edge or a preset margin is that exact value. `page()` and `paragraph()`
  in `writer-dialogs.js` build the dialogs from it; the Format panel reads and writes its lengths
  through the same unit and names it in the label. Tab stops and header/footer distance are not
  offered. In the form dialog `heading`, `half`, `suffix`, a `mixed` checkbox and
  `onInput(changed, values, set)` exist for these dialogs. Browser checks never hold a length as
  a literal text: the fixtures run in inches;
  `writer-templates.js` holds the built-in templates and the rules for the user's own. A built-in
  template is a recipe (`recipe(id, tr, {date, inches})`: paper, margins, blocks, footer) and
  `build` turns it into DOCX bytes in a scratch editor inside the empty mount, so
  `load(target, template)` starts every templated document from finished bytes with no undo steps
  (`template` is `'blank'`, a built-in id or `{bytes}`). The recipe goes in as HTML because the
  engine's import is known to keep alignment, font size, bold and paragraph spacing; in a table it
  reads the column width from the `width` attribute only, the borders from the cell style and an
  alignment only from a paragraph inside the cell. Paragraph styles and the footer's page fields
  are set by commands afterwards. The user's own templates are the DOCX files in
  `Documents/Templates` (`folder`): `saveTemplate` in `writer.js` writes there and the server
  creates the folder with the first file; `ownTemplates` lists it and takes the refusal for a
  missing folder as "none". A document from a template gets a new `untitled-` path and is not
  written before its first change. Printing gives every painted page a named `@page` of its own
  size (`WriterLayout.sheets`), so sections of different formats print right;
  `writer-pdf.js` packs those painted pages for the server's PDF renderer. `paint` in
  `writer-panels.js` is the one way to the print frame, for Print and for the PDF: the scratch
  editor lives in `#source` and decodes the pictures, the pages are painted into `#pages`, where a
  picture is only a placeholder, so `graft` copies the decoded drawings over by
  `data-drawing-node-id` and `inline` turns their `blob:` addresses into `data:` ones before the
  scratch editor goes. Never paint into the scratch editor's own container. `pack` returns one
  HTML page without script or link: the engine stylesheet inline and an `@font-face` only for the
  faces the pages use, under the family name the pages ask for, from the file the engine laid the
  text out with (`source`: own file or substitution). `pdf` (Download as PDF) posts that page to
  `/api/desktop/office/pdf` and falls back to the print dialog with `pdf_hint` when the server
  answers `pdf_unavailable`; `pdfSave` posts it with `?path=` and asks before `overwrite=1`;
  `writer-session.js` owns revision-bound autosave and IndexedDB recovery;
  `writer-panels.js` owns formatting, search, review, AI and snapshot printing.
  `writer-objects.js` turns the Format panel's table and picture fields into engine commands and
  touches no editor. Borders are drawn with a pen (one of four line styles, width in eighths of a point, colour;
  dashed and dotted are left out because the engine does not paint them on a left edge that had
  no line before)
  that the panel keeps per window; `borders` in the registry is marked `pen` and takes it through
  the host. A border command acts on the engine's cell selection, which only a mouse drag across
  cells makes, and otherwise on the one cell at the caret: never loop over a table's cells to
  border "the whole table", because each cell would be its own undo step (the engine's history
  groups cover text and paragraph formatting only). A picture's size goes through `sizeCommand`
  (locked keeps the proportions), its crop is in percent of the picture. `replaceImage` in
  `writer.js` keeps the width, lets the height follow the new picture and tries the file as it
  is, then as PNG, then as JPEG, because the engine takes only the format the picture has. The
  wrap list follows `snapshot().image.canChangeWrap`. Inserted pictures can switch between
  inline and anchored wrapping. Keep the two-way roundtrip in `verifyWriterObjects`.
  Repeat header row, table alignment and picture position stay hidden. The toolbar's style list
  stays a `<select>`; with `appearance: base-select` its options carry `stylePreview` as inline
  styles, and without it the list is plain;
  A new command is one entry in `DEFINITIONS`: a `slot`, a `command` (an engine
  command without a slot), or neither for an app action, which also needs its
  `case` in `act` in `writer.js` (panel and zoom-preset actions are matched in
  `act` without a `case`). A window menu lists it in `build` in
  `writer-menus.js`; a toolbar control is its id in a `GROUPS` entry; a contextual-bar control is its id in `bars` in `writer-context.js`; `scope` limits an app action to one editing scope;
  `scripts/test-writer-menus.mjs` fails for a command that no menu lists and that
  is not one of its toolbar-only ids. `icon` is a shared key for menus and the
  toolbar, `glyph` is drawn by `writer-toolbar.js` only. Clipboard and
  engine-owned keys (`hint`, for example Ctrl+X, Ctrl+B or Ctrl+A) are never
  `shortcut`; a menu `shortcut`, undo and redo included, is dispatched by the
  shell outside editable content. Never test
  `editingMode==='suggesting'` to gate a command: ask `commands.blocked(type)` or
  `commands.can(command)`. Toolbar controls carry `data-tool`, because the panels
  JSON-parse every `[data-command]`. `shared/form-dialog.js`
  (`window.AuraFormDialog`) is the multi-field dialog, with `static` rows for
  read-only information, a `grid` that fills two number fields, and `extraLabel`
  for a third button; it mounts on the body so
  an app's key handlers never see its keys. Verify `npm run test:writer`.
  The Apache-2.0 core and local fonts are pinned to 2.46.0 and generated by
  `scripts/build-writer-vendor.js`. Do not add Pro packages or Quill to Autor.
  Opening a DOCX that a Writer window already shows (Files, the agent's
  `open_in_app`) focuses it and calls `reloadIfChanged()`: the window reloads
  when the file's ETag moved since load or the last save, and unsaved edits are
  never replaced (conflict notice with Save As and reopen instead). Markdown/HTML/TXT open as a new
  import copy, so their windows never match a re-open. Verify
  `TestDesktopWriterReloadsChangedFileOnReopen` (`AURAGO_RUN_BROWSER_SMOKE=1`).
- Autor's command table names the shared icon key of every command (`icon`); a
  command id is never an icon name. The shared atlases have no
  key for text alignment, underline, indent or the colour controls, so the app
  draws those few glyphs itself in `writer-toolbar.js` (`.writer-glyph`) instead of
  adding a new shared asset. `text.color` takes a bare six-digit hex and
  `text.highlight` an `ST_HighlightColor` name, so the toolbar and the format
  panel both convert the picked colour through `commands.valueCommand`; the format panel
  colour pickers were broken before that. The ruler mirrors the engine's
  rendered page box, so its zero mark stays on the text edge when the window,
  the side panels or the zoom change. The document menu closes on an outside
  click and on Escape, the focus mode shows its own exit button, and the
  outline marks the section that owns the caret. Paragraph styles show
  localized names (`desktop.writer_style_*`) while the engine style ids stay
  the values.
- The Calendar is three continuations inside the shared Desktop IIFE, bundled
  in this order after `core/media-keys-runtime.js`: `calendar-views.js` (date
  math, `Intl` formatting, pure HTML renderers for month grid, week/day time
  grid, agenda, mini month, sidebar agenda and skeletons), `calendar-editor.js`
  (appointment editor dialog, quick-peek popover, recurring creation, contact
  participant picker) and `calendar.js` (per-window session state, incremental
  `paintCalendar`, navigation, keyboard, drag/drop, snackbar with undo, window
  menus and cleanup). None of them is loaded lazily. Styles live in
  `ui/css/desktop-app-calendar.css`, registered for `calendar` in
  `module-loader.js`; `desktop-app-planning.css` owns only Todo and the music
  player and must not regain `.vd-calendar-*` rules.
- The calendar grid must fit the actual window width including its command bar,
  all seven weekday columns and the hour gutter. Keep date jump and creation
  reachable in the normal and maximized mobile window.
- Calendar contracts: views are `day`, `week`, `month`, `agenda`; view,
  sidebar and completed/cancelled filters persist in localStorage
  `aurago.desktop.calendar.prefs`. Rendering is incremental per session (no
  full shell re-render); loading uses skeletons. A newer list request wins,
  and an older response does not paint. While the document is visible, the
  open calendar reloads at the same 60-second cadence as the current-time
  line. The first load error shows `desktop.load_failed` and a retry button
  only. Reschedule (drag/drop, 15-minute snap in time columns, time kept on
  month cells), status changes and deletes are optimistic with rollback and
  an inline `[data-cal-snackbar]` undo; they never call
  `showDesktopNotification`. Delete commits when the undo snack ends, and
  undo keeps the same appointment id. Overdue is server-derived: moving an
  overdue appointment into the future sends `status: 'upcoming'`. The agenda
  keeps overdue days that are before today. Reminder presets map to
  `notification_at`; enabling "wake the agent" forces a reminder. Repeat
  create sends one `appointments` array. The server inserts 1 to 30 rows in
  one transaction. A single object POST is unchanged. A read-only desktop
  disables create, drag, status and delete, and shows `desktop.cal_readonly`.
  Single-click on a day/slot opens the editor; clicking an event opens the
  peek popover inside `.vd-calendar-shell`. Keyboard: `T`/`Home` today,
  `N` new, `D`/`W`/`M`/`A` views, `/` search, arrows/PageUp/PageDown
  navigate, arrows on month cells move the roving selection, `Esc` clears
  search. Searching switches to the agenda view and restores the previous
  view when cleared. All shell clicks go through one delegated handler in
  `wireCalendarShell` that matches `data-cal-*` selectors with `closest`, so
  the shell element itself must never carry one of those attributes: the
  active view is exposed as `data-cal-mode` and `data-cal-view` belongs to
  the toolbar tabs only. The editor is appended to `document.body` as a
  modal; a document-level capture `keydown` closes it on `Escape` regardless
  of focus and is removed in `closeCalendarEditor`. Closing a window
  disposes only that session's editor. The clock popup matches the local
  calendar day. The stylesheet keeps `[hidden]` authoritative inside
  `.vd-calendar-shell`, `.vd-calendar-editor` and `.vd-calendar-peek`
  because several fields use flex/grid classes. Verify with
  `go test ./ui -run TestDesktopCalendar` (the browser flow needs
  `AURAGO_RUN_BROWSER_SMOKE=1`).
- `cheater*.js` implements the Cheater app, a cheat-sheet manager with a
  textarea-based Markdown editor, live preview, Markdown toolbar, command
  palette (spotlight), and attachments side panel.
- `sheets.js` owns Tabellen's Autor-style chrome, document lifecycle and native
  Univer OSS 1.7.0 instance. `sheets-data.js` owns localized inputs, CSV and
  templates; `sheets-panels.js` owns formatting, data, search, AI and print;
  `sheets-charts.js` renders five editable Chart.js chart types on the sheet.
  Committing an address-box jump keeps keyboard focus on the Univer grid so
  arrow keys continue moving the active cell. Verify with
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run
  TestDesktopSheetsAddressNavigationBrowser -count=1`.
  A blank starter remains clean until an edit or explicit Save; imported and
  built-in templates still autosave their content. Also verify
  `TestDesktopSheetsBlankStartupDoesNotAutoSaveBrowser`.
- `code-studio/*.js` implements Code Studio, the IDE. Its parts and contracts are in `code-studio/AGENTS.md`.
- `openApp(appId, { reload: true })` draws the open window of an installed app anew, for the program that has just published it;
  without the option, and for built-in apps, the window only comes to the front. `sdk-events-bootstrap.js` passes the desktop event
  `code_studio_run` on as `aurago:code-studio-run`. Verify `TestDesktopOpenAppReloadBrowser`.
- `sysworld*.js` implements System World, the island city desktop app. Module map and contracts:
  the System World section below. The isolated Three.js 0.188.0 ESM renderer does not replace the
  legacy global used by other apps.
- `looper.js` plus `looper-monitor.js` implement Looper v2. See the Looper
  contract in the Child DOX Index.
- `game-maker-studio-api.js`, `game-maker-studio-preview.js`,
  `game-maker-studio-modals.js`, and `game-maker-studio.js` implement Game
  Maker Studio: a project library, 2D/3D creation dialog with idea chips,
  agent progress (activity, elapsed time, usage and a job feed outside both panes), result cards for ready/failed jobs,
  revision history, change requests, and a live game preview in one maximized
  desktop window.
- `live-speech.js` mounts the shared realtime-speech panel on the desktop in a
  compact window (preset 440×520, min 340×460 in
  `window-shell-runtime.js`; panel mounted with `compact: true`).
  The desktop header's speaker control lives beside the FX toggle and opens
  the shared audio settings dialog; pass its `[data-live-speech-audio-controls]`
  host through the mount `audioControls` option.
  The shared panel places its animated persona beside wrapping, scrollable
  captions; small windows scroll vertically. Avatar disposal uses the existing
  panel unmount and preserves `keepSession`. The decorative FX remain separate
  from the avatar and never control its mouth from microphone levels.
  OpenAI, xAI, and Gemini stay on their existing streaming adapters. Speech
  Lab is a keyless `local_s2s` profile that transcribes and speaks through
  the managed or external s2s container. The app shows
  `/api/desktop/integrations/speech-lab/status` and may start a managed
  container through `/api/desktop/integrations/speech-lab/deployment/start`.
  Load the `chat` translation section with `live-speech` for the shared
  panel and audio controls even when the chat has never opened.
  Use the shared panel's `speechLabCanStart` for the status response, including
  models available on demand. Keep a selected starting or unverified profile
  visible with session start disabled. Always allow stopping an active session.
  Reject older status responses after decoding their body and on disposal.
  `live-speech-fx.js` loads before `live-speech.js` and renders the
  audio-reactive background canvas (`window.LiveSpeechFX.create`, per-window
  instance with `setEnabled`/`dispose`, FX toggle persisted under
  `aurago.desktop.livespeech.fx`). On the transparent canvas it draws aurora
  blobs, a rotating radial voice halo with a pulsing orb and speech-onset
  ripples, an oscilloscope ribbon from the real microphone waveform, and a
  full-width bottom spectrum equalizer with peak-hold caps; the panel and
  header turn glass while it runs (see the material note above), so the
  visualisation shows through the compact window. Reactivity comes from the
  runtime `level` event (mic RMS emitted by `RealtimeAudioGate`), the local
  microphone taps `getInputSpectrum()` / `getInputWaveform()` (the gate's
  analyser tap on the browser input at 70 Hz–8 kHz log bands and its rolling
  frame buffer for every input mode, delegated by the runtime; display-only,
  never sent anywhere) and the optional adapter output taps
  `getOutputLevel()` / `getOutputSpectrum()` (PCMPlayer for Gemini/xAI,
  zero-gain MediaStream tap for OpenAI, MediaElement tap for Speech Lab);
  without a tap the FX fall back to RMS-shaped bars. The FX must keep its
  pooled particles, DPR cap, and `prefers-reduced-motion` static fallback,
  and must never feed the avatar mouth. Verify `node --check` on the touched
  modules, `node scripts/test-live-speech-fx.mjs`,
  `node scripts/test-realtime-speech.mjs` and
  `go test ./ui -run TestDesktopLiveSpeechLoadsSpeechLabProvider`.
- `sip-phone.js` is the entry of the Phone app (lazy, loaded last): instances,
  events, keyboard, contacts loading, key tones and the missed badge. The app
  fills its window with a tactile telephone look (earpiece grille, recessed
  smoked-glass OLED readout display, sculpted 3D keypad with homing pip,
  illuminated hardware call controls and LED indicators) and no outer fake-phone
  statusbar or notch frame: one field "Name or number" with matches, three views
  (Dial, Recents, Contacts), settings in a sheet behind the gear, and the call
  pane that takes over during a call.
  Contacts come from `/api/desktop/integrations/contacts`. The same app runs
  windowless as the desktop gadget (see `sip-phone-gadget-runtime.js` in the
  Child DOX Index).
- `pixel*.js` implements the Pixel image editor. Its module structure, contracts, file ownership and test commands are in
  `## Pixel` at the top of this file. The sticker contracts below still apply to Pixel sticker layers.

## StarTrader

- `startrader` (category `games`) is a built-in offline space trading game. Its modules are the 133 classic scripts of
  `ui/js/desktop/apps/startrader/`, loaded in the order of `assets/startrader/modules.json` (the loader entry in
  `js/desktop/core/module-loader.js` and the Go guard must agree with it). The namespace is `window.StarTrader`; the
  window entry is `StarTraderApp` (`render`, `dispose`, `debug`). Core modules are DOM-free and run in Node; state is
  plain data; all randomness comes from seeded streams; texts are keys `startrader.<area>.<name>` with English in
  `assets/startrader/i18n/en`. The eight stylesheets are `css/desktop-app-startrader*.css`, scoped under `.stt-app`, with
  `stt-` classes and `stt-is-*` state classes. Recorded music plays by default. The optional live synth uses
  the Strudel frame served by `/api/desktop/startrader/strudel`.
- Runtime rules, the load-order contract, the file map and the traps are in `ui/js/desktop/apps/startrader/AGENTS.md`;
  the asset pipeline is in `assets/startrader/AGENTS.md`; the feature guide is `documentation/startrader.md`.
- Verify `npm run test:startrader`, `go test ./ui -run '(?i)startrader'`, `go test ./internal/server -run '(?i)startrader'`
  and the Node suites `scripts/test-startrader-*.mjs`.

## Ownership

Owned by this subtree. Backend integration lives in `internal/server/` and app
registration lives in `internal/desktop/types.go`.

## Local Contracts

- Desktop agent chat resolves the server microphone policy for every new capture. Use the shared recorder for `cohere_nano` and fail closed on policy errors. Keep active stop/send actions independent of a fresh policy lookup.

- Apps with unsaved state register `ctx.registerSessionAction(windowId, {inspect, decide, save})` for two-stage shell logout. `inspect()` is pure and returns `{dirty, revision, label}`; revision covers document identity and editable content, not merely a resettable counter. `decide(snapshot)` uses `ctx.decideSessionAction` and returns `save`, `keep` or `cancel` without saving/discarding/cleanup. `save(expectedRevision)` returns `{revision: expectedRevision}` only after persistence acknowledges that same content and `inspect().dirty` is false. Keep means no operation and must never delete a previously saved draft. Preserve existing direct-close guards; shell disposal unregisters participants. Mailer extracts its guard and participant into `mailer-session-actions.js`, loaded before compose. The native text Editor shares its dirty tracking with direct close and logout.
- Logout inspection includes pending cell/form/note inputs before debounce or blur. Committing those same values, acknowledging a server save, and generating derived artwork do not count as new user edits. A later input or document switch still invalidates preparation. Untitled documents use the existing Save As flow; cancelling that picker or failing a write keeps the document and its recovery draft open.

- MeshCore loads `meshcore-device.js` before `meshcore.js`. The companion module
  owns Device/Settings pages and reception/contact details. Settings use topic
  navigation (a native select in narrow windows); inactive forms stay mounted so
  drafts survive section/page changes and refresh. Show disabled reasons and
  readback conflicts/partial results; keep uncertain-state reconciliation visible
  above every section. Radio edits require a before/after confirmation. The Device
  overview separates identity, capacity, radio/features and timestamped diagnostics;
  unavailable values remain unknown. Local diagnostics poll only on the visible
  Device page, at least 30 seconds apart; remote diagnostics start only from
  explicit contact actions and poll bounded server jobs. Settings drafts and
  diagnostics never enter browser storage. Keep device flags/favorites distinct
  from Messenger favorites and agent trust. Dispose timers, requests and dialogs;
  verify both themes and narrow windows with `TestDesktopMeshCoreDeviceBrowser`.
  Firmware/API/privacy contracts are owned by `internal/meshcore/AGENTS.md`.

- Agent Chat displays transient typed `llm_route` metadata through the shared
  `AuraLLMRouteBadge` helper. Update the originating turn's badge on fallback,
  render model/provider strings as text, and keep metadata out of answer bubbles
  and persisted chat history. Runtime routing is owned by `internal/agent`.

- Built-in app load order is defined in `ui/js/desktop/core/module-loader.js`.
- `ctx.setWindowMenus` owns the native per-window menus. When a narrow titlebar has more than five menus, show the translated `desktop.menu_all` entry with every full menu name in its nested list; keep the original action routing and shortcut registration. Verify the 390 px windowed and maximized Writer path in `TestDesktopAuroraBrowser`.
- `calendar-views.js`, `calendar-editor.js` and `calendar.js` are the Calendar
  source of truth. `desktopMainParts` in `scripts/build-ui-bundles.js` must
  keep exactly that order, after `core/media-keys-runtime.js` and before
  `core/menus-and-routing.js`, so `renderCalendar` and its helpers stay inside
  the shared Desktop runtime closure without duplication.
- Game Maker modules load in their registered API/activity/preview/modals/assets/
  shell order. Preserve per-window state, disposal, accessible controls and
  container-responsive Agent/Preview panes.
- Show the request, current activity, usage, compiler/browser diagnostics, recent
  agent images and published revision. No check quota, repair count, guided-base
  nudge, model-size admission dialog or mandatory preview visibility.
- The interactive iframe remains playable and uses sandbox="allow-scripts
  allow-pointer-lock", without allow-same-origin. Parent bridges validate the
  exact iframe, project, channel and narrowly scoped revision grants.
- Independent server screenshots are labeled Agent view, including build ID.
  Accept only same-project agent-capture URLs; keep three displayed images.
  Their lifetime and state are independent of iframe reload/visibility.
- Browser diagnostics are build-scoped. No gameplay driver or automatic visual
  review runs in the iframe. Loading settles for arbitrary HTML, without a canvas.
- The repair button submits a fixed localized request. Include actual error
  messages and paths through `preview_diagnostics` only. The browser test
  verifies the request, diagnostics and preservation of the draft text.
- Continue/stop/provider/model selection and usage remain. Provider context/output
  limits are informational; no Game Maker minimum or compact editing mode.
- Failed/cancelled jobs retain drafts and the last revision. Retry restores the
  draft; revision restore/adopt/export preserve server integrity and permissions.
- Show the stream interruption hint for `stream_idle_timeout` and legacy
  `model stream stalled` errors with a missing or `internal` code. Keep the
  technical message in details. Verify `TestGameMakerStudioLayoutBrowser`.
- Keep Voxel parent-only saved-game grants, CAS/version conflicts, flush-before-
  replacement, new-window player bridge and opaque iframe isolation. Agent-browser
  saves are temporary and never share published save credentials.
- Existing asset selections, optional framework catalogs and revision history
  remain available. Old plan records may be shown as historical data.
- For `find_assets`, show the localized library search activity without the
  brief or candidate list. Keep automatic selection optional in the Assets hint.
  Verify `TestGameMakerActivityTerminalBrowser`.
- Visible strings use game_maker.* in all 16 desktop locales. Destructive actions
  use shell dialogs. Missing modules use game_maker.modules_load_failed.
- Galaxa modules attach to the shared `window.GalaxaCore` (GC) namespace and
  expose `GC.create<Name>(ctx)` factories that augment a per-instance `ctx`
  created via `Object.create(GC)` in `galaxa-deluxe.js`.
- Galaxa load order is defined under the `galaxa-deluxe` entry.
  `galaxa-constants.js` and `galaxa-tweens.js` must load before factory modules.
  Split modules (soft budget **≤1000 lines** per file): `galaxa-entities-{core,
  spawning, behaviors, combat, weapons}.js`, `galaxa-render-{effects, stage, hud,
  world}.js`, `galaxa-audio-{core, sfx, music}.js`, `galaxa-enemy-motion.js`,
  `galaxa-enemy-fx.js`, `galaxa-enemy-tactics.js`.
  Orchestrator glue stays in `galaxa-entities.js`, `galaxa-render.js`, and
  `galaxa-audio.js`.
- `galaxa-campaign.js` owns seeded run randomness, the pause-aware game
  scheduler, 30-stage sector waves and six sector-boss encounters. Classic,
  Mirror and Daily use `GC.getStagePlan`; Boss Rush uses those six bosses.
  Gauntlet remains twelve waves; Endless and Hyperdrive retain their spawners.
  Sector bosses use `sectorBoss` and three HP phases; legacy `boss` enemies
  remain formation commanders. Route all damage through `ctx.damageEnemy`
  and finalize sector-boss rewards/destruction once in `updateCampaign`.
- `galaxa-sprites.js` preloads and validates local `img/galaxa/atlas.json`
  and PNG sheets before the title screen. All atlas requests use the page's
  BuildVersion; fixed art revisions fail the resource server's version check.
  Verify with `node scripts/test-galaxa-assets.mjs`. Animation rectangles, durations,
  loops and anchors belong in that manifest; never restore inline pixel
  definitions or fixed frame counts. Collision geometry is independent of art.
  Asteroid animations opt into `blendFrames`; adjacent anchored frames, including
  the loop boundary, blend on one reusable scratch canvas without adding phases
  to the sprite cache. Preserve opacity and nearest-neighbor scaling. Verify
  `TestGalaxaAsteroidAnimationBrowser` for continuity, Reduced Motion and cleanup.
  Sprite canvases have a 768-entry cap. Asset failures expose localized retry.
- Galaxa background order is sector scenery, stars, planets, then gameplay/HUD.
  Planet frame blending uses one reusable logical-size canvas and preserves body
  opacity; dim the colors rather than the alpha so stars cannot show through.
  Keep the two-sheet limit and verify `TestGalaxaPlanetOcclusionBrowser`.
- `ctx.stepFrame` runs a fixed 60 Hz simulation independently of rendering.
  Use `ctx.scheduleGame`, not wall-clock timers, for combat transitions.
  `resetRun` resets the run generation and seeded RNG; delayed work cannot
  cross run/disposal boundaries. Desktop `isActive` gates all controls;
  focus loss pauses and releases held input. The 540x720 field fits the
  available viewport at DPR 1/2 without cropping; touch has Parry/Super buttons.
- New gameplay audio is synthesized. Dual-bus chains feed the master
  compressor: SFX go through `sfxTone` (4.5 kHz highshelf) with a dedicated
  `reverbBus -> reverbNode -> reverbGain -> sfxBus` return; music goes through
  `musicFilter` (dynamic lowpass) and `musicMidScoop` (1.9 kHz peaking dip)
  with an isolated `musicReverbBus -> musicReverbNode -> musicReverbGain ->
  musicBus` return reusing the 0.55 s stereo IR buffer. SFX keep a 32-voice
  priority cap, `ctx.sfxCooldown` throttling (64-key cap), cached noise, and
  scale-harmonized cues via `MusicEngine.getActiveScale()`; music keeps a
  40-voice cap, `opts.pitchDur`, optional ADSR (`sustain`/`decay`/`release`),
  optional vibrato LFO (`vibDepth`/`vibRate`), 6 distinct biome motifs
  (`scale`/`kickSteps`/`snareSteps`/`bassStyle`/`leadVib`), 8-bar phrasing,
  filtered-noise ambient layers, 120 ms lookahead and bar-boundary shimmer
  transitions. Keep `img/audio/galaga.mp3` unchanged for title and demo,
  sync its volume via `GalagaMusic.syncVolume()` (`vol * musicVol / 100`),
  and stop it before synthesized gameplay. Persist volume zero.
  Verify `scripts/test-galaxa-audio-system.mjs` and `TestGalaxaAudioSystem*`.
- Arcade acceptance: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run
  'Galaxa|AdaptiveMusic' -count=1`; the 30-minute real-time browser run also
  needs `AURAGO_GALAXA_SOAK_SECONDS=1800` and Go `-timeout 35m`.
  `AURAGO_BROWSER_ARTIFACT_DIR` optionally saves screenshots/audio/metrics.
- Enemy movement visuals live in `galaxa-enemy-motion.js` with per-type presets
  in `GC.ENEMY_MOTION_FX` (pulse scale, dive trails, blink invisibility).
- Enemy-side effects live in `galaxa-enemy-fx.js` (`GC.createEnemyFx`, called from
  `galaxa-entities.js`): charge-up telegraph glints, feint/formation-shuffle blink
  rings, rage auras, rapid-kill lightning chains, per-hit impact pops, quantum
  phase-step rifts (`fxPhaseStep` + `fx.warp_rift`), shield-bee phalanx barrier
  ripples (`fxShieldGuardHit` + `fx.aegis_hex`), carrier launch-bay pulses
  (`fxCarrierDeploy`), kamikaze afterburner Mach cones (`fxAfterburnerSurge` +
  `fx.sonic_surge`), pincer launch links (`fxPincerCue`), non-lethal asteroid chip
  sparks (`fxAsteroidChip`), subtle formation weaver filaments, plus the
  smoldering crash-dive state (`SMOLDER`, tuned by `GC.SMOLDER`): hit enemies
  that tumble toward the player trailing smoke/embers and detonate after a seeded
  delay. It is
  drawn by `ctx.drawEnemyFxWorld(c)` between `fxDrawWorld` and `renderDangers`, and
  ticked by `ctx.updateEnemyFx(dt)` from `updateExp`. Pools are bounded by
  `GC.FX_CAPS` (`telegraph`, `enemyMarks`, `chain`, `smolder`, `dust`, `afterimage`, `charge`) via `ctx.settings.particles`,
  honour `ctx.settings.reducedMotion`/`prefers-reduced-motion`, and are cleared
  whenever the game leaves `PLAYING`/`STAGE_INTRO` so no mark freezes over menus.
- Attacker polish round (2026-11, second pass) adds the muzzle charge bloom
  (`drawMuzzleCharge` in `galaxa-enemy-fx.js`, tint from `GC.ENEMY_CHARGE_TINT`,
  cap `GC.FX_CAPS.*.charge`): every charging attacker grows a converging ring
  at its muzzle, and its progress is read from the live `e.shotWarning` against
  `e.shotWarnTotal`, so the tell can never drift away from the shot it warns
  about. Reduced motion keeps a static readiness dot instead of the bloom. The
  same round adds the shy peek iris (`fxShyPeek`), the return-volley flare
  (`fxVolleyReturn`), the berserk overdrive flare (`fxBerserkFlare`) and the
  mute-guarded `muzzleCharge`, `shyPeek`, `volleyReturn` and `berserkFlare`
  SFX. Tuning lives in `GC.MUZZLE_CHARGE`, `GC.FAKEOUT`, `GC.SHY`
  and `GC.BERSERK` in `galaxa-constants.js`.
- The quirk contracts are strict and are pinned by
  `scripts/test-galaxa-attacker-polish.mjs`: the "volley" quirk answers with
  exactly one shot (`e.volleySpent`), the "fakeout" quirk runs a longer tell
  than an ordinary shot (`GC.FAKEOUT.warningMult`) and displaces its muzzle,
  and the "shy" quirk never dives from the generic formation launcher - it
  peeks for `GC.SHY.noticeMs` first and only then commits.
- Enemy unpredictability (quirks, feints, squad/revenge/pincer dives, dive path
  profiles, species abilities) lives in `galaxa-entities-behaviors.js` with tuning in
  `galaxa-constants.js` (`GC.ENEMY_QUIRKS`, `GC.QUIRK_CHANCE`, `GC.FEINT`,
  `GC.SIDESTEP`, `GC.PINCER_DIVE`, `GC.SHIELD_GUARD`, `GC.CARRIER_DEPLOY`,
  `GC.SNIPER_REPOSITION`, `GC.KAMIKAZE_SURGE`, `GC.SQUAD_DIVE`, `GC.REVENGE_DIVE`,
  `GC.FORMATION_SHUFFLE`, `GC.DIVE_PATHS`, `GC.ATTACK_PATTERNS.cross_helix`).
  Quirks (`feint`, `fakeout`, `shy`, `volley`, `sidestep`, `berserk`) are assigned at both spawn sites through `ctx.assignEnemyQuirk` and are
  disabled on easy difficulty. The `FEINT` state aborts a dive and can never
  kill by body contact. Formation abilities (`shield_bee` guard, `carrier` live escort deploy, `sniper` post-shot glide, `sidestep` dodge) run only while `G.st === 'PLAYING'` so `STAGE_INTRO` formation geometry stays deterministic. Every gameplay decision must use the seeded `ctx.random`; only visual randomness may use
  `Math.random`, so fixed-step runs stay deterministic. Revenge dives are
  reported by `ctx.onEnemyKilled` from `registerKill`; rapid kills also spawn
  `ctx.fxKillChain`, and `damageEnemy` spawns the hit pop once per damage window.
- Weapon power-ups (rare/legendary): `rocket_launcher` / `mega_rocket` (homing
  salvo), `mine_layer` / `mega_mine_layer` (player mines via `ctx.pushPlayerMine`,
  cap `GC.PLAYER_MINE_MAX`), and instant `megabomb`. Mirror shots use
  `ctx.mirrorDuplicateBullets(fromIdx)` for rockets and normal fire. SFX:
  `rocketLaunch`, `rocketHit`, `mineDrop`, `mineExplode`, `megabomb`.
  `collectPU` tracks every pickup in `collectedPU` at entry for `power_collector`.
- `galaxa-enemy-tactics.js` owns the tactical enemy systems (`GC.createEnemyTactics`,
  loaded right after `galaxa-enemy-fx.js`, ticked from `updateExp`, cleared in
  `resetRun`/`startStage` and outside `PLAYING`/`STAGE_INTRO`, drawn via
  `ctx.drawEnemyTacticsWorld(c)` between `drawEnemyFxWorld` and `renderDangers`):
  escort V-formation dives and leader breaks (`GC.ESCORT_DIVE`), `shield_bee` Aegis
  Link conduits (`GC.AEGIS_LINK`), `flicker` mid-dive mirage decoys (`GC.FLICKER`),
  `martyr` delayed 4-bolt cross-bursts (`GC.MARTYR`), special bullet stepping
  (`boomerang_shot`, `burst_orb`), `boomerang`/`flank_cut` dive-path turn whips,
  species-specific hit marks, sniper lock-on reticle, dive intent chevrons,
  kamikaze surged cones, low-HP hull smoke, and attacker dive thruster plumes
  (`GC.ATTACKER_THRUST_COL`), all bounded by `GC.FX_CAPS` (`tactics`, `mirage`,
  `martyr`, `thruster`). Matching mute-guarded SFX: `escortLaunch`, `leaderBreak`,
  `mirageSplit`, `martyrWarn`, `martyrBurst`, `turnWhip`, `orbSplit`, `aegisLink`.
  Verify `scripts/test-galaxa-enemy-tactics.mjs` and `TestGalaxaEnemyTactics*`.
- Game mode logic lives in `galaxa-modes.js` (`GC.createModes(ctx)`): `gauntlet`
  (12 curated waves, no shop, 3 lives), `hyperdrive` (endless speed ramp +
  rotating modifiers; spawning/HP scaling matches `endless`), `mirror`
  (permanent horizontal mirror + 50% ghost damage; delayed enemy bullets mirror
  on spawn). Export `ctx.modesRestoreTimeScale()` for hitstop/slow-mo/continue/
  bullet-time recovery. Settings `mode` cycle plays `modeSelect` once via
  `GC.applySettingsInput`; daily challenge remains title hotkey `D`.
- Adaptive biome layers in `galaxa-adaptive-music.js` attach to the active base
  theme from `ctx.modesGetBaseMusicTheme`, not hardcoded `gameplay`; Stage 1
  initializes its ambient layer explicitly. `recompute()` unifies `baseTempo`,
  `combo`, `bossPhase`, `enemies` and `health` (resetting to neutral when
  `settings.adaptiveMusic` is false), and `updateMusicAtmosphere()` drives
  `ctx.setMusicFilter` for freeze, slow-mo, super charge, shop and pause.
- New Galaxa constants (biomes, super defs, parry tuning, explosion profiles)
  are added to `galaxa-constants.js`, not duplicated in game logic files.
- Galaxa visible UI strings use `galaxa.*` keys in all
  `ui/lang/desktop/*.json` files and must not rely on inline fallback text.
- Chess exposes `window.ChessApp = { render, dispose }`; every desktop window
  instance must own and clean up its own `chess.js` game, `cm-chessboard`
  board, Stockfish worker, Agent client, event handlers, and pending search
  token state.
- Chess loads `ui/js/vendor/chess-vendor.esm.js` with dynamic `import()` from
  `chess.js`; the lazy loader remains classic-script based. `chess-table.js`,
  `chess-3d-stage.js` and `chess-3d-markers.js` are classic scripts in the same
  lazy list, after `chess-fx.js` and before `chess-3d.js`; none of them owns
  timers or listeners, and their GPU resources are disposed with the 3D view.
  `chess-coach.js` joins that list after `chess-table.js`; it owns the
  watch-mode move timer and clears it through `window.ChessCoach.dispose`.
- Chess engine code must load Stockfish only from
  `/js/vendor/stockfish/stockfish-19-lite-single.js` and browser-side agent
  moves must call `/api/desktop/chess/agent-move`.
- Chess visible UI strings use `desktop.*` keys in all
  `ui/lang/desktop/*.json` files.
- Wrap the library header and its actions independently so opening the command
  palette and creating a sheet remain reachable on narrow windows.
- Cheater exposes `window.CheaterApp = { render, dispose, openSheet,
  openCreateModal, formatRelativeShort }`; every desktop window instance owns
  its own save debounce timer, preview debounce timer, polling timer, and
  AbortController for in-flight saves.
- Cheater create dialog: Enter creates the sheet only from the title or
  description field; in the tag field it only adds the tag, on a button it keeps
  that button's action, and IME composition ignores Enter/Escape. Verify
  `TestDesktopCheaterCreateEnterBrowser`.
- Cheater editor uses a stable `<textarea>` source (NOT `contenteditable`) so
  cursor, selection, and native undo stay intact. Live preview is rendered into
  a separate `.cheater-preview` panel via `window.marked`, sanitized with
  `window.DOMPurify`, and highlighted with `window.hljs`.
- Cheater view modes (`edit`/`split`/`preview`) are persisted per-window in
  `localStorage` under `cheater.viewMode`.
- Cheater toolbar is a separate `cheater-toolbar.js` module exposing
  `window.CheaterToolbar.mount(state, slot)`; toolbar buttons use
  `textarea.setRangeText` to stay caret-safe. Do not inline the toolbar into
  `cheater.js`.
- Cheater visible UI strings use `cheater.*` keys in all
  `ui/lang/desktop/*.json` files.
- Cheater tags are persisted through the `/api/cheatsheets` JSON API and must
  remain part of list normalization, creation, search, and card rendering.
- Cheater attachment uploads use `multipart/form-data` to
  `/api/cheatsheets/{id}/attachments`; client validation stays aligned with
  backend limits: `.txt`/`.md`, 1 MiB upload size, and 25,000 text characters
  per sheet.
- Sheets leaves undo/redo to inputs, textareas and contenteditable controls; sheet history shortcuts apply outside text editing. Writer disconnects its ruler ResizeObserver during window cleanup. Verify the Sheets app browser chrome/keyboard checks and app disposal checks.
- Sheets exposes `window.SheetsApp = { render, dispose, instances }`. Each
  window owns its engine/worker, requests, panels, chart canvases, operation
  journal and save queue. Load OfficeSession, data, panels and charts before
  sheets.js. The local vendor build imports only Apache-2.0 Univer OSS 1.7.0.
- Load `sheets-images.js` after charts and before `sheets.js`.
  `SheetsImages.create(state)` owns per-window image nodes in the existing charts
  overlay. `aux.images` stores ID, sheet ID/A1 anchor, offsets, dimensions, MIME,
  embedded data, alt text and readonly state on the same native auxiliary undo
  command as charts and print. Row/column operations transform/remove anchors in
  that transaction; sheet renames preserve stable IDs. Unsupported pictures stay
  readonly/opaque and unsafe unknown drawing references lock structural edits.
  Sheet copies give managed images new IDs and the copied sheet's ID in the
  native copy undo/redo transaction. Check aggregate image limits before copying;
  preserve existing chart references and reject unsupported structural copies.
- Sheets QR insertion captures document revision/signal and selected sheet/range
  before loading the shared dialog. Images preserve aspect ratio while dragging
  or resizing; arrows move one pixel, Shift+arrows resize four pixels, Delete
  removes. Existing snapshots, drafts, conditional writes, Save As, recovery and
  print retain image bytes; CSV warns about omitted images. Dispose removes image
  nodes and pointer listeners. Verify `TestDesktopSheetsImagesBrowser`,
  `TestDesktopSheetsQRDialogBrowser` (actual dialog/selection and XLSX QR decode) and the
  existing Sheets engine/app/recovery/versioned-assets browser checks.
- Resolve the engine import and formula worker through `AuraLazyAssets.versionedURL`
  so both match the desktop build, including after a cached pre-1.0 resource set.
  Verify `TestDesktopSheetsVersionedAssetsBrowser` alongside the app/recovery checks.
- Failed workbook loads release the editor/save queue and show New, Open and
  Retry actions with an error status. A confirmed 404 clears the shell's stored
  path; temporary failures retain it for retry. New uses a fresh create-only
  path and never recreates the missing file. Verify `TestDesktopSheetsLoadRecoveryBrowser`.
- The table chrome owns its feedback: every view button mirrors the panel it
  opened with `aria-pressed`, the three alignment buttons carry their own
  artwork (one shared glyph cannot tell them apart), the toolbar overflow menu
  holds print, XLSX, CSV and sheet options, and one popover stays open at a
  time. The sheet owns Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z and Ctrl+B/I/U; a text
  field keeps its own undo. Chrome labels live in the 16 desktop locales, and
  the selection size names rows and columns instead of guessing a plural.
  Verify `TestDesktopSheetsAppBrowser` (chrome block) and
  `TestDesktopSheetsChromeI18n`.
- Use the engine's formula, selection, clipboard, structural-reference and undo
  APIs. Do not restore the removed HTML grid or browser formula evaluator.
  Expand shared formulas before persistence, preserve forced strings, and parse
  native edits through the same locale-aware path as the formula bar.
- Current engine selection takes priority over a pinned toolbar fallback.
  Await clipboard commands; format disjoint selections as one native command.
  Formula recalculation events must not dirty the workbook.
- Enter in the address field applies the requested range immediately. Defer
  scrolling and focus until the workbook canvas mounts. Match its unit ID to
  the workbook. Compare sheet IDs because the sheet facade can change between
  calls. Cancel the transfer if the user moves focus or changes sheets or files.
  Verify
  `TestDesktopSheetsAddressNavigationBrowser` and
  `TestDesktopSheetsAddressNavigationDoesNotStealFocusBrowser`.
- PATCH editor-v2 uses ETag preconditions and an original XLSX source. Keep the
  structure journal until its own save succeeds; stale responses cannot clear
  newer edits. Save As and recovery copies preserve the original source bytes.
  Shared OfficeSession autosaves at 800 ms / five seconds and owns IndexedDB
  drafts separately for Writer and Sheets. Dispose all document resources.
- Plain-HTTP LAN installs have neither `crypto.randomUUID` nor
  `navigator.clipboard`. Use `SheetsData.uuid()` (getRandomValues fallback) for
  every ID, including the vendor action plugin, and treat clipboard reads as
  optional; Univer's copy id remains the paste fallback. Save As probes the
  destination with `HEAD`: a missing file uses `If-None-Match: *`, an existing
  file is replaced with its `If-Match` after the dialog's overwrite confirmation.
  A normal load reports `Saved`; only template, recovery and CSV loads start dirty.
- Preserved (`readonly`) charts, preserved images and `conditions_preserved`
  workbooks lock structural edits up front and name `structure_locked` in the
  notice; the Format panel replaces the conditional-formatting controls with the
  limitation hint. The action plugin never rewrites a readonly chart. Structural
  transforms drop editable charts whose range collapses below 2×2 or whose series
  become `#REF!` inside the same undo entry, and clear `aux.print` when its sheet
  is removed. Replace follows the search that produced the visible matches (never
  the current field), keeps numeric cells numeric, and refuses an empty query.
  Verify `TestDesktopSheetsLockedWorkbookBrowser` and the app browser checks.
- A CSV import runs before the open document is released: cancelling the dialog
  keeps the workbook and a retry reopens it. CSV parsing caps at 200k cells and
  reports the localized import limit. Chart creation stops at 256 and an
  empty chart range is rejected before the patch. IndexedDB draft opens and
  transactions fail closed after eight seconds (blocked second tabs included).
  Informational notices (limitations, "copy saved") hide Retry/Save As and never
  replace a conflict notice. Read-only keeps the overflow menu (print/export)
  reachable and the document menu has no fake rename; Save As filters the
  current macro extension. A pending note field belongs to logout inspection,
  `save`, `guard` and print/export commits. Borders/Fill open the format panel,
  Paste Special shows the data panel with its view state. Verify
  `TestDesktopSheetsCsvCancelBrowser` and the locked-workbook check.
- Sheets drafts are keyed by `origin:path#windowId`; two windows on one file
  cannot overwrite each other. Recovery lists drafts by path (the `path` index,
  DB version 2), restores the newest and deletes that entry after the next
  successful save. `sourceData` stays in the draft only for macro workbooks and
  structurally locked files (or hyperlink/table resources); plain workbooks
  rebuild from the snapshot. `OfficeSession.drafts` strips
  `snapshot`/`sourceData` and reports a size. Chart series cache on
  `state.dataRevision` + the data range/series, so selection, scroll and
  geometry do not walk chart ranges; the status bar sums only up to 50k cells
  and otherwise repeats the selection size. Verify the app browser chart-cache
  and large-workbook `refreshMs` checks.
- Use native chart/print mutations on the same undo stack. Charts remain real
  OOXML charts; unsupported chart types and workbook references are preserved
  and guarded. AI only proposes bounded changes to the explicit selection;
  apply once through native undo, and reject stale revisions. The assist
  endpoint requires `desktop:read`; applying is a separate native edit.
- The sheet stays light in every desktop theme. Use shared desktop menu/icons,
  16 desktop locales, local fonts and a <900px overlay inspector. Print/export
  captures current edits and waits for calculation, without moving selection.
- Writer exposes `window.WriterApp = { render, dispose, instances }`. Each window
  owns its editor, abort controllers, panels, draft and serial save queue.
  Autosave waits 800 ms, with a five-second ceiling during continuous typing.
  Acknowledgements cover only the captured revision. Suspend the queue during
  Save As and rename. Native writes require ETag preconditions. Save As probes
  the destination: a missing file uses `If-None-Match: *`, and an existing file
  is replaced only after confirmation with that file's `If-Match`. A failed copy
  retries the chosen destination. Rename sends `If-None-Match: *` on
  `PATCH /api/desktop/file` and then adopts the ETag from GET of the new path.
  An existing name stays put and uses `desktop.fm.paste_exists`. A conflict
  notice offers Save As and reopen; reopen confirms before discarding local
  edits. Retry stays for load failures and transient saves of the open file.
  A successful save clears conflict and save notices. Format paper recognizes
  Letter and A4 in both orientations; other sizes show a non-writing custom
  option. Format indent, hex color, highlight and image fields follow the
  selection. Keep the async close guard installed until cleanup and never
  replace failed loads with blank content.
- Writer Insert QR captures the native retained selection, document identity and
  package revision before lazy loading. Native image insertion requires a caret:
  collapse to the captured anchor and retain selected text. Pass generated PNG
  through the existing `insertImage`/native image command with requested physical
  millimetres converted to points independently of export pixels. Readonly and
  suggestion-mode restrictions apply again at insertion; document replacement
  closes the dialog. Keep native undo, serial saves, DOCX/print/export and recovery.
- Writer exposes New/Open after load failures and clears the persisted window
  path only on a confirmed 404. Transient errors retain it for Retry. Verify
  `TestDesktopFileLoadRecoveryBrowser` alongside the Sheets recovery check.
- Writer pointer selection must preserve the viewport, including clicks near its
  edges after toolbar focus. Core 2.46.0 supplies this behavior upstream; keep
  keyboard/programmatic reveal and drag edge autoscroll enabled. Retain the
  browser regressions when rebuilding or upgrading the core.
- Writer opens new, loaded and recovered documents at the first paragraph with
  the viewport at the top. Keep the loading cover through the draft lookup and
  initial caret placement. Restore typing focus only in the active editable
  window. Verify `TestDesktopWriterAppBrowser` and the Writer shell matrix. The
  document surface (`div.docx-pages`, contenteditable) spans every page and is
  taller than its `[data-scroll]` scrollport, so the shell's keyboard focus
  reveal skips it instead of scrolling to the document end; the Writer fixture
  shells cannot see this because they stop before `init()` registers the
  `focusin` listener, so `TestDesktopFocusedControlRevealKeepsDocumentTop` runs
  the real boot path through `desktopAuditBrowser`.
- Writer font-size controls display points and convert to integer half-points at
  the command boundary, including command availability checks. Reject invalid
  inputs before editing. Map app actions to existing shared icon keys; action IDs
  are not automatically icon names.
- Writer visible UI strings use `desktop.writer_*` keys in all
  `ui/lang/desktop/*.json` files. New keys require translations across all 16
  supported languages. Word counts and selected-word labels use localized
  singular and plural forms.
- Writer search uses the core's semantic matches and escaped context.
  Ctrl+F focuses Find and Ctrl+H opens Replace. Core 2.46.0 declares
  `replaceMatch` and `replaceAllMatches` but its tree editor refuses them.
  In `writer-commands.js` send replacements back to front through the public
  `surface.applyAutomationOps` gate in one undo unit. Preserve run formatting
  and tracking. Never apply partial batches across stories or truncated results.
  Keep the 25-row results list and the paint-only `writer-find` highlights
  separate from document formatting, undo and other highlight sets. Clear them
  when leaving search or changing documents. The outline follows heading levels,
  preserves parent context when filtering and keeps folds per open document.
  Verify `verifyWriterNavigation` in `TestDesktopWriterAppBrowser` and the
  `AURAGO_WRITER_MATRIX=1` path of `TestDesktopAuroraBrowser`.
  Review uses public EditorModule/store contracts.
  Structural commands without reliable tracked revisions stay disabled while
  tracking. AI suggestions bind to the source revision and require explicit apply.
  Print and exports serialize the current editor, never stale server content.
  Unknown package parts and authored font names must survive native saves.
- System World (`sysworld*.js`, desktop app `system-world`): the island city, with a race boat, four small
  islands, information terminals, a games hall and a telephone booth. Purpose, owners and contracts below.
  Verify with the System World checks at the end of this section.
  - Entry: `sysworld.js` owns the per-window lifecycle, menus, selection and the memory-artifact feed, and
    exposes `window.SysWorldApp = { render, dispose, inspect }`. The desktop loads the script with
    `loadAppScript('system-world')`; `desktop-foundation.js` maps the app to `SysWorldApp`. The classic
    modules share `window.SysWorld`.
    The entry imports `/js/vendor/system-world/city.esm.js` only when a window opens.
  - `sysworld-scene.js` is build input, not a classic script: rebuild with `node scripts/build-system-world.js`;
    `--check` verifies the output. Three.js is pinned to 0.188.0.
  - Strings use `sysworld.*` keys; the app name uses `desktop.app_system_world`.
  - Artifact feed: `sysworld.js` polls GET `/api/desktop/system-world/memory-artifacts` every 24 s
    (`delay = 24000`) and waits 90 s after a failure.
- Shared data (`sysworld-data.js`, `NS.data`): one read-only subscription set for all windows. The overview and
  world snapshot (`/api/desktop/system-world/snapshot`) refresh every 10 s, knowledge-graph nodes and edges every
  90 s, other sources every 15 to 60 s. A source older than max(45 s, 2.5 times its interval) is stale
  (`NS.worldRows`). Exports `subscribe`, `refresh`, `entities` and `normalizeSystemMetrics`.
- Controls (`sysworld-controls.js`, `NS.createWorldControls`): destinations, environment, audio channels and
  discoveries (stored under `aurago.desktop.sysworld.environment`, `.channels` and `.discoveries`), and the replay
  timer (every 2 s).
- HUD (`sysworld-hud.js`, `NS.createHud`, `NS.districts`, `NS.map`): title, read-outs, compass, district list and
  inspector. The other HUD modules each add one part through `NS.create*`:
  - `sysworld-hud-kit.js` (`NS.hudKit`): shared helpers, icons and popovers.
  - `sysworld-hud-dock.js` (`NS.createDock`): the dock.
  - `sysworld-hud-map.js` (`NS.createPlanMap`): the WebGL-free SVG plan of the island.
  - `sysworld-hud-views.js` (`NS.views`): rendered pictures, their camera data and the projection of the plan.
  - `sysworld-hud-pins.js` (`NS.createPins`): district pins; panel rectangles come from a ResizeObserver.
  - `sysworld-hud-overlays.js` (`NS.createOverlays`): telescope, hover read-out, tour card, messages and the photo bar,
    and the walking aids (`overlays.walk`). Walking with mouse and keyboard keeps the view free: one keys hint without
    buttons, until the visitor has walked once (`aurago.desktop.sysworld.walked`). The movement pad (four round
    buttons; climb and descend while flying) shows for `sw-touch` or `sw-pad-on` (help switch,
    `aurago.desktop.sysworld.pad`). `sw-touch` starts from `pointer: coarse` and follows touch, mouse-on-scene and
    movement keys. A pad button that gets hidden releases its key. On the boat the climb buttons give way to Boost and View (`boat(on)`),
    and the pad steers and throttles with the same W, A, S and D keys. Mouse look is the last dock tool while walking
    (`.sw-look`); no other dock button may move when it appears. Only `--sw-bar-h` is measured.
    Choosing to walk (`inst.walk`) locks the pointer at once, except for touch. Escape and every panel free it; a click
    on the scene takes it back, but never while a terminal, cabinet or the phone is held. A refused lock is no error.
  - `sysworld-hud-quiet.js` (`NS.createQuiet`, `NS.createPlaces`): quiet mode and the large place names. The opening
    shot starts quiet (in orbit mode, unless quiet mode is off or the interface has focus or an open panel): the HUD
    applies it while the arrival screen still covers the interface, and `arrival(false)` or any input brings it back.
    Only the first `ready()` does this.
  - `.sysworld` is a size container: `desktop-app-sysworld.css` arranges the HUD by width and, below 330 px (a phone held
    sideways), by height. The app never asks for more height than its window has.
  - `sysworld-hud-arrival.js` (`NS.createArrival`): the arrival and failure screen with loading progress.
- Scene and tiers (`sysworld-scene.js`, `createCity`):
  - Planting (`plant()`) starts when the city stands and runs beside the residents. `onReady` fires once the city is
    whole and planted; `GARDEN_PATIENCE_MS` (20 s after the city stands) bounds the wait, after which the gardens
    follow in the revealed city. A failed planting only warns. Harbour craft, gulls, sea life, the soundscape, the
    race boat, the terminal stands, the games hall and the telephone booth start after the first drawn frame and
    the planting. The island props start when the camera or the boat comes within 260 m of an island, or 8 s
    after the first picture (`isleProps.start()`). `firstLight()` draws one picture from the opening shot behind the
    arrival screen and waits for the graphics card (at most 6 s) before `onReady`; it does not count as a frame, so a
    stored time of day still applies at once.
  - Each tier has its own `renderer.shadowMap.type` number (`shadowType` in `sysworld-light.js`). The cascade count and
    taps are baked into the shader chunk, and the number is what keeps three from reusing the last tier's programs.
  - The tier also sets the boat's level of detail (LOD 0 at high and ultra, 1 at medium, 2 at low, coarser beyond
    60 m), the spray count and the wake maps (low uses the plain V). Automatic quality does not step while a visit
    is active or a held view is open.
  - Loading progress: `progress(stage, part)` weights ground 0.34, city 0.3, gardens 0.32 and life 0.04 (`SHARE`).
    The shown step only moves on: terrain, sea, city, gardens, residents.
  - Quality tiers: low LOD 2 at pixel ratio 1; medium LOD 1 at 1.25; high LOD 0 at 1.5; ultra LOD 0 at 2.
  - Automatic quality (`AUTO`) steps one tier at a time through low, medium and high. It uses GPU
    milliseconds when the nature build reports them and frame time otherwise.
  - Shadow maps (`sysworld-light.js`): low 1024 px with 6 taps; medium 1536 px with 12; high 2048 px
    with 20; ultra 3072 px with 32.
  - `levelView` eases the pitch to level (`easePitch`, `PITCH_TAU` 1.5 s) unless the user steered within
    `STEER_HOLD` (0.8 s). Entering a lobby levels it at once.
- Look (`sysworld-phases.js`, `export const PHASES`): the table of day, evening and night.
  `sysworld-nature-time.js` maps the clock or a fixed phase and the weather to one look. A change glides;
  `setEnvironment` before the first drawn frame applies at once, the painted sky included.
- Views and shots: `sysworld-view.js` (`createViewRig`): the rendered camera carries the mapped pose of the plan
  camera. `sysworld-shots.js` holds the home view, the intro flight (`INTRO`) and the tour (`TOUR`).
- Island mapping (`sysworld-land.js`, JS and GLSL twin of `assets/system-world/island/land.py`): plan space is the
  flat street grid of the simulation (metres, x east, z south). World space is the island. `toWorld`, `toPlan`,
  `mapPoint`, `unmapPoint` and `landHeight` convert between them. Whatever belongs on a building or a standing model
  (lantern, steam, sign) takes its place from `standPoint`, the twin of the shader's `landStand`: x and z follow the
  bend at the point itself, only the ground height comes from the model's origin.
  - The simulation and navigation stay in plan space.
  - `sysworld-land-view.js` patches three's shader chunks and handles culling, world-space objects, lights,
    picking and long-edge tessellation. Materials that hold world positions carry `defines.SW_WORLD` and
    `userData.world = true` (set in `sysworld-materials.js`). The PMREM shaders are exempt from the patch.
- Materials (`sysworld-materials*.js`):
  - `sysworld-materials.js` keys the island's model materials by the names in `assets/system-world/island/kit.py`.
    Without passed texture sets it calls `createMaterialSets`. `satin` is a bronze with a rougher finish (roughness
    .58); `flask` is clear glass whose shader branch is `SW_FLASK` (`sysworld-materials-glass.js`).
  - `sysworld-materials-shaders.js`: one surface shader; a uniform picks the kind.
  - `sysworld-materials-glass.js`: the `SW_GLASS` facades and the `SW_CLEAR` glass.
  - `sysworld-materials-geometry.js`: per-geometry facts used by the materials.
  - `sysworld-materials-room.js`: room lamplight per pixel (`ROOMS`, lamp tables).
- Model source: `model(id, lod, kit)` in `sysworld-scene.js` takes a design from the island kit whenever the kit has
  it; only a design that is missing there (today the gull) comes from the named older folder.
- Texture sets (`sysworld-terrain-textures.js`, `createMaterialSets`): two texture arrays shared by terrain, paving
  and walls. `sysworld-nature.js` (`stones()`) keeps one object for the life of the world. Terrain, ground and city
  bind its `uniforms`; a quality change calls `use(q)`, which swaps the arrays inside the same object.
- Draws and compilation:
  - `sysworld-draws.js` (`createCityDraws`) merges static and moving meshes into batches. Originals stay in the
    scene and are hidden on layer 31 (`HIDDEN_LAYER`); shadow casters use layer 1 (`SHADOW_LAYER`).
    `twin(material, key, own)` returns a keyed copy of a material with optional own properties (for example `side`).
  - `sysworld-compile.js` (`compileObjects`, `compileMaterials`) compiles ahead of the first draw through
    `renderer.compileAsync`. Compile with the geometry that is drawn later: its attributes (normals) are part of the program.
    Materials that only bake go through `retireMaterials`, because Chrome 159 raises a WebGL error (`INVALID_VALUE`,
    `glGetProgramiv`) for a program deleted before its compilation was reported.
  - `sysworld-pick.js`: landmark picking tests one block of columns per landmark (a cheap pointer test).
  - `sysworld-nature-markers.js`: ring, veil and ripple of the chosen and hovered district, and one lantern on a mast
    on each landmark's highest point (`CROWNS`, in model metres), in the district's state colour. A landmark that
    changes its height or shape needs a new entry there; `foundryVents` in `sysworld-layout.js` is the same for the
    steam and its hiss.
- Contact shadows: `sysworld-contact.js` (blob shadows under residents, the companion and hover robots) and
  `sysworld-kit-contact.js` (per-design footprint shadows, one draw per design).

Nature and sky (`sysworld-nature*.js`, `sysworld-sky*.js`, `sysworld-atmosphere.js`):
- `sysworld-nature.js` (`createNature`): the island without its city: sky, terrain, sea, sun, post chain, weather,
  running water and planting. `sysworld-nature-build.js` holds the pure heavy build steps; `sysworld-nature-worker.js`
  runs them in a worker, and `sysworld-nature-jobs.js` falls back to the main thread when no worker is available.
- `sysworld-nature-gpu.js`: GPU frame time through `EXT_disjoint_timer_query_webgl2`; null without the extension.
- `sysworld-nature-weather.js` (`createRain`): rain, splash rings and distant lightning.
- `sysworld-sky.js` (`createSky`): cloud panoramas, the dome with sun, moon and stars, and the light maps.
  `sysworld-sky-panorama.js` paints the panoramas as tile jobs (GLSL in `sysworld-sky-paint-shaders.js`).
  `sysworld-sky-shaders.js` exports `SKY_GLSL`. `sysworld-sky-field.js` places the cumulus shapes.
- `sysworld-atmosphere.js`: the harbour swell and wind, pure functions of the clock. Its `seaHeight` is the height
  that `sysworld-harbour.js` (hull heave and pitch) and `sysworld-sound-beds.js` (lapping) read, so boats and sound
  stay in step with the sea.
- Sea: `sysworld-sea.js` is a camera-centred polar grid out to 6 km in world space. `sysworld-sea-field.js` derives
  the shore data from the height field. `sysworld-sea-waves.js` (`createSeaHeight`) is the eight-wave Gerstner
  swell. `sysworld-sea-shaders.js` holds the sea GLSL. `sysworld-sea-textures.js` renders the ripple slope maps and
  the sun shadow (`createSeaTextures`, `createSunShadow`).
  - `sysworld-wake.js` (`createWake`) owns every sea uniform whose name starts with `swWake`: foam and height maps
    (`wakeSize` 320 m square, 512 or 1024 px foam, 384 or 640 px height by tier) that follow the boat. The low tier
    compiles `SW_WAKE_PLAIN`, a plain V from the boat's pose. The scene sets `swWakeLamp` from the boat's `beam`
    (search-light brightness). `swWakeTower` and `swWakeTowerAt` carry the lighthouse's beams (`isleProps.onWater`),
    which the sea shader lays on the wave flanks; no glitter plane lies over the water. `HULL_GLSL` in `sysworld-sea-shaders.js` carries the hull cut-out of the sea,
    `GONDOLA_GLSL` the one of the open gondolas at the quay (`swSeaCut` is both). A new open boat whose floor lies below
    the waves (0.2 m at the quay) needs its own cut.
    `swBoatBelow` ends the race boat at the waterline: below it the sea shows the bed beside the boat, never the bottom,
    rudders or screws. The contact foam at hulls, buoys and rocks reads its lace where the surface is (`P.xz`), not where
    the ray meets the wall behind it, or it hangs down as white stripes. Check water changes from the side on `low` and
    `medium` too, afloat and pulling away in the shallow harbour.
  - `sysworld-boat-spray.js`: the boat's spray, a fixed particle pool whose size is `sprayCounts` by tier (160, 420,
    900, 1600), emitted along the chines and the stern and shaded in its own shader.
- Light and post: `sysworld-light.js` (`SunLight`) fits and filters the sun's cascades in one depth atlas and needs
  `BasicShadowMap`; `sysworld-light-shadow.js` holds the cascade GLSL. `sysworld-post.js` runs the multisampled HDR
  scene through the grab for water, ambient occlusion, fog, light shafts, bloom and the grade. The scene renders with
  `NoToneMapping`. `sysworld-post-shaders.js` holds its shaders.
- Terrain (`sysworld-terrain*.js`): `sysworld-terrain.js` builds the island ground outside the city, the sea floor
  and the horizon islands; `sysworld-terrain-material.js` is its standard material; `sysworld-terrain-cliffs.js`
  turns the height field into rock; `sysworld-terrain-boulders.js` places fallen blocks; `sysworld-terrain-far.js`
  builds the horizon islands.
  The drawn rock stands up to several metres off the height field. `terrain.heightAt` decides what belongs where;
  whatever stands, falls or walks on the ground uses `terrain.surfaceAt` (`drawnGround`, the highest drawn triangle).
  Near trails, levelled places and props of the small islands (`pathDistance`) the cliffs keep to the height field,
  because the Blender props are built on it. `scripts/test-system-world-hovering.mjs` fails when something hovers.
- Plants: `sysworld-plants.js` (`createPlants`) draws instanced levels of detail, far impostors, wind and meadow.
  `sysworld-plant-assets.js` loads `island/plants` and bakes the far impostors. `sysworld-plant-grass.js` keeps
  meadow grass cells in a fixed pool. `sysworld-plant-material.js` holds the vegetation shaders.
  `sysworld-plant-scatter.js` plants the wild island from the terrain fields, seeded; `settle` then puts each plant on
  the drawn ground and leaves out those without a footing.
- Water (`sysworld-water*.js`, `sysworld-waterways.js`): `sysworld-water.js` renders the running fresh water after the
  opaque world, reading `post.grab`. Its parts:
  - `sysworld-water-canals.js`: the two canals (level pools, weir cascades, the mouth into the harbour, petals).
  - `sysworld-water-falls.js`: the two mountain falls, stream bed, plunge pools and the wet rock beside them.
  - `sysworld-water-models.js`: water of kit models (flat water surfaces, fall sheets, fountain jets), baked into the shared buffers.
  - `sysworld-water-geometry.js`: growing vertex lists with a fixed layout, the rock under the falls and sun visibility.
  - `sysworld-water-shaders.js`: the GLSL of the level surfaces and falling sheets, in world space.
  - `sysworld-water-spray.js`: spray and mist as camera-facing quads driven by the clock.
  - `sysworld-water-textures.js`: deterministic tiling noise and ripple maps, built at start-up.
  - `sysworld-waterways.js`: the running-water layout, with two canals at plan x = -18 and 18.

City ground (`sysworld-city-*.js`, `sysworld-ground.js`, `sysworld-layout.js`):
- `sysworld-city-ground.js` (`createCityGround`): paving, terraces, stairs, canal basins, bridges, quay, tram track
  and planted beds. Plan positions; plan y is measured above the draped ground. Its helpers are
  `sysworld-city-kitbag.js` (kit placements, planting spots, colliders, walkable heights and contact stamps),
  `sysworld-city-mesh.js` (geometry builder, emitted in plan space with world target heights),
  `sysworld-city-ground-shaders.js` and `sysworld-city-stone-shaders.js` (GLSL of the horizontal surfaces and the
  standing masonry), `sysworld-city-paving.js` (the one continuous floor, its height data and plot settings),
  `sysworld-city-pieces.js` (kit pieces of the ground, instanced with a level of detail per piece), `sysworld-city-beds.js`
  (lawns, basins, pergolas and tree pits), `sysworld-city-canals.js` (canal stone and bridges), `sysworld-city-edges.js`
  (where the city meets the island), `sysworld-city-garden.js` (trees, lawns, hedges and groves), `sysworld-city-plan.js`
  (pure floor levels, retaining walls, stairs and bridges), `sysworld-city-space.js` (where something may stand),
  and `sysworld-city-walls.js` (terrace walls, walls of the climbing streets and the grand stairs).
- `sysworld-layout.js`: roads, clear building plots, station platforms and walkable surfaces, in metres with Y up.
- `sysworld-ground.js`: the pure street ground profile (kerbs, crossings and end caps).
- `sysworld-furnishing.js`: placement rules for the furnished city (`SIZES`, `RESERVED`, `LAMPS`).
- `sysworld-colliders.js` (`installCityColliders`, `kitCatalog`): solids of the enterable buildings, installed into
  the shared traffic world.
- `sysworld-traffic.js`: the shared, scene-independent swept collision checks (`createTraffic`, `fixedSteps`,
  `bodyShape`).
- `sysworld-exploration.js`: the pure navigation contract (rooms, ground height, walkability, daylight), shared by the
  renderer and the deterministic tests.

Island city objects (`sysworld-island-city*.js`, `sysworld-kit*.js`, `sysworld-materials-room.js`):
- `sysworld-island-city.js` (`createIslandCity`): the island's city objects, created and disposed by the scene. It
  owns the materials, kit, landmarks, ground, plants, furniture, lamps, boats and small life.
- `sysworld-kit.js`: loads the island kit (`island/kit`), caches per design and level, and instances props in 48 m chunks.
  `createKit` and `createMaterials` get the island's `load(file, type)`; it versions every address on its own. Never
  join a file name to `resourceURL('/')`: in the desktop that address already ends in the version query.
- `sysworld-island-city-lod.js` (`swapLevel`): swaps the drawn meshes of a placed model for another level of the same design.
- `sysworld-island-city-layout.js`: district anchors, furniture, lamps, trees, boats and solids.
- `sysworld-island-city-places.js`: where the living machines and the civic landmarks stand (data only).
- `sysworld-island-city-goals.js` (`leisurePlaces`): the spots where residents spend free time.
- `sysworld-island-city-walk.js` (`worldHeight`): walking rules over the draped ground, canals and walls.
- `sysworld-island-city-life.js`: petals, butterflies, fireflies, birds, steam and lamp halos, instanced.
- `sysworld-island-city-dress.js`: island materials for models that are not in the island kit, and the robot part marks.
- `sysworld-materials-room.js`: see Materials above.
- `sysworld-island-sound.js`: the island's positioned sound beds and one-shots from `island/audio/`.

Residents, society and the visitor (`sysworld-life.js`, `sysworld-navigation.js`, `sysworld-places.js`, ...):
- `sysworld-life.js` (`createCityLife`): five robots on the street routes (`robot-` designs, `ROLES`).
- `sysworld-navigation.js`: pure street navigation (`streetCurve`, `createNavigator`): routes, lanes and obstacle circles.
- `sysworld-places.js`: the waypoint graph and wayfinder (`createWayfinder`), the living and landmark places; it
  re-exports the island's places.
- `sysworld-society.js`: the residents' society (wayfinder and social signals). `STAIRS` snaps a resident's feet to
  the stair treads (`treadCentre`); presentation only.
- `sysworld-signals.js` (`createSocialSignals`): local handshakes between residents, decorative only.
- `sysworld-machinery.js` (`createMachinery`): the living machines and their point particles.
- `sysworld-parts.js` (`createPartInstances`): instanced moving parts of kit designs (banner cloth, skiff rigs, buoy
  lanterns, gull wings).
- `sysworld-footing.js`: pure footing: a critically damped height spring, the two-bone leg solve, the stance weight,
  `adaptFeet` with the optional stair snap, and the visitor's street hop (`HOP_SPEED`, `hopStep`).
- `sysworld-lobbies.js`: the registry of the enterable buildings (podiums, stairs, halls, doors, solids, lobby graph).
  `scripts/test-system-world-lobby-contract.mjs` covers the contract.
- `sysworld-lobby-render.js` (`createLobbyRender`): loads and shows the `lobby-*` interiors of the island kit, using `LOAD_DISTANCE`
  and `HIDE_DISTANCE`. Interiors are not part of the first display.
- `sysworld-experience.js`: the visitor: rides, the sky deck and its viewers, the lobby doors and the hover flight.
  `endRide()` seats the visitor's body on a free spot (`seat()`, through `traffic.relocate`).
- `sysworld-hover.js` (`createHoverFlight`): the hover-pack flight. Pure and deterministic: the caller supplies
  collision (`clear`), the street level (`ground`), where a visitor may stand (`walkable`) and the reduced-motion
  preference (`reduced`).
- `sysworld-drones.js` (`createDrones`): six courier drones on smooth closed patrol loops.
- `sysworld-companion.js` (`createCompanion`): one decorative quadruped that patrols the quiet plot between the x = 18
  street and the missions pavilion, loaded from `spot.glb` (BSD-3-Clause).
- `sysworld-gulls.js` (`createGulls`): a small flock; even gulls circle the harbour mouth and odd ones circle the barge.
- `sysworld-harbour.js` (`createHarbour`): harbour traffic (launch, barge, skiffs and buoys). The hulls float on the
  sea height from `sysworld-atmosphere.js` (`SEA_LEVEL` -3.2 m). With the island installed (`landActive()`) the craft
  sail `ISLAND_ROUTES` and the channel buoys stand at `ISLAND_BUOYS`; `isles_land.py` dredges the fairway between them.
  `craft()` and `circles()` are what the race boat must not sail through.
- `sysworld-sealife.js` (`FOLDERS`): the sea life. `sysworld-sealife-paths.js` holds the data and the closed-form motion
  with no DOM and no three.js; `sysworld-sealife-shaders.js` (`createSeaMaterials`) reuses the chat's GLSL chunks.
  Animals below the surface are drawn at its height, so `outsideHull` cuts them out of the race boat's cockpit with the
  same `swWakeInHull` test as the sea.
  `FOLDERS` maps the kinds to `system-world/sea-life/v1/`, the chat ocean life and the abyss creatures.
- `sysworld-hologram.js` (`createMemoryHologram`): the memory archive hologram above the archive roof (roof 21 m).
  Artifacts are drawn as canvas text only, never as markup.

Sound (`sysworld-audio.js` and the `sysworld-sound-*.js` modules):
- `sysworld-audio.js` (`createCityAmbience`): the opt-in mixer. Its bus chain ends in `LIMITER`, a
  `DynamicsCompressorNode` (threshold -10 dB, ratio 12), followed by a fixed trim of 0.607 and a ceiling of 0.89.
  Keep the compressor, trim and ceiling together; measure with `scripts/system-world-sound-survey.mjs`.
  `INDOOR_GATE` (0.5) keeps indoor events behind closed glass. The mixer builds the foley, zones, space, beds, movers,
  room tones, recordings, music and island sound.
- `sysworld-music.js`: two media decks that cross-fade. `createMusicState` and `stepMusic` are the pure state machine.
- `sysworld-effects.js`: bounded procedural world cues (tram, door, lift, discover, hover) in local Web Audio.
- `sysworld-foley.js`: procedural robot foley. A footfall on a hard surface also plays one slice of the recorded
  `steps` file (`PAIR.sample`).
- `sysworld-voice.js` (`createTowerVoice`): transient tower speech on a quiet spatial bus. One cancellable POST to
  `/api/desktop/system-world/voice`; after an unavailable reply the next request waits 60 s.
- `sysworld-zones.js`: pure sound zones (harbour, canyon, green, plaza, height share, interior rooms, `doorState`,
  `surfaceAt`, `LANDMARKS`).
- `sysworld-sound-space.js` (`createSoundSpace`): glass between listener and city, reverb sends and convolvers, and the
  room bus. The tier chooses the convolvers.
- `sysworld-sound-beds.js`: zone-shaped beds: wind, lapping at the quay (`seaHeight`), steam, traffic wash, rain and patter.
- `sysworld-sound-movers.js` (`MOVERS`): tram hum, clacks, hover whirs, the launch and the barge, and the gull call positions.
- `sysworld-sound-rooms.js`: room tones with sparse room events (`MAX_ROOM_EVENTS` 6). A tone change fades over `FADE` (0.6 s).
- `sysworld-sound-frame.js`: the per-frame sound input (clocks, wind, trams, companion, door openness), filled in place.
  `sysworld.js` forwards `onSoundFrame` to it.
- `sysworld-sound-recordings.js`: the six CC0 loops (`water`, `leaves`, `birds`, `gulls`, `city`, `rain`) and the two
  one-shots (`tram`, `steps`), read through `buffer(id)` and `slices(id)`. Low loads only `water`, `city` and `rain`,
  and no one-shots. A file that fails to load stays silent and is not retried.
- `sysworld-boat-sound.js` (`createBoatSound`): three engine loops (`boat-idle`, `boat-cruise`, `boat-full`) mixed by
  revs (`engineMix(revs)`), a water loop at the hull, the one-shots `boat-start`, `boat-slam-1..3`, `boat-ground` and
  `boat-moor`, and `boat-near` (announces only that the files will be wanted). Files come from `island/audio/`;
  at most `MAX_SHOTS` (6) one-shots play at once.
- `sysworld-place-sound.js` (`createPlaceSound`): sounds of single things at world positions. One-shots: `booth-door`,
  `phone-lift`, `phone-hang`, `coin`, `chest`, `windchimes`, `message`. Loops: `fire` and `arcade-room`, set by
  `<loop>-loop` with a level 0..1. Gain falls off with distance (`reachGain`) and sides by `bearingPan`.
- `sysworld-phone-tones.js` (`createPhoneTones`, loader entry `system-world-phone`): the booth's tones. Ring
  425 Hz for 1 s with 4 s rest, busy 0.48 s on and off, the special information tone 950, 1400 and 1800 Hz, the
  dial tone 425 Hz continuous, DTMF keys and a relay click.

Visitor outside the street (the world visit, `sysworld-visit.js`):
- `createVisit` owns the picture camera in world metres while it is active; `experience.world()` hands that pose to the
  scene, and the plan camera follows it (`rig.toPlan`). Visit states reported through `onChange`: `off`, `boarding`,
  `boat`, `mooring` (docking, then stepping ashore), `island` and `choose`. `choose` is reduced motion: the controls
  panel lists the islands and "Back to the quay" (`sysworld-controls.js`). `goTo(id)` jumps to a berth at once; at the quay the
  visitor then looks down at the boat (`visit.home`), while coming home by water ends with the view of the city.
- Keys: W and S throttle (Up and Down too), A and D steer, Shift boosts, V toggles chase and helm (`toggleView`),
  E docks or boards and steps ashore, Escape leaves. Dragging or pointer lock turns the camera. The keys are read in
  `sysworld-scene.js`. A berth offers E within 20 m and under 7 m/s (`voyage.near()`); `sysworld-visit.js` owns the
  quay stop (range 4 m).
- Leaving the visit (Escape) settles the boat at the quay (`visit.leave()`), so the boat can be boarded from the city again.
- Stops and held views (`sysworld-stops.js`, `sysworld-experience.js`): a stop is `{kind, id, x, z, range, world,
  label, start, screen}`. `hold(spec)`, `release(kind?)` and `held()` own the held view of a glass or the booth; the
  held view also gives the world pose. A glass with `screen.exitKey: false` keeps E as a game key. `stepBack()` is Escape's one step: held view, then seat, then visit. Overlays that type or
  play carry `data-sw-own-keys`, so H (photo) and `/` leave them alone.
- Race boat physics (`sysworld-voyage.js`, pure): fixed 1/120 s step. Cruise 15 m/s, full 31 m/s (`boost`),
  reverse 4 m/s, buoyancy on seven bottom points against `sea`. Water shallower than `shallow` (0.7 m) pushes the
  hull back. Obstacles: `circles()` (harbour craft and buoys) and `boxes` (jetties, moored craft). Open sea ends at
  620 m (`edge`); from 520 m
  (`current`) a current turns the bow home and `sysworld.hook.current` explains it. Cast-off is its own phase
  (`cast`, `castTime`, `castAstern`); `near()` is null while docking, moored or casting off.
- Berths (`sysworld-isles.js`, data only): `BERTHS` are the quay (`HARBOUR_PLAN`, plan 29, 84.5) and one jetty per
  island. `JETTIES`, `ISLES`, `DECK_Y` (.585 m) and `isleAt()` are shared with the walk and the props. The ground comes from `assets/system-world/island/isles_land.py`; the places must match there and in
  `models/isles.py` (`scripts/test-system-world-isles.mjs` compares them).
- Race boat view and model (`sysworld-boat.js`, `sysworld-boat-camera.js`): `createBoat` returns `start`, `setTier`,
  `update` and `dispose` plus a `beam` getter (search-light brightness, the source of `swWakeLamp`). Its LOD follows the
  tier (see Scene and tiers). The chase and helm cameras are `sysworld-boat-camera.js`; the helm eye and the
  camera limits are `boatCameraLimits`. Instrument needles read `state.speed`, `state.revs` and `state.rudder`;
  the robot at the wheel is `DRIVER` (`robot-technician`). `sysworld-boat-sound.js` and `sysworld-boat-spray.js` are
  described above.
- Information terminals (`sysworld-terminal-stands.js`, `sysworld-terminal*.js`): six stands, `TERMINALS` in the
  city (quay, market, atrium, west, plaza) and one at the lighthouse. The glass is `GLASS` (0.80 x 0.50 m, leaning
  38 degrees). `near` means the viewer is within 25 m (`NEAR`), where the idle glass repaints once a second; detail
  changes at 18 m and the stand is hidden beyond 150 m. Each canvas gets `canvas.swStand`, the input of the pages.
  `HOME` in `sysworld-terminal.js` gives each terminal its page (atrium overview, quay missions, market services,
  west map, plaza events, lighthouse map). Pages: `PAGES` in `sysworld-terminal-pages.js` (overview, missions,
  events, services, map). `sysworld-terminal-data.js` builds pure views with the states loading, ready, empty,
  offline and error. Open pages read `GET /api/desktop/system-world/history` (every 60 s, overview) and
  `GET /api/desktop/system-world/events?since=&after=` (every 10 s, events). Those routes need the Desktop admin
  scope (`handleSystemWorldRead`). The map shows residents, trams, the boat and the visitor; a tap on an island
  or the harbour calls `city.goTo`.
- Arcade (`sysworld-arcade-hall.js`, `sysworld-arcade.js`): the hall and four cabinets (`CABINETS`: `regatta`,
  `galaxa`, `corallo`, `pinball`), grown 1.25 times above the kit's metres. Cabinet stops have kind `cabinet` and
  `screen.exitKey: false`. `setAttract(id, canvas)` paints the idle pictures; a canvas may carry `swFrame`
  (20 fps while near and in view, never under reduced motion) and `swStill`. `sysworld-arcade.js` mounts the game
  over the glass, slows the city (`pace`) and ducks its sound (`setDuck` 0.75) while playing, and leaves through
  Escape. High scores are kept per cabinet under
  `aurago.desktop.sysworld.arcade.best.<id>`; AuraPinball keeps its own store. The games load from the lazy entry
  `system-world-arcade` on the first E.
- Games: `sysworld-regatta-sim.js` (Regatta 88 rules, pure, 1/60 s steps, five legs),
  `sysworld-regatta.js` (cabinet, input, sound), `sysworld-regatta-view.js` (pixel water and the pseudo-3D picture),
  `sysworld-regatta-art.js` (`SysWorldRegattaParts`: sprites, pixel font, shared constants). Corallo:
  `sysworld-coral-sim.js` (seeded brick breaker, 14 levels, 3 lives, at most 6), `sysworld-coral.js` (cabinet),
  `sysworld-coral-view.js` and `sysworld-coral-art.js` (sprite sheet `corallo.webp` and frames of `atlas.json`).
  `sysworld-game-synth.js` (`SysWorldGameSynth`) is their small FM and noise synth. Galaxa and AuraPinball run as the
  existing `galaxa-deluxe` and `pinball` apps inside the glass.
- Telephone booth (`sysworld-booth.js`, `sysworld-phone.js`): the booth has one stop of kind `booth` without a
  `screen`; its `setBooth(true)` shuts the door, lifts the receiver and holds the view inside (`TIMES`). The
  booth shows `SysWorld.boothLine` = `{state: dial|ring|talk|fail|end, dialled, key, since, until, lookX, lookY,
  voice(), lifted}`. `sysworld-phone.js` dials a fixed three-digit number by itself, checks the Live Speech
  profile, then rings: `start({surface: 'desktop', noTakeover: true, profileId})` on the runtime. The call is
  picked up on the ring cycle (`RING_CYCLE`) after `MIN_RING`. Its own session is the only one it stops (`releaseSpeech`). The profile is the last one
  chosen (`aurago.realtimeSpeech.profileId.v1`) or the configured default. Failure codes map to one sentence each.
  Captions default on (`aurago.desktop.sysworld.phone.captions`). `hangUp()` is harmless without a call.
- Telephone line (`ui/js/realtime-speech/phone-line.js`, see `ui/AGENTS.md`): the booth lays the line on the
  shared audio output at ring and removes it at hang-up. The filter `AuraRealtimePhoneLine` is loaded by the lazy
  entry `system-world-phone` with the tones.

Verification (System World):
- Node: `node scripts/build-system-world.js --check` after every change to a `sysworld` module, then the module tests
  `node scripts/test-system-world-<name>.mjs` (for example `-traffic`, `-voice`, `-lobby-contract`, `-budget`).
  The new areas have their own checks: `-visit`, `-voyage` (boat physics), `-isles` (island places against
  `isles_land.py`), `-stops`, `-place-sound`, `-terminal-pages`, `-arcade`, `-regatta`, `-coral` and `-phone`
  (telephone line and tones).
- Go: `go test ./ui -run "(?i)(sysworld|system.?world)"`.
- Browser (headless Chrome with a GPU): `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SYSTEM_WORLD_MATRIX=1 go test ./ui
  -run '^TestDesktopAuroraBrowser$'`. Add one of `AURAGO_SYSTEM_WORLD_EXPANSION`, `LIVING`, `MODELS`, `MOTION`,
  `STRESS`, `FIRST`, `JITTER` or `AUDIO` set to `1` for the matching group in `ui/desktop_sysworld_city_browser_test.go`.
- Survey: `node scripts/system-world-survey.mjs --out <dir> [--only a,b] [--tier low|medium|high|ultra] [--timing]
  [--inventory] [--still]`. One run at a time. Feed states in a scene with `city.setData`, not `city.update` (the time step). Scene names are in `scripts/system-world-survey.scenes.json`.
- Frame budget: `node scripts/system-world-picture-checks.mjs budget-check --budget scripts/system-world-budget.json
  --reports <dir,dir>` over survey `--timing` reports. `scripts/test-system-world-budget.mjs` checks the file groups.
- SIP Phone is split into main-bundle core files and lazy app files. The main
  bundle loads `sip-phone-people.js`, `sip-phone-look.js`,
  `sip-phone-chrome.js`, `sip-phone-audio.js`, `sip-phone-runtime.js` and
  `sip-phone-gadget-runtime.js` in that order. The app loads lazily through
  `module-loader.js` (key `sip-phone`): `sip-phone-view.js`,
  `sip-phone-call.js`, then `sip-phone.js`. Globals: `SipPhonePeople` (numbers,
  matching, favourites, call grouping; pure data), `SipPhoneLook` (icons,
  avatar, theme reading, aura, wash), `SipPhoneRuntime` (call state, media,
  levels, trace, last call, microphone test, test tone), `SipPhoneView`
  (skeleton, dial, list, sheet and menu rendering, toast), `SipPhoneCall` (call
  pane, trace, audio panel, portrait flight, animation loop), `SipPhoneApp = {
  render, dispose, open }` (instances, events, keyboard) and `SipPhoneGadget = {
  init, sync, focus, blur }`. `sip-phone-chrome.js` and `sip-phone-audio.js`
  expose no global: they are main-bundle fragments whose functions the runtime
  calls. Every JS file stays below the 1100-line budget of
  `ui/desktop_js_line_budget_test.go`.
- The views are Dial (favourites, the field "Name or number" with up to three
  matches, keypad), Recents and Contacts, switched by the tab bar or the
  segmented control; settings are a sheet behind the gear. Dial and list sit
  side by side from a 756 px container width (`isWide`). Each instance owns its
  runtime subscription, animation loop, Web Audio key-tone context (closed on
  dispose), contacts request (generation-fenced: loading, ready, no-results,
  error with retry, empty) and missed badge (`localStorage` key
  `aurago.sip-phone.recents-seen.v1`). A launch context or `open(windowId,
  context)` with a `context.dial` string preselects that number and returns to
  the dial view; it never dials. `window-shell-runtime.js` routes a `dial`
  context of an open phone window through `open`. All call media flows through
  `window.SipPhoneRuntime`. The app must keep the `data-sip-*` hooks, the
  observer-disabled controls and the always-enabled hang-up control asserted in
  `ui/desktop_sip_phone_test.go` and `ui/desktop_sip_phone_browser_test.go`, and
  keep `npm run test:sip-phone` (numbers, call kinds, outcomes and media setup in
  Node) green. It must not introduce voicemail or mailbox UI. Repaints keep host-owned focus,
  text selection and scroll; volume writes update the existing range in place; a
  list or the call pane is only replaced when its markup changed. Copy and
  favourite feedback reuse the shared translated Desktop strings, and motion
  honours the Desktop animation setting.
- Markup follows the mock-up naming. Everything sits inside `.sip-phone` and is
  styled by `css/desktop-app-sip-phone.css`: components are `sip-*` (`.sip-av`,
  `.sip-pad.sip-cpad`), states are `is-*` (`.sip-call.is-kp.is-keys`), custom
  properties are `--sip-*`. The shared rules (tokens, avatar, aura box, icon,
  incoming card, taskbar pill, gadget body) live in
  `css/desktop-sip-phone-shell.css` (shell bundle) and are scoped to
  `.vd-sip-incoming`, `.vd-sip-call-pill` and `.vd-sip-phone-gadget` as well;
  the menu is `.sip-menu` on `document.body`. Tokens follow the theme's
  materials: ground `--vd-mat-canvas-color`, raised `--vd-mat-card-color`, text
  `--vd-text`, accent `--vd-accent`, primary `--vd-mat-primary-*`, focus
  `--vd-accessibility-focus`. The call colours green `#17804a` and red `#d0353b`
  stay fixed. The phone reads the app materials like any other app and is not in
  `desktopAppMaterialsExempt`. `SipPhoneLook.theme(el)` sets
  `data-sip-light="true|false"` on the root from the computed canvas colour; the
  light values sit under that attribute. amiga darkens the accent text, the
  status colours and the scrim, voxel_world raises the second text and the track
  line, and organic changes the track line, because their grounds are neither
  near black nor near white; amiga and voxel_world also darken red and star for
  their grey cards. Sharp themes (amiga, cyberpunk, voxel_world,
  windows_xp, orbit, minimal, electronic_dreams) take key and card radius from
  `--vd-mat-card-radius`; round controls stay round.
- The aura is `SipPhoneLook.Aura`: a WebGL canvas that its box creates as the
  first child, with a CSS fallback when WebGL is missing or the context is lost;
  `destroy()` removes the canvas. The other side lights the upper half in the
  caller's hue, the own voice the lower half in an accent-derived colour (`--rt`
  and `--rm` on the portrait). Levels come from `SipPhoneRuntime.getLevels()`:
  one computation per frame, mapped and smoothed, in memory only, never stored
  or sent. The aura animates only while the phone is visible (`visible()` in
  `sip-phone-call.js`; a hidden phone looks again every 500 ms) and only while
  something moves. Reduced motion (`prefers-reduced-motion` or
  `body[data-animations="false"]`) keeps the levels live but damps them to 60 %
  and drifts at a quarter of the speed; a ringing aura swells in place instead
  of sending rings out.
- Call state is `SipPhoneRuntime.getState()`: `dialing` (from `dial()` until a
  call exists or it failed), `call`, `lastCall` with `outcome` `ended`,
  `cancelled`, `failed`, `missed` or `declined`, `silenced` and `ringStartedAt`.
  `lastCall` is written when the previous call is gone, from `recent_calls` by
  id; `hangup()` before an answer gives `cancelled` for a call of your own and
  `declined` for an incoming one, a failed `dial()` gives a synthetic `failed`
  with the readable message. `ended`, `cancelled` and
  `failed` keep a result view with **Call again** and **Done** (`ended` counts
  down 6 s, `failed` waits for **Close**); `missed` and `declined` close the
  pane. `dismissLastCall()` ends the view; the countdown, **Done** and **Call
  again** all go through it. Only an instance that showed the call takes its
  result, and the closing beeps play once per result. The trace (`getTrace()`)
  is sampled every 100 ms while own media run; above 36 000 samples neighbours
  merge and `step` doubles; `dismissLastCall()` or the next call drops it.
- Setup and recovery: waits for the microphone question and for ICE go through
  `sipPhoneWhileCurrent`, so hanging up or rejecting ends them at once and a
  late microphone stream is stopped. A stored input that is gone falls back to
  the default microphone. Failed state requests and a closed `EventSource` are
  retried after 2, 4, 8, 16 and then every 30 s.
- Event stream: the runtime holds `/api/desktop/integrations/sip/events` only
  while `sip_phone_enabled` is true, taken from the bootstrap at start and from
  `aurago:desktop-policy` live. Switching off closes it and reads the state once;
  a policy without the field (a closed desktop socket) changes nothing. Over
  plain http all tabs share six connections per host.
- Double presses: dialling, hanging up and closing a result put another control
  under the pointer and the focus. `dropStrayPress` in `sip-phone.js` therefore
  drops the second click of a double click, a second Enter or Space within 600 ms
  and a held key when they hit another control than the first press; any other
  key in between makes the next press count.
- Observer (`state.observer`, a call running in another tab): hang-up stays
  enabled, while mute, keys, volume and audio are disabled and the pane says so.
  A ringing call has no owner, so every phone may answer it. Routed inbound
  calls (any route other than `manual`) never get the card: they show a desktop
  notification, and the phone shows the route note without answer buttons. The
  incoming card `#vd-sip-incoming` and the taskbar pill `#vd-sip-call-pill` are
  built by `sip-phone-chrome.js`. The screensaver stops while `#vd-sip-incoming`
  exists (`screensaver-runtime.js`). Notices inside the phone use the phone's
  own toast; desktop notifications are for card and gadget errors and the route
  notice.
- The floating phone gadget (`ui/js/desktop/core/sip-phone-gadget-runtime.js`,
  main bundle) mounts the same app windowless into `.vd-sip-phone-gadget-host`,
  inside a fixed layer `#vd-sip-phone-gadget` in `#vd-workspace` (a sibling of
  `#vd-window-layer`, so its z-index is compared against `--vd-z-window`), under
  the reserved instance id `sip-phone-gadget`. The body is unscaled and 360 px
  wide. Its grab handle `.vd-sip-gadget-grab` (88 × 44 px) sits at the top; a
  click on it, Enter or Space, or a right-click on the gadget opens the menu
  (open in window, always on top, remove from desktop). Drag surfaces are the
  handle, `.sip-head`, `.sip-topline` and the body padding that holds no
  control; buttons, fields, links, sliders and `.sip-scroll` never start a drag.
  The body may hang over an edge, the handle may not. Z-index bands: resting
  `--vd-z-phone-gadget` (20, under the windows at `--vd-z-window` 100), focused
  150, pinned always on top 998; the incoming card uses 26000 and the app menu
  100000. `window.SipPhoneGadget = { init, sync, focus, blur }`. Settings keys
  `phone_gadget.enabled|position_x|position_y|always_on_top` persist through
  `/api/desktop/settings`, and the Settings app owns `phone_gadget.enabled`. The
  layer is hidden at viewport widths up to 640 px
  (`desktop-sip-phone-shell.css`).
- SIP Phone visible UI strings use `desktop.sip_phone_*` keys in all 16
  `ui/lang/sip_phone/*.json` files (identical key sets). The dock name is
  `desktop.app_sip_phone`; the gadget menu uses `desktop.phone_gadget_*` and its
  settings toggle `desktop.settings_phone_gadget`.
- The keypad never focuses the number field: digits, long-press `0` to `+` and
  backspace write into it from the pads, so touch dialing does not summon the OS
  keyboard; direct field editing remains. A letter typed anywhere starts a name
  search in the field, `/` focuses the search, Enter dials or answers, and
  Escape closes the menu, the audio panel, the sheet, then the in-call keys,
  then clears the number. During an active call digits send DTMF and `M` mutes.
  `open()` preselects and never dials; `dial()` never runs twice (`pending`,
  `aria-busy`). Verify `node scripts/test-sip-phone.mjs` (number equality, call
  kinds, last call outcome, hue distance) and `go test ./ui -run
  '(?i)TestDesktopSIPPhone'`.
- Pixel's load order, module structure and registries are described in `## Pixel` at the top of this file. The loader
  (`module-loader.js`, key `pixel`) loads the sticker catalog and library first, then the Pixel scripts and styles. Modules
  attach through the registries and `bindRuntime` (no eval); shared state lives on the runtime object created by `pixel.js`.
- Pixel exposes `window.PixelApp = { render, dispose }`. Every window instance owns its layers, history, selection overlay,
  worker jobs and document-level key handlers, all removed on dispose.
- Pixel filters live in the `Pixel.FILTERS` catalog (`pixel-filters.js`, with the pixel work in `pixel-lib-fx.js`). Selecting a
  filter shows a live preview on a layer preview (`setLayerPreview`). Apply commits through `commitLayerPixels`, and leaving the
  Filters tab resets the preview. Legacy filter ids stay valid.
- Pixel visible UI strings use `pixel.*` and shared `stickers.*` keys in all 16
  `ui/lang/desktop/*.json` files.
- The shared sticker catalog contains 100 stable IDs, ten categories and ten styles.
  Video Studio, Pixel and Mailer use versioned local 192px thumbnails and 1024px WebP originals under
  `ui/img/stickers`; originals load only on insertion. `assets/stickers/production.json`
  records the individual Imagegen prompts; `node scripts/build-stickers.mjs --check`
  checks the generated catalog, files and translations. There is no sticker REST API.
- Mailer loads `mailer-stickers.js` before its composer and reuses the shared picker
  and all sixteen `stickers.*` locales. The existing draft upload/save path stores
  each selected WebP privately with an inline Content-ID. Markdown and outgoing HTML
  reference `cid:`, never an AuraGo asset URL. Only the editor resolves catalog
  thumbnails locally. Display stickers at 192px and preserve the original bytes, including older PNG drafts.
  Map the insertion bookmark through edits while loading, retain failed uploads for
  explicit retry, and let send/close await the upload queue. Disposal aborts fetches
  and uploads; late responses cannot touch another composer. Foreign HTML requires
  the existing explicit conversion; read-only and queued drafts disable insertion.
  Verify `scripts/test-mailer-stickers.mjs`, `scripts/test-mailer-browser.mjs`, and
  `TestStickerDraftAndMIMERoundTrip` / `TestAgentMailStickerWireFormat`.
- Mailer ownership (binding): `mailer.js` is only the shell (render, dispose,
  state, `handleEvent`, `window.MailerApp = { render, open, dispose }`).
  `mailer-api.js` is HTTP only. `mailer-actions.js` owns every user action
  (`TABLE`, `run`, `direct`, `pick`, `menu`). `mailer-queue.js` owns the undo
  window and delayed commits. `mailer-views.js` (`MailerViews`) owns escaping
  (`esc`), texts (`t`/`tn`), `folderName`, dates, avatars and row helpers.
  `mailer-content.js` owns mail HTML (surface, quote folding, one-time codes).
  `mailer-frame.js` owns the mail frame. `mailer-feedback.js` owns toasts and
  rings; `mailer-popover.js` the date presets and context menus;
  `mailer-workflow.js` the keys, prefs and painters; `mailer-gestures.js` drag
  and swipe. List, rail, outbox and home are `mailer-list*.js`, `mailer-rail.js`,
  `mailer-home.js`; the command field is `mailer-palette.js`; reader parts
  `mailer-reader*.js`; composer `mailer-compose*.js` (view, draft, assist,
  scene, lines, inline); settings `mailer-settings*.js`. Do not put a
  responsibility into a second file. List new modules in order in the Mailer bundle
  in `scripts/build-ui-bundles.js`. The loader keeps vendors and shared
  sticker scripts ahead of it. Keep each source module below 900 lines.
- Mailbox navigation reuses a mailbox window and leaves composers alone.
  Guard late responses against view changes. Bind remote image consent and
  print to one message and keep failed inline attachments accessible.
- Wait for active transfers and the final saved revision before enqueue.
  Disposal prevents a pending send. Retrying a failed save must never repeat
  a successful upload. Logout tracks user edits separately from transfer progress.
- Mailer connection tests disable their account-test buttons while pending,
  including settings repaints. Translate the server's 429/mail_test_busy into a
  wait/retry notice in all sixteen Mailer locales. Completion preserves current
  readonly/capability gates and ignores disposed windows. Verify
  TestDesktopMailerConnectionProbeFeedback and TestDesktopMailerLocaleCoverage.
- Mailer layout stays container driven: `container-name: mailer` with the
  1099 px and 719 px app-width breakpoints and `container-name: mailer-compose`
  for the composer. Viewport media queries are forbidden. The reader is an
  overlay pane below 719 px, and the list panel stays the flex child.
- Colours only through the `--mail-*` tokens in `desktop-app-mailer.css`
  (they resolve from the Desktop theme). The fill pair is `--mail-fill`
  (background) and `--mail-on-fill` (text on it). Do not write
  `var(--vd-mat-primary)`, `var(--vd-accent)`, hex or rgb values in the Mailer
  CSS, and do not bring back the legacy chat tokens. Tints come from
  `--mail-accent` with `color-mix()`. Mail HTML keeps its paper surface.
- Texts only through `MailerViews.t` (one) and `MailerViews.tn` (counts) with a
  `mailer.` key. Each key needs a real translation in all sixteen
  `ui/lang/mailer/*.json` files (cs, da, de, el, en, es, fr, hi, it, ja, nl,
  no, pl, pt, sv, zh) with matching placeholders. Folder names go through
  `MailerViews.folderName`, never a raw server name. Verify
  `TestDesktopMailerLocaleCoverage` and `TestDesktopEmailLocaleCoverage`.
- Every user action goes through `mailer-actions.js` (add a row to `TABLE`).
  Archive, trash, junk, move, restore and snooze go through `MailerQueue` and
  get the undo window (`WINDOW_MS`, 6 s). Delete (permanent) and unsnooze are
  dispatched at once and have no undo; the UI text must not promise one. Do not
  call `inst.api.action` or the draft API from a view or a handler.
- Row buttons: one shared set (`vd-mailer-row-actions`) moves between rows. Do
  not give rows their own sets. The 3D picture flip (`.vd-mailer-flip`) turns
  only while a picture animates (`is-turning`, 240 ms). A permanent 3D
  transform on idle rows measured 75% late frames while scrolling before the
  change and 0% after it. Keep idle rows flat.
- Composer saves: one save at a time. Saves go through the exclusive queue in
  `mailer-compose-draft.js`; autosave runs one request at a time (`autosaving`),
  and a `once` save runs one round. Views never call the draft API directly and
  no second save path is added.
- Mail HTML is rendered only by `mailer-content.js` (`safeMailHTML`)
  into the sandboxed frame of `mailer-frame.js`. The sandbox is
  `allow-same-origin allow-popups allow-popups-to-escape-sandbox`; never add
  `allow-scripts`. Every mail-supplied value (subject, sender, preview, label,
  file name, error text) goes through `esc` before it reaches `innerHTML`.
  Nothing from a mail reaches `innerHTML` unescaped.
- A reload keeps the painted panes. The list skeleton appears only for a new
  scope (view, folder, account, remote mode) or an empty pane. A background
  refresh with unchanged data must rewrite nothing that the user can see
  (the open mail frame, the scroll position and focus stay). Verify with
  `scripts/test-mailer-browser.mjs`.
- The reader hands the whole pane to the message body. `.vd-mailer-reader` is a
  flex column, the message stack and the message grow into the free height, and
  the mail frame is an absolutely positioned iframe inside a relative wrap, so
  the body fills the column instead of floating in a fixed 210px strip. The
  reader itself only scrolls when the subject header, the sender rows and the
  footer need more room than the pane; a long mail scrolls inside its frame.
  The automation report (`.vd-mailer-rule-runs`) is capped and scrolls inside
  its own box, so it can never squeeze the mail body out of the reader.
- Mailer surfaces use the shared desktop app conventions: focus-visible rings,
  styled thin scrollbars, 140 ms hover feedback, `prefers-reduced-motion`
  fallbacks, sender avatars with a stable tone per name, and an unread marker on
  the avatar instead of an extra grid child.
- Mailer local filters and date order travel with every cursor page. Convert
  calendar days at browser-local midnight and the following midnight. Never
  forward local filters to providers or persist search text in preferences.
  A changed query, order or mailbox clears the selection and reader. Shift-click
  ranges use loaded rows only. Batch writes require the capability on every
  selected account. Keep failed visible rows selected without automatic retries.
- Reply and forward controls below a message use that message's recipients,
  references, body and attachments. Header actions target the newest message.
  Organizational actions affect whole conversations. Composer file pastes
  use the private upload queue. Validate a pasted address list as a whole
  and render it once. Manual save (including Ctrl/Cmd+S) and send accept
  valid pending addresses. Autosave leaves in-progress input alone. See
  `scripts/test-mailer-browser.mjs`.
- Mailer keyboard (binding): the keys are `MAIL_KEYS`, `REPLY_KEYS`, `OWN_KEYS`
  and `shortcutKey` in `mailer-workflow.js`; the help rows come from
  `shortcutsMarkup`. A new key goes into those places and the help, nowhere
  else. Keys stay inert in inputs, selects, contenteditable, buttons (Enter and
  Space), settings, the composer, with Alt, and with Ctrl/Cmd except the
  listed combinations (Ctrl/Cmd+K, F, S, Enter, Z). `shortcutEscape` closes the
  top layer first (shortcut help, settings, rail drawer, selection, then the
  reader). Every key reuses the action table and its capability and read-only
  gates. Help is a `role="dialog"` that restores focus when it closes.
- Density is a browser preference (`PREFS_KEY` in `mailer-workflow.js`,
  stored in localStorage, not on the server), mirrored to the root's
  `data-density`. `syncDensity` owns that attribute and the toggle state.
  Compact hides the preview and folds the attachment and label details; it never
  hides unread state, sender, subject, date or star.
- Snooze and send-later share one picker, `MailerPopover` (`mode: 'snooze'`
  with the title "Show again", `mode: 'send'` with "Send later"). The four
  presets (this evening, tomorrow morning, this weekend, next week) are
  computed when clicked; the rules for the weekend and evening replacements are
  in `presets()`. A past custom time keeps the picker open and shows
  `mailer.snooze_future_required` inline. Guard double submits.
- Busy state: the refresh icon spins while a load runs; reduced motion disables
  the spin and press transform, and `@media (hover: none)` only resets stuck
  touch hover surfaces (no viewport-width queries). New visible strings follow
  the texts rule above.
- Tests after a Mailer change: the node checks `ui/testdata/mailer-queue.cjs`,
  `mailer-views.cjs`, `mailer-actions.cjs` (read each file's header for how to
  start it); the Go contracts in `ui/desktop_mailer_test.go`
  (`TestDesktopMailerModules`, `TestDesktopMailerResponsiveAndReaderContracts`,
  `TestDesktopMailerFeatureContracts`, `TestDesktopMailerLocaleCoverage`,
  `TestDesktopMailerConnectionProbeFeedback`) and `ui/desktop_email_test.go`
  (`TestDesktopEmailLocaleCoverage`); the browser behaviour in
  `scripts/test-mailer-browser.mjs` and `scripts/test-mailer-integrity.mjs`
  (plus `scripts/test-mailer-lines.mjs` and
  `scripts/test-mailer-stickers.mjs` for the composer lines and stickers). Keep
  `documentation/mailer.md` and the two handbook chapters in step with changes.
- A thread row shows one person. `threadIdentity` picks the sender of the
  latest message and, in a sent folder, its recipient. The `participants` list
  of a thread mixes recipients and the sender, so it must never reach
  `initials` or the avatar: the letters of one address only. The reader header
  shows the roster as `mailer.participants_count` chip.
- Reader actions are grouped, never one flat pile: response actions (`reply`,
  `reply_all`, `forward`) keep their label; utility and file actions (`print`,
  `eml`, `archive`, `trash`, `delete`) are icon buttons with `title` and
  `aria-label`, each with its `vd-mailer-icon`. Keep one builder in
  `mailer-reader.js`. The back button belongs to the overlay reader below 719 px
  and stays hidden in the three-pane layout.
- Video Studio imports originals through the existing project media importer before
  adding a four-second overlay at the playhead, at 24% of the shorter canvas edge.
  Recheck project identity/epoch after asynchronous work and keep busy/locked overlay
  handling. Catalog filenames and the six legacy names remain recognizable artwork.
- Pixel sticker layers keep an immutable source image and `{id, matrix}` affine metadata.
  Canvas picking follows visible layer pixels from front to back, including opacity and
  masks, and activates the clicked sticker before its transform gesture. Transparent
  regions let lower stickers be selected; scale and rotation handles retain priority.
  Every transformation redraws the original. History and duplicates preserve metadata;
  whole-image transforms left-multiply it and also transform raster masks. Pixel edits,
  filters, adjustments, masks and selection mutations require explicit rasterization.
  Adjustment snapshots belong to the active raster layer, including after rasterization.
  Merge/flatten create raster layers; undo restores objects. `renderComposition` is shared
  by preview, save and export, including visibility, masks, opacity and alpha. Saved files
  are flat; the live session stays editable. Document revisions and abort controllers fence
  late insertion; disposal releases listeners, pointer capture and pending loads.
- Run `scripts/test-desktop-stickers.mjs` with the existing `PLAYWRIGHT_MODULE` /
  `PLAYWRIGHT_CHANNEL` overrides for browser checks; `TestDesktopStickerAssets` decodes
  every original and thumbnail, and `TestRenderBundledSticker1080p` performs an FFmpeg export.
- Terminal uses xterm 6 with the WebGL addon. CRT capture includes every canvas
  below `.xterm-screen`, including the unnamed WebGL text canvas. Preserve the
  drawing buffer and usable DOM/CSS fallback after context loss.
- Sheets 1.0 runs write interceptors sequentially; localized input parsing runs
  after the format parsers and before the terminal interceptor (priority -0.5),
  so the native formatter cannot reinterpret numeric values.
  Read function metadata from `engine-formula.functionList`. Browser
  input tests wait for the loading overlay and emit both clicks of a double click.

## Work Guidance

- A local translation helper that prepends a prefix
  (`tr = key => ctx.t('desktop.gog.' + key)`) is registered in
  `desktopLocalI18nHelpers` (`ui/i18n_lint_test.go`) and called with literal
  keys. The static checks resolve those calls in every locale and skip the
  bare prefix. Verify `TestFrontend_StaticI18nKeysExistInEnglishBundle` and
  `TestDesktopUsedI18nKeysExistInAllLanguages`.
- Never add an app-owned file or folder chooser. A native file input opts in with `data-vd-picker="<appid>"` (plus `-title` and `-path`) or goes through `window.AuraDesktopFileDialogs.pickFiles`; the guard test `ui/desktop_file_input_picker_test.go` enforces it. A native input that must stay native (SSH key, certificate, camera, vault import, remote or file-manager upload) needs an allowlist entry with a reason. A save caller that asks about overwrite itself passes `confirmOverwrite: false`. See `../../../../documentation/desktop-file-picker.md`.
- Files exceeding 1100 lines must be added to `knownOversizedContinuations` in
  `ui/desktop_js_line_budget_test.go`; use the map there as the current
  source of truth for oversized continuation files.
- Performance-sensitive Galaxa rendering respects the `ctx.settings.particles`
  setting (`low`/`medium`/`high`); particle/trail caps must scale accordingly.
- Galaxa audio uses Web Audio API synthesis only (no sample files). New SFX
  must check `ctx.G.muted` and respect `ctx.G.vol`.
- Juice pass (2026-08): `shootTyped`, `puCollectRarity`, `weaponArm`,
  `bossKillFanfare`, `megaComboStinger`, `stageClearFanfare`, plus
  `fxMuzzleSparks` / `fxBossKillSetPiece` / `fxMegaCombo` /
  `fxStageClearSetPiece`; signature FX honor `FX_CAPS` and
  `prefers-reduced-motion`.
- Combat-juice pack (2026-09) adds `superReady` / `heartbeat` / `multiKill`
  SFX (mute-guarded) plus a shimmer layer on `respawn`; `FX_SUPER_READY_DUR`,
  `FX_LASTLIFE_INTERVAL`, `FX_MULTIKILL_WINDOW/COUNT/HITSTOP` constants live in
  `galaxa-constants.js`.   `registerKill(x, y)` tracks the
  `multiKillCount`/`multiKillWindow` cluster and fires `fxMultiKill` once per
  cluster; `superReadyFired` (reset in `startSuper` and below 100 % meter)
  gates the one-shot super-ready cue in `updateFX`. Menu states (SHOP, evo
  choice) tick `updateFX` so leftover gameplay FX decay instead of freezing
  as artifacts over the menu panels.
- Enemy-behaviour pass (2026-10) and polish passes (2026-11) add `feintWhistle`,
  `squadDive`, `rageGrowl`, `shuffleRumble`, `smolderIgnite`, `smolderBlast`,
  `phaseShift`, `shieldGuard`, `carrierDeploy`, `sniperCharge`, `afterburner`,
  `helixShot`, `asteroidHit`, `asteroidShatter`, `muzzleCharge`, `shyPeek`,
  `volleyReturn` and `berserkFlare` SFX (mute-guarded), three
  eager 12-frame non-expansion FX sheets (`fx-warp-rift.webp`,
  `fx-aegis-hex.webp`, `fx-sonic-surge.webp` -> `fx.warp_rift`, `fx.aegis_hex`,
  `fx.sonic_surge`), plus the `galaxa-enemy-fx.js` effects
  and the quirk tables listed above. Keep quirk rolls, dive-path picks and
  squad/revenge/smolder selection on the seeded `ctx.random` (only the particle
  seeds may use `Math.random`, because particles never enter the simulation
  signature); smolder divers steer toward the player and detonate centrally in
  `smolderDetonate`. New enemy FX belongs in
  `galaxa-enemy-fx.js`, not in `galaxa-fx.js` (which is near the line budget).
- Galaxa canvas resource caches (`cachedRadialGradient`, `spriteAtlasCache`,
  `ensureNebulaCanvas`) must be reused; see
  `ui/desktop_runtime_performance_test.go` for enforced markers.
- Keep Chess split across `chess.js`, `chess-fx.js`, `chess-table.js`,
  `chess-commentary.js`, `chess-engine.js`, `chess-agent.js`, `chess-coach.js`,
  `chess-3d-stage.js`, `chess-3d-markers.js`, the duel modules
  (`chess-3d-duel*.js`, `chess-3d-grip.js`, `chess-3d-shatter.js`) and
  `chess-3d.js`, which sits just below the 1,100-line limit; do not fold
  worker, API bridge, template, FX/audio, table, coach, stage-texture,
  square-mark or commentary helpers into the main app file. `chess-fx.js`, `chess-table.js`,
  `chess-3d-stage.js`, `chess-3d-markers.js` and `chess-commentary.js` must
  load before `chess.js`.
- Keep Cheater split across `cheater.js`, `cheater-toolbar.js`,
  `cheater-spotlight.js`, `cheater-templates.js`, and `cheater-attachments.js`;
  do not fold the toolbar, spotlight, or attachment logic into the main app
  file.
- Keep Sheets lifecycle, data conversion, panels and charts in their four
  existing modules; reuse the shared OfficeSession queue and native engine.
- Keep System World's data, HUD, scene, life, navigation, hologram, atmosphere,
  drones, audio and lifecycle in their owned files. Do not merge renderer
  dependencies or data polling into the Desktop shell.
- Keep OpenSCAD split across `openscad.js`, `openscad-editor.js`,
  `openscad-language.js`, and `openscad-defines.js`; do not fold the CodeMirror
  editor, the SCAD language support or defines slider logic into the main app
  file. Load order in `module-loader.js`: defines, language, editor, app.
- Keep Homepage Studio split across `homepage-studio.js`,
  `homepage-studio-preview.js`, `homepage-studio-sites.js`, and
  `homepage-studio-history.js`; do not fold the preview chrome, sites, or
  history panels into the main app file. Load preview, sites, history,
  designs, annotate, newpage, blocks, canvas, inspector, workspace, templates,
  gallery, publish and builder before the main app.
- OpenSCAD exposes `window.OpenSCADApp = { render, dispose }`. Every window
  instance owns its draft timer, SSE listeners, editor, and preview resources.
- The OpenSCAD STL preview keeps one scene record per `renderSTL` with its own `AbortController`; a late
  download for a replaced scene is ignored and never touches the current record. PNG, SVG, PDF, empty and
  download-only previews call `cleanupPreview` before replacing the panel. Verify
  `TestDesktopOpenSCADSTLPreviewIgnoresStaleLoads`.
- OpenSCAD uses a preview-first workbench layout: a slim header bar with
  primary actions (render, generate, cancel, download, save) and toggle
  buttons for the three panels; the main grid is
  `[inspector | splitter | preview | splitter | parameters]` with explicit
  grid tracks so the preview keeps its column when panels collapse. The left
  inspector column hosts the Source/Files/Log tabs plus an auto-hiding
  issues bar (hidden when empty) and is resizable/collapsible; the center
  preview zone is edge-to-edge with floating glass overlays (title chip,
  viewport toolbar pill, status pill) so the viewport loses no space to
  chrome; the right parameter sidebar holds exports with a selected-count
  badge, segmented Render/Preview mode, timeout, and defines sliders; the
  agent panel is an absolute slide-over (never squeezes the preview) hosting
  the streaming chat transcript, a composer, and an apply-changes bar that
  stages agent-proposed source instead of silently overwriting.
- OpenSCAD keeps its vertical, scrolling panel layout below 860px rather than
  using a forced-wide mobile window. Phone header actions wrap with their
  icons and labels intact and keep 44px touch targets.
- The OpenSCAD file list selects trusted PNG, STL, SVG and PDF outputs by
  job URL. Keep the PNG-first default for new renders and an explicit choice
  through save and export merges. The primary download follows that choice.
  Disambiguate duplicate names by ordinal in previews and the attachment picker.
  A picker choice attaches only that trusted job file under its original name.
  Only an STL shows model controls. Wireframe uses a stable name and pressed
  state. Check narrow widths and duplicate names with
  `TestDesktopOpenSCADOutputSelectionBrowser`.
- OpenSCAD viewport controls include zoom in/out, perspective/orthographic
  projection, shaded/wireframe shading, auto-rotate (disabled under
  `prefers-reduced-motion`), dark/light background, grid/axes, fit view,
  double-click-to-reset, and fullscreen on the whole preview zone (overlays
  stay visible). The busy overlay is scoped to the preview zone (editor
  stays usable) and shows elapsed seconds.
- OpenSCAD 3D preview uses a gradient canvas-texture background, a
  ShadowMaterial contact-shadow plane plus a model-sized grid grounded at
  the model's bounding box, `framePreviewCamera` bounding-sphere fit
  targeting the box center, and a `ResizeObserver` that keeps renderer size
  and camera aspect in sync (no stretched canvas on window/fullscreen
  resize). `cleanupPreview` disposes geometry, materials, background
  texture, and disconnects the observer. The shaded part is brass
  (`#d7a441`) on the dark stage and ink blue (`#3d6480`) on the light
  stage; grid and lights follow that stage and do not reuse the chrome
  accent. `previewStageLook` is the only palette, and the background
  toggle repaints mesh, grid, shadow and lights from it.
- OpenSCAD keyboard shortcuts (Ctrl+Enter render, Esc cancel, F fit view,
  Ctrl+S save draft) are attached in `wireKeyboardShortcuts` and removed
  in `dispose`; splitters support pointer drag, double-click to collapse,
  and ArrowLeft/ArrowRight resizing.
- OpenSCAD drafts persist per `windowId` under
  `aurago.desktop.openscad.draft.<windowId>` and include additive viewport
  preferences (projection, shading, auto-rotate), panel collapse state, and
  inspector/sidebar widths.
- OpenSCAD toolbar icons use themed manifest icons (`sliders`, `cube`,
  `mesh`, `contrast` were added for this app to `ui/img/papirus`,
  `ui/img/whitesur`, and the backend icon catalog in
  `internal/desktop/types.go`); button icons are retinted via CSS
  `--oscad-icon-filter` so they stay legible on dark glass.
- OpenSCAD result events: a present `window_id` still selects that window
  only. A missing `window_id` is ignored whenever more than one OpenSCAD
  window exists, including a busy window. OpenSCAD does not listen for
  `window` `message` events. Preview URLs must match
  `/api/openscad/jobs/oscad-…/files/…`. SVG preview uses an image element,
  and PDF preview uses a sandboxed iframe. The more-exports row includes AMF.
- OpenSCAD readonly mode disables CodeMirror/`textarea` editing, defines
  inputs, and the agent prompt. Readonly mode does not apply `source_scad`
  into the editor.
- OpenSCAD visible UI strings use `desktop.openscad.*` keys in all
  `ui/lang/desktop/*.json` files.
- `homepage-studio.js`, `homepage-studio-preview.js`,
  `homepage-studio-sites.js`, and `homepage-studio-history.js` implement
  Homepage Studio as a preview-first workbench: slim header (brand, status
  pill with server/fallback/tunnel state, target selector, panel toggles),
  main grid `[chat | splitter | preview | splitter | inspector]` with
  explicit tracks, collapsible/resizable chat and inspector panels, a
  floating viewport chrome (URL pill, desktop/tablet/mobile device
  segmented, refresh, external, fullscreen), a site/drift pill and an
  agent-busy pill with elapsed time, and an inspector with Sites (managed
  site cards, drift badges, deploy targets/deployments/remote observations,
  reconcile) and History (search, type filter, offset pagination) tabs.
  The welcome hero offers localized prompt suggestion chips.
- Homepage Studio chrome uses the shared `--vd-theme-*` materials and Desktop
  accent in `css/desktop-app-homepage-studio.css`. Keep panels, empty/loading
  previews, controls and history badges legible in Standard and Fruity light/dark;
  keep the loading label hidden from layout and accessibility until an iframe
  navigation actually starts, then hide it again on load or preview removal;
  avoid a separate gradient palette. The website iframe retains its own colors.
- Homepage Studio exposes `window.HomepageStudioApp = { render, dispose }`;
  every window instance owns its AbortControllers, busy/persist timers,
  listeners, and sub-module instances and must release them in `dispose`.
  Workbench state persists per `windowId` under
  `aurago.desktop.homepage.draft.<windowId>` (target, device, panel
  widths/collapse, inspector tab, history filters, selected site).
- The manual Homepage Studio page builder works without an agent, provider,
  container or publication. Its modules are IIFEs on `window.HomepageStudio*`,
  loaded in the order of `core/module-loader.js`: icons, free, snap, style,
  blocks, canvas, overlay, drag, arrange, inspector, controls, workspace,
  layers, presets, sections, media, drafts, templates, gallery, publish,
  palette, builder, then `homepage-studio.js`. Keep every desktop JS file
  below the 1100-line budget (`ui/desktop_js_line_budget_test.go`).
  `homepage-studio-drag.js` is the largest at 1057 lines; split it before
  adding gestures.
- Model and pure layout. `homepage-studio-blocks.js` owns the document model,
  validation, the static renderer, `serialize` and `parse`. Never mount
  imported markup or trust its digest. `homepage-studio-free.js` owns frames,
  reading order, the automatic phone layout (`flow`), `compile` to CSS grid,
  `fontSize`, `materialize`, `findSpot`, align/distribute and `toFree`.
  `homepage-studio-style.js` owns the CSS of the extended design keys, shapes,
  masks, edge shapes and the burger menu. `homepage-studio-snap.js` owns move
  and resize snapping. `homepage-studio-icons.js` is generated by
  `scripts/gen-homepage-studio-icons.mjs`; the icon ids are append-only because
  saved pages name them. Invariants: format stays "AuraGo Builder v1"; old v1
  pages stay byte-identical (`parse` re-serializes and compares, the `styles`
  constant and the output of pages without new features do not change, new CSS
  only when used); `parse(serialize(page))` must equal the page for every new
  feature; `serialize` numbers image data in render order, which for a free
  section is reading order and can differ from array order; the exported page
  has no scripts and no editor markup (no `data-block`, no editor classes or
  controls); frames are `f:{d,t,m}` integer `[x, y, w, h]` in the pixels of
  their reference width (`d` = section width, `t` = 720, `m` = 350), and an item
  without `f.t` uses the desktop frame scaled on tablet; colours are `#rrggbb`
  or `@paper`, `@ink`, `@accent`; fonts are only appended; no new tags, and no
  attributes beyond the `validStudioPage` list; never write key, secret,
  password, pin, token, auth or credential followed by `:` or `=`.
- Canvas, overlay and gestures. `homepage-studio-canvas.js` owns the paper (a
  shadow DOM host with keyed patching and a blob image cache), device width,
  zoom, the coordinate conversions (client to paper to design pixels, through
  `getBoundingClientRect().width`) and inline text editing.
  `homepage-studio-overlay.js` draws everything over the paper unscaled:
  selection, handles, guides, distance labels, section bar, quick bar and "+"
  buttons. Keep the collapsed "+" centered. On hover or keyboard focus,
  show the section label once on an opaque theme surface over the page.
  `homepage-studio-drag.js` owns every pointer gesture in one state
  machine (idle, armed, active, idle); every exit goes through `cleanup()`.
  Block gestures use pointer events. HTML5 drag and drop is only used for
  image files from the operating system. Thresholds: 4 px for mouse, 8 px for
  touch, 350 ms hold, 6 screen px snapping. Escape, pointercancel, a lost
  pointer capture and a hidden tab cancel the gesture and restore the
  previews. A window losing focus only releases the modifier keys and does
  not cancel; this is deliberate. A gesture first finishes a pending canvas
  layout (`canvas.settle()` before the start point is read); a size change
  during a running drag still cancels it. Verify
  `TestHomepageStudioDragAfterResizeBrowser`. Rotation snaps within 4 degrees of 0, 90,
  180 and 270, and in 15 degree steps with Shift. A locked item is not dragged. Live
  preview equals drop: an element's rectangle before the drop equals its
  rectangle after the redraw, and a drop moves no other element.
  `homepage-studio-arrange.js` owns the model commands: drops, conversion of
  structured sections (`Arrange freely`), click insertion, order, group, lock,
  align, clipboard, keyboard shortcuts, the context menu and the shortcut
  help. Each public command is one `ed.commit` and leaves a page that
  `serialize` accepts. The first manual change on tablet or phone first
  materializes the automatic layout, then shows the `madeManual` notice.
- Commit protocol (`homepage-studio-builder.js`, `commit`). Options: `merge`
  (consecutive commits with the same key within 900 ms share one undo step),
  `mode` (`control`, `inline`, `format`, `settle`), `amend` (replace the current
  step without a new one, used by scrubbing and settling) and `settle`. After
  a commit the canvas measures the auto items of the changed free sections and
  stores their real heights, in one amended `settle` commit. Loading never
  settles, so opening a page never makes it dirty. Gestures make no model
  change while they run. History keeps 200 structural clones that share
  immutable strings. The builder also owns state (`paths`, `slot`, `group`,
  `device`, `zoom`), the 2 MiB page limit, keyboard routing (`arrange.keydown`
  first, then Ctrl+S, Ctrl+Z, Ctrl+Y), load and save through the Desktop
  `homepage/studio-page` alias, HTML download and import, close and logout
  guards, and disposal of every sub-module. Preserve edits on conflict. Keep
  editor-only controls out of the website. Apply optional design overrides and
  validated inline text ranges in the shared renderer. Keep the original
  vertical `focal` output when horizontal `focalX` is absent.
- `homepage-studio-inspector.js` owns the property panels for a free section,
  free items, a block inside columns, a structured section and the page.
  `homepage-studio-controls.js` owns the markup and binding of number fields,
  sliders, segmented buttons, switches, the colour popover and the focal pad.
  Every control writes through `ed.commit` with its own merge key. Number
  fields are clamped to `B.limits` and `St.limits`. Colour fields offer the
  theme tokens and the colours in use on the page. Keep text plain and use
  validated UTF-16 ranges for formatting.
- `homepage-studio-layers.js` owns the layers tree, `homepage-studio-palette.js`
  the element tiles, `homepage-studio-sections.js` the section library (23
  presets in eight categories; thumbnails are scaled shadow frames painted
  lazily) and `homepage-studio-presets.js` the preset data (pure: free sections
  on a 12-column grid over 1120 px with 24 px gutters, theme tokens only).
  Presets insert through `arrange.insert`, so they adopt the page colours and
  fonts. `homepage-studio-workspace.js` owns the side panel tabs (Blocks,
  Layers, Checks), the page checks, the clipboard helpers and the ZIP writer.
  Keep copies window-local. Check all saved pages through the same versioned
  read API before bundling them with the current draft. Fail the whole archive
  on unreadable pages. Verify `TestHomepageStudioSitesBrowser` with an isolated
  registry, real page writes, archive extraction and desktop, tablet and phone
  rendering.
- `homepage-studio-templates.js` owns the 20 localized page recipes.
  Use the shared workspace check for example mail links in checks and
  publication review. Replace the active page's samples as one undo step.
  Both quick starts must have one H1. Preserve old split block defaults.
  `homepage-studio-gallery.js` renders thumbnails and device previews with
  the shared renderer. Keep the 21 original ImageGen WebPs under
  `ui/img/homepage-studio/templates/`. Embed the selected artwork in ordinary
  blocks without provider calls or external URLs. Preserve the two quick
  starts, the current file and version, confirmation before replacement
  and single-step undo. Verify `TestHomepageStudioTemplateCatalogue` and
  `TestHomepageStudioTemplatesBrowser`. Set `AURAGO_HOMEPAGE_TEMPLATES` to
  an existing private output directory for the gallery screenshots and
  separate ZIP archives of standalone pages and their desktop/phone previews.
- `homepage-studio-publish.js` owns manual destination selection and review
  through the Desktop `homepage/studio-publish` alias. Share the ZIP page
  collection and checks. Only the final confirmation may save a draft and
  submit the reviewed versions. Never submit twice, request credentials or
  publish from normal save, session actions or chat. Cancel stale site lists
  and dismiss on policy revocation. Verify `TestHomepageStudioPublishBrowser`
  with optional `AURAGO_HOMEPAGE_PUBLISH` for desktop and phone screenshots.
- `homepage-studio-media.js` owns the image picker: upload (PNG, JPEG or WebP
  up to 24 MiB, resized to at most 1500 px and stored as WebP), the server
  gallery through `GET /api/image-gallery` (only the same-origin folders in
  `GALLERY_PATH` are listed), the focal point mode, the optimiser and the size
  meter. The checks panel (`homepage-studio-workspace.js`, `data-optimise`)
  offers `Optimise images` when the pictures are heavy; the footer shows the
  page size. The optional AI dialog uses the Desktop `homepage/studio-image`
  alias. Probe availability locally, generate on explicit request only and
  insert into the picked slot after preview. Keep prompts and gallery URLs out
  of the page. Abort on cancel, policy revocation and disposal.
- `homepage-studio-drafts.js` owns local draft recovery in IndexedDB (database
  `aurago.homepage`, store `drafts`, format 1). Each open document owns a
  separate record with its base file version. Write nonempty imports and
  new documents immediately, debounce edits for 1.5 s and flush on switch.
  Prune inactive drafts after 30 days or above 20 records. Validate through
  `B.parse(B.serialize(...))`. Invalidate offers on any revision change.
  Adopt only after acceptance, open unknown or changed bases as a new site,
  and clear only the saved document's record. List unsaved subpages in the
  picker without adding them to the server inventory. Check the recovery
  and switch scenarios in `TestHomepageStudioRecoveryBrowser`.
- Tests. `node scripts/test-homepage-builder.mjs` runs the pure modules (icons,
  snap, style, free layout, page model, renderer) under `node:vm`: grid
  compile, automatic stack, snapping, byte identity of old pages and the round
  trip of new ones. Run the Go guards with `go test ./ui -run HomepageStudio`.
  The browser tests need `AURAGO_RUN_BROWSER_SMOKE=1`:
  `TestHomepageStudioBuilderLocales` (every `homepage_studio.builder_*` key in
  all 16 locales, and the module order) and `TestHomepageStudioBuilderBrowser`.
  `TestHomepageStudioFreeEditorBrowser` in
  `ui/homepage_studio_free_editor_browser_test.go` covers the real-mouse flow
  of the free editor (placement, snapping, drop accuracy, Escape,
  multi-selection, undo as one step, manual phone frames, export equal to the
  canvas at 1280, 768 and 390 px).
- Homepage Studio URL validation and preview sandboxing
  (`safeExternalURL`, `firstPreviewURL`, `homepageStatusPreviewURL`,
  `updatePreviewUrl`, `showPreview`, `refreshPreview`; iframe
  `allow-scripts allow-forms` + `referrerPolicy no-referrer`, never
  `allow-same-origin`) stay in `homepage-studio.js` — they are pinned by
  `ui/security_lint_test.go` and must not move into sub-modules.
- `homepage-studio-preview.js` (`window.HomepageStudioPreview { create }`)
  owns the preview chrome **and the workbench layout**: the device switcher, the
  fullscreen control, the panel splitters (pointer drag, double-click collapse,
  ArrowLeft/ArrowRight), the collapsed state, and the scaled device viewport
  (the previewed page renders at the real device width — desktop 1280 px, tablet
  768 px, mobile 390 px — and is scaled into the pane through
  `.vd-hp-preview-frame`, `--hp-device-w`, `--hp-device-h`,
  `--hp-device-scale`); the sites panel
  (`window.HomepageStudioSites { create, DRIFT_KEYS, driftStatus, targets }`)
  owns the site cards, the drift enum and the deployment target collection
  (`targets.collect/add/normalize/external`), and the history panel
  (`window.HomepageStudioHistory { create }`) receives their dependencies
  via a deps object like `NoisemakerLibrary`. Commit a selection only with
  matching site details, clear removed sites and ignore superseded design
  requests. Keep the chosen preview target scoped to its site and provider
  by target ID. Prefer production when no choice exists.
- `homepage-studio-annotate.js` (`window.HomepageStudioAnnotate { create,
  hitTest, overlapping, normalizeBox, tabOrder, composeMessage,
  annotationPayload, cropLayout, MAX_MARKS }`) owns annotate mode. It injects
  the toolbar button (`data-hp-annotate`), the snapshot layer inside
  `.vd-hp-preview-frame` (scaled with the device), the mode bar and the mark
  popover on `.vd-hp-preview-panel`, and the mark chips before the chat form;
  styles live in `css/desktop-app-homepage-studio-annotate.css`. Snapshots come
  from `POST /api/desktop/integrations/homepage/annotation-snapshot`
  (`internal/server/homepage_annotation_handlers.go`, capture in
  `internal/tools/homepage_annotation_capture.go`). The client sends site id,
  target, path, viewport and `preview_url` (the URL its iframe shows). The
  server uses `preview_url` only for deployed targets, and only when it matches
  a URL registered for a managed site; otherwise it answers
  `preview_unavailable`. The capture Chrome runs through a per-capture filtering
  forward proxy (`internal/security/capture_proxy.go`, `--proxy-server` and
  `--proxy-bypass-list=<-loopback>`). The proxy dials only the local preview
  origin `127.0.0.1:<WebServerPort>` directly and checks every other destination
  with the SSRF rules. It caps 16 concurrent connections, 600 connections and
  64 MiB per capture. The browser and the proxy come from `security.LaunchEgressBrowser`, which adds a path check and fail-closed handling. Captures use a
  desktop-style viewport at every width (`Mobile: false`). Keyboard: Tab and
  Shift+Tab step through `tabOrder`; Tab past the last element goes on to Path,
  Recapture and Done, Shift+Tab before the first element leaves the snapshot,
  and neither wraps. Escape closes the popover, then the mode, and stops
  propagation so the studio's Escape handler does not run. `takeForSend` returns
  the message with the localized "Marks:" list (user comments only),
  `context.annotations` (element details, rendered as untrusted external data by
  `buildHomepageStudioAgentContext`) and `context.image_base64` (numbered crops,
  at most 1000 × 1600 px and 1.4 MB of base64, below the 2 MiB chat body limit).
  If the image cannot be used (too large, a provider that needs public image
  URLs, or a failed vision fallback), the turn is still sent and the prompt says
  so. On a text-only provider, the vision-fallback description of the marks
  image enters the prompt only as untrusted external data
  (`homepage_image_analysis`). Marks are not part of the draft. They are
  dropped when the target changes, and for a deployed target also when the site
  or the preview URL changes. The site pill renderer lives in the sites module
  (`renderSitePill`), which keeps `homepage-studio.js` under the 1100-line
  budget.
- Homepage Studio accessibility contract: the chat log is a transcript, not a
  live region — it carries `aria-busy` and **no** `aria-live`; a dedicated
  `role="status"` node announces the finished message, the agent start and the
  agent completion exactly once; the elapsed counter stays `aria-hidden`. The
  inspector tabs are a `role="tablist"` with `role="tab"` children, arrow-key
  navigation and a roving `tabindex`; the site list is a `role="listbox"` with
  `role="option"` cards that keep the keyboard focus across re-renders; the
  preview iframe always carries a `title`; the panel splitters expose
  `aria-valuenow`/`aria-valuemin`/`aria-valuemax`; the device switcher is a
  `role="radiogroup"`.
- Homepage Studio uses container queries for its resizable app window. At
  workbench widths up to 860 px, panels stack and scroll; at preview-zone
  widths up to 560 px, the preview URL and controls stack and wrap within the
  zone. Keep device, refresh, external and fullscreen actions reachable. Verify
  bounds and keyboard focus at 390 px and 430 px in
  `TestHomepageStudioWorkbenchBrowser`.
- The shared translator `t(key, params)` treats its **second argument as a
  placeholder map**, so a string fallback never applies. Homepage Studio uses
  the local helper `tr(key, fallback)` (defined in `homepage-studio.js`, handed
  to the sub-modules through the deps object) for every dynamically built key
  (`homepage_studio.sites_drift_*`, `history_type_*`, `history_filter_*`,
  `sites_origin_*`, `sites_target_*`, `sites_outcome_*`).
- Homepage Studio honors `context.readonly` (composer, suggestion chips,
  reconcile, and history delete disabled). Destructive history deletes use
  the shell `confirmDialog` passed by `menus-and-routing.js`; native
  `alert`/`confirm`/`prompt` are forbidden in all four modules.
- Homepage Studio loads its site list on opening and after chat completion;
  target/status refreshes reuse the sites panel's cached selected detail instead
  of issuing a second list request.
  Preview targets belong only to the selected website and provider; inactive
  targets and failed deployments cannot be revived through history fallbacks.
  A stored cloud URL has unknown reachability. Local `local_preview` failure or
  a different saved project falls back to the selected site's static project
  preview when available. Label it separately from publication and disable live
  annotations on that preview. An empty viewport frame must not cover the
  empty-state guidance. Refresh rechecks status, and stale requests cannot repaint
  a newer selection. Site actions and inspector tabs wrap within narrow panes. Verify
  `TestHomepageStudioFailedLocalPreviewBrowser` and Homepage Studio target tests.
  The `not_deployed` badge means publication of the current version is unconfirmed
  in the ledger; it must not claim that no external website exists.
- Homepage Studio visible UI strings use `homepage_studio.*` keys in all
  16 `ui/lang/desktop/*.json` files. The local webhost name fallback
  uses `homepage_studio.default_name`. Chat-stream failures reuse
  `desktop.chat_request_failed`.
- Keep Writer's document lifecycle, save queue and panels in their existing three
  modules; load session and panels before writer.js. Rebuild and check local vendor
  assets with `node scripts/build-writer-vendor.js [--check]`.
- Build/check Sheets with `node scripts/build-sheets-vendor.js [--check]`.
  Univer 1.7 takes BCP 47 tags only (`en-US`, never `enUS`); stored workbooks may
  still carry the old id, so the app sets the tag before `createWorkbook`.
  Univer 1.7.0 disposes its delayed formula-progress timer before locale
  teardown upstream. Keep `TestDesktopSheetsDisposePendingFormulaProgressBrowser` on close/remount.
  Both the main engine and worker register AVG as the AVERAGE compatibility
  alias. English formula syntax is independent from localized input/display.
  The worker's cycle guard uses the public dependency graph and runtime result
  API to mark cycles and their dependents as #REF!, instead of Univer's default
  one-iteration numbers. Keep graph emission enabled and test self/cross-cell
  cycles, unaffected formulas and recovery after breaking the cycle.
- Rebuild chess vendor assets with `npm run build:chess-vendor` after changing
  vendored chess package versions or copied Stockfish assets.

## Verification

- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestQRDialogWriterPixelBrowser -count=1`
  covers the shared real-core dialog and decodes QR media after native DOCX/ORA
  save/reopen, plus undo/redo, selection fencing, all sixteen locales and viewport
  cases. `node scripts/test-pixel-qrcode.mjs` covers raster insertion, bounds,
  readonly, document changes and disposal; `npm run test:pixel` includes it.
  Shared QR use and limitations are documented in
  [QR codes](../../../../documentation/qr-code.md).

- `node scripts/test-sheets-data.mjs`, `node scripts/test-writer-session.mjs`
- `node scripts/build-sheets-vendor.js --check`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopSheets(Engine|App|LockedWorkbook|CsvCancel)Browser' -count=1`
- `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SHEETS_MATRIX=1 go test ./ui -run '^TestDesktopAuroraBrowser$' -count=1` (18 theme/density/size screenshots)

- `go test ./ui/ -run TestDesktopFeeling`
- `go test ./ui/ -run TestDesktopWidgetConfigPersistence`
- `go test ./ui/ -run TestDesktopWeatherWidgetI18n`
- `go test ./ui/ -run TestDesktopVirtualComputersDurationI18n`
- `go test ./ui/ -run TestDesktopCalculatorBackI18n`
- `go test ./ui/ -run 'TestDesktopMissionControl|TestMissionControlDispose'`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopMissionControlBrowser -count=1`
- `node scripts/test-mission-control-schedule.mjs`
- `node scripts/test-mission-control-flows.mjs` (or `npm run test:mission-control` for both)
- `node scripts/test-dashboard-cronjobs.mjs` (`npm run test:dashboard-cron`)
- `go test ./ui/ -run TestDesktopFileManagerTemplateI18n`
- `go test ./ui/ -run TestDesktopWidgetDisplayTitle`
- `go test ./ui/ -run 'LineBudget|GalaxaMode|DesktopAppAssets|AdaptiveMusic'`
- `go test ./ui/ -run TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget`
- `go test ./ui/ -run TestGalaxaDeluxeCachesCanvasResources`
- `go test ./ui/ -run TestVirtualDesktopJSUsesSemanticChunkNames`
- `go test ./ui/ -run "TestDesktopChess|TestDesktopAppsExposeDisposeLifecycle|TestDesktopAppAssetsRegistry"`
- `go test ./ui/ -run "TestDesktopCheater"`
- `go test ./ui/ -run "TestDesktopSheets"`
- `go test ./ui/ -run TestDesktopSheetsMatchCountI18n`
- `go test ./ui/ -run TestDesktopPeopleDaysI18n`
- `go test ./ui/ -run TestDesktopElapsedSecondsI18n`
- `go test ./ui/ -run TestDesktopShellPromptDefaultsI18n`
- `go test ./ui/ -run TestDesktopChatFallbackI18n`
- `go test ./ui/ -run TestDesktopFileManagerNewFileDefaultI18n`
- `go test ./ui/ -run TestDesktopWriterSearchI18n`
- `node scripts/test-writer-session.mjs`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopWriter(App|Engine)Browser'`
- `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_WRITER_MATRIX=1 go test ./ui -run '^TestDesktopAuroraBrowser$'`
- `go test ./ui/ -run TestDesktopRelTimeI18n`
- `go test ./ui/ -run TestDesktopPetChromeI18n`
- `go test ./ui/ -run TestDesktopRadioCompactI18n`
- `go test ./ui/ -run TestDesktopRadioMediaSessionI18n`
- `go test ./ui/ -run TestDesktopPeopleKgI18n`
- `go test ./ui/ -run TestDesktopSysworldHudUptimeI18n`
- `go test ./ui/ -run TestDesktopSysworldHudMoneyI18n`
- `go test ./ui/ -run TestDesktopSystemInfoGaugeI18n`
- `go test ./ui/ -run TestDesktopEmbedFrameI18n`
- `go test ./ui/ -run TestDesktopChessResultI18n`
- `go test ./ui/ -run TestDesktopChessErrorI18n`
- `go test ./ui/ -run TestDesktopChessLoadI18n`
- `go test ./ui/ -run TestDesktopChessTemplateI18n`
- `go test ./ui/ -run TestDesktopSysworldSuccessRateI18n`
- `go test ./ui/ -run TestDesktopSysworldPanelIdI18n`
- `go test ./ui/ -run TestDesktopHomepageStudioFallbackI18n`
- `go test ./ui/ -run TestDesktopZipperFilterI18n`
- `go test ./ui/ -run TestDesktopPixelOpenFilterI18n`
- `go test ./ui/ -run TestDesktopPixelSaveFilterI18n`
- `go test ./ui/ -run TestDesktopTerminal`
- `go test ./ui/ -run TestDesktopCodeStudioShellI18n`
- `go test ./ui/ -run TestDesktopQcAuragoHostI18n`
- `go test ./ui/ -run TestDesktopHostErrorI18n`
- `go test ./ui/ -run TestDesktopLoadFailedI18n`
- `go test ./ui/ -run TestDesktopAppAssetsRegistry`
- `go test ./ui/ -run TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget`
- `go test ./ui/ -run TestDesktopLooper`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopLooperBrowser`
- `go build ./cmd/aurago`

### Fritz Deluxe and TeeVee

- On a connected session, paint both start layouts before waiting for router discovery. Fill overview fields independently, preserve focus and ignore stale results after navigation. Layout changes reuse the current data and in-flight requests. Keep summary data separate from editable detail views.
- Both layouts share the same traffic samples. Keep chart inspection keyboard accessible and distinguish unavailable data, offline status and the time of the last reading. Section search and list filters are local. Test visible results in both themes and narrow windows. TV stepping follows the filtered catalog and changing the layout must keep the active player.
- `fritz-deluxe.js` owns the router window. Default to Direct access, keep Classic selectable and retain visible FRITZ!OS menu guidance. Open only the router origin in a separate tab. Escape all device, contact, transcript and station data. Confirm consequential changes and keep both callback paths explicit.
- Display TR-064 wireless security modes as familiar Wi-Fi names on all radios, including guest access. Keep the original value for unknown modes. Distinguish cable reception errors from public stream failures in both players.
- `fritz-tv.js` shares station identities, browser favorites and a short-lived handoff with `teevee.js`. Transfer ownership of the current cable lease on successful playback. Keep the original player usable on failure. Never persist a stream URL or pass LAN streams to the public IPTV proxy. Release decoders, listeners and leases on disposal.
- Both players cancel pending tuner requests on stop, replacement or disposal. Load `teevee-playback.js` before either player. Route external HLS manifests and subsequent HLS requests through the same-origin TeeVee proxy from the first request. Keep local playback, cable sessions and native HTTPS video direct. Preserve the explicit per-station CRT reconnect.
- Share Internet HLS audio selection in `createHls`. Replace a described default with an ordinary rendition, preferring the same language. Preserve ordinary defaults and description-only groups. Cable audio selection belongs to the server.
- Both players may retry a cable decode failure once with conversion after releasing the original tuner. Keep this choice in memory per station. Skip shared leases, converted streams and network errors.
- Verify `TestDesktopFritzDeluxeBrowser` and `TestDesktopFritzDeluxeShellBrowser` with the TeeVee browser and SIP phone tests. See `documentation/fritz-deluxe.md` for setup and device limitations.

## Child DOX Index

- `voxel-territory/AGENTS.md` — Voxel Territory runtime and match contracts.

- `code-studio/AGENTS.md` — Code Studio, the IDE: parts and their order, one shared closure, windows and requests, views and commands, look and overlays, files, Git, Aura and verification. Terminals, runs, tests, ports and projects: `code-studio/RUNS.md`. Aura's changes, fixes, reviews, commit messages and pull requests: `code-studio/REVIEW.md`.

<!-- pinball:start -->
- `pinball/AGENTS.md` — Three-table pinball runtime, scene/physics/rules separation, input, local persistence and verification.
<!-- pinball:end -->

- `startrader/AGENTS.md` — Space trading game modules: load order contract, DOM-free core rules, text keys, state classes, file map and traps.

- `aura-saga/AGENTS.md` — Text-adventure engine modules: `AuraSaga` namespace, DOM-free core rules, 700-line limit, `modules.json` load order and the frozen P1 contract; story authoring is in `assets/aura-saga/AGENTS.md`.

- `looper.js` / `looper-monitor.js` own Looper v2 (`window.LooperApp` +
  `window.LooperMonitor`). A loop is goal + work + evaluate + optional finish.
  Visible controls are rounds (1–50), target score (50–100), stall rounds
  (0–10, 0 off), provider and model. No context mode, confidence or truncation
  UI. Layout is three columns from 820 px (list | editor | run/history) with
  one footer action bar; below that, compact tabs Setup / Run / History.
  The loop completes when the score reaches the target; evaluator `done`
  is logged only. Review is tool-free JSON against the work report; a failed
  or invalid review logs score 0 and the loop continues. Monitor shows
  `error`, a pending current step, the sparkline, timeline and last 20 saved
  runs. Status SSE
  is `/api/desktop/looper/status`; start/resume stay admin POST. Shell must
  pass `promptDialog` and `confirmDialog`. Readonly disables start/save/delete
  and form edits. Keep `desktop.looper_*` in all 16 desktop locales, including
  cost/token/duration keys shared with System World. No emoji in the app
  sources. Verify `TestDesktopLooper*`, `TestDesktopAuditedI18n*`, bundle
  `--check`, and opt-in `TestDesktopLooperBrowser`
  (`AURAGO_RUN_BROWSER_SMOKE=1`). Backend: `internal/desktop/looper*.go`,
  `internal/server/looper_service.go`, `desktop_looper_handlers.go`.
  No child DOX file needed.

- `ha-switchboard.js` exposes `window.HASwitchboardApp.render/dispose`. The
  scoped `css/ha-switchboard.css` retains the real shell controls and uses the
  original local walnut/three-pose silver atlas (SVG clips remove its background).
  The SVG dial shares a 240-degree scale/needle pivot and keeps labels below the
  sweep. Size-container queries shrink cabinet chrome and levers for short windows;
  a single row must fit at 1300 x 540/620/700 in every theme. Keep entity IDs in
  plaque/switch tooltips so similarly named HA entities can be distinguished.
  Use the existing admin-only `/api/desktop/home-assistant/{entities,states,switch}`
  routes and shared validated `ha_switchboard.board` setting, never browser HA
  credentials or a second connection setup; seed initial bays from the saved
  setting so offline startups keep saved switches visible and disabled until a
  live read confirms state. The native dialog searches locally,
  preserves failed-save drafts and detects changed selections before saving.
  Poll every five seconds only while visible, cancel obsolete reads, pause in
  inactive Spaces, and release requests/timers/listeners on dispose. Explicit
  on/off writes remain pending until a subsequent state read confirms the target;
  never retry a write automatically. Keep missing entities visible, escape HA
  names, respect desktop/HA read-only and service capabilities, preserve keyboard
  switches and reduced motion. Verify `TestHASwitchboardBrowser` with
  `AURAGO_RUN_BROWSER_SMOKE=1`, `TestHASwitchboardLocales`, focused backend
  `TestHASwitchboard|TestHAContext`, bundle `--check` and pinned asset validation.
  Implementation and acceptance details: `documentation/ha-switchboard-plan.md`.

- `meshcore.js`: native Messenger (`window.MeshCoreApp.render/dispose/openConversation`),
  using `/api/meshcore/messenger/` and the existing Companion manager. Owns
  direct/channel conversations, protected-text reveal, contact/channel dialogs,
  native BarcodeDetector import and the existing QRCode renderer. No direct
  hardware connection or agent-tool sending. Labeled Messages/Device/Settings
  navigation stays visible on all pages. Theme styles live in
  `css/desktop-app-meshcore.css`; the 300px list switches to single-pane navigation
  below 700px. Every selector stays scoped under `.vd-meshcore` because Mission
  Control reuses `mc-*` class names. Scoped `--mc-*` tokens provide teal surfaces
  on a dot-grid canvas, per-theme variants, tinted hash-hue avatars with contact
  type badges, relative non-sticky day dividers, SNR signal bars and skeleton
  loading; Geist Mono renders keys, times and radio values. Healthy send states
  are icon-only with a screen-reader label; failed/uncertain states keep a
  visible label. Inline
  SVG icons use `icon()`/`iconEl()` without external assets. History search opens
  on demand; closing it clears the query. Distinguish empty conversations from
  filtered results and provide filter reset. Hide the composer until a conversation
  is selected; grow its input with the draft and show packet preview for multipart
  messages. Messages group by direction/origin within a 300 s gap via
  `mc-group-start/mid/end`; day changes break groups. Message actions
  (reveal/copy/retry) reveal via `opacity` on hover/focus-within, never via
  `pointer-events`, `visibility` or `display`; they remain visible on touch/narrow
  layouts. They live in `.mc-message-actions`, floating beside the bubble so
  hidden actions never shift the meta line, and render inline on touch/narrow. Preserve ArrowUp/ArrowDown roving focus through list refreshes. Esc
  closes details/search before leaving the chat, unless a dialog is open. Drafts
  and pending send IDs are local per device/conversation; invitation keys never
  enter browser storage. Persistent request IDs reconcile HTTP retries; explicit
  resend warns about duplicates. Abort all requests and remove document
  listeners/timers on dispose. Session/notification context contains only a
  validated conversation ID. All 16 desktop locales must include
  `desktop.meshcore_*`. Verify `TestDesktopMeshCoreBrowser` in standard and fruity
  light/dark themes at wide and narrow widths.
  Keep the full sorted conversation list searchable and keyboard-accessible.
  Mount only the viewport, a small buffer and the focused row. Reuse unchanged
  rows by conversation ID on selection, read receipts and refresh. Replacing
  messages with a loading placeholder invalidates the message signature, even
  when reopening the same chat. Verify `TestDesktopMeshCoreLargeListBrowser`.
  New channels default to the hashtag type so a name such as `#bot` uses its derived key; the invitation field also accepts `#bot` as shorthand when the name is empty. Selecting Public fixes the channel name to `Public` and restores the draft name when switching back.

- `file-manager/` (under `ui/js/desktop/file-manager/`, bundled to
  `file-manager.bundle.js`) - File Manager restore and empty-trash menus follow
  the Trash restore contract above. `advanced-actions.js` owns the properties dialog
  and its refresh checks for the original directory, pane and navigation.
  New-file templates, new-file default
  names, and ZIP/rename success toasts follow the i18n keys in Local
  Contracts. Split view measures each window's usable container width and keeps
  both pane states while showing only the active pane below the two-pane minimum;
  resizing restores the split when it fits. Resize observation is per instance
  and ends on disposal. Keep keyboard focus on a visible control or row when the
  pane layout changes, preserve each pane's scroll position, and keep the same
  tab focused. Preview entry focuses its back control, and returning to files
  focuses the toolbar toggle. Render each list or grid batch with its pane's
  files, selection and provider, even when both panes show the same path.
  Bind persistent controls once and refresh only replaced navigation controls.
  Match metadata refreshes by local provider, path and navigation generation
  for each pane independently, including an inactive local pane beside WebDAV.
  Restore the list offset after the last batch only when the user has not
  scrolled again. Resolve keyboard rename focus from the executed transfer,
  since conflict handling may have changed the destination. After a delayed
  local rename, refresh that directory in every matching view without resetting
  another pane or replacing the search field in use. Only return focus to the
  renamed row if its editor still owns keyboard focus when the listing arrives.
  Distinguish a failed metadata read after a successful rename from a failed
  PATCH. Clear the pending editor in its own pane even after a pane switch.
  Confirm the rename, suggest reloading
  the directory and keep raw response text out of the notice. Do not retry
  the rename or take focus from another window.
  Verify `TestFileManagerWindowAsyncAndRenameBrowser`,
  `TestFileManagerRenameReportsMetadataRefreshFailureBrowser`,
  `TestDesktopCloudStorageReviewBrowser`, `TestFileManagerSplitIncrementalRenderingBrowser`,
  `TestFileManagerResponsiveSplitAndPreviewFocusBrowser`
  and `TestFileManagerSelectionPreviewTabsAndTrashBrowser`. No child DOX file needed.
- `galaxa-modes.js` - Game mode contracts (`gauntlet`, `hyperdrive`, `mirror`)
  and hooks (`modesOnRunStart`, `modesOnStageStart`, `modesShouldOpenShop`,
  `modesGetBaseMusicTheme`). Settings mode cycle reads/writes `settings.mode`.
  Achievements: `gauntlet_clear`, `hyper_survivor`, `mirror_master`.
- `galaxa-fx.js` retains capped particle/ring producers and `fxDrawBack`.
  Atlas explosions, impacts, shields and parries render through the common
  world renderer. Decorative effects precede `renderDangers`; HUD uses a
  fixed transform after camera shake. Do not restore removed overlay/ghost
  drawing passes or ordinary-hit hitstop. Respect particles, shake and
  reduced-motion settings. No child DOX file needed.
- `galaxa-enemy-fx.js` owns the enemy-side FX (telegraph glints, feint/shuffle
  rings, rage auras, kill chains, hit pops, the muzzle charge bloom, the shy
  peek iris, the return-volley flare and the berserk flare) via
  `GC.createEnemyFx`, drawn between
  `fxDrawWorld` and `renderDangers` and ticked from `updateExp`. Keep its pools
  bounded by `GC.FX_CAPS` and clear them outside `PLAYING`/`STAGE_INTRO`.
  No child DOX file needed.
- `galaxa-enemy-tactics.js` owns escort V-dives, Aegis Links, `flicker` mirage
  decoys, `martyr` beacons, `boomerang_shot`/`burst_orb` stepping, species hit
  marks, sniper lock-on reticles, dive intent chevrons, low-HP smoke and dive
  thrusters via `GC.createEnemyTactics`. Keep pools bounded by `GC.FX_CAPS` and
  clear them outside `PLAYING`/`STAGE_INTRO`. No child DOX file needed.
- `writer.js`, `writer-session.js`, `writer-panels.js` - Native DOCX Autor,
  revision-aware persistence, document panels and isolated AI suggestions.
  `desktop-app-writer.css` owns chrome only; the engine owns document geometry.
  The toolbar maps slots to shared icon keys and draws the few missing glyphs
  itself; the ruler follows the engine's page box, the document menu closes on
  Escape and an outside click, and the outline marks the active section.
  `writer.js` keeps the full active `.layout-line` inside `.writer-viewport`
  after text input, keyboard navigation, window resizing and collapsed native
  pointer clicks. A non-collapsed text selection must remain untouched, and a
  newer manual scroll takes precedence over a pending reveal.
  Blank starter page setup must not mark the document dirty or autosave it;
  explicit Save creates the file, and imports still autosave their content.
  Verify startup, explicit Save, and the first edit/save/reopen of a saved blank
  DOCX with `TestDesktopWriterAppBrowser`.
  Public table merge/split operations live in `scripts/writer-table-ops.js`.
  Exposes `window.WriterApp`. No child DOX file needed.
- `pet-picker.js` - Pet catalog, scale/enabled/always-on-top settings, and
  ZIP import. All 31 separate model pets with subcategory `3d` use version-bound
  posters through `PetRuntime.modelAssetFolder(id)`; unknown IDs keep sprite
  previews. 3D source/runtime ownership is `../../../../assets/desktop-pets/AGENTS.md`.
  Every preview loops over 6 s with CSS only: model cards swap the poster for the
  pre-rendered `preview.webp` once visible (never a live model or the fallback
  sprite), 2D cards play idle and waving rows. One `IntersectionObserver` per
  grid pauses off-screen cards; disconnect it on re-render and cleanup.
  Pet selection buttons expose the name, variant and pressed state. Distinguish
  duplicate labels with their position. Translate only `default_description`
  from the server with `desktop.pet_desc_<id>`. Escape names and custom text.
  Verify `TestDesktopPetPickerAccessibleChoicesBrowser` and `TestDesktopPetChromeI18n`.
  Scale text uses `desktop.pet_scale_value`. Load,
  activate, settings, and import notifies use
  `desktop.request_failed`. Invalid ZIP names stay on
  `desktop.pet_import_invalid`. Exposes `window.PetPickerApp`.
  The companion shell runtime `core/pet-runtime.js` uses
  `desktop.pet_aria_label` for the fallback sprite label. No child
  DOX file needed.
- `radio.js` - Station browser and player. Click counts use
  `desktop.radio_compact_thousands` and `desktop.radio_compact_millions`.
  MediaSession title fallback uses `desktop.app_radio`; album uses
  `desktop.radio_album`. Catalog HTTP throws the sentinel
  `Radio Browser HTTP` without a status; `loadActive` and
  `searchStations` show `desktop.radio_catalog_error`. Playback
  `play()` and the player toggle show `desktop.radio_error` only
  and must not dump `err.message`. Radio `t` stays key-only.
  Exposes `window.RadioApp`. No child DOX file needed.
- `people.js` - Address-book app. KG toggle, active label, and card badge
  use `desktop.people_kg`. Content empty-state load failures use
  `desktop.load_failed` via `t(inst.context, key)`. Save and delete
  notifies use `desktop.request_failed`. Exposes
  `window.PeopleApp`. Below 600px of app width, groups, KG and birthdays
  remain reachable in a compact navigation strip; `.vd-people-browse` scrolls
  filters and results together vertically when the keyboard reduces the viewport.
  List fields stack into readable rows; the separate detail overlay preserves
  the browse scroll position on close. Never hide the only filter controls on
  phones. Verify touch access with `TestDesktopMobileRegressionsBrowser`.
  Cards and list rows are `role="button"` with a tab stop: Enter and Space open
  the contact, Escape closes the detail panel and returns focus to the card
  without scrolling it. The relationship filter and the search query combine;
  a query without hits shows `desktop.people_no_results_title` with a
  `desktop.people_clear_search` reset, not the empty address book. The result
  counter, the sidebar counts and the birthday notice use
  `desktop.people_results_count`, `desktop.people_results_count_one`,
  `desktop.people_results_filtered` and `desktop.people_no_birthdays` in all
  sixteen locales. Knowledge-graph persons are read only: they show
  `desktop.people_kg_readonly` instead of the edit and delete actions. The
  add/edit dialog traps Tab, closes on Escape, marks the name field invalid
  when it is empty and disables the save button while the request runs.
  Detail-panel phone and mobile numbers are dial buttons (`data-people-dial`)
  that call `openApp('sip-phone', { dial: number })` from the app context and
  open the phone with the number preselected — never raw `tel:` links; the
  tooltip is `desktop.people_dial` in all sixteen locales and the button
  shares the email-link styling plus `:focus-visible` feedback.
  Verify with `TestDesktopPeopleUxBrowser`, `TestDesktopPeopleDialI18n`,
  `TestContactPrivacyControlsBrowser` and
  `TestDesktopSIPPhoneBrowser`.
  No child DOX file needed.
- `chess.js` / `chess-fx.js` / `chess-table.js` / `chess-commentary.js` -
  Chess app, board FX, the table around the board and optional Phonon
  commentary. Result-modal fallbacks use
  `desktop.chess_new_game` and `desktop.ok`; pass `t` into `createChessFx`.
  Opponent-move errors use `desktop.chess_*` codes via
  `window.ChessChrome.formatOpponentError`. Vendor-load status and the
  missing-template fallback use `desktop.chess_load_failed`. The draw
  action ends the game and uses `desktop.chess_draw` with
  `desktop.chess_confirm_draw`. Sound/commentary chrome, move audio and
  PGN/FEN copy live in `chess-fx.js` (`window.ChessChrome`,
  `window.ChessInfoTools`, `window.ChessMoveList`, `window.ChessTabs`);
  `chess-table.js` exposes `window.ChessTable` (`mount`, `update`).
  Commentary phrases and Phonon synthesis stay server-owned. Exposes
  `window.ChessApp`, `window.createChessFx` and
  `window.createChessCommentary`. Verify `TestDesktopChess*` and
  `TestDesktopChessCommentary*`. No child DOX file needed.
- `calendar.js` / `calendar-views.js` / `calendar-editor.js` - Calendar
  session shell, pure view renderers and editor/peek continuations bundled
  inside the shared Desktop IIFE (see Local Contracts for order and behavior).
  Empty-state load failures use `desktop.load_failed`. No child DOX file
  needed.
- `looper.js` / `looper-monitor.js` - Desktop Looper: goal/work/evaluate/optional
  finish. Evaluate is tool-free. A broken review records score 0 and continues.
  Work recovers from `unexpected tool-call text` when the failed step already
  produced tool output; MeshCore still fail-closes on that error. Finish format
  errors keep the completed loop status. Verify
  `go test ./internal/agent ./internal/server -run 'Looper|MinimalLoop|ParseEvaluation'`.
  No child DOX file needed.
- `agent-chat.js` - Desktop Agent Chat. Missing-host throws reuse
  `desktop.load_failed` via `desktopText(key)` with no second
  argument. Loaded lazily. Exposes `window.AgentChatApp`. No child
  DOX file needed. Finish and release the active streaming bubble at each
  `tool_call`; its narration replaces that round's streamed draft instead of
  duplicating it. `final_response` replaces the current final draft. Pending
  scrolls target the newest log item, never an earlier round's bubble.
  Answer requests carry the received `question_id` through the shared dialog; stale answers remain rejected without consuming another question.
  Terminal errors preserve the draft and show the concrete error. Stop and question
  Cancel/Escape use the existing administrator session stop endpoint; this cleanup
  is the exception to integration proxy routing. Failed stop/answer/clear requests
  remain visible and retryable. Verify `TestDesktopChatFailuresAndQuestionCancellationBrowser`.
  The collapsed conversation sidebar is inert and `aria-hidden`; its toggle owns
  `aria-controls` and `aria-expanded`. Opening focuses the search; Escape closes
  an open narrow sidebar and restores focus to the visible toggle. Keep hidden
  search and New Chat out of the tab order without disturbing the current chat.
  Search reports an announced result count, explains no matches, and resets the
  filter from the empty state while leaving the open conversation visible. Keep
  these strings in all 16 desktop locales. Verify
  `TestDesktopAgentChatSidebarFocusBrowser` and
  `TestDesktopAgentChatSidebarSearchBrowser`.
  Window disposal closes pending question overlays and releases their focus/inert
  state. Terminal stream failures cancel the reader after retaining the draft.
  Verify with `node scripts/test-ui-regressions.mjs`.
- `live-speech.js` - Desktop Live Speech. Missing-host throws reuse
  `desktop.load_failed` via `text(key)` with no fallback. Loaded
  lazily. Exposes `window.LiveSpeechApp`. No child DOX file needed.
- `galaxa-demo.js` - AI pilot and demo lifecycle; reactive combat AI (aim, fire,
  dodge, collect powerups), menu auto-tap for shop/evo, and game-over
  auto-restart loop. Attaches `ctx.startDemo()` and `ctx.updateDemo(dt)` via
  `GC.createDemo(ctx)`. Uses the `ctx.G.ai` input source merged in
  `galaxa-game.js` when `ctx.G.demoMode` is true. No child DOX file needed.
- `cheater.js` - Cheater app entry: library, editor, create modal, auto-save,
  polling, view-mode toggle. Exposes `window.CheaterApp`. Editor uses a stable
  `<textarea>` source and renders a separate live preview via marked,
  DOMPurify, and hljs. No child DOX file needed.
- `cheater-toolbar.js` - Markdown formatting toolbar (bold, italic, code,
  link, heading, lists, quote, divider) plus shortcut help modal. Mounts into
  the editor toolbar slot via `window.CheaterToolbar.mount(state, slot)`. No
  child DOX file needed.
- `cheater-spotlight.js` - Command-palette overlay with fuzzy search, keyboard
  navigation, delete confirmation, and create-from-query fallback. No child DOX
  file needed.
- `cheater-templates.js` - New-sheet templates (empty, deployment, debug,
  routine, API, backup) returning localized names via `cheater.template.*`
  keys. No child DOX file needed.
- `cheater-attachments.js` - Attachment upload/delete side panel with
  drag-and-drop, multipart `.txt`/`.md` uploads, backend-aligned 1 MiB and
  25,000-character validation, and 5-second undo. No child DOX file needed.
- `calculator.js` implements the Calculator app, a three-mode calculator
  (standard, scientific, programmer) with expression tokenizer/parser, context
  menu for clipboard operations, and window cleanup. Loaded lazily by
  `module-loader.js` as a standalone app. Exposes `window.CalculatorApp`.
  The programmer section starts hidden; a compact viewport or narrow calculator
  window uses a native mode selector with complete translated option names.
  Wider windows keep one-line mode tabs with an explicit active state. Short
  windows collapse the history and programmer readouts, while the keypad keeps
  a scrollable area. Keep the history summary at its intrinsic height so flex
  shrink is absorbed by the keypad instead of clipping the collapsed heading;
  opening history remains bounded by its own scroll area.
  Compact and short workspace bounds include the full raised dock area so it
  cannot cover keys. Viewport clamps may temporarily reduce the registered
  calculator size, then restore it when the workspace grows; session-restored
  custom sizes are kept.
  Verify all three modes and portrait/landscape return in
  `TestDesktopCalculatorLayoutBrowser`.
- The calculator display is live: the result previews the expression while it is
  typed, an unfinished expression keeps the last result dimmed instead of showing
  an error, and only `=` reports the translated invalid-expression text
  (`desktop.calc_invalid_expression`). `CE` clears the entry that is being typed
  (the trailing number, otherwise the trailing operator), `C` clears everything,
  and the sign toggle negates the number that is being typed instead of
  wrapping the expression. Switching the mode or the number base carries the
  current value over instead of dropping it; in the programmer mode the digits
  the current base cannot hold are disabled. A finished calculation lands in the
  history, a history entry restores its result, and the display has a copy button
  that always reports its outcome, even when a clipboard write never settles.
  Every new string is a `desktop.calc_*` key in all sixteen locales.
  Verify `TestDesktopCalculatorUXBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`) and
  `TestDesktopCalculatorUXKeysAreTranslated`.
  Keep `.vd-calc-display` and `.vd-calc-result` heights independent of `--calc-result-scale`
  and `.error` (and bound horizontal flex/grid tracks with `minmax(0, 1fr)` / `min-width: 0`)
  so long inputs, errors and programmer readouts never resize keypad buttons.
  Display optical math keycap glyphs through `CALCULATOR_KEY_GLYPHS` while keeping ASCII
  `keySets` and `data-key` values intact; highlight trailing operators with `.op-active`,
  keep programmer base readout rows (`[data-prog-row]`) clickable and synced with the base
  selector, and reflect expression overflow/error state through `.has-overflow` and `.has-error`.
- `builtin://icons` and `builtin://fonts` share the lazy `appearance.js` module and `desktop-app-appearance.css`. The launcher ID may be aliased. Keep selection, filters, sample and cancellation per window. Use the shared Desktop file picker, private appearance endpoint and ordered settings writer. Catalog previews are local. Only explicit installation fetches upstream resources. Preserve both context menus, alias search and paging, editable font samples, read-only previews, confirmation before removal and the narrow-window selector.
- Refresh the app picker when the registry changes, keeping a valid target. Load private font samples only for visible rows and the selected preview. Disconnect the observer on redraw and disposal. Verify `TestDesktopAppearance*` with the browser smoke opt-in.
- Settings icon themes include Tela, Candy, Fluent and Buuf plus installed sets from bootstrap. The font selector uses the same library. Tela and Fluent each persist their own folder color. The picker reads generated manifest palettes, with backend parity enforced by `TestDesktopAdditionalIconAssets`. Serialize settings saves so fast selections keep their order. Failed saves restore the previous state. Theme/color/scheme changes update open decorative icons without replacing controls or focus.
- `settings.js` implements the Settings app, a virtual desktop configuration
  panel with sidebar navigation, search scoped to the active category, hamburger menu on mobile,
  and full desktop shell re-render on changes (icons, widgets, start menu,
  start button). A closed mobile sidebar is hidden from rendering and keyboard
  focus; translating it beyond the window is insufficient. Its open state is
  announced by the hamburger, and Escape closes the mobile sidebar and restores
  focus to its toggle. Position the mobile sidebar and backdrop within the app
  content so the window titlebar cannot cover the first category. Opening the
  sidebar focuses the first visible and enabled category, skipping hidden catalog
  entries. Reduced motion must not defer visibility on the navigation list
  while focus enters the sidebar. On narrowing, preserve focus inside the
  sidebar until the viewport listener transfers it to the toggle. Verify
  repeated width changes with `TestDesktopSettingsMobileSidebarBrowser` and the real shell path with
  `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SETTINGS_SIDEBAR_FOCUS=1 go test -p 2 -count=1 ./ui -run '^TestDesktopAuroraBrowser$'`.
  Loaded lazily
  by `module-loader.js`. Exposes
  `window.SettingsApp`. Descriptors come from `core/settings-catalog-runtime.js`, also used by shell
  search. A `{category, settingKey}` launch focuses the exact setting row.
  Writes use the shell's serialized `saveDesktopPreference`; read-only controls
  remain disabled. Default-app choices use the same candidates as Open With,
  show unavailable stored mappings and support explicit reset. The shared
  calculator parser lives in `shared/calculator-expression.js` and is reused by
  Calculator and shell search; preserve scientific mode semantics when changing it.
  Search shows its current category, live match count and a reset action while
  leaving category navigation available. Keep search feedback translated in
  all 16 locales. Info and editable rows share inset spacing; bounded
  control columns must not let long provider/model names squeeze their labels.
  Keep full workspace paths wrappable and Info values at normal text weight.
  The theme picker is a card grid (`renderDesktopThemes`, `data-desktop-theme`)
  built from the `DESKTOP_THEMES` registry. A pick atomically saves the theme,
  matching icon family, wallpaper for all spaces (clearing per-space overrides),
  enabled theme cursors and matching sound bank in one settings PUT. Sound and
  motion master switches remain unchanged. A failed save preserves the complete
  previous selection. Later individual customizations survive reloads.
  Verify `TestDesktopExperienceThemeAtomicSelectionBrowser`.
  The Appearance and Sound galleries use separate native select and audition buttons.
  Keep previews available read-only, let arrows move focus without saving, and stop
  playback on Escape, collapse, navigation and disposal. A volume-only save updates
  the range in place. Verify `TestDesktopPresetGalleriesBrowser` in wide and compact layouts.
  The light/dark row (`appearance.fruity_mode`)
  shows only for themes with `schemeSetting`, and the accent row only for
  `accent: 'user'`. Verify `TestDesktopThemeSweepBrowser`.
- `camera.js` implements the Camera app (device webcam): photo mode with
  optional self-timer countdown, mirror toggle and rule-of-thirds grid, and
  MediaRecorder-based video mode with a centered REC badge. Live video, photo
  preview and clip preview stack absolutely inside the viewport (never in-flow
  flex siblings — that squeezed each into one half); the `[hidden]` guard in
  `camera.css` must keep beating author display rules. Photo previews offer
  retake/save (`Pictures`)/download/clipboard-copy/send-to-agent and opening in
  Pixel; clip previews offer retake/save (`Videos`)/download and Video Studio
  handoff (see Camera above). Narrow action rows wrap controls and labels while
  retaining 44px targets. A session-only recents strip (max 12, data-URL thumbnails)
  re-opens captures. Camera network access is limited to `/api/desktop/upload`
  and `/api/desktop/chat/stream`; preview state does not persist across windows.
  Disable capture, recording shortcuts and context-menu capture until the live
  video track has a current frame; keep the error and retry path reachable.
  Starting video recording always requires an explicit capture action.
  `dispose()` must stop tracks, cancel countdown/record clocks, stop the recorder
  (discarding the clip), revoke the clip object URL and detach `devicechange`.
  Exposes `window.CameraApp { render, dispose }`.
- `module-loader.js` loads `camera-creative.js` before `camera.js`. The creative
  module owns the photo-only options panel (five looks, five zoom steps,
  `auto`/`1:1`/`4:3`/`16:9` framing), the crop mask and the recording pause
  button. Its DOM-free `sourceRect(video, viewport, ratio, zoom)` mirrors
  `object-fit: cover`: the mask, the CSS zoom transform and the captured canvas
  all use the same source rectangle, so a photo shows exactly what the live
  view framed. `capture()` bakes the look through `CanvasRenderingContext2D.filter`.
  Looks are disabled with a translated reason when canvas filters are missing;
  pause is disabled with a translated reason when MediaRecorder lacks
  `pause()`/`resume()`. Paused time stays out of the REC clock and the badge
  switches to the paused label. Controls are session-only, close on video mode,
  preview and outside clicks, and disconnect their `ResizeObserver` on dispose.
  Without `window.CameraCreative` the app falls back to full-frame, unfiltered
  captures, so Node and browser fixtures loading `camera.js` alone keep working.
  The error banner offers a retry button and toggles expose `aria-pressed`.
- Visible strings use `desktop.camera_*` keys in all sixteen
  `ui/lang/desktop/*.json` locales. Verify `go test ./ui -run 'DesktopCamera'`,
  `npm run test:camera` (also chained into `test:ui-regressions`) and the
  `apps/camera.js` case of `scripts/test-desktop-email-adapters.mjs`. No child
  DOX file needed.
- `network-cameras.js` implements the Network Cameras app with a bounded
  snapshot grid, one selected live viewer, an optional four-stream live grid,
  administrator-only ONVIF/manual setup and stream management, and cleanup on
  minimize or close. It must use AuraGo viewer/thumbnail APIs only, must never
  receive or persist camera credentials, and stores only non-sensitive grid
  mode, selected-stream and non-sensitive main/substream role preferences. Loaded lazily by `module-loader.js` and
  exposes `window.NetworkCamerasApp { render, dispose, open }`. `network-cameras-media.js`
  owns shared media settings, role switching, diagnostics, incremental telemetry
  and deliberate push-to-talk. Load it before the app. Visible windows poll state
  every 5 seconds with at most one request; unchanged structures retain iframes,
  inputs and modal state. An unavailable API suppresses thumbnails, live frames
  and talk while preserving management and detection history. After 15 seconds
  of pending media, show the next status check and mark the stream offline.
  Resume ready frames in place without restarting capture. Revisions reload
  only that camera. Hold/release,
  pointer cancellation, blur, hiding and disposal stop microphone tracks, peer,
  heartbeat and the identity-bound server lease. Never start the microphone on a
  status update. Verify `TestDesktopNetworkCamerasMediaBrowser` in Standard/Fruity. An empty visible-ID
  set means no thumbnail requests; the no-`IntersectionObserver` fallback must
  explicitly mark all cards visible, and focus mode must stop grid polling.
  HTTP 202 mutation responses are saved partial successes: close the dialog,
  refresh state, and show the localized reconciliation warning. True save
  failures keep retryable manual sources and setup tokens in window memory.
  The third mode `detections` and the manage modal's Person detection tab are
  delegated to `window.NetworkCamerasDetection` (section "Network Cameras
  person detection"). Toasts go through `notify(state, message, type)`:
  `ctx.notify` needs `{title, message, type}`, never a bare string.
- `noisemaker.js` — Noisemaker shell (`window.NoisemakerApp = { render, dispose }`):
  workbench layout (create pane | splitter | library, player bar), prefs in
  `aurago.desktop.noisemaker.prefs`, API calls to `/api/desktop/noisemaker/*`
  (state, enhance, generate, tracks, PATCH/DELETE tracks/{id}), window +
  context menus, compact mode (< 860 px). Loads after the four sub-modules
  below (see `module-loader.js`). The shell is the only module that talks to
  the network; it must call only `/api/desktop/noisemaker/*` and never
  receives provider credentials. Give each deliberate submission a fresh
  128-bit hexadecimal `X-AuraGo-Generation-ID`. Never auto-retry a generation.
  Cancel only the active generation request when the user stops a song.
  Capability gating (music disabled, no LLM,
  no cover AI, lyrics unsupported) is driven by `/api/desktop/noisemaker/state`;
  a disabled integration renders the onboarding card instead of the workbench.
  A failed state request renders a retryable connection error, never setup;
  background refresh failures preserve the current capabilities and workbench.
  Tracks are server-paginated (`limit`/`offset`/`q`/`favorites=1`, newest
  first); favorites are the `favorite` media tag toggled via PATCH. HTTP 200
  `{status:error}` track pages throw and leave the current list in place; toasts
  use the server message or `desktop.noisemaker_error_unknown` (never on
  `AbortError`). `needmore` runs `continueQueue`: enqueue remaining loaded
  tracks via `queueHas` (library order), else wait for a library load that is
  already running (`tracksInFlight`) and re-check, else fetch the next page;
  `cancelPendingAutoplay` only when nothing more can arrive. Toasts go through
  the shell's `toast()` helper, which builds the `{ title, message, type,
  appId }` payload `showDesktopNotification` expects. Compact windows (`is-compact`, < 860 px) apply the same narrow
  player, list-row and Now-Playing rules as the 720 px viewport fallback.
  In grid view keep all available card actions visible and inside each card.
  Wrap the instrumental tag independently. Verify the card and list layouts
  with `TestDesktopNoisemakerAuditBrowser`.
  Volume `change` events still save prefs; the menubar rebuilds only when
  shuffle, repeat, visualizer or muted change. Visible UI strings use
  `desktop.noisemaker_*` keys plus `desktop.app_noisemaker` in all
  `ui/lang/desktop/*.json` files.
- `noisemaker-menus.js` — `window.NoisemakerMenus = { windowMenus(m),
  trackContextItems(m, track), libraryContextItems(m), withCheckIcons }`;
  pure builders over a model `{ t, tFull, readonly, s, actions }`.
  `t(key, params, fallback)` expects full keys (`desktop.noisemaker_*`),
  `tFull` is an alias; all five modules pass full keys so the static i18n key
  lint covers them.
- `noisemaker-library.js` — `window.NoisemakerLibrary = { create(deps),
  formatDuration, formatDate }`; grid/list views, favorites filter, search,
  multi-select, load-more; emits `play, enqueue, favorite, delete, template,
  download, contextmenu, create, loadmore, search, filter, view, selection`.
- `noisemaker-player.js` — `window.NoisemakerPlayer = { create(deps) }`; single
  `<audio>`, queue with shuffle/repeat/autoplay, Web-Audio visualizer,
  Now-Playing view; exposes `queueHas` and `cancelPendingAutoplay`;
  `pendingAutoplay` clears on play/setQueue/clearQueue/stopAudio. Volume slider
  `input` updates audio/UI only; `change` and mute emit prefs. Visualizer
  availability is queryable at mount; Now Playing shares `.is-viz-off`.
  Emits `state, change, favorite, delete, template, download, expand,
  needmore, error, visualizer-unavailable`.
- `noisemaker-create.js` — `window.NoisemakerCreate = { create(deps), PRESETS }`;
  Simple/Custom modes, genre presets, AI enhance, local music controls,
  progress + result card; the root carries the current mode as
  `data-nm-create-mode`; the segment buttons carry
  `data-nm-mode="simple|custom"`. Emits `generate, change, mode, play-result,
  show-in-library, new-song`.
  Read-only mode blocks generation and enhancement at both UI and action entry
  points. Validate retained local controls in both modes; show the cover toggle
  in both modes and required lyrics when the local model has no language model.
  Flash requires lyrics or instrumental and 10–120 seconds even before the
  first profile exists. Show duration in both modes for Flash. Start with
  30 seconds and preserve explicit edits on refresh and mode changes. Show
  local song duration and compute limit under Create or in active progress,
  never the cloud estimate. A recovered completed song is a normal success.
  Allow demand start in standby. Keep the visible
  [ACE Music](https://acemusic.ai) link in the header for Flash generation and
  playback, including compact mode. Verify `TestLocalMusicNoisemakerBrowser`.
  Enhancement results may only replace the unchanged field of the latest
  request. Only the dice action may use a labelled, undoable local idea
  after `ai_failed`, `ai_timeout` or `ai_unreadable`. Preserve the chosen style.
  Never substitute on cancellation, permission or budget errors, or submit
  the idea for music generation. `TestDesktopNoisemakerAuditBrowser` covers these flows and compact
  list geometry in Standard and Fruity themes.
- `editor-filemenu.js` implements `renderFiles`, file management helpers and the inline text
  editor with window menus (file, edit, agent, help). Fallback file-list
  empty-state load failures use `desktop.load_failed`. Bundled in the
  main shell bundle (`desktopMainParts` in `build-ui-bundles.js`) because
  it is referenced directly by the desktop foundation runtime.
  Failed text-file loads retain Retry/New/Open and block editing/saving the
  unloaded document. A 404 starts an empty buffer only for explicit creation;
  restored/opened files keep load intent through both shell entry points.
  Clear their persisted path only on confirmed 404s, retaining temporary failures
  for Retry. Verify `TestDesktopFileLoadRecoveryBrowser`.
  The native text editor keeps its active path visible and uses the translated
  app name plus path as the textarea's accessible name. New and Save As stay
  available in the file menu and toolbar after loading; Save As honors the picker
  overwrite decision and writes with the target file's version or create-only
  precondition. New, Open and close must preserve the dirty guard and refuse a
  replacement while a save or Save As picker is in flight. Verify the same browser
  test for source preservation, conflict rejection, cancel/save choices, late
  save completion and returning focus to the Save As button after cancellation.
  Keep focus if it moved elsewhere while the picker was open.
- `planning-gallery-music.js` - Planner/todo, gallery and Webamp music.
  Bundled in the main shell. The date field shows the civil day and omits
  an unchanged `due_date`. Loads keep a generation and refresh every 60
  seconds while the window is visible. Read-only mode disables edits and
  shows `desktop.todo_readonly`. An empty filter uses `desktop.todo_empty`.
  The three columns stack on the todo frame's inline size, not the viewport.
  Mutation errors use `desktop.request_failed`. Todo and Gallery empty-state
  load failures use `desktop.load_failed`. Webamp unsupported-browser errors
  use `desktop.winamp_unsupported`; launcher `notifyError` maps the
  English sentinel and reuses `desktop.load_failed` for other
  load failures. Webamp starts in its built-in double-size mode when
  `webampHasRoomForDoubleSize()` finds at least 640x640 px in
  `vd-window-layer`; cramped desktops keep the classic 275 px size, and
  Webamp's own menu can still toggle the mode. `openApp('music-player')`
  loads the player styles through the app loader before starting the standalone
  player. `webamp-keyboard.js` binds names, focus and keyboard actions to
  the portal's controls, including all three main sliders. Dispose the player
  after its own close event so a second start has one portal and fresh bindings.
  Mirror expansion of its separate menu portal for clicks and keyboard
  navigation. Escape must return focus to the menu button.
  Keep the Webamp skin and vendored library unchanged. The separate
  launcher retains direct playback controls and help, with folder actions
  in the window menu. Verify `TestDesktopAuroraBrowser`,
  `TestDesktopMusicPlayerUsesLocalWebamp` and
  `TestDesktopMusicPlayerAccessibleControlsBrowser`. No child DOX file needed.
- The todo window stays readable while it refreshes: a reload restores the
  focused field, the caret inside it and the checklist item the user was
  typing in. The detail form marks itself as changed
  (`desktop.todo_unsaved_changes`) as soon as a field differs from the stored
  task, and Escape returns the form to the stored values. Ctrl/Cmd+S saves the
  open task, Escape clears the search or leaves the list, and the arrow keys
  walk the task list. The sidebar shows how many tasks each filter holds, the
  list shows how many are visible, and the search narrows by title and
  description.
- Every todo request reports itself in the pane (`desktop.todo_saved`,
  `desktop.todo_created`, `desktop.todo_completed`, `desktop.todo_reopened`,
  `desktop.todo_deleted`, `desktop.todo_failed`) instead of only in a desktop
  toast. An empty list explains itself (`desktop.todo_empty_title`,
  `desktop.todo_empty_hint`, `desktop.todo_no_results`,
  `desktop.todo_clear_search`, `desktop.todo_select_hint`,
  `desktop.todo_checklist_empty`), and the state, the reminder, the due day and
  the overdue warning travel as chips whose tone mixes the theme text, so they
  stay readable on the light and on the dark surface of every theme. Keep all
  `desktop.todo_*` keys in every `ui/lang/desktop/*.json`. Verify
  `go test ./ui -run TestDesktopTodo -count=1`.
- Give the quick-add title its own row at Todo pane widths up to 460 px.
- The todo window reads calm: every filter carries a glyph, every chip and the
  priority carry a dot, the priority sits with the other facts of the task
  instead of in the corner, the progress is a thin measure beside its number
  and an overdue task carries a red edge rather than a red card. A finished task
  is struck through. The search field clears itself through a button of the app
  and through Escape, and the reading position of the list and of the open task
  survives the rebuild that every load causes. The dangerous action waits on the
  far side of the action row and only colours itself when the pointer aims at
  it. Verify `TestDesktopTodoBrowser` and
  `TestDesktopTodoPolishCarriesGlyphsAndKeepsTheReadingPosition`.
- `quickconnect-launchpad-chat.js` - Quick Connect (`renderQuickConnect`
  device list and session chrome), store/launchpad and generated-app
  host. The synthetic AuraGo host card uses `desktop.qc_aurago_host` and
  `desktop.qc_aurago_host_description`; device-list empty-state load
  failures use `desktop.load_failed`. Store terminal-preview load
  failures use `desktop.store_terminal_load_failed`. Generated-app
  host empty-state, store container-app frame errors, start toasts,
  and external-open notifications use `desktop.load_failed`. Bundled
  in the main shell. Launchpad loads the full link list and applies category
  and text filters together; distinguish a truly empty collection from no
  matches, and let the reset control clear both filters and return focus to
  search. Keep both states and reset text translated in all 16 locales. Verify
  `TestDesktopLaunchpadEmptyStateBrowser` and
  `TestDesktopLaunchpadEmptyStateLocaleCoverage`. No child DOX file needed.
  Keep Node-RED's fixed-width header reachable by scrolling its existing
  sandboxed frame in the host, with keyboard buttons below 600 px. Verify
  `TestDesktopNodeREDNarrowWindowBrowser` after rebuilding the main bundle.
- `store-terminal-preview.js` - CommandCode console-plus-preview
  host. CommandCode stays visible above an initially hidden shell drawer.
  Terminal toggles reuse its live sessions; Plus adds a shell in the same
  container working directory (`/workspace`). Only tab close, explicit restart
  and window disposal close shell sockets. Clipboard, focus and status remain
  session-scoped; hiding restores CommandCode focus. Keep all 16 locale labels,
  narrow-window layout and `TestDesktopStoreTerminalDrawerBrowser` aligned.
  Frame empty-state and start-toast failures reuse
  `desktop.load_failed`. Stylesheet and script loads wrap
  AuraLazyAssets and fallback `onerror` with
  `desktop.store_terminal_load_failed` so the asset URL does not
  leak. Loaded lazily. Exposes
  `window.StoreTerminalPreviewApp`. No child DOX file needed.
- `sheets.js` - Native workbook host and lifecycle. Exposes
  `window.SheetsApp`. No child DOX file needed.
- `sheets-data.js` - Typed localized inputs, CSV preview/import, templates and
  native locale supplementation. Exposes `window.SheetsData`.
- `sheets-panels.js` - Format/data/chart/AI/search/navigation/print panels.
  Exposes `window.SheetsPanels`.
- `sheets-charts.js` - Chart.js overlay, sheet anchoring and undoable chart
  operations. Exposes `window.SheetsCharts`.
- System World (`sysworld*.js`, about 170 modules in `ui/js/desktop/apps/`): the module-by-module
  description is in the "System World (`sysworld*.js`, desktop app `system-world`)" section of this file.
  Each file is described once there. Nothing needs a child DOX file.
- `openscad-editor.js` - CodeMirror editor integration for SCAD source: the
  editor shell with find bar and status bar (cursor position, selection, line
  and issue counts, undo/redo, comment toggle, word wrap, font size), line
  decorations plus a gutter marker and hover tooltip for compiler issues,
  code folding, completion, a `textarea` fallback with Tab and comment support,
  and `revealLine(line)` for jumping to an issue. Ctrl/Cmd+Enter is swallowed so
  the app's render shortcut never inserts a blank line. Exposes
  `window.OpenSCADEditor { create, parse, revealLine }`. The `parse` function
  extracts line-numbered errors from OpenSCAD stderr output. No child DOX
  file needed.
- `openscad-language.js` - OpenSCAD language support for that editor, loaded
  before it: a streaming tokenizer (keywords, built-ins, special variables,
  strings, numbers, comments, operators), token decorations that reuse the
  app's `.tok-*` palette, completion data with snippets plus document symbols
  scanned from the model, and brace-block folding. It never imports CodeMirror
  itself; the editor hands it the loaded bundle. Exposes
  `window.OpenSCADLanguage { create, completionSource, collectSymbols,
  findFold }`. No child DOX file needed.
- `openscad-defines.js` - Parametric define slider panel: parses name=value
  pairs, renders numeric values as range sliders (with negative-value support)
  plus number inputs, text values as plain inputs, and per-row reset/remove
  buttons with an add-define control. Exposes
  `window.OpenSCADDefines { parse, render, toText }`. No child DOX file needed.
- `homepage-studio.js`, its preview, sites, history, designs, annotate,
  newpage, blocks, canvas, inspector, workspace, templates, gallery, publish and builder modules - Homepage Studio
  workbench: assistant chat with suggestion chips, preview-first viewport
  with device switcher and fullscreen, Sites inspector (drift badges,
  deployments, reconcile) and History inspector (search/filter/pagination,
  shell-dialog deletes). URL validation and the iframe sandbox contract stay
  pinned in `homepage-studio.js`. Local webhost name fallback uses
  `homepage_studio.default_name`; chat-stream failures and the
  missing parser throw reuse `desktop.chat_request_failed`. Exposes `window.HomepageStudioApp` plus
  `HomepageStudioPreview`/`HomepageStudioSites`/`HomepageStudioHistory`
  factories. No child DOX file needed.
- `log-viewer-filters.js` / `log-viewer-views.js` / `log-viewer.js` - Log
  Viewer: collapsible file sidebar with filter/sort, virtualized tail list
  with inline attribute tokens and search highlighting, level/solo/regex/issue
  filters, persistent alert banner, detail inspector drawer with surrounding
  context, status bar, dedicated per-window `EventSource` to
  `/api/desktop/logs/stream`, and readonly-gated download. Exposes
  `window.LogViewerFilters`, `window.LogViewerViews`, then
  `window.LogViewerApp`. No child DOX file needed.
- `mailer*.js` - Mailer: mail client with rail, message list, reader and
  composer. `mailer.js` is the shell and the only entry point
  (`window.MailerApp = { render, dispose }`); every other file attaches one
  `window.Mailer*` object and loads before it. The rules above ("Mailer
  ownership") say which file owns what. Styles live in
  `css/desktop-app-mailer*.css` and resolve `--mail-*` from the `--vd-theme-*`
  bridge; the reader is an overlay pane below 719 px and the layout stays
  container driven. Sticker drafts keep their `cid:` contract. No child DOX
  file needed.
- `noisemaker-menus.js` - Noisemaker window/context menu builders. Exposes
  `window.NoisemakerMenus`; pure builders over `{ t, tFull, readonly, s,
  actions }`. Loads before `noisemaker.js`. No child DOX file needed.
- `noisemaker-library.js` - Noisemaker library grid/list, favorites, search,
  multi-select and pagination. Exposes
  `window.NoisemakerLibrary { create, formatDuration, formatDate }`. No child
  DOX file needed.
- `noisemaker-player.js` - Noisemaker player bar, queue, visualizer and Now
  Playing view. Exposes `window.NoisemakerPlayer { create }`. No child DOX
  file needed.
- `noisemaker-create.js` - Noisemaker song creation (Simple/Custom modes,
  presets, ACE-Step controls). Exposes
  `window.NoisemakerCreate { create, PRESETS }`. No child DOX file needed.
- `noisemaker.js` - Noisemaker workbench shell orchestrating create pane,
  library and player. Exposes `window.NoisemakerApp { render, dispose }`;
  loads after the four sub-modules. No child DOX file needed.
- `sip-phone.js` - Phone app entry (lazy, loaded last): instances, events,
  keyboard, contacts loading, key tones and the missed badge. Exposes
  `window.SipPhoneApp { render, dispose, open }`. No child DOX file needed.
- `sip-phone-view.js` - Phone app skeleton and the rendering of the dial pad,
  favourites, recents, contacts, settings sheet, menus and toast (lazy). Regions
  are patched in place so scroll and focus survive. Exposes
  `window.SipPhoneView`. No child DOX file needed.
- `sip-phone-call.js` - Call pane (lazy): the phases `out`, `incoming`,
  `active`, `ended` and `failed`, the trace of a finished call, the audio panel,
  the portrait flight, the microphone test in the sheet and the animation loop.
  Exposes `window.SipPhoneCall`. Styling for all of it:
  `ui/css/desktop-app-sip-phone.css`. No child DOX file needed.
- `sip-phone-people.js` (core, main bundle) - Pure data without DOM: number
  equality (`sameNumber`, `digits`), people from contacts and favourites,
  matching by name, T9 and number, call grouping and durations. Exposes
  `window.SipPhonePeople`; it can be evaluated alone in Node.
- `sip-phone-look.js` (core, main bundle) - Icons, avatar, hues, theme reading
  (`theme(el)` sets `data-sip-light`), the aura (`SipPhoneLook.Aura`) and the
  wash behind a call. Exposes `window.SipPhoneLook`; it can be evaluated alone
  in Node.
- `sip-phone-chrome.js` (core, main bundle) - Fragment with the incoming card
  and the taskbar pill (`showSIPPhoneIncomingNotice`,
  `removeSIPPhoneIncomingNotice`, `renderSIPPhoneShellChrome`). No global. Shell
  CSS: `ui/css/desktop-sip-phone-shell.css`.
- `sip-phone-audio.js` (core, main bundle) - Fragment with the levels (gate
  0.004), the trace sampling (100 ms, 36 000 samples), the microphone test, the
  test tone and the call tones (incoming 660 Hz and 880 Hz every 1.8 s, outgoing
  425 Hz every 5 s). No global.
- `sip-phone-runtime.js` (core, main bundle) - Call state, SIP events, media,
  devices, last call and the trace. Exposes `window.SipPhoneRuntime`.
- `sip-phone-gadget-runtime.js` (core, main bundle) - Floating phone gadget:
  mounts `sip-phone.js` windowless into an unscaled 360 px machined handset body
  (with perforated earpiece grille, proximity lens dot and decorative side keys)
  on the draggable layer `#vd-sip-phone-gadget` inside `#vd-workspace` (instance
  id `sip-phone-gadget`). Grab handle `.vd-sip-gadget-grab`; drag surfaces are
  the handle, the header and the body padding; the menu offers open in window,
  always on top and remove from desktop. Settings keys `phone_gadget.*`
  (defaults in `desktop-foundation.js`, toggle in the Settings app). Body CSS is
  in `ui/css/desktop-sip-phone-shell.css` (shell bundle), the app CSS in
  `ui/css/desktop-app-sip-phone.css`. Exposes `window.SipPhoneGadget { init,
  sync, focus, blur }`. Inside the gadget the app's own `.sip-earpiece` is
  hidden and texts wrap inside the phone box (`overflow-wrap`). No child DOX
  file needed.
- `zipper.js` - Archive browser for ZIP, tar, tar.gz, tar.bz2, tar.xz,
  tar.zst and single-file compression, plus 7-Zip-style and Linux filesystem
  images when the host has a userspace reader. List/create/extract, desktop
  and host file drops, breadcrumb navigation. Creation stays ZIP unless the
  name ends in `.tar`, `.tar.gz`, `.tgz`, `.tar.xz`, `.txz`, `.tar.zst` or
  `.tzst`. Other suffixes, including `.7z` and `.img`, are saved as `.zip`.
  Double-click, Enter, or File → Open preview a member without
  extracting the whole archive. Images, text, audio, and video render in an
  in-app overlay from `GET /api/desktop/archive/entry`. PDF, Markdown, and
  Office files open Viewer with `{ path, archiveEntry, forceNew: true }`; STL
  opens Viewer 3D the same way. Executables and other blocked types stay
  closed. Symlinks in filesystem images stay in the list
  (`zipper.skipped_links`) and are not extracted. Visible strings use
  `zipper.*` in all 16 `ui/lang/desktop/*.json` files. The open-dialog filter
  uses `desktop.file_dialog_zip`. Only show direct children in the current
  directory. Preserve empty folders during ZIP and TAR creation, listing and extraction.
  Count files and folders across the archive, including implicit parent folders.
  Use `desktop.fm.items_one` for one item. Only files contribute to byte totals.
  Use `desktop.fm.empty_folder` inside empty directories and
  `zipper.empty_archive` for an empty archive root. With no archive open, explain the empty
  state once beside the open action. Reserve the toolbar for the path and
  the footer for progress or results. Both extraction commands open the picker and
  continue the requested extraction after its listing loads successfully.
  Cancelling or failing to load leaves the workspace unchanged; stale list
  responses cannot replace a newer archive. `desktopIsArchiveFile`,
  `fileManagerIsArchive` and `isOpenableArchive` share one extension pattern;
  bookshelf formats still win. `ui/img/zipper-logo.webp` is a transparent
  ImageGen logo loaded through the versioned asset helper. Ask about archive replacements
  through the versioned write conflict only. Open the returned copy path and refresh matching
  local File Manager views after packing or extraction. Cancellation keeps the previous status.
  Verify `TestDesktopZipperExtractWithoutArchiveBrowser`. `ui/css/zipper.css`
  centers it behind the independently scrolling archive list, below the header
  and empty message. It dims when entries are visible. Keep the image
  decorative and pointer-transparent.
  Exposes `window.ZipperApp`. No child DOX file needed.
- `viewer.js` / `viewer-3d.js` - Viewer and STL viewer accept optional
  `archiveEntry` with the zip `path` and `forceNew: true`. Archive members
  load from `/api/desktop/viewer/content?path=&entry=` or
  `/api/desktop/archive/entry`; Viewer hides Edit for archive members.
  Missing markdown-it shows `viewer.error` only. Viewer 3D missing
  STLLoader throws and maps `viewer.error`. Missing print-frame
  errors throw `desktop.print_failed`; the print catch still
  prefixes `viewer.error`. The Viewer window also opens browser-renderable
  stills (`png`, `jpg`, `jpeg`, `gif`, `webp`, `bmp`, `svg`, `ico`, `avif`)
  with zoom/rotate/flip/copy/download/print and an Edit in Pixel action; the
  desktop, Files and media previews route those images to the Viewer window
  (tiff/tif/ora stay in Pixel, videos stay in the Gallery lightbox).
  The image type reads its path from `currentPath` (the window's own path) for
  the inline download URL and for the Edit in Pixel action; the file name in
  the toolbar is `data-viewer-title` and carries the pixel size after load.
  Verify `TestDesktopViewerImagePathContract` and
  `TestDesktopViewerImageBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`).
  No child DOX file needed.
- `teevee.js` - IPTV player; `teevee-catalog.js` owns catalog loading,
  stream identities, search and display labels. Catalog HTTP throws the
  sentinel `iptv-org HTTP` without a status. `fetchJSON` must
  not call `t()`. `loadCatalog` shows `desktop.teevee_catalog_error`.
  Loaded lazily after `teevee-crt.js`, `teevee-catalog.js` (`window.AuraTeeVeeCatalog`),
  `teevee-playback.js` and `fritz-tv.js`. Exposes `window.TeeVeeApp`. The real-shell
  `TestDesktopTeeVeeBrowser` covers video, HLS/AES, origin fallback, controls and
  lifecycle; opt in with `AURAGO_RUN_BROWSER_SMOKE=1`. No child DOX file needed.
- Load the Game Maker Studio projects, conversation, events, viewport, dialogs
  and jobs modules before the shell. They share `GameMakerStudioParts`. Invalidate
  the current view on project switch or deletion. Drop stale results, including
  errors, even after reopening the same project. Resume events from the project
  cursor and prepend older messages without moving the reading position.
- `game-maker-studio.js` - Game Maker Studio shell. The shell hosts
  `[data-gm-job-feed]` directly under `[data-gm-steps]`, outside both panes.
  `GameMakerStudioActivity` paints the phase, the shared elapsed time and the
  last eight public events, and hides the feed while `.gm-build-terminal` is
  connected. Assets and Export stay visible buttons. Sources, Knowledge,
  Revisions, Code Studio, Rename and Delete live only in `.gm-more`, which
  stays visible at every width. Knowledge is enabled only when a project is
  open and `window.AuraGoLearnings` exists. The sources item stays enabled.
  Export stays disabled until the open project has a revision. Missing
  skills/revisions modals throw `game_maker.modules_load_failed`
  via `state.context.t(key)`. Exposes `window.GameMakerStudioApp`.
  Its independent Agent view has an explicit, height-bounded grid row;
  status text and thumbnails must not squeeze the live game into a narrow band.
  Verify capture retention/disposal with `TestGameMakerAgentCaptureBrowser`
  and local, channel-bound diagnostics with `TestGameMakerDiagnosticFramesBrowser`.
  The diagnostics header exposes `[data-gm-fix-diagnostics]`
  (`data-gm-action="fix_diagnostics"`, localized via `game_maker.fix_diagnostics`
  and `game_maker.fix_diagnostics_prompt`) only while `error`/`runtime`
  diagnostics exist; it respects edit/job locks, keeps `<details>` open on
  click and keeps textarea drafts. Send the fixed repair prompt and at most
  20 distinct build/runtime messages in `preview_diagnostics` within the 256 KiB
  encoded job limit. Localize API errors separately. Verify with
  `TestGameMakerDiagnosticsFixActionBrowser`.
  `scripts/test-ui-regressions.mjs` covers the three-image limit, build-scoped
  diagnostic reset, bounded local feedback, explicit change requests and optional
  asset/model selections. Interactive reload keeps build diagnostics and Agent
  view images; a new build or project resets diagnostics. Readiness accepts HTML
  without a canvas and never reports a gameplay/visual acceptance verdict.
  Replay and live job events may replace the current job only with a newer
  queued job; old terminal/preview events cannot finish a newer job. Project-only
  revision events stay valid. Verify `scripts/test-ui-regressions.mjs`.
  Every library entry carries its own `.gm-project-delete` control: a game is
  deleted from the list without opening it first, and the toolbar entry keeps
  deleting the open project. Both follow `capabilities.allow_delete`; a
  missing grant disables them with `game_maker.delete_notice` (the delete
  grant, never the read-only notice), and a finished deletion reports
  `game_maker.deleted_notice`. The control keeps the studio button frame but
  resets its padding, otherwise the generic studio button padding pushes the
  icon against the border. Verify `TestGameMakerLibraryDeleteBrowser`.
  No child DOX file needed.
- `pixel*.js`, `pixel-lib-*.js` (incl. `pixel-worker.js`) - Pixel image editor, structure in `## Pixel`:
  shell and core, the DOM-free libraries (filters, generators, cutout, inpaint), the worker, and the feature
  modules for layers, selections, brush and retouch, transform, filters, generators, cutout, intelligence
  (command palette, content-aware fill, colour panel) and OpenRaster projects. The open-dialog filter uses
  `desktop.file_dialog_images`. Save-dialog filters use `desktop.file_dialog_png`, `desktop.file_dialog_jpeg`
  and `desktop.file_dialog_ora`. Image-decode failures throw `pixel.error_load`. Exposes `window.PixelApp`.
  No child DOX file needed.
- `terminal.js` - Standalone workspace terminal and Retro-Net dialer. Exactly
  one live socket per window: the shell (`/api/code-studio/terminal`) **or** a
  Retro-Net session (`/api/desktop/retronet/connect?entry=<id>&cols&rows`, in
  `terminal-retronet-session.js`; never a host or port). With `retronet_enabled`
  (bootstrap, updated by `aurago:desktop-policy`), not read-only and no `path`
  context, it opens on the directory (`terminal-retronet-directory.js`, drawn
  on the alternate screen with auto-wrap off; entry `00` = shell, last entry in
  `aurago.desktop.terminal.retronet.last`); otherwise, and after a directory
  403, it behaves as the plain shell. `Ctrl+]` (never forwarded to a service)
  and the toolbar return to the directory. Opening the directory, a dial or the
  shell calls `resetScreen()` (`term.reset()` plus a queued RIS that shows the
  cursor); a result keeps the session output and only restores the normal
  screen, modes and mouse reporting (`PLAIN_SCREEN`).
  Dialing runs the modem sequence and the optional baud throttle from
  `terminal-modem.js` (`aurago.desktop.terminal.baud`, default off) in parallel
  with the socket and shows `CONNECT` only after both finished; output before
  `CONNECT` is buffered up to the throttle's queue limit
  (`TerminalModem.MAX_QUEUE_BYTES`, 1 MiB), more skips the animation; results print
  the Hayes code plus `desktop.terminal_retronet_result_<reason>` (also the
  browser-only `local_hangup` and `lost`), and keys in the first 400 ms after a
  result are ignored. Screen geometry lives in `terminal-geometry.js`
  (`window.TerminalGeometry`: `MODES`, `create` → `set(mode)`/`mode`/`refit`/`dispose`;
  modes `fit`, `vt`, `bbs`, `c64`; terminal.js switches only through `setGeometry(next)`).
  The directory and the shell use `fit`. Every Retro-Net session gets a pinned classic screen:
  `bbs` entries 80×25, `c64` entries 40×25, Telnet `world` entries and all SSH entries (catalog
  and own) the 80×24 VT screen `vt`. The grid is pinned synchronously, so the session URL
  carries it (the server's first NAWS and SSH PTY size) and no `resize` frame ever follows
  (`TerminalRetroNetSession` has no resize); `onTermResize` sends the shell's grid
  (`{"type":"resize","cols","rows"}`) while the shell socket is open and redraws the
  directory. The shell socket speaks Code Studio's protocol: keystrokes leave as binary
  UTF-8 frames (`ws.send(encoder.encode(data))`) because the server's terminal loop reads
  text frames as control messages only, output arrives as binary frames, `openShell()`
  sends the current grid once the socket opens, and the line-mode fallback's
  `{"type":"line"}` text frame is a control message that is never written to the screen.
  Opening the shell focuses xterm, as the directory does, but only while the window is
  active (`ctx.isActive`), so a policy event never takes the keyboard from another window.
  `bbs` entries use a fixed 80×25 grid with the vendored `Aura VGA` font
  (Px437 IBM VGA 8x16, CC BY-SA 4.0, `ui/fonts/Px437-LICENSE.txt`), `c64`
  entries 40×25 with the vendored `Aura C64` font (C64 Pro Mono by Style,
  `ui/fonts/C64_Pro_Mono-STYLE.woff`, unmodified under its original name,
  licence and hashes in `ui/fonts/C64_Pro_Mono-LICENSE.txt`; the licence allows
  `@font-face` embedding only in software provided to end users free of
  charge, so never link or offer the
  `.woff` as a download); both fonts are credited in `THIRD_PARTY_LIBRARIES.md`.
  Pinned grids set `data-terminal-geometry`, wait for their font (then change
  the size once so xterm measures the loaded font) before the first fit and
  centre the grid with letterbox padding inside a glass border. Retro styles
  give the `.xterm` `clamp(16px, 3%, 30px)`, which CSS resolves against the
  width on every side (the shell keeps it); `vt` and `bbs` use a per-axis
  border instead: `GLASS_X` 2 % of the glass width left and right, `GLASS_Y`
  3 % of its height top and bottom, `GLASS_MIN` 12 px at the least, never more
  than the style's padding and none in modern. It keeps the grid's corners
  inside the glass's rounded corners (an ellipse of 5 % × 7 %) and the CRT's
  1.8 % edge fade. `c64` keeps the style's padding. `bbs` and `c64` keep line
  height 1 (VGA blocks come from the font) and no scrollback. `bbs` takes the
  largest size in 0.5 px steps, down from the size its em cell allows, that
  fits the glass. `c64` (`pixels: 8`) scales
  by whole device pixels: font size 8k/DPR for the largest k whose grid fits,
  so a C64 pixel is k device px. The WebGL renderer floors the measured
  advance in device px: a width one px short gets `letterSpacing` 1 (the DOM
  renderer after a lost WebGL context does not floor; its refit drops it
  again). The rounded font box (ceiled) is never corrected: `lineHeight`
  stays 1, any height mismatch tries k−1. At DPR 2 odd k always fails (cells
  of 42/26 px), so a 960×720 window gets a 640×400 C64 screen at DPR 1 and 2;
  with no exact k (tiny glass; DPR 1.25 below 24 px, DPR 1.5 below 24 px
  cells) it falls back to the 0.5 px steps. Sizes come from
  `offsetWidth`/`offsetHeight` (window animations transform the box); a refit
  at the same k keeps the spacing, so it changes no xterm option.
  `c64` uses xterm's alpha glyph atlas (`allowTransparency`; the opaque atlas
  antialiases for LCD and a glyph's fringe overwrites the previous cell's edge
  column) and refits on a DPR change (`matchMedia('(resolution: …dppx)')`).
  Known limitation: the browser's greyscale antialiasing (seen in Chrome on
  Windows, also on a plain canvas) softens vertical glyph edges with a faint
  one-px halo on each side; block art stays seamless.
  `vt` (classic services assume a VT100; towel.blinkenlights.nl draws 19-row
  frames that a shorter screen scrolls into stale rows) has no font of its
  own: it takes the style's font family (loaded at the style's size; the
  style's line height is not used), keeps the 1000-line scrollback (MUD
  players read back) with xterm's 14 px scrollbar in a strip right of the
  grid, taken from the right letterbox where that is wide enough (the grid
  stays centred in the glass; a narrower letterbox moves the grid left by the
  difference), and its letterbox shows the style's background (xterm's
  viewport, or the CRT's theme background). Font: the largest 0.5 px step whose grid fits
  at line height 1, i.e. whose 80 columns fit the width, or whose rows fit the
  height where they do not at line height 1 (a wide, short glass: the sides
  take the rest; the 960×720 window and a maximized one are such glass for
  Share Tech Mono). The search starts at the current size and moves to the
  size the measured cells scale to, between the largest size that fit and the
  smallest that did not; after a fit it tries one step more (whole device px
  cells keep their size over some 0.5 px steps). `MIN_FONT_SIZE` 6 at the
  least, clipped below that. The search measures at the current line height,
  so rows do not collapse and spread again on screen: xterm's cell is
  `floor(base × lineHeight)` device px, so the font's box `base` is
  `ceil(cell / lineHeight)`. Rows: then spaced like a CRT raster to fill the
  height: the largest device px cell height whose 24 rows fit, as
  `lineHeight = (cell + 0.5) / base` (xterm floors the product), at most
  `MAX_LINE_HEIGHT` 2, where a tall glass keeps a letterbox above and below;
  a height xterm does not give is retried a px lower, twice, else line height
  1 stays. Only while the WebGL addon is loaded (`canSpace`, `!!canvasAddon`
  in terminal.js): its custom glyphs (`customGlyphs`, default on) draw block
  elements and box drawing over the whole spaced cell, so they still join
  (text glyphs sit centred in the cell). xterm's DOM renderer (modern style,
  a lost WebGL context) draws them from the font, so `vt` keeps line height 1
  there; the context-loss refit drops the spacing. `ceiling` keeps the last
  fit (glass, font, spacing allowed, size, line height, grid): an unchanged
  glass whose cells measure the same takes one probe and writes nothing
  (every option written re-measures and rebuilds the WebGL atlas). A resize or
  style change changes font and line height, never 80×24; the style select
  stays enabled and a new style re-pins with its font. xterm 6.0 syncs its
  viewport (scrollbar, scroll position) only on buffer resize and scroll
  events, so after a fit that changed the cell the scroll position would stay
  in the old cell height and the next wheel tick would jump by
  `ydisp × (1 − old / new)` lines: the geometry re-syncs it the way xterm does
  after a buffer switch (`term._core._viewport`: `_latestYDisp` cleared, then
  `queueSync()`; private, guarded).
  `fit` uses the fit addon at the style's font. A pinned grid stays through
  the result; `set('fit')` (directory, shell, policy switch, directory 403)
  restores the style's font, size and line height, which are never changed or
  saved. The directory redraws for any grid. Retro sessions set
  `convertEol=false`, the shell restores `true`.
  C64 calls put on the `commodore64` style with `persist=false`
  (never saved; dispose drops it), lock the style select (disabled, `title`
  and an `aria-describedby` screen-reader note with
  `desktop.terminal_retronet_style_locked`), switch to a blinking block cursor
  on a black screen and paint the letterbox in the C64 border colour `#706DEB`.
  The look stays through the result and is left only through `setGeometry()`
  (directory, shell, policy switch, directory 403), which restores the saved
  style, cursor and select. `C64_FRESH_SCREEN` (SGR reset, clear, cursor to row
  25) goes out right before the first board byte, matching the server's PETSCII
  model; the coordinator writes nothing during the call. After CONNECT the
  Telnet notice and the C64 key hint (`TerminalText.wrapHints`) stay for
  `C64_HINT_HOLD_MS` (2 s) while board output waits; a key (colour keys too,
  forwarded) or a full queue ends the hold early, a local hang-up drops the
  held output and a remote end shows it before the result. Colour keys
  (`attachCustomKeyEventHandler`, live C64 calls only): Ctrl+Shift+1–8,
  Alt+Shift+1–8 and Ctrl+Shift+9/0 by `event.code` send `ESC[64;n~`
  (`TerminalRetroNetSession.c64ColorKey`), prevent the browser default and never
  reach xterm. BEL in a C64 call beeps through `TerminalAudio.beep` under the
  key-click rules, at most one tone per 150 ms and only on a running
  AudioContext. The gap counts from the tone itself: the first BEL creates
  the context, whose constructor can block the page for 100-200 ms, and BELs
  parsed behind that stall add no tone. The directory marks `c64` entries
  `[C]` (never checked) and explains the marker in its help when one is listed.
  Category headings are
  divider rows (`headingLine`): a double rule, the upper-cased category label in
  bold cyan, then a dim rule that fills the row. The title (`headerLine`) is
  bold bright white; entry numbers are dim on unselected rows only. Every entry
  row (`entryLine`) is exactly `width` cells: name and description are padded by
  display width, and the last-seen column is dropped when the description would
  get fewer than 12 cells. The selected row takes the `selectionSgr` option (a
  function; `terminal.js` returns `modernBar`). A non-empty return value is an SGR
  background with bright white text, used for Modern's theme bar, and the marker
  keeps that text colour; an empty return value keeps inverse video, as in the
  retro styles.
  `world` entries edit lines locally while `echo.remote` is false and suppress
  local echo and history while `echo.hidden` is true. Input leaves in UTF-8
  frames of at most 16 KiB (server read limit 64 KiB). The host-key prompt
  takes the localized letters first, then ASCII Y/N (Greek uses Latin Y/N).
  Admins manage own entries in `terminal-retronet-entries.js` (modal,
  `retronet.entries` setting): it re-reads the directory and merges before
  saving, and also refuses `localhost` names; type `c64` always stores charset
  `petscii` and hides the charset row. `terminal-text.js`
  (`window.TerminalText`: `cellWidth`, `cells`, `fitToCells(value, width, pad)`,
  `printable`, `sentences(parts)`, `wrapHints(value, width)`,
  `wrapWords(value, width)`) is the single display-width source (vendored
  xterm's Unicode 6 table); `printable` strips control characters
  from API-provided and translated strings (names, descriptions, fingerprints, host,
  result text) before the coordinator or directory writes them. The coordinator's dim
  lines (Telnet notice, results) wrap between words at `term.cols - 1` through
  `wrapWords` (never cut); key hints pack through `wrapHints`; the CONNECT
  announcement joins its parts through `sentences` (a full stop only where
  sentence punctuation, CJK included, is missing). The coordinator, directory
  and entry editor call `t(key)` without params and fill `{{name}}`
  themselves (the shared `t()` uses `replaceAll`, where `$&`/`` $` ``/`$'`
  in names would be patterns). The service's own byte
  stream passes unchanged so ANSI works. Modem sounds follow the key-click
  rules. Style catalog in `terminal-styles.js`
  (`window.TerminalStyles`: `ids`, `normalize`, `load`, `save`, `profile`,
  `applyXterm`, `effectControls`, `loadEffects`, `saveEffects`, `resetEffects`,
  `icon(name)` (a 16×16 inline SVG line icon string, `aria-hidden`),
  `setButton(button, name, label, title)` (sets an icon and a label span; the
  label is written with `textContent`, and `aria-label` and `title` carry the
  name), `toolbarMarkup(o)` (the console header markup, see below),
  `syncRange(input)` (writes the slider's fill to `--vd-fill`) and
  `modernTheme(el)` (see below)). `profile()` returns the static profile: for
  `modern` that is the built-in `MODERN_THEME` palette, and `terminal.js` replaces
  it with `modernTheme(root)` in `modernLook()`. `modernTheme(el)` reads
  `--vd-mat-well-color` and `--vd-accent` from the app root through a hidden probe's
  computed `background-color`, converted to RGB on a 1×1 canvas. A transparent or
  unparsed result counts as unresolved and the fallbacks apply; a partly transparent
  colour is blended over black. The background is the well colour with its linear luminance capped
  at 0.012 and its hue kept: a darker well keeps its colour, a light theme gets a
  dark tone in its hue, and without a well colour it is the built-in background.
  With a well colour, `cursorAccent` is the background too. When the accent has a
  contrast of at least 3:1 against that background, the cursor is the accent and
  the selection is the background mixed 65 % / 35 % with the accent; otherwise the
  cursor and selection keep the built-in values. `selectionSgr` is the directory
  bar's SGR prefix: the accent mixed into the background at the largest accent
  share from 60 % down to 20 % (5 % steps) that keeps white text at 4.5:1 or
  better; with no usable accent, or no step passing, it is a fixed quiet blue bar.
  `barSgr` is a private helper of `modernTheme`, not a member of
  `window.TerminalStyles`.
  IDs: `modern`, `amber`, `green`, `apple2`, `commodore64`,
  `ibm3278`, `vintage`, `mono-green`, `transparent-green`, `color-monitor`.
  Persist `aurago.desktop.terminal.style` and audio mute
  `aurago.desktop.terminal.audioMuted`. Retro styles use vendored
  xterm 6 with its WebGL addon, original WebGL CRT in `terminal-crt.js`
  (`window.TerminalCrt.create` → `setProfile`/`setEnabled`/`resize`/`dispose`/`usesFallback`;
  captures every `.xterm-screen` canvas at its CSS offset and scale;
  output is capped at DPR 1.25 and 30 fps, never stretches text to fill the tube),
  CSS bezels, and Web Audio key-clicks in `terminal-audio.js`
  (`window.TerminalAudio.create` → `setProfile`/`setMuted`/`playKey`/`beep`/`dispose`).
  Load order (`module-loader.js`, mirrored by the browser fixtures): xterm.css,
  desktop-app-terminal.css, then the 13 scripts `xterm.min.js`,
  `xterm-addon-fit.min.js`, `xterm-addon-webgl.min.js`, `terminal-styles.js`,
  `terminal-crt.js`, `terminal-audio.js`, `terminal-text.js`,
  `terminal-geometry.js`, `terminal-modem.js`, `terminal-retronet-directory.js`,
  `terminal-retronet-session.js`, `terminal-retronet-entries.js`, `terminal.js`.
  The baud throttle (`TerminalModem.createThrottle`) counts units: one per code
  point outside escapes and one per complete escape sequence; a synchronized
  block `ESC[?2026h`...`ESC[?2026l` (the PETSCII repaints) is one unit; an
  unterminated block ends as one unit once it holds 64 KiB, or 1 s after the
  throttle stalled on it; the queue is scanned incrementally (each byte once)
  and CAN/SUB cancel an escape. Scope is this app only. Reduced motion
  and `dataset.animations === 'false'` disable flicker, burn-in, animated grain, and audio.
  The native Effects dialog applies bounded sliders to the existing renderer,
  without recreating xterm or its socket. The dialog
  (`.vd-terminal-effects-dialog`) is a flex column while open: a fixed header
  (title, style name, close button), a footer (saved hint and reset), and between
  them the body
  (`.vd-terminal-effects-body`), which scrolls. The header has no sticky
  positioning. Each slider's fill is the custom property `--vd-fill`, which
  `TerminalStyles.syncRange` sets on open and on every input; the track gradient
  reads it. The entrance animation (`vd-terminal-dialog-in`, 140 ms) runs only
  under `prefers-reduced-motion: no-preference` and when `body` does not have
  `data-animations="false"`. Preferences live per style in
  `aurago.desktop.terminal.effects.v1`; malformed/blocked storage falls back
  to presets, and reset affects only the selected style. Overall intensity zero
  restores unwarped source output and removes reflection. Brightness, bloom,
  scanlines, curvature, afterglow, phosphor mask, vignette, glass reflection,
  noise, flicker, jitter, rolling interference and color fringing are independent.
  Reduced motion also pauses jitter/interference; static adjustments remain.
  Glass reflection is a pointer-transparent CSS layer, available in fallback.
  CSS fallback supports intensity/brightness/bloom/scanlines/vignette/reflection;
  the dialog disables unsupported effects and explains the limitation. Dispose
  closes the dialog and releases its media-query/mutation observers. Zero burn
  removes temporal persistence even when instantaneous bloom remains enabled.
  Retro appearance follows cool-retro-term's luminous phosphor, scanlines,
  subtly curved glass and recessed bezel using original rendering code. Keep
  profile curvature gentle so text rows remain nearly straight. Share Tech
  Mono is embedded as `Aura Terminal`; pixel profiles retain Press Start 2P.
  The mono phosphor mapping (`phosphor()` in the shader of `terminal-crt.js`,
  active where `u_mono` is 1) takes each
  sample's luma (0.299, 0.587, 0.114) blended 35 % toward its peak channel,
  divides it by `u_fgLight`, clamps to 1 and raises it to the power 1.5 (the
  contrast exponent), then draws it in the profile's phosphor colour.
  `u_fgLight` comes from `foregroundLight(theme.foreground)`: the style's
  foreground through the same blend, floored at 0.2 (1 when the colour is not
  `#rrggbb`), so a sample at the foreground's level maps to full light for
  foregrounds above the floor. Coloured backgrounds therefore stay below the
  text. `setProfile` sets `u_mono` to 0 for profiles with `color: true`
  (`commodore64`, `color-monitor`), which keep their colours.
  Additive bloom and decaying persistence share a half-resolution blurred
  source buffer; never feed warped output back into the source. The native
  xterm layer stays interactive and is visually hidden only after a WebGL frame.
  Housing materials, seams, vents and localized wear live in the app CSS;
  older Apple II/Vintage cases show more wear. Decorative hardware is hidden
  from accessibility and pointer input. Its LED follows the existing localized
  socket status via `data-terminal-state`; Modern has no hardware frame. Keep compact
  cases inside the app without changing xterm's measured screen padding.
  The console header (`.vd-terminal-toolbar`, from `toolbarMarkup`) has a status
  group and an actions group. The status group holds the status dot
  (`.vd-terminal-status-dot`, coloured by `data-terminal-state` on the app root),
  the status text (`[data-terminal-status]`, `role="status"`), the status detail
  (`[data-terminal-status-detail]`, the dialled entry's name, set only while
  dialing and connected) and the grid readout (`[data-terminal-grid]`,
  `cols×rows`, `aria-hidden`). The actions group holds the Retro-Net button
  (`[data-terminal-retronet-action]`, hidden in the directory and while Retro-Net
  is off and no call runs; its action is `directory`, or `hangup` while dialing or
  connected), the baud field (`[data-terminal-baud-label]`, shown only with
  Retro-Net), a separator that hides with the baud field, the style select
  (`[data-terminal-style]`), the Effects button (`[data-terminal-effects]`,
  `aria-haspopup="dialog"`) and the sound toggle (`[data-terminal-audio]`). The
  sound toggle keeps one label (`desktop.terminal_audio`); its state is in
  `aria-pressed` and its `title`, and it is hidden for non-retro styles. The
  Retro-Net and sound buttons update their text through `setButton`, not through
  `textContent` on the button. `toolbarMarkup(o)` escapes the texts it receives
  (`esc`); the option lists (`baudOptions`, `styleOptions`) are markup built by
  `terminal.js`, which escapes the baud labels and style names. `setButton()`
  writes the label with `textContent` and sets `aria-label` and `title` as
  attributes. Under `forced-colors: active` the status dot, the separator, and the
  slider track and thumb use system colours. Icons are inline SVG from `icon()`.
  The container
  queries on `.vd-terminal-app` (`container: terminal / inline-size`): at 680 px
  and below, the buttons become 32 px icon-only squares and their labels are
  visually hidden; at 520 px and below, the grid readout and the status detail
  are hidden, the gaps shrink, and the select fields get a maximum width (the
  baud label a smaller one).
  Modern (`data-terminal-style="modern"`) takes its colours from the desktop
  theme. `modernLook()` in `terminal.js` calls `modernTheme(root)`, writes the
  background to `--vd-term-screen-bg` on the app root (the screen uses it), sets
  `term.options.theme` when the background, cursor, selection or bar changed, and
  redraws the directory with the new bar. It runs after every `setGeometry()` call
  except `c64`. Keep this rule: every geometry change re-applies the Modern look,
  because `leave()` in `terminal-geometry.js` puts the static profile theme back
  through `applyXterm`. A pinned grid refits with it. A `MutationObserver` on `document.body` (attributes
  `data-theme`, `data-scheme`, `data-fruity-mode`, `data-accent`, `style`) re-runs
  it one animation frame later; `cleanup()` disconnects that observer and cancels
  the pending frame. The palette rule: the 16 ANSI colours and the foreground are
  fixed in `MODERN_THEME`, and the background, cursor, cursor accent, selection and
  directory bar come from `modernTheme(el)`. Normal colours are deep enough to
  carry bold white text as a bar background, as BBS screens use them, and bright
  colours are vivid. The `.xterm` padding rule needs
  `:not([data-terminal-geometry])`, so it applies only in fit mode; pinned `vt`,
  `bbs` and `c64` grids keep the layout from the geometry module. The xterm viewport
  background is transparent (`!important`), so the screen's own background shows
  through and no second colour sits behind the grid. Under
  `data-terminal-renderer="webgl"`, for every style, `.xterm-scrollable-element`
  is transparent too (`!important`): xterm paints the theme background on that
  element over exactly the content box, and the CRT overlay's alpha below 1 in the
  transparent-green glass (0.82) would show that box as a lighter rectangle. The viewport scrollbar is an
  8 px `::-webkit-scrollbar` with a transparent track, a translucent light thumb
  and no arrow buttons. The viewport also sets `scrollbar-width: auto` and
  `scrollbar-color: auto`: the window content sets `scrollbar-color` on every
  descendant, and Chromium then ignores the `::-webkit-scrollbar` rules, so it
  must be reset for them to apply. Engines without `::-webkit-scrollbar` get
  `scrollbar-width` and `scrollbar-color` through
  `@supports not selector(::-webkit-scrollbar)`.
  The housing has no thin wear streaks: wear is the localized scuffs on
  `.vd-terminal-bezel::after`, whose opacity is `--vd-term-wear` per style, and
  the seam is a fixed line on `::before`. The power symbol is an inline SVG
  (`icon('power')`) inside `.vd-terminal-power`. The maker plate
  (`.vd-terminal-maker`) shows a phosphor-type line from its `::after`, whose
  content is `var(--vd-term-phosphor)`; each retro style sets that value in the
  stylesheet, and a style without one shows nothing.
  The dialing blink is the declaration `animation: vd-terminal-led-dial`, which
  appears once in `desktop-app-terminal.css`. Its selector list covers the LED and
  the status dot while `data-terminal-state` is `desktop.terminal_dialing`
  (`.vd-terminal-led` and `.vd-terminal-status-dot`), under
  `prefers-reduced-motion: no-preference` and
  `body:not([data-animations="false"])`; otherwise the LED stays lit. A test counts
  the declaration (`desktop_terminal_styles_test.go`), so it must stay exactly once,
  and any selector that blinks belongs in that one list.
  Browser verification is
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopTerminalRetro(Net(C64)?)?Browser' -count=1 -v`
  (styles/CRT, Retro-Net and the C64 call, each in both motion modes; the
  Retro-Net run also checks the 80×24 VT screen: 80×24 in the session URL,
  rows filling at least 95 % of the height inside the glass border at 960×720
  and 1600×994, a tall 600×840 window taking its font from the width with
  spaced rows, a pixel readback of full and half blocks, a vertical and a
  horizontal line across spaced rows without a gap (also at DPR 1.25), line
  height 1 with rows edge to edge after a lost WebGL context and in the modern
  style, one wheel tick in the scrollback moving as far after a refit as
  before, a larger font in the larger window, towel-style 19-row frames
  without stale rows, a style change, no resize frame and the style font after
  leaving; the C64
  grid also at DPR 1.25 and 1.5, each with a pixel readback of half-block art
  from xterm's WebGL canvas that fails on seams; all use
  `ui/desktop_terminal_harness_test.go`, the Retro-Net fixture is
  `ui/testdata/terminal-retronet-fixture.js` plus
  `ui/testdata/terminal-retronet-c64-fixture.js`, which keeps the C64 hint
  hold's timer callback for manual release so hold checks need no deadline).
  Retro-Net module behaviour: `npm run test:terminal-retronet` (five Node
  scripts: modem, geometry, directory, session, entries; also run by
  `TestDesktopTerminalBehaviourScripts`). Static contracts, the C64 font and
  the Node scripts: `go test ./ui -run TestDesktopTerminal -count=1` (the
  browser tests skip without `AURAGO_RUN_BROWSER_SMOKE=1`).
  WebGL/canvas failure uses CSS fallback and keeps the WebSocket. The shell
  socket (`openShell`) ends in one of two ways. `onerror` acts only while the
  socket is the current `ws`: before `onopen` it calls `onclose` directly, and after
  `onopen` it sets `desktop.terminal_unavailable` and nothing else. `onclose`
  runs once (the `ended` flag guards it) and picks its state from whether
  `onopen` ran: a socket that never opened ends as `desktop.terminal_unavailable`,
  one that was open as `desktop.terminal_stopped`. Without Retro-Net it writes
  that status as a dim line (after a line break when the socket had opened).
  After an error on an open socket, the close event that follows sets the
  stopped state (and, without Retro-Net, the dim line). With Retro-Net on and mode `shell`, the end
  writes the press-key text as a dim line and enters the result state
  (`enterResult()`) instead. Style
  changes wait for `document.fonts.load` before changing xterm options or
  creating the canvas renderer, then fit once. Ignore stale font completions
  after another style selection or disposal. Exposes
  `window.TerminalApp = { render, dispose }` with a per-window instances Map.
  The standalone window opens at 960x720 (4:3 CRT framing), scaling both axes
  together on smaller desktops; saved session bounds, user resizing and mobile
  maximization remain unchanged. Browser coverage delays the `commodore64`
  style's pixel font (Press Start 2P) on first load and checks its measured
  glyph width as well as constrained opening sizes.
  Visible strings use `desktop.terminal_*` plus `desktop.terminal_style*`,
  `desktop.terminal_audio*` and `desktop.terminal_retronet_*` (including one
  description per catalog entry) in all 16 desktop locales. Package contracts:
  `internal/retronet/AGENTS.md`; operator docs: `documentation/retro-net.md`.
  No child DOX file needed.
- Notes uses the compact Autor-style shell with library, links, graph, outline, tasks,
  info and AI panels, an inline find bar,
  global Fruity menus and a responsive flowing note surface. Markdown stays authoritative
  under Documents/Notes. notes.js owns each window, versioned /api/desktop/notes I/O,
  explicit IndexedDB recovery and the shared OfficeSession close/save lifecycle.
- notes-editor.js uses local Milkdown/Crepe/Kit 7.27.0 (MIT), public ProseMirror APIs
  and the existing CodeMirror bundle. Rich editing is default; unsupported syntax and
  notes above 200k characters remain in source mode. notes-frontmatter.js preserves
  unknown fields and line endings while updating tags. No obsolete NotesList or
  NotesToolbar runtime remains. Load order: frontmatter, index, templates, writer-session,
  editor, panels, sidebar, palette, graph, entry.
- Notes task rows come from the live editor and versioned index previews. Keep the
  scanner in notes-index.js aligned with internal/desktop/notes_scan.go. Check the
  original version, draft state and task identity after guarded navigation. Change
  checkboxes through undoable editor transactions only. The all-notes view excludes
  templates and trash. Local dates use a trailing `@YYYY-MM-DD` or `📅 YYYY-MM-DD`.
  Related notes use current tags and shared destinations without fetching note bodies.
  Only explicit insertions change text. Verify the notes-*.test.cjs suite and
  testdata/notes-tasks-functional.js through TestDesktopNotesAppBrowser.
- The notes.meta.json sidecar keeps version/pinned/sort/last_note. Full-text search is
  server-side, shared with desktop_notes; no browser 500-file index. Relative attachments
  and link destinations survive moves; user trash preserves original folder paths.
  Attachment uploads use `If-None-Match: *` even with unique filenames.
  A missing sidecar returns 404 through the real Notes handler so first use can
  create it conditionally; wrapped filesystem errors must retain that status.
- Agent Notes access is list/search/read/create only in native APIs, including
  agent-created notes. Permitted local execution follows the sandbox setting;
  disabled isolation or explicit unsafe fallback can bypass native file guards.
  Active isolation still checks Notes write-path overlap. See documentation/desktop-notes.md.
- Keep .vd-notes-app and .vd-notes-toolbar for the common theme bridge. Use the shared
  icon renderer and notes/writer/common translations in all 16 Desktop locales.
  Validate TestDesktopNotesAppBrowser, the AURAGO_NOTES_MATRIX shell fixture, vendor
  --check and OfficeSession tests. The API, permission and packaging contracts are in
  documentation/desktop-notes.md. No child DOX file needed.

## Tuya camera setup
- `js/go2rtc-tuya.js` owns the shared account/setup dialog used by Config and Network Cameras; load it before the camera modules with `css/go2rtc-tuya.css`. Strings use `common.go2rtc_tuya.*` in all 16 common locales. Config adopts committed account/camera metadata without replacing other drafts.
- Entered credentials exist only in dialog drafts until save or disposal. Discovery selections are opaque; account checks test saved inputs explicitly. Probe each selected HD/SD quality; failed HD offers an explicit SD choice. Cancel/close/window disposal abort requests, drop late results and clear drafts.
- Tuya role settings hide RTSP transport/manual source controls. Talk is disabled without a confirmed source backchannel; reconcile `source_type` and `talk_supported` changes in the toolbar, stopping active talk if capability disappears. State refresh never recreates a microphone or unchanged viewer. Verify `TestGo2RTCTuya*Browser`, existing media browser smokes and `node scripts/test-ui-regressions.mjs`.

## Camera source types
- Shared module `js/go2rtc-source-form.js` + `css/go2rtc-source-form.css`, loaded by Network Cameras (module-loader) and the config page (`config.html`). Strings use `common.go2rtc_source.*` in all 16 common locales; the catalog comes from `GET /api/go2rtc/source-types` (`internal/config/go2rtc_source_types.go`).
- Secrets and built URLs live only in memory (form state) and are restored into inputs via DOM properties after redraws; they never appear in markup, attributes, localStorage or preferences. Tuya stays in its own dialog.
- Test: `node scripts/test-ui-regressions.mjs` ("go2rtc source form builds URLs").

### Homepage Studio managed website evidence

- Render locations, provenance, check timestamps and grouped automatic reasons from the shared managed-site model. Escape all ledger strings and retain the safe URL filter.
- Stored URLs do not prove liveness; render explicit target state. Stopped targets, server-loopback URLs and remote filesystem paths are display text. Keep Homepage labels translated in all sixteen Desktop locales.
- Verify Homepage source/locale tests and the deterministic browser timeline fixture.
- Notifications: a published revision, `no_changes`, a question and a failed run arrive as
  a Desktop notification with `appId: "detective"` and `context.case_id`. The shell's
  `openApp` calls `window.DetectiveApp.open(existing.id, context)` (window-shell-runtime.js,
  main bundle) and `selectCase` loads that case, resets the archive and opens the report
  tab; a fresh window takes `ctx.context.case_id`/`ctx.launch.case_id`. Test:
  `TestDesktopDetectiveOpensTheNotifiedCase`.
- Accessibility: the case title is the view's `h1`, the report title `h2` and report
  blocks `h3`. Tabs are a real `role="tablist"` with `role="tab"`, `aria-selected` and
  `aria-controls="dt-panel"`; only the selected tab has `tabindex="0"`. Arrow keys, Home
  and End move/activate tabs and restore focus after the view redraw; Enter and Space use
  native button activation. The content area is the single `role="tabpanel"`. Only the
  status/phase line (`<div aria-live="polite">`) is a live region, not the whole status
  section. Deletion requires `ctx.confirmDialog`; there is no `window.confirm` fallback.
  The built-in icon stays `search`: it already denotes research, and a distinct glyph
  would need new artwork in both icon families for a cosmetic change (audit 4.23 kept
  the shared key deliberately). `TestDesktopDetectiveAccessibilityMarkers` pins all of it.

## Native workspace controls

- Shared window placement and resize reserve the taskbar or the dock's raised
  footprint in compact/short workspaces. A non-resizable window returns to its
  registered or saved size when space returns; saved custom dimensions stay
  authoritative. `TestDesktopCalculatorLayoutBrowser` covers rotation and dock
  clearance.
- Virtual Computers adds native application control only to desktop Agent Workspaces. Reuse Observe, Take control and activity UI; the check button reads the authenticated desktop status endpoint without launching apps. Keep per-workspace asynchronous diagnostics isolated and discard results after disposal. All labels/help use the 16 desktop/config locales. Domain ownership: `internal/virtualcomputers/AGENTS.md`.

## Store connections

- Ziro uses the same saved/revisioned connection flow with execute permission and
  translated export guidance; omit URL, credential and network fields because its
  worker reads saved Shared snapshots. The test only probes worker capabilities.

- Store connection hints explain app-owned authentication, selected IDs, FileBrowser source rights and PDF certificate selection in all sixteen Desktop locales. Tests remain read-only; saving does not run workflows or PDF operations.

## Linux (unkernel)

- `unkernel.js` (`window.UnkernelApp`, styles `css/desktop-app-unkernel.css`, prefix `uk-`) shows the vendored page `/unkernel/?worker=1` in an iframe with the allow list `display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth` and no `sandbox` attribute (the page needs its origin: service worker, OPFS, Web Locks). In the window the page is not cross-origin isolated and runs one CPU in a Web Worker.
- "Open in own tab" reserves a blank tab during the click and clears its opener. It checks the current network gate with a 2 s timeout, removes the iframe and waits up to 1 s for the disk lock before navigating. A blocked popup leaves the iframe running. An interrupted handoff restores the iframe if the window is still open. A successful handoff offers "Start here again".
- Before the iframe the window checks JSPI (`WebAssembly.Suspending`, `WebAssembly.promising`) and shows a hint instead; a held disk lock (`navigator.locks.query()`) adds a hint above the frame.
- The URLs are now `/unkernel/?worker=1` (window) and `/unkernel/` (tab). `pageUrl` adds `net=0` when `/api/unkernel/status` answers no network.
- The note shows `desktop.unkernel_window_note`, `desktop.unkernel_network_off` or `desktop.unkernel_network_login`.
- Keep the tab action outside the guest scroll area. Below the 716 px guest
  minimum, the two scroll buttons move just that area without replacing the
  iframe. Verify mobile layout and the compact app controls above with
  `TestDesktopCompactControlsBrowser`.
- A Reboot inside a page started with `net=0` saves `wisp=0` in `kw.settings` (the page reloads its bare URL). A start without the network sets `aurago.unkernel.net_off_v1`; the next start with the network runs `dropSavedNoNetwork`, which removes a saved `wisp=0` and that marker. It also runs once for Stage 1 leftovers (marker `aurago.unkernel.wisp_reset_v1`).
- The tab button waits for the initial network check and stays disabled during a handoff. Verify both gate transitions, blocked popups and the shared data disk with `TestDesktopUnkernelTabHandoffBrowser`.
- Gated by the desktop capability `unkernel`, skipped by session restore (`SESSION_SKIP_APP_IDS`), singleton window. Closing the window stops the Linux at once; users run `sync` first (`documentation/unkernel.md`).
- Agent access (patch 0005, `scripts/unkernel/patches/0005-aurago-agent.patch`): the page's bridge client talks to `/api/unkernel/bridge` (`hello`, `state`, `result`; it answers `request` and `cancel`). The *AuraGo agent* window (`openAgentWindow(focus)`) opens without focus at the first agent request after each page start and lists every request with its state and output. The applet item `unkernel.applet_item` holds the *Agent may control* switch, saved per browser and on by default; switched off, requests are refused at once. At most 4 agent requests run at once (`MAX_RUNNING`).
- Locale area `ui/lang/unkernel/` (16 locales, keys `unkernel.<key>`, served as the i18n section `unkernel`). Config UI toggle: `unkernel.agent_access`.
- Test hook: `KW.aurago` (set by the patch) for `TestDesktopUnkernelAgentBridgeBrowser` in `ui/desktop_unkernel_agent_browser_test.go`.
- Tests: `ui/desktop_unkernel_registration_test.go`, `internal/desktop/unkernel_app_test.go`, browser `ui/desktop_unkernel_browser_test.go`, agent browser `ui/desktop_unkernel_agent_browser_test.go`.
