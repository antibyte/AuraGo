//go:build !windows

package server

import "io/fs"

// isServableMode reports whether neuteredFileSystem may serve a file of mode
// m: regular files only.
func isServableMode(m fs.FileMode) bool {
	return m.IsRegular()
}
