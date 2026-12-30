package desktop

import (
	"os"
	"syscall"
	"testing"
	"time"
)

type creationTimeInfo struct {
	os.FileInfo
	data syscall.Win32FileAttributeData
}

func (i creationTimeInfo) Sys() any { return &i.data }

func TestFileEntryCreationTimeWindows(t *testing.T) {
	dir, err := os.Stat(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if getCreationTime(dir).IsZero() {
		t.Fatal("Windows file creation time was dropped")
	}
	info := creationTimeInfo{FileInfo: dir}
	if got := getCreationTime(info); !got.IsZero() {
		t.Fatalf("missing Windows creation time became %v", got)
	}
	want := time.Date(2024, 3, 10, 9, 0, 0, 0, time.UTC)
	info.data.CreationTime = syscall.NsecToFiletime(want.UnixNano())
	if got := getCreationTime(info); !got.Equal(want) {
		t.Fatalf("got %v, want Windows creation time %v", got, want)
	}
}
