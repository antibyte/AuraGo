package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// loopShape is a simplified natural loop.
type loopShape struct {
	forest    *analysis.Forest // recomputed after the simplification
	loop      *analysis.Loop   // the loop with the same header in forest
	preheader *ir.Block        // the only predecessor of the header outside the loop; ends with a jump to it
	latch     *ir.Block        // the only predecessor of the header inside the loop; ends with a jump to it
	exits     []*ir.Block      // dedicated exit blocks (every predecessor in the loop), in Exits order
}

// loopEdge is successor i of block b.
type loopEdge struct {
	b *ir.Block
	i int
}

// loopSimplify gives l a dedicated preheader, a single latch and dedicated exits by splitting edges.
// A new block receives the edge args as its own params and passes them on with a jump.
// It recomputes Preds and the forest. It changes nothing when l already has that shape.
// changed reports whether blocks were added.
//
// New blocks are appended to f.Blocks. A block that is not in l, unreachable ones included,
// counts as outside, so the shape holds for every predecessor in f.Blocks.
func loopSimplify(f *ir.Func, l *analysis.Loop) (s *loopShape, changed bool) {
	h := l.Header
	var outside, inside []loopEdge
	for _, b := range f.Blocks {
		for i, e := range b.Term.Succs {
			if e.To != h {
				continue
			}
			if l.Contains(b) {
				inside = append(inside, loopEdge{b, i})
			} else {
				outside = append(outside, loopEdge{b, i})
			}
		}
	}
	pre := loopOnly(outside)
	if pre == nil {
		pre, changed = loopSplit(f, h, outside), true
	}
	latch := loopOnly(inside)
	if latch == nil {
		latch, changed = loopSplit(f, h, inside), true
	}
	var targets []*ir.Block
	from := map[*ir.Block][]loopEdge{}
	for _, x := range l.Exits {
		to := x.To()
		if from[to] == nil {
			targets = append(targets, to)
		}
		from[to] = append(from[to], loopEdge{x.From, x.Succ})
	}
	for _, to := range targets {
		if !loopDedicated(f, l, to) {
			loopSplit(f, to, from[to])
			changed = true
		}
	}
	if changed {
		f.ComputePreds()
	}
	s = &loopShape{forest: analysis.Loops(f), preheader: pre, latch: latch}
	for _, nl := range s.forest.Loops {
		if nl.Header == h {
			s.loop = nl
			break
		}
	}
	if s.loop != nil {
		seen := map[*ir.Block]bool{}
		for _, x := range s.loop.Exits {
			if to := x.To(); !seen[to] {
				seen[to] = true
				s.exits = append(s.exits, to)
			}
		}
	}
	return s, changed
}

// loopOnly returns the source of the single edge in edges when that source ends with a jump.
func loopOnly(edges []loopEdge) *ir.Block {
	if len(edges) == 1 && edges[0].b.Term.Kind == ir.TermJump {
		return edges[0].b
	}
	return nil
}

// loopSplit redirects edges to a new block whose params mirror the params of to and which
// jumps to to with them. The caller recomputes Preds.
func loopSplit(f *ir.Func, to *ir.Block, edges []loopEdge) *ir.Block {
	nb := f.NewBlock()
	args := make([]*ir.Value, len(to.Params))
	for k, p := range to.Params {
		args[k] = nb.AddParam(p.Type)
	}
	for _, e := range edges {
		e.b.Term.Succs[e.i].To = nb
	}
	nb.SetJump(to, args...)
	return nb
}

// loopDedicated reports whether every edge into to leaves a block of l.
func loopDedicated(f *ir.Func, l *analysis.Loop, to *ir.Block) bool {
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			if e.To == to && !l.Contains(b) {
				return false
			}
		}
	}
	return true
}
