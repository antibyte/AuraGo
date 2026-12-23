package cydcreator

import (
	"context"
	"testing"
	"time"
)

func TestBuildCompletionRetriesAtomically(t *testing.T) {
	for _, tt := range []struct{ name, fault string }{
		{"build", `CREATE TRIGGER refuse_completion BEFORE UPDATE OF finished_at ON cc_builds BEGIN SELECT RAISE(ABORT,'write failed'); END`},
		{"project", `CREATE TRIGGER refuse_completion BEFORE UPDATE OF last_build ON cc_projects BEGIN SELECT RAISE(IGNORE); END`},
		{"commit", `CREATE TABLE build_parent(id INTEGER PRIMARY KEY);
			CREATE TABLE build_child(id INTEGER REFERENCES build_parent(id) DEFERRABLE INITIALLY DEFERRED);
			CREATE TRIGGER refuse_completion AFTER UPDATE OF last_build ON cc_projects BEGIN INSERT INTO build_child VALUES(1); END`},
	} {
		t.Run(tt.name, func(t *testing.T) {
			env, p := newProjectEnv(t)
			s := env.svc
			retry, resume := holdCompletionRetry(t, env)
			if _, err := s.db.Exec(tt.fault); err != nil {
				t.Fatal(err)
			}
			events, cancel := s.Subscribe(p.ID)
			defer cancel()
			ctx, stop := context.WithTimeout(context.Background(), 10*time.Second)
			defer stop()
			b, err := s.StartBuild(ctx, p.ID, BuildOptions{})
			if err != nil {
				t.Fatal(err)
			}
			done := make(chan error, 1)
			go func() { _, err := s.WaitBuild(ctx, b.ID); done <- err }()
			waitClosed(t, retry, "build completion retry")
			checkUncommittedBuild(t, env, b.ID)
			select {
			case err := <-done:
				t.Fatalf("waiter released during retry: %v", err)
			default:
			}
			if _, err := s.db.Exec("DROP TRIGGER refuse_completion"); err != nil {
				t.Fatal(err)
			}
			resume()
			if err := <-done; err != nil {
				t.Fatal(err)
			}
			summary, err := s.GetProject(ctx, p.ID)
			if err != nil || summary.LastBuild == nil || summary.LastBuild.ID != b.ID || summary.LastBuild.Status != BuildSucceeded {
				t.Fatalf("last build = %+v, err=%v", summary.LastBuild, err)
			}
			got := collectEvents(t, events, 3, 2*time.Second, EventBuildStatus)
			if eventBuild(t, got[2]).Status != BuildSucceeded || len(events) != 0 {
				t.Fatal("expected exactly one committed success")
			}
		})
	}
}

func checkUncommittedBuild(t *testing.T, env *testEnv, id string) {
	t.Helper()
	var status, last string
	if err := env.svc.db.QueryRow(`SELECT b.status, p.last_build FROM cc_builds b JOIN cc_projects p
		ON b.project_id=p.id WHERE b.id=?`, id).Scan(&status, &last); err != nil || status != BuildRunning || last != "" {
		t.Fatalf("status=%q last_build=%q err=%v", status, last, err)
	}
}

func TestBuildCompletionFailureWakesWaitersWithoutSuccess(t *testing.T) {
	env, p := newProjectEnv(t)
	s := env.svc
	if _, err := s.db.Exec(`CREATE TRIGGER refuse_finish BEFORE UPDATE OF finished_at ON cc_builds
		BEGIN SELECT RAISE(ABORT,'cannot finish'); END`); err != nil {
		t.Fatal(err)
	}
	events, cancel := s.Subscribe(p.ID)
	defer cancel()
	ctx, stop := context.WithTimeout(context.Background(), 10*time.Second)
	defer stop()
	b, err := s.StartBuild(ctx, p.ID, BuildOptions{})
	if err != nil {
		t.Fatal(err)
	}
	for range 2 { // both an active waiter and a later lookup
		if got, err := s.WaitBuild(ctx, b.ID); ErrorCode(err) != CodeInternal || got.Status != "" {
			t.Fatalf("uncommitted result = %q, err=%v", got.Status, err)
		}
	}
	checkUncommittedBuild(t, env, b.ID)
	collectEvents(t, events, 2, 2*time.Second, EventBuildStatus)
	for len(events) != 0 {
		if ev := <-events; ev.Type == EventBuildStatus {
			t.Fatalf("sent %q without a commit", eventBuild(t, ev).Status)
		}
	}
	if _, err := s.db.Exec("DROP TRIGGER refuse_finish"); err != nil {
		t.Fatal(err)
	}
	_ = s.Close()
	restarted := reopenService(t, env)
	if got, err := restarted.svc.WaitBuild(ctx, b.ID); err != nil || got.Status != BuildInterrupted {
		t.Fatalf("recovered build = %q, err=%v", got.Status, err)
	}
}
