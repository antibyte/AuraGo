# Chapter 18: Appendix

<p align="center">
  <a href="../images/manual-hero.webp"><img src="../images/manual-hero.webp" width="400" alt="AuraGo gopher with a handbook"></a>
</p>

Short reference. The long truth lives in `config_template.yaml` and [Chapter 21](21-api-reference.md).

> Updated: 12 December 2026

---

## Table of Contents

1. [Configuration Reference (Core Structure)](#configuration-reference-core-structure)
2. [API Endpoints](#api-endpoints)
3. [Chat Commands Reference](#chat-commands-reference)
4. [Tool Reference](#tool-reference)
5. [Example Configurations](#example-configurations)
6. [Environment Variables](#environment-variables)
7. [File Paths and Locations](#file-paths-and-locations)
8. [Update History / Changelog](#update-history--changelog)
9. [Useful Resources and Links](#useful-resources-and-links)
10. [Updated Endpoint Short Reference](#updated-endpoint-short-reference)
11. [Updated Tool Short Reference](#updated-tool-short-reference)
12. [License Information](#license-information)

---

## Configuration Reference (Core Structure)

The blocks below show the core structure of `config.yaml` with their default values. They are an orientation for automation and headless deployments — the authoritative and complete source remains `config_template.yaml`.

> [!TIP]
> **Web UI first:** Use **Menu → Config** for day-to-day changes; per-block details live under **Config → Group → Section**. This appendix documents the core structure of `config.yaml` — not every block. `config_template.yaml` is the authoritative and complete source; [Chapter 07](07-configuration.md) lists all 142 top-level blocks.

### Core config.yaml Structure

```yaml
# ============================================
# AuraGo Configuration Reference
# Copy this file and fill in your values
# ============================================

# Server Settings
# ---------------
server:
  host: "127.0.0.1"           # Bind address (use 0.0.0.0 for LAN access)
  port: 8088                  # HTTP server port
  max_body_bytes: 10485760    # Max request body (10MB)

# LLM Providers — configure via the Setup Wizard or Config UI
# -----------------------------------------------------------
providers: []
  # - id: main
  #   type: openrouter
  #   name: "Main LLM"
  #   base_url: https://openrouter.ai/api/v1
  #   api_key: "sk-or-..."
  #   model: "google/gemini-2.0-flash-001"

# LLM Configuration
# -----------------
llm:
  provider: ""                # References provider id from providers list
  multimodal: false           # Enable image inputs in the main agent loop
  helper_enabled: false       # Dedicated helper LLM for analysis/background tasks
  helper_provider: ""         # Helper provider id (empty = no helper LLM)
  helper_model: ""            # Helper model override
  use_native_functions: true  # Use OpenAI function calling
  structured_outputs: false   # Enable constrained decoding
  temperature: 0.7            # Randomness (0.0-2.0)

# Embeddings (for Long-Term Memory)
# ---------------------------------
embeddings:
  provider: "local-granite"   # New-install default; custom providers remain supported
  internal_model: ""
  local:
    backend: "auto"
    context_size: 2048
    batch_size: 2048
  external_url: ""  # For external provider
  external_model: ""  # External model name
  api_key: ""        # API key for external provider

# Agent Behavior
# --------------
agent:
  system_language: "English"  # Response language
  step_delay_seconds: 0       # Delay between calls (rate limiting)
  memory_compression_char_limit: 60000  # Compress context at this size
  system_prompt_token_budget: 0   # 0 = automatic
  adaptive_system_prompt_token_budget: true
  context_window: 0           # 0 = auto-detect from provider API
  show_tool_results: false    # Show raw tool output
  debug_mode: false           # Enable debug instructions
  core_memory_cap_mode: "hard"  # hard/soft cap mode
  core_memory_max_entries: 80   # Max core memory entries
  tool_output_limit: 50000    # Max chars of a single tool result
  workflow_feedback: true     # Enable workflow feedback
  # Danger Zone (all disabled by default)
  sudo_enabled: false
  sudo_unrestricted: false
  allow_shell: false
  allow_python: false
  allow_filesystem_write: false
  allow_network_requests: false
  allow_remote_shell: false
  allow_self_update: false
  allow_mcp: false
  # Web scraping is now controlled via `tools.web_scraper.enabled` (legacy key deprecated)
  output_compression:
    enabled: true
    min_chars: 500
    preserve_errors: true
    shell_compression: true
    python_compression: true
    api_compression: true
    repetitive_substitution:
      enabled: false
      lzw_enabled: true
      min_phrase_chars: 15
      min_occurrences: 3
      min_savings_percent: 15
      max_input_chars: 50000
      max_dictionary_entries: 16
    toon_json:
      enabled: false
      min_savings_percent: 10
      max_rows: 200

# Authentication
# --------------
auth:
  enabled: true               # Enable Web UI login (default)
  session_timeout_hours: 24   # Session duration
  totp_enabled: false         # only effective together with a secret in the vault
  max_login_attempts: 5       # Failed attempts before lockout
  lockout_minutes: 15         # Lockout duration
  # password_hash, session_secret and totp_secret carry yaml:"-" and live
  # exclusively in the vault – they are not config.yaml keys.

# Budget Tracking
# ---------------
budget:
  enabled: true               # Enable cost tracking
  daily_limit_usd: 5          # Daily spending limit
  warning_threshold: 0.8      # Warning at 80% of limit
  reset_hour: 0               # Reset time (midnight)
  enforcement: "warn"         # warn/partial/full
  default_cost:
    input_per_million: 0.4    # Default input cost per 1M tokens
    output_per_million: 0.7   # Default output cost per 1M tokens
  models:                     # Per-model pricing
    - name: "model-name"
      input_per_million: 0.5
      output_per_million: 1.5

# Circuit Breaker (Safety Limits)
# -------------------------------
circuit_breaker:
  max_tool_calls: 20          # Hard limit on tool calls
  llm_timeout_seconds: 600    # LLM call timeout
  llm_per_attempt_timeout_seconds: 120    # Per API attempt timeout used inside retry loops
  llm_stream_chunk_timeout_seconds: 30    # Abort streaming if no chunk arrives within this window
  maintenance_timeout_minutes: 10  # Maintenance timeout
  retry_intervals: ["10s", "2m", "10m"]  # Backoff intervals

# Fallback LLM
# ------------
fallback_llm:
  enabled: false              # Enable failover
  base_url: ""
  api_key: ""                 # Fallback API key
  model: ""
  error_threshold: 2          # Errors before failover
  probe_interval_seconds: 60  # Recovery check interval

# Co-Agents (Parallel Sub-Agents)
# -------------------------------
co_agents:
  enabled: false              # Enable co-agent system
  max_concurrent: 3           # Max parallel co-agents
  llm:
    provider: ""
    base_url: ""              # Fallback to main LLM
    api_key: ""               # Fallback to main LLM
    model: ""
  circuit_breaker:
    max_tool_calls: 12
    timeout_seconds: 300
    max_tokens: 0             # 0 = unlimited
  budget_quota_percent: 25
  cleanup_interval_minutes: 10
  cleanup_max_age_minutes: 30
  max_context_hints: 6
  max_context_hint_chars: 180
  max_result_bytes: 100000

# Telegram Integration
# --------------------
telegram:
  bot_token: ""               # Bot token from @BotFather
  telegram_user_id: 0         # Your numeric user ID
  max_concurrent_workers: 5   # Message processing workers
  readonly: false             # true = the bot answers, but the agent may not send

# Discord Integration
# -------------------
discord:
  enabled: false
  readonly: false             # true = the bot answers, but the agent may not send
  bot_token: ""
  guild_id: ""                # Server ID
  default_channel_id: ""      # Default channel
  allowed_user_id: ""         # Restrict to specific user
  allowed_channel_ids: []     # Channels the agent may use (empty = unrestricted)
  max_concurrent_workers: 5   # Parallel agent runs per message burst

# Email Integration
# -----------------
email:
  enabled: false
  readonly: false             # true = the agent may only fetch, not send
  imap_host: ""               # IMAP server
  imap_port: 993              # IMAP port
  smtp_host: ""               # SMTP server
  smtp_port: 587              # SMTP port
  username: ""
  password: ""                # Legacy key; the password is kept in the Vault
  from_address: ""            # Sender address
  watch_enabled: false        # Auto-check inbox
  watch_interval_seconds: 120 # Check frequency
  watch_folder: "INBOX"       # Folder to watch

# Home Assistant
# --------------
home_assistant:
  enabled: false
  readonly: false             # true = states only, every service call is blocked
  url: ""
  access_token: ""            # Long-lived access token

# Docker Integration
# ------------------
docker:
  enabled: false
  readonly: false             # true = the agent may only inspect, not change containers
  host: ""                    # Docker socket/path

# Proxmox Integration
# -------------------
proxmox:
  enabled: false
  readonly: false             # true = list/status only
  allow_destructive: false    # Allow stop/shutdown/reboot/suspend/reset actions
  url: ""                     # Proxmox host
  token_id: ""                # e.g. "user@pam!tokenname"
  node: ""                    # Node name
  insecure: false             # Skip TLS verification for self-signed certs

# Chromecast
# ----------
chromecast:
  enabled: false
  tts_port: 8090              # TTS streaming port
  advertise_host: ""          # empty picks a LAN address; 127.0.0.1 is never published
  read_only: false            # blocks playback changes; discover and status stay available
  media_host_allowlist: []     # Optional private media hosts/IPs/CIDRs allowed for casting

# Text-to-Speech
# --------------
tts:
  provider: "phonon"          # bundled CPU default; sanoTTS fallback for other languages
  language: "auto"            # sanoTTS follows the user language; unsupported voices use English
  elevenlabs:
    api_key: ""
    voice_id: ""
    model_id: "eleven_multilingual_v2"

# Vision (Image Analysis)
# -----------------------
vision:
  provider: ""                # Provider entry ID
  base_url: ""                # legacy/compat
  api_key: ""                 # legacy/compat
  model: ""                   # legacy/compat

# Whisper (Speech-to-Text)
# ------------------------
whisper:
  provider: ""                # Provider entry ID
  base_url: ""                # legacy/compat
  api_key: ""                 # legacy/compat
  model: ""                   # legacy/compat

# WebDAV Integration
# ------------------
webdav:
  enabled: false
  url: ""                     # WebDAV endpoint
  username: ""
  password: ""                # Legacy key; the password is kept in the Vault

# Koofr Integration
# -----------------
koofr:
  enabled: false
  base_url: "https://app.koofr.net"
  username: ""
  app_password: ""            # Legacy key; the app password is kept in the Vault

# MQTT Integration
# ----------------
mqtt:
  enabled: false
  broker: ""                  # MQTT broker address
  client_id: "aurago"
  username: ""
  password: ""                # Legacy key; the password is kept in the Vault
  topics: []                  # Topics to subscribe
  qos: 0                      # Quality of Service
  relay_to_agent: false       # Forward to agent
  allow_unauthenticated_relay: false  # Relays/MQTT mission triggers need a username or a client certificate over TLS unless true

# MeshCentral Integration
# -----------------------
meshcentral:
  enabled: false
  readonly: true
  allow_power_actions: false  # wake and power; also blocked while readonly is true
  url: ""
  username: ""
  insecure: false
  ca_file: ""                 # PEM CA; ignored when insecure is true
  blocked_operations: []      # Operations to block

# Maintenance (Scheduled Tasks)
# -----------------------------
maintenance:
  enabled: true
  time: "04:00"               # Run time (24h format)

# Logging
# -------
logging:
  log_dir: "./log"
  enable_file_log: true
  enable_prompt_log: false    # Write full LLM requests to log/prompts.log

# Web UI Configuration Editor
# ---------------------------
web_config:
  enabled: true               # Enable config editor in UI

# Invasion Control (Remote Deployment)
# ------------------------------------
invasion_control:
  enabled: false

# File Indexing
# -------------
indexing:
  enabled: true
  directories:
    - path: "./knowledge"     # Directories to index
      collection: ""
      allow_media_analysis: false
  poll_interval_seconds: 60   # Scan frequency
  extensions:                 # File types to index
    - ".txt"
    - ".md"
    - ".json"
    - ".csv"
    - ".log"
    - ".yaml"
    - ".yml"
    - ".pdf"
    - ".docx"
    - ".xlsx"
    - ".pptx"
    - ".odt"
    - ".ods"
    - ".odp"
    - ".rtf"

# Directory Paths
# ---------------
directories:
  data_dir: "./data"
  prompts_dir: "./prompts"
  skills_dir: "./agent_workspace/skills"
  tools_dir: "./agent_workspace/tools"
  vectordb_dir: "./data/vectordb"
  workspace_dir: "./agent_workspace/workdir"

# SQLite Database Paths
# ---------------------
sqlite:
  short_term_path: "./data/short_term.db"
  inventory_path: "./data/inventory.db"
  invasion_path: "./data/invasion.db"
  launchpad_path: "./data/launchpad.db"
  # LTM uses directories.vectordb_dir (not sqlite.long_term_path)

# Built-in Tool Permissions
# -------------------------
tools:
  memory:
    enabled: true
    readonly: false
    ondemand_retrieval:
      enabled: true
      max_essential_memories: 1
      max_available_memories: 6
      max_available_kg_nodes: 6
      max_available_chars: 1600
      dedupe_scope: turn
  knowledge_graph:
    enabled: true
    readonly: false
  secrets_vault:
    enabled: true
    readonly: false
  scheduler:
    enabled: true
    readonly: false
  notes:
    enabled: true
    readonly: false
  missions:
    enabled: true
    readonly: false
  stop_process:
    enabled: true
  inventory:
    enabled: true
  memory_maintenance:
    enabled: true
```

---

## API Endpoints

### REST API

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/health` | Health check | No |
| GET | `/api/config` | Get configuration (masked) | Yes* |
| POST | `/api/config` | Update configuration | Yes* |
| GET | `/api/dashboard/system` | System metrics (CPU, RAM, disk, network, uptime) | Yes* |
| GET | `/api/memory/short-term` | Short-term memory | Yes* |
| GET | `/api/memory/long-term` | Long-term memory | Yes* |
| POST | `/api/memory/query` | Query memories | Yes* |
| GET | `/api/tools` | List available tools | Yes* |
| GET | `/api/vault/status` | Vault status | Yes* |
| POST | `/api/vault/rotate` | Rotate master key | Yes* |
| GET | `/api/dashboard/activity` | Dashboard activity (includes `coagents`) | Yes* |
| POST | `/api/webhook/:token` | Incoming webhook | Token |

*If auth is enabled

### WebSocket/SSE Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /events` | Server-Sent Events (chat and live UI) |
| `GET /api/agodesk/ws` | AgoDesk desktop client |
| `WS /api/invasion/ws` | Invasion eggs |

There is no public `/ws` chat socket and no `/api/tools/execute`. The full UI is a resource set; `/` without a pin is recovery.

Current surfaces (full list in [Chapter 21](21-api-reference.md)):

| Feature | Endpoints |
|---------|-----------|
| go2rtc | `GET /api/go2rtc/status`, `POST /api/go2rtc/test` |
| MeshCore | `GET /api/meshcore/status`, `POST /api/meshcore/test` |
| Bluetooth | `GET /api/bluetooth/status`, `POST /api/bluetooth/reprobe` |
| CYD | `GET /api/cyd/status`, `POST /api/cyd/test` |

### Static Files

| Endpoint | Description |
|----------|-------------|
| `/` | Chat or recovery, depending on the UI set |
| `/desktop`, `/config`, `/dashboard` | Multi-page UI |
| `/attachments/*` | User uploads |

---

## Chat Commands Reference

### Command Summary

| Command | Description | Example |
|---------|-------------|---------|
| `/help` | List all commands | `/help` |
| `/reset` | Clear chat history | `/reset` |
| `/stop` | Interrupt current action | `/stop` |
| `/restart` | Restart AuraGo server | `/restart` |
| `/debug on` | Enable debug mode | `/debug on` |
| `/debug off` | Disable debug mode | `/debug off` |
| `/personality <name>` | List or switch personality | `/personality professional` |
| `/budget [en]` | Show API usage and costs (optionally in English) | `/budget` |
| `/voice on` | Enable voice output | `/voice on` |
| `/voice off` | Disable voice output | `/voice off` |
| `/warnings` | Show warnings | `/warnings` |
| `/sudopwd <pw>` | Set the sudo password | `/sudopwd mypassword` |
| `/addssh` | Add an SSH device | `/addssh` |
| `/credits` | Show OpenRouter credits | `/credits` |

### Detailed Command Reference

#### `/help`
```text
Usage: /help

Lists all available slash commands with brief descriptions.

Example:
You: /help
Agent: 📜 Available Commands:
  • /help: Shows this help
  • /reset: Clears chat history
  ...
```

#### `/reset`
```text
Usage: /reset

Clears the current session's conversation history from short-term
memory. Does NOT affect:
- Long-term memories
- Knowledge graph
- Notes and todos
- Core memory

Use this when:
- Context becomes too long
- Agent seems confused
- Starting a new topic
```

#### `/stop`
```text
Usage: /stop

Immediately interrupts the current agent action. Useful when:
- A tool call is taking too long
- The agent is in an infinite loop
- You want to cancel a running task

Note: Does not undo already completed actions.
```

#### `/restart`
```text
Usage: /restart

Gracefully restarts the AuraGo server. All connections will be
disconnected. The agent will:
1. Complete current operation
2. Save state
3. Exit with code 42
4. Auto-restart (if using systemd/service)
```

#### `/debug`
```text
Usage: /debug [on|off]

Controls debug output verbosity.

Arguments:
  on   - Enable detailed error reporting
  off  - Disable detailed output
  (no arg) - Toggle current state

When enabled:
- Full tool output shown
- Stack traces in errors
- Verbose logging
```

#### `/personality`
```text
Usage: /personality [name]

Without arguments: Lists available personalities
With argument: Switches to specified personality

Available personalities:
  - friend      (casual, warm)
  - professional (formal, efficient)
  - neutral     (balanced)
  - punk        (rebellious)
  - terminator  (direct, minimal)
  - mcp         (protocol-focused)

Example:
You: /personality professional
Agent: 🎭 Personality switched to professional
```

#### `/budget`
```text
Usage: /budget

Displays today's API usage statistics:
- Input tokens used
- Output tokens used
- Estimated cost in USD
- Daily limit status
- Reset time

Only available when budget.enabled is true.
```

---

## Tool Reference

### Tool Categories

| Category | Tools | Description |
|----------|-------|-------------|
| System | execute_shell, execute_python, system_metrics | Core system operations |
| Filesystem | filesystem, file_editor, file_search | File management |
| Memory | manage_memory, query_memory, remember | Memory operations |
| Knowledge | knowledge_graph | Knowledge graph |
| Web | ddg_search, web_scraper, site_crawler, web_capture | Internet access |
| Communication | send_email, send_telegram, send_discord, send_whatsapp | Messaging |
| Smart Home | home_assistant, chromecast | Home Assistant |
| Infrastructure | docker, proxmox, ollama | Infrastructure mgmt |
| Storage | webdav, koofr | Cloud storage |
| Scheduling | cron_scheduler, follow_up, manage_missions | Task scheduling |
| Development | github, homepage_git | Development tools |
| Utility | analyze_image, transcribe_audio | Utilities |

### Common Tool Parameters

#### File Operations
```yaml
filesystem:
  operation: string    # read_file, write_file, delete, copy, move, list_dir, create_dir, stat, copy_batch, move_batch, delete_batch, create_dir_batch (required)
  file_path: string    # Path to the file or directory (required)
  content: string      # Content to write (for write_file)
  destination: string  # Destination path (for copy/move)
  items: []object      # Batch items (for the batch operations)

file_editor:
  operation: string    # str_replace, str_replace_all, insert_after, insert_before, append, prepend, delete_lines, hashline
  file_path: string    # Path of the file (required)
```

#### Shell Execution
```yaml
execute_shell:
  command: string     # Shell command (required)
  background: boolean # Run in background (optional)
```

> [!NOTE]
> The time limit for foreground executions is set by `tools.python_timeout_seconds` (default: 30 seconds), not by a tool parameter.

#### Python Execution
```yaml
execute_python:
  code: string          # Complete Python code (required)
  description: string   # Brief description of the script (optional)
  background: boolean   # Run as a background process (optional)
  enable_tool_bridge: boolean  # Call AuraGo tools through the loopback API (optional)
```

#### Web Search
```yaml
ddg_search:
  query: string        # Search query (required)
  max_results: int     # Max results (optional, default: 5)
  search_query: string # Focused question for summary mode (optional)

web_scraper:
  url: string          # URL to scrape (required)
  selector: string     # CSS selector (optional)
  mode: string         # Scraping mode (optional)
```

#### Memory Operations
```yaml
manage_memory:
  operation: string   # add, update, delete, remove, list (required)
  id: string          # Entry ID (for update/delete)
  content: string     # Content (for add/update)
  category: string    # Category (optional)
  priority: int       # Priority 1-10 (optional)

query_memory:
  query: string       # Search query (required)
  limit: int          # Max results (optional, default: 5)
  threshold: float    # Similarity threshold (optional)

recall_memory:
  ids: [string]       # Memory IDs from AVAILABLE CONTEXT INDEX entries

explore_kg:
  ids: [string]       # KG node IDs from AVAILABLE CONTEXT INDEX entries
  depth: int          # Traversal depth 1-3 (optional)
  limit: int          # Max nodes/edges per ID (optional)
```

#### Email
```yaml
send_email:
  to: string          # Recipient (required)
  subject: string     # Subject (required)
  body: string        # Body text (required)
  attachments: []string  # File paths (optional)
```

#### Docker
```yaml
docker:
  operation: string      # list_containers, inspect, start, stop, restart, logs, create, run, list_images, pull, list_networks, list_volumes, exec, stats, compose, … (required)
  container_id: string   # Container ID or name
  image: string          # Image name with optional tag
```

#### Home Assistant
```yaml
home_assistant:
  operation: string   # get_states, get_state, call_service, list_services (required)
  entity_id: string   # Entity ID (e.g. "light.living_room")
  domain: string      # HA domain (e.g. "light", "switch")
  service: string     # Service (e.g. "turn_on", "turn_off", "toggle")
  service_data: object  # Extra service call parameters (optional)
```

#### Scheduling
```yaml
cron_scheduler:
  operation: string   # add, list, remove, enable, disable (required)
  cron_expr: string   # Cron expression (e.g. "0 9 * * *")
  task_prompt: string # Prompt to execute
  id: string          # Job ID (for remove/enable/disable)
  label: string       # Display name

follow_up:
  task_prompt: string      # Task description (required)
  delay_seconds: int       # Delay before it starts (optional)
```

### Filesystem Tools

| Tool | Parameters | Description |
|------|------------|-------------|
| `filesystem` | `operation`, `file_path`, `content`, `destination` | File operations |
| `file_editor` | `operation`, `file_path` | Edit text files |
| `execute_shell` | `command`, `background` | Shell commands |
| `execute_python` | `code`, `description`, `background` | Python code |

### Web Tools

| Tool | Parameters | Description |
|------|------------|-------------|
| `ddg_search` | `query`, `max_results` | Web search |
| `web_scraper` | `url`, `selector` | Scrape a web page |
| `site_crawler` | `url`, `max_depth`, `max_pages` | Crawl a website |
| `api_request` | `method`, `url`, `headers`, `body` | API calls |

### Memory Tools

| Tool | Parameters | Description |
|------|------------|-------------|
| `manage_memory` | `operation`, `id`, `content` | Manage memory |
| `query_memory` | `query`, `limit` | Semantic search |
| `remember` | `content`, `category` | Route information into the right memory system |
| `knowledge_graph` | `operation`, `entity`, `relation` | Knowledge graph |

### Docker Tools

| Tool | Parameters | Description |
|------|------------|-------------|
| `docker` | `operation`, `container_id`, `image` | Docker management |

### Scheduling Tools

| Tool | Parameters | Description |
|------|------------|-------------|
| `cron_scheduler` | `operation`, `cron_expr`, `task_prompt` | Cron jobs |
| `manage_missions` | `operation`, `title`, `command` | Missions |

---

## Example Configurations

### Minimal Configuration

```yaml
# Absolute minimum to run AuraGo
server:
  host: "127.0.0.1"
  port: 8088

llm:
  api_key: "sk-or-v1-YOUR-KEY-HERE"
  model: "arcee-ai/trinity-large-preview:free"
```

### Development Setup

```yaml
# For development and testing
server:
  host: "127.0.0.1"
  port: 8088

llm:
  provider: "openrouter"
  api_key: "sk-or-v1-DEV-KEY"
  model: "meta-llama/llama-3.1-8b-instruct:free"
  temperature: 0.8

agent:
  debug_mode: true
  show_tool_results: true

logging:
  enable_file_log: true
  log_dir: "./log"
```

### Production with Full Features

```yaml
# Production-ready configuration
server:
  host: "0.0.0.0"
  port: 8088

auth:
  enabled: true
  totp_enabled: true           # only effective together with a secret in the vault
  # The password hash, session secret and TOTP secret live in the vault,
  # not in config.yaml. See chapter 14.

llm:
  provider: "openrouter"
  api_key: "sk-or-v1-PROD-KEY"
  model: "anthropic/claude-3.5-sonnet"
  temperature: 0.7

embeddings:
  provider: "external"
  external_url: "http://localhost:11434/v1"
  external_model: "nomic-embed-text"

agent:
  system_language: "English"
  personality_engine: true
  core_personality: "professional"

budget:
  enabled: true
  daily_limit_usd: 10
  enforcement: "warn"
  warning_threshold: 0.8

circuit_breaker:
  max_tool_calls: 25
  llm_timeout_seconds: 300

fallback_llm:
  enabled: true
  api_key: "sk-or-v1-BACKUP-KEY"
  model: "google/gemini-2.5-flash-lite-preview-09-2025"

telegram:
  bot_token: "123456:ABC..."
  telegram_user_id: 123456789

discord:
  enabled: true
  bot_token: "..."
  allowed_user_id: "..."

home_assistant:
  enabled: true
  url: "http://homeassistant.local:8123"
  access_token: "..."

docker:
  enabled: true

maintenance:
  enabled: true
  time: "04:00"
```

### Docker Configuration

```yaml
# For Docker deployment
server:
  host: "0.0.0.0"  # Required for Docker!
  port: 8088

llm:
  api_key: "${LLM_API_KEY}"  # From environment
  model: "arcee-ai/trinity-large-preview:free"

# Access host services
docker:
  enabled: true
  host: "unix:///var/run/docker.sock"

home_assistant:
  enabled: true
  url: "http://host.docker.internal:8123"
  access_token: "..."

embeddings:
  provider: "external"
  external_url: "http://host.docker.internal:11434/v1"
```

### Local LLM with Ollama

```yaml
# Using local models via Ollama
llm:
  provider: "ollama"
  base_url: "http://localhost:11434/v1"
  api_key: "dummy"  # Ollama doesn't require auth
  model: "llama3.1:8b"

embeddings:
  provider: "external"
  external_url: "http://localhost:11434/v1"
  external_model: "nomic-embed-text"

agent:
  context_window: 8192  # Adjust for local model
```

### Smart Home Focus

```yaml
# Optimized for home automation
server:
  host: "0.0.0.0"
  port: 8088

llm:
  api_key: "..."
  model: "google/gemini-2.5-flash-lite-preview-09-2025"
  temperature: 0.3  # More deterministic

agent:
  system_language: "English"
  core_personality: "neutral"
  show_tool_results: true

home_assistant:
  enabled: true
  url: "http://homeassistant.local:8123"
  access_token: "..."

chromecast:
  enabled: true
  tts_port: 8090
  advertise_host: ""
  read_only: false
  media_host_allowlist: []

tts:
  provider: "google"
  language: "en"

telegram:
  bot_token: "..."
  telegram_user_id: 123456789
```

---

## Environment Variables

### Required Variables

| Variable | Description | Format |
|----------|-------------|--------|
| `AURAGO_MASTER_KEY` | Vault encryption key | 64-char hex string |
| `AURAGO_MASTER_KEY_FILE` | Path to a file holding the master key | File path |

### Optional Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `AURAGO_SERVER_HOST` | Server bind address (overrides `server.host`) | `127.0.0.1` |
| `AURAGO_ASSETS_DIR` | Root of the versioned web asset set | `<binary directory>/assets/web` |
| `LLM_API_KEY` | LLM API key | From config |
| `EMBEDDINGS_API_KEY` | Embeddings API key | From config |

> [!NOTE]
> `AURAGO_CONFIG_PATH`, `AURAGO_LOG_LEVEL` and `AURAGO_DATA_DIR` do not exist. The config path comes from the `-config` flag, the log level from the `logging` block of `config.yaml`, and the data directory from `directories.data_dir`.

### Master Key Generation

```bash
# Linux/macOS
export AURAGO_MASTER_KEY=$(openssl rand -hex 32)

# Windows PowerShell
$env:AURAGO_MASTER_KEY = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })

# Verify length (should be 64 characters)
echo ${#AURAGO_MASTER_KEY}  # Linux/macOS
$env:AURAGO_MASTER_KEY.Length  # PowerShell
```

### Docker Environment

```bash
# Create .env file
cat > .env << EOF
AURAGO_MASTER_KEY=$(openssl rand -hex 32)
EOF

# Or export directly
export AURAGO_MASTER_KEY="your-64-character-hex-key"
docker compose up -d
```

---

## File Paths and Locations

### Default Directory Structure

```text
AuraGo/
├── aurago                    # Main executable
├── config.yaml               # Configuration
├── .env                      # Environment variables
├── prompts/                  # Identity, rules, personalities
├── assets/web/               # Installed UI resource set
├── agent_workspace/
│   ├── skills/               # Python skills
│   ├── tools/                # Agent-created tools
│   │   └── manifest.json     # Tool registry
│   └── workdir/              # Sandbox (jail root for file tools)
│       ├── attachments/      # Uploaded files
│       └── venv/             # Python virtual env
├── data/
│   ├── short_term.db         # Chat / STM (SQLite)
│   ├── inventory.db          # Device inventory
│   ├── invasion.db           # Remote deployment
│   ├── system_tasks.db       # Cron + background tasks
│   ├── vault.bin             # Encrypted secrets (AES-256-GCM)
│   └── vectordb/             # Semantic memory (chromem)
└── log/
    ├── aurago.log            # Application logs
    └── web_access.log        # HTTP access
```

### Platform-Specific Paths

AuraGo does not create operating-system-specific default directories. Configuration, data and logs live relative to the working directory or at the paths set in `config.yaml`.

| Environment | Configuration | Data and logs |
|-------------|---------------|---------------|
| Linux, macOS, Windows | `config.yaml` in the working directory | `directories.data_dir` (default `./data`), `logging.log_dir` (default `./log`) |
| Docker | `/app/data/config.yaml` | under `/app/data`; the image only ships `/app/config.yaml.default` |

### Configuration File Locations

| File | Purpose | Source |
|------|---------|--------|
| `config.yaml` | Main configuration | `-config` flag, default `config.yaml` in the working directory – there is **no** search order |
| `.env` | Environment variables | `<directory of config.yaml>/.env` |
| `/etc/aurago/master.key` | Vault master key | additionally read as a dotenv file |
| `prompts/` | System prompts | Config: `directories.prompts_dir` |

### Logs

Application output goes to `log/aurago.log`. HTTP access goes to `log/web_access.log`. There is no `supervisor.log` rotation scheme.

---

## Update History / Changelog

Version numbers and feature lists belong in GitHub Releases. This handbook describes the state as of **12 December 2026**.

### Update Checklist

When updating AuraGo:

```text
□ Read release notes for breaking changes
□ Backup data/ directory (a .ago backup also includes the desktop files and projects)
□ Export current config: cp config.yaml config.yaml.backup
□ Download new binary
□ Compare config.yaml with new defaults
□ Restart service
□ Verify functionality with /help command
□ Check logs for errors
□ Remote Control: create new enrollment tokens and replace pre-upgrade remote agents if the release notes say so
```

---

## Useful Resources and Links

### Official Resources

| Resource | Where | Purpose |
|----------|-------|---------|
| GitHub Repository | github.com/antibyte/AuraGo | Source code, issues |
| Releases | github.com/antibyte/AuraGo/releases | Pre-built binaries |
| Documentation | `documentation/` | Detailed guides |
| Discord bot setup | `documentation/discord_setup.md` | Bot setup and bot token |

### LLM Providers

| Provider | URL | Free tier |
|----------|-----|-----------|
| OpenRouter | openrouter.ai | Yes |
| OpenAI | platform.openai.com | No |
| Anthropic | anthropic.com | No |
| Ollama | ollama.com | Yes (local) |
| LM Studio | lmstudio.ai | Yes (local) |

### Community

| Platform | Link | Purpose |
|----------|------|---------|
| GitHub Issues | github.com/antibyte/AuraGo/issues | Bug reports |
| GitHub Discussions | github.com/antibyte/AuraGo/discussions | Q&A |

### Related Projects

| Project | URL | Purpose |
|---------|-----|---------|
| chromem-go | github.com/philippgille/chromem-go | Vector database |
| go-openai | github.com/sashabaranov/go-openai | OpenAI client |
| telegram-bot-api | github.com/go-telegram-bot-api | Telegram integration |
| discordgo | github.com/bwmarrin/discordgo | Discord integration |

### Learning Resources

| Topic | Resource |
|-------|----------|
| YAML | yaml.org/spec |
| Markdown | markdownguide.org |
| Go | go.dev/doc |
| SQLite | sqlite.org/docs |
| Docker | docs.docker.com |

### Tools & Utilities

| Tool | Link |
|------|------|
| YAML Validator | yamllint.com |
| Cron Generator | crontab.guru |
| bcrypt Generator | bcrypt-generator.com |
| TOTP Apps | Google Authenticator, Authy, Aegis |

---

## Updated Endpoint Short Reference

| Feature | Endpoints |
|---------|-----------|
| Security Proxy | `GET /api/proxy/status`, `POST /api/proxy/start`, `POST /api/proxy/stop`, `POST /api/proxy/reload`, `GET /api/proxy/logs` |
| Web Push | `GET /api/push/vapid-pubkey`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe`, `GET /api/push/status` |
| Video generation | `POST /api/video-generation/test` |
| Managed Ollama | `GET /api/ollama/managed/status`, `POST /api/ollama/managed/recreate` |
| File KG Sync | `GET /api/debug/file-sync-status`, `GET /api/debug/kg-file-sync-stats`, `POST /api/debug/kg-file-sync-cleanup` |
| A2A | `GET /api/a2a/status`, `GET /api/a2a/card`, `GET /api/a2a/remote-agents`, `POST /api/a2a/test` |
| Backup/Restore | `POST /api/backup/create`, `POST /api/backup/import`, `GET /api/backup/estimate`, `GET /api/backup/report`, `GET /api/backup/restore-status`, `POST /api/backup/restore-status` (confirm), `DELETE /api/backup/restore-status` |
| go2rtc | `GET /api/go2rtc/status`, `POST /api/go2rtc/test` |
| MeshCore | `GET /api/meshcore/status`, `POST /api/meshcore/test` |
| Bluetooth | `GET /api/bluetooth/status`, `POST /api/bluetooth/reprobe` |
| CYD | `GET /api/cyd/status`, `POST /api/cyd/test` |

## Updated Tool Short Reference

| Tool | Purpose |
|------|---------|
| `generate_video` | Create short AI videos from text or image prompts |
| `send_video` | Send video files to the user with an inline player |
| `ldap` | Search and authenticate against LDAP/Active Directory |
| `wait_for_event` | Wait asynchronously for a background process, HTTP endpoint or file change |
| `follow_up` | Schedule an autonomous follow-up task after the current answer |

---

## License Information

### AuraGo License

This project is provided as-is for personal and educational use.

```text
Copyright (c) 2024 AuraGo Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Third-Party Licenses

AuraGo uses the following open-source components:

| Library | License | Purpose |
|---------|---------|---------|
| go-openai | Apache-2.0 | OpenAI API client |
| chromem-go | MPL-2.0 | Vector database |
| diago | MPL-2.0 | Native SIP dialog and media handling |
| sipgo | BSD-2-Clause | SIP protocol stack |
| go-mp3 | Apache-2.0 | Pure-Go telephone TTS audio decoding |
| modernc.org/sqlite | BSD-3 | SQLite driver |
| telegram-bot-api | MIT | Telegram bot |
| discordgo | BSD-3 | Discord bot |
| gopsutil | BSD-3 | System metrics |
| golang.org/x/crypto | BSD-3 | Cryptography |
| cron/v3 | MIT | Task scheduling |
| vishen/go-chromecast | Apache-2.0 | Chromecast control |
| yaml.v3 | MIT AND Apache-2.0 | YAML parsing |

The compact external-project inventory and the license texts that must travel with a redistribution are in `licences/UEBERSICHT.md`. Upstream repositories remain the source for a pinned image digest.

### Attribution

When using AuraGo in projects or publications, please consider acknowledging:
- The AuraGo project and contributors
- The underlying LLM providers
- Open-source libraries used

---

> [!TIP]
> Keep this appendix handy as a quick reference. The configuration reference and command tables are especially useful when setting up new instances or customizing behavior.

---

*End of Appendix — Last updated: 12 December 2026*

---

**Previous Chapter:** [Chapter 17: Glossary](./17-glossary.md)
**Next Chapter:** [Chapter 19: Skills](./19-skills.md)
