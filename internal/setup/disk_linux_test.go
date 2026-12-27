package setup

import (
	"crypto/sha256"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestDiskSetupLinuxTransaction(t *testing.T) {
	if _, err := exec.LookPath("bash"); err != nil {
		t.Skip("requires Bash")
	}
	root := t.TempDir()
	for _, path := range []string{"etc/systemd/system", "usr/local", "var/lib", "run/systemd/system", "mnt", "app data"} {
		if err := os.MkdirAll(filepath.Join(root, path), 0755); err != nil {
			t.Fatal(err)
		}
	}
	// Keep every host write under the fixture. The embedded program never gets real privileges.
	script := strings.NewReplacer(
		"$EUID == 0", "1 == 1", " && -x /usr/bin/lsblk", "",
		"/usr/local", "./usr/local", "in /usr ", "in ./usr ", "/etc/", "./etc/",
		"/run/", "./run/", "/var/lib", "./var/lib", "/mnt", "./mnt",
	).Replace(diskInstaller)
	const harness = `
stat() { if [[ $2 == %u ]]; then echo 0; else command stat "$@"; fi; }
systemctl() {
    echo "$*" >> events
    case "$1 ${2:-}" in
      'cat aurago.service') echo 'EnvironmentFile=/local/.env';;
      'cat aurago-disk-service.service') [[ -e "$unit" ]];;
      'show -p') if [[ $3 == WorkingDirectory ]]; then echo "$PWD/app data"; else id -un; fi;;
      'enable --now') [[ $failure != start ]];;
      'restart aurago-disk-service') [[ $failure != restart ]];;
      *) return 0;;
    esac
}
systemd-analyze() { [[ $1 == verify && -s $2 ]]; }
setpriv() {
    case " $* " in
        *" --disk-client prepare "*) echo "prepared";;
        *" --disk-client activate "*) [[ $failure != activate ]];;
        *" --disk-client check "*) [[ $failure != check ]];;
        *) return 42;;
    esac
}
failure=$7
`
	const first = "#!/bin/bash\n[[ $1 == --setup-policy ]] || exit 1\ncat\n"
	const second = first + "# next\n"
	const bin = "usr/local/libexec/aurago-disk-service"
	const policy = "etc/aurago-disk-service/config.json"
	const unit = "etc/systemd/system/aurago-disk-service.service"
	const drop = "etc/systemd/system/aurago.service.d/aurago-disks.conf"
	const state = "var/lib/aurago-disk-service/mounts.json"
	run := func(managed bool, mode, payload, failure string, success bool) {
		t.Helper()
		digest := fmt.Sprintf("%x", sha256.Sum256([]byte(payload)))
		if failure == "checksum" {
			digest = strings.Repeat("0", 64)
		}
		cmd := exec.Command("/bin/bash", "-c", harness+script, "setup", "/fake/client", filepath.Join(root, "app data/config.yaml"), strings.Repeat("c", 64), digest, fmt.Sprint(managed), mode, failure)
		cmd.Dir = root
		cmd.Env = []string{"PATH=/usr/bin:/bin"}
		cmd.Stdin = strings.NewReader(payload)
		out, err := cmd.CombinedOutput()
		if (err == nil) != success {
			t.Fatalf("managed=%v mode=%s failure=%q: %v %s", managed, mode, failure, err, out)
		}
	}
	read := func(path string) string {
		t.Helper()
		b, err := os.ReadFile(filepath.Join(root, path))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	for _, failure := range []string{"checksum", "start", "activate"} {
		run(false, "ask", first, failure, false)
		for _, path := range []string{bin, unit, drop, policy, "mnt/aurago", "var/lib/aurago-disk-service"} {
			if _, err := os.Lstat(filepath.Join(root, path)); !os.IsNotExist(err) {
				t.Fatalf("failed %s left %s", failure, path)
			}
		}
	}
	run(false, "maintain", first, "", false)
	run(false, "ask", first, "", true)
	if read(policy) != "prepared\n" || !strings.Contains(read(drop), "ReadWritePaths=./mnt/aurago") || !strings.Contains(read(unit), "Before=aurago.service") {
		t.Fatal("missing host policy, service or permission")
	}
	if err := os.WriteFile(filepath.Join(root, state), []byte("existing mounts"), 0600); err != nil {
		t.Fatal(err)
	}
	run(false, "enable", second, "", false)
	for _, failure := range []string{"restart", "check"} {
		run(true, "maintain", second, failure, false)
		if read(bin) != first {
			t.Fatal("failed upgrade did not restore original binary")
		}
	}
	run(true, "maintain", second, "", true)
	run(true, "maintain", second, "", true)
	if read(bin) != second || read(policy) != "prepared\n" || read(state) != "existing mounts" || strings.Count(read("events"), "restart aurago-disk-service\n") != 3 {
		t.Fatal("maintenance did not preserve state or restarted unchanged service")
	}
	if err := os.WriteFile(filepath.Join(root, unit), []byte("operator managed"), 0644); err != nil {
		t.Fatal(err)
	}
	run(true, "maintain", first, "", false)
	if read(bin) != second || read(unit) != "operator managed" {
		t.Fatal("overwrote a manual installation")
	}
}
