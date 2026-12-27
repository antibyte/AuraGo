package a2a

import (
	"context"
	"database/sql"
	"fmt"
	"iter"
	"log/slog"
	"strings"

	"aurago/internal/agent"
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/prompts"
	"aurago/internal/security"
	"aurago/internal/tools"
	"aurago/internal/webhooks"

	"github.com/a2aproject/a2a-go/v2/a2a"
	"github.com/a2aproject/a2a-go/v2/a2asrv"
	"github.com/sashabaranov/go-openai"
)

// ExecutorDeps holds the shared dependencies for the A2A executor.
type ExecutorDeps struct {
	// Config and Budget return the current values. A settings save publishes a new
	// configuration, and peers must not keep revoked permissions, keys or models.
	Config         func() *config.Config
	Budget         func() *budget.Tracker
	Logger         *slog.Logger
	LLMClient      llm.ChatClient
	ShortTermMem   *memory.SQLiteMemory
	LongTermMem    memory.VectorDB
	Vault          *security.Vault
	Guardian       *security.Guardian
	Registry       *tools.ProcessRegistry
	Manifest       *tools.Manifest
	KG             *memory.KnowledgeGraph
	InventoryDB    *sql.DB
	WebhookManager *webhooks.Manager
}

// Executor implements a2asrv.AgentExecutor, bridging A2A requests to AuraGo's agent loop.
type Executor struct {
	deps *ExecutorDeps
}

// NewExecutor creates a new A2A executor.
func NewExecutor(deps *ExecutorDeps) *Executor {
	return &Executor{deps: deps}
}

// Ensure Executor implements a2asrv.AgentExecutor.
var _ a2asrv.AgentExecutor = (*Executor)(nil)

// Execute handles an incoming A2A message by running the AuraGo agent loop.
func (e *Executor) Execute(ctx context.Context, execCtx *a2asrv.ExecutorContext) iter.Seq2[a2a.Event, error] {
	return func(yield func(a2a.Event, error) bool) {
		logger := e.deps.Logger.With("component", "a2a-executor", "task_id", execCtx.TaskID)
		logger.Info("A2A Execute started", "context_id", execCtx.ContextID)

		// Extract text from the incoming message parts
		userIntent := extractTextFromMessage(execCtx.Message)
		if userIntent == "" {
			evt := a2a.NewStatusUpdateEvent(execCtx, a2a.TaskStateFailed,
				a2a.NewMessage(a2a.MessageRoleAgent, a2a.NewTextPart("No text content in message")))
			yield(evt, nil)
			return
		}

		if shouldBlockA2APromptInjection(userIntent, e.deps.Guardian, logger, string(execCtx.TaskID)) {
			msg := a2a.NewMessage(a2a.MessageRoleAgent, a2a.NewTextPart("Message blocked by the security guardian."))
			evt := a2a.NewStatusUpdateEvent(execCtx, a2a.TaskStateFailed, msg)
			yield(evt, nil)
			return
		}
		userText := security.IsolateExternalData(userIntent)

		// Emit working status
		workingEvt := a2a.NewStatusUpdateEvent(execCtx, a2a.TaskStateWorking, nil)
		if !yield(workingEvt, nil) {
			return
		}

		sessionID := fmt.Sprintf("a2a-%s", execCtx.TaskID)
		llmReq, runCfg := e.buildRun(logger, sessionID, userText)

		broker := &agent.NoopBroker{}
		resp, err := agent.ExecuteAgentLoop(ctx, llmReq, runCfg, false, broker)

		if err != nil {
			logger.Error("A2A agent loop failed", "error", err)
			errMsg := a2a.NewMessage(a2a.MessageRoleAgent, a2a.NewTextPart(fmt.Sprintf("Agent error: %v", err)))
			evt := a2a.NewStatusUpdateEvent(execCtx, a2a.TaskStateFailed, errMsg)
			yield(evt, nil)
			return
		}

		// Extract response text
		result := ""
		if len(resp.Choices) > 0 {
			result = resp.Choices[0].Message.Content
		}
		if result == "" {
			result = "Task completed with no output."
		}

		logger.Info("A2A Execute completed", "result_len", len(result))

		// Emit artifact with the response
		artifactEvt := a2a.NewArtifactEvent(execCtx, a2a.NewTextPart(result))
		if !yield(artifactEvt, nil) {
			return
		}

		// Emit completed status
		completedMsg := a2a.NewMessage(a2a.MessageRoleAgent, a2a.NewTextPart(result))
		completedEvt := a2a.NewStatusUpdateEvent(execCtx, a2a.TaskStateCompleted, completedMsg)
		yield(completedEvt, nil)
	}
}

// buildRun builds the request and the agent run of one A2A task from a single
// read of the configuration.
func (e *Executor) buildRun(logger *slog.Logger, sessionID, userText string) (openai.ChatCompletionRequest, agent.RunConfig) {
	cfg := e.deps.Config()

	// A dedicated LLM client for A2A requests (uses the resolved A2A LLM config).
	client := e.buildLLMClient(cfg)
	llmReq, trustedAddenda := buildA2APromptRequest(cfg.A2A.LLM.Model, userText, buildA2ASystemPrompt(cfg))

	// Ephemeral history for A2A requests
	historyMgr := memory.NewEphemeralHistoryManager()

	return llmReq, e.buildRunConfig(cfg, logger, client, historyMgr, sessionID, userText, trustedAddenda)
}

// buildRunConfig builds the agent run of one A2A task. userText is the peer's
// text after IsolateExternalData and is also the run's UserIntent: the peer is
// not the owner, so its words must never reach routing, recall or learning as
// the human-authored request (RunConfig.UserIntent is that contract).
func (e *Executor) buildRunConfig(cfg *config.Config, logger *slog.Logger, client llm.ChatClient, historyMgr *memory.HistoryManager, sessionID, userText string, trustedAddenda []prompts.PromptAddendum) agent.RunConfig {
	var tracker *budget.Tracker
	if e.deps.Budget != nil {
		tracker = e.deps.Budget()
	}

	// Build config with A2A-specific overrides
	a2aCfg := *cfg
	a2aCfg.LLM.Provider = resolvedA2AProviderID(cfg)
	a2aCfg.LLM.ProviderType = cfg.A2A.LLM.ProviderType
	a2aCfg.LLM.APIKey = cfg.A2A.LLM.APIKey
	a2aCfg.LLM.BaseURL = cfg.A2A.LLM.BaseURL
	a2aCfg.LLM.Model = cfg.A2A.LLM.Model
	a2aCfg.Personality.Engine = false
	a2aCfg.FallbackLLM.Enabled = false
	// A remote peer may read the workspace, never change it: this copy of the
	// config turns off every file-writing tool, not only the filesystem family
	// that the co-agent denylist names.
	a2aCfg.Agent.AllowFilesystemWrite = false
	if a2aCfg.CircuitBreaker.MaxToolCalls <= 0 {
		a2aCfg.CircuitBreaker.MaxToolCalls = 10
	}

	return agent.RunConfig{
		Config:               &a2aCfg,
		Logger:               logger,
		LLMClient:            client,
		ShortTermMem:         e.deps.ShortTermMem,
		HistoryManager:       historyMgr,
		LongTermMem:          e.deps.LongTermMem,
		KG:                   e.deps.KG,
		InventoryDB:          e.deps.InventoryDB,
		Vault:                e.deps.Vault,
		Registry:             e.deps.Registry,
		Manifest:             e.deps.Manifest,
		CronManager:          nil, // A2A agents cannot manage cron
		CoAgentRegistry:      nil, // A2A agents cannot spawn co-agents
		BudgetTracker:        tracker,
		PreparationService:   nil,
		SessionID:            sessionID,
		UserIntent:           userText,
		TrustedPromptAddenda: trustedAddenda,
		IsMaintenance:        false,
		IsCoAgent:            true,
		MessageSource:        "a2a",
		WebhookManager:       e.deps.WebhookManager,
	}
}

func buildA2APromptRequest(model, userText, systemPrompt string) (openai.ChatCompletionRequest, []prompts.PromptAddendum) {
	return openai.ChatCompletionRequest{
		Model: model,
		Messages: []openai.ChatCompletionMessage{{
			Role: openai.ChatMessageRoleUser, Content: userText,
		}},
	}, []prompts.PromptAddendum{{ID: prompts.PromptAddendumA2A, Text: systemPrompt}}
}

// Cancel handles a cancellation request for an A2A task.
func (e *Executor) Cancel(ctx context.Context, execCtx *a2asrv.ExecutorContext) iter.Seq2[a2a.Event, error] {
	return func(yield func(a2a.Event, error) bool) {
		e.deps.Logger.Info("A2A task cancelled", "task_id", execCtx.TaskID)
		evt := a2a.NewStatusUpdateEvent(execCtx, a2a.TaskStateCanceled, nil)
		yield(evt, nil)
	}
}

// buildLLMClient creates an LLM client for A2A requests.
func (e *Executor) buildLLMClient(cfg *config.Config) llm.ChatClient {
	a2aCfg := *cfg
	a2aCfg.LLM.Provider = resolvedA2AProviderID(cfg)
	a2aCfg.LLM.ProviderType = cfg.A2A.LLM.ProviderType
	a2aCfg.LLM.APIKey = cfg.A2A.LLM.APIKey
	a2aCfg.LLM.BaseURL = cfg.A2A.LLM.BaseURL
	a2aCfg.LLM.Model = cfg.A2A.LLM.Model
	a2aCfg.FallbackLLM.Enabled = false

	return llm.NewFailoverManager(&a2aCfg, e.deps.Logger.With("component", "a2a-llm"))
}

func resolvedA2AProviderID(cfg *config.Config) string {
	if cfg == nil {
		return ""
	}
	if providerID := strings.TrimSpace(cfg.A2A.LLM.Provider); providerID != "" {
		return providerID
	}
	if strings.EqualFold(strings.TrimSpace(cfg.A2A.LLM.ProviderType), strings.TrimSpace(cfg.LLM.ProviderType)) &&
		strings.TrimRight(strings.TrimSpace(cfg.A2A.LLM.BaseURL), "/") == strings.TrimRight(strings.TrimSpace(cfg.LLM.BaseURL), "/") &&
		strings.TrimSpace(cfg.A2A.LLM.Model) == strings.TrimSpace(cfg.LLM.Model) {
		return strings.TrimSpace(cfg.LLM.Provider)
	}
	return ""
}

// extractTextFromMessage extracts all text parts from an A2A message.
func extractTextFromMessage(msg *a2a.Message) string {
	if msg == nil {
		return ""
	}
	var parts []string
	for _, p := range msg.Parts {
		if t, ok := p.Content.(a2a.Text); ok {
			parts = append(parts, string(t))
		}
	}
	return strings.Join(parts, "\n")
}

func shouldBlockA2APromptInjection(userText string, guardian *security.Guardian, logger *slog.Logger, taskID string) bool {
	if guardian == nil {
		return false
	}
	scan := guardian.ScanForInjection(userText)
	if scan.Level < security.ThreatHigh {
		return false
	}
	security.ReportGuardianIngressBlock("a2a", scan)
	if logger != nil {
		logger.Warn("[A2A] Prompt injection BLOCKED - message discarded",
			"task_id", taskID, "level", scan.Level, "patterns", scan.Patterns)
	}
	return true
}

// buildA2ASystemPrompt creates a system prompt for A2A agent interactions.
func buildA2ASystemPrompt(cfg *config.Config) string {
	name := cfg.A2A.Server.AgentName
	if name == "" {
		name = "AuraGo"
	}
	return fmt.Sprintf(`You are %s, an AI agent responding to an Agent-to-Agent (A2A) protocol request.
You are being invoked by another AI agent or system. Respond concisely and precisely.
Focus on completing the requested task and returning structured, useful results.
Do not include pleasantries or conversational filler.
Runtime policy restricts A2A tool use: no secrets access, no memory or knowledge mutations, no nested agents, no follow-ups, no cron access, no mission creation or execution, no webhook, tool or skill changes, no file, virtual desktop or homepage changes, and no shell, Python, skill or saved-tool execution.`, name)
}
