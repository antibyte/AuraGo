# Code Studio: Aura, her changes, proposals, suggestions, fixes, reviews, commit messages and pull requests

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side: `internal/server/AGENTS.md` (Code Studio).

## Parts

Each head comment names what the part offers to others. Models have no DOM and are tested with Node.

- `aura-*.js` - The chat with Aura; each head comment says for what. Without DOM: `aura-model.js` (events to a turn), `aura-text-model.js`
  (what is shown of a text, and its limits), `aura-history-model.js` (what the server and what this page knows), `aura-context-model.js`
  (what goes along). `aura-log.js` draws the conversation, `aura-session.js` sends and stops, `aura-elsewhere.js` hears other pages.
- `sensitive-model.js`, `ai-model.js`, `ai-api.js`, `ai-activity.js` - The AI in the editor: which files and keys never leave the page;
  limits, codes and ways out, without DOM; requests and state; what is running. `file-watch.js` has the event
  `files-changed` and hears what others write to the disk.
- `checkpoint-model.js`, `checkpoint-actions.js` - What a task has changed, one entry for each checkpoint in a window: reading it,
  keeping, resetting, the questions before and the notices after. `checkpoint-source.js` - Its texts as sides of a comparison, and its
  rows in the timeline. `change-card.js` - The card that Aura's panel mounts with `mountChangeCard(host, { checkpointId })`.
- `fix-model.js`, `fix-actions.js` - "Fix it with Aura" for a problem, a line, a file, output, a terminal, a run and a test.
- `review-model.js`, `review-marks.js`, `review-view.js` - The findings of a review at their lines, their card, their list.
- `git-ai.js` - Asking Aura about a repository (`askAboutGit`), the wait and the trouble in one row, the commit message, starting a review.
  `pull-request.js` - The draft of a pull request, its tab and its section in the Git view.
- `inline-edit-model.js`, `inline-edit.js`, `-card.js`, `-seen.js`, `-closed.js` - Changing code in place: steps without DOM, the work,
  the card, what was looked at before it is taken, the way back with a tab that was closed.
- `ghost-model.js`, `editor-ghost.js`, `ghost-status.js` - Suggestions while typing: rules and pace without DOM, the grey text and its keys,
  the status item and its popover. `floating-bar.js` is a bar in the code, `selection-bar.js` with its model what Aura does with a selection.

## Contracts

### Aura and every request to a model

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

### Resetting

- A reset loses nothing that somebody has written. What is not saved stays in its tab, in every window. The first request goes without
  `force`; files that are others since the task come back as `checkpoint_stale`, and a question names them. `force` is sent only
  after "These as well". A file of which no copy can be kept has a tick of its own that nobody sets beforehand.
- "Try again" is a new reset, never the old answer: what was written between the two attempts is asked for.
- The server goes on when the connection to the window breaks, and it stops at the first file it cannot reach. The card therefore looks
  again and shows what the disk has. Every code for a file is a sentence in its row (`changedFileReason`).
- Nothing is reset while a turn runs in this workspace, whoever started it, and none starts meanwhile. The button waits with the reason
  beside it and comes back by itself; `agent_working` and `checkpoint_running` of the server say the same when the page did not know.
  The answer belongs to the workspace in which the reset began.
- A row names the folder when the name alone is not enough: hidden folders, and names that occur twice. So do the questions.
- Verify `TestCodeStudioChangeCard{,Folders}Browser`, `TestCodeStudioReset{,KeepsOwnWork,Answers,ApartFromAura}Browser` and `checkpoint-model.test.cjs`. The
  backend of these tests repeats the rules of `internal/server/code_studio_checkpoint_*.go` in `ui/code_studio_changes_lab_test.go`.

### In the editor

- A change in place belongs to its tab (`tab.inlineEdit`) and outlives splits and scrolling. `startInlineEdit(view, { from, to, instruction,
  diagnostics, send })` begins one, `step()` in the model decides what follows. Typing in its range ends the attempt and keeps the
  instruction. With `send` it returns `true` only when the task went off; `showInlineDiff()` says why it opened nothing. A closed tab
  keeps an open proposal for the way back. Verify `TestCodeStudio{InlineEdit*,OpenProposal}Browser`.
- What is taken has been seen: `pressInlineTake()` goes to lines that were not in view, to the comparison for lines that are not drawn, and
  asks when there are signs that nobody sees. Every way to take a proposal goes through it. `Tab` first shows the lines of a suggestion that
  were not in view. Removed and new lines have "−" and "+", not only a colour. Verify `TestCodeStudio{InlineEdit,Ghost}IsSeenBrowser`.
- A suggestion is drawn and never part of the text. `quiet()` says when nothing is asked, `createPacer()` owns every pause, trouble shows in
  the status item only. An answer with signs that nobody sees (`hasHidden()`, the one list) is no suggestion; a proposal shows them as
  points. `Tab`, `Escape` and Ctrl+Right belong to it while it is there and do what they did when it is not. Verify
  `TestCodeStudioGhost*Browser`.
- Problems, findings and answers become proposals through `startInlineEdit()` and `showInlineDiff()`. The tests of the panel and of the
  reviews have stand-ins for them; verify the real ones with `TestCodeStudioAura{Fixes,Answers}InEditorBrowser`.
- `SELECTION_TASKS` is the one list for the bar, the menu on the text and the commands. The bar never covers the selection (`placeBar()`)
  and never takes the keyboard. Verify `TestCodeStudioSelectionBar*Browser` and `TestCodeStudioFloatingBarsTouchBrowser`.

### Fixing

- A fix goes to the place in the editor (`startInlineEdit`) when there is one, and as a task to the panel otherwise. A click on one
  problem outside of a file only fills the field. No part needs a language server for it.
- The task is a sentence of ours. The message, the end of an output without colour codes and the words of a finding go along as data, never
  text that `holdsCredentials()`. `fixRun(run)` and `fixTest(test)` return whether Aura has taken it.
- A finding is mended where it stands now: the file opens first, then its place is looked for. One that is gone or lost starts nothing.
- Verify `TestCodeStudio{FixWithAura,ForeignTextIsNoTask,FindingOfAClosedFile}Browser` and `fix-model.test.cjs`.

### Reviews and proposals

- Titles, details, messages and texts of a model are text (`textContent`, `value`), and nothing in them starts anything. Signs that nobody
  sees are points in a finding; a field gets its text without them and a note (`aiProposal()`). A finding whose path leads out of the
  repository is dropped. Commit, push and opening a page need a click each; only http and https pages open, in the moment of the click.
- Findings are marks of the source `review` (`setEditorMarks`) and move with the text. A file that was closed is searched for the text of
  the line (`relocate`); two equal lines are none. A finding says when its line has changed, was deleted or is not found.
- A proposal goes into an empty commit field only. Otherwise it waits below the field, also when somebody typed meanwhile. It ends
  with the next commit, and says when other lines are staged than Aura has read. A draft of a pull request belongs to workspace,
  repository and branch and is written anew only after a question.
- An answer for another workspace, repository or branch is kept where it belongs or dropped, never shown where it does not. A branch may
  have another name on the server (`upstreamBranch()`); only a real switch while Aura was reading makes an answer foreign.
- "Choose less" is no advice where nothing is selected: `errorInfo()` names the list or the base for each kind of question.
- What stands between the lines takes its width from `keepCodeRoom(view)`, which leaves out gutters and minimap.
- Verify `TestCodeStudioReview{,StaysText}Browser`, `TestCodeStudio{CommitProposal,PullRequest}Browser`, `code_studio_ai_answers_browser_test.go`
  and `review-model.test.cjs`.
