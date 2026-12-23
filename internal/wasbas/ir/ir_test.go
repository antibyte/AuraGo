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
	if got := strings.Join(names, ","); got != "data:ref $data_f64,lb0:i32,len0:i32,lb1:i32,len1:i32,fixed:i32" {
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
	if len(opNames) != int(OpTestNarrow)+1 || int(OpLoadFrame) != 72 || int(OpTestNarrow) != 80 {
		t.Fatalf("op table size %d, OpLoadFrame=%d, OpTestNarrow=%d", len(opNames), OpLoadFrame, OpTestNarrow)
	}
	if c, ok := CheckOf(OpTestF2I); !ok || c != OpCheckF2I {
		t.Errorf("CheckOf(test.f2i) = %s", c)
	}
	checks := map[Op]string{OpParam: "param", OpConstNull: "const.null", OpDivS: "div.s", OpAbsF: "abs", OpCheckOverflow: "check.overflow", OpStmtMark: "stmt", OpCallHost: "call.host", OpDataFill: "data.fill", OpLoadFrame: "frame.load", OpSaveFrame: "frame.save", OpGeU: "ge.u", OpRefCast: "ref.cast", OpTestNarrow: "test.narrow"}
	for op, want := range checks {
		if op.String() != want {
			t.Errorf("Op %d = %q, want %q", op, op.String(), want)
		}
	}
	seen := map[string]Op{}
	for o := OpParam; o <= OpTestNarrow; o++ {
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
