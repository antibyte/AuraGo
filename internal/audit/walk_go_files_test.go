package audit

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestWalkGoFilesRespectsGitignore(t *testing.T) {
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git not on PATH")
	}
	dir := t.TempDir()
	if out, err := exec.Command("git", "-C", dir, "init", "-q").CombinedOutput(); err != nil {
		t.Skipf("git init failed: %v %s", err, out)
	}
	write := func(rel, content string) {
		p := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write(".gitignore", "tmp/\n")
	write("tmp/copy/x.go", "package copy\n")
	write("pkg/y.go", "package pkg\n")

	var visited []string
	walkGoFiles(t, dir, func(path, _ string) { visited = append(visited, path) })
	if len(visited) != 1 || !strings.HasSuffix(visited[0], "pkg/y.go") {
		t.Fatalf("visited = %v, want only pkg/y.go", visited)
	}
}
