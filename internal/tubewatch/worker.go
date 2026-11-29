package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"
)

const (
	workerTick           = 5 * time.Second // manual "Summarize now" jobs start within one tick
	workerBatch          = 10
	workerMaxAttempts    = 3
	workerSummaryTimeout = 45 * time.Minute // backstop over all LLM calls; each call has its own timeout
	workerStaleMargin    = 5 * time.Minute
	workerDeliverTimeout = 2 * time.Minute
	workerDeliveryRetry  = 2 * time.Minute
	workerCacheSize      = 8
)

// workerBackoff is the wait after the first and the second failed LLM attempt.
var workerBackoff = [workerMaxAttempts - 1]time.Duration{time.Minute, 5 * time.Minute}

var (
	workerVideoIDRe   = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	workerChannelIDRe = regexp.MustCompile(`^UC[A-Za-z0-9_-]{22}$`)
)

// workerStore is the part of *Store the worker uses (contract: "Store methods C needs").
type workerStore interface {
	DueJobs(ctx context.Context, now time.Time, limit int) ([]Job, error)
	UpdateJob(ctx context.Context, j Job) error
	PendingDeliveries(ctx context.Context, limit int) ([]Job, error)
	RequeueStale(ctx context.Context, olderThan, now time.Time) (int, error)
	SetSummary(ctx context.Context, videoID string, s Summary) error
	IncrementSummariesToday(ctx context.Context, now time.Time) (int, error)
	SummariesToday(ctx context.Context, now time.Time) (int, error)
	VideoWithChannel(ctx context.Context, id string) (Video, Channel, error)
}

var _ workerStore = (*Store)(nil)

type workerDeps struct {
	store     workerStore
	settings  func(context.Context) (Settings, error)
	videos    func(context.Context, VideoQuery) (VideoPage, error)
	policy    func() Policy
	sources   []TranscriptSource
	summarize SummarizeFunc
	deliver   DeliverFunc
	notify    NotifyFunc
	now       func() time.Time
	logger    *slog.Logger
	wake      <-chan struct{} // Plan A's Service.workerWake (RequestSummary signals it); nil in unit tests
}

// worker runs one job at a time. The transcript cache saves a second transcript fetch for LLM retries
// in the same process; retryAt spaces the single delivery retry. Both are rebuilt after a restart:
// the persisted CaptionTries, Attempts and DeliveryError carry the policy across restarts.
type worker struct {
	workerDeps
	cache   map[string]Transcript
	retryAt map[string]time.Time
}

func newPipelineWorker(d workerDeps) *worker {
	if d.now == nil {
		d.now = time.Now
	}
	if d.logger == nil {
		d.logger = slog.Default()
	}
	return &worker{workerDeps: d, cache: map[string]Transcript{}, retryAt: map[string]time.Time{}}
}

// startWorker launches the Plan C worker on ctx; Service.Start calls it once. Without Plan C wiring
// (no summarizer and no deliverer) jobs simply stay queued.
func (s *Service) startWorker(ctx context.Context, opts Options) {
	if opts.Summarize == nil && opts.Deliver == nil {
		return
	}
	w := newPipelineWorker(workerDeps{store: s.Store(), settings: s.Settings, videos: s.Videos, policy: opts.Policy,
		sources: opts.Transcripts, summarize: opts.Summarize, deliver: opts.Deliver, notify: opts.Notify, now: opts.Now, logger: opts.Logger,
		wake: s.workerWake})
	s.wg.Add(1) // called from Start under s.mu, so Close waits for the worker
	go func() {
		defer s.wg.Done()
		w.run(ctx)
	}()
}

func (w *worker) run(ctx context.Context) {
	w.guard("resume", func() { w.resume(ctx) })
	ticker := time.NewTicker(workerTick)
	defer ticker.Stop()
	for {
		w.tick(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-w.wake:
		}
	}
}

func (w *worker) guard(step string, fn func()) {
	defer func() {
		if r := recover(); r != nil {
			w.logger.Error("TubeWatch worker step panicked", "step", step, "panic", fmt.Sprint(r))
		}
	}()
	fn()
}

func (w *worker) tick(ctx context.Context) {
	if ctx.Err() != nil || (w.policy != nil && !w.policy().Enabled) {
		return
	}
	now := w.now()
	if n, err := w.store.RequeueStale(ctx, now.Add(-(workerSummaryTimeout + workerStaleMargin)), now); err != nil {
		w.logger.Warn("TubeWatch stale job sweep failed", "error", err)
	} else if n > 0 {
		w.logger.Info("TubeWatch requeued stale jobs", "count", n)
	}
	jobs, err := w.store.DueJobs(ctx, now, workerBatch)
	if err != nil {
		w.logger.Warn("TubeWatch due jobs failed", "error", err)
	}
	for _, j := range jobs {
		if ctx.Err() != nil {
			return
		}
		w.guard("job", func() { w.process(ctx, j) })
	}
	w.guard("delivery", func() { w.deliverPending(ctx) })
}

// resume puts jobs a crash left in transcript or summarizing back to queued, due now.
func (w *worker) resume(ctx context.Context) {
	if w.videos == nil {
		return
	}
	now, cursor := w.now(), ""
	for page := 0; page < 200 && ctx.Err() == nil; page++ {
		p, err := w.videos(ctx, VideoQuery{Filter: "all", Before: cursor, Limit: 200})
		if err != nil {
			w.logger.Warn("TubeWatch resume scan failed", "error", err)
			return
		}
		for _, v := range p.Videos {
			if v.Job == nil || (v.Job.State != JobTranscript && v.Job.State != JobSummarizing) {
				continue
			}
			j := *v.Job
			if j.VideoID == "" {
				j.VideoID = v.ID
			}
			j.State, j.NextRunAt, j.UpdatedAt = JobQueued, now, now
			w.save(ctx, j)
		}
		if p.Next == "" || p.Next == cursor {
			return
		}
		cursor = p.Next
	}
}

func (w *worker) save(ctx context.Context, j Job) bool {
	if err := w.store.UpdateJob(ctx, j); err != nil {
		w.logger.Warn("TubeWatch job update failed", "video", j.VideoID, "error", err)
		return false
	}
	return true
}

func (w *worker) process(ctx context.Context, j Job) {
	switch j.State {
	case JobQueued, JobTranscript, JobSummarizing:
	default:
		return
	}
	now := w.now()
	v, ch, err := w.store.VideoWithChannel(ctx, j.VideoID)
	if errors.Is(err, ErrNotFound) || errors.Is(err, ErrNotListed) { // Plan A's Store.Video returns ErrNotListed
		delete(w.cache, j.VideoID)
		j.State, j.Reason, j.UpdatedAt = JobFailed, "transcript_failed", now
		w.save(ctx, j)
		return
	}
	if err == nil && w.settings == nil {
		err = errors.New("settings unavailable")
	}
	var set Settings
	if err == nil {
		set, err = w.settings(ctx)
	}
	if err != nil {
		w.logger.Warn("TubeWatch job input unavailable", "video", j.VideoID, "error", err)
		j.NextRunAt, j.UpdatedAt = now.Add(5*time.Minute), now
		w.save(ctx, j)
		return
	}
	finish := func(state JobState, reason string) {
		delete(w.cache, j.VideoID)
		j.State, j.Reason, j.UpdatedAt = state, reason, w.now()
		w.save(ctx, j)
	}
	// capped reports (and records) that a not yet counted automatic job (Attempts == 0) is over
	// today's cap. The counter holds automatic jobs that started summarizing, so retries are
	// already counted and never re-checked; manual jobs are never capped.
	capped := func() bool {
		if j.Manual || j.Attempts > 0 {
			return false
		}
		n, err := w.store.SummariesToday(ctx, w.now())
		if err != nil {
			w.logger.Warn("TubeWatch daily counter unavailable", "error", err)
			j.NextRunAt, j.UpdatedAt = w.now().Add(time.Minute), w.now()
			w.save(ctx, j)
			return true
		}
		if set.DailyCap <= 0 || n >= set.DailyCap {
			finish(JobSkipped, "daily_limit")
			return true
		}
		return false
	}
	if !j.Manual {
		if ch.Mode != ModeSummarize {
			finish(JobSkipped, "disabled")
			return
		}
		if capped() { // before the transcript fetch, so a capped job costs nothing
			return
		}
	}
	if w.summarize == nil {
		finish(JobSkipped, "disabled")
		return
	}
	tr, cached := w.cache[j.VideoID]
	if !cached {
		j.State, j.Reason, j.UpdatedAt = JobTranscript, "", now
		if !w.save(ctx, j) {
			return
		}
		res := runTranscriptChain(ctx, w.sources, v, set, j.CaptionTries, now)
		if ctx.Err() != nil {
			return
		}
		j.CaptionTries = res.Tries
		if !res.RetryAt.IsZero() {
			j.State, j.NextRunAt, j.UpdatedAt = JobQueued, res.RetryAt, w.now()
			w.save(ctx, j)
			return
		}
		if !res.Found {
			finish(res.State, res.Reason)
			return
		}
		tr = res.Transcript
	}
	j.Source = tr.Source
	if transcriptTooLong(tr) {
		finish(JobSkipped, "too_long")
		return
	}
	// First LLM attempt of an automatic job: count it exactly once (the worker is single-threaded, so
	// the check above and this increment need no lock). Attempts 0 -> 1 is persisted with the state
	// change below, so a retry or a restart never counts it again.
	countedNow := false
	if !j.Manual && j.Attempts == 0 {
		if _, err := w.store.IncrementSummariesToday(ctx, w.now()); err != nil {
			w.logger.Warn("TubeWatch daily counter update failed", "error", err)
		}
		j.Attempts, countedNow = 1, true
	}
	j.State, j.UpdatedAt = JobSummarizing, w.now()
	if !w.save(ctx, j) {
		return
	}
	sctx, cancel := context.WithTimeout(ctx, workerSummaryTimeout)
	sum, err := w.summarize(sctx, SummaryRequest{Video: v, ChannelTitle: ch.Title, Transcript: tr, Language: set.SummaryLanguage, Length: set.SummaryLength, Model: set.Model})
	cancel()
	if err != nil {
		if ctx.Err() != nil {
			return
		}
		switch {
		case errors.Is(err, ErrDisabled):
			finish(JobSkipped, "disabled")
			return
		case errors.Is(err, errTooLong):
			finish(JobSkipped, "too_long")
			return
		}
		reason := "llm_failed"
		if errors.Is(err, errInvalidSummary) {
			reason = "invalid_summary"
		}
		if !countedNow { // an automatic first attempt already moved Attempts 0 -> 1
			j.Attempts++
		}
		w.logger.Warn("TubeWatch summary attempt failed", "video", j.VideoID, "attempt", j.Attempts, "error", workerTrimError(err))
		if j.Attempts >= workerMaxAttempts {
			finish(JobFailed, reason)
			return
		}
		w.remember(j.VideoID, tr)
		j.State, j.Reason, j.NextRunAt, j.UpdatedAt = JobQueued, "", w.now().Add(workerBackoff[j.Attempts-1]), w.now()
		w.save(ctx, j)
		return
	}
	done := w.now()
	if sum.Language == "" {
		sum.Language = set.SummaryLanguage
	}
	if sum.Source == "" {
		sum.Source = tr.Source
	}
	if sum.Model == "" {
		sum.Model = set.Model
	}
	sum.CreatedAt = done
	if err := w.store.SetSummary(ctx, v.ID, sum); err != nil {
		w.logger.Warn("TubeWatch summary store failed", "video", v.ID, "error", err)
		w.remember(j.VideoID, tr)
		j.State, j.NextRunAt, j.UpdatedAt = JobQueued, done.Add(time.Minute), done
		w.save(ctx, j)
		return
	}
	delete(w.cache, j.VideoID)
	delete(w.retryAt, j.VideoID)
	j.State, j.Reason, j.UpdatedAt = JobDone, "", done
	j.Delivery, j.DeliveryError = DeliveryNone, ""
	if set.DeliveryChannel != "" && w.deliver != nil {
		j.Delivery = DeliveryPending
	}
	w.save(ctx, j)
	if w.notify != nil {
		w.notify(ctx, Notification{Kind: "summary_ready", Title: workerShort(v.Title, 120), Body: workerShort(sum.TLDR, 240), VideoID: v.ID, ChannelID: v.ChannelID})
	}
}

func (w *worker) remember(id string, t Transcript) {
	if len(w.cache) >= workerCacheSize {
		for k := range w.cache {
			delete(w.cache, k)
			break
		}
	}
	w.cache[id] = t
}

// deliverPending sends pending summary and notify deliveries. A first failure keeps the delivery
// pending with DeliveryError set and retries after workerDeliveryRetry; a second failure is final.
// The summary itself is never touched.
func (w *worker) deliverPending(ctx context.Context) {
	jobs, err := w.store.PendingDeliveries(ctx, workerBatch)
	if err != nil || len(jobs) == 0 || w.settings == nil {
		if err != nil {
			w.logger.Warn("TubeWatch pending deliveries failed", "error", err)
		}
		return
	}
	set, err := w.settings(ctx)
	if err != nil {
		w.logger.Warn("TubeWatch settings unavailable for delivery", "error", err)
		return
	}
	now := w.now()
	for _, j := range jobs {
		if ctx.Err() != nil {
			return
		}
		if j.Delivery != DeliveryPending {
			continue
		}
		if at, ok := w.retryAt[j.VideoID]; ok && now.Before(at) {
			continue
		}
		j.UpdatedAt = now
		if set.DeliveryChannel == "" || w.deliver == nil {
			j.Delivery, j.DeliveryError = DeliveryNone, ""
			w.save(ctx, j)
			continue
		}
		v, ch, err := w.store.VideoWithChannel(ctx, j.VideoID)
		if errors.Is(err, ErrNotFound) || errors.Is(err, ErrNotListed) { // Plan A's Store.Video returns ErrNotListed
			j.Delivery, j.DeliveryError = DeliveryFailed, "video not found"
			delete(w.retryAt, j.VideoID)
			w.save(ctx, j)
			continue
		}
		if err != nil {
			w.logger.Warn("TubeWatch delivery input unavailable", "video", j.VideoID, "error", err)
			continue
		}
		d, err := workerDelivery(j, v, ch, set)
		if err == nil {
			dctx, cancel := context.WithTimeout(ctx, workerDeliverTimeout)
			err = w.deliver(dctx, d)
			cancel()
		}
		if err == nil {
			j.Delivery, j.DeliveryError = DeliverySent, ""
			delete(w.retryAt, j.VideoID)
			w.save(ctx, j)
			continue
		}
		if ctx.Err() != nil {
			return
		}
		msg := workerTrimError(err)
		if msg == "" {
			msg = "delivery failed" // an empty text would make the second failure look like the first
		}
		if j.DeliveryError == "" {
			j.DeliveryError = msg
			w.retryAt[j.VideoID] = now.Add(workerDeliveryRetry)
		} else {
			j.Delivery, j.DeliveryError = DeliveryFailed, msg
			delete(w.retryAt, j.VideoID)
		}
		w.save(ctx, j)
	}
}

// workerDelivery builds the Delivery with links from validated IDs only; a "notify" source row is the
// notify-mode delivery convention of the contract.
func workerDelivery(j Job, v Video, ch Channel, set Settings) (Delivery, error) {
	if !workerVideoIDRe.MatchString(v.ID) || !workerChannelIDRe.MatchString(ch.ID) {
		return Delivery{}, errors.New("invalid video or channel id")
	}
	d := Delivery{Kind: "summary", Channel: set.DeliveryChannel, Video: v, ChannelTitle: ch.Title, Summary: v.Summary,
		VideoURL: "https://www.youtube.com/watch?v=" + v.ID, ChannelURL: "https://www.youtube.com/channel/" + ch.ID, Settings: set}
	if j.Source == "notify" {
		d.Kind, d.Summary = "notify", nil
	} else if v.Summary == nil {
		return Delivery{}, errors.New("summary missing")
	}
	return d, nil
}

func workerShort(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= n {
		return string(r)
	}
	return string(r[:n-3]) + "..."
}

const workerErrorRunes = 300

// workerTrimError keeps provider error text short in logs and in the DB (response bodies can be large).
func workerTrimError(err error) string {
	if err == nil {
		return ""
	}
	r := []rune(strings.TrimSpace(err.Error()))
	if len(r) <= workerErrorRunes {
		return string(r)
	}
	return string(r[:workerErrorRunes]) + string(rune(0x2026))
}
