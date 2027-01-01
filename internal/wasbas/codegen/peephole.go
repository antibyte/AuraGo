package codegen

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

const maxTreeDepth = 12

// The wasm peepholes of P5b-7 (Part 0 17.6 H4) run when Options.Peephole is set. P1: an edge arg
// that already sits in the target param's local is not copied. P3: an if on "neg x" (i32, in the
// if's block, with no other use) branches on x, and the neg is not emitted.

// peepNegConds marks the negations that P3 folds. newFctx calls it after counting uses and before
// assigning locals: a folded neg gets no local, and the last use of its operand moves to the end
// of the block, so a pooled operand local stays held until the if reads it.
// For `if (neg(a) | neg(b))` and `if (neg(a) & neg(b))` where a and b are guaranteed 0/1 values,
// both inner negs are also folded because (a | b) != 0 and (a & b) != 0 match exactly.
func (fc *fctx) peepNegConds(last map[*ir.Value]int) {
	mark := func(neg *ir.Value) {
		fc.uses[neg] = 0
		if x := neg.Args[0]; last[x] < len(neg.Block.Values) {
			last[x] = len(neg.Block.Values)
		}
		if fc.negCond == nil {
			fc.negCond = map[*ir.Value]bool{}
		}
		fc.negCond[neg] = true
	}
	isBool01 := func(v *ir.Value) bool {
		if v.Op >= ir.OpEq && v.Op <= ir.OpGeU || v.Op == ir.OpRefEq {
			return true
		}
		_, test := ir.CheckOf(v.Op)
		return test
	}
	for _, b := range fc.f.Blocks {
		c := b.Term.Cond
		if b.Term.Kind != ir.TermIf || c == nil || c.Block != b || c.Type.Kind != ir.KI32 || fc.uses[c] != 1 {
			continue
		}
		if c.Op == ir.OpNeg {
			mark(c)
			c = c.Args[0]
			if c.Block != b || c.Type.Kind != ir.KI32 || fc.uses[c] != 1 {
				continue
			}
		}
		if (c.Op == ir.OpOr || c.Op == ir.OpAnd) && len(c.Args) == 2 {
			a0, a1 := c.Args[0], c.Args[1]
			if a0 != a1 &&
				a0.Op == ir.OpNeg && a0.Block == b && a0.Type.Kind == ir.KI32 && fc.uses[a0] == 1 && isBool01(a0.Args[0]) &&
				a1.Op == ir.OpNeg && a1.Block == b && a1.Type.Kind == ir.KI32 && fc.uses[a1] == 1 && isBool01(a1.Args[0]) {
				mark(a0)
				mark(a1)
			}
		}
	}
}

// planTrees marks single-use, pure, non-trapping intra-statement values in fc.tree so they emit
// inline at their consumer without allocating a local. It runs after peepNegConds and before local
// allocation, extending last[x] for non-treeified operands so pooled locals stay live until the
// consumer executes.
func (fc *fctx) planTrees(escapes map[*ir.Value]bool, last map[*ir.Value]int) {
	type consumer struct {
		userVal  *ir.Value
		userPos  int
		useEpoch int
		ok       bool
	}
	for _, b := range fc.f.Blocks {
		if len(b.Values) == 0 {
			continue
		}
		epoch := 0
		defEpoch := make(map[*ir.Value]int, len(b.Values))
		cons := make(map[*ir.Value]consumer, len(b.Values))
		record := func(x, userVal *ir.Value, userPos, useEpoch int, ok bool) {
			if x.Block == b && x.Op != ir.OpParam {
				cons[x] = consumer{userVal: userVal, userPos: userPos, useEpoch: useEpoch, ok: ok}
			}
		}
		for j, v := range b.Values {
			if v.Op == ir.OpStmtMark {
				epoch++
				continue
			}
			defEpoch[v] = epoch
			if fc.negCond[v] {
				continue
			}
			ok := treeConsumerOK(v)
			for _, x := range v.Args {
				record(x, v, j, epoch, ok)
			}
		}
		endPos := len(b.Values)
		if c := b.Term.Cond; c != nil {
			if fc.negCond[c] {
				c = c.Args[0]
			}
			record(c, nil, endPos, epoch, true)
		}
		// TermReturn args stay non-treeified so tests that emit values() without term() stay exact.
		for _, e := range b.Term.Succs {
			for _, x := range e.Args {
				record(x, nil, endPos, epoch, true)
			}
		}
		effPos := make(map[*ir.Value]int)
		depth := make(map[*ir.Value]int)
		for j := len(b.Values) - 1; j >= 0; j-- {
			u := b.Values[j]
			if fc.uses[u] != 1 || escapes[u] || fc.immediate(u) || fc.negCond[u] || fc.slpOwned[u] || fc.slpSkip[u] || fc.slpLeaf[u] || fc.slpAt[u] != nil || !treeableOp(u) {
				continue
			}
			c, has := cons[u]
			if !has || !c.ok || defEpoch[u] != c.useEpoch {
				continue
			}
			ep, d := c.userPos, 1
			if c.userVal != nil && fc.tree[c.userVal] {
				ep = effPos[c.userVal]
				d = depth[c.userVal] + 1
			}
			if d > maxTreeDepth {
				continue
			}
			if fc.tree == nil {
				fc.tree = map[*ir.Value]bool{}
			}
			fc.tree[u] = true
			effPos[u] = ep
			depth[u] = d
			for _, x := range u.Args {
				if last[x] < ep {
					last[x] = ep
				}
			}
		}
	}
}

func treeableOp(v *ir.Value) bool {
	switch v.Op {
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpNeg, ir.OpDivF,
		ir.OpAnd, ir.OpOr, ir.OpXor, ir.OpNot, ir.OpShl, ir.OpShrS, ir.OpShrU, ir.OpRotl,
		ir.OpAbsF, ir.OpFloor, ir.OpTrunc, ir.OpSqrt,
		ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe, ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU,
		ir.OpSelect, ir.OpExtendS, ir.OpExtendU, ir.OpWrap, ir.OpI2F, ir.OpF2F, ir.OpF2I, ir.OpBits,
		ir.OpRefEq, ir.OpCopy:
		return true
	}
	return false
}

func treeConsumerOK(v *ir.Value) bool {
	switch v.Op {
	case ir.OpDivS, ir.OpRemS, ir.OpCheckOverflow, ir.OpTestOverflow, ir.OpCheckF2I, ir.OpTestF2I, ir.OpCallHost:
		return false
	}
	return true
}

// cond pushes the condition of an if: the operand x of a neg that P3 folded, else c itself.
// Treeified i32 (x != 0) simplifies straight to x.
func (fc *fctx) cond(c *ir.Value) {
	if fc.negCond[c] {
		c = c.Args[0]
	}
	if fc.tree[c] && c.Op == ir.OpNe && c.Args[0].Type.Kind == ir.KI32 {
		if k, ok := constOperand(c.Args[1]); ok && k == 0 {
			fc.consume(c.Args[0])
			return
		}
		if k, ok := constOperand(c.Args[0]); ok && k == 0 {
			fc.consume(c.Args[1])
			return
		}
	}
	if fc.tree[c] && c.Op == ir.OpEq && c.Args[0].Type.Kind == ir.KI32 {
		var cmp *ir.Value
		if k, ok := constOperand(c.Args[1]); ok && k == 0 {
			cmp = c.Args[0]
		} else if k, ok := constOperand(c.Args[0]); ok && k == 0 {
			cmp = c.Args[1]
		}
		if cmp != nil && fc.tree[cmp] {
			if inv, ok := exactInvertCmp(cmp); ok {
				fc.args(cmp)
				ops, _ := binOpcode(inv)
				fc.a.Op(ops[kidx(cmp.Args[0].Type)])
				return
			}
		}
	}
	fc.consume(c)
}

// condNot pushes the logical negation of c, inverting treeified compares directly when exact
// under the operand type's semantics (for floats, only == and != preserve NaN behavior).
func (fc *fctx) condNot(c *ir.Value) {
	if fc.negCond[c] {
		c = c.Args[0]
	}
	if fc.tree[c] {
		k := kidx(c.Args[0].Type)
		if c.Op == ir.OpEq && k == 0 {
			if z, ok := constOperand(c.Args[1]); ok && z == 0 {
				fc.consume(c.Args[0])
				return
			}
			if z, ok := constOperand(c.Args[0]); ok && z == 0 {
				fc.consume(c.Args[1])
				return
			}
		}
		if inv, ok := exactInvertCmp(c); ok {
			if inv == ir.OpEq && k < 2 {
				if z, ok := constOperand(c.Args[1]); ok && z == 0 {
					fc.consume(c.Args[0])
					fc.a.Op(eqzOp(k))
					return
				}
				if z, ok := constOperand(c.Args[0]); ok && z == 0 {
					fc.consume(c.Args[1])
					fc.a.Op(eqzOp(k))
					return
				}
			}
			fc.args(c)
			ops, _ := binOpcode(inv)
			fc.a.Op(ops[k])
			return
		}
	}
	fc.consume(c)
	fc.a.Op(wasm.OpI32Eqz)
}

func exactInvertCmp(c *ir.Value) (ir.Op, bool) {
	if len(c.Args) != 2 {
		return 0, false
	}
	if c.Args[0].Type.IsFloat() {
		switch c.Op {
		case ir.OpEq:
			return ir.OpNe, true
		case ir.OpNe:
			return ir.OpEq, true
		}
		return 0, false
	}
	if !c.Args[0].Type.IsInt() {
		return 0, false
	}
	switch c.Op {
	case ir.OpEq:
		return ir.OpNe, true
	case ir.OpNe:
		return ir.OpEq, true
	case ir.OpLt:
		return ir.OpGe, true
	case ir.OpGe:
		return ir.OpLt, true
	case ir.OpLe:
		return ir.OpGt, true
	case ir.OpGt:
		return ir.OpLe, true
	case ir.OpLtU:
		return ir.OpGeU, true
	case ir.OpGeU:
		return ir.OpLtU, true
	case ir.OpLeU:
		return ir.OpGtU, true
	case ir.OpGtU:
		return ir.OpLeU, true
	}
	return 0, false
}

// edgeNoSelfCopy is edge with P1: args whose local is the target param's own local are left out
// of the parallel copy. Block params have locals of their own, so no other set of this copy
// writes that local and the value stays where it is.
func (fc *fctx) edgeNoSelfCopy(e ir.Edge) {
	var keep []int
	for i, x := range e.Args {
		if l, ok := fc.local[x]; ok {
			if pl, pok := fc.local[e.To.Params[i]]; pok && l == pl {
				continue
			}
		}
		keep = append(keep, i)
	}
	for idx, i := range keep {
		if idx == 0 {
			fc.consume(e.Args[i])
		} else {
			fc.get(e.Args[i])
		}
	}
	for j := len(keep) - 1; j >= 0; j-- {
		fc.a.LocalSet(fc.local[e.To.Params[keep[j]]])
	}
}
