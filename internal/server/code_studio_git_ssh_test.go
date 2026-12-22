package server

import (
	"context"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// studioGitOverSSH makes dir the folder of an SSH workspace and returns the id of it.
func studioGitOverSSH(t *testing.T, h *codeStudioHandlers, dir string) string {
	t.Helper()
	const root = "/home/dev/proj"
	patience := codeStudioGitTimeout
	codeStudioGitTimeout = 5 * time.Minute
	t.Cleanup(func() { codeStudioGitTimeout = patience })
	server := startCodeStudioSSHFixture(t)
	server.exec = func(line string, stdin []byte) (string, uint32) {
		line = strings.ReplaceAll(line, root, filepath.ToSlash(dir))
		result, err := studioGitRunCombined(context.Background(), exec.Command(studioGitShell(), "-c", line), []string{"GIT_TRACE=1"}, stdin)
		if err != nil {
			t.Errorf("%s: %v", line, err)
		}
		return result.Output, uint32(result.ExitCode)
	}
	_, remote := newCodeStudioTestSSHBackend(t, server, root)
	h.remote, h.docker = remote, &recordingCodeStudioDockerAPI{}
	store, err := h.workspaceStore(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	workspace, err := store.Upsert(context.Background(), "dev1", root, "", nil)
	if err != nil {
		t.Fatal(err)
	}
	return workspace.ID
}

// The Git routes behave the same on an SSH workspace. The server of this test runs the
// command lines it receives in a real shell, so quoting is part of what is checked.
func TestCodeStudioGitRoutesOverSSH(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	const path = "sub/it's $HOME \"no\" -Grüße.txt"
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	git("config", "core.protectNTFS", "false") // the name is only in the index
	base := git("hash-object", "-w", "--stdin")
	git("update-index", "--add", "--cacheinfo", "100755,"+base+","+path)
	studioGitWrite(t, dir, "todo.txt", "TODO here\r\n")
	git("add", "todo.txt")
	first := studioGitCommit(t, dir, 0, "first")
	ws := "&ws=" + studioGitOverSSH(t, &h, dir)

	const content = "a\r\n$(id) `id` 'q' \\n\nend"
	var staged map[string]string
	studioGitCall(t, h.handleGitStageContent, "stage-content?"+ws, map[string]string{"path": path, "expected_blob": base, "content": content}, 200, &staged)
	var file codeStudioGitFile
	studioGitCall(t, h.handleGitFile, studioGitFileQuery(":0", path)+ws, nil, 200, &file)
	if file.Content != content || file.Blob != staged["blob"] || file.Mode != "100755" {
		t.Fatalf("staged over SSH: %+v", file)
	}
	studioGitCode(t, h.handleGitStageContent, "stage-content?"+ws, map[string]string{"path": path, "expected_blob": base, "content": "x"}, 409, "git_diff_changed")

	var commit struct{ Message, Head string }
	studioGitCall(t, h.handleGitCommit, "commit?"+ws, map[string]any{"message": "it's \"second\"", "staged_only": true}, 200, nil)
	var graph codeStudioGitGraph
	studioGitCall(t, h.handleGitGraph, "graph?"+ws, nil, 200, &graph)
	if len(graph.Commits) != 2 || graph.Commits[0].Subject != "it's \"second\"" || graph.Commits[1].Hash != first {
		t.Fatalf("graph over SSH: %+v", graph)
	}
	studioGitCall(t, h.handleGitUndoCommit, "undo-commit?"+ws, map[string]string{"head": graph.Head}, 200, &commit)
	if commit.Message != "it's \"second\"" || commit.Head != first || git("rev-parse", "HEAD") != first {
		t.Fatalf("undo over SSH: %+v", commit)
	}
	var found struct{ Results []codeStudioSearchResult }
	studioGitCall(t, h.handleSearch, "../search?source=git&q=todo&case=false"+ws, nil, 200, &found)
	if len(found.Results) != 1 || found.Results[0] != (codeStudioSearchResult{Path: "/workspace/todo.txt", Line: 1, Preview: "TODO here"}) {
		t.Fatalf("search over SSH: %+v", found)
	}
}
