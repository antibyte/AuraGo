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
