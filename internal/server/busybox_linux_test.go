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

// The shell of Debian's busybox-static runs its own tools without looking in the PATH, so a
// program that stands in for a tool in a test is never called.
const busyBoxIgnoresPath = "SKIPPED: the shell of this BusyBox ignores the PATH, as that of the package busybox-static does, so nothing is tested with it"

// busyBoxLooksInPath reports whether the shell of BusyBox runs a program of the PATH instead
// of its own tool of that name.
func busyBoxLooksInPath(t *testing.T, busybox string) bool {
	t.Helper()
	folder := t.TempDir()
	if err := os.WriteFile(filepath.Join(folder, "uname"), []byte("#!/bin/sh\necho stand-in\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(busybox, "sh", "-c", "uname")
	cmd.Env = append(os.Environ(), "PATH="+folder+string(os.PathListSeparator)+os.Getenv("PATH"))
	out, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(string(out)) == "stand-in"
}

// The CI has to run these tests; anywhere else a skipped one says what is missing.
func TestCodeStudioBusyBoxIsInstalledInCI(t *testing.T) {
	skip := busyBoxMissing
	if path, err := exec.LookPath("busybox"); err == nil {
		if busyBoxLooksInPath(t, path) {
			return
		}
		skip = busyBoxIgnoresPath
	}
	if os.Getenv("CI") == "true" {
		t.Fatal("BusyBox is missing or its shell ignores the PATH: .github/workflows/security-gates.yml has to install the package busybox " +
			"in every job that runs this package, because the shell of busybox-static never calls the stand-ins of the tests")
	}
	t.Skip(skip)
}

// useBusyBox puts the shell and the tools of BusyBox first in the PATH.
func useBusyBox(t *testing.T) {
	t.Helper()
	path, err := exec.LookPath("busybox")
	if err != nil {
		t.Skip(busyBoxMissing)
	}
	if !busyBoxLooksInPath(t, path) {
		t.Skip(busyBoxIgnoresPath)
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
