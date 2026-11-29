package tubewatch

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestPollerSeedsAfterEarlyFailures(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	notes := 0
	p, st := newTestPoller(t, f, clock, func(context.Context, Notification) { notes++ })
	if err := st.SaveSettings(ctx, Settings{PollMinutes: 30, DeliveryChannel: "telegram"}); err != nil {
		t.Fatal(err)
	}
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "Late", Mode: ModeNotify, Status: ChannelPending}, ""); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 3; i++ {
		if _, err := p.pass(ctx); err != nil {
			t.Fatal(err)
		}
		ch, _ := st.Channel(ctx, testChannel)
		if ch.Failures != i || !ch.LastPolledAt.IsZero() {
			t.Fatalf("failure %d: %+v", i, ch)
		}
		clock.set(ch.NextPollAt)
	}
	if ch, _ := st.Channel(ctx, testChannel); ch.Status != ChannelError {
		t.Fatalf("status = %s", ch.Status)
	}
	now := clock.now()
	f.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Late", testEntry{id: vid(1), title: "A", published: now.Add(-time.Hour)}, testEntry{id: vid(2), title: "B", published: now.Add(-2 * time.Hour)})})
	if _, err := p.pass(ctx); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{vid(1), vid(2)} {
		if v, err := st.Video(ctx, id); err != nil || !v.Seen || !v.Seeded || v.Job != nil {
			t.Fatalf("video %s = %+v, %v", id, v, err)
		}
	}
	ch, _ := st.Channel(ctx, testChannel)
	if notes != 0 || ch.Status != ChannelOK || ch.LastPolledAt.IsZero() {
		t.Fatalf("notes %d, channel %+v", notes, ch)
	}
}

func TestPollerCreatesVideoAndJobTogether(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	p, st := newTestPoller(t, f, clock, nil)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "S", Mode: ModeSummarize, Status: ChannelOK, LastPolledAt: start.Add(-time.Hour)}, ""); err != nil {
		t.Fatal(err)
	}
	f.set(uploadsFeedURL(testChannel), fakePage{body: feedXML(testChannel, "S", testEntry{id: vid(1), title: "A", published: start})})
	for i := 0; i < 2; i++ {
		if _, err := p.pass(ctx); err != nil {
			t.Fatal(err)
		}
		clock.add(31 * time.Minute)
	}
	var v, j int
	_ = st.db.QueryRow("SELECT COUNT(*) FROM videos").Scan(&v)
	_ = st.db.QueryRow("SELECT COUNT(*) FROM jobs").Scan(&j)
	if v != 1 || j != 1 {
		t.Fatalf("videos %d, jobs %d", v, j)
	}
}

func TestStoreInsertVideoWithJobIsAtomic(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Now()
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	v := Video{ID: vid(1), ChannelID: testChannel, Title: "v", PublishedAt: now, DetectedAt: now}
	// A job for a different video violates the foreign key: the video insert must roll back.
	if _, err := st.InsertVideoWithJob(ctx, v, &Job{VideoID: vid(2), State: JobQueued}); err == nil {
		t.Fatal("bad job insert succeeded")
	}
	if _, err := st.Video(ctx, vid(1)); !errors.Is(err, ErrNotListed) {
		t.Fatalf("video persisted after failed job insert: %v", err)
	}
	if ok, err := st.InsertVideoWithJob(ctx, v, &Job{VideoID: vid(1), State: JobQueued}); err != nil || !ok {
		t.Fatalf("insert = %v, %v", ok, err)
	}
	if ok, err := st.InsertVideoWithJob(ctx, v, &Job{VideoID: vid(1), State: JobQueued}); err != nil || ok {
		t.Fatalf("duplicate insert = %v, %v", ok, err)
	}
}

func TestPollerContinuesAfterChannelError(t *testing.T) {
	ctx := context.Background()
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	clock := &testClock{t: start}
	f := newFakeFetcher()
	p, st := newTestPoller(t, f, clock, nil)
	for _, id := range []string{testChannel, testChannel2} {
		if err := st.InsertChannel(ctx, Channel{ID: id, Title: "c", Mode: ModeList, Status: ChannelOK, LastPolledAt: start.Add(-time.Hour)}, ""); err != nil {
			t.Fatal(err)
		}
		f.set(uploadsFeedURL(id), fakePage{body: feedXML(id, "c", testEntry{id: vid(1), title: "A", published: start})})
	}
	if _, err := st.db.Exec(`CREATE TRIGGER boom BEFORE INSERT ON videos WHEN NEW.channel_id = '` + testChannel + `' BEGIN SELECT RAISE(ABORT, 'boom'); END`); err != nil {
		t.Fatal(err)
	}
	if _, err := p.pass(ctx); err != nil {
		t.Fatalf("pass = %v", err)
	}
	if f.count(uploadsFeedURL(testChannel2)) != 1 || f.count(uploadsFeedURL(testChannel)) != 1 {
		t.Fatalf("polls: a=%d b=%d", f.count(uploadsFeedURL(testChannel)), f.count(uploadsFeedURL(testChannel2)))
	}
	if _, err := st.Video(ctx, vid(1)); err != nil {
		t.Fatalf("second channel not stored: %v", err)
	}
}

func TestPollerCancelledPollRecordsNoFailure(t *testing.T) {
	start := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	f := newFakeFetcher()
	p, st := newTestPoller(t, f, &testClock{t: start}, nil)
	if err := st.InsertChannel(context.Background(), Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK}, ""); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	ch, _ := st.Channel(context.Background(), testChannel)
	if _, err := p.pollChannel(ctx, ch, Settings{PollMinutes: 30}, start); err == nil {
		t.Fatal("cancelled poll returned no error")
	}
	if ch, _ = st.Channel(context.Background(), testChannel); ch.Failures != 0 {
		t.Fatalf("failures = %d", ch.Failures)
	}
}
