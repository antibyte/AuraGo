package chatrt

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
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
	fx.m.StopAll(context.Background())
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
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()
	err := waitHealthy(context.Background(), done, srv.URL, nil)
	if !errors.Is(err, errProcessExited) {
		t.Fatalf("waitHealthy = %v, want errProcessExited", err)
	}
}
