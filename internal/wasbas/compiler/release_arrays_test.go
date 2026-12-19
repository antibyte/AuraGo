package compiler

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
)

func TestReleaseArrayInputs(t *testing.T) {
	const src = `Dim a(82), b(82), c(82) As %s
Dim i, r As Integer
For r = 2 To 23
 For i = 1 To 82
  a(i) = %s
 Next
Next
Print a(1), a(82), i, r
`
	off := false
	for _, tc := range []struct {
		name, typ, expr string
		vector          bool
	}{
		{"two coefficients", "Single", "a(i) * b(i) + c(i)", true},
		{"left subtraction", "Integer", "b(i) - (c(i) - a(i))", true},
		{"invariant expression", "Double", "a(i) + b(i) * c(i)", true},
		{"square", "Single", "a(i) * a(i) - b(i)", true},
		{"outer coefficient", "Integer", "a(i) + b(i) * r", false},
		{"inner coefficient", "Integer", "a(i) + b(i) * i", false},
		{"neighbor", "Integer", "a(i) + b(i - 1)", false},
		{"feedback", "Double", "a(i) + a(i - 1) * b(i)", false},
		{"two branches", "Integer", "a(i) * b(i) - a(i) * c(i)", false},
		{"wide", "Long", "a(i) + b(i)", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			program := fmt.Sprintf(src, tc.typ, tc.expr)
			if got := vectorLocals(kernelModule(t, program, Options{})); got != tc.vector {
				t.Fatalf("SIMD = %v, want %v", got, tc.vector)
			}
			if vectorLocals(kernelModule(t, program, Options{SIMD: &off})) ||
				vectorLocals(kernelModule(t, program, Options{ArrayLoops: &off})) {
				t.Fatal("SIMD emitted with the optimization disabled")
			}
		})
	}
}

func TestReleaseDynamicArrayLimit(t *testing.T) {
	const src = `Sub Transform(n As Integer)
 Dim a(n), b(n) As Double
 Dim i, r As Integer
 For i = 0 To n
  b(i) = i
 Next
 For r = 1 To 13
  For i = 1 To n
   a(i) = b(i) - a(i)
  Next
 Next
 Print i, r
End Sub
Transform 0
Transform 65
`
	for _, tc := range []struct {
		name, program string
		vector        bool
	}{
		{"same limit", src, true},
		{"mismatched allocation", strings.Replace(src, "b(n)", "b(n - 1)", 1), false},
		{"mismatched bound", strings.Replace(src, "1 To n", "1 To n + 1", 1), false},
		{"catchable", strings.Replace(src, "Transform 0", "Try\n Transform 0\nCatch e As RuntimeError\n Print e.Number\nEnd Try", 1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := vectorLocals(kernelModule(t, tc.program, Options{})); got != tc.vector {
				t.Fatalf("SIMD = %v, want %v", got, tc.vector)
			}
		})
	}
}

func TestReleaseIntegerStorage(t *testing.T) {
	const src = `Dim a(2047) As Integer
Dim i As Integer
For i = 0 To 2047
 a(i) = %s
Next
%s
Print a(100)
`
	check := func(t *testing.T, program string, profile ir.Profile, o Options, want ir.NarrowKind) {
		t.Helper()
		p := project.Single("packed.bas", program)
		res := IRWith(context.Background(), p, ir.L1, profile, o)
		if res.Module == nil {
			t.Fatalf("no IR: %v", res.Diagnostics)
		}
		for _, b := range res.Module.Entry.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpDataNew && v.Heap.Kind == ir.HData && v.Heap.Elem.Kind == ir.KI32 {
					if v.Heap.Pack != want {
						t.Fatalf("storage %d, want %d\n%s", v.Heap.Pack, want, ir.Print(res.Module))
					}
					return
				}
			}
		}
		t.Fatal("no Integer backing store")
	}
	for _, tc := range []struct {
		expr, extra string
		want        ir.NarrowKind
	}{
		{"255", "", ir.NarrowU8},
		{"i Mod 256", "", ir.NarrowU8},
		{"-128", "a(1) = 127", ir.NarrowS8},
		{"65535", "", ir.NarrowU16},
		{"-32768", "a(20) = 32767", ir.NarrowS16},
		{"256", "a(3) = -1", ir.NarrowS16},
		{"1", "a(3) = 65536", ir.NarrowI32},
		{"1", "a(3) = -32769", ir.NarrowI32},
		{"1", "a(3) = a(1) + 1", ir.NarrowI32},
	} {
		t.Run(tc.expr+tc.extra, func(t *testing.T) {
			program := fmt.Sprintf(src, tc.expr, tc.extra)
			check(t, program, ir.ProfileRelease, Options{}, tc.want)
			kernelModule(t, program, Options{})
		})
	}
	off := false
	set := opt.ForProfile(ir.ProfileRelease)
	program := fmt.Sprintf(src, "1", "")
	check(t, program, ir.ProfileIDERun, Options{}, ir.NarrowI32)
	check(t, program, ir.ProfileRelease, Options{Passes: &set, Packed: &off}, ir.NarrowI32)
	if !set.PackArrays {
		t.Fatal("packing toggle mutated the caller's pass set")
	}
	set.Range = false
	check(t, program, ir.ProfileRelease, Options{Passes: &set}, ir.NarrowI32)
	set = opt.ForProfile(ir.ProfileRelease)
	set.Promote = false // The backing store escapes through its header.
	check(t, program, ir.ProfileRelease, Options{Passes: &set}, ir.NarrowI32)
}
