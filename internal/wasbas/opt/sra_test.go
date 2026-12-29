package opt

import (
	"context"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

const sraWalkSrc = `Type Pt
  X As Integer
  Y As Integer
  Tag As String
End Type
Function Walk(n As Integer) As Integer
  Dim p As Pt
  Dim i As Integer
  p.Tag = "ab"
  For i = 1 To n
    p.X = p.X + i
    p.Y = p.Y + p.X
  Next
  If p.Tag = "ab" Then p.Y = p.Y + 2
  Return p.Y
End Function
Print Walk(4)
`

// sraTypeOps counts the struct.new, struct.get and struct.set values of f on TYPE heaps.
func sraTypeOps(f *ir.Func) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpStructNew, ir.OpStructGet, ir.OpStructSet:
				if v.Heap != nil && v.Heap.Kind == ir.HStruct && strings.HasPrefix(v.Heap.Name, "T_") {
					n++
				}
			}
		}
	}
	return n
}

// TestSRALocalWeb: with inline and sra, the local TYPE value of Walk leaves no struct.new,
// struct.get or struct.set behind; without sra they stay. Both programs print the same
// (P5 Part 0 §17.9 G1).
func TestSRALocalWeb(t *testing.T) {
	for _, on := range []bool{false, true} {
		m := lowerSrc(t, sraWalkSrc)
		o := BaseOptions()
		o.Inline, o.SRA = true, on
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Walk")
		if f == nil {
			t.Fatalf("no Walk:\n%s", ir.Print(m))
		}
		if n := sraTypeOps(f); (n == 0) != on {
			t.Fatalf("sra %v: %d TYPE struct ops in Walk:\n%s", on, n, ir.PrintFunc(m, f))
		}
		r := interp.Run(context.Background(), m, interp.Options{})
		if r.Stop != interp.StopDone || r.Stdout != " 22\n" {
			t.Fatalf("sra %v: run: %s %q %+v %s", on, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
}

// TestSRAEscapes: an object passed to a call (and used as the fill value of data.new), one
// stored in a global and one stored with data.set all escape, so sra reports no change and
// leaves the function exactly as it was.
func TestSRAEscapes(t *testing.T) {
	m := newMod()
	h := m.StructType("T_P", []ir.Field{{Name: "n", Type: ir.I32}})
	ref := ir.Ref(h)
	g := m.AddGlobal("keep", ref)
	dh := m.DataType(ref)
	sink := m.NewFunc("Sink", ir.FuncUser, []ir.Type{ref}, nil)
	sink.Entry().SetReturn()
	f := m.NewFunc("F", ir.FuncUser, nil, []ir.Type{ir.I32})
	b := f.Entry()
	obj := func(n int64) *ir.Value {
		v := b.NewValue(ir.OpStructNew, ref, ci(b, ir.I32, n))
		v.Heap = h
		return v
	}
	o1, o2, o3 := obj(1), obj(2), obj(3)
	b.NewValue(ir.OpCall, ir.Void, o1).Func = sink
	b.NewValue(ir.OpGlobalSet, ir.Void, o2).Global = g
	arr := b.NewValue(ir.OpDataNew, ir.Ref(dh), ci(b, ir.I32, 1), o1)
	arr.Heap = dh
	b.NewValue(ir.OpDataSet, ir.Void, arr, ci(b, ir.I32, 0), o3).Heap = dh
	sum := ci(b, ir.I32, 0)
	for _, o := range []*ir.Value{o1, o2, o3} {
		get := b.NewValue(ir.OpStructGet, ir.I32, o)
		get.Heap = h
		sum = b.NewValue(ir.OpAdd, ir.I32, sum, get)
	}
	b.SetReturn(sum)
	verify(t, m)
	before := ir.PrintFunc(m, f)
	if sra(&passCtx{ctx: context.Background(), m: m}, f) {
		t.Fatalf("sra must leave escaping objects alone:\n%s", ir.PrintFunc(m, f))
	}
	if after := ir.PrintFunc(m, f); after != before {
		t.Fatalf("sra changed the function:\n%s\nwant:\n%s", after, before)
	}
}

// TestSRADiamond: two struct.new values that meet in one block param become one param per
// field (n, then s) of the join block, and $main prints the same before and after.
func TestSRADiamond(t *testing.T) {
	m := newMod()
	str := ir.Ref(m.StrType())
	h := m.StructType("T_Q", []ir.Field{{Name: "n", Type: ir.I32}, {Name: "s", Type: str}})
	text := func(b *ir.Block, s string) *ir.Value {
		v := b.NewValue(ir.OpConstStr, str)
		v.AuxInt = int64(m.AddString(utf16.Encode([]rune(s))))
		return v
	}
	f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	entry := f.Entry()
	left, right, join := f.NewBlock(), f.NewBlock(), f.NewBlock()
	entry.SetIf(entry.Params[0], ir.Edge{To: left}, ir.Edge{To: right})
	side := func(b *ir.Block, n int64, s string) {
		o := b.NewValue(ir.OpStructNew, ir.Ref(h), ci(b, ir.I32, n), text(b, s))
		o.Heap = h
		b.SetJump(join, o)
	}
	side(left, 10, "a")
	side(right, 20, "bc")
	p := join.AddParam(ir.Ref(h))
	n := join.NewValue(ir.OpStructGet, ir.I32, p)
	n.Heap = h
	s := join.NewValue(ir.OpStructGet, str, p)
	s.Heap, s.AuxInt = h, 1
	size := join.NewValue(ir.OpDataLen, ir.I32, s)
	size.Heap = m.StrType()
	join.SetReturn(join.NewValue(ir.OpAdd, ir.I32, n, size))
	mb := m.Entry.Entry()
	pr := host.Use(m, "wb.print_str")
	show := func(v *ir.Value) {
		c := mb.NewValue(ir.OpCallHost, ir.Void, v)
		c.AuxInt, c.Sym = int64(pr.Index), pr.FullName()
	}
	toStr := rtlib.Require(m, "rt_str_i32")
	for _, c := range []int64{1, 0} {
		call := mb.NewValue(ir.OpCall, ir.I32, ci(mb, ir.I32, c))
		call.Func = f
		sv := mb.NewValue(ir.OpCall, str, call)
		sv.Func = toStr
		show(sv)
		show(text(mb, ";"))
	}
	mb.SetReturn()
	verify(t, m)
	run := func(when string) {
		t.Helper()
		r := interp.Run(context.Background(), m, interp.Options{})
		if r.Stop != interp.StopDone || r.Stdout != "11;22;" {
			t.Fatalf("%s sra: %s %q %+v %s", when, r.Stop, r.Stdout, r.Error, r.Internal)
		}
	}
	run("before")
	if !sra(&passCtx{ctx: context.Background(), m: m}, f) {
		t.Fatalf("sra must replace the diamond:\n%s", ir.PrintFunc(m, f))
	}
	verify(t, m)
	if sraTypeOps(f) != 0 || len(join.Params) != 2 || !join.Params[0].Type.Equal(ir.I32) || !join.Params[1].Type.Equal(str) {
		t.Fatalf("the fields must become the params of the join:\n%s", ir.PrintFunc(m, f))
	}
	run("after")
}

func TestSRAArrayHeader(t *testing.T) {
	const src = `Sub Touch(a() As Integer)
  a(0) = 7
End Sub
Function LocalOnly() As Integer
  Dim a(15) As Integer
  Dim i As Integer, s As Integer
  For i = 0 To 15
    a(i) = i
    s += a(i)
  Next
  Return s
End Function
Function Escapes() As Integer
  Dim a(15) As Integer
  Touch a
  Return a(0)
End Function
Print LocalOnly(); Escapes()
`
	countArrHdr := func(f *ir.Func) int {
		n := 0
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if (v.Op == ir.OpStructNew || v.Op == ir.OpStructGet || v.Op == ir.OpStructSet) && v.Heap != nil && v.Heap.Kind == ir.HArray {
					n++
				}
			}
		}
		return n
	}
	mRef := lowerSrc(t, src)
	want := interp.Run(context.Background(), mRef, interp.Options{})
	m := lowerSrc(t, src)
	o := BaseOptions()
	o.SRA = true
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	if n := countArrHdr(m.FuncByName("LocalOnly")); n != 0 {
		t.Fatalf("LocalOnly kept %d HArray header ops:\n%s", n, ir.PrintFunc(m, m.FuncByName("LocalOnly")))
	}
	if n := countArrHdr(m.FuncByName("Escapes")); n == 0 {
		t.Fatalf("Escapes lost its HArray header:\n%s", ir.PrintFunc(m, m.FuncByName("Escapes")))
	}
	got := interp.Run(context.Background(), m, interp.Options{})
	if got.Stop != interp.StopDone || got.Stdout != want.Stdout {
		t.Fatalf("got %q, want %q", got.Stdout, want.Stdout)
	}
}
