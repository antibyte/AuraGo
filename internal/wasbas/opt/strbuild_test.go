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
	if f == nil || strBuildCalls(f, "$rt_sb_add") != 0 || strBuildCalls(f, "$rt_sb_add_unit") != 1 || strBuildCalls(f, "$rt_sb_add_chr") != 1 ||
		strBuildCalls(f, "$rt_str_concat")+strBuildCalls(f, "$rt_str_chr") != 0 {
		t.Fatalf("Build must append the code unit and suffix directly:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "A.B.C.D.\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

func TestStrBuildConditionalAndInvariant(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		appends    int
	}{
		{"invariant", "s = s + part", 1},
		{"filtered", "If i Mod 2 = 0 Then s = s + part", 1},
		{"separator", "s = s + part\nIf i < n Then s = s + \",\"", 2},
		{"read prefix", "s = s + part\nIf Len(s) < 4 Then s = s + part", 0},
		{"overwrite", "s = s + part\nIf i = 3 Then s = part", 0},
		{"read accumulator", "If i Mod 2 = 0 Then s = s + s", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			src := `Function Build(part As String, n As Integer) As String
Dim i As Integer, s As String = "."
For i = 1 To n
` + tc.body + `
Next
Return s
End Function
Print Build("AB", 0)
Print Build("X", 7)
Print Build("YZ", 20)
`
			var reference string
			for _, enabled := range []bool{false, true} {
				o := ForProfile(ir.ProfileRelease)
				o.Inline, o.StrBuild = false, enabled
				m := lowerSrc(t, src)
				if err := Run(m, o); err != nil {
					t.Fatal(err)
				}
				r := interp.Run(context.Background(), m, interp.Options{})
				if r.Stop != interp.StopDone {
					t.Fatalf("run: %s %s", r.Stop, r.Internal)
				}
				if !enabled {
					reference = r.Stdout
				} else if r.Stdout != reference {
					t.Fatalf("got %q, want %q", r.Stdout, reference)
				}
				want := 0
				if enabled {
					want = tc.appends
				}
				if got := strBuildCalls(m.FuncByName("Build"), "$rt_sb_add") + strBuildCalls(m.FuncByName("Build"), "$rt_sb_add_unit"); got != want {
					t.Fatalf("strbuild=%t: got %d appends, want %d", enabled, got, want)
				}
			}
		})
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
// through $rt_sb_add_slice and reads Asc(Mid$(s, k, 1)) through $rt_str_code_at (then inlined
// during late Release inlining), so no function calls $rt_str_mid3 or $rt_str_asc any more.
func TestStrBuildSlice(t *testing.T) {
	src, err := os.ReadFile(filepath.Join("..", "testdata", "bench", "strings.bas"))
	if err != nil {
		t.Fatal(err)
	}
	text := strings.ReplaceAll(string(src), "\r\n", "\n")
	mNoInl := lowerSrc(t, text)
	oNoInl := ForProfile(ir.ProfileRelease)
	oNoInl.Inline = false
	if err := Run(mNoInl, oNoInl); err != nil {
		t.Fatal(err)
	}
	codeAtNoInl := 0
	for _, f := range mNoInl.Funcs {
		if f.Kind == ir.FuncUser || f.Kind == ir.FuncMain {
			codeAtNoInl += strBuildCalls(f, "$rt_str_code_at")
		}
	}
	if codeAtNoInl == 0 {
		t.Fatalf("expected $rt_str_code_at without inlining:\n%s", ir.Print(mNoInl))
	}
	m := lowerSrc(t, text)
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
	if calls["$rt_sb_add_slice"] == 0 || calls["$rt_str_mid3"] != 0 || calls["$rt_str_asc"] != 0 {
		t.Fatalf("calls %v: want $rt_sb_add_slice and no $rt_str_mid3 or $rt_str_asc:\n%s", calls, ir.Print(m))
	}
	small := strings.ReplaceAll(strings.ReplaceAll(text, "5000", "50"), "To 20", "To 2")
	smNoInl := lowerSrc(t, small)
	if err := Run(smNoInl, oNoInl); err != nil {
		t.Fatal(err)
	}
	smOpt := lowerSrc(t, small)
	if err := Run(smOpt, ForProfile(ir.ProfileRelease)); err != nil {
		t.Fatal(err)
	}
	rRef := interp.Run(context.Background(), smNoInl, interp.Options{})
	rOpt := interp.Run(context.Background(), smOpt, interp.Options{})
	if rRef.Stop != interp.StopDone || rOpt.Stop != interp.StopDone || rRef.Stdout != rOpt.Stdout {
		t.Fatalf("output mismatch: ref=%q(%s) opt=%q(%s)", rRef.Stdout, rRef.Stop, rOpt.Stdout, rOpt.Stop)
	}
}

// strCharSrc compares Mid$(s, i, 1) through one variable, with a constant, with "" and with
// another Mid$; keep also stores the value, so its Mid$ stays a string.
const strCharSrc = "Function Pick(s As String, i As Integer) As Integer\n  Dim c As String = Mid$(s, i, 1)\n  If c = \"a\" Then\n    Pick = 1\n  ElseIf c < \"a\" Then\n    Pick = 2\n  ElseIf c = \"\" Then\n    Pick = 3\n  Else\n    Pick = 4\n  End If\nEnd Function\nFunction Keep(s As String, i As Integer) As String\n  Dim c As String = Mid$(s, i, 1)\n  If c = \"a\" Then Keep = \"A\"\n  Keep = Keep + c\nEnd Function\nPrint Pick(\"ab!\", 1); Pick(\"ab!\", 2); Pick(\"ab!\", 3); Pick(\"ab!\", 4); Keep(\"ab\", 1); Keep(\"ab\", 9)\n"

// TestStrChar: Pick has no string left (one $rt_str_code_or and no $rt_str_mid3, eq or cmp), Keep
// still calls $rt_str_mid3 because its value is stored, the program prints what it printed with
// the pass off, and a catchable program is left alone.
func TestStrChar(t *testing.T) {
	run := func(o Options) (*ir.Module, string) {
		o.Inline = false // keep Pick and Keep as functions
		m := lowerSrc(t, strCharSrc)
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		r := interp.Run(context.Background(), m, interp.Options{})
		if r.Stop != interp.StopDone {
			t.Fatalf("run: %s %s", r.Stop, r.Internal)
		}
		return m, r.Stdout
	}
	on := DefaultOptions()
	off := on
	off.StrChar = false
	m, got := run(on)
	_, want := run(off)
	if got != want || got == "" {
		t.Fatalf("output %q, want %q", got, want)
	}
	pick, keep := m.FuncByName("Pick"), m.FuncByName("Keep")
	if strBuildCalls(pick, "$rt_str_code_or") != 1 || strBuildCalls(pick, "$rt_str_mid3")+strBuildCalls(pick, "$rt_str_eq")+strBuildCalls(pick, "$rt_str_cmp") != 0 {
		t.Errorf("Pick must use one code_or and no string call:\n%s", ir.PrintFunc(m, pick))
	}
	if strBuildCalls(keep, "$rt_str_code_or") != 0 || strBuildCalls(keep, "$rt_str_mid3") == 0 {
		t.Errorf("Keep must keep its Mid$:\n%s", ir.PrintFunc(m, keep))
	}
	mc := lowerSrc(t, "Sub F(s As String)\n  Try\n    If Mid$(s, 1, 1) = \"a\" Then Print 1\n  Catch e As Exception\n    Print 2\n  End Try\nEnd Sub\nF \"a\"\n")
	o := on
	o.Inline = false
	if err := Run(mc, o); err != nil {
		t.Fatal(err)
	}
	if strBuildCalls(mc.FuncByName("F"), "$rt_str_code_or") != 0 {
		t.Errorf("a catchable program must keep Mid$:\n%s", ir.PrintFunc(mc, mc.FuncByName("F")))
	}
}
