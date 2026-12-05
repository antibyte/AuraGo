# WasBas P2 — Part A: Go core

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the four P1 security carry-overs (P2-2), add compile slots with WB5008 and cooperative cancellation in every compile stage (§4.2), and create the three Go packages the HTTP API and the agent tool share: `format` (§4.3), `reference` (§4.4) and `service` (§4.6).

**Architecture:**
- **Carry-overs:** `project.ValidatePath`, `FromFiles` drops unsafe paths, `Load` reads through `io.LimitReader`, and `sema.ident` stays quiet after a failed `Const`.
- **Compile slots:** `compiler.guarded` takes a process-wide slot before it starts the work goroutine and releases it only when the work returns. Each stage gets a `…Context` entry point that checks `ctx.Err()` at function, pass, declaration or fixpoint boundaries. The old names call those entry points with `context.Background()`.
- **`format`** works on the LF-normalised text, the parser's verdict and the lexer's tokens:
  - a token-level block tracker gives each logical line its level;
  - each physical line is rebuilt (indent, canonical spellings, trimmed tail);
  - a re-lex comparison guards the result.
- **`reference`** builds one JSON document per language from `lexer.Keywords()`, the builtin registry and 18 English topics, and ranks search hits.
- **`service`** wraps `compiler`, `interp`, `format` and `sema.Index` in wire types. It also adds request validation and two interpreter run slots.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Git Bash runs the commit helper.

**Tasks and batches:** A1–A4 are batch 1, A5–A8 batch 2, A9–A10 batch 3, as in Part 0 §13. The numbering follows Part 0, with one change: the 18 reference topics are written in A7, because the document embeds them, so A8 is `Search` only.

**Files:**
- Modify `internal/wasbas/project/project.go`: `ValidatePath`, `FromFiles` filter, `Load` reads through `LimitReader` (A1)
- Create `internal/wasbas/project/carryover_test.go`: path rules, dropped paths, limited reads (A1)
- Modify `internal/wasbas/sema/expr.go`: no WB9001 after a failed `Const` (A2)
- Create `internal/wasbas/testdata/sema/const_failed_use.bas`: the expectation case (A2)
- Modify `internal/wasbas/diag/catalog.go`: WB5008 (A3)
- Modify `internal/wasbas/diag/catalog_test.go`: 81 entries, WB5008 template (A3)
- Modify `internal/wasbas/compiler/compiler.go`: slots, `InFlight`, `deadline` var, WB5008 (A3); context stages, WB5006 mapping (A4)
- Create `internal/wasbas/compiler/slots_test.go`: WB5008 and slot lifetime (A3)
- Modify `internal/wasbas/sema/sema.go`: `CheckProjectContext` and its checks (A4)
- Modify `internal/wasbas/lower/lower.go`: `ProgramContext` (A4)
- Modify `internal/wasbas/opt/opt.go`: `RunContext` (A4)
- Modify `internal/wasbas/resume/resume.go`: `LowerContext` (A4)
- Modify `internal/wasbas/codegen/codegen.go`: `EmitContext` (A4)
- Create `internal/wasbas/compiler/cancel_test.go`: stage entry points and the 50 ms pipeline test (A4)
- Create `internal/wasbas/lexer/spelling.go`, `spelling_test.go`: `CanonicalSpelling`, `Keywords` (A5)
- Create `internal/wasbas/format/format.go`, `layout.go`, `format_test.go`: `Source`, indentation and case (A5)
- Create `internal/wasbas/format/safety.go`, `safety_test.go`: re-lex check, refusal, idempotence corpus (A6)
- Create `internal/wasbas/reference/reference.go`, `topics.go`, `reference_test.go`: `JSON`, ETag, 18 topics (A7)
- Create `internal/wasbas/reference/search.go`, `search_test.go`: `Hit`, `Search` (A8)
- Create `internal/wasbas/service/service.go`, `service_test.go`: `Project`, `Check`, `Build`, `Format`, `ParseProfile` (A9)
- Create `internal/wasbas/service/run.go`, `run_test.go`: `Run` and the run slots (A10)

---

## Part 0 change requests

1. **`format` also imports `builtins`.**
   - §3 limits `format` to `lexer`, `parser`, `ast`, `diag` and `source`. But §4.3 rule 4 needs the registry spellings of builtin names and aliases.
   - Proposed import rule: "`format` imports `lexer`, `parser`, `ast`, `diag`, `source`, `builtins`."
   - No cycle: `builtins` imports only `types`.
2. **Row A also modifies `internal/wasbas/diag/catalog_test.go`.** `TestCatalogShape` pins the entry count, which goes from 80 to 81. The verbatim-template test gains WB5008.
3. **`compiler.Slots` is read under the slot lock on every acquire, not once at first use.**
   - Reason: the slot test runs after other facade tests in the same test binary, and they have already compiled.
   - Tests change `Slots` under that lock.
   - Every observable rule of §4.2 is unchanged.
4. **Stage cancellation results** (§4.2, "What a check does on a done context").
   - `lower.ProgramContext` has no error result. Like `sema`, it returns a nil module and one WB5006.
   - `sema` and `lower` do not know the caller's budget, so the `limit` of their WB5006 is the time the stage ran.
   - `compiler` replaces any stage WB5006 or context error with its own WB5006, whose `limit` is its deadline in ms.
5. **Clarifications other parts may rely on.**
   - **Format labels** (rule 3). The label goes to column 1. If the line has more, exactly one space follows, then the rest of the line; no space is added when the rest starts with `:`.
     - In P1 a `Name:` label always stands alone on its line (parser rule). So only line-number labels can have a rest.
     - A label that a comment precedes on the same line is not moved.
   - **Format case** (rule 4). An identifier is not recased when the file declares it (Dim, Const, parameter, Sub/Function, TYPE, field, label) or when it follows `.`. So user identifiers that happen to match a builtin stay byte for byte (rule 5). Type names (`integer`) are not builtins and keep their spelling; `string` matches the builtin `String`.
   - **Reference signatures:**

     | Kind | Signature |
     |---|---|
     | function | `Name(p As T, …) As R`, or `Name As R` without parameters |
     | sub | `Name p As T, …` |
     | const | one signature `Name As T` with no params |
     | statement (Special) | `"signatures":[]` |

     - An optional parameter is written `p As T = d`.
     - An any-array parameter is written `a()` and has `"type":"Array"`.
     - The registry has no `Example` and no `DocDE` yet. So `example` is `""` for every builtin, and builtin docs for `?lang=de` currently equal EN.
   - **`reference.Search("")`** returns the whole topic list in order and ignores `limit`.
   - **`service.Project`** also rejects:
     - duplicate paths (`bad_path`);
     - more than `project.MaxFiles + 1` files in total (`too_many_files`).

---

### Task A1: `ValidatePath`, `FromFiles` drops unsafe paths, `Load` reads through `LimitReader`

**Files:**
- Modify: `internal/wasbas/project/project.go`
- Test: `internal/wasbas/project/carryover_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/project/carryover_test.go`
```go
package project

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestValidatePath(t *testing.T) {
	good := []string{
		"main.bas",
		"src/main.bas",
		"src\x5cmain.bas",
		"WasBas/My Game/src/main.bas",
		"lib/v1.2/util.bas",
		"wasbas.json",
		strings.Repeat("a", 236) + ".bas",
	}
	for _, p := range good {
		if err := ValidatePath(p); err != nil {
			t.Errorf("ValidatePath(%q) = %v, want nil", p, err)
		}
	}
	bad := []string{
		"",
		strings.Repeat("a", 237) + ".bas",
		"bad\xffname.bas",
		"nul\x00.bas",
		"C:/main.bas",
		"c:main.bas",
		"/main.bas",
		"\x5cmain.bas",
		"./main.bas",
		"src/./main.bas",
		"../main.bas",
		"src\x5c..\x5cmain.bas",
		"..",
		"src//main.bas",
		"src/",
		"src./main.bas",
		"src /main.bas",
		"main.bas.",
		"main.bas ",
	}
	for _, p := range bad {
		if err := ValidatePath(p); err == nil {
			t.Errorf("ValidatePath(%q) = nil, want an error", p)
		}
	}
}

func TestFromFilesDropsUnsafePaths(t *testing.T) {
	p := FromFiles([]File{
		{Path: "main.bas", Text: "Print 1\n"},
		{Path: "../escape.bas", Text: "Print 2\n"},
		{Path: "C:/abs.bas", Text: "Print 3\n"},
		{Path: "/root.bas", Text: "Print 4\n"},
		{Path: "lib//x.bas", Text: "Print 5\n"},
		{Path: "lib/util.bas", Text: "Sub U()\nEnd Sub\n"},
		{Path: "../wasbas.json", Text: `{"entry": "lib/util.bas"}`},
	})
	if got := paths(p.Files); got != "lib/util.bas main.bas" {
		t.Errorf("Files = %s, want lib/util.bas main.bas", got)
	}
	if p.Entry != "main.bas" || p.ManifestText != "" {
		t.Errorf("entry %q, manifest %q", p.Entry, p.ManifestText)
	}
}

func TestReadLimitedStopsAtLimit(t *testing.T) {
	dir := writeTree(t, map[string]string{"grown.bas": strings.Repeat("a", 100)})
	name := filepath.Join(dir, "grown.bas")
	tooLarge := errors.New("too large")
	// A limit below the file size stands in for a file that grew after the size check.
	if _, err := readLimited(name, 99, tooLarge); !errors.Is(err, tooLarge) {
		t.Fatalf("limit 99: err = %v, want the size-check error", err)
	}
	data, err := readLimited(name, 100, tooLarge)
	if err != nil || len(data) != 100 {
		t.Fatalf("limit 100: %d bytes, %v", len(data), err)
	}
}

func TestLoadSharesTheSourceBudget(t *testing.T) {
	half := strings.Repeat("a", MaxSourceBytes/2+1)
	_, err := Load(writeTree(t, map[string]string{"a.bas": half, "b.bas": half}))
	if err == nil || !strings.Contains(err.Error(), "sources too large") {
		t.Fatalf("err = %v, want sources too large", err)
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/project/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/project [build failed]` with `undefined: ValidatePath` and `undefined: readLimited`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "FromFiles" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Load" --direction upstream --repo .
```
Expected: callers inside `internal/wasbas` (sema tests, `cmd/wasbas-dev`), risk LOW or MEDIUM. Report the risk level. On HIGH or CRITICAL, stop and report. Treat `UNKNOWN` as unresolved, and confirm it with `grep -rn "project.FromFiles\|project.Load" --include=*.go .`.

- [ ] **Step 4: Implement**

Edit: `internal/wasbas/project/project.go`
Old:
```go
import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
)
```
New:
```go
import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"
)
```

Edit: `internal/wasbas/project/project.go`
Old:
```go
// FromFiles builds a project from in-memory files (may include "wasbas.json").
// Paths are normalized to forward slashes; files other than .bas and the root
// manifest are dropped. Invalid JSON leaves Manifest zero; sema reports WB6002.
func FromFiles(files []File) *Project {
	p := &Project{}
	for _, f := range files {
		path := cleanPath(f.Path)
```
New:
```go
// maxPathBytes bounds a project-relative path (ValidatePath).
const maxPathBytes = 240

// ValidatePath reports whether p is an acceptable project-relative path:
// non-empty, at most 240 bytes, valid UTF-8, no NUL, no ':' anywhere, does not start
// with '/' or a backslash, no "." or ".." segment after normalizing backslashes to
// '/', no empty segment (no "//", no trailing '/'), and no segment that ends with
// '.' or ' '.
func ValidatePath(p string) error {
	switch {
	case p == "":
		return errors.New("project: empty path")
	case len(p) > maxPathBytes:
		return fmt.Errorf("project: path is longer than %d bytes", maxPathBytes)
	case !utf8.ValidString(p):
		return errors.New("project: path is not valid UTF-8")
	case strings.IndexByte(p, 0) >= 0:
		return errors.New("project: path contains NUL")
	case strings.IndexByte(p, ':') >= 0:
		return errors.New("project: path contains ':'")
	case p[0] == '/' || p[0] == '\x5c':
		return errors.New("project: path is absolute")
	}
	for _, seg := range strings.Split(strings.ReplaceAll(p, "\x5c", "/"), "/") {
		switch {
		case seg == "":
			return errors.New("project: path has an empty segment")
		case seg == "." || seg == "..":
			return fmt.Errorf("project: path has a %q segment", seg)
		case strings.HasSuffix(seg, ".") || strings.HasSuffix(seg, " "):
			return errors.New("project: a path segment ends with '.' or ' '")
		}
	}
	return nil
}

// FromFiles builds a project from in-memory files (may include "wasbas.json").
// Files whose path fails ValidatePath are dropped first. Paths are normalized to
// forward slashes; files other than .bas and the root manifest are dropped.
// Invalid JSON leaves Manifest zero; sema reports WB6002.
func FromFiles(files []File) *Project {
	p := &Project{}
	for _, f := range files {
		if ValidatePath(f.Path) != nil {
			continue
		}
		path := cleanPath(f.Path)
```

Edit: `internal/wasbas/project/project.go`
Old:
```go
// junctions are refused), and the file count, the .bas bytes and the manifest
// size are checked before a file is read.
func Load(path string) (*Project, error) {
```
New:
```go
// junctions are refused), and the file count, the .bas bytes and the manifest
// size are checked before a file is read. Every read goes through
// io.LimitReader(limit+1), so a file that grows after the check still fails.
func Load(path string) (*Project, error) {
```

Edit: `internal/wasbas/project/project.go`
Old:
```go
	if !info.IsDir() {
		if info.Size() > MaxSourceBytes {
			return nil, fmt.Errorf("project: %s is too large (limit %d bytes)", filepath.Base(path), MaxSourceBytes)
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		return Single(filepath.Base(path), string(data)), nil
	}
```
New:
```go
	if !info.IsDir() {
		tooLarge := fmt.Errorf("project: %s is too large (limit %d bytes)", filepath.Base(path), MaxSourceBytes)
		if info.Size() > MaxSourceBytes {
			return nil, tooLarge
		}
		data, err := readLimited(path, MaxSourceBytes, tooLarge)
		if err != nil {
			return nil, err
		}
		return Single(filepath.Base(path), string(data)), nil
	}
```

Edit: `internal/wasbas/project/project.go`
Old:
```go
		if rel == ManifestName {
			if fi.Size() > MaxManifestBytes {
				return fmt.Errorf("project: %s is too large (limit %d bytes)", rel, MaxManifestBytes)
			}
		} else {
			nBas++
			basBytes += fi.Size()
			if nBas > MaxFiles {
				return fmt.Errorf("project: too many files (limit %d)", MaxFiles)
			}
			if basBytes > MaxSourceBytes {
				return fmt.Errorf("project: sources too large (limit %d bytes)", MaxSourceBytes)
			}
		}
		data, err := os.ReadFile(name)
		if err != nil {
			return err
		}
		files = append(files, File{Path: rel, Text: string(data)})
		return nil
	})
```
New:
```go
		var limit int64
		var tooLarge error
		if rel == ManifestName {
			limit = MaxManifestBytes
			tooLarge = fmt.Errorf("project: %s is too large (limit %d bytes)", rel, MaxManifestBytes)
		} else {
			nBas++
			if nBas > MaxFiles {
				return fmt.Errorf("project: too many files (limit %d)", MaxFiles)
			}
			limit = MaxSourceBytes - basBytes
			tooLarge = fmt.Errorf("project: sources too large (limit %d bytes)", MaxSourceBytes)
		}
		if fi.Size() > limit {
			return tooLarge
		}
		data, err := readLimited(name, limit, tooLarge)
		if err != nil {
			return err
		}
		if rel != ManifestName {
			basBytes += int64(len(data))
		}
		files = append(files, File{Path: rel, Text: string(data)})
		return nil
	})
```

Edit: `internal/wasbas/project/project.go`
Old:
```go
	if err != nil {
		return nil, err
	}
	return FromFiles(files), nil
}
```
New:
```go
	if err != nil {
		return nil, err
	}
	return FromFiles(files), nil
}

// readLimited reads name through io.LimitReader(limit+1). More than limit bytes
// (a file that grew after its size was checked) gives tooLarge.
func readLimited(name string, limit int64, tooLarge error) ([]byte, error) {
	f, err := os.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, tooLarge
	}
	return data, nil
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/project/ ./internal/wasbas/sema/ -count=1
go vet ./internal/wasbas/project/
gofmt -l internal/wasbas/project
```
Expected: `ok  	aurago/internal/wasbas/project` and `ok  	aurago/internal/wasbas/sema`; vet and gofmt print nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "fix(wasbas): ValidatePath, FromFiles drops unsafe paths, Load reads through LimitReader" -- internal/wasbas/project/project.go internal/wasbas/project/carryover_test.go
```

---

### Task A2: No WB9001 after a failed `Const`

**Files:**
- Modify: `internal/wasbas/sema/expr.go`
- Test: `internal/wasbas/testdata/sema/const_failed_use.bas`

- [ ] **Step 1: Write the failing expectation case** (LF line endings)

File: `internal/wasbas/testdata/sema/const_failed_use.bas`
```basic
Const c = 2.0^64 ' expect: WB2112 @1:11
Print c
```

- [ ] **Step 2: Run it and confirm it fails**

```bash
go test ./internal/wasbas/sema/ -run 'TestExpect/const_failed_use' -count=1
```
Expected: `FAIL` with `diagnostics differ`, `got: WB2112 @1:11, WB9001 @2:7` and `want: WB2112 @1:11`. The WB9001 message is `no checker for a call of c`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ident" --direction upstream --repo .
```
Expected: the caller `expr` in `internal/wasbas/sema`. Report the risk. On HIGH or CRITICAL, stop and report. On `UNKNOWN`, confirm with `grep -n "c.ident(" internal/wasbas/sema/*.go`.

- [ ] **Step 4: Implement**

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)
```
New:
```go
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/types"
)
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	case SymConst, SymBuiltin:
		if sym.Const == nil {
			break
		}
```
New:
```go
	case SymConst, SymBuiltin:
		if sym.Const == nil && sym.Kind == SymConst && diag.HasErrors(c.diags) {
			// The Const's initializer failed and its declaration already reported
			// the error; a use adds nothing (P2-2). A nil value without any error
			// stays an internal error below.
			c.use(sym)
			return nil
		}
		if sym.Const == nil {
			break
		}
```

- [ ] **Step 5: Run the sema tests and confirm they pass**

```bash
go test ./internal/wasbas/sema/ -count=1
go vet ./internal/wasbas/sema/
gofmt -l internal/wasbas/sema
```
Expected: `ok  	aurago/internal/wasbas/sema` (TestExpect, including `const_failed_use`, and TestCoverage pass); vet and gofmt print nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "fix(wasbas): no WB9001 after a failed Const" -- internal/wasbas/sema/expr.go internal/wasbas/testdata/sema/const_failed_use.bas
```

---

### Task A3: Compile slots and WB5008

**Files:**
- Modify: `internal/wasbas/diag/catalog.go`, `internal/wasbas/diag/catalog_test.go`
- Modify: `internal/wasbas/compiler/compiler.go`
- Test: `internal/wasbas/compiler/slots_test.go`

- [ ] **Step 1: Write the failing tests**

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
	if len(Catalog) != 80 {
		t.Fatalf("catalog has %d entries, want 80", len(Catalog))
	}
```
New:
```go
	if len(Catalog) != 81 {
		t.Fatalf("catalog has %d entries, want 81", len(Catalog))
	}
```

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
		{"WB5004", "Line {line} is longer than {limit} characters"},
```
New:
```go
		{"WB5004", "Line {line} is longer than {limit} characters"},
		{"WB5008", "The compiler is busy; try again in a moment"},
```

File: `internal/wasbas/compiler/slots_test.go`
```go
package compiler

import (
	"context"
	"testing"
	"time"

	"aurago/internal/wasbas/diag"
)

// setSlots changes Slots for one test under the slot lock.
func setSlots(t *testing.T, n int) {
	t.Helper()
	slotMu.Lock()
	old := Slots
	Slots = n
	slotMu.Unlock()
	t.Cleanup(func() {
		slotMu.Lock()
		Slots = old
		slotMu.Unlock()
	})
}

// waitInFlight polls InFlight until it equals want or timeout passes.
func waitInFlight(t *testing.T, want int, timeout time.Duration) {
	t.Helper()
	end := time.Now().Add(timeout)
	for InFlight() != want {
		if time.Now().After(end) {
			t.Fatalf("InFlight = %d after %v, want %d", InFlight(), timeout, want)
		}
		time.Sleep(2 * time.Millisecond)
	}
}

func TestBusySlotGivesWB5008(t *testing.T) {
	waitInFlight(t, 0, time.Second)
	setSlots(t, 1)
	release := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		guarded(context.Background(), func() int { <-release; return 1 })
	}()
	waitInFlight(t, 1, time.Second)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	start := time.Now()
	res := Check(ctx, hello())
	if elapsed := time.Since(start); elapsed > time.Second {
		t.Errorf("Check waited %v for a slot, want about 20ms", elapsed)
	}
	if len(res.Diagnostics) != 1 || res.Diagnostics[0].Code != "WB5008" || res.Sema != nil || res.FileSet == nil {
		t.Fatalf("want exactly WB5008, got %v", res.Diagnostics)
	}
	if e, _ := diag.Lookup("WB5008"); res.Diagnostics[0].Message != e.Template {
		t.Errorf("message = %q, want %q", res.Diagnostics[0].Message, e.Template)
	}
	close(release)
	<-done
	waitInFlight(t, 0, time.Second)
	if res := Check(context.Background(), hello()); diag.HasErrors(res.Diagnostics) {
		t.Fatalf("a free slot must compile again: %v", res.Diagnostics)
	}
}

func TestSlotHeldUntilWorkReturns(t *testing.T) {
	waitInFlight(t, 0, time.Second)
	release := make(chan struct{})
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	_, ds := guarded(ctx, func() int { <-release; return 1 })
	if len(ds) != 1 || ds[0].Code != "WB5006" {
		t.Fatalf("want WB5006 at the deadline, got %v", ds)
	}
	if n := InFlight(); n != 1 {
		t.Fatalf("InFlight = %d while the work still runs, want 1", n)
	}
	close(release)
	waitInFlight(t, 0, time.Second)
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/diag/ ./internal/wasbas/compiler/ -count=1
```
Expected:
- `diag` FAILs with `catalog has 80 entries, want 81` and `WB5008 template = ""`.
- `compiler` FAILs with `[build failed]`: `undefined: slotMu`, `undefined: Slots`, `undefined: InFlight`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "guarded" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "deadlineDiag" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Build" --direction upstream --repo .
```
Expected:
- `guarded` is called by `Check`, `IR` and `Build`.
- The facade has callers in `cmd/wasbas-dev`, `internal/wasbas/conformance` and the tests.
- `Build` and `Check` are common names; read only the `internal/wasbas/compiler` entries.

Report the risk. On HIGH or CRITICAL, stop and report.

- [ ] **Step 4: Add WB5008 to the catalog**

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB5007", Error, "The compiled program is larger than {limit} bytes"),
```
New:
```go
	entry("WB5007", Error, "The compiled program is larger than {limit} bytes"),
	entry("WB5008", Error, "The compiler is busy; try again in a moment"),
```

- [ ] **Step 5: Add the slots to the facade**

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
// WB9001, an expired deadline as WB5006, a rejected module as WB9003 and an oversized
// module as WB5007.
package compiler
```
New:
```go
// WB9001, an expired deadline as WB5006, a rejected module as WB9003, an oversized
// module as WB5007 and a compile slot that does not free up in time as WB5008.
package compiler
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"
```
New:
```go
import (
	"context"
	"fmt"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
// wasmLimit is the module size limit Build enforces; tests lower it to reach WB5007.
var wasmLimit = MaxWasmBytes
```
New:
```go
// wasmLimit is the module size limit Build enforces; tests lower it to reach WB5007.
var wasmLimit = MaxWasmBytes

// deadline is the budget of one Check, IR or Build call; tests lower it.
var deadline = Deadline

// Slots bounds concurrently running compile goroutines (Check, IR, Build) process-wide.
// A slot is released only when the work function returns, not when the caller gives up.
// acquireSlot reads it under slotMu on every acquire; tests change it under slotMu.
var Slots = max(1, runtime.NumCPU()/2)

var (
	slotMu   sync.Mutex
	inFlight int
	slotFree = make(chan struct{}) // closed and replaced by every release
)

// InFlight reports how many compile goroutines are running now (for tests and metrics).
func InFlight() int {
	slotMu.Lock()
	defer slotMu.Unlock()
	return inFlight
}

// acquireSlot waits for a free compile slot. It returns false when ctx ends first.
func acquireSlot(ctx context.Context) bool {
	for {
		slotMu.Lock()
		if inFlight < max(1, Slots) {
			inFlight++
			slotMu.Unlock()
			return true
		}
		wait := slotFree
		slotMu.Unlock()
		select {
		case <-wait:
		case <-ctx.Done():
			return false
		}
	}
}

// releaseSlot frees a slot and wakes every waiter.
func releaseSlot() {
	slotMu.Lock()
	inFlight--
	close(slotFree)
	slotFree = make(chan struct{})
	slotMu.Unlock()
}
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func Check(ctx context.Context, p *project.Project) *CheckResult {
	ctx, cancel := context.WithTimeout(ctx, Deadline)
```
New:
```go
func Check(ctx context.Context, p *project.Project) *CheckResult {
	ctx, cancel := context.WithTimeout(ctx, deadline)
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult {
	ctx, cancel := context.WithTimeout(ctx, Deadline)
```
New:
```go
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult {
	ctx, cancel := context.WithTimeout(ctx, deadline)
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
		profile = ir.ProfileIDERun
	}
	ctx, cancel := context.WithTimeout(ctx, Deadline)
```
New:
```go
		profile = ir.ProfileIDERun
	}
	ctx, cancel := context.WithTimeout(ctx, deadline)
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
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
```
New:
```go
// guarded runs fn in its own goroutine once a compile slot is free. A panic becomes
// WB9001. If ctx ends while it waits for a slot, it returns WB5008 and never starts
// fn. An expired or cancelled ctx becomes WB5006 at once, even while fn is still
// running. Its result is then discarded; fn works only on data it owns, checks ctx
// itself and keeps its slot until it returns.
func guarded[T any](ctx context.Context, fn func() T) (T, []diag.Diagnostic) {
	var zero T
	if ctx.Err() != nil {
		return zero, []diag.Diagnostic{deadlineDiag()}
	}
	if !acquireSlot(ctx) {
		return zero, []diag.Diagnostic{busyDiag()}
	}
	if ctx.Err() != nil {
		releaseSlot()
		return zero, []diag.Diagnostic{deadlineDiag()}
	}
	ch := make(chan outcome[T], 1)
	go func() {
		var o outcome[T]
		defer func() {
			if r := recover(); r != nil {
				o = outcome[T]{panicked: true, detail: fmt.Sprint(r)}
			}
			releaseSlot()
			ch <- o
		}()
		o.val = fn()
	}()
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func deadlineDiag() diag.Diagnostic {
	return diag.New("WB5006", source.Span{}, "limit", strconv.FormatInt(Deadline.Milliseconds(), 10))
}
```
New:
```go
func deadlineDiag() diag.Diagnostic {
	return diag.New("WB5006", source.Span{}, "limit", strconv.FormatInt(deadline.Milliseconds(), 10))
}

func busyDiag() diag.Diagnostic {
	return diag.New("WB5008", source.Span{})
}
```

- [ ] **Step 6: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/diag/ ./internal/wasbas/compiler/ -count=1
go test ./internal/wasbas/... -count=1
go vet ./internal/wasbas/diag/ ./internal/wasbas/compiler/
gofmt -l internal/wasbas/diag internal/wasbas/compiler
```
Expected:
- `ok` for `diag` and `compiler`.
- The whole `./internal/wasbas/...` run prints `ok` for every package, including `conformance`, whose parallel compiles now queue for slots.
- vet and gofmt print nothing.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): compile slots and WB5008" -- internal/wasbas/diag/catalog.go internal/wasbas/diag/catalog_test.go internal/wasbas/compiler/compiler.go internal/wasbas/compiler/slots_test.go
```

---

### Task A4: `…Context` stage entry points, cooperative checks and the cancel test

This task touches 7 files. Each stage edit is small, and the compiler wiring cannot be tested without all of them.

**Files:**
- Modify: `internal/wasbas/sema/sema.go`, `internal/wasbas/lower/lower.go`, `internal/wasbas/opt/opt.go`, `internal/wasbas/resume/resume.go`, `internal/wasbas/codegen/codegen.go`, `internal/wasbas/compiler/compiler.go`
- Test: `internal/wasbas/compiler/cancel_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/compiler/cancel_test.go`
```go
package compiler

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/codegen"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
)

func cancelledCtx() context.Context {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	return ctx
}

func TestStageContextEntryPoints(t *testing.T) {
	ctx := cancelledCtx()
	if res := sema.CheckProjectContext(ctx, hello()); res.Program == nil || !hasCode(res.Diags, "WB5006") {
		t.Errorf("sema: want WB5006, got %v", res.Diags)
	}
	if m, ds := lower.ProgramContext(ctx, sema.CheckProject(hello())); m != nil || !hasCode(ds, "WB5006") {
		t.Errorf("lower: want no module and WB5006, got %v", ds)
	}
	l0 := IR(context.Background(), hello(), ir.L0, ir.ProfileNone).Module
	if err := opt.RunContext(ctx, l0, opt.DefaultOptions()); !errors.Is(err, context.Canceled) {
		t.Errorf("opt: err = %v, want context.Canceled", err)
	}
	l1 := IR(context.Background(), hello(), ir.L1, ir.ProfileNone).Module
	if err := resume.LowerContext(ctx, l1, resume.Options{Profile: ir.ProfileIDERun}); !errors.Is(err, context.Canceled) {
		t.Errorf("resume: err = %v, want context.Canceled", err)
	}
	l2 := IR(context.Background(), hello(), ir.L2, ir.ProfileIDERun).Module
	if out, err := codegen.EmitContext(ctx, l2, codegen.Options{Profile: ir.ProfileIDERun}); out != nil || !errors.Is(err, context.Canceled) {
		t.Errorf("codegen: err = %v, want context.Canceled", err)
	}
}

// busyProgram has 400 Subs of 100 statements each: far more than 50 ms of work.
func busyProgram() *project.Project {
	var b strings.Builder
	for s := 0; s < 400; s++ {
		fmt.Fprintf(&b, "Sub S%d(ByVal n As Integer)\n    Dim a As Long\n", s)
		for i := 0; i < 98; i++ {
			fmt.Fprintf(&b, "    a = a * 3 + n - %d\n", i)
		}
		b.WriteString("    Print a\nEnd Sub\n")
	}
	for s := 0; s < 400; s++ {
		fmt.Fprintf(&b, "S%d %d\n", s, s)
	}
	return project.Single("main.bas", b.String())
}

func TestBuildStopsAtDeadline(t *testing.T) {
	waitInFlight(t, 0, time.Second)
	// Baseline: the same build without the short deadline. The drain bound below scales with it, so the
	// test holds on a loaded machine (parsing is not cancellable), while an implementation that ignores
	// the context would still need nearly the whole baseline after Build returns.
	base := time.Now()
	if res := Build(context.Background(), busyProgram(), ir.ProfileIDERun); res.Wasm == nil {
		t.Fatalf("baseline build failed: %v", res.Diagnostics)
	}
	full := time.Since(base)
	waitInFlight(t, 0, time.Second)
	old := deadline
	deadline = 50 * time.Millisecond
	t.Cleanup(func() { deadline = old })
	p := busyProgram()
	start := time.Now()
	res := Build(context.Background(), p, ir.ProfileIDERun)
	elapsed := time.Since(start)
	var wb5006 *diag.Diagnostic
	for i := range res.Diagnostics {
		if res.Diagnostics[i].Code == "WB5006" {
			wb5006 = &res.Diagnostics[i]
		}
	}
	if res.Wasm != nil || wb5006 == nil {
		t.Fatalf("want WB5006 and no wasm, got %v", res.Diagnostics)
	}
	if wb5006.Args["limit"] != "50" {
		t.Errorf("WB5006 limit = %q, want 50", wb5006.Args["limit"])
	}
	if elapsed > 2*time.Second {
		t.Errorf("Build returned after %v, want about 50ms", elapsed)
	}
	drain := full / 2
	if drain < 500*time.Millisecond {
		drain = 500 * time.Millisecond
	}
	waitInFlight(t, 0, drain)
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/compiler/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/compiler [build failed]` with `undefined: sema.CheckProjectContext`, `undefined: lower.ProgramContext`, `undefined: opt.RunContext`, `undefined: resume.LowerContext` and `undefined: codegen.EmitContext`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "CheckProject" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkProject" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkFile" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Program" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runPass" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Lower" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Emit" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runStages" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "runBuild" --direction upstream --repo .
```
Expected:
- The callers are inside `internal/wasbas` (compiler, tests, `cmd/wasbas-dev` through the facade).
- `Program`, `Lower`, `Emit`, `Check`, `Run` and `run` are common names: read only the entries in `internal/wasbas/{lower,resume,codegen,sema,opt}`.
- Every existing signature stays, so callers keep compiling.

Report the risk. On HIGH or CRITICAL, stop and report.

- [ ] **Step 4: `sema.CheckProjectContext`**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
import (
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
```
New:
```go
import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	globalUses  map[*Proc]map[*Symbol]bool
	byRefArgs   []byRefArg
}
```
New:
```go
	globalUses  map[*Proc]map[*Symbol]bool
	byRefArgs   []byRefArg
	ctx         context.Context
	stopped     bool
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
func CheckSource(path, text string, opts Options) *Result {
	return checkProject(project.Single(path, text), &opts)
}
```
New:
```go
func CheckSource(path, text string, opts Options) *Result {
	return checkProject(context.Background(), project.Single(path, text), &opts)
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
func CheckProject(p *project.Project) *Result {
	return checkProject(p, nil)
}

func checkProject(p *project.Project, override *Options) *Result {
	if p == nil {
		p = &project.Project{}
	}
	fs := source.NewFileSet()
```
New:
```go
func CheckProject(p *project.Project) *Result {
	return checkProject(context.Background(), p, nil)
}

// CheckProjectContext is CheckProject with cooperative cancellation: the checker
// looks at ctx before parsing, before every top-level statement and before every
// procedure body. Once ctx has ended it stops, and the result's Diags hold WB5006
// (limit = the time the check ran; the compiler reports its own deadline instead).
func CheckProjectContext(ctx context.Context, p *project.Project) *Result {
	return checkProject(ctx, p, nil)
}

func checkProject(ctx context.Context, p *project.Project, override *Options) *Result {
	if p == nil {
		p = &project.Project{}
	}
	start := time.Now()
	fs := source.NewFileSet()
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	var files []*ast.File
	if !stop {
		files, ds = parseEntry(fs, p, ds)
	}
	res := Check(fs, files, opts)
```
New:
```go
	var files []*ast.File
	if !stop && ctx.Err() == nil {
		files, ds = parseEntry(fs, p, ds)
	}
	res := check(ctx, start, fs, files, opts)
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result {
	c := newChecker(opts)
	if len(files) > 0 && files[0] != nil {
		c.checkFile(files[0])
	}
	diag.Sort(c.diags)
	return &Result{FileSet: fs, Files: files, Info: c.info, Program: c.prog, Index: buildIndex(c), Diags: c.diags}
}
```
New:
```go
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result {
	return check(context.Background(), time.Now(), fs, files, opts)
}

// check is Check under ctx; a check that stopped early reports WB5006.
func check(ctx context.Context, start time.Time, fs *source.FileSet, files []*ast.File, opts Options) *Result {
	c := newChecker(opts)
	c.ctx = ctx
	if !c.cancelled() && len(files) > 0 && files[0] != nil {
		c.checkFile(files[0])
	}
	if c.stopped {
		c.diags = append(c.diags, cancelDiag(start))
	}
	diag.Sort(c.diags)
	return &Result{FileSet: fs, Files: files, Info: c.info, Program: c.prog, Index: buildIndex(c), Diags: c.diags}
}

// cancelled reports whether the check context has ended, and remembers it.
func (c *checker) cancelled() bool {
	if !c.stopped && c.ctx != nil && c.ctx.Err() != nil {
		c.stopped = true
	}
	return c.stopped
}

// cancelDiag is the WB5006 of a stopped check; limit is the time it ran.
func cancelDiag(start time.Time) diag.Diagnostic {
	return diag.New("WB5006", source.Span{}, "limit", strconv.FormatInt(time.Since(start).Milliseconds(), 10))
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	c.declareProcs(f.Body)
	c.collectLabels(main, main.Body, f.S)
	for _, p := range c.prog.Procs {
		c.collectLabels(p, p.Body, p.Decl.S)
	}
	c.stmts(main.Body)
	for _, p := range c.prog.Procs {
		c.checkProc(p)
	}
	for _, fn := range finishers {
		fn(c)
	}
	c.prog.Options = c.opts
}
```
New:
```go
	c.declareProcs(f.Body)
	if c.cancelled() {
		return
	}
	c.collectLabels(main, main.Body, f.S)
	for _, p := range c.prog.Procs {
		c.collectLabels(p, p.Body, p.Decl.S)
	}
	for _, s := range main.Body {
		if c.cancelled() {
			return
		}
		c.stmt(s)
	}
	for _, p := range c.prog.Procs {
		if c.cancelled() {
			return
		}
		c.checkProc(p)
	}
	if c.cancelled() {
		return
	}
	for _, fn := range finishers {
		fn(c)
	}
	c.prog.Options = c.opts
}
```

- [ ] **Step 5: `lower.ProgramContext`**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
import (
	"fmt"

	"aurago/internal/wasbas/ast"
```
New:
```go
import (
	"context"
	"fmt"
	"strconv"
	"time"

	"aurago/internal/wasbas/ast"
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
// Program lowers a checked program (res.HasErrors() must be false) to verified L0.
// The rtlib functions it uses are included. Diagnostics are WB9001 only.
func Program(res *sema.Result) (m *ir.Module, ds []diag.Diagnostic) {
	defer func() {
```
New:
```go
// Program lowers a checked program (res.HasErrors() must be false) to verified L0.
// The rtlib functions it uses are included. Diagnostics are WB9001 only.
func Program(res *sema.Result) (*ir.Module, []diag.Diagnostic) {
	return ProgramContext(context.Background(), res)
}

// ProgramContext is Program with cooperative cancellation: it looks at ctx before
// every function. Once ctx has ended it returns no module and one WB5006 (limit =
// the time it ran; the compiler reports its own deadline instead).
func ProgramContext(ctx context.Context, res *sema.Result) (m *ir.Module, ds []diag.Diagnostic) {
	start := time.Now()
	defer func() {
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l := newLowerer(res)
	l.run()
	if err := ir.Verify(l.m); err != nil {
```
New:
```go
	l := newLowerer(res)
	l.ctx = ctx
	l.run()
	if l.stopped {
		return nil, []diag.Diagnostic{diag.New("WB5006", (&ast.BadExpr{}).Span(), "limit", strconv.FormatInt(time.Since(start).Milliseconds(), 10))}
	}
	if err := ir.Verify(l.m); err != nil {
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	funcs    map[*sema.Proc]*ir.Func
	structs  map[*types.StructType]*ir.HeapType
	gen      map[string]*ir.Func
}
```
New:
```go
	funcs    map[*sema.Proc]*ir.Func
	structs  map[*types.StructType]*ir.HeapType
	gen      map[string]*ir.Func
	ctx      context.Context
	stopped  bool
}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l.lowerProc(l.prog.Main, main)
	for _, p := range l.prog.Procs {
		l.lowerProc(p, l.funcs[p])
	}
	l.seedRNG()
}
```
New:
```go
	if l.cancelled() {
		return
	}
	l.lowerProc(l.prog.Main, main)
	for _, p := range l.prog.Procs {
		if l.cancelled() {
			return
		}
		l.lowerProc(p, l.funcs[p])
	}
	l.seedRNG()
}

// cancelled reports whether the lowering context has ended, and remembers it.
func (l *lowerer) cancelled() bool {
	if !l.stopped && l.ctx != nil && l.ctx.Err() != nil {
		l.stopped = true
	}
	return l.stopped
}
```

- [ ] **Step 6: `opt.RunContext`**

Edit: `internal/wasbas/opt/opt.go`
Old:
```go
import (
	"errors"
	"fmt"
```
New:
```go
import (
	"context"
	"errors"
	"fmt"
```

Edit: `internal/wasbas/opt/opt.go`
Old:
```go
// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass.
// A verifier failure or a pass panic is returned as "<pass>: <detail>".
func Run(m *ir.Module, o Options) error {
	if m == nil {
```
New:
```go
// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass.
// A verifier failure or a pass panic is returned as "<pass>: <detail>".
func Run(m *ir.Module, o Options) error {
	return RunContext(context.Background(), m, o)
}

// RunContext is Run with cooperative cancellation: it looks at ctx before every
// round of the fixpoint loop, every pass and every function, and returns ctx.Err()
// (context.Canceled or context.DeadlineExceeded) once ctx has ended. The module is
// then partly optimized and must be discarded.
func RunContext(ctx context.Context, m *ir.Module, o Options) error {
	if m == nil {
```

Edit: `internal/wasbas/opt/opt.go`
Old:
```go
	for round := 0; round < maxRounds; round++ {
		changed := false
		for _, p := range passes {
			if !p.on {
				continue
			}
			c, err := runPass(m, p)
```
New:
```go
	for round := 0; round < maxRounds; round++ {
		if err := ctx.Err(); err != nil {
			return err
		}
		changed := false
		for _, p := range passes {
			if !p.on {
				continue
			}
			if err := ctx.Err(); err != nil {
				return err
			}
			c, err := runPass(ctx, m, p)
```

Edit: `internal/wasbas/opt/opt.go`
Old:
```go
func runPass(m *ir.Module, p pass) (changed bool, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: internal error: %v", p.name, r)
		}
	}()
	for _, f := range m.Funcs {
		if len(f.Blocks) > 0 && p.run(f) {
```
New:
```go
func runPass(ctx context.Context, m *ir.Module, p pass) (changed bool, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: internal error: %v", p.name, r)
		}
	}()
	for _, f := range m.Funcs {
		if cerr := ctx.Err(); cerr != nil {
			return changed, cerr
		}
		if len(f.Blocks) > 0 && p.run(f) {
```

- [ ] **Step 7: `resume.LowerContext`**

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
import (
	"fmt"

	"aurago/internal/wasbas/ir"
)
```
New:
```go
import (
	"context"
	"fmt"

	"aurago/internal/wasbas/ir"
)
```

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
// Lower turns L1 (or L0 for ProfileDebug) into verified L2 in place:
// m.Level = L2, m.Profile = o.Profile. $main is resumable whenever any function is.
func Lower(m *ir.Module, o Options) error {
	if m.Level == ir.L2 {
		return fmt.Errorf("resume: module is already L2")
	}
	if m.Entry == nil {
		return fmt.Errorf("resume: module has no entry function")
	}
	pruneUnreachable(m)
	fuel := o.Profile == ir.ProfileDebug || o.Profile == ir.ProfileIDERun
	if fuel {
		for _, f := range m.Funcs {
			if fuelled(f) {
				insertBackEdgeFuel(m, f)
			}
		}
	}
	g := buildCallGraph(m)
	if fuel {
		for _, f := range m.Funcs {
			if fuelled(f) && g.recursive(f.Index) {
				insertEntryFuel(m, f)
			}
		}
	}
	ms := maySuspend(m, g)
	for _, f := range m.Funcs {
		if !ms[f.Index] {
			continue
		}
		if err := rewriteFunc(m, f, ms); err != nil {
			return fmt.Errorf("resume: %s: %v", f.Name, err)
		}
	}
	m.Level = ir.L2
```
New:
```go
// Lower turns L1 (or L0 for ProfileDebug) into verified L2 in place:
// m.Level = L2, m.Profile = o.Profile. $main is resumable whenever any function is.
func Lower(m *ir.Module, o Options) error {
	return LowerContext(context.Background(), m, o)
}

// LowerContext is Lower with cooperative cancellation: it looks at ctx before every
// function of each phase and returns ctx.Err() (context.Canceled or
// context.DeadlineExceeded) once ctx has ended. The module must then be discarded.
func LowerContext(ctx context.Context, m *ir.Module, o Options) error {
	if m.Level == ir.L2 {
		return fmt.Errorf("resume: module is already L2")
	}
	if m.Entry == nil {
		return fmt.Errorf("resume: module has no entry function")
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	pruneUnreachable(m)
	fuel := o.Profile == ir.ProfileDebug || o.Profile == ir.ProfileIDERun
	if fuel {
		for _, f := range m.Funcs {
			if err := ctx.Err(); err != nil {
				return err
			}
			if fuelled(f) {
				insertBackEdgeFuel(m, f)
			}
		}
	}
	g := buildCallGraph(m)
	if fuel {
		for _, f := range m.Funcs {
			if err := ctx.Err(); err != nil {
				return err
			}
			if fuelled(f) && g.recursive(f.Index) {
				insertEntryFuel(m, f)
			}
		}
	}
	ms := maySuspend(m, g)
	for _, f := range m.Funcs {
		if !ms[f.Index] {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := rewriteFunc(m, f, ms); err != nil {
			return fmt.Errorf("resume: %s: %v", f.Name, err)
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	m.Level = ir.L2
```

- [ ] **Step 8: `codegen.EmitContext`**

Edit: `internal/wasbas/codegen/codegen.go`
Old:
```go
import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)
```
New:
```go
import (
	"context"
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)
```

Edit: `internal/wasbas/codegen/codegen.go`
Old:
```go
// Emit compiles verified L2 to wasm. It does not validate (the compiler does).
func Emit(m *ir.Module, o Options) (*Output, error) {
	if m.Level != ir.L2 {
		return nil, fmt.Errorf("codegen: module is %s, want L2", m.Level)
	}
	g := newGen(m, o)
	marks := map[*ir.Func][][2]int{}
	g.emitBody = func(f *ir.Func) (wasm.FuncBody, error) {
		body, mk, err := g.emitFunction(f)
		marks[f] = mk
		return body, err
	}
	mod, err := g.build()
	if err != nil {
		return nil, fmt.Errorf("codegen: %v", err)
	}
```
New:
```go
// Emit compiles verified L2 to wasm. It does not validate (the compiler does).
func Emit(m *ir.Module, o Options) (*Output, error) {
	return EmitContext(context.Background(), m, o)
}

// EmitContext is Emit with cooperative cancellation: it looks at ctx before every
// function body and returns ctx.Err() (context.Canceled or
// context.DeadlineExceeded) once ctx has ended.
func EmitContext(ctx context.Context, m *ir.Module, o Options) (*Output, error) {
	if m.Level != ir.L2 {
		return nil, fmt.Errorf("codegen: module is %s, want L2", m.Level)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	g := newGen(m, o)
	marks := map[*ir.Func][][2]int{}
	g.emitBody = func(f *ir.Func) (wasm.FuncBody, error) {
		if err := ctx.Err(); err != nil {
			return wasm.FuncBody{}, err
		}
		body, mk, err := g.emitFunction(f)
		marks[f] = mk
		return body, err
	}
	mod, err := g.build()
	if err != nil {
		if cerr := ctx.Err(); cerr != nil {
			return nil, cerr
		}
		return nil, fmt.Errorf("codegen: %v", err)
	}
```

- [ ] **Step 9: Run the stage test**

```bash
go test ./internal/wasbas/compiler/ -run 'TestStageContextEntryPoints' -count=1
```
Expected: `ok  	aurago/internal/wasbas/compiler`.

- [ ] **Step 10: Wire the compiler to the context stages**

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
import (
	"context"
	"fmt"
	"runtime"
```
New:
```go
import (
	"context"
	"errors"
	"fmt"
	"runtime"
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	res, ds := guarded(ctx, func() *sema.Result { return sema.CheckProject(p) })
	out := &CheckResult{FileSet: source.NewFileSet(), Diagnostics: ds}
	if res == nil {
		return out
	}
```
New:
```go
	res, ds := guarded(ctx, func() *sema.Result { return sema.CheckProjectContext(ctx, p) })
	out := &CheckResult{FileSet: source.NewFileSet(), Diagnostics: ds}
	if res != nil && stopped(res.Diags) {
		out.Diagnostics = []diag.Diagnostic{deadlineDiag()}
		res = nil
	}
	if res == nil {
		return out
	}
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *stages {
	res := sema.CheckProject(p)
	st := &stages{fs: res.FileSet, diags: append([]diag.Diagnostic(nil), res.Diags...)}
```
New:
```go
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *stages {
	res := sema.CheckProjectContext(ctx, p)
	if stopped(res.Diags) {
		return &stages{fs: res.FileSet, diags: []diag.Diagnostic{deadlineDiag()}}
	}
	st := &stages{fs: res.FileSet, diags: append([]diag.Diagnostic(nil), res.Diags...)}
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	m, lowerDiags := lower.Program(res)
	st.diags = append(st.diags, lowerDiags...)
```
New:
```go
	m, lowerDiags := lower.ProgramContext(ctx, res)
	if stopped(lowerDiags) {
		return st.fail(deadlineDiag())
	}
	st.diags = append(st.diags, lowerDiags...)
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			pass, detail, ok := strings.Cut(err.Error(), ": ")
```
New:
```go
		if err := opt.RunContext(ctx, m, opt.DefaultOptions()); err != nil {
			if isContextErr(err) {
				return st.fail(deadlineDiag())
			}
			pass, detail, ok := strings.Cut(err.Error(), ": ")
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	if err := resume.Lower(m, resume.Options{Profile: profile}); err != nil {
		return st.fail(verifyDiag("resume", err.Error()))
	}
```
New:
```go
	if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile}); err != nil {
		if isContextErr(err) {
			return st.fail(deadlineDiag())
		}
		return st.fail(verifyDiag("resume", err.Error()))
	}
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	emitted, err := codegen.Emit(st.mod, codegen.Options{Profile: profile, NameSection: profile != ir.ProfileRelease})
	if err != nil {
		return fail(internalDiag("codegen: " + err.Error()))
	}
	if emitted == nil {
		return fail(internalDiag("codegen returned no output"))
	}
```
New:
```go
	emitted, err := codegen.EmitContext(ctx, st.mod, codegen.Options{Profile: profile, NameSection: profile != ir.ProfileRelease})
	if err != nil {
		if isContextErr(err) {
			return fail(deadlineDiag())
		}
		return fail(internalDiag("codegen: " + err.Error()))
	}
	if emitted == nil {
		return fail(internalDiag("codegen returned no output"))
	}
	if ctx.Err() != nil {
		return fail(deadlineDiag())
	}
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
func busyDiag() diag.Diagnostic {
	return diag.New("WB5008", source.Span{})
}
```
New:
```go
func busyDiag() diag.Diagnostic {
	return diag.New("WB5008", source.Span{})
}

// stopped reports whether a stage stopped because its context ended; sema and lower
// then report a WB5006 of their own, which the facade replaces with deadlineDiag.
func stopped(ds []diag.Diagnostic) bool {
	for _, d := range ds {
		if d.Code == "WB5006" {
			return true
		}
	}
	return false
}

// isContextErr reports whether a stage error is the end of its context.
func isContextErr(err error) bool {
	return errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded)
}
```

- [ ] **Step 11: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/compiler/ -count=1
go test ./internal/wasbas/... -count=1
go vet ./internal/wasbas/sema/ ./internal/wasbas/lower/ ./internal/wasbas/opt/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/compiler/
gofmt -l internal/wasbas/sema internal/wasbas/lower internal/wasbas/opt internal/wasbas/resume internal/wasbas/codegen internal/wasbas/compiler
go build ./cmd/wasbas-dev/
```
Expected:
- `ok  	aurago/internal/wasbas/compiler`: `TestBuildStopsAtDeadline` returns WB5006 with limit `50`, and InFlight reaches 0 within max(500 ms, half the baseline build).
- Every `./internal/wasbas/...` package prints `ok`.
- vet and gofmt print nothing.
- `go build ./cmd/wasbas-dev/` succeeds: the old stage names still exist.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): cooperative cancellation in every compile stage" -- internal/wasbas/sema/sema.go internal/wasbas/lower/lower.go internal/wasbas/opt/opt.go internal/wasbas/resume/resume.go internal/wasbas/codegen/codegen.go internal/wasbas/compiler/compiler.go internal/wasbas/compiler/cancel_test.go
```

### Task A5: Lexer spellings and `format` indentation and case

**Files:**
- Create: `internal/wasbas/lexer/spelling.go`
- Test: `internal/wasbas/lexer/spelling_test.go`
- Create: `internal/wasbas/format/format.go`, `internal/wasbas/format/layout.go`
- Test: `internal/wasbas/format/format_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/lexer/spelling_test.go`
```go
package lexer

import (
	"sort"
	"strings"
	"testing"
)

func TestCanonicalSpelling(t *testing.T) {
	n := 0
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		s, ok := CanonicalSpelling(k)
		if !ok || !strings.EqualFold(s, kindNames[k]) {
			t.Errorf("CanonicalSpelling(%s) = %q, %v", k, s, ok)
		}
		if got, ok := Keyword(s); !ok || got != k {
			t.Errorf("Keyword(%q) = %v, %v, want %s", s, got, ok, k)
		}
		n++
	}
	if n != 63 || len(spellings) != 63 {
		t.Errorf("%d keyword kinds and %d spellings, want 63", n, len(spellings))
	}
	want := map[Kind]string{ANDALSO: "AndAlso", BYVAL: "ByVal", ELSEIF: "ElseIf", END: "End", GOTO: "GoTo", LINEINPUT: "LineInput", ORELSE: "OrElse", REDIM: "ReDim"}
	for k, s := range want {
		if got, _ := CanonicalSpelling(k); got != s {
			t.Errorf("CanonicalSpelling(%s) = %q, want %q", k, got, s)
		}
	}
	for _, k := range []Kind{EOF, IDENT, PLUS, keywordBeg, keywordEnd} {
		if s, ok := CanonicalSpelling(k); ok {
			t.Errorf("CanonicalSpelling(%s) = %q, want not a keyword", k, s)
		}
	}
}

func TestKeywords(t *testing.T) {
	kw := Keywords()
	if len(kw) != 63 || kw[0] != "And" || kw[len(kw)-1] != "Xor" {
		t.Fatalf("Keywords() = %v", kw)
	}
	if !sort.SliceIsSorted(kw, func(i, j int) bool { return strings.ToLower(kw[i]) < strings.ToLower(kw[j]) }) {
		t.Errorf("not sorted case-insensitively: %v", kw)
	}
}
```

File: `internal/wasbas/format/format_test.go`
```go
package format

import (
	"strings"
	"testing"
)

// lines joins ls with LF and adds the final newline.
func lines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

// formatOK formats in, requires OK and idempotence, and returns the text.
func formatOK(t *testing.T, in string) string {
	t.Helper()
	r := Source("t.bas", in)
	if !r.OK || r.FileSet == nil || len(r.Diagnostics) != 0 {
		t.Fatalf("Source refused %q: %v", in, r.Diagnostics)
	}
	if again := Source("t.bas", r.Text); !again.OK || again.Changed || again.Text != r.Text {
		t.Errorf("not idempotent:\n--- first\n%s--- second\n%s", r.Text, again.Text)
	}
	return r.Text
}

func expectFormat(t *testing.T, name, in, want string) {
	t.Helper()
	if got := formatOK(t, in); got != want {
		t.Errorf("%s:\n--- got\n%s--- want\n%s", name, got, want)
	}
}

func TestIndentsBlocks(t *testing.T) {
	in := lines(
		"sub Greet(byval n as integer)",
		"      dim i as integer",
		"\tfor i = 1 to n",
		"if i mod 2 = 0 then",
		"print \"even\"; i",
		"   elseif i = 3 then",
		"print \"three\"",
		"else",
		"print \"odd\"",
		"end if",
		"next",
		"end sub",
		"function Twice(x as integer) as integer",
		"twice = x * 2",
		"end function",
		"type Pt",
		"x as integer",
		"  y as integer",
		"end type",
		"dim k as integer",
		"select case k",
		"case 0",
		"print \"zero\"",
		"case is > 0",
		"print \"pos\"",
		"case else",
		"print \"neg\"",
		"end select",
		"do while k < 3",
		"k += 1",
		"loop",
		"while k > 0",
		"k -= 1",
		"wend",
		"Greet 4",
	)
	want := lines(
		"Sub Greet(ByVal n As integer)",
		"    Dim i As integer",
		"    For i = 1 To n",
		"        If i Mod 2 = 0 Then",
		"            Print \"even\"; i",
		"        ElseIf i = 3 Then",
		"            Print \"three\"",
		"        Else",
		"            Print \"odd\"",
		"        End If",
		"    Next",
		"End Sub",
		"Function Twice(x As integer) As integer",
		"    twice = x * 2",
		"End Function",
		"Type Pt",
		"    x As integer",
		"    y As integer",
		"End Type",
		"Dim k As integer",
		"Select Case k",
		"    Case 0",
		"        Print \"zero\"",
		"    Case Is > 0",
		"        Print \"pos\"",
		"    Case Else",
		"        Print \"neg\"",
		"End Select",
		"Do While k < 3",
		"    k += 1",
		"Loop",
		"While k > 0",
		"    k -= 1",
		"Wend",
		"Greet 4",
	)
	expectFormat(t, "blocks", in, want)
}

func TestCanonicalCase(t *testing.T) {
	in := lines(
		"dim s as string",
		"s = chr$(65) & mid(\"abc\", 2) & LEFT$(\"xy\", 1)",
		"print len(s), ucase$(s); \"dim as integer\"",
		"? \"hi\"",
	)
	want := lines(
		"Dim s As String",
		"s = Chr$(65) & Mid(\"abc\", 2) & Left$(\"xy\", 1)",
		"Print Len(s), UCase$(s); \"dim as integer\"",
		"? \"hi\"",
	)
	expectFormat(t, "case", in, want)
}

func TestUserIdentifiersStay(t *testing.T) {
	in := lines(
		"Type Box",
		"left As Integer",
		"End Type",
		"Dim b As Box",
		"Dim mid As Integer",
		"b.left = 1",
		"mid = b.left + LEN(\"x\")",
	)
	want := lines(
		"Type Box",
		"    left As Integer",
		"End Type",
		"Dim b As Box",
		"Dim mid As Integer",
		"b.left = 1",
		"mid = b.left + Len(\"x\")",
	)
	expectFormat(t, "user identifiers", in, want)
}

func TestSingleLineAndBalancedLines(t *testing.T) {
	in := lines(
		"For i = 1 To 3",
		"if i = 2 then print \"two\" else print \"other\"",
		"For j = 1 To 2: Print j: Next",
		"Next",
	)
	want := lines(
		"For i = 1 To 3",
		"    If i = 2 Then Print \"two\" Else Print \"other\"",
		"    For j = 1 To 2: Print j: Next",
		"Next",
	)
	expectFormat(t, "single-line", in, want)
}

func TestLabels(t *testing.T) {
	in := lines(
		"Dim i As Integer",
		"    10 i += 1",
		"  20    If i < 3 Then GoTo 10",
		"For i = 1 To 2",
		"   again:",
		"Next",
		"30: Print i",
	)
	want := lines(
		"Dim i As Integer",
		"10 i += 1",
		"20 If i < 3 Then GoTo 10",
		"For i = 1 To 2",
		"again:",
		"Next",
		"30: Print i",
	)
	expectFormat(t, "labels", in, want)
}

func TestComments(t *testing.T) {
	in := lines(
		"' header",
		"For i = 1 To 2",
		"' inside",
		"        rem also inside",
		"Print i ' trailing comment stays   ",
		"/' block",
		"   kept as is '/",
		"Next",
	)
	want := lines(
		"' header",
		"For i = 1 To 2",
		"    ' inside",
		"    rem also inside",
		"    Print i ' trailing comment stays",
		"    /' block",
		"   kept as is '/",
		"Next",
	)
	expectFormat(t, "comments", in, want)
}

func TestContinuationLines(t *testing.T) {
	in := lines(
		"Dim total As Integer",
		"For i = 1 To 1",
		"total = 1 + _",
		"        2 + _",
		"  3",
		"Print (total +",
		"     1)",
		"Next",
	)
	want := lines(
		"Dim total As Integer",
		"For i = 1 To 1",
		"    total = 1 + _",
		"        2 + _",
		"  3",
		"    Print (total +",
		"     1)",
		"Next",
	)
	expectFormat(t, "continuation", in, want)
}

func TestLineEndsAndWhitespace(t *testing.T) {
	r := Source("t.bas", "Print 1   \r\nPrint 2\t\r\n\r\n\rPrint 3\r\n\r\n")
	if !r.OK || !r.Changed || r.Text != "Print 1\nPrint 2\n\n\nPrint 3\n" {
		t.Errorf("CRLF, CR and trailing blanks: OK=%v Changed=%v Text=%q", r.OK, r.Changed, r.Text)
	}
	cases := []struct {
		in, want string
		changed  bool
	}{
		{"", "", false},
		{"Print 1", "Print 1\n", true},
		{"Print 1\n", "Print 1\n", false},
		{"  \n\n", "", true},
	}
	for _, c := range cases {
		r := Source("t.bas", c.in)
		if !r.OK || r.Text != c.want || r.Changed != c.changed {
			t.Errorf("Source(%q) = OK %v, %q, changed %v; want %q, changed %v", c.in, r.OK, r.Text, r.Changed, c.want, c.changed)
		}
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/lexer/ ./internal/wasbas/format/ -count=1
```
Expected:
- `lexer` FAILs with `[build failed]`: `undefined: CanonicalSpelling`, `undefined: spellings`, `undefined: Keywords`.
- `format` FAILs with `[build failed]`: `undefined: Source`.

- [ ] **Step 3: Implement the lexer spellings**

File: `internal/wasbas/lexer/spelling.go`
```go
package lexer

import (
	"sort"
	"strings"
)

// spellings holds the display spelling of every keyword kind.
var spellings = map[Kind]string{
	AND: "And", ANDALSO: "AndAlso", AS: "As", BYREF: "ByRef", BYVAL: "ByVal",
	CALL: "Call", CASE: "Case", CLASS: "Class", CONST: "Const", CONTINUE: "Continue",
	DATA: "Data", DIM: "Dim", DO: "Do", ELSE: "Else", ELSEIF: "ElseIf",
	END: "End", ENUM: "Enum", EQV: "Eqv", ERASE: "Erase", EXIT: "Exit",
	FALSE: "False", FOR: "For", FUNCTION: "Function", GOSUB: "GoSub", GOTO: "GoTo",
	IF: "If", IMP: "Imp", IMPORT: "Import", INPUT: "Input", IS: "Is",
	LET: "Let", LINE: "Line", LINEINPUT: "LineInput", LOOP: "Loop", MOD: "Mod",
	NEXT: "Next", NOT: "Not", ON: "On", OPTION: "Option", OPTIONAL: "Optional",
	OR: "Or", ORELSE: "OrElse", PRESERVE: "Preserve", PRINT: "Print", READ: "Read",
	REDIM: "ReDim", RESTORE: "Restore", RETURN: "Return", SELECT: "Select", SHARED: "Shared",
	STATIC: "Static", STEP: "Step", STOP: "Stop", SUB: "Sub", THEN: "Then",
	TO: "To", TRUE: "True", TRY: "Try", TYPE: "Type", UNTIL: "Until",
	WEND: "Wend", WHILE: "While", XOR: "Xor",
}

// CanonicalSpelling returns the display spelling of keyword kind k ("Dim", "End",
// "AndAlso", "ByVal", ...) and false if k is not a keyword.
func CanonicalSpelling(k Kind) (string, bool) {
	if !k.IsKeyword() {
		return "", false
	}
	s, ok := spellings[k]
	return s, ok
}

// Keywords returns every keyword's canonical spelling, sorted case-insensitively.
func Keywords() []string {
	out := make([]string, 0, len(spellings))
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		if s, ok := spellings[k]; ok {
			out = append(out, s)
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i]) < strings.ToLower(out[j]) })
	return out
}
```

- [ ] **Step 4: Implement `format`**

File: `internal/wasbas/format/format.go`
```go
// Package format formats one WasBas source file (Part 0 section 4.3). It
// recomputes indentation, gives keywords and builtin names their canonical
// spelling, trims trailing whitespace and writes LF line ends with one final
// newline. It refuses input with syntax errors.
package format

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
)

// Result is the outcome of Source.
type Result struct {
	Text        string            // formatted text, or the input when !OK
	Changed     bool              // Text != input (after LF normalization of the input)
	OK          bool              // false: syntax errors or failed safety check; Text = input
	FileSet     *source.FileSet   // the file set the diagnostics refer to
	Diagnostics []diag.Diagnostic // lexer/parser errors when !OK (WB1xxx), or one WB9001 on a failed safety check
}

// Source formats one file. path is used only for diagnostics.
func Source(path, text string) Result {
	norm := normalizeNewlines(text)
	fs := source.NewFileSet()
	f := fs.Add(path, norm)
	file, ds := parser.ParseFile(f)
	if diag.HasErrors(ds) {
		return Result{Text: text, FileSet: fs, Diagnostics: ds}
	}
	toks, _ := lexer.Tokenize(f)
	return finish(path, text, norm, layout(norm, toks, declaredNames(file)), fs)
}

// finish builds the result for the formatted text out.
func finish(path, text, norm, out string, fs *source.FileSet) Result {
	return Result{Text: out, Changed: out != norm, OK: true, FileSet: fs}
}

// normalizeNewlines turns CRLF and lone CR into LF (rule 1).
func normalizeNewlines(s string) string {
	if !strings.Contains(s, "\r") {
		return s
	}
	return strings.ReplaceAll(strings.ReplaceAll(s, "\r\n", "\n"), "\r", "\n")
}

// declaredNames lists the lower-case names the file declares: variables,
// constants, parameters, procedures, TYPEs, fields and labels. Rule 4 leaves them
// as written even when they match a builtin.
func declaredNames(f *ast.File) map[string]bool {
	names := map[string]bool{}
	add := func(id *ast.Ident) {
		if id != nil {
			names[strings.ToLower(id.Name)] = true
		}
	}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.DimVar:
			add(n.Name)
		case *ast.ConstItem:
			add(n.Name)
		case *ast.Param:
			add(n.Name)
		case *ast.ProcDecl:
			add(n.Name)
		case *ast.TypeDecl:
			add(n.Name)
		case *ast.FieldDecl:
			add(n.Name)
		case *ast.LabelStmt:
			names[strings.ToLower(n.Name)] = true
		}
		return true
	})
	return names
}
```

File: `internal/wasbas/format/layout.go`
```go
package format

import (
	"strings"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/lexer"
)

// indentUnit is one indentation level (rule 3).
const indentUnit = "    "

// Block kinds on the nesting stack. For, Do, While, Sub, Function and Type each
// close with one closer, so they share bBlock.
const (
	bIf = iota + 1
	bSelect
	bCase
	bBlock
)

// edit replaces bytes [start, end) of one line with text (a canonical spelling).
type edit struct {
	start, end int
	text       string
}

// line is one physical line of the LF-normalized input.
type line struct {
	text  string
	first int    // index into toks of the first token that starts on this line, or -1
	edits []edit // canonical spellings, in order
}

// logical describes one logical line (the tokens between two NEWLINE tokens).
type logical struct {
	level int // indentation level of its first statement
	label int // number of label tokens at its start (0, 1 or 2)
	after int // nesting depth after the line
}

// layout applies rules 1-5 to norm (LF line ends, no syntax errors). toks are its
// tokens; declared holds the lower-case names the file declares.
func layout(norm string, toks []lexer.Token, declared map[string]bool) string {
	if norm == "" {
		return ""
	}
	texts := strings.Split(norm, "\n")
	lines := make([]line, len(texts))
	starts := make([]bool, len(texts)) // the line begins a logical line
	for i, t := range texts {
		lines[i] = line{text: t, first: -1}
	}
	starts[0] = true
	for i, t := range toks {
		ln := t.Span.Start.Line - 1
		if ln < 0 || ln >= len(lines) || t.Kind == lexer.EOF {
			continue
		}
		if t.Kind == lexer.NEWLINE {
			if t.Text != "" && ln+1 < len(lines) {
				starts[ln+1] = true
			}
			continue
		}
		l := &lines[ln]
		if l.first < 0 {
			l.first = i
		}
		prev := lexer.EOF
		if i > 0 {
			prev = toks[i-1].Kind
		}
		start, end := byteIndex(l.text, t.Span.Start.Col), byteIndex(l.text, t.Span.End.Col)
		if s := spelling(t, l.text[start:end], prev, declared); s != "" {
			l.edits = append(l.edits, edit{start: start, end: end, text: s})
		}
	}
	infos := structure(toks)
	out := make([]string, 0, len(lines))
	cur := 0
	for i := range lines {
		l := &lines[i]
		out = append(out, l.format(starts[i], infos, cur, toks))
		for j := l.first; j >= 0 && j < len(toks) && toks[j].Span.Start.Line-1 == i; j++ {
			if info, ok := infos[j]; ok {
				cur = info.after
			}
		}
	}
	for len(out) > 0 && out[len(out)-1] == "" {
		out = out[:len(out)-1]
	}
	if len(out) == 0 {
		return ""
	}
	return strings.Join(out, "\n") + "\n"
}

// format returns the output text of l. start reports whether l begins a logical
// line; cur is the nesting depth before l, used for comment-only lines.
func (l *line) format(start bool, infos map[int]logical, cur int, toks []lexer.Token) string {
	text := strings.TrimRight(l.render(0), " \t")
	if !start {
		return text // continuation lines keep their leading whitespace
	}
	content := strings.TrimLeft(text, " \t")
	if content == "" {
		return ""
	}
	info, ok := infos[l.first]
	if !ok {
		return strings.Repeat(indentUnit, cur) + content // full-line comment
	}
	if info.label > 0 {
		labelStart := byteIndex(l.text, toks[l.first].Span.Start.Col)
		if strings.TrimLeft(l.text[:labelStart], " \t") == "" {
			labelEnd := byteIndex(l.text, toks[l.first+info.label-1].Span.End.Col)
			label := l.text[labelStart:labelEnd]
			rest := strings.TrimLeft(strings.TrimRight(l.render(labelEnd), " \t"), " \t")
			switch {
			case rest == "":
				return label
			case rest[0] == ':':
				return label + rest
			default:
				return label + " " + rest
			}
		}
	}
	return strings.Repeat(indentUnit, info.level) + content
}

// render returns l.text[from:] with the edits that start at or after from applied.
func (l *line) render(from int) string {
	var b strings.Builder
	pos := from
	for _, e := range l.edits {
		if e.start < from {
			continue
		}
		b.WriteString(l.text[pos:e.start])
		b.WriteString(e.text)
		pos = e.end
	}
	b.WriteString(l.text[pos:])
	return b.String()
}

// byteIndex converts a 1-based UTF-16 column of text to a byte index. Like
// source.Pos, it counts invalid bytes as one unit each.
func byteIndex(text string, col int) int {
	units := 0
	for i, r := range text {
		if units >= col-1 {
			return i
		}
		if r >= 0x10000 {
			units += 2
		} else {
			units++
		}
	}
	return len(text)
}

// spelling returns the canonical text of token t, written as src, or "" to keep
// src (rule 4). Keywords take lexer.CanonicalSpelling, builtin names the registry
// spelling of the name or alias. Identifiers after '.' and names the file declares
// are user identifiers and stay as written, and so does "?" (PRINT).
func spelling(t lexer.Token, src string, prev lexer.Kind, declared map[string]bool) string {
	if t.Kind.IsKeyword() {
		if c, ok := lexer.CanonicalSpelling(t.Kind); ok && c != src && strings.EqualFold(c, src) {
			return c
		}
		return ""
	}
	if t.Kind != lexer.IDENT || prev == lexer.DOT || declared[strings.ToLower(t.Text)] {
		return ""
	}
	b := builtins.Lookup(src)
	if b == nil {
		return ""
	}
	if b.Name != src && strings.EqualFold(b.Name, src) {
		return b.Name
	}
	for _, a := range b.Aliases {
		if a != src && strings.EqualFold(a, src) {
			return a
		}
	}
	return ""
}

// structure walks the logical lines of toks. It returns, keyed by the index of
// each logical line's first token, the line's level, label length and the depth
// after it.
func structure(toks []lexer.Token) map[int]logical {
	infos := map[int]logical{}
	var n nesting
	first := -1
	for i, t := range toks {
		if t.Kind == lexer.NEWLINE || t.Kind == lexer.EOF {
			if first >= 0 {
				group := toks[first:i]
				level := n.line(group)
				infos[first] = logical{level: level, label: labelLen(group), after: len(n.stack)}
				first = -1
			}
			continue
		}
		if first < 0 {
			first = i
		}
	}
	return infos
}

// nesting tracks the open blocks while the logical lines are walked.
type nesting struct{ stack []int }

func (n *nesting) push(k int) { n.stack = append(n.stack, k) }

func (n *nesting) pop() {
	if len(n.stack) > 0 {
		n.stack = n.stack[:len(n.stack)-1]
	}
}

func (n *nesting) top() int {
	if len(n.stack) == 0 {
		return 0
	}
	return n.stack[len(n.stack)-1]
}

// line processes one logical line (tokens without NEWLINE and EOF) and returns
// the level of its first statement. Statements start at the line start and after
// ':'. A single-line If ends the scan, because P1 forbids block openers and
// closers inside it, except a block If whose Then ends the line.
func (n *nesting) line(ts []lexer.Token) int {
	level := -1
	set := func(l int) {
		if level < 0 {
			level = max(l, 0)
		}
	}
	start := true
	for i := labelLen(ts); i < len(ts); i++ {
		k := ts[i].Kind
		if k == lexer.COLON {
			start = true
			continue
		}
		if !start {
			continue
		}
		start = false
		switch k {
		case lexer.IF:
			set(len(n.stack))
			if ts[len(ts)-1].Kind == lexer.THEN {
				n.push(bIf)
			}
			return level
		case lexer.ELSEIF:
			set(len(n.stack) - 1)
			return level
		case lexer.ELSE:
			set(len(n.stack) - 1)
		case lexer.SELECT:
			set(len(n.stack))
			n.push(bSelect)
		case lexer.CASE:
			if n.top() == bCase {
				n.pop()
			}
			set(len(n.stack))
			n.push(bCase)
		case lexer.FOR, lexer.DO, lexer.WHILE, lexer.SUB, lexer.FUNCTION, lexer.TYPE:
			set(len(n.stack))
			n.push(bBlock)
		case lexer.NEXT, lexer.LOOP, lexer.WEND:
			n.pop()
			set(len(n.stack))
		case lexer.END:
			if i+1 < len(ts) && closedByEnd(ts[i+1].Kind) {
				if ts[i+1].Kind == lexer.SELECT && n.top() == bCase {
					n.pop()
				}
				n.pop()
				i++
			}
			set(len(n.stack))
		default:
			set(len(n.stack))
		}
	}
	set(len(n.stack))
	return level
}

// closedByEnd reports the block keywords that follow End in a closer.
func closedByEnd(k lexer.Kind) bool {
	switch k {
	case lexer.IF, lexer.SELECT, lexer.SUB, lexer.FUNCTION, lexer.TYPE:
		return true
	}
	return false
}

// labelLen is the number of label tokens that start a logical line (the parser's
// rules): 1 for a line number, 2 for "Name:" alone on its line, else 0.
func labelLen(ts []lexer.Token) int {
	switch {
	case len(ts) > 0 && ts[0].Kind == lexer.INT:
		return 1
	case len(ts) == 2 && ts[0].Kind == lexer.IDENT && ts[0].Suffix == 0 && ts[1].Kind == lexer.COLON:
		return 2
	}
	return 0
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/lexer/ ./internal/wasbas/format/ -count=1
go vet ./internal/wasbas/lexer/ ./internal/wasbas/format/
gofmt -l internal/wasbas/lexer internal/wasbas/format
```
Expected: `ok  	aurago/internal/wasbas/lexer` and `ok  	aurago/internal/wasbas/format`. vet and gofmt print nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): canonical keyword spellings and format indentation and case" -- internal/wasbas/lexer/spelling.go internal/wasbas/lexer/spelling_test.go internal/wasbas/format/format.go internal/wasbas/format/layout.go internal/wasbas/format/format_test.go
```

---

### Task A6: `format` safety check, refusal and idempotence

**Files:**
- Create: `internal/wasbas/format/safety.go`
- Modify: `internal/wasbas/format/format.go` (`finish`)
- Test: `internal/wasbas/format/safety_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/format/safety_test.go`
```go
package format

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/source"
)

func TestRefusesSyntaxErrors(t *testing.T) {
	in := "for i = 1 to\r\n  print i\r\n"
	r := Source("bad.bas", in)
	if r.OK || r.Changed || r.Text != in || r.FileSet == nil {
		t.Fatalf("want a refusal with the input text, got OK=%v Changed=%v Text=%q", r.OK, r.Changed, r.Text)
	}
	if len(r.Diagnostics) == 0 {
		t.Fatal("want the parser diagnostics")
	}
	for _, d := range r.Diagnostics {
		if !strings.HasPrefix(string(d.Code), "WB1") {
			t.Errorf("unexpected diagnostic %s: %s", d.Code, d.Message)
		}
	}
}

func TestSafetyCheckFailure(t *testing.T) {
	fs := source.NewFileSet()
	r := finish("t.bas", "Print 1\r\n", "Print 1\n", "Print 2\n", fs)
	if r.OK || r.Changed || r.Text != "Print 1\r\n" || r.FileSet != fs {
		t.Fatalf("want a refusal with the input text, got %+v", r)
	}
	if len(r.Diagnostics) != 1 || r.Diagnostics[0].Code != "WB9001" || r.Diagnostics[0].Args["detail"] != "format safety check" {
		t.Fatalf("want one WB9001 format safety check, got %v", r.Diagnostics)
	}
}

func TestSameTokens(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"dim x as integer\n", "Dim X As Integer\n", true},
		{"print chr$(65)\n", "    Print Chr$(65)\n\n", true},
		{"Print \"a\"\n", "Print \"A\"\n", false},
		{"Print 1\n", "Print 1 + 0\n", false},
		{"x = 1\n", "x% = 1\n", false},
		{"? 1\n", "Print 1\n", false},
		{"Print 1\n", "Print \"1\n", false},
	}
	for _, c := range cases {
		if got := sameTokens("t.bas", c.a, c.b); got != c.want {
			t.Errorf("sameTokens(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

// TestFormatCorpus formats every P1 conformance and sema program. A program that
// parses must format without a safety-check failure, and the result must be
// stable. Two programs already in the house style must come out unchanged.
func TestFormatCorpus(t *testing.T) {
	var files []string
	for _, dir := range []string{"../testdata/conformance", "../testdata/sema"} {
		m, err := filepath.Glob(filepath.Join(dir, "*.bas"))
		if err != nil || len(m) == 0 {
			t.Fatalf("no programs in %s (%v)", dir, err)
		}
		files = append(files, m...)
	}
	formatted := 0
	for _, name := range files {
		data, err := os.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		base := filepath.Base(name)
		r := Source(base, string(data))
		if !r.OK {
			for _, d := range r.Diagnostics {
				if d.Code == "WB9001" {
					t.Errorf("%s: safety check failed", base)
				}
			}
			continue
		}
		formatted++
		again := Source(base, r.Text)
		if !again.OK || again.Changed || again.Text != r.Text {
			t.Errorf("%s: not idempotent:\n--- first\n%s--- second\n%s", base, r.Text, again.Text)
		}
	}
	if formatted < 150 {
		t.Errorf("only %d programs formatted, want at least 150", formatted)
	}
	for _, name := range []string{"ctl_if_nested.bas", "ctl_goto_lineno.bas"} {
		data, err := os.ReadFile(filepath.Join("../testdata/conformance", name))
		if err != nil {
			t.Fatal(err)
		}
		if r := Source(name, string(data)); !r.OK || r.Changed {
			t.Errorf("%s: want unchanged, got OK=%v Changed=%v\n%s", name, r.OK, r.Changed, r.Text)
		}
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/format/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/format [build failed]` with `undefined: sameTokens`.

- [ ] **Step 3: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "finish" --direction upstream --repo .
```
Expected: the only caller is `Source` in `internal/wasbas/format`. Report the risk. On HIGH or CRITICAL, stop and report. `finish` is a common name, so read only the `internal/wasbas/format` entry.

- [ ] **Step 4: Implement the safety check**

File: `internal/wasbas/format/safety.go`
```go
package format

import (
	"strings"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// sameTokens re-lexes out and compares its tokens with those of norm (rule 6).
// Kinds, suffixes and texts must match, with keywords and identifiers compared
// case-insensitively. NEWLINE tokens are ignored. Lexer errors in out fail.
func sameTokens(path, norm, out string) bool {
	a, _ := lexer.Tokenize(source.NewFileSet().Add(path, norm))
	b, bd := lexer.Tokenize(source.NewFileSet().Add(path, out))
	if diag.HasErrors(bd) {
		return false
	}
	a, b = withoutNewlines(a), withoutNewlines(b)
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		x, y := a[i], b[i]
		if x.Kind != y.Kind || x.Suffix != y.Suffix {
			return false
		}
		if x.Kind == lexer.IDENT || x.Kind.IsKeyword() {
			if strings.ToLower(x.Text) != strings.ToLower(y.Text) {
				return false
			}
		} else if x.Text != y.Text {
			return false
		}
	}
	return true
}

// withoutNewlines drops the NEWLINE tokens of ts (in place).
func withoutNewlines(ts []lexer.Token) []lexer.Token {
	out := ts[:0]
	for _, t := range ts {
		if t.Kind != lexer.NEWLINE {
			out = append(out, t)
		}
	}
	return out
}
```

Edit: `internal/wasbas/format/format.go`
Old:
```go
// finish builds the result for the formatted text out.
func finish(path, text, norm, out string, fs *source.FileSet) Result {
	return Result{Text: out, Changed: out != norm, OK: true, FileSet: fs}
}
```
New:
```go
// finish runs the safety check (rule 6) on the formatted text out. On a mismatch
// the result keeps the input text and carries one WB9001.
func finish(path, text, norm, out string, fs *source.FileSet) Result {
	if !sameTokens(path, norm, out) {
		return Result{Text: text, FileSet: fs, Diagnostics: []diag.Diagnostic{diag.New("WB9001", source.Span{}, "detail", "format safety check")}}
	}
	return Result{Text: out, Changed: out != norm, OK: true, FileSet: fs}
}
```

Edit: `internal/wasbas/format/format.go`
Old:
```go
// newline. It refuses input with syntax errors.
package format
```
New:
```go
// newline. It refuses input with syntax errors and re-lexes its own output.
package format
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/format/ -count=1 -v -run '(?i)(Refuses|Safety|SameTokens|Corpus)'
go test ./internal/wasbas/format/ -count=1
go vet ./internal/wasbas/format/
gofmt -l internal/wasbas/format
```
Expected:
- The first command shows `--- PASS` for `TestRefusesSyntaxErrors`, `TestSafetyCheckFailure`, `TestSameTokens` and `TestFormatCorpus`. The corpus covers at least 150 programs, and none fails the safety check.
- The second command prints `ok  	aurago/internal/wasbas/format`.
- vet and gofmt print nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): format safety check, refusal and idempotence corpus" -- internal/wasbas/format/format.go internal/wasbas/format/safety.go internal/wasbas/format/safety_test.go
```

### Task A7: `reference.JSON` with builtins, keywords and topics

**Files:**
- Create: `internal/wasbas/reference/reference.go`
- Create: `internal/wasbas/reference/topics.go`
- Test: `internal/wasbas/reference/reference_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/reference/reference_test.go`
```go
package reference

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/format"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/types"
)

// decode parses a reference document.
func decode(t *testing.T, body []byte) document {
	t.Helper()
	var d document
	if err := json.Unmarshal(body, &d); err != nil {
		t.Fatalf("decode: %v", err)
	}
	return d
}

// noNulls reports every JSON null below path.
func noNulls(t *testing.T, path string, v any) {
	t.Helper()
	switch v := v.(type) {
	case nil:
		t.Errorf("null at %s", path)
	case map[string]any:
		for k, x := range v {
			noNulls(t, path+"."+k, x)
		}
	case []any:
		for i, x := range v {
			noNulls(t, fmt.Sprintf("%s[%d]", path, i), x)
		}
	}
}

func TestDocumentShape(t *testing.T) {
	body, _ := JSON("en")
	for _, want := range []string{
		`{"version":1,"lang":"en","keywords":["And","AndAlso","As",`,
		`],"types":["Boolean","Double","Integer","Long","Single","String"],"builtins":[{"name":"Len","aliases":[],"kind":"function","category":"string","doc":"Returns the number of UTF-16 code units in s.","example":"","suspends":false,"signatures":[{"label":"Len(s As String) As Integer","params":[{"name":"s","type":"String","optional":false,"default":""}],"returns":"Integer"}]},{"name":"Mid","aliases":["Mid$"],`,
		`],"topics":[{"id":"program","title":"Program structure","keywords":["Print",`,
	} {
		if !bytes.Contains(body, []byte(want)) {
			t.Errorf("document lacks %s", want)
		}
	}
	if !bytes.HasPrefix(body, []byte(`{"version":1,`)) || !bytes.HasSuffix(body, []byte(`}]}`)) {
		t.Error("document is not one object that ends with the topic list")
	}
	var generic any
	if err := json.Unmarshal(body, &generic); err != nil {
		t.Fatal(err)
	}
	noNulls(t, "$", generic)
	d := decode(t, body)
	if strings.Join(d.Keywords, " ") != strings.Join(lexer.Keywords(), " ") {
		t.Errorf("keywords = %v", d.Keywords)
	}
	for _, name := range d.Types {
		if p := types.Primitive(name); p == nil || p.String() != name {
			t.Errorf("type %q is not a canonical primitive", name)
		}
	}
	if len(d.Builtins) != len(builtins.All) {
		t.Fatalf("%d builtins, the registry has %d", len(d.Builtins), len(builtins.All))
	}
	for i, b := range builtins.All {
		if d.Builtins[i].Name != b.Name {
			t.Errorf("builtin %d = %s, want %s (registry order)", i, d.Builtins[i].Name, b.Name)
		}
	}
}

func TestBuiltinSignatures(t *testing.T) {
	body, _ := JSON("en")
	byName := map[string]builtin{}
	for _, b := range decode(t, body).Builtins {
		byName[b.Name] = b
	}
	cases := []struct {
		name   string
		labels []string
	}{
		{"Mid", []string{"Mid(s As String, start As Integer) As String", "Mid(s As String, start As Integer, length As Integer) As String"}},
		{"Rnd", []string{"Rnd As Double", "Rnd(x As Double) As Double"}},
		{"Sleep", []string{"Sleep ms As Integer = -1"}},
		{"Cls", []string{"Cls"}},
		{"Locate", []string{"Locate row As Integer = -1, col As Integer = -1"}},
		{"LBound", []string{"LBound(a(), dimension As Integer = 1) As Integer"}},
		{"CRLF", []string{"CRLF As String"}},
		{"Print", nil},
	}
	for _, c := range cases {
		var got []string
		for _, s := range byName[c.name].Signatures {
			got = append(got, s.Label)
		}
		if strings.Join(got, " | ") != strings.Join(c.labels, " | ") {
			t.Fatalf("%s labels = %q, want %q", c.name, got, c.labels)
		}
	}
	if p := byName["Print"]; p.Kind != "statement" || len(p.Aliases) != 1 || p.Aliases[0] != "?" || p.Signatures == nil {
		t.Errorf("Print = %+v", p)
	}
	sleep := byName["Sleep"]
	if sleep.Kind != "sub" || !sleep.Suspends || sleep.Signatures[0].Returns != "" || sleep.Signatures[0].Params[0] != (param{Name: "ms", Type: "Integer", Optional: true, Default: "-1"}) {
		t.Errorf("Sleep = %+v", sleep)
	}
	mid := byName["Mid"]
	if mid.Kind != "function" || mid.Signatures[1].Returns != "String" || mid.Signatures[1].Params[2] != (param{Name: "length", Type: "Integer"}) {
		t.Errorf("Mid = %+v", mid)
	}
	if a := byName["LBound"].Signatures[0].Params[0]; a != (param{Name: "a", Type: "Array"}) {
		t.Errorf("LBound array parameter = %+v", a)
	}
	crlf := byName["CRLF"]
	if crlf.Kind != "const" || crlf.Category != "constant" || crlf.Signatures[0].Returns != "String" || len(crlf.Signatures[0].Params) != 0 {
		t.Errorf("CRLF = %+v", crlf)
	}
}

func TestGermanDocFallback(t *testing.T) {
	list := []*builtins.Builtin{
		{Name: "Twin", Kind: builtins.FuncKind, Category: "test", DocEN: "english", DocDE: "deutsch", Overloads: []builtins.Overload{{Result: types.TInteger}}},
		{Name: "Solo", Kind: builtins.SubKind, Category: "test", DocEN: "only english"},
	}
	de := decode(t, build("de", list).body)
	en := decode(t, build("en", list).body)
	if de.Lang != "de" || de.Builtins[0].Doc != "deutsch" || de.Builtins[1].Doc != "only english" {
		t.Errorf("de builtins = %+v", de.Builtins)
	}
	if en.Lang != "en" || en.Builtins[0].Doc != "english" {
		t.Errorf("en builtins = %+v", en.Builtins)
	}
	if got := de.Builtins[0]; got.Aliases == nil || len(got.Signatures) != 1 || got.Signatures[0].Label != "Twin As Integer" || got.Signatures[0].Params == nil {
		t.Errorf("Twin = %+v", got)
	}
	if got := de.Builtins[1].Signatures; got == nil || len(got) != 0 {
		t.Errorf("Solo signatures = %#v, want an empty list", got)
	}
}

func TestJSONPerLanguageAndETag(t *testing.T) {
	en, enTag := JSON("en")
	de, deTag := JSON("de")
	fr, frTag := JSON("fr")
	re := regexp.MustCompile(`^"wbref-[0-9a-f]{16}"$`)
	for _, tag := range []string{enTag, deTag} {
		if !re.MatchString(tag) {
			t.Errorf("etag %s", tag)
		}
	}
	sum := sha256.Sum256(en)
	if enTag != `"wbref-`+hex.EncodeToString(sum[:])[:16]+`"` {
		t.Errorf("etag %s does not hash the body", enTag)
	}
	if !bytes.Equal(fr, en) || frTag != enTag {
		t.Error("an unknown language must give the English document")
	}
	if enTag == deTag || decode(t, de).Lang != "de" {
		t.Errorf("de document: tag %s, en tag %s", deTag, enTag)
	}
	if again, tag := JSON("de"); &again[0] != &de[0] || tag != deTag {
		t.Error("the document must be built once per language")
	}
}

func TestTopics(t *testing.T) {
	want := []string{"program", "comments", "types", "dim", "const", "arrays", "type-blocks", "operators", "strings", "if", "select", "for", "do", "while", "exit-continue", "goto", "procedures", "data"}
	if len(topics) != len(want) {
		t.Fatalf("%d topics, want %d", len(topics), len(want))
	}
	for i, tp := range topics {
		if tp.ID != want[i] {
			t.Errorf("topic %d = %q, want %q", i, tp.ID, want[i])
		}
		if tp.Title == "" || len(tp.Keywords) == 0 || tp.Body == "" || !strings.HasSuffix(tp.Example, "\n") {
			t.Errorf("%s: incomplete topic", tp.ID)
		}
		if n := utf8.RuneCountInString(tp.Body); n > 1200 {
			t.Errorf("%s: body has %d characters, limit 1200", tp.ID, n)
		}
		if strings.ContainsAny(tp.Body+tp.Example, "\r\t") {
			t.Errorf("%s: CR or tab in the text", tp.ID)
		}
	}
}

// TestTopicExamplesRun compiles every topic example without any diagnostic, runs
// it to the end in the interpreter and checks that the formatter keeps it as is.
func TestTopicExamplesRun(t *testing.T) {
	ctx := context.Background()
	for _, tp := range topics {
		t.Run(tp.ID, func(t *testing.T) {
			res := compiler.IR(ctx, project.Single("main.bas", tp.Example), ir.L1, ir.ProfileNone)
			for _, d := range res.Diagnostics {
				t.Errorf("%d:%d %s %s", d.Span.Start.Line, d.Span.Start.Col, d.Code, d.Message)
			}
			if res.Module == nil {
				t.Fatal("no module")
			}
			r := interp.Run(ctx, res.Module, interp.Options{})
			if r.Stop != interp.StopDone || r.Stdout == "" {
				t.Errorf("stop %s, stdout %q, error %+v, internal %s", r.Stop, r.Stdout, r.Error, r.Internal)
			}
			if f := format.Source("main.bas", tp.Example); !f.OK || f.Changed {
				t.Errorf("not in the formatter's style (OK %v):\n%s", f.OK, f.Text)
			}
		})
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/reference/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/reference [build failed]` with `undefined: document`, `undefined: JSON`, `undefined: build` and `undefined: topics`.

- [ ] **Step 3: Implement the document and the topics**

File: `internal/wasbas/reference/reference.go`
```go
// Package reference serves the WasBas language reference (Part 0 section 4.4):
// the keywords, the basic types, every registry builtin and the hand-written
// topics (topics.go) as one JSON document per language, plus a ranked search
// (search.go).
package reference

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"sync"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/lexer"
)

// version is the format version of the reference document.
const version = 1

// basicTypes lists the P1 types in document order.
var basicTypes = []string{"Boolean", "Double", "Integer", "Long", "Single", "String"}

// document is the reference document. Field order is the key order.
type document struct {
	Version  int       `json:"version"`
	Lang     string    `json:"lang"`
	Keywords []string  `json:"keywords"`
	Types    []string  `json:"types"`
	Builtins []builtin `json:"builtins"`
	Topics   []topic   `json:"topics"`
}

// builtin describes one registry entry.
type builtin struct {
	Name       string      `json:"name"`
	Aliases    []string    `json:"aliases"`
	Kind       string      `json:"kind"`
	Category   string      `json:"category"`
	Doc        string      `json:"doc"`
	Example    string      `json:"example"`
	Suspends   bool        `json:"suspends"`
	Signatures []signature `json:"signatures"`
}

// signature is one overload. Returns is "" for subs.
type signature struct {
	Label   string  `json:"label"`
	Params  []param `json:"params"`
	Returns string  `json:"returns"`
}

// param is one parameter. Type is "Array" for an any-array parameter; Default is
// the constant text of an optional parameter's default, or "".
type param struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Optional bool   `json:"optional"`
	Default  string `json:"default"`
}

// built is one encoded document.
type built struct {
	body []byte
	etag string
}

var (
	enOnce, deOnce sync.Once
	enDoc, deDoc   built
)

// JSON returns the reference document for lang ("en" or "de"; anything else is
// "en") and its ETag: "wbref-" plus the first 16 hex digits of the SHA-256 of the
// body, in double quotes. Each document is built once; callers must not modify
// body.
func JSON(lang string) (body []byte, etag string) {
	if lang == "de" {
		deOnce.Do(func() { deDoc = build("de", builtins.All) })
		return deDoc.body, deDoc.etag
	}
	enOnce.Do(func() { enDoc = build("en", builtins.All) })
	return enDoc.body, enDoc.etag
}

// build encodes the document for lang with the builtins of list.
func build(lang string, list []*builtins.Builtin) built {
	doc := document{Version: version, Lang: lang, Keywords: lexer.Keywords(), Types: basicTypes, Builtins: make([]builtin, 0, len(list)), Topics: topics}
	for _, b := range list {
		doc.Builtins = append(doc.Builtins, describe(b, lang))
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(doc); err != nil {
		panic("reference: " + err.Error()) // only strings, bools, ints and slices
	}
	body := bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
	sum := sha256.Sum256(body)
	return built{body: body, etag: `"wbref-` + hex.EncodeToString(sum[:8]) + `"`}
}

// describe converts one builtin. For "de" the doc is DocDE when it is set.
func describe(b *builtins.Builtin, lang string) builtin {
	out := builtin{
		Name:       b.Name,
		Aliases:    append([]string{}, b.Aliases...),
		Kind:       kindName(b.Kind),
		Category:   b.Category,
		Doc:        b.DocEN,
		Example:    b.Example,
		Suspends:   b.Suspends,
		Signatures: signatures(b),
	}
	if lang == "de" && b.DocDE != "" {
		out.Doc = b.DocDE
	}
	return out
}

// kindName maps a builtin kind to its document name.
func kindName(k builtins.Kind) string {
	switch k {
	case builtins.FuncKind:
		return "function"
	case builtins.SubKind:
		return "sub"
	case builtins.ConstKind:
		return "const"
	}
	return "statement"
}

// signatures lists the signatures of b (Part 0 section 4.7): one per overload
// for functions and subs, one "Name As T" for a constant, none for a statement.
// The result is never nil.
func signatures(b *builtins.Builtin) []signature {
	out := []signature{}
	switch b.Kind {
	case builtins.SpecialKind:
		return out
	case builtins.ConstKind:
		t := "String"
		if b.Const != nil && b.Const.Type != nil {
			t = b.Const.Type.String()
		}
		return append(out, signature{Label: b.Name + " As " + t, Params: []param{}, Returns: t})
	}
	for _, o := range b.Overloads {
		out = append(out, overloadSignature(b, o))
	}
	return out
}

// overloadSignature builds the signature of one function or sub overload:
// "Name(p As T, ...) As R", "Name As R" without parameters, or "Name p As T, ..."
// for a sub. An optional parameter is "p As T = d", an any-array parameter "a()".
func overloadSignature(b *builtins.Builtin, o builtins.Overload) signature {
	s := signature{Params: make([]param, 0, len(o.Params))}
	parts := make([]string, 0, len(o.Params))
	for _, p := range o.Params {
		jp := param{Name: p.Name, Type: "Array", Optional: p.Optional}
		text := p.Name + "()"
		if !p.AnyArray && p.Type != nil {
			jp.Type = p.Type.String()
			text = p.Name + " As " + jp.Type
		}
		if p.Optional && p.Default != nil {
			jp.Default = p.Default.String()
			text += " = " + jp.Default
		}
		s.Params = append(s.Params, jp)
		parts = append(parts, text)
	}
	list := strings.Join(parts, ", ")
	if b.Kind == builtins.SubKind {
		s.Label = strings.TrimSpace(b.Name + " " + list)
		return s
	}
	if o.Result != nil {
		s.Returns = o.Result.String()
	}
	if len(parts) == 0 {
		s.Label = b.Name + " As " + s.Returns
	} else {
		s.Label = b.Name + "(" + list + ") As " + s.Returns
	}
	return s
}
```

File: `internal/wasbas/reference/topics.go`
```go
package reference

// topic is one hand-written reference topic (Part 0 section 4.4). Topics are
// English in every language (P2-22). Body is plain text with "\n" between
// paragraphs; Example is a runnable P1 program in the formatter's style.
type topic struct {
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Keywords []string `json:"keywords"`
	Body     string   `json:"body"`
	Example  string   `json:"example"`
}

// topics lists the topics in reference order.
var topics = []topic{
	{
		ID:       "program",
		Title:    "Program structure",
		Keywords: []string{"Print", "End", "Option Explicit", ":", "_"},
		Body: "A WasBas program is one .bas file. It runs from the first statement to the last; there is no Main procedure. Sub and Function blocks can stand anywhere in the file and run only when they are called.\n" +
			"Each line holds one statement. A colon (:) puts several statements on one line, and a space plus underscore ( _) at the end of a line continues the statement on the next line.\n" +
			"Option Explicit is on by default, so every variable needs a Dim before it is used; Option Explicit Off allows undeclared Double variables. Names and keywords are not case-sensitive.\n" +
			"Print writes to the console: ; joins items, a comma moves to the next print zone, and a trailing ; keeps the cursor on the line. A number prints with a leading space, or with its minus sign. End stops the program early; End 3 stops it with exit code 3.",
		Example: `' A program runs from the first line to the last.
Dim name As String = "World"
Dim total As Integer
total = 1 + 2 + _
    3
Print "Hello, "; name; "!": Print "Total:"; total
`,
	},
	{
		ID:       "comments",
		Title:    "Comments",
		Keywords: []string{"'", "REM", "/'", "'/"},
		Body: "An apostrophe (') or REM starts a comment that runs to the end of the line. An apostrophe comment can also follow a statement on the same line.\n" +
			"A block comment starts with /' and ends with '/. It can span several lines.\n" +
			"The compiler ignores comments, and the formatter keeps them as written.",
		Example: `' A comment runs to the end of the line.
REM So does a line that starts with REM.
/' A block comment
   can span several lines. '/
Dim n As Integer = 3 ' a comment after a statement
Print "n ="; n
`,
	},
	{
		ID:       "types",
		Title:    "Data types",
		Keywords: []string{"Integer", "Long", "Single", "Double", "Boolean", "String"},
		Body: "WasBas has six basic types:\n" +
			"Integer: 32-bit whole numbers.\n" +
			"Long: 64-bit whole numbers.\n" +
			"Single: 32-bit floating point.\n" +
			"Double: 64-bit floating point.\n" +
			"Boolean: True or False.\n" +
			"String: text made of UTF-16 code units.\n" +
			"A whole-number literal is an Integer when it fits, otherwise a Long; a literal with a decimal point is a Double. Arithmetic uses the wider operand type (Integer < Long < Single < Double).\n" +
			"Storing a floating-point value in a whole-number variable rounds half to even, and the compiler warns when that happens implicitly. CInt, CLng, CSng and CDbl convert on purpose; CInt and CLng raise runtime error 6 (Overflow) when the value does not fit.\n" +
			"New variables start as 0, False or the empty string.",
		Example: `Dim count As Integer = 42
Dim big As Long = 3000000000
Dim ratio As Single = 0.5
Dim pi As Double = 3.14159
Dim ready As Boolean = True
Dim label As String = "types"
Print count; big; ratio; pi
Print ready; " "; label
Print CInt(2.5); CInt(3.5); CDbl(count) / 8
`,
	},
	{
		ID:       "dim",
		Title:    "Variables and Dim",
		Keywords: []string{"Dim", "As", "Shared", "Static"},
		Body: "Dim declares a variable: Dim count As Integer. Dim a, b As Integer gives both names the type Integer; Dim c As Double, t As String declares two types at once.\n" +
			"An initializer sets the start value: Dim n As Integer = 5. Without As, the type comes from the initializer, so Dim s = \"text\" is a String.\n" +
			"A Dim at the top level, outside any block, declares a global that every Sub and Function can use; Dim Shared means the same. A Dim inside a procedure or a block (If, For, Do, While, Select) is local to it and is reset each time the Dim runs. A local may hide a global, but not another local.\n" +
			"Static inside a procedure declares a local that keeps its value between calls; its initializer must be a constant.",
		Example: `Dim a, b As Integer
Dim c As Double, t As String
Dim n As Integer = 5
Dim s = "inferred String"
a = 7
b = 2
c = a / b
t = "c ="
Print a; b; n
Print t; c
Print s
If n > 0 Then
    Dim inner As Integer = n * 10
    Print "block local:"; inner
End If
`,
	},
	{
		ID:       "const",
		Title:    "Constants",
		Keywords: []string{"Const", "True", "False", "CRLF", "LF", "TAB", "QUOTE"},
		Body: "Const gives a name to a value that never changes: Const Limit = 100. The type comes from the value, or is given with As: Const Half As Double = 0.5.\n" +
			"The value must be known when compiling: literals, other constants and operators on them, as in Const Twice = Limit * 2. Assigning to a constant is a compile error.\n" +
			"True and False are the Boolean constants. The builtin string constants are CRLF (carriage return plus line feed), LF (line feed), TAB and QUOTE (a double quote).",
		Example: `Const Limit = 100
Const Half As Double = 0.5
Const Twice = Limit * 2
Const Greeting = "hi"
Print Limit; Twice; Half
Print QUOTE & Greeting & QUOTE; " has"; Len(Greeting); " letters"
Print True; " and "; False
`,
	},
	{
		ID:       "arrays",
		Title:    "Arrays",
		Keywords: []string{"ReDim", "Preserve", "Erase", "LBound", "UBound", "To"},
		Body: "Dim a(5) As Integer declares a fixed array with the indexes 0 to 5. A lower bound can be given: Dim b(1 To 3) As String. Bounds may be computed at run time. Dim m(2, 3) As Double has two dimensions.\n" +
			"Dim d() As String declares a dynamic array. It stays empty (UBound -1) until ReDim d(1 To 10) allocates it. ReDim clears the elements; ReDim Preserve keeps the ones in the common index range. Erase empties a dynamic array and clears a fixed one.\n" +
			"LBound(a) and UBound(a) return the bounds; UBound(m, 2) asks for the second dimension. An index outside the bounds raises runtime error 9 (Subscript out of range).\n" +
			"Arrays are passed to procedures by reference: Sub Fill(a() As Integer).",
		Example: `Dim squares(1 To 5) As Integer
Dim grid(2, 3) As Integer
Dim names() As String
Dim i As Integer
For i = 1 To 5
    squares(i) = i * i
Next
Print squares(1); squares(5); LBound(squares); UBound(squares)
grid(2, 3) = 23
Print grid(2, 3); UBound(grid, 2)
Print UBound(names)
ReDim names(1)
names(0) = "Ada"
names(1) = "Linus"
ReDim Preserve names(2)
names(2) = "Grace"
For i = 0 To UBound(names)
    Print names(i); " ";
Next
Print
`,
	},
	{
		ID:       "type-blocks",
		Title:    "TYPE records",
		Keywords: []string{"Type", "End Type"},
		Body: "Type ... End Type defines a record with named fields. A field can be a basic type, another TYPE or a fixed array.\n" +
			"Dim p As Point creates a record value, and a dot reaches a field: p.x = 3. Arrays of records work too: pts(i).y = 0.\n" +
			"Assigning one record variable to another copies every field, nested records and array fields included, so the two stay independent.\n" +
			"A record passed ByRef lets the procedure change the caller's value; ByVal works on a copy.",
		Example: `Type Point
    x As Integer
    y As Integer
End Type
Type Box
    topLeft As Point
    size As Point
    label As String
End Type
Sub Grow(ByRef b As Box, amount As Integer)
    b.size.x += amount
    b.size.y += amount
End Sub
Dim a As Box
Dim c As Box
a.topLeft.x = 1
a.size.x = 4
a.size.y = 2
a.label = "first"
c = a
c.label = "copy"
Grow c, 10
Print a.label; a.size.x; a.size.y
Print c.label; c.size.x; c.size.y; c.topLeft.x
`,
	},
	{
		ID:       "operators",
		Title:    "Operators",
		Keywords: []string{"Mod", "And", "Or", "Not", "Xor", "Eqv", "Imp", "AndAlso", "OrElse", "&", "^", "\x5c"},
		Body: "Arithmetic: + - * / \x5c Mod ^. The / operator always divides in floating point (Single when both sides are Single, otherwise Double). \x5c is integer division and Mod the remainder; both truncate toward zero. ^ raises to a power.\n" +
			"Comparison: = <> < > <= >= give a Boolean. Strings compare by UTF-16 code unit, so \"B\" < \"a\".\n" +
			"Logic: Not, And, Or, Xor, Eqv and Imp work on Booleans, and bit by bit on whole numbers. AndAlso and OrElse short-circuit: the right side runs only when it matters.\n" +
			"& joins strings; numbers are converted with Str first.\n" +
			"Compound assignment updates a variable in place: += -= *= /= \x5c= ^= &=.\n" +
			"Precedence, tightest first: ^, unary minus, * and /, \x5c, Mod, + and -, &, comparisons, Not, And and AndAlso, Or and OrElse, Xor, Eqv, Imp. Parentheses group explicitly.",
		Example: "Dim a As Integer = 17\n" +
			"Dim b As Integer = 5\n" +
			"Dim s As String = \"Was\"\n" +
			"Print a + b; a - b; a * b; a / b\n" +
			"Print a \x5c b; a Mod b; b ^ 2\n" +
			"Print \"a > b: \"; a > b; \", a = b: \"; a = b\n" +
			"Print \"both: \"; a > 10 AndAlso b < 10\n" +
			"s &= \"Bas\" & \"!\"\n" +
			"a += 1\n" +
			"Print s; a\n",
	},
	{
		ID:       "strings",
		Title:    "Strings",
		Keywords: []string{"Len", "Left", "Right", "Mid", "InStr", "UCase", "LCase", "Trim", "Replace", "Str", "Val", "Chr", "Asc", "$"},
		Body: "A String holds text as UTF-16 code units. A literal is written in double quotes, and two double quotes inside stand for one: \"say \"\"hi\"\"\". The constant QUOTE holds the same character.\n" +
			"& joins strings and converts numbers with Str, which writes no leading space.\n" +
			"Positions count from 1. Len(s) is the length. Left(s, n), Right(s, n) and Mid(s, start[, length]) cut out parts; InStr([start,] s, find) finds text and returns 0 when it is missing. UCase and LCase change the letter case; Trim, LTrim and RTrim remove spaces; Replace(s, find, replacement) replaces every match.\n" +
			"Str(x) turns a number into text, and Val(s) reads the number at the start of s. Chr(code) and Asc(s) convert between a character and its code. String(n, code) and Space(n) repeat characters.\n" +
			"Functions that return a String also accept a $ suffix, as in Left$(s, 2). Comparison is case-sensitive.",
		Example: `Dim s As String = "Hello, World"
Print Len(s)
Print Left(s, 5); "|"; Mid(s, 8, 3); "|"; Right$(s, 3)
Print UCase(s); " "; LCase(s)
Print InStr(s, "World"); InStr(s, "xyz")
Print Replace(s, "World", "WasBas")
Print "[" & Trim("  padded  ") & "]"
Print "n=" & Str(42); Val("2.5") * 2
Print Chr(65); Asc("B"); " "; String(3, 42); " say ""hi"""
`,
	},
	{
		ID:       "if",
		Title:    "If ... Then ... Else",
		Keywords: []string{"If", "Then", "Else", "ElseIf", "End If"},
		Body: "Block form:\n" +
			"If condition Then\n    statements\nElseIf condition Then\n    statements\nElse\n    statements\nEnd If\n" +
			"ElseIf and Else are optional, and only the first branch whose condition is true runs.\n" +
			"Single-line form: If x > 3 Then Print \"big\" Else Print \"small\". Everything after Then on that line belongs to the If; colons join several statements.\n" +
			"A condition is a Boolean or a number, where 0 is False and anything else is True. AndAlso and OrElse combine conditions and skip the right side when the left side already decides.",
		Example: `Dim n As Integer
For n = 1 To 4
    If n = 1 Then
        Print "one"
    ElseIf n = 2 Then
        Print "two"
    Else
        Print "many:"; n
    End If
    If n Mod 2 = 0 Then Print "  even" Else Print "  odd"
Next
`,
	},
	{
		ID:       "select",
		Title:    "Select Case",
		Keywords: []string{"Select", "Case", "Is", "Case Else", "End Select"},
		Body: "Select Case compares one value with a list of cases and runs the first case that matches:\n" +
			"Select Case score\n    Case 100\n    Case 70 To 99\n    Case Is >= 50, 42\n    Case Else\nEnd Select\n" +
			"A case may list several values separated by commas, a range with To, or a comparison with Is. Case Else runs when no case matched. Numbers and strings both work; strings compare by code unit.\n" +
			"Exit Select leaves the block early.",
		Example: `Dim score As Integer
For score = 40 To 100 Step 30
    Select Case score
        Case 100
            Print score; " perfect"
        Case 70 To 99
            Print score; " good"
        Case Is >= 50
            Print score; " pass"
        Case Else
            Print score; " try again"
    End Select
Next
Dim word As String = "kiwi"
Select Case word
    Case "apple", "pear"
        Print "pome fruit"
    Case Else
        Print "other fruit: "; word
End Select
`,
	},
	{
		ID:       "for",
		Title:    "For ... Next",
		Keywords: []string{"For", "To", "Step", "Next"},
		Body: "For i = first To last [Step s] ... Next repeats with a counter. Step defaults to 1 and may be negative or fractional. The bounds and the step are evaluated once. The counter is tested before every pass, so the body may run zero times; after the loop it holds the first value that failed the test.\n" +
			"Next may repeat the counter name: Next i.\n" +
			"Exit For leaves the loop, and Continue For moves on to the next value. Loops can be nested.",
		Example: `Dim i As Integer
Dim total As Integer
For i = 1 To 5
    total += i
Next i
Print "sum of 1 to 5:"; total
For i = 10 To 0 Step -5
    Print i;
Next
Print
Dim x As Double
For x = 0 To 1 Step 0.25
    Print x;
Next
Print
`,
	},
	{
		ID:       "do",
		Title:    "Do ... Loop",
		Keywords: []string{"Do", "Loop", "While", "Until"},
		Body: "Do ... Loop comes in five forms:\n" +
			"Do While cond ... Loop and Do Until cond ... Loop test before each pass.\n" +
			"Do ... Loop While cond and Do ... Loop Until cond test after each pass, so the body runs at least once.\n" +
			"Do ... Loop without a condition repeats until Exit Do, End or GoTo leaves it.\n" +
			"While repeats as long as the condition is true; Until repeats until it becomes true. Exit Do leaves the loop, and Continue Do starts the next pass.",
		Example: `Dim n As Integer = 1
Do While n < 100
    n *= 3
Loop
Print "first power of 3 above 100:"; n
Dim k As Integer
Do
    k += 1
Loop Until k * k > 50
Print "first k with k * k > 50:"; k
Dim count As Integer
Do
    count += 1
    If count = 3 Then Exit Do
Loop
Print "count ="; count
`,
	},
	{
		ID:       "while",
		Title:    "While ... Wend",
		Keywords: []string{"While", "Wend"},
		Body: "While condition ... Wend repeats the body as long as the condition is true. The test comes before each pass, so the body may not run at all; it works like Do While ... Loop.\n" +
			"Exit While leaves the loop, and Continue While goes back to the test.",
		Example: `Dim n As Integer = 1
Dim steps As Integer
While n < 1000
    n *= 2
    steps += 1
Wend
Print n; " after"; steps; " doublings"
`,
	},
	{
		ID:       "exit-continue",
		Title:    "Exit and Continue",
		Keywords: []string{"Exit", "Continue", "Return"},
		Body: "Exit For, Exit Do and Exit While leave the innermost loop of that kind; Exit Select leaves a Select Case block.\n" +
			"Exit Sub and Exit Function return from the procedure at once. A Function keeps the result assigned so far.\n" +
			"Continue For, Continue Do and Continue While skip the rest of the body and start the next pass of the innermost loop of that kind; For steps its counter first.\n" +
			"Return leaves a Sub, and Return value leaves a Function with that result.\n" +
			"Statements right after an unconditional Exit, Continue or Return can never run, and the compiler warns about them.",
		Example: `Function FirstDivisor(n As Integer) As Integer
    FirstDivisor = n
    Dim d As Integer
    For d = 2 To n - 1
        If n Mod d = 0 Then
            FirstDivisor = d
            Exit Function
        End If
    Next
End Function
Dim i As Integer
For i = 1 To 10
    If i Mod 3 = 0 Then Continue For
    If i > 7 Then Exit For
    Print i;
Next
Print
Print FirstDivisor(91); FirstDivisor(13)
`,
	},
	{
		ID:       "goto",
		Title:    "GoTo and labels",
		Keywords: []string{"GoTo", "label"},
		Body: "A label marks a place in the code. A name label is a name and a colon alone on a line (Again:); a line-number label is a number at the start of a line (100 Print \"x\").\n" +
			"GoTo label continues at that label. Labels belong to one procedure, or to the top-level code, and GoTo cannot jump out of it.\n" +
			"Statements after an unconditional GoTo are unreachable until the next label, and the compiler warns about them. Restore can also name a label (see Data).\n" +
			"Loops and Select Case are usually clearer; GoTo is there for classic BASIC programs.",
		Example: `Dim n As Integer
Again:
n += 1
If n Mod 2 = 0 Then GoTo Even
Print n; " is odd"
GoTo Check
Even:
Print n; " is even"
Check:
If n < 4 Then GoTo Again
20 Print "done"
`,
	},
	{
		ID:       "procedures",
		Title:    "Sub and Function",
		Keywords: []string{"Sub", "Function", "ByVal", "ByRef", "Optional", "Return", "End Sub", "End Function"},
		Body: "Sub Name(parameters) ... End Sub declares a procedure. Call it with its name and the arguments without parentheses: Greet \"Ada\", 2.\n" +
			"Function Name(parameters) As Type ... End Function returns a value. Assign the result to the function name or use Return value, and call it with parentheses: x = Twice(4).\n" +
			"A parameter is written name As Type. Parameters are ByVal by default, so the procedure works on a copy; ByRef copies the final value back into the caller's variable. Arrays are always passed by reference. Optional parameters need a constant default: Optional times As Integer = 1.\n" +
			"Procedures may call themselves. Variables declared inside a procedure are local; top-level Dim variables are global.",
		Example: `Sub Greet(who As String, Optional times As Integer = 1)
    Dim i As Integer
    For i = 1 To times
        Print "Hello, "; who
    Next
End Sub
Function Twice(x As Integer) As Integer
    Twice = x * 2
End Function
Function Fact(n As Integer) As Long
    If n <= 1 Then Return 1
    Return n * Fact(n - 1)
End Function
Sub Bump(ByRef counter As Integer)
    counter += 1
End Sub
Dim c As Integer = 5
Greet "Ada"
Greet "Linus", 2
Print Twice(21); Fact(10)
Bump c
Print c
`,
	},
	{
		ID:       "data",
		Title:    "Data, Read and Restore",
		Keywords: []string{"Data", "Read", "Restore"},
		Body: "Data lists constant numbers and quoted strings. Data lines can stand anywhere; their items form one list in program order.\n" +
			"Read takes the next items into variables: Read name, price. Restore goes back to the first item, and Restore label to the first item after that label.\n" +
			"Numbers are stored as Double and converted when they are read; reading a number into a String gives its text as written. Reading a string into a numeric variable raises runtime error 13 (Type mismatch), and reading past the last item raises error 4 (Out of DATA).",
		Example: `Dim fruit As String
Dim price As Double
Dim total As Double
Dim i As Integer
For i = 1 To 3
    Read fruit, price
    Print fruit; ":"; price
    total += price
Next
Print "total:"; total
Restore
Read fruit
Print "first again: "; fruit
Restore Plums
Read fruit, price
Print "from the label: "; fruit; price
Data "apple", 0.5, "pear", 0.75
Plums:
Data "plum", 1.25
`,
	},
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/reference/ -count=1 -v
go vet ./internal/wasbas/reference/
gofmt -l internal/wasbas/reference
```
Expected:
- `--- PASS` for `TestDocumentShape`, `TestBuiltinSignatures`, `TestGermanDocFallback`, `TestJSONPerLanguageAndETag` and `TestTopics`.
- `--- PASS` for `TestTopicExamplesRun` and its 18 subtests (`program` through `data`).
- The package result is `ok  	aurago/internal/wasbas/reference`.
- vet and gofmt print nothing.

If one example reports a diagnostic, or the formatter changes it, fix that example in `topics.go` and keep its point. Do not relax the test.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): reference document with builtins, keywords and 18 topics" -- internal/wasbas/reference/reference.go internal/wasbas/reference/topics.go internal/wasbas/reference/reference_test.go
```

---

### Task A8: `reference.Search`

**Files:**
- Create: `internal/wasbas/reference/search.go`
- Test: `internal/wasbas/reference/search_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/reference/search_test.go`
```go
package reference

import (
	"encoding/json"
	"strings"
	"testing"
)

// hitNames renders hits as "kind:name".
func hitNames(hits []Hit) []string {
	out := make([]string, len(hits))
	for i, h := range hits {
		out[i] = h.Kind + ":" + h.Name
	}
	return out
}

func TestSearchRanking(t *testing.T) {
	cases := []struct {
		query string
		limit int
		want  []string
	}{
		{"mid", 1, []string{"builtin:Mid"}},
		{"  MID$ ", 1, []string{"builtin:Mid"}},
		{"line input", 1, []string{"builtin:LineInput"}},
		{"?", 1, []string{"builtin:Print"}},
		{"str", 3, []string{"builtin:Str", "builtin:String", "topic:strings"}},
		{"data", 2, []string{"builtin:Data", "topic:data"}},
		{"trim", 3, []string{"builtin:Trim", "topic:strings", "builtin:LTrim"}}, // the topic keyword Trim outranks substrings
		{"elseif", 1, []string{"topic:if"}},
		{"wend", 1, []string{"topic:while"}},
		{"goto", 1, []string{"topic:goto"}},
	}
	for _, c := range cases {
		got := hitNames(Search(c.query, c.limit))
		if strings.Join(got, " ") != strings.Join(c.want, " ") {
			t.Errorf("Search(%q, %d) = %v, want %v", c.query, c.limit, got, c.want)
		}
	}
	found := false
	for _, h := range Search("mid", 25) {
		found = found || h.Kind == "topic" && h.Name == "strings"
	}
	if !found {
		t.Error(`Search("mid") must also find the strings topic by substring`)
	}
}

func TestSearchLimit(t *testing.T) {
	cases := []struct{ limit, want int }{{0, 10}, {3, 3}, {-4, 1}, {100, 25}}
	for _, c := range cases {
		if got := len(Search("e", c.limit)); got != c.want {
			t.Errorf("Search(\"e\", %d) gave %d hits, want %d", c.limit, got, c.want)
		}
	}
	if got := Search("zzzqqq", 5); got == nil || len(got) != 0 {
		t.Errorf("no match = %#v, want an empty list", got)
	}
}

func TestSearchEmptyQueryListsTopics(t *testing.T) {
	for _, q := range []string{"", "   "} {
		hits := Search(q, 2)
		if len(hits) != len(topics) {
			t.Fatalf("Search(%q) gave %d hits, want all %d topics", q, len(hits), len(topics))
		}
		for i, h := range hits {
			tp := topics[i]
			if h.Kind != "topic" || h.Name != tp.ID || h.Title != tp.Title || h.Doc != tp.Body || h.Example != tp.Example || h.Signature != "" {
				t.Errorf("hit %d = %+v", i, h)
			}
		}
	}
}

func TestHitJSON(t *testing.T) {
	b, err := json.Marshal(Search("mid", 1)[0])
	if err != nil {
		t.Fatal(err)
	}
	want := `{"kind":"builtin","name":"Mid","signature":"Mid(s As String, start As Integer) As String","doc":"Returns the part of s that starts at start (1-based), optionally length units long."}`
	if string(b) != want {
		t.Errorf("builtin hit JSON = %s\nwant %s", b, want)
	}
	b, err = json.Marshal(Search("goto", 1)[0])
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	if !strings.HasPrefix(s, `{"kind":"topic","name":"goto","title":"GoTo and labels","doc":"A label marks`) || strings.Contains(s, `"signature"`) || !strings.Contains(s, `"example":"Dim n As Integer`) {
		t.Errorf("topic hit JSON = %s", s)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/reference/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/reference [build failed]` with `undefined: Hit` and `undefined: Search`.

- [ ] **Step 3: Implement `Search`**

File: `internal/wasbas/reference/search.go`
```go
package reference

import (
	"strings"

	"aurago/internal/wasbas/builtins"
)

// Hit is one search result (Part 0 section 4.4).
type Hit struct {
	Kind      string `json:"kind"`                // "builtin" or "topic"
	Name      string `json:"name"`                // builtin name or topic id
	Title     string `json:"title,omitempty"`     // topics
	Signature string `json:"signature,omitempty"` // builtins: first signature label
	Doc       string `json:"doc"`                 // EN
	Example   string `json:"example,omitempty"`
}

// Search ranks builtins and topics for query, case-insensitively and with
// surrounding blanks ignored:
//   - rank 0: an exact builtin name or alias, or topic id;
//   - rank 1: a prefix of one of them;
//   - rank 2: an exact topic keyword;
//   - rank 3: a substring of a builtin name, alias or doc, or of a topic id,
//     title or body.
//
// Within a rank, builtins come first in registry order, then topics in order.
// limit is clamped to 1..25 (0 gives 10). An empty query returns every topic
// in order and ignores limit. The result is never nil.
func Search(query string, limit int) []Hit {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		out := make([]Hit, 0, len(topics))
		for _, tp := range topics {
			out = append(out, topicHit(tp))
		}
		return out
	}
	if limit == 0 {
		limit = 10
	}
	limit = min(max(limit, 1), 25)
	var ranks [4][]Hit
	for _, b := range builtins.All {
		if r := builtinRank(b, q); r >= 0 {
			ranks[r] = append(ranks[r], builtinHit(b))
		}
	}
	for _, tp := range topics {
		if r := topicRank(tp, q); r >= 0 {
			ranks[r] = append(ranks[r], topicHit(tp))
		}
	}
	out := []Hit{}
	for _, hits := range ranks {
		for _, h := range hits {
			if len(out) == limit {
				return out
			}
			out = append(out, h)
		}
	}
	return out
}

// builtinRank returns the rank of b for the lower-case query q, or -1.
func builtinRank(b *builtins.Builtin, q string) int {
	rank := -1
	for _, n := range append([]string{b.Name}, b.Aliases...) {
		n = strings.ToLower(n)
		switch {
		case n == q:
			return 0
		case strings.HasPrefix(n, q):
			rank = 1
		case rank < 0 && strings.Contains(n, q):
			rank = 3
		}
	}
	if rank < 0 && strings.Contains(strings.ToLower(b.DocEN), q) {
		rank = 3
	}
	return rank
}

// topicRank returns the rank of tp for the lower-case query q, or -1.
func topicRank(tp topic, q string) int {
	id := strings.ToLower(tp.ID)
	switch {
	case id == q:
		return 0
	case strings.HasPrefix(id, q):
		return 1
	}
	for _, k := range tp.Keywords {
		if strings.EqualFold(k, q) {
			return 2
		}
	}
	for _, s := range []string{id, tp.Title, tp.Body} {
		if strings.Contains(strings.ToLower(s), q) {
			return 3
		}
	}
	return -1
}

// builtinHit describes b with its English doc and its first signature.
func builtinHit(b *builtins.Builtin) Hit {
	h := Hit{Kind: "builtin", Name: b.Name, Doc: b.DocEN, Example: b.Example}
	if sigs := signatures(b); len(sigs) > 0 {
		h.Signature = sigs[0].Label
	}
	return h
}

// topicHit describes one topic.
func topicHit(tp topic) Hit {
	return Hit{Kind: "topic", Name: tp.ID, Title: tp.Title, Doc: tp.Body, Example: tp.Example}
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/reference/ -count=1 -v -run '(?i)(SearchRanking|SearchLimit|SearchEmpty|HitJSON)'
go test ./internal/wasbas/reference/ -count=1
go vet ./internal/wasbas/reference/
gofmt -l internal/wasbas/reference
```
Expected:
- The first command shows `--- PASS` for `TestSearchRanking`, `TestSearchLimit`, `TestSearchEmptyQueryListsTopics` and `TestHitJSON`.
- The second command prints `ok  	aurago/internal/wasbas/reference`; the A7 tests still pass.
- vet and gofmt print nothing.

- [ ] **Step 5: Run the batch 2 checks for Part A**

```bash
go test ./internal/wasbas/... -count=1
go vet ./internal/wasbas/...
```
Expected: every package prints `ok` (or `no test files`), and vet prints nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): ranked reference search over builtins and topics" -- internal/wasbas/reference/search.go internal/wasbas/reference/search_test.go
```

### Task A9: `service` request validation, check, build and format

**Files:**
- Create: `internal/wasbas/service/service.go`
- Test: `internal/wasbas/service/service_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/service/service_test.go`
```go
package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// mustProject builds a one-file project main.bas.
func mustProject(t *testing.T, src string) *project.Project {
	t.Helper()
	p, err := Project([]File{{Path: "main.bas", Text: src}}, "")
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// codeOf returns the RequestError code of err, or err's text.
func codeOf(err error) string {
	var re *RequestError
	if errors.As(err, &re) && re.Message != "" {
		return re.Code
	}
	return fmt.Sprint(err)
}

func TestProjectBuildsFromFiles(t *testing.T) {
	files := []File{
		{Path: "wasbas.json", Text: "{\n  \"entry\": \"src/main.bas\"\n}\n"},
		{Path: "src\x5cmain.bas", Text: "Print 1\n"},
		{Path: "src/tool.bas", Text: "Print 2\n"},
		{Path: "notes.txt", Text: "not compiled"},
	}
	p, err := Project(files, "")
	if err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, f := range p.Files {
		paths = append(paths, f.Path)
	}
	if p.Entry != "src/main.bas" || strings.Join(paths, " ") != "src/main.bas src/tool.bas wasbas.json" || p.ManifestText == "" {
		t.Errorf("project = entry %q, files %v", p.Entry, paths)
	}
	if p, err = Project(files, "src\x5ctool.bas"); err != nil || p.Entry != "src/tool.bas" {
		t.Errorf("explicit entry: %v, %v", p, err)
	}
}

func TestProjectRejects(t *testing.T) {
	many := func(n int, ext string) []File {
		out := make([]File, n)
		for i := range out {
			out[i] = File{Path: fmt.Sprintf("f%d%s", i, ext), Text: "Print 1\n"}
		}
		return out
	}
	cases := []struct {
		name  string
		files []File
		entry string
		code  string
	}{
		{"parent segment", []File{{Path: "../x.bas"}}, "", "bad_path"},
		{"drive letter", []File{{Path: "C:/x.bas"}}, "", "bad_path"},
		{"empty segment", []File{{Path: "a//b.bas"}}, "", "bad_path"},
		{"absolute", []File{{Path: "/x.bas"}}, "", "bad_path"},
		{"duplicate", []File{{Path: "src/a.bas"}, {Path: "src\x5ca.bas"}}, "", "bad_path"},
		{"too many files", many(project.MaxFiles+2, ".txt"), "", "too_many_files"},
		{"too many bas files", many(project.MaxFiles+1, ".bas"), "", "too_many_files"},
		{"sources too large", []File{{Path: "main.bas", Text: strings.Repeat("a", project.MaxSourceBytes+1)}}, "", "too_large"},
		{"manifest too large", []File{{Path: "main.bas"}, {Path: "wasbas.json", Text: strings.Repeat(" ", project.MaxManifestBytes+1)}}, "", "too_large"},
		{"unknown entry", []File{{Path: "main.bas"}}, "other.bas", "no_entry"},
		{"entry is not a bas file", []File{{Path: "main.bas"}, {Path: "notes.txt"}}, "notes.txt", "no_entry"},
	}
	for _, c := range cases {
		p, err := Project(c.files, c.entry)
		if got := codeOf(err); p != nil || got != c.code {
			t.Errorf("%s: project %v, error %q, want %s", c.name, p, got, c.code)
		}
	}
}

func TestParseProfile(t *testing.T) {
	cases := map[string]ir.Profile{"": ir.ProfileIDERun, "ide": ir.ProfileIDERun, "debug": ir.ProfileDebug, "release": ir.ProfileRelease}
	for s, want := range cases {
		if got, err := ParseProfile(s); err != nil || got != want {
			t.Errorf("ParseProfile(%q) = %v, %v; want %v", s, got, err, want)
		}
	}
	if _, err := ParseProfile("fast"); codeOf(err) != "bad_profile" {
		t.Errorf("ParseProfile(fast) error = %v", err)
	}
}

func TestCheck(t *testing.T) {
	p, err := Project([]File{{Path: "src/main.bas", Text: "Dim n As Integer\nn = m + 1\nPrint n\n"}}, "")
	if err != nil {
		t.Fatal(err)
	}
	r := Check(context.Background(), p)
	if r.Entry != "src/main.bas" || len(r.Diagnostics) == 0 || r.Index == nil {
		t.Fatalf("check = %+v", r)
	}
	d := r.Diagnostics[0]
	if d.Code != "WB2001" || d.File != "src/main.bas" || d.Range.Start != (diag.JSONPos{Line: 2, Col: 5}) || d.Args["name"] != "m" {
		t.Errorf("first diagnostic = %+v", d)
	}
	found := false
	for _, decl := range r.Index.Decls {
		found = found || decl.Name == "n"
	}
	if !found {
		t.Errorf("index lacks n: %+v", r.Index.Decls)
	}
	if empty := Check(context.Background(), nil); empty.Entry != "" || len(empty.Diagnostics) == 0 || empty.Index == nil {
		t.Errorf("nil project = %+v", empty)
	}
}

func TestBuildOK(t *testing.T) {
	r := Build(context.Background(), mustProject(t, "Print \"hi\"\n"), ir.ProfileIDERun)
	if !r.OK || r.Profile != "ide" || r.Entry != "main.bas" || r.Diagnostics == nil || len(r.Diagnostics) != 0 {
		t.Fatalf("build = ok %v, profile %s, entry %s, diagnostics %v", r.OK, r.Profile, r.Entry, r.Diagnostics)
	}
	wasm, err := base64.StdEncoding.DecodeString(r.WasmB64)
	if err != nil || !bytes.HasPrefix(wasm, []byte("\x00asm")) || r.Sizes.Total != len(wasm) || r.Sizes.Code <= 0 {
		t.Errorf("wasm: err %v, %d bytes, sizes %+v", err, len(wasm), r.Sizes)
	}
	if !json.Valid(r.DebugMap) || string(r.DebugMap) == "null" || r.Modules == nil || r.Imports == nil {
		t.Errorf("debug map %s, modules %v, imports %v", r.DebugMap, r.Modules, r.Imports)
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"ok":true`, `"profile":"ide"`, `"entry":"main.bas"`, `"diagnostics":[]`, `"debug_map":{`} {
		if !bytes.Contains(b, []byte(want)) {
			t.Errorf("build JSON lacks %s", want)
		}
	}
	if rel := Build(context.Background(), mustProject(t, "Print 1\n"), ir.ProfileRelease); !rel.OK || rel.Profile != "release" {
		t.Errorf("release build = ok %v, profile %s", rel.OK, rel.Profile)
	}
}

func TestBuildFailure(t *testing.T) {
	r := Build(context.Background(), mustProject(t, "Print m\n"), ir.ProfileNone)
	if r.OK || r.Profile != "ide" || r.WasmB64 != "" || r.DebugMap != nil || len(r.Diagnostics) == 0 || r.Diagnostics[0].Code != "WB2001" {
		t.Fatalf("build = %+v", r)
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"ok":false`, `"wasm_b64":""`, `"debug_map":null`, `"modules":[]`, `"imports":[]`, `"sizes":{"code":0,"data":0,"total":0}`} {
		if !bytes.Contains(b, []byte(want)) {
			t.Errorf("build JSON lacks %s: %s", want, b)
		}
	}
}

func TestFormat(t *testing.T) {
	r := Format("", "if 1 then\nprint 1\nend if\n")
	if !r.OK || !r.Changed || r.Text != "If 1 Then\n    Print 1\nEnd If\n" || r.Diagnostics == nil || len(r.Diagnostics) != 0 {
		t.Errorf("format = %+v", r)
	}
	bad := Format("", "for i = 1 to\n")
	if bad.OK || bad.Changed || bad.Text != "for i = 1 to\n" || len(bad.Diagnostics) == 0 || bad.Diagnostics[0].File != "main.bas" {
		t.Errorf("syntax error = %+v", bad)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/service/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/service [build failed]` with `undefined: Project`, `undefined: File`, `undefined: RequestError`, `undefined: ParseProfile`, `undefined: Check`, `undefined: Build` and `undefined: Format`.

- [ ] **Step 3: Implement the service**

File: `internal/wasbas/service/service.go`
```go
// Package service is the transport-neutral WasBas API behind the HTTP routes
// and the agent tool (Part 0 section 4.6). It validates requests, runs the
// compiler facade and returns JSON-ready responses whose lists are never null.
package service

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/format"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
)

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

// Error returns the message.
func (e *RequestError) Error() string { return e.Message }

// requestError builds a RequestError with a formatted message.
func requestError(code, msg string, args ...any) *RequestError {
	return &RequestError{Code: code, Message: fmt.Sprintf(msg, args...)}
}

// isBas reports a .bas path, ignoring case like project.FromFiles.
func isBas(name string) bool { return strings.HasSuffix(strings.ToLower(name), ".bas") }

// Project validates files and builds the project (Part 0 sections 4.6 and
// 4.7). It accepts at most project.MaxFiles+1 files. Every path must pass
// project.ValidatePath and be unique once '\' becomes '/'. The project may have
// at most project.MaxFiles .bas files, together at most project.MaxSourceBytes,
// and a manifest of at most project.MaxManifestBytes. entry "" keeps the
// resolved entry; otherwise it must name one of the .bas files. Every error is a
// *RequestError.
func Project(files []File, entry string) (*project.Project, error) {
	if len(files) > project.MaxFiles+1 {
		return nil, requestError("too_many_files", "a project has at most %d files", project.MaxFiles+1)
	}
	in := make([]project.File, 0, len(files))
	seen := make(map[string]bool, len(files))
	nBas, basBytes := 0, 0
	for _, f := range files {
		if err := project.ValidatePath(f.Path); err != nil {
			return nil, requestError("bad_path", "invalid path %q: %v", f.Path, err)
		}
		name := strings.ReplaceAll(f.Path, "\x5c", "/")
		if seen[name] {
			return nil, requestError("bad_path", "duplicate path %q", name)
		}
		seen[name] = true
		switch {
		case name == project.ManifestName:
			if len(f.Text) > project.MaxManifestBytes {
				return nil, requestError("too_large", "%s is larger than %d bytes", project.ManifestName, project.MaxManifestBytes)
			}
		case isBas(name):
			nBas++
			basBytes += len(f.Text)
		}
		in = append(in, project.File{Path: name, Text: f.Text})
	}
	if nBas > project.MaxFiles {
		return nil, requestError("too_many_files", "a project has at most %d .bas files", project.MaxFiles)
	}
	if basBytes > project.MaxSourceBytes {
		return nil, requestError("too_large", "the .bas files are larger than %d bytes together", project.MaxSourceBytes)
	}
	p := project.FromFiles(in)
	if entry != "" {
		name := strings.ReplaceAll(entry, "\x5c", "/")
		if !isBas(name) || !seen[name] {
			return nil, requestError("no_entry", "entry %q is not one of the .bas files", entry)
		}
		p.Entry = name
	}
	return p, nil
}

// CheckResponse is the result of Check. Diagnostics is never null; Index is
// null when sema did not finish.
type CheckResponse struct {
	Entry       string                `json:"entry"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	Index       *sema.IndexJSON       `json:"index"`
}

// Check runs compiler.Check. A nil project counts as an empty one.
func Check(ctx context.Context, p *project.Project) CheckResponse {
	if p == nil {
		p = &project.Project{}
	}
	res := compiler.Check(ctx, p)
	out := CheckResponse{Entry: p.Entry, Diagnostics: jsonDiagnostics(res.FileSet, res.Diagnostics)}
	if res.Sema != nil {
		ix := res.Sema.Index.JSON(res.FileSet)
		out.Index = &ix
	}
	return out
}

// BuildResponse is the result of Build. WasmB64 is "" and DebugMap is null
// unless OK; Diagnostics, Modules and Imports are never null.
type BuildResponse struct {
	OK          bool                  `json:"ok"`
	Profile     string                `json:"profile"`
	Entry       string                `json:"entry"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	WasmB64     string                `json:"wasm_b64"`
	DebugMap    json.RawMessage       `json:"debug_map"`
	Modules     []string              `json:"modules"`
	Imports     []string              `json:"imports"`
	Sizes       Sizes                 `json:"sizes"`
}

// Sizes is codegen.Sizes on the wire.
type Sizes struct {
	Code  int `json:"code"`
	Data  int `json:"data"`
	Total int `json:"total"`
}

// ParseProfile maps "debug", "ide" and "release" ("" gives "ide"); anything
// else is a RequestError "bad_profile".
func ParseProfile(s string) (ir.Profile, error) {
	if s == "" {
		return ir.ProfileIDERun, nil
	}
	p, err := ir.ParseProfile(s)
	if err != nil {
		return ir.ProfileNone, requestError("bad_profile", "%v", err)
	}
	return p, nil
}

// Build runs compiler.Build. OK means a module exists and no diagnostic is an
// error. A nil project counts as an empty one.
func Build(ctx context.Context, p *project.Project, profile ir.Profile) BuildResponse {
	if p == nil {
		p = &project.Project{}
	}
	b := compiler.Build(ctx, p, profile)
	out := BuildResponse{
		Profile:     b.Profile.String(),
		Entry:       p.Entry,
		Diagnostics: jsonDiagnostics(b.FileSet, b.Diagnostics),
		Modules:     append([]string{}, b.Modules...),
		Imports:     append([]string{}, b.Imports...),
		Sizes:       Sizes{Code: b.Sizes.Code, Data: b.Sizes.Data, Total: b.Sizes.Total},
	}
	if b.Wasm != nil && !diag.HasErrors(b.Diagnostics) {
		out.OK = true
		out.WasmB64 = base64.StdEncoding.EncodeToString(b.Wasm)
		out.DebugMap = json.RawMessage(b.DebugMap)
	}
	return out
}

// FormatResponse is the result of Format. Diagnostics is never null.
type FormatResponse struct {
	OK          bool                  `json:"ok"`
	Changed     bool                  `json:"changed"`
	Text        string                `json:"text"`
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
}

// Format runs format.Source; path "" means "main.bas".
func Format(path, text string) FormatResponse {
	if path == "" {
		path = "main.bas"
	}
	r := format.Source(path, text)
	return FormatResponse{OK: r.OK, Changed: r.Changed, Text: r.Text, Diagnostics: jsonDiagnostics(r.FileSet, r.Diagnostics)}
}

// jsonDiagnostics sorts a copy of ds (diag.Sort) and converts it with
// diag.ToJSON. The result is never nil.
func jsonDiagnostics(fs *source.FileSet, ds []diag.Diagnostic) []diag.JSONDiagnostic {
	if fs == nil {
		fs = source.NewFileSet()
	}
	sorted := append([]diag.Diagnostic(nil), ds...)
	diag.Sort(sorted)
	out := make([]diag.JSONDiagnostic, 0, len(sorted))
	for _, d := range sorted {
		out = append(out, diag.ToJSON(fs, d))
	}
	return out
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/service/ -count=1 -v
go vet ./internal/wasbas/service/
gofmt -l internal/wasbas/service
```
Expected:
- `--- PASS` for `TestProjectBuildsFromFiles`, `TestProjectRejects`, `TestParseProfile`, `TestCheck`, `TestBuildOK`, `TestBuildFailure` and `TestFormat`.
- The package result is `ok  	aurago/internal/wasbas/service`.
- vet and gofmt print nothing.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): service API for project validation, check, build and format" -- internal/wasbas/service/service.go internal/wasbas/service/service_test.go
```

---

### Task A10: `service.Run` with run slots

**Files:**
- Create: `internal/wasbas/service/run.go`
- Test: `internal/wasbas/service/run_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/service/run_test.go`
```go
package service

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestRunHello(t *testing.T) {
	r := Run(context.Background(), mustProject(t, "Dim n As Integer\nn = 2\nPrint \"Hello\"; n\n"), RunOptions{})
	if r.Status != "done" || r.Stdout != "Hello 2\n" || r.Error != nil || r.Diagnostics == nil || len(r.Diagnostics) != 0 || r.Steps <= 0 {
		t.Fatalf("run = %+v", r)
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"status":"done"`, `"exit_code":0`, `"error":null`, `"diagnostics":[]`} {
		if !strings.Contains(string(b), want) {
			t.Errorf("run JSON lacks %s: %s", want, b)
		}
	}
}

func TestRunRuntimeError(t *testing.T) {
	p, err := Project([]File{{Path: "src/main.bas", Text: "Print \"before\"\nDim z As Integer\nPrint 10 \x5c z\n"}}, "")
	if err != nil {
		t.Fatal(err)
	}
	r := Run(context.Background(), p, RunOptions{})
	want := RunError{Number: 11, Message: "Division by zero", File: "src/main.bas", Line: 3, Col: 1}
	if r.Status != "error" || r.Stdout != "before\n" || r.Error == nil || *r.Error != want {
		t.Fatalf("run = %+v, error %+v", r, r.Error)
	}
}

func TestRunStdinWarningsAndLimits(t *testing.T) {
	ctx := context.Background()
	r := Run(ctx, mustProject(t, "Dim s As String\nLine Input s\nPrint \"Hi \"; s\n"), RunOptions{Stdin: []string{"Bob"}})
	if r.Status != "done" || r.Stdout != "Bob\nHi Bob\n" {
		t.Errorf("stdin run = %+v", r)
	}
	r = Run(ctx, mustProject(t, "Dim unused As Integer\nPrint 1\n"), RunOptions{})
	if r.Status != "done" || len(r.Diagnostics) != 1 || r.Diagnostics[0].Code != "WB3001" {
		t.Errorf("warning run = %+v", r)
	}
	r = Run(ctx, mustProject(t, "Do\nLoop\n"), RunOptions{MaxSteps: 1000})
	if r.Status != "step_limit" {
		t.Errorf("endless loop with MaxSteps 1000 = %+v", r)
	}
	r = Run(ctx, mustProject(t, "Print m\n"), RunOptions{})
	if r.Status != "compile_error" || r.Error != nil || r.Stdout != "" || len(r.Diagnostics) == 0 || r.Diagnostics[0].Code != "WB2001" {
		t.Errorf("compile error run = %+v", r)
	}
}

func TestRunOptionDefaultsAndCaps(t *testing.T) {
	d := RunOptions{}.interpOptions()
	if d.MaxSteps != 50_000_000 || d.Timeout != 5*time.Second || d.MaxOutput != 1<<20 || d.Chaos {
		t.Errorf("defaults = %+v", d)
	}
	c := RunOptions{MaxSteps: 10_000_000_000, Timeout: time.Hour, MaxOutput: 5, StartMs: 7, Keys: "k", Stdin: []string{"a"}}.interpOptions()
	if c.MaxSteps != 500_000_000 || c.Timeout != 30*time.Second || c.MaxOutput != 5 || c.StartMs != 7 || c.Keys != "k" || len(c.Stdin) != 1 {
		t.Errorf("caps = %+v", c)
	}
}

// TestRunBusyWhenSlotsAreTaken fills both run slots, so a run with a short
// context must give up with "busy" instead of compiling.
func TestRunBusyWhenSlotsAreTaken(t *testing.T) {
	if cap(runSlots) != 2 {
		t.Fatalf("%d run slots, want 2", cap(runSlots))
	}
	for range cap(runSlots) {
		runSlots <- struct{}{}
	}
	defer func() {
		for range cap(runSlots) {
			<-runSlots
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	r := Run(ctx, mustProject(t, "Print 1\n"), RunOptions{})
	if r.Status != "busy" || r.Diagnostics == nil || r.Stdout != "" || r.Error != nil {
		t.Errorf("run = %+v", r)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/service/ -count=1
```
Expected: `FAIL aurago/internal/wasbas/service [build failed]` with `undefined: Run`, `undefined: RunOptions`, `undefined: RunError` and `undefined: runSlots`.

- [ ] **Step 3: Implement `Run`**

File: `internal/wasbas/service/run.go`
```go
package service

import (
	"context"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// Run limits (Part 0 section 4.6).
const (
	defaultMaxSteps  = 50_000_000
	maxMaxSteps      = 500_000_000
	defaultTimeout   = 5 * time.Second
	maxTimeout       = 30 * time.Second
	defaultMaxOutput = 1 << 20
)

// runSlots bounds concurrent runs process-wide. A run holds its slot while it
// compiles and while the interpreter runs.
var runSlots = make(chan struct{}, 2)

// RunOptions configure Run. Zero values select the defaults: MaxSteps
// 50,000,000 (capped at 500,000,000), Timeout 5 s (capped at 30 s) and
// MaxOutput 1 MiB.
type RunOptions struct {
	Stdin     []string
	Keys      string
	MaxSteps  int64
	Timeout   time.Duration
	StartMs   int64
	MaxOutput int
}

// interpOptions applies the defaults and caps. Chaos stays off.
func (o RunOptions) interpOptions() interp.Options {
	steps := o.MaxSteps
	if steps <= 0 {
		steps = defaultMaxSteps
	}
	steps = min(steps, maxMaxSteps)
	timeout := o.Timeout
	if timeout <= 0 {
		timeout = defaultTimeout
	}
	timeout = min(timeout, maxTimeout)
	output := o.MaxOutput
	if output <= 0 {
		output = defaultMaxOutput
	}
	return interp.Options{Stdin: o.Stdin, Keys: o.Keys, MaxSteps: steps, Timeout: timeout, MaxOutput: output, StartMs: o.StartMs}
}

// RunError is the runtime error that stopped a run. File is "" when the error
// has no statement.
type RunError struct {
	Number  int    `json:"number"`
	Message string `json:"message"`
	File    string `json:"file"`
	Line    int    `json:"line"`
	Col     int    `json:"col"`
}

// RunResponse is the result of Run. Status is the interpreter stop reason,
// "compile_error" or "busy". Error is null unless Status is "error".
// Diagnostics (compile errors and warnings) is never null.
type RunResponse struct {
	Status        string                `json:"status"`
	ExitCode      int                   `json:"exit_code"`
	Stdout        string                `json:"stdout"`
	Screen        string                `json:"screen"`
	ScreenTouched bool                  `json:"screen_touched"`
	Error         *RunError             `json:"error"`
	Steps         int64                 `json:"steps"`
	VirtualMs     int64                 `json:"virtual_ms"`
	Diagnostics   []diag.JSONDiagnostic `json:"diagnostics"`
}

// Run compiles to IR L1 (compiler.IR) and runs interp.Run without chaos,
// holding one of the 2 run slots. When ctx ends before a slot frees up, Status
// is "busy". A nil project counts as an empty one.
func Run(ctx context.Context, p *project.Project, o RunOptions) RunResponse {
	select {
	case runSlots <- struct{}{}:
	case <-ctx.Done():
		return RunResponse{Status: "busy", Diagnostics: []diag.JSONDiagnostic{}}
	}
	defer func() { <-runSlots }()
	if p == nil {
		p = &project.Project{}
	}
	res := compiler.IR(ctx, p, ir.L1, ir.ProfileNone)
	ds := jsonDiagnostics(res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return RunResponse{Status: "compile_error", Diagnostics: ds}
	}
	r := interp.Run(ctx, res.Module, o.interpOptions())
	out := RunResponse{
		Status:        string(r.Stop),
		ExitCode:      r.ExitCode,
		Stdout:        r.Stdout,
		Screen:        r.Screen,
		ScreenTouched: r.ScreenTouched,
		Steps:         r.Steps,
		VirtualMs:     r.VirtualMs,
		Diagnostics:   ds,
	}
	if e := r.Error; e != nil {
		out.Error = &RunError{Number: e.Number, Message: e.Message, File: stmtFile(res.Module, e.Stmt), Line: e.Line, Col: e.Col}
	}
	return out
}

// stmtFile returns the path of the file that holds statement stmt, or "".
func stmtFile(m *ir.Module, stmt int) string {
	if stmt < 0 || stmt >= len(m.Stmts) {
		return ""
	}
	f := m.Stmts[stmt].File
	if f < 0 || f >= len(m.Files) {
		return ""
	}
	return m.Files[f]
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```bash
go test ./internal/wasbas/service/ -count=1 -v -run '(?i)(RunHello|RunRuntimeError|RunStdin|RunOption|RunBusy)'
go test ./internal/wasbas/service/ -count=1
go vet ./internal/wasbas/service/
gofmt -l internal/wasbas/service
```
Expected:
- The first command shows `--- PASS` for `TestRunHello`, `TestRunRuntimeError`, `TestRunStdinWarningsAndLimits`, `TestRunOptionDefaultsAndCaps` and `TestRunBusyWhenSlotsAreTaken`.
- The second command prints `ok  	aurago/internal/wasbas/service`; the A9 tests still pass.
- vet and gofmt print nothing.

- [ ] **Step 5: Run the batch 3 checks for Part A**

```bash
go test ./internal/wasbas/... -count=1
go vet ./internal/wasbas/... ./cmd/wasbas-dev/...
```
Expected: every package prints `ok` (or `no test files`), and vet prints nothing.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): service Run with two run slots, limits and runtime error mapping" -- internal/wasbas/service/run.go internal/wasbas/service/run_test.go
```
