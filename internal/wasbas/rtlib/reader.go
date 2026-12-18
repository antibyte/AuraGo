package rtlib

import "aurago/internal/wasbas/ir"

// The blob reader for thread messages (plan C2): values packed into a String of UTF-16 units, read
// back in the order the string builder wrote them (rt_sb_add_i32, rt_sb_add_i64, length-prefixed str).
func init() {
	register("rt_rd_new", "si>r", buildRDNew)
	register("rt_rd_i32", "r>i", buildRDI32)
	register("rt_rd_i64", "r>l", buildRDI64)
	register("rt_rd_str", "r>s", buildRDStr)
	register("rt_rd_pos", "r>i", buildRDPos)
}

// RDType returns the reader struct "$rd" = {buf: ref $str, pos: i32}, creating it on first use.
func RDType(m *ir.Module) *ir.HeapType {
	return m.StructType("rd", []ir.Field{{Name: "buf", Type: ir.Ref(m.StrType())}, {Name: "pos", Type: ir.I32}})
}

// Field indexes of $rd.
const (
	rdBuf = 0
	rdPos = 1
)

func (g *fn) rdGet(r *ir.Value, k int64, t ir.Type) *ir.Value {
	x := g.heapOp(ir.OpStructGet, t, RDType(g.m), r)
	x.AuxInt = k
	return x
}

func (g *fn) rdSet(r *ir.Value, k int64, v *ir.Value) {
	g.heapOp(ir.OpStructSet, ir.Void, RDType(g.m), r, v).AuxInt = k
}

// rdTake checks that n more units are readable (raising 5 otherwise) and returns the buffer and
// the position; the position moves past the n units.
func (g *fn) rdTake(r, n *ir.Value) (*ir.Value, *ir.Value) {
	buf := g.rdGet(r, rdBuf, g.strT())
	pos := g.rdGet(r, rdPos, ir.I32)
	g.raiseIf(g.cmp(ir.OpGt, n, g.sub(g.slen(buf), pos)), 5, g.i32(-1))
	g.rdSet(r, rdPos, g.add(pos, n))
	return buf, pos
}

// buildRDNew: rt_rd_new(s, pos) reads s from the 0-based unit index pos; a position outside
// [0, len(s)] raises 5.
func buildRDNew(g *fn) {
	s, pos := g.p(0), g.p(1)
	bad := g.bin(ir.OpOr, g.cmp(ir.OpLt, pos, g.i32(0)), g.cmp(ir.OpGt, pos, g.slen(s)))
	g.raiseIf(bad, 5, g.i32(-1))
	h := RDType(g.m)
	g.ret(g.heapOp(ir.OpStructNew, ir.Ref(h), h, s, pos))
}

// rdUnit reads the unit at off as an unsigned value of type i32.
func (g *fn) rdUnit(buf, off *ir.Value) *ir.Value {
	return g.bin(ir.OpAnd, g.sget(buf, off), g.i32(0xFFFF))
}

// readI32 reads 2 units, low first, and moves the position.
func (g *fn) readI32(r *ir.Value) *ir.Value {
	buf, pos := g.rdTake(r, g.i32(2))
	lo := g.rdUnit(buf, pos)
	hi := g.rdUnit(buf, g.add(pos, g.i32(1)))
	return g.bin(ir.OpOr, lo, g.bin(ir.OpShl, hi, g.i32(16)))
}

func buildRDI32(g *fn) { g.ret(g.readI32(g.p(0))) }

// buildRDI64 reads 4 units, low first.
func buildRDI64(g *fn) {
	buf, pos := g.rdTake(g.p(0), g.i32(4))
	var acc *ir.Value
	for k := int64(0); k < 4; k++ {
		u := g.v(ir.OpExtendU, ir.I64, g.rdUnit(buf, g.add(pos, g.i32(k))))
		if k > 0 {
			u = g.bin(ir.OpShl, u, g.i64(16*k))
		}
		if acc == nil {
			acc = u
		} else {
			acc = g.bin(ir.OpOr, acc, u)
		}
	}
	g.ret(acc)
}

// buildRDStr reads an i32 length and that many units; a negative or too large length raises 5.
func buildRDStr(g *fn) {
	r := g.p(0)
	n := g.readI32(r)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, g.i32(-1))
	buf, pos := g.rdTake(r, n)
	g.ret(g.substr(buf, pos, n))
}

func buildRDPos(g *fn) { g.ret(g.rdGet(g.p(0), rdPos, ir.I32)) }
