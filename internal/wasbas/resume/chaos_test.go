package resume_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
)

// compileL0 runs sema and lower on one source file.
func compileL0(t *testing.T, path string) *ir.Module {
	t.Helper()
	text, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	res := sema.CheckSource(path, string(text), sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("%s: sema errors: %+v", path, res)
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("%s: lower: %+v", path, diags)
	}
	return m
}

func compileL2(t *testing.T, path string, p ir.Profile) *ir.Module {
	t.Helper()
	m := compileL0(t, path)
	if p != ir.ProfileDebug {
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			t.Fatalf("%s: opt: %v", path, err)
		}
	}
	if err := resume.Lower(m, resume.Options{Profile: p}); err != nil {
		t.Fatalf("%s: resume.Lower(%s): %v", path, p, err)
	}
	return m
}

func TestChaosAgainstL0(t *testing.T) {
	stdin := map[string][]string{"chaos_input": {"3", "hey"}}
	files, err := filepath.Glob(filepath.Join("..", "testdata", "l2", "chaos_*.bas"))
	if err != nil || len(files) != 6 {
		t.Fatalf("chaos programs: %v, %v", files, err)
	}
	for _, path := range files {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		base := interp.Options{Stdin: stdin[name]}
		want := interp.Run(context.Background(), compileL0(t, path), base)
		if want.Stop != interp.StopDone || want.Stdout == "" {
			t.Fatalf("%s: L0 run: stop %s, error %+v, internal %q", name, want.Stop, want.Error, want.Internal)
		}
		check := func(label string, got interp.Result) {
			if got.Stop != want.Stop || got.ExitCode != want.ExitCode || got.Stdout != want.Stdout {
				t.Errorf("%s %s: stop %s exit %d internal %q stdout %q, want stop %s exit %d stdout %q",
					name, label, got.Stop, got.ExitCode, got.Internal, got.Stdout, want.Stop, want.ExitCode, want.Stdout)
			}
		}
		suspends := 0
		for seed := uint64(1); seed <= 3; seed++ {
			o := base
			o.Chaos = true
			o.Seed = seed
			o.Fuel = 100
			got := interp.Run(context.Background(), compileL2(t, path, ir.ProfileIDERun), o)
			check("ide chaos seed "+string(rune('0'+seed)), got)
			suspends += got.Suspends
		}
		if suspends == 0 {
			t.Errorf("%s: no suspension in three chaos runs", name)
		}
		check("debug", interp.Run(context.Background(), compileL2(t, path, ir.ProfileDebug), base))
		check("release", interp.Run(context.Background(), compileL2(t, path, ir.ProfileRelease), base))
	}
}
