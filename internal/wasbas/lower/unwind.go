package lower

import "aurago/internal/wasbas/ir"

// unwindPass is the post-pass of Part 0 P4a section 9.1.4. In a catchable
// program it rewrites every rtlib and generated function that can raise a
// catchable error, so the error reaches the caller in $wb_exc instead of
// stopping the program. A check op becomes its test op and a branch to a raise
// block, an OpRaise becomes a call of $wb_rterr, and a call to a function that
// may throw is followed by the $wb_exc test. Every raise and every failed test
// leaves through a new unwind exit that returns zero values; the caller tests
// $wb_exc next. A raise of a constant 7 (out of memory) or 28 (stack overflow)
// stays fatal (P4a-12). BASIC code is in catchable mode already (E3), and
// $wb_rterr and $wb_uncaught are left alone.
func (l *lowerer) unwindPass() {
	x := l.exc
	if x == nil || !x.catchable {
		return
	}
	throws := throwSet(l.m)
	for _, f := range append([]*ir.Func(nil), l.m.Funcs...) {
		if (f.Kind != ir.FuncRtlib && f.Kind != ir.FuncGen) || !throws[f] {
			continue
		}
		if !mayThrow(f) {
			panic(internalf("%s can raise, but its callers do not test $wb_exc", f.Name))
		}
		l.unwindFunc(f, throws)
	}
}

// throwSet holds the functions that may return with $wb_exc set once the pass
// has run: every BASIC function, and every rtlib or generated function that
// raises a catchable error itself or calls a member of the set. The fixpoint
// covers call cycles.
func throwSet(m *ir.Module) map[*ir.Func]bool {
	set := map[*ir.Func]bool{}
	for changed := true; changed; {
		changed = false
		for _, f := range m.Funcs {
			if !set[f] && throwsIn(f, set) {
				set[f] = true
				changed = true
			}
		}
	}
	return set
}

// throwsIn reports whether f belongs to the throw set, given the members found
// so far. $wb_rterr does not: its callers jump to a handler right after it.
func throwsIn(f *ir.Func, set map[*ir.Func]bool) bool {
	switch {
	case f.Kind == ir.FuncUser || f.Kind == ir.FuncMain:
		return true
	case excHelper(f):
		return false
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if raiseSite(v) || (v.Op == ir.OpCall && set[v.Func]) {
				return true
			}
		}
	}
	return false
}

// rtThrows reports whether the rtlib function f can raise a catchable error,
// itself or in an rtlib function it calls. The rt hook asks while BASIC code
// is lowered. rtlib functions call only rtlib functions, and Require builds
// them completely, so the answer is final and matches throwSet. seen guards
// against call cycles.
func rtThrows(f *ir.Func, seen map[*ir.Func]bool) bool {
	if seen[f] {
		return false
	}
	seen[f] = true
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if raiseSite(v) || (v.Op == ir.OpCall && v.Func.Kind == ir.FuncRtlib && rtThrows(v.Func, seen)) {
				return true
			}
		}
	}
	return false
}

// excHelper reports whether f is $wb_rterr, $wb_uncaught or the worker root $par_root, which
// tests $wb_exc itself.
func excHelper(f *ir.Func) bool {
	return f.Kind == ir.FuncGen && (f.Name == "$wb_rterr" || f.Name == "$wb_uncaught" || f.Name == "$par_root")
}

// isCheck reports whether op is a check op, one that has a test op.
func isCheck(op ir.Op) bool {
	_, ok := ir.TestOf(op)
	return ok
}

// raiseSite reports whether v raises a catchable error itself: a check op, or
// an OpRaise whose number is not a constant 7 or 28.
func raiseSite(v *ir.Value) bool {
	if v.Op != ir.OpRaise {
		return isCheck(v.Op)
	}
	n := v.Args[0]
	return n.Op != ir.OpConstI32 || (n.AuxInt != 7 && n.AuxInt != 28)
}

// unwindFunc rewrites f. Each rewrite splits a block right after its raise
// point, so the work list holds the blocks that are still to scan.
func (l *lowerer) unwindFunc(f *ir.Func, throws map[*ir.Func]bool) {
	u := f.NewBlock()
	zeros := make([]*ir.Value, len(f.Results))
	for i, t := range f.Results {
		zeros[i] = zeroConst(u, t)
	}
	u.SetReturn(zeros...)
	work := append([]*ir.Block(nil), f.Blocks[:len(f.Blocks)-1]...)
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		if tail := l.unwindBlock(b, u, throws); tail != nil {
			work = append(work, tail)
		}
	}
	f.RemoveUnreachable()
}

// unwindBlock rewrites the first raise point of b toward the unwind exit u. It
// returns the new block that holds the rest of b, or nil when b has no raise
// point left.
func (l *lowerer) unwindBlock(b, u *ir.Block, throws map[*ir.Func]bool) *ir.Block {
	for i, v := range b.Values {
		switch {
		case v.Op == ir.OpRaise && raiseSite(v):
			// raise num, stmt; unreachable  =>  call $wb_rterr(num, stmt); jump u
			v.Op = ir.OpCall
			v.Func = l.rterrFunc()
			b.Values = b.Values[:i+1]
			b.Term = ir.Terminator{}
			b.SetJump(u)
			return nil
		case isCheck(v.Op):
			num := int64(checkNumber(v.Op))
			top, _ := ir.TestOf(v.Op)
			st := v.Args[len(v.Args)-1]
			v.Op, v.Type, v.Args = top, ir.I32, v.Args[:len(v.Args)-1]
			tail := splitAfter(b, i)
			bad := b.Func.NewBlock()
			n := bad.NewValue(ir.OpConstI32, ir.I32)
			n.AuxInt = num
			bad.NewValue(ir.OpCall, ir.Void, n, st).Func = l.rterrFunc()
			bad.SetJump(u)
			b.SetIf(v, ir.Edge{To: bad}, ir.Edge{To: tail})
			return tail
		case v.Op == ir.OpCall && throws[v.Func]:
			tail := splitAfter(b, i)
			g := b.NewValue(ir.OpGlobalGet, l.exc.global.Type)
			g.Global = l.exc.global
			none := b.NewValue(ir.OpTestNull, ir.I32, g)
			b.SetIf(none, ir.Edge{To: tail}, ir.Edge{To: u})
			return tail
		}
	}
	return nil
}

// splitAfter moves the values after index i of b, and b's terminator, into a
// new block and returns it. b is left without a terminator for the caller to
// set; unwindFunc recomputes Preds at the end.
func splitAfter(b *ir.Block, i int) *ir.Block {
	tail := b.Func.NewBlock()
	tail.Values = append([]*ir.Value(nil), b.Values[i+1:]...)
	for _, v := range tail.Values {
		v.Block = tail
	}
	b.Values = b.Values[:i+1]
	tail.Term = b.Term
	b.Term = ir.Terminator{}
	return tail
}

// zeroConst appends the zero value of t to b: 0, or a typed null.
func zeroConst(b *ir.Block, t ir.Type) *ir.Value {
	switch t.Kind {
	case ir.KI64:
		return b.NewValue(ir.OpConstI64, ir.I64)
	case ir.KF32:
		return b.NewValue(ir.OpConstF32, ir.F32)
	case ir.KF64:
		return b.NewValue(ir.OpConstF64, ir.F64)
	case ir.KRef:
		z := b.NewValue(ir.OpConstNull, t)
		z.Heap = t.Heap
		return z
	}
	return b.NewValue(ir.OpConstI32, ir.I32)
}
