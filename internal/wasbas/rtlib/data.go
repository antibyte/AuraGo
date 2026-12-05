package rtlib

import "aurago/internal/wasbas/ir"

// DataGlobals returns the DATA table globals, creating them on first use.
// kind: 0 = number, 1 = string; str holds string values and the source text of numbers.
// lower initializes kind, num and str in $main's entry.
func DataGlobals(m *ir.Module) (kind, num, str, pos *ir.Global) {
	kind = global(m, "$rt_data_kind", ir.Ref(m.DataType(ir.I32)))
	num = global(m, "$rt_data_num", ir.Ref(m.DataType(ir.F64)))
	str = global(m, "$rt_data_str", ir.Ref(m.DataType(ir.Ref(m.StrType()))))
	pos = global(m, "$rt_data_pos", ir.I32)
	return kind, num, str, pos
}

func init() {
	register("rt_read_num", "i>d", buildReadNum)
	register("rt_read_str", "i>s", buildReadStr)
	register("rt_restore", "i>", func(g *fn) {
		_, _, _, pos := DataGlobals(g.m)
		g.gset(pos, g.p(0))
		g.ret()
	})
}

// buildReadNum raises 4 past the end and 13 for a string item (P0-20).
func buildReadNum(g *fn) {
	stmt := g.p(0)
	kind, num, _, pos := DataGlobals(g.m)
	kh := kind.Type.Heap
	kinds := g.gget(kind)
	p := g.gget(pos)
	g.raiseIf(g.cmp(ir.OpGe, p, g.heapOp(ir.OpDataLen, ir.I32, kh, kinds)), 4, stmt)
	g.raiseIf(g.cmp(ir.OpNe, g.heapOp(ir.OpDataGet, ir.I32, kh, kinds, p), g.i32(0)), 13, stmt)
	v := g.heapOp(ir.OpDataGet, ir.F64, num.Type.Heap, g.gget(num), p)
	g.gset(pos, g.add(p, g.i32(1)))
	g.ret(v)
}

// buildReadStr raises 4 past the end; numbers read as their source text.
func buildReadStr(g *fn) {
	stmt := g.p(0)
	kind, _, str, pos := DataGlobals(g.m)
	p := g.gget(pos)
	g.raiseIf(g.cmp(ir.OpGe, p, g.heapOp(ir.OpDataLen, ir.I32, kind.Type.Heap, g.gget(kind))), 4, stmt)
	v := g.heapOp(ir.OpDataGet, g.strT(), str.Type.Heap, g.gget(str), p)
	g.gset(pos, g.add(p, g.i32(1)))
	g.ret(v)
}
