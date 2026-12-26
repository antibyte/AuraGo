package agent

import (
	"aurago/internal/codegraph"
	"context"
	"database/sql"
	"log/slog"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/remote"
	"aurago/internal/security"
	"aurago/internal/services"
	"aurago/internal/sqlconnections"
	"aurago/internal/tools"
	"aurago/internal/unkernel"
	"aurago/internal/vaultprompt"
	"aurago/internal/webhooks"
)

// MessageSourceFlow is the MessageSource of a tool call made by an EasyDrag flow node
// (internal/server/flows_tool_invoker.go). Such calls never get the local Ollama exception
// of api_request.
const MessageSourceFlow = "flow"

// DispatchContext bundles the shared dependencies passed through the tool-dispatch chain.
// It replaces the 30+ individual function parameters that were previously threaded
// from DispatchToolCall → dispatchInner → dispatchExec/Comm/Services/Infra.
type DispatchContext struct {
	// APIRequestVaultQuery is trusted per-call metadata from the flow bridge.
	APIRequestVaultQuery string `json:"-"`

	Ctx                  context.Context // Per-call owner; populated only on a local dispatch copy.
	actionLedger         *agentActionLedger
	actionEvent          *AgentActionEvent
	browserLinuxRun      *browserLinuxRunBinding
	browserLinuxTarget   unkernel.BridgeTarget
	browserLinuxLabel    string
	CodeGraph            *codegraph.Manager
	CodeProject          codegraph.Project
	WriteTargets         *services.WriteTargets
	WorkChainID          string
	LearningScope        memory.LearningScope
	LearningTargetScope  func(action, resource string) (memory.LearningScope, bool)
	LearningProjectValid func(codegraph.Project) bool
	LearningFingerprint  string
	MemoryCorrections    *memoryCorrectionRun
	// ToolDetailFits checks a complete discovery detail against every route.
	ToolDetailFits func(string) bool
	// inlineBasis sizes the automatic inline budget of this dispatch
	// (toolResultInlineBudget); zero when no model request is known
	// (standalone tool bridges).
	inlineBasis inlineBudgetBasis
	// discoveryReinjects is set when this run re-attaches a hidden native tool's
	// schema after discovery or a direct call (discoveryReinjectsSchemas), so
	// discovery may advertise "direct". Runs that fix their schemas up front
	// (Looper, flows, MCP) leave it false and keep invoke_tool.
	discoveryReinjects   bool
	DiscoveryRunID       string
	ExecutionHooks       *ExecutionHooks
	Cfg                  *config.Config
	Logger               *slog.Logger
	LLMClient            llm.ChatClient
	toolLLMUsageObserver *PromptUsageObserver
	Vault                *security.Vault
	Registry             *tools.ProcessRegistry
	Manifest             *tools.Manifest
	CronManager          *tools.CronManager
	MissionManagerV2     *tools.MissionManagerV2
	WebhookManager       *webhooks.Manager
	LongTermMem          memory.VectorDB
	ShortTermMem         *memory.SQLiteMemory
	KG                   *memory.KnowledgeGraph
	InventoryDB          *sql.DB
	InvasionDB           *sql.DB
	CheatsheetDB         *sql.DB
	ImageGalleryDB       *sql.DB
	MediaRegistryDB      *sql.DB
	HomepageRegistryDB   *sql.DB
	ContactsDB           *sql.DB
	PlannerDB            *sql.DB
	SQLConnectionsDB     *sql.DB
	SQLConnectionPool    *sqlconnections.ConnectionPool
	RemoteHub            *remote.RemoteHub
	HistoryMgr           *memory.HistoryManager
	IsMaintenance        bool
	Guardian             *security.Guardian
	LLMGuardian          *security.LLMGuardian
	SessionID            string
	MQTTRelayTopic       string
	MissionID            string
	FlowID               string
	RunID                string
	IsCoAgent            bool
	CoAgentSpecialist    string
	ParentSessionID      string
	ParentIsMaintenance  bool
	CoAgentRegistry      *CoAgentRegistry
	BudgetTracker        *budget.Tracker
	DaemonSupervisor     *tools.DaemonSupervisor
	PreparationService   *services.MissionPreparationService
	WorkspaceSearch      *services.WorkspaceSearchService
	ExecutionTimeMs      int64
	MessageSource        string

	CodeStudioWorkspaceID string // see RunConfig.CodeStudioWorkspaceID

	VoiceOutputActive    bool
	Broker               FeedbackBroker
	UserContext          string
	AllowedTools         map[string]struct{}
	ToolScopeRestricted  bool
	AllowedAgentSkills   map[string]struct{}
	SkillScopeRestricted bool
	VaultSecretPrompter  *vaultprompt.Manager
	VaultSecretTarget    vaultprompt.Target

	// AuthorizingUserIntent pins a delegated run to its human request, including
	// an explicitly empty request. Model-written task text cannot replace it.
	AuthorizingUserIntent *string

	// FormaWebOwner is attested by web or Desktop chat ingress.
	FormaWebOwner bool
}
