# Code Studio: files, tabs, the editor and languages

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side: `internal/server/AGENTS.md` (Code Studio).

## Parts

- `documents.js` - Files in the tabs: open, restore, save queue, close, rename. `document-model.js` has the rules without DOM,
  `document-files.js` reads, saves and reloads with the server's `sha`, `document-notice.js` shows why a file cannot be read or
  saved. `session.js` stores what is remembered of a workspace, `session-model.js` has its rules, and `tab-restore.js` brings
  the tabs back.
- `recovery.js` - The file recovery status and searchable comparisons of drafts, local history and Aura checkpoints.
- `drafts.js`, `drafts-store.js`, `drafts-model.js`, `drafts-settings.js` - Copies of unsaved text in the browser, where they lie, their rules
  without DOM, and their rows in the settings. `sealing.js` and `seal-model.js` have the key and lock them, `sealed-values.js` and
  `session-names-model.js` do so with small values that name files. `closing.js` asks and waits before text goes, `tab-follow.js` moves and closes tabs when files
  move, go or are replaced, `desktop-files.js` opens files that come from the desktop.
- `tabs.js` - Tab strip with order, preview tab and duplicate-name labels. `tab-drop-model.js` has the places and halves a
  dragged tab can go to, without DOM, `tab-drag.js` the drag with mouse and finger.
  `tab-history.js` keeps navigation and recently closed files, `tab-picker.js` the list of tabs. `workspace-model.js`
  validates pin paths and `workspace.js` applies each workspace session.
- `panels.js` - Split editor (right/down) with two files or linked views of one tab and a divider for pointer and keyboard; the
  panes lie one above the other under 640 px.
- `editor.js` - CodeMirror and textarea editor views, linked-view sync for split panes, Ctrl+wheel zoom, syntax highlighting
  integration. `wrap-indent.js` indents wrapped lines.
- `marks-model.js`, `editor-marks.js`, `editor-gutter.js` - Marks at lines without DOM, in the editor, and their
  signs beside the numbers. `lens-model.js` and `editor-lens.js` own the rows above lines.
- `tab-doc.js`, `editor-static.js`, `doc-sources.js` - Text of a tab with or without an editor, coloured code
  outside of an editor, and the texts a comparison can show.
- `find.js` - Find bar on `find-model.js` and `find-marks.js`.
- What an editor shows besides the text, most of it with a model: `editor-features.js` (switches, commands, settings rows), `minimap.js`,
  `scroll-marks.js` (both from `setEditorMarks`), `editor-sticky.js` (head lines of the blocks around the view), `editor-indent.js`
  (guides), `editor-pairs.js` (brackets, partner of a JSX tag), `editor-swatches.js` (colours), `editor-expand.js` (growing selection).
- `snippets-data.js`, `snippets-model.js`, `editor-snippets.js` - Snippets, when they fit, and their place in the suggestions.
- `wasbas-words.js` - The names `../wasbas/wasbas-lang.js` colours in BASIC files. That script is part of this bundle too; the test
  `TestStudioWordsMatchReference` in `internal/wasbas/reference` writes and checks the names.
- `long-lines.js` - Corrects the height CodeMirror gives a very long wrapped line.
- `files-view.js`, `files-sections.js` - The files view: head, folder shown alone, the sections below the tree.
- `tree-model.js`, `tree-folders.js`, `file-tree.js`, `file-tree-rows.js`, `tree-edit.js`, `tree-filter.js`,
  `tree-drag.js`, `tree-menu.js`, `tree-job.js` - The tree: rows without DOM, reading folders, drawing and keys, one row,
  the name field, the filter, dragging, the menus, and the strip for work on many files.
- `file-actions.js`, `file-arrivals.js`, `file-moves.js`, `file-copies.js`, `tree-clipboard.js`, `file-move-model.js`,
  `file-uploads.js` - New, rename, delete, download; what arrives in a folder and the question about taken names; moving; copying
  and its way back; cut, copy, paste; their rules without DOM; files from the computer.
- `outline.js`, `timeline.js`, `timeline-model.js`, `timeline-versions.js` - Symbols of the open file; its commits and versions in
  one list; reading, comparing, restoring and deleting versions, their commands and the settings of the local history.
- `kept-text.js` - The one place that says why the local history kept no copy (`keptReasonText(reason)` for
  one file, `keptText(lost)` for the sentence of a notice).
- `viewer-model.js`, `viewer-source.js`, `viewers.js` - Files that open in a view instead of the editor: which one, by name
  and by first bytes; reading bytes and giving them back; the shared frame with its bar (`viewerFrame`), progress and failures. The views are
  `viewer-picture.js`, `viewer-media.js`, `viewer-pdf.js` and `viewer-bytes.js` (hex, and the first part of a long text).
- `beside.js` - The page beside a text (editor kind `beside`): one per file, for Markdown, tables and SVG.
  `markdown-model.js`, `markdown-render.js`, `markdown-pictures.js`, `markdown-scroll.js`, `markdown-view.js` make the Markdown
  page: blocks without DOM, safe HTML, pictures, scrolling with the text, the view. `csv-model.js`, `csv-view.js` make the table.
- `viewers-commands.js` - Commands and settings of these views.
- `problems-model.js`, `problems.js`, `problems-view.js`, `output.js` - Problems without DOM, with their marks, as a list; what tools printed.
- `symbols-model.js`, `line-scan-model.js`, `symbols.js` - The one list of symbols of a file, from the server or from the scan.
- `lsp.js` - Language server sessions: connect, restart, idle, `lspClientState`, `lspSupports`, `lspRequest`.
  - `lsp-protocol.js`, `lsp-config.js` - Languages, paths and addresses; what a server is told when it starts, and its settings.
  - `lsp-transport.js`, `lsp-workspace.js` - Messages and the requests of a server; the client for files and saves, changes on the disk.
  - `lsp-editor.js`, `lsp-status.js` - Completion, hover, Ctrl+Click and safe Markdown; close codes and the status item.
  - `lsp-actions.js`, `lsp-edits.js`, `lsp-versions.js`, `lsp-apply.js` - Shared by all actions; edits without DOM; whether the files are
    still the ones a change was worked out for; asking about and applying it.
  - `lsp-references.js`, `lsp-rename.js`, `lsp-fixes.js` - References, renaming, quick fixes.
  - `lsp-hints.js`, `lsp-counts.js` and their models - Parameter names and types between the letters; numbers of references above functions.
  - `lsp-places-model.js`, `lsp-targets.js`, `lsp-hierarchy.js` - Places from an answer; definition and the like; the view "Calls".
  - `lsp-settings.js` - Settings, switches and rows for hints and numbers.

## Contracts

### Unsaved text

What somebody typed never gets lost. Verify `ui/code_studio_keeps_text_browser_test.go` and `ui/code_studio_drafts_browser_test.go`
(one test for each way in which it once did), `ui/code_studio_sealed_browser_test.go`, and `{drafts,seal,session-names}-model.test.cjs`.

- Whoever asks first and waits afterwards compares again after the wait. `textMayGo(target, which, options)` in `closing.js` does
  it for every way out (tab, tabs, window, workspace): it waits for `tabWork(tab)` (saves, format, rename), says so after 300 ms,
  asks, and starts over while there is text the user has not given up. `given` holds what he has given up, word for word.
- `mutatePath(target, entry, request, { follow, replaces })` is the only way to change a path. It locks the tabs of the path, and
  of the file it replaces, in all windows of the workspace and waits for their saves. `follow` moves or closes the tabs before
  anything that waits goes on. A save during a rename is written afterwards, under the new name.
- A question before a file is replaced, deleted or moved takes `unsavedTexts()`: it also sees other windows and other tabs of
  the browser, and says where the text is. Text of another window stays there in its tab, as a conflict.
- Only `applyTabChanges()` in `tab-doc.js` changes the text of a tab, so marks, draft and auto save follow, on screen or not.
- Nothing that somebody typed lies readable in the browser, and names of files, projects and commands only where there can be no key. The key comes from
  `GET /api/code-studio/drafts/key` after signing in and stays in the memory of the page. A new thing to remember goes through
  `sealedValue()`; ids, sizes and switches may stay readable. `TestCodeStudioKeptTextIsLockedBrowser` reads everything that lies there.
  - No key (`sealTrouble()`: plain http, no vault, signed out): text lives as long as the page, the settings say why, and the browser asks
    before the page goes. Over http and without a vault names are stored readable beside the locked note (`<name>.readable`), or no tab would come back
    after a reload. With the key both are put together and the readable one goes.
  - WebCrypto answers too late for a page that is being left: `sealNow()` writes with bytes made beforehand, each used once.
- Drafts (`drafts.js`): every unsaved tab, commit message and message to Aura, also the one that waits while a commit is corrected, has a
  locked copy in the IndexedDB `aurago.codeStudio.drafts`, one second after the last key, every five seconds while somebody types on, and
  when the page is hidden or left. What the database has not confirmed by then also goes into `localStorage`, from where `listDrafts()`
  takes it. A copy is text, time and the `sha` it is based on, no undo steps.
  - It goes when the text is saved, taken back or given up, after 30 days, or as the oldest one above 50 MB. What is on
    screen is never trimmed. Files that hold secrets (`sensitive-model.js`) get none; keep the manual and the hint in the settings true.
  - Back again it is unsaved text with a quiet notice, "Discard" is one undo step. Another `sha` on disk is the usual conflict.
  - Each page (tab of the browser) writes copies of its own. Independent edits to one file in a second window on the same
    page get a separate key too. Before it takes, replaces or deletes one of another page it asks over a
    `BroadcastChannel` whether the text is on screen there. Of texts nobody shows, the one of this page comes back, else the
    newest readable one. Opening or comparing keeps the original IDs. Keep other copies for comparison.
    Retire a previous key by ID only after both writes commit. The new copy names the keys and IDs it replaces (`replaces`), so
    that giving up its text retires them too: a page can end between writing the new copy and removing the old one.
  - Check sensitive paths and private key content before storing, including the last flush. A rejected edit leaves a prior safe copy alone.
  - Recovery combines local draft metadata with `GET history?recovery=`. Read a text only on demand. Save a separate copy with
    `createOnly`, ask before discarding an unshown draft, and recheck ownership. Verify `ui/code_studio_recovery_browser_test.go`.
  - What this key does not open is ignored, goes after its 30 days, and is counted in the settings, which have a switch and "Delete all drafts".
  - Only pages with AuraGo's origin get the key. A frame with foreign code runs without `allow-same-origin` or on another port, always.
- A file with two looks (`viewer-source.js`, `beside.js`) keeps its text as well. `openAsPicture()` asks with `textMayGo()`, `openAsText()` reads
  a file only when the tab has no text yet. An SVG with a draft comes back as text (`readWithDraft`). The page beside a text holds nothing of its
  own: it goes without a question, stays while the text stays, and a file has one at most. Verify
  `ui/code_studio_views_keep_text_browser_test.go`.
- Whoever lets the server write files calls `filesChangedOnDisk(paths, { gone, followed, head })` once for the whole action, and
  nothing else. Every window on the workspace gets the event `files-changed` (no `paths` = many, `followed` = the page has moved
  along, `head` = other commits may be checked out); tabs, tree, search, tasks, projects, index, Git and language servers each
  listen for themselves, so nothing is asked twice. Only `file-watch.js` listens to the events of the server. Verify
  `TestCodeStudioOneRequestForAChangeBrowser` (it counts the requests of each action) and
  `TestCodeStudioFilesWrittenElsewhereBrowser`.
- Files that come from the desktop belong to this computer. The desktop asks `showsThisComputer(windowId)` before it takes a
  window for a file. A window with an SSH folder hands a dropped file on, another or a new window opens it (`desktop-files.js`).
  In a window that starts, files keep their order and wait for `tabsKnown`, not for the text of every tab (`desktop-files.test.cjs`).

### Files, tabs and editor

- Names of new files, new folders and renames are typed in the tree (`[data-tree-name]`), never in a
  dialog. The server decides whether a name is taken: a new file and an upload send `create_only`, a move or rename replaces
  only with `replace`, and nothing reads the folder before. A new folder looks at its folder, because the server answers "done"
  for one that exists. A refused name stays in the field with the reason below it.
  - A name that is taken is asked about once (`askAboutTakenNames`: replace, keep both, skip, for all). Nothing is replaced
    without that answer. Moves and uploads go through `bringIntoFolders` (`file-arrivals.js`); a 409 `file_exists` leads to the
    question, which names unsaved text of that file in every window (`unsavedTexts`). What was replaced is named by the answer
    that replaced it. Folders are never merged. What was replaced or deleted comes back through the local history, a move
    through the way back.
  - A copy is one request for each entry (`POST /file/copy`); the server makes it whole or not at all. The names in its answer that
    are `missing`, `changed`, `skipped` or `left` are said. Undo deletes a copy only while size and time of every file in it are as
    they were, else it stays and is named. The clipboard of the tree belongs to the page, not to the system, and is good for one
    workspace. After pasting the new row has the focus. Verify `TestCodeStudioCopyFilesBrowser`.
  - Every action keeps `requestsOf(target)`: when the workspace changes in the middle it stops and says how far it came
    (`keepUndo` or `showNotice`). Reasons of a failure go through `errorText`, never as raw browser text.
  - `readTreeFolder` is the only reader of a listing (`treeCache`); the newest request of a folder wins. Changing
    `currentPath` changes `files` at once. Folders that hold one folder share a row; it is drawn when the whole chain is known.
  - `drawTreeRow` runs for every row on every scroll step: write only what differs (`view.drawing`), and keep the actions of
    a row `display: none` until hover or focus. The page has thousands of rules, so each element costs.
  - The filter searches the loaded folders and `projectIndex`. The heights of outline and timeline are shared by all windows
    (`aurago.codeStudio.files.v1`), whether they are open belongs to the arrangement of the window.
  - Verify `tree-model.test.cjs`, `file-move-model.test.cjs`, `timeline-model.test.cjs`, `outline.test.cjs` and
    `TestCodeStudioFilesBrowser` (its two workspaces are in `ui/testdata/code-studio-files-lab.js`).
- Files with a view:
  - Such a tab is a source tab with `tab.problem = { kind: 'view', view, mime, size, stamp }`, so it is never saved or searched,
    and it restores, splits, renames and closes like every file. `tabView(tab)` names the view, `tabProblem(tab)` is null for it.
    `readTabFile()` asks `readViewedFile()` first; `openFile(path, persist, onReady)` with a place opens the text of an SVG.
  - Nothing of a file is read to say that it is large: the size comes from the listing, `readBytes()` stops the download at the
    bytes it needs, and a view asks before it loads more than `VIEWER.LIMITS`.
  - Everything a tab holds outside the page (blob URLs, documents, downloads) goes through `keepForTab()`/`tabBlobURL()`;
    `releaseTab()` ends it with the tab or with the next version of the file. The page itself stays with its tab.
  - An SVG is shown by `<img>` only and with the `data:` address of `pictureAddress()`, never a `blob:` one: opened in a tab of its own,
    that would run its scripts as AuraGo. A Markdown unit (`renderMarkdownUnit`) passes the one DOMPurify gate, `cleanMarkdown`, before
    it reaches the page: no ids, classes, styles, frames, forms or addresses that load. Remote pictures wait for one click per file, go
    out without a referrer, and never ask the server of AuraGo. Cells of a table are `textContent`. Keep a case in
    `ui/testdata/code-studio-viewers-lab.js` for every new way in.
  - The Markdown page keeps the blocks that did not change (`view.places` leads from an element to its line), so typing neither moves it nor
    loads its pictures again. `markdown-model.test.cjs` compares partial with full results over random edits.
  - Long work on a table runs in slices (`createReader`, `createSorter`); only the cells near the window exist.
  - Verify `viewer-model.test.cjs`, `csv-model.test.cjs`, `markdown-model.test.cjs`, `TestCodeStudioViewersBrowser` and `TestCodeStudioHostileFilesBrowser`.
- The timeline takes its rows from `GET /history` and `git log`; the saves of the window stand in where the server keeps none. A version
  opens through `compareVersions()`, a comparison like every other one (`openDiff`) with a source `{ type: 'history', id }`: beside
  the file, which is edited there, or beside a newer version. A commit opens through `openGitCommitFile`. `comparedVersions(tab)` says
  which version a comparison is about, for its head, its menu and `history-restore`. Restoring is one undoable edit in an open tab
  and `POST /history/restore` with `expected_sha` for a closed file.
- Rows of the tree are `role="treeitem"` with one tab stop: arrows, Home, End, Enter, F2 and Delete work, a right click opens the
  menu. What is made or uploaded goes into `targetDirectory()`, the selected open folder.
- Tab/menu rebuilding follows structure, selection and dirty-state transitions. Keep pinned file tabs first, persist only their
  open paths in the workspace session and exclude them from bulk close. Close Saved also skips virtual, dirty, saving and moving
  tabs. Explicit close keeps the normal draft guard. Ctrl+Shift+E searches open and recently closed tabs. Alt+Shift+T reloads
  the last closed file from disk. Retain at most 20 closed paths with selection offsets in memory, never discarded buffers.
  Alt+Left/Right navigates open tabs and line jumps. Reset both histories on workspace change. Verify
  `TestDesktopCodeStudioTabNavigation`, `TestDesktopCodeStudioTabSplitAndFallback` and `workspace-model.test.cjs`.
- Editor strip and crumbs: `openFilePreview()` shows a file in the one preview tab (italic), which typing, a double click, pinning
  or `openFile()` keeps. Tab elements are persistent. The last crumbs are the symbols at the caret (`crumb-model.js`); their list
  keeps only the rows around the visible part in the page. Verify `TestCodeStudioEditorTabsAndCrumbsBrowser`.
- A dragged tab is known by its own type (`TAB_DRAG_TYPE`), never by plain text, so files from the tree or the computer keep their
  ways and see no zones. The zones lie over the editors only while a tab is dragged; `panesAfter` (`tab-drop-model.js`) decides
  what a drop does and `arrangeSplit` does it, for the menu of the tab and the commands as well. The tab leaves its place only
  with the drop: outside, with Escape or when it was closed on the way nothing changes. A finger holds it 380 ms; letting go
  without a move opens its menu. What must not scroll or click then is stopped at the window and the document, because the frame
  of a desktop window lies over the strip. Verify `TestCodeStudioTabDragBrowser` and `tab-drop-model.test.cjs`.
- Save, Save All and Run share a per-tab serialized save queue. A completion clears dirty state only for the saved buffer; later
  edits remain intact. Rename/delete wait for pending saves; a save meanwhile is written after the path change. Run retains its
  document and stops after a failed/superseded save or a removed/renamed document.
- Keep editor rendering incremental. Textarea content updates synchronously; syntax highlighting coalesces at 100 ms and is
  cancelled on disposal. Zoom measures both split views. Responsive rules use the inline size of the window, and reduced motion
  disables app/overlay animations.
- Split Right/Down can show two files or two synced CodeMirror views of one tab (`tab.view`, `tab.secondaryView`, `tab.views`).
  Focusing an already visible file from tab navigation preserves both panes. `renderEditor` re-applies the split on tab changes.
  `destroyTabView` retains editor state, selection and scroll while disposing view DOM/listeners; closing a tab releases
  snapshots. CodeMirror presentation is reconfigured through a compartment. Only the primary pane owns history; secondary
  undo/redo commands use that history. AI context uses the last focused pane's selection.
- A block widget never stands behind a line (`side` > 0) that another one follows: the next key there would delete the line break. Use
  `rowBelow()`. Only real keys show it, a `dispatch` does not: `TestCodeStudioRealKeysBesideDrawnRowsBrowser`.
- What a feature shows or changes in an editor goes through the shared parts, never through its own gutter, field or
  copy of the text; the head comment of each part shows the calls. `setEditorMarks` keeps marks by line through typing, undo,
  split panes and tabs in the background; an owner sets them again on `editor-mount`. `registerGutterSign` draws them in the
  lane `signs` (left of the number, always 20 px, one sign per line, lowest `order` wins, shared with the problem dots) or
  `bar` (right of it, no width), so the text never moves. The numbers (`gutterNumbers`) open the menu of the `signs`. `registerLensProvider` adds rows above lines, `tabDoc` and
  `applyTabChanges` read and change a tab with or without an editor, `registerDocSource` names texts to compare. State fields
  and effects are made once per CodeMirror module with `onceForEditor`.
- A key in an editor reads no whole text and lays out nothing outside of the editor (`contain` in `css/code-studio-marks.css`);
  tabs, notice and status bar are drawn once per frame (`drawEditorState`). What needs the whole text waits for a pause. Verify
  `TestCodeStudioEditorFoundationBrowser` and `marks-model.test.cjs`, `lens-model.test.cjs`, `editor-marks.test.cjs`.
- Whoever has places in a file gives them to `setEditorMarks(tab, source, marks)` with a `tone`; the scroll bar and the minimap
  draw every source that has one (`markLayers` in `minimap-model.js` knows the tones and their lane). No part draws there itself.
- What an editor shows besides the text is registered with `registerSwitchedExtension(name, key, extension)` and a key in
  `EDITOR_FEATURES`. It must do nothing for a key that changes one row (`editorMoved(update)`), read heights through
  `lineBlockAt` and divide them by `view.scaleY`, and stay off in `isHugeText`. The head lines cover the text: scrolling to a
  place goes through CodeMirror's `scrollIntoView` or `findScroll`, which know `stickyHeight(view)`. Bracket colours are
  `--cs-bracket-1/2` for each colour theme; `TestCodeStudioBracketColors` measures contrast and distance. Verify
  `TestCodeStudioEditorVisualsBrowser` and `node --test` for the models `minimap`, `sticky`, `indent`, `color`, `expand`, `snippets`.
- Snippets repeat nothing that CodeMirror's language packages bring, begin with a label without spaces and stay out of strings and
  comments. `snippets-model.test.cjs` checks every entry.
- The find bar lies in the focused pane. `find-model.js` finds and replaces without DOM, bounded in time and number;
  `find-marks.js` marks the text. The file decides whether Tab writes a tab or spaces (`indent.js`), the settings only when it does not say.
  A status item says in `short` what stands there on a phone and where it is narrow (`status-fit.js`): no word is cut. Verify
  `TestCodeStudioEditorFindAndStatusBrowser` and `TestCodeStudioRunStatusBrowser`.
- The code starts at `DEFAULT_EDITOR_FONT_SIZE` (13 px); only another size is stored (`editorFontSize` with `editorZoomExplicit`).
- The window receives the office app context (`officeAppContext` in `menus-and-routing.js`): it uses `setWindowBeforeClose`,
  `registerSessionAction` and `notify`; menus and questions are its own. Modified tabs block tab close, close-others/all, window
  close and leaving the page until the user has answered.

### Problems and languages

- Problems and Output take text from checks and language servers. `problems-model.js` (pure) groups, filters and strips colour
  codes; names are written from the project root on, never as `/workspace/...`. Lists draw only the rows in sight. A check that
  fails without a readable problem is not called clean and leads to the output. A check that ends after the window has left its
  workspace reports nothing. Verify `TestCodeStudioProblemsAndOutputBrowser` and `problems-model.test.cjs`.
- Language server sockets: `lsp-status.js` maps every close code. After 4401 (signed out) and 4403 (not allowed) nothing connects
  again by itself, after 1012 (new settings) once. While the container is away a server waits for it and never starts it; a click on
  its status item does. The status bar shows the reason.
- What nobody asked for (symbols, hints, numbers) never shows an error: when a server is missing, slow or fails, the scan goes
  on and what may be wrong disappears. What somebody asked for always answers: a jump, a list, or one sentence.
  - Who asks for symbols reads `symbolsOfTab(tab)`; what only stands there (outline, crumbs, rows) reads `shownSymbols(tab)`, null while a
    long file is read in pieces, and draws again on the event `symbols`. A key reads its line again and no other. Verify
    `TestCodeStudioPartsOfALongFileBrowser` and `line-scan-model.test.cjs`.
  - The rows for the numbers are reserved as soon as symbols are known and a server may come, so an answer never moves the
    text. At most two questions for references run at a time in all windows, only for lines on screen; two timeouts in a
    row pause them until something is saved.
  - Every answer is checked against tab, path, text and workspace before it is drawn. Pass `signal` to `lspRequest`.
  - An unknown setting is ignored by a server without a word: check a new one in `lsp-config.js` against the real server and
    record the answer in `ui/testdata/code-studio-lsp/` (its README says how).
  - Verify `TestDesktopCodeStudioCodeIntelligenceBrowser`, `TestDesktopCodeStudioWithoutLanguageServerBrowser`,
    `TestDesktopCodeStudioLSPBrowser` and `lsp-*.test.cjs`, `symbols-model.test.cjs`.
- C and Rust reuse the parsers of CodeMirror. The first visit to the container opens its `hello.*` samples as tabs.
- JavaScript family: the ids `javascript`, `jsx`, `typescript`, `tsx` (`languageForPath`) choose the CodeMirror dialect. Problems come from
  `node --check` or the TypeScript compiler of the project, else of the runtime; `npx --no-install` finds no global binary: never use it.
- WasBas: `.bas` is `wasbas` (no CodeMirror mode), checked with `wasbas-dev check .`. Format Document asks the language server, because the
  image has no formatter; `lsp-fixes.js` takes the fixes a finding carries in `data`. Verify `lsp-protocol` and `outline-wasbas.test.cjs`.
- Hover boxes never lie on the bar at the selection: they get what `besideSelectionBar()` leaves of the space.
