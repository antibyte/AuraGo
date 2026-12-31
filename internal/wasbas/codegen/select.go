package codegen

import (
	"math"
	"math/bits"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// binOpcode returns the opcodes of a two-operand IR op per kind (i32, i64, f32, f64); 0 = invalid.
func binOpcode(op ir.Op) ([4]byte, bool) {
	switch op {
	case ir.OpAdd:
		return [4]byte{wasm.OpI32Add, wasm.OpI64Add, wasm.OpF32Add, wasm.OpF64Add}, true
	case ir.OpSub:
		return [4]byte{wasm.OpI32Sub, wasm.OpI64Sub, wasm.OpF32Sub, wasm.OpF64Sub}, true
	case ir.OpMul:
		return [4]byte{wasm.OpI32Mul, wasm.OpI64Mul, wasm.OpF32Mul, wasm.OpF64Mul}, true
	case ir.OpDivF:
		return [4]byte{0, 0, wasm.OpF32Div, wasm.OpF64Div}, true
	case ir.OpRemS:
		return [4]byte{wasm.OpI32RemS, wasm.OpI64RemS, 0, 0}, true
	case ir.OpAnd:
		return [4]byte{wasm.OpI32And, wasm.OpI64And, 0, 0}, true
	case ir.OpOr:
		return [4]byte{wasm.OpI32Or, wasm.OpI64Or, 0, 0}, true
	case ir.OpXor:
		return [4]byte{wasm.OpI32Xor, wasm.OpI64Xor, 0, 0}, true
	case ir.OpShl:
		return [4]byte{wasm.OpI32Shl, wasm.OpI64Shl, 0, 0}, true
	case ir.OpShrS:
		return [4]byte{wasm.OpI32ShrS, wasm.OpI64ShrS, 0, 0}, true
	case ir.OpShrU:
		return [4]byte{wasm.OpI32ShrU, wasm.OpI64ShrU, 0, 0}, true
	case ir.OpRotl:
		return [4]byte{wasm.OpI32Rotl, wasm.OpI64Rotl, 0, 0}, true
	case ir.OpEq:
		return [4]byte{wasm.OpI32Eq, wasm.OpI64Eq, wasm.OpF32Eq, wasm.OpF64Eq}, true
	case ir.OpNe:
		return [4]byte{wasm.OpI32Ne, wasm.OpI64Ne, wasm.OpF32Ne, wasm.OpF64Ne}, true
	case ir.OpLt:
		return [4]byte{wasm.OpI32LtS, wasm.OpI64LtS, wasm.OpF32Lt, wasm.OpF64Lt}, true
	case ir.OpLe:
		return [4]byte{wasm.OpI32LeS, wasm.OpI64LeS, wasm.OpF32Le, wasm.OpF64Le}, true
	case ir.OpGt:
		return [4]byte{wasm.OpI32GtS, wasm.OpI64GtS, wasm.OpF32Gt, wasm.OpF64Gt}, true
	case ir.OpGe:
		return [4]byte{wasm.OpI32GeS, wasm.OpI64GeS, wasm.OpF32Ge, wasm.OpF64Ge}, true
	case ir.OpLtU:
		return [4]byte{wasm.OpI32LtU, wasm.OpI64LtU, 0, 0}, true
	case ir.OpLeU:
		return [4]byte{wasm.OpI32LeU, wasm.OpI64LeU, 0, 0}, true
	case ir.OpGtU:
		return [4]byte{wasm.OpI32GtU, wasm.OpI64GtU, 0, 0}, true
	case ir.OpGeU:
		return [4]byte{wasm.OpI32GeU, wasm.OpI64GeU, 0, 0}, true
	}
	return [4]byte{}, false
}

// unOpcode returns the opcodes of a one-operand float op (f32, f64).
func unOpcode(op ir.Op) ([2]byte, bool) {
	switch op {
	case ir.OpAbsF:
		return [2]byte{wasm.OpF32Abs, wasm.OpF64Abs}, true
	case ir.OpFloor:
		return [2]byte{wasm.OpF32Floor, wasm.OpF64Floor}, true
	case ir.OpTrunc:
		return [2]byte{wasm.OpF32Trunc, wasm.OpF64Trunc}, true
	case ir.OpSqrt:
		return [2]byte{wasm.OpF32Sqrt, wasm.OpF64Sqrt}, true
	}
	return [2]byte{}, false
}

func (fc *fctx) args(v *ir.Value) {
	for i, x := range v.Args {
		// This path consumes each argument exactly once.
		if i == 0 {
			fc.consume(x)
			continue
		}
		fc.get(x)
	}
}

// iconst pushes an integer constant of kind k (0 = i32, 1 = i64).
func (fc *fctx) iconst(k int, x int64) {
	if k == 0 {
		fc.a.I32Const(int32(x))
		return
	}
	fc.a.I64Const(x)
}

func minInt(k int) int64 {
	if k == 0 {
		return math.MinInt32
	}
	return math.MinInt64
}

func eqOp(k int) byte {
	if k == 0 {
		return wasm.OpI32Eq
	}
	return wasm.OpI64Eq
}

func (fc *fctx) heapIdx(v *ir.Value) uint32 {
	h := v.Heap
	if h == nil && v.Type.Kind == ir.KRef {
		h = v.Type.Heap
	}
	i, ok := fc.g.typeIdx[h]
	if !ok {
		fc.fail("v%d (%s) has no heap type", v.ID, v.Op)
	}
	return i
}

// raiseIf consumes the i32 condition on the stack: if true, rt_error(num, stmt) and trap.
func (fc *fctx) raiseIf(num int32, stmt *ir.Value) {
	a := &fc.a
	a.If(wasm.BlockEmpty)
	a.I32Const(num)
	fc.get(stmt)
	a.Call(fc.g.rtError)
	a.Unreachable()
	a.End()
}

func (fc *fctx) pushNumber(v *ir.Value) {
	a := &fc.a
	switch v.Op {
	case ir.OpConstI32:
		a.I32Const(int32(v.AuxInt))
	case ir.OpConstI64:
		a.I64Const(v.AuxInt)
	case ir.OpConstF32:
		a.F32Const(float32(v.AuxF))
	case ir.OpConstF64:
		a.F64Const(v.AuxF)
	}
}

// value emits one IR value and stores its result.
func (fc *fctx) value(v *ir.Value) {
	if fc.emitOp(v) {
		fc.set(v)
	}
}

// emitTree emits a treeified pure value and leaves its result on the stack.
func (fc *fctx) emitTree(v *ir.Value) {
	fc.emitOp(v)
}

// emitOp emits the wasm instructions for v, reporting false on failure.
func (fc *fctx) emitOp(v *ir.Value) bool {
	a := &fc.a
	g := fc.g
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64:
		fc.pushNumber(v)
	case ir.OpConstStr:
		if v.AuxInt < 0 || int(v.AuxInt) >= len(g.m.Strings) {
			fc.fail("string #%d out of range", v.AuxInt)
			return false
		}
		fc.literal(v)
	case ir.OpConstNull:
		a.RefNull(wasm.HeapType(fc.heapIdx(v)))
	case ir.OpCopy:
		fc.consume(v.Args[0])
	case ir.OpNeg:
		k := kidx(v.Type)
		switch k {
		case 0, 1:
			fc.iconst(k, 0)
			fc.get(v.Args[0])
			ops, _ := binOpcode(ir.OpSub)
			a.Op(ops[k])
		case 2:
			fc.consume(v.Args[0])
			a.Op(wasm.OpF32Neg)
		default:
			fc.consume(v.Args[0])
			a.Op(wasm.OpF64Neg)
		}
	case ir.OpDivS:
		if !fc.constantDivMod(v) {
			fc.divS(v)
		}
	case ir.OpNot:
		k := kidx(v.Type)
		fc.consume(v.Args[0])
		fc.iconst(k, -1)
		ops, _ := binOpcode(ir.OpXor)
		a.Op(ops[k])
	case ir.OpSelect:
		fc.consume(v.Args[1])
		fc.get(v.Args[2])
		fc.get(v.Args[0])
		if v.Type.Kind == ir.KRef {
			a.SelectT(g.valType(v.Type))
		} else {
			a.Select()
		}
	case ir.OpExtendS:
		fc.consume(v.Args[0])
		a.Op(wasm.OpI64ExtendI32S)
	case ir.OpExtendU:
		fc.consume(v.Args[0])
		a.Op(wasm.OpI64ExtendI32U)
	case ir.OpWrap:
		fc.consume(v.Args[0])
		a.Op(wasm.OpI32WrapI64)
	case ir.OpI2F, ir.OpF2F, ir.OpF2I, ir.OpBits:
		fc.consume(v.Args[0])
		fc.convert(v.Op, kidx(v.Args[0].Type), kidx(v.Type))
	case ir.OpCheckBounds:
		fc.consume(v.Args[0])
		fc.get(v.Args[1])
		a.Op(wasm.OpI32GeU)
		fc.raiseIf(9, v.Args[2])
	case ir.OpCheckNull:
		fc.consume(v.Args[0])
		a.RefIsNull()
		fc.raiseIf(91, v.Args[1])
	case ir.OpCheckDivZero:
		fc.consume(v.Args[0])
		if kidx(v.Args[0].Type) == 0 {
			a.Op(wasm.OpI32Eqz)
		} else {
			a.Op(wasm.OpI64Eqz)
		}
		fc.raiseIf(11, v.Args[1])
	case ir.OpCheckOverflow:
		fc.checkOverflow(v)
	case ir.OpCheckF2I:
		fc.checkF2I(v)
	case ir.OpCheckNarrow:
		fc.narrowCond(v)
		fc.raiseIf(6, v.Args[1])
	case ir.OpRefCast:
		fc.refCast(v)
	case ir.OpRefEq:
		fc.args(v)
		a.RefEq()
	case ir.OpTestBounds, ir.OpTestNull, ir.OpTestDivZero, ir.OpTestOverflow, ir.OpTestF2I, ir.OpTestNarrow:
		fc.testCond(v)
	case ir.OpRaise:
		fc.args(v)
		a.Call(g.rtError)
	case ir.OpStmtMark:
		fc.setEnd = 0
		fc.marks = append(fc.marks, [2]int{a.Len(), int(v.AuxInt)})
	case ir.OpGlobalGet:
		a.GlobalGet(uint32(v.Global.Index))
	case ir.OpGlobalSet:
		fc.consume(v.Args[0])
		a.GlobalSet(uint32(v.Global.Index))
	case ir.OpCall:
		fc.fuelStore()
		fc.args(v)
		a.Call(g.funcBase + uint32(v.Func.Index))
		fc.fuelLoad()
	case ir.OpCallHost:
		fc.fuelStore()
		fc.callHost(v)
		fc.fuelLoad()
	case ir.OpExtract:
		ls := fc.tuple[v.Args[0]]
		if int(v.AuxInt) >= len(ls) {
			fc.fail("extract of v%d without tuple locals", v.Args[0].ID)
			return false
		}
		a.LocalGet(ls[v.AuxInt])
	case ir.OpStructNew:
		fc.args(v)
		a.StructNew(fc.heapIdx(v))
	case ir.OpStructGet:
		fc.consume(v.Args[0])
		a.StructGet(fc.heapIdx(v), uint32(v.AuxInt))
	case ir.OpStructSet:
		fc.args(v)
		a.StructSet(fc.heapIdx(v), uint32(v.AuxInt))
	case ir.OpDataNew:
		fc.consume(v.Args[1])
		fc.get(v.Args[0])
		a.ArrayNew(fc.heapIdx(v))
	case ir.OpDataLen:
		fc.consume(v.Args[0])
		a.ArrayLen()
	case ir.OpDataGet:
		fc.args(v)
		switch packed, signed := packedRead(v.Heap); {
		case signed:
			a.ArrayGetS(fc.heapIdx(v))
		case packed:
			a.ArrayGetU(fc.heapIdx(v))
		default:
			a.ArrayGet(fc.heapIdx(v))
		}
	case ir.OpDataSet:
		fc.args(v)
		a.ArraySet(fc.heapIdx(v))
	case ir.OpDataCopy:
		fc.args(v)
		h := fc.heapIdx(v)
		a.ArrayCopy(h, h)
	case ir.OpDataFill:
		fc.args(v)
		a.ArrayFill(fc.heapIdx(v))
	case ir.OpModeCheck:
		a.GlobalGet(g.gMode)
		a.I32Const(int32(v.AuxInt))
		a.Op(wasm.OpI32Eq)
	case ir.OpModeSet:
		a.I32Const(int32(v.AuxInt))
		a.GlobalSet(g.gMode)
	case ir.OpFuelDec:
		// The fuel local caches $wb_fuel (P5 Part 0 §6.1); newFctx allocates it in every
		// function that has an OpFuelDec.
		a.LocalGet(fc.fuel)
		a.I32Const(int32(v.AuxInt))
		a.Op(wasm.OpI32Sub)
		a.LocalTee(fc.fuel)
		a.I32Const(0)
		a.Op(wasm.OpI32LtS)
	case ir.OpSaveFrame:
		a.I32Const(int32(v.AuxInt))
		fc.args(v)
		a.StructNew(fc.heapIdx(v))
		a.Call(g.rtIndex(rtPush))
	case ir.OpLoadFrame:
		a.Call(g.rtIndex(rtPop))
		a.RefCast(wasm.RefNull(wasm.HeapType(fc.heapIdx(v))))
	default:
		if ops, ok := binOpcode(v.Op); ok {
			k := kidx(v.Args[0].Type)
			if ops[k] == 0 {
				fc.fail("v%d: %s is not defined for %s", v.ID, v.Op, v.Args[0].Type)
				return false
			}
			if g.o.Peephole && v.Op == ir.OpEq && k < 2 {
				if c, ok := constOperand(v.Args[1]); ok && c == 0 {
					fc.consume(v.Args[0])
					a.Op(eqzOp(k))
					break
				}
				if c, ok := constOperand(v.Args[0]); ok && c == 0 {
					fc.consume(v.Args[1])
					a.Op(eqzOp(k))
					break
				}
			}
			if v.Op == ir.OpMul && k < 2 && g.o.Peephole && fc.shiftMul(v, k) {
				break
			}
			if v.Op == ir.OpMul && k >= 2 && g.o.Peephole && fc.doubleFloatMul(v, k) {
				break
			}
			if v.Op == ir.OpRemS && k < 2 && g.o.Peephole && fc.pow2RemS(v, k) {
				break
			}
			if v.Op == ir.OpRemS && fc.constantDivMod(v) {
				break
			}
			if v.Op == ir.OpRemS && k < 2 && g.o.Peephole && g.o.Profile == ir.ProfileRelease &&
				fc.divSignNonNeg(v.Block, v.Args[0]) && fc.divSignPos(v.Block, v.Args[1]) {
				fc.args(v)
				if k == 0 {
					a.Op(wasm.OpI32RemU)
				} else {
					a.Op(wasm.OpI64RemU)
				}
				break
			}
			if g.o.Peephole && fc.setEnd != 0 && fc.setEnd == fc.a.Len() && fc.setValue == v.Args[1] && fc.setValue != v.Args[0] && fc.uses[v.Args[1]] == 1 && !fc.slpLeaf[v.Args[1]] {
				if commutesOp(v.Op) {
					fc.a.Buf = fc.a.Buf[:fc.setStart]
					fc.setEnd = 0
					fc.get(v.Args[0])
					a.Op(ops[k])
					break
				}
				if swapped, ok := swapCmpOp(v.Op); ok {
					fc.a.Buf = fc.a.Buf[:fc.setStart]
					fc.setEnd = 0
					fc.get(v.Args[0])
					sops, _ := binOpcode(swapped)
					a.Op(sops[k])
					break
				}
			}
			fc.args(v)
			a.Op(ops[k])
			break
		}
		if ops, ok := unOpcode(v.Op); ok && v.Type.IsFloat() {
			fc.consume(v.Args[0])
			a.Op(ops[kidx(v.Type)-2])
			break
		}
		fc.fail("v%d: op %s cannot be emitted", v.ID, v.Op)
		return false
	}
	return true
}

func eqzOp(k int) byte {
	if k == 0 {
		return wasm.OpI32Eqz
	}
	return wasm.OpI64Eqz
}

func commutesOp(op ir.Op) bool {
	switch op {
	case ir.OpAdd, ir.OpMul, ir.OpAnd, ir.OpOr, ir.OpXor, ir.OpEq, ir.OpNe:
		return true
	}
	return false
}

// swapCmpOp returns the comparison with operands reversed; exact for both ints and IEEE 754 floats.
func swapCmpOp(op ir.Op) (ir.Op, bool) {
	switch op {
	case ir.OpLt:
		return ir.OpGt, true
	case ir.OpGt:
		return ir.OpLt, true
	case ir.OpLe:
		return ir.OpGe, true
	case ir.OpGe:
		return ir.OpLe, true
	case ir.OpLtU:
		return ir.OpGtU, true
	case ir.OpGtU:
		return ir.OpLtU, true
	case ir.OpLeU:
		return ir.OpGeU, true
	case ir.OpGeU:
		return ir.OpLeU, true
	}
	return 0, false
}

// The overflow check, if required, is a separate IR instruction.
func (fc *fctx) shiftMul(v *ir.Value, k int) bool {
	for i, c := range v.Args {
		if c.Op != ir.OpConstI32 && c.Op != ir.OpConstI64 {
			continue
		}
		m := uint64(c.AuxInt)
		if k == 0 {
			m = uint64(uint32(m))
		}
		if m > 1 && m&(m-1) == 0 {
			fc.consume(v.Args[1-i])
			fc.iconst(k, int64(bits.TrailingZeros64(m)))
			shl, _ := binOpcode(ir.OpShl)
			fc.a.Op(shl[k])
			return true
		}
	}
	return false
}

// doubleFloatMul rewrites 2.0 * x or x * 2.0 into x + x when x lives in a local.
// Exact for all IEEE 754 values including -0.0, +0.0, subnormals, infinities and NaN.
func (fc *fctx) doubleFloatMul(v *ir.Value, k int) bool {
	cOp := ir.OpConstF32
	addOp := wasm.OpF32Add
	if k == 3 {
		cOp = ir.OpConstF64
		addOp = wasm.OpF64Add
	}
	for i, c := range v.Args {
		if c.Op == cOp && c.AuxF == 2.0 {
			x := v.Args[1-i]
			if fc.tree[x] || fc.immediate(x) {
				return false
			}
			fc.get(x)
			fc.get(x)
			fc.a.Op(addOp)
			return true
		}
	}
	return false
}

// pow2RemS computes exact signed x % d without division when |d| is a power of two.
// Excludes d == 0 and d == MinInt (where |d| overflows signed width).
func (fc *fctx) pow2RemS(v *ir.Value, k int) bool {
	y := v.Args[1]
	if k == 0 && y.Op != ir.OpConstI32 || k == 1 && y.Op != ir.OpConstI64 {
		return false
	}
	d := y.AuxInt
	if k == 0 {
		d = int64(int32(d))
	}
	if d == 0 || d == minInt(k) {
		return false
	}
	mag := d
	if mag < 0 {
		mag = -mag
	}
	if mag == 1 {
		fc.iconst(k, 0)
		return true
	}
	if mag&(mag-1) != 0 {
		return false
	}
	width := int64(32 << k)
	shift := int64(bits.TrailingZeros64(uint64(mag)))
	x := v.Args[0]
	and, _ := binOpcode(ir.OpAnd)
	a := &fc.a
	if d > 0 && fc.g.o.Profile == ir.ProfileRelease && fc.divSignNonNeg(v.Block, x) {
		fc.get(x)
		fc.iconst(k, mag-1)
		a.Op(and[k])
		return true
	}
	shrS, _ := binOpcode(ir.OpShrS)
	shrU, _ := binOpcode(ir.OpShrU)
	add, _ := binOpcode(ir.OpAdd)
	sub, _ := binOpcode(ir.OpSub)
	fc.get(x)
	fc.get(x)
	fc.get(x)
	fc.iconst(k, width-1)
	a.Op(shrS[k])
	fc.iconst(k, width-shift)
	a.Op(shrU[k])
	a.Op(add[k])
	fc.iconst(k, -mag)
	a.Op(and[k])
	a.Op(sub[k])
	return true
}

// For a non-power-of-two divisor d, m = ceil(2^s / |d|) fits in 32
// unsigned bits. The error in x*m/2^s is strictly less than 1/|d|.
// The signed shift therefore gives the quotient for positive x and one
// below it for negative x, including exact multiples. Checks are separate.
func (fc *fctx) constantDivMod(v *ir.Value) bool {
	return fc.emitConstDivI32(v.Block, v.Args[0], v.Args[1], v.Op == ir.OpRemS)
}

func (fc *fctx) emitConstDivI32(b *ir.Block, x, y *ir.Value, isRem bool) bool {
	if !fc.g.o.Peephole || fc.g.o.Profile != ir.ProfileRelease || y.Op != ir.OpConstI32 {
		return false
	}
	d := int64(int32(y.AuxInt))
	mag := max(d, -d)
	if mag == 0 || mag&(mag-1) == 0 {
		return false
	}
	shift := 31 + bits.Len64(uint64(mag))
	mult := ((int64(1) << shift) + mag - 1) / mag
	a := &fc.a
	if isRem {
		fc.get(x)
	} else if d < 0 {
		a.I32Const(0)
	}
	fc.get(x)
	a.Op(wasm.OpI64ExtendI32S)
	a.I64Const(mult)
	a.Op(wasm.OpI64Mul)
	a.I64Const(int64(shift))
	a.Op(wasm.OpI64ShrS)
	a.Op(wasm.OpI32WrapI64)
	if !fc.divSignNonNeg(b, x) {
		fc.get(x)
		a.I32Const(31)
		a.Op(wasm.OpI32ShrU)
		a.Op(wasm.OpI32Add)
	}
	if isRem {
		a.I32Const(int32(mag))
		a.Op(wasm.OpI32Mul)
		a.Op(wasm.OpI32Sub)
	} else if d < 0 {
		a.Op(wasm.OpI32Sub)
	}
	return true
}

// divS: b == -1 gives the wrapping 0 - a (never traps); otherwise div_s.
func (fc *fctx) divS(v *ir.Value) {
	a := &fc.a
	k := kidx(v.Type)
	x, y := v.Args[0], v.Args[1]
	sub, _ := binOpcode(ir.OpSub)
	known := fc.g.o.Peephole && (y.Op == ir.OpConstI32 || y.Op == ir.OpConstI64)
	d := y.AuxInt
	if k == 0 {
		d = int64(int32(d))
	}
	if fc.g.o.Peephole && fc.g.o.Profile == ir.ProfileRelease && !known {
		if fc.divSignNonNeg(v.Block, x) && fc.divSignPos(v.Block, y) {
			fc.get(x)
			fc.get(y)
			if k == 0 {
				a.Op(wasm.OpI32DivU)
			} else {
				a.Op(wasm.OpI64DivU)
			}
			return
		}
		if fc.divSignNotNegOne(v.Block, y) {
			fc.get(x)
			fc.get(y)
			if k == 0 {
				a.Op(wasm.OpI32DivS)
			} else {
				a.Op(wasm.OpI64DivS)
			}
			return
		}
	}
	if !known {
		fc.get(y)
		fc.iconst(k, -1)
		a.Op(eqOp(k))
		a.If(wasm.BlockOf(fc.g.valType(v.Type)))
	}
	if !known || d == -1 {
		fc.iconst(k, 0)
		fc.get(x)
		a.Op(sub[k])
		if known {
			return
		}
		a.Else()
	}
	if known && d > 0 && d&(d-1) == 0 {
		// Bias negative dividends before shifting so the quotient rounds toward zero.
		fc.get(x)
		if d > 1 {
			shr, _ := binOpcode(ir.OpShrS)
			shru, _ := binOpcode(ir.OpShrU)
			add, _ := binOpcode(ir.OpAdd)
			width, shift := int64(32<<k), int64(bits.TrailingZeros64(uint64(d)))
			if fc.g.o.Profile == ir.ProfileRelease && fc.divSignNonNeg(v.Block, x) {
				fc.iconst(k, shift)
				a.Op(shru[k])
				return
			}
			fc.get(x)
			fc.iconst(k, width-1)
			a.Op(shr[k])
			fc.iconst(k, width-shift)
			a.Op(shru[k])
			a.Op(add[k])
			fc.iconst(k, shift)
			a.Op(shr[k])
		}
		return
	}
	fc.get(x)
	fc.get(y)
	if k == 0 {
		a.Op(wasm.OpI32DivS)
	} else {
		a.Op(wasm.OpI64DivS)
	}
	if !known {
		a.End()
	}
}

// convert emits i2f, f2f, f2i (round half to even, then saturating truncation) and bits.
func (fc *fctx) convert(op ir.Op, from, to int) {
	a := &fc.a
	switch op {
	case ir.OpI2F:
		a.Op([2][2]byte{{wasm.OpF32ConvertI32S, wasm.OpF64ConvertI32S}, {wasm.OpF32ConvertI64S, wasm.OpF64ConvertI64S}}[from][to-2])
	case ir.OpF2F:
		if to == 3 {
			a.Op(wasm.OpF64PromoteF32)
		} else {
			a.Op(wasm.OpF32DemoteF64)
		}
	case ir.OpF2I:
		if from == 2 {
			a.Op(wasm.OpF32Nearest)
		} else {
			a.Op(wasm.OpF64Nearest)
		}
		a.TruncSat([2][2]uint32{{wasm.MiscI32TruncSatF32S, wasm.MiscI32TruncSatF64S}, {wasm.MiscI64TruncSatF32S, wasm.MiscI64TruncSatF64S}}[to][from-2])
	case ir.OpBits:
		switch {
		case from == 2:
			a.Op(wasm.OpI32ReinterpretF32)
		case from == 3:
			a.Op(wasm.OpI64ReinterpretF64)
		case from == 0:
			a.Op(wasm.OpF32ReinterpretI32)
		default:
			a.Op(wasm.OpF64ReinterpretI64)
		}
	}
}

func (fc *fctx) checkOverflow(v *ir.Value) {
	fc.overflowCond(v)
	fc.raiseIf(6, v.Args[len(v.Args)-1])
}

// overflowCond pushes the i32 condition "the arithmetic of v overflows" for check.overflow and
// test.overflow. It reads only the operands, never the stmt operand of the check.
func (fc *fctx) overflowCond(v *ir.Value) {
	a := &fc.a
	x := v.Args[0]
	k := kidx(x.Type)
	ops := func(op ir.Op) byte {
		o, _ := binOpcode(op)
		return o[k]
	}
	switch ir.ArithKind(v.AuxInt) {
	case ir.ArithAdd, ir.ArithSub:
		if fc.addSubConstCond(v, k) {
			break
		}
		y := v.Args[1]
		t := fc.temp(fc.g.valType(x.Type), 0)
		fc.get(x)
		fc.get(y)
		if ir.ArithKind(v.AuxInt) == ir.ArithAdd {
			a.Op(ops(ir.OpAdd))
			a.LocalTee(t)
			fc.get(x)
			a.Op(ops(ir.OpXor))
			a.LocalGet(t)
			fc.get(y)
			a.Op(ops(ir.OpXor))
		} else {
			a.Op(ops(ir.OpSub))
			a.LocalSet(t)
			fc.get(x)
			fc.get(y)
			a.Op(ops(ir.OpXor))
			fc.get(x)
			a.LocalGet(t)
			a.Op(ops(ir.OpXor))
		}
		a.Op(ops(ir.OpAnd))
		fc.iconst(k, 0)
		a.Op(ops(ir.OpLt))
	case ir.ArithMul:
		y := v.Args[1]
		if k == 0 {
			fc.get(x)
			a.Op(wasm.OpI64ExtendI32S)
			fc.get(y)
			a.Op(wasm.OpI64ExtendI32S)
			a.Op(wasm.OpI64Mul)
			a.I64Const(1 << 31)
			a.Op(wasm.OpI64Add)
			a.I64Const(0xFFFFFFFF)
			a.Op(wasm.OpI64GtU)
			break
		}
		fc.mulOverflow64Cond(x, y)
	case ir.ArithDivS:
		fc.get(x)
		fc.iconst(k, minInt(k))
		a.Op(eqOp(k))
		fc.get(v.Args[1])
		fc.iconst(k, -1)
		a.Op(eqOp(k))
		a.Op(wasm.OpI32And)
	default:
		fc.get(x)
		fc.iconst(k, minInt(k))
		a.Op(eqOp(k))
	}
}

// checkF2I raises 6 unless lo <= x < hi (NaN fails); f32 is promoted exactly first.
func (fc *fctx) checkF2I(v *ir.Value) {
	fc.f2iCond(v)
	fc.raiseIf(6, v.Args[1])
}

// f2iCond pushes the i32 condition "x is outside the target range or NaN" of check.f2i and test.f2i.
func (fc *fctx) f2iCond(v *ir.Value) {
	a := &fc.a
	lo, hi := -2147483648.5, 2147483647.5
	if v.AuxInt == int64(ir.KI64) {
		lo, hi = -9223372036854775808.0, 9223372036854775808.0
	}
	t := fc.temp(wasm.F64, 0)
	fc.get(v.Args[0])
	if kidx(v.Args[0].Type) == 2 {
		a.Op(wasm.OpF64PromoteF32)
	}
	a.LocalTee(t)
	a.F64Const(lo)
	a.Op(wasm.OpF64Ge)
	a.LocalGet(t)
	a.F64Const(hi)
	a.Op(wasm.OpF64Lt)
	a.Op(wasm.OpI32And)
	a.Op(wasm.OpI32Eqz)
}

// callHost lowers string params through scratch (Part 0 section 5.2) and string results through $wb_scratch_get.
func (fc *fctx) callHost(v *ir.Value) {
	a := &fc.a
	g := fc.g
	ii := g.hostImp[int(v.AuxInt)]
	if ii == nil {
		fc.fail("v%d: import %s was not planned", v.ID, v.Sym)
		return
	}
	if len(ii.strParams) != len(v.Args) {
		fc.fail("v%d: %s takes %d args, has %d", v.ID, ii.name, len(ii.strParams), len(v.Args))
		return
	}
	ptrs := map[int][2]uint32{}
	n := 0
	for i, isStr := range ii.strParams {
		if !isStr {
			continue
		}
		off := fc.temp(wasm.I32, 0)
		if n == 0 {
			a.I32Const(0)
			a.LocalSet(off)
		}
		ptr, ln := fc.temp(wasm.I32, 1+2*n), fc.temp(wasm.I32, 2+2*n)
		n++
		a.LocalGet(off)
		a.LocalSet(ptr)
		fc.get(v.Args[i])
		a.LocalGet(off)
		a.Call(g.rtIndex(rtScratchPut))
		a.LocalTee(ln)
		a.I32Const(1)
		a.Op(wasm.OpI32Shl)
		a.LocalGet(off)
		a.Op(wasm.OpI32Add)
		a.LocalSet(off)
		ptrs[i] = [2]uint32{ptr, ln}
	}
	for i, x := range v.Args {
		if p, ok := ptrs[i]; ok {
			a.LocalGet(p[0])
			a.I32Const(ScratchBase)
			a.Op(wasm.OpI32Add)
			a.LocalGet(p[1])
			continue
		}
		fc.get(x)
	}
	a.Call(ii.index)
	if ii.strResult && !ii.suspends {
		a.Call(g.rtIndex(rtScratchGet))
	}
}
