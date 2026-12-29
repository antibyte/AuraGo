package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_str_concat", "ss>s", buildConcat)
	register("rt_str_eq", "ss>i", buildEq)
	register("rt_str_cmp", "ss>i", buildCmp)
	register("rt_str_mid2", "sii>s", buildMid2)
	register("rt_str_mid3", "siii>s", buildMid3)
	register("rt_str_left", "sii>s", buildLeft)
	register("rt_str_right", "sii>s", buildRight)
	register("rt_str_instr_at", "iss>i", buildInstrAt)
	register("rt_str_instr_char", "isi>i", buildInstrChar)
	register("rt_str_instr2", "ss>i", buildInstr2)
	register("rt_str_instr3", "issi>i", buildInstr3)
	register("rt_str_ucase", "s>s", func(g *fn) { buildCase(g, 'a', 'z', 0xE0, 0xFE, 0xF7, -32) })
	register("rt_str_lcase", "s>s", func(g *fn) { buildCase(g, 'A', 'Z', 0xC0, 0xDE, 0xD7, 32) })
	register("rt_str_trim", "s>s", func(g *fn) { buildTrim(g, true, true) })
	register("rt_str_ltrim", "s>s", func(g *fn) { buildTrim(g, true, false) })
	register("rt_str_rtrim", "s>s", func(g *fn) { buildTrim(g, false, true) })
	register("rt_str_chr", "ii>s", buildChr)
	register("rt_str_asc", "si>i", buildAsc)
	register("rt_str_code_at", "sii>i", buildCodeAt)
	register("rt_str_code_or", "sii>i", buildCodeOr)
	register("rt_str_string_n", "iii>s", buildStringN)
	register("rt_str_string_s", "isi>s", buildStringS)
	register("rt_str_space", "ii>s", buildSpace)
	register("rt_str_replace", "sss>s", buildReplace)
}

func buildConcat(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	n := g.add(la, lb)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, g.i32(-1))
	r := g.snew(n, g.i32(0))
	g.scopy(r, g.i32(0), a, g.i32(0), la)
	g.scopy(r, la, b, g.i32(0), lb)
	g.ret(r)
}

func buildEq(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	sameLen := func() vals {
		vs := g.while(vals{g.i32(0), g.i32(1)},
			func(v vals) *ir.Value { return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], la), v[1]) },
			func(v vals) vals {
				e := g.cmp(ir.OpEq, g.sget(a, v[0]), g.sget(b, v[0]))
				return vals{g.add(v[0], g.i32(1)), e}
			})
		return vals{vs[1]}
	}
	byLen := func() vals {
		return g.ifElse(g.cmp(ir.OpNe, la, lb), []ir.Type{ir.I32}, func() vals { return vals{g.i32(0)} }, sameLen)
	}
	r := g.ifElse(g.cmp(ir.OpRefEq, a, b), []ir.Type{ir.I32}, func() vals { return vals{g.i32(1)} }, byLen)
	g.ret(r[0])
}

func buildCmp(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	n := g.min(la, lb)
	zero := g.i32(0)
	vs := g.while(vals{zero, zero},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], n), g.cmp(ir.OpEq, v[1], zero))
		},
		func(v vals) vals {
			d := g.sign(g.sget(a, v[0]), g.sget(b, v[0]))
			return vals{g.add(v[0], g.i32(1)), d}
		})
	byLen := g.sign(la, lb)
	g.ret(g.sel(g.cmp(ir.OpNe, vs[1], zero), vs[1], byLen))
}

// slice returns the substring of s that starts at the 1-based position start
// (>= 1) and has at most n units; l is len(s). Out-of-range parts give "".
func (g *fn) slice(s, start, n, l *ir.Value) *ir.Value {
	off, cnt := g.sliceRange(start, n, l)
	return g.substr(s, off, cnt)
}

// sliceRange returns the 0-based offset and the unit count of that substring, both 0
// when it is empty. rt_sb_add_slice copies the same range (P5b Part 0 section 17.8).
func (g *fn) sliceRange(start, n, l *ir.Value) (off, cnt *ir.Value) {
	avail := g.add(g.sub(l, start), g.i32(1))
	cnt = g.max(g.min(n, avail), g.i32(0))
	off = g.sel(g.cmp(ir.OpEq, cnt, g.i32(0)), g.i32(0), g.sub(start, g.i32(1)))
	return off, cnt
}

func buildMid2(g *fn) {
	s, start, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	l := g.slen(s)
	g.ret(g.slice(s, start, l, l))
}

func buildMid3(g *fn) {
	s, start, n, stmt := g.p(0), g.p(1), g.p(2), g.p(3)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.ret(g.slice(s, start, n, g.slen(s)))
}

func buildLeft(g *fn) {
	s, n, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	cnt := g.min(n, g.slen(s))
	g.ret(g.substr(s, g.i32(0), cnt))
}

func buildRight(g *fn) {
	s, n, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	l := g.slen(s)
	cnt := g.min(n, l)
	g.ret(g.substr(s, g.sub(l, cnt), cnt))
}

// buildInstrAt: (start >= 1, s, find) -> 1-based position or 0.
// start > len(s) gives 0; an empty find gives start.
func buildInstrAt(g *fn) {
	start, s, find := g.p(0), g.p(1), g.p(2)
	ls, lf := g.slen(s), g.slen(find)
	zero, one := g.i32(0), g.i32(1)
	search := func() vals {
		last := g.sub(ls, lf)
		// lf >= 2. Reject a candidate by its endpoints before entering the
		// inner loop. This also handles long runs with a common prefix.
		tail := g.sub(lf, one)
		firstUnit, lastUnit := g.sget(find, zero), g.sget(find, tail)
		vs := g.while(vals{g.sub(start, one), zero},
			func(v vals) *ir.Value {
				return g.bin(ir.OpAnd, g.cmp(ir.OpEq, v[1], zero), g.cmp(ir.OpLe, v[0], last))
			},
			func(v vals) vals {
				i := v[0]
				first := g.cmp(ir.OpEq, g.sget(s, i), firstUnit)
				end := g.cmp(ir.OpEq, g.sget(s, g.add(i, tail)), lastUnit)
				match := g.ifElse(g.bin(ir.OpAnd, first, end), []ir.Type{ir.I32}, func() vals {
					m := g.while(vals{one, one},
						func(w vals) *ir.Value { return g.bin(ir.OpAnd, w[1], g.cmp(ir.OpLt, w[0], tail)) },
						func(w vals) vals {
							e := g.cmp(ir.OpEq, g.sget(s, g.add(i, w[0])), g.sget(find, w[0]))
							return vals{g.add(w[0], one), e}
						})
					return vals{m[1]}
				}, func() vals { return vals{zero} })
				return vals{g.add(i, one), match[0]}
			})
		return vals{g.sel(vs[1], vs[0], zero)}
	}
	single := func() vals {
		unit := g.sget(find, zero)
		vs := g.while(vals{g.sub(start, one), zero},
			func(v vals) *ir.Value {
				return g.bin(ir.OpAnd, g.cmp(ir.OpEq, v[1], zero), g.cmp(ir.OpLt, v[0], ls))
			},
			func(v vals) vals {
				return vals{g.add(v[0], one), g.cmp(ir.OpEq, g.sget(s, v[0]), unit)}
			})
		return vals{g.sel(vs[1], vs[0], zero)}
	}
	inRange := func() vals {
		return g.ifElse(g.cmp(ir.OpEq, lf, zero), []ir.Type{ir.I32}, func() vals { return vals{start} }, func() vals {
			return g.ifElse(g.cmp(ir.OpEq, lf, one), []ir.Type{ir.I32}, single, search)
		})
	}
	r := g.ifElse(g.cmp(ir.OpGt, start, ls), []ir.Type{ir.I32}, func() vals { return vals{zero} }, inRange)
	g.ret(r[0])
}

func buildInstrChar(g *fn) {
	start, s, unit := g.p(0), g.p(1), g.p(2)
	ls := g.slen(s)
	zero, one := g.i32(0), g.i32(1)
	r := g.ifElse(g.cmp(ir.OpGt, start, ls), []ir.Type{ir.I32},
		func() vals { return vals{zero} },
		func() vals {
			vs := g.while(vals{g.sub(start, one), zero},
				func(v vals) *ir.Value {
					return g.bin(ir.OpAnd, g.cmp(ir.OpEq, v[1], zero), g.cmp(ir.OpLt, v[0], ls))
				},
				func(v vals) vals {
					return vals{g.add(v[0], one), g.cmp(ir.OpEq, g.sget(s, v[0]), unit)}
				})
			return vals{g.sel(vs[1], vs[0], zero)}
		})
	g.ret(r[0])
}

func buildInstr2(g *fn) {
	g.ret(g.call("rt_str_instr_at", g.i32(1), g.p(0), g.p(1)))
}

func buildInstr3(g *fn) {
	start, s, find, stmt := g.p(0), g.p(1), g.p(2), g.p(3)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	g.ret(g.call("rt_str_instr_at", start, s, find))
}

// buildCase maps [lo1, hi1] and [lo2, hi2] without excl by adding delta (P0-12).
func buildCase(g *fn, lo1, hi1, lo2, hi2, excl, delta int64) {
	s := g.p(0)
	l := g.slen(s)
	r := g.snew(l, g.i32(0))
	g.loop(g.i32(0), l, func(i *ir.Value) {
		u := g.sget(s, i)
		in1 := g.bin(ir.OpAnd, g.cmp(ir.OpGe, u, g.i32(lo1)), g.cmp(ir.OpLe, u, g.i32(hi1)))
		in2 := g.bin(ir.OpAnd, g.bin(ir.OpAnd, g.cmp(ir.OpGe, u, g.i32(lo2)), g.cmp(ir.OpLe, u, g.i32(hi2))), g.cmp(ir.OpNe, u, g.i32(excl)))
		g.sset(r, i, g.sel(g.bin(ir.OpOr, in1, in2), g.add(u, g.i32(delta)), u))
	})
	g.ret(r)
}

func buildTrim(g *fn, left, right bool) {
	s := g.p(0)
	l := g.slen(s)
	a := g.i32(0)
	if left {
		a = g.scanFwd(s, a, l, 32, true)
	}
	e := l
	if right {
		e = g.scanBack(s, a, l, 32)
	}
	g.ret(g.substr(s, a, g.sub(e, a)))
}

func buildChr(g *fn) {
	code, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpGtU, code, g.i32(65535)), 5, stmt)
	g.ret(g.snew(g.i32(1), code))
}

func buildAsc(g *fn) {
	s, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.slen(s), g.i32(0)), 5, stmt)
	g.ret(g.sget(s, g.i32(0)))
}

// buildCodeAt: rt_str_code_at(s, k, stmt) is Asc(Mid$(s, k, 1)) without the one-unit string; the
// strbuild pass fuses the pair (P5b Part 0 section 17.8). It raises 5 at stmt for k < 1 (the
// start check of rt_str_mid3), then 5 at stmt for k > len(s) (rt_str_asc on the empty slice),
// and returns the code unit at the 1-based position k.
func buildCodeAt(g *fn) {
	s, k, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, k, g.i32(1)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, k, g.slen(s)), 5, stmt)
	g.ret(g.sget(s, g.sub(k, g.i32(1))))
}

// buildCodeOr: rt_str_code_or(s, k, stmt) stands for Mid$(s, k, 1) in a comparison: it raises 5 at
// stmt for k < 1 like rt_str_mid3, returns -1 where Mid$ gives "" (k > len(s)), and else the code
// unit at the 1-based position k. The strchar pass uses it.
func buildCodeOr(g *fn) {
	s, k, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, k, g.i32(1)), 5, stmt)
	r := g.ifElse(g.cmp(ir.OpGt, k, g.slen(s)), []ir.Type{ir.I32},
		func() vals { return vals{g.i32(-1)} },
		func() vals { return vals{g.sget(s, g.sub(k, g.i32(1)))} })
	g.ret(r[0])
}

func buildStringN(g *fn) {
	n, code, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGtU, code, g.i32(65535)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, stmt)
	g.ret(g.snew(n, code))
}

func buildStringS(g *fn) {
	n, s, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpEq, g.slen(s), g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, stmt)
	g.ret(g.snew(n, g.sget(s, g.i32(0))))
}

func buildSpace(g *fn) {
	n, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, stmt)
	g.ret(g.snew(n, g.i32(32)))
}

// buildReplace: case-sensitive, non-overlapping, left to right; empty find returns s (P0-13).
func buildReplace(g *fn) {
	s, find, repl := g.p(0), g.p(1), g.p(2)
	ls, lf, lr := g.slen(s), g.slen(find), g.slen(repl)
	zero, one := g.i32(0), g.i32(1)
	build := func() vals {
		cnt := g.while(vals{one, zero, zero},
			func(v vals) *ir.Value { return g.cmp(ir.OpEq, v[2], zero) },
			func(v vals) vals {
				p := g.call("rt_str_instr_at", v[0], s, find)
				found := g.cmp(ir.OpNe, p, zero)
				return vals{g.sel(found, g.add(p, lf), v[0]), g.add(v[1], found), g.cmp(ir.OpEq, found, zero)}
			})[1]
		total := g.add(g.ext(ls), g.mul(g.ext(cnt), g.ext(g.sub(lr, lf))))
		g.raiseIf(g.cmp(ir.OpGt, total, g.i64(MaxLen)), 7, g.i32(-1))
		out := g.snew(g.wrap(total), zero)
		g.while(vals{one, zero, zero},
			func(v vals) *ir.Value { return g.cmp(ir.OpEq, v[2], zero) },
			func(v vals) vals {
				start, at := v[0], v[1]
				p := g.call("rt_str_instr_at", start, s, find)
				hit := func() vals {
					n := g.sub(p, start)
					g.scopy(out, at, s, g.sub(start, one), n)
					at2 := g.add(at, n)
					g.scopy(out, at2, repl, zero, lr)
					return vals{g.add(p, lf), g.add(at2, lr), zero}
				}
				rest := func() vals {
					n := g.add(g.sub(ls, start), one)
					g.scopy(out, at, s, g.sub(start, one), n)
					return vals{start, g.add(at, n), one}
				}
				return g.ifElse(g.cmp(ir.OpNe, p, zero), []ir.Type{ir.I32, ir.I32, ir.I32}, hit, rest)
			})
		return vals{out}
	}
	r := g.ifElse(g.cmp(ir.OpEq, lf, zero), []ir.Type{g.strT()}, func() vals { return vals{s} }, build)
	g.ret(r[0])
}
