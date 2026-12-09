package manual

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// repoRoot returns the repository root or stops the test.
func repoRoot(t *testing.T) string {
	t.Helper()
	root, err := RepoRoot()
	if err != nil {
		t.Fatal(err)
	}
	return root
}

// readJSON decodes the JSON file at path into v or stops the test.
func readJSON(t *testing.T, path string, v any) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, v); err != nil {
		t.Fatalf("%s: %v", path, err)
	}
}

// TestExamples runs every example of examples.json on the interpreter
// (Part 0 section 10.1); a failure names the Markdown source and line.
func TestExamples(t *testing.T) {
	root := repoRoot(t)
	examples, err := LoadExamples(filepath.Join(root, "ui", "wasbas-manual", "examples.json"))
	if err != nil {
		t.Fatal(err)
	}
	if len(examples) == 0 {
		t.Fatal("examples.json lists no examples")
	}
	assets := AssetLoader(filepath.Join(root, "documentation", "wasbas-manual", "assets"))
	for _, e := range examples {
		t.Run(e.ID, func(t *testing.T) {
			if err := RunExample(context.Background(), e, assets); err != nil {
				t.Errorf("documentation/wasbas-manual/%s:%d: %v", e.Source, e.Line, err)
			}
		})
	}
}
