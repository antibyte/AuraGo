package codegen

import (
	"fmt"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// maxLocals is the V8 limit on locals per function (params included).
const maxLocals = 50000

// fctx is the code generation state of one function.
type fctx struct {
	vectorized bool
	g          *gen
	f          *ir.Func
	a          wasm.Asm
	nParams    uint32
	decls      []wasm.ValType
	local      map[*ir.Value]uint32
	tuple      map[*ir.Value][]uint32
	uses       map[*ir.Value]int
	temps      map[string][]uint32
	marks      [][2]int
	err        error
	// fuel is the i32 local that caches $wb_fuel; hasFuel is set when f has an OpFuelDec
	// (P5 Part 0 §6.1).
	fuel    uint32
	hasFuel bool
	// negCond holds the i32 negations that peephole P3 folds into their if (peephole.go).
	negCond map[*ir.Value]bool
	// tree holds pure single-use intra-statement values emitted inline at their consumer.
	tree     map[*ir.Value]bool
	loops    *analysis.Forest
	literals map[int64]uint32
	// A quotient can live across other instructions, unlike a temp.
	quotient [2]uint32 // i32/i64 local index plus one
	// Only the immediately preceding local.set can be elided or fused.
	setStart, setEnd int
	setValue         *ir.Value
}

// newFctx assigns locals: entry params are the wasm params, other block
// params and escaping values get their own local, block-local values share
// per-type pools, tuples get one local per element, unused values none.
// A function with an OpFuelDec gets one more i32 local, allocated last, that
// caches $wb_fuel (P5 Part 0 §6.1).
func newFctx(g *gen, f *ir.Func) *fctx {
	fc := &fctx{g: g, f: f, local: map[*ir.Value]uint32{}, tuple: map[*ir.Value][]uint32{}, uses: map[*ir.Value]int{}, temps: map[string][]uint32{}}
	fc.nParams = uint32(len(f.Params))
	for i, p := range f.Blocks[0].Params {
		fc.local[p] = uint32(i)
	}
	escapes := map[*ir.Value]bool{}
	last := map[*ir.Value]int{}
	note := func(x *ir.Value, b *ir.Block, pos int) {
		fc.uses[x]++
		if x.Block != b || x.Op == ir.OpParam {
			escapes[x] = true
		}
		if pos > last[x] {
			last[x] = pos
		}
	}
	for _, b := range f.Blocks {
		for j, v := range b.Values {
			if v.Op == ir.OpFuelDec {
				fc.hasFuel = true
			}
			for _, x := range v.Args {
				note(x, b, j)
			}
		}
		end := len(b.Values)
		if b.Term.Cond != nil {
			note(b.Term.Cond, b, end)
		}
		for _, x := range b.Term.Args {
			note(x, b, end)
		}
		for _, e := range b.Term.Succs {
			for _, x := range e.Args {
				note(x, b, end)
			}
		}
	}
	if g.o.Peephole {
		fc.peepNegConds(last)
		if g.o.Profile != ir.ProfileDebug {
			fc.planTrees(escapes, last)
		}
	}
	for i, b := range f.Blocks {
		if i == 0 {
			continue
		}
		for _, p := range b.Params {
			fc.local[p] = fc.newLocal(g.valType(p.Type))
		}
	}
	if g.o.Peephole && g.o.Profile != ir.ProfileDebug {
		fc.coalesceEdges(escapes)
	}
	free := map[string][]uint32{}
	for _, b := range f.Blocks {
		held := map[*ir.Value]bool{}
		var order []*ir.Value
		release := func(x *ir.Value) {
			if held[x] {
				key := g.valType(x.Type).String()
				free[key] = append(free[key], fc.local[x])
				held[x] = false
			}
		}
		for j, v := range b.Values {
			for _, x := range v.Args {
				if last[x] == j {
					release(x)
				}
			}
			switch {
			case v.Type.Kind == ir.KVoid:
			case v.Type.Kind == ir.KTuple:
				if fc.uses[v] > 0 {
					for _, t := range v.Type.Elems {
						fc.tuple[v] = append(fc.tuple[v], fc.newLocal(g.valType(t)))
					}
				}
			case fc.uses[v] == 0 || fc.immediate(v) || fc.tree[v]:
			case fc.local[v] != 0 || func() bool { _, ok := fc.local[v]; return ok }():
			case !escapes[v]:
				t := g.valType(v.Type)
				key := t.String()
				if n := len(free[key]); n > 0 {
					fc.local[v] = free[key][n-1]
					free[key] = free[key][:n-1]
				} else {
					fc.local[v] = fc.newLocal(t)
				}
				held[v] = true
				order = append(order, v)
			default:
				fc.local[v] = fc.newLocal(g.valType(v.Type))
			}
		}
		for _, x := range order {
			release(x)
		}
	}
	if fc.hasFuel {
		fc.fuel = fc.newLocal(wasm.I32)
	}
	return fc
}

// coalesceEdges shares a block parameter's local with a block-local value passed to it
// on a TermJump edge when the parameter is not read after the value's definition or in
// any other argument of that edge, removing back-edge copy sequences.
func (fc *fctx) coalesceEdges(escapes map[*ir.Value]bool) {
	for _, b := range fc.f.Blocks {
		if b.Term.Kind != ir.TermJump || len(b.Term.Succs) != 1 {
			continue
		}
		e := b.Term.Succs[0]
		to := e.To
		if len(to.Params) == 0 || len(e.Args) == 0 {
			continue
		}
		defPos := map[*ir.Value]int{}
		lastInB := map[*ir.Value]int{}
		var markRead func(x *ir.Value, pos int)
		markRead = func(x *ir.Value, pos int) {
			if prev, ok := lastInB[x]; !ok || pos > prev {
				lastInB[x] = pos
			}
			if fc.tree[x] {
				for _, a := range x.Args {
					markRead(a, pos)
				}
			}
		}
		for j, v := range b.Values {
			defPos[v] = j
			if fc.tree[v] || fc.negCond[v] {
				continue
			}
			for _, a := range v.Args {
				markRead(a, j)
			}
		}
		edgeReads := make([]map[*ir.Value]bool, len(e.Args))
		edgeReadCount := map[*ir.Value]int{}
		var collectArg func(k int, x *ir.Value)
		collectArg = func(k int, x *ir.Value) {
			if !edgeReads[k][x] {
				if edgeReads[k] == nil {
					edgeReads[k] = map[*ir.Value]bool{}
				}
				edgeReads[k][x] = true
				edgeReadCount[x]++
			}
			if fc.tree[x] {
				for _, a := range x.Args {
					collectArg(k, a)
				}
			}
		}
		for k, a := range e.Args {
			collectArg(k, a)
		}
		usedVal := map[*ir.Value]bool{}
		for k, v := range e.Args {
			if v.Block != b || v.Op == ir.OpParam || v.Type.Kind == ir.KVoid || v.Type.Kind == ir.KTuple {
				continue
			}
			if fc.uses[v] == 0 || escapes[v] || fc.immediate(v) || fc.tree[v] || fc.negCond[v] || usedVal[v] {
				continue
			}
			if _, assigned := fc.local[v]; assigned {
				continue
			}
			p := to.Params[k]
			pl, ok := fc.local[p]
			if !ok {
				continue
			}
			dp := defPos[v]
			if lr, read := lastInB[p]; read && lr > dp {
				continue
			}
			otherEdge := edgeReadCount[p]
			if edgeReads[k][p] {
				otherEdge--
			}
			if otherEdge > 0 {
				continue
			}
			fc.local[v] = pl
			usedVal[v] = true
		}
	}
}

func (fc *fctx) newLocal(t wasm.ValType) uint32 {
	fc.decls = append(fc.decls, t)
	return fc.nParams + uint32(len(fc.decls)-1)
}

// temp returns scratch local n of type t; temps live within one value's code.
func (fc *fctx) temp(t wasm.ValType, n int) uint32 {
	key := t.String()
	for len(fc.temps[key]) <= n {
		fc.temps[key] = append(fc.temps[key], fc.newLocal(t))
	}
	return fc.temps[key][n]
}

func (fc *fctx) fail(format string, args ...any) {
	if fc.err == nil {
		fc.err = fmt.Errorf(format, args...)
	}
}

// A numeric constant used once costs one instruction at the use site instead of a definition,
// a store and a load. Small i32/i64 constants (-64..63) encode in 2 bytes (same as local.get)
// while avoiding a local slot and its initial local.set.
func (fc *fctx) immediate(v *ir.Value) bool {
	if !fc.g.o.Peephole || fc.g.o.Profile == ir.ProfileDebug || !numericConst(v) {
		return false
	}
	if fc.uses[v] <= 1 {
		return true
	}
	return (v.Op == ir.OpConstI32 || v.Op == ir.OpConstI64) && v.AuxInt >= -64 && v.AuxInt <= 63
}

func (fc *fctx) get(v *ir.Value) {
	if fc.immediate(v) {
		fc.pushNumber(v)
		return
	}
	if fc.tree[v] {
		fc.emitTree(v)
		return
	}
	l, ok := fc.local[v]
	if !ok {
		fc.fail("v%d (%s) has no local", v.ID, v.Op)
		return
	}
	if fc.setEnd != 0 && fc.setEnd == fc.a.Len() && v == fc.setValue {
		fc.a.Buf[fc.setStart] = wasm.OpLocalTee
		fc.setEnd = 0
		return
	}
	fc.a.LocalGet(l)
}

// consume pushes v onto the stack; when v is a single-use value whose local.set was the
// immediately preceding instruction, the store is dropped completely. Callers must guarantee v
// is read at most once during the current op.
func (fc *fctx) consume(v *ir.Value) {
	if fc.immediate(v) {
		fc.pushNumber(v)
		return
	}
	if fc.tree[v] {
		fc.emitTree(v)
		return
	}
	if fc.setEnd != 0 && fc.setEnd == fc.a.Len() && v == fc.setValue && fc.uses[v] == 1 {
		fc.a.Buf = fc.a.Buf[:fc.setStart]
		fc.setEnd = 0
		return
	}
	fc.get(v)
}

// set stores the result of v (on the stack) or drops it when unused.
func (fc *fctx) set(v *ir.Value) {
	switch {
	case v.Type.Kind == ir.KVoid:
	case v.Type.Kind == ir.KTuple:
		ls := fc.tuple[v]
		for i := len(v.Type.Elems) - 1; i >= 0; i-- {
			if ls == nil {
				fc.a.Drop()
			} else {
				fc.a.LocalSet(ls[i])
			}
		}
	default:
		if l, ok := fc.local[v]; ok {
			start := fc.a.Len()
			fc.a.LocalSet(l)
			if fc.g.o.Peephole {
				fc.setStart, fc.setEnd, fc.setValue = start, fc.a.Len(), v
			}
		} else {
			fc.a.Drop()
		}
	}
}

// edge moves the edge arguments into the target block's params (parallel copy).
func (fc *fctx) edge(e ir.Edge) {
	if fc.g.o.Peephole {
		fc.edgeNoSelfCopy(e)
		return
	}
	for _, x := range e.Args {
		fc.get(x)
	}
	for i := len(e.Args) - 1; i >= 0; i-- {
		fc.a.LocalSet(fc.local[e.To.Params[i]])
	}
}

// ret stores the cached fuel and returns args.
func (fc *fctx) ret(args []*ir.Value) {
	fc.fuelStore()
	if len(args) == 1 {
		fc.consume(args[0])
	} else {
		for _, x := range args {
			fc.get(x)
		}
	}
	fc.a.Return()
}

// fuelLoad copies $wb_fuel into the fuel local: at function entry and right after every call,
// because callees spend fuel, wb.slice refills it and wb_stop zeroes it.
func (fc *fctx) fuelLoad() {
	if fc.hasFuel {
		fc.a.GlobalGet(fc.g.gFuel)
		fc.a.LocalSet(fc.fuel)
	}
}

// fuelStore copies the fuel local back to $wb_fuel, right before every call and every return.
func (fc *fctx) fuelStore() {
	if fc.hasFuel {
		fc.a.LocalGet(fc.fuel)
		fc.a.GlobalSet(fc.g.gFuel)
	}
}

// values emits every value of b in order (not the terminator).
func (fc *fctx) values(b *ir.Block) error {
	fc.setEnd = 0
	var pending *ir.Value
	for i, v := range b.Values {
		if fc.negCond[v] || fc.immediate(v) || fc.tree[v] {
			continue
		}
		switch {
		case v == pending:
			fc.pairedDivMod(v, false)
			pending = nil
		case (v.Op == ir.OpDivS || v.Op == ir.OpRemS) && fc.g.o.Peephole && fc.g.o.Profile == ir.ProfileRelease:
			pending = fc.divModMate(v, b.Values[i+1:])
			if pending != nil {
				fc.pairedDivMod(v, true)
			} else {
				fc.value(v)
			}
		default:
			fc.value(v)
		}
		if fc.err != nil {
			return fmt.Errorf("b%d: %v", b.ID, fc.err)
		}
	}
	return nil
}

// body returns the function body: run-length local declarations, the code and the final end.
func (fc *fctx) body() (wasm.FuncBody, error) {
	if fc.err != nil {
		return wasm.FuncBody{}, fc.err
	}
	if n := int(fc.nParams) + len(fc.decls); n > maxLocals {
		return wasm.FuncBody{}, fmt.Errorf("needs %d locals, the limit is %d", n, maxLocals)
	}
	var decls []wasm.LocalDecl
	for _, t := range fc.decls {
		if n := len(decls); n > 0 && decls[n-1].Type == t {
			decls[n-1].Count++
			continue
		}
		decls = append(decls, wasm.LocalDecl{Count: 1, Type: t})
	}
	code := append(append([]byte(nil), fc.a.Buf...), wasm.OpEnd)
	return wasm.FuncBody{Locals: decls, Body: code}, nil
}
