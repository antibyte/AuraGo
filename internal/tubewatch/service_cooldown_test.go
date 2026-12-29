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

	// running job: returned unchanged, no reset, no wake
	active := add(1, Job{State: JobSummarizing, Attempts: 2, NextRunAt: now.Add(time.Hour), UpdatedAt: now.Add(-time.Hour)})
	for _, state := range []JobState{JobTranscript, JobSummarizing} {
		if err := st.UpdateJob(ctx, Job{VideoID: active, State: state, Attempts: 2, NextRunAt: now.Add(time.Hour), UpdatedAt: now.Add(-time.Hour)}); err != nil {
			t.Fatal(err)
		}
		drain()
		got, err := svc.RequestSummary(ctx, active)
		if err != nil || got.State != state || got.Attempts != 2 || got.Manual || !got.UpdatedAt.Equal(now.Add(-time.Hour)) || len(svc.workerWake) != 0 {
			t.Fatalf("running %s: %+v, %v", state, got, err)
		}
	}

	// queued job that is already due: returned unchanged, nothing counted
	if err := st.UpdateJob(ctx, Job{VideoID: active, State: JobQueued, Attempts: 2, NextRunAt: now, UpdatedAt: now.Add(-time.Hour)}); err != nil {
		t.Fatal(err)
	}
	drain()
	got, err := svc.RequestSummary(ctx, active)
	if err != nil || got.State != JobQueued || got.Attempts != 2 || got.Manual || len(svc.workerWake) != 0 {
		t.Fatalf("due queued job: %+v, %v", got, err)
	}

	// waiting queued job: pulled forward to now, keeps its progress, counts and wakes the worker
	if err := st.UpdateJob(ctx, Job{VideoID: active, State: JobQueued, Attempts: 1, CaptionTries: 2, NextRunAt: now.Add(2 * time.Hour), UpdatedAt: now.Add(-time.Hour)}); err != nil {
		t.Fatal(err)
	}
	drain()
	before, _ := st.ManualSummariesToday(ctx, now)
	got, err = svc.RequestSummary(ctx, active)
	if err != nil || got.State != JobQueued || !got.Manual || got.Attempts != 1 || got.CaptionTries != 2 || !got.NextRunAt.Equal(now) || len(svc.workerWake) != 1 {
		t.Fatalf("waiting queued job: %+v, %v", got, err)
	}
	if after, _ := st.ManualSummariesToday(ctx, now); after != before+1 {
		t.Fatalf("pulled forward job counted %d -> %d", before, after)
	}
	drain()

	// the same request again: now due, so nothing is written and nothing counted
	if _, err := svc.RequestSummary(ctx, active); err != nil {
		t.Fatal(err)
	}
	if after, _ := st.ManualSummariesToday(ctx, now); after != before+1 || len(svc.workerWake) != 0 {
		t.Fatalf("second request on the same job counted again: %d -> %d", before, after)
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

	// the cooldown counts from the job end, not from the last delivery attempt
	late := add(30, Job{State: JobDone, FinishedAt: now.Add(-9 * time.Minute), UpdatedAt: now.Add(-time.Minute)})
	if _, err := svc.RequestSummary(ctx, late); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("a delivery retry extended the cooldown: %v", err)
	}
	old := add(31, Job{State: JobDone, FinishedAt: now.Add(-11 * time.Minute), UpdatedAt: now.Add(-time.Minute)})
	drain()
	if _, err := svc.RequestSummary(ctx, old); err != nil {
		t.Fatalf("old job with a recent delivery attempt: %v", err)
	}
	drain()

	// old terminal job: reset as manual job and wake the worker
	id := add(20, Job{State: JobFailed, Attempts: 3, UpdatedAt: now.Add(-11 * time.Minute)})
	drain()
	got, err = svc.RequestSummary(ctx, id)
	if err != nil || got.State != JobQueued || !got.Manual || got.Attempts != 0 || len(svc.workerWake) != 1 {
		t.Fatalf("old terminal: %+v, %v wake=%d", got, err, len(svc.workerWake))
	}
}

func TestTubeWatchRequestSummaryNotifyRowSkipsCooldown(t *testing.T) {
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
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeNotify, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 2; i++ {
		if _, err := st.InsertVideo(ctx, Video{ID: vid(i), ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
	}

	// delivery-only notify row written just now: summarize-now must reset it at once
	if err := st.PutJob(ctx, Job{VideoID: vid(1), State: JobDone, Source: SourceNotify, Delivery: DeliveryPending, CreatedAt: now, UpdatedAt: now}); err != nil {
		t.Fatal(err)
	}
	got, err := svc.RequestSummary(ctx, vid(1))
	if err != nil || got.State != JobQueued || !got.Manual {
		t.Fatalf("notify row: %+v, %v", got, err)
	}

	// a real summary finished a minute ago keeps the cooldown
	if err := st.PutJob(ctx, Job{VideoID: vid(2), State: JobDone, Manual: true, CreatedAt: now, UpdatedAt: now.Add(-time.Minute)}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.RequestSummary(ctx, vid(2)); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("recent manual summary: %v", err)
	}
}

func TestTubeWatchStoreUsesServiceClock(t *testing.T) {
	ctx := context.Background()
	fake := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: fake}
	dir := t.TempDir()
	svc, err := New(Options{Path: filepath.Join(dir, "tubewatch.db"), ThumbDir: filepath.Join(dir, "thumbs"), Fetcher: newFakeFetcher(), Now: clock.now})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	st := svc.Store()
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: fake}, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "v", PublishedAt: fake, DetectedAt: fake}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(1), State: JobQueued}); err != nil {
		t.Fatal(err)
	}
	j, err := st.Job(ctx, vid(1))
	if err != nil || !j.CreatedAt.Equal(fake) || !j.UpdatedAt.Equal(fake) {
		t.Fatalf("job timestamps %v / %v, want %v (err %v)", j.CreatedAt, j.UpdatedAt, fake, err)
	}
}
