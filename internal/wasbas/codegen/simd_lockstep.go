package codegen

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// lockstepKernel describes an outer counted ascending unit-step i32 loop reducing an inner
// convergence loop's iteration counter (e.g. mandelbrot escape counts) that can run 2 lanes in
// lockstep using predicated f64x2 SIMD128.
type lockstepKernel struct {
	outer      *analysis.Loop
	inner      *analysis.Loop
	iv, acc    *ir.Value
	lim        *ir.Value // inclusive i32 upper bound (iv <= lim)
	ob         *ir.Block // outer setup block (before inner header)
	ih         *ir.Block // inner loop header
	ih2        *ir.Block // optional second header block for chained AndAlso
	ib         *ir.Block // inner body block
	post       *ir.Block // inner exit block jumping back to outer header
	exit       ir.Edge   // outer exit edge
	counter    *ir.Value // inner i32 counter param (starts at 0, step +1)
	maxIter    *ir.Value // invariant i32 iteration limit (n < maxIter)
	fstates    []*ir.Value
	finit      []*ir.Value // initial values of fstates entering ih
	fnext      []*ir.Value // next values of fstates leaving ib
	fcmp       *ir.Value   // f64 compare value in ih or ih2
	fneg       bool        // true if fcmp was inverted (false continues)
	marks      []*ir.Value // OpStmtMark values inside replaced blocks
	setupVals  []*ir.Value // pure values in ob in topological order
	headerVals []*ir.Value // pure f64 values in ih/ih2 needed by fcmp
	bodyVals   []*ir.Value // pure f64 values in ib needed by fnext
}

func isLockstepPureF64(v *ir.Value) bool {
	if v == nil || v.Type.Kind != ir.KF64 {
		return false
	}
	switch v.Op {
	case ir.OpConstF64, ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF, ir.OpNeg, ir.OpAbsF, ir.OpSqrt, ir.OpCopy:
		return true
	}
	return false
}

func isLockstepPureSetup(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstF64, ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF,
		ir.OpNeg, ir.OpAbsF, ir.OpSqrt, ir.OpI2F, ir.OpCopy:
		return v.Type.Kind == ir.KI32 || v.Type.Kind == ir.KF64
	}
	return false
}

func (fc *fctx) lockstepKernels() map[*ir.Block]*lockstepKernel {
	fo := fc.forest()
	if fo.Irreducible || len(fo.Loops) < 2 {
		return nil
	}
	preds := map[*ir.Block][]*ir.Block{}
	for _, b := range fc.f.RPO() {
		for _, e := range b.Term.Succs {
			preds[e.To] = append(preds[e.To], b)
		}
	}
	out := map[*ir.Block]*lockstepKernel{}
	for _, outer := range fo.Loops {
		if len(outer.Children) != 1 {
			continue
		}
		inner := outer.Children[0]
		if len(inner.Children) != 0 {
			continue
		}
		if lk := matchLockstep(outer, inner, preds); lk != nil {
			out[outer.Header] = lk
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func matchLockstep(outer, inner *analysis.Loop, preds map[*ir.Block][]*ir.Block) *lockstepKernel {
	oh := outer.Header
	if len(oh.Params) != 2 || oh.Term.Kind != ir.TermIf || len(preds[oh]) != 2 ||
		len(outer.Latches) != 1 || len(outer.Exits) != 1 || outer.Exits[0].From != oh {
		return nil
	}
	oc := oh.Term.Cond
	if oc == nil || len(oc.Args) != 2 || oc.Args[0].Type.Kind != ir.KI32 {
		return nil
	}
	obEdge, exitEdge := oh.Term.Succs[0], oh.Term.Succs[1]
	if !outer.Contains(obEdge.To) {
		obEdge, exitEdge = exitEdge, obEdge
	}
	if !outer.Contains(obEdge.To) || outer.Contains(exitEdge.To) || len(obEdge.Args) != 0 {
		return nil
	}
	bodyIsTrue := oh.Term.Succs[0].To == obEdge.To
	var iv, lim *ir.Value
	switch oc.Op {
	case ir.OpGt:
		if bodyIsTrue {
			return nil
		}
		iv, lim = oc.Args[0], oc.Args[1]
	case ir.OpLe:
		if !bodyIsTrue {
			return nil
		}
		iv, lim = oc.Args[0], oc.Args[1]
	default:
		return nil
	}
	if iv.Op != ir.OpParam || iv.Block != oh || outer.Contains(lim.Block) && !numericConst(lim) {
		return nil
	}
	acc := oh.Params[1-iv.AuxInt]
	if acc.Type.Kind != ir.KI32 {
		return nil
	}
	for _, v := range oh.Values {
		if v != oc && v.Op != ir.OpStmtMark && !numericConst(v) {
			return nil
		}
	}
	ob := obEdge.To
	if ob == inner.Header || ob.Term.Kind != ir.TermJump || ob.Term.Succs[0].To != inner.Header || len(ob.Params) != 0 {
		return nil
	}
	ih := inner.Header
	if len(preds[ih]) != 2 || len(inner.Latches) != 1 || len(inner.Blocks) < 2 || len(inner.Blocks) > 3 {
		return nil
	}
	ib := inner.Latches[0]
	if ib == ih || ib.Term.Kind != ir.TermJump || ib.Term.Succs[0].To != ih || len(ib.Params) != 0 {
		return nil
	}
	post := outer.Latches[0]
	if inner.Contains(post) || post.Term.Kind != ir.TermJump || post.Term.Succs[0].To != oh {
		return nil
	}
	// Outer loop must contain only oh, ob, inner blocks, and post.
	if len(outer.Blocks) != len(inner.Blocks)+3 {
		return nil
	}
	// Identify inner counter param (i32, starts at 0, increments by +1) and 1..8 f64 state params.
	var counter *ir.Value
	var fstates, finit, fnext []*ir.Value
	entryArgs := ob.Term.Succs[0].Args
	latchArgs := ib.Term.Succs[0].Args
	if len(entryArgs) != len(ih.Params) || len(latchArgs) != len(ih.Params) {
		return nil
	}
	for k, p := range ih.Params {
		switch p.Type.Kind {
		case ir.KI32:
			if counter != nil {
				return nil
			}
			initV, nextV := entryArgs[k], latchArgs[k]
			if initV.Op != ir.OpConstI32 || initV.AuxInt != 0 {
				return nil
			}
			if nextV.Op != ir.OpAdd || nextV.Block != ib || len(nextV.Args) != 2 {
				return nil
			}
			okStep := (nextV.Args[0] == p && nextV.Args[1].Op == ir.OpConstI32 && nextV.Args[1].AuxInt == 1) ||
				(nextV.Args[1] == p && nextV.Args[0].Op == ir.OpConstI32 && nextV.Args[0].AuxInt == 1)
			if !okStep {
				return nil
			}
			counter = p
		case ir.KF64:
			fstates = append(fstates, p)
			finit = append(finit, entryArgs[k])
			fnext = append(fnext, latchArgs[k])
		default:
			return nil
		}
	}
	if counter == nil || len(fstates) < 1 || len(fstates) > 8 {
		return nil
	}
	// Match inner loop exit test: single-block And(n < maxIter, f64cmp) or chained AndAlso.
	var ih2 *ir.Block
	var maxIter, fcmp *ir.Value
	var fneg bool
	matchIterCmp := func(c *ir.Value, contWhenTrue bool) (*ir.Value, bool) {
		if c == nil || len(c.Args) != 2 || c.Args[0].Type.Kind != ir.KI32 {
			return nil, false
		}
		switch c.Op {
		case ir.OpLt:
			if contWhenTrue && c.Args[0] == counter {
				return c.Args[1], true
			}
		case ir.OpGe:
			if !contWhenTrue && c.Args[0] == counter {
				return c.Args[1], true
			}
		}
		return nil, false
	}
	isFCmp := func(c *ir.Value) bool {
		if c == nil || len(c.Args) != 2 || c.Args[0].Type.Kind != ir.KF64 || c.Args[1].Type.Kind != ir.KF64 {
			return false
		}
		switch c.Op {
		case ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
			return true
		}
		return false
	}
	unwrapNeg := func(c *ir.Value) *ir.Value {
		for c != nil && c.Op == ir.OpNeg && c.Type.Kind == ir.KI32 && len(c.Args) == 1 && c.Args[0].Type.Kind == ir.KI32 {
			c = c.Args[0]
		}
		return c
	}
	var ihCondRaw, ih2CondRaw *ir.Value
	if len(inner.Blocks) == 3 {
		// Chained AndAlso: ih tests counter, then jumps to ih2 which tests f64 cmp.
		if ih.Term.Kind != ir.TermIf || len(ih.Term.Succs) != 2 {
			return nil
		}
		s0, s1 := ih.Term.Succs[0].To, ih.Term.Succs[1].To
		contTrue := false
		if inner.Contains(s0) && s1 == post && s0 != ib {
			ih2, contTrue = s0, true
		} else if inner.Contains(s1) && s0 == post && s1 != ib {
			ih2, contTrue = s1, false
		} else {
			return nil
		}
		ihCondRaw = unwrapNeg(ih.Term.Cond)
		var ok bool
		maxIter, ok = matchIterCmp(ihCondRaw, contTrue)
		if !ok || outer.Contains(maxIter.Block) && !numericConst(maxIter) {
			return nil
		}
		if ih2.Term.Kind != ir.TermIf || len(ih2.Term.Succs) != 2 || len(ih2.Params) != 0 {
			return nil
		}
		ih2CondRaw = unwrapNeg(ih2.Term.Cond)
		if ih2.Term.Succs[0].To == ib && ih2.Term.Succs[1].To == post {
			fcmp, fneg = ih2CondRaw, false
		} else if ih2.Term.Succs[1].To == ib && ih2.Term.Succs[0].To == post {
			fcmp, fneg = ih2CondRaw, true
		} else {
			return nil
		}
		if !isFCmp(fcmp) {
			return nil
		}
	} else {
		// Single-block ih: cond must be And(iterCmp, f64Cmp) in either order.
		if ih.Term.Kind != ir.TermIf || len(ih.Term.Succs) != 2 {
			return nil
		}
		var contTrue bool
		if ih.Term.Succs[0].To == ib && ih.Term.Succs[1].To == post {
			contTrue = true
		} else if ih.Term.Succs[1].To == ib && ih.Term.Succs[0].To == post {
			contTrue = false
		} else {
			return nil
		}
		cond := unwrapNeg(ih.Term.Cond)
		if cond == nil || cond.Op != ir.OpAnd || len(cond.Args) != 2 || !contTrue {
			return nil
		}
		a0, a1 := unwrapNeg(cond.Args[0]), unwrapNeg(cond.Args[1])
		if m, ok := matchIterCmp(a0, true); ok && isFCmp(a1) {
			maxIter, fcmp = m, a1
		} else if m, ok := matchIterCmp(a1, true); ok && isFCmp(a0) {
			maxIter, fcmp = m, a0
		} else {
			return nil
		}
		ihCondRaw = maxIter
		if outer.Contains(maxIter.Block) && !numericConst(maxIter) {
			return nil
		}
	}
	if fneg {
		// Only invert safe float ops? For NaN, inverting <= would turn NaN false into true!
		// So require non-inverted float compare for exact NaN semantics.
		return nil
	}
	// Check post: computes acc + counter and iv + 1 only.
	postArgs := post.Term.Succs[0].Args
	if len(postArgs) != 2 {
		return nil
	}
	nextIV := postArgs[iv.AuxInt]
	nextAcc := postArgs[acc.AuxInt]
	if nextIV.Op != ir.OpAdd || len(nextIV.Args) != 2 ||
		!((nextIV.Args[0] == iv && nextIV.Args[1].Op == ir.OpConstI32 && nextIV.Args[1].AuxInt == 1) ||
			(nextIV.Args[1] == iv && nextIV.Args[0].Op == ir.OpConstI32 && nextIV.Args[0].AuxInt == 1)) {
		return nil
	}
	if nextAcc.Op != ir.OpAdd || len(nextAcc.Args) != 2 ||
		!((nextAcc.Args[0] == acc && nextAcc.Args[1] == counter) ||
			(nextAcc.Args[1] == acc && nextAcc.Args[0] == counter)) {
		return nil
	}
	for _, v := range post.Values {
		if v != nextIV && v != nextAcc && v.Op != ir.OpStmtMark && !numericConst(v) {
			return nil
		}
	}
	// Validate setup, header, and body purity and collect values & marks.
	var marks []*ir.Value
	var setupVals, headerVals, bodyVals []*ir.Value
	for _, v := range ob.Values {
		if v.Op == ir.OpStmtMark || numericConst(v) {
			if v.Op == ir.OpStmtMark {
				marks = append(marks, v)
			}
			continue
		}
		if !isLockstepPureSetup(v) {
			return nil
		}
		setupVals = append(setupVals, v)
	}
	scanHeader := func(b *ir.Block) bool {
		if b == nil {
			return true
		}
		for _, v := range b.Values {
			if v.Op == ir.OpStmtMark || numericConst(v) {
				if v.Op == ir.OpStmtMark {
					marks = append(marks, v)
				}
				continue
			}
			if v == ih.Term.Cond || v == ihCondRaw || v == ih2CondRaw || (ih2 != nil && v == ih2.Term.Cond) || v == fcmp {
				continue
			}
			if v.Op == ir.OpNeg && v.Type.Kind == ir.KI32 && len(v.Args) == 1 && (v.Args[0] == fcmp || v.Args[0] == ihCondRaw) {
				continue
			}
			if b == ih && (v.Op == ir.OpLt || v.Op == ir.OpGe) && v.Args[0] == counter {
				continue
			}
			if !isLockstepPureF64(v) {
				return false
			}
			headerVals = append(headerVals, v)
		}
		return true
	}
	if !scanHeader(ih) || !scanHeader(ih2) {
		return nil
	}
	nextCounter := latchArgs[counter.AuxInt]
	for _, v := range ib.Values {
		if v.Op == ir.OpStmtMark {
			marks = append(marks, v)
			continue
		}
		if v == nextCounter || numericConst(v) {
			continue
		}
		if !isLockstepPureF64(v) {
			return nil
		}
		bodyVals = append(bodyVals, v)
	}
	return &lockstepKernel{
		outer:      outer,
		inner:      inner,
		iv:         iv,
		acc:        acc,
		lim:        lim,
		ob:         ob,
		ih:         ih,
		ih2:        ih2,
		ib:         ib,
		post:       post,
		exit:       exitEdge,
		counter:    counter,
		maxIter:    maxIter,
		fstates:    fstates,
		finit:      finit,
		fnext:      fnext,
		fcmp:       fcmp,
		fneg:       fneg,
		marks:      marks,
		setupVals:  setupVals,
		headerVals: headerVals,
		bodyVals:   bodyVals,
	}
}

func (fc *fctx) emitLockstepKernel(lk *lockstepKernel) {
	a := &fc.a
	fc.vectorized = true
	for _, mk := range lk.marks {
		fc.value(mk)
	}
	ivL := fc.local[lk.iv]
	accL := fc.local[lk.acc]
	limVal := func() {
		if numericConst(lk.lim) {
			fc.pushNumber(lk.lim)
		} else {
			fc.get(lk.lim)
		}
	}
	maxIterVal := func() {
		if numericConst(lk.maxIter) {
			fc.pushNumber(lk.maxIter)
		} else {
			fc.get(lk.maxIter)
		}
	}
	nextT := 0
	allocI32 := func() uint32 {
		l := fc.temp(wasm.I32, nextT)
		nextT++
		return l
	}
	nextV := 0
	allocV := func() uint32 {
		l := fc.temp(wasm.V128, nextV)
		nextV++
		return l
	}
	nextF := 0
	allocF := func() uint32 {
		l := fc.temp(wasm.F64, nextF)
		nextF++
		return l
	}
	activeL := allocV()
	itersL := allocV()
	stepL := allocI32()
	stateV := make([]uint32, len(lk.fstates))
	nextStateV := make([]uint32, len(lk.fstates))
	stateS := make([]uint32, len(lk.fstates))
	nextStateS := make([]uint32, len(lk.fstates))
	for i := range lk.fstates {
		stateV[i] = allocV()
		nextStateV[i] = allocV()
		stateS[i] = allocF()
		nextStateS[i] = allocF()
	}
	stateVMap := map[*ir.Value]uint32{}
	stateSMap := map[*ir.Value]uint32{}
	for i, s := range lk.fstates {
		stateVMap[s] = stateV[i]
		stateSMap[s] = stateS[i]
	}

	// Setup values for lane 0 (iv), lane 1 (iv+1), and scalar tail (iv).
	obV := map[*ir.Value]uint32{}
	obI32 := map[*ir.Value][2]uint32{}
	obS := map[*ir.Value]uint32{}
	obSI32 := map[*ir.Value]uint32{}
	for _, v := range lk.setupVals {
		if v.Type.Kind == ir.KF64 {
			obV[v] = allocV()
			obS[v] = allocF()
		} else {
			obI32[v] = [2]uint32{allocI32(), allocI32()}
			obSI32[v] = allocI32()
		}
	}
	var emitSetupScalar func(v *ir.Value, lane int, isTail bool)
	emitSetupScalar = func(v *ir.Value, lane int, isTail bool) {
		switch {
		case v == lk.iv:
			a.LocalGet(ivL)
			if lane == 1 {
				a.I32Const(1)
				a.Op(wasm.OpI32Add)
			}
		case numericConst(v):
			fc.pushNumber(v)
		case v.Block != lk.ob:
			fc.get(v)
		default:
			if isTail {
				if v.Type.Kind == ir.KF64 {
					a.LocalGet(obS[v])
				} else {
					a.LocalGet(obSI32[v])
				}
			} else if v.Type.Kind == ir.KF64 {
				a.LocalGet(obV[v])
				a.SIMDLane(wasm.F64x2ExtractLane, byte(lane))
			} else {
				a.LocalGet(obI32[v][lane])
			}
		}
	}
	emitSetupExpr := func(v *ir.Value, lane int, isTail bool) {
		switch v.Op {
		case ir.OpConstI32, ir.OpConstF64:
			fc.pushNumber(v)
		case ir.OpCopy:
			emitSetupScalar(v.Args[0], lane, isTail)
		case ir.OpI2F:
			emitSetupScalar(v.Args[0], lane, isTail)
			a.Op(wasm.OpF64ConvertI32S)
		case ir.OpNeg:
			emitSetupScalar(v.Args[0], lane, isTail)
			if v.Type.Kind == ir.KF64 {
				a.Op(wasm.OpF64Neg)
			} else {
				l := allocI32()
				a.LocalSet(l)
				a.I32Const(0)
				a.LocalGet(l)
				a.Op(wasm.OpI32Sub)
			}
		case ir.OpAbsF:
			emitSetupScalar(v.Args[0], lane, isTail)
			a.Op(wasm.OpF64Abs)
		case ir.OpSqrt:
			emitSetupScalar(v.Args[0], lane, isTail)
			a.Op(wasm.OpF64Sqrt)
		default:
			emitSetupScalar(v.Args[0], lane, isTail)
			emitSetupScalar(v.Args[1], lane, isTail)
			ops, _ := binOpcode(v.Op)
			a.Op(ops[kidx(v.Type)])
		}
	}

	splatInv := map[*ir.Value]uint32{}
	hoistSplat := func(v *ir.Value) {
		if v == nil || v.Type.Kind != ir.KF64 {
			return
		}
		if _, ok := splatInv[v]; ok {
			return
		}
		if _, ok := stateVMap[v]; ok {
			return
		}
		if _, ok := obV[v]; ok {
			return
		}
		if v.Block == lk.ih || v.Block == lk.ih2 || v.Block == lk.ib {
			if v.Op != ir.OpConstF64 {
				return
			}
		}
		if v.Op == ir.OpConstF64 && v.AuxF == 2.0 {
			return
		}
		l := allocV()
		splatInv[v] = l
		if numericConst(v) {
			fc.pushNumber(v)
		} else {
			fc.get(v)
		}
		a.SIMD(wasm.F64x2Splat)
		a.LocalSet(l)
	}

	var emitVecVal func(v *ir.Value, env map[*ir.Value]uint32)
	emitVecVal = func(v *ir.Value, env map[*ir.Value]uint32) {
		if l, ok := stateVMap[v]; ok {
			a.LocalGet(l)
			return
		}
		if l, ok := obV[v]; ok {
			a.LocalGet(l)
			return
		}
		if l, ok := env[v]; ok {
			a.LocalGet(l)
			return
		}
		if l, ok := splatInv[v]; ok {
			a.LocalGet(l)
			return
		}
		if numericConst(v) {
			fc.pushNumber(v)
			a.SIMD(wasm.F64x2Splat)
			return
		}
		fc.get(v)
		a.SIMD(wasm.F64x2Splat)
	}
	emitVecExpr := func(v *ir.Value, env map[*ir.Value]uint32) {
		switch v.Op {
		case ir.OpCopy:
			emitVecVal(v.Args[0], env)
		case ir.OpNeg:
			emitVecVal(v.Args[0], env)
			a.SIMD(wasm.F64x2Neg)
		case ir.OpAbsF:
			emitVecVal(v.Args[0], env)
			a.SIMD(wasm.F64x2Abs)
		case ir.OpSqrt:
			emitVecVal(v.Args[0], env)
			a.SIMD(wasm.F64x2Sqrt)
		case ir.OpAdd:
			emitVecVal(v.Args[0], env)
			emitVecVal(v.Args[1], env)
			a.SIMD(wasm.F64x2Add)
		case ir.OpSub:
			emitVecVal(v.Args[0], env)
			emitVecVal(v.Args[1], env)
			a.SIMD(wasm.F64x2Sub)
		case ir.OpMul:
			if v.Args[0].Op == ir.OpConstF64 && v.Args[0].AuxF == 2.0 {
				emitVecVal(v.Args[1], env)
				emitVecVal(v.Args[1], env)
				a.SIMD(wasm.F64x2Add)
			} else if v.Args[1].Op == ir.OpConstF64 && v.Args[1].AuxF == 2.0 {
				emitVecVal(v.Args[0], env)
				emitVecVal(v.Args[0], env)
				a.SIMD(wasm.F64x2Add)
			} else {
				emitVecVal(v.Args[0], env)
				emitVecVal(v.Args[1], env)
				a.SIMD(wasm.F64x2Mul)
			}
		case ir.OpDivF:
			emitVecVal(v.Args[0], env)
			emitVecVal(v.Args[1], env)
			a.SIMD(wasm.F64x2Div)
		default:
			emitVecVal(v, env)
		}
	}

	emitScalarF := func(v *ir.Value, env map[*ir.Value]uint32) {
		if l, ok := stateSMap[v]; ok {
			a.LocalGet(l)
			return
		}
		if l, ok := obS[v]; ok {
			a.LocalGet(l)
			return
		}
		if l, ok := env[v]; ok {
			a.LocalGet(l)
			return
		}
		if numericConst(v) {
			fc.pushNumber(v)
			return
		}
		fc.get(v)
	}
	emitScalarFExpr := func(v *ir.Value, env map[*ir.Value]uint32) {
		switch v.Op {
		case ir.OpCopy:
			emitScalarF(v.Args[0], env)
		case ir.OpNeg:
			emitScalarF(v.Args[0], env)
			a.Op(wasm.OpF64Neg)
		case ir.OpAbsF:
			emitScalarF(v.Args[0], env)
			a.Op(wasm.OpF64Abs)
		case ir.OpSqrt:
			emitScalarF(v.Args[0], env)
			a.Op(wasm.OpF64Sqrt)
		case ir.OpMul:
			if v.Args[0].Op == ir.OpConstF64 && v.Args[0].AuxF == 2.0 {
				emitScalarF(v.Args[1], env)
				emitScalarF(v.Args[1], env)
				a.Op(wasm.OpF64Add)
			} else if v.Args[1].Op == ir.OpConstF64 && v.Args[1].AuxF == 2.0 {
				emitScalarF(v.Args[0], env)
				emitScalarF(v.Args[0], env)
				a.Op(wasm.OpF64Add)
			} else {
				emitScalarF(v.Args[0], env)
				emitScalarF(v.Args[1], env)
				a.Op(wasm.OpF64Mul)
			}
		default:
			if ops, ok := binOpcode(v.Op); ok {
				emitScalarF(v.Args[0], env)
				emitScalarF(v.Args[1], env)
				a.Op(ops[3])
			} else {
				emitScalarF(v, env)
			}
		}
	}

	f64CmpSIMD := uint32(wasm.F64x2Le)
	switch lk.fcmp.Op {
	case ir.OpLt:
		f64CmpSIMD = wasm.F64x2Lt
	case ir.OpLe:
		f64CmpSIMD = wasm.F64x2Le
	case ir.OpGt:
		f64CmpSIMD = wasm.F64x2Gt
	case ir.OpGe:
		f64CmpSIMD = wasm.F64x2Ge
	}
	f64CmpScalar, _ := binOpcode(lk.fcmp.Op)

	envV := map[*ir.Value]uint32{}
	envS := map[*ir.Value]uint32{}
	for _, v := range lk.headerVals {
		envV[v] = allocV()
		envS[v] = allocF()
	}
	for _, v := range lk.bodyVals {
		if _, ok := envV[v]; !ok {
			envV[v] = allocV()
		}
		if _, ok := envS[v]; !ok {
			envS[v] = allocF()
		}
	}

	// Guard: pair loop runs while iv < lim && lim < MaxInt32.
	a.LocalGet(ivL)
	limVal()
	a.Op(wasm.OpI32LtS)
	limVal()
	a.I32Const(2147483647)
	a.Op(wasm.OpI32LtS)
	a.Op(wasm.OpI32And)
	a.If(wasm.BlockEmpty)

	// Hoist outer f64 invariants and inner f64 constants as splatted vectors once before the pair loop.
	for _, initV := range lk.finit {
		hoistSplat(initV)
	}
	for _, v := range lk.headerVals {
		for _, arg := range v.Args {
			hoistSplat(arg)
		}
	}
	for _, arg := range lk.fcmp.Args {
		hoistSplat(arg)
	}
	for _, v := range lk.bodyVals {
		for _, arg := range v.Args {
			hoistSplat(arg)
		}
	}
	for _, nv := range lk.fnext {
		hoistSplat(nv)
	}

	a.Loop(wasm.BlockEmpty)

	// Evaluate setup values for both lanes.
	for _, v := range lk.setupVals {
		if v.Type.Kind == ir.KF64 {
			emitSetupExpr(v, 0, false)
			a.SIMD(wasm.F64x2Splat)
			emitSetupExpr(v, 1, false)
			a.SIMDLane(wasm.F64x2ReplaceLane, 1)
			a.LocalSet(obV[v])
		} else {
			emitSetupExpr(v, 0, false)
			a.LocalSet(obI32[v][0])
			emitSetupExpr(v, 1, false)
			a.LocalSet(obI32[v][1])
		}
	}
	for i, initV := range lk.finit {
		emitVecVal(initV, nil)
		a.LocalSet(stateV[i])
	}
	a.I64Const(-1)
	a.SIMD(wasm.I64x2Splat)
	a.LocalSet(activeL)
	a.I64Const(0)
	a.SIMD(wasm.I64x2Splat)
	a.LocalSet(itersL)
	a.I32Const(0)
	a.LocalSet(stepL)

	maxIterVal()
	a.I32Const(0)
	a.Op(wasm.OpI32GtS)
	a.If(wasm.BlockEmpty)
	a.Block(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	for _, v := range lk.headerVals {
		emitVecExpr(v, envV)
		a.LocalSet(envV[v])
	}
	emitVecVal(lk.fcmp.Args[0], envV)
	emitVecVal(lk.fcmp.Args[1], envV)
	a.SIMD(f64CmpSIMD)
	a.LocalGet(activeL)
	a.SIMD(wasm.V128And)
	a.LocalTee(activeL)
	a.SIMD(wasm.V128AnyTrue)
	a.Op(wasm.OpI32Eqz)
	a.BrIf(1)
	a.LocalGet(itersL)
	a.LocalGet(activeL)
	a.SIMD(wasm.I64x2Sub)
	a.LocalSet(itersL)
	for _, v := range lk.bodyVals {
		emitVecExpr(v, envV)
		a.LocalSet(envV[v])
	}
	for i, nv := range lk.fnext {
		emitVecVal(nv, envV)
		a.LocalSet(nextStateV[i])
	}
	for i := range lk.fstates {
		a.LocalGet(nextStateV[i])
		a.LocalSet(stateV[i])
	}
	a.LocalGet(stepL)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalTee(stepL)
	maxIterVal()
	a.Op(wasm.OpI32LtS)
	a.BrIf(0)
	a.End() // loop
	a.End() // block
	a.End() // if maxIter > 0

	// Accumulate both lane counts.
	a.LocalGet(accL)
	a.LocalGet(itersL)
	a.SIMDLane(wasm.I64x2ExtractLane, 0)
	a.Op(wasm.OpI32WrapI64)
	a.LocalGet(itersL)
	a.SIMDLane(wasm.I64x2ExtractLane, 1)
	a.Op(wasm.OpI32WrapI64)
	a.Op(wasm.OpI32Add)
	a.Op(wasm.OpI32Add)
	a.LocalSet(accL)

	a.LocalGet(ivL)
	a.I32Const(2)
	a.Op(wasm.OpI32Add)
	a.LocalTee(ivL)
	limVal()
	a.Op(wasm.OpI32LtS)
	a.BrIf(0)
	a.End() // pair loop
	a.End() // if pair guard

	// Scalar tail (runs 0, 1, or full range when lim == MaxInt32).
	a.LocalGet(ivL)
	limVal()
	a.Op(wasm.OpI32LeS)
	a.If(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	for _, v := range lk.setupVals {
		if v.Type.Kind == ir.KF64 {
			emitSetupExpr(v, 0, true)
			a.LocalSet(obS[v])
		} else {
			emitSetupExpr(v, 0, true)
			a.LocalSet(obSI32[v])
		}
	}
	for i, initV := range lk.finit {
		emitScalarF(initV, nil)
		a.LocalSet(stateS[i])
	}
	a.I32Const(0)
	a.LocalSet(stepL)
	maxIterVal()
	a.I32Const(0)
	a.Op(wasm.OpI32GtS)
	a.If(wasm.BlockEmpty)
	a.Block(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	for _, v := range lk.headerVals {
		emitScalarFExpr(v, envS)
		a.LocalSet(envS[v])
	}
	emitScalarF(lk.fcmp.Args[0], envS)
	emitScalarF(lk.fcmp.Args[1], envS)
	a.Op(f64CmpScalar[3])
	a.Op(wasm.OpI32Eqz)
	a.BrIf(1)
	for _, v := range lk.bodyVals {
		emitScalarFExpr(v, envS)
		a.LocalSet(envS[v])
	}
	for i, nv := range lk.fnext {
		emitScalarF(nv, envS)
		a.LocalSet(nextStateS[i])
	}
	for i := range lk.fstates {
		a.LocalGet(nextStateS[i])
		a.LocalSet(stateS[i])
	}
	a.LocalGet(stepL)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalTee(stepL)
	maxIterVal()
	a.Op(wasm.OpI32LtS)
	a.BrIf(0)
	a.End() // loop
	a.End() // block
	a.End() // if maxIter > 0

	a.LocalGet(accL)
	a.LocalGet(stepL)
	a.Op(wasm.OpI32Add)
	a.LocalSet(accL)

	a.LocalGet(ivL)
	limVal()
	a.Op(wasm.OpI32LtS)
	a.If(wasm.BlockEmpty)
	a.LocalGet(ivL)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalSet(ivL)
	a.Br(1)
	a.End()
	// Final increment iv = lim + 1 (if iv == lim < MaxInt32).
	a.LocalGet(ivL)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalSet(ivL)
	a.End() // tail loop
	a.End() // if tail guard
}
