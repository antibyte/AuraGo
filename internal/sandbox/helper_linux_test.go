//go:build linux

package sandbox

import (
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"unsafe"

	"golang.org/x/sys/unix"
)

func TestLandlockRulesAcceptDirectoryFileDeviceAndSocket(t *testing.T) {
	abi := Detect().LandlockABI
	if abi < 3 {
		t.Skip("Landlock ABI 3 or newer is required")
	}
	access := landlockHandledAccessForABI(abi)
	attr := unix.LandlockRulesetAttr{Handled_access_fs: access}
	fd, _, errno := unix.Syscall(unix.SYS_LANDLOCK_CREATE_RULESET, uintptr(unsafe.Pointer(&attr)), unsafe.Sizeof(attr), 0)
	if errno != 0 {
		t.Fatalf("create ruleset: %v", errno)
	}
	defer unix.Close(int(fd))
	dir := t.TempDir()
	file := filepath.Join(dir, "file")
	if err := os.WriteFile(file, []byte("fixture"), 0o600); err != nil {
		t.Fatal(err)
	}
	socket := filepath.Join(dir, "socket")
	listener, err := net.Listen("unix", socket)
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	for _, path := range []string{dir, file, "/dev/null", socket} {
		for _, rights := range []uint64{access, unix.LANDLOCK_ACCESS_FS_EXECUTE | unix.LANDLOCK_ACCESS_FS_READ_FILE | unix.LANDLOCK_ACCESS_FS_READ_DIR} {
			if err := landlockAddPath(int(fd), path, rights); err != nil {
				t.Errorf("add path %s with rights %#x: %v", path, rights, err)
			}
		}
	}
}

func TestRlimitPlanSkipsProcessCount(t *testing.T) {
	t.Setenv("AURAGO_SBX_PROCS", "50")
	t.Setenv("AURAGO_SBX_MEM", "1024")
	t.Setenv("AURAGO_SBX_CPU", "30")
	t.Setenv("AURAGO_SBX_FSIZE", "1")
	resources := plannedRlimits()
	for _, resource := range resources {
		if resource == unix.RLIMIT_NPROC {
			t.Fatal("RLIMIT_NPROC must not be applied")
		}
	}
	if !containsResource(resources, unix.RLIMIT_AS) {
		t.Fatal("expected RLIMIT_AS")
	}
	if resources[len(resources)-1] != unix.RLIMIT_AS {
		t.Fatal("address-space limit must be applied last")
	}
}

func TestAPTReadPathsAreLimitedToNativeQueries(t *testing.T) {
	for _, item := range []struct {
		bin  string
		args []string
	}{
		{"/bin/sh", []string{"-c", "apt-cache show bash"}},
		{"/tmp/apt-cache", []string{"show", "bash"}},
		{"/usr/bin/apt-cache", []string{"show", "-c/tmp/other"}},
		{"/usr/bin/apt-cache", []string{"show", "bash", "--config-file=other"}},
		{"/usr/bin/apt", []string{"install", "bash"}},
	} {
		if paths := aptReadPaths(item.bin, item.args); len(paths) != 0 {
			t.Errorf("%s %q gained package metadata", item.bin, item.args)
		}
	}
	for _, path := range aptReadPaths("/usr/bin/apt-cache", []string{"show", "bash"}) {
		if path == "/etc" || path == "/etc/apt" || strings.Contains(path, "auth.conf") || path == "/var/lib/dpkg" {
			t.Errorf("overbroad APT grant %s", path)
		}
	}
}

func TestSandboxHelperReadsLocalAPTMetadata(t *testing.T) {
	if os.Getenv("AURAGO_TEST_APT_HELPER") == "1" {
		RunExecHelper()
		return
	}
	caps := Detect()
	if caps.LandlockABI < 3 {
		t.Skip("Landlock ABI 3 or newer is required")
	}
	for _, file := range []string{"/usr/bin/apt-cache", "/usr/bin/apt", "/var/lib/dpkg/status"} {
		if _, err := os.Stat(file); os.IsNotExist(err) {
			t.Skip("APT is not installed")
		}
	}
	dir := t.TempDir()
	sb := NewLandlockSandbox(ShellSandboxConfig{MaxMemoryMB: 1024, MaxCPUSeconds: 30}, caps, dir, nil)
	for _, command := range [][]string{{"/usr/bin/apt-cache", "show", "apt"}, {"/usr/bin/apt-cache", "search", "^apt$"}, {"/usr/bin/apt", "list", "--installed"}} {
		prepared := sb.PrepareExecCommand(command[0], command[1:], dir)
		cmd := exec.Command(os.Args[0], "-test.run=^TestSandboxHelperReadsLocalAPTMetadata$")
		cmd.Dir, cmd.Env = dir, append(prepared.Env, "AURAGO_TEST_APT_HELPER=1")
		out, err := cmd.Output()
		if err != nil || !strings.Contains(string(out), "apt") {
			var stderr []byte
			if exit, ok := err.(*exec.ExitError); ok {
				stderr = exit.Stderr
			}
			t.Errorf("%s: %v, %d output bytes, stderr %s", command[1], err, len(out), stderr)
		}
	}
}

func TestSandboxHelperEnforcesIsolationAndLowMemoryLimit(t *testing.T) {
	if mode := os.Getenv("AURAGO_TEST_HELPER_MODE"); mode != "" {
		if mode == "shell" {
			RunHelper(os.Getenv("AURAGO_TEST_HELPER_COMMAND"))
		} else {
			RunExecHelper()
		}
		return
	}
	caps := Detect()
	if caps.LandlockABI < 3 {
		t.Skip("Landlock ABI 3 or newer is required")
	}
	root := t.TempDir()
	allowed := filepath.Join(root, "allowed")
	if err := os.Mkdir(allowed, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "outside"), []byte("private"), 0o600); err != nil {
		t.Fatal(err)
	}
	sb := NewLandlockSandbox(ShellSandboxConfig{MaxMemoryMB: 64, MaxCPUSeconds: 10, MaxFileSizeMB: 1}, caps, allowed, nil)
	command := `test "$(ulimit -v)" = 65536 && printf allowed > inside && test "$(cat inside)" = allowed && ! cat ../outside 2>/dev/null && ! touch ../denied 2>/dev/null && echo SANDBOX_OK`
	for _, mode := range []string{"shell", "exec"} {
		t.Run(mode, func(t *testing.T) {
			env, err := sb.buildEnv(allowed, []string{
				"AURAGO_TEST_HELPER_MODE=" + mode,
				"AURAGO_TEST_HELPER_COMMAND=" + command,
				"AURAGO_SBX_EXEC_BIN=/bin/sh",
				`AURAGO_SBX_EXEC_ARGS=["-c",` + strconv.Quote(command) + `]`,
			})
			if err != nil {
				t.Fatal(err)
			}
			// Keep the default shared /tmp grant from including the outside fixture.
			for i, entry := range env {
				if strings.HasPrefix(entry, "AURAGO_SBX_RW=") {
					env[i] = "AURAGO_SBX_RW=" + allowed + ":/dev/null"
				}
			}
			cmd := exec.Command(os.Args[0], "-test.run=^TestSandboxHelperEnforcesIsolationAndLowMemoryLimit$")
			cmd.Env = env
			out, err := cmd.CombinedOutput()
			if err != nil || !strings.Contains(string(out), "SANDBOX_OK") {
				t.Fatalf("helper failed: %v\n%s", err, out)
			}
		})
	}
}

func containsResource(resources []int, want int) bool {
	for _, resource := range resources {
		if resource == want {
			return true
		}
	}
	return false
}
