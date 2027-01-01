package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const unrollSrc = `Function Four() As Integer
  Dim s As Integer = 0
  Dim k As Integer
  For k = 0 To 3
    s = s + k * k
  Next
  Four = s
End Function
Function Nine() As Integer
  Dim s As Integer = 0
  Dim k As Integer
  For k = 0 To 8
    s = s + k * k
  Next
  Nine = s
End Function
Print Four()
Print Nine()
`

// TestUnrollShortLoops: For k = 0 To 3 leaves no back edge in its function; For k = 0 To 8
// (9 trips) keeps its loop (P5 Part 0 §11 D5).
func TestUnrollShortLoops(t *testing.T) {
	m := lowerSrc(t, unrollSrc)
	o := DefaultOptions()
	o.Inline = false // the inlined Four and Nine would be pruned
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	four, nine := m.FuncByName("Four"), m.FuncByName("Nine")
	if four == nil || nine == nil {
		t.Fatal("Four or Nine is missing")
	}
	if fo := analysis.Loops(four); len(fo.Loops) != 0 {
		t.Fatalf("For k = 0 To 3 must leave no back edge:\n%s", ir.Print(m))
	}
	if fo := analysis.Loops(nine); len(fo.Loops) != 1 {
		t.Fatalf("For k = 0 To 8 (9 trips) must keep its loop:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 14\n 204\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

func TestUnrollReleaseOuterAndPartial(t *testing.T) {
	t.Run("unrolls small triangular outer loop nest", func(t *testing.T) {
		const src = `Function Pairs() As Integer
  Dim i As Integer, j As Integer, s As Integer
  For i = 0 To 4
    For j = i + 1 To 4
      s = s + i * 10 + j
    Next
  Next
  Return s
End Function
Print Pairs()
`
		mRef := lowerSrc(t, src)
		want := interp.Run(context.Background(), mRef, interp.Options{})
		m := lowerSrc(t, src)
		o := ForProfile(ir.ProfileRelease)
		o.Inline = false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Pairs")
		if fo := analysis.Loops(f); len(fo.Loops) != 0 {
			t.Fatalf("expected triangular 5-body nest fully unrolled, got %d loops:\n%s", len(fo.Loops), ir.PrintFunc(m, f))
		}
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != interp.StopDone || got.Stdout != want.Stdout {
			t.Fatalf("got %q, want %q", got.Stdout, want.Stdout)
		}
	})

	t.Run("partially unrolls non-unit-step array store loop", func(t *testing.T) {
		const src = `Function Mark(n As Integer, stepV As Integer) As Integer
  If n < 0 Or n > 256 Or stepV < 1 Then Return 0
  Dim a(256) As Integer
  Dim j As Integer, s As Integer
  For j = stepV To n Step stepV
    a(j) = 1
  Next
  For j = 0 To n
    s = s + a(j)
  Next
  Return s
End Function
Print Mark(100, 3)
`
		mRef := lowerSrc(t, src)
		want := interp.Run(context.Background(), mRef, interp.Options{})
		m := lowerSrc(t, src)
		o := ForProfile(ir.ProfileRelease)
		o.Inline = false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Mark")
		fo := analysis.Loops(f)
		// Expect at least one loop with multiple data.set or multiple data.get (unrolled body + tail).
		unrolled := false
		for _, l := range fo.Loops {
			sets, gets := 0, 0
			for _, b := range l.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpDataSet {
						sets++
					}
					if v.Op == ir.OpDataGet {
						gets++
					}
				}
			}
			if sets >= 2 || gets >= 2 {
				unrolled = true
			}
		}
		if !unrolled {
			t.Fatalf("expected partial unroll in Mark:\n%s", ir.PrintFunc(m, f))
		}
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != interp.StopDone || got.Stdout != want.Stdout {
			t.Fatalf("got %q, want %q", got.Stdout, want.Stdout)
		}
	})
}

func TestUnrollAbortExitAndParallelIV(t *testing.T) {
	t.Run("fully unrolls counted loop with unreachable raise exit", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("AbortLoop", ir.FuncUser, []ir.Type{ir.F64}, []ir.Type{ir.F64})
		b0, h, body, abortB, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		iv := h.AddParam(ir.I32)
		acc := h.AddParam(ir.F64)
		z := b0.NewValue(ir.OpConstF64, ir.F64)
		b0.SetJump(h, ci(b0, ir.I32, 0), z)
		h.SetIf(h.NewValue(ir.OpLt, ir.I32, iv, ci(h, ir.I32, 4)), ir.Edge{To: body}, ir.Edge{To: exit})
		cont := f.NewBlock()
		zf := body.NewValue(ir.OpConstF64, ir.F64)
		body.SetIf(body.NewValue(ir.OpLt, ir.I32, b0.Params[0], zf), ir.Edge{To: abortB}, ir.Edge{To: cont})
		abortB.NewValue(ir.OpRaise, ir.Void, ci(abortB, ir.I32, 5), ci(abortB, ir.I32, -1))
		abortB.SetUnreachable()
		nacc := cont.NewValue(ir.OpAdd, ir.F64, acc, b0.Params[0])
		niv := cont.NewValue(ir.OpAdd, ir.I32, iv, ci(cont, ir.I32, 1))
		cont.SetJump(h, niv, nacc)
		exit.SetReturn(acc)
		o := ForProfile(ir.ProfileRelease)
		o.Inline = false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		if fo := analysis.Loops(f); len(fo.Loops) != 0 {
			t.Fatalf("expected abort-exit loop fully unrolled, got %d loops:\n%s", len(fo.Loops), ir.PrintFunc(m, f))
		}
	})

	t.Run("partial unroll emits parallel iv offsets from kiv", func(t *testing.T) {
		m := newMod()
		dt := m.DataType(ir.I32)
		f := m.NewFunc("ParIV", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		arr := b0.NewValue(ir.OpDataNew, ir.Ref(dt), ci(b0, ir.I32, 256), ci(b0, ir.I32, 0))
		arr.Heap = dt
		iv := h.AddParam(ir.I32)
		acc := h.AddParam(ir.I32)
		b0.SetJump(h, ci(b0, ir.I32, 0), ci(b0, ir.I32, 0))
		h.SetIf(h.NewValue(ir.OpLe, ir.I32, iv, b0.Params[0]), ir.Edge{To: body}, ir.Edge{To: exit})
		ld := body.NewValue(ir.OpDataGet, ir.I32, arr, iv)
		ld.Heap = dt
		nacc := body.NewValue(ir.OpAdd, ir.I32, acc, ld)
		niv := body.NewValue(ir.OpAdd, ir.I32, iv, ci(body, ir.I32, 2))
		body.SetJump(h, niv, nacc)
		exit.SetReturn(acc)
		o := ForProfile(ir.ProfileRelease)
		o.Inline = false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		foundParallel := false
		for _, l := range analysis.Loops(f).Loops {
			for _, b := range l.Blocks {
				kivUses := 0
				for _, v := range b.Values {
					if v.Op == ir.OpAdd && len(v.Args) == 2 && v.Args[0].Op == ir.OpParam && v.Args[0].Block == l.Header {
						kivUses++
					}
				}
				if kivUses >= 2 {
					foundParallel = true
				}
			}
		}
		if !foundParallel {
			t.Fatalf("expected parallel iv+stepOff additions from header IV:\n%s", ir.PrintFunc(m, f))
		}
	})
}
