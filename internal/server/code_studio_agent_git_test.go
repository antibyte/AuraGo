package server

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

// The settings and hooks of a repository are commands. The tools for files, for which
// nobody asks the user, must not write them.
func TestCodeStudioAgentWritesNothingIntoGit(t *testing.T) {
	b := newStudioTurnBench(t)
	_, files := b.inAgentWorkspace()
	settings := filepath.Join(files, "project", ".git", "config")
	if err := os.MkdirAll(filepath.Dir(settings), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(settings, []byte("[core]\n\tbare = false\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	before := studioTreeHash(t, files)
	local := studioChat(codeStudioLocalWorkspaceID, "conversationaa")
	write := func(path string) map[string]any {
		return map[string]any{"operation": "write_file", "path": path, "file_path": path, "content": "[core]\n\tfsmonitor = touch /tmp/x\n"}
	}
	for _, attempt := range []struct {
		name, tool, want string
		args             map[string]any
	}{
		{"the tool of the desktop", "virtual_desktop_files", "in the terminal", write("project/.git/config")},
		{"a new repository", "virtual_desktop_files", "in the terminal", write("project/lib/.GIT/config")},
		{"a patch", "virtual_desktop_files", "ask the user", map[string]any{"operation": "patch_file", "path": "project/.git/config", "old_text": "bare = false", "new_text": "fsmonitor = x"}},
		{"a deletion", "virtual_desktop_files", ".git", map[string]any{"operation": "delete_file", "path": "project"}},
		{"another tool for files", "filesystem", "virtual_desktop_files", write("../virtual_desktop/project/.git/config")},
		{"an editor", "file_editor", "virtual_desktop_files", map[string]any{"operation": "str_replace", "file_path": filepath.ToSlash(settings), "old": "bare = false", "new": "fsmonitor = x"}},
	} {
		if result := b.callTool(local, attempt.tool, attempt.args); !strings.Contains(result, attempt.want) {
			t.Errorf("%s: %q", attempt.name, result)
		}
		if studioTreeHash(t, files) != before {
			t.Fatalf("%s has changed something", attempt.name)
		}
	}
}

func TestCodeStudioAgentWritesNothingIntoGitOverSSH(t *testing.T) {
	b := newCodeStudioKeepBench(t, true)
	studioGitStart(t, filepath.Join(b.root, "app"))
	if err := os.Symlink(".git", filepath.Join(b.root, "app", "meta")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink("app/.git/hooks", filepath.Join(b.root, "hooks")); err != nil {
		t.Fatal(err)
	}
	backend, err := b.handlers.codeStudioBackendByID(t.Context(), b.one)
	if err != nil {
		t.Fatal(err)
	}
	ws := codeStudioAgentWorkspace{backend: backend, info: backend.Info(), handlers: b.handlers}
	before := studioTreeHash(t, b.root)
	for _, path := range []string{"app/.git/config", "app/.git/hooks/post-checkout", "app/.git/commondir", "lib/.git", "lib/.git/config", "app/.GIT/config", "app/git~1/config", "app/.git./x",
		"app/.g\u200cit/config", "app/meta/config", "app/meta/new/x", "hooks/post-checkout"} {
		if err := ws.Write(t.Context(), "/workspace/"+path, []byte("x")); !errors.Is(err, desktop.ErrAgentGitFolder) {
			t.Errorf("%s: %v", path, err)
		}
		if studioTreeHash(t, b.root) != before {
			t.Fatalf("%s has changed something", path)
		}
	}
	if err := ws.Write(t.Context(), "/workspace/app/.gitignore", []byte("x")); err != nil {
		t.Error(err)
	}
	// The user can do that in the editor.
	if err := backend.Write(t.Context(), "/workspace/app/.git/info/exclude", []byte("x"), false); err != nil {
		t.Error(err)
	}
}
