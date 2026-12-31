package server

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/cydcreator"
	"aurago/internal/desktop"
	"aurago/internal/desktopbackup"
	"aurago/internal/gamemaker"
	"aurago/internal/restorepending"
)

const desktopBackupConfig = `server:
  port: 1234
directories:
  data_dir: ./data
  workspace_dir: ./agent_workspace/workdir
virtual_desktop:
  workspace_dir: agent_workspace/workdir/desktop
game_maker:
  workspace_path: agent_workspace/workdir/desktop
sqlite:
  game_maker_path: ./data/game_maker.db
  cyd_creator_path: ./data/cyd_creator.db
`

type desktopBackupFixture struct {
	s                                 *Server
	root, data, workdir, desk         string
	cydDir, gameDir, gameBlob, gameDB string
}

func writeTestFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func wantTestFile(t *testing.T, path, content string) {
	t.Helper()
	got, err := os.ReadFile(path)
	if err != nil || string(got) != content {
		t.Errorf("%s = %q, %v; want %q", path, got, err, content)
	}
}

// newDesktopBackupFixture builds an instance whose desktop folder lies inside the backed-up workdir, with one CYD
// Creator and one Game Maker project that each have a revision.
func newDesktopBackupFixture(t *testing.T) *desktopBackupFixture {
	t.Helper()
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	f := &desktopBackupFixture{root: root, data: filepath.Join(root, "data"), workdir: filepath.Join(root, "agent_workspace", "workdir")}
	f.desk = filepath.Join(f.workdir, "desktop")
	cfg := &config.Config{ConfigPath: filepath.Join(root, "config.yaml")}
	cfg.Directories.DataDir, cfg.Directories.WorkspaceDir = f.data, f.workdir
	cfg.VirtualDesktop.WorkspaceDir, cfg.GameMaker.WorkspacePath = f.desk, f.desk
	cfg.SQLite.CYDCreatorPath = filepath.Join(f.data, "cyd_creator.db")
	f.gameDB = filepath.Join(f.data, "game_maker.db")
	cfg.SQLite.GameMakerPath = f.gameDB
	f.s = &Server{Cfg: cfg, Logger: slog.Default()}
	writeTestFile(t, cfg.ConfigPath, desktopBackupConfig)
	writeTestFile(t, filepath.Join(f.desk, "Documents", "letter.txt"), "letter v1")
	writeTestFile(t, filepath.Join(f.desk, "Documents", "old-only.txt"), "deleted later")
	writeTestFile(t, filepath.Join(f.desk, "Apps", "tool", "index.html"), "<p>v1</p>")
	writeTestFile(t, filepath.Join(f.desk, ".aurago-restore", "20260101-abc", "old", "x.txt"), "kept")
	writeTestFile(t, filepath.Join(f.workdir, "notes.txt"), "workdir note")
	writeTestFile(t, filepath.Join(f.workdir, ".aurago-restore", "20260101-abc", "old", "y.txt"), "kept")
	writeTestFile(t, filepath.Join(f.workdir, "sub", ".restore-guard.json"), "{}")
	if err := os.MkdirAll(filepath.Join(f.desk, "Documents", "empty"), 0o755); err != nil {
		t.Fatal(err)
	}

	ctx := context.Background()
	cyd, err := cydcreator.NewService(cydcreator.ServiceConfig{
		WorkspaceDir: f.desk, DataDir: f.data, DBPath: cfg.SQLite.CYDCreatorPath,
		Builder: &cydFakeBuilder{}, Generate: cydFakeGenerate, IDs: &cydcreator.SeqIDs{}, Logger: f.s.Logger,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = cyd.Close() })
	clock, err := cyd.CreateProject(ctx, cydcreator.CreateProjectInput{Name: "Clock", Board: "esp32-2432s028r"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := cyd.RecordRevision(ctx, clock.ID, "first", cydcreator.RevisionImport); err != nil {
		t.Fatal(err)
	}
	f.cydDir = filepath.Join(f.desk, "CYD", clock.Slug)
	f.s.CYDCreator = cyd

	games, err := gamemaker.NewService(gamemaker.Options{DBPath: f.gameDB, WorkspacePath: f.desk, Enabled: true, AllowCreate: true})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = games.Close() })
	jump, err := games.CreateProject(ctx, gamemaker.CreateProjectRequest{Name: "Jump", Description: "jump", Dimension: "2d"})
	if err != nil {
		t.Fatal(err)
	}
	f.s.GameMaker = games
	f.gameDir = filepath.Join(f.desk, "Games", jump.Slug)
	writeTestFile(t, filepath.Join(f.gameDir, "game.json"), "game v1")
	sum := sha256.Sum256([]byte("game v1"))
	hash := hex.EncodeToString(sum[:])
	f.gameBlob = filepath.Join(f.data, "game_maker_blobs", hash[:2], hash)
	writeTestFile(t, f.gameBlob, "game v1")
	db, err := sql.Open("sqlite", f.gameDB+"?_pragma=busy_timeout(5000)")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	res, err := db.Exec(`INSERT INTO gm_revisions(project_id,number,source,summary,file_count,total_bytes,created_at)
		VALUES(?,1,'test','',1,7,CURRENT_TIMESTAMP)`, jump.ID)
	if err != nil {
		t.Fatal(err)
	}
	revision, _ := res.LastInsertId()
	if _, err := db.Exec(`INSERT INTO gm_revision_files VALUES(?,'game.json',?,7)`, revision, hash); err != nil {
		t.Fatal(err)
	}
	return f
}

func createBackupForTest(t *testing.T, s *Server, body string) (*httptest.ResponseRecorder, []byte, map[string]bool) {
	t.Helper()
	rec := httptest.NewRecorder()
	handleBackupCreate(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/backup/create", strings.NewReader(body)))
	if rec.Code != http.StatusOK {
		t.Fatalf("create: %d %s", rec.Code, rec.Body.String())
	}
	archive := rec.Body.Bytes()
	plain := archive
	if strings.HasPrefix(string(archive), ago2Magic) {
		file, err := agoDecryptToFile(bytes.NewReader(archive), int64(len(archive)), "secret", t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		defer file.Close()
		if _, err := file.Seek(0, io.SeekStart); err != nil {
			t.Fatal(err)
		}
		if plain, err = io.ReadAll(file); err != nil {
			t.Fatal(err)
		}
	}
	zr, err := zip.NewReader(bytes.NewReader(plain), int64(len(plain)))
	if err != nil {
		t.Fatal(err)
	}
	names := map[string]bool{}
	for _, file := range zr.File {
		names[file.Name] = true
	}
	return rec, archive, names
}

func importForAnswer(t *testing.T, s *Server, archive []byte, password string, status int) map[string]any {
	t.Helper()
	contentType, body := backupImportForm(t, "backup.ago", archive, password)
	rec := importBackupForTest(s, contentType, body)
	var out map[string]any
	if rec.Code != status || json.Unmarshal(rec.Body.Bytes(), &out) != nil {
		t.Fatalf("import: %d %s; want %d", rec.Code, rec.Body.String(), status)
	}
	return out
}

func (f *desktopBackupFixture) apply(t *testing.T, id string) {
	t.Helper()
	root, err := restorepending.ConfigRoot(f.s.Cfg.ConfigPath)
	if err != nil {
		t.Fatal(err)
	}
	roots := desktopbackup.RootsFromConfig(f.s.Cfg)
	dirs := f.s.restoreDirs()
	if err := restorepending.Confirm(root, id); err != nil {
		t.Fatal(err)
	}
	// The next start has no open databases.
	if f.s.CYDCreator != nil {
		_ = f.s.CYDCreator.Close()
		_ = f.s.GameMaker.Close()
		f.s.CYDCreator, f.s.GameMaker = nil, nil
	}
	res, err := restorepending.Apply(root, restorepending.Options{
		ResolveDirs:         func() (restorepending.Dirs, error) { return dirs, nil },
		ResolveDesktopRoots: func() (desktopbackup.Roots, error) { return roots, nil },
	})
	if err != nil || res == nil || res.Status != restorepending.StatusApplied {
		t.Fatalf("apply: %+v %v", res, err)
	}
}

func TestBackupDesktopRootsMatchTheDesktopConfig(t *testing.T) {
	root := t.TempDir()
	for _, cfg := range []*config.Config{{}, newDesktopBackupFixture(t).s.Cfg} {
		if cfg.Directories.DataDir == "" {
			cfg.Directories.WorkspaceDir = filepath.Join(root, "workdir")
		}
		own := desktop.ConfigFromAuraConfig(cfg)
		roots := desktopbackup.RootsFromConfig(cfg)
		if agoPathKey(roots.Workspace) != agoPathKey(agoRealPath(own.WorkspaceDir)) {
			t.Errorf("workspace %q != %q", roots.Workspace, own.WorkspaceDir)
		}
		if agoPathKey(roots.CYDData) != agoPathKey(agoRealPath(filepath.Join(own.DataDir, "cyd_creator"))) {
			t.Errorf("CYD data %q != %q", roots.CYDData, own.DataDir)
		}
	}
}

func TestBackupDesktopCreateImportApply(t *testing.T) {
	for name, password := range map[string]string{"plain": "", "encrypted": "secret"} {
		t.Run(name, func(t *testing.T) {
			f := newDesktopBackupFixture(t)
			writeTestFile(t, filepath.Join(f.desk, "Documents", ".env"), "TOKEN=1")
			rec, archive, names := createBackupForTest(t, f.s, `{"include_workdir":true,"password":"`+password+`"}`)
			slug := filepath.Base(f.cydDir)
			for _, want := range []string{
				"desktop/files/Documents/letter.txt", "desktop/files/Apps/tool/index.html", "desktop/cyd/" + slug + "/cyd.project.json",
				"desktop/games/jump/game.json", "desktop/index.jsonl", "agent_workspace/workdir/notes.txt",
			} {
				if !names[want] {
					t.Errorf("archive lacks %s: %v", want, names)
				}
			}
			var cydBlob, gameBlob bool
			for entry := range names {
				cydBlob = cydBlob || strings.HasPrefix(entry, "desktop/cyd_blobs/")
				gameBlob = gameBlob || strings.HasPrefix(entry, "desktop/game_blobs/")
				// The desktop folder travels once, and restore bookkeeping never.
				if strings.HasPrefix(entry, "agent_workspace/workdir/desktop/") || restorepending.IsReservedPath(entry) {
					t.Errorf("archive holds %s", entry)
				}
			}
			if !cydBlob || !gameBlob {
				t.Errorf("revision blobs missing: cyd=%v game=%v", cydBlob, gameBlob)
			}
			// Without a password the possible secret is left out and said so.
			skipped := rec.Header().Get("X-AuraGo-Backup-Skipped")
			if want := map[bool]string{true: "1", false: ""}[password == ""]; skipped != want {
				t.Errorf("skipped header = %q, want %q", skipped, want)
			}
			report := httptest.NewRecorder()
			handleBackupReport(f.s).ServeHTTP(report, httptest.NewRequest(http.MethodGet,
				"/api/backup/report?id="+rec.Header().Get("X-AuraGo-Backup-Report"), nil))
			var reported agoBackupReport
			if err := json.Unmarshal(report.Body.Bytes(), &reported); err != nil || reported.Files == 0 ||
				(password == "") != (reported.SkippedCounts[desktopbackup.ReasonSecretNoPassword] == 1) {
				t.Errorf("report = %s, %v", report.Body.String(), err)
			}

			writeTestFile(t, filepath.Join(f.desk, "Documents", "letter.txt"), "letter v2")
			writeTestFile(t, filepath.Join(f.desk, "Documents", "new.txt"), "written later")
			writeTestFile(t, filepath.Join(f.desk, "Apps", "tool", "index.html"), "<p>v2</p>")
			writeTestFile(t, filepath.Join(f.gameDir, "game.json"), "game v2")
			if err := os.Remove(filepath.Join(f.desk, "Documents", "old-only.txt")); err != nil {
				t.Fatal(err)
			}
			if err := os.Remove(filepath.Join(f.desk, "Documents", "empty")); err != nil {
				t.Fatal(err)
			}

			answer := importForAnswer(t, f.s, archive, password, http.StatusOK)
			part, _ := answer["desktop"].(map[string]any)
			if part == nil || part["replaced"].(float64) < 2 || part["new"].(float64) < 1 || part["projects"].(float64) != 2 {
				t.Fatalf("desktop answer = %v", answer["desktop"])
			}
			changes, _ := json.Marshal(answer["security_changes"])
			if !strings.Contains(string(changes), `"category":"desktop_apps"`) || answer["awaiting_confirmation"] != true {
				t.Fatalf("security changes = %s", changes)
			}
			f.apply(t, answer["restore_id"].(string))

			wantTestFile(t, filepath.Join(f.desk, "Documents", "letter.txt"), "letter v1")
			wantTestFile(t, filepath.Join(f.desk, "Documents", "old-only.txt"), "deleted later")
			wantTestFile(t, filepath.Join(f.desk, "Documents", "new.txt"), "written later")
			wantTestFile(t, filepath.Join(f.desk, "Apps", "tool", "index.html"), "<p>v1</p>")
			wantTestFile(t, filepath.Join(f.gameDir, "game.json"), "game v1")
			wantTestFile(t, filepath.Join(f.workdir, "notes.txt"), "workdir note")
			if info, err := os.Stat(filepath.Join(f.desk, "Documents", "empty")); err != nil || !info.IsDir() {
				t.Errorf("empty folder not restored: %v", err)
			}
			status := httptest.NewRecorder()
			handleBackupRestoreStatus(f.s).ServeHTTP(status, httptest.NewRequest(http.MethodGet, "/api/backup/restore-status", nil))
			var state struct {
				Last struct {
					Desktop *struct {
						Replaced  int      `json:"replaced"`
						KeptPaths []string `json:"kept_paths"`
					} `json:"desktop"`
				} `json:"last"`
			}
			if err := json.Unmarshal(status.Body.Bytes(), &state); err != nil || state.Last.Desktop == nil ||
				state.Last.Desktop.Replaced < 2 || len(state.Last.Desktop.KeptPaths) == 0 {
				t.Errorf("restore status = %s", status.Body.String())
			}
		})
	}
}

func TestBackupDesktopSwitchedOffOldArchivesAndBrokenIndex(t *testing.T) {
	f := newDesktopBackupFixture(t)
	_, archive, names := createBackupForTest(t, f.s, `{"include_workdir":true,"include_desktop":false}`)
	if !names["agent_workspace/workdir/desktop/Documents/letter.txt"] {
		t.Errorf("without the desktop part the workdir keeps its files: %v", names)
	}
	for entry := range names {
		if strings.HasPrefix(entry, "desktop/") || restorepending.IsReservedPath(entry) {
			t.Errorf("archive holds %s", entry)
		}
	}
	answer := importForAnswer(t, f.s, archive, "", http.StatusOK)
	codes, _ := json.Marshal(answer["warning_codes"])
	if answer["desktop"] != nil || !strings.Contains(string(codes), "desktop_files_missing") {
		t.Errorf("archive without desktop part: desktop=%v codes=%s", answer["desktop"], codes)
	}

	for code, index := range map[string]string{
		desktopbackup.CodeIndexInvalid:      `{"format":1,"os":"linux"}` + "\n",
		desktopbackup.CodeFormatUnsupported: `{"format":2,"os":"linux"}` + "\n",
	} {
		rec := importArchiveForTest(t, f.s, map[string][]byte{"desktop/index.jsonl": []byte(index)})
		var out map[string]any
		if rec.Code != http.StatusBadRequest || json.Unmarshal(rec.Body.Bytes(), &out) != nil || out["error"] != code {
			t.Errorf("%s: %d %s", code, rec.Code, rec.Body.String())
		}
	}

	free := backupFreeBytes
	backupFreeBytes = func(string) (int64, error) { return 1 << 20, nil }
	defer func() { backupFreeBytes = free }()
	full := importForAnswer(t, f.s, archive, "", http.StatusInsufficientStorage)
	if full["error"] != "backup_no_space" || full["needed_bytes"].(float64) <= 0 {
		t.Errorf("no space = %v", full)
	}
	rec, _, names := createBackupForTest(t, f.s, `{}`)
	if names["desktop/files/Documents/letter.txt"] || rec.Header().Get("X-AuraGo-Backup-Skipped") == "" {
		t.Errorf("a full disk must leave the desktop out and say so: %v", names)
	}
}

func TestBackupImportPinsForeignFolderSettings(t *testing.T) {
	f := newDesktopBackupFixture(t)
	foreign := filepath.ToSlash(filepath.Join(t.TempDir(), "other"))
	rec := importArchiveForTest(t, f.s, map[string][]byte{
		"config.yaml": []byte("directories:\n  data_dir: " + foreign + "/data\nvirtual_desktop:\n  workspace_dir: " + foreign +
			"/desk\ngame_maker:\n  workspace_path: agent_workspace/workdir/desktop\nsqlite:\n  game_maker_path: " + foreign +
			"/data/game_maker.db\n"),
		"data/game_maker.db": makeUserVersionDB(t, 0),
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("import: %d %s", rec.Code, rec.Body.String())
	}
	root, _ := restorepending.ConfigRoot(f.s.Cfg.ConfigPath)
	data, err := os.ReadFile(restorepending.StagedPath(root, "config.yaml"))
	if err != nil {
		t.Fatal(err)
	}
	staged := string(data)
	// The values are spelled as in the running config.yaml.
	for _, want := range []string{"data_dir: ./data", "workspace_dir: agent_workspace/workdir/desktop",
		"game_maker_path: ./data/game_maker.db", "workspace_path: agent_workspace/workdir/desktop"} {
		if !strings.Contains(staged, want) {
			t.Errorf("staged config lacks %s:\n%s", want, staged)
		}
	}
	if strings.Contains(staged, foreign) {
		t.Errorf("staged config still points elsewhere:\n%s", staged)
	}
}

func TestBackupEstimateAndRedirectedAppDatabase(t *testing.T) {
	f := newDesktopBackupFixture(t)
	rec := httptest.NewRecorder()
	handleBackupEstimate(f.s).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/backup/estimate", nil))
	var estimate agoBackupEstimate
	if err := json.Unmarshal(rec.Body.Bytes(), &estimate); err != nil || !estimate.Available || estimate.Truncated ||
		estimate.Files == 0 || estimate.Bytes == 0 || estimate.FitsBytes != estimate.Bytes {
		t.Errorf("estimate = %s, %v", rec.Body.String(), err)
	}

	// The archive's configuration keeps the database elsewhere below data/: it must still reach the running file.
	imported := importArchiveForTest(t, f.s, map[string][]byte{
		"config.yaml":             []byte("sqlite:\n  game_maker_path: ./data/apps/game_maker.db\n"),
		"data/apps/game_maker.db": makeUserVersionDB(t, 0),
	})
	if imported.Code != http.StatusOK {
		t.Fatalf("import: %d %s", imported.Code, imported.Body.String())
	}
	root, _ := restorepending.ConfigRoot(f.s.Cfg.ConfigPath)
	if _, err := os.Stat(restorepending.StagedPath(root, config.SQLiteArchivePrefix+"game_maker_path.db")); err != nil {
		t.Errorf("database was not redirected to the running file: %v", err)
	}
}
