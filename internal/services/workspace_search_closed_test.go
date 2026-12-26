package services

import (
	"context"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/tools"
)

func TestWorkspaceSearchLeavesTheClosedFolderOut(t *testing.T) {
	svc, cfg := newWorkspaceSearchTestService(t, 1)
	root := filepath.Dir(cfg.Directories.WorkspaceDir)
	for name, content := range map[string]string{
		"virtual_desktop/project/note.txt": "needle in the desktop", "virtual_desktop_old/note.txt": "needle in the old one", "workdir/note.txt": "needle in the workdir",
	} {
		writeWorkspaceSearchFixture(t, root, name, content)
	}
	open := context.Background()
	if err := svc.Rescan(open); err != nil {
		t.Fatal(err)
	}
	if err := svc.TrackAccess(filepath.Join(root, "virtual_desktop", "project", "note.txt"), "read"); err != nil {
		t.Fatal(err)
	}
	closed := func(folder string) context.Context {
		return tools.WithClosedFolder(open, tools.ClosedFolder{Path: folder, Answer: func(named, file string) string { return named }})
	}
	desktop := closed(filepath.Join(root, "virtual_desktop"))
	for _, req := range []WorkspaceSearchRequest{
		{Operation: "find", Query: "note"}, {Operation: "glob", Glob: "**/*.txt"}, {Operation: "grep", Query: "needle"}, {Operation: "grep", Query: "needle", OutputMode: "count"}, {Operation: "recent"},
	} {
		if got := svc.ExecuteTool(open, req); !strings.Contains(got, "virtual_desktop/project") {
			t.Errorf("%+v without a closed folder: %s", req, got)
		}
		got := svc.ExecuteTool(desktop, req)
		if strings.Contains(got, "virtual_desktop/") || req.Operation != "recent" && !strings.Contains(got, "virtual_desktop_old/note.txt") {
			t.Errorf("%+v: %s", req, got)
		}
		if got := svc.ExecuteTool(closed(root), req); strings.Contains(got, "note.txt") {
			t.Errorf("%+v with everything closed: %s", req, got)
		}
	}
	if got, _ := svc.ExecuteLegacyFileSearch(desktop, "grep_recursive", "needle", "", "../**/*.txt", "match"); strings.Contains(got, "in the desktop") {
		t.Errorf("file_search: %s", got)
	}
}
