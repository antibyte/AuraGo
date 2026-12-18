package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRunModelsFlags(t *testing.T) {
	path := program(t, "Print 1\n")
	dir := t.TempDir()
	fake := filepath.Join(dir, "cactus.wasm")
	if err := os.WriteFile(fake, []byte("0123456789"), 0o644); err != nil {
		t.Fatal(err)
	}
	code, _, stderr := runCLI(t, "run", "--models", dir, "--engine", fake, path)
	if code != 2 || !strings.Contains(stderr, "run: --engine is not the pinned cactus.wasm") {
		t.Fatalf("fake engine: exit %d, stderr %q", code, stderr)
	}
	code, _, stderr = runCLI(t, "run", "--models", dir, "--engine", filepath.Join(dir, "none.wasm"), path)
	if code != 2 || !strings.Contains(stderr, "run: --engine: ") {
		t.Fatalf("missing engine: exit %d, stderr %q", code, stderr)
	}
	if code, _, _ := runCLI(t, "run", "--ai-budget-ms", "-1", path); code != 2 {
		t.Fatalf("negative budget: exit %d, want 2", code)
	}
}
