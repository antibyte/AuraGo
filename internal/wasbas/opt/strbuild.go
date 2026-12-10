package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// sbMatch is a loop that strBuild rewrites: the header param s and the chain c_1 ... c_k of
// $rt_str_concat calls whose last element the latch passes back for s (P5 Part 0 section 5.6,
// change request D3-1).
type sbMatch struct {
	loop  *analysis.Loop
	s     *ir.Value
	chain []*ir.Value
}

// strBuild turns "s = s + x_1 + ... + x_k" in a loop into a string builder: rt_sb_new(s0) at the
// end of the preheader, rt_sb_add(b, x_j) in place of every concat of the chain, and
// rt_sb_str(b) at the start of the one exit block for the uses of s after the loop. Loops are
// tried innermost first, each header param at most once per run.
func strBuild(pc *passCtx, f *ir.Func) bool {
	changed := false
	tried := map[*ir.Value]bool{}
	for {
		fo := analysis.Loops(f)
		if fo.Irreducible {
			return changed
		}
		mt := sbFind(f, fo, tried)
		if mt == nil {
			return changed
		}
		tried[mt.s] = true
		if sbRewrite(pc.m, f, mt) {
			changed = true
		}
	}
}

// sbFind returns the first match, inner loops before outer ones, or nil.
func sbFind(f *ir.Func, fo *analysis.Forest, tried map[*ir.Value]bool) *sbMatch {
	var u analysis.UseMap
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		l := fo.Loops[i]
		for _, s := range l.Header.Params {
			if tried[s] || !sbIsStr(s.Type) {
				continue
			}
			if u == nil {
				u = analysis.Uses(f)
			}
			if mt := sbCheck(f, fo, l, s, u); mt != nil {
				return mt
			}
		}
	}
	return nil
}

// sbIsStr reports whether t is ref $str.
func sbIsStr(t ir.Type) bool {
	return t.Kind == ir.KRef && t.Heap != nil && t.Heap.Kind == ir.HString
}

// sbCheck matches header param s of l before any simplification. It also predicts what
// loopSimplify will do, so that a loop which cannot be rewritten is never split (section 5.0
// rule 6).
func sbCheck(f *ir.Func, fo *analysis.Forest, l *analysis.Loop, s *ir.Value, u analysis.UseMap) *sbMatch {
	var last *ir.Value
	edges := 0
	for _, b := range l.Latches {
		for _, e := range b.Term.Succs {
			if e.To == l.Header {
				edges++
				last = e.Args[s.AuxInt]
			}
		}
	}
	if edges != 1 {
		return nil
	}
	chain := sbChain(fo, l, s, last, u)
	if chain == nil || !sbNoExitAfter(l, chain[0].Block) {
		return nil
	}
	x := sbExitTarget(l)
	if x == nil {
		return nil
	}
	outside, params, ok := sbUses(l, s, chain[0], x, u)
	if !ok {
		return nil
	}
	if sbOutsidePred(f, l, x) {
		// loopSimplify gives the one exit edge a block of its own, which nothing after it can use.
		if len(l.Exits) != 1 || len(outside) > 0 {
			return nil
		}
		return &sbMatch{loop: l, s: s, chain: chain}
	}
	for _, o := range outside {
		if !fo.Dom.Dominates(x, o.Block) {
			return nil
		}
	}
	for _, p := range params {
		if !sbAllPass(f, x, s, p) {
			return nil
		}
	}
	return &sbMatch{loop: l, s: s, chain: chain}
}

// sbChain walks from the latch arg back to s through left operands. Every step must be a
// $rt_str_concat call with exactly one use, in a block whose innermost loop is l, and with a
// right operand defined in l. It returns c_1 ... c_k, or nil.
func sbChain(fo *analysis.Forest, l *analysis.Loop, s, last *ir.Value, u analysis.UseMap) []*ir.Value {
	var rev []*ir.Value
	for v := last; v != s; v = v.Args[0] {
		if v.Op != ir.OpCall || v.Func == nil || v.Func.Name != "$rt_str_concat" || len(v.Args) != 2 {
			return nil
		}
		if fo.Innermost(v.Block) != l || len(u[v]) != 1 || !l.Contains(v.Args[1].Block) {
			return nil
		}
		rev = append(rev, v)
	}
	if len(rev) == 0 {
		return nil
	}
	chain := make([]*ir.Value, len(rev))
	for i, v := range rev {
		chain[len(rev)-1-i] = v
	}
	return chain
}

// sbNoExitAfter reports whether every path from start stays in l until it reaches the header,
// so an iteration that runs c_1 runs the whole chain before it can leave the loop.
func sbNoExitAfter(l *analysis.Loop, start *ir.Block) bool {
	seen := map[*ir.Block]bool{start: true}
	work := []*ir.Block{start}
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		for _, e := range b.Term.Succs {
			switch {
			case !l.Contains(e.To):
				return false
			case e.To == l.Header || seen[e.To]:
			default:
				seen[e.To] = true
				work = append(work, e.To)
			}
		}
	}
	return true
}

// sbExitTarget returns the block that every exit edge of l enters, or nil.
func sbExitTarget(l *analysis.Loop) *ir.Block {
	var x *ir.Block
	for _, e := range l.Exits {
		if x != nil && e.To() != x {
			return nil
		}
		x = e.To()
	}
	return x
}

// sbOutsidePred reports whether x has a predecessor outside l.
func sbOutsidePred(f *ir.Func, l *analysis.Loop, x *ir.Block) bool {
	for _, b := range f.Blocks {
		if l.Contains(b) {
			continue
		}
		for _, e := range b.Term.Succs {
			if e.To == x {
				return true
			}
		}
	}
	return false
}

// sbUses sorts the uses of s: the left operand of c_1, edge args into exit (their param
// positions) and uses outside l. Any other use inside l makes ok false.
func sbUses(l *analysis.Loop, s, c1 *ir.Value, exit *ir.Block, u analysis.UseMap) (outside []analysis.Use, params []int, ok bool) {
	for _, x := range u[s] {
		switch {
		case x.Kind == analysis.UseArg && x.User == c1 && x.Index == 0:
		case !l.Contains(x.Block):
			outside = append(outside, x)
		case x.Kind == analysis.UseEdge && x.Block.Term.Succs[x.Succ].To == exit:
			params = append(params, x.Index)
		default:
			return nil, nil, false
		}
	}
	return outside, params, true
}

// sbAllPass reports whether every edge into exit passes s at param position p.
func sbAllPass(f *ir.Func, exit *ir.Block, s *ir.Value, p int) bool {
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			if e.To == exit && (p >= len(e.Args) || e.Args[p] != s) {
				return false
			}
		}
	}
	return true
}

// sbOneExit returns the only distinct block of exits, or nil.
func sbOneExit(exits []*ir.Block) *ir.Block {
	if len(exits) == 0 {
		return nil
	}
	for _, x := range exits[1:] {
		if x != exits[0] {
			return nil
		}
	}
	return exits[0]
}

// sbStore writes v into the operand slot of x.
func sbStore(x analysis.Use, v *ir.Value) {
	switch x.Kind {
	case analysis.UseArg:
		x.User.Args[x.Index] = v
	case analysis.UseCond:
		x.Block.Term.Cond = v
	case analysis.UseRet:
		x.Block.Term.Args[x.Index] = v
	case analysis.UseEdge:
		x.Block.Term.Succs[x.Succ].Args[x.Index] = v
	}
}

// sbRewrite simplifies the loop, checks the match again on the simplified shape and rewrites
// it. It reports whether the IR changed; a simplification alone counts.
func sbRewrite(m *ir.Module, f *ir.Func, mt *sbMatch) bool {
	sh, changed := loopSimplify(f, mt.loop)
	if sh == nil {
		return changed
	}
	exit := sbOneExit(sh.exits)
	if exit == nil {
		return changed
	}
	s, chain := mt.s, mt.chain
	last := chain[len(chain)-1]
	u := analysis.Uses(f)
	outside, params, ok := sbUses(sh.loop, s, chain[0], exit, u)
	if !ok || len(u[last]) != 1 {
		return changed
	}
	for _, o := range outside {
		if !sh.forest.Dom.Dominates(exit, o.Block) {
			return changed
		}
	}
	for _, p := range params {
		if !sbAllPass(f, exit, s, p) {
			return changed
		}
	}
	pre := sh.preheader
	b := pre.NewValue(ir.OpCall, ir.Ref(rtlib.SBType(m)), pre.Term.Succs[0].Args[s.AuxInt])
	b.Func = rtlib.Require(m, "rt_sb_new")
	add := rtlib.Require(m, "rt_sb_add")
	// The latch passes s itself back; copyprop folds the header param to s0.
	sbStore(u[last][0], s)
	for _, c := range chain {
		c.Func, c.Type, c.Args = add, ir.Void, []*ir.Value{b, c.Args[1]}
	}
	if len(outside) == 0 && len(params) == 0 {
		return true
	}
	str := exit.InsertValue(0, ir.OpCall, ir.Ref(m.StrType()), b)
	str.Func = rtlib.Require(m, "rt_sb_str")
	for _, o := range outside {
		sbStore(o, str)
	}
	for _, p := range params {
		u.Replace(exit.Params[p], str)
	}
	return true
}
