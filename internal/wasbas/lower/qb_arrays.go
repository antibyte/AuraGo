package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// initialValue is the start value of a global or static (mainPrologue): an
// implicit QB array is allocated with bounds Base..10 (P4b-6), anything else
// is zero.
func (fs *fnState) initialValue(s *sema.Symbol) *ir.Value {
	if at, ok := s.Type.(*types.ArrayType); ok && s.Implicit {
		return fs.implicitArray(at, s.Base)
	}
	return fs.zero(s.Type)
}

// implicitArray allocates an array of t with bounds base..10 in every
// dimension. From rank 7 on that would exceed rtlib.MaxLen elements.
func (fs *fnState) implicitArray(t *types.ArrayType, base int) *ir.Value {
	n := int64(11 - base)
	total := int64(1)
	var lbs, lens []*ir.Value
	for d := 0; d < t.Rank; d++ {
		lbs = append(lbs, fs.i32(int64(base)))
		lens = append(lens, fs.i32(n))
		total *= n
	}
	if total > rtlib.MaxLen {
		// Out of memory (7), as an oversized explicit DIM raises it.
		bad, ok := fs.f.NewBlock(), fs.f.NewBlock()
		fs.cur().SetIf(fs.i32(1), ir.Edge{To: bad}, ir.Edge{To: ok})
		fs.seal(bad)
		fs.seal(ok)
		fs.b = bad
		fs.raise(fs.i32(7))
		fs.b = ok
		total = 1
	}
	return fs.arrayObj(t, fs.newData(t, fs.i32(total)), lbs, lens)
}

// qbPrologue allocates the implicit local arrays of a procedure on entry. Only
// QB symbols are Implicit; globals and statics are allocated by mainPrologue.
func (fs *fnState) qbPrologue() {
	for _, s := range fs.proc.Locals {
		if at, ok := s.Type.(*types.ArrayType); ok && s.Implicit {
			fs.store(s, fs.implicitArray(at, s.Base))
		}
	}
}

// staticArray lowers a QB DIM with bounds of a static array (SUB ... STATIC).
// It allocates only while the array is still empty, so the elements survive
// later calls.
func (fs *fnState) staticArray(sym *sema.Symbol, dv *ast.DimVar) {
	t := arrayOf(sym)
	h, dh := fs.arrHeap(t)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, fs.sget(h, fs.load(sym), 0))
	alloc, done := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, n, fs.i32(0)), alloc, done)
	fs.start(alloc)
	fs.dimArray(sym, dv)
	fs.jump(done)
	fs.start(done)
}
