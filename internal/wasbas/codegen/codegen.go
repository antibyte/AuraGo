// Package codegen compiles verified L2 IR to a WebAssembly 3.0 (GC) module
// following the runtime ABI of Part 0 section 5.
package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// ScratchBase is the first byte of the string transfer area (Part 0 section 5.3).
const ScratchBase = 16

// Options selects the profile; NameSection is set by the compiler for Debug and IDE-Run.
type Options struct {
	Profile     ir.Profile
	NameSection bool
}

const noType = ^uint32(0)

// gen holds the state of one module compilation.
type gen struct {
	m            *ir.Module
	o            Options
	mod          *wasm.Module
	emitBody     func(f *ir.Func) (wasm.FuncBody, error)
	typeIdx      map[*ir.HeapType]uint32
	strIdx       uint32
	frameIdx     uint32
	stackIdx     uint32
	nHeap        uint32
	synthStr     bool
	synthFrame   bool
	funcTypes    map[string]uint32
	funcTypeList []wasm.SubType
	imports      []*importInfo
	hostImp      map[int]*importInfo
	rtError      uint32
	funcBase     uint32
	rtBase       uint32
	gMode        uint32
	gFuel        uint32
	gSp          uint32
	gStack       uint32
}

func newGen(m *ir.Module, o Options) *gen {
	return &gen{m: m, o: o, funcTypes: map[string]uint32{}}
}

// build assembles the module. Bodies of IR functions come from g.emitBody.
func (g *gen) build() (*wasm.Module, error) {
	if g.m.Entry == nil {
		return nil, fmt.Errorf("module has no entry function")
	}
	if g.emitBody == nil {
		return nil, fmt.Errorf("no body emitter")
	}
	g.planTypes()
	if err := g.planImports(); err != nil {
		return nil, err
	}
	mod := &wasm.Module{}
	for _, ii := range g.imports {
		mod.Imports = append(mod.Imports, wasm.Import{Module: ii.module, Name: ii.field, Kind: wasm.ExternFunc, Type: g.funcType(ii.params, ii.results)})
	}
	g.funcBase = uint32(len(g.imports))
	g.rtBase = g.funcBase + uint32(len(g.m.Funcs))
	g.globals(mod)
	g.data(mod)
	for _, f := range g.m.Funcs {
		mod.Funcs = append(mod.Funcs, g.funcType(g.valTypes(f.Params), g.valTypes(f.Results)))
		body, err := g.emitBody(f)
		if err != nil {
			return nil, fmt.Errorf("%s: %v", f.Name, err)
		}
		mod.Code = append(mod.Code, body)
	}
	for _, rf := range g.runtimeFuncs() {
		mod.Funcs = append(mod.Funcs, g.funcType(rf.params, rf.results))
		mod.Code = append(mod.Code, wasm.FuncBody{Locals: rf.locals, Body: rf.body})
	}
	mod.Memories = []wasm.Limits{{Min: 1, Max: 1024, HasMax: true}}
	mod.Exports = g.exports()
	types := g.heapTypes()
	types = append(types, g.funcTypeList...)
	mod.Types = []wasm.RecGroup{{Explicit: true, Types: types}}
	g.mod = mod
	return mod, nil
}

func (g *gen) globals(mod *wasm.Module) {
	for _, gl := range g.m.Globals {
		t := g.valType(gl.Type)
		mod.Globals = append(mod.Globals, wasm.Global{Type: wasm.GlobalType{Type: t, Mutable: true}, Init: zeroInit(t)})
	}
	n := uint32(len(g.m.Globals))
	g.gMode, g.gFuel, g.gSp, g.gStack = n, n+1, n+2, n+3
	var fuel wasm.Asm
	fuel.I32Const(1000000)
	fuel.End()
	var stack wasm.Asm
	stack.I32Const(16)
	stack.ArrayNewDefault(g.stackIdx)
	stack.End()
	mod.Globals = append(mod.Globals,
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: zeroInit(wasm.I32)},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: fuel.Buf},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.I32, Mutable: true}, Init: zeroInit(wasm.I32)},
		wasm.Global{Type: wasm.GlobalType{Type: wasm.RefNull(wasm.HeapType(g.stackIdx)), Mutable: true}, Init: stack.Buf},
	)
}

// zeroInit is the constant expression of the zero (or null) value of t.
func zeroInit(t wasm.ValType) []byte {
	var a wasm.Asm
	switch t.Kind {
	case wasm.KindI32:
		a.I32Const(0)
	case wasm.KindI64:
		a.I64Const(0)
	case wasm.KindF32:
		a.F32Const(0)
	case wasm.KindF64:
		a.F64Const(0)
	default:
		a.RefNull(t.Heap)
	}
	a.End()
	return a.Buf
}

func (g *gen) data(mod *wasm.Module) {
	for _, s := range g.m.Strings {
		b := make([]byte, 2*len(s))
		for i, u := range s {
			b[2*i] = byte(u)
			b[2*i+1] = byte(u >> 8)
		}
		mod.Data = append(mod.Data, wasm.Data{Passive: true, Bytes: b})
	}
	mod.HasDataCount = len(mod.Data) > 0
}

func (g *gen) exports() []wasm.Export {
	out := []wasm.Export{{Name: "memory", Kind: wasm.ExternMemory, Index: 0}}
	for k := rtAbiVersion; k <= rtStrIn; k++ {
		out = append(out, wasm.Export{Name: rtNames[k], Kind: wasm.ExternFunc, Index: g.rtIndex(k)})
	}
	return out
}

func (g *gen) exportNames() []string {
	var out []string
	for _, e := range g.exports() {
		out = append(out, e.Name)
	}
	return out
}

func (g *gen) importNames() []string {
	var out []string
	for _, ii := range g.imports {
		out = append(out, ii.name)
	}
	return out
}
