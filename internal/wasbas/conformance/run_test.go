package conformance

import (
	"context"
	"flag"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

// runnerFuel is the L2 fuel refill of the conformance runner (Part 0 section 5.6).
const runnerFuel = 10_000

// endlessMaxSteps is the step limit for endless cases (Part 0 section 8.1).
const endlessMaxSteps = 200_000

// updatePix makes TestConformance write each missing .pix file from the L0
// run of a finite case that ends with a QB screen shown (P4c F.8). It never
// overwrites a file: delete the .pix first to regenerate it.
var updatePix = flag.Bool("update-pix", false, "write missing .pix files from the L0 run")

// runSpec is one interpreter run of a case.
type runSpec struct {
	label   string
	level   ir.Level
	profile ir.Profile
	chaos   bool
	seed    uint64
}

var finiteRuns = []runSpec{
	{label: "L0", level: ir.L0, profile: ir.ProfileNone},
	{label: "L1", level: ir.L1, profile: ir.ProfileNone},
	{label: "L2-ide-chaos1", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1},
	{label: "L2-ide-chaos2", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 2},
	{label: "L2-ide-chaos3", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 3},
	{label: "L2-release", level: ir.L2, profile: ir.ProfileRelease},
}

var endlessRuns = []runSpec{
	{label: "L0", level: ir.L0, profile: ir.ProfileNone},
	{label: "L1", level: ir.L1, profile: ir.ProfileNone},
	{label: "L2-ide-chaos1", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1},
}

// TestConformance runs every corpus case through the interpreter at L0, L1,
// L2-IDE with chaos seeds 1-3 (fuel 10,000) and L2-Release, and builds it for
// Debug, IDE-Run and Release with no error diagnostics and a valid module
// (Part 0 section 8.1). Endless cases run at L0, L1 and L2-IDE (chaos seed 1)
// with MaxSteps 200,000, expect step_limit, and are built for Debug and IDE-Run.
func TestConformance(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	t.Run("cases", func(t *testing.T) {
		for _, c := range cases {
			t.Run(c.Name, func(t *testing.T) {
				t.Parallel()
				runs, maxSteps := finiteRuns, c.MaxSteps
				profiles := []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease}
				if c.Endless {
					runs, maxSteps = endlessRuns, endlessMaxSteps
					profiles = profiles[:2]
				}
				for _, spec := range runs {
					runCase(t, c, spec, maxSteps)
				}
				for _, prof := range profiles {
					buildCase(t, c, prof)
				}
			})
		}
	})
	t.Logf("%d cases in %v (budget 25 s, Part 0 section 11)", len(cases), time.Since(start).Round(time.Millisecond))
}

// TestPassDifferential (P5-8, amended by P5b-3) compiles every finite case at L1 with the four
// P1 passes plus one new pass and packed arrays off, once per new pass, and checks the
// expectations. Then it runs the case once at L1 with the four P1 passes and packed arrays on,
// once at L2 IDE-Run with fuel-check thinning on and resumable loops off, and once at L2
// IDE-Run with thinning off and resumable loops on; both L2 runs use chaos seed 1.
// TestConformance keeps covering all passes and toggles together.
func TestPassDifferential(t *testing.T) {
	if testing.Short() {
		t.Skip("the per-pass differential does not run under -short")
	}
	if os.Getenv("WASBAS_PASS_DIFF") == "" {
		t.Skip("set WASBAS_PASS_DIFF=1 to run the per-pass differential")
	}
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Run("cases", func(t *testing.T) {
		for _, c := range cases {
			if c.Endless {
				continue
			}
			t.Run(c.Name, func(t *testing.T) {
				t.Parallel()
				off, on := false, true
				for _, p := range opt.Passes[4:] {
					o := opt.BaseOptions()
					*p.Field(&o) = true
					runCaseWith(t, c, runSpec{label: "pass-" + p.Name, level: ir.L1, profile: ir.ProfileNone}, c.MaxSteps, compiler.Options{Passes: &o, Packed: &off})
				}
				base := opt.BaseOptions()
				runCaseWith(t, c, runSpec{label: "pass-packed", level: ir.L1, profile: ir.ProfileNone}, c.MaxSteps, compiler.Options{Passes: &base, Packed: &on})
				runCaseWith(t, c, runSpec{label: "pass-fuelthin", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1}, c.MaxSteps, compiler.Options{Passes: &base, FuelThin: &on, ResumeLoops: &off})
				runCaseWith(t, c, runSpec{label: "pass-resumeloops", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1}, c.MaxSteps, compiler.Options{Passes: &base, FuelThin: &off, ResumeLoops: &on})
			})
		}
	})
}

// runCase lowers the case to spec.level, runs it in the interpreter and
// compares the outcome with the expectations.
func runCase(t *testing.T, c *Case, spec runSpec, maxSteps int64) {
	t.Helper()
	runCaseWith(t, c, spec, maxSteps, compiler.Options{})
}

// runCaseWith is runCase with compiler options: a pass set and fuel-check thinning.
func runCaseWith(t *testing.T, c *Case, spec runSpec, maxSteps int64, co compiler.Options) {
	t.Helper()
	ctx := context.Background()
	res := compiler.IRWith(ctx, project.Single(c.Name+".bas", c.Source), spec.level, spec.profile, co)
	var errs []string
	for _, d := range res.Diagnostics {
		if d.Severity.String() == "error" {
			errs = append(errs, fmt.Sprintf("%d:%d %s %s", d.Span.Start.Line, d.Span.Start.Col, d.Code, d.Message))
		}
	}
	if len(errs) > 0 || res.Module == nil {
		t.Errorf("%s: compile failed:\n%s", spec.label, strings.Join(errs, "\n"))
		return
	}
	opts := interp.Options{Stdin: c.Stdin, Keys: c.Keys, MaxSteps: maxSteps}
	if ld := c.AssetLoader(); ld != nil {
		opts.Assets = ld
	}
	if p := c.ScriptAI(); p != nil {
		opts.AI = p
	}
	if spec.level == ir.L2 {
		opts.Fuel = runnerFuel
		opts.Chaos = spec.chaos
		opts.Seed = spec.seed
	}
	r := interp.Run(ctx, res.Module, opts)
	o := Outcome{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: r.Screen, Pix: r.PixelHash}
	if *updatePix && spec.level == ir.L0 && !c.Endless && c.Pix == nil && r.PixelHash != "" {
		writePix(t, c, r.PixelHash)
	}
	if r.Error != nil {
		o.ErrorNumber = r.Error.Number
		o.ErrorLine = r.Error.Line
	}
	if err := c.Check(o); err != nil {
		detail := ""
		if r.Stop == interp.StopInternal {
			detail = "\ninternal: " + r.Internal
		}
		t.Errorf("%s: %v%s", spec.label, err, detail)
	}
}

// writePix writes <name>.pix next to the case: the hash and one newline.
func writePix(t *testing.T, c *Case, hash string) {
	t.Helper()
	path := strings.TrimSuffix(c.Path, ".bas") + ".pix"
	if err := os.WriteFile(path, []byte(hash+"\n"), 0o644); err != nil {
		t.Errorf("write %s: %v", path, err)
		return
	}
	t.Logf("wrote %s.pix (%s)", c.Name, hash)
}

// buildCase compiles the case to wasm for one profile and validates it again.
func buildCase(t *testing.T, c *Case, prof ir.Profile) {
	t.Helper()
	b := compiler.Build(context.Background(), project.Single(c.Name+".bas", c.Source), prof)
	var errs []string
	for _, d := range b.Diagnostics {
		if d.Severity.String() == "error" {
			errs = append(errs, fmt.Sprintf("%d:%d %s %s", d.Span.Start.Line, d.Span.Start.Col, d.Code, d.Message))
		}
	}
	if len(errs) > 0 || b.Wasm == nil {
		t.Errorf("build %s failed:\n%s", prof, strings.Join(errs, "\n"))
		return
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Errorf("build %s: wasm.Validate: %v", prof, err)
	}
}
