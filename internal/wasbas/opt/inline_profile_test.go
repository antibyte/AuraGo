package opt

import (
	"context"
	"fmt"
	"math"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func profileModule(t *testing.T, src string, o Options) *ir.Module {
	t.Helper()
	m := lowerSrc(t, src)
	want := interp.Run(context.Background(), m, interp.Options{})
	m = lowerSrc(t, src)
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	if err := ir.Verify(m); err != nil {
		t.Fatal(err)
	}
	got := interp.Run(context.Background(), m, interp.Options{})
	if got.Stop != want.Stop || got.Stdout != want.Stdout || got.ExitCode != want.ExitCode ||
		(got.Error == nil) != (want.Error == nil) || got.Error != nil && (got.Error.Number != want.Error.Number || got.Error.Stmt != want.Error.Stmt) {
		t.Fatalf("profile changed result: %s %q %+v vs %s %q %+v", got.Stop, got.Stdout, got.Error, want.Stop, want.Stdout, want.Error)
	}
	return m
}

func TestProfileSpecializesAllSites(t *testing.T) {
	const src = `Function EmitValue(x As %s, mode As Integer) As Integer
 If mode = 1 Then Return CInt(x)
 Return CInt(x) - 5
End Function
Dim i As Integer
For i = 0 To 39
 Print EmitValue(%s, 1)
 Print EmitValue(%s, %d)
Next
`
	for _, tc := range []struct {
		name, typ, arg, other string
		mode                  int
		want                  ir.Kind
	}{
		{"single", "Single", "CSng(i)", "CSng(i + 9)", 1, ir.KI32},
		{"double", "Double", "CDbl(i)", "CDbl(i + 123456789)", 1, ir.KI32},
		{"different mode", "Single", "CSng(i)", "CSng(i + 9)", 2, ir.KI32},
		{"fraction", "Single", "CSng(i)", "CSng(3.75)", 1, ir.KF32},
		{"precision", "Single", "CSng(i)", "CSng(i + 16777217)", 1, ir.KF32},
		{"overflow", "Single", "CSng(i)", "CSng(i + 2147483607)", 1, ir.KF32},
	} {
		t.Run(tc.name, func(t *testing.T) {
			program := fmt.Sprintf(src, tc.typ, tc.arg, tc.other, tc.mode)
			o := ForProfile(ir.ProfileRelease)
			// Leave calls for the post-fixpoint specialization.
			o.InlineBudget, o.InlineSingle = 1, 0
			o.Profile = &CallProfile{Hot: map[string]bool{"EmitValue": true}}
			m := profileModule(t, program, o)
			f := m.FuncByName("EmitValue")
			n := 1
			if tc.mode != 1 {
				n++
			}
			if f == nil || len(f.Params) != n || f.Params[0].Kind != tc.want {
				t.Fatalf("expected %d parameters starting with %v\n%s", n, tc.want, ir.Print(m))
			}
			// A shared helper can shed an exact round trip without a profile.
			// If any call prevents it, leave even the common mode intact.
			plain := ForProfile(ir.ProfileRelease)
			plain.InlineBudget = 1
			plainCount := n
			if tc.want != ir.KI32 {
				plainCount = 2
			}
			shared := profileModule(t, program, plain).FuncByName("EmitValue")
			if shared == nil || len(shared.Params) != plainCount || shared.Params[0].Kind != tc.want {
				t.Fatalf("ordinary release: expected %d parameters starting with %v", plainCount, tc.want)
			}
			if tc.name == "single" {
				plain.Range = false
				if f := profileModule(t, program, plain).FuncByName("EmitValue"); len(f.Params) != 2 || f.Params[0].Kind != ir.KF32 {
					t.Fatal("ordinary release specialized without range proofs")
				}
				o.Range = false
				if f := profileModule(t, program, o).FuncByName("EmitValue"); f.Params[0].Kind != ir.KF32 {
					t.Fatal("specialized Single with range disabled")
				}
				o.Range = true
				for _, toggle := range []string{"cold", "disabled", "ide"} {
					unprofiled := o
					switch toggle {
					case "cold":
						unprofiled.Profile = &CallProfile{Hot: map[string]bool{"Other": true}}
					case "disabled":
						unprofiled.Inline = false
					case "ide":
						unprofiled.Specialize = false
					}
					if f := profileModule(t, program, unprofiled).FuncByName("EmitValue"); len(f.Params) != 2 || f.Params[0].Kind != ir.KF32 {
						t.Fatalf("%s changed signature", toggle)
					}
				}
			}
		})
	}
}

func TestSharedIntegerArgumentsAcrossCallers(t *testing.T) {
	const src = `Function Pixel(x As Single, y As Single, mode As Integer) As Integer
 If mode = 1 Then Return CInt(x) + CInt(y)
 Return CInt(x) - CInt(y)
End Function
Function Row(n As Integer) As Integer
 Return Pixel(CSng(n And 255), CSng(n And 127), 1)
End Function
Dim i As Integer
For i = 0 To 39
 Print Row(i)
 Print Pixel(CSng(i), CSng(i + 1), 1)
Next
`
	o := ForProfile(ir.ProfileRelease)
	o.InlineBudget, o.InlineSingle = 1, 1
	for _, tc := range []struct {
		name, arg string
		want      ir.Kind
	}{
		{"both exact", "n And 255", ir.KI32},
		{"unbounded caller", "n", ir.KF32},
		{"lossy caller", "n + 16777217", ir.KF32},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := profileModule(t, strings.Replace(src, "n And 255", tc.arg, 1), o)
			f := m.FuncByName("Pixel")
			if f == nil || len(f.Params) != 2 || f.Params[0].Kind != tc.want || f.Params[1].Kind != ir.KI32 {
				t.Fatalf("incorrect cross-caller specialization\n%s", ir.Print(m))
			}
		})
	}
}

func TestProfileConstantBits(t *testing.T) {
	makeCall := func(n float64) *ir.Value { return &ir.Value{Args: []*ir.Value{{Op: ir.OpConstF64, AuxF: n}}} }
	a, b := makeCall(0), makeCall(math.Copysign(0, -1))
	if sameArgument([]*ir.Value{a, b}, 0, a.Args[0]) {
		t.Fatal("opposite zero signs must stay distinct")
	}
}

func TestProfileLateInlining(t *testing.T) {
	src := "Function Mix(n As Integer, mode As Integer) As Integer\n" + strings.Repeat(" n = n + 0\n", 45) + " If mode = 1 Then Return n + 2\n Return n * 3\nEnd Function\nDim i As Integer\nFor i = 0 To 39\n Print Mix(i, 1), Mix(i, 2)\nNext\n"
	o := ForProfile(ir.ProfileRelease)
	if profileModule(t, src, o).FuncByName("Mix") == nil {
		t.Fatal("unprofiled call should survive")
	}
	o.Profile = &CallProfile{Hot: map[string]bool{"Mix": true}}
	if profileModule(t, src, o).FuncByName("Mix") != nil {
		t.Fatal("simplified hot calls should inline")
	}
}

func TestProfileRecursionAndExceptions(t *testing.T) {
	o := ForProfile(ir.ProfileRelease)
	o.Profile = &CallProfile{Hot: map[string]bool{"Fact": true, "Sq": true}}
	m := profileModule(t, inlineLoopSrc, o)
	if f := m.FuncByName("Fact"); f == nil || len(f.Params) != 1 {
		t.Fatal("recursive parameter specialized")
	}
	if m := profileModule(t, inlineTrySrc, o); inlineCallsTo(m.Entry, "Sq") == 0 {
		t.Fatal("exception boundary crossed")
	}
}

func TestProfileMixedFloatUse(t *testing.T) {
	const src = `Function Observe(x As Single) As Integer
 If x > 10 Then Return CInt(x)
 Return CInt(x * 2)
End Function
Dim i As Integer
For i = 1 To 40
 Print Observe(CSng(i))
 Print Observe(CSng(i + 1))
Next
`
	o := ForProfile(ir.ProfileRelease)
	o.InlineBudget = 1
	for _, profile := range []*CallProfile{nil, {Hot: map[string]bool{"Observe": true}}} {
		o.Profile = profile
		f := profileModule(t, src, o).FuncByName("Observe")
		if f == nil || len(f.Params) != 1 || f.Params[0].Kind != ir.KF32 {
			t.Fatal("a parameter used in floating-point arithmetic must stay Single")
		}
	}
}

func TestProfileLateGrowthCap(t *testing.T) {
	const src = `Function Scale(x As Integer) As Integer
 Return x * 3
End Function
Dim i As Integer
For i = 1 To 40
 Print Scale(i)
Next
`
	o := ForProfile(ir.ProfileRelease)
	o.Inline = false
	m := profileModule(t, src, o)
	f := m.Entry
	o.Inline = true
	o.Profile = &CallProfile{Hot: map[string]bool{"Scale": true}}
	pc := &passCtx{ctx: context.Background(), m: m, o: o, inlineGrowth: map[*ir.Func]int{f: inlineGrowthCap - 1}}
	specializeHotCalls(pc)
	if inlineCallsTo(f, "Scale") == 0 || pc.inlineGrowth[f] != inlineGrowthCap-1 {
		t.Fatal("late pass did not charge growth from the first round")
	}
	pc.inlineGrowth[f] = 0
	if !specializeHotCalls(pc) || inlineCallsTo(f, "Scale") != 0 || pc.inlineGrowth[f] == 0 {
		t.Fatal("expected a hot call to fit in the unspent budget")
	}
	if err := ir.Verify(m); err != nil {
		t.Fatal(err)
	}
}
