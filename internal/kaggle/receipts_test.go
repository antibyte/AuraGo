package kaggle

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestKaggleReceiptValidation(t *testing.T) {
	ctx := context.Background()
	s := newTestService(t)
	snap := s.current()
	snap.Config.ReadOnly = false
	snap.Config.AllowCreate = true
	snap.Config.AllowRemoteExecute = true
	snap.Config.AllowUpdate = true
	s.current = func() Snapshot { return snap }
	var saves, cancellations atomic.Int32
	c := fixtureClient(t, func(w http.ResponseWriter, r *http.Request) {
		p := r.URL.Path
		switch {
		case strings.HasSuffix(p, "IntrospectToken"):
			io.WriteString(w, `{"active":true,"username":"owner"}`)
		case strings.HasSuffix(p, "GetKernel"):
			w.WriteHeader(404)
		case strings.HasSuffix(p, "SaveKernel"):
			saves.Add(1)
			io.WriteString(w, `{"ref":"/code/owner/analysis","kernelId":123}`)
		case strings.HasSuffix(p, "GetDataset"):
			io.WriteString(w, `{"isPrivate":true}`)
		case strings.HasSuffix(p, "UpdateDatasetMetadata"):
			io.WriteString(w, `{"errors":["invalid field"]}`)
		case strings.HasSuffix(p, "ApiCancelBenchmarkTaskRuns"):
			cancellations.Add(1)
			io.WriteString(w, `{"queuedCancelledCount":1}`)
		case strings.HasSuffix(p, "ListBenchmarkTaskRuns"):
			io.WriteString(w, `{"runs":[{"id":321,"state":"BENCHMARK_TASK_RUN_STATE_COMPLETED"}]}`)
		default:
			t.Errorf("unhandled: %s", p)
			w.WriteHeader(404)
		}
	})
	s.clientFactory = func(Credentials, time.Duration) (*Client, error) { return c, nil }
	run := Request{Domain: "notebooks", Operation: "save_kernel", Parameters: []byte(`{"slug":"owner/analysis","kernelType":"notebook","language":"python","text":"{}","kernelExecutionType":"SAVE_AND_RUN_ALL"}`)}
	exec := func(req Request) Job {
		res, err := s.Execute(ctx, req, snap.Access)
		if err != nil {
			t.Fatal(err)
		}
		for i := 0; i < 200; i++ {
			j, err := s.Store.Get(ctx, res.Job.ID)
			if err != nil {
				t.Fatal(err)
			}
			if j.Status != "queued" && j.Status != "running" {
				return j
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatal("job timed out")
		return Job{}
	}
	get := func(id string) Job {
		j, err := s.Store.Get(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return j
	}
	first := exec(run)
	if first.Status != "unknown" || first.Error == "" {
		t.Errorf("incomplete receipt: %s %s", first.Status, first.Error)
	}
	if _, err := s.Store.ResolveUnknown(ctx, first.ID); err != nil {
		t.Error(err)
	}
	legacy := seedNotebookJob(t, s, "remote_running", `{"ref":"owner/analysis"}`, time.Hour)
	s.pollRemote()
	if get(legacy).Status != "unknown" {
		t.Error("legacy job never transitioned to unknown")
	}
	if j := exec(run); j.Status != "failed" || saves.Load() != 1 {
		t.Error("unknown run did not reserve the slot")
	}
	j := exec(Request{Domain: "datasets", Operation: "update_dataset_metadata", Parameters: []byte(`{"ownerSlug":"owner","datasetSlug":"data","settings":{"title":"Title"}}`)})
	if j.Status != "failed" || j.Error == "" {
		t.Errorf("metadata errors not recognized: %s", j.Status)
	}
	id := newID()
	req, _ := json.Marshal(Request{Domain: "benchmarks", Operation: "batch_schedule_benchmark_task_runs", Parameters: []byte(`{"taskSlugs":[{"ownerSlug":"owner","taskSlug":"a"}]}`)})
	_, _, err := s.Store.admit(ctx, Job{ID: id, Account: "owner", Domain: "benchmarks", Operation: "batch_schedule_benchmark_task_runs", Hash: "one", Request: req})
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Store.update(ctx, id, "remote_running", 0, []byte(`{"results":[{"runId":321,"runScheduled":true}]}`), ""); err != nil {
		t.Fatal(err)
	}
	direct := exec(Request{Domain: "benchmarks", Operation: "api_cancel_benchmark_task_runs", Parameters: []byte(`{"runIds":{"ids":[321]},"includeActive":true}`)})
	if j := get(id); j.Status != "cancel_requested" || direct.Status != "completed" {
		t.Errorf("run=%s direct=%s", j.Status, direct.Status)
	}
	if err = s.Cancel(ctx, id); err != nil {
		t.Fatal(err)
	}
	s.pollRemote()
	if get(id).Status != "completed" || cancellations.Load() != 1 {
		t.Errorf("cancellation calls=%d run=%s", cancellations.Load(), get(id).Status)
	}
}

func TestKaggleVersionAndCancellationOrdering(t *testing.T) {
	ctx := context.Background()
	s, f := newNotebookPollService(t)
	id := seedNotebookJob(t, s, "remote_running", `{"ref":"owner/analysis","versionNumber":2}`, time.Minute)
	if err := s.reserveNotebookSlug(ctx, Job{Account: "owner"}, map[string]any{"slug": "OWNER/analysis"}); err == nil {
		t.Fatal("allowed overlapping saves")
	}
	if err := s.reserveNotebookSlug(ctx, Job{Account: "owner"}, map[string]any{"slug": "owner/other"}); err != nil {
		t.Fatal(err)
	}
	if claimed, err := s.Store.claimCancellation(ctx, id); err != nil || !claimed {
		t.Fatal(claimed, err)
	}
	if err := s.Store.update(ctx, id, "remote_running", 0, nil, ""); err != nil {
		t.Fatal(err)
	}
	j, err := s.Store.Get(ctx, id)
	if err != nil || j.Status != "cancel_requested" {
		t.Fatal(j.Status, err)
	}
	f.set(200, `{"status":"COMPLETE"}`)
	s.pollRemote()
	j, _ = s.Store.Get(ctx, id)
	if j.Status != "cancel_requested" {
		t.Fatal("stale metadata changed job", j.Status)
	}
	client := fixtureClient(t, func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, `{"metadata":{"currentVersionNumber":3}}`)
	})
	if s.verifyNotebookVersion(ctx, client, j, "owner", "analysis", 2, 60) {
		t.Error("accepted a newer run")
	}
	j, _ = s.Store.Get(ctx, id)
	if j.Status != "unknown" {
		t.Fatal(j.Status)
	}
	for _, v := range []any{nil, 0, -1, "1.5", "bad"} {
		if _, _, _, ok := notebookReceipt(nil, map[string]any{"ref": "owner/analysis", "versionNumber": v}); ok {
			t.Errorf("accepted version %v", v)
		}
	}
}

func TestKaggleMetadataErrorEnvelope(t *testing.T) {
	op, _ := Lookup("datasets", "update_dataset_metadata")
	for _, tc := range []struct {
		body    string
		failure bool
	}{
		{`{}`, false}, {`{"errors":[]}`, false}, {`{"errors":["private fixture text"]}`, true},
	} {
		c := fixtureClient(t, func(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, tc.body) })
		_, err := c.Call(context.Background(), op, map[string]string{})
		if (err != nil) != tc.failure || (err != nil && strings.Contains(err.Error(), "private fixture")) {
			t.Errorf("metadata failure=%t, want %t", err != nil, tc.failure)
		}
	}
}

func TestKaggleStatusUsesSelectedCredentials(t *testing.T) {
	s := newTestService(t)
	snap := s.current()
	snap.Config.AuthMode = "legacy"
	s.current = func() Snapshot { return snap }
	if s.Status()["configured"] != false {
		t.Error("unrelated token reported as configured")
	}
	snap.Config.LegacyKey = "test"
	if s.Status()["configured"] != false {
		t.Error("missing username")
	}
	snap.Config.Username = "fixture"
	if s.Status()["configured"] != true {
		t.Error("valid saved pair not recognized")
	}
}
