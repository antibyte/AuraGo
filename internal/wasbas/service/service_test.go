package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// mustProject builds a one-file project main.bas.
func mustProject(t *testing.T, src string) *project.Project {
	t.Helper()
	p, err := Project([]File{{Path: "main.bas", Text: src}}, "")
	if err != nil {
		t.Fatal(err)
	}
	return p
}

// codeOf returns the RequestError code of err, or err's text.
func codeOf(err error) string {
	var re *RequestError
	if errors.As(err, &re) && re.Message != "" {
		return re.Code
	}
	return fmt.Sprint(err)
}

func TestProjectBuildsFromFiles(t *testing.T) {
	files := []File{
		{Path: "wasbas.json", Text: "{\n  \"entry\": \"src/main.bas\"\n}\n"},
		{Path: "src\x5cmain.bas", Text: "Print 1\n"},
		{Path: "src/tool.bas", Text: "Print 2\n"},
		{Path: "notes.txt", Text: "not compiled"},
	}
	p, err := Project(files, "")
	if err != nil {
		t.Fatal(err)
	}
	var paths []string
	for _, f := range p.Files {
		paths = append(paths, f.Path)
	}
	if p.Entry != "src/main.bas" || strings.Join(paths, " ") != "src/main.bas src/tool.bas wasbas.json" || p.ManifestText == "" {
		t.Errorf("project = entry %q, files %v", p.Entry, paths)
	}
	if p, err = Project(files, "src\x5ctool.bas"); err != nil || p.Entry != "src/tool.bas" {
		t.Errorf("explicit entry: %v, %v", p, err)
	}
}

func TestProjectRejects(t *testing.T) {
	many := func(n int, ext string) []File {
		out := make([]File, n)
		for i := range out {
			out[i] = File{Path: fmt.Sprintf("f%d%s", i, ext), Text: "Print 1\n"}
		}
		return out
	}
	cases := []struct {
		name  string
		files []File
		entry string
		code  string
	}{
		{"parent segment", []File{{Path: "../x.bas"}}, "", "bad_path"},
		{"drive letter", []File{{Path: "C:/x.bas"}}, "", "bad_path"},
		{"empty segment", []File{{Path: "a//b.bas"}}, "", "bad_path"},
		{"absolute", []File{{Path: "/x.bas"}}, "", "bad_path"},
		{"duplicate", []File{{Path: "src/a.bas"}, {Path: "src\x5ca.bas"}}, "", "bad_path"},
		{"too many files", many(project.MaxFiles+2, ".txt"), "", "too_many_files"},
		{"too many bas files", many(project.MaxFiles+1, ".bas"), "", "too_many_files"},
		{"sources too large", []File{{Path: "main.bas", Text: strings.Repeat("a", project.MaxSourceBytes+1)}}, "", "too_large"},
		{"manifest too large", []File{{Path: "main.bas"}, {Path: "wasbas.json", Text: strings.Repeat(" ", project.MaxManifestBytes+1)}}, "", "too_large"},
		{"unknown entry", []File{{Path: "main.bas"}}, "other.bas", "no_entry"},
		{"entry is not a bas file", []File{{Path: "main.bas"}, {Path: "notes.txt"}}, "notes.txt", "no_entry"},
	}
	for _, c := range cases {
		p, err := Project(c.files, c.entry)
		if got := codeOf(err); p != nil || got != c.code {
			t.Errorf("%s: project %v, error %q, want %s", c.name, p, got, c.code)
		}
	}
}

func TestParseProfile(t *testing.T) {
	cases := map[string]ir.Profile{"": ir.ProfileIDERun, "ide": ir.ProfileIDERun, "debug": ir.ProfileDebug, "release": ir.ProfileRelease}
	for s, want := range cases {
		if got, err := ParseProfile(s); err != nil || got != want {
			t.Errorf("ParseProfile(%q) = %v, %v; want %v", s, got, err, want)
		}
	}
	if _, err := ParseProfile("fast"); codeOf(err) != "bad_profile" {
		t.Errorf("ParseProfile(fast) error = %v", err)
	}
}

func TestCheck(t *testing.T) {
	p, err := Project([]File{{Path: "src/main.bas", Text: "Dim n As Integer\nn = m + 1\nPrint n\n"}}, "")
	if err != nil {
		t.Fatal(err)
	}
	r := Check(context.Background(), p)
	if r.Entry != "src/main.bas" || len(r.Diagnostics) == 0 || r.Index == nil {
		t.Fatalf("check = %+v", r)
	}
	d := r.Diagnostics[0]
	if d.Code != "WB2001" || d.File != "src/main.bas" || d.Range.Start != (diag.JSONPos{Line: 2, Col: 5}) || d.Args["name"] != "m" {
		t.Errorf("first diagnostic = %+v", d)
	}
	found := false
	for _, decl := range r.Index.Decls {
		found = found || decl.Name == "n"
	}
	if !found {
		t.Errorf("index lacks n: %+v", r.Index.Decls)
	}
	if empty := Check(context.Background(), nil); empty.Entry != "" || len(empty.Diagnostics) == 0 || empty.Index == nil {
		t.Errorf("nil project = %+v", empty)
	}
}

func TestBuildOK(t *testing.T) {
	r := Build(context.Background(), mustProject(t, "Print \"hi\"\n"), ir.ProfileIDERun)
	if !r.OK || r.Profile != "ide" || r.Entry != "main.bas" || r.Diagnostics == nil || len(r.Diagnostics) != 0 {
		t.Fatalf("build = ok %v, profile %s, entry %s, diagnostics %v", r.OK, r.Profile, r.Entry, r.Diagnostics)
	}
	wasm, err := base64.StdEncoding.DecodeString(r.WasmB64)
	if err != nil || !bytes.HasPrefix(wasm, []byte("\x00asm")) || r.Sizes.Total != len(wasm) || r.Sizes.Code <= 0 {
		t.Errorf("wasm: err %v, %d bytes, sizes %+v", err, len(wasm), r.Sizes)
	}
	if !json.Valid(r.DebugMap) || string(r.DebugMap) == "null" || r.Modules == nil || r.Imports == nil {
		t.Errorf("debug map %s, modules %v, imports %v", r.DebugMap, r.Modules, r.Imports)
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"ok":true`, `"profile":"ide"`, `"entry":"main.bas"`, `"diagnostics":[]`, `"debug_map":{`} {
		if !bytes.Contains(b, []byte(want)) {
			t.Errorf("build JSON lacks %s", want)
		}
	}
	if rel := Build(context.Background(), mustProject(t, "Print 1\n"), ir.ProfileRelease); !rel.OK || rel.Profile != "release" {
		t.Errorf("release build = ok %v, profile %s", rel.OK, rel.Profile)
	}
}

func TestBuildFailure(t *testing.T) {
	r := Build(context.Background(), mustProject(t, "Print m\n"), ir.ProfileNone)
	if r.OK || r.Profile != "ide" || r.WasmB64 != "" || r.DebugMap != nil || len(r.Diagnostics) == 0 || r.Diagnostics[0].Code != "WB2001" {
		t.Fatalf("build = %+v", r)
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"ok":false`, `"wasm_b64":""`, `"debug_map":null`, `"modules":[]`, `"imports":[]`, `"sizes":{"code":0,"data":0,"total":0}`} {
		if !bytes.Contains(b, []byte(want)) {
			t.Errorf("build JSON lacks %s: %s", want, b)
		}
	}
}

func TestFormat(t *testing.T) {
	r := Format("", "if 1 then\nprint 1\nend if\n")
	if !r.OK || !r.Changed || r.Text != "If 1 Then\n    Print 1\nEnd If\n" || r.Diagnostics == nil || len(r.Diagnostics) != 0 {
		t.Errorf("format = %+v", r)
	}
	bad := Format("", "for i = 1 to\n")
	if bad.OK || bad.Changed || bad.Text != "for i = 1 to\n" || len(bad.Diagnostics) == 0 || bad.Diagnostics[0].File != "main.bas" {
		t.Errorf("syntax error = %+v", bad)
	}
}
