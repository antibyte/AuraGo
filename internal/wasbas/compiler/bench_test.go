package compiler

import (
	"context"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// benchPrograms are the files of testdata/bench (P5 Part 0 §9, P5b §17.8) in Glob order: the
// eight kernels that scripts/wasbas/bench.mjs times against their JS references, the hello
// world size probe and the depth-5 suspend probe.
var benchPrograms = []string{
	"fannkuch.bas", "hello.bas", "mandelbrot.bas", "nbody.bas", "sieve.bas", "sievefn.bas",
	"spectralnorm.bas", "sprites.bas", "strings.bas", "suspend5.bas",
}

// TestBenchPrograms builds every bench program in Debug, IDE-Run and Release with no error
// diagnostic. Nothing runs in Go; npm run bench:wasbas runs the programs in Node.
func TestBenchPrograms(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "testdata", "bench", "*.bas"))
	if err != nil {
		t.Fatal(err)
	}
	names := make([]string, len(paths))
	for i, p := range paths {
		names[i] = filepath.Base(p)
	}
	if !slices.Equal(names, benchPrograms) {
		t.Fatalf("testdata/bench holds %v, want %v", names, benchPrograms)
	}
	for _, path := range paths {
		for _, prof := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
			p, err := project.Load(path)
			if err != nil {
				t.Fatalf("%s: %v", path, err)
			}
			res := Build(context.Background(), p, prof)
			if diag.HasErrors(res.Diagnostics) || res.Wasm == nil {
				t.Errorf("%s (%v): build failed: %v", filepath.Base(path), prof, res.Diagnostics)
			}
		}
	}
}

// gen10kBody is the body of every function gen10k writes: a For loop with an If, string work
// and a Select Case. With the header line and a blank line, each function has 20 lines.
const gen10kBody = `    Dim t As Double = 0
    Dim k As Integer
    For k = 1 To a
        If k Mod 3 = 0 Then
            t = t + b * k
        Else
            t = t - Sqr(b + k)
        End If
    Next
    Dim s As String = "v" & Str(a)
    If Len(s) > 3 Then t = t + 1
    Select Case a
        Case 1: t = t * 2
        Case 2 To 5: t = t / 2
        Case Else: t = t + 0.5
    End Select
    Return t
End Function

`

// gen10k returns a deterministic program of 10,502 lines (P5 Part 0 §9): 500 functions of
// 20 lines, then 500 calls from the main program and one Print.
func gen10k() string {
	var sb strings.Builder
	for i := range 500 {
		fmt.Fprintf(&sb, "Function F%d(a As Integer, b As Double) As Double\n", i)
		sb.WriteString(gen10kBody)
	}
	sb.WriteString("Dim acc As Double = 0\n")
	for i := range 500 {
		fmt.Fprintf(&sb, "acc = acc + F%d(%d, 0.%d)\n", i, i%7+1, i%10)
	}
	sb.WriteString("Print acc\n")
	return sb.String()
}

// BenchmarkCheck10k measures Check (parse and sema) of the gen10k program in process.
func BenchmarkCheck10k(b *testing.B) {
	src := gen10k()
	b.ResetTimer()
	for range b.N {
		res := Check(context.Background(), project.Single("gen10k.bas", src))
		if diag.HasErrors(res.Diagnostics) {
			b.Fatalf("Check of gen10k.bas: %v", res.Diagnostics)
		}
	}
}

// BenchmarkBuildRelease10k measures the Release build of the gen10k program in process.
func BenchmarkBuildRelease10k(b *testing.B) {
	src := gen10k()
	b.ResetTimer()
	for range b.N {
		res := Build(context.Background(), project.Single("gen10k.bas", src), ir.ProfileRelease)
		if res.Wasm == nil {
			b.Fatalf("Release build of gen10k.bas gave no wasm: %v", res.Diagnostics)
		}
	}
}
