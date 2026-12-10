package desktop

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

func TestLooperRunStateHolderTryStartAllowsOneConcurrentRun(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	start := make(chan struct{})
	var wg sync.WaitGroup
	var successes int32

	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			_, cancel := context.WithCancel(context.Background())
			if err := holder.TryStart(3, cancel); err != nil {
				cancel()
				return
			}
			atomic.AddInt32(&successes, 1)
		}()
	}

	close(start)
	wg.Wait()
	if successes != 1 {
		t.Fatalf("successful TryStart calls = %d, want 1", successes)
	}
	if state := holder.State(); !state.Running || state.MaxRounds != 3 || state.Status != "running" {
		t.Fatalf("state after TryStart = %+v, want running with max rounds", state)
	}
	holder.SetIdle()
	if state := holder.State(); state.Running {
		t.Fatalf("state after SetIdle = %+v, want idle", state)
	}
}

func TestLooperRunStateHolderPauseAndResumeSnapshot(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	if _, ok := holder.GetResumeState(); ok {
		t.Fatal("expected no resume state initially")
	}

	_, cancel := context.WithCancel(context.Background())
	if err := holder.TryStart(20, cancel); err != nil {
		cancel()
		t.Fatalf("TryStart failed: %v", err)
	}

	holder.RequestPause()
	if !holder.IsPauseRequested() {
		t.Fatal("pause request should be visible")
	}

	rs := LooperResumeState{
		Round:           7,
		BestScore:       72,
		ScoreHistory:    []int{40, 55, 72},
		LastFeedback:    "strengthen the ending",
		LastWorkSummary: "rewrote chapter 3",
	}
	holder.SaveResumeState(rs)

	st := holder.State()
	if !st.Paused || st.ResumeFrom != 7 || st.ResumeSnapshot == nil || st.Status != "paused" {
		t.Fatalf("state after pause not correct: %+v", st)
	}
	if st.Running {
		t.Fatal("running must be false while paused")
	}

	got, ok := holder.GetResumeState()
	if !ok {
		t.Fatal("expected resume state to exist")
	}
	if got.Round != 7 || got.LastWorkSummary != "rewrote chapter 3" || got.BestScore != 72 {
		t.Fatalf("resume snapshot mismatch: %+v", got)
	}

	holder.SetIdle()
	st2 := holder.State()
	if !st2.Paused || st2.ResumeFrom != 7 || st2.Status != "paused" {
		t.Fatal("SetIdle must preserve pause/resume info")
	}

	holder.ClearResumeState()
	if _, ok := holder.GetResumeState(); ok {
		t.Fatal("resume state should be gone after ClearResumeState")
	}
}

func TestLooperRunStateHolderTerminalStatuses(t *testing.T) {
	t.Parallel()

	t.Run("stopped", func(t *testing.T) {
		holder := NewLooperRunStateHolder()
		_, cancel := context.WithCancel(context.Background())
		if err := holder.TryStart(5, cancel); err != nil {
			cancel()
			t.Fatalf("TryStart: %v", err)
		}
		holder.SetStopped()
		holder.SetIdle()
		st := holder.State()
		if !st.Stopped || st.Error != "" || st.Status != "stopped" {
			t.Fatalf("stopped state = %+v", st)
		}
	})

	t.Run("completed", func(t *testing.T) {
		holder := NewLooperRunStateHolder()
		_, cancel := context.WithCancel(context.Background())
		if err := holder.TryStart(5, cancel); err != nil {
			cancel()
			t.Fatal(err)
		}
		holder.SetStatus("completed")
		holder.SetIdle()
		if got := holder.State().Status; got != "completed" {
			t.Fatalf("status = %q", got)
		}
	})

	t.Run("stalled", func(t *testing.T) {
		holder := NewLooperRunStateHolder()
		_, cancel := context.WithCancel(context.Background())
		if err := holder.TryStart(5, cancel); err != nil {
			cancel()
			t.Fatal(err)
		}
		holder.SetStatus("stalled")
		holder.SetIdle()
		if got := holder.State().Status; got != "stalled" {
			t.Fatalf("status = %q", got)
		}
	})

	t.Run("max_rounds", func(t *testing.T) {
		holder := NewLooperRunStateHolder()
		_, cancel := context.WithCancel(context.Background())
		if err := holder.TryStart(5, cancel); err != nil {
			cancel()
			t.Fatal(err)
		}
		holder.SetStatus("max_rounds")
		holder.SetIdle()
		if got := holder.State().Status; got != "max_rounds" {
			t.Fatalf("status = %q", got)
		}
	})
}

func TestLooperResumeStateKeepsSnapshotUntilClear(t *testing.T) {
	t.Parallel()
	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	if err := holder.TryStart(10, cancel); err != nil {
		cancel()
		t.Fatalf("TryStart: %v", err)
	}
	holder.SaveResumeState(LooperResumeState{
		Round:           3,
		LastWorkSummary: "first draft",
		LastFeedback:    "score 70",
	})
	rs, ok := holder.GetResumeState()
	if !ok || rs.LastWorkSummary != "first draft" || rs.Round != 3 {
		t.Fatalf("resume state = %+v ok=%v", rs, ok)
	}
	_, cancel2 := context.WithCancel(context.Background())
	if err := holder.TryStartResume(10, 3, cancel2); err != nil {
		cancel2()
		t.Fatalf("TryStartResume: %v", err)
	}
	if _, ok := holder.GetResumeState(); !ok {
		t.Fatal("snapshot should remain after TryStartResume")
	}
	holder.ClearResumeState()
	if _, ok := holder.GetResumeState(); ok {
		t.Fatal("snapshot should be gone after ClearResumeState")
	}
}

func TestStallWithoutImprovement(t *testing.T) {
	t.Parallel()
	if StallWithoutImprovement([]int{40, 55}, 3) {
		t.Fatal("short history must not stall")
	}
	if StallWithoutImprovement([]int{40, 55, 55, 55}, 3) {
		t.Fatal("later scores beat the prefix best")
	}
	if !StallWithoutImprovement([]int{40, 55, 50, 50, 50}, 3) {
		t.Fatal("expected stall when last 3 scores do not beat 55")
	}
	if StallWithoutImprovement([]int{70, 80, 90}, 0) {
		t.Fatal("stallN 0 disables detection")
	}
}

func openLooperTestStore(t *testing.T) *LooperPresetStore {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	store := NewLooperPresetStore(db)
	if err := store.Init(context.Background()); err != nil {
		t.Fatalf("init: %v", err)
	}
	return store
}

func TestBuiltinLooperPresetsKeepFilesWhereTheirToolsLook(t *testing.T) {
	t.Parallel()
	byKey := map[string]LooperPreset{}
	for _, p := range DefaultLooperPresets() {
		byKey[p.BuiltinKey] = p
	}
	readme, ok := byKey["project_readme"]
	if !ok {
		t.Fatal("project_readme preset missing")
	}
	for _, want := range []string{"filesystem", "virtual_desktop_files", "Documents/Looper/README.md", "virtual_desktop_apps open_in_app"} {
		if !strings.Contains(readme.Finish, want) {
			t.Errorf("project_readme Finish missing %q: %s", want, readme.Finish)
		}
	}
	py, ok := byKey["python_tool"]
	if !ok {
		t.Fatal("python_tool preset missing")
	}
	for _, want := range []string{"virtual_desktop_files", "execute_python", "unittest", "temporary directory"} {
		if !strings.Contains(py.Work, want) {
			t.Errorf("python_tool Work missing %q: %s", want, py.Work)
		}
	}
}

func TestLooperPresetStoreSeedsV2Builtins(t *testing.T) {
	t.Parallel()
	store := openLooperTestStore(t)
	presets, err := store.ListPresets(context.Background())
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	keys := map[string]bool{}
	for _, p := range presets {
		if p.IsBuiltin {
			keys[p.BuiltinKey] = true
			if strings.TrimSpace(p.Goal) == "" || strings.TrimSpace(p.Work) == "" || strings.TrimSpace(p.Evaluate) == "" {
				t.Fatalf("builtin %q missing v2 fields: %+v", p.Name, p)
			}
		}
		if p.Name == "Ralph Loop" || p.Name == "Story Iteration" {
			t.Fatalf("obsolete builtin still present: %s", p.Name)
		}
	}
	for _, key := range []string{"short_story", "python_tool", "research_briefing", "project_readme", "flashcards"} {
		if !keys[key] {
			t.Fatalf("missing builtin key %s", key)
		}
	}
}

func TestLooperPresetStorePersistsV2Fields(t *testing.T) {
	t.Parallel()
	store := openLooperTestStore(t)
	id, err := store.SavePreset(context.Background(), LooperPreset{
		Name:        "User Loop",
		Goal:        "Write a note",
		Work:        "Improve the note",
		Evaluate:    "Score clarity",
		Finish:      "Open the note",
		MaxRounds:   6,
		TargetScore: 80,
		StallRounds: 2,
	})
	if err != nil {
		t.Fatalf("save: %v", err)
	}
	got, err := store.GetPreset(context.Background(), id)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if got.Goal != "Write a note" || got.Work != "Improve the note" || got.Evaluate != "Score clarity" {
		t.Fatalf("v2 fields mismatch: %+v", got)
	}
	if got.MaxRounds != 6 || got.TargetScore != 80 || got.StallRounds != 2 || got.Finish != "Open the note" {
		t.Fatalf("settings mismatch: %+v", got)
	}
	if got.IsBuiltin {
		t.Fatal("user preset must not be builtin")
	}
}

func TestLooperPresetStoreMigratesLegacyUserPreset(t *testing.T) {
	t.Parallel()
	path := filepath.Join(t.TempDir(), "looper.db")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	t.Cleanup(func() { db.Close() })

	if _, err := db.Exec(`CREATE TABLE desktop_looper_presets (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL UNIQUE,
		is_builtin INTEGER DEFAULT 0,
		prepare TEXT NOT NULL,
		plan TEXT NOT NULL,
		action TEXT NOT NULL,
		test TEXT NOT NULL,
		exit_cond TEXT NOT NULL,
		finish TEXT DEFAULT '',
		provider_id TEXT DEFAULT '',
		model TEXT DEFAULT '',
		max_iter INTEGER DEFAULT 20
	)`); err != nil {
		t.Fatalf("create legacy table: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO desktop_looper_presets(name, is_builtin, prepare, plan, action, test, exit_cond, finish, max_iter)
		VALUES('Legacy User', 0, 'prep text', 'plan text', 'action text', 'test text', 'exit text', 'finish text', 12)`); err != nil {
		t.Fatalf("insert legacy: %v", err)
	}
	if _, err := db.Exec(`INSERT INTO desktop_looper_presets(name, is_builtin, prepare, plan, action, test, exit_cond, finish, max_iter)
		VALUES('Ralph Loop', 1, 'old', 'old', 'old', 'old', 'old', 'old', 18)`); err != nil {
		t.Fatalf("insert old builtin: %v", err)
	}

	store := NewLooperPresetStore(db)
	store.SetDBPath(filepath.Join(t.TempDir(), "missing", "looper.db"))
	if err := store.Init(context.Background()); err == nil {
		t.Fatal("migration proceeded without its backup")
	}
	if has, err := store.tableHasColumn(context.Background(), "desktop_looper_presets", "goal"); err != nil || has {
		t.Fatalf("goal column after failed backup = %v, %v", has, err)
	}
	store.SetDBPath(path)
	if err := store.Init(context.Background()); err != nil {
		t.Fatalf("init: %v", err)
	}

	backup := openTestSQLite(t, path+".looper-v2.bak")
	assertSingleString(t, backup, "SELECT prepare FROM desktop_looper_presets WHERE name='Legacy User'", nil, "prep text")
	if has, err := NewLooperPresetStore(backup).tableHasColumn(context.Background(), "desktop_looper_presets", "goal"); err != nil || has {
		t.Fatalf("goal column in pre-migration backup = %v, %v", has, err)
	}

	presets, err := store.ListPresets(context.Background())
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	var user LooperPreset
	var foundUser bool
	for _, p := range presets {
		if p.Name == "Ralph Loop" {
			t.Fatal("old Ralph Loop builtin should be removed")
		}
		if p.Name == "Legacy User" {
			foundUser = true
			user = p
		}
	}
	if !foundUser {
		t.Fatal("user preset missing after migration")
	}
	if user.Goal != "prep text" {
		t.Fatalf("goal = %q", user.Goal)
	}
	if !strings.Contains(user.Work, "plan text") || !strings.Contains(user.Work, "action text") {
		t.Fatalf("work = %q", user.Work)
	}
	if !strings.Contains(user.Evaluate, "test text") || !strings.Contains(user.Evaluate, "Done when: exit text") {
		t.Fatalf("evaluate = %q", user.Evaluate)
	}
	if user.Finish != "finish text" || user.MaxRounds != 12 {
		t.Fatalf("finish/max = %q %d", user.Finish, user.MaxRounds)
	}
}

func TestLooperPresetStoreInitRefreshesBuiltinPresets(t *testing.T) {
	t.Parallel()
	store := openLooperTestStore(t)
	if _, err := store.db.Exec(`UPDATE desktop_looper_presets SET finish='Old finish' WHERE builtin_key='short_story' AND is_builtin=1`); err != nil {
		t.Fatalf("simulate old builtin: %v", err)
	}
	if err := store.Init(context.Background()); err != nil {
		t.Fatalf("refresh init: %v", err)
	}
	var finish string
	if err := store.db.QueryRow(`SELECT finish FROM desktop_looper_presets WHERE builtin_key='short_story'`).Scan(&finish); err != nil {
		t.Fatalf("read refreshed preset: %v", err)
	}
	if !strings.Contains(finish, "open_in_app") {
		t.Fatalf("finish prompt was not refreshed: %q", finish)
	}
}

func TestLooperRunStoreRetentionAndCRUD(t *testing.T) {
	t.Parallel()
	store := openLooperTestStore(t)
	ctx := context.Background()
	now := time.Now().UTC()
	for i := 1; i <= 22; i++ {
		if _, err := store.SaveRun(ctx, LooperRunRecord{
			PresetName:  "Demo",
			GoalExcerpt: strings.Repeat("g", 300),
			Status:      "completed",
			Rounds:      i,
			MaxRounds:   10,
			BestScore:   80,
			FinalScore:  70,
			StartedAt:   now,
			FinishedAt:  now,
			Logs: []LooperLogEntry{{
				Round:    i,
				Step:     "work",
				Response: strings.Repeat("x", 50),
			}},
		}); err != nil {
			t.Fatalf("save run %d: %v", i, err)
		}
	}
	runs, err := store.ListRuns(ctx)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(runs) != LooperRunRetention {
		t.Fatalf("retention = %d, want %d", len(runs), LooperRunRetention)
	}
	if runs[0].Rounds != 22 {
		t.Fatalf("newest rounds = %d, want 22", runs[0].Rounds)
	}
	if runs[0].Logs != nil {
		t.Fatal("list must omit logs")
	}
	if len([]rune(runs[0].GoalExcerpt)) > LooperGoalExcerptLimit {
		t.Fatalf("excerpt too long: %d", len([]rune(runs[0].GoalExcerpt)))
	}

	detail, err := store.GetRun(ctx, runs[0].ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if len(detail.Logs) != 1 || detail.Logs[0].Step != "work" {
		t.Fatalf("detail logs = %+v", detail.Logs)
	}
	if err := store.DeleteRun(ctx, detail.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if err := store.ClearRuns(ctx); err != nil {
		t.Fatalf("clear: %v", err)
	}
	left, err := store.ListRuns(ctx)
	if err != nil {
		t.Fatalf("list after clear: %v", err)
	}
	if len(left) != 0 {
		t.Fatalf("runs left = %d", len(left))
	}
}

func TestLooperRunStateHolderStreamsAbsoluteLogIndexes(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := holder.TryStart(5, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	first := holder.State().RunID
	if first == 0 {
		t.Fatal("a started run needs a run id")
	}

	holder.AppendLog(LooperLogEntry{Round: 1, Step: "work"})
	holder.AppendLog(LooperLogEntry{Round: 1, Step: "evaluate", Score: 70})
	tail := holder.StateSince(1)
	if tail.LogsFrom != 1 || tail.LogTotal != 2 || len(tail.Logs) != 1 || tail.Logs[0].Step != "evaluate" {
		t.Fatalf("tail since 1 = from %d total %d logs %+v", tail.LogsFrom, tail.LogTotal, tail.Logs)
	}
	if empty := holder.StateSince(2); len(empty.Logs) != 0 || empty.LogTotal != 2 || empty.Logs == nil {
		t.Fatalf("up-to-date client must get an empty (non-null) tail, got %+v", empty.Logs)
	}

	for i := 0; i < LooperMaxLogEntries+10; i++ {
		holder.AppendLog(LooperLogEntry{Round: 2, Step: "work"})
	}
	trimmed := holder.StateSince(0)
	wantTotal := 2 + LooperMaxLogEntries + 10
	if trimmed.LogTotal != wantTotal || trimmed.LogsFrom != wantTotal-LooperMaxLogEntries || len(trimmed.Logs) != LooperMaxLogEntries {
		t.Fatalf("after trim: from %d total %d len %d, want from %d total %d len %d",
			trimmed.LogsFrom, trimmed.LogTotal, len(trimmed.Logs), wantTotal-LooperMaxLogEntries, wantTotal, LooperMaxLogEntries)
	}
	// A client that only saw 5 entries asks for the tail but gets what survived.
	stale := holder.StateSince(5)
	if stale.LogsFrom != trimmed.LogsFrom || len(stale.Logs) != LooperMaxLogEntries {
		t.Fatalf("stale request must clamp to the retained window, got from %d len %d", stale.LogsFrom, len(stale.Logs))
	}

	holder.SetIdle()
	_, cancel2 := context.WithCancel(context.Background())
	defer cancel2()
	if err := holder.TryStart(5, cancel2); err != nil {
		t.Fatalf("second TryStart: %v", err)
	}
	next := holder.State()
	if next.RunID == first || next.LogTotal != 0 || next.LogsFrom != 0 {
		t.Fatalf("a fresh run must restart the log window: %+v", next)
	}
}

func TestLooperRunStateHolderChangedWakesOnEveryMutation(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	defer cancel()

	wake := holder.Changed()
	select {
	case <-wake:
		t.Fatal("Changed must stay open until something mutates")
	default:
	}
	before := holder.State().Rev
	if err := holder.TryStart(3, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	select {
	case <-wake:
	case <-time.After(time.Second):
		t.Fatal("TryStart did not wake Changed waiters")
	}
	if holder.State().Rev <= before {
		t.Fatal("revision must grow with every mutation")
	}

	// Order matters: a pause request only counts while the run is active, so
	// "pause" must come before the mutations that end the run.
	for _, step := range []struct {
		name   string
		mutate func()
	}{
		{"step", func() { holder.SetStep("evaluate") }},
		{"round", func() { holder.SetRound(2) }},
		{"status", func() { holder.SetStatus("running") }},
		{"log", func() { holder.AppendLog(LooperLogEntry{Step: "work"}) }},
		{"score", func() { holder.RecordEvaluation(60, "f", "s") }},
		{"failure", func() { holder.RecordEvaluationFailure(1) }},
		{"usage", func() { holder.AddUsage(10, 5, 0.01) }},
		{"result", func() { holder.SetLastResult("r") }},
		{"runinfo", func() { holder.SetRunInfo(80, true, "Story", "Write it") }},
		{"pause", func() { holder.RequestPause() }},
		{"clearrun", func() { holder.ClearResumeState() }},
		{"stopped", func() { holder.SetStopped() }},
		{"error", func() { holder.SetError("boom") }},
		{"idle", func() { holder.SetIdle() }},
	} {
		name, mutate := step.name, step.mutate
		ch := holder.Changed()
		mutate()
		select {
		case <-ch:
		default:
			t.Fatalf("%s did not wake Changed waiters", name)
		}
	}
}

func TestLooperRunStateHolderPauseRequestIsVisibleUntilItTakesEffect(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	holder.RequestPause()
	if holder.State().PauseRequested || holder.IsPauseRequested() {
		t.Fatal("an idle holder must ignore pause requests")
	}
	if err := holder.TryStart(3, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	holder.RequestPause()
	if !holder.State().PauseRequested || !holder.IsPauseRequested() {
		t.Fatal("a running holder must expose the pending pause")
	}
	holder.SaveResumeState(LooperResumeState{Round: 1})
	state := holder.State()
	if state.PauseRequested || !state.Paused || state.Running {
		t.Fatalf("pausing must clear the pending flag: %+v", state)
	}
}

func TestLooperRunStateHolderDiscardPausedStopsTheRun(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	if holder.DiscardPaused() {
		t.Fatal("nothing is paused on a fresh holder")
	}
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := holder.TryStart(3, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	if holder.DiscardPaused() {
		t.Fatal("a running loop must be stopped, not discarded")
	}
	holder.SaveResumeState(LooperResumeState{Round: 2, BestScore: 71, ScoreHistory: []int{60, 71}})
	holder.SetIdle()
	if state := holder.State(); !state.Paused || state.Status != "paused" {
		t.Fatalf("setup: paused run expected, got %+v", state)
	}
	if !holder.DiscardPaused() {
		t.Fatal("a paused run must be discardable")
	}
	state := holder.State()
	if state.Paused || state.Running || state.Status != "stopped" || !state.Stopped || state.ResumeSnapshot != nil || state.ResumeFrom != 0 {
		t.Fatalf("discarded run = %+v, want stopped with the resume snapshot gone", state)
	}
	if _, ok := holder.GetResumeState(); ok {
		t.Fatal("resume snapshot must be dropped")
	}
	if holder.DiscardPaused() {
		t.Fatal("a second discard has nothing to do")
	}
	if err := holder.TryStartResume(3, 2, cancel); err == nil {
		t.Fatal("a discarded run cannot be resumed")
	}
}

func TestLooperRunStateHolderElapsedSkipsPausedTime(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := holder.TryStart(3, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	time.Sleep(30 * time.Millisecond)
	holder.SaveResumeState(LooperResumeState{Round: 1})
	frozen := holder.State().ElapsedMS
	if frozen < 20 {
		t.Fatalf("elapsed while running = %dms, want >= 20", frozen)
	}
	time.Sleep(40 * time.Millisecond)
	if again := holder.State().ElapsedMS; again != frozen {
		t.Fatalf("elapsed must not advance while paused: %d -> %d", frozen, again)
	}
	if err := holder.TryStartResume(3, 1, cancel); err != nil {
		t.Fatalf("TryStartResume: %v", err)
	}
	time.Sleep(20 * time.Millisecond)
	if resumed := holder.State().ElapsedMS; resumed <= frozen {
		t.Fatalf("elapsed must continue after resume: %d -> %d", frozen, resumed)
	}
}

func TestLooperRunStateHolderEvaluationFailureLeavesScoresUntouched(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := holder.TryStart(4, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	holder.RecordEvaluation(72, "tighten", "ok")
	holder.RecordEvaluationFailure(1)
	state := holder.State()
	if len(state.ScoreHistory) != 1 || state.BestScore != 72 || state.LastFeedback != "tighten" || state.EvalFailures != 1 {
		t.Fatalf("a failed review must not touch scores: %+v", state)
	}
	holder.RecordEvaluation(80, "better", "ok")
	if state := holder.State(); state.EvalFailures != 0 || len(state.ScoreHistory) != 2 {
		t.Fatalf("a valid review resets the failure streak: %+v", state)
	}
}

// A parked run still owns its checkpoint: a new run may not replace it.
func TestLooperTryStartRefusesAParkedRun(t *testing.T) {
	t.Parallel()

	holder := NewLooperRunStateHolder()
	_, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := holder.TryStart(3, cancel); err != nil {
		t.Fatalf("TryStart: %v", err)
	}
	holder.SaveResumeState(LooperResumeState{Round: 2})

	_, cancel2 := context.WithCancel(context.Background())
	defer cancel2()
	if err := holder.TryStart(3, cancel2); !errors.Is(err, ErrLooperPausedRun) {
		t.Fatalf("TryStart while a run is parked = %v, want ErrLooperPausedRun", err)
	}
	if _, ok := holder.GetResumeState(); !ok {
		t.Fatal("the parked run must keep its resume snapshot")
	}
}

// A preset write reports a missing preset and a builtin preset apart, so the
// handler can answer 404 and 409 instead of a silent success.
func TestLooperPresetStoreReportsTypedWriteErrors(t *testing.T) {
	t.Parallel()

	store := openLooperTestStore(t)
	ctx := context.Background()

	if _, err := store.SavePreset(ctx, LooperPreset{ID: 987654, Name: "Ghost", Goal: "g", Work: "w", Evaluate: "e"}); !errors.Is(err, ErrLooperPresetNotFound) {
		t.Fatalf("SavePreset on a missing preset = %v, want ErrLooperPresetNotFound", err)
	}
	if err := store.DeletePreset(ctx, 987654); !errors.Is(err, ErrLooperPresetNotFound) {
		t.Fatalf("DeletePreset on a missing preset = %v, want ErrLooperPresetNotFound", err)
	}

	presets, err := store.ListPresets(ctx)
	if err != nil {
		t.Fatalf("list presets: %v", err)
	}
	builtin := LooperPreset{}
	for _, p := range presets {
		if p.IsBuiltin {
			builtin = p
			break
		}
	}
	if builtin.ID == 0 {
		t.Fatal("no builtin preset was seeded")
	}
	if _, err := store.SavePreset(ctx, LooperPreset{ID: builtin.ID, Name: "Changed", Goal: "g", Work: "w", Evaluate: "e"}); !errors.Is(err, ErrLooperBuiltinPreset) {
		t.Fatalf("SavePreset on a builtin preset = %v, want ErrLooperBuiltinPreset", err)
	}
	if err := store.DeletePreset(ctx, builtin.ID); !errors.Is(err, ErrLooperBuiltinPreset) {
		t.Fatalf("DeletePreset on a builtin preset = %v, want ErrLooperBuiltinPreset", err)
	}

	id, err := store.SavePreset(ctx, LooperPreset{Name: "User", Goal: "g", Work: "w", Evaluate: "e"})
	if err != nil {
		t.Fatalf("SavePreset: %v", err)
	}
	if _, err := store.SavePreset(ctx, LooperPreset{ID: id, Name: "User 2", Goal: "g", Work: "w", Evaluate: "e"}); err != nil {
		t.Fatalf("SavePreset update: %v", err)
	}
	stored, err := store.GetPreset(ctx, id)
	if err != nil {
		t.Fatalf("get preset: %v", err)
	}
	if stored.Name != "User 2" {
		t.Fatalf("preset name = %q, want the updated name", stored.Name)
	}
}
