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
	if s.TubeWatch == nil {
		t.Fatal("initTubeWatch published no service")
	}
	if _, err := os.Stat(filepath.Join(cfg.Directories.DataDir, config.TubeWatchDBFilename)); err != nil {
		t.Fatalf("tubewatch.db: %v", err)
	}
	s.closeTubeWatch()
	none := &Server{Cfg: &config.Config{}}
	none.initTubeWatch(context.Background())
	if none.TubeWatch != nil {
		t.Fatal("TubeWatch started without Virtual Desktop")
	}
	c := &config.Config{}
	c.Telegram.UserID, c.Telegram.BotToken = 1, "token"
	c.YepAPI.Enabled, c.YepAPI.YouTube.Enabled = true, true
	c.Tools.VideoDownload.AllowTranscribe, c.Whisper.Provider = true, "openai"
	c.EmailAccounts = []config.EmailAccount{{ID: "mail", Name: "Mail", SMTPHost: "smtp.example.org"}, {ID: "off", Disabled: true, SMTPHost: "x"}}
	caps := tubeWatchCapabilities(c)
	if !caps.YepAPI || !caps.STT || caps.YtDlp || caps.HelperLLM || !slices.Equal(caps.DeliveryChannels, []string{"telegram", "email"}) || len(caps.EmailAccounts) != 1 {
		t.Fatalf("capabilities = %+v", caps)
	}
}
