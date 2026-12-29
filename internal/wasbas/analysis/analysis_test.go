package analysis_test

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/sema"
)

// TestLoops builds two nested loops and an irreducible two-entry cycle by hand.
func TestLoops(t *testing.T) {
	m := ir.NewModule("t")
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, nil)
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4, b5 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetJump(b1)
	b1.SetIf(n, ir.Edge{To: b2}, ir.Edge{To: b5})
	b2.SetIf(n, ir.Edge{To: b3}, ir.Edge{To: b4})
	b3.SetJump(b2)
	b4.SetJump(b1)
	b5.SetReturn()
	fo := analysis.Loops(f)
	if fo.Irreducible || len(fo.Loops) != 2 {
		t.Fatalf("irreducible %v, %d loops", fo.Irreducible, len(fo.Loops))
	}
	outer, inner := fo.Loops[0], fo.Loops[1]
	if outer.Header != b1 || outer.Depth != 1 || outer.Parent != nil || !slices.Equal(outer.Latches, []*ir.Block{b4}) || !slices.Equal(outer.Blocks, []*ir.Block{b1, b2, b4, b3}) {
		t.Fatalf("outer loop: header b%d depth %d, %d blocks", outer.Header.ID, outer.Depth, len(outer.Blocks))
	}
	if inner.Header != b2 || inner.Depth != 2 || inner.Parent != outer || !slices.Equal(outer.Children, []*analysis.Loop{inner}) || !slices.Equal(inner.Latches, []*ir.Block{b3}) || !slices.Equal(inner.Blocks, []*ir.Block{b2, b3}) {
		t.Fatalf("inner loop: header b%d depth %d, %d blocks", inner.Header.ID, inner.Depth, len(inner.Blocks))
	}
	if !slices.Equal(outer.Exits, []analysis.Exit{{From: b1, Succ: 1}}) || outer.Exits[0].To() != b5 || !slices.Equal(inner.Exits, []analysis.Exit{{From: b2, Succ: 1}}) {
		t.Fatalf("exits %v and %v", outer.Exits, inner.Exits)
	}
	if fo.Innermost(b3) != inner || fo.Innermost(b4) != outer || fo.Innermost(b5) != nil || !outer.Contains(b3) || inner.Contains(b4) {
		t.Fatal("Innermost or Contains is wrong")
	}
	df := analysis.Frontiers(f, fo.Dom)
	if !slices.Equal(df[b4], []*ir.Block{b1}) || !slices.Equal(df[b2], []*ir.Block{b1, b2}) || len(df[b5]) != 0 {
		t.Fatalf("frontiers: b4 %v, b2 %v", df[b4], df[b2])
	}
	g := m.NewFunc("G", ir.FuncUser, []ir.Type{ir.I32}, nil)
	c0 := g.Entry()
	c1, c2, c3 := g.NewBlock(), g.NewBlock(), g.NewBlock()
	c0.SetIf(c0.Params[0], ir.Edge{To: c1}, ir.Edge{To: c2})
	c1.SetIf(c0.Params[0], ir.Edge{To: c2}, ir.Edge{To: c3})
	c2.SetJump(c1)
	c3.SetReturn()
	if gf := analysis.Loops(g); !gf.Irreducible || len(gf.Loops) != 0 {
		t.Fatalf("two-entry cycle: irreducible %v, %d loops", gf.Irreducible, len(gf.Loops))
	}
}

// TestEffects checks a call summary, a host call and MainOnly on a hand-built module.
func TestEffects(t *testing.T) {
	m := ir.NewModule("t")
	g, h, q := m.AddGlobal("g", ir.I32), m.AddGlobal("h", ir.I32), m.AddGlobal("q", ir.I32)
	str := m.StrType()
	m.Hosts = append(m.Hosts, &ir.HostImport{Index: 0, Module: "wb", Name: "print_str", Params: []ir.Type{ir.Ref(str)}})
	mainFn := m.NewFunc("$main", ir.FuncMain, nil, nil)
	set := m.NewFunc("Set", ir.FuncUser, nil, nil)
	caller := m.NewFunc("Caller", ir.FuncUser, nil, nil)
	flush := m.NewFunc("Flush", ir.FuncUser, nil, nil)
	m.QBFlush = flush

	sb := set.Entry()
	one := sb.NewValue(ir.OpConstI32, ir.I32)
	one.AuxInt = 1
	sb.NewValue(ir.OpGlobalSet, ir.Void, one).Global = g
	sb.SetReturn()

	cb := caller.Entry()
	cb.NewValue(ir.OpCall, ir.Void).Func = set
	cb.SetReturn()

	fb := flush.Entry()
	fb.NewValue(ir.OpGlobalGet, ir.I32).Global = q
	fb.SetReturn()

	mb := mainFn.Entry()
	toCaller := mb.NewValue(ir.OpCall, ir.Void)
	toCaller.Func = caller
	hv := mb.NewValue(ir.OpGlobalGet, ir.I32)
	hv.Global = h
	mb.NewValue(ir.OpGlobalSet, ir.Void, hv).Global = h
	mb.NewValue(ir.OpGlobalGet, ir.I32).Global = q
	s := mb.NewValue(ir.OpConstStr, ir.Ref(str))
	host := mb.NewValue(ir.OpCallHost, ir.Void, s)
	host.Sym = m.Hosts[0].FullName()
	mb.SetReturn()

	e := analysis.Analyze(m)
	gc, hc, qc := analysis.Class{Kind: analysis.ClassGlobal, Global: g}, analysis.Class{Kind: analysis.ClassGlobal, Global: h}, analysis.Class{Kind: analysis.ClassGlobal, Global: q}
	cs := e.Func(caller)
	if !cs.Writes.Has(gc) || cs.Writes.Has(hc) || cs.Writes.Any || cs.Raises || cs.Suspends || !e.Writes(toCaller, gc) {
		t.Fatalf("Caller summary %+v: a global written through a call belongs to the caller's Writes", *cs)
	}
	if !e.MainOnly(h) || e.MainOnly(q) || e.MainOnly(g) {
		t.Fatal("MainOnly: h is used only in $main, QBFlush reads q, Set writes g")
	}
	if e.Writes(host, hc) || !e.Writes(host, qc) || !e.Writes(host, analysis.Class{Kind: analysis.ClassData, Heap: str}) || !e.Func(mainFn).Raises {
		t.Fatal("a host call writes everything except main-only globals, and it may raise")
	}
	if cg := e.Calls(); len(cg.SCCs) != 4 || cg.SCCs[0][0] != set || cg.Sites[set] != 1 || cg.Recursive[set] {
		t.Fatalf("call graph SCCs %v", cg.SCCs)
	}
}

const tripSrc = "Sub TripA()\n  Dim i As Integer\n  For i = 1 To 10\n    Print i\n  Next\nEnd Sub\n" +
	"Sub TripB()\n  Dim i As Integer\n  For i = 1 To 10 Step 2\n    Print i\n  Next\nEnd Sub\n" +
	"Sub TripC(n As Integer)\n  Dim i As Integer\n  For i = 1 To n\n    Print i\n  Next\nEnd Sub\n" +
	"TripA\nTripB\nTripC 3\n"

// TestTrip lowers three For loops to L0 (change request B-1) and counts their trips.
func TestTrip(t *testing.T) {
	res := sema.CheckSource("main.bas", tripSrc, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	for _, c := range []struct {
		name           string
		ok             bool
		start, step, n int64
	}{
		{"TripA", true, 1, 1, 10},
		{"TripB", true, 1, 2, 5},
		{"TripC", false, 0, 0, 0},
	} {
		f := m.FuncByName(c.name)
		if f == nil {
			t.Fatalf("no function %s", c.name)
		}
		fo := analysis.Loops(f)
		if len(fo.Loops) != 1 {
			t.Fatalf("%s: %d loops", c.name, len(fo.Loops))
		}
		got, ok := analysis.Trip(f, fo.Loops[0])
		if ok != c.ok || got.Start != c.start || got.Step != c.step || got.N != c.n || (ok && (!got.Single || got.IV == nil)) {
			t.Fatalf("%s: Trip = %+v, %v", c.name, got, ok)
		}
	}
}

// TestUsesReplace lists the uses of one function and moves them to a new value.
func TestUsesReplace(t *testing.T) {
	m := ir.NewModule("t")
	f := m.NewFunc("U", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	b1 := f.NewBlock()
	p := b1.AddParam(ir.I32)
	a := b0.NewValue(ir.OpAdd, ir.I32, x, x)
	b0.SetIf(x, ir.Edge{To: b1, Args: []*ir.Value{a}}, ir.Edge{To: b1, Args: []*ir.Value{x}})
	b1.SetReturn(p)
	u := analysis.Uses(f)
	want := []analysis.Use{{Kind: analysis.UseArg, Block: b0, User: a}, {Kind: analysis.UseArg, Block: b0, User: a, Index: 1}, {Kind: analysis.UseCond, Block: b0}, {Kind: analysis.UseEdge, Block: b0, Succ: 1}}
	if !slices.Equal(u[x], want) || !slices.Equal(u[a], []analysis.Use{{Kind: analysis.UseEdge, Block: b0}}) || !slices.Equal(u[p], []analysis.Use{{Kind: analysis.UseRet, Block: b1}}) {
		t.Fatalf("uses: x %v, a %v, p %v", u[x], u[a], u[p])
	}
	c := b0.InsertValue(0, ir.OpConstI32, ir.I32)
	u.Replace(x, c)
	if a.Args[0] != c || a.Args[1] != c || b0.Term.Cond != c || b0.Term.Succs[1].Args[0] != c || len(u[c]) != 4 || len(u[x]) != 0 {
		t.Fatal("Replace must rewrite all four slots and move the uses")
	}
}

func TestNonSuspendingHostEffectsWithoutQBFlush(t *testing.T) {
	m := ir.NewModule("t")
	st := m.StructType("S", []ir.Field{{Name: "x", Type: ir.I32}})
	dh := m.DataType(ir.I32)
	m.Hosts = append(m.Hosts,
		&ir.HostImport{Index: 0, Module: "wb_gfx", Name: "draw_sprite"},
		&ir.HostImport{Index: 1, Module: "wb_gfx", Name: "flip", Suspends: true},
	)
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := f.Entry()
	draw := b.NewValue(ir.OpCallHost, ir.Void)
	draw.AuxInt, draw.Sym = 0, m.Hosts[0].FullName()
	flip := b.NewValue(ir.OpCallHost, ir.Void)
	flip.AuxInt, flip.Sym = 1, m.Hosts[1].FullName()
	b.SetReturn()

	fc := analysis.Class{Kind: analysis.ClassField, Heap: st, Field: 0}
	dc := analysis.Class{Kind: analysis.ClassData, Heap: dh}
	anyC := analysis.Class{Kind: analysis.ClassAny}

	e := analysis.Analyze(m)
	if !e.Writes(draw, anyC) || e.Writes(draw, fc) || e.Writes(draw, dc) {
		t.Fatalf("non-suspending host call without QBFlush must write ClassAny only: any=%v field=%v data=%v", e.Writes(draw, anyC), e.Writes(draw, fc), e.Writes(draw, dc))
	}
	if !e.Writes(flip, fc) || !e.Writes(flip, dc) {
		t.Fatal("suspending host call must conservatively write fields and data")
	}
	if !e.Func(f).Host || !e.Func(f).Suspends || !e.Func(f).Raises {
		t.Fatalf("unexpected summary: %+v", *e.Func(f))
	}
}
