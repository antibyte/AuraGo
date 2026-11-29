package tubewatch

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestTubeWatchWorkerDailyCapAppliesToRetries(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	st.addVideo("BBBBBBBBBBB", Job{State: JobQueued, NextRunAt: workerTestBase})
	now := workerTestBase
	aCalls := 0
	w := newWorkerForTest(st, Settings{DailyCap: 1}, &now, &chainFakeSource{name: "captions", avail: true},
		func(_ context.Context, r SummaryRequest) (Summary, error) {
			if r.Video.ID == "AAAAAAAAAAA" {
				aCalls++
				return Summary{}, errors.New("provider down")
			}
			return Summary{TLDR: "ok", Points: []SummaryPoint{{Text: "p"}}}, nil
		}, nil)
	w.tick(context.Background())
	if st.jobs["AAAAAAAAAAA"].State != JobQueued || st.jobs["BBBBBBBBBBB"].State != JobDone || st.today != 1 {
		t.Fatalf("setup: %+v today=%d", st.jobs, st.today)
	}
	now = now.Add(2 * time.Minute)
	w.tick(context.Background())
	if a := st.jobs["AAAAAAAAAAA"]; a.State != JobSkipped || a.Reason != "daily_limit" || aCalls != 1 || st.today != 1 {
		t.Fatalf("retry over the cap: %+v calls=%d today=%d", a, aCalls, st.today)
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
