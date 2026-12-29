package audit

type Capability string

const (
	CapabilityRead    Capability = "read"
	CapabilityWrite   Capability = "write"
	CapabilityChange  Capability = "change"
	CapabilityDelete  Capability = "delete"
	CapabilityExecute Capability = "execute"
	CapabilityNetwork Capability = "network"
	CapabilityHost    Capability = "host"
)

type ToolPermission struct {
	Name         string
	ConfigGate   string
	Capabilities []Capability
	ReadOnlyGate string
}

func ToolPermissionMatrix() []ToolPermission {
	return []ToolPermission{
		{Name: "gog_accounts", ConfigGate: "gog.enabled + account.agent_access", Capabilities: []Capability{CapabilityRead}},
		{Name: "gog_gmail", ConfigGate: "gog.enabled + account.agent_access + per-service grants including send + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_calendar", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_drive", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_docs", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_sheets", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_slides", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_contacts", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork}},
		{Name: "gog_tasks", ConfigGate: "gog.enabled + account.agent_access + per-service grants + shell/network runtime", ReadOnlyGate: "gog.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork}},
		{Name: "treg_catalog", ConfigGate: "treg.enabled + agent.allow_network_requests", Capabilities: []Capability{CapabilityRead, CapabilityNetwork}},
		{Name: "treg_call", ConfigGate: "treg.enabled + agent.allow_network_requests + treg.allowed_endpoints + treg_token", ReadOnlyGate: "treg.readonly + stored action class", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "treg_status", ConfigGate: "treg.enabled + agent.allow_network_requests + continuation grant", Capabilities: []Capability{CapabilityRead, CapabilityNetwork}},
		{Name: "api_request", ConfigGate: "agent.allow_network_requests", Capabilities: []Capability{CapabilityNetwork}},
		{Name: "call_webhook", ConfigGate: "webhooks.enabled", Capabilities: []Capability{CapabilityNetwork}},
		{Name: "chromecast", ConfigGate: "chromecast.enabled", ReadOnlyGate: "chromecast.read_only", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityNetwork}},
		{Name: "code_studio_workspace", ConfigGate: "virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled + saved Code Studio SSH workspace", ReadOnlyGate: "virtual_desktop.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityExecute, CapabilityNetwork}},
		{Name: "cyd_display", ConfigGate: "cyd.enabled", Capabilities: []Capability{CapabilityRead, CapabilityChange, CapabilityNetwork}},
		{Name: "send_notification", ConfigGate: "notifications.* or cyd.enabled", Capabilities: []Capability{CapabilityNetwork}},
		{Name: "composio_call", ConfigGate: "composio.enabled + composio_api_key", ReadOnlyGate: "composio.read_only", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "docker", ConfigGate: "docker.enabled", ReadOnlyGate: "docker.read_only", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityHost}},
		{Name: "execute_python", ConfigGate: "agent.allow_python", Capabilities: []Capability{CapabilityExecute, CapabilityHost}},
		{Name: "execute_shell", ConfigGate: "agent.allow_shell", Capabilities: []Capability{CapabilityExecute, CapabilityHost}},
		{Name: "execute_sudo", ConfigGate: "agent.sudo_enabled", Capabilities: []Capability{CapabilityExecute, CapabilityHost}},
		{Name: "file_editor", ConfigGate: "agent.allow_filesystem_write", Capabilities: []Capability{CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityHost}},
		{Name: "filesystem", ConfigGate: "agent.allow_filesystem_write", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityHost}},
		{Name: "home_assistant", ConfigGate: "home_assistant.enabled", Capabilities: []Capability{CapabilityRead, CapabilityChange, CapabilityNetwork}},
		{Name: "homepage", ConfigGate: "homepage.enabled", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork, CapabilityHost}},
		{Name: "here_now_sites", ConfigGate: "here_now.enabled", Capabilities: []Capability{CapabilityRead, CapabilityNetwork}},
		{Name: "here_now_site", ConfigGate: "here_now.enabled + granular permissions", ReadOnlyGate: "here_now.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "invasion_control", ConfigGate: "invasion.enabled", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityExecute, CapabilityNetwork, CapabilityHost}},
		{Name: "browser_linux", ConfigGate: "unkernel.enabled + unkernel.agent_access + published bridge + open browser Linux page with its \"Agent may control\" switch on; while unkernel.network.enabled also agent.allow_network_requests and the run's network permission (main agent only)", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityExecute, CapabilityNetwork}},
		{Name: "json_editor", ConfigGate: "agent.allow_filesystem_write", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityHost}},
		{Name: "local_wikipedia", ConfigGate: "local_wikipedia.enabled + local_wikipedia.agent_access + open edition", Capabilities: []Capability{CapabilityRead}},
		{Name: "retro_games", ConfigGate: "retro_games.enabled + retro_games.agent_access (play: virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled)", Capabilities: []Capability{CapabilityRead, CapabilityChange}},
		{Name: "storymaker", ConfigGate: "storymaker.enabled + storymaker.agent.enabled + virtual_desktop.enabled (open: virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled; A2A requests: status and list only)", ReadOnlyGate: "virtual_desktop.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange}},
		{Name: "ecalc", ConfigGate: "always on; open: virtual_desktop.enabled + virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled (A2A requests: search, describe, calculate, table, pinout, decode and encode only)", Capabilities: []Capability{CapabilityRead, CapabilityChange}},
		{Name: "wasbas", ConfigGate: "always on (check, run and docs with inline code); path reads: virtual_desktop.enabled; save, open: virtual_desktop.enabled + virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled (A2A requests: check, run and docs only)", ReadOnlyGate: "virtual_desktop.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange}},
		{Name: "tubewatch", ConfigGate: "virtual_desktop.enabled + virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled + running TubeWatch service (A2A requests: list_new and list_channels only)", ReadOnlyGate: "virtual_desktop.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete}},
		{Name: "manage_outgoing_webhooks", ConfigGate: "webhooks.enabled", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "manus", ConfigGate: "manus.enabled + manus_api_key", ReadOnlyGate: "manus.read_only", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityNetwork, CapabilityHost}},
		{Name: "meshcentral", ConfigGate: "meshcentral.enabled; wake/power: meshcentral.allow_power_actions; run_command: agent.allow_remote_shell", ReadOnlyGate: "meshcentral.readonly", Capabilities: []Capability{CapabilityRead, CapabilityChange, CapabilityExecute, CapabilityNetwork}},
		{Name: "netlify", ConfigGate: "netlify.enabled", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "remote_execution", ConfigGate: "agent.allow_remote_shell", Capabilities: []Capability{CapabilityExecute, CapabilityNetwork, CapabilityHost}},
		{Name: "secrets_vault", ConfigGate: "tools.secrets_vault.enabled", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityDelete}},
		{Name: "send_discord", ConfigGate: "discord.enabled", ReadOnlyGate: "discord.readonly", Capabilities: []Capability{CapabilityWrite, CapabilityNetwork}},
		{Name: "send_telegram", ConfigGate: "telegram.bot_token + telegram.telegram_user_id", ReadOnlyGate: "telegram.readonly", Capabilities: []Capability{CapabilityWrite, CapabilityNetwork}},
		{Name: "send_whatsapp", ConfigGate: "whatsapp.enabled + linked device", ReadOnlyGate: "whatsapp.readonly", Capabilities: []Capability{CapabilityWrite, CapabilityNetwork}},
		{Name: "fetch_discord", ConfigGate: "discord.enabled", ReadOnlyGate: "discord.readonly (blocks sending, not reading)", Capabilities: []Capability{CapabilityRead, CapabilityNetwork}},
		{Name: "list_discord_channels", ConfigGate: "discord.enabled + discord.guild_id", Capabilities: []Capability{CapabilityRead, CapabilityNetwork}},
		{Name: "transfer_remote_file", ConfigGate: "agent.allow_remote_shell", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityNetwork, CapabilityHost}},
		{Name: "truenas", ConfigGate: "truenas.enabled", ReadOnlyGate: "truenas.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "vercel", ConfigGate: "vercel.enabled", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityNetwork}},
		{Name: "video_download", ConfigGate: "tools.video_download.enabled", ReadOnlyGate: "tools.video_download.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityNetwork, CapabilityHost}},
		{Name: "virtual_desktop", ConfigGate: "virtual_desktop.allow_agent_control + tools.virtual_desktop.enabled", ReadOnlyGate: "virtual_desktop.readonly", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityExecute, CapabilityHost}},
		{Name: "workspace_search", ConfigGate: "workspace_search.enabled", Capabilities: []Capability{CapabilityRead, CapabilityHost}},
		{Name: "xml_editor", ConfigGate: "agent.allow_filesystem_write", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityHost}},
		{Name: "yaml_editor", ConfigGate: "agent.allow_filesystem_write", Capabilities: []Capability{CapabilityRead, CapabilityWrite, CapabilityChange, CapabilityDelete, CapabilityHost}},
	}
}

type HomeLabIntegration struct {
	Name                   string
	ConfigGate             string
	CredentialSource       string
	AllowsLocalNetwork     bool
	ReadOnlyGate           string
	HasWriteOrDelete       bool
	HasTestEndpoint        bool
	EnabledByDefault       bool
	DestructiveGuardConfig string
}

func HomeLabIntegrationMatrix() []HomeLabIntegration {
	return []HomeLabIntegration{
		{Name: "gog", ConfigGate: "gog.enabled + account/source/service grants + shell/network runtime", CredentialSource: "vault", ReadOnlyGate: "gog.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "adguard", ConfigGate: "adguard.enabled", CredentialSource: "config/vault", AllowsLocalNetwork: true, HasTestEndpoint: true},
		{Name: "chromecast", ConfigGate: "chromecast.enabled", CredentialSource: "none", AllowsLocalNetwork: true, ReadOnlyGate: "chromecast.read_only", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "dograh", ConfigGate: "dograh.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "dograh.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "docker", ConfigGate: "docker.enabled", CredentialSource: "docker socket", AllowsLocalNetwork: true, ReadOnlyGate: "docker.read_only", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "fritzbox", ConfigGate: "fritzbox.*.enabled", CredentialSource: "config/vault", AllowsLocalNetwork: true, HasTestEndpoint: true},
		{Name: "frigate", ConfigGate: "frigate.enabled", CredentialSource: "config/vault", AllowsLocalNetwork: true, ReadOnlyGate: "frigate.readonly", HasTestEndpoint: true},
		{Name: "home_assistant", ConfigGate: "home_assistant.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "home_assistant.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "jellyfin", ConfigGate: "jellyfin.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, HasTestEndpoint: true},
		{Name: "local_wikipedia", ConfigGate: "local_wikipedia.enabled", CredentialSource: "none"},
		{Name: "meshcentral", ConfigGate: "meshcentral.enabled; wake/power: meshcentral.allow_power_actions", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "meshcentral.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "mqtt", ConfigGate: "mqtt.enabled", CredentialSource: "config/vault", AllowsLocalNetwork: true, ReadOnlyGate: "mqtt.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "cyd", ConfigGate: "cyd.enabled", CredentialSource: "token-manager scope cyd", AllowsLocalNetwork: true, HasTestEndpoint: true},
		{Name: "obsidian", ConfigGate: "obsidian.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "obsidian.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "proxmox", ConfigGate: "proxmox.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "proxmox.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "tailscale", ConfigGate: "tailscale.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "tailscale.readonly", HasWriteOrDelete: true, HasTestEndpoint: true},
		{Name: "truenas", ConfigGate: "truenas.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, ReadOnlyGate: "truenas.readonly", HasWriteOrDelete: true, HasTestEndpoint: true, DestructiveGuardConfig: "truenas.allow_destructive"},
		{Name: "uptime_kuma", ConfigGate: "uptime_kuma.enabled", CredentialSource: "vault", AllowsLocalNetwork: true, HasTestEndpoint: true},
	}
}

type RouteContract struct {
	Pattern      string
	Methods      []string
	Auth         string
	Category     string
	ContentTypes []string
}

func RouteContractManifest() []RouteContract {
	return []RouteContract{
		{Pattern: "/api/tts/phonon/voices", Methods: []string{"GET"}, Auth: "session-admin", Category: "tts", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/tts/phonon/voices/", Methods: []string{"POST"}, Auth: "session-admin-csrf", Category: "tts", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/gog/", Methods: []string{"GET", "POST"}, Auth: "session-admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/desktop/integrations/gog/", Methods: []string{"GET", "POST"}, Auth: "session-or-desktop-admin-token", Category: "desktop", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/desktop/appearance", Methods: []string{"GET", "HEAD", "POST", "PUT", "DELETE"}, Auth: "session-or-desktop-admin-token", Category: "desktop", ContentTypes: []string{"application/json", "image/png", "image/svg+xml", "font/ttf", "font/otf", "font/woff", "font/woff2"}},
		{Pattern: "/api/desktop/svg-magic/", Methods: []string{"GET", "POST"}, Auth: "session-or-desktop-token", Category: "desktop", ContentTypes: []string{"application/json", "image/png", "image/jpeg", "text/event-stream"}},
		{Pattern: "/api/auth/", Methods: []string{"GET", "POST", "DELETE"}, Auth: "public-bootstrap", Category: "auth"},
		{Pattern: "/api/setup", Methods: []string{"GET", "POST"}, Auth: "public-bootstrap", Category: "setup", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/i18n", Methods: []string{"GET"}, Auth: "public", Category: "i18n"},
		{Pattern: "/api/openrouter/models", Methods: []string{"GET"}, Auth: "public", Category: "setup"},
		{Pattern: "/api/internal/", Methods: []string{"POST", "DELETE"}, Auth: "internal-loopback-token", Category: "internal"},
		{Pattern: "/api/remote/ws", Methods: []string{"GET"}, Auth: "remote-key-handshake", Category: "remote"},
		{Pattern: "/api/remote/download/", Methods: []string{"GET"}, Auth: "session", Category: "remote"},
		{Pattern: "/api/invasion/ws", Methods: []string{"GET"}, Auth: "hmac-handshake", Category: "invasion"},
		{Pattern: "/api/config", Methods: []string{"GET", "PUT"}, Auth: "session", Category: "config", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/config/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "config"},
		{Pattern: "/api/providers", Methods: []string{"GET", "PUT"}, Auth: "session", Category: "config", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/vault", Methods: []string{"GET", "POST", "DELETE"}, Auth: "session", Category: "secrets", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/credentials", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "secrets", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/tokens", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "secrets", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/webhooks", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "webhooks", ContentTypes: []string{"application/json"}},
		{Pattern: "/webhook/", Methods: []string{"POST"}, Auth: "webhook-token", Category: "webhooks"},
		{Pattern: "/api/missions", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "missions", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/missions/v2", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "missions", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/skills", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "skills", ContentTypes: []string{"application/json", "multipart/form-data"}},
		{Pattern: "/api/media", Methods: []string{"GET", "POST", "DELETE"}, Auth: "session", Category: "media", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/image-gallery", Methods: []string{"GET", "DELETE"}, Auth: "session", Category: "media", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/knowledge", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "knowledge"},
		{Pattern: "/api/knowledge-graph", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "knowledge", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/debug/", Methods: []string{"GET", "POST"}, Auth: "session", Category: "debug"},
		{Pattern: "/api/dashboard/audit", Methods: []string{"GET", "DELETE"}, Auth: "session-admin-delete", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/dashboard/audit/", Methods: []string{"DELETE"}, Auth: "session-admin-delete", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/dashboard/cronjobs", Methods: []string{"GET", "PUT"}, Auth: "session-admin", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/dashboard/cronjobs/", Methods: []string{"DELETE"}, Auth: "session-admin-delete", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/dashboard/summary", Methods: []string{"GET"}, Auth: "session-admin", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/cron", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session-admin", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/cron/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session-admin", Category: "dashboard", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/dashboard/", Methods: []string{"GET", "POST"}, Auth: "session", Category: "dashboard"},
		{Pattern: "/api/indexing/", Methods: []string{"GET", "POST", "PATCH", "DELETE"}, Auth: "session", Category: "knowledge"},
		{Pattern: "/api/plans", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "planner", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/todos", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "planner", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/devices", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "inventory", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/remote/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "remote", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/invasion/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session-or-internal-token", Category: "invasion", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/truenas/", Methods: []string{"GET", "POST", "DELETE"}, Auth: "session", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/containers", Methods: []string{"GET", "POST", "DELETE"}, Auth: "session-admin", Category: "integration", ContentTypes: []string{"application/json", "websocket"}},
		{Pattern: "/api/docker-manager/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session-admin", Category: "integration", ContentTypes: []string{"application/json", "text/event-stream", "websocket"}},
		// HomeDash desktop API: dashboards CRUD (DELETE), commands, SSE stream, camera snapshots (internal/server/homedash_routes.go).
		{Pattern: "/api/desktop/homedash/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session-or-desktop-admin-token", Category: "homedash", ContentTypes: []string{"application/json", "text/event-stream", "image/jpeg"}},
		{Pattern: "/api/desktop/local-wikipedia/", Methods: []string{"GET", "HEAD"}, Auth: "session-or-desktop-token", Category: "local-wikipedia", ContentTypes: []string{"application/json", "zim-content"}},
		// TubeWatch desktop API: channels CRUD (PATCH, DELETE), Takeout CSV import, cached thumbnails (internal/server/tubewatch_handlers.go).
		{Pattern: "/api/desktop/tubewatch/", Methods: []string{"GET", "POST", "PUT", "PATCH", "DELETE"}, Auth: "session-or-desktop-token", Category: "tubewatch", ContentTypes: []string{"application/json", "text/csv", "multipart/form-data", "image/jpeg", "image/png", "image/webp"}},
		{Pattern: "/api/desktop/", Methods: []string{"GET", "POST", "PUT"}, Auth: "session", Category: "desktop", ContentTypes: []string{"application/json", "websocket"}},
		// Code Studio. Sockets and SSH workspaces need more than the method's scope: the handlers check it.
		{Pattern: "/api/code-studio/", Methods: []string{"GET", "POST", "PUT", "PATCH", "DELETE"}, Auth: "session-or-desktop-token", Category: "desktop", ContentTypes: []string{"application/json", "multipart/form-data", "application/octet-stream", "websocket"}},
		// Ports of a Code Studio workspace in path mode. codeStudioPortMiddleware answers them before the login and the routes: the token in the path is the capability.
		{Pattern: "/code-studio-port/", Methods: []string{"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}, Auth: "port-capability-token", Category: "desktop", ContentTypes: []string{"proxy", "websocket", "text/event-stream"}},
		{Pattern: "/api/virtual-computers/", Methods: []string{"GET", "POST", "DELETE"}, Auth: "session-or-desktop-token", Category: "desktop", ContentTypes: []string{"application/json", "websocket", "proxy"}},
		{Pattern: "/api/ecalc/catalog", Methods: []string{"GET"}, Auth: "session", Category: "desktop", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/daemons", Methods: []string{"GET", "POST"}, Auth: "session", Category: "skills"},
		{Pattern: "/api/sql-connections", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/dograh/", Methods: []string{"GET", "POST"}, Auth: "session", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/omniroute/", Methods: []string{"GET", "POST"}, Auth: "session", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/composio/", Methods: []string{"GET", "POST", "PUT"}, Auth: "session", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/treg/", Methods: []string{"GET", "POST"}, Auth: "session-admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/manus/", Methods: []string{"GET", "POST"}, Auth: "session", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/local-llm/", Methods: []string{"GET", "POST"}, Auth: "session-admin", Category: "local-llm", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/local-wikipedia/", Methods: []string{"GET", "POST"}, Auth: "session-admin", Category: "local-wikipedia", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/setup/local-llm/", Methods: []string{"GET", "POST"}, Auth: "public-setup-csrf-or-job-token", Category: "setup", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/mcp", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "mcp", ContentTypes: []string{"application/json"}},
		{Pattern: "/mcp", Methods: []string{"POST"}, Auth: "bearer-token", Category: "mcp"},
		// Store LLM relay: in authBypassSubtrees, every request carries the Store app token (internal/server/store_llm_relay.go).
		{Pattern: "/api/store-llm/deeptutor/v1/", Methods: []string{"GET", "POST"}, Auth: "store-relay-token", Category: "store", ContentTypes: []string{"application/json", "text/event-stream"}},
		{Pattern: "/api/chromecast/discover", Methods: []string{"GET"}, Auth: "session-admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/chromecast/test", Methods: []string{"POST"}, Auth: "session-admin", Category: "integration", ContentTypes: []string{"application/json"}},
		// Browser Linux (internal/server/unkernel_routes.go): the Wisp WebSocket (guest network), the agent bridge WebSocket and the status JSON, session only.
		{Pattern: "/api/unkernel/", Methods: []string{"GET"}, Auth: "session", Category: "desktop", ContentTypes: []string{"application/json", "websocket"}},
		{Pattern: "/api/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "misc"},
		{Pattern: "/desktop", Methods: []string{"GET"}, Auth: "session", Category: "desktop"},
		{Pattern: "/files/desktop/", Methods: []string{"GET"}, Auth: "session", Category: "desktop"},
		// Browser Linux page (internal/unkernel): the vendored unkernel page and its pinned release files, session only.
		{Pattern: "/unkernel/", Methods: []string{"GET", "HEAD"}, Auth: "session", Category: "desktop"},
		{Pattern: "/", Methods: []string{"GET"}, Auth: "public-static", Category: "ui"},
		{Pattern: "/events", Methods: []string{"GET"}, Auth: "session", Category: "sse"},
		{Pattern: "/history", Methods: []string{"GET"}, Auth: "session", Category: "chat"},
		{Pattern: "/clear", Methods: []string{"DELETE"}, Auth: "session", Category: "chat"},
		{Pattern: "/notifications", Methods: []string{"GET"}, Auth: "session", Category: "notifications"},
		{Pattern: "/notifications/read", Methods: []string{"POST"}, Auth: "session", Category: "notifications"},
		{Pattern: "/api/system/notifications", Methods: []string{"GET"}, Auth: "session", Category: "notifications"},
		{Pattern: "/api/system/notifications/read", Methods: []string{"POST"}, Auth: "session", Category: "notifications"},
		{Pattern: "/api/telegram/status", Methods: []string{"GET"}, Auth: "session", Category: "notifications"},
		{Pattern: "/api/telegram/test", Methods: []string{"POST"}, Auth: "admin", Category: "notifications"},
		{Pattern: "/api/telegram/test-connection", Methods: []string{"POST"}, Auth: "admin", Category: "notifications"},
		{Pattern: "/api/whatsapp/status", Methods: []string{"GET"}, Auth: "admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/whatsapp/link", Methods: []string{"GET", "POST"}, Auth: "admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/whatsapp/logout", Methods: []string{"POST"}, Auth: "admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/whatsapp/test", Methods: []string{"POST"}, Auth: "admin", Category: "integration", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/discord/test", Methods: []string{"POST"}, Auth: "admin", Category: "integration"},
		{Pattern: "/api/health/discord", Methods: []string{"GET"}, Auth: "session", Category: "integration"},
		{Pattern: "/api/cyd/snapshot", Methods: []string{"GET"}, Auth: "bearer-scope-cyd", Category: "cyd"},
		{Pattern: "/api/cyd/heartbeat", Methods: []string{"POST"}, Auth: "bearer-scope-cyd", Category: "cyd", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/cyd/ack", Methods: []string{"POST"}, Auth: "bearer-scope-cyd", Category: "cyd", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/cyd/ws", Methods: []string{"GET"}, Auth: "bearer-scope-cyd", Category: "cyd", ContentTypes: []string{"websocket"}},
		{Pattern: "/api/cyd/speak/", Methods: []string{"GET"}, Auth: "bearer-scope-cyd", Category: "cyd"},
		{Pattern: "/api/cyd/persona", Methods: []string{"GET"}, Auth: "bearer-scope-cyd", Category: "cyd"},
		{Pattern: "/api/cyd/status", Methods: []string{"GET"}, Auth: "session", Category: "cyd"},
		{Pattern: "/api/cyd/test", Methods: []string{"POST"}, Auth: "session", Category: "cyd", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/cyd/firmware/status", Methods: []string{"GET"}, Auth: "session", Category: "cyd"},
		{Pattern: "/api/cyd/firmware/provision", Methods: []string{"POST"}, Auth: "session", Category: "cyd", ContentTypes: []string{"application/json"}},
		{Pattern: "/api/cyd/firmware/", Methods: []string{"GET"}, Auth: "session", Category: "cyd"},
		{Pattern: "/v1/chat/completions", Methods: []string{"POST"}, Auth: "session-or-api-key", Category: "llm", ContentTypes: []string{"application/json"}},
	}
}

type NetworkClientUse struct {
	Path           string
	Classification string
	RequiresSSRF   bool
	AllowsLocalNet bool
	Credentialed   bool
}

func NetworkClientInventory() []NetworkClientUse {
	return []NetworkClientUse{
		{Path: "internal/storeapps/", Classification: "administrator-selected-store-api-same-origin-bounded-no-mutation-retry", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/kaggle/", Classification: "fixed-kaggle-api-no-credentialed-redirects-and-public-storage-transfers", RequiresSSRF: true, Credentialed: true},
		{Path: "internal/phonon/", Classification: "fixed-pinned-public-voice-downloads-with-allowlisted-https-redirects"},
		{Path: "internal/storymaker/render/browser.go", Classification: "fixed-pinned-sha256-chromium-archive-download"},
		{Path: "internal/decisions/", Classification: "pinned-model-downloads-and-authenticated-private-scoring-runtime", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/gog/", Classification: "fixed-google-oauth-same-origin-and-checksummed-release-download", RequiresSSRF: true, Credentialed: true},
		{Path: "internal/mailer/gmail_adapter.go", Classification: "fixed-google-gmail-api-same-origin-redirects", Credentialed: true},
		{Path: "internal/tools/treg.go", Classification: "fixed-treg-api-public-only-no-redirects-no-replay", RequiresSSRF: true, Credentialed: true},
		{Path: "internal/tools/treg_media.go", Classification: "public-media-download-without-credentials", RequiresSSRF: true},
		{Path: "internal/tools/treg_tasks.go", Classification: "server-bound-treg-continuation-public-host-validation", RequiresSSRF: true},
		{Path: "internal/acestep/", Classification: "digest-pinned-managed-docker-runtime-private-api-and-native-loopback-adapter", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/webassets/", Classification: "fixed-pinned-release-download-with-allowlisted-https-redirects"},
		{Path: "cmd/aurago/", Classification: "internal-loopback-and-configured-cron", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/a2a/", Classification: "configured-agent-endpoint", Credentialed: true},
		{Path: "internal/agent/", Classification: "agent-managed-http-tools", RequiresSSRF: true, AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/agentmail/", Classification: "configured-agentmail-api", Credentialed: true},
		{Path: "internal/desktopstore/", Classification: "allowlisted-catalog-logo-fetch", RequiresSSRF: true},
		{Path: "internal/discord/", Classification: "configured-messaging", Credentialed: true},
		{Path: "internal/whatsapp/", Classification: "fixed-whatsapp-web-multidevice-websocket-and-media-hosts-owner-only", Credentialed: true},
		{Path: "internal/dockerutil/", Classification: "local-docker-engine-control-for-aurago-owned-services", AllowsLocalNet: true},
		{Path: "internal/diskmanagement/local.go", Classification: "authenticated-host-volume-ipc-over-fixed-local-transport-without-redirects", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/rtlsdr/", Classification: "owned-unix-socket-receiver-and-managed-docker-image", AllowsLocalNet: true},
		{Path: "internal/embeddings/", Classification: "pinned-model-runtime-download-and-managed-local-sidecar", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/chibisensei/chatrt/", Classification: "pinned-llama-cpp-runtime-download-and-authenticated-loopback-chat-child", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/svggen/", Classification: "pinned-unlimited-svg-model-download-and-authenticated-loopback-llama-child", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/onnxrt/", Classification: "fixed-pinned-runtime-and-model-download-https-only-redirects"},
		{Path: "internal/fritzbox/", Classification: "local-home-lab", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/huggingface/", Classification: "configured-huggingface-api", Credentialed: true},
		{Path: "internal/httporigin/", Classification: "same-origin-redirect-policy-client-constructor"},
		{Path: "internal/homedash/sources/hass/", Classification: "configured-home-assistant-websocket-same-origin", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/invasion/", Classification: "managed-remote-nest", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/jellyfin/", Classification: "configured-media-server", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/launchpad/", Classification: "user-requested-icon-fetch", RequiresSSRF: true},
		{Path: "internal/llm/", Classification: "provider-api", Credentialed: true},
		{Path: "internal/localllm/", Classification: "fixed-pinned-model-download-docker-control-and-private-loopback-sidecar", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/localwiki/", Classification: "fixed-kiwix-catalog-meta4-and-mirror-download-https-only-redirects"},
		{Path: "internal/ruview/", Classification: "saved-origin-no-redirects-explicit-lan-and-verified-runtime-download", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/rustfs/", Classification: "digest-pinned-managed-docker-private-s3-signed-native-admin-no-redirects", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/retrogames/", Classification: "fixed-archive-org-scrape-api-strict-public-no-redirects", RequiresSSRF: true},
		{Path: "internal/manus/", Classification: "fixed-manus-api-and-presigned-file-transfer", RequiresSSRF: true, Credentialed: true},
		{Path: "internal/media/", Classification: "public-answer-images-and-permission-gated-explicit-file-transfers", RequiresSSRF: true, AllowsLocalNet: true},
		{Path: "internal/memory/", Classification: "provider-api", Credentialed: true},
		{Path: "internal/meshcentral/", Classification: "configured-home-lab", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/obsidian/", Classification: "configured-local-api", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/onvif/", Classification: "bounded-private-onvif-discovery-and-setup", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/prompts/", Classification: "tokenizer-download", RequiresSSRF: true},
		{Path: "internal/radar/", Classification: "validated-private-ip-read-only-lan-probes-and-upnp-descriptions-no-redirects-no-credentials", RequiresSSRF: true, AllowsLocalNet: true},
		{Path: "internal/realtimespeech/", Classification: "fixed-realtime-speech-provider-api", Credentialed: true},
		{Path: "internal/rocketchat/", Classification: "configured-messaging", Credentialed: true},
		{Path: "internal/security/", Classification: "ssrf-policy-implementation", RequiresSSRF: true},
		{Path: "internal/server/", Classification: "server-handler-loopback-public-rss-retrieval-and-configured-newspaper-smtp-telegram-delivery", RequiresSSRF: true, AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/server/desktop_infra_sources.go", Classification: "infra-atlas-read-only-observations-from-configured-docker-proxmox-and-fritzbox-adapters", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/speechlab/", Classification: "configured-private-speech-sidecar", AllowsLocalNet: true},
		{Path: "internal/telegram/", Classification: "telegram-api", Credentialed: true},
		{Path: "internal/telnyx/", Classification: "telnyx-api", Credentialed: true},
		{Path: "internal/tools/homepage_remote.go", Classification: "homepage-target-scoped-observation", RequiresSSRF: true, AllowsLocalNet: true},
		{Path: "internal/tools/", Classification: "tool-specific-network-policy", RequiresSSRF: true, AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/truenas/", Classification: "configured-home-lab", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/tubewatch/", Classification: "allowlisted-youtube-feed-page-oembed-and-image-hosts-strict-public-https-allowlisted-redirects", RequiresSSRF: true},
		{Path: "internal/setup/disk.go", Classification: "pinned-disk-service-release", Credentialed: false},
		{Path: "internal/updater/", Classification: "github-release-check", Credentialed: false},
		{Path: "internal/virtualcomputers/", Classification: "configured-private-boringd-control-plane", AllowsLocalNet: true, Credentialed: true},
		{Path: "internal/webhooks/", Classification: "user-configured-outgoing-webhook", RequiresSSRF: true, Credentialed: true},
		{Path: "internal/zim/zimtest/fixture.go", Classification: "opt-in-pinned-test-fixture-download-sha256-verified"},
		{Path: "scripts/", Classification: "developer-helper-download", RequiresSSRF: true},
	}
}

type DBMigrationDomain struct {
	Domain               string
	PackagePath          string
	SchemaVersioned      bool
	HasLegacyFixtureTest bool
	OwnsRuntimeData      bool
}

func DBMigrationManifest() []DBMigrationDomain {
	return []DBMigrationDomain{
		{Domain: "homepage-registry", PackagePath: "internal/tools", SchemaVersioned: true, HasLegacyFixtureTest: true, OwnsRuntimeData: true},
		{Domain: "contacts", PackagePath: "internal/contacts", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "credentials", PackagePath: "internal/credentials", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "inventory", PackagePath: "internal/inventory", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "findit", PackagePath: "internal/findit", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "infra", PackagePath: "internal/infra", SchemaVersioned: true, OwnsRuntimeData: false},
		{Domain: "manus", PackagePath: "internal/manus", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "planner", PackagePath: "internal/planner", SchemaVersioned: true, HasLegacyFixtureTest: true, OwnsRuntimeData: true},
		{Domain: "remote", PackagePath: "internal/remote", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "memory-short-term", PackagePath: "internal/memory", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "cheatsheets", PackagePath: "internal/tools", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "mission-preparation", PackagePath: "internal/tools", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "newspaper", PackagePath: "internal/newspaper", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "tubewatch", PackagePath: "internal/tubewatch", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "flows", PackagePath: "internal/flows", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "code-history", PackagePath: "internal/codehistory", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "media-registry", PackagePath: "internal/tools", SchemaVersioned: false, OwnsRuntimeData: true},
		{Domain: "skills-registry", PackagePath: "internal/tools", SchemaVersioned: false, OwnsRuntimeData: true},
		{Domain: "system-tasks", PackagePath: "internal/tools", SchemaVersioned: false, OwnsRuntimeData: true},
		{Domain: "virtual-desktop", PackagePath: "internal/desktop", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "rtl-sdr", PackagePath: "internal/rtlsdr", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "virtual-computers", PackagePath: "internal/virtualcomputers", SchemaVersioned: true, OwnsRuntimeData: true},
		{Domain: "workspace-search", PackagePath: "internal/services", SchemaVersioned: false, OwnsRuntimeData: true},
	}
}

type SecurityBoundary struct {
	Name         string
	Boundary     string
	Enforcement  string
	TestCoverage string
}

func SecurityBoundaryManifest() []SecurityBoundary {
	return []SecurityBoundary{
		{
			Name:         "registered-secret-scrub",
			Boundary:     "security.RegisterSensitive -> security.Scrub -> chat/tool-visible output",
			Enforcement:  "registered literals plus fragmented, hex, and base64 variants are replaced with a visible placeholder",
			TestCoverage: "internal/security/scrubber_test.go and internal/audit cross-package sentinel",
		},
		{
			Name:         "sandbox-env-filter",
			Boundary:     "parent process environment -> sandbox helper and child process environment",
			Enforcement:  "sandbox.FilterEnv removes AuraGo, provider, token, password, secret, and credential env vars",
			TestCoverage: "internal/sandbox/sandbox_test.go and internal/audit cross-package sentinel",
		},
		{
			Name:         "python-vault-key-denylist",
			Boundary:     "vault secret key request -> Python execution secret injection",
			Enforcement:  "tools.IsPythonAccessibleSecret blocks system/integration-managed exact keys and prefixes",
			TestCoverage: "internal/tools/python_secrets_test.go and internal/audit cross-package sentinel",
		},
		{
			Name:         "skill-test-secret-denylist",
			Boundary:     "skill registry vault_keys -> /api/skills/{id}/test execution secrets",
			Enforcement:  "server.loadPlainSkillSecrets delegates to tools.IsPythonAccessibleSecret before reading vault values",
			TestCoverage: "internal/server/skills_handlers_execution_test.go",
		},
		{
			Name:         "vault-api-values-hidden",
			Boundary:     "vault storage -> REST/UI configuration and secret listing responses",
			Enforcement:  "vault list endpoints return keys/metadata or masked indicators, never raw secret values",
			TestCoverage: "internal/server/vault_handlers_test.go, provider_handlers_test.go, webhook_handlers_test.go",
		},
		{
			Name:         "local-llm-runtime-key-volume",
			Boundary:     "Vault local_llm_runtime_api_key -> managed llama.cpp sidecar",
			Enforcement:  "Docker archive seeds a mode-0600 UID/GID-65532 file into an ephemeral protected volume mounted read-only; no environment, argument, log, YAML, or API exposure",
			TestCoverage: "internal/localllm/localllm_test.go and internal/agent/local_llm_docker_protection_test.go",
		},
		{
			Name:         "external-data-wrapper",
			Boundary:     "untrusted external messages/content -> LLM prompt input",
			Enforcement:  "security.IsolateExternalData wraps content and escapes nested external_data tags",
			TestCoverage: "internal/security/guardian_test.go and internal/audit messaging ingress manifest",
		},
		{
			Name:         "tool-output-scrub",
			Boundary:     "tool stdout/stderr/errors -> agent response stream",
			Enforcement:  "dispatch paths call security.Scrub before composing user-visible tool output",
			TestCoverage: "internal/agent dispatch tests and internal/audit cross-package sentinel",
		},
	}
}

type HostIsolationBoundary struct {
	Name         string
	Enforcement  string
	ConfigGate   string
	PlatformGate string
	TestCoverage string
	HostEffect   bool
}

func HostIsolationBoundaryManifest() []HostIsolationBoundary {
	return []HostIsolationBoundary{
		{
			Name:         "filesystem-workspace-resolver",
			Enforcement:  "tools.secureResolve resolves user paths under the workspace and rejects traversal outside the project root",
			ConfigGate:   "agent.allow_filesystem_write for mutating operations",
			TestCoverage: "internal/tools/filesystem_test.go",
			HostEffect:   true,
		},
		{
			Name:         "file-editor-workspace-resolver",
			Enforcement:  "file/json/yaml/xml/toml editors use tools.secureResolve before reading or writing files",
			ConfigGate:   "agent.allow_filesystem_write",
			TestCoverage: "internal/tools/*_editor_test.go and internal/agent/dispatch_filesystem.go permission tests",
			HostEffect:   true,
		},
		{
			Name:         "agent-filesystem-host-effect-canary",
			Enforcement:  "agent dispatch routes filesystem and file_editor requests through workspace/project resolvers and rejects absolute outside-host writes before touching the target",
			ConfigGate:   "agent.allow_filesystem_write",
			TestCoverage: "internal/agent/dispatch_filesystem_test.go:TestDispatchFilesystemRejectsOutsideHostWriteCanary",
			HostEffect:   true,
		},
		{
			Name:         "python-working-directory",
			Enforcement:  "Python execution writes temporary files and runs inside cfg.Directories.WorkspaceDir",
			ConfigGate:   "agent.allow_python",
			TestCoverage: "internal/tools/python_secrets_test.go and internal/agent/dispatch_python tests",
			HostEffect:   true,
		},
		{
			Name:         "shell-privilege-wrapper-block",
			Enforcement:  "tools.ValidateShellCommandPolicy rejects privilege wrappers and high-risk host operations before shell start",
			ConfigGate:   "agent.allow_shell",
			TestCoverage: "internal/tools/shell_test.go",
			HostEffect:   true,
		},
		{
			Name:         "sudo-feature-gate",
			Enforcement:  "agent dispatch requires sudo_enabled, no-new-privileges availability, and ProtectSystem compatibility before ExecuteSudo",
			ConfigGate:   "agent.sudo_enabled and agent.sudo_unrestricted",
			PlatformGate: "not Windows, not Docker/no_new_privileges, ProtectSystem-aware",
			TestCoverage: "internal/agent/dispatch_shell.go static guard and internal/tools/shell_test.go",
			HostEffect:   true,
		},
		{
			Name:         "remote-file-allowed-dirs",
			Enforcement:  "cmd/remote executor validates resolved artifact paths against allowed directories",
			ConfigGate:   "agent.allow_remote_shell",
			TestCoverage: "cmd/remote/executor_test.go",
			HostEffect:   true,
		},
		{
			Name:         "sandbox-helper-env-filter",
			Enforcement:  "sandbox helper receives a minimal filtered environment and Landlock path rules on Linux",
			PlatformGate: "Linux Landlock when available; fallback is explicitly marked unavailable",
			TestCoverage: "internal/sandbox/sandbox_test.go",
			HostEffect:   true,
		},
		{
			Name:         "system-service-operations",
			Enforcement:  "service_manager is routed through shell access and remains disabled when allow_shell is false",
			ConfigGate:   "agent.allow_shell",
			TestCoverage: "internal/agent/dispatch_shell.go static guard",
			HostEffect:   true,
		},
	}
}

type MessagingIngressPolicy string

type IngressQuarantineDelivery string

const (
	IngressHighThreatBlock  MessagingIngressPolicy = "high_threat_block"
	IngressStrictQuarantine MessagingIngressPolicy = "strict_quarantine"
	IngressOptInFailClosed  MessagingIngressPolicy = "opt_in_fail_closed"
	IngressOperatorLogOnly  MessagingIngressPolicy = "operator_log_only"

	IngressQuarantineNone                     IngressQuarantineDelivery = "none"
	IngressQuarantineToolResult               IngressQuarantineDelivery = "tool_result"
	IngressQuarantineAuthorizedAgent          IngressQuarantineDelivery = "authorized_agent"
	IngressQuarantineAuthorizedAgentOrMission IngressQuarantineDelivery = "authorized_agent_or_mission"
	IngressQuarantineExistingStrictMeshCore   IngressQuarantineDelivery = "existing_strict_meshcore"
)

type MessagingIngressBoundary struct {
	Channel            string
	SourcePath         string
	Policy             MessagingIngressPolicy
	QuarantineDelivery IngressQuarantineDelivery
	WrapsExternalData  bool
}

func MessagingIngressManifest() []MessagingIngressBoundary {
	return []MessagingIngressBoundary{
		{
			Channel: "telegram", SourcePath: "internal/telegram/bot.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineNone, WrapsExternalData: true,
		},
		{
			Channel: "whatsapp", SourcePath: "internal/whatsapp/pipeline.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineNone, WrapsExternalData: true,
		},
		{
			Channel: "discord", SourcePath: "internal/discord/bot.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineNone, WrapsExternalData: true,
		},
		{
			Channel: "rocketchat", SourcePath: "internal/rocketchat/bot.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineNone, WrapsExternalData: true,
		},
		{
			Channel: "telnyx_sms", SourcePath: "internal/telnyx/broker.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineAuthorizedAgent, WrapsExternalData: true,
		},
		{
			Channel: "a2a", SourcePath: "internal/a2a/executor.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineNone, WrapsExternalData: true,
		},
		{
			Channel: "meshcore", SourcePath: "internal/server/meshcore_runtime.go",
			Policy: IngressStrictQuarantine, QuarantineDelivery: IngressQuarantineExistingStrictMeshCore, WrapsExternalData: true,
		},
		{
			Channel: "email_watcher", SourcePath: "internal/tools/email_watcher.go",
			Policy: IngressOptInFailClosed, QuarantineDelivery: IngressQuarantineAuthorizedAgent, WrapsExternalData: true,
		},
		{
			Channel: "email_fetch", SourcePath: "internal/agent/dispatch_email.go",
			Policy: IngressOptInFailClosed, QuarantineDelivery: IngressQuarantineToolResult, WrapsExternalData: true,
		},
		{
			Channel: "agentmail_relay", SourcePath: "internal/agentmail/service.go",
			Policy: IngressOptInFailClosed, QuarantineDelivery: IngressQuarantineAuthorizedAgent, WrapsExternalData: true,
		},
		{
			Channel: "agentmail_tool_pull", SourcePath: "internal/agent/dispatch_agentmail.go",
			Policy: IngressOptInFailClosed, QuarantineDelivery: IngressQuarantineToolResult, WrapsExternalData: true,
		},
		{
			Channel: "webhooks", SourcePath: "internal/webhooks/handler.go",
			Policy: IngressOptInFailClosed, QuarantineDelivery: IngressQuarantineAuthorizedAgentOrMission, WrapsExternalData: true,
		},
		{
			Channel: "sip_voice", SourcePath: "internal/server/sip_voice.go",
			Policy: IngressHighThreatBlock, QuarantineDelivery: IngressQuarantineAuthorizedAgent, WrapsExternalData: true,
		},
		{
			Channel: "operator_webchat", SourcePath: "internal/server/handlers.go",
			Policy: IngressOperatorLogOnly, QuarantineDelivery: IngressQuarantineNone,
		},
		{
			Channel: "browser_speech", SourcePath: "internal/server/sip_voice.go",
			Policy: IngressOperatorLogOnly, QuarantineDelivery: IngressQuarantineNone, WrapsExternalData: true,
		},
	}
}

type RemoteLifecycleBoundary struct {
	Name         string
	Subsystem    string
	Scenario     string
	TestCoverage string
}

func RemoteLifecycleManifest() []RemoteLifecycleBoundary {
	return []RemoteLifecycleBoundary{
		{
			Name:         "supervisor-nonce-replay-cache",
			Subsystem:    "internal/remote",
			Scenario:     "captured signed messages with the same nonce are rejected within the replay window",
			TestCoverage: "internal/remote/replay_cache_test.go",
		},
		{
			Name:         "remote-agent-frame-replay-guard",
			Subsystem:    "cmd/remote",
			Scenario:     "the agent drops supervisor frames for another device, with a malformed nonce, outside the timestamp window or with a replayed nonce; its nonce cache fails closed when full instead of evicting live entries; and all frames are ignored without a device shared key",
			TestCoverage: "cmd/remote/main_test.go:TestRejectReplayedFrameChecksDeviceTimestampAndNonce, TestRejectReplayedFrameRejectsSequenceShiftedNonce, TestRejectReplayedFrameFailsClosedWhenCacheFull, TestRejectReplayedFrameDoesNotCacheErrorFrames, TestRejectReplayedFrameCacheCoversFullTimestampWindow, TestRunBacksOffAfterShortSessionsAndResetsAfterStableOne, TestReadMessagesFailsClosedWithoutSharedKey, TestReadMessagesDispatchesSignedFrameOnceAndDropsReplay",
		},
		{
			Name:         "remote-auth-response-binding",
			Subsystem:    "cmd/remote",
			Scenario:     "every auth response the supervisor signs echoes the nonce of the auth frame it answers; the agent refuses a signed response whose request nonce is missing or names another request, so a captured answer cannot be replayed on a later connect; stale or malformed signed responses are refused as a sanity check",
			TestCoverage: "internal/remote/hub_enrollment_security_test.go:TestAuthResponsesEchoRequestNonce, TestReconnectRefusalsAreUnsignedUntilVerifiedAndEchoOnlyValidNonces; cmd/remote/main_test.go:TestConnectAcceptsBoundEnrolledResponse, TestConnectRejectsAuthResponseNotBoundToRequest, TestConnectRejectsCapturedAuthResponseOnLaterConnect, TestConnectRejectsStaleSignedAuthResponse",
		},
		{
			Name:         "remote-enrollment-key-split",
			Subsystem:    "internal/remote",
			Scenario:     "the agent's enrollment frame carries only the token's lookup hash and is signed with a separately derived MAC key; remote_enrollments stores the lookup hash and the vault holds the MAC key until the token is consumed or expires; frames signed with the lookup hash, without kdf 2 or for tokens without a vault key are refused, unsigned, and the agent reports such a refusal only as unverified and applies nothing from it; a token whose key cannot be stored is not created; the remote_enroll_key_ vault prefix is reserved",
			TestCoverage: "internal/remote/protocol_test.go:TestEnrollmentLookupHashDoesNotRevealAuthKey; internal/remote/hub_enrollment_security_test.go:TestEnrollmentRequiresAuthKeyNotLookupHash, TestEnrollmentRejectsTokenWithoutVaultKey, TestEnrollmentRejectsFrameWithoutKDF, TestFinalizeEnrollmentRemovesVaultKey, TestCleanExpiredEnrollmentsRemovesOrphanedVaultKeys, TestApproveDeviceVaultFailureCreatesNoToken, TestIssueEnrollmentTokenVaultFailureCreatesNoToken, TestEnrollmentVaultFailureLeavesTokenUnused, TestEnrollmentRefusesPreUpgradeRowAsNotFound, TestUnsignedEnrollmentFrameRefusedBeforeVaultRead, TestIssueEnrollmentTokenNormalizesExpiryToUTC; internal/remote/hub_legacy_refusal_test.go:TestIssueEnrollmentCommitFailureDeletesVaultKey; internal/server/remote_control_handlers_test.go:TestRemoteEnrollmentCreateReturnsOneTimeToken, TestRemoteDownloadTrailerCarriesRawTokenAndStoresLookupHash, TestRemoteEnrollmentCreateFailsWhenMACKeyCannotBeStored; cmd/remote/main_test.go:TestConnectSendsLookupHashAndSignsWithAuthKey, TestConnectReportsUnsignedRefusalAsUnverified, TestConnectRefusesOtherUnsignedResponsesWithKey; cmd/remote/hub_refusal_test.go:TestConnectShowsHubEnrollmentRefusals; internal/tools/python_secrets_test.go:TestIsPythonAccessibleSecret_BlocksPrefixedKeys; internal/vaultprompt/manager_test.go:TestNormalizeVaultKeyRejectsReservedPrefixes",
		},
		{
			Name:         "remote-frame-canonical-hmac",
			Subsystem:    "internal/remote",
			Scenario:     "frames carry a version and are signed over a length-prefixed canonical form, so no bytes move across field boundaries (sequence digits into the nonce); agent and supervisor never verify unversioned frames; a pre-upgrade agent's enrollment frame, or its reconnect for a known non-revoked device, is answered with a fixed refusal in the old form it can verify, every other unversioned frame unsigned",
			TestCoverage: "internal/remote/protocol_test.go:TestCanonicalHMACRejectsFieldBoundaryShifts, TestCanonicalHMACEncoding, TestVersion2FramesRoundTrip, TestVerifyMessageRejectsUnsupportedFrameVersions; internal/remote/hub_enrollment_security_test.go:TestHandleEnrollmentRefusesPreUpgradeFrames, TestHandleEnrollmentRejectsSequenceShiftedNonce; internal/remote/hub_legacy_refusal_test.go:TestLegacyHMACDataMatchesPreUpgradeForm, TestLegacyRefusalCarriesOnlyFixedFieldsAndWellFormedNonces; internal/remote/hub_result_security_test.go:TestHandleMessagesRejectsSequenceShiftedNonce; cmd/remote/main_test.go:TestReadMessagesDropsUnversionedFrames, TestConnectRejectsUnversionedAuthResponse, TestRejectReplayedFrameRejectsSequenceShiftedNonce",
		},
		{
			Name:         "remote-agent-duplicate-command-id",
			Subsystem:    "cmd/remote",
			Scenario:     "a replayed command id returns the cached first result and does not execute side effects twice",
			TestCoverage: "cmd/remote/executor_test.go:TestExecutorDoesNotReplayDuplicateCommandID",
		},
		{
			Name:         "remote-file-allowed-paths",
			Subsystem:    "cmd/remote",
			Scenario:     "remote file operations reject missing allowed paths and symlink escapes",
			TestCoverage: "cmd/remote/executor_test.go",
		},
		{
			Name:         "invasion-artifact-integrity",
			Subsystem:    "internal/invasion",
			Scenario:     "artifact uploads reserve a slot, validate expected size/hash, and reject token reuse",
			TestCoverage: "internal/invasion/artifacts_test.go",
		},
		{
			Name:         "revoked-device-authentication",
			Subsystem:    "internal/remote",
			Scenario:     "revoked devices are rejected during reconnect and unregister on revoke",
			TestCoverage: "internal/remote/hub.go source guard and internal/remote/hub_ws_test.go revoked reconnect fixture",
		},
		{
			Name:         "revoked-device-websocket-reconnect",
			Subsystem:    "internal/remote",
			Scenario:     "a revoked device reconnecting over WebSocket receives a rejected auth_response and is not registered as connected",
			TestCoverage: "internal/remote/hub_ws_test.go:TestHandleEnrollmentRejectsRevokedDeviceReconnectOverWebSocket",
		},
	}
}
