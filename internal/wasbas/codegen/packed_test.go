package codegen

import (
	"context"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

// packedSrc reads a Byte array in ByteAt and an SByte array in SByteAt.
const packedSrc = "Function ByteAt(i As Integer) As Integer\n" +
	"  Dim a(3) As Byte\n" +
	"  a(i) = 200\n" +
	"  ByteAt = a(i)\n" +
	"End Function\n" +
	"Function SByteAt(i As Integer) As Integer\n" +
	"  Dim a(3) As SByte\n" +
	"  a(i) = -100\n" +
	"  SByteAt = a(i)\n" +
	"End Function\n" +
	"Print ByteAt(1); SByteAt(2)\n"

// TestPackedDataGet is the F2 codegen test (P5b Part F). With packing on, a Byte array read is
// array.get_u and an SByte array read is array.get_s, never a plain array.get (the validator
// rejects a plain array.get on a packed array). With packing off, both are a plain array.get.
func TestPackedDataGet(t *testing.T) {
	for _, packed := range []bool{true, false} {
		res := sema.CheckSource("packed.bas", packedSrc, sema.DefaultOptions())
		if res.HasErrors() {
			t.Fatal("sema errors")
		}
		m, diags := lower.ProgramWith(context.Background(), res, lower.Options{Packed: packed})
		if len(diags) > 0 || m == nil {
			t.Fatalf("lower: %+v", diags)
		}
		if err := opt.Run(m, opt.BaseOptions()); err != nil {
			t.Fatalf("opt: %v", err)
		}
		if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
			t.Fatalf("resume.Lower: %v", err)
		}
		out, err := Emit(m, Options{Profile: ir.ProfileRelease})
		if err != nil {
			t.Fatalf("Emit: %v", err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatalf("Validate: %v", err)
		}
		mod, err := wasm.Decode(out.Wasm)
		if err != nil {
			t.Fatalf("Decode: %v", err)
		}
		want := map[string]uint32{"ByteAt": wasm.GCArrayGetU, "SByteAt": wasm.GCArrayGetS}
		if !packed {
			want = map[string]uint32{"ByteAt": wasm.GCArrayGet, "SByteAt": wasm.GCArrayGet}
		}
		for i, f := range m.Funcs {
			sub, ok := want[f.Name]
			if !ok {
				continue
			}
			delete(want, f.Name)
			gets := 0
			for _, in := range decodeInsns(t, mod.Code[i].Body) {
				if in.op != wasm.OpPrefixGC {
					continue
				}
				switch uint32(in.imm) {
				case wasm.GCArrayGet, wasm.GCArrayGetS, wasm.GCArrayGetU:
					gets++
					if uint32(in.imm) != sub {
						t.Errorf("packed=%v: %s reads an array with GC sub-opcode %d, want %d", packed, f.Name, in.imm, sub)
					}
				}
			}
			if gets == 0 {
				t.Errorf("packed=%v: %s reads no array", packed, f.Name)
			}
		}
		if len(want) != 0 {
			t.Errorf("packed=%v: no function %v", packed, want)
		}
	}
}
