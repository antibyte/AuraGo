package lower

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

// TestUnwindPass checks the post-pass of Part 0 P4a section 9.1.4 on a
// catchable program. Mid's error 5 becomes a $wb_rterr call that leaves through
// the unwind exit, and $main tests $wb_exc right after calling Mid. A
// concatenation can only raise error 7, which stays fatal (P4a-12), so
// $rt_str_concat keeps its raise and its call gets no test.
func TestUnwindPass(t *testing.T) {
	m := compile(t, lines(
		"Dim s As String = \"abc\"",
		"Dim n As Integer",
		"Try",
		"    s = Mid(s, n) & s",
		"Catch e As RuntimeError",
		"    s = \"caught\"",
		"End Try",
		"Print s",
	))
	mid, concat, mainF := m.FuncByName("$rt_str_mid2"), m.FuncByName("$rt_str_concat"), m.FuncByName("$main")
	if mid == nil || concat == nil || mainF == nil {
		t.Fatal("missing $rt_str_mid2, $rt_str_concat or $main")
	}
	count := func(f *ir.Func, pred func(v *ir.Value) bool) int {
		n := 0
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if pred(v) {
					n++
				}
			}
		}
		return n
	}
	isRaise := func(v *ir.Value) bool { return v.Op == ir.OpRaise }
	isRterr := func(v *ir.Value) bool { return v.Op == ir.OpCall && v.Func.Name == "$wb_rterr" }
	if n := count(mid, isRaise); n != 0 {
		t.Errorf("$rt_str_mid2 keeps %d raise ops, want 0", n)
	}
	if n := count(mid, isRterr); n != 1 {
		t.Errorf("$rt_str_mid2 calls $wb_rterr %d times, want 1", n)
	}
	if n := count(concat, isRaise); n != 1 {
		t.Errorf("$rt_str_concat has %d raise ops, want its fatal error 7", n)
	}
	if n := count(concat, isRterr); n != 0 {
		t.Errorf("$rt_str_concat calls $wb_rterr %d times, want 0", n)
	}
	after := func(name string) *ir.Value {
		for _, b := range mainF.Blocks {
			for i, v := range b.Values {
				if v.Op == ir.OpCall && v.Func.Name == name && i+1 < len(b.Values) {
					return b.Values[i+1]
				}
			}
		}
		return nil
	}
	isExcRead := func(v *ir.Value) bool {
		return v != nil && v.Op == ir.OpGlobalGet && v.Global.Name == "$wb_exc"
	}
	if !isExcRead(after("$rt_str_mid2")) {
		t.Error("$main does not read $wb_exc right after the call to Mid")
	}
	if isExcRead(after("$rt_str_concat")) {
		t.Error("$main reads $wb_exc after the concatenation, which cannot raise a catchable error")
	}
}
