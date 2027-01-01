package codegen

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func TestAdjacentArrayLoops(t *testing.T) {
	const src = `Dim a(45) As Integer
Dim i As Integer
For i = 2 To 44
 a(i) = a(i) * 3
Next
For i = 2 To 44
 a(i) = a(i) - 7
Next
Print a(3)
`
	for _, tc := range []struct {
		name, src string
		fused     bool
	}{
		{"same span", src, true},
		{"different span", strings.Replace(src, "To 44", "To 43", 1), false},
		{"intervening write", strings.Replace(src, "Next", "Next\n a(3) = a(3) * 2", 1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			file := filepath.Join(t.TempDir(), "loops.bas")
			if err := os.WriteFile(file, []byte(tc.src), 0600); err != nil {
				t.Fatal(err)
			}
			m, _ := compileProgram(t, file, ir.ProfileRelease)
			kernels := (&fctx{f: m.Entry}).arrayKernels()
			fused, combined := 0, 0
			for _, k := range kernels {
				if k.fused {
					fused++
				}
				if len(k.ops) == 2 {
					combined++
				}
			}
			if len(kernels) != 2 || (fused == 1) != tc.fused || combined != fused {
				t.Fatalf("kernels=%d fused=%d combined=%d\n%s", len(kernels), fused, combined, ir.Print(m))
			}
		})
	}
}

func TestStackForwarding(t *testing.T) {
	for _, tc := range []struct {
		name        string
		twice, mark bool
		want        byte
	}{
		{"single use", false, false, wasm.OpI32Const},
		{"two uses", true, false, wasm.OpLocalTee},
		{"statement boundary", true, true, wasm.OpLocalSet},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := ir.NewModule("stack")
			f := m.NewFunc("Inc", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
			b := f.Entry()
			x := b.NewValue(ir.OpAdd, ir.I32, b.Params[0], i32c(b, 1))
			if tc.mark {
				b.NewValue(ir.OpStmtMark, ir.Void)
			}
			rhs := x
			if !tc.twice {
				rhs = i32c(b, 2)
			}
			y := b.NewValue(ir.OpAdd, ir.I32, x, rhs)
			b.SetReturn(y)
			fc := newFctx(newGen(m, Options{Profile: ir.ProfileRelease, Peephole: true}), f)
			if err := fc.values(b); err != nil {
				t.Fatal(err)
			}
			// local.get 0, i32.const 1, i32.add followed by the expected instruction.
			if len(fc.a.Buf) < 6 || fc.a.Buf[5] != tc.want {
				t.Fatalf("body %x, expected opcode %#x at offset 5", fc.a.Buf, tc.want)
			}
			if tc.mark && (len(fc.marks) != 1 || fc.marks[0][0] != 7) {
				t.Fatalf("statement locations: %v", fc.marks)
			}
		})
	}
}

func TestExtendedArrayKernels(t *testing.T) {
	t.Run("shifted overlapping array copy", func(t *testing.T) {
		const src = `Sub Shift(r As Integer)
  If r < 0 Or r > 15 Then Return
  Dim a(16) As Integer
  Dim i As Integer
  For i = 0 To 15
    a(i) = i + 1
  Next
  For i = 0 To r - 1
    a(i) = a(i + 1)
  Next
  Print a(0); a(r)
End Sub
Shift 0
Shift 1
Shift 8
`
		file := filepath.Join(t.TempDir(), "shift.bas")
		if err := os.WriteFile(file, []byte(src), 0600); err != nil {
			t.Fatal(err)
		}
		m, out := compileProgram(t, file, ir.ProfileRelease)
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatal(err)
		}
		g := newGen(m, Options{Profile: ir.ProfileRelease, ArrayLoops: true, SIMD: true, Peephole: true})
		g.planTypes()
		f := m.FuncByName("Shift")
		if f == nil {
			f = m.Entry
		}
		fc := newFctx(g, f)
		kernels := fc.arrayKernels()
		hasShift := false
		for _, k := range kernels {
			if k.srcDelta == 1 && k.load != nil {
				hasShift = true
			}
		}
		if !hasShift {
			t.Fatalf("expected shifted array.copy kernel:\n%s", ir.PrintFunc(m, f))
		}
	})

	t.Run("out-of-place float map with abs and divf uses SIMD", func(t *testing.T) {
		const src = `Dim a(64) As Single, b(64) As Single, c(64) As Single
Dim i As Integer
For i = 0 To 64
  a(i) = CSng(i - 32)
  b(i) = CSng(i + 2)
Next
For i = 0 To 64
  c(i) = (Abs(a(i)) + b(i)) / b(i)
Next
Print c(10)
`
		file := filepath.Join(t.TempDir(), "map.bas")
		if err := os.WriteFile(file, []byte(src), 0600); err != nil {
			t.Fatal(err)
		}
		m, _ := compileProgram(t, file, ir.ProfileRelease)
		out, err := Emit(m, Options{Profile: ir.ProfileRelease, ArrayLoops: true, SIMD: true, Peephole: true})
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatal(err)
		}
		fc := &fctx{f: m.Entry, g: newGen(m, Options{Profile: ir.ProfileRelease, ArrayLoops: true, SIMD: true})}
		hasMap := false
		for _, k := range fc.arrayKernels() {
			if k.mapExpr != nil {
				hasMap = true
			}
		}
		if !hasMap {
			t.Fatalf("expected out-of-place map kernel:\n%s", ir.Print(m))
		}
	})

	t.Run("integer additive reduction matches kernel", func(t *testing.T) {
		const src = `Dim a(100) As Integer
Dim i As Integer, s As Integer
For i = 0 To 100
  a(i) = i
Next
For i = 0 To 100
  s += a(i) * 3
Next
Print s
`
		file := filepath.Join(t.TempDir(), "red.bas")
		if err := os.WriteFile(file, []byte(src), 0600); err != nil {
			t.Fatal(err)
		}
		m, _ := compileProgram(t, file, ir.ProfileRelease)
		out, err := Emit(m, Options{Profile: ir.ProfileRelease, ArrayLoops: true, SIMD: true, Peephole: true})
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatal(err)
		}
		fc := &fctx{f: m.Entry, g: newGen(m, Options{Profile: ir.ProfileRelease, ArrayLoops: true, SIMD: true})}
		hasRed := false
		for _, k := range fc.arrayKernels() {
			if k.acc != nil {
				hasRed = true
			}
		}
		if !hasRed {
			t.Fatalf("expected integer reduction kernel:\n%s", ir.Print(m))
		}
	})

	t.Run("static short copy, fill, and i32x4 SIMD reduction", func(t *testing.T) {
		const src = `Dim a(20) As Integer
Dim b(20) As Integer
Dim c(100) As Integer
Dim i As Integer, s As Integer
For i = 0 To 7
  a(i) = 5
Next
For i = 0 To 10
  b(i) = a(i)
Next
For i = 0 To 14
  b(i) = a(i)
Next
For i = 0 To 100
  c(i) = i
Next
For i = 0 To 100
  s += c(i) * 3
Next
Print b(3); s
`
		file := filepath.Join(t.TempDir(), "short_simd.bas")
		if err := os.WriteFile(file, []byte(src), 0600); err != nil {
			t.Fatal(err)
		}
		m, _ := compileProgram(t, file, ir.ProfileRelease)
		out, err := Emit(m, Options{Profile: ir.ProfileRelease, ArrayLoops: true, SIMD: true, Peephole: true})
		if err != nil {
			t.Fatal(err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatal(err)
		}
		foundI32x4Add := false
		for i := 0; i+1 < len(out.Wasm); i++ {
			if out.Wasm[i] == wasm.OpPrefixSIMD && out.Wasm[i+1] == 0xae { // i32x4.add (LEB128 0xae 0x01)
				foundI32x4Add = true
				break
			}
		}
		if !foundI32x4Add {
			t.Fatalf("expected i32x4.add in SIMD integer reduction wasm")
		}
	})
}
