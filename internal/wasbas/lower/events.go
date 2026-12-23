package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
	"sort"
	"strconv"
)

// A named callback has a stable slot per procedure and dispatch mode. The
// receiver is captured by value at binding time, independent of its variable.
func (l *lowerer) collectAddresses() {
	var calls []*sema.Call
	for node, c := range l.info.Calls {
		if _, ok := node.(*ast.AddressExpr); ok && c.Proc != nil && l.funcs[c.Proc] != nil {
			calls = append(calls, c)
		}
	}
	sort.Slice(calls, func(i, j int) bool {
		a, b := calls[i], calls[j]
		if a.Proc == b.Proc {
			return !a.Virtual && b.Virtual
		}
		return a.Proc.IRName() < b.Proc.IRName()
	})
	for _, c := range calls {
		_, g := l.groupOf(c.Proc.CallbackSignature())
		if g.addressID(c) < 0 {
			g.bound = append(g.bound, c)
		}
	}
}

func (g *sigGroup) addressID(target *sema.Call) int {
	for i, c := range g.bound {
		if target.Proc == c.Proc && target.Virtual == c.Virtual {
			return len(g.lambdas) + i
		}
	}
	return -1
}

func (l *lowerer) boundEnv(p *sema.Proc) *ir.HeapType {
	return l.m.ClassType("Bound_"+p.IRName(), l.envRoot(), []ir.Field{{Name: "receiver", Type: l.irType(p.Me.Type)}})
}

func (fs *fnState) address(e *ast.AddressExpr) (*ir.Value, types.Type) {
	l := fs.l
	c := l.info.Calls[e]
	p := c.Proc
	_, g := l.groupOf(p.CallbackSignature())
	id := g.addressID(c)
	if id < 0 {
		panic(internalf("address of undeclared procedure %s", p.IRName()))
	}
	root := l.envRoot()
	var env *ir.Value
	if v, t := fs.receiver(c); v != nil {
		h := l.boundEnv(p)
		env = fs.refTo(fs.dop(ir.OpStructNew, ir.Ref(h), h, fs.convert(v, t, p.Me.Type)), root)
	} else {
		env = fs.dop(ir.OpConstNull, ir.Ref(root), root)
	}
	ch := l.closureHeap()
	return fs.dop(ir.OpStructNew, ir.Ref(ch), ch, fs.i32(int64(id)), env), p.CallbackSignature()
}

func (fs *fnState) boundReceiver(p *sema.Proc, env *ir.Value) *ir.Value {
	h := fs.l.boundEnv(p)
	return fs.sget(h, fs.refTo(env, h), 0)
}

func (fs *fnState) invokeAddress(c *sema.Call, env *ir.Value, args []*ir.Value) {
	p := c.Proc
	var f *ir.Func
	if p.Me == nil {
		f = fs.target(c)
	} else {
		recv, target := fs.callee(c, fs.boundReceiver(p, env), p.Me.Type)
		f = target
		args = append([]*ir.Value{recv}, args...)
	}
	result := fs.callFunc(f, args...)
	if len(fs.f.Results) == 0 {
		fs.cur().SetReturn()
	} else {
		fs.cur().SetReturn(result)
	}
}

// Anonymous handlers compare by reference. Named procedures compare by
// signature slot and, for instance methods, by the captured object.
func (l *lowerer) handlerEqual(sig *types.Signature) *ir.Func {
	k, g := l.groupOf(sig)
	if g.equal != nil {
		return g.equal
	}
	ch := l.closureHeap()
	g.equal = l.genFunc("$handler_equal_"+strconv.Itoa(k), []ir.Type{ir.Ref(ch), ir.Ref(ch)}, []ir.Type{ir.I32}, func(fs *fnState) {
		a, b := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		ai, bi := fs.sget(ch, a, 0), fs.sget(ch, b, 0)
		same, other := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.v(ir.OpEq, ir.I32, ai, bi), same, other)
		fs.start(other)
		fs.cur().SetReturn(fs.i32(0))
		fs.start(same)
		anonymous := fs.f.NewBlock()
		cases := make([]ir.Edge, len(g.lambdas)+len(g.bound))
		for i := range cases {
			if i < len(g.lambdas) {
				cases[i] = ir.Edge{To: anonymous}
			} else {
				cases[i] = ir.Edge{To: fs.f.NewBlock()}
			}
		}
		fs.cur().SetSwitch(ai, cases, ir.Edge{To: anonymous})
		fs.start(anonymous)
		fs.cur().SetReturn(fs.v(ir.OpRefEq, ir.I32, a, b))
		for i, c := range g.bound {
			fs.start(cases[len(g.lambdas)+i].To)
			if c.Proc.Me == nil {
				fs.cur().SetReturn(fs.i32(1))
				continue
			}
			left := fs.boundReceiver(c.Proc, fs.sget(ch, a, 1))
			right := fs.boundReceiver(c.Proc, fs.sget(ch, b, 1))
			fs.cur().SetReturn(fs.v(ir.OpRefEq, ir.I32, left, right))
		}
	})
	return g.equal
}

// Every mutation installs new backing storage. A raise visits the exact
// subscriber snapshot in registration order, even during reentrant changes.
func (fs *fnState) event(s *ast.EventStmt) {
	obj, t := fs.exprT(s.Target)
	at := t.(*types.ArrayType)
	sig := at.Elem.(*types.Signature)
	h, dh := fs.arrHeap(at)
	et := fs.l.irType(sig)
	var handler *ir.Value
	var args []*ir.Value
	if s.Handler != nil {
		handler, _ = fs.exprT(s.Handler)
		fs.checkNull(handler)
	} else {
		for i, x := range fs.l.info.Calls[s].Args {
			v, typ := fs.exprT(x)
			args = append(args, fs.convert(v, typ, sig.Params[i].Type))
		}
	}
	old, n := fs.sget(h, obj, 0), fs.sget(h, obj, 2)
	get := func(i *ir.Value) *ir.Value { return fs.dop(ir.OpDataGet, et, dh, old, i) }
	if s.Handler == nil {
		dispatch := fs.l.closureDispatcher(sig)
		fs.loopN(n, func(i *ir.Value) { fs.callFunc(dispatch, append([]*ir.Value{get(i)}, args...)...) })
		return
	}
	next := fs.v(ir.OpAdd, ir.I32, n, fs.i32(1))
	var skip *ir.Value
	if s.Remove {
		eq := fs.l.handlerEqual(sig)
		last := &tempVar{t: types.TInteger}
		fs.writeVar(last, n)
		fs.loopN(n, func(i *ir.Value) {
			hit := fs.callFunc(eq, get(i), handler)
			fs.writeVar(last, fs.v(ir.OpSelect, ir.I32, hit, i, fs.readVar(last)))
		})
		skip = fs.readVar(last)
		found := fs.v(ir.OpLt, ir.I32, skip, n)
		next = fs.v(ir.OpSelect, ir.I32, found, fs.v(ir.OpSub, ir.I32, n, fs.i32(1)), n)
	}
	data := fs.newData(at, next)
	count := n
	if s.Remove {
		count = next
	}
	fs.loopN(count, func(i *ir.Value) {
		src := i
		if s.Remove {
			src = fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpLt, ir.I32, i, skip), i, fs.v(ir.OpAdd, ir.I32, i, fs.i32(1)))
		}
		fs.dop(ir.OpDataSet, ir.Void, dh, data, i, get(src))
	})
	if !s.Remove {
		fs.dop(ir.OpDataSet, ir.Void, dh, data, n, handler)
	}
	fs.sset(h, obj, 0, data)
	fs.sset(h, obj, 2, next)
}
