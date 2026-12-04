package chibisensei

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"
)

func editRow(t *testing.T, st *Store, pid string, id, rev int64, a string) Row {
	t.Helper()
	r, _, err := st.UpdateRow(context.Background(), pid, id, rev, chatInput("question", a))
	if err != nil {
		t.Fatalf("update at rev %d: %v", rev, err)
	}
	return r
}

// lastBatch returns the id of the newest batch of the project.
func lastBatch(t *testing.T, st *Store, pid string) string {
	t.Helper()
	h, err := st.History(context.Background(), pid, 1)
	if err != nil || len(h) == 0 {
		t.Fatalf("history: %v %v", h, err)
	}
	return h[0].BatchID
}

func TestUndoNeverReusesARevision(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p := seedRows(t, st, chatInput("question", "first answer"))
	row := allRows(t, st, p.ID)[0]
	r2 := editRow(t, st, p.ID, row.ID, row.Rev, "second answer") // rev 2
	if _, err := st.Undo(ctx, p.ID, lastBatch(t, st, p.ID)); err != nil {
		t.Fatal(err)
	}
	cur, _ := st.GetRow(ctx, p.ID, row.ID)
	if cur.Rev <= r2.Rev || cur.Messages[1].Content != "first answer" {
		t.Fatalf("after undo: rev %d (was %d), %+v", cur.Rev, r2.Rev, cur.Messages)
	}
	editRow(t, st, p.ID, row.ID, cur.Rev, "third answer")
	if _, _, err := st.UpdateRow(ctx, p.ID, row.ID, r2.Rev, chatInput("question", "stale save")); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale If-Match must be refused, got %v", err)
	}
	if got, _ := st.GetRow(ctx, p.ID, row.ID); got.Messages[1].Content != "third answer" {
		t.Fatalf("newer text overwritten: %+v", got.Messages)
	}
}

func TestUndoRefusesStaleSuggestion(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p := seedRows(t, st, chatInput("question", "first answer"))
	row := allRows(t, st, p.ID)[0]
	r2 := editRow(t, st, p.ID, row.ID, row.Rev, "second answer")
	fix := CleanItem{ID: row.ID, Action: "fix", Reason: "r", Messages: []Message{{"user", "question"}, {"assistant", "suggested answer"}}}
	seedTestJob(t, st, p.ID, "job-x")
	if err := st.SaveSuggestions(ctx, "job-x", []CleanItem{fix}, map[int64]int64{row.ID: r2.Rev}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.Undo(ctx, p.ID, lastBatch(t, st, p.ID)); err != nil {
		t.Fatal(err)
	}
	cur, _ := st.GetRow(ctx, p.ID, row.ID)
	editRow(t, st, p.ID, row.ID, cur.Rev, "third answer")
	out, err := st.ApplySuggestions(ctx, p.ID, "job-x", []int64{row.ID})
	if err != nil || out.Applied != 0 || out.Skipped != 1 {
		t.Fatalf("apply = %+v, %v", out, err)
	}
}

func TestChainedUndoOverThreeBatches(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p := seedRows(t, st, chatInput("question", "answer 0"))
	row := allRows(t, st, p.ID)[0]
	rev := row.Rev
	var batches []string
	for _, a := range []string{"answer 1", "answer 2", "answer 3"} {
		rev = editRow(t, st, p.ID, row.ID, rev, a).Rev
		batches = append(batches, lastBatch(t, st, p.ID))
	}
	// The oldest batch cannot be undone while later ones stand.
	if _, err := st.Undo(ctx, p.ID, batches[0]); !errors.Is(err, ErrUndoConflict) {
		t.Fatalf("out-of-order undo: %v", err)
	}
	for i := 2; i >= 0; i-- {
		if _, err := st.Undo(ctx, p.ID, batches[i]); err != nil {
			t.Fatalf("undo batch %d: %v", i, err)
		}
		got, _ := st.GetRow(ctx, p.ID, row.ID)
		if want := "answer " + string(rune('0'+i)); got.Messages[1].Content != want {
			t.Fatalf("after undo %d: %q, want %q", i, got.Messages[1].Content, want)
		}
	}
}

func TestFinalJobWriteIsRetried(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, _ := st.CreateProject(ctx, ProjectInput{Name: "P", Recipe: RecipeAssistant})
	old := finalWriteBackoff
	finalWriteBackoff = []time.Duration{time.Millisecond, time.Millisecond, time.Millisecond}
	defer func() { finalWriteBackoff = old }()
	r := NewRunner(st, nil)
	defer r.Close()
	fails := 0
	r.finalWrite = func(ctx context.Context, q string, args ...any) error {
		if fails < 2 {
			fails++
			return errors.New("disk busy")
		}
		_, err := st.db.ExecContext(ctx, q, args...)
		return err
	}
	j, err := r.Start(ctx, nil, p.ID, "export", nil, 0, func(context.Context, func(Progress)) (JobResult, error) {
		return JobResult{Rows: 3}, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := waitJob(t, st, j.ID); got.State != JobSucceeded || got.Result.Rows != 3 || fails != 2 {
		t.Fatalf("job = %+v, fails %d", got, fails)
	}
}

func TestOrphanedRunningJobDoesNotBlockStart(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, _ := st.CreateProject(ctx, ProjectInput{Name: "P", Recipe: RecipeAssistant})
	r := NewRunner(st, nil)
	defer r.Close()
	if _, err := st.db.ExecContext(ctx, `INSERT INTO jobs(id,project_id,kind,state,params_json,progress_json,result_json,error_code,error,created,updated)
		VALUES('orphan',?,'export','running','{}','{}','{}','','','t','t')`, p.ID); err != nil {
		t.Fatal(err)
	}
	j, err := r.Start(ctx, nil, p.ID, "export", nil, 0, func(context.Context, func(Progress)) (JobResult, error) { return JobResult{}, nil })
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	waitJob(t, st, j.ID)
	if o, _ := st.GetJob(ctx, "orphan"); o.State != JobFailed || o.ErrorCode != "interrupted" {
		t.Fatalf("orphan = %+v", o)
	}
}

func TestImportExportJobsShareTwoSlots(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	r := NewRunner(st, nil)
	defer r.Close()
	release := make(chan struct{})
	block := func(ctx context.Context, _ func(Progress)) (JobResult, error) {
		select {
		case <-release:
		case <-ctx.Done():
		}
		return JobResult{}, nil
	}
	var jobs []Job
	for i := 0; i < 3; i++ {
		p, _ := st.CreateProject(ctx, ProjectInput{Name: "P", Recipe: RecipeAssistant})
		j, err := r.Start(ctx, nil, p.ID, "import_file", nil, 0, block)
		if err != nil {
			t.Fatal(err)
		}
		jobs = append(jobs, j)
	}
	if jobs[0].State != JobRunning || jobs[1].State != JobRunning || jobs[2].State != JobQueued {
		t.Fatalf("states %s %s %s", jobs[0].State, jobs[1].State, jobs[2].State)
	}
	close(release)
	for _, j := range jobs {
		if got := waitJob(t, st, j.ID); got.State != JobSucceeded {
			t.Fatalf("job %s ended %s", j.ID, got.State)
		}
	}
}

func TestSizeBytesDropsAfterDelete(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, _ := st.CreateProject(ctx, ProjectInput{Name: "P", Recipe: RecipeAssistant})
	empty := st.SizeBytes()
	big := strings.Repeat("filler text ", 400)
	var in []RowInput
	for i := 0; i < 300; i++ {
		in = append(in, chatInput(fmt.Sprintf("question %d", i), fmt.Sprintf("answer %d %s", i, big)))
	}
	if _, err := st.AddRows(ctx, p.ID, in, AddOptions{MaxRows: 50000}); err != nil {
		t.Fatal(err)
	}
	full := st.SizeBytes()
	if full <= empty+500000 {
		t.Fatalf("size did not grow: %d -> %d", empty, full)
	}
	// deleting the project drops the rows and their history snapshots, which the file keeps as free pages
	if _, err := st.SetArchived(ctx, p.ID, true); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteProject(ctx, p.ID, p.Name); err != nil {
		t.Fatal(err)
	}
	if after := st.SizeBytes(); after >= full/2 {
		t.Fatalf("size after delete %d, before %d", after, full)
	}
}

func TestApplySkipsFixWithUnknownLabel(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p, err := st.CreateProject(ctx, ProjectInput{Name: "C", Recipe: RecipeSpecialist, TaskKind: "classify", Labels: []string{"pos", "neg"}})
	if err != nil {
		t.Fatal(err)
	}
	res, err := st.AddRows(ctx, p.ID, []RowInput{chatInput("great", "pos"), chatInput("awful", "neg")}, AddOptions{})
	if err != nil || len(res.Rows) != 2 {
		t.Fatalf("add: %+v %v", res, err)
	}
	r := res.Rows
	items := []CleanItem{
		{ID: r[0].ID, Action: "fix", Reason: "r", Messages: []Message{{"user", "great"}, {"assistant", "neg"}}},
		{ID: r[1].ID, Action: "fix", Reason: "r", Messages: []Message{{"user", "awful"}, {"assistant", "meh"}}},
	}
	seedTestJob(t, st, p.ID, "job-l")
	if err := st.SaveSuggestions(ctx, "job-l", items, map[int64]int64{r[0].ID: r[0].Rev, r[1].ID: r[1].Rev}); err != nil {
		t.Fatal(err)
	}
	// "meh" is no label of the project: that fix is skipped, the other one is applied.
	out, err := st.ApplySuggestions(ctx, p.ID, "job-l", []int64{r[0].ID, r[1].ID})
	if err != nil || out.Applied != 1 || out.Skipped != 1 {
		t.Fatalf("apply = %+v, %v", out, err)
	}
	if got, _ := st.GetRow(ctx, p.ID, r[1].ID); got.Messages[1].Content != "neg" {
		t.Fatalf("row 1 = %+v", got.Messages)
	}
}

func TestListSuggestionsShowsCurrentRows(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p := seedRows(t, st, chatInput("q1", "a1"), chatInput("q2", "a2"), chatInput("q3", "a3"))
	rows := allRows(t, st, p.ID)
	items := []CleanItem{{ID: rows[0].ID, Action: "keep", Reason: "r"}, {ID: rows[1].ID, Action: "drop", Reason: "r"}, {ID: rows[2].ID, Action: "drop", Reason: "r"}}
	seedTestJob(t, st, p.ID, "job-s")
	if err := st.SaveSuggestions(ctx, "job-s", items, map[int64]int64{rows[0].ID: 1, rows[1].ID: 1, rows[2].ID: 1}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.DeleteSelected(ctx, p.ID, Select{IDs: []int64{rows[2].ID}}, AnyDataRev); err != nil {
		t.Fatal(err)
	}
	list, total, err := st.ListSuggestions(ctx, "job-s", 0, 10)
	if err != nil || total != 3 || len(list) != 3 {
		t.Fatalf("list = %d/%d, %v", len(list), total, err)
	}
	if list[0].Before == nil || list[0].Before.ID != rows[0].ID || list[1].Before == nil || list[1].Before.Messages[1].Content != "a2" || list[2].Before != nil {
		t.Fatalf("before rows: %+v", list)
	}
}

func TestAddRowsSkipDuplicatesAcrossChunks(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p := seedRows(t, st, chatInput("q0", "a0"), chatInput("q1", "a1"))
	var in []RowInput
	for i := 0; i < 1200; i++ {
		in = append(in, chatInput(fmt.Sprintf("q%d", i%1100), fmt.Sprintf("a%d", i%1100)))
	}
	res, err := st.AddRows(ctx, p.ID, in, AddOptions{MaxRows: 50000, Partial: true, SkipDuplicates: true})
	if err != nil {
		t.Fatal(err)
	}
	// 1100 distinct rows, two of which exist already; 100 repeats inside the call.
	if res.Added != 1098 || res.Skipped != 102 {
		t.Fatalf("added %d skipped %d", res.Added, res.Skipped)
	}
}

func TestRunImportReportsLimitReached(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	file := func(n int) []byte {
		var sb strings.Builder
		for i := 0; i < n; i++ {
			fmt.Fprintf(&sb, `{"prompt":"question %d","completion":"a sufficiently long answer %d"}`+"\n", i, i)
		}
		return []byte(sb.String())
	}
	run := func(rows, importMax, datasetMax int) JobResult {
		ws := newFakeWS()
		ws.files["Imports/d.jsonl"] = file(rows)
		p, _ := st.CreateProject(ctx, ProjectInput{Name: "Bot", Recipe: RecipeAssistant})
		res, err := RunImport(ctx, st, ws, p.ID, ImportParams{WorkspacePath: "Imports/d.jsonl", Format: "auto"}, 1<<20, importMax, datasetMax, func(Progress) {})
		if err != nil {
			t.Fatal(err)
		}
		return res
	}
	if res := run(12, 5, 1000); res.RowsAdded != 5 || !res.LimitReached {
		t.Fatalf("12 rows, limit 5: %+v", res)
	}
	if res := run(5, 5, 1000); res.RowsAdded != 5 || res.LimitReached {
		t.Fatalf("5 rows, limit 5: %+v", res)
	}
	if res := run(12, 1000, 5); res.RowsAdded != 5 || !res.LimitReached {
		t.Fatalf("12 rows, dataset max 5: %+v", res)
	}
}

func TestProjectLimit(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	for i := 0; i < MaxProjects; i++ {
		if _, err := st.CreateProject(ctx, ProjectInput{Name: fmt.Sprintf("P%d", i), Recipe: RecipeAssistant}); err != nil {
			t.Fatalf("project %d: %v", i, err)
		}
	}
	if _, err := st.CreateProject(ctx, ProjectInput{Name: "one too many", Recipe: RecipeAssistant}); !errors.Is(err, ErrTooManyProjects) {
		t.Fatalf("project %d: %v", MaxProjects+1, err)
	}
}

func TestLoadCheckRowsDetectsDataChange(t *testing.T) {
	ctx := context.Background()
	st := newTestStore(t)
	p := seedRows(t, st, chatInput("q1", "a1"), chatInput("q2", "a2"))
	calls := 0
	checkPageHook = func() {
		calls++
		if calls == 1 || calls == 3 { // the first page of the read and of the retry
			if _, err := st.AddRows(ctx, p.ID, []RowInput{chatInput(fmt.Sprintf("x%d", calls), "extra answer")}, AddOptions{}); err != nil {
				t.Error(err)
			}
		}
	}
	defer func() { checkPageHook = nil }()
	if _, _, err := st.LoadCheckRows(ctx, p.ID); !errors.Is(err, ErrDataChanged) {
		t.Fatalf("err = %v", err)
	}
	// a change during only the first read: the retry succeeds and sees every row
	calls = 0
	checkPageHook = func() {
		calls++
		if calls == 1 {
			if _, err := st.AddRows(ctx, p.ID, []RowInput{chatInput("late", "late answer")}, AddOptions{}); err != nil {
				t.Error(err)
			}
		}
	}
	rows, _, err := st.LoadCheckRows(ctx, p.ID)
	if err != nil || len(rows) != 5 {
		t.Fatalf("retry: %d rows, %v", len(rows), err)
	}
}
