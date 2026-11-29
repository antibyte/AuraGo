package chibisensei

import (
	"errors"
	"strings"
	"testing"
)

// K-4: a failed run whose optional file cannot be downloaded ends with the trainer's code, a warning and no hold.
func TestFailedRunSkipsOptionalFileWhoseDownloadErrors(t *testing.T) {
	opts := lateFailure(nil)
	inner := opts.before
	opts.before = func(fx *runFixture) {
		inner(fx)
		fx.f.FailDownload(OutAdapter, errors.New("kaggle is down for this file"))
	}
	fx := newRunFixture(t, opts)
	r := fx.drive(nil) // drive fails the test when the run does not settle in 400 steps
	if r.State != RunFailed || r.ErrorCode != "gguf_failed" {
		t.Fatalf("run = %s %s %q", r.State, r.ErrorCode, r.Error)
	}
	want := []string{"adapter_config", "eval_samples", "gguf_tuned", "metrics", "status"}
	if got := sortedKinds(fx, r); strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("kinds = %v, want %v", got, want)
	}
	if !hasWarn(t, fx, r, "output_skipped") {
		t.Error("no output_skipped warning")
	}
	if n := len(fx.f.CallsTo("Execute")); n > 80 {
		t.Errorf("%d Execute calls: the skip is not bounded", n)
	}
}

// K-1: a delete that Kaggle answers with 429 is asked again after the wait.
func TestCleanupRetriesRateLimitedDelete(t *testing.T) {
	limited := fakeOutcome{Status: KaggleJobFailed, Error: "Kaggle quota or rate limit reached",
		Result: map[string]any{"http_status": 429, "retry_after_seconds": 30}}
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("delete_kernel", limited)
	}})
	r := fx.drive(nil)
	if r.State != RunSucceeded || len(r.Leftovers) != 0 || r.Remote.Cleanup[cleanupNotebook] != cleanDeleted {
		t.Fatalf("run = %s/%s cleanup %v leftovers %+v", r.State, r.ErrorCode, r.Remote.Cleanup, r.Leftovers)
	}
	if n := len(fx.f.Mutations("delete_kernel")); n != 2 {
		t.Errorf("delete_kernel admissions = %d, want the 429 and one retry", n)
	}
}

// K-1: three 429 answers in a row leave the notebook as a leftover; the run still ends.
func TestCleanupRateLimitedDeleteIsBounded(t *testing.T) {
	limited := fakeOutcome{Status: KaggleJobFailed, Error: "Kaggle quota or rate limit reached",
		Result: map[string]any{"http_status": 429}}
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("delete_kernel", limited, limited, limited, limited)
	}})
	r := fx.drive(nil)
	if r.State != RunSucceeded || r.Remote.Cleanup[cleanupNotebook] != cleanFailed || len(r.Leftovers) != 1 {
		t.Fatalf("run = %s/%s cleanup %v leftovers %+v", r.State, r.ErrorCode, r.Remote.Cleanup, r.Leftovers)
	}
	if n := len(fx.f.Mutations("delete_kernel")); n != maxStepAttempts {
		t.Errorf("delete_kernel admissions = %d, want %d", n, maxStepAttempts)
	}
}

// K-2: a session ended by the remote timeout is deleted even when the status read says RUNNING again; a session
// reported gone is still re-checked.
func TestCleanupGoneRecheckSkipsTimeoutBranch(t *testing.T) {
	running := fakeRead{Data: map[string]any{"status": "RUNNING"}}
	run := func(t *testing.T, message string) (*runFixture, Run) {
		fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
		r := fx.drive(func(r Run) bool { return r.State == RunRunning })
		rec := r.Remote.Step(StepSaveKernel)
		if rec == nil || rec.JobID == "" {
			t.Fatalf("no tracked save job: %+v", rec)
		}
		fx.f.EndRemoteNotFound(rec.JobID, message)
		fx.f.ScriptRead("get_kernel_session_status", running)
		return fx, fx.drive(nil)
	}
	t.Run("timeout branch", func(t *testing.T) {
		fx, r := run(t, "Kaggle reports no run for this notebook")
		if r.Remote.Cleanup[cleanupNotebook] != cleanDeleted || len(fx.f.Mutations("delete_kernel")) != 1 {
			t.Fatalf("run = %s/%s cleanup %v, deletes %d", r.State, r.ErrorCode, r.Remote.Cleanup, len(fx.f.Mutations("delete_kernel")))
		}
	})
	t.Run("gone decision", func(t *testing.T) {
		fx, r := run(t, "The Kaggle notebook no longer exists")
		if r.Remote.Cleanup[cleanupNotebook] != cleanKept || len(fx.f.Mutations("delete_kernel")) != 0 {
			t.Fatalf("run = %s/%s cleanup %v, deletes %d", r.State, r.ErrorCode, r.Remote.Cleanup, len(fx.f.Mutations("delete_kernel")))
		}
	})
}

// K-3: a release that never works does not hold the run in cleaning.
func TestUnknownSaveReleaseIsBounded(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m", before: func(fx *runFixture) {
		fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown})
		fx.f.FailResolveUnknown(errors.New("store busy"))
	}})
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "kaggle_submit_unknown" {
		t.Fatalf("run = %s/%s", r.State, r.ErrorCode)
	}
	if !hasWarn(t, fx, r, "submit_unknown_kept") {
		t.Error("no submit_unknown_kept warning")
	}
	if n := len(fx.f.CallsTo("ResolveUnknown")); n < 1 || n > maxStagedRounds {
		t.Errorf("ResolveUnknown calls = %d", n)
	}
}
