package codegen

import (
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

func stubBody(f *ir.Func) (wasm.FuncBody, error) {
	return wasm.FuncBody{Body: []byte{wasm.OpUnreachable, wasm.OpEnd}}, nil
}

func hostCall(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

// runtimeModule has a string, two globals, a used print_str and an unused timer import.
func runtimeModule() *ir.Module {
	m := ir.NewModule("t")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	m.AddGlobal("count", ir.I64)
	m.AddGlobal("name", str)
	m.AddString([]uint16{'h', 'i'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	s := b.NewValue(ir.OpConstStr, str)
	hostCall(m, b, "wb.print_str", ir.Void, s)
	host.Use(m, "wb.timer")
	b.SetReturn()
	return m
}

func buildStub(t *testing.T, m *ir.Module) (*gen, *wasm.Module) {
	t.Helper()
	g := newGen(m, Options{Profile: ir.ProfileRelease})
	g.emitBody = stubBody
	mod, err := g.build()
	if err != nil {
		t.Fatalf("build: %v", err)
	}
	if err := wasm.ValidateModule(mod); err != nil {
		t.Fatalf("ValidateModule: %v", err)
	}
	bin, _ := mod.Encode()
	if err := wasm.Validate(bin); err != nil {
		t.Fatalf("Validate(encoded): %v", err)
	}
	return g, mod
}

func TestBuildRuntimeModule(t *testing.T) {
	g, mod := buildStub(t, runtimeModule())
	if got, want := g.importNames(), []string{"wb.print_str", "wb.rt_error"}; !reflect.DeepEqual(got, want) {
		t.Errorf("imports = %v, want %v", got, want)
	}
	want := []string{"memory", "wb_abi_version", "wb_main", "wb_resume", "wb_set_fuel", "wb_stop", "wb_str_out", "wb_str_in"}
	if got := g.exportNames(); !reflect.DeepEqual(got, want) {
		t.Errorf("exports = %v, want %v", got, want)
	}
	if len(mod.Funcs) != 1+rtCount || len(mod.Code) != 1+rtCount {
		t.Errorf("%d defined functions, want %d", len(mod.Funcs), 1+rtCount)
	}
	if g.funcBase != 2 || g.rtBase != 3 || g.rtIndex(rtMain) != 4 {
		t.Errorf("funcBase %d rtBase %d", g.funcBase, g.rtBase)
	}
	if len(mod.Globals) != 6 || g.gMode != 2 || g.gStack != 5 {
		t.Errorf("%d globals, gMode %d gStack %d", len(mod.Globals), g.gMode, g.gStack)
	}
	if !mod.HasDataCount || len(mod.Data) != 1 || !mod.Data[0].Passive || string(mod.Data[0].Bytes) != "h\x00i\x00" {
		t.Errorf("data = %+v", mod.Data)
	}
	types := mod.Types[0].Types
	if !mod.Types[0].Explicit || types[0].Comp.Kind != wasm.CompArray || types[0].Comp.Elem.Type != wasm.I16 {
		t.Errorf("type 0 is not $str: %+v", types[0])
	}
	if !g.synthFrame || g.frameIdx != 1 || types[1].Final || g.stackIdx != 2 {
		t.Errorf("frame %d (synth %v) stack %d", g.frameIdx, g.synthFrame, g.stackIdx)
	}
	pt := types[mod.Imports[0].Type].Comp
	if !reflect.DeepEqual(pt.Params, []wasm.ValType{wasm.I32, wasm.I32}) || len(pt.Results) != 0 {
		t.Errorf("print_str type = %+v", pt)
	}
}

func TestFrameAndImportLowering(t *testing.T) {
	m := ir.NewModule("f")
	m.Level = ir.L2
	str := ir.Ref(m.StrType())
	fr := m.FrameType("frame_main", []ir.Field{{Name: "s0", Type: str}})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	b := main.Entry()
	hostCall(m, b, "wb.rt_error", ir.Void, b.NewValue(ir.OpConstI32, ir.I32), b.NewValue(ir.OpConstI32, ir.I32))
	hostCall(m, b, "wb.input_line", ir.I32)
	hostCall(m, b, "wb.inkey", str)
	b.SetUnreachable()
	g, mod := buildStub(t, m)
	if g.synthFrame || g.frameIdx != 1 || g.typeIdx[fr] != 2 {
		t.Fatalf("frame indices: base %d sub %d", g.frameIdx, g.typeIdx[fr])
	}
	sub := mod.Types[0].Types[2]
	if !sub.Final || !reflect.DeepEqual(sub.Supers, []uint32{1}) || len(sub.Comp.Fields) != 2 || !sub.Comp.Fields[1].Mutable {
		t.Errorf("frame subtype = %+v", sub)
	}
	if got := strings.Join(g.importNames(), ","); got != "wb.rt_error,wb.input_line,wb.inkey" {
		t.Errorf("imports = %s", got)
	}
	in := g.hostImp[1]
	if !in.suspends || !reflect.DeepEqual(in.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("input_line lowered to %+v", in)
	}
	if ik := g.hostImp[2]; !ik.strResult || !reflect.DeepEqual(ik.results, []wasm.ValType{wasm.I32}) {
		t.Errorf("inkey lowered to %+v", ik)
	}
	if g.rtError != 0 || len(g.hostImp[0].results) != 0 {
		t.Errorf("rt_error index %d", g.rtError)
	}
}
