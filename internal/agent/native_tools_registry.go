package agent

import (
	"path/filepath"
	"strings"

	"aurago/internal/config"

	openai "github.com/sashabaranov/go-openai"
)

func buildExecuteSkillProps(ff ToolFeatureFlags) map[string]interface{} {
	execSkillProps := map[string]interface{}{
		"skill": prop("string", "Name of the skill to execute (e.g. 'ddg_search', 'web_scraper', 'pdf_extractor', 'virustotal_scan')"),
		"skill_args": map[string]interface{}{
			"type":        "object",
			"description": "Arguments to pass to the skill as key-value pairs",
		},
	}
	if ff.PythonSecretInjectionEnabled {
		execSkillProps["vault_keys"] = map[string]interface{}{
			"type":        "array",
			"description": "List of vault secret key names to inject as AURAGO_SECRET_<KEY> environment variables. Only values the agent itself created through secrets_vault are accessible; UI, modal, system and legacy values remain hidden.",
			"items":       map[string]interface{}{"type": "string"},
		}
		execSkillProps["credential_ids"] = map[string]interface{}{
			"type":        "array",
			"description": "List of credential UUIDs to inject as AURAGO_CRED_<NAME>_USERNAME / _PASSWORD / _TOKEN environment variables. Only credentials with 'allow_python' enabled are accessible.",
			"items":       map[string]interface{}{"type": "string"},
		}
	}
	return execSkillProps
}

// builtinToolSchemas returns schemas for all built-in AuraGo tools.
// Optional feature tools (home_assistant, docker, co_agent) are only
// included when their corresponding feature is enabled in the config.
func builtinToolSchemas(ff ToolFeatureFlags) []openai.Tool {
	executePythonDesc := "Save and execute a Python script. Use for data processing, automation, calculations, and scripting tasks."
	if ff.SandboxEnabled {
		executePythonDesc = "Save and execute a Python script on the HOST system (unsandboxed). Use ONLY for persistent tools (save_tool), registered skills, or when execute_sandbox is unavailable. Prefer execute_sandbox for all other code execution."
	}
	if ff.IsolatedPythonExecution {
		executePythonDesc = "Execute a Python script in an isolated sandbox container (working directory /sandbox). The script cannot see agent workspace files, and files it writes are discarded after the run. Read, write and check workspace files with filesystem; put any file content the script needs into the code."
	}
	tools := buildCoreToolSchemas(ff, buildExecuteSkillProps(ff))
	tools = appendExecutionToolSchemas(tools, ff, executePythonDesc)
	tools = appendMemoryToolSchemas(tools, ff)
	tools = appendFindItToolSchemas(tools, ff)
	tools = appendNetworkRadarToolSchemas(tools, ff)
	tools = appendPlannerToolSchemas(tools, ff)
	tools = appendIntegrationToolSchemas(tools, ff)
	tools = appendStoreAppSchemas(tools, ff)
	tools = appendBrowserLinuxSchemas(tools, ff)
	tools = appendKaggleSchemas(tools, ff)
	tools = appendGogSchemas(tools, ff)
	tools = appendGameMakerToolSchemas(tools, ff)
	tools = replaceMegaToolSchemasWithFocused(tools, ff)
	tools = appendContentToolSchemas(tools, ff)
	tools = appendEdgeToolSchemas(tools, ff)
	return tools
}
func builtinToolSchemasCached(ff ToolFeatureFlags) []openai.Tool {
	if cached, ok := builtinToolSchemaCache.Load(ff); ok {
		if snapshot, ok := cached.(*nativeToolSchemaSnapshot); ok {
			return snapshot.FullSchemas()
		}
	}
	built := builtinToolSchemas(ff)
	snapshot := newNativeToolSchemaSnapshot(built)
	builtinToolSchemaCache.Store(ff, snapshot)
	return snapshot.FullSchemas()
}

// allBuiltinToolFeatureFlags returns a ToolFeatureFlags with every feature enabled.
// Used in tests to enumerate all possible tool schemas.
func allBuiltinToolFeatureFlags() ToolFeatureFlags {
	return ToolFeatureFlags{
		IsolatedPythonExecution: true, IsolatedShellExecution: true,
		HomeAssistantEnabled: true, DockerEnabled: true, CoAgentEnabled: true, SudoEnabled: true,
		RuViewEnabled:   true,
		KaggleEnabled:   true,
		WebhooksEnabled: true, ProxmoxEnabled: true, FrigateEnabled: true, Go2RTCEnabled: true, ThreeDPrinterEnabled: true, OllamaEnabled: true, TailscaleEnabled: true,
		AnsibleEnabled: true, InvasionControlEnabled: true, GitHubEnabled: true, HuggingFaceEnabled: true, MQTTEnabled: true, CydEnabled: true, NotificationEnabled: true,
		NodeREDEnabled: true, OliveTinEnabled: true, BeszelEnabled: true, FileBrowserEnabled: true, StirlingPDFEnabled: true, ZiroExportEnabled: true, AdGuardEnabled: true, UptimeKumaEnabled: true, GrafanaEnabled: true, MCPEnabled: true, ComposioEnabled: true, ManusEnabled: true, EvomapEnabled: true, SandboxEnabled: true, MeshCentralEnabled: true,
		HomepageEnabled: true, NetlifyEnabled: true, HereNowEnabled: true, TregEnabled: true, VercelEnabled: true, FirewallEnabled: true, EmailEnabled: true, AgentMailEnabled: true,
		CloudflareTunnelEnabled: true, GoogleWorkspaceEnabled: true, GogEnabled: true, OneDriveEnabled: true, WebDAVEnabled: true,
		VirusTotalEnabled: true, GolangciLintEnabled: true, ImageGenerationEnabled: true, MusicGenerationEnabled: true, VideoGenerationEnabled: true, TTSEnabled: true, RemoteControlEnabled: true, PackageManagerEnabled: true,
		AllowShell: true, AllowPython: true, AllowFilesystemWrite: true, AllowNetworkRequests: true,
		AllowRemoteShell: true, AllowSelfUpdate: true, HomepageAllowLocalServer: true,
		MemoryEnabled: true, KnowledgeGraphEnabled: true, SecretsVaultEnabled: true,
		SchedulerEnabled: true, NotesEnabled: true, MissionsEnabled: true, StopProcessEnabled: true,
		InventoryEnabled: true, MemoryMaintenanceEnabled: true, WOLEnabled: true,
		MediaRegistryEnabled: true, HomepageRegistryEnabled: true, ContactsEnabled: true,
		PlannerEnabled: true, JournalEnabled: true, MemoryAnalysisEnabled: true, DocumentCreatorEnabled: true, MediaConversionEnabled: true, VideoDownloadEnabled: true, VideoDownloadAllowDownload: true, VideoDownloadAllowTranscribe: true, SendYouTubeVideoEnabled: true,
		WorkspaceSearchEnabled: true,
		LearningsEnabled:       true, CodeGraphEnabled: true,
		WebCaptureEnabled: true, BrowserAutomationEnabled: true, SpaceAgentEnabled: true, VirtualDesktopEnabled: true, GameMakerEnabled: true, VirtualComputersEnabled: true, VirtualWorkspaceEnabled: true, VirtualComputerUIEnabled: true,
		OpenSCADEnabled: true, QRCodeEnabled: true, OfficeDocumentEnabled: true, OfficeWorkbookEnabled: true, NetworkPingEnabled: true, WebScraperEnabled: true,
		S3Enabled: true, NetworkScanEnabled: true, FormAutomationEnabled: true, UPnPScanEnabled: true,
		MeshCoreEnabled: true,
		RTLSDREnabled:   true,
		JellyfinEnabled: true, ChromecastEnabled: true, BluetoothEnabled: true, BluetoothWriteEnabled: true, BluetoothAudioEnabled: true,
		NetworkSharesEnabled: true, NetworkSharesCreateEnabled: true, NetworkSharesUpdateEnabled: true, NetworkSharesDeleteEnabled: true,
		SIPPhoneEnabled: true, SIPPhoneDialEnabled: true, SIPPhoneAnswerEnabled: true, SIPPhoneDTMFEnabled: true, SIPPhoneHangupEnabled: true,
		DiscordEnabled: true, TelegramEnabled: true, WhatsAppEnabled: true, AgoDeskChatEnabled: true, TrueNASEnabled: true,
		KoofrEnabled: true, FritzBoxSystemEnabled: true, FritzBoxNetworkEnabled: true,
		FritzBoxTelephonyEnabled: true, FritzBoxSmartHomeEnabled: true, FritzBoxStorageEnabled: true,
		FritzBoxTVEnabled: true, TelnyxSMSEnabled: true, TelnyxCallEnabled: true,
		SQLConnectionsEnabled: true, PythonSecretInjectionEnabled: true,
		LDAPEnabled: true, ObsidianEnabled: true,
		YepAPIEnabled: true, YepAPISEOEnabled: true, YepAPISERPEnabled: true,
		YepAPIScrapingEnabled: true, YepAPIYouTubeEnabled: true,
		YepAPITikTokEnabled: true, YepAPIInstagramEnabled: true,
		YepAPIAmazonEnabled: true,
		DaemonSkillsEnabled: true, PaperlessNGXEnabled: true, LocalWikipediaEnabled: true, RetroGamesEnabled: true, StorymakerEnabled: true, FindItEnabled: true, LayerlingEnabled: true, TubeWatchEnabled: true, BrowserLinuxEnabled: true, NetworkRadarEnabled: true,
		FormaEnabled: true,
	}
}

// builtinToolNames returns the name of every tool schema produced with the given feature flags.
func builtinToolNames(ff ToolFeatureFlags) []string {
	var names []string
	for _, s := range builtinToolSchemas(ff) {
		if s.Function != nil && s.Function.Name != "" {
			names = append(names, s.Function.Name)
		}
	}
	return names
}

func (ff ToolFeatureFlags) Key() string {
	parts := make([]string, 0, 96)
	appendToolFeatureKeyPart := func(name string, enabled bool) {
		if enabled {
			parts = append(parts, name)
		}
	}

	appendToolFeatureKeyPart("isolated_python", ff.IsolatedPythonExecution)
	appendToolFeatureKeyPart("isolated_shell", ff.IsolatedShellExecution)
	appendToolFeatureKeyPart("home_assistant", ff.HomeAssistantEnabled)
	appendToolFeatureKeyPart("docker", ff.DockerEnabled)
	appendToolFeatureKeyPart("co_agent", ff.CoAgentEnabled)
	appendToolFeatureKeyPart("sudo", ff.SudoEnabled)
	appendToolFeatureKeyPart("webhooks", ff.WebhooksEnabled)
	appendToolFeatureKeyPart("proxmox", ff.ProxmoxEnabled)
	appendToolFeatureKeyPart("frigate", ff.FrigateEnabled)
	appendToolFeatureKeyPart("go2rtc", ff.Go2RTCEnabled)
	appendToolFeatureKeyPart("ruview", ff.RuViewEnabled)
	appendToolFeatureKeyPart("rtl_sdr", ff.RTLSDREnabled)
	appendToolFeatureKeyPart("layerling", ff.LayerlingEnabled)
	appendToolFeatureKeyPart("local_wikipedia", ff.LocalWikipediaEnabled)
	appendToolFeatureKeyPart("retro_games", ff.RetroGamesEnabled)
	appendToolFeatureKeyPart("storymaker", ff.StorymakerEnabled)
	appendToolFeatureKeyPart("forma", ff.FormaEnabled)
	appendToolFeatureKeyPart("findit", ff.FindItEnabled)
	appendToolFeatureKeyPart("tubewatch", ff.TubeWatchEnabled)
	appendToolFeatureKeyPart("browser_linux", ff.BrowserLinuxEnabled)
	appendToolFeatureKeyPart("network_radar", ff.NetworkRadarEnabled)
	appendToolFeatureKeyPart("three_d_printer", ff.ThreeDPrinterEnabled)
	appendToolFeatureKeyPart("ollama", ff.OllamaEnabled)
	appendToolFeatureKeyPart("tailscale", ff.TailscaleEnabled)
	appendToolFeatureKeyPart("ansible", ff.AnsibleEnabled)
	appendToolFeatureKeyPart("invasion_control", ff.InvasionControlEnabled)
	appendToolFeatureKeyPart("github", ff.GitHubEnabled)
	appendToolFeatureKeyPart("huggingface", ff.HuggingFaceEnabled)
	appendToolFeatureKeyPart("kaggle", ff.KaggleEnabled)
	appendToolFeatureKeyPart("mqtt", ff.MQTTEnabled)
	appendToolFeatureKeyPart("cyd", ff.CydEnabled)
	appendToolFeatureKeyPart("notification", ff.NotificationEnabled)
	appendToolFeatureKeyPart("node_red", ff.NodeREDEnabled)
	appendToolFeatureKeyPart("olivetin", ff.OliveTinEnabled)
	appendToolFeatureKeyPart("beszel", ff.BeszelEnabled)
	appendToolFeatureKeyPart("filebrowser", ff.FileBrowserEnabled)
	appendToolFeatureKeyPart("stirling_pdf", ff.StirlingPDFEnabled)
	appendToolFeatureKeyPart("ziro_export", ff.ZiroExportEnabled)

	appendToolFeatureKeyPart("adguard", ff.AdGuardEnabled)
	appendToolFeatureKeyPart("uptime_kuma", ff.UptimeKumaEnabled)
	appendToolFeatureKeyPart("grafana", ff.GrafanaEnabled)
	appendToolFeatureKeyPart("mcp", ff.MCPEnabled)
	appendToolFeatureKeyPart("composio", ff.ComposioEnabled)
	appendToolFeatureKeyPart("manus", ff.ManusEnabled)
	appendToolFeatureKeyPart("evomap", ff.EvomapEnabled)
	appendToolFeatureKeyPart("sandbox", ff.SandboxEnabled)
	appendToolFeatureKeyPart("meshcentral", ff.MeshCentralEnabled)
	appendToolFeatureKeyPart("homepage", ff.HomepageEnabled)
	appendToolFeatureKeyPart("netlify", ff.NetlifyEnabled)
	appendToolFeatureKeyPart("here_now", ff.HereNowEnabled)
	appendToolFeatureKeyPart("treg", ff.TregEnabled)
	appendToolFeatureKeyPart("vercel", ff.VercelEnabled)
	appendToolFeatureKeyPart("firewall", ff.FirewallEnabled)
	appendToolFeatureKeyPart("email", ff.EmailEnabled)
	appendToolFeatureKeyPart("agentmail", ff.AgentMailEnabled)
	appendToolFeatureKeyPart("cloudflare_tunnel", ff.CloudflareTunnelEnabled)
	appendToolFeatureKeyPart("google_workspace", ff.GoogleWorkspaceEnabled)
	appendToolFeatureKeyPart("gog", ff.GogEnabled)
	appendToolFeatureKeyPart("onedrive", ff.OneDriveEnabled)
	appendToolFeatureKeyPart("webdav", ff.WebDAVEnabled)
	appendToolFeatureKeyPart("virustotal", ff.VirusTotalEnabled)
	appendToolFeatureKeyPart("golangci_lint", ff.GolangciLintEnabled)
	appendToolFeatureKeyPart("image_generation", ff.ImageGenerationEnabled)
	appendToolFeatureKeyPart("music_generation", ff.MusicGenerationEnabled)
	appendToolFeatureKeyPart("video_generation", ff.VideoGenerationEnabled)
	appendToolFeatureKeyPart("tts", ff.TTSEnabled)
	appendToolFeatureKeyPart("package_manager", ff.PackageManagerEnabled)
	appendToolFeatureKeyPart("remote_control", ff.RemoteControlEnabled)
	appendToolFeatureKeyPart("allow_shell", ff.AllowShell)
	appendToolFeatureKeyPart("allow_python", ff.AllowPython)
	appendToolFeatureKeyPart("allow_filesystem_write", ff.AllowFilesystemWrite)
	appendToolFeatureKeyPart("allow_network_requests", ff.AllowNetworkRequests)
	appendToolFeatureKeyPart("allow_remote_shell", ff.AllowRemoteShell)
	appendToolFeatureKeyPart("allow_self_update", ff.AllowSelfUpdate)
	appendToolFeatureKeyPart("homepage_local_server", ff.HomepageAllowLocalServer)
	appendToolFeatureKeyPart("memory", ff.MemoryEnabled)
	appendToolFeatureKeyPart("knowledge_graph", ff.KnowledgeGraphEnabled)
	appendToolFeatureKeyPart("secrets_vault", ff.SecretsVaultEnabled)
	appendToolFeatureKeyPart("scheduler", ff.SchedulerEnabled)
	appendToolFeatureKeyPart("notes", ff.NotesEnabled)
	appendToolFeatureKeyPart("missions", ff.MissionsEnabled)
	appendToolFeatureKeyPart("stop_process", ff.StopProcessEnabled)
	appendToolFeatureKeyPart("inventory", ff.InventoryEnabled)
	appendToolFeatureKeyPart("memory_maintenance", ff.MemoryMaintenanceEnabled)
	appendToolFeatureKeyPart("wol", ff.WOLEnabled)
	appendToolFeatureKeyPart("media_registry", ff.MediaRegistryEnabled)
	appendToolFeatureKeyPart("homepage_registry", ff.HomepageRegistryEnabled)
	appendToolFeatureKeyPart("contacts", ff.ContactsEnabled)
	appendToolFeatureKeyPart("planner", ff.PlannerEnabled)
	appendToolFeatureKeyPart("journal", ff.JournalEnabled)
	appendToolFeatureKeyPart("memory_analysis", ff.MemoryAnalysisEnabled)
	appendToolFeatureKeyPart("document_creator", ff.DocumentCreatorEnabled)
	appendToolFeatureKeyPart("media_conversion", ff.MediaConversionEnabled)
	appendToolFeatureKeyPart("video_download", ff.VideoDownloadEnabled)
	appendToolFeatureKeyPart("video_download_download", ff.VideoDownloadAllowDownload)
	appendToolFeatureKeyPart("video_download_transcribe", ff.VideoDownloadAllowTranscribe)
	appendToolFeatureKeyPart("workspace_search", ff.WorkspaceSearchEnabled)
	appendToolFeatureKeyPart("learnings", ff.LearningsEnabled)
	appendToolFeatureKeyPart("code_graph", ff.CodeGraphEnabled)
	appendToolFeatureKeyPart("send_youtube_video", ff.SendYouTubeVideoEnabled)
	appendToolFeatureKeyPart("web_capture", ff.WebCaptureEnabled)
	appendToolFeatureKeyPart("browser_automation", ff.BrowserAutomationEnabled)
	appendToolFeatureKeyPart("space_agent", ff.SpaceAgentEnabled)
	appendToolFeatureKeyPart("virtual_desktop", ff.VirtualDesktopEnabled)
	appendToolFeatureKeyPart("game_maker", ff.GameMakerEnabled)
	appendToolFeatureKeyPart("virtual_computers", ff.VirtualComputersEnabled)
	appendToolFeatureKeyPart("virtual_workspace", ff.VirtualWorkspaceEnabled)
	appendToolFeatureKeyPart("virtual_computer_ui", ff.VirtualComputerUIEnabled)
	appendToolFeatureKeyPart("openscad", ff.OpenSCADEnabled)
	appendToolFeatureKeyPart("qr_code", ff.QRCodeEnabled)
	appendToolFeatureKeyPart("office_document", ff.OfficeDocumentEnabled)
	appendToolFeatureKeyPart("office_workbook", ff.OfficeWorkbookEnabled)
	appendToolFeatureKeyPart("network_ping", ff.NetworkPingEnabled)
	appendToolFeatureKeyPart("web_scraper", ff.WebScraperEnabled)
	appendToolFeatureKeyPart("s3", ff.S3Enabled)
	appendToolFeatureKeyPart("network_scan", ff.NetworkScanEnabled)
	appendToolFeatureKeyPart("form_automation", ff.FormAutomationEnabled)
	appendToolFeatureKeyPart("upnp_scan", ff.UPnPScanEnabled)
	appendToolFeatureKeyPart("jellyfin", ff.JellyfinEnabled)
	appendToolFeatureKeyPart("obsidian", ff.ObsidianEnabled)
	appendToolFeatureKeyPart("chromecast", ff.ChromecastEnabled)
	appendToolFeatureKeyPart("meshcore", ff.MeshCoreEnabled)
	appendToolFeatureKeyPart("bluetooth", ff.BluetoothEnabled)
	appendToolFeatureKeyPart("bluetooth_write", ff.BluetoothWriteEnabled)
	appendToolFeatureKeyPart("bluetooth_audio", ff.BluetoothAudioEnabled)
	appendToolFeatureKeyPart("network_shares", ff.NetworkSharesEnabled)
	appendToolFeatureKeyPart("network_shares_create", ff.NetworkSharesCreateEnabled)
	appendToolFeatureKeyPart("network_shares_update", ff.NetworkSharesUpdateEnabled)
	appendToolFeatureKeyPart("network_shares_delete", ff.NetworkSharesDeleteEnabled)
	appendToolFeatureKeyPart("sip_phone", ff.SIPPhoneEnabled)
	appendToolFeatureKeyPart("sip_phone_dial", ff.SIPPhoneDialEnabled)
	appendToolFeatureKeyPart("sip_phone_answer", ff.SIPPhoneAnswerEnabled)
	appendToolFeatureKeyPart("sip_phone_dtmf", ff.SIPPhoneDTMFEnabled)
	appendToolFeatureKeyPart("sip_phone_hangup", ff.SIPPhoneHangupEnabled)
	appendToolFeatureKeyPart("discord", ff.DiscordEnabled)
	appendToolFeatureKeyPart("telegram", ff.TelegramEnabled)
	appendToolFeatureKeyPart("whatsapp", ff.WhatsAppEnabled)
	appendToolFeatureKeyPart("agodesk_chat", ff.AgoDeskChatEnabled)
	appendToolFeatureKeyPart("truenas", ff.TrueNASEnabled)
	appendToolFeatureKeyPart("koofr", ff.KoofrEnabled)
	appendToolFeatureKeyPart("fritzbox_system", ff.FritzBoxSystemEnabled)
	appendToolFeatureKeyPart("fritzbox_network", ff.FritzBoxNetworkEnabled)
	appendToolFeatureKeyPart("fritzbox_telephony", ff.FritzBoxTelephonyEnabled)
	appendToolFeatureKeyPart("fritzbox_smarthome", ff.FritzBoxSmartHomeEnabled)
	appendToolFeatureKeyPart("fritzbox_storage", ff.FritzBoxStorageEnabled)
	appendToolFeatureKeyPart("fritzbox_tv", ff.FritzBoxTVEnabled)
	appendToolFeatureKeyPart("telnyx_sms", ff.TelnyxSMSEnabled)
	appendToolFeatureKeyPart("telnyx_call", ff.TelnyxCallEnabled)
	appendToolFeatureKeyPart("sql_connections", ff.SQLConnectionsEnabled)
	appendToolFeatureKeyPart("python_secret_injection", ff.PythonSecretInjectionEnabled)
	appendToolFeatureKeyPart("daemon_skills", ff.DaemonSkillsEnabled)
	appendToolFeatureKeyPart("ldap", ff.LDAPEnabled)
	appendToolFeatureKeyPart("paperless_ngx", ff.PaperlessNGXEnabled)
	appendToolFeatureKeyPart("yepapi", ff.YepAPIEnabled)
	appendToolFeatureKeyPart("yepapi_seo", ff.YepAPISEOEnabled)
	appendToolFeatureKeyPart("yepapi_serp", ff.YepAPISERPEnabled)
	appendToolFeatureKeyPart("yepapi_scrape", ff.YepAPIScrapingEnabled)
	appendToolFeatureKeyPart("yepapi_youtube", ff.YepAPIYouTubeEnabled)
	appendToolFeatureKeyPart("yepapi_tiktok", ff.YepAPITikTokEnabled)
	appendToolFeatureKeyPart("yepapi_instagram", ff.YepAPIInstagramEnabled)
	appendToolFeatureKeyPart("yepapi_amazon", ff.YepAPIAmazonEnabled)

	return strings.Join(parts, "|")
}

func builtinToolNameSet(ff ToolFeatureFlags) map[string]struct{} {
	names := make(map[string]struct{})
	for _, name := range builtinToolNames(ff) {
		names[name] = struct{}{}
	}
	return names
}

func allBuiltinToolNameSet() map[string]struct{} {
	return builtinToolNameSet(allBuiltinToolFeatureFlags())
}

// ToolNamesFromConfig returns a best-effort list of built-in tool names
// derived solely from config (no runtime dependencies). Used by the mission
// preparation service to populate the available tools list.
func ToolNamesFromConfig(cfg *config.Config) []string {
	if cfg == nil {
		return nil
	}
	// Use the shared helper so this stays in sync with resolveToolFeatureState.
	// buildToolFlagsFromConfig already uses cfg.Runtime for environment-aware decisions.
	ff := buildToolFlagsFromConfig(cfg)
	return builtinToolNames(ff)
}

// ToolSummariesFromConfig returns tool names with short descriptions as
// "name: description" strings. Used by the mission preparation service
// so the LLM knows both the name and purpose of each available tool.
func ToolSummariesFromConfig(cfg *config.Config) []string {
	if cfg == nil {
		return nil
	}
	// Use the shared helper so this stays in sync with resolveToolFeatureState.
	// buildToolFlagsFromConfig already uses cfg.Runtime for environment-aware decisions.
	ff := buildToolFlagsFromConfig(cfg)
	schemas := builtinToolSchemas(ff)
	summaries := make([]string, 0, len(schemas))
	for _, s := range schemas {
		if s.Function == nil || s.Function.Name == "" {
			continue
		}
		desc := s.Function.Description
		if len(desc) > 120 {
			desc = desc[:117] + "..."
		}
		summaries = append(summaries, s.Function.Name+": "+desc)
	}
	return summaries
}

func customToolBuiltinCollisionName(name string, builtinNames map[string]struct{}) (string, bool) {
	candidates := []string{strings.TrimSpace(name)}
	if ext := filepath.Ext(name); ext != "" {
		candidates = append(candidates, strings.TrimSuffix(name, ext))
	}
	for _, candidate := range candidates {
		if candidate == "" {
			continue
		}
		if _, ok := builtinNames[candidate]; ok {
			return candidate, true
		}
	}
	return "", false
}
