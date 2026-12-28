package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/mail"
	"slices"
	"strings"
	"sync"
	"time"
)

const (
	previewTTL      = 15 * time.Minute
	maxChannels     = 1000
	maxResolveSlots = 2
)

type preview struct {
	avatarURL string
	at        time.Time
}

type Service struct {
	opts       Options
	store      *Store
	resolver   *resolver
	thumbs     *thumbCache
	poller     *poller
	now        func() time.Time
	log        *slog.Logger
	workerWake chan struct{}
	resolveSem chan struct{}

	mu       sync.Mutex
	previews map[string]preview
	cancel   context.CancelFunc
	started  bool
	closed   bool
	wg       sync.WaitGroup
}

func New(opts Options) (*Service, error) {
	if strings.TrimSpace(opts.Path) == "" {
		return nil, fmt.Errorf("%w: database path is required", ErrInvalidInput)
	}
	store, err := OpenStore(opts.Path)
	if err != nil {
		return nil, err
	}
	if opts.Fetcher == nil {
		opts.Fetcher = NewFetcher()
	}
	if opts.Now == nil {
		opts.Now = time.Now
	}
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}
	if opts.Policy == nil {
		opts.Policy = func() Policy { return Policy{Enabled: true} }
	}
	if opts.DefaultLanguage == nil {
		opts.DefaultLanguage = func() string { return "en" }
	}
	store.now = opts.Now
	rv := &resolver{fetch: opts.Fetcher, fallback: opts.ResolveFallback}
	thumbs := &thumbCache{dir: opts.ThumbDir, fetch: opts.Fetcher, log: opts.Logger}
	s := &Service{opts: opts, store: store, resolver: rv, thumbs: thumbs, now: opts.Now, log: opts.Logger, workerWake: make(chan struct{}, 1), previews: map[string]preview{}, resolveSem: make(chan struct{}, maxResolveSlots)}
	s.poller = &poller{store: store, fetch: opts.Fetcher, rv: rv, thumbs: thumbs, now: opts.Now, policy: opts.Policy, lang: opts.DefaultLanguage,
		notify: opts.Notify, log: opts.Logger, wake: make(chan struct{}, 1), gap: time.Second, gate: newHostGate(feedHostGap)}
	return s, nil
}

// Start launches the poller on ctx. Plan C starts its job worker here as well.
func (s *Service) Start(ctx context.Context) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.started || s.closed {
		return
	}
	s.started = true
	ctx, s.cancel = context.WithCancel(ctx)
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		s.poller.run(ctx)
	}()
	s.startWorker(ctx, s.opts)
}

func (s *Service) Close() error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	cancel := s.cancel
	s.mu.Unlock()
	if cancel != nil {
		cancel()
	}
	s.wg.Wait()
	return s.store.Close()
}

func (s *Service) Store() *Store { return s.store }

// Now is the service clock; the server sources use it for the caption freshness window, so tests with
// a fake clock behave like the rest of the package.
func (s *Service) Now() time.Time { return s.now() }

func (s *Service) isClosed() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closed
}

func (s *Service) checkEnabled() error {
	if s.isClosed() || !s.opts.Policy().Enabled {
		return ErrDisabled
	}
	return nil
}

func (s *Service) checkWrite() error {
	p := s.opts.Policy()
	if s.isClosed() || !p.Enabled {
		return ErrDisabled
	}
	if p.ReadOnly {
		return ErrReadOnly
	}
	return nil
}

func (s *Service) wakeWorker() {
	select {
	case s.workerWake <- struct{}{}:
	default:
	}
}

func (s *Service) loadSettings(ctx context.Context) (Settings, error) {
	return s.store.EffectiveSettings(ctx, s.opts.DefaultLanguage())
}

func (s *Service) capabilities(ctx context.Context) Capabilities {
	var c Capabilities
	if s.opts.Capabilities != nil {
		c = s.opts.Capabilities(ctx)
	}
	if c.DeliveryChannels == nil {
		c.DeliveryChannels = []string{}
	}
	if c.EmailAccounts == nil {
		c.EmailAccounts = []EmailAccountOption{}
	}
	return c
}

func normalizeMode(m Mode) (Mode, error) {
	switch m {
	case "":
		return ModeList, nil
	case ModeList, ModeNotify, ModeSummarize:
		return m, nil
	}
	return "", fmt.Errorf("%w: mode", ErrInvalidInput)
}

func (s *Service) rememberPreview(r resolved) {
	if r.AvatarURL == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	for id, p := range s.previews {
		if now.Sub(p.at) > previewTTL {
			delete(s.previews, id)
		}
	}
	if len(s.previews) >= 64 {
		clear(s.previews)
	}
	s.previews[r.ID] = preview{avatarURL: r.AvatarURL, at: now}
}

func (s *Service) previewAvatar(id string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p, ok := s.previews[id]; ok && s.now().Sub(p.at) <= previewTTL {
		return p.avatarURL
	}
	return ""
}

func (s *Service) State(ctx context.Context) (State, error) {
	if err := s.checkEnabled(); err != nil {
		return State{}, err
	}
	channels, err := s.store.Channels(ctx)
	if err != nil {
		return State{}, err
	}
	settings, err := s.loadSettings(ctx)
	if err != nil {
		return State{}, err
	}
	counts, err := s.store.Counts(ctx)
	if err != nil {
		return State{}, err
	}
	pause, err := s.store.Pause(ctx)
	if err != nil {
		return State{}, err
	}
	if pause != nil && !s.now().Before(pause.Until) {
		pause = nil
	}
	today, err := s.store.SummariesToday(ctx, s.now())
	if err != nil {
		return State{}, err
	}
	return State{Channels: channels, Settings: settings, Capabilities: s.capabilities(ctx), Counts: counts, Pause: pause, ReadOnly: s.opts.Policy().ReadOnly, SummariesToday: today}, nil
}

func (s *Service) Videos(ctx context.Context, q VideoQuery) (VideoPage, error) {
	if err := s.checkEnabled(); err != nil {
		return VideoPage{}, err
	}
	if q.Filter == "" {
		q.Filter = "new"
	}
	if (q.Filter != "new" && q.Filter != "all") || (q.ChannelID != "" && !ValidChannelID(q.ChannelID)) {
		return VideoPage{}, fmt.Errorf("%w: video query", ErrInvalidInput)
	}
	if q.Limit <= 0 {
		q.Limit = 50
	}
	q.Limit = min(q.Limit, 200)
	return s.store.Videos(ctx, q)
}

func (s *Service) Video(ctx context.Context, id string) (Video, error) {
	if err := s.checkEnabled(); err != nil {
		return Video{}, err
	}
	if !ValidVideoID(id) {
		return Video{}, fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	return s.store.Video(ctx, id)
}

// resolve runs the resolver under the service-wide gate (two at a time); when both slots are busy it
// answers ErrResolveBusy at once instead of queueing page, feed and yt-dlp work.
func (s *Service) resolve(ctx context.Context, input string) (resolved, error) {
	select {
	case s.resolveSem <- struct{}{}:
		defer func() { <-s.resolveSem }()
	default:
		return resolved{}, ErrResolveBusy
	}
	return s.resolver.resolve(ctx, input)
}

func (s *Service) Resolve(ctx context.Context, input string) (ChannelPreview, error) {
	if err := s.checkEnabled(); err != nil {
		return ChannelPreview{}, err
	}
	r, err := s.resolve(ctx, input)
	if err != nil {
		return ChannelPreview{}, err
	}
	exists, err := s.store.ChannelExists(ctx, r.ID)
	if err != nil {
		return ChannelPreview{}, err
	}
	s.rememberPreview(r)
	return ChannelPreview{ID: r.ID, Title: r.Title, Handle: r.Handle, HasAvatar: r.AvatarURL != "", Exists: exists}, nil
}

func (s *Service) AddChannel(ctx context.Context, req AddChannelRequest) (Channel, error) {
	if err := s.checkWrite(); err != nil {
		return Channel{}, err
	}
	mode, err := normalizeMode(req.Mode)
	if err != nil {
		return Channel{}, err
	}
	if n, err := s.store.CountChannels(ctx); err != nil {
		return Channel{}, err
	} else if n >= maxChannels {
		return Channel{}, fmt.Errorf("%w: at most %d channels", ErrTooLarge, maxChannels)
	}
	r, err := s.resolve(ctx, req.Input)
	if err != nil {
		return Channel{}, err
	}
	now := s.now()
	ch := Channel{ID: r.ID, Title: r.Title, Handle: r.Handle, Mode: mode, IncludeShorts: req.IncludeShorts, Status: ChannelPending, NextPollAt: now, CreatedAt: now}
	if err := s.store.InsertChannelCapped(ctx, ch, r.AvatarURL, maxChannels); err != nil {
		return Channel{}, err
	}
	s.poller.kick()
	return s.store.Channel(ctx, r.ID)
}

func (s *Service) ImportTakeout(ctx context.Context, r io.Reader) (ImportResult, error) {
	if err := s.checkWrite(); err != nil {
		return ImportResult{}, err
	}
	res, err := importTakeout(ctx, s.store, r, s.now(), maxChannels)
	if res.Added > 0 {
		s.poller.kick()
	}
	return res, err
}

func (s *Service) UpdateChannel(ctx context.Context, id string, p ChannelPatch) (Channel, error) {
	if err := s.checkWrite(); err != nil {
		return Channel{}, err
	}
	if !ValidChannelID(id) {
		return Channel{}, fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	u := ChannelSettingsUpdate{IncludeShorts: p.IncludeShorts, Paused: p.Paused}
	if p.Mode != nil {
		m, err := normalizeMode(*p.Mode)
		if err != nil {
			return Channel{}, err
		}
		u.Mode = &m
	}
	if err := s.store.UpdateChannelSettings(ctx, id, u, s.now()); err != nil {
		return Channel{}, err
	}
	s.poller.kick()
	return s.store.Channel(ctx, id)
}

func (s *Service) RemoveChannel(ctx context.Context, id string) error {
	if err := s.checkWrite(); err != nil {
		return err
	}
	if !ValidChannelID(id) {
		return fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	ids, err := s.store.DeleteChannel(ctx, id)
	if err != nil {
		return err
	}
	s.thumbs.removeVideos(ids)
	s.thumbs.removeAvatar(id)
	return nil
}

func (s *Service) MarkSeen(ctx context.Context, videoID string) error {
	if err := s.checkWrite(); err != nil {
		return err
	}
	if !ValidVideoID(videoID) {
		return fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	return s.store.MarkSeen(ctx, videoID)
}

func (s *Service) MarkAllSeen(ctx context.Context, channelID string) (int, error) {
	if err := s.checkWrite(); err != nil {
		return 0, err
	}
	if channelID != "" && !ValidChannelID(channelID) {
		return 0, fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	return s.store.MarkAllSeen(ctx, channelID)
}

// manualSummaryCooldown is how long a finished job must rest before it can be summarized again by hand.
const manualSummaryCooldown = 10 * time.Minute

// jobFinishedAt is the base of the manual cooldown: the moment the job reached its terminal state.
// Rows written before the finished_at column existed fall back to their last update.
func jobFinishedAt(j Job) time.Time {
	if !j.FinishedAt.IsZero() {
		return j.FinishedAt
	}
	return j.UpdatedAt
}

// RequestSummary creates or resets a manual job (also replacing a notify delivery row). A job that is
// already running is returned unchanged, a waiting automatic job is pulled forward to now, and a job
// that finished less than manualSummaryCooldown ago answers ErrRateLimited. At most
// ManualSummaryDailyLimit requests are queued per local day (ErrManualLimit afterwards); the check,
// the job and the counter share one transaction.
func (s *Service) RequestSummary(ctx context.Context, videoID string) (Job, error) {
	if err := s.checkWrite(); err != nil {
		return Job{}, err
	}
	if !ValidVideoID(videoID) {
		return Job{}, fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	v, err := s.store.Video(ctx, videoID)
	if err != nil {
		return Job{}, err
	}
	now := s.now()
	job := Job{VideoID: videoID, State: JobQueued, Manual: true, NextRunAt: now, CreatedAt: now, UpdatedAt: now}
	pullForward := false
	if v.Job != nil {
		if !v.Job.CreatedAt.IsZero() {
			job.CreatedAt = v.Job.CreatedAt
		}
		switch v.Job.State {
		case JobQueued:
			if !v.Job.NextRunAt.After(now) {
				return *v.Job, nil // already due: no reset, no extra work
			}
			// A waiting automatic job (SummaryDelay, a transcript retry, a premiere re-check) is pulled
			// forward to now and keeps the progress it already made.
			job.Attempts, job.CaptionTries = v.Job.Attempts, v.Job.CaptionTries
			pullForward = true
		case JobTranscript, JobSummarizing:
			return *v.Job, nil // already in the pipeline: no reset, no extra work
		default:
			// notify delivery rows are no summary: they reset to a manual job right away
			if v.Job.Source != SourceNotify && now.Sub(jobFinishedAt(*v.Job)) < manualSummaryCooldown {
				return Job{}, ErrRateLimited // repeated manual runs would bypass the daily cap
			}
		}
	}
	stored, queued, err := s.store.QueueManualSummary(ctx, job, now, ManualSummaryDailyLimit, pullForward)
	if err != nil {
		return Job{}, err
	}
	if !queued {
		return stored, nil // a parallel request got there first: nothing written, nothing counted
	}
	s.wakeWorker()
	return stored, nil
}

func (s *Service) CheckNow(ctx context.Context) (int, error) {
	if err := s.checkWrite(); err != nil {
		return 0, err
	}
	n, err := s.store.MakeAllDue(ctx, s.now())
	if err == nil {
		s.poller.kick()
	}
	return n, err
}

func (s *Service) Settings(ctx context.Context) (Settings, error) {
	if err := s.checkEnabled(); err != nil {
		return Settings{}, err
	}
	return s.loadSettings(ctx)
}

func (s *Service) UpdateSettings(ctx context.Context, in Settings) (Settings, error) {
	if err := s.checkWrite(); err != nil {
		return Settings{}, err
	}
	def := defaultSettings(s.opts.DefaultLanguage())
	if in.SummaryLanguage == "" {
		in.SummaryLanguage = def.SummaryLanguage
	}
	if in.SummaryLength == "" {
		in.SummaryLength = def.SummaryLength
	}
	if in.Model == "" {
		in.Model = def.Model
	}
	invalid := fmt.Errorf("%w: settings", ErrInvalidInput)
	if !slices.Contains(SupportedLanguages, in.SummaryLanguage) || !validLength(in.SummaryLength) || (in.Model != "main" && in.Model != "helper") || !slices.Contains(deliveryChannels, in.DeliveryChannel) {
		return Settings{}, invalid
	}
	if in.DeliveryChannel != "" {
		caps := s.capabilities(ctx)
		if !slices.Contains(caps.DeliveryChannels, in.DeliveryChannel) {
			return Settings{}, invalid
		}
		if in.DeliveryChannel == "email" {
			to := strings.TrimSpace(in.EmailTo)
			addr, err := mail.ParseAddress(to)
			if err != nil || addr.Address != to || len(to) > 254 || !slices.ContainsFunc(caps.EmailAccounts, func(a EmailAccountOption) bool { return a.ID == in.EmailAccountID }) {
				return Settings{}, invalid
			}
			in.EmailTo = to
		}
	}
	out := clampSettings(in, def)
	if err := s.store.SaveSettings(ctx, out); err != nil {
		return Settings{}, err
	}
	return out, nil
}

func (s *Service) Thumbnail(ctx context.Context, videoID string) ([]byte, string, error) {
	if err := s.checkEnabled(); err != nil {
		return nil, "", err
	}
	if !ValidVideoID(videoID) {
		return nil, "", fmt.Errorf("%w: video id", ErrInvalidInput)
	}
	if _, err := s.store.Video(ctx, videoID); err != nil {
		return nil, "", err
	}
	return s.thumbs.get(ctx, s.thumbs.videoFile(videoID), thumbURL(videoID))
}

func (s *Service) Avatar(ctx context.Context, channelID string) ([]byte, string, error) {
	if err := s.checkEnabled(); err != nil {
		return nil, "", err
	}
	if !ValidChannelID(channelID) {
		return nil, "", fmt.Errorf("%w: channel id", ErrInvalidInput)
	}
	src, err := s.store.AvatarURL(ctx, channelID)
	file := s.thumbs.avatarFile(channelID)
	if errors.Is(err, ErrNotFound) {
		src, file, err = s.previewAvatar(channelID), "", nil
	}
	if err != nil {
		return nil, "", err
	}
	if src == "" {
		return nil, "", ErrNotFound
	}
	return s.thumbs.get(ctx, file, src)
}
