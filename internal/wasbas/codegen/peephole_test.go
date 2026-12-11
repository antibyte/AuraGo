package codegen

import (
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// skipModule (L1): Skip(n) sums every i in 1..n that is no multiple of 3. Both conditions are
// BASIC truth values (the i32 neg of a compare), and the latch that skips passes acc to the
// header unchanged. $main stores Skip(10) in @out.
func skipModule() (*ir.Module, *ir.Func) {
	m := ir.NewModule("skip")
	m.Level = ir.L1
	g := m.AddGlobal("out", ir.I32)
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f := m.NewFunc("Skip", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	n := b0.Params[0]
	b1, b2, b3, b4 := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	z := i32c(b0, 0)
	b0.SetJump(b1, z, z)
	i := b1.AddParam(ir.I32)
	acc := b1.AddParam(ir.I32)
	more := builder{b1}.v(ir.OpLt, ir.I32, i, n)
	b1.SetIf(builder{b1}.v(ir.OpNeg, ir.I32, more), ir.Edge{To: b2}, ir.Edge{To: b4})
	i1 := builder{b2}.v(ir.OpAdd, ir.I32, i, i32c(b2, 1))
	r := builder{b2}.v(ir.OpRemS, ir.I32, i1, i32c(b2, 3))
	eq := builder{b2}.v(ir.OpEq, ir.I32, r, i32c(b2, 0))
	b2.SetIf(builder{b2}.v(ir.OpNeg, ir.I32, eq), ir.Edge{To: b1, Args: []*ir.Value{i1, acc}}, ir.Edge{To: b3})
	b3.SetJump(b1, i1, builder{b3}.v(ir.OpAdd, ir.I32, acc, i1))
	b4.SetReturn(acc)
	mb := main.Entry()
	c := builder{mb}.v(ir.OpCall, ir.I32, i32c(mb, 10))
	c.Func = f
	gs := builder{mb}.v(ir.OpGlobalSet, ir.Void, c)
	gs.Global = g
	mb.SetReturn()
	return m, f
}

// peepBody lowers a fresh skipModule for Release, emits it with Peephole set to peep and returns
// the decoded body of Skip.
func peepBody(t *testing.T, peep bool) []insn {
	t.Helper()
	m, f := skipModule()
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileRelease, Peephole: peep})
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
	return decodeInsns(t, mod.Code[f.Index].Body)
}

// selfCopies counts the pairs "local.get k; local.set k".
func selfCopies(ins []insn) int {
	n := 0
	for k := 0; k+1 < len(ins); k++ {
		if ins[k].op == wasm.OpLocalGet && ins[k+1].op == wasm.OpLocalSet && ins[k].imm == ins[k+1].imm {
			n++
		}
	}
	return n
}

// negIfs counts i32 negations that feed an if:
// "i32.const 0; local.get; i32.sub; local.set t; local.get t; if".
func negIfs(ins []insn) int {
	n := 0
	for k := 0; k+6 <= len(ins); k++ {
		w := ins[k : k+6]
		if w[0] == (insn{op: wasm.OpI32Const}) && w[1].op == wasm.OpLocalGet && w[2].op == wasm.OpI32Sub &&
			w[3].op == wasm.OpLocalSet && w[4] == (insn{op: wasm.OpLocalGet, imm: w[3].imm}) && w[5].op == wasm.OpIf {
			n++
		}
	}
	return n
}

// TestPeephole (P5b-7, Part 0 17.9 H4): with Peephole on, the loop function Skip has no edge copy
// of a local into itself and no i32 negation right before an if; with it off, both shapes come
// back (two negations, and at least the acc copy of the skipping latch).
func TestPeephole(t *testing.T) {
	off := peepBody(t, false)
	on := peepBody(t, true)
	if got := selfCopies(off); got < 1 {
		t.Errorf("Peephole off: %d self copies, want at least 1", got)
	}
	if got := negIfs(off); got != 2 {
		t.Errorf("Peephole off: %d negations before an if, want 2", got)
	}
	if got := selfCopies(on); got != 0 {
		t.Errorf("Peephole on: %d self copies, want 0", got)
	}
	if got := negIfs(on); got != 0 {
		t.Errorf("Peephole on: %d negations before an if, want 0", got)
	}
	if len(on) >= len(off) {
		t.Errorf("Peephole on: %d instructions, off: %d; want fewer", len(on), len(off))
	}
}
