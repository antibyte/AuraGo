package wasm

import (
	"bytes"
	"reflect"
	"strings"
	"testing"
)

// sampleModule is valid. Types: 0 $frame (open), 1 frame subtype,
// 2 $str, 3 func (i32, i32) -> (), 4 func () -> i32.
func sampleModule() *Module {
	m := &Module{}
	frame := Struct(false, nil, MutField(I32))
	frameF := Struct(true, []uint32{0}, MutField(I32), MutField(RefNull(2)))
	str := Array(true, nil, MutField(I16))
	m.Types = []RecGroup{
		{Explicit: true, Types: []SubType{frame, frameF, str}},
		{Types: []SubType{Func([]ValType{I32, I32}, nil)}},
		{Types: []SubType{Func(nil, []ValType{I32})}},
	}
	m.Imports = []Import{{Module: "wb", Name: "rt_error", Kind: ExternFunc, Type: 3}}
	m.Funcs = []uint32{4}
	m.Memories = []Limits{{Min: 1, Max: 1024, HasMax: true}}
	m.Globals = []Global{{Type: GlobalType{Type: RefNull(2), Mutable: true}, Init: []byte{OpRefNull, 0x02, OpEnd}}}
	m.Exports = []Export{{Name: "memory", Kind: ExternMemory, Index: 0}, {Name: "wb_abi_version", Kind: ExternFunc, Index: 1}}
	m.HasDataCount = true
	m.Code = []FuncBody{{Locals: []LocalDecl{{Count: 2, Type: RefNull(2)}}, Body: []byte{OpI32Const, 0x01, OpEnd}}}
	m.Data = []Data{{Passive: true, Bytes: []byte{0x48, 0x00, 0x69, 0x00}}}
	names := &Names{Funcs: []NameAssoc{{Index: 1, Name: "wb_abi_version"}}}
	m.Customs = []Custom{names.Custom()}
	return m
}

// bodyTestModule is sampleModule with locals 0, 1 of type (ref null $str) and local 2 of type i32.
func bodyTestModule() *Module {
	m := sampleModule()
	m.Code[0].Locals = []LocalDecl{{Count: 2, Type: RefNull(2)}, {Count: 1, Type: I32}}
	return m
}

func TestDecodeRoundTrip(t *testing.T) {
	m := sampleModule()
	bin, _ := m.Encode()
	got, err := Decode(bin)
	if err != nil {
		t.Fatalf("Decode: %v", err)
	}
	if !reflect.DeepEqual(got, m) {
		t.Fatalf("decoded module differs:\n got %+v\nwant %+v", got, m)
	}
	again, _ := got.Encode()
	if !bytes.Equal(again, bin) {
		t.Fatal("re-encoding the decoded module changed the bytes")
	}
}

func TestDecodeRejectsMalformed(t *testing.T) {
	head := "0061736d01000000"
	cases := []struct {
		name string
		hex  string
		want string
	}{
		{"magic", "0061736e01000000", "magic"},
		{"version", "0061736d02000000", "version"},
		{"order", head + "03020100" + "010401600000", "order"},
		{"duplicate", head + "010401600000" + "010401600000", "order"},
		{"overrun", head + "0105016000", "exceeds"},
		{"table", head + "040100", "P1 feature set"},
		{"counts", head + "010401600000" + "03020100", "counts differ"},
		{"datacount", head + "0c0101", "data count"},
		{"v128", head + "01050160017b00", "v128"},
		{"trailing", head + "010501600000ff", "trailing"},
		{"exnref", head + "0106016001636900", "exception"},
	}
	for _, c := range cases {
		_, err := Decode(mustHex(t, c.hex))
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: err = %v, want it to contain %q", c.name, err, c.want)
		}
	}
}

func TestValidateModuleLevel(t *testing.T) {
	if _, err := validateModule(sampleModule()); err != nil {
		t.Fatalf("sample module rejected: %v", err)
	}
	cases := []struct {
		name   string
		mutate func(m *Module)
		want   string
	}{
		{"duplicate export", func(m *Module) { m.Exports[1].Name = "memory" }, "duplicate export"},
		{"func type kind", func(m *Module) { m.Funcs[0] = 2 }, "not a function type"},
		{"final super", func(m *Module) { m.Types[0].Types[0].Final = true }, "is final"},
		{"field mismatch", func(m *Module) { m.Types[0].Types[1].Comp.Fields[0] = MutField(I64) }, "does not match"},
		{"super index", func(m *Module) { m.Types[0].Types[1].Supers = []uint32{1} }, "smaller index"},
		{"forward group ref", func(m *Module) { m.Types[1].Types[0].Comp.Params[0] = RefNull(4) }, "later rec group"},
		{"two memories", func(m *Module) { m.Memories = append(m.Memories, Limits{Min: 1}) }, "one memory"},
		{"start type", func(m *Module) {
			s := uint32(0)
			m.Start = &s
		}, "start function"},
		{"export range", func(m *Module) { m.Exports[1].Index = 9 }, "out of range"},
		{"local type", func(m *Module) { m.Code[0].Locals[0].Type = Ref(99) }, "out of range"},
		{"limits", func(m *Module) { m.Memories[0].Max = 70000 }, "limits"},
		{"active data", func(m *Module) {
			m.Memories = nil
			m.Exports = m.Exports[1:]
			m.Data[0].Passive = false
			m.Data[0].Offset = []byte{OpI32Const, 0x00, OpEnd}
		}, "without a memory"},
	}
	for _, c := range cases {
		m := sampleModule()
		c.mutate(m)
		_, err := validateModule(m)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: err = %v, want it to contain %q", c.name, err, c.want)
		}
	}
}

func TestSubtyping(t *testing.T) {
	m := &Module{}
	m.Types = []RecGroup{
		{Types: []SubType{Struct(true, nil, MutField(I32))}},
		{Types: []SubType{Struct(true, nil, MutField(I32))}},
		{Explicit: true, Types: []SubType{Struct(false, nil, MutField(I32)), Struct(true, []uint32{2}, MutField(I32), MutField(F64))}},
		{Types: []SubType{Array(true, nil, MutField(I16))}},
	}
	c, err := validateModule(m)
	if err != nil {
		t.Fatal(err)
	}
	heaps := []struct {
		a, b HeapType
		want bool
	}{
		{0, 1, true}, {1, 0, true}, {3, 2, true}, {2, 3, false}, {0, 2, false},
		{3, HeapStruct, true}, {3, HeapEq, true}, {3, HeapAny, true}, {3, HeapArray, false},
		{4, HeapArray, true}, {4, HeapStruct, false}, {HeapNone, 3, true}, {HeapNone, HeapI31, true},
		{HeapI31, HeapStruct, false}, {HeapStruct, HeapAny, true}, {HeapFunc, HeapAny, false},
	}
	for _, h := range heaps {
		if got := c.subHeap(h.a, h.b); got != h.want {
			t.Errorf("subHeap(%s, %s) = %v, want %v", h.a, h.b, got, h.want)
		}
	}
	vals := []struct {
		a, b ValType
		want bool
	}{
		{Ref(3), RefNull(2), true}, {RefNull(3), Ref(2), false}, {I32, I64, false},
		{ValType{}, Ref(2), true}, {F64, F64, true},
	}
	for _, v := range vals {
		if got := c.subVal(v.a, v.b); got != v.want {
			t.Errorf("subVal(%s, %s) = %v, want %v", v.a, v.b, got, v.want)
		}
	}
}

func TestValidateAcceptsP1Body(t *testing.T) {
	bin, _ := sampleModule().Encode()
	if err := Validate(bin); err != nil {
		t.Fatalf("sample module: %v", err)
	}
	m := bodyTestModule()
	var a Asm
	a.I32Const(0)
	a.I32Const(2)
	a.ArrayNewData(2, 0)
	a.LocalSet(0)
	a.I32Const(4)
	a.ArrayNewDefault(2)
	a.LocalSet(1)
	a.LocalGet(1)
	a.I32Const(0)
	a.LocalGet(0)
	a.I32Const(0)
	a.I32Const(2)
	a.ArrayCopy(2, 2)
	a.LocalGet(1)
	a.I32Const(2)
	a.I32Const(65)
	a.I32Const(2)
	a.ArrayFill(2)
	a.LocalGet(1)
	a.I32Const(3)
	a.I32Const(66)
	a.ArraySet(2)
	a.I32Const(7)
	a.LocalGet(0)
	a.StructNew(1)
	a.RefCast(RefNull(0))
	a.RefCast(RefNull(1))
	a.StructGet(1, 1)
	a.GlobalSet(0)
	a.Block(BlockOf(RefNull(1)))
	a.StructNewDefault(0)
	a.BrOnCast(0, RefNull(0), RefNull(1))
	a.Drop()
	a.RefNull(1)
	a.End()
	a.Drop()
	a.Loop(BlockEmpty)
	a.LocalGet(2)
	a.I32Const(1)
	a.Op(OpI32Add)
	a.LocalTee(2)
	a.I32Const(10)
	a.Op(OpI32LtS)
	a.BrIf(0)
	a.End()
	a.Block(BlockEmpty)
	a.Block(BlockEmpty)
	a.LocalGet(2)
	a.BrTable([]uint32{0, 1}, 1)
	a.End()
	a.End()
	a.LocalGet(2)
	a.If(BlockOf(I32))
	a.I32Const(1)
	a.Else()
	a.I32Const(2)
	a.End()
	a.Drop()
	a.LocalGet(0)
	a.LocalGet(1)
	a.I32Const(1)
	a.SelectT(RefNull(2))
	a.ArrayLen()
	a.Drop()
	a.I32Const(16)
	a.I32Const(65)
	a.Mem(OpI32Store16, 1, 0)
	a.I32Const(16)
	a.Mem(OpI32Load16U, 1, 0)
	a.Drop()
	a.I32Const(1)
	a.MemoryGrow()
	a.Drop()
	a.I32Const(16)
	a.I32Const(0)
	a.I32Const(4)
	a.MemoryFill()
	a.F64Const(2.5)
	a.Op(OpF64Nearest)
	a.TruncSat(MiscI32TruncSatF64S)
	a.Drop()
	a.I32Const(9)
	a.I32Const(-1)
	a.Call(0)
	a.LocalGet(1)
	a.I32Const(3)
	a.ArrayGetU(2)
	a.End()
	m.Code[0].Body = a.Buf
	bin, _ = m.Encode()
	if err := Validate(bin); err != nil {
		t.Fatalf("P1 body rejected: %v", err)
	}
}

func TestValidateRejectsBodies(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(m *Module)
		emit   func(a *Asm)
		want   string
	}{
		{"mismatch", nil, func(a *Asm) {
			a.I64Const(1)
			a.I32Const(1)
			a.Op(OpI32Add)
			a.End()
		}, "type mismatch"},
		{"underflow", nil, func(a *Asm) {
			a.Op(OpI32Add)
			a.End()
		}, "underflow"},
		{"extra values", nil, func(a *Asm) {
			a.I32Const(1)
			a.I32Const(2)
			a.End()
		}, "extra values"},
		{"label", nil, func(a *Asm) {
			a.I32Const(0)
			a.Br(3)
			a.End()
		}, "label"},
		{"local", nil, func(a *Asm) {
			a.LocalGet(9)
			a.End()
		}, "local index"},
		{"immutable global", func(m *Module) { m.Globals[0].Type.Mutable = false }, func(a *Asm) {
			a.RefNull(2)
			a.GlobalSet(0)
			a.I32Const(0)
			a.End()
		}, "immutable"},
		{"data count", func(m *Module) { m.HasDataCount = false }, func(a *Asm) {
			a.I32Const(0)
			a.I32Const(0)
			a.ArrayNewData(2, 0)
			a.Drop()
			a.I32Const(0)
			a.End()
		}, "data count"},
		{"call_ref", nil, func(a *Asm) {
			a.Op(0x14)
			a.End()
		}, "outside the P1 feature set"},
		{"return_call_indirect", nil, func(a *Asm) {
			a.Op(0x13)
			a.End()
		}, "outside the P1 feature set"},
		{"after end", nil, func(a *Asm) {
			a.I32Const(0)
			a.End()
			a.End()
		}, "after the final end"},
		{"if without else", nil, func(a *Asm) {
			a.I32Const(1)
			a.If(BlockOf(I32))
			a.I32Const(2)
			a.End()
			a.End()
		}, "if without else"},
		{"untyped select", nil, func(a *Asm) {
			a.LocalGet(0)
			a.LocalGet(1)
			a.I32Const(1)
			a.Select()
			a.Drop()
			a.I32Const(0)
			a.End()
		}, "select without a type"},
		{"no memory", func(m *Module) {
			m.Memories = nil
			m.Exports = m.Exports[1:]
		}, func(a *Asm) {
			a.I32Const(0)
			a.Mem(OpI32Load, 2, 0)
			a.End()
		}, "without a memory"},
		{"alignment", nil, func(a *Asm) {
			a.I32Const(0)
			a.Mem(OpI32Load, 3, 0)
			a.End()
		}, "alignment"},
		{"br_on_cast label", nil, func(a *Asm) {
			a.Block(BlockOf(RefNull(2)))
			a.StructNewDefault(0)
			a.BrOnCast(0, RefNull(0), RefNull(1))
			a.Drop()
			a.RefNull(2)
			a.End()
			a.Drop()
			a.I32Const(0)
			a.End()
		}, "br_on_cast"},
	}
	for _, c := range cases {
		m := bodyTestModule()
		if c.mutate != nil {
			c.mutate(m)
		}
		var a Asm
		c.emit(&a)
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		err := Validate(bin)
		if err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: err = %v, want it to contain %q", c.name, err, c.want)
		}
	}
}

func TestValidateConstExpr(t *testing.T) {
	m := sampleModule()
	m.Globals[0].Init = []byte{OpLocalGet, 0x00, OpEnd}
	err := ValidateModule(m)
	if err == nil || !strings.Contains(err.Error(), "not a constant instruction") {
		t.Fatalf("err = %v", err)
	}
	m = sampleModule()
	m.Globals[0].Init = []byte{OpI32Const, 0x00, OpEnd}
	err = ValidateModule(m)
	if err == nil || !strings.Contains(err.Error(), "type mismatch") {
		t.Fatalf("err = %v", err)
	}
}

func TestValidateNonNullLocalsAndRefAsNonNull(t *testing.T) {
	t.Run("valid ref.as_non_null and set-before-get", func(t *testing.T) {
		m := sampleModule()
		m.Code[0].Locals = []LocalDecl{{Count: 1, Type: Ref(2)}}
		var a Asm
		a.RefNull(2)
		a.RefAsNonNull()
		a.LocalSet(0)
		a.LocalGet(0)
		a.ArrayLen()
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err != nil {
			t.Fatalf("valid non-null local rejected: %v", err)
		}
	})
	t.Run("rejects get before set", func(t *testing.T) {
		m := sampleModule()
		m.Code[0].Locals = []LocalDecl{{Count: 1, Type: Ref(2)}}
		var a Asm
		a.LocalGet(0)
		a.ArrayLen()
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err == nil || !strings.Contains(err.Error(), "before initialization") {
			t.Fatalf("expected uninitialized error, got %v", err)
		}
	})
	t.Run("rejects get after block set", func(t *testing.T) {
		m := sampleModule()
		m.Code[0].Locals = []LocalDecl{{Count: 1, Type: Ref(2)}}
		var a Asm
		a.Block(BlockEmpty)
		a.RefNull(2)
		a.RefAsNonNull()
		a.LocalSet(0)
		a.End()
		a.LocalGet(0)
		a.ArrayLen()
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err == nil || !strings.Contains(err.Error(), "before initialization") {
			t.Fatalf("expected uninitialized error after block, got %v", err)
		}
	})
	t.Run("rejects get in else after if set", func(t *testing.T) {
		m := sampleModule()
		m.Code[0].Locals = []LocalDecl{{Count: 1, Type: Ref(2)}}
		var a Asm
		a.I32Const(1)
		a.If(BlockEmpty)
		a.RefNull(2)
		a.RefAsNonNull()
		a.LocalSet(0)
		a.Else()
		a.LocalGet(0)
		a.Drop()
		a.End()
		a.I32Const(0)
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err == nil || !strings.Contains(err.Error(), "before initialization") {
			t.Fatalf("expected uninitialized error in else, got %v", err)
		}
	})
	t.Run("rejects ref.as_non_null on i32", func(t *testing.T) {
		m := sampleModule()
		var a Asm
		a.I32Const(1)
		a.RefAsNonNull()
		a.Drop()
		a.I32Const(0)
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err == nil || !strings.Contains(err.Error(), "reference") {
			t.Fatalf("expected reference error, got %v", err)
		}
	})
}

func TestValidateReturnCall(t *testing.T) {
	t.Run("valid return_call", func(t *testing.T) {
		m := sampleModule()
		var a Asm
		a.ReturnCall(1)
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err != nil {
			t.Fatalf("valid return_call rejected: %v", err)
		}
	})
	t.Run("rejects result count mismatch", func(t *testing.T) {
		m := sampleModule()
		var a Asm
		a.I32Const(0)
		a.I32Const(0)
		a.ReturnCall(0)
		a.End()
		m.Code[0].Body = a.Buf
		bin, _ := m.Encode()
		if err := Validate(bin); err == nil || !strings.Contains(err.Error(), "result count") {
			t.Fatalf("expected result count error, got %v", err)
		}
	})
}
