package codegen

import (
	"sort"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

type slpKind uint8

const (
	slpSplat slpKind = iota
	slpPack
	slpConvert
	slpUnary
	slpBinary
)

type slpNode struct {
	kind     slpKind
	scalarOp ir.Op
	vals     []*ir.Value
	args     []*slpNode
}

type slpBundle struct {
	width    int
	fkind    ir.Kind // ir.KF64 or ir.KF32
	emitAt   *ir.Value
	roots    []*ir.Value
	root     *slpNode
	deferred []*ir.Value
}

func isSLPPure(v *ir.Value) bool {
	switch v.Op {
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF, ir.OpSqrt, ir.OpAbsF, ir.OpNeg,
		ir.OpI2F, ir.OpF2F, ir.OpConstF32, ir.OpConstF64, ir.OpConstI32, ir.OpCopy:
		return true
	}
	return false
}

func isSLPArith(op ir.Op) bool {
	switch op {
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF, ir.OpSqrt, ir.OpAbsF, ir.OpNeg:
		return true
	}
	return false
}

func isSLPUnary(op ir.Op) bool {
	return op == ir.OpSqrt || op == ir.OpAbsF || op == ir.OpNeg
}

func isSLPDownOp(op ir.Op) bool {
	return op == ir.OpMul || op == ir.OpAdd || op == ir.OpSub
}

// planSLP finds independent isomorphic f64x2 / f32x4 arithmetic trees anchored on OpDivF or OpSqrt
// inside each basic block and schedules them for fixed-width SIMD128 emission.
func (fc *fctx) planSLP(escapes map[*ir.Value]bool, last map[*ir.Value]int) {
	for _, b := range fc.f.Blocks {
		if len(b.Values) < 2 {
			continue
		}
		pos := make(map[*ir.Value]int, len(b.Values))
		epoch := make([]int, len(b.Values))
		curEpoch := 0
		hasEffect := make([]bool, len(b.Values))
		users := make(map[*ir.Value][]*ir.Value, len(b.Values))
		for i, v := range b.Values {
			pos[v] = i
			if v.Op == ir.OpStmtMark {
				curEpoch++
				hasEffect[i] = true
			} else if v.Op == ir.OpCall || v.Op == ir.OpCallHost || v.Op == ir.OpRaise ||
				v.Op == ir.OpGlobalSet || v.Op == ir.OpStructSet || v.Op == ir.OpDataSet ||
				v.Op == ir.OpDataCopy || v.Op == ir.OpDataFill ||
				v.Op == ir.OpCheckBounds || v.Op == ir.OpCheckNull || v.Op == ir.OpCheckDivZero ||
				v.Op == ir.OpCheckOverflow || v.Op == ir.OpCheckF2I || v.Op == ir.OpCheckNarrow {
				hasEffect[i] = true
			}
			epoch[i] = curEpoch
			for _, a := range v.Args {
				if a.Block == b {
					users[a] = append(users[a], v)
				}
			}
		}

		claimed := map[*ir.Value]bool{}
		for i := 0; i < len(b.Values); i++ {
			r0 := b.Values[i]
			if claimed[r0] || (r0.Op != ir.OpDivF && r0.Op != ir.OpSqrt) {
				continue
			}
			w := 0
			switch r0.Type.Kind {
			case ir.KF64:
				w = 2
			case ir.KF32:
				w = 4
			default:
				continue
			}
			if i+w > len(b.Values) {
				continue
			}
			seeds := []*ir.Value{r0}
			for j := i + 1; j < len(b.Values) && len(seeds) < w; j++ {
				if hasEffect[j] || epoch[j] != epoch[i] {
					break
				}
				cand := b.Values[j]
				if claimed[cand] || cand.Op != r0.Op || cand.Type.Kind != r0.Type.Kind {
					continue
				}
				// Ensure candidate does not depend on any earlier seed in the bundle.
				indep := true
				for _, s := range seeds {
					if slpDependsOn(cand, s, b) {
						indep = false
						break
					}
				}
				if !indep {
					continue
				}
				seeds = append(seeds, cand)
			}
			if len(seeds) != w {
				continue
			}
			// Optional 1-level downward extension to isomorphic OpMul/OpAdd/OpSub consumers.
			roots := seeds
			if ext := slpExtendDown(seeds, users, b, pos, epoch, hasEffect, claimed, fc.uses); ext != nil {
				roots = ext
			}
			lo, hi := pos[roots[0]], pos[roots[w-1]]
			if hi <= lo {
				continue
			}
			// Reject if any effect/stmtmark falls between first and last root.
			bad := false
			for j := lo + 1; j < hi; j++ {
				if hasEffect[j] || epoch[j] != epoch[lo] {
					bad = true
					break
				}
			}
			if bad {
				continue
			}
			rootNode, ok, hasVecOp := slpBuildTree(roots, b, hi, 0, fc.uses, escapes)
			if !ok || !hasVecOp {
				continue
			}
			// Collect members of the bundle and check scheduling safety.
			inBundle := map[*ir.Value]bool{}
			treeUses := map[*ir.Value]int{}
			leaves := map[*ir.Value]bool{}
			posOK := true
			var walk func(n *slpNode)
			walk = func(n *slpNode) {
				if n.kind == slpSplat || n.kind == slpPack {
					for _, v := range n.vals {
						if v.Block == b && pos[v] > hi {
							posOK = false
						}
						leaves[v] = true
					}
					return
				}
				for _, v := range n.vals {
					if v.Block != b || pos[v] > hi {
						posOK = false
					}
					inBundle[v] = true
				}
				for _, ch := range n.args {
					walk(ch)
				}
			}
			walk(rootNode)
			for _, r := range roots {
				if r.Block != b || pos[r] > hi {
					posOK = false
				}
				inBundle[r] = true
			}
			if !posOK {
				continue
			}
			// Count exact intra-bundle uses across unique nodes (avoid over-counting shared subtrees).
			for v := range inBundle {
				for _, a := range v.Args {
					treeUses[a]++
				}
			}
			// Ensure no seed/interior value in [lo..hi-1] is used by an unbundled op in [lo..hi]
			// unless that op is pure and can be deferred right after hi.
			var deferred []*ir.Value
			schedOK := true
			deferredSet := map[*ir.Value]bool{}
			for j := lo + 1; j < hi; j++ {
				v := b.Values[j]
				if inBundle[v] {
					continue
				}
				usesEarlierRoot := false
				for _, a := range v.Args {
					if a == roots[w-1] {
						continue
					}
					for k := 0; k < w-1; k++ {
						if a == roots[k] {
							usesEarlierRoot = true
							break
						}
					}
					if deferredSet[a] {
						usesEarlierRoot = true
					}
					if !usesEarlierRoot && inBundle[a] && fc.uses[a] == treeUses[a] {
						// Dead interior op shouldn't have external users.
						usesEarlierRoot = true
					}
				}
				if !usesEarlierRoot {
					continue
				}
				if !isSLPPure(v) {
					schedOK = false
					break
				}
				// Ensure no non-deferred op <= hi reads v.
				for _, u := range users[v] {
					if pos[u] <= hi && !deferredSet[u] {
						schedOK = false
						break
					}
				}
				if !schedOK {
					break
				}
				deferred = append(deferred, v)
				deferredSet[v] = true
			}
			if !schedOK {
				continue
			}
			// Verify no root/skip conflict with already-claimed bundles.
			for v := range inBundle {
				if claimed[v] {
					schedOK = false
					break
				}
			}
			if !schedOK {
				continue
			}
			// Also ensure terminator cond/args don't break anything (always >= hi).
			// Commit bundle!
			if fc.slpAt == nil {
				fc.slpAt = map[*ir.Value]*slpBundle{}
				fc.slpSkip = map[*ir.Value]bool{}
				fc.slpOwned = map[*ir.Value]bool{}
				fc.slpLeaf = map[*ir.Value]bool{}
			}
			bn := &slpBundle{
				width:    w,
				fkind:    r0.Type.Kind,
				emitAt:   roots[w-1],
				roots:    roots,
				root:     rootNode,
				deferred: deferred,
			}
			fc.slpAt[bn.emitAt] = bn
			rootSet := map[*ir.Value]bool{}
			for _, r := range roots {
				rootSet[r] = true
				fc.slpOwned[r] = true
				claimed[r] = true
				if last[r] < hi {
					last[r] = hi
				}
				if r != bn.emitAt {
					fc.slpSkip[r] = true
				}
			}
			for _, d := range deferred {
				fc.slpSkip[d] = true
				fc.slpOwned[d] = true
				claimed[d] = true
				if last[d] < hi {
					last[d] = hi
				}
				for _, a := range d.Args {
					if !numericConst(a) {
						fc.slpLeaf[a] = true
					}
					if last[a] < hi {
						last[a] = hi
					}
				}
			}
			for v := range inBundle {
				if rootSet[v] {
					continue
				}
				claimed[v] = true
				fc.slpOwned[v] = true
				if !escapes[v] && !leaves[v] && fc.uses[v] == treeUses[v] {
					fc.slpSkip[v] = true
					fc.uses[v] = 0
				}
			}
			for lv := range leaves {
				if !numericConst(lv) {
					fc.slpLeaf[lv] = true
				}
				if last[lv] < hi {
					last[lv] = hi
				}
			}
			// Also extend last[x] for non-skipped leaf-side inputs of convert nodes.
			var markConvLeaves func(n *slpNode)
			markConvLeaves = func(n *slpNode) {
				if n.kind == slpConvert {
					for _, v := range n.vals {
						a := v.Args[0]
						if !numericConst(a) {
							fc.slpLeaf[a] = true
						}
						if last[a] < hi {
							last[a] = hi
						}
					}
					return
				}
				for _, ch := range n.args {
					markConvLeaves(ch)
				}
			}
			markConvLeaves(rootNode)
		}
	}
}

func slpDependsOn(v, target *ir.Value, b *ir.Block) bool {
	if v == target {
		return true
	}
	if v.Block != b {
		return false
	}
	visited := map[*ir.Value]bool{}
	var dfs func(cur *ir.Value) bool
	dfs = func(cur *ir.Value) bool {
		if cur == target {
			return true
		}
		if cur.Block != b || visited[cur] {
			return false
		}
		visited[cur] = true
		for _, a := range cur.Args {
			if dfs(a) {
				return true
			}
		}
		return false
	}
	return dfs(v)
}

func slpExtendDown(seeds []*ir.Value, users map[*ir.Value][]*ir.Value, b *ir.Block, pos map[*ir.Value]int, epoch []int, hasEffect []bool, claimed map[*ir.Value]bool, uses map[*ir.Value]int) []*ir.Value {
	w := len(seeds)
	cons := make([]*ir.Value, w)
	for k, s := range seeds {
		us := users[s]
		if len(us) != 1 || uses[s] != 1 {
			return nil
		}
		u := us[0]
		if claimed[u] || !isSLPDownOp(u.Op) || u.Type.Kind != s.Type.Kind || epoch[pos[u]] != epoch[pos[s]] {
			return nil
		}
		cons[k] = u
	}
	// All consumers must be distinct and share the same op.
	op := cons[0].Op
	for k := 0; k < w; k++ {
		if cons[k].Op != op {
			return nil
		}
		for m := k + 1; m < w; m++ {
			if cons[k] == cons[m] || slpDependsOn(cons[k], cons[m], b) || slpDependsOn(cons[m], cons[k], b) {
				return nil
			}
		}
	}
	// Ensure seeds sit on matching arg position (0 or 1).
	argIdx := -1
	for k, u := range cons {
		idx := -1
		if len(u.Args) == 2 {
			if u.Args[0] == seeds[k] {
				idx = 0
			} else if u.Args[1] == seeds[k] {
				idx = 1
			}
		}
		if idx < 0 || (argIdx >= 0 && argIdx != idx) {
			return nil
		}
		argIdx = idx
	}
	// Order consumers by block position so roots[w-1] is strictly latest.
	sort.Slice(cons, func(i, j int) bool { return pos[cons[i]] < pos[cons[j]] })
	lo, hi := pos[cons[0]], pos[cons[w-1]]
	for j := lo + 1; j < hi; j++ {
		if hasEffect[j] {
			return nil
		}
	}
	return cons
}

func slpBuildTree(vals []*ir.Value, b *ir.Block, maxPos, depth int, uses map[*ir.Value]int, escapes map[*ir.Value]bool) (*slpNode, bool, bool) {
	w := len(vals)
	v0 := vals[0]
	// Splat: every lane is the exact same value.
	allSame := true
	for _, v := range vals[1:] {
		if v != v0 {
			allSame = false
			break
		}
	}
	if allSame {
		return &slpNode{kind: slpSplat, vals: vals}, true, false
	}
	for i := 0; i < w; i++ {
		for j := i + 1; j < w; j++ {
			if vals[i] == vals[j] {
				return &slpNode{kind: slpPack, vals: vals}, true, false
			}
		}
	}
	if depth >= 4 {
		return &slpNode{kind: slpPack, vals: vals}, true, false
	}
	if depth > 0 {
		for _, v := range vals {
			if uses[v] != 1 || escapes[v] {
				return &slpNode{kind: slpPack, vals: vals}, true, false
			}
		}
	}
	// Check if all lanes are matching OpI2F from KI32.
	allI2F := true
	for _, v := range vals {
		if v.Op != ir.OpI2F || v.Block != b || len(v.Args) != 1 || v.Args[0].Type.Kind != ir.KI32 {
			allI2F = false
			break
		}
	}
	if allI2F {
		return &slpNode{kind: slpConvert, vals: vals}, true, true
	}
	// Check if all lanes are the same pure float arithmetic op in block b.
	allSameOp := isSLPArith(v0.Op)
	if allSameOp {
		for _, v := range vals {
			if v.Op != v0.Op || v.Block != b || v.Type.Kind != v0.Type.Kind {
				allSameOp = false
				break
			}
		}
	}
	if !allSameOp {
		return &slpNode{kind: slpPack, vals: vals}, true, false
	}
	if isSLPUnary(v0.Op) {
		a0 := make([]*ir.Value, w)
		for k, v := range vals {
			a0[k] = v.Args[0]
		}
		ch, ok, hv := slpBuildTree(a0, b, maxPos, depth+1, uses, escapes)
		if !ok {
			return nil, false, false
		}
		return &slpNode{kind: slpUnary, scalarOp: v0.Op, vals: vals, args: []*slpNode{ch}}, true, hv || v0.Op == ir.OpDivF || v0.Op == ir.OpSqrt
	}
	a0 := make([]*ir.Value, w)
	a1 := make([]*ir.Value, w)
	for k, v := range vals {
		a0[k] = v.Args[0]
		a1[k] = v.Args[1]
	}
	ch0, ok0, hv0 := slpBuildTree(a0, b, maxPos, depth+1, uses, escapes)
	if !ok0 {
		return nil, false, false
	}
	ch1, ok1, hv1 := slpBuildTree(a1, b, maxPos, depth+1, uses, escapes)
	if !ok1 {
		return nil, false, false
	}
	return &slpNode{kind: slpBinary, scalarOp: v0.Op, vals: vals, args: []*slpNode{ch0, ch1}}, true, hv0 || hv1 || v0.Op == ir.OpDivF
}

// forEachInput calls fn for every scalar leaf input read when bn is emitted.
func (bn *slpBundle) forEachInput(fn func(*ir.Value)) {
	var walk func(n *slpNode)
	walk = func(n *slpNode) {
		switch n.kind {
		case slpSplat, slpPack:
			for _, v := range n.vals {
				fn(v)
			}
		case slpConvert:
			for _, v := range n.vals {
				fn(v.Args[0])
			}
		default:
			for _, ch := range n.args {
				walk(ch)
			}
		}
	}
	walk(bn.root)
	for _, d := range bn.deferred {
		for _, a := range d.Args {
			fn(a)
		}
	}
}

func (fc *fctx) emitSLPBundle(bn *slpBundle) {
	a := &fc.a
	fc.setEnd = 0
	fc.vectorized = true
	vec := vectorOps{lanes: 2, splat: wasm.F64x2Splat, extract: wasm.F64x2ExtractLane, replace: wasm.F64x2ReplaceLane,
		add: wasm.F64x2Add, sub: wasm.F64x2Sub, mul: wasm.F64x2Mul, div: wasm.F64x2Div,
		abs: wasm.F64x2Abs, neg: wasm.F64x2Neg, sqrt: wasm.F64x2Sqrt}
	convOp := uint32(wasm.F64x2ConvertLowI32x4S)
	if bn.fkind == ir.KF32 {
		vec = vectorOps{lanes: 4, splat: wasm.F32x4Splat, extract: wasm.F32x4ExtractLane, replace: wasm.F32x4ReplaceLane,
			add: wasm.F32x4Add, sub: wasm.F32x4Sub, mul: wasm.F32x4Mul, div: wasm.F32x4Div,
			abs: wasm.F32x4Abs, neg: wasm.F32x4Neg, sqrt: wasm.F32x4Sqrt}
		convOp = wasm.F32x4ConvertI32x4S
	}
	emitLeaf := func(v *ir.Value) {
		if numericConst(v) {
			fc.pushNumber(v)
		} else {
			fc.get(v)
		}
	}
	var emitNode func(n *slpNode)
	emitNode = func(n *slpNode) {
		switch n.kind {
		case slpSplat:
			emitLeaf(n.vals[0])
			a.SIMD(vec.splat)
		case slpPack:
			for lane, v := range n.vals {
				emitLeaf(v)
				if lane == 0 {
					a.SIMD(vec.splat)
				} else {
					a.SIMDLane(vec.replace, byte(lane))
				}
			}
		case slpConvert:
			for lane, v := range n.vals {
				emitLeaf(v.Args[0])
				if lane == 0 {
					a.SIMD(wasm.I32x4Splat)
				} else {
					a.SIMDLane(wasm.I32x4ReplaceLane, byte(lane))
				}
			}
			a.SIMD(convOp)
		case slpUnary:
			emitNode(n.args[0])
			switch n.scalarOp {
			case ir.OpSqrt:
				a.SIMD(vec.sqrt)
			case ir.OpAbsF:
				a.SIMD(vec.abs)
			case ir.OpNeg:
				a.SIMD(vec.neg)
			}
		case slpBinary:
			emitNode(n.args[0])
			emitNode(n.args[1])
			switch n.scalarOp {
			case ir.OpAdd:
				a.SIMD(vec.add)
			case ir.OpSub:
				a.SIMD(vec.sub)
			case ir.OpMul:
				a.SIMD(vec.mul)
			case ir.OpDivF:
				a.SIMD(vec.div)
			}
		}
	}
	vt := fc.temp(wasm.V128, 0)
	emitNode(bn.root)
	a.LocalSet(vt)
	for lane, r := range bn.roots {
		if l, ok := fc.local[r]; ok && fc.uses[r] > 0 {
			a.LocalGet(vt)
			a.SIMDLane(vec.extract, byte(lane))
			a.LocalSet(l)
		}
	}
	for _, d := range bn.deferred {
		fc.value(d)
	}
	fc.setEnd = 0
}
