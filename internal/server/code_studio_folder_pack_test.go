package server

import (
	"archive/zip"
	"bytes"
	"io"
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

// unpackStudio reads a ZIP: mode and content or target by name. The note is returned apart.
func unpackStudio(t *testing.T, data []byte) (found map[string]string, note string) {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal(err)
	}
	found = map[string]string{}
	for _, entry := range archive.File {
		file, err := entry.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(file)
		if err != nil {
			t.Fatalf("%q: %v", entry.Name, err)
		}
		if entry.Name == codeStudioPackNote {
			note = string(content)
			continue
		}
		name := strings.TrimSuffix(entry.Name, "/")
		if _, twice := found[name]; twice || !entry.Mode().IsDir() && name != entry.Name {
			t.Errorf("a wrong entry: %q", entry.Name)
		}
		found[name] = entry.Mode().String() + " " + string(content)
	}
	return found, note
}

// pack downloads a folder.
func (b *codeStudioKeepBench) pack(query string) (http.Header, []byte) {
	b.t.Helper()
	rec := b.send(b.one, http.MethodGet, "download?path="+query, nil)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "application/zip" {
		b.t.Fatalf("%s = %d %s", query, rec.Code, rec.Body)
	}
	return rec.Header(), rec.Body.Bytes()
}

func TestCodeStudioFolderDownload(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		for _, name := range studioHostileNames {
			studioPut(t, b.root, "Über uns/"+name, "Über uns/deep/"+name+"/x")
		}
		studioPut(t, b.root, "Über uns/.git/config", "Über uns/sub/.git", "Über uns/.gitignore", "Über uns/empty/", "Über uns/run.sh", "Über uns/one",
			"Über uns/.aurago-copy-1/half")
		studioPut(t, filepath.Dir(b.root), "outside/secret.txt")
		studioLink(t, "../../outside", filepath.Join(b.root, "Über uns/out"))
		if err := os.Link(filepath.Join(b.root, "Über uns/one"), filepath.Join(b.root, "Über uns/two")); err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(filepath.Join(b.root, "Über uns/run.sh"), 0o755); err != nil {
			t.Fatal(err)
		}
		large := bytes.Repeat([]byte("0123456789abcdef"), 100_000)
		if err := os.WriteFile(filepath.Join(b.root, "Über uns/large.png"), large, 0o600); err != nil {
			t.Fatal(err)
		}
		all := studioSnapshot(t, filepath.Join(b.root, "Über uns"))
		for name := range all {
			if strings.HasPrefix(name, ".aurago-") {
				delete(all, name)
			}
		}
		inside := func(git bool) map[string]string {
			want := map[string]string{}
			for name, value := range all {
				if !git && slices.Contains(strings.Split(name, "/"), ".git") {
					continue
				}
				want[strings.ReplaceAll(filepath.Join("Über uns", name), `\`, "%5C")] = value
			}
			return want
		}
		header, data := b.pack("/workspace/%C3%9Cber%20uns")
		if got := header.Get("Content-Disposition"); got != "attachment; filename*=utf-8''%C3%9Cber%20uns.zip" {
			t.Errorf("the name is %q", got)
		}
		found, note := unpackStudio(t, data)
		sameSnapshot(t, "without git", found, inside(false))
		if !strings.Contains(note, `back\slash`) || strings.Contains(note, "Not in the archive") {
			t.Errorf("the note says %q", note)
		}
		_, data = b.pack("/workspace/%C3%9Cber%20uns&git=1")
		found, _ = unpackStudio(t, data)
		sameSnapshot(t, "with git", found, inside(true))

		// A whole workspace, and a folder with nothing in it. Neither needs a note.
		if err := os.RemoveAll(filepath.Join(b.root, "Über uns")); err != nil {
			t.Fatal(err)
		}
		studioPut(t, b.root, "a", "empty/")
		_, data = b.pack("/workspace")
		found, note = unpackStudio(t, data)
		top := filepath.Base(b.root)
		if b.one == codeStudioLocalWorkspaceID {
			top = "workspace"
		}
		if len(found) != 3 || !strings.HasSuffix(found[top+"/a"], " a") || note != "" {
			t.Errorf("the workspace has %q, %q", found, note)
		}
		_, data = b.pack("/workspace/empty")
		if found, note = unpackStudio(t, data); len(found) != 1 || found["empty"] == "" || note != "" {
			t.Errorf("an empty folder has %q, %q", found, note)
		}

		studioLink(t, "../outside", filepath.Join(b.root, "way"))
		for path, want := range map[string]struct {
			status int
			code   string
		}{"/workspace/none": {404, "file_not_found"}, "/workspace/a/b": {404, "file_not_found"}, "/etc": {400, "invalid_path"}} {
			var answer struct{ Code string }
			if b.ask(want.status, b.one, http.MethodGet, "download?path="+path, nil, &answer); answer.Code != want.code {
				t.Errorf("%s = %+v", path, answer)
			}
		}
		for _, path := range []string{"way", "way/x"} {
			if rec := b.send(b.one, http.MethodGet, "download?path=/workspace/"+path, nil); rec.Code < 400 || rec.Code >= 500 {
				t.Errorf("%s leads outside = %d %q", path, rec.Code, rec.Body)
			}
		}
	})
}

// What cannot be read is missing, and the archive says so.
func TestCodeStudioFolderDownloadNamesWhatIsMissing(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root may read every file")
	}
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a", "src/m/closed file", "src/locked/x", "src/z")
		for _, name := range []string{"src/m/closed file", "src/locked"} {
			path := filepath.Join(b.root, name)
			if err := os.Chmod(path, 0); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = os.Chmod(path, 0o700) })
		}
		_, data := b.pack("/workspace/src")
		found, note := unpackStudio(t, data)
		for _, name := range []string{"src/a", "src/m", "src/z"} {
			if found[name] == "" {
				t.Errorf("%s is missing", name)
			}
		}
		for _, line := range []string{"changed meanwhile:\r\n  m/closed file\r\n", "is not in the archive:\r\n  locked\r\n"} {
			if !strings.Contains(note, line) {
				t.Errorf("the note says %q, but not %q", note, line)
			}
		}
		var answer struct{ Code string }
		if b.ask(http.StatusBadRequest, b.one, http.MethodGet, "download?path=/workspace/src/locked", nil, &answer); answer.Code != "permission_denied" {
			t.Errorf("a locked folder = %+v", answer)
		}
	})
}

// A program that is ended or a client that goes away: no part of a folder looks like all of
// it, and nothing goes on.
func TestCodeStudioFolderDownloadBreaksOff(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a", "src/b")
		tar := filepath.Join(filepath.Dir(b.root), "real.tar")
		if output, err := exec.Command("tar", "-cf", tar, "-C", filepath.Join(b.root, "src"), ".").CombinedOutput(); err != nil {
			t.Fatalf("%v: %s", err, output)
		}
		tools := t.TempDir()
		pid := filepath.Join(tools, "pid")
		t.Setenv("PATH", tools+string(os.PathListSeparator)+os.Getenv("PATH"))
		server := httptest.NewServer(b.mux)
		defer server.Close()
		client := &http.Client{Transport: &http.Transport{}, Timeout: time.Minute}
		get := func(end string) (*http.Response, error) {
			script := "#!/bin/sh\ncase $1 in --help) exit ;; esac\n" + end + "\n"
			if err := os.WriteFile(filepath.Join(tools, "tar"), []byte(script), 0o755); err != nil {
				t.Fatal(err)
			}
			return client.Get(server.URL + "/api/code-studio/download?ws=" + b.one + "&path=/workspace/src")
		}
		for what, end := range map[string]string{"in the middle": "head -c 1200 " + tar, "between two files": "head -c 1024 " + tar + "; kill -9 $$",
			"after its last file": "cat " + tar + "; kill -9 $$",
			"with no end":         "cat " + tar + "; exec yes"} {
			answer, err := get(end)
			if err != nil {
				t.Errorf("%s: %v", what, err)
				continue
			}
			if data, err := io.ReadAll(answer.Body); err == nil {
				t.Errorf("%s: %d bytes look like a whole answer, %d", what, len(data), answer.StatusCode)
			}
			_ = answer.Body.Close()
		}
		if answer, err := get("exit 2"); err != nil || answer.StatusCode != http.StatusBadGateway {
			t.Errorf("without an archive: %v, %v", answer, err)
		}
		answer, err := get("echo $$ >" + pid + "; head -c 1024 " + tar + "; exec sleep 600")
		if err != nil {
			t.Fatal(err)
		}
		_ = answer.Body.Close()
		for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(20 * time.Millisecond) {
			if content, _ := os.ReadFile(pid); len(content) > 0 {
				break
			}
			if time.Now().After(deadline) {
				t.Fatal("tar does not begin")
			}
		}
		waitForStudioProgram(t, pid)
	})
}
