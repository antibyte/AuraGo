package codegen

import (
	"math"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

type divFlags uint8

const (
	dfNonNeg    divFlags = 1 << iota // value >= 0
	dfPos                            // value > 0
	dfNotNegOne                      // value != -1
	dfHasMax                         // maxVal is a valid inclusive signed upper bound (>= 0)
)

type divFact struct {
	flags  divFlags
	maxVal int64
}

type divBranchFact struct {
	v     *ir.Value
	flags divFlags
}

type divSignInfo struct {
	dom    *ir.DomTree
	base   map[*ir.Value]divFact
	branch map[*ir.Block][]divBranchFact
}

// initDivSign lazily computes lightweight signedness facts for Release+Peephole div/rem codegen.
func (fc *fctx) initDivSign() *divSignInfo {
	if fc.divSign != nil {
		return fc.divSign
	}
	if !fc.g.o.Peephole || fc.g.o.Profile != ir.ProfileRelease {
		return nil
	}
	fo := fc.forest()
	ds := &divSignInfo{
		dom:    fo.Dom,
		base:   map[*ir.Value]divFact{},
		branch: map[*ir.Block][]divBranchFact{},
	}
	fc.divSign = ds
	maxOf := func(t ir.Type) int64 {
		if t.Kind == ir.KI32 {
			return math.MaxInt32
		}
		return math.MaxInt64
	}
	// Pre-seed loop header induction variables whose start is non-negative and back-edge adds a
	// positive constant guarded by a header upper bound.
	if !fo.Irreducible {
		preds := map[*ir.Block][]ir.Edge{}
		for _, b := range fo.Dom.ReversePostorder() {
			for _, e := range b.Term.Succs {
				preds[e.To] = append(preds[e.To], e)
			}
		}
		for _, l := range fo.Loops {
			h := l.Header
			if h.Term.Kind != ir.TermIf || h.Term.Cond == nil || len(l.Latches) != 1 {
				continue
			}
			for k, p := range h.Params {
				if !p.Type.IsInt() {
					continue
				}
				var startVal *ir.Value
				var backVal *ir.Value
				allStartNonNeg := true
				sawStart := false
				maxStart := int64(-1)
				for _, b := range fo.Dom.ReversePostorder() {
					for _, e := range b.Term.Succs {
						if e.To != h || k >= len(e.Args) {
							continue
						}
						a := e.Args[k]
						if l.Contains(b) {
							if backVal == nil {
								backVal = a
							} else if backVal != a {
								allStartNonNeg = false
							}
						} else {
							sawStart = true
							if c, ok := constOperand(a); ok {
								sc := c
								if p.Type.Kind == ir.KI32 {
									sc = int64(int32(c))
								}
								if sc < 0 {
									allStartNonNeg = false
								} else if sc > maxStart {
									maxStart = sc
								}
							} else if startVal == nil {
								startVal = a
							} else {
								allStartNonNeg = false
							}
						}
					}
				}
				if !sawStart || !allStartNonNeg || startVal != nil || backVal == nil {
					continue
				}
				if backVal.Op != ir.OpAdd || len(backVal.Args) != 2 {
					continue
				}
				var step int64
				var stepOK bool
				if backVal.Args[0] == p {
					step, stepOK = constOperand(backVal.Args[1])
				} else if backVal.Args[1] == p {
					step, stepOK = constOperand(backVal.Args[0])
				}
				if !stepOK {
					continue
				}
				if p.Type.Kind == ir.KI32 {
					step = int64(int32(step))
				}
				if step <= 0 {
					continue
				}
				// Ensure the header guards p against an upper bound with headroom >= step.
				cond := h.Term.Cond
				if len(cond.Args) != 2 || cond.Args[0] != p {
					continue
				}
				lim, lok := constOperand(cond.Args[1])
				if !lok {
					continue
				}
				if p.Type.Kind == ir.KI32 {
					lim = int64(int32(lim))
				}
				maxV := maxOf(p.Type)
				bodyTrue := l.Contains(h.Term.Succs[0].To)
				bodyFalse := l.Contains(h.Term.Succs[1].To)
				if bodyTrue == bodyFalse {
					continue
				}
				var boundHi int64
				bounded := false
				switch cond.Op {
				case ir.OpLt:
					if bodyTrue && lim <= maxV-step+1 {
						boundHi, bounded = lim, true
					}
				case ir.OpLe:
					if bodyTrue && lim <= maxV-step {
						boundHi, bounded = lim+step, true
					}
				case ir.OpGt:
					if bodyFalse && lim <= maxV-step {
						boundHi, bounded = lim+step, true
					}
				case ir.OpGe:
					if bodyFalse && lim <= maxV-step+1 {
						boundHi, bounded = lim, true
					}
				}
				if bounded && boundHi >= 0 {
					hi := max(maxStart, boundHi)
					ds.base[p] = divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: hi}
				}
			}
		}
	}
	// Single RPO pass collecting definition-time signedness facts and branch refinements.
	rpo := fo.Dom.ReversePostorder()
	predCount := map[*ir.Block]int{}
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			predCount[e.To]++
		}
	}
	for _, b := range rpo {
		for _, v := range b.Values {
			if !v.Type.IsInt() {
				continue
			}
			ds.evalValue(v, maxOf(v.Type))
		}
		if b.Term.Kind == ir.TermIf && b.Term.Cond != nil && len(b.Term.Succs) == 2 {
			tB, fB := b.Term.Succs[0].To, b.Term.Succs[1].To
			if predCount[tB] == 1 {
				ds.addBranch(tB, b.Term.Cond, true)
			}
			if predCount[fB] == 1 {
				ds.addBranch(fB, b.Term.Cond, false)
			}
		}
	}
	return ds
}

func (ds *divSignInfo) evalValue(v *ir.Value, maxV int64) {
	is32 := v.Type.Kind == ir.KI32
	if c, ok := constOperand(v); ok {
		sc := c
		if is32 {
			sc = int64(int32(c))
		}
		var fl divFlags
		if sc >= 0 {
			fl |= dfNonNeg | dfNotNegOne | dfHasMax
		}
		if sc > 0 {
			fl |= dfPos
		}
		if sc != -1 {
			fl |= dfNotNegOne
		}
		ds.base[v] = divFact{flags: fl, maxVal: sc}
		return
	}
	switch v.Op {
	case ir.OpCopy:
		if f, ok := ds.base[v.Args[0]]; ok {
			ds.base[v] = f
		}
	case ir.OpExtendU:
		f := divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: math.MaxUint32}
		if af, ok := ds.base[v.Args[0]]; ok && af.flags&dfNonNeg != 0 {
			f = af
		}
		ds.base[v] = f
	case ir.OpExtendS:
		if f, ok := ds.base[v.Args[0]]; ok {
			ds.base[v] = f
		}
	case ir.OpAnd:
		for i, a := range v.Args {
			if c, ok := constOperand(a); ok {
				sc := c
				if is32 {
					sc = int64(int32(c))
				}
				if sc >= 0 {
					ds.base[v] = divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: sc}
					return
				}
			}
			if i == 0 {
				if f0, ok := ds.base[v.Args[0]]; ok && f0.flags&dfNonNeg != 0 {
					if f1, ok := ds.base[v.Args[1]]; ok && f1.flags&dfNonNeg != 0 {
						mv := f0.maxVal
						if f0.flags&dfHasMax == 0 {
							mv = maxV
						}
						if f1.flags&dfHasMax != 0 && f1.maxVal < mv {
							mv = f1.maxVal
						}
						ds.base[v] = divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: mv}
						return
					}
				}
			}
		}
	case ir.OpShrU:
		if c, ok := constOperand(v.Args[1]); ok {
			w := uint64(64)
			mask := uint64(math.MaxUint64)
			if is32 {
				w, mask = 32, math.MaxUint32
			}
			sh := uint64(c) & (w - 1)
			if sh >= 1 {
				ds.base[v] = divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: int64(mask >> sh)}
			}
		}
	case ir.OpAdd:
		f0, ok0 := ds.base[v.Args[0]]
		f1, ok1 := ds.base[v.Args[1]]
		if ok0 && ok1 && f0.flags&dfHasMax != 0 && f1.flags&dfHasMax != 0 && f0.flags&dfNonNeg != 0 && f1.flags&dfNonNeg != 0 {
			if f0.maxVal <= maxV-f1.maxVal {
				fl := dfNonNeg | dfNotNegOne | dfHasMax
				if f0.flags&dfPos != 0 || f1.flags&dfPos != 0 {
					fl |= dfPos
				}
				ds.base[v] = divFact{flags: fl, maxVal: f0.maxVal + f1.maxVal}
			}
		}
	case ir.OpDataLen:
		ds.base[v] = divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: maxV}
	case ir.OpDataGet:
		if v.Heap != nil && v.Heap.Kind == ir.HString {
			ds.base[v] = divFact{flags: dfNonNeg | dfNotNegOne | dfHasMax, maxVal: 65535}
		}
	}
}

func (ds *divSignInfo) addBranch(target *ir.Block, cond *ir.Value, taken bool) {
	if cond.Op == ir.OpNeg && len(cond.Args) == 1 && cond.Type.Kind == ir.KI32 {
		cond = cond.Args[0]
	}
	if len(cond.Args) != 2 || !cond.Args[0].Type.IsInt() {
		return
	}
	op := cond.Op
	if !taken {
		inv, ok := exactInvertCmp(cond)
		if !ok {
			return
		}
		op = inv
	}
	var x *ir.Value
	var c int64
	if k, ok := constOperand(cond.Args[1]); ok {
		x, c = cond.Args[0], k
	} else if k, ok := constOperand(cond.Args[0]); ok {
		sw, ok := swapCmpOp(op)
		if !ok {
			sw = op
		}
		op, x, c = sw, cond.Args[1], k
	} else {
		return
	}
	if x.Type.Kind == ir.KI32 {
		c = int64(int32(c))
	}
	var fl divFlags
	switch op {
	case ir.OpGt:
		if c >= 0 {
			fl = dfNonNeg | dfPos | dfNotNegOne
		} else if c == -1 {
			fl = dfNonNeg | dfNotNegOne
		}
	case ir.OpGe:
		if c > 0 {
			fl = dfNonNeg | dfPos | dfNotNegOne
		} else if c == 0 {
			fl = dfNonNeg | dfNotNegOne
		}
	case ir.OpNe:
		if c == -1 {
			fl = dfNotNegOne
		}
	case ir.OpLt:
		if c <= -1 {
			fl = dfNotNegOne
		}
	case ir.OpLe:
		if c < -1 {
			fl = dfNotNegOne
		}
	}
	if fl != 0 {
		ds.branch[target] = append(ds.branch[target], divBranchFact{v: x, flags: fl})
	}
}

func (fc *fctx) divFlagsOf(b *ir.Block, v *ir.Value) divFlags {
	ds := fc.initDivSign()
	if ds == nil {
		return 0
	}
	fl := ds.base[v].flags
	if b != nil && ds.dom != nil {
		cur := b
		for steps := 0; cur != nil && steps < 16; steps++ {
			for _, bf := range ds.branch[cur] {
				if bf.v == v {
					fl |= bf.flags
				}
			}
			next := ds.dom.Idom(cur)
			if next == cur {
				break
			}
			cur = next
		}
	}
	return fl
}

func (fc *fctx) divSignNonNeg(b *ir.Block, v *ir.Value) bool {
	return fc.divFlagsOf(b, v)&dfNonNeg != 0
}

func (fc *fctx) divSignPos(b *ir.Block, v *ir.Value) bool {
	return fc.divFlagsOf(b, v)&dfPos != 0
}

func (fc *fctx) divSignNotNegOne(b *ir.Block, v *ir.Value) bool {
	return fc.divFlagsOf(b, v)&dfNotNegOne != 0
}

// Keep analysis import used even if refactored.
var _ = analysis.Loops
