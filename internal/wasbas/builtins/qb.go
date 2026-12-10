package builtins

import "aurago/internal/wasbas/types"

// LookupIn is Lookup for a file of one dialect: a QBOnly entry is invisible
// outside QB files (P4b-20).
func LookupIn(name string, qb bool) *Builtin {
	b := Lookup(name)
	if b != nil && b.QBOnly && !qb {
		return nil
	}
	return b
}

// qbBuiltins are the P4b entries (Phase 4) in table order: the small-integer
// conversions of both dialects (P4b-7).
func qbBuiltins() []*Builtin {
	convertible := []types.Type{tI, tL, tS, tD, tB}
	conv := func(name string, result types.Type, doc string) *Builtin {
		var out []Overload
		for _, t := range convertible {
			out = append(out, ov(BindIntrinsic, "cint", result, arg("x", t)))
		}
		b := fn(name, "math", doc, nil, out...)
		b.Phase = 4
		return b
	}
	return []*Builtin{
		conv("CByte", types.TByte, "Converts x to Byte (0 to 255), rounding half to even; out of range raises error 6."),
		conv("CSByte", types.TSByte, "Converts x to SByte (-128 to 127), rounding half to even; out of range raises error 6."),
		conv("CShort", types.TShort, "Converts x to Short (-32768 to 32767), rounding half to even; out of range raises error 6."),
		conv("CUShort", types.TUShort, "Converts x to UShort (0 to 65535), rounding half to even; out of range raises error 6."),
	}
}
