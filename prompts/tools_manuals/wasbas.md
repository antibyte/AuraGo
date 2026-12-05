# WasBas (BASIC compiler, interpreter and IDE)

WasBas is the built-in BASIC of the desktop: a QBasic-style language that the WasBas app compiles to WebAssembly. The `wasbas` tool checks and runs programs headless on the interpreter, searches the language reference, saves `.bas` files into the desktop workspace and opens them in the WasBas app.

`check`, `run` and `docs` with inline `code` need nothing else. Reading `path` needs the virtual desktop. `save` and `open` also need agent control of a desktop that is not read-only.

## Workflow

1. Look up what you are unsure about. `docs` searches the builtins (an exact name comes first) and the language topics:

```json
{"action": "wasbas", "operation": "docs", "query": "Mid", "limit": 3}
```

2. Check the program. `check` compiles without running and lists every diagnostic with its line and the source line:

```json
{"action": "wasbas", "operation": "check", "code": "Dim n As Integer\nn = 6 * 7\nPrint \"The answer is\"; n\n"}
```

3. Run it. `stdin` holds one line per `Input` or `Line Input`:

```json
{"action": "wasbas", "operation": "run", "code": "Dim name As String\nInput \"Name\"; name\nPrint \"Hello, \"; name\n", "stdin": ["Ada"]}
```

Other run options:
- `keys` fills the `InKey` queue, one character per key press.
- `seed` sets the virtual clock start in ms (`Timer`, and `Randomize` without an argument).
- `max_steps` and `timeout_ms` bound the run.

```json
{"action": "wasbas", "operation": "run", "code": "Dim k As String\nk = InKey\nPrint \"Key: \"; k; \" Timer:\"; Timer\n", "keys": "q", "seed": 43200000, "max_steps": 1000000, "timeout_ms": 2000}
```

4. Save it as a project, check and run it from the workspace, and open it for the user:

```json
{"action": "wasbas", "operation": "save", "path": "WasBas/hello/src/main.bas", "code": "Print \"Hello, WasBas!\"\n"}
```

```json
{"action": "wasbas", "operation": "check", "path": "WasBas/hello"}
```

```json
{"action": "wasbas", "operation": "run", "path": "WasBas/hello"}
```

```json
{"action": "wasbas", "operation": "open", "path": "WasBas/hello"}
```

## Operations

- `check`: takes `code` or `path`. It compiles the entry file and returns `ok`, `errors`, `warnings` and `diagnostics`. Each diagnostic has `code` (for example WB2001), `severity`, `file`, `line`, `col`, `message` and `source_line`.
- `run`: takes `code` or `path`, plus optional `stdin`, `keys`, `seed`, `max_steps` and `timeout_ms`. `max_steps` defaults to 50,000,000 (at most 500,000,000). `timeout_ms` defaults to 5000 (at most 30000). The run is headless: nothing is drawn, and the program cannot reach files or the network.
- `docs`: takes `query` and `limit`. The query is a builtin name such as `Mid` or `InKey`, a keyword such as `Select`, or a topic id such as `procedures`. `limit` is 1 to 25 (default 10). An empty query lists the language topics.
- `save`: takes `path` (a `.bas` file inside a project folder) and `code`. It writes the file. When the folder has no `wasbas.json`, it creates one with this file as the entry; an existing `wasbas.json` is never changed.
- `open`: takes `path`, a project folder `WasBas/<name>` or a `.bas` file below `WasBas/`, and opens it in the WasBas app. Without `path` the app opens empty.

With `code`, `path` only names the file (its base name, for example `game.bas`) and nothing is read from the workspace.

## Language

WasBas follows QBasic with a few modern additions:
- **Declarations:** `Dim`, `Const`, `Static`, `ReDim` (with `Preserve`), `Erase`, `Type ... End Type`.
- **Types:** `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String`.
- **Option Explicit is on:** declare every variable with `Dim`. An undeclared name is WB2001.
- **Procedures:** `Sub` and `Function` with `ByVal`, `ByRef` and `Optional`; `Exit Sub`, `Exit Function`.
- **Control flow:**
  - `If ... Then ... ElseIf ... Else ... End If`, `Select Case`
  - `For ... Next` (with `Step`), `Do ... Loop` (with `While` or `Until`), `While ... Wend`
  - `Exit`, `Continue`, `GoTo` with labels
  - `Data`, `Read`, `Restore`
- **Console:** `Print` (`;` joins, `,` moves to the next zone), `Input`, `Line Input`, `InKey`, `Sleep`, `Cls`, `Locate`, `Color`, `Width`, `Timer`, `End`.
- **Operators:** `+ - * / \ Mod ^`; `&` joins strings; `And Or Not Xor Eqv Imp`; `AndAlso OrElse`.
- Graphics and sound come in a later version. When unsure whether a statement or builtin exists, ask `docs`.

A runtime error stops the program. Integer division `\` by zero raises error 11, while `/` by zero gives infinity. Positive numbers print with a leading space (`Print "n ="; 5` prints `n = 5`).

## Results

`status` is `ok` whenever the tool itself worked. A `run` answer has:
- `stop`: why the run ended. One of:
  - `done`
  - `error` (see `error`)
  - `compile_error` (see `diagnostics`; nothing ran)
  - `input_exhausted` (an `Input` found no more `stdin` lines)
  - `step_limit`, `time_limit`, `output_limit`, `memory_limit` or `internal_error`
- `stdout`: the printed text. Long output keeps its first 12 KB and last 4 KB with a marker between; `stdout_truncated` and `stdout_bytes` say so.
- `screen`: the final 80x25 text screen, only when the program used `Locate`, `Cls`, `Color` or `Width`.
- `error`: `number`, `message`, `file`, `line`, `col` and `source_line` of the runtime error.
- `steps`, `virtual_ms` (the virtual clock at the end) and `exit_code`.

Answers stay inside the agent's inline budget. When an answer would not fit, the tool shortens diagnostics, stdout, the screen and reference pages, and `truncated` or a `note` says what was left out.

## Workspace

A project is a folder `WasBas/<name>/` with `wasbas.json` (`{"entry": "src/main.bas"}`) and its `.bas` files. `<name>` starts with a letter or digit and may use letters, digits, spaces, `_`, `.` and `-`.

Only the entry file compiles. The entry is the manifest's `entry`, else `src/main.bas`, else `main.bas`, else the only `.bas` file. A project holds at most 200 `.bas` files and 2 MiB of source. Paths outside `WasBas/` are refused.

## Errors

A failure has `status` `error` or `policy_denied` and a `code`:
- `invalid_request`: unknown operation, neither `code` nor `path`, `save` without `code`, or a query longer than 256 characters.
- `bad_path`: the path is not below `WasBas/`, is neither a `.bas` file nor a `WasBas/<name>` folder, or has a bad segment.
- `not_found`, `no_entry`, `too_many_files`, `too_large`, `bad_encoding`: the workspace path cannot be read as a project.
- `busy`: both run slots are taken; try again in a moment.
- `workspace_unavailable`, `write_failed`: the desktop workspace failed.
- `policy_denied`, with one of these codes:
  - `desktop_unavailable`: the virtual desktop is off.
  - `desktop_agent_control_disabled`: agent control or the desktop tools are off.
  - `desktop_readonly`: the desktop is read-only.
- `output_budget_exceeded`: the answer could not be shortened enough.
