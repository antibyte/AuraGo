package security

import "strings"

type toolOutputTrust int

const (
	toolOutputTrusted toolOutputTrust = iota
	toolOutputExternal
	// toolOutputSourceData is untrusted project source that the model must copy
	// exactly for edits; it stays isolated but unescaped unless it looks hostile.
	toolOutputSourceData
	// toolOutputInternal is output of AuraGo's own stores (memory, journal, notes,
	// missions, the scheduler, the knowledge graph, plans, inventory, tool manuals
	// and system telemetry), content that AuraGo or the operator wrote. It is
	// scanned like external output and fenced, but never withheld: a verdict only
	// adds a warning line.
	toolOutputInternal
)

// internalToolOutputs lists the tools that return AuraGo's own store content.
// Anything that can return fetched, third-party or local file content stays out.
var internalToolOutputs = map[string]bool{
	"manage_memory": true, "correct_memory": true, "remember": true, "remember_learning": true,
	"query_memory": true, "context_memory": true, "recall_memory": true, "memory_reflect": true,
	"knowledge_graph": true, "explore_kg": true,
	"manage_notes": true, "manage_journal": true,
	"manage_missions": true, "cron_scheduler": true, "schedule_cron": true,
	"manage_plan": true, "manage_todos": true, "manage_appointments": true,
	"homepage_registry": true,
	"query_inventory":   true,
	"read_tool_manual":  true,
	"system_metrics":    true, "get_system_metrics": true,
}

// IsInternalToolOutput reports whether tool returns AuraGo's own store content
// (see toolOutputInternal).
func IsInternalToolOutput(tool string) bool {
	return internalToolOutputs[strings.ToLower(strings.TrimSpace(tool))]
}

// SanitizeArchivedToolOutput restores stored source/store policy. Discovery
// envelopes still cross the archive's scanning and isolation boundary.
func (g *Guardian) SanitizeArchivedToolOutput(tool, output string) string {
	if classifyToolOutput(tool) == toolOutputTrusted {
		tool = "read_tool_output"
	}
	return g.SanitizeToolOutput(tool, output)
}

func classifyToolOutput(action string) toolOutputTrust {
	if IsInternalToolOutput(action) {
		return toolOutputInternal
	}
	switch strings.ToLower(strings.TrimSpace(action)) {
	case "activate_tools", "context_manager", "discover_tools", "get_tool_info":
		return toolOutputTrusted
	case "execute_shell", "execute_python", "run_tool":
		return toolOutputExternal
	case "homepage_file", "game_maker_project", "game_maker_file", "game_maker_asset", "game_maker_validate", "find_assets",
		// CYD Creator job tools that return C++ source, layout JSON, build
		// diagnostics or API reference text: copyable code must stay unescaped.
		"cyd_creator_read_project", "cyd_creator_read_file", "cyd_creator_build", "cyd_creator_api_reference",
		// Storymaker job tools return story JSON and fix examples that weak models
		// copy: the quotes must stay unescaped.
		"storymaker_story", "storymaker_catalog", "storymaker_check",
		// Forma tools return editable source and local language references.
		"forma_model", "forma_studio_draft",
		// Video Studio plan job tools return plan JSON whose prompts the model copies.
		"vs_plan_read", "vs_plan_write", "vs_plan_patch_scene", "vs_plan_check", "vs_plan_finish":
		return toolOutputSourceData
	case
		"adguard",
		"adguard_home",
		"agentmail",
		"ansible",
		"api_request",
		"brave_search",
		"browser_automation",
		"call_webhook",
		"check_email",
		"cloudflare_tunnel",
		"co_agent",
		"co_agents",
		"contacts_search",
		"ddg_search",
		"discord",
		"discord_read",
		"docker",
		"email",
		"execute_remote_shell",
		"execute_skill",
		"fetch_discord",
		"fetch_email",
		"fetch_url",
		"file_reader",
		"file_reader_advanced",
		"file_search",
		"filesystem",
		"filesystem_op",
		"fritzbox",
		"github",
		"google_calendar",
		"google_workspace",
		"gog_accounts", "gog_gmail", "gog_calendar", "gog_drive", "gog_docs", "gog_sheets", "gog_slides", "gog_contacts", "gog_tasks",
		"gworkspace",
		"home_assistant",
		"here_now_site",
		"here_now_sites",
		"influxdb_query",
		"jellyfin",
		"joplin_note",
		"local_wikipedia",
		"matrix_read",
		"mcp_call",
		"meshcentral",
		"mqtt_get_messages",
		"netlify",
		"nextcloud",
		"notion",
		"obsidian",
		"paperless",
		"paperless_ngx",
		"proxmox",
		"proxmox_ve",
		"read_tool_output",
		"remote_execution",
		"retrieve_original_output",
		"retro_games",
		"rocket_chat_read",
		"rss_read",
		"s3",
		"s3_storage",
		"site_crawler",
		"smart_file",
		"smart_file_read",
		"sql_query",
		"tailscale",
		"telegram_read",
		"truenas",
		"tubewatch",
		"virustotal_scan",
		"web_capture",
		"web_scraper",
		"webdav",
		"webdav_storage",
		"workspace_search",
		"wikipedia_search",
		"yepapi_amazon",
		"yepapi_instagram",
		"yepapi_scrape",
		"yepapi_seo",
		"yepapi_serp",
		"yepapi_tiktok",
		"yepapi_youtube":
		return toolOutputExternal
	default:
		return toolOutputExternal
	}
}
