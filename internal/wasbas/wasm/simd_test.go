package wasm

import (
	"strings"
	"testing"
)

func TestValidateSIMD(t *testing.T) {
	m := sampleModule()
	m.Types[2].Types[0].Comp.Results[0] = V128
	if err := ValidateModule(m); err == nil || !strings.Contains(err.Error(), "v128") {
		t.Fatalf("vector signature accepted: %v", err)
	}
	var a Asm
	a.I32Const(3)
	a.SIMD(I32x4Splat)
	a.LocalTee(0)
	a.LocalGet(0)
	a.SIMD(I32x4Mul)
	a.SIMDLane(I32x4ExtractLane, 3)
	a.End()
	for _, tc := range []struct {
		name string
		body []byte
		want string
	}{
		{"local", a.Buf, ""},
		{"unknown", []byte{OpPrefixSIMD, 0, OpEnd}, "unsupported SIMD"},
		{"relaxed", []byte{OpPrefixSIMD, 0x80, 2, OpEnd}, "unsupported SIMD"},
		{"four lanes", []byte{OpLocalGet, 0, OpPrefixSIMD, I32x4ExtractLane, 4, OpEnd}, "lane 4"},
		{"two lanes", []byte{OpLocalGet, 0, OpPrefixSIMD, F64x2ExtractLane, 2, OpEnd}, "lane 2"},
		{"replace", []byte{OpLocalGet, 0, OpI32Const, 1, OpPrefixSIMD, F32x4ReplaceLane, 1, OpEnd}, "f32"},
		{"splat", []byte{OpI32Const, 1, OpPrefixSIMD, F64x2Splat, OpEnd}, "f64"},
		{"binary", []byte{OpI32Const, 1, OpLocalGet, 0, OpPrefixSIMD, 0xe4, 1, OpEnd}, "v128"},
		{"truncated", []byte{OpPrefixSIMD, 0xff, 0xff, 0xff, 0xff, 0xff, OpEnd}, "u32"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := sampleModule()
			m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: tc.body}
			data, _ := m.Encode()
			err := Validate(data)
			if (err == nil) != (tc.want == "") || err != nil && !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("validation: %v, want %q", err, tc.want)
			}
		})
	}
}

func TestValidateExtendedSIMDOps(t *testing.T) {
	unary := []uint32{I32x4Neg, F32x4Abs, F32x4Neg, F32x4Sqrt, F64x2Abs, F64x2Neg, F64x2Sqrt}
	binary := []uint32{F32x4Div, F32x4Min, F32x4Max, F64x2Div, F64x2Min, F64x2Max}
	for _, op := range unary {
		var a Asm
		a.LocalGet(0)
		a.SIMD(op)
		a.SIMDLane(I32x4ExtractLane, 0)
		a.End()
		m := sampleModule()
		m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: a.Buf}
		data, _ := m.Encode()
		if err := Validate(data); err != nil {
			t.Fatalf("unary SIMD %#x rejected: %v", op, err)
		}
	}
	for _, op := range binary {
		var a Asm
		a.LocalGet(0)
		a.LocalGet(0)
		a.SIMD(op)
		a.SIMDLane(I32x4ExtractLane, 0)
		a.End()
		m := sampleModule()
		m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: a.Buf}
		data, _ := m.Encode()
		if err := Validate(data); err != nil {
			t.Fatalf("binary SIMD %#x rejected: %v", op, err)
		}
	}
}
