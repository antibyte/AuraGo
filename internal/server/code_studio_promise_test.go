package server

import (
	"context"
	"maps"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/codehistory"
)

// "Kept" is a promise: whatever is saved, deleted or cleaned up afterwards, the content can
// be read back until the time of the history is over.

func (b *codeStudioHistoryBench) deletes(path string) codeStudioKeepAnswer {
	b.t.Helper()
	return b.remove(http.MethodDelete, "file?path="+url.QueryEscape(path), nil)
}

// readBack asks for a version that was promised.
func (b *codeStudioHistoryBench) readBack(id, want string) {
	b.t.Helper()
	b.settle()
	if got := b.send(b.one, http.MethodGet, "history/"+id, nil); got.Code != http.StatusOK || !strings.Contains(got.Body.String(), `"content":"`+want+`"`) {
		b.t.Fatalf("the promised version of %q is %d %s", want, got.Code, got.Body)
	}
}

// clean runs the hourly clean-up.
func (b *codeStudioHistoryBench) clean() {
	b.t.Helper()
	job, err := b.server.queueCodeStudioHistory(b.one, false, func(ctx context.Context, store *codehistory.Store) error { return store.Prune(ctx) })
	if err != nil {
		b.t.Fatal(err)
	}
	if <-job.done; job.err != nil {
		b.t.Fatal(job.err)
	}
}

func onlyKept(t *testing.T, answer codeStudioKeepAnswer, path string) codeStudioKeptFile {
	t.Helper()
	if len(answer.Kept) != 1 || answer.Kept[0].Path != path || answer.NotKept.Count != 0 {
		t.Fatalf("kept %+v, not kept %+v, want only %s", answer.Kept, answer.NotKept, path)
	}
	return answer.Kept[0]
}

// notKept checks that nothing is promised about one path, and why.
func notKept(t *testing.T, answer codeStudioKeepAnswer, path, reason string) {
	t.Helper()
	if len(answer.Kept) != 0 || answer.NotKept.Count != 1 || !slices.Equal(answer.NotKept.Paths, []string{path}) || answer.NotKept.Reasons[path] != reason {
		t.Fatalf("kept %+v, not kept %+v, want %s for %s", answer.Kept, answer.NotKept, reason, path)
	}
}

// Two windows: one has saved, the other gets a conflict, overwrites and saves again, all
// within the minute in which saves become one version.
func TestCodeStudioConflictPromiseStays(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	const path, disk = "/workspace/two.txt", "/home/dev/one/two.txt"
	seen := b.save(path, "both have seen this").Sha
	b.saveExpecting(http.StatusOK, path, "work of the first window", seen)
	var conflict codeStudioHistoryAnswer
	for range 3 { // the page may ask again and again; the list does not grow with it
		if conflict = b.saveExpecting(http.StatusConflict, path, "work of the second", seen); conflict.Kept != true || conflict.Reason != "" {
			t.Fatalf("conflict = %+v", conflict)
		}
	}
	promised := b.history(path, "baseline", "save").Versions[0]
	overwritten := b.saveExpecting(http.StatusOK, path, "work of the second", conflict.CurrentSHA)
	b.saveExpecting(http.StatusOK, path, "more work of the second", overwritten.Sha)
	b.history(path, "save", "baseline", "save")
	b.readBack(promised.ID, "work of the first window")

	for content, reason := range map[string]string{"\x00": "binary", "-----BEGIN " + "PRIVATE KEY-----": "secret"} {
		b.putOnDisk(disk, content)
		if got := b.saveExpecting(http.StatusConflict, path, "x", seen); got.Kept != false || got.Reason != reason {
			t.Errorf("conflict with %q = %+v", content, got)
		}
	}
}

// Save, delete, save something else under the same name: the undo of the delete still works.
func TestCodeStudioDeletePromiseStays(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	const path = "/workspace/notes.txt"
	b.save(path, "work of an hour")
	kept := onlyKept(t, b.deletes(path), path)
	b.save(path, "a new file")
	b.save(path, "a new file, saved again")
	b.readBack(kept.ID, "work of an hour")
	second := onlyKept(t, b.deletes(path), path)
	b.call(http.StatusOK, b.one, http.MethodPost, "history/restore", map[string]string{"id": kept.ID, "expected_sha": ""})
	if got := b.onDisk("/home/dev/one/notes.txt"); got != "work of an hour" {
		t.Fatalf("after the undo the file is %q", got)
	}
	b.readBack(second.ID, "a new file, saved again")
}

// The time of a promise begins with the change that removes the content, however old the
// last save of it is.
func TestCodeStudioPromiseOfAnOldFile(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	const deleted, replaced = "/workspace/deleted.txt", "/workspace/replaced.txt"
	b.save(deleted, "a month old")
	b.save(replaced, "a month old, too")
	b.settle()
	month := int64(31 * 24 * time.Hour / time.Millisecond)
	if _, err := b.database().Exec(`UPDATE versions SET created_at = created_at - ?, merge_from = merge_from - ?`, month, month); err != nil {
		t.Fatal(err)
	}
	kept := onlyKept(t, b.deletes(deleted), deleted)
	b.save(replaced, "today")
	b.clean()
	b.readBack(kept.ID, "a month old")
	b.readBack(b.history(replaced, "save", "save").Versions[1].ID, "a month old, too")
	b.call(http.StatusOK, b.one, http.MethodPost, "history/restore", map[string]string{"id": kept.ID, "expected_sha": kept.SHA})
	if got := b.onDisk("/home/dev/one/deleted.txt"); got != "a month old" {
		t.Fatalf("after the undo the file is %q", got)
	}
}

// What a link leads to is another file. It stays, and is neither read nor promised.
func TestCodeStudioLinksAreNotKept(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	files := b.countFiles()
	for _, target := range []string{"notes.txt", ".env", "nothing"} {
		if target != "nothing" {
			b.putOnDisk("/home/dev/one/"+target, "KEY=1")
		}
		if err := b.disk.Symlink("/home/dev/one/"+target, "/home/dev/one/link.txt"); err != nil {
			t.Fatal(err)
		}
		const path = "/workspace/link.txt"
		if got := b.saveExpecting(http.StatusBadRequest, path, "x", ""); !strings.Contains(got.Error, "regular file") {
			t.Errorf("a new file in place of a link to %s = %+v", target, got)
		}
		if got := b.saveExpecting(http.StatusBadRequest, path, "x", codehistory.SHA256([]byte("KEY=1"))); !strings.Contains(got.Error, "regular file") {
			t.Errorf("saving over a link to %s = %+v", target, got)
		}
		b.call(http.StatusBadRequest, b.one, http.MethodPut, "file", map[string]any{"path": path, "content": "x"})
		notKept(t, b.deletes(path), path, "link")
		b.history(path)
		if target != "nothing" && b.onDisk("/home/dev/one/"+target) != "KEY=1" {
			t.Errorf("%s has changed", target)
		}
	}
	if files.opened.Load() != 0 {
		t.Errorf("%d files were read", files.opened.Load())
	}
}

// Every reason that a delete can give for a single file.
func TestCodeStudioDeleteSaysWhyNothingIsKept(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	for name, file := range map[string][2]string{
		".env":      {"KEY=1", "secret"},
		"key.txt":   {"-----BEGIN " + "PRIVATE KEY-----\n", "secret"},
		"data.bin":  {"\x00\x01", "binary"},
		"large.txt": {strings.Repeat("x", int(codehistory.DefaultLimits().VersionBytes)+1), "large"},
	} {
		b.putOnDisk("/home/dev/one/"+name, file[0])
		notKept(t, b.deletes("/workspace/"+name), "/workspace/"+name, file[1])
	}
	svc, _, err := b.server.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.SetSetting(t.Context(), "code_studio.local_history", "false", "test"); err != nil {
		t.Fatal(err)
	}
	b.putOnDisk("/home/dev/one/plain.txt", "text")
	notKept(t, b.deletes("/workspace/plain.txt"), "/workspace/plain.txt", "off")
}

// A linked folder does not hide that a file in it holds secrets.
func TestCodeStudioSecretsBehindALinkedFolder(t *testing.T) {
	b := newCodeStudioKeepBench(t, true)
	for _, name := range []string{"hosts", "one/two", "saved"} {
		studioGitWrite(t, b.root, ".ssh/"+name, "secret")
	}
	if err := os.Symlink(".ssh", filepath.Join(b.root, "conf")); err != nil {
		t.Fatal(err)
	}
	notKept(t, b.deletes("/workspace/conf/hosts"), "/workspace/conf/hosts", "secret")
	notKept(t, b.deletes("/workspace/conf/one"), "/workspace/conf/one/two", "secret")
	if got := b.saveExpecting(http.StatusConflict, "/workspace/conf/saved", "new", codehistory.SHA256(nil)); got.Kept != false || got.Reason != "secret" {
		t.Errorf("conflict = %+v", got)
	}
	b.save("/workspace/conf/saved", "new")
	if got := b.history("/workspace/conf/saved"); got.Skipped != "secret" {
		t.Errorf("history = %+v", got)
	}
}

// Discarding and resolving promise the same as deleting.
func TestCodeStudioGitPromisesStay(t *testing.T) {
	for name, overSSH := range map[string]bool{"container": false, "ssh": true} {
		t.Run(name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, overSSH)
			git := studioGitStart(t, b.root)
			const path = "/workspace/a.txt"
			commit := func(minute int, content string) {
				t.Helper()
				studioGitWrite(t, b.root, "a.txt", content)
				git("add", "-A")
				studioGitCommit(t, b.root, minute, content)
			}
			commit(0, "base")
			git("switch", "-q", "-c", "side")
			commit(1, "side")
			git("switch", "-q", "main")
			commit(2, "main")

			b.save(path, "discarded")
			discarded := onlyKept(t, b.discard("", "a.txt"), path)
			b.save(path, "something else")
			b.save(path, "something else, again")
			b.readBack(discarded.ID, "discarded")
			b.discard("", "a.txt")

			if out, err := exec.Command("git", "-C", b.root, "merge", "side").CombinedOutput(); err == nil {
				t.Fatalf("merge without a conflict: %s", out)
			}
			b.save(path, "half merged")
			resolved := onlyKept(t, b.remove(http.MethodPost, "git/resolve", map[string]string{"path": "a.txt", "action": "theirs"}), path)
			b.save(path, "after the merge")
			b.save(path, "after the merge, again")
			b.readBack(resolved.ID, "half merged")
			b.clean()
			b.readBack(discarded.ID, "discarded")
		})
	}
}

// A discard names the reason for every file, however it finds them out.
func TestCodeStudioDiscardSaysWhyNothingIsKept(t *testing.T) {
	for name, overSSH := range map[string]bool{"container": false, "ssh": true} {
		t.Run(name, func(t *testing.T) {
			b := newCodeStudioKeepBench(t, overSSH)
			studioGitStart(t, b.root)
			for name, content := range map[string]string{"new/.env": "KEY=1", "new/data.bin": "\x00", "new/key.txt": "-----BEGIN " + "PRIVATE KEY-----\n",
				"new/large.txt": strings.Repeat("x", int(codehistory.DefaultLimits().VersionBytes)+1), "new/it's fine.txt": "text", "other.txt": "text"} {
				studioGitWrite(t, b.root, name, content)
			}
			if err := os.Symlink("../other.txt", filepath.Join(b.root, "new", "link\n.txt")); err != nil {
				t.Fatal(err)
			}
			answer := b.discard("", "new")
			want := map[string]string{"/workspace/new/.env": "secret", "/workspace/new/data.bin": "binary", "/workspace/new/key.txt": "secret",
				"/workspace/new/large.txt": "large", "/workspace/new/link\n.txt": "link"}
			b.expect(answer, map[string]string{"/workspace/new/it's fine.txt": "text"}, slices.Collect(maps.Keys(want))...)
			for path, reason := range want {
				if answer.NotKept.Reasons[path] != reason {
					t.Errorf("%q: %q, want %q", path, answer.NotKept.Reasons[path], reason)
				}
			}
			studioGitStart(t, filepath.Join(b.root, "project"))
			notKept(t, b.deletes("/workspace/project"), "/workspace/project/.git", "repository")
		})
	}
}
