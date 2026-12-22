package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// foldShift follows the Wasm shift count masking rules for 32- and 64-bit values.
func (c *checker) foldShift(e *ast.BinaryExpr, t types.Type) {
	x, okX := c.info.Consts[e.X]
	y, okY := c.info.Consts[e.Y]
	if !okX || !okY || t == nil {
		return
	}
	x, ex := types.Convert(x, t)
	y, ey := types.Convert(y, t)
	if ex != nil || ey != nil {
		return
	}
	mask := uint64(31)
	if t.Kind() == types.Long {
		mask = 63
	}
	n := uint64(y.I) & mask
	v := x.I
	if e.Op == ast.BinShl {
		v <<= n
	} else if t.Kind() == types.Long {
		v >>= n
	} else {
		v = int64(int32(v) >> n)
	}
	c.info.Consts[e] = types.NewInt(t, v)
}
