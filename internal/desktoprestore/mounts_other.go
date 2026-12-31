//go:build !unix

package desktoprestore

import (
	"io/fs"
	"path/filepath"
	"strings"

	"aurago/internal/fileutil"
)

// mountTable is empty on Windows: volume mount points are reparse points, which
// the link check already refuses.
type mountTable struct{}

func loadMounts() mountTable { return mountTable{} }

func (mountTable) isMount(string, string, fs.FileInfo) bool { return false }

// volumeKey groups folders that share free space.
func volumeKey(path string) string {
	dir := existing(path)
	if real, err := fileutil.FinalPath(dir); err == nil {
		dir = real
	}
	return strings.ToUpper(filepath.VolumeName(dir))
}
