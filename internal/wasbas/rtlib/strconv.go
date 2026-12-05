package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_str_i32", "i>s", func(g *fn) { g.ret(g.call("rt_str_i64", g.ext(g.p(0)))) })
	register("rt_str_i64", "l>s", buildStrI64)
	register("rt_str_bool", "i>s", buildStrBool)
	register("rt_str_print_num", "s>s", buildPrintNum)
}

// buildStrI64 works on the non-positive magnitude so Long's minimum needs no special case.
func buildStrI64(g *fn) {
	x := g.p(0)
	zero64, ten := g.i64(0), g.i64(10)
	neg := g.cmp(ir.OpLt, x, zero64)
	n := g.sel(neg, x, g.v(ir.OpNeg, ir.I64, x))
	cnt := g.while(vals{g.bin(ir.OpDivS, n, ten), g.i32(1)},
		func(v vals) *ir.Value { return g.cmp(ir.OpNe, v[0], zero64) },
		func(v vals) vals { return vals{g.bin(ir.OpDivS, v[0], ten), g.add(v[1], g.i32(1))} })[1]
	l := g.add(cnt, neg)
	r := g.snew(l, g.i32(45))
	g.while(vals{n, g.sub(l, g.i32(1)), g.i32(0)},
		func(v vals) *ir.Value { return g.cmp(ir.OpLt, v[2], cnt) },
		func(v vals) vals {
			d := g.wrap(g.v(ir.OpNeg, ir.I64, g.bin(ir.OpRemS, v[0], ten)))
			g.sset(r, v[1], g.add(d, g.i32(48)))
			return vals{g.bin(ir.OpDivS, v[0], ten), g.sub(v[1], g.i32(1)), g.add(v[2], g.i32(1))}
		})
	g.ret(r)
}

func buildStrBool(g *fn) {
	g.ret(g.sel(g.cmp(ir.OpNe, g.p(0), g.i32(0)), g.cstr("True"), g.cstr("False")))
}

// buildPrintNum: " " + s unless s starts with "-".
func buildPrintNum(g *fn) {
	s := g.p(0)
	l := g.slen(s)
	first := g.ifElse(g.cmp(ir.OpGt, l, g.i32(0)), []ir.Type{ir.I32},
		func() vals { return vals{g.sget(s, g.i32(0))} },
		func() vals { return vals{g.i32(0)} })[0]
	r := g.ifElse(g.cmp(ir.OpEq, first, g.i32(45)), []ir.Type{g.strT()},
		func() vals { return vals{s} },
		func() vals { return vals{g.call("rt_str_concat", g.cstr(" "), s)} })
	g.ret(r[0])
}
