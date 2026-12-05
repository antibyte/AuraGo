package interp

import (
	"context"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/sema"
)

// buildProgram checks and lowers src; optimize also runs opt (L1).
func buildProgram(tb testing.TB, src string, optimize bool) *ir.Module {
	tb.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		tb.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		tb.Fatalf("lower: %+v", ds)
	}
	if optimize {
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			tb.Fatalf("opt: %v", err)
		}
	}
	return m
}

func joinLines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

type pipelineCase struct {
	name  string
	src   string
	stdin []string
	out   string
	stop  StopReason
	exit  int
	err   int
	line  int
}

var pipelineCases = []pipelineCase{
	{name: "arith and strings", src: joinLines("Dim a As Integer = 7, b As Integer = 2", "Dim s As String = \"x\"", "s = s & a \x5c b & \"|\" & a Mod b", "Print s; Len(s); UCase(\"ab\") & LCase(\"CD\")"), out: "x3|1 4ABcd\n"},
	{name: "floats", src: joinLines("Print 0.5 + 0.25; 2 ^ 10; Sqr(16); Int(-1.5)"), out: " 0.75 1024 4-2\n"},
	{name: "select in for", src: joinLines("Dim i As Integer, t As Integer", "For i = 1 To 10", "  Select Case i", "    Case 1 To 3", "      t += 1", "    Case 4, 6", "      t += 10", "    Case Is >= 9", "      t += 100", "    Case Else", "      t += 1000", "  End Select", "Next", "Print t"), out: " 3223\n"},
	{name: "do and goto", src: joinLines("Dim n As Integer = 10, steps As Integer", "Do While n <> 1", "  If n Mod 2 = 0 Then", "    n = n \x5c 2", "  Else", "    n = 3 * n + 1", "  End If", "  steps += 1", "Loop", "Print steps;", "again:", "steps -= 2", "If steps > 0 Then GoTo again", "Print steps"), out: " 6 0\n"},
	{name: "recursion and byref", src: joinLines("Function Fact(n As Integer) As Long", "  If n <= 1 Then", "    Return 1", "  End If", "  Return n * Fact(n - 1)", "End Function", "Sub Inc(ByRef x As Long, Optional amount As Long = 1)", "  x += amount", "End Sub", "Dim v As Long = Fact(10)", "Inc v", "Inc v, 9", "Print v"), out: " 3628810\n"},
	{name: "arrays", src: joinLines("Dim a() As Integer", "ReDim a(1 To 4)", "Dim i As Integer", "For i = 1 To 4", "  a(i) = i * i", "Next", "ReDim Preserve a(1 To 6)", "a(6) = 99", "Dim total As Integer", "For i = LBound(a) To UBound(a)", "  total += a(i)", "Next", "Print total; UBound(a)"), out: " 129 6\n"},
	{name: "types", src: joinLines("Type Pt", "  X As Integer", "  Y As Integer", "End Type", "Function PtSum(p As Pt) As Integer", "  PtSum = p.X + p.Y", "End Function", "Dim ps(1) As Pt", "ps(0).X = 3", "ps(1).Y = 4", "Dim q As Pt", "q = ps(1)", "q.X = 5", "Print PtSum(ps(0)); PtSum(ps(1)); PtSum(q)"), out: " 3 4 9\n"},
	{name: "data and input", src: joinLines("Data 2, \"a\", \"b\"", "Dim n As Integer, k As Integer, s As String, nm As String", "Read n", "For k = 1 To n", "  Read s", "  Print s;", "Next", "Print", "Input \"Who\"; nm", "Print \"Hi \"; nm"), stdin: []string{"Ann"}, out: "ab\nWho? Ann\nHi Ann\n"},
	{name: "rnd", src: joinLines("Randomize 3", "Dim r As Double = Rnd()", "Print r >= 0; r < 1; Rnd(0) = r"), out: "TrueTrueTrue\n"},
	{name: "subscript error", src: joinLines("Dim a(2) As Integer", "Dim i As Integer = 3", "a(i) = 1"), stop: StopError, err: 9, line: 3},
	{name: "end code", src: joinLines("Print \"bye\"", "End 2", "Print \"never\""), out: "bye\n", exit: 2},
	{name: "checked overflow", src: joinLines("Option Checked On", "Dim x As Integer = 2147483647", "Print \"a\"", "x += 1"), out: "a\n", stop: StopError, err: 6, line: 4},
}

// TestPipelineL0L1 runs every program from source at L0 and L1; both must match the expectation.
func TestPipelineL0L1(t *testing.T) {
	for _, c := range pipelineCases {
		t.Run(c.name, func(t *testing.T) {
			stop := c.stop
			if stop == "" {
				stop = StopDone
			}
			for _, optimize := range []bool{false, true} {
				r := Run(context.Background(), buildProgram(t, c.src, optimize), Options{Stdin: c.stdin})
				if r.Stop != stop || r.ExitCode != c.exit || r.Stdout != c.out {
					t.Fatalf("opt=%v: stop %s exit %d stdout %q (want %s %d %q), error %+v, internal %q", optimize, r.Stop, r.ExitCode, r.Stdout, stop, c.exit, c.out, r.Error, r.Internal)
				}
				if c.err != 0 && (r.Error == nil || r.Error.Number != c.err || r.Error.Line != c.line) {
					t.Fatalf("opt=%v: error %+v, want %d at line %d", optimize, r.Error, c.err, c.line)
				}
			}
		})
	}
}

const benchSrc = "Function Work(n As Long) As Long\n  Dim i As Long, s As Long\n  For i = 1 To n\n    s = s + (i Xor 3) Mod 7\n  Next\n  Work = s\nEnd Function\nPrint Work(1000000)\n"

// BenchmarkInterpLoop reports interpreter throughput in executed IR ops per second on an
// optimized counting loop. Part 0 targets at least 30M ops/s; this is measured, not gated.
func BenchmarkInterpLoop(b *testing.B) {
	m := buildProgram(b, benchSrc, true)
	opts := Options{MaxSteps: 1 << 40, Timeout: time.Minute}
	var steps int64
	start := time.Now()
	for b.Loop() {
		r := Run(context.Background(), m, opts)
		if r.Stop != StopDone {
			b.Fatalf("stop %s: %s", r.Stop, r.Internal)
		}
		steps += r.Steps
	}
	b.ReportMetric(float64(steps)/time.Since(start).Seconds(), "ops/s")
}
