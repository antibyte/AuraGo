package lower

import (
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

const (
	switchMinCases     = 4    // distinct constant values
	switchDenseMaxSpan = 256  // compact tables may be 25% dense (e.g. opcode dispatch)
	switchMaxSpan      = 1024 // max - min + 1
)

// i32Kind reports the types whose IR value is an i32 holding the integer itself.
func i32Kind(t types.Type) bool {
	if t == nil {
		return false
	}
	switch t.Kind() {
	case types.Integer, types.Byte, types.SByte, types.Short, types.UShort, types.Enum:
		return true
	}
	return false
}

// caseConst returns the constant integer of a Case operand.
func (fs *fnState) caseConst(e ast.Expr) (int64, bool) {
	c, ok := fs.l.info.Consts[e]
	if !ok || !i32Kind(c.Type) || c.I < math.MinInt32 || c.I > math.MaxInt32 {
		return 0, false
	}
	if to, ok := fs.l.info.Convert[e]; ok && to != nil && !i32Kind(to) {
		return 0, false
	}
	return c.I, true
}

// switchPlan is a jump table over the leading Cases that consist of constants only.
type switchPlan struct {
	min, span int64
	owner     []int // case index per value, -1 when no case matches
	cases     int   // the number of leading cases the table covers
}

// planSwitch builds the table for the leading Cases whose items are all constant values or small constant
// ranges. A value that several Cases name belongs to the first, as in the chain of compares. It returns nil when
// the table would be too small or too sparse.
func (fs *fnState) planSwitch(s *ast.SelectStmt, st types.Type) *switchPlan {
	if !i32Kind(st) {
		return nil
	}
	first := map[int64]int{}
	n := 0
scan:
	for ci, cl := range s.Cases {
		if cl.Else {
			break
		}
		var vals []int64
		for _, it := range cl.Items {
			switch it.Kind {
			case ast.CaseRange:
				lo, ok1 := fs.caseConst(it.X)
				hi, ok2 := fs.caseConst(it.Y)
				if !ok1 || !ok2 || hi-lo+1 > switchMaxSpan {
					break scan
				}
				for v := lo; v <= hi; v++ {
					vals = append(vals, v)
				}
			case ast.CaseIs:
				break scan
			default:
				v, ok := fs.caseConst(it.X)
				if !ok {
					break scan
				}
				vals = append(vals, v)
			}
		}
		for _, v := range vals {
			if _, dup := first[v]; !dup {
				first[v] = ci
			}
		}
		n = ci + 1
	}
	if len(first) < switchMinCases {
		return nil
	}
	lo, hi := int64(math.MaxInt64), int64(math.MinInt64)
	for v := range first {
		lo, hi = min(lo, v), max(hi, v)
	}
	span := hi - lo + 1
	maxRatio := int64(2) // >= 50% density for large tables
	if span <= switchDenseMaxSpan {
		maxRatio = 4 // >= 25% density for compact (<= 256-entry) tables such as opcode dispatch
	}
	if span > switchMaxSpan || int64(len(first))*maxRatio < span {
		return nil
	}
	p := &switchPlan{min: lo, span: span, owner: make([]int, span), cases: n}
	for i := range p.owner {
		p.owner[i] = -1
	}
	used := make([]bool, n)
	for v, ci := range first {
		p.owner[v-lo] = ci
		used[ci] = true
	}
	// A Case that no value reaches would be a block without predecessors; keep the chain for it.
	for _, u := range used {
		if !u {
			return nil
		}
	}
	return p
}

// switchStmt ends the current block with a jump table and lowers the covered Cases. It returns the Cases that
// remain; the caller continues with them in the default block, which is current again on return.
//
// The index is subj - min, wrapping in i32. Br_table and the interpreter send every index outside 0..span-1 to
// the default, so a wrapped difference must not land inside the table: subj - min is j + 2^32 or j - 2^32 only
// when subj = min + j (+/-) 2^32, which needs min + j > MaxInt32 or < MinInt32, and min + j <= max <= MaxInt32
// and >= min >= MinInt32 for every j in the table.
func (fs *fnState) switchStmt(s *ast.SelectStmt, p *switchPlan, subj *ir.Value, id int, done *ir.Block) []*ast.CaseClause {
	bodies := make([]*ir.Block, p.cases)
	for i := range bodies {
		bodies[i] = fs.f.NewBlock()
	}
	deflt := fs.f.NewBlock()
	edges := make([]ir.Edge, p.span)
	for i, ci := range p.owner {
		edges[i] = ir.Edge{To: deflt}
		if ci >= 0 {
			edges[i] = ir.Edge{To: bodies[ci]}
		}
	}
	idx := subj
	if p.min != 0 {
		idx = fs.v(ir.OpSub, ir.I32, subj, fs.i32(p.min))
	}
	fs.cur().SetSwitch(idx, edges, ir.Edge{To: deflt})
	fs.b = nil
	for i := 0; i < p.cases; i++ {
		fs.sid = id
		fs.start(bodies[i])
		fs.stmts(s.Cases[i].Body)
		fs.jump(done)
	}
	fs.sid = id
	fs.start(deflt)
	return s.Cases[p.cases:]
}
