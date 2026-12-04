// Package chatrt supervises the llama.cpp runtime of the Chibi Sensei test chat: it installs the pinned
// llama-server into its own cache, starts at most MaxInstances loopback child processes and streams chat
// completions from them. It imports no other Chibi Sensei package.
package chatrt

import (
	"context"
	"log/slog"
	"sort"
	"sync"
	"time"

	"aurago/internal/fileutil"
	"aurago/internal/llamacpp"
)

// Manager owns the install state and the child processes. The mutex is never held across a launcher call.
type Manager struct {
	cfg      func() Config
	launcher Launcher
	log      *slog.Logger
	now      func() time.Time

	reapEvery time.Duration
	busyWait  time.Duration
	freeDisk  func(path string) (int64, error)

	life       context.Context
	lifeCancel context.CancelFunc
	wg         sync.WaitGroup // install and start goroutines

	mu            sync.Mutex
	res           *resolution
	installed     *bool
	verifyMu      sync.Mutex
	inst          *installOp
	lastErrCode   string
	gpuFailed     bool
	failedFor     string // backend the sticky fallback belongs to
	instances     map[string]*instance
	retiring      map[*instance]struct{} // retired instances (replaced or evicted) whose process is not yet gone; counted in draining
	draining      int                    // instances taken out of the map whose process is not yet stopped; guarded by mu, counted against MaxInstances
	closed        bool
	reaperStarted bool
	reaperDone    chan struct{}
}

// instance is one child process and its bookkeeping. Fields below ready are guarded by Manager.mu.
type instance struct {
	key         string
	backend     string
	selected    string          // backend the start was resolved for (backend differs after a CPU fallback)
	ctxSize     int             // --ctx-size the child was started with
	predecessor <-chan struct{} // closed when the replaced instance's process is gone; the start waits for it
	gone        chan struct{}   // closed when this instance was retired and its process is gone
	kill        chan struct{}   // closed by StopAll or Close: a retiring instance stops without waiting for its request
	killed      bool
	retired     chan struct{} // closed when retire marked the instance stopping: waiters for its slot retry on the new instance
	gpuVerified bool
	proc        Process
	started     time.Time
	lastUsed    time.Time
	ready        chan struct{} // closed when the start ended (startErr tells how)
	startDone    chan struct{} // closed when startInstance finishes (including stopping a late child)
	startErr     error
	slot         chan struct{} // capacity 1: held by the lease that runs a request
	waiters      int
	stopping     bool
	forceStopped bool // true when stopped explicitly via StopAll, StopKey, Close, or reaper
	drainStart   bool // removed while still starting: startInstance ends the drain after its process is stopped
	cancelStart  context.CancelFunc
}

// NewManager builds a manager. cfg is read on every call, so configuration changes apply at once.
func NewManager(cfg func() Config, launcher Launcher, log *slog.Logger) *Manager {
	if log == nil {
		log = slog.Default()
	}
	life, cancel := context.WithCancel(context.Background())
	return &Manager{
		cfg: cfg, launcher: launcher, log: log, now: time.Now,
		reapEvery: 30 * time.Second, busyWait: 30 * time.Second, freeDisk: fileutil.FreeDiskBytes,
		life: life, lifeCancel: cancel, instances: map[string]*instance{},
		retiring: map[*instance]struct{}{},
	}
}

// Start runs the idle reaper until ctx ends or the manager is closed. It is idempotent.
func (m *Manager) Start(ctx context.Context) {
	m.mu.Lock()
	if m.reaperStarted || m.closed {
		m.mu.Unlock()
		return
	}
	m.reaperStarted = true
	m.reaperDone = make(chan struct{})
	done, every := m.reaperDone, m.reapEvery
	m.mu.Unlock()
	go func() {
		defer close(done)
		ticker := time.NewTicker(every)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-m.life.Done():
				return
			case <-ticker.C:
				m.reapOnce()
			}
		}
	}()
}

// reapOnce stops idle instances (every instance when the runtime is disabled) and drops dead ones.
func (m *Manager) reapOnce() {
	cfg := m.cfg()
	idle := time.Duration(cfg.IdleMinutes) * time.Minute
	now := m.now()
	var stop []Process
	m.mu.Lock()
	for key, in := range m.instances {
		if in.stopping {
			continue
		}
		var reap bool
		switch {
		case !cfg.Enabled:
			reap = true
		case isReady(in) && procDead(in):
			reap = true
		case isReady(in) && len(in.slot) == 0 && in.waiters == 0 && now.Sub(in.lastUsed) >= idle:
			reap = true
		}
		if reap {
			if p := m.takeOutLocked(key, in); p != nil {
				stop = append(stop, p)
			}
		}
	}
	m.mu.Unlock()
	m.stopDraining(stop)
}

// takeOutLocked removes an instance from the map for stopping and keeps it counted (draining) until its process
// has stopped. It returns the process to stop, or nil while the instance still starts: startInstance then stops
// the new process itself and ends the drain. Called with m.mu held.
func (m *Manager) takeOutLocked(key string, in *instance) Process {
	in.stopping = true
	in.forceStopped = true
	in.cancelStart()
	delete(m.instances, key)
	m.draining++
	if in.proc == nil {
		in.drainStart = true
		return nil
	}
	return in.proc
}

// stopDraining stops processes taken out by takeOutLocked, without holding m.mu, and ends their drain.
func (m *Manager) stopDraining(procs []Process) {
	for _, p := range procs {
		if err := p.Stop(); err != nil {
			// Stop gave up, but the child may still be alive: the slot stays counted until it is really gone.
			go func(p Process) {
				<-p.Done()
				m.mu.Lock()
				m.draining--
				m.mu.Unlock()
			}(p)
			continue
		}
		m.mu.Lock()
		m.draining--
		m.mu.Unlock()
	}
}

// stopAndWait stops a process and, when Stop gave up, waits until it is really gone (or ctx ends).
func stopAndWait(ctx context.Context, p Process) {
	if err := p.Stop(); err != nil {
		select {
		case <-p.Done():
		case <-ctx.Done():
		}
	}
}

// retireLocked takes an instance that is already out of the map into the retiring set and counts it as draining
// until its process is gone. It returns the channel that closes then; the replacement's start waits for it.
// Called with m.mu held.
func (m *Manager) retireLocked(old *instance) <-chan struct{} {
	m.draining++
	m.retiring[old] = struct{}{}
	m.wg.Add(1)
	go m.retire(old)
	return old.gone
}

// retire ends a retired instance: it waits for the start to end, then for the running request (the slot; StopAll
// and Close skip that wait and end the request with ErrStopped), stops the process and ends the drain.
func (m *Manager) retire(old *instance) {
	defer m.wg.Done()
	<-old.ready
	m.mu.Lock()
	old.stopping = true // waiters that attach later or still wait for the slot retry on the new instance
	close(old.retired)
	proc := old.proc
	m.mu.Unlock()
	if proc != nil {
		select {
		case old.slot <- struct{}{}: // never released: the instance is dead afterwards
		case <-old.kill:
		}
		stopAndWait(context.Background(), proc)
	}
	m.mu.Lock()
	delete(m.retiring, old)
	m.draining--
	m.mu.Unlock()
	close(old.gone)
}

// killRetiringLocked tells every retiring instance to stop now and returns their gone channels. Called with m.mu
// held.
func (m *Manager) killRetiringLocked() []chan struct{} {
	var gone []chan struct{}
	for old := range m.retiring {
		if !old.killed {
			old.killed = true
			old.forceStopped = true
			close(old.kill)
			old.cancelStart()
		}
		gone = append(gone, old.gone)
	}
	return gone
}

// isReady reports a finished, successful start. Guarded by Manager.mu for startErr and proc.
func isReady(in *instance) bool {
	select {
	case <-in.ready:
		return in.startErr == nil && in.proc != nil
	default:
		return false
	}
}

func procDead(in *instance) bool {
	if in.proc == nil {
		return false
	}
	select {
	case <-in.proc.Done():
		return true
	default:
		return false
	}
}

// Status reports the runtime state. It may run the hardware probe once (auto backend) and the install check once.
func (m *Manager) Status(ctx context.Context) Status {
	cfg := m.cfg()
	st := Status{Build: llamacpp.Build, Requested: normalizeBackend(cfg.Backend)}
	var res resolution
	if cfg.Enabled {
		res = m.resolve(ctx)
		st.Selected = res.selected
		st.Download.Bytes = res.totalBytes()
		st.Download.Host = res.host()
	}
	installed := cfg.Enabled && !res.unsupported && m.Installed()
	m.mu.Lock()
	defer m.mu.Unlock()
	st.Fallback = m.gpuFailed
	st.Download.ErrorCode = m.lastErrCode
	if m.inst != nil {
		st.Download.DoneBytes = m.inst.doneTotal()
	}
	switch {
	case !cfg.Enabled:
		st.State = "disabled"
	case res.unsupported:
		st.State = "unsupported"
	case m.inst != nil:
		st.State = "installing"
	case m.lastErrCode != "":
		st.State = "failed"
	case installed:
		st.State = "ready"
	default:
		st.State = "not_installed"
	}
	now := m.now()
	for _, in := range m.instances {
		st.Instances = append(st.Instances, m.instanceStatus(in, now, res.selected))
	}
	sort.Slice(st.Instances, func(i, j int) bool { return st.Instances[i].Key < st.Instances[j].Key })
	return st
}

// instanceStatus is called with m.mu held.
func (m *Manager) instanceStatus(in *instance, now time.Time, selected string) InstanceStatus {
	s := InstanceStatus{Key: in.key, Backend: in.backend, GPUVerified: in.gpuVerified, Started: in.started.UTC().Format(time.RFC3339)}
	if s.Backend == "" {
		s.Backend = selected
	}
	switch {
	case in.stopping:
		s.State = "stopping"
	case !isReady(in):
		s.State = "starting"
	case len(in.slot) > 0:
		s.State = "busy"
	default:
		s.State = "ready"
		s.IdleSeconds = max(0, int(now.Sub(in.lastUsed).Seconds()))
	}
	return s
}

// StopAll stops every instance. Busy chats end with ErrStopped. It is idempotent.
func (m *Manager) StopAll(ctx context.Context) {
	var stop []Process
	var wait []<-chan struct{}
	m.mu.Lock()
	for key, in := range m.instances {
		if p := m.takeOutLocked(key, in); p != nil {
			stop = append(stop, p)
		} else if in.startDone != nil {
			wait = append(wait, in.startDone)
		}
	}
	for _, ch := range m.killRetiringLocked() {
		wait = append(wait, ch)
	}
	m.mu.Unlock()
	m.stopDraining(stop)
	if len(wait) == 0 {
		return
	}
	timer := time.NewTimer(stopWait + 5*time.Second) // a child that ignores its kill does not hold Close forever
	defer timer.Stop()
	for _, g := range wait {
		select {
		case <-g:
		case <-ctx.Done():
			return
		case <-timer.C:
			return
		}
	}
}

// StopKey stops any active or retiring instance for key. Busy chats on that key end with ErrStopped.
func (m *Manager) StopKey(ctx context.Context, key string) {
	if key == "" {
		return
	}
	var stop []Process
	var wait []<-chan struct{}
	m.mu.Lock()
	if in, ok := m.instances[key]; ok {
		if p := m.takeOutLocked(key, in); p != nil {
			stop = append(stop, p)
		} else if in.startDone != nil {
			wait = append(wait, in.startDone)
		}
	}
	for old := range m.retiring {
		if old.key != key {
			continue
		}
		if !old.killed {
			old.killed = true
			old.forceStopped = true
			close(old.kill)
			old.cancelStart()
		}
		wait = append(wait, old.gone)
	}
	m.mu.Unlock()
	m.stopDraining(stop)
	if len(wait) == 0 {
		return
	}
	timer := time.NewTimer(stopWait + 5*time.Second)
	defer timer.Stop()
	for _, ch := range wait {
		select {
		case <-ch:
		case <-ctx.Done():
			return
		case <-timer.C:
			return
		}
	}
}

// Close ends installs, starts and children and waits for the reaper. Afterwards every call answers ErrClosed.
func (m *Manager) Close() {
	m.mu.Lock()
	m.closed = true
	done := m.reaperDone
	m.mu.Unlock()
	m.lifeCancel()
	m.StopAll(context.Background())
	if done != nil {
		select {
		case <-done:
		case <-time.After(5 * time.Second):
		}
	}
	finished := make(chan struct{})
	go func() { m.wg.Wait(); close(finished) }()
	select {
	case <-finished:
	case <-time.After(10 * time.Second):
		m.log.Warn("Chibi Sensei chat runtime close timed out waiting for background work")
	}
}
