//go:build windows

package desktop

import (
	"os"
	"syscall"
	"time"
)

func getCreationTime(info os.FileInfo) time.Time {
	if d, ok := info.Sys().(*syscall.Win32FileAttributeData); ok && d != nil && d.CreationTime != (syscall.Filetime{}) {
		return time.Unix(0, d.CreationTime.Nanoseconds())
	}
	return time.Time{}
}
