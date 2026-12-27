package chatrt

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"aurago/internal/llamacpp"
)

// TestAcquireRestartsIdleInstanceWhenContextSizeChanges covers C4 for an idle instance.
func TestAcquireRestartsIdleInstanceWhenContextSizeChanges(t *testing.T) {
	l := newFakeLauncher(true)
	fx := newFixture(t, l)
	fx.acquire("a").Release()
	first := l.procs[0]
	fx.setConfig(func(c *Config) { c.ContextSize = 8192 })
	fx.acquire("a").Release()
	specs := l.launchSpecs()
	if len(specs) != 2 || specs[0].ContextSize != 4096 || specs[1].ContextSize != 8192 {
		t.Fatalf("launches %+v, want a second start with the new context size", specs)
	}
	if !first.isStopped() {
		t.Fatal("the instance with the old context size is still running")
	}
	if st := fx.m.Status(context.Background()); len(st.Instances) != 1 {
		t.Fatalf("instances %+v", st.Instances)
	}
}

// TestAcquireFinishesBusyRequestBeforeRestart covers C4 for a busy instance: the running request ends on the old
// child, the new child starts afterwards, and never more than MaxInstances run.
func TestAcquireFinishesBusyRequestBeforeRestart(t *testing.T) {
	l := newFakeLauncher(true)
	live, gate := &liveCount{}, make(chan struct{})
	close(gate)
	l.launchFn = func(context.Context, LaunchSpec) (Process, error) {
		live.add(1)
		return &liveProc{fakeProc: l.newProc(false), live: live, gate: gate}, nil
	}
	fx := newFixture(t, l)
	busy := fx.acquire("a")
	other := fx.acquire("b") // both slots taken
	fx.setConfig(func(c *Config) { c.ContextSize = 8192 })
	got := make(chan *Instance, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		lease, err := fx.m.Acquire(ctx, fx.model("a"))
		if err != nil {
			t.Errorf("Acquire after change: %v", err)
		}
		got <- lease
	}()
	select {
	case <-got:
		t.Fatal("the new instance started while the old request was still running")
	case <-time.After(200 * time.Millisecond):
	}
	if n := len(l.launchSpecs()); n != 2 {
		t.Fatalf("launches while busy = %d, want 2", n)
	}
	busy.Release()
	var lease *Instance
	select {
	case lease = <-got:
	case <-time.After(5 * time.Second):
		t.Fatal("no new instance after the old request ended")
	}
	if lease == nil {
		t.Fatal("no lease")
	}
	lease.Release()
	other.Release()
	specs := l.launchSpecs()
	if len(specs) != 3 || specs[2].ContextSize != 8192 {
		t.Fatalf("launches %+v", specs)
	}
	if p := live.peak(); p > MaxInstances {
		t.Fatalf("%d children alive at once", p)
	}
}

func TestAcquireRechecksModelAfterRetirement(t *testing.T) {
	fx := newFixture(t, newFakeLauncher(true))
	busy := fx.acquire("a")
	defer busy.Release()
	ref := fx.model("a")
	fx.setConfig(func(c *Config) { c.ContextSize *= 2 })
	next, err := fx.m.attach(ref)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(ref.Path, []byte("short"), 0600); err != nil {
		t.Fatal(err)
	}
	busy.Release()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	if _, err = fx.m.lease(ctx, next); !errors.Is(err, ErrModelMissing) || len(fx.l.launchSpecs()) != 1 {
		t.Fatalf("launch after model changed: %v", err)
	}
}

func TestInstalledRetriesExpiredHardwareProbe(t *testing.T) {
	saved := hardwareProbeTimeout
	defer func() { hardwareProbeTimeout = saved }()
	l := newFakeLauncher(true)
	l.hw = llamacpp.HardwareInfo{NVIDIA: true}
	fx := newFixture(t, l)
	fx.setConfig(func(c *Config) { c.Backend = "auto" })
	hardwareProbeTimeout = 0
	if st := fx.m.Status(context.Background()); st.Selected != "cpu" || st.State != "ready" {
		t.Fatalf("CPU: %+v", st)
	}
	hardwareProbeTimeout = saved
	l.verified = false
	if st := fx.m.Status(context.Background()); st.Selected != "cuda" || st.State != "not_installed" || l.hardwareCalls != 2 {
		t.Fatalf("stale CPU result: %+v", st)
	}
}

// TestLaunchFallbackStickyOnlyForGPUFailures covers C5: setup problems and cancellation are not GPU evidence.
func TestLaunchFallbackStickyOnlyForGPUFailures(t *testing.T) {
	ctx := context.Background()
	newGPU := func(failure error) (*fixture, *fakeLauncher) {
		l := newFakeLauncher(true)
		l.hw = llamacpp.HardwareInfo{NVIDIA: true}
		l.launchFn = func(_ context.Context, spec LaunchSpec) (Process, error) {
			if spec.Backend == "cuda" {
				return nil, failure
			}
			return l.newProc(false), nil
		}
		fx := newFixture(t, l)
		fx.setConfig(func(c *Config) { c.Backend = "auto" })
		return fx, l
	}
	for name, tc := range map[string]struct {
		err    error
		sticky bool
	}{
		"gpu error":      {errors.New("no cuda device"), true},
		"not installed":  {fmt.Errorf("runtime x: %w", ErrNotInstalled), false},
		"runtime setup":  {fmt.Errorf("%w: archive links: boom", errRuntimeSetup), false},
		"unknown stays":  {errors.New("exit status 1"), true},
		"fallback again": {fmt.Errorf("%w: no binary", errRuntimeSetup), false},
	} {
		t.Run(name, func(t *testing.T) {
			fx, _ := newGPU(tc.err)
			fx.acquire("a").Release()
			if got := fx.m.Status(ctx).Fallback; got != tc.sticky {
				t.Fatalf("Fallback = %v, want %v", got, tc.sticky)
			}
		})
	}
	t.Run("both launches fail", func(t *testing.T) {
		fx, l := newGPU(nil)
		l.launchFn = func(context.Context, LaunchSpec) (Process, error) { return nil, errors.New("bad model") }
		if _, err := fx.m.Acquire(ctx, fx.model("a")); err == nil || len(l.launchSpecs()) != 2 || fx.m.Status(ctx).Fallback {
			t.Fatalf("failed CPU start pinned fallback: %v", err)
		}
	})
	t.Run("cancelled", func(t *testing.T) {
		fx, l := newGPU(context.Canceled)
		cctx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if _, err := fx.m.Acquire(cctx, fx.model("a")); err == nil {
			t.Fatal("start with a cancelled launch succeeded")
		}
		if fx.m.Status(ctx).Fallback {
			t.Fatal("a cancellation set the sticky fallback")
		}
		if n := len(l.launchSpecs()); n != 1 {
			t.Fatalf("launches = %d, want 1 (no CPU retry after a cancel)", n)
		}
	})
}

// stubbornProc ignores Stop (like a child that survives the 10 s wait) until release is called.
type stubbornProc struct {
	*fakeProc
	stops int
}

func (p *stubbornProc) Stop() error { p.stops++; return errors.New("did not exit") }
func (p *stubbornProc) release()    { _ = p.fakeProc.Stop() }

// TestStopGivingUpKeepsSlotCounted covers C5: a child that did not exit still holds its slot.
func TestStopGivingUpKeepsSlotCounted(t *testing.T) {
	l := newFakeLauncher(true)
	var stubborn []*stubbornProc
	l.launchFn = func(context.Context, LaunchSpec) (Process, error) {
		p := &stubbornProc{fakeProc: l.newProc(false)}
		stubborn = append(stubborn, p)
		return p, nil
	}
	fx := newFixture(t, l)
	fx.acquire("a").Release()
	fx.acquire("b").Release()
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	fx.m.StopAll(ctx)
	draining := func() int {
		fx.m.mu.Lock()
		defer fx.m.mu.Unlock()
		return fx.m.draining
	}
	if n := draining(); n != 2 {
		t.Fatalf("draining = %d with two children still alive, want 2", n)
	}
	if err := fx.m.Admit("c"); !errors.Is(err, ErrBusy) {
		t.Fatalf("Admit with two live children: %v, want ErrBusy", err)
	}
	for _, p := range stubborn {
		p.release()
	}
	deadline := time.Now().Add(5 * time.Second)
	for draining() != 0 {
		if time.Now().After(deadline) {
			t.Fatalf("draining stays %d after the children exited", draining())
		}
		time.Sleep(5 * time.Millisecond)
	}
	if err := fx.m.Admit("c"); err != nil {
		t.Fatalf("Admit after the exit: %v", err)
	}
}

// TestWaitHealthyRefusesAnswerOfDeadChild covers F4: a 200 on the port counts only while this child is alive.
func TestWaitHealthyRefusesAnswerOfDeadChild(t *testing.T) {
	oldInterval, oldLimit, oldGrace := healthInterval, healthLimit, healthGrace
	healthInterval, healthLimit, healthGrace = 5*time.Millisecond, 5*time.Second, 200*time.Millisecond
	defer func() { healthInterval, healthLimit, healthGrace = oldInterval, oldLimit, oldGrace }()

	done := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-done:
		default:
			close(done) // the child dies right after the stranger answered
		}
		_, _ = w.Write([]byte("{\"status\":\"ok\"}"))
	}))
	defer srv.Close()
	err := waitHealthy(context.Background(), done, srv.URL, nil)
	if !errors.Is(err, errProcessExited) {
		t.Fatalf("waitHealthy = %v, want errProcessExited", err)
	}
}

// countedProc counts itself out of live when it stops (liveProc shares its sync.Once with fakeProc and never
// closes done).
type countedProc struct {
	*fakeProc
	live *liveCount
	once sync.Once
}

func (p *countedProc) Stop() error {
	p.once.Do(func() { p.live.add(-1) })
	return p.fakeProc.Stop()
}

func (c *liveCount) current() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

// liveFixture counts live children; a started child's chat blocks until the child is stopped.
func liveFixture(t *testing.T, gate chan struct{}) (*fixture, *fakeLauncher, *liveCount) {
	t.Helper()
	l := newFakeLauncher(true)
	live := &liveCount{}
	l.launchFn = func(ctx context.Context, spec LaunchSpec) (Process, error) {
		if gate != nil && len(l.launchSpecs()) == 1 {
			select {
			case <-gate:
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		live.add(1)
		p := l.newProc(false)
		p.chatFn = func(ctx context.Context, _ ChatRequest, _ func(string)) (ChatStats, error) {
			select {
			case <-p.done:
				return ChatStats{}, errors.New("process stopped")
			case <-ctx.Done():
				return ChatStats{}, ctx.Err()
			}
		}
		return &countedProc{fakeProc: p, live: live}, nil
	}
	return newFixture(t, l), l, live
}

func waitFor(t *testing.T, what string, cond func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !cond() {
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for %s", what)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// TestStopAllDuringRetirementEndsBusyChatAndKeepsCap covers R-1.
func TestStopAllDuringRetirementEndsBusyChatAndKeepsCap(t *testing.T) {
	fx, _, live := liveFixture(t, nil)
	a := fx.acquire("a")
	b := fx.acquire("b")
	defer b.Release()
	chatErr := make(chan error, 1)
	go func() {
		_, err := a.Chat(context.Background(), ChatRequest{}, func(string) {})
		chatErr <- err
	}()
	fx.setConfig(func(c *Config) { c.ContextSize = 8192 })
	replaced := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		lease, err := fx.m.Acquire(ctx, fx.model("a"))
		if err == nil {
			lease.Release()
		}
		replaced <- err
	}()
	waitFor(t, "the retirement", func() bool {
		fx.m.mu.Lock()
		defer fx.m.mu.Unlock()
		return len(fx.m.retiring) == 1
	})
	fx.m.StopAll(context.Background())
	select {
	case err := <-chatErr:
		if !errors.Is(err, ErrStopped) {
			t.Fatalf("busy chat ended with %v, want ErrStopped", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the busy chat of the retiring instance did not end")
	}
	if n := live.current(); n != 0 {
		t.Fatalf("%d children alive after StopAll", n)
	}
	<-replaced // the replacement never launched (error) or ended
	fx.m.mu.Lock()
	d := fx.m.draining
	fx.m.mu.Unlock()
	if d != 0 {
		t.Fatalf("draining = %d after StopAll", d)
	}
	fx.acquire("c").Release()
	fx.acquire("d").Release()
	if p := live.peak(); p > MaxInstances {
		t.Fatalf("%d children alive at once", p)
	}
}

// TestChangedSettingsWhileStartingReplaceTheStartingInstance covers R-4.
func TestChangedSettingsWhileStartingReplaceTheStartingInstance(t *testing.T) {
	gate := make(chan struct{})
	fx, l, live := liveFixture(t, gate)
	first := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		lease, err := fx.m.Acquire(ctx, fx.model("a"))
		if err == nil {
			lease.Release()
		}
		first <- err
	}()
	waitFor(t, "the first launch", func() bool { return len(l.launchSpecs()) == 1 })
	fx.setConfig(func(c *Config) { c.ContextSize = 8192 })
	second := make(chan *Instance, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		lease, err := fx.m.Acquire(ctx, fx.model("a"))
		if err != nil {
			t.Errorf("second Acquire: %v", err)
		}
		// Release at once: the first acquirer may retry onto this instance and then needs its slot.
		if lease != nil {
			lease.Release()
		}
		second <- lease
	}()
	waitFor(t, "the retirement", func() bool {
		fx.m.mu.Lock()
		defer fx.m.mu.Unlock()
		return len(fx.m.retiring) == 1
	})
	close(gate)
	var lease *Instance
	select {
	case lease = <-second:
	case <-time.After(8 * time.Second):
		t.Fatal("no instance with the new settings")
	}
	if err := <-first; err != nil {
		t.Fatalf("first Acquire: %v", err)
	}
	_ = lease
	specs := l.launchSpecs()
	if len(specs) != 2 || specs[1].ContextSize != 8192 {
		t.Fatalf("launches %+v, want a second one with context size 8192", specs)
	}
	if p := live.peak(); p > MaxInstances {
		t.Fatalf("%d children alive at once", p)
	}
	waitFor(t, "the old child to stop", func() bool { return live.current() == 1 })
}

// TestInstalledIgnoresCheckOfAnotherBackend covers R-3.
func TestInstalledIgnoresCheckOfAnotherBackend(t *testing.T) {
	l := newFakeLauncher(true)
	entered, release := make(chan struct{}), make(chan struct{})
	var calls int
	var mu sync.Mutex
	l.verifyFn = func(context.Context) bool {
		mu.Lock()
		calls++
		n := calls
		mu.Unlock()
		if n == 1 {
			close(entered)
			<-release
			return true
		}
		return false
	}
	fx := newFixture(t, l)
	first := make(chan bool, 1)
	go func() { first <- fx.m.Installed() }()
	<-entered
	fx.setConfig(func(c *Config) { c.Backend = "vulkan" })
	fx.m.resolve(context.Background())
	close(release)
	<-first
	if fx.m.Installed() {
		t.Fatal("the check of the cpu set made vulkan look installed")
	}
}

// TestWaiterForSlotLeavesWhenInstanceIsRetired covers the R-4 race: when retire keeps the slot for good, a waiter
// queued for it must not wait for it (it used to wait out its whole timeout); it retries.
func TestWaiterForSlotLeavesWhenInstanceIsRetired(t *testing.T) {
	fx, _, _ := liveFixture(t, nil)
	holder := fx.acquire("a")
	defer holder.Release()
	waiter := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		lease, err := fx.m.Acquire(ctx, fx.model("a"))
		if err == nil {
			lease.Release()
		}
		waiter <- err
	}()
	var in *instance
	waitFor(t, "the waiter", func() bool {
		fx.m.mu.Lock()
		defer fx.m.mu.Unlock()
		in = fx.m.instances["a"]
		return in.waiters == 1
	})
	fx.m.mu.Lock() // what retire does when it marks the instance
	in.stopping = true
	close(in.retired)
	fx.m.mu.Unlock()
	select {
	case err := <-waiter:
		if !errors.Is(err, ErrStopped) { // the retry finds only the stopping instance: a clean error, not a hang
			t.Fatalf("waiter got %v, want ErrStopped", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("the waiter kept waiting for the slot of a retired instance")
	}
}

func TestBackendSwitchClearsInstallErrorAndAlreadyInstalledBeginInstall(t *testing.T) {
	ctx := context.Background()
	l := newFakeLauncher(false)
	l.hw = llamacpp.HardwareInfo{NVIDIA: true}
	l.installFn = func(context.Context, func(string, int64)) error {
		return errors.New("network timeout")
	}
	fx := newFixture(t, l)
	fx.setConfig(func(c *Config) { c.Backend = "cuda" })
	if err := fx.m.Install(ctx); err == nil {
		t.Fatal("expected install error")
	}
	if st := fx.m.Status(ctx); st.State != "failed" {
		t.Fatalf("state = %q, want failed", st.State)
	}
	// Switching to an already-installed CPU backend clears lastErrCode and reports ready.
	l.mu.Lock()
	l.verified = true
	l.mu.Unlock()
	fx.setConfig(func(c *Config) { c.Backend = "cpu" })
	if st := fx.m.Status(ctx); st.State != "ready" || st.Download.ErrorCode != "" {
		t.Fatalf("after backend switch state = %+v, want ready without error", st)
	}
	// Also BeginInstall on an already-installed runtime clears any stale error/fallback.
	fx.m.mu.Lock()
	fx.m.lastErrCode = "download_failed"
	fx.m.gpuFailed = true
	fx.m.failedFor = "cpu"
	fx.m.mu.Unlock()
	done, err := fx.m.BeginInstall(ctx)
	if err != nil {
		t.Fatalf("BeginInstall: %v", err)
	}
	<-done
	if st := fx.m.Status(ctx); st.State != "ready" || st.Download.ErrorCode != "" || st.Fallback {
		t.Fatalf("after BeginInstall state = %+v, want ready with cleared error/fallback", st)
	}
}

func TestRetireGracefullyPreservesContextError(t *testing.T) {
	l := newFakeLauncher(true)
	entered := make(chan struct{})
	release := make(chan struct{})
	l.launchFn = func(context.Context, LaunchSpec) (Process, error) {
		p := l.newProc(false)
		p.chatFn = func(context.Context, ChatRequest, func(string)) (ChatStats, error) {
			close(entered)
			<-release
			return ChatStats{}, fmt.Errorf("upstream: %w", ErrContext)
		}
		return p, nil
	}
	fx := newFixture(t, l)
	instA := fx.acquire("a")

	chatErr := make(chan error, 1)
	go func() {
		_, err := instA.Chat(context.Background(), ChatRequest{Messages: []Message{{Role: "user", Content: "hi"}}}, nil)
		chatErr <- err
	}()
	<-entered

	// Trigger graceful retirement while chat is active.
	fx.setConfig(func(c *Config) { c.ContextSize = 8192 })
	doneNew := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		lease, err := fx.m.Acquire(ctx, fx.model("a"))
		if err == nil {
			lease.Release()
		}
		doneNew <- err
	}()
	waitFor(t, "retiring set", func() bool {
		fx.m.mu.Lock()
		defer fx.m.mu.Unlock()
		return len(fx.m.retiring) == 1
	})
	close(release)
	got := <-chatErr
	instA.Release()
	if !errors.Is(got, ErrContext) {
		t.Fatalf("Instance.Chat err = %v, want ErrContext (not ErrStopped)", got)
	}
	if err := <-doneNew; err != nil {
		t.Fatalf("replacement Acquire err = %v", err)
	}
}

func TestStopKeyStopsOnlyTargetKey(t *testing.T) {
	l := newFakeLauncher(true)
	fx := newFixture(t, l)
	fx.acquire("a").Release()
	fx.acquire("b").Release()
	fx.m.StopKey(context.Background(), "a")
	if !l.procs[0].isStopped() {
		t.Fatal("instance a was not stopped")
	}
	if l.procs[1].isStopped() {
		t.Fatal("instance b should remain running")
	}
	st := fx.m.Status(context.Background())
	if len(st.Instances) != 1 || st.Instances[0].Key != "b" {
		t.Fatalf("remaining instances = %+v, want [b]", st.Instances)
	}
}
