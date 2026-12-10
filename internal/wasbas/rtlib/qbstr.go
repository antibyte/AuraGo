package rtlib

import "aurago/internal/wasbas/ir"

// QB string helpers (P4b section 7.5).

func init() {
	register("rt_str_fix", "si>s", buildStrFix)
	register("rt_str_mid_set", "siisi>s", buildStrMidSet)
}

// buildStrFix is every store into a STRING * n location: the first n units of
// s, padded with spaces to exactly n (CR-B7).
func buildStrFix(g *fn) {
	s, n := g.p(0), g.p(1)
	r := g.snew(n, g.i32(32))
	g.scopy(r, g.i32(0), s, g.i32(0), g.min(g.slen(s), n))
	g.ret(r)
}

// buildStrMidSet is MID$(s, start, n) = v: a copy of s whose units from start
// on are replaced by the first min(n, LEN(v), LEN(s) - start + 1) units of v,
// so the length never changes. start outside 1..LEN(s) or n < 0 raises 5;
// lowering passes MaxLen for an omitted n.
func buildStrMidSet(g *fn) {
	s, start, n, v, stmt := g.p(0), g.p(1), g.p(2), g.p(3), g.p(4)
	l := g.slen(s)
	off := g.sub(start, g.i32(1))
	g.raiseIf(g.cmp(ir.OpGeU, off, l), 5, stmt)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	k := g.min(g.min(g.slen(v), g.sub(l, off)), n)
	r := g.snew(l, g.i32(0))
	g.scopy(r, g.i32(0), s, g.i32(0), l)
	g.scopy(r, off, v, g.i32(0), k)
	g.ret(r)
}
