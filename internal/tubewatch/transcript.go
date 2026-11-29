package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

// ErrUpcoming refines ErrNotYetAvailable for a scheduled premiere or a live stream that has not ended;
// errors.Is(ErrUpcoming, ErrNotYetAvailable) holds, as the TranscriptSource contract requires.
var ErrUpcoming = fmt.Errorf("%w: upcoming premiere or live stream", ErrNotYetAvailable)

const (
	chainCaptionRounds   = 3                // wait-source attempts: detected+30 min, +2 h, +6 h
	chainUpcomingWindow  = 48 * time.Hour   // premieres and live streams are re-checked this long
	chainUpcomingRecheck = time.Hour        // spacing of those re-checks
	chainMinRetryGap     = 20 * time.Minute // floor for a late run (downtime, manual job on an older video)
)

var chainCaptionOffsets = [chainCaptionRounds]time.Duration{30 * time.Minute, 2 * time.Hour, 6 * time.Hour}

// chainResult is the outcome of one chain run: a transcript, a re-queue time, or a terminal state.
type chainResult struct {
	Transcript Transcript
	Found      bool
	RetryAt    time.Time
	Tries      int
	State      JobState
	Reason     string
}

// runTranscriptChain tries the available sources in their configured order ("stt" only with
// Settings.STTFallback). The first available source, when it is "captions" or "yepapi" (yepapi takes
// that place only when captions are unavailable), is the wait source: while tries < 3,
// ErrNotYetAvailable or a transient failure from it re-queues the job at detected+2 h and detected+6 h.
// After the third round, or when it says ErrNoTranscript, the remaining sources run in order.
// ErrUpcoming from any source re-checks hourly until detected+48 h, then skipped/not_published.
func runTranscriptChain(ctx context.Context, sources []TranscriptSource, v Video, s Settings, tries int, now time.Time) chainResult {
	var avail []TranscriptSource
	for _, src := range sources {
		if src == nil || (src.Name() == "stt" && !s.STTFallback) {
			continue
		}
		if src.Available(ctx) {
			avail = append(avail, src)
		}
	}
	res := chainResult{Tries: tries}
	if len(avail) == 0 {
		res.State, res.Reason = JobSkipped, "disabled"
		return res
	}
	rest, answered := avail, false
	if first := avail[0].Name(); (first == "captions" || first == "yepapi") && tries < chainCaptionRounds {
		rest = avail[1:]
		t, err := chainFetch(ctx, avail[0], v, s)
		switch {
		case err == nil:
			res.Transcript, res.Found = t, true
			return res
		case errors.Is(err, ErrUpcoming):
			return chainUpcoming(res, v, now)
		case errors.Is(err, ErrNoTranscript):
			answered = true
		default:
			if errors.Is(err, ErrNotYetAvailable) {
				answered = true
			}
			res.Tries = tries + 1
			if res.Tries < chainCaptionRounds {
				res.RetryAt = chainRetryAt(v, res.Tries, now)
				return res
			}
		}
	}
	for _, src := range rest {
		if ctx.Err() != nil {
			break
		}
		t, err := chainFetch(ctx, src, v, s)
		switch {
		case err == nil:
			res.Transcript, res.Found = t, true
			return res
		case errors.Is(err, ErrUpcoming):
			return chainUpcoming(res, v, now)
		case errors.Is(err, ErrNoTranscript), errors.Is(err, ErrNotYetAvailable):
			answered = true
		}
	}
	res.State, res.Reason = JobNoTranscript, "no_captions"
	if !answered {
		res.Reason = "transcript_failed"
	}
	return res
}

func chainFetch(ctx context.Context, src TranscriptSource, v Video, s Settings) (Transcript, error) {
	t, err := src.Fetch(ctx, v, s)
	if err != nil {
		return Transcript{}, err
	}
	if t.Text = strings.TrimSpace(t.Text); t.Text == "" {
		return Transcript{}, ErrNoTranscript
	}
	if t.Source == "" {
		t.Source = src.Name()
	}
	return t, nil
}

func chainRetryAt(v Video, round int, now time.Time) time.Time {
	base := v.DetectedAt
	if base.IsZero() {
		base = now
	}
	at := base.Add(chainCaptionOffsets[round])
	if floor := now.Add(chainMinRetryGap); at.Before(floor) {
		at = floor
	}
	return at
}

func chainUpcoming(res chainResult, v Video, now time.Time) chainResult {
	base := v.DetectedAt
	if base.IsZero() {
		base = now
	}
	deadline := base.Add(chainUpcomingWindow)
	if !now.Before(deadline) {
		res.State, res.Reason = JobSkipped, "not_published"
		return res
	}
	res.RetryAt = now.Add(chainUpcomingRecheck)
	if res.RetryAt.After(deadline) {
		res.RetryAt = deadline
	}
	return res
}
