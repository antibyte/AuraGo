package desktopbackup

import (
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
)

func TestCheckPathAndFoldKey(t *testing.T) {
	tests := []struct {
		path           string
		linux, windows bool
	}{
		{"a/b.txt", true, true},
		{".git/config", true, true},
		{"", false, false},
		{"/abs", false, false},
		{"a//b", false, false},
		{"a/../b", false, false},
		{"./a", false, false},
		{`a\b`, false, false},
		{"a\x00", false, false},
		{"a\nb", false, false},
		{"\xff", false, false},
		{strings.Repeat("x", 256), false, false},
		{strings.Repeat("\u00e4", 200), false, true}, // 400 bytes, 200 UTF-16 units
		{"what?.txt", true, false},
		{"a:b", true, false},
		{"dot.", true, false},
		{"space ", true, false},
		{"Pictures/com1 .png", true, false},
		{"nul", true, false},
	}
	for _, tt := range tests {
		for goos, want := range map[string]bool{"linux": tt.linux, "windows": tt.windows} {
			if err := CheckPath(tt.path, goos); (err == nil) != want {
				t.Errorf("CheckPath(%q, %s) = %v", tt.path, goos, err)
			}
		}
	}
	for goos, same := range map[string]bool{"linux": false, "windows": true, "darwin": true} {
		if got := FoldKey("A.txt", goos) == FoldKey("a.txt", goos); got != same {
			t.Errorf("FoldKey on %s: same = %t", goos, got)
		}
	}
	if FoldKey("\u00e4", "darwin") != FoldKey("a\u0308", "darwin") {
		t.Error("macOS names differ by normalization form")
	}
}

func TestKindOfAndDestination(t *testing.T) {
	sha := "ab" + strings.Repeat("0", 62)
	r := Roots{Workspace: "ws", CYDData: "cyd", Games: "games", GameData: "data"}
	tests := []struct {
		path, kind, root, rel string
	}{
		{"desktop/files/CYD/x/y", KindFile, "ws", "CYD/x/y"},
		{"desktop/cyd/my-p", KindCYDProject, "ws", "CYD/my-p"},
		{"desktop/cyd/my-p/src/a", KindCYDProject, "ws", "CYD/my-p/src/a"},
		{"desktop/games/pong-2/index.html", KindGameProject, "games", "Games/pong-2/index.html"},
		{"desktop/cyd_blobs/ab/" + sha, KindCYDBlob, "cyd", "blobs/ab/" + sha},
		{"desktop/cyd_artifacts/ccb_01/fonts/f.c", KindCYDArtifact, "cyd", "artifacts/ccb_01/fonts/f.c"},
		{"desktop/game_blobs/ab/" + sha, KindGameBlob, "data", "game_maker_blobs/ab/" + sha},
	}
	for _, tt := range tests {
		item, err := KindOf(tt.path)
		root, rel, destErr := Destination(r, tt.path)
		if err != nil || destErr != nil || item.Kind != tt.kind || root != tt.root || rel != tt.rel {
			t.Errorf("%s: kind %q, root %q, rel %q, errors %v / %v", tt.path, item.Kind, root, rel, err, destErr)
		}
	}
	for _, bad := range []string{
		"desktop/files", "desktop/other/x", "files/a", "desktop/files/.Aurago-Restore/x",
		"desktop/cyd/Bad_Slug/a", "desktop/games/-x", "desktop/cyd_artifacts/nope/a",
		"desktop/cyd_blobs/cd/" + sha, "desktop/game_blobs/ab/" + sha + "/x", "desktop/cyd_blobs/ab",
	} {
		if _, err := KindOf(bad); err == nil {
			t.Errorf("KindOf(%q) accepted", bad)
		}
	}
	for _, bad := range []string{IndexPath, "desktop/games/pong"} {
		if _, _, err := Destination(Roots{}, bad); err == nil {
			t.Errorf("Destination(%q) without roots accepted", bad)
		}
	}
}

func TestRootsFromConfigResolvesMissingFolders(t *testing.T) {
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = filepath.Join(base, "agent")
	cfg.Directories.DataDir = filepath.Join(base, "data")
	cfg.GameMaker.WorkspacePath = filepath.Join(base, "games", "not", "there")
	cfg.SQLite.GameMakerPath = filepath.Join(base, "db", "game_maker.db")
	want := Roots{
		Workspace: filepath.Join(base, "agent", "virtual_desktop"),
		CYDData:   filepath.Join(base, "data", "cyd_creator"),
		Games:     filepath.Join(base, "games", "not", "there"),
		GameData:  filepath.Join(base, "db"),
	}
	if got := RootsFromConfig(cfg); got != want {
		t.Fatalf("roots = %+v, want %+v", got, want)
	}
}
