//go:build unix && !linux

package desktoprestore

import (
	"io/fs"
	"os"
	"strconv"
	"syscall"
)

type mountTable struct{}

func loadMounts() mountTable { return mountTable{} }

func (mountTable) isMount(root, abs string, info fs.FileInfo) bool {
	return device(info) != deviceOf(root)
}

func device(info fs.FileInfo) uint64 {
	if st, ok := info.Sys().(*syscall.Stat_t); ok {
		return uint64(st.Dev)
	}
	return 0
}

func deviceOf(path string) uint64 {
	info, err := os.Stat(path)
	if err != nil {
		return 0
	}
	return device(info)
}

// volumeKey groups folders that share free space.
func volumeKey(path string) string { return strconv.FormatUint(deviceOf(existing(path)), 10) }
