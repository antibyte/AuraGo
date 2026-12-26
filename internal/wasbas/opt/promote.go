package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// promoteParam is a block param that promote added for global number idx.
type promoteParam struct {
	idx int
	p   *ir.Value
}

// promoteState is one run of promote over $main.
type promoteState struct {
	dom    *ir.DomTree
	uses   *analysis.UseTable
	index  map[*ir.Global]int
	init   map[*ir.Value]bool
	params map[*ir.Block][]promoteParam
	dead   map[*ir.Value]bool
}

// promote keeps the module globals that only $main references in SSA values (P5 Part 0 §5.1,
// change request C1-1). It runs on $main only. A global qualifies when no other function reads
// or writes it (analysis.Effects.MainOnly; m.QBFlush counts) and $main sets it or reads it at
// least twice.
//
// It is mem2reg. A GlobalGet at the top of the entry block gives the initial value. Block params
// go to the iterated dominance frontier of the blocks that set the global, where the global is
// live on entry. A walk over the dominator tree replaces every other GlobalGet with the current
// value, drops every GlobalSet and passes the current value on every edge into a new param.
// Edges are edges whatever made them, so On Error handlers, RESUME and GOSUB return switches
// and the branches after catchable checks and calls need nothing special. A promoted global
// passed ByRef is already copy-in/copy-out. Unreachable blocks of $main are removed first, so
// that every edge into a new param comes from a block the walk renames. The global itself stays
// in the module.
func promote(pc *passCtx, f *ir.Func) bool {
	if f != pc.m.Entry {
		return false
	}
	globals := promoteGlobals(pc.effects(), f)
	if len(globals) == 0 {
		return false
	}
	f.RemoveUnreachable()
	s := &promoteState{
		dom:    f.Dominators(),
		index:  map[*ir.Global]int{},
		init:   map[*ir.Value]bool{},
		params: map[*ir.Block][]promoteParam{},
		dead:   map[*ir.Value]bool{},
	}
	for i, g := range globals {
		s.index[g] = i
	}
	s.place(f, globals)
	entry := f.Entry()
	cur := make([]*ir.Value, len(globals))
	for i, g := range globals {
		v := entry.InsertValue(i, ir.OpGlobalGet, g.Type)
		v.Global = g
		s.init[v] = true
		cur[i] = v
	}
	s.uses = analysis.NewUseTable(f)
	s.rename(entry, cur)
	for _, b := range f.Blocks {
		filterValues(b, func(v *ir.Value) bool { return !s.dead[v] })
	}
	return true
}

// promoteGlobals lists the globals promote rewrites, in the order $main first mentions them.
func promoteGlobals(e *analysis.Effects, f *ir.Func) []*ir.Global {
	gets, sets := map[*ir.Global]int{}, map[*ir.Global]int{}
	var order []*ir.Global
	for _, b := range f.RPO() {
		for _, v := range b.Values {
			g := v.Global
			if g == nil || (v.Op != ir.OpGlobalGet && v.Op != ir.OpGlobalSet) {
				continue
			}
			if gets[g]+sets[g] == 0 {
				order = append(order, g)
			}
			if v.Op == ir.OpGlobalSet {
				sets[g]++
			} else {
				gets[g]++
			}
		}
	}
	var out []*ir.Global
	for _, g := range order {
		if e.MainOnly(g) && (sets[g] > 0 || gets[g] > 1) {
			out = append(out, g)
		}
	}
	return out
}

// place adds the params of every promoted global (pruned SSA): at the iterated dominance
// frontier (analysis.Frontiers) of the blocks that set the global, but only in blocks where the
// global is live on entry. Params are added global by global, so their order is fixed.
func (s *promoteState) place(f *ir.Func, globals []*ir.Global) {
	df := analysis.Frontiers(f, s.dom)
	n := len(globals)
	defs := make([][]*ir.Block, n)
	def := make([]map[*ir.Block]bool, n)
	live := make([]map[*ir.Block]bool, n)
	work := make([][]*ir.Block, n)
	for i := range globals {
		def[i], live[i] = map[*ir.Block]bool{}, map[*ir.Block]bool{}
	}
	for _, b := range f.RPO() {
		for _, v := range b.Values {
			i, ok := s.index[v.Global]
			switch {
			case !ok:
			case v.Op == ir.OpGlobalSet && !def[i][b]:
				def[i][b] = true
				defs[i] = append(defs[i], b)
			case v.Op == ir.OpGlobalGet && !def[i][b] && !live[i][b]:
				live[i][b] = true
				work[i] = append(work[i], b)
			}
		}
	}
	for i, g := range globals {
		// A block is live on entry when it reads the global before setting it, or when it
		// does not set it and a successor is live on entry.
		w := work[i]
		for len(w) > 0 {
			b := w[len(w)-1]
			w = w[:len(w)-1]
			for _, p := range b.Preds {
				if !live[i][p] && !def[i][p] {
					live[i][p] = true
					w = append(w, p)
				}
			}
		}
		placed, queued := map[*ir.Block]bool{}, map[*ir.Block]bool{}
		q := append([]*ir.Block(nil), defs[i]...)
		for _, b := range q {
			queued[b] = true
		}
		for len(q) > 0 {
			b := q[len(q)-1]
			q = q[:len(q)-1]
			for _, y := range df[b] {
				if placed[y] || !live[i][y] {
					continue
				}
				placed[y] = true
				s.params[y] = append(s.params[y], promoteParam{idx: i, p: y.AddParam(g.Type)})
				if !queued[y] {
					queued[y] = true
					q = append(q, y)
				}
			}
		}
	}
}

// rename walks the dominator tree from b. in holds the current value of every promoted global
// at the start of b's immediate dominator's end; b works on its own copy.
func (s *promoteState) rename(b *ir.Block, in []*ir.Value) {
	cur := append([]*ir.Value(nil), in...)
	for _, pp := range s.params[b] {
		cur[pp.idx] = pp.p
	}
	for _, v := range b.Values {
		i, ok := s.index[v.Global]
		if !ok || s.init[v] {
			continue
		}
		switch v.Op {
		case ir.OpGlobalGet:
			s.uses.Replace(v, cur[i])
			s.dead[v] = true
		case ir.OpGlobalSet:
			cur[i] = v.Args[0]
			s.dead[v] = true
		}
	}
	for k := range b.Term.Succs {
		e := &b.Term.Succs[k]
		for _, pp := range s.params[e.To] {
			e.Args = append(e.Args, cur[pp.idx])
		}
	}
	for _, c := range s.dom.Children(b) {
		s.rename(c, cur)
	}
}
