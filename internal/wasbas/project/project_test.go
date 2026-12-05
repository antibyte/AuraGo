package project

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func paths(files []File) string {
	parts := make([]string, len(files))
	for i, f := range files {
		parts[i] = f.Path
	}
	return strings.Join(parts, " ")
}

func TestSingle(t *testing.T) {
	p := Single("hello.bas", "Print 1\n")
	if len(p.Files) != 1 || p.Files[0].Path != "hello.bas" || p.Files[0].Text != "Print 1\n" || p.Entry != "hello.bas" || p.ManifestText != "" {
		t.Errorf("Single = %+v", p)
	}
}

func TestFromFilesEntry(t *testing.T) {
	cases := []struct {
		name  string
		files []File
		entry string
	}{
		{"manifest", []File{{Path: ManifestName, Text: `{"entry": "./app/start.bas"}`}, {Path: "app/start.bas"}, {Path: "main.bas"}}, "app/start.bas"},
		{"src main first", []File{{Path: "main.bas"}, {Path: "src/main.bas"}}, "src/main.bas"},
		{"main", []File{{Path: "main.bas"}, {Path: "other.bas"}}, "main.bas"},
		{"only file", []File{{Path: "game.bas"}, {Path: "notes.txt"}}, "game.bas"},
		{"ambiguous", []File{{Path: "a.bas"}, {Path: "b.bas"}}, ""},
		{"none", nil, ""},
	}
	for _, c := range cases {
		if got := FromFiles(c.files).Entry; got != c.entry {
			t.Errorf("%s: Entry = %q, want %q", c.name, got, c.entry)
		}
	}
}

func TestFromFilesNormalizes(t *testing.T) {
	p := FromFiles([]File{
		{Path: "src\x5cmain.bas", Text: "Print 1\n"},
		{Path: "README.md", Text: "x"},
		{Path: "lib/Util.BAS", Text: ""},
		{Path: ManifestName, Text: "{not json"},
	})
	if got := paths(p.Files); got != "lib/Util.BAS src/main.bas wasbas.json" {
		t.Errorf("Files = %s", got)
	}
	if p.ManifestText != "{not json" || p.Manifest.Entry != "" || p.Manifest.Options.Explicit != nil || p.Entry != "src/main.bas" {
		t.Errorf("manifest %+v, text %q, entry %q", p.Manifest, p.ManifestText, p.Entry)
	}
	q := FromFiles([]File{{Path: ManifestName, Text: `{"entry": 5, "dialect": "qb"}`}, {Path: "main.bas"}})
	if q.Manifest.Dialect != "" || q.Entry != "main.bas" {
		t.Errorf("a manifest with a type error must stay zero: %+v, entry %q", q.Manifest, q.Entry)
	}
}

func TestLoad(t *testing.T) {
	dir := t.TempDir()
	write := func(rel, text string) {
		t.Helper()
		full := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("main.bas", "Print 1\n")
	write("lib/util.bas", "Sub U()\nEnd Sub\n")
	write("notes.txt", "ignored")
	write(ManifestName, `{"entry": "main.bas", "options": {"checked": true}}`)
	p, err := Load(dir)
	if err != nil {
		t.Fatal(err)
	}
	if got := paths(p.Files); got != "lib/util.bas main.bas wasbas.json" {
		t.Errorf("Files = %s", got)
	}
	if p.Entry != "main.bas" || p.ManifestText == "" || !p.Manifest.Options.Checked {
		t.Errorf("project = %+v", p)
	}
	single, err := Load(filepath.Join(dir, "lib", "util.bas"))
	if err != nil || single.Entry != "util.bas" || len(single.Files) != 1 || single.Files[0].Text != "Sub U()\nEnd Sub\n" {
		t.Errorf("Load(file) = %+v, %v", single, err)
	}
	if _, err := Load(filepath.Join(dir, "missing.bas")); err == nil {
		t.Error("Load of a missing path must fail")
	}
}
