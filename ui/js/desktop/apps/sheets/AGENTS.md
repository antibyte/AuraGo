# Sheets

## Purpose

Create and edit spreadsheets with charts, images and analysis panels.

## Ownership

- Files in `ui/js/desktop/apps/`: `sheets*.js`. Styles in `ui/css/`: `desktop-app-sheets.css`.
- Related guides: `internal/office/AGENTS.md`.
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
- `sheets.js` - Native workbook host and lifecycle. Exposes
  `window.SheetsApp`.
- `sheets-data.js` - Typed localized inputs, CSV preview/import, templates and
  native locale supplementation. Exposes `window.SheetsData`.
- `sheets-panels.js` - Format/data/chart/AI/search/navigation/print panels.
  Exposes `window.SheetsPanels`.
- `sheets-charts.js` - Chart.js overlay, sheet anchoring and undoable chart
  operations. Exposes `window.SheetsCharts`.

## Local Contracts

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
- Sheets 1.0 runs write interceptors sequentially; localized input parsing runs
  after the format parsers and before the terminal interceptor (priority -0.5),
  so the native formatter cannot reinterpret numeric values.
  Read function metadata from `engine-formula.functionList`. Browser
  input tests wait for the loading overlay and emit both clicks of a double click.
- Sheets leaves undo/redo to inputs, textareas and contenteditable controls; sheet history shortcuts apply outside text editing. Verify the Sheets app browser chrome/keyboard checks and app disposal checks.

### Texts and formats

- Sheets search match counts use `desktop.sheets_match_count` with
  `{{current}}` and `{{total}}`. Do not hardcode English `of` there.

## Work Guidance

- Keep Sheets lifecycle, data conversion, panels and charts in their four
  existing modules; reuse the shared OfficeSession queue and native engine.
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

## Verification

- `node scripts/test-sheets-data.mjs`, `node scripts/test-writer-session.mjs`
- `node scripts/build-sheets-vendor.js --check`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopSheets(Engine|App|LockedWorkbook|CsvCancel)Browser' -count=1`
- `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_SHEETS_MATRIX=1 go test ./ui -run '^TestDesktopAuroraBrowser$' -count=1` (18 theme/density/size screenshots)
- `go test ./ui/ -run "TestDesktopSheets"`
- `go test ./ui/ -run TestDesktopSheetsMatchCountI18n`

## Child DOX Index

None.
