# Code Studio: search, tasks, source control and comparisons

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side: `internal/server/AGENTS.md` (Code Studio).

## Parts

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

## Contracts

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
  writes a closed file only while it is as it was read, and offers Undo. Search, previews and replacements share Unicode word
  boundaries (`\p{L}`, `\p{N}` and `_`) for whole-word matches. Check exact line text including indentation.
  A partial file list, shortened preview or more than 5,000 matches on a line disables both bulk actions. Keep single matches
  available with the same stale check. A 403 `desktop_scope_required` from search names the required `desktop:read` permission and
  directs the user to an AuraGo administrator. The interactive file search asks for `allow_partial=true`.
  On `unreadable: true`, keep readable hits, label the limited scope even with no matches and block both bulk actions.
  For `oversized: true`, also show the size limit in the summary or empty state. A new search or workspace clears both reasons.
  Combine independent limits. Hidden matches can be restored and never count as a confirmed empty search.
  Explain workspace file rights for `permission_denied`, including in regex mode. Keep fully successful empty searches distinct.
  Verify `replace.test.cjs`, `TestCodeStudioSearchAndGitBrowser` and `TestCodeStudioReplaceCoverageBrowser`.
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
  push to it in a window and before every publication. Preview the outgoing commits. The request names the reviewed tip.
  After fetch recheck branch, remote, operation, upstream, target and tip. A merge authorises only its returned commit.
  Editing remotes invalidates each window's approval in this workspace. Verify `git-sync.test.cjs` and `TestCodeStudioSyncDestinationBrowser`. Pull is fast-forward only; when
  both sides have commits, one question names both numbers before they are merged. Saving a stash (including new files) and
  applying one (preserving the stash) ask nothing and offer Undo. Reload only clean tabs after workspace writes. Up to 640 px, give
  the list and the comparison the full pane in turn and provide a way back from the comparison (`data-git-back`). Verify
  `TestDesktopCodeStudioGit*Browser`, the diff, live policy and workspace tests and all 16 desktop locale files.
- A repository can be found after its file was opened, as in a new project: `lateGitRepository()` turns the view to it, unless somebody is
  at work in another one.
