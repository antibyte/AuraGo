package conformance

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// parRun compiles src at L1 and runs it with opts.
func parRun(t *testing.T, name, src string, opts interp.Options) interp.Result {
	t.Helper()
	res := compiler.IR(context.Background(), project.Single(name+".bas", src), ir.L1, ir.ProfileNone)
	for _, d := range res.Diagnostics {
		if d.Severity.String() == "error" {
			t.Fatalf("%s: %s %s", name, d.Code, d.Message)
		}
	}
	if res.Module == nil {
		t.Fatalf("%s: no module", name)
	}
	return interp.Run(context.Background(), res.Module, opts)
}

// settleGoroutines waits up to 2 s for the goroutine count to fall back to base.
func settleGoroutines(base int) int {
	deadline := time.Now().Add(2 * time.Second)
	n := runtime.NumGoroutine()
	for n > base && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
		n = runtime.NumGoroutine()
	}
	return n
}

func TestParReapsGoroutines(t *testing.T) {
	src, err := os.ReadFile(filepath.Join(DefaultDir(), "thread_basic.bas"))
	if err != nil {
		t.Fatal(err)
	}
	base := runtime.NumGoroutine()
	for i := 0; i < 5; i++ {
		r := parRun(t, "thread_basic", string(src), interp.Options{})
		if r.Stop != interp.StopDone {
			t.Fatalf("run %d: stop %s %q", i, r.Stop, r.Internal)
		}
	}
	if n := settleGoroutines(base); n > base {
		t.Fatalf("goroutines: %d after the runs, %d before", n, base)
	}
	forever := "Function Spin(n As Long) As Long\n    Dim i As Long\n    Do\n        i += 1\n    Loop\n    Return i\nEnd Function\nDim t = Thread Spin(1)\nPrint t.Result\n"
	base = runtime.NumGoroutine()
	r := parRun(t, "thread_spin", forever, interp.Options{MaxSteps: 200000})
	if r.Stop != interp.StopStepLimit {
		t.Fatalf("spin: stop %s %q, want step_limit", r.Stop, r.Internal)
	}
	if n := settleGoroutines(base); n > base {
		t.Fatalf("goroutines: %d after the spin run, %d before", n, base)
	}
}

func TestParCores(t *testing.T) {
	src := "Print CpuCount()\n"
	if r := parRun(t, "thread_cores", src, interp.Options{Cores: 2}); strings.TrimSpace(r.Stdout) != "2" {
		t.Fatalf("Cores 2: %q (%s %q)", r.Stdout, r.Stop, r.Internal)
	}
	if r := parRun(t, "thread_cores", src, interp.Options{}); strings.TrimSpace(r.Stdout) != "4" {
		t.Fatalf("default cores: %q (%s %q)", r.Stdout, r.Stop, r.Internal)
	}
}

// TestParLoopWithoutWorkers makes the workers of a Parallel For disappear: spawn stops after two
// workers and each worker ends once it has answered its first chunk. The other chunks then run
// inline on main through __ThrLoopHere, with and without a nested loop and with a chunk that
// fails there; every run gives what the same program gives on four cores.
func TestParLoopWithoutWorkers(t *testing.T) {
	nested := "Dim nested As Integer\nDim k As Integer\nDim m As Integer\nParallel For k = 1 To 8\n    Parallel For m = 1 To 3\n        nested += k * m\n    Next\nNext\nPrint nested\n"
	failing := "Function Check(y As Integer) As Integer\n    If y = 5 Then Return 1 \\ (y - y)\n    Return y\nEnd Function\n" +
		"Dim total As Integer\nDim y As Integer\nTry\n    Parallel For y = 1 To 8\n        total += Check(y)\n    Next\nCatch e As RuntimeError\n    Print \"failed \" & e.Number\nEnd Try\n" +
		"Parallel For y = 1 To 8\n    total += y\nNext\nPrint total\n"
	for _, c := range []struct{ name, src, want string }{{"nested", nested, " 216\n"}, {"failing", failing, "failed 11\n 36\n"}} {
		for _, o := range []interp.Options{{}, {Cores: 2, ParSpawnLimit: 2, ParWorkerLife: 1}} {
			r := parRun(t, "par_"+c.name, c.src, o)
			if r.Stop != interp.StopDone || r.Stdout != c.want {
				t.Fatalf("%s %+v: stop %s %q, stdout %q, want %q", c.name, o, r.Stop, r.Internal, r.Stdout, c.want)
			}
		}
	}
}
