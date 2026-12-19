package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func TestReleaseConstantDivMod(t *testing.T) {
	for _, op := range []ir.Op{ir.OpDivS, ir.OpRemS} {
		for _, tc := range []struct {
			divisor            int32
			profile            ir.Profile
			peephole, multiply bool
		}{
			{37, ir.ProfileRelease, true, true},
			{-7, ir.ProfileRelease, true, true},
			{2147483647, ir.ProfileRelease, true, true},
			{0, ir.ProfileRelease, true, false},
			{-1, ir.ProfileRelease, true, false},
			{8, ir.ProfileRelease, true, false},
			{-2147483648, ir.ProfileRelease, true, false},
			{37, ir.ProfileRelease, false, false},
			{37, ir.ProfileIDERun, true, false},
			{37, ir.ProfileDebug, true, false},
		} {
			m := ir.NewModule("constant_divisor")
			f := m.NewFunc("Calc", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
			b := f.Entry()
			b.SetReturn(b.NewValue(op, ir.I32, b.Params[0], i32c(b, int64(tc.divisor))))
			fc := newFctx(newGen(m, Options{Profile: tc.profile, Peephole: tc.peephole}), f)
			if err := fc.values(b); err != nil {
				t.Fatal(err)
			}
			var mul, div bool
			for _, in := range decodeInsns(t, fc.a.Buf) {
				switch in.op {
				case wasm.OpI64Mul:
					mul = true
				case wasm.OpI32DivS, wasm.OpI32RemS:
					div = true
				}
			}
			if mul != tc.multiply || mul && div || tc.divisor == 0 && !div {
				t.Errorf("%s divisor=%d profile=%v peephole=%v: i64.mul=%v, div/rem=%v", op, tc.divisor, tc.profile, tc.peephole, mul, div)
			}
		}
	}
}
