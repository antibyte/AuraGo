# WasBas — Design

Status: design spec, 2026-12-04/05. Owner decisions in section 1 are fixed. Every phase P1–P9 gets its own implementation plan that cites this file. Facts about the repo give a path (and a line where useful). Facts that could not be checked from the repo are marked "(verify in P<n>)".

## 0. Summary, goals, non-goals

WasBas is a desktop app (`wasbas`, category `dev`) with three parts:

- a BASIC dialect: QBasic/FreeBASIC core, modern extensions, and a game library;
- a compiler, written in Go and running on the AuraGo server, that emits optimized Wasm 3.0 (WasmGC);
- a browser IDE with a sandboxed runner, a debugger, asset loaders and export.

The AuraGo agent uses the same compiler through the `wasbas` tool. A Go IR interpreter runs programs headless for the agent and serves as the oracle in tests.

Goals:
- Classic blocking BASIC (`Do … Flip … Loop`, `SLEEP`, `INPUT`, `WAITKEY`, blocking `LoadImage`) runs on the browser main thread. It needs no SharedArrayBuffer and no COOP/COEP.
- Release builds of numeric code reach at least hand-written JS speed. Pure compute functions compile to plain, fully optimized wasm.
- One runtime runs in four hosts: the IDE runner, a single-HTML export, a ZIP web folder, and an installed AuraGo desktop app.
- Deterministic headless execution for the agent: virtual clock, seeded RNG, command log.
- Old QBasic programs mostly run in QB compatibility mode.

Non-goals (v1):
- native executables;
- a line-by-line interpreter in the browser;
- multiplayer or any networking from BASIC programs;
- inline JavaScript or FFI from BASIC;
- user-defined generics constraints, variance or generic interfaces;
- a WebGPU renderer;
- mobile-first IDE layout (runner and exports must work on touch);
- IndexedDB project storage.

## 1. User decisions (2026-12-04, fixed)

1. **Language:** QBasic/FreeBASIC core plus modern extensions:
   - classes, interfaces, properties;
   - modules/`IMPORT`;
   - `List`/`Map`, lambdas/closures, `TRY/CATCH/FINALLY`;
   - a game command library for graphics, sprites, 3D and sound.
   QB compatibility mode covers: line numbers, `GOSUB`, `DATA/READ/RESTORE`, `SCREEN 13`, `LINE/CIRCLE/PSET/PAINT/DRAW`, `SOUND/PLAY` MML, suffixes `% & ! # $`, and `OPTION BASE`.
2. **Graphics and sound:** 3D uses three.js from our own vendored ESM bundle with loaders. 2D uses Canvas2D/WebGL2. Sound uses WebAudio.
3. **Exports:** single self-contained HTML (works from `file://`), ZIP web folder, and install as an AuraGo desktop app. No native executables.
4. **Compiler placement:** the compiler is Go on the server. The desktop app calls it over HTTP. The agent gets a `wasbas` tool to write, compile and test programs.
5. **Way A:**
   - Wasm 3.0 with WasmGC for strings, arrays, TYPEs and class instances.
   - A selective resumable transform, driven by call-graph analysis: only functions that can reach a suspend point get resumable frames.
   - A Go IR interpreter for headless runs and differential tests. wazero most likely lacks WasmGC (verify in P1; wazero is not in `go.mod` today).
   - Rejected: B (linear memory plus own GC) and C (Worker plus SAB/Atomics). See section 21.
6. **Phases P1–P9:** see section 19. Each phase gets its own plan.
7. **Ids:**
   - app id `wasbas`, category `dev`;
   - JS namespace `window.WasBas`, CSS prefix `wb-`;
   - Go root `internal/wasbas`;
   - agent tool name `wasbas`.
8. **Project rules:**
   - No external assets or CDNs. Everything is vendored with manifest, license and a `--check` build script.
   - UI strings exist in all 16 locales: `ui/lang/wasbas/<locale>.json` plus `desktop.app_wasbas` in `ui/lang/desktop/*.json`.
   - Docs go to `documentation/wasbas.md` and `documentation/manuals/{en,de}/NN-wasbas.md`.
   - Examples are original works.

## 2. Architecture overview

```
 ┌──────────────────────── AuraGo desktop document (session, CSP server.go:2399) ───────────────────────┐
 │  WasBas IDE (window.WasBas)                                                                           │
 │   editor (CodeMirror 6) ─ problems ─ project tree/assets ─ console ─ debugger panels                  │
 │        │ debounced POST /api/wasbas/check          ▲ diagnostics + symbol index                       │
 │        │ POST /api/wasbas/build (profile)          │ wasm + runtime manifest + debug map              │
 │        ▼                                           │                                                  │
 │   <iframe sandbox="allow-scripts allow-pointer-lock" src="/api/desktop/wasbas/runner">  (opaque origin)
 │        ▲  postMessage: run / stop / pause / asset bytes / storage / debug commands                   │
 │        ▼  postMessage: stdout / asset-request / error(stmt, stack) / paused(frames) / exit / stats    │
 │   Runner: runtime loader → core (scheduler, suspend/resume) → console | gfx2d | gfx3d(three) | audio  │
 └───────────────────────────────────────────────────────────────────────────────────────────────────────┘
          │ HTTP (desktop session, read/write scopes)
 ┌────────▼──────────────────────────── Go server ──────────────────────────────────────────────────────┐
 │ internal/server/wasbas_*.go ─► internal/wasbas/compiler (facade)                                       │
 │   lexer → parser → AST → sema → IR(L0) → opt → IR(L1) → resume+check lowering → IR(L2) → wasm + map   │
 │ internal/wasbas/interp  (runs L0, L1, L2; host stubs; limits)  ◄── internal/tools/wasbas.go ◄── agent │
 │ internal/wasbas/export  (HTML / ZIP / desktop install via desktop.Service.InstallApp)                 │
 │ internal/wasbas/builtins (reference: signatures + EN/DE docs → JSON for IDE, agent docs op, manual)    │
 └───────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

Data flow for a Run:
1. The IDE posts all project sources to `/api/wasbas/build` with profile `ide`.
2. The server returns wasm bytes, the list of runtime modules the program needs, and the debug map.
3. The IDE transfers the wasm `ArrayBuffer` to the runner.
4. The runner instantiates the module and calls `wb_main()`.
5. When `wb_main()` returns status "suspended", the scheduler waits for the reason (frame, timer, input, asset, fuel slice) and calls `wb_resume()`.
6. Assets are requested by message. The IDE reads them from the workspace with its session; the runner never touches the AuraGo API.

## 3. Language

### 3.1 Lexical rules
- Keywords and identifiers are case-insensitive. Diagnostics and the IDE show the declared spelling. Identifiers are Unicode letters, digits and `_`. `Option Explicit` makes undeclared names an error.
- Comments:
  - `'` to end of line;
  - `REM` as a statement;
  - block comments `/' … '/` (FreeBASIC).
- Metacommands live in comments: `'$DIALECT: QB`, `'$DYNAMIC`, `'$STATIC`. They are accepted only on their own line.
- Statements end at a newline or `:`. Line continuation is either explicit (` _` at the end of a line) or implicit: newlines inside open `(`, `[` or `{` are ignored.
- Numeric literals:
  - decimal, `&H1F`, `&O17`, `&B1010`;
  - `_` digit separators (`1_000_000`);
  - floats `1.5`, `.5`, `1e-3`, `1.5D3`;
  - type suffixes `%`, `&`, `!`, `#`, and `@` (reserved).
  An integer literal is `Integer` if it fits i32, else `Long`. A float literal is `Double`.
- String literals use `"…"`, with `""` as the escape. There are no backslash escapes. Builtin constants: `CRLF`, `LF`, `TAB`, `QUOTE`.
- `#`-labels are not supported. Labels are `Name:` at line start or numeric line labels.

### 3.2 Types

| Type | Wasm | Notes |
|---|---|---|
| `Byte` / `SByte` | i32 (stored as i8 in arrays) | unsigned / signed 8-bit |
| `Short` / `UShort` | i32 (i16 in arrays) | |
| `Integer` / `UInteger` | i32 | default integer |
| `Long` / `ULong` | i64 | |
| `Single` | f32 | |
| `Double` | f64 | default float |
| `Boolean` | i32 | `True = -1`, `False = 0`; `CInt(True) = -1` |
| `String` | `(ref $str)`, `$str = (array (mut i16))` | immutable by convention; never `Nothing`; UTF-16 code units; `Len` counts units; 1-based `Mid`, `InStr` |
| arrays | `(ref $arr_T)` struct {data array, lbounds, dims} | reference type |
| `TYPE` | GC struct | value semantics; copies on assign / ByVal |
| `CLASS` | GC struct with vtable field | reference semantics; `Nothing` |
| function types | `(ref $closure_sig)` | `Function(Integer) As Integer`, `Sub(String)` |
| host objects | i32 handle wrapped in a prelude class | images, sounds, meshes… |

There is no `Variant`.

Conversion rules:
- Widening is implicit: integer to wider integer, integer to float, `Single` to `Double`.
- Assigning a float to an integer is implicit. It rounds half to even (QB `CINT` semantics) and gives warning WB3101 in the default dialect, silently in QB mode.
- Other narrowing needs `CInt/CLng/CSng/CDbl/CByte…`. An out-of-range conversion raises runtime error 6.
- `Int` floors and `Fix` truncates.
- `&` concatenates with automatic `Str`-style conversion. `+` concatenates only String with String.

### 3.3 Declarations and arithmetic
- `Option Explicit` is ON by default (OFF in QB mode).
- `Dim x = 5` infers `Integer`. Other forms: `Dim x As Double`, `Dim a, b As Integer` (both Integer, FreeBASIC rule), `Const Max = 100`, `Static n As Integer`, `Shared` (QB), `Redim`.
- `Enum Color : Red : Green = 5 : End Enum` gives an i32 enum with explicit `CInt`.
- **Integer overflow:** two's-complement wrap by default. `Option Checked` (per module or `options.checked` in the manifest) traps with runtime error 6. Debug, IDE-Run and Release have identical semantics; profiles never change results.
- **Division:**
  - `/` always yields Double, or Single when both operands are Single. It follows IEEE (Inf/NaN, no trap) in both dialects.
  - `\` is integer division truncating toward zero; float operands are first rounded half-even.
  - `Mod` takes its sign from the dividend.
  - `\` and `Mod` by zero raise error 11 in every profile.
  - `^` yields Double.
- **Logic:** `And/Or/Xor/Not/Eqv/Imp` are bitwise on integers. Because `True = -1`, they are also logical on Booleans. `AndAlso/OrElse` short-circuit. Comparisons yield Boolean.
- Null dereference raises catchable error 91. Out-of-range subscripts raise catchable error 9. Both checks are explicit in the code (wasm traps are not catchable) and present in all profiles; the optimizer removes the provably redundant ones.

### 3.4 Arrays
- `Dim a(10)` covers indices 0..10, so the upper bound is inclusive. `Option Base 1` makes it 1..10.
- Other forms: `Dim a(1 To 10)`, multi-dim `Dim m(3, 4)` stored row-major in one flat array, dynamic `Dim a() As Integer` plus `ReDim a(n)`.
- `ReDim Preserve` works on any dimension and copies the intersection of old and new index ranges.
- Helpers: `LBound(a, d)`, `UBound(a, d)`, `Erase`, `a.Length`.
- Arrays are references, as in VB.NET: assignment aliases, `CopyArray(a)` clones. Passing an array to a procedure always passes the reference.
- Array literals: `Dim primes = {2, 3, 5, 7}`.

### 3.5 TYPE vs CLASS
- **TYPE** (value): fields, fixed-size array fields (`cells(9) As Byte`), operators, methods (FreeBASIC style). No inheritance.
  - A TYPE value is a GC struct, copied on assignment and on ByVal passing.
  - In P1, sema skips the copy when the callee never writes the parameter.
  - In P5, escape analysis plus scalar replacement turns non-escaping TYPE values (`Vec2` math) into locals with no allocation.
- **CLASS** (reference):
  - single inheritance (`Inherits`), `Implements` for interfaces;
  - fields, `Sub New` constructors (overloadable, `MyBase.New`), `Me`;
  - `Property Name As T / Get / Set(value)` and `ReadOnly Property`;
  - `Overridable/Overrides/MustOverride/MustInherit/NotInheritable`, `Shared` members;
  - `Public/Protected/Private`, `TypeOf x Is T`, `TryCast`, `DirectCast`, `Nothing`, `Is` / `IsNot`.
- Wasm mapping:
  - The class struct is a subtype of its base struct. Field 0 is the vtable struct, holding the funcrefs of overridable methods.
  - Interfaces get a global id. Each class carries an itable array of (interface id, method-table struct); interface calls scan it linearly, since there are few interfaces per class.
  - The optimizer devirtualizes calls on `NotInheritable` classes and by class-hierarchy analysis (CHA).
- Operator overloading (`Operator +(a As Vec2, b As Vec2) As Vec2`) applies to TYPE and CLASS (P4).

### 3.6 Procedures and lambdas
- `Sub` and `Function` default to `ByVal`. In QB mode the default is `ByRef`.
- `ByRef` is implemented as copy-in/copy-out at the call site (value-result semantics). This works uniformly for locals, globals, array elements and fields.
  - It differs from QB only under aliasing (the same variable passed twice, or a global that is both passed and accessed in the callee). Warning WB3204 flags the detectable cases.
  - A `ByRef` TYPE or CLASS argument passes the struct reference: true by-reference.
- Other parameter features: `Optional x As Integer = 3`, named arguments `Draw(x:=1, color:=RGB(…))`, `ParamArray` (P4), and overloading resolved at compile time (exact match, then widening, then ambiguity error).
- Return a value with `Return expr` or by assigning to the function name (QB style).
- Lambdas: `Function(x As Integer) x * 2`, multi-line `Function(x) As Integer … End Function`, and `Sub() … End Sub`.
  - Parameter types are inferred from the target function type.
  - Closures capture variables by reference: captured locals become boxed cells.
  - A closure value is a struct {funcref, env}.

### 3.7 Control flow
- `If/ElseIf/Else/End If` and single-line `If … Then … Else …`.
- `Select Case` with `Case 1, 3 To 5, Is > 10, Else`; works on strings too.
- `For i = a To b Step s … Next [i]`. The bound and step are evaluated once.
- `For Each x In collection/array`.
- `Do [While|Until] … Loop [While|Until]`, `While … Wend`.
- `Exit For/Do/While/Sub/Function/Select`, `Continue For/Do/While`.
- `GoTo` within a procedure (both dialects).
- `GoSub/Return` and `On … GoTo/GoSub` in QB mode only.
- `End` and `Stop`. `Stop` pauses in the debugger and is a no-op in Release.

### 3.8 Exceptions
- Syntax: `Try … Catch e As RuntimeError When e.Number = 53 … Catch e As Exception … Finally … End Try`.
- Throw with `Throw New Exception("msg")`.
- Runtime errors become `RuntimeError` (subclass of `Exception`) with `.Number` (QB number), `.Message`, `.File`, `.Line`.
- The `Err` object (`Err.Number`, `Err.Description`) is available in both dialects.
- QB mode adds `On Error GoTo label`, `Resume`, `Resume Next`, `Resume label`, `Err`, `Erl`. A procedure containing `On Error` is lowered in per-statement CFG form (section 5.4), so `Resume Next` jumps to the successor statement.
- Uncatchable conditions are reported to the host as fatal errors with a source line: wasm traps, stack overflow (error 28), out of memory (error 7), and user stop.

### 3.9 Modules and IMPORT
- Each `.bas` file is a module named after its file.
- `Import Palette` resolves `src/palette.bas`, case-insensitive. `Import Engine.Physics` resolves `src/engine/physics.bas`.
- Module-level declarations are `Private` by default; `Public` exports them.
- Access is qualified (`Palette.Soil`) or unqualified when unambiguous.
- The entry module's top-level statements are the program body. Other modules may hold declarations and global initializers. Initializers run in topological import order before the entry body. Import cycles are error WB4002.

### 3.10 Generics (decision)
- P4 builds a monomorphizing generics engine because the prelude collections need one: `List(Of T)`, `Map(Of K, V)`, `Set(Of T)`, `Queue(Of T)`, `Stack(Of T)` are written in WasBas prelude source (section 4.6).
- It also exposes simple user generics: `Class Pair(Of A, B)` and `Function Max(Of T)(a As T, b As T) As T`. There are no constraints, no variance and no generic interfaces.
- A type error inside an instantiation reports both the instantiation site and the template line (WB2301).

### 3.11 QB compatibility mode
- Turned on by `"dialect": "qb"` in `wasbas.json` or `'$DIALECT: QB` on line 1.
- Types and suffixes:
  - `INTEGER` is 16-bit (`Short` semantics, wraps at 32767) and `LONG` is 32-bit, matching QBasic.
  - `DEFINT/DEFLNG/DEFSNG/DEFDBL/DEFSTR` letter ranges; the default type is `SINGLE`.
  - The suffixes `%`, `&`, `!`, `#`, `$` set the type of the name they are attached to. `a%` and `a$` are distinct variables.
- Implicit declaration; arrays up to subscript 10 without `DIM`; `OPTION BASE 0|1`; fixed-length strings `STRING * n` (pad and truncate on assignment).
- Line numbers as labels; `GOSUB`; `DATA/READ/RESTORE [label]` (DATA is compiled into a constant table per module); `SHARED`; `COMMON` is accepted and treated as `SHARED`.
- Graphics: `SCREEN 0/1/2/7/9/12/13` emulated with palette (section 6.3). `LINE (x1,y1)-(x2,y2),c,B|BF`, `CIRCLE` with start/end/aspect, `PSET/PRESET`, `PAINT` with border color, `DRAW` macro language, `PALETTE`, `COLOR`, `LOCATE`, `CLS`, `WIDTH`.
- Sound and input: `SOUND f, ticks`, `PLAY` MML (`T O L < > N P MB MF ML MN MS`), `BEEP`, `INKEY$`, `INPUT`, `LINE INPUT`, `SLEEP`, `TIMER`, `RANDOMIZE`, `RND` (QB-compatible LCG in QB mode so old seeded programs reproduce), `PRINT USING`.
- Not supported:
  - files: `OPEN … FOR RANDOM/BINARY` real files, `PEEK/POKE` into DOS memory, `CALL ABSOLUTE`, `INTERRUPT`, `OUT/INP` (error WB4101 with a hint);
  - devices: `OPEN "SCRN:"` / `"LPT1:"`.
- Allowed file I/O: `OPEN … FOR INPUT/OUTPUT/APPEND` maps onto per-program storage (section 6.4) in P4.

### 3.12 Example (modern syntax and game loop)

```basic
' Star Garden — click to plant seeds, they fall and sprout
Import Palette                                  ' src/palette.bas: Public Const SKY = &H101828

Class Seed
    Public Pos As Vec2
    Public Vel As Vec2
    Private _age As Double
    Sub New(p As Vec2, v As Vec2)
        Pos = p : Vel = v
    End Sub
    ReadOnly Property Ripe As Boolean
        Get
            Return _age > 3.0
        End Get
    End Property
    Sub Update(dt As Double)
        _age += dt
        Pos += Vel * dt                         ' Vec2 is a builtin TYPE with operators
        If Pos.Y > ScreenHeight() - 8 Then Pos.Y = ScreenHeight() - 8 : Vel = Vec2(0, 0)
    End Sub
End Class

Screen 640, 360
Dim seeds As New List(Of Seed)
Dim sprout = LoadImage("assets/sprout.png")     ' suspends until loaded
Do
    Dim dt = DeltaTime()
    If MouseHit(1) Then seeds.Add(New Seed(Vec2(MouseX(), MouseY()), Vec2(Rnd() * 40 - 20, 60)))
    For Each s In seeds : s.Update(dt) : Next
    seeds.RemoveAll(Function(s) s.Pos.X < 0 OrElse s.Pos.X > 640)
    Cls Palette.SKY
    For Each s In seeds
        If s.Ripe Then DrawImage sprout, s.Pos.X, s.Pos.Y Else Circle s.Pos.X, s.Pos.Y, 3, RGB(240, 200, 90)
    Next
    DrawText 8, 8, "Seeds: " & seeds.Count
    Flip                                        ' suspends until the next animation frame
Loop Until KeyHit(KEY_ESCAPE)
```

QB compatibility example:

```basic
'$DIALECT: QB
DEFINT A-Z
SCREEN 13
RESTORE Colors
FOR i = 1 TO 5: READ c(i): NEXT i
GOSUB Rings
PLAY "T140 O3 L8 C E G > C"
DO: k$ = INKEY$: LOOP UNTIL k$ <> ""
END
Rings:
  FOR r = 10 TO 90 STEP 20: CIRCLE (160, 100), r, c(r \ 20 + 1): NEXT r
  LINE (0, 0)-(319, 199), 15, B
  RETURN
Colors:
DATA 9, 10, 12, 14, 13
```

## 4. Compiler

### 4.1 Pipeline

1. `source`: file set, spans in UTF-16 units. Lines and columns are 1-based (matches CodeMirror offsets).
2. `lexer`: tokens plus trivia; dialect-aware (suffixes, line numbers, metacommands).
3. `parser`: recursive descent with Pratt expressions and error recovery at statement boundaries. Block nesting depth is limited to 256 and expression depth to 512.
4. `ast` then `sema`: symbols and scopes, imports, type checking, overload resolution, constant folding, flow checks (definite assignment for `Function` return, unreachable code), and dialect rules. Output: a typed AST and a symbol index.
5. `lower` (AST to IR L0): typed SSA with block parameters, built directly with the Braun et al. on-the-fly SSA construction. Checks are explicit IR ops (`CheckBounds`, `CheckNull`, `CheckDivZero`, `CheckOverflow` when checked). Each statement begins with `StmtMark(id)`.
6. `opt` (L0 to L1): P1 has constant folding, copy propagation, DCE and CFG simplification. The full set arrives in P5 (section 19, targets in section 17).
7. `resume` (L1 to L2):
   - may-suspend analysis;
   - fuel and debug-hook insertion per profile;
   - frame layout;
   - suspend/resume ops (`ModeCheck`, `SaveFrame`, `LoadFrame`, `DispatchState`);
   - lowering of `Try` and `On Error`.
   L2 is still IR, so the interpreter can execute it (section 11).
8. `codegen` (L2 to wasm):
   - CFG structuring (section 5.4), stackification, local coalescing;
   - wasm binary emission via `internal/wasbas/wasm`;
   - name section, plus the debug map (statement table and code offset to statement).
9. `wasm` validation: our own validator runs in Go tests on every emitted module. Node's `WebAssembly.validate` is a second check in the Node harness.

### 4.2 Diagnostics

```json
{"code":"WB2104","severity":"error","file":"src/main.bas",
 "range":{"start":{"line":12,"col":5},"end":{"line":12,"col":9}},
 "message":"Type mismatch: cannot assign String to Integer","args":{"from":"String","to":"Integer"},
 "related":[{"file":"src/main.bas","range":{…},"message":"declared here"}],
 "fixes":[{"title":"Wrap in CInt(...)","edits":[{"range":{…},"text":"CInt(name)"}]}]}
```

Code ranges:

| Range | Area |
|---|---|
| WB1xxx | lexer/parser |
| WB2xxx | names and types |
| WB3xxx | warnings and flow (unused, unreachable, lossy conversion, ByRef aliasing, QB notes) |
| WB4xxx | modules, imports, dialect, unsupported QB features |
| WB5xxx | limits (size, depth, time) |
| WB6xxx | manifest and assets |
| WB9xxx | internal compiler errors (always with a "please report" hint) |

Rules:
- Codes are stable forever.
- The English template lives in `internal/wasbas/diag/catalog.go`.
- The IDE localizes via `wasbas.diag.WB2104` with `{from}`/`{to}` placeholders and falls back to `message`.
- Runtime errors use QB numbers (3, 4, 5, 6, 7, 9, 11, 13, 28, 52, 53, 62, 91), with WasBas-specific numbers from 1000 up. They are localized via `wasbas.rt.<number>`.

### 4.3 Live checking
- The `check` request carries all project sources. The server caches parsed ASTs per (path, SHA-256) in a bounded LRU, so only changed files re-parse.
- `sema` re-runs whole-program; budget ≤ 150 ms for 10k lines (target).
- The response holds diagnostics and a compact symbol index: declarations with kind, type, range, doc id, scope range, and per-file references.
- The IDE computes completion, hover and go-to-definition locally from the index plus the builtin reference JSON. No server call per keystroke.
- `rename` and `format` are server calls.

### 4.4 Build profiles

| | Debug (P8) | IDE-Run | Release |
|---|---|---|---|
| Optimizer | L0 only | full | full + size-aware inlining |
| Fuel checks (back-edges, function entry) | yes | yes | off (manifest `export.watchdog: "yield"` turns them on) |
| `dbg_hook(stmt, depth)` per statement | yes | no | no |
| Debug map | full (statements, slots, scopes, offsets) | statements + offsets (error lines, stack) | offsets only (`export.includeDebugInfo` adds names) |
| Name section | yes | yes | stripped by default |
| Frame accessor exports | yes | no | no |
| Semantics (overflow, bounds, null, div0) | identical | identical | identical |

Until P8 the Debug profile exists without debugger parts: L0 only, fuel checks on, statements-and-offsets debug map, no `dbg_hook` and no frame accessors. P1 tests it in this form, so P8 only adds hooks and accessors.

### 4.5 Wasm features and representation
- Features used:
  - GC: structs, arrays, subtyping, `ref.cast`, `br_on_cast`;
  - typed function references (`call_ref`);
  - exception handling with `exnref` (`try_table`, `throw`, `throw_ref`);
  - bulk memory, multi-value, sign-extension, non-trapping float-to-int (with explicit range checks for BASIC semantics);
  - SIMD128 later (P5, optional, pixel/audio kernels).
- A codegen flag `-eh=legacy` emits legacy `try/catch` for engines without exnref.
- Assumed minimums: Chrome/Edge 119+ (GC), Firefox 120+ (GC), Safari 18.2+ (GC). exnref is newer in all three (verify in P1). The runner feature-probes with tiny `WebAssembly.validate` modules and shows a localized "browser too old" page instead of failing.
- **Strings:** `(array (mut i16))`, immutable by convention, with interned literals via `array.new_data`. Concatenation allocates; `s = s + x` in loops becomes a builder in P5.
  - Crossing to JS goes through linear memory: the exported `wb_str_out(ref) → ptr` writes UTF-16 to a scratch area. JS calls `TextDecoder('utf-16le')`, and the reverse direction uses `wb_str_in(ptr, len) → ref`.
  - JS String Builtins (`wasm:js-string`) are evaluated in P5 (support and gains: verify in P5).
- **Linear memory:** one memory, used only for:
  - string transfer scratch;
  - byte buffers (`MemBlock`, `Peek/Poke` on own blocks);
  - pixel buffers (`ImageBuffer` mapped to `ImageData`);
  - generated audio samples;
  - custom vertex data.
  A bump plus free-list allocator lives in the runtime library. The default cap is 64 MB, raised by manifest up to 1 GB.
- **Handle tables:** host objects are i32 ids in JS tables per kind. Prelude classes wrap them (`Image`, `Sound`, `Mesh`…). `Free*` and program end release them.

### 4.6 Runtime library inside the program
- **`rtlib`:** primitives written with the IR builder in Go:
  - string alloc/copy/compare, number parsing, number formatting (Ryū shortest round-trip plus BASIC presentation rules: leading space for non-negative numbers in `PRINT`, E-notation thresholds, Single prints 7 significant digits);
  - RNG (xoshiro128** for the default dialect, QB LCG for QB mode);
  - array helpers, exception objects, allocator.
- **`prelude/*.bas`:** library code in WasBas source compiled by the same pipeline with access to `__intrinsic` calls:
  - collections, string functions (`Trim`, `Replace`, `Split`, `Join`, `Format`);
  - `Vec2/Vec3/Color` TYPEs with operators;
  - wrapper classes for host handles.
- Both the interpreter and the wasm execute these identically. Formatting and RNG never come from JS or Go libraries, so output matches bit for bit.
- Transcendental math (`Sin`, `Exp`, …) is a host import (`Math.*` in JS, `math.*` in Go). It can differ by an ulp, so the differential harness compares numeric tokens with a 1-ulp-after-formatting tolerance.

## 5. Resumable transform

### 5.1 May-suspend analysis
- **Suspend sources:** host imports marked `suspends` in `internal/wasbas/host`: `Flip`, `Sleep`, `Input`, `LineInput`, `WaitKey`, `WaitMouse`, blocking loads (`LoadImage`, `LoadSound`, `LoadMesh`, `LoadFont`, `LoadMap`), `Yield`, plus profile-inserted fuel checks and `dbg_hook`.
- **Call graph:** direct calls are exact. Indirect calls are resolved conservatively by type:
  - a closure call can reach every address-taken function or lambda with a compatible signature;
  - a virtual call can reach every override in the receiver's subtree;
  - an interface call can reach every implementation.
- A call site may suspend if any candidate may.
- The fixpoint runs over strongly connected components (SCCs), so recursion is handled.
- Result: per-function flag plus the set of may-suspend call sites. Every other function compiles as plain wasm with zero overhead.

### 5.2 Frames and continuation stack
- Base type `$frame = (struct (field $state i32))`. Each resumable function gets a subtype with typed fields for the values live across any of its resume points.
  - Slots are packed by type with interference coloring, so the struct is the union over resume points, not the sum.
  - GC refs go into ref fields and numbers into i32/i64/f32/f64 fields.
- The continuation stack is a growable GC array of `(ref null $frame)` plus a top index in a global.
- Global `$wb_mode`: 0 = run, 1 = unwinding, 2 = rewinding.

### 5.3 Protocol
1. A suspending host import returns status 1 ("must suspend") and records the reason in JS. The calling resumable function sets `$wb_mode = 1`, saves its frame (state = the resume id), pushes it, and returns a dummy value.
2. Each resumable caller, after a may-suspend call, checks `$wb_mode == 1`. If set, it saves and pushes its own frame and returns. Frames are therefore pushed innermost-first, and the top of the stack is the outermost frame.
3. The exported `wb_main()` returns status 1. The scheduler waits for the reason, stores the result (input line, asset handle, time) in the host, then calls `wb_resume()`. That sets `$wb_mode = 2` and calls the entry function.
4. A resumable function entered with mode 2 pops the top frame, which is its own because popping follows call order. It restores the live values and jumps to its resume state; that state re-issues the call to the next inner function.
5. The innermost frame resumes at its host call. In mode 2 it skips the import, sets `$wb_mode = 0`, and fetches the stored result through typed result imports (`wb.res_i32/f64/ref`). A load failure becomes a BASIC throw at that point, inside the right `Try` context.

Rules:
- Codegen guarantees an empty wasm operand stack at may-suspend call sites by spilling to locals.
- The frame-save path is cold code placed out of line.

### 5.4 Re-entering structured control flow (decision)
- **Non-resumable functions:** reducible CFGs are structured with the dominator-tree algorithm ("Beyond Relooper", as used by GHC's wasm backend). Irreducible CFGs (possible with `GoTo`) fall back to the dispatch-loop form.
- **Resumable functions** use region dispatch:
  - Region entries are the function entry, the continuation block of every may-suspend call, and every block with predecessors in different regions, iterated to a fixpoint. Each region is therefore single-entry.
  - The function body becomes `loop $dispatch` around a `br_table` on `$state` with one case per region.
  - Inside a case, the region's subgraph is lowered structured. Hot inner loops without suspend points stay ordinary structured loops.
  - A transfer to another region is `local.set $state K; br $dispatch`.
  - A fuel check on a loop back-edge makes the loop header a region entry. The normal back-edge stays a structured `br`; only the cold yield path leaves the region.
- **Why this choice:** an asyncify-style rewind re-executes structured control flow in "skip" mode. That is hard to get right with exceptions and costs on every path. A full per-block dispatch kills inner-loop performance. Region dispatch pays the `br_table` only on region transfers.
- **`Try` regions containing resume points** get a nested dispatch inside their `try_table`:
  - The outer case "enter try T at sub-state s" enters the `try_table`, then dispatches to s.
  - Catch handlers are regions of the outer dispatch.
  - `Finally` is compiled as explicit code on the normal, exception and exit paths, never on the unwind path: suspension uses returns, not exceptions, so `Finally` never runs during a suspend.
- `On Error` procedures (QB) use per-statement regions, so `Resume Next` targets the successor region.

### 5.5 Cost model
Non-resumable functions pay nothing. A resumable function pays:
- one `global.get` + `br_if` at entry (rewind test);
- one `global.get` + `br_if` after each may-suspend call;
- cold save/restore code (code size grows roughly with the number of resume points times live values);
- one `br_table` per region transfer.

Suspending allocates one frame struct per active resumable frame. At 60 Hz with depth ≤ 10 this is negligible. Target: suspend plus resume at depth 5 ≤ 20 µs (verify in P5).

### 5.6 Timeslicing
The runner iframe may share the desktop's main thread; process isolation of sandboxed frames varies by browser (verify in P2). An endless loop must never freeze the desktop, and Stop must always work. Therefore IDE-Run and Debug insert fuel checks:
- `$wb_fuel` (i32 global) is decremented by a block weight on loop back-edges and at entry of recursive functions (SCC members).
- When it drops below 0, the code calls the suspending import `wb.slice()`. The host compares `performance.now()` with the slice deadline (8 ms):
  - deadline not reached: refill fuel, return status 0;
  - deadline reached: return status 1, so the program yields to the event loop (`MessageChannel` tick) and resumes.
- A fuel check is a suspend source. In IDE-Run, functions with loops and their callers become resumable; inner loops stay structured (section 5.4).
- Overhead target ≤ 10% vs Release on numeric kernels (verify in P5).
- Stop: the IDE sends `wb:stop`. The runtime raises a non-catchable stop at the next slice or suspend. If the runner does not answer within 500 ms, the IDE replaces the iframe.
- Release exports run without fuel by default (normal web behavior). `export.watchdog: "yield"` keeps the checks.

## 6. Runtime (JS)

### 6.1 Host import ABI
- Import modules:

  | Module | Content |
  |---|---|
  | `wb` | core: console, time, math, suspend results, errors, slice |
  | `wb_gfx` | 2D graphics |
  | `wb_g3d` | 3D graphics |
  | `wb_phys` | physics: Rapier rigid bodies; loaded only when imported |
  | `wb_snd` | sound; positional voices (P6) |
  | `wb_in` | input |
  | `wb_fs` | assets, storage |
  | `wb_dbg` | debugger |

- Every import is declared once in `internal/wasbas/host/registry.go` with: module, name, wasm signature, `suspends`, phase, JS module file, and interpreter stub kind.
- Codegen emits only imports still referenced after DCE. The build response lists the required runtime modules (e.g. `["core","console","gfx2d","audio"]`). The runner reads the module's import section and loads only the needed runtime files and vendor bundles (P6: `R.importModules`, `R.ON_DEMAND` and `R.scriptsFor` in `core.js`), and exports bundle only those.
- Exports:
  - `wb_main`, `wb_resume`, `wb_set_fuel`, `wb_stop`;
  - `wb_str_out/in`, `memory`;
  - `wb_exc_number/message/stmt`;
  - Debug only: frame accessors and `wb_dbg_describe`.
- File format: classic scripts (IIFE/UMD attaching to `globalThis.WasBasRuntime`; precedent: the tracker plan's "vanilla-JS UMD modules", `docs/superpowers/plans/2026-12-04-synth-studio-tracker-plan-0-overview.md:16`). They load from an opaque-origin runner without CORS, inline into exports, and run in Node. `core.js` and `console.js` are DOM-free so the Node harness can use them.

### 6.2 Scheduler and frame loop
- `Flip` suspends until the next `requestAnimationFrame` and presents the back buffer.
- `SetFPS n` caps the frame rate; frames are skipped when the display is faster.
- `DeltaTime()` returns seconds since the last Flip, clamped to 0.25 s.
- `FixedStep(1/60)` is an accumulator helper: `While FixedStep(1/60) : Simulate : Wend : Render : Flip`.
- `Sleep ms` uses `setTimeout`. `Sleep` with no argument means "until key".
- When the window is hidden, rAF stops and the program waits.
- Programs that never call Flip still get output: in IDE-Run, console output is flushed on each slice.

### 6.3 Modules
- **console:**
  - 80×25 (or `Width`) text grid with the CGA 16-color palette;
  - `Print`, `Locate`, `Color`, `Cls`, `Input`/`LineInput` (inline line editor), `InKey`;
  - DOM `pre` grid in the runner; plain text in Node.
- **gfx2d:**
  - Immediate-mode primitives (`PSet`, `Line`, `Rect`, `Circle`, `Ellipse`, `Polygon`, `Paint` flood fill, `DrawText` with bitmap/BMFont/TTF, `DrawImage` with frame/rotation/scale/alpha, blend modes).
  - A sprite batcher on WebGL2 with a Canvas2D fallback.
  - Camera2D with viewport and zoom; TileMap rendering; `ImageBuffer` pixel access.
  - QB `SCREEN` modes are emulated on an indexed 8-bit framebuffer in linear memory with a 256-entry palette, scaled pixelated. For example, `SCREEN 13` is 320×200×256; `PALETTE` changes take effect on the next present.
- **gfx3d (P6):** three.js scene and entity API in `gfx3d-scene.js` and `gfx3d.js`, plus `gfx3d-render.js`, `gfx3d-assets.js` and `gfx3d-fx.js` in the real runtime.
  - The API is P6 Part 0 §5: 101 builtins over handles, and the prelude classes `Entity`, `Mesh`, `Camera3D`, `Light`, `Material` and `Texture` in `internal/wasbas/prelude/g3d.bas`. The procedural names follow Blitz3D (`PositionEntity e, x, y, z`, `TurnEntity`, `MoveEntity`, `RenderWorld`).
  - Conventions: degrees and metres; Euler order YXZ; forward is −Z; entity and texture handles count up from 1 per run, are never reused, and 0 means none.
  - Perspective and orthographic cameras; ambient, hemisphere, directional, point and spot lights; PBR `MeshStandardMaterial`; textures from images; built shapes and `CreateMesh` meshes.
  - `LoadMesh` models (GLB, self-contained glTF, OBJ, STL) with their glTF animation clips through `AnimationMixer`.
  - Raycast picking (`CameraPick`) and screen projection (`CameraProject`); linear and exponential fog; a gradient sky or a physical sun sky with environment light; opt-in shadow maps; exposure and bloom; particle emitters and point clouds. `EntityPick`, skyboxes and HDR environment maps are not in P6.
  - `RenderWorld` draws into the shared canvas through the WebGL2 device; 2D drawing overlays on top. Without WebGL2, every 3D call that takes a statement id raises runtime error 73.
  - Model note (P6-10): the Go interpreter and the Node model mode keep the entity transforms, validate every call and log every `wb_g3d`, `wb_phys` and positional `wb_snd` call. Picking, physics, mesh parsing, animation and particle simulation are not modelled and give fixed results. No error depends on unmodelled state, except the real-only errors of P6 Part 0 §9.
- **audio:**
  - one `AudioContext`; sound effects (`PlaySound snd, vol, pan, pitch`, channels);
  - streaming music (`HTMLAudioElement` for MP3/OGG via blob URL, or decoded);
  - positional audio (`PannerNode` bound to 3D entities);
  - `Sound`/`Play` MML synth (oscillator plus envelope, QB timing), `Beep`;
  - tracker and MIDI players (section 7).
  - Autoplay: resume on first user gesture in the runner. If still suspended, a localized "click to enable sound" overlay appears (iframe policy and `allow="autoplay"`: verify in P3).
- **input:**
  - keyboard (`KeyDown`, `KeyHit`, `InKey`, scancode constants `KEY_*`), mouse (`MouseX/Y/Z`, `MouseDown`, `MouseHit`, pointer lock via sandbox `allow-pointer-lock`), gamepad (Gamepad API polled per frame; iframe permission policy: verify in P3), touch (multi-touch points; the first touch also emulates the mouse);
  - the runner takes focus on Run; Esc is never swallowed by the desktop while the runner has focus.
- **time/random:** `Timer` (seconds since midnight, QB) and `Millisecs()`. `Randomize [seed]` and `Rnd` are deterministic in rtlib. `Randomize Timer` uses the host clock, which is virtual in the interpreter.

### 6.4 Physics, networking, storage
- **Physics (P6, optional):** Rapier 3D (`@dimforge/rapier3d-compat` 0.21.0, `package.json:106`; the compat build embeds its wasm, which suits single-HTML). It runs in the import module `wb_phys` (`physics.js`), which loads only when a program imports it. Bodies are attached to entities: `AddBody e, "dynamic", "box"`, `PhysicsStep`. Rapier is bundled only when used.
- **Networking (decision):** none in v1. `permissions.network` in the manifest is reserved and must be empty (WB6007, reserved). The runner CSP blocks all network.
- **Storage:**
  - BASIC API: `SaveData key, value`, `LoadData(key)`, `DeleteData key`, plus QB `OPEN` for text files (P4). Limit 1 MB per program.
  - IDE runs: message to the IDE, which writes to `WasBas/<project>/.wasbas/save/`.
  - HTML/ZIP: `localStorage` keys prefixed `wasbas:<project uuid>:` (`file://` behavior: verify in P9).
  - Installed app: `localStorage` throws in an opaque origin. When the manifest has `permissions.save`, the install grants `files:read`/`files:write` and the runtime writes `Data/WasBas/<app-id>/save.json` through the SDK `fs` (`ui/js/desktop/aura-desktop-sdk.js:742-754`; the parent enforces `files:write` at `ui/js/desktop/core/sdk-events-bootstrap.js:165-166`). The runtime only ever touches that path, and BASIC has no general file API.

## 7. Assets
- Assets live in `WasBas/<project>/assets/` and are referenced by relative path: `LoadImage("assets/hero.png")`.
- Loads block via suspend. Async variants (`LoadImageAsync`, `AssetsReady()`) and `Preload "assets/levels/*"` exist.
- One loader interface, `AssetSource { index(): AssetIndex; read(path): Promise<ArrayBuffer> }`, with two backends:
  - **IdeAssetSource:** request by `postMessage`. The IDE reads through `/api/desktop/file` with its session and caches by hash. It pushes the `Preload` list right after `wb:run`.
  - **EmbeddedAssetSource:** base64 blocks in the single HTML, or files fetched relative to `index.html` in ZIP exports.
- **Rule:** decoders work on bytes, never on URLs, wherever the library allows it:
  - images: `createImageBitmap(new Blob([bytes]))`;
  - audio: `decodeAudioData(bytes)`;
  - fonts: `new FontFace(name, bytes)`;
  - three.js: `GLTFLoader.parse(bytes)`, `OBJLoader.parse(text)`, and so on.
  This keeps every host identical and avoids `fetch` (CSP `connect-src`, `file://`). For three.js internals that still fetch `blob:` URLs, see the CSP notes in 8.2 and 12.3.

| Category | Formats | Loader |
|---|---|---|
| Images | PNG, JPEG, GIF (first frame), WebP, AVIF, BMP, SVG | browser decoders (AVIF/WebP on older Safari: verify in P7) |
| Animated GIF | GIF frames | own decoder (LZW, disposal) → sprite strip |
| Sound | WAV, MP3, OGG Vorbis, Opus, FLAC, AAC/M4A | `decodeAudioData` (Safari OGG/Opus support: verify in P7; fallback warning WB6102 at import) |
| Tracker | MOD, S3M, XM (IT if available) | reuse libopenmpt `openmpt.wasm` and the JS ABI module (`ui/js/desktop/apps/synth-studio-tracker-abi.js`) if the Synth Studio tracker plan 1 has landed. That plan defines a `tk_*` C ABI usable in the main thread, AudioWorklet and Node (`docs/superpowers/plans/2026-12-04-synth-studio-tracker-plan-0-overview.md:8-12,52-53`; the ABI module does not exist yet as of 2026-12-05). Otherwise an own MOD/S3M/XM mixer. Never UADE (GPL) in exports. |
| MIDI | .mid | parser `ui/js/vendor/synth-studio/tone-midi-2.0.28.bundle.js` (MIT) and GM timbre tables `gm-data.js` (Apache-2.0), with a small own WebAudio voice renderer (`ui/js/vendor/synth-studio/MANIFEST.md`) |
| 3D | glTF/GLB (+Draco, meshopt, KTX2 textures), OBJ/MTL, FBX, STL, PLY, Collada, 3MF, VOX, 3DS | three.js addon loaders |
| Environment/textures | HDR/RGBE, EXR, TGA, KTX2 | three.js addon loaders (KTX2 transcoder wasm vendored) |
| Fonts | TTF/OTF/WOFF2, BMFont (.fnt text/XML + pages) | `FontFace` from bytes; own BMFont parser |
| Maps | Tiled JSON, TMX (CSV/base64, zlib/gzip via `DecompressionStream`; zstd unsupported, WB6110) | own parser → TileMap |

- `.gltf` with external buffers or images is packed into GLB at import time in Go (`internal/wasbas/assets/gltfpack.go`), so loading needs no URL resolution.
- Audio mixing: the tracker and MIDI mixers run in an AudioWorklet loaded from a `blob:` URL where CSP allows it (runner, HTML/ZIP exports). A buffer-queue driver (render about 100 ms ahead into `AudioBufferSourceNode`s) is the automatic fallback.
- **Vendor bundle:** `ui/js/vendor/wasbas/`, built by `scripts/build-wasbas-vendor.mjs` with esbuild 0.28.2 (`package.json:135`).
  - Output (P6-4): `three-core.iife.js` (global `WasBasThree`, three 0.186.1, the same version as minigolf per `ui/js/vendor/minigolf/manifest.json:2` and `package.json:152`, plus `Sky`, `OutputShader`, `UnrealBloomPass` and `FullScreenQuad`), `three-loaders.iife.js` (global `WasBasThreeLoaders`: `GLTFLoader`, `MeshoptDecoder`, `OBJLoader`, `MTLLoader` and `STLLoader`, with three mapped to the global), and `rapier.iife.js` (global `WasBasRapier`, its wasm embedded).
  - P6 reads GLB, self-contained glTF (`data:` URIs only), OBJ and STL, with meshopt. Draco, KTX2/basisu, MTL files and `.gltf` files with external buffers or images move to P7: their decoders fetch files or start blob workers, and the runner's `connect-src` has no `'self'`. The other addon loaders of the table above follow in P7.
  - Records: `manifest.json` (versions, bytes, SHA-256 per file), `LICENSES.md`, and `--check` (rebuild in memory and compare byte for byte).
  - The script entries `build:wasbas-vendor` and `check:wasbas-vendor` are in `package.json`. `npm run test:wasbas` runs the check first.
- **Asset manager (P7):** thumbnails, size, format, duration/frames, "used by" (from compile references to literal paths), import via `dialogs.importFiles`-equivalent upload, and a rename that updates literal paths through the `rename` endpoint.

## 8. IDE (desktop app)

### 8.1 Layout and features
- **Left:** project tree (`src/`, `assets/` with asset manager), examples.
- **Center:** editor tabs.
- **Right:** run view (runner iframe and toolbar: Run F5, Stop Shift+F5, Pause, Restart, profile selector, Fullscreen through `iframe.requestFullscreen()` from the IDE, FPS readout).
- **Bottom tabs:** Console, Problems, Output (build log, wasm size, modules), Debug (call stack, variables, watches, breakpoints; P8).
- The window opens maximized (metadata `open_maximized`), default size 1280×800.
- Editor features:
  - WasBas mode: `StreamLanguage` tokenizer with keyword lists generated from the builtin reference; indentation service for block keywords; folding on block pairs; comment toggle with `'`.
  - Live diagnostics: check 300 ms after the last edit; Problems list and lint gutter.
  - Completion: keywords, locals and globals in scope, members after `.` from the symbol index, builtins with signature snippets.
  - Hover docs from builtin reference and symbol docs (`'''` doc comments).
  - Go to definition (F12), rename (F2), format (Shift+Alt+F), find/replace.
- **CodeMirror bundle (finding d).** `scripts/codemirror-entry.js` already exports `StreamLanguage` (:68), `autocompletion` (:70), `linter`, `lintGutter`, `setDiagnostics`, `lintKeymap` (:71), `gutter`/`GutterMarker` (:13-14), keymaps, folding, and the LSP client with `hoverTooltips` (:74-85).
  - Missing for WasBas: `hoverTooltip`, `Decoration`, `ViewPlugin`, `WidgetType` (`@codemirror/view`), `StateField`, `StateEffect`, `RangeSet` (`@codemirror/state`), `indentService`, `LanguageSupport` (`@codemirror/language`), `snippetCompletion`, `startCompletion` (`@codemirror/autocomplete`).
  - P2 adds these exports only (no behavior change for Code Studio and the other users at `ui/js/desktop/apps/code-studio/core.js:787` etc.) and rebuilds with `npm run build:codemirror`. CI rebuilds the bundle (`.github/workflows/docker-publish.yml:57`).
  - LSP over WebSocket was considered and rejected for v1. Stateless HTTP is simpler, testable and agent-friendly; the bundle's LSP client remains an option later.
- **Example gallery:** original examples embedded in Go (`internal/wasbas/examples/<id>/`), listed by `GET /api/wasbas/examples`. "Open as copy" writes them into `WasBas/<name>/`.

### 8.2 Runner (finding a, decision)
Verified CSP state:
- The desktop page CSP (`internal/server/server.go:2399-2411`) has `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`, `connect-src 'self' blob: ws: wss:` plus external hosts, `frame-src 'self' http: https:` (no `blob:`), and `frame-ancestors 'none'`.
- `X-Frame-Options: DENY` is sent for every path except the `allowDesktopIframe` list (`server.go:2369-2384`).

Option (i), a srcdoc/blob document, is rejected:
- A `blob:` iframe is blocked by `frame-src`.
- A srcdoc iframe inherits the desktop policy, including `connect-src 'self'` and the external hosts, which we cannot narrow.
- Every run would inline the whole runtime and wasm.

**Decision: option (ii)**, the dedicated route `GET /api/desktop/wasbas/runner`, modeled on the Storymaker player:
- Precedent: `internal/server/storymaker_player.go:24-36,53-80`. Its sandboxed page has an opaque origin, uses classic scripts addressed by absolute origin URL, sets `X-Frame-Options: SAMEORIGIN` and `frame-ancestors 'self'`, and its path is in `allowDesktopIframe`.
- `/js/` is auth-bypassed (`internal/server/auth.go:832`), so scripts load without cookies.
- The page requires a signed-in desktop (`requireDesktopOperation`, read scope).
- CSP:
  `sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src <origin>/js/wasbas/runtime/ <origin>/js/vendor/wasbas/ 'wasm-unsafe-eval' blob:; worker-src blob:; style-src <origin>/css/wasbas-runner.css; img-src blob: data:; media-src blob:; font-src blob: data:; connect-src blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`
  - `connect-src blob: data:` covers three.js loaders that fetch object URLs; there is no network.
  - `script-src blob:` allows `audioWorklet.addModule(blob:)`.
- Iframe element: `<iframe sandbox="allow-scripts allow-pointer-lock" allow="autoplay; gamepad" referrerpolicy="no-referrer">`. No `allow-same-origin`, so there are no cookies, storage or AuraGo API access.
- Messaging:
  - The runner posts to `window.parent` with targetOrigin set to the desktop origin, taken from `data-wb-parent` written by the server (like `data-sm-base`).
  - The IDE posts with `'*'`, because an opaque origin cannot be named, and accepts only messages whose `event.source === iframe.contentWindow` and carry the current `runId`.

## 9. Builtin reference (single source of truth)
- Each builtin is declared once in `internal/wasbas/builtins/*.go` with:
  - name(s) and aliases;
  - overloads with parameter names, types and defaults, return type;
  - host import or prelude binding, `suspends`, phase, dialect (QB-only, both);
  - category;
  - EN and DE summary, parameter docs, a short example;
  - QB notes.
- It drives:
  - sema (signatures);
  - `GET /api/wasbas/reference?lang=` (JSON with ETag, like `internal/server/ecalc_handlers.go:21-52`), used by IDE completion, hover and tokenizer keyword lists;
  - the agent `docs` operation;
  - the generated reference appendix of `documentation/wasbas.md` and the manuals via `scripts/build-wasbas-docs.mjs --check`, or a Go generator test.
- Builtin docs exist in EN and DE only. The other 14 locales show EN for reference text; all UI strings exist in 16 locales.

## 10. Debugger (P8; anticipated from P1)
- The Debug profile inserts `dbg_hook(stmt_id, depth)` before every statement. The host returns 0 (continue) or 1 (pause), and pausing uses the normal suspend unwind.
- While paused, every active frame sits on the continuation stack as a GC struct, so inspecting means reading saved frames:
  - Generated exports per frame type: `wb_dbg_f<k>_get_<ty>(frame, slot)` and `_set_<ty>` (a `br_table` over `struct.get` fields), because JS cannot read WasmGC fields directly.
  - Globals have accessor exports too.
  - `wb_dbg_describe(ref) → str` renders strings, arrays (first N elements), TYPEs and objects (fields, class name). The IDE expands lazily through child accessors.
- Breakpoints:
  - Plain breakpoints are a JS `Set` of statement ids checked in `dbg_hook`.
  - Hit counts are counted in JS.
  - Conditional breakpoints pause, evaluate the condition in a small IDE expression evaluator over the accessors (comparisons, arithmetic, `And/Or/Not`, fields, indices), and auto-resume when false. This is slow only at those statements.
- Stepping:
  - step into: pause at the next hook;
  - step over: pause at the next hook with depth ≤ current;
  - step out: pause at the next hook with depth < current;
  - run to cursor: temporary breakpoint;
  - frame step: pause after the next `Flip`;
  - `Stop` statement: pause.
- Editing values: setter accessors write into saved frames before rewind.
- **Debug map** (JSON, version 1):
  - `files[]`;
  - `stmts[] = [file, line, col, endLine, endCol]`;
  - `funcs[]`: name, wasm index, source range, `resumeStates[]` with `{state, stmt, slots[{name, type, field, scope:[stmtFrom, stmtTo]}]}`;
  - `globals[]` with accessor names;
  - `offsets[] = [funcIndex, codeOffset, stmt]`.
  P1 already emits `stmts`, `funcs` (names and ranges) and `offsets`.
- **Runtime errors:**
  - The throw path passes a constant statement id into the exception.
  - On an uncaught error the host calls `wb.capture_stack()` from the cold path and maps `Error().stack` wasm frames (`wasm-function[i]:0xoff`, format per engine: verify in P2) through `offsets` to a BASIC stack with file and line.
  - The IDE jumps to the line and shows the stack.
- **Profiler (P8, light):**
  - Debug profile: exact per-statement hook counts.
  - IDE-Run: a `$wb_cur_func` global written at function entry, sampled at each fuel slice, gives a function histogram.

## 11. Go interpreter
- `internal/wasbas/interp` executes IR at three levels:
  - L0 (lowered, unoptimized);
  - L1 (optimized);
  - L2 (optimized plus resumable and check lowering).
- Each IR function is pre-compiled into a register-machine instruction array with typed register files. Target ≥ 30M IR ops/s (verify in P1).
- At L0 and L1, suspend imports are plain synchronous calls. At L2 the driver executes the real unwind/rewind protocol. A **chaos mode** makes host stubs request suspension at random suspend points (seeded), so the resumable transform is tested entirely in Go.
- Host stubs:
  - stdin as lines, stdout buffer, an 80×25 text screen model;
  - virtual clock (`Sleep` and `Flip` advance it instantly; `Flip` adds 1/60 s); seeded `Randomize Timer`;
  - in-memory assets with real decoding of image dimensions and audio duration headers only;
  - graphics/audio/3D/input calls recorded into a command log (counts per import, the last 64 entries with arguments);
  - P6: every `wb_g3d`, `wb_phys` and positional `wb_snd` call is logged, with f64 arguments rounded to 6 decimals. Entity handles, transforms and the hierarchy are modelled. Picking, physics simulation, mesh parsing, animation and particles are not, and their results are fixed (`CameraPick` 0, `CollisionCount` 0, `BodySleeping` False);
  - input scripts (key presses per frame) for tests.
- Limits: max steps (IR instructions), wall time, heap bytes (allocation accounting), call depth (default 10,000 → error 28), output bytes, frames.
- Stop reasons: `done`, `error`, `step_limit`, `time_limit`, `memory_limit`, `frame_limit`, `input_exhausted`.

## 12. Export
All exports compile with the Release profile unless `--profile ide` is chosen, include only the runtime modules and vendor files the program uses, and carry third-party notices (esbuild `LegalComments`; a `LICENSES.txt` in the ZIP).

### 12.1 Single HTML
- Runtime modules are concatenated in dependency order and minified with the Go esbuild API. esbuild is already used in-process: `api.Build` with `Write: false` at `internal/gamemaker/build.go:102-119`, and `go.mod:28` pins `github.com/evanw/esbuild v0.28.2`.
- Pre-minified vendor IIFEs are appended unchanged.
- The wasm is embedded as base64 in `<script type="application/octet-stream" id="wb-wasm">`, and each asset as base64 with `data-path`.
- The loader decodes with `Uint8Array.fromBase64` when available (verify in P9), else an `atob` loop.
- Works from `file://`: no fetch, inline scripts only.
- A size warning appears above 20 MB HTML, recommending ZIP. The hard limit is 256 MB.

### 12.2 ZIP web folder
- Contents: `index.html`, `wasbas.js` (minified runtime), `program.wasm`, `assets/…`, `LICENSES.txt`.
- `index.html` uses `WebAssembly.instantiateStreaming(fetch('program.wasm'))`, which needs `application/wasm` on the host, falling back to `arrayBuffer()`.
- On `location.protocol === 'file:'` it shows a localized notice: use a local web server or the single-HTML export. Browsers block `fetch` from `file://`.
- Built in Go with `archive/zip`, following the Game Maker precedent (`internal/gamemaker/export.go` `WriteExport`; temp-file-then-serve handler at `internal/server/game_maker_handlers.go:535-566`).

### 12.3 Install as AuraGo desktop app (finding b)
What exists:
- `desktop.Service.InstallApp(ctx, manifest, files, source)` (`internal/desktop/service_apps.go:18`) writes files under `Apps/<id>/` (:88), signs integrity hashes, and upserts the manifest (:187-196). Reinstalling the same id replaces the files atomically (:153-177).
- It refuses when `AllowGeneratedApps` is off (:26-28) and limits each file to `MaxFileSizeMB` (default 50 MB, :61-64). Ids match `^[a-z0-9][a-z0-9_-]{1,63}$` (`internal/desktop/service.go:25`).
- The HTTP install path is `POST /api/desktop/apps` (`server_routes.go:577`, `desktop_handlers_apps.go:77-92`). It requires desktop admin scope (:14) and broadcasts `desktop_changed` (:89). Store apps use the same call (`internal/desktopstore/service.go:2650`) and land in the `installed` category (`internal/desktop/types.go:787-802`).
- Generated apps are served from `/files/desktop/Apps/<id>/index.html` with `desktopAppWorkspaceCSP` (`internal/server/server_routes_ui.go:27`, `:523-547`). That CSP has `sandbox allow-scripts allow-forms allow-modals`, inline scripts and `'wasm-unsafe-eval'`, `img/media blob:`, but `connect-src 'self'` and no `blob:` script or worker source.

Design:
- `POST /api/wasbas/export {target:"desktop"}` builds the single HTML on the server and calls `InstallApp` with:
  - `ID: "wasbas-<slug>"`;
  - `Entry: "index.html"`;
  - `Category` from `export.category` (default `games`);
  - `Icon` from `export.icon`;
  - `Permissions` `files:read`/`files:write` only when `permissions.save` is set;
  - `Metadata {"wasbas_project": "<path>", "wasbas_version": "<compiler>", "open_maximized": "true"}`;
  - `desktop.SourceUser`.
- It requires desktop admin scope (same as `/api/desktop/apps`) and broadcasts the same event.
- Minimal Go addition: in `desktopAppWorkspaceCSPForRequest` (`server_routes_ui.go:464-477`), next to the nasscad special case (:466-468), paths under `Apps/wasbas-` get `blob: data:` added to `connect-src` and `blob:` to `script-src` and `worker-src`. This adds no network reach; the apps already have `'unsafe-inline'`.
- Whether the SDK channel injection (`injectDesktopSDKChannelHTML`, :538) exposes `fs` inside these single-file apps without extra markup: verify in P9.

## 13. Agent tool `wasbas` (finding c)
Existing tool conventions:
- Schema in `internal/agent/native_tools_<name>.go`, using the `tool()`/`schema()`/`prop()`/`operationProperty()` helpers (see `internal/agent/native_tools_ecalc.go:16-76`).
- Argument decoding in `tool_args_<name>.go`.
- Dispatch in `<name>_tool.go`, called from `dispatch_platform.go:317-318`, with output sized by `toolResultInlineBudget(dc)` (`internal/agent/ecalc_tool.go:17`).
- Implementation in `internal/tools/<name>.go`.
- Always-on registration in `internal/agent/native_tools_content.go:44`.
- Mutating flag in `internal/agent/action_policy.go:88-89`; A2A role policy in `internal/agent/tool_role_policy.go:255`; audit entry in `internal/audit/audit_manifests.go:59`; manual in `prompts/tools_manuals/<name>.md`.
- Workspace access goes through `getToolDesktopService` (`internal/tools/virtual_desktop.go:81`) and `desktop.Service.ReadFile`/`WriteFile` (`internal/desktop/service_files.go:231,421`).
- Parameter names that are `ToolCall` fields must keep that field's type (`internal/agent/agent.go:356-560`).

| Param | Type | Note |
|---|---|---|
| `operation` | string | `check`, `run`, `docs`, `save`, `open` (P2); `export` (P9) |
| `code` | string | inline source (`ToolCall.Code` is string ✓) |
| `path` | string | `.bas` file or project folder under `WasBas/` (`ToolCall.Path` string ✓) |
| `stdin` | string | lines for `INPUT` (not a ToolCall field) |
| `max_steps` | integer | default 50M, cap 500M |
| `timeout_ms` | integer | default 5000, cap 30000 (avoids the `timeout` field) |
| `frames` | integer | `Flip` limit, default 300, cap 6000 |
| `seed` | integer | RNG and virtual-clock seed |
| `keys` | array of objects | `{frame, key}` scripted input |
| `query` | string | docs search (`ToolCall.Query` string ✓) |
| `limit` | integer | docs results 1-25 (`ToolCall.Limit` int ✓) |
| `target` | string | export: `html`, `zip`, `desktop` (`ToolCall.Target` string ✓) |

Operations:
- `check` returns diagnostics with code, severity, file, line, column, English message, and the source line excerpt.
- `run` executes interpreter L1 (optimized; with `-chaos` off). It returns:
  - `status` (stop reason), `exit_code`;
  - `stdout` (head 12 KB + tail 4 KB, with a `truncated` flag);
  - `screen` (final 80×25 text grid when `Locate`/`Cls` were used);
  - `error {number, message, file, line, stack[]}`;
  - `steps`, `virtual_ms`, `frames`;
  - `commands {counts:{"gfx.line":120,…}, last:[…]}`;
  - `assets_missing[]`.
- `docs` searches the builtin reference and language-topic pages (EN) and returns signatures and examples.
- `save` writes `code` to `path` (only below `WasBas/`) and creates `wasbas.json` if the folder has none.
- `open` sends an `open_app` event with project and file, like ecalc's launch (`ui/js/desktop/core/sdk-events-bootstrap.js:460-462`).
- `export` writes the HTML or ZIP into `WasBas/<project>/export/`. `target: desktop` follows the virtual_desktop app-install gates.

Gates and policy:
- `check`, `run` and `docs` with inline code are always on (pure computation, like ecalc).
- `path` reads need `virtual_desktop.enabled`. `save`, `open` and `export` additionally need `allow_agent_control` and a non-read-only desktop.
- Mutating operations: `save`, `open`, `export`. A2A is limited to `check`, `run`, `docs`.
- A server-wide semaphore (2 interpreter runs, NumCPU/2 compiles) is shared with the HTTP API.

## 14. HTTP API (finding f)
- Routes are registered by `registerWasBasRoutes(mux, s)` in `internal/server/server_routes.go` next to `registerECalcRoutes` (:702).
- Handlers gate with `requireDesktopOperation(s, w, r, desktopScopeRead|desktopScopeWrite, …)` (`internal/server/ecalc_handlers.go:23`).
- JSON is decoded with `http.MaxBytesReader` and `DisallowUnknownFields` (pattern: `decodeGameMakerJSONLimit`, `internal/server/game_maker_handlers.go:572-580`; desktop limits 64 KiB/8 MiB at `internal/server/desktop_handlers.go:32-34`).

| Route | Method | Scope | Body limit | Purpose |
|---|---|---|---|---|
| `/api/wasbas/check` | POST | read | 4 MiB | diagnostics + symbol index |
| `/api/wasbas/build` | POST | read | 4 MiB | `{wasm_b64, modules[], debug_map, sizes}` |
| `/api/wasbas/format`, `/api/wasbas/rename` | POST | read | 4 MiB | edits |
| `/api/wasbas/reference?lang=` | GET | read | — | builtin reference JSON, ETag |
| `/api/wasbas/examples[/<id>]` | GET | read | — | example list / files |
| `/api/wasbas/export` | POST | write (desktop target: admin) | 64 KiB | builds from the workspace project path |
| `/api/desktop/wasbas/runner` | GET/HEAD | read | — | runner page (own CSP; add to `allowDesktopIframe`, `server.go:2369`) |

- The export handler reads project files through `desktop.Service`; there is no client-supplied file content.
- Compile requests run under a context deadline (5 s) and the shared semaphore.

## 15. Security
- **Runner isolation:** opaque-origin sandbox (section 8.2), no cookies, storage or API. `connect-src` allows only `blob:`/`data:`. No nested frames, no forms. Message filtering by `source` and `runId`. Stop works through the fuel and replace fallback.
- BASIC has no way to run JavaScript, no network, and no file access beyond its own assets and storage. Host imports are a fixed allowlist generated from the registry.
- **Compile endpoint limits:**
  - total source ≤ 2 MB, ≤ 200 files, line ≤ 10,000 chars;
  - parser nesting ≤ 256, expression depth ≤ 512, ≤ 5,000 generic instantiations;
  - compile deadline 5 s, wasm output ≤ 32 MB;
  - each limit has a WB5xxx diagnostic.
- **Paths:**
  - Server-side workspace access only through `desktop.Service`, which uses root-bound, symlink-safe resolution (e.g. `resolveWorkspacePathNoSymlinks` in `InstallApp`, `internal/desktop/service_apps.go:112`).
  - BASIC asset paths are normalized and must stay inside `assets/` (WB6001).
- **Exports** contain only the compiled program, the used runtime and vendor files, files under the project's `assets/` referenced or listed in `export.include`, and license texts. Never `.wasbas/`, save data or other workspace content. No secrets are available to the compiler.
- **Interpreter:** step, time, heap, depth, output and frame limits (section 11). A per-request goroutine with context cancellation; panics are recovered into WB9xxx.

## 16. Testing strategy (lean)
- **Go unit tests** (`go test ./internal/wasbas/...`):
  - lexer/parser golden files (`testdata/parse/*.bas` → `.ast`);
  - sema diagnostics (`testdata/sema/*.bas` with `' expect: WB2104 @12:5` comments);
  - IR verifier on every pass output;
  - wasm validator on every emitted module;
  - interpreter conformance `testdata/conformance/*.bas` with `.out` (plus `.in` for stdin), run at L0, L1, and L2 with chaos suspension (3 seeds).
- **Node harness** (`npm run test:wasbas` → `scripts/test-wasbas.mjs`):
  1. The dev CLI (`cmd/wasbas-dev build-suite`; match the repo's existing `cmd/` layout in P1) compiles the whole conformance suite in one call for the Debug, IDE-Run and Release profiles.
  2. Node instantiates each module with `scripts/wasbas/node-host.mjs` (it loads `ui/js/wasbas/runtime/core.js` and `console.js`), drives `wb_main`/`wb_resume` with a fake scheduler that also forces random suspends, and compares stdout with `.out` and with the interpreter (differential).
  - CI uses Node 22 (`.github/workflows/security-gates.yml:33`, `release.yml:78`, `docker-publish.yml:50`). `package.json` has no `engines` and the repo root has no `.nvmrc`. WasmGC should be on by default in Node 22's V8; exnref may need `--experimental-wasm-exnref` or the legacy-EH flag (verify in P1). The harness passes the needed V8 flags explicitly.
- **Rod browser smoke, one per phase:** `internal/server/wasbas_*_browser_test.go`, gated by `AURAGO_RUN_BROWSER_SMOKE=1`. P6: `internal/server/wasbas_g3d_browser_test.go`, run as `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasG3dBrowser -count=1 -timeout 15m`.
  - P2: type, run, console text.
  - P3: canvas pixel probe plus key input.
  - P6: 3D render nonblank.
  - P8: breakpoint hit and variable read.
  - P9: exported HTML opens and runs.
- **Text guards:**
  - `ui/desktop_wasbas_registration_test.go` (pattern: `ui/desktop_ecalc_registration_test.go`, `ui/desktop_runenpfad_test.go`);
  - `ui/desktop_wasbas_i18n_test.go` (16-locale parity);
  - the main loader test `ui/desktop_main_loader_test.go`;
  - the JS line budget: first-party files under `ui/js/desktop` must stay below 1100 lines (`ui/desktop_js_line_budget_test.go:50,72`). WasBas keeps every file below that, including `ui/js/wasbas/runtime/` by convention.
- **Benchmarks (P5):** `testdata/bench/{nbody,mandelbrot,spectralnorm,fannkuch,sieve,strings,sprites}.bas` with JS reference implementations in `scripts/wasbas/bench/*.js`. `npm run bench:wasbas` reports ratios; not part of CI gating.

## 17. Performance targets (measured from P5; targets, not promises)
- Release numeric kernels (nbody, mandelbrot, spectral-norm, fannkuch, sieve): ≤ 1.0× the time of idiomatic hand-written JS in Chrome, with ≤ 0.8× as the goal for integer-heavy kernels.
- IDE-Run fuel overhead ≤ 10% vs Release. Debug ≤ 10× Release.
- Hello world: `.wasm` ≤ 4 KB, single-HTML console export ≤ 60 KB. A 2D game skeleton HTML ≤ 200 KB without assets.
- Compile 10k lines: check ≤ 150 ms, Release build ≤ 1.5 s on a 4-core server.
- 2D: 10,000 batched sprites at 60 fps on a mid-range laptop (WebGL2 path).
- Suspend + resume at depth 5 ≤ 20 µs.
- Interpreter ≥ 30M IR ops/s.

## 18. i18n and documentation
- **UI strings:** `ui/lang/wasbas/<locale>.json` with keys `wasbas.*`. Per-app folders already exist, e.g. `ui/lang/chibi_sensei/` and `ui/lang/startrader/`.
- **Locales (16):** cs, da, de, el, en, es, fr, hi, it, ja, nl, no, pl, pt, sv, zh (from `ui/lang/desktop/`).
- **App name:** `desktop.app_wasbas` in all `ui/lang/desktop/*.json`, next to `desktop.app_ecalc` (`ui/lang/desktop/en.json:997`).
- **Diagnostics and runtime errors:** `wasbas.diag.WBnnnn` and `wasbas.rt.<n>` in all 16 locales by P9 (EN+DE from P2). P6 adds `wasbas.rt.73` ("Advanced feature unavailable", real runtime only), `wasbas.diag.WB2501` and `wasbas.diag.WB6006` in all 16 locales.
- **Player strings** (sound overlay, `file://` notice, error overlay, "browser too old"): `wasbas.player.*`. The export embeds the selected locale.
- **Docs:**
  - `documentation/wasbas.md` (guide, language reference, generated builtin appendix).
  - Manuals `documentation/manuals/en/38-wasbas.md` and `documentation/manuals/de/38-wasbas.md`. The highest existing chapter in both folders is 37 (`37-startrader.md`). 35 is an unreferenced gap that is left alone. Re-check in P9, because other in-flight plans may claim 38.
  - P9 also adds the README bullet and `internal/audit/desktop_features_docs_test.go` entries (pattern: lines 208, 235-236).
- **Agent manual:** `prompts/tools_manuals/wasbas.md`.

## 19. Phases and exit criteria

### P1 — compiler core
**Scope.**
- Packages: source, diag, lexer, parser, ast, types, sema, ir, lower, opt (minimal), resume, wasm, codegen, interp, host, builtins (P1 subset), project, compiler, plus the `cmd/wasbas-dev` CLI (`check`, `build`, `run`, `ir`, `dump`, `build-suite`).
- Runtime: `ui/js/wasbas/runtime/core.js`, `console.js`, and the Node host.

**Language subset.**
- Default dialect only.
- Declarations: `Dim` with inference, `Const`, `Option Explicit/Checked`, `Static`.
- Types: Integer, Long, Single, Double, Boolean, String; arrays (fixed, dynamic, `ReDim Preserve`, multi-dim, `LBound/UBound`); `TYPE` (value semantics, nested TYPEs, array fields).
- Procedures: `Sub/Function` with ByVal/ByRef (copy-in/out), Optional, recursion; `Exit`/`Return`.
- Control flow: `If`, `Select Case`, `For/Next/Step`, `Do/Loop` (all forms), `While/Wend`, `Exit/Continue`, `GoTo` within procedures (exercises irreducible lowering).
- Errors: runtime errors with numbers (uncatchable in P1 except as top-level reports).
- Builtins:
  - strings: `Len Mid Left Right InStr UCase LCase Trim LTrim RTrim Str Val Chr Asc String Space Replace`;
  - math: `Abs Sgn Int Fix CInt CLng CSng CDbl Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Min Max`;
  - console: `Print` (`;` `,` zones), `Input`, `LineInput`, `InKey`, `Sleep`, `Cls`, `Locate`, `Color`, `Timer`, `End`.
- `DATA/READ/RESTORE` in the default dialect: included (cheap; reused by QB mode).

**Out of P1.** Classes, interfaces, lambdas, collections, generics, `Try`, modules/`Import` (single file), QB dialect, graphics, audio, input beyond console, optimizer beyond the minimal set, IDE, HTTP, agent tool.

**Exit criteria.**
- ≥ 150 conformance programs pass at L0, L1 and L2 (chaos suspension, 3 seeds) in Go.
- The same programs pass in Node for Debug, IDE-Run and Release, with stdout identical to the interpreter.
- Every emitted module validates (own validator plus `WebAssembly.validate`).
- A program with `Do: Print i: i += 1: Sleep 1: Loop` and an endless pure loop both yield under IDE-Run in Node (fake scheduler counts slices).
- Golden parser and sema tests exist for every WB1xxx/WB2xxx code introduced.
- Feature probes recorded: WasmGC/exnref in Node 22 and current Chrome/Firefox/Safari, and the wazero WasmGC status (documented in `documentation/wasbas.md`, internals section).
- `go test ./internal/wasbas/...` and `npm run test:wasbas` are green.

### P2 — desktop app v1 + agent tool v1
**Scope.**
- Registration:
  - `internal/desktop/types.go` BuiltinApps (:805-884), category `dev`, metadata `open_maximized` and `logo_path: /img/desktop-icons/wasbas.svg`;
  - `ui/js/desktop/core/module-loader.js` `DESKTOP_APP_ASSETS` (:22; ecalc at :29-32);
  - class map `ui/js/desktop/core/desktop-foundation.js:647`, file-type map `bas: 'wasbas'` near :215 (after verifying no existing `bas` mapping), glyph;
  - on-demand load `ui/js/desktop/core/menus-and-routing.js:1821-1823`;
  - default size `ui/js/desktop/core/window-shell-runtime.js:1357`, minimum at :1406, launch at :1706;
  - agent launch payload `ui/js/desktop/core/sdk-events-bootstrap.js:460`.
- IDE: editor, live check, completion, hover, definition, format, Problems, Console.
- Runner route and CSP; projects in the workspace; single `.bas` files; examples (5 console programs).
- HTTP routes `check`, `build`, `format`, `reference`, `examples`, `runner`.
- Agent tool operations `check`, `run`, `docs`, `save`, `open`, plus its manual.
- i18n EN+DE (others filled in P9; the parity test accepts EN fallback until then).

**Exit criteria.**
- A rod smoke test creates a project, types a program with an error (Problems shows WBxxxx at the right line), fixes it, runs it, sees console output, and Stop ends an endless loop within 1 s while the desktop stays responsive.
- The agent tool runs a program with stdin and returns stdout and an error line.
- Registration and i18n guards are green.

### P3 — 2D graphics, input, audio basics
**Scope.**
- gfx2d (primitives, images, sprites, text, Camera2D, `ImageBuffer`).
- `Flip`/`SetFPS`/`DeltaTime`/`FixedStep`.
- Keyboard, mouse, gamepad, touch.
- Sound effects (WAV/OGG/MP3 via the browser), `Sound`/`Beep`.
- `Vec2`/`Color` TYPEs (operators arrive in P4; P3 offers `Vec2Add`-style functions).
- 3 game examples.
- IDE asset push.

**Exit criteria.**
- A rod test runs a sprite example, checks canvas pixels after N frames, and sends keys that move a sprite (pixel delta).
- An interpreter command-log test covers the same example.
- 2D stress example ≥ 60 fps with 5k sprites in Chrome (manual note).

### P4 — modern language + QB compat
**Scope.**
- Classes, interfaces, properties, operators, lambdas/closures.
- Generics engine with prelude collections and simple user generics.
- `Try/Catch/Finally`, `Throw`, `Err`.
- Modules/`Import`.
- QB dialect (section 3.11) including `On Error`/`Resume`, `GOSUB`, `PLAY` MML, `DRAW`, `PAINT`, `SCREEN` modes, `PRINT USING`, storage-backed `OPEN`.

**Exit criteria.**
- Conformance grows to ≥ 400 programs (all three IR levels plus Node).
- A QB corpus of 30 original test programs, written in classic style, runs with expected output or a pixel hash.
- Resume-inside-`Try` tests pass under chaos suspension.
- Exception and resumable combinations are covered by dedicated tests.

### P5 — optimizer + benchmarks
**Scope.**
- Inlining, SCCP, GVN, LICM, range analysis with bounds-check elimination, null-check elimination, escape analysis with scalar replacement of TYPEs, CHA devirtualization, string-builder rewrite, loop simplification and unrolling.
- Fuel-check thinning (bounded small loops).
- Wasm peepholes.
- Evaluate JS String Builtins and SIMD.
- Benchmark suite.

**Exit criteria.**
- Section 17 targets measured and reported in `documentation/wasbas.md`. Misses are documented with causes.
- The differential suite is green at L1 vs L0 for every pass, with each pass toggleable via the CLI.

### P6 — 3D + physics
**Scope.** gfx3d per section 6.3, glTF/OBJ/STL loaders (rest in P7), Rapier physics, positional audio, vendor build script, 3 showcase demos (floor 2).

**Exit criteria.**
- `node scripts/build-wasbas-vendor.mjs --check` is green.
- A rod test renders a lit, textured GLB, the canvas is nonblank, and `CameraPick` returns the entity.
- A physics drop test settles deterministically in the headless (Node) runtime command log, identically on two runs.

### P7 — assets
**Scope.**
- All formats in section 7, the asset manager, gltf→glb packing, animated GIF.
- Tracker player (libopenmpt reuse or own), MIDI, BMFont, Tiled.

**Exit criteria.**
- Node tests decode a fixture of each own-code format (GIF frames, MOD/S3M/XM render ≥ 1 s nonsilent, MIDI events, BMFont, TMX/JSON maps).
- A rod test loads one asset per category in a single example.
- The Safari caveat list is documented.

### P8 — debugger
**Scope.** Debug profile hooks and accessors, breakpoints (conditional, hit counts), stepping, frame step, variables/watches/editing, error jump with stack, profiler.

**Exit criteria.**
- A rod test sets a breakpoint in a loop, it is hit, a local is read and edited, step over/into/out lands on the expected lines, and continuing gives the expected output.
- A Go test checks debug-map completeness for every conformance program.

### P9 — export, docs, gallery, locales
**Scope.**
- HTML/ZIP/desktop export with the CSP addition.
- Manuals EN+DE (`38-wasbas.md`, re-checked), `documentation/wasbas.md`, README bullet.
- Gallery of ≥ 12 original examples.
- All 16 locales complete; agent `export` operation.

**Exit criteria.**
- A rod test exports HTML, opens it via `file://`, and it runs.
- A ZIP served by a test HTTP server runs.
- A desktop install appears in the start menu, runs, and save data persists across a reopen.
- The docs audit test is green; locale parity is complete.

## 20. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Resumable transform × exceptions × `GoTo` complexity | Transform at IR level, executable by the interpreter; chaos-suspension differential tests from P1; nested try dispatch specified up front; irreducible fallback to per-block dispatch. |
| Browser support (Safari WasmGC/exnref, codecs) | Feature probe page; legacy-EH codegen flag; documented minimum versions (verify in P1); codec warnings at asset import (verify in P7). |
| Interpreter/wasm semantic drift | rtlib/prelude shared by both; formatting and RNG never from host libraries; three-level differential suite in CI; float tolerance only for transcendental host math. |
| IDE-Run makes most functions resumable (slower) | Region dispatch keeps inner loops structured; fuel thinning in P5; overhead budget ≤ 10% measured. |
| three.js main-thread cost in large scenes | Instancing helpers, frustum culling defaults, shadow opt-in, pixel-ratio cap; WebGPU out of scope. |
| Tracker/MIDI effort | Reuse libopenmpt from the Synth Studio tracker plan when landed; MIDI reuses the vendored parser and GM tables; own MOD player only as fallback. |
| Scope size (9 phases) | Each phase ships something usable; P1–P3 already give a complete classic BASIC game tool; strict per-phase plans. |
| CSP constraints (runner, installed apps) | Runner route with its own CSP (verified pattern); bytes-not-URLs loader rule; one scoped CSP addition for `Apps/wasbas-*`. |
| ByRef copy-in/out aliasing differences from QB | Documented; warning WB3204 on detectable aliasing; struct args stay true references. |
| Single-HTML size from base64 | 20 MB warning, ZIP recommendation, per-addon vendor splitting, only used modules bundled. |

## 21. Rejected alternatives
- **B — linear memory plus own refcount/GC.** It would let wazero run the real wasm on the server. It was rejected for three reasons: refcounting and cycle collection cost speed and code size; the host GC already exists in every browser; and it duplicates a hard subsystem. The Go IR interpreter gives the server-side execution and a test oracle without it.
- **C — Worker plus SharedArrayBuffer/Atomics blocking.** It would allow true blocking calls in a Worker. It was rejected because it needs COOP/COEP headers, which break single-HTML from `file://`, foreign hosting and the desktop iframe. three.js in workers needs OffscreenCanvas with limited loader/DOM support, and input/audio would need proxying.
- **asyncify-style rewind of structured code.** Replaced by region dispatch (section 5.4).
- **srcdoc/blob runner.** Replaced by the dedicated runner route (section 8.2).
- **LSP over WebSocket for the editor.** Stateless HTTP chosen for v1 (section 8.1).

## 22. File and package layout

```
internal/wasbas/
  source/ diag/ lexer/ ast/ parser/ types/ sema/ ir/ lower/ opt/ resume/ wasm/ codegen/
  rtlib/ prelude/*.bas host/ builtins/ interp/ project/ assets/ export/ compiler/ examples/<id>/
  testdata/{parse,sema,conformance,qb,bench}/
cmd/wasbas-dev/                                   dev CLI (check|build|run|ir|dump|build-suite)
internal/server/wasbas_handlers.go, wasbas_runner.go, wasbas_export.go  (+ _test.go)
internal/tools/wasbas.go                          ExecuteWasBas
internal/agent/native_tools_wasbas.go, tool_args_wasbas.go, wasbas_tool.go
prompts/tools_manuals/wasbas.md
ui/js/desktop/apps/wasbas/   wasbas.js (window.WasBas), wasbas-editor.js, wasbas-lang.js, wasbas-check.js,
                             wasbas-project.js, wasbas-assets.js, wasbas-run.js, wasbas-console.js,
                             wasbas-debug.js, wasbas-export.js, wasbas-examples.js   (each < 1100 lines)
ui/js/wasbas/runtime/        loader.js core.js console.js gfx2d.js gfx2d-gl.js gfx3d.js audio.js tracker.js
                             midi.js input.js storage.js assets.js formats-*.js debug.js player-ui.js
ui/js/vendor/wasbas/         three-core.iife.js three-<addon>.iife.js rapier.iife.js manifest.json LICENSES.md
ui/css/desktop-app-wasbas.css (wb-*), ui/css/wasbas-runner.css
ui/img/desktop-icons/wasbas.svg
ui/lang/wasbas/<16 locales>.json; ui/lang/desktop/*.json (desktop.app_wasbas)
scripts/build-wasbas-vendor.mjs, scripts/test-wasbas.mjs, scripts/wasbas/node-host.mjs, scripts/wasbas/bench/
ui/desktop_wasbas_registration_test.go, ui/desktop_wasbas_i18n_test.go, ui/desktop_wasbas_browser_test.go
documentation/wasbas.md, documentation/manuals/{en,de}/38-wasbas.md
```

Registration touch points:
- `internal/desktop/types.go` (BuiltinApps);
- `module-loader.js` (`DESKTOP_APP_ASSETS`);
- `desktop-foundation.js` (class map, file-type map, glyph);
- `menus-and-routing.js` (on-demand load);
- `window-shell-runtime.js` (sizes, launch);
- `sdk-events-bootstrap.js` (agent `open` payload);
- `server_routes.go` (`registerWasBasRoutes`);
- `server.go` `allowDesktopIframe` (runner path);
- `server_routes_ui.go` `desktopAppWorkspaceCSPForRequest` (P9 `Apps/wasbas-` case);
- agent: `native_tools_content.go`, `dispatch_platform.go`, `action_policy.go`, `tool_role_policy.go`;
- `internal/audit/audit_manifests.go`;
- `package.json` scripts (`test:wasbas`, `build:wasbas-vendor`, `check:wasbas-vendor`, `bench:wasbas`);
- `scripts/codemirror-entry.js` (added exports);
- `licences/THIRD_PARTY_NOTICES.md` (three.js MIT, Rapier Apache-2.0, libopenmpt BSD-3 if reused, @tonejs/midi MIT, GM tables Apache-2.0).
