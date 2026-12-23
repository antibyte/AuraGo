package agent

import (
	"context"
	"log/slog"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/planner"
	"aurago/internal/prompts"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

func TestShouldPersistLoopbackHistory(t *testing.T) {
	tests := []struct {
		name      string
		sessionID string
		want      bool
	}{
		{name: "default session", sessionID: "default", want: true},
		{name: "heartbeat session", sessionID: "heartbeat", want: false},
		{name: "custom chat session", sessionID: "sess-123", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := shouldPersistLoopbackHistory(tt.sessionID); got != tt.want {
				t.Fatalf("shouldPersistLoopbackHistory(%q) = %v, want %v", tt.sessionID, got, tt.want)
			}
		})
	}
}

func TestIsAutonomousLoopback(t *testing.T) {
	tests := []struct {
		name      string
		runCfg    RunConfig
		sessionID string
		want      bool
	}{
		{name: "heartbeat source", runCfg: RunConfig{MessageSource: "heartbeat"}, sessionID: "default", want: true},
		{name: "heartbeat session", runCfg: RunConfig{}, sessionID: "heartbeat", want: true},
		{name: "planner notification source", runCfg: RunConfig{MessageSource: "planner_notification"}, sessionID: "default", want: true},
		{name: "uptime kuma source", runCfg: RunConfig{MessageSource: "uptime_kuma"}, sessionID: "default", want: true},
		{name: "space agent bridge source", runCfg: RunConfig{MessageSource: "space_agent_bridge"}, sessionID: "default", want: true},
		{name: "mqtt relay source", runCfg: RunConfig{MessageSource: "mqtt"}, sessionID: "mqtt", want: true},
		{name: "frigate relay source", runCfg: RunConfig{MessageSource: "frigate"}, sessionID: "frigate", want: true},
		{name: "sms loopback remains visible", runCfg: RunConfig{MessageSource: "sms"}, sessionID: "default", want: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := isAutonomousLoopback(tt.runCfg, tt.sessionID); got != tt.want {
				t.Fatalf("isAutonomousLoopback(%+v, %q) = %v, want %v", tt.runCfg, tt.sessionID, got, tt.want)
			}
		})
	}
}

func TestBuildLoopbackConversationMessagesHidesGlobalHistoryForHeartbeat(t *testing.T) {
	hm := memory.NewEphemeralHistoryManager()
	t.Cleanup(hm.Close)
	if err := hm.Add(openai.ChatMessageRoleUser, "old KI-News task from normal chat", 1, false, false); err != nil {
		t.Fatalf("add history: %v", err)
	}

	messages := buildLoopbackConversationMessages(
		[]openai.ChatCompletionMessage{{Role: openai.ChatMessageRoleSystem, Content: "system"}},
		hm,
		"[SYSTEM HEARTBEAT] check now",
		false,
	)

	if len(messages) != 2 {
		t.Fatalf("message count = %d, want 2: %#v", len(messages), messages)
	}
	if messages[1].Role != openai.ChatMessageRoleUser || messages[1].Content != "[SYSTEM HEARTBEAT] check now" {
		t.Fatalf("last message = (%q, %q), want heartbeat user prompt", messages[1].Role, messages[1].Content)
	}
	for _, msg := range messages {
		if msg.Content == "old KI-News task from normal chat" {
			t.Fatalf("heartbeat prompt included global chat history: %#v", messages)
		}
	}
}

func TestBuildLoopbackConversationMessagesDoesNotDuplicateCurrentDefaultMessage(t *testing.T) {
	hm := memory.NewEphemeralHistoryManager()
	t.Cleanup(hm.Close)
	if err := hm.Add(openai.ChatMessageRoleUser, "current SMS prompt", 1, false, false); err != nil {
		t.Fatalf("add history: %v", err)
	}

	messages := buildLoopbackConversationMessages(
		[]openai.ChatCompletionMessage{{Role: openai.ChatMessageRoleSystem, Content: "system"}},
		hm,
		"current SMS prompt",
		true,
	)

	count := 0
	for _, msg := range messages {
		if msg.Role == openai.ChatMessageRoleUser && msg.Content == "current SMS prompt" {
			count++
		}
	}
	if count != 1 {
		t.Fatalf("current prompt count = %d, want 1: %#v", count, messages)
	}
}

func TestBuildLoopbackSessionConversationMessagesIncludesVirtualDesktopContext(t *testing.T) {
	sessionMessages := []memory.HistoryMessage{
		{ChatCompletionMessage: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "MUSIK nicht sound"}},
		{ChatCompletionMessage: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: "Sag mir kurz noch den Style."}},
		{ChatCompletionMessage: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "retro arcade"}},
	}

	messages := buildLoopbackSessionConversationMessages(
		[]openai.ChatCompletionMessage{{Role: openai.ChatMessageRoleSystem, Content: "system"}},
		sessionMessages,
		"retro arcade",
	)

	if len(messages) != 4 {
		t.Fatalf("message count = %d, want 4: %#v", len(messages), messages)
	}
	if messages[1].Content != "MUSIK nicht sound" || messages[2].Content != "Sag mir kurz noch den Style." {
		t.Fatalf("prior desktop context was not preserved: %#v", messages)
	}
	countCurrent := 0
	for _, msg := range messages {
		if msg.Role == openai.ChatMessageRoleUser && msg.Content == "retro arcade" {
			countCurrent++
		}
	}
	if countCurrent != 1 {
		t.Fatalf("current desktop prompt count = %d, want 1: %#v", countCurrent, messages)
	}
}

func TestBuildLoopbackSessionConversationMessagesLimitsLongDesktopContext(t *testing.T) {
	sessionMessages := make([]memory.HistoryMessage, 0, 80)
	for i := 0; i < 79; i++ {
		sessionMessages = append(sessionMessages, memory.HistoryMessage{
			ChatCompletionMessage: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: strings.Repeat("old desktop output ", 200)},
		})
	}
	sessionMessages = append(sessionMessages, memory.HistoryMessage{
		ChatCompletionMessage: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "retro arcade"},
	})

	messages := buildLoopbackSessionConversationMessages(
		[]openai.ChatCompletionMessage{{Role: openai.ChatMessageRoleSystem, Content: "system"}},
		sessionMessages,
		"retro arcade",
	)

	if len(messages) > 1+loopbackSessionMaxMessages {
		t.Fatalf("message count = %d, want at most %d", len(messages), 1+loopbackSessionMaxMessages)
	}
	if got := messages[len(messages)-1].Content; got != "retro arcade" {
		t.Fatalf("latest desktop prompt = %q, want current request", got)
	}
	for _, msg := range messages[1:] {
		if msg.Content == strings.Repeat("old desktop output ", 200) && len(messages) == len(sessionMessages)+1 {
			t.Fatal("expected old desktop transcript to be trimmed")
		}
	}
}

func TestAlternateChannelsDoNotBuildSystemPromptBeforeAgentLoop(t *testing.T) {
	files := []string{
		filepath.Join("..", "telegram", "bot.go"),
		filepath.Join("..", "discord", "bot.go"),
		"loopback.go",
		"vscode_bridge.go",
	}
	for _, file := range files {
		content, err := os.ReadFile(file)
		if err != nil {
			t.Fatalf("read %s: %v", file, err)
		}
		if strings.Contains(string(content), "BuildSystemPrompt(") {
			t.Fatalf("%s still builds a system prompt before ExecuteAgentLoop", file)
		}
	}
}

func TestLoopbackContextUsesAgentLoopSystemPromptAndDoesNotDuplicateCurrentMessage(t *testing.T) {
	runCfg, client, cleanup := newPromptPipelineTestRunConfig(t, "default", "sms")
	defer cleanup()

	LoopbackContext(context.Background(), runCfg, "current SMS prompt", NoopBroker{})

	if client.calls != 1 {
		t.Fatalf("LLM calls = %d, want 1", client.calls)
	}
	if len(client.lastReq.Messages) < 2 {
		t.Fatalf("messages = %#v, want system prompt and user message", client.lastReq.Messages)
	}
	if client.lastReq.Messages[0].Role != openai.ChatMessageRoleSystem || strings.TrimSpace(client.lastReq.Messages[0].Content) == "" {
		t.Fatalf("first message = (%q, %q), want generated system prompt", client.lastReq.Messages[0].Role, client.lastReq.Messages[0].Content)
	}
	countCurrent := 0
	for _, msg := range client.lastReq.Messages {
		if msg.Role == openai.ChatMessageRoleUser && strings.Contains(msg.Content, "current SMS prompt") {
			countCurrent++
			if !strings.Contains(msg.Content, "<external_data>") {
				t.Fatalf("loopback user message lost external_data isolation: %q", msg.Content)
			}
		}
	}
	if countCurrent != 1 {
		t.Fatalf("current prompt count = %d, want 1: %#v", countCurrent, client.lastReq.Messages)
	}
}

func TestRelayLoopbackIsolatesGlobalHistoryAndPlannerInjectionButKeepsExplicitPlannerTools(t *testing.T) {
	runCfg, client, cleanup := newPromptPipelineTestRunConfig(t, "mqtt", "mqtt")
	defer cleanup()

	plannerDB, err := planner.InitDB(filepath.Join(t.TempDir(), "planner.db"))
	if err != nil {
		t.Fatalf("planner.InitDB: %v", err)
	}
	defer plannerDB.Close()
	runCfg.PlannerDB = plannerDB
	runCfg.SuppressTurnSideEffects = true
	runCfg.Config.Tools.Planner.Enabled = true
	runCfg.Config.Personality.Engine = true
	if _, err := planner.CreateTodo(plannerDB, planner.Todo{Title: "relay planner secret"}); err != nil {
		t.Fatalf("planner.CreateTodo: %v", err)
	}
	if err := runCfg.HistoryManager.Add(openai.ChatMessageRoleUser, "global user history secret", 1, false, false); err != nil {
		t.Fatalf("history add: %v", err)
	}
	historyBefore := len(runCfg.HistoryManager.Get())
	affectBefore, err := runCfg.ShortTermMem.GetAffectState()
	if err != nil {
		t.Fatalf("initial affect state: %v", err)
	}

	LoopbackContext(context.Background(), runCfg, "what is open?", NoopBroker{})

	if got := len(runCfg.HistoryManager.Get()); got != historyBefore {
		t.Fatalf("relay changed global history length from %d to %d", historyBefore, got)
	}
	activity, err := runCfg.ShortTermMem.GetActivityTurnsForDate(time.Now().Format("2006-01-02"), 20)
	if err != nil {
		t.Fatalf("relay activity lookup: %v", err)
	}
	if len(activity) != 0 {
		t.Fatalf("relay wrote shared memory activity: %+v", activity)
	}
	for _, message := range client.lastReq.Messages {
		if strings.Contains(message.Content, "global user history secret") || strings.Contains(message.Content, "relay planner secret") {
			t.Fatalf("relay prompt leaked shared context: %#v", message)
		}
	}
	if shouldInjectPlannerContext(runCfg, "what is open?", true) {
		t.Fatal("relay must not inject planner context even with a planner-intent prompt")
	}
	if got := dailyTodoReminderText(runCfg, "what is open?", time.Now(), slog.Default()); got != "" {
		t.Fatalf("relay received daily planner reminder: %q", got)
	}
	affectAfter, err := runCfg.ShortTermMem.GetAffectState()
	if err != nil {
		t.Fatalf("final affect state: %v", err)
	}
	if affectAfter.CauseCode != affectBefore.CauseCode || math.Abs(affectAfter.Valence-affectBefore.Valence) > 1e-9 || math.Abs(affectAfter.Arousal-affectBefore.Arousal) > 1e-9 {
		t.Fatalf("relay changed shared affect state: before=%+v after=%+v", affectBefore, affectAfter)
	}

	plannerOutput, handled := dispatchComm(context.Background(), ToolCall{
		Action:    "manage_todos",
		Operation: "list",
	}, &DispatchContext{Cfg: runCfg.Config, Logger: slog.Default(), PlannerDB: runCfg.PlannerDB, SessionID: runCfg.SessionID, MessageSource: runCfg.MessageSource})
	if !handled || !strings.Contains(plannerOutput, "relay planner secret") {
		t.Fatalf("explicit planner tool unavailable in relay run: handled=%v output=%s", handled, plannerOutput)
	}
}

func TestExecuteAgentLoopPreservesIncomingSystemAddendum(t *testing.T) {
	runCfg, client, cleanup := newPromptPipelineTestRunConfig(t, "default", "web_chat")
	defer cleanup()

	req := openai.ChatCompletionRequest{
		Model: runCfg.Config.LLM.Model,
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleSystem, Content: "[CONTEXT_RECAP]: prior summary"},
			{Role: openai.ChatMessageRoleUser, Content: "hello"},
		},
	}

	if _, err := ExecuteAgentLoop(context.Background(), req, runCfg, false, NoopBroker{}); err != nil {
		t.Fatalf("ExecuteAgentLoop: %v", err)
	}
	if len(client.lastReq.Messages) < 3 {
		t.Fatalf("messages = %#v, want generated system prompt, addendum and user message", client.lastReq.Messages)
	}
	if client.lastReq.Messages[0].Role != openai.ChatMessageRoleSystem || strings.Contains(client.lastReq.Messages[0].Content, "[CONTEXT_RECAP]") {
		t.Fatalf("first message = (%q, %q), want generated AuraGo system prompt", client.lastReq.Messages[0].Role, client.lastReq.Messages[0].Content)
	}
	if client.lastReq.Messages[1].Role != openai.ChatMessageRoleSystem || !strings.Contains(client.lastReq.Messages[1].Content, "[CONTEXT_RECAP]: prior summary") {
		t.Fatalf("second message = (%q, %q), want preserved leading system addendum", client.lastReq.Messages[1].Role, client.lastReq.Messages[1].Content)
	}
	if !containsMessage(client.lastReq.Messages, openai.ChatMessageRoleUser, "hello") {
		t.Fatalf("user message was not preserved: %#v", client.lastReq.Messages)
	}
}

func TestExecuteAgentLoopFitsTrustedAddendumIntoSingleSystemMessage(t *testing.T) {
	runCfg, client, cleanup := newPromptPipelineTestRunConfig(t, "coagent-test", "co_agent")
	defer cleanup()
	runCfg.UserIntent = "immutable delegated task"
	runCfg.TrustedPromptAddenda = []prompts.PromptAddendum{{
		ID: prompts.PromptAddendumCoAgent, Text: "Use only the delegated execution contract.",
	}}
	req := openai.ChatCompletionRequest{
		Model: runCfg.Config.LLM.Model,
		Messages: []openai.ChatCompletionMessage{{
			Role: openai.ChatMessageRoleUser, Content: "immutable delegated task",
		}},
	}

	if _, err := ExecuteAgentLoop(context.Background(), req, runCfg, false, NoopBroker{}); err != nil {
		t.Fatalf("ExecuteAgentLoop: %v", err)
	}
	systemCount := 0
	for _, message := range client.lastReq.Messages {
		if message.Role == openai.ChatMessageRoleSystem {
			systemCount++
		}
	}
	// The generated prompt and its turn context behind the history; the
	// contract belongs to the fixed half.
	if systemCount != 2 {
		t.Fatalf("system message count = %d, want 2: %#v", systemCount, client.lastReq.Messages)
	}
	system := client.lastReq.Messages[0].Content
	if !strings.Contains(system, "# CO-AGENT ASSIGNMENT") || !strings.Contains(system, "Use only the delegated execution contract.") {
		t.Fatalf("trusted addendum missing from fitted system prompt:\n%s", system)
	}
}

func TestAskAuraGoBridgeUsesAgentLoopSystemPromptAndPreservesBridgeHistory(t *testing.T) {
	const vscodeDebugBridgeSessionID = "mcp-test-bridge"
	runCfg, client, cleanup := newPromptPipelineTestRunConfig(t, vscodeDebugBridgeSessionID, "")
	runCfg.AllowedTools = []string{"query_memory"}
	defer cleanup()
	if _, err := runCfg.ShortTermMem.InsertMessage(vscodeDebugBridgeSessionID, openai.ChatMessageRoleAssistant, "prior bridge answer", false, false); err != nil {
		t.Fatalf("insert prior bridge message: %v", err)
	}

	answer, err := AskAuraGoBridge(context.Background(), runCfg, "inspect failing test")
	if err != nil {
		t.Fatalf("AskAuraGoBridge: %v", err)
	}
	if answer != "pipeline ok" {
		t.Fatalf("answer = %q, want pipeline ok", answer)
	}
	if len(client.lastReq.Messages) < 3 {
		t.Fatalf("messages = %#v, want system prompt, prior history and current prompt", client.lastReq.Messages)
	}
	if client.lastReq.Messages[0].Role != openai.ChatMessageRoleSystem || strings.TrimSpace(client.lastReq.Messages[0].Content) == "" {
		t.Fatalf("first message = (%q, %q), want generated system prompt", client.lastReq.Messages[0].Role, client.lastReq.Messages[0].Content)
	}
	if !containsMessage(client.lastReq.Messages, openai.ChatMessageRoleAssistant, "prior bridge answer") {
		t.Fatalf("bridge history was not preserved: %#v", client.lastReq.Messages)
	}
	if !containsMessage(client.lastReq.Messages, openai.ChatMessageRoleUser, "inspect failing test") {
		t.Fatalf("current bridge prompt was not preserved: %#v", client.lastReq.Messages)
	}
}

func newPromptPipelineTestRunConfig(t testing.TB, sessionID, messageSource string) (RunConfig, *mockChatClient, func()) {
	t.Helper()
	promptsDir, err := filepath.Abs("../../prompts")
	if err != nil {
		t.Fatalf("resolve prompts dir: %v", err)
	}
	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelError}))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	historyManager := memory.NewEphemeralHistoryManager()
	client := &mockChatClient{response: "pipeline ok"}
	cfg := &config.Config{}
	cfg.LLM.Model = "gpt-4o-mini"
	cfg.Agent.SystemLanguage = "English"
	cfg.Server.UILanguage = "en"
	cfg.Directories.PromptsDir = promptsDir
	cfg.Directories.SkillsDir = t.TempDir()
	cfg.Agent.ContextWindow = 32768
	runCfg := RunConfig{
		Config:         cfg,
		Logger:         logger,
		LLMClient:      client,
		ShortTermMem:   stm,
		HistoryManager: historyManager,
		Registry:       tools.NewProcessRegistry(logger),
		SessionID:      sessionID,
		MessageSource:  messageSource,
	}
	return runCfg, client, func() {
		historyManager.Close()
		stm.Close()
	}
}

func containsMessage(messages []openai.ChatCompletionMessage, role, contentSubstring string) bool {
	for _, msg := range messages {
		if msg.Role == role && strings.Contains(msg.Content, contentSubstring) {
			return true
		}
	}
	return false
}
