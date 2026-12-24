//go:build !windows

package fileutil

import "path/filepath"

// FinalPath returns p with every symlink resolved.
func FinalPath(p string) (string, error) {
	return filepath.EvalSymlinks(p)
}
