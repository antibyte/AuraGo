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
	same := g.f.NewBlock()
	byLen := g.f.NewBlock()
	sameLen := g.f.NewBlock()
	diff := g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpRefEq, a, b), ir.Edge{To: same}, ir.Edge{To: byLen})
	g.b = same
	g.ret(g.i32(1))

	g.b = byLen
	la, lb := g.slen(a), g.slen(b)
	g.b.SetIf(g.cmp(ir.OpNe, la, lb), ir.Edge{To: diff}, ir.Edge{To: sameLen})
	g.b = diff
	g.ret(g.i32(0))

	g.b = sameLen
	head, body, hit, retOne, retZero := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	i := head.AddParam(ir.I32)
	g.b.SetJump(head, g.i32(0))

	g.b = head
	g.b.SetIf(g.cmp(ir.OpLt, i, la), ir.Edge{To: body}, ir.Edge{To: retOne})
	g.b = retOne
	g.ret(g.i32(1))

	g.b = body
	g.b.SetIf(g.cmp(ir.OpNe, g.sget(a, i), g.sget(b, i)), ir.Edge{To: retZero}, ir.Edge{To: hit})
	g.b = retZero
	g.ret(g.i32(0))

	g.b = hit
	g.b.SetJump(head, g.add(i, g.i32(1)))
}

func buildCmp(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	n := g.min(la, lb)
	head, body, next, retDiff, retLen := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	i := head.AddParam(ir.I32)
	g.b.SetJump(head, g.i32(0))

	g.b = head
	g.b.SetIf(g.cmp(ir.OpLt, i, n), ir.Edge{To: body}, ir.Edge{To: retLen})
	g.b = retLen
	g.ret(g.sign(la, lb))

	g.b = body
	ua, ub := g.sget(a, i), g.sget(b, i)
	g.b.SetIf(g.cmp(ir.OpNe, ua, ub), ir.Edge{To: retDiff}, ir.Edge{To: next})
	g.b = retDiff
	g.ret(g.sel(g.cmp(ir.OpLt, ua, ub), g.i32(-1), g.i32(1)))

	g.b = next
	g.b.SetJump(head, g.add(i, g.i32(1)))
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

// emitScanChar scans s[start-1 .. ls-1] for unit with a 4x unrolled loop and early return.
func emitScanChar(g *fn, start, s, ls, unit *ir.Value) {
	one, two, three, four := g.i32(1), g.i32(2), g.i32(3), g.i32(4)
	limit := g.sub(ls, four)
	uhead := g.f.NewBlock()
	thead := g.f.NewBlock()
	i := uhead.AddParam(ir.I32)
	ti := thead.AddParam(ir.I32)
	g.b.SetJump(uhead, g.sub(start, one))

	g.b = uhead
	body := g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpLe, i, limit), ir.Edge{To: body}, ir.Edge{To: thead, Args: vals{i}})
	g.b = body
	for k := 0; k < 4; k++ {
		idx := i
		if k > 0 {
			idx = g.add(i, g.i32(int64(k)))
		}
		hit, miss := g.f.NewBlock(), g.f.NewBlock()
		g.b.SetIf(g.cmp(ir.OpEq, g.sget(s, idx), unit), ir.Edge{To: hit}, ir.Edge{To: miss})
		g.b = hit
		retOff := one
		switch k {
		case 1:
			retOff = two
		case 2:
			retOff = three
		case 3:
			retOff = four
		}
		g.ret(g.add(i, retOff))
		g.b = miss
	}
	g.b.SetJump(uhead, g.add(i, four))

	g.b = thead
	tbody, retZero := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpLt, ti, ls), ir.Edge{To: tbody}, ir.Edge{To: retZero})
	g.b = retZero
	g.ret(g.i32(0))

	g.b = tbody
	thit, tmiss := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpEq, g.sget(s, ti), unit), ir.Edge{To: thit}, ir.Edge{To: tmiss})
	g.b = thit
	g.ret(g.add(ti, one))
	g.b = tmiss
	g.b.SetJump(thead, g.add(ti, one))
}

// buildInstrAt: (start >= 1, s, find) -> 1-based position or 0.
// start > len(s) gives 0; an empty find gives start.
func buildInstrAt(g *fn) {
	start, s, find := g.p(0), g.p(1), g.p(2)
	ls, lf := g.slen(s), g.slen(find)
	zero, one, three, four := g.i32(0), g.i32(1), g.i32(3), g.i32(4)

	retZero := g.f.NewBlock()
	inRange := g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpGt, start, ls), ir.Edge{To: retZero}, ir.Edge{To: inRange})
	g.b = retZero
	g.ret(zero)

	g.b = inRange
	empty, nonEmpty := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpEq, lf, zero), ir.Edge{To: empty}, ir.Edge{To: nonEmpty})
	g.b = empty
	g.ret(start)

	g.b = nonEmpty
	single, multi := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpEq, lf, one), ir.Edge{To: single}, ir.Edge{To: multi})
	g.b = single
	emitScanChar(g, start, s, ls, g.sget(find, zero))

	g.b = multi
	last := g.sub(ls, lf)
	i0 := g.sub(start, one)
	noFit, hasFit := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpGt, i0, last), ir.Edge{To: noFit}, ir.Edge{To: hasFit})
	g.b = noFit
	g.ret(zero)

	g.b = hasFit
	tail := g.sub(lf, one)
	lastU := g.sget(find, tail)
	prevU := g.sget(find, g.sub(tail, one))
	firstU := g.sget(find, zero)
	secondU := g.sget(find, one)
	// Pick an anchor unit distinct from its immediate neighbor to reduce false positives on runs.
	useFirst := g.bin(ir.OpAnd, g.cmp(ir.OpEq, lastU, prevU), g.cmp(ir.OpNe, firstU, secondU))
	anchorOff := g.sel(useFirst, zero, tail)
	anchorUnit := g.sel(useFirst, firstU, lastU)
	base := g.add(i0, anchorOff)
	limit := g.add(last, anchorOff)
	ulimit := g.sub(limit, three)

	uhead := g.f.NewBlock()
	thead := g.f.NewBlock()
	verify := g.f.NewBlock()
	ui := uhead.AddParam(ir.I32)
	ti := thead.AddParam(ir.I32)
	vpos := verify.AddParam(ir.I32)
	g.b.SetJump(uhead, base)

	g.b = uhead
	ubody := g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpLe, ui, ulimit), ir.Edge{To: ubody}, ir.Edge{To: thead, Args: vals{ui}})
	g.b = ubody
	for k := 0; k < 4; k++ {
		idx := ui
		if k > 0 {
			idx = g.add(ui, g.i32(int64(k)))
		}
		miss := g.f.NewBlock()
		g.b.SetIf(g.cmp(ir.OpEq, g.sget(s, idx), anchorUnit), ir.Edge{To: verify, Args: vals{idx}}, ir.Edge{To: miss})
		g.b = miss
	}
	g.b.SetJump(uhead, g.add(ui, four))

	g.b = thead
	tbody, tdone := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpLe, ti, limit), ir.Edge{To: tbody}, ir.Edge{To: tdone})
	g.b = tdone
	g.ret(zero)

	g.b = tbody
	tmiss := g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpEq, g.sget(s, ti), anchorUnit), ir.Edge{To: verify, Args: vals{ti}}, ir.Edge{To: tmiss})
	g.b = tmiss
	g.b.SetJump(thead, g.add(ti, one))

	g.b = verify
	cand := g.sub(vpos, anchorOff)
	otherOff := g.sel(useFirst, tail, zero)
	otherUnit := g.sel(useFirst, lastU, firstU)
	vstart, vhead, vbody, vhit, vnext := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	j := vhead.AddParam(ir.I32)
	// Reject quickly on the opposite endpoint before scanning the middle.
	g.b.SetIf(g.cmp(ir.OpEq, g.sget(s, g.add(cand, otherOff)), otherUnit), ir.Edge{To: vstart}, ir.Edge{To: uhead, Args: vals{g.add(vpos, one)}})

	g.b = vstart
	g.b.SetJump(vhead, zero)

	g.b = vhead
	g.b.SetIf(g.cmp(ir.OpLt, j, lf), ir.Edge{To: vbody}, ir.Edge{To: vhit})
	g.b = vhit
	g.ret(g.add(cand, one))

	g.b = vbody
	g.b.SetIf(g.cmp(ir.OpEq, g.sget(s, g.add(cand, j)), g.sget(find, j)), ir.Edge{To: vnext}, ir.Edge{To: uhead, Args: vals{g.add(vpos, one)}})
	g.b = vnext
	g.b.SetJump(vhead, g.add(j, one))
}

func buildInstrChar(g *fn) {
	start, s, unit := g.p(0), g.p(1), g.p(2)
	ls := g.slen(s)
	retZero, scan := g.f.NewBlock(), g.f.NewBlock()
	g.b.SetIf(g.cmp(ir.OpGt, start, ls), ir.Edge{To: retZero}, ir.Edge{To: scan})
	g.b = retZero
	g.ret(g.i32(0))

	g.b = scan
	emitScanChar(g, start, s, ls, unit)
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
