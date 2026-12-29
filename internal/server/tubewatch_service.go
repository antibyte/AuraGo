package server

import (
	"context"
	"log/slog"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	"aurago/internal/tools"
	"aurago/internal/tubewatch"
)

// tubeWatchService returns the running service, or nil when TubeWatch is off.
func (s *Server) tubeWatchService() *tubewatch.Service {
	if s == nil {
		return nil
	}
	s.tubeWatchMu.RLock()
	defer s.tubeWatchMu.RUnlock()
	return s.TubeWatch
}

func (s *Server) setTubeWatchService(svc *tubewatch.Service) {
	s.tubeWatchMu.Lock()
	s.TubeWatch = svc
	s.tubeWatchMu.Unlock()
}

// initTubeWatch opens <data_dir>/tubewatch.db and starts the poller on the server lifetime context. Callers
// hold the lifecycle lock (startTubeWatch, applyTubeWatchState).
func (s *Server) initTubeWatch(ctx context.Context) {
	if s == nil || ctx.Err() != nil {
		return
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return
	}
	logger := s.Logger
	if logger == nil {
		logger = slog.Default()
	}
	path := config.SQLiteArchivePaths(cfg)[config.SQLiteArchivePrefix+"tubewatch.db"]
	if path == "" {
		logger.Warn("[TubeWatch] No data directory configured; TubeWatch stays unavailable")
		return
	}
	opts := tubewatch.Options{
		Path:     path,
		ThumbDir: filepath.Join(cfg.Directories.DataDir, "tubewatch", "thumbs"),
		Policy:   s.tubeWatchPolicy,
		ResolveFallback: func(ctx context.Context, videoURL string) (string, error) {
			return tools.YtDlpChannelID(ctx, s.ConfigSnapshot(), videoURL, logger)
		},
		Capabilities: func(ctx context.Context) tubewatch.Capabilities {
			return s.tubeWatchCapabilities(ctx, s.ConfigSnapshot())
		},
		DefaultLanguage: func() string {
			if c := s.ConfigSnapshot(); c != nil {
				return i18n.NormalizeLang(c.Server.UILanguage)
			}
			return "en"
		},
		Notify: s.notifyTubeWatch,
		Logger: logger,
	}
	s.tubeWatchPipeline(&opts)
	service, err := tubewatch.New(opts)
	if err != nil {
		logger.Error("[TubeWatch] Initialization failed", "error", err)
		return
	}
	service.Start(ctx)
	s.setTubeWatchService(service)
	publishTubeWatchTool(service)
}

// tubeWatchLifecycle serialises the start and stop work of the TubeWatch service. That work must never run
// under CfgMu: opening the store (migration backup) and Close() waiting for poller and worker can take
// minutes, and every config reader would wait with it.
type tubeWatchLifecycle struct {
	mu      sync.Mutex      // guards want, gen, applied, closed and ctx
	want    bool            // the newest requested state: Virtual Desktop on or off
	gen     uint64          // counts the requests; the newest one wins
	applied uint64          // the request the last start or stop answered
	closed  bool            // the server is shutting down
	ctx     context.Context // the server lifetime, registered once by startTubeWatch
	apply   sync.Mutex      // one start or stop at a time
}

// startTubeWatch registers the server lifetime and starts the service once under the lifecycle lock, so a
// config publication that arrives while the server is still coming up cannot start a second service.
func (s *Server) startTubeWatch(ctx context.Context) {
	if s == nil || ctx == nil || ctx.Err() != nil {
		return
	}
	s.tubeWatchLife.mu.Lock()
	closed := s.tubeWatchLife.closed
	if !closed {
		s.tubeWatchLife.ctx = ctx
	}
	s.tubeWatchLife.mu.Unlock()
	if closed {
		return
	}
	s.tubeWatchLife.apply.Lock()
	defer s.tubeWatchLife.apply.Unlock()
	if s.tubeWatchService() != nil {
		return
	}
	s.initTubeWatch(ctx)
}

// closeTubeWatch withdraws the agent tool, stops poller and worker and closes the store. It ends the
// lifecycle: no later config publication starts the service again, and a start or stop that is still
// running finishes first.
func (s *Server) closeTubeWatch() {
	if s == nil {
		return
	}
	s.tubeWatchLife.mu.Lock()
	s.tubeWatchLife.closed = true
	s.tubeWatchLife.mu.Unlock()
	s.tubeWatchLife.apply.Lock()
	defer s.tubeWatchLife.apply.Unlock()
	s.closeTubeWatchLocked()
}

// closeTubeWatchLocked closes the published service; callers hold tubeWatchLife.apply.
func (s *Server) closeTubeWatchLocked() {
	if svc := s.tubeWatchService(); svc != nil {
		// Clear first so no new request or tool call reaches a closing store.
		s.setTubeWatchService(nil)
		withdrawTubeWatchTool(svc)
		if err := svc.Close(); err != nil && s.Logger != nil {
			s.Logger.Warn("[TubeWatch] Store did not close cleanly", "error", err)
		}
	}
}

// syncTubeWatch follows the Virtual Desktop switch at runtime: it starts the service when the desktop was
// switched on and closes it when it was switched off, so the app does not need a restart. Callers hold
// CfgMu, so only the request is recorded here; applyTubeWatchState does the start and stop work outside
// that lock, and the newest request wins.
func (s *Server) syncTubeWatch(cfg *config.Config) {
	if s == nil || cfg == nil {
		return
	}
	s.tubeWatchLife.mu.Lock()
	if s.tubeWatchLife.closed {
		s.tubeWatchLife.mu.Unlock()
		return
	}
	s.tubeWatchLife.want = cfg.VirtualDesktop.Enabled
	s.tubeWatchLife.gen++
	s.tubeWatchLife.mu.Unlock()
	go s.applyTubeWatchState()
}

// applyTubeWatchState applies the newest requested state, one start or stop at a time. It reads the request
// again under the apply lock, so a burst of config publications ends in the state the last one asked for.
// The lifetime comes from startTubeWatch, so no request reads integrationCtx while the server sets it.
func (s *Server) applyTubeWatchState() {
	s.tubeWatchLife.apply.Lock()
	defer s.tubeWatchLife.apply.Unlock()
	s.tubeWatchLife.mu.Lock()
	gen, want, closed, ctx := s.tubeWatchLife.gen, s.tubeWatchLife.want, s.tubeWatchLife.closed, s.tubeWatchLife.ctx
	s.tubeWatchLife.mu.Unlock()
	if !closed {
		if want {
			if ctx != nil && ctx.Err() == nil && s.tubeWatchService() == nil {
				s.initTubeWatch(ctx)
			}
		} else {
			s.closeTubeWatchLocked()
		}
	}
	s.tubeWatchLife.mu.Lock()
	s.tubeWatchLife.applied = gen
	s.tubeWatchLife.mu.Unlock()
}

// tubeWatchNow is the service clock, so the caption freshness window follows the injected clock in
// tests instead of wall time.
func (s *Server) tubeWatchNow() time.Time {
	if svc := s.tubeWatchService(); svc != nil {
		return svc.Now()
	}
	return time.Now()
}

func (s *Server) tubeWatchPolicy() tubewatch.Policy {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return tubewatch.Policy{}
	}
	return tubewatch.Policy{Enabled: cfg.VirtualDesktop.Enabled, ReadOnly: cfg.VirtualDesktop.ReadOnly}
}

// notifyTubeWatch is the Desktop notification-center sink, shaped like notifyDetective.
func (s *Server) notifyTubeWatch(ctx context.Context, n tubewatch.Notification) {
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return
	}
	if ctx.Err() == nil && s.MissionManagerV2 != nil && cfg.Flows.Enabled && cfg.VirtualDesktop.AllowAgentControl && cfg.Tools.VirtualDesktop.Enabled && (n.Kind == "new_video" || n.Kind == "summary_ready") {
		s.MissionManagerV2.NotifyFlowAppEvent("tubewatch_"+n.Kind, n.ChannelID, n.VideoID, 0, map[string]string{"channel_id": n.ChannelID, "video_id": n.VideoID})
	}
	s.DesktopMu.Lock()
	hub := s.DesktopHub
	s.DesktopMu.Unlock()
	broadcastDesktopEvent(s, hub, desktop.Event{Type: "notification", Payload: map[string]any{
		"title": n.Title, "message": n.Body, "type": "info", "appId": "tubewatch",
		"context": map[string]any{"kind": n.Kind, "video_id": n.VideoID, "channel_id": n.ChannelID},
	}, CreatedAt: time.Now().UTC()})
}

// twSTTReady, twNtfyReady and twPushoverReady are the predicates the transcript chain and the senders
// themselves use, so the settings dialog shows what will really happen instead of a looser guess. The yt-dlp
// probe is passed in: the caller asks for it once, not once per predicate.
func twSTTReady(cfg *config.Config, ytDlp bool) bool {
	return cfg != nil && cfg.Tools.VideoDownload.AllowTranscribe && !cfg.Tools.VideoDownload.ReadOnly &&
		(config.IsNano(cfg.Whisper.Mode) && cfg.LocalASR.Enabled || !config.IsNano(cfg.Whisper.Mode) && (strings.TrimSpace(cfg.Whisper.BaseURL) != "" || strings.TrimSpace(cfg.Whisper.Provider) != "")) &&
		ytDlp
}

func twNtfyReady(cfg *config.Config) bool {
	return cfg != nil && cfg.Notifications.Ntfy.Enabled && cfg.Notifications.Ntfy.Topic != ""
}

func twPushoverReady(cfg *config.Config) bool {
	return cfg != nil && cfg.Notifications.Pushover.Enabled && cfg.Notifications.Pushover.UserKey != "" && cfg.Notifications.Pushover.AppToken != ""
}
func (s *Server) tubeWatchCapabilities(ctx context.Context, cfg *config.Config) tubewatch.Capabilities {
	caps := tubewatch.Capabilities{DeliveryChannels: []string{}, EmailAccounts: []tubewatch.EmailAccountOption{}}
	if cfg == nil {
		return caps
	}
	// One yt-dlp/Docker probe answers both capabilities; the chain probes again when it really fetches.
	ytDlp := tools.YtDlpAvailable(ctx, cfg)
	caps.YtDlp = ytDlp
	caps.YepAPI = s.twYepReady(cfg)
	caps.STT = twSTTReady(cfg, ytDlp)
	caps.HelperLLM = llm.IsHelperLLMAvailable(cfg)
	add := func(ok bool, name string) {
		if ok {
			caps.DeliveryChannels = append(caps.DeliveryChannels, name)
		}
	}
	add(!cfg.Telegram.ReadOnly && personAlertTelegramReady(cfg), "telegram") // exactly like the send path
	add(personAlertDiscordReady(cfg), "discord")
	add(s.whatsAppOwnerReady(cfg), "whatsapp") // needs a linked owner, exactly like the send path
	add(twNtfyReady(cfg), "ntfy")
	add(twPushoverReady(cfg), "pushover")
	for _, a := range cfg.EmailAccounts {
		// The send path refuses an account without a port or without credentials, so the list must not offer it.
		if _, err := s.newspaperEmailAccountIn(cfg, a.ID); err != nil {
			continue
		}
		caps.EmailAccounts = append(caps.EmailAccounts, tubewatch.EmailAccountOption{ID: a.ID, Label: a.Name})
	}
	if cfg.AgentMail.Enabled && !cfg.AgentMail.ReadOnly && cfg.AgentMail.APIKey != "" && cfg.AgentMail.InboxID != "" {
		caps.EmailAccounts = append(caps.EmailAccounts, tubewatch.EmailAccountOption{ID: "agentmail", Label: "AgentMail"})
	}
	add(len(caps.EmailAccounts) > 0, "email")
	return caps
}
