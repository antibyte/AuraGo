package desktopbackup

import (
	"io/fs"
	"os"
	"strings"
	"syscall"

	"golang.org/x/sys/windows"

	"aurago/internal/fileutil"
)

const openFlags = 0

const ioReparseTagDedup = 0x80000013

func deviceOf(fs.FileInfo) uint64 { return 0 }

func attributes(info fs.FileInfo) uint32 {
	if data, ok := info.Sys().(*syscall.Win32FileAttributeData); ok {
		return data.FileAttributes
	}
	return 0
}

// reparseTag reads the tag of a reparse point; 0 when it cannot be read.
func reparseTag(abs string) uint32 {
	if len(abs) >= 248 && !strings.HasPrefix(abs, `\\`) {
		abs = `\\?\` + abs
	}
	name, err := windows.UTF16PtrFromString(abs)
	if err != nil {
		return 0
	}
	var data windows.Win32finddata
	handle, err := windows.FindFirstFile(name, &data)
	if err != nil {
		return 0
	}
	_ = windows.FindClose(handle)
	return data.Reserved0
}

// transparentTag names reparse points that are ordinary content: cloud
// folders and files (IO_REPARSE_TAG_CLOUD_*) and deduplicated files.
func transparentTag(tag uint32) bool {
	return tag&0xFFFF0FFF == 0x9000001A || tag == ioReparseTagDedup
}

// isCloudFile reports a regular file that Go shows as irregular.
func isCloudFile(info fs.FileInfo) bool {
	return info.Mode()&fs.ModeSymlink == 0 && info.Mode()&fs.ModeIrregular != 0 &&
		attributes(info)&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 &&
		attributes(info)&windows.FILE_ATTRIBUTE_DIRECTORY == 0
}

// classify reports whether an entry is a folder, or why it is left alone:
// symlinks, junctions, mounted volumes and other reparse points.
func classify(abs string, info fs.FileInfo, t *tree) (isDir bool, reason string) {
	attr := attributes(info)
	isDir = attr&windows.FILE_ATTRIBUTE_DIRECTORY != 0 && info.Mode()&fs.ModeSymlink == 0
	if info.Mode()&fs.ModeSymlink != 0 {
		return false, ReasonLink
	}
	if attr&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		switch tag := reparseTag(abs); {
		case transparentTag(tag):
		case tag == windows.IO_REPARSE_TAG_MOUNT_POINT:
			if target, err := os.Readlink(abs); err == nil && strings.Contains(target, "Volume{") {
				return isDir, ReasonMount
			}
			return isDir, ReasonLink
		default:
			return isDir, ReasonLink
		}
	}
	if isDir {
		// Some volumes cannot name a final path; the tag check stands alone there.
		if t.named {
			final, err := fileutil.FinalPath(abs)
			if err != nil {
				return true, ReasonUnreadable
			}
			if !within(final, t.real) {
				return true, ReasonLink
			}
		}
	}
	return isDir, ""
}
