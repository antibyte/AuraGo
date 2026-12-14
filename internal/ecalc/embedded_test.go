package ecalc

import (
	"bytes"
	"embed"
	"io/fs"
	"testing"
)

// Keep the source tree available to the loader fixtures in tests only.
//
//go:embed catalog
var catalogFS embed.FS

func TestEmbeddedCatalogMatchesSources(t *testing.T) {
	packed, err := embeddedCatalog()
	if err != nil {
		t.Fatal(err)
	}
	count := 0
	err = fs.WalkDir(catalogFS, "catalog", func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		count++
		want, err := catalogFS.ReadFile(path)
		if err != nil {
			return err
		}
		got, err := fs.ReadFile(packed, path[len("catalog/"):])
		if err != nil || !bytes.Equal(got, want) {
			t.Errorf("%s differs from the embedded catalog. Run go generate ./internal/ecalc", path)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(packed.File) != count {
		t.Fatalf("embedded catalog has %d files, want %d. Run go generate ./internal/ecalc", len(packed.File), count)
	}
}
