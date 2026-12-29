package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/dbutil"
)

var (
	testChannel  = "UC" + strings.Repeat("a", 22)
	testChannel2 = "UC" + strings.Repeat("b", 22)
)

func vid(n int) string { return fmt.Sprintf("vid%08d", n) }

func openTestStore(t *testing.T) *Store {
	t.Helper()
	st, err := OpenStore(filepath.Join(t.TempDir(), "tubewatch.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	return st
}

func TestStoreSchemaAndCRUD(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "tubewatch.db")
	st, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	var version int
	if err := st.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != schemaVersion {
		t.Fatalf("user_version = %d, %v", version, err)
	}
	for _, table := range []string{"channels", "videos", "jobs", "settings", "meta"} {
		var n int
		if err := st.db.QueryRow("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?", table).Scan(&n); err != nil || n != 1 {
			t.Fatalf("table %s missing", table)
		}
	}
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	ch := Channel{ID: testChannel, Title: "Example", Mode: ModeSummarize, Status: ChannelPending, CreatedAt: now}
	if err := st.InsertChannel(ctx, ch, "https://yt3.ggpht.com/a=s176"); err != nil {
		t.Fatal(err)
	}
	if err := st.InsertChannel(ctx, ch, ""); !errors.Is(err, ErrDuplicate) {
		t.Fatalf("duplicate insert: %v", err)
	}
	for i := 1; i <= 3; i++ {
		if ok, err := st.InsertVideo(ctx, Video{ID: vid(i), ChannelID: testChannel, Title: fmt.Sprint("Video ", i), PublishedAt: now.Add(time.Duration(i) * time.Hour), DetectedAt: now}); err != nil || !ok {
			t.Fatalf("insert video %d: %v %v", i, ok, err)
		}
	}
	if ok, _ := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "again"}); ok {
		t.Fatal("duplicate video inserted")
	}
	page, err := st.Videos(ctx, VideoQuery{Filter: "all", Limit: 2})
	if err != nil || len(page.Videos) != 2 || page.Videos[0].ID != vid(3) || page.Next == "" || page.Videos[0].ChannelTitle != "Example" {
		t.Fatalf("page 1 = %+v, %v", page, err)
	}
	page2, err := st.Videos(ctx, VideoQuery{Filter: "all", Limit: 2, Before: page.Next})
	if err != nil || len(page2.Videos) != 1 || page2.Videos[0].ID != vid(1) || page2.Next != "" {
		t.Fatalf("page 2 = %+v, %v", page2, err)
	}
	if err := st.MarkSeen(ctx, vid(1)); err != nil {
		t.Fatal(err)
	}
	if err := st.MarkSeen(ctx, vid(99)); !errors.Is(err, ErrNotListed) {
		t.Fatalf("mark unknown: %v", err)
	}
	if c, _ := st.Counts(ctx); c.New != 2 || c.All != 3 {
		t.Fatalf("counts = %+v", c)
	}
	if got, _ := st.Channel(ctx, testChannel); got.Unseen != 2 || !got.HasAvatar {
		t.Fatalf("channel = %+v", got)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(2), State: JobQueued, NextRunAt: now, CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	due, err := st.DueJobs(ctx, now, 10)
	if err != nil || len(due) != 1 {
		t.Fatalf("due = %+v, %v", due, err)
	}
	job := due[0]
	job.State, job.Delivery, job.UpdatedAt = JobDone, DeliveryPending, now
	if err := st.UpdateJob(ctx, job); err != nil {
		t.Fatal(err)
	}
	if pend, _ := st.PendingDeliveries(ctx, now, 10); len(pend) != 1 {
		t.Fatal("pending delivery missing")
	}
	if err := st.SetSummary(ctx, vid(2), Summary{TLDR: "short", Points: []SummaryPoint{{Text: "p"}}, Language: "en", Source: "captions", Model: "main", CreatedAt: now}); err != nil {
		t.Fatal(err)
	}
	v, c, err := st.VideoWithChannel(ctx, vid(2))
	if err != nil || v.Summary == nil || v.Summary.TLDR != "short" || v.Job == nil || v.Job.Delivery != DeliveryPending || c.ID != testChannel {
		t.Fatalf("video with channel = %+v %+v %v", v, c, err)
	}
	if n, _ := st.IncrementSummariesToday(ctx, now); n != 1 {
		t.Fatal("first increment")
	}
	if n, _ := st.IncrementSummariesToday(ctx, now); n != 2 {
		t.Fatal("second increment")
	}
	if n, _ := st.SummariesToday(ctx, now.Add(24*time.Hour)); n != 0 {
		t.Fatal("counter did not reset on a new day")
	}
	ids, err := st.DeleteChannel(ctx, testChannel)
	if err != nil || len(ids) != 3 {
		t.Fatalf("delete = %v, %v", ids, err)
	}
	if c, _ := st.Counts(ctx); c.All != 0 {
		t.Fatal("videos survived channel removal")
	}
	if pend, _ := st.PendingDeliveries(ctx, now, 10); len(pend) != 0 {
		t.Fatal("jobs survived channel removal")
	}
	if _, err := st.db.Exec("PRAGMA user_version=99"); err != nil {
		t.Fatal(err)
	}
	_ = st.Close()
	if _, err := OpenStore(path); err == nil {
		t.Fatal("a newer schema version was accepted")
	}
}

func TestStorePragmasSurviveReplacedConnections(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	st.db.SetConnMaxLifetime(time.Nanosecond)
	for i := 0; i < 3; i++ {
		time.Sleep(2 * time.Millisecond)
		var fk, busy int
		if err := st.db.QueryRow("PRAGMA foreign_keys").Scan(&fk); err != nil || fk != 1 {
			t.Fatalf("foreign_keys = %d, %v", fk, err)
		}
		if err := st.db.QueryRow("PRAGMA busy_timeout").Scan(&busy); err != nil || busy != 5000 {
			t.Fatalf("busy_timeout = %d, %v", busy, err)
		}
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "orphan", PublishedAt: time.Now(), DetectedAt: time.Now()}); err == nil {
		t.Fatal("video for an unknown channel was accepted")
	}
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: time.Now()}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "v", PublishedAt: time.Now(), DetectedAt: time.Now()}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(1), State: JobQueued}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.db.Exec("DELETE FROM channels WHERE id = ?", testChannel); err != nil {
		t.Fatal(err)
	}
	var v, j int
	_ = st.db.QueryRow("SELECT COUNT(*) FROM videos").Scan(&v)
	_ = st.db.QueryRow("SELECT COUNT(*) FROM jobs").Scan(&j)
	if v != 0 || j != 0 {
		t.Fatalf("cascade left %d videos, %d jobs", v, j)
	}
}

func TestStoreKnownVideoIDsNilOnError(t *testing.T) {
	st := openTestStore(t)
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if m, err := st.KnownVideoIDs(ctx, testChannel); err == nil || m != nil {
		t.Fatalf("map = %v, err = %v", m, err)
	}
}

// TestStoreMigratesV1Fixture opens a database that only knows schema version 1, migrates it and reads
// the columns version 2 added. Without the migration list the first query on a new column would fail
// while the database already claims to be current.
func TestStoreMigratesV1Fixture(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	path := filepath.Join(dir, "tubewatch.db")
	db, err := dbutil.Open(path, dbutil.WithMaxOpenConns(1))
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	unix := now.Unix()
	if _, err := db.Exec(schemaV1); err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []struct {
		query string
		args  []any
	}{
		{`INSERT INTO channels(id,title,mode,status,created_at) VALUES(?,?,?,?,?)`, []any{testChannel, "Old", "summarize", "ok", unix}},
		{`INSERT INTO videos(id,channel_id,title,published_at,detected_at) VALUES(?,?,?,?,?)`, []any{vid(1), testChannel, "Old video", unix, unix}},
		{`INSERT INTO jobs(video_id,state,attempts,manual,delivery,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`, []any{vid(1), "done", 2, 0, "pending", unix, unix}},
		{`PRAGMA user_version=1`, nil},
	} {
		if _, err := db.Exec(stmt.query, stmt.args...); err != nil {
			t.Fatalf("%s: %v", stmt.query, err)
		}
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}

	st, err := OpenStore(path)
	if err != nil {
		t.Fatalf("migrating a version 1 database: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	var version int
	if err := st.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != schemaVersion {
		t.Fatalf("user_version after the migration = %d, %v", version, err)
	}
	ch, err := st.Channel(ctx, testChannel)
	if err != nil || ch.Title != "Old" || ch.reseedGen != 0 {
		t.Fatalf("channel after the migration = %+v, %v", ch, err)
	}
	v, err := st.Video(ctx, vid(1))
	if err != nil || v.Title != "Old video" || v.Job == nil || v.Job.Attempts != 2 || v.Job.Delivery != DeliveryPending {
		t.Fatalf("video after the migration = %+v, %v", v, err)
	}
	// The columns version 2 added are usable on the migrated rows.
	if applied, err := st.SaveChannelPoll(ctx, ch); err != nil || !applied {
		t.Fatalf("poll write on a migrated channel: applied=%v, %v", applied, err)
	}
	if ok, err := st.SaveDelivery(ctx, vid(1), DeliverySent, "", time.Time{}, now); err != nil || !ok {
		t.Fatalf("delivery write on a migrated job: ok=%v, %v", ok, err)
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	backup := false
	for _, e := range entries {
		if strings.Contains(e.Name(), ".pre-v2-") {
			backup = true
		}
	}
	if !backup {
		t.Fatal("no backup was written before the migration")
	}
}

// TestStoreCountsAttemptWithTheJob pins the atomic first attempt: counter and job row move together.
func TestStoreCountsAttemptWithTheJob(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeSummarize, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(1), State: JobQueued, NextRunAt: now}); err != nil {
		t.Fatal(err)
	}
	n, err := st.CountSummaryAttempt(ctx, Job{VideoID: vid(1), State: JobSummarizing, Attempts: 1, UpdatedAt: now}, now)
	if err != nil || n != 1 {
		t.Fatalf("counted attempt = %d, %v", n, err)
	}
	stored, err := st.Job(ctx, vid(1))
	if err != nil || stored.State != JobSummarizing || stored.Attempts != 1 {
		t.Fatalf("job after the counted attempt = %+v, %v", stored, err)
	}
	if today, _ := st.SummariesToday(ctx, now); today != 1 {
		t.Fatalf("counter = %d", today)
	}
	if _, err := st.CountSummaryAttempt(ctx, Job{VideoID: vid(2), State: JobSummarizing, Attempts: 1}, now); !errors.Is(err, ErrNotFound) {
		t.Fatalf("counting an unknown job = %v", err)
	}
	if today, _ := st.SummariesToday(ctx, now); today != 1 {
		t.Fatalf("a rolled back attempt still counted: %d", today)
	}
}

// TestStoreDeliveryRetrySurvivesRestart pins the persisted two-minute spacing of the single retry.
func TestStoreDeliveryRetrySurvivesRestart(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "tubewatch.db")
	st, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeSummarize, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(1), State: JobDone, Delivery: DeliveryPending, CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	if ok, err := st.SaveDelivery(ctx, vid(1), DeliveryPending, "telegram down", now.Add(workerDeliveryRetry), now); err != nil || !ok {
		t.Fatalf("parking the retry: ok=%v, %v", ok, err)
	}
	if err := st.Close(); err != nil {
		t.Fatal(err)
	}

	reopened, err := OpenStore(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = reopened.Close() })
	if pend, _ := reopened.PendingDeliveries(ctx, now.Add(time.Minute), 10); len(pend) != 0 {
		t.Fatalf("the retry was due before its two minutes: %+v", pend)
	}
	if pend, _ := reopened.PendingDeliveries(ctx, now.Add(workerDeliveryRetry), 10); len(pend) != 1 || pend[0].DeliveryError != "telegram down" {
		t.Fatalf("the parked retry after the restart = %+v", pend)
	}
}

func TestStorePruneKeepsLiveWork(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	old := now.Add(-200 * 24 * time.Hour)
	jobs := map[int]*Job{1: {State: JobQueued}, 2: {State: JobDone, Delivery: DeliveryPending}, 3: {State: JobDone}, 4: {State: JobSummarizing}, 5: nil}
	for n, j := range jobs {
		if _, err := st.InsertVideo(ctx, Video{ID: vid(n), ChannelID: testChannel, Title: "v", PublishedAt: old, DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
		if j != nil {
			j.VideoID = vid(n)
			if _, err := st.InsertJob(ctx, *j); err != nil {
				t.Fatal(err)
			}
		}
	}
	ids, err := st.PruneVideos(ctx, testChannel, 50, now.Add(-RetentionAge))
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]bool{}
	for _, id := range ids {
		got[id] = true
	}
	if len(ids) != 2 || !got[vid(3)] || !got[vid(5)] {
		t.Fatalf("pruned %v", ids)
	}
	for _, n := range []int{1, 2, 4} {
		if _, err := st.Video(ctx, vid(n)); err != nil {
			t.Fatalf("video %d with live work was pruned: %v", n, err)
		}
	}
}

// TestStoreMigrationIsAtomic pins one schema step and its user_version in a single transaction: a step that
// fails half way leaves the database exactly as it was, so the next start can still migrate it.
func TestStoreMigrationIsAtomic(t *testing.T) {
	path := filepath.Join(t.TempDir(), "tubewatch.db")
	db, err := dbutil.Open(path, dbutil.WithMaxOpenConns(1))
	if err != nil {
		t.Fatal(err)
	}
	if err := applyMigration(db, migrations[0]); err != nil {
		t.Fatalf("version 1: %v", err)
	}
	broken := migration{version: 2, stmts: []string{
		`ALTER TABLE jobs ADD COLUMN delivery_next_at INTEGER NOT NULL DEFAULT 0`,
		`ALTER TABLE jobs ADD COLUMN delivery_next_at INTEGER NOT NULL DEFAULT 0`, // the second one fails
	}}
	if err := applyMigration(db, broken); err == nil {
		t.Fatal("the duplicate column must fail")
	}
	var version, columns int
	if err := db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != 1 {
		t.Fatalf("user_version after the failed step = %d, %v", version, err)
	}
	if err := db.QueryRow("SELECT COUNT(*) FROM pragma_table_info('jobs') WHERE name = 'delivery_next_at'").Scan(&columns); err != nil || columns != 0 {
		t.Fatalf("the first statement of the failed step survived: %d columns, %v", columns, err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	st, err := OpenStore(path)
	if err != nil {
		t.Fatalf("a later start must migrate the untouched database: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if err := st.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != schemaVersion {
		t.Fatalf("user_version after the later start = %d, %v", version, err)
	}
}

// TestStoreManualSummaryCountsOnce pins the daily counter against a parallel request: only a waiting
// automatic job is pulled forward, a row that already is a manual request or one that is due anyway is left
// alone and costs nothing.
func TestStoreManualSummaryCountsOnce(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeSummarize, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{vid(1), vid(2)} {
		if _, err := st.InsertVideo(ctx, Video{ID: id, ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(1), State: JobQueued, NextRunAt: now.Add(time.Hour), CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(2), State: JobQueued, NextRunAt: now, CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	manual := Job{State: JobQueued, Manual: true, NextRunAt: now, CreatedAt: now, UpdatedAt: now}
	first := manual
	first.VideoID = vid(1)
	stored, queued, err := st.QueueManualSummary(ctx, first, now, ManualSummaryDailyLimit, true)
	if err != nil || !queued || !stored.Manual {
		t.Fatalf("first request: queued=%v stored=%+v err=%v", queued, stored, err)
	}
	again, queued, err := st.QueueManualSummary(ctx, first, now, ManualSummaryDailyLimit, true)
	if err != nil || queued || !again.Manual || again.NextRunAt.Unix() != now.Unix() {
		t.Fatalf("second request on the same video: queued=%v stored=%+v err=%v", queued, again, err)
	}
	due := manual
	due.VideoID = vid(2)
	stored, queued, err = st.QueueManualSummary(ctx, due, now, ManualSummaryDailyLimit, true)
	if err != nil || queued || stored.Manual {
		t.Fatalf("a due automatic row was overwritten: queued=%v stored=%+v err=%v", queued, stored, err)
	}
	if n, _ := st.ManualSummariesToday(ctx, now); n != 1 {
		t.Fatalf("manual counter = %d, want 1", n)
	}
}
