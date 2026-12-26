package server

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

// studioPut makes files, each with its own name as the content. A name with a slash at its
// end is a folder.
func studioPut(t *testing.T, root string, names ...string) {
	t.Helper()
	for _, name := range names {
		path := filepath.Join(root, name)
		if strings.HasSuffix(name, "/") {
			if err := os.MkdirAll(path, 0o755); err != nil {
				t.Fatal(err)
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(name), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func studioLink(t *testing.T, target, path string) {
	t.Helper()
	if err := os.Symlink(target, path); err != nil {
		t.Fatal(err)
	}
}

func sameNames(t *testing.T, got []string, want ...string) {
	t.Helper()
	got = slices.Clone(got)
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("got  %q\nwant %q", got, want)
	}
}

// studioHostileNames are files that no command may take for something else.
var studioHostileNames = []string{"-rf", "--upload-pack=x", "$(id)", "`id`", "a b", " edge ", "quote'\"", "star*[1]?", `back\slash`,
	"line\nbreak", "trailing\n", "tab\there", "Grüße", strings.Repeat("n", 255)}

func TestCodeStudioFileList(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, studioHostileNames...)
		studioPut(t, b.root, "build/out.o", "build/dist/deep.o", "build/node_modules/x.js", "src/main.c", "node_modules/x/index.js", "sub/.cache/y", ".aurago-copy-1/half", "empty/")
		studioPut(t, filepath.Dir(b.root), "outside/secret.txt")
		studioLink(t, "../outside", filepath.Join(b.root, "out"))
		studioLink(t, "nowhere", filepath.Join(b.root, "dangling"))
		if err := os.WriteFile(filepath.Join(b.root, "caf\xe9"), nil, 0o600); err != nil {
			t.Fatal(err)
		}

		app := studioGitStart(t, filepath.Join(b.root, "app[1]"))
		studioPut(t, filepath.Join(b.root, "app[1]"), ".gitignore", "tracked.txt", "deleted.txt", "both.txt", "clash.txt", "target/kept.txt", "line\nbreak")
		if err := os.WriteFile(filepath.Join(b.root, "app[1]", ".gitignore"), []byte("*.log\ncache/\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		app("add", "-A")
		app("update-index", "--add", "--cacheinfo", "160000,"+strings.Repeat("1", 40)+",module")
		app("commit", "-q", "-m", "first")
		app("switch", "-q", "-c", "other")
		studioPut(t, filepath.Join(b.root, "app[1]"), "new.txt", "ignored.log", "cache/ignored", "node_modules/new.js")
		for _, side := range []string{"other", "main"} {
			app("switch", "-q", side)
			for _, name := range []string{"both.txt", "clash.txt"} {
				if err := os.WriteFile(filepath.Join(b.root, "app[1]", name), []byte(side), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			app("commit", "-q", "-a", "-m", side)
		}
		if studioGitFails(t, filepath.Join(b.root, "app[1]"), "merge", "-q", "other") != 1 {
			t.Fatal("the merge has no conflict")
		}
		for _, name := range []string{"deleted.txt", "clash.txt"} {
			if err := os.Remove(filepath.Join(b.root, "app[1]", name)); err != nil {
				t.Fatal(err)
			}
		}
		inner := studioGitStart(t, filepath.Join(b.root, "app[1]", "inner"))
		studioPut(t, filepath.Join(b.root, "app[1]", "inner"), "deep.txt")
		inner("add", "-A")

		inApp := []string{"app[1]/.gitignore", "app[1]/tracked.txt", "app[1]/both.txt", "app[1]/target/kept.txt", "app[1]/line\nbreak",
			"app[1]/new.txt", "app[1]/node_modules/new.js", "app[1]/inner/deep.txt"}
		all := append(slices.Concat(studioHostileNames, inApp), "build/out.o", "build/dist/deep.o", "src/main.c", "out", "dangling")
		paths, last := b.lines("files/list?path=/workspace")
		sameNames(t, paths, all...)
		if slices.Index(paths, "build/out.o") < slices.Index(paths, "src/main.c") {
			t.Error("what a build has made comes before the sources")
		}
		if !last.Complete || last.Reason != "" || last.Path != codeStudioWorkspaceRoot || last.InvalidNames != 1 || last.Unreadable.Count != 0 {
			t.Errorf("the last line is %+v", last)
		}
		sameNames(t, last.Repositories, "app[1]", "app[1]/inner")

		// A part of a repository, and a folder that the list leaves out unless it is asked for.
		paths, last = b.lines("files/list?path=/workspace/app[1]/target")
		sameNames(t, paths, "app[1]/target/kept.txt")
		sameNames(t, last.Repositories, "app[1]/target")
		paths, _ = b.lines("files/list?path=/workspace/app[1]/cache")
		sameNames(t, paths, "app[1]/cache/ignored")
		paths, _ = b.lines("files/list?path=/workspace/node_modules")
		sameNames(t, paths, "node_modules/x/index.js")
		if paths, last = b.lines("files/list?path=/workspace/empty"); len(paths) != 0 || !last.Complete {
			t.Errorf("an empty folder has %q, %+v", paths, last)
		}

		for limit, complete := range map[int]bool{len(all): true, len(all) - 1: false, 1: false} {
			paths, last = b.lines(fmt.Sprintf("files/list?limit=%d", limit))
			if len(paths) != limit || last.Complete != complete || last.Reason != map[bool]string{false: "limit"}[complete] {
				t.Errorf("limit %d: %d names, %+v", limit, len(paths), last)
			}
		}
		for path, want := range map[string]string{"path=/workspace/none": "file_not_found", "path=/workspace/out": "file_not_found",
			"path=/workspace/src/main.c": "file_not_found", "path=/workspace/none/deeper": "file_not_found",
			"path=/workspace/../etc": "invalid_path", "limit=0": "invalid_request", "limit=x": "invalid_request"} {
			for _, route := range []string{"files/list?", "files?"} {
				if route == "files?" && !strings.HasPrefix(path, "path=/workspace/n") {
					continue
				}
				rec := b.send(b.one, http.MethodGet, route+path, nil)
				var answer struct{ Code string }
				if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil || answer.Code != want {
					t.Errorf("%s%s = %d %s, want %s", route, path, rec.Code, rec.Body, want)
				}
			}
		}
	})
}

// A folder that the account may not open is named, and the rest is there.
func TestCodeStudioFileListWithoutPermission(t *testing.T) {
	if os.Geteuid() == 0 {
		t.Skip("root may open every folder")
	}
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "a.txt", "locked here/x", "app/b.txt", "app/locked/x")
		studioGitStart(t, filepath.Join(b.root, "app"))
		for _, folder := range []string{"locked here", "app/locked"} {
			path := filepath.Join(b.root, folder)
			if err := os.Chmod(path, 0); err != nil {
				t.Fatal(err)
			}
			t.Cleanup(func() { _ = os.Chmod(path, 0o700) })
		}
		paths, last := b.lines("files/list")
		sameNames(t, paths, "a.txt", "app/b.txt")
		slices.Sort(last.Unreadable.Paths)
		if want := (codeStudioNamed{2, []string{"/workspace/app/locked", "/workspace/locked here"}}); !last.Complete || !reflect.DeepEqual(last.Unreadable, want) {
			t.Errorf("the last line is %+v", last)
		}
		if rec := b.send(b.one, http.MethodGet, "files/list?path=/workspace/app/locked", nil); !strings.Contains(rec.Body.String(), "permission_denied") {
			t.Errorf("a locked folder answers %d %s", rec.Code, rec.Body)
		}
	})
}

// The files of a sparse checkout that are not here are not in the list.
func TestCodeStudioFileListSparse(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		git := studioGitStart(t, b.root)
		studioPut(t, b.root, "top.txt", "in/a.txt", "away/b.txt", "local.txt")
		git("add", "-A")
		git("commit", "-q", "-m", "first")
		git("sparse-checkout", "set", "in")
		git("update-index", "--skip-worktree", "local.txt")
		paths, last := b.lines("files/list")
		sameNames(t, paths, "top.txt", "in/a.txt", "local.txt")
		sameNames(t, last.Repositories, "")
	})
}

// The first names are there while the workspace still looks, and the program ends with the
// request.
func TestCodeStudioFileListComesInPieces(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "first.txt")
		slow := t.TempDir()
		pid := filepath.Join(slow, "pid")
		script := "#!/bin/sh\ncase $* in *-print0*) printf './first.txt\\000'; echo $$ >" + pid + "; exec sleep 300 ;; esac\n"
		if err := os.WriteFile(filepath.Join(slow, "find"), []byte(script), 0o755); err != nil {
			t.Fatal(err)
		}
		t.Setenv("PATH", slow+string(os.PathListSeparator)+os.Getenv("PATH"))
		server := httptest.NewServer(b.mux)
		defer server.Close()
		request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, server.URL+"/api/code-studio/files/list?ws="+b.one, nil)
		if err != nil {
			t.Fatal(err)
		}
		answer, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		line, err := bufio.NewReader(answer.Body).ReadString('\n')
		if err != nil || line != `{"paths":["first.txt"]}`+"\n" {
			t.Fatalf("%v: the first line is %q", err, line)
		}
		_ = answer.Body.Close()
		waitForStudioProgram(t, pid)
	})
}

// waitForStudioProgram waits until the program that has left its number in a file has ended.
func waitForStudioProgram(t *testing.T, file string) {
	t.Helper()
	number, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	stat := filepath.Join("/proc", strings.TrimSpace(string(number)), "stat")
	for deadline := time.Now().Add(time.Minute); ; time.Sleep(50 * time.Millisecond) {
		state, err := os.ReadFile(stat)
		if _, rest, _ := strings.Cut(string(state), ") "); err != nil || strings.HasPrefix(rest, "Z") {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("the program goes on without its request")
		}
	}
}
