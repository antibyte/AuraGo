# WasBas P1 — Part B: IR and Interpreter

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the typed SSA IR (`ir`), the host import registry and Go host machine (`host`), the shared number formatting (`numfmt`), the IR-built runtime library (`rtlib`), the AST → IR L0 lowering (`lower`), the minimal optimizer (`opt`, L0 → L1) and the register-machine interpreter (`interp`) that runs L0, L1 and L2 (with the §5.4 unwind/rewind driver and seeded chaos mode). The interpreter is the test oracle for Parts C, D and E.

**Architecture:** Everything follows Part 0 (`docs/superpowers/plans/2026-12-05-wasbas-p1-0-overview.md`), which wins over this file on any conflict. The IR is a CFG of blocks with block parameters (no phis). `ir` owns types, the builder, the §8.4 printer, the verifier and dominators. `host` declares the 26 `wb.*` imports and implements them in Go (`Machine`, `Screen`). `rtlib.Require` builds runtime functions with the IR builder on first use, so the interpreter and wasm run the same code. `lower` builds L0 SSA directly (Braun et al. on-the-fly construction) from `sema.Result`. `opt` folds constants, propagates copies, removes dead code and simplifies the CFG, verifying after each pass. `interp` compiles each function into a flat instruction array over typed register files (`int64` slots for i32/i64, `float64` slots for f32/f64, `any` slots for refs) and runs it. At L2 it executes `mode.*`, `fuel.dec`, `frame.save/load` and drives `wb_main`/`wb_resume`.

**Internal conventions (Part B only):**
- TYPE heap types are named `T_<declared name>`; generated functions are `$new_<Type>` and `$copy_<Type>`.
- Struct heap types are interned by name (`StructType` returns the existing type). Data and array types are interned by element type and rank.
- Only non-void values are numbered by the printer. Block params come first, then values.
- Every Go float operation in `interp` and `numfmt` wraps its result in an explicit `float64(...)`/`float32(...)` conversion, which keeps Go from fusing it into an FMA.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Tests use `go test`.

**File structure (all new, all Part B):**
- `internal/wasbas/ir/`: `types.go`, `module.go`, `builder.go`, `ops.go` (B1); `print.go` (B2); `verify.go`, `dom.go` (B3); tests `ir_test.go`, `print_test.go`, `verify_test.go`
- `internal/wasbas/host/`: `registry.go` (B4), `screen.go`, `machine.go` (B8), tests `host_test.go`, `screen_test.go`
- `internal/wasbas/numfmt/`: `numfmt.go`, `numfmt_test.go` (B4)
- `internal/wasbas/rtlib/`: `rtlib.go`, `strings.go`, `strconv.go` (B5); `numbers.go`, `rng.go`, `data.go`, `input.go`, `arrays.go` (B6); `rtlib_test.go`
- `internal/wasbas/interp/`: `interp.go`, `compile.go`, `exec.go`, `heap.go` (B7); `hostcall.go` (B8); `l2.go` (B13); tests `interp_test.go`, `l2_test.go`, `bench_test.go` (B14)
- `internal/wasbas/lower/`: `lower.go`, `ssa.go`, `expr.go` (B9); `stmt.go`, `control.go`, `calls.go` (B10); `arrays.go`, `structs.go`, `io.go` (B11); tests `lower_test.go`, `golden_test.go`, `bindings_test.go`
- `internal/wasbas/opt/`: `opt.go`, `constfold.go`, `copyprop.go`, `dce.go`, `cfg.go`, `opt_test.go` (B12)
- `internal/wasbas/testdata/ir/*.bas`, `*.l0.ir`, `*.l1.ir` (B12)

**Commit step (every task):** from the repo root, run

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```

Re-run it while it reports `partial: true` or `truncated: true`. No Go symbol outside `internal/wasbas` may show up as changed. Then run the task's `commit-paths.sh` command.

---

### Task B1: ir types, module, builder and op table

**Files:**
- Create: `internal/wasbas/ir/types.go`
- Create: `internal/wasbas/ir/module.go`
- Create: `internal/wasbas/ir/builder.go`
- Create: `internal/wasbas/ir/ops.go`
- Test: `internal/wasbas/ir/ir_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/ir/ir_test.go`
```go
package ir

import (
	"strings"
	"testing"
	"unicode/utf16"
)

func TestTypeStrings(t *testing.T) {
	m := NewModule("t")
	str := m.StrType()
	cases := []struct {
		ty   Type
		want string
	}{
		{Void, "void"}, {I32, "i32"}, {I64, "i64"}, {F32, "f32"}, {F64, "f64"},
		{Ref(str), "ref $str"},
		{Tuple(I32, Ref(str)), "(i32, ref $str)"},
	}
	for _, c := range cases {
		if got := c.ty.String(); got != c.want {
			t.Errorf("String() = %q, want %q", got, c.want)
		}
	}
	if !Tuple(I32, F64).Equal(Tuple(I32, F64)) || Tuple(I32).Equal(Tuple(I64)) {
		t.Error("tuple equality")
	}
	if !I32.IsInt() || !I64.IsInt() || F32.IsInt() || !F64.IsFloat() || I32.IsFloat() {
		t.Error("IsInt/IsFloat")
	}
	if Ref(str).Equal(Ref(m.DataType(I32))) {
		t.Error("refs to different heap types must differ")
	}
}

func TestHeapTypeInterning(t *testing.T) {
	m := NewModule("t")
	if m.StrType() != m.StrType() {
		t.Fatal("StrType not interned")
	}
	d := m.DataType(I32)
	if m.DataType(I32) != d || d.Name != "data_i32" || !d.Elem.Equal(I32) || d.Kind != HData {
		t.Fatalf("DataType(i32) = %+v", d)
	}
	a := m.ArrayType(F64, 2)
	if a.Name != "arr_f64_2" || a.Data != m.DataType(F64) || a.Rank != 2 || m.ArrayType(F64, 2) != a {
		t.Fatalf("ArrayType = %+v", a)
	}
	var names []string
	for _, f := range a.Fields {
		names = append(names, f.Name+":"+f.Type.String())
	}
	if got := strings.Join(names, ","); got != "data:ref $data_f64,lb0:i32,len0:i32,lb1:i32,len1:i32" {
		t.Fatalf("array fields = %s", got)
	}
	p := m.StructType("T_Point", []Field{{Name: "x", Type: F64}})
	if m.StructType("T_Point", nil) != p || len(p.Fields) != 1 {
		t.Fatal("StructType not interned by name")
	}
	if ds := m.DataType(Ref(p)); ds.Name != "data_T_Point" {
		t.Fatalf("data of struct = %s", ds.Name)
	}
	if ds := m.DataType(Ref(m.StrType())); ds.Name != "data_str" {
		t.Fatalf("data of str = %s", ds.Name)
	}
	fr := m.FrameType("frame_Fib", []Field{{Name: "f1", Type: I32}})
	if fr.Super != m.FrameBase() || len(fr.Fields) != 2 || fr.Fields[0].Name != "state" || fr.Kind != HFrame {
		t.Fatalf("FrameType = %+v", fr)
	}
	for i, h := range m.Types {
		if h.Index != i {
			t.Fatalf("Types[%d].Index = %d", i, h.Index)
		}
	}
}

func TestBuilderKeepsPreds(t *testing.T) {
	m := NewModule("t")
	f := m.NewFunc("$main", FuncMain, nil, nil)
	if m.Entry != f || m.FuncByName("$main") != f || m.FuncByName("nope") != nil {
		t.Fatal("entry/FuncByName")
	}
	b0 := f.Entry()
	b1 := f.NewBlock()
	b2 := f.NewBlock()
	if b1.ResumeState != -1 || b0.ResumeState != -1 {
		t.Fatal("ResumeState must default to -1")
	}
	c := b0.NewValue(OpConstI32, I32)
	b0.SetIf(c, Edge{To: b1}, Edge{To: b2})
	if len(b1.Preds) != 1 || b1.Preds[0] != b0 || len(b2.Preds) != 1 {
		t.Fatal("SetIf preds")
	}
	b0.SetJump(b2)
	if len(b1.Preds) != 0 || len(b2.Preds) != 1 {
		t.Fatal("re-setting the terminator must unlink old preds")
	}
	b1.SetJump(b2)
	b2.SetReturn()
	if got := len(f.RPO()); got != 2 {
		t.Fatalf("RPO length = %d, want 2", got)
	}
	f.RemoveUnreachable()
	if len(f.Blocks) != 2 || f.Blocks[1] != b2 || len(b2.Preds) != 1 || b2.Preds[0] != b0 {
		t.Fatal("RemoveUnreachable")
	}
	if s := b0.Succs(); len(s) != 1 || s[0] != b2 {
		t.Fatal("Succs")
	}
}

func TestRPOOrder(t *testing.T) {
	m := NewModule("t")
	f := m.NewFunc("F", FuncUser, nil, nil)
	b0 := f.Entry()
	head := f.NewBlock()
	body := f.NewBlock()
	exit := f.NewBlock()
	c := b0.NewValue(OpConstI32, I32)
	b0.SetJump(head)
	head.SetIf(c, Edge{To: body}, Edge{To: exit})
	body.SetJump(head)
	exit.SetReturn()
	rpo := f.RPO()
	if len(rpo) != 4 || rpo[0] != b0 || rpo[1] != head {
		t.Fatalf("RPO starts wrong: %v", rpo)
	}
	pos := map[*Block]int{}
	for i, b := range rpo {
		pos[b] = i
	}
	if pos[body] < pos[head] || pos[exit] < pos[head] {
		t.Fatal("RPO must place successors after a block unless the edge is a back-edge")
	}
}

func TestParamsInsertReplace(t *testing.T) {
	m := NewModule("t")
	f := m.NewFunc("Add", FuncUser, []Type{I32, I32}, []Type{I32})
	b := f.Entry()
	if len(b.Params) != 2 || b.Params[1].AuxInt != 1 || b.Params[1].Op != OpParam || b.Params[1].Block != b {
		t.Fatal("entry params")
	}
	s := b.NewValue(OpAdd, I32, b.Params[0], b.Params[1])
	b.SetReturn(s)
	k := b.InsertValue(0, OpConstI32, I32)
	k.AuxInt = 7
	if b.Values[0] != k || b.Values[1] != s {
		t.Fatal("InsertValue position")
	}
	f.ReplaceUses(b.Params[1], k)
	if s.Args[1] != k {
		t.Fatal("ReplaceUses on value args")
	}
	n := b.InsertValue(2, OpCopy, I32, k)
	f.ReplaceUses(s, n)
	if b.Term.Args[0] != n {
		t.Fatal("ReplaceUses on return args")
	}
	if s.ID == k.ID || k.ID == n.ID || s.ID == n.ID {
		t.Fatal("value IDs must be unique")
	}
}

func TestStringsFilesStmts(t *testing.T) {
	m := NewModule("t")
	a := m.AddString(utf16.Encode([]rune("Hi")))
	b := m.AddString(utf16.Encode([]rune("Ho")))
	c := m.AddString(utf16.Encode([]rune("Hi")))
	e := m.AddString(nil)
	if a != 0 || b != 1 || c != 0 || e != 2 || len(m.Strings) != 3 || m.AddString([]uint16{}) != 2 {
		t.Fatalf("string interning: %d %d %d %d", a, b, c, e)
	}
	if m.AddFile("main.bas") != 0 || m.AddFile("x.bas") != 1 || m.AddFile("main.bas") != 0 {
		t.Fatal("file interning")
	}
	if m.AddStmt(StmtInfo{Line: 1}) != 0 || m.AddStmt(StmtInfo{Line: 1}) != 1 {
		t.Fatal("stmts are appended, never interned")
	}
	g := m.AddGlobal("total", I64)
	if g.Index != 0 || m.Globals[0] != g {
		t.Fatal("AddGlobal")
	}
}

func TestProfileLevelOpNames(t *testing.T) {
	for _, s := range []string{"debug", "ide", "release"} {
		p, err := ParseProfile(s)
		if err != nil || p.String() != s {
			t.Errorf("ParseProfile(%q) = %v, %v", s, p, err)
		}
	}
	if _, err := ParseProfile("fast"); err == nil {
		t.Error("ParseProfile must reject unknown names")
	}
	if ProfileNone.String() != "none" || L0.String() != "L0" || L2.String() != "L2" {
		t.Error("Profile/Level strings")
	}
	if len(opNames) != int(OpLoadFrame)+1 || int(OpLoadFrame) != 72 {
		t.Fatalf("op table size %d, OpLoadFrame=%d", len(opNames), OpLoadFrame)
	}
	checks := map[Op]string{OpParam: "param", OpConstNull: "const.null", OpDivS: "div.s", OpAbsF: "abs", OpCheckOverflow: "check.overflow", OpStmtMark: "stmt", OpCallHost: "call.host", OpDataFill: "data.fill", OpLoadFrame: "frame.load", OpSaveFrame: "frame.save", OpGeU: "ge.u"}
	for op, want := range checks {
		if op.String() != want {
			t.Errorf("Op %d = %q, want %q", op, op.String(), want)
		}
	}
	seen := map[string]Op{}
	for o := OpParam; o <= OpLoadFrame; o++ {
		n := o.String()
		if prev, dup := seen[n]; dup {
			t.Errorf("ops %d and %d share mnemonic %q", prev, o, n)
		}
		seen[n] = o
	}
	if ArithDivS.String() != "divs" || ArithAbs.String() != "abs" {
		t.Error("ArithKind names")
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/ir/ -count=1
```

Expected: FAIL. The build fails with `undefined: NewModule`.

- [ ] **Step 3: Implement types**

File: `internal/wasbas/ir/types.go`
```go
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
)

// Field is a named struct, array-object or frame field.
type Field struct {
	Name string
	Type Type
}

// HeapType is a GC heap type of the module.
type HeapType struct {
	Index  int
	Kind   HeapKind
	Name   string
	Elem   Type
	Rank   int
	Data   *HeapType
	Fields []Field
	Super  *HeapType
}
```

- [ ] **Step 4: Implement the module**

File: `internal/wasbas/ir/module.go`
```go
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

// DataType returns the interned "data_<elem>" array type.
func (m *Module) DataType(elem Type) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HData && h.Elem.Equal(elem) {
			return h
		}
	}
	return m.addType(&HeapType{Kind: HData, Name: "data_" + typeTag(elem), Elem: elem})
}

// ArrayType returns the interned BASIC array object type "arr_<elem>_<rank>".
func (m *Module) ArrayType(elem Type, rank int) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HArray && h.Rank == rank && h.Data != nil && h.Data.Elem.Equal(elem) {
			return h
		}
	}
	d := m.DataType(elem)
	fields := []Field{{Name: "data", Type: Ref(d)}}
	for i := 0; i < rank; i++ {
		fields = append(fields, Field{Name: fmt.Sprintf("lb%d", i), Type: I32}, Field{Name: fmt.Sprintf("len%d", i), Type: I32})
	}
	return m.addType(&HeapType{Kind: HArray, Name: fmt.Sprintf("arr_%s_%d", typeTag(elem), rank), Rank: rank, Data: d, Fields: fields})
}

// StructType returns the struct type with this exact name, creating it with fields on first use.
func (m *Module) StructType(name string, fields []Field) *HeapType {
	if h := m.findType(name); h != nil && h.Kind == HStruct {
		return h
	}
	return m.addType(&HeapType{Kind: HStruct, Name: name, Fields: append([]Field(nil), fields...)})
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
```

- [ ] **Step 5: Implement the builder**

File: `internal/wasbas/ir/builder.go`
```go
package ir

// Entry returns the entry block (Blocks[0]).
func (f *Func) Entry() *Block {
	if len(f.Blocks) == 0 {
		return nil
	}
	return f.Blocks[0]
}

// NewBlock appends an empty block with ResumeState -1.
func (f *Func) NewBlock() *Block {
	b := &Block{ID: f.nextBlock, Func: f, ResumeState: -1}
	f.nextBlock++
	f.Blocks = append(f.Blocks, b)
	return b
}

func (f *Func) newValue(op Op, t Type, b *Block, args []*Value) *Value {
	v := &Value{ID: f.nextValue, Op: op, Type: t, Block: b}
	f.nextValue++
	if len(args) > 0 {
		v.Args = append([]*Value(nil), args...)
	}
	return v
}

// AddParam appends a block parameter (OpParam, AuxInt = index).
func (b *Block) AddParam(t Type) *Value {
	v := b.Func.newValue(OpParam, t, b, nil)
	v.AuxInt = int64(len(b.Params))
	b.Params = append(b.Params, v)
	return v
}

// NewValue appends a value to the block.
func (b *Block) NewValue(op Op, t Type, args ...*Value) *Value {
	v := b.Func.newValue(op, t, b, args)
	b.Values = append(b.Values, v)
	return v
}

// InsertValue inserts a value at position i of b.Values.
func (b *Block) InsertValue(i int, op Op, t Type, args ...*Value) *Value {
	v := b.Func.newValue(op, t, b, args)
	b.Values = append(b.Values, nil)
	copy(b.Values[i+1:], b.Values[i:])
	b.Values[i] = v
	return v
}

func (b *Block) removePred(p *Block) {
	for i, q := range b.Preds {
		if q == p {
			b.Preds = append(b.Preds[:i], b.Preds[i+1:]...)
			return
		}
	}
}

func (b *Block) setTerm(t Terminator) {
	for _, e := range b.Term.Succs {
		if e.To != nil {
			e.To.removePred(b)
		}
	}
	b.Term = t
	for _, e := range b.Term.Succs {
		if e.To != nil {
			e.To.Preds = append(e.To.Preds, b)
		}
	}
}

func copyEdge(e Edge) Edge {
	return Edge{To: e.To, Args: append([]*Value(nil), e.Args...)}
}

// SetJump ends b with an unconditional jump.
func (b *Block) SetJump(to *Block, args ...*Value) {
	b.setTerm(Terminator{Kind: TermJump, Succs: []Edge{copyEdge(Edge{To: to, Args: args})}})
}

// SetIf ends b with a two-way branch on cond != 0.
func (b *Block) SetIf(cond *Value, then Edge, els Edge) {
	b.setTerm(Terminator{Kind: TermIf, Cond: cond, Succs: []Edge{copyEdge(then), copyEdge(els)}})
}

// SetSwitch ends b with a jump table; def is the last successor.
func (b *Block) SetSwitch(cond *Value, cases []Edge, def Edge) {
	succs := make([]Edge, 0, len(cases)+1)
	for _, e := range cases {
		succs = append(succs, copyEdge(e))
	}
	succs = append(succs, copyEdge(def))
	b.setTerm(Terminator{Kind: TermSwitch, Cond: cond, Succs: succs})
}

// SetDispatch ends b with an L2 resume dispatch over the state blocks.
func (b *Block) SetDispatch(cond *Value, states []Edge) {
	succs := make([]Edge, 0, len(states))
	for _, e := range states {
		succs = append(succs, copyEdge(e))
	}
	b.setTerm(Terminator{Kind: TermDispatch, Cond: cond, Succs: succs})
}

// SetReturn ends b with a return of vals.
func (b *Block) SetReturn(vals ...*Value) {
	b.setTerm(Terminator{Kind: TermReturn, Args: append([]*Value(nil), vals...)})
}

// SetUnreachable ends b with unreachable.
func (b *Block) SetUnreachable() {
	b.setTerm(Terminator{Kind: TermUnreachable})
}

// Succs lists the successor blocks in edge order (duplicates kept).
func (b *Block) Succs() []*Block {
	out := make([]*Block, len(b.Term.Succs))
	for i, e := range b.Term.Succs {
		out[i] = e.To
	}
	return out
}

// ComputePreds rebuilds every block's Preds (one entry per edge).
func (f *Func) ComputePreds() {
	for _, b := range f.Blocks {
		b.Preds = nil
	}
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			e.To.Preds = append(e.To.Preds, b)
		}
	}
}

// RemoveUnreachable drops blocks not reachable from the entry and recomputes Preds.
func (f *Func) RemoveUnreachable() {
	if len(f.Blocks) == 0 {
		return
	}
	seen := make(map[*Block]bool, len(f.Blocks))
	stack := []*Block{f.Blocks[0]}
	seen[f.Blocks[0]] = true
	for len(stack) > 0 {
		b := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		for _, e := range b.Term.Succs {
			if !seen[e.To] {
				seen[e.To] = true
				stack = append(stack, e.To)
			}
		}
	}
	kept := make([]*Block, 0, len(f.Blocks))
	for _, b := range f.Blocks {
		if seen[b] {
			kept = append(kept, b)
		}
	}
	f.Blocks = kept
	f.ComputePreds()
}

// RPO returns the reachable blocks in reverse postorder (entry first).
func (f *Func) RPO() []*Block {
	if len(f.Blocks) == 0 {
		return nil
	}
	type frame struct {
		b *Block
		i int
	}
	visited := make(map[*Block]bool, len(f.Blocks))
	post := make([]*Block, 0, len(f.Blocks))
	stack := []frame{{f.Blocks[0], 0}}
	visited[f.Blocks[0]] = true
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		succs := top.b.Term.Succs
		if top.i < len(succs) {
			s := succs[top.i].To
			top.i++
			if !visited[s] {
				visited[s] = true
				stack = append(stack, frame{s, 0})
			}
			continue
		}
		post = append(post, top.b)
		stack = stack[:len(stack)-1]
	}
	for i, j := 0, len(post)-1; i < j; i, j = i+1, j-1 {
		post[i], post[j] = post[j], post[i]
	}
	return post
}

// ReplaceUses replaces every use of old (value args, conditions, return and edge args) with new.
func (f *Func) ReplaceUses(old, new *Value) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				if a == old {
					v.Args[i] = new
				}
			}
		}
		if b.Term.Cond == old {
			b.Term.Cond = new
		}
		for i, a := range b.Term.Args {
			if a == old {
				b.Term.Args[i] = new
			}
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				if a == old {
					e.Args[i] = new
				}
			}
		}
	}
}
```

- [ ] **Step 6: Implement the op table**

File: `internal/wasbas/ir/ops.go`
```go
package ir

import "fmt"

// Op is an IR operation. The order and the mnemonics are frozen by Part 0 §4.8.
type Op uint16

const (
	OpInvalid Op = iota
	OpParam
	OpConstI32
	OpConstI64
	OpConstF32
	OpConstF64
	OpConstStr
	OpConstNull
	OpCopy
	OpAdd
	OpSub
	OpMul
	OpNeg
	OpDivF
	OpDivS
	OpRemS
	OpAnd
	OpOr
	OpXor
	OpNot
	OpShl
	OpShrS
	OpShrU
	OpRotl
	OpAbsF
	OpFloor
	OpTrunc
	OpSqrt
	OpEq
	OpNe
	OpLt
	OpLe
	OpGt
	OpGe
	OpLtU
	OpLeU
	OpGtU
	OpGeU
	OpSelect
	OpExtendS
	OpExtendU
	OpWrap
	OpI2F
	OpF2F
	OpF2I
	OpBits
	OpCheckBounds
	OpCheckNull
	OpCheckDivZero
	OpCheckOverflow
	OpCheckF2I
	OpCheckNarrow
	OpRaise
	OpStmtMark
	OpGlobalGet
	OpGlobalSet
	OpCall
	OpCallHost
	OpExtract
	OpStructNew
	OpStructGet
	OpStructSet
	OpDataNew
	OpDataLen
	OpDataGet
	OpDataSet
	OpDataCopy
	OpDataFill
	OpModeCheck
	OpModeSet
	OpFuelDec
	OpSaveFrame
	OpLoadFrame
)

// opNames is indexed by Op. OpCheckOverflow and OpCheckF2I get their
// ".<kind>" suffix from the printer, which knows AuxInt.
var opNames = [...]string{
	"invalid",
	"param",
	"const.i32",
	"const.i64",
	"const.f32",
	"const.f64",
	"const.str",
	"const.null",
	"copy",
	"add",
	"sub",
	"mul",
	"neg",
	"div.f",
	"div.s",
	"rem.s",
	"and",
	"or",
	"xor",
	"not",
	"shl",
	"shr.s",
	"shr.u",
	"rotl",
	"abs",
	"floor",
	"trunc",
	"sqrt",
	"eq",
	"ne",
	"lt",
	"le",
	"gt",
	"ge",
	"lt.u",
	"le.u",
	"gt.u",
	"ge.u",
	"select",
	"extend.s",
	"extend.u",
	"wrap",
	"i2f",
	"f2f",
	"f2i",
	"bits",
	"check.bounds",
	"check.null",
	"check.divzero",
	"check.overflow",
	"check.f2i",
	"check.narrow",
	"raise",
	"stmt",
	"global.get",
	"global.set",
	"call",
	"call.host",
	"extract",
	"struct.new",
	"struct.get",
	"struct.set",
	"data.new",
	"data.len",
	"data.get",
	"data.set",
	"data.copy",
	"data.fill",
	"mode.check",
	"mode.set",
	"fuel.dec",
	"frame.save",
	"frame.load",
}

// String returns the mnemonic.
func (o Op) String() string {
	if int(o) < len(opNames) {
		return opNames[o]
	}
	return fmt.Sprintf("op(%d)", uint16(o))
}

// ArithKind is the AuxInt of OpCheckOverflow.
type ArithKind int64

const (
	ArithAdd  ArithKind = 1
	ArithSub  ArithKind = 2
	ArithMul  ArithKind = 3
	ArithNeg  ArithKind = 4
	ArithDivS ArithKind = 5
	ArithAbs  ArithKind = 6
)

// String returns "add", "sub", "mul", "neg", "divs" or "abs".
func (k ArithKind) String() string {
	switch k {
	case ArithAdd:
		return "add"
	case ArithSub:
		return "sub"
	case ArithMul:
		return "mul"
	case ArithNeg:
		return "neg"
	case ArithDivS:
		return "divs"
	case ArithAbs:
		return "abs"
	}
	return fmt.Sprintf("arith(%d)", int64(k))
}

// Values of $wb_mode (AuxInt of OpModeCheck/OpModeSet).
const (
	ModeRun       = 0
	ModeUnwinding = 1
	ModeRewinding = 2
)

// isL2Op reports the ops allowed only in resumable L2 functions.
func isL2Op(o Op) bool {
	switch o {
	case OpModeCheck, OpModeSet, OpFuelDec, OpSaveFrame, OpLoadFrame:
		return true
	}
	return false
}
```

- [ ] **Step 7: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/ir
go test ./internal/wasbas/ir/ -count=1
```

Expected: `gofmt` prints nothing, then `ok  	aurago/internal/wasbas/ir`.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): ir types, module, builder and op table" -- internal/wasbas/ir/types.go internal/wasbas/ir/module.go internal/wasbas/ir/builder.go internal/wasbas/ir/ops.go internal/wasbas/ir/ir_test.go
```

---

### Task B2: ir text printer (§8.4)

**Files:**
- Create: `internal/wasbas/ir/print.go`
- Test: `internal/wasbas/ir/print_test.go`

The format follows Part 0 §8.4:
- Non-empty sections (header, types, imports, globals, strings, stmts, then one section per function) are joined by exactly one blank line. Empty sections are left out.
- Only non-void values get a `vN` number.
- Import flags print after the result list in this order: `suspends`, `fetch=wb.<fetch>`, `errcode`, `noreturn`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/ir/print_test.go`
```go
package ir

import (
	"math"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestPrintExact(t *testing.T) {
	m := NewModule("demo")
	str := m.StrType()
	m.StructType("T_Point", []Field{{Name: "x", Type: F64}, {Name: "y", Type: F64}, {Name: "name", Type: Ref(str)}})
	m.ArrayType(I32, 1)
	m.AddGlobal("total", I64)
	m.Hosts = append(m.Hosts, &HostImport{Index: 0, Module: "wb", Name: "print_str", Params: []Type{Ref(str)}})
	s0 := m.AddString(utf16.Encode([]rune("Hi")))
	fi := m.AddFile("main.bas")
	m.AddStmt(StmtInfo{File: fi, Line: 1, Col: 1, EndLine: 1, EndCol: 9})
	f := m.NewFunc("$main", FuncMain, nil, nil)
	b0 := f.Entry()
	b0.NewValue(OpStmtMark, Void).AuxInt = 0
	c5 := b0.NewValue(OpConstI32, I32)
	c5.AuxInt = 5
	sum := b0.NewValue(OpAdd, I32, c5, c5)
	s := b0.NewValue(OpConstStr, Ref(str))
	s.AuxInt = int64(s0)
	call := b0.NewValue(OpCallHost, Void, s)
	call.AuxInt = 0
	call.Sym = "wb.print_str"
	b1 := f.NewBlock()
	x := b1.AddParam(I32)
	b0.SetJump(b1, sum)
	lt := b1.NewValue(OpLt, I32, x, c5)
	b2 := f.NewBlock()
	b1.SetIf(lt, Edge{To: b1, Args: []*Value{x}}, Edge{To: b2})
	b2.SetReturn()
	want := `module demo level=L0 profile=none

type $str = string
type $T_Point = struct { x: f64, y: f64, name: ref $str }
type $data_i32 = data i32
type $arr_i32_1 = array $data_i32 rank 1

import 0 wb.print_str(ref $str) -> ()

global @total: i64

string #0 = "Hi"

stmt #0 = main.bas:1:1-1:9

func @$main() -> () kind=main
b0():
  stmt #0
  v0: i32 = const.i32 5
  v1: i32 = add v0, v0
  v2: ref $str = const.str #0
  call.host wb.print_str(v2)
  jump b1(v1)
b1(v3: i32):
  v4: i32 = lt v3, v0
  if v4 then b1(v3) else b2()
b2():
  return
`
	if got := Print(m); got != want {
		t.Fatalf("Print mismatch\n--- got ---\n%s\n--- want ---\n%s", got, want)
	}
}

func TestPrintOperandForms(t *testing.T) {
	m := NewModule("forms")
	str := m.StrType()
	pt := m.StructType("T_P", []Field{{Name: "x", Type: F64}, {Name: "s", Type: Ref(str)}})
	d := m.DataType(I32)
	g := m.AddGlobal("$rt_rng0", I32)
	callee := m.NewFunc("Pair", FuncUser, []Type{I32}, []Type{I32, I32})
	callee.Entry().SetReturn(callee.Entry().Params[0], callee.Entry().Params[0])
	m.AddStmt(StmtInfo{})
	m.Hosts = append(m.Hosts, &HostImport{Index: 0, Module: "wb", Name: "input_line", Results: []Type{Ref(str)}, Suspends: true, Fetch: "res_str"})
	m.Hosts = append(m.Hosts, &HostImport{Index: 1, Module: "wb", Name: "locate", Params: []Type{I32, I32}, Results: []Type{I32}, ErrCode: true})
	f := m.NewFunc("$main", FuncMain, nil, nil)
	b := f.Entry()
	half := b.NewValue(OpConstF64, F64)
	half.AuxF = 0.5
	nan := b.NewValue(OpConstF32, F32)
	nan.AuxF = math.NaN()
	ninf := b.NewValue(OpConstF64, F64)
	ninf.AuxF = math.Inf(-1)
	s := b.NewValue(OpConstStr, Ref(str))
	sn := b.NewValue(OpStructNew, Ref(pt), half, s)
	sn.Heap = pt
	sg := b.NewValue(OpStructGet, F64, sn)
	sg.Heap = pt
	ss := b.NewValue(OpStructSet, Void, sn, s)
	ss.Heap = pt
	ss.AuxInt = 1
	n3 := b.NewValue(OpConstI32, I32)
	n3.AuxInt = 3
	dn := b.NewValue(OpDataNew, Ref(d), n3, n3)
	dn.Heap = d
	dg := b.NewValue(OpDataGet, I32, dn, n3)
	dg.Heap = d
	gg := b.NewValue(OpGlobalGet, I32)
	gg.Global = g
	gs := b.NewValue(OpGlobalSet, Void, dg)
	gs.Global = g
	c := b.NewValue(OpCall, Tuple(I32, I32), gg)
	c.Func = callee
	x := b.NewValue(OpExtract, I32, c)
	x.AuxInt = 1
	ov := b.NewValue(OpCheckOverflow, Void, x, n3, n3)
	ov.AuxInt = int64(ArithAdd)
	cf := b.NewValue(OpCheckF2I, Void, half, n3)
	cf.AuxInt = int64(KI64)
	b1 := f.NewBlock()
	b1.SetReturn()
	b2 := f.NewBlock()
	b2.SetUnreachable()
	b.SetSwitch(x, []Edge{{To: b1}, {To: b2}}, Edge{To: b1})
	out := Print(m)
	for _, want := range []string{
		"global @$rt_rng0: i32",
		"import 0 wb.input_line() -> (ref $str) suspends fetch=wb.res_str",
		"import 1 wb.locate(i32, i32) -> (i32) errcode",
		"func @Pair(i32) -> (i32, i32) kind=user",
		"b0(v0: i32):\n  return v0, v0",
		"v0: f64 = const.f64 0.5",
		"v1: f32 = const.f32 nan",
		"v2: f64 = const.f64 -inf",
		"v3: ref $str = const.str #0",
		"v4: ref $T_P = struct.new $T_P(v0, v3)",
		"v5: f64 = struct.get $T_P.x v4",
		"struct.set $T_P.s v4, v3",
		"v7: ref $data_i32 = data.new $data_i32(v6, v6)",
		"v8: i32 = data.get $data_i32 v7, v6",
		"v9: i32 = global.get @$rt_rng0",
		"global.set @$rt_rng0, v8",
		"v10: (i32, i32) = call @Pair(v9)",
		"v11: i32 = extract v10, 1",
		"check.overflow.add v11, v6, v6",
		"check.f2i.i64 v0, v6",
		"switch v11 [b1(), b2()] default b1()",
		"b2():\n  unreachable",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in\n%s", want, out)
		}
	}
}

func TestPrintL2(t *testing.T) {
	m := NewModule("l2")
	m.Level = L2
	m.Profile = ProfileIDERun
	fr := m.FrameType("frame_F", []Field{{Name: "f1", Type: I32}})
	f := m.NewFunc("F", FuncUser, []Type{I32}, nil)
	f.Resumable = true
	f.Frame = fr
	f.NumStates = 1
	b0 := f.Entry()
	mc := b0.NewValue(OpModeCheck, I32)
	mc.AuxInt = ModeRewinding
	disp := f.NewBlock()
	st0 := f.NewBlock()
	st0.ResumeState = 0
	b0.SetIf(mc, Edge{To: disp}, Edge{To: st0})
	ld := disp.NewValue(OpLoadFrame, Ref(fr))
	ld.Heap = fr
	sg := disp.NewValue(OpStructGet, I32, ld)
	sg.Heap = fr
	disp.SetDispatch(sg, []Edge{{To: st0}})
	fd := st0.NewValue(OpFuelDec, I32)
	fd.AuxInt = 12
	sv := st0.NewValue(OpSaveFrame, Void, b0.Params[0])
	sv.Heap = fr
	sv.AuxInt = 0
	ms := st0.NewValue(OpModeSet, Void)
	ms.AuxInt = ModeUnwinding
	st0.SetReturn()
	out := Print(m)
	for _, want := range []string{
		"module l2 level=L2 profile=ide\n",
		"type $frame = frame { state: i32 }\ntype $frame_F = frame extends $frame { state: i32, f1: i32 }\n",
		"func @F(i32) -> () kind=user resumable frame=$frame_F states=1\n",
		"b0(v0: i32) resume=-1:\n  v1: i32 = mode.check 2\n  if v1 then b1() else b2()\n",
		"b1() resume=-1:\n  v2: ref $frame_F = frame.load $frame_F\n  v3: i32 = struct.get $frame_F.state v2\n  dispatch v3 [b2()]\n",
		"b2() resume=0:\n  v4: i32 = fuel.dec 12\n  frame.save $frame_F 0(v0)\n  mode.set 1\n  return\n",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in\n%s", want, out)
		}
	}
}

func TestQuoteUnits(t *testing.T) {
	units := []uint16{'a', 0x22, 0x5C, 10, 13, 9, 1, 0xE9, 0x7E}
	want := "\"a\x5c\"\x5c\x5c\x5cn\x5cr\x5ct\x5cu{0001}\x5cu{00E9}~\""
	if got := quoteUnits(units); got != want {
		t.Fatalf("quoteUnits = %s, want %s", got, want)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/ir/ -run '(?i)(Print|Quote)' -count=1
```

Expected: FAIL. The build fails with `undefined: Print`.

- [ ] **Step 3: Implement the printer**

File: `internal/wasbas/ir/print.go`
```go
package ir

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Print renders m in the text format of Part 0 §8.4.
func Print(m *Module) string {
	sections := []string{fmt.Sprintf("module %s level=%s profile=%s\n", m.Name, m.Level, m.Profile)}
	var sb strings.Builder
	flush := func() {
		if sb.Len() > 0 {
			sections = append(sections, sb.String())
		}
		sb.Reset()
	}
	for _, h := range m.Types {
		sb.WriteString(typeLine(h))
		sb.WriteByte('\n')
	}
	flush()
	for i, h := range m.Hosts {
		sb.WriteString(importLine(i, h))
		sb.WriteByte('\n')
	}
	flush()
	for _, g := range m.Globals {
		fmt.Fprintf(&sb, "global @%s: %s\n", g.Name, g.Type)
	}
	flush()
	for i, s := range m.Strings {
		fmt.Fprintf(&sb, "string #%d = %s\n", i, quoteUnits(s))
	}
	flush()
	for i, s := range m.Stmts {
		file := "?"
		if s.File >= 0 && s.File < len(m.Files) {
			file = m.Files[s.File]
		}
		fmt.Fprintf(&sb, "stmt #%d = %s:%d:%d-%d:%d\n", i, file, s.Line, s.Col, s.EndLine, s.EndCol)
	}
	flush()
	for _, f := range m.Funcs {
		sections = append(sections, PrintFunc(m, f))
	}
	return strings.Join(sections, "\n")
}

// PrintFunc renders one function (header line and blocks).
func PrintFunc(m *Module, f *Func) string {
	p := newFuncPrinter(f)
	var b strings.Builder
	fmt.Fprintf(&b, "func @%s(%s) -> (%s) kind=%s", f.Name, typeList(f.Params), typeList(f.Results), f.Kind)
	if f.Resumable {
		fmt.Fprintf(&b, " resumable frame=%s states=%d", heapRef(f.Frame), f.NumStates)
	}
	b.WriteByte('\n')
	l2 := m != nil && m.Level == L2
	for i, blk := range f.Blocks {
		fmt.Fprintf(&b, "b%d(%s)", i, p.paramList(blk))
		if l2 {
			fmt.Fprintf(&b, " resume=%d", blk.ResumeState)
		}
		b.WriteString(":\n")
		for _, v := range blk.Values {
			b.WriteString("  ")
			b.WriteString(p.value(v))
			b.WriteByte('\n')
		}
		b.WriteString("  ")
		b.WriteString(p.term(blk))
		b.WriteByte('\n')
	}
	return b.String()
}

func typeList(ts []Type) string {
	parts := make([]string, len(ts))
	for i, t := range ts {
		parts[i] = t.String()
	}
	return strings.Join(parts, ", ")
}

func heapRef(h *HeapType) string {
	if h == nil {
		return "$?"
	}
	return "$" + h.Name
}

func fieldList(fs []Field) string {
	if len(fs) == 0 {
		return "{}"
	}
	parts := make([]string, len(fs))
	for i, f := range fs {
		parts[i] = f.Name + ": " + f.Type.String()
	}
	return "{ " + strings.Join(parts, ", ") + " }"
}

func typeLine(h *HeapType) string {
	switch h.Kind {
	case HString:
		return "type $" + h.Name + " = string"
	case HData:
		return "type $" + h.Name + " = data " + h.Elem.String()
	case HArray:
		return fmt.Sprintf("type $%s = array %s rank %d", h.Name, heapRef(h.Data), h.Rank)
	case HStruct:
		return "type $" + h.Name + " = struct " + fieldList(h.Fields)
	case HFrame:
		if h.Super != nil {
			return "type $" + h.Name + " = frame extends " + heapRef(h.Super) + " " + fieldList(h.Fields)
		}
		return "type $" + h.Name + " = frame " + fieldList(h.Fields)
	}
	return fmt.Sprintf("type $%s = kind(%d)", h.Name, uint8(h.Kind))
}

func importLine(i int, h *HostImport) string {
	var b strings.Builder
	fmt.Fprintf(&b, "import %d %s.%s(%s) -> (%s)", i, h.Module, h.Name, typeList(h.Params), typeList(h.Results))
	if h.Suspends {
		b.WriteString(" suspends")
	}
	if h.Fetch != "" {
		b.WriteString(" fetch=" + h.Module + "." + h.Fetch)
	}
	if h.ErrCode {
		b.WriteString(" errcode")
	}
	if h.NoReturn {
		b.WriteString(" noreturn")
	}
	return b.String()
}

// quoteUnits renders a string literal with the §8.4 escapes.
func quoteUnits(units []uint16) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, u := range units {
		switch u {
		case 0x22:
			b.WriteString("\x5c\"")
		case 0x5C:
			b.WriteString("\x5c\x5c")
		case 10:
			b.WriteString("\x5cn")
		case 13:
			b.WriteString("\x5cr")
		case 9:
			b.WriteString("\x5ct")
		default:
			if u < 0x20 || u >= 0x7F {
				fmt.Fprintf(&b, "\x5cu{%04X}", u)
			} else {
				b.WriteByte(byte(u))
			}
		}
	}
	b.WriteByte('"')
	return b.String()
}

func formatConst(x float64, bits int) string {
	switch {
	case math.IsNaN(x):
		return "nan"
	case math.IsInf(x, 1):
		return "+inf"
	case math.IsInf(x, -1):
		return "-inf"
	}
	return strconv.FormatFloat(x, 'g', -1, bits)
}

type funcPrinter struct {
	num   map[*Value]int
	block map[*Block]int
}

func newFuncPrinter(f *Func) *funcPrinter {
	p := &funcPrinter{num: map[*Value]int{}, block: map[*Block]int{}}
	n := 0
	for i, b := range f.Blocks {
		p.block[b] = i
		for _, v := range b.Params {
			p.num[v] = n
			n++
		}
		for _, v := range b.Values {
			if v.Type.Kind != KVoid {
				p.num[v] = n
				n++
			}
		}
	}
	return p
}

func (p *funcPrinter) name(v *Value) string {
	if n, ok := p.num[v]; ok && v != nil {
		return "v" + strconv.Itoa(n)
	}
	return "v?"
}

func (p *funcPrinter) names(vs []*Value) string {
	parts := make([]string, len(vs))
	for i, v := range vs {
		parts[i] = p.name(v)
	}
	return strings.Join(parts, ", ")
}

func (p *funcPrinter) paramList(b *Block) string {
	parts := make([]string, len(b.Params))
	for i, v := range b.Params {
		parts[i] = p.name(v) + ": " + v.Type.String()
	}
	return strings.Join(parts, ", ")
}

func (p *funcPrinter) blockName(b *Block) string {
	if i, ok := p.block[b]; ok {
		return "b" + strconv.Itoa(i)
	}
	return "b?"
}

func (p *funcPrinter) edge(e Edge) string {
	return p.blockName(e.To) + "(" + p.names(e.Args) + ")"
}

func (p *funcPrinter) edges(es []Edge) string {
	parts := make([]string, len(es))
	for i, e := range es {
		parts[i] = p.edge(e)
	}
	return strings.Join(parts, ", ")
}

func fieldName(h *HeapType, i int64) string {
	if h != nil && i >= 0 && int(i) < len(h.Fields) {
		return h.Fields[i].Name
	}
	return "#" + strconv.FormatInt(i, 10)
}

func (p *funcPrinter) value(v *Value) string {
	text := p.opText(v)
	if v.Type.Kind == KVoid {
		return text
	}
	return p.name(v) + ": " + v.Type.String() + " = " + text
}

func (p *funcPrinter) opText(v *Value) string {
	args := p.names(v.Args)
	switch v.Op {
	case OpConstI32, OpConstI64:
		return v.Op.String() + " " + strconv.FormatInt(v.AuxInt, 10)
	case OpConstF32:
		return "const.f32 " + formatConst(v.AuxF, 32)
	case OpConstF64:
		return "const.f64 " + formatConst(v.AuxF, 64)
	case OpConstStr:
		return "const.str #" + strconv.FormatInt(v.AuxInt, 10)
	case OpConstNull:
		return "const.null " + heapRef(v.Heap)
	case OpStmtMark:
		return "stmt #" + strconv.FormatInt(v.AuxInt, 10)
	case OpStructGet, OpStructSet:
		return v.Op.String() + " " + heapRef(v.Heap) + "." + fieldName(v.Heap, v.AuxInt) + " " + args
	case OpStructNew, OpDataNew:
		return v.Op.String() + " " + heapRef(v.Heap) + "(" + args + ")"
	case OpDataLen, OpDataGet, OpDataSet, OpDataCopy, OpDataFill:
		return v.Op.String() + " " + heapRef(v.Heap) + " " + args
	case OpGlobalGet, OpGlobalSet:
		g := "@?"
		if v.Global != nil {
			g = "@" + v.Global.Name
		}
		if len(v.Args) == 0 {
			return v.Op.String() + " " + g
		}
		return v.Op.String() + " " + g + ", " + args
	case OpCall:
		callee := "?"
		if v.Func != nil {
			callee = v.Func.Name
		}
		return "call @" + callee + "(" + args + ")"
	case OpCallHost:
		return "call.host " + v.Sym + "(" + args + ")"
	case OpExtract:
		return "extract " + args + ", " + strconv.FormatInt(v.AuxInt, 10)
	case OpModeCheck, OpModeSet, OpFuelDec:
		return v.Op.String() + " " + strconv.FormatInt(v.AuxInt, 10)
	case OpSaveFrame:
		return "frame.save " + heapRef(v.Heap) + " " + strconv.FormatInt(v.AuxInt, 10) + "(" + args + ")"
	case OpLoadFrame:
		return "frame.load " + heapRef(v.Heap)
	case OpCheckOverflow:
		return "check.overflow." + ArithKind(v.AuxInt).String() + " " + args
	case OpCheckF2I:
		return "check.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	}
	if len(v.Args) == 0 {
		return v.Op.String()
	}
	return v.Op.String() + " " + args
}

func (p *funcPrinter) term(b *Block) string {
	t := b.Term
	switch t.Kind {
	case TermJump:
		if len(t.Succs) == 1 {
			return "jump " + p.edge(t.Succs[0])
		}
	case TermIf:
		if len(t.Succs) == 2 {
			return "if " + p.name(t.Cond) + " then " + p.edge(t.Succs[0]) + " else " + p.edge(t.Succs[1])
		}
	case TermSwitch:
		if len(t.Succs) >= 1 {
			n := len(t.Succs) - 1
			return "switch " + p.name(t.Cond) + " [" + p.edges(t.Succs[:n]) + "] default " + p.edge(t.Succs[n])
		}
	case TermDispatch:
		return "dispatch " + p.name(t.Cond) + " [" + p.edges(t.Succs) + "]"
	case TermReturn:
		if len(t.Args) == 0 {
			return "return"
		}
		return "return " + p.names(t.Args)
	case TermUnreachable:
		return "unreachable"
	}
	return fmt.Sprintf("<bad terminator kind=%d succs=%d>", uint8(t.Kind), len(t.Succs))
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/ir
go test ./internal/wasbas/ir/ -count=1
```

Expected: `gofmt` prints nothing, then `ok  	aurago/internal/wasbas/ir`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): ir text printer" -- internal/wasbas/ir/print.go internal/wasbas/ir/print_test.go
```

### Task B3: ir verifier, dominators, RPO checks

**Files:**
- Create: `internal/wasbas/ir/dom.go`
- Create: `internal/wasbas/ir/verify.go`
- Test: `internal/wasbas/ir/verify_test.go`

`Verify` returns the first violation it finds as `func <name> b<pos>: v<id> <op>: <detail>`. Uses inside unreachable blocks are not checked for dominance. A definition inside an unreachable block never dominates a reachable use.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/ir/verify_test.go`
```go
package ir

import (
	"strings"
	"testing"
)

func c32(b *Block, n int64) *Value {
	v := b.NewValue(OpConstI32, I32)
	v.AuxInt = n
	return v
}

type fixture struct {
	m    *Module
	f    *Func
	b0   *Block
	loop *Block
	body *Block
	exit *Block
	bad  *Block
	one  *Value
	inc  *Value
	call *Value
}

func newFixture() *fixture {
	m := NewModule("v")
	str := m.StrType()
	pt := m.StructType("T_P", []Field{{Name: "x", Type: I32}})
	d := m.DataType(I32)
	m.AddString([]uint16{'a'})
	m.AddStmt(StmtInfo{Line: 1})
	m.Hosts = append(m.Hosts, &HostImport{Index: 0, Module: "wb", Name: "rt_error", Params: []Type{I32, I32}, NoReturn: true})
	pair := m.NewFunc("Pair", FuncUser, []Type{I32}, []Type{I32, I64})
	pb := pair.Entry()
	pb.SetReturn(pb.Params[0], pb.NewValue(OpExtendS, I64, pb.Params[0]))
	f := m.NewFunc("$main", FuncMain, nil, nil)
	fx := &fixture{m: m, f: f, b0: f.Entry()}
	b0 := fx.b0
	b0.NewValue(OpStmtMark, Void)
	fx.one = c32(b0, 1)
	fx.call = b0.NewValue(OpCall, Tuple(I32, I64), fx.one)
	fx.call.Func = pair
	x := b0.NewValue(OpExtract, I32, fx.call)
	sn := b0.NewValue(OpStructNew, Ref(pt), x)
	sn.Heap = pt
	dn := b0.NewValue(OpDataNew, Ref(d), fx.one, x)
	dn.Heap = d
	s := b0.NewValue(OpConstStr, Ref(str))
	ln := b0.NewValue(OpDataLen, I32, s)
	ln.Heap = str
	fx.loop, fx.body, fx.exit, fx.bad = f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	i := fx.loop.AddParam(I32)
	b0.SetJump(fx.loop, x)
	lt := fx.loop.NewValue(OpLt, I32, i, ln)
	fx.loop.SetIf(lt, Edge{To: fx.body}, Edge{To: fx.exit})
	fx.inc = fx.body.NewValue(OpAdd, I32, i, fx.one)
	get := fx.body.NewValue(OpStructGet, I32, sn)
	get.Heap = pt
	set := fx.body.NewValue(OpDataSet, Void, dn, i, get)
	set.Heap = d
	eq := fx.body.NewValue(OpEq, I32, get, fx.inc)
	fx.body.SetIf(eq, Edge{To: fx.bad}, Edge{To: fx.loop, Args: []*Value{fx.inc}})
	k9, k0 := c32(fx.bad, 9), c32(fx.bad, 0)
	hc := fx.bad.NewValue(OpCallHost, Void, k9, k0)
	hc.Sym = "wb.rt_error"
	fx.bad.SetUnreachable()
	fx.exit.SetReturn()
	return fx
}

func TestVerifyAccepts(t *testing.T) {
	if err := Verify(newFixture().m); err != nil {
		t.Fatalf("valid module rejected: %v", err)
	}
}

func TestVerifyRejects(t *testing.T) {
	cases := []struct {
		name string
		want string
		mut  func(fx *fixture)
	}{
		{"no terminator", "no terminator", func(fx *fixture) { fx.exit.Term = Terminator{} }},
		{"edge args", "passes 0 args", func(fx *fixture) { fx.b0.SetJump(fx.loop) }},
		{"op types", "has type", func(fx *fixture) { fx.inc.Type = I64 }},
		{"dominance", "dominate", func(fx *fixture) { fx.b0.InsertValue(1, OpCopy, I32, fx.inc) }},
		{"tuple use", "tuple", func(fx *fixture) { fx.b0.NewValue(OpCopy, I32, fx.call) }},
		{"noreturn last", "last value", func(fx *fixture) { fx.bad.NewValue(OpConstI32, I32) }},
		{"L2 op", "L2", func(fx *fixture) { fx.b0.InsertValue(0, OpModeCheck, I32) }},
		{"stmt id", "stmt", func(fx *fixture) { fx.b0.Values[0].AuxInt = 5 }},
		{"entry preds", "entry", func(fx *fixture) { fx.exit.SetJump(fx.b0) }},
		{"entry name", "$main", func(fx *fixture) { fx.m.Entry.Name = "main" }},
		{"call args", "argument count", func(fx *fixture) { fx.call.Args = nil }},
		{"host sym", "Sym", func(fx *fixture) { fx.bad.Values[2].Sym = "wb.nope" }},
		{"const null at L0", "const.null", func(fx *fixture) {
			n := fx.b0.NewValue(OpConstNull, Ref(fx.m.StrType()))
			n.Heap = fx.m.StrType()
		}},
	}
	for _, c := range cases {
		fx := newFixture()
		c.mut(fx)
		err := Verify(fx.m)
		if err == nil {
			t.Errorf("%s: Verify accepted a broken module", c.name)
			continue
		}
		if !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: error %q does not mention %q", c.name, err, c.want)
		}
	}
}

func l2Module() (*Module, *Func, *Block, *Block, *Block, *Value) {
	m := NewModule("l2")
	m.Level = L2
	fr := m.FrameType("frame_main", []Field{{Name: "a", Type: I32}})
	f := m.NewFunc("$main", FuncMain, nil, nil)
	f.Resumable = true
	f.Frame = fr
	f.NumStates = 2
	b0 := f.Entry()
	mc := b0.NewValue(OpModeCheck, I32)
	mc.AuxInt = ModeRewinding
	disp, s0, s1, start := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	s0.ResumeState = 0
	s1.ResumeState = 1
	b0.SetIf(mc, Edge{To: disp}, Edge{To: start})
	ld := disp.NewValue(OpLoadFrame, Ref(fr))
	ld.Heap = fr
	st := disp.NewValue(OpStructGet, I32, ld)
	st.Heap = fr
	disp.SetDispatch(st, []Edge{{To: s0}, {To: s1}})
	start.SetJump(s0)
	k := c32(s0, 3)
	sv := s0.NewValue(OpSaveFrame, Void, k)
	sv.Heap = fr
	sv.AuxInt = 1
	s0.SetJump(s1)
	s1.SetReturn()
	return m, f, disp, s0, s1, st
}

func TestVerifyL2(t *testing.T) {
	m, _, _, _, _, _ := l2Module()
	if err := Verify(m); err != nil {
		t.Fatalf("valid L2 module rejected: %v", err)
	}
	expectErr := func(name, want string, err error) {
		t.Helper()
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: got %v, want an error mentioning %q", name, err, want)
		}
	}
	m, _, disp, s0, s1, st := l2Module()
	disp.SetDispatch(st, []Edge{{To: s1}, {To: s0}})
	expectErr("dispatch order", "state order", Verify(m))
	m, f, _, _, _, _ := l2Module()
	f.Resumable = false
	expectErr("not resumable", "resumable", Verify(m))
	m, _, _, _, _, _ = l2Module()
	m.Level = L0
	expectErr("frame at L0", "frame type", Verify(m))
	m, f, _, _, _, _ = l2Module()
	dup := f.NewBlock()
	dup.ResumeState = 1
	dup.SetReturn()
	expectErr("duplicate state", "exactly 1", Verify(m))
}

func TestDominators(t *testing.T) {
	m := NewModule("d")
	f := m.NewFunc("$main", FuncMain, nil, nil)
	b0 := f.Entry()
	l, r, j, dead := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	c := c32(b0, 1)
	b0.SetIf(c, Edge{To: l}, Edge{To: r})
	l.SetJump(j)
	r.SetJump(j)
	j.SetIf(c, Edge{To: j}, Edge{To: r})
	dead.SetJump(j)
	d := f.Dominators()
	if d.Idom(b0) != nil || d.Idom(l) != b0 || d.Idom(r) != b0 || d.Idom(j) != b0 || d.Idom(dead) != nil {
		t.Fatal("Idom")
	}
	if !d.Dominates(b0, j) || d.Dominates(l, j) || !d.Dominates(j, j) || d.Dominates(b0, dead) || d.Dominates(r, l) {
		t.Fatal("Dominates")
	}
	kids := map[*Block]bool{}
	for _, k := range d.Children(b0) {
		kids[k] = true
	}
	if len(kids) != 3 || !kids[l] || !kids[r] || !kids[j] || len(d.Children(l)) != 0 {
		t.Fatal("Children")
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/ir/ -count=1
```

Expected: FAIL. The build fails with `undefined: Verify` (and `f.Dominators undefined`).

- [ ] **Step 3: Implement the dominators**

File: `internal/wasbas/ir/dom.go`
```go
package ir

// DomTree is the dominator tree of a function's reachable blocks
// (Cooper, Harvey and Kennedy, iterating in reverse postorder).
type DomTree struct {
	order    []*Block
	index    map[*Block]int
	idom     []int
	children [][]*Block
	pre      []int
	post     []int
}

// Dominators computes the dominator tree from the current terminators.
func (f *Func) Dominators() *DomTree {
	rpo := f.RPO()
	n := len(rpo)
	d := &DomTree{order: rpo, index: make(map[*Block]int, n), idom: make([]int, n), children: make([][]*Block, n), pre: make([]int, n), post: make([]int, n)}
	for i, b := range rpo {
		d.index[b] = i
		d.idom[i] = -1
	}
	if n == 0 {
		return d
	}
	preds := make([][]int, n)
	for i, b := range rpo {
		for _, e := range b.Term.Succs {
			if j, ok := d.index[e.To]; ok {
				preds[j] = append(preds[j], i)
			}
		}
	}
	d.idom[0] = 0
	for changed := true; changed; {
		changed = false
		for i := 1; i < n; i++ {
			nd := -1
			for _, p := range preds[i] {
				if d.idom[p] == -1 {
					continue
				}
				if nd == -1 {
					nd = p
				} else {
					nd = d.intersect(p, nd)
				}
			}
			if nd != d.idom[i] {
				d.idom[i] = nd
				changed = true
			}
		}
	}
	for i := 1; i < n; i++ {
		if p := d.idom[i]; p >= 0 {
			d.children[p] = append(d.children[p], rpo[i])
		}
	}
	type item struct{ i, c int }
	clock := 0
	d.pre[0] = clock
	clock++
	stack := []item{{0, 0}}
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		kids := d.children[top.i]
		if top.c < len(kids) {
			k := d.index[kids[top.c]]
			top.c++
			d.pre[k] = clock
			clock++
			stack = append(stack, item{k, 0})
			continue
		}
		d.post[top.i] = clock
		clock++
		stack = stack[:len(stack)-1]
	}
	return d
}

func (d *DomTree) intersect(a, b int) int {
	for a != b {
		for a > b {
			a = d.idom[a]
		}
		for b > a {
			b = d.idom[b]
		}
	}
	return a
}

func (d *DomTree) reachable(b *Block) bool {
	_, ok := d.index[b]
	return ok
}

// Idom returns the immediate dominator; nil for the entry and unreachable blocks.
func (d *DomTree) Idom(b *Block) *Block {
	i, ok := d.index[b]
	if !ok || i == 0 {
		return nil
	}
	return d.order[d.idom[i]]
}

// Dominates reports whether a dominates b (every block dominates itself).
// Unreachable blocks dominate nothing and are dominated by nothing but themselves.
func (d *DomTree) Dominates(a, b *Block) bool {
	if a == b {
		return true
	}
	ia, oka := d.index[a]
	ib, okb := d.index[b]
	if !oka || !okb {
		return false
	}
	return d.pre[ia] <= d.pre[ib] && d.post[ib] <= d.post[ia]
}

// Children returns the blocks immediately dominated by b, in reverse postorder.
func (d *DomTree) Children(b *Block) []*Block {
	i, ok := d.index[b]
	if !ok {
		return nil
	}
	return d.children[i]
}
```

- [ ] **Step 4: Implement the verifier**

File: `internal/wasbas/ir/verify.go`
```go
package ir

import (
	"errors"
	"fmt"
	"math"
)

type verifyFail struct{ err error }

type verifier struct {
	m       *Module
	f       *Func
	blk     *Block
	blkPos  int
	pos     map[*Block]int
	types   map[*HeapType]bool
	globals map[*Global]bool
	funcs   map[*Func]bool
	dom     *DomTree
	defBlk  map[*Value]*Block
	defIdx  map[*Value]int
}

// Verify checks the Part 0 §4.8 invariants for m.Level and returns the first violation.
func Verify(m *Module) (err error) {
	defer func() {
		if r := recover(); r != nil {
			vf, ok := r.(verifyFail)
			if !ok {
				panic(r)
			}
			err = vf.err
		}
	}()
	v := &verifier{m: m, types: map[*HeapType]bool{}, globals: map[*Global]bool{}, funcs: map[*Func]bool{}}
	v.module()
	return nil
}

func (v *verifier) failf(format string, args ...any) {
	msg := fmt.Sprintf(format, args...)
	if v.f != nil {
		where := "func " + v.f.Name
		if v.blk != nil {
			where += fmt.Sprintf(" b%d", v.blkPos)
		}
		msg = where + ": " + msg
	}
	panic(verifyFail{errors.New(msg)})
}

func (v *verifier) storable(t Type, what string) {
	switch t.Kind {
	case KI32, KI64, KF32, KF64:
		return
	case KRef:
		if t.Heap != nil && v.types[t.Heap] {
			return
		}
	}
	v.failf("%s has invalid type %s", what, t)
}

func (v *verifier) module() {
	m := v.m
	if m.Level > L2 {
		v.failf("unknown level %d", uint8(m.Level))
	}
	for i, h := range m.Types {
		if h == nil || h.Index != i {
			v.failf("type #%d has a wrong Index", i)
		}
		v.types[h] = true
	}
	for _, h := range m.Types {
		v.heapType(h)
	}
	for i, g := range m.Globals {
		if g == nil || g.Index != i {
			v.failf("global #%d has a wrong Index", i)
		}
		v.storable(g.Type, "global @"+g.Name)
		v.globals[g] = true
	}
	for i, h := range m.Hosts {
		if h == nil || h.Index != i {
			v.failf("import #%d has a wrong Index", i)
		}
		for _, t := range h.Params {
			v.storable(t, "import "+h.FullName())
		}
		for _, t := range h.Results {
			v.storable(t, "import "+h.FullName())
		}
	}
	for i, f := range m.Funcs {
		if f == nil || f.Index != i {
			v.failf("func #%d has a wrong Index", i)
		}
		v.funcs[f] = true
	}
	e := m.Entry
	if e == nil || !v.funcs[e] || e.Name != "$main" || len(e.Params) != 0 || len(e.Results) != 0 {
		v.failf("the entry must be \"$main\" with no params and no results")
	}
	for _, f := range m.Funcs {
		v.function(f)
	}
}

func (v *verifier) heapType(h *HeapType) {
	switch h.Kind {
	case HString:
	case HData:
		v.storable(h.Elem, "element of $"+h.Name)
	case HArray:
		if h.Data == nil || !v.types[h.Data] || h.Data.Kind != HData || h.Rank < 1 {
			v.failf("array type $%s needs a data type and rank >= 1", h.Name)
		}
		if len(h.Fields) != 1+2*h.Rank || !h.Fields[0].Type.Equal(Ref(h.Data)) {
			v.failf("array type $%s has a wrong field layout", h.Name)
		}
		for _, f := range h.Fields[1:] {
			if !f.Type.Equal(I32) {
				v.failf("array type $%s has a wrong field layout", h.Name)
			}
		}
	case HStruct:
		for _, f := range h.Fields {
			v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
		}
	case HFrame:
		if v.m.Level != L2 {
			v.failf("frame type $%s is only allowed at L2", h.Name)
		}
		if len(h.Fields) == 0 || h.Fields[0].Name != "state" || !h.Fields[0].Type.Equal(I32) {
			v.failf("frame type $%s must start with {state, i32}", h.Name)
		}
		if h.Super != nil && (!v.types[h.Super] || h.Super.Kind != HFrame || h.Super.Super != nil) {
			v.failf("frame type $%s must extend the base frame", h.Name)
		}
		for _, f := range h.Fields {
			v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
		}
	default:
		v.failf("type $%s has unknown kind %d", h.Name, uint8(h.Kind))
	}
}

func (v *verifier) function(f *Func) {
	v.f, v.blk = f, nil
	m := v.m
	if len(f.Blocks) == 0 {
		v.failf("no blocks")
	}
	if m.Level != L2 && f.Resumable {
		v.failf("resumable function at %s", m.Level)
	}
	if f.Resumable {
		if f.Frame == nil || f.Frame.Kind != HFrame || !v.types[f.Frame] {
			v.failf("a resumable function needs a frame type")
		}
		if f.NumStates < 1 {
			v.failf("a resumable function needs NumStates >= 1")
		}
	}
	v.pos = make(map[*Block]int, len(f.Blocks))
	for i, b := range f.Blocks {
		if b == nil || b.Func != f {
			v.failf("block %d does not belong to the function", i)
		}
		if _, dup := v.pos[b]; dup {
			v.failf("block %d is listed twice", i)
		}
		v.pos[b] = i
	}
	entry := f.Blocks[0]
	if len(entry.Params) != len(f.Params) {
		v.failf("entry has %d params, the function %d", len(entry.Params), len(f.Params))
	}
	for i, p := range entry.Params {
		if p == nil || !p.Type.Equal(f.Params[i]) {
			v.failf("entry param %d does not match the function params", i)
		}
	}
	states := map[int]int{}
	for i, b := range f.Blocks {
		v.blk, v.blkPos = b, i
		for _, e := range b.Term.Succs {
			if e.To == nil {
				v.failf("nil successor")
			}
			if _, ok := v.pos[e.To]; !ok {
				v.failf("successor is not in this function")
			}
			if e.To == entry {
				v.failf("the entry block has predecessors")
			}
		}
		if m.Level != L2 && b.ResumeState != -1 {
			v.failf("ResumeState %d at %s", b.ResumeState, m.Level)
		}
		if f.Resumable && b.ResumeState >= 0 {
			if b.ResumeState >= f.NumStates {
				v.failf("ResumeState %d >= NumStates %d", b.ResumeState, f.NumStates)
			}
			states[b.ResumeState]++
		}
	}
	v.blk = nil
	if f.Resumable {
		for s := 0; s < f.NumStates; s++ {
			if states[s] != 1 {
				v.failf("state %d has %d blocks, want exactly 1", s, states[s])
			}
		}
	}
	v.dom = f.Dominators()
	v.defBlk = map[*Value]*Block{}
	v.defIdx = map[*Value]int{}
	for i, b := range f.Blocks {
		v.blk, v.blkPos = b, i
		for j, p := range b.Params {
			if p == nil || p.Op != OpParam || p.Block != b || p.AuxInt != int64(j) {
				v.failf("bad block param %d", j)
			}
			v.storable(p.Type, "block param")
			v.define(p, b, -1)
		}
		for j, x := range b.Values {
			if x == nil || x.Block != b {
				v.failf("value %d does not belong to the block", j)
			}
			if x.Op == OpParam {
				v.failf("v%d: param op outside the param list", x.ID)
			}
			v.define(x, b, j)
		}
	}
	for i, b := range f.Blocks {
		v.blk, v.blkPos = b, i
		for j, x := range b.Values {
			for _, a := range x.Args {
				v.use(a, b, j, x.Op == OpExtract)
			}
			v.value(x)
			if x.Op == OpRaise || (x.Op == OpCallHost && m.Hosts[x.AuxInt].NoReturn) {
				if j != len(b.Values)-1 || b.Term.Kind != TermUnreachable {
					v.failf("v%d: %s must be the last value of a block that ends with unreachable", x.ID, x.Op)
				}
			}
		}
		v.term(b)
	}
	v.blk = nil
}

func (v *verifier) define(x *Value, b *Block, idx int) {
	if _, dup := v.defBlk[x]; dup {
		v.failf("v%d is defined twice", x.ID)
	}
	v.defBlk[x] = b
	v.defIdx[x] = idx
}

func (v *verifier) use(a *Value, b *Block, idx int, allowTuple bool) {
	if a == nil {
		v.failf("nil operand")
	}
	db, ok := v.defBlk[a]
	if !ok {
		v.failf("operand v%d is not defined in this function", a.ID)
	}
	if a.Type.Kind == KTuple && !allowTuple {
		v.failf("tuple v%d may only be used by extract", a.ID)
	}
	if a.Type.Kind == KVoid {
		v.failf("void v%d is used as an operand", a.ID)
	}
	if !v.dom.reachable(b) {
		return
	}
	if db == b {
		if v.defIdx[a] >= idx {
			v.failf("v%d is used before its definition", a.ID)
		}
		return
	}
	if !v.dom.Dominates(db, b) {
		v.failf("v%d (defined in b%d) does not dominate its use", a.ID, v.pos[db])
	}
}

func (v *verifier) term(b *Block) {
	t := b.Term
	f := v.f
	end := len(b.Values)
	if t.Cond != nil {
		v.use(t.Cond, b, end, false)
	}
	for _, a := range t.Args {
		v.use(a, b, end, false)
	}
	for _, e := range t.Succs {
		if len(e.Args) != len(e.To.Params) {
			v.failf("edge to b%d passes %d args, want %d", v.pos[e.To], len(e.Args), len(e.To.Params))
		}
		for i, a := range e.Args {
			v.use(a, b, end, false)
			if !a.Type.Equal(e.To.Params[i].Type) {
				v.failf("edge to b%d: arg %d has type %s, want %s", v.pos[e.To], i, a.Type, e.To.Params[i].Type)
			}
		}
	}
	cond := func(name string) {
		if t.Cond == nil || !t.Cond.Type.Equal(I32) {
			v.failf("%s needs an i32 condition", name)
		}
	}
	switch t.Kind {
	case TermNone:
		v.failf("block has no terminator")
	case TermJump:
		if len(t.Succs) != 1 || t.Cond != nil || len(t.Args) != 0 {
			v.failf("malformed jump")
		}
	case TermIf:
		if len(t.Succs) != 2 || len(t.Args) != 0 {
			v.failf("malformed if")
		}
		cond("if")
	case TermSwitch:
		if len(t.Succs) < 1 || len(t.Args) != 0 {
			v.failf("malformed switch")
		}
		cond("switch")
	case TermDispatch:
		if v.m.Level != L2 || !f.Resumable {
			v.failf("dispatch is only allowed in resumable L2 functions")
		}
		cond("dispatch")
		if len(t.Succs) != f.NumStates {
			v.failf("dispatch lists %d blocks, want %d", len(t.Succs), f.NumStates)
		}
		for i, e := range t.Succs {
			if e.To.ResumeState != i {
				v.failf("dispatch must list the state blocks in state order")
			}
		}
	case TermReturn:
		if len(t.Succs) != 0 || len(t.Args) != len(f.Results) {
			v.failf("return passes %d values, want %d", len(t.Args), len(f.Results))
		}
		for i, a := range t.Args {
			if !a.Type.Equal(f.Results[i]) {
				v.failf("return value %d has type %s, want %s", i, a.Type, f.Results[i])
			}
		}
	case TermUnreachable:
		if len(t.Succs) != 0 || len(t.Args) != 0 || t.Cond != nil {
			v.failf("malformed unreachable")
		}
	default:
		v.failf("unknown terminator kind %d", uint8(t.Kind))
	}
}

func resultType(rs []Type) Type {
	switch len(rs) {
	case 0:
		return Void
	case 1:
		return rs[0]
	}
	return Tuple(rs...)
}

func elemOf(h *HeapType) Type {
	if h.Kind == HString {
		return I32
	}
	return h.Elem
}

func (v *verifier) check(x *Value, ok bool, what string) {
	if !ok {
		v.failf("v%d %s: %s", x.ID, x.Op, what)
	}
}

func (v *verifier) want(x *Value, n int) {
	if len(x.Args) != n {
		v.failf("v%d %s: want %d args, have %d", x.ID, x.Op, n, len(x.Args))
	}
}

func (v *verifier) arg(x *Value, i int, want Type) {
	if got := x.Args[i].Type; !got.Equal(want) {
		v.failf("v%d %s: arg %d has type %s, want %s", x.ID, x.Op, i, got, want)
	}
}

func (v *verifier) result(x *Value, want Type) {
	if !x.Type.Equal(want) {
		v.failf("v%d %s: result has type %s, want %s", x.ID, x.Op, x.Type, want)
	}
}

func (v *verifier) heap(x *Value, kinds ...HeapKind) *HeapType {
	h := x.Heap
	v.check(x, h != nil && v.types[h], "heap type missing or not in the module")
	for _, k := range kinds {
		if h.Kind == k {
			return h
		}
	}
	v.check(x, false, "wrong heap type kind for this op")
	return nil
}

func (v *verifier) field(x *Value, h *HeapType) Field {
	v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(h.Fields)), "field index out of range")
	return h.Fields[x.AuxInt]
}

func (v *verifier) value(x *Value) {
	m := v.m
	a := x.Args
	t := x.Type
	switch x.Op {
	case OpConstI32:
		v.want(x, 0)
		v.result(x, I32)
		v.check(x, x.AuxInt == int64(int32(x.AuxInt)), "constant out of i32 range")
	case OpConstI64:
		v.want(x, 0)
		v.result(x, I64)
	case OpConstF32:
		v.want(x, 0)
		v.result(x, F32)
		v.check(x, math.IsNaN(x.AuxF) || float64(float32(x.AuxF)) == x.AuxF, "constant is not float32-exact")
	case OpConstF64:
		v.want(x, 0)
		v.result(x, F64)
	case OpConstStr:
		v.want(x, 0)
		v.check(x, t.Kind == KRef && t.Heap != nil && t.Heap.Kind == HString && v.types[t.Heap], "result must be ref $str")
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(m.Strings)), "string index out of range")
	case OpConstNull:
		v.check(x, m.Level == L2, "const.null is only allowed at L2")
		v.want(x, 0)
		v.result(x, Ref(v.heap(x, HString, HData, HArray, HStruct, HFrame)))
	case OpCopy:
		v.want(x, 1)
		v.check(x, t.Kind != KVoid && t.Kind != KTuple, "cannot copy void or tuple values")
		v.arg(x, 0, t)
	case OpAdd, OpSub, OpMul:
		v.want(x, 2)
		v.check(x, isNum(t), "needs a numeric type")
		v.arg(x, 0, t)
		v.arg(x, 1, t)
	case OpNeg:
		v.want(x, 1)
		v.check(x, isNum(t), "needs a numeric type")
		v.arg(x, 0, t)
	case OpDivF:
		v.want(x, 2)
		v.check(x, t.IsFloat(), "needs a float type")
		v.arg(x, 0, t)
		v.arg(x, 1, t)
	case OpDivS, OpRemS, OpAnd, OpOr, OpXor, OpShl, OpShrS, OpShrU, OpRotl:
		v.want(x, 2)
		v.check(x, t.IsInt(), "needs an integer type")
		v.arg(x, 0, t)
		v.arg(x, 1, t)
	case OpNot:
		v.want(x, 1)
		v.check(x, t.IsInt(), "needs an integer type")
		v.arg(x, 0, t)
	case OpAbsF, OpFloor, OpTrunc, OpSqrt:
		v.want(x, 1)
		v.check(x, t.IsFloat(), "needs a float type")
		v.arg(x, 0, t)
	case OpEq, OpNe, OpLt, OpLe, OpGt, OpGe:
		v.want(x, 2)
		v.check(x, isNum(a[0].Type), "needs numeric operands")
		v.arg(x, 1, a[0].Type)
		v.result(x, I32)
	case OpLtU, OpLeU, OpGtU, OpGeU:
		v.want(x, 2)
		v.check(x, a[0].Type.IsInt(), "needs integer operands")
		v.arg(x, 1, a[0].Type)
		v.result(x, I32)
	case OpSelect:
		v.want(x, 3)
		v.arg(x, 0, I32)
		v.check(x, t.Kind != KVoid && t.Kind != KTuple, "cannot select void or tuple values")
		v.arg(x, 1, t)
		v.arg(x, 2, t)
	case OpExtendS, OpExtendU:
		v.want(x, 1)
		v.arg(x, 0, I32)
		v.result(x, I64)
	case OpWrap:
		v.want(x, 1)
		v.arg(x, 0, I64)
		v.result(x, I32)
	case OpI2F:
		v.want(x, 1)
		v.check(x, a[0].Type.IsInt() && t.IsFloat(), "i2f converts int to float")
	case OpF2F:
		v.want(x, 1)
		v.check(x, a[0].Type.IsFloat() && t.IsFloat() && a[0].Type.Kind != t.Kind, "f2f converts between f32 and f64")
	case OpF2I:
		v.want(x, 1)
		v.check(x, a[0].Type.IsFloat() && t.IsInt(), "f2i converts float to int")
	case OpBits:
		v.want(x, 1)
		k := a[0].Type.Kind
		ok := (k == KF32 && t.Kind == KI32) || (k == KI32 && t.Kind == KF32) || (k == KF64 && t.Kind == KI64) || (k == KI64 && t.Kind == KF64)
		v.check(x, ok, "bits reinterprets f32<->i32 or f64<->i64")
	case OpCheckBounds:
		v.want(x, 3)
		v.arg(x, 0, I32)
		v.arg(x, 1, I32)
		v.arg(x, 2, I32)
		v.result(x, Void)
	case OpCheckNull:
		v.want(x, 2)
		v.check(x, a[0].Type.Kind == KRef, "needs a ref operand")
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpCheckDivZero:
		v.want(x, 2)
		v.check(x, a[0].Type.IsInt(), "needs an integer operand")
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpCheckOverflow:
		switch ArithKind(x.AuxInt) {
		case ArithAdd, ArithSub, ArithMul, ArithDivS:
			v.want(x, 3)
			v.check(x, a[0].Type.IsInt(), "needs integer operands")
			v.arg(x, 1, a[0].Type)
			v.arg(x, 2, I32)
		case ArithNeg, ArithAbs:
			v.want(x, 2)
			v.check(x, a[0].Type.IsInt(), "needs an integer operand")
			v.arg(x, 1, I32)
		default:
			v.check(x, false, "unknown arithmetic kind")
		}
		v.result(x, Void)
	case OpCheckF2I:
		v.want(x, 2)
		v.check(x, a[0].Type.IsFloat(), "needs a float operand")
		v.arg(x, 1, I32)
		v.check(x, x.AuxInt == int64(KI32) || x.AuxInt == int64(KI64), "AuxInt must be KI32 or KI64")
		v.result(x, Void)
	case OpCheckNarrow:
		v.want(x, 2)
		v.arg(x, 0, I64)
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpRaise:
		v.want(x, 2)
		v.arg(x, 0, I32)
		v.arg(x, 1, I32)
		v.result(x, Void)
	case OpStmtMark:
		v.want(x, 0)
		v.result(x, Void)
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(m.Stmts)), fmt.Sprintf("stmt id %d out of range", x.AuxInt))
	case OpGlobalGet:
		v.want(x, 0)
		v.check(x, x.Global != nil && v.globals[x.Global], "global is not in the module")
		v.result(x, x.Global.Type)
	case OpGlobalSet:
		v.want(x, 1)
		v.check(x, x.Global != nil && v.globals[x.Global], "global is not in the module")
		v.arg(x, 0, x.Global.Type)
		v.result(x, Void)
	case OpCall:
		v.check(x, x.Func != nil && v.funcs[x.Func], "callee is not in the module")
		v.check(x, len(a) == len(x.Func.Params), "argument count does not match the callee")
		for i := range a {
			v.arg(x, i, x.Func.Params[i])
		}
		v.result(x, resultType(x.Func.Results))
	case OpCallHost:
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(m.Hosts)), "import index out of range")
		h := m.Hosts[x.AuxInt]
		v.check(x, x.Sym == h.FullName(), "Sym does not match the import")
		v.check(x, len(a) == len(h.Params), "argument count does not match the import")
		for i := range a {
			v.arg(x, i, h.Params[i])
		}
		if m.Level == L2 && h.Suspends {
			v.result(x, I32)
			v.check(x, v.f.Resumable, "a suspending import may only be called from a resumable function")
		} else {
			v.result(x, resultType(h.Results))
		}
	case OpExtract:
		v.want(x, 1)
		tt := a[0].Type
		v.check(x, tt.Kind == KTuple, "needs a tuple operand")
		v.check(x, x.AuxInt >= 0 && x.AuxInt < int64(len(tt.Elems)), "element index out of range")
		v.result(x, tt.Elems[x.AuxInt])
	case OpStructNew:
		h := v.heap(x, HStruct, HArray, HFrame)
		v.check(x, len(a) == len(h.Fields), "field count does not match")
		for i := range a {
			v.arg(x, i, h.Fields[i].Type)
		}
		v.result(x, Ref(h))
	case OpStructGet:
		v.want(x, 1)
		h := v.heap(x, HStruct, HArray, HFrame)
		v.arg(x, 0, Ref(h))
		v.result(x, v.field(x, h).Type)
	case OpStructSet:
		v.want(x, 2)
		h := v.heap(x, HStruct, HArray, HFrame)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, v.field(x, h).Type)
		v.result(x, Void)
	case OpDataNew:
		v.want(x, 2)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, I32)
		v.arg(x, 1, elemOf(h))
		v.result(x, Ref(h))
	case OpDataLen:
		v.want(x, 1)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.result(x, I32)
	case OpDataGet:
		v.want(x, 2)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.result(x, elemOf(h))
	case OpDataSet:
		v.want(x, 3)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.arg(x, 2, elemOf(h))
		v.result(x, Void)
	case OpDataCopy:
		v.want(x, 5)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.arg(x, 2, Ref(h))
		v.arg(x, 3, I32)
		v.arg(x, 4, I32)
		v.result(x, Void)
	case OpDataFill:
		v.want(x, 4)
		h := v.heap(x, HData, HString)
		v.arg(x, 0, Ref(h))
		v.arg(x, 1, I32)
		v.arg(x, 2, elemOf(h))
		v.arg(x, 3, I32)
		v.result(x, Void)
	case OpModeCheck:
		v.want(x, 0)
		v.result(x, I32)
		v.check(x, x.AuxInt >= ModeRun && x.AuxInt <= ModeRewinding, "mode out of range")
	case OpModeSet:
		v.want(x, 0)
		v.result(x, Void)
		v.check(x, x.AuxInt >= ModeRun && x.AuxInt <= ModeRewinding, "mode out of range")
	case OpFuelDec:
		v.want(x, 0)
		v.result(x, I32)
		v.check(x, x.AuxInt > 0, "fuel weight must be positive")
	case OpSaveFrame:
		h := v.heap(x, HFrame)
		v.check(x, len(a) == len(h.Fields)-1, "frame.save needs one value per field after state")
		for i := range a {
			v.arg(x, i, h.Fields[i+1].Type)
		}
		v.check(x, x.AuxInt >= 0, "state must be >= 0")
		v.result(x, Void)
	case OpLoadFrame:
		v.want(x, 0)
		v.result(x, Ref(v.heap(x, HFrame)))
	default:
		v.check(x, false, "unknown op")
	}
	if isL2Op(x.Op) {
		v.check(x, m.Level == L2, "L2 op at "+m.Level.String())
		v.check(x, v.f.Resumable, "L2 op needs a resumable function")
	}
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/ir
go vet ./internal/wasbas/ir/
go test ./internal/wasbas/ir/ -count=1
```

Expected: `gofmt` and `go vet` print nothing, then `ok  	aurago/internal/wasbas/ir`.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): ir verifier and dominator tree" -- internal/wasbas/ir/dom.go internal/wasbas/ir/verify.go internal/wasbas/ir/verify_test.go
```

---

### Task B4: host import registry and numfmt

**Files:**
- Create: `internal/wasbas/host/registry.go`
- Test: `internal/wasbas/host/host_test.go`
- Create: `internal/wasbas/numfmt/numfmt.go`
- Test: `internal/wasbas/numfmt/numfmt_test.go`

B8 rewrites `host_test.go` in full, adding the machine tests.

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/host/host_test.go`
```go
package host

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

func TestRegistryTable(t *testing.T) {
	want := []string{"print_str", "print_zone", "cls", "locate", "color", "width", "input_line", "inkey", "sleep", "timer", "slice", "rt_error", "end", "math_sin", "math_cos", "math_tan", "math_atan", "math_exp", "math_log", "math_pow", "fmt_f64", "fmt_f32", "parse_f64", "res_i32", "res_f64", "res_str"}
	if len(Registry) != len(want) {
		t.Fatalf("Registry has %d rows, want %d", len(Registry), len(want))
	}
	for i, imp := range Registry {
		if imp.Module != "wb" || imp.Name != want[i] || imp.Phase != 1 || imp.Doc == "" {
			t.Errorf("row %d = %+v", i+1, imp)
		}
		errc := i == 3 || i == 4 || i == 5
		noret := i == 11 || i == 12
		susp := i == 6 || i == 8 || i == 10
		if imp.ErrCode != errc || imp.NoReturn != noret || imp.Suspends != susp {
			t.Errorf("row %d (%s): flags ErrCode=%v NoReturn=%v Suspends=%v", i+1, imp.Name, imp.ErrCode, imp.NoReturn, imp.Suspends)
		}
		if (i <= 7) != (imp.JSFile == "console.js") || (i > 7 && imp.JSFile != "core.js") {
			t.Errorf("row %d (%s): JSFile %q", i+1, imp.Name, imp.JSFile)
		}
		if (imp.Fetch != "") != (i == 6) {
			t.Errorf("row %d (%s): Fetch %q", i+1, imp.Name, imp.Fetch)
		}
	}
	if Registry[6].Fetch != "res_str" || len(Registry[6].Results) != 1 || Registry[6].Results[0] != VStr {
		t.Error("input_line must return VStr through res_str")
	}
	if len(Registry[19].Params) != 2 || Registry[22].Params[0] != VStr || Registry[21].Params[0] != VF32 {
		t.Error("math_pow/parse_f64/fmt_f32 signatures")
	}
}

func TestLookupAndUse(t *testing.T) {
	imp, ok := Lookup("wb.input_line")
	if !ok || !imp.Suspends {
		t.Fatal("Lookup(wb.input_line)")
	}
	if _, ok := Lookup("wb.nope"); ok {
		t.Fatal("Lookup must reject unknown names")
	}
	m := ir.NewModule("t")
	h := Use(m, "wb.parse_f64")
	if h.Index != 0 || h.Registry != 22 || len(h.Params) != 1 || !h.Params[0].Equal(ir.Ref(m.StrType())) || !h.Results[0].Equal(ir.F64) || h.FullName() != "wb.parse_f64" {
		t.Fatalf("Use(parse_f64) = %+v", h)
	}
	if Use(m, "wb.parse_f64") != h || len(m.Hosts) != 1 {
		t.Fatal("Use must reuse an existing import")
	}
	l := Use(m, "wb.locate")
	if l.Index != 1 || !l.ErrCode || len(l.Params) != 2 || !l.Results[0].Equal(ir.I32) {
		t.Fatalf("Use(locate) = %+v", l)
	}
	in := Use(m, "wb.input_line")
	if !in.Suspends || in.Fetch != "res_str" {
		t.Fatalf("Use(input_line) = %+v", in)
	}
	defer func() {
		if recover() == nil {
			t.Error("Use of an unknown import must panic")
		}
	}()
	Use(m, "wb.nope")
}
```

File: `internal/wasbas/numfmt/numfmt_test.go`
```go
package numfmt

import (
	"math"
	"testing"
)

func TestFormatDouble(t *testing.T) {
	a, b := 0.1, 0.2
	cases := []struct {
		x    float64
		want string
	}{
		{0.1, "0.1"}, {1e-5, "0.00001"}, {1e-6, "1E-6"}, {1e15, "1000000000000000"}, {1e16, "1E+16"},
		{a + b, "0.30000000000000004"}, {2.5, "2.5"}, {math.Copysign(0, -1), "0"}, {0, "0"},
		{123.456, "123.456"}, {-2.5, "-2.5"}, {1e100, "1E+100"}, {5e-324, "5E-324"}, {1.5e-5, "0.000015"},
		{-1e-7, "-1E-7"}, {100, "100"}, {1234567.25, "1234567.25"}, {123456789012345678, "1.2345678901234568E+17"},
		{math.NaN(), "NaN"}, {math.Inf(1), "Inf"}, {math.Inf(-1), "-Inf"},
	}
	for _, c := range cases {
		if got := FormatDouble(c.x); got != c.want {
			t.Errorf("FormatDouble(%v) = %q, want %q", c.x, got, c.want)
		}
	}
}

func TestFormatSingle(t *testing.T) {
	var one float32 = 1
	cases := []struct {
		x    float32
		want string
	}{
		{0.1, "0.1"}, {one / 3, "0.33333334"}, {1e8, "1E+8"}, {16777216, "16777216"}, {float32(math.Pi), "3.1415927"},
		{0.3, "0.3"}, {1e-6, "1E-6"}, {9999999, "9999999"}, {1e7, "10000000"}, {16777218, "16777218"},
		{-2.5, "-2.5"}, {1e-5, "0.00001"}, {1.5, "1.5"}, {100, "100"}, {0, "0"},
		{float32(math.NaN()), "NaN"}, {float32(math.Inf(1)), "Inf"}, {float32(math.Inf(-1)), "-Inf"},
	}
	for _, c := range cases {
		if got := FormatSingle(c.x); got != c.want {
			t.Errorf("FormatSingle(%v) = %q, want %q", c.x, got, c.want)
		}
	}
}

func TestParseVal(t *testing.T) {
	cases := []struct {
		in   string
		want float64
	}{
		{"  12abc", 12}, {"-3.5e2", -350}, {"1e", 1}, {".5", 0.5}, {"&HFF", 255}, {"1_000", 1}, {"- 3", 0}, {"", 0},
		{"&O17", 15}, {"&b101", 5}, {"1e400", math.Inf(1)}, {"1e-400", 0}, {"\x09 7", 7}, {"3.", 3}, {"1d2", 100},
		{"1e+", 1}, {"12e0003", 12000}, {"+4", 4}, {"&H", 0}, {"&HG", 0}, {"abc", 0}, {"-.25", -0.25},
	}
	for _, c := range cases {
		if got := ParseVal(c.in); got != c.want {
			t.Errorf("ParseVal(%q) = %v, want %v", c.in, got, c.want)
		}
	}
	if v := ParseVal("-0"); v != 0 || !math.Signbit(v) {
		t.Errorf("ParseVal(-0) = %v, want -0", v)
	}
	if v := ParseVal("- 3"); math.Signbit(v) {
		t.Error("ParseVal with empty digit runs must return +0")
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/numfmt/ -count=1
```

Expected: FAIL. The build fails with `undefined: Registry` and `undefined: FormatDouble`.

- [ ] **Step 3: Implement the registry**

File: `internal/wasbas/host/registry.go`
```go
// Package host declares the WasBas host imports (Part 0 §4.7) and implements them in Go.
package host

import "aurago/internal/wasbas/ir"

// ValType is a logical host value type.
type ValType uint8

const (
	VI32 ValType = iota + 1
	VI64
	VF32
	VF64
	VStr
)

// Import describes one host import.
type Import struct {
	Module   string
	Name     string
	Params   []ValType
	Results  []ValType
	Suspends bool
	Fetch    string
	ErrCode  bool
	NoReturn bool
	JSFile   string
	Phase    int
	Doc      string
}

// Registry is exactly the Part 0 §4.7 table, in order (index = row number - 1).
var Registry = []Import{
	{Module: "wb", Name: "print_str", Params: []ValType{VStr}, JSFile: "console.js", Phase: 1, Doc: "Screen `print(text)` (§6.5) and append to the stdout stream"},
	{Module: "wb", Name: "print_zone", JSFile: "console.js", Phase: 1, Doc: "Zone advance (§6.5); its spaces or `\"\x5cn\"` also go to the stream"},
	{Module: "wb", Name: "cls", JSFile: "console.js", Phase: 1, Doc: "Clear, cursor 1,1"},
	{Module: "wb", Name: "locate", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "−1 = keep; valid ranges 1..H / 1..W, else return 5 with no change; else 0"},
	{Module: "wb", Name: "color", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "−1 = keep; 0..15 each, else 5"},
	{Module: "wb", Name: "width", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, ErrCode: true, JSFile: "console.js", Phase: 1, Doc: "cols ∈ {40,80}; rows −1 = keep or ∈ {25,43,50}; else 5; resize and clear"},
	{Module: "wb", Name: "input_line", Results: []ValType{VStr}, Suspends: true, Fetch: "res_str", JSFile: "console.js", Phase: 1, Doc: "Request one line. On delivery: echo `line+\"\x5cn\"` via print. No line left: stop `input_exhausted`"},
	{Module: "wb", Name: "inkey", Results: []ValType{VStr}, JSFile: "console.js", Phase: 1, Doc: "Next code unit of the key queue, or \"\""},
	{Module: "wb", Name: "sleep", Params: []ValType{VI32}, Suspends: true, JSFile: "core.js", Phase: 1, Doc: "Virtual clock += max(ms, 0); ms < 0 = \"until key\" (headless: no delay, key not consumed)"},
	{Module: "wb", Name: "timer", Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "Clock ms / 1000"},
	{Module: "wb", Name: "slice", Suspends: true, JSFile: "core.js", Phase: 1, Doc: "Fuel exhausted. Before continuing (status 0) the host refills fuel (`wb_set_fuel`)"},
	{Module: "wb", Name: "rt_error", Params: []ValType{VI32, VI32}, NoReturn: true, JSFile: "core.js", Phase: 1, Doc: "Runtime error; NoReturn"},
	{Module: "wb", Name: "end", Params: []ValType{VI32}, NoReturn: true, JSFile: "core.js", Phase: 1, Doc: "Program end with exit code; NoReturn"},
	{Module: "wb", Name: "math_sin", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Math.sin` / `math.Sin`"},
	{Module: "wb", Name: "math_cos", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "cos"},
	{Module: "wb", Name: "math_tan", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "tan"},
	{Module: "wb", Name: "math_atan", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "atan"},
	{Module: "wb", Name: "math_exp", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "exp"},
	{Module: "wb", Name: "math_log", Params: []ValType{VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "natural log (caller guarantees > 0)"},
	{Module: "wb", Name: "math_pow", Params: []ValType{VF64, VF64}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Math.pow` / `math.Pow`"},
	{Module: "wb", Name: "fmt_f64", Params: []ValType{VF64}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "`Str` text of a Double (§6.6)"},
	{Module: "wb", Name: "fmt_f32", Params: []ValType{VF32}, Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "`Str` text of a Single (§6.6)"},
	{Module: "wb", Name: "parse_f64", Params: []ValType{VStr}, Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "`Val` (§6.6)"},
	{Module: "wb", Name: "res_i32", Results: []ValType{VI32}, JSFile: "core.js", Phase: 1, Doc: "Pending i32 result (unused in P1)"},
	{Module: "wb", Name: "res_f64", Results: []ValType{VF64}, JSFile: "core.js", Phase: 1, Doc: "Pending f64 result (unused in P1)"},
	{Module: "wb", Name: "res_str", Results: []ValType{VStr}, JSFile: "core.js", Phase: 1, Doc: "Pending string result"},
}

// Registry indexes of the imports the Go machine dispatches on.
const (
	IdxPrintStr  = 0
	IdxPrintZone = 1
	IdxCls       = 2
	IdxLocate    = 3
	IdxColor     = 4
	IdxWidth     = 5
	IdxInputLine = 6
	IdxInkey     = 7
	IdxSleep     = 8
	IdxTimer     = 9
	IdxSlice     = 10
	IdxRtError   = 11
	IdxEnd       = 12
	IdxMathSin   = 13
	IdxMathCos   = 14
	IdxMathTan   = 15
	IdxMathAtan  = 16
	IdxMathExp   = 17
	IdxMathLog   = 18
	IdxMathPow   = 19
	IdxFmtF64    = 20
	IdxFmtF32    = 21
	IdxParseF64  = 22
	IdxResI32    = 23
	IdxResF64    = 24
	IdxResStr    = 25
)

var index = func() map[string]int {
	ix := make(map[string]int, len(Registry))
	for i, imp := range Registry {
		ix[imp.Module+"."+imp.Name] = i
	}
	return ix
}()

// Lookup finds an import by its full name ("wb.print_str").
func Lookup(fullName string) (Import, bool) {
	i, ok := index[fullName]
	if !ok {
		return Import{}, false
	}
	return Registry[i], true
}

// IRType maps a logical host type to its IR type in m (VStr = ref $str).
func IRType(m *ir.Module, vt ValType) ir.Type {
	switch vt {
	case VI32:
		return ir.I32
	case VI64:
		return ir.I64
	case VF32:
		return ir.F32
	case VF64:
		return ir.F64
	case VStr:
		return ir.Ref(m.StrType())
	}
	panic("host: unknown value type")
}

func irTypes(m *ir.Module, vts []ValType) []ir.Type {
	if len(vts) == 0 {
		return nil
	}
	out := make([]ir.Type, len(vts))
	for i, vt := range vts {
		out[i] = IRType(m, vt)
	}
	return out
}

// Use returns m's HostImport for fullName, appending it to m.Hosts on first use.
// It panics on an unknown name.
func Use(m *ir.Module, fullName string) *ir.HostImport {
	for _, h := range m.Hosts {
		if h.FullName() == fullName {
			return h
		}
	}
	i, ok := index[fullName]
	if !ok {
		panic("host: unknown import " + fullName)
	}
	imp := Registry[i]
	h := &ir.HostImport{Index: len(m.Hosts), Registry: i, Module: imp.Module, Name: imp.Name, Params: irTypes(m, imp.Params), Results: irTypes(m, imp.Results), Suspends: imp.Suspends, Fetch: imp.Fetch, ErrCode: imp.ErrCode, NoReturn: imp.NoReturn}
	m.Hosts = append(m.Hosts, h)
	return h
}
```

- [ ] **Step 4: Implement numfmt**

File: `internal/wasbas/numfmt/numfmt.go`
```go
// Package numfmt is the Go half of Part 0 §6.6 (core.js is the JS half).
package numfmt

import (
	"math"
	"strconv"
	"strings"
)

func special(x float64) (string, bool) {
	switch {
	case math.IsNaN(x):
		return "NaN", true
	case math.IsInf(x, 1):
		return "Inf", true
	case math.IsInf(x, -1):
		return "-Inf", true
	case x == 0:
		return "0", true
	}
	return "", false
}

// splitE splits strconv 'e' output into significant digits (trailing zeros stripped) and the exponent.
func splitE(s string) (string, int) {
	i := strings.IndexByte(s, 'e')
	e, _ := strconv.Atoi(s[i+1:])
	d := strings.TrimRight(strings.Replace(s[:i], ".", "", 1), "0")
	if d == "" {
		d = "0"
	}
	return d, e
}

// present applies step 4 and 5 of §6.6.
func present(neg bool, d string, e int, maxFixed int) string {
	n := len(d)
	var s string
	if e >= -5 && e <= maxFixed {
		switch {
		case e >= n-1:
			s = d + strings.Repeat("0", e-n+1)
		case e >= 0:
			s = d[:e+1] + "." + d[e+1:]
		default:
			s = "0." + strings.Repeat("0", -e-1) + d
		}
	} else {
		s = d[:1]
		if n > 1 {
			s += "." + d[1:]
		}
		if e < 0 {
			s += "E-" + strconv.Itoa(-e)
		} else {
			s += "E+" + strconv.Itoa(e)
		}
	}
	if neg {
		return "-" + s
	}
	return s
}

// FormatDouble returns the Str text of a Double.
func FormatDouble(x float64) string {
	if s, ok := special(x); ok {
		return s
	}
	d, e := splitE(strconv.FormatFloat(math.Abs(x), 'e', -1, 64))
	return present(x < 0, d, e, 15)
}

// roundDigits rounds the exact digit string all (exponent exp) to p significant
// digits, half away from zero, like JS toPrecision.
func roundDigits(all string, exp int, p int) (string, int) {
	d := []byte(all)
	for len(d) < p+1 {
		d = append(d, '0')
	}
	keep := append([]byte(nil), d[:p]...)
	if d[p] >= '5' {
		i := p - 1
		for i >= 0 {
			if keep[i] == '9' {
				keep[i] = '0'
				i--
				continue
			}
			keep[i]++
			break
		}
		if i < 0 {
			return "1" + strings.Repeat("0", p-1), exp + 1
		}
	}
	return string(keep), exp
}

// FormatSingle returns the Str text of a Single, using the toPrecision loop of §6.6.
func FormatSingle(x float32) string {
	f := float64(x)
	if s, ok := special(f); ok {
		return s
	}
	a := math.Abs(f)
	all, exp := splitE(strconv.FormatFloat(a, 'e', 120, 64))
	for p := 1; p <= 9; p++ {
		d, e := roundDigits(all, exp, p)
		text := d[:1]
		if len(d) > 1 {
			text += "." + d[1:]
		}
		text += "e" + strconv.Itoa(e)
		v, _ := strconv.ParseFloat(text, 64)
		if float32(v) == float32(a) {
			d = strings.TrimRight(d, "0")
			if d == "" {
				d = "0"
			}
			return present(x < 0, d, e, 7)
		}
	}
	d, e := splitE(strconv.FormatFloat(a, 'e', -1, 32))
	return present(x < 0, d, e, 7)
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

func digitVal(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'a' && c <= 'f':
		return int(c-'a') + 10
	case c >= 'A' && c <= 'F':
		return int(c-'A') + 10
	}
	return -1
}

// ParseVal implements Val (§6.6).
func ParseVal(s string) float64 {
	i := 0
	for i < len(s) && (s[i] == ' ' || s[i] == 0x09) {
		i++
	}
	if i+1 < len(s) && s[i] == '&' {
		base := 0
		switch s[i+1] {
		case 'H', 'h':
			base = 16
		case 'O', 'o':
			base = 8
		case 'B', 'b':
			base = 2
		}
		if base != 0 {
			v := 0.0
			for j := i + 2; j < len(s); j++ {
				d := digitVal(s[j])
				if d < 0 || d >= base {
					break
				}
				v = float64(v*float64(base)) + float64(d)
			}
			return v
		}
	}
	neg := false
	if i < len(s) && (s[i] == '+' || s[i] == '-') {
		neg = s[i] == '-'
		i++
	}
	start := i
	for i < len(s) && isDigit(s[i]) {
		i++
	}
	intPart := s[start:i]
	frac := ""
	if i < len(s) && s[i] == '.' {
		i++
		fs := i
		for i < len(s) && isDigit(s[i]) {
			i++
		}
		frac = s[fs:i]
	}
	if intPart == "" && frac == "" {
		return 0
	}
	expNeg := false
	expDigits := ""
	if i < len(s) && strings.IndexByte("eEdD", s[i]) >= 0 {
		j := i + 1
		en := false
		if j < len(s) && (s[j] == '+' || s[j] == '-') {
			en = s[j] == '-'
			j++
		}
		ds := j
		for j < len(s) && isDigit(s[j]) {
			j++
		}
		if j > ds {
			expNeg = en
			expDigits = s[ds:j]
		}
	}
	expDigits = strings.TrimLeft(expDigits, "0")
	if expDigits == "" {
		expDigits = "0"
	}
	if len(expDigits) > 6 {
		expDigits = "999999"
	}
	if intPart == "" {
		intPart = "0"
	}
	if frac == "" {
		frac = "0"
	}
	var b strings.Builder
	if neg {
		b.WriteByte('-')
	}
	b.WriteString(intPart)
	b.WriteByte('.')
	b.WriteString(frac)
	b.WriteByte('e')
	if expNeg {
		b.WriteByte('-')
	}
	b.WriteString(expDigits)
	v, _ := strconv.ParseFloat(b.String(), 64)
	return v
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/host internal/wasbas/numfmt
go vet ./internal/wasbas/host/ ./internal/wasbas/numfmt/
go test ./internal/wasbas/host/ ./internal/wasbas/numfmt/ -count=1
```

Expected: no gofmt/vet output, then `ok` for both packages.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): host import registry and number formatting" -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/numfmt/numfmt.go internal/wasbas/numfmt/numfmt_test.go
```

---

### Task B5: rtlib infrastructure, string functions and integer conversions

**Files:**
- Create: `internal/wasbas/rtlib/rtlib.go`
- Create: `internal/wasbas/rtlib/strings.go`
- Create: `internal/wasbas/rtlib/strconv.go`
- Test: `internal/wasbas/rtlib/rtlib_test.go`

Every rtlib function is registered with a signature string. Letters: `i` i32, `l` i64, `f` f32, `d` f64, `s` ref $str; `>` separates params from results. A small builder (`fn`) adds structured `ifElse`, `while`, `loop` and `raiseIf` on top of `ir`. Functions whose frozen signature has no `stmt` parameter raise with stmt −1 (string length > 16,777,216 → error 7). The internal helper `rt_str_instr_at(start, s, find)` is the search core shared by InStr and Replace.

The tests in this task check structure: the IR verifies, the frozen signatures match, and rtlib contains no `stmt` op. B8 adds behaviour tests that run the functions in the interpreter.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/rtlib/rtlib_test.go`
```go
package rtlib

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

var frozen = [][2]string{
	{"rt_str_concat", "ss>s"}, {"rt_str_eq", "ss>i"}, {"rt_str_cmp", "ss>i"}, {"rt_str_mid2", "sii>s"},
	{"rt_str_mid3", "siii>s"}, {"rt_str_left", "sii>s"}, {"rt_str_right", "sii>s"}, {"rt_str_instr2", "ss>i"},
	{"rt_str_instr3", "issi>i"}, {"rt_str_ucase", "s>s"}, {"rt_str_lcase", "s>s"}, {"rt_str_trim", "s>s"},
	{"rt_str_ltrim", "s>s"}, {"rt_str_rtrim", "s>s"}, {"rt_str_chr", "ii>s"}, {"rt_str_asc", "si>i"},
	{"rt_str_string_n", "iii>s"}, {"rt_str_string_s", "isi>s"}, {"rt_str_space", "ii>s"}, {"rt_str_replace", "sss>s"},
	{"rt_str_i32", "i>s"}, {"rt_str_i64", "l>s"}, {"rt_str_bool", "i>s"}, {"rt_str_print_num", "s>s"},
	{"rt_input_field", "si>s"}, {"rt_rnd", ">d"}, {"rt_rnd_arg", "d>d"}, {"rt_rnd_seed", "d>"},
	{"rt_randomize_timer", ">"}, {"rt_pow", "dd>d"}, {"rt_sqr", "di>d"}, {"rt_log", "di>d"},
	{"rt_read_num", "i>d"}, {"rt_read_str", "i>s"}, {"rt_restore", "i>"},
}

func moduleWith(names ...string) *ir.Module {
	m := ir.NewModule("rt")
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	for _, n := range names {
		Require(m, n)
	}
	return m
}

func sameTypes(a, b []ir.Type) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}

func TestEveryFunctionVerifies(t *testing.T) {
	for _, name := range Names() {
		m := moduleWith(name)
		if err := ir.Verify(m); err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		f := m.FuncByName("$" + name)
		if f == nil || f.Kind != ir.FuncRtlib {
			t.Errorf("%s: function missing or wrong kind", name)
		}
		for _, fn := range m.Funcs {
			for _, b := range fn.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpStmtMark {
						t.Errorf("%s: %s contains a stmt op (P0-30)", name, fn.Name)
					}
				}
			}
		}
	}
}

func TestFrozenSignatures(t *testing.T) {
	registered := map[string]bool{}
	for _, n := range Names() {
		registered[n] = true
	}
	for _, e := range frozen {
		name, sig := e[0], e[1]
		if !registered[name] {
			t.Logf("%s: not registered yet (Task B6)", name)
			continue
		}
		m := moduleWith(name)
		f := m.FuncByName("$" + name)
		wp, wr := parseSig(m, sig)
		if !sameTypes(f.Params, wp) || !sameTypes(f.Results, wr) {
			t.Errorf("%s: signature (%v) -> (%v), want %s", name, f.Params, f.Results, sig)
		}
	}
}

func TestRequireIdempotentAndUnknown(t *testing.T) {
	m := moduleWith()
	a := Require(m, "rt_str_replace")
	if Require(m, "rt_str_replace") != a {
		t.Fatal("Require must return the existing function")
	}
	n := 0
	for _, f := range m.Funcs {
		if f.Name == "$rt_str_instr_at" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("dependency $rt_str_instr_at added %d times", n)
	}
	defer func() {
		if recover() == nil {
			t.Error("Require of an unknown name must panic")
		}
	}()
	Require(m, "rt_nope")
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/rtlib/ -count=1
```

Expected: FAIL. The build fails with `undefined: Require`.

- [ ] **Step 3: Implement the infrastructure**

File: `internal/wasbas/rtlib/rtlib.go`
```go
// Package rtlib builds the WasBas runtime library as IR functions, so the
// interpreter and the wasm backend execute identical code (Part 0 D2).
package rtlib

import (
	"sort"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// MaxLen is the longest string and the largest array element count (P0-26).
const MaxLen = 16777216

type spec struct {
	sig   string
	build func(g *fn)
}

var specs = map[string]spec{}

func register(name, sig string, build func(g *fn)) {
	if _, dup := specs[name]; dup {
		panic("rtlib: duplicate " + name)
	}
	specs[name] = spec{sig: sig, build: build}
}

// Require returns the IR function "$"+name, adding it (and its dependencies,
// globals and imports) to m on first use. It panics on an unknown name.
func Require(m *ir.Module, name string) *ir.Func {
	if f := m.FuncByName("$" + name); f != nil {
		return f
	}
	sp, ok := specs[name]
	if !ok {
		panic("rtlib: unknown function " + name)
	}
	params, results := parseSig(m, sp.sig)
	f := m.NewFunc("$"+name, ir.FuncRtlib, params, results)
	sp.build(&fn{m: m, f: f, b: f.Entry()})
	return f
}

// Names lists every rtlib function name, sorted.
func Names() []string {
	out := make([]string, 0, len(specs))
	for n := range specs {
		out = append(out, n)
	}
	sort.Strings(out)
	return out
}

func parseSig(m *ir.Module, sig string) ([]ir.Type, []ir.Type) {
	var params, results []ir.Type
	out := &params
	for _, c := range sig {
		if c == '>' {
			out = &results
			continue
		}
		*out = append(*out, sigType(m, c))
	}
	return params, results
}

func sigType(m *ir.Module, c rune) ir.Type {
	switch c {
	case 'i':
		return ir.I32
	case 'l':
		return ir.I64
	case 'f':
		return ir.F32
	case 'd':
		return ir.F64
	case 's':
		return ir.Ref(m.StrType())
	}
	panic("rtlib: bad signature letter " + string(c))
}

func resultType(rs []ir.Type) ir.Type {
	switch len(rs) {
	case 0:
		return ir.Void
	case 1:
		return rs[0]
	}
	return ir.Tuple(rs...)
}

// global finds a module global by name or adds it.
func global(m *ir.Module, name string, t ir.Type) *ir.Global {
	for _, g := range m.Globals {
		if g.Name == name {
			return g
		}
	}
	return m.AddGlobal(name, t)
}

func u64(x uint64) int64 { return int64(x) }

type vals = []*ir.Value

// fn is a small structured builder over one IR function.
type fn struct {
	m *ir.Module
	f *ir.Func
	b *ir.Block
}

func (g *fn) p(i int) *ir.Value { return g.f.Entry().Params[i] }

func (g *fn) strT() ir.Type { return ir.Ref(g.m.StrType()) }

func (g *fn) v(op ir.Op, t ir.Type, args ...*ir.Value) *ir.Value { return g.b.NewValue(op, t, args...) }

func (g *fn) i32(n int64) *ir.Value {
	x := g.v(ir.OpConstI32, ir.I32)
	x.AuxInt = int64(int32(n))
	return x
}

func (g *fn) i64(n int64) *ir.Value {
	x := g.v(ir.OpConstI64, ir.I64)
	x.AuxInt = n
	return x
}

func (g *fn) f64(f float64) *ir.Value {
	x := g.v(ir.OpConstF64, ir.F64)
	x.AuxF = f
	return x
}

func (g *fn) bin(op ir.Op, a, b *ir.Value) *ir.Value { return g.v(op, a.Type, a, b) }

func (g *fn) cmp(op ir.Op, a, b *ir.Value) *ir.Value { return g.v(op, ir.I32, a, b) }

func (g *fn) add(a, b *ir.Value) *ir.Value { return g.bin(ir.OpAdd, a, b) }

func (g *fn) sub(a, b *ir.Value) *ir.Value { return g.bin(ir.OpSub, a, b) }

func (g *fn) mul(a, b *ir.Value) *ir.Value { return g.bin(ir.OpMul, a, b) }

func (g *fn) ext(x *ir.Value) *ir.Value { return g.v(ir.OpExtendS, ir.I64, x) }

func (g *fn) wrap(x *ir.Value) *ir.Value { return g.v(ir.OpWrap, ir.I32, x) }

func (g *fn) sel(c, a, b *ir.Value) *ir.Value { return g.v(ir.OpSelect, a.Type, c, a, b) }

func (g *fn) min(a, b *ir.Value) *ir.Value { return g.sel(g.cmp(ir.OpLt, a, b), a, b) }

func (g *fn) max(a, b *ir.Value) *ir.Value { return g.sel(g.cmp(ir.OpGt, a, b), a, b) }

// sign returns -1, 0 or 1 comparing the i32 values a and b.
func (g *fn) sign(a, b *ir.Value) *ir.Value {
	return g.sel(g.cmp(ir.OpLt, a, b), g.i32(-1), g.sel(g.cmp(ir.OpGt, a, b), g.i32(1), g.i32(0)))
}

func (g *fn) heapOp(op ir.Op, t ir.Type, h *ir.HeapType, args ...*ir.Value) *ir.Value {
	x := g.v(op, t, args...)
	x.Heap = h
	return x
}

func (g *fn) slen(s *ir.Value) *ir.Value {
	return g.heapOp(ir.OpDataLen, ir.I32, g.m.StrType(), s)
}

func (g *fn) sget(s, i *ir.Value) *ir.Value {
	return g.heapOp(ir.OpDataGet, ir.I32, g.m.StrType(), s, i)
}

func (g *fn) sset(s, i, u *ir.Value) {
	g.heapOp(ir.OpDataSet, ir.Void, g.m.StrType(), s, i, u)
}

func (g *fn) snew(n, unit *ir.Value) *ir.Value {
	return g.heapOp(ir.OpDataNew, g.strT(), g.m.StrType(), n, unit)
}

func (g *fn) scopy(dst, di, src, si, n *ir.Value) {
	g.heapOp(ir.OpDataCopy, ir.Void, g.m.StrType(), dst, di, src, si, n)
}

// substr copies n units of s starting at the 0-based offset off (both in range).
func (g *fn) substr(s, off, n *ir.Value) *ir.Value {
	r := g.snew(n, g.i32(0))
	g.scopy(r, g.i32(0), s, off, n)
	return r
}

func (g *fn) cstr(text string) *ir.Value {
	x := g.v(ir.OpConstStr, g.strT())
	x.AuxInt = int64(g.m.AddString(utf16.Encode([]rune(text))))
	return x
}

func (g *fn) call(name string, args ...*ir.Value) *ir.Value {
	callee := Require(g.m, name)
	x := g.v(ir.OpCall, resultType(callee.Results), args...)
	x.Func = callee
	return x
}

func (g *fn) host(name string, args ...*ir.Value) *ir.Value {
	h := host.Use(g.m, "wb."+name)
	x := g.v(ir.OpCallHost, resultType(h.Results), args...)
	x.AuxInt = int64(h.Index)
	x.Sym = h.FullName()
	return x
}

func (g *fn) gget(gl *ir.Global) *ir.Value {
	x := g.v(ir.OpGlobalGet, gl.Type)
	x.Global = gl
	return x
}

func (g *fn) gset(gl *ir.Global, val *ir.Value) {
	x := g.v(ir.OpGlobalSet, ir.Void, val)
	x.Global = gl
}

func (g *fn) ret(vs ...*ir.Value) { g.b.SetReturn(vs...) }

// raise ends the current block with "raise num, stmt; unreachable".
func (g *fn) raise(num int64, stmt *ir.Value) {
	g.v(ir.OpRaise, ir.Void, g.i32(num), stmt)
	g.b.SetUnreachable()
}

// raiseIf raises num when cond != 0 and continues in a new block otherwise.
func (g *fn) raiseIf(cond *ir.Value, num int64, stmt *ir.Value) {
	bad := g.f.NewBlock()
	cont := g.f.NewBlock()
	g.b.SetIf(cond, ir.Edge{To: bad}, ir.Edge{To: cont})
	g.b = bad
	g.raise(num, stmt)
	g.b = cont
}

// ifElse builds a two-way branch whose arms yield values of the given types.
func (g *fn) ifElse(cond *ir.Value, types []ir.Type, then, els func() vals) vals {
	tb, eb, join := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	res := make(vals, len(types))
	for i, t := range types {
		res[i] = join.AddParam(t)
	}
	g.b.SetIf(cond, ir.Edge{To: tb}, ir.Edge{To: eb})
	g.b = tb
	tv := then()
	g.b.SetJump(join, tv...)
	g.b = eb
	ev := els()
	g.b.SetJump(join, ev...)
	g.b = join
	return res
}

// while carries vars through a loop header; body runs while cond(vars) != 0
// and returns the next vars. It returns the vars at loop exit.
func (g *fn) while(vars vals, cond func(v vals) *ir.Value, body func(v vals) vals) vals {
	head, bodyB, exit := g.f.NewBlock(), g.f.NewBlock(), g.f.NewBlock()
	hv := make(vals, len(vars))
	ev := make(vals, len(vars))
	for i, x := range vars {
		hv[i] = head.AddParam(x.Type)
		ev[i] = exit.AddParam(x.Type)
	}
	g.b.SetJump(head, vars...)
	g.b = head
	c := cond(hv)
	g.b.SetIf(c, ir.Edge{To: bodyB}, ir.Edge{To: exit, Args: hv})
	g.b = bodyB
	nv := body(hv)
	g.b.SetJump(head, nv...)
	g.b = exit
	return ev
}

// loop runs body for i in [from, to).
func (g *fn) loop(from, to *ir.Value, body func(i *ir.Value)) {
	g.while(vals{from}, func(v vals) *ir.Value { return g.cmp(ir.OpLt, v[0], to) }, func(v vals) vals {
		body(v[0])
		return vals{g.add(v[0], g.i32(1))}
	})
}

// scanFwd returns the first index in [from, to) where scanning stops, or to.
// skip=true advances over units equal to u; skip=false advances until a unit equals u.
func (g *fn) scanFwd(s, from, to *ir.Value, u int64, skip bool) *ir.Value {
	zero := g.i32(0)
	vs := g.while(vals{from, zero},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], to), g.cmp(ir.OpEq, v[1], zero))
		},
		func(v vals) vals {
			adv := g.cmp(ir.OpEq, g.sget(s, v[0]), g.i32(u))
			if !skip {
				adv = g.cmp(ir.OpEq, adv, zero)
			}
			return vals{g.sel(adv, g.add(v[0], g.i32(1)), v[0]), g.cmp(ir.OpEq, adv, zero)}
		})
	return vs[0]
}

// scanBack returns e in [lo, to] such that e == lo or s[e-1] != u, scanning down from to.
func (g *fn) scanBack(s, lo, to *ir.Value, u int64) *ir.Value {
	zero, one := g.i32(0), g.i32(1)
	vs := g.while(vals{to, zero},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpGt, v[0], lo), g.cmp(ir.OpEq, v[1], zero))
		},
		func(v vals) vals {
			hit := g.cmp(ir.OpEq, g.sget(s, g.sub(v[0], one)), g.i32(u))
			return vals{g.sel(hit, g.sub(v[0], one), v[0]), g.cmp(ir.OpEq, hit, zero)}
		})
	return vs[0]
}
```

- [ ] **Step 4: Implement the string functions**

File: `internal/wasbas/rtlib/strings.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_str_concat", "ss>s", buildConcat)
	register("rt_str_eq", "ss>i", buildEq)
	register("rt_str_cmp", "ss>i", buildCmp)
	register("rt_str_mid2", "sii>s", buildMid2)
	register("rt_str_mid3", "siii>s", buildMid3)
	register("rt_str_left", "sii>s", buildLeft)
	register("rt_str_right", "sii>s", buildRight)
	register("rt_str_instr_at", "iss>i", buildInstrAt)
	register("rt_str_instr2", "ss>i", buildInstr2)
	register("rt_str_instr3", "issi>i", buildInstr3)
	register("rt_str_ucase", "s>s", func(g *fn) { buildCase(g, 'a', 'z', 0xE0, 0xFE, 0xF7, -32) })
	register("rt_str_lcase", "s>s", func(g *fn) { buildCase(g, 'A', 'Z', 0xC0, 0xDE, 0xD7, 32) })
	register("rt_str_trim", "s>s", func(g *fn) { buildTrim(g, true, true) })
	register("rt_str_ltrim", "s>s", func(g *fn) { buildTrim(g, true, false) })
	register("rt_str_rtrim", "s>s", func(g *fn) { buildTrim(g, false, true) })
	register("rt_str_chr", "ii>s", buildChr)
	register("rt_str_asc", "si>i", buildAsc)
	register("rt_str_string_n", "iii>s", buildStringN)
	register("rt_str_string_s", "isi>s", buildStringS)
	register("rt_str_space", "ii>s", buildSpace)
	register("rt_str_replace", "sss>s", buildReplace)
}

func buildConcat(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	n := g.add(la, lb)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, g.i32(-1))
	r := g.snew(n, g.i32(0))
	g.scopy(r, g.i32(0), a, g.i32(0), la)
	g.scopy(r, la, b, g.i32(0), lb)
	g.ret(r)
}

func buildEq(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	sameLen := func() vals {
		vs := g.while(vals{g.i32(0), g.i32(1)},
			func(v vals) *ir.Value { return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], la), v[1]) },
			func(v vals) vals {
				e := g.cmp(ir.OpEq, g.sget(a, v[0]), g.sget(b, v[0]))
				return vals{g.add(v[0], g.i32(1)), e}
			})
		return vals{vs[1]}
	}
	r := g.ifElse(g.cmp(ir.OpNe, la, lb), []ir.Type{ir.I32}, func() vals { return vals{g.i32(0)} }, sameLen)
	g.ret(r[0])
}

func buildCmp(g *fn) {
	a, b := g.p(0), g.p(1)
	la, lb := g.slen(a), g.slen(b)
	n := g.min(la, lb)
	zero := g.i32(0)
	vs := g.while(vals{zero, zero},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], n), g.cmp(ir.OpEq, v[1], zero))
		},
		func(v vals) vals {
			d := g.sign(g.sget(a, v[0]), g.sget(b, v[0]))
			return vals{g.add(v[0], g.i32(1)), d}
		})
	byLen := g.sign(la, lb)
	g.ret(g.sel(g.cmp(ir.OpNe, vs[1], zero), vs[1], byLen))
}

// slice returns the substring of s that starts at the 1-based position start
// (>= 1) and has at most n units; l is len(s). Out-of-range parts give "".
func (g *fn) slice(s, start, n, l *ir.Value) *ir.Value {
	avail := g.add(g.sub(l, start), g.i32(1))
	cnt := g.max(g.min(n, avail), g.i32(0))
	off := g.sel(g.cmp(ir.OpEq, cnt, g.i32(0)), g.i32(0), g.sub(start, g.i32(1)))
	return g.substr(s, off, cnt)
}

func buildMid2(g *fn) {
	s, start, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	l := g.slen(s)
	g.ret(g.slice(s, start, l, l))
}

func buildMid3(g *fn) {
	s, start, n, stmt := g.p(0), g.p(1), g.p(2), g.p(3)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.ret(g.slice(s, start, n, g.slen(s)))
}

func buildLeft(g *fn) {
	s, n, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	cnt := g.min(n, g.slen(s))
	g.ret(g.substr(s, g.i32(0), cnt))
}

func buildRight(g *fn) {
	s, n, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	l := g.slen(s)
	cnt := g.min(n, l)
	g.ret(g.substr(s, g.sub(l, cnt), cnt))
}

// buildInstrAt: (start >= 1, s, find) -> 1-based position or 0.
// start > len(s) gives 0; an empty find gives start.
func buildInstrAt(g *fn) {
	start, s, find := g.p(0), g.p(1), g.p(2)
	ls, lf := g.slen(s), g.slen(find)
	zero, one := g.i32(0), g.i32(1)
	search := func() vals {
		last := g.sub(ls, lf)
		vs := g.while(vals{g.sub(start, one), zero},
			func(v vals) *ir.Value {
				return g.bin(ir.OpAnd, g.cmp(ir.OpEq, v[1], zero), g.cmp(ir.OpLe, v[0], last))
			},
			func(v vals) vals {
				i := v[0]
				m := g.while(vals{zero, one},
					func(w vals) *ir.Value { return g.bin(ir.OpAnd, w[1], g.cmp(ir.OpLt, w[0], lf)) },
					func(w vals) vals {
						e := g.cmp(ir.OpEq, g.sget(s, g.add(i, w[0])), g.sget(find, w[0]))
						return vals{g.add(w[0], one), e}
					})
				return vals{g.sel(m[1], i, g.add(i, one)), m[1]}
			})
		return vals{g.sel(vs[1], g.add(vs[0], one), zero)}
	}
	inRange := func() vals {
		return g.ifElse(g.cmp(ir.OpEq, lf, zero), []ir.Type{ir.I32}, func() vals { return vals{start} }, search)
	}
	r := g.ifElse(g.cmp(ir.OpGt, start, ls), []ir.Type{ir.I32}, func() vals { return vals{zero} }, inRange)
	g.ret(r[0])
}

func buildInstr2(g *fn) {
	g.ret(g.call("rt_str_instr_at", g.i32(1), g.p(0), g.p(1)))
}

func buildInstr3(g *fn) {
	start, s, find, stmt := g.p(0), g.p(1), g.p(2), g.p(3)
	g.raiseIf(g.cmp(ir.OpLt, start, g.i32(1)), 5, stmt)
	g.ret(g.call("rt_str_instr_at", start, s, find))
}

// buildCase maps [lo1, hi1] and [lo2, hi2] without excl by adding delta (P0-12).
func buildCase(g *fn, lo1, hi1, lo2, hi2, excl, delta int64) {
	s := g.p(0)
	l := g.slen(s)
	r := g.snew(l, g.i32(0))
	g.loop(g.i32(0), l, func(i *ir.Value) {
		u := g.sget(s, i)
		in1 := g.bin(ir.OpAnd, g.cmp(ir.OpGe, u, g.i32(lo1)), g.cmp(ir.OpLe, u, g.i32(hi1)))
		in2 := g.bin(ir.OpAnd, g.bin(ir.OpAnd, g.cmp(ir.OpGe, u, g.i32(lo2)), g.cmp(ir.OpLe, u, g.i32(hi2))), g.cmp(ir.OpNe, u, g.i32(excl)))
		g.sset(r, i, g.sel(g.bin(ir.OpOr, in1, in2), g.add(u, g.i32(delta)), u))
	})
	g.ret(r)
}

func buildTrim(g *fn, left, right bool) {
	s := g.p(0)
	l := g.slen(s)
	a := g.i32(0)
	if left {
		a = g.scanFwd(s, a, l, 32, true)
	}
	e := l
	if right {
		e = g.scanBack(s, a, l, 32)
	}
	g.ret(g.substr(s, a, g.sub(e, a)))
}

func buildChr(g *fn) {
	code, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpGtU, code, g.i32(65535)), 5, stmt)
	g.ret(g.snew(g.i32(1), code))
}

func buildAsc(g *fn) {
	s, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.slen(s), g.i32(0)), 5, stmt)
	g.ret(g.sget(s, g.i32(0)))
}

func buildStringN(g *fn) {
	n, code, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGtU, code, g.i32(65535)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, stmt)
	g.ret(g.snew(n, code))
}

func buildStringS(g *fn) {
	n, s, stmt := g.p(0), g.p(1), g.p(2)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpEq, g.slen(s), g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, stmt)
	g.ret(g.snew(n, g.sget(s, g.i32(0))))
}

func buildSpace(g *fn) {
	n, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, stmt)
	g.ret(g.snew(n, g.i32(32)))
}

// buildReplace: case-sensitive, non-overlapping, left to right; empty find returns s (P0-13).
func buildReplace(g *fn) {
	s, find, repl := g.p(0), g.p(1), g.p(2)
	ls, lf, lr := g.slen(s), g.slen(find), g.slen(repl)
	zero, one := g.i32(0), g.i32(1)
	build := func() vals {
		cnt := g.while(vals{one, zero, zero},
			func(v vals) *ir.Value { return g.cmp(ir.OpEq, v[2], zero) },
			func(v vals) vals {
				p := g.call("rt_str_instr_at", v[0], s, find)
				found := g.cmp(ir.OpNe, p, zero)
				return vals{g.sel(found, g.add(p, lf), v[0]), g.add(v[1], found), g.cmp(ir.OpEq, found, zero)}
			})[1]
		total := g.add(g.ext(ls), g.mul(g.ext(cnt), g.ext(g.sub(lr, lf))))
		g.raiseIf(g.cmp(ir.OpGt, total, g.i64(MaxLen)), 7, g.i32(-1))
		out := g.snew(g.wrap(total), zero)
		g.while(vals{one, zero, zero},
			func(v vals) *ir.Value { return g.cmp(ir.OpEq, v[2], zero) },
			func(v vals) vals {
				start, at := v[0], v[1]
				p := g.call("rt_str_instr_at", start, s, find)
				hit := func() vals {
					n := g.sub(p, start)
					g.scopy(out, at, s, g.sub(start, one), n)
					at2 := g.add(at, n)
					g.scopy(out, at2, repl, zero, lr)
					return vals{g.add(p, lf), g.add(at2, lr), zero}
				}
				rest := func() vals {
					n := g.add(g.sub(ls, start), one)
					g.scopy(out, at, s, g.sub(start, one), n)
					return vals{start, g.add(at, n), one}
				}
				return g.ifElse(g.cmp(ir.OpNe, p, zero), []ir.Type{ir.I32, ir.I32, ir.I32}, hit, rest)
			})
		return vals{out}
	}
	r := g.ifElse(g.cmp(ir.OpEq, lf, zero), []ir.Type{g.strT()}, func() vals { return vals{s} }, build)
	g.ret(r[0])
}
```

- [ ] **Step 5: Implement the integer and Boolean conversions**

File: `internal/wasbas/rtlib/strconv.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_str_i32", "i>s", func(g *fn) { g.ret(g.call("rt_str_i64", g.ext(g.p(0)))) })
	register("rt_str_i64", "l>s", buildStrI64)
	register("rt_str_bool", "i>s", buildStrBool)
	register("rt_str_print_num", "s>s", buildPrintNum)
}

// buildStrI64 works on the non-positive magnitude so Long's minimum needs no special case.
func buildStrI64(g *fn) {
	x := g.p(0)
	zero64, ten := g.i64(0), g.i64(10)
	neg := g.cmp(ir.OpLt, x, zero64)
	n := g.sel(neg, x, g.v(ir.OpNeg, ir.I64, x))
	cnt := g.while(vals{g.bin(ir.OpDivS, n, ten), g.i32(1)},
		func(v vals) *ir.Value { return g.cmp(ir.OpNe, v[0], zero64) },
		func(v vals) vals { return vals{g.bin(ir.OpDivS, v[0], ten), g.add(v[1], g.i32(1))} })[1]
	l := g.add(cnt, neg)
	r := g.snew(l, g.i32(45))
	g.while(vals{n, g.sub(l, g.i32(1)), g.i32(0)},
		func(v vals) *ir.Value { return g.cmp(ir.OpLt, v[2], cnt) },
		func(v vals) vals {
			d := g.wrap(g.v(ir.OpNeg, ir.I64, g.bin(ir.OpRemS, v[0], ten)))
			g.sset(r, v[1], g.add(d, g.i32(48)))
			return vals{g.bin(ir.OpDivS, v[0], ten), g.sub(v[1], g.i32(1)), g.add(v[2], g.i32(1))}
		})
	g.ret(r)
}

func buildStrBool(g *fn) {
	g.ret(g.sel(g.cmp(ir.OpNe, g.p(0), g.i32(0)), g.cstr("True"), g.cstr("False")))
}

// buildPrintNum: " " + s unless s starts with "-".
func buildPrintNum(g *fn) {
	s := g.p(0)
	l := g.slen(s)
	first := g.ifElse(g.cmp(ir.OpGt, l, g.i32(0)), []ir.Type{ir.I32},
		func() vals { return vals{g.sget(s, g.i32(0))} },
		func() vals { return vals{g.i32(0)} })[0]
	r := g.ifElse(g.cmp(ir.OpEq, first, g.i32(45)), []ir.Type{g.strT()},
		func() vals { return vals{s} },
		func() vals { return vals{g.call("rt_str_concat", g.cstr(" "), s)} })
	g.ret(r[0])
}
```

- [ ] **Step 6: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/rtlib
go vet ./internal/wasbas/rtlib/
go test ./internal/wasbas/rtlib/ -count=1
```

Expected: no gofmt/vet output, then `ok  	aurago/internal/wasbas/rtlib`. Under `-v`, `TestFrozenSignatures` logs the B6 names as not registered yet.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): rtlib builder, string functions and integer formatting" -- internal/wasbas/rtlib/rtlib.go internal/wasbas/rtlib/strings.go internal/wasbas/rtlib/strconv.go internal/wasbas/rtlib/rtlib_test.go
```

---

### Task B6: rtlib RNG, math, DATA, input fields, array helpers

**Files:**
- Create: `internal/wasbas/rtlib/numbers.go`
- Create: `internal/wasbas/rtlib/rng.go`
- Create: `internal/wasbas/rtlib/data.go`
- Create: `internal/wasbas/rtlib/input.go`
- Create: `internal/wasbas/rtlib/arrays.go`
- Modify (full rewrite): `internal/wasbas/rtlib/rtlib_test.go`

Internal names added here: `rt_rng_next` (xoshiro128** step), `rt_arr_dim(lb, ub, stmt) → len` (raises 9 if `ub < lb − 1`, 7 if the length is above 16,777,216) and `rt_arr_mul(count, len, stmt) → product` (raises 7 above 16,777,216).

DATA globals:
- `$rt_data_kind`: `ref $data_i32`, 0 = number, 1 = string.
- `$rt_data_num`: `ref $data_f64`.
- `$rt_data_str`: `ref $data_str`, holding the string value or the number's source text.
- `$rt_data_pos`: i32.

Lower creates and initializes the three ref globals in `$main`'s entry whenever DATA is used (Task B11).

- [ ] **Step 1: Write the failing test** (full new content; frozen names are now mandatory)

File: `internal/wasbas/rtlib/rtlib_test.go`
```go
package rtlib

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

var frozen = [][2]string{
	{"rt_str_concat", "ss>s"}, {"rt_str_eq", "ss>i"}, {"rt_str_cmp", "ss>i"}, {"rt_str_mid2", "sii>s"},
	{"rt_str_mid3", "siii>s"}, {"rt_str_left", "sii>s"}, {"rt_str_right", "sii>s"}, {"rt_str_instr2", "ss>i"},
	{"rt_str_instr3", "issi>i"}, {"rt_str_ucase", "s>s"}, {"rt_str_lcase", "s>s"}, {"rt_str_trim", "s>s"},
	{"rt_str_ltrim", "s>s"}, {"rt_str_rtrim", "s>s"}, {"rt_str_chr", "ii>s"}, {"rt_str_asc", "si>i"},
	{"rt_str_string_n", "iii>s"}, {"rt_str_string_s", "isi>s"}, {"rt_str_space", "ii>s"}, {"rt_str_replace", "sss>s"},
	{"rt_str_i32", "i>s"}, {"rt_str_i64", "l>s"}, {"rt_str_bool", "i>s"}, {"rt_str_print_num", "s>s"},
	{"rt_input_field", "si>s"}, {"rt_rnd", ">d"}, {"rt_rnd_arg", "d>d"}, {"rt_rnd_seed", "d>"},
	{"rt_randomize_timer", ">"}, {"rt_pow", "dd>d"}, {"rt_sqr", "di>d"}, {"rt_log", "di>d"},
	{"rt_read_num", "i>d"}, {"rt_read_str", "i>s"}, {"rt_restore", "i>"},
}

func moduleWith(names ...string) *ir.Module {
	m := ir.NewModule("rt")
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	for _, n := range names {
		Require(m, n)
	}
	return m
}

func sameTypes(a, b []ir.Type) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}

func TestEveryFunctionVerifies(t *testing.T) {
	for _, name := range Names() {
		m := moduleWith(name)
		if err := ir.Verify(m); err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		f := m.FuncByName("$" + name)
		if f == nil || f.Kind != ir.FuncRtlib {
			t.Errorf("%s: function missing or wrong kind", name)
		}
		for _, fn := range m.Funcs {
			for _, b := range fn.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpStmtMark {
						t.Errorf("%s: %s contains a stmt op (P0-30)", name, fn.Name)
					}
				}
			}
		}
	}
}

func TestFrozenSignatures(t *testing.T) {
	registered := map[string]bool{}
	for _, n := range Names() {
		registered[n] = true
	}
	for _, e := range frozen {
		name, sig := e[0], e[1]
		if !registered[name] {
			t.Errorf("%s is not registered", name)
			continue
		}
		m := moduleWith(name)
		f := m.FuncByName("$" + name)
		wp, wr := parseSig(m, sig)
		if !sameTypes(f.Params, wp) || !sameTypes(f.Results, wr) {
			t.Errorf("%s: signature (%v) -> (%v), want %s", name, f.Params, f.Results, sig)
		}
	}
	for _, internal := range []string{"rt_str_instr_at", "rt_rng_next", "rt_arr_dim", "rt_arr_mul"} {
		if !registered[internal] {
			t.Errorf("internal helper %s is not registered", internal)
		}
	}
}

func TestGlobalsAndImports(t *testing.T) {
	m := moduleWith("rt_rnd_arg", "rt_randomize_timer", "rt_read_num", "rt_read_str", "rt_restore", "rt_log", "rt_pow")
	want := map[string]string{"$rt_rng0": "i32", "$rt_rng1": "i32", "$rt_rng2": "i32", "$rt_rng3": "i32", "$rt_rnd_last": "f64", "$rt_data_kind": "ref $data_i32", "$rt_data_num": "ref $data_f64", "$rt_data_str": "ref $data_str", "$rt_data_pos": "i32"}
	got := map[string]string{}
	for _, g := range m.Globals {
		got[g.Name] = g.Type.String()
	}
	for name, ty := range want {
		if got[name] != ty {
			t.Errorf("global %s = %q, want %q", name, got[name], ty)
		}
	}
	hosts := map[string]bool{}
	for _, h := range m.Hosts {
		hosts[h.FullName()] = true
	}
	for _, h := range []string{"wb.timer", "wb.math_log", "wb.math_pow"} {
		if !hosts[h] {
			t.Errorf("import %s missing", h)
		}
	}
	kind, num, str, pos := DataGlobals(m)
	if kind.Name != "$rt_data_kind" || num.Name != "$rt_data_num" || str.Name != "$rt_data_str" || pos.Name != "$rt_data_pos" {
		t.Error("DataGlobals must return the existing globals")
	}
	if err := ir.Verify(m); err != nil {
		t.Fatal(err)
	}
}

func TestRequireIdempotentAndUnknown(t *testing.T) {
	m := moduleWith()
	a := Require(m, "rt_str_replace")
	if Require(m, "rt_str_replace") != a {
		t.Fatal("Require must return the existing function")
	}
	n := 0
	for _, f := range m.Funcs {
		if f.Name == "$rt_str_instr_at" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("dependency $rt_str_instr_at added %d times", n)
	}
	defer func() {
		if recover() == nil {
			t.Error("Require of an unknown name must panic")
		}
	}()
	Require(m, "rt_nope")
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/rtlib/ -count=1
```

Expected: FAIL. The build fails with `undefined: DataGlobals`.

- [ ] **Step 3: Implement the math helpers**

File: `internal/wasbas/rtlib/numbers.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_pow", "dd>d", buildPow)
	register("rt_sqr", "di>d", buildSqr)
	register("rt_log", "di>d", buildLog)
}

// buildSqr raises 5 for x < 0 or NaN (P0-6).
func buildSqr(g *fn) {
	x, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.cmp(ir.OpGe, x, g.f64(0)), g.i32(0)), 5, stmt)
	g.ret(g.v(ir.OpSqrt, ir.F64, x))
}

// buildLog raises 5 for x <= 0 or NaN (P0-6).
func buildLog(g *fn) {
	x, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.cmp(ir.OpGt, x, g.f64(0)), g.i32(0)), 5, stmt)
	g.ret(g.host("math_log", x))
}

// buildPow: integral exponents with |y| <= 2^31 use exact repeated squaring in IR;
// everything else calls wb.math_pow (P0-5).
func buildPow(g *fn) {
	x, y := g.p(0), g.p(1)
	yi := g.v(ir.OpTrunc, ir.F64, y)
	isInt := g.bin(ir.OpAnd, g.cmp(ir.OpEq, y, yi), g.cmp(ir.OpLe, g.v(ir.OpAbsF, ir.F64, y), g.f64(2147483648)))
	squaring := func() vals {
		n := g.v(ir.OpF2I, ir.I64, yi)
		zero := g.i64(0)
		neg := g.cmp(ir.OpLt, n, zero)
		k := g.sel(neg, g.v(ir.OpNeg, ir.I64, n), n)
		vs := g.while(vals{g.f64(1), x, k},
			func(v vals) *ir.Value { return g.cmp(ir.OpNe, v[2], zero) },
			func(v vals) vals {
				odd := g.cmp(ir.OpNe, g.bin(ir.OpAnd, v[2], g.i64(1)), zero)
				return vals{g.sel(odd, g.mul(v[0], v[1]), v[0]), g.mul(v[1], v[1]), g.bin(ir.OpShrS, v[2], g.i64(1))}
			})
		return vals{g.sel(neg, g.bin(ir.OpDivF, g.f64(1), vs[0]), vs[0])}
	}
	r := g.ifElse(isInt, []ir.Type{ir.F64}, squaring, func() vals { return vals{g.host("math_pow", x, y)} })
	g.ret(r[0])
}
```

- [ ] **Step 4: Implement the RNG**

File: `internal/wasbas/rtlib/rng.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_rng_next", ">i", buildRngNext)
	register("rt_rnd", ">d", buildRnd)
	register("rt_rnd_arg", "d>d", buildRndArg)
	register("rt_rnd_seed", "d>", buildRndSeed)
	register("rt_randomize_timer", ">", func(g *fn) {
		g.call("rt_rnd_seed", g.host("timer"))
		g.ret()
	})
}

func rngState(m *ir.Module) [4]*ir.Global {
	return [4]*ir.Global{global(m, "$rt_rng0", ir.I32), global(m, "$rt_rng1", ir.I32), global(m, "$rt_rng2", ir.I32), global(m, "$rt_rng3", ir.I32)}
}

func rndLast(m *ir.Module) *ir.Global { return global(m, "$rt_rnd_last", ir.F64) }

// buildRngNext is one xoshiro128** step (Part 0 §4.9 "RNG (exact)").
func buildRngNext(g *fn) {
	st := rngState(g.m)
	s0, s1, s2, s3 := g.gget(st[0]), g.gget(st[1]), g.gget(st[2]), g.gget(st[3])
	res := g.mul(g.bin(ir.OpRotl, g.mul(s1, g.i32(5)), g.i32(7)), g.i32(9))
	t := g.bin(ir.OpShl, s1, g.i32(9))
	s2 = g.bin(ir.OpXor, s2, s0)
	s3 = g.bin(ir.OpXor, s3, s1)
	s1 = g.bin(ir.OpXor, s1, s2)
	s0 = g.bin(ir.OpXor, s0, s3)
	s2 = g.bin(ir.OpXor, s2, t)
	s3 = g.bin(ir.OpRotl, s3, g.i32(11))
	g.gset(st[0], s0)
	g.gset(st[1], s1)
	g.gset(st[2], s2)
	g.gset(st[3], s3)
	g.ret(res)
}

// buildRnd returns u32(next()) * 2^-32 and stores it in $rt_rnd_last.
func buildRnd(g *fn) {
	u := g.call("rt_rng_next")
	d := g.mul(g.v(ir.OpI2F, ir.F64, g.v(ir.OpExtendU, ir.I64, u)), g.f64(1.0/4294967296.0))
	g.gset(rndLast(g.m), d)
	g.ret(d)
}

// buildRndArg: x < 0 reseeds then draws; x = 0 repeats the last value; else draws (P0-23).
func buildRndArg(g *fn) {
	x := g.p(0)
	zero := g.f64(0)
	reseed := func() vals {
		g.call("rt_rnd_seed", x)
		return vals{g.call("rt_rnd")}
	}
	other := func() vals {
		return g.ifElse(g.cmp(ir.OpEq, x, zero), []ir.Type{ir.F64},
			func() vals { return vals{g.gget(rndLast(g.m))} },
			func() vals { return vals{g.call("rt_rnd")} })
	}
	r := g.ifElse(g.cmp(ir.OpLt, x, zero), []ir.Type{ir.F64}, reseed, other)
	g.ret(r[0])
}

// splitmix returns the advanced state and the next splitmix64 output.
func (g *fn) splitmix(z *ir.Value) (*ir.Value, *ir.Value) {
	z = g.add(z, g.i64(u64(0x9E3779B97F4A7C15)))
	r := g.mul(g.bin(ir.OpXor, z, g.bin(ir.OpShrU, z, g.i64(30))), g.i64(u64(0xBF58476D1CE4E5B9)))
	r = g.mul(g.bin(ir.OpXor, r, g.bin(ir.OpShrU, r, g.i64(27))), g.i64(u64(0x94D049BB133111EB)))
	r = g.bin(ir.OpXor, r, g.bin(ir.OpShrU, r, g.i64(31)))
	return z, r
}

func buildRndSeed(g *fn) {
	z := g.v(ir.OpBits, ir.I64, g.p(0))
	z, a := g.splitmix(z)
	_, b := g.splitmix(z)
	lo := func(v *ir.Value) *ir.Value { return g.wrap(v) }
	hi := func(v *ir.Value) *ir.Value { return g.wrap(g.bin(ir.OpShrU, v, g.i64(32))) }
	s0, s1, s2, s3 := lo(a), hi(a), lo(b), hi(b)
	all := g.bin(ir.OpOr, g.bin(ir.OpOr, s0, s1), g.bin(ir.OpOr, s2, s3))
	s0 = g.sel(g.cmp(ir.OpEq, all, g.i32(0)), g.i32(1), s0)
	st := rngState(g.m)
	g.gset(st[0], s0)
	g.gset(st[1], s1)
	g.gset(st[2], s2)
	g.gset(st[3], s3)
	g.ret()
}
```

- [ ] **Step 5: Implement DATA, input fields and array helpers**

File: `internal/wasbas/rtlib/data.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

// DataGlobals returns the DATA table globals, creating them on first use.
// kind: 0 = number, 1 = string; str holds string values and the source text of numbers.
// lower initializes kind, num and str in $main's entry.
func DataGlobals(m *ir.Module) (kind, num, str, pos *ir.Global) {
	kind = global(m, "$rt_data_kind", ir.Ref(m.DataType(ir.I32)))
	num = global(m, "$rt_data_num", ir.Ref(m.DataType(ir.F64)))
	str = global(m, "$rt_data_str", ir.Ref(m.DataType(ir.Ref(m.StrType()))))
	pos = global(m, "$rt_data_pos", ir.I32)
	return kind, num, str, pos
}

func init() {
	register("rt_read_num", "i>d", buildReadNum)
	register("rt_read_str", "i>s", buildReadStr)
	register("rt_restore", "i>", func(g *fn) {
		_, _, _, pos := DataGlobals(g.m)
		g.gset(pos, g.p(0))
		g.ret()
	})
}

// buildReadNum raises 4 past the end and 13 for a string item (P0-20).
func buildReadNum(g *fn) {
	stmt := g.p(0)
	kind, num, _, pos := DataGlobals(g.m)
	kh := kind.Type.Heap
	kinds := g.gget(kind)
	p := g.gget(pos)
	g.raiseIf(g.cmp(ir.OpGe, p, g.heapOp(ir.OpDataLen, ir.I32, kh, kinds)), 4, stmt)
	g.raiseIf(g.cmp(ir.OpNe, g.heapOp(ir.OpDataGet, ir.I32, kh, kinds, p), g.i32(0)), 13, stmt)
	v := g.heapOp(ir.OpDataGet, ir.F64, num.Type.Heap, g.gget(num), p)
	g.gset(pos, g.add(p, g.i32(1)))
	g.ret(v)
}

// buildReadStr raises 4 past the end; numbers read as their source text.
func buildReadStr(g *fn) {
	stmt := g.p(0)
	kind, _, str, pos := DataGlobals(g.m)
	p := g.gget(pos)
	g.raiseIf(g.cmp(ir.OpGe, p, g.heapOp(ir.OpDataLen, ir.I32, kind.Type.Heap, g.gget(kind))), 4, stmt)
	v := g.heapOp(ir.OpDataGet, g.strT(), str.Type.Heap, g.gget(str), p)
	g.gset(pos, g.add(p, g.i32(1)))
	g.ret(v)
}
```

File: `internal/wasbas/rtlib/input.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_input_field", "si>s", buildInputField)
}

// buildInputField returns field index (0-based) of an Input line (P0-21):
// fields are comma separated; a quoted field runs to its closing quote and
// anything after it up to the next comma is ignored; unquoted fields are
// trimmed of spaces; a missing field is "".
func buildInputField(g *fn) {
	line, index := g.p(0), g.p(1)
	l := g.slen(line)
	zero, one := g.i32(0), g.i32(1)
	empty := g.cstr("")
	vs := g.while(vals{zero, zero, empty, zero},
		func(v vals) *ir.Value { return g.cmp(ir.OpEq, v[3], zero) },
		func(v vals) vals {
			p := g.scanFwd(line, v[0], l, 32, true)
			first := g.ifElse(g.cmp(ir.OpLt, p, l), []ir.Type{ir.I32},
				func() vals { return vals{g.sget(line, p)} },
				func() vals { return vals{g.i32(-1)} })[0]
			quoted := func() vals {
				start := g.add(p, one)
				e := g.scanFwd(line, start, l, 34, false)
				text := g.substr(line, start, g.sub(e, start))
				return vals{text, g.scanFwd(line, e, l, 44, false)}
			}
			plain := func() vals {
				c := g.scanFwd(line, p, l, 44, false)
				e := g.scanBack(line, p, c, 32)
				return vals{g.substr(line, p, g.sub(e, p)), c}
			}
			f := g.ifElse(g.cmp(ir.OpEq, first, g.i32(34)), []ir.Type{g.strT(), ir.I32}, quoted, plain)
			hit := g.cmp(ir.OpEq, v[1], index)
			atEnd := g.cmp(ir.OpGe, f[1], l)
			return vals{g.add(f[1], one), g.add(v[1], one), g.sel(hit, f[0], empty), g.bin(ir.OpOr, hit, atEnd)}
		})
	g.ret(vs[2])
}
```

File: `internal/wasbas/rtlib/arrays.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

func init() {
	register("rt_arr_dim", "iii>i", buildArrDim)
	register("rt_arr_mul", "iii>i", buildArrMul)
}

// buildArrDim returns ub - lb + 1; raises 9 if it is negative and 7 above MaxLen.
func buildArrDim(g *fn) {
	lb, ub, stmt := g.p(0), g.p(1), g.p(2)
	n := g.add(g.sub(g.ext(ub), g.ext(lb)), g.i64(1))
	g.raiseIf(g.cmp(ir.OpLt, n, g.i64(0)), 9, stmt)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i64(MaxLen)), 7, stmt)
	g.ret(g.wrap(n))
}

// buildArrMul returns count * len; raises 7 above MaxLen (both inputs are 0..MaxLen).
func buildArrMul(g *fn) {
	c, n, stmt := g.p(0), g.p(1), g.p(2)
	p := g.mul(g.ext(c), g.ext(n))
	g.raiseIf(g.cmp(ir.OpGt, p, g.i64(MaxLen)), 7, stmt)
	g.ret(g.wrap(p))
}
```

- [ ] **Step 6: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/rtlib
go vet ./internal/wasbas/rtlib/
go test ./internal/wasbas/rtlib/ -count=1
```

Expected: no gofmt/vet output, then `ok  	aurago/internal/wasbas/rtlib`.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): rtlib RNG, math, DATA, input fields and array helpers" -- internal/wasbas/rtlib/numbers.go internal/wasbas/rtlib/rng.go internal/wasbas/rtlib/data.go internal/wasbas/rtlib/input.go internal/wasbas/rtlib/arrays.go internal/wasbas/rtlib/rtlib_test.go
```

### Task B7: interp core (compiler to register code, all ops, heap, limits)

**Files:**
- Create: `internal/wasbas/interp/interp.go`
- Create: `internal/wasbas/interp/heap.go`
- Create: `internal/wasbas/interp/compile.go`
- Create: `internal/wasbas/interp/exec.go`
- Test: `internal/wasbas/interp/interp_test.go`

**Design notes:**
- **Compilation.** Each function is compiled into a flat `[]instr`. Instructions read and write three register files: `int64` for i32/i64 (an i32 is always kept sign-extended), `float64` for f32/f64 (an f32 is always kept as an exact float32 value), and `any` for refs. Each value and each terminator is one instruction.
- **Steps.** `Result.Steps` counts executed values plus terminators.
- **Edges.** Block arguments move as parallel copies. A temporary buffer is used only when one move's destination is another move's source.
- **Stops.** Runtime errors and stops travel as a `stopSignal` panic, and `protect` turns them back into a value. A Go runtime panic (for example an out-of-range `data.get`, which breaks an IR precondition) becomes `internal_error`.
- **Heap accounting.** Accounting is cumulative and deterministic: 16 bytes per object plus 8 bytes per element or field. It is checked against `MaxHeap`.
- **L2 state ops.** `mode.*`, `fuel.dec` and `frame.save/load` already execute here. The L2 driver arrives in B13.
- **Host imports.** They are injected through `interp.host` (a `hostFunc`). B8 binds the Go machine and adds the exported `Run` in `hostcall.go`. The tests in this task use small fakes.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/interp/interp_test.go`
```go
package interp

import (
	"context"
	"math"
	"testing"

	"aurago/internal/wasbas/ir"
)

func k32(b *ir.Block, n int64) *ir.Value {
	v := b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = n
	return v
}

func newModule() *ir.Module {
	m := ir.NewModule("t")
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 3, Col: 5, EndLine: 3, EndCol: 9})
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	return m
}

func mustInterp(t *testing.T, m *ir.Module, o Options) *interp {
	t.Helper()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	it, err := newInterp(context.Background(), m, o)
	if err != nil {
		t.Fatalf("compile: %v", err)
	}
	return it
}

func callOK(t *testing.T, m *ir.Module, f *ir.Func, args ...any) []any {
	t.Helper()
	it := mustInterp(t, m, Options{})
	var res []any
	if sig := it.protect(func() { res = it.callFunc(f, args) }); sig != nil {
		t.Fatalf("%s stopped: %+v", f.Name, *sig)
	}
	return res
}

func callStop(t *testing.T, m *ir.Module, f *ir.Func, o Options, args ...any) stopSignal {
	t.Helper()
	it := mustInterp(t, m, o)
	sig := it.protect(func() { it.callFunc(f, args) })
	if sig == nil {
		t.Fatalf("%s: expected a stop", f.Name)
	}
	return *sig
}

func binFunc(m *ir.Module, op ir.Op, t, rt ir.Type) *ir.Func {
	f := m.NewFunc("bin", ir.FuncUser, []ir.Type{t, t}, []ir.Type{rt})
	b := f.Entry()
	b.SetReturn(b.NewValue(op, rt, b.Params[0], b.Params[1]))
	return f
}

func unFunc(m *ir.Module, op ir.Op, t, rt ir.Type) *ir.Func {
	f := m.NewFunc("un", ir.FuncUser, []ir.Type{t}, []ir.Type{rt})
	b := f.Entry()
	b.SetReturn(b.NewValue(op, rt, b.Params[0]))
	return f
}

func TestIntOps(t *testing.T) {
	cases := []struct {
		op   ir.Op
		ty   ir.Type
		a, b int64
		want int64
	}{
		{ir.OpAdd, ir.I32, 2147483647, 1, -2147483648},
		{ir.OpMul, ir.I32, 65536, 65536, 0},
		{ir.OpSub, ir.I64, math.MinInt64, 1, math.MaxInt64},
		{ir.OpDivS, ir.I32, -2147483648, -1, -2147483648},
		{ir.OpRemS, ir.I32, -7, 2, -1},
		{ir.OpRemS, ir.I32, -2147483648, -1, 0},
		{ir.OpDivS, ir.I64, -7, 2, -3},
		{ir.OpShl, ir.I32, 1, 33, 2},
		{ir.OpShrU, ir.I32, -1, 28, 15},
		{ir.OpShrS, ir.I32, -16, 2, -4},
		{ir.OpRotl, ir.I32, -2147483647, 1, 3},
		{ir.OpShrU, ir.I64, -1, 60, 15},
		{ir.OpXor, ir.I32, 5, 3, 6},
		{ir.OpAnd, ir.I64, -1, 255, 255},
	}
	for _, c := range cases {
		m := newModule()
		f := binFunc(m, c.op, c.ty, c.ty)
		if got := callOK(t, m, f, c.a, c.b)[0].(int64); got != c.want {
			t.Errorf("%s.%s(%d, %d) = %d, want %d", c.op, c.ty, c.a, c.b, got, c.want)
		}
	}
	cmp := []struct {
		op   ir.Op
		ty   ir.Type
		a, b int64
		want int64
	}{
		{ir.OpLtU, ir.I32, -1, 1, 0}, {ir.OpLt, ir.I64, -1, 1, 1}, {ir.OpGeU, ir.I64, -1, 1, 1}, {ir.OpNe, ir.I32, 4, 4, 0},
	}
	for _, c := range cmp {
		m := newModule()
		f := binFunc(m, c.op, c.ty, ir.I32)
		if got := callOK(t, m, f, c.a, c.b)[0].(int64); got != c.want {
			t.Errorf("%s.%s(%d, %d) = %d, want %d", c.op, c.ty, c.a, c.b, got, c.want)
		}
	}
}

func TestFloatOps(t *testing.T) {
	x32, y32 := float32(0.1), float32(0.2)
	m := newModule()
	add := binFunc(m, ir.OpAdd, ir.F32, ir.F32)
	if got := callOK(t, m, add, float64(x32), float64(y32))[0].(float64); got != float64(x32+y32) {
		t.Errorf("f32 add = %v, want %v", got, x32+y32)
	}
	m = newModule()
	div := binFunc(m, ir.OpDivF, ir.F64, ir.F64)
	if got := callOK(t, m, div, 1.0, 0.0)[0].(float64); !math.IsInf(got, 1) {
		t.Errorf("1/0 = %v", got)
	}
	m = newModule()
	ne := binFunc(m, ir.OpNe, ir.F64, ir.I32)
	if got := callOK(t, m, ne, math.NaN(), math.NaN())[0].(int64); got != 1 {
		t.Error("NaN <> NaN must be 1")
	}
	for in, want := range map[float64]int64{2.5: 2, 3.5: 4, -2.5: -2, 0.5: 0, 1.5: 2} {
		m = newModule()
		f := unFunc(m, ir.OpF2I, ir.F64, ir.I32)
		if got := callOK(t, m, f, in)[0].(int64); got != want {
			t.Errorf("f2i(%v) = %d, want %d", in, got, want)
		}
	}
	m = newModule()
	i2f := unFunc(m, ir.OpI2F, ir.I32, ir.F32)
	if got := callOK(t, m, i2f, int64(16777217))[0].(float64); got != 16777216 {
		t.Errorf("i2f f32(16777217) = %v", got)
	}
	m = newModule()
	demote := unFunc(m, ir.OpF2F, ir.F64, ir.F32)
	if got := callOK(t, m, demote, 0.1)[0].(float64); got != float64(float32(0.1)) {
		t.Errorf("f2f = %v", got)
	}
	m = newModule()
	bits := unFunc(m, ir.OpBits, ir.F64, ir.I64)
	if got := callOK(t, m, bits, 1.0)[0].(int64); got != 0x3FF0000000000000 {
		t.Errorf("bits(1.0) = %x", got)
	}
}

func checkFunc(m *ir.Module, build func(b *ir.Block, p []*ir.Value, stmt *ir.Value), params ...ir.Type) *ir.Func {
	f := m.NewFunc("chk", ir.FuncUser, params, nil)
	b := f.Entry()
	build(b, b.Params, k32(b, 0))
	b.SetReturn()
	return f
}

func TestBoundsCheckRaises(t *testing.T) {
	m := newModule()
	f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
		b.NewValue(ir.OpCheckBounds, ir.Void, p[0], p[1], s)
	}, ir.I32, ir.I32)
	callOK(t, m, f, int64(4), int64(5))
	for _, idx := range []int64{5, -1} {
		sig := callStop(t, m, f, Options{}, idx, int64(5))
		if sig.reason != StopError || sig.err.Number != 9 || sig.err.Stmt != 0 || sig.err.Line != 3 || sig.err.Col != 5 || sig.err.Message != "Subscript out of range" {
			t.Errorf("idx %d: %+v %+v", idx, sig, sig.err)
		}
	}
}

func TestOverflowAndConversionChecks(t *testing.T) {
	cases := []struct {
		kind  ir.ArithKind
		ty    ir.Type
		a, b  int64
		raise bool
	}{
		{ir.ArithAdd, ir.I32, 2147483647, 1, true}, {ir.ArithAdd, ir.I32, 2147483646, 1, false},
		{ir.ArithSub, ir.I64, math.MinInt64, 1, true}, {ir.ArithMul, ir.I32, 46341, 46341, true},
		{ir.ArithMul, ir.I64, 3037000500, 3037000500, true}, {ir.ArithMul, ir.I64, -1, math.MinInt64, true},
		{ir.ArithMul, ir.I64, 3037000499, 3037000499, false}, {ir.ArithDivS, ir.I32, -2147483648, -1, true},
		{ir.ArithNeg, ir.I32, -2147483648, 0, true}, {ir.ArithAbs, ir.I64, math.MinInt64, 0, true},
		{ir.ArithNeg, ir.I32, 5, 0, false},
	}
	for _, c := range cases {
		m := newModule()
		f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
			var v *ir.Value
			if c.kind == ir.ArithNeg || c.kind == ir.ArithAbs {
				v = b.NewValue(ir.OpCheckOverflow, ir.Void, p[0], s)
			} else {
				v = b.NewValue(ir.OpCheckOverflow, ir.Void, p[0], p[1], s)
			}
			v.AuxInt = int64(c.kind)
		}, c.ty, c.ty)
		it := mustInterp(t, m, Options{})
		sig := it.protect(func() { it.callFunc(f, []any{c.a, c.b}) })
		if (sig != nil) != c.raise || (sig != nil && sig.err.Number != 6) {
			t.Errorf("overflow %s %s (%d, %d): stop %+v, want raise=%v", c.kind, c.ty, c.a, c.b, sig, c.raise)
		}
	}
	f2i := map[float64]bool{2147483647.4: false, 2147483647.5: true, -2147483648.5: false, -2147483648.6: true, math.NaN(): true}
	for x, raise := range f2i {
		m := newModule()
		f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
			b.NewValue(ir.OpCheckF2I, ir.Void, p[0], s).AuxInt = int64(ir.KI32)
		}, ir.F64)
		it := mustInterp(t, m, Options{})
		if sig := it.protect(func() { it.callFunc(f, []any{x}) }); (sig != nil) != raise {
			t.Errorf("check.f2i.i32(%v): stop %+v, want raise=%v", x, sig, raise)
		}
	}
	m := newModule()
	f := checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
		b.NewValue(ir.OpCheckNarrow, ir.Void, p[0], s)
	}, ir.I64)
	if sig := callStop(t, m, f, Options{}, int64(2147483648)); sig.err.Number != 6 {
		t.Error("check.narrow must raise 6")
	}
	callOK(t, m, f, int64(-2147483648))
}

func TestCallsLoopsAndParallelEdges(t *testing.T) {
	m := newModule()
	fib := m.NewFunc("Fib", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := fib.Entry()
	n := b0.Params[0]
	small, big := fib.NewBlock(), fib.NewBlock()
	b0.SetIf(b0.NewValue(ir.OpLt, ir.I32, n, k32(b0, 2)), ir.Edge{To: small}, ir.Edge{To: big})
	small.SetReturn(n)
	c1 := big.NewValue(ir.OpCall, ir.I32, big.NewValue(ir.OpSub, ir.I32, n, k32(big, 1)))
	c1.Func = fib
	c2 := big.NewValue(ir.OpCall, ir.I32, big.NewValue(ir.OpSub, ir.I32, n, k32(big, 2)))
	c2.Func = fib
	big.SetReturn(big.NewValue(ir.OpAdd, ir.I32, c1, c2))
	if got := callOK(t, m, fib, int64(20))[0].(int64); got != 6765 {
		t.Fatalf("Fib(20) = %d", got)
	}
	m = newModule()
	sw := m.NewFunc("Swap", ir.FuncUser, []ir.Type{ir.I32, ir.I32, ir.I32}, []ir.Type{ir.I32, ir.I32})
	e := sw.Entry()
	head, body, exit := sw.NewBlock(), sw.NewBlock(), sw.NewBlock()
	x, y, k := head.AddParam(ir.I32), head.AddParam(ir.I32), head.AddParam(ir.I32)
	e.SetJump(head, e.Params[0], e.Params[1], e.Params[2])
	head.SetIf(head.NewValue(ir.OpGt, ir.I32, k, k32(head, 0)), ir.Edge{To: body}, ir.Edge{To: exit})
	body.SetJump(head, y, x, body.NewValue(ir.OpSub, ir.I32, k, k32(body, 1)))
	exit.SetReturn(x, y)
	res := callOK(t, m, sw, int64(1), int64(2), int64(3))
	if res[0].(int64) != 2 || res[1].(int64) != 1 {
		t.Fatalf("Swap x3 = %v, want [2 1]", res)
	}
}

func TestHeapObjects(t *testing.T) {
	m := newModule()
	str := m.StrType()
	pt := m.StructType("T_P", []ir.Field{{Name: "x", Type: ir.F64}, {Name: "s", Type: ir.Ref(str)}, {Name: "n", Type: ir.I32}})
	f := m.NewFunc("Objs", ir.FuncUser, nil, []ir.Type{ir.I32, ir.I32, ir.I32, ir.F64})
	b := f.Entry()
	op := func(o ir.Op, t ir.Type, h *ir.HeapType, args ...*ir.Value) *ir.Value {
		v := b.NewValue(o, t, args...)
		v.Heap = h
		return v
	}
	s := op(ir.OpDataNew, ir.Ref(str), str, k32(b, 2), k32(b, 97))
	op(ir.OpDataSet, ir.Void, str, s, k32(b, 1), k32(b, 98))
	w := op(ir.OpDataNew, ir.Ref(str), str, k32(b, 5), k32(b, 32))
	op(ir.OpDataCopy, ir.Void, str, w, k32(b, 1), s, k32(b, 0), k32(b, 2))
	op(ir.OpDataFill, ir.Void, str, w, k32(b, 3), k32(b, 122), k32(b, 2))
	ln := op(ir.OpDataLen, ir.I32, str, w)
	u1 := op(ir.OpDataGet, ir.I32, str, w, k32(b, 2))
	u4 := op(ir.OpDataGet, ir.I32, str, w, k32(b, 4))
	half := b.NewValue(ir.OpConstF64, ir.F64)
	half.AuxF = 0.5
	p := op(ir.OpStructNew, ir.Ref(pt), pt, half, s, k32(b, 7))
	set := op(ir.OpStructSet, ir.Void, pt, p, b.NewValue(ir.OpAdd, ir.F64, half, half))
	set.AuxInt = 0
	px := op(ir.OpStructGet, ir.F64, pt, p)
	b.SetReturn(ln, u1, u4, px)
	res := callOK(t, m, f)
	if res[0].(int64) != 5 || res[1].(int64) != 98 || res[2].(int64) != 122 || res[3].(float64) != 1.0 {
		t.Fatalf("objects = %v, want [5 98 122 1]", res)
	}
}

func TestLimits(t *testing.T) {
	m := newModule()
	spin := m.NewFunc("Spin", ir.FuncUser, nil, nil)
	loop := spin.NewBlock()
	spin.Entry().SetJump(loop)
	loop.SetJump(loop)
	if sig := callStop(t, m, spin, Options{MaxSteps: 1000}); sig.reason != StopStepLimit {
		t.Errorf("spin: %+v", sig)
	}
	m = newModule()
	rec := m.NewFunc("Rec", ir.FuncUser, nil, nil)
	rb := rec.Entry()
	rb.NewValue(ir.OpCall, ir.Void).Func = rec
	rb.SetReturn()
	if sig := callStop(t, m, rec, Options{MaxDepth: 50}); sig.reason != StopError || sig.err.Number != 28 {
		t.Errorf("recursion: %+v", sig)
	}
	m = newModule()
	d := m.DataType(ir.I32)
	big := m.NewFunc("Big", ir.FuncUser, nil, nil)
	bb := big.Entry()
	bb.NewValue(ir.OpDataNew, ir.Ref(d), k32(bb, 1000000), k32(bb, 0)).Heap = d
	bb.SetReturn()
	if sig := callStop(t, m, big, Options{MaxHeap: 1024}); sig.reason != StopMemoryLimit {
		t.Errorf("heap: %+v", sig)
	}
	m = newModule()
	un := m.NewFunc("Un", ir.FuncUser, nil, nil)
	un.Entry().SetUnreachable()
	if sig := callStop(t, m, un, Options{}); sig.reason != StopInternal {
		t.Errorf("unreachable: %+v", sig)
	}
}

func TestL2StateOps(t *testing.T) {
	m := newModule()
	m.Level = ir.L2
	fr := m.FrameType("frame_F", []ir.Field{{Name: "v", Type: ir.I32}})
	f := m.NewFunc("F", ir.FuncUser, nil, []ir.Type{ir.I32, ir.I32, ir.I32, ir.I32, ir.I32})
	f.Resumable = true
	f.Frame = fr
	f.NumStates = 1
	b := f.Entry()
	b.ResumeState = 0
	b.NewValue(ir.OpModeSet, ir.Void).AuxInt = ir.ModeUnwinding
	mc := b.NewValue(ir.OpModeCheck, ir.I32)
	mc.AuxInt = ir.ModeUnwinding
	d1 := b.NewValue(ir.OpFuelDec, ir.I32)
	d1.AuxInt = 3
	d2 := b.NewValue(ir.OpFuelDec, ir.I32)
	d2.AuxInt = 3
	sv := b.NewValue(ir.OpSaveFrame, ir.Void, k32(b, 42))
	sv.Heap = fr
	sv.AuxInt = 2
	ld := b.NewValue(ir.OpLoadFrame, ir.Ref(fr))
	ld.Heap = fr
	st := b.NewValue(ir.OpStructGet, ir.I32, ld)
	st.Heap = fr
	val := b.NewValue(ir.OpStructGet, ir.I32, ld)
	val.Heap = fr
	val.AuxInt = 1
	b.SetReturn(mc, d1, d2, st, val)
	it := mustInterp(t, m, Options{Fuel: 5})
	var res []any
	if sig := it.protect(func() { res = it.callFunc(f, nil) }); sig != nil {
		t.Fatalf("stopped: %+v", *sig)
	}
	want := []int64{1, 0, 1, 2, 42}
	for i, w := range want {
		if res[i].(int64) != w {
			t.Fatalf("results = %v, want %v", res, want)
		}
	}
	if len(it.cont) != 0 || it.mode != ir.ModeUnwinding {
		t.Fatal("frame stack or mode state wrong")
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/interp/ -count=1
```

Expected: FAIL. The build fails with `undefined: interp` and `undefined: newInterp`.

- [ ] **Step 3: Implement the public types and the machine state**

File: `internal/wasbas/interp/interp.go`
```go
// Package interp executes WasBas IR at L0, L1 and L2. It is the test oracle.
package interp

import (
	"context"
	"fmt"
	"time"

	"aurago/internal/wasbas/ir"
)

// StopReason tells why a run ended.
type StopReason string

const (
	StopDone           StopReason = "done"
	StopError          StopReason = "error"
	StopStepLimit      StopReason = "step_limit"
	StopTimeLimit      StopReason = "time_limit"
	StopMemoryLimit    StopReason = "memory_limit"
	StopFrameLimit     StopReason = "frame_limit"
	StopOutputLimit    StopReason = "output_limit"
	StopInputExhausted StopReason = "input_exhausted"
	StopInternal       StopReason = "internal_error"
)

// Options configure a run. Zero values select the defaults of Part 0 §4.9.
type Options struct {
	Stdin     []string
	Keys      string
	Chaos     bool
	Seed      uint64
	Fuel      int32
	MaxSteps  int64
	Timeout   time.Duration
	MaxHeap   int64
	MaxDepth  int
	MaxOutput int
	MaxFrames int
	StartMs   int64
}

// RuntimeError is a BASIC runtime error that stopped the program.
type RuntimeError struct {
	Number  int
	Stmt    int
	Line    int
	Col     int
	Message string
}

// Result describes a finished run.
type Result struct {
	Stop          StopReason
	ExitCode      int
	Stdout        string
	Screen        string
	ScreenTouched bool
	Error         *RuntimeError
	Internal      string
	Steps         int64
	VirtualMs     int64
	Suspends      int
	Slices        int
	Commands      map[string]int
}

var runtimeMessages = map[int]string{3: "Return without GoSub", 4: "Out of DATA", 5: "Illegal function call", 6: "Overflow", 7: "Out of memory", 9: "Subscript out of range", 11: "Division by zero", 13: "Type mismatch", 28: "Out of stack space", 52: "Bad file name or number", 53: "File not found", 62: "Input past end of file", 91: "Object variable not set"}

// runtimeMessage mirrors diag.RuntimeMessage (interp may not import diag).
func runtimeMessage(n int) string {
	if s, ok := runtimeMessages[n]; ok {
		return s
	}
	return fmt.Sprintf("Runtime error %d", n)
}

func (o Options) withDefaults() Options {
	if o.Fuel == 0 {
		o.Fuel = 1_000_000
	}
	if o.MaxSteps == 0 {
		o.MaxSteps = 50_000_000
	}
	if o.Timeout == 0 {
		o.Timeout = 10 * time.Second
	}
	if o.MaxHeap == 0 {
		o.MaxHeap = 256 << 20
	}
	if o.MaxDepth == 0 {
		o.MaxDepth = 10_000
	}
	if o.MaxOutput == 0 {
		o.MaxOutput = 1 << 20
	}
	return o
}

// stopSignal ends execution; it travels as a panic value and protect recovers it.
type stopSignal struct {
	reason StopReason
	err    *RuntimeError
	exit   int
	msg    string
}

// hostFunc executes one call.host. args hold int64 (i32/i64), float64 (f32/f64)
// or *strObj values in IR order; the results use the same encoding.
type hostFunc func(it *interp, h *ir.HostImport, args []any) []any

type interp struct {
	ctx  context.Context
	m    *ir.Module
	opts Options
	host hostFunc

	funcs   []*cfunc
	layouts map[*ir.HeapType]*layout
	strs    []*strObj
	gReg    map[*ir.Global]reg
	gI      []int64
	gF      []float64
	gR      []any

	steps    int64
	deadline time.Time
	heap     int64
	depth    int
	stmt     int

	mode int64
	fuel int64
	cont []*structObj

	tmpI []int64
	tmpF []float64
	tmpR []any

	commands map[string]int
}

func newInterp(ctx context.Context, m *ir.Module, opts Options) (*interp, error) {
	opts = opts.withDefaults()
	it := &interp{ctx: ctx, m: m, opts: opts, layouts: map[*ir.HeapType]*layout{}, gReg: map[*ir.Global]reg{}, commands: map[string]int{}, stmt: -1}
	it.deadline = time.Now().Add(opts.Timeout)
	it.fuel = int64(opts.Fuel)
	for _, s := range m.Strings {
		it.strs = append(it.strs, &strObj{u: s})
	}
	for _, g := range m.Globals {
		switch fileOf(g.Type) {
		case kInt:
			it.gReg[g] = reg{kInt, int32(len(it.gI))}
			it.gI = append(it.gI, 0)
		case kFlt:
			it.gReg[g] = reg{kFlt, int32(len(it.gF))}
			it.gF = append(it.gF, 0)
		default:
			it.gReg[g] = reg{kRef, int32(len(it.gR))}
			it.gR = append(it.gR, nil)
		}
	}
	it.funcs = make([]*cfunc, len(m.Funcs))
	for i, f := range m.Funcs {
		it.funcs[i] = &cfunc{f: f}
	}
	for _, cf := range it.funcs {
		if err := it.compile(cf); err != nil {
			return nil, fmt.Errorf("func %s: %w", cf.f.Name, err)
		}
	}
	return it, nil
}

// protect runs fn and converts stop signals and Go panics into a stopSignal.
func (it *interp) protect(fn func()) (sig *stopSignal) {
	defer func() {
		if r := recover(); r != nil {
			if s, ok := r.(stopSignal); ok {
				sig = &s
				return
			}
			sig = &stopSignal{reason: StopInternal, msg: fmt.Sprint(r)}
		}
	}()
	fn()
	return nil
}

func (it *interp) rtErr(num, stmt int) *RuntimeError {
	e := &RuntimeError{Number: num, Stmt: -1, Message: runtimeMessage(num)}
	if stmt >= 0 && stmt < len(it.m.Stmts) {
		s := it.m.Stmts[stmt]
		e.Stmt, e.Line, e.Col = stmt, s.Line, s.Col
	}
	return e
}

func (it *interp) raise(num, stmt int) {
	panic(stopSignal{reason: StopError, err: it.rtErr(num, stmt)})
}

func (it *interp) halt(reason StopReason, msg string) {
	panic(stopSignal{reason: reason, msg: msg})
}

func (it *interp) alloc(n int64) {
	it.heap += n
	if it.heap > it.opts.MaxHeap {
		it.halt(StopMemoryLimit, "heap limit exceeded")
	}
}

func (it *interp) poll() {
	if time.Now().After(it.deadline) {
		it.halt(StopTimeLimit, "time limit exceeded")
	}
	if it.ctx != nil && it.ctx.Err() != nil {
		it.halt(StopTimeLimit, "cancelled")
	}
}

// callFunc calls f with boxed args (int64, float64 or heap objects) and returns boxed results.
func (it *interp) callFunc(f *ir.Func, args []any) []any {
	cf := it.funcs[f.Index]
	fr := newFrame(cf)
	for i, r := range cf.params {
		setAny(fr, r, args[i])
	}
	out := &frame{i: make([]int64, len(f.Results)), f: make([]float64, len(f.Results)), r: make([]any, len(f.Results))}
	dsts := make([]reg, len(f.Results))
	for i, t := range f.Results {
		dsts[i] = reg{fileOf(t), int32(i)}
	}
	it.depth++
	it.run(cf, fr, out, dsts)
	it.depth--
	res := make([]any, len(dsts))
	for i, d := range dsts {
		res[i] = getAny(out, d)
	}
	return res
}
```

- [ ] **Step 4: Implement the heap and register model**

File: `internal/wasbas/interp/heap.go`
```go
package interp

import "aurago/internal/wasbas/ir"

// kind selects a register file.
type kind uint8

const (
	kInt kind = iota
	kFlt
	kRef
)

type reg struct {
	k kind
	i int32
}

func fileOf(t ir.Type) kind {
	switch t.Kind {
	case ir.KF32, ir.KF64:
		return kFlt
	case ir.KRef:
		return kRef
	}
	return kInt
}

// frame is the register window of one active call.
type frame struct {
	i []int64
	f []float64
	r []any
}

func newFrame(cf *cfunc) *frame {
	fr := &frame{}
	if cf.nI > 0 {
		fr.i = make([]int64, cf.nI)
	}
	if cf.nF > 0 {
		fr.f = make([]float64, cf.nF)
	}
	if cf.nR > 0 {
		fr.r = make([]any, cf.nR)
	}
	return fr
}

// Heap objects. Strings keep UTF-16 units; i32 and i64 elements share []int64.
type strObj struct{ u []uint16 }
type intData struct{ v []int64 }
type fltData struct{ v []float64 }
type refData struct{ v []any }

// Data classes for data ops (instr.c / instr.e).
const (
	dataStr = 0
	dataInt = 1
	dataFlt = 2
	dataRef = 3
)

func dataClass(h *ir.HeapType) int32 {
	if h.Kind == ir.HString {
		return dataStr
	}
	switch fileOf(h.Elem) {
	case kInt:
		return dataInt
	case kFlt:
		return dataFlt
	}
	return dataRef
}

// layout maps the fields of a struct, array-object or frame type to slots.
type layout struct {
	h      *ir.HeapType
	fields []reg
	nI     int
	nF     int
	nR     int
}

type structObj struct {
	l *layout
	i []int64
	f []float64
	r []any
}

func (it *interp) layoutOf(h *ir.HeapType) *layout {
	if l := it.layouts[h]; l != nil {
		return l
	}
	l := &layout{h: h, fields: make([]reg, len(h.Fields))}
	for i, f := range h.Fields {
		switch fileOf(f.Type) {
		case kInt:
			l.fields[i] = reg{kInt, int32(l.nI)}
			l.nI++
		case kFlt:
			l.fields[i] = reg{kFlt, int32(l.nF)}
			l.nF++
		default:
			l.fields[i] = reg{kRef, int32(l.nR)}
			l.nR++
		}
	}
	it.layouts[h] = l
	return l
}

func (it *interp) newStruct(l *layout) *structObj {
	it.alloc(int64(16 + 8*(l.nI+l.nF+l.nR)))
	o := &structObj{l: l}
	if l.nI > 0 {
		o.i = make([]int64, l.nI)
	}
	if l.nF > 0 {
		o.f = make([]float64, l.nF)
	}
	if l.nR > 0 {
		o.r = make([]any, l.nR)
	}
	return o
}

// newData allocates a data object of class cls with n elements, all equal to init.
func (it *interp) newData(cls int32, n int64, initI int64, initF float64, initR any) any {
	it.alloc(16 + 8*n)
	switch cls {
	case dataStr:
		u := make([]uint16, n)
		if initI != 0 {
			for i := range u {
				u[i] = uint16(initI)
			}
		}
		return &strObj{u: u}
	case dataInt:
		v := make([]int64, n)
		if initI != 0 {
			for i := range v {
				v[i] = initI
			}
		}
		return &intData{v: v}
	case dataFlt:
		v := make([]float64, n)
		if initF != 0 {
			for i := range v {
				v[i] = initF
			}
		}
		return &fltData{v: v}
	}
	v := make([]any, n)
	for i := range v {
		v[i] = initR
	}
	return &refData{v: v}
}

func getAny(fr *frame, r reg) any {
	switch r.k {
	case kInt:
		return fr.i[r.i]
	case kFlt:
		return fr.f[r.i]
	}
	return fr.r[r.i]
}

func setAny(fr *frame, r reg, v any) {
	switch r.k {
	case kInt:
		switch x := v.(type) {
		case int64:
			fr.i[r.i] = x
		case int:
			fr.i[r.i] = int64(x)
		}
	case kFlt:
		fr.f[r.i] = v.(float64)
	default:
		fr.r[r.i] = v
	}
}
```

- [ ] **Step 5: Implement the compiler**

File: `internal/wasbas/interp/compile.go`
```go
package interp

import (
	"fmt"

	"aurago/internal/wasbas/ir"
)

type opcode uint8

const (
	opNop opcode = iota
	opConstI
	opConstF
	opConstStr
	opConstNull
	opMovI
	opMovF
	opMovR
	opAddI32
	opAddI64
	opAddF32
	opAddF64
	opSubI32
	opSubI64
	opSubF32
	opSubF64
	opMulI32
	opMulI64
	opMulF32
	opMulF64
	opNegI32
	opNegI64
	opNegF
	opDivF32
	opDivF64
	opDivS32
	opDivS64
	opRemS32
	opRemS64
	opAnd
	opOr
	opXor
	opNot
	opShl32
	opShl64
	opShrS32
	opShrS64
	opShrU32
	opShrU64
	opRotl32
	opRotl64
	opAbsF
	opFloorF
	opTruncF
	opSqrt32
	opSqrt64
	opEqI
	opNeI
	opLtI
	opLeI
	opGtI
	opGeI
	opLtU32
	opLeU32
	opGtU32
	opGeU32
	opLtU64
	opLeU64
	opGtU64
	opGeU64
	opEqF
	opNeF
	opLtF
	opLeF
	opGtF
	opGeF
	opSelI
	opSelF
	opSelR
	opExtendU
	opWrap
	opI2F32
	opI2F64
	opF2F32
	opF2I32
	opF2I64
	opBitsF32I
	opBitsI32F
	opBitsF64I
	opBitsI64F
	opCheckBounds
	opCheckNull
	opCheckDivZero
	opCheckOvAdd32
	opCheckOvAdd64
	opCheckOvSub32
	opCheckOvSub64
	opCheckOvMul32
	opCheckOvMul64
	opCheckOvDivS32
	opCheckOvDivS64
	opCheckOvMin32
	opCheckOvMin64
	opCheckF2I32
	opCheckF2I64
	opCheckNarrow
	opRaise
	opStmt
	opGGetI
	opGGetF
	opGGetR
	opGSetI
	opGSetF
	opGSetR
	opCall
	opCallHost
	opStructNew
	opSGetI
	opSGetF
	opSGetR
	opSSetI
	opSSetF
	opSSetR
	opDataNew
	opDataLen
	opDataGet
	opDataSet
	opDataCopy
	opDataFill
	opModeCheck
	opModeSet
	opFuelDec
	opFrameSave
	opFrameLoad
	opJump
	opIf
	opSwitch
	opDispatch
	opRet
	opUnreachable
)

type move struct {
	k   kind
	src int32
	dst int32
}

// edge is a compiled control transfer: block-argument moves, then pc.
type edge struct {
	pc    int32
	moves []move
	par   bool
	to    *ir.Block
}

type instr struct {
	op    opcode
	a     int32
	b     int32
	c     int32
	d     int32
	e     int32
	imm   int64
	fimm  float64
	regs  []reg
	dsts  []reg
	edges []edge
	fn    *cfunc
	lay   *layout
	host  *ir.HostImport
	sym   string
}

type cfunc struct {
	f      *ir.Func
	code   []instr
	params []reg
	nI     int
	nF     int
	nR     int
}

type compiler struct {
	it  *interp
	cf  *cfunc
	reg map[*ir.Value]reg
	tup map[*ir.Value][]reg
	bpc map[*ir.Block]int32
}

func (c *compiler) newReg(t ir.Type) reg {
	switch fileOf(t) {
	case kInt:
		c.cf.nI++
		return reg{kInt, int32(c.cf.nI - 1)}
	case kFlt:
		c.cf.nF++
		return reg{kFlt, int32(c.cf.nF - 1)}
	}
	c.cf.nR++
	return reg{kRef, int32(c.cf.nR - 1)}
}

func (it *interp) compile(cf *cfunc) error {
	c := &compiler{it: it, cf: cf, reg: map[*ir.Value]reg{}, tup: map[*ir.Value][]reg{}, bpc: map[*ir.Block]int32{}}
	f := cf.f
	for _, b := range f.Blocks {
		for _, p := range b.Params {
			c.reg[p] = c.newReg(p.Type)
		}
		for _, v := range b.Values {
			switch v.Type.Kind {
			case ir.KVoid:
			case ir.KTuple:
				rs := make([]reg, len(v.Type.Elems))
				for i, t := range v.Type.Elems {
					rs[i] = c.newReg(t)
				}
				c.tup[v] = rs
			default:
				c.reg[v] = c.newReg(v.Type)
			}
		}
	}
	for _, p := range f.Entry().Params {
		cf.params = append(cf.params, c.reg[p])
	}
	for _, b := range f.Blocks {
		c.bpc[b] = int32(len(cf.code))
		for _, v := range b.Values {
			in, err := c.value(v)
			if err != nil {
				return err
			}
			cf.code = append(cf.code, in)
		}
		in, err := c.term(b)
		if err != nil {
			return err
		}
		cf.code = append(cf.code, in)
	}
	for i := range cf.code {
		for j := range cf.code[i].edges {
			e := &cf.code[i].edges[j]
			pc, ok := c.bpc[e.to]
			if !ok {
				return fmt.Errorf("edge to a block outside the function")
			}
			e.pc = pc
		}
	}
	return nil
}

func pick4(t ir.Type, i32, i64, f32, f64 opcode) opcode {
	switch t.Kind {
	case ir.KI32:
		return i32
	case ir.KI64:
		return i64
	case ir.KF32:
		return f32
	}
	return f64
}

func movOp(k kind) opcode {
	switch k {
	case kInt:
		return opMovI
	case kFlt:
		return opMovF
	}
	return opMovR
}

func (c *compiler) regsOf(vs []*ir.Value) []reg {
	out := make([]reg, len(vs))
	for i, v := range vs {
		out[i] = c.reg[v]
	}
	return out
}

func (c *compiler) dstsOf(v *ir.Value) []reg {
	switch v.Type.Kind {
	case ir.KVoid:
		return nil
	case ir.KTuple:
		return c.tup[v]
	}
	return []reg{c.reg[v]}
}

func (c *compiler) value(v *ir.Value) (instr, error) {
	a := func(i int) int32 { return c.reg[v.Args[i]].i }
	d := c.reg[v].i
	t := v.Type
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64:
		return instr{op: opConstI, d: d, imm: v.AuxInt}, nil
	case ir.OpConstF32, ir.OpConstF64:
		return instr{op: opConstF, d: d, fimm: v.AuxF}, nil
	case ir.OpConstStr:
		return instr{op: opConstStr, d: d, imm: v.AuxInt}, nil
	case ir.OpConstNull:
		return instr{op: opConstNull, d: d}, nil
	case ir.OpCopy:
		return instr{op: movOp(fileOf(t)), a: a(0), d: d}, nil
	case ir.OpAdd:
		return instr{op: pick4(t, opAddI32, opAddI64, opAddF32, opAddF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpSub:
		return instr{op: pick4(t, opSubI32, opSubI64, opSubF32, opSubF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpMul:
		return instr{op: pick4(t, opMulI32, opMulI64, opMulF32, opMulF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpNeg:
		return instr{op: pick4(t, opNegI32, opNegI64, opNegF, opNegF), a: a(0), d: d}, nil
	case ir.OpDivF:
		return instr{op: pick4(t, opNop, opNop, opDivF32, opDivF64), a: a(0), b: a(1), d: d}, nil
	case ir.OpDivS:
		return instr{op: pick4(t, opDivS32, opDivS64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpRemS:
		return instr{op: pick4(t, opRemS32, opRemS64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpAnd:
		return instr{op: opAnd, a: a(0), b: a(1), d: d}, nil
	case ir.OpOr:
		return instr{op: opOr, a: a(0), b: a(1), d: d}, nil
	case ir.OpXor:
		return instr{op: opXor, a: a(0), b: a(1), d: d}, nil
	case ir.OpNot:
		return instr{op: opNot, a: a(0), d: d}, nil
	case ir.OpShl:
		return instr{op: pick4(t, opShl32, opShl64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpShrS:
		return instr{op: pick4(t, opShrS32, opShrS64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpShrU:
		return instr{op: pick4(t, opShrU32, opShrU64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpRotl:
		return instr{op: pick4(t, opRotl32, opRotl64, opNop, opNop), a: a(0), b: a(1), d: d}, nil
	case ir.OpAbsF:
		return instr{op: opAbsF, a: a(0), d: d}, nil
	case ir.OpFloor:
		return instr{op: opFloorF, a: a(0), d: d}, nil
	case ir.OpTrunc:
		return instr{op: opTruncF, a: a(0), d: d}, nil
	case ir.OpSqrt:
		return instr{op: pick4(t, opNop, opNop, opSqrt32, opSqrt64), a: a(0), d: d}, nil
	case ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
		k := int(v.Op - ir.OpEq)
		if v.Args[0].Type.IsFloat() {
			return instr{op: opEqF + opcode(k), a: a(0), b: a(1), d: d}, nil
		}
		return instr{op: opEqI + opcode(k), a: a(0), b: a(1), d: d}, nil
	case ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU:
		k := opcode(v.Op - ir.OpLtU)
		if v.Args[0].Type.Kind == ir.KI64 {
			return instr{op: opLtU64 + k, a: a(0), b: a(1), d: d}, nil
		}
		return instr{op: opLtU32 + k, a: a(0), b: a(1), d: d}, nil
	case ir.OpSelect:
		op := map[kind]opcode{kInt: opSelI, kFlt: opSelF, kRef: opSelR}[fileOf(t)]
		return instr{op: op, a: a(0), b: a(1), c: a(2), d: d}, nil
	case ir.OpExtendS:
		return instr{op: opMovI, a: a(0), d: d}, nil
	case ir.OpExtendU:
		return instr{op: opExtendU, a: a(0), d: d}, nil
	case ir.OpWrap:
		return instr{op: opWrap, a: a(0), d: d}, nil
	case ir.OpI2F:
		return instr{op: pick4(t, opNop, opNop, opI2F32, opI2F64), a: a(0), d: d}, nil
	case ir.OpF2F:
		return instr{op: pick4(t, opNop, opNop, opF2F32, opMovF), a: a(0), d: d}, nil
	case ir.OpF2I:
		return instr{op: pick4(t, opF2I32, opF2I64, opNop, opNop), a: a(0), d: d}, nil
	case ir.OpBits:
		op := map[ir.Kind]opcode{ir.KF32: opBitsF32I, ir.KI32: opBitsI32F, ir.KF64: opBitsF64I, ir.KI64: opBitsI64F}[v.Args[0].Type.Kind]
		return instr{op: op, a: a(0), d: d}, nil
	case ir.OpCheckBounds:
		return instr{op: opCheckBounds, a: a(0), b: a(1), c: a(2)}, nil
	case ir.OpCheckNull:
		return instr{op: opCheckNull, a: a(0), b: a(1)}, nil
	case ir.OpCheckDivZero:
		return instr{op: opCheckDivZero, a: a(0), b: a(1)}, nil
	case ir.OpCheckOverflow:
		w64 := v.Args[0].Type.Kind == ir.KI64
		var op opcode
		switch ir.ArithKind(v.AuxInt) {
		case ir.ArithAdd:
			op = opCheckOvAdd32
		case ir.ArithSub:
			op = opCheckOvSub32
		case ir.ArithMul:
			op = opCheckOvMul32
		case ir.ArithDivS:
			op = opCheckOvDivS32
		default:
			op = opCheckOvMin32
		}
		if w64 {
			op++
		}
		if op == opCheckOvMin32 || op == opCheckOvMin64 {
			return instr{op: op, a: a(0), c: a(1)}, nil
		}
		return instr{op: op, a: a(0), b: a(1), c: a(2)}, nil
	case ir.OpCheckF2I:
		op := opCheckF2I32
		if v.AuxInt == int64(ir.KI64) {
			op = opCheckF2I64
		}
		return instr{op: op, a: a(0), c: a(1)}, nil
	case ir.OpCheckNarrow:
		return instr{op: opCheckNarrow, a: a(0), c: a(1)}, nil
	case ir.OpRaise:
		return instr{op: opRaise, a: a(0), b: a(1)}, nil
	case ir.OpStmtMark:
		return instr{op: opStmt, imm: v.AuxInt}, nil
	case ir.OpGlobalGet:
		g := c.it.gReg[v.Global]
		return instr{op: opGGetI + opcode(g.k), a: g.i, d: d}, nil
	case ir.OpGlobalSet:
		g := c.it.gReg[v.Global]
		return instr{op: opGSetI + opcode(g.k), a: g.i, b: a(0)}, nil
	case ir.OpCall:
		return instr{op: opCall, fn: c.it.funcs[v.Func.Index], regs: c.regsOf(v.Args), dsts: c.dstsOf(v)}, nil
	case ir.OpCallHost:
		return instr{op: opCallHost, host: c.it.m.Hosts[v.AuxInt], sym: v.Sym, regs: c.regsOf(v.Args), dsts: c.dstsOf(v)}, nil
	case ir.OpExtract:
		src := c.tup[v.Args[0]][v.AuxInt]
		return instr{op: movOp(src.k), a: src.i, d: d}, nil
	case ir.OpStructNew:
		return instr{op: opStructNew, lay: c.it.layoutOf(v.Heap), regs: c.regsOf(v.Args), d: d}, nil
	case ir.OpStructGet:
		f := c.it.layoutOf(v.Heap).fields[v.AuxInt]
		return instr{op: opSGetI + opcode(f.k), a: a(0), b: f.i, d: d}, nil
	case ir.OpStructSet:
		f := c.it.layoutOf(v.Heap).fields[v.AuxInt]
		return instr{op: opSSetI + opcode(f.k), a: a(0), b: f.i, c: a(1)}, nil
	case ir.OpDataNew:
		return instr{op: opDataNew, a: a(0), b: a(1), c: dataClass(v.Heap), d: d}, nil
	case ir.OpDataLen:
		return instr{op: opDataLen, a: a(0), d: d}, nil
	case ir.OpDataGet:
		return instr{op: opDataGet, a: a(0), b: a(1), c: dataClass(v.Heap), d: d}, nil
	case ir.OpDataSet:
		return instr{op: opDataSet, a: a(0), b: a(1), c: a(2), e: dataClass(v.Heap)}, nil
	case ir.OpDataCopy:
		return instr{op: opDataCopy, a: a(0), b: a(1), c: a(2), d: a(3), e: a(4)}, nil
	case ir.OpDataFill:
		return instr{op: opDataFill, a: a(0), b: a(1), c: a(2), d: a(3), e: dataClass(v.Heap)}, nil
	case ir.OpModeCheck:
		return instr{op: opModeCheck, imm: v.AuxInt, d: d}, nil
	case ir.OpModeSet:
		return instr{op: opModeSet, imm: v.AuxInt}, nil
	case ir.OpFuelDec:
		return instr{op: opFuelDec, imm: v.AuxInt, d: d}, nil
	case ir.OpSaveFrame:
		return instr{op: opFrameSave, lay: c.it.layoutOf(v.Heap), regs: c.regsOf(v.Args), imm: v.AuxInt}, nil
	case ir.OpLoadFrame:
		return instr{op: opFrameLoad, lay: c.it.layoutOf(v.Heap), d: d}, nil
	}
	return instr{}, fmt.Errorf("op %s is not executable", v.Op)
}

func (c *compiler) edge(e ir.Edge) edge {
	out := edge{to: e.To}
	dsts := map[reg]bool{}
	for i, a := range e.Args {
		src, dst := c.reg[a], c.reg[e.To.Params[i]]
		if src == dst {
			continue
		}
		out.moves = append(out.moves, move{k: src.k, src: src.i, dst: dst.i})
		dsts[dst] = true
	}
	for _, mv := range out.moves {
		if dsts[reg{mv.k, mv.src}] {
			out.par = true
		}
	}
	return out
}

func (c *compiler) term(b *ir.Block) (instr, error) {
	t := b.Term
	edges := make([]edge, len(t.Succs))
	for i, e := range t.Succs {
		edges[i] = c.edge(e)
	}
	switch t.Kind {
	case ir.TermJump:
		return instr{op: opJump, edges: edges}, nil
	case ir.TermIf:
		return instr{op: opIf, a: c.reg[t.Cond].i, edges: edges}, nil
	case ir.TermSwitch:
		return instr{op: opSwitch, a: c.reg[t.Cond].i, edges: edges}, nil
	case ir.TermDispatch:
		return instr{op: opDispatch, a: c.reg[t.Cond].i, edges: edges}, nil
	case ir.TermReturn:
		return instr{op: opRet, regs: c.regsOf(t.Args)}, nil
	case ir.TermUnreachable:
		return instr{op: opUnreachable}, nil
	}
	return instr{}, fmt.Errorf("block without a terminator")
}
```

- [ ] **Step 6: Implement the executor**

File: `internal/wasbas/interp/exec.go`
```go
package interp

import (
	"math"
	"math/bits"
)

func b2i(b bool) int64 {
	if b {
		return 1
	}
	return 0
}

func (it *interp) takeEdge(fr *frame, e *edge) int {
	if !e.par {
		for _, mv := range e.moves {
			switch mv.k {
			case kInt:
				fr.i[mv.dst] = fr.i[mv.src]
			case kFlt:
				fr.f[mv.dst] = fr.f[mv.src]
			default:
				fr.r[mv.dst] = fr.r[mv.src]
			}
		}
		return int(e.pc)
	}
	ti, tf, tr := it.tmpI[:0], it.tmpF[:0], it.tmpR[:0]
	for _, mv := range e.moves {
		switch mv.k {
		case kInt:
			ti = append(ti, fr.i[mv.src])
		case kFlt:
			tf = append(tf, fr.f[mv.src])
		default:
			tr = append(tr, fr.r[mv.src])
		}
	}
	var ni, nf, nr int
	for _, mv := range e.moves {
		switch mv.k {
		case kInt:
			fr.i[mv.dst] = ti[ni]
			ni++
		case kFlt:
			fr.f[mv.dst] = tf[nf]
			nf++
		default:
			fr.r[mv.dst] = tr[nr]
			nr++
		}
	}
	it.tmpI, it.tmpF, it.tmpR = ti, tf, tr
	return int(e.pc)
}

func addOv64(a, b int64) bool {
	s := a + b
	return (a^s)&(b^s) < 0
}

func subOv64(a, b int64) bool {
	s := a - b
	return (a^b)&(a^s) < 0
}

func mulOv64(a, b int64) bool {
	if a == 0 || b == 0 {
		return false
	}
	if (a == -1 && b == math.MinInt64) || (b == -1 && a == math.MinInt64) {
		return true
	}
	return (a*b)/b != a
}

func fits32(x int64) bool { return x == int64(int32(x)) }

// run executes cf in fr until it returns; results go to caller registers dsts.
func (it *interp) run(cf *cfunc, fr *frame, caller *frame, dsts []reg) {
	code := cf.code
	I, F, R := fr.i, fr.f, fr.r
	maxSteps := it.opts.MaxSteps
	pc := 0
	for {
		in := &code[pc]
		pc++
		it.steps++
		if it.steps > maxSteps {
			it.halt(StopStepLimit, "step limit reached")
		}
		if it.steps&0xFFFF == 0 {
			it.poll()
		}
		switch in.op {
		case opConstI:
			I[in.d] = in.imm
		case opConstF:
			F[in.d] = in.fimm
		case opConstStr:
			R[in.d] = it.strs[in.imm]
		case opConstNull:
			R[in.d] = nil
		case opMovI:
			I[in.d] = I[in.a]
		case opMovF:
			F[in.d] = F[in.a]
		case opMovR:
			R[in.d] = R[in.a]
		case opAddI32:
			I[in.d] = int64(int32(I[in.a] + I[in.b]))
		case opAddI64:
			I[in.d] = I[in.a] + I[in.b]
		case opAddF32:
			x := float32(F[in.a]) + float32(F[in.b])
			F[in.d] = float64(x)
		case opAddF64:
			F[in.d] = float64(F[in.a] + F[in.b])
		case opSubI32:
			I[in.d] = int64(int32(I[in.a] - I[in.b]))
		case opSubI64:
			I[in.d] = I[in.a] - I[in.b]
		case opSubF32:
			x := float32(F[in.a]) - float32(F[in.b])
			F[in.d] = float64(x)
		case opSubF64:
			F[in.d] = float64(F[in.a] - F[in.b])
		case opMulI32:
			I[in.d] = int64(int32(I[in.a]) * int32(I[in.b]))
		case opMulI64:
			I[in.d] = I[in.a] * I[in.b]
		case opMulF32:
			x := float32(F[in.a]) * float32(F[in.b])
			F[in.d] = float64(x)
		case opMulF64:
			F[in.d] = float64(F[in.a] * F[in.b])
		case opNegI32:
			I[in.d] = int64(-int32(I[in.a]))
		case opNegI64:
			I[in.d] = -I[in.a]
		case opNegF:
			F[in.d] = -F[in.a]
		case opDivF32:
			x := float32(F[in.a]) / float32(F[in.b])
			F[in.d] = float64(x)
		case opDivF64:
			F[in.d] = float64(F[in.a] / F[in.b])
		case opDivS32:
			I[in.d] = int64(int32(I[in.a]) / int32(I[in.b]))
		case opDivS64:
			I[in.d] = I[in.a] / I[in.b]
		case opRemS32:
			I[in.d] = int64(int32(I[in.a]) % int32(I[in.b]))
		case opRemS64:
			I[in.d] = I[in.a] % I[in.b]
		case opAnd:
			I[in.d] = I[in.a] & I[in.b]
		case opOr:
			I[in.d] = I[in.a] | I[in.b]
		case opXor:
			I[in.d] = I[in.a] ^ I[in.b]
		case opNot:
			I[in.d] = ^I[in.a]
		case opShl32:
			I[in.d] = int64(int32(I[in.a]) << (uint32(I[in.b]) & 31))
		case opShl64:
			I[in.d] = I[in.a] << (uint64(I[in.b]) & 63)
		case opShrS32:
			I[in.d] = int64(int32(I[in.a]) >> (uint32(I[in.b]) & 31))
		case opShrS64:
			I[in.d] = I[in.a] >> (uint64(I[in.b]) & 63)
		case opShrU32:
			I[in.d] = int64(int32(uint32(I[in.a]) >> (uint32(I[in.b]) & 31)))
		case opShrU64:
			I[in.d] = int64(uint64(I[in.a]) >> (uint64(I[in.b]) & 63))
		case opRotl32:
			I[in.d] = int64(int32(bits.RotateLeft32(uint32(I[in.a]), int(I[in.b]&31))))
		case opRotl64:
			I[in.d] = int64(bits.RotateLeft64(uint64(I[in.a]), int(I[in.b]&63)))
		case opAbsF:
			F[in.d] = math.Abs(F[in.a])
		case opFloorF:
			F[in.d] = math.Floor(F[in.a])
		case opTruncF:
			F[in.d] = math.Trunc(F[in.a])
		case opSqrt32:
			F[in.d] = float64(float32(math.Sqrt(F[in.a])))
		case opSqrt64:
			F[in.d] = math.Sqrt(F[in.a])
		case opEqI:
			I[in.d] = b2i(I[in.a] == I[in.b])
		case opNeI:
			I[in.d] = b2i(I[in.a] != I[in.b])
		case opLtI:
			I[in.d] = b2i(I[in.a] < I[in.b])
		case opLeI:
			I[in.d] = b2i(I[in.a] <= I[in.b])
		case opGtI:
			I[in.d] = b2i(I[in.a] > I[in.b])
		case opGeI:
			I[in.d] = b2i(I[in.a] >= I[in.b])
		case opLtU32:
			I[in.d] = b2i(uint32(I[in.a]) < uint32(I[in.b]))
		case opLeU32:
			I[in.d] = b2i(uint32(I[in.a]) <= uint32(I[in.b]))
		case opGtU32:
			I[in.d] = b2i(uint32(I[in.a]) > uint32(I[in.b]))
		case opGeU32:
			I[in.d] = b2i(uint32(I[in.a]) >= uint32(I[in.b]))
		case opLtU64:
			I[in.d] = b2i(uint64(I[in.a]) < uint64(I[in.b]))
		case opLeU64:
			I[in.d] = b2i(uint64(I[in.a]) <= uint64(I[in.b]))
		case opGtU64:
			I[in.d] = b2i(uint64(I[in.a]) > uint64(I[in.b]))
		case opGeU64:
			I[in.d] = b2i(uint64(I[in.a]) >= uint64(I[in.b]))
		case opEqF:
			I[in.d] = b2i(F[in.a] == F[in.b])
		case opNeF:
			I[in.d] = b2i(F[in.a] != F[in.b])
		case opLtF:
			I[in.d] = b2i(F[in.a] < F[in.b])
		case opLeF:
			I[in.d] = b2i(F[in.a] <= F[in.b])
		case opGtF:
			I[in.d] = b2i(F[in.a] > F[in.b])
		case opGeF:
			I[in.d] = b2i(F[in.a] >= F[in.b])
		case opSelI:
			if I[in.a] != 0 {
				I[in.d] = I[in.b]
			} else {
				I[in.d] = I[in.c]
			}
		case opSelF:
			if I[in.a] != 0 {
				F[in.d] = F[in.b]
			} else {
				F[in.d] = F[in.c]
			}
		case opSelR:
			if I[in.a] != 0 {
				R[in.d] = R[in.b]
			} else {
				R[in.d] = R[in.c]
			}
		case opExtendU:
			I[in.d] = int64(uint32(I[in.a]))
		case opWrap:
			I[in.d] = int64(int32(I[in.a]))
		case opI2F32:
			F[in.d] = float64(float32(I[in.a]))
		case opI2F64:
			F[in.d] = float64(I[in.a])
		case opF2F32:
			F[in.d] = float64(float32(F[in.a]))
		case opF2I32:
			I[in.d] = int64(int32(math.RoundToEven(F[in.a])))
		case opF2I64:
			I[in.d] = int64(math.RoundToEven(F[in.a]))
		case opBitsF32I:
			I[in.d] = int64(int32(math.Float32bits(float32(F[in.a]))))
		case opBitsI32F:
			F[in.d] = float64(math.Float32frombits(uint32(I[in.a])))
		case opBitsF64I:
			I[in.d] = int64(math.Float64bits(F[in.a]))
		case opBitsI64F:
			F[in.d] = math.Float64frombits(uint64(I[in.a]))
		case opCheckBounds:
			if uint32(I[in.a]) >= uint32(I[in.b]) {
				it.raise(9, int(I[in.c]))
			}
		case opCheckNull:
			if R[in.a] == nil {
				it.raise(91, int(I[in.b]))
			}
		case opCheckDivZero:
			if I[in.a] == 0 {
				it.raise(11, int(I[in.b]))
			}
		case opCheckOvAdd32:
			if !fits32(I[in.a] + I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvAdd64:
			if addOv64(I[in.a], I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvSub32:
			if !fits32(I[in.a] - I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvSub64:
			if subOv64(I[in.a], I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMul32:
			if !fits32(I[in.a] * I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMul64:
			if mulOv64(I[in.a], I[in.b]) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvDivS32:
			if I[in.a] == math.MinInt32 && I[in.b] == -1 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvDivS64:
			if I[in.a] == math.MinInt64 && I[in.b] == -1 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMin32:
			if I[in.a] == math.MinInt32 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckOvMin64:
			if I[in.a] == math.MinInt64 {
				it.raise(6, int(I[in.c]))
			}
		case opCheckF2I32:
			if x := F[in.a]; !(x >= -2147483648.5 && x < 2147483647.5) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckF2I64:
			if x := F[in.a]; !(x >= -9223372036854775808.0 && x < 9223372036854775808.0) {
				it.raise(6, int(I[in.c]))
			}
		case opCheckNarrow:
			if !fits32(I[in.a]) {
				it.raise(6, int(I[in.c]))
			}
		case opRaise:
			it.raise(int(I[in.a]), int(I[in.b]))
		case opStmt:
			it.stmt = int(in.imm)
		case opGGetI:
			I[in.d] = it.gI[in.a]
		case opGGetF:
			F[in.d] = it.gF[in.a]
		case opGGetR:
			R[in.d] = it.gR[in.a]
		case opGSetI:
			it.gI[in.a] = I[in.b]
		case opGSetF:
			it.gF[in.a] = F[in.b]
		case opGSetR:
			it.gR[in.a] = R[in.b]
		case opCall:
			if it.depth >= it.opts.MaxDepth {
				it.raise(28, -1)
			}
			callee := in.fn
			nf := newFrame(callee)
			for i, r := range in.regs {
				p := callee.params[i]
				switch r.k {
				case kInt:
					nf.i[p.i] = I[r.i]
				case kFlt:
					nf.f[p.i] = F[r.i]
				default:
					nf.r[p.i] = R[r.i]
				}
			}
			it.depth++
			it.run(callee, nf, fr, in.dsts)
			it.depth--
		case opCallHost:
			args := make([]any, len(in.regs))
			for i, r := range in.regs {
				args[i] = getAny(fr, r)
			}
			it.commands[in.sym]++
			if it.host == nil {
				it.halt(StopInternal, "no host bound for "+in.sym)
			}
			res := it.host(it, in.host, args)
			for i, r := range in.dsts {
				setAny(fr, r, res[i])
			}
		case opStructNew:
			o := it.newStruct(in.lay)
			for i, r := range in.regs {
				f := in.lay.fields[i]
				switch f.k {
				case kInt:
					o.i[f.i] = I[r.i]
				case kFlt:
					o.f[f.i] = F[r.i]
				default:
					o.r[f.i] = R[r.i]
				}
			}
			R[in.d] = o
		case opSGetI:
			I[in.d] = R[in.a].(*structObj).i[in.b]
		case opSGetF:
			F[in.d] = R[in.a].(*structObj).f[in.b]
		case opSGetR:
			R[in.d] = R[in.a].(*structObj).r[in.b]
		case opSSetI:
			R[in.a].(*structObj).i[in.b] = I[in.c]
		case opSSetF:
			R[in.a].(*structObj).f[in.b] = F[in.c]
		case opSSetR:
			R[in.a].(*structObj).r[in.b] = R[in.c]
		case opDataNew:
			n := I[in.a]
			switch in.c {
			case dataFlt:
				R[in.d] = it.newData(in.c, n, 0, F[in.b], nil)
			case dataRef:
				R[in.d] = it.newData(in.c, n, 0, 0, R[in.b])
			default:
				R[in.d] = it.newData(in.c, n, I[in.b], 0, nil)
			}
		case opDataLen:
			switch o := R[in.a].(type) {
			case *strObj:
				I[in.d] = int64(len(o.u))
			case *intData:
				I[in.d] = int64(len(o.v))
			case *fltData:
				I[in.d] = int64(len(o.v))
			case *refData:
				I[in.d] = int64(len(o.v))
			default:
				it.halt(StopInternal, "data.len on a non-data value")
			}
		case opDataGet:
			idx := I[in.b]
			switch o := R[in.a].(type) {
			case *strObj:
				I[in.d] = int64(o.u[idx])
			case *intData:
				I[in.d] = o.v[idx]
			case *fltData:
				F[in.d] = o.v[idx]
			case *refData:
				R[in.d] = o.v[idx]
			default:
				it.halt(StopInternal, "data.get on a non-data value")
			}
		case opDataSet:
			idx := I[in.b]
			switch o := R[in.a].(type) {
			case *strObj:
				o.u[idx] = uint16(I[in.c])
			case *intData:
				o.v[idx] = I[in.c]
			case *fltData:
				o.v[idx] = F[in.c]
			case *refData:
				o.v[idx] = R[in.c]
			default:
				it.halt(StopInternal, "data.set on a non-data value")
			}
		case opDataCopy:
			di, si, n := I[in.b], I[in.d], I[in.e]
			switch dst := R[in.a].(type) {
			case *strObj:
				copy(dst.u[di:di+n], R[in.c].(*strObj).u[si:si+n])
			case *intData:
				copy(dst.v[di:di+n], R[in.c].(*intData).v[si:si+n])
			case *fltData:
				copy(dst.v[di:di+n], R[in.c].(*fltData).v[si:si+n])
			case *refData:
				copy(dst.v[di:di+n], R[in.c].(*refData).v[si:si+n])
			default:
				it.halt(StopInternal, "data.copy on a non-data value")
			}
		case opDataFill:
			i0, n := I[in.b], I[in.d]
			switch o := R[in.a].(type) {
			case *strObj:
				for k := i0; k < i0+n; k++ {
					o.u[k] = uint16(I[in.c])
				}
			case *intData:
				for k := i0; k < i0+n; k++ {
					o.v[k] = I[in.c]
				}
			case *fltData:
				for k := i0; k < i0+n; k++ {
					o.v[k] = F[in.c]
				}
			case *refData:
				for k := i0; k < i0+n; k++ {
					o.v[k] = R[in.c]
				}
			default:
				it.halt(StopInternal, "data.fill on a non-data value")
			}
		case opModeCheck:
			I[in.d] = b2i(it.mode == in.imm)
		case opModeSet:
			it.mode = in.imm
		case opFuelDec:
			it.fuel = int64(int32(it.fuel - in.imm))
			I[in.d] = b2i(it.fuel < 0)
		case opFrameSave:
			o := it.newStruct(in.lay)
			o.i[in.lay.fields[0].i] = in.imm
			for i, r := range in.regs {
				f := in.lay.fields[i+1]
				switch f.k {
				case kInt:
					o.i[f.i] = I[r.i]
				case kFlt:
					o.f[f.i] = F[r.i]
				default:
					o.r[f.i] = R[r.i]
				}
			}
			it.cont = append(it.cont, o)
		case opFrameLoad:
			n := len(it.cont)
			if n == 0 {
				it.halt(StopInternal, "frame.load on an empty continuation stack")
			}
			o := it.cont[n-1]
			it.cont = it.cont[:n-1]
			if o.l.h != in.lay.h {
				it.halt(StopInternal, "frame.load found $"+o.l.h.Name+", want $"+in.lay.h.Name)
			}
			R[in.d] = o
		case opJump:
			pc = it.takeEdge(fr, &in.edges[0])
		case opIf:
			if I[in.a] != 0 {
				pc = it.takeEdge(fr, &in.edges[0])
			} else {
				pc = it.takeEdge(fr, &in.edges[1])
			}
		case opSwitch:
			k := I[in.a]
			last := int64(len(in.edges) - 1)
			if k < 0 || k >= last {
				k = last
			}
			pc = it.takeEdge(fr, &in.edges[k])
		case opDispatch:
			k := I[in.a]
			if k < 0 || k >= int64(len(in.edges)) {
				it.halt(StopInternal, "dispatch state out of range")
			}
			pc = it.takeEdge(fr, &in.edges[k])
		case opRet:
			for i, r := range in.regs {
				dst := dsts[i]
				switch r.k {
				case kInt:
					caller.i[dst.i] = I[r.i]
				case kFlt:
					caller.f[dst.i] = F[r.i]
				default:
					caller.r[dst.i] = R[r.i]
				}
			}
			return
		case opUnreachable:
			it.halt(StopInternal, "unreachable executed in "+cf.f.Name)
		default:
			it.halt(StopInternal, "unknown interpreter opcode")
		}
	}
}
```

- [ ] **Step 7: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/interp
go vet ./internal/wasbas/interp/
go test ./internal/wasbas/interp/ -count=1
```

Expected: no gofmt/vet output, then `ok  	aurago/internal/wasbas/interp`.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): interpreter core with register code, heap and limits" -- internal/wasbas/interp/interp.go internal/wasbas/interp/heap.go internal/wasbas/interp/compile.go internal/wasbas/interp/exec.go internal/wasbas/interp/interp_test.go
```

### Task B8: Go host machine, screen model and `interp.Run` for L0/L1

**Files:**
- Create: `internal/wasbas/host/screen.go`
- Create: `internal/wasbas/host/machine.go`
- Test: `internal/wasbas/host/screen_test.go`
- Modify (full rewrite): `internal/wasbas/host/host_test.go`
- Create: `internal/wasbas/interp/hostcall.go`
- Modify (full rewrite): `internal/wasbas/rtlib/rtlib_test.go`

**Design notes:**
- **Screen.** `Screen` is the §6.5 grid.
- **Machine.** `Machine` adds the §4.7 state: the stdout stream (kept as UTF-16, converted with lone surrogates → U+FFFD), the virtual clock, the stdin lines, the key queue and the touched flag.
- **Output limit.** It is counted in UTF-8 bytes per code unit: a surrogate unit counts 2.
- **Pure imports.** Math, `fmt_*` and `parse_f64` are exposed as plain functions, so `interp` never needs `numfmt` directly.
- **`hostcall.go`.** It binds a machine to an interpreter and adds the exported `Run`. In this task, L0/L1 run suspending imports synchronously, and an L2 module stops with `internal_error`. Task B13 rewrites `hostcall.go` with the suspend protocol and adds `l2.go`.
- **rtlib tests.** `rtlib_test.go` keeps every B6 structural test and adds behaviour tests that run rtlib functions through `interp.Run`. That also covers `hostcall.go` (print, fmt, math, `rt_error`, `end`, input).

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/host/screen_test.go`
```go
package host

import (
	"strings"
	"testing"
)

func TestScreenWrapScrollAndControls(t *testing.T) {
	cases := []struct {
		name string
		text string
		want string
	}{
		{"wrap", strings.Repeat("x", 80) + "y", strings.Repeat("x", 80) + "\ny\n"},
		{"rest at W+1", strings.Repeat("x", 80) + "\nz", strings.Repeat("x", 80) + "\nz\n"},
		{"scroll", "top" + strings.Repeat("\n", 25) + "z", strings.Repeat("\n", 24) + "z\n"},
		{"tab", "a\tb", "a       b\n"},
		{"cr", "abc\rX", "Xbc\n"},
		{"control", string(rune(1)) + "a", " a\n"},
		{"empty", "\n\n", ""},
	}
	for _, c := range cases {
		s := NewScreen()
		s.Print(UTF16(c.text))
		if got := s.Render(); got != c.want {
			t.Errorf("%s: Render = %q, want %q", c.name, got, c.want)
		}
	}
}

func TestScreenZoneText(t *testing.T) {
	s := NewScreen()
	for _, c := range []struct{ col, n int }{{1, 14}, {3, 12}, {15, 14}, {57, 14}, {66, 5}, {71, -1}, {81, -1}} {
		s.Col = c.col
		z := s.ZoneText()
		if c.n < 0 {
			if len(z) != 1 || z[0] != '\n' {
				t.Errorf("col %d: zone %q, want newline", c.col, UTF8(z))
			}
			continue
		}
		if len(z) != c.n || strings.Trim(UTF8(z), " ") != "" {
			t.Errorf("col %d: zone %q, want %d spaces", c.col, UTF8(z), c.n)
		}
	}
}

func TestScreenResizeAndClear(t *testing.T) {
	s := NewScreen()
	s.Print(UTF16("hi"))
	s.Resize(40, 50)
	if s.W != 40 || s.H != 50 || s.Row != 1 || s.Col != 1 || s.Render() != "" {
		t.Fatalf("after Resize: %dx%d at %d,%d render %q", s.W, s.H, s.Row, s.Col, s.Render())
	}
	s.Print(UTF16(strings.Repeat("y", 41)))
	if got := s.Render(); got != strings.Repeat("y", 40)+"\ny\n" {
		t.Fatalf("40-column wrap = %q", got)
	}
	s.Clear()
	if s.Render() != "" || s.Row != 1 || s.Col != 1 {
		t.Fatal("Clear must blank the grid and home the cursor")
	}
}
```

File: `internal/wasbas/host/host_test.go`
```go
package host

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
)

func TestRegistryTable(t *testing.T) {
	want := []string{"print_str", "print_zone", "cls", "locate", "color", "width", "input_line", "inkey", "sleep", "timer", "slice", "rt_error", "end", "math_sin", "math_cos", "math_tan", "math_atan", "math_exp", "math_log", "math_pow", "fmt_f64", "fmt_f32", "parse_f64", "res_i32", "res_f64", "res_str"}
	if len(Registry) != len(want) {
		t.Fatalf("Registry has %d rows, want %d", len(Registry), len(want))
	}
	for i, imp := range Registry {
		if imp.Module != "wb" || imp.Name != want[i] || imp.Phase != 1 || imp.Doc == "" {
			t.Errorf("row %d = %+v", i+1, imp)
		}
		errc := i == 3 || i == 4 || i == 5
		noret := i == 11 || i == 12
		susp := i == 6 || i == 8 || i == 10
		if imp.ErrCode != errc || imp.NoReturn != noret || imp.Suspends != susp {
			t.Errorf("row %d (%s): flags ErrCode=%v NoReturn=%v Suspends=%v", i+1, imp.Name, imp.ErrCode, imp.NoReturn, imp.Suspends)
		}
		if (i <= 7) != (imp.JSFile == "console.js") || (i > 7 && imp.JSFile != "core.js") {
			t.Errorf("row %d (%s): JSFile %q", i+1, imp.Name, imp.JSFile)
		}
		if (imp.Fetch != "") != (i == 6) {
			t.Errorf("row %d (%s): Fetch %q", i+1, imp.Name, imp.Fetch)
		}
	}
	if Registry[6].Fetch != "res_str" || len(Registry[6].Results) != 1 || Registry[6].Results[0] != VStr {
		t.Error("input_line must return VStr through res_str")
	}
	if len(Registry[19].Params) != 2 || Registry[22].Params[0] != VStr || Registry[21].Params[0] != VF32 {
		t.Error("math_pow/parse_f64/fmt_f32 signatures")
	}
}

func TestLookupAndUse(t *testing.T) {
	imp, ok := Lookup("wb.input_line")
	if !ok || !imp.Suspends {
		t.Fatal("Lookup(wb.input_line)")
	}
	if _, ok := Lookup("wb.nope"); ok {
		t.Fatal("Lookup must reject unknown names")
	}
	m := ir.NewModule("t")
	h := Use(m, "wb.parse_f64")
	if h.Index != 0 || h.Registry != 22 || len(h.Params) != 1 || !h.Params[0].Equal(ir.Ref(m.StrType())) || !h.Results[0].Equal(ir.F64) || h.FullName() != "wb.parse_f64" {
		t.Fatalf("Use(parse_f64) = %+v", h)
	}
	if Use(m, "wb.parse_f64") != h || len(m.Hosts) != 1 {
		t.Fatal("Use must reuse an existing import")
	}
	l := Use(m, "wb.locate")
	if l.Index != 1 || !l.ErrCode || len(l.Params) != 2 || !l.Results[0].Equal(ir.I32) {
		t.Fatalf("Use(locate) = %+v", l)
	}
	in := Use(m, "wb.input_line")
	if !in.Suspends || in.Fetch != "res_str" {
		t.Fatalf("Use(input_line) = %+v", in)
	}
	defer func() {
		if recover() == nil {
			t.Error("Use of an unknown import must panic")
		}
	}()
	Use(m, "wb.nope")
}

func TestMachineStreamAndZones(t *testing.T) {
	m := NewMachine(MachineOptions{})
	for _, err := range []error{m.Print(UTF16("ab")), m.PrintZone(), m.Print(UTF16("c\n")), m.Print([]uint16{0xD800, 'x'})} {
		if err != nil {
			t.Fatal(err)
		}
	}
	want := "ab" + strings.Repeat(" ", 12) + "c\n" + string(rune(0xFFFD)) + "x"
	if got := m.Stdout(); got != want {
		t.Fatalf("Stdout = %q, want %q", got, want)
	}
	if got := m.Screen.Render(); got != want+"\n" {
		t.Fatalf("Render = %q", got)
	}
	if m.Touched {
		t.Fatal("printing must not set Touched")
	}
}

func TestMachineScreenOps(t *testing.T) {
	m := NewMachine(MachineOptions{})
	s := m.Screen
	if rc := m.Locate(3, 5); rc != 0 || s.Row != 3 || s.Col != 5 {
		t.Fatalf("Locate(3,5) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Locate(26, -1); rc != 5 || s.Row != 3 || s.Col != 5 {
		t.Fatalf("Locate(26,-1) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Locate(-1, 80); rc != 0 || s.Row != 3 || s.Col != 80 {
		t.Fatalf("Locate(-1,80) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Color(16, 0); rc != 5 || s.FG != 7 {
		t.Fatalf("Color(16,0) = %d fg %d", rc, s.FG)
	}
	if rc := m.Color(15, -1); rc != 0 || s.FG != 15 || s.BG != 0 {
		t.Fatalf("Color(15,-1) = %d fg %d bg %d", rc, s.FG, s.BG)
	}
	if rc := m.Width(60, -1); rc != 5 || s.W != 80 {
		t.Fatalf("Width(60) = %d w %d", rc, s.W)
	}
	if rc := m.Width(40, -1); rc != 0 || s.W != 40 || s.H != 25 || s.Row != 1 || s.Col != 1 {
		t.Fatalf("Width(40) = %d: %dx%d at %d,%d", rc, s.W, s.H, s.Row, s.Col)
	}
	if rc := m.Width(80, 43); rc != 0 || s.W != 80 || s.H != 43 {
		t.Fatalf("Width(80,43) = %d: %dx%d", rc, s.W, s.H)
	}
	if rc := m.Width(80, 30); rc != 5 || s.H != 43 {
		t.Fatalf("Width(80,30) = %d", rc)
	}
	if err := m.Print(UTF16("x")); err != nil {
		t.Fatal(err)
	}
	m.Cls()
	if !m.Touched || s.Render() != "" || m.Stdout() != "x" {
		t.Fatalf("Cls: touched %v render %q stdout %q", m.Touched, s.Render(), m.Stdout())
	}
}

func TestMachineInputKeysClock(t *testing.T) {
	m := NewMachine(MachineOptions{Stdin: []string{"hello"}, Keys: "ab", StartMs: 1000})
	line, err := m.ReadLine()
	if err != nil || UTF8(line) != "hello" || m.Stdout() != "hello\n" {
		t.Fatalf("ReadLine = %q, %v; stdout %q", UTF8(line), err, m.Stdout())
	}
	if _, err := m.ReadLine(); err != ErrInputExhausted {
		t.Fatalf("second ReadLine error = %v", err)
	}
	var keys []string
	for i := 0; i < 3; i++ {
		keys = append(keys, UTF8(m.InKey()))
	}
	if strings.Join(keys, ",") != "a,b," {
		t.Fatalf("keys = %q", keys)
	}
	m.Sleep(250)
	m.Sleep(-1)
	if m.ClockMs != 1250 || m.Timer() != 1.25 {
		t.Fatalf("clock %d timer %v", m.ClockMs, m.Timer())
	}
}

func TestMachineOutputLimit(t *testing.T) {
	m := NewMachine(MachineOptions{MaxOutput: 4})
	if err := m.Print(UTF16("abc")); err != nil {
		t.Fatal(err)
	}
	if err := m.Print(UTF16("de")); err != ErrOutputLimit {
		t.Fatalf("error = %v, want ErrOutputLimit", err)
	}
	if m.Stdout() != "abc" {
		t.Fatalf("stdout = %q", m.Stdout())
	}
}

func TestPureImports(t *testing.T) {
	if MathF64(IdxMathPow, 2, 10) != 1024 || MathF64(IdxMathSin, 0, 0) != 0 || MathF64(IdxMathExp, 0, 0) != 1 {
		t.Error("MathF64")
	}
	if UTF8(FormatF64(0.1)) != "0.1" || UTF8(FormatF32(float64(float32(1)/3))) != "0.33333334" || ParseF64(UTF16("12.5")) != 12.5 {
		t.Error("FormatF64/FormatF32/ParseF64")
	}
}
```

File: `internal/wasbas/rtlib/rtlib_test.go`
```go
package rtlib

import (
	"context"
	"math"
	"math/bits"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/numfmt"
)

var frozen = [][2]string{
	{"rt_str_concat", "ss>s"}, {"rt_str_eq", "ss>i"}, {"rt_str_cmp", "ss>i"}, {"rt_str_mid2", "sii>s"},
	{"rt_str_mid3", "siii>s"}, {"rt_str_left", "sii>s"}, {"rt_str_right", "sii>s"}, {"rt_str_instr2", "ss>i"},
	{"rt_str_instr3", "issi>i"}, {"rt_str_ucase", "s>s"}, {"rt_str_lcase", "s>s"}, {"rt_str_trim", "s>s"},
	{"rt_str_ltrim", "s>s"}, {"rt_str_rtrim", "s>s"}, {"rt_str_chr", "ii>s"}, {"rt_str_asc", "si>i"},
	{"rt_str_string_n", "iii>s"}, {"rt_str_string_s", "isi>s"}, {"rt_str_space", "ii>s"}, {"rt_str_replace", "sss>s"},
	{"rt_str_i32", "i>s"}, {"rt_str_i64", "l>s"}, {"rt_str_bool", "i>s"}, {"rt_str_print_num", "s>s"},
	{"rt_input_field", "si>s"}, {"rt_rnd", ">d"}, {"rt_rnd_arg", "d>d"}, {"rt_rnd_seed", "d>"},
	{"rt_randomize_timer", ">"}, {"rt_pow", "dd>d"}, {"rt_sqr", "di>d"}, {"rt_log", "di>d"},
	{"rt_read_num", "i>d"}, {"rt_read_str", "i>s"}, {"rt_restore", "i>"},
}

func moduleWith(names ...string) *ir.Module {
	m := ir.NewModule("rt")
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	for _, n := range names {
		Require(m, n)
	}
	return m
}

func sameTypes(a, b []ir.Type) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !a[i].Equal(b[i]) {
			return false
		}
	}
	return true
}

func TestEveryFunctionVerifies(t *testing.T) {
	for _, name := range Names() {
		m := moduleWith(name)
		if err := ir.Verify(m); err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		f := m.FuncByName("$" + name)
		if f == nil || f.Kind != ir.FuncRtlib {
			t.Errorf("%s: function missing or wrong kind", name)
		}
		for _, fn := range m.Funcs {
			for _, b := range fn.Blocks {
				for _, v := range b.Values {
					if v.Op == ir.OpStmtMark {
						t.Errorf("%s: %s contains a stmt op (P0-30)", name, fn.Name)
					}
				}
			}
		}
	}
}

func TestFrozenSignatures(t *testing.T) {
	registered := map[string]bool{}
	for _, n := range Names() {
		registered[n] = true
	}
	for _, e := range frozen {
		name, sig := e[0], e[1]
		if !registered[name] {
			t.Errorf("%s is not registered", name)
			continue
		}
		m := moduleWith(name)
		f := m.FuncByName("$" + name)
		wp, wr := parseSig(m, sig)
		if !sameTypes(f.Params, wp) || !sameTypes(f.Results, wr) {
			t.Errorf("%s: signature (%v) -> (%v), want %s", name, f.Params, f.Results, sig)
		}
	}
	for _, internal := range []string{"rt_str_instr_at", "rt_rng_next", "rt_arr_dim", "rt_arr_mul"} {
		if !registered[internal] {
			t.Errorf("internal helper %s is not registered", internal)
		}
	}
}

func TestGlobalsAndImports(t *testing.T) {
	m := moduleWith("rt_rnd_arg", "rt_randomize_timer", "rt_read_num", "rt_read_str", "rt_restore", "rt_log", "rt_pow")
	want := map[string]string{"$rt_rng0": "i32", "$rt_rng1": "i32", "$rt_rng2": "i32", "$rt_rng3": "i32", "$rt_rnd_last": "f64", "$rt_data_kind": "ref $data_i32", "$rt_data_num": "ref $data_f64", "$rt_data_str": "ref $data_str", "$rt_data_pos": "i32"}
	got := map[string]string{}
	for _, g := range m.Globals {
		got[g.Name] = g.Type.String()
	}
	for name, ty := range want {
		if got[name] != ty {
			t.Errorf("global %s = %q, want %q", name, got[name], ty)
		}
	}
	hosts := map[string]bool{}
	for _, h := range m.Hosts {
		hosts[h.FullName()] = true
	}
	for _, h := range []string{"wb.timer", "wb.math_log", "wb.math_pow"} {
		if !hosts[h] {
			t.Errorf("import %s missing", h)
		}
	}
	kind, num, str, pos := DataGlobals(m)
	if kind.Name != "$rt_data_kind" || num.Name != "$rt_data_num" || str.Name != "$rt_data_str" || pos.Name != "$rt_data_pos" {
		t.Error("DataGlobals must return the existing globals")
	}
	if err := ir.Verify(m); err != nil {
		t.Fatal(err)
	}
}

func TestRequireIdempotentAndUnknown(t *testing.T) {
	m := moduleWith()
	a := Require(m, "rt_str_replace")
	if Require(m, "rt_str_replace") != a {
		t.Fatal("Require must return the existing function")
	}
	n := 0
	for _, f := range m.Funcs {
		if f.Name == "$rt_str_instr_at" {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("dependency $rt_str_instr_at added %d times", n)
	}
	defer func() {
		if recover() == nil {
			t.Error("Require of an unknown name must panic")
		}
	}()
	Require(m, "rt_nope")
}

// prog builds a $main that calls rtlib functions and prints their results.
type prog struct {
	m *ir.Module
	b *ir.Block
}

func newProg() *prog {
	m := ir.NewModule("rt")
	m.AddFile("t.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 7, Col: 3, EndLine: 7, EndCol: 9})
	return &prog{m: m, b: m.NewFunc("$main", ir.FuncMain, nil, nil).Entry()}
}

func (p *prog) str(s string) *ir.Value {
	v := p.b.NewValue(ir.OpConstStr, ir.Ref(p.m.StrType()))
	v.AuxInt = int64(p.m.AddString(host.UTF16(s)))
	return v
}

func (p *prog) i32(n int64) *ir.Value {
	v := p.b.NewValue(ir.OpConstI32, ir.I32)
	v.AuxInt = n
	return v
}

func (p *prog) i64(n int64) *ir.Value {
	v := p.b.NewValue(ir.OpConstI64, ir.I64)
	v.AuxInt = n
	return v
}

func (p *prog) f64(x float64) *ir.Value {
	v := p.b.NewValue(ir.OpConstF64, ir.F64)
	v.AuxF = x
	return v
}

func (p *prog) call(name string, args ...*ir.Value) *ir.Value {
	f := Require(p.m, name)
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := p.b.NewValue(ir.OpCall, t, args...)
	v.Func = f
	return v
}

func (p *prog) imp(name string, args ...*ir.Value) *ir.Value {
	h := host.Use(p.m, name)
	t := ir.Void
	if len(h.Results) == 1 {
		t = h.Results[0]
	}
	v := p.b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// out prints v and a "|": strings as they are, i32 through rt_str_i32, f64 through wb.fmt_f64.
func (p *prog) out(v *ir.Value) {
	switch v.Type.Kind {
	case ir.KI32:
		v = p.call("rt_str_i32", v)
	case ir.KF64:
		v = p.imp("wb.fmt_f64", v)
	}
	p.imp("wb.print_str", v)
	p.imp("wb.print_str", p.str("|"))
}

func (p *prog) run(t *testing.T, o interp.Options) interp.Result {
	t.Helper()
	if p.b.Term.Kind == ir.TermNone {
		p.b.SetReturn()
	}
	if err := ir.Verify(p.m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	return interp.Run(context.Background(), p.m, o)
}

func expectDone(t *testing.T, r interp.Result, want []string) {
	t.Helper()
	if r.Stop != interp.StopDone {
		t.Fatalf("stop %s: error %+v internal %q", r.Stop, r.Error, r.Internal)
	}
	if w := strings.Join(want, "|") + "|"; r.Stdout != w {
		t.Fatalf("stdout\n got %q\nwant %q", r.Stdout, w)
	}
}

func TestStringFunctionsRun(t *testing.T) {
	p := newProg()
	s, i := p.str, p.i32
	st := i(0)
	var want []string
	add := func(v *ir.Value, w string) {
		p.out(v)
		want = append(want, w)
	}
	add(p.call("rt_str_concat", s("ab"), s("cd")), "abcd")
	add(p.call("rt_str_mid3", s("Hello"), i(2), i(3), st), "ell")
	add(p.call("rt_str_mid2", s("Hello"), i(9), st), "")
	add(p.call("rt_str_left", s("abc"), i(5), st), "abc")
	add(p.call("rt_str_right", s("abcdef"), i(2), st), "ef")
	add(p.call("rt_str_instr2", s("abcabc"), s("ca")), "3")
	add(p.call("rt_str_instr3", i(4), s("abcabc"), s("bc"), st), "5")
	add(p.call("rt_str_ucase", s("aä z")), "AÄ Z")
	add(p.call("rt_str_lcase", s("ÀB")), "àb")
	add(p.call("rt_str_trim", s("  x y  ")), "x y")
	add(p.call("rt_str_ltrim", s("  x ")), "x ")
	add(p.call("rt_str_rtrim", s(" x  ")), " x")
	add(p.call("rt_str_chr", i(65), st), "A")
	add(p.call("rt_str_asc", s("a"), st), "97")
	add(p.call("rt_str_string_n", i(3), i(42), st), "***")
	add(p.call("rt_str_string_s", i(2), s("xy"), st), "xx")
	add(p.call("rt_str_space", i(2), st), "  ")
	add(p.call("rt_str_replace", s("aaa"), s("aa"), s("b")), "ba")
	add(p.call("rt_str_replace", s("abc"), s(""), s("x")), "abc")
	add(p.call("rt_str_eq", s("ab"), s("ab")), "1")
	add(p.call("rt_str_cmp", s("a"), s("b")), "-1")
	add(p.call("rt_str_cmp", s("b"), s("ab")), "1")
	add(i(-42), "-42")
	add(p.call("rt_str_i64", p.i64(math.MinInt64)), "-9223372036854775808")
	add(p.call("rt_str_bool", i(-1)), "True")
	add(p.call("rt_str_bool", i(0)), "False")
	add(p.call("rt_str_print_num", s("5")), " 5")
	add(p.call("rt_str_print_num", s("-5")), "-5")
	line := s(` a ,"b,c",7`)
	for k, w := range []string{"a", "b,c", "7", ""} {
		add(p.call("rt_input_field", line, i(int64(k))), w)
	}
	expectDone(t, p.run(t, interp.Options{}), want)
}

// refRnd is the exact RNG of Part 0 §4.9 (splitmix64 seeding, xoshiro128**).
func refRnd(seed float64, n int) []float64 {
	z := math.Float64bits(seed)
	split := func() uint64 {
		z += 0x9E3779B97F4A7C15
		r := z
		r = (r ^ (r >> 30)) * 0xBF58476D1CE4E5B9
		r = (r ^ (r >> 27)) * 0x94D049BB133111EB
		return r ^ (r >> 31)
	}
	a, b := split(), split()
	s := [4]uint32{uint32(a), uint32(a >> 32), uint32(b), uint32(b >> 32)}
	if s == [4]uint32{} {
		s[0] = 1
	}
	out := make([]float64, n)
	for i := range out {
		res := bits.RotateLeft32(s[1]*5, 7) * 9
		t := s[1] << 9
		s[2] ^= s[0]
		s[3] ^= s[1]
		s[1] ^= s[2]
		s[0] ^= s[3]
		s[2] ^= t
		s[3] = bits.RotateLeft32(s[3], 11)
		out[i] = float64(res) * (1.0 / 4294967296.0)
	}
	return out
}

func TestNumbersAndRNGRun(t *testing.T) {
	p := newProg()
	f, st := p.f64, p.i32(0)
	want := []string{"1024", "0.25", "1.4142135623730951", "4", "0"}
	p.out(p.call("rt_pow", f(2), f(10)))
	p.out(p.call("rt_pow", f(2), f(-2)))
	p.out(p.call("rt_pow", f(2), f(0.5)))
	p.out(p.call("rt_sqr", f(16), st))
	p.out(p.call("rt_log", f(1), st))
	p.call("rt_rnd_seed", f(0))
	ref := refRnd(0, 3)
	for _, x := range ref {
		p.out(p.call("rt_rnd"))
		want = append(want, numfmt.FormatDouble(x))
	}
	p.out(p.call("rt_rnd_arg", f(0)))
	want = append(want, numfmt.FormatDouble(ref[2]))
	p.out(p.call("rt_rnd_arg", f(-3)))
	want = append(want, numfmt.FormatDouble(refRnd(-3, 1)[0]))
	expectDone(t, p.run(t, interp.Options{}), want)
}

func TestRaisingFunctionsRun(t *testing.T) {
	cases := []struct {
		name  string
		build func(p *prog)
	}{
		{"mid2 start 0", func(p *prog) { p.call("rt_str_mid2", p.str("abc"), p.i32(0), p.i32(0)) }},
		{"chr range", func(p *prog) { p.call("rt_str_chr", p.i32(70000), p.i32(0)) }},
		{"asc empty", func(p *prog) { p.call("rt_str_asc", p.str(""), p.i32(0)) }},
		{"space negative", func(p *prog) { p.call("rt_str_space", p.i32(-1), p.i32(0)) }},
		{"sqr negative", func(p *prog) { p.call("rt_sqr", p.f64(-1), p.i32(0)) }},
		{"log zero", func(p *prog) { p.call("rt_log", p.f64(0), p.i32(0)) }},
	}
	for _, c := range cases {
		p := newProg()
		p.out(p.str("before"))
		c.build(p)
		p.out(p.str("after"))
		r := p.run(t, interp.Options{})
		e := r.Error
		if r.Stop != interp.StopError || e == nil || e.Number != 5 || e.Stmt != 0 || e.Line != 7 || e.Col != 3 || e.Message != "Illegal function call" || r.Stdout != "before|" {
			t.Errorf("%s: stop %s error %+v stdout %q", c.name, r.Stop, e, r.Stdout)
		}
	}
}

func TestEndInputAndLimitsRun(t *testing.T) {
	p := newProg()
	p.out(p.str("x"))
	p.imp("wb.end", p.i32(3))
	p.b.SetUnreachable()
	r := p.run(t, interp.Options{})
	if r.Stop != interp.StopDone || r.ExitCode != 3 || r.Stdout != "x|" || r.Screen != "x|\n" || r.ScreenTouched || r.Commands["wb.end"] != 1 || r.Commands["wb.print_str"] != 2 || r.Steps == 0 {
		t.Fatalf("end: %+v", r)
	}
	p = newProg()
	p.out(p.imp("wb.input_line"))
	p.out(p.imp("wb.input_line"))
	r = p.run(t, interp.Options{Stdin: []string{"hi"}})
	if r.Stop != interp.StopInputExhausted || r.Stdout != "hi\nhi|" {
		t.Fatalf("input: stop %s stdout %q", r.Stop, r.Stdout)
	}
	p = newProg()
	p.out(p.str("abcd"))
	r = p.run(t, interp.Options{MaxOutput: 3})
	if r.Stop != interp.StopOutputLimit || r.Stdout != "" {
		t.Fatalf("output limit: stop %s stdout %q", r.Stop, r.Stdout)
	}
	p = newProg()
	p.imp("wb.sleep", p.i32(1500))
	p.out(p.imp("wb.timer"))
	r = p.run(t, interp.Options{StartMs: 500})
	if r.Stop != interp.StopDone || r.Stdout != "2|" || r.VirtualMs != 2000 {
		t.Fatalf("clock: stop %s stdout %q virtual %d", r.Stop, r.Stdout, r.VirtualMs)
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/host/ ./internal/wasbas/rtlib/ -count=1
```

Expected: FAIL. The host build fails with `undefined: NewScreen`, `undefined: NewMachine` and `undefined: UTF16`. The rtlib build fails with `undefined: interp.Run`.

- [ ] **Step 3: Implement the screen**

File: `internal/wasbas/host/screen.go`
```go
package host

import "unicode/utf16"

// Screen is the console grid of Part 0 §6.5. Cells hold UTF-16 code units; Row and Col are 1-based.
// Col may rest at W+1 after writing the last column (pending wrap).
type Screen struct {
	W     int
	H     int
	Row   int
	Col   int
	FG    int
	BG    int
	cells []uint16
}

// NewScreen returns an empty 80x25 screen with fg 7 and bg 0.
func NewScreen() *Screen {
	s := &Screen{FG: 7}
	s.Resize(80, 25)
	return s
}

// Resize sets the grid size and clears it (colours are kept).
func (s *Screen) Resize(w, h int) {
	s.W, s.H = w, h
	s.cells = make([]uint16, w*h)
	s.Clear()
}

// Clear blanks every cell and homes the cursor.
func (s *Screen) Clear() {
	for i := range s.cells {
		s.cells[i] = ' '
	}
	s.Row, s.Col = 1, 1
}

func (s *Screen) newline() {
	s.Col = 1
	s.Row++
	if s.Row > s.H {
		copy(s.cells, s.cells[s.W:])
		last := s.cells[(s.H-1)*s.W:]
		for i := range last {
			last[i] = ' '
		}
		s.Row = s.H
	}
}

func (s *Screen) put(c uint16) {
	if s.Col > s.W {
		s.newline()
	}
	if c < 32 {
		c = ' '
	}
	s.cells[(s.Row-1)*s.W+s.Col-1] = c
	s.Col++
}

// Print writes text code unit by code unit (§6.5).
func (s *Screen) Print(text []uint16) {
	for _, c := range text {
		switch c {
		case '\n':
			s.newline()
		case '\r':
			s.Col = 1
		case '\t':
			s.put(' ')
			for (s.Col-1)%8 != 0 {
				s.put(' ')
			}
		default:
			s.put(c)
		}
	}
}

// ZoneText returns the text print_zone emits at the current cursor: spaces up to the next
// 14-column zone, or a newline when that zone starts beyond the last column.
func (s *Screen) ZoneText() []uint16 {
	next := ((s.Col-1)/14+1)*14 + 1
	if next > s.W {
		return []uint16{'\n'}
	}
	out := make([]uint16, next-s.Col)
	for i := range out {
		out[i] = ' '
	}
	return out
}

// Render returns the §6.5 rendering: rows without trailing spaces, trailing empty rows dropped,
// each remaining row followed by "\n", as UTF-8.
func (s *Screen) Render() string {
	rows := make([][]uint16, 0, s.H)
	for r := 0; r < s.H; r++ {
		row := s.cells[r*s.W : (r+1)*s.W]
		n := len(row)
		for n > 0 && row[n-1] == ' ' {
			n--
		}
		rows = append(rows, row[:n])
	}
	for len(rows) > 0 && len(rows[len(rows)-1]) == 0 {
		rows = rows[:len(rows)-1]
	}
	var u []uint16
	for _, row := range rows {
		u = append(u, row...)
		u = append(u, '\n')
	}
	return UTF8(u)
}

// UTF8 converts UTF-16 code units to UTF-8; lone surrogates become U+FFFD.
func UTF8(u []uint16) string { return string(utf16.Decode(u)) }

// UTF16 converts a Go string to UTF-16 code units.
func UTF16(s string) []uint16 { return utf16.Encode([]rune(s)) }
```

- [ ] **Step 4: Implement the machine**

File: `internal/wasbas/host/machine.go`
```go
package host

import (
	"errors"
	"math"

	"aurago/internal/wasbas/numfmt"
)

// ErrOutputLimit reports that the stdout stream would exceed MaxOutput.
var ErrOutputLimit = errors.New("output limit exceeded")

// ErrInputExhausted reports that input_line found no line left.
var ErrInputExhausted = errors.New("input exhausted")

// MachineOptions configure a Machine. MaxOutput 0 means unlimited.
type MachineOptions struct {
	Stdin     []string
	Keys      string
	StartMs   int64
	MaxOutput int
}

// Machine is the Go host state behind the §4.7 imports: the screen, the stdout stream,
// the virtual clock, the stdin lines and the InKey queue.
type Machine struct {
	Screen  *Screen
	ClockMs int64
	Touched bool

	stdin     []string
	keys      []uint16
	out       []uint16
	outBytes  int
	maxOutput int
}

// NewMachine returns a machine with an empty 80x25 screen and the clock at StartMs.
func NewMachine(o MachineOptions) *Machine {
	return &Machine{Screen: NewScreen(), ClockMs: o.StartMs, stdin: o.Stdin, keys: UTF16(o.Keys), maxOutput: o.MaxOutput}
}

func unitBytes(c uint16) int {
	switch {
	case c < 0x80:
		return 1
	case c < 0x800:
		return 2
	case c >= 0xD800 && c < 0xE000:
		return 2
	}
	return 3
}

// Print writes text to the screen and appends it to the stdout stream. A chunk that would
// push the stream past MaxOutput is dropped and ErrOutputLimit is returned.
func (m *Machine) Print(text []uint16) error {
	n := m.outBytes
	for _, c := range text {
		n += unitBytes(c)
	}
	if m.maxOutput > 0 && n > m.maxOutput {
		return ErrOutputLimit
	}
	m.outBytes = n
	m.out = append(m.out, text...)
	m.Screen.Print(text)
	return nil
}

// PrintZone prints the zone advance of §6.5 (screen and stream).
func (m *Machine) PrintZone() error { return m.Print(m.Screen.ZoneText()) }

// Cls clears the screen and homes the cursor.
func (m *Machine) Cls() {
	m.Touched = true
	m.Screen.Clear()
}

// Locate moves the cursor; -1 keeps a coordinate. Out-of-range values return 5 and change nothing.
func (m *Machine) Locate(row, col int32) int32 {
	m.Touched = true
	s := m.Screen
	if (row != -1 && (row < 1 || int(row) > s.H)) || (col != -1 && (col < 1 || int(col) > s.W)) {
		return 5
	}
	if row != -1 {
		s.Row = int(row)
	}
	if col != -1 {
		s.Col = int(col)
	}
	return 0
}

// Color sets the colours; -1 keeps one. Values outside 0..15 return 5 and change nothing.
func (m *Machine) Color(fg, bg int32) int32 {
	m.Touched = true
	s := m.Screen
	if (fg != -1 && (fg < 0 || fg > 15)) || (bg != -1 && (bg < 0 || bg > 15)) {
		return 5
	}
	if fg != -1 {
		s.FG = int(fg)
	}
	if bg != -1 {
		s.BG = int(bg)
	}
	return 0
}

// Width resizes and clears the screen: cols 40 or 80; rows -1 (keep), 25, 43 or 50. Else 5.
func (m *Machine) Width(cols, rows int32) int32 {
	m.Touched = true
	s := m.Screen
	if cols != 40 && cols != 80 {
		return 5
	}
	h := s.H
	switch rows {
	case -1:
	case 25, 43, 50:
		h = int(rows)
	default:
		return 5
	}
	s.Resize(int(cols), h)
	return 0
}

// ReadLine delivers the next stdin line and echoes line+"\n" (screen and stream).
// With no line left it returns ErrInputExhausted.
func (m *Machine) ReadLine() ([]uint16, error) {
	if len(m.stdin) == 0 {
		return nil, ErrInputExhausted
	}
	line := UTF16(m.stdin[0])
	m.stdin = m.stdin[1:]
	echo := append(append([]uint16(nil), line...), '\n')
	return line, m.Print(echo)
}

// InKey returns the next code unit of the key queue, or an empty string.
func (m *Machine) InKey() []uint16 {
	if len(m.keys) == 0 {
		return nil
	}
	k := m.keys[0]
	m.keys = m.keys[1:]
	return []uint16{k}
}

// Sleep advances the virtual clock by ms; a negative ms ("until key") returns at once
// and does not consume a key.
func (m *Machine) Sleep(ms int32) {
	if ms > 0 {
		m.ClockMs += int64(ms)
	}
}

// Timer returns the virtual clock in seconds.
func (m *Machine) Timer() float64 { return float64(m.ClockMs) / 1000 }

// Stdout returns the stream as UTF-8 (lone surrogates become U+FFFD).
func (m *Machine) Stdout() string { return UTF8(m.out) }

// MathF64 evaluates the math imports IdxMathSin..IdxMathPow; b is used by math_pow only.
func MathF64(idx int, a, b float64) float64 {
	switch idx {
	case IdxMathSin:
		return math.Sin(a)
	case IdxMathCos:
		return math.Cos(a)
	case IdxMathTan:
		return math.Tan(a)
	case IdxMathAtan:
		return math.Atan(a)
	case IdxMathExp:
		return math.Exp(a)
	case IdxMathLog:
		return math.Log(a)
	case IdxMathPow:
		return math.Pow(a, b)
	}
	panic("host: not a math import")
}

// FormatF64 is wb.fmt_f64 (§6.6).
func FormatF64(x float64) []uint16 { return UTF16(numfmt.FormatDouble(x)) }

// FormatF32 is wb.fmt_f32; x holds a Single exactly.
func FormatF32(x float64) []uint16 { return UTF16(numfmt.FormatSingle(float32(x))) }

// ParseF64 is wb.parse_f64 (Val, §6.6).
func ParseF64(s []uint16) float64 { return numfmt.ParseVal(UTF8(s)) }
```

- [ ] **Step 5: Implement the host binding and `Run`**

File: `internal/wasbas/interp/hostcall.go`
```go
package interp

import (
	"context"
	"fmt"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// Run executes m at m.Level. It never panics (panics become StopInternal).
// L0 and L1 run suspending imports synchronously. The L2 driver arrives in Task B13;
// until then an L2 module stops with internal_error.
func Run(ctx context.Context, m *ir.Module, opts Options) (res Result) {
	res = Result{Stop: StopInternal, Commands: map[string]int{}}
	defer func() {
		if r := recover(); r != nil {
			res.Stop, res.Internal = StopInternal, fmt.Sprint(r)
		}
	}()
	if m == nil || m.Entry == nil {
		res.Internal = "module without $main"
		return res
	}
	it, err := newInterp(ctx, m, opts)
	if err != nil {
		res.Internal = err.Error()
		return res
	}
	mc := host.NewMachine(host.MachineOptions{Stdin: opts.Stdin, Keys: opts.Keys, StartMs: opts.StartMs, MaxOutput: it.opts.MaxOutput})
	it.host = func(x *interp, h *ir.HostImport, args []any) []any { return x.hostCall(mc, h, args) }
	var sig *stopSignal
	if m.Level == ir.L2 {
		sig = &stopSignal{reason: StopInternal, msg: "L2 execution needs the driver of Task B13"}
	} else {
		sig = it.protect(func() { it.callFunc(m.Entry, nil) })
	}
	return it.result(sig, mc)
}

func (it *interp) result(sig *stopSignal, mc *host.Machine) Result {
	res := Result{Stop: StopDone, Stdout: mc.Stdout(), Screen: mc.Screen.Render(), ScreenTouched: mc.Touched, Steps: it.steps, VirtualMs: mc.ClockMs, Commands: it.commands}
	if sig != nil {
		res.Stop, res.ExitCode, res.Error = sig.reason, sig.exit, sig.err
		if sig.reason == StopInternal {
			res.Internal = sig.msg
		}
	}
	return res
}

func (it *interp) newStr(u []uint16) *strObj {
	it.alloc(16 + 8*int64(len(u)))
	return &strObj{u: u}
}

func (it *interp) hostErr(err error) {
	switch err {
	case nil:
	case host.ErrOutputLimit:
		it.halt(StopOutputLimit, "output limit exceeded")
	case host.ErrInputExhausted:
		it.halt(StopInputExhausted, "no input line left")
	default:
		it.halt(StopInternal, err.Error())
	}
}

func argI32(args []any, i int) int32 { return int32(args[i].(int64)) }

// hostCall performs one import synchronously and returns its logical results.
func (it *interp) hostCall(mc *host.Machine, h *ir.HostImport, args []any) []any {
	switch h.Registry {
	case host.IdxPrintStr:
		it.hostErr(mc.Print(args[0].(*strObj).u))
	case host.IdxPrintZone:
		it.hostErr(mc.PrintZone())
	case host.IdxCls:
		mc.Cls()
	case host.IdxLocate:
		return []any{int64(mc.Locate(argI32(args, 0), argI32(args, 1)))}
	case host.IdxColor:
		return []any{int64(mc.Color(argI32(args, 0), argI32(args, 1)))}
	case host.IdxWidth:
		return []any{int64(mc.Width(argI32(args, 0), argI32(args, 1)))}
	case host.IdxInputLine:
		line, err := mc.ReadLine()
		it.hostErr(err)
		return []any{it.newStr(line)}
	case host.IdxInkey:
		return []any{it.newStr(mc.InKey())}
	case host.IdxSleep:
		mc.Sleep(argI32(args, 0))
	case host.IdxTimer:
		return []any{mc.Timer()}
	case host.IdxSlice:
		it.fuel = int64(it.opts.Fuel)
	case host.IdxRtError:
		it.raise(int(argI32(args, 0)), int(argI32(args, 1)))
	case host.IdxEnd:
		panic(stopSignal{reason: StopDone, exit: int(argI32(args, 0))})
	case host.IdxMathSin, host.IdxMathCos, host.IdxMathTan, host.IdxMathAtan, host.IdxMathExp, host.IdxMathLog:
		return []any{host.MathF64(h.Registry, args[0].(float64), 0)}
	case host.IdxMathPow:
		return []any{host.MathF64(h.Registry, args[0].(float64), args[1].(float64))}
	case host.IdxFmtF64:
		return []any{it.newStr(host.FormatF64(args[0].(float64)))}
	case host.IdxFmtF32:
		return []any{it.newStr(host.FormatF32(args[0].(float64)))}
	case host.IdxParseF64:
		return []any{host.ParseF64(args[0].(*strObj).u)}
	default:
		it.halt(StopInternal, "host import "+h.FullName()+" cannot run at "+it.m.Level.String())
	}
	return nil
}
```

- [ ] **Step 6: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/host internal/wasbas/interp internal/wasbas/rtlib
go vet ./internal/wasbas/host/ ./internal/wasbas/interp/ ./internal/wasbas/rtlib/
go test ./internal/wasbas/host/ ./internal/wasbas/interp/ ./internal/wasbas/rtlib/ -count=1
```

Expected: no gofmt or vet output, then `ok` for all three packages.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): Go host machine, screen model and interp.Run" -- internal/wasbas/host/screen.go internal/wasbas/host/machine.go internal/wasbas/host/screen_test.go internal/wasbas/host/host_test.go internal/wasbas/interp/hostcall.go internal/wasbas/rtlib/rtlib_test.go
```

### Task B9: lower foundations (module setup, Braun SSA, expressions, simple statements)

**Files:**
- Create: `internal/wasbas/lower/lower.go`
- Create: `internal/wasbas/lower/ssa.go`
- Create: `internal/wasbas/lower/expr.go`
- Create: `internal/wasbas/lower/stmt.go`
- Create (stub, Task B10 replaces it): `internal/wasbas/lower/control.go`
- Create (stub, Task B10 replaces it): `internal/wasbas/lower/calls.go`
- Create (stub, Task B11 replaces it): `internal/wasbas/lower/arrays.go`
- Create (stub, Task B11 replaces it): `internal/wasbas/lower/structs.go`
- Create (stub, Task B11 replaces it): `internal/wasbas/lower/io.go`
- Test: `internal/wasbas/lower/lower_test.go`

**Design notes (they bind B10 and B11):**
- **Module layout.**
  - `$main` is created first, so it is `m.Entry`. User procedures follow in source order, named by their declared spelling.
  - Globals are named `g_<Name>`; statics are named `s_<Proc>_<Name>`.
  - The entry of `$main` initializes every ref global: "" for strings, an unallocated array for arrays, `$new_<Type>` for TYPEs. It also sets every Static to its constant initializer, then calls `initData` (B11).
  - Once all functions are lowered, `call $rt_rnd_seed(const.f64 0)` is inserted at index 0 of `$main`'s entry whenever an RNG function is present.
- **Statement ids.** `ast.Inspect` over the entry file, in source order, assigns an id to every statement except `ProcDecl`, `TypeDecl`, `LabelStmt`, `DataStmt`, `OptionStmt`, `ConstStmt` and `BadStmt`. Each lowered statement starts with `stmt id`. `fs.stmtVal()` is the constant id used for raising.
- **Type mapping.**
  - Integer and Boolean are i32. Boolean values are −1/0; comparisons produce 0/1, and `neg` turns that into −1/0.
  - Long is i64, Single f32, Double f64, String `ref $str`.
  - Arrays are `ref $arr_<elem>_<rank>`; TYPEs are `ref $T_<Name>` (B11).
- **SSA variables.**
  - Locals, params and the function result variable are SSA variables, built with Braun's on-the-fly construction. Block params serve as phis.
  - Keys are `*sema.Symbol` or `*tempVar`. Globals and statics use `global.get/set`.
  - Edges may only be added to unsealed blocks. A block is sealed once all its predecessors are known.
  - Trivial params are removed at fill time, non-recursively.
  - A variable that reaches the entry (or a dead block) without a definition gets its default value. That default is inserted in the entry prologue (`atEntry`).
- **Function ABI.**
  - Params follow `sema.Proc.Params`.
  - Results are the Function result (if any), followed by the final values of every `copyOut` param (ByRef, not an array, not a TYPE), in parameter order.
  - Return paths jump to `fs.exit`, which returns `fs.results()`.
  - Dead code is lowered into fresh sealed blocks without predecessors. `RemoveUnreachable` drops them.
- **Conversions.** `fs.convert` performs every implicit and explicit numeric conversion:
  - float → int: `check.f2i` + `f2i`, rounding half-even and raising error 6.
  - Long → Integer: `check.narrow` + `wrap`.
  - Boolean counts as an Integer source.
  - number → Boolean: `neg(ne x, 0)`.

  `exprT` applies sema's `Convert` itself, so lowering does not depend on where sema records operand conversions.
- **Stub contract.** These functions are implemented by later tasks and called from here:
  - B10 `control.go`: `flowState`, `ifStmt`, `selectStmt`, `forStmt`, `doStmt`, `whileStmt`, `exitStmt`, `continueStmt`, `gotoStmt`, `label`, `returnStmt`, `finishLabels`.
  - B10 `calls.go`: `userCall`.
  - B11 `arrays.go`: `dimArray`, `redim`, `erase`, `elemLval`, `bound`, `emptyArray`.
  - B11 `structs.go`: `declareStructs`, `newStruct`, `assignStruct`, `fieldLval`, `copyInParams`.
  - B11 `io.go`: `input`, `lineInput`, `readStmt`, `restoreStmt`, `initData`.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/lower/lower_test.go`
```go
package lower

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// compile checks and lowers src and fails the test on any diagnostic.
func compile(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	return m
}

type runCase struct {
	name  string
	src   string
	stdin []string
	out   string
	stop  interp.StopReason
	exit  int
	err   int
	line  int
}

func runCases(t *testing.T, cases []runCase) {
	t.Helper()
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := compile(t, c.src)
			r := interp.Run(context.Background(), m, interp.Options{Stdin: c.stdin})
			stop := c.stop
			if stop == "" {
				stop = interp.StopDone
			}
			if r.Stop != stop || r.ExitCode != c.exit {
				t.Fatalf("stop %s exit %d (want %s %d), error %+v, internal %q, stdout %q", r.Stop, r.ExitCode, stop, c.exit, r.Error, r.Internal, r.Stdout)
			}
			if c.err != 0 {
				if r.Error == nil || r.Error.Number != c.err || r.Error.Line != c.line {
					t.Fatalf("error %+v, want %d at line %d", r.Error, c.err, c.line)
				}
				return
			}
			if r.Stdout != c.out {
				t.Fatalf("stdout\n got %q\nwant %q", r.Stdout, c.out)
			}
		})
	}
}

func TestExpressionsAndSimpleStatements(t *testing.T) {
	sp := strings.Repeat
	runCases(t, []runCase{
		{name: "arith", src: "Print 1 + 2; 7 \x5c 2; 7 Mod 3; -7 \x5c 2\n", out: " 3 3 1-3\n"},
		{name: "zones", src: "Print 7 \x5c 2, 7 Mod 3\n", out: " 3" + sp(" ", 12) + " 1\n"},
		{name: "double", src: "Print 0.1 + 0.2\n", out: " 0.30000000000000004\n"},
		{name: "concat", src: "Print \"a\" & 1 & \"b\"; Len(\"hey\")\n", out: "a1b 3\n"},
		{name: "vars", src: "Dim x As Integer = 5\nx += 2\nPrint x * 2\n", out: " 14\n"},
		{name: "strings", src: "Dim s As String = \"ab\"\ns &= \"cd\"\nPrint s, Mid(s, 2, 2); UCase(s)\n", out: "abcd" + sp(" ", 10) + "bcABCD\n"},
		{name: "booleans", src: "Print 1 < 2; 2 < 1; Not (1 < 2); \"abc\" < \"abd\"\n", out: "TrueFalseFalseTrue\n"},
		{name: "intrinsics", src: "Print Abs(-3); Sgn(-2.5); Int(-2.5); Fix(-2.5); CInt(2.5); CInt(3.5); Min(4, 9); Max(4.5, 1)\n", out: " 3-1-3-2 2 4 4 4.5\n"},
		{name: "bitwise", src: "Print Not 0; 5 And 3; 5 Or 3; 5 Xor 3\n", out: "-1 1 7 6\n"},
		{name: "wrap", src: "Dim i As Integer = 2147483647\nPrint i + 1\n", out: "-2147483648\n"},
		{name: "single", src: "Dim f As Single = 0.1\nPrint f; f * 3\n", out: " 0.1 0.3\n"},
		{name: "str val", src: "Print Str(1.5) & \"|\" & Str(-2) & \"|\" & Val(\"12.5\") * 2\n", out: "1.5|-2|25\n"},
		{name: "implicit", src: "Option Explicit Off\ny = 2.5\nPrint y * 2\n", out: " 5\n"},
		{name: "short circuit", src: "Dim z As Integer\nPrint (z <> 0) AndAlso (1 \x5c z > 0); (z = 0) OrElse (1 \x5c z > 0)\n", out: "FalseTrue\n"},
		{name: "end", src: "Print \"a\"\nEnd 3\n", out: "a\n", exit: 3},
		{name: "div zero", src: "Dim z As Integer\nPrint 1 \x5c z\n", stop: interp.StopError, err: 11, line: 2},
		{name: "checked", src: "Option Checked On\nDim i As Integer = 2147483647\ni = i + 1\n", stop: interp.StopError, err: 6, line: 3},
		{name: "cint range", src: "Dim d As Double = 3e9\nPrint CInt(d)\n", stop: interp.StopError, err: 6, line: 2},
	})
}

func TestStmtIDsAndShape(t *testing.T) {
	m := compile(t, "Dim a As Integer\nPrint a\n\nPrint 2\n")
	if m.Level != ir.L0 || m.Entry == nil || m.Entry.Name != "$main" || len(m.Stmts) != 3 || m.Stmts[2].Line != 4 || len(m.Files) != 1 || m.Files[0] != "main.bas" {
		t.Fatalf("module shape: level %s, stmts %+v, files %v", m.Level, m.Stmts, m.Files)
	}
	var ids []int64
	for _, b := range m.Entry.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStmtMark {
				ids = append(ids, v.AuxInt)
			}
		}
	}
	if len(ids) != 3 || ids[0] != 0 || ids[1] != 1 || ids[2] != 2 {
		t.Fatalf("stmt marks %v", ids)
	}
	found := false
	for _, h := range m.Hosts {
		found = found || h.FullName() == "wb.print_str"
	}
	if !found {
		t.Fatal("wb.print_str is not imported")
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/lower/ -count=1
```

Expected: FAIL. The build fails with `undefined: Program`.

- [ ] **Step 3: Implement the module-level lowering**

File: `internal/wasbas/lower/lower.go`
```go
// Package lower translates a checked WasBas program into verified IR at level L0.
package lower

import (
	"fmt"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// internalError is the panic value for lowering bugs; Program turns it into WB9001.
type internalError struct{ msg string }

func internalf(format string, args ...any) internalError {
	return internalError{fmt.Sprintf(format, args...)}
}

// Program lowers a checked program (res.HasErrors() must be false) to verified L0.
// The rtlib functions it uses are included. Diagnostics are WB9001 only.
func Program(res *sema.Result) (m *ir.Module, ds []diag.Diagnostic) {
	defer func() {
		if r := recover(); r != nil {
			msg := fmt.Sprint(r)
			if e, ok := r.(internalError); ok {
				msg = e.msg
			}
			m, ds = nil, []diag.Diagnostic{wb9001(msg)}
		}
	}()
	if res == nil || res.HasErrors() || len(res.Files) == 0 || res.Program == nil || res.Info == nil {
		return nil, []diag.Diagnostic{wb9001("lower called on a program with errors")}
	}
	l := newLowerer(res)
	l.run()
	if err := ir.Verify(l.m); err != nil {
		return nil, []diag.Diagnostic{wb9001("IR verification failed: " + err.Error())}
	}
	return l.m, nil
}

func wb9001(detail string) diag.Diagnostic {
	return diag.New("WB9001", (&ast.BadExpr{}).Span(), "detail", detail)
}

type lowerer struct {
	res     *sema.Result
	info    *sema.Info
	prog    *sema.Program
	m       *ir.Module
	str     *ir.HeapType
	file    int
	checked bool

	stmtIDs  map[ast.Stmt]int
	usesData bool
	globals  map[*sema.Symbol]*ir.Global
	funcs    map[*sema.Proc]*ir.Func
	structs  map[*types.StructType]*ir.HeapType
	gen      map[string]*ir.Func
}

func newLowerer(res *sema.Result) *lowerer {
	return &lowerer{res: res, info: res.Info, prog: res.Program, checked: res.Program.Options.Checked, stmtIDs: map[ast.Stmt]int{}, globals: map[*sema.Symbol]*ir.Global{}, funcs: map[*sema.Proc]*ir.Func{}, structs: map[*types.StructType]*ir.HeapType{}, gen: map[string]*ir.Func{}}
}

func (l *lowerer) run() {
	file := l.res.Files[0]
	l.m = ir.NewModule(file.Source.Path)
	l.str = l.m.StrType()
	l.file = l.m.AddFile(file.Source.Path)
	l.assignStmtIDs(file)
	l.declareStructs()
	for _, g := range l.prog.Globals {
		l.globals[g] = l.m.AddGlobal("g_"+g.Name, l.irType(g.Type))
	}
	for _, s := range l.prog.Statics {
		owner := ""
		if s.Proc != nil {
			owner = s.Proc.Name
		}
		l.globals[s] = l.m.AddGlobal("s_"+owner+"_"+s.Name, l.irType(s.Type))
	}
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = l.src(file)
	l.funcs[l.prog.Main] = main
	for _, p := range l.prog.Procs {
		f := l.m.NewFunc(p.Name, ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
		f.Src = l.src(p.Decl)
		l.funcs[p] = f
	}
	l.lowerProc(l.prog.Main, main)
	for _, p := range l.prog.Procs {
		l.lowerProc(p, l.funcs[p])
	}
	l.seedRNG()
}

// assignStmtIDs numbers the executable statements densely in source order (P0-30).
func (l *lowerer) assignStmtIDs(f *ast.File) {
	ast.Inspect(f, func(n ast.Node) bool {
		s, ok := n.(ast.Stmt)
		if !ok {
			return true
		}
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl, *ast.LabelStmt, *ast.DataStmt, *ast.OptionStmt, *ast.ConstStmt, *ast.BadStmt:
			return true
		case *ast.ReadStmt, *ast.RestoreStmt:
			l.usesData = true
		}
		l.stmtIDs[s] = l.m.AddStmt(l.stmtInfo(s))
		return true
	})
}

func (l *lowerer) stmtInfo(n ast.Node) ir.StmtInfo {
	s := n.Span()
	return ir.StmtInfo{File: l.file, Line: s.Start.Line, Col: s.Start.Col, EndLine: s.End.Line, EndCol: s.End.Col}
}

func (l *lowerer) src(n ast.Node) *ir.StmtInfo {
	si := l.stmtInfo(n)
	return &si
}

// irType maps a BASIC type to its IR type.
func (l *lowerer) irType(t types.Type) ir.Type {
	if t == nil {
		panic(internalf("missing type"))
	}
	switch t.Kind() {
	case types.Integer, types.Boolean:
		return ir.I32
	case types.Long:
		return ir.I64
	case types.Single:
		return ir.F32
	case types.Double:
		return ir.F64
	case types.String:
		return ir.Ref(l.str)
	case types.Array:
		a := t.(*types.ArrayType)
		return ir.Ref(l.m.ArrayType(l.irType(a.Elem), a.Rank))
	case types.Struct:
		h := l.structs[t.(*types.StructType)]
		if h == nil {
			panic(internalf("TYPE %s is not declared", t))
		}
		return ir.Ref(h)
	}
	panic(internalf("type %s has no IR form", t))
}

// copyOut reports whether a parameter's final value is returned to the caller (P0-10).
func copyOut(s *sema.Symbol) bool {
	if s.Param == nil || !s.Param.ByRef || s.Param.Array {
		return false
	}
	k := s.Type.Kind()
	return k != types.Struct && k != types.Array
}

func (l *lowerer) paramTypes(p *sema.Proc) []ir.Type {
	var ts []ir.Type
	for _, s := range p.Params {
		ts = append(ts, l.irType(s.Type))
	}
	return ts
}

func (l *lowerer) resultTypes(p *sema.Proc) []ir.Type {
	var ts []ir.Type
	if p.Result != nil {
		ts = append(ts, l.irType(p.Result.Type))
	}
	for _, s := range p.Params {
		if copyOut(s) {
			ts = append(ts, l.irType(s.Type))
		}
	}
	return ts
}

func (l *lowerer) lowerProc(p *sema.Proc, f *ir.Func) {
	fs := newFnState(l, p, f)
	entry := f.Entry()
	fs.sealed[entry] = true
	fs.b = entry
	for i, s := range p.Params {
		fs.writeVar(s, entry.Params[i])
	}
	if f.Kind == ir.FuncMain {
		fs.mainPrologue()
	}
	fs.copyInParams()
	fs.exit = f.NewBlock()
	fs.stmts(p.Body)
	fs.finishLabels()
	fs.jump(fs.exit)
	fs.seal(fs.exit)
	fs.b = fs.exit
	fs.exit.SetReturn(fs.results()...)
	f.RemoveUnreachable()
}

func (fs *fnState) results() []*ir.Value {
	var out []*ir.Value
	if fs.proc.Result != nil {
		out = append(out, fs.readVar(fs.proc.Result))
	}
	for _, s := range fs.proc.Params {
		if copyOut(s) {
			out = append(out, fs.readVar(s))
		}
	}
	return out
}

// mainPrologue initializes ref globals and statics at program start.
func (fs *fnState) mainPrologue() {
	l := fs.l
	all := append(append([]*sema.Symbol(nil), l.prog.Globals...), l.prog.Statics...)
	for _, s := range all {
		g := l.globals[s]
		var v *ir.Value
		switch {
		case s.Storage == sema.StorageStatic && s.Const != nil:
			v = fs.convert(fs.constVal(*s.Const), s.Const.Type, s.Type)
		case g.Type.Kind == ir.KRef:
			v = fs.zero(s.Type)
		default:
			continue
		}
		fs.v(ir.OpGlobalSet, ir.Void, v).Global = g
	}
	fs.initData()
}

// seedRNG makes $main call rt_rnd_seed(0.0) first whenever an RNG function is present (P0-23).
func (l *lowerer) seedRNG() {
	for _, n := range []string{"$rt_rnd", "$rt_rnd_arg", "$rt_rnd_seed", "$rt_randomize_timer"} {
		if l.m.FuncByName(n) == nil {
			continue
		}
		entry := l.m.Entry.Entry()
		z := entry.InsertValue(0, ir.OpConstF64, ir.F64)
		z.AuxF = 0
		entry.InsertValue(1, ir.OpCall, ir.Void, z).Func = rtlib.Require(l.m, "rt_rnd_seed")
		return
	}
}

func (fs *fnState) todo(n ast.Node) {
	panic(internalf("%T is not lowered yet", n))
}
```

- [ ] **Step 4: Implement the SSA builder and the emission helpers**

File: `internal/wasbas/lower/ssa.go`
```go
package lower

import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// tempVar is an SSA variable that is not a BASIC symbol (short-circuit results and similar).
type tempVar struct{ t types.Type }

type phiReq struct {
	key   any
	param *ir.Value
}

// fnState lowers one function. Variables are SSA-converted on the fly (Braun et al. 2013);
// block parameters play the role of phis.
type fnState struct {
	l    *lowerer
	proc *sema.Proc
	f    *ir.Func
	b    *ir.Block
	exit *ir.Block
	sid  int

	defs       map[*ir.Block]map[any]*ir.Value
	sealed     map[*ir.Block]bool
	incomplete map[*ir.Block][]phiReq

	ins      *ir.Block
	insAt    int
	prologue int

	flow flowState
}

func newFnState(l *lowerer, p *sema.Proc, f *ir.Func) *fnState {
	return &fnState{l: l, proc: p, f: f, sid: -1, defs: map[*ir.Block]map[any]*ir.Value{}, sealed: map[*ir.Block]bool{}, incomplete: map[*ir.Block][]phiReq{}}
}

// cur returns the current block. After a terminator it starts a fresh, sealed block
// without predecessors for the dead code that follows; RemoveUnreachable drops it.
func (fs *fnState) cur() *ir.Block {
	if fs.b == nil {
		fs.b = fs.f.NewBlock()
		fs.sealed[fs.b] = true
	}
	return fs.b
}

// jump ends the current block with a jump to `to` (no-op in dead code).
func (fs *fnState) jump(to *ir.Block) {
	if fs.b != nil {
		fs.b.SetJump(to)
		fs.b = nil
	}
}

// v appends a value to the current block, or inserts it into the entry prologue inside atEntry.
func (fs *fnState) v(op ir.Op, t ir.Type, args ...*ir.Value) *ir.Value {
	if fs.ins != nil {
		v := fs.ins.InsertValue(fs.insAt, op, t, args...)
		fs.insAt++
		return v
	}
	return fs.cur().NewValue(op, t, args...)
}

// atEntry runs build with emission redirected to the entry prologue; the values dominate everything.
func (fs *fnState) atEntry(build func() *ir.Value) *ir.Value {
	saved, savedAt := fs.ins, fs.insAt
	fs.ins, fs.insAt = fs.f.Entry(), fs.prologue
	v := build()
	fs.prologue = fs.insAt
	fs.ins, fs.insAt = saved, savedAt
	return v
}

func (fs *fnState) varType(key any) types.Type {
	switch k := key.(type) {
	case *sema.Symbol:
		return k.Type
	case *tempVar:
		return k.t
	}
	panic(internalf("unknown SSA variable %T", key))
}

func (fs *fnState) writeVar(key any, v *ir.Value) { fs.writeIn(fs.cur(), key, v) }

func (fs *fnState) readVar(key any) *ir.Value { return fs.readIn(fs.cur(), key) }

func (fs *fnState) writeIn(b *ir.Block, key any, v *ir.Value) {
	m := fs.defs[b]
	if m == nil {
		m = map[any]*ir.Value{}
		fs.defs[b] = m
	}
	m[key] = v
}

func (fs *fnState) readIn(b *ir.Block, key any) *ir.Value {
	if v, ok := fs.defs[b][key]; ok {
		return v
	}
	var v *ir.Value
	preds := uniqueBlocks(b.Preds)
	switch {
	case !fs.sealed[b]:
		v = b.AddParam(fs.l.irType(fs.varType(key)))
		fs.incomplete[b] = append(fs.incomplete[b], phiReq{key, v})
	case len(preds) == 0:
		v = fs.zeroAtEntry(fs.varType(key))
	case len(preds) == 1:
		v = fs.readIn(preds[0], key)
	default:
		v = b.AddParam(fs.l.irType(fs.varType(key)))
		fs.writeIn(b, key, v)
		v = fs.fillPhi(b, key, v)
	}
	fs.writeIn(b, key, v)
	return v
}

// seal marks b as having all its predecessors and completes its pending params.
func (fs *fnState) seal(b *ir.Block) {
	if fs.sealed[b] {
		return
	}
	fs.sealed[b] = true
	for _, r := range fs.incomplete[b] {
		fs.fillPhi(b, r.key, r.param)
	}
	delete(fs.incomplete, b)
}

// fillPhi appends the argument for param to every edge into b, then drops param if it is trivial.
func (fs *fnState) fillPhi(b *ir.Block, key any, param *ir.Value) *ir.Value {
	for _, p := range uniqueBlocks(b.Preds) {
		for i := range p.Term.Succs {
			if p.Term.Succs[i].To == b {
				arg := fs.readIn(p, key)
				p.Term.Succs[i].Args = append(p.Term.Succs[i].Args, arg)
			}
		}
	}
	return fs.dropTrivial(b, key, param)
}

func (fs *fnState) dropTrivial(b *ir.Block, key any, param *ir.Value) *ir.Value {
	idx := -1
	for i, p := range b.Params {
		if p == param {
			idx = i
		}
	}
	if idx < 0 {
		return param
	}
	var edges []*ir.Edge
	for _, p := range uniqueBlocks(b.Preds) {
		for i := range p.Term.Succs {
			if p.Term.Succs[i].To == b {
				edges = append(edges, &p.Term.Succs[i])
			}
		}
	}
	var same *ir.Value
	for _, e := range edges {
		a := e.Args[idx]
		if a == param || a == same {
			continue
		}
		if same != nil {
			return param
		}
		same = a
	}
	if same == nil {
		same = fs.zeroAtEntry(fs.varType(key))
	}
	b.Params = append(b.Params[:idx], b.Params[idx+1:]...)
	for k := idx; k < len(b.Params); k++ {
		b.Params[k].AuxInt = int64(k)
	}
	for _, e := range edges {
		e.Args = append(e.Args[:idx], e.Args[idx+1:]...)
	}
	fs.f.ReplaceUses(param, same)
	for _, m := range fs.defs {
		for k, v := range m {
			if v == param {
				m[k] = same
			}
		}
	}
	return same
}

func uniqueBlocks(bs []*ir.Block) []*ir.Block {
	var out []*ir.Block
	seen := map[*ir.Block]bool{}
	for _, b := range bs {
		if !seen[b] {
			seen[b] = true
			out = append(out, b)
		}
	}
	return out
}

func (fs *fnState) i32(n int64) *ir.Value {
	v := fs.v(ir.OpConstI32, ir.I32)
	v.AuxInt = int64(int32(n))
	return v
}

func (fs *fnState) i64(n int64) *ir.Value {
	v := fs.v(ir.OpConstI64, ir.I64)
	v.AuxInt = n
	return v
}

func (fs *fnState) f32(x float64) *ir.Value {
	v := fs.v(ir.OpConstF32, ir.F32)
	v.AuxF = float64(float32(x))
	return v
}

func (fs *fnState) f64(x float64) *ir.Value {
	v := fs.v(ir.OpConstF64, ir.F64)
	v.AuxF = x
	return v
}

func (fs *fnState) strConst(s string) *ir.Value {
	v := fs.v(ir.OpConstStr, ir.Ref(fs.l.str))
	v.AuxInt = int64(fs.l.m.AddString(host.UTF16(s)))
	return v
}

// zeroIR returns the numeric zero of an IR type.
func (fs *fnState) zeroIR(t ir.Type) *ir.Value {
	switch t.Kind {
	case ir.KI64:
		return fs.i64(0)
	case ir.KF32:
		return fs.f32(0)
	case ir.KF64:
		return fs.f64(0)
	}
	return fs.i32(0)
}

// zero returns the default value of a BASIC type: 0, "", an unallocated array or a fresh TYPE value.
func (fs *fnState) zero(t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Array:
		return fs.emptyArray(t.(*types.ArrayType))
	case types.Struct:
		return fs.newStruct(t.(*types.StructType))
	case types.String:
		return fs.strConst("")
	}
	return fs.zeroIR(fs.l.irType(t))
}

func (fs *fnState) zeroAtEntry(t types.Type) *ir.Value {
	return fs.atEntry(func() *ir.Value { return fs.zero(t) })
}

// constVal materializes a constant in its own type.
func (fs *fnState) constVal(c types.ConstValue) *ir.Value {
	switch c.Type.Kind() {
	case types.Integer, types.Boolean:
		return fs.i32(c.I)
	case types.Long:
		return fs.i64(c.I)
	case types.Single:
		return fs.f32(c.F)
	case types.Double:
		return fs.f64(c.F)
	case types.String:
		return fs.strConst(c.S)
	}
	panic(internalf("constant of type %s", c.Type))
}

func (fs *fnState) stmtVal() *ir.Value { return fs.i32(int64(fs.sid)) }

func (fs *fnState) mark(id int) {
	fs.sid = id
	fs.v(ir.OpStmtMark, ir.Void).AuxInt = int64(id)
}

// rt calls the rtlib function name.
func (fs *fnState) rt(name string, args ...*ir.Value) *ir.Value {
	f := rtlib.Require(fs.l.m, name)
	t := ir.Void
	if len(f.Results) == 1 {
		t = f.Results[0]
	}
	v := fs.v(ir.OpCall, t, args...)
	v.Func = f
	return v
}

// host calls the import "wb.<name>" with its logical result type.
func (fs *fnState) host(name string, args ...*ir.Value) *ir.Value {
	h := host.Use(fs.l.m, name)
	t := ir.Void
	if len(h.Results) == 1 {
		t = h.Results[0]
	}
	v := fs.v(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// check emits check.overflow of the given kind (operands, then the stmt id).
func (fs *fnState) check(kind ir.ArithKind, args ...*ir.Value) {
	c := fs.v(ir.OpCheckOverflow, ir.Void, append(args, fs.stmtVal())...)
	c.AuxInt = int64(kind)
}

// raise ends the current block with raise num + unreachable.
func (fs *fnState) raise(num *ir.Value) {
	st := fs.stmtVal()
	b := fs.cur()
	b.NewValue(ir.OpRaise, ir.Void, num, st)
	b.SetUnreachable()
	fs.b = nil
}

// raiseIfNonZero raises rc when it is not 0 (ErrCode imports).
func (fs *fnState) raiseIfNonZero(rc *ir.Value) {
	bad, ok := fs.f.NewBlock(), fs.f.NewBlock()
	fs.cur().SetIf(rc, ir.Edge{To: bad}, ir.Edge{To: ok})
	fs.seal(bad)
	fs.seal(ok)
	fs.b = bad
	fs.raise(rc)
	fs.b = ok
}
```

- [ ] **Step 5: Implement expressions**

File: `internal/wasbas/lower/expr.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

var cmpOps = map[ast.BinaryOp]ir.Op{ast.BinEq: ir.OpEq, ast.BinNe: ir.OpNe, ast.BinLt: ir.OpLt, ast.BinLe: ir.OpLe, ast.BinGt: ir.OpGt, ast.BinGe: ir.OpGe}

// exprT lowers e, applies sema's implicit conversion and returns the value with its type.
func (fs *fnState) exprT(e ast.Expr) (*ir.Value, types.Type) {
	v, t := fs.natural(e)
	if to, ok := fs.l.info.Convert[e]; ok && to != nil {
		v, t = fs.convert(v, t, to), to
	}
	return v, t
}

func (fs *fnState) natural(e ast.Expr) (*ir.Value, types.Type) {
	info := fs.l.info
	if c, ok := info.Consts[e]; ok {
		return fs.constVal(c), c.Type
	}
	switch e := e.(type) {
	case *ast.ParenExpr:
		return fs.exprT(e.X)
	case *ast.Ident:
		return fs.ident(e)
	case *ast.UnaryExpr:
		return fs.unary(e)
	case *ast.BinaryExpr:
		if e.Op == ast.BinAndAlso || e.Op == ast.BinOrElse {
			return fs.shortCircuit(e), types.TBoolean
		}
		a, at := fs.exprT(e.X)
		b, bt := fs.exprT(e.Y)
		return fs.binary(e.Op, a, at, b, bt)
	case *ast.CallExpr:
		if _, ok := info.Indexes[e]; ok {
			lv := fs.elemLval(e)
			return lv.load(), lv.t
		}
		if c := info.Calls[e]; c != nil {
			return fs.call(c)
		}
	case *ast.SelectorExpr:
		lv := fs.fieldLval(e)
		return lv.load(), lv.t
	case *ast.IntLit:
		if t := info.Types[e]; t != nil && t.Kind() == types.Long {
			return fs.i64(int64(e.Value)), types.TLong
		}
		return fs.i32(int64(e.Value)), types.TInteger
	case *ast.FloatLit:
		if t := info.Types[e]; t != nil && t.Kind() == types.Single {
			return fs.f32(e.Value), types.TSingle
		}
		return fs.f64(e.Value), types.TDouble
	case *ast.StringLit:
		return fs.strConst(e.Value), types.TString
	case *ast.BoolLit:
		if e.Value {
			return fs.i32(-1), types.TBoolean
		}
		return fs.i32(0), types.TBoolean
	}
	panic(internalf("expression %T is not lowered", e))
}

func (fs *fnState) ident(e *ast.Ident) (*ir.Value, types.Type) {
	info := fs.l.info
	if p := info.Results[e]; p != nil && p.Result != nil {
		return fs.load(p.Result), p.Result.Type
	}
	if c := info.Calls[e]; c != nil {
		return fs.call(c)
	}
	sym := fs.symOf(e)
	if sym.Kind == sema.SymConst && sym.Const != nil {
		return fs.constVal(*sym.Const), sym.Const.Type
	}
	if sym.Kind == sema.SymBuiltin && sym.Builtin != nil && sym.Builtin.Const != nil {
		return fs.constVal(*sym.Builtin.Const), sym.Builtin.Const.Type
	}
	return fs.load(sym), sym.Type
}

func (fs *fnState) unary(e *ast.UnaryExpr) (*ir.Value, types.Type) {
	v, t := fs.exprT(e.X)
	it := fs.l.irType(t)
	switch e.Op {
	case ast.UnaryPlus:
		return v, t
	case ast.UnaryNeg:
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithNeg, v)
		}
		return fs.v(ir.OpNeg, it, v), t
	}
	return fs.v(ir.OpNot, it, v), t
}

// binary lowers a binary operator on evaluated operands (also used by compound assignment).
func (fs *fnState) binary(op ast.BinaryOp, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) (*ir.Value, types.Type) {
	switch op {
	case ast.BinConcat:
		return fs.rt("rt_str_concat", fs.toStr(a, at), fs.toStr(b, bt)), types.TString
	case ast.BinPow:
		return fs.rt("rt_pow", fs.convert(a, at, types.TDouble), fs.convert(b, bt, types.TDouble)), types.TDouble
	case ast.BinAdd, ast.BinSub, ast.BinMul:
		if op == ast.BinAdd && at.Kind() == types.String {
			return fs.rt("rt_str_concat", a, b), types.TString
		}
		t := types.Promote(at, bt)
		it := fs.l.irType(t)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		irop, kind := ir.OpAdd, ir.ArithAdd
		if op == ast.BinSub {
			irop, kind = ir.OpSub, ir.ArithSub
		} else if op == ast.BinMul {
			irop, kind = ir.OpMul, ir.ArithMul
		}
		if it.IsInt() && fs.l.checked {
			fs.check(kind, x, y)
		}
		return fs.v(irop, it, x, y), t
	case ast.BinDiv:
		var t types.Type = types.TDouble
		if at.Kind() == types.Single && bt.Kind() == types.Single {
			t = types.TSingle
		}
		return fs.v(ir.OpDivF, fs.l.irType(t), fs.convert(a, at, t), fs.convert(b, bt, t)), t
	case ast.BinIntDiv, ast.BinMod:
		var t types.Type = types.TLong
		if at.Kind() == types.Integer && bt.Kind() == types.Integer {
			t = types.TInteger
		}
		it := fs.l.irType(t)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		fs.v(ir.OpCheckDivZero, ir.Void, y, fs.stmtVal())
		if op == ast.BinMod {
			return fs.v(ir.OpRemS, it, x, y), t
		}
		if fs.l.checked {
			fs.check(ir.ArithDivS, x, y)
		}
		return fs.v(ir.OpDivS, it, x, y), t
	case ast.BinAnd, ast.BinOr, ast.BinXor, ast.BinEqv, ast.BinImp:
		return fs.logic(op, a, at, b, bt)
	}
	if irop, ok := cmpOps[op]; ok {
		return fs.compare(irop, a, at, b, bt), types.TBoolean
	}
	panic(internalf("binary operator %d is not lowered", op))
}

func intOf(t types.Type) types.Type {
	if t.Kind() == types.Boolean {
		return types.TInteger
	}
	return t
}

// compare returns a Boolean (-1/0); strings compare ordinally through rt_str_cmp.
func (fs *fnState) compare(op ir.Op, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) *ir.Value {
	var c *ir.Value
	if at.Kind() == types.String {
		c = fs.v(op, ir.I32, fs.rt("rt_str_cmp", a, b), fs.i32(0))
	} else {
		t := types.Promote(intOf(at), intOf(bt))
		c = fs.v(op, ir.I32, fs.convert(a, at, t), fs.convert(b, bt, t))
	}
	return fs.v(ir.OpNeg, ir.I32, c)
}

// logic lowers And/Or/Xor/Eqv/Imp: Boolean when both sides are Boolean, else on the promoted integer type.
func (fs *fnState) logic(op ast.BinaryOp, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) (*ir.Value, types.Type) {
	var t types.Type = types.TBoolean
	if at.Kind() != types.Boolean || bt.Kind() != types.Boolean {
		t = types.Promote(intOf(at), intOf(bt))
	}
	it := fs.l.irType(t)
	x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
	switch op {
	case ast.BinAnd:
		return fs.v(ir.OpAnd, it, x, y), t
	case ast.BinOr:
		return fs.v(ir.OpOr, it, x, y), t
	case ast.BinXor:
		return fs.v(ir.OpXor, it, x, y), t
	case ast.BinEqv:
		return fs.v(ir.OpNot, it, fs.v(ir.OpXor, it, x, y)), t
	}
	return fs.v(ir.OpOr, it, fs.v(ir.OpNot, it, x), y), t
}

// shortCircuit lowers AndAlso/OrElse to a Boolean through a temporary SSA variable.
func (fs *fnState) shortCircuit(e *ast.BinaryExpr) *ir.Value {
	tmp := &tempVar{t: types.TBoolean}
	isAnd := e.Op == ast.BinAndAlso
	c := fs.cond(e.X)
	short := int64(0)
	if !isAnd {
		short = -1
	}
	fs.writeVar(tmp, fs.i32(short))
	rhs, done := fs.f.NewBlock(), fs.f.NewBlock()
	if isAnd {
		fs.cur().SetIf(c, ir.Edge{To: rhs}, ir.Edge{To: done})
	} else {
		fs.cur().SetIf(c, ir.Edge{To: done}, ir.Edge{To: rhs})
	}
	fs.seal(rhs)
	fs.b = rhs
	fs.writeVar(tmp, fs.boolOf(e.Y))
	fs.jump(done)
	fs.seal(done)
	fs.b = done
	return fs.readVar(tmp)
}

// truth returns i32 1/0 for v != 0.
func (fs *fnState) truth(v *ir.Value, t types.Type) *ir.Value {
	return fs.v(ir.OpNe, ir.I32, v, fs.zeroIR(fs.l.irType(t)))
}

// cond lowers a condition to an i32 that is non-zero for true.
func (fs *fnState) cond(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	if k := t.Kind(); k == types.Boolean || k == types.Integer {
		return v
	}
	return fs.truth(v, t)
}

// boolOf lowers e to a Boolean -1/0.
func (fs *fnState) boolOf(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	if t.Kind() == types.Boolean {
		return v
	}
	return fs.v(ir.OpNeg, ir.I32, fs.truth(v, t))
}

// convert performs a numeric/Boolean conversion; identical types are a no-op.
func (fs *fnState) convert(v *ir.Value, from, to types.Type) *ir.Value {
	if to == nil || from == nil || types.Identical(from, to) {
		return v
	}
	fk := from.Kind()
	if fk == types.Boolean {
		fk = types.Integer
	}
	switch to.Kind() {
	case types.Integer:
		switch fk {
		case types.Integer:
			return v
		case types.Long:
			fs.v(ir.OpCheckNarrow, ir.Void, v, fs.stmtVal())
			return fs.v(ir.OpWrap, ir.I32, v)
		case types.Single, types.Double:
			return fs.f2i(v, ir.KI32)
		}
	case types.Long:
		switch fk {
		case types.Integer:
			return fs.v(ir.OpExtendS, ir.I64, v)
		case types.Single, types.Double:
			return fs.f2i(v, ir.KI64)
		}
	case types.Single:
		switch fk {
		case types.Integer, types.Long:
			return fs.v(ir.OpI2F, ir.F32, v)
		case types.Double:
			return fs.v(ir.OpF2F, ir.F32, v)
		}
	case types.Double:
		switch fk {
		case types.Integer, types.Long:
			return fs.v(ir.OpI2F, ir.F64, v)
		case types.Single:
			return fs.v(ir.OpF2F, ir.F64, v)
		}
	case types.Boolean:
		if types.IsNumeric(from) {
			return fs.v(ir.OpNeg, ir.I32, fs.truth(v, from))
		}
	}
	panic(internalf("cannot convert %s to %s", from, to))
}

// f2i rounds half to even with a range check (error 6).
func (fs *fnState) f2i(v *ir.Value, k ir.Kind) *ir.Value {
	c := fs.v(ir.OpCheckF2I, ir.Void, v, fs.stmtVal())
	c.AuxInt = int64(k)
	t := ir.I32
	if k == ir.KI64 {
		t = ir.I64
	}
	return fs.v(ir.OpF2I, t, v)
}

// toStr is the Str conversion used by & (P0-3).
func (fs *fnState) toStr(v *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Integer:
		return fs.rt("rt_str_i32", v)
	case types.Long:
		return fs.rt("rt_str_i64", v)
	case types.Single:
		return fs.host("wb.fmt_f32", v)
	case types.Double:
		return fs.host("wb.fmt_f64", v)
	case types.Boolean:
		return fs.rt("rt_str_bool", v)
	case types.String:
		return v
	}
	panic(internalf("cannot convert %s to String", t))
}

func (fs *fnState) call(c *sema.Call) (*ir.Value, types.Type) {
	if c.Kind == sema.CallUser {
		return fs.userCall(c)
	}
	return fs.builtinCall(c)
}

func (fs *fnState) builtinCall(c *sema.Call) (*ir.Value, types.Type) {
	ov := c.Overload
	if ov == nil || ov.Bind == builtins.BindConst {
		if c.Builtin != nil && c.Builtin.Const != nil {
			return fs.constVal(*c.Builtin.Const), c.Builtin.Const.Type
		}
		panic(internalf("builtin call without an overload"))
	}
	args, ts := fs.args(c, ov.Params)
	switch ov.Bind {
	case builtins.BindIntrinsic:
		return fs.intrinsic(ov.Target, args, ts)
	case builtins.BindRtlib:
		if ov.Stmt {
			args = append(args, fs.stmtVal())
		}
		return fs.rt(ov.Target, args...), ov.Result
	case builtins.BindHost:
		v := fs.host(ov.Target, args...)
		if ov.ErrCode {
			fs.raiseIfNonZero(v)
			return nil, types.TVoid
		}
		return v, ov.Result
	}
	panic(internalf("builtin %s cannot be called here", c.Builtin.Name))
}

// args evaluates builtin arguments (or their defaults) and converts them to the parameter types.
func (fs *fnState) args(c *sema.Call, params []builtins.Param) ([]*ir.Value, []types.Type) {
	vals := make([]*ir.Value, len(params))
	ts := make([]types.Type, len(params))
	for i, p := range params {
		var v *ir.Value
		var t types.Type
		switch {
		case i < len(c.Args) && c.Args[i] != nil:
			v, t = fs.exprT(c.Args[i])
		case i < len(c.Defaults) && c.Defaults[i] != nil:
			v, t = fs.constVal(*c.Defaults[i]), c.Defaults[i].Type
		case p.Default != nil:
			v, t = fs.constVal(*p.Default), p.Default.Type
		default:
			panic(internalf("missing argument %d", i+1))
		}
		if p.Type != nil {
			v, t = fs.convert(v, t, p.Type), p.Type
		}
		vals[i], ts[i] = v, t
	}
	return vals, ts
}

// intrinsic lowers the BindIntrinsic builtins of Part 0 §4.6.
func (fs *fnState) intrinsic(name string, args []*ir.Value, ts []types.Type) (*ir.Value, types.Type) {
	if name == "lbound" || name == "ubound" {
		return fs.bound(name, args, ts), types.TInteger
	}
	x, t := args[0], ts[0]
	it := fs.l.irType(t)
	isF := types.IsFloat(t)
	switch name {
	case "len":
		v := fs.v(ir.OpDataLen, ir.I32, x)
		v.Heap = fs.l.str
		return v, types.TInteger
	case "abs":
		if isF {
			return fs.v(ir.OpAbsF, it, x), t
		}
		if fs.l.checked {
			fs.check(ir.ArithAbs, x)
		}
		neg := fs.v(ir.OpNeg, it, x)
		return fs.v(ir.OpSelect, it, fs.v(ir.OpLt, ir.I32, x, fs.zeroIR(it)), neg, x), t
	case "sgn":
		z := fs.zeroIR(it)
		gt := fs.v(ir.OpGt, ir.I32, x, z)
		lt := fs.v(ir.OpLt, ir.I32, x, z)
		return fs.v(ir.OpSub, ir.I32, gt, lt), types.TInteger
	case "int", "fix":
		if !isF {
			return x, t
		}
		op := ir.OpFloor
		if name == "fix" {
			op = ir.OpTrunc
		}
		return fs.v(op, it, x), t
	case "cint":
		return fs.convert(x, t, types.TInteger), types.TInteger
	case "clng":
		return fs.convert(x, t, types.TLong), types.TLong
	case "csng":
		return fs.convert(x, t, types.TSingle), types.TSingle
	case "cdbl":
		return fs.convert(x, t, types.TDouble), types.TDouble
	case "min", "max":
		y := args[1]
		op := ir.OpLt
		if name == "max" {
			op = ir.OpGt
		}
		return fs.v(ir.OpSelect, it, fs.v(op, ir.I32, y, x), y, x), t
	}
	panic(internalf("unknown intrinsic %s", name))
}
```

- [ ] **Step 6: Implement the simple statements**

File: `internal/wasbas/lower/stmt.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// lval is an assignable location.
type lval struct {
	t     types.Type
	load  func() *ir.Value
	store func(*ir.Value)
}

var assignOps = map[ast.AssignOp]ast.BinaryOp{ast.AssignAdd: ast.BinAdd, ast.AssignSub: ast.BinSub, ast.AssignMul: ast.BinMul, ast.AssignDiv: ast.BinDiv, ast.AssignIntDiv: ast.BinIntDiv, ast.AssignPow: ast.BinPow, ast.AssignConcat: ast.BinConcat}

func (fs *fnState) stmts(list []ast.Stmt) {
	for _, s := range list {
		fs.statement(s)
	}
}

func (fs *fnState) statement(s ast.Stmt) {
	if id, ok := fs.l.stmtIDs[s]; ok {
		fs.mark(id)
	}
	switch s := s.(type) {
	case *ast.ConstStmt, *ast.OptionStmt, *ast.TypeDecl, *ast.ProcDecl, *ast.DataStmt, *ast.StopStmt:
	case *ast.DimStmt:
		fs.dim(s)
	case *ast.AssignStmt:
		fs.assign(s)
	case *ast.CallStmt:
		fs.callStmt(s)
	case *ast.PrintStmt:
		fs.print(s)
	case *ast.EndStmt:
		fs.end(s)
	case *ast.InputStmt:
		fs.input(s)
	case *ast.LineInputStmt:
		fs.lineInput(s)
	case *ast.ReadStmt:
		fs.readStmt(s)
	case *ast.RestoreStmt:
		fs.restoreStmt(s)
	case *ast.ReDimStmt:
		fs.redim(s)
	case *ast.EraseStmt:
		fs.erase(s)
	case *ast.IfStmt:
		fs.ifStmt(s)
	case *ast.SelectStmt:
		fs.selectStmt(s)
	case *ast.ForStmt:
		fs.forStmt(s)
	case *ast.DoStmt:
		fs.doStmt(s)
	case *ast.WhileStmt:
		fs.whileStmt(s)
	case *ast.ExitStmt:
		fs.exitStmt(s)
	case *ast.ContinueStmt:
		fs.continueStmt(s)
	case *ast.GoToStmt:
		fs.gotoStmt(s)
	case *ast.LabelStmt:
		fs.label(s)
	case *ast.ReturnStmt:
		fs.returnStmt(s)
	default:
		panic(internalf("statement %T is not lowered", s))
	}
}

// symOf resolves an identifier to its symbol (the result variable for a bare function name).
func (fs *fnState) symOf(id *ast.Ident) *sema.Symbol {
	info := fs.l.info
	if p := info.Results[id]; p != nil && p.Result != nil {
		return p.Result
	}
	if s := info.Uses[id]; s != nil {
		return s
	}
	if s := info.Defs[id]; s != nil {
		return s
	}
	panic(internalf("identifier %s is not resolved", id.Name))
}

func (fs *fnState) load(sym *sema.Symbol) *ir.Value {
	if g := fs.l.globals[sym]; g != nil {
		v := fs.v(ir.OpGlobalGet, g.Type)
		v.Global = g
		return v
	}
	return fs.readVar(sym)
}

func (fs *fnState) store(sym *sema.Symbol, v *ir.Value) {
	if g := fs.l.globals[sym]; g != nil {
		fs.v(ir.OpGlobalSet, ir.Void, v).Global = g
		return
	}
	fs.writeVar(sym, v)
}

func (fs *fnState) symLval(sym *sema.Symbol) lval {
	return lval{t: sym.Type, load: func() *ir.Value { return fs.load(sym) }, store: func(v *ir.Value) { fs.store(sym, v) }}
}

func (fs *fnState) lvalue(e ast.Expr) lval {
	switch e := e.(type) {
	case *ast.Ident:
		return fs.symLval(fs.symOf(e))
	case *ast.ParenExpr:
		return fs.lvalue(e.X)
	case *ast.CallExpr:
		return fs.elemLval(e)
	case *ast.SelectorExpr:
		return fs.fieldLval(e)
	}
	panic(internalf("%T is not assignable", e))
}

// dim (re-)initializes the variables of a Dim statement (P0-7). Statics are set at program start.
func (fs *fnState) dim(s *ast.DimStmt) {
	for _, dv := range s.Vars {
		sym := fs.l.info.Defs[dv.Name]
		if sym == nil {
			panic(internalf("Dim %s has no symbol", dv.Name.Name))
		}
		if sym.Storage == sema.StorageStatic {
			continue
		}
		switch {
		case dv.Dims != nil || dv.Dynamic || sym.Type.Kind() == types.Array:
			fs.dimArray(sym, dv)
		case sym.Type.Kind() == types.Struct:
			fs.store(sym, fs.zero(sym.Type))
			if dv.Init != nil {
				v, _ := fs.exprT(dv.Init)
				fs.assignStruct(fs.symLval(sym), v)
			}
		case dv.Init != nil:
			v, t := fs.exprT(dv.Init)
			fs.store(sym, fs.convert(v, t, sym.Type))
		default:
			fs.store(sym, fs.zero(sym.Type))
		}
	}
}

func (fs *fnState) assign(s *ast.AssignStmt) {
	lv := fs.lvalue(s.Target)
	var v *ir.Value
	var t types.Type
	if s.Op == ast.Assign {
		v, t = fs.exprT(s.Value)
	} else {
		op, ok := assignOps[s.Op]
		if !ok {
			panic(internalf("assignment operator %d", s.Op))
		}
		old := lv.load()
		r, rt := fs.exprT(s.Value)
		v, t = fs.binary(op, old, lv.t, r, rt)
	}
	if lv.t.Kind() == types.Struct {
		fs.assignStruct(lv, v)
		return
	}
	lv.store(fs.convert(v, t, lv.t))
}

func (fs *fnState) callStmt(s *ast.CallStmt) {
	c := fs.l.info.Calls[s]
	if c == nil {
		panic(internalf("call of %s is not resolved", s.Name.Name))
	}
	fs.call(c)
}

// print lowers PRINT (Part 0 §6.4): ';' writes nothing, ',' advances a zone, no trailing separator writes "\n".
func (fs *fnState) print(s *ast.PrintStmt) {
	newline := true
	for _, item := range s.Items {
		if item.Value != nil {
			fs.printValue(item.Value)
		}
		switch item.Sep {
		case ';':
			newline = false
		case ',':
			fs.host("wb.print_zone")
			newline = false
		default:
			newline = true
		}
	}
	if newline {
		fs.host("wb.print_str", fs.strConst("\n"))
	}
}

func (fs *fnState) printValue(e ast.Expr) {
	v, t := fs.exprT(e)
	switch t.Kind() {
	case types.Integer, types.Long, types.Single, types.Double:
		v = fs.rt("rt_str_print_num", fs.toStr(v, t))
	default:
		v = fs.toStr(v, t)
	}
	fs.host("wb.print_str", v)
}

func (fs *fnState) end(s *ast.EndStmt) {
	var code *ir.Value
	if s.Code != nil {
		v, t := fs.exprT(s.Code)
		code = fs.convert(v, t, types.TInteger)
	} else {
		code = fs.i32(0)
	}
	fs.host("wb.end", code)
	fs.cur().SetUnreachable()
	fs.b = nil
}
```

- [ ] **Step 7: Add the stubs that Tasks B10 and B11 replace**

File: `internal/wasbas/lower/control.go`
```go
package lower

import "aurago/internal/wasbas/ast"

// flowState holds per-function control-flow state. Task B10 replaces this file.
type flowState struct{}

func (fs *fnState) ifStmt(s *ast.IfStmt) { fs.todo(s) }

func (fs *fnState) selectStmt(s *ast.SelectStmt) { fs.todo(s) }

func (fs *fnState) forStmt(s *ast.ForStmt) { fs.todo(s) }

func (fs *fnState) doStmt(s *ast.DoStmt) { fs.todo(s) }

func (fs *fnState) whileStmt(s *ast.WhileStmt) { fs.todo(s) }

func (fs *fnState) exitStmt(s *ast.ExitStmt) { fs.todo(s) }

func (fs *fnState) continueStmt(s *ast.ContinueStmt) { fs.todo(s) }

func (fs *fnState) gotoStmt(s *ast.GoToStmt) { fs.todo(s) }

func (fs *fnState) label(s *ast.LabelStmt) { fs.todo(s) }

func (fs *fnState) returnStmt(s *ast.ReturnStmt) { fs.todo(s) }

func (fs *fnState) finishLabels() {}
```

File: `internal/wasbas/lower/calls.go`
```go
package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// User calls are lowered in Task B10, which replaces this file.

func (fs *fnState) userCall(c *sema.Call) (*ir.Value, types.Type) {
	panic(internalf("calls of %s are lowered in Task B10", c.Proc.Name))
}
```

File: `internal/wasbas/lower/arrays.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// Arrays are lowered in Task B11, which replaces this file.

func (fs *fnState) dimArray(sym *sema.Symbol, v *ast.DimVar) { fs.todo(v) }

func (fs *fnState) redim(s *ast.ReDimStmt) { fs.todo(s) }

func (fs *fnState) erase(s *ast.EraseStmt) { fs.todo(s) }

func (fs *fnState) elemLval(e *ast.CallExpr) lval {
	panic(internalf("array element access is lowered in Task B11"))
}

func (fs *fnState) bound(name string, args []*ir.Value, ts []types.Type) *ir.Value {
	panic(internalf("%s is lowered in Task B11", name))
}

func (fs *fnState) emptyArray(t *types.ArrayType) *ir.Value {
	panic(internalf("arrays are lowered in Task B11"))
}
```

File: `internal/wasbas/lower/structs.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// TYPE values are lowered in Task B11, which replaces this file.

func (l *lowerer) declareStructs() {
	if len(l.prog.Types) > 0 {
		panic(internalf("TYPE declarations are lowered in Task B11"))
	}
}

func (fs *fnState) newStruct(st *types.StructType) *ir.Value {
	panic(internalf("TYPE %s is lowered in Task B11", st.Name))
}

func (fs *fnState) assignStruct(lv lval, src *ir.Value) {
	panic(internalf("TYPE assignment is lowered in Task B11"))
}

func (fs *fnState) fieldLval(e *ast.SelectorExpr) lval {
	panic(internalf("field access is lowered in Task B11"))
}

func (fs *fnState) copyInParams() {}
```

File: `internal/wasbas/lower/io.go`
```go
package lower

import "aurago/internal/wasbas/ast"

// Input and DATA are lowered in Task B11, which replaces this file.

func (fs *fnState) input(s *ast.InputStmt) { fs.todo(s) }

func (fs *fnState) lineInput(s *ast.LineInputStmt) { fs.todo(s) }

func (fs *fnState) readStmt(s *ast.ReadStmt) { fs.todo(s) }

func (fs *fnState) restoreStmt(s *ast.RestoreStmt) { fs.todo(s) }

func (fs *fnState) initData() {}
```

- [ ] **Step 8: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/lower
go vet ./internal/wasbas/lower/
go test ./internal/wasbas/lower/ -count=1
```

Expected: no gofmt or vet output, then `ok  	aurago/internal/wasbas/lower`.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lower foundations with Braun SSA, expressions and simple statements" -- internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/expr.go internal/wasbas/lower/stmt.go internal/wasbas/lower/control.go internal/wasbas/lower/calls.go internal/wasbas/lower/arrays.go internal/wasbas/lower/structs.go internal/wasbas/lower/io.go internal/wasbas/lower/lower_test.go
```

### Task B10: lower control flow and user calls

**Files:**
- Modify (full rewrite, replaces the B9 stub): `internal/wasbas/lower/control.go`
- Modify (full rewrite, replaces the B9 stub): `internal/wasbas/lower/calls.go`
- Modify (full rewrite): `internal/wasbas/lower/lower_test.go`

**Design notes:**
- **Braun discipline.** Every block is sealed exactly once, after its last incoming edge exists:
  - If/ElseIf/Select test blocks and bodies: right after their branch.
  - Loop headers: after the back edge.
  - `done` and `next` blocks: when their construct ends.
  - Label blocks: at the end of the function, in creation order, which keeps the IR deterministic.
- **Statement ids.** Conditions evaluated after a nested body use the id of their own statement: ElseIf tests, Case tests, the For increment/test and Do-Loop conditions. `fs.sid` is reset to that id before they are lowered.
- **For** (P0-17). End and step are evaluated once. The loop test is `select(step < 0, i < end, i > end)` in the header, before the body. The increment wraps, or is checked under Option Checked.
- **Exit and Continue.** They search `flow.loops` for the innermost block of their kind (Select is a kind for Exit only). `Exit Sub/Function` and `Return` jump to `fs.exit`.
- **User calls** (P0-10).
  - Arguments are evaluated left to right, then the call is made.
  - A ByRef argument that is an lvalue (`Call.ByRefOut`) is resolved to its location before the call. The location is read for the copy-in and written from the extra result afterwards, so subscripts are evaluated once.
  - A tuple result is split with `extract`.

- [ ] **Step 1: Write the failing test** (full new content)

File: `internal/wasbas/lower/lower_test.go`
```go
package lower

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// compile checks and lowers src and fails the test on any diagnostic.
func compile(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	return m
}

func lines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

type runCase struct {
	name  string
	src   string
	stdin []string
	out   string
	stop  interp.StopReason
	exit  int
	err   int
	line  int
}

func runCases(t *testing.T, cases []runCase) {
	t.Helper()
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := compile(t, c.src)
			r := interp.Run(context.Background(), m, interp.Options{Stdin: c.stdin})
			stop := c.stop
			if stop == "" {
				stop = interp.StopDone
			}
			if r.Stop != stop || r.ExitCode != c.exit {
				t.Fatalf("stop %s exit %d (want %s %d), error %+v, internal %q, stdout %q", r.Stop, r.ExitCode, stop, c.exit, r.Error, r.Internal, r.Stdout)
			}
			if c.err != 0 {
				if r.Error == nil || r.Error.Number != c.err || r.Error.Line != c.line {
					t.Fatalf("error %+v, want %d at line %d", r.Error, c.err, c.line)
				}
				return
			}
			if r.Stdout != c.out {
				t.Fatalf("stdout\n got %q\nwant %q", r.Stdout, c.out)
			}
		})
	}
}

func TestExpressionsAndSimpleStatements(t *testing.T) {
	sp := strings.Repeat
	runCases(t, []runCase{
		{name: "arith", src: "Print 1 + 2; 7 \x5c 2; 7 Mod 3; -7 \x5c 2\n", out: " 3 3 1-3\n"},
		{name: "zones", src: "Print 7 \x5c 2, 7 Mod 3\n", out: " 3" + sp(" ", 12) + " 1\n"},
		{name: "double", src: "Print 0.1 + 0.2\n", out: " 0.30000000000000004\n"},
		{name: "concat", src: "Print \"a\" & 1 & \"b\"; Len(\"hey\")\n", out: "a1b 3\n"},
		{name: "vars", src: "Dim x As Integer = 5\nx += 2\nPrint x * 2\n", out: " 14\n"},
		{name: "strings", src: "Dim s As String = \"ab\"\ns &= \"cd\"\nPrint s, Mid(s, 2, 2); UCase(s)\n", out: "abcd" + sp(" ", 10) + "bcABCD\n"},
		{name: "booleans", src: "Print 1 < 2; 2 < 1; Not (1 < 2); \"abc\" < \"abd\"\n", out: "TrueFalseFalseTrue\n"},
		{name: "intrinsics", src: "Print Abs(-3); Sgn(-2.5); Int(-2.5); Fix(-2.5); CInt(2.5); CInt(3.5); Min(4, 9); Max(4.5, 1)\n", out: " 3-1-3-2 2 4 4 4.5\n"},
		{name: "bitwise", src: "Print Not 0; 5 And 3; 5 Or 3; 5 Xor 3\n", out: "-1 1 7 6\n"},
		{name: "wrap", src: "Dim i As Integer = 2147483647\nPrint i + 1\n", out: "-2147483648\n"},
		{name: "single", src: "Dim f As Single = 0.1\nPrint f; f * 3\n", out: " 0.1 0.3\n"},
		{name: "str val", src: "Print Str(1.5) & \"|\" & Str(-2) & \"|\" & Val(\"12.5\") * 2\n", out: "1.5|-2|25\n"},
		{name: "implicit", src: "Option Explicit Off\ny = 2.5\nPrint y * 2\n", out: " 5\n"},
		{name: "short circuit", src: "Dim z As Integer\nPrint (z <> 0) AndAlso (1 \x5c z > 0); (z = 0) OrElse (1 \x5c z > 0)\n", out: "FalseTrue\n"},
		{name: "end", src: "Print \"a\"\nEnd 3\n", out: "a\n", exit: 3},
		{name: "div zero", src: "Dim z As Integer\nPrint 1 \x5c z\n", stop: interp.StopError, err: 11, line: 2},
		{name: "checked", src: "Option Checked On\nDim i As Integer = 2147483647\ni = i + 1\n", stop: interp.StopError, err: 6, line: 3},
		{name: "cint range", src: "Dim d As Double = 3e9\nPrint CInt(d)\n", stop: interp.StopError, err: 6, line: 2},
	})
}

func TestControlFlowAndCalls(t *testing.T) {
	runCases(t, []runCase{
		{name: "if", src: lines("Dim x As Integer = 5", "If x > 3 Then", "  Print \"big\"", "ElseIf x > 1 Then", "  Print \"mid\"", "Else", "  Print \"small\"", "End If", "If x = 5 Then Print \"five\" Else Print \"other\""), out: "big\nfive\n"},
		{name: "elseif", src: lines("Dim x As Integer = 2", "If x > 3 Then", "  Print \"big\"", "ElseIf x > 1 Then", "  Print \"mid\"", "Else", "  Print \"small\"", "End If"), out: "mid\n"},
		{name: "select", src: lines("Dim i As Integer", "For i = 1 To 6", "  Select Case i", "    Case 1", "      Print \"one\";", "    Case 2, 3", "      Print \"few\";", "    Case 4 To 5", "      Print \"some\";", "    Case Is > 5", "      Print \"many\";", "  End Select", "Next", "Print", "Dim s As String = \"b\"", "Select Case s", "  Case \"a\"", "    Print 1", "  Case \"b\", \"c\"", "    Print 2", "  Case Else", "    Print 3", "End Select"), out: "onefewfewsomesomemany\n 2\n"},
		{name: "for step", src: lines("Dim i As Integer", "For i = 10 To 1 Step -3", "  Print i;", "Next", "Print", "For i = 1 To 0", "  Print \"never\"", "Next", "Print i"), out: " 10 7 4 1\n 1\n"},
		{name: "for double", src: lines("Dim d As Double", "For d = 0 To 1 Step 0.25", "  Print d;", "Next d", "Print"), out: " 0 0.25 0.5 0.75 1\n"},
		{name: "do forms", src: lines("Dim n As Integer", "Do While n < 3", "  n += 1", "Loop", "Print n;", "Do", "  n -= 1", "Loop Until n <= 0", "Print n;", "Do", "  n += 2", "  If n > 5 Then", "    Exit Do", "  End If", "Loop", "Print n;", "While n > 0", "  n -= 4", "Wend", "Print n"), out: " 3 0 6-2\n"},
		{name: "continue", src: lines("Dim i As Integer, s As Integer", "For i = 1 To 5", "  If i Mod 2 = 0 Then", "    Continue For", "  End If", "  s += i", "Next", "Print s"), out: " 9\n"},
		{name: "exit for in select", src: lines("Dim i As Integer", "For i = 1 To 10", "  Select Case i", "    Case 3", "      Exit For", "  End Select", "Next", "Print i"), out: " 3\n"},
		{name: "goto", src: lines("Dim i As Integer", "again:", "i += 1", "If i < 3 Then", "  GoTo again", "End If", "Print i", "GoTo done", "Print \"skipped\"", "done:", "Print \"end\""), out: " 3\nend\n"},
		{name: "recursion", src: lines("Function Fib(n As Integer) As Integer", "  If n < 2 Then", "    Fib = n", "  Else", "    Fib = Fib(n - 1) + Fib(n - 2)", "  End If", "End Function", "Print Fib(15)"), out: " 610\n"},
		{name: "return and exit", src: lines("Function Sign(x As Double) As Integer", "  If x > 0 Then", "    Return 1", "  End If", "  If x < 0 Then", "    Sign = -1", "    Exit Function", "  End If", "  Return 0", "End Function", "Print Sign(2.5); Sign(-1); Sign(0)"), out: " 1-1 0\n"},
		{name: "byref", src: lines("Sub Exchange(ByRef a As Integer, ByRef b As Integer)", "  Dim t As Integer = a", "  a = b", "  b = t", "End Sub", "Sub Bump(ByVal a As Integer)", "  a += 1", "End Sub", "Dim x As Integer = 1, y As Integer = 2", "Exchange x, y", "Bump x", "Print x; y"), out: " 2 1\n"},
		{name: "optional", src: lines("Function Add(a As Integer, Optional b As Integer = 10) As Integer", "  Add = a + b", "End Function", "Print Add(1); Add(1, 2)"), out: " 11 3\n"},
		{name: "static and globals", src: lines("Dim total As Integer", "Sub Acc(ByRef v As Integer)", "  Static calls As Integer", "  calls += 1", "  total += v", "  v = calls", "End Sub", "Dim k As Integer = 5", "Acc k", "Acc k + 1", "Print total; k"), out: " 7 1\n"},
		{name: "parenless call", src: lines("Function Greet() As String", "  Greet = \"hi\"", "End Function", "Print Greet & \"!\"; Greet()"), out: "hi!hi\n"},
		{name: "end in sub", src: lines("Sub Quit()", "  End 4", "End Sub", "Print \"x\"", "Quit", "Print \"y\""), out: "x\n", exit: 4},
		{name: "error in function", src: lines("Function Div(a As Integer, b As Integer) As Integer", "  Div = a \x5c b", "End Function", "Print Div(1, 0)"), stop: interp.StopError, err: 11, line: 2},
	})
}

func TestStmtIDsAndShape(t *testing.T) {
	m := compile(t, "Dim a As Integer\nPrint a\n\nPrint 2\n")
	if m.Level != ir.L0 || m.Entry == nil || m.Entry.Name != "$main" || len(m.Stmts) != 3 || m.Stmts[2].Line != 4 || len(m.Files) != 1 || m.Files[0] != "main.bas" {
		t.Fatalf("module shape: level %s, stmts %+v, files %v", m.Level, m.Stmts, m.Files)
	}
	var ids []int64
	for _, b := range m.Entry.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStmtMark {
				ids = append(ids, v.AuxInt)
			}
		}
	}
	if len(ids) != 3 || ids[0] != 0 || ids[1] != 1 || ids[2] != 2 {
		t.Fatalf("stmt marks %v", ids)
	}
	found := false
	for _, h := range m.Hosts {
		found = found || h.FullName() == "wb.print_str"
	}
	if !found {
		t.Fatal("wb.print_str is not imported")
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/lower/ -count=1
```

Expected: FAIL. `TestControlFlowAndCalls` fails with `lower: [... WB9001 ... *ast.IfStmt is not lowered yet ...]` (and similar for the other control statements and user calls). `TestExpressionsAndSimpleStatements` and `TestStmtIDsAndShape` still pass.

- [ ] **Step 3: Implement control flow**

File: `internal/wasbas/lower/control.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// loopCtx is an enclosing For/Do/While/Select block, the target of Exit and Continue.
type loopCtx struct {
	kind ast.BlockKind
	exit *ir.Block
	next *ir.Block
}

// flowState holds per-function control-flow state.
type flowState struct {
	loops      []loopCtx
	labels     map[*ast.LabelStmt]*ir.Block
	labelOrder []*ir.Block
}

// start seals b (all its predecessors exist) and makes it the current block.
func (fs *fnState) start(b *ir.Block) {
	fs.seal(b)
	fs.b = b
}

// branch ends the current block with `if c then … else …`.
func (fs *fnState) branch(c *ir.Value, then, els *ir.Block) {
	fs.cur().SetIf(c, ir.Edge{To: then}, ir.Edge{To: els})
	fs.b = nil
}

func (fs *fnState) push(kind ast.BlockKind, exit, next *ir.Block) {
	fs.flow.loops = append(fs.flow.loops, loopCtx{kind: kind, exit: exit, next: next})
}

func (fs *fnState) pop() { fs.flow.loops = fs.flow.loops[:len(fs.flow.loops)-1] }

func (fs *fnState) innermost(k ast.BlockKind) loopCtx {
	for i := len(fs.flow.loops) - 1; i >= 0; i-- {
		if fs.flow.loops[i].kind == k {
			return fs.flow.loops[i]
		}
	}
	panic(internalf("no enclosing block of kind %d", k))
}

func (fs *fnState) ifStmt(s *ast.IfStmt) {
	id := fs.sid
	done := fs.f.NewBlock()
	conds := []ast.Expr{s.Cond}
	bodies := [][]ast.Stmt{s.Then}
	for _, c := range s.ElseIfs {
		conds = append(conds, c.Cond)
		bodies = append(bodies, c.Body)
	}
	for i, c := range conds {
		fs.sid = id
		then, next := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.cond(c), then, next)
		fs.start(then)
		fs.stmts(bodies[i])
		fs.jump(done)
		fs.start(next)
	}
	fs.stmts(s.Else)
	fs.jump(done)
	fs.start(done)
}

func (fs *fnState) selectStmt(s *ast.SelectStmt) {
	id := fs.sid
	subj, st := fs.exprT(s.Subject)
	done := fs.f.NewBlock()
	fs.push(ast.BlockSelect, done, nil)
	for _, cl := range s.Cases {
		fs.sid = id
		if cl.Else {
			fs.stmts(cl.Body)
			fs.jump(done)
			break
		}
		body := fs.f.NewBlock()
		for _, item := range cl.Items {
			next := fs.f.NewBlock()
			fs.branch(fs.caseTest(item, subj, st), body, next)
			fs.start(next)
		}
		miss := fs.b
		fs.start(body)
		fs.stmts(cl.Body)
		fs.jump(done)
		fs.b = miss
	}
	fs.pop()
	fs.jump(done)
	fs.start(done)
}

// caseTest returns a Boolean (-1/0) for one Case item.
func (fs *fnState) caseTest(item *ast.CaseItem, subj *ir.Value, st types.Type) *ir.Value {
	x, xt := fs.exprT(item.X)
	switch item.Kind {
	case ast.CaseRange:
		lo := fs.compare(ir.OpGe, subj, st, x, xt)
		y, yt := fs.exprT(item.Y)
		hi := fs.compare(ir.OpLe, subj, st, y, yt)
		return fs.v(ir.OpAnd, ir.I32, lo, hi)
	case ast.CaseIs:
		op, ok := cmpOps[item.Op]
		if !ok {
			panic(internalf("Case Is operator %d", item.Op))
		}
		return fs.compare(op, subj, st, x, xt)
	}
	return fs.compare(ir.OpEq, subj, st, x, xt)
}

// forStmt follows P0-17: end and step once; test `step < 0 ? i < end : i > end` before the body.
func (fs *fnState) forStmt(s *ast.ForStmt) {
	id := fs.sid
	sym := fs.symOf(s.Var)
	vt := sym.Type
	it := fs.l.irType(vt)
	start, t0 := fs.exprT(s.Start)
	start = fs.convert(start, t0, vt)
	end, t1 := fs.exprT(s.End)
	end = fs.convert(end, t1, vt)
	var step *ir.Value
	if s.Step != nil {
		v, t := fs.exprT(s.Step)
		step = fs.convert(v, t, vt)
	} else {
		step = fs.convert(fs.i32(1), types.TInteger, vt)
	}
	down := fs.v(ir.OpLt, ir.I32, step, fs.zeroIR(it))
	fs.store(sym, start)
	head, body, next, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	i := fs.load(sym)
	over := fs.v(ir.OpSelect, ir.I32, down, fs.v(ir.OpLt, ir.I32, i, end), fs.v(ir.OpGt, ir.I32, i, end))
	fs.branch(over, done, body)
	fs.start(body)
	fs.push(ast.BlockFor, done, next)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(next)
	fs.start(next)
	fs.sid = id
	iv := fs.load(sym)
	if it.IsInt() && fs.l.checked {
		fs.check(ir.ArithAdd, iv, step)
	}
	fs.store(sym, fs.v(ir.OpAdd, it, iv, step))
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

// loopTest branches to again while the condition holds (Until: while it does not hold).
func (fs *fnState) loopTest(c ast.Expr, until bool, again, out *ir.Block) {
	v := fs.cond(c)
	if until {
		fs.branch(v, out, again)
	} else {
		fs.branch(v, again, out)
	}
}

func (fs *fnState) doStmt(s *ast.DoStmt) {
	id := fs.sid
	head, body, latch, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	if s.Test == ast.DoPre {
		fs.loopTest(s.Cond, s.Until, body, done)
	} else {
		fs.jump(body)
	}
	fs.start(body)
	fs.push(ast.BlockDo, done, latch)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(latch)
	fs.start(latch)
	fs.sid = id
	if s.Test == ast.DoPost {
		fs.loopTest(s.Cond, s.Until, head, done)
	} else {
		fs.jump(head)
	}
	fs.seal(head)
	fs.start(done)
}

func (fs *fnState) whileStmt(s *ast.WhileStmt) {
	head, body, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	fs.loopTest(s.Cond, false, body, done)
	fs.start(body)
	fs.push(ast.BlockWhile, done, head)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

func (fs *fnState) exitStmt(s *ast.ExitStmt) {
	if s.Kind == ast.BlockSub || s.Kind == ast.BlockFunction {
		fs.jump(fs.exit)
		return
	}
	fs.jump(fs.innermost(s.Kind).exit)
}

func (fs *fnState) continueStmt(s *ast.ContinueStmt) {
	fs.jump(fs.innermost(s.Kind).next)
}

// labelBlock returns the block that starts at label l; label blocks are sealed by finishLabels.
func (fs *fnState) labelBlock(l *ast.LabelStmt) *ir.Block {
	if fs.flow.labels == nil {
		fs.flow.labels = map[*ast.LabelStmt]*ir.Block{}
	}
	b := fs.flow.labels[l]
	if b == nil {
		b = fs.f.NewBlock()
		fs.flow.labels[l] = b
		fs.flow.labelOrder = append(fs.flow.labelOrder, b)
	}
	return b
}

func (fs *fnState) gotoStmt(s *ast.GoToStmt) {
	target := fs.l.info.Labels[s.Label]
	if target == nil {
		panic(internalf("GoTo %s has no target", s.Label.Name))
	}
	fs.jump(fs.labelBlock(target))
}

func (fs *fnState) label(s *ast.LabelStmt) {
	b := fs.labelBlock(s)
	fs.jump(b)
	fs.b = b
}

func (fs *fnState) finishLabels() {
	for _, b := range fs.flow.labelOrder {
		fs.seal(b)
	}
}

func (fs *fnState) returnStmt(s *ast.ReturnStmt) {
	if s.Value != nil && fs.proc != nil && fs.proc.Result != nil {
		res := fs.proc.Result
		v, t := fs.exprT(s.Value)
		if res.Type.Kind() == types.Struct {
			fs.assignStruct(fs.symLval(res), v)
		} else {
			fs.store(res, fs.convert(v, t, res.Type))
		}
	}
	fs.jump(fs.exit)
}
```

- [ ] **Step 4: Implement user calls**

File: `internal/wasbas/lower/calls.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// userCall calls a user procedure. Arguments are evaluated left to right. A ByRef argument
// that is an lvalue is resolved to its location before the call, read for the copy-in and
// written back from the extra results afterwards (copy-in/copy-out, P0-10).
func (fs *fnState) userCall(c *sema.Call) (*ir.Value, types.Type) {
	p := c.Proc
	f := fs.l.funcs[p]
	if f == nil {
		panic(internalf("procedure %s has no IR function", p.Name))
	}
	args := make([]*ir.Value, len(p.Params))
	outs := make([]*lval, len(p.Params))
	for i, ps := range p.Params {
		var arg ast.Expr
		if i < len(c.Args) {
			arg = c.Args[i]
		}
		switch {
		case arg != nil && i < len(c.ByRefOut) && c.ByRefOut[i]:
			lv := fs.lvalue(arg)
			outs[i] = &lv
			args[i] = fs.convert(lv.load(), lv.t, ps.Type)
		case arg != nil:
			v, t := fs.exprT(arg)
			args[i] = fs.convert(v, t, ps.Type)
		default:
			d := defaultArg(c, ps, i)
			args[i] = fs.convert(fs.constVal(*d), d.Type, ps.Type)
		}
	}
	t := ir.Void
	switch len(f.Results) {
	case 0:
	case 1:
		t = f.Results[0]
	default:
		t = ir.Tuple(f.Results...)
	}
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
	result := func(i int) *ir.Value {
		if len(f.Results) == 1 {
			return call
		}
		e := fs.v(ir.OpExtract, f.Results[i], call)
		e.AuxInt = int64(i)
		return e
	}
	k := 0
	var ret *ir.Value
	if p.Result != nil {
		ret = result(0)
		k = 1
	}
	for i, ps := range p.Params {
		if !copyOut(ps) {
			continue
		}
		if outs[i] != nil {
			outs[i].store(fs.convert(result(k), ps.Type, outs[i].t))
		}
		k++
	}
	rt := c.Result
	if rt == nil {
		rt = types.TVoid
	}
	return ret, rt
}

func defaultArg(c *sema.Call, ps *sema.Symbol, i int) *types.ConstValue {
	if i < len(c.Defaults) && c.Defaults[i] != nil {
		return c.Defaults[i]
	}
	if ps.Param != nil && ps.Param.Default != nil {
		return ps.Param.Default
	}
	panic(internalf("argument %d of %s is missing", i+1, c.Proc.Name))
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/lower
go vet ./internal/wasbas/lower/
go test ./internal/wasbas/lower/ -count=1
```

Expected: no gofmt or vet output, then `ok  	aurago/internal/wasbas/lower`.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lower control flow, GoTo and user calls with ByRef copy-out" -- internal/wasbas/lower/control.go internal/wasbas/lower/calls.go internal/wasbas/lower/lower_test.go
```

### Task B11: lower arrays, TYPE values, Input and DATA, plus the builtin binding check

**Files:**
- Modify (full rewrite, replaces the B9 stub): `internal/wasbas/lower/arrays.go`
- Modify (full rewrite, replaces the B9 stub): `internal/wasbas/lower/structs.go`
- Modify (full rewrite, replaces the B9 stub): `internal/wasbas/lower/io.go`
- Modify: `internal/wasbas/lower/lower.go` (remove the B9 `todo` helper)
- Create: `internal/wasbas/lower/bindings_test.go`
- Modify (full rewrite): `internal/wasbas/lower/lower_test.go`

**Design notes:**
- **Array object.** An array is `$arr_<tag>_<rank>` with fields `data, lb0, len0, lb1, len1, …`.
  - It is never null (P0-8). An unallocated array has every dimension at lb 0, len 0.
  - Array params share the object. ReDim and Erase therefore mutate the object in place (`struct.set`); Dim stores a new object.
- **Element access.** For each subscript: `rel = sub − lb` (i32 wrap), then `check.bounds rel, len`, then `flat = flat·len + rel` (row-major). Subscripts and the data reference are evaluated once, when the lvalue is created.
- **Allocation.**
  - Each dimension's length comes from `rt_arr_dim(lb, ub, stmt)`. The product of the lengths comes from `rt_arr_mul`.
  - `data.new` fills numeric and string elements.
  - TYPE elements get a fresh `$new_<T>` each, set in a loop.
- **ReDim Preserve** works on any dimension. It walks the old flat index, decomposes it row-major, maps it to absolute indices, and copies the element if it lies inside the new bounds. TYPE elements are moved by reference, because the old data is discarded.
- **Erase.** A dynamic array becomes unallocated. A fixed array gets fresh default elements.
- **TYPEs.**
  - Each TYPE becomes `$T_<Name>`. A nested TYPE field is a ref; a fixed array field is a ref to an array object with constant bounds.
  - `$new_<Name>` builds the default value, and `$copy_<Name>(dst, src)` copies deeply: strings are shared, nested TYPEs are copied recursively, and fixed array fields are copied element-wise. Both are `FuncGen` functions, generated on demand.
  - A ByVal TYPE parameter is always copied at entry. That is semantically safe and does not depend on how `Symbol.Written` treats field stores.
- **Input** (P0-21):
  - The prompt is printed first: `"p? "` for `;`, `"p"` for `,`, `"? "` with no prompt.
  - Then `wb.input_line` reads the line, and each target gets `rt_input_field(line, k)`. Numeric targets go through `wb.parse_f64` plus the assignment conversion.
  - `Line Input` prints its prompt verbatim.
- **DATA** (P0-20). `initData` (called in `$main`'s prologue when READ or RESTORE occurs) fills `$rt_data_kind/num/str` and zeroes `$rt_data_pos`. `Restore label` uses `Program.DataLabels`.

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/lower/bindings_test.go`
```go
package lower

import (
	"fmt"
	"testing"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

var intrinsics = map[string]bool{"len": true, "abs": true, "sgn": true, "int": true, "fix": true, "cint": true, "clng": true, "csng": true, "cdbl": true, "min": true, "max": true, "lbound": true, "ubound": true}

func hostVal(t types.Type) host.ValType {
	if t == nil {
		return 0
	}
	switch t.Kind() {
	case types.Integer, types.Boolean:
		return host.VI32
	case types.Long:
		return host.VI64
	case types.Single:
		return host.VF32
	case types.Double:
		return host.VF64
	case types.String:
		return host.VStr
	}
	return 0
}

func hasResult(t types.Type) bool { return t != nil && t.Kind() != types.Void }

// TestBuiltinBindings cross-checks every builtin overload against rtlib and the host registry.
func TestBuiltinBindings(t *testing.T) {
	rt := map[string]bool{}
	for _, n := range rtlib.Names() {
		rt[n] = true
	}
	for _, b := range builtins.All {
		for i, ov := range b.Overloads {
			where := fmt.Sprintf("%s overload %d (%s)", b.Name, i, ov.Target)
			switch ov.Bind {
			case builtins.BindIntrinsic:
				if !intrinsics[ov.Target] {
					t.Errorf("%s: unknown intrinsic", where)
				}
			case builtins.BindRtlib:
				if !rt[ov.Target] {
					t.Errorf("%s: not an rtlib function", where)
					continue
				}
				m := ir.NewModule("b")
				f := rtlib.Require(m, ov.Target)
				want := len(ov.Params)
				if ov.Stmt {
					want++
				}
				if len(f.Params) != want {
					t.Errorf("%s: rtlib has %d params, want %d", where, len(f.Params), want)
					continue
				}
				for k, p := range ov.Params {
					if vt := hostVal(p.Type); vt != 0 && !f.Params[k].Equal(host.IRType(m, vt)) {
						t.Errorf("%s: param %d is %s", where, k, f.Params[k])
					}
				}
				if ov.Stmt && !f.Params[want-1].Equal(ir.I32) {
					t.Errorf("%s: stmt param is %s", where, f.Params[want-1])
				}
				if hasResult(ov.Result) != (len(f.Results) == 1) || (hasResult(ov.Result) && !f.Results[0].Equal(host.IRType(m, hostVal(ov.Result)))) {
					t.Errorf("%s: results %v for %v", where, f.Results, ov.Result)
				}
			case builtins.BindHost:
				imp, ok := host.Lookup(ov.Target)
				if !ok {
					t.Errorf("%s: not a host import", where)
					continue
				}
				if len(imp.Params) != len(ov.Params) || imp.ErrCode != ov.ErrCode || imp.Suspends != b.Suspends {
					t.Errorf("%s: import %+v does not match the overload", where, imp)
					continue
				}
				for k, p := range ov.Params {
					if hostVal(p.Type) != imp.Params[k] {
						t.Errorf("%s: param %d type %v, import has %v", where, k, p.Type, imp.Params[k])
					}
				}
				switch {
				case ov.ErrCode:
					if hasResult(ov.Result) || len(imp.Results) != 1 || imp.Results[0] != host.VI32 {
						t.Errorf("%s: ErrCode import must return one VI32 and the builtin nothing", where)
					}
				case hasResult(ov.Result):
					if len(imp.Results) != 1 || imp.Results[0] != hostVal(ov.Result) {
						t.Errorf("%s: import results %v for %v", where, imp.Results, ov.Result)
					}
				default:
					if len(imp.Results) != 0 {
						t.Errorf("%s: import returns %v for a Sub", where, imp.Results)
					}
				}
			}
		}
	}
}
```

File: `internal/wasbas/lower/lower_test.go`
```go
package lower

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// compile checks and lowers src and fails the test on any diagnostic.
func compile(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	return m
}

func lines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

type runCase struct {
	name  string
	src   string
	stdin []string
	out   string
	stop  interp.StopReason
	exit  int
	err   int
	line  int
}

func runCases(t *testing.T, cases []runCase) {
	t.Helper()
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := compile(t, c.src)
			r := interp.Run(context.Background(), m, interp.Options{Stdin: c.stdin})
			stop := c.stop
			if stop == "" {
				stop = interp.StopDone
			}
			if r.Stop != stop || r.ExitCode != c.exit {
				t.Fatalf("stop %s exit %d (want %s %d), error %+v, internal %q, stdout %q", r.Stop, r.ExitCode, stop, c.exit, r.Error, r.Internal, r.Stdout)
			}
			if c.err != 0 {
				if r.Error == nil || r.Error.Number != c.err || r.Error.Line != c.line {
					t.Fatalf("error %+v, want %d at line %d", r.Error, c.err, c.line)
				}
				return
			}
			if r.Stdout != c.out {
				t.Fatalf("stdout\n got %q\nwant %q", r.Stdout, c.out)
			}
		})
	}
}

func TestExpressionsAndSimpleStatements(t *testing.T) {
	sp := strings.Repeat
	runCases(t, []runCase{
		{name: "arith", src: "Print 1 + 2; 7 \x5c 2; 7 Mod 3; -7 \x5c 2\n", out: " 3 3 1-3\n"},
		{name: "zones", src: "Print 7 \x5c 2, 7 Mod 3\n", out: " 3" + sp(" ", 12) + " 1\n"},
		{name: "double", src: "Print 0.1 + 0.2\n", out: " 0.30000000000000004\n"},
		{name: "concat", src: "Print \"a\" & 1 & \"b\"; Len(\"hey\")\n", out: "a1b 3\n"},
		{name: "vars", src: "Dim x As Integer = 5\nx += 2\nPrint x * 2\n", out: " 14\n"},
		{name: "strings", src: "Dim s As String = \"ab\"\ns &= \"cd\"\nPrint s, Mid(s, 2, 2); UCase(s)\n", out: "abcd" + sp(" ", 10) + "bcABCD\n"},
		{name: "booleans", src: "Print 1 < 2; 2 < 1; Not (1 < 2); \"abc\" < \"abd\"\n", out: "TrueFalseFalseTrue\n"},
		{name: "intrinsics", src: "Print Abs(-3); Sgn(-2.5); Int(-2.5); Fix(-2.5); CInt(2.5); CInt(3.5); Min(4, 9); Max(4.5, 1)\n", out: " 3-1-3-2 2 4 4 4.5\n"},
		{name: "bitwise", src: "Print Not 0; 5 And 3; 5 Or 3; 5 Xor 3\n", out: "-1 1 7 6\n"},
		{name: "wrap", src: "Dim i As Integer = 2147483647\nPrint i + 1\n", out: "-2147483648\n"},
		{name: "single", src: "Dim f As Single = 0.1\nPrint f; f * 3\n", out: " 0.1 0.3\n"},
		{name: "str val", src: "Print Str(1.5) & \"|\" & Str(-2) & \"|\" & Val(\"12.5\") * 2\n", out: "1.5|-2|25\n"},
		{name: "implicit", src: "Option Explicit Off\ny = 2.5\nPrint y * 2\n", out: " 5\n"},
		{name: "short circuit", src: "Dim z As Integer\nPrint (z <> 0) AndAlso (1 \x5c z > 0); (z = 0) OrElse (1 \x5c z > 0)\n", out: "FalseTrue\n"},
		{name: "end", src: "Print \"a\"\nEnd 3\n", out: "a\n", exit: 3},
		{name: "div zero", src: "Dim z As Integer\nPrint 1 \x5c z\n", stop: interp.StopError, err: 11, line: 2},
		{name: "checked", src: "Option Checked On\nDim i As Integer = 2147483647\ni = i + 1\n", stop: interp.StopError, err: 6, line: 3},
		{name: "cint range", src: "Dim d As Double = 3e9\nPrint CInt(d)\n", stop: interp.StopError, err: 6, line: 2},
	})
}

func TestControlFlowAndCalls(t *testing.T) {
	runCases(t, []runCase{
		{name: "if", src: lines("Dim x As Integer = 5", "If x > 3 Then", "  Print \"big\"", "ElseIf x > 1 Then", "  Print \"mid\"", "Else", "  Print \"small\"", "End If", "If x = 5 Then Print \"five\" Else Print \"other\""), out: "big\nfive\n"},
		{name: "elseif", src: lines("Dim x As Integer = 2", "If x > 3 Then", "  Print \"big\"", "ElseIf x > 1 Then", "  Print \"mid\"", "Else", "  Print \"small\"", "End If"), out: "mid\n"},
		{name: "select", src: lines("Dim i As Integer", "For i = 1 To 6", "  Select Case i", "    Case 1", "      Print \"one\";", "    Case 2, 3", "      Print \"few\";", "    Case 4 To 5", "      Print \"some\";", "    Case Is > 5", "      Print \"many\";", "  End Select", "Next", "Print", "Dim s As String = \"b\"", "Select Case s", "  Case \"a\"", "    Print 1", "  Case \"b\", \"c\"", "    Print 2", "  Case Else", "    Print 3", "End Select"), out: "onefewfewsomesomemany\n 2\n"},
		{name: "for step", src: lines("Dim i As Integer", "For i = 10 To 1 Step -3", "  Print i;", "Next", "Print", "For i = 1 To 0", "  Print \"never\"", "Next", "Print i"), out: " 10 7 4 1\n 1\n"},
		{name: "for double", src: lines("Dim d As Double", "For d = 0 To 1 Step 0.25", "  Print d;", "Next d", "Print"), out: " 0 0.25 0.5 0.75 1\n"},
		{name: "do forms", src: lines("Dim n As Integer", "Do While n < 3", "  n += 1", "Loop", "Print n;", "Do", "  n -= 1", "Loop Until n <= 0", "Print n;", "Do", "  n += 2", "  If n > 5 Then", "    Exit Do", "  End If", "Loop", "Print n;", "While n > 0", "  n -= 4", "Wend", "Print n"), out: " 3 0 6-2\n"},
		{name: "continue", src: lines("Dim i As Integer, s As Integer", "For i = 1 To 5", "  If i Mod 2 = 0 Then", "    Continue For", "  End If", "  s += i", "Next", "Print s"), out: " 9\n"},
		{name: "exit for in select", src: lines("Dim i As Integer", "For i = 1 To 10", "  Select Case i", "    Case 3", "      Exit For", "  End Select", "Next", "Print i"), out: " 3\n"},
		{name: "goto", src: lines("Dim i As Integer", "again:", "i += 1", "If i < 3 Then", "  GoTo again", "End If", "Print i", "GoTo done", "Print \"skipped\"", "done:", "Print \"end\""), out: " 3\nend\n"},
		{name: "recursion", src: lines("Function Fib(n As Integer) As Integer", "  If n < 2 Then", "    Fib = n", "  Else", "    Fib = Fib(n - 1) + Fib(n - 2)", "  End If", "End Function", "Print Fib(15)"), out: " 610\n"},
		{name: "return and exit", src: lines("Function Sign(x As Double) As Integer", "  If x > 0 Then", "    Return 1", "  End If", "  If x < 0 Then", "    Sign = -1", "    Exit Function", "  End If", "  Return 0", "End Function", "Print Sign(2.5); Sign(-1); Sign(0)"), out: " 1-1 0\n"},
		{name: "byref", src: lines("Sub Exchange(ByRef a As Integer, ByRef b As Integer)", "  Dim t As Integer = a", "  a = b", "  b = t", "End Sub", "Sub Bump(ByVal a As Integer)", "  a += 1", "End Sub", "Dim x As Integer = 1, y As Integer = 2", "Exchange x, y", "Bump x", "Print x; y"), out: " 2 1\n"},
		{name: "optional", src: lines("Function Add(a As Integer, Optional b As Integer = 10) As Integer", "  Add = a + b", "End Function", "Print Add(1); Add(1, 2)"), out: " 11 3\n"},
		{name: "static and globals", src: lines("Dim total As Integer", "Sub Acc(ByRef v As Integer)", "  Static calls As Integer", "  calls += 1", "  total += v", "  v = calls", "End Sub", "Dim k As Integer = 5", "Acc k", "Acc k + 1", "Print total; k"), out: " 7 1\n"},
		{name: "parenless call", src: lines("Function Greet() As String", "  Greet = \"hi\"", "End Function", "Print Greet & \"!\"; Greet()"), out: "hi!hi\n"},
		{name: "end in sub", src: lines("Sub Quit()", "  End 4", "End Sub", "Print \"x\"", "Quit", "Print \"y\""), out: "x\n", exit: 4},
		{name: "error in function", src: lines("Function Div(a As Integer, b As Integer) As Integer", "  Div = a \x5c b", "End Function", "Print Div(1, 0)"), stop: interp.StopError, err: 11, line: 2},
	})
}

func TestArraysTypesAndIO(t *testing.T) {
	runCases(t, []runCase{
		{name: "array", src: lines("Dim a(1 To 3) As Integer", "Dim i As Integer", "For i = 1 To 3", "  a(i) = i * i", "Next", "Print a(1); a(2); a(3); LBound(a); UBound(a)"), out: " 1 4 9 1 3\n"},
		{name: "2d", src: lines("Dim m(2, 3) As Double", "m(2, 3) = 1.5", "Print m(2, 3); UBound(m, 2); LBound(m, 1)"), out: " 1.5 3 0\n"},
		{name: "subscript error", src: lines("Dim m(2, 3) As Double", "Print m(3, 0)"), stop: interp.StopError, err: 9, line: 2},
		{name: "dimension error", src: lines("Dim m(2) As Integer", "Print UBound(m, 2)"), stop: interp.StopError, err: 9, line: 2},
		{name: "redim preserve", src: lines("Dim d() As String", "Print UBound(d);", "ReDim d(2)", "d(0) = \"a\"", "d(1) = \"b\"", "d(2) = \"c\"", "ReDim Preserve d(1 To 3)", "Print d(1); d(2); d(3) = \"\"; UBound(d)"), out: "-1bcTrue 3\n"},
		{name: "preserve 2d", src: lines("Dim g(,) As Integer", "ReDim g(1, 1)", "g(0, 0) = 1", "g(0, 1) = 2", "g(1, 0) = 3", "g(1, 1) = 4", "ReDim Preserve g(2, 2)", "Print g(0, 0); g(0, 1); g(1, 0); g(1, 1); g(2, 2)"), out: " 1 2 3 4 0\n"},
		{name: "erase", src: lines("Dim e() As Integer", "ReDim e(3)", "e(3) = 7", "Erase e", "Print UBound(e)"), out: "-1\n"},
		{name: "array param", src: lines("Sub Fill(arr() As Integer, n As Integer)", "  ReDim arr(n)", "  Dim i As Integer", "  For i = 0 To n", "    arr(i) = i * 10", "  Next", "End Sub", "Dim v() As Integer", "Fill v, 2", "Print UBound(v); v(2)"), out: " 2 20\n"},
		{name: "types", src: lines("Type Point", "  X As Double", "  Y As Double", "End Type", "Type Seg", "  A As Point", "  B As Point", "  Tag As String", "  Pts(1 To 2) As Integer", "End Type", "Dim s As Seg", "s.A.X = 1", "s.B.Y = 2.5", "s.Tag = \"t\"", "s.Pts(2) = 9", "Dim c As Seg", "c = s", "s.A.X = 7", "Print c.A.X; c.B.Y; c.Tag; c.Pts(2); s.A.X"), out: " 1 2.5t 9 7\n"},
		{name: "type params", src: lines("Type Box", "  N As Integer", "End Type", "Sub ByV(q As Box)", "  q.N = 99", "End Sub", "Sub ByR(ByRef q As Box)", "  q.N = 42", "End Sub", "Dim bx As Box", "bx.N = 1", "ByV bx", "Print bx.N;", "ByR bx", "Print bx.N"), out: " 1 42\n"},
		{name: "type array", src: lines("Type Box", "  N As Integer", "End Type", "Dim bs(2) As Box", "bs(1).N = 5", "Dim q As Box", "q = bs(1)", "q.N = 6", "Print bs(0).N; bs(1).N; q.N"), out: " 0 5 6\n"},
		{name: "data", src: lines("Data 1, -2.5, \"x\"", "Data 7", "Dim a As Integer, b As Double, s As String, t As String", "Read a, b, s", "Print a; b; s", "Restore", "Read t", "Print t"), out: " 1-2.5x\n1\n"},
		{name: "restore label", src: lines("Data 1, 2", "more:", "Data 3", "Dim x As Integer", "Restore more", "Read x", "Print x"), out: " 3\n"},
		{name: "out of data", src: lines("Data 1", "Dim x As Integer", "Read x", "Read x"), stop: interp.StopError, err: 4, line: 4},
		{name: "data mismatch", src: lines("Data \"s\"", "Dim x As Integer", "Read x"), stop: interp.StopError, err: 13, line: 3},
		{name: "input", src: lines("Dim n As Integer, s As String", "Input \"Name\"; s", "Input n", "Print s; n * 2"), stdin: []string{"Bob", "21"}, out: "Name? Bob\n? 21\nBob 42\n"},
		{name: "input fields", src: lines("Dim x As Integer, y As Integer, t As String", "Input x, y", "Line Input \"> \"; t", "Print x + y; t"), stdin: []string{"3, 4", "a, b"}, out: "? 3, 4\n> a, b\n 7a, b\n"},
		{name: "input exhausted", src: lines("Dim s As String", "Input s"), out: "? ", stop: interp.StopInputExhausted},
		{name: "rnd", src: lines("Randomize 1", "Print Rnd() < 1; Rnd(0) = Rnd(0)"), out: "TrueTrue\n"},
		{name: "locate error", src: lines("Print \"a\"", "Locate 30, 1"), stop: interp.StopError, err: 5, line: 2},
		{name: "sleep timer", src: lines("Sleep 100", "Print Timer"), out: " 0.1\n"},
	})
}

func TestStmtIDsAndShape(t *testing.T) {
	m := compile(t, "Dim a As Integer\nPrint a\n\nPrint 2\n")
	if m.Level != ir.L0 || m.Entry == nil || m.Entry.Name != "$main" || len(m.Stmts) != 3 || m.Stmts[2].Line != 4 || len(m.Files) != 1 || m.Files[0] != "main.bas" {
		t.Fatalf("module shape: level %s, stmts %+v, files %v", m.Level, m.Stmts, m.Files)
	}
	var ids []int64
	for _, b := range m.Entry.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpStmtMark {
				ids = append(ids, v.AuxInt)
			}
		}
	}
	if len(ids) != 3 || ids[0] != 0 || ids[1] != 1 || ids[2] != 2 {
		t.Fatalf("stmt marks %v", ids)
	}
	found := false
	for _, h := range m.Hosts {
		found = found || h.FullName() == "wb.print_str"
	}
	if !found {
		t.Fatal("wb.print_str is not imported")
	}
}

func TestRNGSeededFirstAndGeneratedFuncs(t *testing.T) {
	m := compile(t, "Print Rnd()\n")
	vals := m.Entry.Entry().Values
	if len(vals) < 2 || vals[0].Op != ir.OpConstF64 || vals[1].Op != ir.OpCall || vals[1].Func.Name != "$rt_rnd_seed" {
		t.Fatal("$main must start with call $rt_rnd_seed(0.0)")
	}
	m = compile(t, lines("Type Box", "  N As Integer", "End Type", "Dim a As Box, b As Box", "a = b"))
	for _, name := range []string{"$new_Box", "$copy_Box"} {
		f := m.FuncByName(name)
		if f == nil || f.Kind != ir.FuncGen {
			t.Errorf("%s missing or not FuncGen", name)
		}
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/lower/ -count=1
```

Expected: FAIL. `TestArraysTypesAndIO` and `TestRNGSeededFirstAndGeneratedFuncs` fail with WB9001 messages from the B9 stubs (`... is lowered in Task B11`, `*ast.InputStmt is not lowered yet`). The other tests pass, including `TestBuiltinBindings`.

- [ ] **Step 3: Implement arrays**

File: `internal/wasbas/lower/arrays.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// arrHeap returns the array object type of t and its data type.
func (fs *fnState) arrHeap(t *types.ArrayType) (*ir.HeapType, *ir.HeapType) {
	h := fs.l.irType(t).Heap
	return h, h.Data
}

func (fs *fnState) sget(h *ir.HeapType, obj *ir.Value, field int) *ir.Value {
	v := fs.v(ir.OpStructGet, h.Fields[field].Type, obj)
	v.Heap = h
	v.AuxInt = int64(field)
	return v
}

func (fs *fnState) sset(h *ir.HeapType, obj *ir.Value, field int, val *ir.Value) {
	v := fs.v(ir.OpStructSet, ir.Void, obj, val)
	v.Heap = h
	v.AuxInt = int64(field)
}

// dop emits a heap op with its Heap type set.
func (fs *fnState) dop(op ir.Op, t ir.Type, h *ir.HeapType, args ...*ir.Value) *ir.Value {
	v := fs.v(op, t, args...)
	v.Heap = h
	return v
}

// loopN emits `for k := 0; k < n; k++ { body(k) }` with a temporary SSA variable.
func (fs *fnState) loopN(n *ir.Value, body func(k *ir.Value)) {
	if fs.ins != nil {
		panic(internalf("loop inside the entry prologue"))
	}
	kv := &tempVar{t: types.TInteger}
	fs.writeVar(kv, fs.i32(0))
	head, inner, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	k := fs.readVar(kv)
	fs.branch(fs.v(ir.OpLt, ir.I32, k, n), inner, done)
	fs.start(inner)
	body(k)
	fs.writeVar(kv, fs.v(ir.OpAdd, ir.I32, k, fs.i32(1)))
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

// emptyArray returns an unallocated array (every dimension 0 To -1). It emits no control flow.
func (fs *fnState) emptyArray(t *types.ArrayType) *ir.Value {
	h, dh := fs.arrHeap(t)
	data := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, fs.i32(0), fs.zero(t.Elem))
	fields := []*ir.Value{data}
	for d := 0; d < t.Rank; d++ {
		fields = append(fields, fs.i32(0), fs.i32(0))
	}
	return fs.dop(ir.OpStructNew, ir.Ref(h), h, fields...)
}

// newData allocates total default elements; TYPE elements each get a fresh value.
func (fs *fnState) newData(t *types.ArrayType, total *ir.Value) *ir.Value {
	_, dh := fs.arrHeap(t)
	data := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, total, fs.zero(t.Elem))
	if st, ok := t.Elem.(*types.StructType); ok {
		fs.loopN(total, func(k *ir.Value) {
			fs.dop(ir.OpDataSet, ir.Void, dh, data, k, fs.newStruct(st))
		})
	}
	return data
}

func (fs *fnState) arrayObj(t *types.ArrayType, data *ir.Value, lbs, lens []*ir.Value) *ir.Value {
	h, _ := fs.arrHeap(t)
	fields := []*ir.Value{data}
	for d := range lbs {
		fields = append(fields, lbs[d], lens[d])
	}
	return fs.dop(ir.OpStructNew, ir.Ref(h), h, fields...)
}

func (fs *fnState) intExpr(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	return fs.convert(v, t, types.TInteger)
}

// bounds evaluates Dim/ReDim bounds: lower bounds, lengths (error 9) and the element count (error 7).
func (fs *fnState) bounds(dims []*ast.Bound) (lbs, lens []*ir.Value, total *ir.Value) {
	for _, d := range dims {
		var lb *ir.Value
		if d.Lower != nil {
			lb = fs.intExpr(d.Lower)
		} else {
			lb = fs.i32(0)
		}
		ub := fs.intExpr(d.Upper)
		n := fs.rt("rt_arr_dim", lb, ub, fs.stmtVal())
		lbs, lens = append(lbs, lb), append(lens, n)
		if total == nil {
			total = n
		} else {
			total = fs.rt("rt_arr_mul", total, n, fs.stmtVal())
		}
	}
	return lbs, lens, total
}

func arrayOf(sym *sema.Symbol) *types.ArrayType {
	t, ok := sym.Type.(*types.ArrayType)
	if !ok {
		panic(internalf("%s is not an array", sym.Name))
	}
	return t
}

// dimArray stores a new array object: allocated with bounds, or unallocated for "()".
func (fs *fnState) dimArray(sym *sema.Symbol, dv *ast.DimVar) {
	t := arrayOf(sym)
	if dv.Dims == nil {
		fs.store(sym, fs.emptyArray(t))
		return
	}
	lbs, lens, total := fs.bounds(dv.Dims)
	fs.store(sym, fs.arrayObj(t, fs.newData(t, total), lbs, lens))
}

// redim replaces data and bounds of the existing object in place (array params share it).
func (fs *fnState) redim(s *ast.ReDimStmt) {
	for _, item := range s.Items {
		sym := fs.symOf(item.Name)
		t := arrayOf(sym)
		h, _ := fs.arrHeap(t)
		obj := fs.load(sym)
		lbs, lens, total := fs.bounds(item.Dims)
		data := fs.newData(t, total)
		if s.Preserve {
			fs.preserve(t, obj, data, lbs, lens)
		}
		fs.sset(h, obj, 0, data)
		for d := range lbs {
			fs.sset(h, obj, 1+2*d, lbs[d])
			fs.sset(h, obj, 2+2*d, lens[d])
		}
	}
}

// preserve copies every old element whose absolute indices lie inside the new bounds.
func (fs *fnState) preserve(t *types.ArrayType, obj, data *ir.Value, lbs, lens []*ir.Value) {
	h, dh := fs.arrHeap(t)
	old := fs.sget(h, obj, 0)
	var olbs, olens []*ir.Value
	for d := 0; d < t.Rank; d++ {
		olbs = append(olbs, fs.sget(h, obj, 1+2*d))
		olens = append(olens, fs.sget(h, obj, 2+2*d))
	}
	et := fs.l.irType(t.Elem)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, old)
	fs.loopN(n, func(f *ir.Value) {
		rest := f
		rel := make([]*ir.Value, t.Rank)
		for d := t.Rank - 1; d >= 0; d-- {
			rel[d] = fs.v(ir.OpRemS, ir.I32, rest, olens[d])
			if d > 0 {
				rest = fs.v(ir.OpDivS, ir.I32, rest, olens[d])
			}
		}
		var inside, flat *ir.Value
		for d := 0; d < t.Rank; d++ {
			nr := fs.v(ir.OpSub, ir.I32, fs.v(ir.OpAdd, ir.I32, olbs[d], rel[d]), lbs[d])
			ok := fs.v(ir.OpLtU, ir.I32, nr, lens[d])
			if inside == nil {
				inside, flat = ok, nr
			} else {
				inside = fs.v(ir.OpAnd, ir.I32, inside, ok)
				flat = fs.v(ir.OpAdd, ir.I32, fs.v(ir.OpMul, ir.I32, flat, lens[d]), nr)
			}
		}
		copyB, join := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(inside, copyB, join)
		fs.start(copyB)
		fs.dop(ir.OpDataSet, ir.Void, dh, data, flat, fs.dop(ir.OpDataGet, et, dh, old, f))
		fs.jump(join)
		fs.start(join)
	})
}

// erase makes a dynamic array unallocated and resets a fixed array to default elements.
func (fs *fnState) erase(s *ast.EraseStmt) {
	for _, id := range s.Names {
		sym := fs.symOf(id)
		t := arrayOf(sym)
		h, dh := fs.arrHeap(t)
		obj := fs.load(sym)
		if sym.Dynamic {
			fs.sset(h, obj, 0, fs.dop(ir.OpDataNew, ir.Ref(dh), dh, fs.i32(0), fs.zero(t.Elem)))
			for d := 0; d < t.Rank; d++ {
				fs.sset(h, obj, 1+2*d, fs.i32(0))
				fs.sset(h, obj, 2+2*d, fs.i32(0))
			}
			continue
		}
		old := fs.sget(h, obj, 0)
		fs.sset(h, obj, 0, fs.newData(t, fs.dop(ir.OpDataLen, ir.I32, dh, old)))
	}
}

// elemLval resolves an element: rel = sub - lb, check.bounds rel < len, flat = flat*len + rel.
func (fs *fnState) elemLval(e *ast.CallExpr) lval {
	ix := fs.l.info.Indexes[e]
	if ix == nil {
		panic(internalf("array access without index info"))
	}
	t := ix.Array
	h, dh := fs.arrHeap(t)
	obj, _ := fs.exprT(e.Fun)
	var flat *ir.Value
	for d, sub := range ix.Subscripts {
		s := fs.intExpr(sub)
		lb := fs.sget(h, obj, 1+2*d)
		n := fs.sget(h, obj, 2+2*d)
		rel := fs.v(ir.OpSub, ir.I32, s, lb)
		fs.v(ir.OpCheckBounds, ir.Void, rel, n, fs.stmtVal())
		if flat == nil {
			flat = rel
		} else {
			flat = fs.v(ir.OpAdd, ir.I32, fs.v(ir.OpMul, ir.I32, flat, n), rel)
		}
	}
	data := fs.sget(h, obj, 0)
	et := fs.l.irType(t.Elem)
	return lval{t: t.Elem, load: func() *ir.Value { return fs.dop(ir.OpDataGet, et, dh, data, flat) }, store: func(v *ir.Value) { fs.dop(ir.OpDataSet, ir.Void, dh, data, flat, v) }}
}

// bound lowers LBound/UBound; a dimension outside 1..rank raises 9.
func (fs *fnState) bound(name string, args []*ir.Value, ts []types.Type) *ir.Value {
	t, ok := ts[0].(*types.ArrayType)
	if !ok {
		panic(internalf("%s of a non-array", name))
	}
	h, _ := fs.arrHeap(t)
	obj := args[0]
	dm1 := fs.v(ir.OpSub, ir.I32, args[1], fs.i32(1))
	fs.v(ir.OpCheckBounds, ir.Void, dm1, fs.i32(int64(t.Rank)), fs.stmtVal())
	var res *ir.Value
	for d := 0; d < t.Rank; d++ {
		v := fs.sget(h, obj, 1+2*d)
		if name == "ubound" {
			v = fs.v(ir.OpSub, ir.I32, fs.v(ir.OpAdd, ir.I32, v, fs.sget(h, obj, 2+2*d)), fs.i32(1))
		}
		if res == nil {
			res = v
		} else {
			res = fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, dm1, fs.i32(int64(d))), v, res)
		}
	}
	return res
}
```

- [ ] **Step 4: Implement TYPE values**

File: `internal/wasbas/lower/structs.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// declareStructs creates one HStruct "T_<Name>" per TYPE, in dependency order (nested TYPEs first).
func (l *lowerer) declareStructs() {
	for _, st := range l.prog.Types {
		fields := make([]ir.Field, len(st.Fields))
		for i, f := range st.Fields {
			fields[i] = ir.Field{Name: f.Name, Type: l.irType(f.Type)}
		}
		l.structs[st] = l.m.StructType("T_"+st.Name, fields)
	}
}

// genFunc returns the generated function name, building it on first use.
func (l *lowerer) genFunc(name string, params, results []ir.Type, build func(fs *fnState)) *ir.Func {
	if f := l.gen[name]; f != nil {
		return f
	}
	f := l.m.NewFunc(name, ir.FuncGen, params, results)
	l.gen[name] = f
	fs := newFnState(l, nil, f)
	fs.sealed[f.Entry()] = true
	fs.b = f.Entry()
	build(fs)
	f.RemoveUnreachable()
	return f
}

// newFunc is $new_<Name>: a fresh value with default fields.
func (l *lowerer) newFunc(st *types.StructType) *ir.Func {
	h := l.structs[st]
	return l.genFunc("$new_"+st.Name, nil, []ir.Type{ir.Ref(h)}, func(fs *fnState) {
		vals := make([]*ir.Value, len(st.Fields))
		for i, f := range st.Fields {
			if at, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
				vals[i] = fs.fixedArray(at, f.Dims)
				continue
			}
			vals[i] = fs.zero(f.Type)
		}
		obj := fs.dop(ir.OpStructNew, ir.Ref(h), h, vals...)
		fs.cur().SetReturn(obj)
	})
}

// copyFunc is $copy_<Name>(dst, src): deep copy (strings shared, nested TYPEs and fixed arrays copied).
func (l *lowerer) copyFunc(st *types.StructType) *ir.Func {
	h := l.structs[st]
	ref := ir.Ref(h)
	return l.genFunc("$copy_"+st.Name, []ir.Type{ref, ref}, nil, func(fs *fnState) {
		dst, src := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		for i, f := range st.Fields {
			v := fs.sget(h, src, i)
			switch ft := f.Type.(type) {
			case *types.StructType:
				fs.copyCall(ft, fs.sget(h, dst, i), v)
			case *types.ArrayType:
				fs.copyArrayData(ft, fs.sget(h, dst, i), v)
			default:
				fs.sset(h, dst, i, v)
			}
		}
		fs.cur().SetReturn()
	})
}

// fixedArray allocates a fixed array field with constant bounds.
func (fs *fnState) fixedArray(t *types.ArrayType, dims []types.Dim) *ir.Value {
	var lbs, lens []*ir.Value
	total := int64(1)
	for _, d := range dims {
		n := d.Upper - d.Lower + 1
		lbs = append(lbs, fs.i32(d.Lower))
		lens = append(lens, fs.i32(n))
		total *= n
	}
	return fs.arrayObj(t, fs.newData(t, fs.i32(total)), lbs, lens)
}

// copyArrayData copies the elements of two arrays with identical constant bounds.
func (fs *fnState) copyArrayData(t *types.ArrayType, dst, src *ir.Value) {
	h, dh := fs.arrHeap(t)
	dd, sd := fs.sget(h, dst, 0), fs.sget(h, src, 0)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, sd)
	if st, ok := t.Elem.(*types.StructType); ok {
		et := fs.l.irType(st)
		fs.loopN(n, func(k *ir.Value) {
			fs.copyCall(st, fs.dop(ir.OpDataGet, et, dh, dd, k), fs.dop(ir.OpDataGet, et, dh, sd, k))
		})
		return
	}
	fs.dop(ir.OpDataCopy, ir.Void, dh, dd, fs.i32(0), sd, fs.i32(0), n)
}

func (fs *fnState) copyCall(st *types.StructType, dst, src *ir.Value) {
	fs.v(ir.OpCall, ir.Void, dst, src).Func = fs.l.copyFunc(st)
}

func (fs *fnState) newStruct(st *types.StructType) *ir.Value {
	f := fs.l.newFunc(st)
	v := fs.v(ir.OpCall, f.Results[0])
	v.Func = f
	return v
}

// assignStruct copies src deeply into the existing value at lv (P0-9).
func (fs *fnState) assignStruct(lv lval, src *ir.Value) {
	st, ok := lv.t.(*types.StructType)
	if !ok {
		panic(internalf("TYPE assignment to %s", lv.t))
	}
	fs.copyCall(st, lv.load(), src)
}

func (fs *fnState) fieldLval(e *ast.SelectorExpr) lval {
	f := fs.l.info.Fields[e]
	if f == nil {
		panic(internalf("field %s is not resolved", e.Sel.Name))
	}
	base, bt := fs.exprT(e.X)
	st, ok := bt.(*types.StructType)
	if !ok {
		panic(internalf("field access on %s", bt))
	}
	h := fs.l.structs[st]
	return lval{t: f.Type, load: func() *ir.Value { return fs.sget(h, base, f.Index) }, store: func(v *ir.Value) { fs.sset(h, base, f.Index, v) }}
}

// copyInParams copies every ByVal TYPE parameter at entry, so the caller's value is never changed.
func (fs *fnState) copyInParams() {
	if fs.proc == nil {
		return
	}
	for _, ps := range fs.proc.Params {
		st, ok := ps.Type.(*types.StructType)
		if !ok || ps.Param == nil || ps.Param.ByRef {
			continue
		}
		c := fs.newStruct(st)
		fs.copyCall(st, c, fs.readVar(ps))
		fs.writeVar(ps, c)
	}
}
```

- [ ] **Step 5: Implement Input and DATA**

File: `internal/wasbas/lower/io.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

// input lowers Input (P0-21): the prompt, one line from the host (which echoes it), one field per target.
func (fs *fnState) input(s *ast.InputStmt) {
	if s.Prompt != nil {
		p, _ := fs.exprT(s.Prompt)
		fs.host("wb.print_str", p)
	}
	if s.Prompt == nil || s.PromptSep == ';' {
		fs.host("wb.print_str", fs.strConst("? "))
	}
	line := fs.host("wb.input_line")
	for k, target := range s.Targets {
		field := fs.rt("rt_input_field", line, fs.i32(int64(k)))
		lv := fs.lvalue(target)
		if lv.t.Kind() == types.String {
			lv.store(field)
			continue
		}
		lv.store(fs.convert(fs.host("wb.parse_f64", field), types.TDouble, lv.t))
	}
}

// lineInput prints the prompt verbatim and stores the whole line.
func (fs *fnState) lineInput(s *ast.LineInputStmt) {
	if s.Prompt != nil {
		p, _ := fs.exprT(s.Prompt)
		fs.host("wb.print_str", p)
	}
	line := fs.host("wb.input_line")
	fs.lvalue(s.Target).store(line)
}

func (fs *fnState) readStmt(s *ast.ReadStmt) {
	for _, target := range s.Targets {
		lv := fs.lvalue(target)
		if lv.t.Kind() == types.String {
			lv.store(fs.rt("rt_read_str", fs.stmtVal()))
			continue
		}
		lv.store(fs.convert(fs.rt("rt_read_num", fs.stmtVal()), types.TDouble, lv.t))
	}
}

func (fs *fnState) restoreStmt(s *ast.RestoreStmt) {
	idx := 0
	if s.Label != nil {
		target := fs.l.info.Labels[s.Label]
		n, ok := fs.l.prog.DataLabels[target]
		if target == nil || !ok {
			panic(internalf("Restore %s has no DATA position", s.Label.Name))
		}
		idx = n
	}
	fs.rt("rt_restore", fs.i32(int64(idx)))
}

// initData fills the DATA tables in $main's prologue when the program reads DATA (P0-20).
func (fs *fnState) initData() {
	l := fs.l
	if !l.usesData {
		return
	}
	kind, num, str, pos := rtlib.DataGlobals(l.m)
	kh, nh, sh := kind.Type.Heap, num.Type.Heap, str.Type.Heap
	n := fs.i32(int64(len(l.prog.Data)))
	kd := fs.dop(ir.OpDataNew, kind.Type, kh, n, fs.i32(0))
	nd := fs.dop(ir.OpDataNew, num.Type, nh, n, fs.f64(0))
	sd := fs.dop(ir.OpDataNew, str.Type, sh, n, fs.strConst(""))
	for i, item := range l.prog.Data {
		k := fs.i32(int64(i))
		if item.String {
			fs.dop(ir.OpDataSet, ir.Void, kh, kd, k, fs.i32(1))
		} else {
			fs.dop(ir.OpDataSet, ir.Void, nh, nd, k, fs.f64(item.Num))
		}
		fs.dop(ir.OpDataSet, ir.Void, sh, sd, k, fs.strConst(item.Text))
	}
	fs.v(ir.OpGlobalSet, ir.Void, kd).Global = kind
	fs.v(ir.OpGlobalSet, ir.Void, nd).Global = num
	fs.v(ir.OpGlobalSet, ir.Void, sd).Global = str
	fs.v(ir.OpGlobalSet, ir.Void, fs.i32(0)).Global = pos
}
```

With `arrays.go`, `structs.go` and `io.go` rewritten, no stub calls the B9 `todo` helper any more. Remove it from `lower.go`:

Edit: `internal/wasbas/lower/lower.go`

Old:
```go
		entry.InsertValue(1, ir.OpCall, ir.Void, z).Func = rtlib.Require(l.m, "rt_rnd_seed")
		return
	}
}

func (fs *fnState) todo(n ast.Node) {
	panic(internalf("%T is not lowered yet", n))
}
```

New:
```go
		entry.InsertValue(1, ir.OpCall, ir.Void, z).Func = rtlib.Require(l.m, "rt_rnd_seed")
		return
	}
}
```

- [ ] **Step 6: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/lower
go vet ./internal/wasbas/lower/
go test ./internal/wasbas/lower/ -count=1
```

Expected: no gofmt or vet output, then `ok  	aurago/internal/wasbas/lower`.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lower arrays, TYPE values, Input and DATA; builtin binding check" -- internal/wasbas/lower/arrays.go internal/wasbas/lower/structs.go internal/wasbas/lower/io.go internal/wasbas/lower/lower.go internal/wasbas/lower/bindings_test.go internal/wasbas/lower/lower_test.go
```

### Task B12: opt passes (L0 → L1) and IR goldens

**Files:**
- Create: `internal/wasbas/opt/opt.go`
- Create: `internal/wasbas/opt/constfold.go`
- Create: `internal/wasbas/opt/copyprop.go`
- Create: `internal/wasbas/opt/dce.go`
- Create: `internal/wasbas/opt/cfg.go`
- Create: `internal/wasbas/opt/opt_test.go`
- Create: `internal/wasbas/lower/golden_test.go`
- Create: `internal/wasbas/testdata/ir/hello.bas`, `fold.bas`, `loop.bas`, `byref.bas`
- Create (generated by `-update` in Step 7, then reviewed): `internal/wasbas/testdata/ir/{hello,fold,loop,byref}.l0.ir` and `.l1.ir`

**Design notes:**
- **Run.** `Run` sets `m.Level = L1`. Each round runs the enabled passes over every function in the order constfold, copyprop, dce, simplifycfg. Rounds stop at a fixed point, after at most 8. The module is verified after every pass that changed something, and after every pass in the first round. The error format is `<pass>: <detail>`. A panic inside a pass becomes `<pass>: internal error: …`. L2 input is rejected.
- **Exact semantics.** Folding reproduces the §4.8 table bit for bit:
  - Integers: i32 wraps through `int32(...)`.
  - Floats: every f32 result goes through `float32(...)`, and every f64 result is wrapped in an explicit conversion, so nothing is fused.
  - `div.s` and `rem.s` follow the `b == −1` rules. A zero divisor is never folded, because it is a precondition.
  - `f2i` rounds half to even and is folded only when it is in range.
  - `bits` is never folded for NaN.
  - Checks are removed only when their constant operands prove they cannot raise. A check that would raise stays.
- **Statement marks and effects.** `stmt`, checks, `raise`, stores and calls are never removed in reachable blocks. Allocations, loads and `global.get` are pure and are removed when dead.
- **Block params.**
  - copyprop removes a param when every incoming argument, ignoring the param itself, is the same value that strictly dominates the block. When every incoming argument is an equal constant, it re-creates the constant at the top of the block instead.
  - dce removes params nobody uses, together with the matching edge arguments.
- **CFG.** The CFG pass does three things:
  - folds `if`/`switch` whose edges are identical;
  - threads empty jump-only blocks;
  - merges a block into its only predecessor when that predecessor jumps to it.
- **Goldens.** The `.ir` goldens contain whole rtlib function bodies, so they are generated with `-update` and then reviewed against the checklist in Step 7, as Part 0 §11 asks. The test also checks that L0 and L1 of each golden program produce the same interpreter result.

- [ ] **Step 1: Write the failing opt tests**

File: `internal/wasbas/opt/opt_test.go`
```go
package opt

import (
	"context"
	"math"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/sema"
)

func newMod() *ir.Module {
	m := ir.NewModule("t")
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 1, Col: 1, EndLine: 1, EndCol: 2})
	m.NewFunc("$main", ir.FuncMain, nil, nil).Entry().SetReturn()
	return m
}

func ci(b *ir.Block, t ir.Type, n int64) *ir.Value {
	op := ir.OpConstI32
	if t.Kind == ir.KI64 {
		op = ir.OpConstI64
	}
	v := b.NewValue(op, t)
	v.AuxInt = n
	return v
}

func cf(b *ir.Block, t ir.Type, x float64) *ir.Value {
	op := ir.OpConstF64
	if t.Kind == ir.KF32 {
		op = ir.OpConstF32
	}
	v := b.NewValue(op, t)
	v.AuxF = x
	return v
}

func verify(t *testing.T, m *ir.Module) {
	t.Helper()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
}

func TestConstFoldArithmetic(t *testing.T) {
	m := newMod()
	res := []ir.Type{ir.I32, ir.I32, ir.F32, ir.I32, ir.I64, ir.I32, ir.I32, ir.I32, ir.I32}
	f := m.NewFunc("F", ir.FuncUser, nil, res)
	b := f.Entry()
	nan := math.NaN()
	vals := []*ir.Value{
		b.NewValue(ir.OpAdd, ir.I32, ci(b, ir.I32, math.MaxInt32), ci(b, ir.I32, 1)),
		b.NewValue(ir.OpDivS, ir.I32, ci(b, ir.I32, math.MinInt32), ci(b, ir.I32, -1)),
		b.NewValue(ir.OpMul, ir.F32, cf(b, ir.F32, float64(float32(0.1))), cf(b, ir.F32, 3)),
		b.NewValue(ir.OpLtU, ir.I32, ci(b, ir.I32, -1), ci(b, ir.I32, 1)),
		b.NewValue(ir.OpShl, ir.I64, ci(b, ir.I64, 1), ci(b, ir.I64, 65)),
		b.NewValue(ir.OpEq, ir.I32, cf(b, ir.F64, nan), cf(b, ir.F64, nan)),
		b.NewValue(ir.OpNe, ir.I32, cf(b, ir.F64, nan), cf(b, ir.F64, nan)),
		b.NewValue(ir.OpF2I, ir.I32, cf(b, ir.F64, 2.5)),
		b.NewValue(ir.OpF2I, ir.I32, cf(b, ir.F64, 3.5)),
	}
	b.SetReturn(vals...)
	verify(t, m)
	if !constFold(f) {
		t.Fatal("nothing folded")
	}
	verify(t, m)
	want := []float64{math.MinInt32, math.MinInt32, float64(float32(0.3)), 0, 2, 0, 1, 2, 4}
	for i, v := range b.Term.Args {
		got := float64(v.AuxInt)
		if v.Type.IsFloat() {
			got = v.AuxF
		}
		if !isConst(v) || got != want[i] {
			t.Errorf("result %d: %s %v, want %v", i, v.Op, got, want[i])
		}
	}
}

func TestConstFoldChecksBranchesIdentities(t *testing.T) {
	m := newMod()
	f := m.NewFunc("G", ir.FuncUser, []ir.Type{ir.I32, ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x, y := b0.Params[0], b0.Params[1]
	stmt := ci(b0, ir.I32, 0)
	gone := b0.NewValue(ir.OpCheckDivZero, ir.Void, ci(b0, ir.I32, 2), stmt)
	keep := b0.NewValue(ir.OpCheckDivZero, ir.Void, ci(b0, ir.I32, 0), stmt)
	ov := b0.NewValue(ir.OpCheckOverflow, ir.Void, ci(b0, ir.I32, math.MaxInt32), ci(b0, ir.I32, 1), stmt)
	ov.AuxInt = int64(ir.ArithAdd)
	fine := b0.NewValue(ir.OpCheckOverflow, ir.Void, ci(b0, ir.I32, 1), ci(b0, ir.I32, 2), stmt)
	fine.AuxInt = int64(ir.ArithAdd)
	sum := b0.NewValue(ir.OpAdd, ir.I32, x, ci(b0, ir.I32, 0))
	sel := b0.NewValue(ir.OpSelect, ir.I32, ci(b0, ir.I32, 1), sum, y)
	then, els := f.NewBlock(), f.NewBlock()
	b0.SetIf(ci(b0, ir.I32, 0), ir.Edge{To: then}, ir.Edge{To: els})
	then.SetReturn(y)
	els.SetReturn(sel)
	verify(t, m)
	if !constFold(f) {
		t.Fatal("nothing folded")
	}
	verify(t, m)
	in := map[*ir.Value]bool{}
	for _, v := range b0.Values {
		in[v] = true
	}
	if in[gone] || in[fine] || !in[keep] || !in[ov] {
		t.Error("only the checks that can raise must stay")
	}
	if sum.Op != ir.OpCopy || sum.Args[0] != x || sel.Op != ir.OpCopy || sel.Args[0] != sum {
		t.Errorf("identities: sum %s, select %s", sum.Op, sel.Op)
	}
	if b0.Term.Kind != ir.TermJump || b0.Term.Succs[0].To != els || len(f.Blocks) != 2 {
		t.Fatalf("branch on a constant was not folded:\n%s", ir.PrintFunc(m, f))
	}
	if !copyProp(f) || els.Term.Args[0] != x {
		t.Fatalf("copies were not propagated:\n%s", ir.PrintFunc(m, f))
	}
	verify(t, m)
}

func TestCopyPropParams(t *testing.T) {
	m := newMod()
	f := m.NewFunc("H", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32, ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	c1 := b0.NewValue(ir.OpCopy, ir.I32, x)
	c2 := b0.NewValue(ir.OpCopy, ir.I32, c1)
	l, r, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
	p := join.AddParam(ir.I32)
	q := join.AddParam(ir.I32)
	b0.SetIf(x, ir.Edge{To: l}, ir.Edge{To: r})
	l.SetJump(join, c2, ci(l, ir.I32, 5))
	r.SetJump(join, x, ci(r, ir.I32, 5))
	join.SetReturn(p, q)
	verify(t, m)
	if !copyProp(f) {
		t.Fatal("nothing propagated")
	}
	verify(t, m)
	for _, v := range b0.Values {
		if v.Op == ir.OpCopy {
			t.Fatal("copies must be removed")
		}
	}
	ret := join.Term.Args
	if len(join.Params) != 0 || ret[0] != x {
		t.Fatalf("trivial param kept:\n%s", ir.PrintFunc(m, f))
	}
	if ret[1].Block != join || ret[1].Op != ir.OpConstI32 || ret[1].AuxInt != 5 {
		t.Fatalf("equal constants must be re-created in the block:\n%s", ir.PrintFunc(m, f))
	}
	if copyProp(f) {
		t.Fatal("a second run must find nothing")
	}
}

func TestDCE(t *testing.T) {
	m := newMod()
	g := m.AddGlobal("g", ir.I32)
	f := m.NewFunc("D", ir.FuncUser, []ir.Type{ir.I32}, nil)
	b0 := f.Entry()
	x := b0.Params[0]
	dead := b0.NewValue(ir.OpAdd, ir.I32, x, x)
	get := b0.NewValue(ir.OpGlobalGet, ir.I32)
	get.Global = g
	mark := b0.NewValue(ir.OpStmtMark, ir.Void)
	set := b0.NewValue(ir.OpGlobalSet, ir.Void, x)
	set.Global = g
	next := f.NewBlock()
	next.AddParam(ir.I32)
	b0.SetJump(next, dead)
	next.SetReturn()
	verify(t, m)
	if !dce(f) {
		t.Fatal("nothing removed")
	}
	verify(t, m)
	if len(b0.Values) != 2 || b0.Values[0] != mark || b0.Values[1] != set {
		t.Fatalf("entry keeps %d values:\n%s", len(b0.Values), ir.PrintFunc(m, f))
	}
	if len(next.Params) != 0 || len(b0.Term.Succs[0].Args) != 0 {
		t.Fatal("the dead block param and its edge arg must go")
	}
	if dce(f) {
		t.Fatal("a second run must find nothing")
	}
}

func TestSimplifyCFG(t *testing.T) {
	m := newMod()
	f := m.NewFunc("S", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	a, c, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
	b0.SetIf(x, ir.Edge{To: a}, ir.Edge{To: c})
	a.SetJump(join)
	c.SetJump(join)
	join.SetReturn(join.NewValue(ir.OpAdd, ir.I32, x, x))
	verify(t, m)
	if !simplifyCFG(f) {
		t.Fatal("nothing simplified")
	}
	verify(t, m)
	if len(f.Blocks) != 1 || f.Entry().Term.Kind != ir.TermReturn || len(f.Entry().Values) != 1 {
		t.Fatalf("want one block:\n%s", ir.PrintFunc(m, f))
	}
	if simplifyCFG(f) {
		t.Fatal("a second run must find nothing")
	}
}

func lowerSrc(t *testing.T, src string) *ir.Module {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		t.Fatalf("lower: %+v", ds)
	}
	return m
}

const foldSrc = "Sub Show()\n  Dim x As Integer = 2 * 3 + 1\n  If x > 5 Then\n    Print \"big\"\n  Else\n    Print \"small\"\n  End If\nEnd Sub\nShow\n"

func TestRunOnLoweredPrograms(t *testing.T) {
	m := lowerSrc(t, foldSrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if m.Level != ir.L1 {
		t.Fatalf("level %s", m.Level)
	}
	show := m.FuncByName("Show")
	if show == nil || len(show.Blocks) != 1 {
		t.Fatalf("Show must be one block after opt:\n%s", ir.Print(m))
	}
	for _, v := range show.Blocks[0].Values {
		if v.Op == ir.OpConstStr && string(utf16.Decode(m.Strings[v.AuxInt])) == "small" {
			t.Fatal("the dead branch survived")
		}
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "big\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
	m0 := lowerSrc(t, foldSrc)
	before := ir.Print(m0)
	if err := Run(m0, Options{}); err != nil {
		t.Fatal(err)
	}
	if got := ir.Print(m0); got != strings.Replace(before, "level=L0", "level=L1", 1) {
		t.Fatal("with every pass off, Run may only change the level")
	}
	if err := Run(&ir.Module{Level: ir.L2}, DefaultOptions()); err == nil {
		t.Fatal("L2 modules must be rejected")
	}
}
```

- [ ] **Step 2: Write the golden test and the golden programs**

File: `internal/wasbas/lower/golden_test.go`
```go
package lower

import (
	"context"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
)

var update = flag.Bool("update", false, "rewrite the IR goldens in testdata/ir")

func readText(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return strings.ReplaceAll(string(b), "\r\n", "\n")
}

// checkGolden compares got with the golden file, or rewrites it under -update.
func checkGolden(t *testing.T, path, got string) {
	t.Helper()
	if *update {
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
		return
	}
	want := readText(t, path)
	if got == want {
		return
	}
	gl, wl := strings.Split(got, "\n"), strings.Split(want, "\n")
	for i := 0; i < len(gl) || i < len(wl); i++ {
		var g, w string
		if i < len(gl) {
			g = gl[i]
		}
		if i < len(wl) {
			w = wl[i]
		}
		if g != w {
			t.Fatalf("%s differs at line %d (review, then run with -update):\n got %q\nwant %q", filepath.Base(path), i+1, g, w)
		}
	}
}

// TestIRGoldens prints L0 and L1 of every testdata/ir program and checks that both levels run alike.
func TestIRGoldens(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "testdata", "ir", "*.bas"))
	if err != nil || len(paths) == 0 {
		t.Fatalf("no IR golden programs (%v)", err)
	}
	for _, path := range paths {
		base := strings.TrimSuffix(path, ".bas")
		t.Run(filepath.Base(base), func(t *testing.T) {
			m := compile(t, readText(t, path))
			checkGolden(t, base+".l0.ir", ir.Print(m))
			r0 := interp.Run(context.Background(), m, interp.Options{})
			if err := opt.Run(m, opt.DefaultOptions()); err != nil {
				t.Fatal(err)
			}
			checkGolden(t, base+".l1.ir", ir.Print(m))
			r1 := interp.Run(context.Background(), m, interp.Options{})
			if r0.Stop != interp.StopDone || r1.Stop != r0.Stop || r1.Stdout != r0.Stdout {
				t.Fatalf("L0 %s %q, L1 %s %q (%s)", r0.Stop, r0.Stdout, r1.Stop, r1.Stdout, r1.Internal)
			}
		})
	}
}
```

File: `internal/wasbas/testdata/ir/hello.bas`
```basic
Print "Hello, world"
```

File: `internal/wasbas/testdata/ir/fold.bas`
```basic
Sub Show()
  Dim x As Integer = 2 * 3 + 1
  If x > 5 Then
    Print "big"
  Else
    Print "small"
  End If
End Sub
Show
```

File: `internal/wasbas/testdata/ir/loop.bas`
```basic
Function Total(n As Integer) As Integer
  Dim i As Integer, s As Integer
  For i = 1 To n
    s += i
  Next
  Total = s
End Function
Print Total(10)
```

File: `internal/wasbas/testdata/ir/byref.bas`
```basic
Sub Twice(ByRef v As Integer)
  v = v * 2
End Sub
Dim a As Integer = 3
Twice a
If a = 6 Then
  Print "six"
End If
```

- [ ] **Step 3: Run the tests and confirm they fail**

```bash
go test ./internal/wasbas/opt/ ./internal/wasbas/lower/ -count=1
```

Expected: FAIL. The opt package does not build (`undefined: constFold`, `undefined: Run`, …), so `lower` fails too: its test cannot import `aurago/internal/wasbas/opt`.

- [ ] **Step 4: Implement the pass driver and the shared helpers**

File: `internal/wasbas/opt/opt.go`
```go
// Package opt turns WasBas IR L0 into L1: constant folding, copy propagation,
// dead-code elimination and CFG simplification. Every pass keeps the exact
// semantics of Part 0 §4.8, including statement marks and checks that can raise.
package opt

import (
	"errors"
	"fmt"

	"aurago/internal/wasbas/ir"
)

// Options select the passes.
type Options struct{ ConstFold, CopyProp, DCE, SimplifyCFG bool }

// DefaultOptions enables every pass.
func DefaultOptions() Options {
	return Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true}
}

type pass struct {
	name string
	on   bool
	run  func(f *ir.Func) bool
}

// maxRounds bounds the pipeline; programs usually reach the fixed point in two rounds.
const maxRounds = 8

// Run turns L0 into L1 in place (m.Level = L1) and verifies after each pass.
// A verifier failure or a pass panic is returned as "<pass>: <detail>".
func Run(m *ir.Module, o Options) error {
	if m == nil {
		return errors.New("opt: nil module")
	}
	if m.Level == ir.L2 {
		return errors.New("opt: L2 modules cannot be optimized")
	}
	m.Level = ir.L1
	passes := []pass{
		{"constfold", o.ConstFold, constFold},
		{"copyprop", o.CopyProp, copyProp},
		{"dce", o.DCE, dce},
		{"simplifycfg", o.SimplifyCFG, simplifyCFG},
	}
	for round := 0; round < maxRounds; round++ {
		changed := false
		for _, p := range passes {
			if !p.on {
				continue
			}
			c, err := runPass(m, p)
			if err != nil {
				return err
			}
			if c || round == 0 {
				if verr := ir.Verify(m); verr != nil {
					return fmt.Errorf("%s: %v", p.name, verr)
				}
			}
			changed = changed || c
		}
		if !changed {
			break
		}
	}
	return nil
}

func runPass(m *ir.Module, p pass) (changed bool, err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("%s: internal error: %v", p.name, r)
		}
	}()
	for _, f := range m.Funcs {
		if len(f.Blocks) > 0 && p.run(f) {
			changed = true
		}
	}
	return changed, nil
}

// incoming maps every block to pointers at the edges that target it.
func incoming(f *ir.Func) map[*ir.Block][]*ir.Edge {
	in := make(map[*ir.Block][]*ir.Edge, len(f.Blocks))
	for _, b := range f.Blocks {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			in[e.To] = append(in[e.To], e)
		}
	}
	return in
}

// removeParam deletes param k of b and the matching argument of every incoming edge.
// The caller has already replaced every use of the param or proven it dead.
func removeParam(b *ir.Block, k int, in []*ir.Edge) {
	b.Params = append(b.Params[:k], b.Params[k+1:]...)
	for i := k; i < len(b.Params); i++ {
		b.Params[i].AuxInt = int64(i)
	}
	for _, e := range in {
		e.Args = append(e.Args[:k], e.Args[k+1:]...)
	}
}

// mapOperands rewrites every operand (value args, conditions, return and edge args) through fn.
func mapOperands(f *ir.Func, fn func(*ir.Value) *ir.Value) {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for i, a := range v.Args {
				v.Args[i] = fn(a)
			}
		}
		if b.Term.Cond != nil {
			b.Term.Cond = fn(b.Term.Cond)
		}
		for i, a := range b.Term.Args {
			b.Term.Args[i] = fn(a)
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				e.Args[i] = fn(a)
			}
		}
	}
}

// filterValues keeps the values of b for which keep is true and reports whether any was dropped.
func filterValues(b *ir.Block, keep func(*ir.Value) bool) bool {
	kept := b.Values[:0]
	for _, v := range b.Values {
		if keep(v) {
			kept = append(kept, v)
		}
	}
	dropped := len(kept) != len(b.Values)
	for i := len(kept); i < len(b.Values); i++ {
		b.Values[i] = nil
	}
	b.Values = kept
	return dropped
}
```

- [ ] **Step 5: Implement the four passes**

File: `internal/wasbas/opt/constfold.go`
```go
package opt

import (
	"math"
	"math/bits"

	"aurago/internal/wasbas/ir"
)

func isConst(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64:
		return true
	}
	return false
}

func allConst(vs []*ir.Value) bool {
	for _, v := range vs {
		if !isConst(v) {
			return false
		}
	}
	return true
}

func b2i(c bool) int64 {
	if c {
		return 1
	}
	return 0
}

// constFold folds pure operations on constants, drops checks that provably pass,
// applies integer identities and turns branches on constants into jumps.
func constFold(f *ir.Func) bool {
	changed := false
	for _, b := range f.RPO() {
		dropped := filterValues(b, func(v *ir.Value) bool {
			if foldValue(v) {
				changed = true
			}
			return !passes(v)
		})
		if dropped {
			changed = true
		}
		if foldTerm(b) {
			changed = true
		}
	}
	if changed {
		f.RemoveUnreachable()
	}
	return changed
}

func setInt(v *ir.Value, n int64) {
	v.Args, v.AuxF = nil, 0
	if v.Type.Kind == ir.KI32 {
		v.Op, v.AuxInt = ir.OpConstI32, int64(int32(n))
		return
	}
	v.Op, v.AuxInt = ir.OpConstI64, n
}

func setFloat(v *ir.Value, x float64) {
	v.Args, v.AuxInt = nil, 0
	if v.Type.Kind == ir.KF32 {
		v.Op, v.AuxF = ir.OpConstF32, float64(float32(x))
		return
	}
	v.Op, v.AuxF = ir.OpConstF64, x
}

func setCopy(v, x *ir.Value) {
	v.Op, v.Args, v.AuxInt, v.AuxF = ir.OpCopy, []*ir.Value{x}, 0, 0
}

// foldValue rewrites v in place into a constant or a copy and reports whether it did.
func foldValue(v *ir.Value) bool {
	a := v.Args
	if v.Op == ir.OpSelect && isConst(a[0]) {
		if a[0].AuxInt != 0 {
			setCopy(v, a[1])
		} else {
			setCopy(v, a[2])
		}
		return true
	}
	if len(a) == 0 || !allConst(a) {
		return identity(v)
	}
	switch len(a) {
	case 1:
		return foldUnary(v, a[0])
	case 2:
		return foldBinary(v, a[0], a[1])
	}
	return false
}

// identity turns x+0, x-0, x|0, x^0, shifts and rotations by 0, x*1 and x&-1 on integers into copies of x.
func identity(v *ir.Value) bool {
	if len(v.Args) != 2 || !v.Type.IsInt() || isConst(v.Args[0]) || !isConst(v.Args[1]) {
		return false
	}
	c := v.Args[1].AuxInt
	switch v.Op {
	case ir.OpAdd, ir.OpSub, ir.OpOr, ir.OpXor, ir.OpShl, ir.OpShrS, ir.OpShrU, ir.OpRotl:
		if c != 0 {
			return false
		}
	case ir.OpMul:
		if c != 1 {
			return false
		}
	case ir.OpAnd:
		if c != -1 {
			return false
		}
	default:
		return false
	}
	setCopy(v, v.Args[0])
	return true
}

func foldUnary(v, x *ir.Value) bool {
	switch v.Op {
	case ir.OpNeg:
		if x.Type.IsInt() {
			setInt(v, -x.AuxInt)
		} else {
			setFloat(v, -x.AuxF)
		}
	case ir.OpNot:
		setInt(v, ^x.AuxInt)
	case ir.OpAbsF:
		setFloat(v, math.Abs(x.AuxF))
	case ir.OpFloor:
		setFloat(v, math.Floor(x.AuxF))
	case ir.OpTrunc:
		setFloat(v, math.Trunc(x.AuxF))
	case ir.OpSqrt:
		setFloat(v, math.Sqrt(x.AuxF))
	case ir.OpExtendS, ir.OpWrap:
		setInt(v, int64(int32(x.AuxInt)))
	case ir.OpExtendU:
		setInt(v, int64(uint32(x.AuxInt)))
	case ir.OpI2F:
		if v.Type.Kind == ir.KF32 {
			setFloat(v, float64(float32(x.AuxInt)))
		} else {
			setFloat(v, float64(x.AuxInt))
		}
	case ir.OpF2F:
		setFloat(v, x.AuxF)
	case ir.OpF2I:
		return foldF2I(v, x.AuxF)
	case ir.OpBits:
		return foldBits(v, x)
	default:
		return false
	}
	return true
}

// foldF2I rounds half to even; out-of-range or NaN inputs stay for the runtime (check.f2i guards them).
func foldF2I(v *ir.Value, x float64) bool {
	if math.IsNaN(x) {
		return false
	}
	if v.Type.Kind == ir.KI32 {
		if x < -2147483648.5 || x >= 2147483647.5 {
			return false
		}
	} else if x < -9223372036854775808.0 || x >= 9223372036854775808.0 {
		return false
	}
	setInt(v, int64(math.RoundToEven(x)))
	return true
}

// foldBits reinterprets the bits; NaN payloads are never folded.
func foldBits(v, x *ir.Value) bool {
	switch v.Type.Kind {
	case ir.KI32:
		if math.IsNaN(x.AuxF) {
			return false
		}
		setInt(v, int64(int32(math.Float32bits(float32(x.AuxF)))))
	case ir.KI64:
		if math.IsNaN(x.AuxF) {
			return false
		}
		setInt(v, int64(math.Float64bits(x.AuxF)))
	case ir.KF32:
		r := math.Float32frombits(uint32(x.AuxInt))
		if math.IsNaN(float64(r)) {
			return false
		}
		setFloat(v, float64(r))
	case ir.KF64:
		r := math.Float64frombits(uint64(x.AuxInt))
		if math.IsNaN(r) {
			return false
		}
		setFloat(v, r)
	default:
		return false
	}
	return true
}

func foldBinary(v, x, y *ir.Value) bool {
	if r, ok := compare(v.Op, x, y); ok {
		setInt(v, b2i(r))
		return true
	}
	if x.Type.IsInt() {
		return foldIntBinary(v, x.AuxInt, y.AuxInt, x.Type.Kind == ir.KI32)
	}
	return foldFloatBinary(v, x.AuxF, y.AuxF, x.Type.Kind == ir.KF32)
}

func compare(op ir.Op, x, y *ir.Value) (bool, bool) {
	if x.Type.IsFloat() {
		return compareFloat(op, x.AuxF, y.AuxF)
	}
	a, b := x.AuxInt, y.AuxInt
	ua, ub := uint64(a), uint64(b)
	if x.Type.Kind == ir.KI32 {
		ua, ub = uint64(uint32(a)), uint64(uint32(b))
	}
	switch op {
	case ir.OpEq:
		return a == b, true
	case ir.OpNe:
		return a != b, true
	case ir.OpLt:
		return a < b, true
	case ir.OpLe:
		return a <= b, true
	case ir.OpGt:
		return a > b, true
	case ir.OpGe:
		return a >= b, true
	case ir.OpLtU:
		return ua < ub, true
	case ir.OpLeU:
		return ua <= ub, true
	case ir.OpGtU:
		return ua > ub, true
	case ir.OpGeU:
		return ua >= ub, true
	}
	return false, false
}

// compareFloat is ordered: NaN makes every comparison false except ne.
func compareFloat(op ir.Op, a, b float64) (bool, bool) {
	switch op {
	case ir.OpEq:
		return a == b, true
	case ir.OpNe:
		return a != b, true
	case ir.OpLt:
		return a < b, true
	case ir.OpLe:
		return a <= b, true
	case ir.OpGt:
		return a > b, true
	case ir.OpGe:
		return a >= b, true
	}
	return false, false
}

func foldIntBinary(v *ir.Value, a, b int64, is32 bool) bool {
	w := uint64(63)
	if is32 {
		w = 31
	}
	switch v.Op {
	case ir.OpAdd:
		setInt(v, a+b)
	case ir.OpSub:
		setInt(v, a-b)
	case ir.OpMul:
		setInt(v, a*b)
	case ir.OpDivS:
		if b == 0 {
			return false
		}
		if b == -1 {
			setInt(v, -a)
		} else {
			setInt(v, a/b)
		}
	case ir.OpRemS:
		if b == 0 {
			return false
		}
		if b == -1 {
			setInt(v, 0)
		} else {
			setInt(v, a%b)
		}
	case ir.OpAnd:
		setInt(v, a&b)
	case ir.OpOr:
		setInt(v, a|b)
	case ir.OpXor:
		setInt(v, a^b)
	case ir.OpShl:
		setInt(v, int64(uint64(a)<<(uint64(b)&w)))
	case ir.OpShrS:
		if is32 {
			setInt(v, int64(int32(a)>>(uint64(b)&w)))
		} else {
			setInt(v, a>>(uint64(b)&w))
		}
	case ir.OpShrU:
		if is32 {
			setInt(v, int64(uint32(a)>>(uint64(b)&w)))
		} else {
			setInt(v, int64(uint64(a)>>(uint64(b)&w)))
		}
	case ir.OpRotl:
		if is32 {
			setInt(v, int64(int32(bits.RotateLeft32(uint32(a), int(b&31)))))
		} else {
			setInt(v, int64(bits.RotateLeft64(uint64(a), int(b&63))))
		}
	default:
		return false
	}
	return true
}

// foldFloatBinary rounds every result explicitly, so the Go compiler cannot fuse operations.
func foldFloatBinary(v *ir.Value, a, b float64, is32 bool) bool {
	if is32 {
		x, y := float32(a), float32(b)
		switch v.Op {
		case ir.OpAdd:
			setFloat(v, float64(float32(x+y)))
		case ir.OpSub:
			setFloat(v, float64(float32(x-y)))
		case ir.OpMul:
			setFloat(v, float64(float32(x*y)))
		case ir.OpDivF:
			setFloat(v, float64(float32(x/y)))
		default:
			return false
		}
		return true
	}
	switch v.Op {
	case ir.OpAdd:
		setFloat(v, float64(a+b))
	case ir.OpSub:
		setFloat(v, float64(a-b))
	case ir.OpMul:
		setFloat(v, float64(a*b))
	case ir.OpDivF:
		setFloat(v, float64(a/b))
	default:
		return false
	}
	return true
}

// passes reports a check whose constant operands prove that it can never raise.
func passes(v *ir.Value) bool {
	a := v.Args
	switch v.Op {
	case ir.OpCheckBounds:
		return isConst(a[0]) && isConst(a[1]) && uint32(a[0].AuxInt) < uint32(a[1].AuxInt)
	case ir.OpCheckDivZero:
		return isConst(a[0]) && a[0].AuxInt != 0
	case ir.OpCheckNarrow:
		return isConst(a[0]) && a[0].AuxInt == int64(int32(a[0].AuxInt))
	case ir.OpCheckF2I:
		if !isConst(a[0]) || math.IsNaN(a[0].AuxF) {
			return false
		}
		x := a[0].AuxF
		if v.AuxInt == int64(ir.KI32) {
			return x >= -2147483648.5 && x < 2147483647.5
		}
		return x >= -9223372036854775808.0 && x < 9223372036854775808.0
	case ir.OpCheckOverflow:
		k := ir.ArithKind(v.AuxInt)
		if k == ir.ArithNeg || k == ir.ArithAbs {
			return isConst(a[0]) && !overflows(k, a[0], a[0])
		}
		return isConst(a[0]) && isConst(a[1]) && !overflows(k, a[0], a[1])
	}
	return false
}

// overflows reports whether the exact result of k is not representable in x's type.
func overflows(k ir.ArithKind, x, y *ir.Value) bool {
	a, b := x.AuxInt, y.AuxInt
	if x.Type.Kind == ir.KI32 {
		var r int64
		switch k {
		case ir.ArithAdd:
			r = a + b
		case ir.ArithSub:
			r = a - b
		case ir.ArithMul:
			r = a * b
		case ir.ArithNeg, ir.ArithAbs:
			r = -a
		case ir.ArithDivS:
			return a == math.MinInt32 && b == -1
		default:
			return true
		}
		return r != int64(int32(r))
	}
	switch k {
	case ir.ArithAdd:
		return (b > 0 && a > math.MaxInt64-b) || (b < 0 && a < math.MinInt64-b)
	case ir.ArithSub:
		return (b < 0 && a > math.MaxInt64+b) || (b > 0 && a < math.MinInt64+b)
	case ir.ArithMul:
		if a == 0 || b == 0 {
			return false
		}
		r := a * b
		return r/b != a || (a == -1 && b == math.MinInt64) || (b == -1 && a == math.MinInt64)
	case ir.ArithNeg, ir.ArithAbs:
		return a == math.MinInt64
	case ir.ArithDivS:
		return a == math.MinInt64 && b == -1
	}
	return true
}

// foldTerm turns if/switch on a constant into a jump along the chosen edge.
func foldTerm(b *ir.Block) bool {
	t := b.Term
	if t.Cond == nil || !isConst(t.Cond) {
		return false
	}
	var e ir.Edge
	switch t.Kind {
	case ir.TermIf:
		e = t.Succs[1]
		if t.Cond.AuxInt != 0 {
			e = t.Succs[0]
		}
	case ir.TermSwitch:
		e = t.Succs[len(t.Succs)-1]
		if c := t.Cond.AuxInt; c >= 0 && c < int64(len(t.Succs)-1) {
			e = t.Succs[c]
		}
	default:
		return false
	}
	b.SetJump(e.To, e.Args...)
	return true
}
```

File: `internal/wasbas/opt/copyprop.go`
```go
package opt

import (
	"math"

	"aurago/internal/wasbas/ir"
)

// copyProp replaces every use of a copy with its source and drops the copies. Then it removes
// block params that receive one value (or equal constants) on every incoming edge.
func copyProp(f *ir.Func) bool {
	changed := false
	hasCopy := false
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCopy {
				hasCopy = true
			}
		}
	}
	if hasCopy {
		mapOperands(f, func(v *ir.Value) *ir.Value {
			for v.Op == ir.OpCopy {
				v = v.Args[0]
			}
			return v
		})
		for _, b := range f.Blocks {
			filterValues(b, func(v *ir.Value) bool { return v.Op != ir.OpCopy })
		}
		changed = true
	}
	if trivialParams(f) {
		changed = true
	}
	return changed
}

// trivialParams removes params of non-entry blocks until none is trivial. A param is trivial
// when its incoming args (ignoring the param itself) are one value that strictly dominates
// the block, or equal constants, which are then re-created at the top of the block.
func trivialParams(f *ir.Func) bool {
	changed := false
	dom := f.Dominators()
	for again := true; again; {
		again = false
		in := incoming(f)
		for _, b := range f.Blocks[1:] {
			for k := len(b.Params) - 1; k >= 0; k-- {
				p := b.Params[k]
				w := sameArg(b, p, in[b], dom)
				if w == nil {
					continue
				}
				f.ReplaceUses(p, w)
				removeParam(b, k, in[b])
				again, changed = true, true
			}
		}
	}
	return changed
}

// sameArg returns the value that replaces p, or nil if p is not trivial.
func sameArg(b *ir.Block, p *ir.Value, in []*ir.Edge, dom *ir.DomTree) *ir.Value {
	var args []*ir.Value
	for _, e := range in {
		if a := e.Args[p.AuxInt]; a != p {
			args = append(args, a)
		}
	}
	if len(args) == 0 {
		return nil
	}
	w := args[0]
	same, consts := true, isConst(w)
	for _, a := range args[1:] {
		same = same && a == w
		consts = consts && isConst(a) && a.Op == w.Op && a.AuxInt == w.AuxInt && math.Float64bits(a.AuxF) == math.Float64bits(w.AuxF)
	}
	if same && w.Block != b && dom.Dominates(w.Block, b) {
		return w
	}
	if !consts {
		return nil
	}
	c := b.InsertValue(0, w.Op, w.Type)
	c.AuxInt, c.AuxF = w.AuxInt, w.AuxF
	return c
}
```

File: `internal/wasbas/opt/dce.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// hasEffect reports values that stay even when unused: checks, raise, statement marks,
// stores, calls and the L2 state ops. Loads and allocations are pure.
func hasEffect(v *ir.Value) bool {
	switch v.Op {
	case ir.OpCheckBounds, ir.OpCheckNull, ir.OpCheckDivZero, ir.OpCheckOverflow, ir.OpCheckF2I, ir.OpCheckNarrow,
		ir.OpRaise, ir.OpStmtMark, ir.OpGlobalSet, ir.OpCall, ir.OpCallHost,
		ir.OpStructSet, ir.OpDataSet, ir.OpDataCopy, ir.OpDataFill,
		ir.OpModeCheck, ir.OpModeSet, ir.OpFuelDec, ir.OpSaveFrame, ir.OpLoadFrame:
		return true
	}
	return false
}

// dce removes values and block params that no effect, branch condition or return depends on.
// A param is live only if used; then the matching argument of every incoming edge is live.
func dce(f *ir.Func) bool {
	in := incoming(f)
	entry := f.Entry()
	live := make(map[*ir.Value]bool)
	var work []*ir.Value
	mark := func(v *ir.Value) {
		if !live[v] {
			live[v] = true
			work = append(work, v)
		}
	}
	for _, p := range entry.Params {
		mark(p)
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if hasEffect(v) {
				mark(v)
			}
		}
		if b.Term.Cond != nil {
			mark(b.Term.Cond)
		}
		for _, a := range b.Term.Args {
			mark(a)
		}
	}
	for len(work) > 0 {
		v := work[len(work)-1]
		work = work[:len(work)-1]
		for _, a := range v.Args {
			mark(a)
		}
		if v.Op == ir.OpParam && v.Block != entry {
			for _, e := range in[v.Block] {
				mark(e.Args[v.AuxInt])
			}
		}
	}
	changed := false
	for _, b := range f.Blocks {
		if filterValues(b, func(v *ir.Value) bool { return live[v] }) {
			changed = true
		}
		if b == entry {
			continue
		}
		for k := len(b.Params) - 1; k >= 0; k-- {
			if !live[b.Params[k]] {
				removeParam(b, k, in[b])
				changed = true
			}
		}
	}
	return changed
}
```

File: `internal/wasbas/opt/cfg.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// simplifyCFG folds branches whose edges are identical, threads empty jump blocks and merges
// a block into its only predecessor when that predecessor jumps to it. Every step removes
// a block or an edge, so the loop terminates.
func simplifyCFG(f *ir.Func) bool {
	n := len(f.Blocks)
	f.RemoveUnreachable()
	changed := len(f.Blocks) != n
	for foldSameEdges(f) || threadEmpty(f) || mergeChain(f) {
		changed = true
		f.RemoveUnreachable()
	}
	return changed
}

func sameEdge(a, b ir.Edge) bool {
	if a.To != b.To || len(a.Args) != len(b.Args) {
		return false
	}
	for i := range a.Args {
		if a.Args[i] != b.Args[i] {
			return false
		}
	}
	return true
}

func foldSameEdges(f *ir.Func) bool {
	changed := false
	for _, b := range f.Blocks {
		t := b.Term
		if t.Kind != ir.TermIf && t.Kind != ir.TermSwitch {
			continue
		}
		same := true
		for _, e := range t.Succs[1:] {
			same = same && sameEdge(e, t.Succs[0])
		}
		if same {
			e := t.Succs[0]
			b.SetJump(e.To, e.Args...)
			changed = true
		}
	}
	return changed
}

// threadEmpty redirects every edge into one empty jump-only block to that block's target.
// The jump args dominate the empty block and therefore every predecessor's end.
func threadEmpty(f *ir.Func) bool {
	for _, b := range f.Blocks[1:] {
		if len(b.Params) != 0 || len(b.Values) != 0 || b.Term.Kind != ir.TermJump {
			continue
		}
		to := b.Term.Succs[0]
		if to.To == b {
			continue
		}
		moved := false
		for _, p := range f.Blocks {
			for i := range p.Term.Succs {
				e := &p.Term.Succs[i]
				if e.To == b {
					e.To, e.Args = to.To, append([]*ir.Value(nil), to.Args...)
					moved = true
				}
			}
		}
		if moved {
			f.ComputePreds()
			return true
		}
	}
	return false
}

// mergeChain appends one block to its only predecessor when that predecessor jumps to it.
func mergeChain(f *ir.Func) bool {
	f.ComputePreds()
	entry := f.Entry()
	for _, p := range f.Blocks {
		if p.Term.Kind != ir.TermJump {
			continue
		}
		e := p.Term.Succs[0]
		b := e.To
		if b == p || b == entry || len(b.Preds) != 1 {
			continue
		}
		for i, prm := range b.Params {
			f.ReplaceUses(prm, e.Args[i])
		}
		b.Params = nil
		for _, v := range b.Values {
			v.Block = p
		}
		p.Values = append(p.Values, b.Values...)
		b.Values = nil
		t := b.Term
		b.SetUnreachable()
		setTerm(p, t)
		return true
	}
	return false
}

// setTerm gives b a copy of terminator t through the builder, which keeps Preds current.
func setTerm(b *ir.Block, t ir.Terminator) {
	switch t.Kind {
	case ir.TermJump:
		b.SetJump(t.Succs[0].To, t.Succs[0].Args...)
	case ir.TermIf:
		b.SetIf(t.Cond, t.Succs[0], t.Succs[1])
	case ir.TermSwitch:
		n := len(t.Succs) - 1
		b.SetSwitch(t.Cond, t.Succs[:n], t.Succs[n])
	case ir.TermDispatch:
		b.SetDispatch(t.Cond, t.Succs)
	case ir.TermReturn:
		b.SetReturn(t.Args...)
	default:
		b.SetUnreachable()
	}
}
```

- [ ] **Step 6: Run the opt tests and confirm they pass**

```bash
gofmt -l internal/wasbas/opt internal/wasbas/lower
go vet ./internal/wasbas/opt/ ./internal/wasbas/lower/
go test ./internal/wasbas/opt/ -count=1
```

Expected: no gofmt or vet output, then `ok  	aurago/internal/wasbas/opt`.

- [ ] **Step 7: Generate the IR goldens, review them, and confirm the golden test passes**

```bash
go test ./internal/wasbas/lower/ -run TestIRGoldens -update -count=1
go test ./internal/wasbas/lower/ -count=1
head -n 1 internal/wasbas/testdata/ir/*.ir
grep -c " = copy " internal/wasbas/testdata/ir/*.l1.ir
grep -n "^func @Twice" internal/wasbas/testdata/ir/byref.l0.ir
grep -n -A 12 "^func @Show" internal/wasbas/testdata/ir/fold.l1.ir
```

Expected: both test runs print `ok  	aurago/internal/wasbas/lower`. Eight `.ir` files now exist. Review them as follows:
- Every `.l0.ir` begins with `module main.bas level=L0 profile=none`, and every `.l1.ir` with `module main.bas level=L1 profile=none`.
- `grep -c` prints `0` for every `.l1.ir`.
- `byref.l0.ir` declares `func @Twice(i32) -> (i32) kind=user`, the ByRef copy-out result.
- In `fold.l1.ir`, `func @Show` has a single block `b0():`, and that block has no `call.host wb.print_str` of the `"small"` string. The string itself stays in the pool. `fold.l0.ir` still has both branches.
- `loop.l1.ir` keeps the loop header of `Total` with block parameters.

The files are written with LF line endings.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): opt passes (constfold, copyprop, DCE, CFG) and IR goldens" -- internal/wasbas/opt/opt.go internal/wasbas/opt/constfold.go internal/wasbas/opt/copyprop.go internal/wasbas/opt/dce.go internal/wasbas/opt/cfg.go internal/wasbas/opt/opt_test.go internal/wasbas/lower/golden_test.go internal/wasbas/testdata/ir/hello.bas internal/wasbas/testdata/ir/fold.bas internal/wasbas/testdata/ir/loop.bas internal/wasbas/testdata/ir/byref.bas internal/wasbas/testdata/ir/hello.l0.ir internal/wasbas/testdata/ir/hello.l1.ir internal/wasbas/testdata/ir/fold.l0.ir internal/wasbas/testdata/ir/fold.l1.ir internal/wasbas/testdata/ir/loop.l0.ir internal/wasbas/testdata/ir/loop.l1.ir internal/wasbas/testdata/ir/byref.l0.ir internal/wasbas/testdata/ir/byref.l1.ir
```

### Task B13: interp L2 driver (wb_main/wb_resume, chaos mode)

**Files:**
- Modify (full rewrite): `internal/wasbas/interp/hostcall.go`
- Create: `internal/wasbas/interp/l2.go`
- Create: `internal/wasbas/interp/l2_test.go`

**Design notes:**
- **Where the driver lives.** The L2 ops (`mode.*`, `fuel.dec`, `frame.*`, `dispatch`) already run in B7's exec loop. This task adds the host side of §5.4, keeping all driver state in a `driver` value bound as `it.host`, so `interp.go` stays unchanged.
- **wb_main and wb_resume.** `enter(false)` is wb_main and `enter(true)` is wb_resume.
  - Each call checks the precondition, refills fuel (as `wb_set_fuel` would), and calls `$main`.
  - It reports a suspension when the mode is 1 afterwards.
  - It is an internal error when mode 1 has no frame or no pending request, when mode 2 is left over (the resume never reached the suspended call), or when frames remain on the stack after a normal return.
- **Suspending imports.**
  - Without chaos, a suspending import completes at once through the synchronous `hostCall`. It stores the result for the fetch (`wb.res_*`) and returns status 0.
  - With chaos, `rand.New(rand.NewPCG(Seed, 0x9E3779B97F4A7C15))` suspends each call with probability 1/2. The call returns 1 and records the request. The driver then performs the request (input with echo or `input_exhausted`, sleep, slice refill), counts the suspension and resumes.
- **Counters.** `Result.Suspends` counts completed unwinds, and `Result.Slices` counts `wb.slice` calls.
- **Tests.** They hand-build two verified L2 modules that follow §5.4 exactly. One is a user function that reads a line inside a resumable `$main`. The other is a fuel loop that calls `wb.slice` and carries a live value through its frame. Without chaos and with 32 chaos seeds, both must give identical results.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/interp/l2_test.go`
```go
package interp

import (
	"context"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

func strConst(m *ir.Module, b *ir.Block, s string) *ir.Value {
	v := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
	v.AuxInt = int64(m.AddString(utf16.Encode([]rune(s))))
	return v
}

func callImport(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

func modeOp(b *ir.Block, op ir.Op, mode int64) *ir.Value {
	t := ir.Void
	if op == ir.OpModeCheck {
		t = ir.I32
	}
	v := b.NewValue(op, t)
	v.AuxInt = mode
	return v
}

func frameLoad(b *ir.Block, h *ir.HeapType) *ir.Value {
	v := b.NewValue(ir.OpLoadFrame, ir.Ref(h))
	v.Heap = h
	return v
}

func frameSave(b *ir.Block, h *ir.HeapType, state int64, vals ...*ir.Value) {
	v := b.NewValue(ir.OpSaveFrame, ir.Void, vals...)
	v.Heap = h
	v.AuxInt = state
}

func structField(b *ir.Block, h *ir.HeapType, obj *ir.Value, i int64, t ir.Type) *ir.Value {
	v := b.NewValue(ir.OpStructGet, t, obj)
	v.Heap = h
	v.AuxInt = i
	return v
}

func l2Module() *ir.Module {
	m := ir.NewModule("l2")
	m.Level = ir.L2
	m.Profile = ir.ProfileIDERun
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 1, Col: 1, EndLine: 1, EndCol: 10})
	return m
}

// askModule: $main calls Ask, which reads a line with the §5.4 protocol; $main then prints "Hi " and the line.
func askModule() *ir.Module {
	m := l2Module()
	strT := ir.Ref(m.StrType())
	mainF := m.NewFunc("$main", ir.FuncMain, nil, nil)
	ask := m.NewFunc("Ask", ir.FuncUser, nil, []ir.Type{strT})
	askFr := m.FrameType("frame_Ask", nil)
	mainFr := m.FrameType("frame_main", nil)

	ask.Resumable, ask.Frame, ask.NumStates = true, askFr, 1
	a0 := ask.Entry()
	load, call, resumed, unwind, fetch := ask.NewBlock(), ask.NewBlock(), ask.NewBlock(), ask.NewBlock(), ask.NewBlock()
	resumed.ResumeState = 0
	a0.SetIf(modeOp(a0, ir.OpModeCheck, ir.ModeRewinding), ir.Edge{To: load}, ir.Edge{To: call})
	fr := frameLoad(load, askFr)
	load.SetDispatch(structField(load, askFr, fr, 0, ir.I32), []ir.Edge{{To: resumed}})
	call.SetIf(callImport(m, call, "wb.input_line", ir.I32), ir.Edge{To: unwind}, ir.Edge{To: fetch})
	modeOp(resumed, ir.OpModeSet, ir.ModeRun)
	resumed.SetJump(fetch)
	modeOp(unwind, ir.OpModeSet, ir.ModeUnwinding)
	frameSave(unwind, askFr, 0)
	null := unwind.NewValue(ir.OpConstNull, strT)
	null.Heap = m.StrType()
	unwind.SetReturn(null)
	fetch.SetReturn(callImport(m, fetch, "wb.res_str", strT))

	mainF.Resumable, mainF.Frame, mainF.NumStates = true, mainFr, 1
	b0 := mainF.Entry()
	mload, site, munwind, rest := mainF.NewBlock(), mainF.NewBlock(), mainF.NewBlock(), mainF.NewBlock()
	site.ResumeState = 0
	b0.SetIf(modeOp(b0, ir.OpModeCheck, ir.ModeRewinding), ir.Edge{To: mload}, ir.Edge{To: site})
	mfr := frameLoad(mload, mainFr)
	mload.SetDispatch(structField(mload, mainFr, mfr, 0, ir.I32), []ir.Edge{{To: site}})
	line := site.NewValue(ir.OpCall, strT)
	line.Func = ask
	site.SetIf(modeOp(site, ir.OpModeCheck, ir.ModeUnwinding), ir.Edge{To: munwind}, ir.Edge{To: rest})
	frameSave(munwind, mainFr, 0)
	munwind.SetReturn()
	rest.NewValue(ir.OpStmtMark, ir.Void)
	callImport(m, rest, "wb.print_str", ir.Void, strConst(m, rest, "Hi "))
	callImport(m, rest, "wb.print_str", ir.Void, line)
	rest.SetReturn()
	return m
}

// sliceModule prints "x" five times; each fuel.dec that runs out calls wb.slice, keeping i in the frame.
func sliceModule() *ir.Module {
	m := l2Module()
	fr := m.FrameType("frame_main", []ir.Field{{Name: "i", Type: ir.I32}})
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f.Resumable, f.Frame, f.NumStates = true, fr, 1
	b0 := f.Entry()
	load, start, head, body := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	slice, unwind, resumed, latch, exit := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	resumed.ResumeState = 0
	i := head.AddParam(ir.I32)
	j := resumed.AddParam(ir.I32)
	k := latch.AddParam(ir.I32)
	b0.SetIf(modeOp(b0, ir.OpModeCheck, ir.ModeRewinding), ir.Edge{To: load}, ir.Edge{To: start})
	o := frameLoad(load, fr)
	st := structField(load, fr, o, 0, ir.I32)
	saved := structField(load, fr, o, 1, ir.I32)
	load.SetDispatch(st, []ir.Edge{{To: resumed, Args: []*ir.Value{saved}}})
	start.SetJump(head, k32(start, 0))
	head.SetIf(head.NewValue(ir.OpLt, ir.I32, i, k32(head, 5)), ir.Edge{To: body}, ir.Edge{To: exit})
	body.NewValue(ir.OpStmtMark, ir.Void)
	callImport(m, body, "wb.print_str", ir.Void, strConst(m, body, "x"))
	dec := body.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = 1
	body.SetIf(dec, ir.Edge{To: slice}, ir.Edge{To: latch, Args: []*ir.Value{i}})
	slice.SetIf(callImport(m, slice, "wb.slice", ir.I32), ir.Edge{To: unwind}, ir.Edge{To: latch, Args: []*ir.Value{i}})
	modeOp(unwind, ir.OpModeSet, ir.ModeUnwinding)
	frameSave(unwind, fr, 0, i)
	unwind.SetReturn()
	modeOp(resumed, ir.OpModeSet, ir.ModeRun)
	resumed.SetJump(latch, j)
	latch.SetJump(head, latch.NewValue(ir.OpAdd, ir.I32, k, k32(latch, 1)))
	exit.SetReturn()
	return m
}

func runL2(t *testing.T, m *ir.Module, o Options) Result {
	t.Helper()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	return Run(context.Background(), m, o)
}

func TestL2Driver(t *testing.T) {
	r := runL2(t, askModule(), Options{Stdin: []string{"Bob"}})
	if r.Stop != StopDone || r.Stdout != "Bob\nHi Bob" || r.Suspends != 0 || r.Commands["wb.input_line"] != 1 || r.Commands["wb.res_str"] != 1 {
		t.Fatalf("ask: %+v", r)
	}
	if r = runL2(t, askModule(), Options{}); r.Stop != StopInputExhausted {
		t.Fatalf("no input: %+v", r)
	}
	r = runL2(t, sliceModule(), Options{Fuel: 1})
	if r.Stop != StopDone || r.Stdout != "xxxxx" || r.Slices != 2 || r.Suspends != 0 {
		t.Fatalf("slices: %+v", r)
	}
}

func TestL2DriverChaos(t *testing.T) {
	seen := map[int]bool{}
	for seed := uint64(0); seed < 32; seed++ {
		r := runL2(t, askModule(), Options{Stdin: []string{"Bob"}, Chaos: true, Seed: seed})
		if r.Stop != StopDone || r.Stdout != "Bob\nHi Bob" || r.Suspends > 1 {
			t.Fatalf("seed %d ask: %+v", seed, r)
		}
		seen[r.Suspends] = true
		r = runL2(t, sliceModule(), Options{Fuel: 1, Chaos: true, Seed: seed})
		if r.Stop != StopDone || r.Stdout != "xxxxx" || r.Slices != 2 || r.Suspends > 2 {
			t.Fatalf("seed %d slices: %+v", seed, r)
		}
	}
	if !seen[0] || !seen[1] {
		t.Fatalf("chaos must sometimes suspend and sometimes not: %v", seen)
	}
	if r := runL2(t, askModule(), Options{Chaos: true, Seed: 7}); r.Stop != StopInputExhausted {
		t.Fatalf("chaos without input: %+v", r)
	}
}

func TestL2ProtocolErrors(t *testing.T) {
	m := l2Module()
	fr := m.FrameType("frame_main", nil)
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f.Resumable, f.Frame, f.NumStates = true, fr, 1
	b0 := f.Entry()
	b0.ResumeState = 0
	frameSave(b0, fr, 0)
	b0.SetReturn()
	if r := runL2(t, m, Options{}); r.Stop != StopInternal || !strings.Contains(r.Internal, "continuation stack") {
		t.Fatalf("leftover frame: %+v", r)
	}
	m = l2Module()
	f = m.NewFunc("$main", ir.FuncMain, nil, nil)
	callImport(m, f.Entry(), "wb.res_str", ir.Ref(m.StrType()))
	f.Entry().SetReturn()
	if r := runL2(t, m, Options{}); r.Stop != StopInternal || !strings.Contains(r.Internal, "pending result") {
		t.Fatalf("fetch without request: %+v", r)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails**

```bash
go test ./internal/wasbas/interp/ -run '(?i)(TestL2Driver|TestL2ProtocolErrors)' -count=1
```

Expected: FAIL. `TestL2Driver` reports `ask: {Stop:internal_error … Internal:L2 execution needs the driver of Task B13 …}`, and the chaos and protocol tests fail the same way.

- [ ] **Step 3: Rewrite `Run` and the synchronous host calls**

File: `internal/wasbas/interp/hostcall.go`
```go
package interp

import (
	"context"
	"fmt"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// Run executes m at m.Level. It never panics (panics become StopInternal).
// L0 and L1 run suspending imports synchronously. L2 runs through the driver in l2.go,
// which implements wb_main/wb_resume (Part 0 §5.4).
func Run(ctx context.Context, m *ir.Module, opts Options) (res Result) {
	res = Result{Stop: StopInternal, Commands: map[string]int{}}
	defer func() {
		if r := recover(); r != nil {
			res.Stop, res.Internal = StopInternal, fmt.Sprint(r)
		}
	}()
	if m == nil || m.Entry == nil {
		res.Internal = "module without $main"
		return res
	}
	it, err := newInterp(ctx, m, opts)
	if err != nil {
		res.Internal = err.Error()
		return res
	}
	mc := host.NewMachine(host.MachineOptions{Stdin: opts.Stdin, Keys: opts.Keys, StartMs: opts.StartMs, MaxOutput: it.opts.MaxOutput})
	if m.Level == ir.L2 {
		d := newDriver(it, mc)
		it.host = d.call
		res = it.result(d.run(), mc)
		res.Suspends, res.Slices = d.suspends, it.commands["wb.slice"]
		return res
	}
	it.host = func(x *interp, h *ir.HostImport, args []any) []any { return x.hostCall(mc, h, args) }
	return it.result(it.protect(func() { it.callFunc(m.Entry, nil) }), mc)
}

func (it *interp) result(sig *stopSignal, mc *host.Machine) Result {
	res := Result{Stop: StopDone, Stdout: mc.Stdout(), Screen: mc.Screen.Render(), ScreenTouched: mc.Touched, Steps: it.steps, VirtualMs: mc.ClockMs, Commands: it.commands}
	if sig != nil {
		res.Stop, res.ExitCode, res.Error = sig.reason, sig.exit, sig.err
		if sig.reason == StopInternal {
			res.Internal = sig.msg
		}
	}
	return res
}

func (it *interp) newStr(u []uint16) *strObj {
	it.alloc(16 + 8*int64(len(u)))
	return &strObj{u: u}
}

func (it *interp) hostErr(err error) {
	switch err {
	case nil:
	case host.ErrOutputLimit:
		it.halt(StopOutputLimit, "output limit exceeded")
	case host.ErrInputExhausted:
		it.halt(StopInputExhausted, "no input line left")
	default:
		it.halt(StopInternal, err.Error())
	}
}

func argI32(args []any, i int) int32 { return int32(args[i].(int64)) }

// hostCall performs one import synchronously and returns its logical results.
// At L2 the driver uses it to complete suspending requests; the res_* fetches are the driver's.
func (it *interp) hostCall(mc *host.Machine, h *ir.HostImport, args []any) []any {
	switch h.Registry {
	case host.IdxPrintStr:
		it.hostErr(mc.Print(args[0].(*strObj).u))
	case host.IdxPrintZone:
		it.hostErr(mc.PrintZone())
	case host.IdxCls:
		mc.Cls()
	case host.IdxLocate:
		return []any{int64(mc.Locate(argI32(args, 0), argI32(args, 1)))}
	case host.IdxColor:
		return []any{int64(mc.Color(argI32(args, 0), argI32(args, 1)))}
	case host.IdxWidth:
		return []any{int64(mc.Width(argI32(args, 0), argI32(args, 1)))}
	case host.IdxInputLine:
		line, err := mc.ReadLine()
		it.hostErr(err)
		return []any{it.newStr(line)}
	case host.IdxInkey:
		return []any{it.newStr(mc.InKey())}
	case host.IdxSleep:
		mc.Sleep(argI32(args, 0))
	case host.IdxTimer:
		return []any{mc.Timer()}
	case host.IdxSlice:
		it.fuel = int64(it.opts.Fuel)
	case host.IdxRtError:
		it.raise(int(argI32(args, 0)), int(argI32(args, 1)))
	case host.IdxEnd:
		panic(stopSignal{reason: StopDone, exit: int(argI32(args, 0))})
	case host.IdxMathSin, host.IdxMathCos, host.IdxMathTan, host.IdxMathAtan, host.IdxMathExp, host.IdxMathLog:
		return []any{host.MathF64(h.Registry, args[0].(float64), 0)}
	case host.IdxMathPow:
		return []any{host.MathF64(h.Registry, args[0].(float64), args[1].(float64))}
	case host.IdxFmtF64:
		return []any{it.newStr(host.FormatF64(args[0].(float64)))}
	case host.IdxFmtF32:
		return []any{it.newStr(host.FormatF32(args[0].(float64)))}
	case host.IdxParseF64:
		return []any{host.ParseF64(args[0].(*strObj).u)}
	default:
		it.halt(StopInternal, "host import "+h.FullName()+" cannot run at "+it.m.Level.String())
	}
	return nil
}
```

- [ ] **Step 4: Implement the L2 driver**

File: `internal/wasbas/interp/l2.go`
```go
package interp

import (
	"math/rand/v2"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// chaosStream is the second PCG seed word of Part 0 §4.9.
const chaosStream = 0x9E3779B97F4A7C15

// driver plays the host side of the L2 protocol (Part 0 §5.4) for one run.
type driver struct {
	it       *interp
	mc       *host.Machine
	rng      *rand.Rand
	req      *ir.HostImport
	args     []any
	pending  any
	ready    bool
	suspends int
}

func newDriver(it *interp, mc *host.Machine) *driver {
	d := &driver{it: it, mc: mc}
	if it.opts.Chaos {
		d.rng = rand.New(rand.NewPCG(it.opts.Seed, chaosStream))
	}
	return d
}

func isFetch(h *ir.HostImport) bool {
	return h.Registry == host.IdxResI32 || h.Registry == host.IdxResF64 || h.Registry == host.IdxResStr
}

// call is the hostFunc at L2. Suspending imports return a status (0 = continue, 1 = suspend);
// the res_* fetches hand out the stored result; everything else runs synchronously.
func (d *driver) call(it *interp, h *ir.HostImport, args []any) []any {
	switch {
	case isFetch(h):
		if !d.ready {
			it.halt(StopInternal, h.FullName()+" without a pending result")
		}
		v := d.pending
		d.pending, d.ready = nil, false
		return []any{v}
	case h.Suspends:
		if d.req != nil {
			it.halt(StopInternal, "suspending call while a request is pending")
		}
		if d.rng != nil && d.rng.Uint64()&1 == 1 {
			d.req, d.args = h, args
			return []any{int64(1)}
		}
		d.complete(h, args)
		return []any{int64(0)}
	}
	return it.hostCall(d.mc, h, args)
}

// complete performs a suspending request and stores its logical result for the fetch.
func (d *driver) complete(h *ir.HostImport, args []any) {
	res := d.it.hostCall(d.mc, h, args)
	if h.Fetch == "" {
		return
	}
	if len(res) != 1 {
		d.it.halt(StopInternal, h.FullName()+" produced no result to fetch")
	}
	d.pending, d.ready = res[0], true
}

// perform carries out the pending request, as the host does before calling wb_resume.
func (d *driver) perform() {
	h, args := d.req, d.args
	d.req, d.args = nil, nil
	d.complete(h, args)
}

// enter is wb_main (resume false) or wb_resume (resume true). It reports whether $main suspended.
func (d *driver) enter(resume bool) bool {
	it := d.it
	if resume {
		if it.mode != ir.ModeUnwinding || len(it.cont) == 0 {
			it.halt(StopInternal, "wb_resume precondition failed")
		}
		it.mode = ir.ModeRewinding
	} else if it.mode != ir.ModeRun || len(it.cont) != 0 {
		it.halt(StopInternal, "wb_main precondition failed")
	}
	it.fuel = int64(it.opts.Fuel)
	it.callFunc(it.m.Entry, nil)
	switch {
	case it.mode == ir.ModeUnwinding:
		if len(it.cont) == 0 {
			it.halt(StopInternal, "suspended without a saved frame")
		}
		if d.req == nil {
			it.halt(StopInternal, "suspended without a pending request")
		}
		return true
	case it.mode == ir.ModeRewinding:
		it.halt(StopInternal, "resume did not reach the suspended call")
	case len(it.cont) != 0:
		it.halt(StopInternal, "frames left on the continuation stack")
	}
	return false
}

// run calls wb_main, then performs each pending request and calls wb_resume until $main finishes.
func (d *driver) run() *stopSignal {
	resume := false
	for {
		suspended := false
		if sig := d.it.protect(func() { suspended = d.enter(resume) }); sig != nil {
			return sig
		}
		if !suspended {
			return nil
		}
		d.suspends++
		if sig := d.it.protect(d.perform); sig != nil {
			return sig
		}
		resume = true
	}
}
```

- [ ] **Step 5: Run the tests and confirm they pass**

```bash
gofmt -l internal/wasbas/interp
go vet ./internal/wasbas/interp/
go test ./internal/wasbas/interp/ ./internal/wasbas/rtlib/ ./internal/wasbas/lower/ ./internal/wasbas/opt/ -count=1
```

Expected: no gofmt or vet output, then `ok` for all four packages.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): interp L2 driver with wb_main/wb_resume and chaos mode" -- internal/wasbas/interp/hostcall.go internal/wasbas/interp/l2.go internal/wasbas/interp/l2_test.go
```

### Task B14: source-to-interp pipeline tests and `BenchmarkInterpLoop`

**Files:**
- Create: `internal/wasbas/interp/bench_test.go`

**Design notes:**
- **Pipeline test.** Every program goes from source through sema and lower, then runs at L0 and, after `opt.Run`, at L1. Both runs must match the hand-checked expectation: stop reason, exit code, stdout, and error number and line. The programs cover the P1 language, including stdin, a runtime error, `End` with a code and Option Checked. L2 is covered by Part C's chaos tests on top of B13.
- **Benchmark.** `BenchmarkInterpLoop` runs an optimized Long loop inside a function, so the work is register operations rather than global access, and reports `ops/s` from `Result.Steps`. The Part 0 target of at least 30M ops/s is measured, not gated. Part D10 documents the figure.

- [ ] **Step 1: Write the pipeline test and the benchmark**

File: `internal/wasbas/interp/bench_test.go`
```go
package interp

import (
	"context"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/sema"
)

// buildProgram checks and lowers src; optimize also runs opt (L1).
func buildProgram(tb testing.TB, src string, optimize bool) *ir.Module {
	tb.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		tb.Fatalf("sema errors: %+v", res.Diags)
	}
	m, ds := lower.Program(res)
	if len(ds) > 0 || m == nil {
		tb.Fatalf("lower: %+v", ds)
	}
	if optimize {
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			tb.Fatalf("opt: %v", err)
		}
	}
	return m
}

func joinLines(ls ...string) string { return strings.Join(ls, "\n") + "\n" }

type pipelineCase struct {
	name  string
	src   string
	stdin []string
	out   string
	stop  StopReason
	exit  int
	err   int
	line  int
}

var pipelineCases = []pipelineCase{
	{name: "arith and strings", src: joinLines("Dim a As Integer = 7, b As Integer = 2", "Dim s As String = \"x\"", "s = s & a \x5c b & \"|\" & a Mod b", "Print s; Len(s); UCase(\"ab\") & LCase(\"CD\")"), out: "x3|1 4ABcd\n"},
	{name: "floats", src: joinLines("Print 0.5 + 0.25; 2 ^ 10; Sqr(16); Int(-1.5)"), out: " 0.75 1024 4-2\n"},
	{name: "select in for", src: joinLines("Dim i As Integer, t As Integer", "For i = 1 To 10", "  Select Case i", "    Case 1 To 3", "      t += 1", "    Case 4, 6", "      t += 10", "    Case Is >= 9", "      t += 100", "    Case Else", "      t += 1000", "  End Select", "Next", "Print t"), out: " 3223\n"},
	{name: "do and goto", src: joinLines("Dim n As Integer = 10, steps As Integer", "Do While n <> 1", "  If n Mod 2 = 0 Then", "    n = n \x5c 2", "  Else", "    n = 3 * n + 1", "  End If", "  steps += 1", "Loop", "Print steps;", "again:", "steps -= 2", "If steps > 0 Then GoTo again", "Print steps"), out: " 6 0\n"},
	{name: "recursion and byref", src: joinLines("Function Fact(n As Integer) As Long", "  If n <= 1 Then", "    Return 1", "  End If", "  Return n * Fact(n - 1)", "End Function", "Sub Inc(ByRef x As Long, Optional amount As Long = 1)", "  x += amount", "End Sub", "Dim v As Long = Fact(10)", "Inc v", "Inc v, 9", "Print v"), out: " 3628810\n"},
	{name: "arrays", src: joinLines("Dim a() As Integer", "ReDim a(1 To 4)", "Dim i As Integer", "For i = 1 To 4", "  a(i) = i * i", "Next", "ReDim Preserve a(1 To 6)", "a(6) = 99", "Dim total As Integer", "For i = LBound(a) To UBound(a)", "  total += a(i)", "Next", "Print total; UBound(a)"), out: " 129 6\n"},
	{name: "types", src: joinLines("Type Pt", "  X As Integer", "  Y As Integer", "End Type", "Function PtSum(p As Pt) As Integer", "  PtSum = p.X + p.Y", "End Function", "Dim ps(1) As Pt", "ps(0).X = 3", "ps(1).Y = 4", "Dim q As Pt", "q = ps(1)", "q.X = 5", "Print PtSum(ps(0)); PtSum(ps(1)); PtSum(q)"), out: " 3 4 9\n"},
	{name: "data and input", src: joinLines("Data 2, \"a\", \"b\"", "Dim n As Integer, k As Integer, s As String, nm As String", "Read n", "For k = 1 To n", "  Read s", "  Print s;", "Next", "Print", "Input \"Who\"; nm", "Print \"Hi \"; nm"), stdin: []string{"Ann"}, out: "ab\nWho? Ann\nHi Ann\n"},
	{name: "rnd", src: joinLines("Randomize 3", "Dim r As Double = Rnd()", "Print r >= 0; r < 1; Rnd(0) = r"), out: "TrueTrueTrue\n"},
	{name: "subscript error", src: joinLines("Dim a(2) As Integer", "Dim i As Integer = 3", "a(i) = 1"), stop: StopError, err: 9, line: 3},
	{name: "end code", src: joinLines("Print \"bye\"", "End 2", "Print \"never\""), out: "bye\n", exit: 2},
	{name: "checked overflow", src: joinLines("Option Checked On", "Dim x As Integer = 2147483647", "Print \"a\"", "x += 1"), out: "a\n", stop: StopError, err: 6, line: 4},
}

// TestPipelineL0L1 runs every program from source at L0 and L1; both must match the expectation.
func TestPipelineL0L1(t *testing.T) {
	for _, c := range pipelineCases {
		t.Run(c.name, func(t *testing.T) {
			stop := c.stop
			if stop == "" {
				stop = StopDone
			}
			for _, optimize := range []bool{false, true} {
				r := Run(context.Background(), buildProgram(t, c.src, optimize), Options{Stdin: c.stdin})
				if r.Stop != stop || r.ExitCode != c.exit || r.Stdout != c.out {
					t.Fatalf("opt=%v: stop %s exit %d stdout %q (want %s %d %q), error %+v, internal %q", optimize, r.Stop, r.ExitCode, r.Stdout, stop, c.exit, c.out, r.Error, r.Internal)
				}
				if c.err != 0 && (r.Error == nil || r.Error.Number != c.err || r.Error.Line != c.line) {
					t.Fatalf("opt=%v: error %+v, want %d at line %d", optimize, r.Error, c.err, c.line)
				}
			}
		})
	}
}

const benchSrc = "Function Work(n As Long) As Long\n  Dim i As Long, s As Long\n  For i = 1 To n\n    s = s + (i Xor 3) Mod 7\n  Next\n  Work = s\nEnd Function\nPrint Work(1000000)\n"

// BenchmarkInterpLoop reports interpreter throughput in executed IR ops per second on an
// optimized counting loop. Part 0 targets at least 30M ops/s; this is measured, not gated.
func BenchmarkInterpLoop(b *testing.B) {
	m := buildProgram(b, benchSrc, true)
	opts := Options{MaxSteps: 1 << 40, Timeout: time.Minute}
	var steps int64
	start := time.Now()
	for b.Loop() {
		r := Run(context.Background(), m, opts)
		if r.Stop != StopDone {
			b.Fatalf("stop %s: %s", r.Stop, r.Internal)
		}
		steps += r.Steps
	}
	b.ReportMetric(float64(steps)/time.Since(start).Seconds(), "ops/s")
}
```

- [ ] **Step 2: Run the pipeline test**

```bash
go test ./internal/wasbas/interp/ -run TestPipelineL0L1 -count=1 -v
```

Expected: `--- PASS: TestPipelineL0L1` with 12 passing subtests. Everything it uses was built in B7–B13, so the test passes on its first run. It is the end-to-end acceptance check for Part B. If a subtest fails, the message names the level (`opt=false` is L0, `opt=true` is L1). Fix the cause in lower or opt; do not change the expectation.

- [ ] **Step 3: Measure the interpreter**

```bash
go test ./internal/wasbas/interp/ -run '^$' -bench BenchmarkInterpLoop -benchtime 3x -count=1
```

Expected: a line `BenchmarkInterpLoop-<n>  3  <ns/op>  <value> ops/s`, then `ok`. Note the `ops/s` figure for the commit body and Part D10. A value below 30M is reported, not fixed in P1.

- [ ] **Step 4: Run the whole Part B tree, timed**

```bash
gofmt -l internal/wasbas
go vet ./internal/wasbas/...
time go test ./internal/wasbas/ir/ ./internal/wasbas/host/ ./internal/wasbas/numfmt/ ./internal/wasbas/rtlib/ ./internal/wasbas/interp/ ./internal/wasbas/lower/ ./internal/wasbas/opt/ -count=1
```

Expected: no gofmt or vet output, `ok` for all seven packages, and a total wall time well under the 60 s budget of Part 0 §11, which covers the whole `internal/wasbas/...` tree.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): source-to-interp pipeline at L0/L1 and BenchmarkInterpLoop" -m "BenchmarkInterpLoop: <ops/s value from Step 3> ops/s" -- internal/wasbas/interp/bench_test.go
```

In the second `-m` paragraph, replace the angle-bracket text with the number measured in Step 3 before running the command.
