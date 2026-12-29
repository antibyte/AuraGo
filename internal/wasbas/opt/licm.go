package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// licm hoists loop-invariant values into a loop preheader (Part 0 §5.4 with change request
// C4-1). Loops go innermost first, and the forest is recomputed after each loop that changed.
// A loop is simplified only when it has a value to hoist (lazy simplification, P5-21).
func licm(pc *passCtx, f *ir.Func) bool {
	fo := analysis.Loops(f)
	if fo.Irreducible || len(fo.Loops) == 0 {
		return false
	}
	heads := make([]*ir.Block, 0, len(fo.Loops))
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		heads = append(heads, fo.Loops[i].Header)
	}
	ls := &licmState{pc: pc, f: f}
	changed := false
	for _, h := range heads {
		l := licmLoop(fo, h)
		if l == nil {
			continue
		}
		if ls.pc.o.Specialize {
			if reduceTriangularIV(f, fo, l) {
				changed = true
				fo = analysis.Loops(f)
				l = licmLoop(fo, h)
				if l == nil {
					continue
				}
			}
			if promoteLoopMemory(ls, fo, l) {
				changed = true
				fo = analysis.Loops(f)
				l = licmLoop(fo, h)
				if l == nil {
					continue
				}
			}
		}
		if reassociateAdds(f, l) {
			changed = true
		}
		vals := ls.collect(fo, l)
		if len(vals) == 0 {
			continue
		}
		s, _ := loopSimplify(f, l)
		licmMove(s.preheader, vals)
		fo = s.forest
		changed = true
	}
	return changed
}

// reduceTriangularIV strength-reduces ((k * (k + 1)) >> 1) inside a unit-step ascending i32 loop
// when k = j + inv (or j) is proven within [0, 65534] so neither k+1 nor k*(k+1) can overflow.
func reduceTriangularIV(f *ir.Func, fo *analysis.Forest, l *analysis.Loop) bool {
	if len(l.Latches) != 1 || l.Latches[0] == l.Header || l.Latches[0].Term.Kind != ir.TermJump {
		return false
	}
	h, latch := l.Header, l.Latches[0]
	var iv, jStart *ir.Value
	for _, p := range h.Params {
		if p.Type.Kind != ir.KI32 {
			continue
		}
		next := latch.Term.Succs[0].Args[p.AuxInt]
		if next.Op != ir.OpAdd || len(next.Args) != 2 {
			continue
		}
		var step *ir.Value
		if next.Args[0] == p {
			step = next.Args[1]
		} else if next.Args[1] == p {
			step = next.Args[0]
		}
		if step == nil || step.Op != ir.OpConstI32 || int32(step.AuxInt) != 1 {
			continue
		}
		iv = p
		break
	}
	if iv == nil {
		return false
	}
	tc, tok := analysis.Trip(f, l)
	if !tok || tc.IV != iv || tc.Step != 1 || tc.Start < 0 || tc.N < 2 || tc.Start+tc.N-1 > 65534 {
		return false
	}
	jMax := tc.Start + tc.N - 1
	// Upper bound on a loop-invariant outer IV (or non-negative constant).
	invBound := func(v *ir.Value) (int64, int64, bool) {
		if v.Op == ir.OpConstI32 {
			k := int64(int32(v.AuxInt))
			return k, k, k >= 0
		}
		for p := l.Parent; p != nil; p = p.Parent {
			if pt, ok := analysis.Trip(f, p); ok && pt.IV == v && pt.Step == 1 && pt.Start >= 0 && pt.N >= 1 {
				return pt.Start, pt.Start + pt.N - 1, true
			}
		}
		return 0, 0, false
	}
	matchAdd1 := func(a, b *ir.Value) bool {
		return b.Op == ir.OpAdd && len(b.Args) == 2 &&
			((b.Args[0] == a && b.Args[1].Op == ir.OpConstI32 && int32(b.Args[1].AuxInt) == 1) ||
				(b.Args[1] == a && b.Args[0].Op == ir.OpConstI32 && int32(b.Args[0].AuxInt) == 1))
	}
	var tri, kVal, k1Val, invVal *ir.Value
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op != ir.OpShrU || v.Type.Kind != ir.KI32 || len(v.Args) != 2 ||
				v.Args[1].Op != ir.OpConstI32 || int32(v.Args[1].AuxInt) != 1 {
				continue
			}
			mul := v.Args[0]
			if mul.Op != ir.OpMul || mul.Type.Kind != ir.KI32 || len(mul.Args) != 2 {
				continue
			}
			var k, k1 *ir.Value
			if matchAdd1(mul.Args[0], mul.Args[1]) {
				k, k1 = mul.Args[0], mul.Args[1]
			} else if matchAdd1(mul.Args[1], mul.Args[0]) {
				k, k1 = mul.Args[1], mul.Args[0]
			} else {
				continue
			}
			if k == iv {
				tri, kVal, k1Val, invVal = v, k, k1, nil
				break
			}
			if k.Op == ir.OpAdd && len(k.Args) == 2 {
				var inv *ir.Value
				if k.Args[0] == iv && !l.Contains(k.Args[1].Block) {
					inv = k.Args[1]
				} else if k.Args[1] == iv && !l.Contains(k.Args[0].Block) {
					inv = k.Args[0]
				} else {
					continue
				}
				lo, hi, ok := invBound(inv)
				if !ok || tc.Start+lo < 0 || jMax+hi > 65534 {
					continue
				}
				tri, kVal, k1Val, invVal = v, k, k1, inv
				break
			}
		}
		if tri != nil {
			break
		}
	}
	if tri == nil {
		return false
	}
	// Safety: tri must only be used inside l, so tParam stays live for every use.
	uses := analysis.NewUseTable(f)
	for _, u := range uses.Of(tri) {
		if !l.Contains(u.Block) {
			return false
		}
	}
	sh, _ := loopSimplify(f, l)
	if sh == nil || len(sh.loop.Latches) != 1 {
		return false
	}
	pre := sh.preheader
	h, latch = sh.loop.Header, sh.loop.Latches[0]
	jStart = pre.Term.Succs[0].Args[iv.AuxInt]
	k0 := jStart
	if invVal != nil {
		k0 = pre.NewValue(ir.OpAdd, ir.I32, jStart, invVal)
	}
	c1 := pre.NewValue(ir.OpConstI32, ir.I32)
	c1.AuxInt = 1
	k0Plus := pre.NewValue(ir.OpAdd, ir.I32, k0, c1)
	prod0 := pre.NewValue(ir.OpMul, ir.I32, k0, k0Plus)
	t0 := pre.NewValue(ir.OpShrU, ir.I32, prod0, c1)
	// Ensure k1Val dominates latch's terminator; if not, compute k+1 inside latch.
	stepVal := k1Val
	if !sh.forest.Dom.Dominates(k1Val.Block, latch) {
		lc1 := latch.NewValue(ir.OpConstI32, ir.I32)
		lc1.AuxInt = 1
		lk := iv
		if invVal != nil {
			lk = latch.NewValue(ir.OpAdd, ir.I32, iv, invVal)
		}
		stepVal = latch.NewValue(ir.OpAdd, ir.I32, lk, lc1)
	}
	tParam := h.AddParam(ir.I32)
	tNext := latch.NewValue(ir.OpAdd, ir.I32, tParam, stepVal)
	pre.Term.Succs[0].Args = append(pre.Term.Succs[0].Args, t0)
	latch.Term.Succs[0].Args = append(latch.Term.Succs[0].Args, tNext)
	uses.Replace(tri, tParam)
	_ = kVal
	return true
}

// promoteLoopMemory promotes a single loop-invariant struct field or array element that is both
// read and written in a tight 2-block loop (with no aliasing writer) into a header SSA param,
// loading before the loop and storing once on exit.
func promoteLoopMemory(ls *licmState, fo *analysis.Forest, l *analysis.Loop) bool {
	if len(l.Blocks) != 2 || len(l.Latches) != 1 || len(l.Exits) != 1 {
		return false
	}
	h, body := l.Header, l.Latches[0]
	if h == body || body.Term.Kind != ir.TermJump || body.Term.Succs[0].To != h || l.Exits[0].From != h {
		return false
	}
	eff := ls.pc.effects()
	var getV, setV *ir.Value
	getIdx, setIdx := -1, -1
	for i, v := range body.Values {
		switch v.Op {
		case ir.OpCall, ir.OpCallHost, ir.OpRaise, ir.OpCheckBounds, ir.OpCheckNull, ir.OpCheckDivZero, ir.OpCheckOverflow, ir.OpCheckF2I, ir.OpCheckNarrow:
			return false
		case ir.OpStructGet:
			if getV == nil && !l.Contains(v.Args[0].Block) && ls.nonNull(fo, l, v.Args[0]) {
				getV, getIdx = v, i
			}
		case ir.OpDataGet:
			if getV == nil && !l.Contains(v.Args[0].Block) && !l.Contains(v.Args[1].Block) && ls.nonNull(fo, l, v.Args[0]) && ls.inBoundsBeforeLoop(fo, l, v) {
				getV, getIdx = v, i
			}
		}
	}
	if getV == nil {
		return false
	}
	sameAddr := func(s *ir.Value) bool {
		if getV.Op == ir.OpStructGet {
			return s.Op == ir.OpStructSet && s.Heap == getV.Heap && s.AuxInt == getV.AuxInt && s.Args[0] == getV.Args[0]
		}
		return s.Op == ir.OpDataSet && s.Heap == getV.Heap && s.Args[0] == getV.Args[0] && licmSameVal(s.Args[1], getV.Args[1])
	}
	readClass := eff.Read(getV)
	var writers []*ir.Value
	for i, v := range body.Values {
		if v != getV && (v.Op == ir.OpStructGet || v.Op == ir.OpDataGet || v.Op == ir.OpGlobalGet) && eff.Read(v) == readClass {
			return false
		}
		if eff.Writes(v, analysis.Class{Kind: analysis.ClassAny}) {
			if sameAddr(v) {
				if setV != nil {
					return false
				}
				setV, setIdx = v, i
				continue
			}
			writers = append(writers, v)
		}
	}
	if setV == nil || setIdx < getIdx || licmWritten(eff, writers, readClass, getV) {
		return false
	}
	// Ensure getV is only used inside l (so param replacement is valid).
	uses := analysis.NewUseTable(ls.f)
	for _, u := range uses.Of(getV) {
		if !l.Contains(u.Block) {
			return false
		}
	}
	sh, _ := loopSimplify(ls.f, l)
	if sh == nil || len(sh.exits) != 1 || len(sh.loop.Latches) != 1 {
		return false
	}
	pre, exit := sh.preheader, sh.exits[0]
	h, body = sh.loop.Header, sh.loop.Latches[0]
	var initVal *ir.Value
	if getV.Op == ir.OpStructGet {
		initVal = pre.NewValue(ir.OpStructGet, getV.Type, getV.Args[0])
		initVal.Heap, initVal.AuxInt = getV.Heap, getV.AuxInt
	} else {
		initVal = pre.NewValue(ir.OpDataGet, getV.Type, getV.Args[0], getV.Args[1])
		initVal.Heap = getV.Heap
	}
	valIdx := 1
	if setV.Op == ir.OpDataSet {
		valIdx = 2
	}
	newVal := setV.Args[valIdx]
	param := h.AddParam(getV.Type)
	pre.Term.Succs[0].Args = append(pre.Term.Succs[0].Args, initVal)
	body.Term.Succs[0].Args = append(body.Term.Succs[0].Args, newVal)
	uses.Replace(getV, param)
	var st *ir.Value
	if setV.Op == ir.OpStructSet {
		st = exit.InsertValue(0, ir.OpStructSet, ir.Void, setV.Args[0], param)
		st.Heap, st.AuxInt = setV.Heap, setV.AuxInt
	} else {
		st = exit.InsertValue(0, ir.OpDataSet, ir.Void, setV.Args[0], setV.Args[1], param)
		st.Heap = setV.Heap
	}
	filterValues(body, func(v *ir.Value) bool { return v != getV && v != setV })
	return true
}

// reassociateAdds transforms wrapping integer (variant + inv1) + inv2 into
// variant + (inv1 + inv2) when the inner add has a single use, exposing the
// invariant sum for hoisting into the loop preheader.
func reassociateAdds(f *ir.Func, l *analysis.Loop) bool {
	var uses *analysis.UseTable
	isInv := func(v *ir.Value) bool {
		return licmConst(v) || !l.Contains(v.Block)
	}
	changed := false
	for _, b := range l.Blocks {
		for i := 0; i < len(b.Values); i++ {
			v := b.Values[i]
			if v.Op != ir.OpAdd || !v.Type.IsInt() || len(v.Args) != 2 {
				continue
			}
			inner, inv2 := v.Args[0], v.Args[1]
			if isInv(inner) && !isInv(inv2) {
				inner, inv2 = inv2, inner
			}
			if !isInv(inv2) || licmConst(inner) || inner.Op != ir.OpAdd || len(inner.Args) != 2 || !l.Contains(inner.Block) {
				continue
			}
			variant, inv1 := inner.Args[0], inner.Args[1]
			if isInv(variant) && !isInv(inv1) {
				variant, inv1 = inv1, variant
			}
			if !isInv(inv1) || isInv(variant) {
				continue
			}
			if uses == nil {
				uses = analysis.NewUseTable(f)
			}
			if len(uses.Of(inner)) != 1 {
				continue
			}
			invSum := b.InsertValue(i, ir.OpAdd, v.Type, inv1, inv2)
			v.Args[0], v.Args[1] = variant, invSum
			i++
			changed = true
		}
	}
	return changed
}

// licmLoop returns the loop of fo whose header is h.
func licmLoop(fo *analysis.Forest, h *ir.Block) *analysis.Loop {
	for _, l := range fo.Loops {
		if l.Header == h {
			return l
		}
	}
	return nil
}

// licmState is one run of licm over one function; nn caches analysis.NonNull(f, catchable).
type licmState struct {
	pc *passCtx
	f  *ir.Func
	nn map[*ir.Value]bool
}

// collect returns the values of l to hoist, in their original dominance order (l.Blocks is the
// header, then reverse postorder). A value is invariant when its operands are defined outside l
// or are invariant, and it is (a) speculable and not a test op, (b) a GlobalGet of a global no
// loop value writes, (c) a StructGet of a ref known non-null before the loop whose class no loop
// value writes, (d) a DataLen of a ref known non-null before the loop (array length is
// immutable), (e) a DataGet whose ref is non-null, whose class no loop value writes, and
// whose index is provably in bounds before the loop, or (f) a pure trig import in Release.
// Invariant constants move only as operands of a moved value.
func (ls *licmState) collect(fo *analysis.Forest, l *analysis.Loop) []*ir.Value {
	var eff *analysis.Effects
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpGlobalGet || v.Op == ir.OpStructGet || v.Op == ir.OpDataGet {
				eff = ls.pc.effects()
			}
		}
	}
	var writers []*ir.Value
	if eff != nil {
		all := analysis.Class{Kind: analysis.ClassAny}
		for _, b := range l.Blocks {
			for _, v := range b.Values {
				if eff.Writes(v, all) && !(ls.pc.o.Specialize && pureTrig(v)) {
					writers = append(writers, v)
				}
			}
		}
	}
	inv := map[*ir.Value]bool{}
	var hoist []*ir.Value
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if !licmOperands(l, inv, v) {
				continue
			}
			switch v.Op {
			case ir.OpCallHost:
				if !ls.pc.o.Specialize || !pureTrig(v) {
					continue
				}
			case ir.OpGlobalGet:
				if licmWritten(eff, writers, eff.Read(v), v) {
					continue
				}
			case ir.OpStructGet:
				if !ls.nonNull(fo, l, v.Args[0]) || licmWritten(eff, writers, eff.Read(v), v) {
					continue
				}
			case ir.OpDataLen:
				if !ls.nonNull(fo, l, v.Args[0]) {
					continue
				}
			case ir.OpDataGet:
				if !ls.nonNull(fo, l, v.Args[0]) || licmWritten(eff, writers, eff.Read(v), v) || !ls.inBoundsBeforeLoop(fo, l, v) {
					continue
				}
			default:
				if _, test := ir.CheckOf(v.Op); test || !analysis.Speculable(v) {
					continue
				}
			}
			inv[v] = true
			if !licmConst(v) {
				hoist = append(hoist, v)
			}
		}
	}
	if len(hoist) == 0 {
		return nil
	}
	move := map[*ir.Value]bool{}
	for _, v := range hoist {
		move[v] = true
		for _, a := range v.Args {
			if licmConst(a) && l.Contains(a.Block) {
				move[a] = true
			}
		}
	}
	var out []*ir.Value
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if move[v] {
				out = append(out, v)
			}
		}
	}
	return out
}

// These scalar imports are direct Math functions in the browser and pure
// float operations in the interpreter. They never suspend, record a command
// or raise a BASIC error. Leave all argument checks at their original sites.
func pureTrig(v *ir.Value) bool {
	if v.Op != ir.OpCallHost {
		return false
	}
	switch v.Sym {
	case "wb.math_sin", "wb.math_cos", "wb.math_tan", "wb.math_atan":
		return true
	}
	return false
}

// nonNull reports that r is not null on entry to l: analysis.NonNull, a CheckNull r in a block
// that strictly dominates the header, or a dominator whose only way in is the false edge of an
// If (TestNull r).
func (ls *licmState) nonNull(fo *analysis.Forest, l *analysis.Loop, r *ir.Value) bool {
	if ls.nn == nil {
		ls.nn = analysis.NonNull(ls.f, sbCatchable(ls.pc.m), ls.pc.o.HoistParams)
	}
	if ls.nn[r] {
		return true
	}
	for d := fo.Dom.Idom(l.Header); d != nil; d = fo.Dom.Idom(d) {
		for _, v := range d.Values {
			if v.Op == ir.OpCheckNull && v.Args[0] == r {
				return true
			}
		}
		if len(d.Preds) == 1 {
			t := d.Preds[0].Term
			if t.Kind == ir.TermIf && t.Succs[1].To == d && t.Succs[0].To != d && t.Cond != nil && t.Cond.Op == ir.OpTestNull && t.Cond.Args[0] == r {
				return true
			}
		}
	}
	return false
}

// inBoundsBeforeLoop reports whether data[idx] cannot trap out of bounds when hoisted to the
// preheader of l.
func (ls *licmState) inBoundsBeforeLoop(fo *analysis.Forest, l *analysis.Loop, v *ir.Value) bool {
	data, idx := v.Args[0], v.Args[1]
	if data.Op == ir.OpDataNew && data.Args[0].Op == ir.OpConstI32 && idx.Op == ir.OpConstI32 && idx.AuxInt >= 0 && idx.AuxInt < data.Args[0].AuxInt {
		return true
	}
	if data.Op == ir.OpConstStr && idx.Op == ir.OpConstI32 && idx.AuxInt >= 0 && idx.AuxInt < int64(len(ls.pc.m.Strings[data.AuxInt])) {
		return true
	}
	if n := ls.pc.arrayBounds().DataLenOf(data); n >= 0 && idx.Op == ir.OpConstI32 && idx.AuxInt >= 0 && idx.AuxInt < int64(n) {
		return true
	}
	if ls.pc.safeData != nil && ls.pc.safeData[ls.f][safeDataKey{val: v, data: data, idx: idx, header: l.Header}] {
		return true
	}
	for d := fo.Dom.Idom(l.Header); d != nil; d = fo.Dom.Idom(d) {
		for _, u := range d.Values {
			if (u.Op == ir.OpDataGet || u.Op == ir.OpDataSet) && u.Args[0] == data && licmSameVal(u.Args[1], idx) {
				return true
			}
			if u.Op == ir.OpCheckBounds && licmSameVal(u.Args[0], idx) && licmIsLenOf(u.Args[1], data) {
				return true
			}
		}
	}
	return false
}

func licmSameVal(a, b *ir.Value) bool {
	return a == b || (a.Op == ir.OpConstI32 && b.Op == ir.OpConstI32 && a.AuxInt == b.AuxInt)
}

func licmIsLenOf(n, data *ir.Value) bool {
	return (n.Op == ir.OpDataLen && n.Args[0] == data) || (data.Op == ir.OpDataNew && licmSameVal(n, data.Args[0]))
}

// licmOperands reports whether every operand of v is defined outside l or is invariant.
func licmOperands(l *analysis.Loop, inv map[*ir.Value]bool, v *ir.Value) bool {
	for _, a := range v.Args {
		if l.Contains(a.Block) && !inv[a] {
			return false
		}
	}
	return true
}

// licmWritten reports whether a loop value may write memory class c of load v.
// Distinct fresh allocations and distinct constant data indices never alias.
func licmWritten(eff *analysis.Effects, writers []*ir.Value, c analysis.Class, v *ir.Value) bool {
	for _, w := range writers {
		if !eff.Writes(w, c) {
			continue
		}
		if v != nil {
			switch v.Op {
			case ir.OpStructGet:
				if w.Op == ir.OpStructSet && len(w.Args) > 0 && w.Args[0] != v.Args[0] && isFreshAlloc(w.Args[0]) && isFreshAlloc(v.Args[0]) {
					continue
				}
			case ir.OpDataGet:
				switch w.Op {
				case ir.OpDataSet:
					if w.Args[0] != v.Args[0] && isFreshAlloc(w.Args[0]) && isFreshAlloc(v.Args[0]) {
						continue
					}
					if w.Args[0] == v.Args[0] && w.Args[1].Op == ir.OpConstI32 && v.Args[1].Op == ir.OpConstI32 && w.Args[1].AuxInt != v.Args[1].AuxInt {
						continue
					}
				case ir.OpDataFill, ir.OpDataCopy:
					if w.Args[0] != v.Args[0] && isFreshAlloc(w.Args[0]) && isFreshAlloc(v.Args[0]) {
						continue
					}
				}
			}
		}
		return true
	}
	return false
}

// licmConst reports a constant that is not a string.
func licmConst(v *ir.Value) bool {
	return isConst(v) || v.Op == ir.OpConstNull
}

// licmMove moves vals, in order, to the end of the preheader, before its jump.
func licmMove(ph *ir.Block, vals []*ir.Value) {
	moved := make(map[*ir.Value]bool, len(vals))
	seen := map[*ir.Block]bool{}
	var from []*ir.Block
	for _, v := range vals {
		moved[v] = true
		if !seen[v.Block] {
			seen[v.Block] = true
			from = append(from, v.Block)
		}
	}
	for _, b := range from {
		filterValues(b, func(v *ir.Value) bool { return !moved[v] })
	}
	for _, v := range vals {
		v.Block = ph
	}
	ph.Values = append(ph.Values, vals...)
}
