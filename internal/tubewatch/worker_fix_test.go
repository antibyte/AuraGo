package tubewatch

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"
)

func TestTubeWatchWorkerDailyCapCountsStartedJobs(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	st.addVideo("BBBBBBBBBBB", Job{State: JobQueued, NextRunAt: workerTestBase})
	now := workerTestBase
	aCalls := 0
	src := &chainFakeSource{name: "captions", avail: true}
	w := newWorkerForTest(st, Settings{DailyCap: 1}, &now, src,
		func(_ context.Context, r SummaryRequest) (Summary, error) {
			aCalls++
			return Summary{}, errors.New("provider down")
		}, nil)
	w.tick(context.Background())
	a, b := st.jobs["AAAAAAAAAAA"], st.jobs["BBBBBBBBBBB"]
	if a.State != JobQueued || a.Attempts != 1 || st.today != 1 {
		t.Fatalf("A after first failure: %+v today=%d", a, st.today)
	}
	if b.State != JobSkipped || b.Reason != "daily_limit" || src.calls != 1 {
		t.Fatalf("B must be skipped before any transcript fetch: %+v fetches=%d", b, src.calls)
	}
	now = now.Add(2 * time.Minute)
	w.tick(context.Background())
	if a := st.jobs["AAAAAAAAAAA"]; aCalls != 2 || a.Attempts != 2 || st.today != 1 {
		t.Fatalf("A retry must run once more without counting: %+v calls=%d today=%d", a, aCalls, st.today)
	}
}

func TestTubeWatchWorkerFailedSummaryStillCounts(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	now := workerTestBase
	w := newWorkerForTest(st, Settings{DailyCap: 5}, &now, &chainFakeSource{name: "captions", avail: true},
		func(context.Context, SummaryRequest) (Summary, error) { return Summary{}, errors.New("provider down") }, nil)
	for _, step := range []time.Duration{0, time.Minute, 5 * time.Minute} {
		now = now.Add(step)
		w.tick(context.Background())
	}
	if a := st.jobs["AAAAAAAAAAA"]; a.State != JobFailed || a.Attempts != 3 || st.today != 1 {
		t.Fatalf("failed job: %+v today=%d (counted once)", a, st.today)
	}
}

func TestTubeWatchWorkerManualIgnoresExhaustedCap(t *testing.T) {
	st := newWorkerFakeStore()
	st.today = 7
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, Manual: true, NextRunAt: workerTestBase})
	now := workerTestBase
	w := newWorkerForTest(st, Settings{DailyCap: 1}, &now, &chainFakeSource{name: "captions", avail: true},
		func(context.Context, SummaryRequest) (Summary, error) {
			return Summary{TLDR: "ok", Points: []SummaryPoint{{Text: "p"}}}, nil
		}, nil)
	w.tick(context.Background())
	if a := st.jobs["AAAAAAAAAAA"]; a.State != JobDone || st.today != 7 {
		t.Fatalf("manual job: %+v today=%d", a, st.today)
	}
}

func TestTubeWatchWorkerTrimError(t *testing.T) {
	if got := workerTrimError(errors.New(" short ")); got != "short" {
		t.Fatalf("short = %q", got)
	}
	long := strings.Repeat(string(rune(0xe4)), 400)
	got := []rune(workerTrimError(errors.New(long)))
	if len(got) != 301 || got[300] != rune(0x2026) {
		t.Fatalf("long error: %d runes", len(got))
	}
	if workerTrimError(nil) != "" {
		t.Fatal("nil error")
	}
}

func TestTubeWatchWorkerRequeuesStaleRows(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobSummarizing, UpdatedAt: workerTestBase.Add(-2 * time.Hour)})
	st.addVideo("BBBBBBBBBBB", Job{State: JobTranscript, UpdatedAt: workerTestBase.Add(-time.Minute)})
	now := workerTestBase
	var seen []string
	w := newWorkerForTest(st, Settings{DailyCap: 5}, &now, &chainFakeSource{name: "captions", avail: true},
		func(_ context.Context, r SummaryRequest) (Summary, error) {
			seen = append(seen, r.Video.ID)
			return Summary{TLDR: "ok", Points: []SummaryPoint{{Text: "p"}}}, nil
		}, nil)
	w.tick(context.Background())
	if len(seen) != 1 || seen[0] != "AAAAAAAAAAA" || st.jobs["AAAAAAAAAAA"].State != JobDone {
		t.Fatalf("stale row not requeued and processed: seen=%v %+v", seen, st.jobs["AAAAAAAAAAA"])
	}
	if b := st.jobs["BBBBBBBBBBB"]; b.State != JobTranscript {
		t.Fatalf("fresh row touched: %+v", b)
	}
}

func TestTubeWatchStoreRequeueStale(t *testing.T) {
	s := openTestStore(t)
	ctx := context.Background()
	old, now := workerTestBase.Add(-2*time.Hour), workerTestBase
	if err := s.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	for id, j := range map[string]Job{
		"AAAAAAAAAAA": {State: JobSummarizing, UpdatedAt: old},
		"BBBBBBBBBBB": {State: JobTranscript, UpdatedAt: now.Add(-time.Minute)},
		"CCCCCCCCCCC": {State: JobDone, UpdatedAt: old},
	} {
		j.VideoID = id
		if _, err := s.InsertVideo(ctx, Video{ID: id, ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
		if err := s.PutJob(ctx, j); err != nil {
			t.Fatal(err)
		}
	}
	n, err := s.RequeueStale(ctx, now.Add(-time.Hour), now)
	if err != nil || n != 1 {
		t.Fatalf("requeued %d, %v", n, err)
	}
	due, _ := s.DueJobs(ctx, now, 10)
	if len(due) != 1 || due[0].VideoID != "AAAAAAAAAAA" {
		t.Fatalf("due = %+v", due)
	}
}

func TestTubeWatchWorkerEmptyDeliveryErrorStillRetriesOnce(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobDone, Source: "notify", Delivery: DeliveryPending})
	now := workerTestBase
	calls := 0
	w := newWorkerForTest(st, Settings{DeliveryChannel: "telegram"}, &now, nil, nil, func(context.Context, Delivery) error {
		calls++
		return errors.New("")
	})
	w.tick(context.Background())
	if j := st.jobs["AAAAAAAAAAA"]; j.Delivery != DeliveryPending || j.DeliveryError == "" {
		t.Fatalf("after first failure: %+v", j)
	}
	now = now.Add(3 * time.Minute)
	w.tick(context.Background())
	if j := st.jobs["AAAAAAAAAAA"]; j.Delivery != DeliveryFailed || calls != 2 {
		t.Fatalf("after second failure: %+v calls=%d", j, calls)
	}
}

func TestTubeWatchWorkerMissingVideoIsFinal(t *testing.T) {
	st := newWorkerFakeStore()
	st.jobs["AAAAAAAAAAA"] = Job{VideoID: "AAAAAAAAAAA", State: JobQueued, NextRunAt: workerTestBase}
	st.jobs["BBBBBBBBBBB"] = Job{VideoID: "BBBBBBBBBBB", State: JobDone, Source: "notify", Delivery: DeliveryPending}
	now := workerTestBase
	w := newWorkerForTest(st, Settings{DeliveryChannel: "telegram"}, &now, nil,
		func(context.Context, SummaryRequest) (Summary, error) { return Summary{}, nil },
		func(context.Context, Delivery) error { return nil })
	w.tick(context.Background())
	if a := st.jobs["AAAAAAAAAAA"]; a.State != JobFailed || a.Reason != "transcript_failed" {
		t.Fatalf("due job of a missing video: %+v", a)
	}
	if b := st.jobs["BBBBBBBBBBB"]; b.Delivery != DeliveryFailed || b.DeliveryError == "" {
		t.Fatalf("pending delivery of a missing video: %+v", b)
	}
}

// chainBlockingSource answers only when its context ends, like a source that hangs until the round's deadline.
type chainBlockingSource struct {
	name  string
	calls int
}

func (f *chainBlockingSource) Name() string                   { return f.name }
func (f *chainBlockingSource) Available(context.Context) bool { return true }
func (f *chainBlockingSource) Fetch(ctx context.Context, _ Video, _ Settings) (Transcript, error) {
	f.calls++
	<-ctx.Done()
	return Transcript{}, ctx.Err()
}

// TestTubeWatchWorkerTranscriptTimeoutRetries pins the round deadline as a temporary failure: the job comes
// back after the minimum gap and ends as failed only after workerTranscriptTries rounds, instead of ending
// with a verdict about the transcript that no source ever gave.
func TestTubeWatchWorkerTranscriptTimeoutRetries(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	now := workerTestBase
	old := workerTranscriptTimeout
	workerTranscriptTimeout = 10 * time.Millisecond
	defer func() { workerTranscriptTimeout = old }()
	src := &chainBlockingSource{name: "stt"}
	w := newWorkerForTest(st, Settings{DailyCap: 20, STTFallback: true}, &now, src,
		func(context.Context, SummaryRequest) (Summary, error) {
			t.Error("a round that ran out of time must not summarize")
			return Summary{}, nil
		}, nil)
	for round := 1; round <= workerTranscriptTries; round++ {
		w.tick(context.Background())
		j := st.jobs["AAAAAAAAAAA"]
		if round < workerTranscriptTries {
			if j.State != JobQueued || j.CaptionTries != round || !j.NextRunAt.Equal(now.Add(chainMinRetryGap)) {
				t.Fatalf("round %d: %+v", round, j)
			}
			now = now.Add(chainMinRetryGap)
			continue
		}
		if j.State != JobFailed || j.Reason != "transcript_failed" || j.CaptionTries != workerTranscriptTries {
			t.Fatalf("round %d: %+v", round, j)
		}
	}
	if src.calls != workerTranscriptTries {
		t.Fatalf("source fetched %d times, want %d", src.calls, workerTranscriptTries)
	}
}
