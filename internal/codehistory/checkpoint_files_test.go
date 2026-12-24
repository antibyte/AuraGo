package codehistory

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"testing"

	"aurago/internal/dbutil"
)

func after(t *testing.T, s *Store, id, path string, f AfterFile) {
	t.Helper()
	if err := s.RecordAfter(context.Background(), testWS, id, path, f); err != nil {
		t.Fatalf("%s: %v", path, err)
	}
}

func checkpointFiles(t *testing.T, s *Store, id string) (Checkpoint, map[string]CheckpointFile) {
	t.Helper()
	c, err := s.Checkpoint(context.Background(), testWS, id)
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]CheckpointFile{}
	for _, f := range c.Files {
		files[f.Path] = f
	}
	return c, files
}

func checkpointBytes(t *testing.T, s *Store, id string) (used int64) {
	t.Helper()
	if err := s.db.QueryRow(`SELECT bytes FROM checkpoints WHERE id = ?`, id).Scan(&used); err != nil {
		t.Fatal(err)
	}
	return used
}

// A turn that takes its own change back starts anew: what somebody else writes then counts
// as the state before the next change.
func TestCheckpointForgetsAFile(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/a", Existed: true, Content: []byte("first")})
	after(t, s, id, "/workspace/a", AfterFile{Exists: true, Content: []byte("agent")})
	for range 2 {
		if err := s.ForgetFile(ctx, testWS, id, "/workspace/a"); err != nil {
			t.Fatal(err)
		}
	}
	if _, files := checkpointFiles(t, s, id); len(files) != 0 || checkpointBytes(t, s, id) != 0 || blobFiles(t, s) != 0 {
		t.Fatalf("%+v, %d bytes, %d contents", files, checkpointBytes(t, s, id), blobFiles(t, s))
	}
	before(t, s, id, BeforeFile{Path: "/workspace/a", Existed: true, Content: []byte("second")})
	after(t, s, id, "/workspace/a", AfterFile{Exists: true, Content: []byte("agent")})
	if _, files := checkpointFiles(t, s, id); files["/workspace/a"].BeforeSHA != SHA256([]byte("second")) {
		t.Fatalf("%+v", files)
	}
	if err := s.ForgetFile(ctx, "another", id, "/workspace/a"); !errors.Is(err, ErrNotFound) {
		t.Errorf("another workspace: %v", err)
	}
	if _, err := s.Seal(ctx, testWS, id, nil); err != nil {
		t.Fatal(err)
	}
	if err := s.ForgetFile(ctx, testWS, id, "/workspace/a"); !errors.Is(err, ErrCheckpointSealed) {
		t.Errorf("a sealed checkpoint forgot a file: %v", err)
	}
}

// A large file that has replaced another one is still there and can go back.
func TestCheckpointKnowsTheLastCopy(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/big", Existed: true, Omitted: true, Size: 9 << 20, Carried: true})
	after(t, s, id, "/workspace/big", AfterFile{})
	before(t, s, id, BeforeFile{Path: "/workspace/small", Existed: true, Content: []byte("small")})
	after(t, s, id, "/workspace/small", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, Modified: 7, From: "/workspace/big", Carried: true})
	c, files := checkpointFiles(t, s, id)
	if big, small := files["/workspace/big"], files["/workspace/small"]; !big.Restorable || !small.Restorable || small.Kind != FileModified || !small.Carried || c.Truncated {
		t.Errorf("%+v\n%+v", big, small)
	}
	// If both look the same, an undo could not tell what it finds in the old place.
	before(t, s, id, BeforeFile{Path: "/workspace/part1", Existed: true, Omitted: true, Size: 9 << 20, Carried: true})
	before(t, s, id, BeforeFile{Path: "/workspace/part2", Existed: true, Omitted: true, Size: 9 << 20, Carried: true})
	before(t, s, id, BeforeFile{Path: "/workspace/new", From: "/workspace/part1"})
	after(t, s, id, "/workspace/part1", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, Modified: 5, From: "/workspace/part2", Carried: true})
	after(t, s, id, "/workspace/part2", AfterFile{})
	after(t, s, id, "/workspace/new", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, Modified: 5, From: "/workspace/part1", Carried: true})
	if _, files = checkpointFiles(t, s, id); files["/workspace/part1"].Restorable || files["/workspace/new"].Restorable || !files["/workspace/part2"].Restorable {
		t.Errorf("%+v", files)
	}
	after(t, s, id, "/workspace/part1", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, Modified: 6, From: "/workspace/part2", Carried: true})
	if _, files = checkpointFiles(t, s, id); !files["/workspace/part1"].Restorable || !files["/workspace/new"].Restorable || !files["/workspace/part2"].Restorable {
		t.Errorf("%+v", files)
	}
	// A large file that only got other permissions has its content itself.
	before(t, s, id, BeforeFile{Path: "/workspace/run", Existed: true, Omitted: true, Size: 9 << 20, Mode: 0o644, Carried: true})
	after(t, s, id, "/workspace/run", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, Mode: 0o755, Modified: 5, From: "/workspace/run", Carried: true})
	if c, files = checkpointFiles(t, s, id); !files["/workspace/run"].Restorable || files["/workspace/run"].Kind != FileModified || c.Truncated || c.FileCount != 6 {
		t.Errorf("%d files, %+v", c.FileCount, files["/workspace/run"])
	}
	// One that was moved to where a folder was counts once, like every other move.
	before(t, s, id, BeforeFile{Path: "/workspace/x", Existed: true, Content: []byte("x")})
	after(t, s, id, "/workspace/x", AfterFile{})
	before(t, s, id, BeforeFile{Path: "/workspace/dir", Existed: true, Type: TypeFolder})
	after(t, s, id, "/workspace/dir", AfterFile{Exists: true, Content: []byte("x"), From: "/workspace/x", Carried: true})
	if c, files = checkpointFiles(t, s, id); c.FileCount != 7 || files["/workspace/dir"].Kind != FileMoved || !files["/workspace/dir"].Restorable {
		t.Errorf("%d files, %+v", c.FileCount, files["/workspace/dir"])
	}
}

func TestCheckpointResultsDuringTheTurn(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	id := newTestCheckpoint(t, s)
	if err := s.NameCheckpoint(ctx, testWS, id, NewCheckpoint{Turn: "conversation", Label: "Split the parser"}); err != nil {
		t.Fatal(err)
	}
	before(t, s, id, BeforeFile{Path: "/workspace/a", Existed: true, Mode: 0o644, Content: []byte("before")})
	after(t, s, id, "/workspace/a", AfterFile{Exists: true, Mode: 0o644, Content: []byte("the first result")})
	after(t, s, id, "/workspace/a", AfterFile{Exists: true, Mode: 0o644, Content: []byte("second")})
	if _, files := checkpointFiles(t, s, id); files["/workspace/a"].AfterSHA != SHA256([]byte("second")) || files["/workspace/a"].Kind != FileModified {
		t.Fatalf("%+v", files)
	}
	if used := checkpointBytes(t, s, id); used != 12 || blobFiles(t, s) != 2 {
		t.Fatalf("%d bytes and %d contents: the first result is still there", used, blobFiles(t, s))
	}

	// The content is still known by its hash when only something else changed.
	after(t, s, id, "/workspace/a", AfterFile{Exists: true, Mode: 0o600, Omitted: true, SHA: SHA256([]byte("second")), Size: 6})
	if _, files := checkpointFiles(t, s, id); !files["/workspace/a"].AfterKept || files["/workspace/a"].ModeAfter != 0o600 || checkpointBytes(t, s, id) != 12 {
		t.Fatalf("%+v", files)
	}

	before(t, s, id, BeforeFile{Path: "/workspace/run.sh", Existed: true, Mode: 0o644, Content: []byte("x")})
	after(t, s, id, "/workspace/run.sh", AfterFile{Exists: true, Mode: 0o755, Content: []byte("x")})
	before(t, s, id, BeforeFile{Path: "/workspace/link", Existed: true, Type: TypeLink, Content: []byte("a")})
	after(t, s, id, "/workspace/link", AfterFile{Exists: true, Type: TypeLink, Content: []byte("b")})
	before(t, s, id, BeforeFile{Path: "/workspace/new"})
	after(t, s, id, "/workspace/new", AfterFile{Exists: true, Type: TypeFolder, Mode: 0o755})
	before(t, s, id, BeforeFile{Path: "/workspace/old", Existed: true, Type: TypeFolder, Mode: 0o755})
	after(t, s, id, "/workspace/old", AfterFile{})
	before(t, s, id, BeforeFile{Path: "/workspace/swap", Existed: true, Content: []byte("file")})
	after(t, s, id, "/workspace/swap", AfterFile{Exists: true, Type: TypeFolder})
	before(t, s, id, BeforeFile{Path: "/workspace/mixed", Existed: true, Content: []byte("same")})
	after(t, s, id, "/workspace/mixed", AfterFile{Exists: true, Content: []byte("same"), Mixed: true})
	// A large file that was only moved can be brought back although nothing keeps it.
	before(t, s, id, BeforeFile{Path: "/workspace/big", Existed: true, Omitted: true, Size: 9 << 20, Carried: true})
	after(t, s, id, "/workspace/big", AfterFile{})
	before(t, s, id, BeforeFile{Path: "/workspace/moved", From: "/workspace/big"})
	after(t, s, id, "/workspace/moved", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, Modified: 77, From: "/workspace/big", Carried: true})
	// Back to what it was.
	before(t, s, id, BeforeFile{Path: "/workspace/same", Existed: true, Mode: 0o600, Content: []byte("same")})
	after(t, s, id, "/workspace/same", AfterFile{Exists: true, Mode: 0o600, Content: []byte("other")})
	after(t, s, id, "/workspace/same", AfterFile{Exists: true, Mode: 0o600, Content: []byte("same")})

	c, files := checkpointFiles(t, s, id)
	want := map[string]FileKind{"/workspace/a": FileModified, "/workspace/run.sh": FileModified, "/workspace/link": FileModified,
		"/workspace/new": FileCreated, "/workspace/old": FileDeleted, "/workspace/swap": FileDeleted, "/workspace/mixed": FileModified,
		"/workspace/big": FileDeleted, "/workspace/moved": FileMoved}
	if len(files) != len(want) || c.Truncated || c.Label != "Split the parser" || c.Turn != "conversation" {
		t.Fatalf("%+v", c)
	}
	for path, kind := range want {
		if f := files[path]; f.Kind != kind || !f.Restorable || !f.AfterKnown || f.FolderOnly() != (path == "/workspace/new" || path == "/workspace/old") {
			t.Errorf("%s: %+v, want %s", path, f, kind)
		}
	}
	if f := files["/workspace/moved"]; f.From != "/workspace/big" || !f.Carried || f.ModifiedAfter != 77 || f.SizeAfter != 9<<20 {
		t.Errorf("%+v", f)
	}
	if !files["/workspace/mixed"].Mixed || files["/workspace/run.sh"].ModeAfter != 0o755 {
		t.Errorf("%+v %+v", files["/workspace/mixed"], files["/workspace/run.sh"])
	}
	if c.FileCount != 6 { // without the two folders, and with one entry for the move
		t.Errorf("%d files", c.FileCount)
	}
	if list, err := s.Checkpoints(ctx, testWS, "", 0); err != nil || list[0].FileCount != 6 {
		t.Errorf("%+v, %v", list, err)
	}

	if err := s.MarkTruncated(ctx, testWS, id, 3); err != nil {
		t.Fatal(err)
	}
	c, err := s.Seal(ctx, testWS, id, func(context.Context, string) (AfterFile, error) {
		t.Error("asked for a file whose result is known")
		return AfterFile{}, errors.New("unknown")
	})
	if err != nil || c.Interrupted || !c.Truncated || c.Unlisted != 3 {
		t.Fatalf("%+v, %v", c, err)
	}
	if err := s.RecordAfter(ctx, testWS, id, "/workspace/a", AfterFile{}); !errors.Is(err, ErrCheckpointSealed) {
		t.Fatalf("a sealed checkpoint took a result: %v", err)
	}
	restored := []string{}
	for path := range files {
		if path != "/workspace/big" {
			restored = append(restored, path)
		}
	}
	for state, paths := range map[CheckpointState][]string{CheckpointSealed: restored, CheckpointRestored: {"/workspace/big"}} {
		if state == CheckpointRestored {
			paths = append(paths, restored...)
		}
		if err := s.MarkRestored(ctx, testWS, id, paths); err != nil {
			t.Fatal(err)
		}
		if state == CheckpointRestored {
			if c, _ := s.Checkpoint(ctx, testWS, id); c.State != state {
				t.Fatalf("state %s after all files", c.State)
			}
			break
		}
		if c, _ := s.Checkpoint(ctx, testWS, id); c.State != state {
			t.Fatalf("state %s without the moved file", c.State)
		}
	}
	if err := s.DeleteCheckpoint(ctx, testWS, id); err != nil || blobFiles(t, s) != 0 {
		t.Fatalf("%v, %d contents left", err, blobFiles(t, s))
	}
}

// Undoing a move must not delete the only copy of a file.
func TestCheckpointKeepsTheLastCopy(t *testing.T) {
	s, _ := openTestStore(t, t.TempDir())
	ctx := context.Background()
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/big", Existed: true, Omitted: true, Size: 9 << 20, Carried: true})
	after(t, s, id, "/workspace/big", AfterFile{})
	before(t, s, id, BeforeFile{Path: "/workspace/moved", From: "/workspace/big"})
	after(t, s, id, "/workspace/moved", AfterFile{Exists: true, Omitted: true, Size: 9 << 20, From: "/workspace/big", Carried: true})
	before(t, s, id, BeforeFile{Path: "/workspace/unlisted", From: "/workspace/beyond the list"})
	after(t, s, id, "/workspace/unlisted", AfterFile{Exists: true, Content: []byte("x")})
	if _, files := checkpointFiles(t, s, id); !files["/workspace/big"].Restorable || !files["/workspace/moved"].Restorable || files["/workspace/unlisted"].Restorable {
		t.Fatalf("%+v", files)
	}
	// The turn edits the moved file: what it was before is lost.
	after(t, s, id, "/workspace/moved", AfterFile{Exists: true, Omitted: true, Size: 9<<20 + 1})
	if _, files := checkpointFiles(t, s, id); files["/workspace/big"].Restorable || files["/workspace/moved"].Restorable {
		t.Fatalf("%+v", files)
	}
	if _, err := s.Seal(ctx, testWS, id, nil); err != nil {
		t.Fatal(err)
	}
	if err := s.MarkTruncated(ctx, testWS, id, 1); err != nil { // a change after the end
		t.Fatal(err)
	}
	if c, _ := checkpointFiles(t, s, id); !c.Truncated || c.Unlisted != 1 {
		t.Fatalf("%+v", c)
	}
}

// A store from before the line counts keeps everything, and its checkpoints have none.
func TestCheckpointFilesOfTheThirdVersion(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/a", Existed: true, Content: []byte("one\n")})
	after(t, s, id, "/workspace/a", AfterFile{Exists: true, Content: []byte("two\n"), Modified: 7})
	version := record(t, s, "/workspace/b", "saved", SourceSave)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", filepath.Join(dir, historyDBName))
	if err != nil {
		t.Fatal(err)
	}
	for _, change := range []string{`ALTER TABLE checkpoint_files DROP COLUMN added`, `ALTER TABLE checkpoint_files DROP COLUMN deleted`,
		`UPDATE checkpoints SET state = 'sealed'`} {
		if _, err := db.Exec(change); err != nil {
			t.Fatal(err)
		}
	}
	if err := errors.Join(dbutil.SetUserVersion(db, 3), db.Close()); err != nil {
		t.Fatal(err)
	}
	for range 2 { // the second time there is nothing left to do
		s, _ = openTestStore(t, dir)
		c, files := checkpointFiles(t, s, id)
		f := files["/workspace/a"]
		if c.State != CheckpointSealed || len(files) != 1 || !f.Restorable || !f.AfterKept || f.ModifiedAfter != 7 || f.Added != nil || f.Deleted != nil {
			t.Fatalf("%+v", c)
		}
		if data, err := s.GetBlob(t.Context(), version.SHA); err != nil || string(data) != "saved" {
			t.Fatalf("%q, %v", data, err)
		}
		if n, err := dbutil.GetUserVersion(s.db); err != nil || n != schemaVersion {
			t.Fatalf("version %d, %v", n, err)
		}
		// A checkpoint of the new version works beside it.
		id := newTestCheckpoint(t, s)
		before(t, s, id, BeforeFile{Path: "/workspace/new"})
		c, err := s.Seal(t.Context(), testWS, id, disk(map[string]string{"/workspace/new": "1\n2\n"}))
		if err != nil || c.Files[0].Added == nil || *c.Files[0].Added != 2 {
			t.Fatalf("%+v, %v", c, err)
		}
		if err := s.Close(); err != nil {
			t.Fatal(err)
		}
	}
}

// A store of the first version keeps its checkpoints.
func TestCheckpointFilesOfTheFirstVersion(t *testing.T) {
	dir := t.TempDir()
	s, _ := openTestStore(t, dir)
	id := newTestCheckpoint(t, s)
	before(t, s, id, BeforeFile{Path: "/workspace/a", Existed: true, Content: []byte("before")})
	path := filepath.Join(dir, historyDBName)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	for _, column := range []string{"type_before", "type_after", "mode_after", "modified_after", "mixed", "carried", "added", "deleted"} {
		if _, err := db.Exec(`ALTER TABLE checkpoint_files DROP COLUMN ` + column); err != nil {
			t.Fatal(err)
		}
	}
	if err := errors.Join(dbutil.SetUserVersion(db, 1), db.Close()); err != nil {
		t.Fatal(err)
	}
	s, _ = openTestStore(t, dir)
	if c, files := checkpointFiles(t, s, id); len(files) != 1 || c.FileCount != 1 || !files["/workspace/a"].Restorable || files["/workspace/a"].TypeBefore != TypeFile {
		t.Fatalf("%+v", c)
	}
}
