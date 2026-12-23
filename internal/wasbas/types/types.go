// Package types is the WasBas type model (Part 0 section 4.4): basic types,
// interned array types, TYPE structs, classes, interfaces, enums and their
// members (P4a), procedure signatures, promotion and widening, and typed
// constants (const.go).
package types

import (
	"strconv"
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
	Class
	Interface
	Enum
	Nothing
	// P4b (section 6.1): appended, so the kinds above keep their values.
	Byte
	SByte
	Short
	UShort
	FixedString
	Scalar // canonical exact scalar payload, distinguished by Basic identity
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

// The predeclared types; TNothing is the type of the Nothing literal.
var (
	TInvalid = &Basic{Invalid, "invalid"}
	TVoid    = &Basic{Void, "Void"}
	TInteger = &Basic{Integer, "Integer"}
	TLong    = &Basic{Long, "Long"}
	TSingle  = &Basic{Single, "Single"}
	TDouble  = &Basic{Double, "Double"}
	TBoolean = &Basic{Boolean, "Boolean"}
	TString  = &Basic{String, "String"}
	TNothing = &Basic{Nothing, "Nothing"}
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
	Tuple, Nullable bool // compiler-generated structural values
	Name            string
	Fields          []*Field
	Decl            source.Span
	Index           int
	Module          string    // IR prefix of the declaring module; "" for the entry module
	Members         []*Member // field members first, then the declared members (P4a-7)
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

// Field is a TYPE field or the instance storage of a class field or
// auto-property. Type is an *ArrayType for array fields, whose constant bounds
// are in Dims. ReadOnly fields are assignable only in constructors.
type Field struct {
	Name     string
	Type     Type
	Index    int
	Decl     source.Span
	Dims     []Dim
	ReadOnly bool
	Base     int // default lower bound of an array field from OPTION BASE (P4b-12)
}

// Dim is one constant array dimension.
type Dim struct{ Lower, Upper int64 }

// Param is a procedure parameter. ByRef is effective (ModeDefault means false in
// P1); Default is non-nil iff Optional; Type is an *ArrayType for array params.
// A ParamArray parameter is the last one and has a one-dimensional array Type.
type Param struct {
	CopyArray  bool // explicit ByVal on a modern array parameter
	Name       string
	Type       Type
	ByRef      bool
	Optional   bool
	Default    *ConstValue
	Array      bool
	ParamArray bool
}

// Signature is a procedure type; Result is TVoid for Subs.
type Signature struct {
	Iterator bool // a lazy sequence producer
	Params   []*Param
	Result   Type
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

// IsNumeric reports Integer, Long, Single, Double or a small integer kind.
func IsNumeric(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || k == Single || k == Double || isSmallKind(k)
}

// IsInteger reports Integer, Long or a small integer kind.
func IsInteger(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || isSmallKind(k)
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
// Single→Double), reference widening (Nothing to any type, a class to a base
// class or an implemented interface) or identity.
func Widens(from, to Type) bool {
	if Identical(from, to) || refWidens(from, to) {
		return true
	}
	if ok, handled := smallWidens(from, to); handled {
		return ok
	}
	rf, rt := numericRank(from), numericRank(to)
	return rf >= 0 && rt >= 0 && rf < rt
}

// Promote returns the arithmetic result type (lattice Integer < Long < Single <
// Double; the maximum), or nil if either operand is not numeric.
func Promote(a, b Type) Type {
	if t, handled := smallPromote(a, b); handled {
		return t
	}
	ra, rb := numericRank(a), numericRank(b)
	if ra < 0 || rb < 0 {
		return nil
	}
	if ra >= rb {
		return a
	}
	return b
}

// Primitive maps "integer", "long", "single", "double", "boolean", "string",
// "byte", "sbyte", "short" and "ushort" (case-insensitive) to the basic type;
// nil otherwise. QB's INTEGER and LONG are mapped by sema per file (P4b-8).
func Primitive(name string) Type {
	switch strings.ToLower(name) {
	case "uinteger":
		return TUInteger
	case "ulong":
		return TULong
	case "decimal":
		return TDecimal
	case "char":
		return TChar
	case "date":
		return TDate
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
	case "byte":
		return TByte
	case "sbyte":
		return TSByte
	case "short":
		return TShort
	case "ushort":
		return TUShort
	}
	return nil
}

// Access is the declared accessibility of a member (P4a-23).
type Access uint8

// Accessibilities.
const (
	AccessPublic Access = iota + 1
	AccessPrivate
	AccessProtected
)

// String returns "Public", "Private" or "Protected".
func (a Access) String() string {
	switch a {
	case AccessPrivate:
		return "Private"
	case AccessProtected:
		return "Protected"
	}
	return "Public"
}

// MemberKind classifies a member.
type MemberKind uint8

// Member kinds.
const (
	MemberField MemberKind = iota + 1
	MemberConst
	MemberMethod
	MemberProperty
	MemberCtor
	MemberOperator
)

// Member is a field, constant, method, property, constructor or operator of a
// class, interface or TYPE, or a member of an enum (MemberConst). Sig holds the
// parameters of methods, constructors and operators and the index parameters
// of a property (its Result is Type then).
type Member struct {
	Kind      MemberKind
	Name      string // declared spelling; "New" for constructors; the operator symbol for operators
	Owner     Type   // *ClassType, *InterfaceType, *StructType or *EnumType
	Access    Access
	Shared    bool // no Me: Shared members, constants, enum members and operators
	ReadOnly  bool
	Virtual   bool // Overridable, MustOverride, Overrides, and every interface member
	Overrides bool
	Abstract  bool // no body: MustOverride and interface members
	Default   bool // the Default property
	Auto      bool // auto-property, stored like a field
	Unary     bool // unary operator
	HasGet    bool
	HasSet    bool
	Type      Type       // field, constant or property type; result of a method or operator (TVoid for Subs and constructors)
	Sig       *Signature // methods, constructors, operators; properties: the index parameters
	Field     *Field     // instance storage of a field or an instance auto-property; nil when Shared
	Const     *ConstValue
	Slot      *Member // virtual members: the root of the override chain (itself for a root)
	Overload  int     // 1-based position among the owner's members with the same IR name; 0 = not overloaded
	Decl      source.Span
}

// LocalName is the member's name inside its owner's IR namespace: get_Name and
// set_Name for property accessors, op_Add and so on for operators.
func (m *Member) LocalName(set bool) string {
	switch m.Kind {
	case MemberProperty:
		if set {
			return "set_" + m.Name
		}
		return "get_" + m.Name
	case MemberOperator:
		return OperatorName(m.Name, m.Unary)
	}
	return m.Name
}

// IRName is the IR function name of a method, constructor, operator or (with
// set) property accessor: "<owner>.<local>", "#n" appended for overload n >= 2.
func (m *Member) IRName(set bool) string {
	name := IRName(m.Owner) + "." + m.LocalName(set)
	if m.Overload >= 2 {
		name += "#" + strconv.Itoa(m.Overload)
	}
	return name
}

// operatorNames maps the case-folded operator symbols to their IR suffixes.
var operatorNames = map[string]string{
	"+": "Add", "-": "Sub", "*": "Mul", "/": "Div", "\x5c": "IntDiv", "mod": "Mod", "^": "Pow", "&": "Concat",
	"=": "Eq", "<>": "Ne", "<": "Lt", ">": "Gt", "<=": "Le", ">=": "Ge",
	"and": "And", "or": "Or", "xor": "Xor", "not": "Not",
}

// OperatorName maps an operator symbol to its IR local name: op_Add, op_Eq,
// op_Neg for unary minus and op_Plus for unary plus.
func OperatorName(op string, unary bool) string {
	if unary {
		switch op {
		case "-":
			return "op_Neg"
		case "+":
			return "op_Plus"
		}
	}
	if n, ok := operatorNames[strings.ToLower(op)]; ok {
		return "op_" + n
	}
	return "op_" + op
}

// IRName is the IR name of a TYPE, class, interface or enum (qualified by the
// module prefix in imported modules); other types give String.
func IRName(t Type) string {
	if n, ok := t.(interface{ IRName() string }); ok {
		return n.IRName()
	}
	if t == nil {
		return ""
	}
	return t.String()
}

func qualified(module, name string) string {
	if module == "" {
		return name
	}
	return module + "." + name
}

// ClassType is a class (P4a-1 to P4a-6). ID and Last number the classes in DFS
// preorder of the inheritance forest (sema.Program.Classes[ID] is the class),
// so a class C derives from B iff B.ID <= C.ID <= B.Last.
type ClassType struct {
	Name           string
	Module         string // IR prefix of the declaring module; "" for the entry module
	Decl           source.Span
	Base           *ClassType
	Ifaces         []*InterfaceType // own Implements list
	Fields         []*Field         // instance storage of the whole chain, base fields first; Field.Index = position
	Members        []*Member        // own members in declaration order; an implicit constructor comes last
	MustInherit    bool
	NotInheritable bool
	ID             int
	Last           int
	Impls          map[*Member]*Member // interface member -> implementing member (bases' interfaces included)
	TypeArgs       []Type              // type arguments of a generic instance (Part C)
}

// Kind returns Class.
func (c *ClassType) Kind() Kind { return Class }

// String returns the declared name.
func (c *ClassType) String() string { return c.Name }

// IRName is the class name, qualified by its module prefix in imported modules.
func (c *ClassType) IRName() string { return qualified(c.Module, c.Name) }

// DerivesFrom reports whether c is base or one of its descendants.
func (c *ClassType) DerivesFrom(base *ClassType) bool {
	for k := c; k != nil; k = k.Base {
		if k == base {
			return true
		}
	}
	return false
}

// Implements reports whether c or one of its bases lists i in Implements.
func (c *ClassType) Implements(i *InterfaceType) bool {
	for k := c; k != nil; k = k.Base {
		for _, x := range k.Ifaces {
			if x.DerivesFrom(i) {
				return true
			}
		}
	}
	return false
}

// Lookup returns the members named name (case-insensitive) visible in c: its
// own, then those of its bases that no nearer member hides. A nearer member
// hides a base member when either is not a method; a method hides only
// methods with the same parameter types, so every visible overload is listed.
// Constructors and operators are never found by name.
func (c *ClassType) Lookup(name string) []*Member {
	var out []*Member
	for k := c; k != nil; k = k.Base {
		out = lookupInto(out, k.Members, name)
	}
	return out
}

// Ctors returns c's own constructors (constructors are not inherited).
func (c *ClassType) Ctors() []*Member { return ofKind(c.Members, MemberCtor) }

// Lookup returns the members of s named name (case-insensitive): field
// members, constants, methods and properties.
func (s *StructType) Lookup(name string) []*Member { return lookupInto(nil, s.Members, name) }

// Ctors returns the Sub New members of s.
func (s *StructType) Ctors() []*Member { return ofKind(s.Members, MemberCtor) }

// lookupInto appends the members of one level named name that the members
// already in out (the nearer levels) do not hide.
func lookupInto(out, members []*Member, name string) []*Member {
	n := len(out)
	for _, m := range members {
		if m.Kind == MemberCtor || m.Kind == MemberOperator || !strings.EqualFold(m.Name, name) {
			continue
		}
		if !hidden(out[:n], m) {
			out = append(out, m)
		}
	}
	return out
}

func hidden(nearer []*Member, m *Member) bool {
	for _, f := range nearer {
		if f.Kind != MemberMethod || m.Kind != MemberMethod || SameParams(f.Sig, m.Sig) {
			return true
		}
	}
	return false
}

func ofKind(members []*Member, kind MemberKind) []*Member {
	var out []*Member
	for _, m := range members {
		if m.Kind == kind {
			out = append(out, m)
		}
	}
	return out
}

// InterfaceType is an interface (P4a-4); every member is Abstract and Virtual.
// ID is the position in sema.Program.Interfaces.
type InterfaceType struct {
	Bases   []*InterfaceType
	Name    string
	Module  string
	Decl    source.Span
	Members []*Member
	ID      int
}

// Kind returns Interface.
func (i *InterfaceType) Kind() Kind { return Interface }

// String returns the declared name.
func (i *InterfaceType) String() string { return i.Name }

// IRName is the interface name, qualified by its module prefix in imported
// modules.
func (i *InterfaceType) IRName() string { return qualified(i.Module, i.Name) }

// Lookup returns the members of i named name (case-insensitive).
func (i *InterfaceType) Lookup(name string) []*Member {
	var out []*Member
	seen := map[*InterfaceType]bool{}
	var visit func(*InterfaceType)
	visit = func(t *InterfaceType) {
		if seen[t] {
			return
		}
		seen[t] = true
		out = lookupInto(out, t.Members, name)
		for _, b := range t.Bases {
			visit(b)
		}
	}
	visit(i)
	return out
}

// DerivesFrom reports whether i is the same interface as, or extends, base.
func (i *InterfaceType) DerivesFrom(base *InterfaceType) bool {
	if i == base {
		return true
	}
	for _, b := range i.Bases {
		if b.DerivesFrom(base) {
			return true
		}
	}
	return false
}

// AllMembers returns the members of this interface and its bases, once each.
func (i *InterfaceType) AllMembers() []*Member {
	var out []*Member
	seen := map[*InterfaceType]bool{}
	var visit func(*InterfaceType)
	visit = func(t *InterfaceType) {
		if seen[t] {
			return
		}
		seen[t] = true
		out = append(out, t.Members...)
		for _, b := range t.Bases {
			visit(b)
		}
	}
	visit(i)
	return out
}

// EnumType is an enum (Part 0 section 4.6): its members are MemberConst
// members whose Const.I holds the value. Index is the position in
// sema.Program.Enums.
type EnumType struct {
	Name    string
	Module  string
	Decl    source.Span
	Members []*Member
	Index   int
}

// Kind returns Enum.
func (e *EnumType) Kind() Kind { return Enum }

// String returns the declared name.
func (e *EnumType) String() string { return e.Name }

// IRName is the enum name, qualified by its module prefix in imported modules.
func (e *EnumType) IRName() string { return qualified(e.Module, e.Name) }

// Member returns the enum member with the given name (case-insensitive), or nil.
func (e *EnumType) Member(name string) *Member {
	for _, m := range e.Members {
		if strings.EqualFold(m.Name, name) {
			return m
		}
	}
	return nil
}

// DefaultProperty returns the Default property of a class (bases searched) or
// of a TYPE, or nil.
func DefaultProperty(t Type) *Member {
	switch t := t.(type) {
	case *ClassType:
		for k := t; k != nil; k = k.Base {
			if m := defaultIn(k.Members); m != nil {
				return m
			}
		}
	case *StructType:
		return defaultIn(t.Members)
	}
	return nil
}

func defaultIn(members []*Member) *Member {
	for _, m := range members {
		if m.Kind == MemberProperty && m.Default {
			return m
		}
	}
	return nil
}

// Operators returns the operator members for op (case-insensitive) with the
// given arity, declared by a TYPE, or by a class and its bases.
func Operators(t Type, op string, unary bool) []*Member {
	var out []*Member
	add := func(members []*Member) {
		for _, m := range members {
			if m.Kind == MemberOperator && m.Unary == unary && strings.EqualFold(m.Name, op) {
				out = append(out, m)
			}
		}
	}
	switch t := t.(type) {
	case *StructType:
		add(t.Members)
	case *ClassType:
		for k := t; k != nil; k = k.Base {
			add(k.Members)
		}
	}
	return out
}

// SameParams reports equal parameter counts and identical parameter types:
// the overload identity of P4a-17 (ByRef, Optional and results do not count).
func SameParams(a, b *Signature) bool {
	if a == nil || b == nil {
		return a == b
	}
	if len(a.Params) != len(b.Params) {
		return false
	}
	for i, p := range a.Params {
		if !Identical(p.Type, b.Params[i].Type) {
			return false
		}
	}
	return true
}

// IsRef reports the reference types: classes, interfaces, Nothing and
// function values.
func IsRef(t Type) bool {
	switch kindOf(t) {
	case Class, Interface, Nothing, Proc:
		return true
	}
	return false
}

// refWidens is the implicit reference widening: Nothing to any type, a class
// to a base class or to an interface it implements.
func refWidens(from, to Type) bool {
	if kindOf(from) == Nothing {
		k := kindOf(to)
		return k != Invalid && k != Void
	}
	if i, ok := from.(*InterfaceType); ok {
		if b, ok := to.(*InterfaceType); ok {
			return i.DerivesFrom(b)
		}
	}
	c, ok := from.(*ClassType)
	if !ok {
		return false
	}
	switch to := to.(type) {
	case *ClassType:
		return c.DerivesFrom(to)
	case *InterfaceType:
		return c.Implements(to)
	}
	return false
}
