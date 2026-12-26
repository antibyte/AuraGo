# Code Studio

## Purpose

The IDE of the Virtual Desktop: files, editor, viewers, Git, search, terminal, problems, Aura and previews over one workspace
in the managed container or in a folder reached over SSH. A deck in the title bar of the window, a rail and three docks
surround the editor. Every region is a registered view, every action a registered command.

## Ownership

This folder owns the front end. Its style sheets are `ui/css/code-studio*.css`, its texts the `codeStudio.*` keys of
`ui/lang/desktop/`, its tests `*.test.cjs` beside the parts and `ui/*code_studio*_test.go`. The server owns access, paths,
Git, language servers, terminals and the container: `internal/server/AGENTS.md` (Code Studio), `internal/desktop/AGENTS.md`
(image, container, network) and `internal/codehistory` (kept versions). Checks in the page only complement it.

All parts are concatenated into one closure, in the order of `scripts/build-ui-bundles.js`: `core.js` opens it, then the
shared parts, then each feature with its model before its consumers, and `app.js` closes it with `window.CodeStudioApp`.

- `core.js` - Window lifecycle (render/dispose), the state of a window, path helpers. `policy.js` says what
  a read-only desktop or a starting container locks. `number-text.js` writes numbers, sizes and counted texts.
- `api.js`, `extensions.js`, `dom.js`, `icons.js`, `dialog-layer.js`, `dialogs.js`, `error-text.js`, `theme-tokens.js` - Requests,
  registries and events, keyed DOM helpers with `emptyPage`, icon set, how a dialog lies in its window, small dialogs, sentences
  for error codes, code colours and density.
- `app.js` - `window.CodeStudioApp`, what the desktop and the tests may call.
- `layout-model.js`, `layout.js`, `dock-head.js`, `deck.js`, `status.js`, `breadcrumbs.js` - Dock arrangement without DOM, the
  drawn frame, the deck, the status bar and the path above the editor. `crumb-model.js` finds the symbols around the caret,
  `indent.js` the indentation of a file.
- `overlay-model.js`, `overlays.js` - Popovers, menus and bottom sheets with one stack per window.
- `commands.js`, `command-words.js`, `shortcut-keys.js`, `shortcuts.js`, `shortcut-sheet.js` - Command registry and menus, other
  words for commands, key model, key handling and the overview of all shortcuts with its search.
- `palette-model.js`, `command-palette-sources.js`, `command-palette.js` - Ranking and prefixes without DOM, what the command
  search finds, and its window. `palette-query-model.js` reads what was typed and merges late results. `project-index.js` owns the
  list of files and `project-index-model.js` the search for symbols.
- `row-list.js`, `undo-notice.js`, `undo-model.js` - Long lists, notices, the way back after discarding, deleting and replacing.
- `long-press.js` - A resting finger opens what the right button opens, everywhere in the window: iPhones send no `contextmenu`.
- `documents.js` - Files in the tabs: open, restore, save queue, close, rename. `document-model.js` has the rules without DOM,
  `document-files.js` reads, saves and reloads with the server's `sha`, `document-notice.js` shows why a file cannot be read or
  saved. `session.js` stores what is remembered of a workspace, `session-model.js` has its rules, and `tab-restore.js` brings
  the tabs back.
- `drafts.js`, `drafts-store.js`, `drafts-model.js`, `drafts-settings.js` - Copies of unsaved text in the browser, where they lie, their rules
  without DOM, and their rows in the settings. `sealing.js` and `seal-model.js` have the key and lock them, `sealed-values.js` and
  `session-names-model.js` do so with small values that name files. `closing.js` asks and waits before text goes, `tab-follow.js` moves and closes tabs when files
  move, go or are replaced, `desktop-files.js` opens files that come from the desktop.
- `place-model.js`, `place.js` - Whether a window is still where a question or an action began.
- `lost-answer.js` - The one rule for an answer that got lost (`LOST.isLost()`); nobody writes a second list of codes.
  `file-lost.js` looks at the folder after such an answer, `git-lost.js` at the repository.
- `container-start-model.js`, `container-start.js` - What the server says about the container and what follows from it;
  the one start for all windows, requests and connections that wait for it, its question and its notes.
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
- `search.js`, `search-results.js`, `search-model.js`, `replace.js`, `replace-result.js` - Search view: form and requests, the
  list, its rules without DOM, replacing, and what is said and undone afterwards.
- `todo-model.js`, `todo-store.js`, `todo-view.js` - Tasks in the code (TODO, FIXME ...): what counts as one, without DOM;
  the list of each workspace, shared by view and start page; the view with its chips, filter and commands.
- `git.js` - Source control view: frame, notes and locks; its head comment names the duty of every `git-*.js` part.
  `git-repository.js` owns the state, the repositories and the one way to change something (`gitMutation`), `git-model.js` the
  rules without DOM. `git-note-files.js` writes the messages that name files, `git-programs.js` asks about programs of a repository,
  `git-programs-seen.js` knows what of them was in view.
- `git-question.js` - Everything around a question about a repository. `git-message.js` - The text in the commit box while Git brings its
  own. `git-aside.js` - Changes that a pull puts aside; its steps belong to the page.
- `git-operation-model.js`, `git-operation-start.js`, `git-operations.js` - Merge, rebase, cherry-pick and revert: rules without
  DOM; the question before and the sentence after; going on, leaving a commit out, giving up.
- `change-model.js`, `git-base.js`, `change-gutter.js`, `change-peek.js`, `change-stage.js` - What differs from the last commit:
  rules without DOM, HEAD and index of an open file, the bars, the old lines, and staging one change.
- `git-blame.js`, `blame-line.js` - Who wrote a line: the gutter, the text behind the line of the caret, the card.
- `conflict-model.js`, `conflict-editor.js` - Merge conflicts: finding them without DOM, colours, buttons and the bar above the
  editor. Both versions side by side are a comparison.
- `diff-open.js` - The ways into a comparison (`openDiff(left, right, …)` and what the lists, menus and commands call).
  - `diff-model.js`, `diff-compare.js` - Its rules without DOM (pairs, what is offered, counts, the way on); which lines differ.
  - `diff-editor.js` - The editor kind `diff`; its head comment names the parts and what `tab.diff` holds.
  - `diff-sides.js`, `diff-live.js` - Where the texts come from; the side that is the file itself.
  - `diff-view.js`, `diff-rows.js`, `diff-gutter.js`, `diff-align.js`, `diff-overview.js` - Two columns or one, what stands
    between the lines, the numbers and buttons beside them, equal heights, the scroll bar with the changes.
  - `diff-head.js`, `diff-actions.js`, `diff-commands.js`, `diff-find.js` - The row above it and the pages without lines; one
    change, whole files, the next file; commands; find and replace.
  - `diff-patch.js` - Files over the limit: the patch of Git, read-only.
- `patch-model.js`, `patch-rows.js`, `patch-view.js` - The one drawing of a patch, for the three places that show one: its files, rows
  and folds without DOM; how a row looks; the read-only editor. `git-patch.js` is the page of a stash or a commit, `git-commit-tab.js`
  what stands over the patch of a commit.
- `change-commands.js` - The commands of these parts and their entries in the menu on the text.
- `git-history.js` - The view with all commits: reading, following what others change, notes. `git-graph-model.js` has lanes, colours,
  paths and labels without DOM, `git-history-pages.js` the pages that come and go. `git-history-rows.js` draws rows and graph,
  `git-history-filter.js` search and filters, `git-history-details.js` the chosen commit.
- `git-amend.js`, `git-tags.js`, `git-remotes.js` - Correcting or undoing the last commit; tags; servers, and the list dialog both use.
- `aura-*.js` - The chat with Aura; each head comment says for what. Without DOM: `aura-model.js` (events to a turn), `aura-text-model.js`
  (what is shown of a text, and its limits), `aura-history-model.js` (what the server and what this page knows), `aura-context-model.js`
  (what goes along). `aura-log.js` draws the conversation, `aura-session.js` sends and stops, `aura-elsewhere.js` hears other pages.
- `sensitive-model.js`, `ai-model.js`, `ai-api.js`, `ai-activity.js` - The AI in the editor: which files and keys never leave the page;
  limits, codes and ways out, without DOM; requests and state; what is running. `file-watch.js` has the event
  `files-changed` and hears what others write to the disk.
- `hidden-signs.js`, `hidden-signs-view.js` - The one rule for characters that nobody sees or that turn a text around. Whatever a model
  or a project wrote goes through it before somebody agrees to it. `name-view.js` - Names in markup, titles and rows of any width. `seen-model.js` - Which rows were in view. `edge-marks.js` - The mark where a line goes on.
- `terminal*.js`, `project*.js`, `run*.js`, `tools*.js`, `missing-bar.js`, `test*.js`, `port*.js`, `clone-*.js`, `publish*.js`,
  `container-update*.js` - Read `RUNS.md`. `dap-*.js`, `debug-*.js`, `breakpoint*.js` - Read `DEBUG.md`.
- `checkpoint-*.js`, `change-card.js`, `fix-*.js`, `review-*.js`, `git-ai.js`, `pull-request.js`, `inline-edit*.js`, `ghost-*.js`,
  `editor-ghost.js`, `selection-bar*.js`, `floating-bar.js` - Read `REVIEW.md`.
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
- `workspace-model.js`, `workspace.js`, `workspace-errors.js`, `workspace-menu.js`, `workspace-connect.js`,
  `workspace-connect-form.js`, `workspace-connect-folders.js` - Container and SSH folders: calculations, connection with
  banner and switching, cause and remedy of a failure, the menu, and the connect dialog with its list, its form for a new
  computer and its folder side.
- `preview-model.js`, `preview.js`, `preview-view.js`, `preview-sources.js` - The HTML preview and what else its dock can show.
- `start.js`, `start-lists.js`, `start-model.js` - The start page: headline, field for Aura and keyboard; its
  lists; its sentences and tasks without DOM. "New project" on it is in `project-start.js`.
- `settings.js`, `settings-view.js`, `settings-appearance.js`, `settings-ai.js`, `format.js` - Stored settings and
  their effect; the settings tab with search, reset and simple rows; theme cards, code sample and the command "Color theme"; the
  model of Aura and what she may read; formatting a document.
- Style sheets: `code-studio-base.css` has the tokens and shared classes, `-colors.css` the colours of the code,
  `code-studio.css` the frame, `-deck.css`, `-chrome.css` (tabs, crumbs, status bar), `-overlays.css` and `-notice.css`
  the shared surfaces; every view has its own sheet. The app loads them as `css/code-studio.bundle.css`; a new sheet goes into
  its list in `scripts/build-ui-bundles.js` and into `desktopAppMaterialsViaTokens` in `ui/desktop_app_materials_test.go`.

## Local Contracts

### What a next maker breaks first

- One function scope: a second function of the same name replaces the first without a message, in every part.
  `names.test.cjs` finds pairs. `node --check core.js` alone always fails, because `app.js` closes the closure.
- Function declarations are hoisted across the closure; a `const` or `let` belongs to the part that uses it and is only read after
  the bundle has loaded, except by parts further down. What is needed from outside is exposed at the end of `app.js`.
- `state` is the window at hand only during synchronous work (`runWithInstance`, `bind`, `bindInstance`, `runAsyncStep`). Async handlers
  capture their instance, reject disposed/superseded requests and bind UI updates after awaits, timers and `requestMeasure()`.
- A question belongs to the place it was asked about: window, workspace, repository, branch, commit, list of files. When one of them
  is another one at the moment of the answer, nothing happens and the user reads why. An undo and an "again" button that is pressed
  later follow the same rule. Take the place **before** the question, never after it. There is one core, `stillAt()` in `place.js`:
  - `sameWorkspace(target)` for whoever only waits, `requestsOf(target)` for whoever sends requests: `ask(request)`, `ask.here()`.
  - `gitOwnerLive(target, review)` for the panel of a repository, `gitSteps()` for an action of several Git requests.
  - `gitPlace()` with `askForGit()` around every question about a repository, `gitChangesStay()` when files belong to it, and
    `whileGitStays()` for a button that is pressed later. `gitMutation(…, { place })` says the same when the server refuses.
  - `askSurely(ask, request, landed)` or `SURELY.*` for whatever changes files. `mutatePath()` binds rename and delete to their window.
  - A dialog registers its way to close in `target.questions`: `cancelQuestions()` gives up those of a workspace or repository that is left.
  Verify `place-model`, `git-place`, `editor-requests`, `requests` and `window-steps.test.cjs`, and `ui/code_studio_place_browser_test.go`.
- An answer that got lost (`LOST.isLost()`: timeout, broken connection, `may_have_changed`) is no failure: the server may have done it.
  Read the state again before anything is said (`SURELY`, `landed` of `gitMutation`), say what is true, and offer the undo when it is
  possible. When nobody answers, say that it is not known. Never send the same change again by itself. Verify `file-lost.test.cjs`.
- `shellPart()` answers null when a window is closed or not built; only `render()` writes the frame, because it also wires it.
- No path loses text or claims a save that did not happen (`document-files.js`, rules without DOM in `document-model.js`). Every
  read keeps the `sha` of the server, every save sends it as `expected_sha`. A 409 `file_changed` leaves text and disk alone and
  shows a notice in the editor with load from disk and overwrite; undo brings the own text back after taking over. A clean file
  follows the disk when the window gets the focus. `tab.modified` compares with the saved text and is false again when the text is
  the same. Line ends of the file stay. Only a missing file loses its tab, and one line says so; every other failure keeps the tab
  with the reason and a way to try again. A save without an answer counts as not saved. A tab that nobody typed in is not unsaved, also
  when its file has gone: it says so, closes without a question, and "Save all" does not write it. Verify
  `TestCodeStudioEditorKeepsFilesSafeBrowser` and `document-model.test.cjs`.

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
  - Each page (tab of the browser) writes copies of its own. Before it takes, replaces or deletes one of another page it asks over a
    `BroadcastChannel` whether the text is on screen there. Of texts nobody shows, the one of this page comes back, else the
    last typed one.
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

### Frame, views and commands

- Parts register what they add while the bundle loads (`extensions.js`): `registerView`, `registerCommand`, `registerStatusItem`,
  `registerEditorExtension`, `openEditorKind`, `registerStartSection`, and `on`/`emit` for events. Menus, palette, shortcuts and
  buttons call `runCommand(id)`; `unavailableReason(id)` is the one place that says why a command is locked. A command that
  changes something or runs code registers with `writes: true`, so a read-only desktop locks it everywhere. A view is built once
  and is neither moved nor built again when docks, layouts or views change, so drafts, scroll positions, terminals and the preview
  frame stay.
- The frame follows `layout-model.js` (pure, no DOM): docks `left`, `right` and `bottom`, remembered layouts `code`, `debug` and
  `review`, zen mode, and the widths 900 px (right dock lies over the editor) and 640 px (both side docks do). The container
  queries in `css/code-studio*.css` use the same numbers; `TestCodeStudioStylesFollowTheLayoutModel` compares them. Verify
  `TestCodeStudioSurface*Browser` and `layout-model.test.cjs`.
- The deck lies in the title bar slot of the window (`setWindowTitlebarSlot`) and is
  the first row of the app where the slot is refused. It gives way in measured steps and never overlaps.
- Every menu entry, palette entry and shortcut is one command of `registerCommand`; `STUDIO_MENUS` in
  `commands.js` only names ids. A command missing from the menus belongs in the exceptions of `commands.test.cjs`
  with a reason. Other words people use for a command, German and English, stand in `command-words.js`.
  A command with `when` also gets `why: () => text`, a short sentence that menus, the search and the shortcut show while
  it cannot run (`commandReason`). `commands.test.cjs` fails for a command that turns grey without a reason.
- A command with `needsFile` can also work in a tab without a file: `tabAction: 'find'` calls the function of that name that
  the editor kind returned from `mount()`.
- `shortcut-keys.js` (pure) decides what a key press means: letters by what is written on the key, signs by the key of
  the actual keyboard (`navigator.keyboard`, otherwise the English or German layout). AltGr never runs a command. A
  shortcut the browser keeps for itself is not shown there; give the command a second one that works
  (`moreShortcuts`), and list the kept ones in `BROWSER_KEYS`. In an installed app window the usual keys work too.
- A shortcut is taken when the focus is in its window or deck. While nothing on the page has the focus,
  the active, visible window takes it, unless a dialog is open. Verify `TestCodeStudioSurfaceTwoWindowsBrowser`.
- No keyboard shortcuts are written on `(hover: none) and (pointer: coarse)`, apart from
  the overview that lists them. Verify `TestCodeStudioSurfaceTouchShowsNoShortcutsBrowser`.
- In the terminal the keys belong to the shell. `worksInTerminal` lets through only `Ctrl+J`, `Ctrl+P`, `F5`, the zoom
  keys, the key of the terminal itself and what has Ctrl+Shift or Ctrl+Alt (not copy and paste). A key the shell gets
  must not reach the desktop either. Verify `TestCodeStudioShortcutsBrowser`.
- The command search has one field with prefixes: `>` commands, `@` symbols of the file, `#` symbols of the project,
  `:` line, none for everything. The prefix is part of the text; chips and shortcuts only set it. Late results never move
  the chosen row or a row above it (`mergeGroups`); a new letter sorts anew. An empty result names the next step.
- Ranking lives in `palette-model.js` (pure). Before changing a weight add the input and the expected first hit to
  `palette-model.test.cjs`. From 10,000 files on `searchLongList()` works in slices; until the answer is there the old rows stay, and
  Enter counts for what arrives (`palette.enter`).
- `project-index.js` keeps one list of files per workspace, shared by its windows, from `GET /files/list` (also on a read-only
  desktop). The answer comes in lines: the first list can be searched while it grows, a later one takes its place when it is whole.
  Whoever goes through all names does it in slices (`workInPieces()`, `nameFinder()` of the tree) and once for each list, so 200,000
  names hold up no frame. A list that is cut off or has unreadable folders says so in the palette. `projectFiles()` hands it out.
- For a thing with a route nobody runs a shell command. `POST /exec` is left where a program of the project runs or no route exists:
  formatters (`format.js`), checks (`problems.js`), and the files that differ between two branches (`lsp-workspace.js`).
- The command palette captures its originating window and uses `CodeStudioApp.command(name, args, windowId)`; never dispatch
  synthetic keys or click hidden buttons from the palette. Palette and shortcut overlays close with their owner; closing another
  window must leave them intact. Dialogs trap keyboard focus and restore it on close.
- A dialog lies in its own window (`mountDialogLayer`), which is `inert` behind it; other windows go on working. A question that comes
  late takes no keyboard: in a window that is not active it waits for the user to come, and keys of somebody who is just typing
  are not answers. The first focus is never on a button that destroys.
  Verify `TestCodeStudioCommandSearchBrowser`, `TestCodeStudioProjectIndexBrowser` and `node --test` for
  `palette-model`, `project-index-model`, `shortcut-keys` and `commands.test.cjs`.
- One live `readOnly` policy (`policy.js`) comes from status and `aurago:desktop-policy` events for both editor panes, actions,
  menus, uploads, terminal and Git. Revocation closes the shells, ends no run and retains editor and commit drafts. Re-enabling
  restores controls; Plus opens a new shell. UI guards complement server authorization. Late status replies cannot overwrite a
  newer policy event; verify `TestDesktopCodeStudioLateStatusKeepsCurrentPolicy`. Insights is disabled without its shared UI;
  source links normalize both workspace-prefixed and relative paths.
- What a control that is locked says is the short reason of its command (`unavailableReason`), never only grey.

### Look, overlays and texts

- Every `--cs-*` token stands on `.desktop-body` in `code-studio-base.css`, so the deck, the app and what is mounted on the body
  read one set; `TestCodeStudioBaseSheet` rejects a token on any other selector. Surfaces come from `--vd-mat-*`. Views use tokens
  only, no theme selectors. The page `learnings.css` reads `--cs-bg` and `--cs-border`; keep these two names.
- Contrast is measured for all themes in `ui/code_studio_tokens_test.go`: text and `--cs-soft` 4.5:1, `--cs-muted` and signs
  3:1, `--cs-faint` only for line numbers and decoration. Grey words on a selected row or a changed diff line use `--cs-soft`.
  Words and small numbers in a tone use its ink (`--cs-danger-ink`, `--cs-success-ink` ...), the tone itself is for signs and surfaces.
  The test also measures that neighbouring lanes of the history are far apart, in OKLab.
- With forced colours an active row gets the colours of the system through the tokens (`code-studio.css`), so what lies over its end
  only needs a token as its background. Verify `TestCodeStudioForcedColorsBrowser`.
- The focus ring lies inside the control (`outline-offset: -2px`) wherever a frame clips it: some themes draw theirs outside.
  A handle shows the focus with its bar.
- One of each: menus and popovers from `openMenu` and `openPopover` (`overlays.js`, a bottom sheet on a phone), questions from
  `askChoice`, notices from `showNotice({ text, detail, tone, actions, stays })` (one per window), pages without content or with a
  failure from `emptyPage` in `dom.js`, waiting rows from `.cs-skeleton`, everything else that waits from `.cs-loader`. What takes
  less than a moment shows nothing. Signs come from `icons.js` (`csIcon`, `fileBadge`) as inline `currentColor` SVG.
- One rule in `code-studio.css` gives every control its pressed look: buttons, tabs, options, rows and menu items, also in
  popovers and dialogs. New controls use one of these elements or roles and set no `:active` colours of their own. A new root on
  the body, or a frame that lights up for the button in it, joins that rule. Verify `TestCodeStudioSurfacePressedLookBrowser`.
- In every dialog Cancel is the first button and the main answer the last one; where they stand below each other the main answer is
  on top. `askChoice()` in `dialogs.js` is the question with several buttons: Cancel is always there, Escape and closing
  the window mean cancel, a destructive choice never has the first focus. `askUnsaved(tabs)` offers save, discard and cancel; when a
  save fails, nothing closes. `trapDialogFocus()` counts only controls that are visible. Verify
  `TestCodeStudioEditorDialogsKeepTheFocusBrowser`.
- Texts are `codeStudio.*` keys in all sixteen `ui/lang/desktop/*.json` files, called as `tr(key, English, vars)`; numbers and counts
  through `formatNumber` and `countedText`. `tr()` formats the values `count`, `files`, `total`, `done`, `added` and `removed`
  itself; how many lines came and went is always `lineNumbersHTML()` or `drawLineNumbers()` (`number-text.js`). "…" is one sign and follows the word without a space. The German text says "Du",
  "Arbeitsbereich" and keeps Branch, Commit, Stash, Merge and Push. Shared words use `desktop.*` (`desktop.copy`, `desktop.copied`,
  `desktop.bytes` to `desktop.tib`).
- Text of the server never reaches the page. `errorText(err)` has a sentence for every code; a new code of the server gets one
  there, folders and SSH have theirs in `workspace-errors.js`.
  Call it for a window: with `runWithInstance(target, () => errorText(err))` after an await, so that it names the right computer.
  A failure without a place of its own goes to `showOperationError(err)`, trouble with a workspace to `showWorkspaceTrouble(kind)`:
  both are notices, never a line in the terminal or a notification of the desktop.

### Workspace, session and start

- `aurago.codeStudio.workspaceSessions.v1` stores for each workspace its docks, and the locked `...workspaceSessions.names` its tabs, split, open
  folders and recent files (`session-model.js`, no DOM; `session.js`). Each tab of the browser has its own copy in `sessionStorage`, which it reads first;
  `localStorage` is what a new tab starts with. An own copy that cannot be written goes, or it would hide the newer one. After a
  reload each window has its workspace again (`aurago.codeStudio.windows`). A full storage is said once.
  `aurago.codeStudio.state.v2` keeps what all share: code size and the last docks, with which a new workspace starts; run entries and
  project names are in the locked `aurago.codeStudio.projects`. `saveState()` leaves the stored session alone until the workspace is open and writes only its own changes.
- Several windows of one workspace: each has its own place (`<id>`, `<id>#2` to `<id>#4`, a fifth window stores nothing), so none
  writes over the tabs of another. When one closes, the windows behind it move up. Recent files belong to the workspace: change
  them with `changeRecentFiles()`, one entry at a time, never as a list a window remembered. Verify `session-pages.test.cjs`.
- A connection to another computer can take long: the window works on, the banner says where it is going and has a way back
  (`workspaceConnectNext`), and `switchWorkspace` asks about unsaved text again when it is there.
- All stored tabs (200 at most) are back at once; only files on screen are read (`tab-restore.js`). Any other tab has the
  problem `unread` until it is opened. Code that walks over tabs skips tabs with `tab.problem`; `tabProblem(tab)` answers null for an unread one.
  Verify `TestCodeStudioSessionTabsBrowser` and `session-model.test.cjs`.
- The start page (`start.js`, `start-lists.js`, sentences in `start-model.js`) stands where no tab is open, and Home shows it as
  a tab above the others. Its headline says only what is known. A part adds a list with `registerStartSection`; a list
  without rows is not drawn, and there are no placeholders. While the page has the window for itself the layout has the
  scene `start`: docks are hidden, not closed. Verify `TestCodeStudioStartPageBrowser`.
- The settings are a tab (`settings-view.js`). `settingsSections()` lists the sections; a row comes from `settingRow()`, acts
  at once, can be searched and can be reset alone. A theme preview (`applyColorTheme(id, { preview: true })`) is never stored, and every way
  out calls `restoreAppearance()`. The AI section takes models from the providers of AuraGo; no field for a key belongs
  there, and a setting the server cannot do is not shown. Verify `TestCodeStudioSettingsTabBrowser`.
- The container of the local workspace is started in `container-start.js` and nowhere else: one attempt, however many windows and
  requests wait. `api()` hands a refused request to `containerForRequest`, which waits for that attempt and sends the request
  again, three times at most and never in another workspace. A connection cannot see why it was refused: `askContainer()` asks,
  and nothing connects while `containerIsAway()`. A container that must be replaced asks once with "Not now" in focus; a failure
  stays as a banner with its reason and another try. Tests use a fixture and never a real Docker engine. Verify
  `TestCodeStudioContainerStartBrowser` and `container-start.test.cjs`.
- The status bar shows `codeStudio.readOnly` when the desktop is read-only and `codeStudio.networkOff` when `network` is `none`.
  It names no time at which the container goes to sleep: an open terminal or language server keeps it awake. Search shows `codeStudio.searchLimit` when the response sets `truncated`; the number of hits stands in the view
  only, never in the status bar.
- Initial and reused launches use `openPath`, resolving directories before reading files. `openFile` remains the file-specific
  API. Launch errors use the existing status and error surface.
- The SSH folder dialog hosts `embed()` in `[data-wsd-embed]` (`workspace-connect-folders.js`).
  The host stays hidden while a host-key or error card shows, and `onError` returns `true` so that card is the only error surface.
- An unknown SSH key is trusted only by its button or by Enter after a comparison that matched; the focus starts in the
  comparison, never on the button. A changed key offers no trust button, only the command that forgets the old one. Texts of the
  server never reach the window or the console: `workspace-errors.js` names cause and remedy from the code. The password or key of
  a new computer lives only in its input, never in the state, a log or an error. Below 720 px the dialog shows one step at a time
  with the actions of that step. Verify `TestCodeStudioConnectDialogBrowser` and `TestDesktopCodeStudioWorkspaceBrowser`.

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

### Search, undo and Git

- `createRowList` (`row-list.js`) draws the rows of search, changes and history. Longer lists only hold the rows near the window;
  an update keeps scroll position, focus and selection. All rows of a list have one height. Instead of an array it takes `{
  length, at, indexOf }` for a list that never has all rows at once. With `select` several rows can be chosen, with mouse, keyboard and
  from the menu. A new element costs about 0.15 ms of style work on the whole
  desktop, so long lists use their elements again: `reuse` for rows that are all built alike (scrolling only changes their texts),
  `kind` for rows of different build (a row that leaves becomes the one of the same kind that comes in its place, as with every
  key in a filter). `inFlow` is how many rows a list may have before it leaves out what nobody sees: small for rows that change often.
  Verify `TestCodeStudioSearchAndGitBrowser`, which limits the drawn rows.
- Search runs while typing after a short rest. A newer search aborts the older one, and a late answer is dropped. Results belong
  to `state.searchQuery` and `state.searchOptions`, not to what the form shows. Replacing asks with the numbers of hits and files,
  writes a closed file only while it is as it was read, and offers Undo.
- Tasks in the code (`todo-store.js`) are one search over all repositories with the tags of the setting `taskTags`, 2,000 hits
  at most per place. The view and the start page read the same list; `codeTaskFilesChanged()` asks again for the saved file only.
  In a repository Git leaves out ignored folders, elsewhere the usual dependency folders are left out and the view says that
  generated files may be among them. `todo-model.js` decides what is a task: a tag at the start of a comment, not a word in a
  text or a name. Verify `TestCodeStudioTasksBrowser` and `todo-model.test.cjs`.
- Everything that takes contents out of the workspace uses `undo-notice.js`: `removalOutlook()` writes the sentence for the
  question, `offerUndo()` the notice with Undo from the `kept` and `not_kept` of the answer. The question only promises what the
  server keeps; `sensitive-model.js` repeats `internal/codehistory/sensitive.go`, `undo-model.js` `internal/server/code_studio_keep.go`.
  An undo that takes longer than half a second says so. What could not be undone is offered again with "Try again" when its
  entry in `failed` names the `item`; leave the item out where another try cannot help or the answer got lost.
- An action of several requests belongs to the window and to the workspace it began in. Git chains send each request through
  `gitSteps()`, undo through the `ask` that `bringBack(ask, items)` gets, loops over files check the workspace before each one.
  When the window shows another workspace the action stops, says how far it came, and `keepUndo()` offers Undo after switching
  back. Verify `TestCodeStudioStepsStayInTheirWorkspaceBrowser`.
- Git uses the selected Docker or SSH workspace. Keep staged, unstaged and unmerged rows separate. A commit uses the index. With
  an empty index the button names the number of files, asks, and sends these files as `paths`, never `add_all`; the commit menu can
  switch that question off. Files that changed since stay unstaged, and the notice after the commit names them. HTTP 409 `git_identity_required` retains the draft and offers repository-local identity. With nothing left to
  commit the same button does the next step (push, pull, sync, publish); the second click of a double click never reaches it.
- `state.gitReview` belongs to one repository of one workspace. Whoever waits for an answer keeps it and asks `gitOwnerLive()`
  afterwards. `gitApi()` in `api.js` adds `repo` to every Git request; no part writes it by itself. From two repositories on the
  view head shows a picker. The active repository owns the tree marks, the branch in the status bar and the commit draft. It follows
  a file that the user opens or brings to the front (`followGitRepository`), never one that comes to the front after an action, and it
  stays while something runs, waits or was just done there. When the repository of the file in front is found late, as after
  creating a project, the view turns to it then. A list of repositories that could not be read is an error with "Try again",
  never "no repository". It is read again after a program has ended, a clone, a new project, and when a listing shows a new `.git`.
- Merge, rebase, cherry-pick, revert, commit and undo send the `branch` and `head` of the question; the server refuses others with 409
  `git_branch_changed` or `git_head_changed`. The commits still to come of a chain (`review.course`) are for the branch they were begun on.
  Text in the commit box from before waits (`review.laidMessage`) while Git brings its own, and comes back after the whole chain.
- A pull that puts changes aside brings them back also when the window has gone (`git-aside.js`). Until then the browser asks before the
  page goes, and when they cannot come back a notice of the desktop says where they are.
- A comparison is opened with `openDiff(left, right, …)` only; both sides are sources of `doc-sources.js`, and the same pair has
  the same key everywhere. A `file` on the right is the file itself: `diff-live.js` hands every edit to the tab of the file in the
  same step and takes its edits, undo and redo from there. There is no second copy that could be saved, lost or be older; a file
  without a tab gets one behind the others with the first edit. Save therefore saves the file; Run, split and agent
  replacement need an editor of the file. An SVG that is open as a picture has no text in its tab: the comparison reads the text
  for itself, and with the first edit the tab becomes the editor of it (`showSourceInPlace`).
- A comparison from the memory of the window (`tab.fromLastTime`) whose version the local history does not have any more closes with a
  sentence in the status bar. One that somebody opens says on its page that the version is gone.
- The left side `disk` is what lies on the disk now. `file-disk` says that a tab has learned about another version there; the
  comparison follows, also during a conflict, whose notice stands above it.
- Text of last time counts as the text of the file: a comparison of a file without a tab asks for its draft (`readWithDraft`) and
  puts the tab into the strip at once. Every edit goes through `applyTabChanges()`, so it is unsaved, asked about and kept as a
  draft like typing. Verify `TestCodeStudioDiffKeepsTextBrowser`.
- What was asked for one pair never lands in another: `pair` in `diff-editor.js`, `ask.here()` and `destroy()` throw late answers
  away, and `destroy()` lets go of every view, listener and observer.
- One picture (`shown`) is made from both texts, their comparison and what is folded, in one step. A key only shifts the changes
  (`roughEdit`); the exact comparison follows in the next frame and never reads the whole text (`compareAgain`).
- Staging and unstaging go through `change-stage.js`, with exact bytes also while white space is ignored. Where that is not
  possible the button is locked with its reason. Bringing old lines back is one edit of the file, nothing is written.
- Nothing to compare (equal, only line ends or mode, binary, submodule, missing, failed) is a page with a sentence and a way on,
  see `diff-head.js`. A page never takes the place of a text one is typing in.
- The diff scrolls and types as fast as the editor, and four things keep it so: a cell of `diff-gutter.js` belongs to its line
  (the gutters of CodeMirror leave the page while scrolling), no container query stands around the editors (`is-tight` instead),
  equal texts of tab and comparison are known and not compared again (`twins` in `diff-live.js`), long texts are compared in a
  step of their own before the editors are built.
- Verify `node --test ui/js/desktop/apps/code-studio/diff-model.test.cjs`, `TestCodeStudioDiffEditingBrowser`,
  `TestCodeStudioDiffActionsBrowser` and `TestCodeStudioDiffHistoryBrowser`.
- A patch looks like a comparison and is a CodeMirror text as well, so only the lines in sight are elements. `readPatch()` makes the rows
  from the text of Git and never throws: what it does not know stays a line. The colours of the code follow in a task of their own.
  Without the rest of a cut patch the page says so. Verify `patch-model.test.cjs` and `TestCodeStudioPatchBrowser`.
- Git status refreshes after startup and changes, coalesced at 200 ms. A wish that comes while a change runs is kept
  (`review.missed`) and answered after it. Verify
  `TestDesktopCodeStudioDiffTabPreservesSource`, `TestDesktopCodeStudioLivePolicyAndDrafts`, `TestDesktopCodeStudioOverlaysKeepWindowOwnership` and
  `TestDesktopCodeStudioRenderCostAndWindowWidth`.
- "One change" is an entry of `tabChanges(tab)` for the bars, the old lines, staging and comparisons. Compare texts with
  `changeDiffConfig(cm)`: the plain diff of CodeMirror joins far places of a long file into one. A change is found again by its
  lines in HEAD and its text, never by lines of the editor. No key compares the whole text; where that takes long the marks
  move with their lines until a pause.
- Staging one change sends the whole text the index shall have (`composeStage`) with the blob it was made from. Line ends, byte
  order mark and a missing last line break stay as in the index. Discarding a change is one edit that undo takes back; it never
  writes the file. HEAD and index come from `git-base.js`, which reads them again after each look at Git. Verify
  `change-model.test.cjs`, `change-git.test.cjs` (the second one asks a real Git) and `TestCodeStudioChangesBrowser`.
- A merge, rebase, cherry-pick or revert begins with a sentence that says what will happen and to which commits, and the `hash` that
  was meant; `POST /git/operation` does one commit in one request, so `review.course` holds what is still to come (100 at most) and
  outlives conflicts. Going on with an own message is an ordinary commit. Giving up says what goes, and is refused while something
  would go that nobody keeps. The way back afterwards is `git reset --keep`, written into the terminal and not run: there is no
  route for it.
- What Git refuses is a message with a way on: files that lie in the way (`git_would_overwrite`), marks of a conflict that would be
  committed (`git_conflict_markers`, "as it is" sends `as_is`), a history that is cut off. `showGitError(err, { again, asIs, givesUp
  })` is the one place for it; every refusal names its files as buttons. Verify `git-operation-model.test.cjs`,
  `TestCodeStudioGitOperationsBrowser` and `TestCodeStudioGitRefusalsBrowser`.
- Programs from the settings of a repository run for looking only after the user has seen the commands and allowed exactly these
  (`programs_id`). A card in the Git view asks, a line stays after the answer. Its texts promise nothing about the content of a script,
  and say that staging, switching and committing start them anyway. What is not shown in full can only be refused. The button allows
  only after every row was in the open part of the view (`git-programs-seen.js`, counted by `seen-model.js`); until then it reads "See
  all of it" and scrolls on, and a press within 400 ms or a held Enter takes nothing. The keyboard never starts on it. A message in the
  Git view is never cut: `.cs-git-main` scrolls, and below 170 px the card opens as a dialog. `kind: 'path'` is a
  file with more settings and not a command; the permission holds for it whatever it will say.
- `review.shut` says that Git shows nothing of a repository: `programs` (`programs_blocked`, the card is then the whole view), `bare` or
  `elsewhere` (`git_files_elsewhere`). `state.gitIsRepo` is null then and nothing is listed, because an empty list would read as "no
  changes"; `gitWhy()` gives the reason to every grey command.
- Conflicts are read from their marks in the text, so undo, typing and a merge started in the terminal work alike. A choice is
  one edit; only "Mark as resolved" tells Git, and only without conflicts left. Verify
  `conflict-model.test.cjs` and `TestCodeStudioConflictsBrowser`.
- The history keeps only the pages around the visible rows. `revision` of `GET /git/graph` tells that somebody else has changed something;
  then the list is read again behind the scenes and the row at the top edge stays where it is. Lanes only depend on the commits above,
  so a page that was let go comes back with the same ones (`carry`). The graph is one SVG with a path for each colour, never elements
  for each row; no `:has()` over the list. The room of a row is measured, not that of the window: the graph becomes narrower first, then
  fewer labels are drawn (`labelsThatFit`), each readable, and a number with a list (`wireGitLabels`) stands for the others. In a dock
  that is too low for commits with the details below them the details lie over the list (`fitGitDetails`), and every way to the list
  closes them. Verify `git-graph-model.test.cjs`, `TestCodeStudioHistoryLabelsBrowser` and
  `TestCodeStudioGitHistoryBrowser` (its repository is `ui/testdata/code-studio-history-lab.js`).
- Amend and undo are locked with their reason as soon as a remote branch contains the commit (`gitHeadFacts`); the server checks again
  through `head`. An amend that waits in the commit box ends when the last commit is another one, and the typed text stays.
- Only explicit actions contact a remote. Show tracking counts from local refs. Confirm branch and destination before the first
  push to it in a window and before every publication; the request names the tip the user saw. Pull is fast-forward only; when
  both sides have commits, one question names both numbers before they are merged. Saving a stash (including new files) and
  applying one (preserving the stash) ask nothing and offer Undo. Reload only clean tabs after workspace writes. Up to 640 px, give
  the list and the comparison the full pane in turn and provide a way back from the comparison (`data-git-back`). Verify
  `TestDesktopCodeStudioGit*Browser`, the diff, live policy and workspace tests and all 16 desktop locale files.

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

### Aura, AI and the preview

- A conversation belongs to its workspace and is shared by the windows of the page; the server keeps its words, the session its id. What
  becomes of a turn that both know is the table in `aura-history-model.js`. Steps are not kept, so none are shown after a reload.
- One turn runs in a conversation: another page shows it, can stop it and starts none. Silence is no end: without a sign the turn says that
  nobody knows and offers to look (`fateOf()`). Nothing is reset while a turn runs, and none starts while files are reset.
- Every part asks with `askAura({ text, mode, attachments, send })`: a draft goes below the one that is there. A turn in the mode `agent`
  needs a checkpoint first; it goes without one only when the user has said so (`unkept`). Unsaved files are asked about before. Stop reads
  on, because the changes come last. What the server refused can be sent again, also after a reload. Verify `TestCodeStudioAura*Browser`.
- What goes along is what the chips show: `collectAura()` makes both from one list, cuts texts to the limits of the server and leaves out
  what `holdsCredentials()`. Text of files goes into its own fields, never into the message. Verify `aura-context-model.test.cjs`.
- A ready-made task is offered only for a file it makes sense for: `fileUse()` in `ai-model.js` knows code, pages, texts and data by name,
  `auraTaskFits()` asks it for the start of a conversation, the menus and the commands. Nothing of a picture, a PDF or a file with login
  data reaches Aura, so nothing about them is offered.
- The text of the model is untrusted: `aura-markdown.js` builds every element from a fixed list, never through `innerHTML`; pictures stay
  text, links go through `linkTarget`. What a button sends or takes is what it shows; who takes hidden signs is asked first.
- A part is drawn in `tryAura()`: what cannot be drawn becomes its text and stops nothing beside it. No task draws longer than
  `AURA_TASK_MS`, above `LIMITS` a text waits behind "Show all of it", and reading one takes time linear to its length.
- Turns out of sight are not laid out: draw through `keepAuraPlace()`, or the text jumps. A screen reader hears `sayAura()` and nothing of
  the stream. Verify `aura-*.test.cjs` and `TestCodeStudioAura{BrokenParts,LargeAnswers,ReaderStays}Browser`.
- Everything else goes through `aiRequest(kind, body, { signal, repo })`: the provider comes from the settings, and the request ends with
  its window or workspace. Text that `holdsCredentials()` never leaves the page, also not with a message to Aura. `aiState(feature)` says
  whether it can work and why not, `aiErrorInfo(error, feature, ways)` what to say (`silent`: nothing) and which button helps. An answer
  without its content (`isAnswer()`) is an error like one that cannot be read.
  `ai-model.test.cjs`, `sensitive-model.test.cjs` compare codes, limits and rules with the server's sources, `ai-api.test.cjs` what is sent.
- What takes a while calls `beginAIWork({ kind, label, stop })` and `done()` in `finally`: it stands in the status bar and can be stopped
  there. Verify `TestCodeStudioRunningAIWorkBrowser`.
- Text of a model changes a tab through `applyTabChanges()` as one undo step, and only where the text is still the one it was asked about
  (window, tab, path, revision, range). Else it stays copyable. A late reply cannot change messages, busy state or pending suggestions.
- What a compiler, a program, a test, a file or a model wrote is data. It goes along as `diagnostics` or as an attachment, and the
  instruction is a sentence of ours, at most with a number or a quoted path. Verify `TestCodeStudioForeignTextIsNoTaskBrowser`.
- The preview shows a page in a frame with `sandbox` without `allow-same-origin` and takes messages only from that frame, with origin
  `null` and in the shape of `preview-model.js`. The frame is built once: device sizes, docks and layouts change its size, never its
  address. Console messages of the page are untrusted text and reach Aura only as a draft. Verify `TestCodeStudioPreviewDevicesBrowser`,
  `TestDesktopCodeStudioPreviewBrowser`, `TestCodeStudioSurfaceKeepsViewsBrowser` and `preview-model.test.cjs`.

- A name (file, folder, branch, tag, author, message, server, run, test) shows a point for each sign that nobody sees and never moves the
  words around it, also when it is written from right to left. `tr()` does that with every value, `setText()` and `setAttribute()` with what
  they write, and menus, dialogs, notices and empty pages with what they get. In markup it is `signHTML(name)` in the place of `esc()`,
  `esc(signName(name))` in a `title=""`, `fileNameHTML(name)` where a long one is cut in its middle, `signNames(list)` for several. A name that
  is data stays as it is: requests, fields, the clipboard, `data-*`, and sentences that are sent or stored (`tr(..., { exact: true })`).
  Code and what is typed are written with `writeText()` or `setSignText()`. Verify `hidden-signs.test.cjs` and `TestCodeStudioNamesBrowser`.

## Work Guidance

- A new part goes into `scripts/build-ui-bundles.js`, after its model and before its consumers, and stays below 600 lines. What can
  be calculated without the page goes into a model (`*-model.js`, UMD, tested with Node). Build with `node scripts/build-ui-bundles.js`.
- No `:has()` on the root of the studio or a selector that begins there, and no `:nth-child()` and the like inside `:has()`: every change
  in the page, also each key in the editor, is checked against it. Set a class or a data attribute where the state changes
  (`data-home`, `TestCodeStudioStylesKeepTypingCheap`). Measure typing by the processor time of the page's thread, not by the clock.
- Write only what differs: rows, tabs and buttons are drawn again and again (`syncChildren`, `setText`, `setAttribute`), and an element
  that survives keeps focus, hover and open menus.
- Look at each change in Standard, in one light theme, in Amiga and Windows XP (they draw controls themselves) and at 390 px, with German
  texts. Compare with the neighbours: the same thing looks the same everywhere.

## Verification

- `npm run test:code-studio` runs all `*.test.cjs` of this folder, also in the Security Gates; `node --test <file>` runs one. The names of `*.test.cjs` above mean files of this folder.
- `go test ./ui -run '(?i)(CodeStudio|LineBudget|I18n|Theme|Bundle)'`
- Browser: `TestCodeStudio*Browser` and `TestDesktopCodeStudio*Browser` with `AURAGO_RUN_BROWSER_SMOKE=1` draw the real shell and bundle over a
  backend in memory. Small windows: `ui/code_studio_room_browser_test.go`; foreign text: `ui/code_studio_foreign_text_browser_test.go`.

## Child DOX Index

- `RUNS.md` - Terminals, runs, tests, ports and projects. `DEBUG.md` - The debugger. `REVIEW.md` - Aura's changes, proposals in the editor, suggestions, fixes,
  reviews, messages and pull requests.
  They lie here because their files do.
