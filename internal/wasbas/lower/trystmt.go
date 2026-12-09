package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// finCtx is a Finally while the body and the Catch clauses of its Try are
// lowered (Part 0 P4a §9.1.6). Each way out of them sets pending and enters
// the Finally, which is lowered once and then continues by pending: 0 past
// the Try, 1 rethrow saved, 2+k the k-th recorded jump.
type finCtx struct {
	// entry is the first block of the Finally.
	entry *ir.Block
	// pending selects the continuation after the Finally.
	pending *tempVar
	// saved is the exception a rethrow stores again after the Finally.
	saved *tempVar
	// depth is len(fs.flow.loops) inside the Try: a jump to a loop-stack
	// entry below it leaves the Try.
	depth int
	// actions are the jumps that leave through the Finally (pending 2+k).
	actions []finAction
}

// finAction is a jump out of a Try: its target and the loop-stack index of
// the block it belongs to (-1 for the function exit).
type finAction struct {
	target *ir.Block
	at     int
}

// tryStmt lowers Try/Catch/When/Finally (Part 0 P4a §9.1.5-6). The body
// raises to handler, which takes the exception and tests the clauses in
// order. An exception that no clause takes goes on outward, through the
// Finally when there is one. The Try is a BlockTry entry of the loop stack,
// so Exit Try leaves to done.
func (fs *fnState) tryStmt(s *ast.TryStmt) {
	ex := fs.exc
	if ex == nil {
		panic(internalf("Try in a program that is not catchable"))
	}
	x := fs.l.exc
	id := fs.sid
	done, handler := fs.f.NewBlock(), fs.f.NewBlock()
	fs.push(ast.BlockTry, done, nil)
	var fin *finCtx
	if s.HasFinally {
		fin = &finCtx{entry: fs.f.NewBlock(), pending: &tempVar{t: types.TInteger}, saved: &tempVar{t: x.exc}, depth: len(fs.flow.loops)}
		fs.writeVar(fin.saved, fs.null(x.exc))
		ex.fins = append(ex.fins, fin)
	}
	ex.targets = append(ex.targets, handler)
	fs.stmts(s.Body)
	ex.targets = ex.targets[:len(ex.targets)-1]
	fs.endPart(fin, done)

	var rethrow *ir.Block
	if fin != nil {
		rethrow = fs.f.NewBlock()
	}
	if len(handler.Preds) > 0 {
		fs.start(handler)
		fs.sid = id
		e := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		if rethrow != nil {
			ex.targets = append(ex.targets, rethrow)
		}
		ex.caught = append(ex.caught, e)
		for _, cl := range s.Catches {
			if fs.b == nil {
				break
			}
			if cl != nil {
				fs.catchClause(cl, e, id, fin, done)
			}
		}
		ex.caught = ex.caught[:len(ex.caught)-1]
		if rethrow != nil {
			ex.targets = ex.targets[:len(ex.targets)-1]
		}
		if fs.b != nil {
			fs.passOn(fin, e)
		}
	}
	if rethrow != nil && len(rethrow.Preds) > 0 {
		// An exception raised inside a Catch clause runs the Finally too.
		fs.start(rethrow)
		fs.sid = id
		r := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		fs.passOn(fin, r)
	}
	fs.pop()
	if fin != nil {
		ex.fins = ex.fins[:len(ex.fins)-1]
		fs.finally(s.Finally, fin, id, done)
	}
	fs.start(done)
}

// catchClause lowers one Catch clause for the exception e: the type test, the
// variable, When, Err and the body. It leaves fs.b at the next clause's test,
// or nil when the clause takes every exception.
func (fs *fnState) catchClause(cl *ast.CatchClause, e *ir.Value, id int, fin *finCtx, done *ir.Block) {
	x := fs.l.exc
	fs.sid = id
	ct := x.exc
	var sym *sema.Symbol
	if cl.Var != nil {
		sym = fs.l.info.Defs[cl.Var]
		if sym == nil {
			panic(internalf("Catch variable %s is not declared", cl.Var.Name))
		}
		if c, ok := sym.Type.(*types.ClassType); ok {
			ct = c
		}
	}
	miss := fs.f.NewBlock()
	if ct != x.exc {
		hit := fs.f.NewBlock()
		fs.branch(fs.instanceOf(e, ct), hit, miss)
		fs.start(hit)
	}
	if sym != nil {
		fs.dimCell(sym)
		fs.store(sym, fs.refTo(e, fs.l.classHeap(ct)))
	}
	if cl.When != nil {
		hit := fs.f.NewBlock()
		fs.branch(fs.cond(cl.When), hit, miss)
		fs.start(hit)
	}
	fs.setErr(e)
	fs.stmts(cl.Body)
	fs.endPart(fin, done)
	if len(miss.Preds) == 0 {
		fs.b = nil
		return
	}
	fs.start(miss)
}

// endPart ends the Try body or a Catch clause on its normal path: into the
// Finally with pending 0, or straight past the Try.
func (fs *fnState) endPart(fin *finCtx, done *ir.Block) {
	if fs.b == nil {
		return
	}
	if fin == nil {
		fs.jump(done)
		return
	}
	fs.writeVar(fin.pending, fs.i32(0))
	fs.jump(fin.entry)
}

// passOn sends the exception e outward: through the Finally when there is one
// ($wb_exc stays null while it runs, Part E change request 13), else straight
// to the enclosing handler or the unwind exit.
func (fs *fnState) passOn(fin *finCtx, e *ir.Value) {
	if fin != nil {
		fs.writeVar(fin.saved, e)
		fs.writeVar(fin.pending, fs.i32(1))
		fs.jump(fin.entry)
		return
	}
	fs.gset(fs.l.exc.global, e)
	fs.jump(fs.raiseTarget())
}

// finally lowers the Finally block once and continues by pending: past the
// Try (0, and any value without a case), rethrow (1) or the recorded jumps
// (2+k).
func (fs *fnState) finally(body []ast.Stmt, fin *finCtx, id int, done *ir.Block) {
	if len(fin.entry.Preds) == 0 {
		return
	}
	fs.start(fin.entry)
	fs.sid = id
	fs.stmts(body)
	if fs.b == nil {
		return
	}
	p := fs.readVar(fin.pending)
	out := fs.f.NewBlock()
	cases := []ir.Edge{{To: done}, {To: out}}
	acts := make([]*ir.Block, len(fin.actions))
	for i := range acts {
		acts[i] = fs.f.NewBlock()
		cases = append(cases, ir.Edge{To: acts[i]})
	}
	fs.cur().SetSwitch(p, cases, ir.Edge{To: done})
	fs.b = nil
	fs.start(out)
	fs.gset(fs.l.exc.global, fs.readVar(fin.saved))
	fs.jump(fs.raiseTarget())
	for i, a := range fin.actions {
		fs.start(acts[i])
		fs.leave(a.target, a.at)
	}
}

// leave jumps to target, the exit or next block of loop-stack entry at (-1:
// the function exit). When Finally blocks lie in between, the jump becomes a
// pending action of the innermost one, whose dispatch leaves again from there
// (Part 0 P4a §9.1.6). Outside catchable mode it is a plain jump.
func (fs *fnState) leave(target *ir.Block, at int) {
	if fs.exc == nil || fs.b == nil {
		fs.jump(target)
		return
	}
	fins := fs.exc.fins
	if len(fins) == 0 || fins[len(fins)-1].depth <= at {
		fs.jump(target)
		return
	}
	fin := fins[len(fins)-1]
	k := -1
	for i, a := range fin.actions {
		if a.target == target {
			k = i
		}
	}
	if k < 0 {
		k = len(fin.actions)
		fin.actions = append(fin.actions, finAction{target: target, at: at})
	}
	fs.writeVar(fin.pending, fs.i32(int64(2+k)))
	fs.jump(fin.entry)
}

// throwStmt lowers Throw x and the bare Throw of a Catch (Part 0 P4a §9.1.3).
// Throw x raises error 91 when x is Nothing; otherwise x.__stmt becomes this
// statement. A bare Throw stores the caught exception again, unchanged.
func (fs *fnState) throwStmt(s *ast.ThrowStmt) {
	ex := fs.exc
	if ex == nil {
		panic(internalf("Throw in a program that is not catchable"))
	}
	x := fs.l.exc
	if s.X == nil {
		n := len(ex.caught)
		if n == 0 {
			panic(internalf("bare Throw outside a Catch"))
		}
		fs.gset(x.global, ex.caught[n-1])
		fs.jump(fs.raiseTarget())
		return
	}
	v, _ := fs.exprT(s.X)
	v = fs.refTo(v, fs.l.classHeap(x.exc))
	fs.checkOp(ir.OpCheckNull, 0, v)
	fs.fieldSet(v, x.exc, x.stmtField, fs.stmtVal())
	fs.gset(x.global, v)
	fs.jump(fs.raiseTarget())
}
