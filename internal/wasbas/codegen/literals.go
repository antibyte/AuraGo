package codegen

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func (fc *fctx) forest() *analysis.Forest {
	if fc.loops == nil {
		fc.loops = analysis.Loops(fc.f)
	}
	return fc.loops
}

// BASIC strings have value semantics, including MID$ assignment. Lazily
// materialize short literals once per activation, never on a path that
// skips the literal. Bound both retained storage and extra local pressure.
func (fc *fctx) literal(v *ir.Value) {
	a := &fc.a
	n := len(fc.g.m.Strings[v.AuxInt])
	makeString := func() {
		a.I32Const(0)
		a.I32Const(int32(n))
		a.ArrayNewData(fc.heapIdx(v), uint32(v.AuxInt))
	}
	if !fc.g.o.Literals || fc.g.o.Profile == ir.ProfileDebug || n > 256 || fc.forest().Innermost(v.Block) == nil {
		makeString()
		return
	}
	l, ok := fc.literals[v.AuxInt]
	if !ok {
		if len(fc.literals) >= 32 || len(fc.decls)+int(fc.nParams) >= maxLocals-32 {
			makeString()
			return
		}
		if fc.literals == nil {
			fc.literals = make(map[int64]uint32)
		}
		l = fc.newLocal(wasm.RefNull(wasm.HeapType(fc.heapIdx(v))))
		fc.literals[v.AuxInt] = l
	}
	a.LocalGet(l)
	a.RefIsNull()
	a.If(wasm.BlockEmpty)
	makeString()
	a.LocalSet(l)
	a.End()
	a.LocalGet(l)
}
