// Package types is the WasBas type model (Part 0 section 4.4): basic types,
// interned array types, TYPE structs, procedure signatures, promotion and
// widening, and typed constants (const.go).
package types

import (
	"strings"
	"sync"

	"aurago/internal/wasbas/source"
)

// Kind classifies a type.
type Kind uint8

const (
	Invalid Kind = iota
	Void
	Integer
	Long
	Single
	Double
	Boolean
	String
	Array
	Struct
	Proc
)

// Type is any WasBas type. String gives "Integer", "String", "Integer()",
// "Double(,)", "Point", "Function(Integer, String) As Long".
type Type interface {
	Kind() Kind
	String() string
}

// Basic is a predeclared type.
type Basic struct {
	kind Kind
	name string
}

// Kind returns the basic kind.
func (b *Basic) Kind() Kind { return b.kind }

// String returns the type name.
func (b *Basic) String() string { return b.name }

// The predeclared types.
var (
	TInvalid = &Basic{Invalid, "invalid"}
	TVoid    = &Basic{Void, "Void"}
	TInteger = &Basic{Integer, "Integer"}
	TLong    = &Basic{Long, "Long"}
	TSingle  = &Basic{Single, "Single"}
	TDouble  = &Basic{Double, "Double"}
	TBoolean = &Basic{Boolean, "Boolean"}
	TString  = &Basic{String, "String"}
)

// ArrayType is an array of Elem with Rank dimensions.
type ArrayType struct {
	Elem Type
	Rank int
}

// Kind returns Array.
func (a *ArrayType) Kind() Kind { return Array }

// String returns "Elem()" with Rank-1 commas.
func (a *ArrayType) String() string {
	return a.Elem.String() + "(" + strings.Repeat(",", a.Rank-1) + ")"
}

type arrayKey struct {
	elem Type
	rank int
}

var arrayMu sync.Mutex

var arrayTypes = map[arrayKey]*ArrayType{}

// NewArray interns: identical (elem, rank) give the same pointer.
func NewArray(elem Type, rank int) *ArrayType {
	arrayMu.Lock()
	defer arrayMu.Unlock()
	k := arrayKey{elem: elem, rank: rank}
	if a, ok := arrayTypes[k]; ok {
		return a
	}
	a := &ArrayType{Elem: elem, Rank: rank}
	arrayTypes[k] = a
	return a
}

// StructType is a TYPE. Name is the declared spelling; Index is the position in
// sema.Program.Types.
type StructType struct {
	Name   string
	Fields []*Field
	Decl   source.Span
	Index  int
	Module string // IR prefix of the declaring module; "" for the entry module
}

// IRName is the name lowering uses: the TYPE name, qualified by its module
// prefix for TYPEs of imported modules.
func (s *StructType) IRName() string {
	if s.Module == "" {
		return s.Name
	}
	return s.Module + "." + s.Name
}

// Kind returns Struct.
func (s *StructType) Kind() Kind { return Struct }

// String returns the declared name.
func (s *StructType) String() string { return s.Name }

// Field returns the field with the given name (case-insensitive), or nil.
func (s *StructType) Field(name string) *Field {
	for _, f := range s.Fields {
		if strings.EqualFold(f.Name, name) {
			return f
		}
	}
	return nil
}

// Field is a TYPE field. Type is an *ArrayType for array fields, whose constant
// bounds are in Dims.
type Field struct {
	Name  string
	Type  Type
	Index int
	Decl  source.Span
	Dims  []Dim
}

// Dim is one constant array dimension.
type Dim struct{ Lower, Upper int64 }

// Param is a procedure parameter. ByRef is effective (ModeDefault means false in
// P1); Default is non-nil iff Optional; Type is an *ArrayType for array params.
type Param struct {
	Name     string
	Type     Type
	ByRef    bool
	Optional bool
	Default  *ConstValue
	Array    bool
}

// Signature is a procedure type; Result is TVoid for Subs.
type Signature struct {
	Params []*Param
	Result Type
}

// Kind returns Proc.
func (s *Signature) Kind() Kind { return Proc }

// String returns "Function(Integer, String) As Long" or "Sub(Double())".
func (s *Signature) String() string {
	parts := make([]string, len(s.Params))
	for i, p := range s.Params {
		parts[i] = p.Type.String()
	}
	list := "(" + strings.Join(parts, ", ") + ")"
	if s.Result == nil || s.Result.Kind() == Void {
		return "Sub" + list
	}
	return "Function" + list + " As " + s.Result.String()
}

// Identical reports type identity: the same basic, struct or interned array;
// arrays and signatures are also compared structurally.
func Identical(a, b Type) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	if a == b {
		return true
	}
	switch x := a.(type) {
	case *ArrayType:
		y, ok := b.(*ArrayType)
		return ok && x.Rank == y.Rank && Identical(x.Elem, y.Elem)
	case *Signature:
		y, ok := b.(*Signature)
		if !ok || len(x.Params) != len(y.Params) || !Identical(x.Result, y.Result) {
			return false
		}
		for i, p := range x.Params {
			q := y.Params[i]
			if p.ByRef != q.ByRef || p.Optional != q.Optional || !Identical(p.Type, q.Type) {
				return false
			}
		}
		return true
	}
	return false
}

func kindOf(t Type) Kind {
	if t == nil {
		return Invalid
	}
	return t.Kind()
}

// IsNumeric reports Integer, Long, Single or Double.
func IsNumeric(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || k == Single || k == Double
}

// IsInteger reports Integer or Long.
func IsInteger(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long
}

// IsFloat reports Single or Double.
func IsFloat(t Type) bool {
	k := kindOf(t)
	return k == Single || k == Double
}

func numericRank(t Type) int {
	switch kindOf(t) {
	case Integer:
		return 0
	case Long:
		return 1
	case Single:
		return 2
	case Double:
		return 3
	}
	return -1
}

// Widens reports implicit widening (Integer→Long/Single/Double, Long→Single/Double,
// Single→Double) or identity.
func Widens(from, to Type) bool {
	if Identical(from, to) {
		return true
	}
	rf, rt := numericRank(from), numericRank(to)
	return rf >= 0 && rt >= 0 && rf < rt
}

// Promote returns the arithmetic result type (lattice Integer < Long < Single <
// Double; the maximum), or nil if either operand is not numeric.
func Promote(a, b Type) Type {
	ra, rb := numericRank(a), numericRank(b)
	if ra < 0 || rb < 0 {
		return nil
	}
	if ra >= rb {
		return a
	}
	return b
}

// Primitive maps "integer", "long", "single", "double", "boolean", "string"
// (case-insensitive) to the basic type; nil otherwise.
func Primitive(name string) Type {
	switch strings.ToLower(name) {
	case "integer":
		return TInteger
	case "long":
		return TLong
	case "single":
		return TSingle
	case "double":
		return TDouble
	case "boolean":
		return TBoolean
	case "string":
		return TString
	}
	return nil
}
