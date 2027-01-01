package codegen

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

// fuelSrc has one fuelled function with a loop; $main calls it and prints through rtlib helpers.
const fuelSrc = "Function Total(n As Integer) As Integer\n" +
	"  Dim i As Integer, s As Integer\n" +
	"  For i = 1 To n\n" +
	"    s += i\n" +
	"  Next\n" +
	"  Total = s\n" +
	"End Function\n" +
	"Print Total(100)\n"

// insn is one decoded instruction: the opcode (the prefix byte for 0xFB and 0xFC) and its first
// immediate (an index, a constant or the sub-opcode), or 0 when it has none.
type insn struct {
	op  byte
	imm int64
}

// decodeInsns splits a code body into instructions. It knows every instruction the wasm.Asm
// helpers can emit and fails the test on any other opcode.
func decodeInsns(t *testing.T, code []byte) []insn {
	t.Helper()
	pc := 0
	leb := func(signed bool) int64 {
		var x int64
		var shift uint
		for {
			if pc >= len(code) {
				t.Fatalf("LEB128 at byte %d runs past the end of the body", pc)
			}
			b := code[pc]
			pc++
			x |= int64(b&0x7f) << shift
			shift += 7
			if b&0x80 == 0 {
				if signed && shift < 64 && b&0x40 != 0 {
					x |= int64(-1) << shift
				}
				return x
			}
		}
	}
	valType := func() {
		if pc < len(code) && (code[pc] == 0x63 || code[pc] == 0x64) {
			pc++
		}
		leb(true)
	}
	var out []insn
	for pc < len(code) {
		op := code[pc]
		pc++
		in := insn{op: op}
		switch {
		case op == wasm.OpBlock, op == wasm.OpLoop, op == wasm.OpIf:
			valType()
		case op <= wasm.OpElse, op == wasm.OpEnd, op == wasm.OpReturn, op == wasm.OpDrop, op == wasm.OpSelect,
			op >= wasm.OpI32Eqz && op <= wasm.OpI64Extend32S, op == wasm.OpRefIsNull, op == wasm.OpRefEq, op == wasm.OpRefAsNonNull:
		case op == wasm.OpBr, op == wasm.OpBrIf, op == wasm.OpCall, op == wasm.OpReturnCall, op == wasm.OpRefFunc,
			op >= wasm.OpLocalGet && op <= wasm.OpGlobalSet:
			in.imm = leb(false)
		case op == wasm.OpBrTable:
			for n := leb(false); n >= 0; n-- {
				leb(false)
			}
		case op == wasm.OpSelectT:
			for n := leb(false); n > 0; n-- {
				valType()
			}
		case op == wasm.OpI32Const, op == wasm.OpI64Const, op == wasm.OpRefNull:
			in.imm = leb(true)
		case op == wasm.OpF32Const:
			pc += 4
		case op == wasm.OpF64Const:
			pc += 8
		case op >= wasm.OpI32Load && op <= wasm.OpI64Store32:
			leb(false)
			leb(false)
		case op == wasm.OpMemorySize, op == wasm.OpMemoryGrow:
			pc++
		case op == wasm.OpPrefixGC:
			sub := uint32(leb(false))
			in.imm = int64(sub)
			switch sub {
			case wasm.GCArrayLen, wasm.GCAnyConvertExtern, wasm.GCExternConvertAny, wasm.GCRefI31, wasm.GCI31GetS, wasm.GCI31GetU:
			case wasm.GCStructNew, wasm.GCStructNewDefault, wasm.GCArrayNew, wasm.GCArrayNewDefault, wasm.GCArrayGet,
				wasm.GCArrayGetS, wasm.GCArrayGetU, wasm.GCArraySet, wasm.GCArrayFill,
				wasm.GCRefTest, wasm.GCRefTestNull, wasm.GCRefCast, wasm.GCRefCastNull:
				leb(true)
			case wasm.GCStructGet, wasm.GCStructGetS, wasm.GCStructGetU, wasm.GCStructSet, wasm.GCArrayNewFixed,
				wasm.GCArrayNewData, wasm.GCArrayNewElem, wasm.GCArrayCopy, wasm.GCArrayInitData, wasm.GCArrayInitElem:
				leb(false)
				leb(false)
			case wasm.GCBrOnCast, wasm.GCBrOnCastFail:
				pc++
				leb(false)
				leb(true)
				leb(true)
			default:
				t.Fatalf("GC sub-opcode %d is not handled", sub)
			}
		case op == wasm.OpPrefixSIMD:
			sub := uint32(leb(false))
			in.imm = int64(sub)
			switch sub {
			case wasm.I32x4Splat, wasm.I64x2Splat, wasm.F32x4Splat, wasm.F64x2Splat,
				wasm.F32x4Eq, wasm.F32x4Ne, wasm.F32x4Lt, wasm.F32x4Gt, wasm.F32x4Le, wasm.F32x4Ge,
				wasm.F64x2Eq, wasm.F64x2Ne, wasm.F64x2Lt, wasm.F64x2Gt, wasm.F64x2Le, wasm.F64x2Ge,
				wasm.V128And, wasm.V128Or, wasm.V128Xor, wasm.V128Bitselect, wasm.V128AnyTrue,
				wasm.I32x4Neg, wasm.I32x4Add, wasm.I32x4Sub, wasm.I32x4Mul,
				wasm.I64x2Add, wasm.I64x2Sub,
				wasm.F32x4Abs, wasm.F32x4Neg, wasm.F32x4Sqrt, wasm.F32x4Add, wasm.F32x4Sub, wasm.F32x4Mul, wasm.F32x4Div, wasm.F32x4Min, wasm.F32x4Max,
				wasm.F64x2Abs, wasm.F64x2Neg, wasm.F64x2Sqrt, wasm.F64x2Add, wasm.F64x2Sub, wasm.F64x2Mul, wasm.F64x2Div, wasm.F64x2Min, wasm.F64x2Max,
				wasm.F32x4ConvertI32x4S, wasm.F64x2ConvertLowI32x4S:
			case wasm.I32x4ExtractLane, wasm.I32x4ReplaceLane,
				wasm.I64x2ExtractLane, wasm.I64x2ReplaceLane,
				wasm.F32x4ExtractLane, wasm.F32x4ReplaceLane,
				wasm.F64x2ExtractLane, wasm.F64x2ReplaceLane:
				pc++
			default:
				t.Fatalf("SIMD sub-opcode %d is not handled", sub)
			}
		case op == wasm.OpPrefixMisc:
			sub := uint32(leb(false))
			in.imm = int64(sub)
			switch sub {
			case wasm.MiscI32TruncSatF32S, wasm.MiscI32TruncSatF32U, wasm.MiscI32TruncSatF64S, wasm.MiscI32TruncSatF64U,
				wasm.MiscI64TruncSatF32S, wasm.MiscI64TruncSatF32U, wasm.MiscI64TruncSatF64S, wasm.MiscI64TruncSatF64U:
			case wasm.MiscDataDrop, wasm.MiscMemoryFill:
				leb(false)
			case wasm.MiscMemoryInit, wasm.MiscMemoryCopy:
				leb(false)
				leb(false)
			default:
				t.Fatalf("misc sub-opcode %d is not handled", sub)
			}
		default:
			t.Fatalf("opcode 0x%02x at byte %d is not handled", op, pc-1)
		}
		out = append(out, in)
	}
	return out
}

// TestFuelLocal builds fuelSrc for IDE-Run and checks the fuel contract (P5 Part 0 §6.1, §11 D1 in
// the wording of CR D1-1) on every decoded body of an IR function: a function with a fuel.dec loads
// $wb_fuel into a local first, reloads it right after every call, stores it right before every call
// and return, and counts the local down; a function without a fuel.dec never touches $wb_fuel.
func TestFuelLocal(t *testing.T) {
	res := sema.CheckSource("fuel.bas", fuelSrc, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatal("sema errors")
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	if err := opt.Run(m, opt.BaseOptions()); err != nil {
		t.Fatalf("opt: %v", err)
	}
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileIDERun}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileIDERun})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	mod, err := wasm.Decode(out.Wasm)
	if err != nil {
		t.Fatalf("Decode: %v", err)
	}
	gFuel := int64(len(m.Globals) + 1)
	fuelled := 0
	for i, f := range m.Funcs {
		calls, rets, decs := 0, 0, 0
		for _, b := range f.RPO() {
			for _, v := range b.Values {
				switch v.Op {
				case ir.OpCall, ir.OpCallHost:
					calls++
				case ir.OpFuelDec:
					decs++
				}
			}
			if b.Term.Kind == ir.TermReturn {
				rets++
			}
		}
		ins := decodeInsns(t, mod.Code[i].Body)
		var gets, sets []int
		for k, in := range ins {
			switch {
			case in.op == wasm.OpGlobalGet && in.imm == gFuel:
				gets = append(gets, k)
			case in.op == wasm.OpGlobalSet && in.imm == gFuel:
				sets = append(sets, k)
			}
		}
		if decs == 0 {
			if len(gets)+len(sets) > 0 {
				t.Errorf("%s has no fuel.dec but reads $wb_fuel %d times and writes it %d times", f.Name, len(gets), len(sets))
			}
			continue
		}
		fuelled++
		if len(gets) == 0 || gets[0] != 0 || len(ins) < 2 || ins[1].op != wasm.OpLocalSet {
			t.Fatalf("%s: the body does not start with global.get $wb_fuel; local.set", f.Name)
		}
		fuel := ins[1].imm
		if len(gets) != 1+calls || len(sets) != calls+rets {
			t.Errorf("%s: %d reads and %d writes of $wb_fuel, want %d and %d (%d calls, %d returns)",
				f.Name, len(gets), len(sets), 1+calls, calls+rets, calls, rets)
		}
		for _, k := range gets[1:] {
			if ins[k-1].op != wasm.OpCall || k+1 >= len(ins) || ins[k+1] != (insn{op: wasm.OpLocalSet, imm: fuel}) {
				t.Errorf("%s: global.get $wb_fuel at instruction %d is not a reload right after a call", f.Name, k)
			}
		}
		for _, k := range sets {
			if ins[k-1] != (insn{op: wasm.OpLocalGet, imm: fuel}) {
				t.Errorf("%s: global.set $wb_fuel at instruction %d does not store the fuel local", f.Name, k)
			}
		}
		dec := []insn{
			{op: wasm.OpLocalGet, imm: fuel},
			{op: wasm.OpI32Const, imm: 1},
			{op: wasm.OpI32Sub},
			{op: wasm.OpLocalTee, imm: fuel},
			{op: wasm.OpI32Const},
			{op: wasm.OpI32LtS},
		}
		n := 0
		for k := 0; k+len(dec) <= len(ins); k++ {
			if slices.Equal(ins[k:k+len(dec)], dec) {
				n++
			}
		}
		if n != decs {
			t.Errorf("%s: %d fuel.dec sequences on the local, want %d", f.Name, n, decs)
		}
	}
	if fuelled == 0 {
		t.Fatal("no function has a fuel.dec; Total should have one on its loop back edge")
	}
}
