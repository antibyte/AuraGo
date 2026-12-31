package desktoprestore

import (
	"context"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

func TestShortNamesAreRefused(t *testing.T) {
	f := newFixture(t, "separate")
	long := filepath.Join(f.roots.Workspace, "configuration.yaml")
	put(t, long, "mine")
	put(t, filepath.Join(f.roots.Workspace, "LongFolderName", "x.txt"), "x")
	short := func(path string) string {
		name, err := windows.UTF16PtrFromString(path)
		if err != nil {
			t.Fatal(err)
		}
		buf := make([]uint16, 1024)
		n, err := windows.GetShortPathName(name, &buf[0], uint32(len(buf)))
		if err != nil || n == 0 || int(n) >= len(buf) {
			t.Skipf("no short name: %v", err)
		}
		base := filepath.Base(windows.UTF16ToString(buf[:n]))
		if strings.EqualFold(base, filepath.Base(path)) {
			t.Skip("the volume creates no short names")
		}
		return base
	}
	c, err := payload(t, map[string]string{
		"desktop/files/" + short(long): "foreign",
		"desktop/files/" + short(filepath.Join(f.roots.Workspace, "LongFolderName")) + "/y.txt": "y",
		"desktop/files/AURAGO~1/z.txt": "z",
	}).Classify(context.Background(), f.roots, nil)
	if err != nil {
		t.Fatal(err)
	}
	if c.New != 0 || c.Replaced != 0 || c.SkippedCounts[ReasonCollision] != 2 || len(c.Skipped) != 3 {
		t.Fatalf("changes = %+v", c)
	}
}
