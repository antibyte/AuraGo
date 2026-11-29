package chibisensei

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"aurago/internal/kaggle"
)

var cleanKinds = []string{"eval_samples", "gguf_tuned", "metrics", "status"}

func ownDataset() fakeRead {
	return fakeRead{Data: map[string]any{"ref": "tester/x", "isPrivate": true}}
}

// A4: a failed pre-delete read that is no "not found" is retried; the dataset is deleted after the 429.
func TestCleanupRetriesTransientReadError(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.ScriptRead("get_dataset", fakeRead{Err: &kaggle.APIError{Status: 429}}, ownDataset())
	}})
	r := fx.drive(nil)
	fx.assertSucceeded(r, cleanKinds)
	if n := len(fx.f.ExecCalls("get_dataset")); n != 2 {
		t.Errorf("get_dataset reads = %d, want 2", n)
	}
	assertMutations(t, fx.f, fx.happyMutations(r))
}

// A4: permanent read errors end as a leftover after the bound; the run still ends.
func TestCleanupGivesUpAfterTheBound(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.ScriptRead("get_dataset", fakeRead{Err: &kaggle.APIError{Status: 500}})
	}})
	r := fx.drive(nil)
	if r.State != RunSucceeded || r.Remote.Cleanup[cleanupDataset] != cleanFailed {
		t.Fatalf("run = %s cleanup %v", r.State, r.Remote.Cleanup)
	}
	if len(r.Leftovers) != 1 || r.Leftovers[0].Kind != "dataset" {
		t.Errorf("leftovers = %+v", r.Leftovers)
	}
	if n := len(fx.f.ExecCalls("get_dataset")); n != maxStagedRounds {
		t.Errorf("get_dataset reads = %d, want %d", n, maxStagedRounds)
	}
	if n := len(fx.f.Mutations("delete_dataset")); n != 0 {
		t.Errorf("delete_dataset admissions = %d", n)
	}
}

// A4: a blocked delete step is retried; a refusal by the grants is definitive.
func TestCleanupRetriesBlockedDelete(t *testing.T) {
	t.Run("transient", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.Script("delete_dataset", fakeOutcome{ExecErr: errors.New("kaggle is down")})
		}})
		r := fx.drive(nil)
		fx.assertSucceeded(r, cleanKinds)
		if n := len(fx.f.ExecCalls("delete_dataset")); n != 2 {
			t.Errorf("delete_dataset executes = %d, want 2", n)
		}
	})
	t.Run("refused by the grants", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.Script("delete_dataset", fakeOutcome{ExecErr: fmt.Errorf("delete refused: %w", ErrKaggleRefused)})
		}})
		r := fx.drive(nil)
		if r.State != RunSucceeded || r.Remote.Cleanup[cleanupDataset] != cleanFailed || len(r.Leftovers) != 1 {
			t.Fatalf("run = %s cleanup %v leftovers %v", r.State, r.Remote.Cleanup, r.Leftovers)
		}
		if n := len(fx.f.ExecCalls("delete_dataset")); n != 1 {
			t.Errorf("a definitive refusal was retried: %d executes", n)
		}
	})
}

// A5: the unknown save job is released only with proof; without proof it keeps the slot as before.
func TestUnknownSaveReleasedOnlyWithProof(t *testing.T) {
	ctx := context.Background()
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown})
	}})
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "kaggle_submit_unknown" || !r.Remote.SubmitGone {
		t.Fatalf("run = %s/%s gone=%v", r.State, r.ErrorCode, r.Remote.SubmitGone)
	}
	if jobs, _ := fx.f.ActiveComputeJobs(ctx); len(jobs) != 0 {
		t.Fatalf("slot still held: %+v", jobs)
	}
	if rec := r.Remote.Step(StepSaveKernel); rec == nil || rec.Status != KaggleJobResolvedUnknown {
		t.Errorf("receipt = %+v", rec)
	}
	// A next run's save job is admitted as a compute job, not refused by the slot check.
	req, err := NewKaggleRequest(KaggleRequestID("next", StepSaveKernel, 0), "save_kernel", "", "", map[string]any{
		"slug": "tester/chibi-next", "newTitle": "chibi-next", "text": "{}", "kernelType": "notebook", "language": "python",
		"kernelExecutionType": "SAVE_AND_RUN_ALL", "sessionTimeoutSeconds": 1800})
	if err != nil {
		t.Fatal(err)
	}
	if res, err := fx.f.Execute(ctx, req); err != nil || res.Job == nil || res.Job.Status != KaggleJobQueued {
		t.Fatalf("the next save was refused: %+v %v", res, err)
	}

	// One 403 on the status read is not enough: the notebook still answers get_kernel, so nothing is released.
	fx3 := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown, Applied: true})
		fx.f.ScriptRead("get_kernel_session_status", fakeRead{Err: fakeNotFound()})
	}})
	r3 := fx3.drive(nil)
	if r3.State != RunFailed || r3.ErrorCode != "kaggle_submit_unknown" {
		t.Fatalf("run = %s/%s", r3.State, r3.ErrorCode)
	}
	if n := len(fx3.f.CallsTo("ResolveUnknown")); n != 0 {
		t.Fatalf("a live notebook was treated as gone: %d ResolveUnknown calls", n)
	}
	if saves := fx3.f.JobsOf("save_kernel"); len(saves) != 1 || saves[0].Status != KaggleJobUnknown {
		t.Fatalf("save jobs = %+v, want one still unknown", saves)
	}

	// No proof (the status read fails for another reason): nothing is released and the run waits.
	fx2 := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown})
		fx.f.ScriptRead("get_kernel_session_status", fakeRead{Err: &kaggle.APIError{Status: 500}})
	}})
	r2 := fx2.drive(func(r Run) bool { return r.Remote.BlockedCode != "" })
	if r2.Remote.SubmitGone || r2.State == RunFailed {
		t.Fatalf("without proof: %s gone=%v", r2.State, r2.Remote.SubmitGone)
	}
	if n := len(fx2.f.CallsTo("ResolveUnknown")); n != 0 {
		t.Errorf("ResolveUnknown calls = %d", n)
	}
}

// A6: a 429 on a mutation starts a new attempt after the longer of Retry-After and the error wait.
func TestRateLimitedStepIsRetried(t *testing.T) {
	limited := fakeOutcome{Status: KaggleJobFailed, Error: "Kaggle quota or rate limit reached",
		Result: map[string]any{"http_status": 429, "retry_after_seconds": 90}}
	t.Run("upload", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.Script("upload_dataset_file", limited)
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
		if r.State != RunSucceeded {
			t.Fatalf("run = %s/%s", r.State, r.ErrorCode)
		}
		if len(waits) == 0 || waits[0] != 90*time.Second {
			t.Errorf("waits over a minute = %v, want the 90 s Retry-After", waits)
		}
		jobs := fx.f.JobsOf("upload_dataset_file")
		if len(jobs) != len(r.Remote.Staged)+1 || jobs[0].ID != KaggleRequestID(r.ID, "upload_train", 0) || jobs[1].ID != KaggleRequestID(r.ID, "upload_train", 1) {
			t.Errorf("upload jobs = %d", len(jobs))
		}
	})
	t.Run("three in a row fail the run", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.Script("create_dataset", limited, limited, limited)
		}})
		r := fx.drive(nil)
		if r.State != RunFailed || r.ErrorCode != "dataset_failed" {
			t.Fatalf("run = %s/%s", r.State, r.ErrorCode)
		}
		if n := len(fx.f.Mutations("create_dataset")); n != 3 {
			t.Errorf("create_dataset admissions = %d", n)
		}
	})
	t.Run("another failure stays terminal", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.Script("create_dataset", fakeOutcome{Status: KaggleJobFailed, Error: "Kaggle denied access", Result: map[string]any{"http_status": 400}})
		}})
		r := fx.drive(nil)
		if r.State != RunFailed || r.ErrorCode != "dataset_failed" || len(fx.f.Mutations("create_dataset")) != 1 {
			t.Fatalf("run = %s/%s", r.State, r.ErrorCode)
		}
	})
}

// A10: permanent refusals fail the run in the first round with a code that names the cause.
func TestPermanentRefusalsFailAtOnce(t *testing.T) {
	t.Run("transfer limit", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
		for _, f := range fx.run.Remote.Staged {
			fx.f.FailWrite(f.Name, fmt.Errorf("%w: transfer exceeds available storage or configured size limit", ErrKaggleTransferRefused))
		}
		r := fx.drive(fx.untilState(RunPackaging))
		fx.f.FailWrite(r.Remote.Staged[0].Name, fmt.Errorf("%w: Kaggle storage is full", ErrKaggleTransferRefused))
		for i := 0; i < 4 && fx.get().State == RunPackaging; i++ {
			if _, err := fx.o.Step(context.Background(), fx.run.ID); err != nil {
				t.Fatal(err)
			}
		}
		r = fx.get()
		if r.State != RunCleaning || r.ErrorCode != "kaggle_transfer_refused" {
			t.Fatalf("run = %s/%s, want cleaning/kaggle_transfer_refused", r.State, r.ErrorCode)
		}
		if r.Remote.BlockedSince != "" {
			t.Error("the run waited instead of failing")
		}
	})
	t.Run("project refused", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.FailEnsureProject(fmt.Errorf("kaggle project: %w: writes are not allowed", ErrKaggleRefused))
		}})
		r := fx.drive(nil)
		if r.State != RunFailed || r.ErrorCode != "kaggle_refused" {
			t.Fatalf("run = %s/%s", r.State, r.ErrorCode)
		}
	})
	t.Run("transient errors still wait", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
			fx.f.FailEnsureProject(errors.New("the Kaggle service is unavailable"))
		}})
		r := fx.drive(func(r Run) bool { return r.Remote.BlockedCode != "" })
		if RunTerminal(r.State) || r.Remote.BlockedCode != "kaggle_unavailable" {
			t.Fatalf("run = %s blocked %q", r.State, r.Remote.BlockedCode)
		}
	})
}

// Log reads: every 60 s while the log grows, every 180 s once a read found it unchanged.
func TestLogReadCadence(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("save_kernel", fakeOutcome{Remote: []string{"RUNNING"}})
		fx.f.ScriptLogs(fakeLog{Body: fakeKernelLogJSON(fakeTrainLog(20, 40)...)}) // the same log at every read
	}})
	fx.drive(fx.untilState(RunRunning))
	base := len(fx.f.CallsTo("ReadKernelLog"))
	begin := fx.clk.Now()
	// advance steps the run in 10 s ticks until the given number of seconds has passed since the first tick.
	advance := func(seconds int) int {
		for fx.clk.Now().Sub(begin) < time.Duration(seconds)*time.Second {
			if _, err := fx.o.Step(context.Background(), fx.run.ID); err != nil {
				t.Fatal(err)
			}
			fx.clk.Advance(10 * time.Second)
		}
		return len(fx.f.CallsTo("ReadKernelLog")) - base
	}
	if n := advance(5); n != 1 {
		t.Fatalf("first read: %d", n)
	}
	if n := advance(70); n != 2 { // the log grew at the first read: the next one is due after 60 s
		t.Fatalf("after 70 s: %d reads, want 2", n)
	}
	if n := advance(230); n != 2 { // the second read found it unchanged: 180 s pause
		t.Fatalf("after 230 s: %d reads, want 2", n)
	}
	if n := advance(260); n != 3 {
		t.Fatalf("after 260 s: %d reads, want 3", n)
	}
}

// A1: a run that ended through the "notebook is gone" decision asks the session status once more before the cleanup.
func TestCleanupAfterGoneDecisionRechecksSession(t *testing.T) {
	running := fakeRead{Data: map[string]any{"status": "RUNNING"}}
	gone := fakeRead{Err: fakeNotFound()}
	script := func(final fakeRead) func(*runFixture) {
		return func(fx *runFixture) {
			fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown, Applied: true})
			// start check (the session answers), 3 consecutive running reads (reported gone over >=60s), then the read at cleanup time
			fx.f.ScriptRead("get_kernel_session_status", running, gone, gone, gone, final)
		}
	}
	t.Run("the session answers running again", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: script(running)})
		r := fx.drive(nil)
		if r.Remote.Cleanup[cleanupNotebook] != cleanKept {
			t.Fatalf("run = %s/%s cleanup %v", r.State, r.ErrorCode, r.Remote.Cleanup)
		}
		if n := len(fx.f.Mutations("delete_kernel")); n != 0 {
			t.Errorf("a live session was deleted (%d delete_kernel)", n)
		}
		found := false
		for _, l := range r.Leftovers {
			found = found || l.Kind == "notebook" && l.Note == LeftoverStillRunning
		}
		if !found {
			t.Errorf("leftovers = %+v, want the notebook with note still_running", r.Leftovers)
		}
	})
	t.Run("the session is gone", func(t *testing.T) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: script(fakeRead{Err: fakeNotFound()})})
		r := fx.drive(nil)
		if r.Remote.Cleanup[cleanupNotebook] == cleanKept {
			t.Fatalf("a gone notebook was kept: %v", r.Remote.Cleanup)
		}
		for _, l := range r.Leftovers {
			if l.Note != "" {
				t.Errorf("leftover %+v has a note", l)
			}
		}
	})
}
