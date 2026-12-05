package codegen

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// stmtModule (L1): two statements in $main: x = 7 (unused) and Print "ok".
func stmtModule() *ir.Module {
	m := ir.NewModule("dm")
	m.Level = ir.L1
	file := m.AddFile("main.bas")
	s0 := m.AddStmt(ir.StmtInfo{File: file, Line: 1, Col: 1, EndLine: 1, EndCol: 9})
	s1 := m.AddStmt(ir.StmtInfo{File: file, Line: 2, Col: 1, EndLine: 2, EndCol: 12})
	str := ir.Ref(m.StrType())
	m.AddString([]uint16{'o', 'k'})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = &ir.StmtInfo{File: file, Line: 1, Col: 1, EndLine: 2, EndCol: 12}
	b := builder{main.Entry()}
	b.aux(ir.OpStmtMark, ir.Void, int64(s0))
	b.aux(ir.OpConstI32, ir.I32, 7)
	b.aux(ir.OpStmtMark, ir.Void, int64(s1))
	hostCall(m, main.Entry(), "wb.print_str", ir.Void, b.aux(ir.OpConstStr, str, 0))
	main.Entry().SetReturn()
	return m
}

func emitStmtModule(t *testing.T, o Options) *Output {
	t.Helper()
	m := stmtModule()
	if err := resume.Lower(m, resume.Options{Profile: o.Profile}); err != nil {
		t.Fatal(err)
	}
	out, err := Emit(m, o)
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	return out
}

func TestEmitDebugMap(t *testing.T) {
	out := emitStmtModule(t, Options{Profile: ir.ProfileRelease})
	d := out.DebugMap
	if d.Version != 1 || d.Profile != "release" || !reflect.DeepEqual(d.Files, []string{"main.bas"}) {
		t.Errorf("header = %d %q %v", d.Version, d.Profile, d.Files)
	}
	if !reflect.DeepEqual(d.Stmts, [][5]int{{0, 1, 1, 1, 9}, {0, 2, 1, 2, 12}}) {
		t.Errorf("stmts = %v", d.Stmts)
	}
	if len(d.Funcs) != 1+rtCount || d.Funcs[0].Name != "$main" || d.Funcs[0].Index != 2 || d.Funcs[0].Range == nil || *d.Funcs[0].Range != [5]int{0, 1, 1, 2, 12} {
		t.Fatalf("funcs[0] = %+v", d.Funcs[0])
	}
	if d.Funcs[1].Name != "wb_abi_version" || d.Funcs[1].Index != 3 || d.Funcs[1].Range != nil {
		t.Errorf("funcs[1] = %+v", d.Funcs[1])
	}
	if len(d.Offsets) != 2 || d.Offsets[0][0] != 2 || d.Offsets[0][2] != 0 || d.Offsets[1][2] != 1 || d.Offsets[0][1] >= d.Offsets[1][1] {
		t.Fatalf("offsets = %v", d.Offsets)
	}
	for _, o := range d.Offsets {
		if out.Wasm[o[1]] != wasm.OpI32Const {
			t.Errorf("offset %#x points at %#x, want i32.const", o[1], out.Wasm[o[1]])
		}
	}
	js, err := d.JSON()
	if err != nil {
		t.Fatal(err)
	}
	want := `{"version":1,"profile":"release","files":["main.bas"],"stmts":[[0,1,1,1,9],[0,2,1,2,12]],"funcs":[{"name":"$main","index":2,"range":[0,1,1,2,12]},{"name":"wb_abi_version","index":3,"range":null}`
	if !strings.HasPrefix(string(js), want) {
		t.Errorf("JSON = %s", js)
	}
	var back DebugMap
	if err := json.Unmarshal(js, &back); err != nil || !reflect.DeepEqual(&back, d) {
		t.Errorf("JSON does not round-trip: %v", err)
	}
	if !reflect.DeepEqual(out.Modules, []string{"core", "console"}) || !reflect.DeepEqual(out.Imports, []string{"wb.print_str", "wb.rt_error"}) {
		t.Errorf("modules %v imports %v", out.Modules, out.Imports)
	}
	if out.Exports[0] != "memory" || len(out.Exports) != 8 {
		t.Errorf("exports = %v", out.Exports)
	}
	if out.Sizes.Total != len(out.Wasm) || out.Sizes.Data != 4 || out.Sizes.Code <= 0 {
		t.Errorf("sizes = %+v", out.Sizes)
	}
}

func TestNameSectionByOption(t *testing.T) {
	for _, named := range []bool{false, true} {
		out := emitStmtModule(t, Options{Profile: ir.ProfileIDERun, NameSection: named})
		mod, err := wasm.Decode(out.Wasm)
		if err != nil {
			t.Fatal(err)
		}
		has := len(mod.Customs) == 1 && mod.Customs[0].Name == "name"
		if has != named {
			t.Errorf("NameSection %v: customs = %d", named, len(mod.Customs))
		}
		if out.DebugMap.Profile != "ide" {
			t.Errorf("profile = %q", out.DebugMap.Profile)
		}
	}
}

func TestEmitRejectsNonL2(t *testing.T) {
	if _, err := Emit(stmtModule(), Options{Profile: ir.ProfileRelease}); err == nil || !strings.Contains(err.Error(), "L2") {
		t.Fatalf("err = %v", err)
	}
}

func TestEmptyArraysInJSON(t *testing.T) {
	d := &DebugMap{Version: 1, Profile: "debug"}
	d.normalize()
	js, _ := d.JSON()
	if string(js) != `{"version":1,"profile":"debug","files":[],"stmts":[],"funcs":[],"offsets":[]}` {
		t.Errorf("JSON = %s", js)
	}
}
