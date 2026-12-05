package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_arr_dim", "iii>i", buildArrDim)
	register("rt_arr_mul", "iii>i", buildArrMul)
}

// buildArrDim returns ub - lb + 1; raises 9 if it is negative and 7 above MaxLen.
func buildArrDim(g *fn) {
	lb, ub, stmt := g.p(0), g.p(1), g.p(2)
	n := g.add(g.sub(g.ext(ub), g.ext(lb)), g.i64(1))
	g.raiseIf(g.cmp(ir.OpLt, n, g.i64(0)), 9, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i64(MaxLen)), 7, stmt)
	g.ret(g.wrap(n))
}

// buildArrMul returns count * len; raises 7 above MaxLen (both inputs are 0..MaxLen).
func buildArrMul(g *fn) {
	c, n, stmt := g.p(0), g.p(1), g.p(2)
	p := g.mul(g.ext(c), g.ext(n))
	g.raiseIf(g.cmp(ir.OpGt, p, g.i64(MaxLen)), 7, stmt)
	g.ret(g.wrap(p))
}
