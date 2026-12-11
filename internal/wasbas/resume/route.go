package resume

import (
	"slices"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// H3 of P5b Part 0 17.6, loop-safe resume entries (with Loops on). No state block jumps into a
// loop. The route of resume point k leaves S_k and enters each loop of its chain, the loops
// around its target outermost first, through the loop's preheader with route = k. A header that
// a route passes through tests its route param: -1, passed by every normal entry and every back
// edge, runs the header's original code; k goes on to the next hop of route k. The last hop
// continues at the target T_k (join_k, or fetch_k for a host call with a fetch import), or, for
// the shortcut, at the preheader of the innermost header with the jump args of join_k. A live
// value defined in the chain loop of depth d is reloaded from the frame in hop d, a live header
// param travels as the edge arg into its preheader, and every other live value keeps the load
// of S_k (CR H-1). repair then rebuilds SSA form with these definitions.

// routeHead is one header H on a route. pre is its preheader P_H and nOrig its param count before
// routing. When passed is set a route goes through H: H gets the i32 param route and the route
// test, its original values and terminator move to body, and hops[k] is the block that route k
// enters from H (nil when route k does not pass H).
type routeHead struct {
	h      *ir.Block
	loop   *analysis.Loop
	passed bool
	nOrig  int
	pre    *ir.Block
	route  *ir.Value
	body   *ir.Block
	hops   []*ir.Block
}

// routePlan is the route of resume point k. heads is its chain, outermost first, and short marks
// the shortcut. level[i] is the depth of the innermost chain loop that holds the definition of
// rp.live[i] (0 for none) and param[i] tells whether that definition is the param of the loop's
// header. hops[0] is S_k and hops[d] is entered from heads[d-1].
type routePlan struct {
	k     int
	rp    *resumePoint
	heads []*routeHead
	short bool
	level []int
	param []bool
	hops  []*ir.Block
}

// routing is the H3 plan of one function: the headers in loop forest order and one plan per
// resume point whose target lies in a loop.
type routing struct {
	heads []*routeHead
	plans []*routePlan
}

// routeDef is an extra definition for repair: val in block defines orig.
type routeDef struct {
	orig  *ir.Value
	block *ir.Block
	val   *ir.Value
}

// routeConst appends the i32 constant x to b.
func routeConst(b *ir.Block, x int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = x
	return v
}

// liveIndex returns the index i with resolve(rp.live[i]) == x, or -1.
func (r *rewriter) liveIndex(rp *resumePoint, x *ir.Value) int {
	for i, y := range rp.live {
		if r.resolve(y) == x {
			return i
		}
	}
	return -1
}

// planRoutes is item 1 of H3, run after every split and before fill. It returns nil when f is
// irreducible (H3 then leaves f as it is) or when no target lies in a loop. A target that is a
// loop header cannot occur (join and fetch blocks have one predecessor) and is skipped.
func (r *rewriter) planRoutes() *routing {
	fo := analysis.Loops(r.f)
	if fo.Irreducible {
		return nil
	}
	rt := &routing{}
	byLoop := map[*analysis.Loop]*routeHead{}
	for k, rp := range r.rps {
		target := rp.join
		if rp.fetch != nil {
			target = rp.fetch
		}
		inner := fo.Innermost(target)
		if inner == nil || inner.Header == target {
			continue
		}
		var chain []*analysis.Loop
		for l := inner; l != nil; l = l.Parent {
			chain = append(chain, l)
		}
		slices.Reverse(chain)
		n := len(chain)
		p := &routePlan{k: k, rp: rp, short: r.shortRoute(rp, inner.Header), level: make([]int, len(rp.live)), param: make([]bool, len(rp.live))}
		for i, x := range rp.live {
			c := r.resolve(x)
			for d := n; d >= 1; d-- {
				if chain[d-1].Contains(c.Block) {
					p.level[i] = d
					p.param[i] = c.Op == ir.OpParam && c.Block == chain[d-1].Header
					break
				}
			}
		}
		for d, l := range chain {
			hd := byLoop[l]
			if hd == nil {
				hd = &routeHead{h: l.Header, loop: l, hops: make([]*ir.Block, len(r.rps))}
				byLoop[l] = hd
			}
			if d < n-1 || !p.short {
				hd.passed = true
			}
			p.heads = append(p.heads, hd)
		}
		rt.plans = append(rt.plans, p)
	}
	if len(rt.plans) == 0 {
		return nil
	}
	for _, l := range fo.Loops {
		if hd := byLoop[l]; hd != nil {
			rt.heads = append(rt.heads, hd)
		}
	}
	return rt
}

// shortRoute reports the shortcut of item 2: the target is join_k, which has no params, holds
// only constants and jumps to the innermost header h with args that are those constants or
// values live at the resume point.
func (r *rewriter) shortRoute(rp *resumePoint, h *ir.Block) bool {
	j := rp.join
	if rp.fetch != nil || len(j.Params) != 0 || j.Term.Kind != ir.TermJump || j.Term.Succs[0].To != h {
		return false
	}
	for _, v := range j.Values {
		if !rematerializable(v) {
			return false
		}
	}
	for _, a := range j.Term.Succs[0].Args {
		if a.Block != j && r.liveIndex(rp, a) < 0 {
			return false
		}
	}
	return true
}

// applyRoutes is items 3 to 5 of H3, run after newEntry and before repair. Loop membership is
// that of planRoutes: an edge into a header from outside its loop goes to the preheader.
func (r *rewriter) applyRoutes(rt *routing) {
	f := r.f
	blocks := append([]*ir.Block(nil), f.Blocks...)
	headOf := map[*ir.Block]*routeHead{}
	for _, hd := range rt.heads {
		hd.nOrig = len(hd.h.Params)
		hd.pre = f.NewBlock()
		for _, p := range hd.h.Params {
			hd.pre.AddParam(p.Type)
		}
		if hd.passed {
			hd.pre.AddParam(ir.I32)
			hd.route = hd.h.AddParam(ir.I32)
		}
		headOf[hd.h] = hd
	}
	for _, b := range blocks {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			hd := headOf[e.To]
			if hd == nil {
				continue
			}
			if !hd.loop.Contains(b) {
				e.To = hd.pre
			}
			if hd.passed {
				e.Args = append(e.Args, routeConst(b, -1))
			}
		}
	}
	for _, hd := range rt.heads {
		hd.pre.SetJump(hd.h, hd.pre.Params...)
		if !hd.passed {
			continue
		}
		hd.body = f.NewBlock()
		hd.body.Values = hd.h.Values
		for _, v := range hd.body.Values {
			v.Block = hd.body
		}
		hd.h.Values = nil
		hd.body.Term = hd.h.Term
		hd.h.Term = ir.Terminator{}
	}
	for _, p := range rt.plans {
		last := len(p.heads)
		if p.short {
			last--
		}
		p.hops = make([]*ir.Block, last+1)
		p.hops[0] = p.rp.state
		for d := 1; d <= last; d++ {
			p.hops[d] = f.NewBlock()
			p.heads[d-1].hops[p.k] = p.hops[d]
		}
	}
	for _, hd := range rt.heads {
		if hd.passed {
			r.routeTest(hd)
		}
	}
	loads := false
	for _, p := range rt.plans {
		if r.fillRoute(p) {
			loads = true
		}
	}
	if loads {
		r.routeVars = append(r.routeVars, r.fr)
	}
}

// routeTest ends the passed header with its route test: -1 runs the moved body, and each route
// k that passes the header goes on to its hop. Several routes are told apart by one compare per
// extra route, in k order (CR H-9).
func (r *rewriter) routeTest(hd *routeHead) {
	var ks []int
	for k, hop := range hd.hops {
		if hop != nil {
			ks = append(ks, k)
		}
	}
	h := hd.h
	if len(ks) == 0 {
		h.SetJump(hd.body)
		return
	}
	next := hd.hops[ks[len(ks)-1]]
	for i := len(ks) - 2; i >= 0; i-- {
		tb := r.f.NewBlock()
		c := tb.NewValue(ir.OpEq, ir.I32, hd.route, routeConst(tb, int64(ks[i])))
		tb.SetIf(c, ir.Edge{To: hd.hops[ks[i]]}, ir.Edge{To: next})
		next = tb
	}
	t := h.NewValue(ir.OpEq, ir.I32, hd.route, routeConst(h, -1))
	h.SetIf(t, ir.Edge{To: hd.body}, ir.Edge{To: next})
}

// fillRoute ends S_k and every hop of p. It records the frame loads of the hops as repair
// definitions and the call results of a non-host S_k as repair variables, and reports whether a
// hop loads from the frame (r.fr is then a repair variable too).
func (r *rewriter) fillRoute(p *routePlan) bool {
	rp, s := p.rp, p.rp.state
	n := len(p.heads)
	last := len(p.hops) - 1
	var res []*ir.Value
	if !rp.host {
		res = append(res, s.Term.Succs[1].Args...)
	}
	r.routeVars = append(r.routeVars, res...)
	loads := false
	got := make([]map[int]*ir.Value, last+1)
	valAt := func(d, i int) *ir.Value {
		if d == 0 {
			return s.Values[i]
		}
		if got[d] == nil {
			got[d] = map[int]*ir.Value{}
		}
		if g := got[d][i]; g != nil {
			return g
		}
		slot := r.layout.slotOf[rp.live[i]]
		g := p.hops[d].NewValue(ir.OpStructGet, r.layout.slots[slot], r.fr)
		g.Heap = r.frame
		g.AuxInt = int64(slot + 1)
		got[d][i] = g
		loads = true
		return g
	}
	supply := make([][]*ir.Value, n)
	for d, hd := range p.heads {
		supply[d] = make([]*ir.Value, hd.nOrig)
	}
	for i, x := range rp.live {
		l := p.level[i]
		if l == 0 || (p.short && l == n) {
			continue
		}
		c := r.resolve(x)
		if p.param[i] {
			supply[l-1][c.AuxInt] = valAt(l-1, i)
			continue
		}
		r.routeDefs = append(r.routeDefs, routeDef{orig: c, block: p.hops[l], val: valAt(l, i)})
	}
	for d := 0; d <= last; d++ {
		hop := p.hops[d]
		var to *ir.Block
		var args []*ir.Value
		switch {
		case d == n:
			to = rp.join
			if rp.fetch != nil {
				to = rp.fetch
			}
			args = res
		case p.short && d == n-1:
			hd := p.heads[d]
			to = hd.pre
			for _, a := range rp.join.Term.Succs[0].Args[:hd.nOrig] {
				if a.Block == rp.join {
					args = append(args, cloneConst(hop, a))
				} else {
					args = append(args, valAt(d, r.liveIndex(rp, a)))
				}
			}
			if hd.passed {
				args = append(args, routeConst(hop, -1))
			}
		default:
			hd := p.heads[d]
			to = hd.pre
			for j, v := range supply[d] {
				if v == nil {
					v = zeroValue(hop, hd.h.Params[j].Type)
				}
				args = append(args, v)
			}
			args = append(args, routeConst(hop, int64(p.k)))
		}
		if d == 0 && !rp.host {
			hop.SetIf(hop.Term.Cond, ir.Edge{To: rp.exit}, ir.Edge{To: to, Args: args})
		} else {
			hop.SetJump(to, args...)
		}
	}
	return loads
}
