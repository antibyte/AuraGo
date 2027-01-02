package desktop

import (
	"fmt"
	"regexp"
	"strings"
	"time"

	"aurago/internal/retronet"
)

const (
	SourceAgent  = "agent"
	SourceUser   = "user"
	SourceSystem = "system" // server-owned updates, e.g. Retro-Net first-contact SSH host keys

	AuraDesktopRuntime      = "aura-desktop-sdk@1"
	BuiltinRuntime          = "builtin"
	WidgetTypeCustom        = "custom"
	ShortcutTargetApp       = "app"
	ShortcutTargetDirectory = "directory"
	ShortcutTargetDashboard = "dashboard"
)

// Config describes the runtime settings needed by the desktop service.
type Config struct {
	Enabled                  bool
	ReadOnly                 bool
	AllowAgentControl        bool
	AllowGeneratedApps       bool
	AllowPythonJobs          bool
	WorkspaceDir             string
	DockerHost               string
	DBPath                   string
	DataDir                  string
	DocumentDir              string
	MediaRegistryPath        string
	ImageGalleryPath         string
	MaxFileSizeMB            int
	MaxWSClients             int
	RemoteMaxSessionMinutes  int
	RemoteIdleTimeoutMinutes int
	CodeStudio               CodeStudioConfig
	OpenSCAD                 OpenSCADConfig
}

// CodeStudioConfig controls the lazy Code Studio development container.
type CodeStudioConfig struct {
	Enabled         bool
	Image           string
	AutoStart       bool
	AutoStopMinutes int
	MaxMemoryMB     int
	MaxCPUCores     int
	AllowNetwork    bool
}

// OpenSCADConfig controls the lazy OpenSCAD compiler container.
type OpenSCADConfig struct {
	Enabled                 bool
	Image                   string
	AutoStart               bool
	AutoStopMinutes         int
	MaxMemoryMB             int
	MaxCPUCores             int
	MaxConcurrentJobs       int
	GeometryBackend         string
	DefaultExports          []string
	MaxSourceKB             int
	MaxOutputMB             int
	RenderTimeoutSeconds    int
	MaxRenderTimeoutSeconds int
	JobRetentionDays        int
}

// WorkspaceInfo is the public workspace state returned to the browser.
type WorkspaceInfo struct {
	Root        string   `json:"root"`
	Directories []string `json:"directories"`
	MaxFileSize int64    `json:"max_file_size"`
}

// ProviderOption is a safe, secret-free LLM provider choice for desktop UI.
type ProviderOption struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Type  string `json:"type"`
	Model string `json:"model"`
}

// PetManifest describes one desktop pet available in the workspace.
type PetManifest struct {
	ID                 string `json:"id"`
	DisplayName        string `json:"display_name"`
	Description        string `json:"description,omitempty"`
	Category           string `json:"category,omitempty"`
	Subcategory        string `json:"subcategory,omitempty"`
	Spritesheet        string `json:"spritesheet,omitempty"`
	Builtin            bool   `json:"builtin"`
	DefaultDescription bool   `json:"default_description,omitempty"`
}

// BootstrapPayload is the initial state used by the virtual desktop UI.
type BootstrapPayload struct {
	Enabled                  bool              `json:"enabled"`
	ReadOnly                 bool              `json:"readonly"`
	AllowAgentControl        bool              `json:"allow_agent_control"`
	AllowGeneratedApps       bool              `json:"allow_generated_apps"`
	AllowPythonJobs          bool              `json:"allow_python_jobs"`
	SerialBrowserEnabled     bool              `json:"serial_browser_enabled"`
	USBBrowserEnabled        bool              `json:"usb_browser_enabled"`
	SerialHostEnabled        bool              `json:"serial_host_enabled"`
	RetroNetEnabled          bool              `json:"retronet_enabled"`
	SIPPhoneEnabled          bool              `json:"sip_phone_enabled"`
	RemoteMaxSessionMinutes  int               `json:"remote_max_session_minutes"`
	RemoteIdleTimeoutMinutes int               `json:"remote_idle_timeout_minutes"`
	Workspace                WorkspaceInfo     `json:"workspace"`
	BuiltinApps              []AppManifest     `json:"builtin_apps"`
	InstalledApps            []AppManifest     `json:"installed_apps"`
	Shortcuts                []Shortcut        `json:"shortcuts"`
	Widgets                  []Widget          `json:"widgets"`
	AllWidgets               []Widget          `json:"all_widgets"`
	Settings                 map[string]string `json:"settings"`
	Providers                []ProviderOption  `json:"providers,omitempty"`
	IconCatalog              IconCatalogInfo   `json:"icon_catalog"`
	Pets                     []PetManifest     `json:"pets"`
	ActivePetID              string            `json:"active_pet_id,omitempty"`
	// DesktopFiles is the Desktop folder listing for first paint (avoids a
	// second /api/desktop/files round-trip). Omitted when listing fails.
	DesktopFiles []FileEntry `json:"desktop_files,omitempty"`
	// Appearance lists private resources without the font bytes or icon indexes.
	Appearance *AppearanceLibrary `json:"appearance,omitempty"`
}

// IconCatalogInfo tells agents and generated apps which semantic icons are safe
// to use for Papirus-first desktop surfaces.
type IconCatalogInfo struct {
	Theme              string              `json:"theme"`
	DefaultTheme       string              `json:"default_theme"`
	Preferred          []string            `json:"preferred"`
	Categories         map[string][]string `json:"categories"`
	Aliases            map[string]string   `json:"aliases"`
	LegacySpritePrefix string              `json:"legacy_sprite_prefix"`
}

// FileEntry describes one file or directory in the desktop workspace.
type FileEntry struct {
	Name      string    `json:"name"`
	Path      string    `json:"path"`
	Type      string    `json:"type"`
	Size      int64     `json:"size"`
	ModTime   time.Time `json:"mod_time"`
	Modified  time.Time `json:"modified"` // UI compatibility field
	WebPath   string    `json:"web_path,omitempty"`
	MediaKind string    `json:"media_kind,omitempty"`
	MIMEType  string    `json:"mime_type,omitempty"`
	Mount     string    `json:"mount,omitempty"`
	Mode      string    `json:"mode,omitempty"`
	Created   time.Time `json:"created,omitzero"`
}

// AppManifest describes a browser-side desktop application.
type AppManifest struct {
	ID           string            `json:"id"`
	Name         string            `json:"name"`
	Version      string            `json:"version"`
	Icon         string            `json:"icon"`
	Entry        string            `json:"entry"`
	Runtime      string            `json:"runtime,omitempty"`
	Description  string            `json:"description,omitempty"`
	Category     string            `json:"category,omitempty"`
	Permissions  []string          `json:"permissions,omitempty"`
	Requires     []string          `json:"requires,omitempty"`
	Metadata     map[string]string `json:"metadata,omitempty"`
	Builtin      bool              `json:"builtin"`
	Deletable    bool              `json:"deletable"`
	Internal     bool              `json:"internal,omitempty"`
	DockVisible  bool              `json:"dock_visible"`
	StartVisible bool              `json:"start_visible"`
	Health       string            `json:"health,omitempty"`
	HealthReason string            `json:"health_reason,omitempty"`
	EntryPath    string            `json:"entry_path,omitempty"`
	Integrity    *IntegrityData    `json:"integrity,omitempty"`
	CreatedAt    time.Time         `json:"created_at,omitempty"`
	UpdatedAt    time.Time         `json:"updated_at,omitempty"`
}

// IntegrityData records signed file hashes for generated desktop assets.
type IntegrityData struct {
	Hashes    map[string]string   `json:"hashes,omitempty"`
	Signature *IntegritySignature `json:"signature,omitempty"`
}

// IntegritySignature stores the local AuraGo signature over IntegrityData.Hashes.
type IntegritySignature struct {
	Algorithm string `json:"algorithm"`
	Value     string `json:"value"`
}

// Shortcut describes one persistent icon pinned to the desktop surface.
type Shortcut struct {
	ID         string    `json:"id"`
	TargetType string    `json:"target_type"`
	TargetID   string    `json:"target_id,omitempty"`
	Path       string    `json:"path,omitempty"`
	Name       string    `json:"name"`
	Icon       string    `json:"icon"`
	CreatedAt  time.Time `json:"created_at,omitempty"`
	UpdatedAt  time.Time `json:"updated_at,omitempty"`
}

// Widget describes a pinned desktop widget backed by a built-in or installed app.
type Widget struct {
	ID           string                 `json:"id"`
	AppID        string                 `json:"app_id,omitempty"`
	Type         string                 `json:"type,omitempty"`
	Title        string                 `json:"title"`
	Icon         string                 `json:"icon,omitempty"`
	Entry        string                 `json:"entry,omitempty"`
	Runtime      string                 `json:"runtime,omitempty"`
	Permissions  []string               `json:"permissions,omitempty"`
	X            int                    `json:"x"`
	Y            int                    `json:"y"`
	W            int                    `json:"w"`
	H            int                    `json:"h"`
	Visible      bool                   `json:"visible"`
	Builtin      bool                   `json:"builtin"`
	Health       string                 `json:"health,omitempty"`
	HealthReason string                 `json:"health_reason,omitempty"`
	EntryPath    string                 `json:"entry_path,omitempty"`
	Integrity    *IntegrityData         `json:"integrity,omitempty"`
	Config       map[string]interface{} `json:"config,omitempty"`
	Metadata     map[string]string      `json:"metadata,omitempty"`
	CreatedAt    time.Time              `json:"created_at,omitempty"`
	UpdatedAt    time.Time              `json:"updated_at,omitempty"`
}

// Event is sent over WebSocket/SSE when the desktop state changes. ID is the
// same on both transports, so a client listening to both handles it once.
type Event struct {
	ID        string      `json:"id,omitempty"`
	Type      string      `json:"type"`
	Payload   interface{} `json:"payload,omitempty"`
	CreatedAt time.Time   `json:"created_at"`
}

// SettingDefinition describes one safe, user-editable desktop setting.
type SettingDefinition struct {
	Key     string
	Default string
	Values  []string
}

// BuiltinWallpaperIDs returns the shipped presets accepted by global and per-workspace settings.
func BuiltinWallpaperIDs() []string {
	return []string{"groupshoot", "aurora", "midnight", "slate", "ember", "forest", "alpine_dawn", "city_rain", "ocean_cliff", "aurora_glass", "nebula_flow", "paper_waves", "silk_flow", "firefly_dusk", "neon_overdrive", "fractal_trip", "crazy", "electronic_dreams", "windows_xp", "green_slime", "voxel_world", "orbit", "dimension", "giger", "minimal"}
}

func desktopWallpaperValueSet() map[string]struct{} {
	values := BuiltinWallpaperIDs()
	set := make(map[string]struct{}, len(values))
	for _, value := range values {
		set[value] = struct{}{}
	}
	return set
}

// DesktopSettingDefinitions returns all settings that may be persisted by the desktop UI.
func DesktopSettingDefinitions() []SettingDefinition {
	return []SettingDefinition{
		{Key: HASwitchboardSetting, Default: EmptyHASwitchboard},
		{Key: "appearance.wallpaper", Default: "groupshoot"},
		{Key: "appearance.wallpaper_by_space", Default: "{}"},
		{Key: "appearance.wallpaper_fit", Default: "cover", Values: []string{"cover", "contain"}},
		{Key: WorkspaceLayoutSettingKey, Default: DefaultWorkspaceLayoutValue()},
		{Key: "appearance.theme", Default: DefaultDesktopTheme, Values: DesktopThemeIDs()},
		{Key: "appearance.theme_cursors", Default: "true", Values: []string{"true", "false"}},
		{Key: "appearance.accent", Default: "theme", Values: []string{"theme", "teal", "orange", "blue", "violet", "green"}},
		{Key: "appearance.density", Default: "comfortable", Values: []string{"comfortable", "compact"}},
		{Key: "accessibility.text_size", Default: "100", Values: []string{"100", "125", "150"}},
		{Key: "accessibility.high_contrast", Default: "false", Values: []string{"true", "false"}},
		{Key: "appearance.icon_theme", Default: "papirus", Values: []string{"papirus", "whitesur", "windows_xp", "tela", "candy", "fluent", "buuf_nestort", "voxel_harbour", "night_sketchbook", "paper_theatre", "giger_dock"}},
		{Key: "appearance.font", Default: "theme", Values: []string{"theme", "geist", "geist_mono", "system", "serif"}},
		{Key: "appearance.tela_folder_color", Default: "standard", Values: []string{"standard", "black", "blue", "brown", "green", "grey", "orange", "pink", "purple", "red", "yellow", "manjaro", "ubuntu", "dracula", "nord"}},
		{Key: "appearance.fluent_folder_color", Default: "standard", Values: []string{"standard", "green", "grey", "orange", "pink", "purple", "red", "yellow", "teal"}},
		{Key: "appearance.fruity_mode", Default: "light", Values: []string{"light", "dark"}},
		{Key: "appearance.minimal_mode", Default: "light", Values: []string{"light", "dark"}},
		{Key: "desktop.icon_size", Default: "medium", Values: []string{"small", "medium", "large"}},
		{Key: "desktop.show_widgets", Default: "true", Values: []string{"true", "false"}},
		{Key: "desktop.open_fullscreen", Default: "false", Values: []string{"true", "false"}},
		{Key: "windows.animations", Default: "true", Values: []string{"true", "false"}},
		{Key: "sound.enabled", Default: "false", Values: []string{"true", "false"}},
		{Key: "sound.theme", Default: "desktop", Values: []string{"desktop", "crystal", "wood", "analog", "workshop", "water", "amiga", "cyberpunk", "black_gloss", "crazy", "lollipop", "organic", "electronic_dreams", "windows_xp", "green_slime", "voxel_world", "orbit"}},
		{Key: "sound.volume", Default: "0.6"},
		{Key: "sound.windows", Default: "true", Values: []string{"true", "false"}},
		{Key: "sound.notifications", Default: "true", Values: []string{"true", "false"}},
		{Key: "sound.navigation", Default: "true", Values: []string{"true", "false"}},
		{Key: "sound.files", Default: "true", Values: []string{"true", "false"}},
		{Key: "sound.interface", Default: "true", Values: []string{"true", "false"}},
		{Key: "sound.startup", Default: "true", Values: []string{"true", "false"}},
		{Key: "screensaver.enabled", Default: "false", Values: []string{"true", "false"}},
		{Key: "screensaver.theme", Default: "abyss", Values: []string{"abyss", "event_horizon", "aurora", "ink", "stardust", "random"}},
		{Key: "screensaver.idle_minutes", Default: "5", Values: []string{"1", "2", "3", "5", "10", "15", "30", "60"}},
		{Key: "screensaver.clock", Default: "true", Values: []string{"true", "false"}},
		{Key: "windows.default_size", Default: "balanced", Values: []string{"compact", "balanced", "large"}},
		{Key: "windows.restore_session", Default: "true", Values: []string{"true", "false"}},
		{Key: "appearance.dock_pins", Default: `["files","writer","code-studio","settings","calendar"]`},
		{Key: "session.windows", Default: ""},
		{Key: "files.default_apps", Default: "{}"},
		{Key: "files.confirm_delete", Default: "true", Values: []string{"true", "false"}},
		{Key: "files.default_folder", Default: "Documents", Values: []string{"Desktop", "Documents", "Downloads", "Pictures", "Shared"}},
		{Key: "agent.show_chat_button", Default: "true", Values: []string{"true", "false"}},
		{Key: "agent.provider", Default: ""},
		{Key: "pet.enabled", Default: "true", Values: []string{"true", "false"}},
		{Key: "pet.active_id", Default: "openpets-default"},
		{Key: "pet.scale", Default: "0.5"},
		{Key: "pet.position_x", Default: "-1"},
		{Key: "pet.position_y", Default: "-1"},
		{Key: "pet.always_on_top", Default: "false", Values: []string{"true", "false"}},
		{Key: "pet.gravity", Default: "false", Values: []string{"true", "false"}},
		{Key: "phone_gadget.enabled", Default: "false", Values: []string{"true", "false"}},
		{Key: "phone_gadget.position_x", Default: ""},
		{Key: "phone_gadget.position_y", Default: ""},
		{Key: "phone_gadget.always_on_top", Default: "false", Values: []string{"true", "false"}},
		{Key: SerialProfilesSetting, Default: defaultSerialProfiles},
		{Key: retronet.EntriesSetting, Default: retronet.DefaultEntriesDocument},
		{Key: CodeStudioHistorySetting, Default: "true", Values: []string{"true", "false"}},
	}
}

// DesktopSettingDefaults returns default values for all safe desktop settings.
func DesktopSettingDefaults() map[string]string {
	defaults := map[string]string{}
	for _, def := range DesktopSettingDefinitions() {
		defaults[def.Key] = def.Default
	}
	return defaults
}

var desktopPreferredIconNames = []string{
	"analytics",
	"agent-chat",
	"apps",
	"apps-symbolic",
	"arrow-up",
	"archive",
	"audio",
	"audio-player",
	"backup",
	"tresor",
	"bluetooth",
	"book",
	"bookshelf",
	"browser",
	"calendar",
	"calculator",
	"camera",
	"check-square",
	"chevron-down",
	"chevron-left",
	"chevron-right",
	"chevron-up",
	"chat",
	"chess",
	"clipboard",
	"cloud",
	"code",
	"columns",
	"code-studio",
	"commandcode",
	"contrast",
	"galaxa-deluxe",
	"copy",
	"css",
	"cube",
	"cyd-creator",
	"database",
	"desktop",
	"desktop-symbolic",
	"documents",
	"docker-manager",
	"dozzle",
	"download",
	"downloads",
	"easydrag",
	"editor",
	"eye",
	"eye-off",
	"file-plus",
	"folder",
	"folder-open",
	"folder-plus",
	"folder-symbolic",
	"forms",
	"gallery",
	"gallery-action-delete",
	"gallery-action-download",
	"gallery-action-edit",
	"gallery-action-preview",
	"globe",
	"gods-eye-view",
	"ziro-designer",
	"go",
	"grid",
	"heart",
	"leafy",
	"help",
	"home",
	"html",
	"image",
	"info",
	"info-symbolic",
	"javascript",
	"json",
	"key",
	"launchpad",
	"layout",
	"list",
	"live-speech",
	"looper",
	"mail",
	"markdown",
	"map",
	"maximize",
	"mesh",
	"minus",
	"monitor",
	"monitor-symbolic",
	"n8n",
	"network",
	"newspaper",
	"node-red",
	"notes",
	"olivetin",
	"open-webui",
	"openscad",
	"package",
	"pdf",
	"phone",
	"pixel",
	"personal-radio",
	"printer",
	"python",
	"nasscad",
	"layerling",
	"quakejs",
	"radio",
	"rtl-sdr",
	"ha-switchboard",
	"fritz-deluxe",
	"ruview",
	"redo",
	"refresh",
	"romm",
	"run",
	"save",
	"scissors",
	"screensaver-symbolic",
	"search",
	"server",
	"settings",
	"settings-symbolic",
	"sliders",
	"sort",
	"sound-symbolic",
	"square",
	"star",
	"software-store",
	"spreadsheet",
	"stop",
	"teevee",
	"terminal",
	"terminal-app",
	"termix",
	"text",
	"trash",
	"trash-empty",
	"trash-full",
	"tools",
	"undo",
	"upload",
	"users",
	"video",
	"video-studio",
	"weather",
	"workflow",
	"writer",
	"x",
	"xml",
	"yaml",
	"zipper",
	"zoom-in",
	"zoom-out",
	"zoom-reset",
}

var desktopIconAliases = map[string]string{
	"agent":            "agent-chat",
	"agent_chat":       "agent-chat",
	"app-store":        "software-store",
	"arcade":           "run",
	"arrow-left":       "chevron-left",
	"arrow-right":      "chevron-right",
	"automation":       "workflow",
	"backup":           "backup",
	"backups":          "backup",
	"binary":           "code",
	"book":             "book",
	"books":            "book",
	"board-game":       "chess",
	"boardgame":        "chess",
	"camera":           "camera",
	"chart":            "analytics",
	"calc":             "calculator",
	"calculator":       "calculator",
	"chessboard":       "chess",
	"cloud":            "cloud",
	"contact":          "forms",
	"contacts":         "forms",
	"csv":              "spreadsheet",
	"edit":             "editor",
	"email":            "mail",
	"executable":       "code",
	"execute":          "run",
	"file":             "text",
	"file-archive":     "archive",
	"file-audio":       "audio",
	"file-c":           "code",
	"file-cpp":         "code",
	"file-csharp":      "code",
	"file-csv":         "spreadsheet",
	"file-css":         "css",
	"file-doc":         "documents",
	"file-docker":      "package",
	"file-go":          "go",
	"file-html":        "html",
	"file-image":       "image",
	"file-java":        "code",
	"file-js":          "javascript",
	"file-json":        "json",
	"file-kotlin":      "code",
	"file-md":          "markdown",
	"file-pdf":         "pdf",
	"file-php":         "code",
	"file-ppt":         "documents",
	"file-py":          "python",
	"file-ruby":        "code",
	"file-shell":       "terminal",
	"file-sql":         "database",
	"file-swift":       "code",
	"file-text":        "text",
	"file-video":       "video",
	"file-xls":         "spreadsheet",
	"file-zip":         "zipper",
	"folder-api":       "network",
	"folder-assets":    "image",
	"folder-backups":   "backup",
	"folder-build":     "package",
	"folder-cmd":       "terminal",
	"folder-config":    "settings",
	"folder-data":      "database",
	"folder-db":        "database",
	"folder-deploy":    "server",
	"folder-desktop":   "desktop",
	"folder-docs":      "documents",
	"folder-documents": "documents",
	"folder-downloads": "downloads",
	"folder-git":       "workflow",
	"folder-github":    "workflow",
	"folder-images":    "image",
	"folder-internal":  "tools",
	"folder-lib":       "package",
	"folder-logs":      "text",
	"folder-media":     "video",
	"folder-music":     "audio",
	"folder-npm":       "package",
	"folder-pictures":  "image",
	"folder-pkg":       "package",
	"folder-public":    "globe",
	"folder-reports":   "analytics",
	"folder-scripts":   "terminal",
	"folder-secrets":   "key",
	"folder-src":       "code",
	"folder-temp":      "archive",
	"folder-templates": "forms",
	"folder-tests":     "tools",
	"folder-tools":     "tools",
	"folder-ui":        "desktop",
	"folder-videos":    "video",
	"folder-workflows": "workflow",
	"folder-workspace": "home",
	"forecast":         "weather",
	"form":             "forms",
	"forms":            "forms",
	"game":             "run",
	"games":            "run",
	"help":             "help",
	"internet":         "globe",
	"launchpad":        "launchpad",
	"launcher":         "launchpad",
	"library":          "book",
	"location":         "map",
	"log-viewer":       "monitor",
	"logs":             "monitor",
	"mail":             "mail",
	"map":              "map",
	"maps":             "map",
	"mobile":           "phone",
	"music":            "audio",
	"music-player":     "audio-player",
	"network":          "network",
	"node_red":         "node-red",
	"note":             "notes",
	"open_webui":       "open-webui",
	"openwebui":        "open-webui",
	"openscad":         "openscad",
	"open_scad":        "openscad",
	"password":         "key",
	"paint":            "pixel",
	"pictures":         "image",
	"phone":            "phone",
	"photo-editor":     "pixel",
	"player":           "audio-player",
	"presentation":     "documents",
	"print":            "printer",
	"printer":          "printer",
	"quick-launch":     "launchpad",
	"radio":            "radio",
	"rom-manager":      "romm",
	"run":              "run",
	"screen":           "monitor",
	"share":            "globe",
	"sparkles":         "apps",
	"space":            "run",
	"space-invaders":   "run",
	"stats":            "analytics",
	"store":            "software-store",
	"support":          "help",
	"tasks":            "notes",
	"teevee":           "teevee",
	"fritz":            "fritz-deluxe",
	"fritzbox":         "fritz-deluxe",
	"television":       "teevee",
	"todo":             "notes",
	"tool":             "tools",
	"toolbox":          "tools",
	"tools":            "tools",
	"trash":            "trash-empty",
	"utilities":        "tools",
	"user-trash":       "trash-empty",
	"people":           "users",
	"tv":               "teevee",
	"weather":          "weather",
	"widgets":          "apps",
	"workflow":         "workflow",
	"workflows":        "workflow",
	"word":             "writer",
	"word-processor":   "writer",
	"writer":           "writer",
	"zip":              "zipper",
}

var desktopIconCategories = map[string][]string{
	"games":        {"chess", "run", "video", "apps", "terminal", "monitor", "heart"},
	"office":       {"writer", "spreadsheet", "calendar", "documents", "printer", "mail"},
	"productivity": {"notes", "check-square", "workflow", "calendar", "clipboard", "search"},
	"tools":        {"tools", "settings", "terminal", "code", "openscad", "database", "network", "zipper"},
	"media":        {"gallery", "pixel", "image", "video", "video-studio", "teevee", "radio", "audio", "audio-player", "camera"},
	"internet":     {"browser", "globe", "cloud", "mail", "network", "download"},
	"system":       {"monitor", "server", "settings", "backup", "key", "software-store", "trash-empty"},
	"documents":    {"documents", "text", "markdown", "pdf", "html", "archive", "zipper"},
}

var desktopIconTokenPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]*$`)

// DesktopIconCatalog returns a copy of the public icon catalog for generated apps.
func DesktopIconCatalog(settings map[string]string) IconCatalogInfo {
	defaultTheme := DesktopSettingDefaults()["appearance.icon_theme"]
	theme := defaultTheme
	if settings != nil {
		if value := settings["appearance.icon_theme"]; value != "" {
			if err := validateDesktopSetting("appearance.icon_theme", value); err == nil {
				theme = value
			}
		}
	}
	aliases := make(map[string]string, len(desktopIconAliases))
	for key, value := range desktopIconAliases {
		aliases[key] = value
	}
	categories := make(map[string][]string, len(desktopIconCategories))
	for key, value := range desktopIconCategories {
		categories[key] = append([]string(nil), value...)
	}
	return IconCatalogInfo{
		Theme:              theme,
		DefaultTheme:       defaultTheme,
		Preferred:          append([]string(nil), desktopPreferredIconNames...),
		Categories:         categories,
		Aliases:            aliases,
		LegacySpritePrefix: "sprite:",
	}
}

// NormalizeDesktopIconName canonicalizes generated app/widget icon names against
// the semantic themed icon catalog while preserving explicit legacy sprite icons.
func NormalizeDesktopIconName(raw, label string) (string, error) {
	icon := strings.ToLower(strings.TrimSpace(raw))
	if icon == "" {
		return "", fmt.Errorf("%s icon is required", label)
	}
	icon = strings.ReplaceAll(icon, " ", "_")
	for _, theme := range []string{"papirus", "whitesur", "windows_xp", "tela", "candy", "fluent", "buuf_nestort", "voxel_harbour", "night_sketchbook", "paper_theatre", "giger_dock"} {
		if strings.HasPrefix(icon, theme+":") {
			icon = strings.TrimPrefix(icon, theme+":")
			break
		}
	}
	if strings.HasPrefix(icon, "sprite:") {
		spriteName := strings.TrimPrefix(icon, "sprite:")
		if !desktopIconTokenPattern.MatchString(spriteName) {
			return "", fmt.Errorf("%s icon must use icon_catalog.preferred, icon_catalog.aliases, or sprite:<name>", label)
		}
		return "sprite:" + spriteName, nil
	}
	if alias, ok := desktopIconAliases[icon]; ok {
		icon = alias
	}
	for _, preferred := range desktopPreferredIconNames {
		if icon == preferred {
			return icon, nil
		}
	}
	return "", fmt.Errorf("%s icon must use icon_catalog.preferred, icon_catalog.aliases, or sprite:<name>", label)
}

// InferDesktopIconName chooses the first catalog icon mentioned by an app or
// widget identity. It keeps agent-generated desktop items usable when the icon
// field is omitted while still returning only catalog-approved names.
func InferDesktopIconName(candidates ...string) string {
	for _, raw := range candidates {
		for _, candidate := range desktopIconInferenceCandidates(raw) {
			if icon, err := NormalizeDesktopIconName(candidate, "desktop"); err == nil {
				return icon
			}
		}
	}
	return "apps"
}

func desktopIconInferenceCandidates(raw string) []string {
	normalized := strings.ToLower(strings.TrimSpace(raw))
	if normalized == "" {
		return nil
	}
	normalized = strings.ReplaceAll(normalized, "\\", "/")
	if idx := strings.LastIndex(normalized, "/"); idx >= 0 {
		normalized = normalized[idx+1:]
	}
	candidates := []string{strings.ReplaceAll(normalized, " ", "_")}
	var token strings.Builder
	flush := func() {
		if token.Len() == 0 {
			return
		}
		candidates = append(candidates, token.String())
		token.Reset()
	}
	for _, r := range normalized {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			token.WriteRune(r)
			continue
		}
		flush()
	}
	flush()
	return candidates
}

// DefaultDirectories returns the persistent workspace folders exposed by the desktop.
func DefaultDirectories() []string {
	return append(workspaceDirectories(), "Music", "Photos", "Videos", "AuraGo Documents")
}

func workspaceDirectories() []string {
	return []string{"Desktop", "Documents", "Downloads", "Apps", "Widgets", "Pets", "Data", "Pictures", "Trash", "Shared"}
}

// BuiltinApps returns the first-party applications always available in the shell.
// AppCategory is one start-menu group of the Virtual Desktop. Labels live in the desktop
// locales as desktop.category_<id>; the icon names a themed desktop icon.
type AppCategory struct {
	ID   string `json:"id"`
	Icon string `json:"icon"`
}

// DesktopAppCategories returns the start-menu categories in display order. Every builtin app
// carries one of them in AppManifest.Category; "installed" collects apps added through the
// Software Store that declare no known category. The list is mirrored by START_MENU_CATEGORIES
// in ui/js/desktop/core/window-shell-runtime.js (TestDesktopStartMenuCategoriesStayInSync).
func DesktopAppCategories() []AppCategory {
	return []AppCategory{
		{ID: "office", Icon: "writer"},
		{ID: "media", Icon: "audio-player"},
		{ID: "creative", Icon: "pixel"},
		{ID: "ai", Icon: "agent-chat"},
		{ID: "dev", Icon: "code"},
		{ID: "system", Icon: "settings"},
		{ID: "comms", Icon: "phone"},
		{ID: "games", Icon: "chess"},
		{ID: "installed", Icon: "software-store"},
	}
}

func BuiltinApps() []AppManifest {
	apps := []AppManifest{
		{ID: "findit", Name: "FindIt", Version: "1.0.0", Icon: "search", Entry: "builtin://findit", Runtime: BuiltinRuntime, Category: "office", Description: "Find parts, equipment and storage locations; manage stock and project reservations.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/findit/icon.webp"}},
		{ID: "kaggle", Name: "Kaggle", Version: "1.0.0", Icon: "code", Entry: "builtin://kaggle", Runtime: BuiltinRuntime, Category: "ai", Description: "Explore Kaggle resources and edit notebooks with local Python or complete Kaggle runs.", Permissions: []string{"files:read", "files:write"}},
		{ID: "video-studio", Name: "Video Studio", Version: "1.0.0", Icon: "video-studio", Entry: "builtin://video-studio", Runtime: BuiltinRuntime, Category: "creative", Description: "Edit multitrack videos with transitions, titles, stickers and optional AI clips.", Permissions: []string{"files:read", "files:write", "notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "dyndns", Name: "AuraGo DynDNS", Version: "1.0.0", Icon: "dyndns", Entry: "builtin://dyndns", Runtime: BuiltinRuntime, Category: "comms", Description: "Register up to three dynamic DNS names and update them with AuraGo or your router.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/dyndns.svg"}},
		{ID: "ha-switchboard", Name: "HA Switchboard", Version: "1.0.0", Icon: "ha-switchboard", Entry: "builtin://ha-switchboard", Runtime: BuiltinRuntime, Category: "comms", Description: "Control selected Home Assistant switches on a walnut and silver switchboard."},
		{ID: "fritz-deluxe", Name: "Fritz Deluxe", Version: "1.0.0", Icon: "fritz-deluxe", Entry: "builtin://fritz-deluxe", Runtime: BuiltinRuntime, Category: "comms", Description: "Manage your FRITZ!Box, listen to voicemail and watch live TV."},
		{ID: "ruview", Name: "RuView", Version: "1.0.0", Icon: "ruview", Entry: "builtin://ruview", Runtime: BuiltinRuntime, Category: "comms", Description: "Wi-Fi sensing, RuView dashboards and optional ESP32 onboarding."},
		{ID: "files", Name: "Files", Version: "1.0.0", Icon: "folder", Entry: "builtin://files", Runtime: BuiltinRuntime, Category: "system", Description: "Browse and manage desktop workspace files."},
		{ID: "editor", Name: "Editor", Version: "1.0.0", Icon: "edit", Entry: "builtin://editor", Runtime: BuiltinRuntime, Category: "office", Description: "Edit workspace text files."},
		{ID: "writer", Name: "Writer", Version: "1.0.0", Icon: "writer", Entry: "builtin://writer", Runtime: BuiltinRuntime, Category: "office", Description: "Create and edit basic word-processing documents.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "sheets", Name: "Sheets", Version: "1.0.0", Icon: "spreadsheet", Entry: "builtin://sheets", Runtime: BuiltinRuntime, Category: "office", Description: "Create and edit basic spreadsheets.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "settings", Name: "Settings", Version: "1.0.0", Icon: "settings", Entry: "builtin://settings", Runtime: BuiltinRuntime, Category: "system", Description: "Inspect virtual desktop settings."},
		{ID: "icons", Name: "Icons", Version: "1.0.0", Icon: "apps", Entry: "builtin://icons", Runtime: BuiltinRuntime, Category: "system", Description: "Install Linux icon themes and choose a different icon for any app.", Metadata: map[string]string{"logo_path": "/img/desktop-appearance/icons.png"}},
		{ID: "fonts", Name: "Fonts", Version: "1.0.0", Icon: "text", Entry: "builtin://fonts", Runtime: BuiltinRuntime, Category: "system", Description: "Install, preview and select desktop fonts.", Metadata: map[string]string{"logo_path": "/img/desktop-appearance/fonts.png"}},
		{ID: "calendar", Name: "Calendar", Version: "1.0.0", Icon: "calendar", Entry: "builtin://calendar", Runtime: BuiltinRuntime, Category: "office", Description: "Local calendar surface for the desktop."},
		{ID: "calculator", Name: "Calculator", Version: "1.0.0", Icon: "calculator", Entry: "builtin://calculator", Runtime: BuiltinRuntime, Category: "office", Description: "Scientific calculator with standard and advanced modes."},
		{ID: "todo", Name: "Todo", Version: "1.0.0", Icon: "notes", Entry: "builtin://todo", Runtime: BuiltinRuntime, Category: "office", Description: "Task management connected to the backend planner."},
		{ID: "gallery", Name: "Gallery", Version: "1.0.0", Icon: "gallery", Entry: "builtin://gallery", Runtime: BuiltinRuntime, Category: "media", Description: "Browse AuraGo photos and videos."},
		{ID: "music-player", Name: "Music Player", Version: "1.0.0", Icon: "audio-player", Entry: "builtin://music-player", Runtime: BuiltinRuntime, Category: "media", Description: "Winamp-style music player for workspace audio files.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/music-player.svg"}},
		{ID: "audio-player", Name: "Music Player", Version: "1.0.0", Icon: "audio-player", Entry: "builtin://audio-player", Runtime: BuiltinRuntime, Category: "media", Description: "Full-featured music player with live spectrum visualization, playlist and system media keys.", Permissions: []string{"files:read"}},
		{ID: "radio", Name: "Radio", Version: "1.0.0", Icon: "radio", Entry: "builtin://radio", Runtime: BuiltinRuntime, Category: "media", Description: "Stream popular internet radio stations by category and search."},
		{ID: "personal-radio", Name: "Personal Radio", Version: "1.0.0", Icon: "personal-radio", Entry: "builtin://personal-radio", Runtime: BuiltinRuntime, Category: "media", Description: "Your own station with local or generated music, spoken moderation and researched news."},
		{ID: "rtl-sdr", Name: "RTL-SDR", Version: "1.0.0", Icon: "rtl-sdr", Entry: "builtin://rtl-sdr", Runtime: BuiltinRuntime, Category: "media", Description: "Live analog and DAB+ radio, scheduled recordings and speech transcripts."},
		{ID: "bluetooth", Name: "Bluetooth", Version: "1.0.0", Icon: "bluetooth", Entry: "builtin://bluetooth", Runtime: BuiltinRuntime, Category: "comms", Description: "Manage the server's Bluetooth adapter, pair devices and answer pairing requests.", Permissions: []string{"notifications"}, Requires: []string{"bluetooth"}},
		{ID: "tubewatch", Name: "TubeWatch", Version: "1.0.0", Icon: "tubewatch", Entry: "builtin://tubewatch", Runtime: BuiltinRuntime, Category: "media", Description: "Follow YouTube channels without a Google account: new videos at a glance, optional notifications and summaries.", Permissions: []string{"notifications"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/tubewatch.svg"}},
		{ID: "teevee", Name: "TeeVee", Version: "1.0.0", Icon: "teevee", Entry: "builtin://teevee", Runtime: BuiltinRuntime, Category: "media", Description: "Watch public IPTV channels from iptv-org with German-first filtering and global search."},
		{ID: "agent-chat", Name: "Agent Chat", Version: "1.0.0", Icon: "agent-chat", Entry: "builtin://agent-chat", Runtime: BuiltinRuntime, Category: "ai", Description: "Ask AuraGo to create apps, widgets, and files."},
		{ID: "live-speech", Name: "Live Speech", Version: "1.0.0", Icon: "audio", Entry: "builtin://live-speech", Runtime: BuiltinRuntime, Category: "ai", Description: "Talk naturally with AuraGo through a realtime voice session."},
		{ID: "sip-phone", Name: "Phone", Version: "1.0.0", Icon: "phone", Entry: "builtin://sip-phone", Runtime: BuiltinRuntime, Category: "comms", Description: "Place and receive authenticated browser-media SIP calls.", Permissions: []string{"notifications"}},
		{ID: "quick-connect", Name: "Quick Connect", Version: "1.0.0", Icon: "terminal", Entry: "builtin://quick-connect", Runtime: BuiltinRuntime, Category: "dev", Description: "Connect to SSH and VNC servers with an interactive terminal or remote desktop viewer."},
		{ID: "virtual-computers", Name: "Virtual Computers", Version: "1.0.0", Icon: "terminal", Entry: "builtin://virtual-computers", Runtime: BuiltinRuntime, Category: "dev", Description: "Launch and inspect short-lived microVM computers through AuraGo.", Permissions: []string{"notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "code-studio", Name: "Code Studio", Version: "1.0.0", Icon: "code-studio", Entry: "builtin://code-studio", Runtime: BuiltinRuntime, Category: "dev", Description: "Full-featured coding IDE with file browser, editor, and terminal.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "terminal", Name: "Terminal", Version: "1.0.0", Icon: "terminal", Entry: "builtin://terminal", Runtime: BuiltinRuntime, Category: "dev", Description: "Workspace shell terminal for quick command-line tasks."},
		{ID: "unkernel", Name: "Linux (unkernel)", Version: "0.3.0", Icon: "unkernel", Entry: "builtin://unkernel", Runtime: BuiltinRuntime, Category: "dev", Description: "A real Linux (Alpine or Debian) that runs in your browser: a kernel compiled to WebAssembly with its own desktop.", Requires: []string{"unkernel"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/unkernel.svg"}},
		{ID: "notes", Name: "Notes", Version: "1.0.0", Icon: "notes", Entry: "builtin://notes", Runtime: BuiltinRuntime, Category: "office", Description: "Lightweight markdown notes stored under Documents/Notes.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "tresor", Name: "Tresor", Version: "1.0.0", Icon: "tresor", Entry: "builtin://tresor", Runtime: BuiltinRuntime, Category: "office", Description: "Private encrypted notes and files with browser-only keys."},
		{ID: "local-wikipedia", Name: "Wikipedia", Version: "1.0.0", Icon: "book", Entry: "builtin://local-wikipedia", Runtime: BuiltinRuntime, Category: "office", Description: "Search and read the offline Wikipedia edition installed on this AuraGo.", Requires: []string{"local_wikipedia"}},
		{ID: "bookshelf", Name: "Bookshelf", Version: "1.0.0", Icon: "bookshelf", Entry: "builtin://bookshelf", Runtime: BuiltinRuntime, Category: "office", Description: "Read and organize books from local and connected libraries."},
		{ID: "launchpad", Name: "Launchpad", Version: "1.0.0", Icon: "launchpad", Entry: "builtin://launchpad", Runtime: BuiltinRuntime, Category: "system", Description: "Quick-access launcher for local and remote web links."},
		{ID: "software-store", Name: "Software Store", Version: "1.0.0", Icon: "software-store", Entry: "builtin://software-store", Runtime: BuiltinRuntime, Category: "system", Description: "Install allowlisted Docker web apps on the virtual desktop."},
		{ID: "looper", Name: "Looper", Version: "1.1.0", Icon: "looper", Entry: "builtin://looper", Runtime: BuiltinRuntime, Category: "ai", Description: "Goal-driven agent loop: work, evaluate, optional finish, and a saved run history.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "cheater", Name: "Cheater", Version: "1.0.0", Icon: "cheater", Entry: "builtin://cheater", Runtime: BuiltinRuntime, Category: "office", Description: "Create, search, and maintain cheat sheets for missions and operator workflows.", Permissions: []string{"notifications"}, Metadata: map[string]string{"logo_path": "/img/chat-ui-icons/cheater.svg"}},
		{ID: "camera", Name: "Camera", Version: "1.1.0", Icon: "camera", Entry: "builtin://camera", Runtime: BuiltinRuntime, Category: "media", Description: "Capture photos and videos with your camera, then save, share or analyze them.", Permissions: []string{"files:write", "notifications"}},
		{ID: "network-cameras", Name: "Network Cameras", Version: "1.0.0", Icon: "camera", Entry: "builtin://network-cameras", Runtime: BuiltinRuntime, Category: "comms", Description: "View and securely configure network cameras through AuraGo's go2rtc proxy.", Permissions: []string{"notifications"}},
		{ID: "homedash", Name: "HomeDash", Version: "1.0.0", Icon: "homedash", Entry: "builtin://homedash", Runtime: BuiltinRuntime, Category: "comms", Description: "Live dashboards for your home and this server: sensors, switches and system values at a glance.", Requires: []string{"homedash"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/homedash.svg"}},
		{ID: "meshcore", Name: "MeshCore", Version: "1.0.0", Icon: "radio", Entry: "builtin://meshcore", Runtime: BuiltinRuntime, Category: "comms", Description: "MeshCore direct and channel messaging, contacts and invitations.", Permissions: []string{"notifications"}},
		{ID: "zipper", Name: "Zipper", Version: "1.0.0", Icon: "zipper", Entry: "builtin://zipper", Runtime: BuiltinRuntime, Category: "system", Description: "ZIP archive manager — browse, extract, and create archives.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "pixel", Name: "Pixel", Version: "1.0.0", Icon: "pixel", Entry: "builtin://pixel", Runtime: BuiltinRuntime, Category: "creative", Description: "AI-powered image editor — create, edit, and enhance images.", Permissions: []string{"files:read", "files:write", "notifications"}},
		{ID: "synth-studio", Name: "Synth Studio", Version: "1.0.0", Icon: "synth-studio", Entry: "builtin://synth-studio", Runtime: BuiltinRuntime, Category: "creative", Description: "Arrange and record music with synthetic and MIDI instruments.", Permissions: []string{"files:read", "files:write", "notifications"}, Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/synth-studio.svg"}},
		{ID: "people", Name: "People", Version: "1.0.0", Icon: "users", Entry: "builtin://people", Runtime: BuiltinRuntime, Category: "office", Description: "Address book with knowledge graph integration and birthdays."},
		{ID: "galaxa-deluxe", Name: "Galaxa Deluxe", Version: "1.0.0", Icon: "galaxa-deluxe", Entry: "builtin://galaxa-deluxe", Runtime: BuiltinRuntime, Category: "games", Description: "Classic arcade space shooter — destroy enemy formations and beat the high score!"},
		{ID: "aura-drift", Name: "Aura Drift", Version: "1.0.0", Icon: "aura-drift", Entry: "builtin://aura-drift", Runtime: BuiltinRuntime, Category: "games", Description: "3D arcade racing with a 2D fallback, deterministic vehicle physics, a career, eight venues, tricks, 27 weapons and recorded sound.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/aura-drift.svg"}},
		{ID: "runenpfad", Name: "Runenpfad", Version: "1.0.0", Icon: "runenpfad", Entry: "builtin://runenpfad", Runtime: BuiltinRuntime, Category: "games", Description: "2D action platformer campaign across five worlds and twenty-five levels using the Game Maker sprite and sound packs.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/runenpfad/icon.svg"}},
		{ID: "startrader", Name: "StarTrader", Version: "1.0.0", Icon: "startrader", Entry: "builtin://startrader", Runtime: BuiltinRuntime, Category: "games", Description: "Space trading and combat across 64 seeded galaxies: living markets, factions at war, missions, 3D flight with a 2D tactical view and a Strudel soundtrack.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/startrader.svg"}},
		{ID: "aura-saga", Name: "AuraSaga", Version: "1.0.0", Icon: "aura-saga", Entry: "builtin://aura-saga", Runtime: BuiltinRuntime, Category: "games", Description: "Illustrated text adventures: type or click your way through branching stories with several endings, playable without AI.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/aura-saga.svg"}},
		{ID: "minigolf", Name: "AuraGolf", Version: "1.0.0", Icon: "gamepad", Entry: "builtin://minigolf", Runtime: BuiltinRuntime, Category: "games", Description: "Play 36 relaxing 3D minigolf holes solo or with friends on the same device.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/minigolf.svg"}},
		{ID: "voxel-territory", Name: "Voxel Territory", Version: "1.0.0", Icon: "voxel-territory", Entry: "builtin://voxel-territory", Runtime: BuiltinRuntime, Category: "games", Description: "Offline 8 versus 8 voxel FPS with two campaigns, six missions and fifteen autonomous teammates and opponents.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/voxel-territory.svg"}},
		{ID: "pinball", Name: "AuraPinball", Version: "1.0.0", Icon: "pinball", Entry: "builtin://pinball", Runtime: BuiltinRuntime, Category: "games", Description: "Four original 3D pinball tables with physical flippers, multiball, training and local multiplayer.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/pinball.svg"}},
		{ID: "chess", Name: "Chess", Version: "1.0.0", Icon: "chess", Entry: "builtin://chess", Runtime: BuiltinRuntime, Category: "games", Description: "Play chess against Stockfish or the AuraGo agent.", Permissions: []string{"notifications"}},
		{ID: "retro-games", Name: "Retro Games", Version: "1.0.0", Icon: "arcade", Entry: "builtin://retro-games", Runtime: BuiltinRuntime, Category: "games", Description: "Play classic DOS, arcade, console and home-computer games from archive.org in a window.", Requires: []string{"retro_games"}},
		{ID: "mission-control", Name: "Mission Control", Version: "1.0.0", Icon: "workflow", Entry: "builtin://mission-control", Runtime: BuiltinRuntime, Category: "ai", Description: "Create, plan, and manage agent missions with triggers and schedules.", Permissions: []string{"notifications"}},
		{ID: "easydrag", Name: "EasyDrag", Version: "1.0.0", Icon: "easydrag", Entry: "builtin://easydrag", Runtime: BuiltinRuntime, Category: "ai", Description: "Build automations visually: connect triggers, AI steps and integrations into flows that run as missions.", Permissions: []string{"notifications"}, Requires: []string{"flows"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "game-maker-studio", Name: "Game Maker Studio", Version: "1.0.0", Icon: "gamepad", Entry: "builtin://game-maker-studio", Runtime: BuiltinRuntime, Category: "creative", Description: "Create and refine offline 2D and 3D browser games with an isolated AuraGo agent.", Permissions: []string{"notifications"}, Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/game-maker-studio.svg"}},
		{ID: "forma-studio", Name: "Forma Studio", Version: "1.0.0", Icon: "cube", Entry: "builtin://forma-studio", Runtime: BuiltinRuntime, Category: "creative", Description: "Generate, preview and refine 3D models from text prompts.", Requires: []string{"forma"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/forma-studio.svg"}},
		{ID: "cyd-creator", Name: "CYD Creator", Version: "1.0.0", Icon: "cyd-creator", Entry: "builtin://cyd-creator", Runtime: BuiltinRuntime, Category: "dev", Description: "Design, code and build apps for Cheap Yellow Display boards with an isolated AuraGo agent.", Permissions: []string{"notifications"}, Requires: []string{"cyd_creator"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "ecalc", Name: "ECalc", Version: "1.0.0", Icon: "ecalc", Entry: "builtin://ecalc", Runtime: BuiltinRuntime, Category: "dev", Description: "Electronics formula collection: interactive calculators with schematics, live results and standard resistor values.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/ecalc.svg"}},
		{ID: "wasbas", Name: "WasBas", Version: "1.0.0", Icon: "wasbas", Entry: "builtin://wasbas", Runtime: BuiltinRuntime, Category: "dev", Description: "BASIC IDE: write, check and run QBasic-style programs compiled to WebAssembly, with projects in the workspace and ten demo programs.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/wasbas.svg"}},
		{ID: "wasbas-manual", Name: "WasBas Handbook", Version: "1.0.0", Icon: "wasbas-manual", Entry: "builtin://wasbas-manual", Runtime: BuiltinRuntime, Category: "dev", Description: "The WasBas BASIC handbook: a guided tour of the language, the complete reference and every error explained, with examples that open in the IDE.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/wasbas-manual.svg"}},
		{ID: "storymaker", Name: "Storymaker", Version: "1.0.0", Icon: "storymaker", Entry: "builtin://storymaker", Runtime: BuiltinRuntime, Category: "creative", Description: "Turn a topic into an explainer video: stage scenes with characters, props and environments, preview them live and export an MP4.", Permissions: []string{"files:read", "files:write", "notifications"}, Requires: []string{"storymaker"}, Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/storymaker.svg"}},
		{ID: "svg-magic", Name: "SVG Magic", Version: "1.0.0", Icon: "svg-magic", Entry: "builtin://svg-magic", Runtime: BuiltinRuntime, Category: "creative", Description: "Convert images to editable SVG with Unlimited-SVG.", Permissions: []string{"files:read", "files:write"}, Requires: []string{"svg_generator"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/svg-magic.svg"}},
		{ID: "chibi-sensei", Name: "Chibi Sensei", Version: "1.0.0", Icon: "chibi-sensei", Entry: "builtin://chibi-sensei", Runtime: BuiltinRuntime, Category: "ai", Description: "Train a small AI model on your own examples, guided step by step, and test it locally.", Permissions: []string{"files:read", "files:write", "notifications"}, Requires: []string{"chibi_sensei"}, Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/chibi-sensei.svg"}},
		{ID: "homepage-studio", Name: "Homepage Studio", Version: "1.0.0", Icon: "globe", Entry: "builtin://homepage-studio", Runtime: BuiltinRuntime, Category: "creative", Description: "AI-powered website builder with live preview.", Permissions: []string{"notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "detective", Name: "Detective", Version: "1.0.0", Icon: "search", Entry: "builtin://detective", Runtime: BuiltinRuntime, Category: "ai", Description: "Research topics with cited sources and export reports as Markdown, PDF or Word.", Permissions: []string{"notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "newspaper", Name: "Newspaper", Version: "1.0.0", Icon: "newspaper", Entry: "builtin://newspaper", Runtime: BuiltinRuntime, Category: "ai", Description: "Read your sourced personal daily newspaper and manage delivery.", Permissions: []string{"notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "beyond", Name: "Beyond", Version: "1.0.0", Icon: "chat", Entry: "builtin://beyond", Runtime: BuiltinRuntime, Category: "ai", Description: "Watch four AI experiments: a debate, a castaway, three raccoons sharing a disguise and an oracle meddling in village life.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/beyond/icon.webp"}},
		{ID: "mailer", Name: "Mailer", Version: "1.0.0", Icon: "mail", Entry: "builtin://mailer", Runtime: BuiltinRuntime, Category: "comms", Description: "Read and manage connected email accounts, drafts, and outgoing mail.", Permissions: []string{"notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "openscad", Name: "OpenSCAD", Version: "1.0.0", Icon: "openscad", Entry: "builtin://openscad", Runtime: BuiltinRuntime, Category: "creative", Description: "Script-based parametric CAD compiler with preview, STL export, and downloadable artifacts.", Permissions: []string{"files:read", "files:write", "notifications"}, Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "layerling", Name: "Layerling", Version: "1.214.0", Icon: "layerling", Entry: "builtin://layerling", Runtime: BuiltinRuntime, Category: "creative", Description: "Local interactive 3D CAD with Desktop projects and optional agent control.", Permissions: []string{"files:read", "files:write"}, Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/layerling.svg"}},
		{ID: "nasscad", Name: "NASSCAD", Version: "4.7.0", Icon: "nasscad", Entry: "builtin://nasscad", Runtime: BuiltinRuntime, Category: "creative", Description: "Offline browser-based 3D parametric CAD bundled locally — model parts, run booleans, and export STL, OBJ, or 3MF.", Metadata: map[string]string{"open_maximized": "true", "workspace_entry": "Apps/nasscad/index.html"}},
		{ID: "viewer", Name: "Viewer", Version: "1.0.0", Icon: "eye", Entry: "builtin://viewer", Runtime: BuiltinRuntime, Category: "office", Description: "Read-only viewer for documents, spreadsheets, PDFs, markdown and images.", Permissions: []string{"files:read"}, Internal: true},
		{ID: "pet-picker", Name: "Pet Picker", Version: "1.0.0", Icon: "heart", Entry: "builtin://pet-picker", Runtime: BuiltinRuntime, Category: "games", Description: "Choose and manage your desktop pet companions."},
		{ID: "infra", Name: "Infra", Version: "1.0.0", Icon: "infra", Entry: "builtin://infra", Runtime: BuiltinRuntime, Category: "system", Description: "Map and manage your homelab devices, networks and services on one shared map, with topology and list views.", Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/infra/icon.webp"}},
		{ID: "radar", Name: "Radar", Version: "1.0.0", Icon: "radar", Entry: "builtin://radar", Runtime: BuiltinRuntime, Category: "system", Description: "Intensive LAN network scanner with Quick and Deep discovery, live radar scope, topology map and device dossier.", Requires: []string{"radar"}, Metadata: map[string]string{"open_maximized": "true", "logo_path": "/img/desktop-icons/radar.svg"}},
		{ID: "docker-manager", Name: "Docker Manager", Version: "1.0.0", Icon: "docker-manager", Entry: "builtin://docker-manager", Runtime: BuiltinRuntime, Category: "system", Description: "Manage Docker on this server and on remote hosts: containers, logs and host connections in one window.", Requires: []string{"docker"}},
		{ID: "system-world", Name: "System World", Version: "1.0.0", Icon: "network", Entry: "builtin://system-world", Runtime: BuiltinRuntime, Category: "system", Description: "Immersive 3D world visualizing the living AuraGo system — integrations, knowledge graph, memory, missions, and agents in realtime.", Metadata: map[string]string{"open_maximized": "true"}},
		{ID: "noisemaker", Name: "Noisemaker", Version: "1.0.0", Icon: "audio", Entry: "builtin://noisemaker", Runtime: BuiltinRuntime, Category: "media", Description: "Create AI-generated songs Suno-style: ideas, styles, lyrics and covers.", Permissions: []string{"notifications"}},
		{ID: "log-viewer", Name: "Log Viewer", Version: "1.0.0", Icon: "monitor", Entry: "builtin://log-viewer", Runtime: BuiltinRuntime, Category: "dev", Description: "Browse and tail AuraGo log files with live streaming and filters."},
		{ID: "systemguard", Name: "SystemGuard", Version: "1.0.0", Icon: "monitor", Entry: "builtin://systemguard", Runtime: BuiltinRuntime, Category: "dev", Description: "Review Guardian decisions and passively check the AuraGo runtime for security risks.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/systemguard.svg"}},
		{ID: "turboflash", Name: "TurboFlash", Version: "1.0.0", Icon: "cpu", Entry: "builtin://turboflash", Runtime: BuiltinRuntime, Category: "dev", Description: "Flash and verify microcontroller firmware over a browser-local connection.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/turboflash.svg"}},
		{ID: "espsdr", Name: "ESPSDR", Version: "1.0.0", Icon: "espsdr", Entry: "builtin://espsdr", Runtime: BuiltinRuntime, Category: "dev", Description: "View live ESP32 spectra and waterfalls or install ESP-SDR firmware over USB.", Metadata: map[string]string{"logo_path": "/img/desktop-icons/espsdr.svg"}},
		{ID: "disk-management", Name: "Disk Management", Version: "1.0.0", Icon: "database", Entry: "builtin://disk-management", Runtime: BuiltinRuntime, Category: "dev", Description: "Inspect server drives and manage mount points."},
	}
	for i := range apps {
		apps[i].Builtin = true
		apps[i].Deletable = false
		apps[i].DockVisible = true
		apps[i].StartVisible = true
		if apps[i].ID == "viewer" || apps[i].ID == "openscad" {
			apps[i].DockVisible = false
			apps[i].StartVisible = false
		}
	}
	return apps
}
