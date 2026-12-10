package ir

import (
	"fmt"
	"math"
)

// Op is an IR operation. The order and the mnemonics are frozen by Part 0 §4.8.
type Op uint16

const (
	OpInvalid Op = iota
	OpParam
	OpConstI32
	OpConstI64
	OpConstF32
	OpConstF64
	OpConstStr
	OpConstNull
	OpCopy
	OpAdd
	OpSub
	OpMul
	OpNeg
	OpDivF
	OpDivS
	OpRemS
	OpAnd
	OpOr
	OpXor
	OpNot
	OpShl
	OpShrS
	OpShrU
	OpRotl
	OpAbsF
	OpFloor
	OpTrunc
	OpSqrt
	OpEq
	OpNe
	OpLt
	OpLe
	OpGt
	OpGe
	OpLtU
	OpLeU
	OpGtU
	OpGeU
	OpSelect
	OpExtendS
	OpExtendU
	OpWrap
	OpI2F
	OpF2F
	OpF2I
	OpBits
	OpCheckBounds
	OpCheckNull
	OpCheckDivZero
	OpCheckOverflow
	OpCheckF2I
	OpCheckNarrow
	OpRaise
	OpStmtMark
	OpGlobalGet
	OpGlobalSet
	OpCall
	OpCallHost
	OpExtract
	OpStructNew
	OpStructGet
	OpStructSet
	OpDataNew
	OpDataLen
	OpDataGet
	OpDataSet
	OpDataCopy
	OpDataFill
	OpModeCheck
	OpModeSet
	OpFuelDec
	OpSaveFrame
	OpLoadFrame
	OpRefCast
	OpRefEq
	OpTestBounds
	OpTestNull
	OpTestDivZero
	OpTestOverflow
	OpTestF2I
	OpTestNarrow
)

// opNames is indexed by Op. OpCheckOverflow and OpCheckF2I get their
// ".<kind>" suffix from the printer, which knows AuxInt.
var opNames = [...]string{
	"invalid",
	"param",
	"const.i32",
	"const.i64",
	"const.f32",
	"const.f64",
	"const.str",
	"const.null",
	"copy",
	"add",
	"sub",
	"mul",
	"neg",
	"div.f",
	"div.s",
	"rem.s",
	"and",
	"or",
	"xor",
	"not",
	"shl",
	"shr.s",
	"shr.u",
	"rotl",
	"abs",
	"floor",
	"trunc",
	"sqrt",
	"eq",
	"ne",
	"lt",
	"le",
	"gt",
	"ge",
	"lt.u",
	"le.u",
	"gt.u",
	"ge.u",
	"select",
	"extend.s",
	"extend.u",
	"wrap",
	"i2f",
	"f2f",
	"f2i",
	"bits",
	"check.bounds",
	"check.null",
	"check.divzero",
	"check.overflow",
	"check.f2i",
	"check.narrow",
	"raise",
	"stmt",
	"global.get",
	"global.set",
	"call",
	"call.host",
	"extract",
	"struct.new",
	"struct.get",
	"struct.set",
	"data.new",
	"data.len",
	"data.get",
	"data.set",
	"data.copy",
	"data.fill",
	"mode.check",
	"mode.set",
	"fuel.dec",
	"frame.save",
	"frame.load",
	"ref.cast",
	"ref.eq",
	"test.bounds",
	"test.null",
	"test.divzero",
	"test.overflow",
	"test.f2i",
	"test.narrow",
}

// String returns the mnemonic.
func (o Op) String() string {
	if int(o) < len(opNames) {
		return opNames[o]
	}
	return fmt.Sprintf("op(%d)", uint16(o))
}

// ArithKind is the AuxInt of OpCheckOverflow.
type ArithKind int64

const (
	ArithAdd  ArithKind = 1
	ArithSub  ArithKind = 2
	ArithMul  ArithKind = 3
	ArithNeg  ArithKind = 4
	ArithDivS ArithKind = 5
	ArithAbs  ArithKind = 6
)

// String returns "add", "sub", "mul", "neg", "divs" or "abs".
func (k ArithKind) String() string {
	switch k {
	case ArithAdd:
		return "add"
	case ArithSub:
		return "sub"
	case ArithMul:
		return "mul"
	case ArithNeg:
		return "neg"
	case ArithDivS:
		return "divs"
	case ArithAbs:
		return "abs"
	}
	return fmt.Sprintf("arith(%d)", int64(k))
}

// NarrowKind is the AuxInt of OpCheckNarrow and OpTestNarrow (P4b section 7.1).
// NarrowI32 checks an I64 operand against the int32 range; the small kinds check
// an I32 operand against their own range. The check yields no value: the
// operand itself is the narrowed value (kind 0 is still followed by OpWrap).
type NarrowKind int64

const (
	NarrowI32 NarrowKind = 0
	NarrowS8  NarrowKind = 1
	NarrowU8  NarrowKind = 2
	NarrowS16 NarrowKind = 3
	NarrowU16 NarrowKind = 4
)

// String returns the printer suffix: "" for NarrowI32, else "s8", "u8", "s16"
// or "u16".
func (k NarrowKind) String() string {
	switch k {
	case NarrowI32:
		return ""
	case NarrowS8:
		return "s8"
	case NarrowU8:
		return "u8"
	case NarrowS16:
		return "s16"
	case NarrowU16:
		return "u16"
	}
	return fmt.Sprintf("narrow(%d)", int64(k))
}

// Valid reports whether k is one of the five kinds.
func (k NarrowKind) Valid() bool { return k >= NarrowI32 && k <= NarrowU16 }

// Operand is the operand type of the check: I64 for NarrowI32, I32 otherwise.
func (k NarrowKind) Operand() Type {
	if k == NarrowI32 {
		return I64
	}
	return I32
}

// Range returns the inclusive bounds of the kind. An invalid kind gives the
// int32 range; the verifier rejects it anyway.
func (k NarrowKind) Range() (lo, hi int64) {
	switch k {
	case NarrowS8:
		return -128, 127
	case NarrowU8:
		return 0, 255
	case NarrowS16:
		return -32768, 32767
	case NarrowU16:
		return 0, 65535
	}
	return math.MinInt32, math.MaxInt32
}

// Values of $wb_mode (AuxInt of OpModeCheck/OpModeSet).
const (
	ModeRun       = 0
	ModeUnwinding = 1
	ModeRewinding = 2
)

// TestOf returns the test op of check op o (OpTestBounds for OpCheckBounds, and so on). A test
// op takes the check's operands without the stmt id and yields 1 exactly when the check would
// raise (Part 0 P4a §8.1).
func TestOf(o Op) (Op, bool) {
	if o >= OpCheckBounds && o <= OpCheckNarrow {
		return OpTestBounds + (o - OpCheckBounds), true
	}
	return OpInvalid, false
}

// CheckOf returns the check op of test op o; it is the inverse of TestOf.
func CheckOf(o Op) (Op, bool) {
	if o >= OpTestBounds && o <= OpTestNarrow {
		return OpCheckBounds + (o - OpTestBounds), true
	}
	return OpInvalid, false
}

// isL2Op reports the ops allowed only in resumable L2 functions.
func isL2Op(o Op) bool {
	switch o {
	case OpModeCheck, OpModeSet, OpFuelDec, OpSaveFrame, OpLoadFrame:
		return true
	}
	return false
}
