package lower

import (
	"strings"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// Fixed-length strings (STRING * n, CR-B7). A fixed string holds an ordinary
// string of exactly n units. Reading one is a no-op; every store converts the
// value to the destination's declared type, and that conversion pads or cuts.

// isStrKind reports String or FixedString.
func isStrKind(t types.Type) bool {
	k := t.Kind()
	return k == types.String || k == types.FixedString
}

// spaces is the default value of a STRING * n: n spaces.
func spaces(n int) string { return strings.Repeat(" ", n) }

// padFixed cuts s to n units or pads it with spaces (rt_str_fix).
func (fs *fnState) padFixed(s *ir.Value, n int) *ir.Value {
	return fs.rt("rt_str_fix", s, fs.i32(int64(n)))
}

// convertFixed converts to or from a fixed string and reports false when
// neither type is one.
func (fs *fnState) convertFixed(v *ir.Value, from, to types.Type) (*ir.Value, bool) {
	if ft, ok := to.(*types.FixedStringType); ok {
		if !isStrKind(from) {
			panic(internalf("cannot convert %s to %s", from, to))
		}
		return fs.padFixed(v, ft.N), true
	}
	if from.Kind() == types.FixedString {
		return fs.convert(v, types.TString, to), true
	}
	return nil, false
}
