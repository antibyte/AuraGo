// Package compiler is the WasBas facade (Part 0 §4.11). It runs the frontend, the IR
// pipeline and the wasm backend under the compile deadline and the module size limit,
// and reports every failure as a diagnostic: verifier failures as WB9002, panics as
// WB9001, an expired deadline as WB5006, a rejected module as WB9003, an oversized
// module as WB5007 and a compile slot that does not free up in time as WB5008.
package compiler

import (
	"context"
	"errors"
	"fmt"
	"runtime"
	"strconv"
	"strings"
	"sync"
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
	// Deadline bounds one Check, IR or Build call (WB5006) for sources of up to 128 KiB in
	// total. Larger projects get 5 s more per further 64 KiB, up to MaxDeadline.
	Deadline = 5 * time.Second

	// MaxDeadline is the longest budget a large project gets.
	MaxDeadline = 45 * time.Second

	deadlineBaseSource = 128 << 10
	deadlineStepSource = 64 << 10
	deadlineStep       = 5 * time.Second

	// MaxWasmBytes bounds the emitted module (WB5007).
	MaxWasmBytes = 32 << 20
)

// wasmLimit is the module size limit Build enforces; tests lower it to reach WB5007.
var wasmLimit = MaxWasmBytes

// deadline is Deadline; a test that changes it sets the budget of every call, whatever the size.
var deadline = Deadline

// deadlineFor is the budget for a project with size bytes of source.
func deadlineFor(size int) time.Duration {
	over := max(0, size-deadlineBaseSource)
	steps := (over + deadlineStepSource - 1) / deadlineStepSource
	return min(MaxDeadline, Deadline+time.Duration(steps)*deadlineStep)
}

type budgetKey struct{}

// withBudget bounds ctx by the budget of p and records it for deadlineDiag.
func withBudget(ctx context.Context, p *project.Project) (context.Context, context.CancelFunc) {
	d := deadline
	if d == Deadline && p != nil {
		size := 0
		for _, f := range p.Files {
			size += len(f.Text)
		}
		d = deadlineFor(size)
	}
	return context.WithTimeout(context.WithValue(ctx, budgetKey{}, d), d)
}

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

// CheckResult is the outcome of Check. FileSet is never nil. Sema is nil only when the
// deadline expired or the checker panicked.
type CheckResult struct {
	FileSet     *source.FileSet
	Sema        *sema.Result
	Diagnostics []diag.Diagnostic
}

// Check runs sema.CheckProject under the deadline of the project.
func Check(ctx context.Context, p *project.Project) *CheckResult {
	ctx, cancel := withBudget(ctx, p)
	defer cancel()
	res, ds := guarded(ctx, func() *sema.Result { return sema.CheckProjectContext(ctx, p) })
	out := &CheckResult{FileSet: source.NewFileSet(), Diagnostics: ds}
	if res != nil && stopped(res.Diags) {
		out.Diagnostics = []diag.Diagnostic{deadlineDiag(ctx)}
		res = nil
	}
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

// Options override the profile defaults of IR and Build. The zero value keeps them.
// Toggles are on when nil and off when they point to false.
type Options struct {
	Passes      *opt.Options // optimizer pass set; ignored for the Debug profile at L2, which never optimizes
	FuelThin    *bool        // fuel-check thinning for Debug and IDE-Run; nil = on
	Packed      *bool        // small integer arrays and range-proven private Integer storage in Release
	ResumeLoops *bool        // reducible resumable loops (resume.Options.Loops); nil = on
	Peephole    *bool        // wasm peepholes (codegen.Options.Peephole); nil = on
	Literals    *bool        // cache short string literals in IDE and Release
	ArrayLoops  *bool        // specialize counted array loops in Release
	SIMD        *bool        // permit fixed-width SIMD in Release, if ArrayLoops is on
}

// toggleOn reads a toggle of Options: nil and a pointer to true are on.
func toggleOn(b *bool) bool { return b == nil || *b }

// IR: L0 = lower; L1 = lower+opt; L2 = lower(+opt unless profile == ProfileDebug)+resume(profile).
// L0 ignores profile. L1 selects the Release pass set only for Release.
// ProfileNone at L2 means ProfileIDERun.
// Verifier errors → WB9002; panics → WB9001; deadline → WB5006.
func IR(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile) *IRResult {
	return IRWith(ctx, p, level, profile, Options{})
}

// IRWith is IR with options. Without o.Passes, the pass set is chosen by P5-6. At L1 it is the
// Release set for Release and the IDE-Run set for every other profile. At L2 it is the set of
// the profile.
func IRWith(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *IRResult {
	ctx, cancel := withBudget(ctx, p)
	defer cancel()
	st, ds := guarded(ctx, func() *stages { return runStages(ctx, p, level, profile, o) })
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
	return BuildWith(ctx, p, profile, Options{})
}

// BuildWith is Build with options (pass set and the toggles of P5b-1).
func BuildWith(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	ctx, cancel := withBudget(ctx, p)
	defer cancel()
	b, ds := guarded(ctx, func() *BuildResult { return runBuild(ctx, p, profile, o) })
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
func runStages(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *stages {
	res := sema.CheckProjectContext(ctx, p)
	if stopped(res.Diags) {
		return &stages{fs: res.FileSet, diags: []diag.Diagnostic{deadlineDiag(ctx)}}
	}
	st := &stages{fs: res.FileSet, diags: append([]diag.Diagnostic(nil), res.Diags...)}
	if res.HasErrors() {
		return st
	}
	if level > ir.L2 {
		return st.fail(internalDiag(fmt.Sprintf("unknown IR level %d", int(level))))
	}
	if ctx.Err() != nil {
		return st.fail(deadlineDiag(ctx))
	}
	m, lowerDiags := lower.ProgramWith(ctx, res, lower.Options{Packed: toggleOn(o.Packed)})
	if stopped(lowerDiags) {
		return st.fail(deadlineDiag(ctx))
	}
	st.diags = append(st.diags, lowerDiags...)
	if diag.HasErrors(lowerDiags) {
		return st
	}
	if m == nil {
		return st.fail(internalDiag("lower returned no module"))
	}
	// ProgramWith returns verified L0, and LowerContext below returns verified L2.
	if level == ir.L0 {
		st.mod = m
		return st
	}
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	if level == ir.L1 || profile != ir.ProfileDebug {
		if ctx.Err() != nil {
			return st.fail(deadlineDiag(ctx))
		}
		if err := opt.RunContext(ctx, m, passSet(level, profile, o)); err != nil {
			if isContextErr(err) {
				return st.fail(deadlineDiag(ctx))
			}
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
		return st.fail(deadlineDiag(ctx))
	}
	if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile, Thin: toggleOn(o.FuelThin), Loops: toggleOn(o.ResumeLoops)}); err != nil {
		if isContextErr(err) {
			return st.fail(deadlineDiag(ctx))
		}
		return st.fail(verifyDiag("resume", err.Error()))
	}
	st.mod = m
	return st
}

// passSet is the optimizer pass set of runStages (P5-6). It is o.Passes when that is set. At L1
// it is the Release set for Release and the IDE-Run set otherwise. At L2 it is the set of the
// profile, which runStages has already mapped from ProfileNone to IDE-Run.
func passSet(level ir.Level, profile ir.Profile, o Options) opt.Options {
	if level == ir.L1 && profile != ir.ProfileRelease {
		profile = ir.ProfileIDERun
	}
	set := opt.ForProfile(profile)
	if o.Passes != nil {
		set = *o.Passes
	}
	set.PackArrays = set.PackArrays && profile == ir.ProfileRelease && toggleOn(o.Packed)
	return set
}

// runBuild runs the L2 pipeline, then emits, validates and size-checks the module.
func runBuild(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult {
	st := runStages(ctx, p, ir.L2, profile, o)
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
		return fail(deadlineDiag(ctx))
	}
	emitted, err := codegen.EmitContext(ctx, st.mod, codegen.Options{
		Profile: profile, NameSection: profile != ir.ProfileRelease, Peephole: toggleOn(o.Peephole),
		Literals: toggleOn(o.Literals), ArrayLoops: toggleOn(o.ArrayLoops), SIMD: toggleOn(o.SIMD),
	})
	if err != nil {
		if isContextErr(err) {
			return fail(deadlineDiag(ctx))
		}
		return fail(internalDiag("codegen: " + err.Error()))
	}
	if emitted == nil {
		return fail(internalDiag("codegen returned no output"))
	}
	if ctx.Err() != nil {
		return fail(deadlineDiag(ctx))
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

// guarded runs fn in its own goroutine once a compile slot is free. A panic becomes
// WB9001. If ctx ends while it waits for a slot, it returns WB5008 and never starts
// fn. An expired or cancelled ctx becomes WB5006 at once, even while fn is still
// running. Its result is then discarded; fn works only on data it owns, checks ctx
// itself and keeps its slot until it returns.
func guarded[T any](ctx context.Context, fn func() T) (T, []diag.Diagnostic) {
	var zero T
	if ctx.Err() != nil {
		return zero, []diag.Diagnostic{deadlineDiag(ctx)}
	}
	if !acquireSlot(ctx) {
		return zero, []diag.Diagnostic{busyDiag()}
	}
	if ctx.Err() != nil {
		releaseSlot()
		return zero, []diag.Diagnostic{deadlineDiag(ctx)}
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
	select {
	case o := <-ch:
		if o.panicked {
			return zero, []diag.Diagnostic{internalDiag("panic: " + o.detail)}
		}
		return o.val, nil
	case <-ctx.Done():
		return zero, []diag.Diagnostic{deadlineDiag(ctx)}
	}
}

// deadlineDiag is WB5006 with the budget of the call ctx belongs to.
func deadlineDiag(ctx context.Context) diag.Diagnostic {
	d, ok := ctx.Value(budgetKey{}).(time.Duration)
	if !ok {
		d = deadline
	}
	return diag.New("WB5006", source.Span{}, "limit", strconv.FormatInt(d.Milliseconds(), 10))
}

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
