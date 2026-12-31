package restorepending

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"aurago/internal/config"
	"aurago/internal/desktopbackup"
	"aurago/internal/desktoprestore"
	"aurago/internal/restoreguard"
)

func desktopFixture(t *testing.T) (string, desktopbackup.Roots, Options) {
	t.Helper()
	root, err := ConfigRoot(filepath.Join(t.TempDir(), "config.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	data := filepath.Join(root, "data")
	r := desktopbackup.Roots{
		Workspace: filepath.Join(root, "workspace"),
		CYDData:   filepath.Join(data, "cyd_creator"),
		Games:     filepath.Join(root, "games"),
		GameData:  data,
	}
	write(t, filepath.Join(r.Workspace, "note.txt"), "old note")
	write(t, filepath.Join(r.CYDData, "transactions", "publish_1.json"), "cyd receipt")
	write(t, filepath.Join(r.GameData, "transactions", "game.json"), "game receipt")
	write(t, filepath.Join(data, "cyd_creator.db"), "old cyd")
	opts := Options{
		ResolveDesktopRoots: func() (desktopbackup.Roots, error) { return r, nil },
		ResolveDirs: func() (Dirs, error) {
			return Dirs{SQLite: map[string]string{
				config.SQLiteArchivePrefix + "cyd_creator_path.db": filepath.Join(data, "cyd_creator.db"),
				config.SQLiteArchivePrefix + "game_maker_path.db":  filepath.Join(data, "game_maker.db"),
			}}, nil
		},
	}
	return root, r, opts
}

func stageDesktop(t *testing.T, root, content string) {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	index := desktopbackup.NewIndexWriter("linux")
	sum := sha256.Sum256([]byte(content))
	name := "desktop/files/note.txt"
	if err := index.Add(desktopbackup.Entry{Path: name, Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}); err != nil {
		t.Fatal(err)
	}
	w, _ := zw.Create(name)
	_, _ = io.WriteString(w, content)
	w, _ = zw.Create(desktopbackup.IndexPath)
	_, _ = index.WriteTo(w)
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	staging, entries := stageFiles(t, root, map[string]string{"config.yaml": "new"}, nil)
	file := filepath.Join(staging, "desktop.zip")
	info, err := desktoprestore.WritePayload(t.Context(), file, zr.File)
	if err != nil {
		t.Fatal(err)
	}
	payload := &DesktopPayload{File: file, SHA256: info.SHA256, Bytes: info.Bytes, Entries: info.Entries}
	if _, err := StageWithChanges(root, staging, entries, nil, payload); err != nil {
		t.Fatal(err)
	}
}

func TestOldArchiveMovesReceiptsAsideAndGuardsWithoutLockingUserFolders(t *testing.T) {
	root, r, opts := desktopFixture(t)
	write(t, filepath.Join(r.Workspace, "CYD", "lamp", "main.ino"), "known")
	write(t, filepath.Join(r.Workspace, "CYD", "newer", "main.ino"), "unknown")
	restored := filepath.Join(t.TempDir(), "cyd.db")
	db, err := sql.Open("sqlite", restored)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TABLE cc_projects(slug TEXT); INSERT INTO cc_projects VALUES('lamp')`); err != nil {
		t.Fatal(err)
	}
	db.Close()
	// The old layout for CYD, the portable name for the Game Maker.
	staging, entries := stageFiles(t, root, map[string]string{
		"data/cyd_creator.db":             read(t, restored),
		"data/.sqlite/game_maker_path.db": "new game db",
	}, map[string]bool{"data/cyd_creator.db": true, "data/.sqlite/game_maker_path.db": true})
	for i := range entries {
		if isPortableSQLitePath(entries[i].Clean) {
			entries[i].PinnedDestination = filepath.Join(r.GameData, "game_maker.db")
		}
	}
	if _, err := Stage(root, staging, entries); err != nil {
		t.Fatal(err)
	}

	dirs, err := AffectedDataDirectories(root, opts)
	if err != nil || !slices.Contains(dirs, r.CYDData) || !slices.Contains(dirs, r.GameData) {
		t.Fatalf("dirs = %v, %v", dirs, err)
	}
	for _, dir := range dirs {
		if within(r.Workspace, dir) || within(r.Games, dir) {
			t.Fatalf("user folder %s would get a lock file", dir)
		}
	}
	res, err := Apply(root, opts)
	if err != nil || res.Status != StatusApplied {
		t.Fatalf("res=%+v err=%v", res, err)
	}
	for _, data := range []string{r.CYDData, r.GameData} {
		if !restoreguard.Active(data) || exists(filepath.Join(data, "transactions")) {
			t.Fatalf("%s is not protected", data)
		}
	}
	if res.Desktop == nil || !res.Desktop.Protected || len(res.Desktop.KeptPaths) != 2 ||
		!slices.Equal(res.Desktop.UnknownProjects, []string{"newer"}) {
		t.Fatalf("desktop = %+v", res.Desktop)
	}
	old := filepath.Join(r.CYDData, desktopbackup.RestoreDirName, res.ID, "old", "transactions", "publish_1.json")
	if read(t, old) != "cyd receipt" {
		t.Fatal("receipt not kept")
	}
}

func TestApplyDesktopPayloadResumesAndRollsBack(t *testing.T) {
	root, r, opts := desktopFixture(t)
	note := filepath.Join(r.Workspace, "note.txt")

	// A later failure leaves neither prepared data nor changes behind.
	stageDesktop(t, root, "new note")
	failing := opts
	failing.afterPublish = func(int, Entry) error { return errors.New("boom") }
	if res, err := Apply(root, failing); err == nil || res.Status != StatusRolledBack {
		t.Fatalf("res=%+v err=%v", res, err)
	}
	if read(t, note) != "old note" || exists(filepath.Join(r.Workspace, desktopbackup.RestoreDirName)) {
		t.Fatal("rollback incomplete")
	}

	// A damaged payload changes nothing.
	stageDesktop(t, root, "new note")
	write(t, filepath.Join(pendingDir(root), desktoprestore.PayloadName), "damaged")
	if res, err := Apply(root, opts); err == nil || res.Status != StatusRolledBack || read(t, note) != "old note" {
		t.Fatalf("res=%+v err=%v", res, err)
	}

	// A crash between publishing and swapping resumes.
	stageDesktop(t, root, "new note")
	crash := opts
	crash.simulateCrash = 1
	if _, err := Apply(root, crash); !errors.Is(err, errSimulatedCrash) {
		t.Fatalf("err = %v", err)
	}
	// Other folders than at the start: nothing is guessed, the restore stays.
	moved := opts
	moved.ResolveDesktopRoots = func() (desktopbackup.Roots, error) {
		other := r
		other.Workspace = filepath.Join(root, "elsewhere")
		return other, nil
	}
	if res, err := Apply(root, moved); !errors.Is(err, ErrDesktopRootsChanged) || res.Status != StatusFailed || !ReadState(root).Pending {
		t.Fatalf("res=%+v err=%v", res, err)
	}
	res, err := Apply(root, opts)
	if err != nil || res.Status != StatusApplied || res.Desktop == nil || res.Desktop.Replaced != 1 {
		t.Fatalf("res=%+v err=%v", res, err)
	}
	if read(t, note) != "new note" || read(t, filepath.Join(res.Desktop.KeptPaths[0], "note.txt")) != "old note" {
		t.Fatal("not swapped")
	}
	if last := ReadState(root).Last; last == nil || last.Desktop == nil {
		t.Fatalf("last = %+v", last)
	}
	err = filepath.WalkDir(r.Workspace, func(path string, _ fs.DirEntry, err error) error {
		if filepath.Base(path) == "aurago-data.lock" {
			t.Errorf("lock file %s", path)
		}
		return err
	})
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
}

func TestBackupTempIsReserved(t *testing.T) {
	for _, p := range []string{"data/.backup-tmp", "data/.Backup-Tmp/x", "data/.restore-last.json",
		"data/.aurago-restore/r/moves.jsonl", "data/cyd_creator/.Aurago-Restore/r/finished", "prompts/x/.aurago-restore. /a",
		"data/cyd_creator/.restore-guard.json", "data/gm/.restore-guard.json::$DATA"} {
		if !IsReservedPath(p) {
			t.Errorf("%s is not reserved", p)
		}
	}
	if IsReservedPath("data/documents/aurago-restore/a.txt") {
		t.Error("an ordinary path is reserved")
	}
}
