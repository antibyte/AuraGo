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
- `run`: takes `code` or `path`, plus optional `stdin`, `keys`, `seed`, `max_steps`, `timeout_ms`, `frames` and `key_events`. `max_steps` defaults to 50,000,000 (at most 500,000,000). `timeout_ms` defaults to 5000 (at most 30000). `frames` defaults to 300 (at most 6000). The run is headless: nothing is drawn or played (see Graphics, input and sound). A `path` run may load the project's `assets/` files; nothing else is reachable, not even the network.
- `docs`: takes `query` and `limit`. The query is a builtin name such as `Mid` or `InKey`, a keyword such as `Select`, or a topic id such as `procedures`. `limit` is 1 to 25 (default 10). An empty query lists the language topics.
- `save`: takes `path` (a `.bas` file inside a project folder) and `code`. It writes the file. When the folder has no `wasbas.json`, it creates one with this file as the entry; an existing `wasbas.json` is never changed.
- `open`: takes `path`, a project folder `WasBas/<name>` or a `.bas` file below `WasBas/`, and opens it in the WasBas app. Without `path` the app opens empty.

With `code`, `path` only names the file (its base name, for example `game.bas`) and nothing is read from the workspace.

## Language

WasBas follows QBasic with a few modern additions:
- **Declarations:** `Dim`, `Const`, `Static`, `ReDim` (with `Preserve`), `Erase`, `Type ... End Type`.
- **Types:** `Integer`, `Long`, `Single`, `Double`, `Boolean`, `String`, and the small integers `Byte`, `SByte`, `Short` and `UShort` (convert with `CByte`, `CSByte`, `CShort`, `CUShort`; out of range raises error 6).
- **Option Explicit is on:** declare every variable with `Dim`. An undeclared name is WB2001.
- **Procedures:** `Sub` and `Function` with `ByVal`, `ByRef` and `Optional`; `Exit Sub`, `Exit Function`.
- **Control flow:**
  - `If ... Then ... ElseIf ... Else ... End If`, `Select Case`
  - `For ... Next` (with `Step`), `Do ... Loop` (with `While` or `Until`), `While ... Wend`
  - `Exit`, `Continue`, `GoTo` with labels
  - `Data`, `Read`, `Restore`
- **Console:** `Print` (`;` joins, `,` moves to the next zone), `Input`, `Line Input`, `InKey`, `Sleep`, `Cls`, `Locate`, `Color`, `Width`, `Timer`, `End`.
- **Operators:** `+ - * / \ Mod ^`; `&` joins strings; `And Or Not Xor Eqv Imp`; `AndAlso OrElse`.
- **Classes:** `Class Name ... End Class` with fields, `Sub New` constructors, methods, properties and operators.
  - `New Name(args)` makes an object. Variables hold references, and `Nothing` is the empty reference (error 91 when used).
  - Fields declared with `Dim` are Private; other members are Public.
  - Also: `Me`, `MyBase.Method()`, `MyBase.New(...)` (the first line of a constructor), `Inherits Base`, `Overridable`/`Overrides`, `MustInherit`/`MustOverride`, `NotInheritable`, `Shared`, `Protected`.
- **Properties and TYPE members:**
  - A property is either `Property X As T` (auto) or has `Get ... End Get` and `Set(value As T) ... End Set`. `ReadOnly` drops `Set`.
  - One `Default Property Item(i As Integer)` makes `obj(i)` work.
  - Operators: `Operator +(a As T, b As T) As T`.
  - A TYPE may hold methods, `Sub New` (`Pt(1, 2)` builds one; there is no `New` for TYPEs), properties and operators.
- **Interfaces:** `Interface IName ... End Interface` lists members without bodies. `Implements IName` in a class needs them as Public members with the same signatures.
  - Comparisons and casts: `a Is b`, `IsNot`, `TypeOf x Is T`, `CType`.
  - `DirectCast(x, T)` raises error 13 on a wrong class; `TryCast(x, T)` gives `Nothing` instead.
- **Enums:** `Enum Light ... End Enum`. `Light.Red` is an Integer constant of type `Light`; convert with `CInt(v)` and `CType(n, Light)`.
- **Lambdas:**
  - Forms: `Function(x) x * 2`, `Sub(s) Print s`, and multi-line `Function(a As Integer) As Integer ... End Function`.
  - Function types are `Function(Integer) As Integer` and `Sub(String)`, and `f(3)` calls one.
  - Lambdas capture local variables. There is no `AddressOf`: wrap a procedure in a lambda.
- **Generics:** `Class Box(Of T)`, `Function Pick(Of T)(a As T, b As T) As T`. Use `New Box(Of Integer)()`, `Pick(Of Double)(1, 2)`, or the inferred `Pick(3, 5)`.
- **Collections** (built in, no import):
  - `List(Of T)`: `Add`, `Insert`, `RemoveAt`, `Remove`, `RemoveAll(predicate)`, `Contains`, `IndexOf`, `Sort(comparison)`, `ToArray`, `Count`, `xs(i)`.
  - `Map(Of K, V)`: `m(key)` (error 9 for a missing key), `ContainsKey`, `GetOrDefault`, `Remove`, `Keys()`, `Values()`.
  - `Set(Of T)`, `Queue(Of T)` and `Stack(Of T)`. An empty Queue or Stack raises error 5.
  - The TYPEs `Vec2`/`Vec3`, with operators, `Length()`, `Dot()` and `Normalized()`.
  - Example: `Dim xs As New List(Of Integer)`.
- **`For Each`:** `For Each x As T In e ... Next` walks arrays, Lists, and classes with `Count` and a `Default Item`. Walk a Map with `Keys()` or `Values()`.
  - Array literals: `{1, 2, 3}`. Functions may return arrays.
  - Calls: user overloads, named arguments `name:=value`, and a last `ParamArray xs() As T` parameter.
- **`Try`:** `Try ... Catch e As RuntimeError When e.Number = 9 ... Catch e As Exception ... Finally ... End Try`.
  - `Throw New MyError("text")` throws a class that `Inherits Exception` and passes its text with `MyBase.New(text)`.
  - `Throw` alone rethrows inside `Catch`, and `Exit Try` leaves the block.
  - Read the error with `e.Message`, `Err.Number` and `Err.Description` (read-only).
- **Graphics, input and sound:** see the next section.

When unsure whether a statement or builtin exists, ask `docs`. Its topics include `graphics`, `game-loop`, `sound`, `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each`, `exceptions`, `qb`, `on-error`, `qb-graphics`, `qb-sound` and `qb-files`.

An uncaught runtime error stops the program; inside `Try` it is a `RuntimeError` with `Number` and `Message`, and any other uncaught exception ends the run with error 1000. Integer division `\` by zero raises error 11, while `/` by zero gives infinity. Positive numbers print with a leading space (`Print "n ="; 5` prints `n = 5`).

## QB dialect

Put `'$DIALECT: QB` on line 1 to write classic QBasic, or set `"dialect": "qb"` in `wasbas.json`. In a QB file:
- Suffixes give types: `%` INTEGER (16-bit), `&` LONG (32-bit), `!` SINGLE, `#` DOUBLE, `$` STRING. `DEFINT A-Z` and the other DEF statements set the default (else SINGLE). `DIM` is optional and Option Explicit is off.
- `GOSUB`/`RETURN`, `ON n GOTO`/`GOSUB`, line numbers as labels, one-line `DEF FN`, `SWAP`, the `MID$` statement, `WRITE`, `PRINT USING`, unquoted `DATA`, `DIM SHARED`/`SHARED`/`COMMON`, `DECLARE`, `OPTION BASE` and `STRING * n`.
- `ON ERROR GOTO label` with `ERR`, `ERL`, `RESUME`, `RESUME NEXT` and `ERROR n`.
- Numbers print QBasic style: a space before and after, no 0 before the point (`.5`), 7 digits for SINGLE. `STR$` keeps the sign space. Overflow raises error 6. `SLEEP n` waits n seconds.
- Graphics: `SCREEN 13` (also 1, 2, 7, 9, 12), `PSET`, `PRESET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE` and `POINT(x, y)` with palette indexes; `PRINT` draws text there. `WAIT &H3DA, 8` shows the frame and waits like `Flip`, so `frames` counts it.
- Sound: `SOUND freq, ticks` (18.2 ticks per second) and `PLAY "T120 L8 CDE"`; `MB` plays in the background.
- Files: `OPEN f$ FOR INPUT|OUTPUT|APPEND AS #1`, `PRINT #1,`, `WRITE #1,`, `INPUT #1,`, `LINE INPUT #1,`, `EOF(1)`, `LOF(1)`, `FREEFILE`, `CLOSE`, `KILL`. Files live in the project's store; a headless `run` starts with it empty.
- Not supported: `RANDOM`/`BINARY` files, `GET #`, `PUT #`, `FIELD` (WB4102); `VIEW`, `WINDOW`, `PCOPY`, screen pages (WB4105). Hardware, DOS, event trapping and `LPRINT` are WB4101 to WB4108.
- The formatter leaves QB files as they are.

```json
{"action": "wasbas", "operation": "run", "code": "'$DIALECT: QB\nDEFINT A-Z\nFOR i = 1 TO 3\n    GOSUB Show\nNEXT\nEND\nShow:\nPRINT USING \"Item ## of 3\"; i\nRETURN\n"}
```

## Graphics, input and sound

Games and animations draw on a graphics screen (640x360 at start; `Screen w, h` resizes it) in a frame loop:
- **Drawing:** `Cls color`, `PSet`, `Line`, `Rect`, `Circle`, `Ellipse`, `Triangle`, `DrawText`, `RGB(r, g, b)`, `LineWidth`, `SetAlpha`, `SetBlend`, `TextSize`, `Camera`, `CameraOff`.
- **Images:** `LoadImage("assets/hero.png")`, `CreateImage`, `SetPixel`, `GetPixel`, `SetFrames`, `DrawImage`, `DrawSprite`, `ImageWidth`, `ImageHeight`, `FreeImage`.
- **Frame loop:** `Flip` shows the frame and waits for the next one; `DeltaTime`, `FixedStep`, `SetFPS`, `Millisecs`.
- **Input:** `KeyDown(KEY_RIGHT)`, `KeyHit(KEY_SPACE)`, `MouseX`, `MouseY`, `MouseDown`, `MouseHit`, `JoyDown`, `JoyAxis`, `TouchCount`.
- **Sound:** `LoadSound`, `PlaySound`, `StopSound`, `FreeSound`, `Sound freq, ms, wave`, `Beep`.
- **Saved data:** `SaveData key, value`, `LoadData(key)` ("" when missing) and `DeleteData key` keep text in the project's store between IDE runs. A headless `run` starts with an empty store.

A headless `run` draws and plays nothing. Instead:
- `frames` ends the program after that many `Flip`s with stop `frame_limit` (default 300, at most 6000).
- `key_events` presses keys at given frames.
  - Example: `{"frame": 10, "key": "right", "hold": 30}` puts Right down after the tenth `Flip` and keeps it down for 30 frames.
  - `key` is a `KEY_` constant name without `KEY_` (`right`, `space`, `enter`, `a`).
  - `frame` counts from 0 (before the first `Flip`); `hold` defaults to 1.
  - At most 1000 events. An unknown key, or a bad `frame` or `hold`, is the error `bad_key`.
- Mouse, gamepad and touch read 0.
- `LoadImage` and `LoadSound` read `assets/...` from the project folder of a `path` run: at most 16 MiB per file, and 64 MiB and 256 loads per run. An inline `code` run has no assets. A missing asset raises error 53 and is listed in `assets_missing`.
- `commands` logs what was drawn and played (see Results).

```json
{"action": "wasbas", "operation": "run", "code": "Dim x As Double = 10\nDo\n    If KeyDown(KEY_RIGHT) Then x = x + 5\n    Cls RGB(0, 0, 0)\n    Rect x, 20, 8, 8, RGB(0, 255, 0)\n    Flip\nLoop\n", "frames": 20, "key_events": [{"frame": 5, "key": "right", "hold": 10}]}
```

## Results

`status` is `ok` whenever the tool itself worked. A `run` answer has:
- `stop`: why the run ended. One of:
  - `done`
  - `error` (see `error`)
  - `compile_error` (see `diagnostics`; nothing ran)
  - `input_exhausted` (an `Input` found no more `stdin` lines)
  - `frame_limit` (the program reached `frames`; the normal end of a game loop)
  - `step_limit`, `time_limit`, `output_limit`, `memory_limit` or `internal_error`
- `stdout`: the printed text. Long output keeps its first 12 KB and last 4 KB with a marker between; `stdout_truncated` and `stdout_bytes` say so.
- `screen`: the final 80x25 text screen, only when the program used `Locate`, `Cls`, `Color` or `Width`.
- `error`: `number`, `message`, `file`, `line`, `col` and `source_line` of the runtime error.
- `steps`, `virtual_ms` (the virtual clock at the end) and `exit_code`.
- `frames`: the number of completed `Flip`s.
- `commands`, only when the program drew, played or read input:
  - `counts`: the calls per host function, for example `wb_gfx.rect` or `wb_in.key_down`;
  - `last`: the newest 64 drawing and sound calls (input is only counted), oldest first. Each is `{"name": "wb_gfx.rect", "args": [15, 20, 8, 8, 65280, -1]}`, with the arguments in BASIC order (True is -1).
- `assets_missing`, only when an asset could not be loaded: its paths.

Answers stay inside the agent's inline budget. When an answer would not fit, the tool shortens diagnostics, stdout, the screen, the command log and reference pages, and `truncated` or a `note` says what was left out.

## Workspace

A project is a folder `WasBas/<name>/` with `wasbas.json` (`{"entry": "src/main.bas"}`) and its `.bas` files. `<name>` starts with a letter or digit and may use letters, digits, spaces, `_`, `.` and `-`.

Only the entry file compiles. The entry is the manifest's `entry`, else `src/main.bas`, else `main.bas`, else the only `.bas` file. A project holds at most 200 `.bas` files and 2 MiB of source. Paths outside `WasBas/` are refused.

## Errors

A failure has `status` `error` or `policy_denied` and a `code`:
- `invalid_request`: unknown operation, neither `code` nor `path`, `save` without `code`, a query longer than 256 characters, a negative `frames`, or more than 1000 `key_events`.
- `bad_path`: the path is not below `WasBas/`, is neither a `.bas` file nor a `WasBas/<name>` folder, or has a bad segment.
- `bad_key`: a `key_events` entry has an unknown `key`, or a `frame` or `hold` that is not a whole number of 0 or more.
- `not_found`, `no_entry`, `too_many_files`, `too_large`, `bad_encoding`: the workspace path cannot be read as a project.
- `busy`: both run slots are taken; try again in a moment.
- `workspace_unavailable`, `write_failed`: the desktop workspace failed.
- `policy_denied`, with one of these codes:
  - `desktop_unavailable`: the virtual desktop is off.
  - `desktop_agent_control_disabled`: agent control or the desktop tools are off.
  - `desktop_readonly`: the desktop is read-only.
- `output_budget_exceeded`: the answer could not be shortened enough.
