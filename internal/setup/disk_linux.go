package setup

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"

	"golang.org/x/term"
)

//go:embed disk_service_linux.sh
var diskInstaller string

func diskInstallation(id string) (bool, bool, error) {
	if _, err := os.Stat("/run/systemd/system"); err != nil {
		return false, false, errors.ErrUnsupported
	}
	unit, err := os.ReadFile("/etc/systemd/system/aurago-disk-service.service")
	if err == nil {
		return strings.HasPrefix(string(unit), "# AuraGo disk management "+id+"\n"), true, nil
	}
	if !os.IsNotExist(err) {
		return false, false, err
	}
	for _, path := range []string{"/etc/aurago-disk-service", "/var/lib/aurago-disk-service", "/usr/local/libexec/aurago-disk-service"} {
		if _, e := os.Lstat(path); !os.IsNotExist(e) {
			return false, true, nil
		}
	}
	return false, false, nil
}

func installDiskService(ctx context.Context, exe, path, id string, b []byte, managed bool, mode string) error {
	args := []string{"/bin/bash", "-c", diskInstaller, "aurago-disk-setup", exe, path, id, fmt.Sprintf("%x", sha256.Sum256(b)), fmt.Sprint(managed), mode}
	if os.Geteuid() != 0 {
		sudo := []string{"/usr/bin/sudo"}
		if mode == "maintain" || !term.IsTerminal(int(os.Stderr.Fd())) && mode != "ask" {
			sudo = append(sudo, "-n")
		}
		args = append(sudo, args...)
	}
	cmd := exec.CommandContext(ctx, args[0], args[1:]...)
	// Give the transaction's EXIT trap a chance to restore the previous service.
	cmd.Cancel = func() error { return cmd.Process.Signal(syscall.SIGTERM) }
	cmd.Stdin = bytes.NewReader(b)
	cmd.Stdout, cmd.Stderr = os.Stderr, os.Stderr
	cmd.Env = []string{"PATH=/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL=C"}
	if os.Geteuid() == 0 && os.Getenv("SUDO_UID") != "" {
		cmd.Env = append(cmd.Env, "SUDO_UID="+os.Getenv("SUDO_UID"))
	}
	if err := cmd.Run(); err != nil {
		return errors.New("disk service setup failed; check systemd and administrator access")
	}
	return nil
}
