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

// The CI has to run these tests; anywhere else a skipped one says what is missing.
func TestCodeStudioBusyBoxIsInstalledInCI(t *testing.T) {
	if _, err := exec.LookPath("busybox"); err == nil {
		return
	}
	if os.Getenv("CI") == "true" {
		t.Fatal("BusyBox is missing: .github/workflows/security-gates.yml has to install busybox-static in every job that runs this package")
	}
	t.Skip(busyBoxMissing)
}

// useBusyBox puts the shell and the tools of BusyBox first in the PATH.
func useBusyBox(t *testing.T) {
	t.Helper()
	path, err := exec.LookPath("busybox")
	if err != nil {
		t.Skip(busyBoxMissing)
	}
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
