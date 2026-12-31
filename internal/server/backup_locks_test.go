package server

import (
	"context"
	"encoding/json"
	"io/fs"
	"net/http"
	"path/filepath"
	"testing"
	"time"

	"aurago/internal/desktopbackup"
	"aurago/internal/restorepending"

	"github.com/gofrs/flock"
)

// The running process holds the data folder locks. On Windows a held lock file cannot be read, so one inside a
// backed-up folder broke every later backup.
func TestRestoredAgentSkillsStayFreeOfLocksAndBackUp(t *testing.T) {
	f := newDesktopBackupFixture(t)
	skills := filepath.Join(f.root, "agent_workspace", "agent_skills")
	f.s.Cfg.Directories.AgentSkillsDir = skills
	const skill = "agent_workspace/agent_skills/pkg/SKILL.md"
	answer := importArchiveForTest(t, f.s, map[string][]byte{
		skill: []byte("restored"),
		"agent_workspace/agent_skills/pkg/aurago-data.lock": {},
	})
	var status struct {
		RestoreID string `json:"restore_id"`
		Awaiting  bool   `json:"awaiting_confirmation"`
		Staged    int    `json:"staged"`
	}
	if answer.Code != http.StatusOK || json.Unmarshal(answer.Body.Bytes(), &status) != nil || status.Staged != 1 {
		t.Fatalf("the lock entry must be ignored: %d %s", answer.Code, answer.Body.String())
	}
	if status.Awaiting {
		confirmRestoreForTest(t, f.s, status.RestoreID)
	}
	root, _ := restorepending.ConfigRoot(f.s.Cfg.ConfigPath)
	opts := restorepending.Options{ResolveDirs: func() (restorepending.Dirs, error) { return f.s.restoreDirs(), nil }}
	dirs, err := restorepending.AffectedDataDirectories(root, opts)
	if err != nil {
		t.Fatal(err)
	}
	for _, dir := range dirs {
		writeTestFile(t, filepath.Join(dir, desktopbackup.DataLockName), "")
		lock := flock.New(filepath.Join(dir, desktopbackup.DataLockName))
		if ok, err := lock.TryLock(); err != nil || !ok {
			t.Fatal(ok, err)
		}
		t.Cleanup(func() { _ = lock.Close() })
	}
	if res, err := restorepending.Apply(root, opts); err != nil || res.Status != restorepending.StatusApplied {
		t.Fatalf("restore: %+v, %v", res, err)
	}
	if err := filepath.WalkDir(filepath.Join(skills, "pkg"), func(path string, d fs.DirEntry, err error) error {
		if err == nil && desktopbackup.IsDataLock(d.Name()) {
			t.Errorf("lock file inside the package: %s", path)
		}
		return err
	}); err != nil {
		t.Fatal(err)
	}
	_, _, names := createBackupForTest(t, f.s, `{}`)
	if !names[skill] {
		t.Errorf("skill missing from the backup: %v", names)
	}
	for name := range names {
		if desktopbackup.IsDataLock(filepath.Base(name)) {
			t.Errorf("backup holds %s", name)
		}
	}
}

func TestBackupProjectLockWaitAndOldEncryptionLimit(t *testing.T) {
	wait := backupLockWait
	backupLockWait = 50 * time.Millisecond
	defer func() { backupLockWait = wait }()
	free, released := make(chan struct{}), make(chan struct{})
	lock := func() func() {
		<-free
		return func() { close(released) }
	}
	if _, err := agoLockWithin(context.Background(), lock); err == nil {
		t.Fatal("a held lock was granted")
	}
	close(free)
	select {
	case <-released:
	case <-time.After(5 * time.Second):
		t.Fatal("the late lock was not released")
	}
	if _, err := decryptAGOReader(nil, agoeMaxSize+1, "x"); err == nil || agoeMaxSize >= agoMaxUploadSize {
		t.Fatalf("old encryption limit: %v", err)
	}
}
