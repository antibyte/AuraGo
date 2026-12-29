package opt

import (
	"slices"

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
	join  *ir.Value // optional final append merged with its unchanged prefix
}

// strBuild turns "s = s + x_1 + ... + x_k" in a loop into a string builder: rt_sb_new(s0) at the
// end of the preheader, rt_sb_add(b, x_j) in place of every concat of the chain, and
// rt_sb_str(b) at the start of the one exit block for the uses of s after the loop. Loops are
// tried innermost first, each header param at most once per run. Outside catchable programs
// sbRewrite appends Mid$ slices and Chr$ units directly. sbCodeAt fuses Asc(Mid$(w, k, 1))
// anywhere in f, irreducible functions included.
func strBuild(pc *passCtx, f *ir.Func) bool {
	changed := sbCodeAt(pc.m, f)
	if sbInstrChar(pc.m, f) {
		changed = true
	}
	if !sbHasAccumulator(f) {
		return changed
	}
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

// Most functions need no loop forest for this pass.
func sbHasAccumulator(f *ir.Func) bool {
	for _, b := range f.Blocks {
		if b == f.Entry() {
			continue
		}
		for _, v := range b.Params {
			if sbIsStr(v.Type) {
				return true
			}
		}
	}
	return false
}

// sbFind returns the first match, inner loops before outer ones, or nil.
func sbFind(f *ir.Func, fo *analysis.Forest, tried map[*ir.Value]bool) *sbMatch {
	var u *analysis.UseTable
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		l := fo.Loops[i]
		for _, s := range l.Header.Params {
			if tried[s] || !sbIsStr(s.Type) {
				continue
			}
			if u == nil {
				u = analysis.NewUseTable(f)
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
func sbCheck(f *ir.Func, fo *analysis.Forest, l *analysis.Loop, s *ir.Value, u *analysis.UseTable) *sbMatch {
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
	mt := &sbMatch{loop: l, s: s}
	if last.Op == ir.OpParam && last.Block != l.Header {
		appendCall := sbOptional(f, fo, l, last, u)
		if appendCall == nil {
			return nil
		}
		mt.join = last
		mt.chain = append(mt.chain, appendCall)
		last = appendCall.Args[0]
	}
	if !mt.sbChain(fo, last, u) || !sbNoExitAfter(l, mt.chain[0].Block) {
		return nil
	}
	x := sbExitTarget(l)
	if x == nil {
		return nil
	}
	outside, params, ok := mt.sbUses(l, x, u)
	if !ok {
		return nil
	}
	if sbOutsidePred(f, l, x) {
		// loopSimplify gives the one exit edge a block of its own, which nothing after it can use.
		if len(l.Exits) != 1 || len(outside) > 0 {
			return nil
		}
		return mt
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
	return mt
}

// Match the diamond for "If cond Then s = s & suffix" at the end of
// an iteration. The append must run only on its own arm and flow directly
// into the latch. The other edge passes exactly its unmodified prefix.
func sbOptional(f *ir.Func, fo *analysis.Forest, l *analysis.Loop, join *ir.Value, u *analysis.UseTable) *ir.Value {
	b := join.Block
	if b.Term.Kind != ir.TermJump || b.Term.Succs[0].To != l.Header || len(u.Of(join)) != 1 {
		return nil
	}
	var branch, arm *ir.Block
	var prefix, call *ir.Value
	for _, p := range f.Blocks {
		for _, e := range p.Term.Succs {
			if e.To != b {
				continue
			}
			switch {
			case p.Term.Kind == ir.TermIf && branch == nil:
				branch, prefix = p, e.Args[join.AuxInt]
			case p.Term.Kind == ir.TermJump && arm == nil:
				arm, call = p, e.Args[join.AuxInt]
			default:
				return nil
			}
		}
	}
	if branch == nil || arm == nil || fo.Innermost(branch) != l || fo.Innermost(arm) != l || fo.Dom.Idom(arm) != branch ||
		(branch.Term.Succs[0].To != arm && branch.Term.Succs[1].To != arm) ||
		!sbIsCall(call, "$rt_str_concat", 2) || call.Block != arm || call.Args[0] != prefix || len(u.Of(call)) != 1 {
		return nil
	}
	return call
}

// Walk the concatenations backwards. A prefix before an optional append
// has exactly two uses (the append and the bypass edge). A suffix may be
// loop-invariant: it is still read at the original call site.
func (mt *sbMatch) sbChain(fo *analysis.Forest, last *ir.Value, u *analysis.UseTable) bool {
	for v := last; v != mt.s; v = v.Args[0] {
		uses := 1
		if v == last && mt.join != nil {
			uses++
		}
		if !sbIsCall(v, "$rt_str_concat", 2) || fo.Innermost(v.Block) != mt.loop || len(u.Of(v)) != uses {
			return false
		}
		mt.chain = append(mt.chain, v)
	}
	slices.Reverse(mt.chain)
	return len(mt.chain) != 0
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

// Only the first append, its optional bypass and exit edges may read s in the loop.
func (mt *sbMatch) sbUses(l *analysis.Loop, exit *ir.Block, u *analysis.UseTable) (outside []analysis.Use, params []int, ok bool) {
	for _, x := range u.Of(mt.s) {
		switch {
		case x.Kind == analysis.UseArg && x.User == mt.chain[0] && x.Index == 0:
		case mt.join != nil && x.Kind == analysis.UseEdge && x.Block.Term.Succs[x.Succ].To == mt.join.Block && x.Index == int(mt.join.AuxInt):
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
	if mt.join != nil {
		last = mt.join
	}
	u := analysis.NewUseTable(f)
	outside, params, ok := mt.sbUses(sh.loop, exit, u)
	if !ok || len(u.Of(last)) != 1 {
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
	// The latch passes s itself back; copyprop folds the header param to s0.
	sbStore(u.Of(last)[0], s)
	if mt.join != nil {
		removeParam(last.Block, int(last.AuxInt), incoming(f)[last.Block])
	}
	fuse := !sbCatchable(m)
	var add, addSlice, addChr, addUnit *ir.Func
	for _, c := range chain {
		x := c.Args[1]
		if fuse && x.Op == ir.OpConstStr && len(m.Strings[x.AuxInt]) == 1 {
			if addUnit == nil {
				addUnit = rtlib.Require(m, "rt_sb_add_unit")
			}
			uVal := constAt(c, int64(m.Strings[x.AuxInt][0]))
			c.Func, c.Type, c.Args = addUnit, ir.Void, []*ir.Value{b, uVal}
			continue
		}
		if fuse && sbCanFuse(c, x, u) {
			if sbIsCall(x, "$rt_str_chr", 2) {
				if addChr == nil {
					addChr = rtlib.Require(m, "rt_sb_add_chr")
				}
				c.Func, c.Type, c.Args = addChr, ir.Void, []*ir.Value{b, x.Args[0], x.Args[1]}
			} else {
				if addSlice == nil {
					addSlice = rtlib.Require(m, "rt_sb_add_slice")
				}
				c.Func, c.Type, c.Args = addSlice, ir.Void, []*ir.Value{b, x.Args[0], x.Args[1], x.Args[2], x.Args[3]}
			}
			filterValues(x.Block, func(v *ir.Value) bool { return v != x })
			continue
		}
		if add == nil {
			add = rtlib.Require(m, "rt_sb_add")
		}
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

// sbCatchable reports whether m is a catchable program, one with the exception global $wb_exc.
// Lowering's unwind pass has rewritten the rtlib functions of such a program before opt runs, so
// a function this pass requires later would keep a fatal raise where Mid$, Chr$ and Asc raise
// a catchable error 5. Disable these fusions in that case.
func sbCatchable(m *ir.Module) bool {
	for _, g := range m.Globals {
		if g.Name == "$wb_exc" {
			return true
		}
	}
	return false
}

// sbIsCall reports whether v is a call of the function named name with n operands.
func sbIsCall(v *ir.Value, name string, n int) bool {
	return v.Op == ir.OpCall && v.Func != nil && v.Func.Name == name && len(v.Args) == n
}

// sbSameStmt reports whether two statement operands name the same statement: one value, or two
// i32 constants with the same number.
func sbSameStmt(a, b *ir.Value) bool {
	return a == b || (a.Op == ir.OpConstI32 && b.Op == ir.OpConstI32 && a.AuxInt == b.AuxInt)
}

// sbQuietBetween reports whether x lies before index i in b and every value between them is
// speculable, so the work of x may run at index i instead: no effect, check or statement mark
// moves across it, and the errors keep their order (P5-11).
func sbQuietBetween(b *ir.Block, x *ir.Value, i int) bool {
	for j := i - 1; j >= 0; j-- {
		v := b.Values[j]
		if v == x {
			return true
		}
		if !analysis.Speculable(v) {
			return false
		}
	}
	return false
}

// Preserve the original error order and statement when combining a single-use
// Mid$ or Chr$ with its append. Never move a call out of the preheader.
func sbCanFuse(c, x *ir.Value, u *analysis.UseTable) bool {
	if x.Block != c.Block || len(u.Of(x)) != 1 || !(sbIsCall(x, "$rt_str_mid3", 4) || sbIsCall(x, "$rt_str_chr", 2)) {
		return false
	}
	for i, v := range c.Block.Values {
		if v == c {
			return sbQuietBetween(c.Block, x, i)
		}
	}
	return false
}

// sbCodeAt replaces every $rt_str_asc(t, st) whose string t is $rt_str_mid3(w, k, 1, st') by
// $rt_str_code_at(w, k, st) and deletes t. It requires that Asc is t's only use, that t sits in
// the same block with only speculable values up to Asc, and that st and st' name the same
// statement. Both forms raise error 5 at that statement, first for k < 1, then for k > Len(w).
func sbCodeAt(m *ir.Module, f *ir.Func) bool {
	if sbCatchable(m) {
		return false
	}
	var u *analysis.UseTable
	var codeAt *ir.Func
	changed := false
	for _, b := range f.Blocks {
		var dead map[*ir.Value]bool
		for i, v := range b.Values {
			if !sbIsCall(v, "$rt_str_asc", 2) {
				continue
			}
			t := v.Args[0]
			if !sbIsCall(t, "$rt_str_mid3", 4) || t.Block != b || !sbSameStmt(t.Args[3], v.Args[1]) {
				continue
			}
			if n := t.Args[2]; n.Op != ir.OpConstI32 || n.AuxInt != 1 {
				continue
			}
			if u == nil {
				u = analysis.NewUseTable(f)
			}
			if len(u.Of(t)) != 1 || !sbQuietBetween(b, t, i) {
				continue
			}
			if codeAt == nil {
				codeAt = rtlib.Require(m, "rt_str_code_at")
			}
			v.Func, v.Args = codeAt, []*ir.Value{t.Args[0], t.Args[1], v.Args[1]}
			if dead == nil {
				dead = map[*ir.Value]bool{}
			}
			dead[t] = true
			changed = true
		}
		if dead != nil {
			filterValues(b, func(v *ir.Value) bool { return !dead[v] })
		}
	}
	return changed
}

// sbInstrChar rewrites $rt_str_instr_at(start, s, "<one-unit>") into $rt_str_instr_char(start, s, unit),
// avoiding needle-length dispatch and multi-char endpoint setup.
func sbInstrChar(m *ir.Module, f *ir.Func) bool {
	if sbCatchable(m) {
		return false
	}
	var instrChar *ir.Func
	changed := false
	for _, b := range f.Blocks {
		for i := 0; i < len(b.Values); i++ {
			v := b.Values[i]
			if !sbIsCall(v, "$rt_str_instr_at", 3) {
				continue
			}
			needle := v.Args[2]
			if needle.Op != ir.OpConstStr || len(m.Strings[needle.AuxInt]) != 1 {
				continue
			}
			if instrChar == nil {
				instrChar = rtlib.Require(m, "rt_str_instr_char")
			}
			unit := b.InsertValue(i, ir.OpConstI32, ir.I32)
			unit.AuxInt = int64(m.Strings[needle.AuxInt][0])
			i++
			v.Func, v.Args = instrChar, []*ir.Value{v.Args[0], v.Args[1], unit}
			changed = true
		}
	}
	return changed
}
