package rtlib

// QB string helpers (P4b section 7.5).

func init() {
	register("rt_str_fix", "si>s", buildStrFix)
}

// buildStrFix is every store into a STRING * n location: the first n units of
// s, padded with spaces to exactly n (CR-B7).
func buildStrFix(g *fn) {
	s, n := g.p(0), g.p(1)
	r := g.snew(n, g.i32(32))
	g.scopy(r, g.i32(0), s, g.i32(0), g.min(g.slen(s), n))
	g.ret(r)
}
