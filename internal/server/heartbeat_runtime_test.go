package server

import (
	"log/slog"
	"testing"

	"aurago/internal/config"
	"aurago/internal/security"
)

func TestHeartbeatUsesTheCurrentConfigAndGuardian(t *testing.T) {
	first, firstGuardian := &config.Config{}, &security.LLMGuardian{}
	s := &Server{Cfg: first, Logger: slog.Default(), LLMGuardian: firstGuardian}
	s.initConfigSnapshot()

	before := s.buildHeartbeatRunConfig()
	if before.Config != s.ConfigSnapshot() || before.LLMGuardian != firstGuardian {
		t.Fatal("first wake-up does not use the current config and guardian")
	}

	next, nextGuardian := &config.Config{}, &security.LLMGuardian{}
	s.replaceConfigSnapshot(next)
	s.replaceLLMGuardian(nextGuardian)

	after := s.buildHeartbeatRunConfig()
	if after.Config != next || after.LLMGuardian != nextGuardian {
		t.Fatal("wake-up after a save still uses the old config or guardian")
	}
	if after.SessionID != "heartbeat" || after.MessageSource != "heartbeat" {
		t.Fatalf("session = %q, message source = %q", after.SessionID, after.MessageSource)
	}
}
