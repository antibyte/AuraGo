package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// Limits of full unrolling (P5 Part 0 section 5.8).
const (
	unrollMaxTrips         = 8
	unrollMaxValues        = 40
	unrollReleaseMaxValues = 96
	unrollOuterMaxTrips    = 6
	unrollOuterMaxValues   = 120
)

// unroll fully unrolls innermost counted loops of at most 8 trips without calls: N+1 copies of
// the header and N copies of the other loop blocks in a straight line. In Release it also unrolls
// small 2-level outer/triangular counted nests and applies 2x/4x partial unrolling to tight
// non-array-kernel counted loops.
func unroll(pc *passCtx, f *ir.Func) bool {
	release := pc != nil && pc.o.Specialize
	changed := false
	tried := map[*ir.Block]bool{}
	for {
		fo := analysis.Loops(f)
		if fo.Irreducible {
			return changed
		}
		l, isOuter := unrollPick(f, fo, tried, release)
		if l == nil {
			break
		}
		tried[l.Header] = true
		if unrollLoop(f, l, isOuter) {
			changed = true
			if isOuter {
				constFold(f)
				copyProp(f)
				simplifyCFG(pc, f)
			}
		}
	}
	if release {
		if partialUnroll(f, tried) {
			changed = true
		}
	}
	return changed
}

// unrollPick returns the first untried loop that fits (inner loops first), plus whether it is an
// outer loop nest.
func unrollPick(f *ir.Func, fo *analysis.Forest, tried map[*ir.Block]bool, release bool) (*analysis.Loop, bool) {
	maxVals := unrollMaxValues
	if release {
		maxVals = unrollReleaseMaxValues
	}
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		l := fo.Loops[i]
		if tried[l.Header] {
			continue
		}
		if len(l.Children) == 0 && unrollFits(f, l, unrollMaxTrips, maxVals, false) {
			return l, false
		}
		if release && len(l.Children) == 1 && len(l.Children[0].Children) == 0 && unrollFits(f, l, unrollOuterMaxTrips, unrollOuterMaxValues, true) {
			_, _, okExit := unrollNormalExit(l)
			if c, ok := analysis.Trip(f, l); ok && okExit && c.N >= 2 && c.N <= unrollOuterMaxTrips {
				return l, true
			}
		}
	}
	return nil, false
}

// unrollFits checks the conditions of section 5.8 and change request D5-1: one latch (jumping
// to the header; outer loops may use an inner-header TermIf latch that loopSimplify splits),
// no call, at most maxVals values, and Trip with 1 <= N <= maxTrips and Single.
func unrollFits(f *ir.Func, l *analysis.Loop, maxTrips int64, maxVals int, allowIfLatch bool) bool {
	if len(l.Latches) != 1 || l.Latches[0] == l.Header {
		return false
	}
	if !allowIfLatch && l.Latches[0].Term.Kind != ir.TermJump {
		return false
	}
	if allowIfLatch && l.Latches[0].Term.Kind != ir.TermJump && l.Latches[0].Term.Kind != ir.TermIf {
		return false
	}
	n := 0
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall || v.Op == ir.OpCallHost {
				return false
			}
			if v.Op != ir.OpStmtMark {
				n++
			}
		}
	}
	if n > maxVals {
		return false
	}
	c, ok := analysis.Trip(f, l)
	_, _, okExit := unrollNormalExit(l)
	return ok && okExit && c.N >= 1 && c.N <= maxTrips
}

// unrollNormalExit returns the single header normal exit edge of lp, allowing any number of
// param-free TermUnreachable abort exits (e.g. Sqr domain raises) whose target blocks do not
// reference values defined inside lp.
func unrollNormalExit(lp *analysis.Loop) (body, exit ir.Edge, ok bool) {
	h := lp.Header
	found := false
	for _, e := range lp.Exits {
		edge := e.From.Term.Succs[e.Succ]
		if e.From == h {
			if found {
				return body, exit, false
			}
			exit = edge
			found = true
			continue
		}
		if len(edge.Args) != 0 || len(edge.To.Params) != 0 || edge.To.Term.Kind != ir.TermUnreachable {
			return body, exit, false
		}
		for _, v := range edge.To.Values {
			for _, a := range v.Args {
				if lp.Contains(a.Block) {
					return body, exit, false
				}
			}
		}
	}
	if !found || h.Term.Kind != ir.TermIf || len(h.Term.Succs) != 2 {
		return body, exit, false
	}
	s0, s1 := h.Term.Succs[0], h.Term.Succs[1]
	if lp.Contains(s0.To) && !lp.Contains(s1.To) && s1.To == exit.To {
		return s0, s1, true
	}
	if lp.Contains(s1.To) && !lp.Contains(s0.To) && s0.To == exit.To {
		return s1, s0, true
	}
	return body, exit, false
}

// unrollCopy appends a copy of block b to f: its params, and its values with every field but the
// operands, recording the copies in vm.
func unrollCopy(f *ir.Func, b *ir.Block, vm map[*ir.Value]*ir.Value) *ir.Block {
	nb := f.NewBlock()
	for _, p := range b.Params {
		vm[p] = nb.AddParam(p.Type)
	}
	for _, v := range b.Values {
		x := nb.NewValue(v.Op, v.Type)
		x.AuxInt, x.AuxF, x.Func, x.Heap, x.Global, x.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
		vm[v] = x
	}
	return nb
}

// unrollArgs fills the operands of nb, the copy of b, through get.
func unrollArgs(b, nb *ir.Block, get func(*ir.Value) *ir.Value) {
	for i, v := range b.Values {
		if len(v.Args) == 0 {
			continue
		}
		args := make([]*ir.Value, len(v.Args))
		for j, a := range v.Args {
			args[j] = get(a)
		}
		nb.Values[i].Args = args
	}
}

// unrollLoop simplifies l and unrolls it (section 5.8 mechanics). H_k for k < N jumps into body
// copy k, the latch copy k jumps to H_k+1, H_N takes the exit edge, the preheader jumps to H_0
// and the uses after the loop (header values only, since the header test is the only exit) move
// to H_N's copies. It reports whether the IR changed; a simplification alone counts.
func unrollLoop(f *ir.Func, l *analysis.Loop, isOuter bool) bool {
	maxTrips := int64(unrollMaxTrips)
	if isOuter {
		maxTrips = unrollOuterMaxTrips
	}
	c, ok := analysis.Trip(f, l)
	if !ok || c.N < 1 || c.N > maxTrips {
		return false
	}
	sh, changed := loopSimplify(f, l)
	if sh == nil {
		return changed
	}
	lp := sh.loop
	h := lp.Header
	if len(lp.Latches) != 1 {
		return changed
	}
	body, exit, ok := unrollNormalExit(lp)
	if !ok {
		return changed
	}
	n := int(c.N)
	rest := lp.Blocks[1:]
	heads := make([]*ir.Block, n+1)
	maps := make([]map[*ir.Value]*ir.Value, n+1)
	copies := make([]map[*ir.Block]*ir.Block, n)
	for k := 0; k <= n; k++ {
		maps[k] = map[*ir.Value]*ir.Value{}
		heads[k] = unrollCopy(f, h, maps[k])
		if k == n {
			break
		}
		copies[k] = map[*ir.Block]*ir.Block{}
		for _, b := range rest {
			copies[k][b] = unrollCopy(f, b, maps[k])
		}
	}
	for k := 0; k <= n; k++ {
		vm := maps[k]
		get := func(v *ir.Value) *ir.Value {
			if x, ok := vm[v]; ok {
				return x
			}
			return v
		}
		args := func(vs []*ir.Value) []*ir.Value {
			res := make([]*ir.Value, len(vs))
			for i, a := range vs {
				res[i] = get(a)
			}
			return res
		}
		unrollArgs(h, heads[k], get)
		if k == n {
			setTerm(heads[k], ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: exit.To, Args: args(exit.Args)}}})
			break
		}
		setTerm(heads[k], ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: copies[k][body.To], Args: args(body.Args)}}})
		for _, b := range rest {
			nb := copies[k][b]
			unrollArgs(b, nb, get)
			t := ir.Terminator{Kind: b.Term.Kind, Cond: get(b.Term.Cond)}
			for _, e := range b.Term.Succs {
				to := copies[k][e.To]
				if e.To == h {
					to = heads[k+1]
				} else if !lp.Contains(e.To) {
					to = e.To
				}
				t.Succs = append(t.Succs, ir.Edge{To: to, Args: args(e.Args)})
			}
			setTerm(nb, t)
		}
	}
	pre := sh.preheader
	pre.SetJump(heads[0], pre.Term.Succs[0].Args...)
	f.RemoveUnreachable()
	last := maps[n]
	mapOperands(f, func(v *ir.Value) *ir.Value {
		if x, ok := last[v]; ok {
			return x
		}
		return v
	})
	return true
}

// partialUnroll applies 2x/4x unrolling with an overflow-safe guarded main loop and a scalar
// tail to tight 2-block innermost counted loops in Release. Unit-step loops that write arrays
// (OpDataSet) are skipped so codegen/array_loops.go can vectorize them cleanly.
func partialUnroll(f *ir.Func, tried map[*ir.Block]bool) bool {
	changed := false
	for {
		fo := analysis.Loops(f)
		if fo.Irreducible {
			return changed
		}
		var picked *analysis.Loop
		var iv, lim, step *ir.Value
		var factor int
		var excl bool
		for i := len(fo.Loops) - 1; i >= 0; i-- {
			l := fo.Loops[i]
			if len(l.Children) != 0 || tried[l.Header] {
				continue
			}
			v, lm, st, ex, k, ok := partialFits(f, l)
			if ok {
				picked, iv, lim, step, excl, factor = l, v, lm, st, ex, k
				break
			}
		}
		if picked == nil {
			return changed
		}
		tried[picked.Header] = true
		khead, ok := emitPartialUnroll(f, picked, iv, lim, step, excl, factor)
		if ok {
			tried[khead] = true
			changed = true
		}
	}
}

func partialFits(f *ir.Func, l *analysis.Loop) (iv, lim, step *ir.Value, excl bool, factor int, ok bool) {
	if len(l.Blocks) != 2 || len(l.Latches) != 1 || len(l.Exits) != 1 {
		return
	}
	h, body := l.Header, l.Latches[0]
	if h == body || body.Term.Kind != ir.TermJump || body.Term.Succs[0].To != h || len(body.Params) != 0 {
		return
	}
	if h.Term.Kind != ir.TermIf || h.Term.Cond == nil || l.Exits[0].From != h {
		return
	}
	c := h.Term.Cond
	if len(c.Args) != 2 || c.Args[0].Type.Kind != ir.KI32 || c.Args[1].Type.Kind != ir.KI32 {
		return
	}
	bodyIsTrue := l.Contains(h.Term.Succs[0].To)
	if bodyIsTrue == l.Contains(h.Term.Succs[1].To) {
		return
	}
	switch c.Op {
	case ir.OpGt:
		if bodyIsTrue {
			return
		}
		iv, lim, excl = c.Args[0], c.Args[1], false
	case ir.OpLe:
		if !bodyIsTrue {
			return
		}
		iv, lim, excl = c.Args[0], c.Args[1], false
	case ir.OpGe:
		if bodyIsTrue {
			return
		}
		iv, lim, excl = c.Args[0], c.Args[1], true
	case ir.OpLt:
		if !bodyIsTrue {
			return
		}
		iv, lim, excl = c.Args[0], c.Args[1], true
	default:
		return
	}
	if iv.Op != ir.OpParam || iv.Block != h || l.Contains(lim.Block) && !isConst(lim) {
		return
	}
	for _, v := range h.Values {
		if v != c && v.Op != ir.OpStmtMark && !isConst(v) {
			return
		}
	}
	nextIV := body.Term.Succs[0].Args[iv.AuxInt]
	if nextIV.Op != ir.OpAdd || nextIV.Block != body || len(nextIV.Args) != 2 {
		return
	}
	if nextIV.Args[0] == iv {
		step = nextIV.Args[1]
	} else if nextIV.Args[1] == iv {
		step = nextIV.Args[0]
	} else {
		return
	}
	if l.Contains(step.Block) && !isConst(step) {
		return
	}
	if step.Op == ir.OpConstI32 && int32(step.AuxInt) <= 0 {
		return
	}
	isUnitStep := step.Op == ir.OpConstI32 && int32(step.AuxInt) == 1
	hasStore := false
	hasMem := false
	ops := 0
	for _, v := range body.Values {
		switch v.Op {
		case ir.OpStmtMark:
			continue
		case ir.OpCall, ir.OpCallHost, ir.OpRaise, ir.OpCheckBounds, ir.OpCheckNull, ir.OpCheckDivZero, ir.OpCheckOverflow, ir.OpCheckF2I, ir.OpCheckNarrow:
			return
		case ir.OpDataGet:
			hasMem = true
		case ir.OpDataSet:
			if isUnitStep {
				return
			}
			hasStore = true
			hasMem = true
		case ir.OpStructSet:
			hasStore = true
		}
		if !isConst(v) && v != nextIV {
			ops++
		}
		for _, a := range v.Args {
			if a.Block == h && a.Op != ir.OpParam && !isConst(a) {
				return
			}
		}
	}
	for _, a := range body.Term.Succs[0].Args {
		if a.Block == h && a.Op != ir.OpParam && !isConst(a) {
			return
		}
	}
	if !hasMem || (isUnitStep && hasStore) {
		return
	}
	if tc, tok := analysis.Trip(f, l); tok && tc.N < 32 {
		return
	}
	switch {
	case ops <= 12:
		factor = 4
	case ops <= 16:
		factor = 2
	default:
		return
	}
	return iv, lim, step, excl, factor, true
}

func emitPartialUnroll(f *ir.Func, l *analysis.Loop, iv, lim, step *ir.Value, excl bool, factor int) (*ir.Block, bool) {
	sh, _ := loopSimplify(f, l)
	if sh == nil || len(sh.loop.Blocks) != 2 || len(sh.loop.Latches) != 1 {
		return nil, false
	}
	h, body := sh.loop.Header, sh.loop.Latches[0]
	pre := sh.preheader
	cloneConst := func(b *ir.Block, v *ir.Value) *ir.Value {
		nv := b.NewValue(v.Op, v.Type)
		nv.AuxInt, nv.AuxF, nv.Sym = v.AuxInt, v.AuxF, v.Sym
		return nv
	}
	if sh.loop.Contains(lim.Block) {
		lim = cloneConst(pre, lim)
	}
	if sh.loop.Contains(step.Block) {
		step = cloneConst(pre, step)
	}
	entryArgs := append([]*ir.Value(nil), pre.Term.Succs[0].Args...)
	latchArgs := body.Term.Succs[0].Args

	// Guard: step > 0 && span64 <= MaxInt32 && lim64 - span64 >= MinInt32 && lim64 + step64 <= MaxInt32.
	ext := func(b *ir.Block, v *ir.Value) *ir.Value {
		return b.NewValue(ir.OpExtendS, ir.I64, v)
	}
	c64 := func(b *ir.Block, n int64) *ir.Value {
		v := b.NewValue(ir.OpConstI64, ir.I64)
		v.AuxInt = n
		return v
	}
	stepPos := pre.NewValue(ir.OpGt, ir.I32, step, func() *ir.Value {
		z := pre.NewValue(ir.OpConstI32, ir.I32)
		return z
	}())
	lim64 := ext(pre, lim)
	if excl {
		lim64 = pre.NewValue(ir.OpSub, ir.I64, lim64, c64(pre, 1))
	}
	step64 := ext(pre, step)
	span64 := pre.NewValue(ir.OpMul, ir.I64, step64, c64(pre, int64(factor)))
	klim64 := pre.NewValue(ir.OpSub, ir.I64, lim64, span64)
	end64 := pre.NewValue(ir.OpAdd, ir.I64, lim64, step64)
	okSpan := pre.NewValue(ir.OpLe, ir.I32, span64, c64(pre, 2147483647))
	okLo := pre.NewValue(ir.OpGe, ir.I32, klim64, c64(pre, -2147483648))
	okHi := pre.NewValue(ir.OpLe, ir.I32, end64, c64(pre, 2147483647))
	guard := pre.NewValue(ir.OpAnd, ir.I32, stepPos, pre.NewValue(ir.OpAnd, ir.I32, okSpan, pre.NewValue(ir.OpAnd, ir.I32, okLo, okHi)))
	klim := pre.NewValue(ir.OpWrap, ir.I32, klim64)

	// Precompute stepOff[1..factor] = k*step so each unrolled copy reads kiv + stepOff[k] directly
	// instead of chaining serial IV additions.
	stepOff := make([]*ir.Value, factor+1)
	stepOff[1] = step
	for k := 2; k <= factor; k++ {
		if step.Op == ir.OpConstI32 {
			c := pre.NewValue(ir.OpConstI32, ir.I32)
			c.AuxInt = int64(int32(step.AuxInt) * int32(k))
			stepOff[k] = c
		} else {
			stepOff[k] = pre.NewValue(ir.OpAdd, ir.I32, stepOff[k-1], step)
		}
	}
	nextIV := latchArgs[iv.AuxInt]

	khead := f.NewBlock()
	kbody := f.NewBlock()
	kparams := make([]*ir.Value, len(h.Params))
	for i, p := range h.Params {
		kparams[i] = khead.AddParam(p.Type)
	}
	kiv := kparams[iv.AuxInt]
	kcond := khead.NewValue(ir.OpGt, ir.I32, kiv, klim)
	khead.SetIf(kcond, ir.Edge{To: h, Args: kparams}, ir.Edge{To: kbody})

	curParams := kparams
	for copyIdx := 0; copyIdx < factor; copyIdx++ {
		vm := make(map[*ir.Value]*ir.Value, len(h.Params)+len(body.Values))
		for i, p := range h.Params {
			vm[p] = curParams[i]
		}
		get := func(v *ir.Value) *ir.Value {
			if x, ok := vm[v]; ok {
				return x
			}
			if sh.loop.Contains(v.Block) && isConst(v) {
				x := cloneConst(kbody, v)
				vm[v] = x
				return x
			}
			return v
		}
		for _, v := range body.Values {
			if copyIdx > 0 && v.Op == ir.OpStmtMark {
				continue
			}
			if v == nextIV {
				vm[v] = kbody.NewValue(ir.OpAdd, ir.I32, kiv, stepOff[copyIdx+1])
				continue
			}
			args := make([]*ir.Value, len(v.Args))
			for j, a := range v.Args {
				args[j] = get(a)
			}
			nv := kbody.NewValue(v.Op, v.Type, args...)
			nv.AuxInt, nv.AuxF, nv.Func, nv.Heap, nv.Global, nv.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
			vm[v] = nv
		}
		nextParams := make([]*ir.Value, len(h.Params))
		for i, a := range latchArgs {
			nextParams[i] = get(a)
		}
		curParams = nextParams
	}
	kbody.SetJump(khead, curParams...)
	pre.SetIf(guard, ir.Edge{To: khead, Args: entryArgs}, ir.Edge{To: h, Args: entryArgs})
	return khead, true
}
