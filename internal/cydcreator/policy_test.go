package cydcreator

import (
	"context"
	"errors"
	"strings"
	"testing"
)

// blockBuilds makes every build of a blocked project wait for its
// cancellation; started reports each one that reached the builder.
func blockBuilds(env *testEnv, blocked func(projectID string) bool) (started chan string) {
	started = make(chan string, 8)
	env.builder.build = func(ctx context.Context, req BuildRequest, _ func(string)) (BuildOutput, error) {
		projectID, _, _ := strings.Cut(req.CacheKey, "-")
		if !blocked(projectID) {
			return successOutput(req), nil
		}
		started <- projectID
		<-ctx.Done()
		return BuildOutput{}, ctx.Err()
	}
	return started
}

func wantPolicyFailure(t *testing.T, env *testEnv, p ProjectSummary, jobID, code string) {
	t.Helper()
	job := waitJob(t, env, jobID, JobFailed, JobCancelled, JobSucceeded, JobInterrupted)
	if job.Status != JobFailed || job.ErrorCode != code {
		t.Fatalf("job = %s %q %q, want failed with %s", job.Status, job.ErrorCode, job.ErrorMessage, code)
	}
	row, err := env.svc.loadProjectRow(context.Background(), p.ID)
	if err != nil {
		t.Fatal(err)
	}
	if row.Version != p.Version || row.LockedByJob != "" || row.DraftJob != jobID {
		t.Fatalf("project after the stop = version %d lock %q draft %q, want version %d with draft %s",
			row.Version, row.LockedByJob, row.DraftJob, p.Version, jobID)
	}
}

func TestPolicySwitchOffStopsTheJobAndEveryBuild(t *testing.T) {
	env, runner, p := newJobEnv(t)
	ctx := context.Background()
	buildStarted := blockBuilds(env, func(string) bool { return true })
	written := make(chan struct{})
	runner.on(PhaseCoding, func(ctx context.Context, run JobRun) error {
		if _, err := env.svc.WriteJobFile(ctx, run.Job.ID, "src/app/extra.cpp", "int x;\n"); err != nil {
			return err
		}
		close(written)
		<-ctx.Done()
		return ctx.Err()
	})
	var builds []Build
	for _, name := range []string{"Running", "Queued"} {
		b, err := env.svc.StartBuild(ctx, env.createProject(t, name).ID, BuildOptions{})
		if err != nil {
			t.Fatal(err)
		}
		builds = append(builds, b)
	}
	<-buildStarted
	job, err := env.svc.StartJob(ctx, p.ID, StartJobInput{Mode: JobModeChange, Prompt: "x"})
	if err != nil {
		t.Fatal(err)
	}
	waitClosed(t, written, "the coding phase")

	env.svc.UpdatePolicy(Policy{})
	wantPolicyFailure(t, env, p, job.ID, CodeDisabled)
	for _, b := range builds {
		if done := waitBuild(t, env.svc, b.ID); done.Status != BuildCancelled || done.ErrorCode != CodeBuildCancelled {
			t.Fatalf("build after switching off = %s %s", done.Status, done.ErrorCode)
		}
	}
	_, err = env.svc.StartBuild(ctx, p.ID, BuildOptions{})
	wantCode(t, err, CodeDisabled)
	_, err = env.svc.StartJob(ctx, p.ID, StartJobInput{Mode: JobModeChange, Prompt: "y"})
	wantCode(t, err, CodeDisabled)

	env.svc.UpdatePolicy(Policy{Enabled: true})
	env.builder.build = nil // no build is running: the worker's next read follows StartBuild
	b, err := env.svc.StartBuild(ctx, p.ID, BuildOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if done := waitBuild(t, env.svc, b.ID); done.Status != BuildSucceeded {
		t.Fatalf("build after switching on = %s %s", done.Status, done.ErrorCode)
	}
	runner.on(PhaseCoding, nil)
	again, err := env.svc.StartJob(ctx, p.ID, StartJobInput{Mode: JobModeChange, Prompt: "z"})
	if err != nil {
		t.Fatal(err)
	}
	waitJob(t, env, again.ID, JobSucceeded)
}

func TestPolicyReadOnlyDuringTheBuildPreventsPublication(t *testing.T) {
	env, runner, p := newJobEnv(t)
	ctx := context.Background()
	scriptSuccess(t, env, runner)
	buildStarted := blockBuilds(env, func(projectID string) bool { return projectID == p.ID })
	job, err := env.svc.StartJob(ctx, p.ID, StartJobInput{Mode: JobModeChange, Prompt: "x"})
	if err != nil {
		t.Fatal(err)
	}
	<-buildStarted
	// A user's own build waits behind the job's build; read-only keeps it.
	own, err := env.svc.StartBuild(ctx, env.createProject(t, "Own").ID, BuildOptions{})
	if err != nil {
		t.Fatal(err)
	}

	env.svc.UpdatePolicy(Policy{Enabled: true, ReadOnly: true})
	wantPolicyFailure(t, env, p, job.ID, CodeReadOnly)
	if done := waitBuild(t, env.svc, own.ID); done.Status != BuildSucceeded {
		t.Fatalf("the user's build = %s %s", done.Status, done.ErrorCode)
	}
	_, err = env.svc.StartJob(ctx, p.ID, StartJobInput{Mode: JobModeChange, Prompt: "y"})
	wantCode(t, err, CodeReadOnly)
}

// The server revokes the agent's desktop run too, which can end the phase
// before the policy stop cancels the job: the job still reports the policy.
// Storing the policy directly leaves the stop out.
func TestPolicyExplainsAPhaseThatEndedByItself(t *testing.T) {
	env, runner, p := newJobEnv(t)
	runner.on(PhaseCoding, func(ctx context.Context, run JobRun) error {
		if _, err := env.svc.WriteJobFile(ctx, run.Job.ID, "src/app/extra.cpp", "int x;\n"); err != nil {
			return err
		}
		env.svc.policy.Store(&Policy{Enabled: true, ReadOnly: true})
		return errors.New("context canceled")
	})
	job, err := env.svc.StartJob(context.Background(), p.ID, StartJobInput{Mode: JobModeChange, Prompt: "x"})
	if err != nil {
		t.Fatal(err)
	}
	wantPolicyFailure(t, env, p, job.ID, CodeReadOnly)
}

func TestPolicyKeepsAPublicationThatNeedsReview(t *testing.T) {
	env, p, run := newPublicationRun(t)
	env.svc.policy.Store(&Policy{})
	env.svc.setPublicationFence(p.ID, "publish_test")
	if end := env.svc.classifyJobError(run, publicationReviewError()); end.code != CodeBusy || end.reason != "publication_review" {
		t.Fatalf("ending = %+v, want the review", end)
	}
}

func TestPolicyRefusesPublicationAndConfirmation(t *testing.T) {
	for code, policy := range map[string]Policy{CodeDisabled: {}, CodeReadOnly: {Enabled: true, ReadOnly: true}} {
		t.Run(code, func(t *testing.T) {
			env, p, run := newPublicationRun(t)
			env.svc.policy.Store(&policy)
			wantCode(t, env.svc.publishOnce(run, Build{ID: "ccb_ready"}), code)
			row, err := env.svc.loadProjectRow(context.Background(), p.ID)
			if err != nil || row.Version != p.Version || !dirExists(run.stage) || receiptsLeft(t, env) != 0 {
				t.Fatalf("refused publication changed state: row=%+v err=%v", row, err)
			}
			waiting := Job{ID: "ccj_waiting", ProjectID: p.ID, Mode: JobModeNew, Status: JobAwaitingConfirmation,
				Phase: PhasePlanning, CreatedAt: formatTime(env.svc.now())}
			if err := env.svc.insertJob(context.Background(), waiting); err != nil {
				t.Fatal(err)
			}
			_, err = env.svc.ConfirmJob(context.Background(), waiting.ID, "")
			wantCode(t, err, code)
		})
	}
}
