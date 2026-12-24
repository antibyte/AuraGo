//go:build !windows

package desktop

import (
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"testing"
	"time"
)

// soon fails if fn waits for something. The goroutine stays behind then.
func soon(t *testing.T, what string, fn func() error) error {
	t.Helper()
	done := make(chan error, 1)
	go func() { done <- fn() }()
	select {
	case err := <-done:
		return err
	case <-time.After(30 * time.Second):
		t.Fatalf("%s waits for another program", what)
		return nil
	}
}

func makePipe(t *testing.T, path string) {
	t.Helper()
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		t.Fatal(err)
	}
	if err := errors.Join(os.MkdirAll(filepath.Dir(path), 0o755), syscall.Mkfifo(path, 0o600)); err != nil {
		t.Fatal(err)
	}
}

func TestOpenFileNoFollowRefusesSpecialFiles(t *testing.T) {
	dir := t.TempDir()
	alone, held, socket := filepath.Join(dir, "alone"), filepath.Join(dir, "held"), filepath.Join(dir, "socket")
	makePipe(t, alone)
	makePipe(t, held)
	other, err := os.OpenFile(held, os.O_RDWR, 0) // reading and writing would work and never end
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	if listener, err := net.Listen("unix", socket); err != nil {
		t.Logf("NOT CHECKED: a socket: %v", err)
		socket = alone
	} else {
		defer listener.Close()
	}
	for _, path := range []string{alone, held, socket, "/dev/zero"} {
		for _, flag := range []int{os.O_RDONLY, os.O_WRONLY | os.O_CREATE | os.O_TRUNC} {
			err := soon(t, path, func() error {
				file, err := openFileNoFollow(path, flag, 0o600)
				if err == nil {
					file.Close()
				}
				return err
			})
			if err == nil || !strings.Contains(err.Error(), "not a regular file") {
				t.Errorf("%s, flags %#x: %v", path, flag, err)
			}
		}
	}
	if folder, err := openFileNoFollow(dir, os.O_RDONLY, 0); err != nil {
		t.Errorf("a folder: %v", err)
	} else {
		folder.Close()
	}
}
