package chibisensei

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLogOutcomeGrewAndAfterLogKeepsNewest(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, err := st.CreateProject(ctx, ProjectInput{Name: "Log", Recipe: RecipeAssistant})
	if err != nil {
		t.Fatal(err)
	}
	r := newTestRun(t, st, p.ID)

	// LogGrew stays true when size stayed at the cap but maxSeq advanced.
	x := r
	x.Remote.LastLogBytes = 16 << 20
	x.Remote.LastLogSeq = 5
	out := logOutcome{size: 16 << 20, maxSeq: 9, parsed: true}
	out.apply(&x)
	if !x.Remote.LogGrew || x.Remote.LastLogSeq != 9 {
		t.Fatalf("LogGrew=%v LastLogSeq=%d", x.Remote.LogGrew, x.Remote.LastLogSeq)
	}

	// When > 200 log events arrive in one read, afterLog keeps the newest 200 (including terminal stage).
	cat, err := LoadCatalog()
	if err != nil {
		t.Fatal(err)
	}
	o := NewOrchestrator(st, nil, cat, nil, t.TempDir(), func() OrchestratorConfig { return OrchestratorConfig{} })
	events := make([]LogEvent, 0, maxLogEventsPerRead+15)
	for i := 1; i <= maxLogEventsPerRead+14; i++ {
		events = append(events, LogEvent{Seq: int64(i), T: "warn", Raw: []byte(`{"code":"oom_step_skipped","message":"skip"}`)})
	}
	events = append(events, LogEvent{Seq: int64(maxLogEventsPerRead + 15), T: "stage", Raw: []byte(`{"stage":"manifest","state":"done"}`)})
	o.afterLog(ctx, r, logOutcome{events: events})
	stored, err := st.ListRunEvents(ctx, r.ID, 0, 500)
	if err != nil {
		t.Fatal(err)
	}
	var stageSeen bool
	for _, ev := range stored {
		if ev.Kind == "stage" {
			var payload map[string]any
			if json.Unmarshal(ev.Data, &payload) == nil && payload["stage"] == "manifest" {
				stageSeen = true
			}
		}
	}
	if !stageSeen {
		t.Fatalf("newest stage event was dropped; stored=%d", len(stored))
	}
}

type failingReader struct{ err error }

func (f failingReader) Read([]byte) (int, error) { return 0, f.err }

func TestGGUFReaderPreservesNonEOFErrors(t *testing.T) {
	boom := errors.New("disk read error")
	_, err := readGGUF(failingReader{err: boom})
	if err == nil || errors.Is(err, ErrGGUFInvalid) || !errors.Is(err, boom) {
		t.Fatalf("err = %v, want non-ErrGGUFInvalid wrapping boom", err)
	}
}

func TestWriteRootFileAndCopyVerifiedCleanPartOnFailure(t *testing.T) {
	dir := t.TempDir()
	root, err := os.OpenRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	// Make target a non-empty directory so Rename(part, target) fails.
	if err := root.MkdirAll("taken/sub", 0o700); err != nil {
		t.Fatal(err)
	}
	if err := writeRootFile(root, "taken", []byte("abc")); err == nil {
		t.Fatal("expected rename failure")
	}
	if _, err := os.Stat(filepath.Join(dir, "taken.part")); !os.IsNotExist(err) {
		t.Fatalf("writeRootFile left .part behind: %v", err)
	}
	if _, _, err := copyVerified(root, "taken", bytes.NewReader([]byte("abc")), 3, "", 16); err == nil {
		t.Fatal("expected copyVerified rename failure")
	}
	if _, err := os.Stat(filepath.Join(dir, "taken.part")); !os.IsNotExist(err) {
		t.Fatalf("copyVerified left .part behind: %v", err)
	}
}

func TestStepCleaningUpdatesFinishedCreateDatasetStatus(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	r := fx.drive(fx.untilState(RunCreatingDataset))
	// Advance once so create_dataset step is recorded active, then fail that job and cancel the run.
	fx.step()
	r = fx.get()
	rec := r.Remote.Step(StepCreateDataset)
	if rec == nil || rec.JobID == "" {
		t.Fatalf("expected active create_dataset job, got %+v", r.Remote.Jobs)
	}
	// Mark the Kaggle job failed directly in the fake store before cancelling.
	ctx := context.Background()
	fx.f.SetJobStatus(rec.JobID, KaggleJobFailed, "boom")
	if _, err := fx.o.Cancel(ctx, r.ID); err != nil {
		t.Fatal(err)
	}
	end := fx.drive(nil)
	if end.State != RunCancelled {
		t.Fatalf("state = %s, want cancelled", end.State)
	}
	if len(end.Leftovers) != 0 {
		t.Fatalf("expected no phantom dataset leftover when create_dataset failed, got %+v", end.Leftovers)
	}
}

func TestArchivedProjectRejectsCreateRunAndDeletedJobStopsCleanly(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, err := st.CreateProject(ctx, ProjectInput{Name: "Arch", Recipe: RecipeAssistant})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.SetArchived(ctx, p.ID, true); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateRun(ctx, Run{ID: newTestID(), ProjectID: p.ID, Backend: BackendKaggle, State: RunQueued, ProfileID: "gemma3-270m", Preset: "quick"}); !errors.Is(err, ErrProjectArchived) {
		t.Fatalf("CreateRun on archived project = %v, want ErrProjectArchived", err)
	}
	if err := st.SaveSuggestions(ctx, newTestID(), []CleanItem{{ID: 1, Action: "keep"}}, map[int64]int64{1: 1}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("SaveSuggestions on missing job = %v, want ErrNotFound", err)
	}

	// Runner maps ErrNotFound to JobCancelled rather than internal failure.
	p2, _ := st.CreateProject(ctx, ProjectInput{Name: "Gone", Recipe: RecipeAssistant})
	r := NewRunner(st, nil)
	defer r.Close()
	job, err := r.Start(ctx, nil, p2.ID, "import_file", nil, 1, func(context.Context, func(Progress)) (JobResult, error) {
		return JobResult{}, ErrNotFound
	})
	if err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		got, err := st.GetJob(ctx, job.ID)
		if err == nil && got.State == JobCancelled {
			break
		}
		if err == nil && got.State == JobFailed {
			t.Fatalf("job ended failed/%s instead of cancelled", got.ErrorCode)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestStructureProblemsEmptyUserAndImportTextShapeGuard(t *testing.T) {
	probs := StructureProblems(rowKindChat, []Message{{Role: "user", Content: "   "}, {Role: "assistant", Content: "ok"}}, RecipeAssistant)
	if len(probs) != 1 || probs[0] != "empty_user" {
		t.Fatalf("probs = %v, want [empty_user]", probs)
	}

	pv, err := PreviewImport([]byte(`{"text":"hello"}`+"\n"), "jsonl", &Mapping{Shape: "text", Text: "text"}, RecipeAssistant)
	if err != nil {
		t.Fatal(err)
	}
	if len(pv.Issues) == 0 || pv.Issues[0].Line != 0 || pv.Issues[0].MessageKey != "chibi_sensei.import.text_needs_free" {
		t.Fatalf("preview issues = %+v, want line-0 text_needs_free", pv.Issues)
	}

	// Streaming paragraph splitter handles single huge blank-line-free text without panicking or exceeding max.
	huge := strings.Repeat("word ", 5000)
	parts := SplitParagraphs(huge, 200)
	if len(parts) < 100 {
		t.Fatalf("expected many parts, got %d", len(parts))
	}
	for i, part := range parts {
		if len([]rune(part)) > 200 {
			t.Fatalf("part %d has %d runes > 200", i, len([]rune(part)))
		}
	}
}

func TestDownloadLocalFileErrorRoutesToLocalError(t *testing.T) {
	fx := newRunFixture(t, fixtureOpts{profile: "gemma3-270m"})
	d := &openErrDriver{fakeKaggle: fx.f, openErr: errors.New("permission denied")}
	fx.useDriver(d)
	r := fx.drive(fx.untilState(RunDownloading))
	// Step through Execute/Job polling + 5 localError attempts (returns openErr per failed OpenFile; 5th fails into cleaning/failed).
	var end Run
	for i := 0; i < 60; i++ {
		end = fx.get()
		if RunTerminal(end.State) {
			break
		}
		_, err := fx.o.Step(context.Background(), r.ID)
		if err != nil && !errors.Is(err, d.openErr) {
			t.Fatalf("unexpected step error in %s: %v", end.State, err)
		}
		fx.clk.Advance(61 * time.Second)
	}
	if end.State != RunFailed || end.ErrorCode != "internal_error" {
		t.Fatalf("end = %s %s, want failed/internal_error", end.State, end.ErrorCode)
	}
}

type openErrDriver struct {
	*fakeKaggle
	openErr error
}

func (d *openErrDriver) OpenFile(project, name string) (*os.File, error) {
	if strings.Contains(name, OutStatus) {
		return nil, d.openErr
	}
	return d.fakeKaggle.OpenFile(project, name)
}

func newTestID() string {
	return fmt.Sprintf("00000000-0000-4000-8000-%012d", time.Now().UnixNano()%1_000_000_000_000)
}

var _ = http.StatusOK
var _ = io.EOF
