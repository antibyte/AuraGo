package tools

import (
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/sys/windows"
)

func TestClosedFolderKnowsShortNames(t *testing.T) {
	ctx, cfg, desktop := closedFolderBench(t)
	name, err := windows.UTF16PtrFromString(desktop)
	if err != nil {
		t.Fatal(err)
	}
	buffer := make([]uint16, windows.MAX_LONG_PATH)
	length, err := windows.GetShortPathName(name, &buffer[0], uint32(len(buffer)))
	if err != nil {
		t.Fatal(err)
	}
	short := windows.UTF16ToString(buffer[:length])
	if strings.EqualFold(filepath.Base(short), "virtual_desktop") {
		t.Skip("this drive has no short names")
	}
	check := ClosedFolderFrom(ctx)
	for path, want := range map[string]string{
		filepath.Join(short, "project", ".env"):                      "project/.env",
		filepath.Join(short, "project", "new.txt"):                   "project/new.txt",
		"../" + filepath.Base(short) + "/project/note.txt":           "project/note.txt",
		`\\?\` + filepath.Join(short, "project", "note.txt"):         "project/note.txt",
		`\\localhost\` + strings.Replace(short, ":", "$", 1):         ".",
		`\\?\UNC\localhost\` + strings.Replace(desktop, ":", "$", 1): ".",
	} {
		if file, found := check.Find(cfg, path, false); !found || file != want {
			if strings.Contains(path, "localhost") && !found {
				t.Logf("%s: the drive is not shared here", path)
				continue
			}
			t.Errorf("Find(%q) = %q, %v, want %q", path, file, found, want)
		}
	}
	// The other way round: the desktop is configured by its short name.
	check = ClosedFolderFrom(closedContext(short))
	if !check.Holds(filepath.Join(desktop, "project", ".env")) || !check.Below(filepath.Dir(desktop)) {
		t.Error("a folder that is closed by its short name is open by its long one")
	}
	if place, inside := check.Inside(filepath.Dir(desktop)); !inside || place != "virtual_desktop" {
		t.Errorf("Inside = %q, %v", place, inside)
	}
}
