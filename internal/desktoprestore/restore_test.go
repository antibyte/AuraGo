package desktoprestore

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"aurago/internal/desktopbackup"
	"aurago/internal/restoreguard"
)

func put(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

// snapshot maps every path below dir to its content.
func snapshot(t *testing.T, dir string) map[string]string {
	t.Helper()
	out := map[string]string{}
	err := filepath.WalkDir(dir, func(path string, e fs.DirEntry, err error) error {
		if err != nil || path == dir {
			return err
		}
		rel, _ := filepath.Rel(dir, path)
		rel = filepath.ToSlash(rel)
		switch {
		case e.IsDir():
			out[rel+"/"] = ""
		case e.Type().IsRegular():
			data, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			out[rel] = string(data)
		default:
			out[rel] = "link"
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func equalTrees(t *testing.T, label string, got, want map[string]string) {
	t.Helper()
	for k, v := range want {
		if g, ok := got[k]; !ok || g != v {
			t.Errorf("%s: %q = %q (present %v), want %q", label, k, g, ok, v)
		}
	}
	for k := range got {
		if _, ok := want[k]; !ok {
			t.Errorf("%s: unexpected %q", label, k)
		}
	}
	if t.Failed() {
		t.FailNow()
	}
}

// archive builds the desktop entries of a backup: a path ending in "/" is a
// folder. The returned files can be handed to WritePayload.
func archive(t *testing.T, entries map[string]string, tamper map[string]string) []*zip.File {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	index := desktopbackup.NewIndexWriter("linux")
	add := func(name, content string) {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := io.WriteString(w, content); err != nil {
			t.Fatal(err)
		}
	}
	for name, content := range entries {
		e := desktopbackup.Entry{Path: strings.TrimSuffix(name, "/"), Dir: strings.HasSuffix(name, "/"), Mode: 0o644, MTime: 1700000000}
		if !e.Dir {
			sum := sha256.Sum256([]byte(content))
			e.Size, e.SHA256 = int64(len(content)), hex.EncodeToString(sum[:])
			if other, ok := tamper[name]; ok {
				content = other
			}
			add(name, content)
		}
		if err := index.Add(e); err != nil {
			t.Fatal(err)
		}
	}
	w, err := zw.Create(desktopbackup.IndexPath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := index.WriteTo(w); err != nil {
		t.Fatal(err)
	}
	add("desktop/files/not-indexed", "x")
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	zr, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	return zr.File
}

func payload(t *testing.T, entries map[string]string) *Payload {
	t.Helper()
	file := filepath.Join(t.TempDir(), PayloadName)
	info, err := WritePayload(context.Background(), file, archive(t, entries, nil))
	if err != nil {
		t.Fatal(err)
	}
	if info.Ignored != 1 || info.Bytes == 0 || info.SHA256 == "" {
		t.Fatalf("info = %+v", info)
	}
	p, err := OpenPayload(file)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = p.Close() })
	return p
}

func blobName(prefix, content string) string {
	sum := sha256.Sum256([]byte(content))
	h := hex.EncodeToString(sum[:])
	return prefix + h[:2] + "/" + h
}

type fixture struct {
	base    string
	roots   desktopbackup.Roots
	entries map[string]string
}

// newFixture builds a small live tree; nested puts the Game Maker folder into
// the workspace, identical makes them the same folder.
func newFixture(t *testing.T, layout string) fixture {
	t.Helper()
	base, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	r := desktopbackup.Roots{
		Workspace: filepath.Join(base, "ws"),
		CYDData:   filepath.Join(base, "data", "cyd_creator"),
		Games:     filepath.Join(base, "games"),
		GameData:  filepath.Join(base, "data"),
	}
	switch layout {
	case "identical":
		r.Games = r.Workspace
	case "nested":
		r.Games = filepath.Join(r.Workspace, "studio")
	}
	put(t, filepath.Join(r.Workspace, "Docs", "a.txt"), "old a")
	put(t, filepath.Join(r.Workspace, "Docs", "same.txt"), "same")
	put(t, filepath.Join(r.Workspace, "Docs", "unrelated.txt"), "unrelated")
	put(t, filepath.Join(r.Workspace, "clash"), "a file where the backup has a folder")
	put(t, filepath.Join(r.Workspace, "folder", "keep"), "a folder where the backup has a file")
	put(t, filepath.Join(r.Games, "Games", "snake", "main.js"), "old game")
	put(t, filepath.Join(r.Games, "Games", "snake", "extra.js"), "only live")
	put(t, filepath.Join(r.Games, "Games", "other", "main.js"), "unknown to the backup")
	put(t, filepath.Join(r.CYDData, "transactions", "publish_1.json"), "receipt")
	return fixture{base: base, roots: r, entries: map[string]string{
		"desktop/files/Docs/a.txt":                 "new a",
		"desktop/files/Docs/same.txt":              "same",
		"desktop/files/Docs/new/b.txt":             "new b",
		"desktop/files/Empty/":                     "",
		"desktop/files/clash/inside.txt":           "no",
		"desktop/files/folder":                     "no",
		"desktop/files/Apps/x/index.html":          "<app>",
		"desktop/games/snake/main.js":              "new game",
		"desktop/games/snake/assets/":              "",
		"desktop/cyd/lamp/main.ino":                "sketch",
		blobName("desktop/cyd_blobs/", "cyd"):      "cyd",
		blobName("desktop/game_blobs/", "game"):    "game",
		"desktop/cyd_artifacts/ccb_1/firmware.bin": "fw",
	}}
}

func (f fixture) options() Options { return Options{Protect: []string{f.roots.CYDData}} }

func checkRestored(t *testing.T, f fixture, id string) {
	t.Helper()
	r := f.roots
	for path, want := range map[string]string{
		filepath.Join(r.Workspace, "Docs", "a.txt"):                                         "new a",
		filepath.Join(r.Workspace, "Docs", "new", "b.txt"):                                  "new b",
		filepath.Join(r.Workspace, "Docs", "unrelated.txt"):                                 "unrelated",
		filepath.Join(r.Workspace, "clash"):                                                 "a file where the backup has a folder",
		filepath.Join(r.Workspace, "folder", "keep"):                                        "a folder where the backup has a file",
		filepath.Join(r.Games, "Games", "snake", "main.js"):                                 "new game",
		filepath.Join(r.Games, "Games", "other", "main.js"):                                 "unknown to the backup",
		filepath.Join(r.Workspace, "CYD", "lamp", "main.ino"):                               "sketch",
		filepath.Join(r.CYDData, "artifacts", "ccb_1", "firmware.bin"):                      "fw",
		filepath.Join(restorePath(r.Workspace, id), oldDir, "Docs", "a.txt"):                "old a",
		filepath.Join(restorePath(r.Games, id), oldDir, "Games", "snake", "extra.js"):       "only live",
		filepath.Join(restorePath(r.CYDData, id), oldDir, "transactions", "publish_1.json"): "receipt",
	} {
		if got, err := os.ReadFile(path); err != nil || string(got) != want {
			t.Fatalf("%s = %q, %v; want %q", path, got, err, want)
		}
	}
	for _, gone := range []string{
		filepath.Join(r.Games, "Games", "snake", "extra.js"),
		filepath.Join(r.CYDData, "transactions"),
		filepath.Join(restorePath(r.Workspace, id), oldDir, "Docs", "same.txt"),
	} {
		if exists(gone) {
			t.Fatalf("%s must not exist", gone)
		}
	}
	if !exists(filepath.Join(r.Workspace, "Empty")) || !exists(filepath.Join(r.Games, "Games", "snake", "assets")) {
		t.Fatal("empty folders must be restored")
	}
}

func TestSwapCrashAndRollback(t *testing.T) {
	ctx := context.Background()
	for _, layout := range []string{"separate", "identical", "nested"} {
		t.Run(layout, func(t *testing.T) {
			t.Parallel()
			// A crash after step n, counted from 1; 0 runs through.
			stopAt := func(n int, count *int) SwapOptions {
				return SwapOptions{afterStep: func() error {
					*count++
					if *count == n {
						return errStopped
					}
					return nil
				}}
			}
			const id = "r1"
			prepared := func() (fixture, map[string]string) {
				f := newFixture(t, layout)
				before := snapshot(t, f.base)
				p := payload(t, f.entries)
				for range 2 { // idempotent
					if err := Prepare(ctx, p, f.roots, id, f.options()); err != nil {
						t.Fatal(err)
					}
				}
				return f, before
			}

			f, _ := prepared()
			total := 0
			if err := Swap(ctx, f.roots, id, stopAt(0, &total)); err != nil {
				t.Fatal(err)
			}
			checkRestored(t, f, id)
			s, err := Result(f.roots, id)
			if err != nil {
				t.Fatal(err)
			}
			// New: b.txt, app, sketch, two blobs, firmware. Replaced: a.txt and main.js.
			if s.New != 6 || s.Replaced != 2 || s.Unchanged != 1 || s.ProjectsReplaced != 1 || !s.Protected ||
				s.SkippedCounts[ReasonTypeConflict] != 2 || len(s.KeptPaths) == 0 {
				t.Fatalf("summary = %+v", s)
			}
			if !restoreguard.Active(f.roots.CYDData) {
				t.Fatal("guard missing")
			}
			full := snapshot(t, f.base)
			if total < 15 {
				t.Fatalf("only %d steps", total)
			}

			for n := 1; n <= total; n++ {
				// Resume.
				f, before := prepared()
				count := 0
				if err := Swap(ctx, f.roots, id, stopAt(n, &count)); !errors.Is(err, errStopped) {
					t.Fatalf("step %d: %v", n, err)
				}
				if err := Prepare(ctx, payload(t, f.entries), f.roots, id, f.options()); err != nil {
					t.Fatalf("step %d: %v", n, err)
				}
				if err := Swap(ctx, f.roots, id, SwapOptions{}); err != nil {
					t.Fatalf("resume after step %d: %v", n, err)
				}
				checkRestored(t, f, id)
				resumed := snapshot(t, f.base)
				dropJournalsAndGuard(resumed)
				want := map[string]string{}
				for k, v := range full {
					want[k] = v
				}
				dropJournalsAndGuard(want)
				equalTrees(t, "resume", resumed, want)

				// Rollback, itself interrupted after its first rename.
				f, before = prepared()
				count = 0
				if err := Swap(ctx, f.roots, id, stopAt(n, &count)); !errors.Is(err, errStopped) {
					t.Fatalf("step %d: %v", n, err)
				}
				count = 0
				if err := Rollback(f.roots, id, stopAt(1+n%5, &count)); err != nil && !errors.Is(err, errStopped) {
					t.Fatalf("rollback after step %d: %v", n, err)
				}
				for range 2 {
					if err := Rollback(f.roots, id, SwapOptions{}); err != nil {
						t.Fatalf("rollback after step %d: %v", n, err)
					}
				}
				equalTrees(t, "rollback", snapshot(t, f.base), before)
			}
		})
	}
}

// dropJournalsAndGuard removes what differs between two runs by time.
func dropJournalsAndGuard(tree map[string]string) {
	for k := range tree {
		if strings.HasSuffix(k, journalName) || strings.HasSuffix(k, restoreguard.FileName) {
			delete(tree, k)
		}
	}
}

func TestFinishKeepsOnlyTheLatestReplacedFiles(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, "separate")
	run := func(id string, entries map[string]string) {
		t.Helper()
		if err := Prepare(ctx, payload(t, entries), f.roots, id, Options{}); err != nil {
			t.Fatal(err)
		}
		if err := Swap(ctx, f.roots, id, SwapOptions{}); err != nil {
			t.Fatal(err)
		}
		Finish(f.roots, id, nil)
	}
	run("r1", f.entries)
	old1 := filepath.Join(restorePath(f.roots.Workspace, "r1"), oldDir, "Docs", "a.txt")
	if !exists(old1) || exists(filepath.Join(restorePath(f.roots.Workspace, "r1"), newDir)) {
		t.Fatal("first restore must keep old/ and drop new/")
	}
	// An unfinished restore with replaced files is never pruned.
	unfinished := filepath.Join(restorePath(f.roots.Workspace, "r0"), oldDir, "f")
	put(t, unfinished, "x")
	run("r2", map[string]string{"desktop/files/Docs/a.txt": "newer"})
	if exists(old1) || !exists(unfinished) || !exists(filepath.Join(restorePath(f.roots.Workspace, "r2"), oldDir, "Docs", "a.txt")) {
		t.Fatal("pruning is wrong")
	}
}

func TestPrepareRefusesAndKeepsLiveData(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, "separate")
	before := snapshot(t, f.base)

	damaged := archive(t, map[string]string{"desktop/files/a": "good"}, map[string]string{"desktop/files/a": "evil"})
	_, err := WritePayload(ctx, filepath.Join(t.TempDir(), PayloadName), damaged)
	if !errors.Is(err, desktopbackup.ErrIndexInvalid) {
		t.Fatalf("WritePayload = %v", err)
	}
	broken := filepath.Join(t.TempDir(), PayloadName)
	put(t, broken, "not a zip")
	if _, err := OpenPayload(broken); !errors.Is(err, desktopbackup.ErrIndexInvalid) {
		t.Fatalf("OpenPayload = %v", err)
	}

	free := freeDiskBytes
	freeDiskBytes = func(string) (int64, error) { return 1024, nil }
	var noSpace *NoSpaceError
	err = Prepare(ctx, payload(t, f.entries), f.roots, "r1", f.options())
	freeDiskBytes = free
	if !errors.As(err, &noSpace) {
		t.Fatalf("Prepare = %v", err)
	}
	equalTrees(t, "no space", snapshot(t, f.base), before)

	// A damaged journal is not "nothing moved".
	put(t, filepath.Join(restorePath(f.roots.Workspace, "r2"), journalName), "{}\n")
	if err := Swap(ctx, f.roots, "r2", SwapOptions{}); !errors.Is(err, ErrJournal) {
		t.Fatalf("Swap = %v", err)
	}
	if err := Rollback(f.roots, "r2", SwapOptions{}); !errors.Is(err, ErrJournal) {
		t.Fatalf("Rollback = %v", err)
	}
}

// linkDir creates a junction on Windows and a symlink elsewhere.
func linkDir(t *testing.T, target, link string) {
	t.Helper()
	if runtime.GOOS == "windows" {
		if out, err := exec.Command("cmd", "/c", "mklink", "/J", link, target).CombinedOutput(); err != nil {
			t.Skipf("cannot create a junction: %v %s", err, out)
		}
		return
	}
	if err := os.Symlink(target, link); err != nil {
		t.Fatal(err)
	}
}

func TestLinksAreNeverFollowedOrReplaced(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, "separate")
	outside := filepath.Join(f.base, "outside")
	put(t, filepath.Join(outside, "victim.txt"), "untouched")
	linkDir(t, outside, filepath.Join(f.roots.Workspace, "linked"))
	linkDir(t, outside, filepath.Join(f.roots.Games, "Games", "maze"))
	entries := map[string]string{
		"desktop/files/linked/victim.txt": "overwritten",
		"desktop/games/maze/main.js":      "x",
	}
	p := payload(t, entries)
	c, err := p.Classify(ctx, f.roots, nil)
	if err != nil {
		t.Fatal(err)
	}
	if c.SkippedCounts[desktopbackup.ReasonLink] != 2 || c.Files != 2 || c.Projects != 1 {
		t.Fatalf("changes = %+v", c)
	}
	if err := Prepare(ctx, p, f.roots, "r1", Options{}); err != nil {
		t.Fatal(err)
	}
	if err := Swap(ctx, f.roots, "r1", SwapOptions{}); err != nil {
		t.Fatal(err)
	}
	equalTrees(t, "outside", snapshot(t, outside), map[string]string{"victim.txt": "untouched"})

	// A link that appears after Prepare stops the swap.
	f = newFixture(t, "separate")
	p = payload(t, map[string]string{"desktop/files/Docs/a.txt": "new a"})
	if err := Prepare(ctx, p, f.roots, "r1", Options{}); err != nil {
		t.Fatal(err)
	}
	outside = filepath.Join(f.base, "outside")
	put(t, filepath.Join(outside, "a.txt"), "untouched")
	if err := os.Rename(filepath.Join(f.roots.Workspace, "Docs"), filepath.Join(f.base, "moved")); err != nil {
		t.Fatal(err)
	}
	linkDir(t, outside, filepath.Join(f.roots.Workspace, "Docs"))
	if err := Swap(ctx, f.roots, "r1", SwapOptions{}); err == nil {
		t.Fatal("swap through a link")
	}
	equalTrees(t, "outside", snapshot(t, outside), map[string]string{"a.txt": "untouched"})
}
