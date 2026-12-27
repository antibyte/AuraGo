package chatrt

import (
	"context"
	"errors"
	"fmt"
	"syscall"
	"testing"
	"time"
)

func TestManagerRefusesBeforeInstall(t *testing.T) {
	ctx := context.Background()

	t.Run("disabled", func(t *testing.T) {
		fx := newFixture(t, newFakeLauncher(true))
		fx.setConfig(func(c *Config) { c.Enabled = false })
		if st := fx.m.Status(ctx); st.State != "disabled" {
			t.Fatalf("state %q", st.State)
		}
		if _, err := fx.m.Acquire(ctx, fx.model("a")); !errors.Is(err, ErrDisabled) {
			t.Fatalf("Acquire: %v", err)
		}
		if _, err := fx.m.BeginInstall(ctx); !errors.Is(err, ErrDisabled) {
			t.Fatalf("BeginInstall: %v", err)
		}
	})

	t.Run("unsupported", func(t *testing.T) {
		l := newFakeLauncher(true)
		l.goos = "freebsd"
		fx := newFixture(t, l)
		if st := fx.m.Status(ctx); st.State != "unsupported" {
			t.Fatalf("state %q", st.State)
		}
		if _, err := fx.m.Acquire(ctx, fx.model("a")); !errors.Is(err, ErrUnsupported) {
			t.Fatalf("Acquire: %v", err)
		}
		if err := fx.m.Install(ctx); !errors.Is(err, ErrUnsupported) {
			t.Fatalf("Install: %v", err)
		}
		if err := fx.m.Admit("a"); !errors.Is(err, ErrUnsupported) {
			t.Fatalf("Admit: %v", err)
		}
	})

	t.Run("not installed", func(t *testing.T) {
		l := newFakeLauncher(false)
		fx := newFixture(t, l)
		st := fx.m.Status(ctx)
		if st.State != "not_installed" || st.Download.Bytes <= 0 || st.Download.Host != "github.com" {
			t.Fatalf("status %+v", st)
		}
		if _, err := fx.m.Acquire(ctx, fx.model("a")); !errors.Is(err, ErrNotInstalled) {
			t.Fatalf("Acquire: %v", err)
		}
		if err := fx.m.Admit("a"); !errors.Is(err, ErrNotInstalled) {
			t.Fatalf("Admit: %v", err)
		}
		if l.installs() != 0 {
			t.Fatalf("Acquire or Status downloaded: %d installs", l.installs())
		}
	})
}

func TestManagerInstallProgressAndJoin(t *testing.T) {
	l := newFakeLauncher(false)
	gate := make(chan struct{})
	progressed := make(chan struct{})
	l.installFn = func(ctx context.Context, progress func(string, int64)) error {
		progress("fake", 1000)
		close(progressed)
		select {
		case <-gate:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	fx := newFixture(t, l)
	ctx := context.Background()

	first, err := fx.m.BeginInstall(ctx)
	if err != nil {
		t.Fatal(err)
	}
	waitClosed(t, progressed, "install progress")
	st := fx.m.Status(ctx)
	if st.State != "installing" || st.Download.DoneBytes != 1000 {
		t.Fatalf("status %+v", st)
	}
	fx.setConfig(func(c *Config) { c.StorageRemaining = func() int64 { return 0 } })
	second, err := fx.m.BeginInstall(ctx)
	if err != nil || second != first {
		t.Fatalf("second BeginInstall: %v (same channel: %v)", err, second == first)
	}
	if _, err := fx.m.Acquire(ctx, fx.model("a")); !errors.Is(err, ErrInstalling) {
		t.Fatalf("Acquire during install: %v", err)
	}
	if err := fx.m.Admit("a"); !errors.Is(err, ErrInstalling) {
		t.Fatalf("Admit during install: %v", err)
	}
	close(gate)
	waitClosed(t, first, "install end")
	if st := fx.m.Status(ctx); st.State != "ready" {
		t.Fatalf("state after install %q", st.State)
	}
	if l.installs() != 1 {
		t.Fatalf("Install ran %d times", l.installs())
	}
	if err := fx.m.Install(ctx); err != nil {
		t.Fatalf("Install on an installed runtime: %v", err)
	}
	if l.installs() != 1 {
		t.Fatalf("Install ran again on an installed runtime")
	}
}

func TestManagerInstallErrorCodes(t *testing.T) {
	cases := []struct {
		name string
		err  error
		code string
	}{
		{"checksum", errors.New("install llama.cpp runtime x: SHA-256 mismatch"), "checksum_mismatch"},
		{"disk", fmt.Errorf("write archive: %w", syscall.ENOSPC), "disk_full"},
		{"plain", errors.New("connection reset"), "download_failed"},
	}
	l := newFakeLauncher(false)
	var next error
	l.installFn = func(context.Context, func(string, int64)) error { return next }
	fx := newFixture(t, l)
	ctx := context.Background()
	for _, tc := range cases {
		next = tc.err
		if err := fx.m.Install(ctx); err == nil {
			t.Fatalf("%s: Install succeeded", tc.name)
		}
		st := fx.m.Status(ctx)
		if st.State != "failed" || st.Download.ErrorCode != tc.code {
			t.Fatalf("%s: status %q code %q", tc.name, st.State, st.Download.ErrorCode)
		}
	}

	// The next BeginInstall clears the code while it runs.
	gate := make(chan struct{})
	l.installFn = func(ctx context.Context, _ func(string, int64)) error {
		select {
		case <-gate:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	done, err := fx.m.BeginInstall(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if st := fx.m.Status(ctx); st.State != "installing" || st.Download.ErrorCode != "" {
		t.Fatalf("status while retrying %+v", st)
	}
	close(gate)
	waitClosed(t, done, "retry")
	if st := fx.m.Status(ctx); st.State != "ready" {
		t.Fatalf("state after retry %q", st.State)
	}
}

func TestManagerInstallDiskRule(t *testing.T) {
	l := newFakeLauncher(false)
	fx := newFixture(t, l)
	fx.m.freeDisk = func(string) (int64, error) { return 1 << 20, nil }
	err := fx.m.Install(context.Background())
	if err == nil {
		t.Fatal("Install succeeded with a full disk")
	}
	st := fx.m.Status(context.Background())
	if st.State != "failed" || st.Download.ErrorCode != "disk_full" {
		t.Fatalf("status %q code %q", st.State, st.Download.ErrorCode)
	}
	if l.installs() != 0 {
		t.Fatal("launcher.Install ran despite the disk rule")
	}
}

func TestManagerCloseCancelsInstall(t *testing.T) {
	l := newFakeLauncher(false)
	started := make(chan struct{})
	l.installFn = func(ctx context.Context, _ func(string, int64)) error {
		close(started)
		<-ctx.Done()
		return ctx.Err()
	}
	fx := newFixture(t, l)
	done, err := fx.m.BeginInstall(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	waitClosed(t, started, "install start")
	fx.m.Close()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		t.Fatal("install did not end after Close")
	}
	if _, err := fx.m.BeginInstall(context.Background()); !errors.Is(err, ErrClosed) {
		t.Fatalf("BeginInstall after Close: %v", err)
	}
}

// TestInstallFinishingAfterBackendChangeKeepsStateOpen covers C2.
func TestInstallFinishingAfterBackendChangeKeepsStateOpen(t *testing.T) {
	ctx := context.Background()
	l := newFakeLauncher(false)
	gate := make(chan struct{})
	l.installFn = func(ctx context.Context, _ func(string, int64)) error {
		select {
		case <-gate:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	fx := newFixture(t, l)
	done, err := fx.m.BeginInstall(ctx)
	if err != nil {
		t.Fatal(err)
	}
	fx.setConfig(func(c *Config) { c.Backend = "vulkan" })
	fx.m.resolve(ctx) // the next call that sees the change drops the cached state
	close(gate)
	waitClosed(t, done, "install")
	l.mu.Lock()
	l.verified = false // the vulkan set is not on disk
	l.mu.Unlock()
	if st := fx.m.Status(ctx); st.State != "not_installed" {
		t.Fatalf("state %q after an install for another backend, want not_installed", st.State)
	}
}

// TestInstallCancelledHasOwnCode covers C5: a cancelled install is not download_failed.
func TestInstallCancelledHasOwnCode(t *testing.T) {
	l := newFakeLauncher(false)
	started := make(chan struct{})
	l.installFn = func(ctx context.Context, _ func(string, int64)) error {
		close(started)
		<-ctx.Done()
		return fmt.Errorf("install llama.cpp runtime x: %w", ctx.Err())
	}
	fx := newFixture(t, l)
	reqCtx, cancel := context.WithCancel(context.Background())
	done, err := fx.m.BeginInstall(reqCtx)
	if err != nil {
		t.Fatal(err)
	}
	waitClosed(t, started, "install start")
	cancel()
	waitClosed(t, done, "install end")
	st := fx.m.Status(context.Background())
	if st.Download.ErrorCode != "install_cancelled" {
		t.Fatalf("error code %q, want install_cancelled", st.Download.ErrorCode)
	}
}

// TestInstalledDoesNotCacheExpiredCheck covers C5: a check cut short by its context is not a cached "no".
func TestInstalledDoesNotCacheExpiredCheck(t *testing.T) {
	old := verifyTimeout
	verifyTimeout = 50 * time.Millisecond
	defer func() { verifyTimeout = old }()
	l := newFakeLauncher(true)
	slow := true
	l.verifyFn = func(ctx context.Context) bool {
		if slow {
			<-ctx.Done()
			return false
		}
		return true
	}
	fx := newFixture(t, l)
	if fx.m.Installed() {
		t.Fatal("expired check reported installed")
	}
	slow = false
	if !fx.m.Installed() {
		t.Fatal("the expired check was cached as not installed")
	}
}

// TestLaunchNotInstalledForgetsInstalled covers audit M1: a launch that finds the runtime gone drops the cached yes.
func TestLaunchNotInstalledForgetsInstalled(t *testing.T) {
	l := newFakeLauncher(true)
	fx := newFixture(t, l)
	if !fx.m.Installed() {
		t.Fatal("not installed at the start")
	}
	l.launchFn = func(context.Context, LaunchSpec) (Process, error) {
		l.mu.Lock()
		l.verified = false // the files vanished
		l.mu.Unlock()
		return nil, fmt.Errorf("runtime x: %w", ErrNotInstalled)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if _, err := fx.m.Acquire(ctx, fx.model("a")); !errors.Is(err, ErrNotInstalled) {
		t.Fatalf("Acquire: %v", err)
	}
	if fx.m.Installed() {
		t.Fatal("Installed still true after the launch found the runtime gone")
	}
}
