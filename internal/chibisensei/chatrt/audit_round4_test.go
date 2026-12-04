package chatrt

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestAcquireDoesNotRespawnWhenWaiterForceStopped(t *testing.T) {
	l := newFakeLauncher(true)
	fx := newFixture(t, l)
	busy := fx.acquire("a")
	waitErr := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, err := fx.m.Acquire(ctx, fx.model("a"))
		waitErr <- err
	}()
	time.Sleep(50 * time.Millisecond)
	fx.m.StopAll(context.Background())
	busy.Release()
	select {
	case err := <-waitErr:
		if !errors.Is(err, ErrStopped) {
			t.Fatalf("waiter err = %v, want ErrStopped", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("waiter timed out")
	}
	if got := len(l.launchSpecs()); got != 1 {
		t.Fatalf("launches = %d, want 1 (must not respawn after StopAll)", got)
	}
}

func TestBeginInstallRejectsDifferentBackendWhileInstalling(t *testing.T) {
	started := make(chan struct{})
	release := make(chan struct{})
	l := newFakeLauncher(false)
	var once sync.Once
	l.installFn = func(ctx context.Context, progress func(string, int64)) error {
		once.Do(func() { close(started) })
		select {
		case <-release:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	fx := newFixture(t, l)
	if _, err := fx.m.BeginInstall(context.Background()); err != nil {
		t.Fatal(err)
	}
	<-started
	fx.setConfig(func(c *Config) { c.Backend = "vulkan" })
	if _, err := fx.m.BeginInstall(context.Background()); !errors.Is(err, ErrInstalling) {
		t.Fatalf("err = %v, want ErrInstalling", err)
	}
	close(release)
}

func TestStopAllHonorsContextAndWaitsForStarting(t *testing.T) {
	l := newFakeLauncher(true)
	startEntered := make(chan struct{})
	startUnblock := make(chan struct{})
	var once sync.Once
	l.launchFn = func(ctx context.Context, _ LaunchSpec) (Process, error) {
		once.Do(func() { close(startEntered) })
		<-startUnblock
		return l.newProc(false), nil
	}
	fx := newFixture(t, l)
	go func() { _, _ = fx.m.Acquire(context.Background(), fx.model("a")) }()
	<-startEntered

	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	start := time.Now()
	fx.m.StopAll(ctx)
	if time.Since(start) > time.Second {
		t.Fatalf("StopAll ignored ctx.Done() and took %s", time.Since(start))
	}
	close(startUnblock)
}

func TestParseStreamStripsNULBytes(t *testing.T) {
	body := "data: {\"choices\":[{\"delta\":{\"content\":\"hi\\u0000!\"}}]}\n\n" +
		"data: {\"choices\":[{\"delta\":{\"content\":\"\\u0000\"}}]}\n\n" +
		"data: [DONE]\n\n"
	var got strings.Builder
	res, err := parseStream(strings.NewReader(body), func(s string) { got.WriteString(s) })
	if err != nil {
		t.Fatal(err)
	}
	if got.String() != "hi!" || res.Deltas != 1 {
		t.Fatalf("got %q deltas=%d, want %q deltas=1", got.String(), res.Deltas, "hi!")
	}
}
