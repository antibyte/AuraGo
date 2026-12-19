package resume

import (
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/wasbas/ir"
)

const hotSplitSrc = `Function Fib(n As Integer) As Integer
    If n < 2 Then Return n
    Return Fib(n - 1) + Fib(n - 2)
End Function
Function Lp(n As Integer) As Integer
    Dim i As Integer
    Dim s As Integer = 0
    For i = 1 To n
        s = s + i
    Next
    If n < 1 Then Return s
    Return s + Lp(n - 1)
End Function
Function Once(n As Integer) As Integer
    Return n + 1
End Function
Print Fib(10); Lp(3); Once(1)
`

// funcsNamed lists the functions of m with this name, in module order.
func funcsNamed(m *ir.Module, name string) []*ir.Func {
	var out []*ir.Func
	for _, f := range m.Funcs {
		if f.Name == name {
			out = append(out, f)
		}
	}
	return out
}

// TestHotSplit: a small recursive function without a loop gets a second function with its name.
// The first one calls it at the rewind entry and has no frame load; loops and non-recursive
// functions stay single.
func TestHotSplit(t *testing.T) {
	path := filepath.Join(t.TempDir(), "hot.bas")
	if err := os.WriteFile(path, []byte(hotSplitSrc), 0o600); err != nil {
		t.Fatal(err)
	}
	m := compileL2(t, path, ir.ProfileIDERun)
	fib := funcsNamed(m, "Fib")
	if len(fib) != 2 || len(funcsNamed(m, "Lp")) != 1 || len(funcsNamed(m, "Once")) > 1 {
		t.Fatalf("Fib x%d, Lp x%d, Once x%d:\n%s", len(fib), len(funcsNamed(m, "Lp")), len(funcsNamed(m, "Once")), ir.Print(m))
	}
	hot, cold := fib[0], fib[1]
	if hot.Frame != cold.Frame || hot.NumStates != cold.NumStates {
		t.Errorf("the two functions must share the frame type and the states")
	}
	count := func(f *ir.Func, op ir.Op) int {
		n := 0
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == op {
					n++
				}
			}
		}
		return n
	}
	if count(hot, ir.OpLoadFrame) != 0 || count(cold, ir.OpLoadFrame) != 1 {
		t.Errorf("frame.load: hot %d, resume %d", count(hot, ir.OpLoadFrame), count(cold, ir.OpLoadFrame))
	}
	for _, f := range fib {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpCall && v.Func == cold && f == cold {
					t.Errorf("the resume function calls itself instead of the hot function")
				}
			}
		}
	}
}
