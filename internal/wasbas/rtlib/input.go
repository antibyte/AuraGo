package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_input_field", "si>s", buildInputField)
}

// buildInputField returns field index (0-based) of an Input line (P0-21):
// fields are comma separated; a quoted field runs to its closing quote and
// anything after it up to the next comma is ignored; unquoted fields are
// trimmed of spaces; a missing field is "".
func buildInputField(g *fn) {
	line, index := g.p(0), g.p(1)
	l := g.slen(line)
	zero, one := g.i32(0), g.i32(1)
	empty := g.cstr("")
	vs := g.while(vals{zero, zero, empty, zero},
		func(v vals) *ir.Value { return g.cmp(ir.OpEq, v[3], zero) },
		func(v vals) vals {
			p := g.scanFwd(line, v[0], l, 32, true)
			first := g.ifElse(g.cmp(ir.OpLt, p, l), []ir.Type{ir.I32},
				func() vals { return vals{g.sget(line, p)} },
				func() vals { return vals{g.i32(-1)} })[0]
			quoted := func() vals {
				start := g.add(p, one)
				e := g.scanFwd(line, start, l, 34, false)
				text := g.substr(line, start, g.sub(e, start))
				return vals{text, g.scanFwd(line, e, l, 44, false)}
			}
			plain := func() vals {
				c := g.scanFwd(line, p, l, 44, false)
				e := g.scanBack(line, p, c, 32)
				return vals{g.substr(line, p, g.sub(e, p)), c}
			}
			f := g.ifElse(g.cmp(ir.OpEq, first, g.i32(34)), []ir.Type{g.strT(), ir.I32}, quoted, plain)
			hit := g.cmp(ir.OpEq, v[1], index)
			atEnd := g.cmp(ir.OpGe, f[1], l)
			return vals{g.add(f[1], one), g.add(v[1], one), g.sel(hit, f[0], empty), g.bin(ir.OpOr, hit, atEnd)}
		})
	g.ret(vs[2])
}
