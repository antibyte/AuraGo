package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// AuraSaga guards. The engine is a folder of classic scripts that assets/aura-saga/modules.json lists in load order;
// these tests check the module list against the folder, the DOM-free rules of the core modules (plan section 0 of
// docs/superpowers/plans/2026-12-04-aura-saga-p1-core-engine.md) and the locale folder of the test story "probe".

const (
	auraSagaModuleDir     = "js/desktop/apps/aura-saga"
	auraSagaProbeLangDir  = "lang/aura-saga/probe"
	auraSagaCoreLineLimit = 700
	auraSagaLoaderLine    = "})(typeof window !== 'undefined' ? window : globalThis);"
)

type auraSagaModule struct {
	File string `json:"file"`
	Kind string `json:"kind"`
}

type auraSagaManifest struct {
	Version int              `json:"version"`
	Base    string           `json:"base"`
	Modules []auraSagaModule `json:"modules"`
}

type auraSagaForbiddenRule struct {
	name string
	re   *regexp.Regexp
}

// The forbidden constructs of plan section 0. Member access such as state.window.x is not the browser global, so
// window., document., eval(, import( and fetch( only count when no '.' or identifier character precedes them.
var auraSagaForbidden = []auraSagaForbiddenRule{
	{"Math.random(", regexp.MustCompile(`Math\.random\(`)},
	{"Date.now(", regexp.MustCompile(`Date\.now\(`)},
	{"setTimeout", regexp.MustCompile(`setTimeout`)},
	{"setInterval", regexp.MustCompile(`setInterval`)},
	{"requestAnimationFrame", regexp.MustCompile(`requestAnimationFrame`)},
	{"document.", regexp.MustCompile(`(?m)(^|[^.\w$])document\.`)},
	{"window.", regexp.MustCompile(`(?m)(^|[^.\w$])window\.`)},
	{"localStorage.", regexp.MustCompile(`localStorage\.`)},
	{".innerHTML", regexp.MustCompile(`\.innerHTML`)},
	{"eval(", regexp.MustCompile(`(?m)(^|[^.\w$])eval\(`)},
	{"new Function", regexp.MustCompile(`new Function`)},
	{"import(", regexp.MustCompile(`(?m)(^|[^.\w$])import\(`)},
	{"fetch(", regexp.MustCompile(`(?m)(^|[^.\w$])fetch\(`)},
	{"http://", regexp.MustCompile(`http://`)},
	{"https://", regexp.MustCompile(`https://`)},
}

var auraSagaHeaderRE = regexp.MustCompile(`^/\* AuraSaga ([a-z0-9-]+): \S.*\. DOM-free\. \*/$`)

func loadAuraSagaManifest(t *testing.T) auraSagaManifest {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join("..", "assets", "aura-saga", "modules.json"))
	if err != nil {
		t.Fatalf("read assets/aura-saga/modules.json: %v", err)
	}
	var manifest auraSagaManifest
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatalf("parse assets/aura-saga/modules.json: %v", err)
	}
	if len(manifest.Modules) == 0 {
		t.Fatal("assets/aura-saga/modules.json lists no modules")
	}
	return manifest
}

func TestAuraSagaModulesExist(t *testing.T) {
	manifest := loadAuraSagaManifest(t)
	if manifest.Version != 1 {
		t.Errorf("modules.json version = %d, want 1", manifest.Version)
	}
	if manifest.Base != "/"+auraSagaModuleDir+"/" {
		t.Errorf("modules.json base = %q, want %q", manifest.Base, "/"+auraSagaModuleDir+"/")
	}
	nameRE := regexp.MustCompile(`^[a-z0-9-]+\.js$`)
	listed := map[string]bool{}
	for _, m := range manifest.Modules {
		if !nameRE.MatchString(m.File) {
			t.Errorf("modules.json: bad file name %q", m.File)
		}
		if listed[m.File] {
			t.Errorf("modules.json: %s appears twice", m.File)
		}
		listed[m.File] = true
		if m.Kind != "core" && m.Kind != "dom" {
			t.Errorf("modules.json: %s has kind %q, want core or dom", m.File, m.Kind)
		}
		if _, err := os.Stat(filepath.Join(auraSagaModuleDir, m.File)); err != nil {
			t.Errorf("%s is listed in modules.json but not readable in %s: %v", m.File, auraSagaModuleDir, err)
		}
	}
	entries, err := os.ReadDir(auraSagaModuleDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaModuleDir, err)
	}
	var files []string
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".js") {
			files = append(files, e.Name())
		}
	}
	sort.Strings(files)
	for _, name := range files {
		if !listed[name] {
			t.Errorf("%s is in %s but not listed in assets/aura-saga/modules.json", name, auraSagaModuleDir)
		}
	}
}

func TestAuraSagaCoreModulesAreDOMFree(t *testing.T) {
	core := 0
	for _, m := range loadAuraSagaManifest(t).Modules {
		if m.Kind != "core" {
			continue
		}
		core++
		raw, err := os.ReadFile(filepath.Join(auraSagaModuleDir, m.File))
		if err != nil {
			t.Errorf("core module %s: %v", m.File, err)
			continue
		}
		src := strings.ReplaceAll(string(raw), "\r\n", "\n")
		lines := strings.Split(strings.TrimRight(src, "\n"), "\n")
		if len(lines) >= auraSagaCoreLineLimit {
			t.Errorf("core module %s has %d lines, the limit is below %d", m.File, len(lines), auraSagaCoreLineLimit)
		}
		name := strings.TrimSuffix(m.File, ".js")
		if hm := auraSagaHeaderRE.FindStringSubmatch(lines[0]); hm == nil || hm[1] != name {
			t.Errorf("core module %s must start with /* AuraSaga %s: <summary>. DOM-free. */, found %q", m.File, name, lines[0])
		}
		last := len(lines) - 1
		if strings.TrimSpace(lines[last]) != auraSagaLoaderLine {
			t.Errorf("core module %s must end with %s", m.File, auraSagaLoaderLine)
		} else {
			lines = lines[:last]
		}
		body := strings.Join(lines, "\n")
		for _, f := range auraSagaForbidden {
			if loc := f.re.FindStringIndex(body); loc != nil {
				t.Errorf("core module %s:%d contains forbidden %s", m.File, 1+strings.Count(body[:loc[1]], "\n"), f.name)
			}
		}
	}
	if core == 0 {
		t.Error("assets/aura-saga/modules.json has no core module")
	}
}

func TestAuraSagaProbeLocaleFolder(t *testing.T) {
	entries, err := os.ReadDir(auraSagaProbeLangDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaProbeLangDir, err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	if len(names) != 1 || names[0] != "de.json" {
		t.Fatalf("%s must hold exactly de.json (a folder with en.json needs all 16 locales), found %v", auraSagaProbeLangDir, names)
	}
	raw, err := os.ReadFile(filepath.Join(auraSagaProbeLangDir, "de.json"))
	if err != nil {
		t.Fatalf("read %s/de.json: %v", auraSagaProbeLangDir, err)
	}
	var values map[string]any
	if err := json.Unmarshal(raw, &values); err != nil {
		t.Fatalf("%s/de.json is not a flat JSON object: %v", auraSagaProbeLangDir, err)
	}
	if len(values) == 0 {
		t.Fatalf("%s/de.json is empty", auraSagaProbeLangDir)
	}
	for key, v := range values {
		s, ok := v.(string)
		if !ok {
			t.Errorf("%s/de.json: %s is not a string", auraSagaProbeLangDir, key)
			continue
		}
		if !strings.HasPrefix(key, "saga.probe.") {
			t.Errorf("%s/de.json: key %s does not start with saga.probe.", auraSagaProbeLangDir, key)
		}
		if strings.TrimSpace(s) == "" {
			t.Errorf("%s/de.json: %s is empty", auraSagaProbeLangDir, key)
		}
	}
}
