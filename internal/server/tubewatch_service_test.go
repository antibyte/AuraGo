package server

import (
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"aurago/internal/config"
)

func TestTubeWatchInitAndCapabilities(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	s := &Server{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.initTubeWatch(ctx)
	if s.tubeWatchService() == nil {
		t.Fatal("initTubeWatch published no service")
	}
	if _, err := os.Stat(filepath.Join(cfg.Directories.DataDir, config.TubeWatchDBFilename)); err != nil {
		t.Fatalf("tubewatch.db: %v", err)
	}
	s.closeTubeWatch()
	if s.tubeWatchService() != nil {
		t.Fatal("closeTubeWatch left the service published")
	}
	none := &Server{Cfg: &config.Config{}}
	none.initTubeWatch(context.Background())
	if none.tubeWatchService() != nil {
		t.Fatal("TubeWatch started without Virtual Desktop")
	}

	// The capability list must match what the chain and the senders really do: speech-to-text needs
	// yt-dlp and a writable video_download section, WhatsApp needs a linked owner.
	c := &config.Config{}
	c.Telegram.UserID, c.Telegram.BotToken = 1, "token"
	c.YepAPI.Enabled, c.YepAPI.YouTube.Enabled = true, true
	c.WhatsApp.Enabled = true // enabled but not linked: the channel must stay out of the list
	c.Tools.VideoDownload.Mode, c.Tools.VideoDownload.AllowTranscribe = "native", true
	c.Tools.VideoDownload.YtDlpPath = filepath.Join(t.TempDir(), "no-yt-dlp")
	c.Whisper.Provider = "openai"
	c.EmailAccounts = []config.EmailAccount{{ID: "mail", Name: "Mail", SMTPHost: "smtp.example.org"}, {ID: "off", Disabled: true, SMTPHost: "x"}}
	caps := s.tubeWatchCapabilities(ctx, c)
	if !caps.YepAPI || caps.STT || caps.YtDlp || caps.HelperLLM || !slices.Equal(caps.DeliveryChannels, []string{"telegram", "email"}) || len(caps.EmailAccounts) != 1 {
		t.Fatalf("capabilities without yt-dlp = %+v", caps)
	}
	c.Tools.VideoDownload.YtDlpPath = filepath.Join(t.TempDir(), "yt-dlp")
	if err := os.WriteFile(c.Tools.VideoDownload.YtDlpPath, []byte("#!/bin/sh\n"), 0o700); err != nil {
		t.Fatal(err)
	}
	if caps = s.tubeWatchCapabilities(ctx, c); !caps.YtDlp || !caps.STT {
		t.Fatalf("capabilities with yt-dlp = %+v", caps)
	}
	c.Tools.VideoDownload.ReadOnly = true
	if caps = s.tubeWatchCapabilities(ctx, c); caps.STT {
		t.Fatalf("a read-only video download section still offers speech-to-text: %+v", caps)
	}
}

// TestTubeWatchFollowsTheDesktopSwitch covers the runtime toggle: switching the Virtual Desktop on
// starts the service without a restart, switching it off closes it and empties the field.
func TestTubeWatchFollowsTheDesktopSwitch(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	s := &Server{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.integrationCtx = ctx

	s.syncTubeWatch(cfg) // desktop off: nothing starts
	if s.tubeWatchService() != nil {
		t.Fatal("TubeWatch started with the Virtual Desktop off")
	}
	cfg.VirtualDesktop.Enabled = true
	s.syncTubeWatch(cfg)
	svc := s.tubeWatchService()
	if svc == nil {
		t.Fatal("switching the desktop on did not start TubeWatch")
	}
	s.syncTubeWatch(cfg) // already running: no second service
	if s.tubeWatchService() != svc {
		t.Fatal("syncTubeWatch replaced a running service")
	}
	cfg.VirtualDesktop.Enabled = false
	s.syncTubeWatch(cfg)
	if s.tubeWatchService() != nil {
		t.Fatal("switching the desktop off left the service running")
	}
	if _, err := svc.State(context.Background()); err == nil {
		t.Fatal("the closed service still answers")
	}
}
