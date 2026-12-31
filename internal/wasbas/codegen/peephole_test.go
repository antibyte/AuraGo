package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// skipModule (L1): Skip(n) sums every i in 1..n that is no multiple of 3. Both conditions are
// BASIC truth values (the i32 neg of a compare), and the latch that skips passes acc to the
// header unchanged. $main stores Skip(10) in @out.
func skipModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("skip")
	m.Level = ir.L1
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Skip", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	z := i32c(b0, 0)
	b0.SetJump(b1, z, z)
	i := b1.AddParam(ir.I32)
	acc := b1.AddParam(ir.I32)
	more := builder{b1}.v(ir.OpLt, ir.I32, i, n)
	b1.SetIf(builder{b1}.v(ir.OpNeg, ir.I32, more), ir.Edge{To: b2}, ir.Edge{To: b4})
	i1 := builder{b2}.v(ir.OpAdd, ir.I32, i, i32c(b2, 1))
	r := builder{b2}.v(ir.OpRemS, ir.I32, i1, i32c(b2, 3))
	eq := builder{b2}.v(ir.OpEq, ir.I32, r, i32c(b2, 0))
	b2.SetIf(builder{b2}.v(ir.OpNeg, ir.I32, eq), ir.Edge{To: b1, Args: []*ir.Value{i1, acc}}, ir.Edge{To: b3})
	b3.SetJump(b1, i1, builder{b3}.v(ir.OpAdd, ir.I32, acc, i1))
	b4.SetReturn(acc)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

// peepBody lowers a fresh skipModule for Release, emits it with Peephole set to peep and returns
// the decoded body of Skip.
func peepBody(t *testing.T, peep bool) []insn {
	t.Helper()
	m, f := skipModule()
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: peep})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	mod, err := wasm.Decode(out.Wasm)
	if err != nil {
		t.Fatalf("Decode: %v", err)
	}
	return decodeInsns(t, mod.Code[f.Index].Body)
}

// selfCopies counts the pairs "local.get k; local.set k".
func selfCopies(ins []insn) int {
	n := 0
	for k := 0; k+1 < len(ins); k++ {
		if ins[k].op == wasm.OpLocalGet && ins[k+1].op == wasm.OpLocalSet && ins[k].imm == ins[k+1].imm {
			n++
		}
	}
	return n
}

// negIfs counts i32 negations that feed an if:
// "i32.const 0; local.get; i32.sub; local.set t; local.get t; if".
func negIfs(ins []insn) int {
	n := 0
	for k := 0; k+6 <= len(ins); k++ {
		w := ins[k : k+6]
		if w[0] == (insn{op: wasm.OpI32Const}) && w[1].op == wasm.OpLocalGet && w[2].op == wasm.OpI32Sub &&
			w[3].op == wasm.OpLocalSet && w[4] == (insn{op: wasm.OpLocalGet, imm: w[3].imm}) && w[5].op == wasm.OpIf {
			n++
		}
	}
	return n
}

// TestPeephole (P5b-7, Part 0 17.9 H4): with Peephole on, the loop function Skip has no edge copy
// of a local into itself and no i32 negation right before an if; with it off, both shapes come
// back (two negations, and at least the acc copy of the skipping latch).
func TestPeephole(t *testing.T) {
	off := peepBody(t, false)
	on := peepBody(t, true)
	if got := selfCopies(off); got < 1 {
		t.Errorf("Peephole off: %d self copies, want at least 1", got)
	}
	if got := negIfs(off); got != 2 {
		t.Errorf("Peephole off: %d negations before an if, want 2", got)
	}
	if got := selfCopies(on); got != 0 {
		t.Errorf("Peephole on: %d self copies, want 0", got)
	}
	if got := negIfs(on); got != 0 {
		t.Errorf("Peephole on: %d negations before an if, want 0", got)
	}
	if len(on) >= len(off) {
		t.Errorf("Peephole on: %d instructions, off: %d; want fewer", len(on), len(off))
	}
}

func TestPeepholeBrIfAndEqz(t *testing.T) {
	t.Run("integer loop exit emits br_if with inverted compare", func(t *testing.T) {
		m := ir.NewModule("brif")
		m.Level = ir.L2
		f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		b0.SetIf(b0.Params[0], ir.Edge{To: h}, ir.Edge{To: exit})
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, b0.Params[0], i32c(h, 10)), ir.Edge{To: body}, ir.Edge{To: exit})
		body.SetJump(h)
		exit.SetReturn(i32c(exit, 1))
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 5))
		c.Func = f
		mb.SetReturn()
		g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		g.emitBody = structured(g)
		mod, err := g.build()
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.ValidateModule(mod); err != nil {
			t.Fatal(err)
		}
		ins := decodeInsns(t, mod.Code[f.Index].Body)
		hasBrIf, hasGeS := false, false
		for _, in := range ins {
			if in.op == wasm.OpBrIf {
				hasBrIf = true
			}
			if in.op == wasm.OpI32GeS {
				hasGeS = true
			}
		}
		if !hasBrIf || !hasGeS {
			t.Fatalf("expected br_if and inverted i32.ge_s, got %+v", ins)
		}
	})

	t.Run("float ordered compare keeps eqz for NaN safety", func(t *testing.T) {
		m := ir.NewModule("fbrif")
		m.Level = ir.L2
		f := m.NewFunc("FLoop", ir.FuncUser, []ir.Type{ir.F64}, []ir.Type{ir.I32})
		f64c := func(blk *ir.Block, val float64) *ir.Value {
			v := blk.NewValue(ir.OpConstF64, ir.F64)
			v.AuxF = val
			return v
		}
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		b0.SetIf(builder{b0}.v(ir.OpGt, ir.I32, b0.Params[0], f64c(b0, 0)), ir.Edge{To: h}, ir.Edge{To: exit})
		h.SetIf(builder{h}.v(ir.OpLe, ir.I32, b0.Params[0], f64c(h, 4)), ir.Edge{To: body}, ir.Edge{To: exit})
		body.SetJump(h)
		exit.SetReturn(i32c(exit, 1))
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		c := builder{mb}.v(ir.OpCall, ir.I32, f64c(mb, 1))
		c.Func = f
		mb.SetReturn()
		g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		g.emitBody = structured(g)
		mod, err := g.build()
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.ValidateModule(mod); err != nil {
			t.Fatal(err)
		}
		ins := decodeInsns(t, mod.Code[f.Index].Body)
		hasF64Le, hasEqz, hasBrIf := false, false, false
		for _, in := range ins {
			switch in.op {
			case wasm.OpF64Le:
				hasF64Le = true
			case wasm.OpI32Eqz:
				hasEqz = true
			case wasm.OpBrIf:
				hasBrIf = true
			}
		}
		if !hasF64Le || !hasEqz || !hasBrIf {
			t.Fatalf("expected f64.le + i32.eqz + br_if for NaN safety, got %+v", ins)
		}
	})

	t.Run("eq zero emits eqz and condNot eq zero drops eqz", func(t *testing.T) {
		m := ir.NewModule("eqz")
		m.Level = ir.L2
		f := m.NewFunc("Eqz", ir.FuncUser, []ir.Type{ir.I32, ir.I64}, []ir.Type{ir.I32})
		b0 := f.Entry()
		e32 := builder{b0}.v(ir.OpEq, ir.I32, b0.Params[0], i32c(b0, 0))
		e64 := builder{b0}.v(ir.OpEq, ir.I32, b0.Params[1], builder{b0}.aux(ir.OpConstI64, ir.I64, 0))
		b0.SetReturn(builder{b0}.v(ir.OpAdd, ir.I32, e32, e64))
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if err := fc.values(b0); err != nil {
			t.Fatal(err)
		}
		ins := decodeInsns(t, fc.a.Buf)
		has32, has64 := false, false
		for _, in := range ins {
			has32 = has32 || in.op == wasm.OpI32Eqz
			has64 = has64 || in.op == wasm.OpI64Eqz
		}
		if !has32 || !has64 {
			t.Fatalf("expected i32.eqz and i64.eqz, got %+v", ins)
		}

		// condNot on i32 eq(x, 0) emits bare x with zero eqz.
		m2 := ir.NewModule("cnot")
		m2.Level = ir.L2
		f2 := m2.NewFunc("CN", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b := f2.Entry()
		eq := builder{b}.v(ir.OpEq, ir.I32, b.Params[0], i32c(b, 0))
		b.SetIf(eq, ir.Edge{To: b}, ir.Edge{To: b})
		fc2 := newFctx(newGen(m2, Options{Profile: ir.ProfileRelease, Peephole: true}), f2)
		fc2.condNot(eq)
		for _, in := range decodeInsns(t, fc2.a.Buf) {
			if in.op == wasm.OpI32Eqz || in.op == wasm.OpI32Eq {
				t.Fatalf("condNot(eq(x, 0)) emitted unexpected compare/eqz: %+v", in)
			}
		}

		// cond on treeified eq(cmp, 0) inverts cmp directly without eqz.
		m3 := ir.NewModule("cinv")
		m3.Level = ir.L2
		f3 := m3.NewFunc("CI", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32})
		b3 := f3.Entry()
		lt := builder{b3}.v(ir.OpLt, ir.I32, b3.Params[0], b3.Params[1])
		eq0 := builder{b3}.v(ir.OpEq, ir.I32, lt, i32c(b3, 0))
		b3.SetIf(eq0, ir.Edge{To: b3}, ir.Edge{To: b3})
		fc3 := newFctx(newGen(m3, Options{Profile: ir.ProfileRelease, Peephole: true}), f3)
		fc3.cond(eq0)
		hasGeS := false
		for _, in := range decodeInsns(t, fc3.a.Buf) {
			if in.op == wasm.OpI32Eqz || in.op == wasm.OpI32Eq {
				t.Fatalf("cond(eq(lt, 0)) emitted unexpected eq/eqz: %+v", in)
			}
			if in.op == wasm.OpI32GeS {
				hasGeS = true
			}
		}
		if !hasGeS {
			t.Fatalf("expected cond(eq(lt, 0)) to invert to i32.ge_s")
		}
	})
}

func TestPeepholeTreeifyAndLifetime(t *testing.T) {
	t.Run("pure expression tree skips intermediate locals", func(t *testing.T) {
		m := ir.NewModule("tree")
		m.Level = ir.L2
		st := m.StructType("S", []ir.Field{{Name: "x", Type: ir.I32}})
		f := m.NewFunc("T", ir.FuncUser, []ir.Type{ir.Ref(st), ir.I32, ir.I32, ir.I32, ir.I32}, nil)
		b := f.Entry()
		s1 := builder{b}.v(ir.OpAdd, ir.I32, b.Params[1], b.Params[2])
		s2 := builder{b}.v(ir.OpSub, ir.I32, b.Params[3], b.Params[4])
		prod := builder{b}.v(ir.OpMul, ir.I32, s1, s2)
		set := builder{b}.v(ir.OpStructSet, ir.Void, b.Params[0], prod)
		set.Heap = st
		b.SetReturn()
		gOff := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: false})
		gOff.planTypes()
		gOn := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		gOn.planTypes()
		fcOff := newFctx(gOff, f)
		fcOn := newFctx(gOn, f)
		if len(fcOn.decls) >= len(fcOff.decls) {
			t.Fatalf("expected fewer locals with treeification: on=%d off=%d", len(fcOn.decls), len(fcOff.decls))
		}
		if err := fcOff.values(b); err != nil {
			t.Fatal(err)
		}
		if err := fcOn.values(b); err != nil {
			t.Fatal(err)
		}
		if len(fcOn.a.Buf) >= len(fcOff.a.Buf) {
			t.Fatalf("expected smaller code with treeification: on=%d off=%d", len(fcOn.a.Buf), len(fcOff.a.Buf))
		}
	})

	t.Run("pooled local lifetime extends across treeified consumer", func(t *testing.T) {
		m := ir.NewModule("life")
		m.Level = ir.L2
		st := m.StructType("Pair", []ir.Field{{Name: "a", Type: ir.I32}, {Name: "c", Type: ir.I32}})
		f := m.NewFunc("L", ir.FuncUser, []ir.Type{ir.Ref(st)}, []ir.Type{ir.I32})
		b := f.Entry()
		ga := builder{b}.v(ir.OpStructGet, ir.I32, b.Params[0])
		ga.Heap, ga.AuxInt = st, 0
		u := builder{b}.v(ir.OpAdd, ir.I32, ga, i32c(b, 1))
		gc := builder{b}.v(ir.OpStructGet, ir.I32, b.Params[0])
		gc.Heap, gc.AuxInt = st, 1
		v := builder{b}.v(ir.OpAdd, ir.I32, gc, u)
		b.SetReturn(v)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if !fc.tree[u] {
			t.Fatalf("expected u to be treeified")
		}
		if fc.local[ga] == fc.local[gc] {
			t.Fatalf("pooled local clobbered: ga and gc both assigned local %d", fc.local[ga])
		}
	})

	t.Run("statement mark prevents treeifying across boundary", func(t *testing.T) {
		m := ir.NewModule("mark")
		m.Level = ir.L2
		m.AddFile("m.bas")
		m.AddStmt(ir.StmtInfo{File: 0, Line: 1, Col: 1, EndLine: 1, EndCol: 2})
		f := m.NewFunc("M", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32})
		b := f.Entry()
		u := builder{b}.v(ir.OpAdd, ir.I32, b.Params[0], i32c(b, 1))
		builder{b}.aux(ir.OpStmtMark, ir.Void, 0)
		v := builder{b}.v(ir.OpAdd, ir.I32, b.Params[1], u)
		b.SetReturn(v)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if fc.tree[u] {
			t.Fatalf("u must not be treeified across OpStmtMark")
		}
	})

	t.Run("depth cap handles 25-deep chain cleanly", func(t *testing.T) {
		m := ir.NewModule("deep")
		m.Level = ir.L2
		f := m.NewFunc("D", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b := f.Entry()
		cur := b.Params[0]
		for i := 0; i < 25; i++ {
			cur = builder{b}.v(ir.OpAdd, ir.I32, cur, i32c(b, 1))
		}
		b.SetReturn(cur)
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 1))
		c.Func = f
		mb.SetReturn()
		buildWith(t, m, structured)
	})
}

func TestPeepholeSmallIntImmediate(t *testing.T) {
	m := ir.NewModule("imm")
	m.Level = ir.L2
	f := m.NewFunc("I", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0, b1 := f.Entry(), f.NewBlock()
	k := i32c(b0, 1)
	x := builder{b0}.v(ir.OpAdd, ir.I32, b0.Params[0], k)
	b0.SetJump(b1, x)
	p := b1.AddParam(ir.I32)
	y := builder{b1}.v(ir.OpAdd, ir.I32, p, k)
	z := builder{b1}.v(ir.OpAdd, ir.I32, y, k)
	b1.SetReturn(z)
	fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
	if _, hasLocal := fc.local[k]; hasLocal {
		t.Fatalf("small constant used 3 times should not allocate a local")
	}
	fcDbg := newFctx(newGen(m, Options{Profile: ir.ProfileDebug, Peephole: true}), f)
	if _, hasLocal := fcDbg.local[k]; !hasLocal {
		t.Fatalf("debug profile should keep constant local")
	}
}

func TestNarrowI32AndMulOverflowCompact(t *testing.T) {
	m := ir.NewModule("cmpct")
	m.Level = ir.L2
	m.AddFile("c.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 1, Col: 1, EndLine: 1, EndCol: 2})
	f := m.NewFunc("C", ir.FuncUser, []ir.Type{ir.I64, ir.I32, ir.I32}, nil)
	b := f.Entry()
	st := i32c(b, 0)
	nr := builder{b}.v(ir.OpCheckNarrow, ir.Void, b.Params[0], st)
	nr.AuxInt = int64(ir.NarrowI32)
	ml := builder{b}.v(ir.OpCheckOverflow, ir.Void, b.Params[1], b.Params[2], st)
	ml.AuxInt = int64(ir.ArithMul)
	b.SetReturn()
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.Void, builder{mb}.aux(ir.OpConstI64, ir.I64, 5), i32c(mb, 2), i32c(mb, 3))
	c.Func = f
	mb.SetReturn()
	g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
	g.emitBody = structured(g)
	mod, err := g.build()
	if err != nil {
		t.Fatal(err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatal(err)
	}
	gtu := 0
	for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
		if in.op == wasm.OpI64GtU {
			gtu++
		}
	}
	if gtu != 2 {
		t.Fatalf("expected 2 i64.gt_u range checks, got %d", gtu)
	}
	if len(mod.Code[f.Index].Locals) != 0 {
		t.Fatalf("expected zero temp locals for NarrowI32 + i32 ArithMul overflow, got %+v", mod.Code[f.Index].Locals)
	}
}

func TestCoalesceEdgeLocals(t *testing.T) {
	t.Run("coalesces non-interfering back-edge values", func(t *testing.T) {
		m := ir.NewModule("coal")
		m.Level = ir.L2
		f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		b0.SetJump(h, i32c(b0, 0), i32c(b0, 0))
		i := h.AddParam(ir.I32)
		acc := h.AddParam(ir.I32)
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, i, b0.Params[0]), ir.Edge{To: body}, ir.Edge{To: exit})
		// Compute acc1 before i1 so neither i nor acc is read after its replacement is defined.
		// An OpStmtMark keeps the values out of planTrees so coalesceEdges is exercised directly.
		acc1 := builder{body}.v(ir.OpAdd, ir.I32, acc, i)
		i1 := builder{body}.v(ir.OpAdd, ir.I32, i, i32c(body, 1))
		builder{body}.aux(ir.OpStmtMark, ir.Void, 0)
		body.SetJump(h, i1, acc1)
		exit.SetReturn(acc)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if fc.local[i1] != fc.local[i] {
			t.Fatalf("expected i1 to share local with i: i1=%d i=%d", fc.local[i1], fc.local[i])
		}
		if fc.local[acc1] != fc.local[acc] {
			t.Fatalf("expected acc1 to share local with acc: acc1=%d acc=%d", fc.local[acc1], fc.local[acc])
		}
	})

	t.Run("keeps separate local when param is read after def or in other edge arg", func(t *testing.T) {
		m := ir.NewModule("coal_swap")
		m.Level = ir.L2
		f := m.NewFunc("Swap", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		b0.SetJump(h, i32c(b0, 1), i32c(b0, 2))
		a := h.AddParam(ir.I32)
		b := h.AddParam(ir.I32)
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, a, b0.Params[0]), ir.Edge{To: body}, ir.Edge{To: exit})
		na := builder{body}.v(ir.OpAdd, ir.I32, b, i32c(body, 1))
		builder{body}.aux(ir.OpStmtMark, ir.Void, 0)
		// Pass (na, a): a is read in edge arg 1, so na must NOT clobber a's local.
		body.SetJump(h, na, a)
		exit.SetReturn(b)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if fc.local[na] == fc.local[a] {
			t.Fatalf("na clobbered a which is read in another edge arg: local %d", fc.local[a])
		}

		m2 := ir.NewModule("coal_after")
		m2.Level = ir.L2
		f2 := m2.NewFunc("After", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		e0, h2, bd2, ex2 := f2.Entry(), f2.NewBlock(), f2.NewBlock(), f2.NewBlock()
		e0.SetJump(h2, i32c(e0, 0), i32c(e0, 0))
		x := h2.AddParam(ir.I32)
		y := h2.AddParam(ir.I32)
		h2.SetIf(builder{h2}.v(ir.OpLt, ir.I32, x, e0.Params[0]), ir.Edge{To: bd2}, ir.Edge{To: ex2})
		nx := builder{bd2}.v(ir.OpAdd, ir.I32, x, i32c(bd2, 1))
		ny := builder{bd2}.v(ir.OpAdd, ir.I32, y, x) // reads x after nx is defined
		builder{bd2}.aux(ir.OpStmtMark, ir.Void, 0)
		bd2.SetJump(h2, nx, ny)
		ex2.SetReturn(y)
		fc2 := newFctx(newGen(m2, Options{Profile: ir.ProfileRelease, Peephole: true}), f2)
		if fc2.local[nx] == fc2.local[x] {
			t.Fatalf("nx clobbered x which is read later by ny: local %d", fc2.local[x])
		}
		if fc2.local[ny] != fc2.local[y] {
			t.Fatalf("expected ny to share local with y: ny=%d y=%d", fc2.local[ny], fc2.local[y])
		}
	})
}

func TestPeepholeDoubleFloatMul(t *testing.T) {
	for _, tc := range []struct {
		name   string
		typ    ir.Type
		cOp    ir.Op
		addOp  byte
		mulOp  byte
		peep   bool
		wantAdd bool
	}{
		{"f64_peep_on", ir.F64, ir.OpConstF64, wasm.OpF64Add, wasm.OpF64Mul, true, true},
		{"f32_peep_on", ir.F32, ir.OpConstF32, wasm.OpF32Add, wasm.OpF32Mul, true, true},
		{"f64_peep_off", ir.F64, ir.OpConstF64, wasm.OpF64Add, wasm.OpF64Mul, false, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := ir.NewModule("dmul")
			m.Level = ir.L2
			f := m.NewFunc("D", ir.FuncUser, []ir.Type{tc.typ}, []ir.Type{tc.typ})
			b := f.Entry()
			two := b.NewValue(tc.cOp, tc.typ)
			two.AuxF = 2.0
			b.SetReturn(builder{b}.v(ir.OpMul, tc.typ, two, b.Params[0]))
			main := m.NewFunc("$main", ir.FuncMain, nil, nil)
			mb := main.Entry()
			arg := mb.NewValue(tc.cOp, tc.typ)
			arg.AuxF = 1.5
			call := builder{mb}.v(ir.OpCall, tc.typ, arg)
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
			hasAdd, hasMul := false, false
			for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
				hasAdd = hasAdd || in.op == tc.addOp
				hasMul = hasMul || in.op == tc.mulOp
			}
			if hasAdd != tc.wantAdd || hasMul == tc.wantAdd {
				t.Fatalf("hasAdd=%v hasMul=%v, wantAdd=%v", hasAdd, hasMul, tc.wantAdd)
			}
		})
	}
}

func TestReleaseLoopRotationBoolNegAndTailCall(t *testing.T) {
	t.Run("rotates pure header loop to single br_if back-edge", func(t *testing.T) {
		m := ir.NewModule("rot")
		m.Level = ir.L2
		f := m.NewFunc("Sum", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		b0.SetJump(h, i32c(b0, 0), i32c(b0, 0))
		i := h.AddParam(ir.I32)
		acc := h.AddParam(ir.I32)
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, i, b0.Params[0]), ir.Edge{To: body}, ir.Edge{To: exit})
		body.SetJump(h, builder{body}.v(ir.OpAdd, ir.I32, i, i32c(body, 1)), builder{body}.v(ir.OpAdd, ir.I32, acc, i))
		exit.SetReturn(acc)
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
		c.Func = f
		mb.SetReturn()
		g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		g.emitBody = structured(g)
		mod, err := g.build()
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.ValidateModule(mod); err != nil {
			t.Fatal(err)
		}
		brCount, brIfCount := 0, 0
		for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
			if in.op == wasm.OpBr {
				brCount++
			}
			if in.op == wasm.OpBrIf {
				brIfCount++
			}
		}
		if brCount != 0 || brIfCount < 2 {
			t.Fatalf("expected rotated loop with 0 OpBr and >=2 OpBrIf (guard+latch), got br=%d br_if=%d", brCount, brIfCount)
		}
	})

	t.Run("eliminates both neg ops inside Or of negated compares", func(t *testing.T) {
		m := ir.NewModule("bneg")
		m.Level = ir.L2
		f := m.NewFunc("Check", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32})
		b0, tb, eb := f.Entry(), f.NewBlock(), f.NewBlock()
		c0 := builder{b0}.v(ir.OpEq, ir.I32, b0.Params[0], i32c(b0, 1))
		n0 := builder{b0}.v(ir.OpNeg, ir.I32, c0)
		c1 := builder{b0}.v(ir.OpEq, ir.I32, b0.Params[1], i32c(b0, 2))
		n1 := builder{b0}.v(ir.OpNeg, ir.I32, c1)
		or := builder{b0}.v(ir.OpOr, ir.I32, n0, n1)
		b0.SetIf(or, ir.Edge{To: tb}, ir.Edge{To: eb})
		tb.SetReturn(i32c(tb, 1))
		eb.SetReturn(i32c(eb, 0))
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		call := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 1), i32c(mb, 2))
		call.Func = f
		mb.SetReturn()
		g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		g.emitBody = structured(g)
		mod, err := g.build()
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.ValidateModule(mod); err != nil {
			t.Fatal(err)
		}
		subs := 0
		for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
			if in.op == wasm.OpI32Sub {
				subs++
			}
		}
		if subs != 0 {
			t.Fatalf("expected zero i32.sub (neg) instructions, got %d", subs)
		}
	})

	t.Run("forward TermIf edge coalesces local", func(t *testing.T) {
		m := ir.NewModule("ifcoal")
		m.Level = ir.L2
		f := m.NewFunc("IF", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, join := f.Entry(), f.NewBlock()
		x := builder{b0}.v(ir.OpAdd, ir.I32, b0.Params[0], i32c(b0, 1))
		builder{b0}.aux(ir.OpStmtMark, ir.Void, 0)
		b0.SetIf(b0.Params[0], ir.Edge{To: join, Args: []*ir.Value{x}}, ir.Edge{To: join, Args: []*ir.Value{i32c(b0, 0)}})
		p := join.AddParam(ir.I32)
		join.SetReturn(p)
		fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
		if fc.local[x] != fc.local[p] {
			t.Fatalf("expected forward TermIf arg x to coalesce with p: x=%d p=%d", fc.local[x], fc.local[p])
		}
	})

	t.Run("emits return_call for tail recursion in Release", func(t *testing.T) {
		m := ir.NewModule("tcall")
		m.Level = ir.L2
		f := m.NewFunc("Down", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, base, rec := f.Entry(), f.NewBlock(), f.NewBlock()
		b0.SetIf(builder{b0}.v(ir.OpLe, ir.I32, b0.Params[0], i32c(b0, 0)), ir.Edge{To: base}, ir.Edge{To: rec})
		base.SetReturn(i32c(base, 42))
		call := builder{rec}.v(ir.OpCall, ir.I32, builder{rec}.v(ir.OpSub, ir.I32, b0.Params[0], i32c(rec, 1)))
		call.Func = f
		rec.SetReturn(call)
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		mc := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 100000))
		mc.Func = f
		mb.SetReturn()
		g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		g.emitBody = structured(g)
		mod, err := g.build()
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.ValidateModule(mod); err != nil {
			t.Fatal(err)
		}
		hasRetCall := false
		for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
			if in.op == wasm.OpReturnCall {
				hasRetCall = true
			}
		}
		if !hasRetCall {
			t.Fatal("expected OpReturnCall in tail-recursive Down")
		}
	})

	t.Run("binds non-null loop ref with ref.as_non_null", func(t *testing.T) {
		m := ir.NewModule("nnloop")
		m.Level = ir.L2
		arr := m.DataType(ir.I32)
		f := m.NewFunc("SumArr", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		d := builder{b0}.v(ir.OpDataNew, ir.Ref(arr), i32c(b0, 4), i32c(b0, 1))
		d.Heap = arr
		b0.SetJump(h, i32c(b0, 0), i32c(b0, 0))
		i := h.AddParam(ir.I32)
		acc := h.AddParam(ir.I32)
		h.SetIf(builder{h}.v(ir.OpLt, ir.I32, i, b0.Params[0]), ir.Edge{To: body}, ir.Edge{To: exit})
		get := builder{body}.v(ir.OpDataGet, ir.I32, d, i32c(body, 0))
		get.Heap = arr
		body.SetJump(h, builder{body}.v(ir.OpAdd, ir.I32, i, i32c(body, 1)), builder{body}.v(ir.OpAdd, ir.I32, acc, get))
		exit.SetReturn(acc)
		main := m.NewFunc("$main", ir.FuncMain, nil, nil)
		mb := main.Entry()
		mc := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 4))
		mc.Func = f
		mb.SetReturn()
		g := newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true})
		g.emitBody = structured(g)
		mod, err := g.build()
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.ValidateModule(mod); err != nil {
			t.Fatal(err)
		}
		hasNN := false
		for _, in := range decodeInsns(t, mod.Code[f.Index].Body) {
			if in.op == wasm.OpRefAsNonNull {
				hasNN = true
			}
		}
		if !hasNN {
			t.Fatal("expected OpRefAsNonNull for loop-invariant non-null ref")
		}
	})
}
