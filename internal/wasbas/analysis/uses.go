// Package analysis holds the IR analyses shared by opt and resume (P5 Part 0 §4).
// It imports only the IR package; opt and resume import it, never the other way round.
package analysis

import "aurago/internal/wasbas/ir"

// UseKind says where an operand slot sits.
type UseKind uint8

const (
	UseArg  UseKind = iota // User.Args[Index]
	UseCond                // Block.Term.Cond
	UseRet                 // Block.Term.Args[Index]
	UseEdge                // Block.Term.Succs[Succ].Args[Index]
)

// Use is one operand slot that holds a value.
type Use struct {
	Kind  UseKind
	Block *ir.Block
	User  *ir.Value // UseArg only
	Succ  int       // UseEdge only
	Index int       // UseArg, UseRet, UseEdge
}

// UseMap lists the uses of every value of one function.
type UseMap map[*ir.Value][]Use

// UseTable lists the uses of every value of one function, indexed densely by Value.ID.
// Values whose ID is out of range fall back to extra.
type UseTable struct {
	slots [][]Use
	extra map[*ir.Value][]Use
}

// NewUseTable scans f twice to pack all uses into a single contiguous backing slice.
func NewUseTable(f *ir.Func) *UseTable {
	n := f.NextValueID()
	counts := make([]int, n)
	var extra map[*ir.Value][]Use
	total := 0
	count := func(v *ir.Value) {
		if uint(v.ID) < uint(n) {
			counts[v.ID]++
			total++
		}
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for _, a := range v.Args {
				count(a)
			}
		}
		if c := b.Term.Cond; c != nil {
			count(c)
		}
		for _, a := range b.Term.Args {
			count(a)
		}
		for _, e := range b.Term.Succs {
			for _, a := range e.Args {
				count(a)
			}
		}
	}
	data := make([]Use, total)
	slots := make([][]Use, n)
	off := 0
	for i, c := range counts {
		if c > 0 {
			slots[i] = data[off : off : off+c]
			off += c
		}
	}
	add := func(v *ir.Value, u Use) {
		if uint(v.ID) < uint(n) {
			slots[v.ID] = append(slots[v.ID], u)
			return
		}
		if extra == nil {
			extra = map[*ir.Value][]Use{}
		}
		extra[v] = append(extra[v], u)
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				add(a, Use{Kind: UseArg, Block: b, User: v, Index: i})
			}
		}
		if c := b.Term.Cond; c != nil {
			add(c, Use{Kind: UseCond, Block: b})
		}
		for i, a := range b.Term.Args {
			add(a, Use{Kind: UseRet, Block: b, Index: i})
		}
		for s, e := range b.Term.Succs {
			for i, a := range e.Args {
				add(a, Use{Kind: UseEdge, Block: b, Succ: s, Index: i})
			}
		}
	}
	return &UseTable{slots: slots, extra: extra}
}

// Of returns the recorded uses of v.
func (t *UseTable) Of(v *ir.Value) []Use {
	if v == nil {
		return nil
	}
	if uint(v.ID) < uint(len(t.slots)) {
		return t.slots[v.ID]
	}
	if t.extra != nil {
		return t.extra[v]
	}
	return nil
}

// Replace stores new in every slot recorded for old and moves those uses to new.
func (t *UseTable) Replace(old, new *ir.Value) {
	if old == new {
		return
	}
	uses := t.Of(old)
	for _, x := range uses {
		x.store(new)
	}
	if uint(old.ID) < uint(len(t.slots)) {
		t.slots[old.ID] = nil
	} else if t.extra != nil {
		delete(t.extra, old)
	}
	if new != nil && len(uses) > 0 {
		if uint(new.ID) < uint(len(t.slots)) {
			t.slots[new.ID] = append(t.slots[new.ID], uses...)
		} else {
			if t.extra == nil {
				t.extra = map[*ir.Value][]Use{}
			}
			t.extra[new] = append(t.extra[new], uses...)
		}
	}
}

// Uses scans f once: blocks in f.Blocks order, values in order, then Cond, return args, edge args.
// Returned slices share a contiguous backing buffer capped to each value's initial count.
func Uses(f *ir.Func) UseMap {
	ut := NewUseTable(f)
	n := 0
	for _, s := range ut.slots {
		if len(s) > 0 {
			n++
		}
	}
	u := make(UseMap, n+len(ut.extra))
	for _, b := range f.Blocks {
		for _, p := range b.Params {
			if s := ut.Of(p); len(s) > 0 {
				u[p] = s
			}
		}
		for _, v := range b.Values {
			if s := ut.Of(v); len(s) > 0 {
				u[v] = s
			}
		}
	}
	return u
}

// Replace stores new in every slot recorded for old and moves those uses to new.
func (u UseMap) Replace(old, new *ir.Value) {
	if old == new {
		return
	}
	uses := u[old]
	for _, x := range uses {
		x.store(new)
	}
	delete(u, old)
	if new != nil && len(uses) > 0 {
		u[new] = append(u[new], uses...)
	}
}

// store writes v into the slot of x.
func (x Use) store(v *ir.Value) {
	switch x.Kind {
	case UseArg:
		x.User.Args[x.Index] = v
	case UseCond:
		x.Block.Term.Cond = v
	case UseRet:
		x.Block.Term.Args[x.Index] = v
	case UseEdge:
		x.Block.Term.Succs[x.Succ].Args[x.Index] = v
	}
}
