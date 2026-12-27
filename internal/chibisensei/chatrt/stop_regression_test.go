package chatrt

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestManagerStopWaiter(t *testing.T) {
	l := newFakeLauncher(true)
	fx := newFixture(t, l)
	fx.m.busyWait = 250 * time.Millisecond
	held := fx.acquire("a")
	defer held.Release()
	ref := fx.model("a")
	blocked := make(chan error, 1)
	go func() {
		next, err := fx.m.Acquire(context.Background(), ref)
		if next != nil {
			next.Release()
		}
		blocked <- err
	}()
	end := time.Now().Add(2 * time.Second)
	for {
		fx.m.mu.Lock()
		n := fx.m.instances[ref.Key].waiters
		fx.m.mu.Unlock()
		if n > 0 {
			break
		}
		if time.Now().After(end) {
			t.Fatal("no waiter")
		}
		time.Sleep(time.Millisecond)
	}
	fx.m.StopKey(context.Background(), ref.Key)
	if err := <-blocked; !errors.Is(err, ErrStopped) {
		t.Errorf("after StopKey slot waiter got %v, want ErrStopped", err)
	}
}

func TestManagerStopDrain(t *testing.T) {
	l := newFakeLauncher(true)
	live, gate := &liveCount{}, make(chan struct{})
	l.launchFn = func(context.Context, LaunchSpec) (Process, error) {
		live.add(1)
		return &liveProc{fakeProc: l.newProc(false), live: live, gate: gate}, nil
	}
	fx := newFixture(t, l)
	fx.acquire("a").Release()
	fx.advance(time.Hour)
	reaped := make(chan struct{})
	go func() { fx.m.reapOnce(); close(reaped) }()
	defer func() { close(gate); waitClosed(t, reaped, "reaper") }()
	end := time.Now().Add(2 * time.Second)
	for {
		fx.m.mu.Lock()
		n := fx.m.draining
		fx.m.mu.Unlock()
		if n == 1 {
			break
		}
		if time.Now().After(end) {
			t.Fatal("no drain started")
		}
		time.Sleep(time.Millisecond)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	fx.m.StopKey(ctx, fx.model("a").Key)
	if ctx.Err() == nil {
		t.Error("StopKey returned while the reaper was blocked in process Stop")
	}
}

func TestManagerStopDuringStart(t *testing.T) {
	l := newFakeLauncher(true)
	started := make(chan struct{})
	l.launchFn = func(ctx context.Context, s LaunchSpec) (Process, error) {
		close(started)
		<-ctx.Done()
		return nil, ctx.Err()
	}
	fx := newFixture(t, l)
	ref := fx.model("a")
	result := make(chan error, 1)
	go func() { _, err := fx.m.Acquire(context.Background(), ref); result <- err }()
	waitClosed(t, started, "starting")
	fx.m.StopAll(context.Background())
	if err := <-result; !errors.Is(err, ErrStopped) {
		t.Errorf("during launch StopAll gave %v, want ErrStopped", err)
	}
}
