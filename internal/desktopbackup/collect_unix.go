//go:build unix

package desktopbackup

import (
	"io/fs"
	"syscall"
)

// openFlags keeps a pipe swapped in for a file from blocking the open.
const openFlags = syscall.O_NONBLOCK

func deviceOf(info fs.FileInfo) uint64 {
	if stat, ok := info.Sys().(*syscall.Stat_t); ok {
		return uint64(stat.Dev)
	}
	return 0
}

// classify reports whether an entry is a folder, or why it is left alone:
// links, and whatever lives on another file system.
func classify(_ string, info fs.FileInfo, t *tree) (isDir bool, reason string) {
	switch {
	case info.Mode()&fs.ModeSymlink != 0:
		return false, ReasonLink
	case deviceOf(info) != t.dev:
		return info.IsDir(), ReasonMount
	}
	return info.IsDir(), ""
}

func isCloudFile(fs.FileInfo) bool { return false }
