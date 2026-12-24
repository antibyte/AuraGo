package beyond

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"sync"
	"time"
)

// Kind is the experiment a run belongs to.
type Kind string

const (
	KindStuhkreis Kind = "stuhkreis"
	KindRobinson  Kind = "robinson"
)

// Status is the lifecycle state of a run.
type Status string

const (
	StatusStarting Status = "starting"
	StatusRunning  Status = "running"
	StatusPaused   Status = "paused"
	StatusStopping Status = "stopping"
	StatusStopped  Status = "stopped"
	StatusFinished Status = "finished"
	StatusFailed   Status = "failed"
)

// The reasons a run can end. They are language-neutral identifiers; the UI translates them.
const (
	ReasonLimit      = "limit"
	ReasonStopped    = "stopped"
	ReasonRevoked    = "revoked"
	ReasonProvider   = "provider"
	ReasonBudget     = "budget"
	ReasonDailyLimit = "daily_limit"
	ReasonNoModel    = "no_model"
	ReasonNoTools    = "no_tools"
	// ReasonInvalid is an answer that arrived but does not fit the required form.
	ReasonInvalid = "invalid"
	// ReasonCut is an answer the provider cut off at the token limit.
	ReasonCut = "cut"
	// ReasonUnusable is an answer that holds nothing the experiment can use.
	ReasonUnusable = "unusable"
	// ReasonWithheld is a prompt the injection scan kept from the provider.
	ReasonWithheld = "withheld"
	// ReasonContext is a prompt that does not fit the context of the model.
	ReasonContext   = "context"
	ReasonDead      = "dead"
	ReasonGaveUp    = "gave_up"
	ReasonTimeLimit = "time_limit"
)

const (
	// EventBuffer is the number of events a run keeps for polling clients.
	EventBuffer = 1000
	// MaxKeptRuns bounds the store; the oldest finished runs are dropped first.
	MaxKeptRuns = 21
	// RunRetention is how long a finished run stays readable.
	RunRetention = 30 * time.Minute
)

// ErrBusy is returned when the configured number of parallel runs is already in use.
var ErrBusy = errors.New("beyond: too many parallel runs")

// Event is one entry of a run's event stream. Data is language-neutral: identifiers, numbers and
// types only; the UI translates it.
type Event struct {
	Seq  int64          `json:"seq"`
	Type string         `json:"type"`
	Data map[string]any `json:"data,omitempty"`
}

// Run is one experiment run: a server goroutine with an event list and a monotone sequence number.
// The store owns the runs; clients poll them and never hold game state of their own.
type Run struct {
	ID   string
	Kind Kind

	mu       sync.Mutex
	status   Status
	reason   string
	seq      int64
	events   []Event
	snapshot map[string]any
	cancel   context.CancelFunc
	created  time.Time
	updated  time.Time
	now      func() time.Time
	resume   chan struct{}
	clock    *runClock
	// budget is the number of steps the run may take in all; it can grow while the run goes on.
	budget int
}

// NewRun makes a run in the starting state. A nil clock means time.Now.
func NewRun(id string, kind Kind, snapshot map[string]any, cancel context.CancelFunc, now func() time.Time) *Run {
	if now == nil {
		now = time.Now
	}
	t := now()
	return &Run{
		ID: id, Kind: kind, status: StatusStarting, snapshot: snapshot, cancel: cancel,
		created: t, updated: t, now: now,
	}
}

// Append adds an event and returns it with its sequence number. The sequence is strictly monotone;
// the buffer keeps the newest EventBuffer events.
func (r *Run) Append(typ string, data map[string]any) Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.readyLocked() {
		return Event{}
	}
	return r.appendLocked(typ, data)
}

// Publish advances the event sequence and its snapshot together.
func (r *Run) Publish(typ string, data, snapshot map[string]any) Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.readyLocked() {
		return Event{}
	}
	if r.Kind == KindRobinson && typ == "action" {
		// A refill may have landed while the worker prepared this step.
		data["budget"], snapshot["budget"] = r.budget, r.budget
	}
	r.snapshot = snapshot
	return r.appendLocked(typ, data)
}

func (r *Run) appendLocked(typ string, data map[string]any) Event {
	r.seq++
	ev := Event{Seq: r.seq, Type: typ, Data: data}
	r.events = append(r.events, ev)
	if len(r.events) > EventBuffer {
		r.events = r.events[len(r.events)-EventBuffer:]
	}
	r.updated = r.now()
	return ev
}

// Events returns the events with a sequence number greater than since. When the client has fallen
// behind the buffer, resync is true and the caller should send the snapshot as well.
func (r *Run) Events(since int64) (events []Event, resync bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.eventsLocked(since)
}

func (r *Run) eventsLocked(since int64) (events []Event, resync bool) {
	if since < 0 {
		since = 0
	}
	oldest := r.seq - int64(len(r.events)) + 1 // sequence number of the first buffered event
	if since < oldest-1 {
		resync = true
		since = oldest - 1
	}
	for _, ev := range r.events {
		if ev.Seq > since {
			events = append(events, ev)
		}
	}
	return events, resync
}

// RunUpdate is a consistent view of the state at a polling cursor.
type RunUpdate struct {
	PauseRemainingMS int64
	Status           Status
	Reason           string
	Seq              int64
	Events           []Event
	Resync           bool
	Snapshot         map[string]any
}

func (r *Run) Poll(since int64) RunUpdate {
	r.mu.Lock()
	defer r.mu.Unlock()
	events, resync := r.eventsLocked(since)
	update := RunUpdate{Status: r.statusLocked(), Reason: r.reason, Seq: r.seq, Events: events, Resync: resync}
	if r.resume != nil {
		update.PauseRemainingMS = max(0, r.clock.deadline.Sub(r.now()).Milliseconds())
	}
	if since == 0 || resync {
		update.Snapshot = r.snapshot
	}
	return update
}

// SetStatus records a new lifecycle state and its reason, and appends a status event.
func (r *Run) SetStatus(status Status, reason string) Event {
	r.mu.Lock()
	defer r.mu.Unlock()
	if status == StatusFinished || status == StatusFailed {
		if !r.readyLocked() {
			status, reason = StatusStopped, ReasonRevoked
			if r.status == StatusStopping {
				reason = ReasonStopped
			}
		}
	}
	return r.setStatusLocked(status, reason)
}

func (r *Run) setStatusLocked(status Status, reason string) Event {
	if status == StatusStopped || status == StatusFailed || status == StatusFinished {
		r.releaseLocked()
	}
	data := map[string]any{"status": string(status)}
	if reason != "" {
		data["reason"] = reason
	}
	r.status, r.reason = status, reason
	return r.appendLocked("status", data)
}

// State returns the current status, the reason and the newest sequence number.
func (r *Run) State() (Status, string, int64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.statusLocked(), r.reason, r.seq
}

// SetSnapshot replaces the state a resyncing client starts from.
func (r *Run) SetSnapshot(snapshot map[string]any) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.snapshot = snapshot
	r.updated = r.now()
}

// SetStepBudget sets the number of steps the run may take in all.
func (r *Run) SetStepBudget(n int) {
	if n < 0 {
		n = 0
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.budget = n
}

// StepBudget answers the number of steps the run may take in all.
func (r *Run) StepBudget() int {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.budget
}

// Snapshot returns the state a resyncing client starts from. The map must not be modified.
func (r *Run) Snapshot() map[string]any {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.snapshot
}

// Stop cancels the run. It reports whether the run was still active.
func (r *Run) Stop() bool {
	r.mu.Lock()
	active := r.status == StatusStarting || r.status == StatusRunning || r.status == StatusStopping
	if active && r.status != StatusStopping {
		r.status = StatusStopping
		r.releaseLocked()
	}
	cancel := r.cancel
	r.mu.Unlock()
	if !active {
		return false
	}
	if cancel != nil {
		cancel()
	}
	return true
}

// Active reports whether the run is still working.
func (r *Run) Active() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.status == StatusStarting || r.status == StatusRunning || r.status == StatusStopping
}

// Updated is the time of the last change.
func (r *Run) Updated() time.Time {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.updated
}

// Store keeps the runs of the desktop app in memory. Runs are lost on a server restart; version 1
// deliberately has no persistence.
type Store struct {
	mu          sync.RWMutex
	runs        map[string]*Run
	maxParallel int
	now         func() time.Time
}

// NewStore makes a store that allows maxParallel runs at the same time (at least one). A nil clock
// means time.Now.
func NewStore(maxParallel int, now func() time.Time) *Store {
	if maxParallel < 1 {
		maxParallel = 1
	}
	if now == nil {
		now = time.Now
	}
	return &Store{runs: make(map[string]*Run), maxParallel: maxParallel, now: now}
}

// SetMaxParallel changes the number of runs that may be active at the same time (at least one).
func (s *Store) SetMaxParallel(n int) {
	if n < 1 {
		n = 1
	}
	s.mu.Lock()
	s.maxParallel = n
	s.mu.Unlock()
}

// Create stores a new run. It returns ErrBusy when the parallel limit is reached.
func (s *Store) Create(kind Kind, snapshot map[string]any, cancel context.CancelFunc) (*Run, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepLocked()
	if s.activeLocked(nil) >= s.maxParallel {
		return nil, ErrBusy
	}
	id, err := newRunID()
	if err != nil {
		return nil, err
	}
	run := NewRun(id, kind, snapshot, cancel, s.now)
	s.runs[id] = run
	return run, nil
}

// Get returns the run with the given identifier.
func (s *Store) Get(id string) (*Run, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	run, ok := s.runs[id]
	return run, ok
}

// Stop cancels the run with the given identifier and reports whether it was still active.
func (s *Store) Stop(id string) bool {
	s.mu.RLock()
	run, ok := s.runs[id]
	s.mu.RUnlock()
	if !ok {
		return false
	}
	return run.Stop()
}

// StopAll cancels every active run, for example when the desktop switches to read-only.
func (s *Store) StopAll() int {
	s.mu.RLock()
	runs := make([]*Run, 0, len(s.runs))
	for _, r := range s.runs {
		runs = append(runs, r)
	}
	s.mu.RUnlock()
	stopped := 0
	for _, r := range runs {
		if r.Stop() {
			stopped++
		}
	}
	return stopped
}

// Active is the number of runs that are still working.
func (s *Store) Active() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.activeLocked(nil)
}

func (s *Store) activeLocked(except *Run) int {
	active := 0
	for _, r := range s.runs {
		if r != except && r.Active() {
			active++
		}
	}
	return active
}

// Len is the number of stored runs.
func (s *Store) Len() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.runs)
}

// Sweep drops finished runs that are older than the retention time, then the oldest finished runs
// until at most MaxKeptRuns remain.
func (s *Store) Sweep() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepLocked()
}

func (s *Store) sweepLocked() {
	now := s.now()
	type entry struct {
		id      string
		updated time.Time
	}
	var finished []entry
	for id, r := range s.runs {
		if r.Active() {
			continue
		}
		if now.Sub(r.Updated()) > RunRetention {
			delete(s.runs, id)
			continue
		}
		finished = append(finished, entry{id: id, updated: r.Updated()})
	}
	for len(s.runs) > MaxKeptRuns && len(finished) > 0 {
		oldest := 0
		for i, e := range finished {
			if e.updated.Before(finished[oldest].updated) {
				oldest = i
			}
		}
		delete(s.runs, finished[oldest].id)
		finished = append(finished[:oldest], finished[oldest+1:]...)
	}
}

func newRunID() (string, error) {
	var buf [16]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf[:]), nil
}
