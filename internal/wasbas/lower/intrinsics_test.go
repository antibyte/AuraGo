package lower

import (
	"context"
	"strconv"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// TestHashStrIsFNV1aOverUTF16Units runs $hash_str in the interpreter and compares it with
// FNV-1a over the UTF-16 units computed in Go (Part 0 §7.3). "\xc3\xa9" is an e with an acute
// accent; the last word holds a character outside the BMP, a surrogate pair in UTF-16.
func TestHashStrIsFNV1aOverUTF16Units(t *testing.T) {
	words := []string{"", "a", "ab", "Map key", "caf\xc3\xa9", "x\xf0\x9f\x98\x80y"}
	l := &lowerer{m: ir.NewModule("hash.bas"), gen: map[string]*ir.Func{}}
	l.str = l.m.StrType()
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
	fs := newFnState(l, nil, main)
	fs.sealed[main.Entry()] = true
	fs.b = main.Entry()
	want := ""
	for _, w := range words {
		h := fs.genCall(l.hashStrFunc(), fs.strConst(w))
		fs.host("wb.print_str", fs.toStr(h, types.TInteger))
		fs.host("wb.print_str", fs.strConst(" "))
		want += strconv.Itoa(int(fnv1aUTF16(w))) + " "
	}
	fs.cur().SetReturn()
	if err := ir.Verify(l.m); err != nil {
		t.Fatal(err)
	}
	r := interp.Run(context.Background(), l.m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != want {
		t.Fatalf("stop %s, internal %q\n got %q\nwant %q", r.Stop, r.Internal, r.Stdout, want)
	}
}

func fnv1aUTF16(s string) int32 {
	h := uint32(2166136261)
	for _, u := range utf16.Encode([]rune(s)) {
		h ^= uint32(u)
		h *= 16777619
	}
	return int32(h)
}

// TestPreludeIntrinsicsLowering checks that Contains on a TYPE without Operator = and a String
// key generate $eq_<T> and $hash_str, and that __Raise inside a prelude instance reports its
// error at the raising statement of the prelude file (clone statement ids).
func TestPreludeIntrinsicsLowering(t *testing.T) {
	m := compile(t, lines(
		"Type Spot",
		"    X As Integer",
		"End Type",
		"Dim spots As New List(Of Spot)",
		"Dim sp As Spot",
		"spots.Add(sp)",
		"Dim ages As New Map(Of String, Integer)",
		"ages(\"a\") = 1",
		"Print spots.Contains(sp) & \" \" & ages(\"a\")",
		"Dim q As New Queue(Of Integer)",
		"Print q.Dequeue()",
	))
	for _, name := range []string{"$eq_Spot", "$hash_str"} {
		f := m.FuncByName(name)
		if f == nil || f.Kind != ir.FuncGen || len(f.Results) != 1 || f.Results[0].Kind != ir.KI32 {
			t.Errorf("%s is missing or not a FuncGen with one i32 result", name)
		}
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopError || r.Error == nil || r.Error.Number != 5 || r.Stdout != "True 1\n" {
		t.Fatalf("stop %s, error %+v, internal %q, stdout %q", r.Stop, r.Error, r.Internal, r.Stdout)
	}
	s := r.Error.Stmt
	if s < 0 || s >= len(m.Stmts) {
		t.Fatalf("error 5 at statement %d of %d", s, len(m.Stmts))
	}
	if f := m.Stmts[s].File; f < 0 || f >= len(m.Files) || m.Files[f] != "@prelude/collections.bas" {
		t.Fatalf("error 5 at statement %d in file %d, want @prelude/collections.bas (files %v)", s, f, m.Files)
	}
}
