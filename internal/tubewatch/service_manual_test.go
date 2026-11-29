package tubewatch

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"
)

func newManualTestService(t *testing.T, clock *testClock) *Service {
	t.Helper()
	dir := t.TempDir()
	svc, err := New(Options{Path: filepath.Join(dir, "tubewatch.db"), ThumbDir: filepath.Join(dir, "thumbs"), Fetcher: newFakeFetcher(), Now: clock.now,
		Policy:          func() Policy { return Policy{Enabled: true} },
		DefaultLanguage: func() string { return "en" }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	return svc
}

func TestTubeWatchManualSummaryDailyLimit(t *testing.T) {
	ctx := context.Background()
	clock := &testClock{t: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	svc := newManualTestService(t, clock)
	st, now := svc.Store(), clock.now()
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= ManualSummaryDailyLimit+2; i++ {
		if _, err := st.InsertVideo(ctx, Video{ID: vid(i), ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
	}
	for i := 1; i <= ManualSummaryDailyLimit; i++ {
		if _, err := svc.RequestSummary(ctx, vid(i)); err != nil {
			t.Fatalf("request %d: %v", i, err)
		}
	}
	// an active job is returned without counting or limiting
	if j, err := svc.RequestSummary(ctx, vid(1)); err != nil || j.State != JobQueued {
		t.Fatalf("active job at the cap: %+v, %v", j, err)
	}
	_, err := svc.RequestSummary(ctx, vid(ManualSummaryDailyLimit+1))
	if !errors.Is(err, ErrManualLimit) || !errors.Is(err, ErrRateLimited) {
		t.Fatalf("51st request: %v", err)
	}
	if j, _ := st.Job(ctx, vid(ManualSummaryDailyLimit+1)); j.VideoID != "" {
		t.Fatalf("limited request queued a job: %+v", j)
	}
	clock.t = clock.t.Add(24 * time.Hour)
	if _, err := svc.RequestSummary(ctx, vid(ManualSummaryDailyLimit+1)); err != nil {
		t.Fatalf("next day: %v", err)
	}
	if n, _ := st.ManualSummariesToday(ctx, clock.now()); n != 1 {
		t.Fatalf("counter after reset = %d", n)
	}
}

func TestTubeWatchServiceClosedReturnsDisabled(t *testing.T) {
	ctx := context.Background()
	clock := &testClock{t: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	svc := newManualTestService(t, clock)
	if err := svc.Close(); err != nil {
		t.Fatal(err)
	}
	if err := svc.checkEnabled(); !errors.Is(err, ErrDisabled) {
		t.Fatalf("checkEnabled: %v", err)
	}
	if err := svc.checkWrite(); !errors.Is(err, ErrDisabled) {
		t.Fatalf("checkWrite: %v", err)
	}
	if _, err := svc.RequestSummary(ctx, vid(1)); !errors.Is(err, ErrDisabled) {
		t.Fatalf("RequestSummary: %v", err)
	}
	if _, err := svc.State(ctx); !errors.Is(err, ErrDisabled) {
		t.Fatalf("State: %v", err)
	}
}

func TestTubeWatchResolveBusyIsRateLimited(t *testing.T) {
	clock := &testClock{t: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	svc := newManualTestService(t, clock)
	for i := 0; i < cap(svc.resolveSem); i++ {
		svc.resolveSem <- struct{}{}
	}
	_, err := svc.resolve(context.Background(), "x")
	if !errors.Is(err, ErrResolveBusy) || !errors.Is(err, ErrRateLimited) {
		t.Fatalf("busy gate: %v", err)
	}
}
