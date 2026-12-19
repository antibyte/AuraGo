package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const selfInlineFibSrc = `Function Fib(n As Integer) As Integer
  If n < 2 Then Return n
  Return Fib(n - 1) + Fib(n - 2)
End Function
Sub Sum(ByRef acc As Integer, n As Integer)
  If n = 0 Then Exit Sub
  acc = acc + n
  Sum(acc, n - 1)
End Sub
Dim a As Integer = 0
Sum(a, 10)
Print Fib(15)
Print a
`

func selfInlineOpts() Options {
	o := BaseOptions()
	o.SelfInline = true
	return o
}

func selfInlineFunc0(m *ir.Module, name string) *ir.Func {
	for _, f := range m.Funcs {
		if f.Name == name {
			return f
		}
	}
	return nil
}

// TestSelfInlineFires: a small directly recursive function is copied into itself for two levels,
// so its 2 calls become 8 after two levels.
func TestSelfInlineFires(t *testing.T) {
	m := lowerSrc(t, selfInlineFibSrc)
	if err := Run(m, selfInlineOpts()); err != nil {
		t.Fatal(err)
	}
	if n := inlineCallsTo(selfInlineFunc0(m, "Fib"), "Fib"); n != 8 {
		t.Fatalf("Fib calls itself %d times, want 8:\n%s", n, ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 610\n 55\n" {
		t.Fatalf("stop %v, stdout %q", r.Stop, r.Stdout)
	}
}

// TestSelfInlineStaysOff: no copy without the pass, under a handler ($wb_exc), for mutual
// recursion and for a body over the size limit.
func TestSelfInlineStaysOff(t *testing.T) {
	big := `Function Big(n As Integer) As Integer
  If n < 2 Then Return n
  Dim s As Integer = n * 3 + n * 5 + n * 7 + n * 11 + n * 13 + n * 17 + n * 19 + n * 23 + n * 29 + n * 31
  s = s + n * 37 + n * 41 + n * 43 + n * 47 + n * 53 + n * 59 + n * 61 + n * 67 + n * 71 + n * 73
  Return Big(n - 1) + Big(n - 2) + s
End Function
Print Big(5)
`
	mutual := `Function Ev(n As Integer) As Integer
  If n = 0 Then Return 1
  Return Od(n - 1)
End Function
Function Od(n As Integer) As Integer
  If n = 0 Then Return 0
  Return Ev(n - 1)
End Function
Print Ev(10)
`
	try := selfInlineFibSrc + "Try\n  Print Fib(3)\nCatch\n  Print \"c\"\nEnd Try\n"
	for _, c := range []struct{ name, src, fn string }{
		{"handler", try, "Fib"}, {"mutual", mutual, "Ev"}, {"big", big, "Big"},
	} {
		m := lowerSrc(t, c.src)
		if err := Run(m, selfInlineOpts()); err != nil {
			t.Fatal(err)
		}
		if n := inlineCallsTo(selfInlineFunc0(m, c.fn), c.fn); n > 2 {
			t.Errorf("%s: %s calls itself %d times, want the original calls only", c.name, c.fn, n)
		}
	}
	m := lowerSrc(t, selfInlineFibSrc)
	if err := Run(m, ForProfile(ir.ProfileIDERun)); err != nil {
		t.Fatal(err)
	}
	if n := inlineCallsTo(selfInlineFunc0(m, "Fib"), "Fib"); n != 2 {
		t.Errorf("IDE-Run: Fib calls itself %d times, want 2", n)
	}
}
