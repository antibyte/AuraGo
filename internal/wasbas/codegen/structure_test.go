package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

func structured(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, f)
		if err := emitFunc(fc, nil); err != nil {
			return wasm.FuncBody{}, err
		}
		return fc.body()
	}
}

func resumableBodies(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		body, _, err := g.emitFunction(f)
		return body, err
	}
}

func i32c(b *ir.Block, x int64) *ir.Value {
	return builder{b}.aux(ir.OpConstI32, ir.I32, x)
}

// loopSwitchModule: Loop(n) sums 1, 2 or 0 per step chosen by a switch on i rem 3; $main calls it.
func loopSwitchModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("ls")
	m.Level = ir.L2
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4, b5, b6, b7 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	z := i32c(b0, 0)
	b0.SetJump(b1, z, z)
	i := b1.AddParam(ir.I32)
	acc := b1.AddParam(ir.I32)
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, i, n), ir.Edge{To: b2}, ir.Edge{To: b7})
	r := builder{b2}.v(ir.OpRemS, ir.I32, i, i32c(b2, 3))
	b2.SetSwitch(r, []ir.Edge{{To: b3}, {To: b4}}, ir.Edge{To: b5})
	b3.SetJump(b6, builder{b3}.v(ir.OpAdd, ir.I32, acc, i32c(b3, 1)))
	b4.SetJump(b6, builder{b4}.v(ir.OpAdd, ir.I32, acc, i32c(b4, 2)))
	b5.SetJump(b6, acc)
	v := b6.AddParam(ir.I32)
	b6.SetJump(b1, builder{b6}.v(ir.OpAdd, ir.I32, i, i32c(b6, 1)), v)
	b7.SetReturn(acc)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

// irreducibleModule: b1 and b2 jump into each other and both are entered from b0.
func irreducibleModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("irr")
	m.Level = ir.L2
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Irr", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	p := b0.Params[0]
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(builder{b0}.v(ir.OpLt, ir.I32, p, i32c(b0, 0)), ir.Edge{To: b1, Args: []*ir.Value{p}}, ir.Edge{To: b2, Args: []*ir.Value{p}})
	x := b1.AddParam(ir.I32)
	x1 := builder{b1}.v(ir.OpAdd, ir.I32, x, i32c(b1, 1))
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, x1, i32c(b1, 10)), ir.Edge{To: b2, Args: []*ir.Value{x1}}, ir.Edge{To: b3, Args: []*ir.Value{x1}})
	y := b2.AddParam(ir.I32)
	y1 := builder{b2}.v(ir.OpAdd, ir.I32, y, i32c(b2, 2))
	b2.SetIf(builder{b2}.v(ir.OpLt, ir.I32, y1, i32c(b2, 10)), ir.Edge{To: b1, Args: []*ir.Value{y1}}, ir.Edge{To: b3, Args: []*ir.Value{y1}})
	zv := b3.AddParam(ir.I32)
	b3.SetReturn(zv)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 3))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

func TestStructureLoopAndSwitch(t *testing.T) {
	m, f := loopSwitchModule()
	p := planRegions(f, nil)
	if len(p.entries) != 1 {
		t.Fatalf("%d regions, want 1", len(p.entries))
	}
	ri := p.infos[f.Entry()]
	if !ri.loop[f.Blocks[1]] || ri.merge[f.Blocks[1]] || !ri.merge[f.Blocks[6]] || ri.merge[f.Blocks[3]] {
		t.Errorf("loop/merge flags wrong: loop b1 %v merge b1 %v merge b6 %v", ri.loop[f.Blocks[1]], ri.merge[f.Blocks[1]], ri.merge[f.Blocks[6]])
	}
	if ri.idom[f.Blocks[6]] != f.Blocks[2] {
		t.Errorf("idom(b6) = b%d, want b2", ri.idom[f.Blocks[6]].ID)
	}
	buildWith(t, m, structured)
}

func TestStructureIrreducible(t *testing.T) {
	m, f := irreducibleModule()
	p := planRegions(f, nil)
	if len(p.entries) != 4 {
		t.Fatalf("%d regions, want 4 (every block of the irreducible region)", len(p.entries))
	}
	if p.num[f.Entry()] != 0 {
		t.Errorf("entry region number %d", p.num[f.Entry()])
	}
	buildWith(t, m, structured)
}

func TestFixedEntries(t *testing.T) {
	m := ir.NewModule("fx")
	m.Level = ir.L2
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(i32c(b0, 1), ir.Edge{To: b1}, ir.Edge{To: b2})
	b1.SetJump(b3)
	b2.SetJump(b3)
	b3.SetReturn()
	p := planRegions(f, []*ir.Block{b1})
	if len(p.entries) != 3 || p.num[b1] != 1 || p.num[b3] != 2 || p.region[b2] != b0 {
		t.Fatalf("entries %d, num b1 %d, num b3 %d", len(p.entries), p.num[b1], p.num[b3])
	}
	g := newGen(m, Options{})
	g.emitBody = func(fn *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, fn)
		if err := emitFunc(fc, []*ir.Block{b1}); err != nil {
			return wasm.FuncBody{}, err
		}
		return fc.body()
	}
	mod, err := g.build()
	if err != nil {
		t.Fatal(err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
}

// sleepLoopModule (L1): for i = 0 to 2: Sleep i; then @acc = i.
func sleepLoopModule() *ir.Module {
	m := ir.NewModule("sl")
	m.Level = ir.L1
	g := m.AddGlobal("acc", ir.I32)
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetJump(b1, i32c(b0, 0))
	i := b1.AddParam(ir.I32)
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, i, i32c(b1, 3)), ir.Edge{To: b2}, ir.Edge{To: b3})
	hostCall(m, b2, "wb.sleep", ir.Void, i)
	b2.SetJump(b1, builder{b2}.v(ir.OpAdd, ir.I32, i, i32c(b2, 1)))
	gs := builder{b3}.v(ir.OpGlobalSet, ir.Void, i)
	gs.Global = g
	b3.SetReturn()
	return m
}

// askModule (L1): $main prints Ask(3); Ask reads a line, stores n in @g and returns the line.
func askModule() *ir.Module {
	m := ir.NewModule("ask")
	m.Level = ir.L1
	str := ir.Ref(m.StrType())
	g := m.AddGlobal("g", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	ask := m.NewFunc("Ask", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{str})
	mb := main.Entry()
	line := builder{mb}.v(ir.OpCall, str, i32c(mb, 3))
	line.Func = ask
	hostCall(m, mb, "wb.print_str", ir.Void, line)
	mb.SetReturn()
	ab := ask.Entry()
	in := hostCall(m, ab, "wb.input_line", str)
	gs := builder{ab}.v(ir.OpGlobalSet, ir.Void, ab.Params[0])
	gs.Global = g
	ab.SetReturn(in)
	return m
}

func TestResumableFunctions(t *testing.T) {
	cases := []struct {
		name    string
		build   func() *ir.Module
		profile ir.Profile
	}{
		{"sleep loop release", sleepLoopModule, ir.ProfileRelease},
		{"sleep loop ide", sleepLoopModule, ir.ProfileIDERun},
		{"ask release", askModule, ir.ProfileRelease},
		{"ask debug", askModule, ir.ProfileDebug},
	}
	for _, c := range cases {
		m := c.build()
		if c.profile == ir.ProfileDebug {
			m.Level = ir.L0
		}
		if err := resume.Lower(m, resume.Options{Profile: c.profile}); err != nil {
			t.Fatalf("%s: resume.Lower: %v", c.name, err)
		}
		for _, f := range m.Funcs {
			if !f.Resumable {
				continue
			}
			states, err := stateBlocks(f)
			if err != nil {
				t.Fatalf("%s: %s: %v", c.name, f.Name, err)
			}
			p := planRegions(f, states)
			for k, s := range states {
				if p.num[s] != 1+k {
					t.Errorf("%s: %s state %d has region %d", c.name, f.Name, k, p.num[s])
				}
			}
		}
		buildWith(t, m, resumableBodies)
	}
}

func TestStateBlocksRejectsGaps(t *testing.T) {
	f := &ir.Func{Name: "F", NumStates: 2}
	b := &ir.Block{Func: f, ResumeState: 0}
	f.Blocks = []*ir.Block{b}
	if _, err := stateBlocks(f); err == nil {
		t.Fatal("missing state 1 not reported")
	}
}

func TestStructureSwitchDeduplicatesTargets(t *testing.T) {
	countLeadingBlocks := func(body []byte) int {
		n := 0
		for i := 0; i+1 < len(body) && body[i] == wasm.OpBlock && body[i+1] == 0x40; i += 2 {
			n++
		}
		return n
	}

	t.Run("mixed direct default and deduplicated stubs", func(t *testing.T) {
		m := ir.NewModule("sw1")
		m.Level = ir.L2
		f := m.NewFunc("Sw", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0 := f.Entry()
		defb := f.NewBlock()
		cases := make([]*ir.Block, 4)
		for i := range cases {
			cases[i] = f.NewBlock()
			cases[i].SetReturn(i32c(cases[i], int64(i+1)))
		}
		defb.SetReturn(i32c(defb, 0))
		edges := make([]ir.Edge, 63)
		for i := range edges {
			edges[i] = ir.Edge{To: defb}
		}
		for i, cb := range cases {
			edges[i*10] = ir.Edge{To: cb}
		}
		b0.SetSwitch(b0.Params[0], edges, ir.Edge{To: defb})
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
		c.Func = f
		mb.SetReturn()
		_, mod := buildWith(t, m, structured)
		// 1 merge block for defb + 4 deduplicated stub blocks for cases[0..3] (down from 65).
		if got := countLeadingBlocks(mod.Code[0].Body); got != 5 {
			t.Fatalf("expected 5 leading OpBlock pairs, got %d", got)
		}
	})

	t.Run("all targets direct emits zero wrapper blocks", func(t *testing.T) {
		m := ir.NewModule("sw2")
		m.Level = ir.L2
		f := m.NewFunc("SwDirect", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0 := f.Entry()
		t0, t1, t2 := f.NewBlock(), f.NewBlock(), f.NewBlock()
		t0.SetReturn(i32c(t0, 1))
		t1.SetReturn(i32c(t1, 2))
		t2.SetReturn(i32c(t2, 3))
		edges := []ir.Edge{{To: t0}, {To: t1}, {To: t0}, {To: t1}, {To: t2}}
		b0.SetSwitch(b0.Params[0], edges, ir.Edge{To: t2})
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 2))
		c.Func = f
		mb.SetReturn()
		_, mod := buildWith(t, m, structured)
		// 3 merge blocks for t0, t1, t2 and 0 switch stub blocks (down from 9).
		if got := countLeadingBlocks(mod.Code[0].Body); got != 3 {
			t.Fatalf("expected 3 leading OpBlock pairs, got %d", got)
		}
	})
}
