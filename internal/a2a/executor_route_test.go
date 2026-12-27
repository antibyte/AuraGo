package a2a

import (
	"io"
	"log/slog"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

func TestBuildLLMClientUsesA2AProviderRoute(t *testing.T) {
	cfg := &config.Config{}
	cfg.Providers = []config.ProviderEntry{
		{ID: "main", Type: "openai", BaseURL: "https://main.example/v1", Model: "main-model", ContextWindow: 128000},
		{ID: "a2a-local", Type: "ollama", BaseURL: "http://localhost:11434/v1", Model: "a2a-model", ContextWindow: 8192, MaxOutputTokens: 2048},
	}
	cfg.LLM.Provider = "main"
	cfg.LLM.ProviderType = "openai"
	cfg.LLM.BaseURL = "https://main.example/v1"
	cfg.LLM.Model = "main-model"
	cfg.A2A.LLM.Provider = "a2a-local"
	cfg.A2A.LLM.ProviderType = "ollama"
	cfg.A2A.LLM.BaseURL = "http://localhost:11434/v1"
	cfg.A2A.LLM.Model = "a2a-model"

	executor := NewExecutor(&ExecutorDeps{Config: staticConfig(cfg), Logger: slog.New(slog.NewTextHandler(io.Discard, nil))})
	client := executor.buildLLMClient(cfg)
	manager, ok := client.(*llm.FailoverManager)
	if !ok {
		t.Fatalf("client type = %T, want *llm.FailoverManager", client)
	}
	defer manager.Stop()
	routes := manager.CandidateRoutes(openai.ChatCompletionRequest{Model: "a2a-model"})
	if len(routes) != 1 {
		t.Fatalf("routes = %d, want 1", len(routes))
	}
	if routes[0].ProviderID != "a2a-local" || routes[0].ProviderType != "ollama" || routes[0].ContextWindowOverride != 8192 {
		t.Fatalf("A2A route = %+v", routes[0])
	}
}

func TestBuildLLMClientRetainsInheritedMainProviderIdentity(t *testing.T) {
	cfg := &config.Config{}
	cfg.Providers = []config.ProviderEntry{{
		ID: "main", Type: "openai", BaseURL: "https://main.example/v1", Model: "main-model", ContextWindow: 64000,
	}}
	cfg.LLM.Provider = "main"
	cfg.LLM.ProviderType = "openai"
	cfg.LLM.BaseURL = "https://main.example/v1"
	cfg.LLM.Model = "main-model"
	cfg.A2A.LLM.ProviderType = cfg.LLM.ProviderType
	cfg.A2A.LLM.BaseURL = cfg.LLM.BaseURL
	cfg.A2A.LLM.Model = cfg.LLM.Model

	executor := NewExecutor(&ExecutorDeps{Config: staticConfig(cfg), Logger: slog.New(slog.NewTextHandler(io.Discard, nil))})
	manager := executor.buildLLMClient(cfg).(*llm.FailoverManager)
	defer manager.Stop()
	routes := manager.CandidateRoutes(openai.ChatCompletionRequest{Model: cfg.A2A.LLM.Model})
	if len(routes) != 1 || routes[0].ProviderID != "main" || routes[0].ContextWindowOverride != 64000 {
		t.Fatalf("inherited A2A route = %+v", routes)
	}
}

func TestPeerTasksUseTheCurrentConfig(t *testing.T) {
	peerConfig := func(model string, allowShell bool) *config.Config {
		cfg := &config.Config{}
		cfg.LLM.ProviderType = "openai"
		cfg.LLM.BaseURL = "https://main.example/v1"
		cfg.LLM.Model = "main-model"
		cfg.A2A.LLM.ProviderType = "openai"
		cfg.A2A.LLM.BaseURL = "https://peer.example/v1"
		cfg.A2A.LLM.Model = model
		cfg.Agent.AllowShell = allowShell
		return cfg
	}
	current := peerConfig("first-model", true)
	var tracker *budget.Tracker
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	executor := NewExecutor(&ExecutorDeps{
		Config: func() *config.Config { return current },
		Budget: func() *budget.Tracker { return tracker },
		Logger: logger,
	})
	build := func() (openai.ChatCompletionRequest, agent.RunConfig) {
		req, run := executor.buildRun(logger, "a2a-task-1", "task")
		if manager, ok := run.LLMClient.(*llm.FailoverManager); ok {
			t.Cleanup(manager.Stop)
		}
		return req, run
	}

	req, run := build()
	if req.Model != "first-model" || run.Config.LLM.Model != "first-model" || !run.Config.Agent.AllowShell || run.BudgetTracker != nil {
		t.Fatalf("first task: request model %q, run model %q, shell %v, tracker %v", req.Model, run.Config.LLM.Model, run.Config.Agent.AllowShell, run.BudgetTracker)
	}

	current = peerConfig("second-model", false)
	tracker = &budget.Tracker{}
	req, run = build()
	if req.Model != "second-model" || run.Config.LLM.Model != "second-model" {
		t.Errorf("request model %q, run model %q, want second-model", req.Model, run.Config.LLM.Model)
	}
	if run.Config.Agent.AllowShell {
		t.Error("the run keeps the revoked shell permission")
	}
	if run.BudgetTracker != tracker {
		t.Error("the run does not use the current budget tracker")
	}
}
