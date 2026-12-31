# Pixel

## Purpose

Layered image editor with optional AI tools.

Pixel is the image editor (`window.AuraPixelApp` is its namespace, `window.PixelApp = { render, dispose }` its entry point).
`module-loader.js` key `pixel` loads the styles `pixel.css`, `desktop-stickers.css`, `pixel-stickers.css`, `pixel-layers.css`,
`pixel-filters.css`, `pixel-generators.css`, `pixel-cutout.css`, `pixel-selection.css`, `pixel-tools-pro.css`,
`pixel-paint.css`, `pixel-smart.css` and `pixel-text3d.css`, and the scripts in the order given in the table below. Older notes in this guide that say "layers (max
20)", describe a canvas-only history, or give the old 17-tool, 21-filter or 29-filter counts are obsolete. The current
limits are 64 layers and 60 history steps, and the catalogue holds 84 filters and 43 generators.

## Ownership

- Files in `ui/js/desktop/apps/`: `pixel*.js`. Styles in `ui/css/`: `pixel*.css`.
- Related guides: `internal/pixelmatte/AGENTS.md`, `internal/qrcode/AGENTS.md`.
- `pixel*.js`, `pixel-lib-*.js` (incl. `pixel-worker.js`) - Pixel image editor, structure in `### Module structure`:
  shell and core, the DOM-free libraries (filters, generators, cutout, inpaint), the worker, and the feature
  modules for layers, selections, brush and retouch, transform, filters, generators, cutout, intelligence
  (command palette, content-aware fill, colour panel) and OpenRaster projects. The open-dialog filter uses
  `desktop.file_dialog_images`. Save-dialog filters use `desktop.file_dialog_png`, `desktop.file_dialog_jpeg`
  and `desktop.file_dialog_ora`. Image-decode failures throw `pixel.error_load`. Exposes `window.PixelApp`.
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

## Local Contracts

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
- Pixel exposes `window.PixelApp = { render, dispose }`. Every window instance owns its layers, history, selection overlay,
  worker jobs and document-level key handlers, all removed on dispose.
- Pixel filters live in the `Pixel.FILTERS` catalog (`pixel-filters.js`, with the pixel work in `pixel-lib-fx.js`). Selecting a
  filter shows a live preview on a layer preview (`setLayerPreview`). Apply commits through `commitLayerPixels`, and leaving the
  Filters tab resets the preview. Legacy filter ids stay valid.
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
- Pixel loads `pixel-email.js` after OpenRaster and binds exports to the history snapshot.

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

- The loader
  (`module-loader.js`, key `pixel`) loads the sticker catalog and library first, then the Pixel scripts and styles. Modules
  attach through the registries and `bindRuntime` (no eval); shared state lives on the runtime object created by `pixel.js`.

### Server and AI models

- Routes are in `internal/server/server_routes.go` (`/api/pixel/config`, `generate`, `enhance`, `remove-bg`, `upscale`,
  `save`, `cutout/status`, `cutout/prepare`, `cutout`). Handlers are in `pixel_handlers.go`, `pixel_cutout.go`,
  `pixel_ora.go` and `pixel_files.go`.
- The Cutout tab is the only path that downloads AI models, and only after the user clicks **Download model**. The matting
  package is `internal/pixelmatte` (`internal/pixelmatte/AGENTS.md`). The classic engine and colour key run in the worker.

### App theme bridge

- Pixel canvas, checkerboard, and image viewport stay a dark work surface
  (`#0e1117`); toolbars, rails, panels, and dialogs follow theme via
  `--pixel-*` aliases.

### Texts and formats

- Pixel visible UI strings use `pixel.*` and shared `stickers.*` keys in all 16
  `ui/lang/desktop/*.json` files.
- Pixel image-decode failures throw `pixel.error_load`. Pixel `t`
  stays key-only. Do not hardcode English `Failed to load image`.
- Pixel open-dialog filter uses
  `desktop.file_dialog_images`. Pixel save-dialog filters use
  `desktop.file_dialog_png` and `desktop.file_dialog_jpeg` (the server validates
  the actual PNG/JPEG data). WebP remains an export format. Do not hardcode `Images`,
  `PNG Image`, `JPEG Image`, or `WebP Image` there. The OpenRaster filter of the
  open and save dialogs uses `desktop.file_dialog_ora`; the Pixel save dialog lists
  it first only when the document has several layers or masks.
  Pixel `t` stays key-only.

## Work Guidance

## Verification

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
- `go test ./ui/ -run TestDesktopPixelOpenFilterI18n`
- `go test ./ui/ -run TestDesktopPixelSaveFilterI18n`

## Child DOX Index

None.
