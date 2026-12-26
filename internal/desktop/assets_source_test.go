package desktop

import (
	"aurago/internal/webassets"
	"io/fs"
	"os"
	"testing"
)

// Tests opt into source fixtures; production has no source-tree fallback.
var (
	sourceAssets             = webassets.Files{FS: os.DirFS(".")}
	defaultPetSpritesheet, _ = os.ReadFile("pets_assets/openpets-default/spritesheet.webp")
)

func init() {
	bundledAppAssets = webassets.Files{FS: shortAssets{sourceAssets}}
	petAssets = bundledAppAssets
}

// shortAssets has a few words in the place of each large file. Every new workspace gets the
// bundled pets and apps, and their real content would be more than 200 MB for each test.
type shortAssets struct{ fs.FS }

func (a shortAssets) ReadFile(name string) ([]byte, error) {
	info, err := fs.Stat(a.FS, name) // a missing file is still missing
	if err != nil || info.Size() <= 64<<10 {
		return fs.ReadFile(a.FS, name)
	}
	return []byte("THREE.REVISION function nasLog"), nil // passes for the page of NASSCAD
}

// useFullAssets is for tests of the bundled files themselves. They must not run in parallel.
func useFullAssets(t *testing.T) {
	t.Helper()
	apps, pets := bundledAppAssets, petAssets
	bundledAppAssets, petAssets = sourceAssets, sourceAssets
	t.Cleanup(func() { bundledAppAssets, petAssets = apps, pets })
}
