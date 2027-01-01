package rtlib

import "aurago/internal/wasbas/ir"

// The string builder behind the strbuild pass (P5 Part 0 section 7): "s = s + x" in a loop
// appends to a growing buffer instead of copying s on every iteration.
func init() {
	register("rt_sb_new", "s>b", buildSBNew)
	register("rt_sb_add", "bs>", buildSBAdd)
	register("rt_sb_str", "b>s", buildSBStr)
	register("rt_sb_add_slice", "bsiii>", buildSBAddSlice)
	register("rt_sb_add_chr", "bii>", buildSBAddChr)
	register("rt_sb_add_unit", "bi>", buildSBAddUnit)
	register("rt_sb_add_i32", "bi>", buildSBAddI32)
	register("rt_sb_add_i64", "bl>", buildSBAddI64)
	register("rt_sb_room", "bi>i", buildSBRoom)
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
	g.scopyTiny(cur[0], l, x, g.i32(0), lx)
	g.sbSet(b, sbLen, n)
	g.ret()
}

// scopyTiny copies n UTF-16 units inline when n <= 8 to avoid array.copy setup overhead.
func (g *fn) scopyTiny(dst, di, src, si, n *ir.Value) {
	g.ifElse(g.cmp(ir.OpLe, n, g.i32(8)), nil, func() vals {
		g.loop(g.i32(0), n, func(i *ir.Value) {
			g.sset(dst, g.add(di, i), g.sget(src, g.add(si, i)))
		})
		return nil
	}, func() vals {
		g.scopy(dst, di, src, si, n)
		return nil
	})
}

// buildSBStr: rt_sb_str(b) returns a new string of the first b.len units of the buffer.
func buildSBStr(g *fn) {
	b := g.p(0)
	l := g.sbGet(b, sbLen, ir.I32)
	r := g.snew(l, g.i32(0))
	g.scopy(r, g.i32(0), g.sbGet(b, sbBuf, g.strT()), g.i32(0), l)
	g.ret(r)
}

// buildSBAddSlice: rt_sb_add_slice(b, s, start, n, stmt) appends Mid$(s, start, n) without
// building the slice (P5b Part 0 section 17.8). It raises what rt_str_mid3 followed by rt_sb_add
// raises, in the same order: 5 at stmt for start < 1, 5 at stmt for n < 0, then 7 when the total
// passes MaxLen. The source range is that of slice; growth and copy are those of buildSBAdd.
func buildSBAddSlice(g *fn) {
	b, s, start, n, stmt := g.p(0), g.p(1), g.p(2), g.p(3), g.p(4)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	off, lx := g.sliceRange(start, n, g.slen(s))
	l := g.sbGet(b, sbLen, ir.I32)
	total := g.add(l, lx)
	g.raiseIf(g.cmp(ir.OpGt, total, g.i32(MaxLen)), 7, g.i32(-1))
	buf := g.sbGet(b, sbBuf, g.strT())
	room := g.slen(buf)
	cur := g.ifElse(g.cmp(ir.OpGt, total, room), []ir.Type{g.strT()}, func() vals {
		grown := g.snew(g.min(g.max(g.mul(room, g.i32(2)), total), g.i32(MaxLen)), g.i32(0))
		g.scopy(grown, g.i32(0), buf, g.i32(0), l)
		g.sbSet(b, sbBuf, grown)
		return vals{grown}
	}, func() vals { return vals{buf} })
	g.scopyTiny(cur[0], l, s, off, lx)
	g.sbSet(b, sbLen, total)
	g.ret()
}

// sbReserve makes room for n more units in the builder b and returns the buffer and the old
// length. A total above MaxLen raises 7 like buildSBAdd; growth is that of buildSBAdd.
func (g *fn) sbReserve(b *ir.Value, n int64) (*ir.Value, *ir.Value) {
	l := g.sbGet(b, sbLen, ir.I32)
	total := g.add(l, g.i32(n))
	g.raiseIf(g.cmp(ir.OpGt, total, g.i32(MaxLen)), 7, g.i32(-1))
	buf := g.sbGet(b, sbBuf, g.strT())
	room := g.slen(buf)
	cur := g.ifElse(g.cmp(ir.OpGt, total, room), []ir.Type{g.strT()}, func() vals {
		grown := g.snew(g.min(g.max(g.mul(room, g.i32(2)), total), g.i32(MaxLen)), g.i32(0))
		g.scopy(grown, g.i32(0), buf, g.i32(0), l)
		g.sbSet(b, sbBuf, grown)
		return vals{grown}
	}, func() vals { return vals{buf} })
	g.sbSet(b, sbLen, total)
	return cur[0], l
}

// Check Chr$ before reserving space so an invalid code still raises error 5
// at the original statement, even when the builder is full.
func buildSBAddChr(g *fn) {
	b, code, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpGtU, code, g.i32(65535)), 5, stmt)
	buf, i := g.sbReserve(b, 1)
	g.sset(buf, i, code)
	g.ret()
}

// buildSBAddUnit appends one already-valid UTF-16 code unit (e.g. a one-character literal).
func buildSBAddUnit(g *fn) {
	b, code := g.p(0), g.p(1)
	buf, i := g.sbReserve(b, 1)
	g.sset(buf, i, code)
	g.ret()
}

// buildSBAddI32: rt_sb_add_i32(b, x) appends x as 2 units, low 16 bits first (blob layout, plan C2).
func buildSBAddI32(g *fn) {
	b, x := g.p(0), g.p(1)
	cur, l := g.sbReserve(b, 2)
	mask := g.i32(0xFFFF)
	g.sset(cur, l, g.bin(ir.OpAnd, x, mask))
	g.sset(cur, g.add(l, g.i32(1)), g.bin(ir.OpAnd, g.bin(ir.OpShrU, x, g.i32(16)), mask))
	g.ret()
}

// buildSBAddI64: rt_sb_add_i64(b, x) appends x as 4 units, low 16 bits first.
func buildSBAddI64(g *fn) {
	b, x := g.p(0), g.p(1)
	cur, l := g.sbReserve(b, 4)
	mask := g.i32(0xFFFF)
	for k := int64(0); k < 4; k++ {
		u := g.wrap(g.bin(ir.OpShrU, x, g.i64(16*k)))
		g.sset(cur, g.add(l, g.i32(k)), g.bin(ir.OpAnd, u, mask))
	}
	g.ret()
}

// buildSBRoom: rt_sb_room(b, n) is 1 when 0 <= n and n more units fit within MaxLen, else 0.
func buildSBRoom(g *fn) {
	b, n := g.p(0), g.p(1)
	free := g.sub(g.i32(MaxLen), g.sbGet(b, sbLen, ir.I32))
	ok := g.bin(ir.OpAnd, g.cmp(ir.OpGe, n, g.i32(0)), g.cmp(ir.OpLe, n, free))
	g.ret(ok)
}
