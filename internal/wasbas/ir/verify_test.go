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
		{"class prefix", "does not start with the fields", func(fx *fixture) {
			a := fx.m.ClassType("C_A", nil, []Field{{Name: "cid", Type: I32}, {Name: "x", Type: I32}})
			fx.m.ClassType("C_B", a, []Field{{Name: "cid", Type: I32}, {Name: "x", Type: F64}})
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

// Values are matched by pointer identity, not by ID: colliding or out-of-range IDs
// must neither hide a foreign operand nor reject distinct values.
func TestVerifyOddValueIDs(t *testing.T) {
	cases := []struct {
		name string
		want string // "" = accepted
		mut  func(fx *fixture)
	}{
		{"foreign operand, colliding ID", "not defined in this function", func(fx *fixture) {
			other := fx.m.NewFunc("Other", FuncUser, nil, nil).Entry()
			foreign := c32(other, 7)
			foreign.ID = fx.one.ID
			fx.b0.NewValue(OpCopy, I32, foreign)
		}},
		{"two values with one ID", "", func(fx *fixture) {
			a, b := c32(fx.b0, 1), c32(fx.b0, 2)
			b.ID = a.ID
			fx.b0.NewValue(OpAdd, I32, a, b)
		}},
		{"out-of-range IDs", "", func(fx *fixture) {
			a, b := c32(fx.b0, 1), c32(fx.b0, 2)
			a.ID, b.ID = 1<<20, -5
			fx.b0.NewValue(OpAdd, I32, a, b)
		}},
		{"same value twice", "defined twice", func(fx *fixture) {
			a := c32(fx.b0, 1)
			a.ID = 1 << 20
			fx.b0.Values = append(fx.b0.Values, a)
		}},
	}
	for _, c := range cases {
		fx := newFixture()
		c.mut(fx)
		err := Verify(fx.m)
		switch {
		case c.want == "" && err != nil:
			t.Errorf("%s: rejected: %v", c.name, err)
		case c.want != "" && (err == nil || !strings.Contains(err.Error(), c.want)):
			t.Errorf("%s: got %v, want an error mentioning %q", c.name, err, c.want)
		}
	}
}

// TestPackedData is the F2 ir test (P5b Part F): packed data types intern on (elem, pack) and
// (elem, rank, pack) apart from the unpacked ones, the printer shows the pack, and the verifier
// accepts Pack only on data of i32.
func TestPackedData(t *testing.T) {
	m := newFixture().m
	a := m.ArrayTypePacked(I32, 1, NarrowS8)
	d := a.Data
	if a.Name != "arr_s8_1" || d.Name != "data_s8" || d.Pack != NarrowS8 || a.Pack != NarrowI32 {
		t.Fatalf("packed array $%s over $%s (pack %s)", a.Name, d.Name, d.Pack)
	}
	if m.ArrayTypePacked(I32, 1, NarrowS8) != a || m.DataTypePacked(I32, NarrowS8) != d {
		t.Fatal("packed types are not interned")
	}
	plain := m.DataType(I32)
	if plain == d || plain.Pack != NarrowI32 || m.ArrayType(I32, 1).Data != plain {
		t.Fatal("data_i32 and arr_i32_1 must stay apart from the packed types")
	}
	if u := m.DataTypePacked(I32, NarrowU16); u.Name != "data_u16" || u == d {
		t.Fatalf("u16 data is $%s", u.Name)
	}
	if err := Verify(m); err != nil {
		t.Fatalf("packed data of i32 rejected: %v", err)
	}
	text := Print(m)
	for _, want := range []string{
		"type $data_i32 = data i32\n",
		"type $data_s8 = data i32 packed s8\n",
		"type $arr_s8_1 = array $data_s8 rank 1\n",
		"type $data_u16 = data i32 packed u16\n",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("Print lacks %q:\n%s", want, text)
		}
	}
	for _, c := range []struct {
		name string
		mut  func(m *Module)
	}{
		{"i64 data", func(m *Module) { m.DataTypePacked(I64, NarrowS8) }},
		{"struct", func(m *Module) { m.StructType("T_Q", []Field{{Name: "x", Type: I32}}).Pack = NarrowU8 }},
		{"unknown kind", func(m *Module) { m.DataTypePacked(I32, NarrowKind(9)) }},
	} {
		bad := newFixture().m
		c.mut(bad)
		if err := Verify(bad); err == nil || !strings.Contains(err.Error(), "packed storage") {
			t.Errorf("%s: got %v, want a packed storage error", c.name, err)
		}
	}
}
