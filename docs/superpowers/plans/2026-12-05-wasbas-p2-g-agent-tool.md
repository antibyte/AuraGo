# WasBas P2 — Part G: Agent tool

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An always-on agent tool `wasbas` that checks and runs WasBas BASIC programs headless (stdin, InKey keys, seed, step and time limits), searches the language reference, saves `.bas` files below `WasBas/` in the desktop workspace and opens them in the WasBas app. Answers are bounded JSON. The tool is gated and A2A-restricted per Part 0 P2-23 and spec §13, which also covers exit criterion 2.
**Architecture:** `internal/tools/wasbas.go` holds `ExecuteWasBas`. It handles `check`, `run` and `docs` through the frozen `service.Project/Check/Run` and `reference.Search` APIs (Part 0 §4.4/§4.6) and shapes every answer to the agent's inline budget, ecalc style. `internal/tools/wasbas_workspace.go` holds the desktop side: the path rules below `WasBas/`, loading a project from the workspace (`getToolDesktopService`, `ListFilesRecursive`, `ReadFileBytes`), `save` (writes the file plus a `wasbas.json` when there is none) and `open` (an `open_app` event). Both files import only `service` and `reference` of WasBas, so project and diagnostic values are read as fields of the service results and never named as types. The agent side copies ecalc end to end: schema, args decoder, dispatch (the broker forwards the `open_app` event), action policy (`save`/`open` mutate, everything else fails closed), A2A role policy (`check`/`run`/`docs` only), audit matrix row, category, search terms and manual. The answer's `status` is the tool envelope (`ok`/`error`/`policy_denied`), which is what `classifyLegacyToolResult` reads. The program's stop reason goes in `stop`.
**Tech Stack:** Go standard library; `aurago/internal/wasbas/service` and `aurago/internal/wasbas/reference` (Part A, batch 3); `aurago/internal/desktop`; `github.com/sashabaranov/go-openai` types (agent, as in ecalc).
**Files:**
- Create `internal/tools/wasbas.go`: `WasBasRequest`, `ExecuteWasBas`, check/run/docs, answer shaping and budget.
- Create `internal/tools/wasbas_test.go`: run with stdin and error 11 (exit criterion 2), keys/seed/screen, head+tail stdout, check diagnostics with source lines, docs, malformed requests, budget.
- Create `internal/tools/wasbas_workspace.go`: `WasBas/` path rules, project loading from the workspace, save (+ manifest), open, gates (change request 1).
- Create `internal/tools/wasbas_workspace_test.go`: path rules, save/manifest, path reads, gates, `open_app` event, limits equal to `project`.
- Modify `internal/agent/action_policy.go`: `wasbas` mutates unless the operation is `check`, `run` or `docs`.
- Modify `internal/agent/tool_role_policy.go`: A2A may only `check`, `run` and `docs` (fail closed).
- Create `internal/agent/wasbas_policy_test.go`: mutating flags and A2A restriction.
- Modify `internal/audit/audit_manifests.go`: the `wasbas` row of `ToolPermissionMatrix`.
- Create `internal/audit/wasbas_manifest_test.go`: the matrix row.
- Create `internal/agent/native_tools_wasbas.go`: strict schema.
- Create `internal/agent/tool_args_wasbas.go`: decoder (stdin array or string, keys, max_steps, seed from Params).
- Create `internal/agent/wasbas_tool.go`: dispatch + `open_app` broadcast.
- Create `internal/agent/wasbas_tool_test.go`: schema, decode, dispatch, broadcast, gates, discovery and manual examples.
- Modify `internal/agent/dispatch_platform.go`: `case "wasbas"`.
- Modify `internal/agent/native_tools_content.go`: always-on registration.
- Modify `internal/agent/tool_categories.go`: category entry (infrastructure).
- Modify `internal/agent/tool_search_terms/infrastructure_b.yaml`: EN and DE search terms (the yaml that holds ecalc).
- Create `prompts/tools_manuals/wasbas.md`: the manual with runnable examples.
---

## Part 0 change requests

1. **Part G also creates `internal/tools/wasbas_workspace.go` and `internal/tools/wasbas_workspace_test.go`.** These are new files and no other part touches them. They hold the desktop side of the tool: path rules, workspace loading, save, open and gates. That keeps `internal/tools/wasbas.go` (pure computation) and every test file well under the 800-line budget, and keeps the gates in one reviewable place. Proposed change to Part 0 §3 row G: after "`internal/tools/wasbas.go` (+ `wasbas_test.go`)", add "`internal/tools/wasbas_workspace.go` (+ `wasbas_workspace_test.go`)".
2. **Field names of the `run` answer (spec §13).** The spec calls the stop reason `status`. The agent classifies a tool answer by its top-level `status` (`classifyLegacyToolResult`: `ok` → success, `error` → failed, `policy_denied` → denied), so `status` stays the ecalc envelope and the stop reason is the field `stop` (an interp stop reason, or `compile_error`). The truncation flag is `stdout_truncated`, as in the brief. The spec items `error.stack`, `frames`, `commands` and `assets_missing` are not in P2: `service.RunError` has no stack (Part 0 §4.6), and frames and graphics are P3 (P2-4). Proposed change to Part 0 §2 (or a note under P2-25): "The agent `run` answer has `status` ok/error/policy_denied and the stop reason in `stop`."

**Task outline.** The Part 0 §13 outline G1–G4 is split into G1–G5, numbered contiguously:
- G1: `ExecuteWasBas` check/run/docs.
- G2: workspace paths, save, open and gates.
- G3: action policy, A2A role policy and the audit matrix row. These come before the tool can be dispatched, so `save`/`open` are never reachable unguarded.
- G4: schema, args decoder, dispatch.
- G5: always-on registration, category, search terms, manual, plus the discovery and manual-example tests. These land together because `TestToolSchemaManualSync`, the category tests in both directions and the manual-name audit test need them in one commit.

All five tasks are **batch 3** and run in order G1→G5 after A8, A9 and A10 (they call `reference.Search`, `service.Project/Check/Run`).

### Task G1: `tools.ExecuteWasBas` check, run and docs

**Files:**
- Create: `internal/tools/wasbas.go`
- Test: `internal/tools/wasbas_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/tools/wasbas_test.go`
```go
package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/config"
)

// wasbasTestOut holds every answer field of the wasbas tool that the tests read.
type wasbasTestOut struct {
	Status          string           `json:"status"`
	Code            string           `json:"code"`
	Message         string           `json:"message"`
	Operation       string           `json:"operation"`
	Path            string           `json:"path"`
	Entry           string           `json:"entry"`
	OK              bool             `json:"ok"`
	Errors          int              `json:"errors"`
	Diagnostics     []wasbasTestDiag `json:"diagnostics"`
	Stop            string           `json:"stop"`
	Stdout          string           `json:"stdout"`
	StdoutBytes     int              `json:"stdout_bytes"`
	StdoutTruncated bool             `json:"stdout_truncated"`
	Steps           int64            `json:"steps"`
	Screen          string           `json:"screen"`
	Error           *wasbasTestError `json:"error"`
	Results         []wasbasTestHit  `json:"results"`
	Truncated       bool             `json:"truncated"`
	Project         string           `json:"project"`
	ManifestCreated bool             `json:"manifest_created"`
	Note            string           `json:"note"`
}

type wasbasTestDiag struct {
	Code       string `json:"code"`
	Severity   string `json:"severity"`
	File       string `json:"file"`
	Line       int    `json:"line"`
	Col        int    `json:"col"`
	Message    string `json:"message"`
	SourceLine string `json:"source_line"`
}

type wasbasTestError struct {
	Number     int    `json:"number"`
	Message    string `json:"message"`
	File       string `json:"file"`
	Line       int    `json:"line"`
	SourceLine string `json:"source_line"`
}

type wasbasTestHit struct {
	Kind      string `json:"kind"`
	Name      string `json:"name"`
	Title     string `json:"title"`
	Signature string `json:"signature"`
	Doc       string `json:"doc"`
}

// wasbasCall runs one request and decodes the answer, which must be one valid UTF-8 JSON object.
func wasbasCall(t *testing.T, cfg *config.Config, req WasBasRequest) (wasbasTestOut, VirtualDesktopExecution) {
	t.Helper()
	exec := ExecuteWasBas(context.Background(), cfg, req)
	if !utf8.ValidString(exec.Output) {
		t.Fatalf("the answer is not valid UTF-8: %q", exec.Output)
	}
	var out wasbasTestOut
	if err := json.Unmarshal([]byte(exec.Output), &out); err != nil {
		t.Fatalf("the answer is not one JSON object: %v\n%s", err, exec.Output)
	}
	return out, exec
}

// wasbasProgram joins source lines and ends them with a newline.
func wasbasProgram(lines ...string) string {
	return strings.Join(lines, "\n") + "\n"
}

// Exit criterion 2 of Part 0: run with stdin returns stdout and runtime error 11 at a known line.
func TestWasBasRunReturnsStdoutAndTheRuntimeErrorLine(t *testing.T) {
	code := wasbasProgram(
		"Dim name As String",
		"Dim d As Integer",
		`Input "Name"; name`,
		`Input "Divisor"; d`,
		`Print "Hello "; name`,
		"Print 100 \x5c d",
		`Print "after"`,
	)
	out, exec := wasbasCall(t, nil, WasBasRequest{Operation: "run", Code: code, Stdin: []string{"Ada", "0"}})
	if out.Status != "ok" || out.Operation != "run" || out.Stop != "error" || out.Path != "main.bas" || out.Entry != "main.bas" || exec.Event != nil {
		t.Fatalf("run = %s", exec.Output)
	}
	if out.Stdout != "Name? Ada\nDivisor? 0\nHello Ada\n" || out.StdoutTruncated || out.Steps <= 0 {
		t.Fatalf("stdout = %q (truncated %v, steps %d)", out.Stdout, out.StdoutTruncated, out.Steps)
	}
	e := out.Error
	if e == nil || e.Number != 11 || e.Message != "Division by zero" || e.File != "main.bas" || e.Line != 6 || e.SourceLine != "Print 100 \x5c d" {
		t.Fatalf("error = %+v in %s", e, exec.Output)
	}
	if out.Screen != "" || len(out.Diagnostics) != 0 {
		t.Fatalf("a console run that compiles has no screen and no diagnostics: %s", exec.Output)
	}
}

func TestWasBasRunPassesKeysAndSeedAndShowsOnlyATouchedScreen(t *testing.T) {
	// seed mod one day is the virtual clock start (Part 0 P2-5), so Timer reads 1.5 seconds; InKey takes the first key.
	code := wasbasProgram("Dim k As String", "k = InKey", "Locate 2, 3", "Print k; Timer")
	out, exec := wasbasCall(t, nil, WasBasRequest{Operation: "run", Code: code, Keys: "xy", Seed: wasbasDayMs + 1500})
	if out.Status != "ok" || out.Stop != "done" || !strings.Contains(out.Stdout, "x 1.5") || !strings.Contains(out.Screen, "x 1.5") {
		t.Fatalf("keys and seed = %s", exec.Output)
	}
	out, exec = wasbasCall(t, nil, WasBasRequest{Operation: "run", Code: wasbasProgram(`Print "hi"`)})
	if out.Stop != "done" || out.Stdout != "hi\n" || strings.Contains(exec.Output, `"screen"`) {
		t.Fatalf("an untouched screen must not be in the answer: %s", exec.Output)
	}
}

func TestWasBasStartMsIsTheSeedModOneDay(t *testing.T) {
	for seed, want := range map[int64]int64{0: 0, 1500: 1500, wasbasDayMs + 5: 5, -1: wasbasDayMs - 1} {
		if got := wasbasStartMs(seed); got != want {
			t.Errorf("wasbasStartMs(%d) = %d, want %d", seed, got, want)
		}
	}
}

func TestWasBasRunKeepsTheHeadAndTailOfLongOutput(t *testing.T) {
	code := wasbasProgram("Dim i As Integer", "For i = 1 To 3000", `    Print "line"; i`, "Next")
	out, exec := wasbasCall(t, nil, WasBasRequest{Operation: "run", Code: code, OutputBudget: 40000})
	if out.Status != "ok" || out.Stop != "done" || !out.StdoutTruncated || out.StdoutBytes <= wasbasStdoutHead+wasbasStdoutTail {
		t.Fatalf("long run = %.400s", exec.Output)
	}
	if !strings.HasPrefix(out.Stdout, "line 1\nline 2\n") || !strings.HasSuffix(out.Stdout, "line 3000\n") || !strings.Contains(out.Stdout, "bytes omitted") {
		t.Fatalf("stdout = %.200q ... %.200q", out.Stdout, out.Stdout[max(0, len(out.Stdout)-200):])
	}
	if len(out.Stdout) > wasbasStdoutHead+wasbasStdoutTail+64 || len(exec.Output) > wasbasBudget(40000) {
		t.Fatalf("stdout %d bytes, answer %d bytes", len(out.Stdout), len(exec.Output))
	}
}

func TestWasBasCheckReportsDiagnosticsWithTheSourceLine(t *testing.T) {
	out, exec := wasbasCall(t, nil, WasBasRequest{Operation: "check", Code: wasbasProgram("' check demo", "Print b")})
	if out.Status != "ok" || out.Operation != "check" || out.OK || out.Errors < 1 || len(out.Diagnostics) < 1 {
		t.Fatalf("check = %s", exec.Output)
	}
	d := out.Diagnostics[0]
	if d.Code != "WB2001" || d.Severity != "error" || d.File != "main.bas" || d.Line != 2 || d.Col != 7 || d.SourceLine != "Print b" || !strings.Contains(d.Message, "'b'") {
		t.Fatalf("diagnostic = %+v", d)
	}
	// With code, path only names the file; nothing is read from a workspace.
	out, exec = wasbasCall(t, nil, WasBasRequest{Operation: "check", Code: wasbasProgram(`Print "hi"`), Path: "hello.bas"})
	if out.Status != "ok" || !out.OK || out.Errors != 0 || out.Entry != "hello.bas" || out.Path != "hello.bas" || len(out.Diagnostics) != 0 {
		t.Fatalf("clean check = %s", exec.Output)
	}
	// A program that does not compile runs nothing and reports its diagnostics.
	out, exec = wasbasCall(t, nil, WasBasRequest{Operation: "run", Code: wasbasProgram("Print b")})
	if out.Status != "ok" || out.Stop != "compile_error" || out.Error != nil || len(out.Diagnostics) < 1 || out.Diagnostics[0].Code != "WB2001" || out.Diagnostics[0].SourceLine != "Print b" {
		t.Fatalf("run of a broken program = %s", exec.Output)
	}
}

func TestWasBasDocsSearchesTheReference(t *testing.T) {
	out, exec := wasbasCall(t, nil, WasBasRequest{Operation: "docs", Query: "Mid", Limit: 3})
	if out.Status != "ok" || out.Operation != "docs" || len(out.Results) < 1 || len(out.Results) > 3 {
		t.Fatalf("docs Mid = %s", exec.Output)
	}
	if hit := out.Results[0]; hit.Kind != "builtin" || hit.Name != "Mid" || !strings.HasPrefix(hit.Signature, "Mid(") || hit.Doc == "" {
		t.Fatalf("first hit = %+v", hit)
	}
	out, exec = wasbasCall(t, nil, WasBasRequest{Operation: "docs"})
	if out.Status != "ok" || len(out.Results) < 18 || out.Results[0].Kind != "topic" || out.Results[0].Name != "program" || out.Results[0].Title == "" || out.Results[0].Doc != "" || out.Note == "" {
		t.Fatalf("topic list = %s", exec.Output)
	}
}

func TestWasBasRejectsMalformedRequests(t *testing.T) {
	for name, req := range map[string]WasBasRequest{
		"no operation":      {},
		"unknown operation": {Operation: "export", Code: "Print 1"},
		"run without code":  {Operation: "run"},
		"check blank path":  {Operation: "check", Path: "   "},
		"long query":        {Operation: "docs", Query: strings.Repeat("a", wasbasMaxQuery+1)},
	} {
		out, exec := wasbasCall(t, nil, req)
		if out.Status != "error" || out.Code != "invalid_request" || out.Message == "" || exec.Event != nil {
			t.Errorf("%s: %s", name, exec.Output)
		}
	}
}

func TestWasBasAnswersStayWithinTheBudget(t *testing.T) {
	var many []string
	for i := 1; i <= 200; i++ {
		many = append(many, fmt.Sprintf("Print v%d", i))
	}
	long := wasbasProgram("Dim i As Integer", "For i = 1 To 3000", `    Print "line"; i`, "Next")
	requests := []WasBasRequest{
		{Operation: "run", Code: long},
		{Operation: "check", Code: wasbasProgram(many...)},
		{Operation: "run", Code: wasbasProgram(many...)},
		{Operation: "docs"},
		{Operation: "docs", Query: "Print", Limit: 25},
	}
	for _, budget := range []int{0, 100, 1500, 2500} {
		for _, req := range requests {
			req.OutputBudget = budget
			out, exec := wasbasCall(t, nil, req)
			if len(exec.Output) > wasbasBudget(budget) || out.Status != "ok" {
				t.Errorf("budget %d, %s: %d bytes (limit %d): %.300s", budget, req.Operation, len(exec.Output), wasbasBudget(budget), exec.Output)
			}
		}
	}
}
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/tools -run '(?i)wasbas' -count=1
```
Expected: FAIL, build error in `wasbas_test.go`: `undefined: ExecuteWasBas` and `undefined: WasBasRequest` (plus the other `wasbas*` names).

- [ ] **Step 3: Implement check, run and docs**

File: `internal/tools/wasbas.go`
```go
package tools

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
)

// The wasbas tool checks and runs WasBas BASIC programs headless (interpreter L1 through internal/wasbas/service),
// searches the language reference, saves .bas files below WasBas/ in the desktop workspace and opens them in the
// WasBas app. check, run and docs on inline code are pure computation; path reads need the desktop, save and open
// also its write gates (Part 0 P2-23, wasbas_workspace.go). Of WasBas, the tools package imports only service and
// reference (Part 0 section 3), so project and diagnostic values are used through the service results.

// Answer budget: the agent's inline floor (used when the caller passes none), the slack kept free for the wrapper the
// agent puts around an answer, and the smallest budget the answers are shaped for.
const (
	wasbasDefaultBudget = 6000
	wasbasBudgetSlack   = 600
	wasbasMinBudget     = 1500
)

// Answer shapes: stdout keeps its first 12 KB and last 4 KB (spec section 13); diagnostics, source excerpts,
// messages, queries and reference pages are clipped so that one answer stays readable.
const (
	wasbasStdoutHead   = 12 << 10
	wasbasStdoutTail   = 4 << 10
	wasbasMaxDiags     = 50
	wasbasLineRunes    = 200
	wasbasMessageRunes = 300
	wasbasMaxQuery     = 256
	wasbasDocRunes     = 1200
)

// Time limits: the default and the largest run time limit (spec section 13), the extra time a run may spend waiting
// for a run slot and compiling (Part 0 P2-17), the bound of a check, and one day of virtual clock in ms (P2-5).
const (
	wasbasDefaultTimeout = 5 * time.Second
	wasbasMaxTimeoutMs   = 30_000
	wasbasRunSlack       = 20 * time.Second
	wasbasCheckTimeout   = 20 * time.Second
	wasbasDayMs          = 86_400_000
)

// wasbasNamePattern is the project folder name rule of Part 0 P2-13; a trailing dot or space is refused separately.
var wasbasNamePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$`)

// WasBasRequest is a decoded wasbas tool call. Code is inline source; Path names a .bas file or a project folder below
// WasBas/ (for save: the .bas file to write; next to Code it only names the file). Stdin holds the lines for Input and
// Line Input, Keys the InKey queue; MaxSteps, TimeoutMs and Seed (the virtual clock start) tune run. Query and Limit
// belong to docs. OutputBudget is the agent's inline limit in bytes (0 = 6,000).
type WasBasRequest struct {
	Operation    string
	Code         string
	Path         string
	Stdin        []string
	Keys         string
	MaxSteps     int64
	TimeoutMs    int
	Seed         int64
	Query        string
	Limit        int
	OutputBudget int
}

// ExecuteWasBas runs the wasbas tool. Output is one JSON object whose status is ok, error or policy_denied; open also
// carries the desktop event that opens the app. The answer never exceeds the budget derived from OutputBudget.
func ExecuteWasBas(ctx context.Context, cfg *config.Config, req WasBasRequest) (result VirtualDesktopExecution) {
	if ctx == nil {
		ctx = context.Background()
	}
	budget := wasbasBudget(req.OutputBudget)
	defer func() {
		if len(result.Output) > budget {
			result = wasbasFailure("error", "output_budget_exceeded", "The answer did not fit the inline budget.")
		}
	}()
	switch strings.ToLower(strings.TrimSpace(req.Operation)) {
	case "check":
		return wasbasCheck(ctx, cfg, req, budget)
	case "run":
		return wasbasRun(ctx, cfg, req, budget)
	case "docs":
		return wasbasDocs(req, budget)
	default:
		return wasbasFailure("error", "invalid_request", "operation must be check, run, docs, save or open.")
	}
}

// ---- requests and failures ------------------------------------------------------------------------------------

// wasbasError is a failure answer that travels as an error from the loaders to the operation.
type wasbasError struct {
	status  string
	code    string
	message string
}

func (e *wasbasError) Error() string { return e.message }

func wasbasErr(status, code, message string) error {
	return &wasbasError{status: status, code: code, message: message}
}

// wasbasErrorResult turns a loader error or a service.RequestError (bad_path, no_entry, too_many_files, too_large)
// into the failure answer.
func wasbasErrorResult(err error) VirtualDesktopExecution {
	var we *wasbasError
	if errors.As(err, &we) {
		return wasbasFailure(we.status, we.code, we.message)
	}
	var re *service.RequestError
	if errors.As(err, &re) {
		return wasbasFailure("error", re.Code, wasbasClipRunes(re.Message, wasbasMessageRunes))
	}
	return wasbasFailure("error", "wasbas_failed", "WasBas could not handle this request.")
}

// wasbasSource is what a check or run works on: the project files and the path the answer shows (the workspace path,
// or the file name of inline code).
type wasbasSource struct {
	files []service.File
	path  string
}

// wasbasSources builds the files of a check or run. Inline code wins (path then only names the file); otherwise path
// names a .bas file or a project folder in the desktop workspace.
func wasbasSources(ctx context.Context, cfg *config.Config, req WasBasRequest) (wasbasSource, error) {
	if req.Code != "" {
		name := wasbasInlineName(req.Path)
		return wasbasSource{files: []service.File{{Path: name, Text: req.Code}}, path: name}, nil
	}
	if strings.TrimSpace(req.Path) == "" {
		return wasbasSource{}, wasbasErr("error", "invalid_request", "check and run need code (the BASIC source) or path (a .bas file or project folder below WasBas/).")
	}
	return wasbasSource{}, wasbasErr("error", "invalid_request", "Reading path from the desktop workspace is not available yet; pass the source as code.")
}

// wasbasInlineName is the file name of inline code: the base name of path when it is a valid .bas name, else main.bas.
func wasbasInlineName(raw string) string {
	base := path.Base(strings.ReplaceAll(strings.TrimSpace(raw), "\x5c", "/"))
	if wasbasIsBas(base) && wasbasNamePattern.MatchString(base) {
		return base
	}
	return "main.bas"
}

// wasbasIsBas reports a name that ends in .bas (any case).
func wasbasIsBas(p string) bool {
	return len(p) > len(".bas") && strings.EqualFold(p[len(p)-len(".bas"):], ".bas")
}

// ---- check ----------------------------------------------------------------------------------------------------

type wasbasDiagOut struct {
	Code       string `json:"code"`
	Severity   string `json:"severity"`
	File       string `json:"file,omitempty"`
	Line       int    `json:"line"`
	Col        int    `json:"col"`
	Message    string `json:"message"`
	SourceLine string `json:"source_line,omitempty"`
}

type wasbasCheckOut struct {
	Status      string          `json:"status"`
	Operation   string          `json:"operation"`
	Path        string          `json:"path"`
	Entry       string          `json:"entry"`
	OK          bool            `json:"ok"`
	Errors      int             `json:"errors"`
	Warnings    int             `json:"warnings"`
	Diagnostics []wasbasDiagOut `json:"diagnostics"`
	Truncated   bool            `json:"truncated,omitempty"`
	Note        string          `json:"note,omitempty"`
}

// wasbasCheck compiles the project without running it and reports every diagnostic with its source line.
func wasbasCheck(ctx context.Context, cfg *config.Config, req WasBasRequest, budget int) VirtualDesktopExecution {
	src, err := wasbasSources(ctx, cfg, req)
	if err != nil {
		return wasbasErrorResult(err)
	}
	p, err := service.Project(src.files, "")
	if err != nil {
		return wasbasErrorResult(err)
	}
	cctx, cancel := context.WithTimeout(ctx, wasbasCheckTimeout)
	defer cancel()
	resp := service.Check(cctx, p)
	lines := wasbasLines{}
	diags := make([]wasbasDiagOut, 0, len(resp.Diagnostics))
	errs, warns := 0, 0
	for _, d := range resp.Diagnostics {
		switch d.Severity {
		case "error":
			errs++
		case "warning":
			warns++
		}
		diags = append(diags, wasbasDiagOut{Code: d.Code, Severity: d.Severity, File: d.File, Line: d.Range.Start.Line, Col: d.Range.Start.Col, Message: wasbasClipRunes(d.Message, wasbasMessageRunes), SourceLine: lines.line(src.files, d.File, d.Range.Start.Line)})
	}
	keep, excerpts := min(len(diags), wasbasMaxDiags), true
	build := func() any {
		out := wasbasCheckOut{Status: "ok", Operation: "check", Path: src.path, Entry: resp.Entry, OK: errs == 0, Errors: errs, Warnings: warns, Diagnostics: make([]wasbasDiagOut, 0, keep)}
		for _, d := range diags[:keep] {
			if !excerpts {
				d.SourceLine = ""
			}
			out.Diagnostics = append(out.Diagnostics, d)
		}
		if keep < len(diags) {
			out.Truncated = true
			out.Note = fmt.Sprintf("%d more diagnostics are not shown; fix the first ones and check again.", len(diags)-keep)
		}
		return out
	}
	limit := func(n int) func() { return func() { keep = min(keep, n) } }
	return wasbasFit(budget, build, limit(20), limit(10), func() { excerpts = false }, limit(5), limit(1), limit(0))
}

// ---- run ------------------------------------------------------------------------------------------------------

type wasbasRunErrorOut struct {
	Number     int    `json:"number"`
	Message    string `json:"message"`
	File       string `json:"file,omitempty"`
	Line       int    `json:"line,omitempty"`
	Col        int    `json:"col,omitempty"`
	SourceLine string `json:"source_line,omitempty"`
}

type wasbasRunOut struct {
	Status           string             `json:"status"`
	Operation        string             `json:"operation"`
	Path             string             `json:"path"`
	Entry            string             `json:"entry"`
	Stop             string             `json:"stop"`
	ExitCode         int                `json:"exit_code"`
	Stdout           string             `json:"stdout"`
	StdoutBytes      int                `json:"stdout_bytes"`
	StdoutTruncated  bool               `json:"stdout_truncated"`
	Screen           string             `json:"screen,omitempty"`
	ScreenOmitted    bool               `json:"screen_omitted,omitempty"`
	Error            *wasbasRunErrorOut `json:"error,omitempty"`
	Steps            int64              `json:"steps"`
	VirtualMs        int64              `json:"virtual_ms"`
	Diagnostics      []wasbasDiagOut    `json:"diagnostics,omitempty"`
	DiagnosticsTotal int                `json:"diagnostics_total,omitempty"`
	Note             string             `json:"note,omitempty"`
}

// wasbasRun compiles the project to IR and runs it headless on the interpreter (no chaos), holding one of the two run
// slots that the HTTP API shares (Part 0 P2-17). stdout keeps its head and tail; the screen is shown only when the
// program touched it; compile diagnostics come only when the program does not build.
func wasbasRun(ctx context.Context, cfg *config.Config, req WasBasRequest, budget int) VirtualDesktopExecution {
	src, err := wasbasSources(ctx, cfg, req)
	if err != nil {
		return wasbasErrorResult(err)
	}
	p, err := service.Project(src.files, "")
	if err != nil {
		return wasbasErrorResult(err)
	}
	timeout := wasbasDefaultTimeout
	if req.TimeoutMs > 0 {
		timeout = time.Duration(min(req.TimeoutMs, wasbasMaxTimeoutMs)) * time.Millisecond
	}
	rctx, cancel := context.WithTimeout(ctx, timeout+wasbasRunSlack)
	defer cancel()
	resp := service.Run(rctx, p, service.RunOptions{Stdin: req.Stdin, Keys: req.Keys, MaxSteps: max(req.MaxSteps, 0), Timeout: timeout, StartMs: wasbasStartMs(req.Seed)})
	if resp.Status == "busy" {
		return wasbasFailure("error", "busy", "Both WasBas run slots are busy; try again in a moment.")
	}
	lines := wasbasLines{}
	var runErr *wasbasRunErrorOut
	if e := resp.Error; e != nil {
		runErr = &wasbasRunErrorOut{Number: e.Number, Message: wasbasClipRunes(e.Message, wasbasMessageRunes), File: e.File, Line: e.Line, Col: e.Col, SourceLine: lines.line(src.files, e.File, e.Line)}
	}
	var diags []wasbasDiagOut
	if resp.Status == "compile_error" {
		for _, d := range resp.Diagnostics {
			diags = append(diags, wasbasDiagOut{Code: d.Code, Severity: d.Severity, File: d.File, Line: d.Range.Start.Line, Col: d.Range.Start.Col, Message: wasbasClipRunes(d.Message, wasbasMessageRunes), SourceLine: lines.line(src.files, d.File, d.Range.Start.Line)})
		}
	}
	screen := ""
	if resp.ScreenTouched {
		screen = resp.Screen
	}
	head, tail, keep, showScreen := wasbasStdoutHead, wasbasStdoutTail, min(len(diags), 20), true
	build := func() any {
		stdout, truncated := wasbasHeadTail(resp.Stdout, head, tail)
		out := wasbasRunOut{Status: "ok", Operation: "run", Path: src.path, Entry: p.Entry, Stop: resp.Status, ExitCode: resp.ExitCode, Stdout: stdout, StdoutBytes: len(resp.Stdout), StdoutTruncated: truncated, Error: runErr, Steps: resp.Steps, VirtualMs: resp.VirtualMs}
		if showScreen {
			out.Screen = screen
		} else {
			out.ScreenOmitted = screen != ""
		}
		if len(diags) > 0 {
			out.Diagnostics = diags[:keep]
			out.DiagnosticsTotal = len(diags)
		}
		out.Note = wasbasRunNote(resp.Status, truncated, out.ScreenOmitted, keep < len(diags))
		return out
	}
	cut := func(h, t int) func() { return func() { head, tail = min(head, h), min(tail, t) } }
	diagLimit := func(n int) func() { return func() { keep = min(keep, n) } }
	return wasbasFit(budget, build, diagLimit(10), cut(6<<10, 2<<10), cut(3<<10, 1<<10), cut(1536, 512), func() { showScreen = false }, cut(768, 256), diagLimit(3), cut(256, 128), cut(0, 0), diagLimit(0))
}

// wasbasRunNote explains a stop other than a plain end and says what the answer left out.
func wasbasRunNote(stop string, stdoutCut, screenCut, diagsCut bool) string {
	var notes []string
	switch stop {
	case "error":
		notes = append(notes, "The program stopped with a runtime error (see error).")
	case "compile_error":
		notes = append(notes, "The program does not compile (see diagnostics); nothing ran.")
	case "input_exhausted":
		notes = append(notes, "The program asked for more input than stdin had; pass one stdin line per Input.")
	case "step_limit":
		notes = append(notes, "The program hit the step limit (max_steps); it may loop forever.")
	case "time_limit":
		notes = append(notes, "The program hit the time limit (timeout_ms); it may loop forever.")
	case "output_limit":
		notes = append(notes, "The program printed more than the output limit (1 MiB).")
	case "memory_limit":
		notes = append(notes, "The program used more memory than allowed.")
	case "frame_limit":
		notes = append(notes, "The program hit the frame limit.")
	case "internal_error":
		notes = append(notes, "The interpreter failed; this is a WasBas bug, not a program error.")
	}
	if stdoutCut {
		notes = append(notes, "stdout shows its head and tail only (stdout_bytes is the full size).")
	}
	if screenCut {
		notes = append(notes, "The final screen was left out to fit.")
	}
	if diagsCut {
		notes = append(notes, "Not every diagnostic is shown (diagnostics_total); fix the first ones and run again.")
	}
	return strings.Join(notes, " ")
}

// wasbasHeadTail keeps the first head and the last tail bytes of s, cut at character boundaries, with a marker that
// counts the bytes in between. The flag is false when s fits.
func wasbasHeadTail(s string, head, tail int) (string, bool) {
	if len(s) <= head+tail {
		return s, false
	}
	for head > 0 && !utf8.RuneStart(s[head]) {
		head--
	}
	start := len(s) - tail
	for start < len(s) && !utf8.RuneStart(s[start]) {
		start++
	}
	return s[:head] + fmt.Sprintf("\n[... %d bytes omitted ...]\n", start-head) + s[start:], true
}

// wasbasStartMs is the virtual clock start of a run: seed mod one day, never negative (Part 0 P2-5).
func wasbasStartMs(seed int64) int64 {
	ms := seed % wasbasDayMs
	if ms < 0 {
		ms += wasbasDayMs
	}
	return ms
}

// ---- docs -----------------------------------------------------------------------------------------------------

type wasbasHitOut struct {
	Kind      string `json:"kind"`
	Name      string `json:"name"`
	Title     string `json:"title,omitempty"`
	Signature string `json:"signature,omitempty"`
	Doc       string `json:"doc,omitempty"`
	Example   string `json:"example,omitempty"`
}

type wasbasDocsOut struct {
	Status    string         `json:"status"`
	Operation string         `json:"operation"`
	Query     string         `json:"query"`
	Returned  int            `json:"returned"`
	Results   []wasbasHitOut `json:"results"`
	Truncated bool           `json:"truncated,omitempty"`
	Note      string         `json:"note,omitempty"`
}

// wasbasDocs searches the builtin reference and the language topics (reference.Search). An empty query lists the
// topics by id and title only.
func wasbasDocs(req WasBasRequest, budget int) VirtualDesktopExecution {
	query := strings.TrimSpace(req.Query)
	if utf8.RuneCountInString(query) > wasbasMaxQuery {
		return wasbasFailure("error", "invalid_request", fmt.Sprintf("query is longer than %d characters.", wasbasMaxQuery))
	}
	hits := reference.Search(query, max(req.Limit, 0))
	if query == "" {
		keep := len(hits)
		build := func() any {
			out := wasbasDocsOut{Status: "ok", Operation: "docs", Returned: keep, Results: make([]wasbasHitOut, 0, keep), Truncated: keep < len(hits), Note: "These are the language topics. Ask again with query set to a topic id, a keyword or a builtin name (for example Mid or InKey) to read the page."}
			for _, h := range hits[:keep] {
				out.Results = append(out.Results, wasbasHitOut{Kind: h.Kind, Name: h.Name, Title: h.Title})
			}
			return out
		}
		return wasbasFit(budget, build, func() { keep = min(keep, 10) }, func() { keep = min(keep, 5) })
	}
	keep, docRunes, examples := len(hits), wasbasDocRunes, true
	build := func() any {
		out := wasbasDocsOut{Status: "ok", Operation: "docs", Query: query, Returned: keep, Results: make([]wasbasHitOut, 0, keep)}
		shortened := false
		for _, h := range hits[:keep] {
			hit := wasbasHitOut{Kind: h.Kind, Name: h.Name, Title: h.Title, Signature: h.Signature, Doc: wasbasClipRunes(h.Doc, docRunes)}
			if examples {
				hit.Example = wasbasClipRunes(h.Example, docRunes)
			}
			shortened = shortened || hit.Doc != h.Doc || hit.Example != h.Example
			out.Results = append(out.Results, hit)
		}
		switch {
		case len(hits) == 0:
			out.Note = "Nothing matched. Try a builtin name (Mid, InKey, Rnd), a keyword (For, Select) or a topic id (procedures, arrays); an empty query lists the topics."
		case keep < len(hits) || shortened:
			out.Truncated = true
			out.Note = "Results were shortened to fit; ask for one name at a time (limit 1) to read a whole page."
		}
		return out
	}
	return wasbasFit(budget, build, func() { docRunes = 400 }, func() { examples = false }, func() { keep = min(keep, 5) }, func() { docRunes = 150 }, func() { keep = min(keep, 2) }, func() { keep = min(keep, 1) })
}

// ---- answers --------------------------------------------------------------------------------------------------

// wasbasLines splits project files into lines on first use, for the source excerpts of diagnostics and runtime errors.
type wasbasLines map[string][]string

// line returns line n (1-based) of file, trimmed and clipped, or "" when there is none.
func (l wasbasLines) line(files []service.File, file string, n int) string {
	if file == "" || n < 1 {
		return ""
	}
	lines, seen := l[file]
	if !seen {
		for _, f := range files {
			if f.Path == file {
				lines = strings.Split(strings.ReplaceAll(f.Text, "\r\n", "\n"), "\n")
				break
			}
		}
		l[file] = lines
	}
	if n > len(lines) {
		return ""
	}
	return wasbasClipRunes(strings.TrimSpace(lines[n-1]), wasbasLineRunes)
}

func wasbasBudget(requested int) int {
	if requested <= 0 {
		requested = wasbasDefaultBudget
	}
	return max(requested-wasbasBudgetSlack, wasbasMinBudget)
}

// wasbasEncode writes v as one line of JSON without HTML escaping, so that BASIC comparisons keep < and > readable.
func wasbasEncode(v any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return `{"status":"error","code":"wasbas_failed","message":"result could not be encoded"}`
	}
	return strings.TrimRight(buf.String(), "\n")
}

// wasbasFit encodes the answer and applies the shortening steps one after the other until it fits the budget.
func wasbasFit(budget int, build func() any, steps ...func()) VirtualDesktopExecution {
	out := wasbasEncode(build())
	for _, step := range steps {
		if len(out) <= budget {
			break
		}
		step()
		out = wasbasEncode(build())
	}
	return VirtualDesktopExecution{Output: out}
}

type wasbasFailureOut struct {
	Status  string `json:"status"`
	Code    string `json:"code"`
	Message string `json:"message"`
}

func wasbasFailure(status, code, message string) VirtualDesktopExecution {
	return VirtualDesktopExecution{Output: wasbasEncode(wasbasFailureOut{Status: status, Code: code, Message: message})}
}

// wasbasClipRunes keeps at most maxRunes characters of s (the last one becomes an ellipsis when s is cut).
func wasbasClipRunes(s string, maxRunes int) string {
	s = strings.ToValidUTF8(s, string(utf8.RuneError))
	if maxRunes <= 0 {
		return ""
	}
	if utf8.RuneCountInString(s) <= maxRunes {
		return s
	}
	return string([]rune(s)[:maxRunes-1]) + "…"
}
```

- [ ] **Step 4: Run the tests and see them pass**

```bash
go test ./internal/tools -run '(?i)wasbas' -count=1
```
Expected: `ok  	aurago/internal/tools`. All eight `TestWasBas*` tests pass.

- [ ] **Step 5: Format and vet**

```bash
gofmt -l internal/tools/wasbas.go internal/tools/wasbas_test.go
go vet ./internal/tools
```
Expected: no output from either command.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): agent tool core with check, run and docs" -- internal/tools/wasbas.go internal/tools/wasbas_test.go
```
Expected: detect-changes lists only the two new files, and `partial`/`truncated` are not true (re-run otherwise). The commit succeeds with exactly these two paths.

### Task G2: Workspace paths, save, open and gates

**Files:**
- Create: `internal/tools/wasbas_workspace.go`
- Modify: `internal/tools/wasbas.go`
- Test: `internal/tools/wasbas_workspace_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/tools/wasbas_workspace_test.go`
```go
package tools

import (
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/config"
	"aurago/internal/wasbas/project"
)

// The tools package may not import internal/wasbas/project (Part 0 section 3), so it mirrors the project limits.
func TestWasBasWorkspaceLimitsMatchTheProjectPackage(t *testing.T) {
	if wasbasMaxFiles != project.MaxFiles || wasbasMaxSourceBytes != project.MaxSourceBytes || wasbasMaxManifestBytes != project.MaxManifestBytes || wasbasManifestName != project.ManifestName {
		t.Fatal("the wasbas tool limits drifted from internal/wasbas/project")
	}
}

func TestWasBasWorkspacePathStaysBelowWasBas(t *testing.T) {
	for _, tc := range []struct{ raw, want string }{
		{"WasBas/demo", "WasBas/demo"},
		{"wasbas/demo/src/main.bas", "WasBas/demo/src/main.bas"},
		{" /WasBas/demo/ ", "WasBas/demo"},
		{"WasBas\x5cdemo\x5cmain.bas", "WasBas/demo/main.bas"},
		{"WasBas/my demo_1.2-x/a b.bas", "WasBas/my demo_1.2-x/a b.bas"},
	} {
		got, segs, err := wasbasWorkspacePath(tc.raw)
		if err != nil || got != tc.want || len(segs) < 2 || segs[0] != "WasBas" {
			t.Errorf("%q = %q %v %v, want %q", tc.raw, got, segs, err, tc.want)
		}
	}
	for _, raw := range []string{"", "demo/main.bas", "WasBas", "WasBas/", "Other/WasBas/demo", "WasBas/../x.bas", "WasBas/demo/../../x.bas", "WasBas/./demo", "WasBas/demo /main.bas", "WasBas/demo./x.bas", "WasBas/-demo", "WasBas/demo//main.bas", "C:/WasBas/demo", "WasBas/de\x00mo", "//server/WasBas/demo"} {
		if got, _, err := wasbasWorkspacePath(raw); err == nil {
			t.Errorf("%q was accepted as %q", raw, got)
		}
	}
}

func TestWasBasSaveCreatesTheManifestAndPathsReadTheProject(t *testing.T) {
	cfg := testVirtualDesktopConfig(t)
	code := wasbasProgram(`Print "Hello, WasBas!"`)
	out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "save", Path: "WasBas/hello/src/main.bas", Code: code})
	if out.Status != "ok" || out.Operation != "save" || !out.ManifestCreated || out.Project != "WasBas/hello" || out.Entry != "src/main.bas" || exec.Event != nil {
		t.Fatalf("save = %s", exec.Output)
	}
	projectDir := filepath.Join(cfg.VirtualDesktop.WorkspaceDir, "WasBas", "hello")
	manifest, err := os.ReadFile(filepath.Join(projectDir, "wasbas.json"))
	if err != nil || string(manifest) != "{\n  \"entry\": \"src/main.bas\"\n}\n" {
		t.Fatalf("manifest = %q %v", manifest, err)
	}
	if source, err := os.ReadFile(filepath.Join(projectDir, "src", "main.bas")); err != nil || string(source) != code {
		t.Fatalf("source = %q %v", source, err)
	}
	// A second file keeps the manifest, and the answer says which file is the entry.
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "save", Path: "WasBas/hello/src/util.bas", Code: wasbasProgram("' helper")})
	if out.Status != "ok" || out.ManifestCreated || out.Entry != "src/main.bas" || out.Note == "" {
		t.Fatalf("second save = %s", exec.Output)
	}
	if again, _ := os.ReadFile(filepath.Join(projectDir, "wasbas.json")); string(again) != string(manifest) {
		t.Fatalf("the manifest changed: %q", again)
	}
	// run reads the project folder, check reads one file as a one-file project (Part 0 P2-14).
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "run", Path: "WasBas/hello"})
	if out.Status != "ok" || out.Stop != "done" || out.Stdout != "Hello, WasBas!\n" || out.Entry != "src/main.bas" || out.Path != "WasBas/hello" {
		t.Fatalf("run path = %s", exec.Output)
	}
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "check", Path: "wasbas/hello/src/util.bas"})
	if out.Status != "ok" || !out.OK || out.Entry != "util.bas" || out.Path != "WasBas/hello/src/util.bas" {
		t.Fatalf("check file = %s", exec.Output)
	}
	off := testVirtualDesktopConfig(t)
	off.VirtualDesktop.Enabled = false
	if out, exec := wasbasCall(t, off, WasBasRequest{Operation: "run", Code: code}); out.Status != "ok" || out.Stdout != "Hello, WasBas!\n" {
		t.Fatalf("inline code must run without the desktop: %s", exec.Output)
	}
	for _, tc := range []struct {
		cfg    *config.Config
		req    WasBasRequest
		status string
		code   string
	}{
		{off, WasBasRequest{Operation: "run", Path: "WasBas/hello"}, "policy_denied", "desktop_unavailable"},
		{cfg, WasBasRequest{Operation: "run", Path: "WasBas/missing"}, "error", "not_found"},
		{cfg, WasBasRequest{Operation: "check", Path: "Documents/notes.bas"}, "error", "bad_path"},
		{cfg, WasBasRequest{Operation: "run", Path: "WasBas/hello/src"}, "error", "bad_path"},
	} {
		out, exec := wasbasCall(t, tc.cfg, tc.req)
		if out.Status != tc.status || out.Code != tc.code {
			t.Errorf("%s %s = %s, want %s/%s", tc.req.Operation, tc.req.Path, exec.Output, tc.status, tc.code)
		}
	}
}

func TestWasBasSaveAndOpenAreDeniedWhileTheGatesAreClosed(t *testing.T) {
	for _, gate := range []struct {
		name   string
		code   string
		mutate func(*config.Config)
	}{
		{"desktop off", "desktop_unavailable", func(c *config.Config) { c.VirtualDesktop.Enabled = false }},
		{"agent control off", "desktop_agent_control_disabled", func(c *config.Config) { c.VirtualDesktop.AllowAgentControl = false }},
		{"desktop tools disabled", "desktop_agent_control_disabled", func(c *config.Config) { c.Tools.VirtualDesktop.Enabled = false }},
		{"read-only desktop", "desktop_readonly", func(c *config.Config) { c.VirtualDesktop.ReadOnly = true }},
	} {
		cfg := testVirtualDesktopConfig(t)
		gate.mutate(cfg)
		for _, req := range []WasBasRequest{{Operation: "save", Path: "WasBas/gated/main.bas", Code: wasbasProgram("Print 1")}, {Operation: "open", Path: "WasBas/gated"}, {Operation: "open"}} {
			out, exec := wasbasCall(t, cfg, req)
			if out.Status != "policy_denied" || out.Code != gate.code || exec.Event != nil {
				t.Errorf("%s, %s: %s", gate.name, req.Operation, exec.Output)
			}
		}
		if _, err := os.Stat(filepath.Join(cfg.VirtualDesktop.WorkspaceDir, "WasBas")); !os.IsNotExist(err) {
			t.Errorf("%s: save wrote to the workspace (%v)", gate.name, err)
		}
	}
}

func TestWasBasOpenSendsTheOpenAppEvent(t *testing.T) {
	cfg := testVirtualDesktopConfig(t)
	if out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "save", Path: "WasBas/hello/src/main.bas", Code: wasbasProgram(`Print "hi"`)}); out.Status != "ok" {
		t.Fatalf("save = %s", exec.Output)
	}
	for _, tc := range []struct{ path, want string }{
		{"WasBas/hello", "WasBas/hello"},
		{"wasbas/hello/src/main.bas", "WasBas/hello/src/main.bas"},
	} {
		out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "open", Path: tc.path})
		if out.Status != "ok" || out.Path != tc.want || exec.Event == nil || exec.Event.Type != "open_app" || exec.Event.ID == "" {
			t.Fatalf("open %q = %s %+v", tc.path, exec.Output, exec.Event)
		}
		payload, _ := exec.Event.Payload.(map[string]interface{})
		if payload["app_id"] != "wasbas" || payload["path"] != tc.want {
			t.Fatalf("open %q payload = %v", tc.path, payload)
		}
	}
	out, exec := wasbasCall(t, cfg, WasBasRequest{Operation: "open"})
	if out.Status != "ok" || exec.Event == nil {
		t.Fatalf("open without path = %s", exec.Output)
	}
	if payload, _ := exec.Event.Payload.(map[string]interface{}); payload["app_id"] != "wasbas" || payload["path"] != nil {
		t.Fatalf("open without path payload = %v", exec.Event.Payload)
	}
	out, exec = wasbasCall(t, cfg, WasBasRequest{Operation: "open", Path: "WasBas/nothing"})
	if out.Status != "error" || out.Code != "not_found" || exec.Event != nil {
		t.Fatalf("open of a missing project = %s", exec.Output)
	}
}
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/tools -run '(?i)wasbas' -count=1
```
Expected: FAIL, build error in `wasbas_workspace_test.go`: `undefined: wasbasWorkspacePath`, `undefined: wasbasMaxFiles` (and the other workspace constants).

- [ ] **Step 3: Create the workspace side**

File: `internal/tools/wasbas_workspace.go`
```go
package tools

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"sort"
	"strings"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/wasbas/service"
)

// The desktop side of the wasbas tool. Agent paths are workspace paths below WasBas/ (Part 0 P2-23). Reads need the
// virtual desktop; save and open also need agent control, the desktop tools and a writable desktop. A project folder
// is WasBas/<name> (P2-13); a .bas file below WasBas/ is a one-file project whose folder is not read (P2-14).

// Workspace limits. The project limits mirror internal/wasbas/project (a test keeps them equal), because the tools
// package may only import service and reference of WasBas (Part 0 section 3).
const (
	wasbasRoot             = "WasBas"
	wasbasManifestName     = "wasbas.json"
	wasbasMaxFiles         = 200
	wasbasMaxSourceBytes   = 2 << 20
	wasbasMaxManifestBytes = 64 << 10
	wasbasMaxPathBytes     = 240
)

// errWasbasManifestExists stops the conditional manifest write when the project already has one.
var errWasbasManifestExists = errors.New("wasbas: the project already has a manifest")

// wasbasWorkspacePath checks an agent path and returns it canonical (forward slashes, no leading or trailing slash,
// the first segment spelled WasBas, which matches case-insensitively) together with its segments. The segment rules
// follow project.ValidatePath (Part 0 section 4.1); the second segment is a project folder name (P2-13).
func wasbasWorkspacePath(raw string) (string, []string, error) {
	p := strings.ReplaceAll(strings.TrimSpace(raw), "\x5c", "/")
	p = strings.TrimSuffix(strings.TrimPrefix(p, "/"), "/")
	bad := wasbasErr("error", "bad_path", "path must be a workspace path below WasBas/, for example WasBas/hello or WasBas/hello/src/main.bas.")
	if p == "" || len(p) > wasbasMaxPathBytes || !utf8.ValidString(p) || strings.ContainsRune(p, ':') {
		return "", nil, bad
	}
	segs := strings.Split(p, "/")
	if len(segs) < 2 || !strings.EqualFold(segs[0], wasbasRoot) {
		return "", nil, bad
	}
	segs[0] = wasbasRoot
	for _, seg := range segs {
		if seg == "" || seg == "." || seg == ".." || strings.HasSuffix(seg, ".") || strings.HasSuffix(seg, " ") {
			return "", nil, bad
		}
		for _, r := range seg {
			if r < 0x20 || r == 0x7f {
				return "", nil, bad
			}
		}
	}
	if !wasbasNamePattern.MatchString(segs[1]) {
		return "", nil, wasbasErr("error", "bad_path", "The project folder name must start with a letter or digit and use only letters, digits, spaces, '_', '.' and '-' (at most 64 characters).")
	}
	return strings.Join(segs, "/"), segs, nil
}

// wasbasLoad reads the files of a check or run from the workspace: one .bas file as a one-file project, or the .bas
// files of a project folder WasBas/<name> plus its wasbas.json.
func wasbasLoad(ctx context.Context, cfg *config.Config, raw string) (wasbasSource, error) {
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return wasbasSource{}, wasbasErr("policy_denied", "desktop_unavailable", "Reading path needs the virtual desktop (virtual_desktop.enabled); pass the source as code instead.")
	}
	rel, segs, err := wasbasWorkspacePath(raw)
	if err != nil {
		return wasbasSource{}, err
	}
	if !wasbasIsBas(rel) && len(segs) != 2 {
		return wasbasSource{}, wasbasErr("error", "bad_path", "path must name a .bas file or a project folder WasBas/<name>.")
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return wasbasSource{}, wasbasErr("error", "workspace_unavailable", "The desktop workspace is not available.")
	}
	defer release()
	if wasbasIsBas(rel) {
		text, err := wasbasReadText(ctx, svc, rel, wasbasMaxSourceBytes)
		if err != nil {
			return wasbasSource{}, err
		}
		return wasbasSource{files: []service.File{{Path: path.Base(rel), Text: text}}, path: rel}, nil
	}
	return wasbasLoadFolder(ctx, svc, rel)
}

// wasbasLoadFolder lists a project folder and reads its .bas files and wasbas.json. Hidden files and folders (a
// segment that starts with '.') are skipped; counts and sizes are checked before anything is read.
func wasbasLoadFolder(ctx context.Context, svc *desktop.Service, rel string) (wasbasSource, error) {
	entries, _, err := svc.ListFilesRecursive(ctx, rel, 0, 0)
	if err != nil {
		return wasbasSource{}, wasbasErr("error", "not_found", "The project folder "+rel+" does not exist.")
	}
	prefix := rel + "/"
	var names []string
	manifest := false
	total := int64(0)
	for _, entry := range entries {
		if entry.Type != "file" || len(entry.Path) <= len(prefix) || !strings.EqualFold(entry.Path[:len(prefix)], prefix) {
			continue
		}
		inProject := entry.Path[len(prefix):]
		if wasbasHidden(inProject) {
			continue
		}
		switch {
		case inProject == wasbasManifestName:
			if entry.Size > wasbasMaxManifestBytes {
				return wasbasSource{}, wasbasErr("error", "too_large", fmt.Sprintf("%s is larger than %d bytes.", wasbasManifestName, wasbasMaxManifestBytes))
			}
			manifest = true
		case wasbasIsBas(inProject):
			names = append(names, inProject)
			total += entry.Size
			if len(names) > wasbasMaxFiles {
				return wasbasSource{}, wasbasErr("error", "too_many_files", fmt.Sprintf("The project has more than %d .bas files.", wasbasMaxFiles))
			}
			if total > wasbasMaxSourceBytes {
				return wasbasSource{}, wasbasErr("error", "too_large", fmt.Sprintf("The .bas files of the project are larger than %d bytes together.", wasbasMaxSourceBytes))
			}
		}
	}
	if len(names) == 0 {
		return wasbasSource{}, wasbasErr("error", "no_entry", "The project folder "+rel+" has no .bas file.")
	}
	sort.Strings(names)
	files := make([]service.File, 0, len(names)+1)
	if manifest {
		text, err := wasbasReadText(ctx, svc, prefix+wasbasManifestName, wasbasMaxManifestBytes)
		if err != nil {
			return wasbasSource{}, err
		}
		files = append(files, service.File{Path: wasbasManifestName, Text: text})
	}
	read := 0
	for _, name := range names {
		text, err := wasbasReadText(ctx, svc, prefix+name, wasbasMaxSourceBytes-read)
		if err != nil {
			return wasbasSource{}, err
		}
		read += len(text)
		files = append(files, service.File{Path: name, Text: text})
	}
	return wasbasSource{files: files, path: rel}, nil
}

// wasbasReadText reads one workspace file as UTF-8 text of at most limit bytes; a UTF-8 byte order mark is dropped.
// Errors name the workspace path only, never a host path.
func wasbasReadText(ctx context.Context, svc *desktop.Service, rel string, limit int) (string, error) {
	data, _, err := svc.ReadFileBytes(ctx, rel)
	if err != nil {
		return "", wasbasErr("error", "not_found", rel+" could not be read: it is missing, a folder or not a regular file.")
	}
	if len(data) > limit {
		return "", wasbasErr("error", "too_large", fmt.Sprintf("%s is too large (limit %d bytes).", rel, max(limit, 0)))
	}
	if !utf8.Valid(data) {
		return "", wasbasErr("error", "bad_encoding", rel+" is not UTF-8 text.")
	}
	return strings.TrimPrefix(string(data), "\xef\xbb\xbf"), nil
}

// wasbasHidden reports a project-relative path with a segment that starts with a dot.
func wasbasHidden(p string) bool {
	for _, seg := range strings.Split(p, "/") {
		if strings.HasPrefix(seg, ".") {
			return true
		}
	}
	return false
}

// wasbasWriteGate is the gate of save and open (Part 0 P2-23): the desktop, agent control, the desktop tools and a
// desktop that is not read-only.
func wasbasWriteGate(cfg *config.Config) error {
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return wasbasErr("policy_denied", "desktop_unavailable", "save and open need the virtual desktop (virtual_desktop.enabled).")
	}
	if !cfg.VirtualDesktop.AllowAgentControl || !cfg.Tools.VirtualDesktop.Enabled {
		return wasbasErr("policy_denied", "desktop_agent_control_disabled", "save and open need agent control of the desktop (virtual_desktop.allow_agent_control and tools.virtual_desktop.enabled).")
	}
	if cfg.VirtualDesktop.ReadOnly {
		return wasbasErr("policy_denied", "desktop_readonly", "The virtual desktop is read-only (virtual_desktop.readonly).")
	}
	return nil
}

type wasbasSaveOut struct {
	Status          string `json:"status"`
	Operation       string `json:"operation"`
	Path            string `json:"path"`
	Project         string `json:"project"`
	Bytes           int    `json:"bytes"`
	ManifestCreated bool   `json:"manifest_created"`
	Entry           string `json:"entry,omitempty"`
	Message         string `json:"message"`
	Note            string `json:"note,omitempty"`
}

// wasbasSave writes code to a .bas file inside a project folder and, when the folder has no wasbas.json, creates one
// with this file as the entry. An existing manifest is never changed; the answer then names its entry.
func wasbasSave(ctx context.Context, cfg *config.Config, req WasBasRequest) VirtualDesktopExecution {
	if err := wasbasWriteGate(cfg); err != nil {
		return wasbasErrorResult(err)
	}
	if req.Code == "" {
		return wasbasFailure("error", "invalid_request", "save needs code (the source to write) and path (a .bas file inside a project folder, for example WasBas/hello/src/main.bas).")
	}
	rel, segs, err := wasbasWorkspacePath(req.Path)
	if err != nil {
		return wasbasErrorResult(err)
	}
	if len(segs) < 3 || !wasbasIsBas(rel) {
		return wasbasFailure("error", "bad_path", "save needs a .bas file inside a project folder, for example WasBas/hello/src/main.bas.")
	}
	if len(req.Code) > wasbasMaxSourceBytes {
		return wasbasFailure("error", "too_large", fmt.Sprintf("code is larger than %d bytes.", wasbasMaxSourceBytes))
	}
	projectDir, entry := segs[0]+"/"+segs[1], strings.Join(segs[2:], "/")
	if _, err := service.Project([]service.File{{Path: entry, Text: req.Code}}, entry); err != nil {
		return wasbasErrorResult(err)
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return wasbasFailure("error", "workspace_unavailable", "The desktop workspace is not available.")
	}
	defer release()
	if err := svc.WriteFile(ctx, rel, req.Code, desktop.SourceAgent); err != nil {
		return wasbasFailure("error", "write_failed", rel+" could not be written.")
	}
	manifestPath := projectDir + "/" + wasbasManifestName
	out := wasbasSaveOut{Status: "ok", Operation: "save", Path: rel, Project: projectDir, Bytes: len(req.Code)}
	_, err = svc.WriteFileBytesConditional(ctx, manifestPath, []byte(wasbasManifestText(entry)), desktop.SourceAgent, func(state desktop.FileWriteState) error {
		if state.Exists {
			return errWasbasManifestExists
		}
		return nil
	})
	switch {
	case err == nil:
		out.ManifestCreated, out.Entry = true, entry
		out.Message = "Saved " + rel + " and created " + manifestPath + " with this file as the entry."
	case errors.Is(err, errWasbasManifestExists):
		out.Entry = wasbasManifestEntry(ctx, svc, manifestPath)
		out.Message = "Saved " + rel + "."
		if out.Entry != entry {
			out.Note = wasbasEntryNote(out.Entry)
		}
	default:
		out.Message = "Saved " + rel + ", but " + manifestPath + " could not be created."
	}
	return wasbasResult(out, nil)
}

// wasbasManifestText is the manifest of a new project (the layout of Part 0 section 4.5).
func wasbasManifestText(entry string) string {
	quoted, _ := json.Marshal(entry)
	return "{\n  \"entry\": " + string(quoted) + "\n}\n"
}

// wasbasManifestEntry is the entry an existing manifest names, or "" when it names none or cannot be read.
func wasbasManifestEntry(ctx context.Context, svc *desktop.Service, manifestPath string) string {
	text, err := wasbasReadText(ctx, svc, manifestPath, wasbasMaxManifestBytes)
	if err != nil {
		return ""
	}
	var m struct {
		Entry string `json:"entry"`
	}
	if json.Unmarshal([]byte(text), &m) != nil {
		return ""
	}
	return m.Entry
}

// wasbasEntryNote tells the agent that a saved file is not the entry and so does not compile (P1 one-entry rule).
func wasbasEntryNote(entry string) string {
	if entry == "" {
		return "wasbas.json names no entry, so the entry is src/main.bas, else main.bas, else the only .bas file; only the entry compiles."
	}
	return "Only the entry file compiles: wasbas.json names " + entry + ", so this file does not run unless you make it the entry."
}

type wasbasOpenOut struct {
	Status    string `json:"status"`
	Operation string `json:"operation"`
	Path      string `json:"path,omitempty"`
	Message   string `json:"message"`
}

// wasbasOpen opens the WasBas app on the desktop, with a project folder or a .bas file when path names one (the app
// launch {path} of Part 0). It needs the same gates as save (Part 0 P2-23).
func wasbasOpen(ctx context.Context, cfg *config.Config, req WasBasRequest) VirtualDesktopExecution {
	if err := wasbasWriteGate(cfg); err != nil {
		return wasbasErrorResult(err)
	}
	if strings.TrimSpace(req.Path) == "" {
		event := virtualDesktopEvent("open_app", map[string]interface{}{"app_id": "wasbas"})
		return wasbasResult(wasbasOpenOut{Status: "ok", Operation: "open", Message: "WasBas opens on the desktop."}, event)
	}
	rel, segs, err := wasbasWorkspacePath(req.Path)
	if err != nil {
		return wasbasErrorResult(err)
	}
	isFile := wasbasIsBas(rel)
	if !isFile && len(segs) != 2 {
		return wasbasFailure("error", "bad_path", "open needs a project folder WasBas/<name> or a .bas file below WasBas/.")
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return wasbasFailure("error", "workspace_unavailable", "The desktop workspace is not available.")
	}
	defer release()
	if isFile {
		_, _, err = svc.ReadFileBytes(ctx, rel)
	} else {
		_, err = svc.ListFiles(ctx, rel)
	}
	if err != nil {
		return wasbasFailure("error", "not_found", rel+" does not exist; save the project first.")
	}
	event := virtualDesktopEvent("open_app", map[string]interface{}{"app_id": "wasbas", "path": rel})
	return wasbasResult(wasbasOpenOut{Status: "ok", Operation: "open", Path: rel, Message: "WasBas opens " + rel + " on the desktop."}, event)
}

func wasbasResult(v any, event *desktop.Event) VirtualDesktopExecution {
	return VirtualDesktopExecution{Output: wasbasEncode(v), Event: event}
}
```

- [ ] **Step 4: Impact analysis before editing `ExecuteWasBas` and `wasbasSources`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ExecuteWasBas" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "wasbasSources" --direction upstream --repo .
```
Expected: LOW, or UNKNOWN / symbol not found because Task G1 added both and the index may predate it. On UNKNOWN, confirm with `git grep -n -e ExecuteWasBas -e wasbasSources -- internal` that the only hits are in `internal/tools/wasbas.go` and `internal/tools/wasbas_test.go`, then continue. On HIGH or CRITICAL: stop and report the callers and risk to the coordinator.

- [ ] **Step 5: Route save and open, and read path from the workspace**

Edit: `internal/tools/wasbas.go`
Old:
```go
	case "docs":
		return wasbasDocs(req, budget)
	default:
```
New:
```go
	case "docs":
		return wasbasDocs(req, budget)
	case "save":
		return wasbasSave(ctx, cfg, req)
	case "open":
		return wasbasOpen(ctx, cfg, req)
	default:
```

Edit: `internal/tools/wasbas.go`
Old:
```go
	return wasbasSource{}, wasbasErr("error", "invalid_request", "Reading path from the desktop workspace is not available yet; pass the source as code.")
```
New:
```go
	return wasbasLoad(ctx, cfg, req.Path)
```

- [ ] **Step 6: Run the tests and see them pass**

```bash
go test ./internal/tools -run '(?i)wasbas' -count=1
```
Expected: `ok  	aurago/internal/tools`. All `TestWasBas*` tests pass, including the G1 tests.

- [ ] **Step 7: Format and vet**

```bash
gofmt -l internal/tools/wasbas.go internal/tools/wasbas_workspace.go internal/tools/wasbas_workspace_test.go
go vet ./internal/tools
```
Expected: no output from either command.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): agent tool workspace paths, save and open with desktop gates" -- internal/tools/wasbas.go internal/tools/wasbas_workspace.go internal/tools/wasbas_workspace_test.go
```
Expected: detect-changes shows only these three files (`ExecuteWasBas`, `wasbasSources` and the new workspace symbols), with no `partial`/`truncated`. The commit succeeds.

### Task G3: Action policy, A2A role policy and the audit matrix row

**Files:**
- Modify: `internal/agent/action_policy.go`
- Modify: `internal/agent/tool_role_policy.go`
- Modify: `internal/audit/audit_manifests.go`
- Test: `internal/agent/wasbas_policy_test.go`
- Test: `internal/audit/wasbas_manifest_test.go`

- [ ] **Step 1: Write the failing policy tests**

File: `internal/agent/wasbas_policy_test.go`
```go
package agent

import (
	"strings"
	"testing"

	openai "github.com/sashabaranov/go-openai"
)

// The wasbas tool computes on BASIC programs (check, run, docs). save writes a .bas file into the owner's workspace and
// open puts a window on the owner's desktop: only those two mutate, and an A2A peer (a remote agent whose request is
// not the owner's) may check, run and read the docs but neither save nor open. Unknown operations fail closed.

func TestWasBasActionPolicyOnlySaveAndOpenMutate(t *testing.T) {
	for op, want := range map[string]bool{"check": false, "run": false, "docs": false, "save": true, "open": true, "export": true, "": true} {
		a := DescribeAction(ToolCall{Action: "wasbas", Operation: op}, nil)
		if a.Mutating != want || a.HighRisk || a.Tool != "wasbas" {
			t.Errorf("%q: %+v, want mutating=%v and no high risk", op, a, want)
		}
	}
	// The operation may also come in the params of a native call.
	native := func(arguments string) ToolCall {
		return NativeToolCallToToolCall(openai.ToolCall{ID: "call-1", Type: "function", Function: openai.FunctionCall{Name: "wasbas", Arguments: arguments}}, nil)
	}
	if a := DescribeAction(native(`{"operation":"save","path":"WasBas/demo/main.bas","code":"Print 1"}`), nil); !a.Mutating {
		t.Fatalf("native save = %+v", a)
	}
	if a := DescribeAction(native(`{"operation":"run","code":"Print 1","stdin":["1"],"seed":7}`), nil); a.Mutating {
		t.Fatalf("native run = %+v", a)
	}
}

func TestWasBasRoleRestrictionKeepsCheckRunAndDocsForPeers(t *testing.T) {
	main := &DispatchContext{SessionID: "default"}
	local := &DispatchContext{SessionID: "coagent-1", IsCoAgent: true, MessageSource: "co_agent", CoAgentSpecialist: "coder"}
	a2a := &DispatchContext{SessionID: "a2a-task-1", IsCoAgent: true, MessageSource: "a2a"}
	prefixOnly := &DispatchContext{SessionID: "a2a-task-2", IsCoAgent: true}

	for _, op := range []string{"check", "run", "docs"} {
		for name, dc := range map[string]*DispatchContext{"main": main, "local": local, "a2a": a2a, "a2a prefix": prefixOnly} {
			if got := roleToolRestriction(ToolCall{Action: "wasbas", Operation: op}, dc); got != "" {
				t.Errorf("%s run is denied wasbas %s: %q", name, op, got)
			}
		}
	}
	for _, op := range []string{"save", "open"} {
		for name, dc := range map[string]*DispatchContext{"main": main, "local": local} {
			if got := roleToolRestriction(ToolCall{Action: "wasbas", Operation: op}, dc); got != "" {
				t.Errorf("%s run is denied wasbas %s: %q", name, op, got)
			}
		}
	}
	for _, op := range []string{"save", "open", "", "export", "run_all", "docs_write"} {
		for name, dc := range map[string]*DispatchContext{"a2a": a2a, "a2a prefix": prefixOnly} {
			if got := roleToolRestriction(ToolCall{Action: "wasbas", Operation: op}, dc); !strings.Contains(got, "policy_denied") || !strings.Contains(got, "cannot change the virtual desktop") {
				t.Errorf("%s run may call wasbas %q: %q", name, op, got)
			}
		}
	}
}
```

File: `internal/audit/wasbas_manifest_test.go`
```go
package audit

import (
	"slices"
	"strings"
	"testing"
)

// The wasbas tool reads (check, run and docs; path reads below WasBas/), writes (save) and changes the desktop (open).
// It has no switch of its own: inline code is always on, so the matrix entry names the desktop gates of path reads,
// save and open, the read-only gate of save and the operations an A2A peer may use.
func TestToolPermissionMatrixDescribesWasBas(t *testing.T) {
	t.Parallel()

	found := false
	for _, entry := range ToolPermissionMatrix() {
		if entry.Name != "wasbas" {
			continue
		}
		found = true
		if !slices.Equal(entry.Capabilities, []Capability{CapabilityRead, CapabilityWrite, CapabilityChange}) {
			t.Fatalf("wasbas capabilities = %v, want read, write and change", entry.Capabilities)
		}
		for _, want := range []string{"always on", "virtual_desktop.enabled", "virtual_desktop.allow_agent_control", "tools.virtual_desktop.enabled", "A2A", "check, run and docs only"} {
			if !strings.Contains(entry.ConfigGate, want) {
				t.Fatalf("wasbas gate %q lacks %q", entry.ConfigGate, want)
			}
		}
		if entry.ReadOnlyGate != "virtual_desktop.readonly" {
			t.Fatalf("wasbas read-only gate = %q", entry.ReadOnlyGate)
		}
	}
	if !found {
		t.Fatal("wasbas is missing from ToolPermissionMatrix")
	}
}
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/agent -run '(?i)wasbas' -count=1
go test ./internal/audit -run '(?i)wasbas' -count=1
```
Expected: both FAIL. Agent: `TestWasBasActionPolicyOnlySaveAndOpenMutate` reports `"check": ... want mutating=false` (and run/docs), and `TestWasBasRoleRestrictionKeepsCheckRunAndDocsForPeers` reports `a2a run may call wasbas "save"`. Audit: `wasbas is missing from ToolPermissionMatrix`.

- [ ] **Step 3: Impact analysis before editing `DescribeAction`, `a2aDesktopWrite` and `ToolPermissionMatrix`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "DescribeAction" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "a2aDesktopWrite" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ToolPermissionMatrix" --direction upstream --repo .
```
Expected: a risk level and caller list for each. On HIGH or CRITICAL for any of them: stop and report the risk and callers to the coordinator. Each edit only adds one `case` branch or one matrix row, the same additive shape as ecalc's. Treat UNKNOWN as unresolved: confirm the callers with `git grep -n -e "DescribeAction(" -e "a2aDesktopWrite(" -e "ToolPermissionMatrix()" -- internal` before continuing.

- [ ] **Step 4: Mark save and open as mutating**

Edit: `internal/agent/action_policy.go`
Old:
```go
	case "ecalc":
		a.Mutating = a.Operation == "open" // The other operations (table, decode and encode among them) are pure computation.
```
New:
```go
	case "ecalc":
		a.Mutating = a.Operation == "open" // The other operations (table, decode and encode among them) are pure computation.
	case "wasbas":
		// check, run and docs compute on inline code or read below WasBas/; save writes a .bas file and open puts a
		// window on the desktop. An empty or unknown operation fails closed.
		a.Mutating = !oneOf(a.Operation, "check", "run", "docs")
```

- [ ] **Step 5: Limit A2A peers to check, run and docs**

Edit: `internal/agent/tool_role_policy.go`
Old:
```go
		return !oneOf(tc.Operation, "search", "describe", "calculate", "table", "pinout", "decode", "encode")
	case "storymaker":
```
New:
```go
		return !oneOf(tc.Operation, "search", "describe", "calculate", "table", "pinout", "decode", "encode")
	case "wasbas":
		// check, run and docs compute on the peer's inline code (headless, bounded) or read below WasBas/; save writes to
		// the owner's workspace and open puts a window on the owner's desktop. An empty or unknown operation fails closed.
		return !oneOf(tc.Operation, "check", "run", "docs")
	case "storymaker":
```

- [ ] **Step 6: Add the matrix row**

Edit: `internal/audit/audit_manifests.go`
Old:
```go
		{Name: "ecalc", ConfigGate: "always on; open: virtual_desktop.enabled + virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled (A2A requests: search, describe, calculate, table, pinout, decode and encode only)", Capabilities: []Capability{CapabilityRead, CapabilityChange}},
```
New:
```go
		{Name: "ecalc", ConfigGate: "always on; open: virtual_desktop.enabled + virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled (A2A requests: search, describe, calculate, table, pinout, decode and encode only)", Capabilities: []Capability{CapabilityRead, CapabilityChange}},
		{Name: "wasbas", ConfigGate: "always on (check, run and docs with inline code); path reads: virtual_desktop.enabled; save, open: virtual_desktop.enabled + virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled (A2A requests: check, run and docs only)", ReadOnlyGate: "virtual_desktop.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange}},
```

- [ ] **Step 7: Run the tests and see them pass**

```bash
go test ./internal/agent -run '(?i)(wasbas|ECalc)' -count=1
go test ./internal/audit -run '(?i)(wasbas|ToolPermissionMatrix)' -count=1
```
Expected: `ok  	aurago/internal/agent` (the wasbas policy tests and the ecalc tests next to the edited branches) and `ok  	aurago/internal/audit`.

- [ ] **Step 8: Format and vet**

```bash
gofmt -l internal/agent/action_policy.go internal/agent/tool_role_policy.go internal/agent/wasbas_policy_test.go internal/audit/audit_manifests.go internal/audit/wasbas_manifest_test.go
go vet ./internal/agent ./internal/audit
```
Expected: no output from either command.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): action policy, A2A restriction and permission matrix row for the agent tool" -- internal/agent/action_policy.go internal/agent/tool_role_policy.go internal/agent/wasbas_policy_test.go internal/audit/audit_manifests.go internal/audit/wasbas_manifest_test.go
```
Expected: detect-changes shows `DescribeAction`, `a2aDesktopWrite`, `ToolPermissionMatrix` and the two new test files, with no `partial`/`truncated`. The commit succeeds.

### Task G4: Schema, argument decoder and dispatch

**Files:**
- Create: `internal/agent/native_tools_wasbas.go`
- Create: `internal/agent/tool_args_wasbas.go`
- Create: `internal/agent/wasbas_tool.go`
- Modify: `internal/agent/dispatch_platform.go`
- Test: `internal/agent/wasbas_tool_test.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/agent/wasbas_tool_test.go`
```go
package agent

import (
	"context"
	"encoding/json"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"aurago/internal/config"

	openai "github.com/sashabaranov/go-openai"
)

type wasbasJSONBroker struct {
	captureBroker
	mu   sync.Mutex
	json []string
}

func (b *wasbasJSONBroker) SendJSON(s string) {
	b.mu.Lock()
	b.json = append(b.json, s)
	b.mu.Unlock()
}

// wasbasDesktopConfig is a working desktop in a temporary workspace with every gate of save and open open.
func wasbasDesktopConfig(t *testing.T) *config.Config {
	t.Helper()
	root := t.TempDir()
	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = filepath.Join(root, "workspace")
	cfg.Directories.DataDir = filepath.Join(root, "data")
	cfg.SQLite.VirtualDesktopPath = filepath.Join(root, "desktop.db")
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowAgentControl = true
	cfg.VirtualDesktop.WorkspaceDir = filepath.Join(root, "desktop")
	cfg.VirtualDesktop.MaxFileSizeMB = 1
	cfg.Tools.VirtualDesktop.Enabled = true
	return cfg
}

func wasbasNativeCall(t *testing.T, arguments string) ToolCall {
	t.Helper()
	tc := NativeToolCallToToolCall(openai.ToolCall{ID: "call-1", Type: "function", Function: openai.FunctionCall{Name: "wasbas", Arguments: arguments}}, nil)
	if tc.NativeArgsMalformed {
		t.Fatalf("native arguments flagged malformed: %s (%s)", tc.NativeArgsError, arguments)
	}
	return tc
}

func TestWasBasSchemaIsStrictCompactAndNamedSafely(t *testing.T) {
	s := wasbasSchema()
	if s.Function.Name != "wasbas" {
		t.Fatalf("name = %q", s.Function.Name)
	}
	params := s.Function.Parameters.(map[string]interface{})
	if params["additionalProperties"] != false {
		t.Fatalf("the schema must refuse unknown parameters: %v", params["additionalProperties"])
	}
	if required := params["required"].([]string); !slices.Equal(required, []string{"operation"}) {
		t.Fatalf("required = %v", required)
	}
	props := params["properties"].(map[string]interface{})
	// The names that ToolCall owns keep its types (code, path and query are strings, limit and timeout_ms integers);
	// stdin, keys, max_steps and seed are no ToolCall fields (Part 0 P2-25). frames and target come with P3 and P9 (P2-4).
	types := map[string]string{"operation": "string", "code": "string", "path": "string", "stdin": "array", "keys": "string", "max_steps": "integer", "timeout_ms": "integer", "seed": "integer", "query": "string", "limit": "integer"}
	if len(props) != len(types) {
		t.Fatalf("properties = %v", props)
	}
	for name, typ := range types {
		property, ok := props[name].(map[string]interface{})
		if !ok || property["type"] != typ {
			t.Errorf("%s = %v, want type %s", name, props[name], typ)
		}
	}
	if got := props["operation"].(map[string]interface{})["enum"]; !slices.Equal(got.([]string), []string{"check", "run", "docs", "save", "open"}) {
		t.Fatalf("operations = %v", got)
	}
	if items := props["stdin"].(map[string]interface{})["items"].(map[string]interface{}); items["type"] != "string" {
		t.Fatalf("stdin items = %v", items)
	}
	// A name with one of these words is read as a network destination by the action policy.
	for name := range props {
		for _, word := range []string{"url", "uri", "link", "host", "domain", "endpoint"} {
			if strings.Contains(strings.ToLower(name), word) {
				t.Errorf("parameter %q contains %q", name, word)
			}
		}
	}
	if got := estimateSingleToolSchemaTokens(s); got > 800 {
		t.Fatalf("the wasbas schema is %d tokens, keep it at most 800", got)
	}
}

func TestWasBasNativeCallDecodesStdinKeysAndLimits(t *testing.T) {
	req := decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"run","code":"Print 1\n","stdin":["Ada",0,true],"keys":"xy","max_steps":1000,"timeout_ms":2500,"seed":86401500}`))
	if req.Operation != "run" || req.Code != "Print 1\n" || !slices.Equal(req.Stdin, []string{"Ada", "0", "true"}) || req.Keys != "xy" || req.MaxSteps != 1000 || req.TimeoutMs != 2500 || req.Seed != 86401500 {
		t.Fatalf("request = %+v", req)
	}
	// stdin may also be one string with a newline between the lines.
	for _, tc := range []struct {
		arguments string
		want      []string
	}{
		{`{"operation":"run","code":"x","stdin":"Ada\n0"}`, []string{"Ada", "0"}},
		{`{"operation":"run","code":"x","stdin":"Ada\r\n0\r\n"}`, []string{"Ada", "0"}},
		{`{"operation":"run","code":"x","stdin":"\n"}`, []string{""}},
		{`{"operation":"run","code":"x","stdin":""}`, nil},
		{`{"operation":"run","code":"x"}`, nil},
	} {
		if got := decodeWasBasArgs(wasbasNativeCall(t, tc.arguments)).Stdin; !slices.Equal(got, tc.want) {
			t.Errorf("%s: stdin = %q, want %q", tc.arguments, got, tc.want)
		}
	}
	req = decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"docs","query":" Mid ","limit":3}`))
	if req.Operation != "docs" || req.Query != "Mid" || req.Limit != 3 {
		t.Fatalf("docs request = %+v", req)
	}
	// Text-mode calls carry the generic fields; code that is only whitespace counts as none.
	req = decodeWasBasArgs(ToolCall{Action: "wasbas", Operation: " Check ", Code: "Print 1", Path: " WasBas/demo ", Query: "for", Limit: 2, TimeoutMs: 900})
	if req.Operation != "check" || req.Code != "Print 1" || req.Path != "WasBas/demo" || req.Query != "for" || req.Limit != 2 || req.TimeoutMs != 900 {
		t.Fatalf("text-mode request = %+v", req)
	}
	if req = decodeWasBasArgs(ToolCall{Action: "wasbas", Operation: "run", Code: "  \n", Path: "WasBas/demo"}); req.Code != "" || req.Path != "WasBas/demo" {
		t.Fatalf("blank code = %+v", req)
	}
}

// Exit criterion 2 of Part 0 through the agent: run with stdin (one string) returns stdout and error 11 at line 6.
func TestWasBasDispatchRunsAProgramWithStdin(t *testing.T) {
	code := strings.Join([]string{"Dim name As String", "Dim d As Integer", `Input "Name"; name`, `Input "Divisor"; d`, `Print "Hello "; name`, "Print 100 \x5c d", `Print "after"`}, "\n") + "\n"
	arguments, err := json.Marshal(map[string]any{"operation": "run", "code": code, "stdin": "Ada\n0"})
	if err != nil {
		t.Fatal(err)
	}
	broker := &wasbasJSONBroker{}
	dc := &DispatchContext{Cfg: &config.Config{}, Logger: testLogger, Broker: broker}
	out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, string(arguments)), dc)
	if !ok || !strings.HasPrefix(out, "Tool Output: ") {
		t.Fatalf("dispatch = %v %s", ok, out)
	}
	for _, want := range []string{`"status":"ok"`, `"stop":"error"`, `"stdout":"Name? Ada\nDivisor? 0\nHello Ada\n"`, `"number":11`, `"message":"Division by zero"`, `"line":6`, `"source_line":"Print 100 \\ d"`} {
		if !strings.Contains(out, want) {
			t.Errorf("the answer lacks %s: %s", want, out)
		}
	}
	if len(broker.json) != 0 {
		t.Fatalf("run must not broadcast: %v", broker.json)
	}
}

func TestWasBasDispatchOpenBroadcastsOpenApp(t *testing.T) {
	broker := &wasbasJSONBroker{}
	dc := &DispatchContext{Cfg: wasbasDesktopConfig(t), Logger: testLogger, Broker: broker}
	out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, `{"operation":"save","path":"WasBas/hello/src/main.bas","code":"Print \"hi\"\n"}`), dc)
	if !ok || !strings.Contains(out, `"status":"ok"`) || !strings.Contains(out, `"manifest_created":true`) {
		t.Fatalf("save = %v %s", ok, out)
	}
	out, ok = dispatchPlatform(context.Background(), wasbasNativeCall(t, `{"operation":"open","path":"WasBas/hello"}`), dc)
	if !ok || !strings.HasPrefix(out, "Tool Output: ") || !strings.Contains(out, `"status":"ok"`) {
		t.Fatalf("open = %v %s", ok, out)
	}
	broker.mu.Lock()
	defer broker.mu.Unlock()
	if len(broker.json) != 1 {
		t.Fatalf("broadcasts = %v (save must not broadcast, open once)", broker.json)
	}
	var msg struct {
		Type    string `json:"type"`
		Payload struct {
			ID      string `json:"id"`
			Type    string `json:"type"`
			Payload struct {
				AppID string `json:"app_id"`
				Path  string `json:"path"`
			} `json:"payload"`
		} `json:"payload"`
	}
	if err := json.Unmarshal([]byte(broker.json[0]), &msg); err != nil {
		t.Fatal(err)
	}
	p := msg.Payload
	if msg.Type != "virtual_desktop_event" || p.Type != "open_app" || p.ID == "" || p.Payload.AppID != "wasbas" || p.Payload.Path != "WasBas/hello" {
		t.Fatalf("broadcast = %s", broker.json[0])
	}
}

func TestWasBasDispatchSaveAndOpenAreDeniedWhileTheGatesAreClosed(t *testing.T) {
	for name, mutate := range map[string]func(*config.Config){
		"desktop off":            func(c *config.Config) { c.VirtualDesktop.Enabled = false },
		"agent control off":      func(c *config.Config) { c.VirtualDesktop.AllowAgentControl = false },
		"desktop tools disabled": func(c *config.Config) { c.Tools.VirtualDesktop.Enabled = false },
		"read-only desktop":      func(c *config.Config) { c.VirtualDesktop.ReadOnly = true },
	} {
		cfg := wasbasDesktopConfig(t)
		mutate(cfg)
		broker := &wasbasJSONBroker{}
		dc := &DispatchContext{Cfg: cfg, Logger: testLogger, Broker: broker}
		for _, arguments := range []string{`{"operation":"save","path":"WasBas/gated/main.bas","code":"Print 1\n"}`, `{"operation":"open","path":"WasBas/gated"}`} {
			out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, arguments), dc)
			if !ok || !strings.Contains(out, `"status":"policy_denied"`) || len(broker.json) != 0 {
				t.Errorf("gate %s, %s: %v %s broadcasts=%d", name, arguments, ok, out, len(broker.json))
			}
		}
	}
}
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/agent -run '(?i)wasbas' -count=1
```
Expected: FAIL, build error in `wasbas_tool_test.go`: `undefined: wasbasSchema` and `undefined: decodeWasBasArgs`.

- [ ] **Step 3: Create the schema**

File: `internal/agent/native_tools_wasbas.go`
```go
package agent

import openai "github.com/sashabaranov/go-openai"

// wasbasSchema is the always-on WasBas BASIC tool (Part 0 P2-4, P2-25): check and run programs headless, search the
// language reference, save .bas files below WasBas/ and open them in the WasBas app. The manual
// (prompts/tools_manuals/wasbas.md) carries the details, so every property keeps to a short hint. The names that
// ToolCall owns keep its types: code, path and query are strings, limit and timeout_ms integers.
func wasbasSchema() openai.Tool {
	params := schema(map[string]interface{}{
		"operation":  operationProperty("check compiles, run executes headless, docs searches the reference, save writes a .bas file, open shows WasBas", []string{"check", "run", "docs", "save", "open"}),
		"code":       prop("string", "BASIC source; check and run use it instead of path; save writes it"),
		"path":       prop("string", "A .bas file or project folder below WasBas/, e.g. WasBas/hello (save: the .bas file)"),
		"stdin":      map[string]interface{}{"type": "array", "items": map[string]interface{}{"type": "string"}, "description": "run: one line per Input or Line Input"},
		"keys":       prop("string", "run: InKey queue, one character per key press"),
		"max_steps":  prop("integer", "run: step limit (default 50000000)"),
		"timeout_ms": prop("integer", "run: time limit in ms (default 5000, max 30000)"),
		"seed":       prop("integer", "run: virtual clock start in ms (Timer, Randomize)"),
		"query":      prop("string", "docs: builtin name, keyword or topic; empty lists the topics"),
		"limit":      prop("integer", "docs: max results 1-25 (default 10)"),
	}, "operation")
	params["additionalProperties"] = false
	return tool("wasbas", "WasBas BASIC: check or run a program (inline code, or a .bas file or project below WasBas/), search the language docs, save code as a .bas file, or open it in the WasBas app.", params)
}
```

- [ ] **Step 4: Create the argument decoder**

File: `internal/agent/tool_args_wasbas.go`
```go
package agent

import (
	"fmt"
	"strconv"
	"strings"

	"aurago/internal/tools"
)

// decodeWasBasArgs reads a wasbas call from native params first and falls back to the generic ToolCall fields of
// text-mode calls. code, path, query, limit, operation and timeout_ms are ToolCall fields of the same type; stdin,
// keys, max_steps and seed are not and come from Params only (Part 0 P2-25). Code that is only whitespace counts as
// none, so that path is used.
func decodeWasBasArgs(tc ToolCall) tools.WasBasRequest {
	code := firstNonEmptyToolString(toolArgString(tc.Params, "code"), tc.Code)
	if strings.TrimSpace(code) == "" {
		code = ""
	}
	return tools.WasBasRequest{
		Operation: toolCallSnapshotOperation(tc), // the precedence of the action policy, so that both see the same operation
		Code:      code,
		Path:      strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "path"), tc.Path)),
		Stdin:     wasbasStdinLines(tc.Params["stdin"]),
		Keys:      wasbasKeyQueue(tc.Params["keys"]),
		MaxSteps:  toolArgInt64(tc.Params, "max_steps"),
		TimeoutMs: firstNonEmptyInt(toolArgInt(tc.Params, 0, "timeout_ms"), tc.TimeoutMs),
		Seed:      toolArgInt64(tc.Params, "seed"),
		Query:     strings.TrimSpace(firstNonEmptyToolString(toolArgString(tc.Params, "query"), tc.Query)),
		Limit:     firstNonEmptyInt(toolArgInt(tc.Params, 0, "limit"), tc.Limit),
	}
}

// wasbasStdinLines reads stdin: an array of lines (numbers and booleans become their text) or one string with a
// newline between the lines. A final newline ends the last line and adds no empty one; CRLF counts as one newline.
func wasbasStdinLines(raw interface{}) []string {
	switch v := raw.(type) {
	case string:
		if v == "" {
			return nil
		}
		return strings.Split(strings.TrimSuffix(strings.ReplaceAll(v, "\r\n", "\n"), "\n"), "\n")
	case []interface{}:
		lines := make([]string, 0, len(v))
		for _, item := range v {
			lines = append(lines, wasbasScalarText(item))
		}
		return lines
	case []string:
		return append([]string(nil), v...)
	}
	return nil
}

// wasbasKeyQueue reads keys: one string whose characters are the key presses in order (Part 0 P2-4), or an array whose
// items are joined.
func wasbasKeyQueue(raw interface{}) string {
	switch v := raw.(type) {
	case string:
		return v
	case []interface{}:
		var b strings.Builder
		for _, item := range v {
			b.WriteString(wasbasScalarText(item))
		}
		return b.String()
	}
	return ""
}

// wasbasScalarText is the text of a JSON scalar as a person would type it ("" for null).
func wasbasScalarText(raw interface{}) string {
	switch v := raw.(type) {
	case nil:
		return ""
	case string:
		return v
	case float64:
		return strconv.FormatFloat(v, 'f', -1, 64)
	case bool:
		return strconv.FormatBool(v)
	}
	return fmt.Sprint(raw)
}
```

- [ ] **Step 5: Create the dispatcher**

File: `internal/agent/wasbas_tool.go`
```go
package agent

import (
	"context"
	"encoding/json"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

// dispatchWasBas runs the wasbas tool and forwards the open_app event of an open to the desktop exactly like ecalc
// does. The answer is sized to the inline budget so the output vault never archives it. The gates of path reads, save
// and open live in tools.ExecuteWasBas; the A2A restriction of save and open is the role policy's (a2aDesktopWrite).
// The context bounds a run together with the run's own time limit.
func dispatchWasBas(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	req := decodeWasBasArgs(tc)
	req.OutputBudget = toolResultInlineBudget(dc)
	if dc.Logger != nil {
		dc.Logger.Info("LLM requested WasBas", "operation", req.Operation, "path", req.Path)
	}
	exec := tools.ExecuteWasBas(ctx, dc.Cfg, req)
	if exec.Event != nil && dc.Broker != nil {
		payload, err := json.Marshal(struct {
			Type    string         `json:"type"`
			Payload *desktop.Event `json:"payload"`
		}{"virtual_desktop_event", exec.Event})
		if err == nil {
			dc.Broker.SendJSON(string(payload))
		}
	}
	return "Tool Output: " + exec.Output
}
```

- [ ] **Step 6: Impact analysis before editing `dispatchPlatform`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "dispatchPlatform" --direction upstream --repo .
```
Expected: a risk level and caller list. On HIGH or CRITICAL: stop and report to the coordinator. The edit only adds one `case` to the switch, next to ecalc's. On UNKNOWN: confirm the callers with `git grep -n "dispatchPlatform(" -- internal/agent` before continuing.

- [ ] **Step 7: Route the tool**

Edit: `internal/agent/dispatch_platform.go`
Old:
```go
		case "ecalc":
			return dispatchECalc(ctx, tc, dc)
```
New:
```go
		case "ecalc":
			return dispatchECalc(ctx, tc, dc)
		case "wasbas":
			return dispatchWasBas(ctx, tc, dc)
```

- [ ] **Step 8: Run the tests and see them pass**

```bash
go test ./internal/agent -run '(?i)(wasbas|ECalc)' -count=1
```
Expected: `ok  	aurago/internal/agent`. The schema, decode, dispatch (exit criterion 2), broadcast and gate tests pass, and so do the G3 policy tests and the ecalc tests.

- [ ] **Step 9: Format and vet**

```bash
gofmt -l internal/agent/native_tools_wasbas.go internal/agent/tool_args_wasbas.go internal/agent/wasbas_tool.go internal/agent/wasbas_tool_test.go internal/agent/dispatch_platform.go
go vet ./internal/agent
```
Expected: no output from either command.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): agent tool schema, argument decoder and dispatch" -- internal/agent/native_tools_wasbas.go internal/agent/tool_args_wasbas.go internal/agent/wasbas_tool.go internal/agent/wasbas_tool_test.go internal/agent/dispatch_platform.go
```
Expected: detect-changes shows `dispatchPlatform` plus the new symbols, with no `partial`/`truncated`. The commit succeeds.

### Task G5: Registration, search terms, manual and discovery tests

**Files:**
- Modify: `internal/agent/native_tools_content.go`
- Modify: `internal/agent/tool_categories.go`
- Modify: `internal/agent/tool_search_terms/infrastructure_b.yaml`
- Create: `prompts/tools_manuals/wasbas.md`
- Test: `internal/agent/wasbas_tool_test.go` (modify: imports + three tests)

- [ ] **Step 1: Add the discovery and manual-example tests**

Edit: `internal/agent/wasbas_tool_test.go`
Old:
```go
	"encoding/json"
	"path/filepath"
	"slices"
```
New:
```go
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"slices"
```

Edit: `internal/agent/wasbas_tool_test.go`
Old:
```go
				t.Errorf("gate %s, %s: %v %s broadcasts=%d", name, arguments, ok, out, len(broker.json))
			}
		}
	}
}
```
New:
```go
				t.Errorf("gate %s, %s: %v %s broadcasts=%d", name, arguments, ok, out, len(broker.json))
			}
		}
	}
}

func TestWasBasIsAlwaysOnAndFoundThroughDiscovery(t *testing.T) {
	if !slices.Contains(builtinToolNames(ToolFeatureFlags{}), "wasbas") {
		t.Fatal("wasbas needs no switch: it must be in the schemas of the zero feature flags")
	}
	if got := ToolCategoryForName("wasbas"); got != "infrastructure" {
		t.Fatalf("category = %q", got)
	}
	if terms := toolSearchTermsFor("wasbas"); len(terms) < 6 || !slices.Contains(terms, "BASIC program") || !slices.Contains(terms, "BASIC Programm") {
		t.Fatalf("search terms = %q", terms)
	}
	catalog := BuildToolCatalog(BuildNativeToolSchemas("", nil, ToolFeatureFlags{}, nil), nil, "")
	for _, query := range []string{"WasBas", "QBasic", "run BASIC code", "BASIC Programm ausführen"} {
		matches := catalog.Search(query)
		found := false
		for _, entry := range matches[:min(5, len(matches))] {
			found = found || entry.Name == "wasbas"
		}
		if !found {
			t.Errorf("%q did not find wasbas in the top five", query)
		}
	}
}

func TestWasBasDiscoveryOffersAPeerOnlyCheckRunAndDocs(t *testing.T) {
	catalog := BuildToolCatalog(BuildNativeToolSchemas("", nil, ToolFeatureFlags{}, nil), nil, "")
	applyCatalogEntryPolicies(catalog, &DispatchContext{Cfg: &config.Config{}, SessionID: "a2a-task-1", IsCoAgent: true, MessageSource: "a2a"})
	entry, ok := catalog.Get("wasbas")
	if !ok || !entry.Enabled {
		t.Fatalf("wasbas must stay discoverable for a peer: %+v", entry)
	}
	if ops := toolCatalogOperationField(entry, "operation"); !slices.Equal(ops, []string{"check", "run", "docs"}) {
		t.Fatalf("a peer is offered %v", ops)
	}
	local := BuildToolCatalog(BuildNativeToolSchemas("", nil, ToolFeatureFlags{}, nil), nil, "")
	applyCatalogEntryPolicies(local, &DispatchContext{Cfg: &config.Config{}, SessionID: "default"})
	entry, _ = local.Get("wasbas")
	if ops := toolCatalogOperationField(entry, "operation"); !slices.Equal(ops, []string{"check", "run", "docs", "save", "open"}) {
		t.Fatalf("the main agent is offered %v", ops)
	}
}

// The runnable examples of the manual must be valid calls: known parameters and schema enums. They run in the order of
// the manual on one desktop, so save comes before the examples that read the saved project.
func TestWasBasManualExamplesAreValidCalls(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "prompts", "tools_manuals", "wasbas.md"))
	if err != nil {
		t.Fatal(err)
	}
	examples := regexp.MustCompile("(?s)```json\\s*\\n(.*?)\\n```").FindAllSubmatch(data, -1)
	if len(examples) < 5 {
		t.Fatalf("the manual has %d JSON examples, want at least 5", len(examples))
	}
	props := wasbasSchema().Function.Parameters.(map[string]interface{})["properties"].(map[string]interface{})
	dc := &DispatchContext{Cfg: wasbasDesktopConfig(t), Logger: testLogger, Broker: &wasbasJSONBroker{}}
	seen := map[string]bool{}
	for _, example := range examples {
		var call map[string]any
		if err := json.Unmarshal(example[1], &call); err != nil {
			t.Fatalf("%v\n%s", err, example[1])
		}
		if call["action"] != "wasbas" {
			t.Fatalf("example for %v", call["action"])
		}
		for key, value := range call {
			if key == "action" {
				continue
			}
			property, ok := props[key].(map[string]interface{})
			if !ok {
				t.Fatalf("unknown parameter %q in %s", key, example[1])
			}
			if enum, ok := property["enum"].([]string); ok && !slices.Contains(enum, value.(string)) {
				t.Fatalf("%s=%v is not in %v", key, value, enum)
			}
		}
		op, _ := call["operation"].(string)
		seen[op] = true
		raw, _ := json.Marshal(call)
		out, ok := dispatchPlatform(context.Background(), wasbasNativeCall(t, string(raw)), dc)
		if !ok || !strings.Contains(out, `"status":"ok"`) {
			t.Errorf("the example does not run: %s\n%s", example[1], out)
		}
	}
	for _, op := range []string{"check", "run", "docs", "save", "open"} {
		if !seen[op] {
			t.Errorf("the manual has no example for %s", op)
		}
	}
}
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/agent -run '(?i)wasbas' -count=1
```
Expected: FAIL in three places:
- `TestWasBasIsAlwaysOnAndFoundThroughDiscovery`: `wasbas needs no switch: ...`
- `TestWasBasDiscoveryOffersAPeerOnlyCheckRunAndDocs`: `wasbas must stay discoverable for a peer`
- `TestWasBasManualExamplesAreValidCalls`: the open error for `prompts/tools_manuals/wasbas.md`

The G4 tests still pass.

- [ ] **Step 3: Impact analysis before editing `appendContentToolSchemas` and `toolCategoryDef`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "appendContentToolSchemas" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "toolCategoryDef" --direction upstream --repo .
```
Expected: a risk level and caller list for each. On HIGH or CRITICAL: stop and report to the coordinator. Both edits are additive: one schema line and one category entry, beside ecalc's. Treat UNKNOWN (`toolCategoryDef` is a package variable) as unresolved: confirm with `git grep -n -e appendContentToolSchemas -e toolCategoryDef -- internal/agent` before continuing.

- [ ] **Step 4: Register the always-on schema**

Edit: `internal/agent/native_tools_content.go`
Old:
```go
	tools = append(tools, ecalcSchema())
```
New:
```go
	tools = append(tools, ecalcSchema())

	// WasBas BASIC (always enabled — check, run and docs are pure computation; path reads, save and open need the desktop)
	tools = append(tools, wasbasSchema())
```

- [ ] **Step 5: Add the category entry**

Edit: `internal/agent/tool_categories.go`
Old:
```go
		{"meshcentral", "Manage MeshCentral groups, devices, events, power actions, and commands"},
```
New:
```go
		{"wasbas", "WasBas BASIC: check and run programs headless, search the language reference, save .bas files under WasBas/ and open them in the WasBas IDE"},
		{"meshcentral", "Manage MeshCentral groups, devices, events, power actions, and commands"},
```

- [ ] **Step 6: Add the search terms (EN and DE)**

Edit: `internal/agent/tool_search_terms/infrastructure_b.yaml`
Old:
```yaml
  en: ["export Ziro", "KiCad netlist", "create manufacturing files", "Gerber export", "Excellon drill data", "saved circuit board", "export schematic", "fabricate PCB"]
```
New:
```yaml
  en: ["export Ziro", "KiCad netlist", "create manufacturing files", "Gerber export", "Excellon drill data", "saved circuit board", "export schematic", "fabricate PCB"]

wasbas:
  en: ["WasBas", "BASIC program", "run BASIC code", "QBasic", "QuickBASIC", "check BASIC syntax", "BASIC interpreter", "write a BASIC game", "BASIC language reference", "save .bas file", "open WasBas IDE", "learn programming with BASIC"]
  de: ["BASIC Programm", "BASIC Programm ausführen", "BASIC Code prüfen", "BASIC Spiel schreiben", "BASIC Befehlsreferenz", "BASIC Interpreter starten", "bas Datei speichern", "WasBas öffnen", "Programmieren lernen mit BASIC", "QBasic Programm"]
```

- [ ] **Step 7: Write the manual**

File: `prompts/tools_manuals/wasbas.md`
````markdown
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
````

- [ ] **Step 8: Run the tests and see them pass**

```bash
go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync|AllBuiltinNativeToolsAreDiscoverableByCategory|ToolCategoryNamesAreNativeSchemas|ToolSearchTerms)' -count=1
go test ./internal/audit -run '(?i)(wasbas|ToolPermissionMatrix|Manual)' -count=1
go test ./internal/prompts -run '(?i)GuideSlot' -count=1
go test ./internal/tools -run '(?i)wasbas' -count=1
```
Expected:
- `ok  	aurago/internal/agent`: every `TestWasBas*` test, `TestToolSchemaManualSync`, both category tests and both `TestToolSearchTerms*` tests pass.
- `ok  	aurago/internal/audit`: includes `TestToolManualFilenamesAreKnownOrAllowlisted` and `TestToolPermissionMatrixDescribesWasBas`. Only the known foreign failures may appear (diskmanagement, systemguard, Part 0 §11); report them and do not fix them.
- `ok  	aurago/internal/prompts`.
- `ok  	aurago/internal/tools`.

- [ ] **Step 9: Format and vet**

```bash
gofmt -l internal/agent/native_tools_content.go internal/agent/tool_categories.go internal/agent/wasbas_tool_test.go
go vet ./internal/agent
```
Expected: no output from either command.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): register the agent tool with category, search terms and manual" -- internal/agent/native_tools_content.go internal/agent/tool_categories.go internal/agent/tool_search_terms/infrastructure_b.yaml prompts/tools_manuals/wasbas.md internal/agent/wasbas_tool_test.go
```
Expected: detect-changes shows `appendContentToolSchemas`, `toolCategoryDef`, the yaml, the manual and the test file, with no `partial`/`truncated`. The commit succeeds.
