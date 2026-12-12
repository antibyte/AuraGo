// Package wasm encodes, decodes and validates WebAssembly 3.0 binary modules
// for the WasBas P1 feature set: MVP, multi-value, bulk memory with the data
// count section, sign extension, non-trapping float-to-int and GC (structs,
// arrays, subtyping, ref.test, ref.cast, br_on_cast), and local SIMD128
// operations for array loops. Exception handling and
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
	I32  = ValType{Kind: KindI32}
	I64  = ValType{Kind: KindI64}
	F32  = ValType{Kind: KindF32}
	F64  = ValType{Kind: KindF64}
	V128 = ValType{Kind: KindV128}
	I8   = ValType{Kind: KindI8}
	I16  = ValType{Kind: KindI16}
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
