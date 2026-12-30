package upkeep

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestCleanupClassifiesOnlyCanonicalDiskServiceBinary(t *testing.T) {
	if runtime.GOOS != "linux" && runtime.GOOS != "windows" {
		t.Skip("disk service release names are Linux or Windows")
	}
	if runtime.GOARCH != "amd64" && runtime.GOARCH != "arm64" {
		t.Skip("disk service release names are amd64 or arm64")
	}

	built := filepath.Join(t.TempDir(), "disk-service")
	cmd := exec.Command("go", "build", "-buildvcs=false", "-o", built, "../../cmd/aurago-disk-service")
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("build disk service fixture: %v\n%s", err, output)
	}
	service, err := os.ReadFile(built)
	if err != nil {
		t.Fatal(err)
	}
	name := "aurago-disk-service_" + runtime.GOOS + "_" + runtime.GOARCH
	if runtime.GOOS == "windows" {
		name += ".exe"
	} else {
		digest, err := digestFile(built)
		if err != nil {
			t.Fatal(err)
		}
		name += "." + digest
	}

	f := newFixture(t)
	servicePath := filepath.Join(f.root, "bin", name)
	if err := os.WriteFile(servicePath, service, 0600); err != nil {
		t.Fatal(err)
	}
	report, err := f.clean()
	if err != nil {
		t.Fatalf("disk service blocked cleanup: %v", err)
	}
	found := false
	for _, entry := range report.Entries {
		if entry.Path == servicePath && entry.Action == "keep" && entry.Reason == "disk service binary does not pin web assets" {
			found = true
		}
	}
	if !found {
		t.Fatal("disk service was not explicitly retained")
	}

	// The package path and canonical filename must both match; similar names stay fail-closed.
	for _, badName := range []string{
		"aurago-disk-service-other_" + runtime.GOOS + "_" + runtime.GOARCH,
		strings.TrimSuffix(name, filepath.Ext(name)) + ".backup",
	} {
		bad := newFixture(t)
		if err := os.WriteFile(filepath.Join(bad.root, "bin", badName), service, 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := bad.clean(); err == nil || !strings.Contains(err.Error(), "cannot identify retained binary") {
			t.Fatalf("unrecognized disk-service-like binary did not fail closed: %q, %v", badName, err)
		}
	}

	// A canonical filename alone cannot exempt an unrelated Go executable.
	unrelated, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	unrelatedBytes, err := os.ReadFile(unrelated)
	if err != nil {
		t.Fatal(err)
	}
	bad := newFixture(t)
	if err := os.WriteFile(filepath.Join(bad.root, "bin", name), unrelatedBytes, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := bad.clean(); err == nil || !strings.Contains(err.Error(), "cannot identify retained binary") {
		t.Fatalf("unrelated executable with canonical filename did not fail closed: %v", err)
	}
}
