package rtlib

import "aurago/internal/wasbas/ir"

// The string builder behind the strbuild pass (P5 Part 0 section 7): "s = s + x" in a loop
// appends to a growing buffer instead of copying s on every iteration.
func init() {
	register("rt_sb_new", "s>b", buildSBNew)
	register("rt_sb_add", "bs>", buildSBAdd)
	register("rt_sb_str", "b>s", buildSBStr)
}

// SBType returns the string builder struct "$sb" = {buf: ref $str, len: i32}, creating it on first use.
func SBType(m *ir.Module) *ir.HeapType {
	return m.StructType("sb", []ir.Field{{Name: "buf", Type: ir.Ref(m.StrType())}, {Name: "len", Type: ir.I32}})
}

// Field indexes of $sb.
const (
	sbBuf = 0
	sbLen = 1
)

// sbGet reads field k, of type t, of the builder b.
func (g *fn) sbGet(b *ir.Value, k int64, t ir.Type) *ir.Value {
	x := g.heapOp(ir.OpStructGet, t, SBType(g.m), b)
	x.AuxInt = k
	return x
}

// sbSet writes v into field k of the builder b.
func (g *fn) sbSet(b *ir.Value, k int64, v *ir.Value) {
	g.heapOp(ir.OpStructSet, ir.Void, SBType(g.m), b, v).AuxInt = k
}

// buildSBNew: rt_sb_new(s0) copies s0 into a buffer of min(max(16, 2*len(s0)), MaxLen) units.
func buildSBNew(g *fn) {
	s0 := g.p(0)
	l := g.slen(s0)
	size := g.min(g.max(g.i32(16), g.mul(l, g.i32(2))), g.i32(MaxLen))
	buf := g.snew(size, g.i32(0))
	g.scopy(buf, g.i32(0), s0, g.i32(0), l)
	h := SBType(g.m)
	g.ret(g.heapOp(ir.OpStructNew, ir.Ref(h), h, buf, l))
}

// buildSBAdd: rt_sb_add(b, x) appends x. A total above MaxLen raises 7 with the condition and
// order of rt_str_concat (buildConcat). A buffer that is too short is first replaced by one of
// min(max(2*cap, n), MaxLen) units.
func buildSBAdd(g *fn) {
	b, x := g.p(0), g.p(1)
	l, lx := g.sbGet(b, sbLen, ir.I32), g.slen(x)
	n := g.add(l, lx)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, g.i32(-1))
	buf := g.sbGet(b, sbBuf, g.strT())
	room := g.slen(buf)
	cur := g.ifElse(g.cmp(ir.OpGt, n, room), []ir.Type{g.strT()}, func() vals {
		grown := g.snew(g.min(g.max(g.mul(room, g.i32(2)), n), g.i32(MaxLen)), g.i32(0))
		g.scopy(grown, g.i32(0), buf, g.i32(0), l)
		g.sbSet(b, sbBuf, grown)
		return vals{grown}
	}, func() vals { return vals{buf} })
	g.scopy(cur[0], l, x, g.i32(0), lx)
	g.sbSet(b, sbLen, n)
	g.ret()
}

// buildSBStr: rt_sb_str(b) returns a new string of the first b.len units of the buffer.
func buildSBStr(g *fn) {
	b := g.p(0)
	l := g.sbGet(b, sbLen, ir.I32)
	r := g.snew(l, g.i32(0))
	g.scopy(r, g.i32(0), g.sbGet(b, sbBuf, g.strT()), g.i32(0), l)
	g.ret(r)
}
