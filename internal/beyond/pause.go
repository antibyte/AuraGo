package beyond

import (
	"context"
	"errors"
	"maps"
	"time"
)

// PauseLimit is shared by all pauses in one run. A paused run still occupies
// its parallel slot and, for Oracle, the village. Never keep either indefinitely.
const PauseLimit = 24 * time.Hour

type runClock struct {
	ctx            context.Context
	active, paused time.Duration
	deadline       time.Time
	timer          *time.Timer
}

// StartClock binds the worker's revocable context before publishing its ID.
// The parent also bounds the sum of active time and PauseLimit.
func (r *Run) StartClock(ctx context.Context, active time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.startClockLocked(ctx, active)
}

func (r *Run) startClockLocked(ctx context.Context, active time.Duration) {
	r.clock = &runClock{ctx: ctx, active: active, paused: PauseLimit}
	r.armLocked(active)
}

func (r *Run) armLocked(d time.Duration) {
	c := r.clock
	c.deadline = r.now().Add(d)
	var timer *time.Timer
	timer = time.AfterFunc(d, func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		// A stopped callback can already be waiting for the lock.
		if r.clock == c && c.timer == timer && r.cancel != nil {
			r.cancel()
		}
	})
	c.timer = timer
}

func (r *Run) releaseLocked() {
	if r.resume != nil {
		close(r.resume)
		r.resume = nil
	}
	if r.clock != nil {
		r.clock.timer.Stop()
		r.clock = nil
	}
}

func (r *Run) statusLocked() Status {
	if r.resume != nil {
		return StatusPaused
	}
	return r.status
}

// SetPaused is idempotent. Return the pause deadline for the programme.
func (r *Run) SetPaused(paused bool) (time.Time, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	c := r.clock
	if c == nil || c.ctx.Err() != nil || (r.status != StatusStarting && r.status != StatusRunning) {
		return time.Time{}, false
	}
	left := c.deadline.Sub(r.now())
	if left <= 0 {
		return time.Time{}, false
	}
	if paused != (r.resume != nil) {
		c.timer.Stop()
		if paused {
			c.active = left
			r.resume = make(chan struct{})
			r.armLocked(c.paused)
		} else {
			c.paused = left
			close(r.resume)
			r.resume = nil
			r.armLocked(c.active)
		}
		r.appendLocked("status", map[string]any{"status": string(r.statusLocked())})
	}
	return c.deadline, true
}

// WaitReady gates each model attempt, including retries. Workers also use
// readyLocked at publication so a late answer cannot advance a paused cursor.
func (r *Run) WaitReady() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.readyLocked()
}

func (r *Run) readyLocked() bool {
	for r.resume != nil {
		resume, ctx := r.resume, r.clock.ctx
		r.mu.Unlock()
		select {
		case <-ctx.Done():
		case <-resume:
		}
		r.mu.Lock()
		if ctx.Err() != nil {
			return false
		}
	}
	return r.status != StatusStopping && (r.clock == nil || r.clock.ctx.Err() == nil)
}

// FinishAtLimit checks the budget and parks the island under the same lock
// as a refill. A concurrent refill either extends this worker or starts one.
func (r *Run) FinishAtLimit(step int) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.readyLocked() || step <= r.budget {
		return false
	}
	r.setStatusLocked(StatusFinished, ReasonLimit)
	return true
}

var ErrRunEnded = errors.New("beyond: run cannot be extended")

// Refill reserves a new parallel slot only for an exhausted island. The
// caller owns cancel unless this operation transfers it to a new worker.
func (s *Store) Refill(r *Run, steps int, ctx context.Context, cancel context.CancelFunc, active time.Duration) (int, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepLocked()
	if r == nil || s.runs[r.ID] != r || r.Kind != KindRobinson || steps < 1 || ctx.Err() != nil {
		return 0, false, ErrRunEnded
	}
	// The island itself can finish between counting and locking it.
	busy := s.activeLocked(r) >= s.maxParallel
	r.mu.Lock()
	defer r.mu.Unlock()
	resume := r.status == StatusFinished && r.reason == ReasonLimit
	if resume {
		if busy {
			return 0, false, ErrBusy
		}
		r.cancel = cancel
		r.startClockLocked(ctx, active)
		r.setStatusLocked(StatusRunning, "")
	} else if r.status != StatusRunning && r.status != StatusStarting {
		return 0, false, ErrRunEnded
	}
	r.budget += steps
	if r.snapshot != nil {
		r.snapshot = maps.Clone(r.snapshot)
		r.snapshot["budget"] = r.budget
	}
	return r.budget, resume, nil
}
