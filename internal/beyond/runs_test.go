package beyond

import (
	"context"
	"testing"
	"time"
)

func TestRunPollIncludesPublishedSummary(t *testing.T) {
	run := NewRun("id", KindStuhkreis, nil, nil, nil)
	turn := run.Publish("turn", map[string]any{"text": "turn"}, map[string]any{"turns": []string{"turn"}})
	summary := run.Publish("summary", map[string]any{"text": "closing"}, map[string]any{"summary": "closing"})
	end := run.SetStatus(StatusFinished, ReasonLimit)
	update := run.Poll(0)
	if update.Seq != end.Seq || update.Status != StatusFinished || update.Snapshot["summary"] != "closing" || len(update.Events) != 3 {
		t.Fatalf("first poll = %+v", update)
	}
	incremental := run.Poll(turn.Seq)
	if incremental.Snapshot != nil || len(incremental.Events) != 2 || incremental.Events[0].Seq != summary.Seq {
		t.Fatalf("incremental poll = %+v", incremental)
	}
}

func TestRunEventsHaveAMonotoneSequence(t *testing.T) {
	run := NewRun("r1", KindStuhkreis, nil, nil, nil)
	for i := 1; i <= 5; i++ {
		ev := run.Append("turn", map[string]any{"seat": i})
		if ev.Seq != int64(i) {
			t.Fatalf("event %d has seq %d", i, ev.Seq)
		}
	}
	events, resync := run.Events(0)
	if resync {
		t.Fatal("a fresh run must not ask for a resync")
	}
	if len(events) != 5 || events[0].Seq != 1 || events[4].Seq != 5 {
		t.Fatalf("events = %+v", events)
	}
	events, resync = run.Events(3)
	if resync || len(events) != 2 || events[0].Seq != 4 {
		t.Fatalf("since 3: %+v (resync %v)", events, resync)
	}
	if events, resync = run.Events(5); resync || len(events) != 0 {
		t.Fatalf("since the newest: %+v (resync %v)", events, resync)
	}
	if events, resync = run.Events(99); resync || len(events) != 0 {
		t.Fatalf("since the future: %+v (resync %v)", events, resync)
	}
	if status, reason, seq := run.State(); status != StatusStarting || reason != "" || seq != 5 {
		t.Fatalf("state = %s %q %d", status, reason, seq)
	}
}

func TestRunBufferKeepsTheNewestThousandEvents(t *testing.T) {
	run := NewRun("r1", KindRobinson, nil, nil, nil)
	const total = EventBuffer + 200
	for i := 0; i < total; i++ {
		run.Append("action", map[string]any{"n": i})
	}
	events, resync := run.Events(0)
	if !resync {
		t.Fatal("a client at 0 must be told to resync after the buffer dropped events")
	}
	if len(events) != EventBuffer {
		t.Fatalf("got %d events, want %d", len(events), EventBuffer)
	}
	if events[0].Seq != int64(total-EventBuffer+1) || events[len(events)-1].Seq != int64(total) {
		t.Fatalf("buffer covers seq %d..%d", events[0].Seq, events[len(events)-1].Seq)
	}
	// A client that is exactly one behind the buffer needs no resync.
	if _, resync := run.Events(int64(total - EventBuffer)); resync {
		t.Fatal("a client at the oldest buffered event must not resync")
	}
	// A negative cursor is treated like 0.
	if events, resync = run.Events(-5); !resync || len(events) != EventBuffer {
		t.Fatalf("negative cursor: %d events, resync %v", len(events), resync)
	}
}

func TestRunStatusEventsAndSnapshot(t *testing.T) {
	run := NewRun("r1", KindStuhkreis, map[string]any{"cast": "c1"}, nil, nil)
	ev := run.SetStatus(StatusRunning, "")
	if ev.Type != "status" || ev.Data["status"] != "running" {
		t.Fatalf("status event = %+v", ev)
	}
	if _, ok := ev.Data["reason"]; ok {
		t.Fatal("an empty reason must not be sent")
	}
	ev = run.SetStatus(StatusFinished, ReasonLimit)
	if ev.Data["reason"] != ReasonLimit {
		t.Fatalf("reason = %v", ev.Data["reason"])
	}
	if status, reason, _ := run.State(); status != StatusFinished || reason != ReasonLimit {
		t.Fatalf("state = %s %q", status, reason)
	}
	if run.Active() {
		t.Fatal("a finished run is active")
	}
	if snap := run.Snapshot(); snap["cast"] != "c1" {
		t.Fatalf("snapshot = %+v", snap)
	}
	run.SetSnapshot(map[string]any{"cast": "c2"})
	if snap := run.Snapshot(); snap["cast"] != "c2" {
		t.Fatalf("snapshot after update = %+v", snap)
	}
}

func TestRunStopCancelsTheContextOnce(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	run := NewRun("r1", KindRobinson, nil, cancel, nil)
	if !run.Active() {
		t.Fatal("a starting run is not active")
	}
	if !run.Stop() {
		t.Fatal("Stop did not report an active run")
	}
	if status, _, _ := run.State(); status != StatusStopping {
		t.Fatalf("status = %s", status)
	}
	select {
	case <-ctx.Done():
	case <-time.After(time.Second):
		t.Fatal("Stop did not cancel the run context")
	}
	run.SetStatus(StatusStopped, ReasonStopped)
	if run.Stop() {
		t.Fatal("a stopped run must not report an active stop")
	}
}

func TestStoreEnforcesTheParallelLimit(t *testing.T) {
	store := NewStore(2, nil)
	first, err := store.Create(KindStuhkreis, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := store.Create(KindRobinson, nil, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Create(KindRobinson, nil, nil); err != ErrBusy {
		t.Fatalf("third run: %v, want ErrBusy", err)
	}
	if store.Active() != 2 {
		t.Fatalf("active = %d", store.Active())
	}
	first.SetStatus(StatusFinished, ReasonLimit)
	if _, err := store.Create(KindStuhkreis, nil, nil); err != nil {
		t.Fatalf("run after a finished one: %v", err)
	}
	if store.Len() != 3 {
		t.Fatalf("len = %d", store.Len())
	}
}

func TestStoreRunIDsAreUniqueAndLookupWorks(t *testing.T) {
	store := NewStore(4, nil)
	seen := map[string]bool{}
	for i := 0; i < 4; i++ {
		run, err := store.Create(KindStuhkreis, nil, nil)
		if err != nil {
			t.Fatal(err)
		}
		if len(run.ID) != 32 {
			t.Fatalf("run id %q has %d characters", run.ID, len(run.ID))
		}
		if seen[run.ID] {
			t.Fatalf("duplicate run id %s", run.ID)
		}
		seen[run.ID] = true
		got, ok := store.Get(run.ID)
		if !ok || got != run {
			t.Fatalf("Get(%s) = %v (%v)", run.ID, got, ok)
		}
	}
	if _, ok := store.Get("missing"); ok {
		t.Fatal("Get found an unknown id")
	}
	if store.Stop("missing") {
		t.Fatal("Stop reported an unknown id as stopped")
	}
}

func TestStoreStopAll(t *testing.T) {
	store := NewStore(4, nil)
	var runs []*Run
	for i := 0; i < 3; i++ {
		run, err := store.Create(KindRobinson, nil, func() {})
		if err != nil {
			t.Fatal(err)
		}
		runs = append(runs, run)
	}
	runs[0].SetStatus(StatusFinished, ReasonLimit)
	if stopped := store.StopAll(); stopped != 2 {
		t.Fatalf("StopAll stopped %d runs, want 2", stopped)
	}
	for _, run := range runs[1:] {
		if status, _, _ := run.State(); status != StatusStopping {
			t.Fatalf("run %s has status %s", run.ID, status)
		}
	}
}

func TestStoreSweepDropsExpiredAndSurplusRuns(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }
	store := NewStore(4, clock)

	old, err := store.Create(KindStuhkreis, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	old.SetStatus(StatusFinished, ReasonLimit)
	now = now.Add(RunRetention + time.Minute)
	keep, err := store.Create(KindStuhkreis, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	keep.SetStatus(StatusFinished, ReasonLimit)
	store.Sweep()
	if _, ok := store.Get(old.ID); ok {
		t.Fatal("an expired run is still stored")
	}
	if _, ok := store.Get(keep.ID); !ok {
		t.Fatal("a recent run was dropped")
	}

	// Surplus: more than MaxKeptRuns finished runs; the oldest go first.
	for i := 0; i < MaxKeptRuns+5; i++ {
		now = now.Add(time.Second)
		run, err := store.Create(KindStuhkreis, nil, nil)
		if err != nil {
			t.Fatal(err)
		}
		run.SetStatus(StatusFinished, ReasonLimit)
	}
	store.Sweep()
	if store.Len() > MaxKeptRuns {
		t.Fatalf("store keeps %d runs, want at most %d", store.Len(), MaxKeptRuns)
	}
	if _, ok := store.Get(keep.ID); ok {
		t.Fatal("the oldest finished run survived the surplus sweep")
	}
}

func TestStoreKeepsActiveRunsWhenSweeping(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	store := NewStore(4, func() time.Time { return now })
	run, err := store.Create(KindRobinson, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	now = now.Add(2 * RunRetention)
	store.Sweep()
	if _, ok := store.Get(run.ID); !ok {
		t.Fatal("an active run was swept")
	}
}
