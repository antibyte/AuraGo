package opt

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

const strBuildSrc = `Function Build(n As Integer) As String
  Dim s As String = ""
  Dim i As Integer
  For i = 1 To n
    s = s + Chr$(64 + i) + "."
  Next
  Return s
End Function
Print Build(4)
`

// strBuildCalls counts the calls of f to the function named name.
func strBuildCalls(f *ir.Func, name string) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall && v.Func.Name == name {
				n++
			}
		}
	}
	return n
}

// TestStrBuildLoop: after the full pass set the loop appends through $rt_sb_add and calls no
// $rt_str_concat (P5 Part 0 §11 D3).
func TestStrBuildLoop(t *testing.T) {
	m := lowerSrc(t, strBuildSrc)
	o := DefaultOptions()
	o.Inline = false // the inlined Build would be pruned
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	f := m.FuncByName("Build")
	if f == nil || strBuildCalls(f, "$rt_sb_add") == 0 || strBuildCalls(f, "$rt_str_concat") != 0 {
		t.Fatalf("Build must append through $rt_sb_add and call no $rt_str_concat:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "A.B.C.D.\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

// TestStrBuildRuntime builds "abc" with rt_sb_new, rt_sb_add and rt_sb_str in the interpreter.
func TestStrBuildRuntime(t *testing.T) {
	m := ir.NewModule("t")
	b := m.NewFunc("$main", ir.FuncMain, nil, nil).Entry()
	str := func(s string) *ir.Value {
		v := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
		v.AuxInt = int64(m.AddString(utf16.Encode([]rune(s))))
		return v
	}
	call := func(name string, ty ir.Type, args ...*ir.Value) *ir.Value {
		v := b.NewValue(ir.OpCall, ty, args...)
		v.Func = rtlib.Require(m, name)
		return v
	}
	sb := call("rt_sb_new", ir.Ref(rtlib.SBType(m)), str("a"))
	call("rt_sb_add", ir.Void, sb, str("b"))
	call("rt_sb_add", ir.Void, sb, str("c"))
	out := call("rt_sb_str", ir.Ref(m.StrType()), sb)
	h := host.Use(m, "wb.print_str")
	p := b.NewValue(ir.OpCallHost, ir.Void, out)
	p.AuxInt, p.Sym = int64(h.Index), h.FullName()
	b.SetReturn()
	verify(t, m)
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "abc" {
		t.Fatalf("run: %s %q %+v %s", r.Stop, r.Stdout, r.Error, r.Internal)
	}
}

// TestStrBuildSlice: after the Release pass set the strings bench kernel appends its Mid$ slices
// through $rt_sb_add_slice and reads Asc(Mid$(s, k, 1)) through $rt_str_code_at, so no function
// of the program calls $rt_str_mid3 or $rt_str_asc any more (P5b Part 0 section 17.9 K1).
func TestStrBuildSlice(t *testing.T) {
	src, err := os.ReadFile(filepath.Join("..", "testdata", "bench", "strings.bas"))
	if err != nil {
		t.Fatal(err)
	}
	m := lowerSrc(t, strings.ReplaceAll(string(src), "\r\n", "\n"))
	if err := Run(m, ForProfile(ir.ProfileRelease)); err != nil {
		t.Fatal(err)
	}
	calls := map[string]int{}
	for _, f := range m.Funcs {
		if f.Kind != ir.FuncUser && f.Kind != ir.FuncMain {
			continue
		}
		for _, name := range []string{"$rt_sb_add_slice", "$rt_str_code_at", "$rt_str_mid3", "$rt_str_asc"} {
			calls[name] += strBuildCalls(f, name)
		}
	}
	if calls["$rt_sb_add_slice"] == 0 || calls["$rt_str_code_at"] == 0 || calls["$rt_str_mid3"] != 0 || calls["$rt_str_asc"] != 0 {
		t.Fatalf("calls %v: want $rt_sb_add_slice and $rt_str_code_at, and no $rt_str_mid3 or $rt_str_asc:\n%s", calls, ir.Print(m))
	}
}
