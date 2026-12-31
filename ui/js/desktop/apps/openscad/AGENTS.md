# OpenSCAD

## Purpose

Script-based parametric CAD compiler with preview, STL export and downloadable artifacts.

## Ownership

- Files in `ui/js/desktop/apps/`: `openscad*.js`. Styles in `ui/css/`: `desktop-app-openscad.css`, `stl-viewer.css`.
- The 3D viewer (`../viewer/AGENTS.md`) shares `stl-viewer.css`.
- `openscad-editor.js` - CodeMirror editor integration for SCAD source: the
  editor shell with find bar and status bar (cursor position, selection, line
  and issue counts, undo/redo, comment toggle, word wrap, font size), line
  decorations plus a gutter marker and hover tooltip for compiler issues,
  code folding, completion, a `textarea` fallback with Tab and comment support,
  and `revealLine(line)` for jumping to an issue. Ctrl/Cmd+Enter is swallowed so
  the app's render shortcut never inserts a blank line. Exposes
  `window.OpenSCADEditor { create, parse, revealLine }`. The `parse` function
  extracts line-numbered errors from OpenSCAD stderr output.
- `openscad-language.js` - OpenSCAD language support for that editor, loaded
  before it: a streaming tokenizer (keywords, built-ins, special variables,
  strings, numbers, comments, operators), token decorations that reuse the
  app's `.tok-*` palette, completion data with snippets plus document symbols
  scanned from the model, and brace-block folding. It never imports CodeMirror
  itself; the editor hands it the loaded bundle. Exposes
  `window.OpenSCADLanguage { create, completionSource, collectSymbols,
  findFold }`.
- `openscad-defines.js` - Parametric define slider panel: parses name=value
  pairs, renders numeric values as range sliders (with negative-value support)
  plus number inputs, text values as plain inputs, and per-row reset/remove
  buttons with an add-define control. Exposes
  `window.OpenSCADDefines { parse, render, toText }`.

## Local Contracts

### App theme bridge

- OpenSCAD chrome uses `--oscad-*` aliases mapped to `--vd-theme-*`. The 3D
  preview letterbox and panel stay dark work surfaces (`#071018` / `#050a10`);
  `light-preview` may flip the panel to `#f2f6f8`. Warm/danger and accent-on
  `#061014` stay semantic. Icon filters stay light/dark aware. Do not put
  `.oscad-primary` in a bridge group of `desktop-app-common.css`.

## Work Guidance

- Keep OpenSCAD split across `openscad.js`, `openscad-editor.js`,
  `openscad-language.js`, and `openscad-defines.js`; do not fold the CodeMirror
  editor, the SCAD language support or defines slider logic into the main app
  file. Load order in `module-loader.js`: defines, language, editor, app.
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

## Verification

## Child DOX Index

None.
