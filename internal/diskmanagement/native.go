package diskmanagement

import (
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
)

func collectInventory(cmd *exec.Cmd) ([]byte, error) {
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err = cmd.Start(); err != nil {
		return nil, Unavailable
	}
	const limit = 2 << 20
	data, readErr := io.ReadAll(io.LimitReader(out, limit+1))
	if readErr != nil || len(data) > limit {
		_ = cmd.Process.Kill()
	}
	if err = cmd.Wait(); err != nil || readErr != nil || len(data) > limit {
		return nil, Unavailable
	}
	return data, nil
}

func emptyMountDirectory(root, target string) error {
	if !samePath(filepath.Dir(filepath.Clean(target)), root) {
		return Protected
	}
	resolved, err := filepath.EvalSymlinks(root)
	if err != nil || !samePath(root, resolved) {
		return Protected
	}
	err = os.Mkdir(target, 0755)
	if err != nil && !errors.Is(err, os.ErrExist) {
		return Unavailable
	}
	info, err := os.Lstat(target)
	if err != nil || !info.IsDir() || info.Mode()&os.ModeSymlink != 0 || isReparsePoint(info) {
		return Conflict
	}
	resolved, err = filepath.EvalSymlinks(target)
	if err != nil || !samePath(resolved, target) {
		return Protected
	}
	dir, err := os.Open(target)
	if err != nil {
		return Unavailable
	}
	defer dir.Close()
	_, err = dir.Readdirnames(1)
	if !errors.Is(err, io.EOF) {
		return Conflict
	}
	return nil
}

func publishedPath(cfg HostConfig, target string) bool {
	return slices.ContainsFunc(cfg.PublishedPaths, func(path string) bool { return samePath(path, target) }) ||
		samePath(filepath.Dir(filepath.Clean(target)), cfg.MountRoot)
}

func systemMount(target string, cfg HostConfig) bool {
	for _, p := range cfg.ProtectedPaths {
		if withinPath(target, p) || withinPath(p, target) {
			return true
		}
	}
	if runtime.GOOS != "linux" {
		return false
	}
	for _, p := range []string{"/", "/boot", "/home", "/usr", "/var", "/etc", "/opt", "/srv", "/dev", "/proc", "/sys", "/run", "/tmp"} {
		if p == "/" && samePath(target, p) || p != "/" && withinPath(p, target) {
			return true
		}
	}
	return strings.TrimSpace(target) == ""
}
