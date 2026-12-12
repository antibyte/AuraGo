package wasm

// Only fixed-width register operations are needed. No vector ABI, relaxed
// arithmetic or linear-memory access is introduced by vectorization.
const (
	OpPrefixSIMD     byte = 0xfd
	I32x4Splat            = 0x11
	F32x4Splat            = 0x13
	F64x2Splat            = 0x14
	I32x4ExtractLane      = 0x1b
	I32x4ReplaceLane      = 0x1c
	F32x4ExtractLane      = 0x1f
	F32x4ReplaceLane      = 0x20
	F64x2ExtractLane      = 0x21
	F64x2ReplaceLane      = 0x22
	I32x4Add              = 0xae
	I32x4Sub              = 0xb1
	I32x4Mul              = 0xb5
	F32x4Add              = 0xe4
	F32x4Sub              = 0xe5
	F32x4Mul              = 0xe6
	F64x2Add              = 0xf0
	F64x2Sub              = 0xf1
	F64x2Mul              = 0xf2
)

// SIMD emits the prefixed opcode. Subopcodes use unsigned LEB128.
func (a *Asm) SIMD(op uint32) {
	a.Op(OpPrefixSIMD)
	a.u32(op)
}

func (a *Asm) SIMDLane(op uint32, lane byte) {
	a.SIMD(op)
	a.Op(lane)
}

func (v *funcVal) simdOp(op uint32) {
	scalar, lanes := I32, byte(4)
	switch op {
	case I32x4Add, I32x4Sub, I32x4Mul, F32x4Add, F32x4Sub, F32x4Mul, F64x2Add, F64x2Sub, F64x2Mul:
		v.popExpect(V128)
		v.popExpect(V128)
		v.push(V128)
		return
	case I32x4Splat, I32x4ExtractLane, I32x4ReplaceLane:
	case F32x4Splat, F32x4ExtractLane, F32x4ReplaceLane:
		scalar = F32
	case F64x2Splat, F64x2ExtractLane, F64x2ReplaceLane:
		scalar, lanes = F64, 2
	default:
		v.fail("unsupported SIMD opcode %#x", op)
	}
	switch op {
	case I32x4Splat, F32x4Splat, F64x2Splat:
		v.popExpect(scalar)
		v.push(V128)
	default:
		if lane := v.byte(); lane >= lanes {
			v.fail("SIMD lane %d out of range for %d lanes", lane, lanes)
		}
		switch op {
		case I32x4ReplaceLane, F32x4ReplaceLane, F64x2ReplaceLane:
			v.popExpect(scalar)
			v.popExpect(V128)
			v.push(V128)
		default:
			v.popExpect(V128)
			v.push(scalar)
		}
	}
}
