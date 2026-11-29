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
	if ch.Status != ChannelOK || !ch.NextPollAt.After(start) || ch.NextPollAt.After(start.Add(30*time.Minute)) || f.count(channelFeedURL(testChannel)) != 0 || len(notes) != 0 {
		t.Fatalf("after seed: %+v, notes %v", ch, notes)
	}
	if n, _ := p.pass(ctx); n != 0 {
		t.Fatal("a channel was polled before it was due")
	}
	clock.add(31 * time.Minute)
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
			(i < 3 && (ch.Status != ChannelOK || ch.NextPollAt.After(now.Add(30*time.Minute)))) ||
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
