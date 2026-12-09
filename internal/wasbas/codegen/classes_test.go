package codegen

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// classModule builds the class hierarchy Object <- C_A <- C_B by hand (Part 0 P4a §12, task D1).
// Up(b C_B) returns b as a C_A, Area(a C_A) reads a.x, and $main allocates a C_B, reads x through
// the base heap, calls both, casts the object up to Object and back down to C_B, compares
// references and runs test.bounds. The exit code is 42 only when every step behaves.
func classModule() *ir.Module {
	m := ir.NewModule("cls")
	obj := m.ClassType("Object", nil, []ir.Field{{Name: "cid", Type: ir.I32}})
	ca := m.ClassType("C_A", obj, []ir.Field{{Name: "cid", Type: ir.I32}, {Name: "x", Type: ir.I32}})
	cb := m.ClassType("C_B", ca, []ir.Field{{Name: "cid", Type: ir.I32}, {Name: "x", Type: ir.I32}, {Name: "y", Type: ir.I32}})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	area := m.NewFunc("Area", ir.FuncUser, []ir.Type{ir.Ref(ca)}, []ir.Type{ir.I32})
	up := m.NewFunc("Up", ir.FuncUser, []ir.Type{ir.Ref(cb)}, []ir.Type{ir.Ref(ca)})

	ae := area.Entry()
	ae.SetReturn(builder{ae}.heap(ir.OpStructGet, ir.I32, ca, 1, ae.Params[0]))
	ue := up.Entry()
	// An upcast: codegen emits no instruction, the return relies on wasm subtyping.
	ue.SetReturn(builder{ue}.heap(ir.OpRefCast, ir.Ref(ca), ca, 0, ue.Params[0]))

	me := main.Entry()
	b := builder{me}
	k := func(n int64) *ir.Value { return b.aux(ir.OpConstI32, ir.I32, n) }
	// cid 2, x 7, y 5
	o := b.heap(ir.OpStructNew, ir.Ref(cb), cb, 0, k(2), k(7), k(5))
	// 7: a C_B operand on the C_A heap
	x := b.heap(ir.OpStructGet, ir.I32, ca, 1, o)
	a := b.v(ir.OpCall, ir.Ref(ca), o)
	a.Func = up
	// 7
	ar := b.v(ir.OpCall, ir.I32, a)
	ar.Func = area
	root := b.heap(ir.OpRefCast, ir.Ref(obj), obj, 0, a)
	// A real downcast: ref.cast null $C_B.
	back := b.heap(ir.OpRefCast, ir.Ref(cb), cb, 0, root)
	// 5
	y := b.heap(ir.OpStructGet, ir.I32, cb, 2, back)
	// 1: the same object
	same := b.v(ir.OpRefEq, ir.I32, back, o)
	nb := b.heap(ir.OpConstNull, ir.Ref(cb), cb, 0)
	// 0: null is not the object
	diff := b.v(ir.OpRefEq, ir.I32, nb, o)
	nobj := b.heap(ir.OpConstNull, ir.Ref(obj), obj, 0)
	// A null passes a downcast, and two nulls are equal: 1.
	nul := b.heap(ir.OpRefCast, ir.Ref(cb), cb, 0, nobj)
	nulls := b.v(ir.OpRefEq, ir.I32, nul, nb)
	// 1: index 3 is out of range for length 3
	tb := b.v(ir.OpTestBounds, ir.I32, k(3), k(3))
	sum := b.v(ir.OpAdd, ir.I32, x, ar)
	sum = b.v(ir.OpAdd, ir.I32, sum, y)
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, same, k(10)))
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, diff, k(100)))
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, nulls, k(3)))
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, tb, k(10)))
	hostCall(m, me, "wb.end", ir.Void, sum)
	me.SetUnreachable()
	return m
}

func TestClassesRunAndValidate(t *testing.T) {
	m := classModule()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("Verify at L0: %v", err)
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.ExitCode != 42 {
		t.Fatalf("interp: stop %s, exit code %d, internal %q", r.Stop, r.ExitCode, r.Internal)
	}
	m.Level = ir.L2
	if err := ir.Verify(m); err != nil {
		t.Fatalf("Verify at L2: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileRelease})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("wasm validation: %v", err)
	}
}
