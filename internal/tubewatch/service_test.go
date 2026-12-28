package tubewatch

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func ptr[T any](v T) *T { return &v }

func TestServicePolicySettingsAndActions(t *testing.T) {
	ctx := context.Background()
	clock := &testClock{t: time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)}
	f := newFakeFetcher()
	f.set("https://www.youtube.com/@example", fakePage{body: `<link rel="canonical" href="https://www.youtube.com/channel/` + testChannel + `"><meta property="og:title" content="Example"><meta property="og:image" content="https://yt3.ggpht.com/av=s88-c">`})
	f.set(channelFeedURL(testChannel), fakePage{body: feedXML(testChannel, "Example")})
	f.set("https://yt3.ggpht.com/av=s176-c", fakePage{body: testJPEG, ctype: "image/jpeg"})
	var mu sync.Mutex
	policy := Policy{Enabled: true}
	setPolicy := func(p Policy) { mu.Lock(); policy = p; mu.Unlock() }
	dir := t.TempDir()
	svc, err := New(Options{Path: filepath.Join(dir, "tubewatch.db"), ThumbDir: filepath.Join(dir, "thumbs"), Fetcher: f, Now: clock.now,
		Policy: func() Policy { mu.Lock(); defer mu.Unlock(); return policy },
		Capabilities: func(context.Context) Capabilities {
			return Capabilities{DeliveryChannels: []string{"telegram", "email"}, EmailAccounts: []EmailAccountOption{{ID: "acct", Label: "Mail"}}}
		},
		DefaultLanguage: func() string { return "de" }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	if p, err := svc.Resolve(ctx, "@example"); err != nil || p.ID != testChannel || !p.HasAvatar || p.Exists {
		t.Fatalf("preview = %+v, %v", p, err)
	}
	if _, ct, err := svc.Avatar(ctx, testChannel); err != nil || ct != "image/jpeg" {
		t.Fatalf("preview avatar: %v", err)
	}
	ch, err := svc.AddChannel(ctx, AddChannelRequest{Input: "@example", Mode: ModeNotify})
	if err != nil || ch.Status != ChannelPending || ch.Mode != ModeNotify || ch.Handle != "@example" || !ch.HasAvatar {
		t.Fatalf("add = %+v, %v", ch, err)
	}
	if _, err := svc.AddChannel(ctx, AddChannelRequest{Input: testChannel}); !errors.Is(err, ErrDuplicate) {
		t.Fatalf("duplicate add: %v", err)
	}
	if _, err := svc.Store().SaveChannelPoll(ctx, Channel{ID: testChannel, Status: ChannelOK, NextPollAt: clock.now().Add(time.Hour)}); err != nil {
		t.Fatal(err)
	}
	if up, err := svc.UpdateChannel(ctx, testChannel, ChannelPatch{IncludeShorts: ptr(true)}); err != nil || !up.IncludeShorts || up.Status != ChannelPending || up.NextPollAt.After(clock.now()) {
		t.Fatalf("shorts toggle = %+v, %v", up, err)
	}
	if _, err := svc.Store().InsertVideo(ctx, Video{ID: vid(1), ChannelID: testChannel, Title: "One", PublishedAt: clock.now(), DetectedAt: clock.now()}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Store().InsertJob(ctx, Job{VideoID: vid(1), State: JobDone, Source: SourceNotify, Delivery: DeliveryPending}); err != nil {
		t.Fatal(err)
	}
	if job, err := svc.RequestSummary(ctx, vid(1)); err != nil || job.State != JobQueued || !job.Manual || job.Source != "" || job.Delivery != DeliveryNone || !job.NextRunAt.Equal(clock.now()) {
		t.Fatalf("manual summary = %+v, %v", job, err)
	}
	if _, err := svc.RequestSummary(ctx, vid(2)); !errors.Is(err, ErrNotListed) {
		t.Fatalf("unknown video: %v", err)
	}
	if _, _, err := svc.Thumbnail(ctx, vid(2)); !errors.Is(err, ErrNotListed) || f.count(thumbURL(vid(2))) != 0 {
		t.Fatalf("unlisted thumbnail: %v", err)
	}
	if st, _ := svc.Settings(ctx); st.SummaryLanguage != "de" || st.PollMinutes != 30 {
		t.Fatalf("default settings = %+v", st)
	}
	got, err := svc.UpdateSettings(ctx, Settings{PollMinutes: 5, DeliveryChannel: "email", EmailAccountID: "acct", EmailTo: "me@example.org"})
	if err != nil || got.PollMinutes != 10 || got.SummaryLanguage != "de" || got.EmailTo != "me@example.org" {
		t.Fatalf("settings = %+v, %v", got, err)
	}
	for _, bad := range []Settings{{SummaryLanguage: "xx"}, {DeliveryChannel: "discord"}, {DeliveryChannel: "email", EmailAccountID: "other", EmailTo: "me@example.org"}, {DeliveryChannel: "email", EmailAccountID: "acct", EmailTo: "Me <me@example.org>"}} {
		if _, err := svc.UpdateSettings(ctx, bad); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("%+v accepted: %v", bad, err)
		}
	}
	csv := "Channel Id,Channel Url,Channel Title\n" + testChannel + ",https://www.youtube.com/channel/" + testChannel + ",Example\n" +
		testChannel2 + ",https://www.youtube.com/channel/" + testChannel2 + ",Two\n"
	if res, err := svc.ImportTakeout(ctx, strings.NewReader(csv)); err != nil || res.Added != 1 || res.Duplicates != 1 {
		t.Fatalf("import = %+v, %v", res, err)
	}
	if n, err := svc.CheckNow(ctx); err != nil || n != 2 {
		t.Fatalf("check now = %d, %v", n, err)
	}
	setPolicy(Policy{Enabled: true, ReadOnly: true})
	for name, fn := range map[string]func() error{
		"add":       func() error { _, err := svc.AddChannel(ctx, AddChannelRequest{Input: "@example"}); return err },
		"import":    func() error { _, err := svc.ImportTakeout(ctx, strings.NewReader(csv)); return err },
		"update":    func() error { _, err := svc.UpdateChannel(ctx, testChannel, ChannelPatch{}); return err },
		"remove":    func() error { return svc.RemoveChannel(ctx, testChannel) },
		"seen":      func() error { return svc.MarkSeen(ctx, vid(1)) },
		"seen-all":  func() error { _, err := svc.MarkAllSeen(ctx, ""); return err },
		"summarize": func() error { _, err := svc.RequestSummary(ctx, vid(1)); return err },
		"check-now": func() error { _, err := svc.CheckNow(ctx); return err },
		"settings":  func() error { _, err := svc.UpdateSettings(ctx, Settings{}); return err },
	} {
		if err := fn(); !errors.Is(err, ErrReadOnly) {
			t.Fatalf("%s in read-only: %v", name, err)
		}
	}
	if st, err := svc.State(ctx); err != nil || !st.ReadOnly || len(st.Channels) != 2 || st.Counts.All != 1 {
		t.Fatalf("read-only state = %+v, %v", st, err)
	}
	setPolicy(Policy{})
	if _, err := svc.State(ctx); !errors.Is(err, ErrDisabled) {
		t.Fatalf("disabled state: %v", err)
	}
	setPolicy(Policy{Enabled: true})
	if err := svc.RemoveChannel(ctx, testChannel); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.Store().Channel(ctx, testChannel); !errors.Is(err, ErrNotFound) {
		t.Fatal("channel survived removal")
	}
}
