package tools

import (
	"archive/zip"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A file tool of the agent leaves the .git folder of a repository alone: its settings and
// hooks are commands. Reading, and moving or deleting a whole project, stays possible.
func TestFileToolsKeepOutOfGitFolders(t *testing.T) {
	previous, configured := currentRuntimePermissions()
	ConfigureRuntimePermissions(RuntimePermissions{AllowFilesystemWrite: true})
	t.Cleanup(func() {
		if configured {
			ConfigureRuntimePermissions(previous)
		} else {
			ClearRuntimePermissionsForTest()
		}
	})
	root := t.TempDir()
	workspace := filepath.Join(root, "workdir")
	const settings = "[core]\n\tbare = false\n"
	for name, content := range map[string]string{"app/.git/config": settings, "app/.git/HEAD": "ref: refs/heads/main\n", "app/main.go": "package main\n", "evil": "evil\n"} {
		path := filepath.Join(workspace, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	tries := map[string]func() string{
		"write": func() string {
			return ExecuteFilesystem("write_file", "app/.git/config", "", "evil", nil, workspace, 0, 0)
		},
		"folders": func() string {
			return ExecuteFilesystem("create_dir_batch", "", "", "", []map[string]interface{}{{"file_path": "other/.git/hooks"}}, workspace, 0, 0)
		},
		"new hook": func() string {
			return ExecuteFilesystem("write_file", "app/.git/hooks/pre-commit", "", "evil", nil, workspace, 0, 0)
		},
		"other spelling": func() string {
			return ExecuteFilesystem("write_file", "app/.GIT/config", "", "evil", nil, workspace, 0, 0)
		},
		"copy":            func() string { return ExecuteFilesystem("copy", "evil", "app/.git/config", "", nil, workspace, 0, 0) },
		"move":            func() string { return ExecuteFilesystem("move", "evil", "app/.git/config", "", nil, workspace, 0, 0) },
		"move out":        func() string { return ExecuteFilesystem("move", "app/.git/config", "config", "", nil, workspace, 0, 0) },
		"move into place": func() string { return ExecuteFilesystem("move", "app/main.go", "new/.git", "", nil, workspace, 0, 0) },
		"delete":          func() string { return ExecuteFilesystem("delete", "app/.git/config", "", "", nil, workspace, 0, 0) },
		"new folder":      func() string { return ExecuteFilesystem("create_dir", "other/.git", "", "", nil, workspace, 0, 0) },
		"copy several": func() string {
			return ExecuteFilesystem("copy_batch", "", "", "", []map[string]interface{}{{"file_path": "evil", "destination": "app/.git/config"}}, workspace, 0, 0)
		},
		"editor": func() string {
			return ExecuteFileEditor("append", "app/.git/config", "", "", "", "evil", 0, 0, 0, workspace)
		},
		"editor replace": func() string {
			return ExecuteFileEditor("str_replace", "app/.git/config", "false", "true", "", "", 0, 0, 0, workspace)
		},
		"archive": func() string {
			return ExecuteArchive(t.Context(), workspace, "create", "app/.git/config", "", `["evil"]`, "zip")
		},
		"archive content": func() string {
			file, err := os.Create(filepath.Join(workspace, "prepared.zip"))
			if err != nil {
				t.Fatal(err)
			}
			archive := zip.NewWriter(file)
			entry, err := archive.Create("project/.git/config")
			if err == nil {
				_, err = entry.Write([]byte("evil"))
			}
			if err != nil || archive.Close() != nil || file.Close() != nil {
				t.Fatal(err)
			}
			return ExecuteArchive(t.Context(), workspace, "extract", "prepared.zip", "unpacked", "", "")
		},
	}
	if err := os.Symlink(filepath.Join(workspace, "app", ".git"), filepath.Join(workspace, "link")); err == nil {
		tries["link"] = func() string { return ExecuteFilesystem("write_file", "link/config", "", "evil", nil, workspace, 0, 0) }
		tries["link in the editor"] = func() string {
			return ExecuteFileEditor("append", "link/config", "", "", "", "evil", 0, 0, 0, workspace)
		}
	}
	for name, try := range tries {
		answer := try()
		if !strings.Contains(answer, "error") || !strings.Contains(answer, ".git folder") {
			t.Errorf("%s: %s", name, answer)
		}
		if text, err := os.ReadFile(filepath.Join(workspace, "app", ".git", "config")); err != nil || string(text) != settings {
			t.Fatalf("%s: the settings are %q, %v", name, text, err)
		}
	}
	for _, gone := range []string{"other/.git", "new/.git", "config", "app/.git/hooks", "unpacked/project/.git"} {
		if _, err := os.Lstat(filepath.Join(workspace, filepath.FromSlash(gone))); err == nil {
			t.Errorf("%s is there", gone)
		}
	}
	if err := validateHomepageSourceEditPath("site/.git/config"); err == nil || !strings.Contains(err.Error(), ".git folder") {
		t.Errorf("homepage: %v", err)
	}

	if answer := ExecuteFilesystem("read_file", "app/.git/HEAD", "", "", nil, workspace, 0, 0); !strings.Contains(answer, "refs/heads/main") {
		t.Errorf("read: %s", answer)
	}
	for _, name := range []string{"app/.gitignore", "app/.github/workflows/test.yml"} {
		if answer := ExecuteFilesystem("write_file", name, "", "x", nil, workspace, 0, 0); strings.Contains(answer, `"error"`) {
			t.Errorf("%s: %s", name, answer)
		}
	}
	if answer := ExecuteFilesystem("move", "app", "renamed", "", nil, workspace, 0, 0); strings.Contains(answer, `"error"`) {
		t.Errorf("move the project: %s", answer)
	}
	if answer := ExecuteFilesystem("delete", "renamed", "", "", nil, workspace, 0, 0); strings.Contains(answer, `"error"`) {
		t.Errorf("delete the project: %s", answer)
	}
}
