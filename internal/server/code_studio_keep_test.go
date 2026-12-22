package server

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/dbutil"
)

// realContainer runs the commands of the managed container on this computer, with folders
// of the test for /workspace and /tmp. It cuts the output where the Docker adapter does.
type realContainer struct {
	fakeCodeStudioDockerAPI
	root, tmp string
	commands  *atomic.Int32
}

func (c realContainer) Exec(ctx context.Context, id string, argv []string, timeout time.Duration) (codeStudioExecResult, error) {
	return c.ExecWithStdin(ctx, id, argv, nil, timeout)
}

func (c realContainer) ExecWithStdin(ctx context.Context, _ string, argv []string, input []byte, _ time.Duration) (codeStudioExecResult, error) {
	c.commands.Add(1)
	args := slices.Clone(argv)
	for i, arg := range args {
		if rest, ok := strings.CutPrefix(arg, codeStudioWorkspaceRoot); ok && (rest == "" || rest[0] == '/') {
			args[i] = c.root + rest
		} else if rest, ok := strings.CutPrefix(arg, "/tmp/"); ok {
			args[i] = filepath.Join(c.tmp, rest)
		}
	}
	result, err := studioGitRunCombined(ctx, exec.CommandContext(ctx, args[0], args[1:]...), nil, input)
	if limit := codeStudioExecLimit(ctx) + 1; len(result.Output) > limit {
		result.Output = result.Output[:limit]
	}
	return result, err
}

func (c realContainer) PutArchive(_ context.Context, _ string, data []byte) error {
	entries := tar.NewReader(bytes.NewReader(data))
	entry, err := entries.Next()
	if err != nil {
		return err
	}
	content, err := io.ReadAll(entries)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(c.tmp, entry.Name), content, 0o600)
}

// codeStudioKeepBench is a workspace in a real folder, behind the commands of the container
// or behind an SSH server that runs commands in a real shell and serves the real disk.
type codeStudioKeepBench struct {
	*codeStudioHistoryBench
	root string // of the workspace
	used func() int
}

func newCodeStudioKeepBench(t *testing.T, overSSH bool) *codeStudioKeepBench {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("workspaces are POSIX systems, and so is what these tests run")
	}
	if _, err := exec.LookPath("git"); err != nil {
		t.Skip("git unavailable")
	}
	for name, value := range map[string]string{"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.DevNull, "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"} {
		t.Setenv(name, value)
	}
	patience := codeStudioGitTimeout
	codeStudioGitTimeout = 4 * time.Minute
	t.Cleanup(func() { codeStudioGitTimeout = patience })
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	root, tmp := filepath.Join(dir, "above", "ws"), filepath.Join(dir, "tmp")
	for _, folder := range []string{root, tmp} {
		if err := os.MkdirAll(folder, 0o700); err != nil {
			t.Fatal(err)
		}
	}
	f := startCodeStudioSSHFixture(t)
	s, _ := codeStudioRemoteTestServer(t, f)
	b := &codeStudioKeepBench{root: root, codeStudioHistoryBench: &codeStudioHistoryBench{t: t, server: s, fixture: f, mux: http.NewServeMux(), one: codeStudioLocalWorkspaceID}}
	if overSSH {
		f.disk = true
		f.exec = func(line string, stdin []byte) (string, uint32) {
			result, err := studioGitRunCombined(context.Background(), exec.Command("sh", "-c", line), nil, stdin)
			if err != nil {
				t.Errorf("%s: %v", line, err)
			}
			return result.Output, uint32(result.ExitCode)
		}
		remote := newCodeStudioRemote(f.testDial(t), slog.Default())
		t.Cleanup(remote.pool.closeAll)
		b.handlers = codeStudioHandlers{server: s, docker: &recordingCodeStudioDockerAPI{}, remote: remote}
		if _, err := remote.pool.get(t.Context(), "dev1", ""); err != nil { // so that it does not count later
			t.Fatal(err)
		}
		workspaces, err := b.handlers.workspaceStore(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		workspace, err := workspaces.Upsert(t.Context(), "dev1", root, "", nil)
		if err != nil {
			t.Fatal(err)
		}
		b.one = workspace.ID
		b.used = func() int { f.mu.Lock(); defer f.mu.Unlock(); return len(f.execs) }
	} else {
		commands := &atomic.Int32{}
		b.handlers = codeStudioHandlers{server: s, docker: realContainer{root: root, tmp: tmp, commands: commands}}
		b.used = func() int { return int(commands.Load()) }
	}
	for path, handler := range map[string]http.HandlerFunc{"file": b.handlers.handleFile, "git/discard": b.handlers.handleGitDiscard, "git/resolve": b.handlers.handleGitResolve,
		"history": b.handlers.handleHistory, "history/{id}": b.handlers.handleHistoryVersion, "history/restore": b.handlers.handleHistoryRestore} {
		b.mux.HandleFunc("/api/code-studio/"+path, handler)
	}
	return b
}

type codeStudioKeepAnswer struct {
	Error, Code string
	Remaining   int
	Kept        []codeStudioKeptFile
	NotKept     codeStudioNotKept `json:"not_kept"`
}

// remove sends a request that succeeds and removes contents.
func (b *codeStudioHistoryBench) remove(method, path string, body any) codeStudioKeepAnswer {
	b.t.Helper()
	var answer codeStudioKeepAnswer
	b.ask(http.StatusOK, b.one, method, path, body, &answer)
	if answer.Kept == nil || answer.NotKept.Paths == nil {
		b.t.Fatalf("%s %s: a list is missing in %+v", method, path, answer)
	}
	return answer
}

func (b *codeStudioKeepBench) discard(repo string, paths ...string) codeStudioKeepAnswer {
	b.t.Helper()
	return b.remove(http.MethodPost, "git/discard?repo="+repo, map[string]any{"paths": paths})
}

func (b *codeStudioKeepBench) content(id string) string {
	b.t.Helper()
	return b.call(http.StatusOK, b.one, http.MethodGet, "history/"+id, nil).Content
}

// read returns a file of the workspace, "gone" without one.
func (b *codeStudioKeepBench) read(path string) string {
	b.t.Helper()
	data, err := os.ReadFile(b.root + strings.TrimPrefix(path, codeStudioWorkspaceRoot))
	if os.IsNotExist(err) {
		return "gone"
	}
	if err != nil {
		b.t.Fatal(err)
	}
	return string(data)
}

// expect compares an answer with the contents before the change, by path, and with the
// files that are there now. lost are the paths that cannot be brought back.
func (b *codeStudioKeepBench) expect(answer codeStudioKeepAnswer, before map[string]string, lost ...string) {
	b.t.Helper()
	got := map[string]string{}
	for _, file := range answer.Kept {
		got[file.Path] = b.content(file.ID)
		want := ""
		if now := b.read(file.Path); now != "gone" {
			want = codehistory.SHA256([]byte(now))
		}
		if file.SHA != want {
			b.t.Errorf("%s: sha %q after the change, want %q", file.Path, file.SHA, want)
		}
	}
	if len(answer.Kept) != len(before) || !reflect.DeepEqual(got, before) {
		b.t.Errorf("kept %q, want %q", got, before)
	}
	slices.Sort(answer.NotKept.Paths)
	slices.Sort(lost)
	if answer.NotKept.Count != len(lost) || !slices.Equal(answer.NotKept.Paths, lost) {
		b.t.Errorf("not kept %+v, want %q", answer.NotKept, lost)
	}
	if b.t.Failed() {
		b.t.FailNow()
	}
}

func (b *codeStudioKeepBench) undo(want int, file codeStudioKeptFile) codeStudioHistoryAnswer {
	b.t.Helper()
	return b.call(want, b.one, http.MethodPost, "history/restore", map[string]string{"id": file.ID, "expected_sha": file.SHA})
}

func (b *codeStudioKeepBench) undoAll(answer codeStudioKeepAnswer, before map[string]string) {
	b.t.Helper()
	for _, file := range answer.Kept {
		b.undo(http.StatusOK, file)
		if got := b.read(file.Path); got != before[file.Path] {
			b.t.Errorf("%s came back as %q", file.Path, got)
		}
	}
}

func studioGitStart(t *testing.T, dir string) func(args ...string) string {
	t.Helper()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	git("init", "-q", "-b", "main")
	git("config", "user.name", "Studio Test")
	git("config", "user.email", "studio@example.invalid")
	return git
}

// A discard in the workspace itself, in a project below it and in a workspace that is a
// folder of a larger repository.
func TestCodeStudioDiscardKeepsContents(t *testing.T) {
	for _, at := range []struct {
		name, top, repo string
		ssh             bool
	}{
		{"container", ".", "", false}, {"project in the container", "app", "app", false},
		{"ssh", ".", "", true}, {"project over ssh", "app", "app", true}, {"part of a repository over ssh", "..", "", true},
	} {
		t.Run(at.name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, at.ssh)
			git := studioGitStart(t, filepath.Join(b.root, at.top))
			dir, virtual := filepath.Join(b.root, at.repo), strings.TrimSuffix(codeStudioWorkspaceRoot+"/"+at.repo, "/")+"/"
			const odd = "it's $HOME \"no\" -Grüße\n.txt"
			write := func(files map[string]string) {
				t.Helper()
				for name, content := range files {
					studioGitWrite(t, dir, name, content)
				}
			}
			tracked := []string{"changed.txt", "staged.txt", "deleted.txt", "both.txt", "dir/assumed.txt", odd, "crlf.txt", "binary.bin", ".env", "large.txt"}
			for _, name := range tracked {
				studioGitWrite(t, dir, name, "base of "+name+"\n")
			}
			write(map[string]string{".gitattributes": "crlf.txt text eol=crlf\n", ".gitignore": "*.log\n"})
			git("add", "-A")
			studioGitCommit(t, filepath.Join(b.root, at.top), 0, "base")
			studioGitRun(t, dir, "update-index", "--assume-unchanged", "dir/assumed.txt")

			write(map[string]string{"staged.txt": "staged\n", "both.txt": "only staged\n"})
			studioGitRun(t, dir, "add", "staged.txt", "both.txt")
			before := map[string]string{"changed.txt": "mine\n", "staged.txt": "mine on top\n", "dir/assumed.txt": "mine, unseen\n", odd: "mine, odd\n",
				"crlf.txt": "mine\r\n", "new.txt": "new\n", "fresh/a.txt": "a\n", "fresh/sub/b.txt": "b\n", "fresh/empty.txt": ""}
			write(before)
			write(map[string]string{"binary.bin": "\x00\x01", ".env": "KEY=mine\n", "large.txt": strings.Repeat("x", 1<<20+1),
				"key.txt": "-----BEGIN " + "PRIVATE KEY-----\n", "fresh/ignored.log": "stays\n", "fresh/inner/own.txt": "stays\n", "left/alone.txt": "stays\n"})
			studioGitStart(t, filepath.Join(dir, "fresh", "inner"))
			if err := errors.Join(os.Remove(filepath.Join(dir, "deleted.txt")), os.Symlink("../changed.txt", filepath.Join(dir, "fresh", "link"))); err != nil {
				t.Fatal(err)
			}

			began := b.used()
			answer := b.discard(at.repo, append(tracked[:len(tracked):len(tracked)], "dir", "new.txt", "key.txt", "fresh")...)
			if used := b.used() - began; used > 6 { // it was four before anything was kept
				t.Errorf("the discard took %d commands", used)
			}
			kept := map[string]string{}
			for name, content := range before {
				kept[virtual+name] = content
			}
			b.expect(answer, kept, virtual+"binary.bin", virtual+".env", virtual+"large.txt", virtual+"key.txt", virtual+"fresh/link")
			for name, want := range map[string]string{"changed.txt": "base of changed.txt\n", "staged.txt": "staged\n", "both.txt": "only staged\n", "deleted.txt": "base of deleted.txt\n",
				"dir/assumed.txt": "base of dir/assumed.txt\n", "crlf.txt": "base of crlf.txt\r\n", "binary.bin": "base of binary.bin\n", "fresh/a.txt": "gone", "new.txt": "gone",
				"fresh/ignored.log": "stays\n", "fresh/inner/own.txt": "stays\n", "left/alone.txt": "stays\n"} {
				if got := b.read(virtual + name); got != want {
					t.Errorf("%s is %q after the discard, want %q", name, got, want)
				}
			}

			// Undo leaves a file alone that somebody has written since, and one that came back.
			write(map[string]string{"changed.txt": "newer\n", "new.txt": "newer\n"})
			for _, file := range answer.Kept {
				if file.Path == virtual+"changed.txt" || file.Path == virtual+"new.txt" {
					if got := b.undo(http.StatusConflict, file); got.Code != "history_file_changed" || b.read(file.Path) != "newer\n" {
						t.Errorf("undo of %s after a change = %+v", file.Path, got)
					}
				}
			}
			write(map[string]string{"changed.txt": "base of changed.txt\n"})
			if err := os.Remove(filepath.Join(dir, "new.txt")); err != nil {
				t.Fatal(err)
			}
			b.undoAll(answer, kept)

			// Contents that are in the history already keep their version.
			mine := map[string]string{virtual + "changed.txt": "mine\n"}
			once := b.discard(at.repo, "changed.txt")
			b.expect(once, mine)
			b.expect(b.discard(at.repo, "changed.txt"), map[string]string{}) // nothing to discard
			write(map[string]string{"changed.txt": "mine\n"})
			twice := b.discard(at.repo, "changed.txt")
			b.expect(twice, mine)
			if once.Kept[0].ID != twice.Kept[0].ID {
				t.Errorf("the same content has the versions %s and %s", once.Kept[0].ID, twice.Kept[0].ID)
			}

			write(map[string]string{"changed.txt": "mine again\n"})
			var refused codeStudioKeepAnswer
			b.ask(http.StatusBadRequest, b.one, http.MethodPost, "git/discard?repo="+at.repo, map[string]any{"paths": []string{"changed.txt", "nope.txt"}}, &refused)
			if !strings.Contains(refused.Error, "did not match") || b.read(virtual+"changed.txt") != "mine again\n" {
				t.Errorf("refused discard = %+v, file %q", refused, b.read(virtual+"changed.txt"))
			}
		})
	}
}

func TestCodeStudioDiscardKeepsUpToItsLimits(t *testing.T) {
	for name, overSSH := range map[string]bool{"container": false, "ssh": true} {
		t.Run(name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, overSSH)
			studioGitStart(t, b.root)
			for i := range 201 {
				studioGitWrite(t, b.root, fmt.Sprintf("many/%03d.txt", i), "file "+strconv.Itoa(i))
			}
			// More than one command returns by default. Images do not take the place of texts.
			large := func(i int) string { return strings.Repeat(strconv.Itoa(i%10), 900<<10) }
			for i := range 12 {
				studioGitWrite(t, b.root, fmt.Sprintf("large/%02d.txt", i), large(i))
			}
			for i := range 20 {
				studioGitWrite(t, b.root, fmt.Sprintf("images/%02d.png", i), "\x00"+large(i))
				studioGitWrite(t, b.root, fmt.Sprintf("images/%02d.txt", i), "text")
			}
			for i := range codeStudioKeepNamed + 5 {
				studioGitWrite(t, b.root, fmt.Sprintf("secrets/.env.%d", i), "KEY=1")
			}

			began := b.used()
			many := b.discard("", "many")
			if used := b.used() - began; used > 4 {
				t.Errorf("the discard took %d commands", used)
			}
			if len(many.Kept) != codeStudioKeepFiles || many.NotKept.Count != 1 || !slices.Equal(many.NotKept.Paths, []string{"/workspace/many/200.txt"}) || b.read("/workspace/many/000.txt") != "gone" {
				t.Fatalf("201 files: %d kept, %+v", len(many.Kept), many.NotKept)
			}
			for _, file := range many.Kept {
				b.undo(http.StatusOK, file)
			}
			for i, file := range many.Kept {
				if want := "file " + strconv.Itoa(i); b.read(file.Path) != want {
					t.Fatalf("%s came back as %q, want %q", file.Path, b.read(file.Path), want)
				}
			}

			some := b.discard("", "large")
			if len(some.Kept) != codeStudioKeepBytes/(900<<10) || some.NotKept.Count != 12-len(some.Kept) || len(some.NotKept.Paths) != some.NotKept.Count {
				t.Fatalf("12 large files: %d kept, %+v", len(some.Kept), some.NotKept)
			}
			for i, file := range some.Kept {
				if b.content(file.ID) != large(i) {
					t.Fatalf("%s is not complete in the history", file.Path)
				}
			}
			if images := b.discard("", "images"); len(images.Kept) != 20 || images.NotKept.Count != 20 {
				t.Fatalf("texts between images: %d kept, %+v", len(images.Kept), images.NotKept)
			}
			secrets := b.discard("", "secrets")
			if len(secrets.Kept) != 0 || secrets.NotKept.Count != codeStudioKeepNamed+5 || len(secrets.NotKept.Paths) != codeStudioKeepNamed {
				t.Fatalf("secrets: %+v", secrets)
			}
		})
	}
}

func TestCodeStudioResolveKeepsContents(t *testing.T) {
	for name, overSSH := range map[string]bool{"container": false, "ssh": true} {
		t.Run(name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, overSSH)
			dir := filepath.Join(b.root, "app")
			git := studioGitStart(t, dir)
			names := []string{"ours.txt", "theirs.txt", "drop.txt", "mark.txt", "gone.txt"}
			commit := func(minute int, content string, names ...string) {
				t.Helper()
				for _, name := range names {
					studioGitWrite(t, dir, name, content)
				}
				git("add", "-A")
				studioGitCommit(t, dir, minute, content)
			}
			commit(0, "base\n", names...)
			git("switch", "-q", "-c", "side")
			commit(1, "side\n", names...)
			git("switch", "-q", "main")
			git("rm", "-q", "gone.txt")
			commit(2, "main\n", names[:4]...)
			if out, err := exec.Command("git", "-C", dir, "merge", "side").CombinedOutput(); err == nil {
				t.Fatalf("merge without a conflict: %s", out)
			}
			for _, name := range names[:4] {
				studioGitWrite(t, dir, name, "half merged\n")
			}
			resolve := func(name, action string) codeStudioKeepAnswer {
				t.Helper()
				return b.remove(http.MethodPost, "git/resolve?repo=app", map[string]string{"path": name, "action": action})
			}
			for name, want := range map[string]string{"ours.txt": "main\n", "theirs.txt": "side\n", "drop.txt": "gone"} {
				path := "/workspace/app/" + name
				action := map[string]string{"ours.txt": "ours", "theirs.txt": "theirs", "drop.txt": "delete"}[name]
				answer := resolve(name, action)
				before := map[string]string{path: "half merged\n"}
				if b.read(path) != want {
					t.Errorf("%s: file is %q, want %q", action, b.read(path), want)
				}
				b.expect(answer, before)
				b.undoAll(answer, before)
			}
			b.expect(resolve("mark.txt", "mark"), map[string]string{})
			// The file already is what their side has, so nothing goes.
			b.expect(resolve("gone.txt", "theirs"), map[string]string{})
			if left := git("ls-files", "-u"); left != "" {
				t.Errorf("still in conflict: %s", left)
			}
		})
	}
}

func TestCodeStudioDeleteKeepsContents(t *testing.T) {
	for name, overSSH := range map[string]bool{"container": false, "ssh": true} {
		t.Run(name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, overSSH)
			outside := filepath.Dir(b.root)
			studioGitWrite(t, outside, "other/private.txt", "not in the workspace")
			before := map[string]string{"/workspace/proj/main.go": "package main\n", "/workspace/proj/src/deep/it's.txt": "deep\n"}
			for path, content := range before {
				studioGitWrite(t, b.root, strings.TrimPrefix(path, "/workspace/"), content)
			}
			studioGitWrite(t, b.root, "proj/.env", "KEY=1")
			studioGitWrite(t, b.root, "proj/data.bin", "\x00")
			studioGitWrite(t, b.root, "single.txt", "alone\n")
			studioGitStart(t, filepath.Join(b.root, "proj"))
			if err := errors.Join(os.Symlink(filepath.Join(outside, "other"), filepath.Join(b.root, "proj", "out")), os.Symlink(filepath.Join(outside, "other"), filepath.Join(b.root, "out")),
				os.Mkdir(filepath.Join(b.root, "empty"), 0o700)); err != nil {
				t.Fatal(err)
			}
			remove := func(path string) codeStudioKeepAnswer {
				t.Helper()
				return b.remove(http.MethodDelete, "file?path="+path, nil)
			}
			deleted := func() (paths []string) {
				t.Helper()
				b.settle()
				db, err := dbutil.Open(filepath.Join(codeStudioHistoryDir(b.server.Cfg.Directories.DataDir), "history.db"))
				if err != nil {
					t.Fatal(err)
				}
				defer db.Close()
				rows, err := db.Query(`SELECT DISTINCT path FROM versions WHERE deleted = 1 ORDER BY path`)
				if err != nil {
					t.Fatal(err)
				}
				defer rows.Close()
				for rows.Next() {
					var path string
					if err := rows.Scan(&path); err != nil {
						t.Fatal(err)
					}
					paths = append(paths, path)
				}
				return paths
			}

			answer := remove("/workspace/proj")
			b.expect(answer, before, "/workspace/proj/.env", "/workspace/proj/.git", "/workspace/proj/data.bin", "/workspace/proj/out")
			if _, err := os.Stat(filepath.Join(b.root, "proj")); !os.IsNotExist(err) {
				t.Fatalf("the folder is still there: %v", err)
			}
			if got := deleted(); !slices.Equal(got, []string{"/workspace/proj/main.go", "/workspace/proj/src/deep/it's.txt"}) {
				t.Fatalf("noted as deleted: %q", got)
			}
			b.undoAll(answer, before)
			if got := deleted(); len(got) != 0 {
				t.Fatalf("still noted as deleted: %q", got)
			}

			single := map[string]string{"/workspace/single.txt": "alone\n"}
			answer = remove("/workspace/single.txt")
			b.expect(answer, single)
			b.undoAll(answer, single)
			b.expect(remove("/workspace/empty"), map[string]string{})

			// Neither the delete nor what it keeps leaves the workspace through a link. The
			// SFTP server of this test does not resolve links as OpenSSH does, so only the
			// command is asked there.
			if !overSSH {
				if rec := b.send(b.one, http.MethodDelete, "file?path=/workspace/out/private.txt", nil); rec.Code < 400 {
					t.Fatalf("delete through a link = %d %s", rec.Code, rec.Body)
				}
				b.history("/workspace/out/private.txt")
			}
			request := httptest.NewRequest(http.MethodGet, "/api/code-studio/file", nil)
			request.Header.Set(codeStudioWorkspaceHeader, b.one)
			backend, err := b.handlers.backendFor(request)
			if err != nil {
				t.Fatal(err)
			}
			if names, err := codeStudioFilesBelow(t.Context(), backend, "out/private.txt"); err == nil || len(names) != 0 {
				t.Fatalf("listed through a link: %q", names)
			}
			b.expect(remove("/workspace/out"), map[string]string{}, "/workspace/out")
			if data, err := os.ReadFile(filepath.Join(outside, "other", "private.txt")); err != nil || string(data) != "not in the workspace" {
				t.Fatalf("outside: %q %v", data, err)
			}

			// Without the history everything goes as ordered, and the answer says so.
			svc, _, err := b.server.getDesktopService(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			if err := svc.SetSetting(t.Context(), "code_studio.local_history", "false", "test"); err != nil {
				t.Fatal(err)
			}
			b.expect(remove("/workspace/proj"), map[string]string{}, "/workspace/proj/main.go", "/workspace/proj/src/deep/it's.txt")
		})
	}
}

func TestPlanCodeStudioGitDiscard(t *testing.T) {
	const modes, hashes = " 100644 100644 100644 ", "aaaa bbbb "
	status := []string{"1 .M N..." + modes + hashes + "ws/main.go", "1 .D N... 100644 100644 000000 " + hashes + "ws/gone.go", "1 .M S.M. 160000 160000 160000 " + hashes + "ws/module",
		"1 M. N..." + modes + hashes + "ws/staged.go", "2 .R N..." + modes + hashes + "R100 ws/moved here.go", "? ws/staged.go", "u UU N... 100644 100644 100644 100644 a b c ws/conflict.go",
		"? ws/new.txt", "? ws/build/", "? ws/src/fresh/", "prefix=ws/", ""}
	others := []string{"build/a.o", "build/sub/b.o", "build/nested/", "new.txt", "src/fresh/left.txt", ""}
	output := strings.Join(slices.Concat(status, others, []string{"h src/kept.go", "", ""}), "\x00")
	rels := []string{"main.go", "gone.go", "module", "staged.go", "moved here.go", "conflict.go", "new.txt", "build", "src"}
	steps, lost, complete := planCodeStudioGitDiscard(output, rels)
	if want := [][]string{{"clean", "-f", "-q", "--", "new.txt"}, {"clean", "-f", "-q", "-d", "--", "build"},
		{"restore", "--worktree", "--", "main.go", "gone.go", "module", "staged.go", "moved here.go", "conflict.go", "src"}}; !reflect.DeepEqual(steps, want) {
		t.Errorf("steps %q, want %q", steps, want)
	}
	if want := []string{"main.go", "moved here.go", "conflict.go", "src/kept.go", "new.txt", "build/a.o", "build/sub/b.o"}; !complete || !slices.Equal(lost, want) {
		t.Errorf("lost %q (complete %v), want %q", lost, complete, want)
	}
	// A list that Git could not make, or that was cut, does not pass for an empty one.
	for _, output := range []string{"? build/\x00prefix=\x00\x00/\x00\x00\x00", "? build/\x00prefix=\x00\x00build/a"} {
		if _, lost, complete := planCodeStudioGitDiscard(output, []string{"build"}); complete || !slices.Equal(lost, []string{"build"}) {
			t.Errorf("%q: lost %q, complete %v", output, lost, complete)
		}
	}
}

func TestUnpackCodeStudioFiles(t *testing.T) {
	archive := func(entries ...tar.Header) string {
		var out bytes.Buffer
		w := tar.NewWriter(&out)
		for _, entry := range entries {
			if err := w.WriteHeader(&entry); err != nil {
				t.Fatal(err)
			}
			_, _ = w.Write(bytes.Repeat([]byte("x"), int(entry.Size)))
		}
		if err := w.Close(); err != nil {
			t.Fatal(err)
		}
		return out.String() + strings.Repeat("\x00", 4096)
	}
	first := archive(tar.Header{Name: "./a", Size: 3}, tar.Header{Name: "./b", Typeflag: tar.TypeLink, Linkname: "./a"}, tar.Header{Name: "./c", Typeflag: tar.TypeSymlink, Linkname: "a"})
	second := archive(tar.Header{Name: "./dir/d", Size: 600}, tar.Header{Name: "./e", Size: 5000})
	want := map[string]int{"a": 3, "b": 3, "dir/d": 600}
	for cut, more := range map[int]int{0: 5000, 4096 + 1024 + 200: -1} { // the second one ends within the last file
		if more >= 0 {
			want["e"] = more
		} else {
			delete(want, "e")
		}
		got := map[string]int{}
		for name, content := range unpackCodeStudioFiles(first + second[:len(second)-cut]) {
			got[name] = len(content)
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("cut by %d: %v, want %v", cut, got, want)
		}
	}
}
