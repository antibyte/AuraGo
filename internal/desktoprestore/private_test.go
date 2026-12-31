package desktoprestore

import (
	"context"
	"path/filepath"
	"testing"

	"aurago/internal/desktopbackup"
)

func TestMovedAsideAndPrivateFiles(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, "separate")
	put(t, filepath.Join(f.roots.Games, "Games", "snake", "node_modules", "lib.js"), "cache")
	config := filepath.Join(f.roots.Workspace, "home", "config.yaml")
	f.entries["desktop/files/home/.env"] = "FOREIGN=1"
	private := desktopbackup.PrivateFiles(f.roots, desktopbackup.Own{ConfigPath: config, DataDir: f.roots.GameData})
	p := payload(t, f.entries)
	c, err := p.Classify(ctx, f.roots, private)
	if err != nil {
		t.Fatal(err)
	}
	// extra.js is only in the live project; node_modules is left out on purpose.
	if c.ProjectsReplaced != 1 || c.MovedAside != 1 || c.SkippedCounts[ReasonCollision] != 1 {
		t.Fatalf("changes = %+v", c)
	}
	options := f.options()
	options.Private = private
	if err := Prepare(ctx, p, f.roots, "r1", options); err != nil {
		t.Fatal(err)
	}
	if err := Swap(ctx, f.roots, "r1", SwapOptions{}); err != nil {
		t.Fatal(err)
	}
	if exists(filepath.Join(f.roots.Workspace, "home", ".env")) {
		t.Fatal(".env was written")
	}
	if s, err := Result(f.roots, "r1"); err != nil || s.MovedAside != 1 {
		t.Fatalf("result = %+v, %v", s, err)
	}
}
