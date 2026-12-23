package agent

import (
	"aurago/internal/codegraph"
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/decisions/consumers"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/prompts"
	"aurago/internal/remote"
	"aurago/internal/security"
	"aurago/internal/services"
	"aurago/internal/sqlconnections"
	"aurago/internal/tools"
	"aurago/internal/vaultprompt"
	"aurago/internal/webhooks"

	"github.com/sashabaranov/go-openai"
)

// Agent encapsulates the agent's dependencies and state.
type Agent struct {
	Cfg                *config.Config
	Logger             *slog.Logger
	ShortTermMem       *memory.SQLiteMemory
	LongTermMem        memory.VectorDB
	Vault              *security.Vault
	Registry           *tools.ProcessRegistry
	CronManager        *tools.CronManager
	KG                 *memory.KnowledgeGraph
	InventoryDB        *sql.DB
	InvasionDB         *sql.DB
	CheatsheetDB       *sql.DB
	ImageGalleryDB     *sql.DB
	MediaRegistryDB    *sql.DB
	HomepageRegistryDB *sql.DB
}

func init() {
	startInterruptCleaner()
}

// NewAgent creates a new Agent instance.
func NewAgent(cfg *config.Config, logger *slog.Logger, stm *memory.SQLiteMemory, ltm memory.VectorDB, vault *security.Vault, registry *tools.ProcessRegistry, cron *tools.CronManager, kg *memory.KnowledgeGraph, inventoryDB *sql.DB, invasionDB *sql.DB, cheatsheetDB *sql.DB, imageGalleryDB *sql.DB, mediaRegistryDB *sql.DB, homepageRegistryDB *sql.DB) *Agent {
	return &Agent{
		Cfg:                cfg,
		Logger:             logger,
		ShortTermMem:       stm,
		LongTermMem:        ltm,
		Vault:              vault,
		Registry:           registry,
		CronManager:        cron,
		KG:                 kg,
		InventoryDB:        inventoryDB,
		InvasionDB:         invasionDB,
		CheatsheetDB:       cheatsheetDB,
		ImageGalleryDB:     imageGalleryDB,
		MediaRegistryDB:    mediaRegistryDB,
		HomepageRegistryDB: homepageRegistryDB,
	}
}

// Shutdown ensures all agent resources are released properly.
func (a *Agent) Shutdown() error {
	a.Logger.Info("Agent shutdown initiated...")

	if a.CronManager != nil {
		_ = a.CronManager.Close()
	}

	if err := ShutdownSideEffects(defaultSideEffectShutdownTimeout); err != nil {
		a.Logger.Warn("Timed out waiting for agent side effects", "error", err)
	}

	if a.ShortTermMem != nil {
		if err := a.ShortTermMem.Close(); err != nil {
			a.Logger.Error("Failed to close SQLite memory", "error", err)
		}
	}

	if a.LongTermMem != nil {
		if err := a.LongTermMem.Close(); err != nil {
			a.Logger.Error("Failed to close VectorDB", "error", err)
		}
	}

	if a.KG != nil {
		if err := a.KG.Close(); err != nil {
			a.Logger.Error("Failed to close Knowledge Graph", "error", err)
		}
	}

	CloseMeshCentralClient()

	a.Logger.Info("Agent shutdown completed.")
	return nil
}

// FeedbackBroker provides an abstraction for real-time status updates,
// allowing the reasoning loop to be used by multiple transports (SSE, Telegram, etc.)

var (
	globalTokenCount     atomic.Int64
	globalTokenEstimated atomic.Bool

	sessionInterrupts = make(map[string]time.Time)
	muInterrupts      sync.Mutex

	debugModeEnabled bool
	muDebugMode      sync.Mutex

	voiceModeEnabled bool
	muVoiceMode      sync.Mutex
)

// GlobalTokenCount returns the current total token count across all sessions.
func GlobalTokenCount() int64 {
	return globalTokenCount.Load()
}

// AddGlobalTokenCount adds tokens to the global counter. Returns the new total.
func AddGlobalTokenCount(tokens int) int64 {
	return globalTokenCount.Add(int64(tokens))
}

// GlobalTokenEstimated returns true if the global token count was computed via estimation.
func GlobalTokenEstimated() bool {
	return globalTokenEstimated.Load()
}

// SetGlobalTokenEstimated marks the global token count as estimated.
func SetGlobalTokenEstimated(estimated bool) {
	globalTokenEstimated.Store(estimated)
}

// SetDebugMode enables or disables the runtime debug mode for the agent.
// When enabled, the agent's system prompt includes an extra debugging instruction.
func SetDebugMode(enabled bool) {
	muDebugMode.Lock()
	defer muDebugMode.Unlock()
	debugModeEnabled = enabled
}

// GetDebugMode returns whether debug mode is currently active.
func GetDebugMode() bool {
	muDebugMode.Lock()
	defer muDebugMode.Unlock()
	return debugModeEnabled
}

// ToggleDebugMode flips the current debug mode state and returns the new value.
func ToggleDebugMode() bool {
	muDebugMode.Lock()
	defer muDebugMode.Unlock()
	debugModeEnabled = !debugModeEnabled
	return debugModeEnabled
}

// SetVoiceMode enables or disables voice output mode (TTS auto-play / voice notes).
func SetVoiceMode(enabled bool) {
	muVoiceMode.Lock()
	defer muVoiceMode.Unlock()
	voiceModeEnabled = enabled
}

// GetVoiceMode returns whether voice output mode is currently active.
func GetVoiceMode() bool {
	muVoiceMode.Lock()
	defer muVoiceMode.Unlock()
	return voiceModeEnabled
}

// ToggleVoiceMode flips the current voice mode state and returns the new value.
func ToggleVoiceMode() bool {
	muVoiceMode.Lock()
	defer muVoiceMode.Unlock()
	voiceModeEnabled = !voiceModeEnabled
	return voiceModeEnabled
}

// InterruptSession marks a specific session as interrupted.
func InterruptSession(sessionID string) {
	CancelActionApprovals(sessionID)
	muInterrupts.Lock()
	defer muInterrupts.Unlock()
	sessionInterrupts[sessionID] = time.Now()
}

// checkAndClearInterrupt returns true if the session was interrupted and clears the flag.
// If notBefore is provided, older interrupts are treated as stale for this loop.
func checkAndClearInterrupt(sessionID string, notBefore ...time.Time) bool {
	muInterrupts.Lock()
	defer muInterrupts.Unlock()
	if ts, ok := sessionInterrupts[sessionID]; ok {
		delete(sessionInterrupts, sessionID)
		if len(notBefore) > 0 && !notBefore[0].IsZero() && ts.Before(notBefore[0]) {
			return false
		}
		return true
	}
	return false
}

// startInterruptCleaner runs a background goroutine that purges stale interrupt
// entries. An interrupt older than 5 minutes is considered stale (the session
// loop either picked it up or is gone).
func startInterruptCleaner() {
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			cutoff := time.Now().Add(-5 * time.Minute)
			muInterrupts.Lock()
			for id, ts := range sessionInterrupts {
				if ts.Before(cutoff) {
					delete(sessionInterrupts, id)
				}
			}
			muInterrupts.Unlock()
		}
	}()
}

// estimateTokens provides a rough character-based token count for when the API doesn't return one.
func estimateTokens(text string) int {
	return estimateTokensForModel(text, "")
}

// estimateTokensForModel estimates the token count using tiktoken BPE encoding.
// Falls back to character-based heuristic only if tiktoken is unavailable.
func estimateTokensForModel(text string, model string) int {
	if text == "" {
		return 0
	}
	return prompts.CountTokensForModel(text, model)
}

// ── Recency-Boosted Re-ranking (Phase A3) ──────────────────────────

type FeedbackBroker interface {
	Send(event, message string)
	SendJSON(jsonStr string)
	SendLLMStreamDelta(content, toolName, toolID string, index int, finishReason string)
	SendLLMStreamDone(finishReason string)
	SendTokenUpdate(prompt, completion, total, sessionTotal, globalTotal int, isEstimated, isFinal bool, source string)
	SendThinkingBlock(provider, content, state string)
}

type TypedFeedbackBroker interface {
	SendTyped(eventType string, payload interface{}) bool
}

// TypedFeedbackDeliveryBroker is implemented by transports that can report
// which deterministic delivery path accepted a typed event.
type TypedFeedbackDeliveryBroker interface {
	SendTypedWithTransport(eventType string, payload interface{}) (bool, string)
}

// NoopBroker is a silent fallback for transports that don't support real-time feedback
type NoopBroker struct{}

func (n NoopBroker) Send(event, message string) {}
func (n NoopBroker) SendJSON(jsonStr string)    {}
func (n NoopBroker) SendLLMStreamDelta(content, toolName, toolID string, index int, finishReason string) {
}
func (n NoopBroker) SendLLMStreamDone(finishReason string) {}
func (n NoopBroker) SendTokenUpdate(prompt, completion, total, sessionTotal, globalTotal int, isEstimated, isFinal bool, source string) {
}
func (n NoopBroker) SendThinkingBlock(provider, content, state string) {}

// StringOrArray is a ToolCall field type that accepts both a JSON string
// and a JSON array (the LLM sometimes sends _todo as ["item1","item2",...]
// instead of a plain string, which would cause json.Unmarshal to fail and
// break tool-call detection entirely).
type StringOrArray string

func (s *StringOrArray) UnmarshalJSON(data []byte) error {
	// Try plain string first.
	var str string
	if err := json.Unmarshal(data, &str); err == nil {
		*s = StringOrArray(str)
		return nil
	}
	// Fall back to array-of-anything and join to a newline-separated string.
	var arr []interface{}
	if err := json.Unmarshal(data, &arr); err == nil {
		parts := make([]string, 0, len(arr))
		for _, v := range arr {
			if str, ok := v.(string); ok {
				parts = append(parts, str)
				continue
			}
			if encoded, err := json.Marshal(v); err == nil {
				parts = append(parts, string(encoded))
				continue
			}
			parts = append(parts, fmt.Sprintf("%v", v))
		}
		*s = StringOrArray(strings.Join(parts, "\n"))
		return nil
	}
	// Last resort: store raw JSON.
	*s = StringOrArray(string(data))
	return nil
}

// StringOrJSON accepts either a plain JSON string or a native JSON value such as
// an object/array and stores the latter as compact JSON text. This lets the agent
// accept model outputs like "sections": [...] without breaking typed decoding.
type StringOrJSON string

func (s *StringOrJSON) UnmarshalJSON(data []byte) error {
	if len(data) == 0 {
		*s = ""
		return nil
	}

	var str string
	if err := json.Unmarshal(data, &str); err == nil {
		*s = StringOrJSON(str)
		return nil
	}

	trimmed := strings.TrimSpace(string(data))
	if trimmed == "null" {
		*s = ""
		return nil
	}

	var normalized interface{}
	if err := json.Unmarshal(data, &normalized); err != nil {
		return err
	}
	compact, err := json.Marshal(normalized)
	if err != nil {
		return err
	}
	*s = StringOrJSON(compact)
	return nil
}

// ToolCall represents a parsed tool invocation from the LLM.
type ToolCall struct {
	// Shared wire arguments keep their tool-specific shape in Params.
	CorrectionChanges  []memory.MemoryCorrectionChange `json:"-"`
	CorrectionEvidence []correctionEvidenceRequest     `json:"-"`

	nativeCall          *openai.ToolCall
	TransportAction     string                   `json:"-"`
	normalizedFrom      string                   // Tool name a Game Maker run called before canonicalization; "" when unchanged
	PreparationError    string                   `json:"-"`
	DispatchStatus      ToolResultStatus         `json:"-"`
	Action              string                   `json:"action"`
	SubOperation        string                   `json:"sub_operation"`
	Code                string                   `json:"code"`
	Key                 string                   `json:"key"`
	Value               string                   `json:"value"`
	Name                string                   `json:"name"`
	Description         string                   `json:"description"`
	Package             string                   `json:"package"`
	Args                interface{}              `json:"args"`
	Background          bool                     `json:"background"`
	PID                 int                      `json:"pid"`
	IsTool              bool                     `json:"-"`
	RawCodeDetected     bool                     `json:"-"`
	XMLFallbackDetected bool                     `json:"-"` // Model used proprietary XML (e.g. minimax:tool_call) instead of native API
	RawJSON             string                   `json:"-"`
	NativeCallID        string                   `json:"-"` // Native API tool call ID for role=tool responses
	NativeArgsMalformed bool                     `json:"-"`
	NativeArgsError     string                   `json:"-"`
	NativeArgsRaw       string                   `json:"-"`
	Todo                StringOrArray            `json:"_todo,omitempty"` // Session-scoped task list piggybacked on every tool call
	Operation           string                   `json:"operation"`
	ActionType          string                   `json:"action_type"` // Alias for operation (used by some models like glm-5.1)
	Fact                string                   `json:"fact"`
	ID                  string                   `json:"id"`
	CronExpr            string                   `json:"cron_expr"`
	TaskPrompt          string                   `json:"task_prompt"`
	EventType           string                   `json:"event_type"`
	Skill               string                   `json:"skill"`
	SkillID             string                   `json:"skill_id"`
	SkillArgs           map[string]interface{}   `json:"skill_args"`
	Content             string                   `json:"content"`
	Query               string                   `json:"query"` // Alias for content in query_memory
	HistoryQuery        string                   `json:"history_query"`
	Resource            string                   `json:"resource"`
	Mode                string                   `json:"mode"`
	Sources             []string                 `json:"sources"`         // Memory sources filter for query_memory/context_memory
	Scope               string                   `json:"scope"`           // Scope for memory_reflect
	ContextDepth        string                   `json:"context_depth"`   // Depth for context_memory (shallow, normal, deep)
	TimeRange           string                   `json:"time_range"`      // Temporal window for context_memory
	IncludeRelated      bool                     `json:"include_related"` // Expand contextual relationships in context_memory
	Metadata            map[string]interface{}   `json:"metadata"`
	FilePath            string                   `json:"file_path"`
	Path                string                   `json:"path"` // Alias for file_path
	FilePathParam       string                   `json:"-"`    // Name the text parser filled FilePath from (sendTelegramFilePath); never in JSON or Params
	Destination         string                   `json:"destination"`
	Dest                string                   `json:"dest"` // Alias for destination
	Items               []map[string]interface{} `json:"items"`
	URL                 string                   `json:"url"`
	Method              string                   `json:"method"`
	Headers             map[string]string        `json:"headers"`
	Params              map[string]interface{}   `json:"params"`
	WebhookName         string                   `json:"webhook_name"`
	Parameters          interface{}              `json:"parameters"`
	PayloadType         string                   `json:"payload_type"`
	BodyTemplate        string                   `json:"body_template"`
	Tag                 string                   `json:"tag"`
	Hostname            string                   `json:"hostname"`
	Host                string                   `json:"host"`       // generic target host (ping, etc.)
	Selector            string                   `json:"selector"`   // CSS selector (web_capture)
	OutputDir           string                   `json:"output_dir"` // output directory override
	ServerID            string                   `json:"server_id"`
	MemoryKey           string                   `json:"memory_key"`   // Synonym for fact
	MemoryValue         string                   `json:"memory_value"` // Synonym for fact/content
	NotifyOnCompletion  bool                     `json:"notify_on_completion"`
	Body                string                   `json:"body"`
	Source              string                   `json:"source"`
	Target              string                   `json:"target"`
	Relation            string                   `json:"relation"`
	Properties          map[string]string        `json:"properties"`
	NewRelation         string                   `json:"new_relation"`
	Depth               int                      `json:"depth"`
	Preview             bool                     `json:"preview"`
	Port                int                      `json:"port"`
	Username            string                   `json:"username"`
	Password            string                   `json:"password"`
	Owner               string                   `json:"owner"`
	PrivateKeyPath      string                   `json:"private_key_path"`
	Tags                string                   `json:"tags"`
	Direction           string                   `json:"direction"`
	LocalPath           string                   `json:"local_path"`
	RemotePath          string                   `json:"remote_path"`
	ToolName            string                   `json:"tool_name"`
	Tool                string                   `json:"tool"`         // Hallucination fallback
	ToolCallAction      string                   `json:"tool_call"`    // MiniMax format: {"tool_call": "action_name"}
	Arguments           interface{}              `json:"arguments"`    // Hallucination fallback
	ActionInput         map[string]interface{}   `json:"action_input"` // LangChain-style nested params
	Label               string                   `json:"label"`
	ArtifactType        string                   `json:"artifact_type"`
	ArtifactID          string                   `json:"artifact_id"`
	ArtifactIDs         []string                 `json:"artifact_ids"`
	IDs                 []string                 `json:"ids"`
	Command             string                   `json:"command"`
	ThresholdLow        int                      `json:"threshold_low"`
	ThresholdMedium     int                      `json:"threshold_medium"`
	Pinned              bool                     `json:"pinned"`
	Locked              bool                     `json:"locked"`
	IPAddress           string                   `json:"ip_address"`
	To                  string                   `json:"to"`
	CC                  string                   `json:"cc"`
	Subject             string                   `json:"subject"`
	Folder              string                   `json:"folder"`
	Limit               int                      `json:"limit"`
	Account             string                   `json:"account"` // email account ID (multi-account)
	ChannelID           string                   `json:"channel_id"`
	Message             string                   `json:"message"`
	Question            string                   `json:"question"`
	Severity            string                   `json:"severity"`
	DedupKey            string                   `json:"dedup_key"`
	WakeupRequested     bool                     `json:"wakeup_requested"`
	// Telnyx fields
	CallControlID string   `json:"call_control_id,omitempty"`
	MaxDigits     int      `json:"max_digits,omitempty"`
	AudioURL      string   `json:"audio_url,omitempty"`
	MediaURLs     []string `json:"media_urls,omitempty"`
	// Notes / To-Do fields
	Title              string   `json:"title"`
	Priority           int      `json:"priority"`
	AcceptanceCriteria string   `json:"acceptance_criteria"`
	IncludeArchived    bool     `json:"include_archived,omitempty"`
	DueDate            string   `json:"due_date"`
	Category           string   `json:"category"`
	Done               int      `json:"done"` // -1=all, 0=open, 1=done (filter for list)
	TaskID             string   `json:"task_id"`
	MissionID          string   `json:"mission_id"`
	Status             string   `json:"status"`
	ContactIDs         []string `json:"contact_ids,omitempty"`
	Result             string   `json:"result"`
	Error              string   `json:"error"`
	// Journal fields
	EntryType  string `json:"entry_type"`
	Importance int    `json:"importance"`
	FromDate   string `json:"from_date"`
	ToDate     string `json:"to_date"`
	EntryID    int64  `json:"entry_id"`
	// Inventory / Device fields
	DeviceType string `json:"device_type,omitempty"`
	MACAddress string `json:"mac_address,omitempty"` // Optional MAC for Wake-on-LAN
	NoteID     int64  `json:"note_id"`
	// Google Workspace fields
	DocumentID   string          `json:"document_id"`
	MaxResults   int             `json:"max_results"`
	Append       bool            `json:"append"`
	MessageID    string          `json:"message_id"`
	InboxID      string          `json:"inbox_id"`
	ThreadID     string          `json:"thread_id"`
	DraftID      string          `json:"draft_id"`
	AddLabels    []string        `json:"add_labels"`
	RemoveLabels []string        `json:"remove_labels"`
	EventID      string          `json:"event_id"`
	StartTime    string          `json:"start_time"`
	EndTime      string          `json:"end_time"`
	FileID       string          `json:"file_id"`
	Range        string          `json:"range"`
	Values       [][]interface{} `json:"values"`
	// Vision / STT fields
	Prompt string `json:"prompt"`
	// Home Assistant fields
	EntityID    string                 `json:"entity_id"`
	Domain      string                 `json:"domain"`
	Service     string                 `json:"service"`
	ServiceData map[string]interface{} `json:"service_data"`
	// Docker fields
	ContainerID string            `json:"container_id"`
	Image       string            `json:"image"`
	Env         []string          `json:"env"`
	Ports       map[string]string `json:"ports"`
	Volumes     []string          `json:"volumes"`
	CommandArgs []string          `json:"command_args"`
	AutoRemove  bool              `json:"auto_remove"`
	Restart     string            `json:"restart"`
	Force       bool              `json:"force"`
	Tail        int               `json:"tail"`
	All         bool              `json:"all"`
	Network     string            `json:"network"`
	Driver      string            `json:"driver"`
	User        string            `json:"user"`
	File        string            `json:"file"`
	// Co-Agent fields
	CoAgentID    string                 `json:"co_agent_id"`
	Task         string                 `json:"task"`
	ContextHints []string               `json:"context_hints"`
	Specialist   string                 `json:"specialist"` // specialist role for spawn_specialist
	OutputSchema map[string]interface{} `json:"output_schema,omitempty"`
	// TTS / Chromecast fields
	Text        string  `json:"text"`
	DeviceAddr  string  `json:"device_addr"`
	DeviceName  string  `json:"device_name"`
	DevicePort  int     `json:"device_port"`
	Volume      float64 `json:"volume"`
	ContentType string  `json:"content_type"`
	MIMEType    string  `json:"mime_type"`
	Language    string  `json:"language"`
	// MDNS / UPnP fields
	ServiceType string `json:"service_type"`
	Timeout     int    `json:"timeout"`
	// Network scan auto-registration
	AutoRegister      bool     `json:"auto_register,omitempty"`
	RegisterType      string   `json:"register_type,omitempty"`
	RegisterTags      []string `json:"register_tags,omitempty"`
	OverwriteExisting bool     `json:"overwrite_existing,omitempty"`
	// MeshCentral fields
	MeshID      string `json:"mesh_id"`
	NodeID      string `json:"node_id"`
	PowerAction int    `json:"power_action"`
	// Remote Control fields
	DeviceID  string `json:"device_id"`
	Recursive bool   `json:"recursive"`
	FullPage  bool   `json:"full_page"`
	Count     int    `json:"count"`
	// Notification fields
	Channel string `json:"channel"`
	// Webhook fields
	Slug    string `json:"slug"`
	TokenID string `json:"token_id"`
	Enabled bool   `json:"enabled"`
	// Proxmox fields
	VMID         string `json:"vmid"`
	VMType       string `json:"vm_type"`
	ResourceType string `json:"resource_type"`
	UPID         string `json:"upid"`
	// Ollama fields
	Model string `json:"model"`
	// Ansible fields
	Module    string `json:"module"`     // ansible module name for adhoc (e.g. "ping", "shell", "copy")
	HostLimit string `json:"host_limit"` // ansible --limit: restrict playbook/adhoc to subset of hosts
	SkipTags  string `json:"skip_tags"`  // ansible --skip-tags
	Inventory string `json:"inventory"`  // inventory path override (defaults to sidecar default)
	// Invasion Control fields
	NestID   string `json:"nest_id"`   // invasion nest ID for nest_status/assign_egg
	NestName string `json:"nest_name"` // invasion nest name (alternative lookup)
	EggID    string `json:"egg_id"`    // invasion egg ID for assign_egg
	EggName  string `json:"egg_name"`  // invasion egg name (alternative lookup for send_task)
	// Image sending
	Caption string `json:"caption"`
	// Image generation fields
	SourceImage   string `json:"source_image"`
	EnhancePrompt *bool  `json:"enhance_prompt,omitempty"` // pointer: nil = not provided, true/false = explicit
	Size          string `json:"size"`
	Quality       string `json:"quality"`
	Style         string `json:"style"`
	// MQTT fields
	Topic   string `json:"topic"`
	Payload string `json:"payload"`
	Retain  bool   `json:"retain"`
	QoS     int    `json:"qos"`
	// MCP fields
	// Sandbox fields
	SandboxLang string   `json:"sandbox_lang"` // language for execute_sandbox (python, javascript, go, etc.)
	Libraries   []string `json:"libraries"`    // optional packages to install before running sandbox code
	// Vault secret injection for Python tools
	VaultKeys           []string `json:"vault_keys,omitempty"`             // vault secret keys to inject as AURAGO_SECRET_<KEY> env vars
	CredentialIDs       []string `json:"credential_ids,omitempty"`         // credential UUIDs to inject as AURAGO_CRED_<NAME>_* env vars
	EnableToolBridge    bool     `json:"enable_tool_bridge,omitempty"`     // allow this foreground Python run to call allowlisted AuraGo tools
	EnableSDK           bool     `json:"enable_sdk,omitempty"`             // legacy alias for enable_tool_bridge
	ToolBridgeCallLimit int      `json:"tool_bridge_call_limit,omitempty"` // per-run Python bridge call limit
	// Homepage fields
	Framework  string   `json:"framework"`   // web framework: next, vite, astro, svelte, vue, html
	Viewport   string   `json:"viewport"`    // screenshot viewport: "1280x720"
	Packages   []string `json:"packages"`    // npm packages to install
	ProjectDir string   `json:"project_dir"` // subdirectory within /workspace
	BuildDir   string   `json:"build_dir"`   // build output directory (auto-detected if empty)
	Template   string   `json:"template"`    // project template: portfolio, blog, landing, dashboard
	AutoFix    bool     `json:"auto_fix"`    // attempt auto-fix on build failure
	GitMessage string   `json:"git_message"` // commit message for git operations
	// Circuit Breaker Override - ermöglicht temporäre Erhöhung des Limits für komplexe Operationen
	CircuitBreakerOverride int    `json:"circuit_breaker_override,omitempty"`
	GuardianJustification  string `json:"_guardian_justification,omitempty"` // agent explains why a blocked tool call is needed
	GuardianBlocked        bool   `json:"_guardian_blocked,omitempty"`       // true if Guardian blocked this tool call
	GuardianBlockReason    string `json:"_guardian_block_reason,omitempty"`  // reason for Guardian block
	// Netlify fields
	SiteID       string `json:"site_id"`       // Netlify site ID
	DeployID     string `json:"deploy_id"`     // Netlify deploy ID
	FormID       string `json:"form_id"`       // Netlify form ID
	HookID       string `json:"hook_id"`       // Netlify hook ID
	EnvKey       string `json:"env_key"`       // environment variable key
	EnvValue     string `json:"env_value"`     // environment variable value
	EnvContext   string `json:"env_context"`   // env var context: all, production, deploy-preview, branch-deploy, dev
	SiteName     string `json:"site_name"`     // site subdomain name (for create)
	Draft        bool   `json:"draft"`         // deploy as draft
	HookType     string `json:"hook_type"`     // hook type: url, email, slack
	HookEvent    string `json:"hook_event"`    // hook event: deploy_created, deploy_building, deploy_failed, etc.
	CustomDomain string `json:"custom_domain"` // custom domain for site
	// AdGuard Home fields
	Offset int `json:"offset"` // pagination offset
	// Cheat Sheet fields
	Active       *bool  `json:"active,omitempty"`        // pointer so nil = not provided vs false = explicitly inactive
	AttachmentID string `json:"attachment_id,omitempty"` // attachment ID for cheatsheet attach/detach
	// Media Registry / Homepage Registry fields
	MediaType string `json:"media_type,omitempty"` // image, tts, audio, music
	TagMode   string `json:"tag_mode,omitempty"`   // add, remove, set (for media_registry tag op)
	Reason    string `json:"reason,omitempty"`     // edit reason (homepage_registry log_edit)
	Problem   string `json:"problem,omitempty"`    // problem description (homepage_registry log_problem/resolve_problem)
	Notes     string `json:"notes,omitempty"`      // additional notes
	// Document Creator fields
	PaperSize   string       `json:"paper_size,omitempty"`   // A4, A3, Letter, Legal
	Landscape   bool         `json:"landscape,omitempty"`    // landscape orientation
	Sections    StringOrJSON `json:"sections,omitempty"`     // JSON array of document sections for Maroto
	SourceFiles StringOrJSON `json:"source_files,omitempty"` // JSON array of file paths for merge/convert
	Filename    string       `json:"filename,omitempty"`     // output filename without extension
	// Archive fields
	Format string `json:"format,omitempty"` // zip or tar.gz
	// DNS Lookup fields
	RecordType string `json:"record_type,omitempty"` // A, AAAA, MX, NS, TXT, CNAME, PTR, all
	// Crawler fields
	MaxDepth       int    `json:"max_depth,omitempty"`       // link depth to follow (1-5)
	MaxPages       int    `json:"max_pages,omitempty"`       // max pages to crawl (1-100)
	AllowedDomains string `json:"allowed_domains,omitempty"` // comma-separated domain whitelist
	// Port Scanner fields
	PortRange string `json:"port_range,omitempty"` // e.g. "80", "80,443", "1-1024", "common"
	TimeoutMs int    `json:"timeout_ms,omitempty"` // per-port timeout in milliseconds
	// S3 Storage fields
	Bucket            string `json:"bucket,omitempty"`             // S3 bucket name
	Prefix            string `json:"prefix,omitempty"`             // S3 object key prefix for listing
	DestinationBucket string `json:"destination_bucket,omitempty"` // target bucket (copy/move)
	DestinationKey    string `json:"destination_key,omitempty"`    // target key (copy/move)
	// PDF Operations fields
	OutputFile    string `json:"output_file,omitempty"`    // output file path
	Pages         string `json:"pages,omitempty"`          // page numbers (e.g. "1,3,5" or page range)
	WatermarkText string `json:"watermark_text,omitempty"` // text for PDF watermark
	// Image Processing fields
	Width        int    `json:"width,omitempty"`         // image width in pixels
	Height       int    `json:"height,omitempty"`        // image height in pixels
	QualityPct   int    `json:"quality_pct,omitempty"`   // quality percentage (1-100)
	OutputFormat string `json:"output_format,omitempty"` // target format (png, jpeg, gif, bmp, tiff)
	CropX        int    `json:"crop_x,omitempty"`        // crop start X
	CropY        int    `json:"crop_y,omitempty"`        // crop start Y
	CropWidth    int    `json:"crop_width,omitempty"`    // crop width
	CropHeight   int    `json:"crop_height,omitempty"`   // crop height
	Angle        int    `json:"angle,omitempty"`         // rotation angle (90, 180, 270)
	// WHOIS fields
	IncludeRaw bool `json:"include_raw,omitempty"` // include raw WHOIS response
	// Site Monitor fields
	MonitorID string `json:"monitor_id,omitempty"` // site monitor ID
	Interval  string `json:"interval,omitempty"`   // monitoring interval description
	// Form Automation fields
	Fields        StringOrJSON `json:"fields,omitempty"`         // JSON map of CSS selector → value
	ScreenshotDir string       `json:"screenshot_dir,omitempty"` // directory for post-action screenshot
	// UPnP Scan fields
	SearchTarget string `json:"search_target,omitempty"` // UPnP search target (e.g. "ssdp:all")
	TimeoutSecs  int    `json:"timeout_secs,omitempty"`  // discovery timeout in seconds
	DelaySeconds int    `json:"delay_seconds,omitempty"` // delay before a background task starts
	IntervalSecs int    `json:"interval_seconds,omitempty"`
	// Address Book fields
	Email          string `json:"email,omitempty"`        // contact email
	Phone          string `json:"phone,omitempty"`        // contact phone number
	Mobile         string `json:"mobile,omitempty"`       // contact mobile number
	ContactAddress string `json:"address,omitempty"`      // contact postal address
	Relationship   string `json:"relationship,omitempty"` // contact relationship type
	Birthday       string `json:"birthday,omitempty"`     // contact birthday in YYYY-MM-DD format
	Reminder       string `json:"reminder,omitempty"`     // birthday reminder: none, day, week, month
	// SQL Connections fields
	ConnectionName   string `json:"connection_name,omitempty"`   // target database connection name
	SQLQuery         string `json:"sql_query,omitempty"`         // SQL statement to execute
	TableName        string `json:"table_name,omitempty"`        // table name for describe operations
	DatabaseName     string `json:"database_name,omitempty"`     // database name or sqlite file path
	SSLMode          string `json:"ssl_mode,omitempty"`          // SSL mode: disable, require, verify-ca, verify-full
	CredentialAction string `json:"credential_action,omitempty"` // keep, replace, delete for stored credentials
	AllowRead        *bool  `json:"allow_read,omitempty"`        // permission: SELECT
	AllowWrite       *bool  `json:"allow_write,omitempty"`       // permission: INSERT
	AllowChange      *bool  `json:"allow_change,omitempty"`      // permission: UPDATE
	AllowDelete      *bool  `json:"allow_delete,omitempty"`      // permission: DELETE
	DockerTemplate   string `json:"docker_template,omitempty"`   // docker template: postgres, mysql, mariadb
}

// coerceToolCallStringFields rewrites top-level fields of a ToolCall JSON
// object that the schema expects as strings but some LLMs occasionally emit as
// numbers, booleans, or arrays (e.g. MiniMax sending "id": 5, or a namespaced
// email tool sending "to": ["user@example.com"]). The raw values remain
// accessible through the flat Params map populated by UnmarshalJSON.
var toolCallStringFields = map[string]struct{}{
	"id":          {},
	"message_id":  {},
	"task_id":     {},
	"artifact_id": {},
	"file_id":     {},
	"device_id":   {},
	"nest_id":     {},
	"egg_id":      {},
	"skill_id":    {},
	"thread_id":   {},
	"contact_id":  {},
	"event_id":    {}, // go2rtc detection event ids arrive as JSON numbers; the literal stays exact
	"to":          {},
	"cc":          {},
	// code and value are text in ToolCall, but models send a number (ecalc: code 472, value 4700; the keyboard code of
	// desktop_input) or a list of words (a colour code). The typed field holds the text (a list is joined with ", ");
	// Params keeps what was sent (restoreOriginalToolArgTypes), so a tool that forwards or reads the raw value sees it.
	"code":  {},
	"value": {},
	// text is the text of the TTS tools, but virtual_workspace declares it a boolean (read_file: also return the decoded text).
	// A schema-conforming "text": false must not fail the whole call; Params keeps the boolean the tool reads.
	"text": {},
}

var toolCallStringMapFields = map[string]struct{}{
	"properties": {},
}

var toolCallBoolFields struct {
	once sync.Once
	set  map[string]struct{}
}

func getToolCallBoolFields() map[string]struct{} {
	toolCallBoolFields.once.Do(func() {
		fields := make(map[string]struct{})
		typ := reflect.TypeOf(ToolCall{})
		for i := 0; i < typ.NumField(); i++ {
			field := typ.Field(i)
			if !isToolCallBoolType(field.Type) {
				continue
			}
			name := strings.Split(field.Tag.Get("json"), ",")[0]
			if name == "" || name == "-" {
				continue
			}
			fields[name] = struct{}{}
		}
		toolCallBoolFields.set = fields
	})
	return toolCallBoolFields.set
}

func isToolCallBoolType(typ reflect.Type) bool {
	if typ.Kind() == reflect.Bool {
		return true
	}
	return typ.Kind() == reflect.Ptr && typ.Elem().Kind() == reflect.Bool
}

// toolCallSharedFieldKind is the JSON type the typed ToolCall field of a shared key holds.
type toolCallSharedFieldKind int

const (
	sharedFieldString     toolCallSharedFieldKind = iota // string field: a JSON number or array does not fit
	sharedFieldInt                                       // int field: a JSON string does not fit
	sharedFieldStringList                                // []string field: a JSON string or object does not fit
)

// toolCallSharedFieldKinds lists the JSON keys whose typed ToolCall field belongs to ONE tool while another tool declares
// the same property with a different JSON type (priority is an int for co-agents and memory notes but a label for
// notifications and todos; channel is the notification channel name but a slot number for meshcore; and so on). The
// ToolCall struct is shared, so one such value used to fail the whole call (invalid_arguments) although it matches the
// schema of the tool that was called. Handlers of these tools read the flat Params map, not the typed field.
//
// withholdMismatchedSharedFields takes a value of the listed mismatching JSON type out of the typed decode: the typed
// field stays at its zero value and Params keeps what the model sent. Every other type, null and a value that fits the
// field are left alone, so a real mistake still fails. Unlike toolCallStringFields nothing is converted: the typed field
// has no meaningful text for these values.
var toolCallSharedFieldKinds = map[string]toolCallSharedFieldKind{
	"priority":        sharedFieldInt,        // ToolCall.Priority int; send_notification, send_telegram, cyd_display, manage_todos send a label
	"power_action":    sharedFieldInt,        // ToolCall.PowerAction int; meshcentral sends off, reset, sleep, amt_on, ...
	"channel":         sharedFieldString,     // ToolCall.Channel string; meshcore sends a slot number
	"quality":         sharedFieldString,     // ToolCall.Quality string; remote_control screenshots send 1-100
	"allowed_domains": sharedFieldString,     // ToolCall.AllowedDomains string; here_now_site sends a list of domains
	"command":         sharedFieldString,     // ToolCall.Command string; huggingface job_run_container sends a list of words
	"env":             sharedFieldStringList, // ToolCall.Env []string; huggingface sends an object or an object text
}

// withholdMismatchedSharedFields removes the toolCallSharedFieldKinds keys whose JSON type does not fit their typed field
// from the data used for the typed decode and returns their raw JSON. When there is nothing to withhold (not an object,
// not parseable, no key present, every value fits or has another type) it returns data itself, untouched.
func withholdMismatchedSharedFields(data []byte) ([]byte, map[string]json.RawMessage) {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return data, nil
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return data, nil
	}
	var withheld map[string]json.RawMessage
	for key, kind := range toolCallSharedFieldKinds {
		val, ok := raw[key]
		if !ok {
			continue
		}
		v := bytes.TrimSpace(val)
		if len(v) == 0 || !kind.mismatches(v[0]) {
			continue
		}
		if withheld == nil {
			withheld = make(map[string]json.RawMessage)
		}
		withheld[key] = val
		delete(raw, key)
	}
	if len(withheld) == 0 {
		return data, nil
	}
	out, err := json.Marshal(raw)
	if err != nil {
		return data, nil
	}
	return out, withheld
}

// mismatches reports whether a JSON value starting with first is one of the types the typed field cannot hold, but that
// the other tool sharing the key sends. Booleans, null and everything else are not listed on purpose.
func (kind toolCallSharedFieldKind) mismatches(first byte) bool {
	switch kind {
	case sharedFieldString:
		return first == '[' || first == '-' || (first >= '0' && first <= '9')
	case sharedFieldInt:
		return first == '"'
	case sharedFieldStringList:
		return first == '"' || first == '{'
	}
	return false
}

func coerceToolCallStringFields(data []byte) []byte {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return data
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return data
	}
	changed := false
	if val, ok := raw["items"]; ok {
		v := bytes.TrimSpace(val)
		if len(v) > 0 && v[0] == '"' {
			raw["_items_raw"] = val
			raw["items"] = json.RawMessage(`[]`)
			changed = true
		}
	}
	for key, val := range raw {
		if _, ok := toolCallStringFields[key]; !ok {
			continue
		}
		v := bytes.TrimSpace(val)
		if len(v) == 0 || v[0] == '"' || bytes.Equal(v, []byte("null")) {
			continue
		}
		first := v[0]
		var coerced []byte
		var err error
		if first == '[' {
			var arr []interface{}
			if json.Unmarshal(v, &arr) != nil {
				continue
			}
			parts := make([]string, 0, len(arr))
			for _, item := range arr {
				parts = append(parts, fmt.Sprintf("%v", item))
			}
			coerced, err = json.Marshal(strings.Join(parts, ", "))
		} else if (first >= '0' && first <= '9') || first == '-' || first == 't' || first == 'f' {
			coerced, err = json.Marshal(string(v))
		}
		if err != nil || len(coerced) == 0 {
			continue
		}
		raw[key] = coerced
		changed = true
	}
	if !changed {
		return data
	}
	out, err := json.Marshal(raw)
	if err != nil {
		return data
	}
	return out
}

func coerceToolCallStringMapFields(data []byte) []byte {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return data
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return data
	}
	changed := false
	for key, val := range raw {
		if _, ok := toolCallStringMapFields[key]; !ok {
			continue
		}
		coerced, ok := coerceJSONStringMap(val)
		if !ok {
			continue
		}
		raw[key] = coerced
		changed = true
	}
	if !changed {
		return data
	}
	out, err := json.Marshal(raw)
	if err != nil {
		return data
	}
	return out
}

func coerceJSONStringMap(raw json.RawMessage) (json.RawMessage, bool) {
	value := bytes.TrimSpace(raw)
	if len(value) == 0 || bytes.Equal(value, []byte("null")) {
		return nil, false
	}
	if value[0] == '"' {
		var rawString string
		if err := json.Unmarshal(value, &rawString); err != nil {
			return nil, false
		}
		trimmed := strings.TrimSpace(rawString)
		if !strings.HasPrefix(trimmed, "{") || !strings.HasSuffix(trimmed, "}") {
			return json.RawMessage(`{}`), true
		}
		value = []byte(trimmed)
	}
	if value[0] != '{' {
		return json.RawMessage(`{}`), true
	}
	var obj map[string]interface{}
	if err := json.Unmarshal(value, &obj); err != nil {
		return json.RawMessage(`{}`), true
	}
	out := make(map[string]string, len(obj))
	for key, val := range obj {
		switch typed := val.(type) {
		case string:
			out[key] = typed
		case nil:
			out[key] = ""
		default:
			out[key] = fmt.Sprintf("%v", typed)
		}
	}
	coerced, err := json.Marshal(out)
	if err != nil {
		return nil, false
	}
	return coerced, true
}

func coerceToolCallBoolFields(data []byte) []byte {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return data
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(data, &raw); err != nil {
		return data
	}

	changed := false
	boolFields := getToolCallBoolFields()
	for key, val := range raw {
		if _, ok := boolFields[key]; !ok {
			continue
		}
		v := bytes.TrimSpace(val)
		if len(v) == 0 || bytes.Equal(v, []byte("null")) {
			continue
		}

		coerced, ok := coerceJSONBool(v)
		if !ok {
			continue
		}
		raw[key] = coerced
		changed = true
	}
	if !changed {
		return data
	}
	out, err := json.Marshal(raw)
	if err != nil {
		return data
	}
	return out
}

func coerceJSONBool(raw []byte) (json.RawMessage, bool) {
	switch raw[0] {
	case '"':
		var value string
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, false
		}
		parsed, ok := parseLooseBool(value)
		if !ok {
			return nil, false
		}
		if parsed {
			return json.RawMessage(`true`), true
		}
		return json.RawMessage(`false`), true
	case '0', '1':
		var value float64
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, false
		}
		switch value {
		case 0:
			return json.RawMessage(`false`), true
		case 1:
			return json.RawMessage(`true`), true
		}
	}
	return nil, false
}

func parseLooseBool(value string) (bool, bool) {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "true", "t", "yes", "y", "1", "on":
		return true, true
	case "false", "f", "no", "n", "0", "off":
		return false, true
	default:
		return false, false
	}
}

func (tc *ToolCall) UnmarshalJSON(data []byte) error {
	// Preserve existing field-based decoding but also build a robust flat args map
	// so tool-specific decoders can read from `tc.Params` only.
	type toolCallAlias ToolCall
	originalData := data

	// Some LLMs (e.g. MiniMax) occasionally emit numeric values for fields that the
	// schema declares as strings (most notably "id"). Coerce common scalar-string
	// fields to strings before typed decoding so a single mistyped value does not
	// reject the entire tool call. The flat Params map below preserves the raw
	// values for any tool-specific decoder that cares about the original type.
	data = coerceToolCallStringFields(data)
	data = coerceToolCallBoolFields(data)
	data = coerceToolCallStringMapFields(data)
	// Keys that another tool declares with a different JSON type than their typed field (priority, channel, command, ...)
	// stay out of the typed decode; they are put back into Params below.
	data, withheld := withholdMismatchedSharedFields(data)

	// Start from the current state so absent JSON fields do not zero-out values that
	// were set programmatically (e.g. native-tool shortcut prefill).
	decoded := toolCallAlias(*tc)
	if err := json.Unmarshal(data, &decoded); err != nil {
		return err
	}
	*tc = ToolCall(decoded)

	var raw map[string]interface{}
	if err := json.Unmarshal(data, &raw); err != nil {
		// If raw parsing fails, keep the typed decode and leave Params as-is.
		return nil
	}
	restoreOriginalArrayToolArgs(raw, originalData, "to", "cc")
	restoreOriginalToolArgTypes(raw, originalData, "code", "value", "text")
	// The withheld values are not in raw (they were removed from data): the flat Params map keeps them as sent, a number
	// as a number, a list as a list, an object as an object. raw is overlaid last below, so this also covers the plain
	// json.Unmarshal path where Params has no pre-filled copy.
	for key, value := range withheld {
		var decoded interface{}
		if err := json.Unmarshal(value, &decoded); err != nil {
			continue
		}
		raw[key] = decoded
	}

	merged := make(map[string]interface{})
	// Start with the explicit `params` object if present.
	if rawParams, ok := raw["params"].(map[string]interface{}); ok {
		for k, v := range rawParams {
			merged[k] = v
		}
	}
	// Then merge in any already-decoded Params (e.g. native call path).
	for k, v := range tc.Params {
		merged[k] = v
	}
	// Finally overlay all top-level keys (excluding the params container itself).
	for k, v := range raw {
		if k == "params" {
			continue
		}
		merged[k] = v
	}

	tc.Params = merged
	return nil
}

func restoreOriginalArrayToolArgs(raw map[string]interface{}, originalData []byte, keys ...string) {
	if len(raw) == 0 || len(keys) == 0 {
		return
	}
	var original map[string]json.RawMessage
	if err := json.Unmarshal(originalData, &original); err != nil {
		return
	}
	for _, key := range keys {
		value, ok := original[key]
		if !ok || len(bytes.TrimSpace(value)) == 0 || bytes.TrimSpace(value)[0] != '[' {
			continue
		}
		var decoded interface{}
		if err := json.Unmarshal(value, &decoded); err != nil {
			continue
		}
		raw[key] = decoded
	}
}

// restoreOriginalToolArgTypes puts the JSON value that was sent for each key back into the flat Params map when
// coerceToolCallStringFields turned it into text for the typed ToolCall field: a number stays a number, an array an array,
// a boolean a boolean. Strings need no restoring.
func restoreOriginalToolArgTypes(raw map[string]interface{}, originalData []byte, keys ...string) {
	if len(raw) == 0 || len(keys) == 0 {
		return
	}
	var original map[string]json.RawMessage
	if err := json.Unmarshal(originalData, &original); err != nil {
		return
	}
	for _, key := range keys {
		value := bytes.TrimSpace(original[key])
		if len(value) == 0 || value[0] == '"' || bytes.Equal(value, []byte("null")) {
			continue
		}
		var decoded interface{}
		if err := json.Unmarshal(value, &decoded); err != nil {
			continue
		}
		raw[key] = decoded
	}
}

// GetArgs returns Args as a string slice, handling various input types (slice of strings or interface).
func (tc ToolCall) GetArgs() []string {
	if tc.Args == nil {
		return nil
	}
	if slice, ok := tc.Args.([]string); ok {
		return slice
	}
	if slice, ok := tc.Args.([]interface{}); ok {
		var res []string
		for _, v := range slice {
			if s, ok := v.(string); ok {
				res = append(res, s)
			} else {
				res = append(res, fmt.Sprintf("%v", v))
			}
		}
		return res
	}
	return nil
}

// RunConfig holds all the dependencies required to run the agent loop,
// consolidating the parameter list that was previously over 20 items long.
type RunConfig struct {
	CodeGraph             *codegraph.Manager
	CodeProject           codegraph.Project
	WriteTargets          *services.WriteTargets
	WorkChainID           string
	AllowProjectLearnings bool
	// LearningScope is supplied only by server-owned workspace/project resolution.
	LearningScope        memory.LearningScope
	LearningTargetScope  func(action, resource string) (memory.LearningScope, bool)
	LearningProjectValid func(codegraph.Project) bool
	LearningFingerprint  string
	// Empty mode follows the interactive source policy; off/pinned bypass routing.
	// Auto is for explicit routing preparation such as the administrator preview.
	TaskRoutingMode string
	// TaskRouting is frozen after preparation, including every tool round.
	TaskRouting           *TaskRoutingDecision
	TaskRoutingImageInput bool
	TaskRoutingPreview    bool
	// RoutingDecisions is supplied by the server; it grants scoring only.
	RoutingDecisions TaskDecisionService
	helperAppraisal  *memory.PersonalityAppraisal
	// DecisionConsumers is supplied by the server; it grants scoring only.
	DecisionConsumers consumers.Service
	// TaskRoutingClassifier restricts explicit previews to local/decisions/helper.
	TaskRoutingClassifier string
	// TaskRoutingText captures human text before media enrichment. A non-nil
	// empty value prevents falling back to attachment contents or chat history.
	TaskRoutingText *string
	// HumanInput is captured only at authenticated human ingress. Never infer it
	// from request roles, history, prefixes, snapshots or model output.
	HumanInput     *memory.HumanInput
	DiscoveryRunID string
	// ExecutionHooks are optional server-owned boundaries for isolated jobs.
	ExecutionHooks     *ExecutionHooks
	IterationLimit     int
	Config             *config.Config
	Logger             *slog.Logger
	LLMClient          llm.ChatClient
	ShortTermMem       *memory.SQLiteMemory
	HistoryManager     *memory.HistoryManager
	LongTermMem        memory.VectorDB
	KG                 *memory.KnowledgeGraph
	InventoryDB        *sql.DB
	InvasionDB         *sql.DB
	CheatsheetDB       *sql.DB
	ImageGalleryDB     *sql.DB
	MediaRegistryDB    *sql.DB
	HomepageRegistryDB *sql.DB
	ContactsDB         *sql.DB
	PlannerDB          *sql.DB
	SQLConnectionsDB   *sql.DB
	SQLConnectionPool  *sqlconnections.ConnectionPool
	RemoteHub          *remote.RemoteHub
	Vault              *security.Vault
	Registry           *tools.ProcessRegistry
	Manifest           *tools.Manifest
	CronManager        *tools.CronManager
	MissionManagerV2   *tools.MissionManagerV2
	WebhookManager     *webhooks.Manager
	CoAgentRegistry    *CoAgentRegistry
	BudgetTracker      *budget.Tracker
	DaemonSupervisor   *tools.DaemonSupervisor
	LLMGuardian        *security.LLMGuardian
	PreparationService *services.MissionPreparationService
	WorkspaceSearch    *services.WorkspaceSearchService
	SideEffects        *AsyncTaskGroup
	SessionID          string
	MQTTRelayTopic     string // server-owned ingress topic for live relay revocation
	// UserIntent is the immutable human-authored request for this turn. Entry
	// points should set it explicitly; direct callers retain the compatibility
	// fallback to the last initial user message.
	UserIntent string
	// DelegatedTask is model-authored work context for a local co-agent. It is
	// separate from UserIntent, which retains the initiating human request.
	DelegatedTask string
	// TrustedPromptAddenda contains request-local execution contracts that are
	// fitted into the generated system prompt. Callers must never place user or
	// external content here.
	TrustedPromptAddenda []prompts.PromptAddendum
	IsMaintenance        bool
	IsCoAgent            bool
	CoAgentSpecialist    string
	CoAgentTokenLimit    int
	ParentSessionID      string
	// UntrustedProvenance is set for a queued run (follow_up, wait_for_event) whose
	// queuing session had read third-party content; the run's session starts tainted.
	UntrustedProvenance bool
	IsMission           bool   // true when triggered by a mission (skips RAG, personality, profiling)
	MissionID           string // mission ID for logging/tracking
	// CodeStudioWorkspaceID is the SSH workspace of a Code Studio desktop chat turn,
	// resolved by the server. Only code_studio_workspace calls naming it may run.
	CodeStudioWorkspaceID string

	MessageSource     string // origin channel: "web_chat", "telegram", "whatsapp", "discord", "a2a", "sms", "mission"
	FormaWebOwner     bool   // authenticated browser owner; set by the chat handler
	VoiceOutputActive bool   // true when the user's speaker toggle is on
	// SuppressOperationalNotices leaves the daily notice for ordinary chat
	// instead of interrupting an embedded app assistant.
	SuppressOperationalNotices bool
	// SuppressTurnSideEffects disables derived memory, personality, journal,
	// activity and reuse-first work for privacy-sensitive transient sessions.
	// It preserves the historical behavior when false.
	SuppressTurnSideEffects bool
	// RunComplete is an optional server-owned phase boundary. Once true, finish
	// tool-result bookkeeping and return without another dispatch or LLM request.
	// It must inspect authoritative state, never model prose or tool-output text.
	RunComplete func() bool
	// RecoveryNudge, when set, replaces the generic feedback for a text-only reply
	// in an isolated run. native says which call form the model must use.
	RecoveryNudge func(native bool) string
	// Checkpoint retains a private, provider-native conversation at completed
	// tool boundaries and on exit. It must not publish messages as user chat.
	Checkpoint func([]openai.ChatCompletionMessage) error
	// PreserveReasoning keeps provider-returned reasoning in this isolated
	// continuation, subject to the same route/context budgets as other history.
	PreserveReasoning bool
	// StableSystemPrompt snapshots the base instructions for an isolated run.
	// Dynamic feedback belongs in appended messages; route budgets and dispatch
	// policy are still checked on every iteration. Start a new run for a new phase.
	StableSystemPrompt bool
	// PreparedPrompt bypasses the dynamic builder with a complete trusted profile.
	// Limits, prompt security, provider projection and live authorization still apply.
	PreparedPrompt *PreparedPromptProfile
	UsageObserver  *PromptUsageObserver
	// RequireCompleteStream prevents interrupted or truncated provider output
	// from being treated as executable work in an isolated coding workflow.
	RequireCompleteStream bool
	// RetryStreamIdle allows one retry of a stalled, incomplete stream. Only
	// Game Maker renews it after a successful tool call. All run budgets apply.
	RetryStreamIdle bool
	// StreamThroughput replaces the fixed per-call timeout of streamed calls
	// with a progress-based deadline: the configured LLM timeout is its base
	// and req.MaxTokens its reserve. Slow models that keep streaming finish;
	// nil keeps the fixed timeout.
	StreamThroughput *llm.ThroughputPolicy
	// ToolCallLimit is an optional server-owned fixed budget for this run.
	// Zero retains the normal configuration and tool-specific calculation.
	ToolCallLimit int
	// AllowedTools is an additive hard scope for native tools. Nil preserves the
	// historical unrestricted behavior; an explicit empty slice allows no tools.
	AllowedTools []string
	// NativeToolSchemas freezes the native tool catalog for this run. Nil builds
	// a fresh catalog from Config; an explicit (including empty) slice uses the
	// supplied per-session snapshot.
	NativeToolSchemas []openai.Tool
	// AllowedAgentSkills is a binding package-name scope for Agent Skills. Nil
	// preserves the historical unrestricted behavior; an explicit empty slice
	// exposes no Agent Skills through list/activate.
	AllowedAgentSkills []string
	// VaultSecretPrompter is present only for an authenticated interactive
	// client that can receive the secure secret-entry prompt.
	VaultSecretPrompter *vaultprompt.Manager
	VaultSecretTarget   vaultprompt.Target
}

func dispatchInner(ctx context.Context, tc ToolCall, dc *DispatchContext) (output string) {
	if ctx == nil {
		ctx = context.Background()
	}
	local := *dc
	local.Ctx = ctx
	dc = &local
	if dc.AuthorizingUserIntent != nil {
		dc.UserContext = *dc.AuthorizingUserIntent
	}
	ctx = context.WithValue(ctx, projectRunKey{}, dc)
	tc = prepareToolCall(tc, dc)
	if tc.PreparationError != "" {
		return tc.PreparationError
	}
	if refusal := checkDispatchActionPolicy(ctx, tc, dc); refusal != nil {
		setToolOutcome(ctx, refusal.Status)
		return refusal.Output
	}
	logger := dc.Logger
	if !dispatchToolAllowed(dc, tc.Action) {
		return toolScopeDeniedFor(dc, tc.Action)
	}
	if tc.TransportAction != "" && !dispatchToolAllowed(dc, tc.TransportAction) {
		return toolScopeDeniedFor(dc, tc.TransportAction)
	}

	if blocked := roleToolRestriction(tc, dc); blocked != "" {
		return blocked
	}
	if blocked, advisory := checkLearningAction(ctx, tc, dc); blocked != "" {
		return blocked
	} else if advisory != "" {
		defer func() { output += advisory }()
	}
	if refusal := startDispatchedToolAction(ctx, tc, dc); refusal != nil {
		setToolOutcome(ctx, refusal.Status)
		return refusal.Output
	}

	unavailable := toolRuntimeUnavailable(dc, tc.Action)
	if unavailable != "" && (dc.ExecutionHooks == nil || dc.ExecutionHooks.HandleTool == nil) {
		return toolSetupRequiredOutput(unavailable)
	}
	if hooks := dc.ExecutionHooks; hooks != nil {
		if hooks.BeforeTool != nil {
			if err := hooks.BeforeTool(ctx, tc); err != nil {
				return executionHookError(err)
			}
		}
		if hooks.AfterTool != nil {
			defer func() { output = hooks.AfterTool(ctx, tc, output) }()
		}
		if hooks.HandleTool != nil {
			if result, handled := hooks.HandleTool(ctx, tc); handled {
				return result
			}
		}
	}
	if unavailable != "" {
		return toolSetupRequiredOutput(unavailable)
	}
	if tc.Action == "brave_search" && dc.MessageSource == "meshcore_reply" {
		return dispatchMeshCoreSearch(tc, dc)
	}

	// Route to sub-dispatchers
	ctx = withBackgroundCodeAction(ctx, tc, dc)
	if result, ok := dispatchExec(ctx, tc, dc); ok {
		return result
	}
	if result, ok := dispatchComm(ctx, tc, dc); ok {
		return result
	}
	if result, ok := dispatchServices(ctx, tc, dc); ok {
		return result
	}
	if result, ok := dispatchInfra(ctx, tc, dc); ok {
		return result
	}

	// Homepage operations, the git aliases and "exec" with a command named as tools
	// were rewritten by prepareToolCall, so every gate above judged the call they
	// stand for. Nothing is redirected here: a rewrite after the gates would run a
	// call no gate has seen.
	logger.Warn("LLM requested unknown action", "action", tc.Action)
	hint := ""
	switch tc.Action {
	case "exec":
		hint = " Use execute_shell with a 'command' field to run shell commands."
	case "git", "git_status", "git_log", "git_diff", "git_commit", "git_push", "git_pull":
		hint = " Use execute_shell with the git command in the 'command' field."
	case "list_files", "read_file", "write_file":
		hint = " Use homepage_file with operation " + tc.Action + " for homepage project files, or filesystem for other files."
	}
	if guidance, _ := unknownToolGuidance(dc, tc.Action); guidance != "" {
		hint += " " + guidance
	}
	return fmt.Sprintf("Tool Output: ERROR unknown action '%s'.%s Available actions are listed in the tool schema.", echoedToolName(tc.Action), hint)
}

func isCoAgentMissionReadOperation(operation string) bool {
	switch operation {
	case "list", "get", "status":
		return true
	default:
		return false
	}
}
