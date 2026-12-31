package desktop

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/desktopbackup"
)

func TestListingsAndSearchesLeaveOutRestoreFolder(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	old := filepath.Join(svc.Config().WorkspaceDir, desktopbackup.RestoreDirName, "1", "old")
	if err := os.MkdirAll(old, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(old, "needle.txt"), []byte("replaced"), 0o600); err != nil {
		t.Fatal(err)
	}
	check := func(what string, entries []FileEntry, err error) {
		t.Helper()
		if err != nil {
			t.Fatalf("%s: %v", what, err)
		}
		for _, entry := range entries {
			if strings.HasPrefix(entry.Path, desktopbackup.RestoreDirName) {
				t.Errorf("%s offers %s", what, entry.Path)
			}
		}
	}
	list, err := svc.ListFiles(ctx, "")
	check("list", list, err)
	recursive, _, err := svc.ListFilesRecursive(ctx, "", 0, 0)
	check("recursive list", recursive, err)
	found, err := svc.SearchFiles(ctx, "", "needle")
	check("search", found, err)
	page, err := svc.SearchFilesPage(ctx, "", SearchFilesPageOptions{Query: "needle"})
	check("paged search", page.Files, err)

	inside, err := svc.ListFiles(ctx, desktopbackup.RestoreDirName+"/1/old")
	if err != nil || len(inside) != 1 || inside[0].Name != "needle.txt" {
		t.Fatalf("list of the restore folder = %+v, %v", inside, err)
	}
}
