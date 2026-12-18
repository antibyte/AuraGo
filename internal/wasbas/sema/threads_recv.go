package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Calls that change their object (threads design sections 2.3 and 2.4). Thread
// code and loop chunks work on copies, so a method that changes the state of
// its object changes a copy when the receiver is an outer variable. A method
// changes its object when its body assigns a field of Me, writes an element of
// an array field, ReDims or Erases one, assigns through a chain that starts at
// a field of Me, or calls a changing method on Me or on such a chain. A
// property setter always counts; a getter counts by its body. Virtual and
// interface calls count when any possible target does. Only direct receiver
// chains are followed, no aliases and no objects passed as arguments.

// recvCall is one call of a method or property accessor that has an object as
// its receiver: acc says which accessors a property access uses and node is the
// expression or statement that holds the call.
type recvCall struct {
	call *Call
	acc  int
	node ast.Node
}

// recvKey identifies the receiver of one call, so that a statement and its
// call expression are not counted twice.
type recvKey struct {
	recv ast.Expr
	m    *types.Member
}

// recvCalls lists the receiver calls that node n makes itself.
func (c *checker) recvCalls(n ast.Node) []recvCall {
	var out []recvCall
	add := func(call *Call, acc int) {
		if call != nil && call.Kind == CallMethod && call.Member != nil && !call.Static {
			out = append(out, recvCall{call: call, acc: acc, node: n})
		}
	}
	var pr *PropRef
	if e, ok := n.(ast.Expr); ok {
		pr = c.info.Props[e]
	}
	if pr != nil {
		add(pr.Get, accGet)
		add(pr.Set, accSet)
	} else {
		add(c.info.Calls[n], accAny)
	}
	if fe, ok := n.(*ast.ForEachStmt); ok {
		if info := c.info.ForEach[fe]; info != nil {
			add(info.Count, accGet)
			add(info.Item, accGet)
		}
	}
	return out
}

// recvRoot is the variable that the receiver chain of call starts at. A call
// without a receiver expression has the current Me (me) as receiver. The root
// is nil when the chain has none that the checker can see.
func (c *checker) recvRoot(call *Call, me *Symbol) *Symbol {
	if call.Recv == nil {
		return me
	}
	sym, _ := c.writeChain(call.Recv, me)
	return sym
}

// memberProcs lists the procedures that a call of member m can reach: its own
// body, the implementations of an interface member and the overrides of a
// virtual one. A property access selects its accessors by acc.
func (c *checker) memberProcs(m *types.Member, acc int) []*Proc {
	var out []*Proc
	add := func(mm *types.Member) {
		mi := c.prog.Members[mm]
		if mi == nil {
			return
		}
		if mm.Kind == types.MemberProperty {
			if acc != accSet && mi.Get != nil {
				out = append(out, mi.Get)
			}
			if acc != accGet && mi.Set != nil {
				out = append(out, mi.Set)
			}
			return
		}
		if mi.Proc != nil {
			out = append(out, mi.Proc)
		}
	}
	overrides := func(x *types.Member) {
		if x.Slot == nil {
			return
		}
		for _, cls := range c.prog.Classes {
			for _, mm := range cls.Members {
				if mm != x && mm.Slot == x.Slot && mm.Kind == x.Kind {
					add(mm)
				}
			}
		}
	}
	add(m)
	if m.Slot == nil && !m.Virtual {
		return out
	}
	for _, cls := range c.prog.Classes {
		if impl := cls.Impls[m]; impl != nil {
			add(impl)
			overrides(impl)
		}
	}
	overrides(m)
	return out
}

// callChanges reports whether a call can change the object it is made on: any
// possible target changes its own object.
func (c *checker) callChanges(call *Call, acc int) bool {
	c.changingProcs()
	for _, p := range c.memberProcs(call.Member, acc) {
		if c.changing[p] {
			return true
		}
	}
	return false
}

// changingProcs computes once which member procedures change their own object.
// The calls between them are followed to a fixed point.
func (c *checker) changingProcs() {
	if c.changing != nil {
		return
	}
	c.changing = map[*Proc]bool{}
	var procs []*Proc
	for _, mi := range c.prog.Members {
		for _, p := range []*Proc{mi.Proc, mi.Get, mi.Set} {
			if p != nil && p.Me != nil {
				procs = append(procs, p)
				if p.Role == RoleSet {
					c.changing[p] = true
				}
			}
		}
	}
	for changed := true; changed; {
		changed = false
		for _, p := range procs {
			if !c.changing[p] && c.changesMe(p) {
				c.changing[p] = true
				changed = true
			}
		}
	}
}

// changesMe reports whether the body of member procedure p changes its Me by
// what it does itself or by a call on Me or on a chain from a field of Me.
func (c *checker) changesMe(p *Proc) bool {
	me := p.Me
	found := false
	target := func(x ast.Expr) {
		if x == nil {
			return
		}
		if root, obj := c.writeChain(x, me); root == me && obj {
			found = true
		}
	}
	visit := func(n ast.Node) bool {
		if found {
			return false
		}
		switch n := n.(type) {
		case *ast.AssignStmt:
			target(n.Target)
		case *ast.ReDimStmt:
			for _, it := range n.Items {
				target(it.Name)
			}
		case *ast.EraseStmt:
			for _, id := range n.Names {
				target(id)
			}
		case *ast.ForStmt:
			if n.Var != nil {
				target(n.Var)
			}
		case *ast.ForEachStmt:
			if n.Var != nil {
				target(n.Var)
			}
		case *ast.InputStmt:
			for _, x := range n.Targets {
				target(x)
			}
		case *ast.LineInputStmt:
			target(n.Target)
		case *ast.ReadStmt:
			for _, x := range n.Targets {
				target(x)
			}
		}
		if call := c.info.Calls[n]; call != nil {
			for i, out := range call.ByRefOut {
				if out && i < len(call.Args) && call.Args[i] != nil {
					target(call.Args[i])
				}
			}
		}
		for _, rc := range c.recvCalls(n) {
			if c.recvRoot(rc.call, me) == me && c.callChanges(rc.call, rc.acc) {
				found = true
			}
		}
		return !found
	}
	for _, s := range p.Body {
		ast.Inspect(s, visit)
		if found {
			return true
		}
	}
	return found
}

// receiver checks one receiver call of the walked code: a call that changes
// its object, on a chain that starts at a module-level variable, a Shared
// member or a Static (WB2602).
func (w *threadWalk) receiver(rc recvCall) {
	if rc.call.Recv == nil {
		return
	}
	if w.cur.Module != nil && w.cur.Module.isPrelude() || (w.loop && w.cur == w.root) {
		return
	}
	sym := w.c.recvRoot(rc.call, nil)
	if sym == nil || (sym.Storage != StorageGlobal && sym.Storage != StorageStatic) {
		return
	}
	key := recvKey{rc.call.Recv, rc.call.Member}
	if w.recvSeen[key] {
		return
	}
	if !w.c.callChanges(rc.call, rc.acc) {
		return
	}
	if w.recvSeen == nil {
		w.recvSeen = map[recvKey]bool{}
	}
	w.recvSeen[key] = true
	w.find("WB2602", rc.node, "'"+sym.Name+"' is changed by this call", "proc", w.rootName(), "name", sym.Name)
}
