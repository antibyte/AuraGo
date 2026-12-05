package resume

import (
	"reflect"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

func constI32(b *ir.Block, x int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = x
	return v
}

func call(b *ir.Block, f *ir.Func, args ...*ir.Value) *ir.Value {
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := b.NewValue(ir.OpCall, t, args...)
	v.Func = f
	return v
}

func callHost(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = name
	return v
}

func funcNames(m *ir.Module) []string {
	var out []string
	for _, f := range m.Funcs {
		out = append(out, f.Name)
	}
	return out
}

// callGraphModule: $main -> A, C; A <-> B (B sleeps); C -> E; E -> E; D sleeps but is unreachable.
func callGraphModule() *ir.Module {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	fa := m.NewFunc("A", ir.FuncUser, nil, nil)
	fb := m.NewFunc("B", ir.FuncUser, nil, nil)
	fc := m.NewFunc("C", ir.FuncUser, nil, nil)
	fd := m.NewFunc("D", ir.FuncUser, nil, nil)
	fe := m.NewFunc("E", ir.FuncUser, nil, nil)
	call(main.Entry(), fa)
	call(main.Entry(), fc)
	main.Entry().SetReturn()
	call(fa.Entry(), fb)
	fa.Entry().SetReturn()
	call(fb.Entry(), fa)
	callHost(m, fb.Entry(), "wb.sleep", ir.Void, constI32(fb.Entry(), 1))
	fb.Entry().SetReturn()
	call(fc.Entry(), fe)
	fc.Entry().SetReturn()
	callHost(m, fd.Entry(), "wb.sleep", ir.Void, constI32(fd.Entry(), 5))
	fd.Entry().SetReturn()
	call(fe.Entry(), fe)
	fe.Entry().SetReturn()
	return m
}

func TestPruneUnreachable(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	want := []string{"$main", "A", "B", "C", "E"}
	if got := funcNames(m); !reflect.DeepEqual(got, want) {
		t.Fatalf("funcs after pruning = %v, want %v", got, want)
	}
	for i, f := range m.Funcs {
		if f.Index != i {
			t.Errorf("%s has Index %d, want %d", f.Name, f.Index, i)
		}
	}
	if m.Entry != m.Funcs[0] {
		t.Fatal("entry function moved")
	}
}

func TestCallGraphAndMaySuspend(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	g := buildCallGraph(m)
	ms := maySuspend(m, g)
	if want := []bool{true, true, true, false, false}; !reflect.DeepEqual(ms, want) {
		t.Errorf("maySuspend = %v, want %v", ms, want)
	}
	var rec []bool
	for i := range m.Funcs {
		rec = append(rec, g.recursive(i))
	}
	if want := []bool{false, true, true, false, true}; !reflect.DeepEqual(rec, want) {
		t.Errorf("recursive = %v, want %v", rec, want)
	}
	if g.sccOf[1] != g.sccOf[2] {
		t.Error("A and B are not in one SCC")
	}
	pos := map[int]int{}
	for i, comp := range g.sccs {
		for _, f := range comp {
			pos[f] = i
		}
	}
	if !(pos[4] < pos[3] && pos[3] < pos[0] && pos[1] < pos[0]) {
		t.Errorf("SCCs are not callees-first: %v", g.sccs)
	}
}

func TestSuspendingHostDetection(t *testing.T) {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
	s.AuxInt = int64(m.AddString([]uint16{'h', 'i'}))
	p := callHost(m, b, "wb.print_str", ir.Void, s)
	in := callHost(m, b, "wb.input_line", ir.Ref(m.StrType()))
	b.SetReturn()
	if isSuspendingHost(m, p) {
		t.Error("wb.print_str reported as suspending")
	}
	if !isSuspendingHost(m, in) {
		t.Error("wb.input_line not reported as suspending")
	}
	if !directSuspends(m, main) {
		t.Error("directSuspends($main) = false")
	}
}

// loopModule: b0: jump b1(0); b1(i): c = lt i, 10; if c then b2 else b3; b2: i2 = add i, 1; jump b1(i2); b3: return.
func loopModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("loop")
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	b3 := f.NewBlock()
	b0.SetJump(b1, constI32(b0, 0))
	i := b1.AddParam(ir.I32)
	c := b1.NewValue(ir.OpLt, ir.I32, i, constI32(b1, 10))
	b1.SetIf(c, ir.Edge{To: b2}, ir.Edge{To: b3})
	i2 := b2.NewValue(ir.OpAdd, ir.I32, i, constI32(b2, 1))
	b2.SetJump(b1, i2)
	b3.SetReturn()
	return m, f
}

func TestBackEdgeFuel(t *testing.T) {
	m, f := loopModule()
	b1, b2 := f.Blocks[1], f.Blocks[2]
	i2 := b2.Values[1]
	if n := insertBackEdgeFuel(m, f); n != 1 {
		t.Fatalf("insertBackEdgeFuel = %d, want 1", n)
	}
	c := b2.Term.Succs[0].To
	if len(b2.Term.Succs[0].Args) != 0 || len(c.Values) != 1 || c.Values[0].Op != ir.OpFuelDec || c.Values[0].AuxInt != fuelWeight {
		t.Fatalf("check block is not a single fuel.dec: %s", ir.PrintFunc(m, f))
	}
	if c.Term.Kind != ir.TermIf || c.Term.Succs[1].To != b1 || len(c.Term.Succs[1].Args) != 1 || c.Term.Succs[1].Args[0] != i2 {
		t.Fatalf("check block does not continue at the loop header: %s", ir.PrintFunc(m, f))
	}
	slow := c.Term.Succs[0].To
	sl := slow.Values[0]
	if sl.Op != ir.OpCallHost || sl.Sym != "wb.slice" || sl.Type.Kind != ir.KVoid || !m.Hosts[sl.AuxInt].Suspends {
		t.Fatalf("slow block does not call wb.slice: %s", ir.PrintFunc(m, f))
	}
	if slow.Term.Kind != ir.TermJump || slow.Term.Succs[0].To != b1 || slow.Term.Succs[0].Args[0] != i2 {
		t.Fatalf("slow block does not continue at the loop header: %s", ir.PrintFunc(m, f))
	}
	if len(b1.Preds) != 3 {
		t.Errorf("loop header has %d preds, want 3", len(b1.Preds))
	}
	if n := len(backEdges(f)); n != 2 {
		t.Errorf("after insertion %d back-edges, want 2 (check and slow block)", n)
	}
}

func TestEntryFuel(t *testing.T) {
	m := ir.NewModule("rec")
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	entry := f.Entry()
	p := entry.Params[0]
	x := entry.NewValue(ir.OpAdd, ir.I32, p, p)
	entry.SetReturn(x)
	insertEntryFuel(m, f)
	if f.Entry() != entry || entry.Params[0] != p {
		t.Fatal("entry block or its params changed")
	}
	if len(entry.Values) != 1 || entry.Values[0].Op != ir.OpFuelDec || entry.Term.Kind != ir.TermIf {
		t.Fatalf("entry is not a fuel check: %s", ir.PrintFunc(m, f))
	}
	body := entry.Term.Succs[1].To
	if x.Block != body || body.Values[0] != x || body.Term.Kind != ir.TermReturn || body.Term.Args[0] != x {
		t.Fatalf("body block does not hold the old entry code: %s", ir.PrintFunc(m, f))
	}
	slow := entry.Term.Succs[0].To
	if slow.Values[0].Sym != "wb.slice" || slow.Term.Succs[0].To != body {
		t.Fatalf("slow block wrong: %s", ir.PrintFunc(m, f))
	}
}

func TestLiveness(t *testing.T) {
	m := ir.NewModule("live")
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	b3 := f.NewBlock()
	s := constI32(b0, 5)
	b0.SetJump(b1, constI32(b0, 0))
	i := b1.AddParam(ir.I32)
	x := b1.NewValue(ir.OpAdd, ir.I32, i, s)
	callHost(m, b1, "wb.sleep", ir.Void, x)
	c := b1.NewValue(ir.OpLt, ir.I32, x, s)
	b1.SetIf(c, ir.Edge{To: b2}, ir.Edge{To: b3})
	b2.SetJump(b1, x)
	b3.SetReturn()
	l := computeLiveness(f)
	if got, want := l.after(b1, 1), []*ir.Value{s, x}; !reflect.DeepEqual(got, want) {
		t.Errorf("live after sleep = %v, want [s x]", got)
	}
	if got, want := l.after(b1, 0), []*ir.Value{s}; !reflect.DeepEqual(got, want) {
		t.Errorf("live after add = %v, want [s]", got)
	}
	in1 := l.in[b1]
	if !in1.has(l.index[s]) || in1.has(l.index[i]) || in1.has(l.index[x]) {
		t.Error("live-in of the loop header must be exactly {s}")
	}
	if in2 := l.in[b2]; !in2.has(l.index[x]) || !in2.has(l.index[s]) {
		t.Error("live-in of the latch must contain x and s")
	}
}
