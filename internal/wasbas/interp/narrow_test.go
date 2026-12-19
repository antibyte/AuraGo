package interp

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/codegen"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// narrowModule builds three functions over the small narrow kinds (P4b section
// 7.1): chk(x) runs check.narrow.s16 on its i32 parameter, fold checks the
// constants 1000 and 40000 as s16, and tst(x) returns test.narrow.u8 x.
func narrowModule() (m *ir.Module, chk, tst *ir.Func) {
	m = newModule()
	chk = checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
		b.NewValue(ir.OpCheckNarrow, ir.Void, p[0], s).AuxInt = int64(ir.NarrowS16)
	}, ir.I32)
	b := m.NewFunc("fold", ir.FuncUser, nil, nil).Entry()
	s := k32(b, 0)
	b.NewValue(ir.OpCheckNarrow, ir.Void, k32(b, 1000), s).AuxInt = int64(ir.NarrowS16)
	b.NewValue(ir.OpCheckNarrow, ir.Void, k32(b, 40000), s).AuxInt = int64(ir.NarrowS16)
	b.SetReturn()
	tst = m.NewFunc("tst", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	tb := tst.Entry()
	r := tb.NewValue(ir.OpTestNarrow, ir.I32, tb.Params[0])
	r.AuxInt = int64(ir.NarrowU8)
	tb.SetReturn(r)
	return m, chk, tst
}

// TestNarrowKinds is the C1 test (P4b section 12). At L0 check.narrow.s16 raises
// 6 for 40000 and passes -32768, and test.narrow.u8 flags 256 and -1. The
// printer shows the kind, constfold drops only the in-range constant check, and
// the optimized module lowers to L2 and emits wasm that validates.
func TestNarrowKinds(t *testing.T) {
	m, chk, tst := narrowModule()
	if sig := callStop(t, m, chk, Options{}, int64(40000)); sig.err.Number != 6 {
		t.Errorf("check.narrow.s16(40000) raised %d, want 6", sig.err.Number)
	}
	callOK(t, m, chk, int64(-32768))
	for x, want := range map[int64]int64{255: 0, 256: 1, -1: 1} {
		if got := callOK(t, m, tst, x)[0].(int64); got != want {
			t.Errorf("test.narrow.u8(%d) = %d, want %d", x, got, want)
		}
	}
	if n := strings.Count(ir.Print(m), "check.narrow.s16 "); n != 3 {
		t.Fatalf("before opt: %d check.narrow.s16, want 3", n)
	}
	o := opt.DefaultOptions()
	o.Inline = false // the hand-built functions have no caller and inline would prune them
	if err := opt.Run(m, o); err != nil {
		t.Fatal(err)
	}
	text := ir.Print(m)
	if n := strings.Count(text, "check.narrow.s16 "); n != 2 || !strings.Contains(text, "test.narrow.u8 ") {
		t.Fatalf("after opt: %d check.narrow.s16, want 2 (1000 folded, 40000 kept):\n%s", n, text)
	}
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatal(err)
	}
	out, err := codegen.Emit(m, codegen.Options{Profile: ir.ProfileRelease})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
}
