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
