package agent

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"strings"
	"time"

	"aurago/internal/budget"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	loggerPkg "aurago/internal/logger"
	"aurago/internal/memory"
	"aurago/internal/prompts"
	"aurago/internal/security"
	"aurago/internal/services/optimizer"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
	"golang.org/x/sync/errgroup"
)

// Memory and telemetry helpers moved to agent_memory_helpers.go

const defaultMaxConcurrentAgentLoops = 8

var agentLoopLimiter = make(chan struct{}, defaultMaxConcurrentAgentLoops)

var errServerRunCompleted = errors.New("server completed this run")

// ErrToolLimitFinalResponseInvalid marks a tool call emitted during the
// tool-free finalization response after the tool-call limit.
var ErrToolLimitFinalResponseInvalid = errors.New("tool_limit_final_response_invalid")

// IsToolLimitFinalResponseInvalid reports whether the model tried to call a
// tool during the one tool-free response allowed after the tool-call limit.
func IsToolLimitFinalResponseInvalid(err error) bool {
	return errors.Is(err, ErrToolLimitFinalResponseInvalid)
}

// ConfigureAgentLoopLimiter sets the maximum number of concurrent agent loop
// executions. It must be called before any agent loop starts; calling it while
// loops are running is a no-op.
func ConfigureAgentLoopLimiter(n int) {
	if n <= 0 {
		n = defaultMaxConcurrentAgentLoops
	}
	// Only replace the limiter if it is currently empty, i.e. before any loop
	// has acquired a slot.
	select {
	case agentLoopLimiter <- struct{}{}:
		<-agentLoopLimiter
		// Empty: safe to replace.
		agentLoopLimiter = make(chan struct{}, n)
	default:
		// Already in use; leave it alone to avoid changing limits mid-flight.
	}
}

func shouldRunHistoryCompression(loopIteration, messageTokens, maxHistoryTokens int) bool {
	if loopIteration == 1 {
		return true
	}
	compressionThreshold := int(float64(maxHistoryTokens) * compressionThresholdPct)
	return messageTokens > compressionThreshold
}

func countMessageTokens(messages []openai.ChatCompletionMessage, model string, tokenCache *tokenCountCache) int {
	total := 0
	for _, message := range messages {
		total += tokenCache.Count(messageTextWithReasoningForAccounting(message), model) + 4
	}
	return total
}

func contextGuardMessageTokens(cachedMessageTokens int, messages []openai.ChatCompletionMessage, model string, tokenCache *tokenCountCache, compression CompressHistoryResult, historyCompacted bool, sysPromptTokens int) int {
	if compression.TotalTokens > 0 {
		return compression.TotalTokens + sysPromptTokens + 4
	}
	if historyCompacted {
		return countMessageTokens(messages, model, tokenCache)
	}
	return cachedMessageTokens
}

func acquireAgentLoopSlot(ctx context.Context) (func(), error) {
	select {
	case agentLoopLimiter <- struct{}{}:
		released := false
		return func() {
			if released {
				return
			}
			released = true
			<-agentLoopLimiter
		}, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func withAgentLoopSlot(ctx context.Context, fn func()) error {
	release, err := acquireAgentLoopSlot(ctx)
	if err != nil {
		return err
	}
	defer func() {
		release()
		if rec := recover(); rec != nil {
			panic(rec)
		}
	}()
	fn()
	return nil
}

// agentLoopState holds the mutable state for a single ExecuteAgentLoop invocation.
type agentLoopState struct {
	requestBudget         *RequestBudget
	promptGuideVersions   map[string]string
	ctx                   context.Context
	loopStartedAt         time.Time
	stream                bool
	broker                FeedbackBroker
	runCfg                RunConfig
	req                   openai.ChatCompletionRequest
	flags                 prompts.ContextFlags
	voiceOutputSuppressed bool
	toolBoundaryErr       error
	toolBoundaryNotice    string

	initialUserMsg           string
	dailyTodoReminder        string
	operationalIssueReminder string
	operationalIssueNotice   operationalIssueNoticeState
	currentToolRoute         currentToolRoute
	currentToolRouteExecuted bool
	plannerContext           string
	baseAdditionalPrompt     string
	toolGuidesDir            string
	toolingPolicy            ToolingPolicy
	telemetryScope           AgentTelemetryScope

	toolCallCount           int
	rawCodeCount            int
	xmlFallbackCount        int
	missedToolCount         int
	announcementCount       int
	incompleteToolCallCount int
	orphanedBracketTagCount int
	orphanedXMLTagCount     int
	invalidNativeToolCount  int
	sessionTokens           int
	retry422Count           int
	workflowPlanCount       int
	progressFeedback        *agentProgressFeedback

	emptyRetried           bool
	homepageUsedInChain    bool
	homepageRuleProjectDir string
	lastResponseWasTool    bool
	coreMemDirty           bool
	memoryCorrections      *memoryCorrectionRun
	personalityEnabled     bool

	isMaintenance                     bool
	currentLogger                     *slog.Logger
	lastTool                          string
	lastActivity                      time.Time
	lastUserMsg                       string
	ragLastUserMsg                    string
	ragToolIterationsSinceLastRefresh int
	sessionTodoList                   string

	sessionUsedTools  map[string]bool
	recentTools       []string
	explicitTools     []string
	pendingTCs        []ToolCall
	usedMemoryDocIDs  map[string]int
	turnToolNames     []string
	turnToolSummaries []string

	coreMemCache       string
	coreMemUpdatedAt   time.Time
	coreMemLoadedAt    time.Time
	tokenCache         *tokenCountCache
	lastCompressionMsg int

	// Cached compression client/model resolved once per session instead of per loop iteration.
	cachedCompressionClient llm.ChatClient
	cachedCompressionModel  string

	cachedSysPromptKey string
	cachedSysPrompt    string
	learningContext    string
	cachedSysPromptAt  time.Time

	emotionSynthesizer *memory.EmotionSynthesizer
	meta               memory.PersonalityMeta

	recoveryPolicy  RecoveryPolicy
	recoverySession *RecoverySessionState
	recoveryState   toolRecoveryState

	helperManager *helperLLMManager
	guardian      *security.Guardian
	llmGuardian   *security.LLMGuardian

	useNativeFunctions       bool
	adaptiveFilteredTools    []string
	adaptiveAdditiveTools    []string          // intent-matched tools offered beyond the adaptive ranking
	adaptiveInitFiltered     bool              // the first selection already ranked the whole catalog
	discoverRequestedTools   map[string]bool   // tools discover_tools requested during this run
	adaptiveSwapped          map[string]string // additive tool -> the tool it replaced in a full selection
	adaptiveSwaps            map[string]string // swaps the user message allows (adaptiveSwapsForQuery)
	nativeSchemaSnapshot     *nativeToolSchemaSnapshot
	turnSnapshot             *turnContextSnapshot
	browserLinux             browserLinuxRunBinding
	gameMakerDuplicateBlocks int
	// toolBatchCalls counts the tool calls of the model response being
	// executed; their results share the next request (inlineBudgetBasis).
	toolBatchCalls int

	// adaptivePlan holds the classes of the first adaptive selection (soft,
	// generator, history, requested tools and the ranking); the refresh before
	// every model call keeps them. Nil when the run had no such selection.
	adaptivePlan *adaptiveSelectionPlan
	// discoverRequestOrder lists the run's discover_tools requests, oldest
	// first; discoverRequestedTools is the same set.
	discoverRequestOrder []string
}

// inlineBudgetBasis is what the automatic inline budget of the current tool
// calls scales with: the tightest route of the current request and the
// number of calls in the response.
func (s *agentLoopState) inlineBudgetBasis() inlineBudgetBasis {
	return inlineBudgetBasis{InputTokens: s.requestBudget.minInputLimit(), BatchCalls: s.toolBatchCalls}
}

// makeDispatchContext builds a DispatchContext from the current loop state.
func (s *agentLoopState) makeDispatchContext(currentLogger *slog.Logger) *DispatchContext {
	return &DispatchContext{
		CodeGraph:            s.runCfg.CodeGraph,
		CodeProject:          s.runCfg.CodeProject,
		WriteTargets:         s.runCfg.WriteTargets,
		WorkChainID:          s.runCfg.WorkChainID,
		LearningScope:        s.runCfg.LearningScope,
		LearningTargetScope:  s.runCfg.LearningTargetScope,
		LearningProjectValid: s.runCfg.LearningProjectValid,
		LearningFingerprint:  s.runCfg.LearningFingerprint,
		MemoryCorrections:    s.correctionRun(),
		browserLinuxRun:      &s.browserLinux,
		ToolDetailFits:       toolDetailBudgetCheck(s.requestBudget, s.req),
		inlineBasis:          s.inlineBudgetBasis(),
		discoveryReinjects:   discoveryReinjectsSchemas(s.runCfg, s.useNativeFunctions),
		DiscoveryRunID:       s.runCfg.DiscoveryRunID,
		ExecutionHooks:       s.runCfg.ExecutionHooks,
		Cfg:                  s.runCfg.Config,
		Logger:               s.currentLogger,
		LLMClient:            s.runCfg.LLMClient,
		Vault:                s.runCfg.Vault,
		Registry:             s.runCfg.Registry,
		Manifest:             s.runCfg.Manifest,
		CronManager:          s.runCfg.CronManager,
		MissionManagerV2:     s.runCfg.MissionManagerV2,
		WebhookManager:       s.runCfg.WebhookManager,
		LongTermMem:          s.runCfg.LongTermMem,
		ShortTermMem:         s.runCfg.ShortTermMem,
		KG:                   s.runCfg.KG,
		InventoryDB:          s.runCfg.InventoryDB,
		InvasionDB:           s.runCfg.InvasionDB,
		CheatsheetDB:         s.runCfg.CheatsheetDB,
		ImageGalleryDB:       s.runCfg.ImageGalleryDB,
		MediaRegistryDB:      s.runCfg.MediaRegistryDB,
		HomepageRegistryDB:   s.runCfg.HomepageRegistryDB,
		ContactsDB:           s.runCfg.ContactsDB,
		PlannerDB:            s.runCfg.PlannerDB,
		SQLConnectionsDB:     s.runCfg.SQLConnectionsDB,
		SQLConnectionPool:    s.runCfg.SQLConnectionPool,
		RemoteHub:            s.runCfg.RemoteHub,
		HistoryMgr:           s.runCfg.HistoryManager,
		IsMaintenance:        s.runCfg.IsMaintenance,
		Guardian:             s.guardian,
		LLMGuardian:          s.llmGuardian,
		SessionID:            s.runCfg.SessionID,
		MQTTRelayTopic:       s.runCfg.MQTTRelayTopic,
		MissionID:            s.runCfg.MissionID,
		CoAgentRegistry:      s.runCfg.CoAgentRegistry,
		IsCoAgent:            s.runCfg.IsCoAgent,
		CoAgentSpecialist:    s.runCfg.CoAgentSpecialist,
		ParentSessionID:      s.runCfg.ParentSessionID,
		ParentIsMaintenance:  s.runCfg.IsMaintenance,
		BudgetTracker:        s.runCfg.BudgetTracker,
		DaemonSupervisor:     s.runCfg.DaemonSupervisor,
		PreparationService:   s.runCfg.PreparationService,
		WorkspaceSearch:      s.runCfg.WorkspaceSearch,
		MessageSource:        s.runCfg.MessageSource,
		FormaWebOwner:        s.runCfg.FormaWebOwner,

		CodeStudioWorkspaceID: s.runCfg.CodeStudioWorkspaceID,

		VoiceOutputActive:    s.runCfg.VoiceOutputActive,
		Broker:               s.broker,
		AllowedTools:         normalizedAllowedToolSet(s.runCfg.AllowedTools),
		ToolScopeRestricted:  s.runCfg.AllowedTools != nil,
		AllowedAgentSkills:   normalizedAllowedToolSet(s.runCfg.AllowedAgentSkills),
		SkillScopeRestricted: s.runCfg.AllowedAgentSkills != nil,
		VaultSecretPrompter:  s.runCfg.VaultSecretPrompter,
		VaultSecretTarget:    s.runCfg.VaultSecretTarget,

		AuthorizingUserIntent: delegatedAuthorizingIntent(s.runCfg),
	}
}

// ExecuteAgentLoop executes the multi-turn reasoning and tool execution loop.
// It supports both synchronous returns and asynchronous streaming via the broker.
func ExecuteAgentLoop(ctx context.Context, req openai.ChatCompletionRequest, runCfg RunConfig, stream bool, broker FeedbackBroker) (response openai.ChatCompletionResponse, retErr error) {
	ctx = budget.WithTracking(ctx, runCfg.BudgetTracker, "agent")
	defer recoverAgentRuntime(ctx, runCfg.Logger, &retErr)
	if tools.IsMailNotificationContext(ctx) {
		defer ResetInnerVoiceSession(runCfg.SessionID)
	}
	if runCfg.ShortTermMem != nil {
		var release func()
		var err error
		ctx, release, err = runCfg.ShortTermMem.RegisterSessionRun(ctx, runCfg.SessionID)
		if err != nil {
			return response, err
		}
		defer release()
	}
	configureKnowledgeRuntime(&runCfg)
	if err := PrepareTaskRouting(ctx, &req, &runCfg); err != nil {
		return response, err
	}
	if routes := candidateModelRoutes(runCfg.Config, runCfg.LLMClient, req); len(routes) == 1 {
		ctx = llm.WithCompletionRoute(ctx, routes[0])
	}
	runCfg.DiscoveryRunID = acquireDiscoveryRun()
	defer releaseDiscoveryRun(runCfg.DiscoveryRunID)
	publishTaskRouting(runCfg, broker)
	defer func() { finishTaskRouting(runCfg, broker) }()
	releaseAgentLoopSlot, err := acquireAgentLoopSlot(ctx)
	if err != nil {
		return openai.ChatCompletionResponse{}, err
	}
	defer func() {
		releaseAgentLoopSlot()
		if rec := recover(); rec != nil {
			panic(rec)
		}
		if retErr == nil {
			ScheduleProactiveHistoryCompression(runCfg)
		} else if IsContextBudgetExceeded(retErr) {
			recordContextBudgetFailure(runCfg, req.Model, retErr)
		} else {
			logToolSchemaBudgetFailure(runCfg.Logger, retErr)
		}
	}()
	if runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.OnAcquire != nil {
		var cancel context.CancelFunc
		ctx, cancel, err = runCfg.ExecutionHooks.OnAcquire(ctx)
		if err != nil {
			return openai.ChatCompletionResponse{}, err
		}
		defer cancel()
	}
	progressFeedback := newAgentProgressFeedback(ctx, broker, runCfg.Config.Server.UILanguage,
		stream && runCfg.Config.Agent.WorkflowFeedback && !runCfg.IsMission && !runCfg.IsCoAgent &&
			!isCoAgentSession(runCfg.SessionID) && !runCfg.IsMaintenance && runCfg.SessionID != "maintenance" &&
			!isAutonomousAgentRun(runCfg, runCfg.SessionID))
	defer progressFeedback.Stop()

	ackMeshCoreNotice := appendMeshCoreNotice(&runCfg)
	defer func() {
		if retErr == nil && len(response.Choices) > 0 {
			ackMeshCoreNotice()
		}
	}()
	s := initAgentLoopState(req, runCfg, broker, VoiceOutputSuppressed(ctx))
	if s.runCfg.WorkChainID == "" {
		s.runCfg.WorkChainID = s.correctionRun().id
	}
	if s.runCfg.WriteTargets != nil {
		defer s.runCfg.WriteTargets.Release(s.correctionRun().id)
	}
	s.progressFeedback = progressFeedback
	s.turnSnapshot = &turnContextSnapshot{
		UserIntent:        s.initialUserMsg,
		PlannerReady:      true,
		PlannerContext:    s.plannerContext,
		DailyTodoReminder: s.dailyTodoReminder,
	}
	req = s.req
	if runCfg.PreparedPrompt != nil || runCfg.StableSystemPrompt {
		if observation := learningPromptContext(ctx, runCfg, s.initialUserMsg, req.Model); observation != "" {
			s.learningContext = observation
			req.Messages = insertLearningObservation(req.Messages, observation)
		}
	}
	defer func() {
		if errors.Is(retErr, errServerRunCompleted) {
			retErr = ctx.Err()
		}
		if runCfg.Checkpoint == nil {
			return
		}
		messages := append([]openai.ChatCompletionMessage(nil), req.Messages...)
		if len(response.Choices) == 1 {
			msg := response.Choices[0].Message
			if len(msg.ToolCalls) == 0 && (msg.Content != "" || msg.ReasoningContent != "") && msg.Content != "[Empty Response]" {
				messages = append(messages, msg)
			}
		}
		if err := runCfg.Checkpoint(messages); err != nil && retErr == nil {
			retErr = fmt.Errorf("save agent continuation: %w", err)
		}
	}()

	cfg := s.runCfg.Config
	logger := s.runCfg.Logger
	client := s.runCfg.LLMClient
	shortTermMem := s.runCfg.ShortTermMem
	historyManager := s.runCfg.HistoryManager
	longTermMem := s.runCfg.LongTermMem
	kg := s.runCfg.KG
	registry := s.runCfg.Registry
	manifest := s.runCfg.Manifest
	budgetTracker := s.runCfg.BudgetTracker
	sessionID := s.runCfg.SessionID
	budgetCategory := "chat"
	if runCfg.IsCoAgent || isCoAgentSession(sessionID) {
		budgetCategory = "coagent"
	} else if runCfg.MessageSource == "mqtt" || runCfg.MessageSource == "frigate" {
		budgetCategory = "mqtt"
	}
	isAutonomousRun := isAutonomousAgentRun(runCfg, sessionID)
	sideEffects := sideEffectsFromRunConfig(runCfg)

	// Mutable state aliases from init
	personalityEnabled := s.personalityEnabled
	emotionSynthesizer := s.emotionSynthesizer
	isMaintenance := s.isMaintenance
	flags := s.flags
	toolingPolicy := s.toolingPolicy
	telemetryScope := s.telemetryScope
	initialUserMsg := s.initialUserMsg
	dailyTodoReminder := s.dailyTodoReminder
	plannerContext := s.plannerContext
	baseAdditionalPrompt := s.baseAdditionalPrompt

	sessionTokens := s.sessionTokens
	recoveryPolicy := s.recoveryPolicy
	emptyRetried := s.emptyRetried
	streamIdleRetried := false
	retry422Count := s.retry422Count
	homepageUsedInChain := s.homepageUsedInChain
	helperManager := s.helperManager
	lastActivity := s.lastActivity
	var responseCapture *llm.UsageCapture
	accountSyncResponse := func(response openai.ChatCompletionResponse, request openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
		response, prompt, completion, total, source, estimated, shouldAccount := normalizeResponseUsage(request, response)
		if budgetTracker != nil {
			model := response.Model
			if model == "" {
				model = request.Model
			}
			budgetTracker.RecordResponseUsage(budgetCategory, telemetryScope.ProviderType, model, responseCapture, prompt, completion, shouldAccount)
		}
		if !shouldAccount {
			return response, nil
		}
		if estimated {
			SetGlobalTokenEstimated(true)
		}
		sessionTokens += total
		globalTotal := AddGlobalTokenCount(total)
		broker.SendTokenUpdate(prompt, completion, total, sessionTokens, int(globalTotal), estimated, false, source)
		if runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.AfterResponse != nil {
			if err := runCfg.ExecutionHooks.AfterResponse(response.Usage); err != nil {
				return response, err
			}
		}
		return response, nil
	}
	lastTool := s.lastTool
	recentTools := s.recentTools
	explicitTools := s.explicitTools
	lastResponseWasTool := s.lastResponseWasTool
	ragLastUserMsg := s.ragLastUserMsg
	ragToolIterationsSinceLastRefresh := s.ragToolIterationsSinceLastRefresh
	pendingTCs := s.pendingTCs
	usedMemoryDocIDs := s.usedMemoryDocIDs
	memoryDedupeScope := cfg.Tools.Memory.OnDemandRetrieval.DedupeScope
	usedMemoryDocIDs = memoryDedupeMapForScope(memoryDedupeScope, sessionID, usedMemoryDocIDs)
	defer func() {
		persistMemoryDedupeMapForScope(memoryDedupeScope, sessionID, usedMemoryDocIDs)
	}()
	turnToolNames := s.turnToolNames
	turnToolSummaries := s.turnToolSummaries
	lastCompressionMsg := s.lastCompressionMsg
	coreMemCache := s.coreMemCache
	coreMemUpdatedAt := s.coreMemUpdatedAt
	coreMemLoadedAt := s.coreMemLoadedAt
	coreMemDirty := s.coreMemDirty
	tokenCache := s.tokenCache
	var cachedGuideSections []prompts.PromptSection
	cachedSysPromptKey := s.cachedSysPromptKey
	cachedSysPrompt := s.cachedSysPrompt
	cachedSysPromptAt := s.cachedSysPromptAt
	sessionTodoList := s.sessionTodoList
	toolGuidesDir := s.toolGuidesDir
	useNativeFunctions := s.useNativeFunctions
	adaptiveFilteredTools := s.adaptiveFilteredTools
	reuseLookup := ReuseLookupResult{}
	lastReuseLookupMsg := ""
	lastGeneratedSystemPrompt := ""
	guidesPrepared := false
	transientCompressionAttempted := false
	var cachedTurnGuides []string
	preparedExplicitGuideKey := ""
	toolLimitFinalizing := false
	conversationRecall, recalledHistoryTokens := buildConversationRecallMessage(shortTermMem, sessionID, initialUserMsg, req.Model)
	req.Messages = insertConversationRecall(req.Messages, conversationRecall)
	taskAnchorIndex := latestGenuineUserIndex(req.Messages)
	taskAnchorText := ""
	if taskAnchorIndex >= 0 {
		taskAnchorText = messageText(req.Messages[taskAnchorIndex])
	}

	var requestBudget *RequestBudget

	loopStartedAt := time.Now()
	s.loopStartedAt = loopStartedAt
	loopIterationCount := 0
	personalityPrepared := false
	var personalityBasis *memory.PersonalitySnapshot
	personaBoosterTicked := false
	var personaBoosterTurnPrompt personaBoosterPrompt
	for {
		if err := ctx.Err(); err != nil {
			return openai.ChatCompletionResponse{}, err
		}
		if (runCfg.IsCoAgent || isCoAgentSession(sessionID)) && runCfg.CoAgentTokenLimit > 0 && sessionTokens >= runCfg.CoAgentTokenLimit {
			return openai.ChatCompletionResponse{}, fmt.Errorf("co-agent token limit reached: %d of %d", sessionTokens, runCfg.CoAgentTokenLimit)
		}
		if runCfg.Checkpoint != nil {
			if err := runCfg.Checkpoint(req.Messages); err != nil {
				return openai.ChatCompletionResponse{}, fmt.Errorf("save agent continuation: %w", err)
			}
		}
		maxLoopIterations := 100
		if runCfg.IterationLimit > 0 {
			maxLoopIterations = min(runCfg.IterationLimit, 750)
		}
		if runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.BeforeIteration != nil {
			if err := runCfg.ExecutionHooks.BeforeIteration(ctx); err != nil {
				return openai.ChatCompletionResponse{}, err
			}
		}
		loopIterationCount++
		if s.gameMakerDuplicateBlocks >= maxGameMakerDuplicateBlocks {
			return openai.ChatCompletionResponse{}, fmt.Errorf("game maker stopped after %d blocked duplicate tool requests; saved progress is retained", s.gameMakerDuplicateBlocks)
		}

		// Safety: prevent infinite loops
		if loopIterationCount > maxLoopIterations {
			s.currentLogger.Error("[Sync] Maximum loop iterations exceeded — aborting to prevent infinite loop", "iterations", loopIterationCount)
			broker.Send("error_recovery", i18n.T(cfg.Server.UILanguage, "backend.stream_error_recovery_loop_exceeded", maxLoopIterations))
			return openai.ChatCompletionResponse{}, fmt.Errorf("agent loop exceeded maximum iterations: %d", maxLoopIterations)
		}

		// Per-iteration flag: set when the XML fallback block has already appended an
		// assistant message to req.Messages this turn.  Used below to avoid adding a
		// duplicate assistant entry in the non-native tool-execution branch.
		xmlFallbackHandledThisTurn := false

		// Check for user interrupt
		if checkAndClearInterrupt(sessionID, loopStartedAt) {
			s.currentLogger.Warn("[Sync] User interrupted the agent — stopping immediately")
			broker.Send("thinking", i18n.T(cfg.Server.UILanguage, "backend.stream_thinking_stopped_by_user"))
			stopContent := "⏹ Stopped."
			// Persist the stop event so the agent remembers it was stopped
			if shortTermMem != nil {
				msgID, stopErr := shortTermMem.InsertMessage(sessionID, openai.ChatMessageRoleAssistant, stopContent, false, false)
				if stopErr != nil {
					s.currentLogger.Error("Failed to persist stop message to SQLite", "error", stopErr)
				}
				if sessionID == "default" && historyManager != nil && ShouldAppendHistoryMessage(msgID, stopErr) {
					historyManager.Add(openai.ChatMessageRoleAssistant, stopContent, msgID, false, false)
				}
			}
			return openai.ChatCompletionResponse{
				ID:      "stop-" + sessionID,
				Object:  "chat.completion",
				Created: time.Now().Unix(),
				Model:   req.Model,
				Choices: []openai.ChatCompletionChoice{{
					Index: 0,
					Message: openai.ChatCompletionMessage{
						Role:    openai.ChatMessageRoleAssistant,
						Content: stopContent,
					},
					FinishReason: openai.FinishReasonStop,
				}},
			}, nil
		}
		if finishCompletedRun(s) {
			return openai.ChatCompletionResponse{}, ctx.Err()
		}

		// Revive logic: If idle in maintenance for too long, poke the agent.
		if isMaintenance && time.Since(lastActivity) > time.Duration(cfg.CircuitBreaker.MaintenanceTimeoutMinutes)*time.Minute {
			s.currentLogger.Warn("[Sync] Maintenance idle for too long, injecting revive prompt", "minutes", cfg.CircuitBreaker.MaintenanceTimeoutMinutes)
			reviveMsg := "You are idle in maintenance mode. Finish your tasks or return to the standard supervisor flow."
			req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: reviveMsg})
			lastActivity = time.Now() // Reset timer
		}

		// Refresh maintenance status to account for mid-loop handovers
		isMaintenance = isMaintenance || tools.IsBusy()
		flags.IsMaintenanceMode = isMaintenance

		// Caching the logger to avoid opening file on every iteration (leaking FDs)
		if isMaintenance && s.currentLogger == nil {
			logPath := filepath.Join(cfg.Logging.LogDir, "maintenance.log")
			if l, err := loggerPkg.SetupWithFile(true, logPath, true); err == nil {
				s.currentLogger = l.Logger
			}
		}
		if s.currentLogger == nil {
			s.currentLogger = logger
		}

		if shortTermMem != nil && (loopIterationCount == 1 || loopIterationCount%10 == 0) {
			if err := newAgentActionLedger(shortTermMem, s.currentLogger, broker, sessionID, runCfg.MessageSource).MarkStalledActions(defaultAgentActionStallTimeout); err != nil {
				s.currentLogger.Debug("Failed to mark stalled agent actions", "error", err)
			}
		}

		s.currentLogger.Debug("[Sync] Agent loop iteration starting", "is_maintenance", isMaintenance, "lock_exists", tools.IsBusy())

		if lastResponseWasTool {
			ragToolIterationsSinceLastRefresh++
		}

		// Tool results are appended as user-role messages; keep loop-scoped context anchored
		// to the original human request instead of the latest tool output.
		lastUserMsg := initialUserMsg
		userEmotionTrigger, userEmotionTriggerDetail, userInactivityHours := detectUserEmotionTrigger(lastUserMsg, shortTermMem, sessionID)

		// Process queued tool calls from multi-tool responses (skip LLM for these)
		if len(pendingTCs) > 0 {
			if stopErr := toolDispatchStopReason(s, ctx, pendingTCs[0]); stopErr != nil {
				appendSkippedNativeResults(s, shortTermMem, historyManager, sessionID, broker, `{"status":"skipped","code":"tool_batch_stopped","message":"Run cancelled or execution limit reached."}`)
				req = s.req
				return openai.ChatCompletionResponse{}, stopErr
			}
			if processPendingToolCalls(s, ctx, lastUserMsg) {
				pendingTCs = s.pendingTCs
				homepageUsedInChain = s.homepageUsedInChain
				turnToolNames = s.turnToolNames
				turnToolSummaries = s.turnToolSummaries
				lastActivity = s.lastActivity
				sessionTodoList = s.sessionTodoList
				coreMemDirty = s.coreMemDirty
				recentTools = s.recentTools
				lastResponseWasTool = s.lastResponseWasTool
				req = s.req
				flags = s.flags
				if boundaryResponse, boundaryErr, stopped := s.toolRunBoundary(ctx); stopped {
					req = s.req
					return boundaryResponse, boundaryErr
				}
				continue
			}
		}

		flags.ManagedSitesContext = "" // Managed inventory is a request-local required addendum below.
		flags.ReuseContext = ""
		if !runCfg.IsMission && !runCfg.IsCoAgent && !isAutonomousRun {
			trimmedReuseQuery := strings.TrimSpace(lastUserMsg)
			if trimmedReuseQuery != "" {
				if trimmedReuseQuery != lastReuseLookupMsg {
					reuseLookup = buildReuseLookup(trimmedReuseQuery, shortTermMem, s.runCfg.CheatsheetDB, s.currentLogger)
					lastReuseLookupMsg = trimmedReuseQuery
				}
				if shouldInjectReuseLookupPrompt(trimmedReuseQuery, reuseLookup) {
					flags.ReuseContext = reuseLookup.Prompt
				}
			}
		}

		// Load Personality Meta
		var meta memory.PersonalityMeta
		if personalityEnabled {
			meta = prompts.GetCorePersonalityMeta(cfg.Directories.PromptsDir, flags.CorePersonality)
		}
		if personalityEnabled && shortTermMem != nil && !personalityPrepared {
			personalityPrepared = true
			if !runCfg.SuppressTurnSideEffects {
				syncEnvironmentAffect(shortTermMem, cfg, runCfg.PlannerDB, isAutonomousRun, userInactivityHours, s.currentLogger)
			}
			personalityBasis = prepareTurnEmotion(ctx, runCfg, flags, lastUserMsg, meta, s.currentLogger)
		}
		emotionPolicy := emotionBehaviorPolicy{}
		if !runCfg.IsMission && !isAutonomousRun && personalityEnabled && shortTermMem != nil {
			emotionPolicy = deriveEmotionBehaviorPolicy(shortTermMem, emotionSynthesizer, meta, flags.MessageSource, lastUserMsg)
		}

		// Circuit breaker - berechne Basis-Limit (Tool-spezifische Anpassungen erfolgen später wenn tc bekannt ist)
		effectiveMaxCalls := calculateEffectiveMaxCalls(runCfg, ToolCall{}, homepageUsedInChain, personalityEnabled, shortTermMem, s.currentLogger)

		if s.toolCallCount >= effectiveMaxCalls {
			if !toolLimitFinalizing {
				s.currentLogger.Warn("[Sync] Circuit breaker triggered", "count", s.toolCallCount, "limit", effectiveMaxCalls)
				breakerMsg := fmt.Sprintf("CIRCUIT BREAKER: You have reached the maximum of %d consecutive tool calls. You MUST now summarize your progress and respond to the user with a final answer.", effectiveMaxCalls)
				req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleSystem, Content: breakerMsg})
				toolLimitFinalizing = true
			}
			if runCfg.StableSystemPrompt {
				// Keep the cacheable tool catalog. Dispatch below still rejects
				// every native or textual tool call from this final response.
				req.ToolChoice = "none"
			} else {
				req.Tools = nil
			}
		}

		s.req = req
		s.pendingTCs = pendingTCs
		s.explicitTools = explicitTools
		requiredSchemas := requiredToolSchemasForState(s)
		if !toolLimitFinalizing && discoveryReinjectsSchemas(runCfg, useNativeFunctions) {
			ff := buildToolFeatureFlags(runCfg, toolingPolicy)
			s.nativeSchemaSnapshot = BuildNativeToolSchemaSnapshot(cfg.Directories.SkillsDir, manifest, ff, s.currentLogger)
			all := filterSchemasByAllowedTools(s.nativeSchemaSnapshot.FullSchemas(), runCfg.AllowedTools)
			requested := ConsumeDiscoverRequestedTools(runCfg.DiscoveryRunID)
			s.discoverRequestedTools = recordRequestedTools(s.discoverRequestedTools, requested)
			s.discoverRequestOrder = recordRequestOrder(s.discoverRequestOrder, requested)
			available := stringSet(toolSchemaNames(all))
			var retained []openai.Tool
			for _, schema := range req.Tools {
				if schema.Function != nil && available[schema.Function.Name] {
					retained = append(retained, schema)
				}
			}
			req.Tools = restoreAdaptiveSwapPartners(retained, all, s.adaptiveSwapped)
			wanted := stringSet(requested)
			present := stringSet(toolSchemaNames(req.Tools))
			for _, schema := range all {
				if schema.Function != nil && wanted[schema.Function.Name] && !present[schema.Function.Name] {
					req.Tools = append(req.Tools, schema)
				}
			}
			outputRef := s.adaptivePlan != nil && messagesCarryOutputRef(req.Messages)
			req.Tools = outputRefCandidateSchemas(req.Tools, all, outputRef)
			if toolingPolicy.StructuredOutputsEnabled {
				req.Tools = strictSchemasForActiveTools(s.nativeSchemaSnapshot, req.Tools)
			}
			maxAdaptive := toolingPolicy.EffectiveMaxAdaptiveTools
			if !cfg.Agent.AdaptiveTools.Enabled {
				maxAdaptive = 0
			}
			// The refresh keeps the classes of the first selection (adaptive
			// plan): the soft, generator and history tools, the tools used since
			// and the requested ones stay, and the ranking is the first one.
			// Tools kept from the session are never swapped out; without a plan a
			// kept or requested non-displacing tool is ranked like any other kept
			// or requested tool (toolSchemaFilterOptions.SwapProtectedTools).
			filterOptions := adaptiveRefreshFilterOptions(adaptiveRefreshInput{
				Config:          cfg,
				RunConfig:       runCfg,
				Features:        ff,
				Plan:            s.adaptivePlan,
				OutputRef:       outputRef,
				Tools:           req.Tools,
				Requested:       requested,
				RequestOrder:    s.discoverRequestOrder,
				Pinned:          s.discoverRequestedTools,
				SessionUsed:     s.sessionUsedTools,
				Recent:          recentNativeToolNamesFromMessages(req.Messages, cfg.Agent.AdaptiveTools.SessionToolRetentionTurns),
				InitFiltered:    s.adaptiveInitFiltered,
				MaxAdaptive:     maxAdaptive,
				MaxTotal:        toolingPolicy.EffectiveMaxTotalTools,
				MaxSchemaTokens: toolingPolicy.EffectiveMaxSchemaTokens,
				AdditiveTools:   s.adaptiveAdditiveTools,
				AdditiveSwaps:   s.adaptiveSwaps,
			})
			filterOptions.HardAlwaysTools = sortedKeys(requiredSchemas)
			filtered := filterToolSchemasWithReport(req.Tools, filterOptions, s.currentLogger)
			req.Tools = filtered.Tools
			s.adaptiveSwapped = recordAdaptiveSwaps(s.adaptiveSwapped, filtered.Report)
		}
		req.Tools = scopedCatalogSchemas(req.Tools, s.makeDispatchContext(s.currentLogger))

		// Resolve the budget for the exact request shape of this iteration. Tool
		// schemas can disappear at the circuit breaker, which may make an
		// additional (and smaller) failover route eligible. Re-resolving before
		// every prompt build keeps the route invariant true throughout the chain
		// and gives optional schemas another chance to shed as history grows.
		s.req = req
		s.flags = flags
		if runCfg.PreparedPrompt != nil {
			for _, tool := range req.Tools {
				if tool.Function != nil {
					requiredSchemas[tool.Function.Name] = true
				}
			}
		}
		budgetRequest := req
		if lastGeneratedSystemPrompt != "" && len(budgetRequest.Messages) > 0 &&
			budgetRequest.Messages[0].Role == openai.ChatMessageRoleSystem && budgetRequest.Messages[0].Content == lastGeneratedSystemPrompt {
			budgetRequest.Messages = budgetRequest.Messages[1:]
		}
		if runCfg.PreparedPrompt != nil {
			budgetRequest.Messages = minimumPreparedMessages(budgetRequest.Messages)
		}
		budgeted, budgetedTools, budgetDroppedTools, budgetErr := prepareRequestBudgetAndTools(
			ctx, cfg, client, budgetRequest, requiredSchemas, tokenCache, s.currentLogger,
		)
		if budgetErr != nil {
			return openai.ChatCompletionResponse{}, budgetErr
		}
		requestBudget = budgeted
		s.requestBudget = budgeted
		req.MaxTokens = requestBudget.CompletionReserve
		if len(budgetDroppedTools) > 0 {
			req.Tools = budgetedTools
			adaptiveFilteredTools = uniqueStrings(append(adaptiveFilteredTools, budgetDroppedTools...))
			flags.ActiveNativeTools = toolSchemaNames(req.Tools)
			flags.AdaptiveFilteredTools = append([]string(nil), adaptiveFilteredTools...)
			allSchemas := filterSchemasByAllowedTools(s.nativeSchemaSnapshot.FullSchemas(), runCfg.AllowedTools)
			if runCfg.VaultSecretPrompter == nil {
				allSchemas = filterSchemasByName(allSchemas, "request_vault_secret")
			}
			setRunDiscoverToolsState(s.makeDispatchContext(s.currentLogger), allSchemas, req.Tools)
			s.currentLogger.Info("[RequestBudget] Shed optional tool schemas before prompt construction",
				"dropped_count", len(budgetDroppedTools), "remaining_count", len(req.Tools))
		}
		s.req = req
		s.flags = flags
		s.adaptiveFilteredTools = adaptiveFilteredTools
		allCatalogSchemas := filterSchemasByAllowedTools(s.nativeSchemaSnapshot.FullSchemas(), runCfg.AllowedTools)
		if runCfg.VaultSecretPrompter == nil {
			allCatalogSchemas = filterSchemasByName(allCatalogSchemas, "request_vault_secret")
		}
		setRunDiscoverToolsState(s.makeDispatchContext(s.currentLogger), allCatalogSchemas, req.Tools)

		flags.ActiveProcesses = GetActiveProcessStatus(registry)

		// Load Core Memory (cached, invalidated when manage_memory is called
		// or when the DB timestamp has changed due to external modifications).
		if shortTermMem != nil && runCfg.PreparedPrompt == nil {
			dbUpdatedAt, err := shortTermMem.GetCoreMemoryUpdatedAt()
			if err == nil && !dbUpdatedAt.IsZero() && !coreMemUpdatedAt.IsZero() && !dbUpdatedAt.Equal(coreMemUpdatedAt) {
				coreMemDirty = true
			}
			if ShouldReloadCoreMemory(coreMemDirty, coreMemLoadedAt, dbUpdatedAt, coreMemUpdatedAt) {
				coreMemCache = shortTermMem.ReadCoreMemory()
				coreMemLoadedAt = time.Now()
				if err == nil {
					coreMemUpdatedAt = dbUpdatedAt
				}
				coreMemDirty = false
			}
		}

		// Extract explicit workflow tools if present (populated from previous iteration's <workflow_plan> tag)
		// explicitTools is persistent across loop iterations

		// Prepare Dynamic Tool Guides. lastUserMsg remains the immutable human
		// intent; text-mode tool results may be user-role transport messages but
		// are never allowed to steer retrieval or prompt policy.
		s.lastUserMsg = lastUserMsg
		if shouldInjectCodingRules(lastUserMsg) {
			flags.RequiresCoding = true
		}

		// Get the mood trigger context from the message history
		triggerValue := ""
		if runCfg.HumanInput.Valid() {
			triggerValue = runCfg.HumanInput.Text
		}
		moodTrigger := func() string { return triggerValue }

		// Note: The call to PrepareDynamicGuides will happen after the response is received
		// We initialize flags.PredictedGuides now with empty explicit tools to satisfy builder.go for the first prompt.
		// Relevant optional guides remain eligible in every prompt tier.
		preliminaryTierFlags := prompts.ContextFlags{
			MessageCount:      len(req.Messages),
			IsErrorState:      flags.IsErrorState,
			RequiresCoding:    flags.RequiresCoding,
			RecentlyUsedTools: recentTools,
			PredictedGuides:   explicitTools,
		}
		preliminaryTier := prompts.DetermineTierAdaptive(&preliminaryTierFlags)
		guidePreparation := classifyTurnGuidePreparation(shouldSuppressCoAgentTools(runCfg), preliminaryTier, explicitTools)
		if runCfg.PreparedPrompt != nil {
			guidePreparation = turnGuidesNotEligible
		}
		explicitGuideKey := strings.Join(uniqueStrings(explicitTools), "\x00")
		if guidesPrepared {
			if explicitGuideKey != preparedExplicitGuideKey && len(explicitTools) > 0 && !shouldSuppressCoAgentTools(runCfg) {
				// A workflow plan may activate explicit tools after the turn's one
				// semantic search. Load only those local manuals and merge them at
				// highest priority without issuing another vector/heuristic search.
				incrementalStrategy := toolingPolicy.EffectiveGuideStrategy
				incrementalStrategy.SkipTools = nil
				incrementalStrategy.AllowedTools = append([]string(nil), flags.EnabledNativeTools...)
				incrementalStrategy.DisableRecentHeuristics = true
				incrementalStrategy.DisableStatisticalHeuristics = true
				incrementalStrategy.DisableFrequencyHeuristics = true
				incrementalStrategy.Flags = &flags
				explicitGuides := prompts.PrepareDynamicGuidesWithStrategyContext(
					ctx, nil, nil, lastUserMsg, "", toolGuidesDir, nil, explicitTools,
					toolingPolicy.EffectiveMaxToolGuides, incrementalStrategy, s.currentLogger,
				)
				cachedTurnGuides = mergeTurnGuideSnapshot(explicitGuides, cachedTurnGuides, toolingPolicy.EffectiveMaxToolGuides)
			}
			preparedExplicitGuideKey = explicitGuideKey
			flags.OptimizerEnabled = cfg.Agent.OptimizerEnabled
			flags.PredictedGuides = append([]string(nil), cachedTurnGuides...)
		} else if guidePreparation == turnGuidesResolvedWithoutSearch {
			flags.PredictedGuides = nil
		} else if guidePreparation == turnGuidesSearchEligible {
			// Keep relevant workflow guidance even when native schemas are present.
			guideStrategy := toolingPolicy.EffectiveGuideStrategy
			guideStrategy.SkipTools = nil
			if len(flags.EnabledNativeTools) > 0 {
				guideStrategy.AllowedTools = append([]string(nil), flags.EnabledNativeTools...)
			}
			guideStrategy.Flags = &flags
			flags.PredictedGuides = prompts.PrepareDynamicGuidesWithStrategyContext(
				ctx,
				longTermMem,
				shortTermMem,
				lastUserMsg,
				lastTool,
				toolGuidesDir,
				recentTools,
				explicitTools,
				toolingPolicy.EffectiveMaxToolGuides,
				guideStrategy,
				s.currentLogger,
			)
		} else {
			flags.PredictedGuides = nil
		}
		if !guidesPrepared && guidePreparation != turnGuidesNotEligible {
			cachedTurnGuides = append([]string(nil), flags.PredictedGuides...)
			preparedExplicitGuideKey = explicitGuideKey
			guidesPrepared = true
		}
		memorySnapshotWasDirty := s.turnSnapshot.MemoryDirty
		turnMemoryCandidates, turnPendingActions, memorySnapshotRestored := s.turnSnapshot.restoreMemory(&flags)
		retrievalPromptTokens := 0
		if !memorySnapshotRestored {
			turnMemoryCandidates = make(map[string]string)
			turnPendingActions = make([]memory.EpisodicMemory, 0, 2)

			// Automatic RAG: retrieve relevant long-term memories for the immutable
			// human intent. The completed snapshot is reused across the tool chain.
			flags.RetrievedMemories = ""
			flags.PredictedMemories = ""
			flags.KnowledgeContext = ""
			flags.AvailableMemoryContextIndex = ""
			flags.AvailableKnowledgeContextIndex = ""
			flags.RecentActivityOverview = ""
			var topMemories []string
			var topRankedMemories []rankedMemory
			failedMemorySearch := false
			// The follow-up sections trail the memories in flags.RetrievedMemories.
			// They are read first so memory packing leaves their room free.
			var followUpSections []string
			if !runCfg.IsMission && !isAutonomousRun && lastUserMsg != "" && shortTermMem != nil {
				var pendingActions []memory.EpisodicMemory
				followUpSections, pendingActions = buildFollowUpPromptSections(shortTermMem, lastUserMsg)
				turnPendingActions = append(turnPendingActions, pendingActions...)
			}
			if !runCfg.IsMission && !isAutonomousRun && longTermMem != nil && shouldUseRAGForMessage(lastUserMsg) && shouldRefreshTurnMemory(memorySnapshotWasDirty, lastUserMsg, ragLastUserMsg, ragToolIterationsSinceLastRefresh, lastResponseWasTool) {
				ragSettings := resolveMemoryAnalysisSettings(cfg, shortTermMem)
				useHelperRAGBatch := helperManager != nil && ragSettings.Enabled && ragSettings.QueryExpansion && ragSettings.LLMReranking
				ragQuery := resolveInitialRAGQuery(lastUserMsg, useHelperRAGBatch, func(query string) string {
					return expandQueryForRAG(ctx, cfg, s.currentLogger, query, shortTermMem)
				})
				ragLastUserMsg = lastUserMsg
				ragToolIterationsSinceLastRefresh = 0

				// Over-fetch candidates (6, or 8 with the helper batch) and re-rank
				// them. Below, the top MaxEssentialMemories (default 1) are served in
				// prompt form; with on-demand retrieval the rest become teasers.
				RecordRetrievalEventForScope(telemetryScope, "rag_auto_attempt")
				autoRetrievalStart := time.Now()
				searchLimit := 6
				if useHelperRAGBatch {
					searchLimit = 8
				}
				memories, docIDs, similarities, err := searchSimilarWithScores(ctx, longTermMem, ragQuery, searchLimit, "tool_guides", "documentation")
				ranked, rankErr := rankMemoryCandidatesWithScoresContext(ctx, memories, docIDs, similarities, shortTermMem, usedMemoryDocIDs, time.Now())
				err = errors.Join(err, rankErr)
				failedMemorySearch = err != nil && len(ranked) == 0
				RecordRetrievalEventForScope(telemetryScope, "rag_auto_latency:"+retrievalLatencyBucket(time.Since(autoRetrievalStart)))
				if err != nil {
					RecordRetrievalEventForScope(telemetryScope, "rag_auto_error")
					s.currentLogger.Warn("[RAG] Memory retrieval incomplete", "error", err)
				}
				if ctx.Err() == nil && (err == nil || len(ranked) > 0) {
					if useHelperRAGBatch {
						batchCtx, batchCancel := context.WithTimeout(ctx, helperRAGBatchTimeout)
						if decisionRanked, used := tryHelperRAG(batchCtx, runCfg, helperManager, ranked, lastUserMsg); used {
							ranked = decisionRanked
							batchCancel()
						} else {
							var batchResult helperRAGBatchResult
							batchErr := batchCtx.Err()
							if batchErr == nil {
								batchResult, batchErr = helperManager.AnalyzeRAG(batchCtx, lastUserMsg, ranked)
							}
							batchCancel()
							if batchErr != nil {
								helperManager.ObserveFallback("rag_batch", batchErr.Error())
								// Keep the already-ranked vector results. Chaining query expansion,
								// another embedding search, and a second LLM reranker after an
								// optional helper timeout made the interactive path progressively
								// slower while the same provider was unhealthy.
							} else {
								if helperQuery := strings.TrimSpace(batchResult.SearchQuery); helperQuery != "" && !strings.EqualFold(helperQuery, strings.TrimSpace(lastUserMsg)) {
									ragQuery = helperQuery
									extraMemories, extraDocIDs, extraSimilarities, extraErr := searchSimilarWithScores(ctx, longTermMem, ragQuery, 4, "tool_guides", "documentation")
									if extraErr != nil {
										s.currentLogger.Warn("[RAG] Additional memory retrieval incomplete", "error", extraErr)
										RecordRetrievalEventForScope(telemetryScope, "rag_auto_error")
									}
									if ctx.Err() == nil && len(extraMemories) > 0 {
										extraRanked, rankErr := rankMemoryCandidatesWithScoresContext(ctx, extraMemories, extraDocIDs, extraSimilarities, shortTermMem, usedMemoryDocIDs, time.Now())
										if rankErr != nil {
											s.currentLogger.Warn("[RAG] Additional memory retrieval skipped", "error", rankErr)
											RecordRetrievalEventForScope(telemetryScope, "rag_auto_error")
										}
										existing := make(map[string]struct{}, len(ranked))
										for _, item := range ranked {
											existing[item.docID] = struct{}{}
										}
										for _, item := range extraRanked {
											if _, ok := existing[item.docID]; ok {
												continue
											}
											existing[item.docID] = struct{}{}
											ranked = append(ranked, item)
										}
									}
								}
								ranked = applyHelperRAGScores(s.currentLogger, ranked, batchResult)
							}
						}
					} else {
						// LLM re-ranking: blend LLM relevance scores with policy-ranked scores
						ranked = rerankRecalled(ctx, runCfg, cfg, s.currentLogger, ranked, lastUserMsg, shortTermMem)
					}

					// For short queries (<40 bytes), drop memories below a soft score
					// threshold (0.50) so that semantically-similar but contextually-
					// irrelevant old memories (e.g. "versuche es erneut" matching old
					// error messages) are not injected. If nothing reaches the threshold
					// the turn simply gets no retrieved memory.
					before := len(ranked)
					ranked = filterShortQueryRAGMemories(lastUserMsg, ranked)
					if len(ranked) < before {
						s.currentLogger.Debug("[RAG] Short-query filter applied", "before", before, "after", len(ranked))
					}

					onDemandRetrieval := cfg.Tools.Memory.OnDemandRetrieval
					servedRanked, availableRanked := selectRAGMemoriesForOnDemand(ranked, onDemandRetrieval, s.currentLogger)
					if onDemandRetrieval.Enabled {
						flags.AvailableMemoryContextIndex = appendAvailableContextIndex(
							flags.AvailableMemoryContextIndex,
							buildAvailableMemoryIndex(availableRanked, onDemandRetrieval.MaxAvailableChars),
							onDemandRetrieval.MaxAvailableChars,
						)
					}
					wantsDeepDetails := wantsDetailedMemory(lastUserMsg)
					ragEntries := buildAggressiveRAGPromptEntriesWithin(servedRanked, wantsDeepDetails, func(docID string) (string, error) {
						return longTermMem.GetByID(docID)
					}, ragMemoryBudgetAfterSections(followUpSections))
					// Only memories that made it into the prompt count as used.
					recordPackedRAGMemories(shortTermMem, sessionID, usedMemoryDocIDs, servedRanked, ragEntries)
					for _, entry := range ragEntries {
						topMemories = append(topMemories, entry.text)
						fusionMemory := rankedMemory{text: entry.text, docID: entry.docID}
						for _, ranked := range servedRanked {
							if ranked.docID == entry.docID {
								fusionMemory = ranked
								break
							}
						}
						topRankedMemories = append(topRankedMemories, fusionMemory)
						if entry.docID != "" {
							turnMemoryCandidates[entry.docID] = entry.text
						}
					}
					flags.RetrievedMemories = strings.Join(topMemories, "\n---\n")
					if flags.RetrievedMemories != "" {
						retrievalPromptTokens += tokenCache.Count(flags.RetrievedMemories, req.Model)
						RecordRetrievalEventForScope(telemetryScope, "rag_auto_hit")
						RecordRetrievalEventForScope(telemetryScope, "rag_auto_source:ltm")
					} else {
						RecordRetrievalEventForScope(telemetryScope, "rag_auto_filtered_out")
					}
					s.currentLogger.Debug("[Sync] RAG: Retrieved memories (recency-boosted)", "count", len(servedRanked), "candidates", len(ranked))
				} else {
					RecordRetrievalEventForScope(telemetryScope, "rag_auto_miss")
				}

				// Phase A4: Record interaction pattern for temporal learning
				if shortTermMem != nil {
					topic := lastUserMsg
					if len(topic) > 80 {
						topic = topic[:80]
					}
					_ = shortTermMem.RecordInteraction(topic)
				}

				// Phase B: Predictive pre-fetch based on temporal patterns + tool transitions
				// Deduplicate against already-retrieved memories to avoid wasting tokens
				if shortTermMem != nil {
					now := time.Now()
					temporalPredictions, err := shortTermMem.PredictNextQuery(lastTool, now.Hour(), int(now.Weekday()), 1)
					if err == nil && len(temporalPredictions) > 0 {
						predictions := buildPredictiveMemoryQueries(lastUserMsg, lastTool, temporalPredictions, 1)
						if len(predictions) == 0 {
							predictions = temporalPredictions
						}
						// Build set of already-retrieved memory texts for dedup
						retrievedSet := make(map[string]struct{})
						for _, r := range topMemories {
							retrievedSet[r] = struct{}{}
						}

						var predictedResults []string
						RecordRetrievalEventForScope(telemetryScope, "rag_predictive_attempt")
						predictiveStart := time.Now()
						hadPredictiveError := false
						type predictiveFetch struct {
							mem   string
							docID string
							err   error
						}
						fetches := make([]predictiveFetch, len(predictions))

						g, _ := errgroup.WithContext(ctx)
						g.SetLimit(3)
						for i, pred := range predictions {
							i, pred := i, pred
							g.Go(func() error {
								ranked, pErr := searchRankedMemoriesOnly(ctx, longTermMem, shortTermMem, pred, 1, usedMemoryDocIDs, time.Now())
								if pErr != nil {
									fetches[i].err = pErr
								}
								if ctx.Err() == nil && len(ranked) > 0 {
									fetches[i].mem = ranked[0].text
									fetches[i].docID = ranked[0].docID
								}
								return nil
							})
						}
						_ = g.Wait()

						for _, f := range fetches {
							if len(predictedResults) >= 1 {
								break
							}
							if f.err != nil {
								hadPredictiveError = true
							}
							if f.mem == "" {
								continue
							}
							if f.docID != "" && usedMemoryDocIDs[f.docID] > 0 {
								continue
							}
							if _, dup := retrievedSet[f.mem]; dup {
								continue
							}
							servedMemory, ok := preparePredictiveMemoryForPrompt(f.mem)
							if !ok {
								continue
							}
							servedMemory = completeMemoryForPrompt(servedMemory, f.docID, aggressivePredictedMemoriesChars)
							predictedResults = append(predictedResults, servedMemory)
							retrievedSet[f.mem] = struct{}{} // prevent intra-prediction duplicates
							if f.docID != "" && shortTermMem != nil {
								usedMemoryDocIDs[f.docID]++
								_ = shortTermMem.RecordMemoryUsage(f.docID, "ltm_predicted", sessionID, 0, false)
								turnMemoryCandidates[f.docID] = servedMemory
							}
						}
						RecordRetrievalEventForScope(telemetryScope, "rag_predictive_latency:"+retrievalLatencyBucket(time.Since(predictiveStart)))
						if hadPredictiveError {
							RecordRetrievalEventForScope(telemetryScope, "rag_predictive_error")
						}
						if len(predictedResults) > 0 {
							flags.PredictedMemories = strings.Join(predictedResults, "\n---\n")
							retrievalPromptTokens += tokenCache.Count(flags.PredictedMemories, req.Model)
							RecordRetrievalEventForScope(telemetryScope, "rag_predictive_hit")
							RecordRetrievalEventForScope(telemetryScope, "rag_predictive_source:ltm_predicted")
							s.currentLogger.Debug("[Sync] Predictive RAG: Pre-fetched memories", "count", len(predictedResults), "predictions", predictions, "temporal_predictions", temporalPredictions)
						} else {
							RecordRetrievalEventForScope(telemetryScope, "rag_predictive_miss")
						}
					}
				}

			}

			if len(usedMemoryDocIDs) > 500 {
				usedMemoryDocIDs = make(map[string]int)
			}

			// For capability/availability queries, RAG was intentionally skipped.
			// Inject a live-state policy note so the agent knows not to rely on any
			// stale memory it may have encountered in the conversation history.
			if !runCfg.IsMission && !isAutonomousRun && lastUserMsg != "" && isCapabilityQuery(lastUserMsg) && flags.RetrievedMemories == "" {
				flags.RetrievedMemories = "[Memory Policy] This query concerns agent capabilities or tool/integration availability. " +
					"The authoritative source is the CURRENT TOOL SCHEMA in this context — NOT past memory entries. " +
					"Memory about tool availability is always considered potentially stale. " +
					"If you are unsure whether a tool is present, use discover_tools first. Do not guess, improvise, or attempt hidden tools blindly."
				s.currentLogger.Debug("[RAG] Capability query: injecting live-state policy hint")
			}

			// Pending follow-ups use their own topic matcher. Generic retry phrases
			// intentionally produce no match and cannot reactivate stale work.
			// The sections were read before the memories were packed (followUpSections),
			// whose budget already reserves their room.
			flags.RetrievedMemories = appendPromptSections(flags.RetrievedMemories, followUpSections)

			if !runCfg.IsMission && !isAutonomousRun && shortTermMem != nil {
				if overview, err := shortTermMem.BuildRecentActivityPromptOverview(3); err == nil {
					if len(selectRelevantRecentMemoryLines(lastUserMsg, []string{overview}, 1)) > 0 {
						flags.RecentActivityOverview = compactMemoryForPrompt(overview, aggressiveRecentOverviewChars)
					}
				}
			}

			// Knowledge Graph context injection: search for relevant entities
			if !runCfg.IsMission && !isAutonomousRun && cfg.Tools.KnowledgeGraph.Enabled && cfg.Tools.KnowledgeGraph.PromptInjection && kg != nil && lastUserMsg != "" {
				maxNodes := cfg.Tools.KnowledgeGraph.MaxPromptNodes
				maxChars := cfg.Tools.KnowledgeGraph.MaxPromptChars
				if maxNodes <= 0 || maxNodes > 3 {
					maxNodes = 3
				}
				if maxChars <= 0 || maxChars > aggressiveKnowledgeContextChars {
					maxChars = aggressiveKnowledgeContextChars
				}
				onDemandRetrieval := cfg.Tools.Memory.OnDemandRetrieval
				if onDemandRetrieval.Enabled {
					availableKGNodes := onDemandRetrieval.MaxAvailableKGNodes
					if availableKGNodes < 0 {
						availableKGNodes = 0
					}
					availableChars := onDemandRetrieval.MaxAvailableChars
					if availableChars <= 0 {
						availableChars = aggressiveAvailableContextChars
					}
					searchNodes := 1 + availableKGNodes
					if searchNodes < maxNodes {
						searchNodes = maxNodes
					}
					kgResult, kgErr := kg.SearchForContextStructuredContext(ctx, lastUserMsg, searchNodes, maxChars+availableChars)
					if kgErr != nil {
						return openai.ChatCompletionResponse{}, kgErr
					}
					if len(kgResult.Nodes) > 0 {
						kg.RecordContextAccess(kgResult)
						if kgContext := kgResult.LimitNodes(0, 1).FormatContext(maxChars); kgContext != "" {
							flags.KnowledgeContext = kgContext
						}
						flags.AvailableKnowledgeContextIndex = appendAvailableContextIndex(
							flags.AvailableKnowledgeContextIndex,
							kgResult.LimitNodes(1, availableKGNodes).AvailableIndex(availableChars),
							availableChars,
						)
						s.currentLogger.Debug("[Sync] KG: Injected on-demand knowledge context", "direct_nodes", 1, "available_nodes", len(kgResult.Nodes)-1)
					}
				} else {
					kgContext, kgErr := kg.SearchForContextContext(ctx, lastUserMsg, maxNodes, maxChars)
					if kgErr != nil {
						return openai.ChatCompletionResponse{}, kgErr
					}
					if kgContext != "" {
						flags.KnowledgeContext = kgContext
						s.currentLogger.Debug("[Sync] KG: Injected knowledge context", "chars", len(kgContext))
					}
				}
			}

			// Retrieval Fusion: cross-reference RAG↔KG for bidirectional enrichment.
			// When both RAG and KG produced results, enrich each with the other's findings.
			if !runCfg.IsMission && !isAutonomousRun && cfg.Tools.KnowledgeGraph.Enabled && cfg.Tools.KnowledgeGraph.RetrievalFusion &&
				flags.RetrievedMemories != "" && flags.KnowledgeContext != "" &&
				longTermMem != nil && kg != nil {
				fusionBudget := fusionCharBudget
				if cfg.Tools.Memory.OnDemandRetrieval.Enabled {
					fusionBudget = fusionOnDemandCharBudget
				}
				fusionResult := applyRetrievalFusionWithBudget(ctx, topRankedMemories, flags.KnowledgeContext, longTermMem, shortTermMem, kg, s.currentLogger, fusionBudget)
				if len(fusionResult.EnrichedMemories) > 0 {
					if cfg.Tools.Memory.OnDemandRetrieval.Enabled {
						flags.AvailableMemoryContextIndex = appendAvailableContextIndex(
							flags.AvailableMemoryContextIndex,
							buildAvailableMemoryIndex(fusionResult.EnrichedMemories, fusionBudget),
							cfg.Tools.Memory.OnDemandRetrieval.MaxAvailableChars,
						)
					} else {
						if enriched := formatFusionMemoriesForPrompt(fusionResult.EnrichedMemories, fusionBudget); enriched != "" {
							flags.RetrievedMemories += "\n---\n" + enriched
						}
					}
				}
				if len(fusionResult.EnrichedKGContexts) > 0 {
					if cfg.Tools.Memory.OnDemandRetrieval.Enabled {
						flags.AvailableKnowledgeContextIndex = appendAvailableContextIndex(
							flags.AvailableKnowledgeContextIndex,
							formatFusionKGIndexes(fusionResult.EnrichedKGContexts, fusionBudget),
							cfg.Tools.Memory.OnDemandRetrieval.MaxAvailableChars,
						)
					} else {
						if enriched := formatFusionKGContextsForPrompt(fusionResult.EnrichedKGContexts, fusionBudget); enriched != "" {
							flags.KnowledgeContext += "\n" + enriched
						}
					}
				}
			}
			s.turnSnapshot.captureMemory(&flags, turnMemoryCandidates, turnPendingActions)
			s.turnSnapshot.MemoryDirty = failedMemorySearch
		}

		// Error Pattern Context: inject known errors when in error recovery state.
		// Phase A1/A2: Drop stale entries (>24h old without resolution), tag freshness
		// per entry, and reframe as hypotheses to re-test rather than constraints.
		if flags.IsErrorState && shortTermMem != nil {
			errPatterns, err := shortTermMem.GetRecentErrors(3)
			if err == nil && len(errPatterns) > 0 {
				now := time.Now().UTC()
				filtered := make([]memory.ErrorPattern, 0, len(errPatterns))
				for _, ep := range errPatterns {
					if ep.Resolution != "" {
						filtered = append(filtered, ep)
						continue
					}
					if ts, parseErr := time.Parse(time.RFC3339, ep.LastSeen); parseErr == nil {
						if now.Sub(ts) > 24*time.Hour {
							continue
						}
					}
					filtered = append(filtered, ep)
				}
				if len(filtered) > 0 {
					var epBuf strings.Builder
					epBuf.WriteString("Previously observed tool errors. Treat each as a hypothesis to re-test under current conditions, not as a constraint. They may already be fixed.\n")
					for _, ep := range filtered {
						age := formatErrorAge(ep.LastSeen, now)
						epBuf.WriteString(fmt.Sprintf("- [advisory, verify] Tool: %s | Error: %s | seen %dx", ep.ToolName, ep.ErrorMessage, ep.OccurrenceCount))
						if age != "" {
							epBuf.WriteString(fmt.Sprintf(" | last %s", age))
						}
						if ep.Resolution != "" {
							epBuf.WriteString(fmt.Sprintf(" | Resolution: %s", ep.Resolution))
						}
						epBuf.WriteString("\n")
					}
					flags.ErrorPatternContext = epBuf.String()
				}
			}
		}

		// Learned Rules injection — only in active mode; log_only skips injection.
		flags.LearnedRulesContext = ""
		if cfg.Agent.AutoLearning.Enabled && cfg.Agent.AutoLearning.Mode == "active" &&
			shortTermMem != nil && flags.Tier != "minimal" {
			// Use adaptive filtering: only rules relevant to recently used tools.
			recentTools := flags.RecentlyUsedTools
			if len(recentTools) == 0 {
				// Fallback: no tool filter, get top rules globally.
				recentTools = nil
			}
			rules, lrErr := shortTermMem.GetLearnedRulesForTools(recentTools, 3)
			if lrErr == nil && len(rules) > 0 {
				rules = deduplicateLearnedRules(rules)
				flags.LearnedRulesContext = buildLearnedRulesContext(rules, 120)
				flags.InjectedLearnedRules = append([]memory.LearnedRule(nil), rules...)
			}
		}

		// Phase D: Inject personality line before building system prompt
		if runCfg.PreparedPrompt == nil && !runCfg.StableSystemPrompt {
			s.learningContext = learningPromptContext(ctx, runCfg, s.initialUserMsg, req.Model)
			flags.LearnedRulesContext += s.learningContext
		} else {
			observation := learningPromptContext(ctx, runCfg, s.initialUserMsg, req.Model)
			req.Messages = replaceLearningObservation(req.Messages, s.learningContext, observation)
			s.learningContext = observation
		}
		if !runCfg.IsMission && !isAutonomousRun && personalityEnabled && shortTermMem != nil {
			if cfg.Personality.EngineV2 && loopIterationCount == 1 {
				// V2 Feature: Narrative Events based on Milestones & Loneliness
				processBehavioralEvents(shortTermMem, &req.Messages, sessionID, meta, s.currentLogger, runCfg.HumanInput)
			}
			flags.PersonalityLine = mergeEmotionBehaviorPrompt(shortTermMem.GetPersonalityLineWithMeta(cfg.Personality.EngineV2, meta), emotionPolicy)
			flags.CharacterNotes = shortTermMem.FormatCharacterNotesForPrompt(memory.MaxCharacterNotesInPrompt)
			flags.NarrativeVisible = shortTermMem.NarrativeVisible()

			// Emotion Synthesizer: inject latest emotional description
			if emotionDescription := latestEmotionDescription(shortTermMem, emotionSynthesizer); emotionDescription != "" {
				flags.EmotionDescription = emotionDescription
			}

			// Inner Voice: inject if available and not decayed. Excluded during
			// active tool-error recovery (strictly procedural prompt); successful
			// tool rounds keep it so the final answer sees it. The flags outlive
			// the iteration, so the gate decides afresh every time.
			flags.InnerVoice = ""
			if shouldInjectInnerVoiceIntoPrompt(cfg, s.recoveryState.ConsecutiveErrorCount, runCfg.IsMission, runCfg.IsCoAgent) {
				if iv, ivCategory := getInnerVoiceForPrompt(sessionID, cfg.Personality.InnerVoice.DecayTurns, cfg.Personality.InnerVoice.DecayMaxAgeSecs); iv != "" {
					flags.InnerVoice = iv
					// The category selects a fixed Go-written hint for the trusted
					// persona line; the free-text thought stays untrusted.
					hint := innerVoiceStanceHint(ivCategory)
					flags.PersonalityLine = mergeAdditionalPrompt(flags.PersonalityLine, hint)
					s.currentLogger.Info("[InnerVoice] Injecting inner voice into system prompt",
						"session_id", sessionID,
						"category", ivCategory,
						"stance_hint", hint != "",
						"content_len", len(iv))
				}
			}
		}

		// Persona booster: one tick per user turn. The phase text stays fixed for
		// all iterations of this turn; flags may be reloaded from s.flags, so the
		// fields are applied again on every iteration.
		if !personaBoosterTicked {
			personaBoosterTicked = true
			personaBoosterTurnPrompt = preparePersonaBoosterTurn(runCfg, flags, s.currentLogger, personaBoosterTurn{
				Now:             time.Now(),
				InactivityHours: userInactivityHours,
				MoodAvailable:   personalityEnabled && shortTermMem != nil,
			})
		}
		personaBoosterTurnPrompt.apply(&flags)

		// User Profiling: inject behavioral instruction + collected profile data
		if !runCfg.IsMission && !isAutonomousRun && cfg.Personality.UserProfiling {
			flags.UserProfilingEnabled = true
			if cfg.Personality.EngineV2 && shortTermMem != nil {
				flags.UserProfileSummary = shortTermMem.GetUserProfileSummary(cfg.Personality.UserProfilingThreshold)
				logger.Debug("User profiling enabled", "summaryLength", len(flags.UserProfileSummary), "threshold", cfg.Personality.UserProfilingThreshold)
			} else {
				logger.Debug("User profiling enabled (without profile summary - V2 engine disabled or no memory)")
			}
		}

		// Adaptive tier: adjust prompt complexity based on conversation length and context signals
		flags.MessageCount = len(req.Messages)
		flags.RecentlyUsedTools = recentTools
		flags.Tier = prompts.DetermineTierAdaptive(&flags)
		if runCfg.IsMission {
			flags.IsMission = true
			flags.Tier = "minimal"
		} else {
			adjustedTier := applyTelemetryAwarePromptTier(toolingPolicy, flags, flags.Tier)
			if adjustedTier != flags.Tier {
				RecordToolPolicyEventForScope(telemetryScope, "prompt_tier_compact")
				s.currentLogger.Info("[ToolingPolicy] Telemetry-aware prompt tier adjustment",
					"provider", telemetryScope.ProviderType,
					"model", telemetryScope.Model,
					"from", flags.Tier,
					"to", adjustedTier,
					"message_count", flags.MessageCount,
					"failure_rate", toolingPolicy.TelemetrySnapshot.FailureRate)
				flags.Tier = adjustedTier
			}
		}
		flags.IsDebugMode = cfg.Agent.DebugMode || GetDebugMode()                                                                       // re-check each iteration (toggleable at runtime)
		flags.IsVoiceMode = GetVoiceMode() && !s.voiceOutputSuppressed && !isAutonomousAgentRun(runCfg, sessionID) && !runCfg.IsMission // re-check each iteration (toggleable at runtime)
		if shouldInjectSpecialistAwareness(lastUserMsg, "") {
			flags.SpecialistsAvailable = specialistsAvailable(cfg)
			flags.SpecialistsStatus = buildSpecialistsStatus(cfg)
			flags.SpecialistsSuggestion = buildSpecialistDelegationHint(cfg, lastUserMsg)
		} else {
			flags.SpecialistsAvailable = false
			flags.SpecialistsStatus = ""
			flags.SpecialistsSuggestion = ""
		}
		if shouldExposeRuntimePaths(lastUserMsg, recentTools, s.sessionUsedTools) {
			flags.ToolsDir = cfg.Directories.ToolsDir
			flags.SkillsDir = cfg.Directories.SkillsDir
		} else {
			flags.ToolsDir = ""
			flags.SkillsDir = ""
		}

		// Inject high-priority open notes as reminders
		flags.HighPriorityNotes = ""
		if cfg.Tools.Notes.Enabled && shortTermMem != nil && s.turnSnapshot != nil {
			if s.turnSnapshot.NotesReady && !s.turnSnapshot.NotesDirty {
				flags.HighPriorityNotes = s.turnSnapshot.HighPriorityNotes
			} else if hpNotes, err := shortTermMem.GetHighPriorityOpenNotes(5); err == nil {
				var sb strings.Builder
				for _, n := range hpNotes {
					sb.WriteString(fmt.Sprintf("- [%s] %s", n.Category, n.Title))
					if n.DueDate != "" {
						sb.WriteString(fmt.Sprintf(" (due: %s)", n.DueDate))
					}
					sb.WriteString("\n")
				}
				flags.HighPriorityNotes = sb.String()
				s.turnSnapshot.HighPriorityNotes = flags.HighPriorityNotes
				s.turnSnapshot.NotesReady = true
				s.turnSnapshot.NotesDirty = false
			}
		}

		if restoredPlannerContext, restoredReminder, ok := s.turnSnapshot.restorePlanner(); ok {
			plannerContext, dailyTodoReminder = restoredPlannerContext, restoredReminder
		} else {
			// A successful planner mutation invalidates only this category. Rebuild
			// it even when the immutable user intent did not originally mention a
			// planner keyword, because the model has just changed that live state.
			plannerContext = plannerPromptContextText(runCfg, initialUserMsg, time.Now(), true, s.currentLogger)
			dailyTodoReminder = dailyTodoReminderText(runCfg, initialUserMsg, time.Now(), s.currentLogger)
			s.turnSnapshot.capturePlanner(plannerContext, dailyTodoReminder)
		}
		flags.PlannerContext = plannerContext
		flags.DailyTodoReminder = dailyTodoReminder
		flags.OperationalIssueReminder = s.operationalIssueReminder

		// Inject session todo list into system prompt context
		flags.SessionTodoItems = sessionTodoList
		if shortTermMem != nil && s.turnSnapshot != nil {
			if s.turnSnapshot.PlanReady && !s.turnSnapshot.PlanDirty {
				if strings.TrimSpace(s.turnSnapshot.SessionPlanPrompt) != "" {
					flags.SessionTodoItems = s.turnSnapshot.SessionPlanPrompt
				}
			} else if planPrompt, err := shortTermMem.BuildSessionPlanPrompt(sessionID); err == nil {
				s.turnSnapshot.SessionPlanPrompt = planPrompt
				s.turnSnapshot.PlanReady = true
				s.turnSnapshot.PlanDirty = false
				if strings.TrimSpace(planPrompt) != "" {
					flags.SessionTodoItems = planPrompt
				}
			}
		}
		// Trusted emotion/behavior hints stay active even when inner voice is
		// injected. Inner voice is untrusted tone only; these hints are Go policy.
		flags.AdditionalPrompt = baseAdditionalPrompt
		flags.TokenBudget = calculateEffectivePromptTokenBudget(cfg, ToolCall{}, homepageUsedInChain, s.currentLogger)
		budgetMessages := req.Messages
		if lastGeneratedSystemPrompt != "" && len(budgetMessages) > 0 &&
			budgetMessages[0].Role == openai.ChatMessageRoleSystem && budgetMessages[0].Content == lastGeneratedSystemPrompt {
			budgetMessages = budgetMessages[1:]
		}
		if runCfg.PreparedPrompt != nil {
			budgetMessages = minimumPreparedMessages(budgetMessages)
		}
		routeSystemBudget, routeBudgetErr := requestBudget.systemPromptBudget(budgetMessages, req.Tools, req.Model, tokenCache)
		if routeBudgetErr != nil {
			return openai.ChatCompletionResponse{}, routeBudgetErr
		}
		if flags.TokenBudget <= 0 || flags.TokenBudget > routeSystemBudget {
			flags.TokenBudget = routeSystemBudget
		}
		applyAggressivePromptContextBudgets(&flags)
		retrievalPromptTokens = countMemoryPromptTelemetryTokens(flags, req.Model)
		recordRetrievalPromptTelemetry(telemetryScope, retrievalPromptTokens, flags.TokenBudget)
		reconcilePromptToolModeWithRequest(&flags, &toolingPolicy, req.Tools, s.currentLogger)

		// Skip integrations that already have native schemas in the overview
		skipIntegrationTools := make([]string, 0, len(req.Tools))
		for _, t := range req.Tools {
			if t.Function != nil {
				skipIntegrationTools = append(skipIntegrationTools, t.Function.Name)
			}
		}
		flags.SkipIntegrationTools = skipIntegrationTools
		ruleTools := make([]string, 0, len(recentTools)+len(s.sessionUsedTools))
		ruleTools = append(ruleTools, recentTools...)
		for tool := range s.sessionUsedTools {
			ruleTools = append(ruleTools, tool)
		}
		applyTaskRulePromptContext(&flags, buildTaskRulePromptContext(cfg, initialUserMsg, ruleTools, nil, s.homepageRuleProjectDir, s.currentLogger))
		applyRuntimePromptContextPolicy(&flags, runtimePromptContextOptions{
			UserText:         lastUserMsg,
			MessageSource:    flags.MessageSource,
			RecentTools:      recentTools,
			SessionUsedTools: s.sessionUsedTools,
			ReuseLookup:      reuseLookup,
		})

		budgetHint := ""
		if budgetTracker != nil && !runCfg.StableSystemPrompt {
			budgetHint = budgetTracker.GetPromptHint()
		}

		flags.OptimizerEnabled = cfg.Agent.OptimizerEnabled
		flags.OptimizerRunID = discoveryRunKey(runCfg)
		if flags.OptimizerEnabled {
			flags.OptimizerRevision = optimizer.VariantRevision()
		}
		keyFlags := flags
		keyFlags.MessageCount = 0 // MessageCount only affects tier selection & metrics, not the prompt content.
		cacheKey, cacheKeyErr := "", error(nil)
		if runCfg.PreparedPrompt != nil {
			cacheKey = runCfg.PreparedPrompt.revision
		} else {
			cacheKey, cacheKeyErr = buildSystemPromptCacheKey(cfg.Directories.PromptsDir, &keyFlags, coreMemCache, budgetHint)
		}
		cacheHit := cacheKeyErr == nil &&
			cacheKey != "" &&
			cacheKey == cachedSysPromptKey &&
			cachedSysPrompt != "" &&
			!cachedSysPromptAt.IsZero() &&
			time.Since(cachedSysPromptAt) <= systemPromptCacheTTL
		if runCfg.StableSystemPrompt && cachedSysPrompt != "" {
			// Isolated Game Maker phases have a fixed tool scope and contract.
			// Do not rewrite their prefix because of wall time, error counters,
			// guide selection, or unrelated background state.
			cacheHit = true
		}

		promptBuildStarted := time.Now()
		sysPrompt := ""
		sysPromptTokens := 0
		builderPromptRevision := ""
		removedPromptSections := 0
		basePrompt := ""
		basePromptTokens := 0
		if runCfg.PreparedPrompt != nil {
			basePrompt = runCfg.PreparedPrompt.system
			basePromptTokens = tokenCache.Count(basePrompt, req.Model)
			cacheHit = cachedSysPrompt == basePrompt
			cachedSysPrompt = basePrompt
		} else if cacheHit {
			if runCfg.StableSystemPrompt {
				basePrompt, basePromptTokens = cachedSysPrompt, tokenCache.Count(cachedSysPrompt, req.Model)
			} else {
				basePrompt, basePromptTokens = refreshCachedSystemPromptNowAndCount(cachedSysPrompt, time.Now(), req.Model, tokenCache)
			}
		} else {
			flags.OptimizerEnabled = cfg.Agent.OptimizerEnabled
			baseResult := prompts.BuildSystemPromptBaseDetailed(ctx, cfg.Directories.PromptsDir, &flags, coreMemCache, s.currentLogger)
			basePrompt, basePromptTokens = baseResult.Text, baseResult.Tokens
			cachedGuideSections = baseResult.OptionalSections
			if runCfg.StableSystemPrompt || (cacheKeyErr == nil && cacheKey != "") {
				cachedSysPromptKey = cacheKey
				cachedSysPrompt = basePrompt
				cachedSysPromptAt = time.Now()
			} else {
				cachedSysPromptKey = ""
				cachedSysPrompt = ""
				cachedSysPromptAt = time.Time{}
			}
		}

		fitRequest := prompts.PromptFitRequest{
			OptionalSections: cachedGuideSections,
			Text:             basePrompt, Tokens: basePromptTokens, Model: req.Model, TokenBudget: flags.TokenBudget,
			Addenda: append([]prompts.PromptAddendum(nil), s.runCfg.TrustedPromptAddenda...),
		}
		fitRequest.Addenda = append(fitRequest.Addenda, meshCorePromptAddenda(cfg)...)
		managedSites := buildManagedSitesPromptContext(runCfg)
		if managedSites != "" {
			fitRequest.Addenda = append(fitRequest.Addenda, prompts.PromptAddendum{ID: "managed_websites", Text: security.IsolateExternalData(managedSites)})
		}
		if budgetHint != "" {
			fitRequest.Addenda = append(fitRequest.Addenda, prompts.PromptAddendum{ID: "budget_status", Text: budgetHint})
		}
		var promptResult prompts.PromptBuildResult
		var promptFitErr error
		if runCfg.PreparedPrompt != nil {
			if len(runCfg.TrustedPromptAddenda) != 0 {
				return openai.ChatCompletionResponse{}, fmt.Errorf("prepared prompt cannot accept dynamic addenda")
			}
			if managedSites != "" {
				promptResult, promptFitErr = prompts.FitSystemPromptToBudget(ctx, prompts.PromptFitRequest{Text: basePrompt, Tokens: basePromptTokens, Model: req.Model, TokenBudget: flags.TokenBudget, Addenda: []prompts.PromptAddendum{{ID: "managed_websites", Text: security.IsolateExternalData(managedSites)}}}, s.currentLogger)
			} else {
				promptResult = prompts.PromptBuildResult{Text: basePrompt, Tokens: basePromptTokens, Revision: runCfg.PreparedPrompt.revision, InputChars: len(basePrompt), InputTokens: basePromptTokens}
				if basePromptTokens > flags.TokenBudget {
					promptResult.BudgetExceeded = &prompts.PromptBudgetExceededError{Budget: flags.TokenBudget, RequiredTokens: basePromptTokens}
				}
			}
		} else {
			promptResult, promptFitErr = prompts.FitSystemPromptToBudget(ctx, fitRequest, s.currentLogger)
		}
		prompts.RecordPromptFit(prompts.PromptFitRecord{
			Timestamp:       time.Now(),
			CacheHit:        cacheHit,
			InputChars:      promptResult.InputChars,
			OutputChars:     len(promptResult.Text),
			InputTokens:     promptResult.InputTokens,
			OutputTokens:    promptResult.Tokens,
			InputGuides:     promptResult.InputGuides,
			OutputGuides:    promptResult.OutputGuides,
			FitFailed:       promptFitErr != nil,
			TokenBudget:     flags.TokenBudget,
			RemovedSections: promptResult.RemovedSections,
			BudgetExceeded:  promptResult.BudgetExceeded != nil,
		})
		if promptFitErr != nil {
			return openai.ChatCompletionResponse{}, fmt.Errorf("fit system prompt: %w", promptFitErr)
		}
		sysPrompt, sysPromptTokens = promptResult.Text, promptResult.Tokens
		builderPromptRevision = promptResult.Revision
		removedPromptSections = len(promptResult.RemovedSections)
		if promptResult.BudgetExceeded != nil {
			limitingRoute := requestBudget.Routes[0].Limits
			for _, candidate := range requestBudget.Routes[1:] {
				if requestBudget.inputLimit(candidate.Limits) < requestBudget.inputLimit(limitingRoute) {
					limitingRoute = candidate.Limits
				}
			}
			return openai.ChatCompletionResponse{}, requestBudget.exceededError(limitingRoute, promptResult.BudgetExceeded.RequiredTokens)
		}
		promptBuildDuration := time.Since(promptBuildStarted)

		applyPromptSecurityToRequest(&req, cfg, s.guardian, sysPrompt, s.currentLogger)
		if taskAnchorIndex >= 0 && taskAnchorIndex < len(req.Messages) && req.Messages[taskAnchorIndex].Role == openai.ChatMessageRoleUser {
			taskAnchorText = messageText(req.Messages[taskAnchorIndex])
		}

		s.currentLogger.Debug("[Sync] System prompt ready",
			"cache_hit", cacheHit,
			"length", len(sysPrompt),
			"tier", flags.Tier,
			"tokens", sysPromptTokens,
			"error_state", flags.IsErrorState,
			"coding_mode", flags.RequiresCoding,
			"active_daemons", flags.ActiveProcesses,
		)

		taskAnchorIndex = rebaseTaskAnchorForGeneratedSystemPrompt(req.Messages, taskAnchorIndex, lastGeneratedSystemPrompt)
		req.Messages = ensureGeneratedSystemPromptMessage(req.Messages, sysPrompt, lastGeneratedSystemPrompt)
		lastGeneratedSystemPrompt = sysPrompt
		if taskAnchorIndex >= 0 && taskAnchorIndex < len(req.Messages) && req.Messages[taskAnchorIndex].Role == openai.ChatMessageRoleUser {
			taskAnchorText = messageText(req.Messages[taskAnchorIndex])
		}
		if runCfg.PreparedPrompt != nil {
			var trimErr error
			req.Messages, taskAnchorIndex, trimErr = trimPreparedHistoryWithTaskAnchor(requestBudget, req.Messages, taskAnchorText, taskAnchorIndex, sysPrompt, req.Tools, tokenCache)
			if trimErr != nil {
				return openai.ChatCompletionResponse{}, trimErr
			}
		}

		// ── Route-aware context compression and guard ──
		// Tool schemas, output capacity, the protocol margin and the generated
		// system prompt have already been reserved. Compression therefore receives
		// only the capacity that is genuinely available to history.
		currentUserIndex := taskAnchorIndex
		historyBudget := requestBudget.historyWorkingSetLimitForMessages(req.Messages, currentUserIndex, sysPrompt, req.Tools, tokenCache)
		historyTokens := requestBudget.maxCarriedHistoryTokens(req.Messages, currentUserIndex, tokenCache)
		runHistoryCompression := shouldRunHistoryCompression(loopIterationCount, historyTokens, historyBudget)
		if runCfg.PreparedPrompt == nil && runHistoryCompression && cfg.Agent.HistoryCompaction.Enabled {
			compactionOptions := HistoryCompactionOptions{
				KeepRecentToolRoundsFull: cfg.Agent.HistoryCompaction.KeepRecentToolRoundsFull,
			}
			if compactionOptions.KeepRecentToolRoundsFull < 2 {
				compactionOptions.KeepRecentToolRoundsFull = 2
			}
			anchorOccurrence := genuineUserOccurrence(req.Messages, taskAnchorIndex)
			compactedMessages, historyCompaction := CompactHistoryToolRounds(req.Messages, compactionOptions)
			compactedMessages, textCompaction := CompactHistoryTextToolRounds(compactedMessages, compactionOptions)
			historyCompaction.Compacted = historyCompaction.Compacted || textCompaction.Compacted
			historyCompaction.RoundsCompacted += textCompaction.RoundsCompacted
			historyCompaction.MessagesDropped += textCompaction.MessagesDropped
			if historyCompaction.Compacted {
				req.Messages = compactedMessages
				taskAnchorIndex = genuineUserIndexByOccurrence(req.Messages, anchorOccurrence)
				currentUserIndex = taskAnchorIndex
				if taskAnchorIndex >= 0 && taskAnchorIndex < len(req.Messages) {
					taskAnchorText = messageText(req.Messages[taskAnchorIndex])
				}
				if lastCompressionMsg > len(req.Messages) {
					lastCompressionMsg = 0
				}
				s.currentLogger.Debug("[Compression] Tool history compacted",
					"rounds", historyCompaction.RoundsCompacted,
					"dropped_messages", historyCompaction.MessagesDropped,
					"messages", len(req.Messages))
			}
		}
		// Resolve compression client/model once per session, not per iteration.
		if s.cachedCompressionClient == nil && s.cachedCompressionModel == "" {
			s.cachedCompressionClient, s.cachedCompressionModel = resolveHelperBackedLLM(cfg, client, cfg.LLM.Model)
		}
		compressionClient, compressionModel := s.cachedCompressionClient, s.cachedCompressionModel
		var compRes CompressHistoryResult
		if runCfg.PreparedPrompt == nil && runHistoryCompression && compressionClient != nil && compressionModel != "" {
			compressionThreshold := int(float64(historyBudget) * compressionThresholdPct)
			if historyTokens > compressionThreshold {
				broker.Send("thinking", "Compressing context...")
				if lease, acquired := historyCompressionCoordinator.acquire(ctx, sessionID, true, false); acquired {
					persistable := sessionID == "default" && historyManager != nil && shortTermMem != nil && !runCfg.IsCoAgent && !runCfg.IsMission
					if persistable {
						persistentResult := compressPersistentHistory(ctx, runCfg, historyBudget, 0, false, compressionModel, compressionClient, s.currentLogger, tokenCache)
						if persistentResult.Compressed {
							req.Messages, currentUserIndex = applyPersistentCompressionToRequestWithTaskAnchor(req.Messages, persistentResult, currentUserIndex)
							taskAnchorIndex = currentUserIndex
							if currentUserIndex >= 0 && currentUserIndex < len(req.Messages) {
								taskAnchorText = messageText(req.Messages[currentUserIndex])
							}
							compRes = CompressHistoryResult{
								Compressed: true, DroppedCount: len(persistentResult.Dropped), Summary: persistentResult.Summary,
								SummaryTokens: prompts.CountTokensForModel(persistentResult.Summary, compressionModel),
							}
							lastCompressionMsg = len(req.Messages)
						}
					} else if !transientCompressionAttempted {
						transientCompressionAttempted = true
						compressionEnvelope := historyBudget
						if len(req.Messages) > 0 {
							compressionEnvelope += tokenCache.Count(messageTextWithReasoningForAccounting(req.Messages[0]), compressionModel) + 4
						}
						req.Messages, lastCompressionMsg, compRes = compressHistoryForTaskAnchor(
							ctx, req.Messages, compressionEnvelope, compressionModel, compressionClient, lastCompressionMsg, s.currentLogger, taskAnchorText, currentUserIndex,
						)
						currentUserIndex = compRes.CurrentUserIndex
						taskAnchorIndex = currentUserIndex
						if currentUserIndex >= 0 && currentUserIndex < len(req.Messages) {
							taskAnchorText = messageText(req.Messages[currentUserIndex])
						}
					}
					lease.release(compRes.Compressed)
				}
				if compRes.Compressed {
					s.currentLogger.Debug("[Compression] History compressed", "dropped", compRes.DroppedCount, "summary_tokens", compRes.SummaryTokens)
				}
			}
		}

		if runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.BeforeContext != nil {
			if err := runCfg.ExecutionHooks.BeforeContext(ctx, &req); err != nil {
				return openai.ChatCompletionResponse{}, err
			}
		}

		// Repair tool-call integrity before trimming so conversation groups are
		// formed from the exact request that can be sent to the provider.
		anchorOccurrence := genuineUserOccurrence(req.Messages, currentUserIndex)
		sanitizedMessages, droppedToolMessages := SanitizeToolMessages(req.Messages)
		beforeSanitizeMessages := len(req.Messages)
		req.Messages = sanitizedMessages
		currentUserIndex = genuineUserIndexByOccurrence(req.Messages, anchorOccurrence)
		taskAnchorIndex = currentUserIndex
		if currentUserIndex >= 0 && currentUserIndex < len(req.Messages) {
			taskAnchorText = messageText(req.Messages[currentUserIndex])
		}
		if droppedToolMessages > 0 {
			s.currentLogger.Warn("[PreSend] Sanitized orphaned tool messages before context trimming",
				"dropped", droppedToolMessages, "before", beforeSanitizeMessages, "after", len(sanitizedMessages))
		}

		workingMessages, workingDropped, workingStats := requestBudget.trimHistoryWorkingSetWithTaskAnchor(req.Messages, taskAnchorText, currentUserIndex, sysPrompt, req.Tools, tokenCache)
		if len(workingDropped) > 0 {
			broker.Send("thinking", "Condensing older conversation context...")
			req.Messages, currentUserIndex = appendRecapWithinWorkingSetWithTaskAnchor(requestBudget, workingMessages, taskAnchorText, workingStats.CurrentUserIndex, sysPrompt, req.Tools, workingDropped, tokenCache)
			taskAnchorIndex = currentUserIndex
			workingStats.KeptTokens = requestBudget.maxCarriedHistoryTokens(req.Messages, currentUserIndex, tokenCache)
			workingStats.SummaryTokens = requestBudget.maxSummaryTokens(req.Messages, tokenCache)
			s.currentLogger.Info("[ContextGuard] History working set reduced",
				"working_limit_tokens", workingStats.LimitTokens,
				"current_request_tokens", workingStats.CurrentTokens,
				"kept_history_tokens", workingStats.KeptTokens,
				"summary_tokens", workingStats.SummaryTokens,
				"dropped_history_tokens", workingStats.DroppedTokens,
				"dropped_messages", len(workingDropped))
		} else {
			req.Messages = workingMessages
		}

		useImportance := cfg.Agent.ImportanceScoring.Enabled && cfg.Agent.ImportanceScoring.Mode == "active"
		if cfg.Agent.ImportanceScoring.Enabled && cfg.Agent.ImportanceScoring.Mode == "log_only" && len(requestBudget.Routes) > 0 {
			target := requestBudget.historyAndSystemLimit(req.Tools, tokenCache)
			_, droppedIndices, _ := TrimByImportance(req.Messages, target, requestBudget.Routes[0].Limits.Route.Model, s.currentLogger)
			s.currentLogger.Info("[ImportanceScoring] log_only mode — scores computed but not applied", "would_drop_count", len(droppedIndices))
		}

		trimmedMessages, droppedMessages, currentUserIndex, trimErr := requestBudget.trimHistoryWithTaskAnchor(req.Messages, req.Tools, useImportance, s.currentLogger, tokenCache, taskAnchorText, currentUserIndex)
		if trimErr != nil {
			return openai.ChatCompletionResponse{}, trimErr
		}
		taskAnchorIndex = currentUserIndex
		if len(droppedMessages) > 0 {
			broker.Send("thinking", "Trimming context window...")
			req.Messages, currentUserIndex = appendRecapWithinBudgetWithTaskAnchor(requestBudget, trimmedMessages, req.Tools, droppedMessages, tokenCache, currentUserIndex)
			taskAnchorIndex = currentUserIndex
			s.currentLogger.Info("[ContextGuard] History trimmed",
				"remaining_messages", len(req.Messages), "dropped_messages", len(droppedMessages), "mode", cfg.Agent.ImportanceScoring.Mode)
		} else {
			req.Messages = trimmedMessages
		}

		// Verbose Logging of LLM Request
		if len(req.Messages) > 0 {
			lastMsg := req.Messages[len(req.Messages)-1]
			// Keep conversation logs in the original logger (stdout) to avoid pollution of technical log
			lastMsgText := messageText(lastMsg)
			logger.Info("[LLM Request]", "role", lastMsg.Role, "content_len", len(lastMsgText), "preview", Truncate(lastMsgText, 200))
			s.currentLogger.Info("[LLM Request Redirected]", "role", lastMsg.Role, "content_len", len(lastMsgText))
			s.currentLogger.Debug("[LLM Full History]", "messages_count", len(req.Messages))
		}

		broker.Send("thinking", "")

		// Pre-send validation: ensure tool-call integrity before sending to the
		// provider. This catches orphaned tool results that slipped through
		// GetForLLM() or were introduced by context compression / trimming.
		finalizedRequest, finalizeErr := finalizePromptRequestForSend(&req, requestBudget, tokenCache, telemetryScope.ProviderType, s.currentLogger, runCfg.PreserveReasoning)
		if finalizeErr != nil {
			return openai.ChatCompletionResponse{}, finalizeErr
		}
		workingStats.CurrentTokens = requestBudget.maxMessageTokensAt(req.Messages, currentUserIndex, tokenCache)
		workingStats.KeptTokens = requestBudget.maxCarriedHistoryTokens(req.Messages, currentUserIndex, tokenCache)
		workingStats.SummaryTokens = requestBudget.maxSummaryTokens(req.Messages, tokenCache)
		for _, usage := range finalizedRequest.Usage {
			s.currentLogger.Info("[PromptBudget] Request ready",
				"prompt_build_ms", promptBuildDuration.Milliseconds(),
				"builder_prompt_revision", builderPromptRevision,
				"request_system_revision", promptMessagesRevision(req.Messages),
				"removed_sections", removedPromptSections,
				"system_cache_hit", cacheHit,
				"probe_cache_hit", usage.ProbeCacheHit,
				"provider", usage.ProviderType,
				"model", usage.Model,
				"context_window", usage.ContextWindow,
				"context_source", usage.ContextSource,
				"output_source", usage.OutputSource,
				"system_tokens", usage.SystemTokens,
				"schema_tokens", usage.SchemaTokens,
				"history_tokens", usage.HistoryTokens,
				"history_working_limit_tokens", workingStats.LimitTokens,
				"current_request_tokens", workingStats.CurrentTokens,
				"kept_history_tokens", workingStats.KeptTokens,
				"summary_tokens", workingStats.SummaryTokens,
				"recalled_history_tokens", recalledHistoryTokens,
				"output_tokens", usage.CompletionTokens,
				"safety_tokens", usage.SafetyTokens,
				"total_tokens", usage.TotalTokens)
		}

		// Prompt log: append full request JSON to prompts.log when enabled.
		// Logged AFTER sanitization so the record reflects what is actually sent.
		appendPreparedPromptLog(cfg, req, telemetryScope.ProviderType, builderPromptRevision, s.recoveryState, retry422Count, s.toolCallCount, s.currentLogger)

		// ── Temperature: base from config + personality modulation ──
		baseTemp := cfg.LLM.Temperature
		if baseTemp <= 0 {
			baseTemp = 0.7
		}
		tempDelta := 0.0
		if personalityEnabled && shortTermMem != nil {
			tempDelta = shortTermMem.GetTemperatureDelta()
		}
		// Creative tool boost: raise temperature for homepage design and image generation
		creativeDelta := 0.0
		switch lastTool {
		case "homepage", "homepage_tool", "homepage_project", "homepage_file", "homepage_quality", "homepage_deploy", "homepage_git":
			creativeDelta = 0.2
		case "generate_image", "generate_video":
			creativeDelta = 0.3
		}
		effectiveTemp := baseTemp + tempDelta + creativeDelta
		// Clamp to safe range [0.05, 1.5] — never fully deterministic, never too wild
		if effectiveTemp < 0.05 {
			effectiveTemp = 0.05
		}
		if effectiveTemp > 1.5 {
			effectiveTemp = 1.5
		}
		req.Temperature = float32(effectiveTemp)
		if tempDelta != 0 || creativeDelta != 0 {
			s.currentLogger.Debug("[Temperature] Modulation applied", "base", baseTemp, "personality_delta", tempDelta, "creative_delta", creativeDelta, "effective", effectiveTemp)
		}

		if budgetTracker != nil && budgetTracker.IsBlocked(budgetCategory) {
			broker.Send("budget_blocked", i18n.T(cfg.Server.UILanguage, "backend.stream_budget_blocked"))
			return openai.ChatCompletionResponse{}, fmt.Errorf("budget exceeded (category=%s, enforcement=%s): %w", budgetCategory, cfg.Budget.Enforcement, budget.ErrCompletionBudgetBlocked)
		}

		telemetryScope = refreshTelemetryScope(telemetryScope, client, nil)
		if runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.BeforeRequest != nil {
			estimated := countMessageTokens(req.Messages, req.Model, tokenCache) + estimateToolSchemaListTokens(req.Tools)
			if err := runCfg.ExecutionHooks.BeforeRequest(ctx, &req, estimated); err != nil {
				return openai.ChatCompletionResponse{}, err
			}
		}

		// Configurable timeout for each individual LLM call to prevent infinite hangs
		llmTimeout := time.Duration(cfg.CircuitBreaker.LLMTimeoutSeconds) * time.Second
		if llmTimeout <= 0 {
			llmTimeout = 120 * time.Second
		}
		llmCtx, cancelResp := context.WithTimeout(ctx, llmTimeout)
		if stream {
			// Measured progress, not wall time, decides when a streaming call ends.
			cancelResp()
			policy := llm.ThroughputPolicy{MinTokensPerSecond: 1, MaxFactor: 4}
			if runCfg.StreamThroughput != nil {
				policy = *runCfg.StreamThroughput
			}
			policy.Base, policy.ReserveTokens = llmTimeout, req.MaxTokens
			llmCtx, cancelResp = llm.NewThroughputDeadline(ctx, policy)
		}

		thinkingCB := func(content, state string) {
			broker.SendThinkingBlock("anthropic", content, state)
		}
		llmCtx = llm.WithThinkingCallback(llmCtx, thinkingCB)
		llmCtx, observeUsage := runCfg.UsageObserver.begin(llmCtx, req, telemetryScope.ProviderType, runCfg.PreparedPrompt.Revision(), cacheHit)
		responseCapture = llm.UsageCaptureFromContext(llmCtx)
		if responseCapture == nil {
			llmCtx, responseCapture = llm.CaptureUsage(llmCtx)
		}

		var resp openai.ChatCompletionResponse
		var content string
		var promptTokens, completionTokens, totalTokens int
		var tokenSource string
		recordLearningContextUsage(ctx, runCfg, req, s.learningContext)

		if stream {
			if runCfg.RequireCompleteStream {
				broker.Send("model_progress", "waiting")
			}
			chunkIdleTimeout := time.Duration(cfg.CircuitBreaker.LLMStreamChunkTimeoutSeconds) * time.Second
			if chunkIdleTimeout <= 0 {
				chunkIdleTimeout = 30 * time.Second
			}
			if llmTimeout > 0 && chunkIdleTimeout > llmTimeout {
				chunkIdleTimeout = llmTimeout
			}
			result := handleStreamingResponse(llmCtx, req, client, emptyRetried, recoveryPolicy, s.currentLogger, broker, telemetryScope, cancelResp, chunkIdleTimeout, &retry422Count, runCfg.RequireCompleteStream)
			observeUsage(result.resp, result.err)
			if (result.err != nil || result.recoveryContinue) && budgetTracker != nil {
				model := result.resp.Model
				if model == "" {
					model = req.Model
				}
				budgetTracker.RecordResponseUsage(budgetCategory, telemetryScope.ProviderType, model, responseCapture, result.promptTokens, result.completionTokens, result.totalTokens > 0)
			}
			if result.recoveryContinue {
				currentUserIndex = genuineUserIndexByOccurrence(result.recoveredMessages, genuineUserOccurrence(req.Messages, currentUserIndex))
				if !validTaskAnchor(result.recoveredMessages, currentUserIndex, taskAnchorText) {
					return openai.ChatCompletionResponse{}, fmt.Errorf("provider recovery removed the original user request")
				}
				taskAnchorIndex = currentUserIndex
				req.Messages = result.recoveredMessages
				continue
			}
			if result.err != nil {
				cancelResp()
				// A failed stream can still consume provider tokens. Account for the
				// partial response before recovery; never dispatch its tool calls.
				if result.totalTokens > 0 {
					sessionTokens += result.totalTokens
					globalTotal := AddGlobalTokenCount(result.totalTokens)
					estimated := result.usedFallbackEstimate
					if estimated {
						SetGlobalTokenEstimated(true)
					}
					broker.SendTokenUpdate(result.promptTokens, result.completionTokens, result.totalTokens, sessionTokens, int(globalTotal), estimated, false, result.tokenSource)
					if runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.AfterResponse != nil {
						if err := runCfg.ExecutionHooks.AfterResponse(result.resp.Usage); err != nil {
							return result.resp, err
						}
					}
				}
				if runCfg.PreserveReasoning && result.interruptedReasoning != "" {
					req.Messages = append(req.Messages, interruptedReasoningMessage(result.interruptedReasoning))
				}
				var incomplete *IncompleteCompletionError
				if runCfg.Checkpoint != nil && runCfg.PreserveReasoning && runCfg.RequireCompleteStream && ctx.Err() == nil &&
					errors.As(result.err, &incomplete) && incomplete.FinishReason == openai.FinishReasonLength && incomplete.ReasoningOnly {
					// This opt-in continuation starts one new generation. The
					// incomplete response supplied no text or tool calls to apply.
					empty := openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{FinishReason: incomplete.FinishReason}}}
					if recoverFromEmptyResponseWithPolicy(recoveryPolicy, empty, "", &req, &emptyRetried, s.currentLogger, broker, telemetryScope, true) {
						broker.Send("model_progress", "retrying")
						req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "The previous response produced no usable text or complete tool call. Continue from the existing plan and results. Perform the next small concrete step now with the supplied tools; do not restart planning or repeat completed reads. Keep reasoning brief enough to leave room for the tool call. Never claim completion without the required checks."})
						continue
					}
				}
				if runCfg.RequireCompleteStream && runCfg.RetryStreamIdle && !streamIdleRetried && ctx.Err() == nil && errors.Is(result.err, errStreamIdleTimeout) {
					// No calls from the incomplete response were dispatched. Keep
					// completed rounds and tool counts instead of restarting the job.
					streamIdleRetried = true
					broker.Send("model_progress", "retrying")
					req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "The previous response stream stalled. Its incomplete source and tool calls were discarded. Continue the current task from the completed tool results above; do not repeat completed actions."})
					continue
				}
				return result.resp, result.err
			}
			resp = result.resp
			content = result.content
			promptTokens = result.promptTokens
			completionTokens = result.completionTokens
			totalTokens = result.totalTokens
			tokenSource = result.tokenSource
		} else {
			result := handleSyncLLMCall(llmCtx, req, client, emptyRetried, recoveryPolicy, s.currentLogger, broker, telemetryScope, cancelResp, &retry422Count)
			if result.recoveryContinue {
				response, accountingErr := accountSyncResponse(result.resp, req)
				if accountingErr != nil {
					return response, accountingErr
				}
				observeUsage(response, result.err)
				currentUserIndex = genuineUserIndexByOccurrence(result.recoveredMessages, genuineUserOccurrence(req.Messages, currentUserIndex))
				if !validTaskAnchor(result.recoveredMessages, currentUserIndex, taskAnchorText) {
					return response, fmt.Errorf("provider recovery removed the original user request")
				}
				taskAnchorIndex = currentUserIndex
				req.Messages = result.recoveredMessages
				continue
			}
			if result.err != nil {
				cancelResp()
				response, accountingErr := accountSyncResponse(result.resp, req)
				observeUsage(response, result.err)
				if accountingErr != nil {
					return response, accountingErr
				}
				return response, result.err
			}
			observeUsage(result.resp, result.err)
			resp = result.resp
			content = result.content
			telemetryScope = result.telemetryScope
		}

		cancelResp()
		resolveContextBudgetFailure(runCfg, req.Model)
		telemetryScope = refreshTelemetryScope(telemetryScope, client, &resp)
		// Log provider measurements even for empty-output recovery rounds. The
		// local system_cache_hit metric is not a provider prefix-cache hit.
		if !stream {
			promptTokens = resp.Usage.PromptTokens
			completionTokens = resp.Usage.CompletionTokens
			totalTokens = resp.Usage.TotalTokens
			tokenSource = "provider_usage"
		}
		streamTokenSource := tokenSource
		var usedFallbackEstimate bool
		resp, promptTokens, completionTokens, totalTokens, tokenSource, usedFallbackEstimate, shouldAccount := normalizeResponseUsage(req, resp)
		if stream && streamTokenSource == "fallback_estimate" {
			tokenSource = streamTokenSource
			usedFallbackEstimate = true
		}
		if !shouldAccount {
			promptTokens, completionTokens, totalTokens, tokenSource, usedFallbackEstimate = 0, 0, 0, "", false
		}
		if usedFallbackEstimate {
			SetGlobalTokenEstimated(true)
			s.currentLogger.Warn("[TokenEstimation] Provider returned zero tokens — falling back to estimation which may be inaccurate", "model", req.Model)
		}
		sessionTokens += totalTokens
		localGlobalTotal := AddGlobalTokenCount(totalTokens)
		localIsEstimated := tokenSource == "fallback_estimate"
		if shouldAccount {
			broker.SendTokenUpdate(promptTokens, completionTokens, totalTokens, sessionTokens, int(localGlobalTotal), localIsEstimated, true, tokenSource)
		}
		budgetWarning := false
		if budgetTracker != nil {
			model := resp.Model
			if model == "" {
				model = req.Model
			}
			budgetWarning = budgetTracker.RecordResponseUsage(budgetCategory, telemetryScope.ProviderType, model, responseCapture, promptTokens, completionTokens, shouldAccount)
		}
		if shouldAccount && runCfg.ExecutionHooks != nil && runCfg.ExecutionHooks.AfterResponse != nil {
			measured := resp.Usage
			measured.PromptTokens, measured.CompletionTokens, measured.TotalTokens = promptTokens, completionTokens, totalTokens
			if err := runCfg.ExecutionHooks.AfterResponse(measured); err != nil {
				return openai.ChatCompletionResponse{}, err
			}
		}
		cacheFields := []any{"model", req.Model, "prompt_tokens", resp.Usage.PromptTokens, "cache_usage_reported", resp.Usage.PromptTokensDetails != nil}
		if details := resp.Usage.PromptTokensDetails; details != nil {
			cacheFields = append(cacheFields, "cached_tokens", details.CachedTokens)
		}
		s.currentLogger.Info("[PromptCache] Provider usage", cacheFields...)

		retry422Count = 0 // reset on successful LLM response
		if runCfg.PreserveReasoning && len(resp.Choices) == 1 && len(resp.Choices[0].Message.ToolCalls) == 0 && strings.TrimSpace(security.StripThinkingTags(content)) == "" {
			msg := resp.Choices[0].Message
			if msg.ReasoningContent != "" || msg.Content != "" {
				req.Messages = append(req.Messages, msg)
			}
		}

		if recoverFromEmptyResponseWithPolicy(recoveryPolicy, resp, content, &req, &emptyRetried, s.currentLogger, broker, telemetryScope, runCfg.Checkpoint != nil) {
			if runCfg.RequireCompleteStream {
				broker.Send("model_progress", "retrying")
				req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "The previous response produced no usable text or complete tool call. Continue from the existing plan and results. Perform the next small concrete step now with the supplied tools; do not restart planning or repeat completed reads. Keep reasoning brief enough to leave room for the tool call. Never claim completion without the required checks."})
			}
			continue
		}
		s.promptGuideVersions = optimizer.RecordPromptGuideExposures(promptResult.GuideExposures, builderPromptRevision)
		emptyRetried = false // reset only after confirmed non-empty response

		// Safety Check: Strip "RECAP" hallucinations if the model is still stuck in the old pattern
		content = strings.TrimPrefix(content, "[RECAP OF PREVIOUS DISCUSSIONS]:")
		content = strings.TrimPrefix(content, "[RECAP OF PREVIOUS DISCUSSIONS]:\n")
		content = strings.TrimPrefix(content, "[CONTEXT_RECAP]:")
		content = strings.TrimPrefix(content, "[CONTEXT_RECAP]:\n")
		content = strings.TrimSpace(content)
		content = stripLeakedTodoList(content)

		// Conversation log to stdout
		logger.Info("[LLM Response]", "content_len", len(content), "preview", Truncate(content, 200))
		// Activity log to file
		s.currentLogger.Info("[LLM Response Received]", "content_len", len(content))
		lastActivity = time.Now() // LLM activity

		// Recovery and tool dispatch must extend the exact prepared request.
		// A pre-build copy resurrects old prompts/history after a tool round.
		s.req = req
		parsedToolResp := parseToolResponse(resp, s.currentLogger, telemetryScope)
		if useNativeFunctions && !parsedToolResp.UseNativePath && !exactJSONToolAnswer(parsedToolResp.Content) {
			parsedToolResp.ToolCall = ToolCall{}
			parsedToolResp.PendingToolCalls = nil
			parsedToolResp.ParseSource = ToolCallParseSourceNone
		}
		// Strip the <done/> completion signal from the raw content that gets persisted
		// to history. The streaming layer already filters it from SSE deltas, but the
		// assembled content still contains it and would appear in the chat on reload.
		if parsedToolResp.IsFinished {
			content = strings.TrimSpace(strings.ReplaceAll(content, "<done/>", ""))
		}
		tc := parsedToolResp.ToolCall
		tc = normalizeParsedToolShortcut(tc)
		parsedToolResp.ToolCall = tc
		var finalTextErr error
		if toolLimitFinalizing {
			_, finalTextErr = minimalLoopFinalText(content)
		}
		if toolLimitFinalizing && (parsedToolResp.ParseSource != ToolCallParseSourceNone || parsedToolResp.IncompleteToolCall || errors.Is(finalTextErr, ErrUnexpectedToolCallText)) {
			pendingTCs = nil
			s.pendingTCs = nil
			s.currentLogger.Warn("[Sync] Rejected tool call from tool-free final response", "source", parsedToolResp.ParseSource)
			return openai.ChatCompletionResponse{}, ErrToolLimitFinalResponseInvalid
		}
		useNativePath := parsedToolResp.UseNativePath
		nativeAssistantMsg := parsedToolResp.NativeAssistantMsg
		if parsedToolResp.ParseSource == ToolCallParseSourceNative {
			nativeCall := resp.Choices[0].Message.ToolCalls[0]
			s.currentLogger.Info("[Sync] Native tool call detected", "function", tc.Action, "id", nativeCall.ID, "forced", !cfg.LLM.UseNativeFunctions)
		} else if parsedToolResp.ParseSource == ToolCallParseSourceReasoningCleanJSON {
			s.currentLogger.Info("[Sync] Tool call detected after stripping reasoning tags", "function", tc.Action)
			// Validate that the extracted action name is a known builtin or custom tool.
			// Models sometimes include JSON tool calls in their <think> reasoning blocks that
			// reference non-existent tools (e.g. docker_exec, docker_list_containers).
			// Dispatching these wastes a round-trip and causes spurious WARN logs.
			// Only apply this check for reasoning-extracted calls because native and
			// text-mode calls went through the user's explicit instruction flow.
			if tc.IsTool && tc.Action != "" {
				knownActions := knownReasoningExtractedActionSet(req.Tools, manifest)
				if _, known := knownActions[tc.Action]; !known {
					s.currentLogger.Warn("[Sync] Dropping reasoning-extracted tool call: action not in known tool set", "action", tc.Action)
					feedbackMsg := applyEmotionRecoveryNudge(FormatDiscoverToolsFirstFeedback(tc.Action), emotionPolicy)
					msgs := s.recoverySession.PersistRecoveryMessages(PersistRecoveryParams{
						SessionID:            sessionID,
						FeedbackMsg:          feedbackMsg,
						BrokerEventType:      "error_recovery",
						SkipAssistantPersist: true,
					}, shortTermMem, historyManager)
					s.req.Messages = append(s.req.Messages, msgs...)
					s.lastResponseWasTool = false
					req = s.req
					parsedToolResp.ToolCall.IsTool = false
					tc = parsedToolResp.ToolCall
					// Also discard any pending calls from the same reasoning block
					if len(parsedToolResp.PendingToolCalls) > 0 {
						s.currentLogger.Warn("[Sync] Dropping pending tool calls from same reasoning block", "count", len(parsedToolResp.PendingToolCalls))
						parsedToolResp.PendingToolCalls = nil
					}
					continue
				}
			}
		}
		if len(parsedToolResp.PendingToolCalls) > 0 {
			for i := range parsedToolResp.PendingToolCalls {
				parsedToolResp.PendingToolCalls[i] = normalizeParsedToolShortcut(parsedToolResp.PendingToolCalls[i])
			}
		}

		// Budget tracking: record cost and send status to UI
		if budgetTracker != nil {
			crossedWarning := budgetWarning
			budgetJSON := budgetTracker.GetStatusJSON()
			if budgetJSON != "" {
				broker.SendJSON(budgetJSON)
			}
			if crossedWarning {
				bs := budgetTracker.GetStatus()
				broker.Send("budget_warning", i18n.T(cfg.Server.UILanguage, "backend.stream_budget_warning", fmt.Sprintf("%.0f", bs.Percentage*100), fmt.Sprintf("$%.4f", bs.SpentUSD), fmt.Sprintf("$%.2f", bs.DailyLimit)))
				// Journal: record budget warning event once per session
				if shortTermMem != nil && cfg.Tools.Journal.Enabled && cfg.Journal.AutoEntries && sessionID == "default" {
					_, _ = shortTermMem.InsertJournalEntry(memory.JournalEntry{
						EntryType:     "budget_warning",
						Title:         fmt.Sprintf("Budget threshold reached: %.0f%% used", bs.Percentage*100),
						Content:       fmt.Sprintf("$%.4f of $%.2f daily budget consumed", bs.SpentUSD, bs.DailyLimit),
						Importance:    3,
						SessionID:     sessionID,
						AutoGenerated: true,
					})
				}
			}
			if budgetTracker.IsExceeded() {
				bs := budgetTracker.GetStatus()
				if bs.IsBlocked {
					broker.Send("budget_blocked", i18n.T(cfg.Server.UILanguage, "backend.stream_budget_exceeded", fmt.Sprintf("$%.4f", bs.SpentUSD), fmt.Sprintf("$%.2f", bs.DailyLimit), bs.Enforcement))
				} else {
					broker.Send("budget_warning", i18n.T(cfg.Server.UILanguage, "backend.stream_budget_exceeded", fmt.Sprintf("$%.4f", bs.SpentUSD), fmt.Sprintf("$%.2f", bs.DailyLimit), bs.Enforcement))
				}
				// Journal: record budget exceeded event once per session
				if shortTermMem != nil && cfg.Tools.Journal.Enabled && cfg.Journal.AutoEntries && sessionID == "default" {
					bs2 := budgetTracker.GetStatus()
					_, _ = shortTermMem.InsertJournalEntry(memory.JournalEntry{
						EntryType:     "budget_exceeded",
						Title:         fmt.Sprintf("Budget exceeded: %.0f%% used", bs2.Percentage*100),
						Content:       fmt.Sprintf("$%.4f of $%.2f daily budget consumed (enforcement: %s)", bs2.SpentUSD, bs2.DailyLimit, bs2.Enforcement),
						Importance:    5,
						SessionID:     sessionID,
						AutoGenerated: true,
					})
				}
			}
		}

		s.currentLogger.Debug("[Sync] Tool detection", "is_tool", tc.IsTool, "action", tc.Action, "raw_code", tc.RawCodeDetected)

		// CHANGE LOG 2026-04-11: Telemetry overlay for RecoveryClassifier.
		// Classifies the current tool call attempt for observability. This does NOT
		// change behavior — it only logs the category for future migration planning.
		// When the ConsolidatedRecoveryHandler is fully integrated, this overlay will
		// replace the 7+ individual feedback loops below.
		if !tc.IsTool {
			problem := ClassifyToolCallProblem(tc, content, parsedToolResp, useNativeFunctions)
			if problem.Category != RecoveryCategoryNone {
				RecordToolRecoveryEventForScope(telemetryScope, "classifier_"+problem.Category.String()+"_"+problem.SubType)
				s.currentLogger.Debug("[RecoveryClassifier] Problem detected",
					"category", problem.Category.String(),
					"subtype", problem.SubType,
					"retryable", problem.Retryable)
			}
		}

		s.req = req // Include any token-budget feedback appended since parsing.
		content, tc, shouldContinue, xmlFallbackHandled := handleAgentLoopRecoveries(s, content, tc, parsedToolResp, useNativePath, emotionPolicy)
		if shouldContinue {
			explicitTools = s.explicitTools
			lastResponseWasTool = s.lastResponseWasTool
			pendingTCs = s.pendingTCs
			req = s.req
			continue
		}
		if xmlFallbackHandled {
			xmlFallbackHandledThisTurn = true
			req = s.req
		}
		if tc.IsTool && len(parsedToolResp.PendingToolCalls) > 0 {
			pendingTCs = queuePendingToolCalls(s, pendingTCs, parsedToolResp.PendingToolCalls)
			s.currentLogger.Info("[MultiTool] Queued accepted additional tool calls", "count", len(parsedToolResp.PendingToolCalls))
		}

		// Berechne effektives Limit neu mit bekanntem tc (für Tool-spezifische Anpassungen)
		effectiveMaxCallsWithTool := calculateEffectiveMaxCalls(runCfg, tc, homepageUsedInChain, personalityEnabled, shortTermMem, s.currentLogger)

		if tc.IsTool && s.toolCallCount < effectiveMaxCallsWithTool {
			s.sessionTokens = sessionTokens
			resp, err, shouldContinue := executeAgentToolTurn(s, ctx, tc, resp, content, useNativePath, nativeAssistantMsg, lastUserMsg, triggerValue, xmlFallbackHandledThisTurn)
			req = s.req // Include the final tool results even at a phase boundary.
			if !shouldContinue {
				return resp, err
			}
			// Sync modified state back to local aliases for the next iteration
			homepageUsedInChain = s.homepageUsedInChain
			lastResponseWasTool = s.lastResponseWasTool
			lastActivity = s.lastActivity
			coreMemDirty = s.coreMemDirty
			recentTools = s.recentTools
			turnToolNames = s.turnToolNames
			turnToolSummaries = s.turnToolSummaries
			req = s.req
			flags = s.flags
			lastTool = s.lastTool
			pendingTCs = s.pendingTCs
			continue
		}

		// Final answer
		if shouldAbortDesktopEmptyAfterTool(runCfg, content, lastResponseWasTool) {
			s.currentLogger.Warn("[Sync] Desktop tool follow-up returned empty response; aborting completion")
			broker.Send("error_recovery", "The desktop agent received an empty model response after a tool call. The task was not completed; please retry the action.")
			return resp, fmt.Errorf("desktop tool follow-up returned empty response")
		}
		if content == "" {
			content = "[Empty Response]"
		}
		content = prependOperationalIssueNotice(s.operationalIssueNotice, content)
		if len(resp.Choices) > 0 {
			resp.Choices[0].Message.Content = content
		}
		s.currentLogger.Debug("[Sync] Final answer", "content_len", len(content), "content_preview", Truncate(content, 200))

		// Don't persist [Empty Response] as a real message — it pollutes future context
		isEmpty := content == "[Empty Response]"
		// Strip <tool_response> hallucinations before persisting — the model fabricated a
		// tool result instead of calling the tool; only keep any human-readable preamble.
		if idx := strings.Index(strings.ToLower(content), "<tool_response"); idx != -1 {
			content = strings.TrimSpace(content[:idx])
			if content == "" {
				isEmpty = true
			}
		}
		finalPersisted := false
		if !isEmpty {
			isInternalFinal := isAutonomousAgentRun(runCfg, sessionID)
			id, err := shortTermMem.InsertMessage(sessionID, resp.Choices[0].Message.Role, content, false, isInternalFinal)
			if err != nil {
				s.currentLogger.Error("Failed to persist final-answer message to SQLite", "error", err)
			} else {
				finalPersisted = true
			}
			if sessionID == "default" && !isInternalFinal && ShouldAppendHistoryMessage(id, err) {
				historyManager.Add(resp.Choices[0].Message.Role, content, id, false, false)
			}
		} else {
			s.currentLogger.Warn("[Sync] Skipping history persistence for empty response")
		}
		if finalPersisted {
			markPersistedOperationalIssueNotice(s.operationalIssueNotice, runCfg, s.currentLogger)
		}
		// Fire "done" AFTER the message is persisted so that the UI can reliably
		// fall back to /history if the HTTP response was lost (e.g. page refresh
		// during a long-running agent run).
		s.progressFeedback.Stop()
		publishTaskRouting(runCfg, broker)
		broker.Send("done", i18n.T(cfg.Server.UILanguage, "backend.stream_done"))

		EnforceSTMPRetentionIfConfigured(cfg, shortTermMem, sessionID, s.currentLogger)

		memAnalysis := resolveMemoryAnalysisSettings(cfg, shortTermMem)
		runTurnSideEffects := shouldRunTurnSideEffects(runCfg, sessionID, flags)
		useBatchedTurnHelper := helperManager != nil && memAnalysis.Enabled && memAnalysis.RealTime && !isEmpty && shortTermMem != nil && runTurnSideEffects
		if personalityBasis != nil {
			fresh, err := shortTermMem.GetPersonalitySnapshotAt(time.Now())
			if err != nil || fresh.TurnID != personalityBasis.TurnID || fresh.Epoch != personalityBasis.Epoch {
				personalityBasis = nil
			} else {
				personalityBasis = &fresh
			}
		}
		useBatchedTurnPersonality := useBatchedTurnHelper && personalityEnabled && cfg.Personality.EngineV2 && personalityBasis != nil

		// Turn-end snapshot of the live recovery state for the post-turn work below;
		// the closures launched via sideEffects.Go must not read s.recoveryState later.
		turnConsecutiveErrors, turnTotalErrors := s.recoveryState.ConsecutiveErrorCount, s.recoveryState.TotalErrorCount
		rememberPersonaBoosterToolErrors(sessionID, turnConsecutiveErrors)

		if isAutonomousRun && !isRelayAutonomousRun(runCfg, sessionID) && personalityEnabled && shortTermMem != nil {
			emitAutonomousRunAffect(shortTermMem, cfg, s.currentLogger, turnConsecutiveErrors, s.toolCallCount)
		}

		// Phase D: Final mood + trait update + milestone check at session end
		// Skip personality side-effects for missions, heartbeats, and maintenance —
		// these are background/autonomous runs that should not update mood, traits,
		// or trigger emotion synthesis.
		if runTurnSideEffects && personalityEnabled && personalityBasis != nil && shortTermMem != nil && !isAutonomousRun && !runCfg.IsMission && !flags.IsMission && !runCfg.IsCoAgent && !runCfg.IsMaintenance && sessionID != "maintenance" {
			if cfg.Personality.EngineV2 {
				if !useBatchedTurnPersonality {
					launchAsyncPersonalityV2Analysis(
						sessionID,
						cfg,
						s.currentLogger,
						client,
						s.runCfg,
						shortTermMem,
						emotionSynthesizer,
						req.Messages,
						moodTrigger(),
						userEmotionTrigger,
						userEmotionTriggerDetail,
						userInactivityHours,
						"Assistant Response",
						content,
						meta,
						cfg.Personality.UserProfiling,
						turnConsecutiveErrors,
						turnTotalErrors,
						s.toolCallCount-turnConsecutiveErrors,
						flags.IsMission,
						flags.IsCoAgent,
						personalityBasis,
					)
				}
			}
		}

		if memAnalysis.EffectivenessTracking && !isEmpty && runTurnSideEffects && shortTermMem != nil && len(turnMemoryCandidates) > 0 {
			usefulIDs, uselessIDs := assessMemoryEffectiveness(content, turnMemoryCandidates)
			for _, memoryID := range usefulIDs {
				if err := shortTermMem.RecordMemoryEffectiveness(memoryID, true); err != nil {
					s.currentLogger.Debug("Failed to record useful memory effectiveness", "memory_id", memoryID, "error", err)
					continue
				}
				RecordRetrievalEventForScope(telemetryScope, "memory_effectiveness_useful")
			}
			for _, memoryID := range uselessIDs {
				if err := shortTermMem.RecordMemoryEffectiveness(memoryID, false); err != nil {
					s.currentLogger.Debug("Failed to record useless memory effectiveness", "memory_id", memoryID, "error", err)
					continue
				}
				RecordRetrievalEventForScope(telemetryScope, "memory_effectiveness_useless")
			}
		}
		if !isEmpty && runTurnSideEffects && shortTermMem != nil && len(turnPendingActions) > 0 {
			resolveCompletedPendingActions(shortTermMem, lastUserMsg, content, turnPendingActions)
		}

		if useBatchedTurnHelper {
			activityToolNames := append([]string(nil), turnToolNames...)
			activityToolSummaries := append([]string(nil), turnToolSummaries...)
			var turnPersonalityInput *helperTurnPersonalityInput
			if useBatchedTurnPersonality {
				contextHistory, userHistory := buildPersonalityHistories(req.Messages, "Assistant Response", content)
				emotionEligible, previousEmotion := resolveHelperEmotionBatchState(cfg, emotionSynthesizer, personalityBasis)
				traits, _ := shortTermMem.GetTraits()
				batchSuccessCount := s.toolCallCount - turnConsecutiveErrors
				batchTaskCompleted := turnConsecutiveErrors == 0 && batchSuccessCount > 0
				// Only reserve a generation slot when the batch can use it.
				batchIVEnabled := emotionEligible && shouldGenerateInnerVoice(sessionID, cfg, turnConsecutiveErrors, turnTotalErrors, batchSuccessCount, batchTaskCompleted, flags.IsMission, flags.IsCoAgent)
				// Fetch inner voice history for narrative continuity
				var batchIVHistory string
				if batchIVEnabled && shortTermMem != nil {
					if ivEntries, ivErr := shortTermMem.GetRecentInnerVoices(3); ivErr == nil && len(ivEntries) > 0 {
						batchIVHistory = memory.FormatInnerVoiceHistory(ivEntries)
					}
				}
				turnPersonalityInput = &helperTurnPersonalityInput{
					CurrentUserMessage: runCfg.HumanInput.Text,
					EmotionEnabled:     emotionEligible,
					Snapshot:           personalityBasis,
					RecentHistory:      contextHistory,
					UserOnlyHistory:    userHistory,
					Language:           cfg.Agent.SystemLanguage,
					Traits:             traits,
					PreviousEmotion:    previousEmotion,
					PersonaName:        flags.CorePersonality,
					PersonaPrompt:      prompts.GetCorePersonalityPromptSummary(cfg.Directories.PromptsDir, flags.CorePersonality, 300),
					TriggerInfo:        moodTrigger(),
					TriggerType:        userEmotionTrigger,
					TriggerDetail:      userEmotionTriggerDetail,
					InactivityHours:    userInactivityHours,
					ErrorCount:         turnConsecutiveErrors,
					SuccessCount:       batchSuccessCount,
					InnerVoiceEnabled:  batchIVEnabled,
					InnerVoiceLanguage: cfg.Agent.SystemLanguage,
					InnerVoiceHistory:  batchIVHistory,

					InnerVoiceTaskStatus: deriveTaskStatus(turnConsecutiveErrors, turnTotalErrors, batchSuccessCount),
					InnerVoicePhase:      deriveConversationPhase(innerVoiceUserTurns(req.Messages), batchSuccessCount),
					InnerVoiceTools:      summarizeToolUsage(activityToolNames),
				}
			}
			userMsg := lastUserMsg
			aResp := content
			sid := sessionID
			recentMsgs := append([]openai.ChatCompletionMessage(nil), req.Messages...)
			_ = sideEffects.Go(func(taskCtx context.Context) {
				if shortTermMem != nil {
					sessionCtx, release, err := shortTermMem.RegisterSessionRun(taskCtx, sid)
					if err != nil {
						return
					}
					defer release()
					taskCtx = sessionCtx
				}
				analysisCtx, cancel := context.WithTimeout(taskCtx, 60*time.Second)
				defer cancel()

				embedder, _ := longTermMem.(memoryQueryEmbedder)
				appraisalEligible := turnPersonalityInput != nil && !isAutonomousRun && !flags.IsMission && !flags.IsCoAgent && sid != "maintenance"
				turnPlan := prepareHelperTurn(analysisCtx, runCfg, userMsg, appraisalEligible, embedder, learningPolicy(cfg, true))
				analysisUser := userMsg
				if turnPlan.Selective {
					analysisUser = runCfg.HumanInput.Text
					analysisCtx = context.WithValue(analysisCtx, helperTurnPlanKey{}, turnPlan)
				}
				fallbackRun := s.runCfg
				fallbackRun.helperAppraisal = turnPlan.Appraisal
				batchResult, err := helperManager.analyzeTurn(analysisCtx, analysisUser, aResp, activityToolNames, activityToolSummaries, turnPersonalityInput, runCfg.BudgetTracker, cfg.Budget.Enabled, turnPlan)
				if err != nil {
					if analysisCtx.Err() != nil || errors.Is(err, errHelperBudgetUnavailable) {
						if analysisCtx.Err() == nil {
							applyAcceptedHelperAppraisal(analysisCtx, fallbackRun, personalityBasis, meta, s.currentLogger)
						}
						s.currentLogger.Info("[HelperLLM] Turn analysis skipped by cancellation or budget", "error", err)
						return
					}
					helperManager.ObserveFallback("analyze_turn", err.Error())
					s.currentLogger.Warn("[HelperLLM] Batched turn analysis failed, falling back", "error", err)
					if useBatchedTurnPersonality {
						if turnPersonalityInput.InnerVoiceEnabled {
							releaseInnerVoiceReservation(sid) // the fallback requests the thought itself
						}
						launchAsyncPersonalityV2Analysis(
							sid,
							cfg,
							s.currentLogger,
							client,
							fallbackRun,
							shortTermMem,
							emotionSynthesizer,
							recentMsgs,
							moodTrigger(),
							userEmotionTrigger,
							userEmotionTriggerDetail,
							userInactivityHours,
							"Assistant Response",
							aResp,
							meta,
							cfg.Personality.UserProfiling,
							turnConsecutiveErrors,
							turnTotalErrors,
							s.toolCallCount-turnConsecutiveErrors,
							flags.IsMission,
							flags.IsCoAgent,
							personalityBasis,
						)
					}
					runMemoryAnalysis(withDecisionConsumers(analysisCtx, runCfg.DecisionConsumers), cfg, s.currentLogger, shortTermMem, kg, longTermMem, userMsg, aResp, sid, runCfg.learningAnalysisScope())
					captureActivityTurnContext(analysisCtx,
						cfg,
						s.currentLogger,
						shortTermMem,
						kg,
						sid,
						runCfg.MessageSource,
						userMsg,
						aResp,
						activityToolNames,
						activityToolSummaries,
						runCfg.IsMission || runCfg.MessageSource == "mission" || sid == "maintenance",
						!isMaintenance && sid != "maintenance",
					)
					return
				}

				applyMemoryAnalysisResultWithContext(analysisCtx, cfg, s.currentLogger, shortTermMem, longTermMem, sid, batchResult.MemoryAnalysis)
				applyExtractedLearnings(analysisCtx, cfg, shortTermMem, sid, userMsg, batchResult.MemoryAnalysis.Learnings, runCfg.learningAnalysisScope())
				if useBatchedTurnPersonality {
					if personalityResult, ok := normalizeHelperTurnPersonalityResult(batchResult.PersonalityAnalysis, meta); ok {
						personalityResult.Basis, personalityResult.ObservationID, personalityResult.Input = personalityBasis, runCfg.HumanInput.TurnID, runCfg.HumanInput
						if !turnPersonalityInput.EmotionEnabled {
							personalityResult.SynthesizedEmotion = nil
							personalityResult.InnerThought = ""
						}
						if !turnPersonalityInput.InnerVoiceEnabled {
							personalityResult.InnerThought = "" // only a requested thought is accepted
						}
						_, previousEmotion := resolveHelperEmotionBatchState(cfg, emotionSynthesizer)
						v2FailCount.Store(0)
						applyPersonalityV2AnalysisResult(
							sid,
							cfg,
							s.currentLogger,
							shortTermMem,
							emotionSynthesizer,
							previousEmotion,
							moodTrigger(),
							userEmotionTrigger,
							userEmotionTriggerDetail,
							userInactivityHours,
							cfg.Personality.UserProfiling,
							turnConsecutiveErrors,
							s.toolCallCount-turnConsecutiveErrors,
							personalityResult, analysisCtx,
						)
					} else {
						helperManager.ObserveFallback("analyze_turn_personality", "personality_payload_invalid")
						if turnPersonalityInput.InnerVoiceEnabled {
							releaseInnerVoiceReservation(sid) // the fallback requests the thought itself
						}
						launchAsyncPersonalityV2Analysis(
							sid,
							cfg,
							s.currentLogger,
							client,
							fallbackRun,
							shortTermMem,
							emotionSynthesizer,
							recentMsgs,
							moodTrigger(),
							userEmotionTrigger,
							userEmotionTriggerDetail,
							userInactivityHours,
							"Assistant Response",
							aResp,
							meta,
							cfg.Personality.UserProfiling,
							turnConsecutiveErrors,
							turnTotalErrors,
							s.toolCallCount-turnConsecutiveErrors,
							flags.IsMission,
							flags.IsCoAgent,
							personalityBasis,
						)
					}
				}
				activityKG := kg
				if !runtimeMemoryWriteAllowed(cfg, "graph", sid) {
					activityKG = nil
				}
				captureActivityTurnWithDigest(
					shortTermMem,
					activityKG,
					sid,
					runCfg.MessageSource,
					userMsg,
					activityToolNames,
					runCfg.IsMission || runCfg.MessageSource == "mission" || sid == "maintenance",
					!isMaintenance && sid != "maintenance",
					batchResult.ActivityDigest,
					"runtime_helper_batch",
				)
			})
		} else {
			// No helper turn analysis and no LLM mood analysis run for this turn:
			// let Decisions appraise praise/criticism (never for autonomous or delegated runs).
			// The hub admits one background call at a time, so appraisal and memory
			// analysis (salience gate) run one after the other, each with its own budget.
			var sequentialSteps []func(context.Context)
			if !cfg.Personality.EngineV2 && !isEmpty && runTurnSideEffects && personalityEnabled && personalityBasis != nil && shortTermMem != nil &&
				!isAutonomousRun && !runCfg.IsMission && !flags.IsMission && !runCfg.IsCoAgent && !runCfg.IsMaintenance && sessionID != "maintenance" {
				appraisalBasis := personalityBasis
				sequentialSteps = append(sequentialSteps, func(stepCtx context.Context) {
					appraiseTurnWithDecisions(stepCtx, runCfg, appraisalBasis, meta, s.currentLogger)
				})
			}
			// Real-time memory analysis: async post-response extraction of memory-worthy content
			if memAnalysis.Enabled && memAnalysis.RealTime && !isEmpty && runTurnSideEffects && shortTermMem != nil {
				userMsg := lastUserMsg
				aResp := content
				sid := sessionID
				sequentialSteps = append(sequentialSteps, func(stepCtx context.Context) {
					runMemoryAnalysis(withDecisionConsumers(stepCtx, runCfg.DecisionConsumers), cfg, s.currentLogger, shortTermMem, kg, longTermMem, userMsg, aResp, sid, runCfg.learningAnalysisScope())
				})
			}
			if len(sequentialSteps) > 0 {
				_ = sideEffects.Go(func(taskCtx context.Context) { runSideEffectSteps(taskCtx, 60*time.Second, sequentialSteps...) })
			}

			if !isEmpty && runTurnSideEffects && shortTermMem != nil {
				activityToolNames := append([]string(nil), turnToolNames...)
				activityToolSummaries := append([]string(nil), turnToolSummaries...)
				userMsg := lastUserMsg
				aResp := content
				sid := sessionID
				_ = sideEffects.Go(func(taskCtx context.Context) {
					captureActivityTurnContext(taskCtx,
						cfg,
						s.currentLogger,
						shortTermMem,
						kg,
						sid,
						runCfg.MessageSource,
						userMsg,
						aResp,
						activityToolNames,
						activityToolSummaries,
						runCfg.IsMission || runCfg.MessageSource == "mission" || sid == "maintenance",
						!isMaintenance && sid != "maintenance",
					)
				})
			}
		}

		// Journal auto-trigger: create entries for significant tool chains
		if runTurnSideEffects {
			JournalAutoTrigger(cfg, shortTermMem, s.currentLogger, sessionID, recentTools, lastUserMsg)
		}

		if !isEmpty && runTurnSideEffects {
			rf := cfg.Agent.ReuseFirst
			if !rf.AutoMaterialize {
				s.currentLogger.Debug("[ReuseFirst] Auto-materialisation disabled by config", "session_id", sessionID)
			} else if reuseFirstSessionAtCap(sessionID, rf.MaxArtifactsPerSession) {
				s.currentLogger.Info("[ReuseFirst] Skipping materialisation: per-session cool-down reached",
					"session_id", sessionID,
					"cap", rf.MaxArtifactsPerSession)
			} else {
				outcome := DeriveRunOutcomeFromSummaries(turnToolSummaries)
				evaluation := evaluateReusabilityWithOutcome(lastUserMsg, content, turnToolNames, turnToolSummaries, reuseLookup, outcome, rf.RequireSuccessSignal)
				if evaluation.Decision == ReusableArtifactNone {
					s.currentLogger.Debug("[ReuseFirst] No materialisation",
						"session_id", sessionID,
						"reason", evaluation.Reason,
						"any_tool_error", outcome.AnyToolError,
						"recovery_loop_hits", outcome.RecoveryLoopHits)
				} else {
					if err := applyReusabilityDecisionContext(ctx, runCfg, s.currentLogger, evaluation); err != nil {
						s.currentLogger.Warn("[ReuseFirst] Failed to apply reusability decision", "error", err, "reuse_decision", evaluation.Decision)
					} else {
						reuseFirstSessionRecord(sessionID, evaluation.Decision)
					}
				}
			}
		}

		// Weekly reflection: async trigger if configured and due.
		if memAnalysis.Enabled && memAnalysis.WeeklyReflection && runTurnSideEffects && weeklyReflectionDue(cfg, shortTermMem) && shortTermMem != nil {
			_ = sideEffects.Go(func(taskCtx context.Context) {
				if _, err := runWeeklyReflectionJob(taskCtx, cfg, s.currentLogger, client, shortTermMem, kg, longTermMem, s.runCfg.PlannerDB); err != nil {
					s.currentLogger.Warn("Weekly reflection failed", "error", err)
				}
			})
		}

		return resp, nil
	}
}

// Helpers moved to agent_loop_helpers.go
