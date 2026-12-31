package desktopbackup

import (
	"archive/zip"
	"context"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func TestEmptyProjectsAndNestedWorkspace(t *testing.T) {
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	o := Options{
		Roots:  Roots{Workspace: filepath.Join(base, "ws"), Games: filepath.Join(base, "ws"), CYDData: filepath.Join(base, "cyd")},
		Budget: 1 << 20, StagingDir: t.TempDir(),
		Projects: []Project{{Kind: KindGameProject, Slug: "new", Empty: true}, {Kind: KindGameProject, Slug: "gone"}},
	}
	put(t, o.Roots.Workspace, "a.txt", "a")
	put(t, o.Roots.Workspace, "aurago-data.lock", "")
	check := func(what string, report Report, reason string) {
		t.Helper()
		if len(report.SkippedCounts) != 1 || report.SkippedCounts[reason] != 1 {
			t.Errorf("%s: %+v", what, report)
		}
	}
	selection, planned, err := Plan(context.Background(), o)
	if err != nil {
		t.Fatal(err)
	}
	check("plan", planned, ReasonProjectUnavailable)
	written, err := Write(context.Background(), zip.NewWriter(io.Discard), selection)
	if err != nil {
		t.Fatal(err)
	}
	check("write", written, ReasonProjectUnavailable)
	if written.Files != 1 || written.Omitted[OmittedInternal] != 1 {
		t.Errorf("the lock file must be left out as internal: %+v", written)
	}

	o.Projects = nil
	o.Roots.Workspace = filepath.Join(o.Roots.CYDData, "inside")
	if err := os.MkdirAll(o.Roots.Workspace, 0o755); err != nil {
		t.Fatal(err)
	}
	_, nested, err := Plan(context.Background(), o)
	if err != nil {
		t.Fatal(err)
	}
	check("workspace inside a data folder", nested, ReasonCollision)
}

func TestPrivateFiles(t *testing.T) {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	data := filepath.Join(root, "data")
	roots := Roots{Workspace: root, CYDData: filepath.Join(data, "cyd_creator")}
	private := PrivateFiles(roots, Own{ConfigPath: filepath.Join(root, "config.yaml"), DataDir: data})
	for rel, want := range map[string]bool{
		"config.yaml": true, ".env": true, "data/tokens.json": true, "data/systemguard-backup.json": true,
		"data/whatsapp/device.db": true, "data/code_studio/history.db": true, "data/anything": true,
		"data/cyd_creator/artifacts/ccb_1/firmware.bin": false, "notes.txt": false, "systemguard.json": false,
	} {
		if got := private(filepath.Join(root, filepath.FromSlash(rel))); got != want {
			t.Errorf("private(%s) = %v", rel, got)
		}
	}
}
