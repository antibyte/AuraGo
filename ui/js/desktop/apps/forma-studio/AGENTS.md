# Forma Studio

## Purpose

Generate, preview and refine 3D models from text prompts.

## Ownership

- Files in `ui/js/desktop/apps/`: `forma-studio*.js`. Styles in `ui/css/`: `desktop-app-forma-studio.css`.
- Related guides: `internal/forma/AGENTS.md`.

## Local Contracts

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

## Work Guidance

## Verification

- Verify `TestDesktopFormaStudioBrowser`, `TestDesktopFormaGameMakerPickerBrowser`
  and `TestDesktopFormaLocales`. Rebuild and check the Desktop shell bundle.

## Child DOX Index

None.
