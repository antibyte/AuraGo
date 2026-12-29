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

Each topic has a guide of its own in this folder. Read this one first and then that of the files you change:

| Guide | Files |
| --- | --- |
| `EDITOR.md` | Tabs, unsaved text, tree, editor, viewers, problems and languages: `document*`, `drafts*`, `tab*`, `file-*`, `tree-*`, `editor*`, `viewer*`, `lsp*` ... |
| `GIT.md` | Search, tasks, source control and comparisons: `search*`, `replace*`, `todo-*`, `git*`, `change-*`, `conflict-*`, `diff-*`, `patch-*` |
| `REVIEW.md` | Aura and the AI in the code: `aura-*`, `ai-*`, `checkpoint-*`, `change-card`, `fix-*`, `review-*`, `git-ai`, `pull-request`, `inline-edit*`, `ghost-*`, `selection-bar*` |
| `RUNS.md` | Terminals, runs, tests, ports, pages and projects: `terminal*`, `run*`, `test*`, `port*`, `preview*`, `project*`, `tools*`, `clone-*`, `publish*`, `container-update*` |
| `DEBUG.md` | The debugger: `dap-*`, `debug-*`, `breakpoint*` |

What all of them use:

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
- `place-model.js`, `place.js` - Whether a window is still where a question or an action began.
- `lost-answer.js` - The one rule for an answer that got lost (`LOST.isLost()`); nobody writes a second list of codes.
  `file-lost.js` looks at the folder after such an answer, `git-lost.js` at the repository.
- `container-start-model.js`, `container-start.js` - What the server says about the container and what follows from it;
  the one start for all windows, requests and connections that wait for it, its question and its notes. `container-network.js` - The
  way to its network: the settings, the question, and then what the user wanted it for.
- `hidden-signs.js`, `hidden-signs-view.js` - The one rule for characters that nobody sees or that turn a text around. Whatever a model
  or a project wrote goes through it before somebody agrees to it. `name-view.js` - Names in markup, titles and rows of any width. `seen-model.js` - Which rows were in view. `edge-marks.js` - The mark where a line goes on.
- `workspace-model.js`, `workspace.js`, `workspace-errors.js`, `workspace-menu.js`, `workspace-connect.js`,
  `workspace-connect-form.js`, `workspace-connect-folders.js` - Container and SSH folders: calculations, connection with
  banner and switching, cause and remedy of a failure, the menu, and the connect dialog with its list, its form for a new
  computer and its folder side.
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

- Code Studio API failures retain their HTTP status and parsed body. Use `body.code` when present; shared desktop authorization
  responses may put a machine code in `body.error`. Treat it as a code only when it is a lowercase underscore token, so ordinary
  error sentences remain messages. Verify the denied-search case in `TestCodeStudioSearchAndGitBrowser`.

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
  Project symbol lookup waits for the repository list and searches in batches of eight. A finished request can still be partial.
  Show coverage in the palette. An aborted search cannot replace a completed answer or remove a newer request.
- At the narrowest deck level show the short search label with the full accessible name. The settings section picker replaces
  the horizontal strip on narrow pages. Verify `TestCodeStudioSmallWindowBrowser` and `TestCodeStudioRecoverySourcesBrowser`.
- JSON formatting changes only inter-token whitespace, also on save. Preserve duplicate keys, key order and literal spellings.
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
- The event `command` tells that one runs, and with it the open suggestions of the editor close (`closeSuggestions()`). A question that
  takes its list of files, runs or repositories from another part asks that part, never its own copy.
- An undo that takes longer than a moment says so (`undo-notice.js`), and what it could not bring back is offered once more.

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
- A name (file, folder, branch, tag, author, message, server, run, test) shows a point for each sign that nobody sees and never moves the
  words around it, also when it is written from right to left. `tr()` does that with every value, `setText()` and `setAttribute()` with what
  they write, and menus, dialogs, notices and empty pages with what they get. In markup it is `signHTML(name)` in the place of `esc()`,
  `esc(signName(name))` in a `title=""`, `fileNameHTML(name)` where a long one is cut in its middle, `signNames(list)` for several. A name that
  is data stays as it is: requests, fields, the clipboard, `data-*`, and sentences that are sent or stored (`tr(..., { exact: true })`).
  Code and what is typed are written with `writeText()` or `setSignText()`. Verify `hidden-signs.test.cjs` and `TestCodeStudioNamesBrowser`.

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
  stays as a banner with its reason and another try. Whoever marks it as away has to be sure that somebody takes that back: a status that
  needs nothing does so (`containerIsBack()`), also after a renewal. Tests use a fixture and never a real Docker engine. Verify
  `TestCodeStudioContainerStartBrowser`, `TestCodeStudioToolsBrowser` and `container-start.test.cjs`.
- The status bar shows `codeStudio.readOnly` when the desktop is read-only and `codeStudio.networkOff` when `network` is `none`.
  Whoever needs the network offers `networkWay(goOn)` and builds no way of its own. A container that runs without it is as good as
  before, whatever the settings say by now: nothing marks it as away, and only a yes of the user replaces it, because its programs
  end. Verify `TestCodeStudioNetworkBrowser`.
- Every way to the settings of AuraGo goes through `openConfigPage(section, field)` and uses one tab: each page of AuraGo keeps an
  event stream open, and over http a browser allows six connections to one server. A further tab makes all requests wait.
  It gives no fixed container sleep time because a terminal or language server can keep it awake.
  Keep hit counts in the search view. Mark unreadable files explicitly. Use `codeStudio.searchLimit` for incomplete
  results without assuming whether a limit or a remote error stopped the search. See `GIT.md` for bulk-action guards.
- Initial and reused launches use `openPath`, resolving directories before reading files. `openFile` remains the file-specific
  API. Launch errors use the existing status and error surface.
- The SSH folder dialog hosts `embed()` in `[data-wsd-embed]` (`workspace-connect-folders.js`).
  The host stays hidden while a host-key or error card shows, and `onError` returns `true` so that card is the only error surface.
- An unknown SSH key is trusted only by its button or by Enter after a comparison that matched; the focus starts in the
  comparison, never on the button. A changed key offers no trust button, only the command that forgets the old one. Texts of the
  server never reach the window or the console: `workspace-errors.js` names cause and remedy from the code. The password or key of
  a new computer lives only in its input, never in the state, a log or an error. Below 720 px the dialog shows one step at a time
  with the actions of that step. Verify `TestCodeStudioConnectDialogBrowser` and `TestDesktopCodeStudioWorkspaceBrowser`.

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

- `EDITOR.md`, `GIT.md`, `REVIEW.md`, `RUNS.md`, `DEBUG.md` - The topics of the table in "Ownership". They lie here because their files do.
