package codegen

import (
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func stubBody(f *ir.Func) (wasm.FuncBody, error) {
	return wasm.FuncBody{Body: []byte{wasm.OpUnreachable, wasm.OpEnd}}, nil
}

func hostCall(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// runtimeModule has a string, two globals, a used print_str and an unused timer import.
func runtimeModule() *ir.Module {
	m := ir.NewModule("t")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	m.AddGlobal("count", ir.I64)
	m.AddGlobal("name", str)
	m.AddString([]uint16{'h', 'i'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, str)
	hostCall(m, b, "wb.print_str", ir.Void, s)
	host.Use(m, "wb.timer")
	b.SetReturn()
	return m
}

func buildWith(t *testing.T, m *ir.Module, emit func(g *gen) func(f *ir.Func) (wasm.FuncBody, error)) (*gen, *wasm.Module) {
	t.Helper()
	g := newGen(m, Options{Profile: ir.ProfileRelease})
	g.emitBody = emit(g)
	mod, err := g.build()
	if err != nil {
		t.Fatalf("build: %v", err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
	bin, _ := mod.Encode()
	if err := wasm.Validate(bin); err != nil {
		t.Fatalf("Validate(encoded): %v", err)
	}
	return g, mod
}

func buildStub(t *testing.T, m *ir.Module) (*gen, *wasm.Module) {
	t.Helper()
	return buildWith(t, m, func(*gen) func(*ir.Func) (wasm.FuncBody, error) { return stubBody })
}

func TestBuildRuntimeModule(t *testing.T) {
	g, mod := buildStub(t, runtimeModule())
	if got, want := g.importNames(), []string{"wb.print_str", "wb.rt_error"}; !reflect.DeepEqual(got, want) {
		t.Errorf("imports = %v, want %v", got, want)
	}
	want := []string{"memory", "wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in"}
	if got := g.exportNames(); !reflect.DeepEqual(got, want) {
		t.Errorf("exports = %v, want %v", got, want)
	}
	if len(mod.Funcs) != 1+rtCount || len(mod.Code) != 1+rtCount {
		t.Errorf("%d defined functions, want %d", len(mod.Funcs), 1+rtCount)
	}
	if g.funcBase != 2 || g.rtBase != 3 || g.rtIndex(rtMain) != 4 {
		t.Errorf("funcBase %d rtBase %d", g.funcBase, g.rtBase)
	}
	if len(mod.Globals) != 6 || g.gMode != 2 || g.gStack != 5 {
		t.Errorf("%d globals, gMode %d gStack %d", len(mod.Globals), g.gMode, g.gStack)
	}
	if !mod.HasDataCount || len(mod.Data) != 1 || !mod.Data[0].Passive || string(mod.Data[0].Bytes) != "h\x00i\x00" {
		t.Errorf("data = %+v", mod.Data)
	}
	types := mod.Types[0].Types
	if !mod.Types[0].Explicit || types[0].Comp.Kind != wasm.CompArray || types[0].Comp.Elem.Type != wasm.I16 {
		t.Errorf("type 0 is not $str: %+v", types[0])
	}
	if !g.synthFrame || g.frameIdx != 1 || types[1].Final || g.stackIdx != 2 {
		t.Errorf("frame %d (synth %v) stack %d", g.frameIdx, g.synthFrame, g.stackIdx)
	}
	pt := types[mod.Imports[0].Type].Comp
	if !reflect.DeepEqual(pt.Params, []wasm.ValType{wasm.I32, wasm.I32}) || len(pt.Results) != 0 {
		t.Errorf("print_str type = %+v", pt)
	}
}

func TestFrameAndImportLowering(t *testing.T) {
	m := ir.NewModule("f")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	fr := m.FrameType("frame_main", []ir.Field{{Name: "s0", Type: str}})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	hostCall(m, b, "wb.rt_error", ir.Void, b.NewValue(ir.OpConstI32, ir.I32), b.NewValue(ir.OpConstI32, ir.I32))
	hostCall(m, b, "wb.input_line", ir.I32)
	hostCall(m, b, "wb.inkey", str)
	b.SetUnreachable()
	g, mod := buildStub(t, m)
	if g.synthFrame || g.frameIdx != 1 || g.typeIdx[fr] != 2 {
		t.Fatalf("frame indices: base %d sub %d", g.frameIdx, g.typeIdx[fr])
	}
	sub := mod.Types[0].Types[2]
	if !sub.Final || !reflect.DeepEqual(sub.Supers, []uint32{1}) || len(sub.Comp.Fields) != 2 || !sub.Comp.Fields[1].Mutable {
		t.Errorf("frame subtype = %+v", sub)
	}
	if got := strings.Join(g.importNames(), ","); got != "wb.rt_error,wb.input_line,wb.inkey" {
		t.Errorf("imports = %s", got)
	}
	in := g.hostImp[1]
	if !in.suspends || !reflect.DeepEqual(in.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("input_line lowered to %+v", in)
	}
	if ik := g.hostImp[2]; !ik.strResult || !reflect.DeepEqual(ik.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("inkey lowered to %+v", ik)
	}
	if g.rtError != 0 || len(g.hostImp[0].results) != 0 {
		t.Errorf("rt_error index %d", g.rtError)
	}
}

// straight emits single-block functions only (enough to type-check instruction selection).
func straight(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, f)
		b := f.Entry()
		if err := fc.values(b); err != nil {
			return wasm.FuncBody{}, err
		}
		switch b.Term.Kind {
		case ir.TermReturn:
			fc.ret(b.Term.Args)
		default:
			fc.a.Unreachable()
		}
		return fc.body()
	}
}

type builder struct {
	b *ir.Block
}

func (x builder) v(op ir.Op, t ir.Type, args ...*ir.Value) *ir.Value {
	return x.b.NewValue(op, t, args...)
}

func (x builder) aux(op ir.Op, t ir.Type, aux int64, args ...*ir.Value) *ir.Value {
	v := x.b.NewValue(op, t, args...)
	v.AuxInt = aux
	return v
}

func (x builder) heap(op ir.Op, t ir.Type, h *ir.HeapType, aux int64, args ...*ir.Value) *ir.Value {
	v := x.b.NewValue(op, t, args...)
	v.Heap = h
	v.AuxInt = aux
	return v
}

func (x builder) f64(f float64) *ir.Value {
	v := x.b.NewValue(ir.OpConstF64, ir.F64)
	v.AuxF = f
	return v
}

// selectModule: Calc(a i32, n i64, x f64, s ref $str) -> i64 uses every op class; Pair returns a tuple;
// Boom raises; $main calls Calc and Boom. Calc is resumable so that the L2 ops are legal.
func selectModule() *ir.Module {
	m := ir.NewModule("sel")
	m.Level = ir.L2
	strH := m.StrType()
	str := ir.Ref(strH)
	dat := m.DataType(ir.I32)
	pt := m.StructType("T_P", []ir.Field{{Name: "x", Type: ir.F64}, {Name: "s", Type: str}})
	fr := m.FrameType("frame_Calc", []ir.Field{{Name: "s0", Type: ir.I64}})
	gl := m.AddGlobal("total", ir.I64)
	m.AddString([]uint16{'o', 'k'})
	st := m.AddStmt(ir.StmtInfo{Line: 1, Col: 1, EndLine: 1, EndCol: 2})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	pair := m.NewFunc("Pair", ir.FuncGen, []ir.Type{ir.I32}, []ir.Type{ir.I32, ir.I64})
	calc := m.NewFunc("Calc", ir.FuncUser, []ir.Type{ir.I32, ir.I64, ir.F64, str}, []ir.Type{ir.I64})
	boom := m.NewFunc("Boom", ir.FuncRtlib, nil, nil)
	calc.Resumable = true
	calc.Frame = fr
	calc.NumStates = 1

	pb := builder{pair.Entry()}
	pp := pair.Entry().Params[0]
	pair.Entry().SetReturn(pp, pb.v(ir.OpExtendS, ir.I64, pp))

	bb := builder{boom.Entry()}
	bb.v(ir.OpRaise, ir.Void, bb.aux(ir.OpConstI32, ir.I32, 5), bb.aux(ir.OpConstI32, ir.I32, -1))
	boom.Entry().SetUnreachable()

	cb := calc.Entry()
	c := builder{cb}
	a, n, x, s := cb.Params[0], cb.Params[1], cb.Params[2], cb.Params[3]
	sid := c.aux(ir.OpConstI32, ir.I32, int64(st))
	c.aux(ir.OpStmtMark, ir.Void, int64(st))
	one := c.aux(ir.OpConstI32, ir.I32, 1)
	m1 := c.aux(ir.OpConstI64, ir.I64, -1)
	sum := c.v(ir.OpAdd, ir.I32, a, one)
	dif := c.v(ir.OpSub, ir.I32, sum, a)
	prd := c.v(ir.OpMul, ir.I32, dif, sum)
	q := c.v(ir.OpDivS, ir.I32, prd, one)
	r := c.v(ir.OpRemS, ir.I64, n, m1)
	ng := c.v(ir.OpNeg, ir.I32, q)
	nf := c.v(ir.OpNeg, ir.F64, x)
	nt := c.v(ir.OpNot, ir.I64, r)
	sh := c.v(ir.OpShl, ir.I32, ng, one)
	sr := c.v(ir.OpShrS, ir.I32, sh, one)
	ro := c.v(ir.OpRotl, ir.I32, sr, one)
	bw := c.v(ir.OpXor, ir.I32, c.v(ir.OpAnd, ir.I32, ro, one), c.v(ir.OpOr, ir.I32, ro, a))
	fl := c.v(ir.OpSqrt, ir.F64, c.v(ir.OpTrunc, ir.F64, c.v(ir.OpFloor, ir.F64, c.v(ir.OpAbsF, ir.F64, nf))))
	dv := c.v(ir.OpDivF, ir.F64, fl, x)
	cmp := c.v(ir.OpGe, ir.I32, dv, x)
	cmpu := c.v(ir.OpLtU, ir.I32, nt, n)
	eq := c.v(ir.OpEq, ir.I32, cmp, cmpu)
	sel := c.v(ir.OpSelect, ir.I32, eq, bw, a)
	sels := c.v(ir.OpSelect, str, eq, s, s)
	ex := c.v(ir.OpExtendS, ir.I64, sel)
	ez := c.v(ir.OpExtendU, ir.I64, sel)
	wr := c.v(ir.OpWrap, ir.I32, ez)
	i2f := c.v(ir.OpI2F, ir.F32, ex)
	f2f := c.v(ir.OpF2F, ir.F64, i2f)
	f2i := c.v(ir.OpF2I, ir.I64, f2f)
	f2i32 := c.v(ir.OpF2I, ir.I32, i2f)
	bits := c.v(ir.OpBits, ir.I64, dv)
	c.v(ir.OpCheckBounds, ir.Void, wr, f2i32, sid)
	c.v(ir.OpCheckNull, ir.Void, s, sid)
	c.v(ir.OpCheckDivZero, ir.Void, bits, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithAdd), a, one, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithSub), a, one, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithMul), a, one, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithMul), n, m1, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithDivS), n, m1, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithNeg), a, sid)
	c.aux(ir.OpCheckF2I, ir.Void, int64(ir.KI32), i2f, sid)
	c.aux(ir.OpCheckF2I, ir.Void, int64(ir.KI64), x, sid)
	c.v(ir.OpCheckNarrow, ir.Void, f2i, sid)
	gget := c.v(ir.OpGlobalGet, ir.I64)
	gget.Global = gl
	gset := c.v(ir.OpGlobalSet, ir.Void, c.v(ir.OpAdd, ir.I64, gget, f2i))
	gset.Global = gl
	d := c.heap(ir.OpDataNew, ir.Ref(dat), dat, 0, a, one)
	dl := c.heap(ir.OpDataLen, ir.I32, dat, 0, d)
	dg := c.heap(ir.OpDataGet, ir.I32, dat, 0, d, dl)
	c.heap(ir.OpDataSet, ir.Void, dat, 0, d, one, dg)
	c.heap(ir.OpDataCopy, ir.Void, dat, 0, d, one, d, one, one)
	c.heap(ir.OpDataFill, ir.Void, dat, 0, d, one, dg, one)
	cs := c.aux(ir.OpConstStr, str, 0)
	ch := c.heap(ir.OpDataGet, ir.I32, strH, 0, cs, one)
	sn := c.heap(ir.OpDataNew, str, strH, 0, one, ch)
	p := c.heap(ir.OpStructNew, ir.Ref(pt), pt, 0, x, sn)
	c.heap(ir.OpStructSet, ir.Void, pt, 1, p, sels)
	px := c.heap(ir.OpStructGet, ir.F64, pt, 0, p)
	nl := c.heap(ir.OpConstNull, str, strH, 0)
	hostCall(m, cb, "wb.print_str", ir.Void, c.v(ir.OpSelect, str, cmp, nl, cs))
	key := hostCall(m, cb, "wb.inkey", str)
	hostCall(m, cb, "wb.print_str", ir.Void, key)
	ts := c.v(ir.OpCall, ir.Tuple(ir.I32, ir.I64), dg)
	ts.Func = pair
	t1 := c.aux(ir.OpExtract, ir.I64, 1, ts)
	mc := c.aux(ir.OpModeCheck, ir.I32, ir.ModeRewinding)
	c.aux(ir.OpModeSet, ir.Void, ir.ModeRun)
	fd := c.aux(ir.OpFuelDec, ir.I32, 1)
	c.heap(ir.OpSaveFrame, ir.Void, fr, 0, t1)
	ld := c.heap(ir.OpLoadFrame, ir.Ref(fr), fr, 0)
	lv := c.heap(ir.OpStructGet, ir.I64, fr, 1, ld)
	slice := hostCall(m, cb, "wb.slice", ir.I32)
	flag := c.v(ir.OpAdd, ir.I32, c.v(ir.OpAdd, ir.I32, mc, fd), slice)
	res := c.v(ir.OpAdd, ir.I64, c.v(ir.OpAdd, ir.I64, lv, c.v(ir.OpExtendU, ir.I64, flag)), c.v(ir.OpF2I, ir.I64, px))
	cb.SetReturn(res)

	mb := builder{main.Entry()}
	cs0 := mb.aux(ir.OpConstStr, str, 0)
	v := mb.v(ir.OpCall, ir.I64, mb.aux(ir.OpConstI32, ir.I32, 2), mb.aux(ir.OpConstI64, ir.I64, 3), mb.f64(0.5), cs0)
	v.Func = calc
	call := mb.v(ir.OpCall, ir.Void)
	call.Func = boom
	main.Entry().SetUnreachable()
	return m
}

func TestSelectValidates(t *testing.T) {
	m := selectModule()
	g, mod := buildWith(t, m, straight)
	if len(mod.Code) != 4+rtCount {
		t.Fatalf("%d bodies", len(mod.Code))
	}
	if imp := mod.Imports[g.rtError]; imp.Module != "wb" || imp.Name != "rt_error" {
		t.Errorf("rtError index %d names %s.%s, want wb.rt_error", g.rtError, imp.Module, imp.Name)
	}
	body := mod.Code[2].Body
	if !strings.Contains(string(body), string([]byte{wasm.OpPrefixGC, byte(wasm.GCArrayNewData)})) {
		t.Error("Calc does not use array.new_data for const.str")
	}
}

func TestLocalsPoolAndMarks(t *testing.T) {
	m := ir.NewModule("loc")
	m.Level = ir.L2
	st := m.AddStmt(ir.StmtInfo{Line: 3, Col: 1, EndLine: 3, EndCol: 9})
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	c := builder{f.Entry()}
	c.aux(ir.OpStmtMark, ir.Void, int64(st))
	x := c.aux(ir.OpConstI32, ir.I32, 1)
	y := c.v(ir.OpAdd, ir.I32, x, x)
	z := c.v(ir.OpAdd, ir.I32, y, y)
	w := c.v(ir.OpAdd, ir.I32, z, z)
	c.v(ir.OpAdd, ir.I32, w, w)
	f.Entry().SetReturn()
	g := newGen(m, Options{})
	g.planTypes()
	if err := g.planImports(); err != nil {
		t.Fatal(err)
	}
	fc := newFctx(g, f)
	if len(fc.decls) != 1 {
		t.Errorf("%d locals for a chain of block-local values, want 1 (pooled)", len(fc.decls))
	}
	if err := fc.values(f.Entry()); err != nil {
		t.Fatal(err)
	}
	if len(fc.marks) != 1 || fc.marks[0] != [2]int{0, st} {
		t.Errorf("marks = %v", fc.marks)
	}
	if _, err := fc.body(); err != nil {
		t.Fatal(err)
	}
}
