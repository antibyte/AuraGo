package server

import (
	"context"
	"errors"
	"net/http"
	"os"
	"reflect"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"
)

const studioLarge = 2<<20 + 1 // more than a checkpoint keeps of one file

// Whatever the agent does to files, undoing brings the workspace back byte by byte: the
// whole folder is hashed before the turn and after the undo.
func TestCodeStudioUndoIsExact(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	const agent = desktop.SourceAgent
	put := func(rel, content string) func() { return func() { b.put(rel, content, 0o644) } }
	large := func(letter string) string { return strings.Repeat(letter, studioLarge) }
	for _, test := range []struct {
		name  string
		setup []func()
		turn  func(ctx context.Context) []error
		did   []string
		posix bool     // needs links or permission bits
		lost  []string // what the undo takes away and the local history does not take
	}{
		{name: "created in new folders", turn: func(ctx context.Context) []error {
			return []error{svc.WriteFile(ctx, "p/src/deep/new.go", "package deep\n", agent)}
		}, did: []string{"created p/src/deep/new.go", "created p/src/", "created p/src/deep/"}},
		{name: "changed bytes and line ends", setup: []func(){put("p/a.txt", "one\r\ntwo\x00\xff\r\n"), put("p/empty", "")},
			turn: func(ctx context.Context) []error {
				return []error{svc.WriteFile(ctx, "p/a.txt", "one\ntwo\n", agent), svc.WriteFile(ctx, "p/empty", "full", agent)}
			}, did: []string{"modified p/a.txt", "modified p/empty"}},
		{name: "permission bits", posix: true, setup: []func(){func() { b.put("p/run.sh", "#!/bin/sh\n", 0o755) }, func() { b.put("p/gone.sh", "#!/bin/sh\nexit 1\n", 0o750) }},
			turn: func(ctx context.Context) []error {
				return []error{svc.WriteFile(ctx, "p/run.sh", "#!/bin/sh\nexit 0\n", agent), svc.DeletePath(ctx, "p/gone.sh", agent)}
			}, did: []string{"modified p/run.sh", "deleted p/gone.sh"}},
		{name: "deleted", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.DeletePath(ctx, "p/a.txt", agent)}
		}, did: []string{"deleted p/a.txt"}},
		{name: "created and deleted again", turn: func(ctx context.Context) []error {
			return []error{svc.WriteFile(ctx, "p/tmp.txt", "x", agent), svc.DeletePath(ctx, "p/tmp.txt", agent)}
		}},
		{name: "deleted and written again", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.DeletePath(ctx, "p/a.txt", agent), svc.WriteFile(ctx, "p/a.txt", "b", agent)}
		}, did: []string{"modified p/a.txt"}},
		{name: "moved", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.CreateDirectory(ctx, "p/sub", agent), svc.MovePath(ctx, "p/a.txt", "p/sub/b.txt", agent)}
		}, did: []string{"moved p/a.txt > p/sub/b.txt", "created p/sub/"}},
		{name: "moved twice", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.txt", "p/b.txt", agent), svc.MovePath(ctx, "p/b.txt", "p/c.txt", agent)}
		}, did: []string{"moved p/a.txt > p/c.txt"}},
		{name: "moved and back", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.txt", "p/b.txt", agent), svc.MovePath(ctx, "p/b.txt", "p/a.txt", agent)}
		}},
		{name: "moved and edited", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.txt", "p/b.txt", agent), svc.WriteFile(ctx, "p/b.txt", "b", agent)}
		}, did: []string{"moved p/a.txt > p/b.txt"}},
		{name: "edited and moved", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.WriteFile(ctx, "p/a.txt", "b", agent), svc.MovePath(ctx, "p/a.txt", "p/b.txt", agent)}
		}, did: []string{"moved p/a.txt > p/b.txt"}},
		{name: "moved with a new file at the old place", setup: []func(){put("p/a.txt", "a")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.txt", "p/b.txt", agent), svc.WriteFile(ctx, "p/a.txt", "new", agent)}
		}, did: []string{"modified p/a.txt", "moved p/a.txt > p/b.txt"}},
		{name: "two files swapped", setup: []func(){put("p/a.txt", "a"), put("p/b.txt", "b")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.txt", "p/t.txt", agent), svc.MovePath(ctx, "p/b.txt", "p/a.txt", agent), svc.MovePath(ctx, "p/t.txt", "p/b.txt", agent)}
		}, did: []string{"modified p/a.txt", "modified p/b.txt"}},
		{name: "a created file moved", turn: func(ctx context.Context) []error {
			return []error{svc.WriteFile(ctx, "p/a.txt", "a", agent), svc.MovePath(ctx, "p/a.txt", "p/b.txt", agent)}
		}, did: []string{"created p/b.txt"}},
		{name: "moved over the place of a moved file", setup: []func(){put("p/a.txt", "a"), put("p/b.txt", "b")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.txt", "p/x.txt", agent), svc.MovePath(ctx, "p/b.txt", "p/a.txt", agent), svc.MovePath(ctx, "p/a.txt", "p/y.txt", agent)}
		}, did: []string{"moved p/a.txt > p/x.txt", "moved p/b.txt > p/y.txt"}},
		{name: "copied folder", setup: []func(){put("p/a/x.txt", "x"), put("p/a/y/z.txt", "z")}, turn: func(ctx context.Context) []error {
			return []error{svc.CopyPath(ctx, "p/a", "p/b", agent)}
		}, did: []string{"created p/b/x.txt", "created p/b/y/z.txt", "created p/b/", "created p/b/y/"}},
		{name: "folder deleted", setup: []func(){put("p/a/x.txt", "x"), put("p/a/y/z.txt", "z"), func() { _ = os.MkdirAll(b.path("p/a/hollow/in"), 0o755) }},
			turn: func(ctx context.Context) []error { return []error{svc.DeletePath(ctx, "p/a", agent)} },
			did:  []string{"deleted p/a/x.txt", "deleted p/a/y/z.txt", "deleted p/a/", "deleted p/a/y/", "deleted p/a/hollow/", "deleted p/a/hollow/in/"}},
		{name: "folder moved, one file edited", setup: []func(){put("p/a/x.txt", "x"), put("p/a/y/z.txt", "z")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a", "p/b", agent), svc.WriteFile(ctx, "p/b/x.txt", "edited", agent)}
		}, did: []string{"moved p/a/x.txt > p/b/x.txt", "moved p/a/y/z.txt > p/b/y/z.txt", "deleted p/a/", "deleted p/a/y/", "created p/b/", "created p/b/y/"}},
		{name: "file replaced by a folder", setup: []func(){put("p/a", "file")}, turn: func(ctx context.Context) []error {
			return []error{svc.DeletePath(ctx, "p/a", agent), svc.WriteFile(ctx, "p/a/in/x.txt", "x", agent)}
		}, did: []string{"deleted p/a", "created p/a/", "created p/a/in/x.txt", "created p/a/in/"}},
		{name: "folder replaced by a file", setup: []func(){put("p/a/in/x.txt", "x"), put("p/a/y.txt", "y")}, turn: func(ctx context.Context) []error {
			return []error{svc.DeletePath(ctx, "p/a", agent), svc.WriteFile(ctx, "p/a", "file", agent)}
		}, did: []string{"created p/a", "deleted p/a/", "deleted p/a/in/x.txt", "deleted p/a/in/", "deleted p/a/y.txt"}},
		{name: "file moved into a folder with its name", setup: []func(){put("p/a", "file")}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a", "p/t", agent), svc.CreateDirectory(ctx, "p/a", agent), svc.MovePath(ctx, "p/t", "p/a/a", agent)}
		}, did: []string{"deleted p/a", "created p/a/", "moved p/a > p/a/a"}},
		{name: "large file moved", setup: []func(){put("p/large.bin", large("L"))}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/large.bin", "p/big.bin", agent)}
		}, did: []string{"moved p/large.bin > p/big.bin"}},
		{name: "large file moved over another file", setup: []func(){put("p/large.bin", large("L")), put("p/b.txt", "b")}, turn: func(ctx context.Context) []error {
			return []error{svc.DeletePath(ctx, "p/b.txt", agent), svc.MovePath(ctx, "p/large.bin", "p/b.txt", agent)}
		}, did: []string{"deleted p/large.bin", "modified p/b.txt"}},
		{name: "large file moved, then replaced", setup: []func(){put("p/large.bin", large("L"))}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/large.bin", "p/big.bin", agent), svc.WriteFile(ctx, "p/large.bin", "small", agent)}
		}, did: []string{"modified p/large.bin", "moved p/large.bin > p/big.bin"}},
		{name: "two large files swapped", setup: []func(){put("p/a.bin", large("A")), put("p/b.bin", large("B")), func() {
			studioMust(t, os.Chtimes(b.path("p/a.bin"), time.Time{}, time.Unix(1700000000, 0))) // see TestCodeStudioUndoOfLookalikes
		}}, turn: func(ctx context.Context) []error {
			return []error{svc.MovePath(ctx, "p/a.bin", "p/t", agent), svc.MovePath(ctx, "p/b.bin", "p/a.bin", agent), svc.MovePath(ctx, "p/t", "p/b.bin", agent)}
		}, did: []string{"modified p/a.bin", "modified p/b.bin"}},
		{name: "folder replaced by a large file from elsewhere", setup: []func(){put("p/large.bin", large("L")), put("p/a/x.txt", "x")}, turn: func(ctx context.Context) []error {
			return []error{svc.DeletePath(ctx, "p/a", agent), svc.MovePath(ctx, "p/large.bin", "p/a", agent)}
		}, did: []string{"deleted p/a/", "deleted p/a/x.txt", "moved p/large.bin > p/a"}},
		{name: "links", posix: true, setup: []func(){put("p/a.txt", "a"), func() {
			studioMust(t, os.Symlink("a.txt", b.path("p/link")), os.Symlink("nowhere", b.path("p/dangling")))
		}},
			turn: func(ctx context.Context) []error {
				return []error{svc.DeletePath(ctx, "p/link", agent), svc.CreateSymlink(ctx, "p/a.txt", "p/new")}
			}, did: []string{"deleted p/link", "created p/new"}, lost: []string{"/workspace/p/new"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			if test.posix && runtime.GOOS == "windows" {
				t.Skip("needs links and permission bits")
			}
			studioMust(t, os.RemoveAll(b.path("p")), os.MkdirAll(b.path("p"), 0o755))
			b.put("p/other.txt", "not part of it", 0o640)
			for _, step := range test.setup {
				step()
			}
			before := studioTree(t, b.root)
			ctx, turn := b.begin()
			studioMust(t, test.turn(ctx)...)
			after := studioTree(t, b.root)
			c := b.end(turn)
			b.expectKinds(c, test.did...)
			if c.Truncated || c.Interrupted || c.Unlisted > 0 || !c.Compared || c.FileCount != len(c.Files) {
				t.Errorf("checkpoint = %+v", c)
			}
			for _, f := range c.Files {
				if !f.Restorable || f.Stale || f.Mixed || f.Restored {
					t.Errorf("file = %+v", f)
				}
			}
			if len(test.did) == 0 {
				if before != after {
					t.Fatalf("the turn changed something:\n%s\n%s", before, after)
				}
				return
			}
			undone := b.restore(http.StatusOK, c.ID, false)
			if now := studioTree(t, b.root); now != before {
				t.Errorf("before the turn:\n%s\nafter the undo:\n%s", before, now)
			}
			if undone.State != "restored" || len(undone.Restored) != len(c.Files) || len(undone.Failed)+len(undone.KeptFolders)+len(undone.Kept) > 0 ||
				undone.NotKept.Count != len(test.lost) || !slices.Equal(undone.NotKept.Paths, append([]string{}, test.lost...)) {
				t.Errorf("undo = %+v", undone)
			}
			if again := b.restore(http.StatusOK, c.ID, false); len(again.Restored)+len(again.Failed) > 0 || studioTree(t, b.root) != before {
				t.Errorf("a second undo did something: %+v", again)
			}
		})
	}
}

// Large files are known by size and time only. Parts of an unpacked archive can have the
// same of both. An undo that cannot tell them apart says so and loses nothing.
func TestCodeStudioUndoOfLookalikes(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	const agent = desktop.SourceAgent
	a, other := strings.Repeat("A", studioLarge), strings.Repeat("B", studioLarge)
	move := func(ctx context.Context, from, to string) { studioMust(t, svc.MovePath(ctx, from, to, agent)) }
	files := func() [3]string { return [3]string{b.read("a.bin"), b.read("b.bin"), b.read("t")} }
	begin := func() (context.Context, *codeStudioTurn) {
		_ = os.Remove(b.path("t"))
		b.put("a.bin", a, 0o644)
		b.put("b.bin", other, 0o644)
		for _, name := range []string{"a.bin", "b.bin"} {
			studioMust(t, os.Chtimes(b.path(name), time.Time{}, time.Unix(1700000000, 0)))
		}
		return b.begin()
	}
	restorable := func(c studioCheckpoint) map[string]bool {
		found := map[string]bool{}
		for _, f := range c.Files {
			found[strings.TrimPrefix(f.Path, "/workspace/")] = f.Restorable
		}
		return found
	}

	ctx, turn := begin()
	move(ctx, "a.bin", "t")
	move(ctx, "b.bin", "a.bin")
	c := b.end(turn)
	b.expectKinds(c, "modified a.bin", "deleted b.bin", "moved a.bin > t")
	if got := restorable(c); !c.Truncated || !reflect.DeepEqual(got, map[string]bool{"a.bin": false, "b.bin": true, "t": false}) {
		t.Errorf("one took the place of the other: truncated %v, restorable %v", c.Truncated, got)
	}
	undone := b.restore(http.StatusOK, c.ID, false)
	if got := files(); got != [3]string{"gone", other, a} { // the first one stays where the turn has put it
		t.Errorf("a content is lost, %d %d %d bytes are left", len(got[0]), len(got[1]), len(got[2]))
	}
	if !slices.Equal(undone.Restored, []string{"/workspace/b.bin"}) || !reflect.DeepEqual(undone.Failed,
		[]codeStudioUndoFailure{{"/workspace/a.bin", "checkpoint_content_missing"}, {"/workspace/t", "checkpoint_content_missing"}}) {
		t.Errorf("undo = %+v", undone)
	}

	ctx, turn = begin()
	move(ctx, "a.bin", "t")
	move(ctx, "b.bin", "a.bin")
	move(ctx, "t", "b.bin")
	c = b.end(turn)
	b.expectKinds(c, "modified a.bin", "modified b.bin")
	if got := restorable(c); !c.Truncated || got["a.bin"] || got["b.bin"] {
		t.Errorf("both changed places: truncated %v, restorable %v", c.Truncated, got)
	}
	if undone := b.restore(http.StatusOK, c.ID, false); len(undone.Failed) != 2 || files() != [3]string{other, a, "gone"} {
		t.Errorf("undo = %+v", undone)
	}

	ctx, turn = begin()
	move(ctx, "a.bin", "t")
	move(ctx, "b.bin", "a.bin")
	move(ctx, "a.bin", "b.bin")
	move(ctx, "t", "a.bin")
	b.expectKinds(b.end(turn))
}

// The agent deletes a large file and moves another one to its place. The second can come
// back, although the first one is lost.
func TestCodeStudioUndoOfLostPlace(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	other := strings.Repeat("B", studioLarge+1)
	b.put("a.bin", strings.Repeat("A", studioLarge), 0o644)
	b.put("b.bin", other, 0o644)
	ctx, turn := b.begin()
	studioMust(t, svc.DeletePath(ctx, "a.bin", desktop.SourceAgent), svc.MovePath(ctx, "b.bin", "a.bin", desktop.SourceAgent))
	c := b.end(turn)
	b.expectKinds(c, "modified a.bin", "deleted b.bin")
	b.put("a.bin", "of the user", 0o644)
	if refused := b.restore(http.StatusConflict, c.ID, false); !slices.Contains(refused.Conflicts, "/workspace/a.bin") || b.read("a.bin") != "of the user" {
		t.Fatalf("refused = %+v", refused)
	}

	b.put("a.bin", strings.Repeat("A", studioLarge), 0o644)
	ctx, turn = b.begin()
	b.put("b.bin", other, 0o644)
	studioMust(t, svc.DeletePath(ctx, "a.bin", desktop.SourceAgent), svc.MovePath(ctx, "b.bin", "a.bin", desktop.SourceAgent))
	c = b.end(turn)
	undone := b.restore(http.StatusOK, c.ID, false)
	if b.read("b.bin") != other || b.read("a.bin") != "gone" || !slices.Equal(undone.Restored, []string{"/workspace/b.bin"}) ||
		!reflect.DeepEqual(undone.Failed, []codeStudioUndoFailure{{"/workspace/a.bin", "checkpoint_content_missing"}}) {
		t.Errorf("undo = %+v", undone)
	}
}

// Work of the user that came after the turn, or in the middle of it, is never lost.
func TestCodeStudioUndoRespectsTheUser(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	const agent = desktop.SourceAgent
	b.put("p/a.txt", "a", 0o644)
	b.put("p/b.txt", "b", 0o644)
	b.put("p/c.txt", "c", 0o644)
	b.put("p/gone/x.txt", "x", 0o644)

	ctx, turn := b.begin()
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent", agent), svc.WriteFile(ctx, "p/new/n.txt", "agent", agent),
		svc.DeletePath(ctx, "p/gone", agent), svc.WriteFile(ctx, "p/b.txt", "agent", agent))
	// At the same time the user, another chat and another program write.
	studioMust(t, svc.WriteFile(t.Context(), "p/user.txt", "user", desktop.SourceUser), svc.WriteFile(t.Context(), "p/chat.txt", "chat", agent))
	b.put("p/c.txt", "program", 0o644)
	studioMust(t, svc.WriteFile(t.Context(), "p/b.txt", "user in between", desktop.SourceUser), svc.WriteFile(ctx, "p/b.txt", "agent again", agent))
	c := b.end(turn)
	b.expectKinds(c, "modified p/a.txt", "modified p/b.txt", "created p/new/n.txt", "created p/new/", "deleted p/gone/x.txt", "deleted p/gone/")
	stale := map[string]bool{}
	for _, f := range c.Files {
		stale[f.Path] = f.Stale
	}
	if !reflect.DeepEqual(stale, map[string]bool{"/workspace/p/a.txt": false, "/workspace/p/b.txt": true, "/workspace/p/new/n.txt": false, "/workspace/p/gone/x.txt": false}) {
		t.Errorf("stale = %v", stale)
	}

	// After it the user edits a file of the agent and puts one into a folder of the agent.
	b.put("p/a.txt", "user after", 0o644)
	b.put("p/new/mine.txt", "user", 0o644)
	before := studioTree(t, b.root)
	refused := b.restore(http.StatusConflict, c.ID, false)
	if refused.Code != "checkpoint_stale" || !slices.Equal(refused.Conflicts, []string{"/workspace/p/a.txt", "/workspace/p/b.txt"}) || refused.NotKept.Count != 0 {
		t.Fatalf("refused = %+v", refused)
	}
	if studioTree(t, b.root) != before {
		t.Fatal("a refused undo changed something")
	}
	if now := b.show(c.ID); now.State != "sealed" || !now.Files[0].Stale {
		t.Fatalf("after the refusal: %+v", now)
	}

	// Files without a conflict can come back on their own.
	part := b.restore(http.StatusOK, c.ID, false, "/workspace/p/gone/x.txt")
	if b.read("p/gone/x.txt") != "x" || !slices.Equal(part.Restored, []string{"/workspace/p/gone/x.txt"}) || part.State != "sealed" {
		t.Fatalf("one file: %+v", part)
	}
	forced := b.restore(http.StatusOK, c.ID, true)
	if got := []string{b.read("p/a.txt"), b.read("p/b.txt"), b.read("p/new/n.txt"), b.read("p/new/mine.txt"), b.read("p/user.txt"), b.read("p/chat.txt"), b.read("p/c.txt")}; !slices.Equal(got,
		[]string{"a", "b", "gone", "user", "user", "chat", "program"}) {
		t.Errorf("after the forced undo: %q", got)
	}
	if forced.State != "restored" || !slices.Equal(forced.KeptFolders, []string{"/workspace/p/new"}) || len(forced.Failed) > 0 || len(forced.Kept) != 2 {
		t.Errorf("forced = %+v", forced)
	}
	for _, kept := range forced.Kept {
		version := b.call(http.StatusOK, b.ws, http.MethodGet, "history/"+kept.ID, nil)
		if want := map[string]string{"/workspace/p/a.txt": "user after", "/workspace/p/b.txt": "agent again"}[kept.Path]; version.Content != want {
			t.Errorf("%s: kept %q, want %q", kept.Path, version.Content, want)
		}
		if want := codehistory.SHA256([]byte(b.read(strings.TrimPrefix(kept.Path, "/workspace/")))); kept.SHA != want {
			t.Errorf("%s: sha %s, want %s", kept.Path, kept.SHA, want)
		}
	}
	if got := b.versions("p/b.txt"); !slices.Equal(got, []codehistory.Source{"checkpoint", "baseline", "agent", "baseline", "agent", "baseline"}) {
		t.Errorf("history of b.txt = %q", got)
	}
}

// The agent moves a file that the user has edited in between. The work of the user is in
// the new place then, and goes into the local history before an undo removes it.
func TestCodeStudioUndoKeepsMovedWork(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	b.put("p/a.txt", "a", 0o644)
	ctx, turn := b.begin()
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent", desktop.SourceAgent))
	b.put("p/a.txt", "the user goes on", 0o644)
	studioMust(t, svc.MovePath(ctx, "p/a.txt", "p/b.txt", desktop.SourceAgent))
	c := b.end(turn)
	if len(c.Files) != 1 || c.Files[0].Path != "/workspace/p/b.txt" || !c.Files[0].Mixed || !c.Files[0].Stale {
		t.Fatalf("files = %+v", c.Files)
	}
	refused := b.restore(http.StatusConflict, c.ID, false)
	if !slices.Contains(refused.Conflicts, "/workspace/p/b.txt") || refused.NotKept.Count != 0 {
		t.Fatalf("refused = %+v", refused)
	}
	forced := b.restore(http.StatusOK, c.ID, true)
	if b.read("p/a.txt") != "a" || b.read("p/b.txt") != "gone" || len(forced.Kept) != 1 || forced.Kept[0].Path != "/workspace/p/b.txt" || forced.Kept[0].SHA != "" {
		t.Fatalf("forced = %+v", forced)
	}
	if version := b.call(http.StatusOK, b.ws, http.MethodGet, "history/"+forced.Kept[0].ID, nil); version.Content != "the user goes on" {
		t.Errorf("kept %q", version.Content)
	}
}

// The user can take back the same change that the agent took back before.
func TestCodeStudioTurnStartsAnewAfterItsOwnUndo(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	b.put("p/a.txt", "a", 0o600) // as the desktop leaves its files
	ctx, turn := b.begin()
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent", desktop.SourceAgent), svc.WriteFile(ctx, "p/a.txt", "a", desktop.SourceAgent))
	b.put("p/a.txt", "user", 0o600)
	studioMust(t, svc.WriteFile(ctx, "p/a.txt", "agent 2", desktop.SourceAgent))
	c := b.end(turn)
	if len(c.Files) != 1 || c.Files[0].Mixed || c.Files[0].Stale {
		t.Fatalf("files = %+v", c.Files)
	}
	b.restore(http.StatusOK, c.ID, false)
	if got := b.read("p/a.txt"); got != "user" {
		t.Errorf("the undo brought back %q", got)
	}
}

// A file whose kept content is damaged cannot come back. Everything else does, and the
// answer says exactly what.
func TestCodeStudioUndoReportsFailures(t *testing.T) {
	b := newStudioUndoBench(t)
	svc := b.service()
	const agent = desktop.SourceAgent
	for _, name := range []string{"a", "b", "c"} {
		b.put("p/"+name+".txt", "before "+name, 0o644)
	}
	b.put("p/huge.bin", strings.Repeat("H", studioLarge), 0o644)
	ctx, turn := b.begin()
	for _, name := range []string{"a", "b", "c"} {
		studioMust(t, svc.WriteFile(ctx, "p/"+name+".txt", "after "+name, agent))
	}
	studioMust(t, svc.DeletePath(ctx, "p/huge.bin", agent), svc.WriteFile(ctx, "p/new.txt", "new", agent))
	c := b.end(turn)
	if i := slices.IndexFunc(c.Files, func(f codeStudioCheckpointEntry) bool { return f.Path == "/workspace/p/huge.bin" }); !c.Truncated || i < 0 || c.Files[i].Restorable {
		t.Fatalf("a content that was not kept is not shown: %+v", c)
	}
	damaged, err := b.database().Exec(`UPDATE contents SET data = x'00' WHERE sha = ?`, codehistory.SHA256([]byte("before b")))
	if err != nil {
		t.Fatal(err)
	}
	if n, _ := damaged.RowsAffected(); n != 1 {
		t.Fatalf("%d kept contents", n)
	}
	undone := b.restore(http.StatusOK, c.ID, false)
	if !slices.Equal(undone.Restored, []string{"/workspace/p/a.txt", "/workspace/p/c.txt", "/workspace/p/new.txt"}) || undone.State != "sealed" {
		t.Errorf("restored = %+v", undone)
	}
	if !reflect.DeepEqual(undone.Failed, []codeStudioUndoFailure{{"/workspace/p/b.txt", "checkpoint_content_lost"}, {"/workspace/p/huge.bin", "checkpoint_content_missing"}}) {
		t.Errorf("failed = %+v", undone.Failed)
	}
	if got := []string{b.read("p/a.txt"), b.read("p/b.txt"), b.read("p/c.txt"), b.read("p/new.txt")}; !slices.Equal(got, []string{"before a", "after b", "before c", "gone"}) {
		t.Errorf("files = %q", got)
	}
	unknown := b.restore(http.StatusOK, c.ID, false, "/workspace/p/never.txt")
	if !reflect.DeepEqual(unknown.Failed, []codeStudioUndoFailure{{"/workspace/p/never.txt", "checkpoint_file_not_found"}}) {
		t.Errorf("unknown = %+v", unknown)
	}
	b.checkpoint(http.StatusBadRequest, http.MethodPost, "checkpoints/"+c.ID+"/restore", map[string]any{"paths": []string{"/etc/passwd"}})
}

// Secrets come back with an undo, but no answer and no log ever has them.
func TestCodeStudioCheckpointHidesSecrets(t *testing.T) {
	b := newStudioUndoBench(t)
	logged := b.captureLog()
	svc := b.service()
	const secret, key = "TOKEN=s3cr3t-value", "-----BEGIN OPENSSH PRIVATE KEY-----\nabcdefghijk\n-----END OPENSSH PRIVATE KEY-----\n"
	b.put("p/.env", secret, 0o600)
	b.put("p/notes.txt", "plain", 0o644)
	b.put("p/image.bin", "a\x00b", 0o644)
	ctx, turn := b.begin()
	// The file tools refuse to replace the .env, but a change to one can still be part of a turn.
	unguarded := desktop.WithContentGuard(ctx, nil)
	studioMust(t, svc.WriteFile(unguarded, "p/.env", secret+"\nMORE=1", desktop.SourceAgent), svc.WriteFile(ctx, "p/notes.txt", key, desktop.SourceAgent),
		svc.WriteFile(ctx, "p/image.bin", "a\x00c", desktop.SourceAgent), svc.WriteFile(ctx, "p/plain.txt", "new", desktop.SourceAgent))
	c := b.end(turn)
	for _, f := range c.Files {
		if want := f.Path == "/workspace/p/.env" || f.Path == "/workspace/p/notes.txt"; f.Sensitive != want {
			t.Errorf("%s: sensitive = %v", f.Path, f.Sensitive)
		}
	}
	for path, code := range map[string]string{"p/.env": "checkpoint_file_sensitive", "p/notes.txt": "checkpoint_file_sensitive", "p/image.bin": "checkpoint_file_binary"} {
		if got := b.checkpoint(http.StatusConflict, http.MethodGet, "checkpoints/"+c.ID+"?path=/workspace/"+path, nil); got.Code != code || got.Before+got.After != "" {
			t.Errorf("%s = %+v", path, got)
		}
	}
	if got := b.checkpoint(http.StatusOK, http.MethodGet, "checkpoints/"+c.ID+"?path=/workspace/p/plain.txt", nil); got.Before != "" || got.After != "new" || got.Kind != "created" {
		t.Errorf("plain.txt = %+v", got)
	}
	b.checkpoint(http.StatusNotFound, http.MethodGet, "checkpoints/"+c.ID+"?path=/workspace/p/never.txt", nil)
	b.put("p/.env", "TOKEN=user-value", 0o600)
	// What the user wrote and what the agent wrote: neither secrets nor binary files are kept.
	lost := codeStudioNotKept{Count: 3, Paths: []string{"/workspace/p/.env", "/workspace/p/notes.txt", "/workspace/p/image.bin"},
		Reasons: map[string]string{"/workspace/p/.env": "secret", "/workspace/p/notes.txt": "secret", "/workspace/p/image.bin": "binary"}}
	if refused := b.restore(http.StatusConflict, c.ID, false); !slices.Equal(refused.Conflicts, lost.Paths[:1]) || !reflect.DeepEqual(refused.NotKept, lost) {
		t.Errorf("a secret cannot be kept, and the answer must say so: %+v", refused)
	}
	if undone := b.restore(http.StatusOK, c.ID, true); !reflect.DeepEqual(undone.NotKept, lost) {
		t.Errorf("after the undo: %+v", undone)
	}
	if b.read("p/.env") != secret || b.read("p/notes.txt") != "plain" {
		t.Errorf("after the undo: %q, %q", b.read("p/.env"), b.read("p/notes.txt"))
	}
	for _, word := range []string{"s3cr3t-value", "user-value", "abcdefghijk"} {
		if strings.Contains(logged.String(), word) {
			t.Errorf("%q is in the log", word)
		}
	}
}

// While the agent changes files nothing is brought back, whatever the checkpoint, and it does
// not begin while files are being brought back.
func TestCodeStudioUndoAndTurnKeepApart(t *testing.T) {
	b := newStudioUndoBench(t)
	h := newCodeStudioHandlers(b.server)
	b.put("a.txt", "before", 0o644)
	ctx, turn := b.begin()
	studioMust(t, b.service().WriteFile(ctx, "a.txt", "after", desktop.SourceAgent))
	first := b.end(turn).ID
	begin := func(chat desktopChatContext) (*codeStudioTurn, error) {
		chat.Source, chat.WorkspaceID = "code-studio", b.ws
		_, turn, err := b.server.beginCodeStudioTurn(t.Context(), chat, "Again")
		return turn, err
	}

	for name, chat := range map[string]desktopChatContext{
		"with a checkpoint":    {CheckpointID: b.checkpoint(http.StatusCreated, http.MethodPost, "checkpoints", nil).ID, ConversationID: "conversation2"},
		"without a checkpoint": {ConversationID: "conversation3"},
	} {
		turn, err := begin(chat)
		studioMust(t, err)
		if refused := b.restore(http.StatusConflict, first, true); refused.Code != "agent_working" || b.read("a.txt") != "after" {
			t.Errorf("a turn %s: %+v, a.txt is %q", name, refused, b.read("a.txt"))
		}
		if h.agentWorksIn("another workspace") {
			t.Errorf("a turn %s works in another workspace", name)
		}
		turn.finish(context.Background())
	}

	unlock, err := lockCodeStudioUndo(t.Context(), b.ws)
	studioMust(t, err)
	wait := codeStudioTurnClaimWait
	codeStudioTurnClaimWait = 50 * time.Millisecond
	t.Cleanup(func() { codeStudioTurnClaimWait = wait })
	var refused *codeStudioRemoteError
	if _, err := begin(desktopChatContext{ConversationID: "conversation4"}); !errors.As(err, &refused) || refused.Code != "restore_running" {
		t.Errorf("a turn during an undo: %v", err)
	}
	if turn, err := begin(desktopChatContext{ConversationID: "conversation5", Mode: codeStudioModeAsk}); turn != nil || err != nil {
		t.Errorf("a question during an undo: %v %v", turn, err)
	}
	unlock()
	if h.agentWorksIn(b.ws) {
		t.Error("a turn that did not begin counts as working")
	}
	b.restore(http.StatusOK, first, false)
	if got := b.read("a.txt"); got != "before" {
		t.Errorf("after the undo %q", got)
	}
}
