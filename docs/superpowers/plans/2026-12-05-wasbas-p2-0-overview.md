# WasBas P2 — Part 0: Overview and Frozen Contract

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–G. Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they do not clash.

**Goal:** Ship WasBas as a desktop app (IDE v1) and an agent tool (v1) on top of the P1 compiler core:
- an editor with live diagnostics, completion, hover, go-to-definition and format;
- projects in the desktop workspace and a gallery of 10 demo programs;
- a sandboxed runner that executes the compiled WasmGC module with a colour text console, keyboard input and Stop;
- the HTTP API (`check`, `build`, `format`, `reference`, `examples`, `runner`);
- the agent tool `wasbas` (`check`, `run`, `docs`, `save`, `open`);
- the four P1 security carry-overs.

The exit criteria are spec §19 P2, amended in section 2.

**Architecture:**
- A Go service layer (`internal/wasbas/service`, `format`, `reference`, `examples`) wraps the P1 `compiler` and `interp` packages behind JSON-shaped types.
- Two front doors share that layer:
  - the HTTP handlers in `internal/server` (`wasbas_*.go`), used by the IDE;
  - the agent tool in `internal/agent` + `internal/tools`.
- The IDE is a lazy desktop app (`ui/js/desktop/apps/wasbas/*.js`, classic scripts). Its editor is the repo's CodeMirror bundle.
- Programs run in an opaque-origin iframe served by `GET /api/desktop/wasbas/runner`. That page loads the P1 runtime (`core.js`, `console.js`) plus two browser-only files (`screen-view.js`, `runner.js`). The IDE posts the compiled module to it.

**Tech Stack:**
- Go 1.27.4, module `aurago`, standard library only.
- Vanilla classic-script JS (`window.WasBasIDE`, `window.WasBasApp`, `globalThis.WasBasRuntime`).
- CodeMirror 6 through `ui/js/vendor/codemirror-bundle.esm.js`.
- Node ≥ 22 for the harness.
- go-rod for one browser smoke test (as in `internal/server/*_browser_test.go`).
- bash (Git Bash) for the commit helper.

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` (§8, §13, §14, §15, §18, §19 P2). **P1 contract:** `docs/superpowers/plans/2026-12-05-wasbas-p1-0-overview.md`. Everything frozen there still holds unless section 1 here changes it.

**Plan files** (all under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through the temp-index helper):
- `2026-12-05-wasbas-p2-0-overview.md` (this file)
- `…-p2-a-go-core.md`, `…-p2-b-server.md`, `…-p2-c-runner.md`, `…-p2-d-desktop.md`, `…-p2-e-demos.md`, `…-p2-f-editor.md`, `…-p2-g-agent-tool.md`

**Research notes the part writers read** (facts with file:line, 2026-12-05):
- `C:/disposable/wasbas/p2/recon-server.md`
- `recon-agent-tool.md`
- `recon-desktop.md`
- `recon-codemirror.md`

---

## 1. Decisions and spec amendments (P2-1 … P2-30)

This list wins over the spec for P2.

- **P2-1 Demo gallery.** The spec's "examples (5 console programs)" becomes 10 demo programs that show what WasBas can do (user request, 2026-12-05). They are console-only, because graphics come in P3. Section 9 has the list and the rules. Every demo is tested automatically:
  - Go: interpreter L1 against `expect.out`, L2 IDE-Run with chaos, and a clean build for all three profiles;
  - Node: the wasm of all three profiles runs and its stdout equals `expect.out`.
- **P2-2 Carry-over fixes from the P1 security review** (Part A):
  1. **Compile work stops at the deadline.** The facade holds a compile slot until the work goroutine really returns. The stages check the context cooperatively (section 4.2).
  2. **No WB9001 after a failed `Const`.** A use of a `Const` whose initializer failed reports nothing more (section 4.1).
  3. **`project.Load` cannot read more than its limit.** It reads through `io.LimitReader(limit+1)`, so a file that grows after the size check still fails.
  4. **`project.FromFiles` drops unsafe paths,** and `project.ValidatePath` exists (section 4.1).
- **P2-3 New diagnostic WB5008** (Error): `The compiler is busy; try again in a moment`. It is produced when no compile slot frees up before the context ends.
- **P2-4 Keys in P2 are a string.** The agent tool's `keys` is the InKey queue string (`interp.Options.Keys`), not `{frame,key}` objects. `frames` and `target` are not part of the P2 schema. They come with P3 and P9.
- **P2-5 `seed`** (agent tool) sets the virtual clock start: `StartMs = seed mod 86,400,000` (`interp.Options.StartMs`). So `Randomize` without an argument, and `Timer`, differ per seed.
- **P2-6 Global names.**
  - The app root is `window.WasBasApp = { render, dispose, open }`, the desktop convention (`appGlobalName`). It replaces the spec's `window.WasBas`.
  - IDE modules attach factories to `window.WasBasIDE`.
  - The runtime stays `globalThis.WasBasRuntime`.
- **P2-7 i18n.** One folder, `ui/lang/wasbas/<16 locales>.json`, owned by Part D, with keys `wasbas.*`. EN and DE are complete; the other 14 locales are byte copies of `en.json` in P2.
  - Parts C and F use only the keys frozen in section 10, so Part D can write the files without waiting for them.
  - Diagnostics use `wasbas.diag.<code>` (EN must equal the Go catalog template) and runtime errors `wasbas.rt.<n>`. Both are in EN and DE.
- **P2-8 Console colours.** `console.js` gains a per-cell attribute grid for the browser view (section 7.1).
  - The text model, the stdout stream and the `.screen` rendering stay exactly as in P1 §6.5.
  - The Go `host/screen.go` is unchanged. Headless runs keep no colours.
- **P2-9 Browser host semantics** (runner only; headless semantics stay P1):
  - `Timer` is the real local seconds since midnight;
  - `Sleep ms` waits ms real milliseconds;
  - `Sleep` without an argument, or with a negative value, waits for a key and consumes nothing;
  - `InKey` reads a keyboard queue (QB key codes, section 7.3);
  - `Input` / `Line Input` read a line through an in-console line editor.
- **P2-10 No rename route in P2.** Rename comes later, with its own route. P2 adds no F2 binding.
- **P2-11 The browser smoke test lives in `internal/server/wasbas_app_browser_test.go`**, not in `ui/`.
  - Package `ui` cannot build a configured server. Precedent: `internal/server/storymaker_app_browser_test.go:38-40`, `chibi_sensei_app_browser_test.go`.
  - It is gated by `AURAGO_RUN_BROWSER_SMOKE=1` and runs as `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasAppBrowser -count=1 -timeout 15m`.
- **P2-12 Session restore.** WasBas is not added to `SESSION_SKIP_APP_IDS`. A restored window reopens the last project.
- **P2-13 Project layout in the workspace:** `WasBas/<name>/wasbas.json` + `WasBas/<name>/src/main.bas`.
  - `<name>` matches `^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$` and has no trailing dot or space.
  - New projects and copied examples use this layout. Section 8.5 has the templates.
- **P2-14 Single files.** A `.bas` file anywhere in the workspace opens as a one-file project (`project.Single`). Its folder is not scanned.
- **P2-15 The P1 one-entry rule stays.** Only the entry file compiles; other `.bas` files in a project are ignored (P1 P0-39). The IDE still edits them, and check/build always send every project file.
- **P2-16 Profiles.** IDE Run uses `ide` (IDE-Run). The profile selector offers `debug`, `ide` and `release`. Release has no fuel checks, so Stop falls back to replacing the iframe (section 6.4).
- **P2-17 Compile and run limits:**
  - compile slots `max(1, runtime.NumCPU()/2)`, owned by `compiler` (section 4.2);
  - interpreter run slots 2, owned by `service` (section 4.6);
  - the compile deadline stays `compiler.Deadline` (5 s).
  - HTTP and the agent tool share both pools, because both call the same packages.
- **P2-18 Request limits (HTTP):**
  - `check` and `build` bodies ≤ 4 MiB, `format` ≤ 2 MiB + 64 KiB;
  - `DisallowUnknownFields`;
  - ≤ 200 files, each path valid per `project.ValidatePath`;
  - total `.bas` bytes ≤ `project.MaxSourceBytes` (checked by `service`, section 4.6).
- **P2-19 `/api/wasbas/` joins `isDesktopScopedAPIPath`** (`internal/server/desktop_auth.go:14-21`). Every WasBas handler also calls `requireDesktopOperation` itself.
- **P2-20 Runner CSP** exactly as spec §8.2 (section 6.1). The runner path joins `allowDesktopIframe` (`internal/server/server.go:2373-2375`).
- **P2-21 Formatter scope:**
  - indentation, keyword and builtin canonical case, trailing whitespace, LF line ends, one final newline;
  - it never changes tokens, spacing inside a line, strings, comments or user identifiers;
  - it refuses input with syntax errors (section 4.3).
- **P2-22 Reference topics** (language pages) are English in P2. `?lang=de` gives German builtin docs where `DocDE` is set and EN otherwise (section 4.4).
- **P2-23 Agent `path`.** Both reads and writes are restricted to paths below `WasBas/` in the desktop workspace. Reads need `virtual_desktop.enabled`. `save`/`open` additionally need `virtual_desktop.allow_agent_control`, `tools.virtual_desktop.enabled` and `!virtual_desktop.readonly`.
- **P2-24 Agent tool trust class.** The tool is not added to any list in `internal/security/tool_output_trust.go`, so its output is fenced as external data (the default).
- **P2-25 The agent tool reads no new `ToolCall` fields:**
  - `stdin`, `keys`, `max_steps` and `seed` come from `tc.Params` only;
  - `code`, `path`, `query`, `limit`, `operation` and `timeout_ms` use the existing `ToolCall` field types (recon-agent-tool.md).
- **P2-26 CodeMirror exports.** Spec §8.1's list is added to `scripts/codemirror-entry.js`, plus `syntaxTree`, `foldService` and `StringStream`. The bundle is rebuilt and committed. The change is additive.
- **P2-27 Desktop core edits are guarded.** Part D edits `module-loader.js`, `desktop-foundation.js`, `menus-and-routing.js`, `window-shell-runtime.js` and rebuilds `ui/js/desktop/bundles/main.bundle.js`.
  - Before that task, the executor runs `git diff --quiet --` on those five files. If any has foreign uncommitted changes, it reports BLOCKED.
  - Precedent: the executor brief rule. The commit helper commits whole files.
- **P2-28 `.bas` files.**
  - `extensionIconKeys` gains `bas: 'code'`.
  - The desktop's default-app association for `.bas` (find the map that associates extensions with apps, e.g. where `scad` maps to `openscad`) gains `bas: 'wasbas'`.
  - If no such map exists, the file-open path in `window-shell-runtime.js` is used.
  - The server reads `.bas` as text: `isDesktopTextReadable` (`internal/desktop/service_media.go`) gains `.bas` (D1). Without it `GET /api/desktop/file` answers 400 "desktop file is binary" for every `.bas` file, so no project opens (found by the dry run of D9).
- **P2-29 No external assets.** Everything is served from the AuraGo origin (`ui/external_assets_test.go`).
- **P2-30 Line budgets.** Go files ≤ 800 lines, JS files < 1100 lines (also `ui/js/wasbas/runtime/*`; `scripts/test-wasbas.mjs` checks the latter).

## 2. P2 scope and exit criteria

**In scope:**
- Part 0 sections 4–10.
- The spec §19 P2 scope list, with the amendments above.

**Exit criteria** (all must hold):
1. **Browser smoke test passes** (`TestWasBasAppBrowser`, P2-11). With the real server handlers it:
   - opens WasBas;
   - creates a project;
   - types a program with an error, and Problems shows the expected `WBxxxx` at the right line;
   - fixes it, runs it, and sees the console output in the runner;
   - starts `Do: Loop` and presses Stop. The runner reports `stopped` within 1 s, and the desktop answers a click during the loop (a window title bar click changes the active window).
2. **The agent tool runs a program with stdin** and returns stdout plus an error line (`G` tests: `run` with `stdin` and a program that raises error 11 at a known line).
3. **All 10 demos pass in Go and Node** (P2-1) and appear in `GET /api/wasbas/examples`.
4. **Guards are green:**
   - registration (`ui/desktop_wasbas_registration_test.go`);
   - i18n (`ui/desktop_wasbas_i18n_test.go`);
   - the CodeMirror export test;
   - the JS line budget;
   - `ui/i18n_lint_test.go`;
   - `ui/external_assets_test.go`;
   - the desktop materials test;
   - agent convention tests (`TestToolSchemaManualSync`, the category tests, the manual-name audit test).
5. **All four carry-overs fixed, with tests** (P2-2).
6. **Test commands are green:**
   - `go test ./internal/wasbas/... -count=1`;
   - `go test ./internal/server -run '(?i)wasbas' -count=1`;
   - the agent and tools tests named in Part G;
   - `npm run test:wasbas`;
   - `go vet` on all touched packages; `gofmt -l` is clean.

**Out of scope:** graphics, audio, gamepad (P3); rename (later); export (P9); debugger (P8); the other 14 locales' translations (P9); docs manual chapters (P9).

## 3. Parts, file ownership and dependencies

One owner per file. "Modify" marks an existing file. A part edits no other existing file.

| Part | Writes |
|---|---|
| **A Go core** | Modify `internal/wasbas/project/project.go` (+ test); modify `internal/wasbas/sema/expr.go` (+ a `testdata/sema` case); modify `internal/wasbas/compiler/compiler.go` (+ test); modify `internal/wasbas/diag/catalog.go` (WB5008); modify the P1 stage packages only to add the `…Context` entry points and their checks (`sema`, `lower`, `opt`, `resume`, `codegen`; section 4.2); modify `internal/wasbas/lexer/token.go` or add `lexer/spelling.go` (canonical spellings); create `internal/wasbas/format/`, `internal/wasbas/reference/`, `internal/wasbas/service/` |
| **B Server** | Create `internal/server/wasbas_handlers.go`, `wasbas_runner.go`, `wasbas_handlers_test.go`, `wasbas_runner_test.go`; modify `internal/server/server_routes.go` (one call), `server.go` (`allowDesktopIframe`), `desktop_auth.go` (`isDesktopScopedAPIPath`) |
| **C Runner** | Modify `ui/js/wasbas/runtime/console.js` (attributes, section 7.1); create `ui/js/wasbas/runtime/screen-view.js`, `ui/js/wasbas/runtime/runner.js`, `ui/css/wasbas-runner.css`, `ui/js/desktop/apps/wasbas/wasbas-run.js`; modify `scripts/wasbas/test-runtime-unit.mjs` (attribute and key-map checks); create `scripts/wasbas/test-runner-unit.mjs` and call it from `scripts/test-wasbas.mjs` (one line) |
| **D Desktop** | Modify `internal/desktop/types.go` (one row) and `internal/desktop/service_media.go` (`.bas` in `isDesktopTextReadable`) + create `internal/desktop/wasbas_app_test.go`; create `ui/img/desktop-icons/wasbas.svg`, `ui/css/desktop-app-wasbas.css`, `ui/js/desktop/apps/wasbas/{wasbas.js,wasbas-project.js,wasbas-console.js,wasbas-examples.js}`, `ui/lang/wasbas/<16>.json`; modify `ui/lang/desktop/<16>.json` (`desktop.app_wasbas`), `ui/js/desktop/core/{module-loader.js,desktop-foundation.js,menus-and-routing.js,window-shell-runtime.js}`, `ui/js/desktop/bundles/main.bundle.js` (rebuilt), `ui/desktop_app_materials_test.go` only if the CSS needs an exemption (it should not); create `ui/desktop_wasbas_registration_test.go`, `ui/desktop_wasbas_i18n_test.go`, `internal/server/wasbas_app_browser_test.go` |
| **E Demos** | Create `internal/wasbas/examples/` (package, 10 demo folders, tests); modify `scripts/test-wasbas.mjs` (the examples stage, section 9.4) |
| **F Editor** | Modify `scripts/codemirror-entry.js`, `ui/js/vendor/codemirror-bundle.esm.js` (rebuilt), `ui/code_studio_assets_test.go` (expected names); create `ui/js/desktop/apps/wasbas/{wasbas-lang.js,wasbas-editor.js,wasbas-check.js}` |
| **G Agent tool** | Create `internal/tools/wasbas.go` (+ `wasbas_test.go`), `internal/agent/native_tools_wasbas.go`, `tool_args_wasbas.go`, `wasbas_tool.go`, `wasbas_tool_test.go`, `wasbas_policy_test.go`, `internal/audit/wasbas_manifest_test.go`, `prompts/tools_manuals/wasbas.md`; modify `internal/agent/native_tools_content.go`, `dispatch_platform.go`, `action_policy.go`, `tool_role_policy.go`, `tool_categories.go`, `internal/agent/tool_search_terms/<the yaml that holds ecalc, or a new dev-tools yaml if the loader takes any file>`, `internal/audit/audit_manifests.go` |

`scripts/test-wasbas.mjs` gets edits from C (one call line) and E (the examples stage). They are separate Edit blocks with distinct anchors; E runs after C (section 13).

**Import rules:**
- `service` may import `compiler`, `interp`, `ir`, `project`, `diag`, `sema`, `format`, `reference`, `source`.
- `reference` imports `builtins`, `lexer`, `types`. `format` imports `lexer`, `parser`, `ast`, `diag`, `source`, `builtins` (registry spellings of builtin names; accepted Part A change request). `examples` imports `project` only.
- `internal/server` imports `service`, `examples`, `reference` (and nothing deeper). `internal/tools` imports `service` and `reference`.

## 4. Go API (Part A unless noted)

### 4.1 Carry-over fixes

```go
package project

// ValidatePath reports whether p is an acceptable project-relative path:
// non-empty, at most 240 bytes, valid UTF-8, no NUL, no ':' anywhere, does not start
// with '/' or '\', no "." or ".." segment after normalizing '\' to '/', no empty segment
// (no "//", no trailing '/'), and no segment that ends with '.' or ' '.
func ValidatePath(p string) error
```

- `FromFiles` skips every file whose path fails `ValidatePath`, and keeps every other behaviour.
- `Load` reads each file with `io.LimitReader(f, limit+1)`, where the limit is the remaining `.bas` budget or `MaxManifestBytes`. If it reads more than the limit, it fails with the same error text as the size check.
- Sema: `ident` returns nil without a diagnostic for a `SymConst` whose `Const` is nil. The failed declaration already reported its error.
  - Test case `internal/wasbas/testdata/sema/const_failed_use.bas`: `Const c = 2.0^64` then `Print c`. Expect exactly WB2112 at 1:11.
  - `2.0^64` stays non-constant on purpose (`types.foldPow` only folds results up to 2^53).

### 4.2 Compile slots and cooperative cancellation (`compiler` + stage packages)

```go
package compiler

// Slots bounds concurrently running compile goroutines (Check, IR, Build) process-wide.
// A slot is released only when the work function returns, not when the caller gives up.
var Slots = max(1, runtime.NumCPU()/2)   // read once at first use; tests may set it before

// InFlight reports how many compile goroutines are running now (for tests and metrics).
func InFlight() int
```

- `guarded` acquires a slot before it starts `fn`. If `ctx` ends while it waits, it returns WB5008 and does not start `fn`. The goroutine releases the slot in its deferred function.
- Tests may lower the deadline through an unexported `var deadline = Deadline` used by `Check`, `IR` and `Build`.
- Stage entry points with a context are added. The old names call them with `context.Background()`; existing callers stay unchanged:

```go
func sema.CheckProjectContext(ctx context.Context, p *project.Project) *Result
func lower.ProgramContext(ctx context.Context, res *sema.Result) (*ir.Module, []diag.Diagnostic)
func opt.RunContext(ctx context.Context, m *ir.Module, o Options) error
func resume.LowerContext(ctx context.Context, m *ir.Module, o Options) error
func codegen.EmitContext(ctx context.Context, m *ir.Module, o Options) (*Output, error)
```

- **Where each stage checks `ctx.Err()`:**
  - `sema`: per top-level declaration and per procedure body;
  - `lower`, `resume`, `codegen`: per function;
  - `opt`: per pass, per function, and per fixpoint iteration.
- **What a check does on a done context:**
  - The stage returns `context.Canceled` / `context.DeadlineExceeded` as its error. `sema` instead returns a Result whose `Diags` hold WB5006.
  - `compiler` maps a context error from any stage to WB5006.
  - `lower.ProgramContext` has no error result: like `sema`, it returns a nil module and one WB5006. The `limit` of a stage WB5006 is the time the stage ran; `compiler` replaces any stage WB5006 or context error with its own WB5006 whose `limit` is its deadline in ms.
  - `compiler.Slots` is read under the slot lock on every acquire, so tests can change it later in the same binary.
- **Test** (`compiler`): `deadline = 50 * time.Millisecond`, and a generated program that keeps the pipeline busy for longer, for example 40,000 statements in 400 Subs. `Build` must return WB5006 promptly, and `InFlight()` must reach 0 after `Build` returns within max(500 ms, half of an uncancelled baseline build of the same program measured first in the test; parsing is not cancellable, so a fixed bound is flaky under load).
- **Test** (`compiler`): with `Slots = 1` and one long build holding the slot, a second `Check` with a 20 ms context returns WB5008.

### 4.3 `format`

```go
package format

type Result struct {
	Text        string            // formatted text, or the input when !OK
	Changed     bool              // Text != input (after LF normalization of the input)
	OK          bool              // false: syntax errors or failed safety check; Text = input
	FileSet     *source.FileSet
	Diagnostics []diag.Diagnostic // lexer/parser errors when !OK (WB1xxx), or one WB9001 on a failed safety check
}

// Source formats one file. path is used only for diagnostics.
func Source(path, text string) Result
```

**Rules:**
1. CRLF and CR become LF. The output ends with exactly one `"\n"`; the empty input stays empty.
2. Trailing spaces and tabs are removed from every line.
3. Indentation is recomputed. One level is 4 spaces.
   - **Indented blocks:** the body of block `If…Then` (the `ElseIf`/`Else` lines sit at the `If` level), `Select Case` (`Case` lines at +1, their bodies at +2, `End Select` at the `Select` level), `For…Next`, `Do…Loop`, `While…Wend`, `Sub`/`Function…End Sub`/`End Function`, and `Type…End Type`.
   - **Same level:** a single-line `If` and a line whose openers and closers balance (for example `For i = 1 To 3: Print i: Next`).
   - **Labels** (`Name:` or a line number at the start of a line) go to column 1, and the rest of that line keeps the block indentation after one space.
   - **Full-line comments** take the indentation of the current block.
   - **Continuation lines and blank lines.** If the P1 lexer has line continuation, continuation lines keep their original leading whitespace. Blank lines have no indentation.
4. Keywords take their canonical spelling (`lexer.CanonicalSpelling`), for example `end if` → `End If` token by token. Builtin names take the registry spelling of the name or alias as written, ignoring case: `chr$` → `Chr$`, `mid` → `Mid`.
5. Nothing else changes: spacing inside a line, strings, comments, user identifiers and numbers stay byte for byte.
6. **Safety check.** Re-lex the output. The token sequence must equal the input's after case-folding keywords, identifiers and builtin names, ignoring whitespace and newline tokens. Otherwise return `OK: false`, the input text and one WB9001 (`detail` = `format safety check`).
7. **Idempotent:** `Source(p, Source(p, x).Text).Text == Source(p, x).Text` for every OK result.

**Lexer addition:**

```go
package lexer

// CanonicalSpelling returns the display spelling of keyword kind k ("Dim", "End",
// "AndAlso", "ByVal", …) and false if k is not a keyword.
func CanonicalSpelling(k Kind) (string, bool)

// Keywords returns every keyword's canonical spelling, sorted case-insensitively.
func Keywords() []string
```

### 4.4 `reference`

```go
package reference

// JSON returns the reference document for lang ("en" or "de"; anything else is "en")
// and its ETag (`"wbref-<first 16 hex of sha256(body)>"`). Built once per lang.
func JSON(lang string) (body []byte, etag string)

type Hit struct {
	Kind      string `json:"kind"`                // "builtin" or "topic"
	Name      string `json:"name"`                // builtin name or topic id
	Title     string `json:"title,omitempty"`     // topics
	Signature string `json:"signature,omitempty"` // builtins: first signature label
	Doc       string `json:"doc"`                 // EN
	Example   string `json:"example,omitempty"`
}

// Search ranks builtins and topics for query (case-insensitive): exact name or alias >
// name prefix > topic keyword > substring in name, title or doc. limit is clamped to
// 1..25 (0 → 10). An empty query returns the topic list in order.
func Search(query string, limit int) []Hit
```

**Reference document** (keys in this order; arrays never null):

```json
{"version":1,"lang":"en",
 "keywords":["And","AndAlso","As","Boolean","ByRef","ByVal","Case","Const","Continue","Data","Dim","Do","Double","Else","ElseIf","End","Eqv","Erase","Exit","False","For","Function","GoTo","If","Imp","Integer","Is","Let","Long","Loop","Mod","Next","Not","Option","Optional","Or","OrElse","Preserve","Read","ReDim","Restore","Return","Select","Shared","Single","Static","Step","String","Sub","Then","To","True","Type","Until","Wend","While","Xor"],
 "types":["Boolean","Double","Integer","Long","Single","String"],
 "builtins":[{"name":"Mid","aliases":["Mid$"],"kind":"function","category":"strings",
   "doc":"…","example":"…","suspends":false,
   "signatures":[{"label":"Mid(s As String, start As Long, length As Long = -1) As String",
     "params":[{"name":"s","type":"String","optional":false,"default":""}],"returns":"String"}]}],
 "topics":[{"id":"if","title":"If … Then … Else","keywords":["If","Then","Else","ElseIf"],"body":"…","example":"…"}]}
```

- The keyword list above is illustrative. The real list is `lexer.Keywords()`.
- `kind` is one of `function`, `sub`, `const`, `statement` (Special builtins).
- `default` is the constant's `Str` text, or `""`.
- `returns` is `""` for subs and statements.
- `doc` is `DocDE` for `de` when non-empty, otherwise `DocEN`.
- **Topics:** at least 18, in this order: `program`, `comments`, `types`, `dim`, `const`, `arrays`, `type-blocks`, `operators`, `strings`, `if`, `select`, `for`, `do`, `while`, `exit-continue`, `goto`, `procedures`, `data`. They are English in both languages (P2-22). Each `body` is plain text with `\n` paragraphs (≤ 1,200 characters); `example` is a runnable P1 program.

### 4.5 `examples` (Part E)

```go
package examples

type Summary struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Description string   `json:"description"`
	Tags        []string `json:"tags"`
	Order       int      `json:"order"`
}

type Detail struct {
	Summary
	Files []project.File `json:"-"` // wasbas.json + src/main.bas, in this order
}

// List returns all demos sorted by Order, localized ("de" or EN fallback).
func List(lang string) []Summary
// Get returns one demo; ok is false for an unknown id.
func Get(id, lang string) (Detail, bool)
// IDs returns the ids in Order.
func IDs() []string
```

Embedded layout (`//go:embed */main.bas */meta.json`): `internal/wasbas/examples/<id>/main.bas`, `meta.json`, plus test-only files that are not embedded (section 9.3).

`meta.json`:

```json
{"id":"mandelbrot","order":1,"tags":["math","color"],
 "title":{"en":"Mandelbrot in colour","de":"Mandelbrot in Farbe"},
 "description":{"en":"…","de":"…"}}
```

`Detail.Files[0]` is `{Path: "wasbas.json", Text: "{\n  \"entry\": \"src/main.bas\"\n}\n"}`. `Files[1]` is `{Path: "src/main.bas", Text: <main.bas>}`.

### 4.6 `service`

```go
package service

// File is a project file on the wire.
type File struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// RequestError is a client error (bad path, no entry, too many files, too much source).
type RequestError struct {
	Code    string // "bad_path", "no_entry", "too_many_files", "too_large", "bad_profile"
	Message string
}

func (e *RequestError) Error() string

// Project validates files (ValidatePath, ≤ project.MaxFiles .bas files, total .bas bytes
// ≤ project.MaxSourceBytes, manifest ≤ MaxManifestBytes) and builds the project. entry
// "" keeps the resolved entry; otherwise it must name one of the .bas files.
func Project(files []File, entry string) (*project.Project, error)

type CheckResponse struct {
	Entry       string                `json:"entry"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"` // never null
	Index       *sema.IndexJSON       `json:"index"`       // null when sema did not finish
}

func Check(ctx context.Context, p *project.Project) CheckResponse

type BuildResponse struct {
	OK          bool                  `json:"ok"`
	Profile     string                `json:"profile"` // "debug" | "ide" | "release"
	Entry       string                `json:"entry"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	WasmB64     string                `json:"wasm_b64"`  // "" when !OK
	DebugMap    json.RawMessage       `json:"debug_map"` // null when !OK
	Modules     []string              `json:"modules"`
	Imports     []string              `json:"imports"`
	Sizes       Sizes                 `json:"sizes"`
}

type Sizes struct {
	Code  int `json:"code"`
	Data  int `json:"data"`
	Total int `json:"total"`
}

// ParseProfile maps "debug"/"ide"/"release" ("" → "ide"); else a RequestError "bad_profile".
func ParseProfile(s string) (ir.Profile, error)

func Build(ctx context.Context, p *project.Project, profile ir.Profile) BuildResponse

type FormatResponse struct {
	OK          bool                  `json:"ok"`
	Changed     bool                  `json:"changed"`
	Text        string                `json:"text"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
}

func Format(path, text string) FormatResponse

type RunOptions struct {
	Stdin     []string
	Keys      string
	MaxSteps  int64         // 0 → 50,000,000; capped at 500,000,000
	Timeout   time.Duration // 0 → 5 s; capped at 30 s
	StartMs   int64
	MaxOutput int           // 0 → 1 MiB
}

type RunError struct {
	Number  int    `json:"number"`
	Message string `json:"message"`
	File    string `json:"file"`
	Line    int    `json:"line"`
	Col     int    `json:"col"`
}

type RunResponse struct {
	Status        string                `json:"status"` // interp stop reason, "compile_error", or "busy"
	ExitCode      int                   `json:"exit_code"`
	Stdout        string                `json:"stdout"`
	Screen        string                `json:"screen"`
	ScreenTouched bool                  `json:"screen_touched"`
	Error         *RunError             `json:"error"`
	Steps         int64                 `json:"steps"`
	VirtualMs     int64                 `json:"virtual_ms"`
	Diagnostics   []diag.JSONDiagnostic `json:"diagnostics"`
}

// Run compiles to IR L1 (compiler.IR) and runs interp.Run without chaos, holding one of
// the 2 run slots (waiting until ctx ends → Status "busy").
func Run(ctx context.Context, p *project.Project, o RunOptions) RunResponse
```

- Diagnostics are sorted (`diag.Sort`) and converted with `diag.ToJSON`.
- `RunError.File` comes from the module's file list via the error's statement (`m.Files`/`m.Stmts`).

### 4.7 Clarifications from Part A (accepted)

- **`service.Project`** also rejects duplicate paths (`bad_path`) and more than `project.MaxFiles + 1` files in total (`too_many_files`).
- **`reference.Search("")`** returns the whole topic list in order and ignores `limit`.
- **Reference signatures:**
  - function: `Name(p As T, …) As R`, or `Name As R` without parameters;
  - sub: `Name p As T, …`;
  - const: one signature `Name As T` with no params;
  - statement (Special): `"signatures":[]`;
  - an optional parameter is `p As T = d`; an any-array parameter is `a()` with `"type":"Array"`.
- **Reference content today:** the builtin registry has no `Example` and no `DocDE`, so `example` is `""` for every builtin and builtin docs for `?lang=de` equal EN. Topics stay English (P2-22).
- **Format labels:** a label goes to column 1. If the line has more, exactly one space follows, then the rest; no space is added when the rest starts with `:`. A label preceded by a comment on the same line is not moved.
- **Format case:** an identifier the file declares (Dim, Const, parameter, Sub/Function, TYPE, field, label), or one that follows `.`, is never recased.

### 4.8 Clarifications from Parts F and G (accepted)

- **Agent tool `run` answer:** `status` stays the tool envelope (`ok`, `error`, `policy_denied`), because the agent's result classifier reads it. The interpreter stop reason is a separate field `stop`. Error stack, frames, commands and assets_missing are not part of P2.
- **Part G files:** `internal/tools/wasbas_workspace.go` and `wasbas_workspace_test.go` hold the `WasBas/` path rules, workspace load, save and open.
- **Audit row:** capabilities Read, Write, Change (the interpreter runs in process, bounded, without files or network).
- **Impact on hub functions:** `DescribeAction`, `dispatchPlatform`, `ToolPermissionMatrix` and `appendContentToolSchemas` will report HIGH. Each Part G edit only adds one case, row or line, like ecalc. The executor reports the warning; the coordinator acknowledges it per task before the edit.
- **Editor unit test:** Part F creates `scripts/wasbas/test-editor-unit.mjs` (F2) and runs it directly. Part E wires it into `scripts/test-wasbas.mjs` and its `BUDGET_FILES`, after F2.
- **Names reserved for Part F** on `window.WasBasIDE`: `lang`, `lang.internal`, `createChecker`, `checkInternal`, `reference`, `createEditor`.
- **Part D integration:** the module-loader list loads `wasbas-lang.js`, `wasbas-check.js`, `wasbas-editor.js` and `wasbas-run.js` before `wasbas.js`. The editor host needs a definite height. `createEditor` rejects when the CodeMirror bundle cannot load (it shows `wasbas.editor.load_failed` in the host and sets `data-editor="failed"`); the app root catches that.
- **Editor diagnostics** use `t('wasbas.diag.' + code, args)` when the key exists, else the server message (same rule as the console panel). F12 into another file is out of scope for P2.

## 5. HTTP API (Part B)

All routes are registered by `registerWasBasRoutes(mux, s)`, called next to `registerECalcRoutes(mux, s)` in `internal/server/server_routes.go`. Common rules for every route:
- **Auth:** `requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead)`. Every route is read scope, including the POSTs, because they compute and store nothing.
- **Methods:** a wrong method → 405 with `Allow`.
- **JSON bodies:** `http.MaxBytesReader` and `DisallowUnknownFields`. Invalid JSON → 400 `{"error":"invalid_json"}`; too large → 413 `{"error":"too_large"}`.
- **Bad requests:** a `service.RequestError` → 400 `{"error":"<code>","message":"…"}`.
- **Responses:** `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store` (except `reference`).

| Route | Method | Request | Response 200 |
|---|---|---|---|
| `/api/wasbas/check` | POST | `{"files":[File…],"entry":"…"?}` (≤ 4 MiB) | `service.CheckResponse` |
| `/api/wasbas/build` | POST | `{"files":[…],"entry":"…"?,"profile":"ide"?}` (≤ 4 MiB) | `service.BuildResponse` |
| `/api/wasbas/format` | POST | `{"path":"main.bas"?,"text":"…"}` (≤ 2 MiB + 64 KiB) | `service.FormatResponse` |
| `/api/wasbas/reference` | GET/HEAD | `?lang=en\|de` | reference JSON; `ETag`; `If-None-Match` match → 304; `Cache-Control: private, no-cache` |
| `/api/wasbas/examples` | GET | `?lang=` | `{"examples":[Summary…]}` |
| `/api/wasbas/examples/<id>` | GET | `?lang=` | `{"id","title","description","tags","order","files":[{"path","text"}…]}`; unknown id → 404 `{"error":"not_found"}` |
| `/api/desktop/wasbas/runner` | GET/HEAD | — | runner page (section 6.1) |

The handlers take the request's context, so a client disconnect cancels the work.

## 6. Runner page and protocol

### 6.1 Page (Part B serves it, Part C writes the scripts)

`internal/server/wasbas_runner.go` copies `storymaker_player.go`:
- **Origin:** host validation through the same regex and origin logic. The function names are its own, e.g. `wasbasRequestOrigin`.
- **CSP:**

```go
func WasBasRunnerCSP(origin string) string {
	return "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src " + origin + "/js/wasbas/runtime/ " + origin + "/js/vendor/wasbas/ 'wasm-unsafe-eval' blob:; worker-src blob:; style-src " + origin + "/css/wasbas-runner.css; img-src blob: data:; media-src blob:; font-src blob: data:; connect-src blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
}
```

- **Page** (ORIGIN = `html.EscapeString(origin)`):

```html
<!doctype html><html lang="en" data-wb-parent="ORIGIN"><head><meta charset="utf-8"><title>WasBas</title><link rel="stylesheet" href="ORIGIN/css/wasbas-runner.css"><script src="ORIGIN/js/wasbas/runtime/core.js"></script><script src="ORIGIN/js/wasbas/runtime/console.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script><script src="ORIGIN/js/wasbas/runtime/runner.js"></script></head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>
```

- **Headers:** `Content-Type: text/html; charset=utf-8`, the CSP, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`. HEAD writes no body.
- **Errors:** a hostile Host → 400; anonymous with auth on → 401.

### 6.2 Messages

All messages are plain objects with `type` and, except `wb:ready`, `runId`, a string from the IDE.

**IDE → runner:** `iframe.contentWindow.postMessage(msg, '*')`. The wasm goes as an ArrayBuffer in the transfer list.

| type | fields |
|---|---|
| `wb:run` | `runId`, `wasm` (ArrayBuffer), `debugMap` (object), `profile`, `fuel` (number, default 1,000,000) |
| `wb:stop` | `runId` |
| `wb:focus` | `runId` |

**Runner → IDE:** `window.parent.postMessage(msg, document.documentElement.dataset.wbParent)`.

| type | fields |
|---|---|
| `wb:ready` | — (sent once on load) |
| `wb:started` | `runId` |
| `wb:stdout` | `runId`, `text` (batched; at most one message per animation frame or per yield) |
| `wb:status` | `runId`, `state`: `running` \| `input` \| `sleeping` \| `waiting_key` |
| `wb:exit` | `runId`, `status`: `done` \| `error` \| `stopped` \| `trap`, `exitCode`, `error`: `{number, message, line, col, file}` \| null, `detail` (trap text) |

- **The IDE accepts a message only if** `event.source === iframe.contentWindow` and its `runId` equals the current run. `wb:ready` needs only the source check.
- **The runner accepts messages only from `window.parent`** (`event.source === window.parent`). An opaque origin cannot check the sender's origin.
- **A runtime error's position** comes from the debug map: `stmts[stmt]` = `[file, line, col, endLine, endCol]`, and `file` names `files[file]`. With stmt −1 (stack overflow), line and col are 0 and file is `""`.
- **`message`** is `WasBasRuntime.runtimeMessage(number)` in English. The IDE localizes it with `wasbas.rt.<n>`.

### 6.3 Runner driver (`runner.js`, Part C)

- **On `wb:run`:**
  1. Stop any current run silently.
  2. Create a host with `R.createHost({fuel, sliceSuspends})` and a fresh screen; `console.js` installs the screen as before.
  3. Instantiate the module.
  4. Drive `wb_main` / `wb_resume` as the Node host does (`scripts/wasbas/node-host.mjs:runModule`), with real waiting.
- **How each request kind is performed:**
  - **slice:** `sliceSuspends` returns true when at least 8 ms have passed since the last yield. The driver yields with a `MessageChannel` tick, then renders.
  - **sleep (ms ≥ 0):** `setTimeout(ms)`.
  - **sleep (ms < 0):** wait for the next key event, without consuming it.
  - **input:** start the line editor (section 7.2) and resume with the entered line.
- **Stop.** `wb:stop` calls `host.requestStop()`, cancels any pending wait, and ends with `stopped`. A `WasBasStop` thrown from `wb.slice` also ends with `stopped`.
- **Exceptions map like node-host:** `WasBasExit` → done with its code; `WasBasRuntimeError` → error; `RangeError` → error 28; anything else → trap.
- **Overrides on the browser host:** `wb.timer` (real seconds since local midnight) and `wb.inkey` (reads the keyboard queue, section 7.3). `core.js` keeps the headless versions.
- **Rendering:** at most once per animation frame, and always before `wb:exit`.

### 6.4 IDE side (`wasbas-run.js`, Part C)

```js
WasBasIDE.createRunner({ host, api, t, onStdout, onStatus, onExit }) → {
  run({ files, entry, profile }) → Promise<void>, // POST /api/wasbas/build; build errors → onExit({status:'build_failed', diagnostics})
  stop() → Promise<void>,
  restart() → Promise<void>,                      // stop, then run with the last request
  focus(), fullscreen(), isRunning() → boolean, dispose()
}
```

- `host` is the element that receives the iframe: `<iframe class="wb-runner-frame" sandbox="allow-scripts allow-pointer-lock" allow="autoplay; gamepad" referrerpolicy="no-referrer" src="/api/desktop/wasbas/runner">`.
- `run` waits for `wb:ready`, at most 10 s for a fresh iframe.
- **Stop fallback:** if no `wb:exit` arrives within 500 ms of `stop()`, the iframe is replaced by a new one and `onExit({status:'stopped', replaced:true})` fires.
- **Callback payloads:**
  - `onExit(info)`: `info = {status, exitCode, error, detail, diagnostics, replaced, message}`;
    - `message` is set for failures outside the program: `ready_timeout`, `network_error` and HTTP errors from `/build`. Then `status` is `'trap'` and `detail` holds the same text. Part D's `showExit` prints it.
  - `onStatus(state)`: `'building' | 'running' | 'input' | 'sleeping' | 'waiting_key' | 'idle'`;
  - `onStdout(text)`.
- **Optional callbacks** (accepted Part C change requests):
  - `onShortcut(key)` with `'F5'` or `'Shift+F5'` (from `wb:key-shortcut`). Without it, F5 restarts and Shift+F5 stops.
  - `onBuild(info)`: the BuildResponse without `wasm_b64` and `debug_map`, after a successful build.
- **Exact semantics:**
  - `run` resolves once the program has been posted to the iframe.
  - `isRunning()` is true from the start of the build until `onExit`.
  - `stop()` during a build cancels it; `onStatus('idle')` and `onExit({status:'stopped'})` fire.
  - `run` while a program runs stops it first.
  - After `run`, the iframe gets focus.
  - A second `wb:ready` while a program runs means the frame reloaded: `onExit({status:'stopped', replaced:true})`.
- **Details:**
  - `wb:key-shortcut` carries the last `runId`.
  - Sleeps under 200 ms post no `wb:status`.
  - `screen.stream` is drained after each `wb:stdout`.
  - Firefox `InternalError` (too much recursion) maps to error 28, like `RangeError`.
  - `keyCodeUnits` lives in `screen-view.js`. A named key with Ctrl, Alt or Meta gives `""`; AltGr is not counted as a modifier; `isComposing` gives `""`.
  - `scripts/wasbas/test-runner-unit.mjs` asserts the line budget of the browser runtime files.

## 7. Browser runtime details (Part C)

### 7.1 Attribute grid (`console.js`)

- `screen.attrs` is an array of `Uint8Array(width)` rows. Each value is `(bg << 4) | fg`, with fg and bg in 0..15.
- It is kept in step with `screen.rows` by `clear`, `newline` (scroll), `put` (stores the current colours) and `setWidth`.
- `cls` fills with the current background (`bg << 4 | fg`).
- `screen.version` is a counter incremented by every mutation, so the view can skip unchanged frames.
- No existing behaviour, export or render output changes. `test-runtime-unit.mjs` gets checks for colours after `Color 14, 1: Print "x"`, for scrolling and for `Cls` with a background.

### 7.2 `screen-view.js`

```js
WasBasRuntime.createScreenView(element) → {
  render(screen, inputState),           // inputState: null | {text, cursor}
  palette: string[16],                  // CSS custom property names --wb-c0 … --wb-c15
  measure() → {cellW, cellH}
}
```

- **Grid:** rendered as `screen.height` row elements of attribute runs (`<span class="wb-a-<fg>-<bg>">`). `screen.version` is the dirty flag.
- **Cursor:** a block cursor shows at (row, col) while input is pending.
- **Size:** the font size is chosen so that the grid fits the iframe viewport.
- **Line editor** (pending input): printable keys insert at the cursor; Backspace, Delete, Left, Right, Home and End edit; Enter submits; Escape clears. The typed text is drawn over the grid at the cursor from where the input started. Submitting calls the P1 echo (`host.console.print(line + '\n')`) through `host.perform`-equivalent code in `runner.js`.

### 7.3 Keyboard queue (`runner.js`)

- **Source:** `keydown` on the document while no input is pending. The queue holds at most 64 code units; older units are dropped.
- **Mapping** (pure function `WasBasRuntime.keyCodeUnits(event)` → string, unit-tested):
  - a printable `event.key` of one code unit, without Ctrl/Alt/Meta → itself;
  - `Enter` → `"\r"`; `Escape` → `"\x1b"`; `Backspace` → `"\b"`; `Tab` → `"\t"`;
  - `ArrowUp` → `"\0H"`; `ArrowDown` → `"\0P"`; `ArrowLeft` → `"\0K"`; `ArrowRight` → `"\0M"`;
  - `Home` → `"\0G"`; `End` → `"\0O"`; `PageUp` → `"\0I"`; `PageDown` → `"\0Q"`; `Delete` → `"\0S"`; `Insert` → `"\0R"`;
  - `F1`–`F10` → `"\0;"` … `"\0D"`;
  - everything else → `""`.
- **Default action:** a key the program can read gets `preventDefault()`.
- **IDE shortcuts:** F5 and Shift+F5 inside the runner are forwarded as `{type:'wb:key-shortcut', runId, key}` messages, so they still work.

## 8. IDE module contracts

All files are classic scripts that attach to `window.WasBasIDE = window.WasBasIDE || {}` inside an IIFE with `'use strict'`. Translations come from `ctx.t(key, vars)` wrapped with the ECalc `fill` pattern (`{name}` placeholders). No literal fallback strings.

### 8.1 Editor (Part F)

```js
WasBasIDE.createEditor(host, {
  t, api, readonly, lang,
  getFiles,         // () → { files:[{path,text}], entry }   (current buffer already applied)
  onChange,         // (text) → void
  onDiagnostics,    // (diagnostics JSON array, for all files) → void
  onCursor,         // ({line, col}) → void
  onRequestRun      // () → void (F5 inside the editor)
}) → Promise<{
  getText(), setText(text, path), getPath(), focus(),
  revealLine(line, col), format() → Promise<boolean>, check() → Promise<void>,
  setReadonly(bool), destroy()
}>
```

- **Live check:** `POST /api/wasbas/check` runs 300 ms after the last change, with request sequence numbers (a stale answer is dropped).
- **Lint:** diagnostics for the current file go to the lint gutter with `setDiagnostics`. A range converts from 1-based line and UTF-16 column to offsets through `doc.line(n).from + col - 1`, clamped.
- **Completion:** keywords, types and builtins (snippets for subs and functions with parameters) from the reference. Declarations in scope come from the last index:
  - visible at the cursor: the same container, or the top level;
  - after `.`: the fields of the TYPE of the variable before the dot, found through the index declaration's `type`.
- **Hover:** builtin signature, doc and example; for user symbols, kind, name, type and `doc`.
- **F12:** jumps to the declaration under the cursor (from `index.refs`, or from `index.decls` spans). It shows `wasbas.editor.no_definition` if there is none.
- **Format:** Shift+Alt+F → `POST /api/wasbas/format`. The editor replaces the document only if `ok && changed`.
- **Toggle comment:** `'` through `toggleComment` with `commentTokens: {line: "'"}`.
- The reference is fetched once per language (`GET /api/wasbas/reference?lang=`) and shared through `WasBasIDE.reference(api, lang) → Promise<object>`.

```js
WasBasIDE.lang.support(cm, reference) → Extension[]   // StreamLanguage + indentService + foldService + language data
```

### 8.2 Console panel (Part D)

```js
WasBasIDE.createConsole(host, { t, onJump }) → {
  appendStdout(text), clear(), setStatus(state, info),
  showProblems(diagnostics), showBuild(buildInfo), showExit(info),
  selectTab('console'|'problems'|'output'), dispose()
}
```

- `onJump({file, line, col})` fires when a problem or a runtime-error line is clicked.
- Problems show `code`, the localized message, `file:line:col` and the severity icon. The message is `t('wasbas.diag.' + code, args)` when that key exists, otherwise the server `message`.
- The console keeps at most 200,000 characters (it trims from the front).

### 8.3 Projects (Part D)

```js
WasBasIDE.createProjects({ api, t, readonly }) → {
  list() → Promise<[{name, path}]>,                                  // folders under WasBas/ that hold wasbas.json
  create(name) → Promise<{root}>,                                    // P2-13 layout, templates in 8.5
  open(rootOrFile) → Promise<{root, single, entry, files:[{path, text, version}]}>,
  save(root, path, text, version) → Promise<{version}>,              // PUT /api/desktop/file with If-Match
  createFile(root, path, text) → Promise<{version}>,                 // If-None-Match: *
  copyExample(detail) → Promise<{root}>                              // WasBas/<id>/, or <id>-2 … <id>-99
}
```

- Workspace I/O goes only through `api('/api/desktop/files?…')` and `api('/api/desktop/file…')` (recon-desktop.md).
- A project lists at most 200 `.bas` files, recursively, plus `wasbas.json`.
- Readonly: `create`, `save`, `createFile` and `copyExample` reject with `Error('readonly')`.

### 8.4 Examples panel (Part D)

```js
WasBasIDE.createExamples(host, { api, t, lang, onOpen }) → { refresh() → Promise<void>, dispose() }
```

`onOpen(detail)` fires with the `GET /api/wasbas/examples/<id>` body.

### 8.5 App root and templates (Part D)

`window.WasBasApp = { render(container, windowId, ctx), dispose(windowId), open(windowId, launch) }`.
- **Context:** `ctx` from the routing branch is `{ esc, t, api, readonly, notify, lang, isActive, setWindowBeforeClose, openApp, confirmDialog, promptDialog }`.
- **Launch:** `launch` is `{path}` (a `.bas` file or a `WasBas/<name>` folder), from the file manager or from the agent's `open_app` (generic `path` pass-through, recon-desktop.md §6).
- **Layout:**
  - toolbar: Run, Stop, Restart, profile, Format, Save, Fullscreen, status;
  - left panel (220 px): projects tree and examples;
  - centre: editor with file tabs;
  - right: runner pane, 45 % width;
  - bottom panel (200 px): Console, Problems, Output.
- **Shortcuts:** F5 run, Shift+F5 stop, Ctrl+S save, Shift+Alt+F format, F12 definition.
- **Unsaved changes:** `setWindowBeforeClose` asks before closing a window with unsaved changes.

Templates:
- `wasbas.json` = `{\n  "entry": "src/main.bas"\n}\n`
- `src/main.bas` = `' <name>\nPrint "Hello, WasBas!"\n`

### 8.6 Clarifications from Part D (accepted)

- **`.bas` reaches WasBas in three main-bundle files:** `session-runtime.js` `defaultAppForExtension` (fallback `bas` → `wasbas`; a user's `files.default_apps` entry still wins), `editor-filemenu.js` (Files window `openFile`) and `file-associations-runtime.js` `resolveCandidates` ("Open with": WasBas, Code Studio, Editor). D7's BLOCKED guard therefore covers every `desktopMainParts` file, `scripts/build-ui-bundles.js` and `main.bundle.js`.
- **Routing ctx** gains `updateWindowContext(windowId, patch)` (calls `scheduleSessionPersist`). The root stores the open project as `context.path`, so a restored window reopens it (P2-12). The `openApp` reuse branch forwards `context.path` to `WasBasApp.open(windowId, {path})`.
- **Frozen loader order:** `wasbas-lang.js, wasbas-editor.js, wasbas-check.js, wasbas-run.js, wasbas-project.js, wasbas-console.js, wasbas-examples.js, wasbas.js`. No module reads another module's `WasBasIDE` export while its own script is evaluated, only when a factory runs.
- **`desktop.app_wasbas`** lands in D1 with the BuiltinApps row (all 16 desktop lang files).
- **Part D Node checks:** `scripts/wasbas/test-desktop-projects.mjs` and `test-desktop-console.mjs` run on their own; they are not wired into `scripts/test-wasbas.mjs`.
- **`getFiles().entry` is always `""`**, so the P1 entry rule applies (manifest entry, else `src/main.bas`, else `main.bas`, else the only `.bas` file). A manifest naming a missing file reports WB6004.
- **Additive projects fields (§8.3):** `open()` also returns `truncated`; `save()` and `createFile()` also return `path` (differs after "keep both"); the object gains `freeName(base)`; the module also publishes `WasBasIDE.projectUtil`.
- **Copy locales:** the 14 byte copies of `en.json` are made with one `cp` loop; the i18n test asserts byte equality.
- **D1 guard:** `internal/desktop/types.go`, `internal/desktop/service_media.go` and `ui/lang/desktop/*.json` get a `git diff --quiet` guard before D1 edits them.
- **D1 impact HIGH acknowledged:** `isDesktopTextReadable` reports HIGH, because its one caller `Service.ReadFile` is a hub (4 modules). The edit adds one extension to the text list and nothing else; the coordinator acknowledges it, as for the Part G hubs in §4.8.

## 9. Demo programs (Part E)

### 9.1 The ten demos

Each demo is an original work. Ids and their order:

| # | id | Shows | Input in its test |
|---|---|---|---|
| 1 | `mandelbrot` | Double math, nested loops, 16 colours with `Color`, `Locate`: a coloured 80×24 ASCII Mandelbrot, then the elapsed `Timer` | — |
| 2 | `primes` | Boolean arrays, integer loops, speed: sieve of Eratosthenes to 2,000,000, counts per decade, the largest prime, elapsed time | — |
| 3 | `life` | 2D arrays with wrap-around, animation with `Locate`/`Sleep`, `InKey` to quit: Conway's Game of Life with a glider gun, 120 generations | keys `"q"` read after the last generation |
| 4 | `hanoi` | Recursion and text animation: Towers of Hanoi with 6 discs drawn as bars, every move animated | — |
| 5 | `queens` | Backtracking recursion: all solutions of N-Queens for N = 1…10 in a table, plus the first board for N = 8 drawn | — |
| 6 | `sortlab` | `TYPE` records, procedures with ByRef, its own LCG random numbers: 5 sort algorithms on the same 3,000 records, counts of comparisons and swaps, and a bar chart | — |
| 7 | `pidigits` | Long arithmetic in arrays: 1,000 digits of π with a spigot algorithm, printed in blocks of 10 | — |
| 8 | `calc` | String parsing and a recursive-descent parser: an interactive calculator with variables, `sqr sin cos abs int`, precedence, `^`, error messages, `quit` | stdin script of ≥ 8 lines |
| 9 | `adventure` | `DATA/READ` world, `TYPE` rooms, `Select Case` verbs, `UCase`/`InStr`/`Mid`: a small text adventure with 6 rooms, items and a goal | stdin walkthrough that wins |
| 10 | `snake` | Real-time input: Snake in the console with `InKey` (arrows and WASD), `Sleep` ticks, its own LCG for food, a score, and a game-over screen | keys that steer and finally crash into a wall |

### 9.2 Rules for every demo

- **Language and size:**
  - P1 subset only (P1 §2), in the default dialect. `Option Explicit` is on by default, so every variable is declared.
  - ≤ 300 lines.
- **Comments:**
  - a header comment block with the title and what it shows (English);
  - comments in English, and comments that explain the interesting parts.
- **Determinism:**
  - No `Rnd`; use the demo's own LCG with a fixed seed, so output is identical on every host.
  - `Timer` values are printed only as elapsed times. Headless they are 0, because the virtual clock moves only through `Sleep`.
- **Runtime:**
  - Headless with its test input, every demo ends by itself (`done`) in ≤ 30,000,000 IR steps at L1, and the whole demo test runs in ≤ 10 s.
  - The browser build of the same source runs it at wasm speed.
- **Screen:** ≤ 80 columns, ≤ 25 rows. Box-drawing characters (U+2500 block) are allowed; the screen holds UTF-16 code units.
- **Wait at the end:** `Sleep` without an argument before the program ends is allowed (it returns at once headless).

### 9.3 Test files (not embedded)

- `internal/wasbas/examples/<id>/expect.out` — the exact stdout stream (P1 §8.1 rules).
- `expect.json` (optional) — `{"stdin":["…"],"keys":"…","max_steps":N}`. JSON escapes give the control characters, e.g. `"\u0000H"`. The Write-tool rule from P1 §11 applies: write them as the six characters `\u0000` inside JSON, which the JSON decoder turns into U+0000.
- `expect.screen` (optional) — the final screen (P1 §6.5).

**Goldens.** The expected files are generated once with `go test ./internal/wasbas/examples -run TestDemos -update`, then reviewed. Review checklist:
- primes count below 2,000,000 = 148,933;
- N-Queens counts 1, 0, 0, 2, 10, 4, 40, 92, 352, 724;
- π starts `3.1415926535 8979323846`;
- Hanoi move count 63;
- each calc result matches the arithmetic;
- the adventure ends with its win text.

After review, Node cross-checks the same files against the wasm (section 9.4). This replaces "derive by reasoning" (P1 §8.1), because demo output is too large to derive by hand.

**`examples_test.go`** (`TestDemos`), per demo:
- interpreter L1 with the test input → stop `done`, stdout equals `expect.out`, and the screen equals `expect.screen` if that file exists;
- L2 IDE-Run with chaos seed 1 → the same;
- `compiler.Build` for Debug, IDE and Release → no error diagnostics;
- `meta.json` is valid, ids are unique, and the orders are 1..10.

**`TestExamplesAPI`:** `List("de")` and `Get` return the German titles; an unknown id gives `ok == false`.

### 9.4 Node stage (`scripts/test-wasbas.mjs`)

After the conformance stage, for each demo:
1. Run `wasbas-dev build --profile <p> -o <tmp>/<id>-<p>.wasm --map <tmp>/<id>-<p>.map.json internal/wasbas/examples/<id>` for `debug`, `ide` and `release`.
2. `runModule(bytes, {stdin, keys, debugMap})`.
3. The stop must be `done` and stdout must equal `expect.out`.

The summary line becomes `wasbas: <cases> cases, <runs> runs, <demos> demos OK`.

## 10. Frozen i18n keys used by Parts C and F

Part D writes these into `ui/lang/wasbas/en.json` and `de.json` (and the EN copies), with exactly this text. Placeholders use `{name}`.

| key | en | de |
|---|---|---|
| `wasbas.run.building` | Building… | Wird übersetzt… |
| `wasbas.run.running` | Running | Läuft |
| `wasbas.run.input` | Waiting for input | Wartet auf Eingabe |
| `wasbas.run.sleeping` | Sleeping | Pausiert |
| `wasbas.run.waiting_key` | Press a key | Taste drücken |
| `wasbas.run.idle` | Ready | Bereit |
| `wasbas.run.done` | Program finished (exit code {code}) | Programm beendet (Exit-Code {code}) |
| `wasbas.run.stopped` | Program stopped | Programm angehalten |
| `wasbas.run.replaced` | The runner did not respond and was restarted | Der Runner reagierte nicht und wurde neu gestartet |
| `wasbas.run.error` | Runtime error {number}: {message} (line {line}) | Laufzeitfehler {number}: {message} (Zeile {line}) |
| `wasbas.run.trap` | The program crashed: {detail} | Das Programm ist abgestürzt: {detail} |
| `wasbas.run.build_failed` | Build failed with {count} errors | Übersetzung mit {count} Fehlern gescheitert |
| `wasbas.run.ready_timeout` | The runner did not start | Der Runner ist nicht gestartet |
| `wasbas.run.network_error` | The server could not be reached | Der Server ist nicht erreichbar |
| `wasbas.editor.checking` | Checking… | Prüfe… |
| `wasbas.editor.problems` | {count} problems | {count} Probleme |
| `wasbas.editor.no_definition` | No definition found | Keine Definition gefunden |
| `wasbas.editor.format_failed` | Fix the syntax errors before formatting | Vor dem Formatieren die Syntaxfehler beheben |
| `wasbas.editor.formatted` | Formatted | Formatiert |
| `wasbas.editor.kind_keyword` | keyword | Schlüsselwort |
| `wasbas.editor.kind_type` | type | Typ |
| `wasbas.editor.kind_builtin` | builtin | eingebaut |
| `wasbas.editor.kind_variable` | variable | Variable |
| `wasbas.editor.kind_constant` | constant | Konstante |
| `wasbas.editor.kind_parameter` | parameter | Parameter |
| `wasbas.editor.kind_sub` | sub | Sub |
| `wasbas.editor.kind_function` | function | Function |
| `wasbas.editor.kind_field` | field | Feld |
| `wasbas.editor.kind_label` | label | Sprungmarke |
| `wasbas.editor.parameters` | Parameters | Parameter |
| `wasbas.editor.returns` | Returns {type} | Gibt {type} zurück |
| `wasbas.editor.example` | Example | Beispiel |
| `wasbas.editor.load_failed` | The editor could not be loaded | Der Editor konnte nicht geladen werden |

**More keys:**
- Part D adds its own keys under `wasbas.app.*`, `wasbas.project.*`, `wasbas.examples.*`, `wasbas.console.*`, `wasbas.toolbar.*`, plus `wasbas.diag.WB…` (all 81 catalog codes after WB5008) and `wasbas.rt.<n>` (every number `diag.RuntimeMessage` knows).
- `desktop.app_wasbas` = `WasBas` in all 16 `ui/lang/desktop/*.json`.

**`ui/desktop_wasbas_i18n_test.go` asserts:**
- all 16 files exist and parse;
- `en`/`de` hold every key above;
- each `en` `wasbas.diag.<code>` equals the Go catalog template (`diag.Lookup`);
- `de` uses the same `{placeholders}`;
- the 14 other locales equal `en.json` byte for byte.

## 11. Conventions and commands

- **P1 §11 applies** (commands, code rules, the Write-tool `\u` rule, CRLF normalization, no `windows`/`macos` file names).
- **Go tests:**
  - per package: `go test ./internal/wasbas/<pkg>/ -count=1`;
  - server: `go test ./internal/server -run '(?i)wasbas' -count=1`;
  - agent: `go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync|AllBuiltinNativeToolsAreDiscoverableByCategory|ToolCategoryNamesAreNativeSchemas)' -count=1`;
  - tools: `go test ./internal/tools -run '(?i)wasbas' -count=1`;
  - audit: `go test ./internal/audit -run '(?i)(wasbas|ToolPermissionMatrix|Manual)' -count=1`;
  - desktop: `go test ./internal/desktop -run '(?i)wasbas' -count=1`;
  - ui: `go test ./ui -run '(?i)(wasbas|CodeMirrorBundle|LineBudget|HardcodedUIToasts|NoLiteralTranslationFallbacks|StaticI18nKeysExistInEnglishBundle|ShippedWebAssetsLoadNothingExternal|DesktopAppMaterials)' -count=1`.
- **Known foreign failures on main** (not WasBas; report, do not fix): `ui TestFrontend_StaticI18nKeysExistInEnglishBundle` from `svg-magic.js`; `internal/audit` diskmanagement and systemguard tests.
- **Bundles:**
  - `npm run build:codemirror` (Part F) and `npm run build:ui` + `npm run check:ui` (Part D) are the only builds.
  - Before running one, check that its output file and every input file this part did not write are clean (`git diff --quiet --`). Otherwise report BLOCKED.
- **JS:**
  - no `alert/confirm/showToast` with literal text;
  - no `t('k', 'literal')` or `t('k') || 'literal'`;
  - every literal `t('…')` key exists in `ui/lang/wasbas/en.json` (or `ui/lang/desktop/en.json`).
- **CSS:**
  - `ui/css/desktop-app-wasbas.css`: selectors start with `.wb-`; it uses `--vd-mat-*` tokens with fallbacks, has no hex or rgb literals except inside `var()` fallbacks, no `url(`, no `@import`, and a reduced-motion block.
  - `ui/css/wasbas-runner.css` is outside the desktop shell. It holds the 16 console colours as literals (`--wb-c0` … `--wb-c15`, CGA palette).

## 12. Commit procedure

- **P1 §12 applies unchanged:** `C:/disposable/wasbas/commit-paths.sh`, detect-changes before every commit, never `git add`/`commit`/`stash`.
- **Impact analysis** (GitNexus `impact` upstream) is required before editing any existing Go function or JS function in P2:
  - the P1 stage entry points and `guarded`;
  - `ident`, `FromFiles`, `Load`;
  - the server, agent and desktop registration functions.
  The executor reports the risk level and stops on HIGH or CRITICAL.
- **Commit message types:** `feat`, `fix`, `test`, `docs`, `build`, `ci`, scope `(wasbas)`.

## 13. Task index, dependencies and batches

Tasks are numbered per part (A1…, B1…). Within a part they run in order. Within a batch, different parts run in parallel. The part writers keep each task to one coherent change of 1–6 files, with a test.

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| A | A1 `ValidatePath` + `FromFiles` + `Load` LimitReader · A2 poisoned Const (sema) · A3 compile slots + WB5008 · A4 stage `…Context` entry points + checks + cancel test · A5 lexer spellings + `format` indentation and case · A6 `format` safety check, refusal, idempotence · A7 `reference.JSON` · A8 `reference.Search` + topics · A9 `service` (Project, Check, Build, Format, ParseProfile) · A10 `service.Run` + run slots |
| B | B1 handler helpers + check/build/format · B2 reference + examples · B3 runner page + CSP + `allowDesktopIframe` · B4 `isDesktopScopedAPIPath` + registration + mux-level test |
| C | C1 console attributes + unit checks · C2 `keyCodeUnits` + `screen-view.js` (+ `test-runner-unit.mjs`) · C3 `runner.js` driver · C4 `wasbas-runner.css` · C5 `wasbas-run.js` |
| D | D1 BuiltinApps row + icon + desktop test · D2 lang files (16 + desktop app names) + i18n test · D3 CSS · D4 `wasbas-project.js` · D5 `wasbas-console.js` · D6 `wasbas-examples.js` · D7 core registration edits + `main.bundle.js` + registration test · D8 `wasbas.js` app root · D9 browser smoke test |
| E | E1 `examples` package + 2 demos + tests · E2–E5 two demos each · E6 Node stage |
| F | F1 CodeMirror exports + bundle + export test · F2 `wasbas-lang.js` (+ `scripts/wasbas/test-editor-unit.mjs`) · F3 `wasbas-editor.js` · F4 `wasbas-check.js` (live check, lint, completion, hover, F12, format) |
| G | G1 `tools.ExecuteWasBas` check/run/docs · G2 `wasbas_workspace.go`: save/open + gates · G3 action policy, A2A role policy, audit row · G4 schema, args, dispatch · G5 registration, category, search terms, manual + discovery tests |

**Batches:**

| Batch | Tasks | Needs |
|---|---|---|
| 1 | A1–A4, C1–C2, D1, E1, F1 | P1 only |
| 2 | A5–A8, C3–C4, D2–D3, E2–E5, F2–F3 | batch 1 |
| 3 | A9–A10, B1–B4 (B1 and B2 need A9, A7, E1), C5, D4–D6, E6, F4, G1–G5 (G needs A9–A10, A8) | batch 2 |
| 4 | D7, D8 | batch 3 |
| 5 | D9 (browser smoke) | all |

**After each batch:**
- `go test ./internal/wasbas/... -count=1`;
- the commands of the batch's tasks;
- `npm run test:wasbas` from batch 2 on.

## 14. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Foreign uncommitted edits in shared core files or bundles | BLOCKED rule (P2-27, section 11). The coordinator re-runs that task later. |
| The iframe shares the main thread; a Release run cannot be stopped by fuel | 8 ms slices in IDE/Debug; replace the iframe after 500 ms (section 6.4). |
| CodeMirror bundle rebuild changes unrelated bytes | Additive exports only; the export test lists the names; the rebuild is checked with `git diff --stat` (one file). |
| Demo goldens hide a wrong result | Review checklist (section 9.3) plus the Node cross-check of all three profiles. |
| Cooperative cancellation misses a slow path | The slot cap bounds leaked work to `Slots` goroutines; the cancel test covers the pipeline end to end. |
| i18n keys drift between parts | Section 10 freezes the keys Parts C and F use; the i18n test checks them. |
| `module-loader.js` line budget | D7 adds two lines and needs at most 1097 before it (1095 at 9fc9d2d36). On 2026-12-05 the live checkout had 1113 because of foreign uncommitted edits, so D7 Step 1 stops BLOCKED until those land or the loader is split outside P2. |

## 15. Dry run (2026-12-05)

Every task of parts A–G was applied in a clean scratch worktree at 9fc9d2d36 and its checks were run:
- Go: all `internal/wasbas` packages, `internal/server` (WasBas, bearer, scope, routes), `internal/tools` (13 WasBas tests), `internal/agent`, `internal/prompts`, `internal/desktop`, `internal/desktopstore` and the `ui` WasBas guards pass. vet and gofmt are clean.
- Node: `npm run test:wasbas` passes 203 cases, 1240 runs and all 10 demos, plus the runtime, runner and editor unit checks (35, 21 and 21).
- Browser: `TestWasBasAppBrowser` (exit criterion 1) passes three times in a row, about 5 s each.
- Plan text: applying the assembled plans to a second clean worktree gives the same bytes in all 148 hand-written files. Only generated files differ: the demo goldens (regenerated with `-update`, which gives identical bytes) and the two bundles built by `npm`.
- Real bugs the dry run found and fixed in the plan text: `.bas` was not text-readable on the server (D1, P2-28); `runner.js` booted before `#wb-screen` existed, so `wb:ready` was never posted (C3); the agent tool output lacked `steps` (G1); a header comment broke the one-assignment check of `wasbas.js` (D8). The others were gofmt alignment, test expectations and a flaky cancel bound (A4). The full list is in `C:/disposable/wasbas/dry2/FIXES.md`.
- Failures already on main at 9fc9d2d36, not caused by WasBas: the line budget (synth-studio-model.js, sysworld-foliage.js), app materials CSS (synth-studio-tracker, systemguard, disk-management), 16 svg-magic i18n keys and the svg_magic name in cs.json, audit route/subprocess/network inventories (svg_magic, systemguard, diskmanagement), the release PowerShell fixture, gofmt in four agent/tools files.
