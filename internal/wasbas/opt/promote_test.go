package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

// promoteSrc is module-level code: total and i are used only by $main, seen is also read by Show.
const promoteSrc = "Dim total As Integer\nDim seen As Integer\nDim i As Integer\nSub Show()\n  Print seen\nEnd Sub\nFor i = 1 To 10\n  total = total + i\n  seen = i\nNext\nShow\nPrint total\n"

// TestPromoteMainOnlyGlobals is the C1 test of P5 Part 0 §11. After promote, $main sets
// neither total nor i and reads each of them at most once, at the top of its entry block; seen,
// which Show reads, keeps its global.set. A second run and a run on Show change nothing, and the
// program prints what it printed before. promote runs directly on the lowered IR, so no other
// pass (inline, unroll) shapes what the test inspects.
func TestPromoteMainOnlyGlobals(t *testing.T) {
	want := interp.Run(context.Background(), lowerSrc(t, promoteSrc), interp.Options{})
	if want.Stop != interp.StopDone || want.Stdout != " 10\n 55\n" {
		t.Fatalf("before promote: %s %q %s", want.Stop, want.Stdout, want.Internal)
	}
	m := lowerSrc(t, promoteSrc)
	pc := &passCtx{ctx: context.Background(), m: m, o: BaseOptions()}
	if !promote(pc, m.Entry) {
		t.Fatal("promote changed nothing")
	}
	verify(t, m)
	gets, sets := map[string]int{}, map[string]int{}
	for _, b := range m.Entry.Blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpGlobalSet:
				sets[v.Global.Name]++
			case ir.OpGlobalGet:
				gets[v.Global.Name]++
				if b != m.Entry.Entry() && (v.Global.Name == "g_total" || v.Global.Name == "g_i") {
					t.Errorf("%s is still read in b%d", v.Global.Name, b.ID)
				}
			}
		}
	}
	if sets["g_total"] != 0 || sets["g_i"] != 0 || gets["g_total"] > 1 || gets["g_i"] > 1 || sets["g_seen"] == 0 {
		t.Fatalf("global.get %v, global.set %v: want no set and at most one get of g_total and g_i, and g_seen still set\n%s", gets, sets, ir.PrintFunc(m, m.Entry))
	}
	pc.eff = nil
	if promote(pc, m.Entry) || promote(pc, m.FuncByName("Show")) {
		t.Fatal("a second run, or a run on Show, changed the IR")
	}
	if got := interp.Run(context.Background(), m, interp.Options{}); got.Stop != want.Stop || got.Stdout != want.Stdout {
		t.Fatalf("after promote: %s %q %s, want %q", got.Stop, got.Stdout, got.Internal, want.Stdout)
	}
}
