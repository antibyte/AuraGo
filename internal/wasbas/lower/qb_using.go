package lower

import (
	"aurago/internal/wasbas/ast"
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
// suppresses the newline. All text goes out through printStr (P4b §7.2).
// PRINT # USING is J2's.
func (fs *fnState) printUsing(s *ast.PrintStmt) {
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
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
			fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStr"), u, fs.convert(v, t, types.TString)))
		} else {
			fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingNum"), u, fs.convert(v, t, types.TDouble)))
		}
		newline = item.Sep == 0
	}
	fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingEnd"), u))
	if newline {
		fs.printStr(s, fs.strConst("\n"))
	}
}
