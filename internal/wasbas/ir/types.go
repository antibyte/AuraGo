package ir

import (
	"fmt"
	"strings"
)

// Level is the IR level of a module: L0 lowered, L1 optimized, L2 resumable.
type Level uint8

const (
	L0 Level = 0
	L1 Level = 1
	L2 Level = 2
)

// String returns "L0", "L1" or "L2".
func (l Level) String() string {
	return fmt.Sprintf("L%d", uint8(l))
}

// Profile is the build profile recorded by resume.Lower.
type Profile uint8

const (
	ProfileNone Profile = iota
	ProfileDebug
	ProfileIDERun
	ProfileRelease
)

// String returns "none", "debug", "ide" or "release".
func (p Profile) String() string {
	switch p {
	case ProfileNone:
		return "none"
	case ProfileDebug:
		return "debug"
	case ProfileIDERun:
		return "ide"
	case ProfileRelease:
		return "release"
	}
	return fmt.Sprintf("profile(%d)", uint8(p))
}

// ParseProfile accepts "debug", "ide" and "release".
func ParseProfile(s string) (Profile, error) {
	switch s {
	case "debug":
		return ProfileDebug, nil
	case "ide":
		return ProfileIDERun, nil
	case "release":
		return ProfileRelease, nil
	}
	return ProfileNone, fmt.Errorf("unknown profile %q (want debug, ide or release)", s)
}

// Kind classifies a value type.
type Kind uint8

const (
	KVoid Kind = iota
	KI32
	KI64
	KF32
	KF64
	KRef
	KTuple
)

// Type is a value type. Heap is set for KRef, Elems for KTuple.
type Type struct {
	Kind  Kind
	Heap  *HeapType
	Elems []Type
}

var (
	Void = Type{}
	I32  = Type{Kind: KI32}
	I64  = Type{Kind: KI64}
	F32  = Type{Kind: KF32}
	F64  = Type{Kind: KF64}
)

// Ref returns the reference type to h.
func Ref(h *HeapType) Type { return Type{Kind: KRef, Heap: h} }

// Tuple returns a tuple type (call results with two or more values).
func Tuple(ts ...Type) Type { return Type{Kind: KTuple, Elems: append([]Type(nil), ts...)} }

// Equal reports structural equality; refs compare by heap type identity.
func (t Type) Equal(u Type) bool {
	if t.Kind != u.Kind {
		return false
	}
	switch t.Kind {
	case KRef:
		return t.Heap == u.Heap
	case KTuple:
		if len(t.Elems) != len(u.Elems) {
			return false
		}
		for i := range t.Elems {
			if !t.Elems[i].Equal(u.Elems[i]) {
				return false
			}
		}
	}
	return true
}

// String renders "i32", "ref $str", "(i32, ref $str)" or "void".
func (t Type) String() string {
	switch t.Kind {
	case KVoid:
		return "void"
	case KI32:
		return "i32"
	case KI64:
		return "i64"
	case KF32:
		return "f32"
	case KF64:
		return "f64"
	case KRef:
		if t.Heap == nil {
			return "ref $?"
		}
		return "ref $" + t.Heap.Name
	case KTuple:
		parts := make([]string, len(t.Elems))
		for i, e := range t.Elems {
			parts[i] = e.String()
		}
		return "(" + strings.Join(parts, ", ") + ")"
	}
	return fmt.Sprintf("kind(%d)", uint8(t.Kind))
}

// IsInt reports i32 or i64.
func (t Type) IsInt() bool { return t.Kind == KI32 || t.Kind == KI64 }

// IsFloat reports f32 or f64.
func (t Type) IsFloat() bool { return t.Kind == KF32 || t.Kind == KF64 }

func isNum(t Type) bool { return t.IsInt() || t.IsFloat() }

// typeTag names a value type inside generated heap type names.
func typeTag(t Type) string {
	if t.Kind == KRef && t.Heap != nil {
		return t.Heap.Name
	}
	return t.String()
}

// HeapKind classifies heap types.
type HeapKind uint8

const (
	HString HeapKind = iota + 1
	HData
	HArray
	HStruct
	HFrame
	HClass
)

// Field is a named struct, array-object or frame field.
type Field struct {
	Name string
	Type Type
}

// HeapType is a GC heap type of the module. Pack is the packed storage of an HData of I32
// (P5b Part F): 0 stores 32 bits per element, NarrowS8/NarrowU8 8 bits and NarrowS16/NarrowU16
// 16 bits, and the kind's signedness says how data.get extends. Values stay I32.
type HeapType struct {
	Index  int
	Kind   HeapKind
	Name   string
	Elem   Type
	Rank   int
	Data   *HeapType
	Fields []Field
	Super  *HeapType
	Pack   NarrowKind
}

// DerivesFrom reports whether h is b or reaches b through its Super chain.
func (h *HeapType) DerivesFrom(b *HeapType) bool {
	for k := h; k != nil; k = k.Super {
		if k == b {
			return true
		}
	}
	return false
}
