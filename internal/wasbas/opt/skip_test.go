package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/ir"
)

// skipSrc: Grow writes b.V, so gvn keeps both loads of b.V in Changed.
const skipSrc = "Class Box\n  Public V As Integer\nEnd Class\nSub Grow(b As Box)\n  b.V = b.V + 10\nEnd Sub\nFunction Changed(b As Box) As Integer\n  Dim x As Integer = b.V\n  Grow b\n  Changed = x + b.V\nEnd Function\nDim bx As New Box\nbx.V = 1\nPrint Changed(bx)\n"

// TestSkipRerunsEffectsPassAfterCalleeShrank checks that the clean stamp of an effects pass on
// a caller is void once a callee summary shrank: gvn found nothing in Changed while Grow wrote
// V, Grow then loses its write (as dce-like passes do inside the fixpoint), and the second gvn
// run must merge the two loads although Changed itself did not change.
func TestSkipRerunsEffectsPassAfterCalleeShrank(t *testing.T) {
	m := lowerSrc(t, skipSrc)
	pc := &passCtx{ctx: context.Background(), m: m, o: BaseOptions(), ver: map[*ir.Func]uint64{}, clean: map[cleanKey]cleanStamp{}}
	p := pass{name: "gvn", on: true, run: gvn, effects: true}
	changed, err := runPass(pc, p)
	if err != nil {
		t.Fatal(err)
	}
	changed2, err := runPass(pc, p)
	if err != nil || changed2 {
		t.Fatalf("second run over an unchanged module: changed=%v err=%v", changed2, err)
	}
	_ = changed
	if _, ok := pc.clean[cleanKey{"gvn", m.FuncByName("Changed")}]; !ok {
		t.Fatal("Changed is not stamped clean after gvn found nothing")
	}
	grow := m.FuncByName("Grow")
	for _, b := range grow.Blocks {
		filterValues(b, func(v *ir.Value) bool { return v.Op != ir.OpStructSet })
	}
	pc.ver[grow]++
	pc.modVer++
	if c, err := runPass(pc, p); err != nil || !c {
		t.Fatalf("gvn after Grow shrank: changed=%v err=%v, want the two loads of V merged", c, err)
	}
}
