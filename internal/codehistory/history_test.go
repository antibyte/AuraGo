package codehistory

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"math/rand/v2"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

const testWS = "local"

var testInline = inlineBytes // see TestContentsInFiles

type testClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *testClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *testClock) advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.t = c.t.Add(d)
}

func openTestStore(t *testing.T, dir string) (*Store, *testClock) {
	t.Helper()
	s, err := Open(dir, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	clock := &testClock{t: time.Now()}
	s.now, s.inline = clock.now, testInline
	return s, clock
}

func record(t *testing.T, s *Store, path, content string, source Source) Version {
	t.Helper()
	v, skip, err := s.Record(context.Background(), NewVersion{Workspace: testWS, Path: path, Content: []byte(content), Source: source})
	if err != nil || skip != "" {
		t.Fatalf("record %s: skip %q, %v", path, skip, err)
	}
	return v
}

// contents lists what the versions of a file hold, newest first.
func contents(t *testing.T, s *Store, ws, path string) []string {
	t.Helper()
	versions, _, err := s.List(context.Background(), ws, path, 0)
	if err != nil {
		t.Fatal(err)
	}
	out := []string{}
	for _, v := range versions {
		_, content, err := s.Get(context.Background(), ws, v.ID)
		if err != nil {
			t.Fatalf("get %s of %s: %v", v.ID, path, err)
		}
		out = append(out, string(content))
	}
	return out
}

func wantContents(t *testing.T, s *Store, path string, want ...string) {
	t.Helper()
	if got := contents(t, s, testWS, path); !slices.Equal(got, want) {
		t.Fatalf("%s = %q, want %q", path, got, want)
	}
}

// blobFiles counts the contents in the database and the files below the blob folder.
func blobFiles(t *testing.T, s *Store) int {
	t.Helper()
	n := 0
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM contents`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	err := filepath.WalkDir(s.blobs, func(_ string, entry fs.DirEntry, err error) error {
		if err == nil && !entry.IsDir() {
			n++
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return n
}

// The store makes the same promises for contents that are too large for the database.
func TestContentsInFiles(t *testing.T) {
	testInline = 0
	defer func() { testInline = inlineBytes }()
	for name, test := range map[string]func(*testing.T){
		"merge": TestRecordDedupesAndMergesSaves, "version limits": TestVersionLimits, "size": TestWorkspaceSizeHoldsUnderAFlood,
		"promises": TestPromisedVersionsStay, "rename": TestRenameMovesTheHistory, "concurrent": TestConcurrentSavesNeverLoseSharedContent, "loose": TestPutBlobKeepsContentForItsCaller,
		"private": TestStoreFilesArePrivate, "seal": TestCheckpointFirstWriteWinsAndSeal, "shared": TestCheckpointAndVersionShareContent,
		"checkpoint limits": TestCheckpointLimits, "forget": TestCheckpointForgetsAFile, "results": TestCheckpointResultsDuringTheTurn,
	} {
		t.Run(name, test)
	}
}

// What is deleted gives its space back, and a store at its limit does not grow further.
func TestDatabaseShrinks(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	ctx := context.Background()
	size := func() (sum int64) {
		for _, name := range []string{historyDBName, historyDBName + "-wal"} {
			if info, err := os.Stat(filepath.Join(dir, name)); err == nil {
				sum += info.Size()
			}
		}
		return sum
	}
	s.limits.WorkspaceBytes = 8 << 20
	flood := func(round int) {
		for file := range 60 { // 12 MiB
			record(t, s, fmt.Sprintf("/workspace/f%02d.txt", file), noise(200<<10, uint64(round*100+file)), SourceAgent)
		}
	}
	flood(0)
	full := size()
	if n := blobFiles(t, s); n < 30 || full < 6<<20 {
		t.Fatalf("%d contents, %d bytes", n, full)
	}
	for round := range 4 {
		flood(round + 1)
	}
	if grown := size(); grown > full+full/4 {
		t.Fatalf("the full store grew from %d to %d bytes", full, grown)
	}
	if err := s.PurgeWorkspace(ctx, testWS); err != nil {
		t.Fatal(err)
	}
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	empty := size()
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	t.Logf("full %d, after a purge and a prune %d, closed %d bytes", full, empty, size())
	if closed := size(); closed > 1<<20 {
		t.Fatalf("the empty store has %d bytes", closed)
	}
}

func TestRecordDedupesAndMergesSaves(t *testing.T) {
	s, clock := openTestStore(t, t.TempDir())
	const path = "/workspace/a.go"
	record(t, s, path, "old", SourceBaseline)
	first := record(t, s, path, "one", SourceSave)
	if again := record(t, s, path, "one", SourceSave); again.ID != first.ID {
		t.Fatal("an unchanged save made a new version")
	}
	clock.advance(30 * time.Second)
	record(t, s, path, "two", SourceSave)
	if _, _, err := s.Get(context.Background(), testWS, first.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("the replaced version answers %v", err)
	}
	clock.advance(29 * time.Second)
	record(t, s, path, "three", SourceSave)
	wantContents(t, s, path, "three", "old")
	// The window starts with the first save, so steady typing leaves one version a minute.
	clock.advance(time.Second)
	record(t, s, path, "four", SourceSave)
	wantContents(t, s, path, "four", "three", "old")
	if n := blobFiles(t, s); n != 3 {
		t.Fatalf("%d content files, want those of 3 versions", n)
	}

	// Agent writes and restores are never replaced by a save.
	record(t, s, path, "agent", SourceAgent)
	record(t, s, path, "after agent", SourceSave)
	wantContents(t, s, path, "after agent", "agent", "four", "three", "old")
	// Undoing a change within the window leaves no pair of equal versions.
	record(t, s, path, "agent", SourceSave)
	wantContents(t, s, path, "agent", "four", "three", "old")
	// Content that came back on the disk gets a version, although an older one holds it. So the
	// next save cannot take the place of the state in between.
	record(t, s, path, "mine", SourceSave)
	record(t, s, path, "old", SourceBaseline)
	record(t, s, path, "new", SourceSave)
	wantContents(t, s, path, "new", "old", "mine", "agent", "four", "three", "old")
}

// Content that is about to go is promised for the full age limit.
func TestPromisedVersionsStay(t *testing.T) {
	const path = "/workspace/a.go"
	ctx := context.Background()
	keep := func(t *testing.T, s *Store, path, content string) Version {
		t.Helper()
		v, skip, err := s.Record(ctx, NewVersion{Workspace: testWS, Path: path, Content: []byte(content), Source: SourceBaseline, Keep: true})
		if err != nil || skip != "" {
			t.Fatalf("keep %s: skip %q, %v", path, skip, err)
		}
		return v
	}
	prune := func(t *testing.T, s *Store) {
		t.Helper()
		if err := s.Prune(ctx); err != nil {
			t.Fatal(err)
		}
	}
	stays := func(t *testing.T, s *Store, v Version, content string) {
		t.Helper()
		if _, got, err := s.Get(ctx, testWS, v.ID); err != nil || string(got) != content || !v.Kept {
			t.Fatalf("promised %v, content %.20q, %v", v.Kept, got, err)
		}
	}

	t.Run("after a save", func(t *testing.T) {
		s, clock := openTestStore(t, t.TempDir())
		saved := record(t, s, path, "one", SourceSave)
		kept := keep(t, s, path, "one")
		if kept.ID == saved.ID || blobFiles(t, s) != 1 {
			t.Fatalf("the save itself was promised, or its content was stored twice (%d)", blobFiles(t, s))
		}
		clock.advance(time.Second)
		again := keep(t, s, path, "one")
		if again.ID != kept.ID || !again.CreatedAt.Equal(kept.CreatedAt.Add(time.Second)) {
			t.Fatalf("the same conflict again: %+v after %+v", again, kept)
		}
		wantContents(t, s, path, "one", "one")
		record(t, s, path, "two", SourceSave)
		record(t, s, path, "three", SourceSave)
		wantContents(t, s, path, "three", "one", "one")
		stays(t, s, kept, "one")
	})
	t.Run("for the whole age", func(t *testing.T) {
		s, clock := openTestStore(t, t.TempDir())
		record(t, s, path, "one", SourceSave)
		clock.advance(31 * 24 * time.Hour)
		kept := keep(t, s, path, "one")
		if err := s.MarkDeleted(ctx, testWS, path); err != nil {
			t.Fatal(err)
		}
		prune(t, s)
		clock.advance(30 * 24 * time.Hour)
		prune(t, s)
		stays(t, s, kept, "one")
		clock.advance(time.Minute)
		prune(t, s)
		wantContents(t, s, path)
	})
	t.Run("beyond the versions of a file", func(t *testing.T) {
		s, clock := openTestStore(t, t.TempDir())
		s.limits.VersionsPerFile = 3
		kept := keep(t, s, path, "kept")
		for i := range 9 {
			record(t, s, path, fmt.Sprint("agent ", i), SourceAgent)
		}
		wantContents(t, s, path, "agent 8", "agent 7", "agent 6", "kept")
		stays(t, s, kept, "kept")
		clock.advance(31 * 24 * time.Hour)
		record(t, s, path, "last", SourceAgent)
		wantContents(t, s, path, "last", "agent 8", "agent 7")
	})
	t.Run("in a full workspace", func(t *testing.T) {
		s, _ := openTestStore(t, t.TempDir())
		s.limits.WorkspaceBytes, s.limits.KeptBytes = 140<<10, 70<<10
		size := func(seed int) string { return noise(16<<10, uint64(seed)) }
		promises := []Version{}
		for i := range 4 {
			promises = append(promises, keep(t, s, fmt.Sprintf("/workspace/kept%d.txt", i), size(i)))
		}
		refused := keep(t, s, "/workspace/kept4.txt", size(4))
		if refused.Kept {
			t.Fatal("a fifth promise is over the limit")
		}
		if _, got, err := s.Get(ctx, testWS, refused.ID); err != nil || string(got) != size(4) {
			t.Fatalf("what cannot be promised is not even recorded: %v", err)
		}
		if err := s.MarkDeleted(ctx, testWS, "/workspace"); err != nil {
			t.Fatal(err)
		}
		for i := range 40 {
			record(t, s, fmt.Sprintf("/workspace/f%02d.txt", i%10), size(100+i), SourceAgent)
		}
		var used int64
		if err := s.db.QueryRow(`SELECT SUM(stored) FROM blobs`).Scan(&used); err != nil || used > s.limits.WorkspaceBytes {
			t.Fatalf("%d bytes on the disk, %v", used, err)
		}
		prune(t, s)
		for i, v := range promises {
			stays(t, s, v, size(i))
		}
		if _, _, err := s.Get(ctx, testWS, refused.ID); !errors.Is(err, ErrNotFound) {
			t.Fatalf("the flood left the ordinary version alone: %v", err)
		}
		// The same content does not count twice.
		if v := keep(t, s, "/workspace/copy.txt", size(3)); !v.Kept {
			t.Fatal("a promise for content that is promised already was refused")
		}
	})
}

// The text before today's change of an old file stays as long as any other version.
func TestReplacedVersionAgesFromItsReplacement(t *testing.T) {
	s, clock := openTestStore(t, t.TempDir())
	const path = "/workspace/a.go"
	record(t, s, path, "one", SourceSave)
	clock.advance(31 * 24 * time.Hour)
	record(t, s, path, "one", SourceBaseline)
	record(t, s, path, "two", SourceSave)
	for _, want := range [][]string{{"two", "one"}, {"two"}} {
		if err := s.Prune(context.Background()); err != nil {
			t.Fatal(err)
		}
		wantContents(t, s, path, want...)
		clock.advance(31 * 24 * time.Hour)
	}
}

// A database from before the promises opens, and can hold one, with the permissions of its file.
func TestOpenAddsPromisesToAnOlderDatabase(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	record(t, s, "/workspace/a.go", "one", SourceSave)
	for _, stmt := range []string{`DROP INDEX versions_kept`, `ALTER TABLE versions DROP COLUMN kept`, `ALTER TABLE versions DROP COLUMN mode`, `PRAGMA user_version = 4`} {
		if _, err := s.db.Exec(stmt); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	s, _ = openTestStore(t, dir)
	v, _, err := s.Record(context.Background(), NewVersion{Workspace: testWS, Path: "/workspace/a.go", Content: []byte("one"), Source: SourceBaseline, Mode: 0o750, Keep: true})
	if err != nil || !v.Kept {
		t.Fatalf("%+v, %v", v, err)
	}
	if stored, _, err := s.Get(context.Background(), testWS, v.ID); err != nil || stored.Mode != 0o750 {
		t.Fatalf("%+v, %v", stored, err)
	}
	wantContents(t, s, "/workspace/a.go", "one", "one")
}

func TestRecordSkipsSecretsLargeAndBinaryFiles(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	key := "-----BEGIN " + "OPENSSH PRIVATE KEY-----\nabc"
	for _, tc := range []struct {
		path string
		data []byte
		want Skip
	}{
		{"/workspace/.env", []byte("TOKEN=1"), SkipSecret},
		{"/workspace/prod.env", []byte("TOKEN=1"), SkipSecret},
		{"/workspace/notes.txt", []byte(key), SkipSecret},
		{"/workspace/big.txt", bytes.Repeat([]byte("a"), 1<<20+1), SkipLarge},
		{"/workspace/logo.png", []byte{0x89, 'P', 'N', 'G', 0}, SkipBinary},
		{"/workspace/latin1.txt", []byte{'f', 0xfc, 'r'}, SkipBinary},
		{"/workspace/limit.txt", bytes.Repeat([]byte("a"), 1<<20), ""},
		{"/workspace/empty.txt", nil, ""},
	} {
		_, skip, err := s.Record(ctx, NewVersion{Workspace: testWS, Path: tc.path, Content: tc.data, Source: SourceSave})
		if err != nil || skip != tc.want {
			t.Fatalf("%s: skip %q, %v; want %q", tc.path, skip, err, tc.want)
		}
		versions, listed, err := s.List(ctx, testWS, tc.path, 0)
		if err != nil || listed != tc.want || len(versions) != map[bool]int{true: 1}[tc.want == ""] {
			t.Fatalf("%s: listed %d versions, skipped %q, %v", tc.path, len(versions), listed, err)
		}
	}
	// The reason goes when the file can be kept again.
	record(t, s, "/workspace/notes.txt", "no key", SourceSave)
	if _, skip, _ := s.List(ctx, testWS, "/workspace/notes.txt", 0); skip != "" {
		t.Fatalf("still skipped: %q", skip)
	}
	raw, err := os.ReadFile(filepath.Join(filepath.Dir(s.blobs), historyDBName))
	if err != nil || bytes.Contains(raw, []byte("TOKEN=1")) {
		t.Fatalf("secret in the database, or %v", err)
	}
}

func TestVersionsBelongToTheirWorkspace(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	const path = "/workspace/a.go"
	v := record(t, s, path, "mine", SourceSave)
	if _, _, err := s.Get(ctx, "ssh_other", v.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another workspace read the version: %v", err)
	}
	if got := contents(t, s, "ssh_other", path); len(got) != 0 {
		t.Fatalf("another workspace lists %q", got)
	}
	if _, _, err := s.Record(ctx, NewVersion{Workspace: "ssh_other", Path: path, Content: []byte("mine"), Source: SourceSave}); err != nil {
		t.Fatal(err)
	}
	if err := s.PurgeWorkspace(ctx, "ssh_other"); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, path, "mine") // the shared content survived
	if ids, err := s.Workspaces(ctx); err != nil || !slices.Equal(ids, []string{testWS}) {
		t.Fatalf("workspaces %q, %v", ids, err)
	}
	if n, err := s.ClearVersions(ctx, testWS, path); err != nil || n != 1 || blobFiles(t, s) != 0 {
		t.Fatalf("cleared %d, %v, %d files left", n, err, blobFiles(t, s))
	}
}

func TestVersionLimits(t *testing.T) {
	s, clock := openTestStore(t, t.TempDir())
	ctx := context.Background()
	s.limits.VersionsPerFile = 5
	for i := range 12 {
		record(t, s, "/workspace/a.go", fmt.Sprint("agent ", i), SourceAgent)
	}
	wantContents(t, s, "/workspace/a.go", "agent 11", "agent 10", "agent 9", "agent 8", "agent 7")
	if n := blobFiles(t, s); n != 5 {
		t.Fatalf("%d content files for 5 versions", n)
	}

	record(t, s, "/workspace/gone.go", "deleted file", SourceSave)
	if err := s.MarkDeleted(ctx, testWS, "/workspace/gone.go"); err != nil {
		t.Fatal(err)
	}
	clock.advance(31 * 24 * time.Hour)
	record(t, s, "/workspace/b.go", "young", SourceSave)
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, "/workspace/a.go", "agent 11") // the newest one of a file stays
	wantContents(t, s, "/workspace/b.go", "young")
	wantContents(t, s, "/workspace/gone.go") // not that of a deleted file
	if n := blobFiles(t, s); n != 2 {
		t.Fatalf("%d content files left, want 2", n)
	}
}

// noise does not compress, so that sizes on disk are predictable.
func noise(size int, seed uint64) string {
	const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"
	r := rand.New(rand.NewPCG(seed, 1))
	var b strings.Builder
	for range size {
		b.WriteByte(letters[r.IntN(len(letters))])
	}
	return b.String()
}

func TestWorkspaceSizeHoldsUnderAFlood(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	s.limits.WorkspaceBytes = 200 << 10
	disk := func() (sum int64) {
		if err := s.db.QueryRow(`SELECT COALESCE(SUM(stored), 0) FROM blobs`).Scan(&sum); err != nil {
			t.Fatal(err)
		}
		return sum
	}
	// 20 files, each written 10 times.
	for round := range 10 {
		for file := range 20 {
			record(t, s, fmt.Sprintf("/workspace/f%02d.txt", file), noise(4<<10, uint64(round*100+file)), SourceAgent)
			if used := disk(); used > s.limits.WorkspaceBytes {
				t.Fatalf("round %d, file %d: %d bytes on disk", round, file, used)
			}
		}
	}
	for file := range 20 {
		path := fmt.Sprintf("/workspace/f%02d.txt", file)
		if got := contents(t, s, testWS, path); len(got) == 0 || got[0] != noise(4<<10, uint64(900+file)) {
			t.Fatalf("%s lost its newest version", path)
		}
	}
	// More files than the limit holds at all: the oldest ones go, the limit stands.
	for file := range 80 {
		record(t, s, fmt.Sprintf("/workspace/new%02d.txt", file), noise(4<<10, uint64(5000+file)), SourceAgent)
	}
	if used := disk(); used > s.limits.WorkspaceBytes {
		t.Fatalf("%d bytes on disk", used)
	}
	if got := contents(t, s, testWS, "/workspace/new79.txt"); len(got) != 1 {
		t.Fatalf("the last file has %d versions", len(got))
	}
}

func TestRenameMovesTheHistory(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	record(t, s, "/workspace/src/a.go", "a", SourceSave)
	record(t, s, "/workspace/src/deep/ä b.go", "b", SourceSave)
	record(t, s, "/workspace/src2/a.go", "other folder", SourceSave)
	record(t, s, "/workspace/src/config.txt", "harmless name", SourceSave)
	if _, skip, _ := s.Record(ctx, NewVersion{Workspace: testWS, Path: "/workspace/src/logo.png", Content: []byte{0}, Source: SourceSave}); skip != SkipBinary {
		t.Fatal(skip)
	}
	if err := s.RenamePath(ctx, testWS, "/workspace/src", "/workspace/lib"); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, "/workspace/src/a.go")
	wantContents(t, s, "/workspace/lib/a.go", "a")
	wantContents(t, s, "/workspace/lib/deep/ä b.go", "b")
	wantContents(t, s, "/workspace/src2/a.go", "other folder")
	if _, skip, _ := s.List(ctx, testWS, "/workspace/lib/logo.png", 0); skip != SkipBinary {
		t.Fatalf("skip reason not moved: %q", skip)
	}

	// A file that replaces another one brings its versions on top, and the next save does
	// not merge into the version of the replaced file.
	record(t, s, "/workspace/target.go", "replaced", SourceSave)
	if err := s.RenamePath(ctx, testWS, "/workspace/lib/a.go", "/workspace/target.go"); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, "/workspace/target.go", "a", "replaced")
	record(t, s, "/workspace/target.go", "a2", SourceSave)
	wantContents(t, s, "/workspace/target.go", "a2", "replaced")

	if err := s.RenamePath(ctx, testWS, "/workspace/lib/config.txt", "/workspace/lib/.env"); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, "/workspace/lib/.env")
}

func TestBlobsAreCompleteOrNotServed(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	ctx := context.Background()
	inline := record(t, s, "/workspace/inline.go", "in the database", SourceSave)
	if _, err := s.db.Exec(`UPDATE contents SET data = substr(data, 1, 9)`); err != nil {
		t.Fatal(err)
	}
	if _, content, err := s.Get(ctx, testWS, inline.ID); !errors.Is(err, ErrBlobDamaged) || content != nil {
		t.Fatalf("%q, %v", content, err)
	}
	if _, err := s.ClearVersions(ctx, testWS, ""); err != nil {
		t.Fatal(err)
	}
	s.inline = 0 // the rest is about files
	v := record(t, s, "/workspace/a.go", "content", SourceSave)
	kept := record(t, s, "/workspace/b.go", "kept", SourceSave)
	file := s.blobPath(v.SHA)
	whole, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	for name, damaged := range map[string][]byte{"half": whole[:len(whole)/2], "empty": {}, "changed": append(slices.Clone(whole[:len(whole)-1]), whole[len(whole)-1]^1)} {
		if err := os.WriteFile(file, damaged, 0o600); err != nil {
			t.Fatal(err)
		}
		if _, content, err := s.Get(ctx, testWS, v.ID); !errors.Is(err, ErrBlobDamaged) || content != nil {
			t.Fatalf("%s file: %q, %v", name, content, err)
		}
	}
	if err := os.WriteFile(file, whole[:5], 0o600); err != nil {
		t.Fatal(err)
	}
	// Saving the same content again repairs a file of the wrong size.
	record(t, s, "/workspace/c.go", "content", SourceSave)
	wantContents(t, s, "/workspace/a.go", "content")
	if _, err := s.GetBlob(ctx, "../../../etc/passwd"); !errors.Is(err, ErrBlobNotFound) {
		t.Fatal(err)
	}

	// What a crash leaves: a content file without a row, a temporary file, a row without a file.
	stray := s.blobPath(SHA256([]byte("stray")))
	temporary := filepath.Join(s.blobs, ".aurago-publish-1")
	for _, path := range []string{stray, temporary} {
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		old := time.Now().Add(-2 * time.Hour)
		if err := os.Chtimes(path, old, old); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Remove(file); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	s, _ = openTestStore(t, dir)
	if !s.PruneDue() || s.PruneDue() {
		t.Fatal("the first prune after the start must be due, once")
	}
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, "/workspace/a.go")
	if _, content, err := s.Get(ctx, testWS, kept.ID); err != nil || string(content) != "kept" {
		t.Fatalf("%q, %v", content, err)
	}
	if n := blobFiles(t, s); n != 1 {
		t.Fatalf("%d content files left, want 1", n)
	}
}

// A database that is damaged while AuraGo is off. The history starts anew, and what was in
// it stays complete in one folder: the first prune would remove contents without a row.
func TestDamagedDatabaseIsSetAsideWithItsContents(t *testing.T) {
	for name, at := range map[string]int{"header": 0, "a page behind it": 4096} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			s, _ := openTestStore(t, dir)
			s.inline = 0
			for i := range 3 {
				record(t, s, fmt.Sprintf("/workspace/%d.txt", i), fmt.Sprint("content ", i), SourceSave)
			}
			if err := s.Close(); err != nil {
				t.Fatal(err)
			}
			path := filepath.Join(dir, historyDBName)
			data, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			copy(data[at:], bytes.Repeat([]byte("Z"), 100))
			if err := os.WriteFile(path, data, 0o600); err != nil {
				t.Fatal(err)
			}
			if s, err = Open(dir, slog.New(slog.DiscardHandler)); err != nil {
				t.Fatalf("open after the damage: %v", err)
			}
			defer s.Close()
			record(t, s, "/workspace/new.txt", "new", SourceSave)
			if err := s.Prune(context.Background()); err != nil {
				t.Fatal(err)
			}
			wantContents(t, s, "/workspace/new.txt", "new")
			wantContents(t, s, "/workspace/0.txt")
			folders, err := filepath.Glob(filepath.Join(dir, historyDBName+".corrupt-*"))
			if err != nil || len(folders) != 1 {
				t.Fatalf("set aside in %q, %v", folders, err)
			}
			if saved, err := os.ReadFile(filepath.Join(folders[0], historyDBName)); err != nil || !bytes.Equal(saved, data) {
				t.Fatalf("the damaged database was changed, or %v", err)
			}
			for i := range 3 {
				sha := SHA256([]byte(fmt.Sprint("content ", i)))
				packed, err := os.ReadFile(filepath.Join(folders[0], blobDirName, sha[:2], sha+blobSuffix))
				if err != nil {
					t.Fatal(err)
				}
				if content, err := decompress(packed, 9); err != nil || string(content) != fmt.Sprint("content ", i) {
					t.Fatalf("%q, %v", content, err)
				}
			}
		})
	}
}

func TestConcurrentSavesNeverLoseSharedContent(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	stop := make(chan struct{})
	var pruning, saving sync.WaitGroup
	pruning.Go(func() {
		for {
			select {
			case <-stop:
				return
			default:
				if err := s.Prune(ctx); err != nil {
					t.Error(err)
					return
				}
			}
		}
	})
	// All workers write the same few contents and delete them again, so contents lose
	// their last reference while another worker is about to use them.
	for worker := range 6 {
		saving.Go(func() {
			ws := fmt.Sprintf("ssh_%d", worker)
			for round := range 25 {
				content := fmt.Sprint("shared ", round%3)
				v, _, err := s.Record(ctx, NewVersion{Workspace: ws, Path: "/workspace/a.go", Content: []byte(content), Source: SourceAgent})
				if err != nil {
					t.Error(err)
					return
				}
				if _, got, err := s.Get(ctx, ws, v.ID); err != nil || string(got) != content {
					t.Errorf("worker %d, round %d: %q, %v", worker, round, got, err)
					return
				}
				if round%2 == 0 {
					if _, err := s.ClearVersions(ctx, ws, ""); err != nil {
						t.Error(err)
						return
					}
				}
			}
		})
	}
	saving.Wait()
	close(stop)
	pruning.Wait()
}

func TestPutBlobKeepsContentForItsCaller(t *testing.T) {
	s, clock := openTestStore(t, t.TempDir())
	ctx := context.Background()
	sha, err := s.PutBlob(ctx, []byte("loose"))
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	if got, err := s.GetBlob(ctx, sha); err != nil || string(got) != "loose" {
		t.Fatalf("%q, %v", got, err)
	}
	clock.advance(putBlobGrace + time.Minute)
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetBlob(ctx, sha); !errors.Is(err, ErrBlobNotFound) {
		t.Fatalf("unused content stayed: %v", err)
	}
}

func TestStoreFilesArePrivate(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows protects the folder with an access list, not with modes")
	}
	dir := filepath.Join(t.TempDir(), "code_studio")
	s, _ := openTestStore(t, dir)
	record(t, s, "/workspace/a.go", "content", SourceSave)
	err := filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		want := fs.FileMode(0o600)
		if entry.IsDir() {
			want = 0o700
		}
		if info.Mode().Perm() != want {
			t.Errorf("%s has mode %v", path, info.Mode().Perm())
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}
