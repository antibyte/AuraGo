package rtlib

import "aurago/internal/wasbas/ir"

// QB's CHR$ and ASC use code page 437 (P4b-18): codes 0-127 are ASCII and
// codes 128-255 are the characters of cp437High. prelude/qb.bas keeps the same
// table as hex text for STRING$(n, code); qb_chr_asc checks that they agree.

func init() {
	register("rt_qb_chr", "ii>s", buildQBChr)
	register("rt_qb_asc", "si>i", buildQBAsc)
}

// cp437High holds the Unicode characters of codes 128 to 255, all in the BMP.
var cp437High = [128]rune{
	0x00C7, 0x00FC, 0x00E9, 0x00E2, 0x00E4, 0x00E0, 0x00E5, 0x00E7, 0x00EA, 0x00EB, 0x00E8, 0x00EF, 0x00EE, 0x00EC, 0x00C4, 0x00C5,
	0x00C9, 0x00E6, 0x00C6, 0x00F4, 0x00F6, 0x00F2, 0x00FB, 0x00F9, 0x00FF, 0x00D6, 0x00DC, 0x00A2, 0x00A3, 0x00A5, 0x20A7, 0x0192,
	0x00E1, 0x00ED, 0x00F3, 0x00FA, 0x00F1, 0x00D1, 0x00AA, 0x00BA, 0x00BF, 0x2310, 0x00AC, 0x00BD, 0x00BC, 0x00A1, 0x00AB, 0x00BB,
	0x2591, 0x2592, 0x2593, 0x2502, 0x2524, 0x2561, 0x2562, 0x2556, 0x2555, 0x2563, 0x2551, 0x2557, 0x255D, 0x255C, 0x255B, 0x2510,
	0x2514, 0x2534, 0x252C, 0x251C, 0x2500, 0x253C, 0x255E, 0x255F, 0x255A, 0x2554, 0x2569, 0x2566, 0x2560, 0x2550, 0x256C, 0x2567,
	0x2568, 0x2564, 0x2565, 0x2559, 0x2558, 0x2552, 0x2553, 0x256B, 0x256A, 0x2518, 0x250C, 0x2588, 0x2584, 0x258C, 0x2590, 0x2580,
	0x03B1, 0x00DF, 0x0393, 0x03C0, 0x03A3, 0x03C3, 0x00B5, 0x03C4, 0x03A6, 0x0398, 0x03A9, 0x03B4, 0x221E, 0x03C6, 0x03B5, 0x2229,
	0x2261, 0x00B1, 0x2265, 0x2264, 0x2320, 0x2321, 0x00F7, 0x2248, 0x00B0, 0x2219, 0x00B7, 0x221A, 0x207F, 0x00B2, 0x25A0, 0x00A0,
}

// cp437Table is a string constant of the 128 characters, one UTF-16 unit each.
func (g *fn) cp437Table() *ir.Value { return g.cstr(string(cp437High[:])) }

// buildQBChr is CHR$(n): n outside 0-255 raises 5.
func buildQBChr(g *fn) {
	n, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpGtU, n, g.i32(255)), 5, stmt)
	hi := g.sget(g.cp437Table(), g.sub(g.max(n, g.i32(128)), g.i32(128)))
	g.ret(g.snew(g.i32(1), g.sel(g.cmp(ir.OpLt, n, g.i32(128)), n, hi)))
}

// buildQBAsc is ASC(s): "" raises 5. It returns the code page 437 code of the
// first character, or its UTF-16 unit when code page 437 has no such character.
func buildQBAsc(g *fn) {
	s, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.slen(s), g.i32(0)), 5, stmt)
	u := g.sget(s, g.i32(0))
	t := g.cp437Table()
	end := g.i32(128)
	i := g.while(vals{g.i32(0)},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], end), g.cmp(ir.OpNe, g.sget(t, g.min(v[0], g.i32(127))), u))
		},
		func(v vals) vals { return vals{g.add(v[0], g.i32(1))} })[0]
	keep := g.bin(ir.OpOr, g.cmp(ir.OpLt, u, end), g.cmp(ir.OpEq, i, end))
	g.ret(g.sel(keep, u, g.add(i, end)))
}
