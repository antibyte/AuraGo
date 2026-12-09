package lower

import (
	"strconv"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// dispatchKey identifies a dispatcher: the static receiver type (a class for $virt_, an
// interface for $iface_), the override slot or interface member, and the accessor.
type dispatchKey struct {
	recv types.Type
	slot *types.Member
	set  bool
}

// callee picks the function that a member call runs and converts the receiver v (static
// type t; nil for a Shared call) to its Me parameter (Part 0 P4a §8.2):
//   - a non-virtual call and a MyBase call run c.Proc;
//   - a virtual call on a class receiver runs the one procedure that every class of the
//     receiver's static subtree runs (CHA), otherwise $virt_<C>.<member>;
//   - a call on an interface receiver runs $iface_<I>.<member>.
func (fs *fnState) callee(c *sema.Call, v *ir.Value, t types.Type) (*ir.Value, *ir.Func) {
	if v == nil {
		return nil, fs.target(c)
	}
	if !c.Virtual {
		return fs.convert(v, t, c.Proc.Me.Type), fs.target(c)
	}
	l := fs.l
	set := l.isSetter(c)
	var f *ir.Func
	switch rt := t.(type) {
	case *types.InterfaceType:
		f = l.ifaceFunc(rt, c, set)
	case *types.ClassType:
		if p := l.onlyImpl(rt, c.Member.Slot, set); p != nil && sameShape(c.Proc, p) {
			f = l.funcs[p]
		} else {
			f = l.virtFunc(rt, c, set)
		}
	default:
		panic(internalf("virtual call of %s on %s", c.Member.Name, t))
	}
	if f == nil {
		panic(internalf("virtual call of %s has no IR function", c.Member.Name))
	}
	return fs.refTo(v, f.Params[0].Heap), f
}

// refTo returns the reference v as a reference to heap type h: v itself when it already has
// that type, else an explicit ref.cast (an upcast, or a downcast the caller has proven).
func (fs *fnState) refTo(v *ir.Value, h *ir.HeapType) *ir.Value {
	if v.Type.Heap == h {
		return v
	}
	return fs.dop(ir.OpRefCast, ir.Ref(h), h, v)
}

// memberProc is the procedure of member m: the method itself, or its Set or Get accessor.
// It is nil for an auto-property.
func (l *lowerer) memberProc(m *types.Member, set bool) *sema.Proc {
	mi := l.prog.Members[m]
	switch {
	case mi == nil:
		return nil
	case m.Kind != types.MemberProperty:
		return mi.Proc
	case set:
		return mi.Set
	}
	return mi.Get
}

// isSetter reports whether c calls the Set accessor of a property.
func (l *lowerer) isSetter(c *sema.Call) bool {
	return c.Member.Kind == types.MemberProperty && l.memberProc(c.Member, true) == c.Proc
}

// virtualImpl is the member that class k runs for an override slot: the nearest
// non-abstract member of k or its bases in that slot, or nil when there is none.
func virtualImpl(k *types.ClassType, slot *types.Member) *types.Member {
	for ; k != nil; k = k.Base {
		for _, m := range k.Members {
			if m.Slot == slot && !m.Abstract {
				return m
			}
		}
	}
	return nil
}

// ifaceImpl is the member that class k runs for the interface member im, or nil when k
// cannot be instantiated or does not implement im. An Overridable implementation follows
// k's overrides.
func ifaceImpl(k *types.ClassType, im *types.Member) *types.Member {
	if k.MustInherit {
		return nil
	}
	m := k.Impls[im]
	if m != nil && m.Slot != nil {
		m = virtualImpl(k, m.Slot)
	}
	return m
}

// onlyImpl is class hierarchy analysis: the procedure that every class of ct's subtree that
// can be instantiated runs for slot. It is nil when they run different procedures, when
// none can be instantiated, or for an auto-property.
func (l *lowerer) onlyImpl(ct *types.ClassType, slot *types.Member, set bool) *sema.Proc {
	var only *sema.Proc
	for _, k := range l.prog.Classes[ct.ID : ct.Last+1] {
		if k.MustInherit {
			continue
		}
		var p *sema.Proc
		if m := virtualImpl(k, slot); m != nil {
			p = l.memberProc(m, set)
		}
		if p == nil || (only != nil && p != only) {
			return nil
		}
		only = p
	}
	return only
}

// sameShape reports whether procedures a and b have the same IR results: both or neither
// a Function, and the same copy-out parameters (an override may differ in ByRef).
func sameShape(a, b *sema.Proc) bool {
	if len(a.Params) != len(b.Params) || (a.Result == nil) != (b.Result == nil) {
		return false
	}
	for i, s := range a.Params {
		if copyOut(s) != copyOut(b.Params[i]) {
			return false
		}
	}
	return true
}

// localIRName is the member's IR name inside its owner, with the overload suffix #n.
func localIRName(m *types.Member, set bool) string {
	s := m.LocalName(set)
	if m.Overload >= 2 {
		s += "#" + strconv.Itoa(m.Overload)
	}
	return s
}

// virtFunc is $virt_<C>.<member>[#n], the dispatcher of virtual calls on a receiver of
// static class ct. Its table spans ct's subtree.
func (l *lowerer) virtFunc(ct *types.ClassType, c *sema.Call, set bool) *ir.Func {
	slot := c.Member.Slot
	impl := func(k *types.ClassType) *types.Member {
		if k.MustInherit {
			return nil
		}
		return virtualImpl(k, slot)
	}
	name := "$virt_" + ct.IRName() + "." + localIRName(c.Member, set)
	return l.dispatchFunc(dispatchKey{ct, slot, set}, name, l.classHeap(ct), c.Proc, set, ct.ID, ct.Last, impl)
}

// ifaceFunc is $iface_<I>.<member>[#n], the dispatcher of calls on a receiver of interface
// type it. Its table spans the ids of the classes that implement the member.
func (l *lowerer) ifaceFunc(it *types.InterfaceType, c *sema.Call, set bool) *ir.Func {
	im := c.Member
	impl := func(k *types.ClassType) *types.Member { return ifaceImpl(k, im) }
	first, last := 0, -1
	for _, k := range l.prog.Classes {
		if impl(k) != nil {
			if last < 0 {
				first = k.ID
			}
			last = k.ID
		}
	}
	return l.dispatchFunc(dispatchKey{it, im, set}, "$iface_"+im.IRName(set), l.objectHeap(), c.Proc, set, first, last, impl)
}

// dispatchFunc builds a dispatcher once per key (Part 0 P4a §8.2). It takes Me as a
// reference to recv plus the arguments of slot, reads the class id of Me and switches on
// cid - first. Every class k in [first, last] for which impl gives a member runs it, and
// classes that run the same member share a case. Every other id is unreachable.
func (l *lowerer) dispatchFunc(key dispatchKey, name string, recv *ir.HeapType, slot *sema.Proc, set bool, first, last int, impl func(k *types.ClassType) *types.Member) *ir.Func {
	if f := l.dispatch[key]; f != nil {
		return f
	}
	if l.dispatch == nil {
		l.dispatch = map[dispatchKey]*ir.Func{}
	}
	unique := name
	for n := 2; l.gen[unique] != nil; n++ {
		unique = name + "~" + strconv.Itoa(n)
	}
	params := append([]ir.Type{ir.Ref(recv)}, l.paramTypes(slot)[1:]...)
	f := l.genFunc(unique, params, l.resultTypes(slot), func(fs *fnState) {
		entry := fs.f.Entry()
		me, args := entry.Params[0], entry.Params[1:]
		cid := fs.sget(l.objectHeap(), me, 0)
		idx := fs.v(ir.OpSub, ir.I32, cid, fs.i32(int64(first)))
		none := fs.f.NewBlock()
		cases := make([]ir.Edge, last-first+1)
		blocks := map[*types.Member]*ir.Block{}
		var order []*types.Member
		for i := range cases {
			cases[i] = ir.Edge{To: none}
			m := impl(l.prog.Classes[first+i])
			if m == nil {
				continue
			}
			if blocks[m] == nil {
				blocks[m] = fs.f.NewBlock()
				order = append(order, m)
			}
			cases[i] = ir.Edge{To: blocks[m]}
		}
		fs.cur().SetSwitch(idx, cases, ir.Edge{To: none})
		for _, m := range order {
			fs.start(blocks[m])
			fs.runImpl(slot, m, set, me, args)
		}
		fs.start(none)
		fs.cur().SetUnreachable()
	})
	l.dispatch[key] = f
	return f
}

// runImpl ends the current dispatcher case. It runs member m for the dispatched procedure
// slot and returns in slot's result layout: the result, then slot's copy-out parameters. A
// copy-out that m lacks returns the incoming argument. An auto-property implementation
// reads or writes its field.
func (fs *fnState) runImpl(slot *sema.Proc, m *types.Member, set bool, me *ir.Value, args []*ir.Value) {
	if m.Auto {
		owner, _ := m.Owner.(*types.ClassType)
		obj := fs.refTo(me, fs.l.classHeap(owner))
		if set {
			fs.fieldSet(obj, owner, m.Field, args[len(args)-1])
			fs.cur().SetReturn()
			return
		}
		fs.cur().SetReturn(fs.fieldGet(obj, owner, m.Field))
		return
	}
	p := fs.l.memberProc(m, set)
	f := fs.l.funcs[p]
	if f == nil {
		panic(internalf("member %s has no IR function", m.Name))
	}
	call := fs.callFunc(f, append([]*ir.Value{fs.refTo(me, f.Params[0].Heap)}, args...)...)
	result := func(i int) *ir.Value {
		if len(f.Results) == 1 {
			return call
		}
		e := fs.v(ir.OpExtract, f.Results[i], call)
		e.AuxInt = int64(i)
		return e
	}
	var out []*ir.Value
	k := 0
	if p.Result != nil {
		out = append(out, result(0))
		k = 1
	}
	for i, s := range p.Params {
		mine := copyOut(s)
		if copyOut(slot.Params[i]) {
			if mine {
				out = append(out, result(k))
			} else {
				out = append(out, args[i])
			}
		}
		if mine {
			k++
		}
	}
	fs.cur().SetReturn(out...)
}
