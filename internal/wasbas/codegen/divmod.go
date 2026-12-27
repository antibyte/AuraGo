package codegen

import "aurago/internal/wasbas/ir"

// Only pair consecutive division operations in the same block. This keeps
// the scan linear and leaves at most one saved quotient live. Both operands
// must be the same SSA values. Leave constant divisors to strength reduction.
func (fc *fctx) divModMate(v *ir.Value, rest []*ir.Value) *ir.Value {
	if _, ok := constOperand(v.Args[1]); ok {
		return nil
	}
	for _, w := range rest {
		if w.Op != ir.OpDivS && w.Op != ir.OpRemS {
			continue
		}
		if w.Op == v.Op || w.Args[0] != v.Args[0] || w.Args[1] != v.Args[1] {
			return nil
		}
		q := &fc.quotient[kidx(v.Type)]
		if *q == 0 {
			if len(fc.decls)+int(fc.nParams) >= maxLocals-32 {
				return nil
			}
			*q = fc.newLocal(fc.g.valType(v.Type)) + 1
		}
		return w
	}
	return nil
}

// x Mod y = x - (x \ y) * y, including MinInt / -1 with wrapping
// arithmetic. divS handles -1 without trapping. The separate BASIC zero
// and overflow checks stay at their original statements, even for Mod first.
func (fc *fctx) pairedDivMod(v *ir.Value, first bool) {
	k := kidx(v.Type)
	q := fc.quotient[k] - 1
	if v.Op == ir.OpRemS {
		fc.get(v.Args[0])
	}
	if first {
		fc.divS(v)
		fc.a.LocalTee(q)
	} else {
		fc.a.LocalGet(q)
	}
	if v.Op == ir.OpRemS {
		fc.get(v.Args[1])
		mul, _ := binOpcode(ir.OpMul)
		sub, _ := binOpcode(ir.OpSub)
		fc.a.Op(mul[k])
		fc.a.Op(sub[k])
	}
	fc.set(v)
}
