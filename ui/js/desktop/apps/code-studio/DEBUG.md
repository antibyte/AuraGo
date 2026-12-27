# Code Studio: the debugger

Part of `AGENTS.md` in this folder; its rules hold here too. The server's side is a bridge to the debug adapters, see
`internal/server/AGENTS.md` (Code Studio). What the adapters really do stands in `ui/testdata/code-studio-debug/README.md`.

## Parts

Each head comment names what the part offers to others. Models have no DOM and are tested with Node.

- The client. `dap-wire.js` - what was asked and whether an answer still counts. `dap-adapters.js` - what differs between Delve,
  debugpy and js-debug. `dap-breakpoints.js` - what a session was told and made of it. `dap-items.js` - frames, scopes and values
  for the views. `dap-stops.js`, `dap-state.js` - the state machine of one program with all its sessions. All of these are pure.
  `dap-session.js` is one WebSocket, `debug-program.js` the programs of a window: the only way to the client for every other part.
- `debug-ends.js` - Every way a program can end, its sentence and what helps next.
- `debug-store-model.js`, `debug-store.js` - Breakpoints, watch expressions and choices of a workspace, locked in the browser.
- `debug-commands.js` - Keys, the bug in the title bar, the word in the status bar, the question before a program ends.
- `debug-start.js` - The way of every start, and the only caller of `startDebugProgram()`. `debug-target.js` - what a start would take, why
  not, and the menu behind the bug. `debug-facts.js` - what has to be read for it first. `debug-tests.js` - tests: above the text, in
  the rows, at the cursor. `debug-missing.js` - a debugger, packages or an environment that is missing; `debug-remedies.js` (pure) knows
  what helps. `debug-problems.js` - a program that does not build, in the list of the problems.
- `debug-launch.js` - From a start line or a file to a configuration, `debug-launch-tests.js` from a test. `debug-shell-line.js` splits
  the line, `debug-launch-{go,python,node}.js` know the tools, `debug-launch-words.js` has what they share. All pure.
- `breakpoint-model.js`, `breakpoints.js` - Breakpoints that stay with their line of code, and what each looks like now.
  `breakpoint-files.js` - the same for files that nobody has open. `breakpoint-texts.js` - the lines of the program in a text that has
  changed, and the strip above it. `breakpoint-actions.js` - signs, menus, commands. `breakpoint-edit.js`, `breakpoints-list.js` - the
  row and the list.
- `debug-view.js` with `debug-variables*.js`, `debug-watch.js`, `debug-stack*.js`, `debug-card.js` - The view on the left. The card is
  what stands there without values: what can be debugged, that it runs, how it ended and what helps next.
- `debug-line.js`, `debug-exception.js`, `debug-names-model.js`, `debug-inline*.js`, `debug-hover.js`, `debug-bar.js`, `debug-source.js` - In the editor.
- `debug-console.js` - Pages, output and what Code Studio itself says there. `debug-console-model.js`, `debug-ansi.js` (both pure) -
  the lines and their colours. `debug-console-lines.js` draws them, `debug-console-input.js` is the field below them.
- `debug-explain.js`, `debug-explain-model.js` (pure) - What Aura gets to see of a stop. `debug-ports.js` - The ports of a debugged
  program, and their pages while it stands still; see "Ports and their pages" in `RUNS.md`.

## Contracts

### A program

- Nothing starts that the user has not started. 1012, a lost connection, a reload and another tab start nothing; a second start of
  the same file while the first is on its way does nothing. Verify `debug-program.test.cjs`, `TestCodeStudioDebugKeysBrowser`.
- What is waited for before a start (saving, the project of the file, a question) goes through `prepareDebug()`. The keys belong to the
  debugger from then on, or F5 would start the program beside it, and Shift+F5 calls the start off. After every wait
  `stillMayRun()` is asked again.
- A program belongs to its window. It ends with it, with the workspace and with the page, and `registerCloseGuard('debug')` asks before.
  A restart goes through `respawn`: it saves and asks like the first start, and begins only when the old program has gone.
- While nothing is debugged there is no socket, no timer and no request, and a key in the editor costs nothing.
- The state comes from `debugProgram()`, the news from `debug-state` with `{ program, change }`. `program` is null for `store`.
  Output is not on the bus: `program.onOutput(fn)`.
- Of two programs `debugProgram()` is the one at hand: the chosen one, and when that has ended the other one, so keys, bar and line never
  belong to a dead program. `shownDebugProgram()` stays with the chosen one, also after its end, for the card and the console alone.
  Who does something with a program takes `takeDebugProgram()`, which also shows it. An end by the user hands the view over at once; any
  other end stays to be read, and the news about the other program are `quiet`: nothing moves for them.
- `stopped.frame` is null until the frames have come, a moment after `stop`. A view waits for `focus`.
- A step is `resume` with `program.stepping` set and `stop` a few milliseconds later. A view leaves its line and its values where they
  are, dims them after 200 ms and puts the new ones in their place. Only `resume` without a step, and `end`, take them away.
- A question never rejects: `{ ok, value }` or `{ ok: false, why, text, code }`. `old` is no error: the program has gone on, so the
  answer is dropped without a word. An item (`frame`, scope, value) is good until the next stop, never keep one longer.
- Thread 0 exists (js-debug), and so does a line 0 (unknown). Compare with `undefined`, never with "falsy".

### A start

- `debugTarget()` answers for the bug, its key, the card and the menu: the chosen entry, else the file in front, else the only entry a
  debugger can take. What is chosen and cannot be debugged comes along as `instead`. The key takes the next best thing and says so, a
  click opens the menu with the reason: the bug never does nothing. While a new project is still being read (`debugChoosing()`) neither
  means the former entry.
- A wish `{ key, label, read(instance, ask), … }` stands for one thing to debug. `beginDebug(wish)` is the only way to start one, and a
  restart reads its wish again: a line that was changed is asked about once more. The key is that of the runs (`entryKey`), `file:` with a path, or
  `tests:` with the tests. Two programs with one key do not exist.
- `readyDebug()` is the order: save every changed file and read, reason, debugger there?, place to stop, `prepareRun()` (question, long calculation, what is
  left of a run), packages, end the run or the tests. The first of them that says no has told the user, and `null` comes back.
  Running and debugging share the question, its memory and `prepareRun()` / `endRunForStart()` in `run-control.js`.
- A line goes to the debugger word for word, or not at all: `debug-shell-line.js` refuses whatever a shell would have to work out, and
  the reason names that part. A new tool belongs into `debug-launch-{go,python,node}.js` with a row in `debug-launch.test.cjs`,
  and is tried with the real adapter: js-debug drops empty arguments, for example, and Go builds no package in a folder named `größe`.
- An entry of the user belongs to the project of the folder it starts in (`projectOfEntry()`), not to the folder of its `run.json`: packages,
  environment and scripts are those of that project. An offer nobody has taken up goes when the next program starts (`dropDebugMissing()`).
- What an adapter says when it refuses a start stands in the console before our own sentence (`sayDebugRefusal()`). A program that is
  not there is `program_missing`, a code of the page alone. Verify `TestCodeStudioDebugEntryElsewhereBrowser`.
- Only a line of Node may go through `/bin/sh -c`, because js-debug follows the processes below it: for what js-debug would lose, and for
  scripts and tests whose line needs a shell.
- Tests are those of `testParts()`, so a debugged test is the one a run would take. Its result stays that of the last run. A single test
  that has failed stops at its failure once. How tests ended is known only for the codes 0 and 1 (`debugTestsText`), never in Node.
- For an older managed image, offer renewal only when Docker has a replacement. Otherwise offer the missing adapter in the
  user's home folder alongside "Check again". Use the same setup, network and write checks as for a custom image.
  `code_studio_debug_missing_contract_test.go` compares the local commands with the server's SSH commands and the image pins.
  Verify `debug-remedies.test.cjs` and `TestCodeStudioDebugMissingBrowser`.
- What was missing goes on by itself after a click, once: with the same wish, and only in the workspace it was asked in.

### Keys

- F5 and Shift+F5 are shared with the run commands, F10 and F11 with the browser and the desktop. A command with `takesKey: () =>
  debugHasKeys()` gets its key only then, also while it cannot run; without it the key goes on to the desktop.
- What a held key still sends when its program has ended belongs to nobody (`state.takenKey` in `shortcuts.js`). Without that a held F5
  would start the program anew.

### Breakpoints

- `debugStore()` is in memory and the same object until something changes, so a comparison with `===` is enough.
  `changeDebugStore(fn)` returns '' or why it was not kept. `known` is false until the browser has been read, `kept` false when nothing
  is kept: say that once, and go on.
- The adapter gets lines, conditions and log texts, never an id. What it made of one is `program.breakpoint(id)`; its `message` is the text
  of the adapter and stands small below a sentence of ours.
- A breakpoint that is taken away and set again on its line has a new id and the same request, and js-debug answers that with nothing.
  `dap-breakpoints.js` takes over what is known (`takeOver`). A new state of a breakpoint belongs there, not into a view.
- There are two texts while a program is debugged: the one it was started with and the one on the screen. `debugLineOnScreen(path, line)`
  and `debugLineAtStart(path, line)` in `breakpoint-texts.js` are the only way between them; 0 is "nobody can know", and nothing is
  drawn. They follow the edits; only what was written while nobody looked is compared. The strip saves every changed text before it
  starts again.
- A breakpoint belongs to its line of code. The marks of the editor follow what is typed, and the store gets their lines 200 ms later.
  Whenever a text comes from somewhere else (disk, Aura, a branch, a file that opens), `reanchor` in `breakpoint-model.js` looks for the
  line by its words. What is not found keeps its number, and what lies behind the end has no sign but stays in the store.
- A start waits for `breakpointsAreReady(adapter)`, at most three seconds: files that nobody has open are read before their lines are sent.
- `breakpointStanding(path, item)` is the only answer to "does it work", with its reason. A sign, a title, a row of the list and a screen
  reader all take it from there. The forms differ without colours.
- A view that is no tab of a file (the source of a library) gets breakpoints with `{ path, view, takesBreakpoints: true }`, and calls
  `drawBreakpointsSoon()` when its text is there. Everything else has no lane for them: comparisons, old versions, pages.
- `runToLine(path, line)` sets one that is sent once (`breakpointOnce`) and goes on only when the adapter has accepted it. It is gone at the
  next stop, wherever that is.
- A sign ends 3 pixels before the number, with two digits as with five, and never moves the text. The lane is 20 pixels, 32 for a finger.
- What an adapter cannot do is not sent (`unable`): it would stop every time.
- A condition that cannot be evaluated is no error of the program. `conditionSaidBy()` and `failedCondition()` in `dap-adapters.js` know
  the words of the adapters; the console says it once and the breakpoint keeps it (`mark.fails`) until the condition is another one or the
  program has stopped there. Delve stops because of it: that stop has the reason `condition`, which is ours. debugpy says nothing at all
  about a name that does not exist. Verify `TestCodeStudioDebugReviewBrokenConditionIsNoCrashBrowser`.
- Where the adapter has moved a breakpoint, the list, the title and the label name the line it really has.

### The Debug view

- After a stop it asks in this order: callers, scopes, variables of the open scopes, watch expressions with open rows, threads. Only for
  sections that are open in a view that is on the screen, once for each round (stop, thread, frame, change of a value). Threads wait
  120 ms while a key is held. `TestCodeStudioDebugViewBrowser` counts the requests of ten steps.
- The rows of the last stop stay the same elements until the new values are here. A mark (`is-changed`) means "another value than the
  one this row has shown last in this function at this depth": a stop that was over before its values came counts for nothing, or the
  marks would flicker with a held key. An answer with `old` takes the row out of the round; asking again would never end.
- One tree for every place: `renderVariableTree(host, item, options)` for a tooltip and the console, `createDebugTree()` for a section.
  Whatever shows a value goes through `coverValue(name, value)` or `coverText(text)` of `debug-variables-model.js` (secrets) and
  `debugMark()` (signs that turn the direction of a text), also in a title, a copy and a text for Aura. `debugStackText(frames)` does so.
- Which names mean a secret stands in `isSecretName()` alone, with words of all sixteen languages. `pass` alone counts unless the value is
  a number, the second part of a pair counts when the first one names it, and a refusal that repeats the value goes through
  `coverRefusal()`. A new name needs a row in `debug-variables-model.test.cjs`, also one that must not be covered.
- Node's adapter shows the values of a scope as they were at the stop (`snapshots`), so after a change `debugValuesNow()` asks for each
  name anew.
- A field for a new value belongs to the function it was opened in and closes when another one is shown. What the debugger has confirmed
  counts as long as it still reads the old value (`confirmValue()`), because js-debug reads a scope once for each stop.
- A start turns to the layout "Debug" and remembers the one before (`state.debugReturn`). The end of the last program goes back when
  the user has stopped it, or when it ended well after a stop and the keyboard is neither in the view nor in the console. Any other
  end stays. Another layout, chosen in between, ends the memory; Zen and a restart change nothing. `TestCodeStudioDebugLayoutBrowser`.
- Offered as soon as they exist: `debugLastLabel()` (D1) for "Last: …" on the
  card, `installDebugger(program)` (D1) for the step `install`. "Stop at the start" calls `debugAgain({ stopAtStart: true })` (D1).
- Conversations no recording has are made by `debug-view.fixture.cjs`: `newCodeStudioDebugView(t, '{"stops":20}')`. Those with much or
  odd output, questions and secrets come from `debug-console.fixture.cjs`: `newCodeStudioDebugConsole(t, '{"flood":100000}')`.

### The console

- Hearing output only sorts it into the book (`addOutput`): the server ends a program whose page is too slow. Drawing happens once for
  a frame, at most every 80 ms while more than a block of lines has come, and only while the console can be seen. Kept are 5,000 lines
  and 2 MiB; the line at the top names how many are gone. `TestCodeStudioDebugConsoleBrowser` types while 100,000 lines come.
- An escape sequence can set a colour and nothing else. `debug-ansi.js` throws the others away, also when they are cut in two by the end
  of a message. No line is made with `innerHTML`.
- An element belongs to its line for as long as the line is there; that keeps a selection, the keyboard and open objects. What makes a
  line higher after it was drawn goes through `keepDebugEnd()`, or the console leaves its end and stops following.
- An object can be opened while its stop lasts. Afterwards `renderVariableTree().end()` leaves what was read, without arrows for the rest.
- An expression runs on Enter and at no other time, also not to complete it: suggestions are names (`completions` of the adapter, or
  the loaded values). Enter takes a suggestion only when an arrow key has chosen it. After an evaluation the values are read again.
- What was evaluated is remembered in memory and nowhere else. Neither it nor output may go to `console.*`, a title or a notice.
- The program has no input. `asksForInput()` looks for a question nobody can answer, and the console offers the start in a terminal.

### Explaining a stop

- `explainStop()` sends nothing: it puts a sentence into the field of Aura and a chip for each part. What a chip shows is what goes along,
  letter by letter; foreign text is never a part of the sentence.
- A value whose name, content or neighbour looks like login data is left out as a whole and named only on the chip. A new source for
  the chips goes through `debug-explain-model.js`, whole and before it is cut. `TestCodeStudioDebugAuraBrowser` looks for a password that
  stands in a variable, in a field, in the text of the exception and in the arguments of a caller.

### In the editor

- `debugPlaces()` in `debug-line.js` is the one answer to "where does it stand" for everything in the text, `onDebugPlace(fn)` tells when
  it is another one. `stop` is the frame of the program, `frame` the chosen one, `lead` the one the program has chosen itself: at an
  exception in a library that is the first own line, and gold stands there. Blue is only for a caller that somebody has chosen.
- The line is drawn in the same call as the answer that names it, and stays until the next place is known. After 200 ms of a step it goes
  and the values turn pale. Whoever writes keeps the keyboard and the file: another one comes to the front 1.5 s after the last letter.
- `keepDebugLineSeen()`: at another size of the text whoever has seen the line goes on seeing it, and its card where both have room. Whoever
  has scrolled away stays there. A new thing that takes height from the text needs nothing more than that.
- A held key takes its next step when the last one can be seen (`debugStepIsShown()`, `repeats` of the commands): the line within 400 ms,
  the values within 60 ms. Otherwise the line would stand still with a slow adapter and be somewhere else in the end. Values that are older
  than their line for more than 200 ms are pale (`data-debug-old`).
- A file that is brought by a stop is a passing tab of the debugger. The next one takes its place, never that of a tab somebody has opened,
  and "Back" does not lead through all of them.
- Values in the code are those the Debug view has loaded for this stop, and never ask anything: with that view or its section "Variables"
  closed there are none. A name counts where the syntax tree says that it is a variable of the function that stands still
  (`debug-names-model.js`). `debug-inline-model.js` decides which line shows it and leaves out what says nothing, such as locks and addresses.
- The pointer asks only for what `debug-names-model.js` allows: names, members and an index that is a literal or a name. It is a list of
  what is allowed, on the syntax tree and not on the text. A value that is here already is not asked again. A getter, a proxy or a property
  of Python can still run code when it is read; nobody can see that from outside, so nothing is asked before the pointer has rested.
- `debugBarSpot()` weighs what the bar would cover: search field, cards and strips, the line of the stop, the caret, sticky lines. It stays
  where it is as long as nothing of that is below it. Something new that floats over the text belongs into `debugBarRoom()`. With less than
  640 pixels of text the bar is a row below it.
- A library is a tab of the kind `debug-source`: read-only, with line, values and breakpoints. Without a text the page says where the program
  is and why there is nothing to read. Its text stays when the program ends, a reload of the page closes it.
- Conversations with other places, answers for the pointer and an exception in a library: `debug-editor.fixture.cjs`.

### What is not ours

- Names, values, messages, paths and output are text of a stranger: `textContent`, never a title of the desktop, a notice, a log or a
  prompt that nobody has seen. Conditions, log texts and watch expressions are code of the user: they are kept locked
  (`sealing.js`), never in the project, and nothing of a project may write one.
- A path of a frame never goes through `normalizeCodeStudioPath()`. `workspaceFileOf()` decides whether it is a file of the workspace,
  and `frame.path` is its answer. For everything else there is `program.source(frame)`.
- Looking at a value can run code: a getter or a proxy in Node, a property or `__repr__` in Python. So nothing is asked that nobody
  sees, a hover asks only for names and member paths and only after the pointer has rested, and `evaluate` with `repl` runs only what
  the user has sent with Enter.
- The adapter runs in the workspace. Whoever can start programs there can reach its port on the same computer (js-debug has no login).
  When something of a session is left behind, the bridge says `debugger_leftovers`; `debugNoticeText()` has the sentence.

## Who owns what

Nobody changes `dap-*.js`, `debug-program.js`, `debug-store*.js` or `debug-commands.js` for a view: what is missing there is added
there, with a test.

## Colours

`--cs-breakpoint`, `--cs-stop-line`, `--cs-frame-line` and `--cs-changed` in `code-studio-base.css` are measured in every theme and both
looks. Code on `--cs-stop-line` keeps 4.5:1, therefore it is a bright yellow in light themes and not the amber of the warnings, and
comments on it take `--cs-soft`.

## Verification

- `node --test ui/js/desktop/apps/code-studio/dap-*.test.cjs ui/js/desktop/apps/code-studio/debug-*.test.cjs`. `debug-shell.fixture.cjs`
  is a window without a browser, `dap-replay.fixture.cjs` plays the recordings and calls everything a misfit that no recording fits.
- `go test ./ui -run '(?i)(CodeStudioDebug|FakeCodeStudioDAP)' -count=1`, with `AURAGO_RUN_BROWSER_SMOKE=1` in the browser
  (`newCodeStudioDebug(t, recording)`; a recording with several starts gives one to each). `code_studio_debug_start_browser_test.go` has
  the ways to a start, `code_studio_debug_ways_browser_test.go` what stands between. Breakpoints: `node --test ui/js/desktop/apps/code-studio/breakpoint*.test.cjs` and
  `go test ./ui -run '(?i)CodeStudioBreakpoint' -count=1` in the browser. `code_studio_debug_contract_test.go` compares codes and limits with the server.
- A recording is right only for the versions it was made with. A new version of an adapter is recorded anew
  (`TestCodeStudioDAPRecord` in `internal/server`), and the client is tried against the real bridge.
