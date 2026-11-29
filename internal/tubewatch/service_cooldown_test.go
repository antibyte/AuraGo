package tubewatch

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"
)

func TestTubeWatchRequestSummaryCooldown(t *testing.T) {
	ctx := context.Background()
	clock := &testClock{t: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	dir := t.TempDir()
	svc, err := New(Options{Path: filepath.Join(dir, "tubewatch.db"), ThumbDir: filepath.Join(dir, "thumbs"), Fetcher: newFakeFetcher(), Now: clock.now,
		Policy:          func() Policy { return Policy{Enabled: true} },
		DefaultLanguage: func() string { return "en" }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	st, now := svc.Store(), clock.now()
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	add := func(i int, j Job) string {
		id := vid(i)
		if _, err := st.InsertVideo(ctx, Video{ID: id, ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
		j.VideoID = id
		if err := st.PutJob(ctx, j); err != nil {
			t.Fatal(err)
		}
		return id
	}
	drain := func() {
		for len(svc.workerWake) > 0 {
			<-svc.workerWake
		}
	}

	// active job: returned unchanged, no reset, no wake
	active := add(1, Job{State: JobSummarizing, Attempts: 2, NextRunAt: now.Add(time.Hour), UpdatedAt: now.Add(-time.Hour)})
	for _, state := range []JobState{JobQueued, JobTranscript, JobSummarizing} {
		if err := st.UpdateJob(ctx, Job{VideoID: active, State: state, Attempts: 2, NextRunAt: now.Add(time.Hour), UpdatedAt: now.Add(-time.Hour)}); err != nil {
			t.Fatal(err)
		}
		drain()
		got, err := svc.RequestSummary(ctx, active)
		if err != nil || got.State != state || got.Attempts != 2 || got.Manual || !got.UpdatedAt.Equal(now.Add(-time.Hour)) || len(svc.workerWake) != 0 {
			t.Fatalf("active %s: %+v, %v", state, got, err)
		}
	}

	// recent terminal job: rate limited, untouched
	for i, state := range []JobState{JobDone, JobFailed, JobNoTranscript, JobSkipped} {
		id := add(10+i, Job{State: state, UpdatedAt: now.Add(-9 * time.Minute)})
		drain()
		if _, err := svc.RequestSummary(ctx, id); !errors.Is(err, ErrRateLimited) {
			t.Fatalf("recent %s: %v", state, err)
		}
		if j, _ := st.Job(ctx, id); j.State != state || j.Manual || len(svc.workerWake) != 0 {
			t.Fatalf("recent %s modified: %+v", state, j)
		}
	}

	// old terminal job: reset as manual job and wake the worker
	id := add(20, Job{State: JobFailed, Attempts: 3, UpdatedAt: now.Add(-11 * time.Minute)})
	drain()
	got, err := svc.RequestSummary(ctx, id)
	if err != nil || got.State != JobQueued || !got.Manual || got.Attempts != 0 || len(svc.workerWake) != 1 {
		t.Fatalf("old terminal: %+v, %v wake=%d", got, err, len(svc.workerWake))
	}
}
