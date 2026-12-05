# WasBas P1 — Part D: Facade, CLI, Runtime and Node Harness

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the WasBas P1 pipeline its entry points and its second host. This part adds the `compiler` facade (Part 0 §4.11), the developer CLI `cmd/wasbas-dev` (§9), the DOM-free JS runtime `ui/js/wasbas/runtime/{core,console}.js` (§5, §6), the Node host and harness (§10) with the ≥ 20,000-value number cross-check, the feature probes, `documentation/wasbas.md` § Internals, the `test:wasbas` script and the CI step.

**Architecture:**
- `compiler` is the only package that knows the stage order: `sema.CheckProject → lower.Program → ir.Verify → opt.Run → resume.Lower → ir.Verify → codegen.Emit → wasm.Validate → size check`.
- Each public call runs its stages in one goroutine through `guarded`. That helper turns a panic into WB9001 and an expired 5 s deadline into WB5006, so callers always get diagnostics and never a panic.
- The CLI keeps one file per command group. Every file registers its commands in `init`, so `main.go` is written once.
- The JS runtime is two classic IIFE scripts on `globalThis.WasBasRuntime`:
  - `core.js` provides the error classes, the number formatting identical to Go `numfmt`, the host factory and the 18 core imports;
  - `console.js` provides the screen model identical to Go `host/screen.go` and the 8 console imports.
- `scripts/wasbas/node-host.mjs` loads both scripts with `vm.runInThisContext` and drives `wb_main`/`wb_resume` with the fake scheduler.
- `scripts/test-wasbas.mjs`:
  1. asserts WasmGC;
  2. runs the runtime unit tests;
  3. builds the CLI once;
  4. cross-checks the number corpus;
  5. runs every conformance case for every build;
  6. checks the line budgets.

**Tech Stack:** Go 1.27.4 (standard library only), Node ≥ 22 (`node:vm`, `node:child_process`, `node:assert/strict`), no npm dependencies, no V8 flags.

**Imports beyond the Part 0 DAG line:** `cmd/wasbas-dev` also imports `internal/wasbas/source`. It is the lowest layer, so the layering rule still holds. The import is needed to build a `*source.File` for `dump`.

**Files (all owned by Part D per Part 0 §3):**

| Path | Task |
|---|---|
| `internal/wasbas/compiler/compiler.go`, `compiler_test.go` | D1 |
| `cmd/wasbas-dev/main.go`, `check.go`, `main_test.go` | D2 (`main_test.go` grows in D3, D4) |
| `cmd/wasbas-dev/build.go` | D3 |
| `cmd/wasbas-dev/suite.go`, `numcorpus.go` | D4 |
| `ui/js/wasbas/runtime/core.js` | D5 |
| `ui/js/wasbas/runtime/console.js` | D6 |
| `scripts/wasbas/test-runtime-unit.mjs` | D5, rewritten in D6, D7 |
| `scripts/wasbas/node-host.mjs` | D7 |
| `scripts/test-wasbas.mjs`, `package.json` (edit) | D8 |
| `scripts/wasbas/feature-probes.json`, `feature-probe.mjs`, `feature-probe.html` | D9 |
| `documentation/wasbas.md` | D10 |
| `.github/workflows/security-gates.yml` (edit) | D11 |

**Commit step (every task):**
1. From the repo root run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. Re-run it while it reports `partial: true` or `truncated: true`.
2. Report the affected symbols. Only symbols in `internal/wasbas/compiler` or `cmd/wasbas-dev` may appear as changed by this part.
3. Commit with `bash C:/disposable/wasbas/commit-paths.sh`.

All Part D files are new except `package.json` and the workflow, and those two contain no Go symbols. So `impact` is not required (Part 0 §12).

---

### Task D1: Compiler facade

**Files:**
- Create: `internal/wasbas/compiler/compiler_test.go`
- Create: `internal/wasbas/compiler/compiler.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/compiler/compiler_test.go`
```go
package compiler

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

const helloSrc = "Dim n As Integer\nn = 2\nPrint \"Hello\"; n\n"

func hello() *project.Project { return project.Single("main.bas", helloSrc) }

func hasCode(ds []diag.Diagnostic, code diag.Code) bool {
	for _, d := range ds {
		if d.Code == code {
			return true
		}
	}
	return false
}

func TestCheckReportsUndeclaredName(t *testing.T) {
	res := Check(context.Background(), project.Single("main.bas", "Print x\n"))
	if res.Sema == nil || res.FileSet == nil {
		t.Fatal("Check must return the sema result and a file set")
	}
	if !diag.HasErrors(res.Diagnostics) || !hasCode(res.Diagnostics, "WB2001") {
		t.Fatalf("want WB2001, got %v", res.Diagnostics)
	}
}

func TestCheckCleanProgram(t *testing.T) {
	res := Check(context.Background(), hello())
	if diag.HasErrors(res.Diagnostics) {
		t.Fatalf("unexpected errors: %v", res.Diagnostics)
	}
}

func TestIRLevels(t *testing.T) {
	cases := []struct {
		level   ir.Level
		profile ir.Profile
		want    ir.Profile
	}{
		{ir.L0, ir.ProfileNone, ir.ProfileNone},
		{ir.L1, ir.ProfileRelease, ir.ProfileNone},
		{ir.L2, ir.ProfileDebug, ir.ProfileDebug},
		{ir.L2, ir.ProfileIDERun, ir.ProfileIDERun},
		{ir.L2, ir.ProfileRelease, ir.ProfileRelease},
		{ir.L2, ir.ProfileNone, ir.ProfileIDERun},
	}
	for _, c := range cases {
		res := IR(context.Background(), hello(), c.level, c.profile)
		if res.Module == nil {
			t.Fatalf("%v/%v: no module: %v", c.level, c.profile, res.Diagnostics)
		}
		if res.Module.Level != c.level || res.Module.Profile != c.want {
			t.Fatalf("%v/%v: got level %v profile %v", c.level, c.profile, res.Module.Level, res.Module.Profile)
		}
		if err := ir.Verify(res.Module); err != nil {
			t.Fatalf("%v/%v: verify: %v", c.level, c.profile, err)
		}
	}
}

func TestBuildAllProfiles(t *testing.T) {
	for _, prof := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		res := Build(context.Background(), hello(), prof)
		if diag.HasErrors(res.Diagnostics) || res.Wasm == nil {
			t.Fatalf("%v: build failed: %v", prof, res.Diagnostics)
		}
		if res.Profile != prof || !strings.HasPrefix(string(res.Wasm), "\x00asm") {
			t.Fatalf("%v: bad module header or profile %v", prof, res.Profile)
		}
		if err := wasm.Validate(res.Wasm); err != nil {
			t.Fatalf("%v: validate: %v", prof, err)
		}
		var m struct {
			Version int
			Profile string
			Stmts   [][5]int
		}
		if err := json.Unmarshal(res.DebugMap, &m); err != nil {
			t.Fatalf("%v: debug map: %v", prof, err)
		}
		if m.Version != 1 || m.Profile != prof.String() || len(m.Stmts) == 0 {
			t.Fatalf("%v: debug map %+v", prof, m)
		}
		if len(res.Modules) == 0 || res.Modules[0] != "core" || !slices.Contains(res.Modules, "console") {
			t.Fatalf("%v: modules %v", prof, res.Modules)
		}
		if !slices.Contains(res.Imports, "wb.print_str") {
			t.Fatalf("%v: imports %v", prof, res.Imports)
		}
	}
}

func TestBuildErrorsGiveNoWasm(t *testing.T) {
	res := Build(context.Background(), project.Single("main.bas", "Print x\n"), ir.ProfileIDERun)
	if res.Wasm != nil || !hasCode(res.Diagnostics, "WB2001") || res.FileSet == nil {
		t.Fatalf("want no wasm and WB2001, got %v", res.Diagnostics)
	}
}

func TestDeadlineGivesWB5006(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), -time.Second)
	defer cancel()
	if res := Check(ctx, hello()); !hasCode(res.Diagnostics, "WB5006") || res.FileSet == nil {
		t.Fatalf("Check: %v", res.Diagnostics)
	}
	if res := IR(ctx, hello(), ir.L1, ir.ProfileNone); res.Module != nil || !hasCode(res.Diagnostics, "WB5006") {
		t.Fatalf("IR: %v", res.Diagnostics)
	}
	if res := Build(ctx, hello(), ir.ProfileIDERun); res.Wasm != nil || !hasCode(res.Diagnostics, "WB5006") {
		t.Fatalf("Build: %v", res.Diagnostics)
	}
}

func TestSizeLimitGivesWB5007(t *testing.T) {
	old := wasmLimit
	wasmLimit = 16
	t.Cleanup(func() { wasmLimit = old })
	res := Build(context.Background(), hello(), ir.ProfileRelease)
	if res.Wasm != nil || !hasCode(res.Diagnostics, "WB5007") {
		t.Fatalf("want WB5007, got %v", res.Diagnostics)
	}
}

func TestGuardedPanicGivesWB9001(t *testing.T) {
	v, ds := guarded(context.Background(), func() int { panic("boom") })
	if v != 0 || len(ds) != 1 || ds[0].Code != "WB9001" || !strings.Contains(ds[0].Message, "boom") {
		t.Fatalf("got %v %v", v, ds)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```powershell
go test ./internal/wasbas/compiler/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/compiler [build failed]` with `undefined: Check` (and `IR`, `Build`, `guarded`, `wasmLimit`).

- [ ] **Step 3: Implement the facade**

File: `internal/wasbas/compiler/compiler.go`
```go
// Package compiler is the WasBas facade (Part 0 §4.11). It runs the frontend, the IR
// pipeline and the wasm backend under the compile deadline and the module size limit,
// and reports every failure as a diagnostic: verifier failures as WB9002, panics as
// WB9001, an expired deadline as WB5006, a rejected module as WB9003 and an oversized
// module as WB5007.
package compiler

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"aurago/internal/wasbas/codegen"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/wasm"
)

const (
	// Deadline bounds one Check, IR or Build call (WB5006).
	Deadline = 5 * time.Second

	// MaxWasmBytes bounds the emitted module (WB5007).
	MaxWasmBytes = 32 << 20
)

// wasmLimit is the module size limit Build enforces; tests lower it to reach WB5007.
var wasmLimit = MaxWasmBytes

// CheckResult is the outcome of Check. FileSet is never nil. Sema is nil only when the
// deadline expired or the checker panicked.
type CheckResult struct {
	FileSet     *source.FileSet
	Sema        *sema.Result
	Diagnostics []diag.Diagnostic
}

// Check runs sema.CheckProject under the deadline.
func Check(ctx context.Context, p *project.Project) *CheckResult {
	ctx, cancel := context.WithTimeout(ctx, Deadline)
	defer cancel()
	res, ds := guarded(ctx, func() *sema.Result { return sema.CheckProject(p) })
	out := &CheckResult{FileSet: source.NewFileSet(), Diagnostics: ds}
	if res == nil {
		return out
	}
	if res.FileSet != nil {
		out.FileSet = res.FileSet
	}
	out.Sema = res
	out.Diagnostics = res.Diags
	return out
}

// IRResult is the outcome of IR. Module is nil whenever any diagnostic is an error.
type IRResult struct {
	FileSet     *source.FileSet
	Module      *ir.Module
	Diagnostics []diag.Diagnostic
}

// IR: L0 = lower; L1 = lower+opt; L2 = lower(+opt unless profile == ProfileDebug)+resume(profile).
// profile is ignored below L2; ProfileNone at L2 means ProfileIDERun.
// Verifier errors → WB9002; panics → WB9001; deadline → WB5006.
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult {
	ctx, cancel := context.WithTimeout(ctx, Deadline)
	defer cancel()
	st, ds := guarded(ctx, func() *stages { return runStages(ctx, p, level, profile) })
	out := &IRResult{FileSet: source.NewFileSet(), Diagnostics: ds}
	if st == nil {
		return out
	}
	if st.fs != nil {
		out.FileSet = st.fs
	}
	out.Module = st.mod
	out.Diagnostics = st.diags
	return out
}

// BuildResult is the outcome of Build. Wasm is nil whenever any diagnostic is an error.
type BuildResult struct {
	FileSet     *source.FileSet
	Profile     ir.Profile
	Wasm        []byte
	DebugMap    []byte
	Modules     []string
	Imports     []string
	Sizes       codegen.Sizes
	Diagnostics []diag.Diagnostic
}

// Build = IR(L2, profile) → codegen.Emit → wasm.Validate (failure → WB9003) → size check (WB5007).
// ProfileNone means ProfileIDERun. The name section is emitted for Debug and IDE-Run only.
func Build(ctx context.Context, p *project.Project, profile ir.Profile) *BuildResult {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	ctx, cancel := context.WithTimeout(ctx, Deadline)
	defer cancel()
	b, ds := guarded(ctx, func() *BuildResult { return runBuild(ctx, p, profile) })
	if b == nil {
		return &BuildResult{FileSet: source.NewFileSet(), Profile: profile, Diagnostics: ds}
	}
	return b
}

// stages is what one pipeline run produced: the file set, the module (nil unless every
// stage succeeded) and all diagnostics in stage order.
type stages struct {
	fs    *source.FileSet
	mod   *ir.Module
	diags []diag.Diagnostic
}

func (s *stages) fail(d diag.Diagnostic) *stages {
	s.diags = append(s.diags, d)
	s.mod = nil
	return s
}

// runStages runs the IR stages in order and stops at the first stage that fails.
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *stages {
	res := sema.CheckProject(p)
	st := &stages{fs: res.FileSet, diags: append([]diag.Diagnostic(nil), res.Diags...)}
	if res.HasErrors() {
		return st
	}
	if level > ir.L2 {
		return st.fail(internalDiag(fmt.Sprintf("unknown IR level %d", int(level))))
	}
	if ctx.Err() != nil {
		return st.fail(deadlineDiag())
	}
	m, lowerDiags := lower.Program(res)
	st.diags = append(st.diags, lowerDiags...)
	if diag.HasErrors(lowerDiags) {
		return st
	}
	if m == nil {
		return st.fail(internalDiag("lower returned no module"))
	}
	if err := ir.Verify(m); err != nil {
		return st.fail(verifyDiag("lower", err.Error()))
	}
	if level == ir.L0 {
		st.mod = m
		return st
	}
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	if level == ir.L1 || profile != ir.ProfileDebug {
		if ctx.Err() != nil {
			return st.fail(deadlineDiag())
		}
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			pass, detail, ok := strings.Cut(err.Error(), ": ")
			if !ok {
				pass, detail = "opt", err.Error()
			}
			return st.fail(verifyDiag(pass, detail))
		}
	}
	if level == ir.L1 {
		st.mod = m
		return st
	}
	if ctx.Err() != nil {
		return st.fail(deadlineDiag())
	}
	if err := resume.Lower(m, resume.Options{Profile: profile}); err != nil {
		return st.fail(verifyDiag("resume", err.Error()))
	}
	if err := ir.Verify(m); err != nil {
		return st.fail(verifyDiag("resume", err.Error()))
	}
	st.mod = m
	return st
}

// runBuild runs the L2 pipeline, then emits, validates and size-checks the module.
func runBuild(ctx context.Context, p *project.Project, profile ir.Profile) *BuildResult {
	st := runStages(ctx, p, ir.L2, profile)
	out := &BuildResult{FileSet: st.fs, Profile: profile, Diagnostics: st.diags}
	if out.FileSet == nil {
		out.FileSet = source.NewFileSet()
	}
	if st.mod == nil {
		return out
	}
	fail := func(d diag.Diagnostic) *BuildResult {
		out.Diagnostics = append(out.Diagnostics, d)
		return out
	}
	if ctx.Err() != nil {
		return fail(deadlineDiag())
	}
	emitted, err := codegen.Emit(st.mod, codegen.Options{Profile: profile, NameSection: profile != ir.ProfileRelease})
	if err != nil {
		return fail(internalDiag("codegen: " + err.Error()))
	}
	if emitted == nil {
		return fail(internalDiag("codegen returned no output"))
	}
	if err := wasm.Validate(emitted.Wasm); err != nil {
		return fail(validateDiag(err.Error()))
	}
	if len(emitted.Wasm) > wasmLimit {
		return fail(sizeDiag(wasmLimit))
	}
	mapJSON := []byte("null")
	if emitted.DebugMap != nil {
		j, err := emitted.DebugMap.JSON()
		if err != nil {
			return fail(internalDiag("debug map: " + err.Error()))
		}
		mapJSON = j
	}
	out.Wasm = emitted.Wasm
	out.DebugMap = mapJSON
	out.Modules = emitted.Modules
	out.Imports = emitted.Imports
	out.Sizes = emitted.Sizes
	return out
}

// outcome carries the result of a guarded call across the goroutine boundary.
type outcome[T any] struct {
	val      T
	panicked bool
	detail   string
}

// guarded runs fn in its own goroutine. A panic becomes WB9001. An expired or cancelled
// ctx becomes WB5006 at once, even while fn is still running. Its result is then
// discarded; fn works only on data it owns.
func guarded[T any](ctx context.Context, fn func() T) (T, []diag.Diagnostic) {
	var zero T
	if ctx.Err() != nil {
		return zero, []diag.Diagnostic{deadlineDiag()}
	}
	ch := make(chan outcome[T], 1)
	go func() {
		var o outcome[T]
		defer func() {
			if r := recover(); r != nil {
				o = outcome[T]{panicked: true, detail: fmt.Sprint(r)}
			}
			ch <- o
		}()
		o.val = fn()
	}()
	select {
	case o := <-ch:
		if o.panicked {
			return zero, []diag.Diagnostic{internalDiag("panic: " + o.detail)}
		}
		return o.val, nil
	case <-ctx.Done():
		return zero, []diag.Diagnostic{deadlineDiag()}
	}
}

func deadlineDiag() diag.Diagnostic {
	return diag.New("WB5006", source.Span{}, "limit", strconv.FormatInt(Deadline.Milliseconds(), 10))
}

func internalDiag(detail string) diag.Diagnostic {
	return diag.New("WB9001", source.Span{}, "detail", detail)
}

func verifyDiag(pass, detail string) diag.Diagnostic {
	return diag.New("WB9002", source.Span{}, "pass", pass, "detail", detail)
}

func validateDiag(detail string) diag.Diagnostic {
	return diag.New("WB9003", source.Span{}, "detail", detail)
}

func sizeDiag(limit int) diag.Diagnostic {
	return diag.New("WB5007", source.Span{}, "limit", strconv.Itoa(limit))
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```powershell
go test ./internal/wasbas/compiler/ -count=1
go vet ./internal/wasbas/compiler/
gofmt -l internal/wasbas/compiler
```
Expected: `ok  	aurago/internal/wasbas/compiler`, vet prints nothing, gofmt prints nothing.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): compiler facade with deadline, size limit and internal-error diagnostics" -- internal/wasbas/compiler/compiler.go internal/wasbas/compiler/compiler_test.go
```

---

### Task D2: CLI skeleton, `check`, `dump`, `ir`

**Files:**
- Create: `cmd/wasbas-dev/main_test.go`
- Create: `cmd/wasbas-dev/main.go`
- Create: `cmd/wasbas-dev/check.go`

- [ ] **Step 1: Write the failing test**

File: `cmd/wasbas-dev/main_test.go`
```go
package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type jsonDiag struct {
	Code string
	File string
}

type jsonDecl struct {
	Name string
	Kind string
}

type checkOutput struct {
	Diagnostics []jsonDiag
	Index       struct{ Decls []jsonDecl }
}

func runCLI(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func program(t *testing.T, src string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "prog.bas")
	writeFile(t, path, src)
	return path
}

func TestUsageErrors(t *testing.T) {
	if code, _, _ := runCLI(t); code != 2 {
		t.Fatalf("no args: exit %d, want 2", code)
	}
	if code, _, stderr := runCLI(t, "frobnicate"); code != 2 || !strings.Contains(stderr, "unknown command") {
		t.Fatalf("unknown command: exit %d stderr %q", code, stderr)
	}
	if code, _, _ := runCLI(t, "check"); code != 2 {
		t.Fatalf("check without PATH: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "check", filepath.Join(t.TempDir(), "missing.bas")); code != 2 {
		t.Fatalf("check of a missing file: exit %d, want 2", code)
	}
}

func TestCheckText(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", program(t, "Print x\n"))
	if code != 1 || !strings.Contains(stdout, "WB2001") || !strings.Contains(stdout, "prog.bas:1:") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	if code, stdout, _ := runCLI(t, "check", program(t, "Print 1\n")); code != 0 || stdout != "" {
		t.Fatalf("clean program: exit %d stdout %q", code, stdout)
	}
}

func TestCheckJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", "--json", program(t, "Dim a As Integer\na = 1\nPrint a\n"))
	if code != 0 || !strings.Contains(stdout, "\"diagnostics\":[]") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	var got checkOutput
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range got.Index.Decls {
		found = found || (d.Name == "a" && d.Kind == "variable")
	}
	if !found {
		t.Fatalf("index has no variable a: %+v", got.Index.Decls)
	}
	code, stdout, _ = runCLI(t, "check", program(t, "Print x\n"), "--json")
	if code != 1 {
		t.Fatalf("errors: exit %d", code)
	}
	got = checkOutput{}
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Diagnostics) == 0 || got.Diagnostics[0].Code != "WB2001" || got.Diagnostics[0].File != "prog.bas" {
		t.Fatalf("diagnostics %+v", got.Diagnostics)
	}
}

func TestDumpTokensAndAST(t *testing.T) {
	path := program(t, "Print 1\n")
	code, stdout, _ := runCLI(t, "dump", "--tokens", path)
	if code != 0 || !strings.Contains(stdout, "1:7 INT \"1\"") {
		t.Fatalf("tokens: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "dump", path)
	if code != 0 || !strings.Contains(stdout, "PrintStmt") {
		t.Fatalf("ast: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "dump", "--tokens", "--ast", path); code != 2 {
		t.Fatalf("--tokens --ast: exit %d, want 2", code)
	}
	code, _, stderr := runCLI(t, "dump", program(t, "Print (1\n"))
	if code != 1 || stderr == "" {
		t.Fatalf("parse error: exit %d stderr %q", code, stderr)
	}
}

func TestIRLevelsAndFunc(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	code, stdout, _ := runCLI(t, "ir", "--level", "0", path)
	if code != 0 || !strings.HasPrefix(stdout, "module ") || !strings.Contains(stdout, "level=L0") {
		t.Fatalf("L0: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--level", "2", "--profile", "release", path)
	if code != 0 || !strings.Contains(stdout, "level=L2 profile=release") {
		t.Fatalf("L2: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--func", "$main", path)
	if code != 0 || !strings.Contains(stdout, "func @$main(") {
		t.Fatalf("--func: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "ir", "--func", "Nope", path); code != 2 {
		t.Fatalf("unknown func: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", "--level", "3", path); code != 2 {
		t.Fatalf("bad level: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", program(t, "Print x\n")); code != 1 {
		t.Fatalf("compile error: exit %d, want 1", code)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```powershell
go test ./cmd/wasbas-dev/ -count=1
```
Expected: `FAIL aurago/cmd/wasbas-dev [build failed]` with `undefined: run`.

- [ ] **Step 3: Implement `main.go`**

File: `cmd/wasbas-dev/main.go`
```go
// Command wasbas-dev is the WasBas developer CLI (Part 0 §9):
//
//	wasbas-dev check [--json] PATH
//	wasbas-dev build --profile debug|ide|release -o OUT.wasm [--map OUT.map.json] PATH
//	wasbas-dev run [--level 0|1|2] [--profile debug|ide|release] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH
//	wasbas-dev ir [--level 0|1|2] [--profile debug|ide|release] [--func NAME] PATH
//	wasbas-dev dump [--tokens | --ast] PATH
//	wasbas-dev build-suite --out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX]
//	wasbas-dev numcorpus --out FILE [--seed N]
//
// PATH is a .bas file or a project directory. Each command file registers its commands in init.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"sort"
	"strings"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
)

// Exit codes (Part 0 §9).
const (
	exitOK       = 0
	exitCompile  = 1
	exitUsage    = 2
	exitInternal = 3
	exitRuntime  = 4
	exitStopped  = 5
)

// command is one subcommand: its usage line and its entry point.
type command struct {
	usage string
	run   func(args []string, stdout, stderr io.Writer) int
}

var commands = map[string]command{}

func register(name, usage string, fn func(args []string, stdout, stderr io.Writer) int) {
	commands[name] = command{usage: usage, run: fn}
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}

func run(args []string, stdout, stderr io.Writer) int {
	if len(args) == 0 {
		printUsage(stderr)
		return exitUsage
	}
	if args[0] == "help" || args[0] == "-h" || args[0] == "--help" {
		printUsage(stdout)
		return exitOK
	}
	c, ok := commands[args[0]]
	if !ok {
		fmt.Fprintf(stderr, "wasbas-dev: unknown command %q\n", args[0])
		printUsage(stderr)
		return exitUsage
	}
	return c.run(args[1:], stdout, stderr)
}

func printUsage(w io.Writer) {
	names := make([]string, 0, len(commands))
	for name := range commands {
		names = append(names, name)
	}
	sort.Strings(names)
	fmt.Fprintln(w, "usage:")
	for _, name := range names {
		fmt.Fprintf(w, "  wasbas-dev %s %s\n", name, commands[name].usage)
	}
}

// newFlags returns a flag set that reports errors to stderr instead of exiting.
func newFlags(name string, stderr io.Writer) *flag.FlagSet {
	fl := flag.NewFlagSet("wasbas-dev "+name, flag.ContinueOnError)
	fl.SetOutput(stderr)
	return fl
}

// parseFlags parses flags that may appear before or after the positional arguments.
func parseFlags(fl *flag.FlagSet, args []string) ([]string, error) {
	var positional []string
	for {
		if err := fl.Parse(args); err != nil {
			return nil, err
		}
		rest := fl.Args()
		if len(rest) == 0 {
			return positional, nil
		}
		positional = append(positional, rest[0])
		args = rest[1:]
	}
}

// onePath parses args and returns the single PATH argument, or a usage exit code.
func onePath(fl *flag.FlagSet, args []string, stderr io.Writer) (string, int) {
	pos, err := parseFlags(fl, args)
	if err != nil {
		return "", exitUsage
	}
	if len(pos) != 1 {
		fmt.Fprintf(stderr, "%s: want exactly one PATH, got %d\n", fl.Name(), len(pos))
		return "", exitUsage
	}
	return pos[0], exitOK
}

// loadProject loads a .bas file or a project directory; I/O errors are usage errors.
func loadProject(path string, stderr io.Writer) (*project.Project, bool) {
	p, err := project.Load(path)
	if err != nil {
		fmt.Fprintf(stderr, "wasbas-dev: %v\n", err)
		return nil, false
	}
	return p, true
}

// entryFile returns the project's entry file.
func entryFile(p *project.Project) (project.File, bool) {
	for _, f := range p.Files {
		if f.Path == p.Entry && p.Entry != "" {
			return f, true
		}
	}
	return project.File{}, false
}

// levelAndProfile validates --level and --profile.
func levelAndProfile(level int, profile string, stderr io.Writer) (ir.Level, ir.Profile, bool) {
	if level < 0 || level > 2 {
		fmt.Fprintf(stderr, "wasbas-dev: --level must be 0, 1 or 2, got %d\n", level)
		return 0, 0, false
	}
	prof, err := ir.ParseProfile(profile)
	if err != nil {
		fmt.Fprintf(stderr, "wasbas-dev: %v\n", err)
		return 0, 0, false
	}
	return ir.Level(level), prof, true
}

func printDiags(w io.Writer, fs *source.FileSet, ds []diag.Diagnostic) {
	for _, d := range ds {
		fmt.Fprintln(w, diag.Format(fs, d))
	}
}

// diagExit is 3 for an internal compiler error (WB9xxx), 1 for any other error, else 0.
func diagExit(ds []diag.Diagnostic) int {
	code := exitOK
	for _, d := range ds {
		if d.Severity != diag.Error {
			continue
		}
		if strings.HasPrefix(string(d.Code), "WB9") {
			return exitInternal
		}
		code = exitCompile
	}
	return code
}

// moduleExit is the exit code when no module came back: diagExit, or 3 without any error.
func moduleExit(ds []diag.Diagnostic) int {
	if code := diagExit(ds); code != exitOK {
		return code
	}
	return exitInternal
}

func writeJSON(w io.Writer, v any) error {
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	return enc.Encode(v)
}
```

- [ ] **Step 4: Implement `check.go`**

File: `cmd/wasbas-dev/check.go`
```go
package main

import (
	"context"
	"fmt"
	"io"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
)

func init() {
	register("check", "[--json] PATH", cmdCheck)
	register("dump", "[--tokens | --ast] PATH", cmdDump)
	register("ir", "[--level 0|1|2] [--profile debug|ide|release] [--func NAME] PATH", cmdIR)
}

// checkJSON is the `check --json` document.
type checkJSON struct {
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	Index       sema.IndexJSON        `json:"index"`
}

func cmdCheck(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("check", stderr)
	asJSON := fl.Bool("json", false, "print diagnostics and the symbol index as JSON")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.Check(context.Background(), p)
	if *asJSON {
		out := checkJSON{Diagnostics: make([]diag.JSONDiagnostic, 0, len(res.Diagnostics))}
		for _, d := range res.Diagnostics {
			out.Diagnostics = append(out.Diagnostics, diag.ToJSON(res.FileSet, d))
		}
		if res.Sema != nil && res.Sema.Index != nil {
			out.Index = res.Sema.Index.JSON(res.FileSet)
		}
		if out.Index.Decls == nil {
			out.Index.Decls = []sema.IndexDeclJSON{}
		}
		if out.Index.Refs == nil {
			out.Index.Refs = []sema.IndexRefJSON{}
		}
		if err := writeJSON(stdout, out); err != nil {
			fmt.Fprintf(stderr, "check: %v\n", err)
			return exitUsage
		}
	} else {
		printDiags(stdout, res.FileSet, res.Diagnostics)
	}
	if diag.HasErrors(res.Diagnostics) {
		return exitCompile
	}
	return exitOK
}

func cmdDump(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("dump", stderr)
	tokens := fl.Bool("tokens", false, "print the token stream")
	asAST := fl.Bool("ast", false, "print the syntax tree (default)")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	if *tokens && *asAST {
		fmt.Fprintln(stderr, "dump: --tokens and --ast are exclusive")
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	entry, ok := entryFile(p)
	if !ok {
		fmt.Fprintf(stderr, "dump: %s has no entry .bas file\n", path)
		return exitUsage
	}
	fset := source.NewFileSet()
	f := fset.Add(entry.Path, entry.Text)
	var ds []diag.Diagnostic
	if *tokens {
		toks, tokDiags := lexer.Tokenize(f)
		ds = tokDiags
		text := lexer.FormatTokens(toks)
		if text != "" && !strings.HasSuffix(text, "\n") {
			text += "\n"
		}
		io.WriteString(stdout, text)
	} else {
		file, parseDiags := parser.ParseFile(f)
		ds = parseDiags
		if err := ast.Fprint(stdout, file); err != nil {
			fmt.Fprintf(stderr, "dump: %v\n", err)
			return exitUsage
		}
	}
	printDiags(stderr, fset, ds)
	if diag.HasErrors(ds) {
		return exitCompile
	}
	return exitOK
}

func cmdIR(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("ir", stderr)
	level := fl.Int("level", 1, "IR level 0, 1 or 2")
	profileName := fl.String("profile", "ide", "profile for level 2: debug, ide or release")
	funcName := fl.String("func", "", "print only this function")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	lvl, prof, ok := levelAndProfile(*level, *profileName, stderr)
	if !ok {
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.IR(context.Background(), p, lvl, prof)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return moduleExit(res.Diagnostics)
	}
	if *funcName == "" {
		io.WriteString(stdout, ir.Print(res.Module))
		return exitOK
	}
	f := res.Module.FuncByName(*funcName)
	if f == nil {
		fmt.Fprintf(stderr, "ir: no function %q\n", *funcName)
		return exitUsage
	}
	io.WriteString(stdout, ir.PrintFunc(res.Module, f))
	return exitOK
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```powershell
go test ./cmd/wasbas-dev/ -count=1
go vet ./cmd/wasbas-dev/
gofmt -l cmd/wasbas-dev
```
Expected: `ok  	aurago/cmd/wasbas-dev`. vet and gofmt print nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasbas-dev CLI with check, dump and ir" -- cmd/wasbas-dev/main.go cmd/wasbas-dev/check.go cmd/wasbas-dev/main_test.go
```

---

### Task D3: CLI `build` and `run`

**Files:**
- Modify (rewrite, own file): `cmd/wasbas-dev/main_test.go`
- Create: `cmd/wasbas-dev/build.go`

- [ ] **Step 1: Write the failing tests** (complete file; D2 tests unchanged, build/run tests added)

File: `cmd/wasbas-dev/main_test.go`
```go
package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

type jsonDiag struct {
	Code string
	File string
}

type jsonDecl struct {
	Name string
	Kind string
}

type checkOutput struct {
	Diagnostics []jsonDiag
	Index       struct{ Decls []jsonDecl }
}

type runOutput struct {
	Stop   string
	Stdout string
	Error  *struct{ Number, Line int }
}

const inputSrc = "Dim n As String\nInput \"Name\"; n\nPrint \"Hi \"; n\n"

func runCLI(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func program(t *testing.T, src string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "prog.bas")
	writeFile(t, path, src)
	return path
}

func TestUsageErrors(t *testing.T) {
	if code, _, _ := runCLI(t); code != 2 {
		t.Fatalf("no args: exit %d, want 2", code)
	}
	if code, _, stderr := runCLI(t, "frobnicate"); code != 2 || !strings.Contains(stderr, "unknown command") {
		t.Fatalf("unknown command: exit %d stderr %q", code, stderr)
	}
	if code, _, _ := runCLI(t, "check"); code != 2 {
		t.Fatalf("check without PATH: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "check", filepath.Join(t.TempDir(), "missing.bas")); code != 2 {
		t.Fatalf("check of a missing file: exit %d, want 2", code)
	}
}

func TestCheckText(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", program(t, "Print x\n"))
	if code != 1 || !strings.Contains(stdout, "WB2001") || !strings.Contains(stdout, "prog.bas:1:") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	if code, stdout, _ := runCLI(t, "check", program(t, "Print 1\n")); code != 0 || stdout != "" {
		t.Fatalf("clean program: exit %d stdout %q", code, stdout)
	}
}

func TestCheckJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", "--json", program(t, "Dim a As Integer\na = 1\nPrint a\n"))
	if code != 0 || !strings.Contains(stdout, "\"diagnostics\":[]") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	var got checkOutput
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range got.Index.Decls {
		found = found || (d.Name == "a" && d.Kind == "variable")
	}
	if !found {
		t.Fatalf("index has no variable a: %+v", got.Index.Decls)
	}
	code, stdout, _ = runCLI(t, "check", program(t, "Print x\n"), "--json")
	if code != 1 {
		t.Fatalf("errors: exit %d", code)
	}
	got = checkOutput{}
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Diagnostics) == 0 || got.Diagnostics[0].Code != "WB2001" || got.Diagnostics[0].File != "prog.bas" {
		t.Fatalf("diagnostics %+v", got.Diagnostics)
	}
}

func TestDumpTokensAndAST(t *testing.T) {
	path := program(t, "Print 1\n")
	code, stdout, _ := runCLI(t, "dump", "--tokens", path)
	if code != 0 || !strings.Contains(stdout, "1:7 INT \"1\"") {
		t.Fatalf("tokens: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "dump", path)
	if code != 0 || !strings.Contains(stdout, "PrintStmt") {
		t.Fatalf("ast: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "dump", "--tokens", "--ast", path); code != 2 {
		t.Fatalf("--tokens --ast: exit %d, want 2", code)
	}
	code, _, stderr := runCLI(t, "dump", program(t, "Print (1\n"))
	if code != 1 || stderr == "" {
		t.Fatalf("parse error: exit %d stderr %q", code, stderr)
	}
}

func TestIRLevelsAndFunc(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	code, stdout, _ := runCLI(t, "ir", "--level", "0", path)
	if code != 0 || !strings.HasPrefix(stdout, "module ") || !strings.Contains(stdout, "level=L0") {
		t.Fatalf("L0: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--level", "2", "--profile", "release", path)
	if code != 0 || !strings.Contains(stdout, "level=L2 profile=release") {
		t.Fatalf("L2: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--func", "$main", path)
	if code != 0 || !strings.Contains(stdout, "func @$main(") {
		t.Fatalf("--func: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "ir", "--func", "Nope", path); code != 2 {
		t.Fatalf("unknown func: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", "--level", "3", path); code != 2 {
		t.Fatalf("bad level: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", program(t, "Print x\n")); code != 1 {
		t.Fatalf("compile error: exit %d, want 1", code)
	}
}

func TestBuildWritesWasmAndMap(t *testing.T) {
	path := program(t, "Print \"Hello\"\n")
	dir := t.TempDir()
	out, mapPath := filepath.Join(dir, "out.wasm"), filepath.Join(dir, "out.map.json")
	code, stdout, stderr := runCLI(t, "build", "--profile", "ide", "-o", out, "--map", mapPath, path)
	if code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	data, err := os.ReadFile(out)
	if err != nil || !strings.HasPrefix(string(data), "\x00asm") {
		t.Fatalf("bad wasm: %v", err)
	}
	if want := out + " " + strconv.Itoa(len(data)) + " bytes (profile ide)\n"; stdout != want {
		t.Fatalf("stdout %q, want %q", stdout, want)
	}
	var m struct {
		Version int
		Profile string
	}
	raw, err := os.ReadFile(mapPath)
	if err != nil || json.Unmarshal(raw, &m) != nil || m.Version != 1 || m.Profile != "ide" {
		t.Fatalf("bad map %q: %v", raw, err)
	}
}

func TestBuildErrors(t *testing.T) {
	out := filepath.Join(t.TempDir(), "out.wasm")
	if code, _, stderr := runCLI(t, "build", "--profile", "release", "-o", out, program(t, "Print x\n")); code != 1 || !strings.Contains(stderr, "WB2001") {
		t.Fatalf("compile error: exit %d stderr %q", code, stderr)
	}
	if _, err := os.Stat(out); err == nil {
		t.Fatal("build wrote a module despite errors")
	}
	path := program(t, "Print 1\n")
	if code, _, _ := runCLI(t, "build", "--profile", "ide", path); code != 2 {
		t.Fatalf("missing -o: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "build", "--profile", "fast", "-o", out, path); code != 2 {
		t.Fatalf("bad profile: exit %d, want 2", code)
	}
}

func TestRunLevels(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	for _, args := range [][]string{{"--level", "0"}, {"--level", "1"}, {"--level", "2"}, {"--level", "2", "--profile", "release"}, {"--level", "2", "--profile", "debug", "--chaos", "3"}} {
		code, stdout, stderr := runCLI(t, append(append([]string{"run"}, args...), path)...)
		if code != 0 || stdout != " 3\n" {
			t.Fatalf("%v: exit %d stdout %q stderr %q", args, code, stdout, stderr)
		}
	}
}

func TestRunStdinAndChaos(t *testing.T) {
	path := program(t, inputSrc)
	stdin := filepath.Join(t.TempDir(), "in.txt")
	writeFile(t, stdin, "Bob\r\n")
	for _, args := range [][]string{{"--level", "1"}, {"--level", "2", "--chaos", "1"}, {"--level", "2", "--chaos", "2"}} {
		code, stdout, stderr := runCLI(t, append(append([]string{"run", "--stdin", stdin}, args...), path)...)
		if code != 0 || stdout != "Name? Bob\nHi Bob\n" {
			t.Fatalf("%v: exit %d stdout %q stderr %q", args, code, stdout, stderr)
		}
	}
}

func TestRunInputExhausted(t *testing.T) {
	code, stdout, stderr := runCLI(t, "run", program(t, inputSrc))
	if code != 5 || stdout != "Name? " || !strings.Contains(stderr, "stopped: input_exhausted") {
		t.Fatalf("exit %d stdout %q stderr %q", code, stdout, stderr)
	}
}

func TestRunRuntimeError(t *testing.T) {
	code, _, stderr := runCLI(t, "run", program(t, "Dim a(2) As Integer\na(5) = 1\n"))
	if code != 4 || !strings.Contains(stderr, "runtime error 9 (Subscript out of range) at prog.bas:2:1") {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
}

func TestRunEndCode(t *testing.T) {
	code, stdout, stderr := runCLI(t, "run", program(t, "Print \"x\"\nEnd 3\n"))
	if code != 0 || stdout != "x\n" || !strings.Contains(stderr, "exit code 3") {
		t.Fatalf("exit %d stdout %q stderr %q", code, stdout, stderr)
	}
}

func TestRunJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "run", "--json", program(t, "Print 1 + 2\n"))
	var got runOutput
	if code != 0 || json.Unmarshal([]byte(stdout), &got) != nil || got.Stop != "done" || got.Stdout != " 3\n" || got.Error != nil {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "run", "--json", "--level", "2", program(t, "Dim a(2) As Integer\na(5) = 1\n"))
	got = runOutput{}
	if code != 4 || json.Unmarshal([]byte(stdout), &got) != nil || got.Stop != "error" || got.Error == nil || got.Error.Number != 9 || got.Error.Line != 2 {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
}

func TestRunFlagErrors(t *testing.T) {
	path := program(t, "Print 1\n")
	for _, args := range [][]string{{"--chaos", "1"}, {"--level", "2", "--fuel", "0"}, {"--profile", "fast"}, {"--level", "2", "--chaos", "x"}} {
		if code, _, _ := runCLI(t, append(append([]string{"run"}, args...), path)...); code != 2 {
			t.Fatalf("%v: exit %d, want 2", args, code)
		}
	}
	if code, _, _ := runCLI(t, "run", "--stdin", filepath.Join(t.TempDir(), "none.txt"), path); code != 2 {
		t.Fatalf("missing stdin file: exit %d, want 2", code)
	}
}
```

- [ ] **Step 2: Run the new tests and confirm they fail**

```powershell
go test ./cmd/wasbas-dev/ -run '(?i)^Test(Build|Run)' -count=1
```
Expected: `FAIL`. Each build/run test reports exit 2 because the command is unknown, for example `exit 2 stderr "wasbas-dev: unknown command \"build\"…"`.

- [ ] **Step 3: Implement `build.go`**

File: `cmd/wasbas-dev/build.go`
```go
package main

import (
	"context"
	"fmt"
	"io"
	"math"
	"os"
	"strconv"
	"strings"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func init() {
	register("build", "--profile debug|ide|release -o OUT.wasm [--map OUT.map.json] PATH", cmdBuild)
	register("run", "[--level 0|1|2] [--profile debug|ide|release] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH", cmdRun)
}

func cmdBuild(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("build", stderr)
	profileName := fl.String("profile", "", "build profile: debug, ide or release (required)")
	outPath := fl.String("o", "", "output .wasm file (required)")
	mapPath := fl.String("map", "", "debug map output file")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	if *profileName == "" || *outPath == "" {
		fmt.Fprintln(stderr, "build: --profile and -o are required")
		return exitUsage
	}
	prof, err := ir.ParseProfile(*profileName)
	if err != nil {
		fmt.Fprintf(stderr, "build: %v\n", err)
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.Build(context.Background(), p, prof)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Wasm == nil {
		return moduleExit(res.Diagnostics)
	}
	if err := os.WriteFile(*outPath, res.Wasm, 0o644); err != nil {
		fmt.Fprintf(stderr, "build: %v\n", err)
		return exitUsage
	}
	if *mapPath != "" {
		if err := os.WriteFile(*mapPath, res.DebugMap, 0o644); err != nil {
			fmt.Fprintf(stderr, "build: %v\n", err)
			return exitUsage
		}
	}
	fmt.Fprintf(stdout, "%s %d bytes (profile %s)\n", *outPath, len(res.Wasm), res.Profile)
	return exitOK
}

func cmdRun(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("run", stderr)
	level := fl.Int("level", 1, "IR level 0, 1 or 2")
	profileName := fl.String("profile", "ide", "profile for level 2: debug, ide or release")
	stdinPath := fl.String("stdin", "", "file with input lines")
	keys := fl.String("keys", "", "InKey queue")
	chaos := false
	var seed uint64
	fl.Func("chaos", "chaos seed (level 2): suspending calls suspend at random", func(s string) error {
		v, err := strconv.ParseUint(s, 10, 64)
		if err != nil {
			return err
		}
		seed, chaos = v, true
		return nil
	})
	fuel := fl.Int("fuel", 1000000, "fuel refill at level 2")
	maxSteps := fl.Int64("max-steps", 0, "step limit (0 = interpreter default)")
	timeoutMs := fl.Int64("timeout-ms", 0, "wall-clock limit in ms (0 = interpreter default)")
	asJSON := fl.Bool("json", false, "print the result as JSON")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	lvl, prof, ok := levelAndProfile(*level, *profileName, stderr)
	if !ok {
		return exitUsage
	}
	if chaos && lvl != ir.L2 {
		fmt.Fprintln(stderr, "run: --chaos needs --level 2")
		return exitUsage
	}
	if *fuel <= 0 || *fuel > math.MaxInt32 || *maxSteps < 0 || *timeoutMs < 0 {
		fmt.Fprintln(stderr, "run: --fuel must be in 1..2147483647; --max-steps and --timeout-ms must not be negative")
		return exitUsage
	}
	var stdin []string
	if *stdinPath != "" {
		data, err := os.ReadFile(*stdinPath)
		if err != nil {
			fmt.Fprintf(stderr, "run: %v\n", err)
			return exitUsage
		}
		stdin = inputLines(string(data))
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.IR(context.Background(), p, lvl, prof)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return moduleExit(res.Diagnostics)
	}
	opts := interp.Options{Stdin: stdin, Keys: *keys, Chaos: chaos, Seed: seed, Fuel: int32(*fuel), MaxSteps: *maxSteps, Timeout: time.Duration(*timeoutMs) * time.Millisecond}
	r := interp.Run(context.Background(), res.Module, opts)
	if *asJSON {
		if err := writeJSON(stdout, runJSONOf(r)); err != nil {
			fmt.Fprintf(stderr, "run: %v\n", err)
			return exitUsage
		}
	} else {
		reportRun(stdout, stderr, res.Module, p.Entry, r)
	}
	return stopExit(r.Stop)
}

// inputLines splits stdin text like a conformance .in file: CRLF → LF, one trailing "\n"
// removed, and an empty text means no lines.
func inputLines(text string) []string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	if text == "" {
		return nil
	}
	return strings.Split(strings.TrimSuffix(text, "\n"), "\n")
}

// reportRun writes the program output to stdout and the run report to stderr (Part 0 §9).
func reportRun(stdout, stderr io.Writer, m *ir.Module, entry string, r interp.Result) {
	io.WriteString(stdout, r.Stdout)
	if r.Error != nil {
		fmt.Fprintf(stderr, "runtime error %d (%s) at %s:%d:%d\n", r.Error.Number, r.Error.Message, stmtFile(m, r.Error.Stmt, entry), r.Error.Line, r.Error.Col)
	}
	if r.Stop != interp.StopDone && r.Stop != interp.StopError {
		fmt.Fprintf(stderr, "stopped: %s\n", r.Stop)
	}
	if r.Internal != "" {
		fmt.Fprintf(stderr, "internal: %s\n", r.Internal)
	}
	if r.ExitCode != 0 {
		fmt.Fprintf(stderr, "exit code %d\n", r.ExitCode)
	}
}

// stmtFile returns the file of statement id stmt, or fallback when it is unknown.
func stmtFile(m *ir.Module, stmt int, fallback string) string {
	if stmt >= 0 && stmt < len(m.Stmts) {
		if fi := m.Stmts[stmt].File; fi >= 0 && fi < len(m.Files) {
			return m.Files[fi]
		}
	}
	return fallback
}

// stopExit maps a stop reason to the run exit code: 0 done, 4 runtime error, 3 internal, 5 other.
func stopExit(stop interp.StopReason) int {
	switch stop {
	case interp.StopDone:
		return exitOK
	case interp.StopError:
		return exitRuntime
	case interp.StopInternal:
		return exitInternal
	default:
		return exitStopped
	}
}

type runErrorJSON struct {
	Number  int    `json:"number"`
	Stmt    int    `json:"stmt"`
	Line    int    `json:"line"`
	Col     int    `json:"col"`
	Message string `json:"message"`
}

// runJSON is the `run --json` document; field order as in Part 0 §9.
type runJSON struct {
	Stop          string        `json:"stop"`
	ExitCode      int           `json:"exit_code"`
	Stdout        string        `json:"stdout"`
	Screen        string        `json:"screen"`
	ScreenTouched bool          `json:"screen_touched"`
	Error         *runErrorJSON `json:"error"`
	Steps         int64         `json:"steps"`
	VirtualMs     int64         `json:"virtual_ms"`
	Suspends      int           `json:"suspends"`
	Slices        int           `json:"slices"`
}

func runJSONOf(r interp.Result) runJSON {
	out := runJSON{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: r.Screen, ScreenTouched: r.ScreenTouched, Steps: r.Steps, VirtualMs: r.VirtualMs, Suspends: r.Suspends, Slices: r.Slices}
	if r.Error != nil {
		out.Error = &runErrorJSON{Number: r.Error.Number, Stmt: r.Error.Stmt, Line: r.Error.Line, Col: r.Error.Col, Message: r.Error.Message}
	}
	return out
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```powershell
go test ./cmd/wasbas-dev/ -count=1
go vet ./cmd/wasbas-dev/
gofmt -l cmd/wasbas-dev
```
Expected: `ok  	aurago/cmd/wasbas-dev`. vet and gofmt print nothing.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasbas-dev build and run commands" -- cmd/wasbas-dev/build.go cmd/wasbas-dev/main_test.go
```

---

### Task D4: CLI `build-suite` and `numcorpus`

**Files:**
- Modify (rewrite, own file): `cmd/wasbas-dev/main_test.go`
- Create: `cmd/wasbas-dev/suite.go`
- Create: `cmd/wasbas-dev/numcorpus.go`

- [ ] **Step 1: Write the failing tests**

This is the complete file: all D3 tests unchanged, plus the suite and corpus tests and their types.

File: `cmd/wasbas-dev/main_test.go`
```go
package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

type jsonDiag struct {
	Code string
	File string
}

type jsonDecl struct {
	Name string
	Kind string
}

type checkOutput struct {
	Diagnostics []jsonDiag
	Index       struct{ Decls []jsonDecl }
}

type runOutput struct {
	Stop   string
	Stdout string
	Error  *struct{ Number, Line int }
}

type suiteOutput struct {
	Version int
	ABI     int
	Fuel    int
	Cases   []suiteCaseOutput
}

type suiteCaseOutput struct {
	Name    string
	Stdin   []string
	Endless bool
	Expect  struct{ Stdout string }
	Interp  *struct{ Stop, Stdout string }
	Builds  map[string]struct{ Wasm, Map string }
}

type corpusOutput struct {
	Version int
	F64     [][2]string
	F32     [][2]string
	Val     [][2]string
}

const inputSrc = "Dim n As String\nInput \"Name\"; n\nPrint \"Hi \"; n\n"

func runCLI(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func program(t *testing.T, src string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "prog.bas")
	writeFile(t, path, src)
	return path
}

func TestUsageErrors(t *testing.T) {
	if code, _, _ := runCLI(t); code != 2 {
		t.Fatalf("no args: exit %d, want 2", code)
	}
	if code, _, stderr := runCLI(t, "frobnicate"); code != 2 || !strings.Contains(stderr, "unknown command") {
		t.Fatalf("unknown command: exit %d stderr %q", code, stderr)
	}
	if code, _, _ := runCLI(t, "check"); code != 2 {
		t.Fatalf("check without PATH: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "check", filepath.Join(t.TempDir(), "missing.bas")); code != 2 {
		t.Fatalf("check of a missing file: exit %d, want 2", code)
	}
}

func TestCheckText(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", program(t, "Print x\n"))
	if code != 1 || !strings.Contains(stdout, "WB2001") || !strings.Contains(stdout, "prog.bas:1:") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	if code, stdout, _ := runCLI(t, "check", program(t, "Print 1\n")); code != 0 || stdout != "" {
		t.Fatalf("clean program: exit %d stdout %q", code, stdout)
	}
}

func TestCheckJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "check", "--json", program(t, "Dim a As Integer\na = 1\nPrint a\n"))
	if code != 0 || !strings.Contains(stdout, "\"diagnostics\":[]") {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	var got checkOutput
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range got.Index.Decls {
		found = found || (d.Name == "a" && d.Kind == "variable")
	}
	if !found {
		t.Fatalf("index has no variable a: %+v", got.Index.Decls)
	}
	code, stdout, _ = runCLI(t, "check", program(t, "Print x\n"), "--json")
	if code != 1 {
		t.Fatalf("errors: exit %d", code)
	}
	got = checkOutput{}
	if err := json.Unmarshal([]byte(stdout), &got); err != nil {
		t.Fatal(err)
	}
	if len(got.Diagnostics) == 0 || got.Diagnostics[0].Code != "WB2001" || got.Diagnostics[0].File != "prog.bas" {
		t.Fatalf("diagnostics %+v", got.Diagnostics)
	}
}

func TestDumpTokensAndAST(t *testing.T) {
	path := program(t, "Print 1\n")
	code, stdout, _ := runCLI(t, "dump", "--tokens", path)
	if code != 0 || !strings.Contains(stdout, "1:7 INT \"1\"") {
		t.Fatalf("tokens: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "dump", path)
	if code != 0 || !strings.Contains(stdout, "PrintStmt") {
		t.Fatalf("ast: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "dump", "--tokens", "--ast", path); code != 2 {
		t.Fatalf("--tokens --ast: exit %d, want 2", code)
	}
	code, _, stderr := runCLI(t, "dump", program(t, "Print (1\n"))
	if code != 1 || stderr == "" {
		t.Fatalf("parse error: exit %d stderr %q", code, stderr)
	}
}

func TestIRLevelsAndFunc(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	code, stdout, _ := runCLI(t, "ir", "--level", "0", path)
	if code != 0 || !strings.HasPrefix(stdout, "module ") || !strings.Contains(stdout, "level=L0") {
		t.Fatalf("L0: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--level", "2", "--profile", "release", path)
	if code != 0 || !strings.Contains(stdout, "level=L2 profile=release") {
		t.Fatalf("L2: exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "ir", "--func", "$main", path)
	if code != 0 || !strings.Contains(stdout, "func @$main(") {
		t.Fatalf("--func: exit %d stdout %q", code, stdout)
	}
	if code, _, _ := runCLI(t, "ir", "--func", "Nope", path); code != 2 {
		t.Fatalf("unknown func: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", "--level", "3", path); code != 2 {
		t.Fatalf("bad level: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "ir", program(t, "Print x\n")); code != 1 {
		t.Fatalf("compile error: exit %d, want 1", code)
	}
}

func TestBuildWritesWasmAndMap(t *testing.T) {
	path := program(t, "Print \"Hello\"\n")
	dir := t.TempDir()
	out, mapPath := filepath.Join(dir, "out.wasm"), filepath.Join(dir, "out.map.json")
	code, stdout, stderr := runCLI(t, "build", "--profile", "ide", "-o", out, "--map", mapPath, path)
	if code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	data, err := os.ReadFile(out)
	if err != nil || !strings.HasPrefix(string(data), "\x00asm") {
		t.Fatalf("bad wasm: %v", err)
	}
	if want := out + " " + strconv.Itoa(len(data)) + " bytes (profile ide)\n"; stdout != want {
		t.Fatalf("stdout %q, want %q", stdout, want)
	}
	var m struct {
		Version int
		Profile string
	}
	raw, err := os.ReadFile(mapPath)
	if err != nil || json.Unmarshal(raw, &m) != nil || m.Version != 1 || m.Profile != "ide" {
		t.Fatalf("bad map %q: %v", raw, err)
	}
}

func TestBuildErrors(t *testing.T) {
	out := filepath.Join(t.TempDir(), "out.wasm")
	if code, _, stderr := runCLI(t, "build", "--profile", "release", "-o", out, program(t, "Print x\n")); code != 1 || !strings.Contains(stderr, "WB2001") {
		t.Fatalf("compile error: exit %d stderr %q", code, stderr)
	}
	if _, err := os.Stat(out); err == nil {
		t.Fatal("build wrote a module despite errors")
	}
	path := program(t, "Print 1\n")
	if code, _, _ := runCLI(t, "build", "--profile", "ide", path); code != 2 {
		t.Fatalf("missing -o: exit %d, want 2", code)
	}
	if code, _, _ := runCLI(t, "build", "--profile", "fast", "-o", out, path); code != 2 {
		t.Fatalf("bad profile: exit %d, want 2", code)
	}
}

func TestRunLevels(t *testing.T) {
	path := program(t, "Print 1 + 2\n")
	for _, args := range [][]string{{"--level", "0"}, {"--level", "1"}, {"--level", "2"}, {"--level", "2", "--profile", "release"}, {"--level", "2", "--profile", "debug", "--chaos", "3"}} {
		code, stdout, stderr := runCLI(t, append(append([]string{"run"}, args...), path)...)
		if code != 0 || stdout != " 3\n" {
			t.Fatalf("%v: exit %d stdout %q stderr %q", args, code, stdout, stderr)
		}
	}
}

func TestRunStdinAndChaos(t *testing.T) {
	path := program(t, inputSrc)
	stdin := filepath.Join(t.TempDir(), "in.txt")
	writeFile(t, stdin, "Bob\r\n")
	for _, args := range [][]string{{"--level", "1"}, {"--level", "2", "--chaos", "1"}, {"--level", "2", "--chaos", "2"}} {
		code, stdout, stderr := runCLI(t, append(append([]string{"run", "--stdin", stdin}, args...), path)...)
		if code != 0 || stdout != "Name? Bob\nHi Bob\n" {
			t.Fatalf("%v: exit %d stdout %q stderr %q", args, code, stdout, stderr)
		}
	}
}

func TestRunInputExhausted(t *testing.T) {
	code, stdout, stderr := runCLI(t, "run", program(t, inputSrc))
	if code != 5 || stdout != "Name? " || !strings.Contains(stderr, "stopped: input_exhausted") {
		t.Fatalf("exit %d stdout %q stderr %q", code, stdout, stderr)
	}
}

func TestRunRuntimeError(t *testing.T) {
	code, _, stderr := runCLI(t, "run", program(t, "Dim a(2) As Integer\na(5) = 1\n"))
	if code != 4 || !strings.Contains(stderr, "runtime error 9 (Subscript out of range) at prog.bas:2:1") {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
}

func TestRunEndCode(t *testing.T) {
	code, stdout, stderr := runCLI(t, "run", program(t, "Print \"x\"\nEnd 3\n"))
	if code != 0 || stdout != "x\n" || !strings.Contains(stderr, "exit code 3") {
		t.Fatalf("exit %d stdout %q stderr %q", code, stdout, stderr)
	}
}

func TestRunJSON(t *testing.T) {
	code, stdout, _ := runCLI(t, "run", "--json", program(t, "Print 1 + 2\n"))
	var got runOutput
	if code != 0 || json.Unmarshal([]byte(stdout), &got) != nil || got.Stop != "done" || got.Stdout != " 3\n" || got.Error != nil {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
	code, stdout, _ = runCLI(t, "run", "--json", "--level", "2", program(t, "Dim a(2) As Integer\na(5) = 1\n"))
	got = runOutput{}
	if code != 4 || json.Unmarshal([]byte(stdout), &got) != nil || got.Stop != "error" || got.Error == nil || got.Error.Number != 9 || got.Error.Line != 2 {
		t.Fatalf("exit %d stdout %q", code, stdout)
	}
}

func TestRunFlagErrors(t *testing.T) {
	path := program(t, "Print 1\n")
	for _, args := range [][]string{{"--chaos", "1"}, {"--level", "2", "--fuel", "0"}, {"--profile", "fast"}, {"--level", "2", "--chaos", "x"}} {
		if code, _, _ := runCLI(t, append(append([]string{"run"}, args...), path)...); code != 2 {
			t.Fatalf("%v: exit %d, want 2", args, code)
		}
	}
	if code, _, _ := runCLI(t, "run", "--stdin", filepath.Join(t.TempDir(), "none.txt"), path); code != 2 {
		t.Fatalf("missing stdin file: exit %d, want 2", code)
	}
}

func TestNumCorpus(t *testing.T) {
	dir := t.TempDir()
	a, b := filepath.Join(dir, "a.json"), filepath.Join(dir, "b.json")
	for _, p := range []string{a, b} {
		if code, _, stderr := runCLI(t, "numcorpus", "--out", p, "--seed", "7"); code != 0 {
			t.Fatalf("exit %d stderr %q", code, stderr)
		}
	}
	da, errA := os.ReadFile(a)
	db, errB := os.ReadFile(b)
	if errA != nil || errB != nil || !bytes.Equal(da, db) {
		t.Fatal("numcorpus output differs for one seed")
	}
	var c corpusOutput
	if err := json.Unmarshal(da, &c); err != nil {
		t.Fatal(err)
	}
	if c.Version != 1 || len(c.F64) < 10000 || len(c.F32) < 8000 || len(c.Val) < 2000 {
		t.Fatalf("version %d sizes %d/%d/%d", c.Version, len(c.F64), len(c.F32), len(c.Val))
	}
	if !slices.Contains(c.F64, [2]string{"3fb999999999999a", "0.1"}) || !slices.Contains(c.F32, [2]string{"3dcccccd", "0.1"}) || !slices.Contains(c.Val, [2]string{"&HFF", "406fe00000000000"}) {
		t.Fatal("corpus lacks the 0.1 / Single 0.1 / &HFF entries")
	}
	if code, _, _ := runCLI(t, "numcorpus"); code != 2 {
		t.Fatalf("missing --out: exit %d, want 2", code)
	}
}

func TestBuildSuite(t *testing.T) {
	suite := t.TempDir()
	writeFile(t, filepath.Join(suite, "fmt_hello.bas"), "Print \"Hello\"\n")
	writeFile(t, filepath.Join(suite, "fmt_hello.out"), "Hello\n")
	writeFile(t, filepath.Join(suite, "yield_pure.bas"), "' wasbas: endless\nDim n As Long\nDo: n += 1: Loop\n")
	out := t.TempDir()
	code, _, stderr := runCLI(t, "build-suite", "--out", out, "--suite", suite)
	if code != 0 {
		t.Fatalf("exit %d stderr %q", code, stderr)
	}
	raw, err := os.ReadFile(filepath.Join(out, "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var m suiteOutput
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}
	if m.Version != 1 || m.ABI != 1 || m.Fuel != 10000 || len(m.Cases) != 2 || !strings.Contains(string(raw), "\"stdin\":[]") {
		t.Fatalf("manifest header %+v", m)
	}
	hello, endless := m.Cases[0], m.Cases[1]
	if hello.Name != "fmt_hello" || hello.Expect.Stdout != "Hello\n" || hello.Interp == nil || hello.Interp.Stop != "done" || hello.Interp.Stdout != "Hello\n" {
		t.Fatalf("fmt_hello %+v", hello)
	}
	for _, prof := range []string{"debug", "ide", "release"} {
		b, ok := hello.Builds[prof]
		if !ok {
			t.Fatalf("fmt_hello has no %s build", prof)
		}
		data, err := os.ReadFile(filepath.Join(out, filepath.FromSlash(b.Wasm)))
		if err != nil || !strings.HasPrefix(string(data), "\x00asm") {
			t.Fatalf("%s wasm: %v", prof, err)
		}
		if _, err := os.Stat(filepath.Join(out, filepath.FromSlash(b.Map))); err != nil {
			t.Fatalf("%s map: %v", prof, err)
		}
	}
	if endless.Name != "yield_pure" || !endless.Endless || endless.Interp != nil || len(endless.Builds) != 2 {
		t.Fatalf("yield_pure %+v", endless)
	}
	if _, ok := endless.Builds["release"]; ok {
		t.Fatal("endless case must not have a release build")
	}
	out2 := t.TempDir()
	if code, _, stderr := runCLI(t, "build-suite", "--out", out2, "--suite", suite, "--filter", "^fmt_", "--profiles", "release"); code != 0 {
		t.Fatalf("filtered: exit %d stderr %q", code, stderr)
	}
	raw, _ = os.ReadFile(filepath.Join(out2, "manifest.json"))
	m = suiteOutput{}
	if err := json.Unmarshal(raw, &m); err != nil || len(m.Cases) != 1 || len(m.Cases[0].Builds) != 1 {
		t.Fatalf("filtered manifest %s", raw)
	}
	if code, _, _ := runCLI(t, "build-suite", "--suite", suite); code != 2 {
		t.Fatalf("missing --out: exit %d, want 2", code)
	}
}
```

- [ ] **Step 2: Run the new tests and confirm they fail**

```powershell
go test ./cmd/wasbas-dev/ -run '(?i)^Test(NumCorpus|BuildSuite)$' -count=1
```
Expected: `FAIL`. Both tests report exit 2 because the command is unknown (`exit 2 stderr "wasbas-dev: unknown command \"numcorpus\"…"`).

- [ ] **Step 3: Implement `suite.go`**

File: `cmd/wasbas-dev/suite.go`
```go
package main

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/conformance"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// suiteFuel is the fuel the Node harness and the conformance runner refill (Part 0 §5.6).
const suiteFuel = 10000

func init() {
	register("build-suite", "--out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX]", cmdBuildSuite)
}

// suiteManifest is DIR/manifest.json (Part 0 §9.1).
type suiteManifest struct {
	Version int         `json:"version"`
	ABI     int         `json:"abi"`
	Fuel    int         `json:"fuel"`
	Cases   []suiteCase `json:"cases"`
}

type suiteCase struct {
	Name     string                `json:"name"`
	Source   string                `json:"source"`
	Stdin    []string              `json:"stdin"`
	Keys     string                `json:"keys"`
	Endless  bool                  `json:"endless"`
	MaxSteps int64                 `json:"max_steps"`
	Expect   suiteOutcome          `json:"expect"`
	Interp   *suiteOutcome         `json:"interp"`
	Builds   map[string]suiteBuild `json:"builds"`
}

type suiteOutcome struct {
	Stop     string      `json:"stop"`
	ExitCode int         `json:"exit_code"`
	Stdout   string      `json:"stdout"`
	Screen   *string     `json:"screen"`
	Error    *suiteError `json:"error"`
}

type suiteError struct {
	Number int `json:"number"`
	Line   int `json:"line"`
}

type suiteBuild struct {
	Wasm    string   `json:"wasm"`
	Map     string   `json:"map"`
	Modules []string `json:"modules"`
	Imports []string `json:"imports"`
	Bytes   int      `json:"bytes"`
}

func cmdBuildSuite(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("build-suite", stderr)
	outDir := fl.String("out", "", "output directory (required)")
	suiteDir := fl.String("suite", "", "conformance directory (default: internal/wasbas/testdata/conformance)")
	profileList := fl.String("profiles", "debug,ide,release", "comma-separated build profiles")
	filter := fl.String("filter", "", "only cases whose name matches this regular expression")
	pos, err := parseFlags(fl, args)
	if err != nil {
		return exitUsage
	}
	if len(pos) != 0 || *outDir == "" {
		fmt.Fprintln(stderr, "build-suite: --out is required and no PATH is taken")
		return exitUsage
	}
	profiles, err := parseProfiles(*profileList)
	if err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	var re *regexp.Regexp
	if *filter != "" {
		if re, err = regexp.Compile(*filter); err != nil {
			fmt.Fprintf(stderr, "build-suite: %v\n", err)
			return exitUsage
		}
	}
	dir := *suiteDir
	if dir == "" {
		dir = conformance.DefaultDir()
	}
	cases, err := conformance.Load(dir)
	if err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	manifest := suiteManifest{Version: 1, ABI: 1, Fuel: suiteFuel, Cases: []suiteCase{}}
	failed := 0
	for _, c := range cases {
		if re != nil && !re.MatchString(c.Name) {
			continue
		}
		sc, ok, err := buildCase(c, *outDir, profiles, stderr)
		if err != nil {
			fmt.Fprintf(stderr, "build-suite: %v\n", err)
			return exitUsage
		}
		if !ok {
			failed++
		}
		manifest.Cases = append(manifest.Cases, sc)
	}
	var buf bytes.Buffer
	if err := writeJSON(&buf, manifest); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	if err := os.WriteFile(filepath.Join(*outDir, "manifest.json"), buf.Bytes(), 0o644); err != nil {
		fmt.Fprintf(stderr, "build-suite: %v\n", err)
		return exitUsage
	}
	fmt.Fprintf(stdout, "build-suite: %d cases, %d failed, written to %s\n", len(manifest.Cases), failed, *outDir)
	if failed > 0 {
		return exitInternal
	}
	return exitOK
}

func parseProfiles(list string) ([]ir.Profile, error) {
	var out []ir.Profile
	for _, name := range strings.Split(list, ",") {
		name = strings.TrimSpace(name)
		if name == "" {
			continue
		}
		p, err := ir.ParseProfile(name)
		if err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("no profiles in %q", list)
	}
	return out, nil
}

// buildCase runs the L1 interpreter reference (non-endless cases) and builds every profile.
// ok is false when a stage failed; err is an I/O error that aborts the whole suite.
func buildCase(c *conformance.Case, outDir string, profiles []ir.Profile, stderr io.Writer) (suiteCase, bool, error) {
	ctx := context.Background()
	p := project.Single(filepath.Base(c.Path), c.Source)
	sc := suiteCase{Name: c.Name, Source: repoRelative(c.Path), Stdin: nonNilStrings(c.Stdin), Keys: c.Keys, Endless: c.Endless, MaxSteps: c.MaxSteps}
	sc.Expect = suiteOutcome{Stop: c.Stop, ExitCode: c.ExitCode, Stdout: c.Stdout, Screen: c.Screen}
	if c.Error != nil {
		sc.Expect.Error = &suiteError{Number: c.Error.Number, Line: c.Error.Line}
	}
	sc.Builds = map[string]suiteBuild{}
	ok := true
	if !c.Endless {
		res := compiler.IR(ctx, p, ir.L1, ir.ProfileNone)
		if res.Module == nil {
			fmt.Fprintf(stderr, "%s: L1 failed\n", c.Name)
			printDiags(stderr, res.FileSet, res.Diagnostics)
			ok = false
		} else {
			r := interp.Run(ctx, res.Module, interp.Options{Stdin: c.Stdin, Keys: c.Keys, MaxSteps: c.MaxSteps})
			screen := r.Screen
			sc.Interp = &suiteOutcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: &screen}
			if r.Error != nil {
				sc.Interp.Error = &suiteError{Number: r.Error.Number, Line: r.Error.Line}
			}
		}
	}
	for _, prof := range profiles {
		if c.Endless && prof == ir.ProfileRelease {
			continue
		}
		b := compiler.Build(ctx, p, prof)
		if b.Wasm == nil {
			fmt.Fprintf(stderr, "%s (%s): build failed\n", c.Name, prof)
			printDiags(stderr, b.FileSet, b.Diagnostics)
			ok = false
			continue
		}
		if err := os.MkdirAll(filepath.Join(outDir, c.Name), 0o755); err != nil {
			return sc, false, err
		}
		wasmRel := c.Name + "/" + prof.String() + ".wasm"
		mapRel := c.Name + "/" + prof.String() + ".map.json"
		if err := os.WriteFile(filepath.Join(outDir, filepath.FromSlash(wasmRel)), b.Wasm, 0o644); err != nil {
			return sc, false, err
		}
		if err := os.WriteFile(filepath.Join(outDir, filepath.FromSlash(mapRel)), b.DebugMap, 0o644); err != nil {
			return sc, false, err
		}
		sc.Builds[prof.String()] = suiteBuild{Wasm: wasmRel, Map: mapRel, Modules: nonNilStrings(b.Modules), Imports: nonNilStrings(b.Imports), Bytes: len(b.Wasm)}
	}
	return sc, ok, nil
}

// repoRelative returns abs relative to the nearest directory above it that holds go.mod,
// with forward slashes; without such a directory it returns abs with forward slashes.
func repoRelative(abs string) string {
	dir := filepath.Dir(abs)
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			if rel, err := filepath.Rel(dir, abs); err == nil {
				return filepath.ToSlash(rel)
			}
			break
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return filepath.ToSlash(abs)
}

func nonNilStrings(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
```

- [ ] **Step 4: Implement `numcorpus.go`**

File: `cmd/wasbas-dev/numcorpus.go`
```go
package main

import (
	"bytes"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"os"
	"strconv"

	"aurago/internal/wasbas/numfmt"
)

func init() {
	register("numcorpus", "--out FILE [--seed N]", cmdNumCorpus)
}

// Corpus sizes; Part 0 §6.6 requires at least 10,000 f64, 8,000 f32 and 2,000 val entries.
const (
	corpusF64 = 10500
	corpusF32 = 8400
	corpusVal = 2100
)

// numCorpus is the JSON document of Part 0 §6.6.
type numCorpus struct {
	Version int         `json:"version"`
	F64     [][2]string `json:"f64"`
	F32     [][2]string `json:"f32"`
	Val     [][2]string `json:"val"`
}

func cmdNumCorpus(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("numcorpus", stderr)
	out := fl.String("out", "", "output JSON file (required)")
	seed := fl.Uint64("seed", 1, "random seed")
	pos, err := parseFlags(fl, args)
	if err != nil {
		return exitUsage
	}
	if len(pos) != 0 || *out == "" {
		fmt.Fprintln(stderr, "numcorpus: --out is required and no PATH is taken")
		return exitUsage
	}
	c := buildCorpus(*seed)
	var buf bytes.Buffer
	if err := writeJSON(&buf, c); err != nil {
		fmt.Fprintf(stderr, "numcorpus: %v\n", err)
		return exitUsage
	}
	if err := os.WriteFile(*out, buf.Bytes(), 0o644); err != nil {
		fmt.Fprintf(stderr, "numcorpus: %v\n", err)
		return exitUsage
	}
	fmt.Fprintf(stdout, "numcorpus: %d f64, %d f32, %d val entries written to %s\n", len(c.F64), len(c.F32), len(c.Val), *out)
	return exitOK
}

func buildCorpus(seed uint64) numCorpus {
	rng := rand.New(rand.NewPCG(seed, 0x6a09e667f3bcc909))
	c := numCorpus{Version: 1}
	for _, x := range f64Values(rng) {
		c.F64 = append(c.F64, [2]string{fmt.Sprintf("%016x", math.Float64bits(x)), numfmt.FormatDouble(x)})
	}
	for _, x := range f32Values(rng) {
		c.F32 = append(c.F32, [2]string{fmt.Sprintf("%08x", math.Float32bits(x)), numfmt.FormatSingle(x)})
	}
	for _, s := range valInputs(rng) {
		c.Val = append(c.Val, [2]string{s, fmt.Sprintf("%016x", math.Float64bits(numfmt.ParseVal(s)))})
	}
	return c
}

// f64Set keeps float64 values in insertion order without duplicate bit patterns.
type f64Set struct {
	seen map[uint64]bool
	list []float64
}

func (s *f64Set) add(x float64) {
	b := math.Float64bits(x)
	if !s.seen[b] {
		s.seen[b] = true
		s.list = append(s.list, x)
	}
}

func (s *f64Set) addSigned(x float64) {
	s.add(x)
	s.add(-x)
}

func (s *f64Set) addNear(x float64) {
	s.addSigned(x)
	s.addSigned(math.Nextafter(x, math.Inf(1)))
	s.addSigned(math.Nextafter(x, math.Inf(-1)))
}

func parse64(text string) float64 {
	v, _ := strconv.ParseFloat(text, 64)
	return v
}

func parse32(text string) float32 {
	v, _ := strconv.ParseFloat(text, 32)
	return float32(v)
}

// randomDecimal returns 1..maxDigits significant digits with an exponent in ±maxExp.
func randomDecimal(rng *rand.Rand, maxDigits, maxExp int) string {
	n := 1 + rng.IntN(maxDigits)
	digits := make([]byte, n)
	digits[0] = byte('1' + rng.IntN(9))
	for i := 1; i < n; i++ {
		digits[i] = byte('0' + rng.IntN(10))
	}
	return string(digits) + "e" + strconv.Itoa(rng.IntN(2*maxExp+1)-maxExp)
}

func f64Values(rng *rand.Rand) []float64 {
	s := &f64Set{seen: map[uint64]bool{}}
	s.addSigned(0)
	s.addSigned(math.Inf(1))
	s.add(math.NaN())
	s.addNear(math.SmallestNonzeroFloat64)
	s.addNear(math.Float64frombits(0x000fffffffffffff))
	s.addNear(math.Float64frombits(0x0010000000000000))
	s.addNear(math.MaxFloat64)
	for k := -30; k <= 30; k++ {
		s.addNear(parse64("1e" + strconv.Itoa(k)))
	}
	for k := -1074; k <= 1023; k += 7 {
		s.addNear(math.Ldexp(1, k))
	}
	for k := -60; k <= 60; k++ {
		s.addNear(math.Ldexp(1, k))
	}
	// Neighbours of the fixed/exponential thresholds of §6.6 step 4 (-5 <= e <= 15).
	for _, text := range []string{"1e-5", "1e-6", "9.99999e-6", "0.000099999", "1e15", "1e16", "9.999999999999999e15", "123456789012345.6", "1234567890123456.7"} {
		s.addNear(parse64(text))
	}
	for i := 0; i <= 1000; i++ {
		s.addSigned(float64(i))
	}
	for k := 1; k <= 15; k++ {
		p := math.Pow10(k)
		s.addSigned(p - 1)
		s.addSigned(p + 1)
	}
	s.addNear(1 << 53)
	s.addSigned(1<<53 - 1)
	a, b := 0.1, 0.2
	s.addSigned(a + b)
	for _, x := range []float64{0.1, 0.2, 0.3, 2.5, 1.0 / 3, 2.0 / 3, math.Pi, math.E, 1e21, 1e22, 1e23} {
		s.addSigned(x)
	}
	for len(s.list) < corpusF64 {
		switch rng.IntN(3) {
		case 0:
			s.add(math.Float64frombits(rng.Uint64()))
		case 1:
			s.addSigned(float64(rng.Int64N(1 << 53)))
		default:
			s.addSigned(parse64(randomDecimal(rng, 17, 30)))
		}
	}
	return s.list
}

// f32Set keeps float32 values in insertion order without duplicate bit patterns.
type f32Set struct {
	seen map[uint32]bool
	list []float32
}

func (s *f32Set) add(x float32) {
	b := math.Float32bits(x)
	if !s.seen[b] {
		s.seen[b] = true
		s.list = append(s.list, x)
	}
}

func (s *f32Set) addSigned(x float32) {
	s.add(x)
	s.add(-x)
}

func (s *f32Set) addNear(x float32) {
	s.addSigned(x)
	s.addSigned(math.Nextafter32(x, float32(math.Inf(1))))
	s.addSigned(math.Nextafter32(x, float32(math.Inf(-1))))
}

func f32Values(rng *rand.Rand) []float32 {
	s := &f32Set{seen: map[uint32]bool{}}
	s.addSigned(0)
	s.addSigned(float32(math.Inf(1)))
	s.add(float32(math.NaN()))
	s.addNear(math.Float32frombits(1))
	s.addNear(math.Float32frombits(0x007fffff))
	s.addNear(math.Float32frombits(0x00800000))
	s.addNear(math.MaxFloat32)
	for k := -30; k <= 30; k++ {
		s.addNear(parse32("1e" + strconv.Itoa(k)))
	}
	for k := -149; k <= 127; k++ {
		s.addNear(float32(math.Ldexp(1, k)))
	}
	// Single thresholds (-5 <= e <= 7) and the Part 0 edge values ±(2^24, 2^24+2, 1e7, 9999999, 0.1).
	for _, text := range []string{"1e-5", "1e-6", "9.99999e-6", "1e7", "1e8", "9999999", "99999999", "16777216", "16777218", "0.1", "0.00001"} {
		s.addNear(parse32(text))
	}
	for i := 0; i <= 1000; i++ {
		s.addSigned(float32(i))
	}
	for len(s.list) < corpusF32 {
		switch rng.IntN(3) {
		case 0:
			s.add(math.Float32frombits(rng.Uint32()))
		case 1:
			s.addSigned(float32(rng.IntN(1 << 24)))
		default:
			s.addSigned(parse32(randomDecimal(rng, 9, 20)))
		}
	}
	return s.list
}

func valInputs(rng *rand.Rand) []string {
	seen := map[string]bool{}
	var list []string
	add := func(text string) {
		if !seen[text] {
			seen[text] = true
			list = append(list, text)
		}
	}
	fixed := []string{
		"  12abc", "-3.5e2", "1e", ".5", "&HFF", "1_000", "- 3", "", "-0",
		"&hff", "&O17", "&o777", "&B1010", "&b2", "&H", "&", "&G1", "&HFFFFFFFFFFFFFFFFFFFF",
		"\t42", " \t -7.25", "+.5e-1", "1.5D3", "1d2", "2E+3", "1e+", "1e-", "e5", ".", "-.", "+", "-",
		"0x10", "12.34.56", "007", "1E+05", "1e999999", "1e-999999", "1e1234567", "-1e1234567", "1e0000005",
		"9007199254740993", "123456789012345678901234567890", "0.1", "1,5", "3 4",
		"0.000000000000000000000000000001", "4.9e-324", "2.4703282292062328e-324", "1.7976931348623159e308",
	}
	for _, text := range fixed {
		add(text)
	}
	for len(list) < corpusVal {
		add(randomValInput(rng))
	}
	return list
}

// randomValInput builds ASCII Val inputs: spaces, a sign, digits, a fraction, an
// exponent with an optional sign, trailing junk, and sometimes a &H/&O/&B literal.
func randomValInput(rng *rand.Rand) string {
	var b []byte
	for i := rng.IntN(3); i > 0; i-- {
		b = append(b, " \t"[rng.IntN(2)])
	}
	if rng.IntN(8) == 0 {
		b = append(b, '&', "HhOoBb"[rng.IntN(6)])
		for i := rng.IntN(12); i > 0; i-- {
			b = append(b, "0123456789abcdefABCDEFxz"[rng.IntN(24)])
		}
		return string(b)
	}
	if rng.IntN(3) == 0 {
		b = append(b, "+-"[rng.IntN(2)])
	}
	b = appendDigits(b, rng, rng.IntN(7))
	if rng.IntN(2) == 0 {
		b = append(b, '.')
		b = appendDigits(b, rng, rng.IntN(7))
	}
	if rng.IntN(2) == 0 {
		b = append(b, "eEdD"[rng.IntN(4)])
		if rng.IntN(2) == 0 {
			b = append(b, "+-"[rng.IntN(2)])
		}
		n := rng.IntN(4)
		if rng.IntN(10) == 0 {
			n = 7
		}
		b = appendDigits(b, rng, n)
	}
	if rng.IntN(4) == 0 {
		b = append(b, "x_, a"[rng.IntN(5)])
	}
	return string(b)
}

func appendDigits(b []byte, rng *rand.Rand, n int) []byte {
	for ; n > 0; n-- {
		b = append(b, byte('0'+rng.IntN(10)))
	}
	return b
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```powershell
go test ./cmd/wasbas-dev/ -count=1
go vet ./cmd/wasbas-dev/
gofmt -l cmd/wasbas-dev
go run ./cmd/wasbas-dev build-suite --out "$env:TEMP\wasbas-suite"
```
Expected:
- `go test` prints `ok  	aurago/cmd/wasbas-dev`;
- vet and gofmt print nothing;
- `build-suite` prints `build-suite: <N> cases, 0 failed, written to …` and exits 0 on the full Part E corpus.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasbas-dev build-suite and numcorpus" -- cmd/wasbas-dev/suite.go cmd/wasbas-dev/numcorpus.go cmd/wasbas-dev/main_test.go
```

---


Notes for the coordinator (resume briefing, not plan text):
- D5–D11 are fully designed and will come in the next answer, starting with `### Task D5:`.
- The `package.json` edit anchors on the existing line `    "test:pinball": "node scripts/test-pinball.mjs"` and inserts the `test:wasbas` line after it.
- The workflow edit anchors on the `Check Desktop module structure before Go tests` step of `go-security` and adds `- name: Run the WasBas Node harness` / `run: node scripts/test-wasbas.mjs` after it.
- D10 marks two execution-time measurements as `[[MEASURED:interp]]` and `[[MEASURED:chrome-row]]`, each with a clearly marked manual step: the interp ops/s figure from B14's benchmark and the Chrome probe row.
- The Node 24 probe row in D10 is verified by `feature-probe.mjs --check-doc`.

### Task D5: `core.js` runtime core

**Files:**
- Create: `scripts/wasbas/test-runtime-unit.mjs` (rewritten complete in D6 and D7)
- Create: `ui/js/wasbas/runtime/core.js`

- [ ] **Step 1: Write the failing test**

File: `scripts/wasbas/test-runtime-unit.mjs`
```js
// Unit tests for the WasBas JS runtime core (Part 0 §5, §6.6).
// Run: node scripts/wasbas/test-runtime-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ui', 'js', 'wasbas', 'runtime');
for (const name of ['core.js']) {
  const filename = path.join(RUNTIME_DIR, name);
  vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
}

const R = globalThis.WasBasRuntime;
const SCRATCH = 16;
const CORE_IMPORTS = ['sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str'];

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function newHost(opts, maxPages) {
  const host = R.createHost(opts || {});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: maxPages || 16 }) });
  return host;
}

check('formatDouble follows Part 0 §6.6', () => {
  const a = 0.1;
  const b = 0.2;
  const cases = [
    [0.1, '0.1'], [1e-5, '0.00001'], [1e-6, '1E-6'], [1e15, '1000000000000000'], [1e16, '1E+16'],
    [a + b, '0.30000000000000004'], [2.5, '2.5'], [-0, '0'], [0, '0'], [NaN, 'NaN'], [Infinity, 'Inf'],
    [-Infinity, '-Inf'], [-1.5, '-1.5'], [123456789, '123456789'], [0.000123, '0.000123'],
    [1234.5678, '1234.5678'], [1.5e300, '1.5E+300'], [5e-324, '5E-324'], [-2.5e-7, '-2.5E-7'], [100, '100'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatDouble(x), want, `formatDouble(${x})`);
});

check('formatSingle uses the first toPrecision that round-trips', () => {
  const cases = [
    [0.1, '0.1'], [1 / 3, '0.33333334'], [1e8, '1E+8'], [16777216, '16777216'], [16777218, '16777218'],
    [1e7, '10000000'], [123456.789, '123456.79'], [3.14159, '3.14159'], [-2.5, '-2.5'], [1e-6, '1E-6'],
    [0, '0'], [NaN, 'NaN'], [-Infinity, '-Inf'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatSingle(Math.fround(x)), want, `formatSingle(${x})`);
});

check('parseVal follows Part 0 §6.6', () => {
  const cases = [
    ['  12abc', 12], ['-3.5e2', -350], ['1e', 1], ['.5', 0.5], ['&HFF', 255], ['1_000', 1], ['- 3', 0], ['', 0],
    ['&O17', 15], ['&B101', 5], ['&hff', 255], ['&H', 0], ['1.5D2', 150], ['\t42', 42], ['+.5e-1', 0.05],
    ['1e999999', Infinity], ['1e0000003', 1000], ['12.34.56', 12.34], ['e5', 0],
  ];
  for (const [text, want] of cases) assert.equal(R.parseVal(text), want, `parseVal(${JSON.stringify(text)})`);
  assert.ok(Object.is(R.parseVal('-0'), -0));
  assert.ok(Object.is(R.parseVal(''), 0));
});

check('runtimeMessage and the error classes', () => {
  assert.equal(R.runtimeMessage(9), 'Subscript out of range');
  assert.equal(R.runtimeMessage(28), 'Out of stack space');
  assert.equal(R.runtimeMessage(99), 'Runtime error 99');
  const err = new R.WasBasRuntimeError(9, 3);
  assert.ok(err instanceof Error);
  assert.equal(err.number, 9);
  assert.equal(err.stmt, 3);
  assert.equal(new R.WasBasExit(3).code, 3);
  assert.ok(new R.WasBasStop() instanceof Error);
  assert.ok(new R.WasBasInputExhausted() instanceof Error);
  assert.equal(R.ABI_VERSION, 1);
  assert.equal(R.SCRATCH_BASE, 16);
});

check('strings cross memory as UTF-16 code units; memory grows by pages', () => {
  const host = newHost({}, 3);
  const text = 'Hi' + String.fromCodePoint(0x1f600) + String.fromCharCode(0xd800);
  const n = host.writeStr(text);
  assert.equal(n, 5);
  assert.equal(host.readStr(SCRATCH, n), text);
  const long = 'x'.repeat(40000);
  assert.equal(host.writeStr(long), 40000);
  assert.equal(host.memory.buffer.byteLength, 2 * R.PAGE_BYTES);
  assert.equal(host.readStr(SCRATCH, 40000), long);
  assert.throws(() => host.writeStr('y'.repeat(200000)), (e) => e instanceof R.WasBasRuntimeError && e.number === 7 && e.stmt === -1);
});

check('the host provides the 18 core wb imports', () => {
  assert.deepEqual(Object.keys(newHost().wb).sort(), [...CORE_IMPORTS].sort());
});

check('sleep always suspends and advances the virtual clock on perform', () => {
  const host = newHost();
  assert.equal(host.wb.timer(), 0);
  assert.equal(host.wb.sleep(250), 1);
  assert.deepEqual(host.pending, { kind: 'sleep', ms: 250 });
  host.perform();
  assert.equal(host.pending, null);
  assert.equal(host.wb.timer(), 0.25);
  host.wb.sleep(-5);
  host.perform();
  assert.equal(host.wb.timer(), 0.25);
});

check('slice refills fuel on status 0, suspends by policy and throws after a stop request', () => {
  const answers = [false, true];
  const fuel = [];
  let stops = 0;
  const host = R.createHost({ fuel: 1234, sliceSuspends: () => answers.shift() });
  host.bind({ memory: new WebAssembly.Memory({ initial: 1 }), wb_set_fuel: (n) => fuel.push(n), wb_stop: () => stops++ });
  assert.equal(host.wb.slice(), 0);
  assert.deepEqual(fuel, [1234]);
  assert.equal(host.wb.slice(), 1);
  assert.deepEqual(host.pending, { kind: 'slice' });
  assert.equal(host.slices, 2);
  host.requestStop();
  assert.equal(stops, 1);
  assert.throws(() => host.wb.slice(), R.WasBasStop);
});

check('rt_error and end throw', () => {
  const host = newHost();
  assert.throws(() => host.wb.rt_error(9, 4), (e) => e instanceof R.WasBasRuntimeError && e.number === 9 && e.stmt === 4);
  assert.throws(() => host.wb.end(3), (e) => e instanceof R.WasBasExit && e.code === 3);
});

check('math imports follow Go math where JS differs', () => {
  const wb = newHost().wb;
  assert.equal(wb.math_pow(1, NaN), 1);
  assert.equal(wb.math_pow(-1, Infinity), 1);
  assert.equal(wb.math_pow(2, 10), 1024);
  assert.ok(Number.isNaN(wb.math_pow(NaN, 1)));
  assert.equal(wb.math_sin(0), 0);
  assert.equal(wb.math_exp(0), 1);
  assert.equal(wb.math_log(1), 0);
  assert.equal(wb.math_atan(0), 0);
});

check('fmt_f64, fmt_f32 and parse_f64 cross the scratch area', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(0.1)), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f32(Math.fround(0.1))), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(-1e16)), '-1E+16');
  assert.equal(wb.parse_f64(SCRATCH, host.writeStr('  -3.5e2')), -350);
});

check('res_str, res_i32 and res_f64 return the pending result', () => {
  const host = newHost();
  host.result.str = 'abc';
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'abc');
  assert.equal(host.wb.res_i32(), 0);
  assert.equal(host.wb.res_f64(), 0);
});

check('wellFormed replaces lone surrogates only', () => {
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  assert.equal(R.wellFormed('a' + String.fromCharCode(0xdc00) + 'b'), 'a' + fffd + 'b');
  assert.equal(R.wellFormed(String.fromCharCode(0xd800)), fffd);
  assert.equal(R.wellFormed('x' + smile), 'x' + smile);
});

check('perform delivers input lines and ends with WasBasInputExhausted', () => {
  const host = newHost({ stdin: ['x'] });
  host.pending = { kind: 'input' };
  host.perform();
  assert.equal(host.result.str, 'x');
  host.pending = { kind: 'input' };
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${c.name}\n  ${err && err.message ? err.message.split('\n').join('\n  ') : err}`);
  }
}
if (failed > 0) {
  console.error(`wasbas runtime unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas runtime unit: ${checks.length} checks OK`);
```

- [ ] **Step 2: Run the test and confirm it fails**

```powershell
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: exit 1 with `Error: ENOENT: no such file or directory, open '…\ui\js\wasbas\runtime\core.js'`.

- [ ] **Step 3: Implement `core.js`**

File: `ui/js/wasbas/runtime/core.js`
```js
// WasBas runtime core (Part 0 §5, §6.6). Classic script that attaches to
// globalThis.WasBasRuntime: the error classes, number formatting and parsing (identical
// to Go internal/wasbas/numfmt), the host factory and the 18 core imports of module "wb".
// DOM-free: no timers, no network, no randomness. console.js adds the screen.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const ABI_VERSION = 1;
  const SCRATCH_BASE = 16;
  const PAGE_BYTES = 65536;
  const DEFAULT_FUEL = 1000000;
  const CHUNK = 8192;
  const REPLACEMENT = String.fromCharCode(0xfffd);

  // Runtime error texts, identical to Go diag.RuntimeMessage.
  const RUNTIME_MESSAGES = new Map([
    [3, 'Return without GoSub'],
    [4, 'Out of DATA'],
    [5, 'Illegal function call'],
    [6, 'Overflow'],
    [7, 'Out of memory'],
    [9, 'Subscript out of range'],
    [11, 'Division by zero'],
    [13, 'Type mismatch'],
    [28, 'Out of stack space'],
    [52, 'Bad file name or number'],
    [53, 'File not found'],
    [62, 'Input past end of file'],
    [91, 'Object variable not set'],
  ]);

  function runtimeMessage(number) {
    const text = RUNTIME_MESSAGES.get(number);
    return text === undefined ? 'Runtime error ' + number : text;
  }

  class WasBasRuntimeError extends Error {
    constructor(number, stmt) {
      super('runtime error ' + number + ' (' + runtimeMessage(number) + ')');
      this.name = 'WasBasRuntimeError';
      this.number = number;
      this.stmt = stmt;
    }
  }

  class WasBasExit extends Error {
    constructor(code) {
      super('exit code ' + code);
      this.name = 'WasBasExit';
      this.code = code;
    }
  }

  class WasBasStop extends Error {
    constructor() {
      super('stopped');
      this.name = 'WasBasStop';
    }
  }

  class WasBasInputExhausted extends Error {
    constructor() {
      super('input exhausted');
      this.name = 'WasBasInputExhausted';
    }
  }

  // sciParts turns an unsigned decimal text ("1.25e-7", "0.00012", "120", "1.0e+21") into
  // its significant digits (no leading or trailing zeros) and the exponent of the first digit.
  function sciParts(text) {
    let mantissa = text;
    let exp = 0;
    const k = text.indexOf('e');
    if (k >= 0) {
      mantissa = text.slice(0, k);
      exp = Number(text.slice(k + 1));
    }
    const dot = mantissa.indexOf('.');
    const intPart = dot >= 0 ? mantissa.slice(0, dot) : mantissa;
    const all = dot >= 0 ? intPart + mantissa.slice(dot + 1) : mantissa;
    let first = 0;
    while (first < all.length - 1 && all.charCodeAt(first) === 48) first++;
    let end = all.length;
    while (end > first + 1 && all.charCodeAt(end - 1) === 48) end--;
    return { digits: all.slice(first, end), exp: exp + intPart.length - 1 - first };
  }

  // presentDigits is §6.6 step 4: fixed form for -5 <= exp <= maxFixed, else d.dddE±x.
  function presentDigits(digits, exp, maxFixed) {
    const n = digits.length;
    if (exp >= -5 && exp <= maxFixed) {
      if (exp >= n - 1) return digits + '0'.repeat(exp - n + 1);
      if (exp >= 0) return digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1);
      return '0.' + '0'.repeat(-exp - 1) + digits;
    }
    return digits.charAt(0) + (n > 1 ? '.' + digits.slice(1) : '') + 'E' + (exp < 0 ? '-' : '+') + Math.abs(exp);
  }

  function specialText(x) {
    if (x !== x) return 'NaN';
    if (x === Infinity) return 'Inf';
    if (x === -Infinity) return '-Inf';
    if (x === 0) return '0';
    return null;
  }

  // formatDouble is the Str text of a Double: shortest round-trip digits (§6.6).
  function formatDouble(value) {
    const x = Number(value);
    const special = specialText(x);
    if (special !== null) return special;
    const parts = sciParts(Math.abs(x).toExponential());
    return (x < 0 ? '-' : '') + presentDigits(parts.digits, parts.exp, 15);
  }

  // formatSingle is the Str text of a Single: the first toPrecision(p), p = 1..9, that
  // converts back to the same float32 (§6.6).
  function formatSingle(value) {
    const x = Math.fround(Number(value));
    const special = specialText(x);
    if (special !== null) return special;
    const a = Math.abs(x);
    let text = a.toPrecision(9);
    for (let p = 1; p <= 9; p++) {
      const candidate = a.toPrecision(p);
      if (Math.fround(Number(candidate)) === a) {
        text = candidate;
        break;
      }
    }
    const parts = sciParts(text);
    return (x < 0 ? '-' : '') + presentDigits(parts.digits, parts.exp, 7);
  }

  function isDigit(c) {
    return c >= 48 && c <= 57;
  }

  function digitValue(c) {
    if (isDigit(c)) return c - 48;
    const lower = c | 32;
    return lower >= 97 && lower <= 102 ? lower - 87 : -1;
  }

  // parseVal is Val and the numeric Input field parser (§6.6).
  function parseVal(value) {
    const s = String(value);
    const n = s.length;
    let i = 0;
    while (i < n && (s.charCodeAt(i) === 32 || s.charCodeAt(i) === 9)) i++;
    if (i + 1 < n && s.charCodeAt(i) === 38) {
      const letter = s.charCodeAt(i + 1) | 32;
      const base = letter === 104 ? 16 : letter === 111 ? 8 : letter === 98 ? 2 : 0;
      if (base !== 0) {
        let v = 0;
        for (i += 2; i < n; i++) {
          const d = digitValue(s.charCodeAt(i));
          if (d < 0 || d >= base) break;
          v = v * base + d;
        }
        return v;
      }
    }
    let sign = '';
    if (i < n && (s.charCodeAt(i) === 43 || s.charCodeAt(i) === 45)) {
      if (s.charCodeAt(i) === 45) sign = '-';
      i++;
    }
    let start = i;
    while (i < n && isDigit(s.charCodeAt(i))) i++;
    const intDigits = s.slice(start, i);
    let fracDigits = '';
    if (i < n && s.charCodeAt(i) === 46) {
      i++;
      start = i;
      while (i < n && isDigit(s.charCodeAt(i))) i++;
      fracDigits = s.slice(start, i);
    }
    if (intDigits === '' && fracDigits === '') return 0;
    let expSign = '';
    let expDigits = '';
    if (i < n) {
      const letter = s.charCodeAt(i) | 32;
      if (letter === 101 || letter === 100) {
        let j = i + 1;
        let candidateSign = '';
        if (j < n && (s.charCodeAt(j) === 43 || s.charCodeAt(j) === 45)) {
          if (s.charCodeAt(j) === 45) candidateSign = '-';
          j++;
        }
        const digitsStart = j;
        while (j < n && isDigit(s.charCodeAt(j))) j++;
        if (j > digitsStart) {
          expSign = candidateSign;
          expDigits = s.slice(digitsStart, j);
        }
      }
    }
    expDigits = expDigits.replace(/^0+/, '');
    if (expDigits === '') expDigits = '0';
    if (expDigits.length > 6) expDigits = '999999';
    return Number(sign + (intDigits || '0') + '.' + (fracDigits || '0') + 'e' + expSign + expDigits);
  }

  // wellFormed replaces lone surrogates with U+FFFD (the UTF-8 conversion of §6.5).
  function wellFormed(value) {
    const s = String(value);
    if (typeof s.toWellFormed === 'function') return s.toWellFormed();
    let out = '';
    let from = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
        if (d >= 0xdc00 && d <= 0xdfff) {
          i++;
          continue;
        }
      } else if (c < 0xdc00 || c > 0xdfff) {
        continue;
      }
      out += s.slice(from, i) + REPLACEMENT;
      from = i + 1;
    }
    return from === 0 ? s : out + s.slice(from);
  }

  // goPow is Math.pow with the special cases of Go math.Pow where the two differ.
  function goPow(x, y) {
    if (x === 1) return 1;
    if (x === -1 && (y === Infinity || y === -Infinity)) return 1;
    return Math.pow(x, y);
  }

  // createHost returns the host state with its import object host.wb. Options: stdin
  // (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function
  // returning true when wb.slice must suspend instead of refilling fuel at once).
  function createHost(options) {
    const opts = options || {};
    const host = {
      wb: {},
      exports: null,
      memory: null,
      fuel: opts.fuel > 0 ? opts.fuel : DEFAULT_FUEL,
      clockMs: 0,
      stdin: Array.isArray(opts.stdin) ? opts.stdin.slice() : [],
      stdinPos: 0,
      keys: typeof opts.keys === 'string' ? opts.keys : '',
      keyPos: 0,
      pending: null,
      result: { i32: 0, f64: 0, str: '' },
      slices: 0,
      stopRequested: false,
      sliceSuspends: typeof opts.sliceSuspends === 'function' ? opts.sliceSuspends : function () { return false; },
      console: null,
    };

    host.bind = function (exports) {
      host.exports = exports;
      host.memory = exports.memory;
    };

    // ensureMemory grows memory by whole pages until it holds bytes; failure is error 7.
    host.ensureMemory = function (bytes) {
      const memory = host.memory;
      if (!memory) throw new Error('wasbas: no memory bound');
      const have = memory.buffer.byteLength;
      if (bytes <= have) return;
      try {
        memory.grow(Math.ceil((bytes - have) / PAGE_BYTES));
      } catch (err) {
        throw new WasBasRuntimeError(7, -1);
      }
    };

    host.readStr = function (ptr, len) {
      if (len <= 0) return '';
      const units = new Uint16Array(host.memory.buffer, ptr, len);
      let text = '';
      for (let i = 0; i < len; i += CHUNK) {
        text += String.fromCharCode.apply(null, units.subarray(i, Math.min(len, i + CHUNK)));
      }
      return text;
    };

    // writeStr writes UTF-16LE code units at SCRATCH_BASE and returns the length.
    host.writeStr = function (value) {
      const text = String(value);
      host.ensureMemory(SCRATCH_BASE + 2 * text.length);
      const units = new Uint16Array(host.memory.buffer, SCRATCH_BASE, text.length);
      for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
      return text.length;
    };

    host.refillFuel = function () {
      if (host.exports && typeof host.exports.wb_set_fuel === 'function') host.exports.wb_set_fuel(host.fuel);
    };

    // requestStop makes the next fuel check call wb.slice, which then throws WasBasStop.
    host.requestStop = function () {
      host.stopRequested = true;
      if (host.exports && typeof host.exports.wb_stop === 'function') host.exports.wb_stop();
    };

    // perform carries out the pending request before the scheduler calls wb_resume.
    host.perform = function () {
      const request = host.pending;
      host.pending = null;
      if (!request) return;
      if (request.kind === 'sleep') {
        host.clockMs += Math.max(request.ms, 0);
        return;
      }
      if (request.kind === 'input') {
        if (host.stdinPos >= host.stdin.length) throw new WasBasInputExhausted();
        const line = String(host.stdin[host.stdinPos++]);
        if (host.console) host.console.print(line + '\n');
        host.result.str = line;
      }
      // 'slice' needs nothing here: the scheduler sets fuel before wb_resume.
    };

    for (const name of Object.keys(R.modules)) R.modules[name](host);
    return host;
  }

  function installCore(host) {
    const wb = host.wb;
    wb.sleep = function (ms) {
      host.pending = { kind: 'sleep', ms: ms | 0 };
      return 1;
    };
    wb.timer = function () {
      return host.clockMs / 1000;
    };
    wb.slice = function () {
      host.slices++;
      if (host.stopRequested) throw new WasBasStop();
      if (host.sliceSuspends()) {
        host.pending = { kind: 'slice' };
        return 1;
      }
      host.refillFuel();
      return 0;
    };
    wb.rt_error = function (number, stmt) {
      throw new WasBasRuntimeError(number | 0, stmt | 0);
    };
    wb.end = function (code) {
      throw new WasBasExit(code | 0);
    };
    wb.math_sin = function (x) { return Math.sin(x); };
    wb.math_cos = function (x) { return Math.cos(x); };
    wb.math_tan = function (x) { return Math.tan(x); };
    wb.math_atan = function (x) { return Math.atan(x); };
    wb.math_exp = function (x) { return Math.exp(x); };
    wb.math_log = function (x) { return Math.log(x); };
    wb.math_pow = goPow;
    wb.fmt_f64 = function (x) {
      return host.writeStr(formatDouble(x));
    };
    wb.fmt_f32 = function (x) {
      return host.writeStr(formatSingle(x));
    };
    wb.parse_f64 = function (ptr, len) {
      return parseVal(host.readStr(ptr, len));
    };
    wb.res_i32 = function () {
      return host.result.i32 | 0;
    };
    wb.res_f64 = function () {
      return host.result.f64;
    };
    wb.res_str = function () {
      return host.writeStr(host.result.str);
    };
  }

  R.ABI_VERSION = ABI_VERSION;
  R.SCRATCH_BASE = SCRATCH_BASE;
  R.PAGE_BYTES = PAGE_BYTES;
  R.DEFAULT_FUEL = DEFAULT_FUEL;
  R.WasBasRuntimeError = WasBasRuntimeError;
  R.WasBasExit = WasBasExit;
  R.WasBasStop = WasBasStop;
  R.WasBasInputExhausted = WasBasInputExhausted;
  R.runtimeMessage = runtimeMessage;
  R.formatDouble = formatDouble;
  R.formatSingle = formatSingle;
  R.parseVal = parseVal;
  R.wellFormed = wellFormed;
  R.mathPow = goPow;
  R.createHost = createHost;
  R.modules.core = installCore;
})();
```

- [ ] **Step 4: Run the tests and the ui guards; confirm they pass**

```powershell
node scripts/wasbas/test-runtime-unit.mjs
go test ./ui -run '^(TestShippedWebAssetsLoadNothingExternal|TestFrontend_JS_HardcodedUIToasts|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_StaticI18nKeysExistInEnglishBundle|TestUIAvoidsCookieConsentClassPrefix)$' -count=1
```
Expected: `wasbas runtime unit: 14 checks OK`, then `ok  	aurago/ui`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): JS runtime core with number formatting and core imports" -- ui/js/wasbas/runtime/core.js scripts/wasbas/test-runtime-unit.mjs
```

---

### Task D6: `console.js` screen model

**Files:**
- Modify (rewrite, own file): `scripts/wasbas/test-runtime-unit.mjs`
- Create: `ui/js/wasbas/runtime/console.js`

- [ ] **Step 1: Write the failing test**

This is the complete file. The D5 checks are kept, the import-name check now expects 26 names, and the console checks are added.

File: `scripts/wasbas/test-runtime-unit.mjs`
```js
// Unit tests for the WasBas JS runtime: core.js and console.js (Part 0 §5, §6.5, §6.6).
// Run: node scripts/wasbas/test-runtime-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ui', 'js', 'wasbas', 'runtime');
for (const name of ['core.js', 'console.js']) {
  const filename = path.join(RUNTIME_DIR, name);
  vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
}

const R = globalThis.WasBasRuntime;
const SCRATCH = 16;
const CORE_IMPORTS = ['sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str'];
const CONSOLE_IMPORTS = ['print_str', 'print_zone', 'cls', 'locate', 'color', 'width', 'input_line', 'inkey'];

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function newHost(opts, maxPages) {
  const host = R.createHost(opts || {});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: maxPages || 16 }) });
  return host;
}

function show(host, text) {
  host.wb.print_str(SCRATCH, host.writeStr(text));
}

check('formatDouble follows Part 0 §6.6', () => {
  const a = 0.1;
  const b = 0.2;
  const cases = [
    [0.1, '0.1'], [1e-5, '0.00001'], [1e-6, '1E-6'], [1e15, '1000000000000000'], [1e16, '1E+16'],
    [a + b, '0.30000000000000004'], [2.5, '2.5'], [-0, '0'], [0, '0'], [NaN, 'NaN'], [Infinity, 'Inf'],
    [-Infinity, '-Inf'], [-1.5, '-1.5'], [123456789, '123456789'], [0.000123, '0.000123'],
    [1234.5678, '1234.5678'], [1.5e300, '1.5E+300'], [5e-324, '5E-324'], [-2.5e-7, '-2.5E-7'], [100, '100'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatDouble(x), want, `formatDouble(${x})`);
});

check('formatSingle uses the first toPrecision that round-trips', () => {
  const cases = [
    [0.1, '0.1'], [1 / 3, '0.33333334'], [1e8, '1E+8'], [16777216, '16777216'], [16777218, '16777218'],
    [1e7, '10000000'], [123456.789, '123456.79'], [3.14159, '3.14159'], [-2.5, '-2.5'], [1e-6, '1E-6'],
    [0, '0'], [NaN, 'NaN'], [-Infinity, '-Inf'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatSingle(Math.fround(x)), want, `formatSingle(${x})`);
});

check('parseVal follows Part 0 §6.6', () => {
  const cases = [
    ['  12abc', 12], ['-3.5e2', -350], ['1e', 1], ['.5', 0.5], ['&HFF', 255], ['1_000', 1], ['- 3', 0], ['', 0],
    ['&O17', 15], ['&B101', 5], ['&hff', 255], ['&H', 0], ['1.5D2', 150], ['\t42', 42], ['+.5e-1', 0.05],
    ['1e999999', Infinity], ['1e0000003', 1000], ['12.34.56', 12.34], ['e5', 0],
  ];
  for (const [text, want] of cases) assert.equal(R.parseVal(text), want, `parseVal(${JSON.stringify(text)})`);
  assert.ok(Object.is(R.parseVal('-0'), -0));
  assert.ok(Object.is(R.parseVal(''), 0));
});

check('runtimeMessage and the error classes', () => {
  assert.equal(R.runtimeMessage(9), 'Subscript out of range');
  assert.equal(R.runtimeMessage(28), 'Out of stack space');
  assert.equal(R.runtimeMessage(99), 'Runtime error 99');
  const err = new R.WasBasRuntimeError(9, 3);
  assert.ok(err instanceof Error);
  assert.equal(err.number, 9);
  assert.equal(err.stmt, 3);
  assert.equal(new R.WasBasExit(3).code, 3);
  assert.ok(new R.WasBasStop() instanceof Error);
  assert.ok(new R.WasBasInputExhausted() instanceof Error);
  assert.equal(R.ABI_VERSION, 1);
  assert.equal(R.SCRATCH_BASE, 16);
});

check('strings cross memory as UTF-16 code units; memory grows by pages', () => {
  const host = newHost({}, 3);
  const text = 'Hi' + String.fromCodePoint(0x1f600) + String.fromCharCode(0xd800);
  const n = host.writeStr(text);
  assert.equal(n, 5);
  assert.equal(host.readStr(SCRATCH, n), text);
  const long = 'x'.repeat(40000);
  assert.equal(host.writeStr(long), 40000);
  assert.equal(host.memory.buffer.byteLength, 2 * R.PAGE_BYTES);
  assert.equal(host.readStr(SCRATCH, 40000), long);
  assert.throws(() => host.writeStr('y'.repeat(200000)), (e) => e instanceof R.WasBasRuntimeError && e.number === 7 && e.stmt === -1);
});

check('the host provides the 26 wb imports', () => {
  const names = Object.keys(newHost().wb).sort();
  assert.equal(names.length, 26);
  assert.deepEqual(names, [...CORE_IMPORTS, ...CONSOLE_IMPORTS].sort());
});

check('sleep always suspends and advances the virtual clock on perform', () => {
  const host = newHost();
  assert.equal(host.wb.timer(), 0);
  assert.equal(host.wb.sleep(250), 1);
  assert.deepEqual(host.pending, { kind: 'sleep', ms: 250 });
  host.perform();
  assert.equal(host.pending, null);
  assert.equal(host.wb.timer(), 0.25);
  host.wb.sleep(-5);
  host.perform();
  assert.equal(host.wb.timer(), 0.25);
});

check('slice refills fuel on status 0, suspends by policy and throws after a stop request', () => {
  const answers = [false, true];
  const fuel = [];
  let stops = 0;
  const host = R.createHost({ fuel: 1234, sliceSuspends: () => answers.shift() });
  host.bind({ memory: new WebAssembly.Memory({ initial: 1 }), wb_set_fuel: (n) => fuel.push(n), wb_stop: () => stops++ });
  assert.equal(host.wb.slice(), 0);
  assert.deepEqual(fuel, [1234]);
  assert.equal(host.wb.slice(), 1);
  assert.deepEqual(host.pending, { kind: 'slice' });
  assert.equal(host.slices, 2);
  host.requestStop();
  assert.equal(stops, 1);
  assert.throws(() => host.wb.slice(), R.WasBasStop);
});

check('rt_error and end throw', () => {
  const host = newHost();
  assert.throws(() => host.wb.rt_error(9, 4), (e) => e instanceof R.WasBasRuntimeError && e.number === 9 && e.stmt === 4);
  assert.throws(() => host.wb.end(3), (e) => e instanceof R.WasBasExit && e.code === 3);
});

check('math imports follow Go math where JS differs', () => {
  const wb = newHost().wb;
  assert.equal(wb.math_pow(1, NaN), 1);
  assert.equal(wb.math_pow(-1, Infinity), 1);
  assert.equal(wb.math_pow(2, 10), 1024);
  assert.ok(Number.isNaN(wb.math_pow(NaN, 1)));
  assert.equal(wb.math_sin(0), 0);
  assert.equal(wb.math_exp(0), 1);
  assert.equal(wb.math_log(1), 0);
  assert.equal(wb.math_atan(0), 0);
});

check('fmt_f64, fmt_f32 and parse_f64 cross the scratch area', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(0.1)), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f32(Math.fround(0.1))), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(-1e16)), '-1E+16');
  assert.equal(wb.parse_f64(SCRATCH, host.writeStr('  -3.5e2')), -350);
});

check('res_str, res_i32 and res_f64 return the pending result', () => {
  const host = newHost();
  host.result.str = 'abc';
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'abc');
  assert.equal(host.wb.res_i32(), 0);
  assert.equal(host.wb.res_f64(), 0);
});

check('wellFormed replaces lone surrogates only', () => {
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  assert.equal(R.wellFormed('a' + String.fromCharCode(0xdc00) + 'b'), 'a' + fffd + 'b');
  assert.equal(R.wellFormed(String.fromCharCode(0xd800)), fffd);
  assert.equal(R.wellFormed('x' + smile), 'x' + smile);
});

check('perform delivers input lines and ends with WasBasInputExhausted', () => {
  const host = newHost({ stdin: ['x'] });
  host.pending = { kind: 'input' };
  host.perform();
  assert.equal(host.result.str, 'x');
  host.pending = { kind: 'input' };
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

check('print writes to the screen and to the stdout stream', () => {
  const host = newHost();
  show(host, 'Hello\n');
  assert.equal(host.console.stdout(), 'Hello\n');
  assert.equal(host.console.render(), 'Hello\n');
  assert.equal(host.console.touched, false);
});

check('print wraps after column 80 only when the next unit arrives', () => {
  const host = newHost();
  show(host, 'x'.repeat(80));
  assert.equal(host.console.col, 81);
  show(host, '\n');
  show(host, 'z');
  assert.equal(host.console.render(), 'x'.repeat(80) + '\nz\n');
  const other = newHost();
  show(other, 'x'.repeat(80) + 'y');
  assert.equal(other.console.render(), 'x'.repeat(80) + '\ny\n');
});

check('a newline below row 25 scrolls the screen up', () => {
  const host = newHost();
  let text = '';
  for (let i = 1; i <= 26; i++) text += 'L' + i + '\n';
  show(host, text);
  let want = '';
  for (let i = 3; i <= 26; i++) want += 'L' + i + '\n';
  assert.equal(host.console.render(), want);
  assert.equal(host.console.stdout(), text);
});

check('tab prints spaces up to the next multiple of 8, at least one', () => {
  const host = newHost();
  show(host, 'a\tb\n\tx');
  assert.equal(host.console.render(), 'a       b\n        x\n');
});

check('print_zone advances to the next 14-column zone or prints a newline', () => {
  const host = newHost();
  show(host, 'ab');
  host.wb.print_zone();
  show(host, 'c');
  assert.equal(host.console.render(), 'ab' + ' '.repeat(12) + 'c\n');
  const other = newHost();
  show(other, 'x'.repeat(69));
  other.wb.print_zone();
  assert.equal(other.console.col, 71);
  other.wb.print_zone();
  assert.equal(other.console.row, 2);
  assert.equal(other.console.stdout(), 'x'.repeat(69) + ' \n');
});

check('carriage return goes to column 1; control characters show as spaces', () => {
  const host = newHost();
  const bell = String.fromCharCode(7);
  show(host, 'abc\rX\na' + bell + 'b');
  assert.equal(host.console.render(), 'Xbc\na b\n');
  assert.equal(host.console.stdout(), 'abc\rX\na' + bell + 'b');
});

check('locate, color and width validate, return 0 or 5, and set touched', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(wb.locate(3, 5), 0);
  show(host, 'Q');
  assert.equal(host.console.render(), '\n\n    Q\n');
  assert.equal(host.console.touched, true);
  assert.equal(wb.locate(0, 1), 5);
  assert.equal(wb.locate(26, 1), 5);
  assert.equal(wb.locate(-1, 81), 5);
  assert.equal(wb.locate(-1, -1), 0);
  assert.equal(host.console.row, 3);
  assert.equal(host.console.col, 6);
  assert.equal(wb.color(15, -1), 0);
  assert.equal(host.console.fg, 15);
  assert.equal(wb.color(16, 0), 5);
  assert.equal(wb.color(-1, -2), 5);
  assert.equal(host.console.fg, 15);
  assert.equal(wb.width(60, -1), 5);
  assert.equal(wb.width(80, 30), 5);
  assert.equal(wb.width(40, -1), 0);
  assert.equal(host.console.width, 40);
  assert.equal(host.console.render(), '');
  assert.equal(wb.width(80, 43), 0);
  assert.equal(host.console.height, 43);
  assert.equal(host.console.stdout(), 'Q');
});

check('render trims trailing spaces and trailing empty rows', () => {
  const host = newHost();
  show(host, 'ab   \n\n\n');
  assert.equal(host.console.render(), 'ab\n');
  assert.equal(newHost().console.render(), '');
});

check('cls clears the screen but not the stream', () => {
  const host = newHost();
  show(host, 'abc');
  host.wb.cls();
  assert.equal(host.console.render(), '');
  show(host, 'Z');
  assert.equal(host.console.render(), 'Z\n');
  assert.equal(host.console.stdout(), 'abcZ');
});

check('lone surrogates become U+FFFD in stdout and screen', () => {
  const host = newHost();
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  show(host, 'A' + String.fromCharCode(0xd83d) + '\n' + smile);
  assert.equal(host.console.stdout(), 'A' + fffd + '\n' + smile);
  assert.equal(host.console.render(), 'A' + fffd + '\n' + smile + '\n');
});

check('input_line suspends; perform echoes the line and res_str returns it', () => {
  const host = newHost({ stdin: ['Bob'] });
  assert.equal(host.wb.input_line(), 1);
  assert.deepEqual(host.pending, { kind: 'input' });
  host.perform();
  assert.equal(host.console.stdout(), 'Bob\n');
  assert.equal(host.console.render(), 'Bob\n');
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'Bob');
  assert.equal(host.wb.input_line(), 1);
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

check('inkey returns the next key code unit, then the empty string', () => {
  const host = newHost({ keys: 'ab' });
  assert.equal(host.readStr(SCRATCH, host.wb.inkey()), 'a');
  assert.equal(host.readStr(SCRATCH, host.wb.inkey()), 'b');
  assert.equal(host.wb.inkey(), 0);
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${c.name}\n  ${err && err.message ? err.message.split('\n').join('\n  ') : err}`);
  }
}
if (failed > 0) {
  console.error(`wasbas runtime unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas runtime unit: ${checks.length} checks OK`);
```

- [ ] **Step 2: Run the test and confirm it fails**

```powershell
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: exit 1 with `Error: ENOENT: no such file or directory, open '…\ui\js\wasbas\runtime\console.js'`.

- [ ] **Step 3: Implement `console.js`**

File: `ui/js/wasbas/runtime/console.js`
```js
// WasBas console (Part 0 §6.5). Classic script loaded after core.js: the screen model
// (identical to Go internal/wasbas/host/screen.go) and the 8 console imports of module
// "wb". DOM-free; a later IDE renders host.console itself.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const SPACE = 32;
  const DEFAULT_WIDTH = 80;
  const DEFAULT_HEIGHT = 25;
  const ZONE = 14;
  const TAB = 8;

  function blankRow(width) {
    return new Uint16Array(width).fill(SPACE);
  }

  // createScreen returns a W×H grid of UTF-16 code units with a 1-based cursor, the
  // colours, the touched flag and the stdout stream (every text passed to print).
  function createScreen() {
    const screen = {
      width: DEFAULT_WIDTH,
      height: DEFAULT_HEIGHT,
      row: 1,
      col: 1,
      fg: 7,
      bg: 0,
      rows: [],
      touched: false,
      stream: [],
    };

    screen.clear = function () {
      screen.rows = [];
      for (let r = 0; r < screen.height; r++) screen.rows.push(blankRow(screen.width));
      screen.row = 1;
      screen.col = 1;
    };

    screen.newline = function () {
      screen.col = 1;
      screen.row++;
      if (screen.row > screen.height) {
        screen.rows.shift();
        screen.rows.push(blankRow(screen.width));
        screen.row = screen.height;
      }
    };

    // put stores one printable unit; a cursor at W+1 (pending wrap) moves to the next row first.
    screen.put = function (c) {
      if (screen.col > screen.width) screen.newline();
      screen.rows[screen.row - 1][screen.col - 1] = c < 32 ? SPACE : c;
      screen.col++;
    };

    screen.print = function (value) {
      const text = String(value);
      screen.stream.push(text);
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c === 10) {
          screen.newline();
        } else if (c === 13) {
          screen.col = 1;
        } else if (c === 9) {
          do {
            screen.put(SPACE);
          } while ((screen.col - 1) % TAB !== 0);
        } else {
          screen.put(c);
        }
      }
    };

    screen.zone = function () {
      const next = (Math.floor((screen.col - 1) / ZONE) + 1) * ZONE + 1;
      if (next > screen.width) screen.print('\n');
      else screen.print(' '.repeat(next - screen.col));
    };

    screen.cls = function () {
      screen.touched = true;
      screen.clear();
    };

    // locate: -1 keeps a coordinate; values outside 1..H / 1..W return 5 and change nothing.
    screen.locate = function (row, col) {
      screen.touched = true;
      if ((row !== -1 && (row < 1 || row > screen.height)) || (col !== -1 && (col < 1 || col > screen.width))) return 5;
      if (row !== -1) screen.row = row;
      if (col !== -1) screen.col = col;
      return 0;
    };

    screen.color = function (fg, bg) {
      screen.touched = true;
      if ((fg !== -1 && (fg < 0 || fg > 15)) || (bg !== -1 && (bg < 0 || bg > 15))) return 5;
      if (fg !== -1) screen.fg = fg;
      if (bg !== -1) screen.bg = bg;
      return 0;
    };

    // setWidth: cols 40 or 80; rows -1 (keep), 25, 43 or 50; resizes and clears.
    screen.setWidth = function (cols, rows) {
      screen.touched = true;
      if (cols !== 40 && cols !== 80) return 5;
      if (rows !== -1 && rows !== 25 && rows !== 43 && rows !== 50) return 5;
      screen.width = cols;
      if (rows !== -1) screen.height = rows;
      screen.clear();
      return 0;
    };

    // render: rows without trailing spaces, trailing empty rows dropped, each row + "\n".
    screen.render = function () {
      const lines = screen.rows.map(function (row) {
        let end = row.length;
        while (end > 0 && row[end - 1] === SPACE) end--;
        return String.fromCharCode.apply(null, row.subarray(0, end));
      });
      while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      let out = '';
      for (const line of lines) out += line + '\n';
      return R.wellFormed(out);
    };

    screen.stdout = function () {
      return R.wellFormed(screen.stream.join(''));
    };

    screen.clear();
    return screen;
  }

  function installConsole(host) {
    const screen = createScreen();
    host.console = screen;
    const wb = host.wb;
    wb.print_str = function (ptr, len) {
      screen.print(host.readStr(ptr, len));
    };
    wb.print_zone = function () {
      screen.zone();
    };
    wb.cls = function () {
      screen.cls();
    };
    wb.locate = function (row, col) {
      return screen.locate(row | 0, col | 0);
    };
    wb.color = function (fg, bg) {
      return screen.color(fg | 0, bg | 0);
    };
    wb.width = function (cols, rows) {
      return screen.setWidth(cols | 0, rows | 0);
    };
    wb.input_line = function () {
      host.pending = { kind: 'input' };
      return 1;
    };
    wb.inkey = function () {
      if (host.keyPos >= host.keys.length) return host.writeStr('');
      return host.writeStr(host.keys.charAt(host.keyPos++));
    };
  }

  R.createScreen = createScreen;
  R.modules.console = installConsole;
})();
```

- [ ] **Step 4: Run the tests and the ui guards; confirm they pass**

```powershell
node scripts/wasbas/test-runtime-unit.mjs
go test ./ui -run '^(TestShippedWebAssetsLoadNothingExternal|TestFrontend_JS_HardcodedUIToasts|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_StaticI18nKeysExistInEnglishBundle|TestUIAvoidsCookieConsentClassPrefix)$' -count=1
```
Expected: `wasbas runtime unit: 26 checks OK`, then `ok  	aurago/ui`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): JS console screen model and console imports" -- ui/js/wasbas/runtime/console.js scripts/wasbas/test-runtime-unit.mjs
```

---

### Task D7: Node host

**Files:**
- Modify (rewrite, own file): `scripts/wasbas/test-runtime-unit.mjs`
- Create: `scripts/wasbas/node-host.mjs`

- [ ] **Step 1: Write the failing test**

This is the complete file. It now loads the runtime through `node-host.mjs` and adds the host checks. The hand-assembled `TEST_MODULE` is described in its comment:
- `wb_main` prints "Hi" from offset 16 and returns the status of `wb.sleep(7)`;
- `wb_resume` calls `wb.rt_error(9, 3)`.

File: `scripts/wasbas/test-runtime-unit.mjs`
```js
// Unit tests for the WasBas JS runtime (core.js, console.js) and the Node host (Part 0 §5, §6, §10).
// Run: node scripts/wasbas/test-runtime-unit.mjs
import assert from 'node:assert/strict';
import { loadRuntime, mulberry32, runModule, RUNTIME_FILES } from './node-host.mjs';

const R = loadRuntime();
const SCRATCH = 16;
const CORE_IMPORTS = ['sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str'];
const CONSOLE_IMPORTS = ['print_str', 'print_zone', 'cls', 'locate', 'color', 'width', 'input_line', 'inkey'];

// Hand-assembled module. Imports wb.print_str, wb.sleep, wb.rt_error; exports memory,
// wb_main (print "Hi" from the data segment at 16, return wb.sleep(7)), wb_resume
// (wb.rt_error(9, 3), unreachable) and wb_set_fuel (drops its argument).
const TEST_MODULE = [
  '0061736d01000000',
  '01130460027f7f0060017f017f6000017f60017f00',
  '022903027762097072696e745f737472000002776205736c65657000010277620872745f6572726f720000',
  '030403020203',
  '0503010001',
  '072e04066d656d6f727902000777625f6d61696e00030977625f726573756d6500040b77625f7365745f6675656c0005',
  '0a1e030c00411041021000410710010b0900410941031002000b050020001a0b',
  '0b0a010041100b0448006900',
].join('');
const TEST_MAP = { version: 1, profile: 'ide', files: ['t.bas'], stmts: [[0, 1, 1, 1, 5], [0, 2, 1, 2, 5], [0, 3, 1, 3, 5], [0, 4, 1, 4, 5]], funcs: [], offsets: [] };

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function hexBytes(hex) {
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

function newHost(opts, maxPages) {
  const host = R.createHost(opts || {});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: maxPages || 16 }) });
  return host;
}

function show(host, text) {
  host.wb.print_str(SCRATCH, host.writeStr(text));
}

check('formatDouble follows Part 0 §6.6', () => {
  const a = 0.1;
  const b = 0.2;
  const cases = [
    [0.1, '0.1'], [1e-5, '0.00001'], [1e-6, '1E-6'], [1e15, '1000000000000000'], [1e16, '1E+16'],
    [a + b, '0.30000000000000004'], [2.5, '2.5'], [-0, '0'], [0, '0'], [NaN, 'NaN'], [Infinity, 'Inf'],
    [-Infinity, '-Inf'], [-1.5, '-1.5'], [123456789, '123456789'], [0.000123, '0.000123'],
    [1234.5678, '1234.5678'], [1.5e300, '1.5E+300'], [5e-324, '5E-324'], [-2.5e-7, '-2.5E-7'], [100, '100'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatDouble(x), want, `formatDouble(${x})`);
});

check('formatSingle uses the first toPrecision that round-trips', () => {
  const cases = [
    [0.1, '0.1'], [1 / 3, '0.33333334'], [1e8, '1E+8'], [16777216, '16777216'], [16777218, '16777218'],
    [1e7, '10000000'], [123456.789, '123456.79'], [3.14159, '3.14159'], [-2.5, '-2.5'], [1e-6, '1E-6'],
    [0, '0'], [NaN, 'NaN'], [-Infinity, '-Inf'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatSingle(Math.fround(x)), want, `formatSingle(${x})`);
});

check('parseVal follows Part 0 §6.6', () => {
  const cases = [
    ['  12abc', 12], ['-3.5e2', -350], ['1e', 1], ['.5', 0.5], ['&HFF', 255], ['1_000', 1], ['- 3', 0], ['', 0],
    ['&O17', 15], ['&B101', 5], ['&hff', 255], ['&H', 0], ['1.5D2', 150], ['\t42', 42], ['+.5e-1', 0.05],
    ['1e999999', Infinity], ['1e0000003', 1000], ['12.34.56', 12.34], ['e5', 0],
  ];
  for (const [text, want] of cases) assert.equal(R.parseVal(text), want, `parseVal(${JSON.stringify(text)})`);
  assert.ok(Object.is(R.parseVal('-0'), -0));
  assert.ok(Object.is(R.parseVal(''), 0));
});

check('runtimeMessage and the error classes', () => {
  assert.equal(R.runtimeMessage(9), 'Subscript out of range');
  assert.equal(R.runtimeMessage(28), 'Out of stack space');
  assert.equal(R.runtimeMessage(99), 'Runtime error 99');
  const err = new R.WasBasRuntimeError(9, 3);
  assert.ok(err instanceof Error);
  assert.equal(err.number, 9);
  assert.equal(err.stmt, 3);
  assert.equal(new R.WasBasExit(3).code, 3);
  assert.ok(new R.WasBasStop() instanceof Error);
  assert.ok(new R.WasBasInputExhausted() instanceof Error);
  assert.equal(R.ABI_VERSION, 1);
  assert.equal(R.SCRATCH_BASE, 16);
});

check('strings cross memory as UTF-16 code units; memory grows by pages', () => {
  const host = newHost({}, 3);
  const text = 'Hi' + String.fromCodePoint(0x1f600) + String.fromCharCode(0xd800);
  const n = host.writeStr(text);
  assert.equal(n, 5);
  assert.equal(host.readStr(SCRATCH, n), text);
  const long = 'x'.repeat(40000);
  assert.equal(host.writeStr(long), 40000);
  assert.equal(host.memory.buffer.byteLength, 2 * R.PAGE_BYTES);
  assert.equal(host.readStr(SCRATCH, 40000), long);
  assert.throws(() => host.writeStr('y'.repeat(200000)), (e) => e instanceof R.WasBasRuntimeError && e.number === 7 && e.stmt === -1);
});

check('the host provides the 26 wb imports', () => {
  const names = Object.keys(newHost().wb).sort();
  assert.equal(names.length, 26);
  assert.deepEqual(names, [...CORE_IMPORTS, ...CONSOLE_IMPORTS].sort());
});

check('sleep always suspends and advances the virtual clock on perform', () => {
  const host = newHost();
  assert.equal(host.wb.timer(), 0);
  assert.equal(host.wb.sleep(250), 1);
  assert.deepEqual(host.pending, { kind: 'sleep', ms: 250 });
  host.perform();
  assert.equal(host.pending, null);
  assert.equal(host.wb.timer(), 0.25);
  host.wb.sleep(-5);
  host.perform();
  assert.equal(host.wb.timer(), 0.25);
});

check('slice refills fuel on status 0, suspends by policy and throws after a stop request', () => {
  const answers = [false, true];
  const fuel = [];
  let stops = 0;
  const host = R.createHost({ fuel: 1234, sliceSuspends: () => answers.shift() });
  host.bind({ memory: new WebAssembly.Memory({ initial: 1 }), wb_set_fuel: (n) => fuel.push(n), wb_stop: () => stops++ });
  assert.equal(host.wb.slice(), 0);
  assert.deepEqual(fuel, [1234]);
  assert.equal(host.wb.slice(), 1);
  assert.deepEqual(host.pending, { kind: 'slice' });
  assert.equal(host.slices, 2);
  host.requestStop();
  assert.equal(stops, 1);
  assert.throws(() => host.wb.slice(), R.WasBasStop);
});

check('rt_error and end throw', () => {
  const host = newHost();
  assert.throws(() => host.wb.rt_error(9, 4), (e) => e instanceof R.WasBasRuntimeError && e.number === 9 && e.stmt === 4);
  assert.throws(() => host.wb.end(3), (e) => e instanceof R.WasBasExit && e.code === 3);
});

check('math imports follow Go math where JS differs', () => {
  const wb = newHost().wb;
  assert.equal(wb.math_pow(1, NaN), 1);
  assert.equal(wb.math_pow(-1, Infinity), 1);
  assert.equal(wb.math_pow(2, 10), 1024);
  assert.ok(Number.isNaN(wb.math_pow(NaN, 1)));
  assert.equal(wb.math_sin(0), 0);
  assert.equal(wb.math_exp(0), 1);
  assert.equal(wb.math_log(1), 0);
  assert.equal(wb.math_atan(0), 0);
});

check('fmt_f64, fmt_f32 and parse_f64 cross the scratch area', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(0.1)), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f32(Math.fround(0.1))), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(-1e16)), '-1E+16');
  assert.equal(wb.parse_f64(SCRATCH, host.writeStr('  -3.5e2')), -350);
});

check('res_str, res_i32 and res_f64 return the pending result', () => {
  const host = newHost();
  host.result.str = 'abc';
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'abc');
  assert.equal(host.wb.res_i32(), 0);
  assert.equal(host.wb.res_f64(), 0);
});

check('wellFormed replaces lone surrogates only', () => {
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  assert.equal(R.wellFormed('a' + String.fromCharCode(0xdc00) + 'b'), 'a' + fffd + 'b');
  assert.equal(R.wellFormed(String.fromCharCode(0xd800)), fffd);
  assert.equal(R.wellFormed('x' + smile), 'x' + smile);
});

check('perform delivers input lines and ends with WasBasInputExhausted', () => {
  const host = newHost({ stdin: ['x'] });
  host.pending = { kind: 'input' };
  host.perform();
  assert.equal(host.result.str, 'x');
  host.pending = { kind: 'input' };
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

check('print writes to the screen and to the stdout stream', () => {
  const host = newHost();
  show(host, 'Hello\n');
  assert.equal(host.console.stdout(), 'Hello\n');
  assert.equal(host.console.render(), 'Hello\n');
  assert.equal(host.console.touched, false);
});

check('print wraps after column 80 only when the next unit arrives', () => {
  const host = newHost();
  show(host, 'x'.repeat(80));
  assert.equal(host.console.col, 81);
  show(host, '\n');
  show(host, 'z');
  assert.equal(host.console.render(), 'x'.repeat(80) + '\nz\n');
  const other = newHost();
  show(other, 'x'.repeat(80) + 'y');
  assert.equal(other.console.render(), 'x'.repeat(80) + '\ny\n');
});

check('a newline below row 25 scrolls the screen up', () => {
  const host = newHost();
  let text = '';
  for (let i = 1; i <= 26; i++) text += 'L' + i + '\n';
  show(host, text);
  let want = '';
  for (let i = 3; i <= 26; i++) want += 'L' + i + '\n';
  assert.equal(host.console.render(), want);
  assert.equal(host.console.stdout(), text);
});

check('tab prints spaces up to the next multiple of 8, at least one', () => {
  const host = newHost();
  show(host, 'a\tb\n\tx');
  assert.equal(host.console.render(), 'a       b\n        x\n');
});

check('print_zone advances to the next 14-column zone or prints a newline', () => {
  const host = newHost();
  show(host, 'ab');
  host.wb.print_zone();
  show(host, 'c');
  assert.equal(host.console.render(), 'ab' + ' '.repeat(12) + 'c\n');
  const other = newHost();
  show(other, 'x'.repeat(69));
  other.wb.print_zone();
  assert.equal(other.console.col, 71);
  other.wb.print_zone();
  assert.equal(other.console.row, 2);
  assert.equal(other.console.stdout(), 'x'.repeat(69) + ' \n');
});

check('carriage return goes to column 1; control characters show as spaces', () => {
  const host = newHost();
  const bell = String.fromCharCode(7);
  show(host, 'abc\rX\na' + bell + 'b');
  assert.equal(host.console.render(), 'Xbc\na b\n');
  assert.equal(host.console.stdout(), 'abc\rX\na' + bell + 'b');
});

check('locate, color and width validate, return 0 or 5, and set touched', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(wb.locate(3, 5), 0);
  show(host, 'Q');
  assert.equal(host.console.render(), '\n\n    Q\n');
  assert.equal(host.console.touched, true);
  assert.equal(wb.locate(0, 1), 5);
  assert.equal(wb.locate(26, 1), 5);
  assert.equal(wb.locate(-1, 81), 5);
  assert.equal(wb.locate(-1, -1), 0);
  assert.equal(host.console.row, 3);
  assert.equal(host.console.col, 6);
  assert.equal(wb.color(15, -1), 0);
  assert.equal(host.console.fg, 15);
  assert.equal(wb.color(16, 0), 5);
  assert.equal(wb.color(-1, -2), 5);
  assert.equal(host.console.fg, 15);
  assert.equal(wb.width(60, -1), 5);
  assert.equal(wb.width(80, 30), 5);
  assert.equal(wb.width(40, -1), 0);
  assert.equal(host.console.width, 40);
  assert.equal(host.console.render(), '');
  assert.equal(wb.width(80, 43), 0);
  assert.equal(host.console.height, 43);
  assert.equal(host.console.stdout(), 'Q');
});

check('render trims trailing spaces and trailing empty rows', () => {
  const host = newHost();
  show(host, 'ab   \n\n\n');
  assert.equal(host.console.render(), 'ab\n');
  assert.equal(newHost().console.render(), '');
});

check('cls clears the screen but not the stream', () => {
  const host = newHost();
  show(host, 'abc');
  host.wb.cls();
  assert.equal(host.console.render(), '');
  show(host, 'Z');
  assert.equal(host.console.render(), 'Z\n');
  assert.equal(host.console.stdout(), 'abcZ');
});

check('lone surrogates become U+FFFD in stdout and screen', () => {
  const host = newHost();
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  show(host, 'A' + String.fromCharCode(0xd83d) + '\n' + smile);
  assert.equal(host.console.stdout(), 'A' + fffd + '\n' + smile);
  assert.equal(host.console.render(), 'A' + fffd + '\n' + smile + '\n');
});

check('input_line suspends; perform echoes the line and res_str returns it', () => {
  const host = newHost({ stdin: ['Bob'] });
  assert.equal(host.wb.input_line(), 1);
  assert.deepEqual(host.pending, { kind: 'input' });
  host.perform();
  assert.equal(host.console.stdout(), 'Bob\n');
  assert.equal(host.console.render(), 'Bob\n');
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'Bob');
  assert.equal(host.wb.input_line(), 1);
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

check('inkey returns the next key code unit, then the empty string', () => {
  const host = newHost({ keys: 'ab' });
  assert.equal(host.readStr(SCRATCH, host.wb.inkey()), 'a');
  assert.equal(host.readStr(SCRATCH, host.wb.inkey()), 'b');
  assert.equal(host.wb.inkey(), 0);
});

check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
  const r = await runModule(hexBytes(TEST_MODULE), { debugMap: TEST_MAP });
  assert.equal(r.stop, 'error');
  assert.equal(r.exitCode, 0);
  assert.equal(r.stdout, 'Hi');
  assert.equal(r.screen, 'Hi\n');
  assert.deepEqual(r.error, { number: 9, stmt: 3, line: 4 });
  assert.equal(r.yields, 1);
});

check('runModule stops at stopAfterYields', async () => {
  const r = await runModule(hexBytes(TEST_MODULE), { debugMap: TEST_MAP, stopAfterYields: 1 });
  assert.equal(r.stop, 'stopped');
  assert.equal(r.yields, 1);
  assert.equal(r.error, null);
  assert.equal(r.stdout, 'Hi');
});

check('runModule reports bytes that do not compile as trap', async () => {
  const r = await runModule(Uint8Array.of(0, 1, 2), {});
  assert.equal(r.stop, 'trap');
});

check('runModule accepts a compiled WebAssembly.Module and works without a debug map', async () => {
  const mod = await WebAssembly.compile(hexBytes(TEST_MODULE));
  const r = await runModule(mod, {});
  assert.equal(r.stop, 'error');
  assert.deepEqual(r.error, { number: 9, stmt: 3, line: 0 });
});

check('mulberry32 is deterministic per seed and stays in [0, 1)', () => {
  const a = mulberry32(1);
  const b = mulberry32(1);
  const c = mulberry32(2);
  const seqA = [a(), a(), a(), a(), a()];
  assert.deepEqual([b(), b(), b(), b(), b()], seqA);
  assert.notDeepEqual([c(), c(), c(), c(), c()], seqA);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

check('loadRuntime loads core.js and console.js once', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js']);
  assert.equal(loadRuntime(), R);
  assert.equal(R, globalThis.WasBasRuntime);
  assert.equal(typeof R.modules.console, 'function');
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${c.name}\n  ${err && err.message ? err.message.split('\n').join('\n  ') : err}`);
  }
}
if (failed > 0) {
  console.error(`wasbas runtime unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas runtime unit: ${checks.length} checks OK`);
```

- [ ] **Step 2: Run the test and confirm it fails**

```powershell
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: exit 1 with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…\scripts\wasbas\node-host.mjs' imported from …\scripts\wasbas\test-runtime-unit.mjs`.

- [ ] **Step 3: Implement `node-host.mjs`**

File: `scripts/wasbas/node-host.mjs`
```js
// Node host for the WasBas runtime (Part 0 §10). Loads ui/js/wasbas/runtime/core.js and
// console.js into this context and runs a module under the fake scheduler:
// input_line and sleep always suspend; slice suspends on every 4th call, or with
// probability 1/2 (mulberry32 seeded with chaosSeed) when chaosSeed is set.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RUNTIME_DIR = path.join(REPO_ROOT, 'ui', 'js', 'wasbas', 'runtime');
export const RUNTIME_FILES = ['core.js', 'console.js'];
export const HARNESS_FUEL = 10000;
const DEFAULT_MAX_YIELDS = 100000;

let runtime = null;

// loadRuntime runs core.js, then console.js, once per process and returns globalThis.WasBasRuntime.
export function loadRuntime() {
  if (runtime) return runtime;
  for (const name of RUNTIME_FILES) {
    const filename = path.join(RUNTIME_DIR, name);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
  }
  runtime = globalThis.WasBasRuntime;
  return runtime;
}

// mulberry32 returns a deterministic generator of floats in [0, 1).
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function stmtLine(debugMap, stmt) {
  const stmts = debugMap && Array.isArray(debugMap.stmts) ? debugMap.stmts : null;
  if (stmts && stmt >= 0 && stmt < stmts.length && Array.isArray(stmts[stmt])) return stmts[stmt][1];
  return 0;
}

// classify maps an exception thrown out of wb_main/wb_resume to a stop (Part 0 §5.5).
function classify(R, err, debugMap, out) {
  if (err instanceof R.WasBasExit) {
    out.stop = 'done';
    out.exitCode = err.code;
  } else if (err instanceof R.WasBasRuntimeError) {
    out.stop = 'error';
    out.error = { number: err.number, stmt: err.stmt, line: stmtLine(debugMap, err.stmt) };
  } else if (err instanceof R.WasBasInputExhausted) {
    out.stop = 'input_exhausted';
  } else if (err instanceof R.WasBasStop) {
    out.stop = 'stopped';
  } else if (err instanceof RangeError && /call stack/i.test(String(err.message))) {
    out.stop = 'error';
    out.error = { number: 28, stmt: -1, line: 0 };
  } else {
    out.stop = 'trap';
    out.detail = err && err.stack ? err.stack : String(err);
  }
}

// runModule runs a module (bytes or WebAssembly.Module). Options: stdin, keys,
// fuel = 10000, chaosSeed = null, stopAfterYields = null, maxYields = 100000, debugMap.
// Result: {stop, exitCode, stdout, screen, error: {number, stmt, line} | null, yields,
// slices}, plus detail for a trap.
export async function runModule(input, opts = {}) {
  const R = loadRuntime();
  const fuel = opts.fuel > 0 ? opts.fuel : HARNESS_FUEL;
  const maxYields = opts.maxYields > 0 ? opts.maxYields : DEFAULT_MAX_YIELDS;
  const stopAfter = opts.stopAfterYields > 0 ? opts.stopAfterYields : null;
  const chaos = opts.chaosSeed === null || opts.chaosSeed === undefined ? null : mulberry32(opts.chaosSeed);
  let sliceCalls = 0;
  const sliceSuspends = chaos ? () => chaos() < 0.5 : () => ++sliceCalls % 4 === 0;
  const host = R.createHost({ stdin: opts.stdin || [], keys: opts.keys || '', fuel, sliceSuspends });
  const out = { stop: 'done', exitCode: 0, stdout: '', screen: '', error: null, yields: 0, slices: 0 };
  const finish = () => {
    if (host.console) {
      out.stdout = host.console.stdout();
      out.screen = host.console.render();
    }
    out.slices = host.slices;
    return out;
  };
  let instance;
  try {
    const module = input instanceof WebAssembly.Module ? input : await WebAssembly.compile(input);
    instance = await WebAssembly.instantiate(module, { wb: host.wb });
  } catch (err) {
    out.stop = 'trap';
    out.detail = 'instantiate: ' + (err && err.message ? err.message : String(err));
    return finish();
  }
  const ex = instance.exports;
  host.bind(ex);
  try {
    if (typeof ex.wb_abi_version === 'function' && ex.wb_abi_version() !== R.ABI_VERSION) {
      throw new Error('module ABI version ' + ex.wb_abi_version() + ', runtime ' + R.ABI_VERSION);
    }
    ex.wb_set_fuel(fuel);
    let status = ex.wb_main();
    while (status === 1) {
      out.yields++;
      if (stopAfter !== null && out.yields >= stopAfter) {
        out.stop = 'stopped';
        return finish();
      }
      if (out.yields > maxYields) {
        out.stop = 'yield_limit';
        return finish();
      }
      host.perform();
      ex.wb_set_fuel(fuel);
      status = ex.wb_resume();
    }
  } catch (err) {
    classify(R, err, opts.debugMap, out);
  }
  return finish();
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```powershell
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: `wasbas runtime unit: 32 checks OK`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Node host with fake scheduler for wasm modules" -- scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs
```

---

### Task D8: Node harness and `test:wasbas`

**Files:**
- Create: `scripts/test-wasbas.mjs`
- Modify: `package.json` (one script line)

D8 imports `loadProbes`/`runProbes` from `scripts/wasbas/feature-probe.mjs`. That file comes from D9, which runs in Batch 1, so it already exists when D8 runs in Batch 5.

- [ ] **Step 1: Confirm the harness and the script are missing (failing check)**

```powershell
node scripts/test-wasbas.mjs
npm run test:wasbas
```
Expected:
- the first command fails with `Error: Cannot find module '…\scripts\test-wasbas.mjs'`;
- the second fails with `npm error Missing script: "test:wasbas"`.

- [ ] **Step 2: Implement the harness**

File: `scripts/test-wasbas.mjs`
```js
// WasBas Node harness (Part 0 §10): WasmGC check, runtime unit tests, CLI build, number
// cross-check against Go numfmt, every conformance case for every build profile (with
// chaos seeds for IDE-Run), and the JS line budget. No V8 flags.
// Run: npm run test:wasbas
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProbes, runProbes } from './wasbas/feature-probe.mjs';
import { loadRuntime, runModule, RUNTIME_DIR, RUNTIME_FILES } from './wasbas/node-host.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The gc_struct probe of feature-probes.json: struct.new and struct.get.
const GC_PROBE = '0061736d010000000109025f017f006000017f030201010a0d010b004107fb0000fb0200000b';
const LINE_BUDGET = 1100;
const CHAOS_SEEDS = [1, 2, 3];
const MAX_REPORTED_MISMATCHES = 20;
const BUDGET_FILES = [
  ...RUNTIME_FILES.map((name) => path.join(RUNTIME_DIR, name)),
  path.join(ROOT, 'scripts', 'test-wasbas.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'node-host.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'feature-probe.mjs'),
];

function hexBytes(hex) {
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

function runTool(cmd, args, options) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, ...options });
  if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
  return r;
}

function probeNames(results, ok) {
  return results.filter((r) => r.ok === ok).map((r) => r.name).join(', ') || '-';
}

// crossCheck compares every corpus entry with the JS formatter and parser, bit for bit.
function crossCheck(R, corpus, failures) {
  const f64 = new Float64Array(1);
  const u64 = new BigUint64Array(f64.buffer);
  const f32 = new Float32Array(1);
  const u32 = new Uint32Array(f32.buffer);
  const bad = [];
  for (const [hex, text] of corpus.f64) {
    u64[0] = BigInt('0x' + hex);
    const got = R.formatDouble(f64[0]);
    if (got !== text) bad.push(`f64 ${hex}: Go ${JSON.stringify(text)}, JS ${JSON.stringify(got)}`);
  }
  for (const [hex, text] of corpus.f32) {
    u32[0] = parseInt(hex, 16);
    const got = R.formatSingle(f32[0]);
    if (got !== text) bad.push(`f32 ${hex}: Go ${JSON.stringify(text)}, JS ${JSON.stringify(got)}`);
  }
  for (const [input, hex] of corpus.val) {
    f64[0] = R.parseVal(input);
    const got = u64[0].toString(16).padStart(16, '0');
    if (got !== hex) bad.push(`val ${JSON.stringify(input)}: Go ${hex}, JS ${got}`);
  }
  const total = corpus.f64.length + corpus.f32.length + corpus.val.length;
  if (corpus.f64.length < 10000 || corpus.f32.length < 8000 || corpus.val.length < 2000) {
    failures.push(`number corpus too small: ${corpus.f64.length} f64, ${corpus.f32.length} f32, ${corpus.val.length} val`);
  }
  if (bad.length > 0) {
    failures.push(`number cross-check: ${bad.length} of ${total} values differ:\n  ` + bad.slice(0, MAX_REPORTED_MISMATCHES).join('\n  '));
  }
  return total;
}

function lineDiff(want, got) {
  const a = want.split('\n');
  const b = got.split('\n');
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length) && out.length < 12; i++) {
    if (a[i] !== b[i]) {
      const w = a[i] === undefined ? '(missing)' : JSON.stringify(a[i]);
      const g = b[i] === undefined ? '(missing)' : JSON.stringify(b[i]);
      out.push(`    line ${i + 1}: want ${w}, got ${g}`);
    }
  }
  return out.join('\n');
}

function errorText(e) {
  return e ? `${e.number}@${e.line}` : 'none';
}

// compareRun checks one run against the case expectations and the interpreter reference.
function compareRun(c, r) {
  const problems = [];
  if (r.detail) problems.push(`${r.stop}: ${r.detail}`);
  const e = c.expect;
  if (r.stop !== e.stop) problems.push(`stop: want ${e.stop}, got ${r.stop}`);
  if (r.exitCode !== e.exit_code) problems.push(`exit code: want ${e.exit_code}, got ${r.exitCode}`);
  if (r.stdout !== e.stdout) problems.push('stdout differs from .out:\n' + lineDiff(e.stdout, r.stdout));
  if (errorText(e.error) !== errorText(r.error)) problems.push(`error: want ${errorText(e.error)}, got ${errorText(r.error)}`);
  if (e.screen !== null && e.screen !== undefined && r.screen !== e.screen) {
    problems.push('screen differs from .screen:\n' + lineDiff(e.screen, r.screen));
  }
  const i = c.interp;
  if (i) {
    if (r.stdout !== i.stdout) problems.push('stdout differs from interp:\n' + lineDiff(i.stdout, r.stdout));
    if (errorText(i.error) !== errorText(r.error)) problems.push(`error: interp ${errorText(i.error)}, wasm ${errorText(r.error)}`);
    if (r.exitCode !== i.exit_code) problems.push(`exit code: interp ${i.exit_code}, wasm ${r.exitCode}`);
  }
  return problems;
}

async function runSuite(suiteDir, failures) {
  const manifest = JSON.parse(readFileSync(path.join(suiteDir, 'manifest.json'), 'utf8'));
  let runs = 0;
  for (const c of manifest.cases) {
    const builds = Object.entries(c.builds);
    if (builds.length === 0) failures.push(`${c.name}: no builds`);
    for (const [profile, b] of builds) {
      const label = `${c.name} (${profile})`;
      const bytes = readFileSync(path.join(suiteDir, b.wasm));
      const debugMap = JSON.parse(readFileSync(path.join(suiteDir, b.map), 'utf8'));
      if (!WebAssembly.validate(bytes)) {
        failures.push(`${label}: WebAssembly.validate rejected the module`);
        continue;
      }
      const module = await WebAssembly.compile(bytes);
      const base = { stdin: c.stdin, keys: c.keys, fuel: manifest.fuel, debugMap };
      if (c.endless) {
        const r = await runModule(module, { ...base, stopAfterYields: 3 });
        runs++;
        if (r.stop !== 'stopped' || r.yields < 3) {
          failures.push(`${label}: endless run ended with ${r.stop} after ${r.yields} yields${r.detail ? ': ' + r.detail : ''}`);
        }
        continue;
      }
      const seeds = profile === 'ide' ? [null, ...CHAOS_SEEDS] : [null];
      for (const seed of seeds) {
        const r = await runModule(module, { ...base, chaosSeed: seed });
        runs++;
        const problems = compareRun(c, r);
        if (problems.length > 0) {
          failures.push(`${label}${seed === null ? '' : ' chaos ' + seed}:\n  ${problems.join('\n  ')}`);
        }
      }
    }
  }
  return { cases: manifest.cases.length, runs };
}

async function runAll(tmp, failures) {
  const exe = path.join(tmp, process.platform === 'win32' ? 'wasbas-dev.exe' : 'wasbas-dev');
  const build = runTool('go', ['build', '-o', exe, './cmd/wasbas-dev'], { stdio: 'inherit' });
  if (build.status !== 0) throw new Error('go build ./cmd/wasbas-dev failed');
  const R = loadRuntime();
  const corpusPath = path.join(tmp, 'numcorpus.json');
  const corpusRun = runTool(exe, ['numcorpus', '--out', corpusPath]);
  if (corpusRun.status !== 0) throw new Error('wasbas-dev numcorpus failed:\n' + corpusRun.stderr);
  const values = crossCheck(R, JSON.parse(readFileSync(corpusPath, 'utf8')), failures);
  const suiteDir = path.join(tmp, 'suite');
  const suiteRun = runTool(exe, ['build-suite', '--out', suiteDir]);
  process.stdout.write(suiteRun.stdout);
  if (suiteRun.status !== 0) {
    failures.push(`wasbas-dev build-suite exited ${suiteRun.status}:\n${suiteRun.stderr}`);
    if (suiteRun.status !== 3) return { values, cases: 0, runs: 0 };
  }
  const { cases, runs } = await runSuite(suiteDir, failures);
  return { values, cases, runs };
}

function checkLineBudget(failures) {
  for (const file of BUDGET_FILES) {
    const lines = readFileSync(file, 'utf8').split('\n').length;
    if (lines >= LINE_BUDGET) failures.push(`${path.relative(ROOT, file)}: ${lines} lines, budget is < ${LINE_BUDGET}`);
  }
}

async function main() {
  if (!WebAssembly.validate(hexBytes(GC_PROBE))) {
    console.error('wasbas: this Node lacks WasmGC (need Node >= 22)');
    process.exit(1);
  }
  const probes = runProbes(loadProbes());
  console.log(`wasbas: node ${process.version} (V8 ${process.versions.v8}) probes yes: ${probeNames(probes, true)}; no: ${probeNames(probes, false)}`);
  const unit = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-runtime-unit.mjs')], { cwd: ROOT, stdio: 'inherit' });
  if (unit.status !== 0) {
    console.error('wasbas: runtime unit tests failed');
    process.exit(1);
  }
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'wasbas-'));
  const failures = [];
  let summary = { values: 0, cases: 0, runs: 0 };
  try {
    summary = await runAll(tmp, failures);
  } catch (err) {
    failures.push(err && err.stack ? err.stack : String(err));
  }
  checkLineBudget(failures);
  if (failures.length > 0) {
    for (const f of failures) console.error('FAIL ' + f);
    console.error(`wasbas: ${failures.length} failure(s); build output kept in ${tmp}`);
    process.exit(1);
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log(`wasbas: number cross-check ${summary.values} values OK`);
  console.log(`wasbas: ${summary.cases} cases, ${summary.runs} runs OK`);
}

await main();
```

- [ ] **Step 3: Add the npm script**

Edit: `package.json`
Old:
```json
    "test:pinball": "node scripts/test-pinball.mjs"
```
New:
```json
    "test:pinball": "node scripts/test-pinball.mjs",
    "test:wasbas": "node scripts/test-wasbas.mjs"
```

- [ ] **Step 4: Run the harness and confirm it passes**

```powershell
npm run test:wasbas
```
Expected (the counts depend on Part E's corpus), finishing in ≤ 120 s with exit 0:
```
wasbas: node v24.11.1 (V8 13.6.…) probes yes: mvp, multi_value, bulk_memory, sign_ext, nontrapping_f2i, gc_struct, gc_array_new_data, gc_cast, typed_funcref, legacy_eh, simd128, tail_call; no: exnref
wasbas runtime unit: 32 checks OK
build-suite: <N> cases, 0 failed, written to …\suite
wasbas: number cross-check <V> values OK
wasbas: <N> cases, <runs> runs OK
```
`<V>` is at least 21000. `<runs>` is (non-endless cases × (debug 1 + ide 4 + release 1)) + (endless cases × 2).

If a case fails, the harness prints `FAIL <case> (<profile>)[ chaos <seed>]` with the stop/error/line diff and keeps the temp directory. Fix the owning part per Part 0 §8.1: on a mismatch, Part 0 semantics decide.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): Node harness with number cross-check and conformance runs" -- scripts/test-wasbas.mjs package.json
```

---

### Task D9: Feature probes

**Files:**
- Create: `scripts/wasbas/feature-probes.json`
- Create: `scripts/wasbas/feature-probe.mjs`
- Create: `scripts/wasbas/feature-probe.html`

- [ ] **Step 1: Run the check and confirm it fails**

```powershell
node scripts/wasbas/feature-probe.mjs --check-html
```
Expected: exit 1 with `Error: Cannot find module '…\scripts\wasbas\feature-probe.mjs'`.

- [ ] **Step 2: Write the probe list**

File: `scripts/wasbas/feature-probes.json`
```json
[
  {
    "name": "mvp",
    "hex": "0061736d010000000105016000017f030201000a06010400412a0b",
    "meaning": "WebAssembly 1.0 baseline: one function returning an i32 constant"
  },
  {
    "name": "multi_value",
    "hex": "0061736d010000000106016000027f7f030201000a08010600410141020b",
    "meaning": "multi-value: a function returning two i32 values"
  },
  {
    "name": "bulk_memory",
    "hex": "0061736d010000000104016000000302010005030100010a0d010b00410041004100fc0b000b",
    "meaning": "bulk memory: memory.fill"
  },
  {
    "name": "sign_ext",
    "hex": "0061736d010000000105016000017f030201000a070105004100c00b",
    "meaning": "sign-extension operators: i32.extend8_s"
  },
  {
    "name": "nontrapping_f2i",
    "hex": "0061736d010000000105016000017f030201000a0b0109004300000000fc000b",
    "meaning": "non-trapping float-to-int: i32.trunc_sat_f32_s"
  },
  {
    "name": "gc_struct",
    "hex": "0061736d010000000109025f017f006000017f030201010a0d010b004107fb0000fb0200000b",
    "meaning": "WasmGC structs: struct.new and struct.get"
  },
  {
    "name": "gc_array_new_data",
    "hex": "0061736d010000000109025e77016000016400030201010c01010a0c010a0041004101fb0900000b0b050101024142",
    "meaning": "WasmGC arrays: array.new_data of (array (mut i16)) from a passive data segment (string literals)"
  },
  {
    "name": "gc_cast",
    "hex": "0061736d010000000108025f0060016e017f030201010a0f010d002000fb17001a2000fb14000b",
    "meaning": "WasmGC casts: ref.cast and ref.test on anyref"
  },
  {
    "name": "typed_funcref",
    "hex": "0061736d010000000105016000017f0303020000090501030001000a0d02040041010b0600d20014000b",
    "meaning": "typed function references: ref.func and call_ref"
  },
  {
    "name": "exnref",
    "hex": "0061736d01000000010401600000030201000a0d010b0002401f400102000b0b0b",
    "meaning": "exception handling with exnref: try_table (not used in P1)"
  },
  {
    "name": "legacy_eh",
    "hex": "0061736d01000000010401600000030201000a080106000640190b0b",
    "meaning": "legacy exception handling: try/catch_all (not used in P1)"
  },
  {
    "name": "simd128",
    "hex": "0061736d010000000105016000017b030201000a16011400fd0c000000000000000000000000000000000b",
    "meaning": "fixed-width SIMD: v128.const (P5, optional)"
  },
  {
    "name": "tail_call",
    "hex": "0061736d010000000105016000017f03030200000a0b02040041010b040012000b",
    "meaning": "tail calls: return_call (not used in P1)"
  }
]
```

- [ ] **Step 3: Write the probe CLI**

File: `scripts/wasbas/feature-probe.mjs`
```js
// WasBas feature probes (Part 0 §10): one tiny module per engine feature, checked with
// WebAssembly.validate. Modes: table (default), --json, --markdown, --require LIST,
// --forbid LIST, --check-html, --check-doc FILE, --chrome EXE [--chrome-no-sandbox].
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROBES_FILE = path.join(HERE, 'feature-probes.json');
export const PROBES_HTML = path.join(HERE, 'feature-probe.html');

export function loadProbes() {
  return JSON.parse(readFileSync(PROBES_FILE, 'utf8'));
}

export function hexToBytes(hex) {
  if (!/^(?:[0-9a-f]{2})+$/.test(hex)) throw new Error('bad probe hex: ' + hex);
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

export function runProbes(probes) {
  return probes.map((p) => ({ name: p.name, ok: WebAssembly.validate(hexToBytes(p.hex)) }));
}

export function engineLabel() {
  return 'Node ' + process.versions.node;
}

export function markdownRow(engine, results) {
  return '| ' + engine + ' | ' + results.map((r) => (r.ok ? 'yes' : 'no')).join(' | ') + ' |';
}

export function embeddedProbes(html) {
  const m = /<script type="application\/json" id="wb-probes">([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error('feature-probe.html has no wb-probes JSON script');
  return JSON.parse(m[1]);
}

function cells(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

function checkHtml(probes) {
  const embedded = embeddedProbes(readFileSync(PROBES_HTML, 'utf8'));
  if (JSON.stringify(embedded) !== JSON.stringify(probes)) {
    console.error('feature-probe.html: embedded probes differ from feature-probes.json');
    return 1;
  }
  console.log(`feature-probe.html: embedded probes match feature-probes.json (${probes.length} probes)`);
  return 0;
}

// checkDoc verifies the probe table header of FILE and the row of this Node major version.
function checkDoc(file, results) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const header = lines.find((l) => l.startsWith('| Engine |'));
  if (!header) {
    console.error(`${file}: no probe table header starting with "| Engine |"`);
    return 1;
  }
  const names = cells(header).slice(1);
  if (names.join(',') !== results.map((r) => r.name).join(',')) {
    console.error(`${file}: probe table columns ${names.join(', ')} differ from feature-probes.json`);
    return 1;
  }
  const major = process.versions.node.split('.')[0];
  const row = lines.find((l) => l.startsWith(`| Node ${major}.`));
  if (!row) {
    console.log(`${file}: no row for Node ${major}; skipped`);
    return 0;
  }
  const got = cells(row).slice(1).map((c) => c.split(/\s+/)[0]);
  const wrong = results.filter((r, i) => got[i] !== (r.ok ? 'yes' : 'no')).map((r) => r.name);
  if (wrong.length > 0) {
    console.error(`${file}: Node ${major} row disagrees with this engine for: ${wrong.join(', ')}`);
    return 1;
  }
  console.log(`${file}: Node ${major} row matches this engine`);
  return 0;
}

// runChrome opens feature-probe.html headless with --dump-dom and parses the results block.
function runChrome(exe, noSandbox) {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'wasbas-chrome-'));
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--user-data-dir=' + profile];
  if (noSandbox) args.push('--no-sandbox');
  args.push('--dump-dom', pathToFileURL(PROBES_HTML).href);
  try {
    const dom = execFileSync(exe, args, { encoding: 'utf8', timeout: 60000, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
    const m = /<pre id="wb-results">([\s\S]*?)<\/pre>/.exec(dom);
    if (!m) throw new Error('Chrome output has no wb-results block');
    const text = m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    return JSON.parse(text);
  } finally {
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // Chrome can hold profile files for a moment; the temp directory is then left behind.
    }
  }
}

function printTable(report, probes) {
  console.log(`WasBas feature probes on ${report.engine}${report.v8 ? ' (V8 ' + report.v8 + ')' : ''}`);
  const width = Math.max(...probes.map((p) => p.name.length));
  report.results.forEach((r, i) => {
    console.log(`  ${r.name.padEnd(width)}  ${r.ok ? 'yes' : 'no '}  ${probes[i] ? probes[i].meaning : ''}`);
  });
}

function checkRequirements(results, required, forbidden) {
  const ok = new Map(results.map((r) => [r.name, r.ok]));
  const problems = [];
  for (const name of [...required, ...forbidden]) if (!ok.has(name)) problems.push(`unknown probe ${name}`);
  for (const name of required) if (ok.get(name) === false) problems.push(`${name} is required but not supported`);
  for (const name of forbidden) if (ok.get(name) === true) problems.push(`${name} is supported but expected to be unsupported`);
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    return 1;
  }
  if (required.length > 0 || forbidden.length > 0) console.log('feature-probe: requirements met');
  return 0;
}

export function main(argv) {
  const opts = { json: false, markdown: false, checkHtml: false, checkDoc: null, chrome: null, noSandbox: false, require: [], forbid: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      return argv[++i];
    };
    if (arg === '--json') opts.json = true;
    else if (arg === '--markdown') opts.markdown = true;
    else if (arg === '--check-html') opts.checkHtml = true;
    else if (arg === '--check-doc') opts.checkDoc = value();
    else if (arg === '--chrome') opts.chrome = value();
    else if (arg === '--chrome-no-sandbox') opts.noSandbox = true;
    else if (arg === '--require') opts.require = value().split(',').filter(Boolean);
    else if (arg === '--forbid') opts.forbid = value().split(',').filter(Boolean);
    else throw new Error(`unknown argument ${arg}`);
  }
  const probes = loadProbes();
  if (opts.checkHtml) return checkHtml(probes);
  let report = { engine: engineLabel(), v8: process.versions.v8, results: runProbes(probes) };
  if (opts.chrome) report = runChrome(opts.chrome, opts.noSandbox);
  if (opts.checkDoc) return checkDoc(opts.checkDoc, report.results);
  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else if (opts.markdown) console.log(markdownRow(report.engine, report.results));
  else printTable(report, probes);
  return checkRequirements(report.results, opts.require, opts.forbid);
}

const self = fileURLToPath(import.meta.url);
const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
const direct = process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
if (direct) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error('feature-probe: ' + (err && err.message ? err.message : String(err)));
    process.exitCode = 2;
  }
}
```

- [ ] **Step 4: Write the browser page**

The embedded JSON must stay equal to `feature-probes.json`; `--check-html` enforces this.

File: `scripts/wasbas/feature-probe.html`
```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>WasBas feature probes</title>
<style>
body { font: 14px/1.4 system-ui, sans-serif; margin: 24px; }
table { border-collapse: collapse; }
th, td { border: 1px solid #999; padding: 4px 8px; text-align: left; vertical-align: top; }
.yes { color: #060; font-weight: bold; }
.no { color: #a00; font-weight: bold; }
pre { background: #f4f4f4; padding: 8px; white-space: pre-wrap; word-break: break-all; }
</style>
</head>
<body>
<h1>WasBas feature probes</h1>
<p>Open this file directly (file://) in the browser under test. Copy the Markdown row into the probe table of documentation/wasbas.md.</p>
<p id="wb-engine"></p>
<table>
<thead><tr><th>Feature</th><th>Supported</th><th>Meaning</th></tr></thead>
<tbody id="wb-table"></tbody>
</table>
<h2>Markdown row</h2>
<pre id="wb-markdown"></pre>
<h2>Results (JSON)</h2>
<pre id="wb-results"></pre>
<script type="application/json" id="wb-probes">
[
  {"name": "mvp", "hex": "0061736d010000000105016000017f030201000a06010400412a0b", "meaning": "WebAssembly 1.0 baseline: one function returning an i32 constant"},
  {"name": "multi_value", "hex": "0061736d010000000106016000027f7f030201000a08010600410141020b", "meaning": "multi-value: a function returning two i32 values"},
  {"name": "bulk_memory", "hex": "0061736d010000000104016000000302010005030100010a0d010b00410041004100fc0b000b", "meaning": "bulk memory: memory.fill"},
  {"name": "sign_ext", "hex": "0061736d010000000105016000017f030201000a070105004100c00b", "meaning": "sign-extension operators: i32.extend8_s"},
  {"name": "nontrapping_f2i", "hex": "0061736d010000000105016000017f030201000a0b0109004300000000fc000b", "meaning": "non-trapping float-to-int: i32.trunc_sat_f32_s"},
  {"name": "gc_struct", "hex": "0061736d010000000109025f017f006000017f030201010a0d010b004107fb0000fb0200000b", "meaning": "WasmGC structs: struct.new and struct.get"},
  {"name": "gc_array_new_data", "hex": "0061736d010000000109025e77016000016400030201010c01010a0c010a0041004101fb0900000b0b050101024142", "meaning": "WasmGC arrays: array.new_data of (array (mut i16)) from a passive data segment (string literals)"},
  {"name": "gc_cast", "hex": "0061736d010000000108025f0060016e017f030201010a0f010d002000fb17001a2000fb14000b", "meaning": "WasmGC casts: ref.cast and ref.test on anyref"},
  {"name": "typed_funcref", "hex": "0061736d010000000105016000017f0303020000090501030001000a0d02040041010b0600d20014000b", "meaning": "typed function references: ref.func and call_ref"},
  {"name": "exnref", "hex": "0061736d01000000010401600000030201000a0d010b0002401f400102000b0b0b", "meaning": "exception handling with exnref: try_table (not used in P1)"},
  {"name": "legacy_eh", "hex": "0061736d01000000010401600000030201000a080106000640190b0b", "meaning": "legacy exception handling: try/catch_all (not used in P1)"},
  {"name": "simd128", "hex": "0061736d010000000105016000017b030201000a16011400fd0c000000000000000000000000000000000b", "meaning": "fixed-width SIMD: v128.const (P5, optional)"},
  {"name": "tail_call", "hex": "0061736d010000000105016000017f03030200000a0b02040041010b040012000b", "meaning": "tail calls: return_call (not used in P1)"}
]
</script>
<script>
(function () {
  'use strict';
  var probes = JSON.parse(document.getElementById('wb-probes').textContent);

  function bytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }

  function validate(hex) {
    try {
      return typeof WebAssembly === 'object' && WebAssembly.validate(bytes(hex));
    } catch (e) {
      return false;
    }
  }

  function engineLabel(ua) {
    var m = /Edg\/(\d+(?:\.\d+)*)/.exec(ua);
    if (m) return 'Edge ' + m[1];
    m = /(?:HeadlessChrome|Chrome)\/(\d+(?:\.\d+)*)/.exec(ua);
    if (m) return 'Chrome ' + m[1];
    m = /Firefox\/(\d+(?:\.\d+)*)/.exec(ua);
    if (m) return 'Firefox ' + m[1];
    m = /Version\/(\d+(?:\.\d+)*).*Safari\//.exec(ua);
    if (m) return 'Safari ' + m[1];
    return ua;
  }

  var engine = engineLabel(navigator.userAgent);
  var results = probes.map(function (p) {
    return { name: p.name, ok: validate(p.hex) };
  });

  document.getElementById('wb-engine').textContent = 'Engine: ' + engine + ' (' + navigator.userAgent + ')';
  var body = document.getElementById('wb-table');
  probes.forEach(function (p, i) {
    var tr = document.createElement('tr');
    [p.name, results[i].ok ? 'yes' : 'no', p.meaning].forEach(function (text, col) {
      var td = document.createElement('td');
      td.textContent = text;
      if (col === 1) td.className = results[i].ok ? 'yes' : 'no';
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  document.getElementById('wb-markdown').textContent = '| ' + engine + ' | ' + results.map(function (r) {
    return r.ok ? 'yes' : 'no';
  }).join(' | ') + ' |';
  document.getElementById('wb-results').textContent = JSON.stringify({ engine: engine, results: results });
})();
</script>
</body>
</html>
```

- [ ] **Step 5: Run the checks and confirm they pass**

```powershell
node scripts/wasbas/feature-probe.mjs --check-html
node scripts/wasbas/feature-probe.mjs
node scripts/wasbas/feature-probe.mjs --require mvp,multi_value,bulk_memory,sign_ext,nontrapping_f2i,gc_struct,gc_array_new_data,gc_cast,typed_funcref,legacy_eh,simd128,tail_call --forbid exnref
```
Expected:
1. `feature-probe.html: embedded probes match feature-probes.json (13 probes)`.
2. A 13-row table where every row says `yes` except `exnref`, which says `no`.
3. On Node 24.11.1 (the coordinator's facts in Part 0 D3): `feature-probe: requirements met`, exit 0.

If the third command reports a probe as unsupported that Part 0 lists as supported, the probe hex is wrong. Compare it with the table above byte by byte; each hex is copied verbatim from Step 2.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): WebAssembly feature probes for Node and browsers" -- scripts/wasbas/feature-probes.json scripts/wasbas/feature-probe.mjs scripts/wasbas/feature-probe.html
```

---

### Task D10: `documentation/wasbas.md` § Internals

**Files:**
- Create: `documentation/wasbas.md`

This task has three measurements that can only be taken at execution time, each in a clearly marked step:
- Step 3: the Chrome probe row;
- Step 4: the wazero re-check;
- Step 5: the interpreter throughput.

Each fills or confirms a line of the document. They are not TBDs: the document is committed only after Step 6 shows no `[[MEASURED:` token is left.

- [ ] **Step 1: Run the doc check and confirm it fails**

```powershell
node scripts/wasbas/feature-probe.mjs --check-doc documentation/wasbas.md
```
Expected: exit 2 with `feature-probe: ENOENT: no such file or directory, open 'documentation/wasbas.md'`.

- [ ] **Step 2: Write the document**

File: `documentation/wasbas.md`
```markdown
# WasBas

WasBas compiles a BASIC dialect to WebAssembly with garbage-collected types (WasmGC) inside AuraGo. This page is the technical reference. P1 provides only this § Internals; the user guide follows with the IDE.

## Internals

### Pipeline

`source → lexer → parser → sema → lower (L0) → opt (L1) → resume (L2) → codegen → wasm`

- The Go packages live under `internal/wasbas/` and use the standard library only.
- The facade `internal/wasbas/compiler` is the only code that knows the stage order:
  - `Check` runs the frontend and returns the diagnostics and the symbol index.
  - `IR(level, profile)` stops at L0 (lowered SSA), L1 (optimized) or L2 (resumable).
  - `Build(profile)` runs L2, emits the module, validates it with `internal/wasbas/wasm` and checks its size.
- Limits and internal errors:
  - every call is bounded by `compiler.Deadline` (5 s, WB5006);
  - a module larger than `compiler.MaxWasmBytes` (32 MiB) is WB5007;
  - a panic in any stage is WB9001, an IR verifier failure WB9002, a module the validator rejects WB9003. Callers never see a panic.
- `internal/wasbas/interp` is the Go reference interpreter. It runs every IR level with the semantics of the wasm module and is the oracle of the tests.

### Developer CLI

Run `go run ./cmd/wasbas-dev <command>`. `PATH` is a `.bas` file or a project directory; a profile is `debug`, `ide` or `release`.

| Command | Purpose |
|---|---|
| `check [--json] PATH` | Diagnostics; `--json` adds the symbol index |
| `build --profile P -o OUT.wasm [--map OUT.map.json] PATH` | Writes the module and its debug map |
| `run [--level 0\|1\|2] [--profile P] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH` | Runs the interpreter at the given IR level |
| `ir [--level 0\|1\|2] [--profile P] [--func NAME] PATH` | Prints the IR text |
| `dump [--tokens \| --ast] PATH` | Prints the tokens or the syntax tree |
| `build-suite --out DIR [--suite DIR] [--profiles LIST] [--filter REGEX]` | Builds the conformance corpus and the interpreter reference for the Node harness |
| `numcorpus --out FILE [--seed N]` | Writes the number formatting corpus |

Exit codes:
- 0: success.
- 1: compile errors.
- 2: usage or I/O error.
- 3: internal compiler error.
- 4: runtime error (`run` only).
- 5: any other stop (`run` only).

### Profiles

| | Debug | IDE-Run | Release |
|---|---|---|---|
| IR | L0, then resume | L1, then resume | L1, then resume |
| Fuel checks | yes | yes | no |
| Name section | yes | yes | no |
| Debug map | full P1 map | full P1 map | full P1 map |
| Semantics | identical | identical | identical |

### Runtime ABI v1 (P1)

Exports (identical in every profile):

| Export | Signature | Meaning |
|---|---|---|
| `memory` | 1 page initial, 1024 maximum | String transfer only |
| `wb_abi_version` | `() → i32` | Returns 1 |
| `wb_main` | `() → i32` | Runs the program; 1 = suspended with a pending host request, 0 = finished |
| `wb_resume` | `() → i32` | Continues after the host stored the result; returns like `wb_main` |
| `wb_set_fuel` | `(i32) → ()` | Sets the fuel counter |
| `wb_stop` | `() → ()` | Sets fuel to 0, so the next fuel check calls `wb.slice` |
| `wb_str_out` | `(ref null $str) → i32` | Writes a string at the scratch area and returns its length |
| `wb_str_in` | `(i32 ptr, i32 len) → ref $str` | Reads a string from linear memory |

Imports: 26 functions in module `wb`. Only those still used after dead-code elimination are imported, plus `wb.rt_error`, which every module imports because the runtime helper `$wb_ensure` raises error 7 when `memory.grow` fails.
- `console.js` (8): `print_str`, `print_zone`, `cls`, `locate`, `color`, `width`, `input_line` (suspends; its result comes from `res_str`), `inkey`.
- `core.js` (18): `sleep` (suspends), `timer`, `slice` (suspends), `rt_error` and `end` (never return), `math_sin`, `math_cos`, `math_tan`, `math_atan`, `math_exp`, `math_log`, `math_pow`, `fmt_f64`, `fmt_f32`, `parse_f64`, `res_i32`, `res_f64`, `res_str`.
- `locate`, `color` and `width` return 0, or 5 for an invalid argument.

Strings and memory:
- Host imports never receive GC references. A string argument crosses as `(ptr, len)` in UTF-16 code units, copied by the module into the scratch area at byte 16 (bytes 0..15 are reserved).
- A string result is a length; the host has written the UTF-16LE units at byte 16.
- Both sides grow memory by whole pages before writing; a failed grow is runtime error 7.

Suspend protocol:
1. A suspending import returns status 1 and records the request.
2. Every resumable function on the stack saves its frame and returns; `wb_main` (or `wb_resume`) returns 1.
3. The host performs the request: it advances the virtual clock, delivers an input line, or only refills fuel. It stores the result, calls `wb_set_fuel` and then `wb_resume`.
4. On status 0 the module fetches the result at once. `wb.slice` has no result; before returning 0 the host has already refilled fuel.

Errors, exit and stop:
- A runtime error calls `wb.rt_error(number, stmt)`; the JS host throws `WasBasRuntimeError`.
- `End code` calls `wb.end(code)`; the JS host throws `WasBasExit`.
- A stack overflow (`RangeError`) is error 28.
- Running out of input lines throws `WasBasInputExhausted`.
- After `wb_stop`, the next `wb.slice` throws `WasBasStop`.
- P1 emits no wasm exception handling at all.

Fuel: the default refill is 1,000,000; the Node harness and the conformance runner use 10,000. Release builds have no fuel checks.

Debug map v1 (JSON, every profile) has the keys `version`, `profile`, `files`, `stmts`, `funcs` and `offsets`:
- `stmts[id]` is `[file, line, col, endLine, endCol]` of statement `id`; the line of an error is `stmts[stmt][1]`.
- `offsets` maps byte offsets in the module binary to statements.

### JS runtime and Node harness

- `ui/js/wasbas/runtime/core.js` and `ui/js/wasbas/runtime/console.js` are classic scripts on `globalThis.WasBasRuntime`.
  - They are DOM-free: no timers, no network, no randomness.
  - `core.js` holds the error classes, `formatDouble`, `formatSingle`, `parseVal`, `runtimeMessage`, `createHost` (which returns the host with its import object `host.wb`) and the core imports.
  - `console.js` holds the screen model (80×25, pending wrap at column 81, tabs to multiples of 8, print zones of 14) and the console imports. It is identical to Go `internal/wasbas/host/screen.go`.
- `scripts/wasbas/node-host.mjs` loads both scripts with `vm.runInThisContext`. `runModule(bytes, opts)` drives `wb_main`/`wb_resume` with a fake scheduler:
  - `input_line` and `sleep` always suspend;
  - `slice` suspends on every 4th call, or with probability 1/2 under a chaos seed (mulberry32).
- `npm run test:wasbas` (`scripts/test-wasbas.mjs`), which needs no V8 flags:
  1. asserts WasmGC;
  2. runs `scripts/wasbas/test-runtime-unit.mjs`;
  3. builds `wasbas-dev`;
  4. cross-checks the number corpus;
  5. runs every conformance case for every build. IDE-Run builds also run under chaos seeds 1, 2 and 3. Endless cases must yield three times. Each run is compared with the expected output and with the interpreter.
  6. checks the line budget (< 1100 lines) of the runtime and harness files.
- CI runs the harness in the `go-security` job of `.github/workflows/security-gates.yml` on Node 22.

### Number formatting

`Str`, `Val`, `Print` of numbers and numeric `Input` fields use one algorithm (Part 0 §6.6). It is implemented twice: in Go `internal/wasbas/numfmt` for the interpreter and in `core.js` for wasm.
- Double: shortest round-trip digits (`strconv.FormatFloat(a, 'e', -1, 64)` in Go, `toExponential()` in JS). Fixed form for decimal exponents −5..15, otherwise `d.dddE±x`.
- Single: the first `toPrecision(p)`, p = 1..9, that converts back to the same float32. Fixed form for exponents −5..7.
- `Val`:
  - skips leading spaces and tabs;
  - reads `&H`, `&O` and `&B` literals, a sign, digits, a fraction and an `e`/`E`/`d`/`D` exponent;
  - ignores everything after the number. More than six exponent digits saturate to 999999.
- Cross-check: `wasbas-dev numcorpus` writes 10,500 doubles, 8,400 singles and 2,100 `Val` inputs (fixed edge cases plus seeded random values, seed 1). `npm run test:wasbas` compares every entry with the JS functions bit for bit, at least 21,000 values per run.

### Feature probes

`scripts/wasbas/feature-probes.json` holds one minimal module per feature. Two tools run it:
- `node scripts/wasbas/feature-probe.mjs` validates them in Node (`--json`, `--markdown`, `--require`, `--forbid`, `--check-html`, `--check-doc FILE`, `--chrome EXE`);
- `scripts/wasbas/feature-probe.html` runs the same list in any browser from `file://`.

P1 needs every probe up to `typed_funcref`. It uses neither `exnref` nor `legacy_eh`, `simd128` or `tail_call`.

| Engine | mvp | multi_value | bulk_memory | sign_ext | nontrapping_f2i | gc_struct | gc_array_new_data | gc_cast | typed_funcref | exnref | legacy_eh | simd128 | tail_call |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Node 24.11.1 (V8 13.6, development machine) | yes | yes | yes | yes | yes | yes | yes | yes | yes | no (only with `--experimental-wasm-exnref`) | yes | yes | yes |
| Node 22 (V8 12.4, CI; expected) | yes | yes | yes | yes | yes | yes | yes | yes | yes | no | yes | yes | yes |
| Chrome [[MEASURED:chrome-row]] |

- Node 24.11.1, measured 2026-12-05 by the coordinator and by `feature-probe.mjs`:
  - WasmGC structs validate without flags;
  - `try_table` (exnref) is rejected unless `--experimental-wasm-exnref` is given;
  - legacy `try` is accepted without flags.
  - `node scripts/wasbas/feature-probe.mjs --check-doc documentation/wasbas.md` keeps this row honest on any Node 24.
- Node 22 is the CI version (`.github/workflows/security-gates.yml`). Its row is the expectation from V8 12.4 defaults: WasmGC and tail calls are on by default, exnref is not. Every CI run of `npm run test:wasbas` prints the actual result as the line `wasbas: node v22.… probes yes: …; no: …`.
- Firefox and Safari: not tested here. Per upstream documentation (checked 2026-12-05), WasmGC is supported since Firefox 120 and Safari 18.2. To record a row, open `scripts/wasbas/feature-probe.html` in the browser and copy its Markdown row into the table.
- P1 emits no exception-handling instructions, so the harness passes no V8 flags.

### wazero

Checked 2026-12-05, **per upstream documentation, not tested here**:
- wazero (`github.com/tetratelabs/wazero`) implements the WebAssembly Core specification 1.0 and 2.0.
- The garbage-collection proposal (WasmGC) is not in its list of supported features, so wazero cannot load WasBas modules.
- P1 adds no wazero dependency (Part 0 P0-36). Server-side execution uses the Go interpreter `internal/wasbas/interp`.

### Interpreter throughput

The target from the design spec is at least 30M IR ops/s. Measured 2026-12-05 on the development machine (Go 1.27.4): [[MEASURED:interp]]. Re-measure with `go test ./internal/wasbas/interp/ -run '^$' -bench '^BenchmarkInterpLoop$' -benchtime 2s -count 1` (Part B, B14).
```

- [ ] **Step 3: Measured at execution time (manual): the Chrome row**

```powershell
node scripts/wasbas/feature-probe.mjs --chrome "C:\Program Files\Google\Chrome\Application\chrome.exe" --markdown
```
1. The command prints one row such as `| Chrome 156.0.… | yes | … |`.
2. If Chrome fails to start (sandbox or crashpad error), re-run with `--chrome-no-sandbox` appended.
3. Replace the whole line that contains `[[MEASURED:chrome-row]]` in `documentation/wasbas.md` with the printed row.
4. If Chrome is not installed, replace that line with `| Chrome (not measured: Chrome not installed on the development machine) |`.

- [ ] **Step 4: Measured at execution time (manual): wazero status**

1. Read the wazero README on `github.com/tetratelabs/wazero` (sections on specification support and features).
2. If it still does not list the GC proposal as supported, leave the § wazero text unchanged and set its date to the day of the check.
3. If it now lists WasmGC as supported, replace the second bullet with `The upstream README lists the garbage-collection proposal as supported (checked <date>); WasBas modules have not been tested with it.`

- [ ] **Step 5: Measured at execution time (manual): interpreter throughput**

```powershell
go test ./internal/wasbas/interp/ -run '^$' -bench '^BenchmarkInterpLoop$' -benchtime 2s -count 1
```
1. Take the custom metric of the `BenchmarkInterpLoop` line, the value whose unit ends in `/s` (as reported by B14).
2. Take the CPU from the `cpu:` header line.
3. Replace `[[MEASURED:interp]]` with `<value in millions, one decimal>M IR ops/s (BenchmarkInterpLoop, <cpu>)`, for example `52.4M IR ops/s (BenchmarkInterpLoop, AMD Ryzen 9 7950X 16-Core Processor)`.

If the benchmark reports no `/s` metric, measure a lower bound with the CLI instead:
```powershell
go build -o "$env:TEMP\wasbas-dev.exe" ./cmd/wasbas-dev
Set-Content -Path "$env:TEMP\wasbas-loop.bas" -Value "Dim i As Long`nDim s As Long`nFor i = 1 To 3000000`n  s = s + 3`nNext`nPrint s"
$t = Measure-Command { & "$env:TEMP\wasbas-dev.exe" run --level 1 --json --max-steps 1000000000 --timeout-ms 60000 "$env:TEMP\wasbas-loop.bas" | Set-Content "$env:TEMP\wasbas-loop.json" }
$steps = (Get-Content "$env:TEMP\wasbas-loop.json" | ConvertFrom-Json).steps
"{0:N1}M IR ops/s" -f ($steps / $t.TotalSeconds / 1e6)
```
Replace `[[MEASURED:interp]]` with `at least <value>M IR ops/s (CLI lower bound including compile time, 3,000,000-iteration loop)`. If the value is below 30M, write it as measured and add the sentence `Below the 30M target; tracked for P5.`

- [ ] **Step 6: Run the checks and confirm they pass**

```powershell
node scripts/wasbas/feature-probe.mjs --check-doc documentation/wasbas.md
Select-String -Path documentation/wasbas.md -Pattern '[[MEASURED:' -SimpleMatch
```
Expected:
- the first command prints `documentation/wasbas.md: Node 24 row matches this engine` (on another Node major it prints `no row for Node <n>; skipped`), exit 0;
- the second prints nothing.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): internals with ABI summary, feature probes, wazero status and interpreter throughput" -- documentation/wasbas.md
```

---

### Task D11: CI step

**Files:**
- Modify: `.github/workflows/security-gates.yml` (one step in the `go-security` job)

The `go-security` job already sets up Go (`go-version-file: go.mod`) and Node `'22'`. The harness needs only Node built-ins and `go build`, so no `npm ci` is required.

- [ ] **Step 1: Confirm the step is missing (failing check)**

```powershell
Select-String -Path .github/workflows/security-gates.yml -Pattern 'node scripts/test-wasbas.mjs' -SimpleMatch
```
Expected: no output.

- [ ] **Step 2: Add the step after the Desktop module structure check**

Edit: `.github/workflows/security-gates.yml`
Old:
```yaml
      - name: Check Desktop module structure before Go tests
        run: go test ./ui -p 1 -run '^TestVirtualDesktop(FirstPartyJSFilesStayBelowLineBudget|JSUsesSemanticChunkNames)$' -count=1
```
New:
```yaml
      - name: Check Desktop module structure before Go tests
        run: go test ./ui -p 1 -run '^TestVirtualDesktop(FirstPartyJSFilesStayBelowLineBudget|JSUsesSemanticChunkNames)$' -count=1

      - name: Run the WasBas Node harness
        run: node scripts/test-wasbas.mjs
```

- [ ] **Step 3: Run the checks and confirm they pass**

```powershell
Select-String -Path .github/workflows/security-gates.yml -Pattern 'node scripts/test-wasbas.mjs' -SimpleMatch
go test ./internal/audit -run '(?i)(Subprocess|HTTPClient|Workflow|CIGates)' -count=1
```
Expected:
- the first command prints one match line (`…security-gates.yml:<n>:        run: node scripts/test-wasbas.mjs`);
- the second prints `ok  	aurago/internal/audit`.

- [ ] **Step 4: Run the final Batch 5 commands of Part D**

```powershell
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev/...
go test ./internal/wasbas/... ./cmd/wasbas-dev/... -count=1
npm run test:wasbas
go test ./ui -run '^(TestShippedWebAssetsLoadNothingExternal|TestFrontend_JS_HardcodedUIToasts|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_StaticI18nKeysExistInEnglishBundle)$' -count=1
```
Expected:
- gofmt and vet print nothing;
- both `go test` commands print only `ok` lines;
- `npm run test:wasbas` ends with `wasbas: <N> cases, <runs> runs OK`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "ci(wasbas): run the WasBas Node harness in the Go tests job" -- .github/workflows/security-gates.yml
```
