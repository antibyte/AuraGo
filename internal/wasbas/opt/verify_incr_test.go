package opt

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
)

// A pass that breaks one function must be caught by the incremental verify, and only that
// function's violation is reported.
func TestRunStepIncrementalVerifyCatchesBrokenFunc(t *testing.T) {
	m := newMod()
	m.NewFunc("A", ir.FuncUser, nil, nil).Entry().SetReturn()
	b := m.NewFunc("B", ir.FuncUser, nil, nil)
	b.Entry().SetReturn()
	pc := &passCtx{ctx: context.Background(), m: m, ver: map[*ir.Func]uint64{}, clean: map[cleanKey]cleanStamp{}}
	noop := pass{name: "noop", on: true, run: func(*passCtx, *ir.Func) bool { return false }}
	if _, err := runStep(pc, noop, true); err != nil {
		t.Fatal(err)
	}
	breakB := pass{name: "breaker", on: true, run: func(_ *passCtx, f *ir.Func) bool {
		if f != b {
			return false
		}
		f.Entry().NewValue(ir.OpAdd, ir.I32) // an add without operands
		return true
	}}
	_, err := runStep(pc, breakB, false)
	if err == nil || !strings.HasPrefix(err.Error(), "breaker: ") || !strings.Contains(err.Error(), "func B") {
		t.Fatalf("want a breaker error for func B, got %v", err)
	}
}
