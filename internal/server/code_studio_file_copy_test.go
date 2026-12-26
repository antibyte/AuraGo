package server

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// studioSnapshot describes everything in a folder: kind, mode and content or target by name.
func studioSnapshot(t *testing.T, root string) map[string]string {
	t.Helper()
	found := map[string]string{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		detail := ""
		switch {
		case entry.Type().IsRegular():
			content, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			detail = string(content)
		case entry.Type()&fs.ModeSymlink != 0:
			if detail, err = os.Readlink(path); err != nil {
				return err
			}
		}
		name, _ := filepath.Rel(root, path)
		found[name] = info.Mode().String() + " " + detail
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func studioNamesBelow(t *testing.T, root string) (names []string) {
	t.Helper()
	for name := range studioSnapshot(t, root) {
		if name != "." {
			names = append(names, name)
		}
	}
	return names
}

func sameSnapshot(t *testing.T, what string, got, want map[string]string) {
	t.Helper()
	for name, value := range want {
		if got[name] != value {
			t.Errorf("%s: %q is %q, want %q", what, name, got[name], value)
		}
	}
	for name, value := range got {
		if _, ok := want[name]; !ok {
			t.Errorf("%s: unexpected %q, %q", what, name, value)
		}
	}
}

type studioCopied struct {
	Status, Path, Type, Code, Reason string
	NewPath                          string `json:"new_path"`
	Skipped, Changed, Missing        codeStudioNamed
	Left                             []string
	Kept                             []codeStudioKeptFile
	NotKept                          codeStudioNotKept `json:"not_kept"`
}

// copy asks for a copy and expects a status and, unless it is 200, a code.
func (b *codeStudioKeepBench) copy(from, to string, replace bool, status int, code string) (answer studioCopied) {
	b.t.Helper()
	b.ask(status, b.one, http.MethodPost, "file/copy", map[string]any{"path": from, "new_path": to, "replace": replace}, &answer)
	if answer.Code != code {
		b.t.Fatalf("%s to %s = %+v, want %q", from, to, answer, code)
	}
	if status == http.StatusOK && (answer.Status != "ok" || answer.Path != from || answer.NewPath != to || answer.Kept == nil || answer.NotKept.Paths == nil || answer.Skipped.Paths == nil || answer.Changed.Paths == nil) {
		b.t.Fatalf("%s to %s = %+v", from, to, answer)
	}
	return answer
}

func TestCodeStudioFileCopy(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		for _, name := range studioHostileNames {
			studioPut(t, b.root, "src/"+name, "src/deep/"+name+"/x")
		}
		studioPut(t, b.root, "src/.git/config", "src/empty/", "src/run.sh", "src/closed/inside", "a.txt")
		studioPut(t, filepath.Dir(b.root), "outside/secret.txt")
		studioLink(t, "../../outside", filepath.Join(b.root, "src/out"))
		studioLink(t, "nowhere", filepath.Join(b.root, "src/dangling"))
		studioLink(t, "../outside", filepath.Join(b.root, "way"))
		old := time.Date(2020, 1, 2, 3, 4, 5, 0, time.UTC)
		for name, mode := range map[string]fs.FileMode{"src/run.sh": 0o755, "a.txt": 0o640, "src/closed/inside": 0o400, "src/closed": 0o555} {
			if err := os.Chmod(filepath.Join(b.root, name), mode); err != nil {
				t.Fatal(err)
			}
		}
		if err := os.Chtimes(filepath.Join(b.root, "src/run.sh"), old, old); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = exec.Command("chmod", "-R", "u+rwX", b.root).Run() })
		source := studioSnapshot(t, filepath.Join(b.root, "src"))

		if answer := b.copy("/workspace/src", "/workspace/copy", false, http.StatusOK, ""); answer.Type != "folder" || answer.Skipped.Count != 0 {
			t.Errorf("the answer is %+v", answer)
		}
		sameSnapshot(t, "copy", studioSnapshot(t, filepath.Join(b.root, "copy")), source)
		if info, err := os.Stat(filepath.Join(b.root, "copy/run.sh")); err != nil || !info.ModTime().Equal(old) {
			t.Errorf("the copy of a file has a new time: %v", err)
		}
		// Folders that do not exist yet, and every name as the source and as the target.
		b.copy("/workspace/src/closed", "/workspace/new/deep/closed", false, http.StatusOK, "")
		sameSnapshot(t, "new/deep/closed", studioSnapshot(t, filepath.Join(b.root, "new/deep/closed")), studioSnapshot(t, filepath.Join(b.root, "src/closed")))
		for _, name := range studioHostileNames {
			if strings.Contains(name, `\`) {
				continue // a path of a request takes it for a slash
			}
			b.copy("/workspace/src/"+name, "/workspace/names/"+name, false, http.StatusOK, "")
			if got := studioContent(t, filepath.Join(b.root, "names", name)); got != "src/"+name {
				t.Errorf("the copy of %q has %q", name, got)
			}
		}
		if answer := b.copy("/workspace/src/out", "/workspace/link", false, http.StatusOK, ""); answer.Type != "link" {
			t.Errorf("the answer for a link is %+v", answer)
		}
		if target, err := os.Readlink(filepath.Join(b.root, "link")); err != nil || target != "../../outside" {
			t.Errorf("the copy of a link leads to %q, %v", target, err)
		}

		// Nothing below may change anything.
		before := studioSnapshot(t, b.root)
		for _, wrong := range []struct {
			from, to string
			replace  bool
			status   int
			code     string
		}{
			{"a.txt", "a.txt", true, 400, "invalid_path"}, {"src", "src/deep/again", false, 400, "invalid_path"},
			{"src", "src", false, 400, "invalid_path"}, {"", "all", false, 400, "invalid_path"}, {"a.txt", "", true, 400, "invalid_path"},
			{"../a.txt", "b.txt", false, 400, "invalid_path"}, {"none", "b.txt", false, 404, "file_not_found"},
			{"none/a.txt", "x/y/b.txt", false, 404, "file_not_found"}, {"way/secret.txt", "b.txt", false, 404, "file_not_found"},
			{"a.txt", "way/b.txt", false, 404, "file_not_found"}, {"a.txt", "a.txt/b.txt", false, 400, "invalid_path"}, {"src", "a.txt/b.txt", false, 404, "file_not_found"},
			{"a.txt", "link", false, 409, "file_exists"}, {"a.txt", "copy", true, 409, "file_exists"}, {"src", "a.txt", true, 409, "file_exists"},
		} {
			path := func(name string) string { return strings.TrimSuffix("/workspace/"+name, "/") }
			b.copy(path(wrong.from), path(wrong.to), wrong.replace, wrong.status, wrong.code)
		}
		sameSnapshot(t, "after refusals", studioSnapshot(t, b.root), before)

		// What is replaced can come back.
		studioPut(t, b.root, "b.txt")
		answer := b.copy("/workspace/a.txt", "/workspace/b.txt", true, http.StatusOK, "")
		if len(answer.Kept) != 1 || answer.Kept[0].Path != "/workspace/b.txt" || answer.NotKept.Count != 0 || studioContent(t, filepath.Join(b.root, "b.txt")) != "a.txt" {
			t.Errorf("replacing = %+v", answer)
		}
		answer = b.copy("/workspace/a.txt", "/workspace/link", true, http.StatusOK, "")
		if len(answer.Kept) != 0 || answer.NotKept.Reasons["/workspace/link"] != "link" || studioContent(t, filepath.Join(filepath.Dir(b.root), "outside/secret.txt")) != "outside/secret.txt" {
			t.Errorf("replacing a link = %+v", answer)
		}
	})
}

// A copy that cannot be finished leaves nothing, not even the folders on the way to it.
func TestCodeStudioFileCopyFails(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root may read every file")
	}
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a", "src/closed/deep/b", "src/z", "locked/")
		for name, mode := range map[string]fs.FileMode{"src/closed/deep/b": 0, "src/closed/deep": 0o555, "src/closed": 0o555, "locked": 0o555} {
			path := filepath.Join(b.root, name)
			if err := os.Chmod(path, mode); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = os.Chmod(path, 0o700) })
		}
		names := func() (all []string) {
			_ = filepath.WalkDir(b.root, func(path string, _ fs.DirEntry, _ error) error { all = append(all, path); return nil })
			return all
		}
		before := names()
		b.copy("/workspace/src", "/workspace/new/deep/copy", false, http.StatusBadRequest, "permission_denied")
		b.copy("/workspace/src", "/workspace/copy", false, http.StatusBadRequest, "permission_denied")
		b.copy("/workspace/src/closed/deep/b", "/workspace/copy", false, http.StatusBadRequest, "permission_denied")
		b.copy("/workspace/src/a", "/workspace/locked/a", false, http.StatusBadRequest, "permission_denied")
		b.copy("/workspace/src/a", "/workspace/locked/new/a", false, http.StatusBadRequest, "permission_denied")
		if after := names(); !slices.Equal(after, before) {
			t.Fatalf("there is a rest: %q, before %q", after, before)
		}

		// A full disk, and a page that leaves.
		tools := t.TempDir()
		pid := filepath.Join(tools, "pid")
		t.Setenv("PATH", tools+string(os.PathListSeparator)+os.Getenv("PATH"))
		program := func(end string) {
			script := "#!/bin/sh\nfor to; do :; done\nmkdir -p \"$to/half\" && echo x >\"$to/half/x\"\n" + end + "\n"
			if err := os.WriteFile(filepath.Join(tools, "cp"), []byte(script), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		program("echo \"cp: cannot open 'q'\" >&2; echo \"cp: error writing '$to/y': No space left on device\" >&2; exit 1")
		b.copy("/workspace/src", "/workspace/new/copy", false, http.StatusInsufficientStorage, "disk_full")
		program("echo \"cp: error reading 'q': Input/output error\" >&2; exit 1")
		b.copy("/workspace/src", "/workspace/copy", false, http.StatusBadGateway, "copy_failed")
		if after := names(); !slices.Equal(after, before) {
			t.Fatalf("there is a rest: %q, before %q", after, before)
		}

		program("echo $$ >" + pid + "; exec sleep 300")
		server := httptest.NewServer(b.mux)
		defer server.Close()
		request, err := http.NewRequest(http.MethodPost, server.URL+"/api/code-studio/file/copy",
			strings.NewReader(`{"path":"/workspace/src","new_path":"/workspace/new/copy"}`))
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set(codeStudioWorkspaceHeader, b.one)
		client := &http.Client{Transport: &http.Transport{}}
		left := make(chan struct{})
		go func() {
			defer close(left)
			if answer, err := client.Do(request); err == nil {
				_ = answer.Body.Close()
				t.Errorf("there is an answer: %s", answer.Status)
			}
		}()
		for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(20 * time.Millisecond) {
			if content, _ := os.ReadFile(pid); len(content) > 0 {
				break
			}
			if time.Now().After(deadline) {
				t.Fatal("the copy does not begin")
			}
		}
		client.CloseIdleConnections()
		server.CloseClientConnections()
		<-left
		waitForStudioProgram(t, pid)
		for deadline := time.Now().Add(20 * time.Second); !slices.Equal(names(), before); time.Sleep(50 * time.Millisecond) {
			if time.Now().After(deadline) {
				t.Fatalf("there is a rest: %q, before %q", names(), before)
			}
		}
	})
}
