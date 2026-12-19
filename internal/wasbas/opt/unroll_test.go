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
