package server

import (
	"errors"
	"net/http"
	"os"
	pathpkg "path"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"

	"aurago/internal/codehistory"

	"github.com/pkg/sftp"
)

func (b *codeStudioHistoryBench) move(want int, from, to string, replace bool) map[string]any {
	b.t.Helper()
	var answer map[string]any
	b.ask(want, b.one, http.MethodPatch, "file", map[string]any{"old_path": from, "new_path": to, "replace": replace}, &answer)
	return answer
}

func (b *codeStudioHistoryBench) replace(from, to string) codeStudioKeepAnswer {
	b.t.Helper()
	return b.remove(http.MethodPatch, "file", map[string]any{"old_path": from, "new_path": to, "replace": true})
}

func studioContent(t *testing.T, path string) string {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(content)
}

func occupied(t *testing.T, answer map[string]any, thing string) {
	t.Helper()
	if answer["code"] != "file_exists" || answer["type"] != thing || answer["error"] == "" {
		t.Fatalf("answer = %v, want file_exists with type %s", answer, thing)
	}
}

// Whatever has the new name stays until the user wants to replace it. Then the answer says
// what became of its content.
func TestCodeStudioMoveOntoSomething(t *testing.T) {
	for name, overSSH := range map[string]bool{"container": false, "ssh": true} {
		t.Run(name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, overSSH)
			at := func(name string) string { return filepath.Join(b.root, name) }
			write := func(name, content string) {
				t.Helper()
				if err := os.WriteFile(at(name), []byte(content), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			write("elsewhere.txt", "it stays")
			for _, test := range []struct{ target, content, thing, reason string }{
				{target: "text.txt", content: "text", thing: "file"},
				{target: "empty.txt", thing: "file"},
				{target: "data.bin", content: "\x00\x01\x02", thing: "file", reason: codeStudioLossBinary},
				{target: ".env", content: "KEY=1", thing: "file", reason: codeStudioLossSecret},
				{target: "large.txt", content: strings.Repeat("x", int(codehistory.DefaultLimits().VersionBytes)+1), thing: "file", reason: codeStudioLossLarge},
				{target: "link.txt", thing: "link", reason: codeStudioLossLink},
			} {
				path := "/workspace/" + test.target
				write("new.txt", "new")
				if test.thing == "link" {
					if err := os.Symlink("elsewhere.txt", at(test.target)); err != nil {
						t.Fatal(err)
					}
					test.content = "it stays"
				} else {
					write(test.target, test.content)
				}
				occupied(t, b.move(http.StatusConflict, "/workspace/new.txt", path, false), test.thing)
				if studioContent(t, at("new.txt")) != "new" || studioContent(t, at(test.target)) != test.content {
					t.Fatalf("%s: a refused move has changed something", test.target)
				}
				b.history(path)
				answer := b.replace("/workspace/new.txt", path)
				if test.reason != "" {
					notKept(t, answer, path, test.reason)
				} else if file := onlyKept(t, answer, path); file.SHA != codehistory.SHA256([]byte("new")) {
					t.Fatalf("%s: the answer names %q as the content now", test.target, file.SHA)
				} else {
					b.clean()
					b.readBack(file.ID, test.content)
				}
				if studioContent(t, at(test.target)) != "new" || studioContent(t, at("elsewhere.txt")) != "it stays" {
					t.Fatalf("%s: not replaced, or the target of a link was", test.target)
				}
				if _, err := os.Lstat(at("new.txt")); !os.IsNotExist(err) {
					t.Fatalf("%s: the old name is still there", test.target)
				}
			}

			// A folder never goes, not even an empty one, and it takes no place of a file.
			write("new.txt", "new")
			for _, folder := range []string{"folder", "other"} {
				if err := os.Mkdir(at(folder), 0o700); err != nil {
					t.Fatal(err)
				}
			}
			for _, replace := range []bool{false, true} {
				occupied(t, b.move(http.StatusConflict, "/workspace/new.txt", "/workspace/folder", replace), "folder")
				occupied(t, b.move(http.StatusConflict, "/workspace/other", "/workspace/folder", replace), "folder")
				occupied(t, b.move(http.StatusConflict, "/workspace/folder", "/workspace/new.txt", replace), "file")
			}

			// Nothing to replace: a move says so in the same shape.
			answer := b.replace("/workspace/new.txt", "/workspace/deep/er/name.txt")
			if len(answer.Kept) != 0 || answer.NotKept.Count != 0 || studioContent(t, at("deep/er/name.txt")) != "new" {
				t.Fatalf("answer = %+v", answer)
			}
			b.move(http.StatusOK, "/workspace/deep/er/name.txt", "/workspace/deep/er/name.txt", false)
			b.move(http.StatusBadRequest, "/workspace/deep", "/workspace/deep/er/deep", false)
			b.move(http.StatusBadRequest, "/workspace/missing.txt", "/workspace/fresh/missing.txt", false)
			b.move(http.StatusBadRequest, "/workspace/missing.txt", "/workspace/missing.txt", false)
			if _, err := os.Lstat(at("fresh")); !os.IsNotExist(err) || studioContent(t, at("deep/er/name.txt")) != "new" {
				t.Fatalf("a failed move leaves a folder behind (%v), or has moved something", err)
			}
		})
	}
}

// faultySFTP lets a test step in where a host renames.
type faultySFTP struct {
	sftp.FileCmder
	posix  error // of the extension posix-rename; nil to have it
	before func(from, to string) error
}

func (f faultySFTP) Filecmd(r *sftp.Request) error {
	if r.Method == "Rename" && f.before != nil {
		if err := f.before(r.Filepath, r.Target); err != nil {
			return err
		}
	}
	return f.FileCmder.Filecmd(r)
}

func (f faultySFTP) PosixRename(r *sftp.Request) error {
	if f.posix != nil {
		return f.posix
	}
	return f.FileCmder.(sftp.PosixRenameFileCmder).PosixRename(r)
}

func (b *codeStudioHistoryBench) renames(posix error, before func(from, to string) error) {
	b.fixture.files = func(fs sftp.Handlers) sftp.Handlers {
		fs.FileCmd = faultySFTP{fs.FileCmd, posix, before}
		return fs
	}
}

// A file that gets the name between the look and the move is not lost.
func TestCodeStudioMoveIsOneStepOverSSH(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	b.renames(nil, func(_, to string) error {
		if b.onDisk(to) == "missing" {
			b.putOnDisk(to, "somebody else")
		}
		return nil
	})
	b.putOnDisk("/home/dev/one/a.txt", "a")
	occupied(t, b.move(http.StatusConflict, "/workspace/a.txt", "/workspace/b.txt", false), "file")
	if b.onDisk("/home/dev/one/a.txt") != "a" || b.onDisk("/home/dev/one/b.txt") != "somebody else" {
		t.Fatalf("a = %q, b = %q", b.onDisk("/home/dev/one/a.txt"), b.onDisk("/home/dev/one/b.txt"))
	}
}

// Without posix-rename no moment comes in which the old content is gone and the new one is
// not there yet, and a failure leaves the old file where it was.
func TestCodeStudioReplacesWithoutPosixRename(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	const old, name = "/home/dev/one/old.txt", "/home/dev/one/name.txt"
	fail, stuck := false, false
	b.renames(sftp.ErrSSHFxOpUnsupported, func(from, to string) error {
		if to == name && (stuck || fail && !strings.Contains(from, ".aurago-old-")) {
			return errors.New("the disk has a problem")
		}
		return nil
	})
	left := func(want ...string) {
		t.Helper()
		entries, err := b.disk.ReadDir(pathpkg.Dir(name))
		if err != nil || len(entries) != len(want) {
			t.Fatalf("%d files, %v, want %q", len(entries), err, want)
		}
		for _, file := range want {
			if b.onDisk(pathpkg.Dir(name)+"/"+file) == "missing" {
				t.Fatalf("%s is missing", file)
			}
		}
	}
	b.putOnDisk(name, "before")
	seen := b.save("/workspace/name.txt", "saved")
	left("name.txt")
	b.putOnDisk(old, "moved")
	fail = true
	if answer := b.send(b.one, http.MethodPut, "file", map[string]any{"path": "/workspace/name.txt", "content": "lost?", "expected_sha": seen.Sha}); answer.Code < 400 {
		t.Fatalf("save = %d %s", answer.Code, answer.Body)
	}
	if answer := b.send(b.one, http.MethodPatch, "file", map[string]any{"old_path": "/workspace/old.txt", "new_path": "/workspace/name.txt", "replace": true}); answer.Code < 400 {
		t.Fatalf("move = %d %s", answer.Code, answer.Body)
	}
	if b.onDisk(name) != "saved" || b.onDisk(old) != "moved" {
		t.Fatalf("after two failures: %q, %q", b.onDisk(name), b.onDisk(old))
	}
	left("name.txt", "old.txt")
	fail = false
	onlyKept(t, b.replace("/workspace/old.txt", "/workspace/name.txt"), "/workspace/name.txt")
	if left("name.txt"); b.onDisk(name) != "moved" {
		t.Fatalf("name.txt = %q", b.onDisk(name))
	}
	// The old file cannot get its name back either: the answer says where it is.
	stuck = true
	answer := b.send(b.one, http.MethodPut, "file", map[string]any{"path": "/workspace/name.txt", "content": "new"})
	aside := regexp.MustCompile(`name\.txt\.aurago-old-[a-z0-9]+`).FindString(answer.Body.String())
	if answer.Code != http.StatusBadGateway || !strings.Contains(answer.Body.String(), "replace_incomplete") || !strings.Contains(answer.Body.String(), `"reason":"`+aside+`"`) || b.onDisk(pathpkg.Dir(name)+"/"+aside) != "moved" {
		t.Fatalf("save = %d %s, %q has %q", answer.Code, answer.Body, aside, b.onDisk(pathpkg.Dir(name)+"/"+aside))
	}
}

// foldingSFTP finds a file under every spelling of its name, as hosts with macOS or Windows do.
type foldingSFTP struct {
	sftp.LstatFileLister
	names func() []string
}

func (f foldingSFTP) Lstat(r *sftp.Request) (sftp.ListerAt, error) {
	for _, name := range f.names() {
		if strings.EqualFold(name, pathpkg.Base(r.Filepath)) {
			r = r.WithContext(r.Context())
			r.Filepath = pathpkg.Join(pathpkg.Dir(r.Filepath), name)
		}
	}
	return f.LstatFileLister.Lstat(r)
}

// Another spelling of its own name is free for a file.
func TestCodeStudioMoveChangesTheCase(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	b.putOnDisk("/home/dev/one/readme.md", "text")
	b.fixture.files = func(fs sftp.Handlers) sftp.Handlers {
		fs.FileList = foldingSFTP{fs.FileList.(sftp.LstatFileLister), func() []string {
			entries, _ := b.disk.ReadDir("/home/dev/one")
			var names []string
			for _, entry := range entries {
				names = append(names, entry.Name())
			}
			return names
		}}
		return fs
	}
	b.move(http.StatusOK, "/workspace/readme.md", "/workspace/README.md", false)
	if b.onDisk("/home/dev/one/README.md") != "text" || b.onDisk("/home/dev/one/readme.md") != "missing" {
		t.Fatal("the file has not got its new name")
	}

	// The undo of a turn renames as well. Two files that differ in their case only are two files.
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	disk := codeStudioRootDisk{root}
	for _, name := range []string{"readme.md", "Other.md"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(name), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := disk.Rename("readme.md", "README.md"); err != nil {
		t.Fatal(err)
	}
	if err := disk.Rename("README.md", "Other.md"); !errors.Is(err, errCodeStudioExists) || studioContent(t, filepath.Join(dir, "Other.md")) != "Other.md" {
		t.Fatalf("rename onto another file: %v", err)
	}
	if runtime.GOOS != "linux" {
		return
	}
	if err := os.WriteFile(filepath.Join(dir, "readme.md"), []byte("second"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := disk.Rename("readme.md", "README.md"); !errors.Is(err, errCodeStudioExists) || studioContent(t, filepath.Join(dir, "README.md")) != "readme.md" {
		t.Fatalf("rename onto a file with another case: %v", err)
	}
}
