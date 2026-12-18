package sema

import (
	"sort"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Thread starts (threads design section 2.1). "Thread F(args)" is checked as
// the plain call F(args); the call must be a module-level Function or Sub
// without ByRef parameters (WB2601). The start has the type Thread(Of R) of
// the threads prelude, with R the result of F, or Boolean for a Sub. QB files
// reject the form with WB4103.

// threadState is the thread part of the checker: voidCall is the call of the
// thread start being checked, which may be a Sub although it stands in an
// expression position.
type threadState struct {
	voidCall ast.Node
	copyMemo map[types.Type]bool
	changing map[*Proc]bool // member procedures that change their own object
}

func init() {
	finishers = append(finishers, (*checker).threadRules)
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).threadExpr}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).threadStmt}, stmtHandlers...)
}

// threadExpr checks "Thread F(args)" in an expression.
func (c *checker) threadExpr(e ast.Expr) (types.Type, bool) {
	te, ok := e.(*ast.ThreadExpr)
	if !ok {
		return nil, false
	}
	return c.threadStart(te, te.Call), true
}

// threadStmt checks "Thread F(args)" as a statement; the handle is dropped.
func (c *checker) threadStmt(s ast.Stmt) bool {
	ts, ok := s.(*ast.ThreadStmt)
	if !ok {
		return false
	}
	c.threadStart(ts, ts.Call)
	return true
}

// threadStart checks the start node (a ThreadExpr or ThreadStmt) with the call
// expression call. It records Info.Threads and Program.Threads and returns the
// Thread(Of R) instance type, or nil after an error. A failure of the call
// itself is reported by the call checker; WB2601 follows only for a call that
// checked but is not a module-level procedure.
func (c *checker) threadStart(node ast.Node, call ast.Expr) types.Type {
	if c.qbAt(node.Span()) {
		c.report("WB4103", node.Span(), "feature", "Thread")
		return nil
	}
	ce, ok := call.(*ast.CallExpr)
	if !ok {
		return nil
	}
	c.voidCall, c.stmtCall = ce, true
	t := c.expr(ce)
	c.voidCall, c.stmtCall = nil, false
	if t == nil {
		return nil
	}
	rec := c.info.Calls[ce]
	if rec == nil || !threadTarget(rec) {
		c.report("WB2601", node.Span())
		return nil
	}
	r := rec.Result
	if r == nil || r.Kind() == types.Void {
		r = types.TBoolean
	}
	tmpl := c.threadTemplate()
	if tmpl == nil {
		c.internal(node.Span(), "the threads prelude is missing")
		return nil
	}
	in := c.instantiate(tmpl, []types.Type{r}, node.Span())
	if in == nil || in.class == nil {
		return nil
	}
	c.info.Threads[node] = &ThreadStart{Call: rec, Type: in.class.Type}
	c.prog.Threads = true
	return in.class.Type
}

// threadTarget reports whether rec is a call of a module-level procedure
// without ByRef parameters.
func threadTarget(rec *Call) bool {
	if rec.Kind != CallUser || rec.Proc == nil || rec.Proc.Role != RoleModule || rec.Proc.Sig == nil {
		return false
	}
	for _, p := range rec.Proc.Sig.Params {
		if p.ByRef {
			return false
		}
	}
	return true
}

// threadTemplate is the generic class Thread(Of R) of the threads prelude.
func (c *checker) threadTemplate() *template {
	for _, m := range c.preludeMods {
		if m.Name == "threads" {
			return c.templates[m]["thread"]
		}
	}
	return nil
}

// The thread rules (threads design section 2.4). Thread code is the call graph
// of a thread procedure: it follows user calls, methods (virtual calls to every
// override, interface calls to every implementation), constructors with their
// field initializers, property accessors and, through ast.Inspect, the lambdas
// inside the visited bodies. The rules are checked once per procedure and the
// findings are reported at every start of it, at the Thread word:
//
//	WB2602 a write to a module-level variable, Shared member or Static
//	WB2603 a statement or builtin that only the main program may use
//	WB2604 a Thread start
//	WB2605 a parameter, result or read global that cannot be copied
//
// Prelude procedures are exempt from WB2602 only. The pass also numbers the
// kinds (one per distinct thread procedure, in source order) and fills
// Info.Threads and Program.ParKinds.

// mainOnlyWB lists the wb imports that only the main program may call.
var mainOnlyWB = map[string]bool{
	"input_line": true, "inkey": true, "cls": true, "locate": true, "color": true,
	"width": true, "end": true, "sleep": true, "timer": true,
}

// finding is one rule violation of a kind: the code with its arguments, the
// offending place and the call chain that leads to it.
type finding struct {
	code    diag.Code
	kv      []string
	related []diag.Related
}

// threadWalk is the walk over the call graph of one thread procedure.
type threadWalk struct {
	c        *checker
	root     *Proc
	seen     map[*Proc]bool
	via      map[*Proc]hop
	queue    []*Proc
	cur      *Proc
	members  map[*types.Member]bool
	reads    map[*Symbol]bool
	findings []finding
	// loop marks the walk of a Parallel For body: the writes of the body itself
	// are classified by the loop rules (WB2607), not reported as WB2602.
	// calleeReads holds the globals that procedures other than the root read.
	loop        bool
	calleeReads map[*Symbol]bool
	// calleeUse is the first use (read or write) of a global in a procedure
	// other than the root.
	calleeUse map[*Symbol]source.Span
	// calleeReadAt is the first read of a global in a procedure other than the
	// root; recvSeen keeps one finding per receiver of a changing call.
	calleeReadAt map[*Symbol]source.Span
	recvSeen     map[recvKey]bool
}

// hop says from where a procedure was first reached.
type hop struct {
	from *Proc
	span source.Span
}

// threadRules is the finisher: it numbers the kinds, walks each thread
// procedure once and reports the findings at the starts.
func (c *checker) threadRules() {
	starts := c.sortedThreadStarts()
	if len(starts) == 0 {
		return
	}
	kinds := map[*Proc]*ParKind{}
	finds := map[*ParKind][]finding{}
	for _, n := range starts {
		if loop, ok := n.(*ast.ForStmt); ok {
			k := c.info.Parallel[loop]
			k.K = len(c.prog.ParKinds) + 1
			c.prog.ParKinds = append(c.prog.ParKinds, k)
			numberParallel(k)
			c.parallelRules(k)
			continue
		}
		ts := c.info.Threads[n]
		p := ts.Call.Proc
		k := kinds[p]
		if k == nil {
			k = &ParKind{K: len(c.prog.ParKinds) + 1, Proc: p}
			kinds[p] = k
			c.prog.ParKinds = append(c.prog.ParKinds, k)
			w := &threadWalk{c: c, root: p, seen: map[*Proc]bool{}, via: map[*Proc]hop{}, members: map[*types.Member]bool{}, reads: map[*Symbol]bool{}}
			w.run()
			k.Reads = w.readList()
			finds[k] = append(w.findings, c.copyFindings(p, k.Reads)...)
		}
		ts.Kind = k
		for _, f := range finds[k] {
			d := diag.New(f.code, n.Span(), f.kv...)
			d.Related = f.related
			c.add(d)
		}
	}
}

// sortedThreadStarts lists the checked thread starts and Parallel For loops
// in source order: the file order of Program.Modules, then the offset.
func (c *checker) sortedThreadStarts() []ast.Node {
	rank := map[int]int{}
	for i, m := range c.prog.Modules {
		if m.File != nil && m.File.Source != nil {
			rank[m.File.Source.ID] = i
		}
	}
	var out []ast.Node
	for n := range c.info.Threads {
		out = append(out, n)
	}
	for loop := range c.info.Parallel {
		out = append(out, loop)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i].Span().Start, out[j].Span().Start
		if ra, rb := rank[a.File], rank[b.File]; ra != rb {
			return ra < rb
		}
		return a.Offset < b.Offset
	})
	return out
}

// run walks the call graph from the root procedure.
func (w *threadWalk) run() {
	w.seen[w.root] = true
	w.queue = append(w.queue, w.root)
	for len(w.queue) > 0 {
		p := w.queue[0]
		w.queue = w.queue[1:]
		w.cur = p
		if p.BaseCall != nil {
			w.call(p.BaseCall, p.Decl.S, accAny)
		}
		for _, s := range p.Body {
			ast.Inspect(s, w.visit)
		}
	}
}

// follow queues procedure p, reached by a call at span from the current one.
func (w *threadWalk) follow(p *Proc, span source.Span) {
	if p == nil || w.seen[p] {
		return
	}
	w.seen[p] = true
	w.via[p] = hop{from: w.cur, span: span}
	w.queue = append(w.queue, p)
}

// readList is the globals and Shared members the walked code reads, in symbol
// order, without the module state of the threads prelude.
func (w *threadWalk) readList() []*Symbol {
	var out []*Symbol
	for s := range w.reads {
		out = append(out, s)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}

// find records a violation at node n of the current procedure, with the call
// chain from the root.
func (w *threadWalk) find(code diag.Code, n ast.Node, what string, kv ...string) {
	rel := []diag.Related{{Span: n.Span(), Message: what}}
	for q := w.cur; q != w.root && q != nil; {
		h := w.via[q]
		if h.from == nil {
			break
		}
		rel = append(rel, diag.Related{Span: h.span, Message: "'" + q.Name + "' is called from '" + h.from.Name + "'"})
		q = h.from
	}
	w.findings = append(w.findings, finding{code: code, kv: kv, related: rel})
}

// visit is the ast.Inspect callback of one body.
func (w *threadWalk) visit(n ast.Node) bool {
	info := w.c.info
	switch n := n.(type) {
	case *ast.ThreadExpr, *ast.ThreadStmt:
		w.find("WB2604", n, "A thread is started here")
		return false
	case *ast.InputStmt:
		w.mainOnly(n, "Input")
		for _, x := range n.Targets {
			w.write(x, n)
		}
	case *ast.LineInputStmt:
		w.mainOnly(n, "Line Input")
		w.write(n.Target, n)
	case *ast.EndStmt:
		w.mainOnly(n, "End")
	case *ast.ReadStmt:
		w.mainOnly(n, "Read")
		for _, x := range n.Targets {
			w.write(x, n)
		}
	case *ast.RestoreStmt:
		w.mainOnly(n, "Restore")
	case *ast.AssignStmt:
		w.write(n.Target, n)
	case *ast.ReDimStmt:
		for _, it := range n.Items {
			w.write(it.Name, n)
		}
	case *ast.EraseStmt:
		for _, id := range n.Names {
			w.write(id, n)
		}
	case *ast.ForStmt:
		if n.Var != nil {
			w.write(n.Var, n)
		}
	case *ast.ForEachStmt:
		if n.Var != nil {
			w.write(n.Var, n)
		}
		if fe := info.ForEach[n]; fe != nil {
			if fe.Count != nil {
				w.call(fe.Count, n.S, accAny)
			}
			if fe.Item != nil {
				w.call(fe.Item, n.S, accAny)
			}
		}
	case *ast.Ident:
		if sym := info.Uses[n]; sym != nil {
			w.read(sym, n.Span())
		}
	}
	if call := info.Calls[n]; call != nil {
		w.call(call, n.Span(), accAny)
		for i, out := range call.ByRefOut {
			if out && i < len(call.Args) && call.Args[i] != nil {
				w.write(call.Args[i], n)
			}
		}
	}
	for _, rc := range w.c.recvCalls(n) {
		w.receiver(rc)
	}
	if e, ok := n.(ast.Expr); ok {
		if ref := info.Members[e]; ref != nil && ref.Sym != nil {
			w.read(ref.Sym, e.Span())
		}
		if pr := info.Props[e]; pr != nil {
			if pr.Get != nil {
				w.call(pr.Get, e.Span(), accGet)
			}
			if pr.Set != nil {
				w.call(pr.Set, e.Span(), accSet)
			}
		}
	}
	return true
}

// mainOnly records a statement that only the main program may use (WB2603).
func (w *threadWalk) mainOnly(n ast.Node, name string) {
	w.find("WB2603", n, "'"+name+"' is used here", "proc", w.rootName(), "builtin", name)
}

// read notes a read of a module-level variable or Shared member.
func (w *threadWalk) read(sym *Symbol, at source.Span) {
	if sym.Kind != SymVar && sym.Kind != SymMember || sym.Storage != StorageGlobal {
		return
	}
	if sym.Module != nil && sym.Module.isPrelude() && sym.Module.Name == "threads" {
		return
	}
	w.reads[sym] = true
	if w.calleeReads != nil && w.cur != w.root {
		w.calleeReads[sym] = true
		w.noteUse(sym, at)
		if _, ok := w.calleeReadAt[sym]; !ok && w.calleeReadAt != nil {
			w.calleeReadAt[sym] = at
		}
	}
}

// write checks the target x of a write at node n (WB2602).
func (w *threadWalk) write(x ast.Expr, n ast.Node) {
	sym := w.c.writeRoot(x)
	if sym == nil || (sym.Storage != StorageGlobal && sym.Storage != StorageStatic) {
		return
	}
	if w.cur.Module != nil && w.cur.Module.isPrelude() || (w.loop && w.cur == w.root) {
		return
	}
	if w.calleeUse != nil && w.cur != w.root {
		w.noteUse(sym, x.Span())
	}
	w.find("WB2602", x, "'"+sym.Name+"' is written here", "proc", w.rootName(), "name", sym.Name)
}

// writeRoot is the variable that a write to x changes: the variable itself, the
// array of an element, the variable of a TYPE field, a Shared member, or the
// variable that holds the object whose field or property is assigned
// ("g.X = 1" changes the object that g refers to).
func (c *checker) writeRoot(x ast.Expr) *Symbol {
	sym, _ := c.writeChain(x, nil)
	return sym
}

// writeChain is writeRoot with one more answer: obj says that the write goes
// through an object (a class field or property), so that it changes the state
// of the object and not the variable itself. me stands for the current Me
// (nil: not tracked). The root is nil when the write has none that the checker
// can see, for instance a field of a call result.
func (c *checker) writeChain(x ast.Expr, me *Symbol) (sym *Symbol, obj bool) {
	switch x := x.(type) {
	case *ast.ParenExpr:
		return c.writeChain(x.X, me)
	case *ast.MeExpr:
		return me, false
	case *ast.Ident:
		if ref := c.info.Members[x]; ref != nil {
			switch {
			case ref.Sym != nil && ref.Sym.Storage == StorageGlobal:
				return ref.Sym, false
			case ref.Me:
				return me, true
			}
			return nil, false
		}
		if pr := c.info.Props[x]; pr != nil {
			if (pr.Set != nil && pr.Set.ImplicitMe) || (pr.Get != nil && pr.Get.ImplicitMe) {
				return me, true
			}
			return nil, false
		}
		return c.info.Uses[x], false
	case *ast.CallExpr:
		if c.info.Indexes[x] != nil {
			return c.writeChain(x.Fun, me)
		}
		if c.info.Props[x] != nil {
			if sel, ok := x.Fun.(*ast.SelectorExpr); ok {
				r, _ := c.writeChain(sel.X, me)
				return r, true
			}
			return c.writeChain(x.Fun, me)
		}
	case *ast.SelectorExpr:
		if ref := c.info.Members[x]; ref != nil {
			if ref.Sym != nil && ref.Sym.Storage == StorageGlobal {
				return ref.Sym, false
			}
			r, _ := c.writeChain(x.X, me)
			return r, true
		}
		if c.info.Props[x] != nil {
			r, _ := c.writeChain(x.X, me)
			return r, true
		}
		if c.info.Fields[x] != nil {
			return c.writeChain(x.X, me)
		}
		if q := c.info.Qualified[x]; q != nil && q.Kind == SymVar {
			return q, false
		}
	}
	return nil, false
}

// Accessor selection of a property call.
const (
	accAny = iota
	accGet
	accSet
)

// call follows the call of a procedure, builtin or member.
func (w *threadWalk) call(call *Call, span source.Span, acc int) {
	switch call.Kind {
	case CallUser:
		if w.c.mediaProc(call.Proc) {
			w.find("WB2603", spanNode{span}, "'"+call.Proc.Name+"' is used here", "proc", w.rootName(), "builtin", call.Proc.Name)
			return
		}
		if w.c.aiProc(call.Proc) {
			name := aiPublicName(call.Proc)
			w.find("WB2603", spanNode{span}, "'"+name+"' is used here", "proc", w.rootName(), "builtin", name)
			return
		}
		w.follow(call.Proc, span)
	case CallBuiltin:
		w.builtin(call, span)
	case CallMethod, CallCtor:
		if call.Member == nil {
			return
		}
		if w.c.aiJobMember(call.Member) {
			name := call.Member.Name
			if name == "New" {
				name = "Job"
			}
			w.find("WB2603", spanNode{span}, "'"+name+"' is used here", "proc", w.rootName(), "builtin", name)
			return
		}
		w.member(call.Member, acc, span)
		if call.Kind == CallCtor {
			if ct, ok := call.Member.Owner.(*types.ClassType); ok {
				for k := ct; k != nil; k = k.Base {
					if ci := w.c.prog.ClassInfo[k]; ci != nil {
						w.follow(ci.Init, span)
					}
				}
			}
		}
	}
}

// builtin records the use of a builtin that only the main program may use.
func (w *threadWalk) builtin(call *Call, span source.Span) {
	ov := call.Overload
	if ov == nil || call.Builtin == nil || ov.Bind != builtins.BindHost {
		return
	}
	mod, name := ov.Target, ""
	for i := 0; i < len(ov.Target); i++ {
		if ov.Target[i] == '.' {
			mod, name = ov.Target[:i], ov.Target[i+1:]
			break
		}
	}
	if mod == "wb_data" || mod == "wb_par" || (mod == "wb" && !mainOnlyWB[name]) {
		return
	}
	w.find("WB2603", spanNode{span}, "'"+call.Builtin.Name+"' is used here", "proc", w.rootName(), "builtin", call.Builtin.Name)
}

// spanNode lets a bare span stand for a node.
type spanNode struct{ s source.Span }

func (n spanNode) Span() source.Span { return n.s }

// member follows the bodies of member m and of everything a call to it can
// reach: the overrides of a virtual member and the implementations of an
// interface member.
func (w *threadWalk) member(m *types.Member, acc int, span source.Span) {
	w.memberBodies(m, acc, span)
	if m.Slot == nil && !m.Virtual {
		return
	}
	for _, cls := range w.c.prog.Classes {
		if impl := cls.Impls[m]; impl != nil {
			w.memberBodies(impl, acc, span)
			w.overrides(impl, acc, span)
		}
	}
	w.overrides(m, acc, span)
}

// overrides follows every member that shares m's override chain.
func (w *threadWalk) overrides(m *types.Member, acc int, span source.Span) {
	if m.Slot == nil {
		return
	}
	for _, cls := range w.c.prog.Classes {
		for _, mm := range cls.Members {
			if mm != m && mm.Slot == m.Slot && mm.Kind == m.Kind {
				w.memberBodies(mm, acc, span)
			}
		}
	}
}

// memberBodies follows the procedures of one member. A property call selects
// its accessor.
func (w *threadWalk) memberBodies(m *types.Member, acc int, span source.Span) {
	mi := w.c.prog.Members[m]
	if mi == nil {
		return
	}
	if m.Kind == types.MemberProperty {
		if acc != accSet {
			w.follow(mi.Get, span)
		}
		if acc != accGet {
			w.follow(mi.Set, span)
		}
		return
	}
	w.follow(mi.Proc, span)
}

// copyFindings are the WB2605 findings of a thread procedure: a parameter,
// the result or a read global whose type cannot be copied.
func (c *checker) copyFindings(p *Proc, reads []*Symbol) []finding {
	var out []finding
	check := func(t types.Type, what string, span source.Span) {
		if t == nil || t.Kind() == types.Void || c.copyable(t) {
			return
		}
		out = append(out, finding{code: "WB2605", kv: []string{"type", t.String()}, related: []diag.Related{{Span: span, Message: what}}})
	}
	decl := p.Decl.S
	for _, prm := range p.Sig.Params {
		check(prm.Type, "parameter '"+prm.Name+"' is declared here", decl)
	}
	check(p.Sig.Result, "the result is declared here", decl)
	for _, s := range reads {
		check(s.Type, "'"+s.Name+"' is read by thread code", s.Decl)
	}
	return out
}

// copyable reports whether a value of type t can be copied to and from a
// thread: scalars, String and Enum, arrays of copyable elements, TYPEs and
// classes whose static field closure holds no Function type, and interfaces.
// ThreadBase and its descendants cannot be copied.
func (c *checker) copyable(t types.Type) bool {
	switch t := t.(type) {
	case *types.ArrayType:
		return c.copyable(t.Elem)
	case *types.Signature:
		return false
	case *types.StructType:
		return c.copyFields(t, t.Fields)
	case *types.ClassType:
		if b := c.threadBase(); b != nil && t.DerivesFrom(b) {
			return false
		}
		return c.copyFields(t, t.Fields)
	}
	return true
}

// copyFields checks the field types of a TYPE or class, memoised; a cycle
// counts as copyable.
func (c *checker) copyFields(t types.Type, fields []*types.Field) bool {
	if ok, done := c.copyMemo[t]; done {
		return ok
	}
	if c.copyMemo == nil {
		c.copyMemo = map[types.Type]bool{}
	}
	c.copyMemo[t] = true
	ok := true
	for _, f := range fields {
		if !c.copyable(f.Type) {
			ok = false
			break
		}
	}
	c.copyMemo[t] = ok
	return ok
}

// threadBase is the class ThreadBase of the threads prelude, nil when the
// module is not part of the program.
func (c *checker) threadBase() *types.ClassType {
	for _, m := range c.preludeMods {
		if m.Name == "threads" {
			if s := m.types["threadbase"]; s != nil {
				ct, _ := s.Type.(*types.ClassType)
				return ct
			}
		}
	}
	return nil
}

// rootName is the name the findings give the walked code: the thread
// procedure, or "Parallel For" for the body of a loop.
func (w *threadWalk) rootName() string {
	if w.loop {
		return "Parallel For"
	}
	return w.root.Name
}

// noteUse remembers the first use of sym in a procedure other than the root.
func (w *threadWalk) noteUse(sym *Symbol, at source.Span) {
	if w.calleeUse == nil {
		return
	}
	if _, ok := w.calleeUse[sym]; !ok {
		w.calleeUse[sym] = at
	}
}
