package server

import (
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"aurago/internal/budget"
	"aurago/internal/config"
)

// tubeWatchSettled waits until the newest start or stop request has been applied.
func tubeWatchSettled(t *testing.T, s *Server) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		s.tubeWatchLife.mu.Lock()
		applied, gen := s.tubeWatchLife.applied, s.tubeWatchLife.gen
		s.tubeWatchLife.mu.Unlock()
		if gen > 0 && applied == gen {
			return
		}
		time.Sleep(2 * time.Millisecond)
	}
	t.Fatal("TubeWatch did not apply the newest request")
}

// publishDesktopSwitch publishes a new configuration snapshot with the Virtual Desktop switched on or off,
// the way a config save does. A published snapshot is immutable: the TubeWatch worker reads it without a lock.
func publishDesktopSwitch(s *Server, enabled bool) {
	s.CfgMu.Lock()
	defer s.CfgMu.Unlock()
	next := *s.ConfigSnapshot()
	next.VirtualDesktop.Enabled = enabled
	s.replaceConfigSnapshot(&next)
}

func TestTubeWatchInitAndCapabilities(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	s := &Server{Cfg: cfg, Logger: logger}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.startTubeWatch(ctx)
	if s.tubeWatchService() == nil {
		t.Fatal("startTubeWatch published no service")
	}
	if _, err := os.Stat(filepath.Join(cfg.Directories.DataDir, config.TubeWatchDBFilename)); err != nil {
		t.Fatalf("tubewatch.db: %v", err)
	}
	s.closeTubeWatch()
	if s.tubeWatchService() != nil {
		t.Fatal("closeTubeWatch left the service published")
	}
	none := &Server{Cfg: &config.Config{}}
	none.startTubeWatch(context.Background())
	if none.tubeWatchService() != nil {
		t.Fatal("TubeWatch started without Virtual Desktop")
	}

	// The capability list must match what the chain and the senders really do: speech-to-text needs
	// yt-dlp and a writable video_download section, WhatsApp needs a linked owner, YepAPI needs a key
	// and an unexhausted budget, and an email account needs a port and credentials like the send path.
	c := &config.Config{}
	c.Telegram.UserID, c.Telegram.BotToken = 1, "token"
	c.YepAPI.Enabled, c.YepAPI.YouTube.Enabled = true, true
	c.WhatsApp.Enabled = true // enabled but not linked: the channel must stay out of the list
	c.Tools.VideoDownload.Mode, c.Tools.VideoDownload.AllowTranscribe = "native", true
	c.Tools.VideoDownload.YtDlpPath = filepath.Join(t.TempDir(), "no-yt-dlp")
	c.Whisper.Provider = "openai"
	c.EmailAccounts = []config.EmailAccount{
		{ID: "mail", Name: "Mail", SMTPHost: "smtp.example.org", SMTPPort: 587, Username: "user", Password: "secret"},
		{ID: "off", Disabled: true, SMTPHost: "x", SMTPPort: 587, Username: "user", Password: "secret"},
		{ID: "nocreds", Name: "Ohne Zugangsdaten", SMTPHost: "smtp.example.org", SMTPPort: 587},
	}
	caps := s.tubeWatchCapabilities(ctx, c)
	if caps.YepAPI || caps.STT || caps.YtDlp || caps.HelperLLM || !slices.Equal(caps.DeliveryChannels, []string{"telegram", "email"}) || len(caps.EmailAccounts) != 1 {
		t.Fatalf("capabilities without yt-dlp and without a YepAPI key = %+v", caps)
	}
	c.Providers = []config.ProviderEntry{{ID: "yep", Type: "yepapi", APIKey: "test-key"}}
	if caps = s.tubeWatchCapabilities(ctx, c); !caps.YepAPI {
		t.Fatalf("a YepAPI provider with a key must be offered: %+v", caps)
	}
	budgetCfg := &config.Config{}
	budgetCfg.Budget.Enabled, budgetCfg.Budget.DailyLimitUSD = true, 0.01
	tracker := budget.NewTracker(budgetCfg, logger, t.TempDir())
	t.Cleanup(tracker.Flush)
	tracker.RecordCostForCategory("yepapi", 0.01)
	s.BudgetTracker = tracker
	c.YepAPI.BudgetQuotaPercent = 50
	if caps = s.tubeWatchCapabilities(ctx, c); caps.YepAPI {
		t.Fatalf("an exhausted YepAPI budget must not be offered: %+v", caps)
	}
	s.BudgetTracker = nil
	c.YepAPI.BudgetQuotaPercent = 0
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
	s.startTubeWatch(ctx) // registers the server lifetime; the desktop is still off

	publishDesktopSwitch(s, false) // desktop off: nothing starts
	tubeWatchSettled(t, s)
	if s.tubeWatchService() != nil {
		t.Fatal("TubeWatch started with the Virtual Desktop off")
	}
	publishDesktopSwitch(s, true)
	tubeWatchSettled(t, s)
	svc := s.tubeWatchService()
	if svc == nil {
		t.Fatal("switching the desktop on did not start TubeWatch")
	}
	publishDesktopSwitch(s, true) // already running: no second service
	tubeWatchSettled(t, s)
	if s.tubeWatchService() != svc {
		t.Fatal("syncTubeWatch replaced a running service")
	}
	publishDesktopSwitch(s, false)
	tubeWatchSettled(t, s)
	if s.tubeWatchService() != nil {
		t.Fatal("switching the desktop off left the service running")
	}
	if _, err := svc.State(context.Background()); err == nil {
		t.Fatal("the closed service still answers")
	}
	s.closeTubeWatch()
	publishDesktopSwitch(s, true) // the shutdown already ended the lifecycle
	tubeWatchSettled(t, s)
	if s.tubeWatchService() != nil {
		t.Fatal("a config publication after closeTubeWatch started TubeWatch again")
	}
}

// TestTubeWatchNewestRequestWinsWithoutBlockingTheCaller covers the asynchronous part of the lifecycle: a
// config publication records its request and returns while start or stop work is in flight, and a burst of
// publications ends in the state the last one asked for.
func TestTubeWatchNewestRequestWinsWithoutBlockingTheCaller(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	s := &Server{Cfg: cfg, Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s.startTubeWatch(ctx)
	defer s.closeTubeWatch()

	s.tubeWatchLife.apply.Lock() // a start or stop is in flight
	requests := make(chan struct{})
	go func() {
		publishDesktopSwitch(s, true)
		publishDesktopSwitch(s, false) // the newest request must win over the pending start
		close(requests)
	}()
	select {
	case <-requests:
	case <-time.After(10 * time.Second):
		s.tubeWatchLife.apply.Unlock()
		t.Fatal("the config publication waited for the running start or stop")
	}
	s.tubeWatchLife.apply.Unlock()
	tubeWatchSettled(t, s)
	s.tubeWatchLife.mu.Lock()
	applied, gen := s.tubeWatchLife.applied, s.tubeWatchLife.gen
	s.tubeWatchLife.mu.Unlock()
	if applied != gen || gen != 2 {
		t.Fatalf("applied generation %d of %d; want the newest request", applied, gen)
	}
	if s.tubeWatchService() != nil {
		t.Fatal("the newest request (desktop off) did not win")
	}
}
