package models

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

type mirrorFile struct {
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type mirrorModels struct {
	Engine struct {
		Version  string                `json:"version"`
		Revision string                `json:"revision"`
		Files    map[string]mirrorFile `json:"files"`
	} `json:"engine"`
	Models map[string]struct {
		Repo     string `json:"repo"`
		Revision string `json:"revision"`
		File     string `json:"file"`
		Size     int64  `json:"size"`
		SHA256   string `json:"sha256"`
		License  string `json:"license"`
	} `json:"models"`
}

// TestMirrorJSModels checks that the MODELS block of the IDE's wasbas-models.js repeats the catalogue and the
// engine pin, and that the engine pin matches the vendor manifest.
func TestMirrorJSModels(t *testing.T) {
	src, err := os.ReadFile(filepath.Join("..", "..", "..", "ui", "js", "desktop", "apps", "wasbas", "wasbas-models.js"))
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`(?s)// MODELS-BEGIN\s*const MODELS = deepFreeze\((.*?)\);\s*// MODELS-END`).FindSubmatch(src)
	if m == nil {
		t.Fatal("no MODELS block between MODELS-BEGIN and MODELS-END")
	}
	var js mirrorModels
	if err := json.Unmarshal(m[1], &js); err != nil {
		t.Fatalf("MODELS is not JSON: %v", err)
	}
	if js.Engine.Version != EngineInfo.Version || js.Engine.Revision != EngineInfo.Revision {
		t.Errorf("engine version/revision %s/%s, want %s/%s", js.Engine.Version, js.Engine.Revision, EngineInfo.Version, EngineInfo.Revision)
	}
	if len(js.Engine.Files) != len(EngineInfo.Files) {
		t.Errorf("engine files: %d, want %d", len(js.Engine.Files), len(EngineInfo.Files))
	}
	for name, want := range EngineInfo.Files {
		if got := js.Engine.Files[name]; got.Size != want.Size || got.SHA256 != want.SHA256 {
			t.Errorf("engine %s = %+v, want %+v", name, got, want)
		}
	}
	cat := Catalog()
	if len(js.Models) != len(cat) {
		t.Errorf("%d models in JS, %d in the catalogue", len(js.Models), len(cat))
	}
	for _, want := range cat {
		got, ok := js.Models[want.Name]
		if !ok {
			t.Errorf("model %s missing in JS", want.Name)
			continue
		}
		if got.Repo != want.Repo || got.Revision != want.Revision || got.File != want.File || got.Size != want.Size || got.SHA256 != want.SHA256 || got.License != want.License {
			t.Errorf("model %s differs: JS %+v, Go %+v", want.Name, got, want)
		}
	}

	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "ui", "js", "vendor", "wasbas", "manifest.json"))
	if err != nil {
		t.Fatal(err)
	}
	var manifest struct {
		Files map[string]struct {
			Bytes  int64  `json:"bytes"`
			SHA256 string `json:"sha256"`
		} `json:"files"`
	}
	if err := json.Unmarshal(raw, &manifest); err != nil {
		t.Fatal(err)
	}
	for name, want := range EngineInfo.Files {
		got, ok := manifest.Files[name]
		if !ok || got.Bytes != want.Size || got.SHA256 != want.SHA256 {
			t.Errorf("vendor manifest %s = %+v (present %v), want size %d sha %s", name, got, ok, want.Size, want.SHA256)
		}
	}
}
