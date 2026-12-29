package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func limitID(i int) string { return fmt.Sprintf("UC%022d", i) }

func newLimitService(t *testing.T, f Fetcher) *Service {
	t.Helper()
	dir := t.TempDir()
	svc, err := New(Options{Path: filepath.Join(dir, "tubewatch.db"), ThumbDir: filepath.Join(dir, "thumbs"), Fetcher: f})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	return svc
}

func fillChannels(t *testing.T, st *Store, n int) {
	t.Helper()
	now := time.Now()
	for i := 0; i < n; i++ {
		if err := st.InsertChannel(context.Background(), Channel{ID: limitID(i), Title: "c", Mode: ModeList, Status: ChannelOK, CreatedAt: now}, ""); err != nil {
			t.Fatal(err)
		}
	}
}

func TestSaveChannelSettingsKeepsPollerState(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)
	now := time.Date(2026, 11, 29, 12, 0, 0, 0, time.UTC)
	if err := st.InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelPending, NextPollAt: now, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	stale, _ := st.Channel(ctx, testChannel)
	future := now.Add(3 * time.Hour)
	if _, err := st.SaveChannelPoll(ctx, Channel{ID: testChannel, Status: ChannelError, LastError: "boom", Failures: 3, NextPollAt: future}); err != nil {
		t.Fatal(err)
	}
	stale.Mode = ModeNotify
	if err := st.SaveChannelSettings(ctx, stale); err != nil {
		t.Fatal(err)
	}
	got, _ := st.Channel(ctx, testChannel)
	if got.Mode != ModeNotify || got.Status != ChannelError || !got.NextPollAt.Equal(future) {
		t.Fatalf("channel = %+v", got)
	}
}

func TestUpdateChannelPreservesPollerErrorState(t *testing.T) {
	ctx := context.Background()
	svc := newLimitService(t, newFakeFetcher())
	now := time.Now()
	if err := svc.Store().InsertChannel(ctx, Channel{ID: testChannel, Title: "c", Mode: ModeList, Status: ChannelOK, NextPollAt: now, CreatedAt: now}, ""); err != nil {
		t.Fatal(err)
	}
	future := now.Add(2 * time.Hour).Truncate(time.Second)
	if _, err := svc.Store().SaveChannelPoll(ctx, Channel{ID: testChannel, Status: ChannelError, LastError: "x", Failures: 2, NextPollAt: future}); err != nil {
		t.Fatal(err)
	}
	got, err := svc.UpdateChannel(ctx, testChannel, ChannelPatch{Mode: ptr(ModeNotify)})
	if err != nil || got.Mode != ModeNotify || got.Status != ChannelError || !got.NextPollAt.Equal(future) {
		t.Fatalf("after mode patch = %+v, %v", got, err)
	}
	got, err = svc.UpdateChannel(ctx, testChannel, ChannelPatch{IncludeShorts: ptr(true)})
	if err != nil || got.Status != ChannelPending || got.NextPollAt.After(time.Now()) {
		t.Fatalf("shorts on = %+v, %v", got, err)
	}
	// The re-seed bumped the generation, so the poll result must be written for the current generation.
	cur, err := svc.Store().Channel(ctx, testChannel)
	if err != nil {
		t.Fatal(err)
	}
	cur.Status, cur.NextPollAt, cur.LastError, cur.Failures = ChannelError, future, "", 0
	if applied, err := svc.Store().SaveChannelPoll(ctx, cur); err != nil || !applied {
		t.Fatalf("poll after re-seed: applied=%v, %v", applied, err)
	}
	if stale, err := svc.Store().SaveChannelPoll(ctx, Channel{ID: testChannel, Status: ChannelOK}); err != nil || stale {
		t.Fatalf("stale generation poll was applied: %v, %v", stale, err)
	}
	got, err = svc.UpdateChannel(ctx, testChannel, ChannelPatch{IncludeShorts: ptr(true), Paused: ptr(true)})
	if err != nil || got.Status != ChannelError || !got.NextPollAt.Equal(future) || !got.Paused {
		t.Fatalf("shorts already on + pause = %+v, %v", got, err)
	}
	got, err = svc.UpdateChannel(ctx, testChannel, ChannelPatch{Paused: ptr(false)})
	if err != nil || got.Paused || got.NextPollAt.After(time.Now()) || got.Status != ChannelError {
		t.Fatalf("unpause = %+v, %v", got, err)
	}
	if _, err := svc.UpdateChannel(ctx, limitID(7), ChannelPatch{Paused: ptr(true)}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing channel: %v", err)
	}
}

type blockingFetcher struct {
	entered chan struct{}
	release chan struct{}
}

func (b *blockingFetcher) Get(ctx context.Context, _ string, _ int64, _ http.Header, _ func([]byte) bool) (*FetchResult, error) {
	b.entered <- struct{}{}
	select {
	case <-b.release:
	case <-ctx.Done():
	}
	return &FetchResult{Status: http.StatusNotFound}, nil
}

func TestResolveConcurrencyGate(t *testing.T) {
	ctx := context.Background()
	bf := &blockingFetcher{entered: make(chan struct{}, 4), release: make(chan struct{})}
	svc := newLimitService(t, bf)
	var wg sync.WaitGroup
	for _, in := range []string{"@aaaa", "@bbbb"} {
		wg.Add(1)
		go func() { defer wg.Done(); _, _ = svc.Resolve(ctx, in) }()
	}
	<-bf.entered
	<-bf.entered
	if _, err := svc.Resolve(ctx, "@cccc"); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("third resolve: %v", err)
	}
	if _, err := svc.AddChannel(ctx, AddChannelRequest{Input: "@dddd"}); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("add during full gate: %v", err)
	}
	close(bf.release)
	wg.Wait()
	if _, err := svc.Resolve(ctx, "@eeee"); errors.Is(err, ErrRateLimited) {
		t.Fatalf("slot not released: %v", err)
	}
}

func TestChannelCapAddAndImport(t *testing.T) {
	ctx := context.Background()
	f := newFakeFetcher()
	f.set("https://www.youtube.com/@example", fakePage{body: `<link rel="canonical" href="https://www.youtube.com/channel/` + testChannel + `"><meta property="og:title" content="Example">`})
	svc := newLimitService(t, f)
	fillChannels(t, svc.Store(), maxChannels-1)
	csv := "Channel Id,Channel Title\n" + limitID(0) + ",dup\n" + limitID(5000) + ",a\n" + limitID(5001) + ",b\n" + limitID(5002) + ",c\n"
	res, err := svc.ImportTakeout(ctx, strings.NewReader(csv))
	if err != nil || res.Added != 1 || res.Duplicates != 1 || res.Failed != 2 || len(res.Errors) != 2 || res.Errors[0].Reason != "channel_limit" {
		t.Fatalf("import = %+v, %v", res, err)
	}
	if _, err := svc.AddChannel(ctx, AddChannelRequest{Input: "@example"}); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("add beyond cap: %v", err)
	}
}
