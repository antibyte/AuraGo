package beyond

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestPauseRetainsTimeAndStopsPublication(t *testing.T) {
	now := time.Now()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	run := NewRun("r", KindOracle, nil, cancel, func() time.Time { return now })
	run.StartClock(ctx, time.Minute)
	now = now.Add(17 * time.Second)
	until, ok := run.SetPaused(true)
	if !ok || until.Sub(now) != PauseLimit || !run.Active() {
		t.Fatal("starting run did not pause")
	}
	first := run.Poll(0)
	now = now.Add(3 * time.Hour)
	if again, ok := run.SetPaused(true); !ok || !again.Equal(until) || run.Poll(0).Seq != first.Seq {
		t.Fatal("duplicate pause reset the deadline or cursor")
	}
	left, ok := run.SetPaused(false)
	if !ok || left.Sub(now) != 43*time.Second || !run.StartEpisode() {
		t.Fatal("active time was lost")
	}
	if next, ok := run.SetPaused(true); !ok || !next.Equal(until) {
		t.Fatal("resume reset the pause allowance")
	}
	wrote := false
	done := make(chan struct{})
	go func() {
		defer close(done)
		run.CompleteDay(func() (map[string]any, map[string]any, error) {
			wrote = true
			return nil, nil, nil
		})
	}()
	select {
	case <-done:
		t.Fatal("paused day did not wait")
	case <-time.After(20 * time.Millisecond):
	}
	if !run.Stop() {
		t.Fatal("paused run could not stop")
	}
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("stop did not unblock save")
	}
	if wrote || run.Poll(0).Status != StatusStopping {
		t.Fatal("stopped day was saved")
	}
}

func TestPauseRefillSerializesWorkerAndCapacity(t *testing.T) {
	store := NewStore(1, nil)
	island, _ := store.Create(KindRobinson, map[string]any{"budget": 1}, nil)
	island.SetStepBudget(1)
	island.SetStatus(StatusFinished, ReasonLimit)
	other, _ := store.Create(KindStuhkreis, nil, nil)
	if _, _, err := store.Refill(island, 1, t.Context(), func() {}, time.Hour); !errors.Is(err, ErrBusy) {
		t.Fatal("refill exceeded parallel limit")
	}
	other.SetStatus(StatusStopped, ReasonStopped)
	var workers atomic.Int32
	var wg sync.WaitGroup
	for range 10 {
		wg.Go(func() {
			_, start, err := store.Refill(island, 1, t.Context(), func() {}, time.Hour)
			if err != nil {
				t.Error(err)
			}
			if start {
				workers.Add(1)
			}
		})
	}
	wg.Wait()
	island.Publish("action", map[string]any{}, map[string]any{"budget": 1})
	view := island.Poll(0)
	if view.Snapshot["budget"] != 11 || view.Events[len(view.Events)-1].Data["budget"] != 11 {
		t.Fatal("late action overwrote a refill")
	}
	if workers.Load() != 1 || island.StepBudget() != 11 || island.FinishAtLimit(11) || !island.FinishAtLimit(12) {
		t.Fatal("lost steps or duplicated worker")
	}
}
