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
- `runs.js` - The list of runs and the only caller of `/api/code-studio/runs`. `run-control.js` starts, stops and restarts and draws
  the group in the deck. `run-screen.js` has the rows and screens. `run-dialog.js`, `run-notice.js` - Own entries; the end of a run.
- `tools-model.js`, `tools.js`, `tools-view.js`, `missing-bar.js` - Which programs are there and what helps when one is not.
- `test-runners.js`, `test-script.js`, `test-scan.js` - Which tool runs the tests of a project and with which command; the script
  "test" of a `package.json`; the tests in source lines. `test-events.js`, `test-parse-*.js` - What a run says, as the same
  events for every tool. `test-helpers.js`, `test-helpers-python.js` - The programs that report from inside the tools.
- `test-model.js`, `tests-*.js` - The list of tests, view, results and signs in the editor.
- `port-model.js`, `ports.js`, `ports-view.js`, `port-open.js`, `port-preview.js`, `port-keyboard.js`, `port-info.js` - Every
  decision about ports without DOM; the list, when it is asked for, and the offer; the view; opening in the dock or a tab and the ways
  on after an error; the page in the preview; who has the keyboard beside it; what it cannot do and why.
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
- An answer that was asked for before a start does not know the new run. `takeRuns` keeps it (`asked`), or its end would be told
  to every part. Verify `TestCodeStudioLateRunListBrowser`.
- `runView` decides words, tone and actions for every state and code. A code nobody knows gets an honest general sentence.
  Add a code to `run-codes.js` and its test, and never build such a sentence elsewhere.
- Text of programs, projects and servers is untrusted: `RUNS.cleanLabel` for names, `textContent` for everything, and
  `RUNS.shellQuote` for each word in a command. Reading a manifest never throws and never runs anything.
- The run saves through the tab queue first and stops after a failed save. A restart waits for the end of the old run; a run that cannot
  be stopped is not started twice. The new run takes the row of the last ended one of its entry.
- The row, the screen and the sign in the deck are there before the server answers, so that the program starts in the final
  size. The size is sent only by the window that has the focus. The deck lies in the title bar, outside of `studioRoot()`.
- A stream continues at the byte where it was (`from`). After 4401 and 4403 nothing connects by itself, after 1012 once; a refused
  upgrade ends in a look at the list. At most 8 streams are open; more than 4 MB waiting for the screen let the stream rest. What the
  server no longer has is said in the output.
- What a program has written is told once for all windows with `filesChangedOnDisk()` when it ends (`projects.js`): the folder of a clone,
  otherwise "many files". Only a test run tells nothing: it may start with every save.
- `run.json` keeps what it does not know. It is written with the `sha` it was read with, and not at all when it cannot be read.
- `preview-sources.js` keeps one stage for each source. A frame is hidden, never moved: moving loads its page again.
- Verify `TestCodeStudio{Runs,RunFlood,Projects,PreviewSources}Browser` and `node --test` for
  `run-*`, `project-model`, `tools-model`. The fixture is `ui/code_studio_{runs,run_stream,projects}_fixture_test.go`: `program()` says
  what a command does, `fail()` refuses the next request. Its answers have to stay those of the server.

### Ports and their pages

- The page of a port is a foreign program. `showPortFrame()` is the only place that makes a frame for one, with the rights of
  `PORTS.frameSandbox(mode, url, origin)`: `allow-same-origin` only for `localhost` and `gateway` with an origin that is not AuraGo's,
  never top navigation, an escaping pop-up or an `allow` attribute. `null` means no frame, never a frame with less. Each load makes a new frame.
- The address carries a key. It goes from the answer into `src` or into the tab and nowhere else: no message, title, clipboard,
  storage, console or thrown text. "Copy address" copies `localhost:<port>`.
- The frame may not open dialogs (`allow-modals`), in no mode: `alert()` and `print()` of a page would stand in front of the whole
  desktop. The popover of the info button says so and leads to a tab of its own, where everything works.
- A message of a page counts only from the window and origin of its own frame. Only `PAGE_CODES`, what the proxy itself puts on its
  error page, lead to one of our texts. Any other known code, such as one about the login, leads to a look at the list, at most
  every ten seconds, and the answer of the server decides. Nothing from a message is shown, a note is drawn once for each load, and
  after `PORT_MESSAGES_MAX` in a second nobody listens for the rest of it.
- There is one limit for loads nobody has asked for, whatever their reason: `PORT_RELOADS_MAX` in a row, then a card with a button.
  A page that stands for `PORT_STEADY_MS` or a new run starts the count anew. Only when the list of the server shows another process
  does the page still come back after that, at most every ten seconds and under a cover with "Reload now": a watcher restarts at every save.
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
- A port is offered once for each entry in a tab of the browser, as one sentence in the status bar; its number stays there and at the run. Databases, ports of other programs and
  high ports nobody has named are listed, not offered.
- When its program ends, the page stays under a cover and loads by itself once another process answers; the same process loads
  nothing. The end of the login and a read-only desktop remove the frame, because the server ends the access with them. Leaving the
  workspace forgets the page.
- The list belongs to the server. Add an error to `run-codes.js` and its way on to `portErrorInfo()`; the test of the model asks for both.
- Verify `port-model.test.cjs` and `TestCodeStudio{Ports,PortKeyboard,PortLinks,PortErrors}Browser`, whose pages lie on a second origin
  (`ui/code_studio_ports_fixture_test.go`). A mouse that is controlled from outside goes straight into a frame; `lab.mouse()` tells
  the desktop what a real one would have told it.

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
- A long run is read by `createTestFeed`: at most one portion of a few milliseconds in each picture of the page, the rest belongs to
  the editor. Verify `node --test` for `test-*.test.cjs`, on Windows and in the image, which has pytest.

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
