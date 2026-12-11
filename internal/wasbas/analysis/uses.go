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

// Uses scans f once: blocks in f.Blocks order, values in order, then Cond, return args, edge args.
func Uses(f *ir.Func) UseMap {
	n := 0
	for _, b := range f.Blocks {
		n += len(b.Values)
	}
	u := make(UseMap, n)
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				u[a] = append(u[a], Use{Kind: UseArg, Block: b, User: v, Index: i})
			}
		}
		if c := b.Term.Cond; c != nil {
			u[c] = append(u[c], Use{Kind: UseCond, Block: b})
		}
		for i, a := range b.Term.Args {
			u[a] = append(u[a], Use{Kind: UseRet, Block: b, Index: i})
		}
		for s, e := range b.Term.Succs {
			for i, a := range e.Args {
				u[a] = append(u[a], Use{Kind: UseEdge, Block: b, Succ: s, Index: i})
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
