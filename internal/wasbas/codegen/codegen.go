// Package codegen compiles verified L2 IR to a WebAssembly 3.0 (GC) module
// following the runtime ABI of Part 0 section 5.
package codegen

import (
	"context"
	"fmt"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// ScratchBase is the first byte of the string transfer area (Part 0 section 5.3).
const ScratchBase = 16

// Options selects the profile; NameSection is set by the compiler for Debug and IDE-Run.
// Peephole turns on the wasm peepholes of P5b Part H (P5b-1, P5b-7); the zero value keeps
// today's code.
type Options struct {
	Profile     ir.Profile
	NameSection bool
	Peephole    bool
	Literals    bool // cache short, immutable strings in loops
	ArrayLoops  bool // exact, effect-free release kernels
	SIMD        bool // permit fixed-width SIMD in release kernels
}

// Sizes reports the size of the code bodies, the data segments and the whole binary.
type Sizes struct{ Code, Data, Total int }

// Output is the result of Emit.
type Output struct {
	Wasm     []byte
	DebugMap *DebugMap
	Modules  []string
	Imports  []string
	Exports  []string
	Sizes    Sizes
}

// Emit compiles verified L2 to wasm. It does not validate (the compiler does).
func Emit(m *ir.Module, o Options) (*Output, error) {
	return EmitContext(context.Background(), m, o)
}

// EmitContext is Emit with cooperative cancellation: it looks at ctx before every
// function body and returns ctx.Err() (context.Canceled or
// context.DeadlineExceeded) once ctx has ended.
func EmitContext(ctx context.Context, m *ir.Module, o Options) (*Output, error) {
	if m.Level != ir.L2 {
		return nil, fmt.Errorf("codegen: module is %s, want L2", m.Level)
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	g := newGen(m, o)
	if o.ArrayLoops && o.Profile == ir.ProfileRelease {
		g.ab = analysis.AnalyzeArrayBounds(m, analysis.Analyze(m))
	}
	marks := make([][][2]int, len(m.Funcs))
	g.emitBodies = func(funcs []*ir.Func) ([]wasm.FuncBody, error) {
		bodies := make([]wasm.FuncBody, len(funcs))
		vecs := make([]bool, len(funcs))
		errs := make([]error, len(funcs))
		ir.ForEachFunc(funcs, func(_, i int) {
			if err := ctx.Err(); err != nil {
				errs[i] = err
				return
			}
			body, mk, vec, err := g.emitFunctionInfo(funcs[i])
			bodies[i] = body
			marks[i] = mk
			vecs[i] = vec
			if err != nil {
				errs[i] = fmt.Errorf("%s: %v", funcs[i].Name, err)
			}
		})
		if cerr := ctx.Err(); cerr != nil {
			return nil, cerr
		}
		for _, err := range errs {
			if err != nil {
				return nil, err
			}
		}
		for _, v := range vecs {
			if v {
				g.vectorized = true
				break
			}
		}
		return bodies, nil
	}
	mod, err := g.build()
	if err != nil {
		if cerr := ctx.Err(); cerr != nil {
			return nil, cerr
		}
		return nil, fmt.Errorf("codegen: %v", err)
	}
	if o.NameSection {
		mod.Customs = append(mod.Customs, g.names().Custom())
	}
	bin, lay := mod.Encode()
	out := &Output{Wasm: bin, DebugMap: g.debugMap(lay, marks), Modules: g.modules(), Imports: g.importNames(), Exports: g.exportNames()}
	for _, c := range mod.Code {
		out.Sizes.Code += len(c.Body)
	}
	for _, d := range mod.Data {
		out.Sizes.Data += len(d.Bytes)
	}
	out.Sizes.Total = len(bin)
	return out, nil
}

const noType = ^uint32(0)

// gen holds the state of one module compilation.
type gen struct {
	vectorized   bool // At least one emitted group actually used SIMD instructions.
	m            *ir.Module
	o            Options
	ab           *analysis.ArrayBoundsInfo
	mod          *wasm.Module
	emitBody     func(f *ir.Func) (wasm.FuncBody, error)
	emitBodies   func(funcs []*ir.Func) ([]wasm.FuncBody, error)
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
	if f := g.m.QBFlush; f != nil && (f.Index < 0 || f.Index >= len(g.m.Funcs) || g.m.Funcs[f.Index] != f || len(f.Params) != 0 || len(f.Results) != 0) {
		return nil, fmt.Errorf("wb_qb_flush: %s is not a function of the module without parameters and results", f.Name)
	}
	if f := g.m.ParRoot(); f != nil && (f.Index < 0 || f.Index >= len(g.m.Funcs) || g.m.Funcs[f.Index] != f || len(f.Params) != 0 || len(f.Results) != 0) {
		return nil, fmt.Errorf("wb_par_worker: %s is not a function of the module without parameters and results", f.Name)
	}
	if g.emitBody == nil && g.emitBodies == nil {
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
	}
	if g.emitBodies != nil {
		bodies, err := g.emitBodies(g.m.Funcs)
		if err != nil {
			return nil, err
		}
		mod.Code = bodies
	} else {
		for _, f := range g.m.Funcs {
			body, err := g.emitBody(f)
			if err != nil {
				return nil, fmt.Errorf("%s: %v", f.Name, err)
			}
			mod.Code = append(mod.Code, body)
		}
	}
	for _, rf := range g.runtimeFuncs() {
		mod.Funcs = append(mod.Funcs, g.funcType(rf.params, rf.results))
		mod.Code = append(mod.Code, wasm.FuncBody{Locals: rf.locals, Body: rf.body})
	}
	mod.Memories = []wasm.Limits{{Min: 1, Max: 1024, HasMax: true}}
	mod.Exports = g.exports()
	if g.vectorized {
		for _, h := range g.m.Hosts {
			if h.FullName() == "wb_gfx.simd_active" {
				var marker wasm.Asm
				marker.I32Const(-1)
				marker.End()
				mod.Exports = append(mod.Exports, wasm.Export{Name: "wb_simd", Kind: wasm.ExternGlobal, Index: uint32(len(mod.Globals))})
				mod.Globals = append(mod.Globals, wasm.Global{Type: wasm.GlobalType{Type: wasm.I32}, Init: marker.Buf})
				break
			}
		}
	}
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

// exports lists the module's exports: the memory, the runtime functions and,
// when the program includes the qbscreen prelude module, wb_qb_flush (P4c
// F.5), which takes no arguments and returns nothing, then wb_par_worker and
// wb_par_resume when the module has a worker root.
func (g *gen) exports() []wasm.Export {
	out := []wasm.Export{{Name: "memory", Kind: wasm.ExternMemory, Index: 0}}
	for k := rtAbiVersion; k <= rtStrIn; k++ {
		out = append(out, wasm.Export{Name: rtNames[k], Kind: wasm.ExternFunc, Index: g.rtIndex(k)})
	}
	if f := g.m.QBFlush; f != nil {
		out = append(out, wasm.Export{Name: "wb_qb_flush", Kind: wasm.ExternFunc, Index: g.funcBase + uint32(f.Index)})
	}
	if g.m.ParRoot() != nil {
		out = append(out, wasm.Export{Name: parWorkerName, Kind: wasm.ExternFunc, Index: g.rtIndex(rtCount)},
			wasm.Export{Name: parResumeName, Kind: wasm.ExternFunc, Index: g.rtIndex(rtCount + 1)})
	}
	return out
}

func (g *gen) exportNames() []string {
	var out []string
	for _, e := range g.mod.Exports {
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
