package tubewatch

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"
)

type testClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *testClock) now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *testClock) set(t time.Time)     { c.mu.Lock(); c.t = t; c.mu.Unlock() }
func (c *testClock) add(d time.Duration) { c.set(c.now().Add(d)) }

func newTestPoller(t *testing.T, f Fetcher, clock *testClock, notify NotifyFunc) (*poller, *Store) {
	t.Helper()
	st := openTestStore(t)
	thumbs := &thumbCache{dir: filepath.Join(t.TempDir(), "thumbs"), fetch: f, log: slog.Default()}
	return &poller{store: st, fetch: f, rv: &resolver{fetch: f}, thumbs: thumbs, now: clock.now, policy: func() Policy { return Policy{Enabled: true} },
		lang: func() string { return "en" }, notify: notify, log: slog.Default(), wake: make(chan struct{}, 1)}, st
}

func TestPollerSeedNewNotifyAndSummarize(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	var notes []Notification
	p, st := newTestPoller(t, f, clock, func(_ context.Context, n Notification) { notes = append(notes, n) })
	if err := st.SaveSettings(ctx, Settings{PollMinutes: 30, DeliveryChannel: "telegram"}); err != nil {
		t.Fatal(err)
	}
	for _, c := range []Channel{{ID: testChannel, Title: "Sum", Mode: ModeSummarize, Status: ChannelPending}, {ID: testChannel2, Title: "Note", Mode: ModeNotify, Status: ChannelPending}} {
		if err := st.InsertChannel(ctx, c, ""); err != nil {
			t.Fatal(err)
		}
	}
	old := testEntry{id: vid(1), title: "Old", published: start.Add(-48 * time.Hour)}
	ancient := testEntry{id: vid(9), title: "Ancient", published: start.Add(-100 * 24 * time.Hour)}
	f.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Sum", old, ancient)})
	f.set(uploadsFeedURL(testChannel2), fakePage{status: http.StatusNotFound})
	f.set(channelFeedURL(testChannel2), fakePage{body: feedXML(testChannel2, "Note", testEntry{id: vid(5), title: "Seeded", published: start})})
	if n, err := p.pass(ctx); err != nil || n != 2 {
		t.Fatalf("seed pass = %d, %v", n, err)
	}
	if v, err := st.Video(ctx, vid(1)); err != nil || !v.Seen || !v.Seeded || v.Job != nil {
		t.Fatalf("seeded video = %+v, %v", v, err)
	}
	if _, err := st.Video(ctx, vid(9)); !errors.Is(err, ErrNotListed) {
		t.Fatal("an entry older than the retention window was stored")
	}
	ch, _ := st.Channel(ctx, testChannel)
	if ch.Status != ChannelOK || ch.NextPollAt.Before(start.Add(15*time.Minute)) || ch.NextPollAt.After(start.Add(45*time.Minute)) || f.count(channelFeedURL(testChannel)) != 0 || len(notes) != 0 {
		t.Fatalf("after seed: %+v, notes %v", ch, notes)
	}
	if n, _ := p.pass(ctx); n != 0 {
		t.Fatal("a channel was polled before it was due")
	}
	// The next slot lies between half and one and a half intervals away: wait for the later of the two.
	due := ch.NextPollAt
	if ch2, _ := st.Channel(ctx, testChannel2); ch2.NextPollAt.After(due) {
		due = ch2.NextPollAt
	}
	clock.set(due)
	now := clock.now()
	f.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Sum", testEntry{id: vid(2), title: "Fresh", published: now.Add(-time.Minute)}, old)})
	f.set(channelFeedURL(testChannel2), fakePage{body: feedXML(testChannel2, "Note",
		testEntry{id: vid(6), title: "New video", published: now}, testEntry{id: vid(7), title: "New short", short: true, published: now})})
	if n, err := p.pass(ctx); err != nil || n != 2 {
		t.Fatalf("second pass = %d, %v", n, err)
	}
	if v, _ := st.Video(ctx, vid(2)); v.Seen || v.Job == nil || v.Job.State != JobQueued || !v.Job.NextRunAt.Equal(now.Add(SummaryDelay)) {
		t.Fatalf("summarize video = %+v", v)
	}
	if v, _ := st.Video(ctx, vid(6)); v.Seen || v.Job == nil || v.Job.Source != SourceNotify || v.Job.State != JobDone || v.Job.Delivery != DeliveryPending {
		t.Fatalf("notify video = %+v", v)
	}
	if _, err := st.Video(ctx, vid(7)); !errors.Is(err, ErrNotListed) {
		t.Fatal("a short was stored for a channel without shorts")
	}
	if len(notes) != 1 || notes[0].Kind != "new_video" || notes[0].VideoID != vid(6) || notes[0].Title != "Note" || notes[0].Body != "New video" {
		t.Fatalf("notes = %+v", notes)
	}
}

func TestPollerBackoffPauseAndRetention(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	p, st := newTestPoller(t, f, clock, nil)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "Gone", Mode: ModeList, Status: ChannelOK, IncludeShorts: true}, ""); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 4; i++ {
		if _, err := p.pass(ctx); err != nil {
			t.Fatal(err)
		}
		ch, _ := st.Channel(ctx, testChannel)
		now := clock.now()
		if ch.Failures != i || ch.LastError != "not_found" ||
			(i < 3 && (ch.Status != ChannelOK || ch.NextPollAt.Before(now.Add(15*time.Minute)) || ch.NextPollAt.After(now.Add(45*time.Minute)))) ||
			(i == 3 && (ch.Status != ChannelError || !ch.NextPollAt.Equal(now.Add(time.Hour)))) ||
			(i == 4 && !ch.NextPollAt.Equal(now.Add(2*time.Hour))) {
			t.Fatalf("failure %d: %+v", i, ch)
		}
		clock.set(ch.NextPollAt)
	}
	if backoff(30*time.Minute, 12) != 24*time.Hour {
		t.Fatal("backoff is not capped at 24 h")
	}
	if err := st.InsertChannel(ctx, Channel{ID: testChannel2, Title: "Busy", Mode: ModeList, Status: ChannelOK, IncludeShorts: true}, ""); err != nil {
		t.Fatal(err)
	}
	f.set(channelFeedURL(testChannel2), fakePage{status: http.StatusTooManyRequests})
	if _, err := p.pass(ctx); err != nil {
		t.Fatal(err)
	}
	pause, _ := st.Pause(ctx)
	if pause == nil || pause.Reason != "rate_limited" || !pause.Until.Equal(clock.now().Add(time.Hour)) {
		t.Fatalf("pause = %+v", pause)
	}
	calls := len(f.calls)
	if n, _ := p.pass(ctx); n != 0 || len(f.calls) != calls {
		t.Fatal("polling continued during the global pause")
	}
	clock.add(61 * time.Minute)
	f.set(channelFeedURL(testChannel2), fakePage{status: http.StatusServiceUnavailable})
	if _, err := p.pass(ctx); err != nil {
		t.Fatal(err)
	}
	if pause, _ = st.Pause(ctx); pause == nil || pause.Reason != "server_error" {
		t.Fatalf("pause after 503 = %+v", pause)
	}
	if ch, _ := st.Channel(ctx, testChannel2); ch.Failures != 0 {
		t.Fatal("a global pause counted as a channel failure")
	}
	now := clock.now()
	for i := 1; i <= 55; i++ {
		if _, err := st.InsertVideo(ctx, Video{ID: vid(i), ChannelID: testChannel, Title: "v", PublishedAt: now.Add(-time.Duration(i) * time.Hour), DetectedAt: now}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := st.InsertVideo(ctx, Video{ID: vid(60), ChannelID: testChannel, Title: "old", PublishedAt: now.Add(-91 * 24 * time.Hour), DetectedAt: now}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.InsertJob(ctx, Job{VideoID: vid(55), State: JobDone}); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{vid(1), vid(55), vid(60)} {
		if err := writeAtomic(p.thumbs.videoFile(id), []byte(testJPEG)); err != nil {
			t.Fatal(err)
		}
	}
	if err := p.prune(ctx, testChannel, now); err != nil {
		t.Fatal(err)
	}
	if c, _ := st.Counts(ctx); c.All != 50 {
		t.Fatalf("kept %d videos", c.All)
	}
	if _, err := os.Stat(p.thumbs.videoFile(vid(1))); err != nil {
		t.Fatal("kept video lost its thumbnail")
	}
	for _, id := range []string{vid(55), vid(60)} {
		if _, err := os.Stat(p.thumbs.videoFile(id)); !os.IsNotExist(err) {
			t.Fatalf("thumbnail of pruned %s kept", id)
		}
	}
	if _, err := st.Job(ctx, vid(55)); !errors.Is(err, ErrNotFound) {
		t.Fatal("job of a pruned video kept")
	}
}

// gatedFetcher blocks the first request until the test releases it, so a settings change can happen
// while the poll is running.
type gatedFetcher struct {
	inner   Fetcher
	entered chan struct{}
	release chan struct{}
	once    sync.Once
}

func (g *gatedFetcher) Get(ctx context.Context, rawURL string, limit int64, header http.Header, stop func([]byte) bool) (*FetchResult, error) {
	g.once.Do(func() { g.entered <- struct{}{} })
	select {
	case <-g.release:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	return g.inner.Get(ctx, rawURL, limit, header, stop)
}

// TestPollerKeepsReSeedRequestedDuringThePoll covers "Include Shorts" switched on while the poll runs:
// the stale poll result must not overwrite the silent re-seed.
func TestPollerKeepsReSeedRequestedDuringThePoll(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	inner := newFakeFetcher()
	inner.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "c")})
	f := &gatedFetcher{inner: inner, entered: make(chan struct{}, 1), release: make(chan struct{})}
	p, st := newTestPoller(t, f, clock, nil)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK,
		LastPolledAt: start.Add(-time.Hour), NextPollAt: start, CreatedAt: start}, ""); err != nil {
		t.Fatal(err)
	}
	snapshot, err := st.Channel(ctx, testChannel)
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		_, _ = p.pollChannel(ctx, snapshot, Settings{PollMinutes: 30}, clock.now())
	}()
	<-f.entered
	if err := st.UpdateChannelSettings(ctx, testChannel, ChannelSettingsUpdate{IncludeShorts: ptr(true)}, clock.now()); err != nil {
		t.Fatal(err)
	}
	close(f.release)
	<-done
	ch, err := st.Channel(ctx, testChannel)
	if err != nil || ch.Status != ChannelPending || !ch.IncludeShorts || !ch.NextPollAt.Equal(clock.now()) || !ch.LastPolledAt.Equal(start.Add(-time.Hour)) {
		t.Fatalf("the stale poll overwrote the re-seed: %+v, %v", ch, err)
	}
}

// TestHostGateSpacesRequestsPerHost pins the rate limit behind the poller: one slot per host, no wait
// for the first request and none once the gap has passed.
func TestHostGateSpacesRequestsPerHost(t *testing.T) {
	g := newHostGate(50 * time.Millisecond)
	if d := g.reserve(feedHost); d != 0 {
		t.Fatalf("the first request waits %v", d)
	}
	if d := g.reserve(feedHost); d <= 0 || d > 50*time.Millisecond {
		t.Fatalf("the second request to the same host waits %v", d)
	}
	if d := g.reserve("i.ytimg.com"); d != 0 {
		t.Fatalf("another host waits %v", d)
	}
	time.Sleep(110 * time.Millisecond) // both queued slots for feedHost have passed
	if d := g.reserve(feedHost); d != 0 {
		t.Fatalf("after the gap the next request waits %v", d)
	}
	var off *hostGate
	if d := off.reserve(feedHost); d != 0 {
		t.Fatalf("a nil gate waits %v", d)
	}
}

// TestNextSlotKeepsMinimumDistance pins what the documentation promises: a channel is checked about
// once per interval, never twice within half an interval, and the channels stay spread over the interval.
func TestNextSlotKeepsMinimumDistance(t *testing.T) {
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name     string
		interval time.Duration
	}{
		{"ten minutes", 10 * time.Minute},
		{"thirty minutes", 30 * time.Minute},
		{"one day", 24 * time.Hour},
	} {
		t.Run(tc.name, func(t *testing.T) {
			sec := int64(tc.interval / time.Second)
			distinct := map[time.Duration]bool{}
			var sum time.Duration
			// Stepping through one full interval covers every phase of the fixed channel ID.
			for i := int64(0); i < sec; i++ {
				now := start.Add(time.Duration(i) * time.Second)
				gap := nextSlot(testChannel, now, tc.interval).Sub(now)
				if gap < tc.interval/2 || gap > tc.interval+tc.interval/2 {
					t.Fatalf("second %d: distance %v outside [%v, %v]", i, gap, tc.interval/2, tc.interval+tc.interval/2)
				}
				distinct[gap] = true
				sum += gap
			}
			if mean := sum / time.Duration(sec); mean < tc.interval-time.Second || mean > tc.interval+time.Second {
				t.Fatalf("mean distance %v is not one interval (%v)", mean, tc.interval)
			}
			if int64(len(distinct)) < sec/2 {
				t.Fatalf("only %d of %d distances: the spread over the interval is lost", len(distinct), sec)
			}
		})
	}
}
