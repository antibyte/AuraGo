package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"sort"
	"sync"
	"testing"
	"time"
)

var workerTestBase = time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)

const workerTestChannel = "UCabcdefghijklmnopqrstuv"

type workerFakeStore struct {
	mu       sync.Mutex
	jobs     map[string]Job
	videos   map[string]Video
	channels map[string]Channel
	today    int
	countErr error
}

func newWorkerFakeStore() *workerFakeStore {
	return &workerFakeStore{jobs: map[string]Job{}, videos: map[string]Video{},
		channels: map[string]Channel{workerTestChannel: {ID: workerTestChannel, Title: "Chan", Mode: ModeSummarize}}}
}

func (f *workerFakeStore) addVideo(id string, j Job) {
	f.videos[id] = Video{ID: id, ChannelID: workerTestChannel, Title: "Video " + id, DetectedAt: workerTestBase, PublishedAt: workerTestBase}
	j.VideoID = id
	f.jobs[id] = j
}

func (f *workerFakeStore) sortedIDs() []string {
	ids := make([]string, 0, len(f.jobs))
	for id := range f.jobs {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids
}

func (f *workerFakeStore) DueJobs(_ context.Context, now time.Time, limit int) ([]Job, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []Job
	for _, id := range f.sortedIDs() {
		j := f.jobs[id]
		if j.State == JobQueued && !j.NextRunAt.After(now) && len(out) < limit {
			out = append(out, j)
		}
	}
	return out, nil
}

func (f *workerFakeStore) UpdateJob(_ context.Context, j Job) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.jobs[j.VideoID] = j
	return nil
}

func (f *workerFakeStore) PendingDeliveries(_ context.Context, now time.Time, limit int) ([]Job, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []Job
	for _, id := range f.sortedIDs() {
		if j := f.jobs[id]; j.Delivery == DeliveryPending && !j.DeliveryNextAt.After(now) && len(out) < limit {
			out = append(out, j)
		}
	}
	return out, nil
}

func (f *workerFakeStore) SaveDelivery(_ context.Context, videoID string, delivery DeliveryState, deliveryError string, nextAt, now time.Time) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	j, ok := f.jobs[videoID]
	if !ok || j.State != JobDone || j.Delivery != DeliveryPending {
		return false, nil
	}
	j.Delivery, j.DeliveryError, j.DeliveryNextAt, j.UpdatedAt = delivery, deliveryError, nextAt, now
	f.jobs[videoID] = j
	return true, nil
}

func (f *workerFakeStore) SetSummary(_ context.Context, id string, s Summary) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	v := f.videos[id]
	v.Summary = &s
	f.videos[id] = v
	return nil
}

func (f *workerFakeStore) CountSummaryAttempt(_ context.Context, j Job, _ time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.countErr != nil {
		return 0, f.countErr
	}
	f.today++
	f.jobs[j.VideoID] = j
	return f.today, nil
}

func (f *workerFakeStore) SummariesToday(context.Context, time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.today, nil
}

func (f *workerFakeStore) VideoWithChannel(_ context.Context, id string) (Video, Channel, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	v, ok := f.videos[id]
	if !ok {
		return Video{}, Channel{}, ErrNotFound
	}
	return v, f.channels[v.ChannelID], nil
}

func newWorkerForTest(st *workerFakeStore, set Settings, now *time.Time, src TranscriptSource, sum SummarizeFunc, del DeliverFunc) *worker {
	var sources []TranscriptSource
	if src != nil {
		sources = []TranscriptSource{src}
	}
	return newPipelineWorker(workerDeps{
		store: st, settings: func(context.Context) (Settings, error) { return set, nil },
		sources: sources, summarize: sum, deliver: del, now: func() time.Time { return *now },
		logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
}

func TestTubeWatchWorkerDailyCapAndManual(t *testing.T) {
	st := newWorkerFakeStore()
	st.today = 1
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	st.addVideo("BBBBBBBBBBB", Job{State: JobQueued, Manual: true, NextRunAt: workerTestBase})
	now := workerTestBase.Add(time.Minute)
	var delivered []Delivery
	set := Settings{DailyCap: 1, SummaryLanguage: "en", SummaryLength: "short", Model: "main", DeliveryChannel: "telegram"}
	w := newWorkerForTest(st, set, &now, &chainFakeSource{name: "captions", avail: true},
		func(context.Context, SummaryRequest) (Summary, error) {
			return Summary{TLDR: "ok", Points: []SummaryPoint{{Text: "p"}}}, nil
		},
		func(_ context.Context, d Delivery) error { delivered = append(delivered, d); return nil })
	w.tick(context.Background())
	a, b := st.jobs["AAAAAAAAAAA"], st.jobs["BBBBBBBBBBB"]
	if a.State != JobSkipped || a.Reason != "daily_limit" {
		t.Fatalf("automatic job over the cap: %+v", a)
	}
	if b.State != JobDone || b.Source != "captions" || b.Delivery != DeliverySent {
		t.Fatalf("manual job: %+v", b)
	}
	if st.videos["BBBBBBBBBBB"].Summary == nil || st.today != 1 {
		t.Fatalf("summary stored=%v today=%d (manual must not count)", st.videos["BBBBBBBBBBB"].Summary != nil, st.today)
	}
	if len(delivered) != 1 || delivered[0].Kind != "summary" || delivered[0].VideoURL != "https://www.youtube.com/watch?v=BBBBBBBBBBB" || delivered[0].Summary == nil {
		t.Fatalf("delivery = %+v", delivered)
	}
}

func TestTubeWatchWorkerThreeAttemptsThenFailed(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	st.addVideo("BBBBBBBBBBB", Job{State: JobQueued, NextRunAt: workerTestBase})
	now := workerTestBase
	src := &chainFakeSource{name: "captions", avail: true}
	w := newWorkerForTest(st, Settings{DailyCap: 20}, &now, src, func(_ context.Context, r SummaryRequest) (Summary, error) {
		if r.Video.ID == "BBBBBBBBBBB" {
			return Summary{}, fmt.Errorf("%w: bad json", errInvalidSummary)
		}
		return Summary{}, errors.New("provider down")
	}, nil)
	for _, step := range []time.Duration{0, time.Minute, 5 * time.Minute} {
		now = now.Add(step)
		w.tick(context.Background())
	}
	if a := st.jobs["AAAAAAAAAAA"]; a.State != JobFailed || a.Reason != "llm_failed" || a.Attempts != 3 {
		t.Fatalf("llm failure: %+v", a)
	}
	if b := st.jobs["BBBBBBBBBBB"]; b.State != JobFailed || b.Reason != "invalid_summary" || b.Attempts != 3 {
		t.Fatalf("invalid summary: %+v", b)
	}
	if src.calls != 2 {
		t.Fatalf("transcript fetched %d times, want once per video", src.calls)
	}
}

func TestTubeWatchWorkerDeliveryRetryOnce(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobDone, Source: "notify", Delivery: DeliveryPending})
	st.addVideo("BBBBBBBBBBB", Job{State: JobDone, Source: "captions", Delivery: DeliveryPending})
	v := st.videos["BBBBBBBBBBB"]
	v.Summary = &Summary{TLDR: "ok", Points: []SummaryPoint{{Text: "p"}}}
	st.videos["BBBBBBBBBBB"] = v
	calls, seen := map[string]int{}, map[string]Delivery{}
	now := workerTestBase
	w := newWorkerForTest(st, Settings{DeliveryChannel: "telegram"}, &now, nil, nil, func(_ context.Context, d Delivery) error {
		calls[d.Video.ID]++
		seen[d.Video.ID] = d
		if d.Video.ID == "AAAAAAAAAAA" || calls[d.Video.ID] == 1 {
			return errors.New("telegram down")
		}
		return nil
	})
	w.tick(context.Background())
	for id, j := range st.jobs {
		if j.Delivery != DeliveryPending || j.DeliveryError == "" {
			t.Fatalf("%s after first failure: %+v", id, j)
		}
	}
	now = now.Add(time.Minute)
	w.tick(context.Background())
	if calls["AAAAAAAAAAA"] != 1 || calls["BBBBBBBBBBB"] != 1 {
		t.Fatalf("retried before the delay: %v", calls)
	}
	now = now.Add(2 * time.Minute)
	w.tick(context.Background())
	if a := st.jobs["AAAAAAAAAAA"]; a.Delivery != DeliveryFailed || a.DeliveryError == "" || a.State != JobDone {
		t.Fatalf("notify delivery after retry: %+v", a)
	}
	if b := st.jobs["BBBBBBBBBBB"]; b.Delivery != DeliverySent || b.DeliveryError != "" || st.videos["BBBBBBBBBBB"].Summary == nil {
		t.Fatalf("summary delivery after retry: %+v", b)
	}
	if seen["AAAAAAAAAAA"].Kind != "notify" || seen["AAAAAAAAAAA"].Summary != nil || seen["BBBBBBBBBBB"].Kind != "summary" {
		t.Fatalf("delivery kinds: %+v", seen)
	}
}

// TestTubeWatchWorkerDeliveryKeepsManualRequest covers a summary requested while the delivery runs:
// the delivery write touches its own columns only and never the manual job that replaced the row.
func TestTubeWatchWorkerDeliveryKeepsManualRequest(t *testing.T) {
	st := newWorkerFakeStore()
	st.addVideo("AAAAAAAAAAA", Job{State: JobDone, Source: SourceNotify, Delivery: DeliveryPending})
	now := workerTestBase
	w := newWorkerForTest(st, Settings{DeliveryChannel: "telegram"}, &now, nil, nil, func(_ context.Context, d Delivery) error {
		st.mu.Lock()
		st.jobs[d.Video.ID] = Job{VideoID: d.Video.ID, State: JobQueued, Manual: true, NextRunAt: now.Add(time.Hour)}
		st.mu.Unlock()
		return nil
	})
	w.tick(context.Background())
	j := st.jobs["AAAAAAAAAAA"]
	if j.State != JobQueued || !j.Manual || j.Delivery != DeliveryNone {
		t.Fatalf("the delivery overwrote the manual request: %+v", j)
	}
}

// TestTubeWatchWorkerUncountedAttemptStaysQueued covers a failed counter write: the attempt must not
// run, and the next tick must count it exactly once.
func TestTubeWatchWorkerUncountedAttemptStaysQueued(t *testing.T) {
	st := newWorkerFakeStore()
	st.countErr = errors.New("database busy")
	st.addVideo("AAAAAAAAAAA", Job{State: JobQueued, NextRunAt: workerTestBase})
	now := workerTestBase
	calls := 0
	w := newWorkerForTest(st, Settings{DailyCap: 20}, &now, &chainFakeSource{name: "captions", avail: true},
		func(context.Context, SummaryRequest) (Summary, error) {
			calls++
			return Summary{TLDR: "ok", Points: []SummaryPoint{{Text: "p"}}}, nil
		}, nil)
	w.tick(context.Background())
	if j := st.jobs["AAAAAAAAAAA"]; j.State != JobQueued || j.Attempts != 0 || st.today != 0 || calls != 0 {
		t.Fatalf("an attempt that could not be counted ran anyway: %+v today=%d calls=%d", j, st.today, calls)
	}
	st.countErr = nil
	w.tick(context.Background())
	if j := st.jobs["AAAAAAAAAAA"]; j.State != JobDone || j.Attempts != 1 || st.today != 1 || calls != 1 {
		t.Fatalf("retry after the failed count: %+v today=%d calls=%d", j, st.today, calls)
	}
}

func (f *workerFakeStore) RequeueStale(_ context.Context, olderThan, now time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for id, j := range f.jobs {
		if (j.State == JobTranscript || j.State == JobSummarizing) && j.UpdatedAt.Before(olderThan) {
			j.State, j.NextRunAt, j.UpdatedAt = JobQueued, now, now
			f.jobs[id] = j
			n++
		}
	}
	return n, nil
}
