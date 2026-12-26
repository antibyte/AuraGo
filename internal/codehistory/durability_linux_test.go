package codehistory

import (
	"os"

	"golang.org/x/sys/unix"
)

// unsyncedPages asks the kernel (6.5 or later) how many pages of a file are not on the
// disk yet.
func unsyncedPages(path string) (uint64, bool) {
	f, err := os.Open(path)
	if err != nil {
		return 0, false
	}
	defer f.Close()
	var stat unix.Cachestat_t
	if err := unix.Cachestat(uint(f.Fd()), &unix.CachestatRange{}, &stat, 0); err != nil {
		return 0, false
	}
	return stat.Dirty + stat.Writeback, true
}
