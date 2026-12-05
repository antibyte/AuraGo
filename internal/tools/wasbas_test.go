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
