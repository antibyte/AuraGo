package server

import (
	"aurago/internal/agent"
	"aurago/internal/tools"
)

// buildHeartbeatRunConfig returns the run configuration for one heartbeat wake-up
// from the server's current settings and services.
func (s *Server) buildHeartbeatRunConfig() agent.RunConfig {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	cfg := s.ConfigSnapshot()
	run := agent.RunConfig{
		Config:             cfg,
		Logger:             s.Logger,
		LLMClient:          s.LLMClient,
		ShortTermMem:       s.ShortTermMem,
		HistoryManager:     s.HistoryManager,
		LongTermMem:        s.currentLongTermMem(),
		KG:                 s.KG,
		InventoryDB:        s.InventoryDB,
		InvasionDB:         s.InvasionDB,
		CheatsheetDB:       s.CheatsheetDB,
		ImageGalleryDB:     s.ImageGalleryDB,
		MediaRegistryDB:    s.MediaRegistryDB,
		HomepageRegistryDB: s.HomepageRegistryDB,
		ContactsDB:         s.ContactsDB,
		PlannerDB:          s.PlannerDB,
		SQLConnectionsDB:   s.SQLConnectionsDB,
		SQLConnectionPool:  s.SQLConnectionPool,
		RemoteHub:          s.RemoteHub,
		Vault:              s.Vault,
		Registry:           s.Registry,
		Manifest:           tools.NewManifest(cfg.Directories.ToolsDir),
		CronManager:        s.CronManager,
		MissionManagerV2:   s.MissionManagerV2,
		WebhookManager:     s.WebhookManager,
		CoAgentRegistry:    s.CoAgentRegistry,
		BudgetTracker:      s.BudgetTracker,
		LLMGuardian:        s.currentLLMGuardian(),
		WorkspaceSearch:    s.WorkspaceSearch,
		SessionID:          "heartbeat",
		MessageSource:      "heartbeat",
	}
	// Safe under CfgMu.RLock: it reads the config snapshot and never takes CfgMu.
	s.configureRunKnowledge(&run)
	return run
}
