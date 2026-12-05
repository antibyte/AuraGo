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
