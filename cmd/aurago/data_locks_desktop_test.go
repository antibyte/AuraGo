package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/config"
	"aurago/internal/desktopbackup"
	"aurago/internal/desktoprestore"
	"aurago/internal/restorepending"
)

// A crash after config.yaml was published leaves a configuration that names
// other desktop folders than the interrupted swap started with.
func TestStartupRestoreRetriesWithThePreviousDesktopFolders(t *testing.T) {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "config.yaml")
	configText := func(workspace string) string {
		return "virtual_desktop:\n  workspace_dir: " + filepath.ToSlash(filepath.Join(root, workspace)) +
			"\ndirectories:\n  data_dir: ./data\nsqlite:\n  game_maker_path: ./data/game.db\n"
	}
	note := filepath.Join(root, "first", "note.txt")
	for path, content := range map[string]string{file: configText("first"), note: "old"} {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	index := desktopbackup.NewIndexWriter("linux")
	sum := sha256.Sum256([]byte("new"))
	if err := index.Add(desktopbackup.Entry{Path: "desktop/files/note.txt", Size: 3, SHA256: hex.EncodeToString(sum[:])}); err != nil {
		t.Fatal(err)
	}
	w, _ := zw.Create("desktop/files/note.txt")
	_, _ = io.WriteString(w, "new")
	w, _ = zw.Create(desktopbackup.IndexPath)
	_, _ = index.WriteTo(w)
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	staging := t.TempDir()
	if err := os.WriteFile(restorepending.StageFilePath(staging, "config.yaml"), []byte(configText("second")), 0o600); err != nil {
		t.Fatal(err)
	}
	payloadFile := filepath.Join(staging, "payload.zip")
	info, err := desktoprestore.WritePayload(t.Context(), payloadFile, zr.File)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := restorepending.StageWithChanges(root, staging, []restorepending.Entry{{Clean: "config.yaml", Mode: 0o600}}, nil,
		&restorepending.DesktopPayload{File: payloadFile, SHA256: info.SHA256, Bytes: info.Bytes, Entries: info.Entries}); err != nil {
		t.Fatal(err)
	}

	// Crash between publishing the configuration and swapping the files.
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	before, err := config.LoadReadOnly(file)
	if err != nil {
		t.Fatal(err)
	}
	crashing := startupRestoreOptions(file, before, log)
	crashing.Validate = func() error { panic("crash") }
	func() {
		defer func() { _ = recover() }()
		_, _ = restorepending.Apply(root, crashing)
	}()
	if got, _ := os.ReadFile(note); string(got) != "old" || !restorepending.ReadState(root).Pending {
		t.Fatalf("unexpected crash state: note %q", got)
	}

	locks := make(dataDirectoryLocks)
	defer locks.close()
	if _, err := prepareStartupRestore(file, true, locks, log); err != nil {
		t.Fatal(err)
	}
	state := restorepending.ReadState(root)
	if state.Pending || state.Last == nil || state.Last.Status != restorepending.StatusApplied {
		t.Fatalf("restore result: %+v", state.Last)
	}
	if got, err := os.ReadFile(note); err != nil || string(got) != "new" {
		t.Fatalf("note = %q, %v", got, err)
	}
}
