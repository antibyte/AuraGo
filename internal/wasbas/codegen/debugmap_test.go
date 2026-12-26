package codegen

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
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

// compileProgram runs the full pipeline of one profile on a source file.
func compileProgram(t *testing.T, path string, p ir.Profile) (*ir.Module, *Output) {
	t.Helper()
	text, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	res := sema.CheckSource(path, string(text), sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("%s: sema errors", path)
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("%s: lower: %+v", path, diags)
	}
	if p != ir.ProfileDebug {
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			t.Fatalf("%s: opt: %v", path, err)
		}
	}
	if err := resume.Lower(m, resume.Options{Profile: p}); err != nil {
		t.Fatalf("%s: resume.Lower(%s): %v", path, p, err)
	}
	out, err := Emit(m, Options{Profile: p, NameSection: p != ir.ProfileRelease})
	if err != nil {
		t.Fatalf("%s: Emit(%s): %v", path, p, err)
	}
	return m, out
}

// samplePrograms lists testdata/l2 (required) and the conformance corpus (when present).
func samplePrograms(t *testing.T) []string {
	t.Helper()
	l2, err := filepath.Glob(filepath.Join("..", "testdata", "l2", "*.bas"))
	if err != nil || len(l2) < 3 {
		t.Fatalf("testdata/l2 programs: %v, %v", l2, err)
	}
	corpus, err := filepath.Glob(filepath.Join("..", "testdata", "conformance", "*.bas"))
	if err != nil {
		t.Fatal(err)
	}
	return append(l2, corpus...)
}

func checkOutput(t *testing.T, name string, p ir.Profile, m *ir.Module, out *Output) {
	t.Helper()
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Errorf("%s %s: Validate: %v", name, p, err)
		return
	}
	hasErr := false
	for _, imp := range out.Imports {
		if imp == "wb.rt_error" {
			hasErr = true
		}
	}
	exports := 8
	if m.QBFlush != nil {
		exports = 9 // wb_qb_flush (P4c F.5)
	}
	if m.ParRoot() != nil {
		exports += 2 // wb_par_worker and wb_par_resume (threads C10)
	}
	if !hasErr || len(out.Modules) == 0 || out.Modules[0] != "core" || len(out.Exports) != exports || (m.QBFlush != nil && out.Exports[8] != "wb_qb_flush") {
		t.Errorf("%s %s: imports %v modules %v exports %v", name, p, out.Imports, out.Modules, out.Exports)
	}
	if name == "qb_flush" && m.QBFlush == nil {
		t.Errorf("%s %s: the module has no QB flush", name, p)
	}
	mod, err := wasm.Decode(out.Wasm)
	if err != nil {
		t.Fatal(err)
	}
	named := len(mod.Customs) == 1 && mod.Customs[0].Name == "name"
	if named != (p != ir.ProfileRelease) {
		t.Errorf("%s %s: name section present = %v", name, p, named)
	}
	d := out.DebugMap
	if d.Profile != p.String() || len(d.Stmts) != len(m.Stmts) || len(d.Funcs) != len(m.Funcs)+rtCount {
		t.Errorf("%s %s: debug map profile %q, %d stmts, %d funcs", name, p, d.Profile, len(d.Stmts), len(d.Funcs))
	}
	for i, df := range d.Funcs {
		if df.Index != len(out.Imports)+i {
			t.Errorf("%s %s: funcs[%d] %s has index %d", name, p, i, df.Name, df.Index)
			break
		}
	}
	have := map[int]bool{}
	for i, o := range d.Offsets {
		if o[1] <= 0 || o[1] >= len(out.Wasm) {
			t.Errorf("%s %s: offset %v outside the binary", name, p, o)
		}
		if i > 0 && (d.Offsets[i-1][0] > o[0] || (d.Offsets[i-1][0] == o[0] && d.Offsets[i-1][1] > o[1])) {
			t.Errorf("%s %s: offsets not sorted at %d", name, p, i)
		}
		have[o[2]] = true
	}
	for _, f := range m.Funcs {
		for _, b := range f.RPO() {
			for _, v := range b.Values {
				if v.Op == ir.OpStmtMark && !have[int(v.AuxInt)] {
					t.Errorf("%s %s: stmt #%d in %s has no offset", name, p, v.AuxInt, f.Name)
				}
			}
		}
	}
}

func TestEndToEndPrograms(t *testing.T) {
	profiles := []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease}
	for _, path := range samplePrograms(t) {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		for _, p := range profiles {
			m, out := compileProgram(t, path, p)
			checkOutput(t, name, p, m, out)
		}
		_, again := compileProgram(t, path, ir.ProfileIDERun)
		_, first := compileProgram(t, path, ir.ProfileIDERun)
		if !bytes.Equal(first.Wasm, again.Wasm) {
			t.Errorf("%s: two IDE-Run compilations differ", name)
		}
	}
}

// TestP3StatementsCompile builds two programs at L2 (IDE-Run), P3 Part 0 sections 4.1 and 4.3:
//   - Line 1, 2, 3, 4, 5 next to Line Input compiles with no diagnostic and emits wb_gfx.line;
//   - LoadImage at L2 fetches its result through wb.res_i32.
func TestP3StatementsCompile(t *testing.T) {
	cases := []struct {
		src     string
		imports []string
		modules []string
	}{
		{"SynthNote 1, 60\nSpeak \"Hello\"\nPlaySound LoadMidi(\"assets/a.mid\")\nPlaySound LoadMod(\"assets/a.mod\")\nPlaySound Bfxr(\"coin\")\n",
			[]string{"wb_synth.synth_note", "wb_speech.speak", "wb_midi.load_midi", "wb_mod.load_mod", "wb_bfxr.bfxr"},
			[]string{"core", "audio", "synth", "midi", "mod", "bfxr", "speech"}},
		{"Dim s As String\nLine Input s\nLine 1, 2, 3, 4, 5\nPrint s\n", []string{"wb.input_line", "wb_gfx.line"}, []string{"core", "console", "gfx2d"}},
		{"Dim img As Integer = LoadImage(\"assets/a.png\")\nIf KeyDown(KEY_SPACE) Then Flip\nPrint ImageWidth(img)\n", []string{"wb_gfx.load_image", "wb.res_i32", "wb_in.key_down", "wb_gfx.flip"}, []string{"core", "console", "gfx2d", "input"}},
	}
	for _, c := range cases {
		res := sema.CheckSource("main.bas", c.src, sema.DefaultOptions())
		if len(res.Diags) != 0 {
			t.Fatalf("%q: diagnostics %+v", c.src, res.Diags)
		}
		m, diags := lower.Program(res)
		if len(diags) > 0 || m == nil {
			t.Fatalf("%q: lower: %+v", c.src, diags)
		}
		if err := opt.Run(m, opt.DefaultOptions()); err != nil {
			t.Fatalf("%q: opt: %v", c.src, err)
		}
		if err := resume.Lower(m, resume.Options{Profile: ir.ProfileIDERun}); err != nil {
			t.Fatalf("%q: resume.Lower: %v", c.src, err)
		}
		out, err := Emit(m, Options{Profile: ir.ProfileIDERun})
		if err != nil {
			t.Fatalf("%q: Emit: %v", c.src, err)
		}
		if err := wasm.Validate(out.Wasm); err != nil {
			t.Fatalf("%q: Validate: %v", c.src, err)
		}
		have := map[string]bool{}
		for _, imp := range out.Imports {
			have[imp] = true
		}
		for _, want := range c.imports {
			if !have[want] {
				t.Errorf("%q: imports %v lack %s", c.src, out.Imports, want)
			}
		}
		if !reflect.DeepEqual(out.Modules, c.modules) {
			t.Errorf("%q: modules %v, want %v", c.src, out.Modules, c.modules)
		}
	}
}

// TestModulesFollowJSFiles checks the fixed module order of P3 Part 0 section 4.4:
// Flip and KeyDown imports give core, gfx2d, input.
func TestModulesFollowJSFiles(t *testing.T) {
	g := &gen{imports: []*importInfo{{name: "wb_gfx.flip"}, {name: "wb_in.key_down"}, {name: "wb.rt_error"}}}
	if got := g.modules(); !reflect.DeepEqual(got, []string{"core", "gfx2d", "input"}) {
		t.Errorf("Flip + KeyDown modules = %v", got)
	}
	g.imports = append(g.imports, &importInfo{name: "wb_snd.beep"}, &importInfo{name: "wb.print_str"})
	if got := g.modules(); !reflect.DeepEqual(got, []string{"core", "console", "gfx2d", "input", "audio"}) {
		t.Errorf("all modules = %v", got)
	}
	g.imports = append(g.imports, &importInfo{name: "wb_fx.stamp"})
	if got := g.modules(); !reflect.DeepEqual(got, []string{"core", "console", "gfx2d", "input", "audio", "effects"}) {
		t.Errorf("effect modules = %v", got)
	}
}
