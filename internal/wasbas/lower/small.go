package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// This file lowers the small integer kinds Byte, SByte, Short and UShort and the
// QB typing rules that reach lowering (P4b section 7.2). A small value lives in
// an i32 and always lies inside its range (SByte and Short sign-extended, Byte
// and UShort zero-extended), so comparisons, And/Or/Xor, \ and Mod need no
// fix-up. Add, Sub, Mul, Neg and \ are done in i32 and brought back with
// fitSmall; conversions into a small kind are always checked.

// qbAt reports whether n lies in a QB file (B.4: the dialect of a node).
func (l *lowerer) qbAt(n ast.Node) bool { return l.prog.QBFiles[n.Span().Start.File] }

// narrowKindOf is the IR narrow kind of a small type; types.NarrowKind uses the
// same numbers (B.1, P4b section 7.1).
func narrowKindOf(t types.Type) ir.NarrowKind { return ir.NarrowKind(types.NarrowKind(t)) }

// packOf is the packed storage of an array of t (P5b Part F, P5b-5): the narrow kind of Byte,
// SByte, Short and UShort, s8 for Boolean (only -1 and 0 are ever stored), and 0 (32-bit
// storage) for every other type or when packing is off. The store checks (convert, fitSmall,
// checkSmall) keep every stored value in range, so packing is lossless.
func (l *lowerer) packOf(t types.Type) ir.NarrowKind {
	if !l.packed {
		return ir.NarrowI32
	}
	if t.Kind() == types.Boolean {
		return ir.NarrowS8
	}
	return narrowKindOf(t)
}

// fitSmall brings the i32 result of small arithmetic back into t: checked mode
// raises error 6 outside the range, unchecked mode wraps.
func (fs *fnState) fitSmall(x *ir.Value, t types.Type) *ir.Value {
	if fs.l.checked {
		return fs.checkSmall(x, t)
	}
	return fs.wrapSmall(x, t)
}

// checkSmall raises error 6 unless x lies in the range of t, in either mode,
// and returns x: the check yields no value of its own.
func (fs *fnState) checkSmall(x *ir.Value, t types.Type) *ir.Value {
	fs.checkOp(ir.OpCheckNarrow, int64(narrowKindOf(t)), x)
	return x
}

// wrapSmall keeps the low bits of x as a value of t: masked for Byte and
// UShort, sign-extended for SByte and Short.
func (fs *fnState) wrapSmall(x *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Byte:
		return fs.v(ir.OpAnd, ir.I32, x, fs.i32(0xFF))
	case types.UShort:
		return fs.v(ir.OpAnd, ir.I32, x, fs.i32(0xFFFF))
	}
	n := int64(16)
	if t.Kind() == types.SByte {
		n = 24
	}
	sh := fs.i32(n)
	return fs.v(ir.OpShrS, ir.I32, fs.v(ir.OpShl, ir.I32, x, sh), sh)
}

// convertSmall converts to or from a small kind and reports false when neither
// type is small. A small value converts onward like an Integer. Widening
// between small kinds is a no-op; every other conversion into a small kind is
// checked (error 6) whatever Option Checked says, after the usual conversion
// to Integer (f2i rounds half to even).
func (fs *fnState) convertSmall(v *ir.Value, from, to types.Type) (*ir.Value, bool) {
	fromSmall, toSmall := types.IsSmallInt(from), types.IsSmallInt(to)
	switch {
	case toSmall && fromSmall && types.Widens(from, to):
		return v, true
	case toSmall && fromSmall:
		return fs.checkSmall(v, to), true
	case toSmall:
		return fs.checkSmall(fs.convert(v, from, types.TInteger), to), true
	case fromSmall:
		return fs.convert(v, types.TInteger, to), true
	}
	return nil, false
}

// intDivType is the type of \ and Mod: types.Promote of two integer kinds
// (CR-B14, so Short \ Short is Short), Long otherwise, as before P4b.
func intDivType(at, bt types.Type) types.Type {
	if types.IsInteger(at) && types.IsInteger(bt) {
		return types.Promote(at, bt)
	}
	return types.TLong
}

// binaryResult gives a binary expression of a QB file the type sema recorded
// where QB differs from the shared lowering (P4b-8): a comparison is a Short
// -1/0 (the same i32), and ^ is a Single. Modern files keep the lowered type.
func (fs *fnState) binaryResult(e *ast.BinaryExpr, v *ir.Value, t types.Type) (*ir.Value, types.Type) {
	want := fs.l.info.Types[e]
	if want == nil || types.Identical(want, t) || !fs.l.qbAt(e) {
		return v, t
	}
	switch {
	case t.Kind() == types.Boolean && want.Kind() == types.Short:
		return v, want
	case t.Kind() == types.Double && want.Kind() == types.Single:
		return fs.convert(v, t, want), want
	}
	return v, t
}

// baseOf is the lower bound of an array dimension written without one: the
// Symbol.Base of the array (OPTION BASE, P4b-12), or 0 for a class member.
func (fs *fnState) baseOf(id *ast.Ident) int64 {
	if fs.l.info.Members[id] != nil {
		return 0
	}
	return int64(fs.symOf(id).Base)
}
