# Code Studio, stage 2: editor and Git. Implementation plan

Paths are relative to `C:\disposable\code-studio-dream\wt`. `CS/` = `ui/js/desktop/apps/code-studio/`, `SRV/` = `internal/server/`. Line numbers were read in the work tree.
**[check]** = not verified by me; the named package confirms it before building on it. I ran nothing: read-only tools, no web access.

## 0. Contract additions (approve first)

CONTRACTS.md stays valid. Stage 2 needs these extras:

| Addition | Reason |
|---|---|
| `POST /git/stage-content {path, expected_blob, content}` | Git hunks (3 context lines) do not match merge chunks. Replaces `/git/hunk`. |
| `GET /git/blame` + `rev=HEAD` | Today it blames the worktree, so the result is stale on the first key. |
| `POST /git/commit` + `amend`, `head` | Amend |
| `GET /search` + `limit` (max 2000), `source=git` | Hard cap of 200 and no ignore rules (`SRV/code_studio_handlers.go:1397,1404`) |
| `GET /file` + `binary`, `size`; 413 with code `file_too_large` | Binary data is returned as text today (`:228-231`) and could be saved broken |
| Front end: `setEditorMarks`, `registerLensProvider`, `registerDocSource`, diff tab data (1.6) | Used again by stages 3, 4, 5 |

## 1. Features

### 1.0 Foundation

| File (`CS/`) | Content |
|---|---|
| `editor-static.js` | `highlightLines(cm, state, from, to)` -> spans `{from,to,role}` through `highlightTree` and one `tagHighlighter` (roles keyword, function, type, string, number, comment, plain). `renderStaticLine()` builds DOM with `.cs-syn-*`. Used by minimap, sticky scroll, peek. |
| `editor-marks.js` | StateField + effect. `setEditorMarks(view, source, [{line,toLine,tone}])`, sources `change`, `search`, `problem`, `conflict`, `breakpoint`. Mapped through changes. `editorMarks(state)` for minimap and ruler. |
| `editor-lens.js` | One block-widget row per function. `registerLensProvider(id,{order, provide(tab,symbols)->[{line,items:[{text,title,run,tone}]}]})`. Stage 4 adds Test, stage 5 Debug. |
| `tab-doc.js` | `tabDoc(tab)->Text`, `applyTabChanges(tab, changes, userEvent)`, `undoTab`, `redoTab`. Works on `tab.view`, otherwise on `tab.editorSnapshot.state`. |

Rules for every package:

1. **Singletons.** `StateField`, `StateEffect`, plugin and marker classes are created once per `cm` and cached at module level (pattern `CS/lsp-actions.js:1113`). Tab activation destroys and rebuilds every view (`CS/editor.js:6`), but the state survives through an outer compartment (`:254-262`). A field created inside `create()` loses its value on every tab switch.
2. **Shared data on the tab** (`tab.gitBase`, `tab.symbols`, `tab.blameHead`), with a `version`. After mount, dispatch the effect if the field holds an older version.
3. **Split of one file.** `syncLinkedView` (`editor.js:124-136`) mirrors changes only, no effects. Send effects to `tab.view` and `tab.secondaryView`. Edits go to `tab.view`, which owns undo (`:187-190`).
4. **Async.** Capture `instance`, then re-enter with `runWithInstance` after `isLiveInstance`. Check tab identity and `tab.revision`.
5. **Fallback textarea** (`editor.js:286-347`): features stay silently off unless `state.editorType==='codemirror'`.

Two existing defects to fix in the foundation:

- **Line endings.** The code has no EOL handling for saves, and `doc.toString()` writes LF. Saving a CRLF file therefore rewrites every line. Add `tab.eol` on load (`\r\n` only if every line has it) and apply it in `saveTab` (`CS/core.js:1748-1755`). All comparisons stay in LF. **[check]** reproduce with a CRLF file first.
- **Typing cost.** `editor.js:241-252` runs `doc.toString()`, `renderTabs()` and `renderStatus()` per key. Make `tab.content` lazy (`editorValue(tab)` reads the document) and coalesce the status bar in one animation frame.

**Common limits**, in one constant block in `editor-marks.js`:

| Condition | Effect |
|---|---|
| over 50,000 lines or 2 MB | change marks, lenses, sticky scroll, guides off; minimap without colours |
| line over 2,000 characters | no guides, swatches or hints there; minimap reads the first 120 columns |
| own work per transaction | target under 4 ms at 20,000 lines, measured with `performance.now()` in the WP-A browser test |

### 1.1 Minimap (`minimap-model.js` pure, `minimap.js`)

- **Model:** `layout({lines, heightPx, scale, scrollTop, scrollHeight, clientHeight}) -> {firstLine, lastLine, sliderTop, sliderHeight, offset}`, `lineAtY`, `scrollForDrag`, `markRects`.
- **View:** `registerEditorExtension('minimap', {order:50, …})`. Canvas in `view.dom`, right edge, 84 px, 3 px per line. The scroller gets `margin-inline-end`. Hidden when the pane is below 560 px.
- **Cost** is bounded by canvas height: only about 300 lines are drawn, never the whole file.
- **Layers:** canvas 1 text, canvas 2 marks, a DIV as slider. Scrolling moves the slider and repaints text only when `firstLine` changes.
- Click jumps, drag scrolls with pointer capture. `aria-hidden`, not focusable.
- Folded ranges are skipped through `foldedRanges(state)`. Jumps use `view.lineBlockAt`.
- Search marks: `refreshFindMatches` (`CS/find.js:104-137`) calls `setEditorMarks(view,'search',…)`; the widget's close clears them. Problems come from the event `problems`.

### 1.2 Guides, sticky scroll, swatches, pairs

- **Indent guides** (`indent-model.js`, `editor-indent.js`): ViewPlugin with line decorations for visible ranges, CSS variables `--cs-indent-n` and `--cs-indent-active`, one repeating gradient in `ch`. Blank lines take the smaller neighbour level. Pitfall: `.cm-activeLine` uses the `background` shorthand (`editor.js:219-221`) and would erase the guides, so change it to `background-color`. Delete the inert `.cm-indentGuide` rule (`:236-238`).
- **Sticky scroll** (`sticky-model.js`, `editor-sticky.js`): overlay in `view.dom` with at most 4 rows. Ancestors come from the syntax tree, kept if `foldable()` accepts their first line. Without a full tree (stream languages) use indentation. `EditorView.coveredMargins` keeps the cursor out from under it. Copy `scrollLeft` and gutter width. Z-index below the find widget (`find.js:164-169`). A click jumps.
- **Swatches** (`editor-swatches.js`): lang-css nodes `ColorLiteral` and `CallExpression` with `Callee` (`node_modules/@lezer/css/src/css.grammar:217`), and `ValueName` only when `CSS.supports('color', text)`. Inline widget; a click opens a native colour input if writable and replaces in the same notation (hex stays hex, otherwise `rgb()`).
- **Pairs** (`editor-pairs.js`): `bracketMatching` already covers HTML tags, because lang-html registers `bracketMatchingHandle` (`dist/index.js:569`). lang-javascript does not, so add a small matcher for JSX open and close tags.

### 1.3 Change marks and peek

Files: `git-base.js` (loads bases), `change-model.js` (pure), `change-gutter.js`, `change-peek.js`.

```js
tab.gitBase = { version, state:'loading'|'ready'|'untracked'|'binary'|'large'|'none',
  head:{blob, text /*Text*/, raw}, index:{blob, text, raw}, mode }
// StateField: { version, head: Chunk[], index: Chunk[], marks: RangeSet }
```

- **Load** on `file-open`; reload on `git-status` with `known=<blob>`, so unchanged content is not sent again. If `index_blob === blob`, one request is enough.
- **Marks:** added = green, modified = blue, deleted = red wedge at the next line. A chunk with no overlapping index chunk is staged and drawn hollow. Same data goes to `setEditorMarks(view,'change',…)`.
- **Peek:** a click on the bar, or Alt+F5 / Shift+Alt+F5, opens a block widget **from a StateField** with the old lines and a bar: previous, next, stage/unstage, revert, close (Esc). Only in the focused view, one at a time.
- **Revert** is an undoable buffer edit through `applyTabChanges`. It never writes to disk.
- **Stage** saves first with `saveTab` (no format actions; abort if it fails), then sends the new index content (2.4). Unstage does the reverse with HEAD lines.
- Read-only: marks and peek stay, both actions are hidden. SSH: identical, only the base load is slower.

### 1.4 Blame of the current line (`blame-line.js`)

- Blames `HEAD`, once per file and HEAD hash. A buffer line maps to its HEAD line through the head chunks, so it survives typing. Lines inside a chunk show "Noch nicht eingecheckt".
- Inline widget (`side: 1`) at the end of the cursor line, 400 ms after the cursor rests, only with an empty selection. Not on lines over 200 characters.
- The full gutter (`CS/git-history.js:201-313`) switches to the same data, so it no longer vanishes while the file is modified. Hover shows the commit; a click opens it in the history view.

### 1.5 LSP: see section 3

### 1.6 Diff editor (`diff-model.js` pure, `diff-sources.js`, `diff-editor.js`, `diff-actions.js`)

```js
openEditorKind('diff', { key, title, path, left: Source, right: Source, mode?: 'split'|'unified', reveal?: line })
// Source: {type:'git', ref:'HEAD'|':0'|':1'|':2'|':3'|hash|hash+'^', path} | {type:'history', id}
//       | {type:'file', path} | {type:'text', text, label}
registerDocSource(type, async (source) => ({ text, label, missing, binary, truncated, readOnly }))   // stage 3 adds 'checkpoint'
```

- Header as in the mock: path, +n −n, segment "Vereint / Nebeneinander" (stored per instance), previous, next. Below 900 px pane width it falls back to unified without changing the stored choice.
- Source `file` is live, all others are read-only. MergeView creates its own states from an `EditorStateConfig`, so the live side needs a two-way bridge with the source tab: copy `transaction.changes`, marked with an `Annotation` against echo. Undo and redo in the diff call `undoTab(tab)`. If the file has no tab, the first edit opens one in the background, so dirty state and close prompts work.
- Pairs: unstaged = `:0` to `file`; staged = `HEAD` to `:0`; commit = `hash^` to `hash`; history = version to `file`; conflict = `:2` to `:3`.
- **Actions per change** live in one gutter of ours, not in the package's revert or merge controls. That works the same in both modes and does not depend on the package version. Stage is offered for `:0` to `file`, unstage for `HEAD` to `:0`, revert whenever the right side is live.
- `find()` returns `{view}`, so the existing find widget searches the right or unified editor. Replace only if writable. Minimap, sticky scroll, guides and lenses are off here; a slim mark ruler replaces the minimap.
- Missing, binary or truncated sides show `.cs-empty` with the reason instead of an editor.
- Replaces the text diff in `CS/git-review.js:94-242`; delete it.

### 1.7 Git view, history, conflicts

- **History** (`git-graph-model.js` pure, `git-graph.js`, `git-commit-details.js`): bottom view `history`. Rows are 24 px and virtualised (200 commits per page), one inline SVG per row. Columns: graph, ref chips, subject, author, date, short hash. Search field with author and path filters. Details on the right: message, files, actions (copy hash, branch here, tag, open diff). Replaces the list and commit tab in `git-history.js:28-195`.
- **Operations** (`git-operations.js`): amend toggle at the commit box (loads the last message), undo last commit (refills the box), remotes dialog, tag dialog. All go through `gitMutation` (`CS/git-repository.js:43-85`) and `gitErrorMessage` (`:30-41`).
- **Conflicts** (`conflict-model.js` pure, `conflict-editor.js`): parses `<<<<<<<`, optional `|||||||`, `=======`, `>>>>>>>`. Line decorations for both sides, block bar with Ours, Theirs, Both, Compare, Next; labels show the ref names from the markers, because ours and theirs swap in a rebase. When no markers remain, a bar offers "Als gelöst markieren": save, then `/git/resolve`. Delete conflicts (`DU`, `UD`) offer keep or delete.

### 1.8 Local history: section 5. Front end `timeline-model.js` (pure merge) and `timeline.js`

Section "Zeitachse" in the Files view for the active file: versions (blue), commits (grey), later Aura turns (teal). A click opens `diff` with version to `file`. Restore: with an open tab it is an undoable buffer edit, otherwise the server restores with `expected_sha`.

### 1.9 Viewers (`viewer-model.js` pure, `viewers.js`, `markdown-preview.js`)

- `openFile` (`core.js:1585-1622`) routes: image extension -> kind `image`; `binary:true` -> `binary`; 413 `file_too_large` -> `large`. The last two show size, type and download, never an editable tab.
- **Images:** authenticated fetch to a blob URL, shown only in `<img>` (also SVG, so scripts cannot run). Fit, 100 %, wheel zoom around the pointer, pan, checkerboard, pixel size. Revoke the URL on dispose.
- **Markdown:** kind `markdown`, opened to the side, updated 150 ms after a pause, with scroll sync through source line attributes. Load `/js/vendor/markdown-it.min.js` and `/js/vendor/purify.min.js`, both already vendored (`ui/js/desktop/core/module-loader.js:551`), `html:false`, then DOMPurify, as in `apps/viewer.js:406-426`. Relative images go through the authenticated download. Remote images are a click placeholder, because loading them would leak the reader's address.

### 1.10 Snippets, expand selection, tab drag

- `snippets-data.js` (pure: Go, JS/TS, Python, C/C++, HTML, CSS, WasBas), `editor-snippets.js`. Registered through `EditorState.languageData` as an extra `autocomplete` source, so server completion stays. `ifNotIn` strings and comments.
- `editor-expand.js`: Shift+Alt+Right grows (word, string content, brackets, nodes, lines), Shift+Alt+Left uses its own stack, cleared by any other selection change. Remove `Mod-i` from `defaultKeymap` (`editor.js:187-198`): stage 3 needs Ctrl+I.
- `tab-drag.js`: the tab strip already sets drag data (`core.js:1090-1116`). Add the type `application/x-cs-tab` and show drop zones (right, bottom, centre) over the editor only for it, so file uploads by drag are unaffected. Drop calls `openToSide` (`CS/panels.js:240-266`) or `splitEditor`. The layout keeps two panes. `resolveSplitPaneTabs` (`panels.js:125-136`) accepts source tabs only; extend it to editor kinds.

### 1.11 Tasks (`todo-model.js` pure, `todo-view.js`)

- `GET /search?source=git&regex=true&whole=true&case=true&limit=2000&q=(TODO|FIXME|HACK|XXX)`. The model keeps only matches after a comment sign for known languages and splits tag, author in brackets, text.
- Left view grouped by file, filter chips per tag, count badge. Refresh on open and on `file-save` for that file only. Shows "erste 2000" when truncated.
- No Git repository: normal search with `exclude=node_modules` and a hint that ignored folders may be included.

## 2. CodeMirror details

### 2.1 Bundle

Add to `scripts/codemirror-entry.js` and to `expectedExports` in `scripts/build-codemirror.js:15-40`:

- view: `layer, RectangleMarker, showTooltip, tooltips, gutterLineClass, gutterWidgetClass, lineNumberMarkers, scrollPastEnd`
- state: `RangeSetBuilder, Annotation, Transaction, EditorSelection, Facet`
- language: `HighlightStyle, ensureSyntaxTree, syntaxTreeAvailable, foldable, foldedRanges, highlightingFor, getIndentUnit, matchBrackets`
- autocomplete: `ifNotIn, completionStatus, snippet`
- `@lezer/highlight`: `tags, tagHighlighter, highlightTree`
- `@codemirror/merge`: `MergeView, unifiedMergeView, getChunks, goToNextChunk, goToPreviousChunk, getOriginalDoc, originalDocChangeEffect, uncollapseUnchanged, Chunk, diff, presentableDiff`

**Version.** `@codemirror/merge` is not installed (no entry in `package-lock.json`). Installed: view 6.44.3, state 6.7.6, language 6.13.1, `@lezer/highlight` 1.2.5. From memory, merge 6.x needs language ^6, state ^6, view ^6.17, `@lezer/highlight` ^1 and style-mod ^4.1, which fits. I could not look up the newest version. WP0:

1. `npm view @codemirror/merge version dependencies`, then install that version **exactly**, like lsp-client.
2. `npm ls @codemirror/state @codemirror/view` must show one copy each. Two copies break `instanceof` checks at run time.
3. Compare the export list above and `Chunk.build` / `Chunk.updateB` with its `.d.ts`.
4. Add it to `licences/THIRD_PARTY_LIBRARIES.md`, check the embed size budget, rebuild. Eight or more other apps import this bundle, so only add exports.

### 2.2 Which mechanism for what

| Need | Mechanism | Trap |
|---|---|---|
| peek, lens row, conflict bar | StateField -> `EditorView.decorations` | Block widgets from a ViewPlugin are not allowed. No vertical margins. Call `requestMeasure` when the height changes. |
| hints, swatches, blame text | inline widgets | implement `eq()`, or every update rebuilds the DOM |
| change bar, diff actions | `gutter({markers})` from a RangeSet | `initialSpacer`, or the text jumps on the first mark |
| minimap, sticky | ViewPlugin with DOM in `view.dom` | A pure scroll triggers no `update`: add a passive `scroll` listener that calls `requestMeasure({key,…})` |
| toolbars | normal DOM above the editor host | not `showPanel`: panels move the text and collide with the find widget |

- Never read layout in `update()`; use `requestMeasure({key, read, write})`. Skip when `clientWidth === 0`.
- **Tree:** draw with `syntaxTree(state)` and repaint when `syntaxTree(update.state) !== syntaxTree(update.startState)`. Call `ensureSyntaxTree(state, upto, 20)` only in idle time, never while scrolling or typing. Unparsed parts are drawn in the plain colour.
- **Colours for canvas:** resolve `--cs-syn-*`, `--cs-add`, `--cs-mod` and so on with `getComputedStyle(view.dom)` in a measure read, cache them, drop the cache on `settings` and scheme change. `watchEditorScheme` (`editor.js:106-122`) reacts to light and dark only; stage 1 must emit `settings` for theme changes too.

### 2.3 Change marks while typing

Use the package's own chunks instead of a second diff:

1. Base ready: `Chunk.build(baseText, doc, {scanLimit:500, timeout:200})`, for HEAD and, if different, for the index.
2. Each document change, in the StateField: `Chunk.updateB(chunks, baseText, newDoc, tr.changes, cfg)`. It recomputes only around the touched chunks.
3. Rebuild the RangeSet from the chunks. No worker: copying the document there costs more than the local update.
4. If one update takes over 8 ms, switch that tab to mapping marks through changes and rebuilding 300 ms after typing stops.

Gutter, peek, stage, revert and diff editor then always agree on what "one change" is.

Traps: `toA` and `toB` point past the final line break and can be document length + 1, so clamp. A pure insertion has `fromA === toA`. Compare in LF; build bases with `state.toText(raw)`.

### 2.4 Composing the new index text (pure, `change-model.js`)

```js
linesOfChunk(chunk, docA, docB) -> { a0, a1, b0, b1 }                  // zero-based, half-open
composeStage({ indexRaw, bufferText, range }) -> string                // index lines a0..a1 replaced by buffer lines b0..b1
composeUnstage({ indexRaw, headRaw, range }) -> string
baseLineFor(chunks, docA, docB, bufferLine) -> number | null           // for blame
```

Split the raw index text into lines **with their endings**. Kept lines keep theirs, inserted lines take the majority ending. The missing final newline is its own case. Tests: CRLF, mixed endings, no final newline, first line, last line, empty file, pure delete.

### 2.5 MergeView

- `new MergeView({a, b, parent, highlightChanges:true, gutter:true, collapseUnchanged:{margin:3, minSize:6}, diffConfig})`. The scroll container is `mergeView.dom`, not the editors, so height and scroll position belong there. Always call `destroy()`.
- Unified: `unifiedMergeView({original, mergeControls:false, highlightChanges:true, collapseUnchanged, diffConfig})`. Its "accept" only changes the original in memory; it does not stage anything.
- Read chunks in both modes with `getChunks(view.state)`. After staging, reload the left side: `originalDocChangeEffect` in unified, a normal change on `a` side by side.
- Both editors get language, `--cs-syn-*` highlight, font settings and `readOnly`/`editable`.
- Above 20,000 changed lines or 2 MB per side: patch text from `/git/diff`, read-only.

## 3. LSP additions

**Requests.** Keep `lspRequest(language, method, params, timeoutMs)` (`CS/lsp.js:1019-1051`) as the only path. It has its own ids and timer but no outside cancel. Change the last parameter to `timeoutMs | {timeoutMs, signal}`; on abort remove the pending entry, clear the timer, send `$/cancelRequest`, reject with `AbortError`. Do not use the library's single-target jumps for implementations.

`lspRequest` calls `lspEnsureClient`. Background features must check `lspClientState(language)==='ready'` first, so hints never start a server.

**Capability gate:** `lspSupports(language, name)` reads `conn.client.serverCapabilities[name]`; `true` or an object counts. Unsupported commands are hidden through `when`.

| File | Requests | Behaviour |
|---|---|---|
| `lsp-symbols.js` | `textDocument/documentSymbol`, `workspace/symbol` | Symbols 300 ms after typing stops, cancelled on the next key. Hierarchical or flat result -> `tab.symbols=[{name,kind,line,column,endLine,level,selection}]`, the shape of `scanDocumentSymbols` (`CS/outline.js:68-99`). Feeds outline, breadcrumbs (`core.js:1240-1280`), go to symbol, lenses. Project symbols: prefix `#` in the palette and Alt+T, 200 ms, from 2 characters, all ready servers. |
| `lsp-hints.js` | `textDocument/inlayHint`, `inlayHint/resolve` for tooltips | Visible range plus 50 lines, 250 ms after edit or scroll. Inline widgets mapped through edits; hints inside changed ranges drop at once. |
| `lsp-lens.js` | `textDocument/references` (`includeDeclaration:false`) | Visible functions and types only, at most 40, 2 parallel, cached per document version, refreshed on save. Row height is reserved at once, text appears when known, no "0" placeholder. A click opens the References panel (`CS/lsp-actions.js:529-574`). |
| `lsp-hierarchy.js` | `prepareCallHierarchy`, `callHierarchy/incomingCalls`, `outgoingCalls`, `textDocument/implementation`, `typeDefinition` | Bottom view with lazy tree and incoming/outgoing switch. One target jumps, several open a picker. Ctrl+F12, Shift+Alt+H. |

Extend `LSP_CLIENT_CAPABILITIES` (`lsp.js:44-67`): `documentSymbol.hierarchicalDocumentSymbolSupport`, `inlayHint.resolveSupport`, `callHierarchy`, `implementation.linkSupport`, `typeDefinition.linkSupport`, `workspace.symbol`, `workspace.inlayHint.refreshSupport`. Replace the refresh stub (`:1100-1101`) for `inlayHint` with a real reload.

**Server settings.** `workspace/configuration` answers `null` for every item (`:1102`), so gopls and TypeScript send no hints. Add `lsp-config.js` (pure) with `initializationOptions(language)` and `configuration(language, section)`: gopls `hints`, TypeScript `includeInlay*` preferences **[check]** key names against the installed servers. Pass it in `lspCreateClient` (`:139-175`).

| Server | Available |
|---|---|
| WasBas | documentSymbol and references (`internal/wasbas/lsp/server.go:215-234`); no project symbols, hints or hierarchy |
| Pyright | no inlay hints in the open-source server, so hidden |
| clangd, gopls, TypeScript | decided at run time by the gate |

**No server** (off, missing, starting, read-only: `lspAvailable` is false there, `:85-90`): regex outline and breadcrumbs, project symbols become a text search with a hint, no hints or lenses. Never an error message.

**SSH:** the bridge rewrites every JSON string (`SRV/code_studio_lsp_uri.go:145-148`), so new methods need no server change.

## 4. Git backend

Every new handler: `gitWriteRequest` for writes (`SRV/code_studio_git_sync.go:62-75`), paths through `codeStudioGitAddPath`, refs through `sanitizeGitRef` or the hash pattern, coded errors through `codeStudioRemoteError` (`SRV/code_studio_backend.go:128-178`), then `notifyWorkspaceChange`. All commands run as `git -C <root> --literal-pathspecs …`. With stdin use `b.Exec` as in `code_studio_git_patch.go:102-106`; extract `codeStudioGitInput(ctx, b, stdin, timeout, args...)`.

**stdout and stderr are merged** in both backends (`code_studio_handlers.go:1580-1588`, `code_studio_ssh_backend.go:671-672`). For exact content, compare the length with the blob size and otherwise answer `git_blob_unreadable`. Parse object ids with the hash pattern from the last line.

### `code_studio_git_file.go`

`GET /git/file?ref=&path=&known=` -> `{status, path, ref, blob, index_blob, mode, size, content, binary, truncated, missing, unchanged}`

- `ref`: `HEAD`, `:0` to `:3`, a hash, or a hash with `^`. Commits: `rev-parse --verify --quiet <ref>^{commit}`, `ls-tree -z <ref> -- <path>`. Index: `ls-files -s -z -- <path>`. Then `cat-file -s`, `cat-file blob`.
- Limit 2 MiB (`truncated:true`, no content). NUL or invalid UTF-8: `binary:true`, no content. Absent path or parent of a root commit: `missing:true` with 200.

`POST /git/stage-content` -> `{status, blob}`

1. `ls-files --full-name -s -z -- <path>`: exactly one stage 0 entry with mode 100644 or 100755, blob equals `expected_blob`; else 409 `git_diff_changed`. Untracked files use normal staging.
2. `check-attr -z filter working-tree-encoding -- <path>`: anything set -> 409 `git_filtered_file`; the UI then offers whole-file staging (LFS, crypt).
3. `hash-object -w --no-filters --stdin`: content already has the index form, and no filter program runs.
4. Check the entry again, then `update-index --cacheinfo <mode>,<blob>,<full path>`. The mode always comes from the server.

### `code_studio_git_graph.go`

`GET /git/graph?limit=200&skip=&q=&author=&path=&scope=all|head` -> `{commits:[{hash,parents,author,email,date,subject,refs:[{type,name,current}]}], head, default_hash, revision, more}`

- `log -z --date-order --decorate=full --max-count=<limit+1> --skip=<n> --format=%H%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%D%x1f%s HEAD --branches --tags --remotes --`. No stash refs. Limit at most 500, skip at most 20,000. An unborn HEAD gives an empty list.
- `q`: `--fixed-strings -i --grep=<q>`; 4 to 40 hex characters are tried as a hash first. `path` uses `scope=head` and `--follow`.
- `revision` is a hash over `for-each-ref --format=%(objectname)%(refname)`. If page 2 has another revision, the page restarts.
- `/git/show`: merge commits compare with the first parent (`-m --first-parent`), files get `old_path` for renames.

### `code_studio_git_refs.go`

| Route | Request | Commands and guards |
|---|---|---|
| `POST /git/undo-commit` | `{head}` | `codeStudioGitCheckRoot` (`git_sync.go:152`); on a branch, HEAD equals `head`, no merge/pick/revert running, not a merge commit, not published (`for-each-ref --count=1 --contains <head> refs/remotes` is empty). Then `update-ref -m "undo commit" HEAD <parent> <head>`, root commit `update-ref -d HEAD <head>`. Index and files stay untouched. Returns `{message, head}`. |
| `POST /git/commit` + `amend`, `head` | | Same head and published checks, then `commit --amend -m`. Merge commits may be amended. The empty path list plus `staged_only` amends the message alone. |
| `GET/POST /git/remote` | `{action:add\|set-url\|remove, name, url}` | `https`, `http`, `ssh`, `git@host:path`. Refuse leading `-`, `::`, control characters, passwords in the URL (`git_remote_url_invalid`). GET strips user info. |
| `GET/POST /git/tag` | `{action:create\|delete\|push, name, hash, message, remote}` | `tag [-a -m] -- <name> <hash>`, `tag -d`, push with the wrapper of `git_sync.go:125`. No force. |
| `POST /git/resolve` | `{path, action:mark\|ours\|theirs\|delete}` | Path must be in `ls-files -u -z`, else `git_not_conflicted`. `mark` reads the file and refuses remaining markers (`git_conflict_markers`), then `add`. `ours`/`theirs`: `checkout --ours\|--theirs`, then `add`; stage missing -> `git_stage_missing`. `delete`: `rm -f`. |

Codes: `git_commit_published, git_head_changed, git_operation_running, git_diff_changed, git_filtered_file, git_blob_unreadable, git_conflict_markers, git_not_conflicted, git_stage_missing, git_remote_url_invalid`.

**Tests** with `newStudioGitFixture`, `studioGitRun`, `studioGitCall` (`SRV/code_studio_git_integration_test.go:55-102`); the fixture insists on `git -C /workspace --literal-pathspecs`, optionally behind `env`. One round-trip test per file, plus one guard table (read-only, wrong method, bad path, bad ref) that asserts no command ran, like `TestCodeStudioGitReviewGuards`. Remove `/git/hunk` and its tests in WP-F, after the front end no longer calls it.

### Lane algorithm (`git-graph-model.js`)

```js
layoutGraph(commits, { seed: defaultHash, carry }) -> { rows:[{hash, lane, color, isMerge, segments:[{from,to,half:'top'|'bottom'|'full',color}]}], width, carry }
// carry = { lanes: [{hash,color,virtual}|null], nextColor }
```

1. Start: lane 0 waits for `seed`, colour 0, `virtual` (not drawn until reached). The default branch therefore stays left, as in the mock.
2. Commit `c`: `hits` = lanes waiting for `c.hash`. None: first free lane, next colour. Else its lane is the lowest hit.
3. Top: every hit draws to the commit's lane in its own colour. Other active lanes pass through (`full`). Clear the hits.
4. First parent: stays in the commit's lane and colour, even if another lane already waits for it; they join at the parent's row.
5. Further parents: draw to a lane already waiting for them, else open the first free lane to the right with a new colour.
6. Trim empty lanes at the end. Lanes never shift.

Colours: `--cs-graph-0` (accent) to `--cs-graph-7`, then 1 to 7 repeat. At most 12 lanes are drawn. With `q`, `author` or `path` the list has gaps, so rows show only dots. Tests: linear, branch and merge, octopus, two roots, paging equals one pass.

## 5. Local history

**Where:** the server's data directory, for local and SSH workspaces alike: `<Directories.DataDir>/code_studio/history.db` plus `code_studio/blobs/<aa>/<sha256>.gz`.

- Not in the user's repository: it would show up in Git, search and tools, and on SSH hosts we would leave files on foreign machines.
- Not in the desktop database: up to 256 MB would bloat it.
- Contents as files, not in SQLite: `dbutil.Open` runs an integrity check over the whole file on open (`internal/dbutil/open.go:84`).

```sql
versions(id TEXT PRIMARY KEY, ws TEXT, path TEXT, sha TEXT, size INT, source TEXT /*save|baseline|restore|agent|checkpoint*/, created_at TEXT, label TEXT)
blobs(sha TEXT PRIMARY KEY, size INT, stored INT)
-- stage 3: checkpoints(id, ws, turn, created_at, label), checkpoint_files(checkpoint_id, path, existed, sha, mode)
```

**Package** `internal/codehistory` (no HTTP): `Open(dir)`, `Record(ws, path, content, source)`, `List(ws, path, limit)`, `Get(ws, id)`, `PurgeWorkspace(ws)`, `Prune()`, `PutBlob`, `GetBlob`. Stage 3 adds only its two tables and uses the same blobs; pruning counts references from both.

**Recording:** after a successful write in `handleWriteFile` (`code_studio_handlers.go:270-274`) and in the agent tool (`code_studio_agent_tool.go:101-110`, `source=agent`). For a file with no version yet, read the old content **before** the write and store it as `baseline`. Later saves do not read first, which saves a round trip over SSH. Recording has its own 2 s limit, and its failure is logged and never fails the save.

| Rule | Value |
|---|---|
| Duplicate | same hash as the newest version: skipped |
| Merging | `save` within 60 s of the previous `save` replaces it, so autosave does not flood |
| File size | up to 1 MiB, text only |
| Caps | 100 versions per file, 30 days, 256 MB per workspace, oldest first; the newest version of a file always stays |
| Cleanup | on open, then at most hourly after a write; blobs without references are deleted |
| Workspace removed | `PurgeWorkspace` in `deleteWorkspace` (`code_studio_workspace_handlers.go:239`) |
| Rename | `handleMoveFile` updates the path, also for folders |

**Privacy.** Never stored: `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.kdbx`, `id_rsa*`, `id_ed25519*`, `.npmrc`, `.netrc`, `.pgpass`, `.git/**`, names with `secret` or `credential`, and content with a private key header. Directory 0700, files 0600. Excluded from backups through the exclude list of `addDir` (`backup_handlers.go:606`). Setting "Lokaler Verlauf" with "Verlauf löschen". Export `IsSensitivePath`, because stage 3 needs the same list.

**Endpoints:** `GET /history?path=` -> `{versions:[{id,sha,size,source,created_at,label}], skipped:''|'secret'|'large'|'binary'}`; `GET /history/{id}` -> `{path, content, …}`, only for the request's workspace; `POST /history/restore {id, expected_sha}` -> 409 `history_file_changed` if the disk differs. Reading works in read-only mode, restoring needs write scope. SSH workspaces keep the remote caller check through `backendFor`.

## 6. Work packages

| WP | Owns | Needs | Delivers |
|---|---|---|---|
| **0 Foundation** (first, alone) | `package.json`, lock, `scripts/codemirror-entry.js`, `scripts/build-codemirror.js`, `scripts/build-ui-bundles.js`, `module-loader.js`; `editor.js`, `core.js` changes of 1.0; the four foundation files; empty registered stubs and CSS files for all packages | stage 1 | exports, APIs, reserved shortcuts |
| **A Editor visuals** | minimap, indent, sticky, swatches, pairs, expand, snippets files; `code-studio-editor.css` | 0 | |
| **B Changes** | `git-base.js`, `change-*.js`, `blame-line.js`, blame part of `git-history.js`, `conflict-*.js`; `code-studio-changes.css` | 0, D | `tab.gitBase`, `change-model.js` |
| **C LSP** | `lsp.js`, `lsp-symbols/hints/lens/hierarchy/config.js`, `outline.js`, breadcrumbs; `code-studio-lsp.css` | 0 | `tab.symbols` |
| **D Git server** | `code_studio_git_*.go` and tests, Git parts of `code_studio_handlers.go`, all route lines, `/search` parameters | none | section 4 |
| **E History server** | `internal/codehistory`, `code_studio_history.go`, `/file` read and write handlers, agent tool, backup exclusion | none | section 5 |
| **F Diff editor** | `diff-*.js`, `git-review.js`; `code-studio-diff.css`; removal of `/git/hunk` | B, D | kind `diff` |
| **G Git view** | `git-graph*.js`, `git-commit-details.js`, `git-operations.js`, `git.js`, `git-repository.js`, list part of `git-history.js`; `code-studio-git.css` | D | view `history` |
| **H Timeline, viewers** | `timeline*.js`, `viewer*.js`, `markdown-preview.js`; `code-studio-viewers.css` | E | |
| **I Tasks, drag** | `todo-*.js`, `tab-drag.js`, `panels.js` | D (`/search`) | |
| **Z Integration** (last, alone) | 16 locale files, docs, bundles, screenshots | all | |

**Order:** 0, then A, C, D, E in parallel, then B, G, H, I in parallel, then F, then Z. G and H call `openEditorKind('diff', …)` with the shape in 1.6 before F is finished.

**Shared files:** D and E both edit `code_studio_handlers.go`, in separate functions; D adds the route lines for both. B and G both edit `git-history.js`; B first moves the blame part into `blame-line.js` and commits, then G starts on that file. Nobody but 0 and Z builds or commits generated bundles. Strings go to `C:\disposable\code-studio-dream\i18n\stage2-<wp>.json`; Z merges them.

Each package runs GitNexus `impact` before editing existing symbols and `detect_changes` before its commit. No push, no deploy.

**Acceptance**

| WP | Checks | Tests |
|---|---|---|
| 0 | One copy of state and view; other editor apps still load; CRLF file keeps its endings | existing `ui/code_studio_assets_test.go`, extended by the new exports |
| A | 20,000 line file: limits of 1.0 hold; matches the mock in light and dark | Node: minimap, indent, sticky models; one browser test |
| B | Marks follow typing; stage one of two neighbouring changes; revert is one undo step; split shows the same | Node: change and conflict models; one browser test |
| C | Go file shows outline, hints, counts; without a server the regex outline works and no error appears | Node: symbols mapping, config; one browser test with a fake server |
| D | Section 4 | Go only |
| E | Dedupe, merge, caps, secrets, purge, restore conflict, other workspace gets 404 | Go only |
| F | Edit on the right side marks the source tab dirty; undo works across both; both modes | Node: diff model; one browser test |
| G | Graph equals the mock; undo refills the message; published commit refused | Node: lanes; one browser test |
| H, I | PNG, SVG, binary, large, Markdown; drag to right and bottom; ignored folders absent from tasks | Node: viewer, timeline, todo models; one shared browser test |

Files stay below 600 lines. Do not add entries to the exception list in `ui/desktop_js_line_budget_test.go`. `lsp.js` (1,109 lines) must shrink: move symbols and configuration out.

## 7. Risks and decisions

| Topic | Decision |
|---|---|
| `Chunk.updateB` missing in the pinned version | `Chunk.build` 150 ms after typing stops, marks mapped in between. Nothing else changes. |
| Own diff, worker or package | Package chunks, main thread, time caps. One definition of a change everywhere. |
| Marks against HEAD or index | HEAD, as in SPEC; the index only decides "staged". |
| Staging with unsaved edits | Save first, without format actions. Staging unsaved text would let index and disk drift apart silently. |
| Hunk endpoint | Replaced by `stage-content` and removed. The client sends content, but path, mode and expected blob are checked by the server. |
| Rewriting published commits | Amend and undo are refused, without an override. No force push exists here. |
| Reference counts slow on large projects | Visible functions only, 2 parallel, setting to turn off. Two timeouts in a row pause them for that server until the next save. |
| Layout jumps from lenses | Row height reserved as soon as symbols are known. |
| MergeView cannot take an existing state | Bridge with annotation; undo stays with the source tab. The riskiest part, so F starts with it. |
| History leaks secrets | Name and content filter, 0600, not in backups, delete button. A secret in an ordinary file can still be stored; the setting text says so. |
| SSH latency | `known=` avoids repeated content, no read before later saves, blame once per HEAD. |
| `git grep -z` output format | **[check]** The separator after the line number may be NUL or a colon; D's test runs real Git and the parser accepts both. |
| Remote images in Markdown | Not loaded without a click. |
| Shortcuts | Alt+F5, Shift+Alt+F5, Alt+T, Ctrl+F12, Shift+Alt+H, Shift+Alt+Left/Right. WP0 checks them against the stage 1 command table. Ctrl+I stays free for stage 3; no Ctrl+Alt+letter, because that is AltGr on German keyboards. |
