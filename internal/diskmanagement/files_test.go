package diskmanagement

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDiskFilesPinnedRootAndPublication(t *testing.T) {
	if !Supported() {
		t.Skip("host filesystem backend unavailable")
	}
	dir := t.TempDir()
	handle, err := os.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	proof, _, err := fileMountProof(handle)
	handle.Close()
	if err != nil {
		t.Fatal(err)
	}
	if wrong, err := OpenFiles(FileAccess{Path: dir, Proof: "wrong"}, nil); err == nil {
		wrong.Close()
		t.Fatal("opened the wrong volume")
	}
	write := true
	fs, err := OpenFiles(FileAccess{Path: dir, Proof: proof}, func(context.Context, bool) error {
		if !write {
			return ReadOnly
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	defer fs.Close()
	if err = fs.Mkdir(t.Context(), "data"); err != nil {
		t.Fatal(err)
	}
	const file = "data/text.txt"
	first, err := fs.Put(t.Context(), file, strings.NewReader("first"), "", 64)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := fs.Put(t.Context(), file, strings.NewReader("clobber"), "", 64); !errors.Is(err, os.ErrExist) {
		t.Fatalf("create-only conflict: %v", err)
	}
	write = false
	if _, err := fs.Put(t.Context(), file, strings.NewReader("revoked"), first.Version, 64); !errors.Is(err, ReadOnly) {
		t.Fatalf("publication after revocation: %v", err)
	}
	write = true
	f, err := fs.Open(t.Context(), file, first.Version, 64)
	if err != nil {
		t.Fatal(err)
	}
	data, err := io.ReadAll(f)
	f.Close()
	if err != nil || string(data) != "first" {
		t.Fatalf("opened content %q: %v", data, err)
	}
	if err = fs.Rename(t.Context(), file, "data/renamed.txt", first.Version, 64); err != nil {
		t.Fatal(err)
	}
	if err = fs.Delete(t.Context(), "data", "", 64); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(filepath.Join(dir, "data")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("deleted tree remains: %v", err)
	}
	if err = os.Symlink(t.TempDir(), filepath.Join(dir, "link")); err == nil {
		if _, err = fs.List("link"); !errors.Is(err, Protected) {
			t.Fatalf("listing followed a symlink: %v", err)
		}
	}
}

func TestDiskRelativePaths(t *testing.T) {
	for _, invalid := range []string{"../file", "a/../file", "a//b", "/root", "E:/root", `a\b`, "file:stream", ".aurago-volume-temp", "trailing."} {
		if ValidatePath(invalid) == nil {
			t.Fatalf("accepted unsafe path %q", invalid)
		}
	}
	if err := ValidatePath("Berichte/März 2026.txt"); err != nil {
		t.Fatal(err)
	}
}
