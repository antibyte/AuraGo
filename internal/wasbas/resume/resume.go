package resume

import (
	"context"
	"fmt"

	"aurago/internal/wasbas/ir"
)

// Options selects the profile: Debug and IDE-Run insert fuel checks, Release does not.
// Thin turns on the fuel-check thinning of P5 Part 0 §6.2 (wired by D2); the zero value keeps a
// check on every back edge. Loops turns on the loop-safe resume lowering of P5b Part H (P5b-1);
// the zero value keeps today's lowering.
type Options struct {
	Profile ir.Profile
	Thin    bool
	Loops   bool
}

// Lower turns L1 (or L0 for ProfileDebug) into verified L2 in place:
// m.Level = L2, m.Profile = o.Profile. $main is resumable whenever any function is.
func Lower(m *ir.Module, o Options) error {
	return LowerContext(context.Background(), m, o)
}

// LowerContext is Lower with cooperative cancellation: it looks at ctx before every
// function of each phase and returns ctx.Err() (context.Canceled or
// context.DeadlineExceeded) once ctx has ended. The module must then be discarded.
func LowerContext(ctx context.Context, m *ir.Module, o Options) error {
	if m.Level == ir.L2 {
		return fmt.Errorf("resume: module is already L2")
	}
	if m.Entry == nil {
		return fmt.Errorf("resume: module has no entry function")
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	pruneUnreachable(m)
	fuel := o.Profile == ir.ProfileDebug || o.Profile == ir.ProfileIDERun
	if fuel {
		for _, f := range m.Funcs {
			if err := ctx.Err(); err != nil {
				return err
			}
			if fuelled(f) {
				checks, _ := loopFuel(m, f, o.Thin)
				if o.Loops {
					wrapFuelHeaders(f, checks)
				}
			}
		}
	}
	g := buildCallGraph(m)
	if fuel {
		for _, f := range m.Funcs {
			if err := ctx.Err(); err != nil {
				return err
			}
			if fuelled(f) && g.recursive(f.Index) {
				insertEntryFuel(m, f)
			}
		}
	}
	ms := maySuspend(m, g)
	split := hotSplitCandidates(m, g)
	if m.QBFlush != nil && ms[m.QBFlush.Index] {
		return fmt.Errorf("resume: %s may suspend; the QB flush must not", m.QBFlush.Name)
	}
	for _, f := range m.Funcs {
		if !ms[f.Index] {
			continue
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := rewriteFunc(m, f, ms, o.Loops); err != nil {
			return fmt.Errorf("resume: %s: %v", f.Name, err)
		}
	}
	clone := map[*ir.Func]*ir.Func{}
	for _, f := range append([]*ir.Func(nil), m.Funcs...) {
		if split[f] && ms[f.Index] {
			clone[f] = hotSplit(m, f)
		}
	}
	retargetRewind(m, clone)
	if err := ctx.Err(); err != nil {
		return err
	}
	m.Level = ir.L2
	m.Profile = o.Profile
	if err := ir.Verify(m); err != nil {
		return fmt.Errorf("resume: %v", err)
	}
	return nil
}

// repairVar is one value that got extra definitions (frame loads) in state blocks.
type repairVar struct {
	orig *ir.Value
	defs map[*ir.Block]*ir.Value
}

// repair restores SSA form for every value saved in the frame.
func (r *rewriter) repair() {
	var vars []*repairVar
	byOrig := map[*ir.Value]*repairVar{}
	for _, rp := range r.rps {
		for i, x := range rp.live {
			c := r.resolve(x)
			rv := byOrig[c]
			if rv == nil {
				rv = &repairVar{orig: c, defs: map[*ir.Block]*ir.Value{}}
				byOrig[c] = rv
				vars = append(vars, rv)
			}
			rv.defs[rp.state] = rp.state.Values[i]
		}
	}
	for _, d := range r.routeDefs {
		rv := byOrig[d.orig]
		if rv == nil {
			rv = &repairVar{orig: d.orig, defs: map[*ir.Block]*ir.Value{}}
			byOrig[d.orig] = rv
			vars = append(vars, rv)
		}
		rv.defs[d.block] = d.val
	}
	for _, x := range r.routeVars {
		if byOrig[x] == nil {
			rv := &repairVar{orig: x, defs: map[*ir.Block]*ir.Value{}}
			byOrig[x] = rv
			vars = append(vars, rv)
		}
	}
	if len(vars) == 0 {
		return
	}
	dom := r.f.Dominators()
	df := frontiers(r.f, dom)
	for _, rv := range vars {
		r.repairOne(rv, dom, df)
	}
}

// frontiers computes dominance frontiers (Cooper, Harvey and Kennedy).
func frontiers(f *ir.Func, dom *ir.DomTree) map[*ir.Block][]*ir.Block {
	df := map[*ir.Block][]*ir.Block{}
	seen := map[[2]*ir.Block]bool{}
	for _, b := range f.Blocks {
		if len(b.Preds) < 2 {
			continue
		}
		id := dom.Idom(b)
		for _, p := range b.Preds {
			for x := p; x != nil && x != id; x = dom.Idom(x) {
				if !seen[[2]*ir.Block{x, b}] {
					seen[[2]*ir.Block{x, b}] = true
					df[x] = append(df[x], b)
				}
			}
		}
	}
	return df
}

func usesValue(b *ir.Block, x *ir.Value) bool {
	for _, v := range b.Values {
		for _, a := range v.Args {
			if a == x {
				return true
			}
		}
	}
	if b.Term.Cond == x {
		return true
	}
	for _, a := range b.Term.Args {
		if a == x {
			return true
		}
	}
	for _, e := range b.Term.Succs {
		for _, a := range e.Args {
			if a == x {
				return true
			}
		}
	}
	return false
}

func (r *rewriter) repairOne(rv *repairVar, dom *ir.DomTree, df map[*ir.Block][]*ir.Block) {
	f, x := r.f, rv.orig
	isDef := map[*ir.Block]bool{x.Block: true}
	work := []*ir.Block{x.Block}
	for _, b := range f.Blocks {
		if rv.defs[b] != nil {
			isDef[b] = true
			work = append(work, b)
		}
	}
	live := map[*ir.Block]bool{}
	var lw []*ir.Block
	for _, b := range f.Blocks {
		if !isDef[b] && usesValue(b, x) {
			live[b] = true
			lw = append(lw, b)
		}
	}
	for len(lw) > 0 {
		b := lw[len(lw)-1]
		lw = lw[:len(lw)-1]
		for _, p := range b.Preds {
			if !isDef[p] && !live[p] {
				live[p] = true
				lw = append(lw, p)
			}
		}
	}
	phis := map[*ir.Block]*ir.Value{}
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		for _, y := range df[b] {
			if phis[y] == nil && live[y] {
				phis[y] = y.AddParam(x.Type)
				work = append(work, y)
			}
		}
	}
	var walk func(b *ir.Block, cur *ir.Value)
	walk = func(b *ir.Block, cur *ir.Value) {
		if p := phis[b]; p != nil {
			cur = p
		}
		if x.Op == ir.OpParam && x.Block == b {
			cur = x
		}
		for _, v := range b.Values {
			for i, a := range v.Args {
				if a == x && cur != nil {
					v.Args[i] = cur
				}
			}
			if v == x || rv.defs[b] == v {
				cur = v
			}
		}
		if b.Term.Cond == x && cur != nil {
			b.Term.Cond = cur
		}
		for i, a := range b.Term.Args {
			if a == x && cur != nil {
				b.Term.Args[i] = cur
			}
		}
		for si := range b.Term.Succs {
			e := &b.Term.Succs[si]
			for i, a := range e.Args {
				if a == x && cur != nil {
					e.Args[i] = cur
				}
			}
			if phis[e.To] != nil {
				arg := cur
				if arg == nil {
					arg = zeroValue(r.entry, x.Type)
				}
				e.Args = append(e.Args, arg)
			}
		}
		for _, c := range dom.Children(b) {
			walk(c, cur)
		}
	}
	walk(r.entry, nil)
}
