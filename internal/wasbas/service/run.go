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
