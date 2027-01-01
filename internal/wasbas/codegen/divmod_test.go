package codegen

import (
	"math"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func TestReleasePairedDivMod(t *testing.T) {
	for _, typ := range []ir.Type{ir.I32, ir.I64} {
		for _, tc := range []struct {
			name    string
			profile ir.Profile
			peep    bool
			paired  bool
		}{
			{"quotient first", ir.ProfileRelease, true, true},
			{"remainder first", ir.ProfileRelease, true, true},
			{"different dividend", ir.ProfileRelease, true, false},
			{"different divisor", ir.ProfileRelease, true, false},
			{"disabled", ir.ProfileRelease, false, false},
			{"ide", ir.ProfileIDERun, true, false},
			{"debug", ir.ProfileDebug, true, false},
		} {
			m := ir.NewModule("divmod")
			f := m.NewFunc("Pair", ir.FuncUser, []ir.Type{typ, typ, typ}, []ir.Type{typ})
			b := f.Entry()
			x, y := b.Params[0], b.Params[1]
			first, second := ir.OpDivS, ir.OpRemS
			if tc.name == "remainder first" {
				first, second = second, first
			}
			a := b.NewValue(first, typ, x, y)
			if tc.name == "different dividend" {
				x = b.Params[2]
			}
			if tc.name == "different divisor" {
				y = b.Params[2]
			}
			c := b.NewValue(second, typ, x, y)
			b.SetReturn(b.NewValue(ir.OpAdd, typ, a, c))
			fc := newFctx(newGen(m, Options{Profile: tc.profile, Peephole: tc.peep}), f)
			if err := fc.values(b); err != nil {
				t.Fatal(err)
			}
			var div, rem int
			for _, in := range decodeInsns(t, fc.a.Buf) {
				switch in.op {
				case wasm.OpI32DivS, wasm.OpI64DivS:
					div++
				case wasm.OpI32RemS, wasm.OpI64RemS:
					rem++
				}
			}
			if div != 1 || (rem == 0) != tc.paired {
				t.Errorf("%s %s: div=%d rem=%d, want paired=%v", typ, tc.name, div, rem, tc.paired)
			}
		}
	}
}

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

func TestPow2RemS(t *testing.T) {
	for _, tc := range []struct {
		name    string
		typ     ir.Type
		div     int64
		peep    bool
		wantRem bool
		remOp   byte
		cOp     ir.Op
	}{
		{"i32_1", ir.I32, 1, true, false, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_neg1", ir.I32, -1, true, false, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_2", ir.I32, 2, true, false, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_neg8", ir.I32, -8, true, false, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_maxpow2", ir.I32, 1 << 30, true, false, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_negmaxpow2", ir.I32, -(1 << 30), true, false, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_0", ir.I32, 0, true, true, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_minint", ir.I32, math.MinInt32, true, true, wasm.OpI32RemS, ir.OpConstI32},
		{"i32_peep_off", ir.I32, 8, false, true, wasm.OpI32RemS, ir.OpConstI32},
		{"i64_1", ir.I64, 1, true, false, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_neg1", ir.I64, -1, true, false, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_2", ir.I64, 2, true, false, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_neg8", ir.I64, -8, true, false, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_maxpow2", ir.I64, 1 << 62, true, false, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_negmaxpow2", ir.I64, -(1 << 62), true, false, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_0", ir.I64, 0, true, true, wasm.OpI64RemS, ir.OpConstI64},
		{"i64_minint", ir.I64, math.MinInt64, true, true, wasm.OpI64RemS, ir.OpConstI64},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := ir.NewModule("pow2rem")
			m.Level = ir.L2
			f := m.NewFunc("Rem", ir.FuncUser, []ir.Type{tc.typ}, []ir.Type{tc.typ})
			b := f.Entry()
			c := b.NewValue(tc.cOp, tc.typ)
			c.AuxInt = tc.div
			b.SetReturn(b.NewValue(ir.OpRemS, tc.typ, b.Params[0], c))
			main := m.NewFunc("$main", ir.FuncMain, nil, nil)
			mb := main.Entry()
			mc := mb.NewValue(tc.cOp, tc.typ)
			mc.AuxInt = 7
			call := builder{mb}.v(ir.OpCall, tc.typ, mc)
			call.Func = f
			mb.SetReturn()
			g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: tc.peep})
			g.emitBody = structured(g)
			mod, err := g.build()
			if err != nil {
				t.Fatal(err)
			}
			if err := wasm.ValidateModule(mod); err != nil {
				t.Fatal(err)
			}
			hasRem := false
			for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
				if in.op == tc.remOp {
					hasRem = true
				}
			}
			if hasRem != tc.wantRem {
				t.Fatalf("hasRem=%v, want %v", hasRem, tc.wantRem)
			}
		})
	}
}

func TestReleasePairedI64Const10(t *testing.T) {
	for _, order := range []string{"div first", "rem first"} {
		t.Run(order, func(t *testing.T) {
			m := ir.NewModule("dm64")
			f := m.NewFunc("Pair10", ir.FuncUser, []ir.Type{ir.I64}, []ir.Type{ir.I64})
			b := f.Entry()
			c := b.NewValue(ir.OpConstI64, ir.I64)
			c.AuxInt = 10
			first, second := ir.OpDivS, ir.OpRemS
			if order == "rem first" {
				first, second = second, first
			}
			a := b.NewValue(first, ir.I64, b.Params[0], c)
			d := b.NewValue(second, ir.I64, b.Params[0], c)
			b.SetReturn(b.NewValue(ir.OpAdd, ir.I64, a, d))
			fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
			if err := fc.values(b); err != nil {
				t.Fatal(err)
			}
			divs, rems := 0, 0
			for _, in := range decodeInsns(t, fc.a.Buf) {
				if in.op == wasm.OpI64DivS {
					divs++
				}
				if in.op == wasm.OpI64RemS {
					rems++
				}
			}
			if divs != 1 || rems != 0 {
				t.Fatalf("%s: divs=%d rems=%d, want 1 and 0", order, divs, rems)
			}
		})
	}
}

func TestDivSignUnsignedAndSoundness(t *testing.T) {
	t.Run("non-negative dividend and masked positive divisor emit div_u and rem_u", func(t *testing.T) {
		m := ir.NewModule("ds")
		m.Level = ir.L2
		f := m.NewFunc("DM", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b := f.Entry()
		x := builder{b}.v(ir.OpAnd, ir.I32, b.Params[0], i32c(b, 0x7fffffff))
		d := builder{b}.v(ir.OpAdd, ir.I32, builder{b}.v(ir.OpAnd, ir.I32, b.Params[0], i32c(b, 4095)), i32c(b, 1))
		q := builder{b}.v(ir.OpDivS, ir.I32, x, d)
		r := builder{b}.v(ir.OpRemS, ir.I32, x, d)
		b.SetReturn(builder{b}.v(ir.OpAdd, ir.I32, q, r))
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if err := fc.values(b); err != nil {
			t.Fatal(err)
		}
		hasDivU, hasDivS := false, false
		for _, in := range decodeInsns(t, fc.a.Buf) {
			if in.op == wasm.OpI32DivU {
				hasDivU = true
			}
			if in.op == wasm.OpI32DivS {
				hasDivS = true
			}
		}
		if !hasDivU || hasDivS {
			t.Fatalf("expected i32.div_u without i32.div_s: div_u=%v div_s=%v", hasDivU, hasDivS)
		}
	})

	t.Run("induction var with start > lim stays sound", func(t *testing.T) {
		m := ir.NewModule("ds_sound")
		m.Level = ir.L2
		f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		p := h.AddParam(ir.I32)
		b0.SetJump(h, i32c(b0, math.MaxInt32))
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, p, i32c(h, 10)), ir.Edge{To: body}, ir.Edge{To: exit})
		body.SetJump(h, builder{body}.v(ir.OpAdd, ir.I32, p, i32c(body, 1)))
		exit.SetReturn(p)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		ds := fc.initDivSign()
		if got := ds.base[p].maxVal; got < math.MaxInt32 {
			t.Fatalf("maxVal=%d < MaxInt32 for start=MaxInt32, lim=10", got)
		}
	})
}
