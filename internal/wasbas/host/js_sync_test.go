package host

import (
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The JS runtime declares every P3 import with one line def('<name>', '<sig>', … and holds the key table as one
// row per line ['<NAME>', <code>, '<JSCode>'], (Part 0 sections 4.5 and 7.9). These tests keep both equal to
// Registry and Keys, so the Go and JS engines cannot drift apart.
var (
	jsDefLine = regexp.MustCompile(`(?m)^[ \t]*def\('([a-z0-9_]+)', '([a-z]*)'`)
	jsKeyRow  = regexp.MustCompile(`^  \['([A-Z0-9]+)', ([0-9]+), '([A-Za-z0-9]+)'\],$`)
)

// jsImportFiles names the runtime files of the import modules as (module,
// file) pairs (P3 Part 0 section 4.5, P4c Part 0 section 8.5): a module may
// span several files, and every registry row outside module wb belongs to
// exactly one listed pair.
var jsImportFiles = []struct{ module, file string }{
	{"wb_gfx", "gfx2d.js"},
	{"wb_fx", "effects.js"},
	{"wb_in", "input.js"},
	{"wb_snd", "audio.js"},
	{"wb_synth", "synth.js"},
	{"wb_midi", "midi.js"},
	{"wb_mod", "mod.js"},
	{"wb_bfxr", "bfxr.js"},
	{"wb_speech", "speech.js"},
	{"wb_gfx", "qb-screen.js"},
	{"wb_io", "storage.js"},
	{"wb_gui", "gui.js"},
	{"wb_data", "data.js"},
	{"wb_net", "net.js"},
	{"wb_host", "host.js"},
	{"wb_g3d", "gfx3d.js"},
	{"wb_phys", "physics.js"},
	{"wb_phys2", "physics2d.js"},
	{"wb_par", "par.js"},
	{"wb_mic", "mic.js"},
	{"wb_cam", "cam.js"},
	{"wb_ai", "ai.js"},
	{"wb_tts", "tts.js"},
}

func readRuntimeJS(t *testing.T, name string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("..", "..", "..", "ui", "js", "wasbas", "runtime", name))
	if err != nil {
		t.Fatalf("read ui/js/wasbas/runtime/%s: %v", name, err)
	}
	return strings.ReplaceAll(string(data), "\r\n", "\n")
}

// jsSig is the JS signature of a registry row (Part 0 section 7.9): i, d or s per parameter, and t for the last
// one when the row has Stmt.
func jsSig(imp Import) string {
	sig := make([]byte, 0, len(imp.Params))
	for _, p := range imp.Params {
		switch p {
		case VI32:
			sig = append(sig, 'i')
		case VF64:
			sig = append(sig, 'd')
		case VStr:
			sig = append(sig, 's')
		default:
			sig = append(sig, '?')
		}
	}
	if imp.Stmt && len(sig) > 0 {
		sig[len(sig)-1] = 't'
	}
	return string(sig)
}

func TestJSSyncImports(t *testing.T) {
	total := 0
	listed := map[[2]string]bool{}
	for _, m := range jsImportFiles {
		listed[[2]string{m.module, m.file}] = true
		js := map[string]string{}
		for _, match := range jsDefLine.FindAllStringSubmatch(readRuntimeJS(t, m.file), -1) {
			if _, dup := js[match[1]]; dup {
				t.Errorf("%s: %s.%s is declared twice", m.file, m.module, match[1])
			}
			js[match[1]] = match[2]
		}
		rows := map[string]string{}
		for _, imp := range Registry {
			if imp.Module == m.module && imp.JSFile == m.file {
				rows[imp.Name] = jsSig(imp)
			}
		}
		if len(rows) == 0 {
			t.Errorf("the registry has no %s rows in %s", m.module, m.file)
		}
		total += len(rows)
		for _, name := range slices.Sorted(maps.Keys(rows)) {
			got, ok := js[name]
			switch {
			case !ok:
				t.Errorf("%s: missing def('%s', '%s', …) for registry row %s.%s", m.file, name, rows[name], m.module, name)
			case got != rows[name]:
				t.Errorf("%s: def('%s', '%s', …) but registry row %s.%s has signature '%s'", m.file, name, got, m.module, name, rows[name])
			}
		}
		for _, name := range slices.Sorted(maps.Keys(js)) {
			if _, ok := rows[name]; !ok {
				t.Errorf("%s: def('%s', '%s', …) has no registry row %s.%s", m.file, name, js[name], m.module, name)
			}
		}
	}
	for _, imp := range Registry {
		if imp.Module != "wb" && !listed[[2]string{imp.Module, imp.JSFile}] {
			t.Errorf("registry row %s.%s: module and JSFile %q are not a jsImportFiles pair", imp.Module, imp.Name, imp.JSFile)
		}
	}
	t.Logf("%d imports compared", total)
}

// jsCoreLine matches one "wb.<name> = function (<params>)" line of core.js.
var jsCoreLine = regexp.MustCompile(`(?m)^[ \t]*wb\.([a-z0-9_]+) = function \(([a-z, ]*)\)`)

// TestJSSyncCoreP4 checks that core.js defines both Phase 4 rows of module wb
// (P4a Part 0 section 9.2) with one JS parameter per wasm parameter (a String
// is ptr, len). TestJSSyncImports checks the P4c rows of the other modules.
func TestJSSyncCoreP4(t *testing.T) {
	params := map[string]int{}
	for _, m := range jsCoreLine.FindAllStringSubmatch(readRuntimeJS(t, "core.js"), -1) {
		n := 0
		if s := strings.TrimSpace(m[2]); s != "" {
			n = len(strings.Split(s, ","))
		}
		params[m[1]] = n
	}
	rows := 0
	for _, imp := range Registry {
		if imp.Phase != 4 || imp.Module != "wb" {
			continue
		}
		rows++
		want := 0
		for _, p := range imp.Params {
			want++
			if p == VStr {
				want++
			}
		}
		got, ok := params[imp.Name]
		switch {
		case imp.JSFile != "core.js":
			t.Errorf("row %s.%s: JSFile %q, want core.js", imp.Module, imp.Name, imp.JSFile)
		case !ok:
			t.Errorf("core.js: no line wb.%s = function (…)", imp.Name)
		case got != want:
			t.Errorf("core.js: wb.%s takes %d parameters, the wasm import %d", imp.Name, got, want)
		}
	}
	if rows != 2 {
		t.Errorf("%d Phase 4 rows, want 2", rows)
	}
}

func TestJSSyncKeys(t *testing.T) {
	src := readRuntimeJS(t, "input.js")
	const head = "const KEYS = [\n"
	start := strings.Index(src, head)
	if start < 0 {
		t.Fatalf("input.js: no line %q", strings.TrimSpace(head))
	}
	body := src[start+len(head):]
	end := strings.Index(body, "\n  ];")
	if end < 0 {
		t.Fatal(`input.js: the KEYS table has no closing line "  ];"`)
	}
	lines := strings.Split(body[:end], "\n")
	if len(lines) != len(Keys) {
		t.Errorf("input.js KEYS has %d rows, host.Keys has %d", len(lines), len(Keys))
	}
	for i, line := range lines {
		m := jsKeyRow.FindStringSubmatch(line)
		switch {
		case m == nil:
			t.Errorf("input.js KEYS row %d is not of the form \"  ['NAME', code, 'JSCode'],\": %q", i+1, line)
		case i >= len(Keys):
			t.Errorf("input.js KEYS row %d %s is extra: host.Keys has %d rows", i+1, strings.TrimSpace(line), len(Keys))
		default:
			code, _ := strconv.Atoi(m[2])
			if want := Keys[i]; m[1] != want.Name || code != want.Code || m[3] != want.JSCode {
				t.Errorf("input.js KEYS row %d is [%s %d %s], host.Keys row %d is [%s %d %s]", i+1, m[1], code, m[3], i+1, want.Name, want.Code, want.JSCode)
			}
		}
	}
	for i := len(lines); i < len(Keys); i++ {
		t.Errorf("input.js KEYS lacks row %d: [%s %d %s]", i+1, Keys[i].Name, Keys[i].Code, Keys[i].JSCode)
	}
}
