package codehistory

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"testing"
	"time"
)

func newTestCheckpoint(t *testing.T, s *Store) string {
	t.Helper()
	c, err := s.CreateCheckpoint(context.Background(), testWS, NewCheckpoint{Label: "Rename the parser"})
	if err != nil || c.State != CheckpointOpen {
		t.Fatalf("%+v, %v", c, err)
	}
	return c.ID
}

func before(t *testing.T, s *Store, id string, f BeforeFile) {
	t.Helper()
	if err := s.RecordBefore(context.Background(), testWS, id, f); err != nil {
		t.Fatalf("%s: %v", f.Path, err)
	}
}

// disk answers Seal from a map; a missing file does not exist.
func disk(files map[string]string) func(context.Context, string) (AfterFile, error) {
	return func(_ context.Context, path string) (AfterFile, error) {
		content, ok := files[path]
		return AfterFile{Exists: ok, Content: []byte(content)}, nil
	}
}

func TestCheckpointFirstWriteWinsAndSeal(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	id := newTestCheckpoint(t, s)
	if err := s.ClaimCheckpoint(ctx, testWS, id); err != nil {
		t.Fatal(err)
	}
	if err := s.ClaimCheckpoint(ctx, testWS, id); !errors.Is(err, ErrCheckpointUsed) {
		t.Fatalf("second claim: %v", err)
	}
	if err := s.ClaimCheckpoint(ctx, "ssh_other", id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("claim from another workspace: %v", err)
	}
	if err := s.MarkCommands(ctx, testWS, id); err != nil {
		t.Fatal(err)
	}
	before(t, s, id, BeforeFile{Path: "/workspace/a.go", Existed: true, Mode: 0o755, Content: []byte("original")})
	before(t, s, id, BeforeFile{Path: "/workspace/a.go", Existed: true, Content: []byte("after the first write")})
	before(t, s, id, BeforeFile{Path: "/workspace/new.go"})
	before(t, s, id, BeforeFile{Path: "/workspace/gone.go", Existed: true, Content: []byte("deleted")})
	before(t, s, id, BeforeFile{Path: "/workspace/same.go", Existed: true, Content: []byte("same")})
	before(t, s, id, BeforeFile{Path: "/workspace/tmp.go"}) // created and deleted in one turn
	before(t, s, id, BeforeFile{Path: "/workspace/.env", Existed: true, Content: []byte("TOKEN=1")})
	before(t, s, id, BeforeFile{Path: "/workspace/huge.bin", Existed: true, Omitted: true, Size: 9 << 20})
	// Moved twice: the file came from old.go.
	before(t, s, id, BeforeFile{Path: "/workspace/old.go", Existed: true, Content: []byte("moved")})
	before(t, s, id, BeforeFile{Path: "/workspace/mid.go", From: "/workspace/old.go"})
	before(t, s, id, BeforeFile{Path: "/workspace/end.go", From: "/workspace/mid.go"})

	c, err := s.Seal(ctx, testWS, id, disk(map[string]string{
		"/workspace/a.go": "agent", "/workspace/new.go": "created", "/workspace/same.go": "same",
		"/workspace/.env": "TOKEN=2", "/workspace/end.go": "moved", "/workspace/huge.bin": "small now",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if c.State != CheckpointSealed || c.Interrupted || !c.Commands || !c.Truncated || !c.Claimed || c.SealedAt.IsZero() || c.Label != "Rename the parser" {
		t.Fatalf("%+v", c)
	}
	items, more, err := s.Recovery(ctx, testWS, "A.GO")
	if err != nil || more || len(items) != 1 || items[0].ID != id || items[0].Kind != "checkpoint" || items[0].Path != "/workspace/a.go" {
		t.Fatalf("recovery %+v, more %v, error %v", items, more, err)
	}
	for _, query := range []string{".env", "same.go"} {
		if items, _, err := s.Recovery(ctx, testWS, query); err != nil || len(items) != 0 {
			t.Fatalf("unexpected recovery result for %q: %+v, %v", query, items, err)
		}
	}
	files := map[string]CheckpointFile{}
	for _, f := range c.Files {
		files[f.Path] = f
	}
	want := map[string]FileKind{"/workspace/a.go": FileModified, "/workspace/new.go": FileCreated, "/workspace/gone.go": FileDeleted,
		"/workspace/.env": FileModified, "/workspace/huge.bin": FileModified, "/workspace/old.go": FileDeleted, "/workspace/end.go": FileMoved}
	if len(files) != len(want) || c.FileCount != len(want)-1 { // the moved file counts once
		t.Fatalf("files %+v", files)
	}
	for path, kind := range want {
		if f := files[path]; f.Kind != kind || !f.AfterKnown || f.Restorable != (path != "/workspace/huge.bin") {
			t.Errorf("%s: %+v, want %s", path, f, kind)
		}
	}
	a := files["/workspace/a.go"]
	if old, err := s.GetBlob(ctx, a.BeforeSHA); err != nil || string(old) != "original" || a.Mode != 0o755 {
		t.Fatalf("%q, %v, %+v", old, err, a)
	}
	if now, err := s.GetBlob(ctx, a.AfterSHA); err != nil || string(now) != "agent" || !a.AfterKept {
		t.Fatalf("%q, %v", now, err)
	}
	env := files["/workspace/.env"]
	if old, err := s.GetBlob(ctx, env.BeforeSHA); err != nil || string(old) != "TOKEN=1" || !env.Sensitive || env.AfterKept || env.AfterSHA == "" {
		t.Fatalf("%q, %v, %+v", old, err, env)
	}
	if files["/workspace/end.go"].From != "/workspace/old.go" {
		t.Fatalf("%+v", files["/workspace/end.go"])
	}
	if err := s.RecordBefore(ctx, testWS, id, BeforeFile{Path: "/workspace/late.go"}); !errors.Is(err, ErrCheckpointSealed) {
		t.Fatalf("a sealed checkpoint took a file: %v", err)
	}
	if _, err := s.Checkpoint(ctx, "ssh_other", id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("another workspace: %v", err)
	}
	if list, err := s.Checkpoints(ctx, testWS, "/workspace/a.go", 0); err != nil || len(list) != 1 || list[0].FileCount != len(want)-1 {
		t.Fatalf("%+v, %v", list, err)
	}
	if list, _ := s.Checkpoints(ctx, testWS, "/workspace/same.go", 0); len(list) != 0 {
		t.Fatal("listed for a file it did not change")
	}

	if err := s.MarkRestored(ctx, testWS, id, []string{"/workspace/a.go"}); err != nil {
		t.Fatal(err)
	}
	if c, _ := s.Checkpoint(ctx, testWS, id); c.State != CheckpointSealed {
		t.Fatalf("restored after one of several files: %s", c.State)
	}
	all := []string{}
	for path := range files {
		all = append(all, path)
	}
	if err := s.MarkRestored(ctx, testWS, id, all); err != nil {
		t.Fatal(err)
	}
	if c, _ := s.Checkpoint(ctx, testWS, id); c.State != CheckpointRestored {
		t.Fatalf("state %s", c.State)
	}
}

func TestCheckpointAndVersionShareContent(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	record(t, s, "/workspace/a.go", "shared", SourceSave)
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/a.go", Existed: true, Content: []byte("shared")})
	if _, err := s.ClearVersions(ctx, testWS, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	if got, err := s.GetBlob(ctx, SHA256([]byte("shared"))); err != nil || string(got) != "shared" {
		t.Fatalf("the checkpoint lost its content: %q, %v", got, err)
	}
	record(t, s, "/workspace/a.go", "shared", SourceSave)
	if err := s.DeleteCheckpoint(ctx, testWS, id); err != nil {
		t.Fatal(err)
	}
	wantContents(t, s, "/workspace/a.go", "shared")
	if err := s.DeleteCheckpoint(ctx, testWS, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
	if err := s.PurgeWorkspace(ctx, testWS); err != nil || blobFiles(t, s) != 0 {
		t.Fatalf("%v, %d files left", err, blobFiles(t, s))
	}
}

func TestCheckpointLimits(t *testing.T) {
	s, clock := openTestStore(t, t.TempDir())
	ctx := context.Background()
	s.limits.CheckpointFiles, s.limits.CheckpointListed = 3, 5
	s.limits.CheckpointFileBytes, s.limits.CheckpointBytes = 10, 25
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/0", Existed: true, Content: bytes.Repeat([]byte("a"), 11)})
	for i := 1; i <= 6; i++ {
		before(t, s, id, BeforeFile{Path: fmt.Sprint("/workspace/", i), Existed: true, Content: []byte(fmt.Sprint("content ", i))})
	}
	c, err := s.Checkpoint(ctx, testWS, id)
	if err != nil || !c.Truncated || c.Unlisted != 2 || len(c.Files) != 5 {
		t.Fatalf("%+v, %v", c, err)
	}
	for i, f := range c.Files { // 0 is too large, 1 and 2 fit into 25 bytes
		if f.Restorable != (i == 1 || i == 2) || f.SizeBefore == 0 {
			t.Errorf("%+v", f)
		}
	}

	s.limits.CheckpointsPerWorkspace = 3
	running := newTestCheckpoint(t, s)
	if err := s.ClaimCheckpoint(ctx, testWS, running); err != nil {
		t.Fatal(err)
	}
	for range 5 {
		newTestCheckpoint(t, s)
	}
	list, err := s.Checkpoints(ctx, testWS, "", 0)
	if err != nil || len(list) != 3 || list[2].ID != running {
		t.Fatalf("%+v, %v", list, err)
	}
	clock.advance(8 * 24 * time.Hour)
	if err := s.Prune(ctx); err != nil {
		t.Fatal(err)
	}
	if list, _ := s.Checkpoints(ctx, testWS, "", 0); len(list) != 0 || blobFiles(t, s) != 0 {
		t.Fatalf("%d checkpoints and %d content files after a week", len(list), blobFiles(t, s))
	}
}

func TestOpenCheckpointIsSealedAtStart(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	ctx := context.Background()
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/a.go", Existed: true, Content: []byte("original")})
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	s, _ = openTestStore(t, dir)
	c, err := s.Checkpoint(ctx, testWS, id)
	if err != nil || c.State != CheckpointSealed || !c.Interrupted || len(c.Files) != 1 || c.Files[0].AfterKnown || !c.Files[0].Restorable {
		t.Fatalf("%+v, %v", c, err)
	}
	// A file whose state cannot be read stays listed; the rest is completed.
	c, err = s.Seal(ctx, testWS, id, func(context.Context, string) (AfterFile, error) { return AfterFile{}, errors.New("no connection") })
	if err != nil || c.Interrupted || c.Files[0].AfterKnown {
		t.Fatalf("%+v, %v", c, err)
	}
}
