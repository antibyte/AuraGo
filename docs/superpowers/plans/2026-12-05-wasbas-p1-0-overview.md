# WasBas P1 — Part 0: Overview and Frozen Contract

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–E. Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they do not clash.

**Goal:** Build the WasBas compiler core for P1: a BASIC frontend, a typed SSA IR with an interpreter oracle at L0/L1/L2, the resumable transform, a WasmGC backend with its own validator, a dev CLI, and a DOM-free JS runtime driven by a Node harness. The exit criteria are spec section 19.

**Architecture:** The Go pipeline is `source → lexer → parser → ast → sema → lower (IR L0) → opt (L1) → resume (L2) → codegen → wasm`. All of it lives under `internal/wasbas/`. The Go interpreter executes every IR level and is the test oracle. Node runs the emitted wasm with `ui/js/wasbas/runtime/{core,console}.js` and compares stdout with both the expected files and the interpreter. Parts only agree through this document.

**Tech Stack:** Go 1.27.4 (module `aurago`, standard library only), WebAssembly 3.0 with WasmGC (no exception handling in P1), vanilla classic-script JS (`globalThis.WasBasRuntime`), Node ≥ 22 (`node:vm`, `node:child_process`), bash (Git Bash) for the commit helper.

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` (all sections; P1 scope is §19).

**Plan files** (all under `docs/superpowers/plans/`, git-ignored, force-added by the coordinator):
`2026-12-05-wasbas-p1-0-overview.md` (this file), `…-p1-a-frontend.md`, `…-p1-b-ir-interp.md`, `…-p1-c-backend.md`, `…-p1-d-runtime-cli.md`, `…-p1-e-conformance.md`.

---

## 1. Decisions and spec amendments

The coordinator's decisions are D1–D6. Part 0 adds P0-1 to P0-40. Where the spec left something open, it is decided here, and this list wins over the spec for P1.

**Coordinator decisions**
- **D1 Number ↔ string conversion is a host import, not rtlib.** It is one algorithm (section 6.6), implemented twice: Go `internal/wasbas/numfmt` and JS `core.js`. A cross-check covers ≥ 20,000 values (Part D). This replaces spec §4.6 "number parsing, number formatting" in rtlib. Integer → string stays in rtlib, because it is trivial and exact.
- **D2** The RNG (xoshiro128**), the string primitives and the array helpers stay in rtlib. They are built with the IR builder, so interp and wasm execute identical code.
- **D3 No wasm exception handling in P1, and no `Try`.** A runtime error calls the host import `wb.rt_error(number i32, stmt i32)`, which never returns. JS throws `WasBasRuntimeError`; the Go interp stops with reason `error`.
  - Probe facts measured by the coordinator on this machine:
    - Node v24.11.1 (V8 13.6) accepts WasmGC structs without flags.
    - It rejects `try_table` (exnref) unless `--experimental-wasm-exnref` is given.
    - It accepts legacy `try` without flags.
  - CI uses Node 22 (`.github/workflows/security-gates.yml:33`).
  - P1 emits no EH instructions, so the harness passes no V8 flags.
- **D4** `ByRef` is copy-in/copy-out at the call site (spec §3.6), and it is in P1.
- **D5** Until P8, the Debug profile is: L0 only, fuel checks on, a debug map with statements and offsets, no `dbg_hook`, no frame accessors.
- **D6** The interpreter will run L1 for the agent later. In P1, tests run all three levels.

**Part 0 decisions**
- **P0-1 Debug map in every profile.** All three profiles emit the full P1 debug map (`files`, `stmts`, `funcs`, `offsets`). The Node harness maps error statements in every profile. Stripping debug info from Release becomes an export option in P9. Release strips only the name section in P1. (Amends spec §4.4, Release row.)
- **P0-2 Exports and strings.**
  - `wb_str_out(ref) → i32` returns the length and writes UTF-16LE at `SCRATCH_BASE`.
  - `wb_str_in(ptr, len) → ref`.
  - Host imports never receive GC refs. String params cross as `(ptr, len)`; string results come back as a length, with the data at `SCRATCH_BASE` (section 6).
  - `wb_exc_*` exports do not exist in P1 (there is no EH). `wb_abi_version() → i32` (value 1) is added.
- **P0-3 Value formatting.**
  - `Str(x)` has **no** leading space (FreeBASIC rule). `PRINT` of a number writes `" "` + `Str(x)` unless the text starts with `-`. Nothing trails a printed number.
  - `&` converts with `Str`.
  - Booleans format as `True`/`False`. PRINT writes them without a leading space.
- **P0-4 Shortest round-trip digits and presentation rules** are fixed in section 6.6. Single uses the coordinator's `toPrecision` loop on **both** sides; Go mirrors it exactly instead of calling `strconv` with `-1, 32`, because those can differ at power-of-two boundaries. This replaces spec §4.6 "Single prints 7 significant digits".
- **P0-5 Transcendental math has no tolerance mode.**
  - `Sin Cos Tan Atn Exp` and non-integer `^` call host math (Go `math`, JS `Math`).
  - Conformance programs never print an unrounded transcendental result (Part E rule).
  - `Sqr` is the wasm opcode (via `rt_sqr`).
  - `^` is `rt_pow`: an integer exponent with |y| ≤ 2^31 uses exact repeated squaring in IR; anything else calls `wb.math_pow`.
- **P0-6 `Sqr(x)` and `Log(x)`.**
  - `Sqr` with `x < 0` or NaN raises error 5. `Log` with `x <= 0` or NaN raises error 5.
  - `Exp`, `/` and `^` follow IEEE (Inf/NaN, no error).
- **P0-7 Top-level scope and `Dim`.**
  - A top-level `Dim`/`Const` that is not nested in a block declares a module-level global, visible in every procedure. `Dim Shared` is accepted with the same meaning.
  - A `Dim` inside any block (If/For/Do/While/Select/…) is block-scoped, in procedures and at top level.
  - Every execution of a `Dim` statement re-initializes the variable.
  - Shadowing an outer local is error WB2002. A local may shadow a global.
- **P0-8 Arrays.** Arrays are never null.
  - An unallocated dynamic array has rank R with every dimension `0 To -1`, so `UBound = -1` and any access raises error 9.
  - `Dim a() As T` is rank 1; `Dim m(,) As T` is rank 2. `ReDim` must keep the declared rank (WB2117).
  - `CheckNull` exists in the IR, but P1 lowering never emits it.
  - `.Length` is P4. `Erase` is included.
- **P0-9 TYPE values.**
  - `a = b` copies deeply into the existing struct (nested TYPEs and fixed array fields copied element-wise; strings shared).
  - A ByVal TYPE parameter is copied at callee entry unless sema marks it never written. A ByRef TYPE parameter passes the struct reference.
- **P0-10 ByRef.**
  - The callee returns the final values of all non-TYPE ByRef params as extra IR results (multi-value). The call site copies back only into lvalue arguments.
  - The lvalue must have exactly the parameter's type (WB2015).
  - A non-lvalue argument gets a temporary, with no diagnostic.
- **P0-11 Identifier suffixes.** `$` is accepted only on the builtin string functions (`Chr$ Mid$ Left$ Right$ Str$ UCase$ LCase$ Trim$ LTrim$ RTrim$ String$ Space$ InKey$`). Any other identifier suffix is WB4001. Numeric literal suffixes `% & ! #` are allowed; `@` is WB1001.
- **P0-12 Case mapping and trimming.**
  - `UCase`/`LCase` map ASCII letters plus Latin-1 letters U+00E0–U+00FE ↔ U+00C0–U+00DE (excluding U+00F7/U+00D7). Everything else is unchanged. Full Unicode mapping is P4.
  - `Trim/LTrim/RTrim` remove U+0020 only.
- **P0-13 String comparison** is ordinal by UTF-16 code unit. `Replace` is case-sensitive and non-overlapping, left to right; an empty `find` returns `s`.
- **P0-14 Literal and implicit types.**
  - An integer literal is Integer if it fits i32, else Long. `&H/&O/&B` literals take the unsigned value of their digits.
  - Option Explicit Off: an undeclared name becomes a `Double` variable (local in procedures, global at top level).
- **P0-15 Implicit narrowing of constant expressions** is allowed when the value is representable (ints in range; Double → Single always). A non-constant narrowing gives WB2105.
- **P0-16 Arithmetic typing.**
  - Promotion lattice: Integer < Long < Single < Double; the result is the max (Long with Single → Single).
  - `\` and `Mod` return Integer when both operands are Integer, else Long. Float operands are rounded half-even with a range check (error 6).
  - `/` returns Single only when both operands are Single, else Double.
  - Bitwise ops on floats give WB2102.
  - Boolean mixes with integers only in `And/Or/Xor/Eqv/Imp/Not` (Boolean → -1/0).
  - Conditions accept Boolean or any numeric type.
- **P0-17 For loop.** The test is `step >= 0 ? i > end : i < end`, done before the body. The increment wraps (or raises error 6 under Option Checked). End and step are evaluated once.
- **P0-18 Function result variable.** Inside Function F, a bare `F` (no argument list) is the result variable, both as an assignment target and in expressions. `F(...)` with a list, even an empty one, is a call.
- **P0-19 `Static`.** The initializer must be constant (WB2112). It is initialized at program start.
- **P0-20 DATA.** Items are literal numbers (optionally signed) or quoted strings.
  - Numbers are stored as Double.
  - Reading a number into a String gives the source text as written.
  - Reading a string into a numeric variable raises error 13.
  - Reading past the end raises error 4.
- **P0-21 Input.**
  - The prompt is printed by the program: `Input "p"; v` prints `p? `, `Input "p", v` prints `p`, and `Input v` prints `? `.
  - The host echoes the delivered line plus `"\n"`.
  - Fields are separated by commas. A quoted field runs to its closing quote; unquoted fields are trimmed of spaces. Missing fields become ""/0; extra fields are ignored.
  - Numeric fields use the `Val` rules plus the assignment conversion.
  - `Line Input [prompt (;|,)] s` prints the prompt verbatim.
- **P0-22 Sleep, InKey, Timer.**
  - `Sleep ms` takes milliseconds. A negative value or no argument means "until key"; headless hosts return immediately and do not consume a key.
  - `InKey` is non-blocking and reads a key queue.
  - `Timer` is seconds since midnight. Headless it is virtual: it starts at 0 and advances only through `Sleep`.
- **P0-23 Randomize.** `Randomize` with no argument seeds from `Timer`. The program start seeds with 0.0.
  - `Rnd()` returns `u32 · 2^-32` (a Double).
  - `Rnd(x)`: `x < 0` reseeds with x, then draws; `x = 0` repeats the last value; `x > 0` draws.
- **P0-24 End and Stop.** `End [code]` exits through the host import `wb.end`, which never returns. `Stop` is a no-op in P1.
- **P0-25 Width.** `Width cols[, rows]` is in P1: cols ∈ {40, 80}, rows ∈ {25, 43, 50}. It clears the screen.
- **P0-26 Element limit.** Any array whose element count is above 16,777,216, or any string longer than 16,777,216 code units, raises error 7. The interpreter heap limit stops with `memory_limit`, not a BASIC error.
- **P0-27 Recursion limit.** Interpreter call depth > 10,000 raises error 28. JS maps V8 `RangeError` stack overflow to error 28 with stmt −1. Conformance never tests error 28.
- **P0-28 Extra stop reasons.** `output_limit` and `internal_error` are added to the spec §11 list.
- **P0-29 The conformance runner** is owned by Part E (package `internal/wasbas/conformance`) and uses the `compiler` facade from Part D.
- **P0-30 Statement ids** are dense and start at 0, in source order of executable statements. They are assigned by `lower`; rtlib functions contain no `StmtMark`.
- **P0-31 Raising helpers.** Every rtlib function that can raise takes a trailing `stmt i32` argument. User code passes the constant id of its current statement.
- **P0-32 Suspending imports.** Results always come through a fetch import (`wb.res_*`), even when the status is 0.
- **P0-33 Line breaks.** CRLF, LF and lone CR each end a line. `Offset` counts each terminator as one UTF-16 unit, matching CodeMirror.
- **P0-34 The `.screen` file** holds the final text grid. `.out` holds the stdout stream; `Cls`/`Locate` never affect `.out`.
- **P0-35 Testdata line endings.** `.gitattributes` gains `internal/wasbas/testdata/** text eol=lf`. Programs never print CR.
- **P0-36 No new Go module dependencies.** wazero is not added. Its WasmGC status is documented by reading the upstream docs (Part D).
- **P0-37 The Node harness runs in-process** with no V8 flags. It first asserts WasmGC support.
- **P0-38 CI.** `node scripts/test-wasbas.mjs` is added as a step in the `go-security` job of `.github/workflows/security-gates.yml` (Part D), which has both Go and Node 22.
- **P0-39 Import cycles.** Single-file P1 has none, so code WB4002 stays reserved. The extra `.bas` files of a project are ignored; only the entry file compiles.
- **P0-40 Overload resolution** is (1) an exact match, then (2) the most specific candidate applicable by widening. No P1 builtin set can be ambiguous; finding an ambiguity is WB9001. There are no user overloads in P1.

## 2. P1 scope, exit criteria, out of scope

**Language subset.**
- Default dialect only.
- Declarations: `Dim` (with inference, `Shared`), `Const`, `Static`, `Option Explicit [On|Off]`, `Option Checked [On|Off]`, `ReDim [Preserve]`, `Erase`, `Type … End Type` (nested TYPEs, fixed array fields).
- Types: Integer, Long, Single, Double, Boolean, String.
- Arrays: fixed with runtime bounds, dynamic, `ReDim Preserve` on any dimension, multi-dim row-major, `LBound/UBound`.
- Procedures: `Sub/Function` with ByVal/ByRef (copy-in/out), `Optional` with constant defaults, recursion, `Exit Sub/Function`, `Return`, assignment to the function name.
- Control: `If` (block and single-line), `Select Case` (values, `To` ranges, `Is` comparisons, `Case Else`; numbers and strings), `For/Next/Step`, `Do/Loop` (all five forms), `While/Wend`, `Exit For/Do/While/Select/Sub/Function`, `Continue For/Do/While`, `GoTo` to labels (`Name:` or a line number) within one procedure, `End [code]`, `Stop` (no-op).
- Assignment `=`, plus `+= -= *= /= \= ^= &=` and optional `Let`.
- `DATA/READ/RESTORE [label]`.
- The builtins of section 4.6.
- Runtime errors with QB numbers, reported at top level only.

**Exit criteria** (all must hold):
1. ≥ 150 conformance programs pass at L0, L1 and L2. L2 uses the IDE-Run profile with chaos suspension, seeds 1, 2, 3.
2. The same programs pass in Node for Debug, IDE-Run and Release, with stdout identical to the interpreter and to `.out`. IDE-Run additionally passes with chaos seeds 1–3.
3. Every emitted module validates, both with `wasm.Validate` and with `WebAssembly.validate`.
4. `yield_sleep.bas` (`Do: Print i: i += 1: Sleep 1: Loop`) and `yield_pure.bas` (an endless pure loop) both yield ≥ 3 times under IDE-Run and Debug in Node.
5. Every WB1xxx–WB4xxx code has a `testdata/sema` test; every WB5xxx code producible by the frontend has a Go test; parser golden tests exist.
6. Feature probes are recorded in `documentation/wasbas.md` § Internals: Node 22/24, Chrome, Firefox/Safari, and the wazero WasmGC status.
7. The Node number cross-check (≥ 20,000 values) passes.
8. `go test ./internal/wasbas/... -count=1` and `npm run test:wasbas` are green, and `go vet ./internal/wasbas/... ./cmd/wasbas-dev/...` is clean.

**Out of scope for P1:**
- Language: classes, interfaces, properties, operators, lambdas, collections, generics, `Try/Throw/Err`, modules/`Import`, the QB dialect, `GoSub`, `On … GoTo`, `On Error`, `Option Base`, named arguments, `ParamArray`, array literals, `Enum`, `For Each`, `Print Using`, fixed-length strings.
- Types: Byte, Short, UInteger, ULong, SByte, UShort.
- Platform: graphics, audio, input beyond the console, the optimizer beyond the minimal set, the IDE, HTTP routes, the runner page, exports, the agent tool, `dbg_hook`, frame accessors, wasm EH.
- Docs and i18n: locales, manuals.

## 3. File ownership

One owner per file. "Modify" marks an existing file. No other existing file is touched in P1.

| Path | Part | Responsibility |
|---|---|---|
| `.gitattributes` (modify: append 2 lines) | A | `# WasBas test data is compared byte for byte.` / `internal/wasbas/testdata/** text eol=lf` |
| `internal/wasbas/source/source.go`, `source_test.go` | A | FileSet, File, Pos/Span, UTF-16 positions |
| `internal/wasbas/diag/diag.go` | A | Diagnostic, Severity, New, Format, Sort, HasErrors, JSON |
| `internal/wasbas/diag/catalog.go` | A | The catalog (section 4.2), verbatim |
| `internal/wasbas/diag/runtime.go` | A | RuntimeMessage table |
| `internal/wasbas/diag/diag_test.go`, `catalog_test.go` | A | Tests |
| `internal/wasbas/lexer/token.go`, `lexer.go`, `number.go`, `lexer_test.go` | A | Tokens, keywords, literals, comments, continuation, metacommands |
| `internal/wasbas/ast/ast.go`, `stmt.go`, `expr.go`, `walk.go`, `print.go`, `ast_test.go` | A | Nodes (section 4.3), Inspect, Fprint |
| `internal/wasbas/parser/parser.go`, `expr.go`, `stmt.go`, `decl.go`, `control.go`, `parser_test.go`, `golden_test.go` | A | Recursive descent and Pratt parser, recovery, depth limits |
| `internal/wasbas/types/types.go`, `const.go`, `types_test.go`, `const_test.go` | A | Type model, promotion and widening, ConstValue folding |
| `internal/wasbas/builtins/builtins.go`, `strings.go`, `math.go`, `console.go`, `arrays.go`, `builtins_test.go` | A | Registry (section 4.6) |
| `internal/wasbas/sema/sema.go`, `symbols.go`, `info.go`, `decls.go`, `expr.go`, `convert.go`, `calls.go`, `stmts.go`, `flow.go`, `index.go`, `sema_test.go`, `expect_test.go`, `coverage_test.go` | A | Checker, Result, Info, Program, Index |
| `internal/wasbas/project/project.go`, `manifest.go`, `project_test.go` | A | Project, Manifest, Load |
| `internal/wasbas/testdata/parse/*.bas`, `*.ast` | A | Parser goldens |
| `internal/wasbas/testdata/sema/*.bas` | A | `' expect:` tests |
| `internal/wasbas/ir/types.go`, `module.go`, `builder.go`, `ops.go`, `print.go`, `verify.go`, `dom.go`, `ir_test.go`, `print_test.go`, `verify_test.go` | B | IR (section 4.8) |
| `internal/wasbas/host/registry.go`, `machine.go`, `screen.go`, `host_test.go`, `screen_test.go` | B | Import registry (section 4.7), Go host state and stubs, screen model |
| `internal/wasbas/numfmt/numfmt.go`, `numfmt_test.go` | B | FormatDouble, FormatSingle, ParseVal (section 6.6) |
| `internal/wasbas/rtlib/rtlib.go`, `strings.go`, `strconv.go`, `numbers.go`, `rng.go`, `data.go`, `input.go`, `arrays.go`, `rtlib_test.go` | B | rtlib functions built with the IR builder |
| `internal/wasbas/lower/lower.go`, `ssa.go`, `expr.go`, `stmt.go`, `control.go`, `calls.go`, `arrays.go`, `structs.go`, `io.go`, `lower_test.go`, `golden_test.go`, `bindings_test.go` | B | AST → IR L0 |
| `internal/wasbas/opt/opt.go`, `constfold.go`, `copyprop.go`, `dce.go`, `cfg.go`, `opt_test.go` | B | L0 → L1 |
| `internal/wasbas/interp/interp.go`, `compile.go`, `exec.go`, `heap.go`, `hostcall.go`, `l2.go`, `interp_test.go`, `l2_test.go`, `bench_test.go` | B | Register-machine interpreter and L2 driver |
| `internal/wasbas/testdata/ir/*.bas`, `*.l0.ir`, `*.l1.ir` | B | IR goldens |
| `internal/wasbas/wasm/types.go`, `module.go`, `leb.go`, `encode.go`, `instr.go`, `decode.go`, `validate.go`, `validate_func.go`, `wasm_test.go`, `validate_test.go` | C | Encoder, decoder, validator |
| `internal/wasbas/resume/resume.go`, `callgraph.go`, `fuel.go`, `liveness.go`, `frames.go`, `rewrite.go`, `resume_test.go`, `chaos_test.go` | C | L1/L0 → L2 |
| `internal/wasbas/codegen/codegen.go`, `types.go`, `imports.go`, `runtime.go`, `select.go`, `locals.go`, `structure.go`, `irreducible.go`, `resumable.go`, `debugmap.go`, `codegen_test.go`, `structure_test.go`, `debugmap_test.go` | C | L2 → wasm, debug map |
| `internal/wasbas/testdata/l2/*.bas`, `*.l2.ir` | C | L2 goldens |
| `internal/wasbas/compiler/compiler.go`, `compiler_test.go` | D | Facade |
| `cmd/wasbas-dev/main.go`, `check.go`, `build.go`, `suite.go`, `numcorpus.go`, `main_test.go` | D | Dev CLI |
| `ui/js/wasbas/runtime/core.js`, `console.js` | D | Runtime (classic scripts, DOM-free) |
| `scripts/wasbas/node-host.mjs`, `scripts/wasbas/test-runtime-unit.mjs`, `scripts/test-wasbas.mjs` | D | Node host, unit test, harness |
| `scripts/wasbas/feature-probes.json`, `feature-probe.mjs`, `feature-probe.html` | D | Feature probes |
| `package.json` (modify: add 1 script line) | D | `"test:wasbas": "node scripts/test-wasbas.mjs"` |
| `documentation/wasbas.md` (new) | D | § Internals only |
| `.github/workflows/security-gates.yml` (modify: 1 step) | D | WasBas harness step in `go-security` |
| `internal/wasbas/conformance/conformance.go`, `conformance_test.go`, `run_test.go`, `coverage_test.go` | E | Case loader, comparison, full runner |
| `internal/wasbas/testdata/conformance/*.bas`, `*.out`, `*.in`, `*.screen` | E | Corpus |

`.gitignore` is unchanged (build-suite output goes to OS temp dirs). Nothing is embedded with `go:embed`. No go.mod change.

**Import DAG** (lower may not import higher):
- `source`
- `diag` → source
- `lexer` → source, diag
- `ast` → source
- `types` → source
- `builtins` → types
- `parser` → lexer, ast, diag, source
- `project` → diag, source
- `sema` → ast, types, builtins, diag, source, parser, project
- `ir` → (stdlib)
- `numfmt` → (stdlib)
- `host` → ir, numfmt
- `rtlib` → ir, host
- `lower` → sema, ast, types, builtins, ir, host, rtlib, diag
- `opt` → ir
- `interp` → ir, host
- `resume` → ir, host
- `wasm` → (stdlib)
- `codegen` → ir, host, wasm
- `compiler` → project, sema, lower, opt, resume, codegen, wasm, ir, diag, source
- `conformance` → (stdlib); its tests also import compiler, interp, ir, wasm, project, builtins
- `cmd/wasbas-dev` → compiler, interp, ir, sema, parser, lexer, ast, project, conformance, numfmt, diag

---

## 4. Frozen Go API

Every declaration below is exact: names, field names, types, signatures and constant values. Doc comments state semantics. Bodies are left to the owning part.

### 4.1 `source` (A)

```go
package source

// FileSet holds the files of one compilation. File IDs are indices into Files.
type FileSet struct{ Files []*File }

func NewFileSet() *FileSet
// Add appends a file. path is project-relative with forward slashes ("main.bas", "src/main.bas").
func (fs *FileSet) Add(path, text string) *File
func (fs *FileSet) File(id int) *File // nil if out of range
func (fs *FileSet) Path(id int) string // "" if out of range

// File is one source file. Text is the original UTF-8 text (line endings preserved).
type File struct {
	ID   int
	Path string
	Text string
	// unexported line tables
}

// PosAt converts a UTF-8 byte offset in Text to a Pos.
func (f *File) PosAt(byteOffset int) Pos
// SpanAt converts a byte range [start, end) to a Span.
func (f *File) SpanAt(start, end int) Span
// LineText returns line n (1-based) without its terminator; "" if out of range.
func (f *File) LineText(n int) string
func (f *File) LineCount() int

// Pos is a source position. Line and Col are 1-based; Col and Offset count UTF-16 code units.
// CRLF, LF and lone CR each end a line, and each terminator counts as ONE unit in Offset.
// The zero Pos (Line == 0) means "no position".
type Pos struct {
	File   int
	Offset int
	Line   int
	Col    int
}

func (p Pos) IsValid() bool { return p.Line > 0 }

// Span is [Start, End), End exclusive.
type Span struct{ Start, End Pos }

func (s Span) IsValid() bool { return s.Start.Line > 0 }
```

### 4.2 `diag` (A): types, catalog and runtime messages

```go
package diag

type Severity int

const (
	Error   Severity = 1
	Warning Severity = 2
	Info    Severity = 3
	Hint    Severity = 4
)

func (s Severity) String() string // "error", "warning", "info", "hint"

type Code string

type Diagnostic struct {
	Code     Code
	Severity Severity
	Span     source.Span // zero Span = no location
	Message  string      // template rendered with Args
	Args     map[string]string
	Related  []Related
	Fixes    []Fix
}
type Related struct {
	Span    source.Span
	Message string
}
type Fix struct {
	Title string
	Edits []Edit
}
type Edit struct {
	Span source.Span
	Text string
}

type Entry struct {
	Code     Code
	Severity Severity
	Template string   // English, placeholders {name}
	Args     []string // placeholder names in order of first appearance
}

var Catalog []Entry // catalog.go, exactly the table below, in this order

func Lookup(code Code) (Entry, bool)

// New builds a diagnostic from the catalog. kv are name/value pairs ("from", "String", "to", "Integer").
// It panics on an unknown code or a missing/extra arg name (programming error).
func New(code Code, span source.Span, kv ...string) Diagnostic
func HasErrors(ds []Diagnostic) bool
// Sort orders by file, line, col, then code.
func Sort(ds []Diagnostic)
// Format renders "<path>:<line>:<col>: <severity> <code>: <message>". Without a location: "<severity> <code>: <message>".
func Format(fs *source.FileSet, d Diagnostic) string

type JSONPos struct {
	Line int `json:"line"`
	Col  int `json:"col"`
}
type JSONRange struct {
	Start JSONPos `json:"start"`
	End   JSONPos `json:"end"`
}
type JSONRelated struct {
	File    string    `json:"file"`
	Range   JSONRange `json:"range"`
	Message string    `json:"message"`
}
type JSONEdit struct {
	Range JSONRange `json:"range"`
	Text  string    `json:"text"`
}
type JSONFix struct {
	Title string     `json:"title"`
	Edits []JSONEdit `json:"edits"`
}
type JSONDiagnostic struct {
	Code     string            `json:"code"`
	Severity string            `json:"severity"`
	File     string            `json:"file"`
	Range    JSONRange         `json:"range"`
	Message  string            `json:"message"`
	Args     map[string]string `json:"args"`              // never null: {} when empty
	Related  []JSONRelated     `json:"related,omitempty"`
	Fixes    []JSONFix         `json:"fixes,omitempty"`
}

// ToJSON: no location → file "" and range 1:1-1:1.
func ToJSON(fs *source.FileSet, d Diagnostic) JSONDiagnostic
func RangeJSON(s source.Span) JSONRange

// RuntimeMessage returns the English text of a runtime error number; unknown → "Runtime error <n>".
func RuntimeMessage(number int) string
```

**Catalog** (`E` = error, `W` = warning). The templates are verbatim.

| Code | Sev | Template |
|---|---|---|
| WB1001 | E | `Invalid character '{char}'` |
| WB1002 | E | `Unterminated string literal` |
| WB1003 | E | `Malformed number literal '{text}'` |
| WB1004 | E | `Number literal '{text}' does not fit in {type}` |
| WB1005 | E | `Unterminated block comment` |
| WB1006 | E | `Unknown metacommand '{name}'` |
| WB1007 | E | `The line continuation '_' must be the last character on the line` |
| WB1010 | E | `Expected {expected}, found {found}` |
| WB1011 | E | `{found} cannot start a statement` |
| WB1012 | E | `Expected end of statement, found {found}` |
| WB1013 | E | `'{opener}' is missing its '{closer}'` |
| WB1014 | E | `'{closer}' has no matching '{opener}'` |
| WB1015 | E | `'Next {found}' does not match 'For {expected}'` |
| WB1016 | E | `A Do loop cannot have a condition at both Do and Loop` |
| WB1017 | E | `'Case Else' must be the last Case` |
| WB1018 | E | `'{clause}' cannot follow 'Else'` |
| WB1019 | E | `'{kind}' is not allowed inside a procedure` |
| WB1020 | E | `'Exit {kind}' is not inside a {kind} block` |
| WB1021 | E | `'Continue {kind}' is not inside a {kind} loop` |
| WB1022 | E | `'Return' in a Sub cannot have a value` |
| WB1023 | E | `'Return' in a Function needs a value` |
| WB1024 | E | `'Return' is only allowed inside a Sub or Function` |
| WB1025 | E | `Unknown option '{name}'` |
| WB1026 | E | `Option statements must come before all other statements` |
| WB1027 | E | `'{kind}' cannot be used in a single-line If` |
| WB1028 | E | `'Case' is only allowed inside 'Select Case'` |
| WB1029 | E | `TYPE field '{name}' needs 'As <type>'` |
| WB2001 | E | `'{name}' is not declared` |
| WB2002 | E | `'{name}' is already declared in this scope` |
| WB2003 | E | `'{name}' cannot be assigned` |
| WB2004 | E | `'{name}' is not a Sub or Function` |
| WB2005 | E | `Sub '{name}' does not return a value` |
| WB2006 | E | `Unknown type '{name}'` |
| WB2007 | E | `Label '{name}' is not defined` |
| WB2008 | E | `Label '{name}' is already defined` |
| WB2009 | E | `'{name}' needs a type: add 'As <type>' or an initializer` |
| WB2010 | E | `'{name}' expects {expected} argument(s) but got {got}` |
| WB2011 | E | `No overload of '{name}' accepts ({args})` |
| WB2012 | E | `Parameter '{name}' must be Optional because an earlier parameter is Optional` |
| WB2013 | E | `Optional parameter '{name}' needs a constant default value` |
| WB2014 | E | `{what} needs a variable, array element or field` |
| WB2015 | E | `ByRef argument for '{param}' must have type {to}, found {from}` |
| WB2016 | E | `'Static' is only allowed inside a Sub or Function` |
| WB2101 | E | `Type mismatch: cannot convert {from} to {to}` |
| WB2102 | E | `Operator '{op}' is not defined for {left} and {right}` |
| WB2103 | E | `Operator '{op}' is not defined for {type}` |
| WB2104 | E | `Type mismatch: cannot assign {from} to {to}` |
| WB2105 | E | `Converting {from} to {to} may lose data; use {fn}` |
| WB2106 | E | `A condition must be Boolean or numeric, found {type}` |
| WB2107 | E | `'{name}' is not an array` |
| WB2108 | E | `'{name}' has {expected} dimension(s) but {got} subscript(s) were given` |
| WB2109 | E | `Array bounds of TYPE field '{name}' must be constant` |
| WB2110 | E | `TYPE '{type}' has no field '{field}'` |
| WB2111 | E | `'.' needs a TYPE value, found {type}` |
| WB2112 | E | `A constant expression is required` |
| WB2113 | E | `Constant value does not fit in {type}` |
| WB2114 | E | `Division by zero in a constant expression` |
| WB2115 | E | `The For loop variable must be a numeric variable` |
| WB2116 | E | `'{name}' has fixed bounds and cannot be ReDim'd` |
| WB2117 | E | `ReDim cannot change the number of dimensions of '{name}' from {from} to {to}` |
| WB2118 | E | `TYPE '{name}' cannot contain itself` |
| WB3001 | W | `Variable '{name}' is declared but never used` |
| WB3002 | W | `Unreachable code` |
| WB3003 | W | `Function '{name}' does not return a value on all code paths` |
| WB3101 | W | `Implicit conversion from {from} to {to} rounds to the nearest even integer` |
| WB3204 | W | `'{name}' is passed ByRef to '{proc}' and is also used there or passed twice; copy-in/copy-out may differ from QBasic` |
| WB4001 | E | `'{feature}' is not supported in this version of WasBas` |
| WB5001 | E | `Blocks are nested deeper than {limit}` |
| WB5002 | E | `Expression is nested deeper than {limit}` |
| WB5003 | E | `Source is larger than {limit} bytes` |
| WB5004 | E | `Line {line} is longer than {limit} characters` |
| WB5005 | E | `The project has more than {limit} files` |
| WB5006 | E | `Compilation took longer than {limit} ms` |
| WB5007 | E | `The compiled program is larger than {limit} bytes` |
| WB6002 | E | `wasbas.json is invalid: {detail}` |
| WB6003 | W | `wasbas.json: unknown field '{field}'` |
| WB6004 | E | `Entry file '{path}' was not found` |
| WB9001 | E | `Internal compiler error: {detail}. Please report this bug.` |
| WB9002 | E | `Internal compiler error: IR verification failed after {pass}: {detail}. Please report this bug.` |
| WB9003 | E | `Internal compiler error: wasm validation failed: {detail}. Please report this bug.` |

**Limits:**
- Block depth 256 (WB5001) and expression depth 512 (WB5002): parser.
- 2 MiB total source (WB5003), 10,000 chars per line (WB5004), 200 files (WB5005): `sema.CheckProject`.
- 5,000 ms deadline (WB5006) and 32 MiB wasm (WB5007): `compiler`.

**Emitters:** WB1xxx by lexer/parser, WB2/3/4 by sema (the parser may emit WB4001 for unsupported syntax), WB6xxx by `sema.CheckProject`, WB9001 by any stage, WB9002 by `compiler` (verifier), WB9003 by `compiler` (validator).

**RuntimeMessage** (identical table in `core.js`):

| Number | Message |
|---|---|
| 3 | `Return without GoSub` |
| 4 | `Out of DATA` |
| 5 | `Illegal function call` |
| 6 | `Overflow` |
| 7 | `Out of memory` |
| 9 | `Subscript out of range` |
| 11 | `Division by zero` |
| 13 | `Type mismatch` |
| 28 | `Out of stack space` |
| 52 | `Bad file name or number` |
| 53 | `File not found` |
| 62 | `Input past end of file` |
| 91 | `Object variable not set` |

P1 raises 4, 5, 6, 7, 9, 11, 13 and 28.

### 4.3 `lexer`, `ast`, `parser` (A)

```go
package lexer

type Kind uint16 // full list internal to Part A; String() gives "IDENT", "INT", "FLOAT", "STRING", "NEWLINE", keyword names in upper case, operator spellings…

func (k Kind) String() string

type Token struct {
	Kind   Kind
	Span   source.Span
	Text   string // source text (strings: decoded value)
	Suffix byte   // 0 or '%','&','!','#','$'
}

func Tokenize(f *source.File) ([]Token, []diag.Diagnostic)
// FormatTokens: one line per token "<line>:<col> <KIND> <text quoted with %q>".
func FormatTokens(toks []Token) string
```

```go
package parser

// ParseFile parses one file. It always returns a non-nil *ast.File (with BadStmt/BadExpr nodes on errors).
func ParseFile(f *source.File) (*ast.File, []diag.Diagnostic)
```

```go
package ast

type Node interface{ Span() source.Span }
type Expr interface {
	Node
	exprNode()
}
type Stmt interface {
	Node
	stmtNode()
}

// Base is embedded in every node.
type Base struct{ S source.Span }

func (b *Base) Span() source.Span { return b.S }

type File struct {
	Base
	Source *source.File
	Body   []Stmt // top level in source order, including *ProcDecl and *TypeDecl
}

// ---- expressions ----
type Ident struct {
	Base
	Name   string // as written, without suffix
	Suffix byte   // 0 or '$' (P1)
}
type IntLit struct {
	Base
	Value  uint64 // magnitude (decimal, &H, &O, &B; '_' removed); a minus sign is a UnaryExpr
	Suffix byte   // 0, '%', '&', '!', '#'
	Text   string
}
type FloatLit struct {
	Base
	Value  float64 // correctly rounded float64 of the text ('D' exponent = 'E')
	Suffix byte    // 0, '!', '#'
	Text   string
}
type StringLit struct {
	Base
	Value string // "" escapes decoded
}
type BoolLit struct {
	Base
	Value bool
}
type ParenExpr struct {
	Base
	X Expr
}
type UnaryExpr struct {
	Base
	Op UnaryOp
	X  Expr
}
type BinaryExpr struct {
	Base
	Op     BinaryOp
	X, Y   Expr
	OpSpan source.Span
}
// CallExpr is f(args) or a(subscripts); sema decides. Args entries may be nil (omitted).
type CallExpr struct {
	Base
	Fun  Expr // *Ident or *SelectorExpr
	Args []Expr
}
type SelectorExpr struct {
	Base
	X   Expr
	Sel *Ident
}
type BadExpr struct{ Base }

type UnaryOp uint8

const (
	UnaryNeg UnaryOp = iota + 1
	UnaryPlus
	UnaryNot
)

type BinaryOp uint8

const (
	BinAdd BinaryOp = iota + 1
	BinSub
	BinMul
	BinDiv    // /
	BinIntDiv // \
	BinMod
	BinPow
	BinConcat // &
	BinEq
	BinNe
	BinLt
	BinLe
	BinGt
	BinGe
	BinAnd
	BinOr
	BinXor
	BinEqv
	BinImp
	BinAndAlso
	BinOrElse
)

// Precedence, high → low (all binary ops left-associative):
// ^ ; unary - + ; * / ; \ ; Mod ; + - ; & ; = <> < <= > >= ; Not (unary) ; And AndAlso ; Or OrElse ; Xor ; Eqv ; Imp

// ---- declarations ----
type TypeRef struct {
	Base
	Name *Ident
}
type Bound struct {
	Base
	Lower Expr // nil = 0
	Upper Expr
}
type DimStmt struct {
	Base
	Static bool
	Shared bool
	Vars   []*DimVar
}
// DimVar: scalar: Dims nil, Dynamic false, Rank 0. "a(10)" / "m(1 To 3, 4)": Dims set, Rank = len(Dims).
// "a()" / "m(,)": Dims nil, Dynamic true, Rank = commas+1.
// The parser copies a later "As T" to preceding vars that have neither As nor Init (FreeBASIC rule); the TypeRef pointer is shared.
type DimVar struct {
	Base
	Name    *Ident
	Dims    []*Bound
	Dynamic bool
	Rank    int
	Type    *TypeRef // nil = infer from Init
	Init    Expr
}
type ConstStmt struct {
	Base
	Items []*ConstItem
}
type ConstItem struct {
	Base
	Name  *Ident
	Type  *TypeRef
	Value Expr
}
type ReDimStmt struct {
	Base
	Preserve bool
	Items    []*ReDimItem
}
type ReDimItem struct {
	Base
	Name *Ident
	Dims []*Bound
	Type *TypeRef
}
type EraseStmt struct {
	Base
	Names []*Ident
}
type OptionStmt struct {
	Base
	Name string // "explicit" | "checked" (lower case)
	On   bool
}
type TypeDecl struct {
	Base
	Name   *Ident
	Fields []*FieldDecl
}
type FieldDecl struct {
	Base
	Name *Ident
	Dims []*Bound
	Type *TypeRef
}
type ProcDecl struct {
	Base
	Function   bool
	Name       *Ident
	Params     []*Param
	Result     *TypeRef // Function only; nil → WB2009 for the function name
	Body       []Stmt
	HeaderSpan source.Span
	EndSpan    source.Span
}
type ParamMode uint8

const (
	ModeDefault ParamMode = iota // default = ByVal in P1
	ModeByVal
	ModeByRef
)

type Param struct {
	Base
	Mode     ParamMode
	Optional bool
	Name     *Ident
	Array    bool // "a()" / "m(,)"
	Rank     int  // arrays only
	Type     *TypeRef
	Default  Expr
}

// ---- statements ----
type AssignOp uint8

const (
	Assign AssignOp = iota + 1
	AssignAdd
	AssignSub
	AssignMul
	AssignDiv
	AssignIntDiv
	AssignPow
	AssignConcat
)

type AssignStmt struct {
	Base
	Target Expr
	Op     AssignOp
	Value  Expr
}
type CallStmt struct {
	Base
	Name     *Ident
	Args     []Expr // nil entries = omitted ("Locate , 5")
	Explicit bool   // "Call Foo(...)"
}
type PrintStmt struct {
	Base
	Items []*PrintItem
}                                                                          // "?" is an alias of Print
type PrintItem struct {
	Base
	Value Expr // nil for an empty item between separators
	Sep   byte // ';', ',' or 0 (no separator after this item)
}
type InputStmt struct {
	Base
	Prompt    Expr // nil or a String expression
	PromptSep byte // ';' or ','; 0 when Prompt is nil
	Targets   []Expr
}
type LineInputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Target    Expr
}
type IfStmt struct {
	Base
	Cond       Expr
	Then       []Stmt
	ElseIfs    []*ElseIfClause
	Else       []Stmt
	HasElse    bool
	SingleLine bool
}
type ElseIfClause struct {
	Base
	Cond Expr
	Body []Stmt
}
type SelectStmt struct {
	Base
	Subject Expr
	Cases   []*CaseClause
}
type CaseClause struct {
	Base
	Else  bool
	Items []*CaseItem
	Body  []Stmt
}
type CaseKind uint8

const (
	CaseValue CaseKind = iota + 1
	CaseRange
	CaseIs
)

type CaseItem struct {
	Base
	Kind CaseKind
	Op   BinaryOp // CaseIs: BinEq..BinGe
	X    Expr
	Y    Expr // CaseRange upper bound
}
type ForStmt struct {
	Base
	Var             *Ident
	Start, End, Step Expr // Step nil = 1
	Body            []Stmt
	NextVar         *Ident
}
type DoTest uint8

const (
	DoNone DoTest = iota
	DoPre
	DoPost
)

type DoStmt struct {
	Base
	Test  DoTest
	Until bool
	Cond  Expr
	Body  []Stmt
}
type WhileStmt struct {
	Base
	Cond Expr
	Body []Stmt
}
type BlockKind uint8

const (
	BlockFor BlockKind = iota + 1
	BlockDo
	BlockWhile
	BlockSub
	BlockFunction
	BlockSelect
)

type ExitStmt struct {
	Base
	Kind BlockKind
}
type ContinueStmt struct {
	Base
	Kind BlockKind // For, Do, While only
}
type ReturnStmt struct {
	Base
	Value Expr
}
type GoToStmt struct {
	Base
	Label *Ident // numeric labels: Name is the digits
}
type LabelStmt struct {
	Base
	Name   string
	Number bool
}
type EndStmt struct {
	Base
	Code Expr
}
type StopStmt struct{ Base }
type DataStmt struct {
	Base
	Items []*DataItem
}
type DataItem struct {
	Base
	String bool
	Text   string // string: decoded value; number: source text incl. sign
}
type ReadStmt struct {
	Base
	Targets []Expr
}
type RestoreStmt struct {
	Base
	Label *Ident // nil = first DATA item
}
type BadStmt struct{ Base }

// Inspect visits n and its children depth-first in source order; f returning false skips children.
func Inspect(n Node, f func(Node) bool)
// Fprint writes the golden ".ast" form (section 8.3).
func Fprint(w io.Writer, f *File) error
```

Every node type above implements `exprNode()` or `stmtNode()` as its category says. `DimVar`, `Bound`, `TypeRef`, `ConstItem`, `ReDimItem`, `FieldDecl`, `Param`, `PrintItem`, `ElseIfClause`, `CaseClause`, `CaseItem` and `DataItem` implement only `Node`.

### 4.4 `types` (A)

```go
package types

type Kind uint8

const (
	Invalid Kind = iota
	Void
	Integer
	Long
	Single
	Double
	Boolean
	String
	Array
	Struct
	Proc
)

type Type interface {
	Kind() Kind
	String() string // "Integer", "String", "Integer()", "Double(,)", "Point", "Function(Integer, String) As Long"
}

type Basic struct{ /* unexported */ }

func (b *Basic) Kind() Kind
func (b *Basic) String() string

var TInvalid, TVoid, TInteger, TLong, TSingle, TDouble, TBoolean, TString *Basic

type ArrayType struct {
	Elem Type
	Rank int
}

func (a *ArrayType) Kind() Kind
func (a *ArrayType) String() string
// NewArray interns: identical (elem, rank) give the same pointer.
func NewArray(elem Type, rank int) *ArrayType

// StructType is a TYPE. (Named StructType, not Struct: the Kind constant Struct
// already uses that identifier, like Array / ArrayType.)
type StructType struct {
	Name   string // declared spelling
	Fields []*Field
	Decl   source.Span
	Index  int // position in sema.Program.Types
}

func (s *StructType) Kind() Kind // returns Struct
func (s *StructType) String() string
func (s *StructType) Field(name string) *Field // case-insensitive; nil if absent

type Field struct {
	Name  string
	Type  Type // *ArrayType for array fields
	Index int
	Decl  source.Span
	Dims  []Dim // fixed array fields: constant bounds per dimension
}
type Dim struct{ Lower, Upper int64 }

type Param struct {
	Name     string
	Type     Type // *ArrayType for array params
	ByRef    bool // effective (ModeDefault → false in P1)
	Optional bool
	Default  *ConstValue // non-nil iff Optional
	Array    bool
}
type Signature struct {
	Params []*Param
	Result Type // TVoid for Subs
}

func (s *Signature) Kind() Kind
func (s *Signature) String() string

// ConstValue is a typed constant with exact runtime semantics:
// Integer/Long/Boolean in I (Integer sign-extended, Boolean -1/0), Single (a float32 value) and Double in F, String in S.
type ConstValue struct {
	Type Type
	I    int64
	F    float64
	S    string
}

func Identical(a, b Type) bool
func IsNumeric(t Type) bool // Integer, Long, Single, Double
func IsInteger(t Type) bool // Integer, Long
func IsFloat(t Type) bool   // Single, Double
// Widens: implicit widening (Integer→Long/Single/Double, Long→Single/Double, Single→Double) or identical.
func Widens(from, to Type) bool
// Promote: arithmetic result type (lattice Integer < Long < Single < Double; max). nil if not numeric.
func Promote(a, b Type) Type
// Primitive: case-insensitive "integer", "long", "single", "double", "boolean", "string"; nil otherwise.
func Primitive(name string) Type
```

### 4.5 `sema` and `project` (A)

```go
package project

const ManifestName = "wasbas.json"

type File struct {
	Path string // project-relative, forward slashes
	Text string
}
type Manifest struct {
	Entry   string          `json:"entry,omitempty"`
	Dialect string          `json:"dialect,omitempty"` // "" | "default"; "qb" → WB4001 "QB dialect"
	Options ManifestOptions `json:"options"`
}
type ManifestOptions struct {
	Checked  bool  `json:"checked,omitempty"`
	Explicit *bool `json:"explicit,omitempty"` // nil = true
}
type Project struct {
	Files        []File // .bas files sorted by Path, plus wasbas.json if present
	Manifest     Manifest
	ManifestText string // "" if absent
	Entry        string // resolved: manifest entry, else "src/main.bas", else "main.bas", else the only .bas file; "" if none
}

// Single builds a one-file project: Files = [{Path: path, Text: text}], Entry = path.
func Single(path, text string) *Project
// FromFiles builds a project from in-memory files (may include "wasbas.json"). Invalid JSON leaves Manifest zero; sema reports WB6002.
func FromFiles(files []File) *Project
// Load reads a .bas file (→ Single(filepath.Base(path), text)) or a directory (every *.bas below it + wasbas.json). Errors are I/O only.
func Load(path string) (*Project, error)
```

```go
package sema

type Options struct {
	Explicit bool // default true
	Checked  bool // default false
}

func DefaultOptions() Options

type Result struct {
	FileSet *source.FileSet
	Files   []*ast.File // P1: exactly one (the entry file)
	Info    *Info
	Program *Program // non-nil; only valid for lowering when !HasErrors()
	Index   *Index
	Diags   []diag.Diagnostic // sorted
}

func (r *Result) HasErrors() bool

// CheckSource = CheckProject(project.Single(path, text)) with opts overriding manifest options.
func CheckSource(path, text string, opts Options) *Result
// CheckProject: limits (WB5003-5005), manifest (WB6002-6004), parse entry, check. Never nil.
func CheckProject(p *project.Project) *Result
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result

type Info struct {
	Types   map[ast.Expr]types.Type       // natural type of every well-typed expression
	Convert map[ast.Expr]types.Type       // implicit conversion target applied after evaluating the expression (absent = none)
	Consts  map[ast.Expr]types.ConstValue // value of every constant expression, in its natural type (before Convert)
	Uses    map[*ast.Ident]*Symbol        // every resolved identifier use (vars, consts, procs, types in TypeRef, labels, For/Next vars, Restore labels)
	Defs    map[*ast.Ident]*Symbol        // declaring identifiers
	Calls   map[ast.Node]*Call            // keys: *ast.CallExpr, *ast.CallStmt, *ast.Ident (paren-less function call)
	Indexes map[*ast.CallExpr]*IndexInfo  // CallExpr that are array element accesses
	Fields  map[*ast.SelectorExpr]*types.Field
	Labels  map[*ast.Ident]*ast.LabelStmt // GoTo/Restore label → target
	Results map[*ast.Ident]*Proc          // identifiers denoting a function result variable
}

type CallKind uint8

const (
	CallUser CallKind = iota + 1
	CallBuiltin
)

type Call struct {
	Kind     CallKind
	Proc     *Proc               // CallUser
	Builtin  *builtins.Builtin   // CallBuiltin
	Overload *builtins.Overload  // CallBuiltin
	Args     []ast.Expr          // one per parameter in order; nil where omitted
	Defaults []*types.ConstValue // same length; non-nil exactly where Args[i] is nil
	ByRefOut []bool              // CallUser: copy-out applies (ByRef, non-TYPE param, lvalue argument)
	Result   types.Type          // TVoid for Subs
}
type IndexInfo struct {
	Array      *types.ArrayType
	Subscripts []ast.Expr // each with Convert → Integer where needed
}

type SymbolKind uint8

const (
	SymVar SymbolKind = iota + 1
	SymConst
	SymParam
	SymResult
	SymProc
	SymType
	SymLabel
	SymBuiltin
)

type Storage uint8

const (
	StorageNone Storage = iota
	StorageGlobal
	StorageStatic
	StorageLocal
	StorageParam
)

type Symbol struct {
	ID         int
	Kind       SymbolKind
	Name       string     // declared spelling
	Type       types.Type // vars/params/consts/result; SymProc: *types.Signature; SymType: *types.StructType
	Storage    Storage
	Dynamic    bool        // arrays declared "()" and array params
	Decl       source.Span // declaring identifier; zero for builtins and implicit vars
	Scope      source.Span // visibility region
	Proc       *Proc       // owner (locals/params/statics/result); SymProc: itself; nil for globals
	Const      *types.ConstValue // SymConst; Static initializer (nil = default)
	Param      *types.Param      // SymParam
	ParamIndex int
	Builtin    *builtins.Builtin
	Label      *ast.LabelStmt
	Written    bool // assigned, ReDim'd, Read/Input target or passed ByRef after declaration
	Used       bool // read anywhere
}

type Program struct {
	Symbols    []*Symbol // Symbols[i].ID == i
	Globals    []*Symbol // StorageGlobal, declaration order
	Statics    []*Symbol // StorageStatic, declaration order
	Types      []*types.StructType // dependency order
	Procs      []*Proc   // user procedures, source order
	Main       *Proc
	Data       []DataItem
	DataLabels map[*ast.LabelStmt]int // first DATA index at/after the label (len(Data) if none)
	Options    Options // effective
}
type Proc struct {
	Sym    *Symbol // nil for Main
	Decl   *ast.ProcDecl // nil for Main
	Name   string // "" for Main
	Sig    *types.Signature
	Params []*Symbol
	Result *Symbol   // Functions only
	Locals []*Symbol // StorageLocal in declaration order (block-scoped included)
	Body   []ast.Stmt // Main: top-level statements except *ProcDecl and *TypeDecl
	Labels map[string]*ast.LabelStmt // case-folded name → label
}
type DataItem struct {
	Span   source.Span
	String bool
	Text   string
	Num    float64 // numbers: strconv.ParseFloat(Text, 64)
}

type Index struct {
	Decls []IndexDecl
	Refs  []IndexRef
}
type IndexDecl struct {
	ID        int
	Name      string
	Kind      string // "variable","constant","parameter","sub","function","type","field","label"
	Type      string // types.Type.String(); "" for labels
	Span      source.Span
	Scope     source.Span
	Container int // IndexDecl.ID of the enclosing procedure or TYPE; -1 at top level
	Doc       string // text of ''' doc comments directly above (P1 may be "")
}
type IndexRef struct {
	Decl int
	Span source.Span
}
type IndexJSON struct {
	Decls []IndexDeclJSON `json:"decls"`
	Refs  []IndexRefJSON  `json:"refs"`
}
type IndexDeclJSON struct {
	ID        int            `json:"id"`
	Name      string         `json:"name"`
	Kind      string         `json:"kind"`
	Type      string         `json:"type"`
	File      string         `json:"file"`
	Range     diag.JSONRange `json:"range"`
	Scope     diag.JSONRange `json:"scope"`
	Container int            `json:"container"`
	Doc       string         `json:"doc"`
}
type IndexRefJSON struct {
	Decl  int            `json:"decl"`
	File  string         `json:"file"`
	Range diag.JSONRange `json:"range"`
}

func (ix *Index) JSON(fs *source.FileSet) IndexJSON
```

### 4.6 `builtins` (A): registry and the full P1 list

```go
package builtins

type Kind uint8

const (
	FuncKind Kind = iota + 1 // usable in expressions
	SubKind                  // statement call
	ConstKind
	SpecialKind // dedicated syntax/lowering
)

type BindKind uint8

const (
	BindIntrinsic BindKind = iota + 1 // lowering emits ops; Target = intrinsic name
	BindRtlib                         // Target = rtlib function name (IR func "$"+Target)
	BindHost                          // Target = "wb.<name>"
	BindSpecial                       // Target = special form name
	BindConst
)

type Param struct {
	Name     string
	Type     types.Type // nil when AnyArray
	Optional bool
	Default  *types.ConstValue
	AnyArray bool
}
type Overload struct {
	Params  []Param
	Result  types.Type // TVoid for Subs
	Bind    BindKind
	Target  string
	Stmt    bool // lowering appends the current stmt id (i32) as a trailing argument
	ErrCode bool // host returns an i32 error code; non-zero → raise that error
}
type Builtin struct {
	Name      string   // canonical spelling
	Aliases   []string // e.g. "Mid$", "Line Input"
	Kind      Kind
	Overloads []Overload
	Const     *types.ConstValue
	Suspends  bool
	Phase     int    // 1
	Category  string // "string","math","console","array","data","control","constant"
	DocEN     string // one-line summary (required)
	DocDE     string // may be "" in P1
	Example   string // may be ""
}

var All []*Builtin // order as in the table below
// Lookup is case-insensitive and includes aliases.
func Lookup(name string) *Builtin
```

**P1 builtins** (`I` Integer, `L` Long, `S` Single, `D` Double, `B` Boolean, `Str` String; `[stmt]` = Stmt true; `[err]` = ErrCode true; `opt=v` = Optional with default v).

| Name (aliases) | Kind | Overloads → result | Bind / Target |
|---|---|---|---|
| Len | Func | (s Str) → I | Intrinsic `len` |
| Mid (Mid$) | Func | (s Str, start I) → Str | Rtlib `rt_str_mid2` [stmt] |
| | | (s Str, start I, length I) → Str | Rtlib `rt_str_mid3` [stmt] |
| Left (Left$) | Func | (s Str, n I) → Str | Rtlib `rt_str_left` [stmt] |
| Right (Right$) | Func | (s Str, n I) → Str | Rtlib `rt_str_right` [stmt] |
| InStr | Func | (s Str, find Str) → I | Rtlib `rt_str_instr2` |
| | | (start I, s Str, find Str) → I | Rtlib `rt_str_instr3` [stmt] |
| UCase (UCase$) | Func | (s Str) → Str | Rtlib `rt_str_ucase` |
| LCase (LCase$) | Func | (s Str) → Str | Rtlib `rt_str_lcase` |
| Trim (Trim$) | Func | (s Str) → Str | Rtlib `rt_str_trim` |
| LTrim (LTrim$) | Func | (s Str) → Str | Rtlib `rt_str_ltrim` |
| RTrim (RTrim$) | Func | (s Str) → Str | Rtlib `rt_str_rtrim` |
| Str (Str$) | Func | (x I) → Str | Rtlib `rt_str_i32` |
| | | (x L) → Str | Rtlib `rt_str_i64` |
| | | (x S) → Str | Host `wb.fmt_f32` |
| | | (x D) → Str | Host `wb.fmt_f64` |
| | | (x B) → Str | Rtlib `rt_str_bool` |
| Val | Func | (s Str) → D | Host `wb.parse_f64` |
| Chr (Chr$) | Func | (code I) → Str | Rtlib `rt_str_chr` [stmt] |
| Asc | Func | (s Str) → I | Rtlib `rt_str_asc` [stmt] |
| String (String$) | Func | (n I, code I) → Str | Rtlib `rt_str_string_n` [stmt] |
| | | (n I, s Str) → Str | Rtlib `rt_str_string_s` [stmt] |
| Space (Space$) | Func | (n I) → Str | Rtlib `rt_str_space` [stmt] |
| Replace | Func | (s Str, find Str, replacement Str) → Str | Rtlib `rt_str_replace` |
| Abs | Func | (x I)→I, (x L)→L, (x S)→S, (x D)→D | Intrinsic `abs` |
| Sgn | Func | (x I)→I, (x L)→I, (x S)→I, (x D)→I | Intrinsic `sgn` |
| Int | Func | (x I)→I, (x L)→L, (x S)→S, (x D)→D | Intrinsic `int` (floor) |
| Fix | Func | same as Int | Intrinsic `fix` (truncate) |
| CInt | Func | (x I/L/S/D/B) → I (5 overloads) | Intrinsic `cint` |
| CLng | Func | (x I/L/S/D/B) → L | Intrinsic `clng` |
| CSng | Func | (x I/L/S/D/B) → S | Intrinsic `csng` |
| CDbl | Func | (x I/L/S/D/B) → D | Intrinsic `cdbl` |
| Sqr | Func | (x D) → D | Rtlib `rt_sqr` [stmt] |
| Sin, Cos, Tan, Atn, Exp | Func | (x D) → D | Host `wb.math_sin` / `wb.math_cos` / `wb.math_tan` / `wb.math_atan` / `wb.math_exp` |
| Log | Func | (x D) → D | Rtlib `rt_log` [stmt] |
| Rnd | Func | () → D | Rtlib `rt_rnd` |
| | | (x D) → D | Rtlib `rt_rnd_arg` |
| Randomize | Sub | () | Rtlib `rt_randomize_timer` |
| | | (seed D) | Rtlib `rt_rnd_seed` |
| Min | Func | (a I, b I)→I, (a L, b L)→L, (a S, b S)→S, (a D, b D)→D | Intrinsic `min` (`b < a ? b : a`) |
| Max | Func | same | Intrinsic `max` (`b > a ? b : a`) |
| Print (?) | Special | — | Special `Print` |
| Input | Special | — | Special `Input` |
| LineInput (Line Input) | Special | — | Special `LineInput` |
| InKey (InKey$) | Func | () → Str | Host `wb.inkey` |
| Sleep | Sub (Suspends) | (ms I opt=-1) | Host `wb.sleep` |
| Cls | Sub | () | Host `wb.cls` |
| Locate | Sub | (row I opt=-1, col I opt=-1) | Host `wb.locate` [stmt][err] |
| Color | Sub | (fg I opt=-1, bg I opt=-1) | Host `wb.color` [stmt][err] |
| Width | Sub | (cols I, rows I opt=-1) | Host `wb.width` [stmt][err] |
| Timer | Func | () → D | Host `wb.timer` |
| End | Special | — | Special `End` |
| Stop | Special | — | Special `Stop` |
| LBound | Func | (a AnyArray, dimension I opt=1) → I | Intrinsic `lbound` [stmt] |
| UBound | Func | (a AnyArray, dimension I opt=1) → I | Intrinsic `ubound` [stmt] |
| ReDim | Special | — | Special `ReDim` |
| Erase | Special | — | Special `Erase` |
| Data | Special | — | Special `Data` |
| Read | Special | — | Special `Read` |
| Restore | Special | — | Special `Restore` |
| CRLF | Const | String `"\r\n"` | Const |
| LF | Const | String `"\n"` | Const |
| TAB | Const | String `"\t"` | Const |
| QUOTE | Const | String `"\""` | Const |

**Calling rules:**
- Zero-parameter functions (builtin or user) may be called without `()`.
- `LBound/UBound` with a dimension outside 1..rank raise error 9.
- `True`/`False` are keywords, not builtins.

**Intrinsic semantics** (B implements in lowering):
- `len` = `data.len`.
- `abs`: ints use `x < 0 ? -x : x`, wrapping (Option Checked: `check.overflow.abs`); floats use `abs`.
- `sgn` = −1/0/1 (NaN → 0).
- `int` = `floor` for floats, identity for ints. `fix` = `trunc` for floats, identity for ints.
- `cint`/`clng`:
  - float source: `check.f2i` then `f2i` (half-even, error 6 out of range);
  - Long → Integer: `check.narrow`;
  - Boolean → −1/0.
- `csng`/`cdbl`: convert (Boolean → −1.0/0.0).
- `min`/`max`: as given in the table.

### 4.7 `host` (B): import registry

```go
package host

type ValType uint8

const (
	VI32 ValType = iota + 1
	VI64
	VF32
	VF64
	VStr
)

type Import struct {
	Module   string // "wb"
	Name     string
	Params   []ValType
	Results  []ValType // logical results (L0/L1)
	Suspends bool
	Fetch    string // suspending imports with a result: fetch import name ("res_str"); "" otherwise
	ErrCode  bool   // single VI32 result is an error code (0 = ok)
	NoReturn bool
	JSFile   string // "core.js" | "console.js"
	Phase    int
	Doc      string
}

var Registry []Import // exactly the table below, in this order (index = row number − 1)

func Lookup(fullName string) (Import, bool) // "wb.print_str"
// Use returns m's HostImport for fullName, appending it to m.Hosts on first use (VStr → ir.Ref(m.StrType())).
func Use(m *ir.Module, fullName string) *ir.HostImport
```

| # | `wb.` name | Params → Results (logical) | Susp. | Fetch | JS | Semantics (Go stub and JS implement identically) |
|---|---|---|---|---|---|---|
| 1 | `print_str` | (VStr) → () | | | console.js | Screen `print(text)` (§6.5) and append to the stdout stream |
| 2 | `print_zone` | () → () | | | console.js | Zone advance (§6.5); its spaces or `"\n"` also go to the stream |
| 3 | `cls` | () → () | | | console.js | Clear, cursor 1,1 |
| 4 | `locate` | (VI32 row, VI32 col) → (VI32) | | | console.js | −1 = keep; valid ranges 1..H / 1..W, else return 5 with no change; else 0 |
| 5 | `color` | (VI32 fg, VI32 bg) → (VI32) | | | console.js | −1 = keep; 0..15 each, else 5 |
| 6 | `width` | (VI32 cols, VI32 rows) → (VI32) | | | console.js | cols ∈ {40,80}; rows −1 = keep or ∈ {25,43,50}; else 5; resize and clear |
| 7 | `input_line` | () → (VStr) | yes | `res_str` | console.js | Request one line. On delivery: echo `line+"\n"` via print. No line left: stop `input_exhausted` |
| 8 | `inkey` | () → (VStr) | | | console.js | Next code unit of the key queue, or "" |
| 9 | `sleep` | (VI32 ms) → () | yes | | core.js | Virtual clock += max(ms, 0); ms < 0 = "until key" (headless: no delay, key not consumed) |
| 10 | `timer` | () → (VF64) | | | core.js | Clock ms / 1000 |
| 11 | `slice` | () → () | yes | | core.js | Fuel exhausted. Before continuing (status 0) the host refills fuel (`wb_set_fuel`) |
| 12 | `rt_error` | (VI32 number, VI32 stmt) → () | | | core.js | Runtime error; NoReturn |
| 13 | `end` | (VI32 code) → () | | | core.js | Program end with exit code; NoReturn |
| 14 | `math_sin` | (VF64) → (VF64) | | | core.js | `Math.sin` / `math.Sin` |
| 15 | `math_cos` | (VF64) → (VF64) | | | core.js | cos |
| 16 | `math_tan` | (VF64) → (VF64) | | | core.js | tan |
| 17 | `math_atan` | (VF64) → (VF64) | | | core.js | atan |
| 18 | `math_exp` | (VF64) → (VF64) | | | core.js | exp |
| 19 | `math_log` | (VF64) → (VF64) | | | core.js | natural log (caller guarantees > 0) |
| 20 | `math_pow` | (VF64, VF64) → (VF64) | | | core.js | `Math.pow` / `math.Pow` |
| 21 | `fmt_f64` | (VF64) → (VStr) | | | core.js | `Str` text of a Double (§6.6) |
| 22 | `fmt_f32` | (VF32) → (VStr) | | | core.js | `Str` text of a Single (§6.6) |
| 23 | `parse_f64` | (VStr) → (VF64) | | | core.js | `Val` (§6.6) |
| 24 | `res_i32` | () → (VI32) | | | core.js | Pending i32 result (unused in P1) |
| 25 | `res_f64` | () → (VF64) | | | core.js | Pending f64 result (unused in P1) |
| 26 | `res_str` | () → (VStr) | | | core.js | Pending string result |

Flags: `ErrCode` is true for 4, 5 and 6; `NoReturn` is true for 12 and 13; Phase is 1 for all rows.

The `Doc` text of each row is the Semantics column above.

### 4.8 `ir` (B): the IR

```go
package ir

type Level uint8

const (
	L0 Level = 0
	L1 Level = 1
	L2 Level = 2
)

func (l Level) String() string // "L0","L1","L2"

type Profile uint8

const (
	ProfileNone Profile = iota
	ProfileDebug
	ProfileIDERun
	ProfileRelease
)

func (p Profile) String() string             // "none","debug","ide","release"
func ParseProfile(s string) (Profile, error) // "debug","ide","release"

// ---- types ----
type Kind uint8

const (
	KVoid Kind = iota
	KI32
	KI64
	KF32
	KF64
	KRef   // Heap != nil
	KTuple // Elems (len ≥ 2); only as OpCall/OpCallHost result
)

type Type struct {
	Kind  Kind
	Heap  *HeapType
	Elems []Type
}

var (
	Void = Type{}
	I32  = Type{Kind: KI32}
	I64  = Type{Kind: KI64}
	F32  = Type{Kind: KF32}
	F64  = Type{Kind: KF64}
)

func Ref(h *HeapType) Type
func Tuple(ts ...Type) Type
func (t Type) Equal(u Type) bool
func (t Type) String() string // "i32","i64","f32","f64","ref $str","(i32, ref $str)","void"
func (t Type) IsInt() bool    // i32, i64
func (t Type) IsFloat() bool  // f32, f64

type HeapKind uint8

const (
	HString HeapKind = iota + 1 // array (mut i16); one per module
	HData                       // array (mut Elem); Elem i32/i64/f32/f64/ref
	HArray                      // BASIC array object (struct): fields data, lb0, len0, lb1, len1, …
	HStruct                     // TYPE
	HFrame                      // resumable frame; Fields[0] = {"state", i32}
)

type Field struct {
	Name string
	Type Type
}
type HeapType struct {
	Index  int
	Kind   HeapKind
	Name   string    // unique; printed with '$': "str","data_i32","data_str","data_T_Point","arr_i32_1","T_Point","frame","frame_Fib"
	Elem   Type      // HData
	Rank   int       // HArray
	Data   *HeapType // HArray: its HData type
	Fields []Field   // HStruct, HFrame, HArray (derived: "data", then "lb<d>", "len<d>" for d = 0..Rank-1, all i32 except data)
	Super  *HeapType // HFrame other than the base: Module.FrameBase(); nil otherwise
}

// ---- module ----
type StmtInfo struct{ File, Line, Col, EndLine, EndCol int } // File indexes Module.Files

type HostImport struct {
	Index    int    // position in Module.Hosts
	Registry int    // index in host.Registry
	Module   string // "wb"
	Name     string
	Params   []Type
	Results  []Type // logical
	Suspends bool
	Fetch    string
	ErrCode  bool
	NoReturn bool
}

type Global struct {
	Index int
	Name  string
	Type  Type // numeric: starts 0; ref: starts null (lowering initializes every ref global in $main's entry)
}

type FuncKind uint8

const (
	FuncUser FuncKind = iota + 1
	FuncMain
	FuncRtlib
	FuncGen
)

type Module struct {
	Name    string
	Level   Level
	Profile Profile // set by resume.Lower; ProfileNone before
	Types   []*HeapType
	Globals []*Global
	Funcs   []*Func
	Hosts   []*HostImport
	Strings [][]uint16 // literal pool (interned)
	Stmts   []StmtInfo
	Files   []string
	Entry   *Func // "$main": no params, no results
}

type Func struct {
	Index     int
	Name      string // user: declared spelling; others start with '$' ("$main", "$rt_str_mid3", "$new_Point")
	Kind      FuncKind
	Params    []Type
	Results   []Type
	Blocks    []*Block // Blocks[0] = entry; entry params = Params
	Src       *StmtInfo // source range of user procs and $main; nil otherwise
	Resumable bool      // L2
	Frame     *HeapType // L2: frame type when Resumable
	NumStates int       // L2: resume states 0..NumStates-1
}

type Block struct {
	ID          int // unique in Func, stable; printing renumbers
	Func        *Func
	Params      []*Value // OpParam
	Values      []*Value
	Term        Terminator
	Preds       []*Block // valid after ComputePreds (the builder keeps it current)
	ResumeState int      // L2: ≥ 0 if this block is the resume entry of that state; -1 otherwise
}

type TermKind uint8

const (
	TermNone TermKind = iota
	TermJump        // Succs[0]
	TermIf          // Cond (i32) != 0 → Succs[0] else Succs[1]
	TermSwitch      // Cond i32: Succs[i] for Cond == i (0 ≤ i < len-1), else Succs[len-1]
	TermDispatch    // L2: Cond i32 state → Succs[state]; out of range = internal error
	TermReturn      // Args = Func.Results values
	TermUnreachable
)

type Edge struct {
	To   *Block
	Args []*Value
}
type Terminator struct {
	Kind  TermKind
	Cond  *Value
	Succs []Edge
	Args  []*Value
}

type Value struct {
	ID     int
	Op     Op
	Type   Type
	Args   []*Value
	Block  *Block
	AuxInt int64
	AuxF   float64
	Func   *Func     // OpCall
	Heap   *HeapType // struct/data/frame/null ops
	Global *Global   // OpGlobalGet/Set
	Sym    string    // OpCallHost: "wb.<name>"
}

// ---- builder (B; C uses these to build L2) ----
func NewModule(name string) *Module
func (m *Module) StrType() *HeapType
func (m *Module) DataType(elem Type) *HeapType
func (m *Module) ArrayType(elem Type, rank int) *HeapType
func (m *Module) StructType(name string, fields []Field) *HeapType
func (m *Module) FrameBase() *HeapType                             // "frame", Fields [{state,i32}]
func (m *Module) FrameType(name string, fields []Field) *HeapType // Fields = [{state,i32}] + fields; Super = FrameBase
func (m *Module) AddGlobal(name string, t Type) *Global
func (m *Module) AddString(units []uint16) int
func (m *Module) AddStmt(s StmtInfo) int
func (m *Module) AddFile(path string) int
func (m *Module) NewFunc(name string, kind FuncKind, params, results []Type) *Func // creates the entry block with params
func (m *Module) FuncByName(name string) *Func
func (f *Func) Entry() *Block
func (f *Func) NewBlock() *Block // ResumeState = -1
func (b *Block) AddParam(t Type) *Value
func (b *Block) NewValue(op Op, t Type, args ...*Value) *Value // appends
func (b *Block) InsertValue(i int, op Op, t Type, args ...*Value) *Value
func (b *Block) SetJump(to *Block, args ...*Value)
func (b *Block) SetIf(cond *Value, then Edge, els Edge)
func (b *Block) SetSwitch(cond *Value, cases []Edge, def Edge)
func (b *Block) SetDispatch(cond *Value, states []Edge)
func (b *Block) SetReturn(vals ...*Value)
func (b *Block) SetUnreachable()
func (b *Block) Succs() []*Block
func (f *Func) ComputePreds()
func (f *Func) RemoveUnreachable()
func (f *Func) RPO() []*Block
func (f *Func) ReplaceUses(old, new *Value)

type DomTree struct{ /* unexported */ }

func (f *Func) Dominators() *DomTree
func (d *DomTree) Idom(b *Block) *Block // nil for entry
func (d *DomTree) Dominates(a, b *Block) bool
func (d *DomTree) Children(b *Block) []*Block

func Verify(m *Module) error // checks per m.Level (below)
func Print(m *Module) string // text format §8.4
func PrintFunc(m *Module, f *Func) string
```

**Op enum.** Exact names and order. The mnemonic is what `Op.String()` returns.

```go
type Op uint16

func (o Op) String() string

const (
	OpInvalid Op = iota
	OpParam      // "param"      block parameter; AuxInt = index
	OpConstI32   // "const.i32"  AuxInt
	OpConstI64   // "const.i64"  AuxInt
	OpConstF32   // "const.f32"  AuxF (float32-exact)
	OpConstF64   // "const.f64"  AuxF
	OpConstStr   // "const.str"  AuxInt = Module.Strings index; Type ref $str
	OpConstNull  // "const.null" Heap; Type ref Heap; L2 only
	OpCopy       // "copy"       (x) → x
	OpAdd        // "add"
	OpSub        // "sub"
	OpMul        // "mul"
	OpNeg        // "neg"
	OpDivF       // "div.f"
	OpDivS       // "div.s"
	OpRemS       // "rem.s"
	OpAnd        // "and"
	OpOr         // "or"
	OpXor        // "xor"
	OpNot        // "not"
	OpShl        // "shl"
	OpShrS       // "shr.s"
	OpShrU       // "shr.u"
	OpRotl       // "rotl"
	OpAbsF       // "abs"
	OpFloor      // "floor"
	OpTrunc      // "trunc"
	OpSqrt       // "sqrt"
	OpEq         // "eq"
	OpNe         // "ne"
	OpLt         // "lt"
	OpLe         // "le"
	OpGt         // "gt"
	OpGe         // "ge"
	OpLtU        // "lt.u"
	OpLeU        // "le.u"
	OpGtU        // "gt.u"
	OpGeU        // "ge.u"
	OpSelect     // "select"
	OpExtendS    // "extend.s"
	OpExtendU    // "extend.u"
	OpWrap       // "wrap"
	OpI2F        // "i2f"
	OpF2F        // "f2f"
	OpF2I        // "f2i"
	OpBits       // "bits"
	OpCheckBounds   // "check.bounds"
	OpCheckNull     // "check.null"
	OpCheckDivZero  // "check.divzero"
	OpCheckOverflow // "check.overflow.<add|sub|mul|neg|divs|abs>"
	OpCheckF2I      // "check.f2i.<i32|i64>"
	OpCheckNarrow   // "check.narrow"
	OpRaise         // "raise"
	OpStmtMark      // "stmt"
	OpGlobalGet     // "global.get"
	OpGlobalSet     // "global.set"
	OpCall          // "call"
	OpCallHost      // "call.host"
	OpExtract       // "extract"
	OpStructNew     // "struct.new"
	OpStructGet     // "struct.get"
	OpStructSet     // "struct.set"
	OpDataNew       // "data.new"
	OpDataLen       // "data.len"
	OpDataGet       // "data.get"
	OpDataSet       // "data.set"
	OpDataCopy      // "data.copy"
	OpDataFill      // "data.fill"
	OpModeCheck     // "mode.check"  L2
	OpModeSet       // "mode.set"    L2
	OpFuelDec       // "fuel.dec"    L2
	OpSaveFrame     // "frame.save"  L2
	OpLoadFrame     // "frame.load"  L2
)

type ArithKind int64 // AuxInt of OpCheckOverflow
const (
	ArithAdd  ArithKind = 1
	ArithSub  ArithKind = 2
	ArithMul  ArithKind = 3
	ArithNeg  ArithKind = 4
	ArithDivS ArithKind = 5
	ArithAbs  ArithKind = 6
)

const (
	ModeRun       = 0
	ModeUnwinding = 1
	ModeRewinding = 2
)
```

**Typing and semantics.** T is the value type. `int` means i32 or i64; `float` means f32 or f64. "Same" means all operands and the result share one type.

| Op | Args | Result | Semantics |
|---|---|---|---|
| param | — | block param type | — |
| const.* | — | i32/i64/f32/f64/ref $str/ref Heap | — |
| copy | (x) | type of x | identity |
| add, sub, mul | (a, b) same num | same | int: two's-complement wrap; float: IEEE round-to-nearest-even. No fusion (Go: wrap every float result in an explicit conversion) |
| neg | (a) num | same | int: `0 − a` wrap; float: sign flip |
| div.f | (a, b) same float | same | IEEE |
| div.s | (a, b) same int | same | Truncating. `b == −1` → wrapping `−a` (never traps). Precondition b ≠ 0 |
| rem.s | (a, b) same int | same | Sign of dividend; `b == −1` → 0. Precondition b ≠ 0 |
| and, or, xor | (a, b) same int | same | bitwise |
| not | (a) int | same | `a ^ −1` |
| shl, shr.s, shr.u, rotl | (a, n) same int | same | count `n & (width−1)` |
| abs, floor, trunc, sqrt | (a) float | same | IEEE (sqrt of a negative = NaN) |
| eq … ge | (a, b) same num | i32 0/1 | int signed; float ordered (NaN: all false except ne = 1) |
| lt.u … ge.u | (a, b) same int | i32 | unsigned |
| select | (c i32, a, b) a,b same | same | `c ≠ 0 ? a : b` |
| extend.s / extend.u | (a i32) | i64 | sign / zero extend |
| wrap | (a i64) | i32 | low 32 bits |
| i2f | (a int) | f32/f64 (Type) | signed, round-to-nearest-even |
| f2f | (a float) | the other float (Type) | promote exact / demote nearest-even (overflow → ±Inf) |
| f2i | (a float) | i32/i64 (Type) | round half to even; precondition: check.f2i passed |
| bits | (a) | Type | reinterpret f32↔i32, f64↔i64 |
| check.bounds | (idx i32, len i32, stmt i32) | void | raise 9 unless `idx <u len` |
| check.null | (r ref, stmt) | void | raise 91 if r is null |
| check.divzero | (d int, stmt) | void | raise 11 if d == 0 |
| check.overflow | add/sub/mul/divs: (a, b, stmt); neg/abs: (a, stmt); a,b same int | void | Raise 6 if the exact result is not representable in a's type: divs: `a == MIN && b == −1`; neg/abs: `a == MIN` |
| check.f2i | (x float, stmt); AuxInt = int64(KI32) or int64(KI64) | void | Raise 6 if x is NaN or out of range: i32 valid iff `−2147483648.5 ≤ x < 2147483647.5`; i64 valid iff `−2^63 ≤ x < 2^63` (f32 compared after exact promotion) |
| check.narrow | (x i64, stmt) | void | raise 6 unless −2^31 ≤ x ≤ 2^31−1 |
| raise | (num i32, stmt i32) | void | Raise runtime error num. Must be the last value of its block; terminator `unreachable` |
| stmt | — (AuxInt = id) | void | No runtime effect; never removed by opt in a reachable block |
| global.get | — | Global.Type | — |
| global.set | (v) | void | — |
| call | args = callee Params | void / single / tuple | direct call |
| call.host | per HostImport.Params (VStr = ref $str) | logical results; at L2, suspending imports return i32 status | A NoReturn import must be the last value, terminator `unreachable` |
| extract | (tuple), AuxInt = i | Elems[i] | — |
| struct.new | field values in order; Heap HStruct/HArray/HFrame | ref Heap | — |
| struct.get | (r), AuxInt = field | field type | — |
| struct.set | (r, v), AuxInt = field | void | — |
| data.new | (len i32, init); Heap HData/HString | ref Heap | all elements = init (HString: init i32, low 16 bits); precondition len ≥ 0 |
| data.len | (r) | i32 | — |
| data.get | (r, i i32); Heap | elem (HString: i32 zero-extended) | precondition in range |
| data.set | (r, i, v); Heap | void | HString stores the low 16 bits |
| data.copy | (dst, di, src, si, n); Heap | void | memmove semantics |
| data.fill | (r, i, v, n); Heap | void | — |
| mode.check | — (AuxInt = mode) | i32 | `$wb_mode == AuxInt` |
| mode.set | — (AuxInt = mode) | void | `$wb_mode = AuxInt` |
| fuel.dec | — (AuxInt = weight > 0) | i32 | `$wb_fuel −= w` (i32 wrap); result `$wb_fuel < 0` |
| frame.save | values for Fields[1..]; Heap = frame type; AuxInt = state | void | allocate the frame with state = AuxInt and push it on the continuation stack |
| frame.load | —; Heap = frame type | ref Heap | Pop the top frame. Its dynamic type must be Heap (else internal error) |

**Verifier invariants.**

All levels:
- Every block has a terminator other than TermNone, and its successors belong to the same function.
- Edge args match the target params (count and type).
- Entry params equal `Func.Params`, and the entry has no predecessors.
- Every use is dominated by its definition (edge args: by the end of the predecessor).
- Arg and result types follow the table above.
- Tuples appear only as call results and are used only by `extract`.
- `OpCall.Func` belongs to the module; `OpCallHost.AuxInt` indexes `m.Hosts` and `Sym` matches it.
- `stmt` ids index `m.Stmts`.
- Return args match `Func.Results`.
- The raise and NoReturn rules hold.
- `m.Entry.Name == "$main"`, with no params or results.

L0 and L1 additionally:
- No L2 op, no `const.null`, no `TermDispatch`, no `HFrame` type.
- Every `ResumeState == -1`; `Resumable == false`.

L2 additionally:
- L2 ops appear only in functions with `Resumable == true`.
- Each such function has `Frame` of kind HFrame and NumStates ≥ 1, and exactly one block per state 0..NumStates−1.
- Every `TermDispatch` lists the state blocks in state order.
- A `call.host` of a suspending import has type i32 and occurs only in resumable functions.

### 4.9 Entry points of `lower`, `opt`, `rtlib`, `numfmt`, `interp` (B)

```go
package lower

// Program lowers a checked program (res.HasErrors() must be false) to verified L0.
// The rtlib functions it uses are included. Diagnostics are WB9001 only.
func Program(res *sema.Result) (*ir.Module, []diag.Diagnostic)
```

```go
package opt

type Options struct{ ConstFold, CopyProp, DCE, SimplifyCFG bool }

func DefaultOptions() Options // all true
// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass; error = verifier failure "<pass>: <detail>".
func Run(m *ir.Module, o Options) error
```

```go
package rtlib

// Require returns the IR function "$"+name, adding it (and its dependencies, globals, imports) to m on first use.
// It panics on an unknown name.
func Require(m *ir.Module, name string) *ir.Func
// Names lists every rtlib function name.
func Names() []string
```

Frozen rtlib names and IR signatures (`str` = `ref $str`). `[stmt]` means a trailing `stmt i32` param.

| Name | Signature | Behaviour |
|---|---|---|
| `rt_str_concat` | (str, str) → str | |
| `rt_str_eq` | (str, str) → i32 | 1/0 |
| `rt_str_cmp` | (str, str) → i32 | −1/0/1, ordinal |
| `rt_str_mid2` | (s str, start i32, stmt) → str | start < 1 raises 5; start > len gives "" |
| `rt_str_mid3` | (s, start, n i32, stmt) → str | + n < 0 raises 5 |
| `rt_str_left` | (s, n, stmt) → str | n < 0 raises 5; n ≥ len gives s |
| `rt_str_right` | (s, n, stmt) → str | n < 0 raises 5; n ≥ len gives s |
| `rt_str_instr2` | (s, find) → i32 | |
| `rt_str_instr3` | (start i32, s, find, stmt) → i32 | start < 1 raises 5; start > len gives 0; find "" gives start; else 1-based position or 0 |
| `rt_str_ucase`, `rt_str_lcase` | (str) → str | P0-12 |
| `rt_str_trim`, `rt_str_ltrim`, `rt_str_rtrim` | (str) → str | P0-12 |
| `rt_str_chr` | (code i32, stmt) → str | 0..65535, else raises 5 |
| `rt_str_asc` | (s, stmt) → i32 | "" raises 5 |
| `rt_str_string_n` | (n i32, code i32, stmt) → str | n < 0 or code ∉ 0..65535 raises 5 |
| `rt_str_string_s` | (n i32, s str, stmt) → str | n < 0 or s = "" raises 5; repeats the first code unit |
| `rt_str_space` | (n i32, stmt) → str | n < 0 raises 5 |
| `rt_str_replace` | (s, find, repl) → str | P0-13 |
| `rt_str_i32`, `rt_str_i64` | (i32)/(i64) → str | decimal, "-" for negative |
| `rt_str_bool` | (i32) → str | "True" if ≠ 0, else "False" |
| `rt_str_print_num` | (s str) → str | `" " + s` unless s starts with "-" |
| `rt_input_field` | (line str, index i32) → str | P0-21, 0-based field |
| `rt_rnd` | () → f64 | |
| `rt_rnd_arg` | (f64) → f64 | |
| `rt_rnd_seed` | (f64) → () | |
| `rt_randomize_timer` | () → () | |
| `rt_pow` | (f64, f64) → f64 | P0-5 |
| `rt_sqr` | (f64, stmt) → f64 | |
| `rt_log` | (f64, stmt) → f64 | |
| `rt_read_num` | (stmt) → f64 | |
| `rt_read_str` | (stmt) → str | |
| `rt_restore` | (index i32) → () | |

- Every string-producing function raises 7 for results longer than 16,777,216 units.
- DATA tables are module globals created by `lower` in `$main`'s entry.
- Array helpers are internal to B.

**RNG (exact):**
- State: four i32 globals `$rt_rng0..3` and an f64 `$rt_rnd_last`.
- `rt_rnd_seed(x)`:
  - `z = bits(x)` as u64; generate two values `a = splitmix64(z)`, `b = splitmix64(z)` (the second call continues the state).
  - `s0 = lo(a)`, `s1 = hi(a)`, `s2 = lo(b)`, `s3 = hi(b)`; if all four are 0, set `s0 = 1`.
  - splitmix64: `z += 0x9E3779B97F4A7C15; r = z; r = (r ^ (r >> 30)) * 0xBF58476D1CE4E5B9; r = (r ^ (r >> 27)) * 0x94D049BB133111EB; return r ^ (r >> 31)` (unsigned shifts, wrapping multiply).
- `next()` = xoshiro128**:
  - `res = rotl(s1*5, 7)*9; t = s1 << 9; s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t; s3 = rotl(s3, 11)`.
- `rt_rnd() = u32(next()) * 2^-32` (store in `$rt_rnd_last`).
- `$main` calls `rt_rnd_seed(0.0)` first.

```go
package numfmt

func FormatDouble(x float64) string  // §6.6
func FormatSingle(x float32) string  // §6.6
func ParseVal(s string) float64      // §6.6 (s is UTF-8)
```

```go
package interp

type StopReason string

const (
	StopDone           StopReason = "done"
	StopError          StopReason = "error"
	StopStepLimit      StopReason = "step_limit"
	StopTimeLimit      StopReason = "time_limit"
	StopMemoryLimit    StopReason = "memory_limit"
	StopFrameLimit     StopReason = "frame_limit"
	StopOutputLimit    StopReason = "output_limit"
	StopInputExhausted StopReason = "input_exhausted"
	StopInternal       StopReason = "internal_error"
)

type Options struct {
	Stdin     []string      // input lines without terminators
	Keys      string        // InKey queue (one UTF-16 code unit per call)
	Chaos     bool          // L2 only: each suspending call suspends with probability 1/2
	Seed      uint64        // chaos RNG seed (math/rand/v2 PCG(Seed, 0x9E3779B97F4A7C15))
	Fuel      int32         // L2 refill; 0 → 1_000_000
	MaxSteps  int64         // executed IR values + terminators; 0 → 50_000_000
	Timeout   time.Duration // 0 → 10 s
	MaxHeap   int64         // 0 → 256 MiB (allocation accounting)
	MaxDepth  int           // 0 → 10_000 (exceeded → runtime error 28)
	MaxOutput int           // stdout bytes; 0 → 1 MiB
	MaxFrames int           // unused in P1
	StartMs   int64         // virtual clock start
}

type RuntimeError struct {
	Number  int
	Stmt    int // -1 unknown
	Line    int // from m.Stmts; 0 if unknown
	Col     int
	Message string // diag.RuntimeMessage(Number)
}

type Result struct {
	Stop          StopReason
	ExitCode      int
	Stdout        string // UTF-8; lone surrogates → U+FFFD
	Screen        string // §6.5 rendering
	ScreenTouched bool   // Cls/Locate/Color/Width executed
	Error         *RuntimeError
	Internal      string
	Steps         int64
	VirtualMs     int64
	Suspends      int            // L2: completed unwinds
	Slices        int            // L2: wb.slice calls
	Commands      map[string]int // calls per host import "wb.<name>"
}

// Run executes m at m.Level. It never panics (panics become StopInternal).
// At L2 it implements wb_main/wb_resume (§5.4) and the driver loop.
func Run(ctx context.Context, m *ir.Module, opts Options) Result
```

**Interpreter host policy:**
- L0/L1: suspending imports run synchronously and return their logical result.
- L2 without chaos: every suspending import completes at once (status 0, result stored for the fetch).
- L2 with chaos: each suspending call returns 1 with probability 1/2. The driver then performs the request (input: read the line or stop `input_exhausted`, then echo; sleep: advance the clock), sets fuel, and resumes.

### 4.10 `resume`, `codegen`, `wasm` (C)

```go
package resume

type Options struct{ Profile ir.Profile } // Debug/IDERun: fuel checks on; Release: off

// Lower turns L1 (or L0 for ProfileDebug) into verified L2 in place: m.Level = L2, m.Profile = o.Profile.
// It runs may-suspend analysis (call graph SCCs; sources: suspending call.host and fuel checks),
// inserts fuel.dec on loop back-edges and at entry of recursive-SCC functions (Debug/IDERun),
// lays out frames and rewrites to the §5 protocol. $main is resumable whenever any function is.
func Lower(m *ir.Module, o Options) error
```

```go
package codegen

type Options struct {
	Profile     ir.Profile
	NameSection bool // compiler sets true for Debug and IDERun, false for Release
}

type Sizes struct{ Code, Data, Total int }

type Output struct {
	Wasm     []byte
	DebugMap *DebugMap
	Modules  []string // "core" always; "console" if any console.js import is used; in that order
	Imports  []string // "wb.<name>" in wasm import order
	Exports  []string // in export order
	Sizes    Sizes
}

// Emit compiles verified L2 to wasm. It does not validate (the compiler does).
func Emit(m *ir.Module, o Options) (*Output, error)

type DebugMap struct {
	Version int         `json:"version"` // 1
	Profile string      `json:"profile"`
	Files   []string    `json:"files"`
	Stmts   [][5]int    `json:"stmts"`   // [file, line, col, endLine, endCol], index = stmt id
	Funcs   []DebugFunc `json:"funcs"`   // every defined (non-import) wasm function, in index order
	Offsets [][3]int    `json:"offsets"` // [funcIndex, codeOffset, stmt], sorted
}
type DebugFunc struct {
	Name  string  `json:"name"`
	Index int     `json:"index"` // wasm function index (imports counted)
	Range *[5]int `json:"range"` // [file, line, col, endLine, endCol]; null for rtlib/generated/runtime helpers
}

func (d *DebugMap) JSON() ([]byte, error) // compact, field order as declared
```

```go
package wasm

// Validate decodes and validates a binary module against the P1 feature set:
// MVP, multi-value, bulk memory (+ data count), sign extension, non-trapping float-to-int, GC (struct, array, sub, ref.cast, br_on_cast).
func Validate(bin []byte) error
```

### 4.11 `compiler` (D)

```go
package compiler

const (
	Deadline     = 5 * time.Second
	MaxWasmBytes = 32 << 20
)

type CheckResult struct {
	FileSet     *source.FileSet
	Sema        *sema.Result
	Diagnostics []diag.Diagnostic
}

func Check(ctx context.Context, p *project.Project) *CheckResult

type IRResult struct {
	FileSet     *source.FileSet
	Module      *ir.Module // nil on errors
	Diagnostics []diag.Diagnostic
}

// IR: L0 = lower; L1 = lower+opt; L2 = lower(+opt unless profile == ProfileDebug)+resume(profile).
// profile is ignored below L2. Verifier errors → WB9002; panics → WB9001; deadline → WB5006.
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult

type BuildResult struct {
	FileSet     *source.FileSet
	Profile     ir.Profile
	Wasm        []byte // nil on errors
	DebugMap    []byte // JSON
	Modules     []string
	Imports     []string
	Sizes       codegen.Sizes
	Diagnostics []diag.Diagnostic
}

// Build = IR(L2, profile) → codegen.Emit → wasm.Validate (failure → WB9003) → size check (WB5007).
func Build(ctx context.Context, p *project.Project, profile ir.Profile) *BuildResult
```

### 4.12 `conformance` (E)

```go
package conformance

type ExpectedError struct{ Number, Line int }

type Case struct {
	Name     string // base name without .bas
	Path     string // absolute .bas path
	Source   string // CRLF → LF
	Stdin    []string // nil if no .in
	Keys     string
	Stdout   string // expected .out (CRLF → LF); "" if Endless
	Screen   *string // .screen if present
	Error    *ExpectedError
	ExitCode int
	Stop     string // "done" | "error" | "input_exhausted" | "step_limit" (Endless)
	Endless  bool
	MaxSteps int64 // 0 = default
}

type Outcome struct {
	Stop        string
	ExitCode    int
	Stdout      string
	Screen      string
	ErrorNumber int // 0 if none
	ErrorLine   int
}

// DefaultDir returns the absolute path of internal/wasbas/testdata/conformance (runtime.Caller based).
func DefaultDir() string
// Load reads every *.bas in dir (sorted by name), validates names and directives, and requires .out unless Endless.
func Load(dir string) ([]*Case, error)
// Check compares o with the expectations; the error message includes a line diff of stdout.
// Endless cases check only o.Stop == "step_limit".
func (c *Case) Check(o Outcome) error
```

---

## 5. Runtime ABI (C emits; D's JS and B's interp implement the same semantics)

### 5.1 Exports

| Export | Signature | Semantics |
|---|---|---|
| `memory` | memory, `(memory 1 1024)` (64 KiB … 64 MiB) | String transfer only |
| `wb_abi_version` | `() → i32` | Returns 1 |
| `wb_main` | `() → i32` | Precondition: mode 0, stack empty. Calls `$main`; returns 1 if `$wb_mode == 1` afterwards (suspended, host has a pending request), else 0 (finished) |
| `wb_resume` | `() → i32` | Precondition: mode 1, stack non-empty, result stored. Sets mode 2, calls `$main`, returns like `wb_main` |
| `wb_set_fuel` | `(i32) → ()` | `$wb_fuel = n` |
| `wb_stop` | `() → ()` | `$wb_fuel = 0` (the next fuel check calls `wb.slice`) |
| `wb_str_out` | `((ref null $str)) → i32` | Writes UTF-16LE at `SCRATCH_BASE` (growing memory), returns the length |
| `wb_str_in` | `(i32 ptr, i32 len) → (ref $str)` | Reads len units at ptr |

Every profile exports the same set. A program end through `wb.end` or `wb.rt_error` never returns to the export: it surfaces as a JS exception.

### 5.2 Imports and value lowering

Only imports referenced after DCE are emitted, plus `wb.rt_error`, which every module imports: the runtime helper `$wb_ensure` is part of every module and raises error 7 when `memory.grow` fails (§5.3). All imports are in module `wb` and named as in section 4.7.

Lowering of the IR signature to wasm:
- VI32 → i32, VI64 → i64 (JS BigInt), VF32 → f32, VF64 → f64.
- A VStr **param** becomes two i32 params `(ptr, len)`, in place. The wasm side copies each string argument into scratch before the call: the first at `SCRATCH_BASE`, each next one right after the previous (byte offset `+2·len`).
- A VStr **result** becomes an i32 result = length in code units. The host has written the UTF-16LE units at `SCRATCH_BASE`.
- A suspending import's wasm result is a single i32 status (0 = continue, 1 = must suspend). Its logical result comes from calling its Fetch import afterwards.
- NoReturn imports have no results; the host throws.

### 5.3 Linear memory

- One memory: initial 1 page, maximum 1024 pages.
- `SCRATCH_BASE = 16`. Bytes 0..15 are reserved.
- Before writing n bytes at `SCRATCH_BASE + off`, the writer ensures `size ≥ SCRATCH_BASE + off + n`, growing by whole pages:
  - wasm uses `memory.grow`; failure raises error 7 with stmt −1;
  - JS uses `memory.grow`; failure throws `WasBasRuntimeError(7, -1)`;
  - JS re-reads `memory.buffer` after every grow.
- JS decodes import strings with `String.fromCharCode` over a `Uint16Array` (exact code units, never `TextDecoder`) and writes with `charCodeAt`.

### 5.4 Suspend protocol (spec §5.3, made exact)

1. A suspending import returns 1 and records the pending request.
2. The calling resumable function executes `mode.set 1`, then `frame.save` (state k, live values), then returns zero/`const.null` dummies.
3. Each resumable caller, after a may-suspend `call`, tests `mode.check 1`. If true, it saves its own frame and returns.
4. `wb_main` returns 1. The host performs the request, stores the result, sets fuel, and calls `wb_resume` (mode = 2).
5. A resumable function entered with `mode.check 2` executes `frame.load` (its own frame), reads the fields and dispatches with `TermDispatch` to its resume block:
   - a user call site re-issues the call;
   - a host call site executes `mode.set 0` and jumps to the result fetch (`call.host wb.res_*`) without calling the import.
6. On status 0 the code fetches the result immediately the same way.
7. `wb.slice` has no result. On status 0 the host has already refilled fuel.

### 5.5 Errors, exit, stop

| Event | JS | Go interp |
|---|---|---|
| Runtime error | `wb.rt_error(n, stmt)` throws `WasBasRuntimeError {number, stmt}` | Stop `error`; `RuntimeError` with Line/Col from `m.Stmts` |
| `End code` | `wb.end(code)` throws `WasBasExit {code}` | Stop `done`, `ExitCode = code` |
| Natural end of `$main` | Status 0, exit code 0 | Stop `done`, exit code 0 |
| Stack overflow | `RangeError` → error 28, stmt −1 | Depth > MaxDepth → error 28 |
| Input exhausted | Throw `WasBasInputExhausted` | Stop `input_exhausted` |
| Stop request | The scheduler does not resume (stop `stopped`); `wb_stop` makes the next fuel check call `wb.slice`, which then throws `WasBasStop` | n/a |
| Any other trap | Fatal `trap` (test failure) | Stop `internal_error` |

The statement id of an error is mapped to a line through the debug map: `stmts[stmt][1]`.

### 5.6 Fuel and slices

- The host calls `wb_set_fuel(F)` before `wb_main` and before every `wb_resume`, and from inside `wb.slice` before returning 0.
- F is 1,000,000 by default. The Node harness and the conformance runner use 10,000.
- Release has no `fuel.dec` (the global and exports exist).
- Fuel weights are internal to C (≥ 1 per back-edge).

---

## 6. Behaviour shared by both hosts

### 6.1 Profiles

| | Debug | IDE-Run | Release |
|---|---|---|---|
| Optimizer | none (resume on L0) | `opt.DefaultOptions()` | `opt.DefaultOptions()` |
| Fuel checks | yes | yes | no |
| Name section | yes | yes | no |
| Debug map | full P1 map | full P1 map | full P1 map |
| Semantics | identical | identical | identical |

### 6.2 Statement ids

Dense ids from 0, in source order of executable statements. `m.Stmts[id]` is the statement's span (`File` indexes `m.Files`). Each lowered statement begins with `stmt id`.

### 6.3 Function naming

| Function | `Func.Name` |
|---|---|
| User procedure | declared spelling |
| Entry | `$main` |
| rtlib | `$` + name |
| Generated | `$new_<Type>`, `$copy_<Type>`, … |

The debug map shows `Func.Name` verbatim.

### 6.4 Value formatting in PRINT and `&`

| Value | PRINT writes | `Str` / `&` gives |
|---|---|---|
| Integer/Long | `" "`+digits, or `"-"`+digits | digits / `-`digits |
| Single/Double | `" "`+fmt unless fmt starts with `-` | fmt |
| Boolean | `True`/`False` | `True`/`False` |
| String | as is | as is |

PRINT separators:
- `;` writes nothing.
- `,` calls `print_zone`.
- No separator after the last item writes `"\n"`; `Print` alone writes `"\n"`.

### 6.5 Console screen model (Go `host/screen.go`, JS `console.js`; identical)

- **Grid:** W×H (80×25 default); cursor (row, col) 1-based starting at (1,1); fg 7, bg 0; cells hold one UTF-16 code unit; empty = U+0020.
- **`print(text)`, per code unit c:**
  - `\n` (10): col = 1, row++; if row > H, scroll up one line and set row = H.
  - `\r` (13): col = 1.
  - `\t` (9): print spaces until `(col − 1) % 8 == 0`, at least one.
  - Any other unit:
    - if col > W (pending wrap): col = 1, row++ (scroll if needed);
    - store c (c < 32 stored as U+0020) at (row, col), then col++. After writing at col W the cursor rests at W+1.
- **`print_zone()`:** `next = ((col − 1) / 14 + 1) * 14 + 1` (integer division). If next > W, print `"\n"`; else print `next − col` spaces. The emitted text also goes to the stdout stream.
- **Other operations:** `cls`, `locate`, `color` and `width` behave as in section 4.7. They never write to the stream; each sets "touched".
- **Input echo:** `print(line + "\n")`, written to both screen and stream.
- **Rendering (`.screen`, `Result.Screen`):**
  - each row's code units with trailing U+0020 removed;
  - trailing empty rows removed;
  - every remaining row followed by `"\n"`;
  - converted to UTF-8 with lone surrogates → U+FFFD.
  - An empty screen renders as `""`.
- **The stdout stream** is the concatenation of all text passed to `print` (including zone spaces and echoes), in UTF-8 with lone surrogates → U+FFFD.

### 6.6 Number formatting and parsing (D1; `numfmt` = `core.js`)

**`FormatDouble(x)` / `FormatSingle(x)` → the `Str` text:**

1. NaN → `NaN`; +Inf → `Inf`; −Inf → `-Inf`; ±0 → `0`.
2. `neg = x < 0`; `a = |x|`.
3. Digits: a string `D = d1…dn` (d1 ≠ 0, dn ≠ 0, trailing zeros stripped) and an exponent e such that `a ≈ d1.d2…dn × 10^e`.
   - **Double:**
     - Go: `strconv.FormatFloat(a, 'e', -1, 64)`.
     - JS: `a.toExponential()`.
     - Split each at `e` into mantissa digits (drop `.`) and the exponent.
   - **Single** (a is a float32 value held in a float64). For p = 1..9:
     - c_p = a rounded to p significant digits, rounding the **exact** binary value half away from zero:
       - JS: `a.toPrecision(p)`;
       - Go: take the digits of `strconv.FormatFloat(a, 'e', 120, 64)` and round them half-up manually at p.
     - Accept the first p where `float32(parse64(c_p)) == a`:
       - Go: `float32(strconv.ParseFloat(c_p, 64))`;
       - JS: `Math.fround(Number(c_p)) === a`.
     - D and e come from the accepted c_p.
4. Form:
   - Fixed form when `-5 ≤ e ≤ 15` (Double) or `-5 ≤ e ≤ 7` (Single):
     - `e ≥ n−1`: D followed by `e−n+1` zeros;
     - `0 ≤ e < n−1`: `D[0..e] + "." + D[e+1..]`;
     - `e < 0`: `"0." + "0"×(−e−1) + D`.
   - Otherwise exponential: `d1 + (n>1 ? "." + D[1..] : "") + "E" + (e<0 ? "-" : "+") + decimal(|e|)` (no padding).
5. Prepend `-` if neg.

Examples:

| Value | Text |
|---|---|
| 0.1 | `0.1` |
| 1e-5 | `0.00001` |
| 1e-6 | `1E-6` |
| 1e15 | `1000000000000000` |
| 1e16 | `1E+16` |
| 0.1+0.2 | `0.30000000000000004` |
| 2.5 | `2.5` |
| −0 | `0` |
| Single 0.1 | `0.1` |
| Single 1/3 | `0.33333334` |
| Single 1e8 | `1E+8` |
| Single 16777216 | `16777216` |

**`ParseVal(s)` (`Val`, numeric `Input` fields):**

1. Skip leading U+0020 and U+0009.
2. If the rest starts with `&` followed by `H/h`, `O/o` or `B/b`: base 16/8/2. Then `v = 0.0`; for each following valid digit, `v = v*base + digit` in float64. Return v (no sign, no fraction).
3. Optional `+`/`-`.
4. Integer digits `[0-9]*`; then, if `.` follows, fraction digits `[0-9]*`.
5. If both digit runs are empty, return `+0.0`.
6. Exponent: if the next char is in `eEdD`, followed by an optional sign and ≥ 1 digit, consume them; otherwise ignore the letter.
7. Build `sign + (int || "0") + "." + (frac || "0") + "e" + ("-" if the exponent is negative) + expdigits`. In expdigits, leading zeros are stripped (`"0"` if empty); more than 6 digits become `999999`.
8. Parse:
   - Go: `strconv.ParseFloat(text, 64)`, using the value even with `ErrRange`.
   - JS: `Number(text)`.

Examples:

| Input | Result |
|---|---|
| `"  12abc"` | 12 |
| `"-3.5e2"` | −350 |
| `"1e"` | 1 |
| `".5"` | 0.5 |
| `"&HFF"` | 255 |
| `"1_000"` | 1 |
| `"- 3"` | 0 |
| `""` | 0 |
| `"-0"` | −0 |

**Number corpus** (Part D, `wasbas-dev numcorpus`). The JSON written:

```json
{"version":1,
 "f64":[["<16 hex digits of float64 bits>","<FormatDouble text>"]],
 "f32":[["<8 hex digits of float32 bits>","<FormatSingle text>"]],
 "val":[["<input string>","<16 hex digits of float64 bits of ParseVal>"]]}
```

- Sizes: ≥ 10,000 `f64`, ≥ 8,000 `f32`, ≥ 2,000 `val`.
- Contents: fixed edge cases (±0, ±Inf, NaN, subnormal min/max, normal min, max finite, 10^k for k ∈ −30..30, 2^k samples, every threshold neighbour of §6.6 step 4, integers up to 2^53, f32 ±(2^24, 2^24+2, 1e7, 9999999, 0.1)) plus seeded random bit patterns and random short decimals (seed `--seed`, default 1).

---

## 7. Debug map v1 (P1 subset)

Schema: `codegen.DebugMap` (section 4.10). JSON keys appear in this order. All arrays are present (possibly empty).

```json
{"version":1,"profile":"ide","files":["main.bas"],
 "stmts":[[0,1,1,1,14],[0,2,1,2,9],[0,4,5,4,20]],
 "funcs":[{"name":"$main","index":4,"range":[0,1,1,6,1]},{"name":"Twice","index":5,"range":[0,8,1,10,13]},
          {"name":"$rt_str_concat","index":6,"range":null},{"name":"wb_main","index":7,"range":null}],
 "offsets":[[4,121,0],[4,140,1],[5,201,2]]}
```

- `codeOffset` is the byte offset from the start of the module binary of the first instruction emitted for that statement. This is the offset V8 prints as `wasm-function[i]:0x…`.
- Every `stmt` value in reachable code has at least one `offsets` entry, ordered by (funcIndex, codeOffset).

---

## 8. Test file formats

### 8.1 Conformance corpus (`internal/wasbas/testdata/conformance/`, Part E)

**Names:**
- Pattern `^[a-z][a-z0-9_]{2,47}$`.
- Prefix by area: `fmt_`, `num_`, `str_`, `ctl_`, `proc_`, `arr_`, `type_`, `io_`, `data_`, `rnd_`, `math_`, `err_`, `yield_`.

**Files per case:**

| File | Required | Content |
|---|---|---|
| `<name>.bas` | yes | Program |
| `<name>.out` | yes (empty allowed), except for endless cases | Exact expected stdout stream: UTF-8, LF, includes the final `"\n"` of the last Print |
| `<name>.in` | no | Stdin lines (below) |
| `<name>.screen` | no | Expected final screen (section 6.5); compared only when present |

`.in` parsing: `lines = split(trimSuffix(text, "\n"), "\n")`; an empty file means zero lines.

Runners normalize CRLF → LF in every expected file.

**Directives** live only in the leading block of comment and blank lines. Each is one comment line:

```
' wasbas: endless
' wasbas: keys=<text to end of line, verbatim, may contain spaces>
' wasbas: max-steps=<positive integer>
' expect-error: <number> @ <line>
' expect-exit: <integer>
' expect-stop: input_exhausted
```

- `expect-error` means the run stops with that runtime error raised by the statement that starts on `<line>`. Stdout up to the error must equal `.out`.
- An endless case:
  - Go: L0, L1 and L2 (IDE, chaos seed 1) with MaxSteps 200,000; expect `step_limit`, compare nothing else.
  - Node: Debug and IDE only, stop after 3 yields; expect `stopped` and yields ≥ 3.
  - Release is skipped.
- Unknown directives are a `Load` error.

**Program rules** (Part E):
- P1 subset only; every builtin appears in ≥ 1 program (`coverage_test.go`).
- Never print CR.
- Transcendental results only after rounding, e.g. `Int(Sin(x) * 1000000 + 0.5)`.
- `Rnd` tested only by properties (range, repeat after the same seed), never by exact values.
- Recursion depth ≤ 1000; no error 28 tests.
- Each program terminates within 5,000,000 IR steps.
- `Timer` is printed only after `Sleep` (virtual).
- `.out` is derived by reasoning from this contract. On mismatch, Part 0 semantics decide whether the program or the implementation is wrong; `.out` is never regenerated from interpreter output.

**Required cases:**
- `yield_sleep.bas` = `Dim i As Integer` / `Do: Print i: i += 1: Sleep 1: Loop` (endless).
- `yield_pure.bas` = `Dim n As Long` / `Do: n += 1: Loop` (endless).

**Runner (`run_test.go`), per non-endless case:**

| Run | Stop and comparison |
|---|---|
| L0 | `Case.Check` |
| L1 | `Case.Check` |
| L2 IDE, chaos seeds 1, 2, 3, Fuel 10,000 | `Case.Check` |
| L2 Release, no chaos | `Case.Check` |
| `compiler.Build` for Debug, IDE, Release | no diagnostics of severity error |

### 8.2 Sema tests (`internal/wasbas/testdata/sema/*.bas`, Part A)

Expectations are comments anywhere, usually trailing on the faulty line:

```
' expect: WB2104 @12:5
' expect: WB2001 @3:1, WB3001 @3:5
```

`@line:col` is the 1-based start of the diagnostic's range.

The test runs `sema.CheckSource(name, text, sema.DefaultOptions())` and requires:
- the set of (code, line, col) of all **errors** equals the expected errors;
- warnings are compared only for warning codes that appear in at least one `expect:` of that file.

`coverage_test.go` requires every catalog code with prefix WB1, WB2, WB3 or WB4 to appear in some `expect:`. WB5001/WB5002 are tested by generated input in `parser_test.go`, WB5003–5005 and WB6xxx in `project_test.go`/`sema_test.go`. WB5006/5007 are Part D; WB9xxx is untestable.

### 8.3 Parser goldens (`internal/wasbas/testdata/parse/<name>.bas` → `<name>.ast`, Part A)

The golden test runs `ParseFile` and compares `ast.Fprint` output; `-update` rewrites the goldens.

Format of `Fprint`:
- One node per line, indent 2 spaces per depth.
- Node line: `<Type> @<l>:<c>-<el>:<ec>` plus scalar fields as ` key=value`, in struct order. Strings use `%q`, bytes print as the character or `0`, enums as their lower-case name. Zero-value scalars are omitted.
- A child field is a line `<FieldName>:` with children at depth+1. Nil children and empty lists are omitted.
- If the parse produced diagnostics, a final section `Diagnostics:` lists one `  <code> @<l>:<c> <message>` per line.

### 8.4 IR text format (`ir.Print`; goldens in `testdata/ir` by B, `testdata/l2` by C)

```
module <name> level=L0|L1|L2 profile=none|debug|ide|release

type $str = string
type $data_i32 = data i32
type $arr_i32_1 = array $data_i32 rank 1
type $T_Point = struct { x: f64, y: f64, name: ref $str }
type $frame = frame { state: i32 }
type $frame_Fib = frame extends $frame { state: i32, f1: i32, f2: ref $str }

import 0 wb.print_str(ref $str) -> ()
import 1 wb.input_line() -> (ref $str) suspends fetch=wb.res_str
global @total: i64
string #0 = "Hello, \"world\"\n"
stmt #0 = main.bas:1:1-1:14

func @$main() -> () kind=main
b0():
  stmt #0
  v0: i32 = const.i32 5
  v1: i32 = add v0, v0
  call.host wb.print_str(v2)
  jump b1(v1)
b1(v3: i32):
  v4: i32 = lt v3, v0
  if v4 then b1(v3) else b2()
b2():
  return

func @Fib(i32) -> (i32) kind=user resumable frame=$frame_Fib states=2
b0(v0: i32) resume=-1:
  …
```

- Sections appear in this order, separated by one blank line: header, types, imports, globals, strings, stmts, then functions in `m.Funcs` order.
- Blocks are numbered by position. Values are renumbered from 0 in print order (each block's params, then its values).
- `resume=k` is printed only at L2, for every block.
- Operand forms:
  - consts: the value (f32/f64 in shortest Go form; `nan`, `+inf`, `-inf`);
  - `const.str #i`, `const.null $T`;
  - `struct.get $T.<field> v`, `struct.set $T.<field> v, w`, `struct.new $T(v…)`;
  - `data.new $D(v, w)`, `data.get $D v, w`;
  - `global.get @g`, `global.set @g, v`;
  - `call @f(v…)`, `call.host wb.n(v…)`, `extract v, i`;
  - `mode.check 1`, `fuel.dec 12`, `frame.save $F 3(v…)`, `frame.load $F`;
  - `check.overflow.add v, w, s`.
- Terminators:
  - `jump bN(args)`
  - `if v then bA(args) else bB(args)`
  - `switch v [bA(), bB()] default bC()`
  - `dispatch v [bA(…), …]`
  - `return v…`
  - `unreachable`
- Parentheses after a block name are always printed.
- String escapes: `\"` `\\` `\n` `\r` `\t`; other units < 0x20 or ≥ 0x7F as `\u{XXXX}`.

---

## 9. CLI contract: `cmd/wasbas-dev` (Part D)

Layout follows `cmd/assetpack/main.go`: package main with `flag`. `main()` calls `os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))`, and `run(args []string, stdout, stderr io.Writer) int` is unit-tested.

`PATH` is a `.bas` file or a project directory (`project.Load`).

```
wasbas-dev check [--json] PATH
wasbas-dev build --profile debug|ide|release -o OUT.wasm [--map OUT.map.json] PATH
wasbas-dev run [--level 0|1|2] [--profile debug|ide|release] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH
wasbas-dev ir [--level 0|1|2] [--profile debug|ide|release] [--func NAME] PATH
wasbas-dev dump [--tokens | --ast] PATH
wasbas-dev build-suite --out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX]
wasbas-dev numcorpus --out FILE [--seed N]
```

| Command | Output | Exit codes |
|---|---|---|
| `check` | Text: `diag.Format` lines on stdout. `--json`: `{"diagnostics":[JSONDiagnostic…],"index":IndexJSON}` | 0 no errors, 1 errors, 2 usage/IO |
| `build` | Writes OUT (and map); stdout `<OUT> <bytes> bytes (profile <p>)`; diagnostics on stderr | 0, 1 compile errors, 2 usage/IO, 3 WB9xxx |
| `run` | Defaults: level 1, profile ide (used only at level 2), fuel 1,000,000, limits as interp defaults. Program stdout → stdout. stderr: diagnostics, `runtime error <n> (<message>) at <file>:<line>:<col>`, `stopped: <reason>`, and `exit code <n>` when non-zero. `--json` prints instead `{"stop","exit_code","stdout","screen","screen_touched","error":null\|{"number","stmt","line","col","message"},"steps","virtual_ms","suspends","slices"}` | 0 done, 1 compile errors, 2 usage, 3 internal, 4 runtime error, 5 other stop |
| `ir` | `ir.Print` (or `PrintFunc` for `--func`) | 0 / 1 / 2 / 3 |
| `dump` | `--ast` (default): `ast.Fprint`; `--tokens`: `lexer.FormatTokens` | 0 / 1 parse errors / 2 |
| `build-suite` | Section 9.1 | 0 / 2, or 3 if any case fails to build |
| `numcorpus` | Section 6.6 JSON | 0 / 2 |

`--suite` defaults to `conformance.DefaultDir()`.

### 9.1 `build-suite` output

```
DIR/manifest.json
DIR/<case>/<profile>.wasm
DIR/<case>/<profile>.map.json
```

```json
{"version":1,"abi":1,"fuel":10000,"cases":[
 {"name":"str_mid","source":"internal/wasbas/testdata/conformance/str_mid.bas",
  "stdin":[],"keys":"","endless":false,"max_steps":0,
  "expect":{"stop":"done","exit_code":0,"stdout":"…","screen":null,"error":null},
  "interp":{"stop":"done","exit_code":0,"stdout":"…","screen":"…","error":null},
  "builds":{"debug":{"wasm":"str_mid/debug.wasm","map":"str_mid/debug.map.json","modules":["core","console"],"imports":["wb.print_str"],"bytes":1234},
            "ide":{…},"release":{…}}}]}
```

- `error` is `null` or `{"number":9,"line":14}`.
- `interp` is the L1 run without chaos, using the case's stdin, keys and limits. It is `null` for endless cases.
- `source` is relative to the repo root with forward slashes.
- Endless cases have no `release` build.

---

## 10. Node harness contract (Part D)

**Loading.** `scripts/wasbas/node-host.mjs` (ESM, package `"type":"module"`) reads `ui/js/wasbas/runtime/core.js`, then `console.js`, and runs each with `vm.runInThisContext(text, {filename})`. They attach to `globalThis.WasBasRuntime`.

**Runtime JS rules:**
- Classic scripts: an IIFE with `'use strict'` attaching to `globalThis.WasBasRuntime`.
- No DOM, no `fetch`, no timers, no `Math.random`, no `Date.now`, no `eval` or `new Function`, no external hosts.
- No calls named `t(`, `dt(`, `desktopT(`, `desktopText(` or `configText(` with string literals (`ui/i18n_lint_test.go:142,446`), and no `alert('…')`, `confirm('…')` or `showToast('…',` (`:20-31`).
- Each file < 1100 lines; `scripts/test-wasbas.mjs` asserts this, because `ui/desktop_js_line_budget_test.go:50` only scans `js/desktop` and `js/homedash`.
- The JS API between `core.js`, `console.js` and `node-host.mjs` is internal to Part D. It must expose:
  - the error classes `WasBasRuntimeError`, `WasBasExit`, `WasBasStop` and `WasBasInputExhausted`;
  - `formatDouble`, `formatSingle`, `parseVal` and `runtimeMessage`;
  - a host factory that returns `{wb: {…26 imports…}}`.

**`runModule(bytes, opts)`** (exported by `node-host.mjs`):
- Options: `{stdin, keys, fuel=10000, chaosSeed=null, stopAfterYields=null, maxYields=100000, debugMap}`.
- Returns `{stop: 'done'|'error'|'input_exhausted'|'stopped'|'yield_limit'|'trap', exitCode, stdout, screen, error: {number, stmt, line}|null, yields, slices}`.

**Fake scheduler policy:**
- `input_line` and `sleep` always suspend (status 1). On resume, sleep advances the virtual clock by max(ms, 0); input delivers the next line (echo, result stored) or ends with `input_exhausted`.
- `slice` suspends:
  - with `chaosSeed` set: with probability 1/2 (mulberry32 seeded with `chaosSeed`);
  - otherwise: on every 4th call.
  On status 0 it calls `wb_set_fuel(fuel)` first.
- Loop:
  1. `status = wb_main()`.
  2. While status is 1: `yields++`; if `yields ≥ stopAfterYields`, return `stopped`; perform the request; `wb_set_fuel(fuel)`; `status = wb_resume()`.
- Exceptions are mapped as in section 5.5.
- The virtual clock starts at 0; `timer` returns ms / 1000. Keys come from `opts.keys`.

**`scripts/test-wasbas.mjs` steps:**
1. Assert `WebAssembly.validate` of a minimal GC module. Otherwise exit 1 with `wasbas: this Node lacks WasmGC (need Node >= 22)`.
2. Build the CLI once: `go build -o <tmp>/wasbas-dev[.exe] ./cmd/wasbas-dev`.
3. Run `numcorpus`. Every `f64`/`f32`/`val` entry must match `formatDouble` / `formatSingle` / `parseVal` (bits compared through `Float64Array`/`BigUint64Array`).
4. Run `build-suite --out <tmp>/suite`.
5. For each case and build:
   - `WebAssembly.validate(bytes)` must be true;
   - run without chaos; for `ide`, also run with chaos seeds 1, 2, 3;
   - compare stop, exit code, stdout, error number and line (via `map.stmts`), and screen (when expected) against `expect`;
   - compare stdout, error and exit code against `interp`;
   - endless cases: `stopAfterYields: 3` and expect `stopped` with yields ≥ 3.
6. Assert the line budget of the runtime files.
7. Print `wasbas: <cases> cases, <runs> runs OK` and exit 0. On failure print a diff per case and exit 1.

V8 flags: none in P1.

`package.json` gets `"test:wasbas": "node scripts/test-wasbas.mjs"` (the unit script `scripts/wasbas/test-runtime-unit.mjs` is called from it first).

**Feature probes (D9):**
- `scripts/wasbas/feature-probes.json` lists `{name, hex, meaning}` for: `mvp`, `multi_value`, `bulk_memory`, `sign_ext`, `nontrapping_f2i`, `gc_struct`, `gc_array_new_data`, `gc_cast`, `typed_funcref`, `exnref`, `legacy_eh`, `simd128`, `tail_call`.
- `feature-probe.mjs` prints a results table (`--json` available). `--check-html` verifies that the JSON embedded in `feature-probe.html` (`<script type="application/json" id="wb-probes">`) equals the file. `--chrome <exe>` runs Chrome headless with `--dump-dom` on the HTML's `file://` URL and parses the results.
- `feature-probe.html` works from `file://` (inline script only) and is what the user opens in Firefox and Safari.

---

## 11. Conventions

**Commands:**
- Per package: `go test ./internal/wasbas/<pkg>/ -count=1`.
- Whole tree: `go test ./internal/wasbas/... -count=1`.
- Vet: `go vet ./internal/wasbas/... ./cmd/wasbas-dev/...`.
- Format: `gofmt -l internal/wasbas cmd/wasbas-dev` (must print nothing).
- Node: `npm run test:wasbas`.
- Group Go test names as `-run '(?i)(a|b)'` and count the PASS lines.
- If drive C: is low, set `$env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\dev-cache\tmp'`.

**Time budget:**
- CI runs `go test ./... -p 1 -timeout=30m` (`.github/workflows/security-gates.yml:167`). `go test ./internal/wasbas/... -count=1` must finish in ≤ 60 s on this machine, and the conformance runner in ≤ 25 s.
- `npm run test:wasbas` ≤ 120 s.
- No stress, property or mutation suites; the lean tests in each plan are enough.

**Code rules:**
- Go files ≤ 800 lines, each with one responsibility. English identifiers and comments.
- Standard library only. No `http.Client`, `http.Get` or `cmd.Env = append(os.Environ()…` in non-test files (`internal/audit/audit_manifests_test.go:182,288`).
- JS files < 1100 lines (spec §16).
- The Write tool decodes `\u` escapes:
  - Go string literals: use `\x5c` for a literal backslash and never write `\u`;
  - JS: use `String.fromCodePoint`.
- Text files are read with CRLF → LF normalization (`core.autocrlf=true` checkout).
- Files named `windows` or `macos` are git-ignored anywhere (`.gitignore:175-176`); do not use those names.

**Asset serving:**
- `ui/js/wasbas/runtime/` is included in the production asset set automatically (`assets/web-assets.json:5` packs every `.js` under `ui/js`). It is served at `/js/wasbas/runtime/…`, and `/js/` is auth-bypassed (`internal/server/auth.go:832`). No allowlist change is needed.
- The guards that do scan it are `ui/external_assets_test.go:24` and `ui/i18n_lint_test.go:60,142,446`.
- Nothing is Go-embedded, so `scripts/check-web-assets.mjs` is unaffected.

**Golden updates:** `-update` exists only for `testdata/parse` (A), `testdata/ir` (B) and `testdata/l2` (C). Review every regenerated diff before committing.

## 12. Commit procedure (all parts)

Other sessions commit in this checkout, so executors never stage in the shared index.

Save the helper below with the Write tool (LF line endings) as `C:/disposable/wasbas/commit-paths.sh`.

Every task's commit step:
1. Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` from the repo root. Re-run it while it reports `partial: true` or `truncated: true`. Report the affected symbols; no Go symbol outside `internal/wasbas`/`cmd/wasbas-dev` may appear as changed by this task.
2. Then: `bash C:/disposable/wasbas/commit-paths.sh -m "<type>(wasbas): <summary>" -- <path>...`

Notes:
- New files have no callers. `impact` is only required before editing an existing symbol; P1 edits only `package.json`, `.gitattributes`, `.github/workflows/security-gates.yml` (no Go symbols).
- Commit types: `feat`, `test`, `fix`, `docs`, `build`, `ci`.

```bash
#!/usr/bin/env bash
# commit-paths.sh — commit exactly the given paths via a temporary index; never touches the shared index
# except a final `git reset -q -- <paths>` to resync those entries.
# Usage: commit-paths.sh -m "subject" [-m "paragraph"]... -- path [path...]
set -euo pipefail
TRAILER='Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'
msgs=()
while [ $# -gt 0 ]; do
  case "$1" in
    -m) [ $# -ge 2 ] || { echo "commit-paths: -m needs a value" >&2; exit 2; }; msgs+=("$2"); shift 2 ;;
    --) shift; break ;;
    *) echo "commit-paths: unexpected argument '$1' (use -m ... -- paths)" >&2; exit 2 ;;
  esac
done
[ ${#msgs[@]} -gt 0 ] || { echo "commit-paths: missing -m" >&2; exit 2; }
[ $# -gt 0 ] || { echo "commit-paths: no paths given" >&2; exit 2; }
cd "$(git rev-parse --show-toplevel)"
gitdir="$(git rev-parse --git-dir)"
branch="$(git symbolic-ref -q HEAD)" || { echo "commit-paths: detached HEAD, refusing" >&2; exit 1; }
[ "$branch" = "refs/heads/main" ] || { echo "commit-paths: HEAD is $branch, expected refs/heads/main" >&2; exit 1; }
if [ -e "$gitdir/index.lock" ]; then echo "commit-paths: $gitdir/index.lock exists (another git command is running); retry later" >&2; exit 1; fi
old="$(git rev-parse HEAD)"
tmpidx="$gitdir/commit-paths.$$.index"
msgfile="$gitdir/commit-paths.$$.msg"
cleanup() { rm -f "$tmpidx" "$msgfile"; }
trap cleanup EXIT
GIT_INDEX_FILE="$tmpidx" git read-tree "$old"
paths=()
for raw in "$@"; do
  p="${raw//\\//}"; p="${p#./}"
  case "$p" in /*|*:*|../*|*/../*) echo "commit-paths: path must be repo-relative: $raw" >&2; exit 2 ;; esac
  if [ -d "$p" ]; then echo "commit-paths: $p is a directory; list files" >&2; exit 2; fi
  if [ -L "$p" ]; then echo "commit-paths: $p is a symlink; refusing" >&2; exit 2; fi
  if [ -f "$p" ]; then
    mode="$(git ls-tree "$old" -- "$p" | awk '{print $1}')"
    [ -n "$mode" ] || mode=100644
    blob="$(git hash-object -w --path="$p" -- "$p")"
    GIT_INDEX_FILE="$tmpidx" git update-index --add --cacheinfo "$mode,$blob,$p"
  elif [ -n "$(git ls-tree "$old" -- "$p")" ]; then
    GIT_INDEX_FILE="$tmpidx" git update-index --force-remove -- "$p"
  else
    echo "commit-paths: $p neither exists nor is tracked" >&2; exit 2
  fi
  paths+=("$p")
done
tree="$(GIT_INDEX_FILE="$tmpidx" git write-tree)"
if [ "$tree" = "$(git rev-parse "$old^{tree}")" ]; then echo "commit-paths: nothing to commit for the given paths" >&2; exit 3; fi
: > "$msgfile"
first=1
for m in "${msgs[@]}"; do
  if [ $first -eq 0 ]; then printf '\n' >> "$msgfile"; fi
  printf '%s\n' "$m" >> "$msgfile"; first=0
done
if ! grep -qF "$TRAILER" "$msgfile"; then printf '\n%s\n' "$TRAILER" >> "$msgfile"; fi
new="$(git commit-tree "$tree" -p "$old" -F "$msgfile")"
if [ "$(git rev-parse HEAD)" != "$old" ]; then echo "commit-paths: HEAD moved during commit; nothing updated, retry" >&2; exit 1; fi
if [ -e "$gitdir/index.lock" ]; then echo "commit-paths: index.lock appeared; nothing updated, retry" >&2; exit 1; fi
git update-ref -m "commit (commit-paths): ${msgs[0]}" "$branch" "$new" "$old" || { echo "commit-paths: ref moved concurrently; nothing updated, retry" >&2; exit 1; }
if ! git reset -q -- "${paths[@]}"; then echo "commit-paths: committed $new but could not resync the index for these paths; run: git reset -q -- ${paths[*]}" >&2; fi
git --no-pager log --oneline --stat -1 "$new"
```

`hash-object` and `update-index --cacheinfo` bypass `.gitignore`, so files under `docs/` need no `-f`.

## 13. Task index, dependencies and batches

Tasks are numbered per part. A part's tasks run in order. Within a batch, different parts may run in parallel. A batch ends only when its commands are green.

**Part A — Frontend (14):**
- A1 source + `.gitattributes`
- A2 diag (catalog, JSON, runtime messages)
- A3 lexer
- A4 ast (+ Fprint, Inspect)
- A5 parser core: expressions, recovery, depth limits, golden infrastructure
- A6 parser declarations
- A7 parser control flow, Print/Input/DATA, parse goldens
- A8 types + ConstValue folding
- A9 builtins registry
- A10 sema scopes, symbols, declarations, Index
- A11 sema expressions, conversions, constant folding
- A12 sema calls, overloads, ByRef, arrays, statements, flow warnings
- A13 project + CheckProject/CheckSource + limits
- A14 sema expect runner, coverage test, `testdata/sema` for every code

**Part B — IR and interpreter (14):**
- B1 ir types, module, builder
- B2 ir ops table + printer
- B3 ir verifier, dominators, RPO
- B4 host registry + numfmt
- B5 rtlib strings and conversions
- B6 rtlib RNG, math, DATA, input fields, array helpers
- B7 interp core (L0/L1 ops, heap, limits)
- B8 host Go machine + screen + interp Run with stubs
- B9 lower: module, SSA, expressions
- B10 lower: statements, control flow, GoTo, calls with ByRef copy-out
- B11 lower: arrays, TYPEs, Print/Input/DATA, builtin bindings test
- B12 opt passes + IR goldens
- B13 interp L2 ops, driver, chaos
- B14 source-to-interp pipeline tests + `BenchmarkInterpLoop`

**Part C — Backend (13):**
- C1 wasm module encoder and sections
- C2 instruction encoder
- C3 decoder + module-level validator
- C4 function-body validator (GC typing)
- C5 resume call graph and may-suspend analysis
- C6 fuel insertion + liveness
- C7 frame layout + L2 rewrite + chaos tests via interp
- C8 codegen types, imports, globals, data, runtime exports and helpers
- C9 instruction selection + locals
- C10 CFG structuring + irreducible dispatch loop
- C11 resumable region dispatch + L2 ops
- C12 profiles, name section, debug map, Output
- C13 end-to-end validation over sample programs, all profiles

**Part D — Facade, CLI, runtime, harness (11):**
- D1 compiler facade
- D2 CLI skeleton + check/dump/ir
- D3 CLI build/run
- D4 CLI build-suite + numcorpus
- D5 `core.js` (+ `test-runtime-unit.mjs`)
- D6 `console.js`
- D7 `node-host.mjs`
- D8 `test-wasbas.mjs` + `package.json`
- D9 feature probes
- D10 `documentation/wasbas.md` § Internals: probe results, wazero status, interp ops/s from B14, P1 ABI summary
- D11 CI step

**Part E — Conformance (11):**
- E1 conformance package + loader tests + corpus lint test
- E2 `fmt_` (≥ 20)
- E3 `num_` (≥ 25)
- E4 `str_` (≥ 25)
- E5 `ctl_` (≥ 25)
- E6 `proc_` (≥ 20)
- E7 `arr_` (≥ 15)
- E8 `type_` (≥ 12)
- E9 `io_`/`data_`/`rnd_`/`math_` (≥ 20)
- E10 `err_` + `yield_` (≥ 15)
- E11 `run_test.go` + `coverage_test.go`

**Dependencies:**
- B9–B11 need A4, A8, A9, A10–A13.
- C7 needs B13.
- C8–C12 need B1–B4.
- D1–D4 need A13, B12, B13, C7, C12.
- D7 needs D5 and D6.
- D8 needs D4 and D7.
- E11 needs D1 and E1–E10.
- The E2–E10 data needs nothing.

**Batch 1:** A1–A4, B1–B4, C1–C4, D5, D6, D9, E1–E10.
```
gofmt -l internal/wasbas
go vet ./internal/wasbas/...
go test ./internal/wasbas/... -count=1
node scripts/wasbas/test-runtime-unit.mjs
node scripts/wasbas/feature-probe.mjs --check-html
```

**Batch 2:** A5–A9, B5–B8, C5, C6, C8, C9, C10. Same commands.

**Batch 3:** A10–A14, B9–B13, C11, C12. Same commands, plus:
```
go test ./internal/wasbas/sema/ -run '(?i)(Expect|Coverage)' -count=1 -v
```

**Batch 4:** B14, C7, C13, D1–D4, D7.
```
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev/...
go test ./internal/wasbas/... ./cmd/wasbas-dev/... -count=1
go run ./cmd/wasbas-dev build-suite --out "$env:TEMP\wasbas-suite"
node scripts/wasbas/test-runtime-unit.mjs
```

**Batch 5 (final):** D8, D10, D11, E11.
```
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev/...
go test ./internal/wasbas/... ./cmd/wasbas-dev/... -count=1
npm run test:wasbas
go test ./ui -run '^(TestShippedWebAssetsLoadNothingExternal|TestFrontend_JS_HardcodedUIToasts|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_StaticI18nKeysExistInEnglishBundle)$' -count=1
go test ./internal/audit -run '(?i)(Subprocess|HTTPClient|Workflow)' -count=1
```

## 14. Risks and mitigations

| Risk | Mitigation (owner) |
|---|---|
| Interp and wasm drift in number formatting | One algorithm (§6.6) with ≥ 20,000-value Node cross-check; Single uses the same `toPrecision` loop on both sides (B, D) |
| Resumable transform bugs (live values, re-entry into loops) | L2 is executable IR; chaos at 3 seeds for every conformance program; the verifier's L2 invariants; region-dispatch tests on loops with suspends (C, B13, E11) |
| Irreducible CFGs from `GoTo` | Dispatch-loop fallback; dedicated `ctl_goto_*` cases; codegen tests with hand-built irreducible IR (C10, E5) |
| Hand-written `.out` errors | Contract semantics decide; triage rule in §8.1; E writes programs whose outputs can be derived by hand (E) |
| Exact float behaviour in Go (FMA fusion) | Explicit conversions on every float op result in interp and numfmt (B) |
| Node 22 vs 24 WasmGC differences | P1 avoids EH and typed function refs; the harness asserts GC first; CI step on Node 22 (D11) |
| Own validator accepts what V8 rejects, or the reverse | Every module also goes through `WebAssembly.validate` in Node; validator tests with invalid modules (C3, C4, D8) |
| Test time grows past the CI budget | Budgets in §11; small programs; fuel 10,000; no stress suites (E11, B14) |
| Parallel plan writers mismatch APIs | Everything crossing a boundary is in §4–§10; A9 and B11 cross-check builtin Targets against the rtlib and host names (`bindings_test.go`) |
| Concurrent sessions in the shared checkout | Temporary-index commit helper (§12); only own paths |
| Stack overflow differs between engines | Error 28 mapping and no error 28 conformance tests (E) |
