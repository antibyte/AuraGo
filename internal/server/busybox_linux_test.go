//go:build linux

package server

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Alpine, routers and many network drives have the shell and the tools of BusyBox. Whatever
// Code Studio runs on a host of the user has to work there, too.

const busyBoxMissing = "SKIPPED: BusyBox is missing on this computer, so nothing is tested with its shell and its tools"

func findBusyBox(t *testing.T) string {
	t.Helper()
	path, err := exec.LookPath("busybox")
	if err != nil {
		t.Skip(busyBoxMissing)
	}
	return path
}

// useBusyBox puts the shell and the tools of BusyBox first in the PATH.
func useBusyBox(t *testing.T) {
	t.Helper()
	path := findBusyBox(t)
	names, err := exec.Command(path, "--list").Output()
	if err != nil {
		t.Fatal(err)
	}
	bin := t.TempDir()
	for name := range strings.FieldsSeq(string(names)) {
		if err := os.Symlink(path, filepath.Join(bin, name)); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
}
