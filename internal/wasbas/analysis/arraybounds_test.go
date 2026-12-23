package analysis_test

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/sema"
)

func lowerTestSrc(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower errors: %+v", ds)
	}
	return m
}

func globalBySuffix(m *ir.Module, suffix string) *ir.Global {
	for _, g := range m.Globals {
		if g.Name == suffix || len(g.Name) >= len(suffix) && g.Name[len(g.Name)-len(suffix):] == suffix {
			return g
		}
	}
	return nil
}

func makeArr1Module(name string, lb, n int64) (*ir.Module, *ir.HeapType, *ir.HeapType, *ir.Global) {
	m := ir.NewModule(name)
	i32d := m.DataType(ir.I32)
	arrT := m.StructType("arr_i32_1", []ir.Field{{Name: "data", Type: ir.Ref(i32d)}, {Name: "lb0", Type: ir.I32}, {Name: "len0", Type: ir.I32}, {Name: "fixed", Type: ir.I32}})
	arrT.Kind, arrT.Data = ir.HArray, i32d
	g := m.AddGlobal("g_a", ir.Ref(arrT))
	return m, arrT, i32d, g
}

func emitArr1Init(b *ir.Block, arrT, i32d *ir.HeapType, lb, n int64) *ir.Value {
	c0 := b.NewValue(ir.OpConstI32, ir.I32)
	clb := b.NewValue(ir.OpConstI32, ir.I32)
	clb.AuxInt = lb
	cn := b.NewValue(ir.OpConstI32, ir.I32)
	cn.AuxInt = n
	d := b.NewValue(ir.OpDataNew, ir.Ref(i32d), cn, c0)
	d.Heap = i32d
	s := b.NewValue(ir.OpStructNew, ir.Ref(arrT), d, clb, cn, c0)
	s.Heap = arrT
	return s
}

func TestAnalyzeArrayBoundsGlobals(t *testing.T) {
	t.Run("fixed global with prologue empty init and post-loopN TYPE array", func(t *testing.T) {
		m, arrT, i32d, gNums := makeArr1Module("t", 1, 5)
		pairT := m.StructType("T_Pair", []ir.Field{{Name: "x", Type: ir.F64}})
		pairD := m.DataType(ir.Ref(pairT))
		pairArrT := m.StructType("arr_T_Pair_1", []ir.Field{{Name: "data", Type: ir.Ref(pairD)}, {Name: "lb0", Type: ir.I32}, {Name: "len0", Type: ir.I32}, {Name: "fixed", Type: ir.I32}})
		pairArrT.Kind, pairArrT.Data = ir.HArray, pairD
		gPairs := m.AddGlobal("g_pairs", ir.Ref(pairArrT))

		mainFn := m.NewFunc("$main", ir.FuncMain, nil, nil)
		m.Entry = mainFn
		b0, h, body, after := mainFn.Entry(), mainFn.NewBlock(), mainFn.NewBlock(), mainFn.NewBlock()

		// Prologue empty init followed by real Dim in entry block.
		empty := emitArr1Init(b0, arrT, i32d, 0, 0)
		b0.NewValue(ir.OpGlobalSet, ir.Void, empty).Global = gNums
		real := emitArr1Init(b0, arrT, i32d, 1, 5)
		b0.NewValue(ir.OpGlobalSet, ir.Void, real).Global = gNums

		// TYPE array initialized after a loopN block (like lower/arrays.go newData).
		c0 := b0.NewValue(ir.OpConstI32, ir.I32)
		c4 := b0.NewValue(ir.OpConstI32, ir.I32)
		c4.AuxInt = 4
		c1 := b0.NewValue(ir.OpConstI32, ir.I32)
		c1.AuxInt = 1
		z := b0.NewValue(ir.OpConstF64, ir.F64)
		p0 := b0.NewValue(ir.OpStructNew, ir.Ref(pairT), z)
		p0.Heap = pairT
		pd := b0.NewValue(ir.OpDataNew, ir.Ref(pairD), c4, p0)
		pd.Heap = pairD
		b0.SetJump(h, c0)

		k := h.AddParam(ir.I32)
		h.SetIf(h.NewValue(ir.OpLt, ir.I32, k, c4), ir.Edge{To: body}, ir.Edge{To: after})
		pk := body.NewValue(ir.OpStructNew, ir.Ref(pairT), z)
		pk.Heap = pairT
		st := body.NewValue(ir.OpDataSet, ir.Void, pd, k, pk)
		st.Heap = pairD
		body.SetJump(h, body.NewValue(ir.OpAdd, ir.I32, k, c1))

		pa := after.NewValue(ir.OpStructNew, ir.Ref(pairArrT), pd, c0, c4, c0)
		pa.Heap = pairArrT
		after.NewValue(ir.OpGlobalSet, ir.Void, pa).Global = gPairs
		after.NewValue(ir.OpGlobalGet, ir.Ref(arrT)).Global = gNums
		after.NewValue(ir.OpGlobalGet, ir.Ref(pairArrT)).Global = gPairs
		after.SetReturn()

		ab := analysis.AnalyzeArrayBounds(m, analysis.Analyze(m))
		bNums := ab.Globals[gNums]
		if bNums == nil || !slices.Equal(bNums.Fields, []int32{1, 5}) || bNums.DataLen != 5 {
			t.Fatalf("nums bound = %+v, want fields=[1 5] dataLen=5", bNums)
		}
		bPairs := ab.Globals[gPairs]
		if bPairs == nil || !slices.Equal(bPairs.Fields, []int32{0, 4}) || bPairs.DataLen != 4 {
			t.Fatalf("pairs bound = %+v, want fields=[0 4] dataLen=4", bPairs)
		}
	})

	t.Run("global read before Dim via helper rejected", func(t *testing.T) {
		m := ir.NewModule("t")
		i32d := m.DataType(ir.I32)
		arrT := m.StructType("arr_i32_1", []ir.Field{{Name: "data", Type: ir.Ref(i32d)}, {Name: "lb0", Type: ir.I32}, {Name: "len0", Type: ir.I32}, {Name: "fixed", Type: ir.I32}})
		arrT.Kind, arrT.Data = ir.HArray, i32d
		g := m.AddGlobal("g_a", ir.Ref(arrT))
		peek := m.NewFunc("Peek", ir.FuncUser, nil, []ir.Type{ir.I32})
		pb := peek.Entry()
		gp := pb.NewValue(ir.OpGlobalGet, ir.Ref(arrT))
		gp.Global = g
		l0 := pb.NewValue(ir.OpStructGet, ir.I32, gp)
		l0.Heap, l0.AuxInt = arrT, 2
		pb.SetReturn(l0)

		mainFn := m.NewFunc("$main", ir.FuncMain, nil, nil)
		m.Entry = mainFn
		mb := mainFn.Entry()
		mb.NewValue(ir.OpCall, ir.I32).Func = peek
		c0 := mb.NewValue(ir.OpConstI32, ir.I32)
		c4 := mb.NewValue(ir.OpConstI32, ir.I32)
		c4.AuxInt = 4
		d := mb.NewValue(ir.OpDataNew, ir.Ref(i32d), c4, c0)
		d.Heap = i32d
		s := mb.NewValue(ir.OpStructNew, ir.Ref(arrT), d, c0, c4, c0)
		s.Heap = arrT
		mb.NewValue(ir.OpGlobalSet, ir.Void, s).Global = g
		mb.SetReturn()

		ab := analysis.AnalyzeArrayBounds(m, analysis.Analyze(m))
		if ab.Globals[g] != nil {
			t.Fatalf("expected global observed before init to be rejected, got %+v", ab.Globals[g])
		}
	})

	t.Run("ReDim rejects global array bounds", func(t *testing.T) {
		const src = `Dim a() As Integer
ReDim a(4)
Sub Resize()
  ReDim a(9)
End Sub
a(0) = 1
Resize
Print a(0)
`
		m := lowerTestSrc(t, src)
		ab := analysis.AnalyzeArrayBounds(m, analysis.Analyze(m))
		if b := ab.Globals[globalBySuffix(m, "g_a")]; b != nil {
			t.Fatalf("ReDimmed global must not get constant bounds, got %+v", b)
		}
	})

	t.Run("ParRoot read rejects global array bounds", func(t *testing.T) {
		m := ir.NewModule("t")
		i32d := m.DataType(ir.I32)
		arrT := m.StructType("arr_i32_1", []ir.Field{{Name: "data", Type: ir.Ref(i32d)}, {Name: "lb0", Type: ir.I32}, {Name: "len0", Type: ir.I32}, {Name: "fixed", Type: ir.I32}})
		arrT.Kind, arrT.Data = ir.HArray, i32d
		g := m.AddGlobal("g_shared", ir.Ref(arrT))
		par := m.NewFunc("$par_root", ir.FuncGen, nil, nil)
		pb := par.Entry()
		pb.NewValue(ir.OpGlobalGet, ir.Ref(arrT)).Global = g
		pb.SetReturn()
		m.SetParRoot(par)

		mainFn := m.NewFunc("$main", ir.FuncMain, nil, nil)
		m.Entry = mainFn
		mb := mainFn.Entry()
		c0 := mb.NewValue(ir.OpConstI32, ir.I32)
		c4 := mb.NewValue(ir.OpConstI32, ir.I32)
		c4.AuxInt = 4
		d := mb.NewValue(ir.OpDataNew, ir.Ref(i32d), c4, c0)
		d.Heap = i32d
		s := mb.NewValue(ir.OpStructNew, ir.Ref(arrT), d, c0, c4, c0)
		s.Heap = arrT
		mb.NewValue(ir.OpGlobalSet, ir.Void, s).Global = g
		mb.SetReturn()

		ab := analysis.AnalyzeArrayBounds(m, analysis.Analyze(m))
		if ab.Globals[g] != nil {
			t.Fatalf("ParRoot-read global must not get constant bounds, got %+v", ab.Globals[g])
		}
	})
}

func TestAnalyzeArrayBoundsParams(t *testing.T) {
	m, arrT, i32d, gA := makeArr1Module("t", 0, 5)
	gB := m.AddGlobal("g_b", ir.Ref(arrT))
	gC := m.AddGlobal("g_c", ir.Ref(arrT))
	makeFn := func(name string, params []ir.Type) *ir.Func {
		f := m.NewFunc(name, ir.FuncUser, params, nil)
		f.Entry().SetReturn()
		return f
	}
	same := makeFn("Same", []ir.Type{ir.Ref(arrT)})
	diff := makeFn("Diff", []ir.Type{ir.Ref(arrT)})
	rec := m.NewFunc("Rec", ir.FuncUser, []ir.Type{ir.Ref(arrT)}, nil)
	rec.Entry().NewValue(ir.OpCall, ir.Void, rec.Entry().Params[0]).Func = rec
	rec.Entry().SetReturn()

	mainFn := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = mainFn
	b := mainFn.Entry()
	b.NewValue(ir.OpGlobalSet, ir.Void, emitArr1Init(b, arrT, i32d, 0, 5)).Global = gA
	b.NewValue(ir.OpGlobalSet, ir.Void, emitArr1Init(b, arrT, i32d, 0, 5)).Global = gB
	b.NewValue(ir.OpGlobalSet, ir.Void, emitArr1Init(b, arrT, i32d, 1, 5)).Global = gC
	ga := b.NewValue(ir.OpGlobalGet, ir.Ref(arrT))
	ga.Global = gA
	gb := b.NewValue(ir.OpGlobalGet, ir.Ref(arrT))
	gb.Global = gB
	gc := b.NewValue(ir.OpGlobalGet, ir.Ref(arrT))
	gc.Global = gC
	b.NewValue(ir.OpCall, ir.Void, ga).Func = same
	b.NewValue(ir.OpCall, ir.Void, gb).Func = same
	b.NewValue(ir.OpCall, ir.Void, ga).Func = diff
	b.NewValue(ir.OpCall, ir.Void, gc).Func = diff
	b.NewValue(ir.OpCall, ir.Void, ga).Func = rec
	b.SetReturn()

	ab := analysis.AnalyzeArrayBounds(m, analysis.Analyze(m))
	if got := ab.Params[same.Entry().Params[0]]; got == nil || !slices.Equal(got.Fields, []int32{0, 5}) || got.DataLen != 5 {
		t.Fatalf("Same param bound = %+v, want fields=[0 5] dataLen=5", got)
	}
	if got := ab.Params[diff.Entry().Params[0]]; got != nil {
		t.Fatalf("Diff param bound = %+v, want nil", got)
	}
	if got := ab.Params[rec.Entry().Params[0]]; got != nil {
		t.Fatalf("Rec param bound = %+v, want nil", got)
	}
}

func TestNonNullTypeStruct(t *testing.T) {
	const base = `Type Vec
  x As Double
End Type
Function MakeVec() As Vec
  Dim v As Vec
  v.x = 7
  Return v
End Function
Sub Use(p As Vec)
  Dim arr(2) As Vec
  Dim q As Vec = MakeVec()
  Dim r As Vec = arr(0)
  Print p.x; q.x; r.x
End Sub
Dim g As Vec
Use g
`
	for _, tc := range []struct {
		name      string
		src       string
		catchable bool
		wantCall  bool
	}{
		{"plain", base, false, true},
		{"catchable", base + "Try\n  Use g\nCatch e As RuntimeError\n  Print 0\nEnd Try\n", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := lowerTestSrc(t, tc.src)
			f := m.FuncByName("Use")
			nn := analysis.NonNull(f, tc.catchable, true)
			if !nn[f.Entry().Params[0]] {
				t.Fatal("TYPE entry param must be non-null when params=true")
			}
			var sawGet, sawCall bool
			for _, b := range f.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpDataGet && v.Type.Equal(f.Entry().Params[0].Type) {
						sawGet = true
						if !nn[v] {
							t.Fatalf("TYPE data.get must be non-null: %s", ir.PrintFunc(m, f))
						}
					}
					if v.Op == ir.OpCall && v.Func != nil && v.Func.Name == "MakeVec" {
						sawCall = true
						if nn[v] != tc.wantCall {
							t.Fatalf("MakeVec non-null = %v, want %v", nn[v], tc.wantCall)
						}
					}
				}
			}
			if !sawGet || !sawCall {
				t.Fatalf("sawGet=%v sawCall=%v", sawGet, sawCall)
			}
		})
	}
}
