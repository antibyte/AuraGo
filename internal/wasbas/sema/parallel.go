package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Parallel For (threads design section 2.3). The bounds are checked in the
// enclosing procedure; the body is checked as a procedure of its own (role
// RoleParallel, Parent = the enclosing procedure), like a lambda but without
// marking the captured variables, so that the variables of the parent stay
// unboxed. The rules are applied by the finisher (threadRules) once every
// body and every call target is known:
//
//	WB2606 an exit out of the body, or a lambda in it
//	WB2607 a write that is not a body variable, an inner For variable, a
//	       reduction or a row element a(v, ...)
//	WB2608 a loop variable that is not Integer or Long
//	WB2609 a written array used in any other way than a(v, ...)
//
// The finisher also fills the ParKind of the loop (Captures, Arrays,
// Reductions, Locals, Reads).

// inspectBody visits the statements of a body in order.
func inspectBody(body []ast.Stmt, f func(ast.Node) bool) {
	for _, s := range body {
		ast.Inspect(s, f)
	}
}

// parallelFor checks "Parallel For". A QB file gets WB4103 and the loop is
// checked as a plain For.
func (c *checker) parallelFor(s *ast.ForStmt) {
	var vt types.Type
	if s.Var != nil {
		vt = c.forVar(s)
	}
	for _, x := range []ast.Expr{s.Start, s.End, s.Step} {
		if x == nil {
			continue
		}
		if t := c.expr(x); t != nil && vt != nil {
			c.coerce(x, t, vt, ctxConvert)
		}
	}
	if vt != nil && vt.Kind() != types.Integer && vt.Kind() != types.Long {
		c.report("WB2608", parallelWord(s))
	}
	st, stmtCall, compound := c.save(), c.stmtCall, c.compound
	c.stmtCall, c.compound = false, false
	p := &Proc{Role: RoleParallel, Parent: c.proc, Module: c.cur, Me: c.proc.Me, Name: "$par", Body: s.Body,
		Labels: c.proc.Labels, Result: c.proc.Result, Sig: &types.Signature{Result: types.TVoid}}
	p.Decl = &ast.ProcDecl{Base: s.Base, Name: &ast.Ident{Base: ast.Base{S: parallelWord(s)}, Name: p.Name}, Body: s.Body}
	c.proc = p
	c.openScope(s.S)
	c.procScope = c.scope
	c.stmts(s.Body)
	c.restore(st)
	c.stmtCall, c.compound = stmtCall, compound
	c.info.Parallel[s] = &ParKind{Loop: s, Proc: p}
	c.prog.Threads = true
}

// parallelWord is the span of the word "Parallel" that starts the loop.
func parallelWord(s *ast.ForStmt) source.Span { return keywordSpan(s.S, len("Parallel")) }

// parWriteKind says how a write site was written.
type parWriteKind uint8

const (
	parAssign parWriteKind = iota // an assignment
	parFor                        // the control variable of an inner For or For Each
	parOther                      // ReDim, Erase, Input, Read or a ByRef argument
)

// parWrite is one write site of the loop body.
type parWrite struct {
	node   ast.Node // the statement
	target ast.Expr
	kind   parWriteKind
	assign *ast.AssignStmt
	root   *Symbol
	obj    bool
	bad    bool
	byRef  bool    // a ByRef argument
	arrRef bool    // a ByRef argument that is an array element (WB2609)
	red    *parRed // set for a reduction candidate
}

// parRed describes the reduction form of one assignment.
type parRed struct {
	class   string // "sum", "mul", "min" or "max"
	operand *ast.Ident
}

// parallelRules applies the rules of section 2.3 to loop kind k and fills its
// fields.
func (c *checker) parallelRules(k *ParKind) {
	s, p := k.Loop, k.Proc
	if s.Var == nil {
		return
	}
	vsym := c.info.Uses[s.Var]
	if vsym == nil {
		return
	}
	word := parallelWord(s)
	rel := []diag.Related{{Span: word, Message: "this loop runs in parallel"}}
	place := func(code diag.Code, at source.Span, kv ...string) {
		d := diag.New(code, at, kv...)
		d.Related = rel
		c.add(d)
	}

	// placeStale reports a variable that the loop owns and a called procedure
	// reads at span read.
	placeStale := func(at source.Span, sym *Symbol, read source.Span) {
		d := diag.New("WB2607", at, "name", sym.Name, "arr", "a", "var", vsym.Name)
		d.Related = append([]diag.Related{{Span: read, Message: "'" + sym.Name + "' is read here by a procedure that the loop calls"}}, rel...)
		c.add(d)
	}

	c.parExits(s, place)

	// Write sites.
	var writes []*parWrite
	forVars := map[*Symbol]bool{}
	forNode := map[*Symbol]ast.Node{}
	var locals []*Symbol
	inspectBody(s.Body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.LambdaExpr:
			return false
		case *ast.AssignStmt:
			writes = append(writes, &parWrite{node: n, target: n.Target, kind: parAssign, assign: n})
		case *ast.ReDimStmt:
			for _, it := range n.Items {
				writes = append(writes, &parWrite{node: n, target: it.Name, kind: parOther})
			}
		case *ast.EraseStmt:
			for _, id := range n.Names {
				writes = append(writes, &parWrite{node: n, target: id, kind: parOther})
			}
		case *ast.ForStmt:
			if n.Var != nil {
				writes = append(writes, &parWrite{node: n, target: n.Var, kind: parFor})
			}
		case *ast.ForEachStmt:
			if n.Var != nil {
				writes = append(writes, &parWrite{node: n, target: n.Var, kind: parFor})
			}
		case *ast.InputStmt:
			for _, x := range n.Targets {
				writes = append(writes, &parWrite{node: n, target: x, kind: parOther})
			}
		case *ast.LineInputStmt:
			writes = append(writes, &parWrite{node: n, target: n.Target, kind: parOther})
		case *ast.ReadStmt:
			for _, x := range n.Targets {
				writes = append(writes, &parWrite{node: n, target: x, kind: parOther})
			}
		}
		if call := c.info.Calls[n]; call != nil {
			for i, out := range call.ByRefOut {
				if out && i < len(call.Args) && call.Args[i] != nil {
					writes = append(writes, &parWrite{node: n, target: call.Args[i], kind: parOther, byRef: true})
				}
			}
		}
		return true
	})

	// Classification of every write.
	var arrays []*Symbol
	arrayKnown := map[*Symbol]bool{}
	reds := map[*Symbol][]*parWrite{}
	var redOrder []*Symbol
	badSym := map[*Symbol]bool{}
	for _, w := range writes {
		w.root, w.obj = c.writeChain(w.target, p.Me)
		if w.root == nil {
			continue
		}
		if c.parLocal(w.root, p) {
			continue
		}
		switch {
		case w.obj || w.root.Kind == SymMember || w.root.Storage == StorageStatic:
			// Fields, Shared members and Statics are not plain variables
			// for the lowering: no reduction, array or For variable.
			w.bad = true
		case w.byRef:
			if c.parElement(w.target) {
				w.arrRef = true
			} else {
				w.bad = true
			}
		case w.kind == parFor:
			if id, ok := w.target.(*ast.Ident); ok && c.info.Uses[id] == w.root && w.root != vsym && w.root.Kind == SymVar {
				if !forVars[w.root] {
					forVars[w.root] = true
					forNode[w.root] = w.node
					locals = append(locals, w.root)
				}
			} else {
				w.bad = true
			}
		case w.kind != parAssign:
			w.bad = true
		default:
			if arr := c.parRow(w.target, w.root, vsym); arr != nil {
				if !arrayKnown[arr] {
					arrayKnown[arr] = true
					arrays = append(arrays, arr)
				}
			} else if r := c.parReduction(w, vsym); r != nil {
				w.red = r
				if reds[w.root] == nil {
					redOrder = append(redOrder, w.root)
				}
				reds[w.root] = append(reds[w.root], w)
			} else {
				w.bad = true
			}
		}
		if w.bad || w.arrRef {
			badSym[w.root] = true
		}
	}

	// A reduction variable must be combined in one way only and be read
	// nowhere else, in the body or in the code it calls.
	w := &threadWalk{c: c, root: p, loop: true, seen: map[*Proc]bool{}, via: map[*Proc]hop{}, members: map[*types.Member]bool{},
		reads: map[*Symbol]bool{}, calleeReads: map[*Symbol]bool{}, calleeUse: map[*Symbol]source.Span{}, calleeReadAt: map[*Symbol]source.Span{}}
	w.run()
	uses := map[*Symbol]int{}
	inspectBody(s.Body, func(n ast.Node) bool {
		if id, ok := n.(*ast.Ident); ok {
			if sym := c.info.Uses[id]; sym != nil {
				uses[sym]++
			}
		}
		return true
	})
	var reductions []Reduction
	for _, sym := range redOrder {
		list := reds[sym]
		ok := !badSym[sym] && sym != vsym && !w.calleeReads[sym] && !forVars[sym] && !arrayKnown[sym]
		accounted := 0
		class := list[0].red.class
		for _, wr := range list {
			accounted++
			if wr.red.operand != nil {
				accounted++
			}
			if wr.red.class != class {
				ok = false
			}
		}
		if uses[sym] != accounted {
			ok = false
		}
		if !ok {
			for _, wr := range list {
				wr.bad = true
			}
			continue
		}
		r := Reduction{Sym: sym}
		switch class {
		case "sum":
			r.Op = ast.AssignAdd
		case "mul":
			r.Op = ast.AssignMul
		default:
			r.Name = class
		}
		reductions = append(reductions, r)
	}

	// WB2607 at every bad write.
	arrName := "a"
	if len(arrays) > 0 {
		arrName = arrays[0].Name
	}
	for _, wr := range writes {
		if wr.arrRef {
			place("WB2609", wr.target.Span(), "arr", wr.root.Name, "var", vsym.Name)
		}
		if wr.bad {
			if at, ok := w.calleeReadAt[wr.root]; ok && wr.root.Storage == StorageGlobal && wr.root.Kind == SymVar {
				// A reduction variable that a called procedure reads.
				placeStale(wr.node.Span(), wr.root, at)
				continue
			}
			place("WB2607", wr.node.Span(), "name", wr.root.Name, "arr", arrName, "var", vsym.Name)
		}
	}

	// A call that changes an outer object: its receiver chain starts at a
	// variable that is not declared in the body.
	seenRecv := map[recvKey]bool{}
	inspectBody(s.Body, func(n ast.Node) bool {
		if _, ok := n.(*ast.LambdaExpr); ok {
			return false
		}
		for _, rc := range c.recvCalls(n) {
			root := c.recvRoot(rc.call, p.Me)
			key := recvKey{rc.call.Recv, rc.call.Member}
			if root == nil || c.parLocal(root, p) || seenRecv[key] || !c.callChanges(rc.call, rc.acc) {
				continue
			}
			seenRecv[key] = true
			place("WB2607", n.Span(), "name", root.Name, "arr", arrName, "var", vsym.Name)
		}
		return true
	})

	// A module-level loop variable or inner For variable that a called
	// procedure reads: the body works on private stand-ins, so the procedure
	// would see a stale value. Reduction variables are reported above.
	if at, ok := w.calleeReadAt[vsym]; ok && vsym.Storage == StorageGlobal && s.Var != nil {
		placeStale(s.Var.Span(), vsym, at)
	}
	for _, sym := range locals {
		if at, ok := w.calleeReadAt[sym]; ok && sym.Storage == StorageGlobal {
			placeStale(forNode[sym].Span(), sym, at)
		}
	}

	c.parArrayUses(s, arrays, vsym, place)
	for _, a := range arrays {
		if at, ok := w.calleeUse[a]; ok {
			place("WB2609", at, "arr", a.Name, "var", vsym.Name)
		}
	}

	k.Arrays, k.Reductions, k.Locals = arrays, reductions, locals
	k.Captures = c.parCaptures(s, p, vsym, arrays, locals)
	skip := map[*Symbol]bool{vsym: true}
	for _, sym := range arrays {
		skip[sym] = true
	}
	for _, sym := range locals {
		skip[sym] = true
	}
	for _, r := range reductions {
		skip[r.Sym] = true
	}
	for _, sym := range w.readList() {
		if !skip[sym] {
			k.Reads = append(k.Reads, sym)
		}
	}

	// WB2601-2605 findings of the walk and of the copy rule, at the word.
	finds := w.findings
	for _, sym := range k.Captures {
		finds = append(finds, c.copyFinding(sym, "'"+sym.Name+"' is used by the loop"))
	}
	for _, sym := range arrays {
		finds = append(finds, c.copyFinding(sym, "'"+sym.Name+"' is used by the loop"))
	}
	for _, sym := range k.Reads {
		finds = append(finds, c.copyFinding(sym, "'"+sym.Name+"' is read by thread code"))
	}
	for _, f := range finds {
		if f.code == "" {
			continue
		}
		d := diag.New(f.code, word, f.kv...)
		d.Related = f.related
		c.add(d)
	}
}

// copyFinding is the WB2605 finding of symbol sym when its type cannot be
// copied to a thread; the code is empty otherwise.
func (c *checker) copyFinding(sym *Symbol, what string) finding {
	t := sym.Type
	if t == nil || t.Kind() == types.Void || c.copyable(t) {
		return finding{}
	}
	return finding{code: "WB2605", kv: []string{"type", t.String()}, related: []diag.Related{{Span: sym.Decl, Message: what}}}
}

// parLocal reports whether sym is a variable declared in the body of loop p,
// or in the body of a loop nested in it.
func (c *checker) parLocal(sym *Symbol, p *Proc) bool {
	if sym.Storage != StorageLocal || (sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult) {
		return false
	}
	for q := sym.Proc; q != nil; q = q.Parent {
		if q == p {
			return true
		}
	}
	return false
}

// parRow returns the array when target is a row element a(v, ...) with the
// bare loop variable as first index, optionally followed by TYPE fields.
func (c *checker) parRow(target ast.Expr, root, vsym *Symbol) *Symbol {
	if _, ok := root.Type.(*types.ArrayType); !ok {
		return nil
	}
	x := target
	for {
		switch t := x.(type) {
		case *ast.ParenExpr:
			x = t.X
			continue
		case *ast.SelectorExpr:
			if c.info.Fields[t] != nil {
				x = t.X
				continue
			}
		}
		break
	}
	ce, ok := x.(*ast.CallExpr)
	if !ok || c.info.Indexes[ce] == nil || len(ce.Args) == 0 {
		return nil
	}
	if _, ok := ce.Fun.(*ast.Ident); !ok {
		return nil
	}
	if id, ok := ce.Args[0].(*ast.Ident); !ok || c.info.Uses[id] != vsym {
		return nil
	}
	return root
}

// parReduction recognises the reduction forms of section 2.3 for the
// assignment of w, or returns nil.
func (c *checker) parReduction(w *parWrite, vsym *Symbol) *parRed {
	sym, as := w.root, w.assign
	id, ok := as.Target.(*ast.Ident)
	if !ok || c.info.Uses[id] != sym || sym == vsym || !types.IsNumeric(sym.Type) {
		return nil
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		return nil
	}
	if sym.Param != nil && sym.Param.ByRef {
		return nil
	}
	same := func(x ast.Expr) *ast.Ident {
		if i, ok := x.(*ast.Ident); ok && c.info.Uses[i] == sym {
			return i
		}
		return nil
	}
	// An integer variable combines integer operands only: each chunk rounds a
	// fractional operand on its own, so the result would differ from the
	// sequential loop.
	intOK := func(operand ast.Expr) bool {
		if !types.IsInteger(sym.Type) {
			return true
		}
		t := c.info.Types[operand]
		return t != nil && types.IsInteger(t)
	}
	switch as.Op {
	case ast.AssignAdd, ast.AssignSub:
		if !intOK(as.Value) {
			return nil
		}
		return &parRed{class: "sum"}
	case ast.AssignMul:
		if !intOK(as.Value) {
			return nil
		}
		return &parRed{class: "mul"}
	case ast.Assign:
		switch v := as.Value.(type) {
		case *ast.BinaryExpr:
			if i := same(v.X); i != nil && v.Op == ast.BinAdd && intOK(v.Y) {
				return &parRed{class: "sum", operand: i}
			}
			if i := same(v.X); i != nil && v.Op == ast.BinMul && intOK(v.Y) {
				return &parRed{class: "mul", operand: i}
			}
		case *ast.CallExpr:
			call := c.info.Calls[v]
			if call == nil || call.Kind != CallBuiltin || call.Builtin == nil || len(v.Args) != 2 {
				return nil
			}
			name := strings.ToLower(call.Builtin.Name)
			if i := same(v.Args[0]); i != nil && (name == "min" || name == "max") && intOK(v.Args[1]) {
				return &parRed{class: name, operand: i}
			}
		}
	}
	return nil
}

// parExits reports the exits out of the loop body and the lambdas in it
// (WB2606).
func (c *checker) parExits(s *ast.ForStmt, place func(diag.Code, source.Span, ...string)) {
	covered := map[ast.Node]bool{}
	labels := map[string]bool{}
	cover := func(n ast.Node, kinds ...ast.BlockKind) {
		ast.Inspect(n, func(m ast.Node) bool {
			var k ast.BlockKind
			switch m := m.(type) {
			case *ast.LambdaExpr:
				return false
			case *ast.ExitStmt:
				k = m.Kind
			case *ast.ContinueStmt:
				k = m.Kind
			default:
				return true
			}
			for _, want := range kinds {
				if k == want {
					covered[m] = true
				}
			}
			return true
		})
	}
	inspectBody(s.Body, func(n ast.Node) bool {
		if l, ok := n.(*ast.LabelStmt); ok {
			labels[fold(l.Name)] = true
		}
		return true
	})
	inspectBody(s.Body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.ForStmt, *ast.ForEachStmt:
			cover(n, ast.BlockFor)
		case *ast.DoStmt:
			cover(n, ast.BlockDo)
		case *ast.WhileStmt:
			cover(n, ast.BlockWhile)
		case *ast.SelectStmt:
			cover(n, ast.BlockSelect)
		case *ast.TryStmt:
			cover(n, ast.BlockTry)
		case *ast.LambdaExpr:
			what := "Function"
			if n.Sub {
				what = "Sub"
			}
			place("WB2606", n.S, "stmt", what)
			return false
		case *ast.ExitStmt:
			if !covered[n] {
				place("WB2606", n.S, "stmt", "Exit "+n.Kind.Title())
			}
		case *ast.ContinueStmt:
			if !covered[n] {
				place("WB2606", n.S, "stmt", "Continue "+n.Kind.Title())
			}
		case *ast.ReturnStmt:
			place("WB2606", n.S, "stmt", "Return")
		case *ast.EndStmt:
			place("WB2606", n.S, "stmt", "End")
		case *ast.GoToStmt:
			if n.Label != nil && !labels[fold(n.Label.Name)] {
				place("WB2606", n.S, "stmt", "GoTo")
			}
		case *ast.GoSubStmt:
			place("WB2606", n.S, "stmt", "GoSub")
		}
		return true
	})
}

// parArrayUses reports WB2609 for every use of a written array other than
// a(v, ...) and LBound or UBound with a constant dimension of 2 or more.
func (c *checker) parArrayUses(s *ast.ForStmt, arrays []*Symbol, vsym *Symbol, place func(diag.Code, source.Span, ...string)) {
	if len(arrays) == 0 {
		return
	}
	written := map[*Symbol]bool{}
	for _, a := range arrays {
		written[a] = true
	}
	arrayOf := func(x ast.Expr) *Symbol {
		if id, ok := x.(*ast.Ident); ok {
			if sym := c.info.Uses[id]; written[sym] {
				return sym
			}
		}
		return nil
	}
	handled := map[ast.Node]bool{}
	inspectBody(s.Body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.LambdaExpr:
			return false
		case *ast.ReDimStmt:
			for _, it := range n.Items {
				handled[it.Name] = true
			}
		case *ast.EraseStmt:
			for _, id := range n.Names {
				handled[id] = true
			}
		case *ast.CallExpr:
			if a := arrayOf(n.Fun); a != nil && c.info.Indexes[n] != nil {
				handled[n.Fun] = true
				var first *ast.Ident
				if len(n.Args) > 0 {
					first, _ = n.Args[0].(*ast.Ident)
				}
				if first == nil || c.info.Uses[first] != vsym {
					place("WB2609", n.S, "arr", a.Name, "var", vsym.Name)
				}
				break
			}
			if call := c.info.Calls[n]; call != nil && call.Kind == CallBuiltin && call.Builtin != nil && len(n.Args) == 2 {
				name := strings.ToLower(call.Builtin.Name)
				if a := arrayOf(n.Args[0]); a != nil && (name == "lbound" || name == "ubound") {
					if cv, ok := c.info.Consts[n.Args[1]]; ok && cv.I >= 2 {
						handled[n.Args[0]] = true
					}
				}
			}
		case *ast.Ident:
			if a := arrayOf(n); a != nil && !handled[n] {
				place("WB2609", n.S, "arr", a.Name, "var", vsym.Name)
			}
		}
		return true
	})
}

// parCaptures lists the variables of the enclosing procedures that the body
// uses, in source order: locals, parameters and results (read by value), the
// reduction variables (their value before the loop) and Me. The loop
// variable, the inner For variables and the written arrays are not captures.
// Symbol.Captured stays unset.
func (c *checker) parCaptures(s *ast.ForStmt, p *Proc, vsym *Symbol, arrays, locals []*Symbol) []*Symbol {
	skip := map[*Symbol]bool{vsym: true}
	for _, a := range arrays {
		skip[a] = true
	}
	for _, l := range locals {
		skip[l] = true
	}
	var out []*Symbol
	add := func(sym *Symbol) {
		if sym == nil || skip[sym] {
			return
		}
		skip[sym] = true
		out = append(out, sym)
	}
	inspectBody(s.Body, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.Ident:
			sym := c.info.Uses[n]
			if sym == nil || sym.Proc == nil || sym == sym.Proc.Me {
				break
			}
			switch sym.Kind {
			case SymVar, SymParam, SymResult:
			default:
				return true
			}
			if sym.Storage == StorageGlobal || sym.Storage == StorageStatic || !encloses(sym.Proc, p) {
				return true
			}
			add(sym)
		case *ast.MeExpr, *ast.MyBaseExpr:
			p.UsesMe = true
			add(p.Me)
		}
		if c.usesMe(n) {
			p.UsesMe = true
			add(p.Me)
		}
		return true
	})
	return out
}

// numberParallel names the body procedure of loop kind k "$par<K>".
func numberParallel(k *ParKind) {
	k.Proc.Name = "$par" + strconv.Itoa(k.K)
	if k.Proc.Decl != nil && k.Proc.Decl.Name != nil {
		k.Proc.Decl.Name.Name = k.Proc.Name
	}
}

// parElement reports whether target is an array element, optionally followed
// by TYPE fields.
func (c *checker) parElement(target ast.Expr) bool {
	x := target
	for {
		switch t := x.(type) {
		case *ast.ParenExpr:
			x = t.X
			continue
		case *ast.SelectorExpr:
			if c.info.Fields[t] != nil {
				x = t.X
				continue
			}
		}
		break
	}
	ce, ok := x.(*ast.CallExpr)
	return ok && c.info.Indexes[ce] != nil
}
