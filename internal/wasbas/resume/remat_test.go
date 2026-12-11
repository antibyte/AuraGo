package resume

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

// TestRematConsts (P5b Part 0 17.9 H1) lowers sleepModule for Release: x = 7 is used after Sleep.
// With Loops off x gets a frame slot (state + s0); with Loops on its uses read fresh copies and
// the frame holds only the state.
func TestRematConsts(t *testing.T) {
	for _, c := range []struct {
		loops  bool
		fields int
	}{{false, 2}, {true, 1}} {
		m := sleepModule()
		if err := Lower(m, Options{Profile: ir.ProfileRelease, Loops: c.loops}); err != nil {
			t.Fatalf("Loops %v: Lower: %v", c.loops, err)
		}
		if got := len(m.Entry.Frame.Fields); got != c.fields {
			t.Errorf("Loops %v: frame has %d fields, want %d\n%s", c.loops, got, c.fields, ir.Print(m))
		}
	}
}
