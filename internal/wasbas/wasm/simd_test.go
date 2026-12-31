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
	unary := []uint32{
		I32x4Neg, F32x4Abs, F32x4Neg, F32x4Sqrt, F64x2Abs, F64x2Neg, F64x2Sqrt,
		F32x4ConvertI32x4S, F64x2ConvertLowI32x4S,
	}
	binary := []uint32{
		I64x2Add, I64x2Sub,
		V128And, V128Or, V128Xor,
		F32x4Eq, F32x4Ne, F32x4Lt, F32x4Gt, F32x4Le, F32x4Ge,
		F64x2Eq, F64x2Ne, F64x2Lt, F64x2Gt, F64x2Le, F64x2Ge,
		F32x4Div, F32x4Min, F32x4Max, F64x2Div, F64x2Min, F64x2Max,
	}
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
	// v128.any_true: v128 -> i32
	{
		var a Asm
		a.LocalGet(0)
		a.SIMD(V128AnyTrue)
		a.End()
		m := sampleModule()
		m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: a.Buf}
		data, _ := m.Encode()
		if err := Validate(data); err != nil {
			t.Fatalf("v128.any_true rejected: %v", err)
		}
	}
	// v128.bitselect: (v128, v128, v128) -> v128
	{
		var a Asm
		a.LocalGet(0)
		a.LocalGet(0)
		a.LocalGet(0)
		a.SIMD(V128Bitselect)
		a.SIMDLane(I32x4ExtractLane, 0)
		a.End()
		m := sampleModule()
		m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: a.Buf}
		data, _ := m.Encode()
		if err := Validate(data); err != nil {
			t.Fatalf("v128.bitselect rejected: %v", err)
		}
	}
	// i64x2 splat / replace_lane / extract_lane
	{
		var a Asm
		a.I64Const(7)
		a.SIMD(I64x2Splat)
		a.I64Const(9)
		a.SIMDLane(I64x2ReplaceLane, 1)
		a.SIMDLane(I64x2ExtractLane, 1)
		a.Op(OpI32WrapI64)
		a.End()
		m := sampleModule()
		m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: a.Buf}
		data, _ := m.Encode()
		if err := Validate(data); err != nil {
			t.Fatalf("i64x2 lane ops rejected: %v", err)
		}
	}
	// Negative cases for new opcodes
	for _, tc := range []struct {
		name string
		body []byte
		want string
	}{
		{"i64x2 extract lane 2", []byte{OpLocalGet, 0, OpPrefixSIMD, I64x2ExtractLane, 2, OpEnd}, "lane 2"},
		{"i64x2 replace lane 2", []byte{OpLocalGet, 0, OpI64Const, 1, OpPrefixSIMD, I64x2ReplaceLane, 2, OpEnd}, "lane 2"},
		{"i64x2 splat wrong type", []byte{OpI32Const, 1, OpPrefixSIMD, I64x2Splat, OpEnd}, "i64"},
		{"i64x2 replace wrong type", []byte{OpLocalGet, 0, OpI32Const, 1, OpPrefixSIMD, I64x2ReplaceLane, 0, OpEnd}, "i64"},
		{"bitselect wrong arg", []byte{OpLocalGet, 0, OpLocalGet, 0, OpI32Const, 1, OpPrefixSIMD, V128Bitselect, OpEnd}, "v128"},
		{"any_true wrong arg", []byte{OpI32Const, 1, OpPrefixSIMD, V128AnyTrue, OpEnd}, "v128"},
		{"any_true result type", []byte{OpLocalGet, 0, OpPrefixSIMD, V128AnyTrue, OpPrefixSIMD, V128AnyTrue, OpEnd}, "v128"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := sampleModule()
			m.Code[0] = FuncBody{Locals: []LocalDecl{{Count: 1, Type: V128}}, Body: tc.body}
			data, _ := m.Encode()
			err := Validate(data)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("validation: %v, want %q", err, tc.want)
			}
		})
	}
}
