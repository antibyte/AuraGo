# Debugger recordings

What the debug page of Code Studio and the real debug adapters say to each other,
message by message. Tests of the front end answer from these files instead of
starting a debugger. `workspace/` has the programs that run in them. Nothing here is
part of the web files that AuraGo ships.

Each file is one conversation or a few of them in a row, in JSON lines:

- The first line names the recording, what it shows, the image and the versions.
  `dropped` counts the `loadedSource` events that are left out: js-debug sends one for
  each file, the page ignores them, and the first three of each socket are kept.
- `{"socket":1,"open":{…}}`: the page opens a WebSocket. `parent` is the session whose
  adapter asked for it with `startDebugging`.
- `{"socket":1,"from":"page"|"adapter","message":{…}}`: a DAP message. `"seq":0` marks
  a message of the bridge itself.
- `{"socket":1,"close":{"code":…,"reason":…}}`: the end of the WebSocket.

There are no times in them. The order within a socket is that of the messages; two
sockets can overtake each other.

## The recordings

| File | Shows |
| --- | --- |
| `go-steps.jsonl` | Stop at a breakpoint, over, out, into the standard library and out of it, the end with code 3 |
| `go-values.jsonl` | 1,200 goroutines, a list with 10,000 elements in parts, a map, a long text, evaluation in every context, changing a value, a refused completion |
| `go-panic.jsonl` | A panic, what the adapter says about it, the end with code 2; then the same without a filter for exceptions: no stop |
| `go-breakpoints.jsonl` | A breakpoint on a function, conditions, counts (5, >8, %4, >=3, ==2 and a wrong one), log text, a breakpoint set and a pause asked for while the program runs |
| `go-build-error.jsonl` | A program that does not build: the output of the compiler and the refused launch |
| `go-input.jsonl` | A program that reads its input and gets none; the page ends it after a few seconds if it has not ended |
| `go-file-and-flags.jsonl` | A file as the program, then a package folder with buildFlags as a list and as text |
| `go-tests.jsonl` | All tests of a package, one of which fails, then one test, then one subtest |
| `go-restart.jsonl` | Stop while the program runs, start again with the same session ID and port, stop while it is paused, start again |
| `python-steps.jsonl` | Stop, values, a list with 10,000 elements in parts, evaluation in every context, completion, changing a value, into the standard library, a jump that is refused and one that is not, a stop at sys.exit(3), the end with code 3 |
| `python-breakpoints.jsonl` | Conditions, counts (5, >8, %4, >=3, ==2 and a wrong one), log text, a breakpoint on a function, a breakpoint set and a pause asked for while the program runs |
| `python-errors.jsonl` | An unhandled error with the filter uncaught, then every error with the filter raised, then without a filter |
| `python-tests.jsonl` | One test with pytest by its node ID, one that fails, --no-cov without the plugin for it, one test with unittest |
| `python-input.jsonl` | A program that reads its input and gets none; the page ends it after a few seconds if it has not ended |
| `python-start-fails.jsonl` | A Python that is not there: the refused launch names it |
| `python-restart.jsonl` | As go-restart |
| `node-steps.jsonl` | Stop, values, a list with 10,000 elements in parts, evaluation in every context, a hover that changes something, completion, changing a value, steps, the end with code 3; then the same program with outputCapture console, whose object can be opened |
| `node-breakpoints.jsonl` | A stop at the beginning, conditions, counts (5, >8, %4, >=3, ==2 and a wrong one), log text, a breakpoint set and a pause asked for while the program runs |
| `node-errors.jsonl` | An unhandled error with the filter uncaught, then every error with the filter all, then without a filter |
| `node-child.jsonl` | A program that starts another Node process, with a stop in both |
| `node-typescript.jsonl` | TypeScript with tsx: the process of tsx, then that of the program, which stops in the .ts file |
| `node-scripts.jsonl` | npm, pnpm and yarn run start, npm run with two commands and a line of /bin/sh -c: the processes each one has; last npm again with resolveSourceMapLocations, which ends its warnings |
| `node-script-refused.jsonl` | npm run start whose own process the page refuses: the program still reports and stops |
| `node-input.jsonl` | As go-input |
| `node-start-fails.jsonl` | A runtime that is not there: no answer to the launch, the end comes from the bridge |
| `node-restart.jsonl` | As go-restart |
| `node-test.jsonl` | One test of a file with node --test by its name |
| `node-vitest.jsonl` | One test with vitest by its name |
| `node-jest.jsonl` | One test with jest by its name |

## Make them again

The recorder is `TestCodeStudioDAPRecord` in `internal/server`
(`code_studio_dap_record*_test.go`). It needs Docker and the image of Code Studio, and
starts one container without a network.

```bash
export AURAGO_DAP_RECORD=1 AURAGO_STUDIO_IMAGE=aurago-code-studio:dream
export AURAGO_DAP_LAB=/path/to/lab      # only for vitest and jest, see below
go test ./internal/server -run '^TestCodeStudioDAPRecord$' -count=1 -timeout 30m
go test ./internal/server -run '^TestCodeStudioDAPRecordings$' -count=1
```

- `-run '^TestCodeStudioDAPRecord$/^go-steps$'` makes only one.
- `AURAGO_DAP_RECORD_TO=<folder>` writes to another folder, to compare first.
- `AURAGO_STUDIO_DOCKER_HOST` names the Docker host, as for `TestCodeStudioDAPRealImage`.
- `AURAGO_DAP_LAB` is a folder with `node_modules` for Linux. The recordings were made
  after `npm install --no-save vitest@5.1.2 jest@30.5.2` in a copy of
  `workspace/orbit-lab`. Without it `node-vitest` and `node-jest` stay as they are.

The second test needs neither Docker nor the image and always runs. It fails if a
recording is missing here or in the recorder, if an answer has no request, if a socket
does not end, if a path of the computer that made them is left, or if a file was changed
by hand or is older than the last change of the replacements below.

## What is replaced

The recorder changes these values, and only these (`dapRecordRules`). The first value of
a kind gets the first replacement, the second one the next, and the same value the same
replacement everywhere in the file.

| Value | Replacement |
| --- | --- |
| Process IDs: `systemProcessId`, `name [1234]` of js-debug, `Process 1234 has exited`, `(node:1234)` | 1001, 1002, … |
| Ports of `debugpySockets` | 1001, 1002, … |
| Goroutines, also as `threadId` | 2, 3, …; 0 (none) and 1 (`main`) stay |
| The thread of the system behind a goroutine, `(Thread 1234)` | 1001 |
| Addresses in memory with 9 to 16 digits | `0x00c000000000`, `0x00c000000010`, … |
| The stack in a `runtime.g` of Go: `lo`, `hi`, `stackguard0`, `stackguard1`, `sp` | 824633720832 |
| `__pendingTargetId` of js-debug | 24 digits that count up |
| Durations of Go, pytest, debugpy, `node --test`, vitest and jest | 0 |
| The time and the shares in the last lines of vitest | 12:00:00 and fixed shares |
| The folder of the js-debug socket, `/tmp/aurago-dap-…` | `/tmp/aurago-dap-folder` |

Session IDs come from the recorder and are the same in every run. Two runs can still
differ in this, so a test must not depend on it:

- how the output of a program is cut into events (put together it is the same), and the
  order across sockets;
- how far a program is when it is paused while it runs, and how often a condition that
  fails has been reported until then (`*-breakpoints`);
- the order of the exception filters in the answer of Delve, where it cuts long values and
  which numbers the goroutines of a test have;
- the numbers of `variablesReference` from debugpy;
- which of the loaded files js-debug names first, also in the warnings of npm;
- the end of js-debug with several processes. On a busy computer the first socket says
  `terminated` before its children, and then a child can close without `terminated` and
  any socket without an answer to `disconnect`.

## What they show that is easy to get wrong

All adapters

- js-debug counts threads from **0**. Delve names no thread after a pause: the page asks
  for `threads` and takes the one whose name starts with `* `, or the first one.
- A program that reads its input gets none. Python sees the end of the input at once; Go
  and Node wait until the page stops them.
- A count that is no count: Delve and js-debug say `verified: false`, debugpy says
  `verified: true` and never stops.
- A long text comes whole from debugpy. Delve cuts it after about 4,000 characters, also
  for the `clipboard`, and ends it with `...+7904 more`. js-debug cuts at 1,000, but not
  for the `clipboard`.

Go

- `initialized` comes after the build, the answer to `launch` right after it, before
  those to the breakpoints.
- `buildFlags` may be a list or a text. A `.go` file can be the `program`.
- Whether a panic stops the program depends on `setExceptionBreakpoints`: only with the
  filters `unrecovered-panic` and `runtime-fatal-throw`, which are on by default. An empty
  list means no stop.
- Arguments and results are in the scope `Locals`; there is no other.
- The count of a breakpoint goes on when the breakpoint is changed. In Python and Node it
  starts again.
- A condition with an unknown name is `verified: false`, but it is active and stops the
  program with the error. After a condition with a syntax error the one before it stays
  active.
- There is no completion and no `goto`. The code of the end is in `exited` and in the
  text `Process N has exited with status N`.
- After `disconnect` one more `stopped` can arrive.

Python

- The answer to `launch` comes after that to `configurationDone`.
- A condition that fails says nothing and does not stop. One with a syntax error is
  reported as output with the category `important` at every pass.
- `setVariable` with a wrong value succeeds with the old value; the error is on stderr.
- `goto` works only when the program is at the beginning of a line, for example not right
  after `stepOut`. The refusal has no message.
- The filter `raised` stops once in every function that an error leaves.
  `justMyCode: false` with `uncaught` also stops at `sys.exit(3)`.
- debugpy pages lists by itself and ignores `start` and `count`: 100 elements, then one
  with the name `more`. The first rows are `special variables` and `function variables`.
- `debugpySockets` is an event of debugpy and not for the page.

Node

- The program is a child of the first socket, even without another process. A child says
  `initialized` twice; the answer to the second `setBreakpoints` has an empty list.
- js-debug never sends `exited`. With `outputCapture: "console"` a code other than 0 comes
  as the text `Process exited with code N`, but that setting loses what the program writes
  with `process.stdout.write`. With `std` the code stays unknown.
- An object in `console.log` can only be opened with `outputCapture: "console"`.
- **A hover can change the program**: `numbers.push(1)` does, also with the context `hover`.
- A page of a list has the row `[[Prototype]]` as well.
- With a count js-debug sends `continued` at every pass that does not stop. A condition
  that fails is reported on stderr at every pass, on the first socket, and a pause can then
  be lost: answered, but without `stopped`.
- `verified: false` can come with the message `breakpoint.provisionalBreakpoint`, which is
  no text for people.
- npm and yarn are processes of their own with the names `npm [N]` and `yarn [N]`; pnpm 12
  has none. The page may refuse them: the program behind them still arrives. npm brings
  dozens of warnings about source maps, unless `resolveSourceMapLocations` leaves out
  `node_modules`.
- tsx has three children: itself, the program and a `[worker 1]`. vitest has two. The
  name of a test in vitest 5 joins its groups with ` > `, so a pattern for `-t` has to
  match that as well as a space.
- Lines that are not from the program: `Debugger attached.`, `Waiting for the debugger to
  disconnect...`, `For help, see: https://nodejs.org/…`, and with `node --test` a line about
  the js-debug bootloader and a warning about the inspector. Delve has `Type 'dlv help' for
  list of commands.` and `Detaching`.
- A runtime that is missing gets no answer to `launch`. The bridge ends the session with
  4500 and an `output` event with `data.code`.
