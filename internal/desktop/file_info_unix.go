//go:build !windows

package desktop

import (
	"os"
	"time"
)

func getCreationTime(os.FileInfo) time.Time {
	return time.Time{}
}
