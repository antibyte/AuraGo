# Code Studio: terminals, runs, tests, ports and projects

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side: `internal/server/AGENTS.md` (Code Studio).

## Parts

Each head comment names what the part offers to others. Models have no DOM and are tested with Node.

- `terminal.js`, `terminal-connection.js`, `terminal-view.js`, `terminal-list.js`, `terminal-commands.js`, `terminal-input.js`,
  `terminal-links.js`, `terminal-find.js`, `terminal-model.js` - Shells: sessions with xterm.js, socket and how it ends, panes,
  split and size, the list with names and rows of other parts, commands, copy, paste and menus, links, search, rules without DOM.
- `project-model.js`, `projects.js` - What a project is, read from names and manifests; the list of each workspace, when it is
  read again, and the name of the whole.
- `server-limits.js`, `fingerprint.js`, `command-needs.js` - How much the server takes, in bytes; SHA-256; whether a command needs the
  packages of its project or compiles first.
- `run-entries.js`, `run-config.js`, `run-choice.js` - What a project or an open file can be started with; own entries in
  `.code-studio/run.json`; the choice in the deck.
  A project that was just made is a pending choice (`holdRunChoice`) until its entry is found: whoever starts what is chosen asks
  `whyNotStart()` and `pendingRunChoice()` first, or the former project starts.
- `run-codes.js`, `run-model.js`, `run-words.js` - Sentences for every code of the server; what a run is and what can be done
  about it (`runView`), names and quoting; the same as text. `run-target-model.js` - Which run Stop, Restart and F5 mean.
- `run-stream-model.js`, `run-stream.js` - Offsets, close codes and pauses without a socket; the connections.
- `runs.js`, `lost-answer.js` - The list of runs and the only caller of `/api/code-studio/runs`; what an answer that never came
  means. `run-control.js` starts, stops and restarts; `run-ask.js` asks before a start. `run-deck.js`, `run-menu.js` - The group in
  the deck and its menu. `run-screen.js`, `run-head.js` - Rows and screens; the line above the output, more actions, the output in a
  tab.
- `run-start-model.js` - What is asked before a start, and what the dialog checks and writes. `run-config-file.js` reads and writes
  `run.json`, `run-dialog.js` is the dialog.
- `run-crash-model.js`, `run-problems.js` - Problems from the output of a failed run; `last` is the error the output ends with. `run-notice.js` - The end of a run nobody saw.
- `tools-model.js`, `tools.js`, `missing-bar.js` - Which programs are there, what helps when one is not, and the bar that sets it up.
  `tools-list-model.js`, `tools-view.js` - The tab with every tool: what it is for, an example, what the project needs.
- `container-update-model.js`, `container-update.js` - The container of the workspace gets a newer image.
- `test-runners.js`, `test-script.js`, `test-scan.js` - Which tool runs the tests of a project and with which command; the script
  "test" of a `package.json`; the tests in source lines. `test-events.js`, `test-parse-*.js` - What a run says, as the same
  events for every tool. `test-helpers.js`, `test-helpers-python.js` - The programs that report from inside the tools.
- `test-model.js`, `test-notices.js` - Tests and results, and what went wrong outside of them, without DOM. `tests-find.js` finds
  the tests and keeps one book for each workspace, `tests-start.js` starts them, `tests-run.js` reads the runs, `tests-status.js`
  says what there is to say about all, `tests-rows.js` is what a test looks like and offers everywhere, `tests-view.js` the view on
  the left, `tests-results.js` and `tests-page.js` the results below, `test-compare.js` where two values differ, `tests-editor.js`
  rows, signs and words in the text.
- `port-model.js`, `ports.js`, `ports-view.js`, `port-open.js`, `port-preview.js`, `port-keyboard.js`, `port-info.js` - Every
  decision about ports without DOM; the list, when it is asked for, and the offer; the view; opening in the dock or a tab and the ways
  on after an error; the page in the preview; who has the keyboard beside it; what it cannot do and why.
- `project-dialog.js`, `project-form.js`, `project-dialog-model.js`, `template-samples.js` - The dialog "New project" with its list
  and footer; the form for a template and its picture; templates, names, folders and errors; what the running templates print.
- `clone-form.js`, `clone-watch.js`, `clone-model.js` - The form for a repository and its progress; clones that go on without the
  form, in the status bar and to their end; addresses, Git's output and the next step for every code.
- `project-next.js` - What follows both: files, start entry and the card. `project-start.js` - "New project" on the start page.
- `publish-model.js`, `publish.js` - Publishing as an app.
- `preview-model.js`, `preview.js`, `preview-view.js`, `preview-sources.js` - The HTML preview and what else its dock can show.

## Contracts

### Runs

- Everything a run button, F5 or a task starts is a run of the server (`startRun`), never a text in a shell and never `POST /exec`. It
  belongs to the workspace: nothing that happens to a page or a login ends it, and every window shows the same list.
- `studioRuns()` holds what the server said last. It is asked again after the desktop event `code_studio_run`, when a workspace opens,
  when the page comes back, before each start and after own actions; nothing polls. Without an answer `viewOfRun` says that nobody
  knows. A run missing from a list that knows none of the old ones has ended with AuraGo.
- An answer that was asked for before a start does not know the new run. `takeRuns` keeps it (`asked`), or its end would be told
  to every part. Verify `TestCodeStudioLateRunListBrowser`.
- `runView` decides words, tone and actions for every state and code. A code nobody knows gets an honest general sentence.
  Add a code to `run-codes.js` and its test, and never build such a sentence elsewhere.
- Text of programs, projects and servers is untrusted: `shownName` for names (hidden signs become points by the one rule of
  `hidden-signs.js`, and equal labels get a number), `textContent` for everything, and `RUNS.shellQuote` for each word in a command.
  Reading a manifest never throws and never runs anything.
- Every run, also that of one file, saves all changed files through the tab queue first and stops after a failed save. Text typed
  while that goes on is no failed save: what was there at F5 is started (`saveForRun`). `prepareRun()` is everything before the
  start and `endRunForStart()` ends the old one: the debugger uses all three, so nobody is asked twice. A restart waits for the old
  run and for what is left of it (`RUNS.mayGoOn`, `holdForRest`):
  nothing starts beside a rest without a click. The new run takes the row of the last ended one of its entry.
- What the deck names is what Stop, Restart and Shift+F5 mean: everybody asks `meantRunsNow()`. A run that is being stopped keeps its
  place, so a second click never reaches the next program. Verify `TestCodeStudioRunMeaningBrowser` and `run-target-model.test.cjs`.
- A lost answer is no failure (`LOST.isLost`): the page looks into the list before it says anything, and sends `request`, the name of
  one start, with which a server gives the same run again. Verify `TestCodeStudioRun{LostAnswer,Rest}Browser`.
- Whatever the server counts in bytes is counted with `server-limits.js`; its test reads the numbers from the source of the server.
- A run without a word for ten seconds says on its empty screen what it is busy with (`quietRunWords`), the tests in the line above
  their list. Nothing moves for it.
- Row, screen and the sign in the deck are there before the server answers, so that the program starts in the final size. Only the
  window with the focus sends the size. The deck lies in the title bar, outside of `studioRoot()`.
- A stream continues at the byte where it was (`from`). After 4401 and 4403 nothing connects by itself, after 1012 once; a refused
  upgrade ends in a look at the list. At most 8 streams are open; more than 4 MB waiting for the screen let the stream rest. What the
  server no longer has is said in the output.
- What a program has written is told once for all windows with `filesChangedOnDisk()` when it ends (`projects.js`): the folder of a
  clone, otherwise "many files". Only a test run tells nothing: it may start with every save.
- A command in a terminal is such a program too: at its prompt the open texts and the tree look again, unless `onlyLooks()`
  (`terminal-model.js`) says that it writes nothing. A command it does not know counts as one that writes.
- An entry somebody has written into a project (`own` in `launchRun`) shows its command, folder and the names of its variables before
  the first start and after every change of them; the browser remembers a SHA-256 of the three (`agreeToStart`). Every way to a start
  goes through `launchRun`, so nothing passes the question. The values of variables appear only in the dialog. They stand in `run.json`
  like any other text of the project: the local history keeps it, and Aura may read it. The dialog says that no password belongs there.
- A start ends at most one run of its entry (`runToReplace`). One that runs for ten minutes without a port is
  only ended after a question. `again: "parallel"` starts beside the others; `runName` numbers equal names.
- `run.json` keeps what it does not know. `changeRunConfig` makes one change in the file as it is at that moment, writes it with the
  `sha` it was read with, and not at all when it cannot be read. Two versions of one entry are a question to the user. What goes
  without saying is not written. What was typed into the dialog stays (`runDrafts`) until it is saved or dropped with its button.
- `run-notice.js` keeps what this tab has started until its end was seen or told: a notification only for runs of at least ten
  seconds, from the window that started them and while nobody looks; after a reload one message for all. `setRunNotice(kind, fn)`
  words it for other kinds of runs. A stop at the debugger is told the same way, without the ten seconds: only while nobody looks,
  with file and line and never with a value or the text of an error. `previewWish(run)` is `ask`, `open` or `never`; "open" is
  carried out here, once for each start, with `openPort`.
- Only a run that has failed makes problems, after its last output (`runOutputIsComplete`), and its next start takes them away; tests
  and clones make none. A line can have megabytes: `run-crash-model.js` cuts it and tries no line in more than one way.
- "Fix with Aura" hands `fixRun()` the command, the folder, the exit code and the output, and is not there while `aiState('agent')`
  says no. `fixRun`, `fixTest` and the problems cover what looks like a password before anything leaves the page; the values of the
  entry's own secret variables go along as `secrets`. Whoever needs the text of a run that has ended takes `wholeRunOutput(run)`: its end is known before it is drawn.
- `preview-sources.js` keeps one stage for each source. A frame is hidden, never moved: moving loads its page again.
- Verify
  `TestCodeStudio{Runs,RunFlood,RunControl,RunEntryDialog,RunFormKeeps,RunNames,RunStatus,RunWaits,RunNews,RunHelp,Projects,PreviewSources}Browser`
  and `node --test` for `run-*`, `project-model`, `tools-model`. The fixture is
  `ui/code_studio_{runs,run_stream,projects}_fixture_test.go`: `program()` says what a command does, `fail()` refuses the next
  request. Its answers have to stay those of the server.

### Tools, publishing and the newer image

- `showMissing(host, { tool, packages, project, then, close })` is the one place where something is installed. The command is there
  to be read before it runs, and it runs as a task that can be seen. `then()` is called once, only by the bar whose button was
  pressed and only while it is open; a failure, a stop, the cross and another workspace take the wish back. Missing packages are a
  matter of the command: `packagesOfMissing(project, command, program)`. "Start anyway" holds until the command or the project file
  changes.
- `remedyFor` has every command. In the local workspace none needs `sudo`, and for an SSH server only the packages of a project are
  installed: its package manager is not guessed. Node always runs `install`, never `npm ci`, which deletes what is there first. A
  Python environment is only made anew (`--clear`) after it has failed to start in a run of this project (`packagesTrouble`).
- Rust is pinned by version and checksum (`RUSTUP`). A new version changes both checksums and the toolchain together. It goes into the
  home folder, so its command and its entry have no project folder, and a renewed container loses it: the text says so.
- Looking at tools never starts a container: local requests go through `sendRequest`. The server looks again every five seconds at
  most, `checkTools()` waits for that.
- The question before publishing and the request take their permissions from one value, `publishPlan`. The name in the manifest is
  text of a stranger: one short line in its own element, never in the title. After `app_permissions_new` the user is asked again, at
  most twice, and so after `app_manifest_changed` when there was a question: the request names the `revision` of the manifest that was shown. An answer that was lost is looked up (`wasPublished`) before anything is sent again. Why an app is refused is said by
  `reason` of the answer (area `app` of `run-codes.js`); without it the words of the server stand there as its own.
- The container is renewed only after the question of `askToRenewWorkspace()`, and without `update_available` there is no button.
  `container-start.js` hands the job of every status answer to `noteRenewal()`. The event `container` has `{ back: true }` when the
  container is there again, perhaps another one, and `{ back: false }` while a renewal goes on or when something else that is offered
  has changed: a newer image, or the network.
- Verify `TestCodeStudio{Publish,PublishTrouble,Missing,MissingWindows,MissingCommand,Tools}Browser` and `node --test` for
  `publish-model`, `tools-model`, `tools-list-model`, `container-update-model`, `container-start`.

### Ports and their pages

- The page of a port is a foreign program. `showPortFrame()` is the only place that makes a frame for one, with the rights of
  `PORTS.frameSandbox(mode, url, origin)`: `allow-same-origin` only for `localhost` and `gateway` with an origin that is not
  AuraGo's, never top navigation, an escaping pop-up or an `allow` attribute. `null` means no frame, never a frame with less. Each
  load makes a new frame.
- The address carries a key. It goes from the answer into `src` or into the tab and nowhere else: no message, title, clipboard,
  storage, console or thrown text. "Copy address" copies `localhost:<port>`.
- The frame may not open dialogs (`allow-modals`), in no mode: `alert()` and `print()` of a page would stand in front of the whole
  desktop. The popover of the info button says so and leads to a tab of its own, where everything works.
- A message of a page counts only from the window and origin of its own frame. Only `PAGE_CODES`, what the proxy itself puts on its
  error page, lead to one of our texts. Any other known code, such as one about the login, leads to a look at the list, at most
  every ten seconds, and the answer of the server decides. Nothing from a message is shown, a note is drawn once for each load, and
  after `PORT_MESSAGES_MAX` in a second nobody listens for the rest of it.
- One limit counts all loads nobody has asked for: `PORT_RELOADS_MAX` in a row, then a card with a button. A page that stands for
  `PORT_STEADY_MS` or a new run starts the count anew. After that only another process in the list of the server brings the page
  back, at most every ten seconds and under a cover with "Reload now": a watcher restarts at every save.
- The keyboard belongs to the user (`port-keyboard.js`). It stays in the page after a click into it, after Tab and after our own
  `focus()`. What the page takes itself goes back at once, to the place and the selection; the second time within a minute the page
  is taken away until somebody clicks "Show again". Give the keyboard back only after the `blur` event: inside it the document
  names the editor, but the browser goes on sending the keys to the page. Judge both in the event and with the next frame: the
  browser tells about the mouse once in a frame, so a busy desktop hears of it too late, or only when it has left again.
- The path field takes a path (`PORTS.pagePath`), never an address. A tab of its own is opened in the click, loses its `opener`
  before it gets an address, and is closed when the request fails. It goes there through a link with `noreferrer`, so that the page
  does not learn the address of AuraGo. A blocked tab is opened by the button of the notice; never advise allowing pop-ups.
- `GET /ports` is asked only while a run is active or something shows ports, and never by a hidden page. `run-screen.js` tells
  `notePortsIn()` what a program prints, so that a named port is found at once.
- A port is offered once for each entry in a tab of the browser, as one sentence in the status bar; its number stays there and at
  the run. Databases, ports of other programs and high ports nobody has named are listed, not offered.
- A debugged program counts like a run (`debug-ports.js`): the server names it in `debug_session`, `portRuns()` has both. While it
  stands still the preview keeps the page and says why it waits, with "Continue" beside it. A time limit that ran out meanwhile
  (`page.outlasted`) is no error: it loads again when the program goes on. That counts as a load nobody has asked for, because a
  breakpoint in the handler of the page stops the program anew with each of them.
- When its program ends, the page stays under a cover and loads by itself once another process answers; the same process loads
  nothing. The end of the login and a read-only desktop remove the frame, because the server ends the access with them. Leaving the
  workspace forgets the page.
- The list belongs to the server. Add an error to `run-codes.js` and its way on to `portErrorInfo()`; the test of the model asks for
  both.
- Verify `port-model.test.cjs` and `TestCodeStudio{Ports,PortKeyboard,PortLinks,PortErrors}Browser`, whose pages lie on a second origin
  (`ui/code_studio_ports_fixture_test.go`). A mouse that is controlled from outside goes straight into a frame; `lab.mouse()` tells
  the desktop what a real one would have told it.
- The preview shows a page in a frame with `sandbox` without `allow-same-origin` and takes messages only from that frame, with origin
  `null` and in the shape of `preview-model.js`. The frame is built once: device sizes, docks and layouts change its size, never its
  address. Console messages of the page are untrusted text and reach Aura only as a draft. Verify `TestCodeStudioPreviewDevicesBrowser`,
  `TestDesktopCodeStudioPreviewBrowser`, `TestCodeStudioSurfaceKeepsViewsBrowser` and `preview-model.test.cjs`.

### Tests

- The tools report through their own extension points: a reporter for Node, vitest and jest, a plugin for pytest, a result class
  for unittest; Go and Rust say enough by themselves. The program travels in `CS_TEST_HELPER` (at most 32 KiB). It writes nothing
  into the project, ends with the exit code of the tool and leaves the flags of the user's own script as they are.
- A line counts only with the key of its run. Whatever a test prints stays output and changes no result.
- Nothing is made up. A test without an end has no result, whatever the exit code is, and `testRunNote` says why; a run that did not
  come to its end says `incomplete`; a value that was read from a text says `from: 'text'`.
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
- Green is only what has been reported as passed, never a run whose tool ended with a failure. What does not compile goes to the
  problems until a run has looked at the same package or file again (`test-notices.js`); a failed assertion does not.
- Every start goes through `runTests(scope, { reveal, reason })`: one at a time for each project, everything is saved first, and
  `reason: 'save'` saves nothing, opens nothing, says nothing and takes no focus.
- The page hears `tests` at most ten times a second (`showTests`). Rows stay where they are when results come in: a new row above
  the window moves the scroll position, never the text under the eyes. The tree does not follow the running test.
- A place in the text is one of the file as it ran (`openTestTexts`): it moves with the lines and is grey while the text is another
  one. The words behind a line are a decoration, never part of the text. No button is made from output.
- Test runs have no row among the terminals: `setRunPlace('test', …)` (`run-screen.js`) sends whoever wants to see one to the results.
- Verify `TestCodeStudioTest{Run,RunEnds,Tree}Browser` and `TestCodeStudioTestsTellTheTruthBrowser`.

### New projects and clones

- The page judges names, folders and addresses like the server. The rules, the tools and the permissions of the templates stand in
  `project-dialog-model.js`; `ui/code_studio_templates_contract_test.go` compares them with the code of the server. Whoever creates
  the desktop app agrees to its permissions, so `APP_PERMISSIONS` names every one of them.
- Pictures are never drawn from memory: `scripts/code-studio-template-samples.mjs` makes them and `template-samples.js` from running
  templates. Do that again after a change to a template.
- An error stands at the field it belongs to (`fieldOfError`, `nextStep`) and takes nothing that was typed; so do another template and
  closing the dialog. When it is not certain whether a project was made, the dialog looks for its folder and says what is true.
- An address with a password is refused in the page and never sent. The field is the only place that has it: drafts, notices, the
  status bar and the browser's storage get `keepable()`.
- A clone is a run. The dialog only watches it: closing, another window and a reload end nothing, and `cloneWatches()` reads each one
  once. `createProgress` takes the percent and the size from Git's lines; an unknown line only becomes the last line. Its row shows
  `git clone <address> <folder>` (`nameCloneRun`), not the script of the server.
- Commands for a login or a host key come into the terminal with `prepareInTerminal` and wait for Enter, with the way back beside
  them. For a changed host key that is first the look at the new one, and only then the command that removes the old one.
- Nothing of a project or a clone starts by itself. The card shows the command, for a clone also that it comes from the repository, and
  goes with the first start. What was made while nobody looked comes in front only after "Open files".
- Verify `TestCodeStudio{NewProject,Clone,StartPage}Browser`, `TestCodeStudioTemplate*`, `TestCodeStudioProjectNames*` and
  `node --test` for `project-dialog-model` and `clone-model`. Recordings of real clones: `ui/testdata/code-studio-clone`.

### Shells

- The terminal sends keys as binary UTF-8 frames of at most 16,000 characters and `{"type":"resize","cols","rows"}` as a text
  frame, only for a new size and never for a hidden or tiny screen. Closing a shell or the window sends `{"type":"end"}` before
  `close()`. A server text frame `{"type":"line"}` marks a shell without a screen (`session.lineMode`): nothing can be stopped
  there.
- Each terminal keeps its own DOM pane; xterm opens exactly once. Choosing, splitting and closing the dock only show and hide panes.
  Disposal removes the pane, socket handlers, data subscription and window disposer. Verify
  `TestDesktopCodeStudioPersistentTerminalDOMAndCleanup` and `TestCodeStudioTerminalSessionsBrowser`.
- No program tells the terminal that it runs. `terminal-model.js` knows it from Enter and from the prompt that
  returns; `terminalIsBusy(session)` is the one question for leaving a workspace (close guard `terminal`), which ends the shells. Stop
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
  A script runs with the shell and the options of its first line, without one with `bash`.
- `runCurrentFile()` decides like the debugger (`debugFileTarget()`): a file of tests runs its tests, a Go file outside
  `package main` says why it starts nothing, and a Go program is its folder (`go run ./cmd/app`) unless `goBuildsFolder()` says that
  the file is built alone. Verify `TestCodeStudioRunCurrentFileBrowser`.
- `.c` is compiled as C17 with GCC into a private `mktemp` directory, runs only after a successful build and is cleaned up
  afterward; Rust uses the same directory and `"$cs_run_dir/program"`. Headers do not run. Verify `TestDesktopCodeStudioC`.
- `.js`, `.mjs` and `.cjs` run with `node`; `.jsx`, `.ts` and `.tsx` with `tsx`. Verify `TestDesktopCodeStudioNode`.
- `.bas` runs as `wasbas-dev run <project>` when the project has an entry file (`wasbas.json`, `src/main.bas` or `main.bas`), so that
  its modules resolve, otherwise with the path. Verify `run-entries.test.cjs`.
