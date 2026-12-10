package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// qbNumText is the text of a number that a QB PRINT or WRITE item shows,
// without the sign space and without the trailing space (CR-C8). It is the
// only number-to-text step of QB output: P4b keeps the modern text, and Part
// E1 replaces this body with QBasic's number text.
func (fs *fnState) qbNumText(v *ir.Value, t types.Type) *ir.Value {
	return fs.toStr(v, t)
}
