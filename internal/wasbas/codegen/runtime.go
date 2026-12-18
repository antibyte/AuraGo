package codegen

import "aurago/internal/wasbas/wasm"

// Runtime functions in function-index order (header decision 7).
const (
	rtAbiVersion = iota
	rtMain
	rtResume
	rtSetFuel
	rtStop
	rtStrOut
	rtStrIn
	rtPush
	rtPop
	rtEnsure
	rtScratchPut
	rtScratchGet
	rtCount
)

var rtNames = [rtCount]string{
	"wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in",
	"$wb_push", "$wb_pop", "$wb_ensure", "$wb_scratch_put", "$wb_scratch_get",
}

func (g *gen) rtIndex(k int) uint32 { return g.rtBase + uint32(k) }

// rtFunc is one runtime function; body ends with OpEnd.
type rtFunc struct {
	name    string
	params  []wasm.ValType
	results []wasm.ValType
	locals  []wasm.LocalDecl
	body    []byte
}

func finish(a *wasm.Asm) []byte {
	a.End()
	return a.Buf
}

func (g *gen) runtimeFuncs() []rtFunc {
	str := wasm.RefNull(wasm.HeapType(g.strIdx))
	frame := wasm.RefNull(wasm.HeapType(g.frameIdx))
	stack := wasm.RefNull(wasm.HeapType(g.stackIdx))
	i32 := []wasm.ValType{wasm.I32}
	mainIdx := g.funcBase + uint32(g.m.Entry.Index)
	out := make([]rtFunc, rtCount)

	var a wasm.Asm
	a.I32Const(1)
	out[rtAbiVersion] = rtFunc{results: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.Call(mainIdx)
	g.modeIsUnwinding(&a)
	out[rtMain] = rtFunc{results: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.I32Const(2)
	a.GlobalSet(g.gMode)
	a.Call(mainIdx)
	g.modeIsUnwinding(&a)
	out[rtResume] = rtFunc{results: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.LocalGet(0)
	a.GlobalSet(g.gFuel)
	out[rtSetFuel] = rtFunc{params: i32, body: finish(&a)}

	a = wasm.Asm{}
	a.I32Const(0)
	a.GlobalSet(g.gFuel)
	out[rtStop] = rtFunc{body: finish(&a)}

	a = wasm.Asm{}
	a.LocalGet(0)
	a.I32Const(0)
	a.Call(g.rtIndex(rtScratchPut))
	out[rtStrOut] = rtFunc{params: []wasm.ValType{str}, results: i32, body: finish(&a)}

	out[rtStrIn] = rtFunc{params: []wasm.ValType{wasm.I32, wasm.I32}, results: []wasm.ValType{wasm.Ref(wasm.HeapType(g.strIdx))},
		locals: []wasm.LocalDecl{{Count: 1, Type: str}, {Count: 1, Type: wasm.I32}}, body: g.strInBody()}
	out[rtPush] = rtFunc{params: []wasm.ValType{frame}, locals: []wasm.LocalDecl{{Count: 1, Type: stack}}, body: g.pushBody()}
	out[rtPop] = rtFunc{results: []wasm.ValType{frame}, locals: []wasm.LocalDecl{{Count: 1, Type: frame}}, body: g.popBody()}
	out[rtEnsure] = rtFunc{params: i32, locals: []wasm.LocalDecl{{Count: 1, Type: wasm.I32}}, body: g.ensureBody()}
	out[rtScratchPut] = rtFunc{params: []wasm.ValType{str, wasm.I32}, results: i32,
		locals: []wasm.LocalDecl{{Count: 2, Type: wasm.I32}}, body: g.scratchPutBody()}

	a = wasm.Asm{}
	a.I32Const(ScratchBase)
	a.LocalGet(0)
	a.Call(g.rtIndex(rtStrIn))
	out[rtScratchGet] = rtFunc{params: i32, results: []wasm.ValType{str}, body: finish(&a)}

	for k := range out {
		out[k].name = rtNames[k]
	}
	if root := g.m.ParRoot(); root != nil {
		// The worker twins of wb_main and wb_resume; they follow the rtCount runtime functions.
		rootIdx := g.funcBase + uint32(root.Index)
		a = wasm.Asm{}
		a.Call(rootIdx)
		g.modeIsUnwinding(&a)
		out = append(out, rtFunc{name: parWorkerName, results: i32, body: finish(&a)})

		a = wasm.Asm{}
		a.I32Const(2)
		a.GlobalSet(g.gMode)
		a.Call(rootIdx)
		g.modeIsUnwinding(&a)
		out = append(out, rtFunc{name: parResumeName, results: i32, body: finish(&a)})
	}
	return out
}

// Names of the exports that enter and resume the worker root ($par_root).
const (
	parWorkerName = "wb_par_worker"
	parResumeName = "wb_par_resume"
)

func (g *gen) modeIsUnwinding(a *wasm.Asm) {
	a.GlobalGet(g.gMode)
	a.I32Const(1)
	a.Op(wasm.OpI32Eq)
}

// pushBody: if sp >= len, grow the stack to 2*len+16; stack[sp] = frame; sp++.
func (g *gen) pushBody() []byte {
	var a wasm.Asm
	a.GlobalGet(g.gSp)
	a.GlobalGet(g.gStack)
	a.ArrayLen()
	a.Op(wasm.OpI32GeU)
	a.If(wasm.BlockEmpty)
	a.GlobalGet(g.gStack)
	a.ArrayLen()
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.I32Const(16)
	a.Op(wasm.OpI32Add)
	a.ArrayNewDefault(g.stackIdx)
	a.LocalSet(1)
	a.LocalGet(1)
	a.I32Const(0)
	a.GlobalGet(g.gStack)
	a.I32Const(0)
	a.GlobalGet(g.gSp)
	a.ArrayCopy(g.stackIdx, g.stackIdx)
	a.LocalGet(1)
	a.GlobalSet(g.gStack)
	a.End()
	a.GlobalGet(g.gStack)
	a.GlobalGet(g.gSp)
	a.LocalGet(0)
	a.ArraySet(g.stackIdx)
	a.GlobalGet(g.gSp)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.GlobalSet(g.gSp)
	return finish(&a)
}

// popBody: sp--; take stack[sp], clear the slot, return the frame.
func (g *gen) popBody() []byte {
	var a wasm.Asm
	a.GlobalGet(g.gSp)
	a.I32Const(1)
	a.Op(wasm.OpI32Sub)
	a.GlobalSet(g.gSp)
	a.GlobalGet(g.gStack)
	a.GlobalGet(g.gSp)
	a.ArrayGet(g.stackIdx)
	a.LocalSet(0)
	a.GlobalGet(g.gStack)
	a.GlobalGet(g.gSp)
	a.RefNull(wasm.HeapType(g.frameIdx))
	a.ArraySet(g.stackIdx)
	a.LocalGet(0)
	return finish(&a)
}

// ensureBody grows memory so that SCRATCH_BASE + bytes fit; failure raises error 7, stmt -1.
func (g *gen) ensureBody() []byte {
	var a wasm.Asm
	a.LocalGet(0)
	a.I32Const(ScratchBase + 65535)
	a.Op(wasm.OpI32Add)
	a.I32Const(16)
	a.Op(wasm.OpI32ShrU)
	a.MemorySize()
	a.Op(wasm.OpI32Sub)
	a.LocalTee(1)
	a.I32Const(0)
	a.Op(wasm.OpI32GtS)
	a.If(wasm.BlockEmpty)
	a.LocalGet(1)
	a.MemoryGrow()
	a.I32Const(-1)
	a.Op(wasm.OpI32Eq)
	a.If(wasm.BlockEmpty)
	a.I32Const(7)
	a.I32Const(-1)
	a.Call(g.rtError)
	a.Unreachable()
	a.End()
	a.End()
	return finish(&a)
}

// scratchPutBody(s, off) writes s as UTF-16LE at SCRATCH_BASE+off and returns its length.
// Locals: 2 = len, 3 = i.
func (g *gen) scratchPutBody() []byte {
	var a wasm.Asm
	a.LocalGet(0)
	a.ArrayLen()
	a.LocalSet(2)
	a.LocalGet(1)
	a.LocalGet(2)
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.Op(wasm.OpI32Add)
	a.Call(g.rtIndex(rtEnsure))
	a.Block(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	a.LocalGet(3)
	a.LocalGet(2)
	a.Op(wasm.OpI32GeU)
	a.BrIf(1)
	a.LocalGet(1)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.Op(wasm.OpI32Add)
	a.LocalGet(0)
	a.LocalGet(3)
	a.ArrayGetU(g.strIdx)
	a.Mem(wasm.OpI32Store16, 1, ScratchBase)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalSet(3)
	a.Br(0)
	a.End()
	a.End()
	a.LocalGet(2)
	return finish(&a)
}

// strInBody(ptr, len) reads len code units at ptr into a new non-null $str.
// Locals: 2 = the string, 3 = i.
func (g *gen) strInBody() []byte {
	var a wasm.Asm
	a.LocalGet(1)
	a.ArrayNewDefault(g.strIdx)
	a.LocalSet(2)
	a.Block(wasm.BlockEmpty)
	a.Loop(wasm.BlockEmpty)
	a.LocalGet(3)
	a.LocalGet(1)
	a.Op(wasm.OpI32GeU)
	a.BrIf(1)
	a.LocalGet(2)
	a.LocalGet(3)
	a.LocalGet(0)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Shl)
	a.Op(wasm.OpI32Add)
	a.Mem(wasm.OpI32Load16U, 1, 0)
	a.ArraySet(g.strIdx)
	a.LocalGet(3)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	a.LocalSet(3)
	a.Br(0)
	a.End()
	a.End()
	a.LocalGet(2)
	a.RefCast(wasm.Ref(wasm.HeapType(g.strIdx)))
	return finish(&a)
}
