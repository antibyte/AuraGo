package manual

import (
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"
)

// TestCoverage checks that every keyword, builtin, type, diagnostic, runtime
// error and public prelude class and member has a handbook entry (Part 0
// section 10.2). With "coverage": "partial" it only logs what is missing.
func TestCoverage(t *testing.T) {
	root := repoRoot(t)
	var manual struct {
		Coverage string `json:"coverage"`
	}
	readJSON(t, filepath.Join(root, "documentation", "wasbas-manual", "manual.json"), &manual)
	var index struct {
		Anchors map[string]json.RawMessage `json:"anchors"`
		Names   map[string]string          `json:"names"`
	}
	readJSON(t, filepath.Join(root, "ui", "wasbas-manual", "index.json"), &index)
	want, err := ExpectedNames()
	if err != nil {
		t.Fatal(err)
	}
	var missing []string
	for _, name := range want {
		anchor, ok := index.Names[name]
		if !ok {
			missing = append(missing, name)
			continue
		}
		if _, ok := index.Anchors[anchor]; !ok {
			missing = append(missing, name+" (anchor "+anchor+" does not exist)")
		}
	}
	switch manual.Coverage {
	case "partial":
		t.Logf("coverage is partial: %d of %d names have no entry", len(missing), len(want))
		if len(missing) > 0 {
			t.Logf("first missing: %s", strings.Join(missing[:min(20, len(missing))], ", "))
		}
	case "complete":
		for _, m := range missing {
			t.Errorf("no handbook entry for %s", m)
		}
	default:
		t.Fatalf("manual.json coverage is %q, want partial or complete", manual.Coverage)
	}
}
