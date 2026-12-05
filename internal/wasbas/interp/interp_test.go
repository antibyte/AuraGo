package interp

import (
	"context"
	"math"
	"testing"

	"aurago/internal/wasbas/ir"
)

func k32(b *ir.Block, n int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = n
	return v
}

func newModule() *ir.Module {
	m := ir.NewModule("t")
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 3, Col: 5, EndLine: 3, EndCol: 9})
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	return m
}

func mustInterp(t *testing.T, m *ir.Module, o Options) *interp {
	t.Helper()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	it, err := newInterp(context.Background(), m, o)
	if err != nil {
		t.Fatalf("compile: %v", err)
	}
	return it
}

func callOK(t *testing.T, m *ir.Module, f *ir.Func, args ...any) []any {
	t.Helper()
	it := mustInterp(t, m, Options{})
	var res []any
	if sig := it.protect(func() { res = it.callFunc(f, args) }); sig != nil {
		t.Fatalf("%s stopped: %+v", f.Name, *sig)
	}
	return res
}

func callStop(t *testing.T, m *ir.Module, f *ir.Func, o Options, args ...any) stopSignal {
	t.Helper()
	it := mustInterp(t, m, o)
	sig := it.protect(func() { it.callFunc(f, args) })
	if sig == nil {
		t.Fatalf("%s: expected a stop", f.Name)
	}
	return *sig
}

func binFunc(m *ir.Module, op ir.Op, t, rt ir.Type) *ir.Func {
	f := m.NewFunc("bin", ir.FuncUser, []ir.Type{t, t}, []ir.Type{rt})
	b := f.Entry()
	b.SetReturn(b.NewValue(op, rt, b.Params[0], b.Params[1]))
	return f
}

func unFunc(m *ir.Module, op ir.Op, t, rt ir.Type) *ir.Func {
	f := m.NewFunc("un", ir.FuncUser, []ir.Type{t}, []ir.Type{rt})
	b := f.Entry()
	b.SetReturn(b.NewValue(op, rt, b.Params[0]))
	return f
}

func TestIntOps(t *testing.T) {
	cases := []struct {
		op   ir.Op
		ty   ir.Type
		a, b int64
		want int64
	}{
		{ir.OpAdd, ir.I32, 2147483647, 1, -2147483648},
		{ir.OpMul, ir.I32, 65536, 65536, 0},
		{ir.OpSub, ir.I64, math.MinInt64, 1, math.MaxInt64},
		{ir.OpDivS, ir.I32, -2147483648, -1, -2147483648},
		{ir.OpRemS, ir.I32, -7, 2, -1},
		{ir.OpRemS, ir.I32, -2147483648, -1, 0},
		{ir.OpDivS, ir.I64, -7, 2, -3},
		{ir.OpShl, ir.I32, 1, 33, 2},
		{ir.OpShrU, ir.I32, -1, 28, 15},
		{ir.OpShrS, ir.I32, -16, 2, -4},
		{ir.OpRotl, ir.I32, -2147483647, 1, 3},
		{ir.OpShrU, ir.I64, -1, 60, 15},
		{ir.OpXor, ir.I32, 5, 3, 6},
		{ir.OpAnd, ir.I64, -1, 255, 255},
	}
	for _, c := range cases {
		m := newModule()
		f := binFunc(m, c.op, c.ty, c.ty)
		if got := callOK(t, m, f, c.a, c.b)[0].(int64); got != c.want {
			t.Errorf("%s.%s(%d, %d) = %d, want %d", c.op, c.ty, c.a, c.b, got, c.want)
		}
	}
	cmp := []struct {
		op   ir.Op
		ty   ir.Type
		a, b int64
		want int64
	}{
		{ir.OpLtU, ir.I32, -1, 1, 0}, {ir.OpLt, ir.I64, -1, 1, 1}, {ir.OpGeU, ir.I64, -1, 1, 1}, {ir.OpNe, ir.I32, 4, 4, 0},
	}
	for _, c := range cmp {
		m := newModule()
		f := binFunc(m, c.op, c.ty, ir.I32)
		if got := callOK(t, m, f, c.a, c.b)[0].(int64); got != c.want {
			t.Errorf("%s.%s(%d, %d) = %d, want %d", c.op, c.ty, c.a, c.b, got, c.want)
		}
	}
}

func TestFloatOps(t *testing.T) {
	x32, y32 := float32(0.1), float32(0.2)
	m := newModule()
	add := binFunc(m, ir.OpAdd, ir.F32, ir.F32)
	if got := callOK(t, m, add, float64(x32), float64(y32))[0].(float64); got != float64(x32+y32) {
		t.Errorf("f32 add = %v, want %v", got, x32+y32)
	}
	m = newModule()
	div := binFunc(m, ir.OpDivF, ir.F64, ir.F64)
	if got := callOK(t, m, div, 1.0, 0.0)[0].(float64); !math.IsInf(got, 1) {
		t.Errorf("1/0 = %v", got)
	}
	m = newModule()
	ne := binFunc(m, ir.OpNe, ir.F64, ir.I32)
	if got := callOK(t, m, ne, math.NaN(), math.NaN())[0].(int64); got != 1 {
		t.Error("NaN <> NaN must be 1")
	}
	for in, want := range map[float64]int64{2.5: 2, 3.5: 4, -2.5: -2, 0.5: 0, 1.5: 2} {
		m = newModule()
		f := unFunc(m, ir.OpF2I, ir.F64, ir.I32)
		if got := callOK(t, m, f, in)[0].(int64); got != want {
			t.Errorf("f2i(%v) = %d, want %d", in, got, want)
		}
	}
	m = newModule()
	i2f := unFunc(m, ir.OpI2F, ir.I32, ir.F32)
	if got := callOK(t, m, i2f, int64(16777217))[0].(float64); got != 16777216 {
		t.Errorf("i2f f32(16777217) = %v", got)
	}
	m = newModule()
	demote := unFunc(m, ir.OpF2F, ir.F64, ir.F32)
	if got := callOK(t, m, demote, 0.1)[0].(float64); got != float64(float32(0.1)) {
		t.Errorf("f2f = %v", got)
	}
	m = newModule()
	bits := unFunc(m, ir.OpBits, ir.F64, ir.I64)
	if got := callOK(t, m, bits, 1.0)[0].(int64); got != 0x3FF0000000000000 {
		t.Errorf("bits(1.0) = %x", got)
	}
}

func checkFunc(m *ir.Module, build func(b *ir.Block, p []*ir.Value, stmt *ir.Value), params ...ir.Type) *ir.Func {
	f := m.NewFunc("chk", ir.FuncUser, params, nil)
	b := f.Entry()
	build(b, b.Params, k32(b, 0))
	b.SetReturn()
	return f
}

func TestBoundsCheckRaises(t *testing.T) {
	m := newModule()
	f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
		b.NewValue(ir.OpCheckBounds, ir.Void, p[0], p[1], s)
	}, ir.I32, ir.I32)
	callOK(t, m, f, int64(4), int64(5))
	for _, idx := range []int64{5, -1} {
		sig := callStop(t, m, f, Options{}, idx, int64(5))
		if sig.reason != StopError || sig.err.Number != 9 || sig.err.Stmt != 0 || sig.err.Line != 3 || sig.err.Col != 5 || sig.err.Message != "Subscript out of range" {
			t.Errorf("idx %d: %+v %+v", idx, sig, sig.err)
		}
	}
}

func TestOverflowAndConversionChecks(t *testing.T) {
	cases := []struct {
		kind  ir.ArithKind
		ty    ir.Type
		a, b  int64
		raise bool
	}{
		{ir.ArithAdd, ir.I32, 2147483647, 1, true}, {ir.ArithAdd, ir.I32, 2147483646, 1, false},
		{ir.ArithSub, ir.I64, math.MinInt64, 1, true}, {ir.ArithMul, ir.I32, 46341, 46341, true},
		{ir.ArithMul, ir.I64, 3037000500, 3037000500, true}, {ir.ArithMul, ir.I64, -1, math.MinInt64, true},
		{ir.ArithMul, ir.I64, 3037000499, 3037000499, false}, {ir.ArithDivS, ir.I32, -2147483648, -1, true},
		{ir.ArithNeg, ir.I32, -2147483648, 0, true}, {ir.ArithAbs, ir.I64, math.MinInt64, 0, true},
		{ir.ArithNeg, ir.I32, 5, 0, false},
	}
	for _, c := range cases {
		m := newModule()
		f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
			var v *ir.Value
			if c.kind == ir.ArithNeg || c.kind == ir.ArithAbs {
				v = b.NewValue(ir.OpCheckOverflow, ir.Void, p[0], s)
			} else {
				v = b.NewValue(ir.OpCheckOverflow, ir.Void, p[0], p[1], s)
			}
			v.AuxInt = int64(c.kind)
		}, c.ty, c.ty)
		it := mustInterp(t, m, Options{})
		sig := it.protect(func() { it.callFunc(f, []any{c.a, c.b}) })
		if (sig != nil) != c.raise || (sig != nil && sig.err.Number != 6) {
			t.Errorf("overflow %s %s (%d, %d): stop %+v, want raise=%v", c.kind, c.ty, c.a, c.b, sig, c.raise)
		}
	}
	f2i := map[float64]bool{2147483647.4: false, 2147483647.5: true, -2147483648.5: false, -2147483648.6: true, math.NaN(): true}
	for x, raise := range f2i {
		m := newModule()
		f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
			b.NewValue(ir.OpCheckF2I, ir.Void, p[0], s).AuxInt = int64(ir.KI32)
		}, ir.F64)
		it := mustInterp(t, m, Options{})
		if sig := it.protect(func() { it.callFunc(f, []any{x}) }); (sig != nil) != raise {
			t.Errorf("check.f2i.i32(%v): stop %+v, want raise=%v", x, sig, raise)
		}
	}
	m := newModule()
	f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
		b.NewValue(ir.OpCheckNarrow, ir.Void, p[0], s)
	}, ir.I64)
	if sig := callStop(t, m, f, Options{}, int64(2147483648)); sig.err.Number != 6 {
		t.Error("check.narrow must raise 6")
	}
	callOK(t, m, f, int64(-2147483648))
}

func TestCallsLoopsAndParallelEdges(t *testing.T) {
	m := newModule()
	fib := m.NewFunc("Fib", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := fib.Entry()
	n := b0.Params[0]
	small, big := fib.NewBlock(), fib.NewBlock()
	b0.SetIf(b0.NewValue(ir.OpLt, ir.I32, n, k32(b0, 2)), ir.Edge{To: small}, ir.Edge{To: big})
	small.SetReturn(n)
	c1 := big.NewValue(ir.OpCall, ir.I32, big.NewValue(ir.OpSub, ir.I32, n, k32(big, 1)))
	c1.Func = fib
	c2 := big.NewValue(ir.OpCall, ir.I32, big.NewValue(ir.OpSub, ir.I32, n, k32(big, 2)))
	c2.Func = fib
	big.SetReturn(big.NewValue(ir.OpAdd, ir.I32, c1, c2))
	if got := callOK(t, m, fib, int64(20))[0].(int64); got != 6765 {
		t.Fatalf("Fib(20) = %d", got)
	}
	m = newModule()
	sw := m.NewFunc("Swap", ir.FuncUser, []ir.Type{ir.I32, ir.I32, ir.I32}, []ir.Type{ir.I32, ir.I32})
	e := sw.Entry()
	head, body, exit := sw.NewBlock(), sw.NewBlock(), sw.NewBlock()
	x, y, k := head.AddParam(ir.I32), head.AddParam(ir.I32), head.AddParam(ir.I32)
	e.SetJump(head, e.Params[0], e.Params[1], e.Params[2])
	head.SetIf(head.NewValue(ir.OpGt, ir.I32, k, k32(head, 0)), ir.Edge{To: body}, ir.Edge{To: exit})
	body.SetJump(head, y, x, body.NewValue(ir.OpSub, ir.I32, k, k32(body, 1)))
	exit.SetReturn(x, y)
	res := callOK(t, m, sw, int64(1), int64(2), int64(3))
	if res[0].(int64) != 2 || res[1].(int64) != 1 {
		t.Fatalf("Swap x3 = %v, want [2 1]", res)
	}
}

func TestHeapObjects(t *testing.T) {
	m := newModule()
	str := m.StrType()
	pt := m.StructType("T_P", []ir.Field{{Name: "x", Type: ir.F64}, {Name: "s", Type: ir.Ref(str)}, {Name: "n", Type: ir.I32}})
	f := m.NewFunc("Objs", ir.FuncUser, nil, []ir.Type{ir.I32, ir.I32, ir.I32, ir.F64})
	b := f.Entry()
	op := func(o ir.Op, t ir.Type, h *ir.HeapType, args ...*ir.Value) *ir.Value {
		v := b.NewValue(o, t, args...)
		v.Heap = h
		return v
	}
	s := op(ir.OpDataNew, ir.Ref(str), str, k32(b, 2), k32(b, 97))
	op(ir.OpDataSet, ir.Void, str, s, k32(b, 1), k32(b, 98))
	w := op(ir.OpDataNew, ir.Ref(str), str, k32(b, 5), k32(b, 32))
	op(ir.OpDataCopy, ir.Void, str, w, k32(b, 1), s, k32(b, 0), k32(b, 2))
	op(ir.OpDataFill, ir.Void, str, w, k32(b, 3), k32(b, 122), k32(b, 2))
	ln := op(ir.OpDataLen, ir.I32, str, w)
	u1 := op(ir.OpDataGet, ir.I32, str, w, k32(b, 2))
	u4 := op(ir.OpDataGet, ir.I32, str, w, k32(b, 4))
	half := b.NewValue(ir.OpConstF64, ir.F64)
	half.AuxF = 0.5
	p := op(ir.OpStructNew, ir.Ref(pt), pt, half, s, k32(b, 7))
	set := op(ir.OpStructSet, ir.Void, pt, p, b.NewValue(ir.OpAdd, ir.F64, half, half))
	set.AuxInt = 0
	px := op(ir.OpStructGet, ir.F64, pt, p)
	b.SetReturn(ln, u1, u4, px)
	res := callOK(t, m, f)
	if res[0].(int64) != 5 || res[1].(int64) != 98 || res[2].(int64) != 122 || res[3].(float64) != 1.0 {
		t.Fatalf("objects = %v, want [5 98 122 1]", res)
	}
}

func TestLimits(t *testing.T) {
	m := newModule()
	spin := m.NewFunc("Spin", ir.FuncUser, nil, nil)
	loop := spin.NewBlock()
	spin.Entry().SetJump(loop)
	loop.SetJump(loop)
	if sig := callStop(t, m, spin, Options{MaxSteps: 1000}); sig.reason != StopStepLimit {
		t.Errorf("spin: %+v", sig)
	}
	m = newModule()
	rec := m.NewFunc("Rec", ir.FuncUser, nil, nil)
	rb := rec.Entry()
	rb.NewValue(ir.OpCall, ir.Void).Func = rec
	rb.SetReturn()
	if sig := callStop(t, m, rec, Options{MaxDepth: 50}); sig.reason != StopError || sig.err.Number != 28 {
		t.Errorf("recursion: %+v", sig)
	}
	m = newModule()
	d := m.DataType(ir.I32)
	big := m.NewFunc("Big", ir.FuncUser, nil, nil)
	bb := big.Entry()
	bb.NewValue(ir.OpDataNew, ir.Ref(d), k32(bb, 1000000), k32(bb, 0)).Heap = d
	bb.SetReturn()
	if sig := callStop(t, m, big, Options{MaxHeap: 1024}); sig.reason != StopMemoryLimit {
		t.Errorf("heap: %+v", sig)
	}
	m = newModule()
	un := m.NewFunc("Un", ir.FuncUser, nil, nil)
	un.Entry().SetUnreachable()
	if sig := callStop(t, m, un, Options{}); sig.reason != StopInternal {
		t.Errorf("unreachable: %+v", sig)
	}
}

func TestL2StateOps(t *testing.T) {
	m := newModule()
	m.Level = ir.L2
	fr := m.FrameType("frame_F", []ir.Field{{Name: "v", Type: ir.I32}})
	f := m.NewFunc("F", ir.FuncUser, nil, []ir.Type{ir.I32, ir.I32, ir.I32, ir.I32, ir.I32})
	f.Resumable = true
	f.Frame = fr
	f.NumStates = 1
	b := f.Entry()
	b.ResumeState = 0
	b.NewValue(ir.OpModeSet, ir.Void).AuxInt = ir.ModeUnwinding
	mc := b.NewValue(ir.OpModeCheck, ir.I32)
	mc.AuxInt = ir.ModeUnwinding
	d1 := b.NewValue(ir.OpFuelDec, ir.I32)
	d1.AuxInt = 3
	d2 := b.NewValue(ir.OpFuelDec, ir.I32)
	d2.AuxInt = 3
	sv := b.NewValue(ir.OpSaveFrame, ir.Void, k32(b, 42))
	sv.Heap = fr
	sv.AuxInt = 2
	ld := b.NewValue(ir.OpLoadFrame, ir.Ref(fr))
	ld.Heap = fr
	st := b.NewValue(ir.OpStructGet, ir.I32, ld)
	st.Heap = fr
	val := b.NewValue(ir.OpStructGet, ir.I32, ld)
	val.Heap = fr
	val.AuxInt = 1
	b.SetReturn(mc, d1, d2, st, val)
	it := mustInterp(t, m, Options{Fuel: 5})
	var res []any
	if sig := it.protect(func() { res = it.callFunc(f, nil) }); sig != nil {
		t.Fatalf("stopped: %+v", *sig)
	}
	want := []int64{1, 0, 1, 2, 42}
	for i, w := range want {
		if res[i].(int64) != w {
			t.Fatalf("results = %v, want %v", res, want)
		}
	}
	if len(it.cont) != 0 || it.mode != ir.ModeUnwinding {
		t.Fatal("frame stack or mode state wrong")
	}
}

func TestNewDataChargesReferenceArraysFully(t *testing.T) {
	it := mustInterp(t, newModule(), Options{})
	const n = 10
	for _, c := range []struct {
		name string
		cls  int32
		want int64
	}{
		{"str", dataStr, 16 + 8*n},
		{"int", dataInt, 16 + 8*n},
		{"flt", dataFlt, 16 + 8*n},
		{"ref", dataRef, 16 + 16*n},
	} {
		before := it.heap
		it.newData(c.cls, n, 0, 0, nil)
		if got := it.heap - before; got != c.want {
			t.Errorf("%s: charged %d, want %d", c.name, got, c.want)
		}
	}
}
