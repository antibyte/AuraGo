package resume

import (
	"context"
	"fmt"

	"aurago/internal/wasbas/analysis"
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
	orig      *ir.Value
	defs      map[*ir.Block]*ir.Value
	defBlocks []*ir.Block
}

func (rv *repairVar) setDef(b *ir.Block, v *ir.Value) {
	if rv.defs[b] == nil {
		rv.defBlocks = append(rv.defBlocks, b)
	}
	rv.defs[b] = v
}

// repair restores SSA form for every value saved in the frame in a single pass.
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
			rv.setDef(rp.state, rp.state.Values[i])
		}
	}
	for _, d := range r.routeDefs {
		rv := byOrig[d.orig]
		if rv == nil {
			rv = &repairVar{orig: d.orig, defs: map[*ir.Block]*ir.Value{}}
			byOrig[d.orig] = rv
			vars = append(vars, rv)
		}
		rv.setDef(d.block, d.val)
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
	f := r.f
	nv := f.NextValueID()
	nb := f.NextBlockID()
	origIdx := make([]int, nv)
	for i := range origIdx {
		origIdx[i] = -1
	}
	var origExtra map[*ir.Value]int
	valDefs := map[*ir.Value][]int{}
	for vi, rv := range vars {
		x := rv.orig
		if uint(x.ID) < uint(nv) {
			origIdx[x.ID] = vi
		} else {
			if origExtra == nil {
				origExtra = map[*ir.Value]int{}
			}
			origExtra[x] = vi
		}
		for _, b := range rv.defBlocks {
			dv := rv.defs[b]
			valDefs[dv] = append(valDefs[dv], vi)
		}
	}
	lookupOrig := func(v *ir.Value) int {
		if v == nil {
			return -1
		}
		if uint(v.ID) < uint(nv) {
			return origIdx[v.ID]
		}
		if origExtra != nil {
			if vi, ok := origExtra[v]; ok {
				return vi
			}
		}
		return -1
	}
	usedIn := make([][]*ir.Block, len(vars))
	seen := make([]int32, nb)
	var stamp int32
	noteUse := func(a *ir.Value, b *ir.Block) {
		vi := lookupOrig(a)
		if vi < 0 {
			return
		}
		if uint(b.ID) < uint(nb) {
			if seen[b.ID] == int32(vi+1) {
				return
			}
			seen[b.ID] = int32(vi + 1)
		}
		usedIn[vi] = append(usedIn[vi], b)
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for _, a := range v.Args {
				noteUse(a, b)
			}
		}
		if b.Term.Cond != nil {
			noteUse(b.Term.Cond, b)
		}
		for _, a := range b.Term.Args {
			noteUse(a, b)
		}
		for _, e := range b.Term.Succs {
			for _, a := range e.Args {
				noteUse(a, b)
			}
		}
	}
	dom := f.Dominators()
	df := analysis.Frontiers(f, dom)
	type repairPhi struct {
		vi int
		p  *ir.Value
	}
	blockPhis := make([][]repairPhi, nb)
	isDef := make([]int32, nb)
	live := make([]int32, nb)
	phiStamp := make([]int32, nb)
	queued := make([]int32, nb)
	var work, lw []*ir.Block
	for vi, rv := range vars {
		stamp++
		x := rv.orig
		work = work[:0]
		lw = lw[:0]
		isDef[x.Block.ID] = stamp
		work = append(work, x.Block)
		for _, b := range rv.defBlocks {
			if isDef[b.ID] != stamp {
				isDef[b.ID] = stamp
				work = append(work, b)
			}
		}
		for _, b := range usedIn[vi] {
			if isDef[b.ID] != stamp && live[b.ID] != stamp {
				live[b.ID] = stamp
				lw = append(lw, b)
			}
		}
		for len(lw) > 0 {
			b := lw[len(lw)-1]
			lw = lw[:len(lw)-1]
			for _, p := range b.Preds {
				if isDef[p.ID] != stamp && live[p.ID] != stamp {
					live[p.ID] = stamp
					lw = append(lw, p)
				}
			}
		}
		for len(work) > 0 {
			b := work[len(work)-1]
			work = work[:len(work)-1]
			for _, y := range df[b] {
				if phiStamp[y.ID] != stamp && live[y.ID] == stamp {
					phiStamp[y.ID] = stamp
					p := y.AddParam(x.Type)
					blockPhis[y.ID] = append(blockPhis[y.ID], repairPhi{vi: vi, p: p})
					if queued[y.ID] != stamp {
						queued[y.ID] = stamp
						work = append(work, y)
					}
				}
			}
		}
	}
	type undoEntry struct {
		vi   int
		prev *ir.Value
	}
	cur := make([]*ir.Value, len(vars))
	var undo []undoEntry
	setCur := func(vi int, v *ir.Value) {
		if cur[vi] != v {
			undo = append(undo, undoEntry{vi: vi, prev: cur[vi]})
			cur[vi] = v
		}
	}
	var walk func(b *ir.Block)
	walk = func(b *ir.Block) {
		mark := len(undo)
		if uint(b.ID) < uint(nb) {
			for _, ph := range blockPhis[b.ID] {
				setCur(ph.vi, ph.p)
			}
		}
		for _, p := range b.Params {
			if vi := lookupOrig(p); vi >= 0 {
				setCur(vi, p)
			}
		}
		for _, v := range b.Values {
			for i, a := range v.Args {
				if vi := lookupOrig(a); vi >= 0 && cur[vi] != nil {
					v.Args[i] = cur[vi]
				}
			}
			if vi := lookupOrig(v); vi >= 0 {
				setCur(vi, v)
			}
			if vis := valDefs[v]; vis != nil {
				for _, vi := range vis {
					setCur(vi, v)
				}
			}
		}
		if b.Term.Cond != nil {
			if vi := lookupOrig(b.Term.Cond); vi >= 0 && cur[vi] != nil {
				b.Term.Cond = cur[vi]
			}
		}
		for i, a := range b.Term.Args {
			if vi := lookupOrig(a); vi >= 0 && cur[vi] != nil {
				b.Term.Args[i] = cur[vi]
			}
		}
		for si := range b.Term.Succs {
			e := &b.Term.Succs[si]
			for i, a := range e.Args {
				if vi := lookupOrig(a); vi >= 0 && cur[vi] != nil {
					e.Args[i] = cur[vi]
				}
			}
			if uint(e.To.ID) < uint(nb) {
				for _, ph := range blockPhis[e.To.ID] {
					arg := cur[ph.vi]
					if arg == nil {
						arg = zeroValue(r.entry, vars[ph.vi].orig.Type)
					}
					e.Args = append(e.Args, arg)
				}
			}
		}
		for _, c := range dom.Children(b) {
			walk(c)
		}
		for len(undo) > mark {
			u := undo[len(undo)-1]
			undo = undo[:len(undo)-1]
			cur[u.vi] = u.prev
		}
	}
	walk(r.entry)
}
