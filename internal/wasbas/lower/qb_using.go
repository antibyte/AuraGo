package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// The value kinds that __QbUsingErr compares with the kind of the next field.
const (
	usingNumber = 1
	usingString = 2
)

// printUsing lowers PRINT USING (Part 0 §4.6 and §9, CR-E1). The qb prelude
// formats: u = __QbUsingStart(format); for each value, __QbUsingErr(u, kind)
// finds the next field and returns the error the value raises (5: no field or
// more than 24 positions, 13: a string for a numeric field or a number for a
// string field), which is raised here so that it reports the user's
// statement; then __QbUsingNum or __QbUsingStr returns the literal text
// before the field and the field. __QbUsingEnd returns the literal text up to
// the next field. ';' and ',' only separate the values, and a trailing one
// suppresses the newline. Every piece goes to out: printStr on the console
// (P4b §7.2), wb_io.write for PRINT # USING (P4c J2).
func (fs *fnState) printUsing(s *ast.PrintStmt, out func(*ir.Value)) {
	fv, ft := fs.exprT(s.Using)
	u := fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStart"), fs.convert(fv, ft, types.TString))
	newline := true
	for _, item := range s.Items {
		v, t := fs.exprT(item.Value)
		kind := int64(usingNumber)
		if isStrKind(t) {
			kind = usingString
		}
		fs.raiseIfNonZero(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingErr"), u, fs.i32(kind)))
		if kind == usingString {
			out(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStr"), u, fs.convert(v, t, types.TString)))
		} else {
			out(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingNum"), u, fs.convert(v, t, types.TDouble)))
		}
		newline = item.Sep == 0
	}
	out(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingEnd"), u))
	if newline {
		out(fs.strConst("\n"))
	}
}
