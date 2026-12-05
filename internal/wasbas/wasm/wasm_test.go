package wasm

import (
	"bytes"
	"encoding/hex"
	"testing"
)

func mustHex(t *testing.T, s string) []byte {
	t.Helper()
	b, err := hex.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func sectionIDs(t *testing.T, bin []byte) []byte {
	t.Helper()
	r := reader{b: bin, pos: 8}
	var ids []byte
	for !r.eof() {
		id, err := r.byte()
		if err != nil {
			t.Fatal(err)
		}
		n, err := r.u32()
		if err != nil {
			t.Fatal(err)
		}
		if _, err := r.bytes(int(n)); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	return ids
}

func TestLEB(t *testing.T) {
	cases := []struct {
		got  []byte
		want string
	}{
		{appendU32(nil, 0), "00"},
		{appendU32(nil, 624485), "e58e26"},
		{appendS32(nil, -123456), "c0bb78"},
		{appendS32(nil, 64), "c000"},
		{appendS64(nil, -1), "7f"},
		{appendS33(nil, int64(HeapFunc)), "70"},
		{appendS33(nil, int64(HeapNone)), "71"},
	}
	for i, c := range cases {
		if hex.EncodeToString(c.got) != c.want {
			t.Errorf("case %d: got %x, want %s", i, c.got, c.want)
		}
	}
	r := reader{b: mustHex(t, "e58e26c0bb78ffffffff7f")}
	u, err := r.u32()
	if err != nil || u != 624485 {
		t.Fatalf("u32 = %d, %v", u, err)
	}
	s, err := r.s32()
	if err != nil || s != -123456 {
		t.Fatalf("s32 = %d, %v", s, err)
	}
	s, err = r.s32()
	if err != nil || s != -1 {
		t.Fatalf("five-byte s32 = %d, %v", s, err)
	}
	bad := reader{b: mustHex(t, "8080808010")}
	if _, err := bad.u32(); err == nil {
		t.Fatal("u32 with bit 32 set was accepted")
	}
	bad = reader{b: mustHex(t, "ffffffff4f")}
	if _, err := bad.s32(); err == nil {
		t.Fatal("s32 with inconsistent padding was accepted")
	}
	bad = reader{b: mustHex(t, "80")}
	if _, err := bad.u32(); err == nil {
		t.Fatal("truncated u32 was accepted")
	}
}

func TestEncodeEmptyModule(t *testing.T) {
	bin, _ := (&Module{}).Encode()
	if !bytes.Equal(bin, mustHex(t, "0061736d01000000")) {
		t.Fatalf("got %x", bin)
	}
}

func TestEncodeExportedFunction(t *testing.T) {
	m := &Module{}
	m.Types = []RecGroup{{Types: []SubType{Func(nil, []ValType{I32})}}}
	m.Funcs = []uint32{0}
	m.Exports = []Export{{Name: "f", Kind: ExternFunc, Index: 0}}
	m.Code = []FuncBody{{Body: []byte{0x41, 0x2A, 0x0B}}}
	bin, lay := m.Encode()
	want := mustHex(t, "0061736d01000000"+"01050160000"+"17f"+"03020100"+"07050101660000"+"0a06010400412a0b")
	if !bytes.Equal(bin, want) {
		t.Fatalf("got  %x\nwant %x", bin, want)
	}
	if len(lay.CodeBodyStart) != 1 || lay.CodeBodyStart[0] != 31 {
		t.Fatalf("CodeBodyStart = %v, want [31]", lay.CodeBodyStart)
	}
	if bin[lay.CodeBodyStart[0]] != 0x41 {
		t.Fatalf("byte at body start = %#x", bin[lay.CodeBodyStart[0]])
	}
}

func TestEncodeRecGroup(t *testing.T) {
	m := &Module{}
	base := Struct(false, nil, MutField(I32))
	sub := Struct(true, []uint32{0}, MutField(I32), MutField(F64))
	m.Types = []RecGroup{{Explicit: true, Types: []SubType{base, sub}}}
	bin, _ := m.Encode()
	want := mustHex(t, "0061736d01000000"+"0112014e0250005f017f014f01005f027f017c01")
	if !bytes.Equal(bin, want) {
		t.Fatalf("got  %x\nwant %x", bin, want)
	}
}

func TestEncodeValTypes(t *testing.T) {
	cases := []struct {
		vt   ValType
		want string
	}{
		{RefNull(HeapAny), "6e"},
		{Ref(HeapAny), "646e"},
		{RefNull(3), "6303"},
		{Ref(3), "6403"},
		{RefNull(200), "63c801"},
		{I16, "77"},
		{I8, "78"},
		{F64, "7c"},
	}
	for _, c := range cases {
		if got := hex.EncodeToString(appendValType(nil, c.vt)); got != c.want {
			t.Errorf("%s: got %s, want %s", c.vt, got, c.want)
		}
	}
}

func TestEncodeSectionOrder(t *testing.T) {
	start := uint32(1)
	m := &Module{}
	m.Types = []RecGroup{{Types: []SubType{Func(nil, nil)}}}
	m.Imports = []Import{{Module: "wb", Name: "cls", Kind: ExternFunc, Type: 0}}
	m.Funcs = []uint32{0}
	m.Memories = []Limits{{Min: 1, Max: 1024, HasMax: true}}
	m.Globals = []Global{{Type: GlobalType{Type: I32, Mutable: true}, Init: []byte{0x41, 0x00, 0x0B}}}
	m.Exports = []Export{{Name: "memory", Kind: ExternMemory, Index: 0}}
	m.Start = &start
	m.HasDataCount = true
	m.Code = []FuncBody{{Body: []byte{0x0B}}}
	m.Data = []Data{{Passive: true, Bytes: []byte{0x41, 0x00}}}
	names := &Names{Funcs: []NameAssoc{{Index: 1, Name: "main"}}}
	m.Customs = []Custom{names.Custom()}
	bin, _ := m.Encode()
	want := []byte{1, 2, 3, 5, 6, 7, 8, 12, 10, 11, 0}
	if got := sectionIDs(t, bin); !bytes.Equal(got, want) {
		t.Fatalf("section ids %v, want %v", got, want)
	}
}

func TestNameSection(t *testing.T) {
	n := &Names{Funcs: []NameAssoc{{Index: 1, Name: "main"}}}
	c := n.Custom()
	if c.Name != "name" {
		t.Fatalf("custom name %q", c.Name)
	}
	if got := hex.EncodeToString(c.Payload); got != "01070101046d61696e" {
		t.Fatalf("payload %s", got)
	}
}

func TestOpcodeAnchors(t *testing.T) {
	ops := []struct {
		got, want byte
	}{
		{OpElse, 0x05}, {OpEnd, 0x0B}, {OpCallIndirect, 0x11}, {OpSelectT, 0x1C},
		{OpGlobalSet, 0x24}, {OpI32Load16U, 0x2F}, {OpI32Store, 0x36}, {OpI64Store32, 0x3E},
		{OpMemorySize, 0x3F}, {OpMemoryGrow, 0x40}, {OpI32Const, 0x41}, {OpF64Const, 0x44},
		{OpI32Eqz, 0x45}, {OpI32GeU, 0x4F}, {OpI64Eqz, 0x50}, {OpI64GeU, 0x5A},
		{OpF32Eq, 0x5B}, {OpF64Eq, 0x61}, {OpF64Ge, 0x66}, {OpI32Clz, 0x67},
		{OpI32Add, 0x6A}, {OpI32Rotr, 0x78}, {OpI64Clz, 0x79}, {OpI64Add, 0x7C},
		{OpI64Rotr, 0x8A}, {OpF32Abs, 0x8B}, {OpF32Nearest, 0x90}, {OpF32Copysign, 0x98},
		{OpF64Abs, 0x99}, {OpF64Sqrt, 0x9F}, {OpF64Copysign, 0xA6}, {OpI32WrapI64, 0xA7},
		{OpI64ExtendI32S, 0xAC}, {OpF32DemoteF64, 0xB6}, {OpF64PromoteF32, 0xBB},
		{OpF64ReinterpretI64, 0xBF}, {OpI32Extend8S, 0xC0}, {OpI64Extend32S, 0xC4},
		{OpRefNull, 0xD0}, {OpRefEq, 0xD3}, {OpPrefixGC, 0xFB}, {OpPrefixMisc, 0xFC},
	}
	for _, o := range ops {
		if o.got != o.want {
			t.Errorf("opcode %#x, want %#x", o.got, o.want)
		}
	}
	subs := []struct {
		got, want uint32
	}{
		{GCStructSet, 5}, {GCArrayNewData, 9}, {GCArrayLen, 15}, {GCArrayCopy, 17},
		{GCRefTest, 20}, {GCRefCastNull, 23}, {GCBrOnCastFail, 25}, {GCI31GetU, 30},
		{MiscI64TruncSatF64U, 7}, {MiscDataDrop, 9}, {MiscMemoryFill, 11},
	}
	for _, s := range subs {
		if s.got != s.want {
			t.Errorf("sub-opcode %d, want %d", s.got, s.want)
		}
	}
}

func TestAsmEncodesInstructions(t *testing.T) {
	cases := []struct {
		emit func(a *Asm)
		hex  string
	}{
		{func(a *Asm) { a.Block(BlockEmpty) }, "0240"},
		{func(a *Asm) { a.Loop(BlockOf(I32)) }, "037f"},
		{func(a *Asm) { a.If(BlockFunc(3)) }, "0403"},
		{func(a *Asm) { a.If(BlockOf(RefNull(2))) }, "046302"},
		{func(a *Asm) { a.Else() }, "05"},
		{func(a *Asm) { a.End() }, "0b"},
		{func(a *Asm) { a.Br(0) }, "0c00"},
		{func(a *Asm) { a.BrIf(1) }, "0d01"},
		{func(a *Asm) { a.BrTable([]uint32{0, 1}, 2) }, "0e02000102"},
		{func(a *Asm) { a.Return() }, "0f"},
		{func(a *Asm) { a.Unreachable() }, "00"},
		{func(a *Asm) { a.Call(5) }, "1005"},
		{func(a *Asm) { a.Drop() }, "1a"},
		{func(a *Asm) { a.Select() }, "1b"},
		{func(a *Asm) { a.SelectT(I32) }, "1c017f"},
		{func(a *Asm) { a.LocalGet(1) }, "2001"},
		{func(a *Asm) { a.LocalSet(2) }, "2102"},
		{func(a *Asm) { a.LocalTee(300) }, "22ac02"},
		{func(a *Asm) { a.GlobalGet(3) }, "2303"},
		{func(a *Asm) { a.GlobalSet(4) }, "2404"},
		{func(a *Asm) { a.I32Const(-1) }, "417f"},
		{func(a *Asm) { a.I64Const(-129) }, "42ff7e"},
		{func(a *Asm) { a.F32Const(1) }, "430000803f"},
		{func(a *Asm) { a.F64Const(1.5) }, "44000000000000f83f"},
		{func(a *Asm) { a.Mem(OpI32Load, 2, 4) }, "280204"},
		{func(a *Asm) { a.Mem(OpI32Store16, 1, 0) }, "3b0100"},
		{func(a *Asm) { a.MemorySize() }, "3f00"},
		{func(a *Asm) { a.MemoryGrow() }, "4000"},
		{func(a *Asm) { a.Op(OpI32Add) }, "6a"},
		{func(a *Asm) { a.RefNull(HeapNone) }, "d071"},
		{func(a *Asm) { a.RefNull(7) }, "d007"},
		{func(a *Asm) { a.RefIsNull() }, "d1"},
		{func(a *Asm) { a.RefEq() }, "d3"},
		{func(a *Asm) { a.StructNew(2) }, "fb0002"},
		{func(a *Asm) { a.StructNewDefault(2) }, "fb0102"},
		{func(a *Asm) { a.StructGet(3, 1) }, "fb020301"},
		{func(a *Asm) { a.StructSet(3, 1) }, "fb050301"},
		{func(a *Asm) { a.ArrayNew(0) }, "fb0600"},
		{func(a *Asm) { a.ArrayNewDefault(4) }, "fb0704"},
		{func(a *Asm) { a.ArrayNewFixed(1, 3) }, "fb080103"},
		{func(a *Asm) { a.ArrayNewData(0, 2) }, "fb090002"},
		{func(a *Asm) { a.ArrayGet(1) }, "fb0b01"},
		{func(a *Asm) { a.ArrayGetS(0) }, "fb0c00"},
		{func(a *Asm) { a.ArrayGetU(0) }, "fb0d00"},
		{func(a *Asm) { a.ArraySet(1) }, "fb0e01"},
		{func(a *Asm) { a.ArrayLen() }, "fb0f"},
		{func(a *Asm) { a.ArrayFill(1) }, "fb1001"},
		{func(a *Asm) { a.ArrayCopy(4, 4) }, "fb110404"},
		{func(a *Asm) { a.RefTest(Ref(3)) }, "fb1403"},
		{func(a *Asm) { a.RefTest(RefNull(3)) }, "fb1503"},
		{func(a *Asm) { a.RefCast(Ref(5)) }, "fb1605"},
		{func(a *Asm) { a.RefCast(RefNull(5)) }, "fb1705"},
		{func(a *Asm) { a.BrOnCast(1, RefNull(0), Ref(2)) }, "fb1801010002"},
		{func(a *Asm) { a.BrOnCastFail(0, RefNull(0), RefNull(2)) }, "fb1903000002"},
		{func(a *Asm) { a.TruncSat(MiscI32TruncSatF64S) }, "fc02"},
		{func(a *Asm) { a.MemoryInit(1) }, "fc080100"},
		{func(a *Asm) { a.DataDrop(1) }, "fc0901"},
		{func(a *Asm) { a.MemoryCopy() }, "fc0a0000"},
		{func(a *Asm) { a.MemoryFill() }, "fc0b00"},
	}
	for i, c := range cases {
		var a Asm
		c.emit(&a)
		if got := hex.EncodeToString(a.Buf); got != c.hex {
			t.Errorf("case %d: got %s, want %s", i, got, c.hex)
		}
		if a.Len() != len(a.Buf) {
			t.Errorf("case %d: Len() = %d", i, a.Len())
		}
	}
}
