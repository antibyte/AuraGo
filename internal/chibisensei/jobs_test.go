package chibisensei

import (
	"context"
	"errors"
	"testing"
	"time"
)

func waitJob(t *testing.T, st *Store, id string) Job {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		j, err := st.GetJob(context.Background(), id)
		if err != nil {
			t.Fatal(err)
		}
		if j.terminal() {
			return j
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("job did not finish")
	return Job{}
}

func TestRunnerLifecycleAndHub(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, err := st.CreateProject(ctx, ProjectInput{Name: "Bot", Recipe: RecipeAssistant})
	if err != nil {
		t.Fatal(err)
	}
	hub := NewHub()
	events, cancelSub, err := hub.Subscribe(p.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer cancelSub()
	r := NewRunner(st, hub)
	defer r.Close()

	released := make(chan struct{}, 4)
	release := func() { released <- struct{}{} }
	block := make(chan struct{})
	first, err := r.Start(ctx, release, p.ID, "import_file", map[string]string{"a": "b"}, 10, func(ctx context.Context, report func(Progress)) (JobResult, error) {
		report(Progress{Done: 1, Total: 10, Phase: "importing"})
		select {
		case <-block:
		case <-ctx.Done():
		}
		return JobResult{RowsAdded: 1}, ctx.Err()
	})
	if err != nil || first.State != JobRunning {
		t.Fatalf("start: %+v %v", first, err)
	}
	if _, err := r.Start(ctx, nil, p.ID, "import_file", nil, 0, nil); !errors.Is(err, ErrJobActive) {
		t.Fatalf("second import: %v", err)
	}
	ok, err := r.Start(ctx, nil, p.ID, "export", nil, 0, func(context.Context, func(Progress)) (JobResult, error) {
		return JobResult{RowsAdded: 3}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if j := waitJob(t, st, ok.ID); j.State != JobSucceeded || j.Result.RowsAdded != 3 {
		t.Fatalf("export: %+v", j)
	}
	j, err := r.Cancel(ctx, first.ID)
	if err != nil || j.State != JobCancelled || j.Result.RowsAdded != 1 {
		t.Fatalf("cancel: %+v %v", j, err)
	}
	select {
	case <-released:
	case <-time.After(time.Second):
		t.Fatal("release not called")
	}
	if again, err := r.Cancel(ctx, first.ID); err != nil || again.State != JobCancelled {
		t.Fatalf("cancel terminal: %+v %v", again, err)
	}
	if _, err := r.Cancel(ctx, "nope"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("cancel unknown: %v", err)
	}
	bad, err := r.Start(ctx, nil, p.ID, "clean", nil, 0, func(context.Context, func(Progress)) (JobResult, error) {
		return JobResult{}, &JobError{"x", "y"}
	})
	if err != nil {
		t.Fatal(err)
	}
	if j := waitJob(t, st, bad.ID); j.State != JobFailed || j.ErrorCode != "x" || j.Error != "y" {
		t.Fatalf("failed: %+v", j)
	}
	boom, _ := r.Start(ctx, nil, p.ID, "generate", nil, 0, func(context.Context, func(Progress)) (JobResult, error) {
		return JobResult{}, errors.New("secret cause")
	})
	if j := waitJob(t, st, boom.ID); j.ErrorCode != "internal" || j.Error != "The job failed." {
		t.Fatalf("internal: %+v", j)
	}

	seen := 0
	for drained := false; !drained; {
		select {
		case e := <-events:
			if e.Name == "job" {
				seen++
			}
		default:
			drained = true
		}
	}
	if seen < 4 {
		t.Fatalf("job events = %d", seen)
	}
	if list, err := st.ListJobs(ctx, p.ID, false); err != nil || len(list) != 4 {
		t.Fatalf("list: %d %v", len(list), err)
	}
	if list, _ := st.ListJobs(ctx, p.ID, true); len(list) != 0 {
		t.Fatalf("active list: %d", len(list))
	}

	if _, err := st.db.Exec(`INSERT INTO jobs(id,project_id,kind,state,created,updated) VALUES('stale',?,'export','running','t','t')`, p.ID); err != nil {
		t.Fatal(err)
	}
	if err := r.Recover(ctx); err != nil {
		t.Fatal(err)
	}
	if j, _ := st.GetJob(ctx, "stale"); j.State != JobFailed || j.ErrorCode != "interrupted" {
		t.Fatalf("recover: %+v", j)
	}

	full, cancelFull, err := hub.Subscribe("other")
	if err != nil {
		t.Fatal(err)
	}
	defer cancelFull()
	done := make(chan struct{})
	go func() {
		for i := 0; i < 100; i++ {
			hub.Publish("other", Event{Name: "rows", Data: i})
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Publish blocked on a full subscriber")
	}
	if len(full) != 32 {
		t.Fatalf("buffered = %d", len(full))
	}
}

func TestQueuedJobProgressPublishesRunningState(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, err := st.CreateProject(ctx, ProjectInput{Name: "Bot", Recipe: RecipeAssistant})
	if err != nil {
		t.Fatal(err)
	}
	hub := NewHub()
	events, cancelSub, err := hub.Subscribe(p.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer cancelSub()
	r := NewRunner(st, hub)
	defer r.Close()

	block := make(chan struct{})
	startSlot := func(name string) string {
		p2, err := st.CreateProject(ctx, ProjectInput{Name: name, Recipe: RecipeAssistant})
		if err != nil {
			t.Fatal(err)
		}
		j, err := r.Start(ctx, nil, p2.ID, "generate", nil, 0, func(ctx context.Context, _ func(Progress)) (JobResult, error) {
			select {
			case <-block:
			case <-ctx.Done():
			}
			return JobResult{}, nil
		})
		if err != nil {
			t.Fatal(err)
		}
		return j.ID
	}
	_ = startSlot("A")
	_ = startSlot("B")

	queuedDone := make(chan struct{})
	qj, err := r.Start(ctx, nil, p.ID, "generate", nil, 10, func(ctx context.Context, report func(Progress)) (JobResult, error) {
		time.Sleep(progressInterval + 50*time.Millisecond)
		report(Progress{Done: 1, Total: 10, Phase: "generating"})
		close(queuedDone)
		return JobResult{RowsAdded: 1}, nil
	})
	if err != nil || qj.State != JobQueued {
		t.Fatalf("queued start = %+v %v", qj, err)
	}
	close(block)
	<-queuedDone
	got := waitJob(t, st, qj.ID)
	if got.State != JobSucceeded {
		t.Fatalf("final job = %+v", got)
	}
	sawRunningProgress := false
	for drained := false; !drained; {
		select {
		case ev := <-events:
			if ev.Name != "job" {
				continue
			}
			j, ok := ev.Data.(Job)
			if !ok || j.ID != qj.ID {
				continue
			}
			if j.Progress.Done > 0 && j.State == JobQueued {
				t.Fatalf("progress update emitted stale queued state: %+v", j)
			}
			if j.Progress.Done > 0 && j.State == JobRunning {
				sawRunningProgress = true
			}
		default:
			drained = true
		}
	}
	if !sawRunningProgress {
		t.Fatal("expected at least one running progress event for queued job")
	}
}

// TestFailedSlotWaitDoesNoWork covers audit L4: a database error while taking the slot fails the job and fn only
// sees a cancelled context.
func TestFailedSlotWaitDoesNoWork(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, err := st.CreateProject(ctx, ProjectInput{Name: "Bot", Recipe: RecipeAssistant})
	if err != nil {
		t.Fatal(err)
	}
	r := NewRunner(st, NewHub())
	defer r.Close()
	r.slotWrite = func(context.Context, string, ...any) error { return errors.New("database is locked") }
	for i := 0; i < cap(r.slots); i++ {
		r.slots <- struct{}{} // all model slots busy: the job starts queued
	}
	seen := make(chan error, 1)
	job, err := r.Start(ctx, nil, p.ID, "generate", nil, 0, func(jctx context.Context, _ func(Progress)) (JobResult, error) {
		seen <- jctx.Err()
		return JobResult{}, jctx.Err()
	})
	if err != nil {
		t.Fatal(err)
	}
	<-r.slots // a slot frees up; taking it then fails on the database
	if got := <-seen; !errors.Is(got, context.Canceled) {
		t.Fatalf("job function saw context error %v, want canceled", got)
	}
	got := waitJob(t, st, job.ID)
	if got.State != JobFailed || got.ErrorCode != "internal" {
		t.Fatalf("job = %s %q, want failed internal", got.State, got.ErrorCode)
	}
}
