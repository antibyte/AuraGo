package chibisensei

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/kaggle"
)

type jobErrDriver struct {
	*fakeKaggle
	failJob  atomic.Bool
	jobCalls atomic.Int32
}

func (d *jobErrDriver) Job(ctx context.Context, id string) (kaggle.Job, error) {
	if d.failJob.Load() {
		d.jobCalls.Add(1)
		return kaggle.Job{}, errors.New("simulated job read error")
	}
	return d.fakeKaggle.Job(ctx, id)
}

func TestStepCleaningBoundsJobReadErrorsAndBadLogTail(t *testing.T) {
	t.Run("job read errors bounded", func(t *testing.T) {
		ctx := context.Background()
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.Script("upload_dataset_file", fakeOutcome{Polls: 5})
		}})
		drv := &jobErrDriver{fakeKaggle: fx.f}
		fx.o = NewOrchestrator(fx.st, fx.hub, fx.cat, drv, fx.dataDir, func() OrchestratorConfig { return fx.cfg })
		fx.o.now = fx.clk.Now

		// Advance until the first upload job is admitted and active in Remote.Jobs.
		r := fx.drive(func(r Run) bool {
			rec := r.Remote.Step("upload_train")
			return rec != nil && rec.JobID != "" && jobActive(rec.Status)
		})
		if _, err := fx.o.Cancel(ctx, r.ID); err != nil {
			t.Fatalf("cancel: %v", err)
		}
		// One step moves a cancelled non-running run into RunCleaning while the upload job record is still active.
		r = fx.drive(fx.untilState(RunCleaning))
		if r.State != RunCleaning {
			t.Fatalf("state = %s, want cleaning", r.State)
		}
		drv.failJob.Store(true)
		r = fx.drive(nil)
		if !RunTerminal(r.State) {
			t.Fatalf("run did not finish: %s/%s", r.State, r.ErrorCode)
		}
		if r.Remote.Attempts[stepCleanJobs] != maxStagedRounds-1 {
			t.Errorf("cleanup_jobs attempts = %d, want %d", r.Remote.Attempts[stepCleanJobs], maxStagedRounds-1)
		}
		if n := drv.jobCalls.Load(); n < maxStagedRounds {
			t.Errorf("drv.Job error count = %d, want >= %d", n, maxStagedRounds)
		}
	})

	t.Run("bad log tail does not block finish", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
		r := fx.drive(fx.untilState(RunCleaning))
		logPath := filepath.Join(ChibiDir(fx.dataDir), filepath.FromSlash(runRel(r.ID, outSubdir, logTailFileName)))
		_ = os.RemoveAll(logPath)
		if err := os.MkdirAll(logPath, 0o755); err != nil {
			t.Fatalf("mkdir log tail obstruction: %v", err)
		}
		r = fx.drive(nil)
		if r.State != RunSucceeded {
			t.Fatalf("run = %s/%s, want succeeded despite unreadable log tail", r.State, r.ErrorCode)
		}
	})
}

func TestDownloadRateLimitedWaitsRetryAfter(t *testing.T) {
	limited := fakeOutcome{Status: KaggleJobFailed, Error: "Kaggle quota or rate limit reached",
		Result: map[string]any{"http_status": 429, "retry_after_seconds": 90}}
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("download_kernel_output", limited)
	}})
	var waits []time.Duration
	for i := 0; i < 400; i++ {
		r := fx.get()
		if RunTerminal(r.State) {
			break
		}
		res, err := fx.o.step(context.Background(), r.ID)
		if err != nil {
			t.Fatal(err)
		}
		if res.wait > time.Minute {
			waits = append(waits, res.wait)
		}
		fx.clk.Advance(61 * time.Second)
	}
	r := fx.get()
	fx.assertSucceeded(r, cleanKinds)
	if len(waits) == 0 || waits[0] != 90*time.Second {
		t.Errorf("waits over a minute = %v, want 90s Retry-After first", waits)
	}
}

func TestUntrackedSessionToleratesTransientNotFound(t *testing.T) {
	running := fakeRead{Data: map[string]any{"status": "RUNNING"}}
	gone := fakeRead{Err: fakeNotFound()}
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown, Applied: true})
		// 1: start check (running)
		// 2-3: two transient 403s -> kept running (count 1, 2)
		// 4: running -> resets UntrackedNotFoundCount=0, UntrackedNotFoundSince=""
		// 5-7: three consecutive 403s spanning >= 60s -> transitions to downloading with NOT_FOUND
		// 8: cleanup recheck -> gone
		fx.f.ScriptRead("get_kernel_session_status", running, gone, gone, running, gone, gone, gone, gone)
	}})

	var seenCounts []int
	sawReset := false
	leftRunningWithNotFound := false
	for i := 0; i < 400; i++ {
		r := fx.get()
		if RunTerminal(r.State) {
			break
		}
		if _, err := fx.o.step(context.Background(), r.ID); err != nil {
			t.Fatal(err)
		}
		next := fx.get()
		if next.State == RunRunning && next.Remote.Untracked {
			c := next.Remote.UntrackedNotFoundCount
			if c > 0 && (len(seenCounts) == 0 || seenCounts[len(seenCounts)-1] != c) {
				seenCounts = append(seenCounts, c)
			}
			if len(seenCounts) >= 2 && c == 0 && next.Remote.UntrackedNotFoundSince == "" {
				sawReset = true
			}
		}
		if r.State == RunRunning && next.State == RunDownloading && next.Remote.RemoteStatus == "NOT_FOUND" {
			leftRunningWithNotFound = true
		}
		fx.clk.Advance(61 * time.Second)
	}
	if !sawReset {
		t.Errorf("expected transient 403 count (1, 2) to reset on RUNNING; seenCounts=%v", seenCounts)
	}
	if !leftRunningWithNotFound {
		t.Errorf("expected transition out of running after 3 consecutive 403s over >= 60s; seenCounts=%v", seenCounts)
	}
}
