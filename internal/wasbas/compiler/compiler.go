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
