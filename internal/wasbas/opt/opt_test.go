package opt

import (
	"context"
	"math"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/sema"
)

func newMod() *ir.Module {
	m := ir.NewModule("t")
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 1, Col: 1, EndLine: 1, EndCol: 2})
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	return m
}

func ci(b *ir.Block, t ir.Type, n int64) *ir.Value {
	op := ir.OpConstI32
	if t.Kind == ir.KI64 {
		op = ir.OpConstI64
	}
	v := b.NewValue(op, t)
	v.AuxInt = n
	return v
}

func cf(b *ir.Block, t ir.Type, x float64) *ir.Value {
	op := ir.OpConstF64
	if t.Kind == ir.KF32 {
		op = ir.OpConstF32
	}
	v := b.NewValue(op, t)
	v.AuxF = x
	return v
}

func verify(t *testing.T, m *ir.Module) {
	t.Helper()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
}

func TestConstFoldArithmetic(t *testing.T) {
	m := newMod()
	res := []ir.Type{ir.I32, ir.I32, ir.F32, ir.I32, ir.I64, ir.I32, ir.I32, ir.I32, ir.I32}
	f := m.NewFunc("F", ir.FuncUser, nil, res)
	b := f.Entry()
	nan := math.NaN()
	vals := []*ir.Value{
		b.NewValue(ir.OpAdd, ir.I32, ci(b, ir.I32, math.MaxInt32), ci(b, ir.I32, 1)),
		b.NewValue(ir.OpDivS, ir.I32, ci(b, ir.I32, math.MinInt32), ci(b, ir.I32, -1)),
		b.NewValue(ir.OpMul, ir.F32, cf(b, ir.F32, float64(float32(0.1))), cf(b, ir.F32, 3)),
		b.NewValue(ir.OpLtU, ir.I32, ci(b, ir.I32, -1), ci(b, ir.I32, 1)),
		b.NewValue(ir.OpShl, ir.I64, ci(b, ir.I64, 1), ci(b, ir.I64, 65)),
		b.NewValue(ir.OpEq, ir.I32, cf(b, ir.F64, nan), cf(b, ir.F64, nan)),
		b.NewValue(ir.OpNe, ir.I32, cf(b, ir.F64, nan), cf(b, ir.F64, nan)),
		b.NewValue(ir.OpF2I, ir.I32, cf(b, ir.F64, 2.5)),
		b.NewValue(ir.OpF2I, ir.I32, cf(b, ir.F64, 3.5)),
	}
	b.SetReturn(vals...)
	verify(t, m)
	if !constFold(f) {
		t.Fatal("nothing folded")
	}
	verify(t, m)
	want := []float64{math.MinInt32, math.MinInt32, float64(float32(0.3)), 0, 2, 0, 1, 2, 4}
	for i, v := range b.Term.Args {
		got := float64(v.AuxInt)
		if v.Type.IsFloat() {
			got = v.AuxF
		}
		if !isConst(v) || got != want[i] {
			t.Errorf("result %d: %s %v, want %v", i, v.Op, got, want[i])
		}
	}
}

func TestConstFoldChecksBranchesIdentities(t *testing.T) {
	m := newMod()
	f := m.NewFunc("G", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x, y := b0.Params[0], b0.Params[1]
	stmt := ci(b0, ir.I32, 0)
	gone := b0.NewValue(ir.OpCheckDivZero, ir.Void, ci(b0, ir.I32, 2), stmt)
	keep := b0.NewValue(ir.OpCheckDivZero, ir.Void, ci(b0, ir.I32, 0), stmt)
	ov := b0.NewValue(ir.OpCheckOverflow, ir.Void, ci(b0, ir.I32, math.MaxInt32), ci(b0, ir.I32, 1), stmt)
	ov.AuxInt = int64(ir.ArithAdd)
	fine := b0.NewValue(ir.OpCheckOverflow, ir.Void, ci(b0, ir.I32, 1), ci(b0, ir.I32, 2), stmt)
	fine.AuxInt = int64(ir.ArithAdd)
	sum := b0.NewValue(ir.OpAdd, ir.I32, x, ci(b0, ir.I32, 0))
	sel := b0.NewValue(ir.OpSelect, ir.I32, ci(b0, ir.I32, 1), sum, y)
	then, els := f.NewBlock(), f.NewBlock()
	b0.SetIf(ci(b0, ir.I32, 0), ir.Edge{To: then}, ir.Edge{To: els})
	then.SetReturn(y)
	els.SetReturn(sel)
	verify(t, m)
	if !constFold(f) {
		t.Fatal("nothing folded")
	}
	verify(t, m)
	in := map[*ir.Value]bool{}
	for _, v := range b0.Values {
		in[v] = true
	}
	if in[gone] || in[fine] || !in[keep] || !in[ov] {
		t.Error("only the checks that can raise must stay")
	}
	if sum.Op != ir.OpCopy || sum.Args[0] != x || sel.Op != ir.OpCopy || sel.Args[0] != sum {
		t.Errorf("identities: sum %s, select %s", sum.Op, sel.Op)
	}
	if b0.Term.Kind != ir.TermJump || b0.Term.Succs[0].To != els || len(f.Blocks) != 2 {
		t.Fatalf("branch on a constant was not folded:\n%s", ir.PrintFunc(m, f))
	}
	if !copyProp(f) || els.Term.Args[0] != x {
		t.Fatalf("copies were not propagated:\n%s", ir.PrintFunc(m, f))
	}
	verify(t, m)
}

func TestCopyPropParams(t *testing.T) {
	m := newMod()
	f := m.NewFunc("H", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32, ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	c1 := b0.NewValue(ir.OpCopy, ir.I32, x)
	c2 := b0.NewValue(ir.OpCopy, ir.I32, c1)
	l, r, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
	p := join.AddParam(ir.I32)
	q := join.AddParam(ir.I32)
	b0.SetIf(x, ir.Edge{To: l}, ir.Edge{To: r})
	l.SetJump(join, c2, ci(l, ir.I32, 5))
	r.SetJump(join, x, ci(r, ir.I32, 5))
	join.SetReturn(p, q)
	verify(t, m)
	if !copyProp(f) {
		t.Fatal("nothing propagated")
	}
	verify(t, m)
	for _, v := range b0.Values {
		if v.Op == ir.OpCopy {
			t.Fatal("copies must be removed")
		}
	}
	ret := join.Term.Args
	if len(join.Params) != 0 || ret[0] != x {
		t.Fatalf("trivial param kept:\n%s", ir.PrintFunc(m, f))
	}
	if ret[1].Block != join || ret[1].Op != ir.OpConstI32 || ret[1].AuxInt != 5 {
		t.Fatalf("equal constants must be re-created in the block:\n%s", ir.PrintFunc(m, f))
	}
	if copyProp(f) {
		t.Fatal("a second run must find nothing")
	}
}

func TestDCE(t *testing.T) {
	m := newMod()
	g := m.AddGlobal("g", ir.I32)
	f := m.NewFunc("D", ir.FuncUser, []ir.Type{ir.I32}, nil)
	b0 := f.Entry()
	x := b0.Params[0]
	dead := b0.NewValue(ir.OpAdd, ir.I32, x, x)
	get := b0.NewValue(ir.OpGlobalGet, ir.I32)
	get.Global = g
	mark := b0.NewValue(ir.OpStmtMark, ir.Void)
	set := b0.NewValue(ir.OpGlobalSet, ir.Void, x)
	set.Global = g
	next := f.NewBlock()
	next.AddParam(ir.I32)
	b0.SetJump(next, dead)
	next.SetReturn()
	verify(t, m)
	if !dce(f) {
		t.Fatal("nothing removed")
	}
	verify(t, m)
	if len(b0.Values) != 2 || b0.Values[0] != mark || b0.Values[1] != set {
		t.Fatalf("entry keeps %d values:\n%s", len(b0.Values), ir.PrintFunc(m, f))
	}
	if len(next.Params) != 0 || len(b0.Term.Succs[0].Args) != 0 {
		t.Fatal("the dead block param and its edge arg must go")
	}
	if dce(f) {
		t.Fatal("a second run must find nothing")
	}
}

func TestSimplifyCFG(t *testing.T) {
	m := newMod()
	f := m.NewFunc("S", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	a, c, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(x, ir.Edge{To: a}, ir.Edge{To: c})
	a.SetJump(join)
	c.SetJump(join)
	join.SetReturn(join.NewValue(ir.OpAdd, ir.I32, x, x))
	verify(t, m)
	if !simplifyCFG(nil, f) {
		t.Fatal("nothing simplified")
	}
	verify(t, m)
	if len(f.Blocks) != 1 || f.Entry().Term.Kind != ir.TermReturn || len(f.Entry().Values) != 1 {
		t.Fatalf("want one block:\n%s", ir.PrintFunc(m, f))
	}
	if simplifyCFG(nil, f) {
		t.Fatal("a second run must find nothing")
	}
}

func lowerSrc(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	return m
}

const foldSrc = "Sub Show()\n  Dim x As Integer = 2 * 3 + 1\n  If x > 5 Then\n    Print \"big\"\n  Else\n    Print \"small\"\n  End If\nEnd Sub\nShow\n"

func TestRunOnLoweredPrograms(t *testing.T) {
	m := lowerSrc(t, foldSrc)
	o := DefaultOptions()
	o.Inline = false // the inlined Show would be pruned
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	if m.Level != ir.L1 {
		t.Fatalf("level %s", m.Level)
	}
	show := m.FuncByName("Show")
	if show == nil || len(show.Blocks) != 1 {
		t.Fatalf("Show must be one block after opt:\n%s", ir.Print(m))
	}
	for _, v := range show.Blocks[0].Values {
		if v.Op == ir.OpConstStr && string(utf16.Decode(m.Strings[v.AuxInt])) == "small" {
			t.Fatal("the dead branch survived")
		}
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "big\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
	m0 := lowerSrc(t, foldSrc)
	before := ir.Print(m0)
	if err := Run(m0, Options{}); err != nil {
		t.Fatal(err)
	}
	if got := ir.Print(m0); got != strings.Replace(before, "level=L0", "level=L1", 1) {
		t.Fatal("with every pass off, Run may only change the level")
	}
	if err := Run(&ir.Module{Level: ir.L2}, DefaultOptions()); err == nil {
		t.Fatal("L2 modules must be rejected")
	}
}

func TestSimplifyCFGThreadConstBranch(t *testing.T) {
	t.Run("short-circuit AndAlso collapses empty join", func(t *testing.T) {
		const src = `Function F(a As Integer, b As Integer) As Integer
  Dim i As Integer = 0
  While a > 0 AndAlso b > 0 AndAlso i < 3
    i += 1
  Wend
  Return i
End Function
Print F(1, 1); F(0, 1); F(1, 0)
`
		m := lowerSrc(t, src)
		o := DefaultOptions()
		o.Inline = false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("F")
		if f == nil {
			t.Fatal("missing F")
		}
		for _, b := range f.Blocks {
			if len(b.Values) == 0 && len(b.Params) > 0 && b.Term.Kind == ir.TermIf && b.Term.Cond.Block == b && b.Term.Cond.Op == ir.OpParam {
				t.Fatalf("empty TermIf(param) block survived:\n%s", ir.PrintFunc(m, f))
			}
		}
		if r := interp.Run(context.Background(), m, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != " 3 0 0\n" {
			t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
		}
	})

	t.Run("loop header is not threaded", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		flag := h.AddParam(ir.I32)
		b0.SetJump(h, ci(b0, ir.I32, 1))
		h.SetIf(flag, ir.Edge{To: body}, ir.Edge{To: exit})
		cond := body.NewValue(ir.OpLt, ir.I32, ci(body, ir.I32, 0), b0.Params[0])
		body.SetJump(h, cond)
		exit.SetReturn(ci(exit, ir.I32, 0))
		verify(t, m)
		if simplifyCFG(nil, f) {
			t.Fatalf("loop header must not be threaded:\n%s", ir.PrintFunc(m, f))
		}
		verify(t, m)
		if analysis.Loops(f).Irreducible {
			t.Fatalf("loop became irreducible:\n%s", ir.PrintFunc(m, f))
		}
	})

	t.Run("param used outside block is not threaded", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("Esc", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, join, thenB, elseB := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		p := join.AddParam(ir.I32)
		b0.SetIf(b0.Params[0], ir.Edge{To: join, Args: []*ir.Value{ci(b0, ir.I32, 1)}}, ir.Edge{To: join, Args: []*ir.Value{ci(b0, ir.I32, 0)}})
		join.SetIf(p, ir.Edge{To: thenB}, ir.Edge{To: elseB})
		thenB.SetReturn(ci(thenB, ir.I32, 7))
		elseB.SetReturn(p)
		verify(t, m)
		if simplifyCFG(nil, f) {
			t.Fatalf("escaping param block must not be threaded:\n%s", ir.PrintFunc(m, f))
		}
		verify(t, m)
	})

	t.Run("TermSwitch on block param threads constant edges", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("Sw", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, sw, c0b, c1b, defb := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		p := sw.AddParam(ir.I32)
		x := b0.Params[0]
		b1, b2 := f.NewBlock(), f.NewBlock()
		b0.SetIf(b0.NewValue(ir.OpEq, ir.I32, x, ci(b0, ir.I32, 0)), ir.Edge{To: sw, Args: []*ir.Value{ci(b0, ir.I32, 1)}}, ir.Edge{To: b1})
		b1.SetIf(b1.NewValue(ir.OpEq, ir.I32, x, ci(b1, ir.I32, 1)), ir.Edge{To: sw, Args: []*ir.Value{ci(b1, ir.I32, -1)}}, ir.Edge{To: b2})
		b2.SetJump(sw, ci(b2, ir.I32, 9))
		sw.SetSwitch(p, []ir.Edge{{To: c0b}, {To: c1b}}, ir.Edge{To: defb})
		c0b.SetReturn(ci(c0b, ir.I32, 10))
		c1b.SetReturn(ci(c1b, ir.I32, 20))
		defb.SetReturn(ci(defb, ir.I32, 30))
		verify(t, m)
		if !simplifyCFG(nil, f) {
			t.Fatalf("expected TermSwitch threading:\n%s", ir.PrintFunc(m, f))
		}
		verify(t, m)
		for _, b := range f.Blocks {
			if b.Term.Kind == ir.TermSwitch {
				t.Fatalf("switch block should be threaded away:\n%s", ir.PrintFunc(m, f))
			}
		}
	})
}

func TestConstFoldRemZero(t *testing.T) {
	t.Run("rewrites power-of-two remainder equality and inequality", func(t *testing.T) {
		for _, tc := range []struct {
			name string
			typ  ir.Type
			div  int64
			op   ir.Op
			lhs  bool
			want bool
		}{
			{"i32_eq_pos2", ir.I32, 2, ir.OpEq, false, true},
			{"i32_ne_neg8", ir.I32, -8, ir.OpNe, true, true},
			{"i32_eq_maxpow2", ir.I32, 1 << 30, ir.OpEq, false, true},
			{"i32_eq_negmaxpow2", ir.I32, -(1 << 30), ir.OpEq, false, true},
			{"i64_eq_pos16", ir.I64, 16, ir.OpEq, false, true},
			{"i64_ne_neg64", ir.I64, -64, ir.OpNe, true, true},
			{"i32_skip_zero", ir.I32, 0, ir.OpEq, false, false},
			{"i32_skip_one", ir.I32, 1, ir.OpEq, false, false},
			{"i32_skip_negone", ir.I32, -1, ir.OpEq, false, false},
			{"i32_skip_three", ir.I32, 3, ir.OpEq, false, false},
			{"i32_skip_minint", ir.I32, math.MinInt32, ir.OpEq, false, false},
			{"i64_skip_minint", ir.I64, math.MinInt64, ir.OpEq, false, false},
		} {
			t.Run(tc.name, func(t *testing.T) {
				m := newMod()
				f := m.NewFunc("R", ir.FuncUser, []ir.Type{tc.typ}, []ir.Type{ir.I32})
				b := f.Entry()
				rem := b.NewValue(ir.OpRemS, tc.typ, b.Params[0], ci(b, tc.typ, tc.div))
				zero := ci(b, tc.typ, 0)
				var cmp *ir.Value
				if tc.lhs {
					cmp = b.NewValue(tc.op, ir.I32, zero, rem)
				} else {
					cmp = b.NewValue(tc.op, ir.I32, rem, zero)
				}
				b.SetReturn(cmp)
				verify(t, m)
				changed := constFold(f)
				verify(t, m)
				if changed != tc.want {
					t.Fatalf("constFold changed=%v, want %v:\n%s", changed, tc.want, ir.PrintFunc(m, f))
				}
				if tc.want {
					arg := cmp.Args[0]
					if tc.lhs {
						arg = cmp.Args[1]
					}
					if arg.Op != ir.OpAnd {
						t.Fatalf("expected OpAnd operand in compare:\n%s", ir.PrintFunc(m, f))
					}
					wantMask := tc.div
					if wantMask < 0 {
						wantMask = -wantMask
					}
					wantMask--
					if arg.Args[1].AuxInt != wantMask {
						t.Fatalf("mask=%d, want %d", arg.Args[1].AuxInt, wantMask)
					}
				}
			})
		}
	})

	t.Run("matches interp across signed edge values", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("Check32", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b := f.Entry()
		x := b.Params[0]
		r2 := b.NewValue(ir.OpRemS, ir.I32, x, ci(b, ir.I32, 2))
		r8 := b.NewValue(ir.OpRemS, ir.I32, x, ci(b, ir.I32, -8))
		e1 := b.NewValue(ir.OpEq, ir.I32, r2, ci(b, ir.I32, 0))
		e2 := b.NewValue(ir.OpNe, ir.I32, r8, ci(b, ir.I32, 0))
		b.SetReturn(b.NewValue(ir.OpAdd, ir.I32, e1, b.NewValue(ir.OpShl, ir.I32, e2, ci(b, ir.I32, 1))))
		m.Entry.Entry().Values = nil
		mb := m.Entry.Entry()
		acc := ci(mb, ir.I32, 0)
		for _, val := range []int64{math.MinInt32, math.MinInt32 + 1, -9, -8, -7, -2, -1, 0, 1, 2, 7, 8, 9, math.MaxInt32} {
			c := mb.NewValue(ir.OpCall, ir.I32, ci(mb, ir.I32, val))
			c.Func = f
			acc = mb.NewValue(ir.OpAdd, ir.I32, mb.NewValue(ir.OpShl, ir.I32, acc, ci(mb, ir.I32, 2)), c)
		}
		h := host.Use(m, "wb.end")
		end := mb.NewValue(ir.OpCallHost, ir.Void, acc)
		end.AuxInt = int64(h.Index)
		end.Sym = h.FullName()
		mb.SetUnreachable()
		verify(t, m)
		want := interp.Run(context.Background(), m, interp.Options{})
		if !constFold(f) {
			t.Fatal("expected foldRemZero to rewrite Check32")
		}
		verify(t, m)
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != want.Stop || got.ExitCode != want.ExitCode {
			t.Fatalf("mismatch: got=(%s,%d) want=(%s,%d)", got.Stop, got.ExitCode, want.Stop, want.ExitCode)
		}
	})
}

func TestConstFoldIdentitiesAndUnsignedRange(t *testing.T) {
	t.Run("algebraic identities and select same arm", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("Id", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32, ir.I32, ir.I32, ir.I32, ir.I32, ir.I32, ir.I32, ir.I32, ir.I32})
		b := f.Entry()
		x, c := b.Params[0], b.Params[1]
		res := []*ir.Value{
			b.NewValue(ir.OpAdd, ir.I32, ci(b, ir.I32, 0), x),
			b.NewValue(ir.OpMul, ir.I32, ci(b, ir.I32, 1), x),
			b.NewValue(ir.OpMul, ir.I32, x, ci(b, ir.I32, 0)),
			b.NewValue(ir.OpAnd, ir.I32, x, ci(b, ir.I32, 0)),
			b.NewValue(ir.OpOr, ir.I32, x, ci(b, ir.I32, -1)),
			b.NewValue(ir.OpSub, ir.I32, x, x),
			b.NewValue(ir.OpXor, ir.I32, x, x),
			b.NewValue(ir.OpAnd, ir.I32, x, x),
			b.NewValue(ir.OpSelect, ir.I32, c, x, x),
		}
		b.SetReturn(res...)
		verify(t, m)
		if !constFold(f) {
			t.Fatal("expected identities to fold")
		}
		verify(t, m)
		copyOfX := []int{0, 1, 7, 8}
		for _, i := range copyOfX {
			if res[i].Op != ir.OpCopy || res[i].Args[0] != x {
				t.Errorf("res[%d] = %s, want copy of x", i, res[i].Op)
			}
		}
		zero := []int{2, 3, 5, 6}
		for _, i := range zero {
			if res[i].Op != ir.OpConstI32 || res[i].AuxInt != 0 {
				t.Errorf("res[%d] = %s(%d), want const 0", i, res[i].Op, res[i].AuxInt)
			}
		}
		if res[4].Op != ir.OpConstI32 || res[4].AuxInt != -1 {
			t.Errorf("res[4] = %s(%d), want const -1", res[4].Op, res[4].AuxInt)
		}
	})

	t.Run("unsigned range folding matches interp across boundaries", func(t *testing.T) {
		const src = `Function OutOfBounds(x As Integer) As Integer
  If x < 0 Or x >= 640 Then Return -1
  Return 1
End Function
Function InBand(x As Integer) As Integer
  If x >= 10 And x <= 20 Then Return 1
  Return 0
End Function
Print OutOfBounds(-1); OutOfBounds(0); OutOfBounds(639); OutOfBounds(640)
Print InBand(9); InBand(10); InBand(20); InBand(21)
`
		mRef := lowerSrc(t, src)
		want := interp.Run(context.Background(), mRef, interp.Options{})
		m := lowerSrc(t, src)
		o := BaseOptions()
		o.Inline = false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		hasOp := func(fn string, op ir.Op) bool {
			for _, b := range m.FuncByName(fn).Blocks {
				for _, v := range b.Values {
					if v.Op == op {
						return true
					}
				}
			}
			return false
		}
		if !hasOp("OutOfBounds", ir.OpGeU) || !hasOp("InBand", ir.OpLeU) {
			t.Fatalf("expected ge.u/le.u in IR:\n%s", ir.Print(m))
		}
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != interp.StopDone || got.Stdout != want.Stdout {
			t.Fatalf("got %q, want %q", got.Stdout, want.Stdout)
		}
	})
}

func TestSimplifyCFGSelectDiamond(t *testing.T) {
	const src = `Function MaxVal(a As Integer, b As Integer) As Integer
  Dim m As Integer = a
  If b > m Then m = b
  Return m
End Function
Function Parity(c As Integer, s As Integer, x As Integer) As Integer
  If (c And 1) = 0 Then
    s = s + x
  Else
    s = s - x
  End If
  Return s
End Function
Print MaxVal(3, 9); MaxVal(7, 2); Parity(0, 10, 4); Parity(1, 10, 4)
`
	mRef := lowerSrc(t, src)
	want := interp.Run(context.Background(), mRef, interp.Options{})

	mRel := lowerSrc(t, src)
	oRel := ForProfile(ir.ProfileRelease)
	oRel.Inline = false
	if err := Run(mRel, oRel); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"MaxVal", "Parity"} {
		f := mRel.FuncByName(name)
		hasSel := false
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpSelect {
					hasSel = true
				}
			}
		}
		if !hasSel || len(f.Blocks) != 1 {
			t.Fatalf("Release %s should fold to single block with select:\n%s", name, ir.PrintFunc(mRel, f))
		}
	}
	if got := interp.Run(context.Background(), mRel, interp.Options{}); got.Stop != interp.StopDone || got.Stdout != want.Stdout {
		t.Fatalf("Release got %q, want %q", got.Stdout, want.Stdout)
	}

	mIDE := lowerSrc(t, src)
	oIDE := ForProfile(ir.ProfileIDERun)
	oIDE.Inline = false
	if err := Run(mIDE, oIDE); err != nil {
		t.Fatal(err)
	}
	if len(mIDE.FuncByName("MaxVal").Blocks) < 2 {
		t.Fatalf("IDE-Run should keep branch diamond in MaxVal:\n%s", ir.PrintFunc(mIDE, mIDE.FuncByName("MaxVal")))
	}
}

func TestDCEDeadAllocStores(t *testing.T) {
	t.Run("drops write-only struct and constant data allocations", func(t *testing.T) {
		m := newMod()
		st := m.StructType("S", []ir.Field{{Name: "x", Type: ir.I32}})
		dt := m.DataType(ir.I32)
		f := m.NewFunc("Dead", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b := f.Entry()
		s := b.NewValue(ir.OpStructNew, ir.Ref(st), b.Params[0])
		s.Heap = st
		ss := b.NewValue(ir.OpStructSet, ir.Void, s, ci(b, ir.I32, 42))
		ss.Heap, ss.AuxInt = st, 0
		d := b.NewValue(ir.OpDataNew, ir.Ref(dt), ci(b, ir.I32, 4), ci(b, ir.I32, 0))
		d.Heap = dt
		ds := b.NewValue(ir.OpDataSet, ir.Void, d, ci(b, ir.I32, 2), b.Params[0])
		ds.Heap = dt
		b.SetReturn(b.Params[0])
		if !dce(f) {
			t.Fatal("expected dce to eliminate dead allocations and stores")
		}
		for _, v := range b.Values {
			if v.Op == ir.OpStructNew || v.Op == ir.OpStructSet || v.Op == ir.OpDataNew || v.Op == ir.OpDataSet {
				t.Fatalf("dead op survived: %s", ir.PrintFunc(m, f))
			}
		}
	})

	t.Run("keeps allocations escaping across Term.Succs edge", func(t *testing.T) {
		m := newMod()
		st := m.StructType("Node", []ir.Field{{Name: "x", Type: ir.I32}})
		f := m.NewFunc("Keep", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, join := f.Entry(), f.NewBlock()
		p := join.AddParam(ir.Ref(st))
		s := b0.NewValue(ir.OpStructNew, ir.Ref(st), ci(b0, ir.I32, 0))
		s.Heap = st
		ss := b0.NewValue(ir.OpStructSet, ir.Void, s, b0.Params[0])
		ss.Heap, ss.AuxInt = st, 0
		b0.SetJump(join, s)
		g := join.NewValue(ir.OpStructGet, ir.I32, p)
		g.Heap, g.AuxInt = st, 0
		join.SetReturn(g)
		dce(f)
		hasSet := false
		for _, v := range b0.Values {
			if v.Op == ir.OpStructSet {
				hasSet = true
			}
		}
		if !hasSet {
			t.Fatalf("store to edge-escaping struct was dropped:\n%s", ir.PrintFunc(m, f))
		}
	})
}

func TestConstFoldFrontier(t *testing.T) {
	t.Run("foldFloatDivPow2 exact only", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.F64}, []ir.Type{ir.F64})
		b := f.Entry()
		c4 := b.NewValue(ir.OpConstF64, ir.F64)
		c4.AuxF = 4.0
		c3 := b.NewValue(ir.OpConstF64, ir.F64)
		c3.AuxF = 3.0
		cMin := b.NewValue(ir.OpConstF64, ir.F64)
		cMin.AuxF = math.Ldexp(1.0, 1023) // 1/c is subnormal (2^-1023), must NOT fold
		d4 := b.NewValue(ir.OpDivF, ir.F64, b.Params[0], c4)
		d3 := b.NewValue(ir.OpDivF, ir.F64, b.Params[0], c3)
		dMin := b.NewValue(ir.OpDivF, ir.F64, b.Params[0], cMin)
		b.SetReturn(b.NewValue(ir.OpAdd, ir.F64, d4, b.NewValue(ir.OpAdd, ir.F64, d3, dMin)))
		if !constFold(f) {
			t.Fatal("expected constFold to rewrite / 4.0")
		}
		if d4.Op != ir.OpMul || d4.Args[1].AuxF != 0.25 {
			t.Fatalf("expected /4.0 -> *0.25, got %v %v", d4.Op, d4.Args[1].AuxF)
		}
		if d3.Op != ir.OpDivF || dMin.Op != ir.OpDivF {
			t.Fatalf("expected /3.0 and /2^1023 to stay div.f, got %v %v", d3.Op, dMin.Op)
		}
	})

	t.Run("foldWrapArith select eq0 wrap extend mul neg1", func(t *testing.T) {
		m := newMod()
		f := m.NewFunc("I", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32})
		b := f.Entry()
		x, y := b.Params[0], b.Params[1]
		ex := b.NewValue(ir.OpExtendS, ir.I64, x)
		ey := b.NewValue(ir.OpExtendU, ir.I64, y)
		wa := b.NewValue(ir.OpWrap, ir.I32, b.NewValue(ir.OpAdd, ir.I64, ex, ey))
		we := b.NewValue(ir.OpWrap, ir.I32, ex)
		eq0 := b.NewValue(ir.OpEq, ir.I32, x, ci(b, ir.I32, 0))
		sel := b.NewValue(ir.OpSelect, ir.I32, eq0, wa, y)
		mn := b.NewValue(ir.OpMul, ir.I32, sel, ci(b, ir.I32, -1))
		b.SetReturn(b.NewValue(ir.OpAdd, ir.I32, mn, we))
		constFold(f)
		copyProp(f)
		if wa.Op != ir.OpAdd || wa.Type.Kind != ir.KI32 || wa.Args[0] != x || wa.Args[1] != y {
			t.Fatalf("wrap(add(extend, extend)) not narrowed: %s", ir.PrintFunc(m, f))
		}
		if sel.Args[0] != x || sel.Args[1] != y || sel.Args[2] != wa {
			t.Fatalf("select(eq(x,0), a, b) not swapped: %s", ir.PrintFunc(m, f))
		}
		if mn.Op != ir.OpNeg {
			t.Fatalf("mul(x, -1) not folded to neg: %s", ir.PrintFunc(m, f))
		}
		if we.Op != ir.OpCopy || we.Args[0] != x {
			t.Fatalf("wrap(extend(x)) not folded to copy(x): %s", ir.PrintFunc(m, f))
		}
	})
}
