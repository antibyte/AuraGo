package prompts

import (
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestModuleSnapshotOneRequest(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "fixture.md")
	stamp := time.Unix(1600000000, 0)
	write := func(content string) {
		t.Helper()
		if err := os.WriteFile(path, []byte(content), 0600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(path, stamp, stamp); err != nil {
			t.Fatal(err)
		}
	}
	logger := slog.Default()
	write("version A")
	ctx := WithModuleSnapshot(t.Context(), dir, logger)
	first := modulesForBuild(ctx, dir, logger)
	if !promptModulesContain(first, "version A") {
		t.Fatal("missing initial module")
	}
	write("version B")
	if retry := modulesForBuild(ctx, dir, logger); &retry[0] != &first[0] || !promptModulesContain(retry, "version A") {
		t.Fatal("layout retry read a different snapshot")
	}
	next := WithModuleSnapshot(t.Context(), dir, logger)
	if !promptModulesContain(modulesForBuild(next, dir, logger), "version B") {
		t.Fatal("missed same-size, same-time rewrite")
	}
	write("version C")
	ClearPromptCache()
	if !promptModulesContain(modulesForBuild(next, dir, logger), "version C") {
		t.Fatal("explicit invalidation ignored")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if promptModulesContain(loadPromptModules(dir, logger), "version C") {
		t.Fatal("deleted module survived")
	}
}
