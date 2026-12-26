package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// strChar turns t = Mid$(w, k, 1) into the code unit of that character when every use of t only
// compares it with a constant of at most one character or with another such value, or takes its
// length. The allocation, the length test and the compare loop go away.
//
// $rt_str_mid3(w, k, 1, st) becomes $rt_str_code_or(w, k, st) in place: it raises the same error
// 5 at st for k < 1, and returns -1 where Mid$ gives "" (k > Len(w)). The empty string is -1 on
// the constant side as well, so every ordering stays right. Uses:
//
//	$rt_str_eq(a, b)   becomes eq(code a, code b)
//	$rt_str_cmp(a, b)  its users op(r, 0) become op(code a, code b)
//	data.len t         becomes ge(code, 0)
//
// Any other use (a block argument, a call, a store, Asc) leaves t alone; sbCodeAt takes Asc.
// Catchable programs are skipped, see sbCatchable.
func strChar(pc *passCtx, f *ir.Func) bool {
	if sbCatchable(pc.m) {
		return false
	}
	var cand map[*ir.Value]bool
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if sbIsCall(v, "$rt_str_mid3", 4) && v.Args[2].Op == ir.OpConstI32 && v.Args[2].AuxInt == 1 {
				if cand == nil {
					cand = map[*ir.Value]bool{}
				}
				cand[v] = true
			}
		}
	}
	if cand == nil {
		return false
	}
	u := analysis.NewUseTable(f)
	s := &strCharState{m: pc.m, u: u, cand: cand}
	for again := true; again; {
		again = false
		for c := range cand {
			if cand[c] && !s.usesOK(c) {
				cand[c] = false
				again = true
			}
		}
	}
	var live []*ir.Value
	for _, b := range f.Blocks { // block order keeps the rewrite deterministic
		for _, v := range b.Values {
			if cand[v] {
				live = append(live, v)
			}
		}
	}
	if len(live) == 0 {
		return false
	}
	codeOr := rtlib.Require(pc.m, "rt_str_code_or")
	done := map[*ir.Value]bool{}
	for _, c := range live {
		for _, x := range u.Of(c) {
			if y := x.User; !done[y] {
				done[y] = true
				s.rewrite(y)
			}
		}
	}
	for _, c := range live {
		c.Func, c.Args, c.Type = codeOr, []*ir.Value{c.Args[0], c.Args[1], c.Args[3]}, ir.I32
	}
	return true
}

type strCharState struct {
	m    *ir.Module
	u    *analysis.UseTable
	cand map[*ir.Value]bool
}

// small reports whether v is a constant string of at most one unit.
func (s *strCharState) small(v *ir.Value) bool {
	return v.Op == ir.OpConstStr && len(s.m.Strings[v.AuxInt]) <= 1
}

// ok reports whether v can be replaced by a code: a live candidate or a small constant.
func (s *strCharState) ok(v *ir.Value) bool { return s.cand[v] || s.small(v) }

// usesOK checks every use of candidate c.
func (s *strCharState) usesOK(c *ir.Value) bool {
	for _, x := range s.u.Of(c) {
		y := x.User
		if x.Kind != analysis.UseArg {
			return false
		}
		switch {
		case y.Op == ir.OpDataLen && len(y.Args) == 1:
		case sbIsCall(y, "$rt_str_eq", 2):
			if !s.ok(y.Args[0]) || !s.ok(y.Args[1]) {
				return false
			}
		case sbIsCall(y, "$rt_str_cmp", 2):
			if !s.ok(y.Args[0]) || !s.ok(y.Args[1]) || !s.cmpUsesOK(y) {
				return false
			}
		default:
			return false
		}
	}
	return true
}

// cmpUsesOK requires that every use of the compare result r is op(r, 0) with a comparison op.
func (s *strCharState) cmpUsesOK(r *ir.Value) bool {
	for _, x := range s.u.Of(r) {
		y := x.User
		if x.Kind != analysis.UseArg || x.Index != 0 || len(y.Args) != 2 || y.Args[1].Op != ir.OpConstI32 || y.Args[1].AuxInt != 0 {
			return false
		}
		switch y.Op {
		case ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
		default:
			return false
		}
	}
	return true
}

// constAt inserts the i32 constant n in front of x.
func constAt(x *ir.Value, n int64) *ir.Value {
	b := x.Block
	for i, v := range b.Values {
		if v == x {
			c := b.InsertValue(i, ir.OpConstI32, ir.I32)
			c.AuxInt = n
			return c
		}
	}
	panic("strchar: value not in its block")
}

// code is the operand of a rewritten compare: the candidate itself, or the constant's code.
func (s *strCharState) code(x, v *ir.Value) *ir.Value {
	if s.cand[v] {
		return v
	}
	if str := s.m.Strings[v.AuxInt]; len(str) == 1 {
		return constAt(x, int64(str[0]))
	}
	return constAt(x, -1)
}

// rewrite replaces the use y of a candidate; the candidates themselves change afterwards.
func (s *strCharState) rewrite(y *ir.Value) {
	switch {
	case y.Op == ir.OpDataLen:
		zero := constAt(y, 0)
		y.Op, y.Heap, y.Args = ir.OpGe, nil, []*ir.Value{y.Args[0], zero}
	case sbIsCall(y, "$rt_str_eq", 2):
		a, b := s.code(y, y.Args[0]), s.code(y, y.Args[1])
		y.Op, y.Func, y.Args = ir.OpEq, nil, []*ir.Value{a, b}
	default: // $rt_str_cmp
		a, b := s.code(y, y.Args[0]), s.code(y, y.Args[1])
		for _, x := range s.u.Of(y) {
			x.User.Args = []*ir.Value{a, b}
		}
		filterValues(y.Block, func(v *ir.Value) bool { return v != y })
	}
}
