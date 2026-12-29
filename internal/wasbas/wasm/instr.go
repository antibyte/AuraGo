package wasm

// Control opcodes 0x00..0x05.
const (
	OpUnreachable byte = iota
	OpNop
	OpBlock
	OpLoop
	OpIf
	OpElse
)

// Control opcodes 0x0B..0x11.
const (
	OpEnd byte = 0x0B + iota
	OpBr
	OpBrIf
	OpBrTable
	OpReturn
	OpCall
	OpCallIndirect
	OpReturnCall
)

// Parametric opcodes 0x1A..0x1C.
const (
	OpDrop byte = 0x1A + iota
	OpSelect
	OpSelectT
)

// Variable opcodes 0x20..0x24.
const (
	OpLocalGet byte = 0x20 + iota
	OpLocalSet
	OpLocalTee
	OpGlobalGet
	OpGlobalSet
)

// Memory, constant and numeric opcodes 0x28..0xC4 (contiguous).
const (
	OpI32Load byte = 0x28 + iota
	OpI64Load
	OpF32Load
	OpF64Load
	OpI32Load8S
	OpI32Load8U
	OpI32Load16S
	OpI32Load16U
	OpI64Load8S
	OpI64Load8U
	OpI64Load16S
	OpI64Load16U
	OpI64Load32S
	OpI64Load32U
	OpI32Store
	OpI64Store
	OpF32Store
	OpF64Store
	OpI32Store8
	OpI32Store16
	OpI64Store8
	OpI64Store16
	OpI64Store32
	OpMemorySize
	OpMemoryGrow
	OpI32Const
	OpI64Const
	OpF32Const
	OpF64Const
	OpI32Eqz
	OpI32Eq
	OpI32Ne
	OpI32LtS
	OpI32LtU
	OpI32GtS
	OpI32GtU
	OpI32LeS
	OpI32LeU
	OpI32GeS
	OpI32GeU
	OpI64Eqz
	OpI64Eq
	OpI64Ne
	OpI64LtS
	OpI64LtU
	OpI64GtS
	OpI64GtU
	OpI64LeS
	OpI64LeU
	OpI64GeS
	OpI64GeU
	OpF32Eq
	OpF32Ne
	OpF32Lt
	OpF32Gt
	OpF32Le
	OpF32Ge
	OpF64Eq
	OpF64Ne
	OpF64Lt
	OpF64Gt
	OpF64Le
	OpF64Ge
	OpI32Clz
	OpI32Ctz
	OpI32Popcnt
	OpI32Add
	OpI32Sub
	OpI32Mul
	OpI32DivS
	OpI32DivU
	OpI32RemS
	OpI32RemU
	OpI32And
	OpI32Or
	OpI32Xor
	OpI32Shl
	OpI32ShrS
	OpI32ShrU
	OpI32Rotl
	OpI32Rotr
	OpI64Clz
	OpI64Ctz
	OpI64Popcnt
	OpI64Add
	OpI64Sub
	OpI64Mul
	OpI64DivS
	OpI64DivU
	OpI64RemS
	OpI64RemU
	OpI64And
	OpI64Or
	OpI64Xor
	OpI64Shl
	OpI64ShrS
	OpI64ShrU
	OpI64Rotl
	OpI64Rotr
	OpF32Abs
	OpF32Neg
	OpF32Ceil
	OpF32Floor
	OpF32Trunc
	OpF32Nearest
	OpF32Sqrt
	OpF32Add
	OpF32Sub
	OpF32Mul
	OpF32Div
	OpF32Min
	OpF32Max
	OpF32Copysign
	OpF64Abs
	OpF64Neg
	OpF64Ceil
	OpF64Floor
	OpF64Trunc
	OpF64Nearest
	OpF64Sqrt
	OpF64Add
	OpF64Sub
	OpF64Mul
	OpF64Div
	OpF64Min
	OpF64Max
	OpF64Copysign
	OpI32WrapI64
	OpI32TruncF32S
	OpI32TruncF32U
	OpI32TruncF64S
	OpI32TruncF64U
	OpI64ExtendI32S
	OpI64ExtendI32U
	OpI64TruncF32S
	OpI64TruncF32U
	OpI64TruncF64S
	OpI64TruncF64U
	OpF32ConvertI32S
	OpF32ConvertI32U
	OpF32ConvertI64S
	OpF32ConvertI64U
	OpF32DemoteF64
	OpF64ConvertI32S
	OpF64ConvertI32U
	OpF64ConvertI64S
	OpF64ConvertI64U
	OpF64PromoteF32
	OpI32ReinterpretF32
	OpI64ReinterpretF64
	OpF32ReinterpretI32
	OpF64ReinterpretI64
	OpI32Extend8S
	OpI32Extend16S
	OpI64Extend8S
	OpI64Extend16S
	OpI64Extend32S
)

// Reference opcodes 0xD0..0xD4.
const (
	OpRefNull byte = 0xD0 + iota
	OpRefIsNull
	OpRefFunc
	OpRefEq
	OpRefAsNonNull
)

// Prefix bytes.
const (
	OpPrefixGC byte = 0xFB + iota
	OpPrefixMisc
)

// GC sub-opcodes (after 0xFB).
const (
	GCStructNew uint32 = iota
	GCStructNewDefault
	GCStructGet
	GCStructGetS
	GCStructGetU
	GCStructSet
	GCArrayNew
	GCArrayNewDefault
	GCArrayNewFixed
	GCArrayNewData
	GCArrayNewElem
	GCArrayGet
	GCArrayGetS
	GCArrayGetU
	GCArraySet
	GCArrayLen
	GCArrayFill
	GCArrayCopy
	GCArrayInitData
	GCArrayInitElem
	GCRefTest
	GCRefTestNull
	GCRefCast
	GCRefCastNull
	GCBrOnCast
	GCBrOnCastFail
	GCAnyConvertExtern
	GCExternConvertAny
	GCRefI31
	GCI31GetS
	GCI31GetU
)

// Misc sub-opcodes (after 0xFC).
const (
	MiscI32TruncSatF32S uint32 = iota
	MiscI32TruncSatF32U
	MiscI32TruncSatF64S
	MiscI32TruncSatF64U
	MiscI64TruncSatF32S
	MiscI64TruncSatF32U
	MiscI64TruncSatF64S
	MiscI64TruncSatF64U
	MiscMemoryInit
	MiscDataDrop
	MiscMemoryCopy
	MiscMemoryFill
)

// Asm appends encoded instructions to Buf.
type Asm struct {
	Buf []byte
}

// Len returns the number of bytes emitted so far.
func (a *Asm) Len() int { return len(a.Buf) }

// Op appends raw opcode bytes (instructions without immediates).
func (a *Asm) Op(ops ...byte) { a.Buf = append(a.Buf, ops...) }

func (a *Asm) u32(v uint32) { a.Buf = appendU32(a.Buf, v) }

func (a *Asm) blockType(bt BlockType) {
	switch {
	case bt.Typed:
		a.Buf = appendS33(a.Buf, int64(bt.Index))
	case len(bt.Results) == 0:
		a.Buf = append(a.Buf, 0x40)
	case len(bt.Results) == 1:
		a.Buf = appendValType(a.Buf, bt.Results[0])
	default:
		panic("wasm: inline block type with more than one result")
	}
}

func (a *Asm) Block(bt BlockType) {
	a.Op(OpBlock)
	a.blockType(bt)
}

func (a *Asm) Loop(bt BlockType) {
	a.Op(OpLoop)
	a.blockType(bt)
}

func (a *Asm) If(bt BlockType) {
	a.Op(OpIf)
	a.blockType(bt)
}

func (a *Asm) Else() { a.Op(OpElse) }

func (a *Asm) End() { a.Op(OpEnd) }

func (a *Asm) Unreachable() { a.Op(OpUnreachable) }

func (a *Asm) Return() { a.Op(OpReturn) }

func (a *Asm) Drop() { a.Op(OpDrop) }

func (a *Asm) Select() { a.Op(OpSelect) }

// SelectT emits the typed select required for reference operands.
func (a *Asm) SelectT(t ValType) {
	a.Op(OpSelectT)
	a.u32(1)
	a.Buf = appendValType(a.Buf, t)
}

func (a *Asm) Br(l uint32) {
	a.Op(OpBr)
	a.u32(l)
}

func (a *Asm) BrIf(l uint32) {
	a.Op(OpBrIf)
	a.u32(l)
}

func (a *Asm) BrTable(labels []uint32, def uint32) {
	a.Op(OpBrTable)
	a.u32(uint32(len(labels)))
	for _, l := range labels {
		a.u32(l)
	}
	a.u32(def)
}

func (a *Asm) Call(f uint32) {
	a.Op(OpCall)
	a.u32(f)
}

func (a *Asm) ReturnCall(f uint32) {
	a.Op(OpReturnCall)
	a.u32(f)
}

func (a *Asm) LocalGet(i uint32) {
	a.Op(OpLocalGet)
	a.u32(i)
}

func (a *Asm) LocalSet(i uint32) {
	a.Op(OpLocalSet)
	a.u32(i)
}

func (a *Asm) LocalTee(i uint32) {
	a.Op(OpLocalTee)
	a.u32(i)
}

func (a *Asm) GlobalGet(i uint32) {
	a.Op(OpGlobalGet)
	a.u32(i)
}

func (a *Asm) GlobalSet(i uint32) {
	a.Op(OpGlobalSet)
	a.u32(i)
}

func (a *Asm) I32Const(v int32) {
	a.Op(OpI32Const)
	a.Buf = appendS32(a.Buf, v)
}

func (a *Asm) I64Const(v int64) {
	a.Op(OpI64Const)
	a.Buf = appendS64(a.Buf, v)
}

func (a *Asm) F32Const(f float32) {
	a.Op(OpF32Const)
	a.Buf = appendF32(a.Buf, f)
}

func (a *Asm) F64Const(f float64) {
	a.Op(OpF64Const)
	a.Buf = appendF64(a.Buf, f)
}

// Mem emits a load or store with alignment (log2) and offset immediates on memory 0.
func (a *Asm) Mem(op byte, alignLog2, offset uint32) {
	a.Op(op)
	a.u32(alignLog2)
	a.u32(offset)
}

func (a *Asm) MemorySize() { a.Op(OpMemorySize, 0x00) }

func (a *Asm) MemoryGrow() { a.Op(OpMemoryGrow, 0x00) }

func (a *Asm) RefNull(h HeapType) {
	a.Op(OpRefNull)
	a.Buf = appendS33(a.Buf, int64(h))
}

func (a *Asm) RefIsNull() { a.Op(OpRefIsNull) }

func (a *Asm) RefEq() { a.Op(OpRefEq) }

func (a *Asm) RefAsNonNull() { a.Op(OpRefAsNonNull) }

func (a *Asm) gc(sub uint32, imms ...uint32) {
	a.Op(OpPrefixGC)
	a.u32(sub)
	for _, v := range imms {
		a.u32(v)
	}
}

func (a *Asm) StructNew(t uint32) { a.gc(GCStructNew, t) }

func (a *Asm) StructNewDefault(t uint32) { a.gc(GCStructNewDefault, t) }

func (a *Asm) StructGet(t, field uint32) { a.gc(GCStructGet, t, field) }

func (a *Asm) StructGetS(t, field uint32) { a.gc(GCStructGetS, t, field) }

func (a *Asm) StructGetU(t, field uint32) { a.gc(GCStructGetU, t, field) }

func (a *Asm) StructSet(t, field uint32) { a.gc(GCStructSet, t, field) }

func (a *Asm) ArrayNew(t uint32) { a.gc(GCArrayNew, t) }

func (a *Asm) ArrayNewDefault(t uint32) { a.gc(GCArrayNewDefault, t) }

func (a *Asm) ArrayNewFixed(t, n uint32) { a.gc(GCArrayNewFixed, t, n) }

func (a *Asm) ArrayNewData(t, data uint32) { a.gc(GCArrayNewData, t, data) }

func (a *Asm) ArrayGet(t uint32) { a.gc(GCArrayGet, t) }

func (a *Asm) ArrayGetS(t uint32) { a.gc(GCArrayGetS, t) }

func (a *Asm) ArrayGetU(t uint32) { a.gc(GCArrayGetU, t) }

func (a *Asm) ArraySet(t uint32) { a.gc(GCArraySet, t) }

func (a *Asm) ArrayLen() { a.gc(GCArrayLen) }

func (a *Asm) ArrayFill(t uint32) { a.gc(GCArrayFill, t) }

func (a *Asm) ArrayCopy(dst, src uint32) { a.gc(GCArrayCopy, dst, src) }

// RefTest emits ref.test or ref.test null depending on t.Nullable.
func (a *Asm) RefTest(t ValType) {
	sub := GCRefTest
	if t.Nullable {
		sub = GCRefTestNull
	}
	a.gc(sub)
	a.Buf = appendS33(a.Buf, int64(t.Heap))
}

// RefCast emits ref.cast or ref.cast null depending on t.Nullable.
func (a *Asm) RefCast(t ValType) {
	sub := GCRefCast
	if t.Nullable {
		sub = GCRefCastNull
	}
	a.gc(sub)
	a.Buf = appendS33(a.Buf, int64(t.Heap))
}

func (a *Asm) brOnCast(sub, l uint32, from, to ValType) {
	a.gc(sub)
	var flags byte
	if from.Nullable {
		flags |= 1
	}
	if to.Nullable {
		flags |= 2
	}
	a.Op(flags)
	a.u32(l)
	a.Buf = appendS33(a.Buf, int64(from.Heap))
	a.Buf = appendS33(a.Buf, int64(to.Heap))
}

// BrOnCast branches to l when the operand (of type from) is a to.
func (a *Asm) BrOnCast(l uint32, from, to ValType) { a.brOnCast(GCBrOnCast, l, from, to) }

// BrOnCastFail branches to l when the operand (of type from) is not a to.
func (a *Asm) BrOnCastFail(l uint32, from, to ValType) { a.brOnCast(GCBrOnCastFail, l, from, to) }

func (a *Asm) misc(sub uint32, imms ...uint32) {
	a.Op(OpPrefixMisc)
	a.u32(sub)
	for _, v := range imms {
		a.u32(v)
	}
}

// TruncSat emits one of the non-trapping float-to-int conversions (MiscI32TruncSatF32S..MiscI64TruncSatF64U).
func (a *Asm) TruncSat(sub uint32) { a.misc(sub) }

func (a *Asm) MemoryInit(data uint32) { a.misc(MiscMemoryInit, data, 0) }

func (a *Asm) DataDrop(data uint32) { a.misc(MiscDataDrop, data) }

func (a *Asm) MemoryCopy() { a.misc(MiscMemoryCopy, 0, 0) }

func (a *Asm) MemoryFill() { a.misc(MiscMemoryFill, 0) }
