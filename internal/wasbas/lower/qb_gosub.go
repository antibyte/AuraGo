package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
)

// GOSUB, RETURN and ON ... GOTO/GOSUB (P4b section 7.2, CR-C3). The return
// stack of a procedure lives in two SSA variables: gs, an i32 data array that
// is null until the first push, and top, the number of entries. GOSUB pushes
// the id of its continuation block; RETURN pops it and switches over all
// continuation blocks of the procedure.

// irVar is an SSA variable with a raw IR type (keyIR and keyZero accept it).
type irVar struct{ t ir.Type }

// qbFn is the GOSUB state of one procedure (fnState.qb).
type qbFn struct {
	gs, top *irVar

	// ids is the continuation id (from 1) of every GOSUB and ON ... GOSUB.
	ids map[ast.Stmt]int

	// conts[id-1] is the block where RETURN continues for id.
	conts []*ir.Block
}

// gosubState returns the GOSUB state of the procedure, building it on first
// use. Every GOSUB and ON ... GOSUB of the body (not of nested procedures,
// classes or lambdas) gets the next id in source order and a continuation
// block; finishLabels seals those blocks with the label blocks.
func (fs *fnState) gosubState() *qbFn {
	if fs.qb != nil {
		return fs.qb
	}
	q := &qbFn{gs: &irVar{t: ir.Ref(fs.l.m.DataType(ir.I32))}, top: &irVar{t: ir.I32}, ids: map[ast.Stmt]int{}}
	add := func(s ast.Stmt) {
		b := fs.f.NewBlock()
		fs.flow.labelOrder = append(fs.flow.labelOrder, b)
		q.conts = append(q.conts, b)
		q.ids[s] = len(q.conts)
	}
	for _, s := range fs.proc.Body {
		ast.Inspect(s, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.ProcDecl, *ast.ClassDecl, *ast.LambdaExpr:
				return false
			case *ast.GoSubStmt:
				add(n)
			case *ast.OnGoToStmt:
				if n.GoSub {
					add(n)
				}
			}
			return true
		})
	}
	fs.qb = q
	return q
}

// labelTarget is the block of the label that id names.
func (fs *fnState) labelTarget(id *ast.Ident) *ir.Block {
	l := fs.l.info.Labels[id]
	if l == nil {
		panic(internalf("label %s has no target", id.Name))
	}
	return fs.labelBlock(l)
}

// gosubPush pushes id: $qb_gosub_push returns the stack, possibly a new one,
// and top grows by one.
func (fs *fnState) gosubPush(id int) {
	q := fs.gosubState()
	top := fs.readVar(q.top)
	st := fs.genCall(fs.l.gosubPushFunc(), fs.readVar(q.gs), top, fs.i32(int64(id)), fs.stmtVal())
	fs.writeVar(q.gs, st)
	fs.writeVar(q.top, fs.v(ir.OpAdd, ir.I32, top, fs.i32(1)))
}

// gosubPop raises 3 when the stack is empty, else removes and returns the
// top id.
func (fs *fnState) gosubPop() *ir.Value {
	q := fs.gosubState()
	top := fs.readVar(q.top)
	empty, ok := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, top, fs.i32(0)), empty, ok)
	fs.start(empty)
	fs.raise(fs.i32(3))
	fs.start(ok)
	t := fs.v(ir.OpSub, ir.I32, top, fs.i32(1))
	fs.writeVar(q.top, t)
	return fs.dop(ir.OpDataGet, ir.I32, fs.l.m.DataType(ir.I32), fs.readVar(q.gs), t)
}

// gosubStmt pushes the statement's id, jumps to the label and continues in
// the continuation block, which RETURN reaches.
func (fs *fnState) gosubStmt(s *ast.GoSubStmt) {
	q := fs.gosubState()
	id := q.ids[s]
	fs.gosubPush(id)
	fs.jump(fs.labelTarget(s.Label))
	fs.b = q.conts[id-1]
}

// gosubReturn lowers RETURN [label] of a QB file. Without a GOSUB in the
// procedure, or with an empty stack, it raises 3 (CR-B15). RETURN label pops
// and jumps; a plain RETURN switches on the popped id over every
// continuation block.
func (fs *fnState) gosubReturn(s *ast.GoSubReturnStmt) {
	if !fs.proc.GoSubs {
		fs.raise(fs.i32(3))
		return
	}
	q := fs.gosubState()
	id := fs.gosubPop()
	if s.Label != nil {
		fs.jump(fs.labelTarget(s.Label))
		return
	}
	cases := make([]ir.Edge, len(q.conts))
	for i, b := range q.conts {
		cases[i] = ir.Edge{To: b}
	}
	k := fs.v(ir.OpSub, ir.I32, id, fs.i32(1))
	bad := fs.f.NewBlock()
	fs.cur().SetSwitch(k, cases, ir.Edge{To: bad})
	fs.b = nil
	fs.start(bad)
	fs.raise(fs.i32(3))
}

// onGoTo lowers ON n GOTO/GOSUB l1, ..., lk. n outside 0..255 raises 5; 0 and
// n > k continue after the statement. ON ... GOSUB pushes its id only for
// 1..k, in one shared block, and then picks the label with a second switch.
func (fs *fnState) onGoTo(s *ast.OnGoToStmt) {
	n := fs.intExpr(s.Index)
	bad, ok := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpGtU, ir.I32, n, fs.i32(255)), bad, ok)
	fs.start(bad)
	fs.raise(fs.i32(5))
	fs.start(ok)
	targets := make([]*ir.Block, len(s.Labels))
	for i, l := range s.Labels {
		targets[i] = fs.labelTarget(l)
	}
	if !s.GoSub {
		next := fs.f.NewBlock()
		fs.switchOn(n, next, targets)
		fs.start(next)
		return
	}
	q := fs.gosubState()
	id := q.ids[s]
	push := fs.f.NewBlock()
	via := make([]*ir.Block, len(targets))
	for i := range via {
		via[i] = push
	}
	fs.switchOn(n, q.conts[id-1], via)
	fs.start(push)
	fs.gosubPush(id)
	k := fs.v(ir.OpSub, ir.I32, n, fs.i32(1))
	cases := make([]ir.Edge, len(targets))
	for i, b := range targets {
		cases[i] = ir.Edge{To: b}
	}
	fs.cur().SetSwitch(k, cases, ir.Edge{To: targets[len(targets)-1]})
	fs.b = q.conts[id-1]
}

// switchOn ends the current block with a switch on n: i in 1..len(to) goes
// to to[i-1], 0 and every other value to zero.
func (fs *fnState) switchOn(n *ir.Value, zero *ir.Block, to []*ir.Block) {
	cases := []ir.Edge{{To: zero}}
	for _, b := range to {
		cases = append(cases, ir.Edge{To: b})
	}
	fs.cur().SetSwitch(n, cases, ir.Edge{To: zero})
	fs.b = nil
}

// gosubPushFunc is $qb_gosub_push(st, top, id, stmt) -> st. It stores id at
// st[top] and returns the stack: 16 new slots when st is null, a copy twice
// the size when st is full. A full stack of 65536 entries raises 28, which
// stays fatal: the unwind pass keeps a constant 7 or 28 fatal (P4a-12).
func (l *lowerer) gosubPushFunc() *ir.Func {
	h := l.m.DataType(ir.I32)
	ref := ir.Ref(h)
	return l.genFunc("$qb_gosub_push", []ir.Type{ref, ir.I32, ir.I32, ir.I32}, []ir.Type{ref}, func(fs *fnState) {
		ps := fs.f.Entry().Params
		st, top, id, stmt := ps[0], ps[1], ps[2], ps[3]
		fresh, old, keep, grow, deep, more, store := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
		s := store.AddParam(ref)
		null := fs.v(ir.OpTestNull, ir.I32, st)
		fs.cur().SetIf(null, ir.Edge{To: fresh}, ir.Edge{To: old})
		fs.b = fresh
		first := fs.dop(ir.OpDataNew, ref, h, fs.i32(16), fs.i32(0))
		fs.cur().SetJump(store, first)
		fs.b = old
		n := fs.dop(ir.OpDataLen, ir.I32, h, st)
		full := fs.v(ir.OpGeU, ir.I32, top, n)
		fs.cur().SetIf(full, ir.Edge{To: grow}, ir.Edge{To: keep})
		fs.b = keep
		fs.cur().SetJump(store, st)
		fs.b = grow
		limit := fs.v(ir.OpGeU, ir.I32, n, fs.i32(65536))
		fs.cur().SetIf(limit, ir.Edge{To: deep}, ir.Edge{To: more})
		fs.b = deep
		code := fs.i32(28)
		fs.cur().NewValue(ir.OpRaise, ir.Void, code, stmt)
		fs.cur().SetUnreachable()
		fs.b = more
		size := fs.v(ir.OpMul, ir.I32, n, fs.i32(2))
		bigger := fs.dop(ir.OpDataNew, ref, h, size, fs.i32(0))
		fs.dop(ir.OpDataCopy, ir.Void, h, bigger, fs.i32(0), st, fs.i32(0), n)
		fs.cur().SetJump(store, bigger)
		fs.b = store
		fs.dop(ir.OpDataSet, ir.Void, h, s, top, id)
		fs.cur().SetReturn(s)
	})
}
