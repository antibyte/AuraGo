# Code Studio: terminals, runs, tests, ports and projects

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side: `internal/server/AGENTS.md` (Code Studio).

## Parts

Each head comment names what the part offers to others. Models have no DOM and are tested with Node.

- `terminal.js`, `terminal-connection.js`, `terminal-view.js`, `terminal-list.js`, `terminal-commands.js`, `terminal-input.js`,
  `terminal-links.js`, `terminal-find.js`, `terminal-model.js` - Shells: sessions with xterm.js, socket and how it ends, panes,
  split and size, the list with names and rows of other parts, commands, copy, paste and menus, links, search, rules without DOM.
- `project-model.js`, `projects.js` - What a project is, read from names and manifests; the list of each workspace, when it is
  read again, and the name of the whole.
- `run-entries.js`, `run-config.js`, `run-choice.js` - What a project or an open file can be started with; own entries in
  `.code-studio/run.json`; the choice in the deck.
- `run-codes.js`, `run-model.js`, `run-words.js` - Sentences for every code of the server; what a run is and what can be done
  about it (`runView`), names and quoting; the same as text.
- `run-stream-model.js`, `run-stream.js` - Offsets, close codes and pauses without a socket; the connections.
- `runs.js` - The list of runs and the only caller of `/api/code-studio/runs`. `run-control.js` starts, stops and restarts;
  `run-ask.js` asks before a start. `run-deck.js`, `run-menu.js` - The group in the deck and its menu. `run-screen.js`, `run-head.js` -
  Rows and screens; the line above the output, more actions, the output in a tab.
- `run-start-model.js` - What is asked before a start, and what the dialog checks and writes. `run-config-file.js` reads and writes
  `run.json`, `run-dialog.js` is the dialog.
- `run-crash-model.js`, `run-problems.js` - Problems from the output of a failed run. `run-notice.js` - The end of a run nobody saw.
- `tools-model.js`, `tools.js`, `missing-bar.js` - Which programs are there, what helps when one is not, and the bar that sets it up.
  `tools-list-model.js`, `tools-view.js` - The tab with every tool: what it is for, an example, what the project needs.
- `container-update-model.js`, `container-update.js` - The container of the workspace gets a newer image.
- `test-runners.js`, `test-script.js`, `test-scan.js` - Which tool runs the tests of a project and with which command; the script
  "test" of a `package.json`; the tests in source lines. `test-events.js`, `test-parse-*.js` - What a run says, as the same
  events for every tool. `test-helpers.js`, `test-helpers-python.js` - The programs that report from inside the tools.
- `test-model.js` - Tests and results without DOM. `tests-find.js` finds the tests and keeps one book for each workspace,
  `tests-start.js` starts them, `tests-run.js` reads the runs, `tests-rows.js` is what a test looks like and offers everywhere,
  `tests-view.js` the view on the left, `tests-results.js` and `tests-page.js` the results below, `test-compare.js` where two
  values differ, `tests-editor.js` rows, signs and words in the text.
- `port-model.js`, `ports.js`, `ports-view.js`, `port-preview.js` - Ports of the programs and their pages in the preview.
- `project-dialog*.js`, `template-samples.js`, `clone-model.js`, `clone-form.js`, `project-next.js`, `publish-model.js`,
  `publish.js` - New projects, clones, publishing as an app.

A part that is not finished answers with `sayNotAvailable()`, and its commands are grey with "Not available yet".

## Contracts

### Runs

- Everything a run button, F5 or a task starts is a run of the server (`startRun`), never a text in a shell and never
  `POST /api/code-studio/exec`. It belongs to the workspace: closing, reloading, signing out, another workspace or a read-only
  desktop end nothing, and every window of the workspace shows the same list.
- `studioRuns()` holds what the server said last. It is asked again after the desktop event `code_studio_run` (`aurago:code-studio-run`),
  when a workspace opens, when the page comes back and after own actions; nothing polls. When the server does not answer,
  `viewOfRun` says that nobody knows, not that it runs. A run missing from a list that knows none of the old ones has ended
  with AuraGo.
- `runView` decides words, tone and actions for every state and code. A code nobody knows gets an honest general sentence.
  Add a code to `run-codes.js` and its test, and never build such a sentence elsewhere.
- Text of programs, projects and servers is untrusted: `RUNS.cleanLabel` for names, `textContent` for everything, and
  `RUNS.shellQuote` for each word in a command. Reading a manifest never throws and never runs anything.
- The run saves through the tab queue first and stops after a failed save. Text typed while that goes on is no failed save: what was
  there at F5 is started (`saveForRun`). A restart waits for the end of the old run; a run that cannot be stopped is not started twice.
  The new run takes the row of the last ended one of its entry.
- The row, the screen and the sign in the deck are there before the server answers, so that the program starts in the final
  size. The size is sent only by the window that has the focus. The deck lies in the title bar, outside of `studioRoot()`.
- A stream continues at the byte where it was (`from`). After 4401 and 4403 nothing connects by itself, after 1012 once; a refused
  upgrade ends in a look at the list. At most 8 streams are open; more than 4 MB waiting for the screen let the stream rest. What the
  server no longer has is said in the output.
- What a program has written is told once for all windows with `filesChangedOnDisk()` when it ends (`projects.js`): the folder of a clone,
  otherwise "many files". Only a test run tells nothing: it may start with every save.
- An entry somebody has written into a project (`own` in `launchRun`) shows its command, folder and the names of its variables before
  the first start and after every change of them. The browser remembers a SHA-256 of the three for each entry (`agreeToStart`).
  Every way to a start goes through `launchRun`, so nothing can start an own entry past the question. The values of variables appear
  only in the dialog.
- A start ends at most one run of its entry: the one on the screen, else the newest. One that runs for ten minutes without a port is
  only ended after a question. `again: "parallel"` starts beside the others; `runName` numbers equal names.
- `run.json` keeps what it does not know. `changeRunConfig` makes one change in the file as it is at that moment, writes it with the
  `sha` it was read with, and not at all when it cannot be read. Two versions of one entry are a question to the user. What goes
  without saying is not written.
- `run-notice.js` keeps what this tab has started in the session storage until its end was seen or told: a notification only for
  runs of at least ten seconds, only from the window that started them and only while nobody looks; after a reload one message for
  all. `setRunNotice(kind, fn)` words it for other kinds of runs. `previewWish(run)` is `ask`, `open` or `never`; "open" is
  carried out here, once for each start, with `openPort`.
- Only a run that has failed makes problems, after its last output (`runOutputIsComplete`), and its next start takes them away. Runs
  of tests and clones make none. A line of output can have megabytes, because wrapped rows are joined: `run-crash-model.js` cuts it and
  has no expression that tries a line in more than one way.
- "Fix with Aura" hands `fixRun()` the command, the folder, the exit code and the output, and is not there while `aiState('agent')`
  says no. Whoever needs the text of a run that has ended takes `wholeRunOutput(run)`: its end is known before it is drawn.
- `preview-sources.js` keeps one stage for each source. A frame is hidden, never moved: moving loads its page again.
- Verify `TestCodeStudio{Runs,RunFlood,RunControl,RunEntryDialog,RunNews,RunHelp,Projects,PreviewSources}Browser` and `node --test` for
  `run-*`, `project-model`, `tools-model`. The fixture is `ui/code_studio_{runs,run_stream,projects}_fixture_test.go`: `program()` says
  what a command does, `fail()` refuses the next request. Its answers have to stay those of the server.

### Tools, publishing and the newer image

- `showMissing(host, { tool, packages, project, then, close })` is the one place where something is installed. The command is there to be
  read before it runs, and it runs as a task that can be seen. `then()` is called once, only by the bar whose button was pressed and
  only while it is open; a failure, a stop, the cross and another workspace take the wish back.
- `remedyFor` has every command. In the local workspace none needs `sudo`, and for an SSH server only the packages of a project are
  installed: its package manager is not guessed. Node always runs `install`, never `npm ci`, which deletes what is there first. A
  Python environment is only made anew (`--clear`) after it has failed to start in a run of this project (`packagesTrouble`).
- Rust is pinned by version and checksum (`RUSTUP`). A new version changes both checksums and the toolchain together. It goes into the
  home folder, so its command and its entry have no project folder, and a renewed container loses it: the text says so.
- Looking at tools never starts a container: local requests go through `sendRequest`. The server looks again every five seconds at
  most, `checkTools()` waits for that.
- The question before publishing and the request take their permissions from one value, `publishPlan`. The name in the manifest is
  text of a stranger: one short line in its own element, never in the title. After `app_permissions_new` the user is asked again, at
  most twice. An answer that was lost is looked up (`wasPublished`) before anything is sent again.
- The container is renewed only after the question of `askToRenewWorkspace()`, and without `update_available` there is no button.
  `container-start.js` hands the job of every status answer to `noteRenewal()`. The event `container` has `{ back: true }` when the
  container is there again, perhaps another one, and `{ back: false }` while a renewal goes on.
- Verify `TestCodeStudio{Publish,PublishTrouble,Missing,MissingWindows,Tools}Browser` and `node --test` for `publish-model`,
  `tools-model`, `tools-list-model`, `container-update-model`, `container-start`.

### Tests

- The tools report through their own extension points: a reporter for Node, vitest and jest, a plugin for pytest, a result class
  for unittest; Go and Rust say enough by themselves. The program travels in `CS_TEST_HELPER` (at most 32 KiB). It writes nothing
  into the project, ends with the exit code of the tool and leaves the flags of the user's own script as they are.
- A line counts only with the key of its run. Whatever a test prints stays output and changes no result.
- Nothing is made up. A test without an end has no result, whatever the exit code is; a run that did not come to its end says
  `incomplete`; a value that was read from a text says `from: 'text'`.
- `testCommand` runs just what was asked for. When a tool cannot, `context.asked` says what runs instead, or there is no command.
  `can` of a runner is what its tool really reports: change it only with a recording.
- `testId` is the same in the scan, in a run of everything and in a run of one test. The scan leaves out what it is not sure of.
- A parser changes with a recording of the real tool, never with a text from memory. `ui/testdata/code-studio-tests` has them with
  their commands, versions and exit codes; record in the image with `--network none`.
- Output is hostile: an expression of a parser looks at each sign once. Two open parts (`.*?`, `[^]*`) around something that can
  repeat take minutes for 100 KB; look for the parts one after the other. Add the shape to "made to be slow" in `test-events.test.cjs`.
- A long run is read by `createTestFeed`: at most one portion of a few milliseconds in each picture of the page, the rest belongs to
  the editor. Verify `node --test` for `test-*.test.cjs`, on Windows and in the image, which has pytest.
- The book belongs to the workspace: all its windows show the same results, and one of them reads the stream. After a reload the
  last runs are read once more from the server; nothing is stored in the browser.
- Green is only what has been reported as passed. Whatever was asked for and says nothing ends as "no result", and
  `testRunNote` says why. What does not compile goes to the problems until the next run, a failed assertion does not.
- Every start goes through `runTests(scope, { reveal, reason })`: one at a time for each project, everything is saved first, and
  `reason: 'save'` saves nothing, opens nothing, says nothing and takes no focus.
- The page hears `tests` at most ten times a second (`showTests`). Rows stay where they are when results come in: a new row above
  the window moves the scroll position, never the text under the eyes. The tree does not follow the running test.
- A place in the text is one of the file as it ran (`openTestTexts`): it moves with the lines, turns grey as soon as the text is
  another one, and gets its colour back when the change is undone. The words behind a line are a decoration, never part of the text.
- What programs, projects and servers say is text (`textContent`, `RUNS.cleanLabel`). No button is made from output.
- Test runs have no row among the terminals: `setRunPlace('test', …)` (`run-screen.js`) sends whoever wants to see one to the results.
- Verify `TestCodeStudioTest{Run,Tree}Browser`.

### Shells

- The terminal sends keys as binary UTF-8 frames of at most 16,000 characters and `{"type":"resize","cols","rows"}` as a text
  frame, only for a new size and never for a hidden or tiny screen. Closing a shell or the window sends `{"type":"end"}` before
  `close()`. A server text frame `{"type":"line"}` marks a shell without a screen (`session.lineMode`): nothing can be stopped
  there.
- Each terminal keeps its own DOM pane; xterm opens exactly once. Choosing, splitting and closing the dock only show and
  hide panes, so the screen stays. Session disposal removes the pane, socket handlers, data subscription and window
  disposer. Closing the last terminal leaves no session. Verify
  `TestDesktopCodeStudioPersistentTerminalDOMAndCleanup` and `TestCodeStudioTerminalSessionsBrowser`.
- No program tells the terminal that it runs. `terminal-model.js` knows it from Enter and from the prompt that
  returns; `terminalIsBusy(session)` is the one question for leaving a workspace (`terminalSettle`), which ends the shells. Stop
  means a run first; only without one it sends byte `0x03` to the shell where a program runs.
- What ended a terminal connection stands in its pane (`terminalClosed`, `renderTerminalNote`). It never comes back by
  itself after 4401 (signed out) and 4403 (forbidden), once after 1012 (new settings), otherwise with "Connect" or
  Enter. A new shell writes below the old text. Verify `TestCodeStudioTerminalEndsBrowser`.
- Output is untrusted: it writes nothing into the clipboard (no OSC 52), only `http` and `https` addresses open, with Ctrl or Cmd
  held (a tap on a touch screen) and without an opener; `localhost` is the workspace and goes to `openPort`. A printed file opens
  only when the project has it. Pasted text loses control characters and a line break at its end; several lines are shown first
  unless the shell knows pasted text. Verify `TestCodeStudioTerminalInputBrowser` and `terminal-model.test.cjs`.
- Other parts put a row above the shells with `addTerminalItem({ id, order, label, … })`, bring it forward with
  `showTerminalItem(id, { focus })` and give a screen of their own `terminalOptions()`; `term()` and `fit()` of the item let size,
  colours and search reach it. `prepareInTerminal(command)` types a command that the user starts with Enter: one line without
  control characters, never behind text somebody has typed.

### What a file is started with

- `runCommandFor` in `run-entries.js` knows the runners. A file without one says so (`codeStudio.noRunner`) and starts nothing.
- `.c` is compiled as C17 with GCC into a private `mktemp` directory, runs only after a successful build and is cleaned up
  afterward; Rust uses the same directory and `"$cs_run_dir/program"`. Headers do not run. Verify `TestDesktopCodeStudioC`.
- `.js`, `.mjs` and `.cjs` run with `node`; `.jsx`, `.ts` and `.tsx` with `tsx`. Verify `TestDesktopCodeStudioNode`.
- `.bas` runs as `wasbas-dev run <project>` when the project has an entry file (`wasbas.json`, `src/main.bas` or `main.bas`), so that
  its modules resolve, otherwise with the path. Verify `run-entries.test.cjs`.
