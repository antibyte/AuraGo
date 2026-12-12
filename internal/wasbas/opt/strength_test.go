package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func TestRangeReducesOnlyNonnegativeDivision(t *testing.T) {
	const src = `Dim i, q, r, k As Integer
For i = 0 To 100
 q += i \ 8
 r += i Mod 8
 k += i * 8
Next
For i = -59 To 59
 q += i \ 8
 r += i Mod 8
Next
Print q
Print r
Print k
`
	m := lowerSrc(t, src)
	want := interp.Run(context.Background(), m, interp.Options{})
	if err := Run(m, ForProfile(ir.ProfileRelease)); err != nil {
		t.Fatal(err)
	}
	seen := map[ir.Op]int{}
	for _, b := range m.Entry.Blocks {
		for _, v := range b.Values {
			seen[v.Op]++
		}
	}
	for _, op := range []ir.Op{ir.OpShrU, ir.OpAnd, ir.OpDivS, ir.OpRemS} {
		if seen[op] != 1 {
			t.Errorf("%s occurs %d times, want one", op, seen[op])
		}
	}
	got := interp.Run(context.Background(), m, interp.Options{})
	if got.Stop != interp.StopDone || got.Stdout != want.Stdout {
		t.Fatalf("got %s %q, want %q", got.Stop, got.Stdout, want.Stdout)
	}
}
