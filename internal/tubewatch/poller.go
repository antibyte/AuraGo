package tubewatch

import (
	"context"
	"errors"
	"hash/fnv"
	"log/slog"
	"net/http"
	"time"
)

const (
	pollTick       = 30 * time.Second
	pollBatch      = 20
	pollMaxPerPass = 200
	maxBackoff     = 24 * time.Hour
	rateLimitPause = time.Hour
	serverErrPause = 15 * time.Minute
	errorThreshold = 3
)

type poller struct {
	store  *Store
	fetch  Fetcher
	rv     *resolver
	thumbs *thumbCache
	now    func() time.Time
	policy func() Policy
	lang   func() string
	notify NotifyFunc
	log    *slog.Logger
	wake   chan struct{}
	gap    time.Duration
}

type feedOutcome struct {
	feed  Feed
	pause *Pause
	code  string
}

func (p *poller) run(ctx context.Context) {
	ticker := time.NewTicker(pollTick)
	defer ticker.Stop()
	for {
		if _, err := p.pass(ctx); err != nil && ctx.Err() == nil {
			p.log.Warn("[TubeWatch] Poll pass failed", "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-p.wake:
		}
	}
}

func (p *poller) kick() {
	select {
	case p.wake <- struct{}{}:
	default:
	}
}

// pass polls every due channel (oldest first) until none is due, a global pause starts or the cap is reached.
func (p *poller) pass(ctx context.Context) (int, error) {
	if !p.policy().Enabled {
		return 0, nil
	}
	polled := 0
	failed := map[string]bool{} // channels whose poll errored this pass; they stay due but are not retried until the next pass
	for polled < pollMaxPerPass {
		now := p.now()
		pause, err := p.store.Pause(ctx)
		if err != nil {
			return polled, err
		}
		if pause != nil {
			if now.Before(pause.Until) {
				return polled, nil
			}
			if err := p.store.ClearPause(ctx); err != nil {
				return polled, err
			}
		}
		due, err := p.store.DueChannels(ctx, now, pollBatch+len(failed))
		if err != nil {
			return polled, err
		}
		fresh := due[:0]
		for _, ch := range due {
			if !failed[ch.ID] {
				fresh = append(fresh, ch)
			}
		}
		if due = fresh; len(due) == 0 {
			return polled, nil
		}
		settings, err := p.store.EffectiveSettings(ctx, p.lang())
		if err != nil {
			return polled, err
		}
		for _, ch := range due {
			if err := ctx.Err(); err != nil {
				return polled, err
			}
			paused, err := p.pollChannel(ctx, ch, settings, p.now())
			polled++
			if err != nil {
				if ctx.Err() != nil {
					return polled, ctx.Err()
				}
				p.log.Warn("[TubeWatch] Channel poll failed", "channel", ch.ID, "error", err)
				failed[ch.ID] = true
				continue
			}
			if paused {
				return polled, nil
			}
			if p.gap > 0 && !sleepCtx(ctx, p.gap) {
				return polled, ctx.Err()
			}
		}
	}
	return polled, nil
}

func (p *poller) pollChannel(ctx context.Context, ch Channel, st Settings, now time.Time) (bool, error) {
	interval := time.Duration(st.PollMinutes) * time.Minute
	out := p.fetchChannelFeed(ctx, ch)
	if out.pause != nil {
		return true, p.store.SetPause(ctx, *out.pause)
	}
	if err := ctx.Err(); err != nil {
		return false, err // shutdown, not a channel failure
	}
	if out.code != "" {
		ch.Failures++
		ch.LastError, ch.NextPollAt = out.code, nextSlot(ch.ID, now, interval)
		if ch.Failures >= errorThreshold {
			ch.Status, ch.NextPollAt = ChannelError, now.Add(backoff(interval, ch.Failures))
		}
		return false, p.store.SaveChannelPoll(ctx, ch)
	}
	// Seeding means "never polled successfully" (or re-seeding after include_shorts was switched on).
	seeding := ch.LastPolledAt.IsZero() || ch.Status == ChannelPending
	known, err := p.store.KnownVideoIDs(ctx, ch.ID)
	if err != nil {
		return false, err
	}
	cutoff := now.Add(-RetentionAge)
	for _, e := range out.feed.Entries {
		if known[e.VideoID] || e.Published.Before(cutoff) || (e.IsShort && !ch.IncludeShorts) {
			continue
		}
		v := Video{ID: e.VideoID, ChannelID: ch.ID, Title: e.Title, Description: e.Description, PublishedAt: e.Published, DetectedAt: now, IsShort: e.IsShort, Seen: seeding, Seeded: seeding}
		var job *Job
		if !seeding {
			job = p.newVideoJob(ch, v, st, now)
		}
		inserted, err := p.store.InsertVideoWithJob(ctx, v, job)
		if err != nil {
			return false, err
		}
		if inserted && !seeding {
			p.notifyNewVideo(ctx, ch, v)
		}
	}
	if seeding && !ch.HasAvatar {
		p.backfillAvatar(ctx, ch.ID)
	}
	ch.Status, ch.Failures, ch.LastError, ch.NextPollAt, ch.LastPolledAt = ChannelOK, 0, "", nextSlot(ch.ID, now, interval), now
	if err := p.store.SaveChannelPoll(ctx, ch); err != nil {
		return false, err
	}
	return false, p.prune(ctx, ch.ID, now)
}

// newVideoJob returns the job stored together with a newly detected video, or nil when the mode needs none.
func (p *poller) newVideoJob(ch Channel, v Video, st Settings, now time.Time) *Job {
	switch ch.Mode {
	case ModeNotify:
		if st.DeliveryChannel != "" {
			return &Job{VideoID: v.ID, State: JobDone, Source: SourceNotify, Delivery: DeliveryPending, NextRunAt: now, CreatedAt: now, UpdatedAt: now}
		}
	case ModeSummarize:
		return &Job{VideoID: v.ID, State: JobQueued, NextRunAt: v.DetectedAt.Add(SummaryDelay), CreatedAt: now, UpdatedAt: now}
	}
	return nil
}

// notifyNewVideo runs after the video and its job are committed.
func (p *poller) notifyNewVideo(ctx context.Context, ch Channel, v Video) {
	if ch.Mode == ModeNotify && p.notify != nil {
		p.notify(ctx, Notification{Kind: "new_video", Title: cleanText(ch.Title, 80), Body: cleanText(v.Title, 200), VideoID: v.ID, ChannelID: ch.ID})
	}
}

func (p *poller) fetchChannelFeed(ctx context.Context, ch Channel) feedOutcome {
	if !ch.IncludeShorts {
		if out := p.fetchFeed(ctx, uploadsFeedURL(ch.ID)); out.code == "" || out.pause != nil {
			return out
		}
	}
	return p.fetchFeed(ctx, channelFeedURL(ch.ID))
}

func (p *poller) fetchFeed(ctx context.Context, feedURL string) feedOutcome {
	res, err := p.fetch.Get(ctx, feedURL, FeedLimit, nil, nil)
	switch {
	case errors.Is(err, ErrConsentRequired):
		return feedOutcome{code: "consent_required"}
	case err != nil:
		return feedOutcome{code: "unavailable"}
	case res.Status == http.StatusTooManyRequests:
		return feedOutcome{pause: &Pause{Until: p.now().Add(rateLimitPause), Reason: "rate_limited"}}
	case res.Status >= 500:
		return feedOutcome{pause: &Pause{Until: p.now().Add(serverErrPause), Reason: "server_error"}}
	case res.Status == http.StatusNotFound || res.Status == http.StatusGone:
		return feedOutcome{code: "not_found"}
	case res.Status != http.StatusOK:
		return feedOutcome{code: "unavailable"}
	}
	feed, err := ParseFeed(res.Body)
	if err != nil {
		return feedOutcome{code: "unavailable"}
	}
	return feedOutcome{feed: feed}
}

func (p *poller) backfillAvatar(ctx context.Context, id string) {
	if p.rv == nil {
		return
	}
	r, err := p.rv.scanChannelPage(ctx, ChannelURL(id))
	if err != nil || r.ID != id || r.AvatarURL == "" {
		return
	}
	if err := p.store.SetAvatarURL(ctx, id, r.AvatarURL); err != nil {
		p.log.Warn("[TubeWatch] Avatar backfill failed", "channel", id, "error", err)
	}
}

func (p *poller) prune(ctx context.Context, channelID string, now time.Time) error {
	ids, err := p.store.PruneVideos(ctx, channelID, RetentionPerChannel, now.Add(-RetentionAge))
	if err == nil {
		p.thumbs.removeVideos(ids)
	}
	return err
}

// nextSlot spreads channels over the interval: each channel has a fixed phase derived from its ID.
func nextSlot(id string, now time.Time, interval time.Duration) time.Time {
	sec := int64(interval / time.Second)
	if sec <= 0 {
		sec = DefaultPollMinutes * 60
	}
	h := fnv.New32a()
	_, _ = h.Write([]byte(id))
	phase, n := int64(h.Sum32())%sec, now.Unix()
	return time.Unix(n-((n-phase)%sec+sec)%sec+sec, 0).UTC()
}

func backoff(interval time.Duration, failures int) time.Duration {
	d := interval
	for i := errorThreshold - 1; i < failures && d < maxBackoff; i++ {
		d *= 2
	}
	return min(d, maxBackoff)
}

func sleepCtx(ctx context.Context, d time.Duration) bool {
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}
