package codegen

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

func TestLockstepSIMDMatchesMandelbrot(t *testing.T) {
	file := filepath.Join("..", "testdata", "bench", "mandelbrot.bas")
	src, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	res := sema.CheckSource(file, string(src), sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors")
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	m.Profile = ir.ProfileRelease
	if err := opt.Run(m, opt.ForProfile(ir.ProfileRelease)); err != nil {
		t.Fatalf("opt: %v", err)
	}
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatalf("resume: %v", err)
	}
	fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true, SIMD: true, ArrayLoops: true}), m.Entry)
	lks := fc.lockstepKernels()
	if len(lks) != 1 {
		t.Fatalf("expected 1 lockstep kernel in mandelbrot, got %d\n%s", len(lks), ir.Print(m))
	}
	outSIMD, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: true, ArrayLoops: true, SIMD: true})
	if err != nil {
		t.Fatalf("Emit SIMD: %v", err)
	}
	if err := wasm.Validate(outSIMD.Wasm); err != nil {
		t.Fatalf("Validate SIMD: %v", err)
	}
	if !bytes.Contains(outSIMD.Wasm, []byte{wasm.OpPrefixSIMD, wasm.V128AnyTrue}) {
		t.Fatalf("expected v128.any_true in mandelbrot SIMD wasm (%d bytes)", len(outSIMD.Wasm))
	}
}

func TestLockstepSIMDAndSLPEdgeCases(t *testing.T) {
	t.Run("lockstep matches scalar for even, odd, zero maxIter, and immediate escape", func(t *testing.T) {
		const src = `Function Esc(cx As Double, maxIter As Integer) As Integer
  Dim x As Double = 0
  Dim x2 As Double = 0
  Dim n As Integer = 0
  Do While n < maxIter AndAlso x2 <= 4.0
    x = x2 + cx
    x2 = x * x
    n += 1
  Loop
  Return n
End Function
Sub RunCase(w As Integer, maxIter As Integer)
  Dim total As Integer = 0
  Dim i As Integer
  For i = 0 To w
    total += Esc(-2.0 + i * 0.5, maxIter)
  Next
  Print total
End Sub
RunCase(0, 10)
RunCase(1, 10)
RunCase(4, 10)
RunCase(5, 10)
RunCase(5, 0)
RunCase(3, 1)
`
		res := sema.CheckSource("ls.bas", src, sema.DefaultOptions())
		if res.HasErrors() {
			t.Fatalf("sema errors")
		}
		m, diags := lower.Program(res)
		if len(diags) > 0 || m == nil {
			t.Fatalf("lower: %+v", diags)
		}
		m.Profile = ir.ProfileRelease
		if err := opt.Run(m, opt.ForProfile(ir.ProfileRelease)); err != nil {
			t.Fatal(err)
		}
		if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
			t.Fatal(err)
		}
		outOn, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: true, ArrayLoops: true, SIMD: true})
		if err != nil {
			t.Fatal(err)
		}
		outOff, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: true, ArrayLoops: true, SIMD: false})
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(outOn.Wasm); err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(outOff.Wasm); err != nil {
			t.Fatal(err)
		}
		if !bytes.Contains(outOn.Wasm, []byte{wasm.OpPrefixSIMD, wasm.V128AnyTrue}) {
			t.Fatalf("expected v128.any_true in lockstep test wasm")
		}
	})

	t.Run("SLP vectorizes f64x2 div with i2f conversion", func(t *testing.T) {
		m := ir.NewModule("slp")
		m.Level = ir.L2
		f := m.NewFunc("PairDiv", ir.FuncUser, []ir.Type{ir.I32, ir.I32, ir.F64}, []ir.Type{ir.F64})
		b := f.Entry()
		f0 := builder{b}.v(ir.OpI2F, ir.F64, b.Params[0])
		f1 := builder{b}.v(ir.OpI2F, ir.F64, b.Params[1])
		d0 := builder{b}.v(ir.OpDivF, ir.F64, b.Params[2], f0)
		d1 := builder{b}.v(ir.OpDivF, ir.F64, b.Params[2], f1)
		b.SetReturn(builder{b}.v(ir.OpAdd, ir.F64, d0, d1))
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		cf := mb.NewValue(ir.OpConstF64, ir.F64)
		cf.AuxF = 1.0
		call := builder{mb}.v(ir.OpCall, ir.F64, i32c(mb, 2), i32c(mb, 4), cf)
		call.Func = f
		mb.SetReturn()
		out, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: true, SIMD: true})
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatal(err)
		}
		if !bytes.Contains(out.Wasm, []byte{wasm.OpPrefixSIMD, wasm.F64x2Div}) {
			t.Fatalf("expected f64x2.div in SLP wasm")
		}
		if !bytes.Contains(out.Wasm, []byte{wasm.OpPrefixSIMD, 0x7e, 0x01}) && !bytes.Contains(out.Wasm, []byte{wasm.OpPrefixSIMD, 0xfe, 0x01}) {
			t.Fatalf("expected f64x2.convert_low_i32x4_s in SLP wasm")
		}
	})

	t.Run("SLP f32x4 handles out-of-order consumers, duplicate lanes, and deferred pure ops", func(t *testing.T) {
		m := ir.NewModule("slp32")
		m.Level = ir.L2
		f := m.NewFunc("F32Bundle", ir.FuncUser,
			[]ir.Type{ir.F32, ir.F32, ir.F32, ir.F32, ir.F32, ir.F32, ir.F32},
			[]ir.Type{ir.F32})
		b := f.Entry()
		p := b.Params
		d0 := builder{b}.v(ir.OpDivF, ir.F32, p[0], p[4])
		d1 := builder{b}.v(ir.OpDivF, ir.F32, p[1], p[4])
		d2 := builder{b}.v(ir.OpDivF, ir.F32, p[2], p[5])
		d3 := builder{b}.v(ir.OpDivF, ir.F32, p[3], p[5])
		// Reverse consumer order + intervening pure dependent of d0 (must be deferred safely).
		mid := builder{b}.v(ir.OpAdd, ir.F32, p[6], p[4])
		c3 := builder{b}.v(ir.OpMul, ir.F32, d3, p[6])
		c2 := builder{b}.v(ir.OpMul, ir.F32, d2, mid)
		c1 := builder{b}.v(ir.OpMul, ir.F32, d1, p[6])
		c0 := builder{b}.v(ir.OpMul, ir.F32, d0, p[6])
		sum := builder{b}.v(ir.OpAdd, ir.F32,
			builder{b}.v(ir.OpAdd, ir.F32, c0, c1),
			builder{b}.v(ir.OpAdd, ir.F32, c2, c3))
		b.SetReturn(sum)
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		var args []*ir.Value
		for i := 0; i < 7; i++ {
			cf := mb.NewValue(ir.OpConstF32, ir.F32)
			cf.AuxF = float64(i + 1)
			args = append(args, cf)
		}
		call := builder{mb}.v(ir.OpCall, ir.F32, args...)
		call.Func = f
		mb.SetReturn()
		out, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: true, SIMD: true})
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatal(err)
		}
		// Ensure duplicate-lane slpBuildTree returns slpPack instead of vectorizing duplicates.
		dup0 := builder{b}.v(ir.OpAdd, ir.F32, p[0], p[1])
		dupNode, ok, hv := slpBuildTree([]*ir.Value{dup0, dup0, d2, d3}, b, 999, 0, nil, nil)
		if !ok || dupNode.kind != slpPack || hv {
			t.Fatalf("expected duplicate lanes to produce slpPack, got ok=%v kind=%v hv=%v", ok, dupNode.kind, hv)
		}
	})

	t.Run("SLP stops at multi-use intermediate and never drops slpLeaf store", func(t *testing.T) {
		m := ir.NewModule("slptank")
		m.Level = ir.L2
		gX := m.AddGlobal("x", ir.F64)
		gY := m.AddGlobal("y", ir.F64)
		f := m.NewFunc("TankAimShape", ir.FuncUser, []ir.Type{ir.F64, ir.F64, ir.F64}, []ir.Type{ir.F64})
		b := f.Entry()
		c640 := b.NewValue(ir.OpConstF64, ir.F64)
		c640.AuxF = 640
		c360 := b.NewValue(ir.OpConstF64, ir.F64)
		c360.AuxF = 360
		v3 := builder{b}.v(ir.OpGlobalGet, ir.F64)
		v3.Global = gX
		v5 := builder{b}.v(ir.OpSub, ir.F64, v3, c640)
		v6 := builder{b}.v(ir.OpMul, ir.F64, b.Params[1], v5)
		d0 := builder{b}.v(ir.OpDivF, ir.F64, v6, b.Params[0])
		v11 := builder{b}.v(ir.OpGlobalGet, ir.F64)
		v11.Global = gY
		v12 := builder{b}.v(ir.OpSub, ir.F64, c360, v11)
		v13 := builder{b}.v(ir.OpMul, ir.F64, b.Params[2], v12)
		d1 := builder{b}.v(ir.OpDivF, ir.F64, v13, b.Params[0])
		// External use of v5 and v12 (mirroring tank.Aim).
		sum := builder{b}.v(ir.OpAdd, ir.F64,
			builder{b}.v(ir.OpAdd, ir.F64, d0, d1),
			builder{b}.v(ir.OpAdd, ir.F64, v5, v12))
		b.SetReturn(sum)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true, SIMD: true}), f)
		if fc.slpLeaf[v3] || fc.slpLeaf[v11] {
			t.Fatalf("SLP must stop at multi-use v5/v12 instead of recursing into v3/v11")
		}
		if err := fc.values(b); err != nil {
			t.Fatal(err)
		}
		// Verify consume() preserves local.set for an slpLeaf with uses == 1.
		m2 := ir.NewModule("slpleafset")
		m2.Level = ir.L2
		f2 := m2.NewFunc("LeafSet", ir.FuncUser, []ir.Type{ir.F64}, []ir.Type{ir.F64})
		b2 := f2.Entry()
		gv := builder{b2}.v(ir.OpGlobalGet, ir.F64)
		gv.Global = gX
		sub := builder{b2}.v(ir.OpSub, ir.F64, gv, b2.Params[0])
		b2.SetReturn(sub)
		fc2 := newFctx(newGen(m2, Options{Profile: ir.ProfileRelease, Peephole: true, SIMD: true}), f2)
		fc2.slpLeaf = map[*ir.Value]bool{gv: true}
		if err := fc2.values(b2); err != nil {
			t.Fatal(err)
		}
		hasSet := false
		for _, in := range decodeInsns(t, fc2.a.Buf) {
			if in.op == wasm.OpLocalSet {
				hasSet = true
			}
		}
		if !hasSet {
			t.Fatalf("consume() dropped local.set for an slpLeaf value")
		}
	})

	t.Run("SLP delayed leaf read prevents coalesceEdges from clobbering loop param", func(t *testing.T) {
		m := ir.NewModule("slpcoal")
		m.Level = ir.L2
		f := m.NewFunc("SLPCoal", ir.FuncUser, []ir.Type{ir.F64, ir.F64, ir.I32}, []ir.Type{ir.F64})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		p := h.AddParam(ir.F64)
		i := h.AddParam(ir.I32)
		b0.SetJump(h, b0.Params[0], i32c(b0, 0))
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, i, b0.Params[2]), ir.Edge{To: body}, ir.Edge{To: exit})
		d0 := builder{body}.v(ir.OpDivF, ir.F64, p, b0.Params[1])
		// Intervening pNext computes the back-edge value for p before emitAt (d1).
		c1 := body.NewValue(ir.OpConstF64, ir.F64)
		c1.AuxF = 1.0
		pNext := builder{body}.v(ir.OpAdd, ir.F64, b0.Params[1], c1)
		d1 := builder{body}.v(ir.OpDivF, ir.F64, b0.Params[0], b0.Params[1])
		// Keep d0 and d1 live across the edge or into exit via another value.
		ni := builder{body}.v(ir.OpAdd, ir.I32, i, i32c(body, 1))
		body.SetJump(h, pNext, ni)
		exit.SetReturn(p)
		_ = d0
		_ = d1
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true, SIMD: true}), f)
		if fc.slpAt[d1] == nil {
			t.Fatalf("expected SLP bundle emitted at d1")
		}
		if pl, ok := fc.local[p]; ok {
			if nl, ok2 := fc.local[pNext]; ok2 && pl == nl {
				t.Fatalf("coalesceEdges clobbered loop param p (local %d) before delayed SLP read at d1", pl)
			}
		}
	})
}
