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
// conversions of both dialects (P4b-7) and the QB-only Erl (CR-B16).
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
	// Point goes before Erl, which reference_test pins as the last builtin (CR-F9).
	point := fn("Point", "graphics", "Returns the palette index of the pixel at x, y on the QB screen, or -1 outside it.", nil,
		ov(BindPrelude, "qbscreen.__QbPoint", tI, arg("x", tS), arg("y", tS)))
	point.Phase = 4
	point.QBOnly = true
	erl := special("Erl", "control", "Returns the number of the last numbered line at or before the statement that raised the error, or 0.", nil)
	erl.Phase = 4
	erl.QBOnly = true
	return []*Builtin{
		conv("CByte", types.TByte, "Converts x to Byte (0 to 255), rounding half to even; out of range raises error 6."),
		conv("CSByte", types.TSByte, "Converts x to SByte (-128 to 127), rounding half to even; out of range raises error 6."),
		conv("CShort", types.TShort, "Converts x to Short (-32768 to 32767), rounding half to even; out of range raises error 6."),
		conv("CUShort", types.TUShort, "Converts x to UShort (0 to 65535), rounding half to even; out of range raises error 6."),
		point,
		storageFn("Eof", "Returns -1 when the INPUT file n is at its end, else 0.", true, withStmt(ov(BindHost, "wb_io.eof", tI, arg("n", tI)))),
		storageFn("Lof", "Returns the length of the open file n in UTF-16 units.", true, withStmt(ov(BindHost, "wb_io.lof", tI, arg("n", tI)))),
		storageFn("FreeFile", "Returns the lowest file number from 1 to 255 that is not open.", true, withStmt(ov(BindHost, "wb_io.freefile", tI))),
		storageFn("SaveData", "Stores the text value under key (1 to 64 characters) in the program's store.", false, withStmt(ov(BindHost, "wb_io.save_data", tV, arg("key", tStr), arg("value", tStr)))),
		storageFn("LoadData", "Returns the text stored under key, or an empty String when there is none.", false, ov(BindHost, "wb_io.load_data", tStr, arg("key", tStr))),
		storageFn("DeleteData", "Removes key and its text from the program's store; a missing key is no error.", false, withStmt(ov(BindHost, "wb_io.delete_data", tV, arg("key", tStr)))),
		erl,
	}
}

// attachQBLists gives existing entries the overload lists that QB files use
// instead of Overloads (B.2, CR-B1):
//   - QB integer results for CInt and CLng;
//   - a Single overload ahead of the Double one for the float functions;
//   - the QBasic generator for Rnd and Randomize (P4b-19);
//   - CP437 for Chr and Asc;
//   - the qb prelude procedures for String, Input, Sleep, Cls, Locate and
//     Color (P4b-18), and for Str (QBasic's sign space, P4b E2).
//
// collect calls it once, after every entry exists.
func attachQBLists(all []*Builtin) {
	byName := make(map[string]*Builtin, len(all))
	for _, b := range all {
		byName[b.Name] = b
	}
	convertible := []types.Type{tI, tL, tS, tD, tB}
	conv := func(result types.Type) []Overload {
		out := make([]Overload, 0, len(convertible))
		for _, t := range convertible {
			out = append(out, ov(BindIntrinsic, "cint", result, arg("x", t)))
		}
		return out
	}
	byName["CInt"].QB = conv(types.TShort)
	byName["CLng"].QB = conv(tI) // QB LONG is 32 bits (CR-B12)
	for _, name := range []string{"Sqr", "Sin", "Cos", "Tan", "Atn", "Exp", "Log"} {
		b := byName[name]
		single := b.Overloads[0]
		single.Params = []Param{arg("x", tS)}
		single.Result = tS
		b.QB = []Overload{single, b.Overloads[0]}
	}
	byName["Rnd"].QB = []Overload{ov(BindRtlib, "rt_qbrnd", tS), ov(BindRtlib, "rt_qbrnd_arg", tS, arg("x", tD))}
	byName["Randomize"].QB = []Overload{ov(BindRtlib, "rt_qbrnd_timer", tV), ov(BindRtlib, "rt_qbrnd_seed", tV, arg("seed", tD))}
	byName["Chr"].QB = []Overload{withStmt(ov(BindRtlib, "rt_qb_chr", tStr, arg("code", tI)))}
	byName["Asc"].QB = []Overload{withStmt(ov(BindRtlib, "rt_qb_asc", tI, arg("s", tStr)))}
	byName["Str"].QB = []Overload{
		ov(BindPrelude, "qb.__QbStrI", tStr, arg("x", tI)),
		ov(BindPrelude, "qb.__QbStrL", tStr, arg("x", tL)),
		ov(BindPrelude, "qb.__QbStrS", tStr, arg("x", tS)),
		ov(BindPrelude, "qb.__QbStrD", tStr, arg("x", tD)),
		ov(BindPrelude, "qb.__QbStrB", tStr, arg("x", tB)),
	}
	byName["String"].QB = []Overload{
		ov(BindPrelude, "qb.__QbString", tStr, arg("count", tI), arg("code", tI)),
		ov(BindPrelude, "qb.__QbStringS", tStr, arg("count", tI), arg("s", tStr)),
	}
	byName["Input"].QB = []Overload{ov(BindPrelude, "qb.__QbInputChars", tStr, arg("count", tI))}
	byName["Sleep"].QB = []Overload{ov(BindPrelude, "qb.__QbSleep", tV, optArg("seconds", tI, 0))}
	byName["Cls"].QB = []Overload{ov(BindPrelude, "qb.__QbCls", tV, optArg("mode", tI, -1))}
	byName["Locate"].QB = []Overload{ov(BindPrelude, "qb.__QbLocate", tV,
		optArg("row", tI, 0), optArg("col", tI, 0), optArg("cursor", tI, 0), optArg("start", tI, 0), optArg("stop", tI, 0))}
	byName["Color"].QB = []Overload{ov(BindPrelude, "qb.__QbColor", tV, optArg("fore", tI, -1), optArg("back", tI, -1))}
}
