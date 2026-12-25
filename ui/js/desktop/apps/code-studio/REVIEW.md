# Code Studio: Aura's changes, fixes, reviews, commit messages and pull requests

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side: `internal/server/AGENTS.md` (Code Studio).

## Parts

Each head comment names what the part offers to others. Models have no DOM and are tested with Node.

- `checkpoint-model.js`, `checkpoint-actions.js` - What a task has changed, one entry for each checkpoint in a window: reading it,
  keeping, resetting, the questions before and the notices after. `checkpoint-source.js` - Its texts as sides of a comparison, and its
  rows in the timeline. `change-card.js` - The card that Aura's panel mounts with `mountChangeCard(host, { checkpointId })`.
- `fix-model.js`, `fix-actions.js` - "Fix it with Aura" for a problem, a line, a file, output, a terminal, a run and a test.
- `review-model.js`, `review-marks.js`, `review-view.js` - The findings of a review at their lines, their card, their list.
- `git-ai.js` - Asking Aura about a repository (`askAboutGit`), the wait and the trouble in one row, the commit message, starting a review.
  `pull-request.js` - The draft of a pull request, its tab and its section in the Git view.

## Contracts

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

### Fixing

- A fix goes to the place in the editor (`startInlineEdit`) when there is one, and as a task to the panel otherwise. A click on one
  problem outside of a file only fills the field. No part needs a language server for it.
- A task has the end of an output without colour codes and never text that `holdsCredentials()`.
- `fixRun({ command, cwd, exitCode, output })` and `fixTest({ name, path, line, message, output })` return whether Aura has taken it.
- Verify `TestCodeStudioFixWithAuraBrowser` and `fix-model.test.cjs`.

### Reviews and proposals

- Titles, details, messages and texts of a model are text (`textContent`, `value`), and nothing in them starts anything. A finding whose
  path leads out of the repository is dropped. Commit, push and opening a page need a click each; only http and https pages open.
- Findings are marks of the source `review` (`setEditorMarks`) and move with the text. A file that was closed is searched for the text of
  the line (`relocate`); two equal lines are none. A finding says when its line has changed, was deleted or is not found.
- A proposal goes into an empty commit field only. Otherwise it waits below the field, also when somebody typed meanwhile. It ends
  with the next commit. A draft of a pull request belongs to workspace, repository and branch and is written anew only after a question.
- An answer for another workspace, repository or branch is kept where it belongs or dropped, never shown where it does not.
- What stands between the lines takes its width from `keepCodeRoom(view)`, which leaves out gutters and minimap.
- Verify `TestCodeStudioReview{,StaysText}Browser`, `TestCodeStudio{CommitProposal,PullRequest}Browser` and `review-model.test.cjs`.
