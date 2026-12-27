package chibisensei

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/kaggle"
)

func TestChibiCancelBackoff(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobFailed, Result: map[string]any{"http_status": 429, "retry_after_seconds": 90}})
	r := fx.drive(func(r Run) bool { return r.Remote.Attempts[StepSaveKernel] == 1 })
	if r.State != RunStarting {
		t.Fatalf("invalid fixture %s", r.State)
	}
	if _, err := fx.o.Cancel(context.Background(), r.ID); err != nil {
		t.Fatal(err)
	}
	r = fx.drive(nil)
	if r.State != RunCancelled {
		t.Fatalf("final state %s", r.State)
	}
	if len(fx.f.JobsOf("save_kernel")) != 1 {
		t.Error("resubmitted after cancellation")
	}
}

type localReceiptDriver struct {
	*fakeKaggle
	status     string
	refreshErr error
}

func (d localReceiptDriver) Job(ctx context.Context, id string) (kaggle.Job, error) {
	if j, ok := d.PeekJob(id); ok && j.Operation == "save_kernel" {
		return j, nil
	}
	return d.fakeKaggle.Job(ctx, id)
}
func (d localReceiptDriver) RefreshNotebook(ctx context.Context, id string) (kaggle.Job, error) {
	j, _ := d.PeekJob(id)
	j.Status = d.status
	return j, d.refreshErr
}

func TestChibiDeadline(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	r := fx.drive(fx.untilState(RunRunning))
	fx.restart()
	fx.useDriver(localReceiptDriver{fakeKaggle: fx.f, status: KaggleJobCompleted})
	deadline, err := time.Parse(time.RFC3339, r.Deadline)
	if err != nil {
		t.Fatal(err)
	}
	fx.clk.Advance(deadline.Sub(fx.clk.Now()) + time.Minute)
	fx.step()
	r = fx.get()
	if r.State != RunDownloading {
		t.Fatalf("stale receipt led to %s/%s", r.State, r.ErrorCode)
	}
}

func TestChibiCancelRefresh(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	r := fx.drive(fx.untilState(RunRunning))
	fx.useDriver(localReceiptDriver{fakeKaggle: fx.f, refreshErr: errors.New("offline")})
	if _, err := fx.o.Cancel(context.Background(), r.ID); err != nil {
		t.Fatal(err)
	}
	fx.step()
	fx.step()
	if r = fx.get(); r.State != RunRunning || !r.Remote.CancelTried || r.Remote.BlockedSince == "" {
		t.Fatalf("missing cancel grace: %s %+v", r.State, r.Remote.BlockedCode)
	}
	fx.clk.Advance(cancelReadGrace + time.Second)
	fx.step()
	if r = fx.get(); r.State != RunCleaning || r.Remote.EndState != RunCancelled {
		t.Fatalf("cancel stuck on cached receipt: %s", r.State)
	}
}

func TestChibiLostNotebookVersion(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	r := fx.drive(fx.untilState(RunRunning))
	fx.useDriver(localReceiptDriver{fakeKaggle: fx.f, status: KaggleJobUnknown})
	deadline, err := time.Parse(time.RFC3339, r.Deadline)
	if err != nil {
		t.Fatal(err)
	}
	fx.clk.Advance(deadline.Sub(fx.clk.Now()) + time.Minute)
	r = fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "kaggle_submit_unknown" || r.Remote.Untracked || r.Remote.Cleanup[cleanupDataset] != cleanKept || r.Remote.Cleanup[cleanupNotebook] != cleanKept || len(fx.f.CallsTo("ResolveUnknown")) != 0 || len(fx.f.JobsOf("delete_kernel")) != 0 {
		t.Fatalf("unverified notebook: %s %s %+v", r.State, r.ErrorCode, r.Remote.Cleanup)
	}
}

func TestChibiOptionalLocalFailure(t *testing.T) {
	fx := newRunFixture(t, lateFailure(nil))
	if err := os.MkdirAll(filepath.Join(ModelDir(fx.dataDir, fx.run.ID), "adapter", "adapter_model.safetensors"), 0700); err != nil {
		t.Fatal(err)
	}
	r := fx.drive(nil)
	if r.State != RunFailed || r.ErrorCode != "gguf_failed" || !hasWarn(t, fx, r, "output_skipped") {
		t.Fatalf("optional output replaced trainer result: %s %s", r.State, r.ErrorCode)
	}
}

func TestChibiHostGate(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	denied := fakeOutcome{ExecErr: errors.New("host declined"), AdmitBeforeError: true}
	fx.f.Script("save_kernel", denied, denied, denied, denied, denied)
	fx.drive(fx.untilState(RunStarting))
	for i := 0; i < 24; i++ {
		if RunTerminal(fx.get().State) {
			break
		}
		fx.step()
		fx.clk.Advance(2 * time.Hour)
	}
	r := fx.get()
	if !RunTerminal(r.State) {
		t.Fatalf("unbounded retry, state=%s", r.State)
	}
	if len(fx.f.JobsOf("save_kernel")) != maxStepAttempts {
		t.Error("repeated admission persisted past limit")
	}
}

func TestChibiUnknown(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	fx.f.Script("save_kernel", fakeOutcome{Status: KaggleJobUnknown, Applied: true})
	r := fx.drive(nil)
	active, err := fx.f.ActiveComputeJobs(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if r.State != RunSucceeded || len(active) != 0 || !r.Remote.Untracked {
		t.Fatalf("state=%s, cleanup=%v, occupied slots=%d", r.State, r.Remote.Cleanup, len(active))
	}
}

func TestChibiSharedBase(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "qwen35-0p8b", base: true})
	a := fx.drive(nil)
	fx.assertSucceeded(a, restartArtifactKinds)
	row, ok := fx.baseRow()
	if !ok {
		t.Fatal("missing initial shared base")
	}
	row.SHA256 = strings.Repeat("0", 64)
	if err := fx.st.PutBaseGGUF(context.Background(), row); err != nil {
		t.Fatal(err)
	}
	fx.nextRun(func(o fakeRunOutputs) map[string][]byte { return withBaseGGUF(o, "other-arch") })
	b := fx.drive(nil)
	fx.nextRun(func(o fakeRunOutputs) map[string][]byte { return fakeOutputs(o) })
	c := fx.drive(nil)
	out := findKind(c.Remote.Outputs, "gguf_base")
	if b.Remote.WarningCode != "base_gguf_invalid" || c.State != RunSucceeded || c.Remote.WarningCode == "base_gguf_invalid" || out == nil || out.Reused {
		t.Fatalf("bad base retained: second=%s, third=%s %s, output=%+v", b.Remote.WarningCode, c.State, c.Remote.WarningCode, out)
	}
}

func TestChibiCSVBlankRows(t *testing.T) {
	input := "Question;Answer\n" + strings.Repeat("\n", importLineMax) + "short;answer\n"
	stats, _, _, err := ParseImport([]byte(input), "csv", Mapping{}, RecipeAssistant, 0, func(r ImportRow) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	if stats.Valid != 1 {
		t.Errorf("valid short record skipped, invalid=%d, issues=%v", stats.Invalid, stats.Issues)
	}
}
func TestChibiUsage(t *testing.T) {
	st := newTestStore(t)
	for i, day := range []string{"2026-12-27", "2026-12-26", "2026-12-27"} {
		ok, err := st.ReserveDaily(context.Background(), day, 1, 1)
		if err != nil {
			t.Fatal(err)
		}
		if ok != (i == 0) {
			t.Fatal("incorrect daily reservation")
		}
	}
	if ok, err := st.ReserveDaily(context.Background(), "2026-12-27", 1, 1); err != nil || ok {
		t.Fatal("daily limit not enforced")
	}
}
func TestChibiClean(t *testing.T) {
	rows := []Row{{ID: 1, Kind: rowKindChat, Messages: chatInput("Q", "A").Messages}}
	for _, s := range []string{"{\"items\":[]}", "{\"items\":[{\"id\":22,\"action\":\"keep\"}]}", "{\"items\":[{\"id\":1,\"action\":\"fix\",\"messages\":[{\"role\":\"user\",\"content\":\" \"},{\"role\":\"assistant\",\"content\":\"A\"}]}]}"} {
		items, n, err := ParseClean(s, rows)
		if err == nil {
			t.Errorf("unusable answer accepted, items=%d invalid=%d", len(items), n)
		}
	}
}

func TestCSVLongRecordDoesNotImportSuffix(t *testing.T) {
	for _, row := range []string{"\"" + strings.Repeat("x", importLineMax) + "\npart;tail\";answer\n", strings.Repeat("x", importLineMax) + "\"tail;answer\n"} {
		input := "\r\nQuestion;Answer\r\n" + row + "short;ok\n"
		var lines []int
		stats, _, _, err := ParseImport([]byte(input), "csv", Mapping{}, RecipeAssistant, 0, func(r ImportRow) bool { lines = append(lines, r.Line); return true })
		if err != nil || stats.Invalid != 1 || stats.Valid != 1 || len(lines) != 1 || lines[0] != 3+strings.Count(row, "\n") {
			t.Fatalf("stats=%+v lines=%v err=%v", stats, lines, err)
		}
	}
}

func TestCleanScopeAndKeep(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	project := func(name string) Project {
		p, err := st.CreateProject(ctx, ProjectInput{Name: name, Recipe: RecipeAssistant})
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	p, other := project("Bot"), project("Other")
	added, err := st.AddRows(ctx, p.ID, []RowInput{chatInput("question", "answer")}, AddOptions{})
	if err != nil {
		t.Fatal(err)
	}
	row := added.Rows[0]
	seedTestJob(t, st, p.ID, "clean")
	if err := st.SaveSuggestions(ctx, "clean", []CleanItem{{ID: row.ID, Action: "keep"}}, map[int64]int64{row.ID: row.Rev}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.ApplySuggestions(ctx, other.ID, "clean", nil); !errors.Is(err, ErrNotFound) {
		t.Fatalf("other project: %v", err)
	}
	out, err := st.ApplySuggestions(ctx, p.ID, "clean", []int64{row.ID})
	if err != nil || out.Skipped != 1 || len(out.SkippedIDs) != 1 || out.SkippedIDs[0] != row.ID {
		t.Fatalf("keep %+v %v", out, err)
	}
	if _, err := st.SetArchived(ctx, p.ID, true); err != nil {
		t.Fatal(err)
	}
	_, err = st.ApplySuggestions(ctx, p.ID, "clean", nil)
	if !errors.Is(err, ErrProjectArchived) {
		t.Fatal(err)
	}
	runner := NewRunner(st, NewHub())
	defer runner.Close()
	if _, err = runner.Start(ctx, nil, p.ID, "generate", nil, 1, func(context.Context, func(Progress)) (JobResult, error) { return JobResult{}, nil }); !errors.Is(err, ErrProjectArchived) || len(runner.slotFor("generate")) != 0 {
		t.Fatalf("archived job: %v", err)
	}
	if _, err = st.Reseed(ctx, p.ID); !errors.Is(err, ErrProjectArchived) {
		t.Fatal(err)
	}
	if _, err = st.UpdateProject(ctx, p.ID, p.Rev, ProjectPatch{}); !errors.Is(err, ErrProjectArchived) {
		t.Fatal(err)
	}
	if _, _, err = st.UpdateRow(ctx, p.ID, row.ID, row.Rev, chatInput("other", "answer")); !errors.Is(err, ErrProjectArchived) {
		t.Fatal(err)
	}
	if _, err = st.AddRows(ctx, p.ID, []RowInput{chatInput("other", "answer")}, AddOptions{}); !errors.Is(err, ErrProjectArchived) {
		t.Fatal(err)
	}
}

func TestStrictOutputAndQuota(t *testing.T) {
	st := newTestStore(t)
	for _, n := range []int{-1, 0} {
		if ok, err := st.ReserveDaily(context.Background(), "2026-12-27", n, 5); err != nil || ok {
			t.Errorf("%d: %v %v", n, ok, err)
		}
	}
	var v struct{}
	if err := decodeStrict([]byte("{} trailing"), &v); err == nil {
		t.Fatal("trailing data accepted")
	}
	if _, _, err := ParseGenerated("{\"items\":[],\"unknown\":1}", Project{}, nil, 1); err == nil {
		t.Error("unexpected top-level field")
	}
	ev, ok := logRunEvent(LogEvent{T: "warn", Raw: []byte("{\"code\":\"eval_loss_partial\",\"rows_seen\":3,\"rows\":5}")})
	if !ok || !strings.Contains(string(ev.Data), "\"rows_seen\":3") || !strings.Contains(string(ev.Data), "\"rows\":5") {
		t.Fatal(string(ev.Data))
	}
}
func TestJobSlotCancellationAndRemovedJob(t *testing.T) {
	runner := NewRunner(newTestStore(t), NewHub())
	defer runner.Close()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	job := &Job{ID: "removed", Kind: "generate", State: JobQueued}
	for _, tc := range []struct {
		ctx  context.Context
		want error
	}{{ctx, context.Canceled}, {context.Background(), ErrNotFound}} {
		if err := runner.acquireSlot(tc.ctx, job); !errors.Is(err, tc.want) || job.State != JobQueued || len(runner.slotFor(job.Kind)) != 0 {
			t.Fatalf("slot: %v %+v", err, job)
		}
	}
}
