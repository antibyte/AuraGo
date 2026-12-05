package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_pow", "dd>d", buildPow)
	register("rt_sqr", "di>d", buildSqr)
	register("rt_log", "di>d", buildLog)
}

// buildSqr raises 5 for x < 0 or NaN (P0-6).
func buildSqr(g *fn) {
	x, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.cmp(ir.OpGe, x, g.f64(0)), g.i32(0)), 5, stmt)
	g.ret(g.v(ir.OpSqrt, ir.F64, x))
}

// buildLog raises 5 for x <= 0 or NaN (P0-6).
func buildLog(g *fn) {
	x, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.cmp(ir.OpGt, x, g.f64(0)), g.i32(0)), 5, stmt)
	g.ret(g.host("math_log", x))
}

// buildPow: integral exponents with |y| <= 2^31 use exact repeated squaring in IR;
// everything else calls wb.math_pow (P0-5).
func buildPow(g *fn) {
	x, y := g.p(0), g.p(1)
	yi := g.v(ir.OpTrunc, ir.F64, y)
	isInt := g.bin(ir.OpAnd, g.cmp(ir.OpEq, y, yi), g.cmp(ir.OpLe, g.v(ir.OpAbsF, ir.F64, y), g.f64(2147483648)))
	squaring := func() vals {
		n := g.v(ir.OpF2I, ir.I64, yi)
		zero := g.i64(0)
		neg := g.cmp(ir.OpLt, n, zero)
		k := g.sel(neg, g.v(ir.OpNeg, ir.I64, n), n)
		vs := g.while(vals{g.f64(1), x, k},
			func(v vals) *ir.Value { return g.cmp(ir.OpNe, v[2], zero) },
			func(v vals) vals {
				odd := g.cmp(ir.OpNe, g.bin(ir.OpAnd, v[2], g.i64(1)), zero)
				return vals{g.sel(odd, g.mul(v[0], v[1]), v[0]), g.mul(v[1], v[1]), g.bin(ir.OpShrS, v[2], g.i64(1))}
			})
		return vals{g.sel(neg, g.bin(ir.OpDivF, g.f64(1), vs[0]), vs[0])}
	}
	r := g.ifElse(isInt, []ir.Type{ir.F64}, squaring, func() vals { return vals{g.host("math_pow", x, y)} })
	g.ret(r[0])
}
