package builtins

import "aurago/internal/wasbas/types"

func mathBuiltins() []*Builtin {
	numeric := []types.Type{tI, tL, tS, tD}
	convertible := []types.Type{tI, tL, tS, tD, tB}
	same := func(target string) []Overload {
		var out []Overload
		for _, t := range numeric {
			out = append(out, ov(BindIntrinsic, target, t, arg("x", t)))
		}
		return out
	}
	to := func(target string, result types.Type, from []types.Type) []Overload {
		var out []Overload
		for _, t := range from {
			out = append(out, ov(BindIntrinsic, target, result, arg("x", t)))
		}
		return out
	}
	pair := func(target string) []Overload {
		var out []Overload
		for _, t := range numeric {
			out = append(out, ov(BindIntrinsic, target, t, arg("a", t), arg("b", t)))
		}
		return out
	}
	x := arg("x", tD)
	return []*Builtin{
		fn("Abs", "math", "Returns the absolute value of x.", nil, same("abs")...),
		fn("Sgn", "math", "Returns -1, 0 or 1 for the sign of x (NaN gives 0).", nil, to("sgn", tI, numeric)...),
		fn("Int", "math", "Rounds x down to an integer value (floor).", nil, same("int")...),
		fn("Fix", "math", "Truncates x toward zero.", nil, same("fix")...),
		fn("CInt", "math", "Converts x to Integer, rounding half to even; out of range raises error 6.", nil, to("cint", tI, convertible)...),
		fn("CLng", "math", "Converts x to Long, rounding half to even; out of range raises error 6.", nil, to("clng", tL, convertible)...),
		fn("CSng", "math", "Converts x to Single.", nil, to("csng", tS, convertible)...),
		fn("CDbl", "math", "Converts x to Double.", nil, to("cdbl", tD, convertible)...),
		fn("Sqr", "math", "Returns the square root of x; a negative x raises error 5.", nil,
			withStmt(ov(BindRtlib, "rt_sqr", tD, x))),
		fn("Sin", "math", "Returns the sine of x (radians).", nil, ov(BindHost, "wb.math_sin", tD, x)),
		fn("Cos", "math", "Returns the cosine of x (radians).", nil, ov(BindHost, "wb.math_cos", tD, x)),
		fn("Tan", "math", "Returns the tangent of x (radians).", nil, ov(BindHost, "wb.math_tan", tD, x)),
		fn("Atn", "math", "Returns the arc tangent of x in radians.", nil, ov(BindHost, "wb.math_atan", tD, x)),
		fn("Exp", "math", "Returns e raised to the power x.", nil, ov(BindHost, "wb.math_exp", tD, x)),
		fn("Log", "math", "Returns the natural logarithm of x; x <= 0 raises error 5.", nil,
			withStmt(ov(BindRtlib, "rt_log", tD, x))),
		fn("Rnd", "math", "Returns a pseudo-random number in [0, 1); Rnd(x) reseeds, repeats or draws.", nil,
			ov(BindRtlib, "rt_rnd", tD),
			ov(BindRtlib, "rt_rnd_arg", tD, x)),
		sub("Randomize", "math", "Seeds the random generator from Timer, or with seed.", nil,
			ov(BindRtlib, "rt_randomize_timer", tV),
			ov(BindRtlib, "rt_rnd_seed", tV, arg("seed", tD))),
		fn("Min", "math", "Returns the smaller of a and b.", nil, pair("min")...),
		fn("Max", "math", "Returns the larger of a and b.", nil, pair("max")...),
	}
}
