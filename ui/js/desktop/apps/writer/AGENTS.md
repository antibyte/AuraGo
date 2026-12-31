# Writer

## Purpose

Create and edit word-processing documents on the native DOCX engine.

## Ownership

- Files in `ui/js/desktop/apps/`: `writer*.js`. Styles in `ui/css/`: `desktop-app-writer.css`.
- Related guides: `internal/office/AGENTS.md`.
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
  Exposes `window.WriterApp`.

## Local Contracts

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
- Writer disconnects its ruler ResizeObserver during window cleanup. Verify the app disposal checks.

### Texts and formats

- Writer search match counts use `desktop.writer_match_count` with
  `{{current}}` and `{{total}}`. The search-close tooltip uses
  `desktop.close`. Do not hardcode `1/5` or `Esc` there.

### App theme bridge

- Writer page content may stay on a light paper surface (`--vd-editor-page-bg`);
  toolbars, status bars, and sheet chrome follow the active desktop theme.

## Work Guidance

- Keep Writer's document lifecycle, save queue and panels in their existing three
  modules; load session and panels before writer.js. Rebuild and check local vendor
  assets with `node scripts/build-writer-vendor.js [--check]`.

## Verification

- `go test ./ui/ -run TestDesktopWriterSearchI18n`
- `node scripts/test-writer-session.mjs`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopWriter(App|Engine)Browser'`
- `AURAGO_RUN_BROWSER_SMOKE=1 AURAGO_WRITER_MATRIX=1 go test ./ui -run '^TestDesktopAuroraBrowser$'`

## Child DOX Index

None.
