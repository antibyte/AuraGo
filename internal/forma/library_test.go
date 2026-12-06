package forma

import (
	"bytes"
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestFormaLibraryRevisions(t *testing.T) {
	ctx := t.Context()
	engine := testEngine(t)
	first := "part = box(1, 1, 1)"
	build, err := engine.Build(ctx, first)
	if err != nil {
		t.Fatal(err)
	}
	second := "part = box(2, 1, 1)"
	next, err := engine.Build(ctx, second)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "forma.db")
	lib, err := OpenLibrary(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = lib.Close() })
	const owner = "owner"
	saved, err := lib.Save(ctx, owner, SaveRequest{Name: "Pièce", Source: first, Build: build})
	if err != nil || saved.Revision != 1 || saved.ID == "" {
		t.Fatalf("create revision: %d, %v", saved.Revision, err)
	}
	if _, err := lib.Get(ctx, "another-owner", saved.ID, 1); !errors.Is(err, ErrNotFound) {
		t.Fatalf("foreign revision read: %v", err)
	}
	if _, err := lib.Save(ctx, owner, SaveRequest{Name: "Wrong build", Source: second, Build: build}); !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("mismatched source saved: %v", err)
	}

	peer, err := OpenLibrary(path)
	if err != nil {
		t.Fatal(err)
	}
	defer peer.Close()
	results := make(chan error, 2)
	for _, connection := range []*Library{lib, peer} {
		go func() {
			_, err := connection.Save(ctx, owner, SaveRequest{
				ID: saved.ID, ExpectedRevision: 1, Source: second, Build: next,
			})
			results <- err
		}()
	}
	var succeeded, conflicted int
	for range 2 {
		switch err := <-results; {
		case err == nil:
			succeeded++
		case errors.Is(err, ErrConflict):
			conflicted++
		default:
			t.Fatal(err)
		}
	}
	if succeeded != 1 || conflicted != 1 {
		t.Fatalf("CAS advanced %d times, conflicts %d", succeeded, conflicted)
	}

	restored, err := peer.Restore(ctx, owner, saved.ID, 1, 2)
	if err != nil || restored.Revision != 3 || restored.Source != first || !bytes.Equal(restored.GLB, build.GLB) {
		t.Fatalf("restore immutable build: revision %d, %v", restored.Revision, err)
	}
	renamed, err := lib.Rename(ctx, owner, saved.ID, "Pièce révisée", 3)
	if err != nil || renamed.Revision != 4 {
		t.Fatalf("rename revision: %d, %v", renamed.Revision, err)
	}
	listed, err := peer.List(ctx, owner, "PIÈCE", 0, 0)
	if err != nil || len(listed) != 1 || listed[0].Name != renamed.Name {
		t.Fatalf("list current models: %+v, %v", listed, err)
	}
	history, err := peer.History(ctx, owner, saved.ID)
	if err != nil || len(history) != 4 || history[0].Revision != 4 || history[3].Revision != 1 {
		t.Fatalf("history: %+v, %v", history, err)
	}

	_, err = lib.db.ExecContext(ctx, `CREATE TRIGGER reject_test_revision BEFORE INSERT ON forma_revisions
		BEGIN SELECT RAISE(ABORT, 'test write failure'); END`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := lib.Save(ctx, owner, SaveRequest{
		ID: saved.ID, ExpectedRevision: 4, Source: second, Build: next,
	}); err == nil {
		t.Fatal("injected partial write succeeded")
	}
	var staged int
	if err := lib.db.QueryRowContext(ctx, "SELECT COUNT(*) FROM forma_builds WHERE build_revision=5").Scan(&staged); err != nil || staged != 0 {
		t.Fatalf("failed transaction leaked a build: %d, %v", staged, err)
	}

	png, err := peer.Thumbnail(ctx, owner, saved.ID, 0)
	if err != nil || !bytes.Equal(png, build.PNG) {
		t.Fatalf("thumbnail should equal the restored preview: %v", err)
	}
	if _, err := lib.db.ExecContext(ctx, "UPDATE forma_builds SET source = source || ' ' WHERE build_revision=1"); err != nil {
		t.Fatal(err)
	}
	if _, err := peer.Get(ctx, owner, saved.ID, 0); err == nil || !strings.Contains(err.Error(), "checksum") {
		t.Fatalf("tampered source served: %v", err)
	}

	if err := peer.Delete(ctx, owner, saved.ID, 3); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale delete accepted: %v", err)
	}
	if err := lib.Delete(ctx, owner, saved.ID, 4); err != nil {
		t.Fatal(err)
	}
	if _, err := peer.Get(ctx, owner, saved.ID, 1); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deleted history still available: %v", err)
	}
}
