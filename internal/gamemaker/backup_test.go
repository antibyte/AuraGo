package gamemaker

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/restoreguard"
)

func TestRestoreGuardKeepsUnknownBlobs(t *testing.T) {
	service := newTestService(t)
	sha := strings.Repeat("ab", 32)
	blob := filepath.Join(service.blobDir, "ab", sha)
	if err := os.MkdirAll(filepath.Dir(blob), 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(blob, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	guardDir := filepath.Dir(service.opts.DBPath)
	if err := restoreguard.Write(guardDir, "r1", time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := service.pruneOrphanBlobs(context.Background()); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(blob); err != nil {
		t.Fatalf("guarded blob was removed: %v", err)
	}
	if err := restoreguard.Remove(guardDir); err != nil {
		t.Fatal(err)
	}
	if err := service.pruneOrphanBlobs(context.Background()); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(blob); !os.IsNotExist(err) {
		t.Fatalf("orphaned blob was kept: %v", err)
	}
}

func TestNewProjectLeavesUnknownFolderAlone(t *testing.T) {
	service := newTestService(t)
	if err := os.MkdirAll(filepath.Join(service.opts.WorkspacePath, "Games", "orphan"), 0o750); err != nil {
		t.Fatal(err)
	}
	project, err := service.CreateProject(context.Background(), CreateProjectRequest{
		Name: "Orphan", Description: "d", Dimension: "2d",
	})
	if err != nil {
		t.Fatal(err)
	}
	if project.ProjectKey != "Games/orphan-2" {
		t.Fatalf("project key = %q", project.ProjectKey)
	}
}

func TestBackupInventoryAndSwapLock(t *testing.T) {
	service := newTestService(t)
	project := createTestProject(t, service, "2d")
	service.SetRunner(testRunner{service: service, mutate: func(ctx context.Context, run JobRun) error {
		_, err := service.StoreJobAsset(ctx, run.Job.ID, "assets/music.mp3", "music", "test", "generated", []byte("tune"))
		return err
	}})
	job, err := service.StartJob(context.Background(), project.ID, StartJobRequest{})
	if err != nil {
		t.Fatal(err)
	}
	if finished := waitJob(t, service, job.ID); finished.Status != "ready" {
		t.Fatalf("job status = %q, error = %q", finished.Status, finished.Error)
	}
	inv, err := BackupInventory(context.Background(), service.db)
	if err != nil {
		t.Fatal(err)
	}
	if len(inv.Projects) != 1 || inv.Projects[0] != (InventoryProject{ID: project.ID, Slug: project.Slug, HasRevision: true}) || len(inv.Blobs) == 0 {
		t.Fatalf("inventory = %+v", inv)
	}
	for _, b := range inv.Blobs {
		info, err := os.Stat(filepath.Join(service.blobDir, b.SHA256[:2], b.SHA256))
		if err != nil || info.Size() != b.Size {
			t.Fatalf("blob %+v: %v", b, err)
		}
	}

	fresh := createTestProject(t, service, "3d")
	if inv, err := BackupInventory(context.Background(), service.db); err != nil || len(inv.Projects) != 2 ||
		!slices.Contains(inv.Projects, InventoryProject{ID: fresh.ID, Slug: fresh.Slug}) {
		t.Fatalf("a new project has no revision: %+v, %v", inv, err)
	}

	// A deletion waits while the folder is being copied.
	unlock := service.LockProjectFiles()
	deleted := make(chan error, 1)
	go func() { deleted <- service.DeleteProject(context.Background(), project.ID) }()
	select {
	case err := <-deleted:
		unlock()
		t.Fatalf("DeleteProject ignored the file lock: %v", err)
	case <-time.After(300 * time.Millisecond):
	}
	if _, err := os.Stat(filepath.Join(service.opts.WorkspacePath, project.ProjectKey, "assets", "music.mp3")); err != nil {
		unlock()
		t.Fatalf("folder moved under the lock: %v", err)
	}
	unlock()
	if err := <-deleted; err != nil {
		t.Fatal(err)
	}
}
