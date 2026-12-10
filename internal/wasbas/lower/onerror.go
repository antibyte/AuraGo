package lower

import (
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
)

// On Error lowering (Part 0 P4b section 7.3, CR-D1, CR-D6). In a procedure
// whose Proc.OnError is set, every statement with a statement id gets a site:
// the block where it starts (stmt_k), the block where normal flow continues
// after it (after_k) and, once something inside it can raise, a raise block.
// The raise block passes the site's raise index and ERL to the dispatcher. The
// dispatcher enters the armed handler, continues after the statement (ON ERROR
// RESUME NEXT) or leaves through the unwind exit. RESUME and RESUME NEXT
// switch on the raise index of the failing site.

// onFn is the On Error state of one procedure (excFn.on).
type onFn struct {
	// h is the armed handler: 0 none, -1 ON ERROR RESUME NEXT, j >= 1 the
	// label Proc.ErrLabels[j-1].
	h *irVar
	// in is 1 while a handler runs.
	in *irVar
	// loc is the raise index of the failing site.
	loc *irVar
	// at and atErl carry a raise block's index and ERL to the dispatcher.
	at, atErl *irVar
	// exc is the pending exception, for ON ERROR GOTO 0 inside a handler.
	exc *irVar
	// sites lists every site in lowering order.
	sites []*onSite
	// raised lists the sites that have a raise block, by raise index.
	raised []*onSite
	// cur is the site of the innermost statement being lowered; nil outside.
	cur *onSite
	// inner is the statement whose site onStmt has just opened.
	inner ast.Stmt
	// resumes are the blocks of RESUME and RESUME NEXT; onFinish ends them.
	resumes []onResume
	// disp is the dispatcher; bad is the unreachable default of every switch.
	disp, bad *ir.Block
	// lines are the numbered lines of the procedure body, for ERL.
	lines []onLine
}

// onSite is the site of one statement.
type onSite struct {
	start, after, raise *ir.Block
	index               int
	erl                 int64
}

// onResume is the block of a RESUME (next false) or RESUME NEXT.
type onResume struct {
	b    *ir.Block
	next bool
}

// onLine is one line number label.
type onLine struct {
	file, offset int
	num          int64
}

// onState returns the On Error state of the procedure and creates it on
// first use. It is nil when the procedure has no ON ERROR.
func (fs *fnState) onState() *onFn {
	if fs.exc == nil || fs.proc == nil || !fs.proc.OnError {
		return nil
	}
	if fs.exc.on == nil {
		on := &onFn{exc: &irVar{t: fs.l.irType(fs.l.exc.exc)}, bad: fs.f.NewBlock()}
		on.h, on.in, on.loc = &irVar{t: ir.I32}, &irVar{t: ir.I32}, &irVar{t: ir.I32}
		on.at, on.atErl = &irVar{t: ir.I32}, &irVar{t: ir.I32}
		if fs.l.prog.Erl {
			on.lines = numberedLines(fs.proc.Body)
		}
		fs.exc.on = on
	}
	return fs.exc.on
}

// onStmt lowers statement s inside its site and reports true. It reports
// false, and statement lowers s itself, outside a procedure with ON ERROR,
// for a statement without an id (labels, declarations) and on the re-entry
// from onStmt. The site's blocks stay unsealed until onFinish.
func (fs *fnState) onStmt(s ast.Stmt) bool {
	on := fs.onState()
	if on == nil {
		return false
	}
	if on.inner == s {
		on.inner = nil
		return false
	}
	if _, ok := fs.l.stmtIDs[s]; !ok {
		return false
	}
	site := &onSite{start: fs.f.NewBlock(), erl: on.erlOf(s)}
	on.sites = append(on.sites, site)
	fs.jump(site.start)
	fs.b = site.start
	outer := on.cur
	on.cur, on.inner = site, s
	fs.statement(s)
	on.cur = outer
	site.after = fs.f.NewBlock()
	fs.jump(site.after)
	fs.b = site.after
	return true
}

// erlOf is the ERL of statement s: the last line number at or before it in
// the same file, or 0.
func (on *onFn) erlOf(s ast.Stmt) int64 {
	p := s.Span().Start
	var num int64
	best := -1
	for _, ln := range on.lines {
		if ln.file == p.File && ln.offset <= p.Offset && ln.offset > best {
			num, best = ln.num, ln.offset
		}
	}
	return num
}

// numberedLines collects the line number labels of a procedure body. The
// bodies of nested declarations belong to their own procedures.
func numberedLines(body []ast.Stmt) []onLine {
	var out []onLine
	for _, s := range body {
		ast.Inspect(s, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.ProcDecl, *ast.ClassDecl:
				return false
			case *ast.LabelStmt:
				if !n.Number {
					break
				}
				if v, err := strconv.ParseInt(n.Name, 10, 32); err == nil {
					p := n.Span().Start
					out = append(out, onLine{file: p.File, offset: p.Offset, num: v})
				}
			}
			return true
		})
	}
	return out
}

// onRaise is raiseTarget in a procedure with ON ERROR: the raise block of the
// innermost statement, created on first use, or the unwind exit outside every
// statement (prologue code, the dispatcher's own calls).
func (fs *fnState) onRaise() *ir.Block {
	on := fs.exc.on
	site := on.cur
	if site == nil {
		return fs.exc.unwind
	}
	if site.raise == nil {
		if on.disp == nil {
			on.disp = fs.f.NewBlock()
		}
		site.raise = fs.f.NewBlock()
		site.index = len(on.raised)
		on.raised = append(on.raised, site)
		saved := fs.b
		fs.b = site.raise
		fs.writeVar(on.at, fs.i32(int64(site.index)))
		if fs.l.exc.erl != nil {
			fs.writeVar(on.atErl, fs.i32(site.erl))
		}
		fs.jump(on.disp)
		fs.b = saved
	}
	return site.raise
}

// onFinish runs first in finishLabels. It builds the dispatcher, ends the
// RESUME blocks with their switches and seals every site, so the handler
// labels have all their predecessors before finishLabels seals them.
func (fs *fnState) onFinish() {
	if fs.exc == nil || fs.exc.on == nil {
		return
	}
	on := fs.exc.on
	saved := fs.b
	on.cur = nil
	on.bad.SetUnreachable()
	fs.seal(on.bad)
	for _, site := range on.raised {
		fs.seal(site.raise)
	}
	if on.disp != nil {
		fs.start(on.disp)
		fs.dispatch()
	}
	for _, r := range on.resumes {
		fs.b = r.b
		fs.resumeSwitch(fs.readVar(on.loc), r.next)
	}
	for _, site := range on.sites {
		fs.seal(site.start)
		fs.seal(site.after)
	}
	fs.b = saved
}

// dispatch fills the dispatcher. Without an armed handler, or inside one,
// the error goes on to the unwind exit with $wb_exc still set. Otherwise the
// exception becomes onExc and Err, ERL is published and the failing site is
// recorded. Then ON ERROR RESUME NEXT continues after the site (Err is kept,
// CR-D6), and a handler label is entered with onIn = 1.
func (fs *fnState) dispatch() {
	on, x := fs.exc.on, fs.l.exc
	h := fs.readVar(on.h)
	none := fs.v(ir.OpEq, ir.I32, h, fs.i32(0))
	off := fs.v(ir.OpOr, ir.I32, fs.readVar(on.in), none)
	take := fs.f.NewBlock()
	fs.branch(off, fs.exc.unwind, take)
	fs.start(take)
	e := fs.gget(x.global)
	fs.gset(x.global, fs.null(x.exc))
	fs.writeVar(on.exc, e)
	fs.setErr(e)
	if x.erl != nil {
		fs.gset(x.erl, fs.readVar(on.atErl))
	}
	fs.writeVar(on.loc, fs.readVar(on.at))
	next, handle := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, h, fs.i32(-1)), next, handle)
	fs.start(next)
	fs.resumeSwitch(fs.readVar(on.loc), true)
	fs.start(handle)
	fs.writeVar(on.in, fs.i32(1))
	cases := []ir.Edge{{To: on.bad}}
	for _, lab := range fs.proc.ErrLabels {
		cases = append(cases, ir.Edge{To: fs.labelBlock(lab)})
	}
	fs.cur().SetSwitch(h, cases, ir.Edge{To: on.bad})
	fs.b = nil
}

// resumeSwitch ends the current block with a switch on the raise index loc:
// to the start of the failing site (RESUME) or after it (next).
func (fs *fnState) resumeSwitch(loc *ir.Value, next bool) {
	on := fs.exc.on
	cases := make([]ir.Edge, len(on.raised))
	for i, site := range on.raised {
		to := site.start
		if next {
			to = site.after
		}
		cases[i] = ir.Edge{To: to}
	}
	fs.cur().SetSwitch(loc, cases, ir.Edge{To: on.bad})
	fs.b = nil
}

// onErrorStmt lowers ON ERROR GOTO label, ON ERROR RESUME NEXT and ON ERROR
// GOTO 0. GOTO 0 inside a handler passes the pending error on to the caller,
// or to $wb_uncaught in $main.
func (fs *fnState) onErrorStmt(s *ast.OnErrorStmt) {
	on := fs.onState()
	if on == nil {
		panic(internalf("ON ERROR in a procedure without On Error state"))
	}
	switch {
	case s.ResumeNext:
		fs.writeVar(on.h, fs.i32(-1))
	case s.Label != nil:
		fs.writeVar(on.h, fs.i32(fs.onHandler(s.Label)))
		fs.clearErr()
	default:
		pass, off := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.readVar(on.in), pass, off)
		fs.start(pass)
		fs.gset(fs.l.exc.global, fs.readVar(on.exc))
		fs.jump(fs.exc.unwind)
		fs.start(off)
		fs.writeVar(on.h, fs.i32(0))
	}
}

// onHandler is the handler number of ON ERROR GOTO label: the label's
// 1-based position in Proc.ErrLabels (B3).
func (fs *fnState) onHandler(id *ast.Ident) int64 {
	target := fs.l.info.Labels[id]
	for i, lab := range fs.proc.ErrLabels {
		if lab == target {
			return int64(i + 1)
		}
	}
	panic(internalf("ON ERROR GOTO %s has no handler entry", id.Name))
}

// resumeStmt lowers RESUME, RESUME NEXT and RESUME label. Outside a handler
// it raises error 20 at the RESUME itself, which an armed handler traps.
// Otherwise it leaves the handler, clears Err and continues. The switches of
// RESUME and RESUME NEXT are built in onFinish, once every site is known.
func (fs *fnState) resumeStmt(s *ast.ResumeStmt) {
	on := fs.onState()
	if on == nil {
		panic(internalf("RESUME in a procedure without On Error state"))
	}
	bad, good := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.readVar(on.in), good, bad)
	fs.start(bad)
	fs.raiseTo(fs.i32(20))
	fs.start(good)
	fs.writeVar(on.in, fs.i32(0))
	fs.clearErr()
	if s.Label != nil {
		target := fs.l.info.Labels[s.Label]
		if target == nil {
			panic(internalf("RESUME %s has no target", s.Label.Name))
		}
		fs.jump(fs.labelBlock(target))
		return
	}
	on.resumes = append(on.resumes, onResume{b: fs.cur(), next: s.Next})
	fs.b = nil
}

// clearErr sets Err.Number to 0 and Err.Description to "" when the program
// uses Err.
func (fs *fnState) clearErr() {
	x := fs.l.exc
	if x.errNum == nil {
		return
	}
	fs.gset(x.errNum, fs.i32(0))
	fs.gset(x.errDesc, fs.strConst(""))
}

// erlExpr lowers a read of ERL (CR-B16, recorded as CallBuiltin "Erl") as
// $wb_erl. It reports false for any other node.
func (fs *fnState) erlExpr(e ast.Expr) (*ir.Value, bool) {
	x := fs.l.exc
	if x == nil || x.erl == nil {
		return nil, false
	}
	switch e.(type) {
	case *ast.Ident, *ast.CallExpr:
	default:
		return nil, false
	}
	c := fs.l.info.Calls[e]
	if c == nil || c.Kind != sema.CallBuiltin || c.Builtin == nil || c.Builtin.Name != "Erl" {
		return nil, false
	}
	return fs.gget(x.erl), true
}

// onTail lowers the tail test of statement s (LOOP UNTIL/WHILE condition, FOR
// increment and exit test) in a site of its own: RESUME retries just the tail
// and RESUME NEXT continues at done, after the loop. Without On Error body
// runs as it is. The ERL is that of the statement's last line.
func (fs *fnState) onTail(s ast.Stmt, done *ir.Block, body func()) {
	on := fs.onState()
	if on == nil {
		body()
		return
	}
	site := &onSite{start: fs.f.NewBlock(), erl: on.erlAt(s.Span().End)}
	on.sites = append(on.sites, site)
	fs.jump(site.start)
	fs.b = site.start
	outer := on.cur
	on.cur = site
	body()
	on.cur = outer
	site.after = fs.f.NewBlock()
	saved := fs.b
	fs.b = site.after
	fs.jump(done)
	fs.b = saved
}

// erlAt is the last line number at or before position p in its file, or 0.
func (on *onFn) erlAt(p source.Pos) int64 {
	var num int64
	best := -1
	for _, ln := range on.lines {
		if ln.file == p.File && ln.offset <= p.Offset && ln.offset > best {
			num, best = ln.num, ln.offset
		}
	}
	return num
}
