package restorepending

import (
	"path/filepath"
	"slices"
	"testing"
)

func TestAffectedDataDirectoriesIncludesMappedTargetsAndRollback(t *testing.T) {
	root, mapped, previous := t.TempDir(), t.TempDir(), t.TempDir()
	staging, entries := stageFiles(t, root, map[string]string{"data/a.db": "db", "data/vectordb/documents.sqlite": "corpus"}, nil)
	id, err := Stage(root, staging, entries)
	if err != nil {
		t.Fatal(err)
	}
	rb := filepath.Join(dataDir(root), rollbackDirName, id)
	write(t, filepath.Join(rb, markerName), "sealed")
	if err := writeJSON(filepath.Join(rb, recordsName), []record{{Dest: filepath.Join(previous, "old.db")}}); err != nil {
		t.Fatal(err)
	}
	pendingBefore := read(t, filepath.Join(pendingDir(root), manifestName))
	dirs, err := AffectedDataDirectories(root, Options{ResolveDirs: func() (Dirs, error) { return Dirs{VectorDB: mapped}, nil }})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{filepath.Join(root, "data"), mapped, previous} {
		if !slices.Contains(dirs, want) {
			t.Errorf("missing %s in %v", want, dirs)
		}
	}
	if got := read(t, filepath.Join(pendingDir(root), manifestName)); got != pendingBefore {
		t.Fatal("read-only resolution changed pending restore")
	}
}

// A lock file inside a skill package would become part of the package.
func TestAffectedDataDirectoriesLocksBaseFolders(t *testing.T) {
	root := t.TempDir()
	staging, entries := stageFiles(t, root, map[string]string{
		"agent_workspace/agent_skills/pkg/SKILL.md": "x", "agent_workspace/agent_skills/pkg/refs/a.md": "x",
		"data/findit-images/a.png": "x", "data/sub/app.db": "db",
	}, map[string]bool{"data/sub/app.db": true})
	id, err := Stage(root, staging, entries)
	if err != nil {
		t.Fatal(err)
	}
	rb := filepath.Join(dataDir(root), rollbackDirName, id)
	write(t, filepath.Join(rb, markerName), "sealed")
	skills := filepath.Join(root, "agent_workspace", "agent_skills")
	if err := writeJSON(filepath.Join(rb, recordsName), []record{{Dest: filepath.Join(skills, "old", "SKILL.md")}}); err != nil {
		t.Fatal(err)
	}
	dirs, err := AffectedDataDirectories(root, Options{})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{skills, dataDir(root), filepath.Join(dataDir(root), "sub")}
	slices.Sort(want)
	slices.Sort(dirs)
	if !slices.Equal(dirs, want) {
		t.Fatalf("dirs = %v, want %v", dirs, want)
	}
}
