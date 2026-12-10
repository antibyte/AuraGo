package interp

import (
	"math"

	"aurago/internal/wasbas/ir"
)

// refOp compiles the P4a reference and test ops (Part 0 P4a §8.1). It reports false for any
// other op.
func (c *compiler) refOp(v *ir.Value) (instr, bool) {
	arg := func(i int) int32 { return c.reg[v.Args[i]].i }
	d := c.reg[v].i
	switch v.Op {
	case ir.OpRefCast:
		return instr{op: opRefCast, a: arg(0), d: d, lay: c.it.layoutOf(v.Heap)}, true
	case ir.OpRefEq:
		return instr{op: opRefEq, a: arg(0), b: arg(1), d: d}, true
	}
	chk, ok := ir.CheckOf(v.Op)
	if !ok {
		return instr{}, false
	}
	in := instr{op: opTest, a: arg(0), d: d, e: int32(v.AuxInt), imm: int64(testCheck(chk, v))}
	if len(v.Args) > 1 {
		in.b = arg(1)
	}
	return in, true
}

// testCheck selects the check opcode whose condition test op v computes; the overflow and f2i
// variants follow the operand width exactly like compiler.value does for the checks.
func testCheck(chk ir.Op, v *ir.Value) opcode {
	switch chk {
	case ir.OpCheckBounds:
		return opCheckBounds
	case ir.OpCheckNull:
		return opCheckNull
	case ir.OpCheckDivZero:
		return opCheckDivZero
	case ir.OpCheckF2I:
		if v.AuxInt == int64(ir.KI64) {
			return opCheckF2I64
		}
		return opCheckF2I32
	case ir.OpCheckNarrow:
		return opCheckNarrow
	}
	op := opCheckOvMin32
	switch ir.ArithKind(v.AuxInt) {
	case ir.ArithAdd:
		op = opCheckOvAdd32
	case ir.ArithSub:
		op = opCheckOvSub32
	case ir.ArithMul:
		op = opCheckOvMul32
	case ir.ArithDivS:
		op = opCheckOvDivS32
	}
	if v.Args[0].Type.Kind == ir.KI64 {
		op++
	}
	return op
}

// testHolds reports whether check opcode op would raise on the operands of in. The conditions
// mirror the check cases of run in exec.go.
func testHolds(op opcode, in *instr, I []int64, F []float64, R []any) bool {
	switch op {
	case opCheckBounds:
		return uint32(I[in.a]) >= uint32(I[in.b])
	case opCheckNull:
		return R[in.a] == nil
	case opCheckDivZero:
		return I[in.a] == 0
	case opCheckOvAdd32:
		return !fits32(I[in.a] + I[in.b])
	case opCheckOvAdd64:
		return addOv64(I[in.a], I[in.b])
	case opCheckOvSub32:
		return !fits32(I[in.a] - I[in.b])
	case opCheckOvSub64:
		return subOv64(I[in.a], I[in.b])
	case opCheckOvMul32:
		return !fits32(I[in.a] * I[in.b])
	case opCheckOvMul64:
		return mulOv64(I[in.a], I[in.b])
	case opCheckOvDivS32:
		return I[in.a] == math.MinInt32 && I[in.b] == -1
	case opCheckOvDivS64:
		return I[in.a] == math.MinInt64 && I[in.b] == -1
	case opCheckOvMin32:
		return I[in.a] == math.MinInt32
	case opCheckOvMin64:
		return I[in.a] == math.MinInt64
	case opCheckF2I32:
		x := F[in.a]
		return !(x >= -2147483648.5 && x < 2147483647.5)
	case opCheckF2I64:
		x := F[in.a]
		return !(x >= -9223372036854775808.0 && x < 9223372036854775808.0)
	case opCheckNarrow:
		return !narrowFits(in.e, I[in.a])
	}
	return false
}

// narrowFits reports whether x lies in the range of narrow kind k (P4b section
// 7.1). I32 registers hold sign-extended values, so one compare serves every
// kind; kind 0 is the int32 range, as fits32.
func narrowFits(k int32, x int64) bool {
	lo, hi := ir.NarrowKind(k).Range()
	return x >= lo && x <= hi
}

// refCast passes null and every object whose class derives from the target layout's class.
// Anything else is an internal error: lowering casts down only after a class id test.
func (it *interp) refCast(x any, target *layout) any {
	if x == nil {
		return nil
	}
	if o, ok := x.(*structObj); ok && o.l.h.DerivesFrom(target.h) {
		return x
	}
	it.halt(StopInternal, "ref.cast to $"+target.h.Name+" failed")
	return nil
}
