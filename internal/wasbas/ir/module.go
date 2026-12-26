package ir

import "fmt"

// StmtInfo is the source range of one statement; File indexes Module.Files.
type StmtInfo struct{ File, Line, Col, EndLine, EndCol int }

// HostImport is one host import used by the module (see package host).
type HostImport struct {
	Index    int
	Registry int
	Module   string
	Name     string
	Params   []Type
	Results  []Type
	Suspends bool
	Fetch    string
	ErrCode  bool
	NoReturn bool
}

// FullName returns "<module>.<name>", the form stored in OpCallHost.Sym.
func (h *HostImport) FullName() string { return h.Module + "." + h.Name }

// Global is a module global. Numbers start at 0, refs at null.
type Global struct {
	Index int
	Name  string
	Type  Type
}

// FuncKind tells where a function comes from.
type FuncKind uint8

const (
	FuncUser FuncKind = iota + 1
	FuncMain
	FuncRtlib
	FuncGen
)

// String returns "user", "main", "rtlib" or "gen".
func (k FuncKind) String() string {
	switch k {
	case FuncUser:
		return "user"
	case FuncMain:
		return "main"
	case FuncRtlib:
		return "rtlib"
	case FuncGen:
		return "gen"
	}
	return fmt.Sprintf("kind(%d)", uint8(k))
}

// Module is one compiled program.
type Module struct {
	Name    string
	Level   Level
	Profile Profile
	Types   []*HeapType
	Globals []*Global
	Funcs   []*Func
	Hosts   []*HostImport
	Strings [][]uint16
	Stmts   []StmtInfo
	Files   []string
	Entry   *Func
	QBFlush *Func // qbscreen.__QbFlush when the program includes qbscreen, else nil; exported as wb_qb_flush (P4c)

	// parRoot is $par_root, the resumable entry point of a worker instance (exported as wb_par_worker and
	// wb_par_resume), or nil. It is unexported, so the image format does not carry it.
	parRoot *Func

	strIndex   map[string]int
	strIndexed int
}

// Func is one IR function.
type Func struct {
	Index     int
	Name      string
	Kind      FuncKind
	Params    []Type
	Results   []Type
	Blocks    []*Block
	Src       *StmtInfo
	Resumable bool
	Frame     *HeapType
	NumStates int

	nextValue int
	nextBlock int
}

// NextBlockID returns the upper bound on dense Block.ID values assigned in f.
func (f *Func) NextBlockID() int { return f.nextBlock }

// NextValueID returns the upper bound on dense Value.ID values assigned in f.
func (f *Func) NextValueID() int { return f.nextValue }

// Block is a basic block with parameters.
type Block struct {
	ID          int
	Func        *Func
	Params      []*Value
	Values      []*Value
	Term        Terminator
	Preds       []*Block
	ResumeState int
}

// TermKind classifies terminators.
type TermKind uint8

const (
	TermNone TermKind = iota
	TermJump
	TermIf
	TermSwitch
	TermDispatch
	TermReturn
	TermUnreachable
)

// Edge is a control transfer with block arguments.
type Edge struct {
	To   *Block
	Args []*Value
}

// Terminator ends a block.
type Terminator struct {
	Kind  TermKind
	Cond  *Value
	Succs []Edge
	Args  []*Value
}

// Value is an SSA value (or a void operation).
type Value struct {
	ID     int
	Op     Op
	Type   Type
	Args   []*Value
	Block  *Block
	AuxInt int64
	AuxF   float64
	Func   *Func
	Heap   *HeapType
	Global *Global
	Sym    string
}

// NewModule returns an empty L0 module.
func NewModule(name string) *Module { return &Module{Name: name} }

// ParRoot returns $par_root, the resumable root of a worker instance, or nil.
func (m *Module) ParRoot() *Func { return m.parRoot }

// SetParRoot makes f the worker root. It panics unless f is one of m.Funcs; nil clears the root.
func (m *Module) SetParRoot(f *Func) {
	if f != nil {
		ok := false
		for _, g := range m.Funcs {
			if g == f {
				ok = true
				break
			}
		}
		if !ok {
			panic("ir: SetParRoot: function is not in the module")
		}
	}
	m.parRoot = f
}

func (m *Module) addType(h *HeapType) *HeapType {
	h.Index = len(m.Types)
	m.Types = append(m.Types, h)
	return h
}

func (m *Module) findType(name string) *HeapType {
	for _, h := range m.Types {
		if h.Name == name {
			return h
		}
	}
	return nil
}

// StrType returns the module's string type "$str", creating it on first use.
func (m *Module) StrType() *HeapType {
	for _, h := range m.Types {
		if h.Kind == HString {
			return h
		}
	}
	return m.addType(&HeapType{Kind: HString, Name: "str"})
}

// DataType returns the interned "data_<elem>" array type with 32-bit storage (pack 0).
func (m *Module) DataType(elem Type) *HeapType { return m.DataTypePacked(elem, NarrowI32) }

// DataTypePacked returns the data type of elem with packed storage pack, interned on (elem,
// pack) (P5b Part F): "data_<elem>" for pack 0, else "data_s8", "data_u8", "data_s16" or
// "data_u16". Only I32 elements may be packed; the verifier checks it.
func (m *Module) DataTypePacked(elem Type, pack NarrowKind) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HData && h.Pack == pack && h.Elem.Equal(elem) {
			return h
		}
	}
	return m.addType(&HeapType{Kind: HData, Name: "data_" + packTag(elem, pack), Elem: elem, Pack: pack})
}

// ArrayType returns the interned BASIC array object type "arr_<elem>_<rank>" over
// DataType(elem).
func (m *Module) ArrayType(elem Type, rank int) *HeapType {
	return m.ArrayTypePacked(elem, rank, NarrowI32)
}

// ArrayTypePacked returns the BASIC array object type over DataTypePacked(elem, pack), interned
// on (elem, rank, pack): "arr_<elem>_<rank>" for pack 0, else for example "arr_s8_1".
func (m *Module) ArrayTypePacked(elem Type, rank int, pack NarrowKind) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HArray && h.Rank == rank && h.Data != nil && h.Data.Pack == pack && h.Data.Elem.Equal(elem) {
			return h
		}
	}
	d := m.DataTypePacked(elem, pack)
	fields := []Field{{Name: "data", Type: Ref(d)}}
	for i := 0; i < rank; i++ {
		fields = append(fields, Field{Name: fmt.Sprintf("lb%d", i), Type: I32}, Field{Name: fmt.Sprintf("len%d", i), Type: I32})
	}
	// Aliases share resize permission with the bounds and backing storage.
	fields = append(fields, Field{Name: "fixed", Type: I32})
	return m.addType(&HeapType{Kind: HArray, Name: fmt.Sprintf("arr_%s_%d", packTag(elem, pack), rank), Rank: rank, Data: d, Fields: fields})
}

// packTag is the name part of elem with packed storage pack: the pack ("s8") when set, else
// typeTag(elem).
func packTag(elem Type, pack NarrowKind) string {
	if pack != NarrowI32 {
		return pack.String()
	}
	return typeTag(elem)
}

// StructType returns the struct type with this exact name, creating it with fields on first use.
func (m *Module) StructType(name string, fields []Field) *HeapType {
	if h := m.findType(name); h != nil && h.Kind == HStruct {
		return h
	}
	return m.addType(&HeapType{Kind: HStruct, Name: name, Fields: append([]Field(nil), fields...)})
}

// ClassType returns the class type with this exact name, creating it on first use. fields is the
// full field list and starts with the fields of super (nil for a root class). Lowering may create
// a class with nil fields first and set Fields before the module is verified.
func (m *Module) ClassType(name string, super *HeapType, fields []Field) *HeapType {
	if h := m.findType(name); h != nil && h.Kind == HClass {
		return h
	}
	return m.addType(&HeapType{Kind: HClass, Name: name, Super: super, Fields: append([]Field(nil), fields...)})
}

// FrameBase returns "$frame" with the single field {state, i32}.
func (m *Module) FrameBase() *HeapType {
	for _, h := range m.Types {
		if h.Kind == HFrame && h.Super == nil && h.Name == "frame" {
			return h
		}
	}
	return m.addType(&HeapType{Kind: HFrame, Name: "frame", Fields: []Field{{Name: "state", Type: I32}}})
}

// FrameType returns a frame subtype: Fields = [{state, i32}] + fields, Super = FrameBase().
func (m *Module) FrameType(name string, fields []Field) *HeapType {
	if h := m.findType(name); h != nil && h.Kind == HFrame {
		return h
	}
	base := m.FrameBase()
	fs := append([]Field{{Name: "state", Type: I32}}, fields...)
	return m.addType(&HeapType{Kind: HFrame, Name: name, Fields: fs, Super: base})
}

// AddGlobal appends a global.
func (m *Module) AddGlobal(name string, t Type) *Global {
	g := &Global{Index: len(m.Globals), Name: name, Type: t}
	m.Globals = append(m.Globals, g)
	return g
}

func unitsKey(units []uint16) string {
	b := make([]byte, 2*len(units))
	for i, u := range units {
		b[2*i] = byte(u)
		b[2*i+1] = byte(u >> 8)
	}
	return string(b)
}

// AddString interns a literal and returns its pool index.
func (m *Module) AddString(units []uint16) int {
	if m.strIndex == nil || m.strIndexed != len(m.Strings) {
		m.strIndex = make(map[string]int, len(m.Strings))
		for i, s := range m.Strings {
			k := unitsKey(s)
			if _, ok := m.strIndex[k]; !ok {
				m.strIndex[k] = i
			}
		}
		m.strIndexed = len(m.Strings)
	}
	k := unitsKey(units)
	if i, ok := m.strIndex[k]; ok {
		return i
	}
	m.Strings = append(m.Strings, append([]uint16(nil), units...))
	m.strIndex[k] = len(m.Strings) - 1
	m.strIndexed = len(m.Strings)
	return len(m.Strings) - 1
}

// AddStmt appends a statement and returns its id.
func (m *Module) AddStmt(s StmtInfo) int {
	m.Stmts = append(m.Stmts, s)
	return len(m.Stmts) - 1
}

// AddFile interns a file path and returns its index.
func (m *Module) AddFile(path string) int {
	for i, p := range m.Files {
		if p == path {
			return i
		}
	}
	m.Files = append(m.Files, path)
	return len(m.Files) - 1
}

// NewFunc appends a function with an entry block whose params are params.
// The first FuncMain function becomes m.Entry.
func (m *Module) NewFunc(name string, kind FuncKind, params, results []Type) *Func {
	f := &Func{Index: len(m.Funcs), Name: name, Kind: kind, Params: append([]Type(nil), params...), Results: append([]Type(nil), results...)}
	m.Funcs = append(m.Funcs, f)
	b := f.NewBlock()
	for _, p := range params {
		b.AddParam(p)
	}
	if kind == FuncMain && m.Entry == nil {
		m.Entry = f
	}
	return f
}

// FuncByName returns the function with this exact name, or nil.
func (m *Module) FuncByName(name string) *Func {
	for _, f := range m.Funcs {
		if f.Name == name {
			return f
		}
	}
	return nil
}
