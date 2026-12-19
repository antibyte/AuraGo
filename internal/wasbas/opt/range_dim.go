package opt

import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// rangeIsDim reports a call of $rt_arr_dim(lb, ub, stmt) in a program where its failure is fatal. In a
// catchable program the handler path is dominated by the call and sees an unspecified result.
func (s *rangeState) rangeIsDim(v *ir.Value) bool {
	return v.Op == ir.OpCall && v.Func != nil && v.Func.Kind == ir.FuncRtlib && v.Func.Name == "$rt_arr_dim" &&
		len(v.Args) >= 2 && !s.catchable
}

// dimLin is the form of a successful $rt_arr_dim: the rtlib computes ub - lb + 1 in 64 bits and returns
// it only when it lies in [0, MaxLen], so the result equals ub - lb + 1 over the integers. The form
// is congruent to the result mod 2^32 like every other form, and form() uses it only if it fits.
func (s *rangeState) dimLin(v *ir.Value, depth int) *rangeLin {
	d := rangeSum(s.linAt(v.Args[1], depth+1), 1, s.linAt(v.Args[0], depth+1), -1)
	if d == nil {
		return nil
	}
	d.k++
	return d
}

// refineDim applies what a returned $rt_arr_dim(lb, ub) proves: ub - lb + 1 in [0, MaxLen], so ub lies in
// [lb.lo - 1, lb.hi + MaxLen - 1]. When ub is n + k for one atom n, then n = ub - k whenever that
// interval stays inside the type (otherwise a wrapped n would not be excluded), so n narrows too.
func (s *rangeState) refineDim(v *ir.Value) {
	lb, ub := v.Args[0], v.Args[1]
	li, ok := s.iv(lb)
	if !ok {
		return
	}
	lo, hi := li.lo-1, li.hi+rtlib.MaxLen-1
	if ui, ok := s.iv(ub); ok {
		s.refine(ub, rangeIv{max(ui.lo, lo), min(ui.hi, hi)})
	}
	l := s.lin(ub)
	if len(l.terms) != 1 || l.terms[0].c != 1 {
		return
	}
	n := l.terms[0].v
	if n.Type.Kind != ir.KI32 || n == ub {
		return
	}
	nlo, nhi := lo-l.k, hi-l.k
	if nlo < math.MinInt32 || nhi > math.MaxInt32 {
		return
	}
	if ni, ok := s.iv(n); ok {
		s.refine(n, rangeIv{max(ni.lo, nlo), min(ni.hi, nhi)})
	}
}
