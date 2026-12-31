package desktop

import (
	"bytes"
	"encoding/json"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"aurago/internal/webassets"
)

// UnchangedBundled reports which workspace files a backup can leave out,
// because the desktop seeds them again with the same content: files of bundled
// pets, each on its own, and NASSCAD only when its whole folder is unchanged,
// since an existing index.html stops the seeding. Without the shipped assets,
// or on any doubt, a file counts as changed. The function is not safe for
// concurrent use and remembers the NASSCAD result.
func UnchangedBundled(workspace string) func(rel string) (bool, error) {
	return unchangedBundled(bundledMatcher{workspace: workspace})
}

// UnchangedBundledQuick is UnchangedBundled by file size alone, for estimates:
// it reads neither the workspace files nor the shipped assets completely.
func UnchangedBundledQuick(workspace string) func(rel string) (bool, error) {
	return unchangedBundled(bundledMatcher{workspace: workspace, sizesOnly: true})
}

type bundledMatcher struct {
	workspace string
	sizesOnly bool
}

func unchangedBundled(m bundledMatcher) func(rel string) (bool, error) {
	pets := map[string]bundledPet{}
	for _, pet := range bundledDefaultPets() {
		pets[pet.Manifest.ID] = pet
	}
	var nasscad *bool
	return func(rel string) (bool, error) {
		if below, ok := strings.CutPrefix(rel, petsDirName+"/"); ok {
			id, name, _ := strings.Cut(below, "/")
			pet, known := pets[id]
			switch {
			case !known:
				return false, nil
			case name == "pet.json":
				manifest, err := json.MarshalIndent(pet.Manifest, "", "  ")
				return err == nil && m.sameAsBytes(rel, manifest), nil
			case name == "spritesheet.webp":
				return m.sameAsAsset(rel, petAssets, "pets_assets/"+id+"/"+name), nil
			}
			return false, nil
		}
		if strings.HasPrefix(rel, nasscadDefaultDir+"/") {
			if nasscad == nil {
				same := m.unchangedNasscad()
				nasscad = &same
			}
			return *nasscad, nil
		}
		return false, nil
	}
}

// openRegular opens a workspace file that is no link.
func openRegular(workspace, rel string) (*os.File, int64) {
	root, err := os.OpenRoot(workspace)
	if err != nil {
		return nil, 0
	}
	defer root.Close()
	before, err := root.Lstat(filepath.FromSlash(rel))
	if err != nil || !before.Mode().IsRegular() {
		return nil, 0
	}
	file, err := root.Open(filepath.FromSlash(rel))
	if err != nil {
		return nil, 0
	}
	return file, before.Size()
}

func (m bundledMatcher) sameAsBytes(rel string, want []byte) bool {
	if m.sizesOnly {
		return m.sameSize(rel, int64(len(want)))
	}
	file, size := openRegular(m.workspace, rel)
	if file == nil {
		return false
	}
	defer file.Close()
	if size != int64(len(want)) {
		return false
	}
	got, err := io.ReadAll(io.LimitReader(file, size+1))
	return err == nil && bytes.Equal(got, want)
}

func (m bundledMatcher) sameSize(rel string, want int64) bool {
	file, size := openRegular(m.workspace, rel)
	if file == nil {
		return false
	}
	file.Close()
	return size == want
}

// sameAsAsset compares with the content the desktop seeds.
func (m bundledMatcher) sameAsAsset(rel string, assets webassets.Files, asset string) bool {
	if m.sizesOnly {
		info, err := fs.Stat(assets.FS, asset)
		return err == nil && m.sameSize(rel, info.Size())
	}
	want, err := assets.ReadFile(asset)
	return err == nil && m.sameAsBytes(rel, want)
}

// nasscadPageSize is the size of the seeded NASSCAD entry page, built once.
var nasscadPageSize = sync.OnceValues(func() (int64, error) {
	page, err := shippedNasscadPage()
	return int64(len(page)), err
})

func shippedNasscadPage() ([]byte, error) {
	index, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/index.html")
	if err != nil {
		return nil, err
	}
	return buildMonolithicNasscadHTML(index, bundledAppAssets, "bundled_apps/nasscad")
}

// unchangedNasscad reports whether Apps/nasscad and its upgrade folders hold
// nothing but the files of the shipped version.
func (m bundledMatcher) unchangedNasscad() bool {
	root, err := os.OpenRoot(m.workspace)
	if err != nil {
		return false
	}
	defer root.Close()
	var monolith []byte
	entries := 0
	err = fs.WalkDir(root.FS(), nasscadDefaultDir, func(rel string, d fs.DirEntry, err error) error {
		switch {
		case err != nil:
			return err
		case d.IsDir():
			return nil
		case !d.Type().IsRegular(), path.Dir(rel) != nasscadDefaultDir && !isNasscadUpgradeDir(path.Dir(rel)):
			return fs.ErrInvalid
		}
		name := path.Base(rel)
		if name == "index.html" {
			if m.sizesOnly {
				if size, err := nasscadPageSize(); err != nil || !m.sameSize(rel, size) {
					return fs.ErrInvalid
				}
			} else {
				if monolith == nil {
					if monolith, err = shippedNasscadPage(); err != nil {
						return err
					}
				}
				if !m.sameAsBytes(rel, monolith) {
					return fs.ErrInvalid
				}
			}
			entries++
			return nil
		}
		if !slices.Contains(nasscadRuntimeAssets, name) || !m.sameAsAsset(rel, bundledAppAssets, "bundled_apps/nasscad/"+name) {
			return fs.ErrInvalid
		}
		return nil
	})
	return err == nil && entries > 0
}
