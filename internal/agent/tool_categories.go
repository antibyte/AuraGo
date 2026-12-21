package agent

import (
	"fmt"
	"strings"
	"sync"

	openai "github.com/sashabaranov/go-openai"
)

var discoverToolAliases = map[string]string{
	"mcp":                    "mcp_call",
	"mcp tool":               "mcp_call",
	"mcp tools":              "mcp_call",
	"mcp server":             "mcp_call",
	"mcp servers":            "mcp_call",
	"model context protocol": "mcp_call",
	"composio":               "composio_call",
	"composio tools":         "composio_call",
	"composio integrations":  "composio_call",
	"integrations":           "composio_call",
	"manus":                  "manus",
	"manus ai":               "manus",
	"manus tasks":            "manus",
	"evomap":                 "evomap",
	"evomap ai":              "evomap",
	"evo map":                "evomap",
	"wikipedia":              "wikipedia_search",
	"wiki":                   "wikipedia_search",
	"duckduckgo":             "ddg_search",
	"duck duck go":           "ddg_search",
	"ddg":                    "ddg_search",
	"brave":                  "brave_search",
	"pdf extractor":          "pdf_extractor",
	"workspace search":       "workspace_search",
	"resident search":        "workspace_search",
	"openscad":               "openscad_render",
	"cad":                    "openscad_render",
}

// discoverToolNameAliases name optional tools. discover_tools resolves them
// like discoverToolAliases, but catalog search keeps scoring the query text
// and only gives the alias target its exact-name bonus
// (discoverToolNameAlias), so a message such as "offline wikipedia" ranks the
// catalog exactly as before the alias existed while the tool is off.
var discoverToolNameAliases = map[string]string{
	"kaggle":              "kaggle_datasets",
	"kaggle models":       "kaggle_models",
	"kaggle modelle":      "kaggle_models",
	"kaggle notebooks":    "kaggle_notebooks",
	"kaggle competitions": "kaggle_competitions",
	"kaggle wettbewerbe":  "kaggle_competitions",
	"kaggle benchmarks":   "kaggle_benchmarks",
	"kaggle forums":       "kaggle_forums",
	"kaggle foren":        "kaggle_forums",
	"jupyter":             "kaggle_runtime",
	"local wikipedia":     "local_wikipedia",
	"offline wikipedia":   "local_wikipedia",
	"lokale wikipedia":    "local_wikipedia",
	"kiwix":               "local_wikipedia",
	"retro games":         "retro_games",
	"retro spiele":        "retro_games",
	"retrospiele":         "retro_games",
	"spielhalle":          "retro_games",
}

func resolveDiscoverToolName(name string) string {
	normalized := strings.ToLower(strings.TrimSpace(name))
	if normalized == "" {
		return ""
	}
	if alias, ok := discoverToolAliases[normalized]; ok {
		return alias
	}
	if alias, ok := discoverToolNameAliases[normalized]; ok {
		return alias
	}
	return strings.TrimSpace(name)
}

// discoverToolNameAlias returns the tool a discoverToolNameAliases entry
// names, "" when the query is not such an alias.
func discoverToolNameAlias(query string) string {
	return discoverToolNameAliases[strings.ToLower(strings.TrimSpace(query))]
}

// ToolCategoryEntry describes a single tool within a category.
type ToolCategoryEntry struct {
	Name      string
	ShortDesc string
}

// toolCategoryDef maps each category to its member tools with short descriptions.
var toolCategoryDef = map[string][]ToolCategoryEntry{
	"system": {
		{"discover_tools", "Browse active, hidden, and disabled tools with schemas and manuals"},
		{"invoke_tool", "Invoke enabled native tools through the native handler as a fallback"},
		{"list_skills", "List registered Python skills"},
		{"execute_skill", "Execute a registered Python skill"},
		{"list_agent_skills", "List enabled Agent Skills packages"},
		{"activate_agent_skill", "Load SKILL.md instructions for an Agent Skill"},
		{"run_agent_skill_script", "Run an approved Python script from an Agent Skill"},
		{"game_maker_project", "Inspect the isolated Game Maker project manifest, state, and file tree"},
		{"game_maker_file", "Read or atomically update files in the current Game Maker staging area"},
		{"game_maker_asset", "Generate project-bound image or music assets with procedural fallbacks"},
		{"game_maker_preview", "Control the independent Game Maker browser"},
		{"run_tool", "Run a saved custom Python tool"},
		{"save_tool", "Save a custom executable tool"},
		{"list_skill_templates", "List templates for creating reusable skills"},
		{"create_skill_from_template", "Create a reusable skill from a managed template"},
		{"get_skill_documentation", "Read documentation for an agent-owned skill"},
		{"set_skill_documentation", "Update documentation for an agent-owned skill"},
		{"system_metrics", "CPU, memory, disk, network usage and host info"},
		{"process_analyzer", "Find top CPU/memory consumers, search and inspect OS processes"},
		{"process_management", "List, kill, or inspect AuraGo background processes"},
		{"manage_updates", "Check for and install AuraGo updates"},
		{"package_manager", "Detect, search, install, remove, update and inspect OS packages"},
		{"execute_sudo", "Run a shell command with sudo privileges"},
		{"execute_sandbox", "Run code in an isolated sandbox environment"},
		{"execute_shell", "Execute shell commands on the host system"},
		{"execute_python", "Execute Python code in AuraGo's managed virtual environment"},
		{"golangci_lint", "Run golangci-lint on Go packages or paths"},
		{"upnp_scan", "Discover UPnP/SSDP devices on the local network"},
		{"cron_scheduler", "Create, list, enable, disable, and remove scheduled cron jobs"},
		{"manage_plan", "Manage multi-step execution plans"},
		{"manage_missions", "Manage long-running autonomous missions"},
		{"manage_appointments", "Manage calendar appointments and reminders"},
		{"manage_todos", "Manage todo lists and tasks"},
		{"follow_up", "Schedule autonomous background tasks"},
		{"question_user", "Ask the user a question with predefined options"},
		{"request_vault_secret", "Open a secure client dialog that stores a user secret without revealing it to the agent"},
		{"wait_for_event", "Wait for a process, HTTP endpoint, or file event"},
		{"manage_daemon", "Manage long-running daemon skills"},
	},
	"memory": {
		{"manage_memory", "Read and update long-term memory stores"},
		{"correct_memory", "Preview, apply and verify evidenced corrections across memory stores"},
		{"remember_learning", "Remember an evidenced decision with rationale in the authorized scope"},
		{"query_memory", "Search memory and knowledge snippets"},
		{"context_memory", "Retrieve contextual memory for the current task"},
		{"recall_memory", "Read specific long-term memories by ID"},
		{"context_manager", "Manage compressed context and session state"},
		{"remember", "Store durable facts, events, and learnings in the right memory layer"},
		{"read_tool_output", "Read compacted tool output by output_ref with focused views"},
		{"retrieve_original_output", "Retrieve the original uncompressed output of a previous compressed tool call"},
		{"memory_reflect", "Reflect on recent memory and extract useful learnings"},
		{"cheatsheet", "Create, update, search, and use reusable procedure notes"},
		{"explore_kg", "Expand specific Knowledge Graph nodes by ID"},
		{"knowledge_graph", "Query and update structured entity relationships"},
		{"secrets_vault", "Store and retrieve secret references through the vault"},
		{"manage_notes", "Create and manage short-term notes"},
		{"manage_journal", "Search and manage journal entries"},
	},
	"files": {
		{"filebrowser", "List, search and read the connected FileBrowser source"},
		{"stirling_pdf", "OCR, split, merge and certificate-sign saved PDFs"},
		{"filesystem", "Read, write, move, copy, delete files and directories"},
		{"file_editor", "Edit files with find-and-replace, insert, delete operations"},
		{"json_editor", "Query and modify JSON files using JSONPath"},
		{"yaml_editor", "Query and modify YAML files"},
		{"toml_editor", "Query and modify TOML files"},
		{"xml_editor", "Query and modify XML files using XPath"},
		{"text_diff", "Compare files or strings with unified diff"},
		{"workspace_search", "Search the resident workspace index and inspect index status"},
		{"code_graph", "Search source symbols, callers, dependencies and index coverage"},
		{"file_search", "Grep text patterns across files or find files by name"},
		{"file_reader_advanced", "Read line ranges, head/tail, and contextual search in large files"},
		{"smart_file_read", "Intelligently inspect large files: analyze, sample, structure, summarize"},
		{"archive", "Create and extract tar.gz and zip archives"},
		{"pdf_operations", "Read, merge, split, extract text/images from PDFs"},
		{"image_processing", "Resize, crop, rotate, convert, compress, watermark images"},
		{"detect_file_type", "Identify file type by content (magic bytes)"},
		{"document_creator", "Create PDF, DOCX, XLSX, PPTX documents from structured data"},
		{"webdav", "Access WebDAV-compatible cloud storage: list, read, write, mkdir, delete, move, and inspect files"},
		{"koofr", "Access Koofr cloud storage: list, read, download, upload, move, and copy files"},
		{"obsidian", "Search and manage Obsidian notes"},
		{"google_workspace", "Work with Google Drive, Docs, Sheets, and related workspace files"},
		{"gog_accounts", "List Google Workspace accounts and permissions for gog"},
		{"gog_gmail", "Search and manage Gmail through gog"},
		{"gog_calendar", "Read and manage Google Calendar through gog"},
		{"gog_drive", "Browse and transfer Google Drive files through gog"},
		{"gog_docs", "Read, create, edit and export Google Docs through gog"},
		{"gog_sheets", "Read and edit Google Sheets ranges through gog"},
		{"gog_slides", "Read, create, edit and export Google Slides through gog"},
		{"gog_contacts", "Manage Google Contacts through gog"},
		{"gog_tasks", "Manage Google task lists and tasks through gog"},
		{"onedrive", "Work with OneDrive files and folders"},
		{"paperless_ngx", "Manage documents in Paperless-ngx"},
	},
	"network": {
		{"api_request", "Make HTTP requests (GET, POST, PUT, DELETE, etc.)"},
		{"certificate_manager", "Inspect local and remote TLS certificates"},
		{"dns_lookup", "DNS resolution for any record type (A, AAAA, MX, TXT, etc.)"},
		{"port_scanner", "Scan TCP ports on a host"},
		{"network_ping", "Ping hosts to check availability and latency"},
		{"ddg_search", "Search the web with DuckDuckGo and summarise results"},
		{"wikipedia_search", "Look up encyclopedic topics and summaries on Wikipedia"},
		{"local_wikipedia", "Search and read the offline Wikipedia edition installed on this server"},
		{"evomap", "Fetch EvoMap capsules and query the gated KG as untrusted external data"},
		{"web_scraper", "Scrape web pages and extract content"},
		{"site_crawler", "Crawl websites following links and extracting data"},
		{"site_monitor", "Monitor websites for availability and changes"},
		{"web_capture", "Take screenshots and capture web pages"},
		{"browser_automation", "Headless background browser sidecar; not visible in Virtual Computers"},
		{"web_performance_audit", "Lighthouse-style performance audit of a URL"},
		{"form_automation", "Automate web form submissions via headless browser"},
		{"whois_lookup", "WHOIS domain registration and ownership lookup"},
		{"mdns_scan", "Discover mDNS/Bonjour services on the local network"},
		{"mac_lookup", "Look up device manufacturer by MAC address"},
		{"firewall", "Manage UFW/iptables firewall rules"},
		{"cloudflare_tunnel", "Manage Cloudflare Tunnel connections"},
	},
	"media": {
		{"rtl_sdr", "Receive radio, record scheduled broadcasts, and transcribe recordings"},
		{"generate_image", "Generate images using AI (DALL-E, Stable Diffusion, etc.)"},
		{"generate_music", "Generate music tracks using AI"},
		{"generate_video", "Generate short videos using AI"},
		{"tts", "Text-to-Speech: convert text to audio"},
		{"send_image", "Send an image to the user"},
		{"send_audio", "Send an audio file to the user"},
		{"send_video", "Send a video file to the user"},
		{"send_youtube_video", "Send a YouTube video as an embed or link"},
		{"video_download", "Search, inspect, download, or transcribe videos when permitted"},
		{"send_document", "Send a document to the user"},
		{"analyze_image", "Analyze images using Vision LLM (OCR, describe, identify)"},
		{"transcribe_audio", "Transcribe audio files to text (Speech-to-Text)"},
		{"media_conversion", "Convert audio, video, and image files between formats"},
		{"chromecast", "Cast media to Chromecast devices"},
		{"bluetooth", "Discover Bluetooth devices and play audio on paired speakers"},
		{"media_registry", "Manage and search local media files"},
		{"jellyfin", "Control Jellyfin media server (libraries, playback, users)"},
		{"retro_games", "Search archive.org retro games and open one in the Retro Games desktop app"},
		{"storymaker", "Create explainer videos from a topic in the Storymaker desktop app, check the job, revise the story, export an MP4 or open the project"},
		{"forma_model", "Create and revise private Forma CAD models, inspect geometry and preview, and export immutable revisions"},
		{"tubewatch", "Followed YouTube channels in the TubeWatch desktop app: unseen videos, channel modes and summaries"},
	},
	"smart_home": {
		{"home_assistant", "Control Home Assistant devices (lights, switches, sensors, etc.)"},
		{"fritzbox_system", "Fritz!Box system info, logs, and reboot"},
		{"fritzbox_network", "Fritz!Box network devices, port forwarding, WLAN"},
		{"fritzbox_telephony", "Fritz!Box call list, phonebook, DECT phones"},
		{"fritzbox_smarthome", "Fritz!Box smart home devices (thermostats, switches, sensors)"},
		{"fritzbox_storage", "Fritz!Box NAS/USB storage management"},
		{"fritzbox_tv", "Fritz!Box TV streaming and EPG"},
		{"mqtt_publish", "Publish messages to MQTT topics"},
		{"mqtt_subscribe", "Subscribe to MQTT topics"},
		{"mqtt_unsubscribe", "Unsubscribe from MQTT topics"},
		{"mqtt_get_messages", "Get received MQTT messages from subscriptions"},
		{"wake_on_lan", "Send Wake-on-LAN magic packets to devices"},
		{"adguard", "Manage AdGuard Home DNS: filtering, rewrites, DHCP, clients"},
		{"uptime_kuma", "Read monitor health and outages from Uptime Kuma"},
		{"node_red", "List Node-RED flows and trigger allowed Inject nodes"},

		{"grafana", "Read Grafana dashboards, data sources, alerts, health, and org info"},
	},
	"infrastructure": {
		{"beszel", "Read Beszel host and container metrics"},
		{"olivetin", "List and execute allowed OliveTin actions and read execution status"},
		{"ziro_export", "Export saved Shared KiCad projects as netlists or manufacturing archives"},
		{"docker", "Manage Docker containers (list, start, stop, logs, exec, compose)"},
		{"findit", "Read physical inventory, locations, templates, stock availability, project BOMs, and shortages"},
		{"network_radar", "Scan local LAN networks (Quick/Deep), list discovered devices, open ports, mDNS/UPnP/TLS metadata, and scan history"},
		{"proxmox", "Manage Proxmox VMs and containers (list, start, stop, snapshots)"},
		{"frigate", "Query Frigate NVR cameras, detection events, reviews, media, and health"},
		{"go2rtc", "Inspect configured camera streams, snapshots, analysis, live viewers and person detection events"},
		{"ruview", "Read Wi-Fi RSSI/CSI sensing status, nodes, measurements, models and recordings"},
		{"three_d_printer", "Inspect and control configured 3D printers, camera snapshots, and live streams"},
		{"tailscale", "Manage Tailscale VPN network (devices, routes, ACL)"},
		{"ansible", "Run Ansible playbooks and manage infrastructure"},
		{"github", "GitHub repos, issues, PRs, actions, and code search"},
		{"remote_execution", "Execute commands on remote devices via SSH"},
		{"transfer_remote_file", "Transfer files to/from remote devices via SFTP"},
		{"s3_storage", "Manage AWS S3 buckets and objects"},
		{"sql_query", "Execute SQL queries on external databases"},
		{"manage_sql_connections", "Manage external SQL database connections"},
		{"query_inventory", "Search registered devices and inventory records"},
		{"register_device", "Register discovered network devices in inventory"},
		{"ollama", "Manage local Ollama LLM models (list, pull, running, delete)"},
		{"truenas", "Manage TrueNAS storage (pools, datasets, snapshots, shares)"},
		{"network_shares", "Inspect and manage local SMB and NFS server shares"},
		{"sip_phone", "Inspect and operate the native SIP telephone endpoint"},
		{"netlify", "Deploy and manage sites on Netlify"},
		{"here_now_sites", "Inspect authenticated here.now accounts, Sites, access policies, and versions"},
		{"here_now_site", "Publish and administer authenticated permanent here.now Sites"},
		{"vercel", "Deploy and manage sites on Vercel"},
		{"homepage_project", "Manage homepage project lifecycle and dev servers"},
		{"homepage_file", "Read, write, and edit homepage workspace files"},
		{"homepage_quality", "Run homepage screenshots, audits, JS checks, and lint"},
		{"homepage_deploy", "Deploy homepage projects to configured hosting targets"},
		{"homepage_git", "Manage homepage git and revision history"},
		{"homepage_registry", "Track homepage projects, deployments, edits, and problems"},
		{"desktop_notes", "Read, search and create user Desktop Notes; never change or delete existing notes"},
		{"virtual_desktop_files", "Manage files in the browser desktop workspace"},
		{"virtual_desktop_app_install", "Atomically install generated browser desktop apps"},
		{"virtual_desktop_apps", "Open, inspect, and diagnose browser desktop apps"},
		{"virtual_desktop_widgets", "Manage browser desktop widgets and notifications"},
		{"code_studio_workspace", "Read, search, write and patch files and run commands in a Code Studio SSH workspace"},
		{"virtual_computers", "Launch and operate short-lived private virtual computers through AuraGo"},
		{"virtual_computer_ui", "Control native applications and dialogs in visible Agent Workspaces using accessibility and private image fallback"},
		{"browser_linux", "Run commands and move files in the Linux the user runs in their own browser (only while its page is open)"},
		{"virtual_workspace", "Create and control stateful agent workspaces inside Firecracker virtual machines"},
		{"virtual_browser", "Interactive website navigation in visible Chromium; watch via Virtual Computers Agent Workspaces"},
		{"qr_code", "Generate, style, scan, and batch-export QR codes for Writer, spreadsheets, and Pixel"},
		{"office_document", "Create, read, patch, and export virtual desktop Writer documents"},
		{"office_workbook", "Create, read, edit, evaluate, and export virtual desktop spreadsheets"},
		{"layerling", "Inspect and edit an open Layerling 3D CAD model in the Desktop"},
		{"openscad_render", "Render OpenSCAD CAD source to preview and export files"},
		{"ecalc", "Electronics calculators, reference tables (AWG, IPC-2221, E-series), component codes and connector pinouts (USB, HDMI, RJ45, ATX, Arduino, GPIO headers): search, calculate with units, read tables and pinouts, decode or encode codes, or open one in the ECalc desktop app"},
		{"wasbas", "WasBas BASIC: check and run programs headless, search the language reference, save .bas files under WasBas/ and open them in the WasBas IDE"},
		{"meshcentral", "Manage MeshCentral groups, devices, events, power actions, and commands"},
		{"remote_control_devices", "List and inspect remote control devices"},
		{"remote_control_shell", "Run shell commands on remote control devices"},
		{"remote_control_files", "Read, write, edit, and search remote control device files"},
		{"remote_control_desktop", "Capture and automate remote control desktops"},
		{"invasion_nests", "Manage distributed Invasion nests and eggs"},
		{"invasion_tasks", "Send and inspect distributed Invasion tasks"},
		{"invasion_artifacts", "Read distributed Invasion task artifacts"},
		{"space_agent", "Delegate workspace tasks to the managed Space Agent sidecar"},
		{"ldap", "Query and manage LDAP directory data"},
		{"mcp_call", "Call tools on connected MCP (Model Context Protocol) servers"},
	},
	"data_apis": {
		{"treg_catalog", "Search treg endpoints, contracts, prices and approval requirements"},
		{"treg_call", "Execute an explicitly approved treg endpoint within its cost limit"},
		{"treg_status", "Read treg balance, receipts, task status and provider resources"},
		{"composio_call", "Search and call user-approved Composio integration tools"},
		{"manus", "Delegate and track private asynchronous tasks through Manus v2"},
		{"huggingface", "Discover Hugging Face Hub, datasets, Spaces, Papers, and gated Jobs"},
		{"kaggle_datasets", "Search and manage Kaggle datasets and bounded transfers"},
		{"kaggle_models", "Browse and manage Kaggle models, variants and versions"},
		{"kaggle_notebooks", "Save and run complete Kaggle notebook versions"},
		{"kaggle_competitions", "Read competitions and submit approved files or notebook versions"},
		{"kaggle_benchmarks", "Manage benchmark tasks, model runs and results"},
		{"kaggle_forums", "Read and search Kaggle forums and discussions"},
		{"kaggle_runtime", "Manage Kaggle projects and local stateful Jupyter notebooks"},
		{"virustotal_scan", "Scan URLs, files, domains, and hashes with VirusTotal"},
		{"yepapi_seo", "SEO data via YepAPI: domain overviews, keywords, competitors, and backlinks"},
		{"yepapi_serp", "Search engine results via YepAPI: Google, Google Maps, News, Images, and autocomplete"},
		{"yepapi_scrape", "Scrape and extract web page content through YepAPI"},
		{"yepapi_youtube", "YouTube data via YepAPI: search, videos, transcripts, comments, channels, and playlists"},
		{"yepapi_tiktok", "TikTok data via YepAPI: videos, users, posts, comments, music, and challenges"},
		{"yepapi_instagram", "Instagram data via YepAPI: users, posts, reels, comments, hashtags, and places"},
		{"yepapi_amazon", "Amazon data via YepAPI: products, reviews, offers, categories, and search"},
	},
	"communication": {
		{"meshcore", "MeshCore Companion status, contacts, channels and explicitly permitted radio messages"},
		{"send_email", "Send emails via configured SMTP accounts"},
		{"send_telegram", "Send messages through Telegram"},
		{"send_whatsapp", "Send messages and files to the owner through WhatsApp"},
		{"send_notification", "Send notifications to ntfy, Pushover, Telegram, WhatsApp, Discord, Web Push, SMS, or CYD"},
		{"cyd_display", "Show overlays and status on a Cheap Yellow Display"},
		{"fetch_email", "Fetch and read emails from IMAP accounts"},
		{"list_email_accounts", "List configured email accounts"},
		{"agentmail_inboxes", "Manage AgentMail inboxes"},
		{"agentmail_messages", "Read, label, send, reply, and forward AgentMail messages"},
		{"agentmail_threads", "List and read AgentMail threads"},
		{"agentmail_drafts", "Create, update, send, and delete AgentMail drafts"},
		{"send_discord", "Send messages to Discord channels"},
		{"fetch_discord", "Read messages from Discord channels"},
		{"list_discord_channels", "List available Discord channels"},
		{"send_agodesk_chat", "Send messages to connected AgoChat desktop clients"},
		{"telnyx_sms", "Send and receive SMS via Telnyx"},
		{"telnyx_call", "Make and manage phone calls via Telnyx"},
		{"telnyx_manage", "Manage Telnyx phone numbers and messaging profiles"},
		{"call_webhook", "Trigger outgoing webhook requests"},
		{"manage_outgoing_webhooks", "Configure and manage outgoing webhooks"},
		{"manage_webhooks", "Manage incoming webhook endpoints"},
		{"co_agent", "Delegate tasks to specialized co-agent LLMs"},
		{"address_book", "Manage contacts and address book entries"},
	},
}

// toolCategoryOrder defines the display order of categories.
var toolCategoryOrder = []string{
	"system", "memory", "files", "network", "media", "smart_home", "infrastructure", "data_apis", "communication",
}

// toolCategoryLabels provides human-readable labels for categories.
var toolCategoryLabels = map[string]string{
	"system":         "System & Automation",
	"memory":         "Memory & Knowledge",
	"files":          "Files & Documents",
	"network":        "Network & Web",
	"media":          "Media & Content",
	"smart_home":     "Smart Home & IoT",
	"infrastructure": "Infrastructure & DevOps",
	"data_apis":      "Data APIs & Intelligence",
	"communication":  "Communication & Messaging",
}

// toolToCategoryIndex is a reverse lookup: tool name → category name.
// Built once on first access.
var toolToCategoryOnce sync.Once
var toolToCategoryMap map[string]string
var toolShortDescMap map[string]string

func buildToolToCategoryMap() {
	toolToCategoryOnce.Do(func() {
		m := make(map[string]string, 256)
		descriptions := make(map[string]string, 256)
		for cat, entries := range toolCategoryDef {
			for _, e := range entries {
				m[e.Name] = cat
				descriptions[e.Name] = e.ShortDesc
			}
		}
		toolToCategoryMap = m
		toolShortDescMap = descriptions
	})
}

func ToolCategoryForName(name string) string {
	buildToolToCategoryMap()
	return toolToCategoryMap[name]
}

// toolShortDescForName returns the one-line description the category table
// gives a tool, "" when it has none.
func toolShortDescForName(name string) string {
	buildToolToCategoryMap()
	return toolShortDescMap[name]
}

// GetToolCategory returns the category a tool belongs to, or "" if not categorized.
func GetToolCategory(toolName string) string {
	buildToolToCategoryMap()
	return toolToCategoryMap[toolName]
}

// SearchToolsInCategories searches all categorized tools by keyword (case-insensitive).
// Matches against tool name and short description.
func SearchToolsInCategories(query string) []struct {
	Category string
	Entry    ToolCategoryEntry
} {
	resolved := resolveDiscoverToolName(query)
	q := strings.ToLower(strings.TrimSpace(resolved))
	var results []struct {
		Category string
		Entry    ToolCategoryEntry
	}
	for _, cat := range toolCategoryOrder {
		for _, entry := range toolCategoryDef[cat] {
			if strings.Contains(strings.ToLower(entry.Name), q) || strings.Contains(strings.ToLower(entry.ShortDesc), q) {
				results = append(results, struct {
					Category string
					Entry    ToolCategoryEntry
				}{Category: cat, Entry: entry})
			}
		}
	}
	return results
}

// FormatToolCategories formats a category listing showing which tools are active vs hidden.
// activeTools is the set of tool names currently in the LLM tool schema.
func FormatToolCategories(category string, activeTools map[string]bool, enabledTools map[string]bool) string {
	var sb strings.Builder

	cats := toolCategoryOrder
	if category != "" {
		if _, ok := toolCategoryDef[category]; !ok {
			return fmt.Sprintf("Unknown category '%s'. Available categories: %s", category, strings.Join(toolCategoryOrder, ", "))
		}
		cats = []string{category}
	}

	for i, cat := range cats {
		if i > 0 {
			sb.WriteString("\n")
		}
		label := toolCategoryLabels[cat]
		sb.WriteString(fmt.Sprintf("── %s (%s) ──\n", label, cat))
		entries := toolCategoryDef[cat]
		for _, entry := range entries {
			enabled := enabledTools[entry.Name]
			active := activeTools[entry.Name]
			if !enabled {
				continue // skip tools that are disabled in config
			}
			status := "○"
			if active {
				status = "●"
			}
			sb.WriteString(fmt.Sprintf("  %s %s — %s\n", status, entry.Name, entry.ShortDesc))
		}
	}

	sb.WriteString("\n● = active in context   ○ = available (use get_tool_info to see parameters)")
	return sb.String()
}

// FormatToolInfo formats a tool's full schema and guide for the agent.
func FormatToolInfo(toolName string, schemas []openai.Tool, guide string) string {
	var sb strings.Builder

	// Find matching schema
	var schema *openai.FunctionDefinition
	for _, s := range schemas {
		if s.Function != nil && s.Function.Name == toolName {
			schema = s.Function
			break
		}
	}

	if schema == nil {
		return fmt.Sprintf("Tool '%s' not found. It may be disabled in config. Use 'list_categories' to see available tools.", toolName)
	}

	sb.WriteString(fmt.Sprintf("# %s\n", schema.Name))
	sb.WriteString(fmt.Sprintf("Description: %s\n\n", schema.Description))

	// Format parameters from schema
	if params, ok := schema.Parameters.(map[string]interface{}); ok {
		if props, ok := params["properties"].(map[string]interface{}); ok {
			sb.WriteString("Parameters:\n")
			// Show required params first
			var required []string
			if req, ok := params["required"].([]string); ok {
				required = req
			} else if reqI, ok := params["required"].([]interface{}); ok {
				for _, r := range reqI {
					if s, ok := r.(string); ok {
						required = append(required, s)
					}
				}
			}
			reqSet := make(map[string]bool, len(required))
			for _, r := range required {
				reqSet[r] = true
			}

			for name, val := range props {
				pMap, ok := val.(map[string]interface{})
				if !ok {
					continue
				}
				typ, _ := pMap["type"].(string)
				desc, _ := pMap["description"].(string)
				reqMark := ""
				if reqSet[name] {
					reqMark = " (required)"
				}
				sb.WriteString(fmt.Sprintf("  - %s: %s — %s%s\n", name, typ, desc, reqMark))

				// Show enum values if present
				if enumVals, ok := pMap["enum"].([]string); ok {
					sb.WriteString(fmt.Sprintf("    values: %s\n", strings.Join(enumVals, ", ")))
				} else if enumI, ok := pMap["enum"].([]interface{}); ok {
					vals := make([]string, 0, len(enumI))
					for _, v := range enumI {
						vals = append(vals, fmt.Sprintf("%v", v))
					}
					sb.WriteString(fmt.Sprintf("    values: %s\n", strings.Join(vals, ", ")))
				}
			}
		}
	}

	if guide != "" {
		sb.WriteString("\n--- Tool Guide ---\n")
		sb.WriteString(guide)
	}

	return sb.String()
}
