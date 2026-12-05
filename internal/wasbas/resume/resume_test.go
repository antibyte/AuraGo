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
