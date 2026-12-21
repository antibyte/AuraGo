package speech

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

var vendorDir = filepath.Join("..", "..", "..", "ui", "js", "vendor", "wasbas")

// pinSources lists every copy of EngineInfo.Files outside this package.
var pinSources = []struct {
	name string
	read func() (map[string]File, error)
}{
	{"ui/js/vendor/wasbas/manifest.json", manifestPins},
	{"ui/js/desktop/apps/wasbas/wasbas-speech.js", jsSpeechPins},
}

// jsSpeechPins reads the SPEECH-BEGIN/END block of the IDE's wasbas-speech.js (the page check and the export check).
func jsSpeechPins() (map[string]File, error) {
	src, err := os.ReadFile(filepath.Join("..", "..", "..", "ui", "js", "desktop", "apps", "wasbas", "wasbas-speech.js"))
	if err != nil {
		return nil, err
	}
	m := regexp.MustCompile(`(?s)// SPEECH-BEGIN\s*const SPEECH = deepFreeze\((.*?)\);\s*// SPEECH-END`).FindSubmatch(src)
	if m == nil {
		return nil, errors.New("no SPEECH block between SPEECH-BEGIN and SPEECH-END")
	}
	var js struct {
		Files map[string]struct {
			Size   int64  `json:"size"`
			SHA256 string `json:"sha256"`
		} `json:"files"`
	}
	if err := json.Unmarshal(m[1], &js); err != nil {
		return nil, err
	}
	out := make(map[string]File, len(js.Files))
	for name, f := range js.Files {
		out[name] = File{Size: f.Size, SHA256: f.SHA256}
	}
	return out, nil
}

func manifestPins() (map[string]File, error) {
	raw, err := os.ReadFile(filepath.Join(vendorDir, "manifest.json"))
	if err != nil {
		return nil, err
	}
	var m struct {
		Files map[string]struct {
			Bytes  int64  `json:"bytes"`
			SHA256 string `json:"sha256"`
		} `json:"files"`
	}
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	out := make(map[string]File, len(m.Files))
	for name, f := range m.Files {
		out[name] = File{Size: f.Bytes, SHA256: f.SHA256}
	}
	return out, nil
}

// TestSpeechPinsMirror checks that every copy of the speech engine pins equals EngineInfo. The manifest is written
// from the SPEECH block of scripts/build-wasbas-vendor.mjs, which npm run check:wasbas-vendor keeps current.
func TestSpeechPinsMirror(t *testing.T) {
	if len(EngineInfo.Files) != 3 {
		t.Fatalf("EngineInfo pins %d files, want 3", len(EngineInfo.Files))
	}
	for _, src := range pinSources {
		got, err := src.read()
		if err != nil {
			t.Fatalf("%s: %v", src.name, err)
		}
		for name, want := range EngineInfo.Files {
			if g, ok := got[name]; !ok || g != want {
				t.Errorf("%s: %s = %+v (present %v), want %+v", src.name, name, g, ok, want)
			}
		}
	}
}
