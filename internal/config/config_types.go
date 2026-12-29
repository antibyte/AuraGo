package config

import (
	"aurago/internal/meshcore"
	"context"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"gopkg.in/yaml.v3"
)

// Defined here to avoid a circular dependency on the security package.
type SecretReader interface {
	ReadSecret(key string) (string, error)
}

// SecretWriter is the write side of the vault, used for one-time migrations.
type SecretWriter interface {
	WriteSecret(key, value string) error
}

// SecretReadWriter combines read and write vault access.
type SecretReadWriter interface {
	SecretReader
	SecretWriter
}

// OAuthToken represents an OAuth2 token stored in the vault.
type OAuthToken struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	TokenType    string `json:"token_type"`
	Expiry       string `json:"expiry"` // RFC3339
	// Scopes contains the provider-returned OAuth grant set. Local config grants
	// must not be used as a substitute when this field is absent.
	Scopes []string `json:"scopes,omitempty"`
}

// IndexingDirectory describes a single directory to index with an optional custom collection name.
// When Collection is empty, the default collection "file_index" is used.
type IndexingDirectory struct {
	Path       string `yaml:"path"`
	Collection string `yaml:"collection"` // optional; empty = default "file_index"
	// AllowMediaAnalysis is the per-folder opt-in for sending this folder's
	// images, audio and scanned PDFs to the Vision LLM or the multimodal
	// embedding provider. It is an additional, required gate next to the global
	// capability switches indexing.index_images and embeddings.multimodal, and
	// stays off unless the user enables it for the folder.
	AllowMediaAnalysis bool `yaml:"allow_media_analysis,omitempty" json:"allow_media_analysis"`
}

// UnmarshalYAML accepts legacy path entries only in indexing.directories.
// Other path lists, including network share roots, must remain strings.
func (d *IndexingDirectory) UnmarshalYAML(node *yaml.Node) error {
	// The old matcher also accepted two-character prefixes such as C: and ab.
	prefix, _, slash := strings.Cut(node.Value, "/")
	if node.Kind == yaml.ScalarNode && node.ShortTag() == "!!str" && slash &&
		(prefix == "" || prefix == "." || utf8.RuneCountInString(prefix) == 2) {
		*d = IndexingDirectory{Path: node.Value}
		return nil
	}
	type directory IndexingDirectory
	var value directory
	if err := node.Decode(&value); err != nil {
		return err
	}
	*d = IndexingDirectory(value)
	return nil
}

type IndexingChunkingConfig struct {
	Strategy         string `yaml:"strategy" json:"strategy"`
	MaxChars         int    `yaml:"max_chars" json:"max_chars"`
	OverlapChars     int    `yaml:"overlap_chars" json:"overlap_chars"`
	MaxChunksPerFile int    `yaml:"max_chunks_per_file" json:"max_chunks_per_file"`
}

// WorkspaceSearchConfig controls the resident, workspace-scoped search index.
type WorkspaceSearchConfig struct {
	Enabled             bool     `yaml:"enabled" json:"enabled"`
	MaxFileSizeMB       int      `yaml:"max_file_size_mb" json:"max_file_size_mb"`
	MaxIndexSizeMB      int      `yaml:"max_index_size_mb" json:"max_index_size_mb"`
	MaxResults          int      `yaml:"max_results" json:"max_results"`
	PollIntervalSeconds int      `yaml:"poll_interval_seconds" json:"poll_interval_seconds"`
	FuzzyThreshold      float64  `yaml:"fuzzy_threshold" json:"fuzzy_threshold"`
	Exclude             []string `yaml:"exclude" json:"exclude"`
}

// MemoryOnDemandRetrievalConfig controls compact prompt context plus explicit recall tools.
type MemoryOnDemandRetrievalConfig struct {
	Enabled              bool   `yaml:"enabled"`
	MaxEssentialMemories int    `yaml:"max_essential_memories"`
	MaxAvailableMemories int    `yaml:"max_available_memories"`
	MaxAvailableKGNodes  int    `yaml:"max_available_kg_nodes"`
	MaxAvailableChars    int    `yaml:"max_available_chars"`
	DedupeScope          string `yaml:"dedupe_scope"`
}

// SpecialistConfig holds per-role configuration for a specialist co-agent.
// Empty LLM.Provider inherits from co_agents.llm, which in turn falls back to the main LLM.
type SpecialistConfig struct {
	Enabled          bool   `yaml:"enabled"`
	AdditionalPrompt string `yaml:"additional_prompt,omitempty"`
	CheatsheetID     string `yaml:"cheatsheet_id,omitempty"`
	LLM              struct {
		Provider     string `yaml:"provider"`         // provider entry ID (empty = inherit co_agents.llm)
		ProviderType string `yaml:"-"       json:"-"` // resolved
		BaseURL      string `yaml:"-"       json:"-"` // resolved
		APIKey       string `yaml:"-"       json:"-"` // resolved
		Model        string `yaml:"-"       json:"-"` // resolved
	} `yaml:"llm"`
	CircuitBreaker struct {
		MaxToolCalls   int `yaml:"max_tool_calls"`  // 0 = inherit co_agents value
		TimeoutSeconds int `yaml:"timeout_seconds"` // 0 = inherit co_agents value
		MaxTokens      int `yaml:"max_tokens"`      // 0 = inherit co_agents value
	} `yaml:"circuit_breaker"`
}

// ValidSpecialistRoles lists all recognized specialist role names.
var ValidSpecialistRoles = map[string]bool{
	"researcher": true,
	"coder":      true,
	"designer":   true,
	"security":   true,
	"writer":     true,
}

// ProviderCapabilities stores the model feature switches for a provider's
// current model. Auto defaults to true when omitted for backward compatibility.
type ProviderCapabilities struct {
	Auto              *bool  `yaml:"auto,omitempty" json:"auto,omitempty"`
	ToolCalling       bool   `yaml:"tool_calling,omitempty" json:"tool_calling"`
	StructuredOutputs bool   `yaml:"structured_outputs,omitempty" json:"structured_outputs"`
	Multimodal        bool   `yaml:"multimodal,omitempty" json:"multimodal"`
	DetectedModel     string `yaml:"detected_model,omitempty" json:"detected_model,omitempty"`
	Source            string `yaml:"source,omitempty" json:"source,omitempty"`
}

// AutoEnabled reports whether capability values should be detected from model
// metadata. Missing auto means true so existing configs keep auto behavior.
func (c ProviderCapabilities) AutoEnabled() bool {
	return c.Auto == nil || *c.Auto
}

// ProviderEntry defines a named LLM provider connection that can be referenced
// by multiple config slots (LLM, Fallback, Vision, Whisper, Embeddings, etc.).
type ProviderEntry struct {
	RuntimeOAuthToken string               `yaml:"-" json:"-"`                                                     // runtime-only access token; never a stored API key
	ID                string               `yaml:"id"       json:"id"`                                             // unique slug, e.g. "main", "vision", "local-ollama"
	Name              string               `yaml:"name"     json:"name"`                                           // human-readable label shown in UI
	Usage             string               `yaml:"usage,omitempty" json:"usage,omitempty"`                         // "general" (default/legacy) or "decisions"
	Type              string               `yaml:"type"     json:"type"`                                           // openai, openrouter, ollama, anthropic, google, custom
	BaseURL           string               `yaml:"base_url" json:"base_url"`                                       // API base URL
	APIKey            string               `yaml:"-" vault:"api_key" json:"-"`                                     // API key (vault-only)
	Model             string               `yaml:"model"    json:"model"`                                          // default model name
	ContextWindow     int                  `yaml:"context_window,omitempty" json:"context_window,omitempty"`       // optional model-context override; 0 = automatic
	MaxOutputTokens   int                  `yaml:"max_output_tokens,omitempty" json:"max_output_tokens,omitempty"` // optional output-limit override; 0 = automatic
	Capabilities      ProviderCapabilities `yaml:"capabilities,omitempty" json:"capabilities,omitempty"`

	// Cloudflare account identity, required for Workers AI and Cloudflare REST.
	AccountID string `yaml:"account_id,omitempty" json:"account_id"`           // Cloudflare account ID
	GatewayID string `yaml:"gateway_id,omitempty" json:"gateway_id,omitempty"` // explicit Cloudflare REST gateway

	// OAuth2 Authorization Code flow (optional, alternative to static API key)
	AuthType          string `yaml:"auth_type,omitempty"           json:"auth_type"`       // "api_key" (default) or "oauth2"
	OAuthAuthURL      string `yaml:"oauth_auth_url,omitempty"      json:"oauth_auth_url"`  // authorization endpoint
	OAuthTokenURL     string `yaml:"oauth_token_url,omitempty"     json:"oauth_token_url"` // token exchange endpoint
	OAuthClientID     string `yaml:"oauth_client_id,omitempty"     json:"oauth_client_id"` // client ID
	OAuthClientSecret string `yaml:"-" vault:"oauth_client_secret" json:"-"`               // client secret (vault-only)
	OAuthScopes       string `yaml:"oauth_scopes,omitempty"        json:"oauth_scopes"`    // space-separated scopes

	// Per-provider model cost overrides (used by budget tracker)
	Models []ModelCost `yaml:"models,omitempty" json:"models,omitempty"`
}

// ModelCatalogConfig controls read-only model/provider catalog metadata.
type ModelCatalogConfig struct {
	Enabled            bool     `yaml:"enabled" json:"enabled"`
	DisabledProviders  []string `yaml:"disabled_providers" json:"disabled_providers"`
	CatalogOnlyVisible bool     `yaml:"catalog_only_visible" json:"catalog_only_visible"`
	UpstreamVersion    string   `yaml:"upstream_version" json:"upstream_version"`
}

// EmailAccount defines one mail transport account. OAuth tokens and credentials
// are resolved from the Vault by the transport that owns the account.
type EmailAccount struct {
	ID                string `yaml:"id" json:"id"`
	Name              string `yaml:"name" json:"name"`
	ReceiveProtocol   string `yaml:"receive_protocol,omitempty" json:"receive_protocol,omitempty"`
	ReceiveTLS        string `yaml:"receive_tls,omitempty" json:"receive_tls,omitempty"`
	IMAPHost          string `yaml:"imap_host" json:"imap_host"`
	IMAPPort          int    `yaml:"imap_port" json:"imap_port"`
	POP3Host          string `yaml:"pop3_host,omitempty" json:"pop3_host,omitempty"`
	POP3Port          int    `yaml:"pop3_port,omitempty" json:"pop3_port,omitempty"`
	SMTPHost          string `yaml:"smtp_host" json:"smtp_host"`
	SMTPPort          int    `yaml:"smtp_port" json:"smtp_port"`
	SMTPTransport     string `yaml:"smtp_tls,omitempty" json:"smtp_tls,omitempty"`
	Username          string `yaml:"username" json:"username"`
	Password          string `yaml:"-" json:"-"`
	SMTPUsername      string `yaml:"smtp_username,omitempty" json:"smtp_username,omitempty"`
	SMTPPassword      string `yaml:"-" json:"-"`
	SMTPAuthMethod    string `yaml:"smtp_auth_method,omitempty" json:"smtp_auth_method,omitempty"`
	SMTPAuthSource    string `yaml:"smtp_auth_source,omitempty" json:"smtp_auth_source,omitempty"`
	FromAddress       string `yaml:"from_address" json:"from_address"`
	OAuthSource       string `yaml:"oauth_source,omitempty" json:"oauth_source,omitempty"`
	OAuthAccountID    string `yaml:"oauth_account_id,omitempty" json:"oauth_account_id,omitempty"`
	OAuthProvider     string `yaml:"oauth_provider,omitempty" json:"oauth_provider,omitempty"`
	OAuthClientID     string `yaml:"oauth_client_id,omitempty" json:"oauth_client_id,omitempty"`
	OAuthClientSecret string `yaml:"-" json:"-"`
	AgentMailInboxID  string `yaml:"agentmail_inbox_id,omitempty" json:"agentmail_inbox_id,omitempty"`
	AgentAccess       *bool  `yaml:"agent_access,omitempty" json:"agent_access,omitempty"`
	WatchEnabled      bool   `yaml:"watch_enabled" json:"watch_enabled"`
	WatchInterval     int    `yaml:"watch_interval_seconds" json:"watch_interval_seconds"`
	WatchFolder       string `yaml:"watch_folder" json:"watch_folder"`
	Disabled          bool   `yaml:"disabled" json:"-"`
	ReadOnly          bool   `yaml:"readonly" json:"-"`
}

// AllowsAgentAccess preserves access for legacy IMAP password accounts whose
// setting is absent. POP3 and OAuth transports are not wired to the general
// agent email tools, so they remain inaccessible even if explicitly toggled.
func (a EmailAccount) AllowsAgentAccess() bool {
	protocol := strings.ToLower(strings.TrimSpace(a.ReceiveProtocol))
	if protocol != "" && protocol != "imap" || strings.TrimSpace(a.OAuthSource) != "" || strings.EqualFold(strings.TrimSpace(a.SMTPAuthMethod), "xoauth2") {
		return false
	}
	return a.AgentAccess == nil || *a.AgentAccess
}

// AgentMailConfig configures the AgentMail API integration.
type AgentMailConfig struct {
	Enabled             bool   `yaml:"enabled" json:"enabled"`
	ReadOnly            bool   `yaml:"readonly" json:"readonly"`         // true = list/read only; block create/update/delete/send/reply/forward
	AllowDelete         bool   `yaml:"allow_delete" json:"allow_delete"` // explicit delete permission; readonly still wins
	APIKey              string `yaml:"-" vault:"api_key" json:"-"`       // vault-only: stored as agentmail_api_key
	InboxID             string `yaml:"inbox_id" json:"inbox_id"`
	AutoCreateInbox     bool   `yaml:"auto_create_inbox" json:"auto_create_inbox"`
	Username            string `yaml:"username" json:"username"`
	Domain              string `yaml:"domain" json:"domain"`
	DisplayName         string `yaml:"display_name" json:"display_name"`
	UseWebSocket        bool   `yaml:"use_websocket" json:"use_websocket"`
	PollIntervalSeconds int    `yaml:"poll_interval_seconds" json:"poll_interval_seconds"`
	RelayToAgent        bool   `yaml:"relay_to_agent" json:"relay_to_agent"`
	RelayCheatsheetID   string `yaml:"relay_cheatsheet_id" json:"relay_cheatsheet_id"`
	MaxAttachmentMB     int    `yaml:"max_attachment_mb" json:"max_attachment_mb"`
	BaseURL             string `yaml:"base_url" json:"base_url"`
	WebSocketURL        string `yaml:"websocket_url" json:"websocket_url"`
	// AllowedSenders limits whose mail the relay hands to the agent: full
	// addresses or "@domain" entries, compared case-insensitively. With
	// relay_to_agent on and the list empty no mail reaches the agent, the owner
	// only gets a quarantine notice; with entries, other senders are ignored.
	AllowedSenders []string `yaml:"allowed_senders" json:"allowed_senders"`
}

type WebhookParameter struct {
	Name        string `yaml:"name" json:"name"`               // e.g. "message", "user_id"
	Type        string `yaml:"type" json:"type"`               // "string", "number", "boolean"
	Description string `yaml:"description" json:"description"` // Crucial for LLM
	Required    bool   `yaml:"required" json:"required"`
}

type OutgoingWebhook struct {
	ID            string             `yaml:"id" json:"id"`
	Name          string             `yaml:"name" json:"name"`               // Agent uses this name
	Description   string             `yaml:"description" json:"description"` // Tells agent when to use it
	Method        string             `yaml:"method" json:"method"`           // GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS
	URL           string             `yaml:"-" json:"url"`                   // Vault-only; can contain {{variables}}
	Headers       map[string]string  `yaml:"headers,omitempty" json:"headers"`
	SecretHeaders map[string]string  `yaml:"-" json:"-"` // Runtime-only sensitive headers hydrated from the vault.
	Parameters    []WebhookParameter `yaml:"parameters" json:"parameters"`
	PayloadType   string             `yaml:"payload_type" json:"payload_type"` // "json", "form", "custom"
	BodyTemplate  string             `yaml:"-" json:"body_template"`           // Vault-only custom template.
}

// GotenbergConfig holds connection parameters for the Gotenberg Docker sidecar.
type GotenbergConfig struct {
	URL     string `yaml:"url"`     // Gotenberg API URL (default: "http://gotenberg:3000")
	Timeout int    `yaml:"timeout"` // request timeout in seconds (default: 120)
}

// DocumentCreatorConfig holds settings for the document_creator tool.
type DocumentCreatorConfig struct {
	AllowRemoteResources bool            `yaml:"allow_remote_resources"` // allow public resources in supplied HTML/Markdown; default false
	Enabled              bool            `yaml:"enabled"`                // enable document_creator tool
	Backend              string          `yaml:"backend"`                // "maroto" (default, built-in) or "gotenberg" (Docker sidecar)
	OutputDir            string          `yaml:"output_dir"`             // directory for generated documents (default: "data/documents")
	Gotenberg            GotenbergConfig `yaml:"gotenberg"`
}

// MediaConversionConfig holds settings for the media_conversion tool.
type MediaConversionConfig struct {
	Enabled         bool   `yaml:"enabled"`          // enable media_conversion tool
	ReadOnly        bool   `yaml:"readonly"`         // block conversion writes when true; info remains allowed
	FFmpegPath      string `yaml:"ffmpeg_path"`      // optional ffmpeg binary path override
	ImageMagickPath string `yaml:"imagemagick_path"` // optional ImageMagick binary path override
	TimeoutSeconds  int    `yaml:"timeout_seconds"`  // per-conversion timeout in seconds (5..1800, 0 = default)
	MaxFileSizeMB   int    `yaml:"max_file_size_mb"` // max input file size in MB (0 = unlimited, max 102400)
}

// VideoDownloadConfig holds settings for the video_download tool.
type VideoDownloadConfig struct {
	Enabled          bool   `yaml:"enabled"`            // enable video_download tool
	ReadOnly         bool   `yaml:"readonly"`           // allow search/info only when true
	AllowDownload    bool   `yaml:"allow_download"`     // allow downloading media files
	AllowTranscribe  bool   `yaml:"allow_transcribe"`   // allow downloading audio and transcribing it
	Mode             string `yaml:"mode"`               // "docker" (default) or "native"
	YtDlpPath        string `yaml:"yt_dlp_path"`        // native mode only; optional yt-dlp binary path override
	DownloadDir      string `yaml:"download_dir"`       // project-local directory for downloaded media
	MaxFileSizeMB    int    `yaml:"max_file_size_mb"`   // max downloaded file size in MB (0 = unlimited)
	TimeoutSeconds   int    `yaml:"timeout_seconds"`    // per-command timeout in seconds
	DefaultFormat    string `yaml:"default_format"`     // "best", "bestaudio", or yt-dlp format string
	MaxSearchResults int    `yaml:"max_search_results"` // maximum search results returned
	ContainerImage   string `yaml:"container_image"`    // Docker image used in docker mode
	AutoPull         bool   `yaml:"auto_pull"`          // pull Docker image automatically when missing
}

// SendYouTubeVideoConfig holds settings for sending YouTube embeds into chat.
type SendYouTubeVideoConfig struct {
	Enabled bool `yaml:"enabled"` // enable send_youtube_video tool
}

// BrowserAutomationViewport defines the browser viewport used for new sessions.
type BrowserAutomationViewport struct {
	Width  int `yaml:"width"`
	Height int `yaml:"height"`
}

// BrowserAutomationConfig holds the settings for the optional browser automation sidecar.
type BrowserAutomationConfig struct {
	Enabled               bool                      `yaml:"enabled"`                 // enable browser automation integration
	Mode                  string                    `yaml:"mode"`                    // "sidecar" (default)
	URL                   string                    `yaml:"url"`                     // sidecar base URL
	ContainerName         string                    `yaml:"container_name"`          // managed Docker container name
	Image                 string                    `yaml:"image"`                   // sidecar Docker image
	AutoStart             bool                      `yaml:"auto_start"`              // auto-start the sidecar container when enabled
	AutoBuild             bool                      `yaml:"auto_build"`              // auto-build the sidecar image when missing locally
	DockerfileDir         string                    `yaml:"dockerfile_dir"`          // build context containing Dockerfile.browser_automation
	SessionTTLMinutes     int                       `yaml:"session_ttl_minutes"`     // session expiry in minutes
	MaxSessions           int                       `yaml:"max_sessions"`            // max concurrent sessions
	AllowFileUploads      bool                      `yaml:"allow_file_uploads"`      // allow upload_file operation
	AllowFileDownloads    bool                      `yaml:"allow_file_downloads"`    // allow browser downloads
	AllowedDownloadDir    string                    `yaml:"allowed_download_dir"`    // host/workspace dir for downloads
	Viewport              BrowserAutomationViewport `yaml:"viewport"`                // default viewport for sessions
	Headless              bool                      `yaml:"headless"`                // run browser headless
	ReadOnly              bool                      `yaml:"readonly"`                // block mutating actions when true
	ScreenshotsDir        string                    `yaml:"screenshots_dir"`         // workspace-relative screenshot directory
	CloakHumanize         bool                      `yaml:"cloak_humanize"`          // enable human-like mouse/keyboard/scroll behavior
	CloakHumanPreset      string                    `yaml:"cloak_human_preset"`      // "default" or "careful"
	CloakProxy            string                    `yaml:"cloak_proxy"`             // proxy URL for CloakBrowser (optional)
	EgressNetwork         string                    `yaml:"egress_network"`          // Docker internal network for managed browser
	OutboundNetwork       string                    `yaml:"outbound_network"`        // non-internal Docker network attached only to the egress proxy
	AllowedPrivateOrigins []string                  `yaml:"allowed_private_origins"` // exact home-lab origins allowed by policy
	CloakFingerprintSeed  string                    `yaml:"cloak_fingerprint_seed"`  // fixed fingerprint seed for consistent identity (optional)
}

const (
	// Go2RTCDefaultImage pins the managed sidecar to the reviewed upstream release.
	Go2RTCDefaultImage = "alexxit/go2rtc:1.11.0@sha256:9d36e11da12b098efae2342c50f11e4531874762f4b275151ddb23fe8f3e2a81"
	// Go2RTCAPIPasswordVaultKey stores the internal API credential used only by AuraGo.
	Go2RTCAPIPasswordVaultKey = "go2rtc_api_password"
	// ProxyBasicAuthUserVaultKey and ProxyBasicAuthPasswordVaultKey hold the
	// security proxy's Basic Auth account (security_proxy.basic_auth).
	ProxyBasicAuthUserVaultKey     = "proxy_basic_auth_user"
	ProxyBasicAuthPasswordVaultKey = "proxy_basic_auth_pass"
)

// Go2RTCDetectionWindow is one weekly arming window of person detection.
type Go2RTCDetectionWindow struct {
	Days []string `yaml:"days" json:"days"` // mon tue wed thu fri sat sun
	From string   `yaml:"from" json:"from"` // HH:MM
	To   string   `yaml:"to" json:"to"`     // HH:MM; To <= From crosses midnight (To == From: 24 hours)
}

// Go2RTCDetectionConfig holds the global person-detection settings (go2rtc.detection).
type Go2RTCDetectionConfig struct {
	Enabled       bool                    `yaml:"enabled" json:"enabled"`
	Model         string                  `yaml:"model" json:"model"`
	Backend       string                  `yaml:"backend" json:"backend"`
	RetentionDays int                     `yaml:"retention_days" json:"retention_days"`
	MaxStorageMB  int                     `yaml:"max_storage_mb" json:"max_storage_mb"`
	Schedule      []Go2RTCDetectionWindow `yaml:"schedule" json:"schedule"`
}

// Go2RTCDetectionZone is a named polygon of normalized [x, y] points.
type Go2RTCDetectionZone struct {
	Name   string       `yaml:"name" json:"name"`
	Points [][2]float64 `yaml:"points" json:"points"`
	// badPoint is 1 + the index of the first YAML point that did not have exactly
	// two values (0: none); UnmarshalYAML sets it, validation reports it.
	badPoint int
}

// Go2RTCDetectionActions selects the alerts of one camera.
type Go2RTCDetectionActions struct {
	Message          bool   `yaml:"message" json:"message"`
	Channel          string `yaml:"channel" json:"channel"`
	Agent            bool   `yaml:"agent" json:"agent"`
	AgentInstruction string `yaml:"agent_instruction" json:"agent_instruction"`
	Desktop          bool   `yaml:"desktop" json:"desktop"`
}

// Go2RTCStreamDetectionConfig is the per-camera person-detection setting
// (go2rtc.streams[].detection). YAML: missing key → default, explicit value kept
// (UnmarshalYAML). A block that sets nothing except Enabled (absent or null in YAML,
// or built in code) means "never configured" and normalizes to the default set.
type Go2RTCStreamDetectionConfig struct {
	Enabled         bool                   `yaml:"enabled" json:"enabled"`
	IntervalSeconds int                    `yaml:"interval_seconds" json:"interval_seconds"`
	MinScore        float64                `yaml:"min_score" json:"min_score"`
	CooldownSeconds int                    `yaml:"cooldown_seconds" json:"cooldown_seconds"`
	Zones           []Go2RTCDetectionZone  `yaml:"zones" json:"zones"`
	Actions         Go2RTCDetectionActions `yaml:"actions" json:"actions"`
}

// Go2RTCStreamConfig describes one stable, user-visible stream. Source is vault-only.
type Go2RTCStreamConfig struct {
	Tuya                     *Go2RTCTuyaBinding          `yaml:"tuya,omitempty" json:"tuya,omitempty"`
	ID                       string                      `yaml:"id" json:"id"`
	Name                     string                      `yaml:"name" json:"name"`
	Enabled                  bool                        `yaml:"enabled" json:"enabled"`
	Source                   string                      `yaml:"-" json:"-"`
	SourceConfigured         bool                        `yaml:"-" json:"source_configured"`
	SubSource                string                      `yaml:"-" json:"-"`
	SubSourceConfigured      bool                        `yaml:"-" json:"sub_source_configured"`
	SnapshotSource           string                      `yaml:"-" json:"-"`
	SnapshotSourceConfigured bool                        `yaml:"-" json:"snapshot_source_configured"`
	PreviewSource            string                      `yaml:"preview_source,omitempty" json:"preview_source"`
	DetectionSource          string                      `yaml:"detection_source,omitempty" json:"detection_source"`
	SnapshotMode             string                      `yaml:"snapshot_mode,omitempty" json:"snapshot_mode"`
	CodecProfile             string                      `yaml:"codec_profile,omitempty" json:"codec_profile"`
	Transport                string                      `yaml:"transport,omitempty" json:"transport"`
	PlaybackMode             string                      `yaml:"playback_mode,omitempty" json:"playback_mode"`
	Preload                  bool                        `yaml:"preload" json:"preload"`
	TalkEnabled              bool                        `yaml:"talk_enabled" json:"talk_enabled"`
	Detection                Go2RTCStreamDetectionConfig `yaml:"detection" json:"detection"`
}

// Go2RTCWebRTCConfig controls the optional direct LAN media listener.
type Go2RTCWebRTCConfig struct {
	Enabled     bool   `yaml:"enabled" json:"enabled"`
	BindAddress string `yaml:"bind_address" json:"bind_address"`
	Port        int    `yaml:"port" json:"port"`
}

// Go2RTCConfig holds settings for AuraGo's managed go2rtc sidecar.
type Go2RTCConfig struct {
	TuyaAccounts  []Go2RTCTuyaAccount   `yaml:"tuya_accounts,omitempty" json:"tuya_accounts"`
	Enabled       bool                  `yaml:"enabled" json:"enabled"`
	AutoStart     bool                  `yaml:"auto_start" json:"auto_start"`
	WebUIEnabled  bool                  `yaml:"web_ui_enabled" json:"web_ui_enabled"`
	AgentAccess   bool                  `yaml:"agent_access" json:"agent_access"`
	StoreMedia    bool                  `yaml:"store_media" json:"store_media"`
	Image         string                `yaml:"image" json:"image"`
	ContainerName string                `yaml:"container_name" json:"container_name"`
	URL           string                `yaml:"url" json:"url"`
	APIHostPort   int                   `yaml:"api_host_port" json:"api_host_port"`
	WebRTC        Go2RTCWebRTCConfig    `yaml:"webrtc" json:"webrtc"`
	Streams       []Go2RTCStreamConfig  `yaml:"streams" json:"streams"`
	Detection     Go2RTCDetectionConfig `yaml:"detection" json:"detection"`
	Hardware      Go2RTCHardwareConfig  `yaml:"hardware" json:"hardware"`
	APIPassword   string                `yaml:"-" json:"-"`
}

type Go2RTCHardwareConfig struct {
	Backend     string `yaml:"backend" json:"backend"`
	RenderNode  string `yaml:"render_node,omitempty" json:"render_node"`
	RenderGroup string `yaml:"render_group,omitempty" json:"render_group"`
	DeviceID    string `yaml:"device_id,omitempty" json:"device_id"`
}

const (
	// LocalLLMProviderID is reserved for AuraGo's managed local test model.
	LocalLLMProviderID = "aurago-qwen-local"
	// LocalLLMModelAlias is the immutable OpenAI-compatible model alias exposed by the sidecar.
	LocalLLMModelAlias = "aurago-qwen"
	// LocalLLMRuntimeAPIKeyVaultKey is the only Vault key used for the ephemeral sidecar credential.
	LocalLLMRuntimeAPIKeyVaultKey = "local_llm_runtime_api_key"
)

// LocalLLMConfig controls AuraGo's managed local test/fallback model.
// Paths, container arguments, images and model URLs are deliberately not user-configurable.
type LocalLLMConfig struct {
	Enabled            bool   `yaml:"enabled" json:"enabled"`
	Backend            string `yaml:"backend" json:"backend"`
	ModelFamily        string `yaml:"model_family" json:"model_family"`
	ModelVariant       string `yaml:"model_variant" json:"model_variant"`
	MTP                string `yaml:"mtp" json:"mtp"`
	ContextSize        int    `yaml:"context_size" json:"context_size"`
	IdleTimeoutMinutes int    `yaml:"idle_timeout_minutes" json:"idle_timeout_minutes"`
	ListenPort         int    `yaml:"listen_port" json:"listen_port"`
	RuntimeAPIKey      string `yaml:"-" json:"-"`
}

// Family preserves Qwen for configurations written before model selection existed.
func (c LocalLLMConfig) Family() string {
	if c.ModelFamily == "" {
		return "qwen"
	}
	return c.ModelFamily
}

func (c LocalLLMConfig) ModelAlias() string {
	if c.Family() == "spark" {
		return "aurago-spark"
	}
	if c.Family() == "ling" {
		return "aurago-ling"
	}
	return LocalLLMModelAlias
}

func (c LocalLLMConfig) ModelName() string {
	if c.Family() == "spark" {
		return "AuraGo-Spark"
	}
	if c.Family() == "ling" {
		return "AuraGo-Ling"
	}
	return "AuraGo-Qwen"
}

func (c LocalLLMConfig) ReasoningMode() string {
	if c.Family() == "spark" {
		return "on"
	}
	return "off"
}

// Endpoint returns the private OpenAI-compatible endpoint used for the current deployment mode.
func (c LocalLLMConfig) Endpoint(runningInDocker bool) string {
	if runningInDocker {
		return "http://aurago-local-llm:8080/v1"
	}
	port := c.ListenPort
	if port <= 0 {
		port = 18081
	}
	return fmt.Sprintf("http://127.0.0.1:%d/v1", port)
}

// LocalWikipediaConfig controls the offline Wikipedia integration: one Kiwix
// ZIM edition that AuraGo downloads on request and reads natively. No field is
// secret.
type LocalWikipediaConfig struct {
	Enabled     bool   `yaml:"enabled" json:"enabled"`
	AgentAccess bool   `yaml:"agent_access" json:"agent_access"`
	Language    string `yaml:"language" json:"language"`
	Variant     string `yaml:"variant" json:"variant"`
	DataDir     string `yaml:"data_dir" json:"data_dir"`
	UpdateCheck bool   `yaml:"update_check" json:"update_check"`
}

// RetroGamesConfig controls the Retro Games desktop app and its agent tool.
type RetroGamesConfig struct {
	Enabled     bool `yaml:"enabled" json:"enabled"`
	AgentAccess bool `yaml:"agent_access" json:"agent_access"`
}

// Go2RTCStreamSourceVaultKey returns the per-stream vault key for a go2rtc source.
func Go2RTCStreamSourceVaultKey(streamID string) string {
	id := strings.TrimSpace(strings.ToLower(streamID))
	if id == "" {
		return ""
	}
	for _, r := range id {
		if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return ""
		}
	}
	return "go2rtc_stream_" + id + "_source"
}

// SpaceAgentConfig holds settings for the optional managed Space Agent sidecar.
type SpaceAgentConfig struct {
	Enabled        bool   `yaml:"enabled" json:"enabled"`                 // enable Space Agent integration
	AutoStart      bool   `yaml:"auto_start" json:"auto_start"`           // create/start managed Docker sidecar on AuraGo startup
	RepoURL        string `yaml:"repo_url" json:"repo_url"`               // Git repository used to build the sidecar
	GitRef         string `yaml:"git_ref" json:"git_ref"`                 // branch, tag, or commit to build
	ContainerName  string `yaml:"container_name" json:"container_name"`   // managed Docker container name
	Image          string `yaml:"image" json:"image"`                     // managed Docker image tag
	Host           string `yaml:"host" json:"host"`                       // host interface for LAN exposure
	Port           int    `yaml:"port" json:"port"`                       // published Space Agent port
	HTTPSEnabled   bool   `yaml:"https_enabled" json:"https_enabled"`     // expose an AuraGo-managed HTTPS wrapper
	HTTPSPort      int    `yaml:"https_port" json:"https_port"`           // AuraGo-managed HTTPS wrapper port
	CustomwarePath string `yaml:"customware_path" json:"customware_path"` // host path for AuraGo bridge customware
	DataPath       string `yaml:"data_path" json:"data_path"`             // host path for persistent Space Agent data
	AdminUser      string `yaml:"admin_user" json:"admin_user"`           // Space Agent admin user
	PublicURL      string `yaml:"public_url" json:"public_url"`           // browser URL shown in the integrations drawer
	AdminPassword  string `yaml:"-" json:"-"`                             // vault-only: space_agent_admin_password
	BridgeToken    string `yaml:"-" json:"-"`                             // vault-only: space_agent_bridge_token
}

// ManifestRoutingConfig holds optional routing hints sent to the Manifest gateway.
type ManifestRoutingConfig struct {
	Enabled         bool              `yaml:"enabled" json:"enabled"`                   // enable AuraGo-to-Manifest routing headers
	SpecificityMode string            `yaml:"specificity_mode" json:"specificity_mode"` // "off" (default), "fixed", or "auto"
	Specificity     string            `yaml:"specificity" json:"specificity"`           // fixed Manifest specificity category
	Headers         map[string]string `yaml:"headers" json:"headers"`                   // additional safe headers for Manifest header tiers
}

// ManifestConfig holds settings for the optional managed Manifest.build gateway.
type ManifestConfig struct {
	Enabled               bool                  `yaml:"enabled" json:"enabled"`                                                    // enable Manifest integration
	AutoStart             bool                  `yaml:"auto_start" json:"auto_start"`                                              // create/start managed Docker sidecars on AuraGo startup
	Mode                  string                `yaml:"mode" json:"mode"`                                                          // "managed" (default) or "external"
	URL                   string                `yaml:"url" json:"url"`                                                            // managed Manifest dashboard/API base URL
	ExternalBaseURL       string                `yaml:"external_base_url" json:"external_base_url"`                                // external OpenAI-compatible Manifest /v1 URL
	ContainerName         string                `yaml:"container_name" json:"container_name"`                                      // managed Manifest container name
	Image                 string                `yaml:"image" json:"image"`                                                        // managed Manifest Docker image
	Host                  string                `yaml:"host" json:"host"`                                                          // host interface for Manifest dashboard/API exposure
	Port                  int                   `yaml:"port" json:"port"`                                                          // Manifest container port
	HostPort              int                   `yaml:"host_port" json:"host_port"`                                                // published host port for dashboard/API access
	NetworkName           string                `yaml:"network_name" json:"network_name"`                                          // Docker network for Manifest and Postgres
	PostgresContainerName string                `yaml:"postgres_container_name" json:"postgres_container_name"`                    // managed Postgres container name
	PostgresImage         string                `yaml:"postgres_image" json:"postgres_image"`                                      // managed Postgres Docker image
	PostgresUser          string                `yaml:"postgres_user" json:"postgres_user"`                                        // Postgres user
	PostgresDatabase      string                `yaml:"postgres_database" json:"postgres_database"`                                // Postgres database name
	PostgresVolume        string                `yaml:"postgres_volume" json:"postgres_volume"`                                    // persistent Postgres named volume
	PostgresPassword      string                `yaml:"-" json:"postgres_password,omitempty" vault:"manifest_postgres_password"`   // vault-only
	BetterAuthSecret      string                `yaml:"-" json:"better_auth_secret,omitempty" vault:"manifest_better_auth_secret"` // vault-only
	APIKey                string                `yaml:"-" json:"api_key,omitempty" vault:"manifest_api_key"`                       // vault-only
	HealthPath            string                `yaml:"health_path" json:"health_path"`                                            // optional explicit health path
	Routing               ManifestRoutingConfig `yaml:"routing" json:"routing"`                                                    // optional Manifest routing headers
}

// OmniRouteConfig holds settings for the optional managed OmniRoute gateway.
type OmniRouteConfig struct {
	Enabled         bool   `yaml:"enabled" json:"enabled"`                                                 // enable OmniRoute integration
	AutoStart       bool   `yaml:"auto_start" json:"auto_start"`                                           // create/start the managed Docker sidecar on AuraGo startup
	Mode            string `yaml:"mode" json:"mode"`                                                       // "managed" (default) or "external"
	URL             string `yaml:"url" json:"url"`                                                         // managed OmniRoute dashboard/API base URL
	ExternalBaseURL string `yaml:"external_base_url" json:"external_base_url"`                             // external OpenAI-compatible OmniRoute /v1 URL
	ContainerName   string `yaml:"container_name" json:"container_name"`                                   // managed OmniRoute container name
	Image           string `yaml:"image" json:"image"`                                                     // managed OmniRoute Docker image
	Host            string `yaml:"host" json:"host"`                                                       // host interface for OmniRoute dashboard/API exposure
	Port            int    `yaml:"port" json:"port"`                                                       // OmniRoute container port
	HostPort        int    `yaml:"host_port" json:"host_port"`                                             // published host port for dashboard/API access
	NetworkName     string `yaml:"network_name" json:"network_name"`                                       // Docker network for the managed sidecar
	DataVolume      string `yaml:"data_volume" json:"data_volume"`                                         // persistent OmniRoute named volume
	HealthPath      string `yaml:"health_path" json:"health_path"`                                         // health endpoint path
	MemoryMB        int    `yaml:"memory_mb" json:"memory_mb"`                                             // managed container memory limit in MiB
	APIKey          string `yaml:"-" json:"api_key,omitempty" vault:"omniroute_api_key"`                   // vault-only API key used by AuraGo requests
	InitialPassword string `yaml:"-" json:"initial_password,omitempty" vault:"omniroute_initial_password"` // vault-only initial admin password required before first managed start
	JWTSecret       string `yaml:"-" json:"jwt_secret,omitempty" vault:"omniroute_jwt_secret"`             // vault-only session signing secret
	APIKeySecret    string `yaml:"-" json:"api_key_secret,omitempty" vault:"omniroute_api_key_secret"`     // vault-only API key encryption/signing secret
	WSBridgeSecret  string `yaml:"-" json:"ws_bridge_secret,omitempty" vault:"omniroute_ws_bridge_secret"` // vault-only websocket bridge secret
}

// DograhConfig holds settings for the optional managed Dograh workflow automation stack.
type DograhConfig struct {
	Enabled                 bool     `yaml:"enabled" json:"enabled"`                                                    // enable Dograh integration
	AutoStart               bool     `yaml:"auto_start" json:"auto_start"`                                              // create/start managed Docker stack on AuraGo startup
	Mode                    string   `yaml:"mode" json:"mode"`                                                          // "managed" (default) or "external"
	ReadOnly                bool     `yaml:"readonly" json:"readonly"`                                                  // block Dograh mutations from AuraGo helpers
	AllowTestCalls          bool     `yaml:"allow_test_calls" json:"allow_test_calls"`                                  // allow Dograh test-call helpers
	APIURL                  string   `yaml:"api_url" json:"api_url"`                                                    // Dograh API base URL used by AuraGo
	UIURL                   string   `yaml:"ui_url" json:"ui_url"`                                                      // Dograh UI URL shown to users
	Host                    string   `yaml:"host" json:"host"`                                                          // host interface for managed API/UI exposure
	APIPort                 int      `yaml:"api_port" json:"api_port"`                                                  // Dograh API container port
	APIHostPort             int      `yaml:"api_host_port" json:"api_host_port"`                                        // published host port for Dograh API
	UIPort                  int      `yaml:"ui_port" json:"ui_port"`                                                    // Dograh UI container port
	UIHostPort              int      `yaml:"ui_host_port" json:"ui_host_port"`                                          // published host port for Dograh UI
	APIContainerName        string   `yaml:"api_container_name" json:"api_container_name"`                              // managed Dograh API container name
	UIContainerName         string   `yaml:"ui_container_name" json:"ui_container_name"`                                // managed Dograh UI container name
	PostgresContainerName   string   `yaml:"postgres_container_name" json:"postgres_container_name"`                    // managed Postgres container name
	RedisContainerName      string   `yaml:"redis_container_name" json:"redis_container_name"`                          // managed Redis container name
	MinioContainerName      string   `yaml:"minio_container_name" json:"minio_container_name"`                          // managed MinIO container name
	CoturnContainerName     string   `yaml:"coturn_container_name" json:"coturn_container_name"`                        // optional managed coturn container name
	NetworkName             string   `yaml:"network_name" json:"network_name"`                                          // Docker network shared by Dograh services
	APIImage                string   `yaml:"api_image" json:"api_image"`                                                // Dograh API Docker image
	UIImage                 string   `yaml:"ui_image" json:"ui_image"`                                                  // Dograh UI Docker image
	PostgresImage           string   `yaml:"postgres_image" json:"postgres_image"`                                      // Postgres/pgvector Docker image
	RedisImage              string   `yaml:"redis_image" json:"redis_image"`                                            // Redis Docker image
	MinioImage              string   `yaml:"minio_image" json:"minio_image"`                                            // MinIO Docker image
	CoturnImage             string   `yaml:"coturn_image" json:"coturn_image"`                                          // coturn Docker image
	PostgresUser            string   `yaml:"postgres_user" json:"postgres_user"`                                        // Postgres user
	PostgresDatabase        string   `yaml:"postgres_database" json:"postgres_database"`                                // Postgres database name
	PostgresVolume          string   `yaml:"postgres_volume" json:"postgres_volume"`                                    // persistent Postgres named volume
	RedisVolume             string   `yaml:"redis_volume" json:"redis_volume"`                                          // persistent Redis named volume
	MinioVolume             string   `yaml:"minio_volume" json:"minio_volume"`                                          // persistent MinIO named volume
	MinioRootUser           string   `yaml:"minio_root_user" json:"minio_root_user"`                                    // MinIO root user
	MinioBucket             string   `yaml:"minio_bucket" json:"minio_bucket"`                                          // MinIO bucket used by Dograh
	TelemetryEnabled        bool     `yaml:"telemetry_enabled" json:"telemetry_enabled"`                                // enable upstream Dograh telemetry
	TurnEnabled             bool     `yaml:"turn_enabled" json:"turn_enabled"`                                          // start optional coturn container
	HealthPath              string   `yaml:"health_path" json:"health_path"`                                            // Dograh API health path
	MCPClientEnabled        bool     `yaml:"mcp_client_enabled" json:"mcp_client_enabled"`                              // connect AuraGo to Dograh MCP server
	MCPServerToolEnabled    bool     `yaml:"mcp_server_tool_enabled" json:"mcp_server_tool_enabled"`                    // allow registering AuraGo /mcp as a Dograh MCP tool
	AuraGoMCPToolName       string   `yaml:"aurago_mcp_tool_name" json:"aurago_mcp_tool_name"`                          // Dograh tool name for AuraGo MCP
	AuraGoMCPCredentialUUID string   `yaml:"aurago_mcp_credential_uuid" json:"aurago_mcp_credential_uuid"`              // Dograh credential UUID created in Dograh UI
	AuraGoMCPAllowedTools   []string `yaml:"aurago_mcp_allowed_tools" json:"aurago_mcp_allowed_tools"`                  // optional Dograh-side tools_filter
	CallbackWebhookEnabled  bool     `yaml:"callback_webhook_enabled" json:"callback_webhook_enabled"`                  // provision AuraGo webhook preset for Dograh callbacks
	CallbackWebhookSlug     string   `yaml:"callback_webhook_slug" json:"callback_webhook_slug"`                        // AuraGo webhook slug for Dograh callbacks
	APIKey                  string   `yaml:"-" json:"api_key,omitempty" vault:"dograh_api_key"`                         // vault-only
	OSSJWTSecret            string   `yaml:"-" json:"oss_jwt_secret,omitempty" vault:"dograh_oss_jwt_secret"`           // vault-only
	PostgresPassword        string   `yaml:"-" json:"postgres_password,omitempty" vault:"dograh_postgres_password"`     // vault-only
	RedisPassword           string   `yaml:"-" json:"redis_password,omitempty" vault:"dograh_redis_password"`           // vault-only
	MinioRootPassword       string   `yaml:"-" json:"minio_root_password,omitempty" vault:"dograh_minio_root_password"` // vault-only
	AuraGoMCPToken          string   `yaml:"-" json:"aurago_mcp_token,omitempty" vault:"dograh_aurago_mcp_token"`       // vault-only metadata copy
}

// MailerOAuthAllowed preserves existing network grants and permits a narrower Desktop-only opt-in.
func (c *Config) MailerOAuthAllowed() bool {
	return c != nil && (c.Agent.AllowNetworkRequests || c.VirtualDesktop.Enabled && c.VirtualDesktop.AllowMailerOAuth)
}

// VirtualDesktopConfig holds settings for AuraGo's browser-native virtual desktop.
type VirtualDesktopConfig struct {
	AllowMailerOAuth         bool             `yaml:"allow_mailer_oauth" json:"allow_mailer_oauth"`
	Enabled                  bool             `yaml:"enabled" json:"enabled"`                                         // enable the virtual desktop web UI and APIs
	ReadOnly                 bool             `yaml:"readonly" json:"readonly"`                                       // block writes while keeping the desktop browsable
	AllowAgentControl        bool             `yaml:"allow_agent_control" json:"allow_agent_control"`                 // expose the virtual_desktop tool to the agent
	AllowGeneratedApps       bool             `yaml:"allow_generated_apps" json:"allow_generated_apps"`               // allow generated JS apps and widgets
	AllowPythonJobs          bool             `yaml:"allow_python_jobs" json:"allow_python_jobs"`                     // allow desktop apps to request backend Python jobs via the agent
	SerialBrowserEnabled     bool             `yaml:"serial_browser_enabled" json:"serial_browser_enabled"`           // allow browser-local serial access
	USBBrowserEnabled        bool             `yaml:"usb_browser_enabled" json:"usb_browser_enabled"`                 // allow TurboFlash access to browser-local USB programmers
	SerialHostEnabled        bool             `yaml:"serial_host_enabled" json:"serial_host_enabled"`                 // allow administrator serial terminals on the AuraGo host
	RetroNetEnabled          bool             `yaml:"retronet_enabled" json:"retronet_enabled"`                       // Terminal Retro-Net: dial public Telnet/SSH text services through this server
	BookshelfEnabled         bool             `yaml:"bookshelf_enabled" json:"bookshelf_enabled"`                     // enable the local-first Bookshelf catalog and reader
	DiskManagementEnabled    bool             `yaml:"disk_management_enabled" json:"disk_management_enabled"`         // allow the paired native host disk service
	BookshelfConverterPath   string           `yaml:"bookshelf_converter_path" json:"bookshelf_converter_path"`       // optional explicitly configured safe ebook-convert executable
	WorkspaceDir             string           `yaml:"workspace_dir" json:"workspace_dir"`                             // persistent desktop workspace root
	MaxFileSizeMB            int              `yaml:"max_file_size_mb" json:"max_file_size_mb"`                       // max text file read/write size
	MaxWSClients             int              `yaml:"max_ws_clients" json:"max_ws_clients"`                           // max concurrent desktop websocket clients
	RemoteMaxSessionMinutes  int              `yaml:"remote_max_session_minutes" json:"remote_max_session_minutes"`   // max SSH/VNC remote session duration
	RemoteIdleTimeoutMinutes int              `yaml:"remote_idle_timeout_minutes" json:"remote_idle_timeout_minutes"` // idle timeout for SSH/VNC remote sessions
	CodeStudio               CodeStudioConfig `yaml:"code_studio" json:"code_studio"`                                 // built-in Code Studio development container
	OpenSCAD                 OpenSCADConfig   `yaml:"openscad" json:"openscad"`                                       // built-in OpenSCAD compiler container
	Layerling                LayerlingConfig  `yaml:"layerling" json:"layerling"`
	Infra                    InfraConfig      `yaml:"infra" json:"infra"`
	Radar                    RadarConfig      `yaml:"radar" json:"radar"`
}

// InfraConfig controls the shared homelab atlas and explicit source actions.
type InfraConfig struct {
	Enabled         bool `yaml:"enabled" json:"enabled"`
	ReadOnly        bool `yaml:"read_only" json:"read_only"`
	AllowSourceEdit bool `yaml:"allow_source_edit" json:"allow_source_edit"`
	AllowControl    bool `yaml:"allow_control" json:"allow_control"`
}

// RadarConfig controls the Desktop network scanner app and its read-only agent tool.
type RadarConfig struct {
	Enabled     bool `yaml:"enabled" json:"enabled"`
	AgentAccess bool `yaml:"agent_access" json:"agent_access"`
}

// LayerlingConfig controls the local browser CAD editor and its agent bridge.
type LayerlingConfig struct {
	Enabled     bool   `yaml:"enabled" json:"enabled"`
	AgentAccess string `yaml:"agent_access" json:"agent_access"` // off, read or write; unknown values deny access
}

// GameMakerConfig controls the isolated Virtual Desktop Game Maker Studio.
type GameMakerConfig struct {
	Enabled              bool   `yaml:"enabled" json:"enabled"`
	ReadOnly             bool   `yaml:"readonly" json:"readonly"`
	AllowCreate          bool   `yaml:"allow_create" json:"allow_create"`
	AllowEdit            bool   `yaml:"allow_edit" json:"allow_edit"`
	AllowDelete          bool   `yaml:"allow_delete" json:"allow_delete"`
	AllowMediaGeneration bool   `yaml:"allow_media_generation" json:"allow_media_generation"`
	WorkspacePath        string `yaml:"workspace_path" json:"workspace_path"`
	MaxProjects          int    `yaml:"max_projects" json:"max_projects"`
	MaxFilesPerProject   int    `yaml:"max_files_per_project" json:"max_files_per_project"`
	MaxFileSizeKB        int    `yaml:"max_file_size_kb" json:"max_file_size_kb"`
	MaxAssetSizeMB       int    `yaml:"max_asset_size_mb" json:"max_asset_size_mb"`
	MaxProjectSizeMB     int    `yaml:"max_project_size_mb" json:"max_project_size_mb"`
	JobTimeoutSeconds    int    `yaml:"job_timeout_seconds" json:"job_timeout_seconds"`
	// Legacy persisted settings; the continuous agent uses the normal LLM sampling configuration.
	PlanningTemperature *float64 `yaml:"planning_temperature" json:"planning_temperature"`
	BuildingTemperature *float64 `yaml:"building_temperature" json:"building_temperature"`
}

// CYDCreatorConfig controls the CYD Creator desktop app (spec §15). Defaults
// are set in config.go and NormalizeCYDCreatorConfig; the builder settings
// (image, memory, CPUs, idle stop) are read at startup, the rest live.
type CYDCreatorConfig struct {
	SimulatorDisabled       bool                `yaml:"simulator_disabled" json:"simulator_disabled"`
	Enabled                 bool                `yaml:"enabled" json:"enabled"`
	BuilderImage            string              `yaml:"builder_image" json:"builder_image"`
	BuildTimeoutSeconds     int                 `yaml:"build_timeout_seconds" json:"build_timeout_seconds"`
	ColdBuildTimeoutSeconds int                 `yaml:"cold_build_timeout_seconds" json:"cold_build_timeout_seconds"`
	MemoryMB                int                 `yaml:"memory_mb" json:"memory_mb"`
	CPUCores                float64             `yaml:"cpu_cores" json:"cpu_cores"`
	IdleStopMinutes         int                 `yaml:"idle_stop_minutes" json:"idle_stop_minutes"`
	MaxRepairAttempts       int                 `yaml:"max_repair_attempts" json:"max_repair_attempts"`
	JobTimeoutMinutes       int                 `yaml:"job_timeout_minutes" json:"job_timeout_minutes"`
	Model                   string              `yaml:"model" json:"model"` // provider ID (provider system); "" = main provider
	KeepBuildsPerProject    int                 `yaml:"keep_builds_per_project" json:"keep_builds_per_project"`
	OTA                     CYDCreatorOTAConfig `yaml:"ota" json:"ota"`
}

// CYDCreatorOTAConfig controls OTA updates of flashed CYD Creator devices.
type CYDCreatorOTAConfig struct {
	Enabled          bool   `yaml:"enabled" json:"enabled"`
	HeartbeatSeconds int    `yaml:"heartbeat_seconds" json:"heartbeat_seconds"`
	PublicURL        string `yaml:"public_url" json:"public_url"` // URL devices use to reach AuraGo; empty = derived from server config
}

// VirtualComputersConfig holds settings for external microVM-backed computers.
type VirtualComputersConfig struct {
	Enabled             bool                         `yaml:"enabled" json:"enabled"`                           // enable Virtual Computers APIs and UI
	Provider            string                       `yaml:"provider" json:"provider"`                         // currently "boring_computers"
	AutoSetup           bool                         `yaml:"auto_setup" json:"auto_setup"`                     // allow AuraGo to install/update the control plane locally or over SSH
	ReadOnly            bool                         `yaml:"readonly" json:"readonly"`                         // block mutating machine operations
	ControlPlane        VirtualComputersControlPlane `yaml:"control_plane" json:"control_plane"`               // boringd connection/install target
	Storage             VirtualComputersStorage      `yaml:"storage" json:"storage"`                           // managed boringd S3-compatible storage
	DefaultTemplate     string                       `yaml:"default_template" json:"default_template"`         // launch template used when omitted
	DefaultTTLSeconds   int                          `yaml:"default_ttl_seconds" json:"default_ttl_seconds"`   // default machine TTL
	MaxTTLSeconds       int                          `yaml:"max_ttl_seconds" json:"max_ttl_seconds"`           // max machine TTL; boringd caps at 900
	MaxRunningMachines  int                          `yaml:"max_running_machines" json:"max_running_machines"` // local policy hint
	MaxForks            int                          `yaml:"max_forks" json:"max_forks"`                       // local policy hint
	AllowInternet       bool                         `yaml:"allow_internet" json:"allow_internet"`             // allow internet-enabled launches
	AllowPersistent     bool                         `yaml:"allow_persistent" json:"allow_persistent"`         // allow persistent machines
	AllowPublish        bool                         `yaml:"allow_publish" json:"allow_publish"`               // allow publishing templates/previews
	AllowVolumes        bool                         `yaml:"allow_volumes" json:"allow_volumes"`               // allow volume creation/attachment
	AllowAgentTasks     bool                         `yaml:"allow_agent_tasks" json:"allow_agent_tasks"`       // allow boringd agent task channels
	AgentProvider       string                       `yaml:"agent_provider" json:"agent_provider"`             // Anthropic provider whose Vault API key is supplied to boringd
	AgentControl        VirtualComputersAgentControl `yaml:"agent_control" json:"agent_control"`               // stateful shell and browser control inside boring-computers microVMs
	BoringToken         string                       `yaml:"-" json:"-" vault:"virtual_computers_boring_token"`
	BoringAnthropicKey  string                       `yaml:"-" json:"-" vault:"virtual_computers_anthropic_key"`
	BoringOpenRouterKey string                       `yaml:"-" json:"-" vault:"virtual_computers_openrouter_key"`
	S3AccessKeyID       string                       `yaml:"-" json:"-" vault:"virtual_computers_s3_access_key_id"`
	S3SecretKey         string                       `yaml:"-" json:"-" vault:"virtual_computers_s3_secret_key"`
	// Managed Garage secrets (separate from external S3 so mode switches never reuse keys).
	GarageAccessKeyID string `yaml:"-" json:"-" vault:"virtual_computers_garage_access_key_id"`
	GarageSecretKey   string `yaml:"-" json:"-" vault:"virtual_computers_garage_secret_key"`
	GarageRPCSecret   string `yaml:"-" json:"-" vault:"virtual_computers_garage_rpc_secret"`
}

// VirtualComputersAgentControl gates AuraGo-owned stateful workspaces. It is
// intentionally separate from AllowAgentTasks: the latter starts the legacy
// boringd LLM agent, while agent control keeps all reasoning in AuraGo.
type VirtualComputersAgentControl struct {
	NativeAppsEnabled           bool                             `yaml:"native_apps_enabled" json:"native_apps_enabled"`
	Enabled                     bool                             `yaml:"enabled" json:"enabled"`
	DefaultTemplate             string                           `yaml:"default_template" json:"default_template"`
	MaxActiveWorkspaces         int                              `yaml:"max_active_workspaces" json:"max_active_workspaces"`
	IdleTTLSeconds              int                              `yaml:"idle_ttl_seconds" json:"idle_ttl_seconds"`
	MaxWorkspaceSeconds         int                              `yaml:"max_workspace_seconds" json:"max_workspace_seconds"`
	MaxJobSeconds               int                              `yaml:"max_job_seconds" json:"max_job_seconds"`
	MaxJobOutputMB              int                              `yaml:"max_job_output_mb" json:"max_job_output_mb"`
	JobsPerWorkspace            int                              `yaml:"jobs_per_workspace" json:"jobs_per_workspace"`
	BrowserSessionsPerWorkspace int                              `yaml:"browser_sessions_per_workspace" json:"browser_sessions_per_workspace"`
	Network                     VirtualComputersAgentNetwork     `yaml:"network" json:"network"`
	Credentials                 VirtualComputersAgentCredentials `yaml:"credentials" json:"credentials"`
}

type VirtualComputersAgentNetwork struct {
	DefaultProfile      string   `yaml:"default_profile" json:"default_profile"`
	AllowedPrivateCIDRs []string `yaml:"allowed_private_cidrs" json:"allowed_private_cidrs"`
}

type VirtualComputersAgentCredentials struct {
	Enabled         bool `yaml:"enabled" json:"enabled"`
	GrantTTLSeconds int  `yaml:"grant_ttl_seconds" json:"grant_ttl_seconds"`
}

// Virtual Computers storage modes.
const (
	VirtualComputersStorageModeManagedGarage = "managed_garage"
	VirtualComputersStorageModeExternalS3    = "external_s3"
	ManagedGarageEndpoint                    = "127.0.0.1:3900"
	ManagedGarageBucket                      = "boring-volumes"
	ManagedGarageRegion                      = "garage"
	ManagedGarageContainerName               = "aurago-boring-garage"
	ManagedGarageImage                       = "dxflrs/garage:v2.3.0@sha256:866bd13ed2038ba7e7190e840482bc27234c4afaf77be8cfa439ae088c1e4690"
	ManagedGarageS3Port                      = 3900
	ManagedGarageUID                         = 65532
	ManagedGarageGID                         = 65532
)

type VirtualComputersStorage struct {
	Mode     string `yaml:"mode" json:"mode"`         // managed_garage | external_s3
	Endpoint string `yaml:"endpoint" json:"endpoint"` // external S3 host:port; ignored for managed_garage
	Bucket   string `yaml:"bucket" json:"bucket"`     // external bucket; managed always uses ManagedGarageBucket
	Region   string `yaml:"region" json:"region"`
	UseSSL   bool   `yaml:"use_ssl" json:"use_ssl"`
	// VolumeQuotaMB is the per-volume snapshot limit (64-65536). VolumeMaxTTLDays
	// is the longest non-permanent retention (1-365). Both reach boringd at
	// Install / Repair and do not change the storage identity.
	VolumeQuotaMB    int `yaml:"volume_quota_mb" json:"volume_quota_mb"`
	VolumeMaxTTLDays int `yaml:"volume_max_ttl_days" json:"volume_max_ttl_days"`
}

type VirtualComputersControlPlane struct {
	Mode         string `yaml:"mode" json:"mode"`                   // "ssh_host" or "local_host"
	Host         string `yaml:"host" json:"host"`                   // remote Ubuntu/KVM host; ignored for local_host
	SSHPort      int    `yaml:"ssh_port" json:"ssh_port"`           // SSH port
	CredentialID string `yaml:"credential_id" json:"credential_id"` // AuraGo credential ID for SSH setup; ignored for local_host
	InstallDir   string `yaml:"install_dir" json:"install_dir"`     // selected host install directory
	BoringdURL   string `yaml:"boringd_url" json:"boringd_url"`     // AuraGo-side boringd URL, usually localhost
	SSHSecret    string `yaml:"-" json:"-" vault:"virtual_computers_ssh_secret"`
}

// CodeStudioConfig holds settings for the lazy Code Studio dev container.
type CodeStudioConfig struct {
	Enabled         bool   `yaml:"enabled" json:"enabled"`
	Image           string `yaml:"image" json:"image"`
	AutoStart       bool   `yaml:"auto_start" json:"auto_start"` // reserved; false keeps lazy start behavior
	AutoStopMinutes int    `yaml:"auto_stop_minutes" json:"auto_stop_minutes"`
	MaxMemoryMB     int    `yaml:"max_memory_mb" json:"max_memory_mb"`
	MaxCPUCores     int    `yaml:"max_cpu_cores" json:"max_cpu_cores"`
	AllowNetwork    bool   `yaml:"allow_network" json:"allow_network"`
}

// OpenSCADConfig holds settings for the lazy OpenSCAD compiler container.
type OpenSCADConfig struct {
	Enabled                 bool     `yaml:"enabled" json:"enabled"`
	Image                   string   `yaml:"image" json:"image"`
	AutoStart               bool     `yaml:"auto_start" json:"auto_start"`
	AutoStopMinutes         int      `yaml:"auto_stop_minutes" json:"auto_stop_minutes"`
	MaxMemoryMB             int      `yaml:"max_memory_mb" json:"max_memory_mb"`
	MaxCPUCores             int      `yaml:"max_cpu_cores" json:"max_cpu_cores"`
	MaxConcurrentJobs       int      `yaml:"max_concurrent_jobs" json:"max_concurrent_jobs"`
	GeometryBackend         string   `yaml:"geometry_backend" json:"geometry_backend"`
	DefaultExports          []string `yaml:"default_exports" json:"default_exports"`
	MaxSourceKB             int      `yaml:"max_source_kb" json:"max_source_kb"`
	MaxOutputMB             int      `yaml:"max_output_mb" json:"max_output_mb"`
	RenderTimeoutSeconds    int      `yaml:"render_timeout_seconds" json:"render_timeout_seconds"`
	MaxRenderTimeoutSeconds int      `yaml:"max_render_timeout_seconds" json:"max_render_timeout_seconds"`
	JobRetentionDays        int      `yaml:"job_retention_days" json:"job_retention_days"`
}

type PackageManagerConfig struct {
	Enabled      bool   `yaml:"enabled"`
	ReadOnly     bool   `yaml:"readonly"`
	AutoDetect   bool   `yaml:"auto_detect"`
	Override     string `yaml:"override"`
	AllowInstall bool   `yaml:"allow_install"`
	AllowRemove  bool   `yaml:"allow_remove"`
	AllowUpgrade bool   `yaml:"allow_upgrade"`
}

// MQTTTLS holds TLS configuration for MQTT connections.
type MQTTTLS struct {
	Enabled            bool   `yaml:"enabled"`              // enable TLS encryption
	CAFile             string `yaml:"ca_file"`              // path to CA certificate file
	CertFile           string `yaml:"cert_file"`            // path to client certificate file
	KeyFile            string `yaml:"key_file"`             // path to client key file
	InsecureSkipVerify bool   `yaml:"insecure_skip_verify"` // skip TLS certificate verification (for testing only)
}

// MQTTBuffer holds message buffer configuration for MQTT.
type MQTTBuffer struct {
	MaxMessages     int `yaml:"max_messages"`      // max messages to buffer (default: 500, 0 = use default)
	MaxAgeHours     int `yaml:"max_age_hours"`     // max age of messages in hours before cleanup (0 = disabled)
	MaxPayloadBytes int `yaml:"max_payload_bytes"` // max payload bytes per message (default: 262144, 0 = use default)
	MaxBytes        int `yaml:"max_bytes"`         // retained topic and payload bytes (default: 16 MiB)
}

// MQTTAvailability holds Last Will and Testament / availability settings.
type MQTTAvailability struct {
	Enabled        bool   `yaml:"enabled"`
	Topic          string `yaml:"topic"`
	OnlinePayload  string `yaml:"online_payload"`
	OfflinePayload string `yaml:"offline_payload"`
	QoS            int    `yaml:"qos"`
	Retain         bool   `yaml:"retain"`
}

// HeartbeatTimeWindow defines a single time window with start/end time and interval.
type HeartbeatTimeWindow struct {
	Start    string `yaml:"start"`    // Format "HH:MM", e.g. "08:00"
	End      string `yaml:"end"`      // Format "HH:MM", e.g. "22:00"
	Interval string `yaml:"interval"` // "15m", "30m", "1h", "2h", "4h", "6h", "12h"
}

// HeartbeatConfig holds settings for the background wake-up scheduler.
type HeartbeatConfig struct {
	Enabled           bool                `yaml:"enabled"`
	CheckTasks        bool                `yaml:"check_tasks"`
	CheckAppointments bool                `yaml:"check_appointments"`
	CheckEmails       bool                `yaml:"check_emails"`
	AdditionalPrompt  string              `yaml:"additional_prompt,omitempty"`
	DayTimeWindow     HeartbeatTimeWindow `yaml:"day_time_window"`
	NightTimeWindow   HeartbeatTimeWindow `yaml:"night_time_window"`
}

// ElegooCentauriCarbonPrinterConfig describes one local Elegoo Centauri Carbon printer.
type ElegooCentauriCarbonPrinterConfig struct {
	ID             string `yaml:"id" json:"id"`
	Name           string `yaml:"name" json:"name"`
	URL            string `yaml:"url" json:"url"`                             // e.g. ws://192.168.6.50/websocket
	MainboardID    string `yaml:"mainboard_id,omitempty" json:"mainboard_id"` // optional SDCP mainboard id
	TimeoutSeconds int    `yaml:"timeout_seconds" json:"timeout_seconds"`     // default: 10
}

// ElegooCentauriCarbonConfig groups all Centauri Carbon printers.
type ElegooCentauriCarbonConfig struct {
	Enabled  bool                                `yaml:"enabled" json:"enabled"`
	Printers []ElegooCentauriCarbonPrinterConfig `yaml:"printers" json:"printers"`
}

// KlipperPrinterConfig describes one Klipper printer exposed through Moonraker.
type KlipperPrinterConfig struct {
	ID             string `yaml:"id" json:"id"`
	Name           string `yaml:"name" json:"name"`
	URL            string `yaml:"url" json:"url"`                           // e.g. http://192.168.6.60:7125
	APIKey         string `yaml:"-" json:"-"`                               // optional Moonraker API key, vault-only
	TimeoutSeconds int    `yaml:"timeout_seconds" json:"timeout_seconds"`   // default: 10
	WebcamName     string `yaml:"webcam_name,omitempty" json:"webcam_name"` // optional Moonraker webcam name
}

// ThreeDPrinterKlipperAPIKeyVaultKey returns the per-printer vault key for a Klipper API key.
func ThreeDPrinterKlipperAPIKeyVaultKey(printerID string) string {
	id := strings.TrimSpace(strings.ToLower(printerID))
	if id == "" {
		return ""
	}
	var b strings.Builder
	lastUnderscore := false
	for _, r := range id {
		if r == '-' || r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r) {
			if r > unicode.MaxASCII {
				r = '_'
			}
			if r == '_' {
				if lastUnderscore {
					continue
				}
				lastUnderscore = true
			} else {
				lastUnderscore = false
			}
			b.WriteRune(r)
			continue
		}
		if !lastUnderscore {
			b.WriteByte('_')
			lastUnderscore = true
		}
	}
	sanitized := strings.Trim(b.String(), "_-")
	if sanitized == "" {
		return ""
	}
	return "three_d_printer_klipper_" + sanitized + "_api_key"
}

// KlipperConfig groups all Klipper/Moonraker printers.
type KlipperConfig struct {
	Enabled  bool                   `yaml:"enabled" json:"enabled"`
	Printers []KlipperPrinterConfig `yaml:"printers" json:"printers"`
}

// ThreeDPrintersConfig is the top-level 3D printer integration area.
type ThreeDPrintersConfig struct {
	Enabled              bool                       `yaml:"enabled" json:"enabled"`
	ReadOnly             bool                       `yaml:"readonly" json:"readonly"`
	DefaultPrinter       string                     `yaml:"default_printer" json:"default_printer"`
	ElegooCentauriCarbon ElegooCentauriCarbonConfig `yaml:"elegoo_centauri_carbon" json:"elegoo_centauri_carbon"`
	Klipper              KlipperConfig              `yaml:"klipper" json:"klipper"`
}

// ComposioToolkitConfig stores user approval and policy overrides for one Composio toolkit.
type ComposioToolkitConfig struct {
	Slug                        string   `yaml:"slug" json:"slug"`
	Enabled                     bool     `yaml:"enabled" json:"enabled"`
	PreferredConnectedAccountID string   `yaml:"preferred_connected_account_id" json:"preferred_connected_account_id"`
	ReadOnly                    *bool    `yaml:"read_only,omitempty" json:"read_only,omitempty"`
	AllowDestructive            *bool    `yaml:"allow_destructive,omitempty" json:"allow_destructive,omitempty"`
	AllowNaturalLanguageInput   *bool    `yaml:"allow_natural_language_input,omitempty" json:"allow_natural_language_input,omitempty"`
	AllowedToolSlugs            []string `yaml:"allowed_tool_slugs,omitempty" json:"allowed_tool_slugs,omitempty"`
	BlockedToolSlugs            []string `yaml:"blocked_tool_slugs,omitempty" json:"blocked_tool_slugs,omitempty"`
}

// ComposioConfig controls the external Composio tool-source integration.
type ComposioConfig struct {
	Enabled                   bool                    `yaml:"enabled" json:"enabled"`
	BaseURL                   string                  `yaml:"base_url" json:"base_url"`
	UserID                    string                  `yaml:"user_id" json:"user_id"`
	ReadOnly                  bool                    `yaml:"read_only" json:"read_only"`
	AllowDestructive          bool                    `yaml:"allow_destructive" json:"allow_destructive"`
	AllowNaturalLanguageInput bool                    `yaml:"allow_natural_language_input" json:"allow_natural_language_input"`
	RequestTimeoutSeconds     int                     `yaml:"request_timeout_seconds" json:"request_timeout_seconds"`
	CacheTTLSeconds           int                     `yaml:"cache_ttl_seconds" json:"cache_ttl_seconds"`
	MaxResultBytes            int                     `yaml:"max_result_bytes" json:"max_result_bytes"`
	Toolkits                  []ComposioToolkitConfig `yaml:"toolkits" json:"toolkits"`
	APIKey                    string                  `yaml:"-" json:"-" vault:"composio_api_key"`
}

// ManusConfig controls the direct Manus v2 task delegation integration.
type ManusConfig struct {
	Enabled               bool     `yaml:"enabled" json:"enabled"`
	ReadOnly              bool     `yaml:"read_only" json:"read_only"`
	AllowCreateTasks      bool     `yaml:"allow_create_tasks" json:"allow_create_tasks"`
	AllowSendMessages     bool     `yaml:"allow_send_messages" json:"allow_send_messages"`
	AllowStopTasks        bool     `yaml:"allow_stop_tasks" json:"allow_stop_tasks"`
	AllowFileUploads      bool     `yaml:"allow_file_uploads" json:"allow_file_uploads"`
	AllowFileDownloads    bool     `yaml:"allow_file_downloads" json:"allow_file_downloads"`
	AllowedProjectIDs     []string `yaml:"allowed_project_ids" json:"allowed_project_ids"`
	AllowedConnectorIDs   []string `yaml:"allowed_connector_ids" json:"allowed_connector_ids"`
	AllowedSkillIDs       []string `yaml:"allowed_skill_ids" json:"allowed_skill_ids"`
	DefaultAgentProfile   string   `yaml:"default_agent_profile" json:"default_agent_profile"`
	DefaultLocale         string   `yaml:"default_locale" json:"default_locale"`
	RequestTimeoutSeconds int      `yaml:"request_timeout_seconds" json:"request_timeout_seconds"`
	PollIntervalSeconds   int      `yaml:"poll_interval_seconds" json:"poll_interval_seconds"`
	MaxWaitSeconds        int      `yaml:"max_wait_seconds" json:"max_wait_seconds"`
	MaxResultBytes        int      `yaml:"max_result_bytes" json:"max_result_bytes"`
	MaxFileSizeMB         int      `yaml:"max_file_size_mb" json:"max_file_size_mb"`
	APIKey                string   `yaml:"-" json:"-" vault:"manus_api_key"`
}

// HuggingFaceConfig controls Hugging Face Hub, Dataset Viewer, Papers, and Jobs access.
type HuggingFaceConfig struct {
	Enabled                  bool     `yaml:"enabled" json:"enabled"`
	ReadOnly                 bool     `yaml:"read_only" json:"read_only"`
	AllowWrites              bool     `yaml:"allow_writes" json:"allow_writes"`
	AllowDelete              bool     `yaml:"allow_delete" json:"allow_delete"`
	AllowPublish             bool     `yaml:"allow_publish" json:"allow_publish"`
	AllowJobs                bool     `yaml:"allow_jobs" json:"allow_jobs"`
	AllowScheduledJobs       bool     `yaml:"allow_scheduled_jobs" json:"allow_scheduled_jobs"`
	AllowJobTokenInjection   bool     `yaml:"allow_job_token_injection" json:"allow_job_token_injection"`
	AllowedNamespaces        []string `yaml:"allowed_namespaces" json:"allowed_namespaces"`
	AllowedRepos             []string `yaml:"allowed_repos" json:"allowed_repos"`
	AllowedHardware          []string `yaml:"allowed_hardware" json:"allowed_hardware"`
	MaxDownloadMB            int      `yaml:"max_download_mb" json:"max_download_mb"`
	MaxUploadMB              int      `yaml:"max_upload_mb" json:"max_upload_mb"`
	MaxDatasetRows           int      `yaml:"max_dataset_rows" json:"max_dataset_rows"`
	JobDefaultTimeoutMinutes int      `yaml:"job_default_timeout_minutes" json:"job_default_timeout_minutes"`
	JobMaxRuntimeMinutes     int      `yaml:"job_max_runtime_minutes" json:"job_max_runtime_minutes"`
	RequestTimeoutSeconds    int      `yaml:"request_timeout_seconds" json:"request_timeout_seconds"`
	MaxResultBytes           int      `yaml:"max_result_bytes" json:"max_result_bytes"`
	HubBaseURL               string   `yaml:"hub_base_url" json:"hub_base_url"`
	DatasetBaseURL           string   `yaml:"dataset_base_url" json:"dataset_base_url"`
	JobsBaseURL              string   `yaml:"jobs_base_url" json:"jobs_base_url"`
	JobNamespace             string   `yaml:"job_namespace" json:"job_namespace"`
	// RouterBaseURL is accepted only for compatibility with existing YAML and is otherwise ignored.
	RouterBaseURL string `yaml:"router_base_url,omitempty" json:"-"`
	Token         string `yaml:"-" json:"-" vault:"huggingface_token"`
}

// EvomapConfig controls the optional evomap.ai integration.
type EvomapConfig struct {
	Enabled               bool   `yaml:"enabled" json:"enabled"`
	ReadOnly              bool   `yaml:"readonly" json:"readonly"`
	BaseURL               string `yaml:"base_url" json:"base_url"`
	NodeID                string `yaml:"node_id" json:"node_id"`
	RequestTimeoutSeconds int    `yaml:"request_timeout_seconds" json:"request_timeout_seconds"`
	MaxResultBytes        int    `yaml:"max_result_bytes" json:"max_result_bytes"`
	KGEnabled             bool   `yaml:"kg_enabled" json:"kg_enabled"`
	AllowPublish          bool   `yaml:"allow_publish" json:"allow_publish"`
	AllowReport           bool   `yaml:"allow_report" json:"allow_report"`
	AllowBounties         bool   `yaml:"allow_bounties" json:"allow_bounties"`
	NodeSecret            string `yaml:"-" json:"-" vault:"evomap_node_secret"`
	APIKey                string `yaml:"-" json:"-" vault:"evomap_api_key"`
}

// BluetoothConfig controls the Linux BlueZ integration and per-stream audio output.
type BluetoothConfig struct {
	Enabled            bool   `yaml:"enabled" json:"enabled"`
	ReadOnly           bool   `yaml:"readonly" json:"readonly"`
	AllowPlayback      bool   `yaml:"allow_playback" json:"allow_playback"`
	ScanTimeoutSeconds int    `yaml:"scan_timeout_seconds" json:"scan_timeout_seconds"`
	DefaultDevice      string `yaml:"default_device" json:"default_device"`
	AudioBackend       string `yaml:"audio_backend" json:"audio_backend"`
}

// NetworkSharesConfig controls local SMB and NFS server shares on this host.
type NetworkSharesConfig struct {
	Enabled      bool     `yaml:"enabled" json:"enabled"`
	ReadOnly     bool     `yaml:"readonly" json:"readonly"`
	AllowCreate  bool     `yaml:"allow_create" json:"allow_create"`
	AllowUpdate  bool     `yaml:"allow_update" json:"allow_update"`
	AllowDelete  bool     `yaml:"allow_delete" json:"allow_delete"`
	AllowedRoots []string `yaml:"allowed_roots" json:"allowed_roots"`
	SMB          struct {
		Enabled           bool     `yaml:"enabled" json:"enabled"`
		AllowGuest        bool     `yaml:"allow_guest" json:"allow_guest"`
		AllowedPrincipals []string `yaml:"allowed_principals" json:"allowed_principals"`
	} `yaml:"smb" json:"smb"`
	NFS struct {
		Enabled        bool     `yaml:"enabled" json:"enabled"`
		AllowedClients []string `yaml:"allowed_clients" json:"allowed_clients"`
	} `yaml:"nfs" json:"nfs"`
}

type Config struct {
	FindIt FindItConfig `yaml:"findit" json:"findit"`
	// Callbacks retain server-owned runtime identity through Config.Clone.
	AcquireS3      func(context.Context, *Config, bool) (*RustFSS3Lease, error) `yaml:"-" json:"-"`
	S3Availability func(*Config) FeatureAvailability                            `yaml:"-" json:"-"`
	RustFS         RustFSConfig                                                 `yaml:"rustfs" json:"rustfs"`
	Gog            GogConfig                                                    `yaml:"gog" json:"gog"`
	// RegisterEvomapNode is server-owned and serializes registration with config/Vault writes.
	RegisterEvomapNode func(context.Context) (nodeID, claimURL string, secretConfigured bool, err error) `yaml:"-" json:"-"`
	// AuthorizationSnapshots preserves publication identity across scoped copies.
	// It returns the source and current immutable configs; never serialize it.
	AuthorizationSnapshots func() (*Config, *Config) `yaml:"-" json:"-"`
	ConfigPath             string                    `yaml:"-"`          // runtime-only: absolute path to the config file
	Runtime                Runtime                   `yaml:"-" json:"-"` // runtime-only: detected environment capabilities
	Providers              []ProviderEntry           `yaml:"providers"`
	RealtimeSpeech         RealtimeSpeechConfig      `yaml:"realtime_speech" json:"realtime_speech"`
	// SpeechLab integrates the external s2s-vulkan orchestrator for local ASR/TTS
	// selection (catalog/suggestions) and stable gateway endpoints for chat/SIP.
	SpeechLab     SpeechLabConfig    `yaml:"speech_lab" json:"speech_lab"`
	SIP           SIPConfig          `yaml:"sip" json:"sip"`
	ModelCatalog  ModelCatalogConfig `yaml:"model_catalog" json:"model_catalog"`
	EmailAccounts []EmailAccount     `yaml:"email_accounts"`
	Server        struct {
		Host                 string `yaml:"host"`
		Port                 int    `yaml:"port"`
		MaxBodyBytes         int64  `yaml:"max_body_bytes"`
		UILanguage           string `yaml:"ui_language"`
		OAuthRedirectBaseURL string `yaml:"oauth_redirect_base_url"` // override for OAuth callback (e.g. http://localhost:8088)
		DebugPProf           bool   `yaml:"debug_pprof"`             // expose /debug/pprof endpoints (default false)
		PreviewDomain        string `yaml:"preview_domain"`          // separate site with wildcard DNS/TLS for isolated guest apps
		PreviewEnabled       bool   `yaml:"preview_enabled"`         // enable only after staged browser and ingress acceptance
		MasterKey            string `yaml:"-"`                       // ENV-only (AURAGO_MASTER_KEY)
		HTTPS                struct {
			Enabled           bool     `yaml:"enabled"`
			CertMode          string   `yaml:"cert_mode"` // "auto" (Let's Encrypt), "custom" (uploaded cert), "selfsigned" (auto-generated)
			Domain            string   `yaml:"domain"`
			Email             string   `yaml:"email"`
			CertFile          string   `yaml:"cert_file"`           // custom mode: path to PEM certificate
			KeyFile           string   `yaml:"key_file"`            // custom mode: path to PEM private key
			HTTPSPort         int      `yaml:"https_port"`          // default: 443
			HTTPPort          int      `yaml:"http_port"`           // 0 disables HTTP; 80 for Let's Encrypt HTTP-01
			BehindProxy       bool     `yaml:"behind_proxy"`        // accept forwarded headers only from configured trusted proxies
			TrustedProxyCIDRs []string `yaml:"trusted_proxy_cidrs"` // explicit proxy source addresses/CIDRs
		} `yaml:"https"`
	} `yaml:"server"`
	LLMRouter LLMRouterConfig `yaml:"llm_router" json:"llm_router"`
	LLM       struct {
		Provider                     string   `yaml:"provider"`           // provider entry ID (references Providers[].ID)
		ProviderType                 string   `yaml:"-"       json:"-"`   // resolved: openai, openrouter, ollama etc.
		BaseURL                      string   `yaml:"-"       json:"-"`   // resolved from provider entry
		APIKey                       string   `yaml:"-"       json:"-"`   // resolved from provider entry
		Model                        string   `yaml:"-"       json:"-"`   // resolved from provider entry
		AccountID                    string   `yaml:"-"       json:"-"`   // resolved from provider entry (workers-ai)
		GatewayID                    string   `yaml:"-" json:"-"`         // resolved Cloudflare REST gateway
		LegacyURL                    string   `yaml:"base_url" json:"-"`  // legacy/compat: inline base URL from old config format
		LegacyAPIKey                 string   `yaml:"api_key"  json:"-"`  // legacy/compat: inline API key from old config format
		LegacyModel                  string   `yaml:"model"    json:"-"`  // legacy/compat: inline model from old config format
		HelperEnabled                bool     `yaml:"helper_enabled"`     // enable the dedicated helper LLM for internal analysis/background tasks
		HelperProvider               string   `yaml:"helper_provider"`    // provider entry ID for helper/background LLM tasks
		HelperProviderType           string   `yaml:"-"         json:"-"` // resolved helper provider type
		HelperBaseURL                string   `yaml:"-"         json:"-"` // resolved helper base URL
		HelperAPIKey                 string   `yaml:"-"         json:"-"` // resolved helper API key
		HelperAccountID              string   `yaml:"-"         json:"-"` // resolved helper account ID (workers-ai)
		HelperGatewayID              string   `yaml:"-" json:"-"`         // resolved helper Cloudflare REST gateway
		HelperModel                  string   `yaml:"helper_model"`       // optional helper model override (empty = provider default)
		HelperResolvedModel          string   `yaml:"-"         json:"-"` // resolved helper model
		UseNativeFunctions           bool     `yaml:"use_native_functions"`
		Temperature                  float64  `yaml:"temperature"`                     // base sampling temperature; 0 selects AuraGo's default 0.7
		Multimodal                   bool     `yaml:"multimodal"`                      // enable image inputs (MultiContent) in the main chat loop
		MultimodalProviderTypesExtra []string `yaml:"multimodal_provider_types_extra"` // extra provider types treated as multimodal-capable (in addition to built-ins)
		StructuredOutputs            bool     `yaml:"structured_outputs"`              // enable structured output mode (only for supported models)
		AnthropicThinking            struct {
			Enabled        bool     `yaml:"enabled"`
			BudgetTokens   int      `yaml:"budget_tokens"`
			ModelAllowlist []string `yaml:"model_allowlist"`
		} `yaml:"anthropic_thinking"`
	} `yaml:"llm"`
	Directories struct {
		DataDir        string `yaml:"data_dir"`
		WorkspaceDir   string `yaml:"workspace_dir"`
		ToolsDir       string `yaml:"tools_dir"`
		PromptsDir     string `yaml:"prompts_dir"`
		SkillsDir      string `yaml:"skills_dir"`
		AgentSkillsDir string `yaml:"agent_skills_dir"`
		VectorDBDir    string `yaml:"vectordb_dir"`
	} `yaml:"directories"`
	WorkspaceSearch WorkspaceSearchConfig `yaml:"workspace_search" json:"workspace_search"`
	Learnings       struct {
		Enabled bool `yaml:"enabled" json:"enabled"`
	} `yaml:"learnings" json:"learnings"`
	CodeGraph struct {
		Enabled bool `yaml:"enabled" json:"enabled"`
	} `yaml:"code_graph" json:"code_graph"`
	SQLite struct {
		ShortTermPath        string `yaml:"short_term_path"`
		LongTermPath         string `yaml:"long_term_path"` // deprecated: LTM uses directories.vectordb_dir
		InventoryPath        string `yaml:"inventory_path"`
		InvasionPath         string `yaml:"invasion_path"`
		CheatsheetPath       string `yaml:"cheatsheet_path"`
		ImageGalleryPath     string `yaml:"image_gallery_path"`
		RemoteControlPath    string `yaml:"remote_control_path"`
		MediaRegistryPath    string `yaml:"media_registry_path"`
		HomepageRegistryPath string `yaml:"homepage_registry_path"`
		GameMakerPath        string `yaml:"game_maker_path"`
		DetectivePath        string `yaml:"detective_path"`
		// DetectivePathDefaulted records that Load applied the default, not the operator.
		DetectivePathDefaulted bool   `yaml:"-"`
		CYDCreatorPath         string `yaml:"cyd_creator_path"`
		ContactsPath           string `yaml:"contacts_path"`
		PlannerPath            string `yaml:"planner_path"`
		VirtualDesktopPath     string `yaml:"virtual_desktop_path"`
		VirtualComputersPath   string `yaml:"virtual_computers_path"`
		SiteMonitorPath        string `yaml:"site_monitor_path"`
		SQLConnectionsPath     string `yaml:"sql_connections_path"`
		SkillsPath             string `yaml:"skills_path"`
		KnowledgeGraphPath     string `yaml:"knowledge_graph_path"`
		OptimizationPath       string `yaml:"optimization_path"`
		PreparedMissionsPath   string `yaml:"prepared_missions_path"`
		MissionHistoryPath     string `yaml:"mission_history_path"`
		PushPath               string `yaml:"push_path"`
		LaunchpadPath          string `yaml:"launchpad_path"`
		NetworkSharesPath      string `yaml:"network_shares_path"`
	} `yaml:"sqlite"`
	Embeddings struct {
		CorpusMaxSizeMB  int    `yaml:"corpus_max_size_mb"` // MiB, applied at startup
		Provider         string `yaml:"provider"`           // "disabled" or provider entry ID
		ProviderType     string `yaml:"-"       json:"-"`   // resolved
		BaseURL          string `yaml:"-"       json:"-"`   // resolved from provider
		APIKey           string `yaml:"-"       json:"-"`   // resolved from provider
		Model            string `yaml:"-"       json:"-"`   // resolved from provider
		InternalModel    string `yaml:"internal_model"`     // legacy/compat: model when using main LLM provider
		ExternalURL      string `yaml:"external_url"`       // legacy/compat: dedicated endpoint URL
		ExternalModel    string `yaml:"external_model"`     // legacy/compat: dedicated endpoint model
		LegacyAPIKey     string `yaml:"api_key"  json:"-"`  // legacy/compat: separate API key
		Multimodal       bool   `yaml:"multimodal"`         // enable multimodal embeddings (images, audio)
		MultimodalFormat string `yaml:"multimodal_format"`  // "auto", "openai", "vertex" — API format for multimodal
		Local            struct {
			Backend     string `yaml:"backend" json:"backend"`           // auto, cpu, cuda, coreml, metal, vulkan
			ContextSize int    `yaml:"context_size" json:"context_size"` // maximum tokens per text (default: 2048)
			BatchSize   int    `yaml:"batch_size" json:"batch_size"`     // ONNX/llama processing batch size (default: 2048)
		} `yaml:"local" json:"local"`
		LocalOllama struct {
			Enabled       bool   `yaml:"enabled"`        // auto-manage an Ollama container for local embeddings
			Model         string `yaml:"model"`          // embedding model (default: "nomic-embed-text")
			ContainerPort int    `yaml:"container_port"` // host port for the managed container (default: 11435)
			UseHostGPU    bool   `yaml:"use_host_gpu"`   // pass GPU devices into the container (Linux only)
			GPUBackend    string `yaml:"gpu_backend"`    // "auto", "nvidia", "amd", "intel", "vulkan" (default: "auto")
		} `yaml:"local_ollama"`
	} `yaml:"embeddings"`
	Agent struct {
		ActionPolicy                    ActionPolicyConfig `yaml:"action_policy"`
		SystemLanguage                  string             `yaml:"system_language"`
		StepDelaySeconds                int                `yaml:"step_delay_seconds"`
		MemoryCompressionCharLimit      int                `yaml:"memory_compression_char_limit"`
		SystemPromptTokenBudget         int                `yaml:"system_prompt_token_budget"`
		SystemPromptTokenBudgetAuto     bool               `yaml:"-"`                                   // true when user set budget to 0 (automatic mode)
		AdaptiveSystemPromptTokenBudget bool               `yaml:"adaptive_system_prompt_token_budget"` // adapt system prompt token budget to enabled tools/integrations (default: true)
		OptimizerEnabled                bool               `yaml:"optimizer_enabled"`
		ContextWindow                   int                `yaml:"context_window"`
		ShowToolResults                 bool               `yaml:"show_tool_results"`
		WorkflowFeedback                bool               `yaml:"workflow_feedback"`
		DebugMode                       bool               `yaml:"debug_mode"`
		CoreMemoryMaxEntries            int                `yaml:"core_memory_max_entries"` // 0 = default 80
		CoreMemoryCapMode               string             `yaml:"core_memory_cap_mode"`    // "hard" (default) | "soft"
		ToolOutputLimit                 int                `yaml:"tool_output_limit"`       // max bytes of one tool result (0 = automatic 50000; negative invalid)
		MaxConcurrentLoops              int                `yaml:"max_concurrent_loops"`    // maximum concurrent agent loop executions (0 = default 8)
		SudoEnabled                     bool               `yaml:"sudo_enabled"`            // allow execute_sudo tool (password must be stored in vault as "sudo_password")
		SudoUnrestricted                bool               `yaml:"sudo_unrestricted"`       // allow sudo to write outside the install directory (requires removing ProtectSystem=strict from systemd unit)
		// ── Danger Zone: tool capability gates (Go zero value and template are false) ──
		AllowShell               bool   `yaml:"allow_shell"`                 // allow execute_shell
		AllowPython              bool   `yaml:"allow_python"`                // allow execute_python / save_tool / execute_skill
		AllowUnsafeHostExecution bool   `yaml:"allow_unsafe_host_execution"` // explicitly permit host Python, Windows shell and unsandboxed Linux shell
		AllowUnsandboxedShell    bool   `yaml:"allow_unsandboxed_shell"`     // explicitly permit the Linux/macOS host shell without a sandbox; missing/null remains false
		AllowFilesystemWrite     bool   `yaml:"allow_filesystem_write"`      // allow filesystem write operations
		AllowNetworkRequests     bool   `yaml:"allow_network_requests"`      // allow api_request
		AllowRemoteShell         bool   `yaml:"allow_remote_shell"`          // allow execute_remote_shell
		AllowSelfUpdate          bool   `yaml:"allow_self_update"`           // allow manage_updates
		AllowPackageManager      bool   `yaml:"allow_package_manager"`       // allow package_manager tool
		AllowMCP                 bool   `yaml:"allow_mcp"`                   // allow MCP (Model Context Protocol) server connections
		AllowWebScraper          *bool  `yaml:"allow_web_scraper"`           // deprecated: migrated to tools.web_scraper.enabled
		AdditionalPrompt         string `yaml:"additional_prompt"`           // extra instructions always appended to the system prompt
		AdaptiveTools            struct {
			Enabled                   bool     `yaml:"enabled"`                      // enable adaptive tool filtering (default: true when omitted)
			MaxTools                  int      `yaml:"max_tools"`                    // maximum adaptive/preferred tool schemas; always-include tools are added on top (0 = unlimited, default: 10)
			MaxTotalTools             int      `yaml:"max_total_tools"`              // maximum final native tool schemas after required tools are kept (0 = unlimited, default: 20)
			MaxSchemaTokens           int      `yaml:"max_schema_tokens"`            // schema-token budget for final native tool schemas (0 = unlimited, default: 6500)
			ProviderProfilesEnabled   bool     `yaml:"provider_profiles_enabled"`    // apply provider-specific tool limits and transport stability defaults (default: true)
			SessionToolRetentionTurns int      `yaml:"session_tool_retention_turns"` // turns to keep previously used tools visible as soft always-include tools (0 = automatic 8)
			DecayHalfLifeDays         float64  `yaml:"decay_half_life_days"`         // usage score halves after this many days (default: 7)
			AlwaysInclude             []string `yaml:"always_include"`               // user-configured tools kept visible before total-cap soft trimming
			WeightSuccessRate         bool     `yaml:"weight_success_rate"`          // penalise tools with low success rate in scoring (default: true)
			CleanTransitionsAfterDays int      `yaml:"clean_transitions_after_days"` // remove stale tool transitions after N days (default: 90)
		} `yaml:"adaptive_tools"`
		HistoryCompaction struct {
			Enabled                  bool `yaml:"enabled"`                      // compact older tool rounds before LLM compression (default: true)
			KeepRecentToolRoundsFull int  `yaml:"keep_recent_tool_rounds_full"` // keep this many recent tool rounds unmodified (default: 2)
		} `yaml:"history_compaction"`
		Recovery struct {
			MaxProvider422Recoveries int `yaml:"max_provider_422_recoveries"`  // max automatic retries after provider 422 validation errors (default: 3)
			MinMessagesForEmptyRetry int `yaml:"min_messages_for_empty_retry"` // minimum conversation messages required before retrying on empty LLM response (default: 5)
			DuplicateConsecutiveHits int `yaml:"duplicate_consecutive_hits"`   // duplicate tool calls in a row before circuit breaker triggers (default: 2)
			DuplicateFrequencyHits   int `yaml:"duplicate_frequency_hits"`     // total identical tool call repetitions before circuit breaker triggers (default: 3)
			IdenticalToolErrorHits   int `yaml:"identical_tool_error_hits"`    // repeated identical tool errors before retry breaker triggers (default: 3)
		} `yaml:"recovery"`
		BackgroundTasks struct {
			MaxActiveTasks         int  `yaml:"max_active_tasks"`
			MaxDueStartsPerTick    int  `yaml:"max_due_starts_per_tick"`
			RetainCompletedDays    int  `yaml:"retain_completed_days"`
			RetainFailedDays       int  `yaml:"retain_failed_days"`
			MaxTerminalTasks       int  `yaml:"max_terminal_tasks"`
			Enabled                bool `yaml:"enabled"`                    // enable persistent background task execution
			FollowUpDelaySeconds   int  `yaml:"follow_up_delay_seconds"`    // delay before first follow-up execution (default: 2)
			HTTPTimeoutSeconds     int  `yaml:"http_timeout_seconds"`       // loopback execution timeout for background prompts (default: 120)
			MaxRetries             int  `yaml:"max_retries"`                // retries for failed background prompt execution (default: 2)
			RetryDelaySeconds      int  `yaml:"retry_delay_seconds"`        // base retry delay for failed background prompt execution (default: 60)
			WaitPollIntervalSecs   int  `yaml:"wait_poll_interval_seconds"` // poll interval for wait_for_event tasks (default: 5)
			WaitDefaultTimeoutSecs int  `yaml:"wait_default_timeout_secs"`  // default timeout for wait_for_event tasks (default: 600)
		} `yaml:"background_tasks"`
		MaxCronJobs   int `yaml:"max_cron_jobs"`
		MaxToolGuides int `yaml:"max_tool_guides"` // maximum tool guide documents injected into prompt (default: 3)

		OutputCompression struct {
			Enabled                bool `yaml:"enabled"`            // master toggle for command-aware output compression (default: true)
			MinChars               int  `yaml:"min_chars"`          // only compress outputs exceeding this size (default: 500)
			PreserveErrors         bool `yaml:"preserve_errors"`    // never compress outputs that contain error markers (default: true)
			ShellCompression       bool `yaml:"shell_compression"`  // enable shell-specific filters: git, docker, test, grep, find, ls (default: true)
			PythonCompression      bool `yaml:"python_compression"` // enable python traceback filtering and output dedup (default: true)
			APICompression         bool `yaml:"api_compression"`    // enable JSON compaction and null-field removal (default: true)
			RepetitiveSubstitution struct {
				Enabled              bool `yaml:"enabled"`                // enable dictionary substitution for repetitive log-like output (default: false)
				LZWEnabled           bool `yaml:"lzw_enabled"`            // enable long repeated phrase substitution when parent is enabled (default: true)
				MinPhraseChars       int  `yaml:"min_phrase_chars"`       // minimum repeated phrase length (default: 15)
				MinOccurrences       int  `yaml:"min_occurrences"`        // minimum occurrences before substitution (default: 3)
				MinSavingsPercent    int  `yaml:"min_savings_percent"`    // minimum net savings after dictionary overhead (default: 15)
				MaxInputChars        int  `yaml:"max_input_chars"`        // maximum input size for substitution (default: 50000)
				MaxDictionaryEntries int  `yaml:"max_dictionary_entries"` // maximum dictionary entries per output (default: 16)
			} `yaml:"repetitive_substitution"`
			TOONJSON struct {
				Enabled           bool `yaml:"enabled"`             // enable TOON-style JSON array conversion for known API tools (default: false)
				MinSavingsPercent int  `yaml:"min_savings_percent"` // minimum net savings after table overhead (default: 10)
				MaxRows           int  `yaml:"max_rows"`            // maximum homogeneous rows converted (default: 200)
			} `yaml:"toon_json"`
			SmartCrusher struct {
				Enabled bool `yaml:"enabled"`  // enable generic JSON array-of-objects compression (default: true)
				MaxRows int  `yaml:"max_rows"` // max rows to render before tail-truncation (default: 50)
			} `yaml:"smart_crusher"`
			Reversible struct {
				Enabled            bool `yaml:"enabled"`              // enable reversible compression (archive originals) (default: true)
				MaxAgeHours        int  `yaml:"max_age_hours"`        // max age of archived outputs in hours (default: 24)
				PrimaryOutputVault bool `yaml:"primary_output_vault"` // store large outputs in the output vault by default (default: true)
				MaxInlineChars     int  `yaml:"max_inline_chars"`     // bytes inlined before the vault view is preferred; 0 = automatic from the model context (default)
			} `yaml:"reversible"`
		} `yaml:"output_compression"`

		AnnouncementDetector struct {
			Enabled    bool `yaml:"enabled"`     // enable structural text-only continuation recovery (default: true)
			MaxRetries int  `yaml:"max_retries"` // max corrective retries per user turn (default: 2)
		} `yaml:"announcement_detector"`

		ImportanceScoring struct {
			Enabled bool   `yaml:"enabled"` // enable importance-based history trimming (default: false)
			Mode    string `yaml:"mode"`    // "log_only" (compute+log, don't trim) or "active" (trim)
		} `yaml:"importance_scoring"`

		AutoLearning struct {
			Enabled bool   `yaml:"enabled"` // enable turn-based rule learning (default: false)
			Mode    string `yaml:"mode"`    // "log_only" | "active"
		} `yaml:"auto_learning"`

		ReuseFirst struct {
			AutoMaterialize        bool `yaml:"auto_materialize"`          // master toggle for automatic cheatsheet/skill creation after runs (default: true)
			RequireSuccessSignal   bool `yaml:"require_success_signal"`    // only materialise when the run had no tool errors (default: true)
			MinSteps               int  `yaml:"min_steps"`                 // minimum number of distinct tool steps required before materialising (default: 3)
			MaxArtifactsPerSession int  `yaml:"max_artifacts_per_session"` // cap on auto-created cheatsheets+skills per session (default: 1 each)
		} `yaml:"reuse_first"`

		// ── Legacy personality fields — read-only for YAML migration to Personality section ──
		LegacyPersonalityEngine         bool   `yaml:"personality_engine"         json:"-"`  // migrated → Personality.Engine
		LegacyPersonalityEngineV2       bool   `yaml:"personality_engine_v2"      json:"-"`  // migrated → Personality.EngineV2
		LegacyPersonalityV2Provider     string `yaml:"personality_v2_provider"    json:"-"`  // migrated → Personality.V2Provider
		LegacyPersonalityV2Model        string `yaml:"personality_v2_model"       json:"-"`  // migrated → Personality.V2Model
		LegacyPersonalityV2URL          string `yaml:"personality_v2_url"         json:"-"`  // migrated → Personality.V2URL
		LegacyPersonalityV2APIKey       string `yaml:"personality_v2_api_key"     json:"-"`  // migrated → Personality.V2APIKey
		LegacyPersonalityV2TimeoutSecs  int    `yaml:"personality_v2_timeout_secs" json:"-"` // migrated → Personality.V2TimeoutSecs
		LegacyCorePersonality           string `yaml:"core_personality"           json:"-"`  // migrated → Personality.CorePersonality
		LegacyUserProfiling             bool   `yaml:"user_profiling"             json:"-"`  // migrated → Personality.UserProfiling
		LegacyUserProfilingThreshold    int    `yaml:"user_profiling_threshold"   json:"-"`  // migrated → Personality.UserProfilingThreshold
		LegacyEmotionSynthesizerEnabled bool   `yaml:"emotion_synthesizer_enabled" json:"-"` // not a real field – unused, kept for zero-value detection
	} `yaml:"agent"`

	Heartbeat HeartbeatConfig `yaml:"heartbeat"`

	// Personality holds all settings related to the personality engine and user profiling.
	// Fields were previously part of the Agent section.
	Personality struct {
		Engine                 bool   `yaml:"engine"`                     // enable personality engine (mood, micro-traits)
		EngineV2               bool   `yaml:"engine_v2"`                  // enable V2 engine with async LLM mood analysis
		V2Provider             string `yaml:"v2_provider"       json:"-"` // legacy provider entry ID for V2 analysis; helper-owned runtime prefers llm.helper_*
		V2Model                string `yaml:"v2_model"          json:"-"` // legacy: model name (hidden from UI, used for migration)
		V2URL                  string `yaml:"v2_url"            json:"-"` // legacy: base URL (hidden from UI, used for migration)
		V2APIKey               string `yaml:"v2_api_key"        json:"-"` // legacy: API key (hidden from UI, used for migration)
		V2ProviderType         string `yaml:"-"                 json:"-"` // resolved
		V2ResolvedURL          string `yaml:"-"                 json:"-"` // resolved
		V2ResolvedKey          string `yaml:"-"                 json:"-"` // resolved
		V2ResolvedModel        string `yaml:"-"                 json:"-"` // resolved
		CorePersonality        string `yaml:"core_personality"`           // active personality profile name
		UserProfiling          bool   `yaml:"user_profiling"`             // opt-in: collect user profile via V2 analysis
		UserProfilingThreshold int    `yaml:"user_profiling_threshold"`   // min confidence for profile summary (default: 3)
		V2TimeoutSecs          int    `yaml:"v2_timeout_secs"  json:"-"`  // timeout for V2 mood analysis LLM call (default: 30)
		EmotionSynthesizer     struct {
			Enabled             bool `yaml:"enabled"`                // enable LLM-based emotion synthesis (default: false)
			MinIntervalSecs     int  `yaml:"min_interval_seconds"`   // minimum seconds between syntheses (default: 60)
			MaxHistoryEntries   int  `yaml:"max_history_entries"`    // max emotion history entries to retain (default: 100)
			TriggerOnMoodChange bool `yaml:"trigger_on_mood_change"` // only synthesize when mood changes (default: true)
			TriggerAlways       bool `yaml:"trigger_always"`         // synthesize on every message (default: false)
		} `yaml:"emotion_synthesizer"`
		InnerVoice struct {
			Enabled         bool `yaml:"enabled"`            // enable inner voice system (subconscious nudge engine)
			MinIntervalSecs int  `yaml:"min_interval_secs"`  // minimum seconds between inner voice generations (default: 60)
			MaxPerSession   int  `yaml:"max_per_session"`    // max inner voice generations per session (default: 20)
			DecayTurns      int  `yaml:"decay_turns"`        // turns after which inner voice fades from prompt (default: 3)
			DecayMaxAgeSecs int  `yaml:"decay_max_age_secs"` // max seconds before inner voice expires regardless of turns (default: 300 = 5min)
		} `yaml:"inner_voice"`
		PersonaBooster PersonaBoosterConfig `yaml:"persona_booster"` // temporary persona phases + stronger base voice
	} `yaml:"personality"`
	CircuitBreaker struct {
		MaxToolCalls                 int      `yaml:"max_tool_calls"`
		LLMTimeoutSeconds            int      `yaml:"llm_timeout_seconds"`
		LLMPerAttemptTimeoutSeconds  int      `yaml:"llm_per_attempt_timeout_seconds"`
		LLMStreamChunkTimeoutSeconds int      `yaml:"llm_stream_chunk_timeout_seconds"`
		MaintenanceTimeoutMinutes    int      `yaml:"maintenance_timeout_minutes"`
		RetryIntervals               []string `yaml:"retry_intervals"`
		FinalRetryInterval           string   `yaml:"final_retry_interval"`
	} `yaml:"circuit_breaker"`
	Telegram struct {
		UserID               int64  `yaml:"telegram_user_id"`
		BotToken             string `yaml:"-" vault:"bot_token"` // vault-only
		MaxConcurrentWorkers int    `yaml:"max_concurrent_workers"`
		ReadOnly             bool   `yaml:"readonly"` // true = inbound only, block outbound sends
	} `yaml:"telegram"`
	WhatsApp WhatsAppConfig `yaml:"whatsapp" json:"whatsapp"`
	LocalASR LocalASRConfig `yaml:"local_asr" json:"local_asr"`
	Whisper  struct {
		Provider     string `yaml:"provider"`          // provider entry ID
		ProviderType string `yaml:"-"       json:"-"`  // resolved
		BaseURL      string `yaml:"-"       json:"-"`  // resolved
		APIKey       string `yaml:"-"       json:"-"`  // resolved
		Model        string `yaml:"-"       json:"-"`  // resolved
		Mode         string `yaml:"mode"`              // "whisper" (default), "multimodal", "local", "cohere_nano"
		StrictMode   bool   `yaml:"-"       json:"-"`  // runtime-only: do not infer a different mode
		LegacyAPIKey string `yaml:"api_key"  json:"-"` // legacy/compat
		LegacyURL    string `yaml:"base_url" json:"-"` // legacy/compat
		LegacyModel  string `yaml:"model"    json:"-"` // legacy/compat
	} `yaml:"whisper"`
	Vision struct {
		Provider     string `yaml:"provider"`          // provider entry ID
		ProviderType string `yaml:"-"       json:"-"`  // resolved
		BaseURL      string `yaml:"-"       json:"-"`  // resolved
		APIKey       string `yaml:"-"       json:"-"`  // resolved
		Model        string `yaml:"-"       json:"-"`  // resolved
		LegacyAPIKey string `yaml:"api_key"  json:"-"` // legacy/compat
		LegacyURL    string `yaml:"base_url" json:"-"` // legacy/compat
		LegacyModel  string `yaml:"model"    json:"-"` // legacy/compat
		Mirage       struct {
			Enabled       bool   `yaml:"enabled"        json:"enabled"`
			Mode          string `yaml:"mode"           json:"mode"`           // "fallback" (default) | "always"
			ContainerName string `yaml:"container_name" json:"container_name"` // default aurago_mirage
			ContainerPort int    `yaml:"container_port" json:"container_port"` // host port bound on 127.0.0.1
			Image         string `yaml:"image"          json:"image"`          // Python base image for the sidecar build
			DataPath      string `yaml:"data_path"      json:"data_path"`      // weights cache, default data/mirage
			GPU           string `yaml:"gpu"            json:"gpu"`            // auto | none | nvidia | amd | intel | vulkan
			MaxObjects    int    `yaml:"max_objects"    json:"max_objects"`
			MaxTextLines  int    `yaml:"max_text_lines" json:"max_text_lines"`
			Language      string `yaml:"language"       json:"language"` // empty = engine default
		} `yaml:"mirage" json:"mirage"`
	} `yaml:"vision"`
	FallbackLLM struct {
		Enabled              bool   `yaml:"enabled"`
		Provider             string `yaml:"provider"`          // provider entry ID
		ProviderType         string `yaml:"-"       json:"-"`  // resolved
		BaseURL              string `yaml:"-"       json:"-"`  // resolved
		APIKey               string `yaml:"-"       json:"-"`  // resolved
		Model                string `yaml:"-"       json:"-"`  // resolved
		AccountID            string `yaml:"-"       json:"-"`  // resolved from provider entry (workers-ai)
		GatewayID            string `yaml:"-" json:"-"`        // resolved Cloudflare REST gateway
		LegacyURL            string `yaml:"base_url" json:"-"` // legacy/compat
		LegacyAPIKey         string `yaml:"api_key"  json:"-"` // legacy/compat
		LegacyModel          string `yaml:"model"    json:"-"` // legacy/compat
		ProbeIntervalSeconds int    `yaml:"probe_interval_seconds"`
		ErrorThreshold       int    `yaml:"error_threshold"`
	} `yaml:"fallback_llm"`
	Maintenance struct {
		Enabled   bool   `yaml:"enabled"`
		Time      string `yaml:"time"`
		Retention struct {
			PatternsDays          int `yaml:"patterns_days"`           // interaction patterns (default 90)
			ArchiveEventsDays     int `yaml:"archive_events_days"`     // archive events (default 90)
			MoodLogDays           int `yaml:"mood_log_days"`           // mood log entries (default 30)
			ErrorPatternsDays     int `yaml:"error_patterns_days"`     // stale unresolved error patterns (default 7)
			ProfileStaleDays      int `yaml:"profile_stale_days"`      // low-confidence user profile entries (default 30)
			DoneNotesDays         int `yaml:"done_notes_days"`         // completed notes (default 7)
			OperationalIssuesDays int `yaml:"operational_issues_days"` // planner operational issues (default 30)
		} `yaml:"retention"`
	} `yaml:"maintenance"`
	Journal struct {
		AutoEntries  bool `yaml:"auto_entries"`  // auto-create journal entries from tool chains (default true)
		DailySummary bool `yaml:"daily_summary"` // generate daily summaries during maintenance (default true)
	} `yaml:"journal"`
	Consolidation struct {
		Enabled              bool   `yaml:"enabled"`                // enable nightly STM→LTM consolidation (default true)
		AutoOptimize         bool   `yaml:"auto_optimize"`          // run optimize_memory after consolidation (default false)
		ArchiveRetainDays    int    `yaml:"archive_retain_days"`    // keep archived messages for N days (default 30)
		MaxBatchMessages     int    `yaml:"max_batch_messages"`     // max messages per consolidation batch (default 200)
		CatchupMinutes       int    `yaml:"catchup_minutes"`        // optional daily post-maintenance consolidation budget (0 = disabled, max 60)
		OptimizeThreshold    int    `yaml:"optimize_threshold"`     // priority threshold for auto-optimize (default 1)
		ChatSessionLimit     int    `yaml:"chat_session_limit"`     // max chat sessions retained before archival rotation (default 10)
		StmRetentionMessages int    `yaml:"stm_retention_messages"` // max STM rows per session before archive+trim (default 500, 0 = disabled)
		MemoryMetaBudget     int    `yaml:"memory_meta_budget"`     // max tracked LTM memory_meta rows before nightly eviction (0 = disabled)
		Model                string `yaml:"model"`                  // optional model override for nightly consolidation (empty = main llm model)
	} `yaml:"consolidation"`
	MemoryAnalysis struct {
		Enabled               bool    `yaml:"-" json:"-"`              // deprecated compatibility flag; memory analysis is now adaptive and always active
		Preset                string  `yaml:"-" json:"-"`              // deprecated compatibility field; rollout is now adaptive
		RealTime              bool    `yaml:"-" json:"-"`              // deprecated compatibility field; real-time extraction is now adaptive
		Provider              string  `yaml:"provider"       json:"-"` // legacy provider entry; helper-owned runtime prefers llm.helper_*
		Model                 string  `yaml:"model"          json:"-"` // model override (optional)
		AutoConfirm           float64 `yaml:"auto_confirm_threshold"`  // confidence threshold for auto-store (default 0.92)
		QueryExpansion        bool    `yaml:"-" json:"-"`              // deprecated compatibility field; retrieval tuning is now adaptive
		LLMReranking          bool    `yaml:"-" json:"-"`              // deprecated compatibility field; retrieval tuning is now adaptive
		UnifiedMemoryBlock    bool    `yaml:"-" json:"-"`              // deprecated compatibility field; unified memory context is always active
		EffectivenessTracking bool    `yaml:"-" json:"-"`              // deprecated compatibility field; effectiveness tracking is always active
		ProviderType          string  `yaml:"-" json:"-"`              // resolved
		BaseURL               string  `yaml:"-" json:"-"`              // resolved
		APIKey                string  `yaml:"-" json:"-"`              // resolved
		ResolvedModel         string  `yaml:"-" json:"-"`              // resolved
		WeeklyReflection      bool    `yaml:"-" json:"-"`              // deprecated compatibility field; weekly reflection scheduling is always active
		ReflectionDay         string  `yaml:"reflection_day"`          // day for weekly reflection (default "sunday")
	} `yaml:"memory_analysis"`
	LLMGuardian struct {
		Enabled            bool              `yaml:"enabled"`               // enable LLM-based security checks before tool execution
		Provider           string            `yaml:"provider"`              // provider entry ID (falls back to main LLM)
		Model              string            `yaml:"model"`                 // model override (optional)
		DefaultLevel       string            `yaml:"default_level"`         // off, low, medium, high (default "medium")
		FailSafe           string            `yaml:"fail_safe"`             // block (default), quarantine (stop, fixed notice), or allow (only fail-open path) on guardian error
		CacheTTL           int               `yaml:"cache_ttl"`             // cache TTL in seconds (default 300)
		MaxChecksPerMin    int               `yaml:"max_checks_per_minute"` // rate limit (default 60)
		MaxChecksPerMinOld int               `yaml:"max_checks_per_min"`    // deprecated compatibility alias
		ToolOverrides      map[string]string `yaml:"tool_overrides"`        // per-tool level overrides (e.g. execute_shell: high)
		AllowClarification bool              `yaml:"allow_clarification"`   // agent can justify blocked actions (1 retry)
		TimeoutSecs        int               `yaml:"timeout_secs"`          // timeout per guardian check in seconds (default 30)
		ScanDocuments      bool              `yaml:"scan_documents"`        // LLM-scan documents & webhooks for threats
		ScanEmails         bool              `yaml:"scan_emails"`           // LLM-scan emails for phishing/injection
		ProviderType       string            `yaml:"-" json:"-"`            // resolved
		BaseURL            string            `yaml:"-" json:"-"`            // resolved
		APIKey             string            `yaml:"-" json:"-"`            // resolved
		ResolvedModel      string            `yaml:"-" json:"-"`            // resolved
	} `yaml:"llm_guardian"`
	Guardian struct {
		InjectionGuard struct {
			Enabled bool   `yaml:"enabled"`
			Action  string `yaml:"action"`
		} `yaml:"injection_guard"`
		MaxScanBytes  int `yaml:"max_scan_bytes"`  // max bytes scanned by regex guardian before windowing (default 16384)
		ScanEdgeBytes int `yaml:"scan_edge_bytes"` // bytes kept from start and end when windowing large inputs (default 6144)
		PromptSec     struct {
			Preset    string `yaml:"preset"`    // "strict", "moderate", "lenient" (default: strict)
			Spotlight bool   `yaml:"spotlight"` // retired; retained for legacy YAML compatibility
			Canary    bool   `yaml:"canary"`    // retired; retained for legacy YAML compatibility
			Sanitizer struct {
				Normalize   bool `yaml:"normalize"`   // unicode normalization (default: true)
				Dehomoglyph bool `yaml:"dehomoglyph"` // replace homoglyphs (default: true)
				Decode      bool `yaml:"decode"`      // decode obfuscated payloads (default: true)
			} `yaml:"sanitizer"`
			Embedding struct {
				Enabled   bool    `yaml:"enabled"`   // default: false
				Threshold float64 `yaml:"threshold"` // character n-gram cosine similarity threshold (default: 0.75)
			} `yaml:"embedding"`
			Policy       string `yaml:"policy"` // "", "rag", "support", "coding", "translation", "custom"
			CustomPolicy struct {
				DisallowedTasks []string `yaml:"disallowed_tasks"`
			} `yaml:"custom_policy"`
			Taint struct {
				Enabled      bool   `yaml:"enabled"`       // default: false
				DefaultLevel string `yaml:"default_level"` // "untrusted", "suspicious", "trusted"
			} `yaml:"taint"`
			Structure struct {
				Enabled bool   `yaml:"enabled"` // default: false
				Mode    string `yaml:"mode"`    // "sandwich", "xml", "random"
			} `yaml:"structure"` // retired; retained for legacy YAML compatibility
			LLMJudge struct {
				Enabled     bool   `yaml:"enabled"`      // default: false
				Mode        string `yaml:"mode"`         // "uncertain", "always", "threat_detected", "no_threat"
				TimeoutSecs int    `yaml:"timeout_secs"` // default: 2
				Policy      string `yaml:"policy"`       // optional app-specific policy text
			} `yaml:"llm_judge"`
			UseSanitizedOutput bool `yaml:"use_sanitized_output"` // return promptsec sanitized output (default: false)
		} `yaml:"promptsec"`
	} `yaml:"guardian"`
	Logging struct {
		LogDir          string `yaml:"log_dir"`
		EnableFileLog   bool   `yaml:"enable_file_log"`
		EnablePromptLog bool   `yaml:"enable_prompt_log"`
	} `yaml:"logging"`
	Discord struct {
		Enabled              bool     `yaml:"enabled"`
		ReadOnly             bool     `yaml:"readonly"`            // true = only fetch/list, block send
		BotToken             string   `yaml:"-" vault:"bot_token"` // vault-only
		GuildID              string   `yaml:"guild_id"`
		AllowedUserID        string   `yaml:"allowed_user_id"`
		DefaultChannelID     string   `yaml:"default_channel_id"`
		AllowedChannelIDs    []string `yaml:"allowed_channel_ids"` // empty = no channel restriction (legacy)
		MaxConcurrentWorkers int      `yaml:"max_concurrent_workers"`
	} `yaml:"discord"`
	Email struct {
		Enabled           bool   `yaml:"enabled"`
		ReadOnly          bool   `yaml:"readonly"` // true = only fetch, block send
		IMAPHost          string `yaml:"imap_host"`
		IMAPPort          int    `yaml:"imap_port"`
		SMTPHost          string `yaml:"smtp_host"`
		SMTPPort          int    `yaml:"smtp_port"`
		Username          string `yaml:"username"`
		Password          string `yaml:"-" json:"-"`
		FromAddress       string `yaml:"from_address"`
		WatchEnabled      bool   `yaml:"watch_enabled"`
		WatchInterval     int    `yaml:"watch_interval_seconds"`
		WatchFolder       string `yaml:"watch_folder"`
		RelayCheatsheetID string `yaml:"relay_cheatsheet_id" json:"relay_cheatsheet_id"`
	} `yaml:"email"` // legacy single-account; migrated to EmailAccounts at startup
	Rules struct {
		Enabled bool `yaml:"enabled" json:"enabled"`
	} `yaml:"rules" json:"rules"`
	AgentMail     AgentMailConfig `yaml:"agentmail" json:"agentmail"`
	HomeAssistant struct {
		Enabled         bool     `yaml:"enabled"`
		ReadOnly        bool     `yaml:"readonly"`               // true = only read states, block call_service
		URL             string   `yaml:"url"`                    // Home Assistant base URL
		AllowedServices []string `yaml:"allowed_services"`       // optional allowlist for call_service, e.g. light.turn_on; empty = allow all services
		BlockedServices []string `yaml:"blocked_services"`       // explicit denylist for call_service, e.g. lock.unlock
		AccessToken     string   `yaml:"-" vault:"access_token"` // vault-only
	} `yaml:"home_assistant"`
	FritzBox struct {
		Enabled            bool   `yaml:"enabled"`
		Host               string `yaml:"host"`                                 // hostname or IP, default: fritz.box
		Port               int    `yaml:"port"`                                 // TR-064 port, default: 49000
		HTTPS              bool   `yaml:"https"`                                // use HTTPS for TR-064, default: false
		WebPort            int    `yaml:"web_port"`                             // optional web interface port for SID/AHA; 0 = default 80/443
		InsecureSkipVerify bool   `yaml:"insecure_skip_verify"`                 // allow self-signed HTTPS certificates on trusted LANs
		Timeout            int    `yaml:"timeout"`                              // HTTP timeout in seconds, default: 10
		Username           string `yaml:"username"`                             // Fritz!Box username (leave empty to use no username)
		Password           string `yaml:"-" vault:"fritzbox_password" json:"-"` // vault-only

		// Feature groups – all gated individually
		System struct {
			Enabled     bool `yaml:"enabled"`
			ReadOnly    bool `yaml:"readonly"` // true = only info/log, block reboot
			SubFeatures struct {
				DeviceInfo   bool `yaml:"device_info"`
				Uptime       bool `yaml:"uptime"`
				Log          bool `yaml:"log"`
				Temperatures bool `yaml:"temperatures"`
			} `yaml:"sub_features"`
		} `yaml:"system"`

		Network struct {
			Enabled     bool `yaml:"enabled"`
			ReadOnly    bool `yaml:"readonly"` // true = only read, block wlan toggle/port-forward
			SubFeatures struct {
				WLAN           bool `yaml:"wlan"`
				GuestWLAN      bool `yaml:"guest_wlan"`
				DECT           bool `yaml:"dect"`
				Mesh           bool `yaml:"mesh"`
				Hosts          bool `yaml:"hosts"`
				WakeOnLAN      bool `yaml:"wake_on_lan"`
				PortForwarding bool `yaml:"port_forwarding"`
			} `yaml:"sub_features"`
		} `yaml:"network"`

		Telephony struct {
			Enabled     bool `yaml:"enabled"`
			ReadOnly    bool `yaml:"readonly"` // true = only read lists, block deflection/phonebook changes
			SubFeatures struct {
				CallLists      bool `yaml:"call_lists"`
				Phonebooks     bool `yaml:"phonebooks"`
				CallDeflection bool `yaml:"call_deflection"`
				TAM            bool `yaml:"tam"`
			} `yaml:"sub_features"`
			Polling struct {
				Enabled             bool `yaml:"enabled"`
				IntervalSeconds     int  `yaml:"interval_seconds"`       // default: 60
				DedupWindowMinutes  int  `yaml:"dedup_window_minutes"`   // default: 5 – ignore duplicate events within this window
				MaxCallbacksPerHour int  `yaml:"max_callbacks_per_hour"` // default: 20 – rate limit LLM callbacks
			} `yaml:"polling"`
		} `yaml:"telephony"`

		SmartHome struct {
			Enabled     bool `yaml:"enabled"`
			ReadOnly    bool `yaml:"readonly"` // true = only device status, block switch/temp/color changes
			SubFeatures struct {
				Devices   bool `yaml:"devices"`
				Switches  bool `yaml:"switches"`
				Heating   bool `yaml:"heating"`
				Blinds    bool `yaml:"blinds"`
				Lamps     bool `yaml:"lamps"`
				Templates bool `yaml:"templates"`
			} `yaml:"sub_features"`
		} `yaml:"smart_home"`

		Storage struct {
			Enabled     bool `yaml:"enabled"`
			ReadOnly    bool `yaml:"readonly"` // true = only info, block FTP toggle/share changes
			SubFeatures struct {
				NAS         bool `yaml:"nas"`
				FTP         bool `yaml:"ftp"`
				USBDevices  bool `yaml:"usb_devices"`
				MediaServer bool `yaml:"media_server"`
			} `yaml:"sub_features"`
		} `yaml:"storage"`

		TV struct {
			Enabled     bool `yaml:"enabled"`  // Cable-only: DVB-C channel list & stream URLs
			ReadOnly    bool `yaml:"readonly"` // true = read-only access (TV is read-only by nature)
			SubFeatures struct {
				ChannelList bool `yaml:"channel_list"`
				StreamURLs  bool `yaml:"stream_urls"`
			} `yaml:"sub_features"`
		} `yaml:"tv"`
	} `yaml:"fritzbox"`
	Telnyx struct {
		Enabled             bool     `yaml:"enabled"`
		ReadOnly            bool     `yaml:"readonly"`                    // true = receive only, no outbound
		APIKey              string   `yaml:"-" vault:"telnyx_api_key"`    // vault-only
		APISecret           string   `yaml:"-" vault:"telnyx_api_secret"` // legacy credential; not webhook proof
		WebhookPublicKey    string   `yaml:"webhook_public_key"`          // account Ed25519 public key, base64
		PhoneNumber         string   `yaml:"phone_number"`                // primary Telnyx number (E.164)
		MessagingProfileID  string   `yaml:"messaging_profile_id"`        // Telnyx messaging profile
		ConnectionID        string   `yaml:"connection_id"`               // SIP connection ID for voice calls
		WebhookPath         string   `yaml:"webhook_path"`                // default: /api/telnyx/webhook
		OwnerNumber         string   `yaml:"owner_number"`
		AllowedNumbers      []string `yaml:"allowed_numbers"`      // E.164 whitelist for inbound/outbound; empty = deny all
		MaxConcurrentCalls  int      `yaml:"max_concurrent_calls"` // default: 3
		MaxSMSPerMinute     int      `yaml:"max_sms_per_minute"`   // rate limit, default: 10
		VoiceLanguage       string   `yaml:"voice_language"`       // BCP-47, default: en
		VoiceGender         string   `yaml:"voice_gender"`         // male/female, default: female
		RecordCalls         bool     `yaml:"record_calls"`         // auto-record all calls
		TranscribeVoicemail bool     `yaml:"transcribe_voicemail"` // auto-transcribe via LLM
		RelayToAgent        bool     `yaml:"relay_to_agent"`       // forward incoming SMS to agent loop
		CallTimeout         int      `yaml:"call_timeout"`         // max call duration seconds, default: 300
	} `yaml:"telnyx"`
	MeshCentral struct {
		Enabled           bool     `yaml:"enabled"`
		ReadOnly          bool     `yaml:"readonly"`            // true = only list operations, block wake/power/run_command
		AllowPowerActions bool     `yaml:"allow_power_actions"` // wake and power actions; default false, grandfathered on for existing enabled writable configs
		BlockedOperations []string `yaml:"blocked_operations"`  // explicit operation deny-list (case-insensitive)
		URL               string   `yaml:"url"`
		Username          string   `yaml:"username"`
		Password          string   `yaml:"-" vault:"password" json:"-"`    // vault-only
		LoginToken        string   `yaml:"-" vault:"login_token" json:"-"` // vault-only
		Insecure          bool     `yaml:"insecure"`                       // skip TLS certificate verification (default: false)
		CAFile            string   `yaml:"ca_file"`                        // PEM CA for the MeshCentral certificate; ignored when insecure is true
	} `yaml:"meshcentral"`
	Docker struct {
		Enabled         bool   `yaml:"enabled"`
		ReadOnly        bool   `yaml:"readonly"`          // true = only list/inspect/logs/stats, block create/start/stop/remove/exec
		Host            string `yaml:"host"`              // e.g. unix:///var/run/docker.sock, npipe:////./pipe/docker_engine, or tcp://localhost:2375
		AllowHostAccess bool   `yaml:"allow_host_access"` // agent docker compose up/create/build may use host paths outside the workspace, docker.sock, devices, privileged mode, host namespaces, cap_add and unconfined security_opt; configs written before this key existed load as true, fresh installs get false
	} `yaml:"docker"`
	PackageManager PackageManagerConfig `yaml:"package_manager"`
	CoAgents       struct {
		Enabled             bool `yaml:"enabled"`
		MaxConcurrent       int  `yaml:"max_concurrent"`
		BudgetQuotaPercent  int  `yaml:"budget_quota_percent"`     // share of daily budget reserved for co-agents (0 = disabled)
		MaxContextHints     int  `yaml:"max_context_hints"`        // maximum number of context_hints accepted per request
		MaxContextHintChars int  `yaml:"max_context_hint_chars"`   // maximum characters per context hint
		MaxResultBytes      int  `yaml:"max_result_bytes"`         // truncate co-agent result after this many bytes
		QueueWhenBusy       bool `yaml:"queue_when_busy"`          // queue co-agents instead of rejecting when all slots are occupied
		CleanupIntervalMins int  `yaml:"cleanup_interval_minutes"` // registry cleanup tick interval (default: 10)
		CleanupMaxAgeMins   int  `yaml:"cleanup_max_age_minutes"`  // finished co-agent retention before cleanup (default: 30)
		LLM                 struct {
			Provider     string `yaml:"provider"`          // provider entry ID
			ProviderType string `yaml:"-"       json:"-"`  // resolved
			BaseURL      string `yaml:"-"       json:"-"`  // resolved
			APIKey       string `yaml:"-"       json:"-"`  // resolved
			Model        string `yaml:"-"       json:"-"`  // resolved
			LegacyURL    string `yaml:"base_url" json:"-"` // legacy/compat
			LegacyAPIKey string `yaml:"api_key"  json:"-"` // legacy/compat
			LegacyModel  string `yaml:"model"    json:"-"` // legacy/compat
		} `yaml:"llm"`
		CircuitBreaker struct {
			MaxToolCalls   int `yaml:"max_tool_calls"`
			TimeoutSeconds int `yaml:"timeout_seconds"`
			MaxTokens      int `yaml:"max_tokens"`
		} `yaml:"circuit_breaker"`
		RetryPolicy struct {
			MaxRetries             int      `yaml:"max_retries"`              // retries for transient co-agent LLM failures (default: 1)
			RetryDelaySeconds      int      `yaml:"retry_delay_seconds"`      // base delay between retries (default: 5)
			RetryableErrorPatterns []string `yaml:"retryable_error_patterns"` // lower-cased substrings treated as transient
		} `yaml:"retry_policy"`
		Specialists struct {
			Researcher SpecialistConfig `yaml:"researcher"`
			Coder      SpecialistConfig `yaml:"coder"`
			Designer   SpecialistConfig `yaml:"designer"`
			Security   SpecialistConfig `yaml:"security"`
			Writer     SpecialistConfig `yaml:"writer"`
		} `yaml:"specialists"`
	} `yaml:"co_agents"`
	A2A struct {
		Server struct {
			Enabled           bool   `yaml:"enabled"`
			Port              int    `yaml:"port"`               // 0 = use main server port (shared mux), >0 = dedicated A2A port
			BasePath          string `yaml:"base_path"`          // URL prefix for A2A endpoints (default: "/a2a")
			AgentName         string `yaml:"agent_name"`         // name in Agent Card
			AgentDescription  string `yaml:"agent_description"`  // description in Agent Card
			AgentVersion      string `yaml:"agent_version"`      // version in Agent Card
			AgentURL          string `yaml:"agent_url"`          // public URL override for Agent Card (auto-detected if empty)
			Streaming         bool   `yaml:"streaming"`          // enable SSE streaming support
			PushNotifications bool   `yaml:"push_notifications"` // enable push notification support
			Bindings          struct {
				REST     bool `yaml:"rest"`      // enable REST (HTTP+JSON) binding
				JSONRPC  bool `yaml:"json_rpc"`  // enable JSON-RPC 2.0 binding
				GRPC     bool `yaml:"grpc"`      // enable gRPC binding
				GRPCPort int  `yaml:"grpc_port"` // separate port for gRPC (default: 50051)
			} `yaml:"bindings"`
			Skills []A2ASkill `yaml:"skills"` // skills advertised in Agent Card
		} `yaml:"server"`
		Client struct {
			Enabled      bool             `yaml:"enabled"`
			RemoteAgents []A2ARemoteAgent `yaml:"remote_agents"` // configured remote A2A agents
		} `yaml:"client"`
		Auth struct {
			APIKeyEnabled bool   `yaml:"api_key_enabled"`             // enable API Key authentication
			APIKey        string `yaml:"-" vault:"a2a_api_key"`       // API Key (vault-only)
			BearerEnabled bool   `yaml:"bearer_enabled"`              // enable Bearer token authentication
			BearerSecret  string `yaml:"-" vault:"a2a_bearer_secret"` // Bearer token secret (vault-only)
		} `yaml:"auth"`
		LLM struct {
			Provider     string `yaml:"provider"`          // references ProviderEntry ID (empty = use main LLM)
			ProviderType string `yaml:"-" json:"-"`        // resolved: provider type
			BaseURL      string `yaml:"-" json:"-"`        // resolved from provider entry
			APIKey       string `yaml:"-" json:"-"`        // resolved from provider entry
			Model        string `yaml:"-" json:"-"`        // resolved from provider entry
			LegacyURL    string `yaml:"base_url" json:"-"` // legacy/compat
			LegacyAPIKey string `yaml:"api_key"  json:"-"` // legacy/compat
			LegacyModel  string `yaml:"model"    json:"-"` // legacy/compat
		} `yaml:"llm"`
	} `yaml:"a2a"`
	Budget struct {
		Enabled          bool           `yaml:"enabled"`
		DailyLimitUSD    float64        `yaml:"daily_limit_usd"`
		Enforcement      string         `yaml:"enforcement"` // "warn" | "partial" | "full"
		ResetHour        int            `yaml:"reset_hour"`
		WarningThreshold float64        `yaml:"warning_threshold"` // 0.0–1.0
		Models           []ModelCost    `yaml:"models"`
		DefaultCost      ModelCostRates `yaml:"default_cost"`
	} `yaml:"budget"`
	WebDAV struct {
		ShowInFileManager bool   `yaml:"show_in_filemanager"`
		Enabled           bool   `yaml:"enabled"`
		ReadOnly          bool   `yaml:"readonly"`  // true = only list/read/info, block write/delete/move/mkdir
		AuthType          string `yaml:"auth_type"` // basic | bearer
		URL               string `yaml:"url"`       // e.g. https://cloud.example.com/remote.php/dav/files/user/
		Username          string `yaml:"username"`
		Password          string `yaml:"-" json:"-"`
		Token             string `yaml:"-" json:"-"`
	} `yaml:"webdav"`
	Koofr struct {
		ShowInFileManager bool   `yaml:"show_in_filemanager"`
		Enabled           bool   `yaml:"enabled"`
		ReadOnly          bool   `yaml:"readonly"` // true = only list/read, block write/delete/move
		Username          string `yaml:"username"`
		AppPassword       string `yaml:"-" json:"-"`
		BaseURL           string `yaml:"base_url"` // default: https://app.koofr.net
	} `yaml:"koofr"`
	S3 struct {
		Provider     string `yaml:"provider"`
		Enabled      bool   `yaml:"enabled"`
		ReadOnly     bool   `yaml:"readonly"`             // true = only list/download, block upload/delete/copy/move
		Endpoint     string `yaml:"endpoint"`             // e.g. https://s3.amazonaws.com or http://minio.local:9000
		Region       string `yaml:"region"`               // e.g. us-east-1
		Bucket       string `yaml:"bucket"`               // default bucket name (optional, can pass per-call)
		UsePathStyle bool   `yaml:"use_path_style"`       // true for MinIO / S3-compatible (path-style vs virtual-hosted)
		Insecure     bool   `yaml:"insecure"`             // allow HTTP (non-TLS) endpoints
		AccessKey    string `yaml:"-" vault:"access_key"` // S3 Access Key ID (vault: s3_access_key)
		SecretKey    string `yaml:"-" vault:"secret_key"` // S3 Secret Access Key (vault: s3_secret_key)
	} `yaml:"s3"`
	PaperlessNGX struct {
		Enabled     bool   `yaml:"enabled"`
		AllowDelete bool   `yaml:"allow_delete"`
		ReadOnly    bool   `yaml:"readonly"` // true = only search/get/download/list, block upload/update/delete
		URL         string `yaml:"url"`      // e.g. https://paperless.example.com
		APIToken    string `yaml:"-" json:"-"`
	} `yaml:"paperless_ngx"`
	TTS struct {
		Provider            string `yaml:"provider"`              // Phonon, sanoTTS, Google, cloud speech providers, Piper, Supertonic, or s2s
		Language            string `yaml:"language"`              // BCP-47 language; "auto" follows the user language
		CacheRetentionHours int    `yaml:"cache_retention_hours"` // remove cached TTS files older than this many hours (0 disables age-based cleanup)
		CacheMaxFiles       int    `yaml:"cache_max_files"`       // max cached TTS files to retain (0 disables count-based cleanup)
		Phonon              struct {
			VoiceID string `yaml:"voice_id"` // empty selects a bundled voice by language and persona
		} `yaml:"phonon"`
		ElevenLabs struct {
			APIKey  string `yaml:"-" vault:"api_key"` // vault-only
			VoiceID string `yaml:"voice_id"`          // default voice ID
			ModelID string `yaml:"model_id"`          // e.g. "eleven_multilingual_v2"
		} `yaml:"elevenlabs"`
		MiniMax struct {
			APIKey  string  `yaml:"-" vault:"api_key"` // vault-only
			VoiceID string  `yaml:"voice_id"`          // e.g. "English_expressive_narrator"
			ModelID string  `yaml:"model_id"`          // "speech-2.8-hd" or "speech-2.8-turbo"
			Speed   float64 `yaml:"speed"`             // 0.5–2.0; 0 means default (1.0)
		} `yaml:"minimax"`
		Mistral struct {
			APIKey  string `yaml:"-" vault:"api_key"` // vault-only
			VoiceID string `yaml:"voice_id"`          // preset or custom Mistral voice ID
			ModelID string `yaml:"model_id"`          // e.g. "voxtral-mini-tts-2603"
		} `yaml:"mistral"`
		XAI      TTSVoiceProviderConfig `yaml:"xai"`
		OpenAI   TTSModelProviderConfig `yaml:"openai"`
		StepFun  TTSModelProviderConfig `yaml:"stepfun"`
		Resemble TTSVoiceProviderConfig `yaml:"resemble"`
		Piper    struct {
			Enabled       bool   `yaml:"enabled"`        // auto-manage a Piper TTS container
			Voice         string `yaml:"voice"`          // e.g. "de_DE-thorsten-high"
			SpeakerID     int    `yaml:"speaker_id"`     // multi-speaker model speaker index
			ContainerPort int    `yaml:"container_port"` // host port mapped to container 10200 (default 10200)
			DataPath      string `yaml:"data_path"`      // voice model storage directory (default "data/piper")
			Image         string `yaml:"image"`          // Docker image (default "rhasspy/wyoming-piper:latest")
		} `yaml:"piper"`
		Supertonic struct {
			AutoStart      bool    `yaml:"auto_start"`      // auto-manage a Supertonic HTTP sidecar
			URL            string  `yaml:"url"`             // local HTTP API URL (default "http://127.0.0.1:7788")
			ContainerName  string  `yaml:"container_name"`  // managed Docker container name
			Image          string  `yaml:"image"`           // Docker image for the sidecar
			ContainerPort  int     `yaml:"container_port"`  // host port mapped to container 7788
			DataPath       string  `yaml:"data_path"`       // cache/style persistence directory
			Model          string  `yaml:"model"`           // e.g. "supertonic-3"
			Voice          string  `yaml:"voice"`           // style/voice name, e.g. "M1"
			Speed          float64 `yaml:"speed"`           // 0.7-2.0; 0 means default (1.0)
			Steps          int     `yaml:"steps"`           // diffusion steps; 0 means default (8)
			ResponseFormat string  `yaml:"response_format"` // wav, flac, or ogg
		} `yaml:"supertonic"`
	} `yaml:"tts"`
	MediaRegistry struct {
		Enabled bool `yaml:"enabled"`
	} `yaml:"media_registry"`
	Chromecast struct {
		Enabled            bool     `yaml:"enabled"`
		TTSPort            int      `yaml:"tts_port"`
		MediaHostAllowlist []string `yaml:"media_host_allowlist"`
		AdvertiseHost      string   `yaml:"advertise_host"` // LAN host Cast devices use for AuraGo media; empty picks one and never publishes loopback
		ReadOnly           bool     `yaml:"read_only"`      // blocks playback changes; discover and status stay available
	} `yaml:"chromecast"`
	MeshCore      meshcore.Config     `yaml:"meshcore" json:"meshcore"`
	Bluetooth     BluetoothConfig     `yaml:"bluetooth" json:"bluetooth"`
	NetworkShares NetworkSharesConfig `yaml:"network_shares" json:"network_shares"`
	Homepage      struct {
		Enabled                  bool `yaml:"enabled"`
		AllowDeploy              bool `yaml:"allow_deploy"`
		AllowContainerManagement bool `yaml:"allow_container_management"`
		AllowLocalServer         bool `yaml:"allow_local_server"` // Danger Zone: allow Python HTTP server fallback when Docker unavailable
		// AllowTemporaryTokenBudgetOverflow temporarily scales the system prompt token budget
		// for homepage action chains relative to the increased homepage circuit breaker steps.
		AllowTemporaryTokenBudgetOverflow bool   `yaml:"allow_temporary_token_budget_overflow"`
		DeployHost                        string `yaml:"deploy_host"`
		DeployPort                        int    `yaml:"deploy_port"`
		DeployUser                        string `yaml:"deploy_user"`
		DeployPassword                    string `yaml:"-" json:"-"` // vault-only
		DeployKey                         string `yaml:"-" json:"-"` // vault-only (SSH private key)
		DeployPath                        string `yaml:"deploy_path"`
		DeployMethod                      string `yaml:"deploy_method"` // "sftp" or "scp"
		WebServerEnabled                  bool   `yaml:"webserver_enabled"`
		WebServerPort                     int    `yaml:"webserver_port"`
		WebServerDomain                   string `yaml:"webserver_domain"`
		WebServerInternalOnly             bool   `yaml:"webserver_internal_only"` // bind on 127.0.0.1 only
		WorkspacePath                     string `yaml:"workspace_path"`
		// CircuitBreakerMaxCalls setzt ein eigenes Tool-Call-Limit wenn Homepage aktiv ist.
		// Gilt temporär ab dem ersten Homepage-Aufruf bis zum Ende der Aktionskette. (Standard: 35)
		CircuitBreakerMaxCalls int `yaml:"circuit_breaker_max_calls"`
	} `yaml:"homepage"`
	Notifications struct {
		Ntfy struct {
			Enabled bool   `yaml:"enabled"`
			URL     string `yaml:"url"`             // e.g. "https://ntfy.sh" or self-hosted
			Topic   string `yaml:"topic"`           // e.g. "aurago"
			Token   string `yaml:"-" vault:"token"` // auth token (vault-only)
		} `yaml:"ntfy"`
		Pushover struct {
			Enabled  bool   `yaml:"enabled"`
			UserKey  string `yaml:"-" vault:"user_key"`  // from vault
			AppToken string `yaml:"-" vault:"app_token"` // from vault
		} `yaml:"pushover"`
	} `yaml:"notifications"`
	Auth struct {
		Enabled                    bool           `yaml:"enabled"`                      // enable login page protection
		AllowUnauthenticatedRemote bool           `yaml:"allow_unauthenticated_remote"` // explicit unsafe remote exposure without login
		PasswordHash               string         `yaml:"-" vault:"password_hash"`      // bcrypt hash (vault-only)
		SessionSecret              string         `yaml:"-" vault:"session_secret"`     // HMAC key for session cookies (vault-only)
		SessionTimeoutHours        int            `yaml:"session_timeout_hours"`        // how long a session stays valid (default 24h)
		RequireOriginHeader        bool           `yaml:"require_origin_header"`        // require Origin on authenticated state-changing requests
		TOTPSecret                 string         `yaml:"-" vault:"totp_secret"`        // base32 TOTP secret for 2FA (vault-only)
		TOTPEnabled                bool           `yaml:"totp_enabled"`                 // whether TOTP 2FA is active
		WebAuthn                   WebAuthnConfig `yaml:"webauthn"`
		MaxLoginAttempts           int            `yaml:"max_login_attempts"` // failed attempts before lockout (default 5)
		LockoutMinutes             int            `yaml:"lockout_minutes"`    // lockout duration in minutes (default 15)
	} `yaml:"auth"`
	WebConfig struct {
		Enabled bool `yaml:"enabled"` // false = /config endpoint disabled for security
	} `yaml:"web_config"`
	VirusTotal struct {
		Enabled bool   `yaml:"enabled"`
		APIKey  string `yaml:"-" vault:"api_key"` // vault-only
	} `yaml:"virustotal"`
	GolangciLint struct {
		Enabled bool `yaml:"enabled"` // enable the golangci_lint agent tool
	} `yaml:"golangci_lint"`
	BraveSearch struct {
		Enabled bool   `yaml:"enabled"`
		APIKey  string `yaml:"-" vault:"api_key"` // Brave Search Subscription Token (vault-only)
		Country string `yaml:"country"`           // default country filter (e.g. "DE", "US"; empty = global)
		Lang    string `yaml:"lang"`              // default search language (e.g. "de", "en"; empty = API default)
	} `yaml:"brave_search"`
	Webhooks struct {
		Enabled        bool              `yaml:"enabled"`
		ReadOnly       bool              `yaml:"readonly"`         // true = only list/get/logs, block create/update/delete
		MaxPayloadSize int               `yaml:"max_payload_size"` // max body bytes per request (default 65536)
		RateLimit      int               `yaml:"rate_limit"`       // max requests per minute per token (0 = unlimited)
		Outgoing       []OutgoingWebhook `yaml:"outgoing"`         // configured outgoing webhooks for the agent
	} `yaml:"webhooks"`
	Proxmox struct {
		Enabled          bool   `yaml:"enabled"`
		ReadOnly         bool   `yaml:"readonly"`          // true = only list/status, block start/stop/reboot/suspend/snapshot
		AllowDestructive bool   `yaml:"allow_destructive"` // allow stop/shutdown/reboot/suspend/reset actions
		URL              string `yaml:"url"`               // e.g. "https://pve.example.com:8006"
		TokenID          string `yaml:"token_id"`          // e.g. "user@pam!tokenname"
		Secret           string `yaml:"-" vault:"secret"`  // API token secret (from vault)
		Node             string `yaml:"node"`              // default node name (e.g. "pve")
		Insecure         bool   `yaml:"insecure"`          // skip TLS verification for self-signed certs
	} `yaml:"proxmox"`
	Frigate struct {
		Enabled         bool   `yaml:"enabled"`
		ReadOnly        bool   `yaml:"readonly"`            // true blocks operations outside the Frigate read allow-list; store_media stays independent
		URL             string `yaml:"url"`                 // e.g. "https://frigate.local:8971"
		APIToken        string `yaml:"-" vault:"api_token"` // Bearer token (vault-only)
		InternalPort    bool   `yaml:"internal_port"`       // true = use :5000 unauthenticated (Docker-internal only)
		Insecure        bool   `yaml:"insecure"`            // skip TLS verification
		DefaultCamera   string `yaml:"default_camera"`      // default camera name for queries
		EventRelay      bool   `yaml:"event_relay"`         // relay frigate/events via MQTT to agent
		ReviewRelay     bool   `yaml:"review_relay"`        // relay frigate/reviews via MQTT to agent
		StoreMedia      bool   `yaml:"store_media"`         // auto-store snapshots in media registry
		MQTTTopicPrefix string `yaml:"mqtt_topic_prefix"`   // default: "frigate"
	} `yaml:"frigate"`
	RuView            RuViewConfig            `yaml:"ruview" json:"ruview"`
	Go2RTC            Go2RTCConfig            `yaml:"go2rtc" json:"go2rtc"`
	RTLSDR            RTLSDRConfig            `yaml:"rtl_sdr" json:"rtl_sdr"`
	LocalLLM          LocalLLMConfig          `yaml:"local_llm" json:"local_llm"`
	Decisions         DecisionsConfig         `yaml:"decisions" json:"decisions"`
	DecisionConsumers DecisionConsumersConfig `yaml:"decision_consumers" json:"decision_consumers"`
	LocalWikipedia    LocalWikipediaConfig    `yaml:"local_wikipedia" json:"local_wikipedia"`
	RetroGames        RetroGamesConfig        `yaml:"retro_games" json:"retro_games"`
	Unkernel          UnkernelConfig          `yaml:"unkernel" json:"unkernel"`
	ThreeDPrinters    ThreeDPrintersConfig    `yaml:"three_d_printers"`
	Ollama            struct {
		Enabled         bool   `yaml:"enabled"`
		ReadOnly        bool   `yaml:"readonly"` // true = only list/show/running, block pull/delete/copy
		URL             string `yaml:"url"`      // e.g. "http://localhost:11434"
		ManagedInstance struct {
			Enabled       bool     `yaml:"enabled"`        // auto-manage an Ollama Docker container
			ContainerPort int      `yaml:"container_port"` // host port for the managed container (default: 11434)
			UseHostGPU    bool     `yaml:"use_host_gpu"`   // pass GPU devices into the container (Linux only)
			GPUBackend    string   `yaml:"gpu_backend"`    // "auto", "nvidia", "amd", "intel", "vulkan" (default: "auto")
			DefaultModels []string `yaml:"default_models"` // models to auto-pull after container start
			MemoryLimit   string   `yaml:"memory_limit"`   // Docker memory limit, e.g. "8g" (empty = unlimited)
			VolumePath    string   `yaml:"volume_path"`    // host path for /root/.ollama; empty uses named volume aurago_ollama_managed_models
		} `yaml:"managed_instance"`
	} `yaml:"ollama"`
	RocketChat struct {
		Enabled      bool     `yaml:"enabled"`
		URL          string   `yaml:"url"`                  // e.g. "https://chat.example.com"
		UserID       string   `yaml:"user_id"`              // bot user ID
		AuthToken    string   `yaml:"-" vault:"auth_token"` // auth token (vault-only)
		Channel      string   `yaml:"channel"`              // default channel to listen on
		Alias        string   `yaml:"alias"`                // display name
		AllowedUsers []string `yaml:"allowed_users"`        // allowed user IDs or usernames; empty = deny all
		// AllowOperatorCommands permits operator slash commands (/sudopwd, /addssh, /restart,
		// /personality, /debug, /voice) from the shared channel (default false).
		AllowOperatorCommands bool `yaml:"allow_operator_commands"`
	} `yaml:"rocketchat"`
	Tailscale struct {
		Enabled  bool   `yaml:"enabled"`
		ReadOnly bool   `yaml:"readonly"`                   // true = only list/status/dns, block enable/disable routes
		APIKey   string `yaml:"-" json:"-" vault:"api_key"` // Tailscale API key (vault-only)
		Tailnet  string `yaml:"tailnet"`                    // Tailnet name, e.g. "example.com" or "-" for default
		TsNet    struct {
			Enabled            bool   `yaml:"enabled"`              // enable tsnet embedded Tailscale node (independent of API integration)
			Hostname           string `yaml:"hostname"`             // MagicDNS hostname, e.g. "aurago" → aurago.tailnet-name.ts.net
			StateDir           string `yaml:"state_dir"`            // persistent state directory (default: data/tsnet)
			ServeHTTP          bool   `yaml:"serve_http"`           // expose AuraGo's web UI over the tailnet on 443/80
			ExposeHomepage     bool   `yaml:"expose_homepage"`      // expose the Homepage/Caddy web server over the tailnet on 8443
			ExposeSpaceAgent   bool   `yaml:"expose_space_agent"`   // expose the Space Agent HTTPS wrapper over the tailnet
			SpaceAgentHostname string `yaml:"space_agent_hostname"` // MagicDNS hostname for the dedicated Space Agent tsnet node
			ExposeManifest     bool   `yaml:"expose_manifest"`      // expose Manifest over the tailnet
			ManifestHostname   string `yaml:"manifest_hostname"`    // MagicDNS hostname for the dedicated Manifest tsnet node
			ManifestPort       int    `yaml:"manifest_port"`        // HTTPS port for Manifest exposure
			Funnel             bool   `yaml:"funnel"`               // expose AuraGo publicly via Tailscale Funnel on 443
			AllowHTTPFallback  bool   `yaml:"allow_http_fallback"`  // fall back to HTTP on :80 when HTTPS cert is unavailable (default: false)
			AuthKey            string `yaml:"-" json:"-"`           // tsnet auth key (vault-only: tailscale_tsnet_authkey)
			AuthKeyMain        string `yaml:"-" json:"-"`           // main-node override (vault-only)
			AuthKeyManifest    string `yaml:"-" json:"-"`           // Manifest-node override (vault-only)
			AuthKeySpaceAgent  string `yaml:"-" json:"-"`           // Space Agent-node override (vault-only)
		} `yaml:"tsnet"`
	} `yaml:"tailscale"`
	CloudflareTunnel struct {
		QuickProjectDir string                  `yaml:"quick_project_dir"` // registered Homepage project for temporary publication
		Enabled         bool                    `yaml:"enabled"`           // master toggle
		ReadOnly        bool                    `yaml:"readonly"`          // agent: status-only, no start/stop/route changes
		Mode            string                  `yaml:"mode"`              // "auto" (default), "docker", "native"
		AutoStart       bool                    `yaml:"auto_start"`        // start tunnel on AuraGo boot
		AuthMethod      string                  `yaml:"auth_method"`       // "token" (default), "named", "quick"
		TunnelName      string                  `yaml:"tunnel_name"`       // named tunnel: tunnel name
		AccountID       string                  `yaml:"account_id"`        // Cloudflare account ID (for API access)
		TunnelID        string                  `yaml:"tunnel_id"`         // optional: explicit tunnel UUID (used to auto-configure noTLSVerify via API)
		LoopbackPort    int                     `yaml:"loopback_port"`     // optional plain-HTTP loopback port for cloudflared on 127.0.0.1 (0=use server.port for internal jobs when HTTPS is active)
		ExposeWebUI     bool                    `yaml:"expose_web_ui"`     // auto-route AuraGo web UI through tunnel
		ExposeHomepage  bool                    `yaml:"expose_homepage"`   // auto-route homepage web server through tunnel
		CustomIngress   []CloudflareIngressRule `yaml:"custom_ingress"`    // additional ingress rules
		MetricsPort     int                     `yaml:"metrics_port"`      // cloudflared metrics (0=disabled)
		LogLevel        string                  `yaml:"log_level"`         // "info" (default), "debug", "warn", "error"
	} `yaml:"cloudflare_tunnel"`
	Ansible struct {
		Enabled          bool   `yaml:"enabled"`
		ReadOnly         bool   `yaml:"readonly"`          // true = only status/list/inventory/ping/facts, block adhoc/playbook
		Mode             string `yaml:"mode"`              // "sidecar" (default) or "local" (calls ansible CLI directly)
		URL              string `yaml:"url"`               // sidecar mode: API URL (e.g. "http://127.0.0.1:5001")
		Token            string `yaml:"-" vault:"token"`   // sidecar mode: Bearer token (vault-only)
		Timeout          int    `yaml:"timeout"`           // max seconds for playbook runs (default 300)
		PlaybooksDir     string `yaml:"playbooks_dir"`     // directory containing playbooks (local mode: path; sidecar mode: host mount)
		DefaultInventory string `yaml:"default_inventory"` // default inventory file path (local mode: path; sidecar mode: host dir mount)
		Image            string `yaml:"image"`             // sidecar mode: Docker image (default: aurago-ansible:latest)
		ContainerName    string `yaml:"container_name"`    // sidecar mode: container name (default: aurago_ansible)
		AutoBuild        bool   `yaml:"auto_build"`        // sidecar mode: build image automatically at startup if not found locally
		DockerfileDir    string `yaml:"dockerfile_dir"`    // sidecar mode: directory containing Dockerfile.ansible (default: ".")
	} `yaml:"ansible"`
	InvasionControl struct {
		Enabled  bool `yaml:"enabled"`  // enable Invasion Control sub-agent management UI
		ReadOnly bool `yaml:"readonly"` // true = only list/status, block deploy/stop/send_task/send_secret
	} `yaml:"invasion_control"`
	RemoteControl struct {
		Enabled            bool     `yaml:"enabled"`
		ReadOnly           bool     `yaml:"readonly"`              // global read-only override for all remote devices
		ConnectionMode     string   `yaml:"connection_mode"`       // "auto", "tailscale", or "manual" supervisor URL selection for personalized remote downloads
		TailscaleAddress   string   `yaml:"tailscale_address"`     // tailnet hostname/IP used when connection_mode=tailscale
		SupervisorURL      string   `yaml:"supervisor_url"`        // explicit ws(s):// URL used when connection_mode=manual
		DiscoveryPort      int      `yaml:"discovery_port"`        // UDP broadcast discovery port (default: 8092)
		MaxFileSizeMB      int      `yaml:"max_file_size_mb"`      // max file read/write size in MB (default: 50)
		AutoApprove        bool     `yaml:"auto_approve"`          // auto-approve new devices (NOT recommended)
		AllowedPaths       []string `yaml:"allowed_paths"`         // global default path whitelist for remote file and shell operations on devices without their own list; empty = devices without their own list cannot run file or shell operations
		AuditLog           bool     `yaml:"audit_log"`             // log all operations (default: true)
		SSHInsecureHostKey bool     `yaml:"ssh_insecure_host_key"` // skip SSH host key verification (disables MITM protection)
	} `yaml:"remote_control"`
	BrowserAutomation BrowserAutomationConfig `yaml:"browser_automation"`
	SpaceAgent        SpaceAgentConfig        `yaml:"space_agent"`
	Manifest          ManifestConfig          `yaml:"manifest"`
	OmniRoute         OmniRouteConfig         `yaml:"omniroute"`
	Dograh            DograhConfig            `yaml:"dograh"`
	VirtualDesktop    VirtualDesktopConfig    `yaml:"virtual_desktop"`
	GameMaker         GameMakerConfig         `yaml:"game_maker"`
	Forma             FormaConfig             `yaml:"forma" json:"forma"`
	CYDCreator        CYDCreatorConfig        `yaml:"cyd_creator" json:"cyd_creator"`
	Detective         DetectiveConfig         `yaml:"detective"`
	Newspaper         NewspaperConfig         `yaml:"newspaper"`
	Flows             FlowsConfig             `yaml:"flows"`
	VideoStudio       VideoStudioConfig       `yaml:"video_studio"`
	Storymaker        StorymakerConfig        `yaml:"storymaker" json:"storymaker"`
	SVGGenerator      SVGGeneratorConfig      `yaml:"svg_generator" json:"svg_generator"`
	ChibiSensei       ChibiSenseiConfig       `yaml:"chibi_sensei" json:"chibi_sensei"`
	AuraSaga          AuraSagaConfig          `yaml:"aura_saga" json:"aura_saga"`
	Beyond            BeyondConfig            `yaml:"beyond" json:"beyond"`
	HomeDash          HomeDashConfig          `yaml:"homedash" json:"homedash"`
	VirtualComputers  VirtualComputersConfig  `yaml:"virtual_computers"`
	SecurityProxy     struct {
		Enabled      bool   `yaml:"enabled"`
		Domain       string `yaml:"domain"`      // primary domain for TLS (e.g. "aurago.example.com")
		Email        string `yaml:"email"`       // ACME email for Let's Encrypt
		HTTPSPort    int    `yaml:"https_port"`  // external HTTPS port (default: 443)
		HTTPPort     int    `yaml:"http_port"`   // external HTTP port for ACME challenge (default: 80)
		DockerHost   string `yaml:"docker_host"` // Docker host override (empty = auto-detect)
		RateLimiting struct {
			Enabled           bool `yaml:"enabled"`
			RequestsPerSecond int  `yaml:"requests_per_second"` // default: 10
			Burst             int  `yaml:"burst"`               // default: 50
		} `yaml:"rate_limiting"`
		IPFilter struct {
			Enabled   bool     `yaml:"enabled"`
			Mode      string   `yaml:"mode"`      // "allowlist" or "blocklist" (default: "blocklist")
			Addresses []string `yaml:"addresses"` // IP addresses or CIDR ranges
		} `yaml:"ip_filter"`
		BasicAuth struct {
			Enabled  bool   `yaml:"enabled"`
			Username string `yaml:"-" json:"-"` // vault-only: proxy_basic_auth_user
			Password string `yaml:"-" json:"-"` // vault-only: proxy_basic_auth_pass (plaintext; the proxy writes only its bcrypt hash)
		} `yaml:"basic_auth"`
		GeoBlocking struct {
			Enabled          bool     `yaml:"enabled"`
			AllowedCountries []string `yaml:"allowed_countries"` // ISO 3166-1 alpha-2 codes
		} `yaml:"geo_blocking"`
		AdditionalRoutes []ProxyRoute `yaml:"additional_routes"`
	} `yaml:"security_proxy"`
	EggMode struct {
		SecurityPolicyVersion int    `yaml:"security_policy_version"`
		Enabled               bool   `yaml:"enabled"`         // true = this instance is a worker egg
		MasterURL             string `yaml:"master_url"`      // WebSocket URL of the master (ws[s]://host:port/api/invasion/ws)
		SharedKey             string `yaml:"-" json:"-"`      // vault-only: egg_shared_key (hex-encoded AES-256 shared key)
		EggID                 string `yaml:"egg_id"`          // UUID of this egg record on master
		NestID                string `yaml:"nest_id"`         // UUID of the nest this egg is deployed in
		TLSSkipVerify         bool   `yaml:"tls_skip_verify"` // legacy: skip TLS certificate verification (configs written by older masters)
		TLSPinSHA256          string `yaml:"tls_pin_sha256"`  // SHA-256 hex of the master's DER leaf certificate; replaces tls_skip_verify for self-signed masters
	} `yaml:"egg_mode"`

	Indexing struct {
		Enabled             bool                   `yaml:"enabled"`
		Directories         []IndexingDirectory    `yaml:"directories"`
		PollIntervalSeconds int                    `yaml:"poll_interval_seconds"` // default 60
		Extensions          []string               `yaml:"extensions"`            // default: .txt, .md, .json, .csv, .log, .yaml, .yml, .pdf, .docx, .xlsx, .pptx, .odt, .rtf
		IndexImages         bool                   `yaml:"index_images"`          // send images to Vision LLM for analysis and index results
		Chunking            IndexingChunkingConfig `yaml:"chunking" json:"chunking"`
	} `yaml:"indexing"`

	GitHub struct {
		Enabled        bool     `yaml:"enabled"`
		ReadOnly       bool     `yaml:"readonly"`        // true = only list/get/search, block create/delete/update
		AllowDelete    bool     `yaml:"allow_delete"`    // explicit opt-in for repository deletion
		Token          string   `yaml:"-" vault:"token"` // Personal Access Token (from vault)
		Owner          string   `yaml:"owner"`           // GitHub username or organisation
		DefaultPrivate bool     `yaml:"default_private"` // true = new repos are private by default
		BaseURL        string   `yaml:"base_url"`        // API base URL (default: https://api.github.com), for GitHub Enterprise
		AllowedRepos   []string `yaml:"allowed_repos"`   // repos agent may access; prefer owner/repo; bare names match owner only; empty = only agent-created repos
	} `yaml:"github"`
	Firewall struct {
		Enabled             bool   `yaml:"enabled"`
		Mode                string `yaml:"mode"`                  // "readonly" or "guard"
		PollIntervalSeconds int    `yaml:"poll_interval_seconds"` // default 60
	} `yaml:"firewall"`
	Netlify struct {
		Enabled             bool   `yaml:"enabled"`
		ReadOnly            bool   `yaml:"readonly"`              // true = only list/get, block create/update/delete/deploy
		AllowDeploy         bool   `yaml:"allow_deploy"`          // allow deploying sites
		AllowSiteManagement bool   `yaml:"allow_site_management"` // allow creating/updating/deleting sites
		AllowEnvManagement  bool   `yaml:"allow_env_management"`  // allow managing environment variables
		DefaultSiteID       string `yaml:"default_site_id"`       // default site ID for operations
		TeamSlug            string `yaml:"team_slug"`             // Netlify team/account slug
		Token               string `yaml:"-" vault:"token"`       // Personal Access Token (from vault)
	} `yaml:"netlify"`
	Treg    TregConfig `yaml:"treg"`
	HereNow struct {
		Enabled               bool   `yaml:"enabled"`
		ReadOnly              bool   `yaml:"readonly"`                // true = only list/get, block all mutations
		AllowPublish          bool   `yaml:"allow_publish"`           // allow create/update/duplicate/restore
		AllowSiteManagement   bool   `yaml:"allow_site_management"`   // allow metadata and SPA changes
		AllowAccessManagement bool   `yaml:"allow_access_management"` // allow access policy and password changes
		AllowDelete           bool   `yaml:"allow_delete"`            // allow confirmed permanent site/version deletion
		DefaultAccount        string `yaml:"default_account"`         // personal account is empty; workspace subdomain or account UUID otherwise
		APIKey                string `yaml:"-" vault:"api_key"`       // here.now API key (from vault)
	} `yaml:"here_now"`
	Vercel struct {
		Enabled                bool   `yaml:"enabled"`
		ReadOnly               bool   `yaml:"readonly"`                 // true = only list/get, block create/update/delete/deploy
		AllowDeploy            bool   `yaml:"allow_deploy"`             // allow creating deployments and promotions
		AllowProjectManagement bool   `yaml:"allow_project_management"` // allow creating/updating projects
		AllowEnvManagement     bool   `yaml:"allow_env_management"`     // allow managing environment variables
		AllowDomainManagement  bool   `yaml:"allow_domain_management"`  // allow managing project domains and aliases
		DefaultProjectID       string `yaml:"default_project_id"`       // default project ID/name for operations
		TeamID                 string `yaml:"team_id"`                  // Vercel team ID for scoped API calls
		TeamSlug               string `yaml:"team_slug"`                // Vercel team slug for scoped API calls
		Token                  string `yaml:"-" vault:"token"`          // Personal Access Token (from vault)
	} `yaml:"vercel"`
	AdGuard struct {
		StoreManaged bool   `yaml:"store_managed,omitempty"`
		Enabled      bool   `yaml:"enabled"`
		ReadOnly     bool   `yaml:"readonly"` // true = only read status/stats/logs, block all mutations
		URL          string `yaml:"url"`      // e.g. http://192.168.1.1:3000
		Username     string `yaml:"username"`
		Password     string `yaml:"-" vault:"adguard_password"`
	} `yaml:"adguard"`

	MQTT struct {
		Enabled                   bool               `yaml:"enabled"`
		ReadOnly                  bool               `yaml:"readonly"` // true = only get_messages, block publish/subscribe/unsubscribe
		Broker                    string             `yaml:"broker"`   // e.g. tcp://localhost:1883, mqtts://broker:8883
		ClientID                  string             `yaml:"client_id"`
		Username                  string             `yaml:"username"`
		Password                  string             `yaml:"-" json:"-"`
		Topics                    []string           `yaml:"topics"`                      // topics to subscribe to on connect
		QoS                       int                `yaml:"qos"`                         // 0, 1, or 2
		RelayToAgent              bool               `yaml:"relay_to_agent"`              // forward incoming messages to agent
		RelayTopics               []string           `yaml:"relay_topics"`                // explicit inbound relay filters; empty pauses relays
		RelayGrants               []ActionPolicyRule `yaml:"relay_grants"`                // mandatory per-action grants for MQTT and Frigate relays
		AllowUnauthenticatedRelay bool               `yaml:"allow_unauthenticated_relay"` // permit agent triggers without complete broker credentials
		AllowUntrustedTransport   bool               `yaml:"allow_untrusted_transport"`   // independently permit plaintext or skipped certificate verification
		ConnectTimeout            int                `yaml:"connect_timeout"`             // connection timeout in seconds (default: 15)
		CleanSession              *bool              `yaml:"clean_session,omitempty"`
		TriggerMinIntervalSeconds int                `yaml:"trigger_min_interval_seconds"` // minimum seconds between MQTT-triggered mission starts (0 = disabled)
		TLS                       MQTTTLS            `yaml:"tls"`
		Buffer                    MQTTBuffer         `yaml:"buffer"`
		Availability              MQTTAvailability   `yaml:"availability"`
	} `yaml:"mqtt"`

	Cyd struct {
		Enabled           bool `yaml:"enabled"`
		PollSeconds       int  `yaml:"poll_seconds"`
		OverlayTTLSeconds int  `yaml:"overlay_ttl_seconds"`
		AllowAgentControl bool `yaml:"allow_agent_control"`
		MQTTMirror        bool `yaml:"mqtt_mirror"`
	} `yaml:"cyd"`

	MCP struct {
		Enabled               bool                     `yaml:"enabled"`
		Servers               []MCPServer              `yaml:"servers"`
		Secrets               []MCPSecret              `yaml:"secrets"`
		PreferredCapabilities MCPPreferredCapabilities `yaml:"preferred_capabilities"`
	} `yaml:"mcp"`
	Tools struct {
		Memory struct {
			Enabled           bool                          `yaml:"enabled"`  // default true; disable to block manage_memory/core_memory
			ReadOnly          bool                          `yaml:"readonly"` // true = only read/query, block store/delete/save_core/delete_core
			OnDemandRetrieval MemoryOnDemandRetrievalConfig `yaml:"ondemand_retrieval"`
		} `yaml:"memory"`
		KnowledgeGraph struct {
			Enabled                         bool     `yaml:"enabled"`                              // default true; disable to block knowledge_graph
			ReadOnly                        bool     `yaml:"readonly"`                             // true = only query/search, block add/delete/optimize pruning
			AutoExtraction                  bool     `yaml:"auto_extraction"`                      // nightly batch entity extraction from conversations
			PromptInjection                 bool     `yaml:"prompt_injection"`                     // inject relevant KG context into system prompt
			MaxPromptNodes                  int      `yaml:"max_prompt_nodes"`                     // max nodes to inject into prompt (default 5)
			MaxPromptChars                  int      `yaml:"max_prompt_chars"`                     // max chars for KG context in prompt (default 800)
			RetrievalFusion                 bool     `yaml:"retrieval_fusion"`                     // cross-reference RAG↔KG for bidirectional enrichment (default true)
			MinSemanticSimilarity           float64  `yaml:"min_semantic_similarity"`              // minimum similarity for KG semantic search (default 0.60)
			ExcludeNodeTypes                []string `yaml:"exclude_node_types"`                   // node types excluded from semantic/prompt context (default ["activity_entity", "unknown"])
			SemanticReindexInterval         string   `yaml:"semantic_reindex_interval"`            // minimum interval between dirty-node semantic reindexes (default "5m")
			ProtectOptimizeSources          []string `yaml:"protect_optimize_sources"`             // node sources exempt from OptimizeGraph (default planner, inventory_sync, manual, file_sync, core_memory)
			ProtectIDPrefixes               []string `yaml:"protect_id_prefixes"`                  // node ID prefixes exempt from OptimizeGraph (default core_fact_, dev_, contact_)
			PendingCoMentionTTLDays         int      `yaml:"pending_co_mention_ttl_days"`          // days before pending co-mentioned_with edges are deleted (default 7)
			LowConfidenceCoMentionMinWeight int      `yaml:"low_confidence_co_mention_min_weight"` // minimum weight before auto co-mention edges are shown by default (default 2)
			HideLowConfidenceByDefault      bool     `yaml:"hide_low_confidence_by_default"`       // hide low-confidence co-mention edges unless explicitly requested
		} `yaml:"knowledge_graph"`
		SecretsVault struct {
			Enabled  bool `yaml:"enabled"`  // default true; disable to block secrets_vault
			ReadOnly bool `yaml:"readonly"` // true = only get/list, block set/delete
		} `yaml:"secrets_vault"`
		Scheduler struct {
			Enabled  bool `yaml:"enabled"`  // default true; disable to block cron_scheduler
			ReadOnly bool `yaml:"readonly"` // true = only list, block add/remove/enable/disable
		} `yaml:"scheduler"`
		Notes struct {
			Enabled  bool `yaml:"enabled"`  // default true; disable to block manage_notes
			ReadOnly bool `yaml:"readonly"` // true = only list/get, block add/update/toggle/delete
		} `yaml:"notes"`
		Missions struct {
			Enabled  bool `yaml:"enabled"`  // default true; disable to block manage_missions
			ReadOnly bool `yaml:"readonly"` // true = only list/get, block create/update/delete/run
		} `yaml:"missions"`
		StopProcess struct {
			Enabled bool `yaml:"enabled"` // default true; disable to block process kill
		} `yaml:"stop_process"`
		Inventory struct {
			Enabled bool `yaml:"enabled"` // default true; disable to block register_device/register_server
		} `yaml:"inventory"`
		MemoryMaintenance struct {
			Enabled bool `yaml:"enabled"` // default true; disable to block archive_memory/optimize_memory
		} `yaml:"memory_maintenance"`
		Journal struct {
			Enabled  bool `yaml:"enabled"`  // default true; enable manage_journal tool
			ReadOnly bool `yaml:"readonly"` // true = only list/search, block add/delete
		} `yaml:"journal"`
		WOL struct {
			Enabled bool `yaml:"enabled"` // enable wake_on_lan tool (send magic packet to devices with MAC address)
		} `yaml:"wol"`
		WebScraper struct {
			Enabled         bool   `yaml:"enabled"`                   // enable web_scraper (default false; the template writes false)
			SummaryMode     bool   `yaml:"summary_mode"`              // send scraped content to a separate LLM for summarisation before returning to agent
			SummaryProvider string `yaml:"summary_provider" json:"-"` // legacy provider entry for summarisation; helper-owned runtime prefers llm.helper_*
			// resolved fields (populated by ResolveProviders)
			SummaryBaseURL string `yaml:"-" json:"-"`
			SummaryAPIKey  string `yaml:"-" json:"-"`
			SummaryModel   string `yaml:"-" json:"-"`
		} `yaml:"web_scraper"`
		Wikipedia struct {
			SummaryMode     bool   `yaml:"summary_mode"`              // summarise Wikipedia content via a separate LLM before returning to agent
			SummaryProvider string `yaml:"summary_provider" json:"-"` // legacy provider entry for summarisation; helper-owned runtime prefers llm.helper_*
			// resolved fields (populated by ResolveProviders)
			SummaryBaseURL string `yaml:"-" json:"-"`
			SummaryAPIKey  string `yaml:"-" json:"-"`
			SummaryModel   string `yaml:"-" json:"-"`
		} `yaml:"wikipedia"`
		DDGSearch struct {
			SummaryMode     bool   `yaml:"summary_mode"`              // summarise DDG search results via a separate LLM before returning to agent
			SummaryProvider string `yaml:"summary_provider" json:"-"` // legacy provider entry for summarisation; helper-owned runtime prefers llm.helper_*
			// resolved fields (populated by ResolveProviders)
			SummaryBaseURL string `yaml:"-" json:"-"`
			SummaryAPIKey  string `yaml:"-" json:"-"`
			SummaryModel   string `yaml:"-" json:"-"`
		} `yaml:"ddg_search"`
		PDFExtractor struct {
			Enabled         bool   `yaml:"enabled"`                   // enable pdf_extractor (default true)
			SummaryMode     bool   `yaml:"summary_mode"`              // summarise extracted PDF text via a separate LLM before returning to agent
			SummaryProvider string `yaml:"summary_provider" json:"-"` // legacy provider entry for summarisation; helper-owned runtime prefers llm.helper_*
			// resolved fields (populated by ResolveProviders)
			SummaryBaseURL string `yaml:"-" json:"-"`
			SummaryAPIKey  string `yaml:"-" json:"-"`
			SummaryModel   string `yaml:"-" json:"-"`
		} `yaml:"pdf_extractor"`
		MediaConversion  MediaConversionConfig  `yaml:"media_conversion"`
		VideoDownload    VideoDownloadConfig    `yaml:"video_download"`
		SendYouTubeVideo SendYouTubeVideoConfig `yaml:"send_youtube_video"`
		DocumentCreator  DocumentCreatorConfig  `yaml:"document_creator"`
		WebCapture       struct {
			Enabled bool `yaml:"enabled"` // enable web_capture tool (screenshot/pdf via headless Chromium, default true)
		} `yaml:"web_capture"`
		BrowserAutomation struct {
			Enabled bool `yaml:"enabled"` // enable browser_automation tool (browser automation sidecar driven browser sessions)
		} `yaml:"browser_automation"`
		VirtualDesktop struct {
			Enabled bool `yaml:"enabled"` // enable virtual_desktop tool (browser desktop workspace control)
		} `yaml:"virtual_desktop"`
		VirtualComputers struct {
			Enabled bool `yaml:"enabled"` // enable virtual_computers tool (microVM control plane)
		} `yaml:"virtual_computers"`
		QRCode struct {
			Enabled  bool `yaml:"enabled"`
			ReadOnly bool `yaml:"readonly"`
		} `yaml:"qr_code"`
		OfficeDocument struct {
			Enabled  bool `yaml:"enabled"`  // enable office_document tool (agent-safe Writer document operations)
			ReadOnly bool `yaml:"readonly"` // true = only read documents, block write/patch/export
		} `yaml:"office_document"`
		OfficeWorkbook struct {
			Enabled  bool `yaml:"enabled"`  // enable office_workbook tool (agent-safe spreadsheet operations)
			ReadOnly bool `yaml:"readonly"` // true = only read/evaluate, block write/set/export
		} `yaml:"office_workbook"`
		NetworkPing struct {
			Enabled bool `yaml:"enabled"` // enable network_ping tool (ICMP echo, default true)
		} `yaml:"network_ping"`
		NetworkScan struct {
			Enabled bool `yaml:"enabled"` // enable network_scan / mdns_scan tool (mDNS/Bonjour discovery)
		} `yaml:"network_scan"`
		FormAutomation struct {
			Enabled bool `yaml:"enabled"` // enable form_automation tool (headless browser form fill/submit)
		} `yaml:"form_automation"`
		UPnPScan struct {
			Enabled bool `yaml:"enabled"` // enable upnp_scan tool (UPnP/SSDP device discovery)
		} `yaml:"upnp_scan"`
		Contacts struct {
			Enabled bool `yaml:"enabled"` // enable address_book tool (contact management)
		} `yaml:"contacts"`
		Planner struct {
			Enabled bool `yaml:"enabled"` // enable manage_appointments and manage_todos tools
		} `yaml:"planner"`
		PythonSecretInjection struct {
			Enabled bool `yaml:"enabled"` // allow Python tools to request vault secrets via vault_keys parameter
		} `yaml:"python_secret_injection"`
		PythonToolBridge struct {
			Enabled      bool     `yaml:"enabled"`       // allow Python skills to call internal AuraGo tools via loopback API (default: false)
			AllowedTools []string `yaml:"allowed_tools"` // tools skills may invoke; empty = none (must be explicitly listed)
			// AllowedSQLConnections restricts sql_query tool usage for Python skills.
			// Empty = block all SQL bridge calls (when sql_query is otherwise allowed).
			AllowedSQLConnections []string `yaml:"allowed_sql_connections"`
		} `yaml:"python_tool_bridge"`
		PythonTimeoutSeconds     int `yaml:"python_timeout_seconds"`     // foreground Python/shell execution timeout (default: 30)
		SkillTimeoutSeconds      int `yaml:"skill_timeout_seconds"`      // skill execution timeout (default: 120)
		BackgroundTimeoutSeconds int `yaml:"background_timeout_seconds"` // background Python/shell/tool execution timeout (default: 3600)
		SkillManager             struct {
			Enabled                bool     `yaml:"enabled"`                  // enable skill manager web UI and API (default: true)
			AllowUploads           bool     `yaml:"allow_uploads"`            // allow uploading new skills via web UI (default: true)
			ReadOnly               bool     `yaml:"readonly"`                 // read-only mode: list/view only (default: false)
			RequireScan            bool     `yaml:"require_scan"`             // require security scan before enabling (default: true)
			RequireSandbox         bool     `yaml:"require_sandbox"`          // require sandbox for skill execution (default: false)
			MaxUploadSizeMB        int      `yaml:"max_upload_size_mb"`       // max upload file size in MB (default: 1)
			AutoEnableClean        bool     `yaml:"auto_enable_clean"`        // auto-enable skills that pass all scans (default: false)
			ScanWithGuardian       bool     `yaml:"scan_with_guardian"`       // use LLM Guardian for code review on upload (default: false, costs tokens)
			AllowedScriptLanguages []string `yaml:"allowed_script_languages"` // allowed script languages for Agent Skills (default: ["python"])
			AllowBinaryAssets      bool     `yaml:"allow_binary_assets"`      // allow binary asset upload/download for Agent Skills (default: true)
			SkillSpector           struct {
				Enabled        bool   `yaml:"enabled"`         // enable NVIDIA SkillSpector CLI scans (default: false)
				CommandPath    string `yaml:"command_path"`    // skillspector executable path/name (default: "skillspector")
				TimeoutSeconds int    `yaml:"timeout_seconds"` // per-scan timeout in seconds (default: 60)
				MaxOutputKB    int    `yaml:"max_output_kb"`   // max JSON output captured from scanner (default: 512)
			} `yaml:"skillspector"`
		} `yaml:"skill_manager"`
		DaemonSkills struct {
			Enabled              bool    `yaml:"enabled"`                // enable daemon skill support (default: false, opt-in)
			MaxConcurrentDaemons int     `yaml:"max_concurrent_daemons"` // max simultaneous daemon processes (default: 5)
			GlobalRateLimitSecs  int     `yaml:"global_rate_limit_secs"` // minimum seconds between any two wake-ups (default: 60)
			MaxWakeUpsPerHour    int     `yaml:"max_wakeups_per_hour"`   // per-skill circuit breaker threshold (default: 6)
			MaxBudgetPerHourUSD  float64 `yaml:"max_budget_per_hour"`    // hourly wake-up cost cap in USD (default: 0.50)
		} `yaml:"daemon_skills"`
	} `yaml:"tools"`
	MissionPreparation struct {
		Enabled              bool    `yaml:"enabled"`                // enable mission preparation feature (default: false)
		Provider             string  `yaml:"provider"`               // provider entry ID; empty = use main LLM provider
		TimeoutSeconds       int     `yaml:"timeout_seconds"`        // LLM call timeout in seconds (default: 120)
		MaxEssentialTools    int     `yaml:"max_essential_tools"`    // max tools to include in preparation guide (default: 5)
		CacheExpiryHours     int     `yaml:"cache_expiry_hours"`     // prepared data cache lifetime in hours (default: 24)
		MinConfidence        float64 `yaml:"min_confidence"`         // minimum confidence to mark as prepared (default: 0.5)
		AutoPrepareScheduled bool    `yaml:"auto_prepare_scheduled"` // auto-prepare scheduled missions (default: true)
		// resolved fields (populated by ResolveProviders)
		ProviderType string `yaml:"-" json:"-"` // resolved: provider type
		BaseURL      string `yaml:"-" json:"-"` // resolved from provider entry
		APIKey       string `yaml:"-" json:"-"` // resolved from provider entry
		Model        string `yaml:"-" json:"-"` // resolved from provider entry
	} `yaml:"mission_preparation"`
	Sandbox struct {
		MemoryMB                 int               `yaml:"memory_mb"`
		CPUs                     float64           `yaml:"cpus"`
		PIDsLimit                int               `yaml:"pids_limit"`
		MaxOutputBytes           int               `yaml:"max_output_bytes"`
		Images                   map[string]string `yaml:"images"`
		Enabled                  bool              `yaml:"enabled"`
		Backend                  string            `yaml:"backend"`                     // "docker" (default), "podman"
		DockerHost               string            `yaml:"docker_host"`                 // override; empty = inherit from docker.host or auto-detect
		Image                    string            `yaml:"image"`                       // one image reference passed to llm-sandbox
		AutoInstall              bool              `yaml:"auto_install"`                // auto-install llm-sandbox Python package (default: true)
		PoolSize                 int               `yaml:"pool_size"`                   // ignored; container pooling is not implemented
		TimeoutSeconds           int               `yaml:"timeout_seconds"`             // execution timeout per run (default: 30)
		NetworkEnabled           bool              `yaml:"network_enabled"`             // false means Docker network_mode=none
		KeepAlive                bool              `yaml:"keep_alive"`                  // keep sandbox MCP server running between calls
		AllowLocalPythonFallback bool              `yaml:"allow_local_python_fallback"` // allow unsandboxed Python fallback if sandbox execution fails (default: false)
	} `yaml:"sandbox"`
	ShellSandbox struct {
		Enabled             bool `yaml:"enabled"`               // enable Landlock-based shell sandbox (default: false)
		AllowUnsafeFallback bool `yaml:"allow_unsafe_fallback"` // allow unsandboxed shell execution when Landlock is unavailable (default: false)
		MaxMemoryMB         int  `yaml:"max_memory_mb"`         // RLIMIT_AS in MiB (default: 1024)
		MaxCPUSeconds       int  `yaml:"max_cpu_seconds"`       // RLIMIT_CPU in seconds (default: 30)
		MaxProcesses        int  `yaml:"max_processes"`         // ignored; Linux counts RLIMIT_NPROC per user
		MaxFileSizeMB       int  `yaml:"max_file_size_mb"`      // RLIMIT_FSIZE in MiB (default: 100)
		AllowedPaths        []struct {
			Path     string `yaml:"path"`
			ReadOnly bool   `yaml:"readonly"`
		} `yaml:"allowed_paths"` // additional paths beyond defaults
	} `yaml:"shell_sandbox"`
	AIGateway struct {
		Enabled                 bool              `yaml:"enabled" json:"enabled"`
		AccountID               string            `yaml:"account_id" json:"account_id"`                               // Cloudflare account ID
		GatewayID               string            `yaml:"gateway_id" json:"gateway_id"`                               // AI Gateway name/slug
		HuggingFaceProviderSlug string            `yaml:"huggingface_provider_slug" json:"huggingface_provider_slug"` // preconfigured Cloudflare custom provider
		Mode                    string            `yaml:"mode" json:"mode"`                                           // "auto" (default), "openai_compatible", or "provider_native"
		LogMode                 string            `yaml:"log_mode" json:"log_mode"`                                   // "metadata_only" (default), "off", or "full"
		Metadata                map[string]string `yaml:"metadata" json:"metadata"`                                   // up to five custom metadata tags for cf-aig-metadata
		RequestTimeoutMS        int               `yaml:"request_timeout_ms" json:"request_timeout_ms"`               // cf-aig-request-timeout in milliseconds
		MaxAttempts             int               `yaml:"max_attempts" json:"max_attempts"`                           // cf-aig-max-attempts, max 5
		RetryDelayMS            int               `yaml:"retry_delay_ms" json:"retry_delay_ms"`                       // cf-aig-retry-delay in milliseconds, max 5000
		Backoff                 string            `yaml:"backoff" json:"backoff"`                                     // "constant", "linear", or "exponential"
		Token                   string            `yaml:"-" vault:"token" json:"-"`                                   // optional Cloudflare AI Gateway token (vault-only)
	} `yaml:"ai_gateway"`
	Composio    ComposioConfig    `yaml:"composio" json:"composio"`
	Manus       ManusConfig       `yaml:"manus" json:"manus"`
	HuggingFace HuggingFaceConfig `yaml:"huggingface" json:"huggingface"`
	Kaggle      KaggleConfig      `yaml:"kaggle" json:"kaggle"`
	Evomap      EvomapConfig      `yaml:"evomap" json:"evomap"`
	MCPServer   struct {
		Enabled           bool     `yaml:"enabled"`
		AllowedTools      []string `yaml:"allowed_tools"`       // tool names to expose; empty = none
		RequireAuth       bool     `yaml:"require_auth"`        // require Bearer token or session cookie
		VSCodeDebugBridge bool     `yaml:"vscode_debug_bridge"` // enable the VS Code live-debug bridge preset
	} `yaml:"mcp_server"`
	SQLConnections struct {
		Enabled              bool `yaml:"enabled"`
		ReadOnly             bool `yaml:"readonly"`         // global read-only: block all mutating queries regardless of connection permissions
		AllowManagement      bool `yaml:"allow_management"` // allow agent to create/update/delete connections (default: false)
		MaxPoolSize          int  `yaml:"max_pool_size"`
		ConnectionTimeoutSec int  `yaml:"connection_timeout_sec"`
		QueryTimeoutSec      int  `yaml:"query_timeout_sec"`
		MaxResultRows        int  `yaml:"max_result_rows"`
		// Rate limiting: minimum seconds between accesses per connection (0 = disabled)
		RateLimitWindowSec int `yaml:"rate_limit_window_sec"`
		// Idle TTL: how long to keep idle connections before evicting them (in seconds, 0 = use default)
		IdleTTLSec int `yaml:"idle_ttl_sec"`
	} `yaml:"sql_connections"`
	GoogleWorkspace struct {
		Enabled           bool   `yaml:"enabled"`
		ReadOnly          bool   `yaml:"readonly"`            // true = only read operations, block send/create/update/write
		Gmail             bool   `yaml:"gmail"`               // Gmail read access
		GmailSend         bool   `yaml:"gmail_send"`          // Gmail send (requires !readonly)
		GmailModifyLabels bool   `yaml:"gmail_modify_labels"` // Gmail label changes (default off, requires !readonly)
		Calendar          bool   `yaml:"calendar"`            // Calendar read access
		CalendarWrite     bool   `yaml:"calendar_write"`      // Calendar create/update (requires !readonly)
		Drive             bool   `yaml:"drive"`               // Drive read access
		Docs              bool   `yaml:"docs"`                // Docs read access
		DocsWrite         bool   `yaml:"docs_write"`          // Docs create/write (requires !readonly)
		Sheets            bool   `yaml:"sheets"`              // Sheets read access
		SheetsWrite       bool   `yaml:"sheets_write"`        // Sheets write (requires !readonly)
		ClientID          string `yaml:"client_id"`           // Google OAuth2 Client ID
		ClientSecret      string `yaml:"-" json:"-"`          // vault-only: google_workspace_client_secret
		AccessToken       string `yaml:"-" json:"-"`          // resolved from OAuth token in vault
		RefreshToken      string `yaml:"-" json:"-"`          // resolved from OAuth token in vault
		TokenExpiry       string `yaml:"-" json:"-"`          // resolved: RFC3339 expiry
	} `yaml:"google_workspace"`
	ImageGeneration struct {
		Enabled           bool   `yaml:"enabled"`
		Provider          string `yaml:"provider"`           // references ProviderEntry ID
		Model             string `yaml:"model"`              // default model override (empty = use provider default)
		DefaultSize       string `yaml:"default_size"`       // e.g. "1024x1024"
		DefaultQuality    string `yaml:"default_quality"`    // "standard", "hd"
		DefaultStyle      string `yaml:"default_style"`      // "natural", "vivid"
		PromptEnhancement bool   `yaml:"prompt_enhancement"` // LLM improves prompt before generation
		MaxMonthly        int    `yaml:"max_monthly"`        // 0 = unlimited
		MaxDaily          int    `yaml:"max_daily"`          // 0 = unlimited
		// resolved fields (populated by ResolveProviders)
		ProviderType  string `yaml:"-" json:"-"` // resolved: openai, openrouter, stability, ideogram, google, etc.
		BaseURL       string `yaml:"-" json:"-"` // resolved from provider entry
		APIKey        string `yaml:"-" json:"-"` // resolved from provider entry
		ResolvedModel string `yaml:"-" json:"-"` // resolved: model from provider if not overridden
	} `yaml:"image_generation"`
	MusicGeneration struct {
		Local    LocalMusicConfig `yaml:"local"`
		Enabled  bool             `yaml:"enabled"`
		Provider string           `yaml:"provider"`  // references ProviderEntry ID
		Model    string           `yaml:"model"`     // model override (empty = use provider default)
		MaxDaily int              `yaml:"max_daily"` // 0 = unlimited
		// resolved fields (populated by ResolveProviders)
		ProviderType  string `yaml:"-" json:"-"` // minimax, google, google_lyria, etc.
		BaseURL       string `yaml:"-" json:"-"` // resolved from provider entry
		APIKey        string `yaml:"-" json:"-"` // resolved from provider entry
		ResolvedModel string `yaml:"-" json:"-"` // resolved: model from provider if not overridden
	} `yaml:"music_generation"`
	VideoGeneration struct {
		Enabled                bool   `yaml:"enabled"`
		Provider               string `yaml:"provider"`                 // references ProviderEntry ID
		Model                  string `yaml:"model"`                    // model override (empty = use provider default)
		DefaultDurationSeconds int    `yaml:"default_duration_seconds"` // default clip length
		DefaultResolution      string `yaml:"default_resolution"`       // e.g. 768P, 1080P, 720p
		DefaultAspectRatio     string `yaml:"default_aspect_ratio"`     // 16:9, 9:16, 1:1
		PollIntervalSeconds    int    `yaml:"poll_interval_seconds"`    // async status polling cadence
		TimeoutSeconds         int    `yaml:"timeout_seconds"`          // maximum wait time for one generation
		MaxDaily               int    `yaml:"max_daily"`                // 0 = unlimited
		// resolved fields (populated by ResolveProviders)
		ProviderType  string `yaml:"-" json:"-"` // minimax, google, etc.
		BaseURL       string `yaml:"-" json:"-"` // resolved from provider entry
		APIKey        string `yaml:"-" json:"-"` // resolved from provider entry
		ResolvedModel string `yaml:"-" json:"-"` // resolved: model from provider if not overridden
	} `yaml:"video_generation"`
	OneDrive struct {
		Enabled          bool   `yaml:"enabled"`
		AllowPublicShare bool   `yaml:"allow_public_share"`
		ReadOnly         bool   `yaml:"readonly"`   // true = only list/read/search/quota, block upload/delete/move/copy/share/mkdir
		ClientID         string `yaml:"client_id"`  // Azure App Registration Client ID (public client for Device Code flow)
		ClientSecret     string `yaml:"-" json:"-"` // vault-only: onedrive_client_secret (optional, only for confidential apps)
		TenantID         string `yaml:"tenant_id"`  // "common" (default), "consumers", "organizations", or tenant UUID
		AccessToken      string `yaml:"-" json:"-"` // resolved from OAuth token in vault
		RefreshToken     string `yaml:"-" json:"-"` // resolved from OAuth token in vault
		TokenExpiry      string `yaml:"-" json:"-"` // resolved: RFC3339 expiry
	} `yaml:"onedrive"`

	// TrueNAS integration for ZFS storage management
	TrueNAS TrueNASConfig `yaml:"truenas"`

	// Uptime Kuma monitoring integration
	UptimeKuma    UptimeKumaConfig    `yaml:"uptime_kuma"`
	StoreLLMRelay StoreLLMRelayConfig `yaml:"store_llm_relay"`

	// Grafana observability integration
	Grafana GrafanaConfig `yaml:"grafana"`

	// Jellyfin media server integration
	Jellyfin JellyfinConfig `yaml:"jellyfin"`

	// Obsidian knowledge management via Local REST API plugin
	Obsidian ObsidianConfig `yaml:"obsidian"`

	// LDAP/Active Directory integration
	LDAP LDAPConfig `yaml:"ldap"`

	// YepAPI integration for SEO, SERP, scraping, YouTube, TikTok, Instagram, Amazon and LLM access
	YepAPI YepAPIConfig `yaml:"yepapi"`
}

// TrueNASConfig holds configuration for TrueNAS integration.
type TrueNASConfig struct {
	Enabled          bool   `yaml:"enabled"`
	ReadOnly         bool   `yaml:"readonly"`          // true = only list/read, block create/update/delete/rollback
	AllowDestructive bool   `yaml:"allow_destructive"` // allow dataset deletion, snapshot rollback, pool scrub
	Host             string `yaml:"host"`              // TrueNAS hostname or IP (e.g. "truenas.local")
	Port             int    `yaml:"port"`              // API port (default: 443)
	UseHTTPS         bool   `yaml:"use_https"`         // use HTTPS (default: true)
	APIKey           string `yaml:"-" json:"-"`        // vault-only: truenas_api_key
	InsecureSSL      bool   `yaml:"insecure_ssl"`      // skip TLS verification for self-signed certs (default: false)
	ConnectTimeout   int    `yaml:"connect_timeout"`   // connection timeout in seconds (default: 30)
	RequestTimeout   int    `yaml:"request_timeout"`   // request timeout in seconds (default: 60)
	// Default settings for new shares
	DefaultShares struct {
		SMBEnabled   bool   `yaml:"smb_enabled"`   // enable SMB by default
		NFSEnabled   bool   `yaml:"nfs_enabled"`   // enable NFS by default
		AtimeEnabled bool   `yaml:"atime_enabled"` // enable access time tracking
		Compression  string `yaml:"compression"`   // default compression: "lz4", "gzip", "zle", "off"
	} `yaml:"default_shares,omitempty"`
	// Snapshot retention policies
	SnapshotRetention struct {
		Enabled      bool `yaml:"enabled"`       // enable automatic snapshot cleanup
		DefaultDays  int  `yaml:"default_days"`  // default retention in days (0 = forever)
		MaxSnapshots int  `yaml:"max_snapshots"` // maximum snapshots per dataset (0 = unlimited)
	} `yaml:"snapshot_retention,omitempty"`
}

// StoreLLMRelayConfig selects the isolated Docker-only model relay listener.
type StoreLLMRelayConfig struct {
	Port          int    `yaml:"port"`
	DockerNetwork string `yaml:"docker_network"`
}

// UptimeKumaConfig holds configuration for the read-only Uptime Kuma metrics integration.
type UptimeKumaConfig struct {
	StoreManaged        bool   `yaml:"store_managed,omitempty"`
	Enabled             bool   `yaml:"enabled"`
	BaseURL             string `yaml:"base_url"`
	APIKey              string `yaml:"-" json:"-"`
	InsecureSSL         bool   `yaml:"insecure_ssl"`
	RequestTimeout      int    `yaml:"request_timeout"`
	PollIntervalSeconds int    `yaml:"poll_interval_seconds"`
	RelayToAgent        bool   `yaml:"relay_to_agent"`
	RelayInstruction    string `yaml:"relay_instruction"`
}

// GrafanaConfig holds configuration for the read-only Grafana integration.
type GrafanaConfig struct {
	Enabled        bool   `yaml:"enabled"`
	BaseURL        string `yaml:"base_url"`
	ReadOnly       bool   `yaml:"readonly"`
	InsecureSSL    bool   `yaml:"insecure_ssl"`
	RequestTimeout int    `yaml:"request_timeout"`
	APIKey         string `yaml:"-" json:"-"` // vault-only: grafana_api_key
}

// JellyfinConfig holds configuration for Jellyfin media server integration.
type JellyfinConfig struct {
	Enabled          bool   `yaml:"enabled"`
	ReadOnly         bool   `yaml:"readonly"`          // true = only read/list, block playback control/refresh/delete
	AllowDestructive bool   `yaml:"allow_destructive"` // allow item deletion
	Host             string `yaml:"host"`              // Jellyfin hostname or IP (e.g. "jellyfin.local")
	Port             int    `yaml:"port"`              // API port (default: 8096)
	UseHTTPS         bool   `yaml:"use_https"`         // use HTTPS (default: false)
	APIKey           string `yaml:"-" json:"-"`        // vault-only: jellyfin_api_key
	InsecureSSL      bool   `yaml:"insecure_ssl"`      // skip TLS verification for self-signed certs
	ConnectTimeout   int    `yaml:"connect_timeout"`   // connection timeout in seconds (default: 30)
	RequestTimeout   int    `yaml:"request_timeout"`   // request timeout in seconds (default: 60)
}

// UnmarshalYAML keeps backward compatibility with the legacy read_only key
// while preferring the canonical readonly key when both are present.
func (c *JellyfinConfig) UnmarshalYAML(value *yaml.Node) error {
	type rawJellyfinConfig JellyfinConfig

	var raw rawJellyfinConfig
	if err := value.Decode(&raw); err != nil {
		return err
	}

	*c = JellyfinConfig(raw)
	if yamlConfigHasKey(value, "readonly") || !yamlConfigHasKey(value, "read_only") {
		return nil
	}

	var legacy struct {
		ReadOnly bool `yaml:"read_only"`
	}
	if err := value.Decode(&legacy); err != nil {
		return err
	}
	c.ReadOnly = legacy.ReadOnly
	return nil
}

// ObsidianConfig holds configuration for Obsidian integration via Local REST API plugin.
type ObsidianConfig struct {
	Enabled          bool   `yaml:"enabled"`
	ReadOnly         bool   `yaml:"readonly"`          // true = only read/list/search, block create/update/delete
	AllowDestructive bool   `yaml:"allow_destructive"` // allow note deletion
	Host             string `yaml:"host"`              // Obsidian host (default: 127.0.0.1)
	Port             int    `yaml:"port"`              // API port (default: 27124)
	UseHTTPS         bool   `yaml:"use_https"`         // use HTTPS (default: true)
	APIKey           string `yaml:"-" json:"-"`        // vault-only: obsidian_api_key
	InsecureSSL      bool   `yaml:"insecure_ssl"`      // skip TLS verification for self-signed certs (default: true)
	ConnectTimeout   int    `yaml:"connect_timeout"`   // connection timeout in seconds (default: 10)
	RequestTimeout   int    `yaml:"request_timeout"`   // request timeout in seconds (default: 30)
}

// UnmarshalYAML keeps backward compatibility with the legacy read_only key
// while preferring the canonical readonly key when both are present.
func (c *ObsidianConfig) UnmarshalYAML(value *yaml.Node) error {
	type rawObsidianConfig ObsidianConfig

	var raw rawObsidianConfig
	if err := value.Decode(&raw); err != nil {
		return err
	}

	*c = ObsidianConfig(raw)
	if obsidianConfigHasYAMLKey(value, "readonly") || !obsidianConfigHasYAMLKey(value, "read_only") {
		return nil
	}

	var legacy struct {
		ReadOnly bool `yaml:"read_only"`
	}
	if err := value.Decode(&legacy); err != nil {
		return err
	}
	c.ReadOnly = legacy.ReadOnly
	return nil
}

func obsidianConfigHasYAMLKey(node *yaml.Node, key string) bool {
	return yamlConfigHasKey(node, key)
}

func yamlConfigHasKey(node *yaml.Node, key string) bool {
	if node == nil {
		return false
	}
	if node.Kind == yaml.DocumentNode && len(node.Content) > 0 {
		node = node.Content[0]
	}
	if node.Kind != yaml.MappingNode {
		return false
	}
	for i := 0; i+1 < len(node.Content); i += 2 {
		if node.Content[i].Value == key {
			return true
		}
	}
	return false
}

// YepAPIConfig holds settings for the YepAPI tool suite.
type YepAPIConfig struct {
	Enabled            bool                `yaml:"enabled" json:"enabled"`
	Provider           string              `yaml:"provider" json:"provider"`                         // provider entry ID (empty = auto-select first yepapi provider)
	BaseURL            string              `yaml:"base_url" json:"base_url"`                         // custom YepAPI base URL (empty = https://api.yepapi.com)
	BudgetQuotaPercent int                 `yaml:"budget_quota_percent" json:"budget_quota_percent"` // share of the daily budget reserved for YepAPI (0 = disabled)
	SEO                YepAPIServiceConfig `yaml:"seo" json:"seo"`
	SERP               YepAPIServiceConfig `yaml:"serp" json:"serp"`
	Scraping           YepAPIServiceConfig `yaml:"scraping" json:"scraping"`
	YouTube            YepAPIServiceConfig `yaml:"youtube" json:"youtube"`
	TikTok             YepAPIServiceConfig `yaml:"tiktok" json:"tiktok"`
	Instagram          YepAPIServiceConfig `yaml:"instagram" json:"instagram"`
	Amazon             YepAPIServiceConfig `yaml:"amazon" json:"amazon"`
}

// YepAPIServiceConfig holds per-service enablement for YepAPI.
type YepAPIServiceConfig struct {
	Enabled bool `yaml:"enabled" json:"enabled"`
}

// ServiceEnabled reports the label and the enablement of a native YepAPI tool
// family. The label names the settings section used in the disabled message.
func (c YepAPIConfig) ServiceEnabled(tool string) (label string, enabled bool, ok bool) {
	switch tool {
	case "yepapi_seo":
		return "SEO", c.SEO.Enabled, true
	case "yepapi_serp":
		return "SERP", c.SERP.Enabled, true
	case "yepapi_scrape":
		return "Scraping", c.Scraping.Enabled, true
	case "yepapi_youtube":
		return "YouTube", c.YouTube.Enabled, true
	case "yepapi_tiktok":
		return "TikTok", c.TikTok.Enabled, true
	case "yepapi_instagram":
		return "Instagram", c.Instagram.Enabled, true
	case "yepapi_amazon":
		return "Amazon", c.Amazon.Enabled, true
	}
	return "", false, false
}

// LDAPConfig holds configuration for LDAP/Active Directory integration.
type LDAPConfig struct {
	Enabled            bool   `yaml:"enabled"`
	ReadOnly           bool   `yaml:"readonly"`             // true = only search/authenticate, block mutations
	Host               string `yaml:"host"`                 // LDAP server hostname or IP
	Port               int    `yaml:"port"`                 // LDAPS port (default: 636) or LDAP port (default: 389)
	UseTLS             bool   `yaml:"use_tls"`              // use LDAPS (default: true)
	TLSMode            string `yaml:"tls_mode"`             // ldaps, starttls or plain; empty preserves legacy use_tls
	InsecureSkipVerify bool   `yaml:"insecure_skip_verify"` // skip TLS certificate verification (default: false)
	BaseDN             string `yaml:"base_dn"`              // base DN for searches (e.g. "dc=example,dc=com")
	BindDN             string `yaml:"bind_dn"`              // service account DN for binding
	BindPassword       string `yaml:"-" json:"-"`           // vault-only: ldap_bind_password
	UserSearchBase     string `yaml:"user_search_base"`     // subtree for user searches (default: BaseDN)
	GroupSearchBase    string `yaml:"group_search_base"`    // subtree for group searches (default: BaseDN)
	ConnectTimeout     int    `yaml:"connect_timeout"`      // connection timeout in seconds (default: 10)
	RequestTimeout     int    `yaml:"request_timeout"`      // request timeout in seconds (default: 30)
}

// A2ASkill describes a skill advertised in the A2A Agent Card.
type A2ASkill struct {
	ID          string   `yaml:"id"          json:"id"`
	Name        string   `yaml:"name"        json:"name"`
	Description string   `yaml:"description" json:"description"`
	Tags        []string `yaml:"tags"        json:"tags"`
}

// A2ARemoteAgent describes a remote A2A agent that AuraGo can connect to.
type A2ARemoteAgent struct {
	ID          string `yaml:"id"           json:"id"`
	Name        string `yaml:"name"         json:"name"`
	CardURL     string `yaml:"card_url"     json:"card_url"` // URL to fetch the Agent Card (e.g. https://host/.well-known/agent-card.json)
	APIKey      string `yaml:"-"            json:"-"`        // resolved from vault: a2a_remote_{id}_api_key
	BearerToken string `yaml:"-"            json:"-"`        // resolved from vault: a2a_remote_{id}_bearer_token
	Enabled     bool   `yaml:"enabled"      json:"enabled"`
}

// MCPServer describes one external MCP server in the config.
type MCPServer struct {
	Name                string            `yaml:"name"                    json:"name"`
	Transport           string            `yaml:"transport,omitempty"     json:"transport"`
	URL                 string            `yaml:"url,omitempty"           json:"url"`
	Headers             map[string]string `yaml:"headers,omitempty"       json:"headers"`
	Command             string            `yaml:"command"                 json:"command"`
	Args                []string          `yaml:"args"                    json:"args"`
	Env                 map[string]string `yaml:"env"                     json:"env"`
	Enabled             bool              `yaml:"enabled"                 json:"enabled"`
	Runtime             string            `yaml:"runtime,omitempty"       json:"runtime"`
	DockerImage         string            `yaml:"docker_image,omitempty"  json:"docker_image"`
	DockerCommand       string            `yaml:"docker_command,omitempty" json:"docker_command"`
	AllowLocalFallback  bool              `yaml:"allow_local_fallback,omitempty" json:"allow_local_fallback"`
	AllowPrivateNetwork bool              `yaml:"allow_private_network,omitempty" json:"allow_private_network"`
	HostWorkdir         string            `yaml:"host_workdir,omitempty"  json:"host_workdir"`
	ContainerWorkdir    string            `yaml:"container_workdir,omitempty" json:"container_workdir"`
	AllowedTools        []string          `yaml:"allowed_tools,omitempty" json:"allowed_tools"` // optional allowlist; empty = all discovered non-destructive tools
	AllowDestructive    bool              `yaml:"allow_destructive,omitempty" json:"allow_destructive"`
}

// MCPSecret stores a vault-backed MCP secret alias visible in the config UI.
type MCPSecret struct {
	Alias       string `yaml:"alias"                 json:"alias"`
	Label       string `yaml:"label,omitempty"       json:"label"`
	Description string `yaml:"description,omitempty" json:"description"`
}

// MCPPreferredToolSelection binds an AuraGo capability to a specific external MCP tool.
type MCPPreferredToolSelection struct {
	Server string `yaml:"server" json:"server"`
	Tool   string `yaml:"tool"   json:"tool"`
}

// MCPPreferredCapabilities stores user-friendly backend mappings for selected AuraGo capabilities.
type MCPPreferredCapabilities struct {
	WebSearch MCPPreferredToolSelection `yaml:"web_search" json:"web_search"`
	Vision    MCPPreferredToolSelection `yaml:"vision"     json:"vision"`
}

// ProxyRoute defines an additional reverse proxy route for the security proxy.
type ProxyRoute struct {
	Name     string `yaml:"name"     json:"name"`     // display name
	Domain   string `yaml:"domain"   json:"domain"`   // hostname to match (e.g. "grafana.example.com")
	Upstream string `yaml:"upstream" json:"upstream"` // backend URL (e.g. "http://localhost:3000")
}

// CloudflareIngressRule defines a custom ingress entry for cloudflared.
type CloudflareIngressRule struct {
	Hostname string `yaml:"hostname" json:"hostname"` // e.g. "app.example.com"
	Service  string `yaml:"service"  json:"service"`  // e.g. "http://localhost:8088"
	Path     string `yaml:"path"     json:"path"`     // optional URL path prefix
}

// ModelCost defines per-model token pricing.
type ModelCost struct {
	Name             string  `yaml:"name" json:"name"`
	InputPerMillion  float64 `yaml:"input_per_million" json:"input_per_million"`
	OutputPerMillion float64 `yaml:"output_per_million" json:"output_per_million"`
	Source           string  `yaml:"source,omitempty" json:"source,omitempty"`
	Estimated        bool    `yaml:"estimated,omitempty" json:"estimated,omitempty"`
}

// ModelCostRates defines fallback pricing for unlisted models.
type ModelCostRates struct {
	InputPerMillion  float64 `yaml:"input_per_million"`
	OutputPerMillion float64 `yaml:"output_per_million"`
}

// GetSpecialist returns a pointer to the SpecialistConfig for the given role.
// Returns nil if the role is unknown.
func (c *Config) GetSpecialist(role string) *SpecialistConfig {
	switch role {
	case "researcher":
		return &c.CoAgents.Specialists.Researcher
	case "coder":
		return &c.CoAgents.Specialists.Coder
	case "designer":
		return &c.CoAgents.Specialists.Designer
	case "security":
		return &c.CoAgents.Specialists.Security
	case "writer":
		return &c.CoAgents.Specialists.Writer
	default:
		return nil
	}
}
