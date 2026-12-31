package cydcreator

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/restoreguard"
)

// The startup sweeps keep what the database does not know while the restore
// guard is active, and delete it without.
func TestRestoreGuardHoldsStartupSweeps(t *testing.T) {
	for _, guarded := range []bool{true, false} {
		t.Run(map[bool]string{true: "guarded", false: "unguarded"}[guarded], func(t *testing.T) {
			env := newTestService(t)
			env.createProject(t, "Sweep")
			data := filepath.Join(env.svc.dataDir, "cyd_creator")
			sha := strings.Repeat("ab", 32)
			unknown := []string{
				filepath.Join(env.svc.projectsDir, "sweep.cyd-backup-publish_old", "main.cpp"),
				filepath.Join(env.svc.stagingRoot(), "ccj_unknown", "main.cpp"),
				filepath.Join(env.svc.artifactsDir, "ccb_unknown", "build.log"),
				filepath.Join(data, "blobs", "ab", sha),
			}
			temporary := []string{
				filepath.Join(env.svc.artifactsDir, "ccb_x.tmp", "build.log"),
				filepath.Join(data, "blobs", "ab", sha+".tmp-1"),
			}
			for _, p := range append(append([]string{}, unknown...), temporary...) {
				if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(p, []byte("x"), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			if guarded {
				if err := restoreguard.Write(data, "r1", time.Now().Add(time.Hour)); err != nil {
					t.Fatal(err)
				}
			}
			env.svc.recoverJobs(context.Background(), nil)
			env.svc.discardPartialArtifacts(nil)
			for _, p := range unknown {
				if _, err := os.Stat(p); (err == nil) != guarded {
					t.Errorf("%s: kept = %t, want %t", p, err == nil, guarded)
				}
			}
			for _, p := range temporary {
				if _, err := os.Stat(p); err == nil {
					t.Errorf("temporary %s was kept", p)
				}
			}
		})
	}
}

func TestBackupInventory(t *testing.T) {
	env := newTestService(t)
	p := env.createProject(t, "Inventory")
	ctx := context.Background()
	if _, err := env.svc.RecordRevision(ctx, p.ID, "one", RevisionImport); err != nil {
		t.Fatal(err)
	}
	if _, err := env.svc.RecordRevision(ctx, p.ID, "two", RevisionImport); err != nil {
		t.Fatal(err)
	}
	build := succeededBuild(t, env, p.ID)
	inv, err := BackupInventory(ctx, env.svc.db)
	if err != nil {
		t.Fatal(err)
	}
	if len(inv.Projects) != 1 || inv.Projects[0] != (InventoryProject{ID: p.ID, Slug: "inventory"}) {
		t.Fatalf("projects = %+v", inv.Projects)
	}
	seen := map[string]bool{}
	for _, b := range inv.Blobs {
		if seen[b.SHA256] {
			t.Fatalf("duplicate blob %s", b.SHA256)
		}
		seen[b.SHA256] = true
		info, err := os.Stat(env.svc.blobPath(b.SHA256))
		if err != nil || b.Size >= 0 && info.Size() != b.Size {
			t.Fatalf("blob %+v: %v", b, err)
		}
	}
	if len(seen) < 2 || len(inv.Builds) != 1 || inv.Builds[0] != build.ID {
		t.Fatalf("blobs = %d, builds = %v", len(seen), inv.Builds)
	}
	env.svc.LockProjectFiles(p.ID)()
}
