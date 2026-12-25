package server

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Somebody puts a link to a folder outside of the workspace in the place of a folder that a
// script has gone to already.
func TestCodeStudioFolderBecomesALink(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		outside := filepath.Join(filepath.Dir(b.root), "outside")
		studioPut(t, outside, "secret.txt", "repo/secret.txt", "src/secret.txt")
		studioGitRun(t, filepath.Join(outside, "repo"), "init", "-q")
		before := studioSnapshot(t, outside)
		tools, path := t.TempDir(), os.Getenv("PATH")
		t.Setenv("PATH", tools+string(os.PathListSeparator)+path)
		// swap does it when tool runs for the first time.
		swap := func(tool, folder string) {
			t.Helper()
			script := fmt.Sprintf("#!/bin/sh\nif mkdir '%[1]s/%[2]s-%[3]s' 2>/dev/null; then mv '%[4]s/%[3]s' '%[4]s/%[3]s-was'; ln -s ../outside '%[4]s/%[3]s'; fi\n"+
				"PATH='%[5]s'; export PATH; exec %[2]s \"$@\"\n", tools, tool, folder, b.root, path)
			if err := os.WriteFile(filepath.Join(tools, tool), []byte(script), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		swapped := func(tool, folder string) {
			t.Helper()
			if err := os.Remove(filepath.Join(tools, tool)); err != nil {
				t.Fatal(err)
			}
			if target, err := os.Readlink(filepath.Join(b.root, folder)); err != nil || target != "../outside" {
				t.Fatalf("%s has not become a link: %v", folder, err)
			}
		}

		studioPut(t, b.root, "list/own.txt", "list/repo/own.txt", "from/src/own.txt", "to/other.txt", "pack/own.txt")
		studioGitRun(t, filepath.Join(b.root, "list/repo"), "init", "-q")
		swap("find", "list")
		names, last := b.lines("files/list?path=/workspace/list")
		swapped("find", "list")
		sameNames(t, names, "list/own.txt", "list/repo/own.txt")
		if !last.Complete {
			t.Errorf("the list: %+v", last)
		}

		swap("cp", "from")
		b.copy("/workspace/from/src", "/workspace/copy", false, http.StatusOK, "")
		swapped("cp", "from")
		if entries, err := os.ReadDir(filepath.Join(b.root, "copy")); err != nil || len(entries) != 1 || entries[0].Name() != "own.txt" {
			t.Errorf("the copy has %v, %v", entries, err)
		}
		swap("cp", "to")
		// The move to the right name refuses: on an SSH host the link leads out of the workspace,
		// in the container it is no folder.
		rec := b.send(b.one, http.MethodPost, "file/copy", map[string]any{"path": "/workspace/copy", "new_path": "/workspace/to/copy"})
		if text := rec.Body.String(); rec.Code < 400 || !strings.Contains(text, `"invalid_path"`) && !strings.Contains(text, `"file_not_found"`) {
			t.Errorf("a copy into a folder that is a link: %d %s", rec.Code, text)
		}
		swapped("cp", "to")

		swap("tar", "pack")
		_, archive := b.pack("/workspace/pack")
		swapped("tar", "pack")
		if found, note := unpackStudio(t, archive); found["pack/own.txt"] == "" || found["pack/secret.txt"] != "" || note != "" {
			t.Errorf("the archive has %q, %s", found, note)
		}
		sameSnapshot(t, "outside", studioSnapshot(t, outside), before)
	})
}
