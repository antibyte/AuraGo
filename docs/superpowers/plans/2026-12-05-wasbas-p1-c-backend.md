# WasBas P1 — Part C: Backend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the WasBas backend for P1. It has three packages:
- `wasm`: binary encoder, decoder and validator for WebAssembly 3.0 with GC.
- `resume`: the L1/L0 → L2 resumable transform with fuel insertion.
- `codegen`: L2 → wasm, plus debug map v1.

Every module we emit validates in our own validator and in V8. The transform is checked through Part B's interpreter at L2 with chaos suspension.

**Architecture:**
- `internal/wasbas/wasm` depends only on the standard library.
  - Write side: `Module` (sections, rec groups, sub/struct/array/func types) → `Module.Encode()` returns bytes and a `Layout` (absolute code offsets for the debug map). `Asm` appends instructions.
  - Read side: `Decode` parses a binary. `Validate` checks the module level (types, subtyping, indices, limits, exports, data count). It then type-checks every function body and constant expression with a GC-aware operand-stack validator.
- `internal/wasbas/resume` depends on `ir` and `host`. `Lower` runs these steps in order:
  1. Drops functions that `$main` cannot reach.
  2. Builds the call graph and its SCCs.
  3. Inserts fuel checks on loop back-edges and at the entry of recursive functions (Debug/IDE-Run, user code and `$main` only).
  4. Computes may-suspend.
  5. Computes liveness at each resume point and lays out frames (typed slots, interference coloring).
  6. Rewrites each resumable function to the Part 0 §5.4 protocol: a new entry with a rewind test, a restore block with `frame.load` and `dispatch`, one state block per resume point, and unwind blocks with `frame.save`.
  7. Repairs SSA with iterated dominance frontiers.
- `internal/wasbas/codegen` depends on `ir`, `host` and `wasm`. It maps IR heap types into one explicit rec group, then selects instructions value by value into locals, coalescing block-local values.
  - Control flow is lowered by one region framework:
    - a reducible function is one region, structured with the dominator-tree algorithm;
    - an irreducible region falls back to per-block regions;
    - a resumable function uses region dispatch, where the entry, every state block and every block reached from several regions start a region, under `loop $dispatch` + `br_table`.
  - Runtime exports and helpers are written directly in wasm.

**Part C internal decisions** (binding for all C tasks; none of them changes Part 0):
1. Every IR `ref $T` becomes the nullable wasm type `(ref null $T)` in params, results, locals, fields and globals. The only non-null type is the `wb_str_in` result, produced with `ref.cast (ref $str)`. Locals are therefore always defaultable. The validator rejects non-defaultable locals; this is stricter than V8 and never emitted.
2. All types live in one explicit rec group (`0x4E`), in this order:
   - the IR `m.Types` (order kept, so `$frame` precedes its subtypes);
   - `$wb_stack = (array (mut (ref null $frame)))`;
   - the deduplicated function types.
   Further rules:
   - `$frame` is `sub` (non-final). Every frame subtype is `sub final $frame`.
   - Every struct and array field is mutable.
   - `$str = (array (mut i16))`. HData types are `(array (mut T))`.
3. Each string literal is one passive data segment (UTF-16LE), materialized with `array.new_data`. The data count section is present whenever there are segments.
4. P1 emits none of these: `try_table`, `throw`, `try`, `call_ref`, `ref.func`, `ref.as_non_null`, `br_on_null`, `br_on_non_null`, tables, element segments or tags. `wasm.Validate` rejects them as outside the P1 feature set.
5. The resume transform does not insert fuel into `FuncRtlib`/`FuncGen` functions. Their loops are bounded by data size, and they never suspend, so they stay plain.
6. The fuel weight is 1 per back-edge and 1 per recursive entry.
7. Function index space: imports, then `m.Funcs` in order, then the runtime functions. The runtime functions are `wb_abi_version`, `wb_main`, `wb_resume`, `wb_set_fuel`, `wb_stop`, `wb_str_out`, `wb_str_in`, `$wb_push`, `$wb_pop`, `$wb_ensure`, `$wb_scratch_put` and `$wb_scratch_get`.
8. Global index space: IR globals, then `$wb_mode`, `$wb_fuel`, `$wb_sp`, `$wb_stack`.

**Tech Stack:** Go 1.27.4 (module `aurago`, standard library only), WebAssembly 3.0 binary format (GC, multi-value, bulk memory, sign extension, non-trapping float-to-int). Part B packages `ir`, `host` and `interp`; in tests also Part A/B entry points `sema`, `lower` and `opt`.

**File structure (Part C owns exactly these):**

| Path | Responsibility |
|---|---|
| `internal/wasbas/wasm/types.go` | Value/heap/field/composite/sub types, rec groups, block types |
| `internal/wasbas/wasm/module.go` | `Module` and its section entries, index-space helpers |
| `internal/wasbas/wasm/leb.go` | LEB128 writers, the bounds-checked `reader` |
| `internal/wasbas/wasm/encode.go` | `Module.Encode`, `Layout`, name section |
| `internal/wasbas/wasm/instr.go` | Opcode constants, `Asm` instruction encoder |
| `internal/wasbas/wasm/decode.go` | `Decode` (binary → `Module`) |
| `internal/wasbas/wasm/validate.go` | Module-level validation, type canonicalization, subtyping |
| `internal/wasbas/wasm/validate_func.go` | `Validate`, function-body and const-expr validation |
| `internal/wasbas/wasm/validate_gc.go` | GC instruction typing for the body validator |
| `internal/wasbas/wasm/wasm_test.go`, `validate_test.go` | Tests |
| `internal/wasbas/resume/*.go` | `Lower`, call graph, fuel, liveness, frames, rewrite, tests |
| `internal/wasbas/codegen/*.go` | `Emit`, types, imports, runtime, selection, locals, structuring, irreducible/regions, resumable, debug map, tests |
| `internal/wasbas/testdata/l2/*.bas`, `*.l2.ir` | L2 goldens |

**Commands used in every task:** `go test ./internal/wasbas/<pkg>/ -count=1`, `gofmt -l internal/wasbas/<pkg>` (must print nothing), `go vet ./internal/wasbas/<pkg>/`. If drive C: is low: `$env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\dev-cache\tmp'`.

---

### Task C1: wasm module encoder and sections

**Files:**
- Create: `internal/wasbas/wasm/types.go`
- Create: `internal/wasbas/wasm/module.go`
- Create: `internal/wasbas/wasm/leb.go`
- Create: `internal/wasbas/wasm/encode.go`
- Test: `internal/wasbas/wasm/wasm_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/wasm/wasm_test.go`
```go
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
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/wasm/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: reader` / `undefined: appendU32`.

- [ ] **Step 3: Implement types, module, LEB and encoder**

File: `internal/wasbas/wasm/types.go`
```go
// Package wasm encodes, decodes and validates WebAssembly 3.0 binary modules
// for the WasBas P1 feature set: MVP, multi-value, bulk memory with the data
// count section, sign extension, non-trapping float-to-int and GC (structs,
// arrays, subtyping, ref.test, ref.cast, br_on_cast). Exception handling and
// typed function reference instructions are outside the set.
package wasm

import "strconv"

// ValKind is the kind of a value type or of a field storage type.
type ValKind uint8

const (
	kindUnknown ValKind = iota
	KindI32
	KindI64
	KindF32
	KindF64
	KindV128
	KindRef
	KindI8
	KindI16
)

// HeapType is a concrete type index (>= 0) or an abstract heap type (< 0).
// An abstract heap type holds the s33 value of its one-byte code, so 0x70
// (func) is -0x10.
type HeapType int64

const (
	HeapNoExn    HeapType = -0x0C
	HeapNoFunc   HeapType = -0x0D
	HeapNoExtern HeapType = -0x0E
	HeapNone     HeapType = -0x0F
	HeapFunc     HeapType = -0x10
	HeapExtern   HeapType = -0x11
	HeapAny      HeapType = -0x12
	HeapEq       HeapType = -0x13
	HeapI31      HeapType = -0x14
	HeapStruct   HeapType = -0x15
	HeapArray    HeapType = -0x16
	HeapExn      HeapType = -0x17
)

// Concrete reports whether h is a type index.
func (h HeapType) Concrete() bool { return h >= 0 }

func (h HeapType) code() byte { return byte(0x80 + int64(h)) }

// abstractHeap maps a one-byte abstract heap type code (0x69..0x74) to its HeapType.
func abstractHeap(b byte) (HeapType, bool) {
	if b >= 0x69 && b <= 0x74 {
		return HeapType(int64(b) - 0x80), true
	}
	return 0, false
}

func (h HeapType) String() string {
	switch h {
	case HeapNoExn:
		return "noexn"
	case HeapNoFunc:
		return "nofunc"
	case HeapNoExtern:
		return "noextern"
	case HeapNone:
		return "none"
	case HeapFunc:
		return "func"
	case HeapExtern:
		return "extern"
	case HeapAny:
		return "any"
	case HeapEq:
		return "eq"
	case HeapI31:
		return "i31"
	case HeapStruct:
		return "struct"
	case HeapArray:
		return "array"
	case HeapExn:
		return "exn"
	}
	return strconv.FormatInt(int64(h), 10)
}

// ValType is a value type, or a field storage type when Kind is KindI8/KindI16.
// The zero value is the validator's "unknown" type of a polymorphic stack.
type ValType struct {
	Kind     ValKind
	Nullable bool
	Heap     HeapType
}

var (
	I32 = ValType{Kind: KindI32}
	I64 = ValType{Kind: KindI64}
	F32 = ValType{Kind: KindF32}
	F64 = ValType{Kind: KindF64}
	I8  = ValType{Kind: KindI8}
	I16 = ValType{Kind: KindI16}
)

// Ref returns the non-nullable reference type (ref h).
func Ref(h HeapType) ValType { return ValType{Kind: KindRef, Heap: h} }

// RefNull returns the nullable reference type (ref null h).
func RefNull(h HeapType) ValType { return ValType{Kind: KindRef, Nullable: true, Heap: h} }

func (t ValType) String() string {
	switch t.Kind {
	case KindI32:
		return "i32"
	case KindI64:
		return "i64"
	case KindF32:
		return "f32"
	case KindF64:
		return "f64"
	case KindV128:
		return "v128"
	case KindI8:
		return "i8"
	case KindI16:
		return "i16"
	case KindRef:
		if t.Nullable {
			return "(ref null " + t.Heap.String() + ")"
		}
		return "(ref " + t.Heap.String() + ")"
	}
	return "unknown"
}

// IsNum reports whether t is a number or vector type.
func (t ValType) IsNum() bool { return t.Kind >= KindI32 && t.Kind <= KindV128 }

// IsRef reports whether t is a reference type.
func (t ValType) IsRef() bool { return t.Kind == KindRef }

// IsPacked reports whether t is a packed storage type.
func (t ValType) IsPacked() bool { return t.Kind == KindI8 || t.Kind == KindI16 }

// Defaultable reports whether t has a default value (numbers and nullable references).
func (t ValType) Defaultable() bool { return t.IsNum() || (t.Kind == KindRef && t.Nullable) }

// Unpacked maps packed storage types to i32 and returns other types unchanged.
func (t ValType) Unpacked() ValType {
	if t.IsPacked() {
		return I32
	}
	return t
}

// CompKind is the kind of a composite type.
type CompKind uint8

const (
	CompFunc CompKind = iota + 1
	CompStruct
	CompArray
)

// FieldType is a struct field or an array element.
type FieldType struct {
	Type    ValType
	Mutable bool
}

// CompType is a function, struct or array type.
type CompType struct {
	Kind    CompKind
	Params  []ValType
	Results []ValType
	Fields  []FieldType
	Elem    FieldType
}

// SubType is a composite type with its finality and declared supertypes.
type SubType struct {
	Final  bool
	Supers []uint32
	Comp   CompType
}

// RecGroup is one entry of the type section. Explicit forces the 0x4E form for a
// single type; Decode sets it whenever the group was written with 0x4E.
type RecGroup struct {
	Types    []SubType
	Explicit bool
}

// Func returns a final function type.
func Func(params, results []ValType) SubType {
	return SubType{Final: true, Comp: CompType{Kind: CompFunc, Params: params, Results: results}}
}

// Struct returns a struct type with the given finality and supertypes.
func Struct(final bool, supers []uint32, fields ...FieldType) SubType {
	return SubType{Final: final, Supers: supers, Comp: CompType{Kind: CompStruct, Fields: fields}}
}

// Array returns an array type with the given finality and supertypes.
func Array(final bool, supers []uint32, elem FieldType) SubType {
	return SubType{Final: final, Supers: supers, Comp: CompType{Kind: CompArray, Elem: elem}}
}

// MutField returns a mutable field of type t.
func MutField(t ValType) FieldType { return FieldType{Type: t, Mutable: true} }

// ImmField returns an immutable field of type t.
func ImmField(t ValType) FieldType { return FieldType{Type: t} }

// Limits are memory limits in pages.
type Limits struct {
	Min    uint32
	Max    uint32
	HasMax bool
}

// GlobalType is the type of a global.
type GlobalType struct {
	Type    ValType
	Mutable bool
}

// BlockType is the type of block, loop and if. The zero value is the empty type.
// Typed selects a function type index; otherwise Results holds zero or one type.
type BlockType struct {
	Results []ValType
	Typed   bool
	Index   uint32
}

// BlockEmpty is the block type with no params and no results.
var BlockEmpty = BlockType{}

// BlockOf returns the block type with a single result t.
func BlockOf(t ValType) BlockType { return BlockType{Results: []ValType{t}} }

// BlockFunc returns the block type given by function type index i.
func BlockFunc(i uint32) BlockType { return BlockType{Typed: true, Index: i} }
```

File: `internal/wasbas/wasm/module.go`
```go
package wasm

// ExternKind is the kind of an import or export.
type ExternKind byte

const (
	ExternFunc   ExternKind = 0
	ExternTable  ExternKind = 1
	ExternMemory ExternKind = 2
	ExternGlobal ExternKind = 3
	ExternTag    ExternKind = 4
)

// Import is one import. Type is used for functions, Global for globals and
// Mem for memories.
type Import struct {
	Module string
	Name   string
	Kind   ExternKind
	Type   uint32
	Global GlobalType
	Mem    Limits
}

// Global is a defined global. Init is a constant expression ending with 0x0B.
type Global struct {
	Type GlobalType
	Init []byte
}

// Export is one export.
type Export struct {
	Name  string
	Kind  ExternKind
	Index uint32
}

// LocalDecl declares Count locals of one type.
type LocalDecl struct {
	Count uint32
	Type  ValType
}

// FuncBody is one entry of the code section. Body is the instruction
// sequence including its final 0x0B.
type FuncBody struct {
	Locals []LocalDecl
	Body   []byte
}

// Data is a data segment. An active segment targets memory 0 at the constant
// expression Offset (ending with 0x0B).
type Data struct {
	Passive bool
	Offset  []byte
	Bytes   []byte
}

// Custom is a custom section.
type Custom struct {
	Name    string
	Payload []byte
}

// Module is a decoded or to-be-encoded module. Funcs holds the type index of
// every defined function; Code holds their bodies in the same order.
type Module struct {
	Types        []RecGroup
	Imports      []Import
	Funcs        []uint32
	Memories     []Limits
	Globals      []Global
	Exports      []Export
	Start        *uint32
	HasDataCount bool
	Code         []FuncBody
	Data         []Data
	Customs      []Custom
}

// SubTypes returns every type of every rec group in type index order.
func (m *Module) SubTypes() []SubType {
	var out []SubType
	for _, g := range m.Types {
		out = append(out, g.Types...)
	}
	return out
}

// TypeCount returns the number of types in the type index space.
func (m *Module) TypeCount() int {
	n := 0
	for _, g := range m.Types {
		n += len(g.Types)
	}
	return n
}

// ImportCount returns the number of imports of kind k.
func (m *Module) ImportCount(k ExternKind) int {
	n := 0
	for _, im := range m.Imports {
		if im.Kind == k {
			n++
		}
	}
	return n
}

// FuncTypeIndices returns the type index of every function in the function
// index space: imported functions first, then defined functions.
func (m *Module) FuncTypeIndices() []uint32 {
	var out []uint32
	for _, im := range m.Imports {
		if im.Kind == ExternFunc {
			out = append(out, im.Type)
		}
	}
	return append(out, m.Funcs...)
}

// GlobalTypes returns the type of every global in the global index space.
func (m *Module) GlobalTypes() []GlobalType {
	var out []GlobalType
	for _, im := range m.Imports {
		if im.Kind == ExternGlobal {
			out = append(out, im.Global)
		}
	}
	for _, g := range m.Globals {
		out = append(out, g.Type)
	}
	return out
}
```

File: `internal/wasbas/wasm/leb.go`
```go
package wasm

import (
	"fmt"
	"math"
	"unicode/utf8"
)

func appendU32(b []byte, v uint32) []byte {
	for {
		c := byte(v & 0x7F)
		v >>= 7
		if v == 0 {
			return append(b, c)
		}
		b = append(b, c|0x80)
	}
}

func appendS64(b []byte, v int64) []byte {
	for {
		c := byte(v & 0x7F)
		v >>= 7
		if (v == 0 && c&0x40 == 0) || (v == -1 && c&0x40 != 0) {
			return append(b, c)
		}
		b = append(b, c|0x80)
	}
}

func appendS32(b []byte, v int32) []byte { return appendS64(b, int64(v)) }

func appendS33(b []byte, v int64) []byte { return appendS64(b, v) }

func appendName(b []byte, s string) []byte {
	b = appendU32(b, uint32(len(s)))
	return append(b, s...)
}

func appendF32(b []byte, f float32) []byte {
	u := math.Float32bits(f)
	return append(b, byte(u), byte(u>>8), byte(u>>16), byte(u>>24))
}

func appendF64(b []byte, f float64) []byte {
	u := math.Float64bits(f)
	for i := 0; i < 8; i++ {
		b = append(b, byte(u>>(8*uint(i))))
	}
	return b
}

// reader is a bounds-checked cursor over b. base is the absolute offset of
// b[0] in the module binary and is used in error messages.
type reader struct {
	b    []byte
	pos  int
	base int
}

func (r *reader) eof() bool { return r.pos >= len(r.b) }

func (r *reader) offset() int { return r.base + r.pos }

func (r *reader) errorf(format string, args ...any) error {
	return fmt.Errorf("offset %#x: %s", r.offset(), fmt.Sprintf(format, args...))
}

func (r *reader) byte() (byte, error) {
	if r.pos >= len(r.b) {
		return 0, r.errorf("unexpected end of data")
	}
	c := r.b[r.pos]
	r.pos++
	return c, nil
}

func (r *reader) u32() (uint32, error) {
	var v uint32
	for i := 0; i < 5; i++ {
		c, err := r.byte()
		if err != nil {
			return 0, err
		}
		if i == 4 && c&0xF0 != 0 {
			return 0, r.errorf("u32 out of range")
		}
		v |= uint32(c&0x7F) << (7 * uint(i))
		if c&0x80 == 0 {
			return v, nil
		}
	}
	return 0, r.errorf("u32 too long")
}

func (r *reader) sleb(bits uint) (int64, error) {
	maxBytes := int((bits + 6) / 7)
	var v int64
	var shift uint
	for i := 0; i < maxBytes; i++ {
		c, err := r.byte()
		if err != nil {
			return 0, err
		}
		if i == maxBytes-1 {
			if c&0x80 != 0 {
				return 0, r.errorf("signed integer too long")
			}
			used := bits - 7*uint(maxBytes-1)
			mask := byte(0x7F) &^ (byte(1)<<(used-1) - 1)
			if top := c & mask; top != 0 && top != mask {
				return 0, r.errorf("signed integer out of range")
			}
		}
		v |= int64(c&0x7F) << shift
		shift += 7
		if c&0x80 == 0 {
			if shift < 64 && c&0x40 != 0 {
				v |= -1 << shift
			}
			return v, nil
		}
	}
	return 0, r.errorf("signed integer too long")
}

func (r *reader) s32() (int32, error) {
	v, err := r.sleb(32)
	return int32(v), err
}

func (r *reader) s33() (int64, error) { return r.sleb(33) }

func (r *reader) s64() (int64, error) { return r.sleb(64) }

func (r *reader) bytes(n int) ([]byte, error) {
	if n < 0 || n > len(r.b)-r.pos {
		return nil, r.errorf("length %d exceeds the remaining %d bytes", n, len(r.b)-r.pos)
	}
	out := r.b[r.pos : r.pos+n]
	r.pos += n
	return out, nil
}

func (r *reader) name() (string, error) {
	n, err := r.u32()
	if err != nil {
		return "", err
	}
	b, err := r.bytes(int(n))
	if err != nil {
		return "", err
	}
	if !utf8.Valid(b) {
		return "", r.errorf("name is not valid UTF-8")
	}
	return string(b), nil
}

func (r *reader) f32() (float32, error) {
	b, err := r.bytes(4)
	if err != nil {
		return 0, err
	}
	u := uint32(b[0]) | uint32(b[1])<<8 | uint32(b[2])<<16 | uint32(b[3])<<24
	return math.Float32frombits(u), nil
}

func (r *reader) f64() (float64, error) {
	b, err := r.bytes(8)
	if err != nil {
		return 0, err
	}
	var u uint64
	for i := 7; i >= 0; i-- {
		u = u<<8 | uint64(b[i])
	}
	return math.Float64frombits(u), nil
}
```

File: `internal/wasbas/wasm/encode.go`
```go
package wasm

import "sort"

// Section ids.
const (
	SecCustom    byte = 0
	SecType      byte = 1
	SecImport    byte = 2
	SecFunction  byte = 3
	SecTable     byte = 4
	SecMemory    byte = 5
	SecGlobal    byte = 6
	SecExport    byte = 7
	SecStart     byte = 8
	SecElement   byte = 9
	SecCode      byte = 10
	SecData      byte = 11
	SecDataCount byte = 12
	SecTag       byte = 13
)

// Magic is the module preamble: "\0asm" followed by version 1.
var Magic = []byte{0x00, 0x61, 0x73, 0x6D, 0x01, 0x00, 0x00, 0x00}

// Layout reports where parts of an encoded module landed.
// CodeBodyStart[i] is the absolute offset of the first instruction byte of Code[i].
type Layout struct {
	CodeBodyStart []int
}

func appendValType(b []byte, t ValType) []byte {
	switch t.Kind {
	case KindI32:
		return append(b, 0x7F)
	case KindI64:
		return append(b, 0x7E)
	case KindF32:
		return append(b, 0x7D)
	case KindF64:
		return append(b, 0x7C)
	case KindV128:
		return append(b, 0x7B)
	case KindI8:
		return append(b, 0x78)
	case KindI16:
		return append(b, 0x77)
	case KindRef:
		if t.Nullable && !t.Heap.Concrete() {
			return append(b, t.Heap.code())
		}
		if t.Nullable {
			b = append(b, 0x63)
		} else {
			b = append(b, 0x64)
		}
		return appendS33(b, int64(t.Heap))
	}
	panic("wasm: cannot encode value type " + t.String())
}

func appendFieldType(b []byte, f FieldType) []byte {
	b = appendValType(b, f.Type)
	if f.Mutable {
		return append(b, 0x01)
	}
	return append(b, 0x00)
}

func appendCompType(b []byte, c CompType) []byte {
	switch c.Kind {
	case CompFunc:
		b = append(b, 0x60)
		b = appendU32(b, uint32(len(c.Params)))
		for _, p := range c.Params {
			b = appendValType(b, p)
		}
		b = appendU32(b, uint32(len(c.Results)))
		for _, r := range c.Results {
			b = appendValType(b, r)
		}
		return b
	case CompStruct:
		b = append(b, 0x5F)
		b = appendU32(b, uint32(len(c.Fields)))
		for _, f := range c.Fields {
			b = appendFieldType(b, f)
		}
		return b
	case CompArray:
		b = append(b, 0x5E)
		return appendFieldType(b, c.Elem)
	}
	panic("wasm: unknown composite type kind")
}

func appendSubType(b []byte, s SubType) []byte {
	if s.Final && len(s.Supers) == 0 {
		return appendCompType(b, s.Comp)
	}
	if s.Final {
		b = append(b, 0x4F)
	} else {
		b = append(b, 0x50)
	}
	b = appendU32(b, uint32(len(s.Supers)))
	for _, x := range s.Supers {
		b = appendU32(b, x)
	}
	return appendCompType(b, s.Comp)
}

func appendRecGroup(b []byte, g RecGroup) []byte {
	if len(g.Types) == 1 && !g.Explicit {
		return appendSubType(b, g.Types[0])
	}
	b = append(b, 0x4E)
	b = appendU32(b, uint32(len(g.Types)))
	for _, s := range g.Types {
		b = appendSubType(b, s)
	}
	return b
}

func appendLimits(b []byte, l Limits) []byte {
	if l.HasMax {
		b = append(b, 0x01)
		b = appendU32(b, l.Min)
		return appendU32(b, l.Max)
	}
	b = append(b, 0x00)
	return appendU32(b, l.Min)
}

func appendGlobalType(b []byte, g GlobalType) []byte {
	b = appendValType(b, g.Type)
	if g.Mutable {
		return append(b, 0x01)
	}
	return append(b, 0x00)
}

// Encode serializes m. Sections appear in binary-format order, empty sections
// are omitted, and custom sections come last in m.Customs order.
func (m *Module) Encode() ([]byte, Layout) {
	out := append([]byte(nil), Magic...)
	var lay Layout
	section := func(id byte, content []byte) int {
		out = append(out, id)
		out = appendU32(out, uint32(len(content)))
		start := len(out)
		out = append(out, content...)
		return start
	}
	if len(m.Types) > 0 {
		c := appendU32(nil, uint32(len(m.Types)))
		for _, g := range m.Types {
			c = appendRecGroup(c, g)
		}
		section(SecType, c)
	}
	if len(m.Imports) > 0 {
		c := appendU32(nil, uint32(len(m.Imports)))
		for _, im := range m.Imports {
			c = appendName(c, im.Module)
			c = appendName(c, im.Name)
			c = append(c, byte(im.Kind))
			switch im.Kind {
			case ExternFunc:
				c = appendU32(c, im.Type)
			case ExternMemory:
				c = appendLimits(c, im.Mem)
			case ExternGlobal:
				c = appendGlobalType(c, im.Global)
			default:
				panic("wasm: unsupported import kind")
			}
		}
		section(SecImport, c)
	}
	if len(m.Funcs) > 0 {
		c := appendU32(nil, uint32(len(m.Funcs)))
		for _, x := range m.Funcs {
			c = appendU32(c, x)
		}
		section(SecFunction, c)
	}
	if len(m.Memories) > 0 {
		c := appendU32(nil, uint32(len(m.Memories)))
		for _, l := range m.Memories {
			c = appendLimits(c, l)
		}
		section(SecMemory, c)
	}
	if len(m.Globals) > 0 {
		c := appendU32(nil, uint32(len(m.Globals)))
		for _, g := range m.Globals {
			c = appendGlobalType(c, g.Type)
			c = append(c, g.Init...)
		}
		section(SecGlobal, c)
	}
	if len(m.Exports) > 0 {
		c := appendU32(nil, uint32(len(m.Exports)))
		for _, e := range m.Exports {
			c = appendName(c, e.Name)
			c = append(c, byte(e.Kind))
			c = appendU32(c, e.Index)
		}
		section(SecExport, c)
	}
	if m.Start != nil {
		section(SecStart, appendU32(nil, *m.Start))
	}
	if m.HasDataCount {
		section(SecDataCount, appendU32(nil, uint32(len(m.Data))))
	}
	if len(m.Code) > 0 {
		c := appendU32(nil, uint32(len(m.Code)))
		rel := make([]int, len(m.Code))
		for i, fb := range m.Code {
			e := appendU32(nil, uint32(len(fb.Locals)))
			for _, l := range fb.Locals {
				e = appendU32(e, l.Count)
				e = appendValType(e, l.Type)
			}
			c = appendU32(c, uint32(len(e)+len(fb.Body)))
			rel[i] = len(c) + len(e)
			c = append(c, e...)
			c = append(c, fb.Body...)
		}
		start := section(SecCode, c)
		lay.CodeBodyStart = make([]int, len(rel))
		for i, r := range rel {
			lay.CodeBodyStart[i] = start + r
		}
	}
	if len(m.Data) > 0 {
		c := appendU32(nil, uint32(len(m.Data)))
		for _, d := range m.Data {
			if d.Passive {
				c = append(c, 0x01)
			} else {
				c = append(c, 0x00)
				c = append(c, d.Offset...)
			}
			c = appendU32(c, uint32(len(d.Bytes)))
			c = append(c, d.Bytes...)
		}
		section(SecData, c)
	}
	for _, cs := range m.Customs {
		c := appendName(nil, cs.Name)
		c = append(c, cs.Payload...)
		section(SecCustom, c)
	}
	return out, lay
}

// NameAssoc names one index.
type NameAssoc struct {
	Index uint32
	Name  string
}

// Names is the content of the "name" custom section: module name (subsection 0),
// function names (1), type names (4) and global names (7).
type Names struct {
	Module  string
	Funcs   []NameAssoc
	Types   []NameAssoc
	Globals []NameAssoc
}

// Custom encodes n as the "name" custom section. Name maps are sorted by index.
func (n *Names) Custom() Custom {
	var p []byte
	sub := func(id byte, body []byte) {
		p = append(p, id)
		p = appendU32(p, uint32(len(body)))
		p = append(p, body...)
	}
	nameMap := func(as []NameAssoc) []byte {
		sorted := append([]NameAssoc(nil), as...)
		sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Index < sorted[j].Index })
		b := appendU32(nil, uint32(len(sorted)))
		for _, a := range sorted {
			b = appendU32(b, a.Index)
			b = appendName(b, a.Name)
		}
		return b
	}
	if n.Module != "" {
		sub(0, appendName(nil, n.Module))
	}
	if len(n.Funcs) > 0 {
		sub(1, nameMap(n.Funcs))
	}
	if len(n.Types) > 0 {
		sub(4, nameMap(n.Types))
	}
	if len(n.Globals) > 0 {
		sub(7, nameMap(n.Globals))
	}
	return Custom{Name: "name", Payload: p}
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/wasm/ -count=1
gofmt -l internal/wasbas/wasm
go vet ./internal/wasbas/wasm/
```
Expected: `ok  	aurago/internal/wasbas/wasm`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasm module encoder with GC rec groups" -- internal/wasbas/wasm/types.go internal/wasbas/wasm/module.go internal/wasbas/wasm/leb.go internal/wasbas/wasm/encode.go internal/wasbas/wasm/wasm_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/wasm` may appear.

### Task C2: instruction encoder

**Files:**
- Create: `internal/wasbas/wasm/instr.go`
- Modify (complete rewrite): `internal/wasbas/wasm/wasm_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/wasm/wasm_test.go`
```go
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
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/wasm/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: OpElse` / `undefined: Asm`.

- [ ] **Step 3: Implement the instruction encoder**

File: `internal/wasbas/wasm/instr.go`
```go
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

// Reference opcodes 0xD0..0xD3.
const (
	OpRefNull byte = 0xD0 + iota
	OpRefIsNull
	OpRefFunc
	OpRefEq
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
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/wasm/ -count=1
gofmt -l internal/wasbas/wasm
go vet ./internal/wasbas/wasm/
```
Expected: `ok  	aurago/internal/wasbas/wasm`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasm instruction encoder with GC and bulk-memory ops" -- internal/wasbas/wasm/instr.go internal/wasbas/wasm/wasm_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/wasm` may appear.

---

### Task C3: decoder and module-level validator

**Files:**
- Create: `internal/wasbas/wasm/decode.go`
- Create: `internal/wasbas/wasm/validate.go`
- Test: `internal/wasbas/wasm/validate_test.go`

This task gives us `Decode` and the internal `validateModule`, which does type canonicalization and subtyping. The public `Validate`, which adds function bodies and constant expressions, comes in Task C4 in `validate_func.go`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/wasm/validate_test.go`
```go
package wasm

import (
	"bytes"
	"reflect"
	"strings"
	"testing"
)

// sampleModule is valid at module level. Types: 0 $frame (open), 1 frame subtype,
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
		{"local type", func(m *Module) { m.Code[0].Locals[0].Type = Ref(2) }, "defaultable"},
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
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/wasm/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: Decode` / `undefined: validateModule`.

- [ ] **Step 3: Implement the decoder and module-level validation**

File: `internal/wasbas/wasm/decode.go`
```go
package wasm

import (
	"bytes"
	"fmt"
)

// sectionRank orders the non-custom sections; 0 means unknown.
func sectionRank(id byte) int {
	switch id {
	case SecType:
		return 1
	case SecImport:
		return 2
	case SecFunction:
		return 3
	case SecTable:
		return 4
	case SecMemory:
		return 5
	case SecTag:
		return 6
	case SecGlobal:
		return 7
	case SecExport:
		return 8
	case SecStart:
		return 9
	case SecElement:
		return 10
	case SecDataCount:
		return 11
	case SecCode:
		return 12
	case SecData:
		return 13
	}
	return 0
}

func (r *reader) peek() (byte, error) {
	if r.pos >= len(r.b) {
		return 0, r.errorf("unexpected end of data")
	}
	return r.b[r.pos], nil
}

// count reads a vector length and rejects lengths that cannot fit in the rest of the data.
func (r *reader) count() (int, error) {
	n, err := r.u32()
	if err != nil {
		return 0, err
	}
	if int(n) > len(r.b)-r.pos {
		return 0, r.errorf("count %d exceeds the remaining %d bytes", n, len(r.b)-r.pos)
	}
	return int(n), nil
}

// heapType reads an s33 heap type. Exception heap types are outside the P1 set.
func (r *reader) heapType() (HeapType, error) {
	v, err := r.s33()
	if err != nil {
		return 0, err
	}
	if v >= 0 {
		return HeapType(v), nil
	}
	if v < int64(HeapExn) || v > int64(HeapNoExn) {
		return 0, r.errorf("invalid heap type %d", v)
	}
	h := HeapType(v)
	if h == HeapExn || h == HeapNoExn {
		return 0, r.errorf("exception references are outside the P1 feature set")
	}
	return h, nil
}

// valType reads a value type; packed allows the i8/i16 storage types.
func (r *reader) valType(packed bool) (ValType, error) {
	b, err := r.byte()
	if err != nil {
		return ValType{}, err
	}
	switch b {
	case 0x7F:
		return I32, nil
	case 0x7E:
		return I64, nil
	case 0x7D:
		return F32, nil
	case 0x7C:
		return F64, nil
	case 0x7B:
		return ValType{}, r.errorf("v128 is outside the P1 feature set")
	case 0x78, 0x77:
		if !packed {
			return ValType{}, r.errorf("packed type outside a field")
		}
		if b == 0x78 {
			return I8, nil
		}
		return I16, nil
	case 0x63, 0x64:
		h, err := r.heapType()
		if err != nil {
			return ValType{}, err
		}
		return ValType{Kind: KindRef, Nullable: b == 0x63, Heap: h}, nil
	}
	if h, ok := abstractHeap(b); ok {
		if h == HeapExn || h == HeapNoExn {
			return ValType{}, r.errorf("exception references are outside the P1 feature set")
		}
		return RefNull(h), nil
	}
	return ValType{}, r.errorf("invalid value type %#x", b)
}

func (r *reader) fieldType() (FieldType, error) {
	t, err := r.valType(true)
	if err != nil {
		return FieldType{}, err
	}
	mut, err := r.byte()
	if err != nil {
		return FieldType{}, err
	}
	if mut > 1 {
		return FieldType{}, r.errorf("invalid mutability %#x", mut)
	}
	return FieldType{Type: t, Mutable: mut == 1}, nil
}

func (r *reader) valTypes() ([]ValType, error) {
	n, err := r.count()
	if err != nil {
		return nil, err
	}
	var out []ValType
	for i := 0; i < n; i++ {
		t, err := r.valType(false)
		if err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, nil
}

func (r *reader) compType() (CompType, error) {
	b, err := r.byte()
	if err != nil {
		return CompType{}, err
	}
	switch b {
	case 0x60:
		params, err := r.valTypes()
		if err != nil {
			return CompType{}, err
		}
		results, err := r.valTypes()
		if err != nil {
			return CompType{}, err
		}
		return CompType{Kind: CompFunc, Params: params, Results: results}, nil
	case 0x5F:
		n, err := r.count()
		if err != nil {
			return CompType{}, err
		}
		var fields []FieldType
		for i := 0; i < n; i++ {
			f, err := r.fieldType()
			if err != nil {
				return CompType{}, err
			}
			fields = append(fields, f)
		}
		return CompType{Kind: CompStruct, Fields: fields}, nil
	case 0x5E:
		f, err := r.fieldType()
		if err != nil {
			return CompType{}, err
		}
		return CompType{Kind: CompArray, Elem: f}, nil
	}
	return CompType{}, r.errorf("invalid composite type %#x", b)
}

func (r *reader) subType() (SubType, error) {
	b, err := r.peek()
	if err != nil {
		return SubType{}, err
	}
	st := SubType{Final: true}
	if b == 0x50 || b == 0x4F {
		r.pos++
		st.Final = b == 0x4F
		n, err := r.count()
		if err != nil {
			return SubType{}, err
		}
		for i := 0; i < n; i++ {
			x, err := r.u32()
			if err != nil {
				return SubType{}, err
			}
			st.Supers = append(st.Supers, x)
		}
	}
	c, err := r.compType()
	if err != nil {
		return SubType{}, err
	}
	st.Comp = c
	return st, nil
}

func (r *reader) limits() (Limits, error) {
	flag, err := r.byte()
	if err != nil {
		return Limits{}, err
	}
	if flag > 1 {
		return Limits{}, r.errorf("memory limits flag %#x is outside the P1 feature set", flag)
	}
	min, err := r.u32()
	if err != nil {
		return Limits{}, err
	}
	l := Limits{Min: min}
	if flag == 1 {
		max, err := r.u32()
		if err != nil {
			return Limits{}, err
		}
		l.Max = max
		l.HasMax = true
	}
	return l, nil
}

func (r *reader) globalType() (GlobalType, error) {
	t, err := r.valType(false)
	if err != nil {
		return GlobalType{}, err
	}
	mut, err := r.byte()
	if err != nil {
		return GlobalType{}, err
	}
	if mut > 1 {
		return GlobalType{}, r.errorf("invalid mutability %#x", mut)
	}
	return GlobalType{Type: t, Mutable: mut == 1}, nil
}

// constExpr reads a constant expression up to and including its end and returns a copy.
// Only constant instructions are accepted; typing is checked by the validator.
func (r *reader) constExpr() ([]byte, error) {
	start := r.pos
	for {
		op, err := r.byte()
		if err != nil {
			return nil, err
		}
		switch op {
		case OpEnd:
			return append([]byte(nil), r.b[start:r.pos]...), nil
		case OpI32Const:
			_, err = r.s32()
		case OpI64Const:
			_, err = r.s64()
		case OpF32Const:
			_, err = r.bytes(4)
		case OpF64Const:
			_, err = r.bytes(8)
		case OpRefNull:
			_, err = r.heapType()
		case OpRefFunc, OpGlobalGet:
			_, err = r.u32()
		case OpI32Add, OpI32Sub, OpI32Mul, OpI64Add, OpI64Sub, OpI64Mul:
		case OpPrefixGC:
			var sub uint32
			sub, err = r.u32()
			if err == nil {
				err = r.skipConstGC(sub)
			}
		default:
			return nil, r.errorf("instruction %#x is not allowed in a constant expression", op)
		}
		if err != nil {
			return nil, err
		}
	}
}

func (r *reader) skipConstGC(sub uint32) error {
	switch sub {
	case GCStructNew, GCStructNewDefault, GCArrayNew, GCArrayNewDefault:
		_, err := r.u32()
		return err
	case GCArrayNewFixed:
		if _, err := r.u32(); err != nil {
			return err
		}
		_, err := r.u32()
		return err
	case GCRefI31, GCAnyConvertExtern, GCExternConvertAny:
		return nil
	}
	return r.errorf("GC instruction %d is not allowed in a constant expression", sub)
}

// Decode parses a binary module: preamble, section order and sizes, and the
// structure of every entry. Function bodies stay raw bytes (checked by Validate).
// Tables, element segments, tags, v128 and exception references are rejected.
func Decode(bin []byte) (*Module, error) {
	if len(bin) < 8 || !bytes.Equal(bin[:4], Magic[:4]) {
		return nil, fmt.Errorf("bad magic: not a wasm module")
	}
	if !bytes.Equal(bin[4:8], Magic[4:8]) {
		return nil, fmt.Errorf("unsupported wasm version")
	}
	m := &Module{}
	r := &reader{b: bin, pos: 8}
	lastRank := 0
	dataCount := 0
	for !r.eof() {
		id, err := r.byte()
		if err != nil {
			return nil, err
		}
		size, err := r.u32()
		if err != nil {
			return nil, err
		}
		start := r.pos
		content, err := r.bytes(int(size))
		if err != nil {
			return nil, err
		}
		sr := &reader{b: content, base: start}
		if id != SecCustom {
			rank := sectionRank(id)
			if rank == 0 {
				return nil, sr.errorf("unknown section id %d", id)
			}
			if rank <= lastRank {
				return nil, sr.errorf("section %d is out of order or duplicated", id)
			}
			lastRank = rank
		}
		switch id {
		case SecCustom:
			err = decodeCustom(sr, m)
		case SecType:
			err = decodeTypes(sr, m)
		case SecImport:
			err = decodeImports(sr, m)
		case SecFunction:
			err = decodeFunctions(sr, m)
		case SecMemory:
			err = decodeMemories(sr, m)
		case SecGlobal:
			err = decodeGlobals(sr, m)
		case SecExport:
			err = decodeExports(sr, m)
		case SecStart:
			var x uint32
			x, err = sr.u32()
			m.Start = &x
		case SecDataCount:
			var n uint32
			n, err = sr.u32()
			dataCount = int(n)
			m.HasDataCount = true
		case SecCode:
			err = decodeCode(sr, m)
		case SecData:
			err = decodeData(sr, m)
		default:
			err = sr.errorf("section %d is outside the P1 feature set", id)
		}
		if err != nil {
			return nil, err
		}
		if !sr.eof() {
			return nil, sr.errorf("section %d has %d trailing bytes", id, len(sr.b)-sr.pos)
		}
	}
	if len(m.Funcs) != len(m.Code) {
		return nil, fmt.Errorf("function and code section counts differ (%d vs %d)", len(m.Funcs), len(m.Code))
	}
	if m.HasDataCount && dataCount != len(m.Data) {
		return nil, fmt.Errorf("data count %d does not match %d data segments", dataCount, len(m.Data))
	}
	return m, nil
}

func decodeCustom(r *reader, m *Module) error {
	name, err := r.name()
	if err != nil {
		return err
	}
	payload := append([]byte(nil), r.b[r.pos:]...)
	r.pos = len(r.b)
	m.Customs = append(m.Customs, Custom{Name: name, Payload: payload})
	return nil
}

func decodeTypes(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		b, err := r.peek()
		if err != nil {
			return err
		}
		var g RecGroup
		if b == 0x4E {
			r.pos++
			g.Explicit = true
			k, err := r.count()
			if err != nil {
				return err
			}
			for j := 0; j < k; j++ {
				st, err := r.subType()
				if err != nil {
					return err
				}
				g.Types = append(g.Types, st)
			}
		} else {
			st, err := r.subType()
			if err != nil {
				return err
			}
			g.Types = []SubType{st}
		}
		m.Types = append(m.Types, g)
	}
	return nil
}

func decodeImports(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		var im Import
		if im.Module, err = r.name(); err != nil {
			return err
		}
		if im.Name, err = r.name(); err != nil {
			return err
		}
		k, err := r.byte()
		if err != nil {
			return err
		}
		im.Kind = ExternKind(k)
		switch im.Kind {
		case ExternFunc:
			im.Type, err = r.u32()
		case ExternMemory:
			im.Mem, err = r.limits()
		case ExternGlobal:
			im.Global, err = r.globalType()
		default:
			return r.errorf("import kind %d is outside the P1 feature set", k)
		}
		if err != nil {
			return err
		}
		m.Imports = append(m.Imports, im)
	}
	return nil
}

func decodeFunctions(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		x, err := r.u32()
		if err != nil {
			return err
		}
		m.Funcs = append(m.Funcs, x)
	}
	return nil
}

func decodeMemories(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		l, err := r.limits()
		if err != nil {
			return err
		}
		m.Memories = append(m.Memories, l)
	}
	return nil
}

func decodeGlobals(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		gt, err := r.globalType()
		if err != nil {
			return err
		}
		init, err := r.constExpr()
		if err != nil {
			return err
		}
		m.Globals = append(m.Globals, Global{Type: gt, Init: init})
	}
	return nil
}

func decodeExports(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		name, err := r.name()
		if err != nil {
			return err
		}
		k, err := r.byte()
		if err != nil {
			return err
		}
		kind := ExternKind(k)
		if kind != ExternFunc && kind != ExternMemory && kind != ExternGlobal {
			return r.errorf("export kind %d is outside the P1 feature set", k)
		}
		idx, err := r.u32()
		if err != nil {
			return err
		}
		m.Exports = append(m.Exports, Export{Name: name, Kind: kind, Index: idx})
	}
	return nil
}

func decodeCode(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		size, err := r.u32()
		if err != nil {
			return err
		}
		start := r.pos
		body, err := r.bytes(int(size))
		if err != nil {
			return err
		}
		br := &reader{b: body, base: r.base + start}
		nd, err := br.count()
		if err != nil {
			return err
		}
		var fb FuncBody
		var total uint64
		for j := 0; j < nd; j++ {
			c, err := br.u32()
			if err != nil {
				return err
			}
			t, err := br.valType(false)
			if err != nil {
				return err
			}
			total += uint64(c)
			if total > 50000 {
				return br.errorf("function %d declares more than 50000 locals", i)
			}
			fb.Locals = append(fb.Locals, LocalDecl{Count: c, Type: t})
		}
		fb.Body = append([]byte(nil), body[br.pos:]...)
		if len(fb.Body) == 0 || fb.Body[len(fb.Body)-1] != OpEnd {
			return br.errorf("function %d body does not end with end", i)
		}
		m.Code = append(m.Code, fb)
	}
	return nil
}

func decodeData(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		flag, err := r.u32()
		if err != nil {
			return err
		}
		var d Data
		switch flag {
		case 0:
			d.Offset, err = r.constExpr()
		case 1:
			d.Passive = true
		case 2:
			var mem uint32
			mem, err = r.u32()
			if err == nil && mem != 0 {
				err = r.errorf("data segment %d targets memory %d", i, mem)
			}
			if err == nil {
				d.Offset, err = r.constExpr()
			}
		default:
			err = r.errorf("invalid data segment flag %d", flag)
		}
		if err != nil {
			return err
		}
		size, err := r.u32()
		if err != nil {
			return err
		}
		b, err := r.bytes(int(size))
		if err != nil {
			return err
		}
		d.Bytes = append([]byte(nil), b...)
		m.Data = append(m.Data, d)
	}
	return nil
}
```

File: `internal/wasbas/wasm/validate.go`
```go
package wasm

import (
	"fmt"
	"strconv"
	"strings"
)

// maxSubtypingDepth is V8's limit on the length of a declared supertype chain.
const maxSubtypingDepth = 63

// modCtx holds the module-level facts that body validation needs.
type modCtx struct {
	m       *Module
	types   []SubType
	canon   []int
	depth   []int
	funcs   []uint32
	globals []GlobalType
	numMem  int
}

// validateModule checks everything except function bodies and constant expressions.
func validateModule(m *Module) (*modCtx, error) {
	c := &modCtx{m: m, types: m.SubTypes()}
	if err := c.checkTypes(); err != nil {
		return nil, err
	}
	c.funcs = m.FuncTypeIndices()
	c.globals = m.GlobalTypes()
	for i, im := range m.Imports {
		var err error
		switch im.Kind {
		case ExternFunc:
			err = c.checkFuncType(im.Type)
		case ExternMemory:
			err = checkLimits(im.Mem)
			c.numMem++
		case ExternGlobal:
			err = c.checkValType(im.Global.Type)
		default:
			err = fmt.Errorf("kind %d is outside the P1 feature set", im.Kind)
		}
		if err != nil {
			return nil, fmt.Errorf("import %d (%s.%s): %v", i, im.Module, im.Name, err)
		}
	}
	for i, x := range m.Funcs {
		if err := c.checkFuncType(x); err != nil {
			return nil, fmt.Errorf("function %d: %v", i, err)
		}
	}
	for i, l := range m.Memories {
		if err := checkLimits(l); err != nil {
			return nil, fmt.Errorf("memory %d: %v", i, err)
		}
		c.numMem++
	}
	if c.numMem > 1 {
		return nil, fmt.Errorf("at most one memory is allowed, found %d", c.numMem)
	}
	for i, g := range m.Globals {
		if err := c.checkValType(g.Type.Type); err != nil {
			return nil, fmt.Errorf("global %d: %v", i, err)
		}
	}
	if len(m.Funcs) != len(m.Code) {
		return nil, fmt.Errorf("function and code counts differ (%d vs %d)", len(m.Funcs), len(m.Code))
	}
	for i, fb := range m.Code {
		for _, l := range fb.Locals {
			if err := c.checkValType(l.Type); err != nil {
				return nil, fmt.Errorf("code %d: %v", i, err)
			}
			if !l.Type.Defaultable() {
				return nil, fmt.Errorf("code %d: local of non-defaultable type %s", i, l.Type)
			}
		}
	}
	seen := map[string]bool{}
	for i, e := range m.Exports {
		if seen[e.Name] {
			return nil, fmt.Errorf("export %d: duplicate export name %q", i, e.Name)
		}
		seen[e.Name] = true
		limit := 0
		switch e.Kind {
		case ExternFunc:
			limit = len(c.funcs)
		case ExternMemory:
			limit = c.numMem
		case ExternGlobal:
			limit = len(c.globals)
		default:
			return nil, fmt.Errorf("export %d: kind %d is outside the P1 feature set", i, e.Kind)
		}
		if int(e.Index) >= limit {
			return nil, fmt.Errorf("export %d (%s): index %d out of range", i, e.Name, e.Index)
		}
	}
	if m.Start != nil {
		if int(*m.Start) >= len(c.funcs) {
			return nil, fmt.Errorf("start function %d out of range", *m.Start)
		}
		ft := c.types[c.funcs[*m.Start]].Comp
		if len(ft.Params) != 0 || len(ft.Results) != 0 {
			return nil, fmt.Errorf("start function must have type [] -> []")
		}
	}
	for i, d := range m.Data {
		if !d.Passive && c.numMem == 0 {
			return nil, fmt.Errorf("active data segment %d without a memory", i)
		}
	}
	return c, nil
}

func checkLimits(l Limits) error {
	if l.Min > 65536 || (l.HasMax && (l.Max > 65536 || l.Min > l.Max)) {
		return fmt.Errorf("memory limits out of range (min %d, max %d)", l.Min, l.Max)
	}
	return nil
}

func (c *modCtx) checkFuncType(x uint32) error {
	if int(x) >= len(c.types) {
		return fmt.Errorf("type index %d out of range", x)
	}
	if c.types[x].Comp.Kind != CompFunc {
		return fmt.Errorf("type %d is not a function type", x)
	}
	return nil
}

func (c *modCtx) checkValType(t ValType) error {
	switch t.Kind {
	case KindI32, KindI64, KindF32, KindF64:
		return nil
	case KindRef:
		if t.Heap.Concrete() && int(t.Heap) >= len(c.types) {
			return fmt.Errorf("type index %d out of range", t.Heap)
		}
		return nil
	}
	return fmt.Errorf("invalid value type %s", t)
}

// checkTypes validates the type section group by group: references stay inside
// the current or an earlier group, canonical ids are assigned (iso-recursive
// equivalence), and declared supertypes are checked.
func (c *modCtx) checkTypes() error {
	n := len(c.types)
	c.canon = make([]int, n)
	c.depth = make([]int, n)
	keys := map[string]int{}
	start := 0
	for _, g := range c.m.Types {
		end := start + len(g.Types)
		for i := start; i < end; i++ {
			if err := checkRefsBelow(c.types[i], end); err != nil {
				return fmt.Errorf("type %d: %v", i, err)
			}
		}
		key := c.groupKey(g, start, end)
		if first, ok := keys[key]; ok {
			for i := start; i < end; i++ {
				c.canon[i] = c.canon[first+i-start]
			}
		} else {
			keys[key] = start
			for i := start; i < end; i++ {
				c.canon[i] = i
			}
		}
		for i := start; i < end; i++ {
			if err := c.checkSuper(i); err != nil {
				return fmt.Errorf("type %d: %v", i, err)
			}
		}
		start = end
	}
	return nil
}

func checkRefsBelow(st SubType, end int) error {
	check := func(t ValType) error {
		if t.Kind == KindRef && t.Heap.Concrete() && int(t.Heap) >= end {
			return fmt.Errorf("refers to type %d in a later rec group", t.Heap)
		}
		return nil
	}
	for _, x := range st.Supers {
		if int(x) >= end {
			return fmt.Errorf("supertype %d is in a later rec group", x)
		}
	}
	var all []ValType
	all = append(all, st.Comp.Params...)
	all = append(all, st.Comp.Results...)
	for _, f := range st.Comp.Fields {
		all = append(all, f.Type)
	}
	if st.Comp.Kind == CompArray {
		all = append(all, st.Comp.Elem.Type)
	}
	for _, t := range all {
		if err := check(t); err != nil {
			return err
		}
	}
	return nil
}

func (c *modCtx) groupKey(g RecGroup, start, end int) string {
	var sb strings.Builder
	sb.WriteString("g" + strconv.Itoa(len(g.Types)) + ":")
	ref := func(x int) {
		if x >= start && x < end {
			sb.WriteString("r" + strconv.Itoa(x-start))
		} else {
			sb.WriteString("c" + strconv.Itoa(c.canon[x]))
		}
	}
	val := func(t ValType) {
		sb.WriteString(strconv.Itoa(int(t.Kind)))
		if t.Kind == KindRef {
			if t.Nullable {
				sb.WriteByte('n')
			}
			if t.Heap.Concrete() {
				ref(int(t.Heap))
			} else {
				sb.WriteString("a" + strconv.FormatInt(int64(t.Heap), 10))
			}
		}
		sb.WriteByte(',')
	}
	field := func(f FieldType) {
		val(f.Type)
		if f.Mutable {
			sb.WriteByte('m')
		}
	}
	for _, st := range g.Types {
		if st.Final {
			sb.WriteByte('F')
		} else {
			sb.WriteByte('O')
		}
		for _, x := range st.Supers {
			sb.WriteByte('s')
			ref(int(x))
		}
		switch st.Comp.Kind {
		case CompFunc:
			sb.WriteByte('f')
			for _, p := range st.Comp.Params {
				val(p)
			}
			sb.WriteByte('|')
			for _, r := range st.Comp.Results {
				val(r)
			}
		case CompStruct:
			sb.WriteByte('s')
			for _, f := range st.Comp.Fields {
				field(f)
			}
		case CompArray:
			sb.WriteByte('a')
			field(st.Comp.Elem)
		}
		sb.WriteByte(';')
	}
	return sb.String()
}

func (c *modCtx) checkSuper(i int) error {
	st := c.types[i]
	if len(st.Supers) > 1 {
		return fmt.Errorf("more than one supertype")
	}
	if len(st.Supers) == 0 {
		return nil
	}
	x := int(st.Supers[0])
	if x >= i {
		return fmt.Errorf("supertype %d must have a smaller index", x)
	}
	sup := c.types[x]
	if sup.Final {
		return fmt.Errorf("supertype %d is final", x)
	}
	if !c.matchComp(st.Comp, sup.Comp) {
		return fmt.Errorf("type does not match its supertype %d", x)
	}
	c.depth[i] = c.depth[x] + 1
	if c.depth[i] > maxSubtypingDepth {
		return fmt.Errorf("subtyping depth exceeds %d", maxSubtypingDepth)
	}
	return nil
}

// matchComp reports whether composite type a may declare b as its supertype.
func (c *modCtx) matchComp(a, b CompType) bool {
	if a.Kind != b.Kind {
		return false
	}
	switch a.Kind {
	case CompFunc:
		if len(a.Params) != len(b.Params) || len(a.Results) != len(b.Results) {
			return false
		}
		for i := range a.Params {
			if !c.subVal(b.Params[i], a.Params[i]) {
				return false
			}
		}
		for i := range a.Results {
			if !c.subVal(a.Results[i], b.Results[i]) {
				return false
			}
		}
		return true
	case CompStruct:
		if len(a.Fields) < len(b.Fields) {
			return false
		}
		for i := range b.Fields {
			if !c.subField(a.Fields[i], b.Fields[i]) {
				return false
			}
		}
		return true
	case CompArray:
		return c.subField(a.Elem, b.Elem)
	}
	return false
}

func (c *modCtx) subField(a, b FieldType) bool {
	if a.Mutable != b.Mutable {
		return false
	}
	if a.Mutable {
		return c.subStorage(a.Type, b.Type) && c.subStorage(b.Type, a.Type)
	}
	return c.subStorage(a.Type, b.Type)
}

func (c *modCtx) subStorage(a, b ValType) bool {
	if a.IsPacked() || b.IsPacked() {
		return a.Kind == b.Kind
	}
	return c.subVal(a, b)
}

// subVal reports a <: b. The unknown type (zero ValType) is a subtype of everything.
func (c *modCtx) subVal(a, b ValType) bool {
	if a.Kind == kindUnknown {
		return true
	}
	if a.Kind != b.Kind {
		return false
	}
	if a.Kind != KindRef {
		return true
	}
	if a.Nullable && !b.Nullable {
		return false
	}
	return c.subHeap(a.Heap, b.Heap)
}

// subHeap reports a <: b over concrete types (canonical ids, declared supertype
// chains) and the abstract hierarchies any/eq/i31/struct/array/none,
// func/nofunc, extern/noextern and exn/noexn.
func (c *modCtx) subHeap(a, b HeapType) bool {
	if a == b {
		return true
	}
	if a.Concrete() && b.Concrete() {
		cb := c.canon[b]
		x := int(a)
		for steps := 0; steps <= len(c.types); steps++ {
			if c.canon[x] == cb {
				return true
			}
			st := c.types[x]
			if len(st.Supers) == 0 {
				return false
			}
			x = int(st.Supers[0])
		}
		return false
	}
	if a.Concrete() {
		switch c.types[a].Comp.Kind {
		case CompFunc:
			return b == HeapFunc
		case CompStruct:
			return b == HeapStruct || b == HeapEq || b == HeapAny
		case CompArray:
			return b == HeapArray || b == HeapEq || b == HeapAny
		}
		return false
	}
	if b.Concrete() {
		if c.types[b].Comp.Kind == CompFunc {
			return a == HeapNoFunc
		}
		return a == HeapNone
	}
	switch a {
	case HeapNone:
		return b == HeapAny || b == HeapEq || b == HeapI31 || b == HeapStruct || b == HeapArray
	case HeapI31, HeapStruct, HeapArray:
		return b == HeapEq || b == HeapAny
	case HeapEq:
		return b == HeapAny
	case HeapNoFunc:
		return b == HeapFunc
	case HeapNoExtern:
		return b == HeapExtern
	case HeapNoExn:
		return b == HeapExn
	}
	return false
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/wasm/ -count=1
gofmt -l internal/wasbas/wasm
go vet ./internal/wasbas/wasm/
```
Expected: `ok  	aurago/internal/wasbas/wasm`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasm decoder and module-level validator with GC subtyping" -- internal/wasbas/wasm/decode.go internal/wasbas/wasm/validate.go internal/wasbas/wasm/validate_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/wasm` may appear.

### Task C4: function-body validator (GC typing)

**Files:**
- Create: `internal/wasbas/wasm/validate_func.go`
- Create: `internal/wasbas/wasm/validate_gc.go`
- Modify (complete rewrite): `internal/wasbas/wasm/validate_test.go`

The public entry point `Validate(bin)` (Part 0 §4.10) lives here, together with `ValidateModule(m)` for in-memory modules. The body validator is the standard operand-stack/control-frame algorithm with GC subtyping (`modCtx.subVal`), and it supports exactly the instruction set P1 emits:
- control, parametric (including `select t`), locals and globals;
- memory loads and stores, `memory.size` and `memory.grow`;
- all numeric ops from 0x45 to 0xC4;
- `ref.null`, `ref.is_null`, `ref.eq`;
- GC struct/array ops, `ref.test`, `ref.cast`, `br_on_cast(_fail)`, `ref.i31`/`i31.get`;
- `trunc_sat`, `memory.init/copy/fill`, `data.drop`.

Everything else is rejected with "outside the P1 feature set". Internally a failure panics with a private type, and `run` recovers it into an `error`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/wasm/validate_test.go`
```go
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
		{"local type", func(m *Module) { m.Code[0].Locals[0].Type = Ref(2) }, "defaultable"},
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
		{"ref.as_non_null", nil, func(a *Asm) {
			a.RefNull(2)
			a.Op(0xD4)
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
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/wasm/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: Validate` / `undefined: ValidateModule`.

- [ ] **Step 3: Implement the function-body validator**

The GC instruction typing goes into its own file, `validate_gc.go`, so both files stay under the 800-line budget.

File: `internal/wasbas/wasm/validate_func.go`
```go
package wasm

import "fmt"

// vfail carries a validation error through panic/recover inside funcVal.
type vfail struct{ err error }

type ctrlFrame struct {
	op          byte
	params      []ValType
	results     []ValType
	height      int
	unreachable bool
}

// funcVal validates one function body or constant expression.
type funcVal struct {
	c         *modCtx
	r         *reader
	locals    []ValType
	results   []ValType
	stack     []ValType
	ctrls     []ctrlFrame
	constMode bool
	nGlobals  int
}

// Validate decodes bin and validates it against the P1 feature set: MVP,
// multi-value, bulk memory (+ data count), sign extension, non-trapping
// float-to-int, GC (struct, array, sub, ref.cast, br_on_cast).
func Validate(bin []byte) error {
	m, err := Decode(bin)
	if err != nil {
		return err
	}
	return ValidateModule(m)
}

// ValidateModule validates an in-memory module: module-level rules, constant
// expressions and every function body.
func ValidateModule(m *Module) error {
	c, err := validateModule(m)
	if err != nil {
		return err
	}
	nImpG := m.ImportCount(ExternGlobal)
	for i, g := range m.Globals {
		if err := c.validateConst(g.Init, g.Type.Type, nImpG+i); err != nil {
			return fmt.Errorf("global %d initializer: %v", i, err)
		}
	}
	for i, d := range m.Data {
		if d.Passive {
			continue
		}
		if err := c.validateConst(d.Offset, I32, len(c.globals)); err != nil {
			return fmt.Errorf("data segment %d offset: %v", i, err)
		}
	}
	nImpF := m.ImportCount(ExternFunc)
	for i, fb := range m.Code {
		if err := c.validateFunc(m.Funcs[i], fb); err != nil {
			return fmt.Errorf("function %d: %v", nImpF+i, err)
		}
	}
	return nil
}

func (c *modCtx) validateConst(code []byte, want ValType, nGlobals int) error {
	v := &funcVal{c: c, r: &reader{b: code}, constMode: true, nGlobals: nGlobals}
	v.ctrls = []ctrlFrame{{results: []ValType{want}}}
	return v.run()
}

func (c *modCtx) validateFunc(typeIdx uint32, fb FuncBody) error {
	ft := c.types[typeIdx].Comp
	v := &funcVal{c: c, r: &reader{b: fb.Body}, results: ft.Results, nGlobals: len(c.globals)}
	v.locals = append(v.locals, ft.Params...)
	total := 0
	for _, l := range fb.Locals {
		total += int(l.Count)
		if total > 50000 {
			return fmt.Errorf("more than 50000 locals")
		}
		for k := uint32(0); k < l.Count; k++ {
			v.locals = append(v.locals, l.Type)
		}
	}
	v.ctrls = []ctrlFrame{{results: ft.Results}}
	return v.run()
}

func (v *funcVal) run() (err error) {
	defer func() {
		if p := recover(); p != nil {
			f, ok := p.(vfail)
			if !ok {
				panic(p)
			}
			err = f.err
		}
	}()
	for {
		if v.step(v.byte()) {
			if !v.r.eof() {
				v.fail("bytes after the final end")
			}
			return nil
		}
	}
}

func (v *funcVal) fail(format string, args ...any) {
	panic(vfail{v.r.errorf(format, args...)})
}

func (v *funcVal) check(err error) {
	if err != nil {
		panic(vfail{err})
	}
}

func (v *funcVal) byte() byte {
	b, err := v.r.byte()
	v.check(err)
	return b
}

func (v *funcVal) u32() uint32 {
	x, err := v.r.u32()
	v.check(err)
	return x
}

func (v *funcVal) skip(n int) {
	_, err := v.r.bytes(n)
	v.check(err)
}

func (v *funcVal) heap() HeapType {
	h, err := v.r.heapType()
	v.check(err)
	if h.Concrete() && int(h) >= len(v.c.types) {
		v.fail("type index %d out of range", h)
	}
	return h
}

func (v *funcVal) valType() ValType {
	t, err := v.r.valType(false)
	v.check(err)
	if t.IsRef() && t.Heap.Concrete() && int(t.Heap) >= len(v.c.types) {
		v.fail("type index %d out of range", t.Heap)
	}
	return t
}

func (v *funcVal) push(t ValType) { v.stack = append(v.stack, t) }

func (v *funcVal) pushes(ts []ValType) {
	for _, t := range ts {
		v.push(t)
	}
}

func (v *funcVal) pop() ValType {
	f := &v.ctrls[len(v.ctrls)-1]
	if len(v.stack) == f.height {
		if f.unreachable {
			return ValType{}
		}
		v.fail("operand stack underflow")
	}
	t := v.stack[len(v.stack)-1]
	v.stack = v.stack[:len(v.stack)-1]
	return t
}

func (v *funcVal) popExpect(want ValType) ValType {
	got := v.pop()
	if !v.c.subVal(got, want) {
		v.fail("type mismatch: expected %s, found %s", want, got)
	}
	return got
}

func (v *funcVal) popsExpect(ts []ValType) []ValType {
	out := make([]ValType, len(ts))
	for i := len(ts) - 1; i >= 0; i-- {
		out[i] = v.popExpect(ts[i])
	}
	return out
}

func (v *funcVal) pushCtrl(op byte, params, results []ValType) {
	v.ctrls = append(v.ctrls, ctrlFrame{op: op, params: params, results: results, height: len(v.stack)})
	v.pushes(params)
}

func (v *funcVal) popCtrl() ctrlFrame {
	f := v.ctrls[len(v.ctrls)-1]
	v.popsExpect(f.results)
	if len(v.stack) != f.height {
		v.fail("%d extra values on the stack at the end of a block", len(v.stack)-f.height)
	}
	v.ctrls = v.ctrls[:len(v.ctrls)-1]
	return f
}

func (v *funcVal) setUnreachable() {
	f := &v.ctrls[len(v.ctrls)-1]
	v.stack = v.stack[:f.height]
	f.unreachable = true
}

func (v *funcVal) label(l uint32) []ValType {
	if int(l) >= len(v.ctrls) {
		v.fail("label %d out of range", l)
	}
	f := v.ctrls[len(v.ctrls)-1-int(l)]
	if f.op == OpLoop {
		return f.params
	}
	return f.results
}

func (v *funcVal) local(x uint32) ValType {
	if int(x) >= len(v.locals) {
		v.fail("local index %d out of range", x)
	}
	return v.locals[x]
}

func (v *funcVal) global(x uint32) GlobalType {
	if int(x) >= v.nGlobals {
		v.fail("global index %d out of range", x)
	}
	return v.c.globals[x]
}

func (v *funcVal) needMem() {
	if v.c.numMem == 0 {
		v.fail("memory instruction without a memory")
	}
}

func (v *funcVal) memIndex() {
	if b := v.byte(); b != 0 {
		v.fail("memory index %d is outside the P1 feature set", b)
	}
	v.needMem()
}

func (v *funcVal) dataIndex(d uint32) {
	if !v.c.m.HasDataCount {
		v.fail("data index used without a data count section")
	}
	if int(d) >= len(v.c.m.Data) {
		v.fail("data index %d out of range", d)
	}
}

func (v *funcVal) blockType() ([]ValType, []ValType) {
	b, err := v.r.peek()
	v.check(err)
	switch {
	case b == 0x40:
		v.r.pos++
		return nil, nil
	case b >= 0x63 && b <= 0x7F:
		return nil, []ValType{v.valType()}
	}
	x, err := v.r.s33()
	v.check(err)
	if x < 0 || int(x) >= len(v.c.types) || v.c.types[x].Comp.Kind != CompFunc {
		v.fail("invalid block type index %d", x)
	}
	ft := v.c.types[x].Comp
	return ft.Params, ft.Results
}

func constOp(op byte) bool {
	switch op {
	case OpI32Const, OpI64Const, OpF32Const, OpF64Const, OpRefNull, OpGlobalGet,
		OpI32Add, OpI32Sub, OpI32Mul, OpI64Add, OpI64Sub, OpI64Mul, OpEnd, OpPrefixGC:
		return true
	}
	return false
}

func constGC(sub uint32) bool {
	switch sub {
	case GCStructNew, GCStructNewDefault, GCArrayNew, GCArrayNewDefault, GCArrayNewFixed, GCRefI31:
		return true
	}
	return false
}

// step validates one instruction; it reports whether the outermost frame ended.
func (v *funcVal) step(op byte) bool {
	if v.constMode && !constOp(op) {
		v.fail("instruction %#x is not a constant instruction", op)
	}
	switch {
	case op >= OpI32Load && op <= OpI64Store32:
		v.memAccess(op)
		return false
	case op >= OpI32Eqz && op <= OpI64Extend32S:
		params, result := numSig(op)
		v.popsExpect(params)
		v.push(result)
		return false
	}
	switch op {
	case OpUnreachable:
		v.setUnreachable()
	case OpNop:
	case OpBlock, OpLoop:
		params, results := v.blockType()
		v.popsExpect(params)
		v.pushCtrl(op, params, results)
	case OpIf:
		params, results := v.blockType()
		v.popExpect(I32)
		v.popsExpect(params)
		v.pushCtrl(op, params, results)
	case OpElse:
		f := v.popCtrl()
		if f.op != OpIf {
			v.fail("else without if")
		}
		v.pushCtrl(OpElse, f.params, f.results)
	case OpEnd:
		f := v.popCtrl()
		if f.op == OpIf {
			if len(f.params) != len(f.results) {
				v.fail("if without else must not change the stack types")
			}
			for i := range f.params {
				if !v.c.subVal(f.params[i], f.results[i]) {
					v.fail("if without else must not change the stack types")
				}
			}
		}
		v.pushes(f.results)
		return len(v.ctrls) == 0
	case OpBr:
		v.popsExpect(v.label(v.u32()))
		v.setUnreachable()
	case OpBrIf:
		ts := v.label(v.u32())
		v.popExpect(I32)
		v.popsExpect(ts)
		v.pushes(ts)
	case OpBrTable:
		v.brTable()
	case OpReturn:
		v.popsExpect(v.results)
		v.setUnreachable()
	case OpCall:
		x := v.u32()
		if int(x) >= len(v.c.funcs) {
			v.fail("function index %d out of range", x)
		}
		ft := v.c.types[v.c.funcs[x]].Comp
		v.popsExpect(ft.Params)
		v.pushes(ft.Results)
	case OpDrop:
		v.pop()
	case OpSelect:
		v.selectUntyped()
	case OpSelectT:
		if v.u32() != 1 {
			v.fail("typed select needs exactly one type")
		}
		t := v.valType()
		v.popExpect(I32)
		v.popExpect(t)
		v.popExpect(t)
		v.push(t)
	case OpLocalGet:
		v.push(v.local(v.u32()))
	case OpLocalSet:
		v.popExpect(v.local(v.u32()))
	case OpLocalTee:
		t := v.local(v.u32())
		v.popExpect(t)
		v.push(t)
	case OpGlobalGet:
		g := v.global(v.u32())
		if v.constMode && g.Mutable {
			v.fail("constant expressions cannot read mutable globals")
		}
		v.push(g.Type)
	case OpGlobalSet:
		x := v.u32()
		g := v.global(x)
		if !g.Mutable {
			v.fail("global %d is immutable", x)
		}
		v.popExpect(g.Type)
	case OpMemorySize:
		v.memIndex()
		v.push(I32)
	case OpMemoryGrow:
		v.memIndex()
		v.popExpect(I32)
		v.push(I32)
	case OpI32Const:
		_, err := v.r.s32()
		v.check(err)
		v.push(I32)
	case OpI64Const:
		_, err := v.r.s64()
		v.check(err)
		v.push(I64)
	case OpF32Const:
		v.skip(4)
		v.push(F32)
	case OpF64Const:
		v.skip(8)
		v.push(F64)
	case OpRefNull:
		v.push(RefNull(v.heap()))
	case OpRefIsNull:
		t := v.pop()
		if t.Kind != kindUnknown && !t.IsRef() {
			v.fail("ref.is_null needs a reference, found %s", t)
		}
		v.push(I32)
	case OpRefEq:
		v.popExpect(RefNull(HeapEq))
		v.popExpect(RefNull(HeapEq))
		v.push(I32)
	case OpPrefixGC:
		v.gcOp(v.u32())
	case OpPrefixMisc:
		v.miscOp(v.u32())
	default:
		v.fail("opcode %#x is outside the P1 feature set", op)
	}
	return false
}

func (v *funcVal) brTable() {
	n := v.u32()
	if int(n) > len(v.r.b)-v.r.pos {
		v.fail("br_table length %d exceeds the body", n)
	}
	labels := make([]uint32, n)
	for i := range labels {
		labels[i] = v.u32()
	}
	def := v.u32()
	v.popExpect(I32)
	dts := v.label(def)
	for _, l := range labels {
		ts := v.label(l)
		if len(ts) != len(dts) {
			v.fail("br_table targets have different arities")
		}
		v.pushes(v.popsExpect(ts))
	}
	v.popsExpect(dts)
	v.setUnreachable()
}

func (v *funcVal) selectUntyped() {
	v.popExpect(I32)
	t1 := v.pop()
	t2 := v.pop()
	if t1.IsRef() || t2.IsRef() {
		v.fail("select without a type cannot take references")
	}
	if t1.Kind != kindUnknown && t2.Kind != kindUnknown && t1.Kind != t2.Kind {
		v.fail("select operands differ: %s and %s", t2, t1)
	}
	if t1.Kind == kindUnknown {
		v.push(t2)
		return
	}
	v.push(t1)
}

func memSig(op byte) (ValType, uint32, bool) {
	switch op {
	case OpI32Load:
		return I32, 2, false
	case OpI64Load:
		return I64, 3, false
	case OpF32Load:
		return F32, 2, false
	case OpF64Load:
		return F64, 3, false
	case OpI32Load8S, OpI32Load8U:
		return I32, 0, false
	case OpI32Load16S, OpI32Load16U:
		return I32, 1, false
	case OpI64Load8S, OpI64Load8U:
		return I64, 0, false
	case OpI64Load16S, OpI64Load16U:
		return I64, 1, false
	case OpI64Load32S, OpI64Load32U:
		return I64, 2, false
	case OpI32Store:
		return I32, 2, true
	case OpI64Store:
		return I64, 3, true
	case OpF32Store:
		return F32, 2, true
	case OpF64Store:
		return F64, 3, true
	case OpI32Store8:
		return I32, 0, true
	case OpI32Store16:
		return I32, 1, true
	case OpI64Store8:
		return I64, 0, true
	case OpI64Store16:
		return I64, 1, true
	}
	return I64, 2, true
}

func (v *funcVal) memAccess(op byte) {
	t, natural, store := memSig(op)
	align := v.u32()
	v.u32()
	if align >= 64 {
		v.fail("multiple memories are outside the P1 feature set")
	}
	if align > natural {
		v.fail("alignment %d exceeds natural alignment %d", align, natural)
	}
	v.needMem()
	if store {
		v.popExpect(t)
		v.popExpect(I32)
		return
	}
	v.popExpect(I32)
	v.push(t)
}

// numSig returns the signature of a numeric opcode in 0x45..0xC4.
func numSig(op byte) ([]ValType, ValType) {
	un := func(a, r ValType) ([]ValType, ValType) { return []ValType{a}, r }
	bin := func(a, r ValType) ([]ValType, ValType) { return []ValType{a, a}, r }
	switch {
	case op == OpI32Eqz:
		return un(I32, I32)
	case op <= OpI32GeU:
		return bin(I32, I32)
	case op == OpI64Eqz:
		return un(I64, I32)
	case op <= OpI64GeU:
		return bin(I64, I32)
	case op <= OpF32Ge:
		return bin(F32, I32)
	case op <= OpF64Ge:
		return bin(F64, I32)
	case op <= OpI32Popcnt:
		return un(I32, I32)
	case op <= OpI32Rotr:
		return bin(I32, I32)
	case op <= OpI64Popcnt:
		return un(I64, I64)
	case op <= OpI64Rotr:
		return bin(I64, I64)
	case op <= OpF32Sqrt:
		return un(F32, F32)
	case op <= OpF32Copysign:
		return bin(F32, F32)
	case op <= OpF64Sqrt:
		return un(F64, F64)
	case op <= OpF64Copysign:
		return bin(F64, F64)
	case op == OpI32WrapI64:
		return un(I64, I32)
	case op <= OpI32TruncF32U:
		return un(F32, I32)
	case op <= OpI32TruncF64U:
		return un(F64, I32)
	case op <= OpI64ExtendI32U:
		return un(I32, I64)
	case op <= OpI64TruncF32U:
		return un(F32, I64)
	case op <= OpI64TruncF64U:
		return un(F64, I64)
	case op <= OpF32ConvertI32U:
		return un(I32, F32)
	case op <= OpF32ConvertI64U:
		return un(I64, F32)
	case op == OpF32DemoteF64:
		return un(F64, F32)
	case op <= OpF64ConvertI32U:
		return un(I32, F64)
	case op <= OpF64ConvertI64U:
		return un(I64, F64)
	case op == OpF64PromoteF32:
		return un(F32, F64)
	case op == OpI32ReinterpretF32:
		return un(F32, I32)
	case op == OpI64ReinterpretF64:
		return un(F64, I64)
	case op == OpF32ReinterpretI32:
		return un(I32, F32)
	case op == OpF64ReinterpretI64:
		return un(I64, F64)
	case op <= OpI32Extend16S:
		return un(I32, I32)
	}
	return un(I64, I64)
}

func (v *funcVal) miscOp(sub uint32) {
	switch sub {
	case MiscI32TruncSatF32S, MiscI32TruncSatF32U:
		v.popExpect(F32)
		v.push(I32)
	case MiscI32TruncSatF64S, MiscI32TruncSatF64U:
		v.popExpect(F64)
		v.push(I32)
	case MiscI64TruncSatF32S, MiscI64TruncSatF32U:
		v.popExpect(F32)
		v.push(I64)
	case MiscI64TruncSatF64S, MiscI64TruncSatF64U:
		v.popExpect(F64)
		v.push(I64)
	case MiscMemoryInit:
		v.dataIndex(v.u32())
		v.memIndex()
		v.popsExpect([]ValType{I32, I32, I32})
	case MiscDataDrop:
		v.dataIndex(v.u32())
	case MiscMemoryCopy:
		v.memIndex()
		v.memIndex()
		v.popsExpect([]ValType{I32, I32, I32})
	case MiscMemoryFill:
		v.memIndex()
		v.popsExpect([]ValType{I32, I32, I32})
	default:
		v.fail("misc instruction %d is outside the P1 feature set", sub)
	}
}
```

File: `internal/wasbas/wasm/validate_gc.go`
```go
package wasm

// GC instruction typing for funcVal: struct and array access, ref.test/ref.cast,
// br_on_cast(_fail), ref.i31 and i31.get. Split from validate_func.go to keep both
// files under the 800-line budget (Part 0 §11).

func (v *funcVal) typeOf(x uint32, kind CompKind) CompType {
	if int(x) >= len(v.c.types) {
		v.fail("type index %d out of range", x)
	}
	c := v.c.types[x].Comp
	if c.Kind != kind {
		v.fail("type %d has the wrong composite kind", x)
	}
	return c
}

func (v *funcVal) field() (uint32, FieldType) {
	x := v.u32()
	st := v.typeOf(x, CompStruct)
	f := v.u32()
	if int(f) >= len(st.Fields) {
		v.fail("field index %d out of range for type %d", f, x)
	}
	return x, st.Fields[f]
}

func (v *funcVal) array() (uint32, FieldType) {
	x := v.u32()
	return x, v.typeOf(x, CompArray).Elem
}

func (v *funcVal) mutArray() (uint32, FieldType) {
	x, e := v.array()
	if !e.Mutable {
		v.fail("array type %d is immutable", x)
	}
	return x, e
}

// topOf returns the top heap type of h's hierarchy.
func (v *funcVal) topOf(h HeapType) HeapType {
	if h.Concrete() {
		if v.c.types[h].Comp.Kind == CompFunc {
			return HeapFunc
		}
		return HeapAny
	}
	switch h {
	case HeapFunc, HeapNoFunc:
		return HeapFunc
	case HeapExtern, HeapNoExtern:
		return HeapExtern
	}
	return HeapAny
}

func (v *funcVal) gcOp(sub uint32) {
	if v.constMode && !constGC(sub) {
		v.fail("GC instruction %d is not a constant instruction", sub)
	}
	switch sub {
	case GCStructNew:
		x := v.u32()
		st := v.typeOf(x, CompStruct)
		for i := len(st.Fields) - 1; i >= 0; i-- {
			v.popExpect(st.Fields[i].Type.Unpacked())
		}
		v.push(Ref(HeapType(x)))
	case GCStructNewDefault:
		x := v.u32()
		for _, f := range v.typeOf(x, CompStruct).Fields {
			if !f.Type.IsPacked() && !f.Type.Defaultable() {
				v.fail("struct.new_default needs defaultable fields")
			}
		}
		v.push(Ref(HeapType(x)))
	case GCStructGet, GCStructGetS, GCStructGetU:
		x, f := v.field()
		if f.Type.IsPacked() != (sub != GCStructGet) {
			v.fail("struct.get variant does not match the field storage type")
		}
		v.popExpect(RefNull(HeapType(x)))
		v.push(f.Type.Unpacked())
	case GCStructSet:
		x, f := v.field()
		if !f.Mutable {
			v.fail("struct field is immutable")
		}
		v.popExpect(f.Type.Unpacked())
		v.popExpect(RefNull(HeapType(x)))
	case GCArrayNew:
		x, e := v.array()
		v.popExpect(I32)
		v.popExpect(e.Type.Unpacked())
		v.push(Ref(HeapType(x)))
	case GCArrayNewDefault:
		x, e := v.array()
		if !e.Type.IsPacked() && !e.Type.Defaultable() {
			v.fail("array.new_default needs a defaultable element type")
		}
		v.popExpect(I32)
		v.push(Ref(HeapType(x)))
	case GCArrayNewFixed:
		x, e := v.array()
		n := v.u32()
		if n > 10000 {
			v.fail("array.new_fixed length %d exceeds 10000", n)
		}
		for i := uint32(0); i < n; i++ {
			v.popExpect(e.Type.Unpacked())
		}
		v.push(Ref(HeapType(x)))
	case GCArrayNewData:
		x, e := v.array()
		v.dataIndex(v.u32())
		if e.Type.IsRef() {
			v.fail("array.new_data needs a numeric element type")
		}
		v.popExpect(I32)
		v.popExpect(I32)
		v.push(Ref(HeapType(x)))
	case GCArrayGet, GCArrayGetS, GCArrayGetU:
		x, e := v.array()
		if e.Type.IsPacked() != (sub != GCArrayGet) {
			v.fail("array.get variant does not match the element storage type")
		}
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
		v.push(e.Type.Unpacked())
	case GCArraySet:
		x, e := v.mutArray()
		v.popExpect(e.Type.Unpacked())
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
	case GCArrayLen:
		v.popExpect(RefNull(HeapArray))
		v.push(I32)
	case GCArrayFill:
		x, e := v.mutArray()
		v.popExpect(I32)
		v.popExpect(e.Type.Unpacked())
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
	case GCArrayCopy:
		dx, de := v.mutArray()
		sx, se := v.array()
		if !v.c.subStorage(se.Type, de.Type) {
			v.fail("array.copy element types do not match")
		}
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(sx)))
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(dx)))
	case GCArrayInitData:
		x, e := v.mutArray()
		v.dataIndex(v.u32())
		if e.Type.IsRef() {
			v.fail("array.init_data needs a numeric element type")
		}
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(I32)
		v.popExpect(RefNull(HeapType(x)))
	case GCRefTest, GCRefTestNull, GCRefCast, GCRefCastNull:
		h := v.heap()
		v.popExpect(RefNull(v.topOf(h)))
		switch sub {
		case GCRefTest, GCRefTestNull:
			v.push(I32)
		case GCRefCast:
			v.push(Ref(h))
		default:
			v.push(RefNull(h))
		}
	case GCBrOnCast, GCBrOnCastFail:
		v.brOnCast(sub == GCBrOnCastFail)
	case GCRefI31:
		v.popExpect(I32)
		v.push(Ref(HeapI31))
	case GCI31GetS, GCI31GetU:
		v.popExpect(RefNull(HeapI31))
		v.push(I32)
	default:
		v.fail("GC instruction %d is outside the P1 feature set", sub)
	}
}

func (v *funcVal) brOnCast(onFail bool) {
	flags := v.byte()
	if flags > 3 {
		v.fail("invalid br_on_cast flags %#x", flags)
	}
	l := v.u32()
	h1 := v.heap()
	h2 := v.heap()
	rt1 := ValType{Kind: KindRef, Nullable: flags&1 != 0, Heap: h1}
	rt2 := ValType{Kind: KindRef, Nullable: flags&2 != 0, Heap: h2}
	if !v.c.subVal(rt2, rt1) {
		v.fail("br_on_cast target type is not a subtype of the source type")
	}
	diff := ValType{Kind: KindRef, Nullable: rt1.Nullable && !rt2.Nullable, Heap: h1}
	ts := v.label(l)
	if len(ts) == 0 {
		v.fail("br_on_cast label carries no values")
	}
	last := len(ts) - 1
	branch, rest := rt2, diff
	if onFail {
		branch, rest = diff, rt2
	}
	if !v.c.subVal(branch, ts[last]) {
		v.fail("br_on_cast target does not match the label type %s", ts[last])
	}
	v.popExpect(rt1)
	v.pushes(v.popsExpect(ts[:last]))
	v.push(rest)
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/wasm/ -count=1
gofmt -l internal/wasbas/wasm
go vet ./internal/wasbas/wasm/
```
Expected: `ok  	aurago/internal/wasbas/wasm`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wasm function-body validator with GC typing" -- internal/wasbas/wasm/validate_func.go internal/wasbas/wasm/validate_gc.go internal/wasbas/wasm/validate_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/wasm` may appear.

---

### Task C5: resume call graph and may-suspend analysis

**Files:**
- Create: `internal/wasbas/resume/callgraph.go`
- Test: `internal/wasbas/resume/resume_test.go`

This task adds the analyses that `resume.Lower` (Task C7) runs first:
- `pruneUnreachable` drops every function `$main` cannot reach and renumbers `Func.Index`. The pruning guarantees that whenever any function is resumable, `$main` is resumable too, with at least one resume point.
- `buildCallGraph` builds the direct call graph with Tarjan SCCs, which come out callees-first.
- `recursive` reports whether a function is in an SCC of size above 1 or calls itself.
- `maySuspend` computes the spec §5.1 fixpoint over SCCs. Its sources are suspending `call.host` values; fuel checks become such values in C6 before the analysis runs.

P1 has no indirect calls.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/resume/resume_test.go`
```go
package resume

import (
	"reflect"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

func constI32(b *ir.Block, x int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = x
	return v
}

func call(b *ir.Block, f *ir.Func, args ...*ir.Value) *ir.Value {
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := b.NewValue(ir.OpCall, t, args...)
	v.Func = f
	return v
}

func callHost(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = name
	return v
}

func funcNames(m *ir.Module) []string {
	var out []string
	for _, f := range m.Funcs {
		out = append(out, f.Name)
	}
	return out
}

// callGraphModule: $main -> A, C; A <-> B (B sleeps); C -> E; E -> E; D sleeps but is unreachable.
func callGraphModule() *ir.Module {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	fa := m.NewFunc("A", ir.FuncUser, nil, nil)
	fb := m.NewFunc("B", ir.FuncUser, nil, nil)
	fc := m.NewFunc("C", ir.FuncUser, nil, nil)
	fd := m.NewFunc("D", ir.FuncUser, nil, nil)
	fe := m.NewFunc("E", ir.FuncUser, nil, nil)
	call(main.Entry(), fa)
	call(main.Entry(), fc)
	main.Entry().SetReturn()
	call(fa.Entry(), fb)
	fa.Entry().SetReturn()
	call(fb.Entry(), fa)
	callHost(m, fb.Entry(), "wb.sleep", ir.Void, constI32(fb.Entry(), 1))
	fb.Entry().SetReturn()
	call(fc.Entry(), fe)
	fc.Entry().SetReturn()
	callHost(m, fd.Entry(), "wb.sleep", ir.Void, constI32(fd.Entry(), 5))
	fd.Entry().SetReturn()
	call(fe.Entry(), fe)
	fe.Entry().SetReturn()
	return m
}

func TestPruneUnreachable(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	want := []string{"$main", "A", "B", "C", "E"}
	if got := funcNames(m); !reflect.DeepEqual(got, want) {
		t.Fatalf("funcs after pruning = %v, want %v", got, want)
	}
	for i, f := range m.Funcs {
		if f.Index != i {
			t.Errorf("%s has Index %d, want %d", f.Name, f.Index, i)
		}
	}
	if m.Entry != m.Funcs[0] {
		t.Fatal("entry function moved")
	}
}

func TestCallGraphAndMaySuspend(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	g := buildCallGraph(m)
	ms := maySuspend(m, g)
	if want := []bool{true, true, true, false, false}; !reflect.DeepEqual(ms, want) {
		t.Errorf("maySuspend = %v, want %v", ms, want)
	}
	var rec []bool
	for i := range m.Funcs {
		rec = append(rec, g.recursive(i))
	}
	if want := []bool{false, true, true, false, true}; !reflect.DeepEqual(rec, want) {
		t.Errorf("recursive = %v, want %v", rec, want)
	}
	if g.sccOf[1] != g.sccOf[2] {
		t.Error("A and B are not in one SCC")
	}
	pos := map[int]int{}
	for i, comp := range g.sccs {
		for _, f := range comp {
			pos[f] = i
		}
	}
	if !(pos[4] < pos[3] && pos[3] < pos[0] && pos[1] < pos[0]) {
		t.Errorf("SCCs are not callees-first: %v", g.sccs)
	}
}

func TestSuspendingHostDetection(t *testing.T) {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
	s.AuxInt = int64(m.AddString([]uint16{'h', 'i'}))
	p := callHost(m, b, "wb.print_str", ir.Void, s)
	in := callHost(m, b, "wb.input_line", ir.Ref(m.StrType()))
	b.SetReturn()
	if isSuspendingHost(m, p) {
		t.Error("wb.print_str reported as suspending")
	}
	if !isSuspendingHost(m, in) {
		t.Error("wb.input_line not reported as suspending")
	}
	if !directSuspends(m, main) {
		t.Error("directSuspends($main) = false")
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/resume/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: pruneUnreachable` / `undefined: buildCallGraph`. If the directory has no non-test file yet, the message is `no non-test Go files`.

- [ ] **Step 3: Implement the call graph and may-suspend analysis**

File: `internal/wasbas/resume/callgraph.go`
```go
// Package resume lowers L1 (or L0 for the Debug profile) to L2: may-suspend
// analysis over the call graph, fuel insertion, frame layout and the
// unwind/rewind rewrite of Part 0 section 5.4.
package resume

import "aurago/internal/wasbas/ir"

// callGraph is the direct call graph of a module (P1 has no indirect calls).
// Function numbers are positions in m.Funcs (equal to Func.Index after renumber).
// sccs lists the strongly connected components callees-first (Tarjan order).
type callGraph struct {
	callees [][]int
	sccOf   []int
	sccs    [][]int
	selfRec []bool
}

// renumber makes Func.Index equal to the position in m.Funcs.
func renumber(m *ir.Module) {
	for i, f := range m.Funcs {
		f.Index = i
	}
}

// pruneUnreachable removes every function that m.Entry cannot reach through
// direct calls and renumbers the rest.
func pruneUnreachable(m *ir.Module) {
	renumber(m)
	reach := make([]bool, len(m.Funcs))
	var work []*ir.Func
	mark := func(f *ir.Func) {
		if f != nil && !reach[f.Index] {
			reach[f.Index] = true
			work = append(work, f)
		}
	}
	mark(m.Entry)
	for len(work) > 0 {
		f := work[len(work)-1]
		work = work[:len(work)-1]
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpCall {
					mark(v.Func)
				}
			}
		}
	}
	var kept []*ir.Func
	for _, f := range m.Funcs {
		if reach[f.Index] {
			kept = append(kept, f)
		}
	}
	m.Funcs = kept
	renumber(m)
}

func buildCallGraph(m *ir.Module) *callGraph {
	renumber(m)
	n := len(m.Funcs)
	g := &callGraph{callees: make([][]int, n), sccOf: make([]int, n), selfRec: make([]bool, n)}
	for _, f := range m.Funcs {
		seen := map[int]bool{}
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCall || v.Func == nil {
					continue
				}
				t := v.Func.Index
				if t == f.Index {
					g.selfRec[f.Index] = true
				}
				if !seen[t] {
					seen[t] = true
					g.callees[f.Index] = append(g.callees[f.Index], t)
				}
			}
		}
	}
	g.tarjan(n)
	return g
}

func (g *callGraph) tarjan(n int) {
	index := make([]int, n)
	low := make([]int, n)
	onStack := make([]bool, n)
	for i := range index {
		index[i] = -1
	}
	var stack []int
	next := 0
	var visit func(v int)
	visit = func(v int) {
		index[v] = next
		low[v] = next
		next++
		stack = append(stack, v)
		onStack[v] = true
		for _, w := range g.callees[v] {
			if index[w] < 0 {
				visit(w)
				low[v] = min(low[v], low[w])
			} else if onStack[w] {
				low[v] = min(low[v], index[w])
			}
		}
		if low[v] != index[v] {
			return
		}
		var comp []int
		for {
			w := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			onStack[w] = false
			g.sccOf[w] = len(g.sccs)
			comp = append(comp, w)
			if w == v {
				break
			}
		}
		g.sccs = append(g.sccs, comp)
	}
	for v := 0; v < n; v++ {
		if index[v] < 0 {
			visit(v)
		}
	}
}

// recursive reports whether function f can call itself, directly or through its SCC.
func (g *callGraph) recursive(f int) bool {
	return g.selfRec[f] || len(g.sccs[g.sccOf[f]]) > 1
}

// isSuspendingHost reports whether v is a call of a suspending host import.
func isSuspendingHost(m *ir.Module, v *ir.Value) bool {
	if v.Op != ir.OpCallHost || v.AuxInt < 0 || int(v.AuxInt) >= len(m.Hosts) {
		return false
	}
	return m.Hosts[v.AuxInt].Suspends
}

// directSuspends reports whether f contains a suspending host call.
func directSuspends(m *ir.Module, f *ir.Func) bool {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if isSuspendingHost(m, v) {
				return true
			}
		}
	}
	return false
}

// maySuspend computes, per function, whether it can reach a suspend source
// (spec section 5.1). SCCs come callees-first, so each callee outside the
// current SCC is already final.
func maySuspend(m *ir.Module, g *callGraph) []bool {
	ms := make([]bool, len(m.Funcs))
	for _, comp := range g.sccs {
		flag := false
		for _, f := range comp {
			if directSuspends(m, m.Funcs[f]) {
				flag = true
			}
			for _, c := range g.callees[f] {
				if ms[c] {
					flag = true
				}
			}
		}
		for _, f := range comp {
			ms[f] = flag
		}
	}
	return ms
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/resume/ -count=1
gofmt -l internal/wasbas/resume
go vet ./internal/wasbas/resume/
```
Expected: `ok  	aurago/internal/wasbas/resume`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): resume call graph, SCCs and may-suspend analysis" -- internal/wasbas/resume/callgraph.go internal/wasbas/resume/resume_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/resume` may appear.

### Task C6: fuel insertion and liveness

**Files:**
- Create: `internal/wasbas/resume/fuel.go`
- Create: `internal/wasbas/resume/liveness.go`
- Modify (complete rewrite, keeps every C5 test): `internal/wasbas/resume/resume_test.go`

**Fuel (spec §5.6, header decision 6).** Fuel checks are inserted only in Debug and IDE-Run, and only into `FuncUser` and `FuncMain` functions.
- **Back-edges.** A back-edge is any DFS edge u→h where h is still on the DFS stack. Every cycle has at least one, including irreducible ones. Each back-edge is split by a new check block C: `c = fuel.dec 1; if c then Slow() else h(args)`. Slow is `call.host wb.slice()` (typed void at L0/L1) followed by `jump h(args)`.
- **Recursive functions.** The same check goes at the entry of every function in a recursive SCC: the entry's values and terminator move into a new body block.

Every function that gets a check now contains a suspending call, so may-suspend analysis makes it resumable. C7's rewrite then turns `wb.slice` into an ordinary host resume point that has no fetch.

**Liveness.**
- Values are tracked only if they are non-void, non-tuple block params or values. Each gets a dense index in block order.
- Block parameters are defined at block start, and edge args are uses at the end of the predecessor.
- `after(b, j)` returns the values live right after `b.Values[j]`, excluding that value, in index order. These are the L_k sets of the frame layout.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/resume/resume_test.go`
```go
package resume

import (
	"reflect"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

func constI32(b *ir.Block, x int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = x
	return v
}

func call(b *ir.Block, f *ir.Func, args ...*ir.Value) *ir.Value {
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := b.NewValue(ir.OpCall, t, args...)
	v.Func = f
	return v
}

func callHost(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = name
	return v
}

func funcNames(m *ir.Module) []string {
	var out []string
	for _, f := range m.Funcs {
		out = append(out, f.Name)
	}
	return out
}

// callGraphModule: $main -> A, C; A <-> B (B sleeps); C -> E; E -> E; D sleeps but is unreachable.
func callGraphModule() *ir.Module {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	fa := m.NewFunc("A", ir.FuncUser, nil, nil)
	fb := m.NewFunc("B", ir.FuncUser, nil, nil)
	fc := m.NewFunc("C", ir.FuncUser, nil, nil)
	fd := m.NewFunc("D", ir.FuncUser, nil, nil)
	fe := m.NewFunc("E", ir.FuncUser, nil, nil)
	call(main.Entry(), fa)
	call(main.Entry(), fc)
	main.Entry().SetReturn()
	call(fa.Entry(), fb)
	fa.Entry().SetReturn()
	call(fb.Entry(), fa)
	callHost(m, fb.Entry(), "wb.sleep", ir.Void, constI32(fb.Entry(), 1))
	fb.Entry().SetReturn()
	call(fc.Entry(), fe)
	fc.Entry().SetReturn()
	callHost(m, fd.Entry(), "wb.sleep", ir.Void, constI32(fd.Entry(), 5))
	fd.Entry().SetReturn()
	call(fe.Entry(), fe)
	fe.Entry().SetReturn()
	return m
}

func TestPruneUnreachable(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	want := []string{"$main", "A", "B", "C", "E"}
	if got := funcNames(m); !reflect.DeepEqual(got, want) {
		t.Fatalf("funcs after pruning = %v, want %v", got, want)
	}
	for i, f := range m.Funcs {
		if f.Index != i {
			t.Errorf("%s has Index %d, want %d", f.Name, f.Index, i)
		}
	}
	if m.Entry != m.Funcs[0] {
		t.Fatal("entry function moved")
	}
}

func TestCallGraphAndMaySuspend(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	g := buildCallGraph(m)
	ms := maySuspend(m, g)
	if want := []bool{true, true, true, false, false}; !reflect.DeepEqual(ms, want) {
		t.Errorf("maySuspend = %v, want %v", ms, want)
	}
	var rec []bool
	for i := range m.Funcs {
		rec = append(rec, g.recursive(i))
	}
	if want := []bool{false, true, true, false, true}; !reflect.DeepEqual(rec, want) {
		t.Errorf("recursive = %v, want %v", rec, want)
	}
	if g.sccOf[1] != g.sccOf[2] {
		t.Error("A and B are not in one SCC")
	}
	pos := map[int]int{}
	for i, comp := range g.sccs {
		for _, f := range comp {
			pos[f] = i
		}
	}
	if !(pos[4] < pos[3] && pos[3] < pos[0] && pos[1] < pos[0]) {
		t.Errorf("SCCs are not callees-first: %v", g.sccs)
	}
}

func TestSuspendingHostDetection(t *testing.T) {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
	s.AuxInt = int64(m.AddString([]uint16{'h', 'i'}))
	p := callHost(m, b, "wb.print_str", ir.Void, s)
	in := callHost(m, b, "wb.input_line", ir.Ref(m.StrType()))
	b.SetReturn()
	if isSuspendingHost(m, p) {
		t.Error("wb.print_str reported as suspending")
	}
	if !isSuspendingHost(m, in) {
		t.Error("wb.input_line not reported as suspending")
	}
	if !directSuspends(m, main) {
		t.Error("directSuspends($main) = false")
	}
}

// loopModule: b0: jump b1(0); b1(i): c = lt i, 10; if c then b2 else b3; b2: i2 = add i, 1; jump b1(i2); b3: return.
func loopModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("loop")
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	b3 := f.NewBlock()
	b0.SetJump(b1, constI32(b0, 0))
	i := b1.AddParam(ir.I32)
	c := b1.NewValue(ir.OpLt, ir.I32, i, constI32(b1, 10))
	b1.SetIf(c, ir.Edge{To: b2}, ir.Edge{To: b3})
	i2 := b2.NewValue(ir.OpAdd, ir.I32, i, constI32(b2, 1))
	b2.SetJump(b1, i2)
	b3.SetReturn()
	return m, f
}

func TestBackEdgeFuel(t *testing.T) {
	m, f := loopModule()
	b1, b2 := f.Blocks[1], f.Blocks[2]
	i2 := b2.Values[1]
	if n := insertBackEdgeFuel(m, f); n != 1 {
		t.Fatalf("insertBackEdgeFuel = %d, want 1", n)
	}
	c := b2.Term.Succs[0].To
	if len(b2.Term.Succs[0].Args) != 0 || len(c.Values) != 1 || c.Values[0].Op != ir.OpFuelDec || c.Values[0].AuxInt != fuelWeight {
		t.Fatalf("check block is not a single fuel.dec: %s", ir.PrintFunc(m, f))
	}
	if c.Term.Kind != ir.TermIf || c.Term.Succs[1].To != b1 || len(c.Term.Succs[1].Args) != 1 || c.Term.Succs[1].Args[0] != i2 {
		t.Fatalf("check block does not continue at the loop header: %s", ir.PrintFunc(m, f))
	}
	slow := c.Term.Succs[0].To
	sl := slow.Values[0]
	if sl.Op != ir.OpCallHost || sl.Sym != "wb.slice" || sl.Type.Kind != ir.KVoid || !m.Hosts[sl.AuxInt].Suspends {
		t.Fatalf("slow block does not call wb.slice: %s", ir.PrintFunc(m, f))
	}
	if slow.Term.Kind != ir.TermJump || slow.Term.Succs[0].To != b1 || slow.Term.Succs[0].Args[0] != i2 {
		t.Fatalf("slow block does not continue at the loop header: %s", ir.PrintFunc(m, f))
	}
	if len(b1.Preds) != 3 {
		t.Errorf("loop header has %d preds, want 3", len(b1.Preds))
	}
	if n := len(backEdges(f)); n != 2 {
		t.Errorf("after insertion %d back-edges, want 2 (check and slow block)", n)
	}
}

func TestEntryFuel(t *testing.T) {
	m := ir.NewModule("rec")
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	entry := f.Entry()
	p := entry.Params[0]
	x := entry.NewValue(ir.OpAdd, ir.I32, p, p)
	entry.SetReturn(x)
	insertEntryFuel(m, f)
	if f.Entry() != entry || entry.Params[0] != p {
		t.Fatal("entry block or its params changed")
	}
	if len(entry.Values) != 1 || entry.Values[0].Op != ir.OpFuelDec || entry.Term.Kind != ir.TermIf {
		t.Fatalf("entry is not a fuel check: %s", ir.PrintFunc(m, f))
	}
	body := entry.Term.Succs[1].To
	if x.Block != body || body.Values[0] != x || body.Term.Kind != ir.TermReturn || body.Term.Args[0] != x {
		t.Fatalf("body block does not hold the old entry code: %s", ir.PrintFunc(m, f))
	}
	slow := entry.Term.Succs[0].To
	if slow.Values[0].Sym != "wb.slice" || slow.Term.Succs[0].To != body {
		t.Fatalf("slow block wrong: %s", ir.PrintFunc(m, f))
	}
}

func TestLiveness(t *testing.T) {
	m := ir.NewModule("live")
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	b3 := f.NewBlock()
	s := constI32(b0, 5)
	b0.SetJump(b1, constI32(b0, 0))
	i := b1.AddParam(ir.I32)
	x := b1.NewValue(ir.OpAdd, ir.I32, i, s)
	callHost(m, b1, "wb.sleep", ir.Void, x)
	c := b1.NewValue(ir.OpLt, ir.I32, x, s)
	b1.SetIf(c, ir.Edge{To: b2}, ir.Edge{To: b3})
	b2.SetJump(b1, x)
	b3.SetReturn()
	l := computeLiveness(f)
	if got, want := l.after(b1, 1), []*ir.Value{s, x}; !reflect.DeepEqual(got, want) {
		t.Errorf("live after sleep = %v, want [s x]", got)
	}
	if got, want := l.after(b1, 0), []*ir.Value{s}; !reflect.DeepEqual(got, want) {
		t.Errorf("live after add = %v, want [s]", got)
	}
	in1 := l.in[b1]
	if !in1.has(l.index[s]) || in1.has(l.index[i]) || in1.has(l.index[x]) {
		t.Error("live-in of the loop header must be exactly {s}")
	}
	if in2 := l.in[b2]; !in2.has(l.index[x]) || !in2.has(l.index[s]) {
		t.Error("live-in of the latch must contain x and s")
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/resume/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: insertBackEdgeFuel`, `undefined: computeLiveness`.

- [ ] **Step 3: Implement fuel insertion**

File: `internal/wasbas/resume/fuel.go`
```go
package resume

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// fuelWeight is the fuel cost of one back-edge or one recursive entry.
const fuelWeight = 1

// edgeRef names successor i of block b.
type edgeRef struct {
	b *ir.Block
	i int
}

// fuelled reports whether f gets fuel checks (never rtlib or generated code).
func fuelled(f *ir.Func) bool {
	return f.Kind == ir.FuncUser || f.Kind == ir.FuncMain
}

// backEdges lists every edge whose target is on the DFS stack when the edge
// is explored. Every cycle, reducible or not, contains at least one of them.
func backEdges(f *ir.Func) []edgeRef {
	if len(f.Blocks) == 0 {
		return nil
	}
	type frame struct {
		b *ir.Block
		i int
	}
	state := map[*ir.Block]int{f.Entry(): 1}
	stack := []frame{{f.Entry(), 0}}
	var out []edgeRef
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.i < len(top.b.Term.Succs) {
			b, i := top.b, top.i
			top.i++
			s := b.Term.Succs[i].To
			switch state[s] {
			case 0:
				state[s] = 1
				stack = append(stack, frame{s, 0})
			case 1:
				out = append(out, edgeRef{b, i})
			}
			continue
		}
		state[top.b] = 2
		stack = stack[:len(stack)-1]
	}
	return out
}

// fuelCheck fills the empty block c with "fuel.dec; if then slow else to(args)".
// The slow block calls wb.slice and then continues at to(args).
func fuelCheck(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value) {
	dec := c.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = fuelWeight
	slow := c.Func.NewBlock()
	h := host.Use(m, "wb.slice")
	sl := slow.NewValue(ir.OpCallHost, ir.Void)
	sl.AuxInt = int64(h.Index)
	sl.Sym = h.FullName()
	slow.SetJump(to, args...)
	c.SetIf(dec, ir.Edge{To: slow}, ir.Edge{To: to, Args: args})
}

// insertBackEdgeFuel splits every back-edge with a fuel check and returns how many it split.
func insertBackEdgeFuel(m *ir.Module, f *ir.Func) int {
	edges := backEdges(f)
	for _, e := range edges {
		old := e.b.Term.Succs[e.i]
		c := f.NewBlock()
		fuelCheck(m, c, old.To, old.Args)
		e.b.Term.Succs[e.i] = ir.Edge{To: c}
	}
	f.ComputePreds()
	return len(edges)
}

// insertEntryFuel puts a fuel check at the entry: the entry keeps its params,
// its values and terminator move to a new body block.
func insertEntryFuel(m *ir.Module, f *ir.Func) {
	entry := f.Entry()
	body := f.NewBlock()
	body.Values = entry.Values
	for _, v := range body.Values {
		v.Block = body
	}
	entry.Values = nil
	body.Term = entry.Term
	entry.Term = ir.Terminator{}
	fuelCheck(m, entry, body, nil)
	f.ComputePreds()
}
```

- [ ] **Step 4: Implement liveness**

File: `internal/wasbas/resume/liveness.go`
```go
package resume

import "aurago/internal/wasbas/ir"

type bitset []uint64

func newBitset(n int) bitset { return make(bitset, (n+63)/64) }

func (s bitset) set(i int) { s[i/64] |= 1 << (uint(i) % 64) }

func (s bitset) clear(i int) { s[i/64] &^= 1 << (uint(i) % 64) }

func (s bitset) has(i int) bool { return s[i/64]&(1<<(uint(i)%64)) != 0 }

func (s bitset) orWith(t bitset) {
	for i := range s {
		s[i] |= t[i]
	}
}

func (s bitset) equal(t bitset) bool {
	for i := range s {
		if s[i] != t[i] {
			return false
		}
	}
	return true
}

// liveness holds block live-in/live-out sets over the tracked values of one function.
type liveness struct {
	vals  []*ir.Value
	index map[*ir.Value]int
	in    map[*ir.Block]bitset
	out   map[*ir.Block]bitset
}

// tracked reports whether v can be live in a frame (not void, not a tuple).
func tracked(v *ir.Value) bool {
	return v != nil && v.Type.Kind != ir.KVoid && v.Type.Kind != ir.KTuple
}

func computeLiveness(f *ir.Func) *liveness {
	l := &liveness{index: map[*ir.Value]int{}, in: map[*ir.Block]bitset{}, out: map[*ir.Block]bitset{}}
	for _, b := range f.Blocks {
		for _, p := range b.Params {
			l.add(p)
		}
		for _, v := range b.Values {
			if tracked(v) {
				l.add(v)
			}
		}
	}
	n := len(l.vals)
	for _, b := range f.Blocks {
		l.in[b] = newBitset(n)
		l.out[b] = newBitset(n)
	}
	for changed := true; changed; {
		changed = false
		for i := len(f.Blocks) - 1; i >= 0; i-- {
			b := f.Blocks[i]
			out := newBitset(n)
			for _, e := range b.Term.Succs {
				out.orWith(l.in[e.To])
			}
			l.out[b] = out
			in := l.walk(b, out, nil)
			if !in.equal(l.in[b]) {
				l.in[b] = in
				changed = true
			}
		}
	}
	return l
}

func (l *liveness) add(v *ir.Value) {
	l.index[v] = len(l.vals)
	l.vals = append(l.vals, v)
}

func (l *liveness) use(live bitset, v *ir.Value) {
	if i, ok := l.index[v]; ok {
		live.set(i)
	}
}

// walk runs backward over b starting from out. visit(j, live) sees the set
// live right after b.Values[j]. The result is the live-in set (params removed).
func (l *liveness) walk(b *ir.Block, out bitset, visit func(j int, live bitset)) bitset {
	live := newBitset(len(l.vals))
	copy(live, out)
	if b.Term.Cond != nil {
		l.use(live, b.Term.Cond)
	}
	for _, a := range b.Term.Args {
		l.use(live, a)
	}
	for _, e := range b.Term.Succs {
		for _, a := range e.Args {
			l.use(live, a)
		}
	}
	for j := len(b.Values) - 1; j >= 0; j-- {
		v := b.Values[j]
		if visit != nil {
			visit(j, live)
		}
		if i, ok := l.index[v]; ok {
			live.clear(i)
		}
		for _, a := range v.Args {
			l.use(live, a)
		}
	}
	for _, p := range b.Params {
		live.clear(l.index[p])
	}
	return live
}

// after returns the values live right after b.Values[j], without that value, in index order.
func (l *liveness) after(b *ir.Block, j int) []*ir.Value {
	var out []*ir.Value
	l.walk(b, l.out[b], func(k int, live bitset) {
		if k != j {
			return
		}
		for i, v := range l.vals {
			if live.has(i) && v != b.Values[j] {
				out = append(out, v)
			}
		}
	})
	return out
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/resume/ -count=1
gofmt -l internal/wasbas/resume
go vet ./internal/wasbas/resume/
```
Expected: `ok  	aurago/internal/wasbas/resume`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): resume fuel insertion and liveness" -- internal/wasbas/resume/fuel.go internal/wasbas/resume/liveness.go internal/wasbas/resume/resume_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/resume` may appear.

---

### Task C7: frame layout, L2 rewrite, `Lower`, goldens and chaos tests

**Files:**
- Create: `internal/wasbas/resume/frames.go`
- Create: `internal/wasbas/resume/rewrite.go`
- Create: `internal/wasbas/resume/resume.go`
- Create: `internal/wasbas/resume/chaos_test.go`
- Modify (complete rewrite, keeps every C5/C6 test): `internal/wasbas/resume/resume_test.go`
- Create: `internal/wasbas/testdata/l2/sleep.l2.ir`, `internal/wasbas/testdata/l2/ask.l2.ir`
- Create: `internal/wasbas/testdata/l2/chaos_calls.bas`, `internal/wasbas/testdata/l2/chaos_input.bas`, `internal/wasbas/testdata/l2/chaos_loop.bas`

`Lower` runs these steps in order:
1. `pruneUnreachable`.
2. Back-edge fuel (Debug and IDE-Run).
3. Build the call graph.
4. Entry fuel for recursive functions.
5. `maySuspend`.
6. `rewriteFunc` for every may-suspend function.
7. Set `m.Level = L2` and `m.Profile = o.Profile`, then run `ir.Verify`.

`rewriteFunc` works per function:
1. **Tuples.** Remove unreachable blocks. Every tuple-typed `call` gets one `extract` per element right after it, and older extracts are redirected to these and deleted. After this, a tuple is never live across a resume point.
2. **Resume points and frame.** Resume points (RPs) are suspending `call.host` values and calls of may-suspend functions, numbered in block and value order; these numbers are the states. L_k = `after(b, j)` on the unchanged function. Slots are coloured greedily by type and interference (values in the same L_k interfere). Fields are `s0`, `s1`, … and the frame is named `frame_<name without $>`, with `_2`, `_3`, … appended on a collision.
3. **Phase A (split).** Each RP's block is split after the RP (after its extracts for tuple calls). The continuation J_k gets params for the logical results, and every use of a result is redirected to these params.
   - Host RP: the call's type becomes i32 status. The block ends with `if st then Sus_k() else Fetch_k()`, or `else J_k()` when the import has no fetch. Fetch_k is `r = call.host wb.<fetch>(); jump J_k(r)`.
   - User RP: the block ends with `c = mode.check 1; if c then Unw_k() else J_k(results)`.
4. **Phase B (fill).**
   - Sus_k = `mode.set 1` + save + return dummies. Unw_k = save + return dummies. A save is zeros for slots not in L_k, then `frame.save $F k(slots)`.
   - R = `frame.load`, `struct.get state`, `dispatch`.
   - S_k (ResumeState k) loads L_k with `struct.get`. Host S_k: `mode.set 0` and jump to Fetch_k or J_k. User S_k: re-issue the call with zero arguments, extract tuple elements, then `mode.check 1` and `if → Unw_k else J_k(results)`.
   - The new entry E receives the old entry's params: `m2 = mode.check 2; if m2 then R() else oldEntry()`.
5. **SSA repair.** Each canonical L value has its original def plus one `struct.get` per S_k.
   - Dominance frontiers use the Cooper-Harvey-Kennedy method. Phis go on the iterated dominance frontier, pruned by per-variable liveness, and are added as block params.
   - Renaming is a dominator-tree walk. An edge arg that has no reaching def gets a zero constant placed in E.

Final block order: E, original blocks, then per RP: J_k, Fetch_k (host RPs with a fetch only), Sus_k/Unw_k, followed by R and S_0..S_{n−1}.

**Goldens.** Each golden is built by hand in Go, lowered with Release (no fuel), and compared with `ir.Print(m)`. Regenerate with `go test ./internal/wasbas/resume/ -run TestL2Goldens -update`.

**Chaos tests.** Each `testdata/l2/chaos_*.bas` goes through sema, lower, opt and `resume.Lower`. The result is compared with the L0 interpreter run:
- IDE-Run with chaos seeds 1–3 and Fuel 100;
- Release without chaos.

- [ ] **Step 1: Write the failing tests and testdata**

File: `internal/wasbas/resume/resume_test.go`
```go
package resume

import (
	"flag"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

var update = flag.Bool("update", false, "rewrite the testdata/l2 goldens")

func constI32(b *ir.Block, x int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = x
	return v
}

func call(b *ir.Block, f *ir.Func, args ...*ir.Value) *ir.Value {
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := b.NewValue(ir.OpCall, t, args...)
	v.Func = f
	return v
}

func callHost(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = name
	return v
}

func funcNames(m *ir.Module) []string {
	var out []string
	for _, f := range m.Funcs {
		out = append(out, f.Name)
	}
	return out
}

// callGraphModule: $main -> A, C; A <-> B (B sleeps); C -> E; E -> E; D sleeps but is unreachable.
func callGraphModule() *ir.Module {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	fa := m.NewFunc("A", ir.FuncUser, nil, nil)
	fb := m.NewFunc("B", ir.FuncUser, nil, nil)
	fc := m.NewFunc("C", ir.FuncUser, nil, nil)
	fd := m.NewFunc("D", ir.FuncUser, nil, nil)
	fe := m.NewFunc("E", ir.FuncUser, nil, nil)
	call(main.Entry(), fa)
	call(main.Entry(), fc)
	main.Entry().SetReturn()
	call(fa.Entry(), fb)
	fa.Entry().SetReturn()
	call(fb.Entry(), fa)
	callHost(m, fb.Entry(), "wb.sleep", ir.Void, constI32(fb.Entry(), 1))
	fb.Entry().SetReturn()
	call(fc.Entry(), fe)
	fc.Entry().SetReturn()
	callHost(m, fd.Entry(), "wb.sleep", ir.Void, constI32(fd.Entry(), 5))
	fd.Entry().SetReturn()
	call(fe.Entry(), fe)
	fe.Entry().SetReturn()
	return m
}

func TestPruneUnreachable(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	want := []string{"$main", "A", "B", "C", "E"}
	if got := funcNames(m); !reflect.DeepEqual(got, want) {
		t.Fatalf("funcs after pruning = %v, want %v", got, want)
	}
	for i, f := range m.Funcs {
		if f.Index != i {
			t.Errorf("%s has Index %d, want %d", f.Name, f.Index, i)
		}
	}
	if m.Entry != m.Funcs[0] {
		t.Fatal("entry function moved")
	}
}

func TestCallGraphAndMaySuspend(t *testing.T) {
	m := callGraphModule()
	pruneUnreachable(m)
	g := buildCallGraph(m)
	ms := maySuspend(m, g)
	if want := []bool{true, true, true, false, false}; !reflect.DeepEqual(ms, want) {
		t.Errorf("maySuspend = %v, want %v", ms, want)
	}
	var rec []bool
	for i := range m.Funcs {
		rec = append(rec, g.recursive(i))
	}
	if want := []bool{false, true, true, false, true}; !reflect.DeepEqual(rec, want) {
		t.Errorf("recursive = %v, want %v", rec, want)
	}
	if g.sccOf[1] != g.sccOf[2] {
		t.Error("A and B are not in one SCC")
	}
	pos := map[int]int{}
	for i, comp := range g.sccs {
		for _, f := range comp {
			pos[f] = i
		}
	}
	if !(pos[4] < pos[3] && pos[3] < pos[0] && pos[1] < pos[0]) {
		t.Errorf("SCCs are not callees-first: %v", g.sccs)
	}
}

func TestSuspendingHostDetection(t *testing.T) {
	m := ir.NewModule("t")
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry = main
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
	s.AuxInt = int64(m.AddString([]uint16{'h', 'i'}))
	p := callHost(m, b, "wb.print_str", ir.Void, s)
	in := callHost(m, b, "wb.input_line", ir.Ref(m.StrType()))
	b.SetReturn()
	if isSuspendingHost(m, p) {
		t.Error("wb.print_str reported as suspending")
	}
	if !isSuspendingHost(m, in) {
		t.Error("wb.input_line not reported as suspending")
	}
	if !directSuspends(m, main) {
		t.Error("directSuspends($main) = false")
	}
}

// loopModule: b0: jump b1(0); b1(i): c = lt i, 10; if c then b2 else b3; b2: i2 = add i, 1; jump b1(i2); b3: return.
func loopModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("loop")
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	b3 := f.NewBlock()
	b0.SetJump(b1, constI32(b0, 0))
	i := b1.AddParam(ir.I32)
	c := b1.NewValue(ir.OpLt, ir.I32, i, constI32(b1, 10))
	b1.SetIf(c, ir.Edge{To: b2}, ir.Edge{To: b3})
	i2 := b2.NewValue(ir.OpAdd, ir.I32, i, constI32(b2, 1))
	b2.SetJump(b1, i2)
	b3.SetReturn()
	return m, f
}

func TestBackEdgeFuel(t *testing.T) {
	m, f := loopModule()
	b1, b2 := f.Blocks[1], f.Blocks[2]
	i2 := b2.Values[1]
	if n := insertBackEdgeFuel(m, f); n != 1 {
		t.Fatalf("insertBackEdgeFuel = %d, want 1", n)
	}
	c := b2.Term.Succs[0].To
	if len(b2.Term.Succs[0].Args) != 0 || len(c.Values) != 1 || c.Values[0].Op != ir.OpFuelDec || c.Values[0].AuxInt != fuelWeight {
		t.Fatalf("check block is not a single fuel.dec: %s", ir.PrintFunc(m, f))
	}
	if c.Term.Kind != ir.TermIf || c.Term.Succs[1].To != b1 || len(c.Term.Succs[1].Args) != 1 || c.Term.Succs[1].Args[0] != i2 {
		t.Fatalf("check block does not continue at the loop header: %s", ir.PrintFunc(m, f))
	}
	slow := c.Term.Succs[0].To
	sl := slow.Values[0]
	if sl.Op != ir.OpCallHost || sl.Sym != "wb.slice" || sl.Type.Kind != ir.KVoid || !m.Hosts[sl.AuxInt].Suspends {
		t.Fatalf("slow block does not call wb.slice: %s", ir.PrintFunc(m, f))
	}
	if slow.Term.Kind != ir.TermJump || slow.Term.Succs[0].To != b1 || slow.Term.Succs[0].Args[0] != i2 {
		t.Fatalf("slow block does not continue at the loop header: %s", ir.PrintFunc(m, f))
	}
	if len(b1.Preds) != 3 {
		t.Errorf("loop header has %d preds, want 3", len(b1.Preds))
	}
	if n := len(backEdges(f)); n != 2 {
		t.Errorf("after insertion %d back-edges, want 2 (check and slow block)", n)
	}
}

func TestEntryFuel(t *testing.T) {
	m := ir.NewModule("rec")
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	entry := f.Entry()
	p := entry.Params[0]
	x := entry.NewValue(ir.OpAdd, ir.I32, p, p)
	entry.SetReturn(x)
	insertEntryFuel(m, f)
	if f.Entry() != entry || entry.Params[0] != p {
		t.Fatal("entry block or its params changed")
	}
	if len(entry.Values) != 1 || entry.Values[0].Op != ir.OpFuelDec || entry.Term.Kind != ir.TermIf {
		t.Fatalf("entry is not a fuel check: %s", ir.PrintFunc(m, f))
	}
	body := entry.Term.Succs[1].To
	if x.Block != body || body.Values[0] != x || body.Term.Kind != ir.TermReturn || body.Term.Args[0] != x {
		t.Fatalf("body block does not hold the old entry code: %s", ir.PrintFunc(m, f))
	}
	slow := entry.Term.Succs[0].To
	if slow.Values[0].Sym != "wb.slice" || slow.Term.Succs[0].To != body {
		t.Fatalf("slow block wrong: %s", ir.PrintFunc(m, f))
	}
}

func TestLiveness(t *testing.T) {
	m := ir.NewModule("live")
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	b3 := f.NewBlock()
	s := constI32(b0, 5)
	b0.SetJump(b1, constI32(b0, 0))
	i := b1.AddParam(ir.I32)
	x := b1.NewValue(ir.OpAdd, ir.I32, i, s)
	callHost(m, b1, "wb.sleep", ir.Void, x)
	c := b1.NewValue(ir.OpLt, ir.I32, x, s)
	b1.SetIf(c, ir.Edge{To: b2}, ir.Edge{To: b3})
	b2.SetJump(b1, x)
	b3.SetReturn()
	l := computeLiveness(f)
	if got, want := l.after(b1, 1), []*ir.Value{s, x}; !reflect.DeepEqual(got, want) {
		t.Errorf("live after sleep = %v, want [s x]", got)
	}
	if got, want := l.after(b1, 0), []*ir.Value{s}; !reflect.DeepEqual(got, want) {
		t.Errorf("live after add = %v, want [s]", got)
	}
	in1 := l.in[b1]
	if !in1.has(l.index[s]) || in1.has(l.index[i]) || in1.has(l.index[x]) {
		t.Error("live-in of the loop header must be exactly {s}")
	}
	if in2 := l.in[b2]; !in2.has(l.index[x]) || !in2.has(l.index[s]) {
		t.Error("live-in of the latch must contain x and s")
	}
}

// sleepModule: $main keeps x = 7 live across Sleep 5 and stores x + x in @g.
func sleepModule() *ir.Module {
	m := ir.NewModule("sleep")
	g := m.AddGlobal("g", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	x := constI32(b, 7)
	callHost(m, b, "wb.sleep", ir.Void, constI32(b, 5))
	y := b.NewValue(ir.OpAdd, ir.I32, x, x)
	gs := b.NewValue(ir.OpGlobalSet, ir.Void, y)
	gs.Global = g
	b.SetReturn()
	return m
}

// askModule: $main prints Ask(3); Ask reads a line, stores its param in @g and returns the line.
func askModule() *ir.Module {
	m := ir.NewModule("ask")
	str := ir.Ref(m.StrType())
	g := m.AddGlobal("g", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	ask := m.NewFunc("Ask", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{str})
	mb := main.Entry()
	line := call(mb, ask, constI32(mb, 3))
	callHost(m, mb, "wb.print_str", ir.Void, line)
	mb.SetReturn()
	ab := ask.Entry()
	in := callHost(m, ab, "wb.input_line", str)
	gs := ab.NewValue(ir.OpGlobalSet, ir.Void, ab.Params[0])
	gs.Global = g
	ab.SetReturn(in)
	return m
}

func TestL2Goldens(t *testing.T) {
	cases := []struct {
		name  string
		build func() *ir.Module
	}{
		{"sleep", sleepModule},
		{"ask", askModule},
	}
	for _, c := range cases {
		m := c.build()
		if err := ir.Verify(m); err != nil {
			t.Fatalf("%s: input does not verify: %v", c.name, err)
		}
		if err := Lower(m, Options{Profile: ir.ProfileRelease}); err != nil {
			t.Fatalf("%s: Lower: %v", c.name, err)
		}
		got := strings.TrimRight(ir.Print(m), "\n") + "\n"
		path := filepath.Join("..", "testdata", "l2", c.name+".l2.ir")
		if *update {
			if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
				t.Fatal(err)
			}
			continue
		}
		want, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("%s: %v (run with -update to create it)", c.name, err)
		}
		if got != string(want) {
			t.Errorf("%s: L2 differs from %s\n--- got ---\n%s--- want ---\n%s", c.name, path, got, want)
		}
	}
}

func countOps(m *ir.Module, op ir.Op) int {
	n := 0
	for _, f := range m.Funcs {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == op {
					n++
				}
			}
		}
	}
	return n
}

func resumableNames(m *ir.Module) []string {
	var out []string
	for _, f := range m.Funcs {
		if f.Resumable {
			out = append(out, f.Name)
		}
	}
	return out
}

func TestLowerProfiles(t *testing.T) {
	m, _ := loopModule()
	if err := Lower(m, Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatal(err)
	}
	if m.Level != ir.L2 || m.Profile != ir.ProfileRelease || len(resumableNames(m)) != 0 || countOps(m, ir.OpFuelDec) != 0 {
		t.Errorf("release: level %s profile %s resumable %v", m.Level, m.Profile, resumableNames(m))
	}
	m, _ = loopModule()
	if err := Lower(m, Options{Profile: ir.ProfileIDERun}); err != nil {
		t.Fatal(err)
	}
	if got := resumableNames(m); !reflect.DeepEqual(got, []string{"$main"}) || countOps(m, ir.OpFuelDec) != 1 {
		t.Errorf("ide: resumable %v, %d fuel.dec\n%s", got, countOps(m, ir.OpFuelDec), ir.Print(m))
	}
	if m.Funcs[0].NumStates != 1 || m.Funcs[0].Frame == nil || m.Funcs[0].Frame.Name != "frame_main" {
		t.Errorf("ide: $main states %d frame %v", m.Funcs[0].NumStates, m.Funcs[0].Frame)
	}
}

func TestLowerResumableSets(t *testing.T) {
	m := callGraphModule()
	if err := Lower(m, Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatal(err)
	}
	if got, want := resumableNames(m), []string{"$main", "A", "B"}; !reflect.DeepEqual(got, want) {
		t.Errorf("release resumable = %v, want %v", got, want)
	}
	m = callGraphModule()
	if err := Lower(m, Options{Profile: ir.ProfileDebug}); err != nil {
		t.Fatal(err)
	}
	if got, want := resumableNames(m), []string{"$main", "A", "B", "C", "E"}; !reflect.DeepEqual(got, want) {
		t.Errorf("debug resumable = %v, want %v", got, want)
	}
	if m.Profile != ir.ProfileDebug {
		t.Errorf("profile = %s", m.Profile)
	}
}

func TestLowerTupleCall(t *testing.T) {
	m := ir.NewModule("tuple")
	g := m.AddGlobal("g", ir.I64)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	pair := m.NewFunc("Pair", ir.FuncUser, nil, []ir.Type{ir.I32, ir.I64})
	pb := pair.Entry()
	c1 := constI32(pb, 4)
	c2 := pb.NewValue(ir.OpConstI64, ir.I64)
	c2.AuxInt = 9
	callHost(m, pb, "wb.sleep", ir.Void, c1)
	pb.SetReturn(c1, c2)
	mb := main.Entry()
	tv := mb.NewValue(ir.OpCall, ir.Tuple(ir.I32, ir.I64))
	tv.Func = pair
	k := mb.NewValue(ir.OpConstI64, ir.I64)
	k.AuxInt = 1
	a := mb.NewValue(ir.OpExtract, ir.I32, tv)
	b := mb.NewValue(ir.OpExtract, ir.I64, tv)
	b.AuxInt = 1
	x := mb.NewValue(ir.OpExtendS, ir.I64, a)
	y := mb.NewValue(ir.OpAdd, ir.I64, x, b)
	z := mb.NewValue(ir.OpAdd, ir.I64, y, k)
	gs := mb.NewValue(ir.OpGlobalSet, ir.Void, z)
	gs.Global = g
	mb.SetReturn()
	if err := Lower(m, Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatalf("Lower: %v\n%s", err, ir.Print(m))
	}
	if got := resumableNames(m); !reflect.DeepEqual(got, []string{"$main", "Pair"}) {
		t.Errorf("resumable = %v", got)
	}
	if fr := m.FuncByName("Pair").Frame; len(fr.Fields) != 3 {
		t.Errorf("Pair frame has %d fields, want state + 2 slots", len(fr.Fields))
	}
}
```

File: `internal/wasbas/resume/chaos_test.go`
```go
package resume

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/sema"
)

// compileL0 runs sema and lower on one source file.
func compileL0(t *testing.T, path string) *ir.Module {
	t.Helper()
	text, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	res := sema.CheckSource(path, string(text), sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("%s: sema errors: %+v", path, res)
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("%s: lower: %+v", path, diags)
	}
	return m
}

func compileL2(t *testing.T, path string, p ir.Profile) *ir.Module {
	t.Helper()
	m := compileL0(t, path)
	if p != ir.ProfileDebug {
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			t.Fatalf("%s: opt: %v", path, err)
		}
	}
	if err := Lower(m, Options{Profile: p}); err != nil {
		t.Fatalf("%s: resume.Lower(%s): %v", path, p, err)
	}
	return m
}

func TestChaosAgainstL0(t *testing.T) {
	stdin := map[string][]string{"chaos_input": {"3", "hey"}}
	files, err := filepath.Glob(filepath.Join("..", "testdata", "l2", "chaos_*.bas"))
	if err != nil || len(files) != 3 {
		t.Fatalf("chaos programs: %v, %v", files, err)
	}
	for _, path := range files {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		base := interp.Options{Stdin: stdin[name]}
		want := interp.Run(context.Background(), compileL0(t, path), base)
		if want.Stop != interp.StopDone || want.Stdout == "" {
			t.Fatalf("%s: L0 run: stop %s, error %+v, internal %q", name, want.Stop, want.Error, want.Internal)
		}
		check := func(label string, got interp.Result) {
			if got.Stop != want.Stop || got.ExitCode != want.ExitCode || got.Stdout != want.Stdout {
				t.Errorf("%s %s: stop %s exit %d internal %q stdout %q, want stop %s exit %d stdout %q",
					name, label, got.Stop, got.ExitCode, got.Internal, got.Stdout, want.Stop, want.ExitCode, want.Stdout)
			}
		}
		suspends := 0
		for seed := uint64(1); seed <= 3; seed++ {
			o := base
			o.Chaos = true
			o.Seed = seed
			o.Fuel = 100
			got := interp.Run(context.Background(), compileL2(t, path, ir.ProfileIDERun), o)
			check("ide chaos seed "+string(rune('0'+seed)), got)
			suspends += got.Suspends
		}
		if suspends == 0 {
			t.Errorf("%s: no suspension in three chaos runs", name)
		}
		check("debug", interp.Run(context.Background(), compileL2(t, path, ir.ProfileDebug), base))
		check("release", interp.Run(context.Background(), compileL2(t, path, ir.ProfileRelease), base))
	}
}
```

File: `internal/wasbas/testdata/l2/chaos_calls.bas`
```bas
' chaos_calls: recursion and a call chain that sleeps keep their frames
Function Fib(n As Integer) As Long
    If n < 2 Then
        Return n
    End If
    Sleep 1
    Return Fib(n - 1) + Fib(n - 2)
End Function
Function Tag(s As String, k As Integer) As String
    Dim d As Double = k / 4
    Sleep 0
    Return s & k & ":" & d
End Function
Print Fib(10)
Print Tag("t", 3)
```

File: `internal/wasbas/testdata/l2/chaos_input.bas`
```bas
' chaos_input: values read by Input survive the later suspensions
Dim a As Integer
Dim b As String
Dim i As Integer
Input a
Input b
For i = 1 To a
    Print b; i
    Sleep 2
Next
```

File: `internal/wasbas/testdata/l2/chaos_loop.bas`
```bas
' chaos_loop: a long pure loop is sliced by fuel and keeps its state
Dim i As Integer
Dim s As Long
Dim t As String
For i = 1 To 3000
    s = s + i
    If i Mod 1000 = 0 Then
        t = t & "k"
    End If
Next
Print s; t
```

File: `internal/wasbas/testdata/l2/sleep.l2.ir`
```text
module sleep level=L2 profile=release

type $frame = frame { state: i32 }
type $frame_main = frame extends $frame { state: i32, s0: i32 }

import 0 wb.sleep(i32) -> () suspends

global @g: i32

func @$main() -> () kind=main resumable frame=$frame_main states=1
b0() resume=-1:
  v0: i32 = mode.check 2
  if v0 then b4() else b1()
b1() resume=-1:
  v1: i32 = const.i32 7
  v2: i32 = const.i32 5
  v3: i32 = call.host wb.sleep(v2)
  if v3 then b3() else b2(v1)
b2(v4: i32) resume=-1:
  v5: i32 = add v4, v4
  global.set @g, v5
  return
b3() resume=-1:
  mode.set 1
  frame.save $frame_main 0(v1)
  return
b4() resume=-1:
  v6: ref $frame_main = frame.load $frame_main
  v7: i32 = struct.get $frame_main.state v6
  dispatch v7 [b5()]
b5() resume=0:
  v8: i32 = struct.get $frame_main.s0 v6
  mode.set 0
  jump b2(v8)
```

File: `internal/wasbas/testdata/l2/ask.l2.ir`
```text
module ask level=L2 profile=release

type $str = string
type $frame = frame { state: i32 }
type $frame_main = frame extends $frame { state: i32 }
type $frame_Ask = frame extends $frame { state: i32, s0: i32 }

import 0 wb.print_str(ref $str) -> ()
import 1 wb.input_line() -> (ref $str) suspends fetch=wb.res_str
import 2 wb.res_str() -> (ref $str)

global @g: i32

func @$main() -> () kind=main resumable frame=$frame_main states=1
b0() resume=-1:
  v0: i32 = mode.check 2
  if v0 then b4() else b1()
b1() resume=-1:
  v1: i32 = const.i32 3
  v2: ref $str = call @Ask(v1)
  v3: i32 = mode.check 1
  if v3 then b3() else b2(v2)
b2(v4: ref $str) resume=-1:
  call.host wb.print_str(v4)
  return
b3() resume=-1:
  frame.save $frame_main 0()
  return
b4() resume=-1:
  v5: ref $frame_main = frame.load $frame_main
  v6: i32 = struct.get $frame_main.state v5
  dispatch v6 [b5()]
b5() resume=0:
  v7: i32 = const.i32 0
  v8: ref $str = call @Ask(v7)
  v9: i32 = mode.check 1
  if v9 then b3() else b2(v8)

func @Ask(i32) -> (ref $str) kind=user resumable frame=$frame_Ask states=1
b0(v0: i32) resume=-1:
  v1: i32 = mode.check 2
  if v1 then b5() else b1()
b1() resume=-1:
  v2: i32 = call.host wb.input_line()
  if v2 then b4() else b3(v0)
b2(v3: ref $str) resume=-1:
  global.set @g, v4
  return v3
b3(v4: i32) resume=-1:
  v5: ref $str = call.host wb.res_str()
  jump b2(v5)
b4() resume=-1:
  mode.set 1
  frame.save $frame_Ask 0(v0)
  v6: ref $str = const.null $str
  return v6
b5() resume=-1:
  v7: ref $frame_Ask = frame.load $frame_Ask
  v8: i32 = struct.get $frame_Ask.state v7
  dispatch v8 [b6()]
b6() resume=0:
  v9: i32 = struct.get $frame_Ask.s0 v7
  mode.set 0
  jump b3(v9)
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
go test ./internal/wasbas/resume/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: Lower` and `undefined: Options`.

- [ ] **Step 3: Implement the frame layout helpers**

File: `internal/wasbas/resume/frames.go`
```go
package resume

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/ir"
)

// frameLayout assigns every value that is live at some resume point to a frame slot.
// Slot s is frame field s+1 (field 0 is the state).
type frameLayout struct {
	slots  []ir.Type
	slotOf map[*ir.Value]int
}

// layoutFrame colours the values of the live sets greedily: two values that
// appear in one live set never share a slot, and a slot holds one type.
func layoutFrame(lives [][]*ir.Value) frameLayout {
	fl := frameLayout{slotOf: map[*ir.Value]int{}}
	nbrs := map[*ir.Value]map[*ir.Value]bool{}
	var order []*ir.Value
	for _, live := range lives {
		for _, x := range live {
			if nbrs[x] == nil {
				nbrs[x] = map[*ir.Value]bool{}
				order = append(order, x)
			}
			for _, y := range live {
				if y != x {
					nbrs[x][y] = true
				}
			}
		}
	}
	for _, x := range order {
		used := map[int]bool{}
		for y := range nbrs[x] {
			if s, ok := fl.slotOf[y]; ok {
				used[s] = true
			}
		}
		slot := -1
		for s, t := range fl.slots {
			if !used[s] && t.Equal(x.Type) {
				slot = s
				break
			}
		}
		if slot < 0 {
			slot = len(fl.slots)
			fl.slots = append(fl.slots, x.Type)
		}
		fl.slotOf[x] = slot
	}
	return fl
}

// fields returns the frame fields after the state: s0, s1, ...
func (fl frameLayout) fields() []ir.Field {
	out := make([]ir.Field, len(fl.slots))
	for i, t := range fl.slots {
		out[i] = ir.Field{Name: fmt.Sprintf("s%d", i), Type: t}
	}
	return out
}

func typeNamed(m *ir.Module, name string) bool {
	for _, h := range m.Types {
		if h.Name == name {
			return true
		}
	}
	return false
}

// frameName is "frame_" + the function name without a leading "$", made unique with _2, _3, ...
func frameName(m *ir.Module, f *ir.Func) string {
	base := "frame_" + strings.TrimPrefix(f.Name, "$")
	name := base
	for n := 2; typeNamed(m, name); n++ {
		name = fmt.Sprintf("%s_%d", base, n)
	}
	return name
}

// zeroValue appends the zero (or null) constant of t to b.
func zeroValue(b *ir.Block, t ir.Type) *ir.Value {
	switch t.Kind {
	case ir.KI32:
		return b.NewValue(ir.OpConstI32, t)
	case ir.KI64:
		return b.NewValue(ir.OpConstI64, t)
	case ir.KF32:
		return b.NewValue(ir.OpConstF32, t)
	case ir.KF64:
		return b.NewValue(ir.OpConstF64, t)
	}
	v := b.NewValue(ir.OpConstNull, t)
	v.Heap = t.Heap
	return v
}

func zeroValues(b *ir.Block, ts []ir.Type) []*ir.Value {
	out := make([]*ir.Value, len(ts))
	for i, t := range ts {
		out[i] = zeroValue(b, t)
	}
	return out
}
```

- [ ] **Step 4: Implement the rewrite**

File: `internal/wasbas/resume/rewrite.go`
```go
package resume

import (
	"fmt"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// resumePoint is one suspending call.host or call of a may-suspend function.
type resumePoint struct {
	call    *ir.Value
	host    bool
	hostImp *ir.HostImport
	live    []*ir.Value
	results []*ir.Value
	params  []*ir.Value
	join    *ir.Block
	fetch   *ir.Block
	exit    *ir.Block
	state   *ir.Block
}

type rewriter struct {
	m      *ir.Module
	f      *ir.Func
	frame  *ir.HeapType
	layout frameLayout
	rps    []*resumePoint
	repl   map[*ir.Value]*ir.Value
	fr     *ir.Value
	entry  *ir.Block
}

// normalizeTuples gives every tuple call one extract per element right after
// the call, redirects all other extracts to them and deletes the old ones.
func normalizeTuples(f *ir.Func) {
	dead := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		for j := 0; j < len(b.Values); j++ {
			v := b.Values[j]
			if v.Op != ir.OpCall || v.Type.Kind != ir.KTuple {
				continue
			}
			ext := make([]*ir.Value, len(v.Type.Elems))
			for i, t := range v.Type.Elems {
				e := b.InsertValue(j+1+i, ir.OpExtract, t, v)
				e.AuxInt = int64(i)
				ext[i] = e
			}
			for _, b2 := range f.Blocks {
				for _, x := range b2.Values {
					if x.Op == ir.OpExtract && x.Args[0] == v && x != ext[x.AuxInt] {
						f.ReplaceUses(x, ext[x.AuxInt])
						dead[x] = true
					}
				}
			}
			j += len(ext)
		}
	}
	for _, b := range f.Blocks {
		kept := b.Values[:0]
		for _, v := range b.Values {
			if !dead[v] {
				kept = append(kept, v)
			}
		}
		b.Values = kept
	}
}

func indexOf(b *ir.Block, v *ir.Value) int {
	for i, x := range b.Values {
		if x == v {
			return i
		}
	}
	return -1
}

// splitAfter moves b.Values[i+1:] and b's terminator to the empty block nb.
func splitAfter(b *ir.Block, i int, nb *ir.Block) {
	tail := b.Values[i+1:]
	nb.Values = append(nb.Values, tail...)
	for _, v := range tail {
		v.Block = nb
	}
	b.Values = b.Values[: i+1 : i+1]
	nb.Term = b.Term
	b.Term = ir.Terminator{}
}

func (r *rewriter) resolve(v *ir.Value) *ir.Value {
	for {
		n, ok := r.repl[v]
		if !ok {
			return v
		}
		v = n
	}
}

func hostCall(m *ir.Module, b *ir.Block, name string) (*ir.Value, error) {
	if _, ok := host.Lookup(name); !ok {
		return nil, fmt.Errorf("unknown host import %s", name)
	}
	h := host.Use(m, name)
	t := ir.Void
	switch len(h.Results) {
	case 0:
	case 1:
		t = h.Results[0]
	default:
		return nil, fmt.Errorf("fetch import %s has %d results", name, len(h.Results))
	}
	v := b.NewValue(ir.OpCallHost, t)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v, nil
}

// rewriteFunc turns the may-suspend function f into a resumable L2 function.
func rewriteFunc(m *ir.Module, f *ir.Func, ms []bool) error {
	f.RemoveUnreachable()
	normalizeTuples(f)
	r := &rewriter{m: m, f: f, repl: map[*ir.Value]*ir.Value{}}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch {
			case isSuspendingHost(m, v):
				r.rps = append(r.rps, &resumePoint{call: v, host: true, hostImp: m.Hosts[v.AuxInt]})
			case v.Op == ir.OpCall && v.Func != nil && ms[v.Func.Index]:
				r.rps = append(r.rps, &resumePoint{call: v})
			}
		}
	}
	if len(r.rps) == 0 {
		return fmt.Errorf("may-suspend function without a resume point")
	}
	l := computeLiveness(f)
	lives := make([][]*ir.Value, len(r.rps))
	for k, rp := range r.rps {
		rp.live = l.after(rp.call.Block, indexOf(rp.call.Block, rp.call))
		lives[k] = rp.live
	}
	r.layout = layoutFrame(lives)
	r.frame = m.FrameType(frameName(m, f), r.layout.fields())
	for k, rp := range r.rps {
		if err := r.split(k, rp); err != nil {
			return err
		}
	}
	r.fill()
	r.newEntry()
	f.ComputePreds()
	r.repair()
	f.Resumable = true
	f.Frame = r.frame
	f.NumStates = len(r.rps)
	return nil
}

// split is phase A for resume point k: it cuts the block after the call.
func (r *rewriter) split(k int, rp *resumePoint) error {
	f, v := r.f, rp.call
	b := v.Block
	i := indexOf(b, v)
	switch {
	case v.Type.Kind == ir.KTuple:
		rp.results = b.Values[i+1 : i+1+len(v.Type.Elems)]
		rp.results = append([]*ir.Value(nil), rp.results...)
		i += len(v.Type.Elems)
	case v.Type.Kind != ir.KVoid:
		rp.results = []*ir.Value{v}
	}
	rp.join = f.NewBlock()
	for _, x := range rp.results {
		p := rp.join.AddParam(x.Type)
		f.ReplaceUses(x, p)
		r.repl[x] = p
		rp.params = append(rp.params, p)
	}
	splitAfter(b, i, rp.join)
	if !rp.host {
		rp.exit = f.NewBlock()
		c := b.NewValue(ir.OpModeCheck, ir.I32)
		c.AuxInt = ir.ModeUnwinding
		b.SetIf(c, ir.Edge{To: rp.exit}, ir.Edge{To: rp.join, Args: rp.results})
		return nil
	}
	h := rp.hostImp
	next := rp.join
	if h.Fetch != "" {
		rp.fetch = f.NewBlock()
		res, err := hostCall(r.m, rp.fetch, h.Module+"."+h.Fetch)
		if err != nil {
			return err
		}
		if len(rp.params) == 1 {
			if !res.Type.Equal(rp.params[0].Type) {
				return fmt.Errorf("fetch result %s does not match %s", res.Type, rp.params[0].Type)
			}
			rp.fetch.SetJump(rp.join, res)
		} else {
			rp.fetch.SetJump(rp.join)
		}
		next = rp.fetch
	} else if len(rp.params) != 0 {
		return fmt.Errorf("suspending import %s has a result but no fetch import", h.FullName())
	}
	v.Type = ir.I32
	rp.exit = f.NewBlock()
	b.SetIf(v, ir.Edge{To: rp.exit}, ir.Edge{To: next})
	return nil
}

// saveAndReturn appends "frame.save $F k(slots)" and a return of dummies to b.
func (r *rewriter) saveAndReturn(b *ir.Block, k int, rp *resumePoint) {
	args := make([]*ir.Value, len(r.layout.slots))
	for _, x := range rp.live {
		args[r.layout.slotOf[x]] = r.resolve(x)
	}
	for s, t := range r.layout.slots {
		if args[s] == nil {
			args[s] = zeroValue(b, t)
		}
	}
	sv := b.NewValue(ir.OpSaveFrame, ir.Void, args...)
	sv.Heap = r.frame
	sv.AuxInt = int64(k)
	b.SetReturn(zeroValues(b, r.f.Results)...)
}

// fill is phase B: exit blocks, the dispatch block R and the state blocks.
func (r *rewriter) fill() {
	f := r.f
	for k, rp := range r.rps {
		if rp.host {
			ms := rp.exit.NewValue(ir.OpModeSet, ir.Void)
			ms.AuxInt = ir.ModeUnwinding
		}
		r.saveAndReturn(rp.exit, k, rp)
	}
	disp := f.NewBlock()
	r.fr = disp.NewValue(ir.OpLoadFrame, ir.Ref(r.frame))
	r.fr.Heap = r.frame
	st := disp.NewValue(ir.OpStructGet, ir.I32, r.fr)
	st.Heap = r.frame
	edges := make([]ir.Edge, len(r.rps))
	for k, rp := range r.rps {
		rp.state = f.NewBlock()
		rp.state.ResumeState = k
		edges[k] = ir.Edge{To: rp.state}
	}
	disp.SetDispatch(st, edges)
	for _, rp := range r.rps {
		s := rp.state
		for _, x := range rp.live {
			g := s.NewValue(ir.OpStructGet, x.Type, r.fr)
			g.Heap = r.frame
			g.AuxInt = int64(r.layout.slotOf[x] + 1)
		}
		if rp.host {
			ms := s.NewValue(ir.OpModeSet, ir.Void)
			ms.AuxInt = ir.ModeRun
			if rp.fetch != nil {
				s.SetJump(rp.fetch)
			} else {
				s.SetJump(rp.join)
			}
			continue
		}
		callee := rp.call.Func
		again := s.NewValue(ir.OpCall, rp.call.Type, zeroValues(s, callee.Params)...)
		again.Func = callee
		res := []*ir.Value{}
		switch {
		case again.Type.Kind == ir.KTuple:
			for i, t := range again.Type.Elems {
				e := s.NewValue(ir.OpExtract, t, again)
				e.AuxInt = int64(i)
				res = append(res, e)
			}
		case again.Type.Kind != ir.KVoid:
			res = append(res, again)
		}
		c := s.NewValue(ir.OpModeCheck, ir.I32)
		c.AuxInt = ir.ModeUnwinding
		s.SetIf(c, ir.Edge{To: rp.exit}, ir.Edge{To: rp.join, Args: res})
	}
	r.entry = disp
}

// newEntry creates E = "mode.check 2; if then R() else oldEntry()" as Blocks[0].
func (r *rewriter) newEntry() {
	f := r.f
	disp := r.entry
	old := f.Blocks[0]
	e := f.NewBlock()
	f.Blocks = append([]*ir.Block{e}, f.Blocks[:len(f.Blocks)-1]...)
	e.Params = old.Params
	for _, p := range e.Params {
		p.Block = e
	}
	old.Params = nil
	m2 := e.NewValue(ir.OpModeCheck, ir.I32)
	m2.AuxInt = ir.ModeRewinding
	e.SetIf(m2, ir.Edge{To: disp}, ir.Edge{To: old})
	r.entry = e
}
```

The SSA repair lives in `resume.go`, next to `Lower`, so each file stays small:

- [ ] **Step 5: Implement SSA repair and `Lower`**

File: `internal/wasbas/resume/resume.go`
```go
package resume

import (
	"fmt"

	"aurago/internal/wasbas/ir"
)

// Options selects the profile: Debug and IDE-Run insert fuel checks, Release does not.
type Options struct{ Profile ir.Profile }

// Lower turns L1 (or L0 for ProfileDebug) into verified L2 in place:
// m.Level = L2, m.Profile = o.Profile. $main is resumable whenever any function is.
func Lower(m *ir.Module, o Options) error {
	if m.Level == ir.L2 {
		return fmt.Errorf("resume: module is already L2")
	}
	if m.Entry == nil {
		return fmt.Errorf("resume: module has no entry function")
	}
	pruneUnreachable(m)
	fuel := o.Profile == ir.ProfileDebug || o.Profile == ir.ProfileIDERun
	if fuel {
		for _, f := range m.Funcs {
			if fuelled(f) {
				insertBackEdgeFuel(m, f)
			}
		}
	}
	g := buildCallGraph(m)
	if fuel {
		for _, f := range m.Funcs {
			if fuelled(f) && g.recursive(f.Index) {
				insertEntryFuel(m, f)
			}
		}
	}
	ms := maySuspend(m, g)
	for _, f := range m.Funcs {
		if !ms[f.Index] {
			continue
		}
		if err := rewriteFunc(m, f, ms); err != nil {
			return fmt.Errorf("resume: %s: %v", f.Name, err)
		}
	}
	m.Level = ir.L2
	m.Profile = o.Profile
	if err := ir.Verify(m); err != nil {
		return fmt.Errorf("resume: %v", err)
	}
	return nil
}

// repairVar is one value that got extra definitions (frame loads) in state blocks.
type repairVar struct {
	orig *ir.Value
	defs map[*ir.Block]*ir.Value
}

// repair restores SSA form for every value saved in the frame.
func (r *rewriter) repair() {
	var vars []*repairVar
	byOrig := map[*ir.Value]*repairVar{}
	for _, rp := range r.rps {
		for i, x := range rp.live {
			c := r.resolve(x)
			rv := byOrig[c]
			if rv == nil {
				rv = &repairVar{orig: c, defs: map[*ir.Block]*ir.Value{}}
				byOrig[c] = rv
				vars = append(vars, rv)
			}
			rv.defs[rp.state] = rp.state.Values[i]
		}
	}
	if len(vars) == 0 {
		return
	}
	dom := r.f.Dominators()
	df := frontiers(r.f, dom)
	for _, rv := range vars {
		r.repairOne(rv, dom, df)
	}
}

// frontiers computes dominance frontiers (Cooper, Harvey and Kennedy).
func frontiers(f *ir.Func, dom *ir.DomTree) map[*ir.Block][]*ir.Block {
	df := map[*ir.Block][]*ir.Block{}
	seen := map[[2]*ir.Block]bool{}
	for _, b := range f.Blocks {
		if len(b.Preds) < 2 {
			continue
		}
		id := dom.Idom(b)
		for _, p := range b.Preds {
			for x := p; x != nil && x != id; x = dom.Idom(x) {
				if !seen[[2]*ir.Block{x, b}] {
					seen[[2]*ir.Block{x, b}] = true
					df[x] = append(df[x], b)
				}
			}
		}
	}
	return df
}

func usesValue(b *ir.Block, x *ir.Value) bool {
	for _, v := range b.Values {
		for _, a := range v.Args {
			if a == x {
				return true
			}
		}
	}
	if b.Term.Cond == x {
		return true
	}
	for _, a := range b.Term.Args {
		if a == x {
			return true
		}
	}
	for _, e := range b.Term.Succs {
		for _, a := range e.Args {
			if a == x {
				return true
			}
		}
	}
	return false
}

func (r *rewriter) repairOne(rv *repairVar, dom *ir.DomTree, df map[*ir.Block][]*ir.Block) {
	f, x := r.f, rv.orig
	isDef := map[*ir.Block]bool{x.Block: true}
	work := []*ir.Block{x.Block}
	for _, b := range f.Blocks {
		if rv.defs[b] != nil {
			isDef[b] = true
			work = append(work, b)
		}
	}
	live := map[*ir.Block]bool{}
	var lw []*ir.Block
	for _, b := range f.Blocks {
		if !isDef[b] && usesValue(b, x) {
			live[b] = true
			lw = append(lw, b)
		}
	}
	for len(lw) > 0 {
		b := lw[len(lw)-1]
		lw = lw[:len(lw)-1]
		for _, p := range b.Preds {
			if !isDef[p] && !live[p] {
				live[p] = true
				lw = append(lw, p)
			}
		}
	}
	phis := map[*ir.Block]*ir.Value{}
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		for _, y := range df[b] {
			if phis[y] == nil && live[y] {
				phis[y] = y.AddParam(x.Type)
				work = append(work, y)
			}
		}
	}
	var walk func(b *ir.Block, cur *ir.Value)
	walk = func(b *ir.Block, cur *ir.Value) {
		if p := phis[b]; p != nil {
			cur = p
		}
		if x.Op == ir.OpParam && x.Block == b {
			cur = x
		}
		for _, v := range b.Values {
			for i, a := range v.Args {
				if a == x && cur != nil {
					v.Args[i] = cur
				}
			}
			if v == x || rv.defs[b] == v {
				cur = v
			}
		}
		if b.Term.Cond == x && cur != nil {
			b.Term.Cond = cur
		}
		for i, a := range b.Term.Args {
			if a == x && cur != nil {
				b.Term.Args[i] = cur
			}
		}
		for si := range b.Term.Succs {
			e := &b.Term.Succs[si]
			for i, a := range e.Args {
				if a == x && cur != nil {
					e.Args[i] = cur
				}
			}
			if phis[e.To] != nil {
				arg := cur
				if arg == nil {
					arg = zeroValue(r.entry, x.Type)
				}
				e.Args = append(e.Args, arg)
			}
		}
		for _, c := range dom.Children(b) {
			walk(c, cur)
		}
	}
	walk(r.entry, nil)
}
```

- [ ] **Step 6: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/resume/ -count=1
gofmt -l internal/wasbas/resume
go vet ./internal/wasbas/resume/
```
Expected: `ok  	aurago/internal/wasbas/resume`. `gofmt -l` prints nothing and `go vet` is silent. Both goldens match without `-update`, all chaos runs print exactly what the L0 run prints, and every chaos program suspends at least once across the three seeds.

If `TestL2Goldens` fails, first check that the diff is only a printer detail outside Part C. If it is, regenerate the goldens with the command below and review the diff before committing:
```bash
go test ./internal/wasbas/resume/ -run TestL2Goldens -update -count=1
git diff -- internal/wasbas/testdata/l2
```

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): resume frame layout, L2 rewrite, goldens and chaos tests" -- internal/wasbas/resume/frames.go internal/wasbas/resume/rewrite.go internal/wasbas/resume/resume.go internal/wasbas/resume/chaos_test.go internal/wasbas/resume/resume_test.go internal/wasbas/testdata/l2/sleep.l2.ir internal/wasbas/testdata/l2/ask.l2.ir internal/wasbas/testdata/l2/chaos_calls.bas internal/wasbas/testdata/l2/chaos_input.bas internal/wasbas/testdata/l2/chaos_loop.bas
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/resume` (and the new testdata files) may appear.

### Task C8: codegen types, imports, globals, data and runtime

**Files:**
- Create: `internal/wasbas/codegen/codegen.go` (this task's version holds `Options`, the `gen` state and `build`; Task C12 re-emits it with `Emit` and `Output`)
- Create: `internal/wasbas/codegen/types.go`
- Create: `internal/wasbas/codegen/imports.go`
- Create: `internal/wasbas/codegen/runtime.go`
- Test: `internal/wasbas/codegen/codegen_test.go`

This task builds every wasm section except the bodies of the IR functions. Each body comes from the function-valued field `gen.emitBody`: tests here use a stub, and Task C12's `Emit` installs the real emitter (C10 and C11). The task follows the C header decisions 1, 2, 3, 7 and 8 and the Part 0 §5 ABI:

- **Type section:** one explicit rec group, in this order:
  - the IR `m.Types`;
  - a synthesized `$str` = `(array (mut i16))`, only when the module has none;
  - a synthesized `$frame` = non-final `(struct (mut i32))`, only when the module has none;
  - `$wb_stack` = `(array (mut (ref null $frame)))`;
  - the deduplicated function types, in first-use order.
- **Struct and array types:** every field is mutable. The IR base frame is non-final, and frame subtypes are `sub final $frame`.
- **Imports:** the `m.Hosts` entries referenced by some `call.host`, in `m.Hosts` order. `wb.rt_error` is always imported, appended at the end when `m.Hosts` lacks it.
  - **Deviation from Part 0 §5.2:** `$wb_ensure` must raise error 7 on a failed `memory.grow` (§5.3), and it is part of every module. So `wb.rt_error` is imported even when the program emits no check.
  - **Lowering:** a VStr param becomes `(ptr i32, len i32)`. A VStr result becomes an i32 length. A suspending import returns an i32 status, and a NoReturn import has no results.
- **Globals:** the IR globals (zero or `ref.null`), then `$wb_mode` (0), `$wb_fuel` (1,000,000), `$wb_sp` (0) and `$wb_stack` (`array.new_default` with 16 elements). All are mutable.
- **Data:** string `#i` is passive segment `i` (UTF-16LE), and the data count section is present.
- **Memory:** 1 to 1024 pages, exported as `memory`.
- **Function indices:** imports, then `m.Funcs`, then the twelve runtime functions in decision-7 order.
- **Exports:** `memory`, `wb_abi_version`, `wb_main`, `wb_resume`, `wb_set_fuel`, `wb_stop`, `wb_str_out`, `wb_str_in`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/codegen/codegen_test.go`
```go
package codegen

import (
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func stubBody(f *ir.Func) (wasm.FuncBody, error) {
	return wasm.FuncBody{Body: []byte{wasm.OpUnreachable, wasm.OpEnd}}, nil
}

func hostCall(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// runtimeModule has a string, two globals, a used print_str and an unused timer import.
func runtimeModule() *ir.Module {
	m := ir.NewModule("t")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	m.AddGlobal("count", ir.I64)
	m.AddGlobal("name", str)
	m.AddString([]uint16{'h', 'i'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, str)
	hostCall(m, b, "wb.print_str", ir.Void, s)
	host.Use(m, "wb.timer")
	b.SetReturn()
	return m
}

func buildStub(t *testing.T, m *ir.Module) (*gen, *wasm.Module) {
	t.Helper()
	g := newGen(m, Options{Profile: ir.ProfileRelease})
	g.emitBody = stubBody
	mod, err := g.build()
	if err != nil {
		t.Fatalf("build: %v", err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
	bin, _ := mod.Encode()
	if err := wasm.Validate(bin); err != nil {
		t.Fatalf("Validate(encoded): %v", err)
	}
	return g, mod
}

func TestBuildRuntimeModule(t *testing.T) {
	g, mod := buildStub(t, runtimeModule())
	if got, want := g.importNames(), []string{"wb.print_str", "wb.rt_error"}; !reflect.DeepEqual(got, want) {
		t.Errorf("imports = %v, want %v", got, want)
	}
	want := []string{"memory", "wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in"}
	if got := g.exportNames(); !reflect.DeepEqual(got, want) {
		t.Errorf("exports = %v, want %v", got, want)
	}
	if len(mod.Funcs) != 1+rtCount || len(mod.Code) != 1+rtCount {
		t.Errorf("%d defined functions, want %d", len(mod.Funcs), 1+rtCount)
	}
	if g.funcBase != 2 || g.rtBase != 3 || g.rtIndex(rtMain) != 4 {
		t.Errorf("funcBase %d rtBase %d", g.funcBase, g.rtBase)
	}
	if len(mod.Globals) != 6 || g.gMode != 2 || g.gStack != 5 {
		t.Errorf("%d globals, gMode %d gStack %d", len(mod.Globals), g.gMode, g.gStack)
	}
	if !mod.HasDataCount || len(mod.Data) != 1 || !mod.Data[0].Passive || string(mod.Data[0].Bytes) != "h\x00i\x00" {
		t.Errorf("data = %+v", mod.Data)
	}
	types := mod.Types[0].Types
	if !mod.Types[0].Explicit || types[0].Comp.Kind != wasm.CompArray || types[0].Comp.Elem.Type != wasm.I16 {
		t.Errorf("type 0 is not $str: %+v", types[0])
	}
	if !g.synthFrame || g.frameIdx != 1 || types[1].Final || g.stackIdx != 2 {
		t.Errorf("frame %d (synth %v) stack %d", g.frameIdx, g.synthFrame, g.stackIdx)
	}
	pt := types[mod.Imports[0].Type].Comp
	if !reflect.DeepEqual(pt.Params, []wasm.ValType{wasm.I32, wasm.I32}) || len(pt.Results) != 0 {
		t.Errorf("print_str type = %+v", pt)
	}
}

func TestFrameAndImportLowering(t *testing.T) {
	m := ir.NewModule("f")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	fr := m.FrameType("frame_main", []ir.Field{{Name: "s0", Type: str}})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	hostCall(m, b, "wb.rt_error", ir.Void, b.NewValue(ir.OpConstI32, ir.I32), b.NewValue(ir.OpConstI32, ir.I32))
	hostCall(m, b, "wb.input_line", ir.I32)
	hostCall(m, b, "wb.inkey", str)
	b.SetUnreachable()
	g, mod := buildStub(t, m)
	if g.synthFrame || g.frameIdx != 1 || g.typeIdx[fr] != 2 {
		t.Fatalf("frame indices: base %d sub %d", g.frameIdx, g.typeIdx[fr])
	}
	sub := mod.Types[0].Types[2]
	if !sub.Final || !reflect.DeepEqual(sub.Supers, []uint32{1}) || len(sub.Comp.Fields) != 2 || !sub.Comp.Fields[1].Mutable {
		t.Errorf("frame subtype = %+v", sub)
	}
	if got := strings.Join(g.importNames(), ","); got != "wb.rt_error,wb.input_line,wb.inkey" {
		t.Errorf("imports = %s", got)
	}
	in := g.hostImp[1]
	if !in.suspends || !reflect.DeepEqual(in.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("input_line lowered to %+v", in)
	}
	if ik := g.hostImp[2]; !ik.strResult || !reflect.DeepEqual(ik.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("inkey lowered to %+v", ik)
	}
	if g.rtError != 0 || len(g.hostImp[0].results) != 0 {
		t.Errorf("rt_error index %d", g.rtError)
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/codegen/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: newGen`. If the directory has no non-test file yet, the message is `no non-test Go files`.

- [ ] **Step 3: Implement the generator state and module assembly**

File: `internal/wasbas/codegen/codegen.go`
```go
// Package codegen compiles verified L2 IR to a WebAssembly 3.0 (GC) module
// following the runtime ABI of Part 0 section 5.
package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// ScratchBase is the first byte of the string transfer area (Part 0 section 5.3).
const ScratchBase = 16

// Options selects the profile; NameSection is set by the compiler for Debug and IDE-Run.
type Options struct {
	Profile     ir.Profile
	NameSection bool
}

const noType = ^uint32(0)

// gen holds the state of one module compilation.
type gen struct {
	m            *ir.Module
	o            Options
	mod          *wasm.Module
	emitBody     func(f *ir.Func) (wasm.FuncBody, error)
	typeIdx      map[*ir.HeapType]uint32
	strIdx       uint32
	frameIdx     uint32
	stackIdx     uint32
	nHeap        uint32
	synthStr     bool
	synthFrame   bool
	funcTypes    map[string]uint32
	funcTypeList []wasm.SubType
	imports      []*importInfo
	hostImp      map[int]*importInfo
	rtError      uint32
	funcBase     uint32
	rtBase       uint32
	gMode        uint32
	gFuel        uint32
	gSp          uint32
	gStack       uint32
}

func newGen(m *ir.Module, o Options) *gen {
	return &gen{m: m, o: o, funcTypes: map[string]uint32{}}
}

// build assembles the module. Bodies of IR functions come from g.emitBody.
func (g *gen) build() (*wasm.Module, error) {
	if g.m.Entry == nil {
		return nil, fmt.Errorf("module has no entry function")
	}
	if g.emitBody == nil {
		return nil, fmt.Errorf("no body emitter")
	}
	g.planTypes()
	if err := g.planImports(); err != nil {
		return nil, err
	}
	mod := &wasm.Module{}
	for _, ii := range g.imports {
		mod.Imports = append(mod.Imports, wasm.Import{Module: ii.module, Name: ii.field, Kind: wasm.ExternFunc, Type: g.funcType(ii.params, ii.results)})
	}
	g.funcBase = uint32(len(g.imports))
	g.rtBase = g.funcBase + uint32(len(g.m.Funcs))
	g.globals(mod)
	g.data(mod)
	for _, f := range g.m.Funcs {
		mod.Funcs = append(mod.Funcs, g.funcType(g.valTypes(f.Params), g.valTypes(f.Results)))
		body, err := g.emitBody(f)
		if err != nil {
			return nil, fmt.Errorf("%s: %v", f.Name, err)
		}
		mod.Code = append(mod.Code, body)
	}
	for _, rf := range g.runtimeFuncs() {
		mod.Funcs = append(mod.Funcs, g.funcType(rf.params, rf.results))
		mod.Code = append(mod.Code, wasm.FuncBody{Locals: rf.locals, Body: rf.body})
	}
	mod.Memories = []wasm.Limits{{Min: 1, Max: 1024, HasMax: true}}
	mod.Exports = g.exports()
	types := g.heapTypes()
	types = append(types, g.funcTypeList...)
	mod.Types = []wasm.RecGroup{{Explicit: true, Types: types}}
	g.mod = mod
	return mod, nil
}

func (g *gen) globals(mod *wasm.Module) {
	for _, gl := range g.m.Globals {
		t := g.valType(gl.Type)
		mod.Globals = append(mod.Globals, wasm.Global{Type: wasm.GlobalType{Type: t, Mutable: true}, Init: zeroInit(t)})
	}
	n := uint32(len(g.m.Globals))
	g.gMode, g.gFuel, g.gSp, g.gStack = n, n+1, n+2, n+3
	var fuel wasm.Asm
	fuel.I32Const(1000000)
	fuel.End()
	var stack wasm.Asm
	stack.I32Const(16)
	stack.ArrayNewDefault(g.stackIdx)
	stack.End()
	mod.Globals = append(mod.Globals,
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: zeroInit(wasm.I32)},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: fuel.Buf},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: zeroInit(wasm.I32)},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.RefNull(wasm.HeapType(g.stackIdx)), Mutable: true}, Init: stack.Buf},
	)
}

// zeroInit is the constant expression of the zero (or null) value of t.
func zeroInit(t wasm.ValType) []byte {
	var a wasm.Asm
	switch t.Kind {
	case wasm.KindI32:
		a.I32Const(0)
	case wasm.KindI64:
		a.I64Const(0)
	case wasm.KindF32:
		a.F32Const(0)
	case wasm.KindF64:
		a.F64Const(0)
	default:
		a.RefNull(t.Heap)
	}
	a.End()
	return a.Buf
}

func (g *gen) data(mod *wasm.Module) {
	for _, s := range g.m.Strings {
		b := make([]byte, 2*len(s))
		for i, u := range s {
			b[2*i] = byte(u)
			b[2*i+1] = byte(u >> 8)
		}
		mod.Data = append(mod.Data, wasm.Data{Passive: true, Bytes: b})
	}
	mod.HasDataCount = len(mod.Data) > 0
}

func (g *gen) exports() []wasm.Export {
	out := []wasm.Export{{Name: "memory", Kind: wasm.ExternMemory, Index: 0}}
	for k := rtAbiVersion; k <= rtStrIn; k++ {
		out = append(out, wasm.Export{Name: rtNames[k], Kind: wasm.ExternFunc, Index: g.rtIndex(k)})
	}
	return out
}

func (g *gen) exportNames() []string {
	var out []string
	for _, e := range g.exports() {
		out = append(out, e.Name)
	}
	return out
}

func (g *gen) importNames() []string {
	var out []string
	for _, ii := range g.imports {
		out = append(out, ii.name)
	}
	return out
}
```

- [ ] **Step 4: Implement the type mapping**

File: `internal/wasbas/codegen/types.go`
```go
package codegen

import (
	"strings"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// planTypes numbers the IR heap types, the synthesized $str/$frame (only when
// missing) and $wb_stack. Function types follow from g.nHeap on.
func (g *gen) planTypes() {
	g.typeIdx = map[*ir.HeapType]uint32{}
	g.strIdx, g.frameIdx = noType, noType
	for i, h := range g.m.Types {
		g.typeIdx[h] = uint32(i)
		if h.Kind == ir.HString && g.strIdx == noType {
			g.strIdx = uint32(i)
		}
		if h.Kind == ir.HFrame && h.Super == nil && g.frameIdx == noType {
			g.frameIdx = uint32(i)
		}
	}
	n := uint32(len(g.m.Types))
	if g.strIdx == noType {
		g.strIdx = n
		g.synthStr = true
		n++
	}
	if g.frameIdx == noType {
		g.frameIdx = n
		g.synthFrame = true
		n++
	}
	g.stackIdx = n
	g.nHeap = n + 1
}

// valType maps an IR storable type; every ref is nullable (header decision 1).
func (g *gen) valType(t ir.Type) wasm.ValType {
	switch t.Kind {
	case ir.KI32:
		return wasm.I32
	case ir.KI64:
		return wasm.I64
	case ir.KF32:
		return wasm.F32
	case ir.KF64:
		return wasm.F64
	case ir.KRef:
		return wasm.RefNull(wasm.HeapType(g.typeIdx[t.Heap]))
	}
	return wasm.ValType{}
}

func (g *gen) valTypes(ts []ir.Type) []wasm.ValType {
	out := make([]wasm.ValType, len(ts))
	for i, t := range ts {
		out[i] = g.valType(t)
	}
	return out
}

func (g *gen) fields(fs []ir.Field) []wasm.FieldType {
	out := make([]wasm.FieldType, len(fs))
	for i, f := range fs {
		out[i] = wasm.MutField(g.valType(f.Type))
	}
	return out
}

func (g *gen) subType(h *ir.HeapType) wasm.SubType {
	switch h.Kind {
	case ir.HString:
		return wasm.Array(true, nil, wasm.MutField(wasm.I16))
	case ir.HData:
		return wasm.Array(true, nil, wasm.MutField(g.valType(h.Elem)))
	case ir.HFrame:
		if h.Super == nil {
			return wasm.Struct(false, nil, g.fields(h.Fields)...)
		}
		return wasm.Struct(true, []uint32{g.typeIdx[h.Super]}, g.fields(h.Fields)...)
	}
	return wasm.Struct(true, nil, g.fields(h.Fields)...)
}

// heapTypes lists the non-function types of the rec group in index order.
func (g *gen) heapTypes() []wasm.SubType {
	var out []wasm.SubType
	for _, h := range g.m.Types {
		out = append(out, g.subType(h))
	}
	if g.synthStr {
		out = append(out, wasm.Array(true, nil, wasm.MutField(wasm.I16)))
	}
	if g.synthFrame {
		out = append(out, wasm.Struct(false, nil, wasm.MutField(wasm.I32)))
	}
	return append(out, wasm.Array(true, nil, wasm.MutField(wasm.RefNull(wasm.HeapType(g.frameIdx)))))
}

func sigKey(params, results []wasm.ValType) string {
	var b strings.Builder
	for _, t := range params {
		b.WriteString(t.String())
		b.WriteByte(',')
	}
	b.WriteString("->")
	for _, t := range results {
		b.WriteString(t.String())
		b.WriteByte(',')
	}
	return b.String()
}

// funcType returns the index of the (deduplicated) function type.
func (g *gen) funcType(params, results []wasm.ValType) uint32 {
	key := sigKey(params, results)
	if i, ok := g.funcTypes[key]; ok {
		return i
	}
	i := g.nHeap + uint32(len(g.funcTypeList))
	g.funcTypes[key] = i
	g.funcTypeList = append(g.funcTypeList, wasm.Func(append([]wasm.ValType(nil), params...), append([]wasm.ValType(nil), results...)))
	return i
}

// kidx maps a numeric IR type to 0 (i32), 1 (i64), 2 (f32) or 3 (f64).
func kidx(t ir.Type) int {
	switch t.Kind {
	case ir.KI64:
		return 1
	case ir.KF32:
		return 2
	case ir.KF64:
		return 3
	}
	return 0
}

func isStrType(t ir.Type) bool {
	return t.Kind == ir.KRef && t.Heap != nil && t.Heap.Kind == ir.HString
}
```

- [ ] **Step 5: Implement import planning**

File: `internal/wasbas/codegen/imports.go`
```go
package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// importInfo is one emitted wasm import and its value lowering (Part 0 section 5.2).
type importInfo struct {
	name      string
	module    string
	field     string
	strParams []bool
	strResult bool
	suspends  bool
	noReturn  bool
	params    []wasm.ValType
	results   []wasm.ValType
	index     uint32
}

// planImports selects the referenced imports (in m.Hosts order) plus wb.rt_error.
func (g *gen) planImports() error {
	used := make([]bool, len(g.m.Hosts))
	for _, f := range g.m.Funcs {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCallHost {
					continue
				}
				if v.AuxInt < 0 || int(v.AuxInt) >= len(g.m.Hosts) {
					return fmt.Errorf("%s: call.host index %d out of range", f.Name, v.AuxInt)
				}
				used[v.AuxInt] = true
			}
		}
	}
	g.hostImp = map[int]*importInfo{}
	haveErr := false
	for i, h := range g.m.Hosts {
		isErr := h.FullName() == "wb.rt_error"
		if !used[i] && !isErr {
			continue
		}
		ii, err := g.lowerImport(h)
		if err != nil {
			return err
		}
		ii.index = uint32(len(g.imports))
		g.imports = append(g.imports, ii)
		g.hostImp[i] = ii
		if isErr {
			haveErr = true
			g.rtError = ii.index
		}
	}
	if !haveErr {
		ii := &importInfo{name: "wb.rt_error", module: "wb", field: "rt_error", noReturn: true, strParams: []bool{false, false}}
		ii.params = []wasm.ValType{wasm.I32, wasm.I32}
		ii.index = uint32(len(g.imports))
		g.imports = append(g.imports, ii)
		g.rtError = ii.index
	}
	return nil
}

func (g *gen) lowerImport(h *ir.HostImport) (*importInfo, error) {
	ii := &importInfo{name: h.FullName(), module: h.Module, field: h.Name, suspends: h.Suspends, noReturn: h.NoReturn}
	for _, p := range h.Params {
		s := isStrType(p)
		ii.strParams = append(ii.strParams, s)
		if s {
			ii.params = append(ii.params, wasm.I32, wasm.I32)
		} else {
			ii.params = append(ii.params, g.valType(p))
		}
	}
	switch {
	case h.Suspends:
		ii.results = []wasm.ValType{wasm.I32}
	case h.NoReturn:
	case len(h.Results) == 1 && isStrType(h.Results[0]):
		ii.strResult = true
		ii.results = []wasm.ValType{wasm.I32}
	case len(h.Results) == 1:
		ii.results = []wasm.ValType{g.valType(h.Results[0])}
	case len(h.Results) > 1:
		return nil, fmt.Errorf("import %s has %d results", ii.name, len(h.Results))
	}
	return ii, nil
}
```

- [ ] **Step 6: Implement the runtime exports and helpers**

File: `internal/wasbas/codegen/runtime.go`
```go
package codegen

import "aurago/internal/wasbas/wasm"

// Runtime functions in function-index order (header decision 7).
const (
	rtAbiVersion = iota
	rtMain
	rtResume
	rtSetFuel
	rtStop
	rtStrOut
	rtStrIn
	rtPush
	rtPop
	rtEnsure
	rtScratchPut
	rtScratchGet
	rtCount
)

var rtNames = [rtCount]string{
	"wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in",
	"$wb_push", "$wb_pop", "$wb_ensure", "$wb_scratch_put", "$wb_scratch_get",
}

func (g *gen) rtIndex(k int) uint32 { return g.rtBase + uint32(k) }

// rtFunc is one runtime function; body ends with OpEnd.
type rtFunc struct {
	name    string
	params  []wasm.ValType
	results []wasm.ValType
	locals  []wasm.LocalDecl
	body    []byte
}

func finish(a *wasm.Asm) []byte {
	a.End()
	return a.Buf
}

func (g *gen) runtimeFuncs() []rtFunc {
	str := wasm.RefNull(wasm.HeapType(g.strIdx))
	frame := wasm.RefNull(wasm.HeapType(g.frameIdx))
	stack := wasm.RefNull(wasm.HeapType(g.stackIdx))
	i32 := []wasm.ValType{wasm.I32}
	mainIdx := g.funcBase + uint32(g.m.Entry.Index)
	out := make([]rtFunc, rtCount)

	var a wasm.Asm
	a.I32Const(1)
	out[rtAbiVersion] = rtFunc{results: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.Call(mainIdx)
	g.modeIsUnwinding(&a)
	out[rtMain] = rtFunc{results: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.I32Const(2)
	a.GlobalSet(g.gMode)
	a.Call(mainIdx)
	g.modeIsUnwinding(&a)
	out[rtResume] = rtFunc{results: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.LocalGet(0)
	a.GlobalSet(g.gFuel)
	out[rtSetFuel] = rtFunc{params: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.I32Const(0)
	a.GlobalSet(g.gFuel)
	out[rtStop] = rtFunc{body: finish(&a)}

	a = wasm.Asm{}
	a.LocalGet(0)
	a.I32Const(0)
	a.Call(g.rtIndex(rtScratchPut))
	out[rtStrOut] = rtFunc{params: []wasm.ValType{str}, results: i32, body: finish(&a)}

	out[rtStrIn] = rtFunc{params: []wasm.ValType{wasm.I32, wasm.I32}, results: []wasm.ValType{wasm.Ref(wasm.HeapType(g.strIdx))},
		locals: []wasm.LocalDecl{{Count: 1, Type: str}, {Count: 1, Type: wasm.I32}}, body: g.strInBody()}
	out[rtPush] = rtFunc{params: []wasm.ValType{frame}, locals: []wasm.LocalDecl{{Count: 1, Type: stack}}, body: g.pushBody()}
	out[rtPop] = rtFunc{results: []wasm.ValType{frame}, locals: []wasm.LocalDecl{{Count: 1, Type: frame}}, body: g.popBody()}
	out[rtEnsure] = rtFunc{params: i32, locals: []wasm.LocalDecl{{Count: 1, Type: wasm.I32}}, body: g.ensureBody()}
	out[rtScratchPut] = rtFunc{params: []wasm.ValType{str, wasm.I32}, results: i32,
		locals: []wasm.LocalDecl{{Count: 2, Type: wasm.I32}}, body: g.scratchPutBody()}

	a = wasm.Asm{}
	a.I32Const(ScratchBase)
	a.LocalGet(0)
	a.Call(g.rtIndex(rtStrIn))
	out[rtScratchGet] = rtFunc{params: i32, results: []wasm.ValType{str}, body: finish(&a)}

	for k := range out {
		out[k].name = rtNames[k]
	}
	return out
}

func (g *gen) modeIsUnwinding(a *wasm.Asm) {
	a.GlobalGet(g.gMode)
	a.I32Const(1)
	a.Op(wasm.OpI32Eq)
}

// pushBody: if sp >= len, grow the stack to 2*len+16; stack[sp] = frame; sp++.
func (g *gen) pushBody() []byte {
	var a wasm.Asm
	a.GlobalGet(g.gSp)
	a.GlobalGet(g.gStack)
	a.ArrayLen()
	a.Op(wasm.OpI32GeU)
	a.If(wasm.BlockEmpty)
	a.GlobalGet(g.gStack)
	a.ArrayLen()
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.I32Const(16)
	a.Op(wasm.OpI32Add)
	a.ArrayNewDefault(g.stackIdx)
	a.LocalSet(1)
	a.LocalGet(1)
	a.I32Const(0)
	a.GlobalGet(g.gStack)
	a.I32Const(0)
	a.GlobalGet(g.gSp)
	a.ArrayCopy(g.stackIdx, g.stackIdx)
	a.LocalGet(1)
	a.GlobalSet(g.gStack)
	a.End()
	a.GlobalGet(g.gStack)
	a.GlobalGet(g.gSp)
	a.LocalGet(0)
	a.ArraySet(g.stackIdx)
	a.GlobalGet(g.gSp)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.GlobalSet(g.gSp)
	return finish(&a)
}

// popBody: sp--; take stack[sp], clear the slot, return the frame.
func (g *gen) popBody() []byte {
	var a wasm.Asm
	a.GlobalGet(g.gSp)
	a.I32Const(1)
	a.Op(wasm.OpI32Sub)
	a.GlobalSet(g.gSp)
	a.GlobalGet(g.gStack)
	a.GlobalGet(g.gSp)
	a.ArrayGet(g.stackIdx)
	a.LocalSet(0)
	a.GlobalGet(g.gStack)
	a.GlobalGet(g.gSp)
	a.RefNull(wasm.HeapType(g.frameIdx))
	a.ArraySet(g.stackIdx)
	a.LocalGet(0)
	return finish(&a)
}

// ensureBody grows memory so that SCRATCH_BASE + bytes fit; failure raises error 7, stmt -1.
func (g *gen) ensureBody() []byte {
	var a wasm.Asm
	a.LocalGet(0)
	a.I32Const(ScratchBase + 65535)
	a.Op(wasm.OpI32Add)
	a.I32Const(16)
	a.Op(wasm.OpI32ShrU)
	a.MemorySize()
	a.Op(wasm.OpI32Sub)
	a.LocalTee(1)
	a.I32Const(0)
	a.Op(wasm.OpI32GtS)
	a.If(wasm.BlockEmpty)
	a.LocalGet(1)
	a.MemoryGrow()
	a.I32Const(-1)
	a.Op(wasm.OpI32Eq)
	a.If(wasm.BlockEmpty)
	a.I32Const(7)
	a.I32Const(-1)
	a.Call(g.rtError)
	a.Unreachable()
	a.End()
	a.End()
	return finish(&a)
}

// scratchPutBody(s, off) writes s as UTF-16LE at SCRATCH_BASE+off and returns its length.
// Locals: 2 = len, 3 = i.
func (g *gen) scratchPutBody() []byte {
	var a wasm.Asm
	a.LocalGet(0)
	a.ArrayLen()
	a.LocalSet(2)
	a.LocalGet(1)
	a.LocalGet(2)
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.Op(wasm.OpI32Add)
	a.Call(g.rtIndex(rtEnsure))
	a.Block(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	a.LocalGet(3)
	a.LocalGet(2)
	a.Op(wasm.OpI32GeU)
	a.BrIf(1)
	a.LocalGet(1)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.Op(wasm.OpI32Add)
	a.LocalGet(0)
	a.LocalGet(3)
	a.ArrayGetU(g.strIdx)
	a.Mem(wasm.OpI32Store16, 1, ScratchBase)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalSet(3)
	a.Br(0)
	a.End()
	a.End()
	a.LocalGet(2)
	return finish(&a)
}

// strInBody(ptr, len) reads len code units at ptr into a new non-null $str.
// Locals: 2 = the string, 3 = i.
func (g *gen) strInBody() []byte {
	var a wasm.Asm
	a.LocalGet(1)
	a.ArrayNewDefault(g.strIdx)
	a.LocalSet(2)
	a.Block(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	a.LocalGet(3)
	a.LocalGet(1)
	a.Op(wasm.OpI32GeU)
	a.BrIf(1)
	a.LocalGet(2)
	a.LocalGet(3)
	a.LocalGet(0)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.Op(wasm.OpI32Add)
	a.Mem(wasm.OpI32Load16U, 1, 0)
	a.ArraySet(g.strIdx)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalSet(3)
	a.Br(0)
	a.End()
	a.End()
	a.LocalGet(2)
	a.RefCast(wasm.Ref(wasm.HeapType(g.strIdx)))
	return finish(&a)
}
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/codegen/ -count=1
gofmt -l internal/wasbas/codegen
go vet ./internal/wasbas/codegen/
```
Expected: `ok  	aurago/internal/wasbas/codegen`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): codegen types, imports, globals, data and runtime" -- internal/wasbas/codegen/codegen.go internal/wasbas/codegen/types.go internal/wasbas/codegen/imports.go internal/wasbas/codegen/runtime.go internal/wasbas/codegen/codegen_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/codegen` may appear.

---

### Task C9: instruction selection and locals

**Files:**
- Create: `internal/wasbas/codegen/locals.go`
- Create: `internal/wasbas/codegen/select.go`
- Modify (complete rewrite, keeps the C8 tests): `internal/wasbas/codegen/codegen_test.go`

**Function context (`fctx`).** It holds one function's assembler, local map and statement marks. C10 and C11 drive it through this API:
- `newFctx(g, f)`
- `values(b)`: emits every value of a block, without its terminator
- `edge(e)`: the parallel move of the edge arguments into the target's params
- `ret(args)`, `get(v)`, `newLocal(t)`
- `body()`: run-length local declarations plus the code and the final `end`; it fails above 50,000 locals
- `marks`: relative code offset and stmt id per `stmt`

**Local assignment.**
- Entry block params are the wasm params. Every other block param and every value used outside its own block gets a dedicated local.
- A value used only inside its block takes a local from a per-type pool. The local is returned after its last use. Results are always stored after all argument reads, so an argument's local can be reused by the result of the same value.
- A tuple gets one local per element. A value without uses is dropped.

**Instruction selection** follows the C header and the Part 0 §4.8 semantics:
- **Arithmetic:**
  - `div.s` guards b == −1 (the result is 0 − a). `rem.s` maps straight to `rem_s`, which never traps.
  - `not` is xor with −1, and integer `neg` is 0 − a.
  - `f2i` is `nearest` followed by `trunc_sat`.
  - `select` on references uses the typed `select t`.
- **Checks:** each check is an inline test followed by `if; rt_error(n, stmt); unreachable; end`.
  - Add and sub overflow use the xor sign tests. i32 mul compares an i64 product with its sign-extended i32 wrap. i64 mul uses guarded division, with the a == −1 special case so that `div_s` cannot trap.
  - `check.f2i` compares in f64: f32 operands are promoted first, and NaN fails.
- **Strings:** `const.str` is `array.new_data $str seg` with byte offset 0 and the unit count. A string argument to `call.host` is copied into scratch with `$wb_scratch_put` at a running offset, then passed as (16 + off, len). A string result is read back with `$wb_scratch_get`.
- **L2 ops:**
  - `mode.check`/`mode.set` act on `$wb_mode`, and `fuel.dec` updates `$wb_fuel` and tests `< 0`.
  - `frame.save` = state, values, `struct.new`, `call $wb_push`.
  - `frame.load` = `call $wb_pop` + `ref.cast null $F`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/codegen/codegen_test.go`
```go
package codegen

import (
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func stubBody(f *ir.Func) (wasm.FuncBody, error) {
	return wasm.FuncBody{Body: []byte{wasm.OpUnreachable, wasm.OpEnd}}, nil
}

func hostCall(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// runtimeModule has a string, two globals, a used print_str and an unused timer import.
func runtimeModule() *ir.Module {
	m := ir.NewModule("t")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	m.AddGlobal("count", ir.I64)
	m.AddGlobal("name", str)
	m.AddString([]uint16{'h', 'i'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, str)
	hostCall(m, b, "wb.print_str", ir.Void, s)
	host.Use(m, "wb.timer")
	b.SetReturn()
	return m
}

func buildWith(t *testing.T, m *ir.Module, emit func(g *gen) func(f *ir.Func) (wasm.FuncBody, error)) (*gen, *wasm.Module) {
	t.Helper()
	g := newGen(m, Options{Profile: ir.ProfileRelease})
	g.emitBody = emit(g)
	mod, err := g.build()
	if err != nil {
		t.Fatalf("build: %v", err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
	bin, _ := mod.Encode()
	if err := wasm.Validate(bin); err != nil {
		t.Fatalf("Validate(encoded): %v", err)
	}
	return g, mod
}

func buildStub(t *testing.T, m *ir.Module) (*gen, *wasm.Module) {
	t.Helper()
	return buildWith(t, m, func(*gen) func(*ir.Func) (wasm.FuncBody, error) { return stubBody })
}

func TestBuildRuntimeModule(t *testing.T) {
	g, mod := buildStub(t, runtimeModule())
	if got, want := g.importNames(), []string{"wb.print_str", "wb.rt_error"}; !reflect.DeepEqual(got, want) {
		t.Errorf("imports = %v, want %v", got, want)
	}
	want := []string{"memory", "wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in"}
	if got := g.exportNames(); !reflect.DeepEqual(got, want) {
		t.Errorf("exports = %v, want %v", got, want)
	}
	if len(mod.Funcs) != 1+rtCount || len(mod.Code) != 1+rtCount {
		t.Errorf("%d defined functions, want %d", len(mod.Funcs), 1+rtCount)
	}
	if g.funcBase != 2 || g.rtBase != 3 || g.rtIndex(rtMain) != 4 {
		t.Errorf("funcBase %d rtBase %d", g.funcBase, g.rtBase)
	}
	if len(mod.Globals) != 6 || g.gMode != 2 || g.gStack != 5 {
		t.Errorf("%d globals, gMode %d gStack %d", len(mod.Globals), g.gMode, g.gStack)
	}
	if !mod.HasDataCount || len(mod.Data) != 1 || !mod.Data[0].Passive || string(mod.Data[0].Bytes) != "h\x00i\x00" {
		t.Errorf("data = %+v", mod.Data)
	}
	types := mod.Types[0].Types
	if !mod.Types[0].Explicit || types[0].Comp.Kind != wasm.CompArray || types[0].Comp.Elem.Type != wasm.I16 {
		t.Errorf("type 0 is not $str: %+v", types[0])
	}
	if !g.synthFrame || g.frameIdx != 1 || types[1].Final || g.stackIdx != 2 {
		t.Errorf("frame %d (synth %v) stack %d", g.frameIdx, g.synthFrame, g.stackIdx)
	}
	pt := types[mod.Imports[0].Type].Comp
	if !reflect.DeepEqual(pt.Params, []wasm.ValType{wasm.I32, wasm.I32}) || len(pt.Results) != 0 {
		t.Errorf("print_str type = %+v", pt)
	}
}

func TestFrameAndImportLowering(t *testing.T) {
	m := ir.NewModule("f")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	fr := m.FrameType("frame_main", []ir.Field{{Name: "s0", Type: str}})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	hostCall(m, b, "wb.rt_error", ir.Void, b.NewValue(ir.OpConstI32, ir.I32), b.NewValue(ir.OpConstI32, ir.I32))
	hostCall(m, b, "wb.input_line", ir.I32)
	hostCall(m, b, "wb.inkey", str)
	b.SetUnreachable()
	g, mod := buildStub(t, m)
	if g.synthFrame || g.frameIdx != 1 || g.typeIdx[fr] != 2 {
		t.Fatalf("frame indices: base %d sub %d", g.frameIdx, g.typeIdx[fr])
	}
	sub := mod.Types[0].Types[2]
	if !sub.Final || !reflect.DeepEqual(sub.Supers, []uint32{1}) || len(sub.Comp.Fields) != 2 || !sub.Comp.Fields[1].Mutable {
		t.Errorf("frame subtype = %+v", sub)
	}
	if got := strings.Join(g.importNames(), ","); got != "wb.rt_error,wb.input_line,wb.inkey" {
		t.Errorf("imports = %s", got)
	}
	in := g.hostImp[1]
	if !in.suspends || !reflect.DeepEqual(in.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("input_line lowered to %+v", in)
	}
	if ik := g.hostImp[2]; !ik.strResult || !reflect.DeepEqual(ik.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("inkey lowered to %+v", ik)
	}
	if g.rtError != 0 || len(g.hostImp[0].results) != 0 {
		t.Errorf("rt_error index %d", g.rtError)
	}
}

// straight emits single-block functions only (enough to type-check instruction selection).
func straight(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, f)
		b := f.Entry()
		if err := fc.values(b); err != nil {
			return wasm.FuncBody{}, err
		}
		switch b.Term.Kind {
		case ir.TermReturn:
			fc.ret(b.Term.Args)
		default:
			fc.a.Unreachable()
		}
		return fc.body()
	}
}

type builder struct {
	b *ir.Block
}

func (x builder) v(op ir.Op, t ir.Type, args ...*ir.Value) *ir.Value {
	return x.b.NewValue(op, t, args...)
}

func (x builder) aux(op ir.Op, t ir.Type, aux int64, args ...*ir.Value) *ir.Value {
	v := x.b.NewValue(op, t, args...)
	v.AuxInt = aux
	return v
}

func (x builder) heap(op ir.Op, t ir.Type, h *ir.HeapType, aux int64, args ...*ir.Value) *ir.Value {
	v := x.b.NewValue(op, t, args...)
	v.Heap = h
	v.AuxInt = aux
	return v
}

func (x builder) f64(f float64) *ir.Value {
	v := x.b.NewValue(ir.OpConstF64, ir.F64)
	v.AuxF = f
	return v
}

// selectModule: Calc(a i32, n i64, x f64, s ref $str) -> i64 uses every op class; Pair returns a tuple;
// Boom raises; $main calls Calc and Boom. Calc is resumable so that the L2 ops are legal.
func selectModule() *ir.Module {
	m := ir.NewModule("sel")
	m.Level = ir.L2
	strH := m.StrType()
	str := ir.Ref(strH)
	dat := m.DataType(ir.I32)
	pt := m.StructType("T_P", []ir.Field{{Name: "x", Type: ir.F64}, {Name: "s", Type: str}})
	fr := m.FrameType("frame_Calc", []ir.Field{{Name: "s0", Type: ir.I64}})
	gl := m.AddGlobal("total", ir.I64)
	m.AddString([]uint16{'o', 'k'})
	st := m.AddStmt(ir.StmtInfo{Line: 1, Col: 1, EndLine: 1, EndCol: 2})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	pair := m.NewFunc("Pair", ir.FuncGen, []ir.Type{ir.I32}, []ir.Type{ir.I32, ir.I64})
	calc := m.NewFunc("Calc", ir.FuncUser, []ir.Type{ir.I32, ir.I64, ir.F64, str}, []ir.Type{ir.I64})
	boom := m.NewFunc("Boom", ir.FuncRtlib, nil, nil)
	calc.Resumable = true
	calc.Frame = fr
	calc.NumStates = 1

	pb := builder{pair.Entry()}
	pp := pair.Entry().Params[0]
	pair.Entry().SetReturn(pp, pb.v(ir.OpExtendS, ir.I64, pp))

	bb := builder{boom.Entry()}
	bb.v(ir.OpRaise, ir.Void, bb.aux(ir.OpConstI32, ir.I32, 5), bb.aux(ir.OpConstI32, ir.I32, -1))
	boom.Entry().SetUnreachable()

	cb := calc.Entry()
	c := builder{cb}
	a, n, x, s := cb.Params[0], cb.Params[1], cb.Params[2], cb.Params[3]
	sid := c.aux(ir.OpConstI32, ir.I32, int64(st))
	c.aux(ir.OpStmtMark, ir.Void, int64(st))
	one := c.aux(ir.OpConstI32, ir.I32, 1)
	m1 := c.aux(ir.OpConstI64, ir.I64, -1)
	sum := c.v(ir.OpAdd, ir.I32, a, one)
	dif := c.v(ir.OpSub, ir.I32, sum, a)
	prd := c.v(ir.OpMul, ir.I32, dif, sum)
	q := c.v(ir.OpDivS, ir.I32, prd, one)
	r := c.v(ir.OpRemS, ir.I64, n, m1)
	ng := c.v(ir.OpNeg, ir.I32, q)
	nf := c.v(ir.OpNeg, ir.F64, x)
	nt := c.v(ir.OpNot, ir.I64, r)
	sh := c.v(ir.OpShl, ir.I32, ng, one)
	sr := c.v(ir.OpShrS, ir.I32, sh, one)
	ro := c.v(ir.OpRotl, ir.I32, sr, one)
	bw := c.v(ir.OpXor, ir.I32, c.v(ir.OpAnd, ir.I32, ro, one), c.v(ir.OpOr, ir.I32, ro, a))
	fl := c.v(ir.OpSqrt, ir.F64, c.v(ir.OpTrunc, ir.F64, c.v(ir.OpFloor, ir.F64, c.v(ir.OpAbsF, ir.F64, nf))))
	dv := c.v(ir.OpDivF, ir.F64, fl, x)
	cmp := c.v(ir.OpGe, ir.I32, dv, x)
	cmpu := c.v(ir.OpLtU, ir.I32, nt, n)
	eq := c.v(ir.OpEq, ir.I32, cmp, cmpu)
	sel := c.v(ir.OpSelect, ir.I32, eq, bw, a)
	sels := c.v(ir.OpSelect, str, eq, s, s)
	ex := c.v(ir.OpExtendS, ir.I64, sel)
	ez := c.v(ir.OpExtendU, ir.I64, sel)
	wr := c.v(ir.OpWrap, ir.I32, ez)
	i2f := c.v(ir.OpI2F, ir.F32, ex)
	f2f := c.v(ir.OpF2F, ir.F64, i2f)
	f2i := c.v(ir.OpF2I, ir.I64, f2f)
	f2i32 := c.v(ir.OpF2I, ir.I32, i2f)
	bits := c.v(ir.OpBits, ir.I64, dv)
	c.v(ir.OpCheckBounds, ir.Void, wr, f2i32, sid)
	c.v(ir.OpCheckNull, ir.Void, s, sid)
	c.v(ir.OpCheckDivZero, ir.Void, bits, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithAdd), a, one, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithSub), a, one, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithMul), a, one, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithMul), n, m1, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithDivS), n, m1, sid)
	c.aux(ir.OpCheckOverflow, ir.Void, int64(ir.ArithNeg), a, sid)
	c.aux(ir.OpCheckF2I, ir.Void, int64(ir.KI32), i2f, sid)
	c.aux(ir.OpCheckF2I, ir.Void, int64(ir.KI64), x, sid)
	c.v(ir.OpCheckNarrow, ir.Void, f2i, sid)
	gget := c.v(ir.OpGlobalGet, ir.I64)
	gget.Global = gl
	gset := c.v(ir.OpGlobalSet, ir.Void, c.v(ir.OpAdd, ir.I64, gget, f2i))
	gset.Global = gl
	d := c.heap(ir.OpDataNew, ir.Ref(dat), dat, 0, a, one)
	dl := c.heap(ir.OpDataLen, ir.I32, dat, 0, d)
	dg := c.heap(ir.OpDataGet, ir.I32, dat, 0, d, dl)
	c.heap(ir.OpDataSet, ir.Void, dat, 0, d, one, dg)
	c.heap(ir.OpDataCopy, ir.Void, dat, 0, d, one, d, one, one)
	c.heap(ir.OpDataFill, ir.Void, dat, 0, d, one, dg, one)
	cs := c.aux(ir.OpConstStr, str, 0)
	ch := c.heap(ir.OpDataGet, ir.I32, strH, 0, cs, one)
	sn := c.heap(ir.OpDataNew, str, strH, 0, one, ch)
	p := c.heap(ir.OpStructNew, ir.Ref(pt), pt, 0, x, sn)
	c.heap(ir.OpStructSet, ir.Void, pt, 1, p, sels)
	px := c.heap(ir.OpStructGet, ir.F64, pt, 0, p)
	nl := c.heap(ir.OpConstNull, str, strH, 0)
	hostCall(m, cb, "wb.print_str", ir.Void, c.v(ir.OpSelect, str, cmp, nl, cs))
	key := hostCall(m, cb, "wb.inkey", str)
	hostCall(m, cb, "wb.print_str", ir.Void, key)
	ts := c.v(ir.OpCall, ir.Tuple(ir.I32, ir.I64), dg)
	ts.Func = pair
	t1 := c.aux(ir.OpExtract, ir.I64, 1, ts)
	mc := c.aux(ir.OpModeCheck, ir.I32, ir.ModeRewinding)
	c.aux(ir.OpModeSet, ir.Void, ir.ModeRun)
	fd := c.aux(ir.OpFuelDec, ir.I32, 1)
	c.heap(ir.OpSaveFrame, ir.Void, fr, 0, t1)
	ld := c.heap(ir.OpLoadFrame, ir.Ref(fr), fr, 0)
	lv := c.heap(ir.OpStructGet, ir.I64, fr, 1, ld)
	slice := hostCall(m, cb, "wb.slice", ir.I32)
	flag := c.v(ir.OpAdd, ir.I32, c.v(ir.OpAdd, ir.I32, mc, fd), slice)
	res := c.v(ir.OpAdd, ir.I64, c.v(ir.OpAdd, ir.I64, lv, c.v(ir.OpExtendU, ir.I64, flag)), c.v(ir.OpF2I, ir.I64, px))
	cb.SetReturn(res)

	mb := builder{main.Entry()}
	cs0 := mb.aux(ir.OpConstStr, str, 0)
	v := mb.v(ir.OpCall, ir.I64, mb.aux(ir.OpConstI32, ir.I32, 2), mb.aux(ir.OpConstI64, ir.I64, 3), mb.f64(0.5), cs0)
	v.Func = calc
	call := mb.v(ir.OpCall, ir.Void)
	call.Func = boom
	main.Entry().SetUnreachable()
	return m
}

func TestSelectValidates(t *testing.T) {
	m := selectModule()
	g, mod := buildWith(t, m, straight)
	if len(mod.Code) != 4+rtCount {
		t.Fatalf("%d bodies", len(mod.Code))
	}
	if imp := mod.Imports[g.rtError]; imp.Module != "wb" || imp.Name != "rt_error" {
		t.Errorf("rtError index %d names %s.%s, want wb.rt_error", g.rtError, imp.Module, imp.Name)
	}
	body := mod.Code[2].Body
	if !strings.Contains(string(body), string([]byte{wasm.OpPrefixGC, byte(wasm.GCArrayNewData)})) {
		t.Error("Calc does not use array.new_data for const.str")
	}
}

func TestLocalsPoolAndMarks(t *testing.T) {
	m := ir.NewModule("loc")
	m.Level = ir.L2
	st := m.AddStmt(ir.StmtInfo{Line: 3, Col: 1, EndLine: 3, EndCol: 9})
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	c := builder{f.Entry()}
	c.aux(ir.OpStmtMark, ir.Void, int64(st))
	x := c.aux(ir.OpConstI32, ir.I32, 1)
	y := c.v(ir.OpAdd, ir.I32, x, x)
	z := c.v(ir.OpAdd, ir.I32, y, y)
	w := c.v(ir.OpAdd, ir.I32, z, z)
	c.v(ir.OpAdd, ir.I32, w, w)
	f.Entry().SetReturn()
	g := newGen(m, Options{})
	g.planTypes()
	if err := g.planImports(); err != nil {
		t.Fatal(err)
	}
	fc := newFctx(g, f)
	if len(fc.decls) != 1 {
		t.Errorf("%d locals for a chain of block-local values, want 1 (pooled)", len(fc.decls))
	}
	if err := fc.values(f.Entry()); err != nil {
		t.Fatal(err)
	}
	if len(fc.marks) != 1 || fc.marks[0] != [2]int{0, st} {
		t.Errorf("marks = %v", fc.marks)
	}
	if _, err := fc.body(); err != nil {
		t.Fatal(err)
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/codegen/ -count=1
```
Expected: FAIL, `[build failed]` with `undefined: newFctx`.

- [ ] **Step 3: Implement the function context and locals**

File: `internal/wasbas/codegen/locals.go`
```go
package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// maxLocals is the V8 limit on locals per function (params included).
const maxLocals = 50000

// fctx is the code generation state of one function.
type fctx struct {
	g       *gen
	f       *ir.Func
	a       wasm.Asm
	nParams uint32
	decls   []wasm.ValType
	local   map[*ir.Value]uint32
	tuple   map[*ir.Value][]uint32
	uses    map[*ir.Value]int
	temps   map[string][]uint32
	marks   [][2]int
	err     error
}

// newFctx assigns locals: entry params are the wasm params, other block
// params and escaping values get their own local, block-local values share
// per-type pools, tuples get one local per element, unused values none.
func newFctx(g *gen, f *ir.Func) *fctx {
	fc := &fctx{g: g, f: f, local: map[*ir.Value]uint32{}, tuple: map[*ir.Value][]uint32{}, uses: map[*ir.Value]int{}, temps: map[string][]uint32{}}
	fc.nParams = uint32(len(f.Params))
	for i, p := range f.Blocks[0].Params {
		fc.local[p] = uint32(i)
	}
	escapes := map[*ir.Value]bool{}
	last := map[*ir.Value]int{}
	note := func(x *ir.Value, b *ir.Block, pos int) {
		fc.uses[x]++
		if x.Block != b || x.Op == ir.OpParam {
			escapes[x] = true
		}
		if pos > last[x] {
			last[x] = pos
		}
	}
	for _, b := range f.Blocks {
		for j, v := range b.Values {
			for _, x := range v.Args {
				note(x, b, j)
			}
		}
		end := len(b.Values)
		if b.Term.Cond != nil {
			note(b.Term.Cond, b, end)
		}
		for _, x := range b.Term.Args {
			note(x, b, end)
		}
		for _, e := range b.Term.Succs {
			for _, x := range e.Args {
				note(x, b, end)
			}
		}
	}
	for i, b := range f.Blocks {
		if i == 0 {
			continue
		}
		for _, p := range b.Params {
			fc.local[p] = fc.newLocal(g.valType(p.Type))
		}
	}
	free := map[string][]uint32{}
	for _, b := range f.Blocks {
		held := map[*ir.Value]bool{}
		var order []*ir.Value
		release := func(x *ir.Value) {
			if held[x] {
				key := g.valType(x.Type).String()
				free[key] = append(free[key], fc.local[x])
				held[x] = false
			}
		}
		for j, v := range b.Values {
			for _, x := range v.Args {
				if last[x] == j {
					release(x)
				}
			}
			switch {
			case v.Type.Kind == ir.KVoid:
			case v.Type.Kind == ir.KTuple:
				if fc.uses[v] > 0 {
					for _, t := range v.Type.Elems {
						fc.tuple[v] = append(fc.tuple[v], fc.newLocal(g.valType(t)))
					}
				}
			case fc.uses[v] == 0:
			case !escapes[v]:
				t := g.valType(v.Type)
				key := t.String()
				if n := len(free[key]); n > 0 {
					fc.local[v] = free[key][n-1]
					free[key] = free[key][:n-1]
				} else {
					fc.local[v] = fc.newLocal(t)
				}
				held[v] = true
				order = append(order, v)
			default:
				fc.local[v] = fc.newLocal(g.valType(v.Type))
			}
		}
		for _, x := range order {
			release(x)
		}
	}
	return fc
}

func (fc *fctx) newLocal(t wasm.ValType) uint32 {
	fc.decls = append(fc.decls, t)
	return fc.nParams + uint32(len(fc.decls)-1)
}

// temp returns scratch local n of type t; temps live within one value's code.
func (fc *fctx) temp(t wasm.ValType, n int) uint32 {
	key := t.String()
	for len(fc.temps[key]) <= n {
		fc.temps[key] = append(fc.temps[key], fc.newLocal(t))
	}
	return fc.temps[key][n]
}

func (fc *fctx) fail(format string, args ...any) {
	if fc.err == nil {
		fc.err = fmt.Errorf(format, args...)
	}
}

func (fc *fctx) get(v *ir.Value) {
	l, ok := fc.local[v]
	if !ok {
		fc.fail("v%d (%s) has no local", v.ID, v.Op)
		return
	}
	fc.a.LocalGet(l)
}

// set stores the result of v (on the stack) or drops it when unused.
func (fc *fctx) set(v *ir.Value) {
	switch {
	case v.Type.Kind == ir.KVoid:
	case v.Type.Kind == ir.KTuple:
		ls := fc.tuple[v]
		for i := len(v.Type.Elems) - 1; i >= 0; i-- {
			if ls == nil {
				fc.a.Drop()
			} else {
				fc.a.LocalSet(ls[i])
			}
		}
	default:
		if l, ok := fc.local[v]; ok {
			fc.a.LocalSet(l)
		} else {
			fc.a.Drop()
		}
	}
}

// edge moves the edge arguments into the target block's params (parallel copy).
func (fc *fctx) edge(e ir.Edge) {
	for _, x := range e.Args {
		fc.get(x)
	}
	for i := len(e.Args) - 1; i >= 0; i-- {
		fc.a.LocalSet(fc.local[e.To.Params[i]])
	}
}

func (fc *fctx) ret(args []*ir.Value) {
	for _, x := range args {
		fc.get(x)
	}
	fc.a.Return()
}

// values emits every value of b in order (not the terminator).
func (fc *fctx) values(b *ir.Block) error {
	for _, v := range b.Values {
		fc.value(v)
		if fc.err != nil {
			return fmt.Errorf("b%d: %v", b.ID, fc.err)
		}
	}
	return nil
}

// body returns the function body: run-length local declarations, the code and the final end.
func (fc *fctx) body() (wasm.FuncBody, error) {
	if fc.err != nil {
		return wasm.FuncBody{}, fc.err
	}
	if n := int(fc.nParams) + len(fc.decls); n > maxLocals {
		return wasm.FuncBody{}, fmt.Errorf("needs %d locals, the limit is %d", n, maxLocals)
	}
	var decls []wasm.LocalDecl
	for _, t := range fc.decls {
		if n := len(decls); n > 0 && decls[n-1].Type == t {
			decls[n-1].Count++
			continue
		}
		decls = append(decls, wasm.LocalDecl{Count: 1, Type: t})
	}
	code := append(append([]byte(nil), fc.a.Buf...), wasm.OpEnd)
	return wasm.FuncBody{Locals: decls, Body: code}, nil
}
```

- [ ] **Step 4: Implement instruction selection**

File: `internal/wasbas/codegen/select.go`
```go
package codegen

import (
	"math"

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
	for _, x := range v.Args {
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

// value emits one IR value and stores its result.
func (fc *fctx) value(v *ir.Value) {
	a := &fc.a
	g := fc.g
	switch v.Op {
	case ir.OpConstI32:
		a.I32Const(int32(v.AuxInt))
	case ir.OpConstI64:
		a.I64Const(v.AuxInt)
	case ir.OpConstF32:
		a.F32Const(float32(v.AuxF))
	case ir.OpConstF64:
		a.F64Const(v.AuxF)
	case ir.OpConstStr:
		if v.AuxInt < 0 || int(v.AuxInt) >= len(g.m.Strings) {
			fc.fail("string #%d out of range", v.AuxInt)
			return
		}
		a.I32Const(0)
		a.I32Const(int32(len(g.m.Strings[v.AuxInt])))
		a.ArrayNewData(fc.heapIdx(v), uint32(v.AuxInt))
	case ir.OpConstNull:
		a.RefNull(wasm.HeapType(fc.heapIdx(v)))
	case ir.OpCopy:
		fc.get(v.Args[0])
	case ir.OpNeg:
		k := kidx(v.Type)
		switch k {
		case 0, 1:
			fc.iconst(k, 0)
			fc.get(v.Args[0])
			ops, _ := binOpcode(ir.OpSub)
			a.Op(ops[k])
		case 2:
			fc.get(v.Args[0])
			a.Op(wasm.OpF32Neg)
		default:
			fc.get(v.Args[0])
			a.Op(wasm.OpF64Neg)
		}
	case ir.OpDivS:
		fc.divS(v)
	case ir.OpNot:
		k := kidx(v.Type)
		fc.get(v.Args[0])
		fc.iconst(k, -1)
		ops, _ := binOpcode(ir.OpXor)
		a.Op(ops[k])
	case ir.OpSelect:
		fc.get(v.Args[1])
		fc.get(v.Args[2])
		fc.get(v.Args[0])
		if v.Type.Kind == ir.KRef {
			a.SelectT(g.valType(v.Type))
		} else {
			a.Select()
		}
	case ir.OpExtendS:
		fc.get(v.Args[0])
		a.Op(wasm.OpI64ExtendI32S)
	case ir.OpExtendU:
		fc.get(v.Args[0])
		a.Op(wasm.OpI64ExtendI32U)
	case ir.OpWrap:
		fc.get(v.Args[0])
		a.Op(wasm.OpI32WrapI64)
	case ir.OpI2F, ir.OpF2F, ir.OpF2I, ir.OpBits:
		fc.get(v.Args[0])
		fc.convert(v.Op, kidx(v.Args[0].Type), kidx(v.Type))
	case ir.OpCheckBounds:
		fc.get(v.Args[0])
		fc.get(v.Args[1])
		a.Op(wasm.OpI32GeU)
		fc.raiseIf(9, v.Args[2])
	case ir.OpCheckNull:
		fc.get(v.Args[0])
		a.RefIsNull()
		fc.raiseIf(91, v.Args[1])
	case ir.OpCheckDivZero:
		fc.get(v.Args[0])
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
		fc.get(v.Args[0])
		a.I64Const(math.MinInt32)
		a.Op(wasm.OpI64LtS)
		fc.get(v.Args[0])
		a.I64Const(math.MaxInt32)
		a.Op(wasm.OpI64GtS)
		a.Op(wasm.OpI32Or)
		fc.raiseIf(6, v.Args[1])
	case ir.OpRaise:
		fc.args(v)
		a.Call(g.rtError)
	case ir.OpStmtMark:
		fc.marks = append(fc.marks, [2]int{a.Len(), int(v.AuxInt)})
	case ir.OpGlobalGet:
		a.GlobalGet(uint32(v.Global.Index))
	case ir.OpGlobalSet:
		fc.get(v.Args[0])
		a.GlobalSet(uint32(v.Global.Index))
	case ir.OpCall:
		fc.args(v)
		a.Call(g.funcBase + uint32(v.Func.Index))
	case ir.OpCallHost:
		fc.callHost(v)
	case ir.OpExtract:
		ls := fc.tuple[v.Args[0]]
		if int(v.AuxInt) >= len(ls) {
			fc.fail("extract of v%d without tuple locals", v.Args[0].ID)
			return
		}
		a.LocalGet(ls[v.AuxInt])
	case ir.OpStructNew:
		fc.args(v)
		a.StructNew(fc.heapIdx(v))
	case ir.OpStructGet:
		fc.get(v.Args[0])
		a.StructGet(fc.heapIdx(v), uint32(v.AuxInt))
	case ir.OpStructSet:
		fc.args(v)
		a.StructSet(fc.heapIdx(v), uint32(v.AuxInt))
	case ir.OpDataNew:
		fc.get(v.Args[1])
		fc.get(v.Args[0])
		a.ArrayNew(fc.heapIdx(v))
	case ir.OpDataLen:
		fc.get(v.Args[0])
		a.ArrayLen()
	case ir.OpDataGet:
		fc.args(v)
		if v.Heap != nil && v.Heap.Kind == ir.HString {
			a.ArrayGetU(fc.heapIdx(v))
		} else {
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
		a.GlobalGet(g.gFuel)
		a.I32Const(int32(v.AuxInt))
		a.Op(wasm.OpI32Sub)
		a.GlobalSet(g.gFuel)
		a.GlobalGet(g.gFuel)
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
				return
			}
			fc.args(v)
			a.Op(ops[k])
			break
		}
		if ops, ok := unOpcode(v.Op); ok && v.Type.IsFloat() {
			fc.get(v.Args[0])
			a.Op(ops[kidx(v.Type)-2])
			break
		}
		fc.fail("v%d: op %s cannot be emitted", v.ID, v.Op)
		return
	}
	fc.set(v)
}

// divS: b == -1 gives the wrapping 0 - a (never traps); otherwise div_s.
func (fc *fctx) divS(v *ir.Value) {
	a := &fc.a
	k := kidx(v.Type)
	x, y := v.Args[0], v.Args[1]
	sub, _ := binOpcode(ir.OpSub)
	fc.get(y)
	fc.iconst(k, -1)
	a.Op(eqOp(k))
	a.If(wasm.BlockOf(fc.g.valType(v.Type)))
	fc.iconst(k, 0)
	fc.get(x)
	a.Op(sub[k])
	a.Else()
	fc.get(x)
	fc.get(y)
	if k == 0 {
		a.Op(wasm.OpI32DivS)
	} else {
		a.Op(wasm.OpI64DivS)
	}
	a.End()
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
	a := &fc.a
	x := v.Args[0]
	k := kidx(x.Type)
	stmt := v.Args[len(v.Args)-1]
	ops := func(op ir.Op) byte {
		o, _ := binOpcode(op)
		return o[k]
	}
	switch ir.ArithKind(v.AuxInt) {
	case ir.ArithAdd, ir.ArithSub:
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
			t := fc.temp(wasm.I64, 0)
			fc.get(x)
			a.Op(wasm.OpI64ExtendI32S)
			fc.get(y)
			a.Op(wasm.OpI64ExtendI32S)
			a.Op(wasm.OpI64Mul)
			a.LocalTee(t)
			a.LocalGet(t)
			a.Op(wasm.OpI32WrapI64)
			a.Op(wasm.OpI64ExtendI32S)
			a.Op(wasm.OpI64Ne)
			break
		}
		fc.get(x)
		a.Op(wasm.OpI64Eqz)
		a.If(wasm.BlockOf(wasm.I32))
		a.I32Const(0)
		a.Else()
		fc.get(x)
		a.I64Const(-1)
		a.Op(wasm.OpI64Eq)
		a.If(wasm.BlockOf(wasm.I32))
		fc.get(y)
		a.I64Const(math.MinInt64)
		a.Op(wasm.OpI64Eq)
		a.Else()
		fc.get(x)
		fc.get(y)
		a.Op(wasm.OpI64Mul)
		fc.get(x)
		a.Op(wasm.OpI64DivS)
		fc.get(y)
		a.Op(wasm.OpI64Ne)
		a.End()
		a.End()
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
	fc.raiseIf(6, stmt)
}

// checkF2I raises 6 unless lo <= x < hi (NaN fails); f32 is promoted exactly first.
func (fc *fctx) checkF2I(v *ir.Value) {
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
	fc.raiseIf(6, v.Args[1])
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
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/codegen/ -count=1
gofmt -l internal/wasbas/codegen
go vet ./internal/wasbas/codegen/
```
Expected: `ok  	aurago/internal/wasbas/codegen`. `gofmt -l` prints nothing and `go vet` is silent. `TestSelectValidates` proves that every selected instruction sequence type-checks under `wasm.ValidateModule`. `TestLocalsPoolAndMarks` shows that a chain of block-local values shares one pooled local and that `stmt` records offset 0.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): codegen instruction selection and locals" -- internal/wasbas/codegen/locals.go internal/wasbas/codegen/select.go internal/wasbas/codegen/codegen_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/codegen` may appear.

### Task C10: CFG structuring and the irreducible dispatch loop

**Files:**
- Create: `internal/wasbas/codegen/irreducible.go`
- Create: `internal/wasbas/codegen/structure.go`
- Test: `internal/wasbas/codegen/structure_test.go`

This task turns a function's CFG into structured wasm control flow in two steps.

**Regions (`planRegions`, in `irreducible.go`).**
- The initial entries are the function entry plus the `fixed` blocks. Task C11 passes the state blocks of a resumable function as `fixed`.
- Every other reachable block joins the region of its predecessors. A block whose predecessors lie in two regions becomes an entry itself, and the assignment restarts.
- Each region is then checked for reducibility on its own subgraph. It has its own RPO and its own Cooper-Harvey-Kennedy dominators, and every retreating edge must target a dominator. If a region is irreducible, all of its blocks become entries and the whole analysis restarts. Entries only grow, so this terminates.
- Numbering: the entry region is 0, `fixed[k]` is 1 + k, and the remaining entries follow in function RPO.

**Emission (`emitFunc`, in `structure.go`).**
- With one region, the code is the dominator-tree structuring of Ramsey's "Beyond Relooper":
  - `doTree` wraps loop headers in `loop`.
  - `nodeWithin` opens one `block` per merge child, ordered by descending RPO.
  - A branch is a `br` to the loop label for back edges, a `br` to the block label for merge targets, and otherwise an inline `doTree`.
  - Edge arguments are moved into the target's params right before each transfer.
  - `switch` becomes n nested blocks plus `br_table`.
- With several regions, the whole body is a dispatch structure: `loop $dispatch`, then one nested `block` per region, then `br_table` on the region local `$rs`.
  - Region i's code follows the end of block i and is closed by `unreachable`.
  - An edge into another region is `local.set $rs N; br $dispatch`.
  - `TermDispatch` is `$rs = st + 1; br $dispatch`, which is valid because `fixed` numbers the state blocks 1 + k.
- Functions with results get a final `unreachable` before the body's `end`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/codegen/structure_test.go`
```go
package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func structured(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, f)
		if err := emitFunc(fc, nil); err != nil {
			return wasm.FuncBody{}, err
		}
		return fc.body()
	}
}

func i32c(b *ir.Block, x int64) *ir.Value {
	return builder{b}.aux(ir.OpConstI32, ir.I32, x)
}

// loopSwitchModule: Loop(n) sums 1, 2 or 0 per step chosen by a switch on i rem 3; $main calls it.
func loopSwitchModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("ls")
	m.Level = ir.L2
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4, b5, b6, b7 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	z := i32c(b0, 0)
	b0.SetJump(b1, z, z)
	i := b1.AddParam(ir.I32)
	acc := b1.AddParam(ir.I32)
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, i, n), ir.Edge{To: b2}, ir.Edge{To: b7})
	r := builder{b2}.v(ir.OpRemS, ir.I32, i, i32c(b2, 3))
	b2.SetSwitch(r, []ir.Edge{{To: b3}, {To: b4}}, ir.Edge{To: b5})
	b3.SetJump(b6, builder{b3}.v(ir.OpAdd, ir.I32, acc, i32c(b3, 1)))
	b4.SetJump(b6, builder{b4}.v(ir.OpAdd, ir.I32, acc, i32c(b4, 2)))
	b5.SetJump(b6, acc)
	v := b6.AddParam(ir.I32)
	b6.SetJump(b1, builder{b6}.v(ir.OpAdd, ir.I32, i, i32c(b6, 1)), v)
	b7.SetReturn(acc)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

// irreducibleModule: b1 and b2 jump into each other and both are entered from b0.
func irreducibleModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("irr")
	m.Level = ir.L2
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Irr", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	p := b0.Params[0]
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(builder{b0}.v(ir.OpLt, ir.I32, p, i32c(b0, 0)), ir.Edge{To: b1, Args: []*ir.Value{p}}, ir.Edge{To: b2, Args: []*ir.Value{p}})
	x := b1.AddParam(ir.I32)
	x1 := builder{b1}.v(ir.OpAdd, ir.I32, x, i32c(b1, 1))
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, x1, i32c(b1, 10)), ir.Edge{To: b2, Args: []*ir.Value{x1}}, ir.Edge{To: b3, Args: []*ir.Value{x1}})
	y := b2.AddParam(ir.I32)
	y1 := builder{b2}.v(ir.OpAdd, ir.I32, y, i32c(b2, 2))
	b2.SetIf(builder{b2}.v(ir.OpLt, ir.I32, y1, i32c(b2, 10)), ir.Edge{To: b1, Args: []*ir.Value{y1}}, ir.Edge{To: b3, Args: []*ir.Value{y1}})
	zv := b3.AddParam(ir.I32)
	b3.SetReturn(zv)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 3))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

func TestStructureLoopAndSwitch(t *testing.T) {
	m, f := loopSwitchModule()
	p := planRegions(f, nil)
	if len(p.entries) != 1 {
		t.Fatalf("%d regions, want 1", len(p.entries))
	}
	ri := p.infos[f.Entry()]
	if !ri.loop[f.Blocks[1]] || ri.merge[f.Blocks[1]] || !ri.merge[f.Blocks[6]] || ri.merge[f.Blocks[3]] {
		t.Errorf("loop/merge flags wrong: loop b1 %v merge b1 %v merge b6 %v", ri.loop[f.Blocks[1]], ri.merge[f.Blocks[1]], ri.merge[f.Blocks[6]])
	}
	if ri.idom[f.Blocks[6]] != f.Blocks[2] {
		t.Errorf("idom(b6) = b%d, want b2", ri.idom[f.Blocks[6]].ID)
	}
	buildWith(t, m, structured)
}

func TestStructureIrreducible(t *testing.T) {
	m, f := irreducibleModule()
	p := planRegions(f, nil)
	if len(p.entries) != 4 {
		t.Fatalf("%d regions, want 4 (every block of the irreducible region)", len(p.entries))
	}
	if p.num[f.Entry()] != 0 {
		t.Errorf("entry region number %d", p.num[f.Entry()])
	}
	buildWith(t, m, structured)
}

func TestFixedEntries(t *testing.T) {
	m := ir.NewModule("fx")
	m.Level = ir.L2
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(i32c(b0, 1), ir.Edge{To: b1}, ir.Edge{To: b2})
	b1.SetJump(b3)
	b2.SetJump(b3)
	b3.SetReturn()
	p := planRegions(f, []*ir.Block{b1})
	if len(p.entries) != 3 || p.num[b1] != 1 || p.num[b3] != 2 || p.region[b2] != b0 {
		t.Fatalf("entries %d, num b1 %d, num b3 %d", len(p.entries), p.num[b1], p.num[b3])
	}
	g := newGen(m, Options{})
	g.emitBody = func(fn *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, fn)
		if err := emitFunc(fc, []*ir.Block{b1}); err != nil {
			return wasm.FuncBody{}, err
		}
		return fc.body()
	}
	mod, err := g.build()
	if err != nil {
		t.Fatal(err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/codegen/ -run '(?i)(Structure|Fixed)' -count=1
```
Expected: FAIL, `[build failed]` with `undefined: emitFunc`, `undefined: planRegions`.

- [ ] **Step 3: Implement region planning and the reducibility check**

File: `internal/wasbas/codegen/irreducible.go`
```go
package codegen

import "aurago/internal/wasbas/ir"

// regionInfo describes one single-entry region: its own RPO, dominator tree,
// merge nodes (two or more forward in-edges) and loop headers.
type regionInfo struct {
	entry *ir.Block
	order []*ir.Block
	rpo   map[*ir.Block]int
	idom  map[*ir.Block]*ir.Block
	kids  map[*ir.Block][]*ir.Block
	merge map[*ir.Block]bool
	loop  map[*ir.Block]bool
}

// regionPlan maps every reachable block to its region entry; entries are listed
// by region number (entry 0, fixed[k] = 1 + k, then function RPO).
type regionPlan struct {
	region  map[*ir.Block]*ir.Block
	entries []*ir.Block
	num     map[*ir.Block]int
	infos   map[*ir.Block]*regionInfo
}

// planRegions splits f into single-entry reducible regions.
func planRegions(f *ir.Func, fixed []*ir.Block) *regionPlan {
	rpo := f.RPO()
	isEntry := map[*ir.Block]bool{rpo[0]: true}
	for _, b := range fixed {
		isEntry[b] = true
	}
	preds := map[*ir.Block][]*ir.Block{}
	for _, b := range rpo {
		for _, e := range b.Term.Succs {
			preds[e.To] = append(preds[e.To], b)
		}
	}
	for {
		region, conflict := assignRegions(rpo, preds, isEntry)
		if conflict != nil {
			isEntry[conflict] = true
			continue
		}
		infos := map[*ir.Block]*regionInfo{}
		split := false
		for _, e := range rpo {
			if !isEntry[e] {
				continue
			}
			ri, ok := analyzeRegion(e, region)
			if !ok {
				for b, r := range region {
					if r == e {
						isEntry[b] = true
					}
				}
				split = true
				break
			}
			infos[e] = ri
		}
		if split {
			continue
		}
		p := &regionPlan{region: region, num: map[*ir.Block]int{}, infos: infos}
		add := func(b *ir.Block) {
			if _, ok := p.num[b]; !ok {
				p.num[b] = len(p.entries)
				p.entries = append(p.entries, b)
			}
		}
		add(rpo[0])
		for _, b := range fixed {
			add(b)
		}
		for _, b := range rpo {
			if isEntry[b] {
				add(b)
			}
		}
		return p
	}
}

// assignRegions gives every non-entry block the region of its predecessors.
// It returns the first block whose predecessors lie in different regions.
func assignRegions(rpo []*ir.Block, preds map[*ir.Block][]*ir.Block, isEntry map[*ir.Block]bool) (map[*ir.Block]*ir.Block, *ir.Block) {
	region := map[*ir.Block]*ir.Block{}
	for _, b := range rpo {
		if isEntry[b] {
			region[b] = b
			continue
		}
		for _, p := range preds[b] {
			r, ok := region[p]
			if !ok {
				continue
			}
			if cur, ok := region[b]; ok && cur != r {
				return nil, b
			}
			region[b] = r
		}
	}
	for _, b := range rpo {
		if isEntry[b] {
			continue
		}
		for _, p := range preds[b] {
			if region[p] != region[b] {
				return nil, b
			}
		}
	}
	return region, nil
}

func intersect(idom []int, a, b int) int {
	for a != b {
		for a > b {
			a = idom[a]
		}
		for b > a {
			b = idom[b]
		}
	}
	return a
}

// analyzeRegion computes the region's RPO, dominators, merge nodes and loop
// headers. It reports false if the region is irreducible.
func analyzeRegion(e *ir.Block, region map[*ir.Block]*ir.Block) (*regionInfo, bool) {
	ri := &regionInfo{entry: e, rpo: map[*ir.Block]int{}, idom: map[*ir.Block]*ir.Block{}, kids: map[*ir.Block][]*ir.Block{},
		merge: map[*ir.Block]bool{}, loop: map[*ir.Block]bool{}}
	in := func(b *ir.Block) bool { return region[b] == e }
	type frame struct {
		b *ir.Block
		i int
	}
	seen := map[*ir.Block]bool{e: true}
	stack := []frame{{e, 0}}
	var post []*ir.Block
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.i < len(top.b.Term.Succs) {
			s := top.b.Term.Succs[top.i].To
			top.i++
			if in(s) && !seen[s] {
				seen[s] = true
				stack = append(stack, frame{s, 0})
			}
			continue
		}
		post = append(post, top.b)
		stack = stack[:len(stack)-1]
	}
	for i := len(post) - 1; i >= 0; i-- {
		ri.rpo[post[i]] = len(ri.order)
		ri.order = append(ri.order, post[i])
	}
	preds := map[*ir.Block][]*ir.Block{}
	for _, b := range ri.order {
		for _, ed := range b.Term.Succs {
			if in(ed.To) {
				preds[ed.To] = append(preds[ed.To], b)
			}
		}
	}
	n := len(ri.order)
	idom := make([]int, n)
	for i := range idom {
		idom[i] = -1
	}
	idom[0] = 0
	for changed := true; changed; {
		changed = false
		for i := 1; i < n; i++ {
			nd := -1
			for _, p := range preds[ri.order[i]] {
				j := ri.rpo[p]
				if idom[j] < 0 {
					continue
				}
				if nd < 0 {
					nd = j
				} else {
					nd = intersect(idom, j, nd)
				}
			}
			if nd != idom[i] {
				idom[i] = nd
				changed = true
			}
		}
	}
	for i := 1; i < n; i++ {
		b, p := ri.order[i], ri.order[idom[i]]
		ri.idom[b] = p
		ri.kids[p] = append(ri.kids[p], b)
	}
	reducible := true
	for i, b := range ri.order {
		fwd := 0
		for _, p := range preds[b] {
			j := ri.rpo[p]
			if j < i {
				fwd++
				continue
			}
			ri.loop[b] = true
			k := j
			for k != i && k != 0 {
				k = idom[k]
			}
			if k != i {
				reducible = false
			}
		}
		ri.merge[b] = fwd >= 2
	}
	return ri, reducible
}
```

- [ ] **Step 4: Implement the structured emitter**

File: `internal/wasbas/codegen/structure.go`
```go
package codegen

import (
	"sort"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

type ctxKind uint8

const (
	ctxOther ctxKind = iota
	ctxLoop
	ctxBlock
	ctxDispatch
)

// ctxEntry is one open wasm control construct: a loop headed by b, a block
// followed by b, the dispatch loop or anything else (if, switch case, region).
type ctxEntry struct {
	kind ctxKind
	b    *ir.Block
}

type structurer struct {
	fc   *fctx
	plan *regionPlan
	rs   uint32
	ctx  []ctxEntry
}

// emitFunc emits the code of fc.f. fixed lists blocks that start their own
// region with number 1 + k (the state blocks of a resumable function).
func emitFunc(fc *fctx, fixed []*ir.Block) error {
	f := fc.f
	a := &fc.a
	s := &structurer{fc: fc, plan: planRegions(f, fixed)}
	p := s.plan
	if len(p.entries) == 1 {
		s.doTree(p.entries[0], p.infos[p.entries[0]])
	} else {
		s.rs = fc.newLocal(wasm.I32)
		a.Loop(wasm.BlockEmpty)
		s.push(ctxDispatch, nil)
		n := len(p.entries)
		for i := 0; i < n; i++ {
			a.Block(wasm.BlockEmpty)
			s.push(ctxOther, nil)
		}
		a.LocalGet(s.rs)
		labels := make([]uint32, n-1)
		for i := range labels {
			labels[i] = uint32(i)
		}
		a.BrTable(labels, uint32(n-1))
		for _, e := range p.entries {
			s.end()
			if ri := p.infos[e]; ri != nil {
				s.doTree(e, ri)
			}
			a.Unreachable()
		}
		s.end()
	}
	if len(f.Results) > 0 {
		a.Unreachable()
	}
	return fc.err
}

func (s *structurer) push(kind ctxKind, b *ir.Block) {
	s.ctx = append(s.ctx, ctxEntry{kind: kind, b: b})
}

func (s *structurer) end() {
	s.fc.a.End()
	s.ctx = s.ctx[:len(s.ctx)-1]
}

// depth returns the branch depth of the innermost matching construct.
func (s *structurer) depth(kind ctxKind, b *ir.Block) uint32 {
	for i := len(s.ctx) - 1; i >= 0; i-- {
		if s.ctx[i].kind == kind && s.ctx[i].b == b {
			return uint32(len(s.ctx) - 1 - i)
		}
	}
	id := -1
	if b != nil {
		id = b.ID
	}
	s.fc.fail("no enclosing label of kind %d for block %d", kind, id)
	return 0
}

// doTree emits x and everything it dominates in the region.
func (s *structurer) doTree(x *ir.Block, ri *regionInfo) {
	var ys []*ir.Block
	for _, c := range ri.kids[x] {
		if ri.merge[c] {
			ys = append(ys, c)
		}
	}
	sort.Slice(ys, func(i, j int) bool { return ri.rpo[ys[i]] > ri.rpo[ys[j]] })
	if ri.loop[x] {
		s.fc.a.Loop(wasm.BlockEmpty)
		s.push(ctxLoop, x)
		s.nodeWithin(x, ys, ri)
		s.end()
		return
	}
	s.nodeWithin(x, ys, ri)
}

// nodeWithin wraps x's code in one block per merge child; each child's code follows its block.
func (s *structurer) nodeWithin(x *ir.Block, ys []*ir.Block, ri *regionInfo) {
	if len(ys) == 0 {
		if s.fc.values(x) != nil {
			return
		}
		s.term(x, ri)
		return
	}
	s.fc.a.Block(wasm.BlockEmpty)
	s.push(ctxBlock, ys[0])
	s.nodeWithin(x, ys[1:], ri)
	s.end()
	s.doTree(ys[0], ri)
}

func (s *structurer) term(x *ir.Block, ri *regionInfo) {
	fc := s.fc
	a := &fc.a
	t := x.Term
	switch t.Kind {
	case ir.TermJump:
		s.branch(x, t.Succs[0], ri)
	case ir.TermIf:
		fc.get(t.Cond)
		a.If(wasm.BlockEmpty)
		s.push(ctxOther, nil)
		s.branch(x, t.Succs[0], ri)
		a.Else()
		s.branch(x, t.Succs[1], ri)
		s.end()
	case ir.TermSwitch:
		n := len(t.Succs)
		for i := 0; i < n; i++ {
			a.Block(wasm.BlockEmpty)
			s.push(ctxOther, nil)
		}
		fc.get(t.Cond)
		labels := make([]uint32, n-1)
		for i := range labels {
			labels[i] = uint32(i)
		}
		a.BrTable(labels, uint32(n-1))
		for i := 0; i < n; i++ {
			s.end()
			s.branch(x, t.Succs[i], ri)
		}
	case ir.TermDispatch:
		s.dispatch(t)
	case ir.TermReturn:
		fc.ret(t.Args)
	case ir.TermUnreachable:
		a.Unreachable()
	default:
		fc.fail("b%d has no terminator", x.ID)
	}
}

// dispatch jumps to the state region st + 1 through the dispatch loop.
func (s *structurer) dispatch(t ir.Terminator) {
	fc := s.fc
	for k, e := range t.Succs {
		if len(e.Args) > 0 || s.plan.num[e.To] != 1+k || len(s.plan.entries) < 2 {
			fc.fail("dispatch target %d is not the fixed state region %d", k, 1+k)
			return
		}
	}
	fc.get(t.Cond)
	fc.a.I32Const(1)
	fc.a.Op(wasm.OpI32Add)
	fc.a.LocalSet(s.rs)
	fc.a.Br(s.depth(ctxDispatch, nil))
}

// branch moves the edge args and transfers control to e.To.
func (s *structurer) branch(src *ir.Block, e ir.Edge, ri *regionInfo) {
	fc := s.fc
	a := &fc.a
	t := e.To
	fc.edge(e)
	if s.plan.region[t] != ri.entry {
		n, ok := s.plan.num[t]
		if !ok {
			fc.fail("edge b%d -> b%d enters another region in the middle", src.ID, t.ID)
			return
		}
		a.I32Const(int32(n))
		a.LocalSet(s.rs)
		a.Br(s.depth(ctxDispatch, nil))
		return
	}
	switch {
	case ri.rpo[t] <= ri.rpo[src]:
		a.Br(s.depth(ctxLoop, t))
	case ri.merge[t]:
		a.Br(s.depth(ctxBlock, t))
	default:
		s.doTree(t, ri)
	}
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/codegen/ -count=1
gofmt -l internal/wasbas/codegen
go vet ./internal/wasbas/codegen/
```
Expected: `ok  	aurago/internal/wasbas/codegen`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): codegen CFG structuring and irreducible dispatch loop" -- internal/wasbas/codegen/irreducible.go internal/wasbas/codegen/structure.go internal/wasbas/codegen/structure_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/codegen` may appear.

---

### Task C11: resumable functions (region dispatch per spec §5.4)

**Files:**
- Create: `internal/wasbas/codegen/resumable.go`
- Modify (complete rewrite, keeps the C10 tests): `internal/wasbas/codegen/structure_test.go`

Resume points can sit inside loops, so a state block's jump into its continuation creates a second loop entry. Giving every state block a region of its own turns that join into a region entry too (C10's conflict rule). The loop then stays reducible within its regions, and the cross-region edges go through the dispatch loop. For each function:
- `emitFunction` passes the state blocks as `fixed`, in state order;
- it returns the body and the statement marks (Task C12's `Emit` collects the marks for the debug map);
- `stateBlocks` checks that there is exactly one block per state.

The tests lower hand-built L1 modules with `resume.Lower`, build them, and check the results with our validator:
- a loop that sleeps, in Release and IDE-Run;
- a user call returning a string fetched from `wb.input_line`.

Test files may import `resume`, the same way `conformance` tests import higher packages (Part 0 §3).

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/codegen/structure_test.go`
```go
package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

func structured(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, f)
		if err := emitFunc(fc, nil); err != nil {
			return wasm.FuncBody{}, err
		}
		return fc.body()
	}
}

func resumableBodies(g *gen) func(f *ir.Func) (wasm.FuncBody, error) {
	return func(f *ir.Func) (wasm.FuncBody, error) {
		body, _, err := g.emitFunction(f)
		return body, err
	}
}

func i32c(b *ir.Block, x int64) *ir.Value {
	return builder{b}.aux(ir.OpConstI32, ir.I32, x)
}

// loopSwitchModule: Loop(n) sums 1, 2 or 0 per step chosen by a switch on i rem 3; $main calls it.
func loopSwitchModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("ls")
	m.Level = ir.L2
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Loop", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4, b5, b6, b7 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	z := i32c(b0, 0)
	b0.SetJump(b1, z, z)
	i := b1.AddParam(ir.I32)
	acc := b1.AddParam(ir.I32)
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, i, n), ir.Edge{To: b2}, ir.Edge{To: b7})
	r := builder{b2}.v(ir.OpRemS, ir.I32, i, i32c(b2, 3))
	b2.SetSwitch(r, []ir.Edge{{To: b3}, {To: b4}}, ir.Edge{To: b5})
	b3.SetJump(b6, builder{b3}.v(ir.OpAdd, ir.I32, acc, i32c(b3, 1)))
	b4.SetJump(b6, builder{b4}.v(ir.OpAdd, ir.I32, acc, i32c(b4, 2)))
	b5.SetJump(b6, acc)
	v := b6.AddParam(ir.I32)
	b6.SetJump(b1, builder{b6}.v(ir.OpAdd, ir.I32, i, i32c(b6, 1)), v)
	b7.SetReturn(acc)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

// irreducibleModule: b1 and b2 jump into each other and both are entered from b0.
func irreducibleModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("irr")
	m.Level = ir.L2
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Irr", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	p := b0.Params[0]
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(builder{b0}.v(ir.OpLt, ir.I32, p, i32c(b0, 0)), ir.Edge{To: b1, Args: []*ir.Value{p}}, ir.Edge{To: b2, Args: []*ir.Value{p}})
	x := b1.AddParam(ir.I32)
	x1 := builder{b1}.v(ir.OpAdd, ir.I32, x, i32c(b1, 1))
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, x1, i32c(b1, 10)), ir.Edge{To: b2, Args: []*ir.Value{x1}}, ir.Edge{To: b3, Args: []*ir.Value{x1}})
	y := b2.AddParam(ir.I32)
	y1 := builder{b2}.v(ir.OpAdd, ir.I32, y, i32c(b2, 2))
	b2.SetIf(builder{b2}.v(ir.OpLt, ir.I32, y1, i32c(b2, 10)), ir.Edge{To: b1, Args: []*ir.Value{y1}}, ir.Edge{To: b3, Args: []*ir.Value{y1}})
	zv := b3.AddParam(ir.I32)
	b3.SetReturn(zv)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 3))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

func TestStructureLoopAndSwitch(t *testing.T) {
	m, f := loopSwitchModule()
	p := planRegions(f, nil)
	if len(p.entries) != 1 {
		t.Fatalf("%d regions, want 1", len(p.entries))
	}
	ri := p.infos[f.Entry()]
	if !ri.loop[f.Blocks[1]] || ri.merge[f.Blocks[1]] || !ri.merge[f.Blocks[6]] || ri.merge[f.Blocks[3]] {
		t.Errorf("loop/merge flags wrong: loop b1 %v merge b1 %v merge b6 %v", ri.loop[f.Blocks[1]], ri.merge[f.Blocks[1]], ri.merge[f.Blocks[6]])
	}
	if ri.idom[f.Blocks[6]] != f.Blocks[2] {
		t.Errorf("idom(b6) = b%d, want b2", ri.idom[f.Blocks[6]].ID)
	}
	buildWith(t, m, structured)
}

func TestStructureIrreducible(t *testing.T) {
	m, f := irreducibleModule()
	p := planRegions(f, nil)
	if len(p.entries) != 4 {
		t.Fatalf("%d regions, want 4 (every block of the irreducible region)", len(p.entries))
	}
	if p.num[f.Entry()] != 0 {
		t.Errorf("entry region number %d", p.num[f.Entry()])
	}
	buildWith(t, m, structured)
}

func TestFixedEntries(t *testing.T) {
	m := ir.NewModule("fx")
	m.Level = ir.L2
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(i32c(b0, 1), ir.Edge{To: b1}, ir.Edge{To: b2})
	b1.SetJump(b3)
	b2.SetJump(b3)
	b3.SetReturn()
	p := planRegions(f, []*ir.Block{b1})
	if len(p.entries) != 3 || p.num[b1] != 1 || p.num[b3] != 2 || p.region[b2] != b0 {
		t.Fatalf("entries %d, num b1 %d, num b3 %d", len(p.entries), p.num[b1], p.num[b3])
	}
	g := newGen(m, Options{})
	g.emitBody = func(fn *ir.Func) (wasm.FuncBody, error) {
		fc := newFctx(g, fn)
		if err := emitFunc(fc, []*ir.Block{b1}); err != nil {
			return wasm.FuncBody{}, err
		}
		return fc.body()
	}
	mod, err := g.build()
	if err != nil {
		t.Fatal(err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
}

// sleepLoopModule (L1): for i = 0 to 2: Sleep i; then @acc = i.
func sleepLoopModule() *ir.Module {
	m := ir.NewModule("sl")
	m.Level = ir.L1
	g := m.AddGlobal("acc", ir.I32)
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b0 := f.Entry()
	b1, b2, b3 := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetJump(b1, i32c(b0, 0))
	i := b1.AddParam(ir.I32)
	b1.SetIf(builder{b1}.v(ir.OpLt, ir.I32, i, i32c(b1, 3)), ir.Edge{To: b2}, ir.Edge{To: b3})
	hostCall(m, b2, "wb.sleep", ir.Void, i)
	b2.SetJump(b1, builder{b2}.v(ir.OpAdd, ir.I32, i, i32c(b2, 1)))
	gs := builder{b3}.v(ir.OpGlobalSet, ir.Void, i)
	gs.Global = g
	b3.SetReturn()
	return m
}

// askModule (L1): $main prints Ask(3); Ask reads a line, stores n in @g and returns the line.
func askModule() *ir.Module {
	m := ir.NewModule("ask")
	m.Level = ir.L1
	str := ir.Ref(m.StrType())
	g := m.AddGlobal("g", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	ask := m.NewFunc("Ask", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{str})
	mb := main.Entry()
	line := builder{mb}.v(ir.OpCall, str, i32c(mb, 3))
	line.Func = ask
	hostCall(m, mb, "wb.print_str", ir.Void, line)
	mb.SetReturn()
	ab := ask.Entry()
	in := hostCall(m, ab, "wb.input_line", str)
	gs := builder{ab}.v(ir.OpGlobalSet, ir.Void, ab.Params[0])
	gs.Global = g
	ab.SetReturn(in)
	return m
}

func TestResumableFunctions(t *testing.T) {
	cases := []struct {
		name    string
		build   func() *ir.Module
		profile ir.Profile
	}{
		{"sleep loop release", sleepLoopModule, ir.ProfileRelease},
		{"sleep loop ide", sleepLoopModule, ir.ProfileIDERun},
		{"ask release", askModule, ir.ProfileRelease},
		{"ask debug", askModule, ir.ProfileDebug},
	}
	for _, c := range cases {
		m := c.build()
		if c.profile == ir.ProfileDebug {
			m.Level = ir.L0
		}
		if err := resume.Lower(m, resume.Options{Profile: c.profile}); err != nil {
			t.Fatalf("%s: resume.Lower: %v", c.name, err)
		}
		for _, f := range m.Funcs {
			if !f.Resumable {
				continue
			}
			states, err := stateBlocks(f)
			if err != nil {
				t.Fatalf("%s: %s: %v", c.name, f.Name, err)
			}
			p := planRegions(f, states)
			for k, s := range states {
				if p.num[s] != 1+k {
					t.Errorf("%s: %s state %d has region %d", c.name, f.Name, k, p.num[s])
				}
			}
		}
		buildWith(t, m, resumableBodies)
	}
}

func TestStateBlocksRejectsGaps(t *testing.T) {
	f := &ir.Func{Name: "F", NumStates: 2}
	b := &ir.Block{Func: f, ResumeState: 0}
	f.Blocks = []*ir.Block{b}
	if _, err := stateBlocks(f); err == nil {
		t.Fatal("missing state 1 not reported")
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/codegen/ -run '(?i)(Resumable|StateBlocks)' -count=1
```
Expected: FAIL, `[build failed]` with `undefined: stateBlocks` and `g.emitFunction undefined`.

- [ ] **Step 3: Implement the resumable entry points**

File: `internal/wasbas/codegen/resumable.go`
```go
package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// stateBlocks returns the state blocks of a resumable function in state order.
func stateBlocks(f *ir.Func) ([]*ir.Block, error) {
	out := make([]*ir.Block, f.NumStates)
	for _, b := range f.Blocks {
		if b.ResumeState < 0 {
			continue
		}
		if b.ResumeState >= f.NumStates || out[b.ResumeState] != nil {
			return nil, fmt.Errorf("state %d has more than one block or is out of range", b.ResumeState)
		}
		out[b.ResumeState] = b
	}
	for k, b := range out {
		if b == nil {
			return nil, fmt.Errorf("state %d has no block", k)
		}
	}
	return out, nil
}

// emitFunction emits one IR function. A resumable function gets its state
// blocks as fixed regions 1 + k, so TermDispatch can jump to st + 1 and every
// continuation that a state block enters becomes a region entry.
// It returns the body and the statement marks (relative offset, stmt id).
func (g *gen) emitFunction(f *ir.Func) (wasm.FuncBody, [][2]int, error) {
	fc := newFctx(g, f)
	var fixed []*ir.Block
	if f.Resumable {
		states, err := stateBlocks(f)
		if err != nil {
			return wasm.FuncBody{}, nil, err
		}
		fixed = states
	}
	if err := emitFunc(fc, fixed); err != nil {
		return wasm.FuncBody{}, nil, err
	}
	body, err := fc.body()
	return body, fc.marks, err
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/codegen/ -count=1
gofmt -l internal/wasbas/codegen
go vet ./internal/wasbas/codegen/
```
Expected: `ok  	aurago/internal/wasbas/codegen`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): codegen region dispatch for resumable functions" -- internal/wasbas/codegen/resumable.go internal/wasbas/codegen/structure_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/codegen` may appear.

---

### Task C12: profiles, name section, debug map and `Emit`

**Files:**
- Create: `internal/wasbas/codegen/debugmap.go`
- Modify (complete rewrite, final version): `internal/wasbas/codegen/codegen.go`
- Test: `internal/wasbas/codegen/debugmap_test.go`

`Emit` (Part 0 §4.10) requires L2 and builds the module with `emitFunction`, collecting each function's statement marks. It does not validate (the compiler does). It then:
- appends the name section when `o.NameSection` is set. The name section covers:
  - the module;
  - all functions: imports as `wb.<name>`, then `Func.Name`, then the runtime names;
  - all non-function types;
  - all globals, including `wb_mode`, `wb_fuel`, `wb_sp` and `wb_stack`;
- encodes the module;
- builds the debug map v1 (Part 0 §7):
  - `profile` = `o.Profile.String()`;
  - `files` and `stmts` from the module;
  - `funcs` = every defined function in index order, where `range` is `Func.Src` for user functions and `$main` and null otherwise;
  - `offsets` = `[funcIndex, CodeBodyStart + relative mark offset, stmt]`, sorted stably by function and offset.

Every array in the JSON is non-nil. `Modules` is `core`, plus `console` when an emitted import lives in `console.js`. `Sizes`:
- `Code` = the sum of the body sizes;
- `Data` = the sum of the segment sizes;
- `Total` = the binary length.

The debug map is the same in every profile.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/codegen/debugmap_test.go`
```go
package codegen

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// stmtModule (L1): two statements in $main: x = 7 (unused) and Print "ok".
func stmtModule() *ir.Module {
	m := ir.NewModule("dm")
	m.Level = ir.L1
	file := m.AddFile("main.bas")
	s0 := m.AddStmt(ir.StmtInfo{File: file, Line: 1, Col: 1, EndLine: 1, EndCol: 9})
	s1 := m.AddStmt(ir.StmtInfo{File: file, Line: 2, Col: 1, EndLine: 2, EndCol: 12})
	str := ir.Ref(m.StrType())
	m.AddString([]uint16{'o', 'k'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = &ir.StmtInfo{File: file, Line: 1, Col: 1, EndLine: 2, EndCol: 12}
	b := builder{main.Entry()}
	b.aux(ir.OpStmtMark, ir.Void, int64(s0))
	b.aux(ir.OpConstI32, ir.I32, 7)
	b.aux(ir.OpStmtMark, ir.Void, int64(s1))
	hostCall(m, main.Entry(), "wb.print_str", ir.Void, b.aux(ir.OpConstStr, str, 0))
	main.Entry().SetReturn()
	return m
}

func emitStmtModule(t *testing.T, o Options) *Output {
	t.Helper()
	m := stmtModule()
	if err := resume.Lower(m, resume.Options{Profile: o.Profile}); err != nil {
		t.Fatal(err)
	}
	out, err := Emit(m, o)
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	return out
}

func TestEmitDebugMap(t *testing.T) {
	out := emitStmtModule(t, Options{Profile: ir.ProfileRelease})
	d := out.DebugMap
	if d.Version != 1 || d.Profile != "release" || !reflect.DeepEqual(d.Files, []string{"main.bas"}) {
		t.Errorf("header = %d %q %v", d.Version, d.Profile, d.Files)
	}
	if !reflect.DeepEqual(d.Stmts, [][5]int{{0, 1, 1, 1, 9}, {0, 2, 1, 2, 12}}) {
		t.Errorf("stmts = %v", d.Stmts)
	}
	if len(d.Funcs) != 1+rtCount || d.Funcs[0].Name != "$main" || d.Funcs[0].Index != 2 || d.Funcs[0].Range == nil || *d.Funcs[0].Range != [5]int{0, 1, 1, 2, 12} {
		t.Fatalf("funcs[0] = %+v", d.Funcs[0])
	}
	if d.Funcs[1].Name != "wb_abi_version" || d.Funcs[1].Index != 3 || d.Funcs[1].Range != nil {
		t.Errorf("funcs[1] = %+v", d.Funcs[1])
	}
	if len(d.Offsets) != 2 || d.Offsets[0][0] != 2 || d.Offsets[0][2] != 0 || d.Offsets[1][2] != 1 || d.Offsets[0][1] >= d.Offsets[1][1] {
		t.Fatalf("offsets = %v", d.Offsets)
	}
	for _, o := range d.Offsets {
		if out.Wasm[o[1]] != wasm.OpI32Const {
			t.Errorf("offset %#x points at %#x, want i32.const", o[1], out.Wasm[o[1]])
		}
	}
	js, err := d.JSON()
	if err != nil {
		t.Fatal(err)
	}
	want := `{"version":1,"profile":"release","files":["main.bas"],"stmts":[[0,1,1,1,9],[0,2,1,2,12]],"funcs":[{"name":"$main","index":2,"range":[0,1,1,2,12]},{"name":"wb_abi_version","index":3,"range":null}`
	if !strings.HasPrefix(string(js), want) {
		t.Errorf("JSON = %s", js)
	}
	var back DebugMap
	if err := json.Unmarshal(js, &back); err != nil || !reflect.DeepEqual(&back, d) {
		t.Errorf("JSON does not round-trip: %v", err)
	}
	if !reflect.DeepEqual(out.Modules, []string{"core", "console"}) || !reflect.DeepEqual(out.Imports, []string{"wb.print_str", "wb.rt_error"}) {
		t.Errorf("modules %v imports %v", out.Modules, out.Imports)
	}
	if out.Exports[0] != "memory" || len(out.Exports) != 8 {
		t.Errorf("exports = %v", out.Exports)
	}
	if out.Sizes.Total != len(out.Wasm) || out.Sizes.Data != 4 || out.Sizes.Code <= 0 {
		t.Errorf("sizes = %+v", out.Sizes)
	}
}

func TestNameSectionByOption(t *testing.T) {
	for _, named := range []bool{false, true} {
		out := emitStmtModule(t, Options{Profile: ir.ProfileIDERun, NameSection: named})
		mod, err := wasm.Decode(out.Wasm)
		if err != nil {
			t.Fatal(err)
		}
		has := len(mod.Customs) == 1 && mod.Customs[0].Name == "name"
		if has != named {
			t.Errorf("NameSection %v: customs = %d", named, len(mod.Customs))
		}
		if out.DebugMap.Profile != "ide" {
			t.Errorf("profile = %q", out.DebugMap.Profile)
		}
	}
}

func TestEmitRejectsNonL2(t *testing.T) {
	if _, err := Emit(stmtModule(), Options{Profile: ir.ProfileRelease}); err == nil || !strings.Contains(err.Error(), "L2") {
		t.Fatalf("err = %v", err)
	}
}

func TestEmptyArraysInJSON(t *testing.T) {
	d := &DebugMap{Version: 1, Profile: "debug"}
	d.normalize()
	js, _ := d.JSON()
	if string(js) != `{"version":1,"profile":"debug","files":[],"stmts":[],"funcs":[],"offsets":[]}` {
		t.Errorf("JSON = %s", js)
	}
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
go test ./internal/wasbas/codegen/ -run '(?i)(DebugMap|NameSection|NonL2|EmptyArrays)' -count=1
```
Expected: FAIL, `[build failed]` with `undefined: Emit`, `undefined: DebugMap`, `undefined: Output`.

- [ ] **Step 3: Implement the debug map and the name section**

File: `internal/wasbas/codegen/debugmap.go`
```go
package codegen

import (
	"encoding/json"
	"sort"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// DebugMap is the debug map v1 (Part 0 section 7).
type DebugMap struct {
	Version int         `json:"version"`
	Profile string      `json:"profile"`
	Files   []string    `json:"files"`
	Stmts   [][5]int    `json:"stmts"`
	Funcs   []DebugFunc `json:"funcs"`
	Offsets [][3]int    `json:"offsets"`
}

// DebugFunc names one defined wasm function; Range is null for rtlib, generated and runtime code.
type DebugFunc struct {
	Name  string  `json:"name"`
	Index int     `json:"index"`
	Range *[5]int `json:"range"`
}

// JSON returns the compact encoding with the fields in declaration order.
func (d *DebugMap) JSON() ([]byte, error) {
	d.normalize()
	return json.Marshal(d)
}

// normalize replaces nil arrays with empty ones so that JSON never shows null arrays.
func (d *DebugMap) normalize() {
	if d.Files == nil {
		d.Files = []string{}
	}
	if d.Stmts == nil {
		d.Stmts = [][5]int{}
	}
	if d.Funcs == nil {
		d.Funcs = []DebugFunc{}
	}
	if d.Offsets == nil {
		d.Offsets = [][3]int{}
	}
}

// debugMap builds the map from the encoded layout and the per-function statement marks.
func (g *gen) debugMap(lay wasm.Layout, marks map[*ir.Func][][2]int) *DebugMap {
	m := g.m
	d := &DebugMap{Version: 1, Profile: g.o.Profile.String(), Files: append([]string{}, m.Files...)}
	for _, s := range m.Stmts {
		d.Stmts = append(d.Stmts, [5]int{s.File, s.Line, s.Col, s.EndLine, s.EndCol})
	}
	for i, f := range m.Funcs {
		df := DebugFunc{Name: f.Name, Index: int(g.funcBase) + i}
		if f.Src != nil && (f.Kind == ir.FuncUser || f.Kind == ir.FuncMain) {
			r := [5]int{f.Src.File, f.Src.Line, f.Src.Col, f.Src.EndLine, f.Src.EndCol}
			df.Range = &r
		}
		d.Funcs = append(d.Funcs, df)
		for _, mk := range marks[f] {
			d.Offsets = append(d.Offsets, [3]int{df.Index, lay.CodeBodyStart[i] + mk[0], mk[1]})
		}
	}
	for k := 0; k < rtCount; k++ {
		d.Funcs = append(d.Funcs, DebugFunc{Name: rtNames[k], Index: int(g.rtIndex(k))})
	}
	sort.SliceStable(d.Offsets, func(i, j int) bool {
		a, b := d.Offsets[i], d.Offsets[j]
		if a[0] != b[0] {
			return a[0] < b[0]
		}
		return a[1] < b[1]
	})
	d.normalize()
	return d
}

// names builds the name section content.
func (g *gen) names() *wasm.Names {
	n := &wasm.Names{Module: g.m.Name}
	for _, ii := range g.imports {
		n.Funcs = append(n.Funcs, wasm.NameAssoc{Index: ii.index, Name: ii.name})
	}
	for i, f := range g.m.Funcs {
		n.Funcs = append(n.Funcs, wasm.NameAssoc{Index: g.funcBase + uint32(i), Name: f.Name})
	}
	for k := 0; k < rtCount; k++ {
		n.Funcs = append(n.Funcs, wasm.NameAssoc{Index: g.rtIndex(k), Name: rtNames[k]})
	}
	for _, h := range g.m.Types {
		n.Types = append(n.Types, wasm.NameAssoc{Index: g.typeIdx[h], Name: h.Name})
	}
	if g.synthStr {
		n.Types = append(n.Types, wasm.NameAssoc{Index: g.strIdx, Name: "str"})
	}
	if g.synthFrame {
		n.Types = append(n.Types, wasm.NameAssoc{Index: g.frameIdx, Name: "frame"})
	}
	n.Types = append(n.Types, wasm.NameAssoc{Index: g.stackIdx, Name: "wb_stack"})
	for i, gl := range g.m.Globals {
		n.Globals = append(n.Globals, wasm.NameAssoc{Index: uint32(i), Name: gl.Name})
	}
	n.Globals = append(n.Globals,
		wasm.NameAssoc{Index: g.gMode, Name: "wb_mode"},
		wasm.NameAssoc{Index: g.gFuel, Name: "wb_fuel"},
		wasm.NameAssoc{Index: g.gSp, Name: "wb_sp"},
		wasm.NameAssoc{Index: g.gStack, Name: "wb_stack"},
	)
	return n
}

// modules lists the JS host modules: "core" always, "console" if a console.js import is emitted.
func (g *gen) modules() []string {
	out := []string{"core"}
	for _, ii := range g.imports {
		if imp, ok := host.Lookup(ii.name); ok && imp.JSFile == "console.js" {
			return append(out, "console")
		}
	}
	return out
}
```

- [ ] **Step 4: Write the final `codegen.go` with `Emit` and `Output`**

File: `internal/wasbas/codegen/codegen.go`
```go
// Package codegen compiles verified L2 IR to a WebAssembly 3.0 (GC) module
// following the runtime ABI of Part 0 section 5.
package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// ScratchBase is the first byte of the string transfer area (Part 0 section 5.3).
const ScratchBase = 16

// Options selects the profile; NameSection is set by the compiler for Debug and IDE-Run.
type Options struct {
	Profile     ir.Profile
	NameSection bool
}

// Sizes reports the size of the code bodies, the data segments and the whole binary.
type Sizes struct{ Code, Data, Total int }

// Output is the result of Emit.
type Output struct {
	Wasm     []byte
	DebugMap *DebugMap
	Modules  []string
	Imports  []string
	Exports  []string
	Sizes    Sizes
}

// Emit compiles verified L2 to wasm. It does not validate (the compiler does).
func Emit(m *ir.Module, o Options) (*Output, error) {
	if m.Level != ir.L2 {
		return nil, fmt.Errorf("codegen: module is %s, want L2", m.Level)
	}
	g := newGen(m, o)
	marks := map[*ir.Func][][2]int{}
	g.emitBody = func(f *ir.Func) (wasm.FuncBody, error) {
		body, mk, err := g.emitFunction(f)
		marks[f] = mk
		return body, err
	}
	mod, err := g.build()
	if err != nil {
		return nil, fmt.Errorf("codegen: %v", err)
	}
	if o.NameSection {
		mod.Customs = append(mod.Customs, g.names().Custom())
	}
	bin, lay := mod.Encode()
	out := &Output{Wasm: bin, DebugMap: g.debugMap(lay, marks), Modules: g.modules(), Imports: g.importNames(), Exports: g.exportNames()}
	for _, c := range mod.Code {
		out.Sizes.Code += len(c.Body)
	}
	for _, d := range mod.Data {
		out.Sizes.Data += len(d.Bytes)
	}
	out.Sizes.Total = len(bin)
	return out, nil
}

const noType = ^uint32(0)

// gen holds the state of one module compilation.
type gen struct {
	m            *ir.Module
	o            Options
	mod          *wasm.Module
	emitBody     func(f *ir.Func) (wasm.FuncBody, error)
	typeIdx      map[*ir.HeapType]uint32
	strIdx       uint32
	frameIdx     uint32
	stackIdx     uint32
	nHeap        uint32
	synthStr     bool
	synthFrame   bool
	funcTypes    map[string]uint32
	funcTypeList []wasm.SubType
	imports      []*importInfo
	hostImp      map[int]*importInfo
	rtError      uint32
	funcBase     uint32
	rtBase       uint32
	gMode        uint32
	gFuel        uint32
	gSp          uint32
	gStack       uint32
}

func newGen(m *ir.Module, o Options) *gen {
	return &gen{m: m, o: o, funcTypes: map[string]uint32{}}
}

// build assembles the module. Bodies of IR functions come from g.emitBody.
func (g *gen) build() (*wasm.Module, error) {
	if g.m.Entry == nil {
		return nil, fmt.Errorf("module has no entry function")
	}
	if g.emitBody == nil {
		return nil, fmt.Errorf("no body emitter")
	}
	g.planTypes()
	if err := g.planImports(); err != nil {
		return nil, err
	}
	mod := &wasm.Module{}
	for _, ii := range g.imports {
		mod.Imports = append(mod.Imports, wasm.Import{Module: ii.module, Name: ii.field, Kind: wasm.ExternFunc, Type: g.funcType(ii.params, ii.results)})
	}
	g.funcBase = uint32(len(g.imports))
	g.rtBase = g.funcBase + uint32(len(g.m.Funcs))
	g.globals(mod)
	g.data(mod)
	for _, f := range g.m.Funcs {
		mod.Funcs = append(mod.Funcs, g.funcType(g.valTypes(f.Params), g.valTypes(f.Results)))
		body, err := g.emitBody(f)
		if err != nil {
			return nil, fmt.Errorf("%s: %v", f.Name, err)
		}
		mod.Code = append(mod.Code, body)
	}
	for _, rf := range g.runtimeFuncs() {
		mod.Funcs = append(mod.Funcs, g.funcType(rf.params, rf.results))
		mod.Code = append(mod.Code, wasm.FuncBody{Locals: rf.locals, Body: rf.body})
	}
	mod.Memories = []wasm.Limits{{Min: 1, Max: 1024, HasMax: true}}
	mod.Exports = g.exports()
	types := g.heapTypes()
	types = append(types, g.funcTypeList...)
	mod.Types = []wasm.RecGroup{{Explicit: true, Types: types}}
	g.mod = mod
	return mod, nil
}

func (g *gen) globals(mod *wasm.Module) {
	for _, gl := range g.m.Globals {
		t := g.valType(gl.Type)
		mod.Globals = append(mod.Globals, wasm.Global{Type: wasm.GlobalType{Type: t, Mutable: true}, Init: zeroInit(t)})
	}
	n := uint32(len(g.m.Globals))
	g.gMode, g.gFuel, g.gSp, g.gStack = n, n+1, n+2, n+3
	var fuel wasm.Asm
	fuel.I32Const(1000000)
	fuel.End()
	var stack wasm.Asm
	stack.I32Const(16)
	stack.ArrayNewDefault(g.stackIdx)
	stack.End()
	mod.Globals = append(mod.Globals,
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: zeroInit(wasm.I32)},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: fuel.Buf},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: zeroInit(wasm.I32)},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.RefNull(wasm.HeapType(g.stackIdx)), Mutable: true}, Init: stack.Buf},
	)
}

// zeroInit is the constant expression of the zero (or null) value of t.
func zeroInit(t wasm.ValType) []byte {
	var a wasm.Asm
	switch t.Kind {
	case wasm.KindI32:
		a.I32Const(0)
	case wasm.KindI64:
		a.I64Const(0)
	case wasm.KindF32:
		a.F32Const(0)
	case wasm.KindF64:
		a.F64Const(0)
	default:
		a.RefNull(t.Heap)
	}
	a.End()
	return a.Buf
}

func (g *gen) data(mod *wasm.Module) {
	for _, s := range g.m.Strings {
		b := make([]byte, 2*len(s))
		for i, u := range s {
			b[2*i] = byte(u)
			b[2*i+1] = byte(u >> 8)
		}
		mod.Data = append(mod.Data, wasm.Data{Passive: true, Bytes: b})
	}
	mod.HasDataCount = len(mod.Data) > 0
}

func (g *gen) exports() []wasm.Export {
	out := []wasm.Export{{Name: "memory", Kind: wasm.ExternMemory, Index: 0}}
	for k := rtAbiVersion; k <= rtStrIn; k++ {
		out = append(out, wasm.Export{Name: rtNames[k], Kind: wasm.ExternFunc, Index: g.rtIndex(k)})
	}
	return out
}

func (g *gen) exportNames() []string {
	var out []string
	for _, e := range g.exports() {
		out = append(out, e.Name)
	}
	return out
}

func (g *gen) importNames() []string {
	var out []string
	for _, ii := range g.imports {
		out = append(out, ii.name)
	}
	return out
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
go test ./internal/wasbas/codegen/ -count=1
gofmt -l internal/wasbas/codegen
go vet ./internal/wasbas/codegen/
```
Expected: `ok  	aurago/internal/wasbas/codegen`. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): codegen Emit, name section and debug map v1" -- internal/wasbas/codegen/debugmap.go internal/wasbas/codegen/codegen.go internal/wasbas/codegen/debugmap_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/codegen` may appear.

### Task C13: end-to-end validation of sample programs in all profiles

**Files:**
- Modify (complete rewrite, keeps every C12 test): `internal/wasbas/codegen/debugmap_test.go`

This task closes Part C with an end-to-end contract test. The sample programs are every `internal/wasbas/testdata/l2/*.bas` (from Task C7) plus every `internal/wasbas/testdata/conformance/*.bas` that Part E has landed. The l2 programs are always required; the corpus is optional so this task does not depend on the order of Part E's batches.

Each program is compiled in Debug, IDE-Run and Release through `sema`, `lower`, `opt` (not in Debug), `resume.Lower` and `Emit`. Name sections are generated for Debug and IDE-Run only, as the compiler sets them. Each compilation must satisfy:
- `wasm.Validate` accepts the binary. This is our V8-equivalent check, and it also rejects any EH or typed-function-reference instruction (Part 0 §14).
- `wb.rt_error` is imported, `Modules` starts with `core`, and the exports are the eight ABI exports.
- The name section is present exactly in Debug and IDE-Run.
- The debug map is consistent:
  - its profile string matches;
  - `funcs` has every defined function at `len(Imports) + position`;
  - `offsets` are sorted and lie inside the binary;
  - every `stmt` in reachable code has at least one offset (Part 0 §7).
- Emitting the same program twice gives identical bytes (checked in IDE-Run).

Test files may import higher packages, like `conformance`'s tests (Part 0 §3), and nothing imports `codegen` back. The test needs Parts A and B (sema, lower, opt) and Task C7, so it runs in batch 4.

- [ ] **Step 1: Write the test**

File: `internal/wasbas/codegen/debugmap_test.go`
```go
package codegen

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

// stmtModule (L1): two statements in $main: x = 7 (unused) and Print "ok".
func stmtModule() *ir.Module {
	m := ir.NewModule("dm")
	m.Level = ir.L1
	file := m.AddFile("main.bas")
	s0 := m.AddStmt(ir.StmtInfo{File: file, Line: 1, Col: 1, EndLine: 1, EndCol: 9})
	s1 := m.AddStmt(ir.StmtInfo{File: file, Line: 2, Col: 1, EndLine: 2, EndCol: 12})
	str := ir.Ref(m.StrType())
	m.AddString([]uint16{'o', 'k'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = &ir.StmtInfo{File: file, Line: 1, Col: 1, EndLine: 2, EndCol: 12}
	b := builder{main.Entry()}
	b.aux(ir.OpStmtMark, ir.Void, int64(s0))
	b.aux(ir.OpConstI32, ir.I32, 7)
	b.aux(ir.OpStmtMark, ir.Void, int64(s1))
	hostCall(m, main.Entry(), "wb.print_str", ir.Void, b.aux(ir.OpConstStr, str, 0))
	main.Entry().SetReturn()
	return m
}

func emitStmtModule(t *testing.T, o Options) *Output {
	t.Helper()
	m := stmtModule()
	if err := resume.Lower(m, resume.Options{Profile: o.Profile}); err != nil {
		t.Fatal(err)
	}
	out, err := Emit(m, o)
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	return out
}

func TestEmitDebugMap(t *testing.T) {
	out := emitStmtModule(t, Options{Profile: ir.ProfileRelease})
	d := out.DebugMap
	if d.Version != 1 || d.Profile != "release" || !reflect.DeepEqual(d.Files, []string{"main.bas"}) {
		t.Errorf("header = %d %q %v", d.Version, d.Profile, d.Files)
	}
	if !reflect.DeepEqual(d.Stmts, [][5]int{{0, 1, 1, 1, 9}, {0, 2, 1, 2, 12}}) {
		t.Errorf("stmts = %v", d.Stmts)
	}
	if len(d.Funcs) != 1+rtCount || d.Funcs[0].Name != "$main" || d.Funcs[0].Index != 2 || d.Funcs[0].Range == nil || *d.Funcs[0].Range != [5]int{0, 1, 1, 2, 12} {
		t.Fatalf("funcs[0] = %+v", d.Funcs[0])
	}
	if d.Funcs[1].Name != "wb_abi_version" || d.Funcs[1].Index != 3 || d.Funcs[1].Range != nil {
		t.Errorf("funcs[1] = %+v", d.Funcs[1])
	}
	if len(d.Offsets) != 2 || d.Offsets[0][0] != 2 || d.Offsets[0][2] != 0 || d.Offsets[1][2] != 1 || d.Offsets[0][1] >= d.Offsets[1][1] {
		t.Fatalf("offsets = %v", d.Offsets)
	}
	for _, o := range d.Offsets {
		if out.Wasm[o[1]] != wasm.OpI32Const {
			t.Errorf("offset %#x points at %#x, want i32.const", o[1], out.Wasm[o[1]])
		}
	}
	js, err := d.JSON()
	if err != nil {
		t.Fatal(err)
	}
	want := `{"version":1,"profile":"release","files":["main.bas"],"stmts":[[0,1,1,1,9],[0,2,1,2,12]],"funcs":[{"name":"$main","index":2,"range":[0,1,1,2,12]},{"name":"wb_abi_version","index":3,"range":null}`
	if !strings.HasPrefix(string(js), want) {
		t.Errorf("JSON = %s", js)
	}
	var back DebugMap
	if err := json.Unmarshal(js, &back); err != nil || !reflect.DeepEqual(&back, d) {
		t.Errorf("JSON does not round-trip: %v", err)
	}
	if !reflect.DeepEqual(out.Modules, []string{"core", "console"}) || !reflect.DeepEqual(out.Imports, []string{"wb.print_str", "wb.rt_error"}) {
		t.Errorf("modules %v imports %v", out.Modules, out.Imports)
	}
	if out.Exports[0] != "memory" || len(out.Exports) != 8 {
		t.Errorf("exports = %v", out.Exports)
	}
	if out.Sizes.Total != len(out.Wasm) || out.Sizes.Data != 4 || out.Sizes.Code <= 0 {
		t.Errorf("sizes = %+v", out.Sizes)
	}
}

func TestNameSectionByOption(t *testing.T) {
	for _, named := range []bool{false, true} {
		out := emitStmtModule(t, Options{Profile: ir.ProfileIDERun, NameSection: named})
		mod, err := wasm.Decode(out.Wasm)
		if err != nil {
			t.Fatal(err)
		}
		has := len(mod.Customs) == 1 && mod.Customs[0].Name == "name"
		if has != named {
			t.Errorf("NameSection %v: customs = %d", named, len(mod.Customs))
		}
		if out.DebugMap.Profile != "ide" {
			t.Errorf("profile = %q", out.DebugMap.Profile)
		}
	}
}

func TestEmitRejectsNonL2(t *testing.T) {
	if _, err := Emit(stmtModule(), Options{Profile: ir.ProfileRelease}); err == nil || !strings.Contains(err.Error(), "L2") {
		t.Fatalf("err = %v", err)
	}
}

func TestEmptyArraysInJSON(t *testing.T) {
	d := &DebugMap{Version: 1, Profile: "debug"}
	d.normalize()
	js, _ := d.JSON()
	if string(js) != `{"version":1,"profile":"debug","files":[],"stmts":[],"funcs":[],"offsets":[]}` {
		t.Errorf("JSON = %s", js)
	}
}

// compileProgram runs the full pipeline of one profile on a source file.
func compileProgram(t *testing.T, path string, p ir.Profile) (*ir.Module, *Output) {
	t.Helper()
	text, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	res := sema.CheckSource(path, string(text), sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("%s: sema errors", path)
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("%s: lower: %+v", path, diags)
	}
	if p != ir.ProfileDebug {
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			t.Fatalf("%s: opt: %v", path, err)
		}
	}
	if err := resume.Lower(m, resume.Options{Profile: p}); err != nil {
		t.Fatalf("%s: resume.Lower(%s): %v", path, p, err)
	}
	out, err := Emit(m, Options{Profile: p, NameSection: p != ir.ProfileRelease})
	if err != nil {
		t.Fatalf("%s: Emit(%s): %v", path, p, err)
	}
	return m, out
}

// samplePrograms lists testdata/l2 (required) and the conformance corpus (when present).
func samplePrograms(t *testing.T) []string {
	t.Helper()
	l2, err := filepath.Glob(filepath.Join("..", "testdata", "l2", "*.bas"))
	if err != nil || len(l2) < 3 {
		t.Fatalf("testdata/l2 programs: %v, %v", l2, err)
	}
	corpus, err := filepath.Glob(filepath.Join("..", "testdata", "conformance", "*.bas"))
	if err != nil {
		t.Fatal(err)
	}
	return append(l2, corpus...)
}

func checkOutput(t *testing.T, name string, p ir.Profile, m *ir.Module, out *Output) {
	t.Helper()
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Errorf("%s %s: Validate: %v", name, p, err)
		return
	}
	hasErr := false
	for _, imp := range out.Imports {
		if imp == "wb.rt_error" {
			hasErr = true
		}
	}
	if !hasErr || len(out.Modules) == 0 || out.Modules[0] != "core" || len(out.Exports) != 8 {
		t.Errorf("%s %s: imports %v modules %v exports %v", name, p, out.Imports, out.Modules, out.Exports)
	}
	mod, err := wasm.Decode(out.Wasm)
	if err != nil {
		t.Fatal(err)
	}
	named := len(mod.Customs) == 1 && mod.Customs[0].Name == "name"
	if named != (p != ir.ProfileRelease) {
		t.Errorf("%s %s: name section present = %v", name, p, named)
	}
	d := out.DebugMap
	if d.Profile != p.String() || len(d.Stmts) != len(m.Stmts) || len(d.Funcs) != len(m.Funcs)+rtCount {
		t.Errorf("%s %s: debug map profile %q, %d stmts, %d funcs", name, p, d.Profile, len(d.Stmts), len(d.Funcs))
	}
	for i, df := range d.Funcs {
		if df.Index != len(out.Imports)+i {
			t.Errorf("%s %s: funcs[%d] %s has index %d", name, p, i, df.Name, df.Index)
			break
		}
	}
	have := map[int]bool{}
	for i, o := range d.Offsets {
		if o[1] <= 0 || o[1] >= len(out.Wasm) {
			t.Errorf("%s %s: offset %v outside the binary", name, p, o)
		}
		if i > 0 && (d.Offsets[i-1][0] > o[0] || (d.Offsets[i-1][0] == o[0] && d.Offsets[i-1][1] > o[1])) {
			t.Errorf("%s %s: offsets not sorted at %d", name, p, i)
		}
		have[o[2]] = true
	}
	for _, f := range m.Funcs {
		for _, b := range f.RPO() {
			for _, v := range b.Values {
				if v.Op == ir.OpStmtMark && !have[int(v.AuxInt)] {
					t.Errorf("%s %s: stmt #%d in %s has no offset", name, p, v.AuxInt, f.Name)
				}
			}
		}
	}
}

func TestEndToEndPrograms(t *testing.T) {
	profiles := []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease}
	for _, path := range samplePrograms(t) {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		for _, p := range profiles {
			m, out := compileProgram(t, path, p)
			checkOutput(t, name, p, m, out)
		}
		_, again := compileProgram(t, path, ir.ProfileIDERun)
		_, first := compileProgram(t, path, ir.ProfileIDERun)
		if !bytes.Equal(first.Wasm, again.Wasm) {
			t.Errorf("%s: two IDE-Run compilations differ", name)
		}
	}
}
```

- [ ] **Step 2: Run the test**

```bash
go test ./internal/wasbas/codegen/ -run '(?i)(EndToEnd|DebugMap|NameSection|NonL2|EmptyArrays)' -count=1
```
Expected: PASS. Run the same command with `-v` and count the `PASS` lines. `TestEndToEndPrograms` takes a few seconds even with the full conformance corpus (about 200 programs × 4 compilations).

If an e2e check fails, the failure message names the program, the profile and the check, and the fix belongs in the owning package:
- `Validate` errors point at codegen instruction selection or structuring (C9–C11).
- Missing offsets point at a `stmt` that structuring did not emit (C10).
- `resume.Lower` errors point at the resume rewrite (C7).

- [ ] **Step 3: Run the whole backend**

```bash
go test ./internal/wasbas/wasm/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ -count=1
gofmt -l internal/wasbas/wasm internal/wasbas/resume internal/wasbas/codegen
go vet ./internal/wasbas/wasm/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/
```
Expected: three `ok` lines. `gofmt -l` prints nothing and `go vet` is silent.

- [ ] **Step 4: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): end-to-end backend validation in all profiles" -- internal/wasbas/codegen/debugmap_test.go
```
Re-run detect-changes while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas/codegen` may appear.
