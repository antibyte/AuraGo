package lower

import (
	"sort"
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// closureState is the closure lowering of a program (Part 0 P4a-3, P4a-15, P4a-16, §8):
//   - lambdas lists every lambda that lowering emits, in source order, and expr maps each
//     one back to its expression;
//   - caps lists the symbols whose cells the environment of a lambda holds, and me marks
//     the lambdas whose environment also holds Me;
//   - fid is the index of a lambda among the lambdas of its signature;
//   - sigs holds the closure signatures; signature k is sigs[k-1];
//   - env holds the Env_<lambda> class types.
type closureState struct {
	lambdas []*sema.Proc
	expr    map[*sema.Proc]*ast.LambdaExpr
	caps    map[*sema.Proc][]*sema.Symbol
	me      map[*sema.Proc]bool
	fid     map[*sema.Proc]int
	sigs    []*sigGroup
	env     map[*sema.Proc]*ir.HeapType
}

// sigGroup is one closure signature: its lambdas in fid order and its dispatcher $call_<k>.
type sigGroup struct {
	sig     *types.Signature
	lambdas []*sema.Proc
	call    *ir.Func
	bound   []*sema.Call
	equal   *ir.Func
}

// cellKey is the SSA variable that holds the current cell of a captured symbol.
type cellKey struct{ sym *sema.Symbol }

// closures returns the closure state, creating it on first use.
func (l *lowerer) closures() *closureState {
	if l.clo == nil {
		l.clo = &closureState{
			expr: map[*sema.Proc]*ast.LambdaExpr{},
			caps: map[*sema.Proc][]*sema.Symbol{},
			me:   map[*sema.Proc]bool{},
			fid:  map[*sema.Proc]int{},
			env:  map[*sema.Proc]*ir.HeapType{},
		}
	}
	return l.clo
}

// envRoot is the root environment class Env, which has no fields. Every Env_<lambda> extends
// it, so a closure can hold any environment.
func (l *lowerer) envRoot() *ir.HeapType {
	return l.m.ClassType("Env", nil, nil)
}

// closureHeap is Closure {fid i32, env Ref(Env)}, the IR form of every function value.
func (l *lowerer) closureHeap() *ir.HeapType {
	env := ir.Ref(l.envRoot())
	return l.m.StructType("Closure", []ir.Field{{Name: "fid", Type: ir.I32}, {Name: "env", Type: env}})
}

// cellHeap is Cell_<k> {v}, the cell of a variable of type t. k names the IR type: Cell_i32,
// Cell_i64, Cell_f32, Cell_f64 or Cell_<heap name>.
func (l *lowerer) cellHeap(t types.Type) *ir.HeapType {
	it := l.irType(t)
	name := "Cell_" + it.String()
	if it.Kind == ir.KRef {
		name = "Cell_" + it.Heap.Name
	}
	return l.m.StructType(name, []ir.Field{{Name: "v", Type: it}})
}

// envHeap is Env_<lambda IR name>: one field per captured cell in caps order, then me when the
// environment holds Me.
func (l *lowerer) envHeap(p *sema.Proc) *ir.HeapType {
	c := l.closures()
	if h := c.env[p]; h != nil {
		return h
	}
	var fields []ir.Field
	for _, s := range c.caps[p] {
		fields = append(fields, ir.Field{Name: s.Name, Type: ir.Ref(l.cellHeap(s.Type))})
	}
	if c.me[p] {
		fields = append(fields, ir.Field{Name: "me", Type: l.irType(l.meType(p))})
	}
	h := l.m.ClassType("Env_"+p.IRName(), l.envRoot(), fields)
	c.env[p] = h
	return h
}

// declareLambdas runs once the procedures have IR functions (Part 0 P4a §8.2):
//   - it takes the lambdas of Info.Lambdas whose outermost procedure has an IR function (a
//     lambda of a generic template has none) and sorts them in source order, the clones of
//     one template lambda by IR name;
//   - it decides what each environment holds: the cells of Captures (globals and statics
//     never live in cells) and Me when the lambda or a lambda nested in it uses Me;
//   - it numbers the signatures k = 1, 2, ... in that order and gives each lambda its fid;
//   - it creates one FuncUser per lambda, named Proc.IRName(), with the parameters (env,
//     params...).
func (l *lowerer) declareLambdas() {
	c := l.closures()
	l.collectAddresses()
	for e, p := range l.info.Lambdas {
		if l.funcs[outerProc(p)] != nil {
			c.expr[p] = e
			c.lambdas = append(c.lambdas, p)
		}
	}
	sort.Slice(c.lambdas, func(i, j int) bool {
		a, b := c.lambdas[i], c.lambdas[j]
		x, y := c.expr[a].Span().Start, c.expr[b].Span().Start
		switch {
		case x.File != y.File:
			return x.File < y.File
		case x.Offset != y.Offset:
			return x.Offset < y.Offset
		}
		return a.IRName() < b.IRName()
	})
	for _, p := range c.lambdas {
		if p.UsesMe || p.Me != nil {
			c.markMe(p)
		}
		for _, s := range p.Captures {
			switch {
			case s.Proc != nil && s == s.Proc.Me:
				c.markMe(p)
			case l.globals[s] == nil && !hasSym(c.caps[p], s):
				c.caps[p] = append(c.caps[p], s)
			}
		}
	}
	// Captures is transitive (change request 7). Forwarding the captures of inner lambdas to
	// the lambdas around them keeps every environment complete even if a record lists only
	// direct uses. Inner lambdas come later in source order, so walk backwards.
	for i := len(c.lambdas) - 1; i >= 0; i-- {
		q := c.lambdas[i]
		for _, s := range c.caps[q] {
			for up := q.Parent; up != nil && up.Role == sema.RoleLambda && s.Proc != up; up = up.Parent {
				if !hasSym(c.caps[up], s) {
					c.caps[up] = append(c.caps[up], s)
				}
			}
		}
	}
	for _, p := range c.lambdas {
		_, g := l.groupOf(p.Sig)
		c.fid[p] = len(g.lambdas)
		g.lambdas = append(g.lambdas, p)
	}
	for _, p := range c.lambdas {
		f := l.m.NewFunc(p.IRName(), ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
		f.Src = l.src(c.expr[p])
		l.funcs[p] = f
	}
}

// outerProc is the procedure around lambda p, through any lambdas in between; it is p itself
// for every other procedure.
func outerProc(p *sema.Proc) *sema.Proc {
	for p.Role == sema.RoleLambda && p.Parent != nil {
		p = p.Parent
	}
	return p
}

// markMe records that the environment of lambda p holds Me, and so do the environments of the
// lambdas around p, which hand it on.
func (c *closureState) markMe(p *sema.Proc) {
	for q := p; q != nil && q.Role == sema.RoleLambda; q = q.Parent {
		c.me[q] = true
	}
}

// meType is the type of Me inside lambda p: the Me of the instance member around it.
func (l *lowerer) meType(p *sema.Proc) types.Type {
	q := outerProc(p)
	if q.Me == nil {
		panic(internalf("lambda %s uses Me outside an instance member", p.IRName()))
	}
	return q.Me.Type
}

func hasSym(list []*sema.Symbol, s *sema.Symbol) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// groupOf returns k and signature k, the closure signature identical to sig, adding it when it
// is new. declareLambdas numbers the lambda signatures first; a signature that only a call site
// uses comes after them and has no lambdas.
func (l *lowerer) groupOf(sig *types.Signature) (int, *sigGroup) {
	c := l.closures()
	for i, g := range c.sigs {
		if types.Identical(g.sig, sig) {
			return i + 1, g
		}
	}
	g := &sigGroup{sig: sig}
	c.sigs = append(c.sigs, g)
	return len(c.sigs), g
}

// lambdaStmt gives a single-line Function lambda its own statement id, in source order right
// after the statement that contains it, so that a runtime error in its expression reports the
// lambda's line. lambdaBody marks it through initIDs.
func (l *lowerer) lambdaStmt(n ast.Node) {
	if e, ok := n.(*ast.LambdaExpr); ok && e.Expr != nil {
		l.initIDs[e] = l.m.AddStmt(l.stmtInfo(e))
	}
}

// closureDispatcher is $call_<k>, the dispatcher of closure signature k (Part 0 P4a-3). It takes
// the closure and the arguments, switches on fid and calls the lambda with that index directly,
// with the environment cast to the lambda's Env_<lambda> type. Every other fid is unreachable;
// the dispatcher of a signature without lambdas consists of that alone.
func (l *lowerer) closureDispatcher(sig *types.Signature) *ir.Func {
	k, g := l.groupOf(sig)
	if g.call != nil {
		return g.call
	}
	params := []ir.Type{ir.Ref(l.closureHeap())}
	for _, p := range sig.Params {
		params = append(params, l.irType(p.Type))
	}
	var results []ir.Type
	if r := sig.Result; r != nil && r.Kind() != types.Void {
		results = append(results, l.irType(r))
	}
	g.call = l.genFunc("$call_"+strconv.Itoa(k), params, results, func(fs *fnState) {
		if len(g.lambdas)+len(g.bound) == 0 {
			fs.cur().SetUnreachable()
			return
		}
		entry := fs.f.Entry()
		clo, args := entry.Params[0], entry.Params[1:]
		ch := l.closureHeap()
		fid := fs.sget(ch, clo, 0)
		env := fs.sget(ch, clo, 1)
		none := fs.f.NewBlock()
		cases := make([]ir.Edge, len(g.lambdas)+len(g.bound))
		for i := range cases {
			cases[i] = ir.Edge{To: fs.f.NewBlock()}
		}
		fs.cur().SetSwitch(fid, cases, ir.Edge{To: none})
		for i, p := range g.lambdas {
			fs.start(cases[i].To)
			f := l.funcs[p]
			call := fs.callFunc(f, append([]*ir.Value{fs.refTo(env, f.Params[0].Heap)}, args...)...)
			if len(f.Results) == 0 {
				fs.cur().SetReturn()
			} else {
				fs.cur().SetReturn(call)
			}
		}
		for i, target := range g.bound {
			fs.start(cases[len(g.lambdas)+i].To)
			fs.invokeAddress(target, env, args)
		}
		fs.start(none)
		fs.cur().SetUnreachable()
	})
	return g.call
}

// owned reports whether sym lives in a cell that the function being lowered creates: a
// captured local, parameter or result of its own procedure (P4a-15). Globals, statics and Me
// never live in cells.
func (fs *fnState) owned(sym *sema.Symbol) bool {
	p := fs.proc
	return sym.Captured && p != nil && sym.Proc == p && sym != p.Me && fs.l.globals[sym] == nil
}

// inCell reports whether load and store reach sym through its current cell: a captured symbol
// of this procedure, or a capture that the environment of this lambda holds. A lambda that
// reads a variable of another procedure without capturing it is an internal error.
func (fs *fnState) inCell(sym *sema.Symbol) bool {
	if fs.cells[sym] || fs.owned(sym) {
		return true
	}
	if p := fs.proc; p != nil && p.Role == sema.RoleLambda && sym.Proc != nil && sym.Proc != p && fs.l.globals[sym] == nil {
		panic(internalf("lambda %s uses %s without capturing it", p.IRName(), sym.Name))
	}
	return false
}

// useCell makes cell the current cell of sym.
func (fs *fnState) useCell(sym *sema.Symbol, cell *ir.Value) {
	if fs.cells == nil {
		fs.cells = map[*sema.Symbol]bool{}
	}
	fs.cells[sym] = true
	fs.writeVar(cellKey{sym}, cell)
}

// newCell allocates a cell for a variable of type t that holds v.
func (fs *fnState) newCell(t types.Type, v *ir.Value) *ir.Value {
	h := fs.l.cellHeap(t)
	return fs.dop(ir.OpStructNew, ir.Ref(h), h, v)
}

// cellLoad reads sym from its current cell.
func (fs *fnState) cellLoad(sym *sema.Symbol) *ir.Value {
	return fs.sget(fs.l.cellHeap(sym.Type), fs.readVar(cellKey{sym}), 0)
}

// cellStore writes v into the current cell of sym.
func (fs *fnState) cellStore(sym *sema.Symbol, v *ir.Value) {
	fs.sset(fs.l.cellHeap(sym.Type), fs.readVar(cellKey{sym}), 0, v)
}

// dimCell gives a captured local a new cell each time its Dim runs, so the lambdas made in one
// loop pass keep that pass's variable (P4a-15). It does nothing for any other variable.
func (fs *fnState) dimCell(sym *sema.Symbol) {
	if fs.owned(sym) {
		fs.useCell(sym, fs.newCell(sym.Type, fs.zero(sym.Type)))
	}
}

// keyIR is the IR type of SSA variable key: Ref(Cell_...) for a cell, else the IR form of its
// BASIC type.
func (fs *fnState) keyIR(key any) ir.Type {
	if v, ok := key.(*irVar); ok {
		return v.t
	}
	if c, ok := key.(cellKey); ok {
		return ir.Ref(fs.l.cellHeap(c.sym.Type))
	}
	return fs.l.irType(fs.varType(key))
}

// keyZero is the value of SSA variable key on a path that never wrote it: the default value at
// entry, or for a cell a new cell at entry holding the default value. That cell is the
// variable's cell while no Dim of it has run.
func (fs *fnState) keyZero(key any) *ir.Value {
	if v, ok := key.(*irVar); ok {
		return fs.atEntry(func() *ir.Value { return fs.zeroOf(v.t) })
	}
	if c, ok := key.(cellKey); ok {
		t := c.sym.Type
		return fs.atEntry(func() *ir.Value { return fs.newCell(t, fs.zero(t)) })
	}
	return fs.zeroAtEntry(fs.varType(key))
}

// envPrologue reads the environment parameter of a lambda. Each captured cell becomes the
// current cell of its symbol, and a held Me becomes the lambda's Me.
func (fs *fnState) envPrologue(env *ir.Value) {
	l, p := fs.l, fs.proc
	c := l.closures()
	if len(c.caps[p]) == 0 && !c.me[p] {
		return
	}
	h := l.envHeap(p)
	for i, s := range c.caps[p] {
		fs.useCell(s, fs.sget(h, env, i))
	}
	if c.me[p] {
		fs.envMe = fs.sget(h, env, len(c.caps[p]))
		fs.meType = l.meType(p)
	}
}

// cellPrologue moves each captured parameter into a new cell holding its incoming value. It
// runs after copyInParams, so the cell of a TYPE parameter holds the copy. Locals and the
// result get their cells from their Dim or, on a path without one, at entry (keyZero).
func (fs *fnState) cellPrologue() {
	if fs.proc == nil {
		return
	}
	for _, s := range fs.proc.Params {
		if fs.owned(s) {
			fs.useCell(s, fs.newCell(s.Type, fs.readVar(s)))
		}
	}
}

// closure lowers a lambda expression to struct.new Closure(fid, env) (Part 0 P4a §8.2). The
// environment holds the creator's current cell of every captured symbol and Me when needed; a
// lambda that needs neither gets a null environment.
func (fs *fnState) closure(e *ast.LambdaExpr) (*ir.Value, types.Type) {
	l := fs.l
	p := l.info.Lambdas[e]
	if p == nil || l.funcs[p] == nil {
		panic(internalf("lambda at line %d has no IR function", e.Span().Start.Line))
	}
	c := l.closures()
	root := l.envRoot()
	var env *ir.Value
	if len(c.caps[p]) == 0 && !c.me[p] && !e.Async {
		env = fs.dop(ir.OpConstNull, ir.Ref(root), root)
	} else {
		h := l.envHeap(p)
		var vals []*ir.Value
		for _, s := range c.caps[p] {
			if !fs.inCell(s) {
				panic(internalf("%s captures %s, which has no cell in %s", p.IRName(), s.Name, fs.f.Name))
			}
			vals = append(vals, fs.readVar(cellKey{s}))
		}
		if c.me[p] {
			me, t := fs.me()
			vals = append(vals, fs.convert(me, t, l.meType(p)))
		}
		env = fs.refTo(fs.dop(ir.OpStructNew, ir.Ref(h), h, vals...), root)
	}
	ch := l.closureHeap()
	return fs.dop(ir.OpStructNew, ir.Ref(ch), ch, fs.i32(int64(c.fid[p])), env), p.Sig
}

// lambdaBody lowers the body of a lambda: the statements of a multi-line lambda or of a
// single-line Sub, or the expression of a single-line Function, which is stored in the result
// like a Return under the lambda's own statement id.
func (fs *fnState) lambdaBody() {
	l := fs.l
	e := l.closures().expr[fs.proc]
	if e.Expr == nil {
		fs.stmts(e.Body)
		return
	}
	if _, ok := l.initIDs[e]; !ok {
		// A lambda in a generic instance is a clone that assignStmtIDs never visited.
		l.initIDs[e] = l.m.AddStmt(l.stmtInfo(e))
	}
	fs.markInit(e)
	res := fs.proc.Result
	if res == nil {
		panic(internalf("lambda %s has no result", fs.proc.IRName()))
	}
	v, t := fs.exprT(e.Expr)
	if res.Type.Kind() == types.Struct {
		fs.assignStruct(fs.symLval(res), v)
		return
	}
	fs.store(res, fs.convert(v, t, res.Type))
}

// closureCall lowers a call of a function value (CallClosure). The value is evaluated and
// checked for Nothing first (error 91, P4a-16), like the receiver of a member call. Then come
// the arguments in parameter order and the call of $call_<k>. Lambda parameters are ByVal, so
// nothing is copied back.
func (fs *fnState) closureCall(c *sema.Call) (*ir.Value, types.Type) {
	clo, t := fs.object(c.Recv)
	sig, ok := t.(*types.Signature)
	if !ok {
		panic(internalf("call of a %s value", t))
	}
	args := []*ir.Value{clo}
	for i, p := range sig.Params {
		if i >= len(c.Args) || c.Args[i] == nil {
			panic(internalf("argument %d of a closure call is missing", i+1))
		}
		v, at := fs.exprT(c.Args[i])
		args = append(args, fs.convert(v, at, p.Type))
	}
	call := fs.callFunc(fs.l.closureDispatcher(sig), args...)
	if sig.Result == nil || sig.Result.Kind() == types.Void {
		return nil, types.TVoid
	}
	return call, sig.Result
}
