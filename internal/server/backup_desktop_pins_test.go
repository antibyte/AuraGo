package server

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/restorepending"

	"gopkg.in/yaml.v3"
)

// A real config.yaml has top-level lists, which the pins must cope with.
func TestBackupImportPinsFoldersOfARealConfig(t *testing.T) {
	f := newDesktopBackupFixture(t)
	writeTestFile(t, f.s.Cfg.ConfigPath, "virtual_desktop:\n  workspace_dir: agent_workspace/workdir/desktop\n"+
		"game_maker:\n  workspace_path: ./agent_workspace/workdir/desktop\nsqlite:\n  game_maker_path: ./data/game_maker.db\n")

	template, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	var doc yaml.Node
	if err := yaml.Unmarshal(template, &doc); err != nil {
		t.Fatal(err)
	}
	foreignData := filepath.ToSlash(filepath.Join(t.TempDir(), "other"))
	for _, set := range [][3]string{
		{"virtual_desktop", "workspace_dir", "mein/schreibtisch"},
		{"game_maker", "workspace_path", "mein/spiele"},
		{"sqlite", "game_maker_path", "./data/apps/game_maker.db"},
		{"sqlite", "cyd_creator_path", "./data/apps/cyd_creator.db"},
		{"directories", "data_dir", foreignData},
	} {
		section := agoConfigYAMLField(doc.Content[0], set[0])
		*agoConfigYAMLField(section, set[1]) = yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: set[2]}
	}
	foreign, err := yaml.Marshal(&doc)
	if err != nil {
		t.Fatal(err)
	}

	rec := importArchiveForTest(t, f.s, map[string][]byte{
		"config.yaml":              foreign,
		"data/apps/game_maker.db":  makeUserVersionDB(t, 0),
		"data/apps/cyd_creator.db": makeUserVersionDB(t, 0),
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("import: %d %s", rec.Code, rec.Body.String())
	}
	root, _ := restorepending.ConfigRoot(f.s.Cfg.ConfigPath)
	data, err := os.ReadFile(restorepending.StagedPath(root, "config.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	var staged map[string]any
	if err := yaml.Unmarshal(data, &staged); err != nil {
		t.Fatal(err)
	}
	for _, want := range [][3]string{
		// As the running file spells them.
		{"virtual_desktop", "workspace_dir", "agent_workspace/workdir/desktop"},
		{"game_maker", "workspace_path", "./agent_workspace/workdir/desktop"},
		{"sqlite", "game_maker_path", "./data/game_maker.db"},
		// The running file does not name these two.
		{"sqlite", "cyd_creator_path", filepath.ToSlash(f.s.Cfg.SQLite.CYDCreatorPath)},
		{"directories", "data_dir", filepath.ToSlash(f.data)},
	} {
		if got := agoConfigString(staged, want[0], want[1]); got != want[2] {
			t.Errorf("%s.%s = %q, want %q", want[0], want[1], got, want[2])
		}
	}
	for _, name := range []string{"game_maker_path.db", "cyd_creator_path.db"} {
		if _, err := os.Stat(restorepending.StagedPath(root, config.SQLiteArchivePrefix+name)); err != nil {
			t.Errorf("%s was not redirected to the running file: %v", name, err)
		}
	}
	if !strings.Contains(string(data), "email_accounts: []") {
		t.Error("the fixture lost its top-level lists")
	}
}
