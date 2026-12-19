package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// loopCtx is an enclosing For/Do/While/Select block, the target of Exit and Continue.
type loopCtx struct {
	kind ast.BlockKind
	exit *ir.Block
	next *ir.Block
}

// flowState holds per-function control-flow state.
type flowState struct {
	loops      []loopCtx
	labels     map[*ast.LabelStmt]*ir.Block
	labelOrder []*ir.Block
}

// start seals b (all its predecessors exist) and makes it the current block.
func (fs *fnState) start(b *ir.Block) {
	fs.seal(b)
	fs.b = b
}

// branch ends the current block with `if c then … else …`.
func (fs *fnState) branch(c *ir.Value, then, els *ir.Block) {
	fs.cur().SetIf(c, ir.Edge{To: then}, ir.Edge{To: els})
	fs.b = nil
}

func (fs *fnState) push(kind ast.BlockKind, exit, next *ir.Block) {
	fs.flow.loops = append(fs.flow.loops, loopCtx{kind: kind, exit: exit, next: next})
}

func (fs *fnState) pop() { fs.flow.loops = fs.flow.loops[:len(fs.flow.loops)-1] }

func (fs *fnState) innermost(k ast.BlockKind) loopCtx {
	for i := len(fs.flow.loops) - 1; i >= 0; i-- {
		if fs.flow.loops[i].kind == k {
			return fs.flow.loops[i]
		}
	}
	panic(internalf("no enclosing block of kind %d", k))
}

// innermostAt is innermost with the index of the block in fs.flow.loops.
func (fs *fnState) innermostAt(k ast.BlockKind) (loopCtx, int) {
	for i := len(fs.flow.loops) - 1; i >= 0; i-- {
		if fs.flow.loops[i].kind == k {
			return fs.flow.loops[i], i
		}
	}
	panic(internalf("no enclosing block of kind %d", k))
}

func (fs *fnState) ifStmt(s *ast.IfStmt) {
	id := fs.sid
	done := fs.f.NewBlock()
	conds := []ast.Expr{s.Cond}
	bodies := [][]ast.Stmt{s.Then}
	for _, c := range s.ElseIfs {
		conds = append(conds, c.Cond)
		bodies = append(bodies, c.Body)
	}
	for i, c := range conds {
		fs.sid = id
		then, next := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.cond(c), then, next)
		fs.start(then)
		fs.stmts(bodies[i])
		fs.jump(done)
		fs.start(next)
	}
	fs.stmts(s.Else)
	fs.jump(done)
	fs.start(done)
}

func (fs *fnState) selectStmt(s *ast.SelectStmt) {
	id := fs.sid
	subj, st := fs.exprT(s.Subject)
	done := fs.f.NewBlock()
	fs.push(ast.BlockSelect, done, nil)
	cases := s.Cases
	if p := fs.planSwitch(s, st); p != nil {
		cases = fs.switchStmt(s, p, subj, id, done)
	}
	for _, cl := range cases {
		fs.sid = id
		if cl.Else {
			fs.stmts(cl.Body)
			fs.jump(done)
			break
		}
		body := fs.f.NewBlock()
		for _, item := range cl.Items {
			next := fs.f.NewBlock()
			fs.branch(fs.caseTest(item, subj, st), body, next)
			fs.start(next)
		}
		miss := fs.b
		fs.start(body)
		fs.stmts(cl.Body)
		fs.jump(done)
		fs.b = miss
	}
	fs.pop()
	fs.jump(done)
	fs.start(done)
}

// caseTest returns a Boolean (-1/0) for one Case item.
func (fs *fnState) caseTest(item *ast.CaseItem, subj *ir.Value, st types.Type) *ir.Value {
	x, xt := fs.exprT(item.X)
	switch item.Kind {
	case ast.CaseRange:
		lo := fs.compare(ir.OpGe, subj, st, x, xt)
		y, yt := fs.exprT(item.Y)
		hi := fs.compare(ir.OpLe, subj, st, y, yt)
		return fs.v(ir.OpAnd, ir.I32, lo, hi)
	case ast.CaseIs:
		op, ok := cmpOps[item.Op]
		if !ok {
			panic(internalf("Case Is operator %d", item.Op))
		}
		return fs.compare(op, subj, st, x, xt)
	}
	return fs.compare(ir.OpEq, subj, st, x, xt)
}

// forStmt follows P0-17: end and step once; test `step < 0 ? i < end : i > end` before the body.
func (fs *fnState) forStmt(s *ast.ForStmt) {
	id := fs.sid
	sym := fs.symOf(s.Var)
	vt := sym.Type
	it := fs.l.irType(vt)
	start, t0 := fs.exprT(s.Start)
	start = fs.convert(start, t0, vt)
	end, t1 := fs.exprT(s.End)
	end = fs.convert(end, t1, vt)
	var step *ir.Value
	if s.Step != nil {
		v, t := fs.exprT(s.Step)
		step = fs.convert(v, t, vt)
	} else {
		step = fs.convert(fs.i32(1), types.TInteger, vt)
	}
	down := fs.v(ir.OpLt, ir.I32, step, fs.zeroIR(it))
	// end, step and down are SSA variables: the head and the next block are
	// reached from the On Error resume switches too, not only from here.
	endVar, stepVar, downVar := &tempVar{t: vt}, &tempVar{t: vt}, &tempVar{t: types.TBoolean}
	// wrapExit: a small counter that wraps unchecked ends the loop on the
	// unwrapped sum, so a limit at the type maximum or minimum still ends it.
	wrapExit := types.IsSmallInt(vt) && !fs.l.checked
	exitVar := &tempVar{t: types.TBoolean}
	if wrapExit {
		fs.writeVar(exitVar, fs.i32(0))
	}
	fs.writeVar(endVar, end)
	fs.writeVar(stepVar, step)
	fs.writeVar(downVar, down)
	fs.store(sym, start)
	head, body, next, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	i := fs.load(sym)
	over := fs.v(ir.OpSelect, ir.I32, fs.readVar(downVar), fs.v(ir.OpLt, ir.I32, i, fs.readVar(endVar)), fs.v(ir.OpGt, ir.I32, i, fs.readVar(endVar)))
	if wrapExit {
		over = fs.v(ir.OpOr, ir.I32, over, fs.readVar(exitVar))
	}
	fs.branch(over, done, body)
	fs.start(body)
	fs.push(ast.BlockFor, done, next)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(next)
	fs.start(next)
	fs.sid = id
	fs.onTail(s, done, func() {
		iv := fs.load(sym)
		if types.IsSmallInt(vt) {
			sum := fs.v(ir.OpAdd, it, iv, fs.readVar(stepVar))
			if wrapExit {
				ev := fs.readVar(endVar)
				fs.writeVar(exitVar, fs.v(ir.OpSelect, ir.I32, fs.readVar(downVar), fs.v(ir.OpLt, ir.I32, sum, ev), fs.v(ir.OpGt, ir.I32, sum, ev)))
			}
			fs.store(sym, fs.fitSmall(sum, vt))
		} else {
			if it.IsInt() && fs.l.checked {
				fs.check(ir.ArithAdd, iv, fs.readVar(stepVar))
			}
			fs.store(sym, fs.v(ir.OpAdd, it, iv, fs.readVar(stepVar)))
		}
		fs.jump(head)
	})
	fs.seal(head)
	fs.start(done)
}

// loopTest branches to again while the condition holds (Until: while it does not hold).
func (fs *fnState) loopTest(c ast.Expr, until bool, again, out *ir.Block) {
	v := fs.cond(c)
	if until {
		fs.branch(v, out, again)
	} else {
		fs.branch(v, again, out)
	}
}

func (fs *fnState) doStmt(s *ast.DoStmt) {
	id := fs.sid
	head, body, latch, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	if s.Test == ast.DoPre {
		fs.loopTest(s.Cond, s.Until, body, done)
	} else {
		fs.jump(body)
	}
	fs.start(body)
	fs.push(ast.BlockDo, done, latch)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(latch)
	fs.start(latch)
	fs.sid = id
	if s.Test == ast.DoPost {
		fs.onTail(s, done, func() { fs.loopTest(s.Cond, s.Until, head, done) })
	} else {
		fs.jump(head)
	}
	fs.seal(head)
	fs.start(done)
}

func (fs *fnState) whileStmt(s *ast.WhileStmt) {
	head, body, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	fs.loopTest(s.Cond, false, body, done)
	fs.start(body)
	fs.push(ast.BlockWhile, done, head)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

// exitStmt leaves the innermost block of its kind, or the procedure; Exit Try
// is a BlockTry exit. A Finally in between runs first (leave).
func (fs *fnState) exitStmt(s *ast.ExitStmt) {
	if s.Kind == ast.BlockSub || s.Kind == ast.BlockFunction {
		fs.leave(fs.exit, -1)
		return
	}
	c, at := fs.innermostAt(s.Kind)
	fs.leave(c.exit, at)
}

func (fs *fnState) continueStmt(s *ast.ContinueStmt) {
	c, at := fs.innermostAt(s.Kind)
	fs.leave(c.next, at)
}

// labelBlock returns the block that starts at label l; label blocks are sealed by finishLabels.
func (fs *fnState) labelBlock(l *ast.LabelStmt) *ir.Block {
	if fs.flow.labels == nil {
		fs.flow.labels = map[*ast.LabelStmt]*ir.Block{}
	}
	b := fs.flow.labels[l]
	if b == nil {
		b = fs.f.NewBlock()
		fs.flow.labels[l] = b
		fs.flow.labelOrder = append(fs.flow.labelOrder, b)
	}
	return b
}

func (fs *fnState) gotoStmt(s *ast.GoToStmt) {
	target := fs.l.info.Labels[s.Label]
	if target == nil {
		panic(internalf("GoTo %s has no target", s.Label.Name))
	}
	fs.jump(fs.labelBlock(target))
}

func (fs *fnState) label(s *ast.LabelStmt) {
	b := fs.labelBlock(s)
	fs.jump(b)
	fs.b = b
}

func (fs *fnState) finishLabels() {
	fs.onFinish()
	for _, b := range fs.flow.labelOrder {
		fs.seal(b)
	}
}

func (fs *fnState) returnStmt(s *ast.ReturnStmt) {
	if s.Value != nil && fs.proc != nil && fs.proc.Result != nil {
		res := fs.proc.Result
		v, t := fs.exprT(s.Value)
		if res.Type.Kind() == types.Struct {
			fs.assignStruct(fs.symLval(res), v)
		} else {
			fs.store(res, fs.convert(v, t, res.Type))
		}
	}
	fs.leave(fs.exit, -1)
}
