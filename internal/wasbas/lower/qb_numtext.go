package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// qbNumText is the text of a number that a QB PRINT or WRITE item shows,
// without the sign space and without the trailing space (CR-C8). A Single or
// Double goes through the qb prelude's __QbNum: QBasic's number text with 7
// (Single) or 16 (Double) significant digits, no 0 before the point and the
// E or D form (CR-E3). Whole-number kinds keep their decimal text.
func (fs *fnState) qbNumText(v *ir.Value, t types.Type) *ir.Value {
	var digits int64
	switch t.Kind() {
	case types.Single:
		digits = 7
	case types.Double:
		digits = 16
	default:
		return fs.toStr(v, t)
	}
	x := fs.convert(v, t, types.TDouble)
	return fs.callFunc(fs.l.preludeFunc("qb", "__QbNum"), x, fs.i32(digits))
}
