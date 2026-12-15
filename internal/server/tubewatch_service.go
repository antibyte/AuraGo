package server

import (
	"context"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	"aurago/internal/tools"
	"aurago/internal/tubewatch"
)

// initTubeWatch opens <data_dir>/tubewatch.db and starts the poller on the server lifetime context.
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
		Capabilities: func(context.Context) tubewatch.Capabilities { return tubeWatchCapabilities(s.ConfigSnapshot()) },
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
	s.TubeWatch = service
	publishTubeWatchTool(s.TubeWatch)
}

func (s *Server) closeTubeWatch() {
	if s == nil || s.TubeWatch == nil {
		return
	}
	// Withdraw first so no tool call reaches a closing store.
	withdrawTubeWatchTool(s.TubeWatch)
	if err := s.TubeWatch.Close(); err != nil && s.Logger != nil {
		s.Logger.Warn("[TubeWatch] Store did not close cleanly", "error", err)
	}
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

func tubeWatchYtDlpAvailable(cfg *config.Config) bool {
	vd := cfg.Tools.VideoDownload
	if !vd.Enabled {
		return false
	}
	if !strings.EqualFold(strings.TrimSpace(vd.Mode), "native") {
		return cfg.Docker.Enabled
	}
	if p := strings.TrimSpace(vd.YtDlpPath); p != "" {
		_, err := os.Stat(p)
		return err == nil
	}
	_, err := exec.LookPath("yt-dlp")
	return err == nil
}

func tubeWatchCapabilities(cfg *config.Config) tubewatch.Capabilities {
	caps := tubewatch.Capabilities{DeliveryChannels: []string{}, EmailAccounts: []tubewatch.EmailAccountOption{}}
	if cfg == nil {
		return caps
	}
	caps.YtDlp = tubeWatchYtDlpAvailable(cfg)
	caps.YepAPI = cfg.YepAPI.Enabled && cfg.YepAPI.YouTube.Enabled
	caps.STT = cfg.Tools.VideoDownload.AllowTranscribe && (config.IsNano(cfg.Whisper.Mode) && cfg.LocalASR.Enabled || !config.IsNano(cfg.Whisper.Mode) && (strings.TrimSpace(cfg.Whisper.Provider) != ""))
	caps.HelperLLM = llm.IsHelperLLMAvailable(cfg)
	add := func(ok bool, name string) {
		if ok {
			caps.DeliveryChannels = append(caps.DeliveryChannels, name)
		}
	}
	add(!cfg.Telegram.ReadOnly && cfg.Telegram.UserID != 0 && cfg.Telegram.BotToken != "", "telegram")
	add(cfg.Discord.Enabled && !cfg.Discord.ReadOnly && cfg.Discord.DefaultChannelID != "", "discord")
	add(cfg.WhatsApp.Enabled && !cfg.WhatsApp.ReadOnly, "whatsapp")
	add(cfg.Notifications.Ntfy.Enabled && cfg.Notifications.Ntfy.Topic != "", "ntfy")
	add(cfg.Notifications.Pushover.Enabled && cfg.Notifications.Pushover.UserKey != "" && cfg.Notifications.Pushover.AppToken != "", "pushover")
	for _, a := range cfg.EmailAccounts {
		if !a.Disabled && !a.ReadOnly && a.SMTPHost != "" {
			caps.EmailAccounts = append(caps.EmailAccounts, tubewatch.EmailAccountOption{ID: a.ID, Label: a.Name})
		}
	}
	if cfg.AgentMail.Enabled && !cfg.AgentMail.ReadOnly && cfg.AgentMail.APIKey != "" && cfg.AgentMail.InboxID != "" {
		caps.EmailAccounts = append(caps.EmailAccounts, tubewatch.EmailAccountOption{ID: "agentmail", Label: "AgentMail"})
	}
	add(len(caps.EmailAccounts) > 0, "email")
	return caps
}
