# Chapter 7: Configuration

<p align="center">
  <a href="../images/manual-install.webp"><img src="../images/manual-install.webp" width="480" alt="AuraGo gopher setting things up"></a>
</p>

Web UI first. YAML for headless and GitOps. Secrets in the vault, not the file. `config_template.yaml` is the schema; a file named `config.yaml` in the GitHub root does not exist.

---

## Table of Contents

1. [Configuration Overview](#configuration-overview)
2. [Editing Configuration](#editing-configuration)
3. [The config.yaml Structure](#the-configyaml-structure)
4. [Task Rules](#task-rules)
5. [Provider System](#provider-system)
6. [Server Settings](#server-settings)
7. [Agent Behavior Settings](#agent-behavior-settings)
8. [Tool Configuration](#tool-configuration)
9. [Skill Manager](#skill-manager)
10. [Media Registry](#media-registry)
11. [Background Tasks](#background-tasks)
12. [Embeddings Configuration](#embeddings-configuration)
13. [Personality Settings](#personality-settings)
14. [Co-Agents Configuration](#co-agents-configuration)
15. [Logging Configuration](#logging-configuration)
16. [Other Configuration Blocks (Overview)](#other-configuration-blocks-overview)
17. [New Runtimes and Local Integrations](#new-runtimes-and-local-integrations)
18. [Common Configuration Examples](#common-configuration-examples)
19. [Environment Variables](#environment-variables)
20. [Configuration Validation](#configuration-validation)
21. [Compact YAML Reference](#compact-yaml-reference)
22. [Advanced Config Blocks](#advanced-config-blocks)
23. [Summary](#summary)
24. [Next Steps](#next-steps)

---

## Configuration Overview

AuraGo uses YAML for configuration. The default configuration file is `config.yaml` in the application directory. A sample configuration is provided with the project.

> [!TIP]
> Most settings can be made comfortably through the Web UI today. Changes to `config.yaml` generally require a restart of AuraGo.

### File Structure

```text
config.yaml          # Main configuration file
config_debug.yaml    # Debug/testing configuration (optional)
```

### Configuration Sections

| Section | Purpose |
|---------|---------|
| `server` | Web server host, port, and limits |
| `llm` | Primary LLM provider and model settings |
| `providers` | Reusable provider definitions (OpenAI, OpenRouter, Ollama, etc.) |
| `embeddings` | Vector embedding provider for memory |
| `agent` | Core agent behavior and limits |
| `personality` | Personality engine and user profiling |
| `tools` | Built-in tool permissions and timeouts |
| `rules` | Task-specific Markdown guardrails for the agent |
| `telegram` | Telegram bot integration |
| `whatsapp` | WhatsApp channel (linked device, owner numbers) |
| `discord` | Discord bot integration |
| `email` | IMAP/SMTP email settings |
| `home_assistant` | Smart home integration |
| `docker` | Docker container management |
| `webhooks` | Incoming webhook configuration |
| `budget` | Cost tracking and limits |
| `logging` | Log file settings |
| `auth` | Web UI authentication |
| `storymaker` | Storymaker video studio and its AI author |
| `chibi_sensei` | Chibi Sensei small-model training studio |
| `findit` | Inventory of parts, equipment and storage locations |
| `kaggle` | Kaggle workspace and notebook IDE |

---

## Editing Configuration

### Web UI (Recommended)

The easiest way to configure AuraGo is through the built-in Web UI:

1. **Open the Web UI** at the address the installer printed — on a fresh installation `https://localhost` or `https://localhost:8443` (native) and `https://localhost:8443` (Docker); existing installations without HTTPS use `http://localhost:8088`
2. **Click the radial menu** (≡) in the top-left corner
3. **Select "Config"**
4. **Navigate the 15 groups on the left sidebar**:
   - **AI models** – Providers, LLM Settings, LLM router, Fallback LLM, Local models, Ollama, Embeddings, Vision, Budget, AI Gateway, Manifest, OmniRoute
   - **Agent behavior** – Agent, Prompts & Personas, Personality, Rules, Heartbeat, Co-Agents, Memory Analysis, Mission Preparation, Decisions, Optimizations, Output Compression
   - **Speech & telephony** – Speech, Text-to-Speech, Speech Lab, Realtime Speech, Telephone agent, Dograh, SIP Phone, Telnyx
   - **Agent tools** – Tool Permissions, Information Tools, Network Tools, Brave Search, Web Scraper, Browser Automation, Local Wikipedia, Sandbox, Skill Manager, Daemon Skills
   - **External tool sources** – MCP Servers, Composio, Hugging Face, Kaggle, Manus, treg, EvoMap, YepAPI
   - **Apps & workspaces** – Virtual Desktop, EasyDrag flows, Virtual Computers, Game Maker Studio, Forma Studio, CYD Creator, Chibi Sensei, Detective, Newspaper, Space Agent, Homepage
   - **Media** – Image Generation, SVG Generator, Music Generation, Video Generation, Media Conversion, Video & YouTube, Document Creator
   - **Communication** – Telegram, WhatsApp, Discord, Rocket.Chat, Email, AgentMail, Notifications, Webhooks
   - **Productivity** – GitHub, Google Workspace, Google Workspace via gog, Paperless-ngx, Obsidian
   - **Storage & publishing** – S3 Storage, WebDAV, Koofr, OneDrive, Netlify, Vercel, here.now, Cloudflare Tunnel
   - **Smart home & devices** – Home Assistant, MQTT, Cheap Yellow Display, Chromecast, Bluetooth, MeshCore, 3D Printers, go2rtc Cameras, Frigate NVR, RuView
   - **Infrastructure & monitoring** – Docker, Devices, Proxmox, TrueNAS, Tailscale, Fritz!Box, AdGuard Home, Uptime Kuma, Grafana, Jellyfin, MeshCentral, Ansible, Remote Control, LDAP / AD, SQL Connections
   - **Networking & security** – Web Config & Login, Security Proxy, Firewall, PromptSec Guardian, LLM Guardian, VirusTotal, MCP Server, A2A Protocol
   - **System** – Server, Directories, Databases, Logging, Maintenance, Indexing, Local network shares, Backup & Restore, Updates
   - **⚠️ Danger Zone** – the switches that give the agent far-reaching rights
5. **Toggle switches**, **fill in fields** and **click "Save"** at the bottom of the page

> [!TIP]
> Sensitive values such as API keys or passwords are stored in the vault automatically when you enter them through the Web UI.

> [!TIP]
> The Web UI validates configuration before saving, preventing syntax errors.

Schema-rendered integration sections (including Telegram, Discord, Rocket.Chat, Home Assistant, Proxmox, S3, Frigate, and Ansible) expose a read-only **Test connection** button. Tests work only with the **saved** configuration and stored Vault credentials — dirty or incomplete sections stay locked with a visible reason. The tests send only read-only status/authentication requests: they never send messages, execute playbooks, or mutate remote state.

### Config UX (Sidebar, Save Bar, Unsaved Changes)

| Feature | Behavior |
|---------|----------|
| **Sidebar search** | Filter sections; keyboard navigation with arrow keys and Enter |
| **Fixed save bar** | Save button and status stay visible while scrolling |
| **Unsaved changes** | Switching the sidebar or browser back/forward → confirmation dialog |
| **Save status** | Progress announced to screen readers (`role="status"`) |
| **Toggles** | Switch semantics and keyboard operation |
| **Connection tests** | Schema-driven sections (incl. Telegram, Discord, Rocket.Chat, Home Assistant, Proxmox, S3, Frigate, Ansible) offer a read-only **Test connection** button |

> Tip: Hash URLs such as `/config#server` jump straight to a section.

### Which Changes Require a Restart?

| Change | Restart Required? |
|--------|-------------------|
| `server` (host, port, HTTPS) | Yes |
| `agent.max_concurrent_loops` | Yes |
| `tools.skill_manager.enabled` | Yes |
| `tools.daemon_skills` | Yes |
| `sqlite` (database paths) | Yes |
| `directories` | Yes |
| `embeddings` (provider and model) | Yes |
| `embeddings.corpus_max_size_mb` | Yes |
| `chromecast` | Yes |
| `webhooks.enabled` | Yes |
| `flows` (runtime limits) | Yes |
| `game_maker` (runtime and service) | Yes |
| `cyd_creator` (builder and service) | Yes |
| `agent.sudo_unrestricted` (with a hardened systemd unit) | Yes |
| LLM provider | No (runtime switchable) |
| Telegram bot token | No (hot reload) |
| Discord bot token | No (hot reload) |
| Personality settings | No |
| Memory settings | No |
| Tool permissions (except Skill Manager and Daemon Skills) | No |

### Direct YAML Editing

Advanced users or Docker deployments can edit `config.yaml` directly:

```bash
nano config.yaml    # or vim, code, notepad
```

1. Open `config.yaml` in a text editor
2. Make changes following YAML syntax
3. Save the file
4. Restart AuraGo

**Advantages:**
- Full control
- Comments possible
- Faster for bulk changes or GitOps workflows

---

## The config.yaml Structure

```yaml
# Top-level sections
providers:        # LLM providers (multiple allowed)
llm:              # Main LLM configuration
embeddings:       # Embedding model for RAG
agent:            # Agent behavior
server:           # Web server settings
tools:            # Tool permissions
rules:            # Task-related agent guardrails

# Integrations (selection)
telegram:         # Telegram bot
whatsapp:         # WhatsApp channel (linked device)
discord:          # Discord bot
email:            # Email (IMAP/SMTP)
home_assistant:   # Home Assistant
docker:           # Docker API
webhooks:         # Incoming webhooks
mcp:              # Model Context Protocol

# Further features
budget:           # Cost control
fallback_llm:     # Backup LLM
co_agents:        # Parallel sub-agents
maintenance:      # Nightly maintenance
invasion_control: # Remote deployment
indexing:         # File indexing
sandbox:          # Isolated execution
notifications:    # Push notifications
personality:      # Personality & mood
a2a:              # Agent-to-Agent protocol
music_generation: # AI music generation
security_proxy:   # Reverse proxy & protection
egg_mode:         # Cluster worker mode
firewall:         # Firewall integration
journal:          # Auto-journal entries
storymaker:       # Storymaker video studio and AI author
findit:           # Inventory, storage locations and stock
kaggle:           # Kaggle workspace and notebook IDE
```

---

## Task Rules

Task rules are Markdown guardrails that AuraGo loads before matching workflows or tools. They live under `prompts/rules/<id>/rule.md`, can be edited in **Config → Agent behavior → Rules**, and are matched by tool name, workflow tag, or keyword. Built-in rules are embedded in the binary, disk files override them, and the UI can restore the embedded version. Keywords match whole words only (a plural or inflection ending such as `s`, `en` or `'s` is accepted after keywords of four or more letters), and URLs and external data such as mail or web content are not searched.

> 🖥️ **Web UI:** Go to **Config → Agent behavior → Rules** to enable rules and edit individual rule files.

### YAML Reference
```yaml
rules:
  enabled: true
```

Homepage workflows include an additional global `prompts/rules/homepage/DESIGN.md`. If a homepage project contains its own `DESIGN.md`, AuraGo appends it as design-system context only; it does not override security policy or tool permissions.

---

## Provider System

The `providers` section defines reusable LLM connections. Multiple components can reference the same provider by its `id`.

> 🆕 **Since version 2.x:** The provider system enables central management of multiple LLM connections.

> 🖥️ **Web UI:** Go to **Config → AI models → Providers** to manage connections and Vault credentials. Save first, then use the diagnostics tab: **Metadata test** never generates text; **Model test** is an explicit, potentially paid generation. Passive status makes no provider request. Conflicts keep your draft until you explicitly reload. Assign the active connection for `llm`, `vision`, `whisper` or `embeddings` via the dropdown. See [Provider management](../../provider-management.md) for credential removal, limits, OAuth status and API migration.

### YAML Example
```yaml
providers:
  - id: openrouter-main
    name: "OpenRouter Main"
    type: openrouter
    base_url: https://openrouter.ai/api/v1
    model: arcee-ai/trinity-large-preview:free

  - id: ollama-local
    name: "Local Ollama"
    type: ollama
    base_url: http://localhost:11434/v1
    model: llama3.1

llm:
    provider: openrouter-main    # Reference to provider ID
    use_native_functions: true   # Enable function calling
    temperature: 0.7             # Creativity (0.0-2.0)
    structured_outputs: false    # Enable structured output mode

embeddings:
    provider: local-granite
    local:
        backend: auto
        context_size: 2048
        batch_size: 2048
```

### Supported Provider Types

| Type | Description | Example Base URL |
|------|-------------|------------------|
| `openai` | OpenAI API | `https://api.openai.com/v1` |
| `openrouter` | OpenRouter (unified API) | `https://openrouter.ai/api/v1` |
| `ollama` | Local Ollama instance | `http://localhost:11434/v1` |
| `anthropic` | Anthropic Claude (optional thinking budget) | `https://api.anthropic.com/v1` |
| `google` | Google Gemini | `https://generativelanguage.googleapis.com/v1beta` |
| `custom` | Any OpenAI-compatible API | Variable |
| `glm` / `zai` | Z.ai GLM models (OpenAI-compatible, dedicated transport) | Variable |
| `xai` | xAI Grok | `https://api.x.ai/v1` |
| `deepseek` / `groq` / `mistral` / `moonshot` / `qwen` | DeepSeek, Groq, Mistral AI, Moonshot (Kimi), and Alibaba Qwen | Variable |
| `agnes` | Agnes AI (OpenAI-compatible with thinking support; the `agnes-image`/`agnes-video` model families serve image and video generation) | `https://apihub.agnes-ai.com/v1` |
| `copilot` / `opencode-go` | GitHub Copilot and OpenCode Go (own auth/routing schemes) | Variable |
| `workers-ai` | Cloudflare Workers AI (also via the AI Gateway) | `https://api.cloudflare.com/client/v4` |
| `stability` / `ideogram` | Image generation: Stability AI and Ideogram | Variable |
| `vision` | Dedicated vision/image-analysis endpoint | Variable |
| `minimax` | MiniMax (LLM with dedicated transport; also a TTS provider) | Variable |
| `yepapi` | YepAPI (SEO/SERP/social lookups; provider entry for the YepAPI tools) | Variable |
| `manifest` | Manifest.build gateway (managed/external, OpenAI-compatible providers) | Variable |
| `omniroute` | OmniRoute OpenAI-compatible gateway (managed or external) | Variable |
| `huggingface` | Hugging Face inference | Variable |
| `cloudflare-rest` | Cloudflare REST API; stays independent of the AI Gateway | Variable |
| `cerebras` | Cerebras inference | Variable |
| `perplexity` | Perplexity Sonar | Variable |
| `llamacpp` / `lmstudio` | Local llama.cpp and LM Studio servers | `http://localhost:8080/v1` |

> [!TIP]
> Which providers and models the Web UI offers is driven by the bundled model catalog (`model_catalog`, see the block table below). The catalog is a snapshot — you can still enter models newer than the catalog.

> [!WARNING]
> **Recommended migration:** Use the new provider system for more flexibility. The old "inline" configuration still works, but is no longer recommended.

### LLM Parameters

| Parameter | Default | Description |
|-----------|---------|-------------|
| `temperature` | `0.7` | Controls randomness. Lower = more deterministic, higher = more creative |
| `use_native_functions` | `true` | Enable native function calling (tool use) |
| `structured_outputs` | `false` | Force structured JSON outputs; deprecated fallback when provider or model capabilities are unknown |
| `helper_enabled` | `false` | Enable dedicated helper LLM for internal analysis/background features |
| `helper_provider` | `""` | Provider ID for helper LLM |
| `helper_model` | `""` | Model override for helper LLM (smaller/cheaper recommended) |
| `multimodal` | `false` | Deprecated fallback when provider or model capabilities are unknown |
| `multimodal_provider_types_extra` | `[]` | Legacy fallback: extra provider types treated as multimodal-capable |
| `anthropic_thinking.enabled` | `false` | Thinking on; always-on Claude models require `true` |
| `anthropic_thinking.budget_tokens` | `10000` | Manual thinking budget; `0` uses the default |
| `anthropic_thinking.model_allowlist` | `[]` | Exact or prefix allowlist (supports a `*` suffix); empty = auto-detect |

> 🔍 **Deep Dive: Temperature Settings**
> - `0.0` - Deterministic, same input always produces same output
> - `0.7` - Balanced creativity and consistency (recommended)
> - `1.0+` - More creative, may hallucinate more
> - `2.0` - Maximum randomness, often incoherent

---

## Server Settings

The `server` section controls the web interface and API endpoints. For Docker, `host` must be set to `0.0.0.0`.

> 🖥️ **Web UI:** Go to **Config → System → Server** to set the host, port, HTTPS mode, and upload limits.

```yaml
server:
    host: 127.0.0.1         # Bind address (127.0.0.1 = localhost only)
    port: 8088              # HTTP port
    max_body_bytes: 10485760          # Max request body size (10MB)
    ui_language: "en"       # Default Web UI language
    oauth_redirect_base_url: ""       # Public origin for OAuth callbacks; empty derives it from host/port, never from request headers
    debug_pprof: false                # expose /debug/pprof endpoints for profiling
    preview_enabled: false            # separate preview instance with its own DNS/TLS
    preview_domain: ""                # registrable site; wildcard DNS/TLS must reach this server
    https:
        enabled: true                 # fresh installs only; upgrades preserve the existing transport
        cert_mode: selfsigned         # "auto" (Let's Encrypt), "custom" (uploaded cert), "selfsigned" (auto-generated)
        domain: ""
        email: ""
        cert_file: ""                       # custom mode: path to PEM certificate file
        key_file: ""                        # custom mode: path to PEM private key file
        https_port: 443
        http_port: 0                  # disabled; select 80 explicitly for Let's Encrypt HTTP-01
        behind_proxy: false
        trusted_proxy_cidrs: []       # explicit proxy source IPs/CIDRs when behind_proxy is true
```

### Server Options Explained

| Option | Default | Description |
|--------|---------|-------------|
| `host` | `127.0.0.1` | Network interface to bind to. Use `0.0.0.0` for all interfaces (Docker) |
| `port` | `8088` | HTTP port for the Web UI and API |
| `max_body_bytes` | `10485760` (10MB) | Maximum size for uploaded files and request bodies |
| `ui_language` | `en` | Language of the Web UI |
| `oauth_redirect_base_url` | `""` | Public origin for OAuth callbacks; empty derives it from host and port, never from request headers |
| `debug_pprof` | `false` | Expose the `/debug/pprof` profiling endpoints |
| `preview_enabled` | `false` | Activate a separate preview instance |
| `preview_domain` | `""` | Registrable domain of the preview instance; wildcard DNS and TLS must reach this server |
| `https.enabled` | `true` (fresh install) | Enable HTTPS; existing installations keep their current transport |
| `https.cert_mode` | `selfsigned` | Certificate mode: `selfsigned`, `auto` (Let's Encrypt, after domain and email), or `custom` |
| `https.domain` | `""` | Domain for Let's Encrypt |
| `https.email` | `""` | Contact email for Let's Encrypt |
| `https.cert_file` | `""` | Path to PEM certificate (custom mode) |
| `https.key_file` | `""` | Path to PEM private key (custom mode) |
| `https.https_port` | `443` | HTTPS port |
| `https.http_port` | `0` | HTTP port; `0` disables the HTTP redirect, `80` is only for the ACME HTTP-01 challenge |
| `https.behind_proxy` | `false` | AuraGo is behind a reverse proxy |
| `https.trusted_proxy_cidrs` | `[]` | Allowed source IPs and CIDRs of the direct proxy hops when `behind_proxy` is true |

> [!TIP]
> For production deployments, set `host` to `127.0.0.1` and use a reverse proxy (nginx, Caddy, Traefik) with HTTPS.

> [!WARNING]
> Never expose AuraGo directly to the internet without authentication. Enable `auth` or use a VPN.

### Authentication

```yaml
auth:
    enabled: true
    allow_unauthenticated_remote: false   # unsafe: required when auth is off and any remote ingress is configured
    session_timeout_hours: 24
    require_origin_header: false          # stricter CSRF mode: require Origin on authenticated writes
    totp_enabled: false
    max_login_attempts: 5
    lockout_minutes: 15
    webauthn:
        enabled: false
        login_mode: ""                  # choose passkey or second_factor before enabling
        rp_id: ""                       # stable DNS name, without scheme or port
        origins: []                     # exact trusted HTTPS origins; http://localhost is development only
```

| Option | Default | Description |
|--------|---------|-------------|
| `allow_unauthenticated_remote` | `false` | Explicit opt-in for running without a login while reachable remotely |
| `require_origin_header` | `false` | Require the Origin header on authenticated state-changing requests |
| `max_login_attempts` | `5` | Failed attempts before the account is locked |
| `lockout_minutes` | `15` | Lockout duration in minutes |
| `webauthn.enabled` | `false` | Passkey or second-factor login |
| `webauthn.origins` | `[]` | Exact HTTPS origins only; `http://localhost` is for development |

> [!NOTE]
> `totp_enabled: true` alone does not enable two-factor authentication. The login evaluates `TOTPEnabled && TOTPSecret != ""`; the TOTP secret is vault-only (`totp_secret`), is created by the setup flow and is stored in the vault. There is no `totp_secret` key in `config.yaml`.

> [!NOTE]
> The lockout counts separately for `ip:<client-ip>` and `account:admin`; the login is locked as soon as either counter reaches `max_login_attempts`. The lockout state lives in memory only, so a restart clears it. The log only contains `[Auth] Failed login attempt` and `[Auth] Failed TOTP attempt` – there is no separate lock line.

---

## Agent Behavior Settings

The `agent` section controls how AuraGo thinks, remembers, and behaves.

> 🖥️ **Web UI:** Go to **Config → Agent behavior → Agent** to adjust memory limits, tool execution, and danger-zone toggles.

### YAML Reference
```yaml
agent:
    # Core settings
    system_language: English
    context_window: 0           # 0 = auto-detect from provider API at startup
    max_tool_calls: 15
    max_concurrent_loops: 8     # maximum concurrent agent loop executions (restart required)
    max_cron_jobs: 1000         # cap new cron IDs; existing jobs, replacement and removal remain available
    step_delay_seconds: 0
    show_tool_results: false
    tool_output_limit: 50000    # max bytes of a single tool result fed into context (0 = automatic: 50000)
    debug_mode: false

    # Memory settings
    memory_compression_char_limit: 60000
    core_memory_max_entries: 80
    core_memory_cap_mode: hard

    # System prompt
    system_prompt_token_budget: 0    # 0 = automatic
    adaptive_system_prompt_token_budget: true
    workflow_feedback: true
    max_tool_guides: 3          # max tool guide documents injected into prompt

    # Additional approval policy; disabled by default
    action_policy:
        enabled: false           # enable explicitly
        allow: []                # exact tool/operation/target grants for unattended high-risk actions
        deny: []                 # hard denials; approval never overrides these or readonly

    # Adaptive tool filtering (reduces token usage for tool schemas)
    adaptive_tools:
        enabled: true
        max_tools: 10               # adaptive/preferred tool schemas
        max_total_tools: 20         # final native schemas after required tools
        max_schema_tokens: 6500     # rough schema-token cap (0 = unlimited)
        provider_profiles_enabled: true
        session_tool_retention_turns: 8
        decay_half_life_days: 7
        always_include: [filesystem, query_memory, manage_memory, execute_shell]

    # Recovery settings
    recovery:
        max_provider_422_recoveries: 3      # automatic retries after provider-side 422 validation errors
        min_messages_for_empty_retry: 5     # retry empty LLM responses only when enough conversation context exists
        duplicate_consecutive_hits: 2       # circuit breaker after repeated identical tool calls in a row
        duplicate_frequency_hits: 3         # circuit breaker after repeated identical tool calls overall
        identical_tool_error_hits: 3        # stop retrying when the exact same tool error repeats
```

### Memory Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `context_window` | `0` | Maximum tokens in conversation context (0 = auto-detect) |
| `memory_compression_char_limit` | `60000` | Compress memory entries larger than this |
| `core_memory_max_entries` | `80` | Maximum permanent memory entries |
| `core_memory_cap_mode` | `hard` | `hard` = reject overflow, `soft` = warn |

### Tool Execution

| Setting | Default | Description |
|---------|---------|-------------|
| `max_tool_calls` | `15` | Maximum tools per agent response |
| `max_concurrent_loops` | `8` | Concurrent agent loop executions (restart required) |
| `max_cron_jobs` | `1000` | Cap for new cron IDs; existing jobs stay usable |
| `step_delay_seconds` | `0` | Delay between tool calls (for rate limiting) |
| `show_tool_results` | `false` | Include tool results in user-visible output |
| `tool_output_limit` | `50000` | Max bytes of a single tool result fed into context (`0` = automatic: 50000) |

### System Prompt

| Setting | Default | Description |
|---------|---------|-------------|
| `system_prompt_token_budget` | `0` | Maximum tokens for system prompt (`0` = automatic) |
| `adaptive_system_prompt_token_budget` | `true` | Automatically adjust system prompt token budget |
| `max_tool_guides` | `3` | Max tool guide documents injected into prompt |
| `workflow_feedback` | `true` | Provide workflow feedback in responses |
| `action_policy.enabled` | `false` | Enable the additional approval policy |
| `action_policy.deny` | `[]` | Hard denials; approval never overrides them |

### Danger Zone

These permissions unlock potentially critical actions:

```yaml
agent:
    # Danger Zone — disabled by default for fresh installs
    allow_shell: false           # execute_shell tool
    allow_python: false          # execute_python, save_tool, execute_skill
    allow_unsafe_host_execution: false # explicitly permit host Python, Windows shell and unsandboxed Linux shell
    allow_unsandboxed_shell: false # Linux/macOS host shell without sandbox needs an explicit true here
    allow_filesystem_write: false # filesystem write operations
    allow_network_requests: false # api_request tool
    allow_remote_shell: false    # execute_remote_shell tool
    allow_self_update: false     # manage_updates tool
    allow_package_manager: false # structured OS package management (also requires package_manager.enabled)
    allow_mcp: false             # MCP server connections
    # Note: Web scraping is now controlled via `tools.web_scraper.enabled`
    # The legacy key `allow_web_scraper` is auto-migrated at startup and deprecated.
    sudo_enabled: false          # execute_sudo tool (requires vault entry)
    sudo_unrestricted: false     # allow sudo to write outside the install directory
```

- `allow_shell` – allow shell commands
- `allow_python` – execute Python code
- `allow_filesystem_write` – write files
- `allow_network_requests` – HTTP requests
- `allow_remote_shell` – SSH remote shell
- `allow_self_update` – auto-update
- `allow_mcp` – MCP servers
- `tools.web_scraper.enabled` – web scraping (replaces `allow_web_scraper`)
- `sudo_enabled` – sudo commands (password in the vault)
- `allow_unsafe_host_execution` – unsafe escape hatch for host Python, Windows shell and unsandboxed Linux shell
- `allow_unsandboxed_shell` – host shell without sandbox on Linux and macOS
- `allow_package_manager` – package management (also requires `package_manager.enabled`)
- `sudo_unrestricted` – sudo writes outside the install directory

> [!WARNING]
> Disabling `allow_filesystem_write` prevents the agent from modifying files, which limits functionality but increases safety.

> [!WARNING]
> `allow_unsafe_host_execution` and `allow_unsandboxed_shell` lift the sandbox. They stay `false` even when the key is missing; only an explicit `true` enables them.

> 🖥️ **Web UI:** Go to **Config → ⚠️ Danger Zone** to toggle `allow_shell`, `allow_python`, `allow_filesystem_write`, and other capability gates.

### Additional Agent Switches

```yaml
agent:
    # Compacts older native tool rounds in the live request
    history_compaction:
        enabled: true
        keep_recent_tool_rounds_full: 2

    # Recovers structurally incomplete text-only continuations without a tool call
    announcement_detector:
        enabled: true

    # Gates for the automatic creation of cheatsheets and skills
    reuse_first:
        auto_materialize: true
        require_success_signal: true
        min_steps: 3
        max_artifacts_per_session: 1
```

`reuse_first.auto_materialize` is on by default, but it requires a success signal: runs in which a tool error occurred are not taken over as knowledge.

### Output Compression

Reduces token usage by applying `tool_output_limit` truncation to oversized outputs first, then compressing the retained content. Enabled by default.

```yaml
agent:
    output_compression:
        enabled: true
        min_chars: 500
        preserve_errors: true
        shell_compression: true
        python_compression: true
        api_compression: true
        repetitive_substitution:
            enabled: false
        toon_json:
            enabled: false
        smart_crusher:
            enabled: true        # compact large homogeneous object arrays
            max_rows: 50
        reversible:
            enabled: true        # archive original outputs so compact views can be expanded later
            max_age_hours: 24
            primary_output_vault: true
            max_inline_chars: 0  # bytes inlined before the vault view; 0 = automatic: 3% of the model's input context
```

> See `documentation/output_compression.md` for details.

> 🔍 **Deep Dive: Context Window**
> The `context_window` should match your LLM model's actual limit. Common values:
> - GPT-3.5: 16384
> - GPT-4: 8192 or 32768
> - Claude 3: 200000
> - Llama 3.1: 128000
> - Gemini: 1000000+

### Setting It Up in the Web UI
1. Open **Config → Agent behavior → Output Compression**.
2. Enable compression and adjust the thresholds as well as the shell, Python and API filters.
3. Save.

---

<a id="tool-configuration-skill-manager--media-registry"></a>

## Tool Configuration

Built-in tools, skill uploads, and media tracking can all be configured under **Config → Agent tools → Tool Permissions** in the Web UI. Related subsections include **Config → Agent tools → Skill Manager**, **Daemon Skills**, **Information Tools**, **Network Tools**, and **Config → System → Databases**.

Under **Config → Agent tools → Tool Permissions** you can enable, disable or – where offered – set individual tools to read-only. Especially useful for `memory`, `knowledge_graph`, `secrets_vault` or `web_scraper`. Document Creator has no read-only option. Delivered HTML/Markdown is rendered offline by default; the admin opt-in allows public external images, fonts, stylesheets and scripts. Private targets stay blocked. The connection test checks the saved settings including the security proof. Details: [Document Creator](../../document-creator.md).

### YAML Reference
```yaml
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
        auto_extraction: true
        prompt_injection: true
        max_prompt_nodes: 5
        max_prompt_chars: 800
        retrieval_fusion: true
        min_semantic_similarity: 0.60
        exclude_node_types: ["activity_entity", "unknown"]
        protect_optimize_sources: ["planner", "inventory_sync", "manual", "file_sync", "core_memory"]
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
    wol:
        enabled: true
    journal:
        enabled: true
        readonly: false
    daemon_skills:
        enabled: false               # opt-in
        max_concurrent_daemons: 5
        global_rate_limit_secs: 60
        max_wakeups_per_hour: 6
        max_budget_per_hour: 0.50
    web_capture:
        enabled: true
    network_ping:
        enabled: true
    network_scan:
        enabled: true
    form_automation:
        enabled: false
    upnp_scan:
        enabled: true
    contacts:
        enabled: true
    planner:
        enabled: true              # calendar and todo tools (manage_appointments, manage_todos)
    python_secret_injection:
        enabled: false
    media_conversion:
        enabled: false
        readonly: false
        ffmpeg_path: ""
        imagemagick_path: ""
        timeout_seconds: 120
    video_download:
        enabled: true              # search and info; download and transcribe are gated separately
        readonly: false
        allow_download: false
        allow_transcribe: false
        mode: docker               # docker or native (requires yt-dlp on the host)
        max_file_size_mb: 500
    send_youtube_video:
        enabled: true
    browser_automation:
        enabled: false
    virtual_desktop:
        enabled: false             # also requires virtual_desktop.allow_agent_control
    virtual_computers:
        enabled: false             # also requires virtual_computers.enabled
    qr_code:
        enabled: false
        readonly: true             # permits presets/scan, blocks generate/batch_generate
    office_document:
        enabled: false
        readonly: false
    office_workbook:
        enabled: false
        readonly: false
    python_tool_bridge:
        enabled: false               # allow Python skills to call native tools via HTTP bridge
        allowed_tools: []            # explicit whitelist; empty = none
        allowed_sql_connections: []  # SQL names for sql_query bridge; empty = block
    python_timeout_seconds: 30
    skill_timeout_seconds: 120
    background_timeout_seconds: 3600
    web_scraper:
        enabled: false                                     # outbound page scraping into agent context; enable deliberately
        summary_mode: false
        summary_provider: ""                               # deprecated compatibility field; helper-owned summaries now use llm.helper_*
    wikipedia:
        summary_mode: false
        summary_provider: ""                               # deprecated compatibility field; helper-owned summaries now use llm.helper_*
    ddg_search:
        summary_mode: false
        summary_provider: ""                               # deprecated compatibility field; helper-owned summaries now use llm.helper_*
    pdf_extractor:
        enabled: true
        summary_mode: false
        summary_provider: ""                               # deprecated compatibility field; helper-owned summaries now use llm.helper_*
    document_creator:
        enabled: false
        backend: maroto
        output_dir: data/documents
        allow_remote_resources: false  # admin opt-in for public HTML/Markdown resources
        gotenberg:
            url: ""  # native: http://127.0.0.1:3000; Docker: http://gotenberg:3000; private /debug required
            timeout: 120
```

### Key Options

| Setting | Default | Description |
|---------|---------|-------------|
| `python_timeout_seconds` | `30` | Foreground Python/shell execution timeout |
| `skill_timeout_seconds` | `120` | Skill execution timeout |
| `background_timeout_seconds` | `3600` | Background execution timeout before forced termination |
| `skill_manager.allow_uploads` | `true` | Allow users to upload new Python skills |
| `skill_manager.require_scan` | `true` | Require security scan before enabling new skills |
| `skill_manager.max_upload_size_mb` | `1` | Maximum upload file size in MB |
| `media_registry.enabled` | `true` | Track media files in a registry |
| `planner` | `enabled: true` | Calendar and todo tools |
| `daemon_skills` | `enabled: false` | Long-running daemon skills; the hourly cost key is `max_budget_per_hour` |
| `media_conversion` | `enabled: false` | FFmpeg and ImageMagick paths, `timeout_seconds` |
| `video_download` | `enabled: true` | Search and info; `allow_download`, `allow_transcribe`, `readonly`, `mode`, `max_file_size_mb` |
| `send_youtube_video` | `enabled: true` | Show YouTube links as embedded players in Web Chat |
| `browser_automation` | `enabled: false` | Stealth browser sidecar |
| `virtual_desktop` | `enabled: false` | Also requires `virtual_desktop.allow_agent_control` |
| `virtual_computers` | `enabled: false` | Also requires `virtual_computers.enabled` |
| `qr_code` | `enabled: false` | `readonly: true` permits presets and scan, blocks `generate` and `batch_generate` |
| `office_document` / `office_workbook` | `enabled: false` | Also require `virtual_desktop.enabled` and `allow_agent_control` |
| `knowledge_graph` | `enabled: true` | `auto_extraction`, `prompt_injection`, `max_prompt_nodes`, `max_prompt_chars`, `retrieval_fusion`, `min_semantic_similarity`, `exclude_node_types`, `protect_optimize_sources` |

---

## Skill Manager

The Skill Manager is reachable in the **Web UI** under **Config → Agent tools → Skill Manager**. There you can upload Python skills, enable and disable them, and have them checked by the integrated security scan.

```yaml
tools:
    skill_manager:
        enabled: true
        allow_uploads: true
        readonly: false
        require_scan: true
        max_upload_size_mb: 1
        auto_enable_clean: false
        scan_with_guardian: false
        skillspector:
            enabled: false          # optional external NVIDIA SkillSpector CLI scanner
            command_path: skillspector
            timeout_seconds: 60
            max_output_kb: 512
```

- All uploaded skills are scanned for suspicious patterns
- **Python Secret Injection** under **Config → Agent tools → Tool Permissions** must be active for skills to use vault secrets (YAML: `tools.python_secret_injection.enabled`)
- The Guardian can optionally run code reviews

---

## Media Registry

The Media Registry is enabled primarily via **`media_registry.enabled`** in `config.yaml` (no dedicated config menu item). Generated media is managed on the **Gallery** page (`/gallery`). It catalogues images, video and audio files including EXIF metadata and duplicate detection.

```yaml
media_registry:
    enabled: true
```

---

## Background Tasks

Background processing for follow-ups, cron jobs, and wait events. In the **Web UI** under *Config → Agent behavior → Optimizations* (group **Background Processing**), you can adjust timeout and retry values.

```yaml
agent:
  background_tasks:
    enabled: true
    max_active_tasks: 256
    max_due_starts_per_tick: 64
    retain_completed_days: 30
    retain_failed_days: 90
    max_terminal_tasks: 2000
    follow_up_delay_seconds: 2
    http_timeout_seconds: 120
    max_retries: 2
    retry_delay_seconds: 60
    wait_poll_interval_seconds: 5
    wait_default_timeout_secs: 600
```

**Use cases:**
- **Follow-ups**: "Remind me tomorrow to..."
- **Cron jobs**: Schedule recurring tasks
- **Wait events**: Wait for external events

---

## Embeddings Configuration

Embeddings power AuraGo's long-term memory and semantic search.

> 🖥️ **Web UI:** Go to **Config → AI models → Embeddings** to choose the provider, model, and multimodal options.

### YAML Reference
```yaml
embeddings:
    provider: local-granite      # New-install default, provider ID, "internal", or "disabled"
    local:
      backend: auto
      context_size: 2048
      batch_size: 2048
    internal_model: ""           # legacy: model when using main LLM provider; empty = provider default
    external_url: ""             # legacy: dedicated endpoint URL
    external_model: ""           # legacy: dedicated endpoint model
    multimodal: false
    multimodal_format: auto
    local_ollama:
        enabled: false
        model: nomic-embed-text
        container_port: 11435
        use_host_gpu: false       # pass GPU devices into the container (Linux only)
        gpu_backend: auto        # auto, nvidia, amd, intel, vulkan
```

### Embedding Providers

| Provider | Description | Best For |
|----------|-------------|----------|
| `internal` | Uses main LLM provider | Simplicity, API key reuse |
| `ollama` | Local embedding models | Privacy, no API costs |
| Dedicated endpoint | Custom embedding service | Performance optimization |

### Recommended Local Embedding Models

| Model | Dimensions | Size | Quality |
|-------|-----------|------|---------|
| `nomic-embed-text` | 768 | Small | Good |
| `mxbai-embed-large` | 1024 | Medium | Excellent |
| `snowflake-arctic-embed` | 768 | Small | Good |

> [!TIP]
> For local deployments, use Ollama with `nomic-embed-text` for fast, free embeddings without API costs.

---

## Personality Settings

The `personality` section controls AuraGo's personality engine, mood analysis, and user profiling.

> 🖥️ **Web UI:** Go to **Config → Agent behavior → Personality** to select the core profile, enable V2, and configure emotion synthesizer, inner voice and the persona booster.

### YAML Reference
```yaml
personality:
    core_personality: neutral        # active personality profile: neutral, friend, professional, punk, terminator
    engine: false                    # enable personality engine
    engine_v2: false                 # enable advanced V2 engine with async LLM mood analysis
    user_profiling: false             # auto-detect user preferences from conversation
    user_profiling_threshold: 3      # confirmations needed before injecting a trait into prompt
    emotion_synthesizer:
        enabled: false                 # enable emotion synthesis
        min_interval_seconds: 60
        max_history_entries: 100       # max emotion history entries to keep
        trigger_on_mood_change: true
        trigger_always: false
    inner_voice:
        enabled: false                 # short private agent thought, tone only
        min_interval_secs: 60
        max_per_session: 20
        decay_turns: 3
        decay_max_age_secs: 300
    persona_booster:
        enabled: true                  # stronger persona voice + temporary phases (not for neutral)
        intensity: strong              # mild | strong | wild
        spontaneous: true              # allow random phases
        cooldown_minutes: 20           # only strong triggers start a new phase for N minutes (0-1440)
```

### Personality Options Explained

| Setting | Default | Description |
|---------|---------|-------------|
| `core_personality` | `neutral` | Base personality profile: `neutral`, `friend`, `professional`, `punk`, `terminator` |
| `engine` | `false` | Enable the personality engine |
| `engine_v2` | `false` | Enable V2 LLM-based personality analysis; `engine_v2: true` implicitly enables the engine |
| `user_profiling` | `false` | Auto-detect user preferences from conversation history |
| `user_profiling_threshold` | `3` | Confirmations needed before injecting a detected trait into the prompt |
| `emotion_synthesizer.enabled` | `false` | Enable emotion synthesis for responses |
| `emotion_synthesizer.max_history_entries` | `100` | Maximum emotion history entries to keep |
| `inner_voice.enabled` | `false` | Optional short first-person agent thought after each chat turn, injected into the next system prompt as untrusted, tone-only data; its category may add one fixed working-style hint |
| `inner_voice.decay_turns` | `3` | The thought expires after this many turns |
| `inner_voice.decay_max_age_secs` | `300` | Absolute age limit, even if no new turn arrives |
| `persona_booster.enabled` | `true` | Stronger base voice plus temporary persona phases (not for `neutral`, missions or co-agents) |
| `persona_booster.intensity` | `strong` | `mild`, `strong` or `wild` |
| `persona_booster.spontaneous` | `true` | Allow random phases |
| `persona_booster.cooldown_minutes` | `20` | Minutes after a phase in which only strong triggers start a new one (0–1440) |

> [!NOTE]
> `inner_voice` requires `emotion_synthesizer` and `engine_v2`, and `emotion_synthesizer` requires `engine_v2`. AuraGo enables the missing steps itself when you only switch the inner voice on.

### Adaptive Dynamics

The personality engine keeps transactional dynamics values that show how the character develops with you: **load** (rises through criticism and conflict), **familiarity** (grows through repeated positive interaction), and **friction**. Load and friction decay over time; voice and response style are influenced live. The Dashboard shows the current dynamics on the personality card with a trend (steady, recovering, strained) and offers a reset: `POST /api/personality/dynamics/reset` zeroes the dynamics and returns affect to rest values without changing traits, lived notes, or the active persona.

---

## Co-Agents Configuration

The `co_agents` section configures parallel sub-agents (specialists) that AuraGo can spawn for complex tasks.

> 🖥️ **Web UI:** Go to **Config → Agent behavior → Co-Agents** to enable the system, set concurrency limits, and configure specialists.

### YAML Reference
```yaml
co_agents:
    enabled: false
    max_concurrent: 3
    budget_quota_percent: 25           # daily budget share (0 = no reserved quota)
    max_context_hints: 6
    max_context_hint_chars: 180
    max_result_bytes: 100000
    queue_when_busy: true
    cleanup_interval_minutes: 10
    cleanup_max_age_minutes: 30
    llm:
        provider: ""                   # provider ID; empty = inherit main LLM
    circuit_breaker:
        max_tool_calls: 12             # 0/unset falls back to 10 at runtime
        timeout_seconds: 300
        max_tokens: 0                  # 0 = unlimited
    retry_policy:
        max_retries: 1
        retry_delay_seconds: 5
        retryable_error_patterns:
            - "rate limit"
            - "timeout"
            - "temporary"
    specialists:
        researcher:
            enabled: false
            additional_prompt: ""
            cheatsheet_id: ""
        coder:
            enabled: false
            additional_prompt: ""
            cheatsheet_id: ""
        designer:
            enabled: false
            additional_prompt: ""
            cheatsheet_id: ""
        security:
            enabled: false
            additional_prompt: ""
            cheatsheet_id: ""
        writer:
            enabled: false
            additional_prompt: ""      # empty = built-in multilingual writing defaults
            cheatsheet_id: ""
```

### Co-Agents Options Explained

| Setting | Default | Description |
|---------|---------|-------------|
| `enabled` | `false` | Enable parallel co-agent execution |
| `max_concurrent` | `3` | Maximum simultaneous co-agents |
| `budget_quota_percent` | `25` | Daily budget percentage reserved for co-agents (`0` = disabled) |
| `max_result_bytes` | `100000` | Truncate co-agent results after this many bytes |
| `queue_when_busy` | `true` | Queue requests when all slots are busy |
| `circuit_breaker.max_tool_calls` | `12` | Maximum tool calls before aborting a co-agent |
| `circuit_breaker.timeout_seconds` | `300` | Maximum runtime per co-agent (seconds) |
| `retry_policy.max_retries` | `1` | Retries for transient LLM failures |
| `specialists.*.enabled` | `false` | Enable individual specialist types |
| `specialists.*.additional_prompt` | `""` | Extra instructions for the specialist |

---

## Logging Configuration

> 🖥️ **Web UI:** Go to **Config → System → Logging** to enable file logging and prompt logging.

### YAML Reference
```yaml
logging:
    enable_file_log: true
    enable_prompt_log: false    # write full LLM requests to log/prompts.log (may contain sensitive data)
    log_dir: ./log
```

| Setting | Default | Description |
|---------|---------|-------------|
| `enable_file_log` | `true` | Write logs to files |
| `enable_prompt_log` | `false` | Write full LLM requests to `log/prompts.log` (may contain sensitive data) |
| `log_dir` | `./log` | Directory for log files |

Log files are rotated automatically and named by date:
- `log/aurago_2026-03-08.log`
- `log/aurago_2026-03-07.log`

---

## Other Configuration Blocks (Overview)

The following blocks can also be configured through the Web UI or additionally in `config.yaml`. Their most important parameters are summarized here in compact form:

| Block | Purpose | YAML quick example |
|-------|---------|--------------------|
| `telegram` | Telegram bot | `telegram:`<br>`  telegram_user_id: 12345678`<br>`  readonly: false`<br>Bot token only in the vault (`telegram_bot_token`) |
| `whatsapp` | WhatsApp channel | `whatsapp:`<br>`  enabled: false`<br>`  mode: dedicated`<br>`  owner_numbers: []`<br>`  readonly: false` |
| `discord` | Discord bot | `discord:`<br>`  enabled: false`<br>`  guild_id: "..."`<br>`  allowed_channel_ids: []`<br>Bot token only in the vault (`discord_bot_token`) |
| `email_accounts` | Email IMAP/SMTP (array) | `email_accounts:`<br>`  - id: personal`<br>`    name: Personal`<br>`    imap_host: imap.gmail.com`<br>`    smtp_host: smtp.gmail.com` |
| `email` | *(legacy)* Email IMAP/SMTP | `email:`<br>`  enabled: false`<br>`  imap_host: imap.gmail.com`<br>`  smtp_host: smtp.gmail.com` |
| `home_assistant` | Home Assistant | `home_assistant:`<br>`  enabled: false`<br>`  url: "http://homeassistant.local:8123"`<br>`  allowed_services: []`<br>`  blocked_services: []` |
| `docker` | Docker API | `docker:`<br>`  enabled: false`<br>`  host: "unix:///var/run/docker.sock"`<br>`  allow_host_access: false` |
| `package_manager` | Host package management | `package_manager:`<br>`  enabled: false`<br>`  readonly: false`<br>`  auto_detect: true`<br>`  allow_install: true`<br>`  allow_remove: true`<br>`  allow_upgrade: true` |
| `mqtt` | MQTT broker and relay | `mqtt:`<br>`  enabled: false`<br>`  broker: ""`<br>`  relay_to_agent: false`<br>`  allow_unauthenticated_relay: false`<br>`  allow_untrusted_transport: false` |
| `homepage` | Managed website projects | `homepage:`<br>`  enabled: false`<br>`  allow_deploy: false`<br>`  allow_container_management: true`<br>`  allow_local_server: false` |
| `budget` | Cost control | `budget:`<br>`  enabled: true`<br>`  daily_limit_usd: 5`<br>`  enforcement: warn`<br>`  reset_hour: 0`<br>`  models: []`<br>`  default_cost:`<br>`    input_per_million: 0.4`<br>`    output_per_million: 0.7` |
| `fallback_llm` | Backup LLM | `fallback_llm:`<br>`  enabled: false`<br>`  provider: ""` |
| `co_agents` | Parallel sub-agents | `co_agents:`<br>`  enabled: false`<br>`  max_concurrent: 3` |
| `decisions` / `decision_consumers` | Optional decision model; every consumer can be switched off separately | `decisions:`<br>`  enabled: false`<br>`  backend: local`<br>`  provider: ""`<br>`  model: ""`<br>`  deployment: auto`<br>`  cpu_fallback_allowed: false`<br>`decision_consumers:`<br>`  memory_rerank:`<br>`    enabled: false` |
| `agentmail` | Email relay into the agent | `agentmail:`<br>`  enabled: false`<br>`  relay_to_agent: false`<br>`  allowed_senders: []`<br>`  max_attachment_mb: 10` |
| `ldap` | Directory service for sign-in | `ldap:`<br>`  enabled: false`<br>`  readonly: true`<br>`  tls_mode: ""`<br>`  base_dn: ""`<br>`  bind_dn: ""` |
| `composio` | Composio toolkits | `composio:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_destructive: false`<br>`  allow_natural_language_input: false` |
| `circuit_breaker` | Resilience | `circuit_breaker:`<br>`  max_tool_calls: 20`<br>`  llm_timeout_seconds: 600` |
| `auth` | Login protection | `auth:`<br>`  enabled: true`<br>`  session_timeout_hours: 24` |
| `llm_guardian` | Security screening | `llm_guardian:`<br>`  enabled: false`<br>`  default_level: medium`<br>`  fail_safe: block`<br>`  cache_ttl: 300`<br>`  max_checks_per_minute: 60`<br>`  scan_documents: false`<br>`  scan_emails: false` |
| `guardian` | Regex and PromptSanitizer screening | `guardian:`<br>`  max_scan_bytes: 16384`<br>`  scan_edge_bytes: 6144`<br>`  injection_guard:`<br>`    enabled: false`<br>`  promptsec:`<br>`    preset: strict` |
| `mcp_server` | MCP interoperability | `mcp_server:`<br>`  enabled: false`<br>`  require_auth: true` |
| `sandbox` | Isolated execution | `sandbox:`<br>`  enabled: true`<br>`  backend: docker`<br>`  network_enabled: false`<br>`  allow_local_python_fallback: false` |
| `notifications` | Push notifications | `notifications:`<br>`  ntfy:`<br>`    enabled: false`<br>`  pushover:`<br>`    enabled: false` |
| `tailscale` | Tailscale VPN | `tailscale:`<br>`  enabled: false`<br>`  tsnet:`<br>`    enabled: false` |
| `ollama` | Local LLM management | `ollama:`<br>`  enabled: false`<br>`  url: ""`<br>`  managed_instance:`<br>`    enabled: false`<br>`    container_port: 11434`<br>`    use_host_gpu: false`<br>`    gpu_backend: auto` |
| `proxmox` / `ansible` | Infrastructure | Each `enabled: false`, `url: ""`, `readonly: false` |
| `meshcentral` | Control WebSocket for devices, wake, power, and MeshAgent commands | `enabled: false`, `readonly: true`, `allow_power_actions: false` |
| `github` | GitHub API | `github:`<br>`  enabled: false`<br>`  owner: ""` |
| `s3` / `onedrive` / `webdav` / `koofr` | Cloud storage | Each `enabled: false`, endpoint/credentials in UI/Vault |
| `paperless_ngx` | Document workflow | `paperless_ngx:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""` |
| `telnyx` / `rocketchat` | Telephony/chat | `enabled: false`, details via Web UI |
| `google_workspace` | Google APIs | `google_workspace:`<br>`  enabled: false`<br>`  gmail: false`<br>`  drive: false` |
| `egg_mode` | Worker mode | `egg_mode:`<br>`  enabled: false`<br>`  master_url: ""`<br>`  egg_id: ""`<br>`  nest_id: ""`<br>`  tls_pin_sha256: ""`<br>`  tls_skip_verify: false` |
| `invasion_control` | Remote deployment | `invasion_control:`<br>`  enabled: false`<br>`  readonly: false` |
| `security_proxy` | Reverse proxy | `security_proxy:`<br>`  enabled: false`<br>`  domain: ""`<br>`  rate_limiting:`<br>`    enabled: false` |
| `indexing` | File indexing; media per folder via `allow_media_analysis` | `indexing:`<br>`  enabled: true`<br>`  poll_interval_seconds: 60`<br>`  index_images: false` |
| `a2a` | Agent-to-agent | `a2a:`<br>`  server:`<br>`    enabled: false`<br>`    port: 0`<br>`    streaming: false`<br>`  client:`<br>`    enabled: false` |
| `realtime_speech` | Live speech sessions | `realtime_speech:`<br>`  enabled: false`<br>`  default_profile: ""` |
| `virtual_computers` | Managed virtual computers | `virtual_computers:`<br>`  enabled: false`<br>`  auto_setup: false`<br>`  readonly: false`<br>`  allow_internet: false`<br>`  allow_persistent: false`<br>`  allow_publish: false`<br>`  allow_volumes: false`<br>`  allow_agent_tasks: false` |
| `virtual_desktop` | Virtual Desktop and browser computers | `virtual_desktop:`<br>`  enabled: true`<br>`  readonly: false`<br>`  allow_agent_control: false`<br>`  allow_generated_apps: true`<br>`  allow_python_jobs: false`<br>`  retronet_enabled: true` |
| `retro_games` | Index of browser-playable arcade games | `retro_games:`<br>`  enabled: true`<br>`  agent_access: true` |
| `unkernel` | Browser Linux (Wisp) | `unkernel:`<br>`  enabled: true`<br>`  agent_access: true`<br>`  network:`<br>`    enabled: true`<br>`    allow_lan: false` |
| `manus` | Asynchronous Manus tasks | `manus:`<br>`  enabled: false`<br>`  read_only: true` |
| `omniroute` | OpenAI-compatible gateway | `omniroute:`<br>`  enabled: false`<br>`  mode: managed` |
| `evomap` | EvoMap GEP/A2A | `evomap:`<br>`  enabled: false`<br>`  readonly: true` |
| `music_generation` | AI music | `music_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  max_daily: 0` |
| `firewall` | Firewall integration | `firewall:`<br>`  enabled: false`<br>`  mode: readonly` |
| `consolidation` | Nightly memory optimization | `consolidation:`<br>`  enabled: true`<br>`  auto_optimize: false`<br>`  archive_retain_days: 30`<br>`  catchup_minutes: 0` |
| `remote_control` | Distributed remote execution | `remote_control:`<br>`  enabled: false`<br>`  readonly: true`<br>`  discovery_port: 8092`<br>`  max_file_size_mb: 50` |
| `sql_connections` | External DB connections | `sql_connections:`<br>`  enabled: false`<br>`  max_pool_size: 5`<br>`  connection_timeout_sec: 30`<br>`  query_timeout_sec: 120` |
| `web_config` | Web-based config editor | `web_config:`<br>`  enabled: true` |
| `netlify` | Netlify sites | `netlify:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_deploy: false`<br>`  allow_site_management: false` |
| `fritzbox` | AVM Fritz!Box TR-064 | `fritzbox:`<br>`  enabled: false`<br>`  host: fritz.box`<br>`  port: 49000`<br>`  https: false` |
| `adguard` | AdGuard Home | `adguard:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""`<br>`  username: ""` |
| `ai_gateway` | Native Cloudflare gateway routing and shared privacy controls. Explicit `cloudflare-rest` providers are independent. | `ai_gateway:`<br>`  enabled: false`<br>`  account_id: ""`<br>`  gateway_id: ""`<br>`  huggingface_provider_slug: ""`<br>`  log_mode: metadata_only`<br>`  request_timeout_ms: 0`<br>`  metadata: {}` |
| `journal` | Journal entries | `journal:`<br>`  auto_entries: true`<br>`  daily_summary: true` |
| `llm_router` | Optional task-based model router | `llm_router:`<br>`  enabled: false`<br>`  helper_fallback: true`<br>`  areas:`<br>`    coding: {provider: "", model: ""}` |
| `newspaper` | Personal daily newspaper (desktop app) | `newspaper:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_email: false`<br>`  allow_telegram: false`<br>`  allow_whatsapp: false` |
| `treg` | treg catalog gateway (three agent tools) | `treg:`<br>`  enabled: false`<br>`  readonly: true`<br>`  max_call_cost_micro: 1000000`<br>`  allowed_endpoints: []` |
| `model_catalog` | Bundled provider/model catalog for UI and capability detection | `model_catalog:`<br>`  enabled: true`<br>`  disabled_providers: []`<br>`  catalog_only_visible: true` |
| `detective` | Bound desktop research (intensity profiles) | `detective:`<br>`  enabled: true`<br>`  readonly: false`<br>`  profiles:`<br>`    quick: {seconds: 300, tools: 40, iterations: 60, tokens: 0}` |
| `flows` | Visual EasyDrag flows: missions with their own engine ([Chapter 11](11-missions.md#flow-missions-easydrag)). Limits: 1–32 runs, 1–16 branches per run, 1–365 days retention, 10–5000 runs per flow; empty `ai_provider` = main model. Changing a limit requires a restart. Turning `enabled` off locks EasyDrag and the API immediately; published flows keep running until the restart, and a run already in flight can still be stopped. `ai_provider` applies immediately. | `flows:`<br>`  enabled: true`<br>`  max_parallel_runs: 8`<br>`  max_parallel_nodes_per_run: 4`<br>`  run_retention_days: 30`<br>`  max_runs_per_flow: 200`<br>`  ai_provider: ""` |
| `local_wikipedia` | Offline Wikipedia (Kiwix ZIM), agent tool and desktop app | `local_wikipedia:`<br>`  enabled: false`<br>`  agent_access: true`<br>`  language: ""`<br>`  variant: nopic`<br>`  data_dir: ""`<br>`  update_check: true` |
| `storymaker` | Storymaker video studio and its AI author | `storymaker:`<br>`  enabled: true`<br>`  agent:`<br>`    enabled: true`<br>`    max_daily_jobs: 10`<br>`  render:`<br>`    timeout_seconds: 3600`<br>`    max_duration_seconds: 900` |
| `chibi_sensei` | Chibi Sensei small-model training studio | `chibi_sensei:`<br>`  enabled: true`<br>`  dataset:`<br>`    max_rows: 50000`<br>`  generator:`<br>`    max_daily_rows: 5000` |
| `findit` | Inventory, storage locations and stock projects | `findit:`<br>`  enabled: false`<br>`  agent_access: false`<br>`  readonly: false` |
| `kaggle` | Kaggle workspace and notebook IDE | `kaggle:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_download: false`<br>`  allow_remote_execute: false` |
| `brave_search` | Brave web search for the agent | `brave_search:`<br>`  enabled: false`<br>`  country: ""`<br>`  lang: ""`<br>Token only in the vault (`brave_search_api_key`) |
| `virustotal` | VirusTotal file reputation checks | `virustotal:`<br>`  enabled: false`<br>API key only in the vault (`virustotal_api_key`) |
| `grafana` | Read Grafana metrics | `grafana:`<br>`  enabled: false`<br>`  base_url: ""`<br>`  readonly: true`<br>`  request_timeout: 15`<br>API key only in the vault (`grafana_api_key`) |
| `uptime_kuma` | Poll Uptime Kuma and report outages to the agent | `uptime_kuma:`<br>`  enabled: false`<br>`  base_url: ""`<br>`  poll_interval_seconds: 30`<br>`  relay_to_agent: false`<br>API key only in the vault (`uptime_kuma_api_key`) |
| `obsidian` | Obsidian through its Local REST API plugin | `obsidian:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  host: "127.0.0.1"`<br>`  port: 27124`<br>API key only in the vault (`obsidian_api_key`) |
| `truenas` | TrueNAS: pools, datasets, snapshots, shares | `truenas:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  host: ""`<br>`  port: 443`<br>API key only in the vault (`truenas_api_key`) |
| `jellyfin` | Jellyfin media server | `jellyfin:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  host: ""`<br>`  port: 8096`<br>API key only in the vault (`jellyfin_api_key`) |
| `vercel` | Vercel sites, deployments and environment variables | `vercel:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_deploy: false`<br>`  allow_project_management: false` |
| `gog` | Google Workspace through gog | `gog:`<br>`  enabled: false`<br>`  readonly: true`<br>`  accounts: []`<br>Accounts and grants are added in the configuration UI |
| `dograh` | Dograh voice stack, managed or external | `dograh:`<br>`  enabled: false`<br>`  mode: managed`<br>`  readonly: true`<br>`  api_url: "http://dograh-api:8000"` |
| `space_agent` | Space Agent sidecar in Docker | `space_agent:`<br>`  enabled: false`<br>`  auto_start: true`<br>`  port: 3100`<br>`  https_enabled: true` |
| `cyd` | Cheap Yellow Display (wall display with overlay) | `cyd:`<br>`  enabled: false`<br>`  poll_seconds: 5`<br>`  overlay_ttl_seconds: 30`<br>`  allow_agent_control: true` |
| `cyd_creator` | CYD Creator: build and ship firmware ([chapter 25](25-cyd-creator.md)) | `cyd_creator:`<br>`  enabled: false`<br>`  build_timeout_seconds: 300`<br>`  memory_mb: 2048`<br>`  cpu_cores: 2`<br>`  ota:`<br>`    enabled: true` |
| `ruview` | RuView Wi-Fi sensing, experimental ([chapter 30](30-ruview.md)) | `ruview:`<br>`  enabled: false`<br>`  readonly: true`<br>`  agent_access: false`<br>`  mode: docker`<br>`  source: esp32` |
| `rtl_sdr` | RTL-SDR dongle and recordings. Leave the USB port ID empty to select the only connected receiver. | `rtl_sdr:`<br>`  enabled: false`<br>`  read_only: false`<br>`  allow_agent: false`<br>`  device: ""`<br>`  quota_gb: 10` |
| `video_studio` | Video Studio ([chapter 26](26-video-studio.md)) | `video_studio:`<br>`  enabled: false`<br>`  readonly: false`<br>`  max_asset_size_mb: 4096`<br>`  render_timeout_seconds: 7200`<br>`  plan:`<br>`    enabled: true` |
| `svg_generator` | SVG generator with a local model | `svg_generator:`<br>`  enabled: false` |
| `aura_saga` | AuraSaga: AI storyteller and narrator | `aura_saga:`<br>`  ai:`<br>`    enabled: true`<br>`    max_calls_per_day: 400`<br>`  narrator:`<br>`    enabled: true`<br>`    cache_mb: 200` |
| `beyond` | Beyond: Stuhkreis and Robinson ([chapter 41](41-beyond.md)) | `beyond:`<br>`  enabled: true`<br>`  max_calls_per_day: 3000`<br>`  max_parallel_runs: 2`<br>`  stuhkreis:`<br>`    max_turns: 24`<br>`  robinson:`<br>`    max_steps: 2000` |
| `homedash` | HomeDash dashboards ([chapter 49](49-homedash.md)); has no page in the web configuration | `homedash:`<br>`  enabled: true`<br>`  readonly: false`<br>`  agent:`<br>`    access: write`<br>`  limits:`<br>`    max_dashboards: 50`<br>Only the sources `system` and `home_assistant` have an adapter |
| `heartbeat` | Heartbeat monitoring: tasks, appointments, emails | `heartbeat:`<br>`  enabled: false`<br>`  check_tasks: false`<br>`  check_appointments: false`<br>`  check_emails: false` |
| `memory_analysis` | Memory analysis: threshold and reflection day | `memory_analysis:`<br>`  auto_confirm_threshold: 0.92`<br>`  reflection_day: sunday`<br>`provider` and `model` are deprecated compatibility fields |
| `sqlite` | Paths of the SQLite files | `sqlite:`<br>`  short_term_path: ./data/short_term.db`<br>`  inventory_path: ./data/inventory.db`<br>`  media_registry_path: ./data/media_registry.db` |
| `learnings` | Evidence-based insights from memory | `learnings:`<br>`  enabled: false` |
| `code_graph` | Code graph for Go, JS, JSX, TS, TSX and Python | `code_graph:`<br>`  enabled: false` |
| `shell_sandbox` | Shell sandbox for commands | `shell_sandbox:`<br>`  enabled: false`<br>`  allow_unsafe_fallback: false`<br>`  max_memory_mb: 1024`<br>`  max_cpu_seconds: 30` |
| `golangci_lint` | golangci-lint as a tool (needs the executable) | `golangci_lint:`<br>`  enabled: false` |
| `rustfs` | RustFS object storage as a sidecar | `rustfs:`<br>`  enabled: false`<br>`  bucket: aurago`<br>`  agent_access: false`<br>`  permissions:`<br>`    allow_read: false`<br>`    allow_write: false`<br>`    allow_delete: false`<br>Credentials only in the vault |
| `store_llm_relay` | Model relay of the store | `store_llm_relay:`<br>`  port: 8099`<br>`  docker_network: ""` |

> [!NOTE]
> For details on all available parameters see `config_template.yaml` in the project root.

### Write Switches per Integration

Every integration has its own grants for writing or deleting actions. All of them are off by default:

| Integration | Switch | Default | Effect |
|-------------|--------|---------|--------|
| `github` | `allow_delete` | `false` | Delete repositories; independent of the repository allowlist |
| `google_workspace` | `gmail_send`, `gmail_modify_labels`, `calendar_write`, `docs_write`, `sheets_write` | `false` | Send mail, change labels, write calendar, Docs and Sheets entries |
| `onedrive` | `allow_public_share` | `false` | Anonymous links; existing OAuth grants are never expanded |
| `paperless_ngx` | `allow_delete` | `false` | Delete documents; `readonly` wins |
| `proxmox` | `allow_destructive` | `false` | Destroy VMs and containers |
| `homepage` | `allow_local_server` | `false` | **DANGER ZONE:** runs Python directly on the host when Docker is unavailable |
| `docker` | `allow_host_access` | `false` (fresh install) | Host paths, `docker.sock`, devices, privileged mode and host namespaces; older configs without the key keep the legacy `true` |

---

## New Runtimes and Local Integrations

The following blocks are available in the current Web UI or `config_template.yaml`. All features remain disabled or read-only by default.

### AuraGo-Qwen — Local Test and Fallback Model

AuraGo-Qwen is a small local model tuned for AuraGo tool-call shapes. It is intended for tests and controlled fallback use, not as a replacement for a capable cloud or large local model. Open **Config → AI models → Local models**, check compatibility first, and perform installation or a smoke test only after an explicit administrator action.

```yaml
local_llm:
    enabled: false
    backend: auto             # auto, cuda, sycl, vulkan, cpu
    model_family: qwen        # qwen, ling, or experimental spark
    model_variant: q4_k_m     # qwen: q4_k_m/q8_0; ling: q4_k_l; spark: q4_k_m
    mtp: off                  # qwen: off/auto/mtp2; ling/spark: off
    context_size: 16384       # qwen: 16384/32768; ling: 16384; spark: 65536
    idle_timeout_minutes: 15
    listen_port: 18081        # native mode only, loopback-bound
```

Exactly one model family is managed at a time:

- **AuraGo-Qwen** (default): variants `q4_k_m` and `q8_0`, 16K or 32K context, optional MTP.
- **AuraGo-Ling**: fixed `q4_k_l` with MTP off and 16K context (32K requires separate qualification), with its own pinned hybrid runtime.
- **AuraGo-Spark** (experimental): fixed `q4_k_m`, MTP off, fixed 64K context, Thinking on, a single slot without speculative decoding; at least 6 GB VRAM.

The `test_only`, `fallback`, and `primary` roles become active only after health, native tool-call, memory, and GPU/KV-offload checks pass. A regular provider fallback is mandatory for `primary`. Do not add the reserved provider ID `aurago-qwen-local` to `providers`; display name and API model alias derive from the selected family. Downloads are size- and SHA-256-verified; experimental CPU, iGPU, SYCL, and Vulkan paths require a hardware acknowledgement. See [AuraGo-Qwen](../../local_llm_aurago_qwen.md). The runtime image pull is not cut off after a fixed time while Docker still reports progress; it fails only after 15 minutes without progress (after the first two hours) or when the six-hour install limit ends.

### Speech Lab

Speech Lab connects the local s2s ASR/TTS pipeline to AuraGo. The active ASR, TTS, and voice combination is read from one `/ready` snapshot; AuraGo still owns the conversation, LLM, tools, Guardian, and memory. Channels are enabled independently:

```yaml
speech_lab:
    enabled: false
    base_url: http://s2s-vulkan:8765
    deployment:
        mode: managed            # managed: AuraGo provisions the verified GHCR bundle; external: existing s2s stack
        bundle: stable
        gpu_backend: auto        # auto, vulkan, or cpu test fallback
        auto_start: true
        auto_update: false
    language: en
    chat_llm_provider_id: ""     # optional AuraGo provider for Speech-Lab-transcribed webchat turns
    timeout_seconds: 60
    sip_enabled: false
    chat_input_enabled: false
    chat_output_enabled: false
```

In managed mode AuraGo provisions the cryptographically signed bundle stack (pinned signing key) only after administrator confirmation; `auto_update: false` keeps the verified bundle until an admin refreshes it. `AURAGO_SPEECH_LAB_BASE_URL` can override the URL at runtime; the Browser Lab is normally derived from the current AuraGo host on port `8766`. There is no silent cloud fallback. See [Speech Lab](../../s2s_speech_lab.md).

### Native SIP Telephony

SIP settings live under `sip` and are edited under **Config → Speech & telephony → SIP Phone**. The feature remains disabled and read-only until the account, network, and permissions are explicitly configured. The digest password belongs only in the Vault key `sip_endpoint_password`.

```yaml
sip:
    preset_id: ""               # managed by the guided provider setup; empty means expert configuration
    enabled: false
    readonly: true
    bind_host: 127.0.0.1
    bind_port: 5060
    transport: udp
    prefer_srv: false           # prefer DNS SRV targets required by some providers
    registrar: ""
    advertised_signaling_host: ""
    tls:
        cert_file: ""
        key_file: ""
        server_name: ""
    browser_media:
        enabled: false          # authenticated WebRTC audio in the Virtual Desktop
        bind_host: ""           # empty inherits sip.bind_host
        udp_port: 30100
    media:
        rtp_port_start: 30000
        rtp_port_end: 30099
        advertised_host: ""
    inbound:
        route: agent            # agent, manual, reject
        allowed_callers: []     # positive list with wildcards
        denied_callers: []      # negative list; overrides allowed_callers
    outbound:
        allowed_domains: []    # empty uses sip.domain
        denied_domains: []     # negative list; takes precedence
        allowed_users: []      # empty denies every destination
        denied_users: []       # negative list; takes precedence
    permissions:
        answer_inbound: false
        originate_outbound: false
        send_dtmf: false
        agent_hangup: true
    voice:
        backend: classic       # classic or gemini_live
        language: auto
        allowed_tools: []       # empty means no native agent tools
        max_outbound_calls_per_day: 10
        max_response_chars: 1200
    history_retention_days: 90
```

Docker requires explicit PBX-reachable values for `advertised_signaling_host` and `media.advertised_host` before active calls can answer or dial. V1 supports G.711 and UDP/TCP/TLS, but not STUN, ICE, WS/WSS, or SRTP. See [Native SIP telephony](../../sip_telephony.md) for policies, the browser phone, and the telephone agent.

### Game Maker Studio

Game Maker Studio is an isolated Virtual Desktop workspace for offline single-player games. New projects and changes remain locked down by default and become a published revision only after Pure-Go esbuild validation succeeds.

```yaml
game_maker:
    enabled: false
    readonly: true
    allow_create: false
    allow_edit: false
    allow_delete: false
    allow_media_generation: false
    workspace_path: agent_workspace/virtual_desktop
    max_projects: 25
    max_files_per_project: 250
    max_file_size_kb: 2048
    max_asset_size_mb: 32
    max_project_size_mb: 100
    job_timeout_seconds: 1800
```

The embedded runtimes are Phaser `4.2.1` and Three.js `0.186.1`; external CDNs, APIs, and assets are not allowed. See [Game Maker Studio](../../game-maker-studio.md).

Recent game-agent capabilities:

- **Bundled asset packs:** a 220-model low-poly pack, maritime and isometric worlds, and effect/audio presentation packs ship locally and are embedded without external downloads. AuraGo still does not generate 3D models itself.
- **Screenshot review:** after validation, a vision pass reviews screenshots of the running game and starts bounded repairs before the revision is published.
- **Feedback and progression:** a shared runtime module provides player feedback, result/stage UI, and checkpoints (Phaser: `damagePlayer()` with checkpoints; Three.js: `api.damagePlayer(amount)`). Feedback never changes gameplay values; peaceful single-screen games stay valid without combat or lives.
- **Finishing window:** a game with an accepted plan, a compiled build, and recently changed sources gets one extension window beyond the normal job budget (half the budget, at most 15 minutes); validation remains required.

### Local Network Shares

`network_shares` manages shares on the AuraGo host only. Detection is passive: it installs no packages, starts no services, and changes no global server configuration. Each mutation needs its matching permission and an existing canonical directory beneath `allowed_roots`.

```yaml
network_shares:
    enabled: false
    readonly: true
    allow_create: false
    allow_update: false
    allow_delete: false
    allowed_roots: []
    smb:
        enabled: true
        allow_guest: false
        allowed_principals: []
    nfs:
        enabled: true
        allowed_clients: []
```

Only shares created by AuraGo and recorded in `data/network_shares.db` may be changed or removed. Removing a share never removes its directory or files. Docker and hardened services expose read-only status in the standard deployment. See [Local SMB and NFS shares](../../network_shares.md).

### Workspace Search and go2rtc

The resident workspace index is controlled by `workspace_search.enabled`; it is separate from the semantic `indexing` service and does not persist file contents. The `go2rtc` camera integration is opt-in as well; sources and the internal password are stored only in the Vault. See [go2rtc](../../go2rtc.md) and [Workspace Search](06-tools.md#10-workspace-search) for the detailed limits.

### Speech Output — Phonon as the Local Default

New installations use bundled local **Phonon (CPU)** (`tts.provider: phonon`) for German, English, French, Spanish and Portuguese. Other languages and unavailable resources use sanoTTS. Automatic voices follow language and persona; manual voice selection and additional voice downloads are available in **Config → Speech & telephony → Text-to-Speech**. Existing providers remain selectable, and Speech Lab keeps its own s2s pipeline. See `documentation/phonon.md` for details and licensing.

### Task LLM Router

The optional router picks a configured provider and model for each new chat task. It is off by default. Create providers under **Config → AI models → Providers** first (credentials stay in the Vault), then assign one of the nine areas `general`, `easy`, `normal`, `complex`, `coding`, `research`, `creativity`, `security`, and `writing` under **Config → AI models → LLM router**. Specialized areas take precedence over difficulty; an empty area falls back to the ordinary active model, not to other router targets. The decision belongs to one agent run including its tool rounds.

```yaml
llm_router:
  enabled: false
  decisions_fallback: true   # fall back to the decision model for uncertain input
  helper_fallback: true      # local helper-LLM classification for uncertain input
  helper_timeout_ms: 1500    # 250-5000
  helper_max_calls_per_hour: 20
  areas:
    coding: {provider: "", model: ""}   # empty = ordinary model
```

Web Chat, Desktop, Telegram, Discord, Rocket.Chat, SMS, and authorized MeshCore use the shared router; explicit Desktop and Speech Lab choices plus prepared workflows, Game Maker, Detective, SIP, and missions keep their models. A brief continuation such as "weiter" can reuse the previous decision for up to ten minutes in the same session. The Web UI offers a local preview test and one-shot helper questions; the Dashboard shows counters since restart. Details: [Task LLM router](../../llm-router.md).

### Newspaper — Personal Daily Edition

`newspaper` controls the optional, server-built daily edition of the same-named desktop app (chapter 4). Interests and destinations live in the Newspaper profile of the app, never in YAML. Research runs with time and page budgets; editions stay in the archive as revisions.

```yaml
newspaper:
  enabled: false             # opt in to daily research
  readonly: false            # preserve archive but block research and delivery
  budget_mode: auto          # auto scales the allowances by topic; fixed keeps absolute limits
  overview_sources: []       # approved IDs; empty disables overview providers
  max_minutes: 30            # cumulative run deadline, 1-60
  max_pages: 60              # fetched page ceiling, 1-60
  max_searches: 32           # search requests including retries/fallbacks, 1-64
  max_editions: 365          # retained edition revisions, minimum 30
  allow_email: false         # permit confirmed email delivery
  allow_telegram: false      # permit configured authorized Telegram users
  allow_whatsapp: false      # permit delivery to the WhatsApp owners
  allow_chromecast: false    # permit audio playback on the selected saved Cast device
```

Failed deliveries report bounces back. A failed or interrupted daily run without a published edition may be retried manually for the same local date (next numbered revision); the scheduler makes only one attempt per date. Curated RSS sources and a correction flow complement the automatic research.

### treg Catalog Gateway

`treg` exposes the dynamic treg catalog through the three agent tools `treg_catalog`, `treg_call`, and `treg_status`. The integration is optional, off by default, and read-only. The transport is pinned to the public treg API; token, authentication, and cost headers never come from the model. The Vault key is `treg_token`.

```yaml
treg:
  enabled: false
  readonly: true             # blocks all classes except read
  max_call_cost_micro: 1000000   # 1 USD per call; 0 permits zero-budget calls only
  allowed_endpoints: []      # UI grants bind endpoint_id, method, path, operation
```

Every endpoint needs an explicit grant with the operation class `read`, `create`, `update`, or `delete` (at most 256 entries). The cost ceiling covers treg fees only. Results separate reserved and settled amounts; status polling uses server-owned references bound to token and session (valid for 24 hours). Administrative `/api/treg/` routes expose status, catalog, endpoint details, balance, and connection test only. Details: [treg integration](../../treg.md).

### Local vision with Mirage (optional)

For systems without a vision-capable model, AuraGo can run the small Cactus **Mirage** model (51M parameters, about 22 MB, Apache-2.0) in a managed Docker sidecar. It is used only while `vision.provider` is empty: in `mode: fallback` when the main model cannot read images, in `mode: always` whenever no provider is set. Mirage returns a plain-text description built from the scene, the objects (with position and attributes), text found in the image and relations; the main model answers questions about the image from that text. It cannot answer free-form questions itself and cannot analyze image URLs, only local images.

| Key | Default | Meaning |
| --- | --- | --- |
| `vision.mirage.enabled` | `false` | Build and run the sidecar |
| `vision.mirage.mode` | `fallback` | `fallback` or `always` |
| `vision.mirage.container_name` / `container_port` | `aurago_mirage` / `8791` | Container name, host port on 127.0.0.1 |
| `vision.mirage.image` | `python:3.12-slim` | Python base image of the sidecar build |
| `vision.mirage.data_path` | `data/mirage` | Weights cache (downloaded on first start) |
| `vision.mirage.gpu` | `auto` | `auto`, `none`, `nvidia`, `amd`, `intel`, `vulkan` (detection works on Linux; Windows/macOS run on CPU) |
| `vision.mirage.max_objects` / `max_text_lines` | `20` / `30` | Limits for the description |
| `vision.mirage.language` | empty | Output language (en, de, fr, es, it, nl, pl); empty = engine default |

GPU devices are passed through when detected on Linux, but the engine does not report a GPU backend yet; the status shows the backend the engine reports, currently CPU. The Vision page shows the sidecar state and that backend. The first start builds the image and downloads the model, which takes a few minutes. Changing a setting recreates the container.

### Local Wikipedia

`local_wikipedia` downloads one Kiwix Wikipedia edition (ZIM) and reads it offline in pure Go for the `local_wikipedia` agent tool and the **Wikipedia** desktop app. It is off by default; nothing downloads until an administrator clicks **Install** under **Config → Agent tools → Local Wikipedia**.

```yaml
local_wikipedia:
    enabled: false
    agent_access: true        # offer the read-only local_wikipedia tool
    language: ""              # cs da de el en es fr hi it ja nl no pl pt sv zh; empty = system language
    variant: nopic            # nopic (without media) or maxi (with media)
    data_dir: ""              # empty = <data_dir>/wikipedia; native only, ignored in Docker
    update_check: true        # daily catalog check; updates still need a click
```

Changing `language` or `variant` never starts a download; the status reports that the selection differs from the installed edition. A custom `data_dir` must be absolute and must not be a system directory or AuraGo's data directory itself (saving such a path is refused); it must also be writable by the AuraGo service, e.g. via systemd `ReadWritePaths` (checked on Install: `data_dir_invalid`). There are no Vault keys. See [Local Wikipedia](../../local-wikipedia.md).

### Storymaker — Video Studio and AI Author

`storymaker` controls the **Storymaker** desktop app, which stages illustrated explainer videos and exports them as MP4 with narration, captions and separate audio tracks. It is on by default. The agent that writes a film from a topic needs `storymaker.agent.enabled`.

```yaml
storymaker:
    enabled: true
    agent:
        enabled: true               # agent jobs from the app and from chat
        provider: ""                # provider for agent jobs; empty = the main route
        model: ""                   # model override; empty = the provider's model
        job_timeout_seconds: 1800   # 120-7200
        max_length_seconds: 180     # 15-3600
        max_daily_jobs: 10          # 1-1000
    render:
        timeout_seconds: 3600       # 60-14400
        max_duration_seconds: 900   # 10-3600
        browser_path: ""            # empty = the system browser, then a pinned download
        transport: ""               # empty = automatic, or png, webp, raw, screenshot
    narration:
        max_daily_chars: 100000     # legacy, no effect: narration is always the local Phonon voice
        max_job_chars: 20000        # legacy, no effect
```

Storymaker narration always uses the local Phonon voice, so the two legacy `narration` keys have no effect. They are still accepted in `config.yaml` but are no longer shown on the config page. An export needs FFmpeg and a browser. See [Chapter 34](34-storymaker.md) and the [Storymaker guide](../../storymaker.md).

### Chibi Sensei — Small-Model Training Studio

`chibi_sensei` controls the **Chibi Sensei** desktop app, a guided studio for fine-tuning small models: projects, rows, imports, checks, JSONL export, training runs on Kaggle and a local test chat for the trained models. Generation and cleaning call the configured generator route; training uses the Kaggle integration (`kaggle.*`, including `allowed_machine_shapes`); the test chat runs llama.cpp on this server, and nothing is downloaded until an administrator confirms it in the Test step. See the [Chibi Sensei guide](../../chibi-sensei.md#training-on-kaggle) and [The local test runtime](../../chibi-sensei.md#the-local-test-runtime).

```yaml
chibi_sensei:
    enabled: true
    storage:
        max_gb: 20                  # everything Chibi Sensei stores under the data directory (1-500)
    dataset:
        max_rows: 50000             # rows per project (1000-50000)
    import:
        max_rows: 20000             # rows per import (100-50000)
        max_file_mb: 50             # largest workspace file an import reads (1-500)
    generator:
        provider: ""                # provider id for generation and cleaning; empty = main route
        model: ""                   # model override; empty = the provider's model
        max_rows_per_job: 500       # rows one generation job may add (10-5000)
        max_daily_rows: 5000        # generated plus cleaned rows per local day (100-100000)
    training:
        machine_shape: "NvidiaTeslaT4"  # Kaggle GPU for training runs: NvidiaTeslaT4 or NvidiaL4; must also be in kaggle.allowed_machine_shapes
        delete_remote_after_run: true   # delete the uploaded dataset and the notebook on Kaggle after a run (needs kaggle.allow_delete)
    runtime:
        enabled: true               # local test chat in the Test step; nothing is downloaded until an administrator confirms
        backend: "auto"             # auto, cpu, vulkan or cuda; auto picks Metal, CUDA, Vulkan or the processor, whichever the hardware offers
        idle_minutes: 10            # a test model nobody used for this long is stopped (1-120)
        context_size: 4096          # tokens one test chat can hold (1024-32768)
```

### FindIt — Inventory and Storage Locations

`findit` keeps parts, equipment and storage locations with stock levels and project reservations. It is off by default. The agent may read it only with `agent_access`, and it stays read-only then.

```yaml
findit:
  enabled: false
  agent_access: false
  readonly: false
```

See [FindIt](../../findit.md).

### Kaggle — Workspace and Notebook IDE

`kaggle` connects the **Kaggle** desktop app and its notebook IDE to your Kaggle account. Credentials live only in the encrypted Vault, and every write is a separate switch that stays off in the read-only mode.

```yaml
kaggle:
  enabled: false
  read_only: true
  auth_mode: token
  allow_download: false
  allow_create: false
  allow_update: false
  allow_publish: false
  allow_delete: false
  allow_submit: false
  allow_remote_execute: false
  allow_gpu: false
  allow_tpu: false
  allow_internet: false
  allowed_owners: []
  allowed_machine_shapes: []  # NvidiaTeslaT4, NvidiaL4; each also needs allow_gpu
```

See [Kaggle](../../kaggle.md).

---

## Common Configuration Examples

> [!TIP]
> These YAML examples work for headless or advanced setups, but the **Web UI is the easier way** to configure AuraGo today.

Today the base configuration can be set up conveniently through the Web UI. For a quick start via YAML this is enough:

```yaml
server:
    host: "127.0.0.1"
    port: 8088

providers:
    - id: "main"
      type: "openrouter"
      base_url: "https://openrouter.ai/api/v1"
      model: "arcee-ai/trinity-large-preview:free"

llm:
    provider: "main"
```

### Example 1: Local Development with Ollama

```yaml
providers:
  - id: ollama-local
    name: "Local Ollama"
    type: ollama
    base_url: http://localhost:11434/v1
    model: llama3.1

llm:
    provider: ollama-local
    use_native_functions: true
    temperature: 0.7

embeddings:
    provider: ollama-local
    external_url: http://localhost:11434/v1
    external_model: nomic-embed-text

server:
    host: 127.0.0.1
    port: 8088

agent:
    system_language: English
```

### Example 2: Production with OpenRouter

```yaml
providers:
  - id: openrouter-main
    name: "OpenRouter Main"
    type: openrouter
    base_url: https://openrouter.ai/api/v1
    model: anthropic/claude-3.5-sonnet

  - id: openrouter-vision
    name: "OpenRouter Vision"
    type: openrouter
    base_url: https://openrouter.ai/api/v1
    model: google/gemini-2.5-flash-lite-preview-09-2025

llm:
    provider: openrouter-main
    use_native_functions: true
    temperature: 0.5

vision:
    provider: openrouter-vision

embeddings:
    provider: local-granite

server:
    host: 127.0.0.1
    port: 8088

auth:
    enabled: true
    totp_enabled: true
    # The password hash and the TOTP secret live in the vault only (vault keys
    # password_hash and totp_secret) and are never read from config.yaml.
    # 2FA only becomes active once the setup flow has stored the TOTP secret
    # in the vault.

budget:
    enabled: true
    daily_limit_usd: 5.0
    enforcement: warn
    warning_threshold: 0.8
```

### Example 3: Multi-User with Discord and Telegram

```yaml
# Multiple interfaces enabled
telegram:
    telegram_user_id: 12345678
    max_concurrent_workers: 5
    # bot_token is vault-only (vault key telegram_bot_token)

discord:
    enabled: true
    guild_id: "123456789"
    allowed_user_id: "987654321"
    default_channel_id: "123456789"
    # bot_token is vault-only (vault key discord_bot_token)

email:
    enabled: true
    imap_host: imap.gmail.com
    imap_port: 993
    smtp_host: smtp.gmail.com
    smtp_port: 587
    username: you@example.com
    from_address: you@example.com
    watch_enabled: true
    watch_interval_seconds: 120
    # password is vault-only

home_assistant:
    enabled: true
    url: http://homeassistant.local:8123
    # access_token is vault-only
```

### Example 4: Minimal Headless Server

```yaml
# No Web UI, only Telegram
server:
    host: 127.0.0.1
    port: 8088

providers:
  - id: openrouter
    name: OpenRouter
    type: openrouter
    base_url: https://openrouter.ai/api/v1
    model: meta-llama/llama-3.1-8b-instruct:free

llm:
    provider: openrouter

telegram:
    telegram_user_id: 12345678
    # bot_token is vault-only (vault key telegram_bot_token)

# Disable unnecessary features
web_config:
    enabled: false

chromecast:
    enabled: false
    advertise_host: ""
    read_only: false

auth:
    enabled: false
```

### Example 5: High-Security Configuration

```yaml
# Restrict dangerous operations
agent:
    allow_shell: false
    allow_python: false
    allow_filesystem_write: false
    allow_network_requests: false
    allow_self_update: false
    sudo_enabled: false

# Read-only integrations
docker:
    enabled: true
    host: unix:///var/run/docker.sock
    readonly: true

home_assistant:
    enabled: true
    url: http://localhost:8123
    readonly: true

webdav:
    enabled: true
    url: https://cloud.example.com/webdav
    readonly: true

# Strong authentication
auth:
    enabled: true
    totp_enabled: true
    # The password hash and the TOTP secret live in the vault only (vault keys
    # password_hash and totp_secret). 2FA only becomes active once the setup
    # flow has stored the TOTP secret in the vault.
    max_login_attempts: 3
    lockout_minutes: 60
```

### Example 6: Docker Deployment

```yaml
server:
    host: "0.0.0.0"           # Important for Docker!
    port: 8088

directories:
    data_dir: "./data"
    workspace_dir: "./agent_workspace"
```

---

## Environment Variables

AuraGo supports environment variables for configuration overrides. This is useful for Docker deployments and secrets management.

### Variable Naming Convention

Environment variables use uppercase with underscores, prefixed with `AURAGO_`:

```bash
# Server settings
AURAGO_SERVER_HOST=127.0.0.1

# Security
AURAGO_MASTER_KEY=...               # 64-character hex encryption key

# LLM settings
LLM_API_KEY=sk-or-v1-...
OPENAI_API_KEY=sk-...
CO_AGENTS_LLM_API_KEY=sk-...
FALLBACK_LLM_API_KEY=sk-...

# Speech Lab
AURAGO_SPEECH_LAB_BASE_URL=http://s2s-vulkan:8765

# Cluster worker (egg mode)
AURAGO_EGG_MODE=true
AURAGO_MASTER_URL=wss://master.example.com/api/invasion/ws
AURAGO_SHARED_KEY=<hex-encoded AES-256 key>
AURAGO_EGG_ID=egg-1
AURAGO_NEST_ID=nest-1

# Integrations
TAILSCALE_API_KEY=tskey-...
ANSIBLE_API_TOKEN=...
```

| Variable | Description |
|----------|-------------|
| `AURAGO_SERVER_HOST` | Server host |
| `AURAGO_MASTER_KEY` | Master key for the Vault |
| `AURAGO_SPEECH_LAB_BASE_URL` | Base URL of the Speech Lab pipeline |
| `AURAGO_EGG_MODE` | Enable worker mode (`true` or `1`) |
| `AURAGO_MASTER_URL` | WebSocket URL of the master in egg mode |
| `AURAGO_SHARED_KEY` | Hex-encoded AES-256 key of the egg mode |
| `AURAGO_EGG_ID` | Identifier of the egg |
| `AURAGO_NEST_ID` | Nest identifier of the worker |
| `LLM_API_KEY` | API key for the main LLM |
| `OPENAI_API_KEY` | Fallback for LLM_API_KEY |
| `ANTHROPIC_API_KEY` | Fallback for LLM_API_KEY |
| `CO_AGENTS_LLM_API_KEY` | API key for the co-agents |
| `FALLBACK_LLM_API_KEY` | API key for the backup LLM |
| `EMBEDDINGS_API_KEY` | API key for embeddings |
| `VISION_API_KEY` | API key for vision |
| `WHISPER_API_KEY` | API key for Whisper/STT |

### Priority Order

Configuration is loaded in this priority (highest first):

1. Environment variables
2. `config.yaml` values
3. Default values

### Docker Environment Example

```yaml
# docker-compose.yml
services:
  aurago:
    image: aurago:latest
    environment:
      - AURAGO_SERVER_HOST=0.0.0.0
      - LLM_API_KEY=${LLM_API_KEY}
      - OPENAI_API_KEY=${OPENAI_API_KEY}
      - TAILSCALE_API_KEY=${TAILSCALE_API_KEY}
      - ANSIBLE_API_TOKEN=${ANSIBLE_API_TOKEN}
    volumes:
      - ./data:/app/data
      - ./config.yaml:/app/config.yaml
      - ./secrets:/run/optional-secrets:ro
```

> [!TIP]
> Put the vault master key in `./secrets/aurago_master.key` or use your Docker secret manager. If no key is mounted, AuraGo generates one into the persistent data volume on first start.

---

## Configuration Validation

AuraGo validates the configuration on startup:

```text
[INFO] Loading config from ./config.yaml
[INFO] Configuration validated successfully
[ERROR] Invalid config: providers section requires at least one provider
```

### Common Validation Errors

| Error | Solution |
|-------|----------|
| `providers section requires at least one provider` | Configure a provider and store any required credential through Setup or Config → AI models → Providers |
| `invalid yaml` | Check YAML syntax (indentation!) |
| `invalid port number` | Choose a port between 1–65535 |
| `directory not found` | Correct the directory path |

---

## Compact YAML Reference

The blocks below are available for advanced and headless setups. Most can be configured more easily in the **Web UI under Config → … → …**.

| Block | Purpose | YAML Snippet |
|-------|---------|--------------|
| `auth` | Web UI authentication: login, session, TOTP, WebAuthn | `auth:`<br>`  enabled: true`<br>`  allow_unauthenticated_remote: false`<br>`  session_timeout_hours: 24`<br>`  require_origin_header: false`<br>`  totp_enabled: false`<br>`  max_login_attempts: 5`<br>`  lockout_minutes: 15` |
| `llm_guardian` | Tool/document safety scanning. | `llm_guardian:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  default_level: medium`<br>`  fail_safe: block`<br>`  cache_ttl: 300`<br>`  max_checks_per_minute: 60`<br>`  scan_documents: false`<br>`  scan_emails: false` |
| `guardian` | Regex-based input scanning and PromptSanitizer. | `guardian:`<br>`  max_scan_bytes: 16384`<br>`  scan_edge_bytes: 6144`<br>`  promptsec:`<br>`    preset: strict` |
| `ai_gateway` | Native Cloudflare gateway routing and shared privacy controls. Explicit `cloudflare-rest` providers are independent. | `ai_gateway:`<br>`  enabled: false`<br>`  account_id: ""`<br>`  gateway_id: ""`<br>`  huggingface_provider_slug: ""`<br>`  log_mode: metadata_only`<br>`  request_timeout_ms: 0`<br>`  metadata: {}` |
| `mcp_server` | Expose AuraGo as MCP server. | `mcp_server:`<br>`  enabled: false`<br>`  allowed_tools: []`<br>`  require_auth: true` |
| `consolidation` | Nightly memory optimization; optional daily backlog catch-up after the morning briefing. | `consolidation:`<br>`  enabled: true`<br>`  auto_optimize: false`<br>`  archive_retain_days: 30`<br>`  max_batch_messages: 200`<br>`  catchup_minutes: 0` |
| `web_config` | Web-based config editor. | `web_config:`<br>`  enabled: true` |
| `remote_control` | Distributed remote execution. | `remote_control:`<br>`  enabled: false`<br>`  readonly: true`<br>`  discovery_port: 8092`<br>`  max_file_size_mb: 50` |
| `mission_preparation` | Pre-analyze missions via LLM. | `mission_preparation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  timeout_seconds: 120`<br>`  max_essential_tools: 5` |
| `s3` | S3-compatible storage. | `s3:`<br>`  enabled: false`<br>`  readonly: false`<br>`  endpoint: ""`<br>`  region: us-east-1`<br>`  bucket: ""` |
| `sql_connections` | External DB connections. | `sql_connections:`<br>`  enabled: false`<br>`  max_pool_size: 5`<br>`  connection_timeout_sec: 30`<br>`  query_timeout_sec: 120` |
| `homepage` | Managed website projects (not a widget dashboard). | `homepage:`<br>`  enabled: false`<br>`  allow_deploy: false`<br>`  allow_container_management: true`<br>`  allow_local_server: false` |
| `meshcore` | Companion radio, inbox, messenger. | `meshcore:`<br>`  enabled: false` |
| `go2rtc` | Managed cameras; sources stay in the vault. | `go2rtc:`<br>`  enabled: false` |
| `sip` / `speech_lab` | Native SIP and local ASR/TTS. | see [SIP](../../sip_telephony.md) / [Speech Lab](../../s2s_speech_lab.md) |
| `local_llm` | Qwen, Ling, experimental Spark. | see the Local LLM block above |
| `bluetooth` | BlueZ status and playback. | `bluetooth:`<br>`  enabled: true`<br>`  readonly: true` |
| `three_d_printers` | Klipper / Elegoo. | `three_d_printers:`<br>`  enabled: false` |
| `here_now` | Permanent static sites. | `here_now:`<br>`  enabled: false` |
| `netlify` | Netlify site management. | `netlify:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_deploy: false`<br>`  allow_site_management: false` |
| `cloudflare_tunnel` | cloudflared integration. | `cloudflare_tunnel:`<br>`  enabled: false`<br>`  readonly: false`<br>`  mode: auto`<br>`  auto_start: true` |
| `tailscale` | Tailscale VPN integration. | `tailscale:`<br>`  enabled: false`<br>`  readonly: false`<br>`  tailnet: ""`<br>`  tsnet:`<br>`    enabled: false`<br>`    hostname: "aurago"`<br>`    serve_http: false`<br>`    expose_homepage: false`<br>`    funnel: false`<br>`    allow_http_fallback: false` |
| `fritzbox` | AVM Fritz!Box TR-064. | `fritzbox:`<br>`  enabled: false`<br>`  host: fritz.box`<br>`  port: 49000`<br>`  https: false` |
| `google_workspace` | Gmail, Calendar, Drive. | `google_workspace:`<br>`  enabled: false`<br>`  readonly: false`<br>`  gmail: false`<br>`  gmail_send: false`<br>`  calendar: false`<br>`  calendar_write: false`<br>`  drive: false`<br>`  docs_write: false` |
| `telnyx` | SMS and voice integration. | `telnyx:`<br>`  enabled: false`<br>`  readonly: false`<br>`  phone_number: ""`<br>`  messaging_profile_id: ""` |
| `adguard` | AdGuard Home integration. | `adguard:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""`<br>`  username: ""` |
| `image_generation` | AI image generation. | `image_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  default_size: 1024x1024`<br>`  default_quality: standard`<br>`  default_style: natural`<br>`  prompt_enhancement: false`<br>`  max_monthly: 0` |
| `music_generation` | AI music generation. | `music_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  max_daily: 0`<br>`  local:`<br>`    backend: auto`<br>`    device: auto`<br>`    vram_reserve_gb: 1`<br>`    timeout_seconds: 1800` |
| `video_generation` | AI video generation. | `video_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  default_duration_seconds: 6`<br>`  default_resolution: 768P`<br>`  default_aspect_ratio: "16:9"`<br>`  max_daily: 0` |
| `onedrive` | Microsoft OneDrive. | `onedrive:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_public_share: false`<br>`  client_id: ""`<br>`  tenant_id: common` |
| `paperless_ngx` | Document management. | `paperless_ngx:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_delete: false`<br>`  url: ""` |
| `proxmox` | Proxmox VE integration. | `proxmox:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  url: ""`<br>`  token_id: ""` |
| `meshcentral` | MeshCentral control WebSocket for device inventory, wake, power and MeshAgent commands. | `meshcentral:`<br>`  enabled: false`<br>`  readonly: true`<br>`  allow_power_actions: false`<br>`  url: ""`<br>`  username: ""`<br>`  insecure: false`<br>`  ca_file: ""` |
| `ansible` | Ansible sidecar integration. | `ansible:`<br>`  enabled: false`<br>`  readonly: false`<br>`  mode: sidecar`<br>`  url: ""`<br>`  timeout: 300` |
| `ollama` | Local Ollama management. | `ollama:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""`<br>`  managed_instance:`<br>`    enabled: false`<br>`    container_port: 11434`<br>`    use_host_gpu: false`<br>`    gpu_backend: auto` |
| `rocketchat` | Rocket.Chat bot. | `rocketchat:`<br>`  enabled: false`<br>`  url: ""`<br>`  user_id: ""`<br>`  channel: ""` |
| `github` | GitHub repository integration. | `github:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_delete: false`<br>`  owner: ""`<br>`  default_private: false` |
| `tts` | Text-to-speech config. New installs use bundled local CPU Phonon for supported languages, with sanoTTS fallback; other providers remain selectable in Config → Speech & telephony → Text-to-Speech. | `tts:`<br>`  provider: phonon`<br>`  language: auto`<br>`  phonon:`<br>`    voice_id: ""`<br>`    cache_max_files: 500` |
| `notifications` | Push notification providers. | `notifications:`<br>`  ntfy:`<br>`    enabled: false`<br>`    url: ""`<br>`    topic: ""` |
| `budget` | Token cost tracking. | `budget:`<br>`  enabled: true`<br>`  daily_limit_usd: 5`<br>`  enforcement: warn`<br>`  warning_threshold: 0.8`<br>`  reset_hour: 0`<br>`  models: []`<br>`  default_cost:`<br>`    input_per_million: 0.4`<br>`    output_per_million: 0.7` |
| `fallback_llm` | Failover LLM. | `fallback_llm:`<br>`  enabled: false`<br>`  provider: ""`<br>`  error_threshold: 2`<br>`  probe_interval_seconds: 60` |
| `a2a` | Agent-to-Agent protocol. | `a2a:`<br>`  server:`<br>`    enabled: false`<br>`    port: 0`<br>`    base_path: "/a2a"`<br>`    agent_name: "AuraGo"`<br>`    streaming: false`<br>`  client:`<br>`    enabled: false`<br>`    remote_agents: []` |
| `realtime_speech` | Live voice sessions. | `realtime_speech:`<br>`  enabled: false`<br>`  default_profile: ""`<br>`  park_after_seconds: 5` |
| `virtual_computers` | Managed virtual computers. | `virtual_computers:`<br>`  enabled: false`<br>`  auto_setup: false`<br>`  readonly: false`<br>`  allow_internet: false`<br>`  allow_persistent: false`<br>`  allow_publish: false`<br>`  allow_volumes: false`<br>`  allow_agent_tasks: false` |
| `virtual_desktop` | Virtual Desktop and browser computers. | `virtual_desktop:`<br>`  enabled: true`<br>`  readonly: false`<br>`  allow_agent_control: false`<br>`  allow_generated_apps: true`<br>`  allow_python_jobs: false`<br>`  retronet_enabled: true` |
| `retro_games` | Index of browser-playable arcade games. | `retro_games:`<br>`  enabled: true`<br>`  agent_access: true` |
| `unkernel` | Browser Linux (Wisp). | `unkernel:`<br>`  enabled: true`<br>`  agent_access: true`<br>`  network:`<br>`    enabled: true`<br>`    allow_lan: false` |
| `manus` | Asynchronous Manus tasks. | `manus:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allowed_project_ids: []` |
| `omniroute` | OpenAI-compatible gateway. | `omniroute:`<br>`  enabled: false`<br>`  mode: managed`<br>`  auto_start: true` |
| `evomap` | EvoMap GEP/A2A integration. | `evomap:`<br>`  enabled: false`<br>`  readonly: true`<br>`  base_url: https://evomap.ai` |
| `firewall` | Firewall integration. | `firewall:`<br>`  enabled: false`<br>`  mode: readonly` |
| `security_proxy` | Public-facing protection layer. `geo_blocking` is not implemented yet; the proxy ignores it. | `security_proxy:`<br>`  enabled: false`<br>`  domain: ""`<br>`  rate_limiting:`<br>`    enabled: false`<br>`    requests_per_second: 10`<br>`  ip_filter:`<br>`    enabled: false`<br>`    mode: blocklist` |
| `egg_mode` | Distributed cluster worker. | `egg_mode:`<br>`  enabled: false`<br>`  master_url: ""`<br>`  egg_id: ""`<br>`  nest_id: ""`<br>`  tls_pin_sha256: ""`<br>`  tls_skip_verify: false` |
| `indexing` | File indexing for RAG. Media per folder: `allow_media_analysis` on each `directories` entry. | `indexing:`<br>`  enabled: true`<br>`  poll_interval_seconds: 60`<br>`  index_images: false`<br>`  directories: []` |
| `co_agents` | Parallel sub-agents. | `co_agents:`<br>`  enabled: false`<br>`  max_concurrent: 3`<br>`  budget_quota_percent: 25`<br>`  llm:`<br>`    provider: ""`<br>`  retry_policy:`<br>`    max_retries: 1`<br>`  specialists:`<br>`    researcher:`<br>`      enabled: false` |
| `tools.daemon_skills` | Background daemon tools. | `tools:`<br>`  daemon_skills:`<br>`    enabled: false`<br>`    max_concurrent_daemons: 5`<br>`    max_wakeups_per_hour: 6`<br>`    max_budget_per_hour: 0.50` |
| `journal` | Auto journal entries. | `journal:`<br>`  auto_entries: true`<br>`  daily_summary: true` |
| `llm_router` | Optional task-based model router. | `llm_router:`<br>`  enabled: false`<br>`  decisions_fallback: true`<br>`  helper_fallback: true`<br>`  areas:`<br>`    coding: {provider: "", model: ""}` |
| `newspaper` | Personal daily edition (desktop app). | `newspaper:`<br>`  enabled: false`<br>`  readonly: false`<br>`  budget_mode: auto`<br>`  overview_sources: []`<br>`  max_searches: 32`<br>`  allow_email: false`<br>`  allow_telegram: false`<br>`  allow_whatsapp: false`<br>`  allow_chromecast: false` |
| `treg` | treg catalog gateway (three agent tools). | `treg:`<br>`  enabled: false`<br>`  readonly: true`<br>`  max_call_cost_micro: 1000000`<br>`  allowed_endpoints: []` |
| `model_catalog` | Bundled provider/model catalog for UI and capability detection. | `model_catalog:`<br>`  enabled: true`<br>`  disabled_providers: []`<br>`  catalog_only_visible: true` |
| `detective` | Bounded desktop research cases (effort profiles). | `detective:`<br>`  enabled: true`<br>`  readonly: false`<br>`  extra_read_operations: {}`<br>`  profiles:`<br>`    quick: {seconds: 300, tools: 40, iterations: 60, tokens: 0}` |
| `flows` | EasyDrag visual flows: missions with their own engine ([chapter 11](11-missions.md#flow-missions-easydrag)). Limits: runs 1–32, branches per run 1–16, retention 1–365 days, 10–5000 runs per flow; `ai_provider` empty = main model. Changing a limit needs a restart. Switching `enabled` off turns EasyDrag and the API off at once; published flows keep running until the restart, and a run that is already going can still be stopped. `ai_provider` applies at once. | `flows:`<br>`  enabled: true`<br>`  durable_enabled: false`<br>`  max_parallel_runs: 8`<br>`  max_parallel_nodes_per_run: 4`<br>`  run_retention_days: 30`<br>`  max_runs_per_flow: 200`<br>`  ai_provider: ""`<br>`  agent:`<br>`    read_only: false` |
| `local_wikipedia` | Offline Wikipedia edition (Kiwix ZIM), agent tool and desktop app. | `local_wikipedia:`<br>`  enabled: false`<br>`  agent_access: true`<br>`  language: ""`<br>`  variant: nopic`<br>`  data_dir: ""`<br>`  update_check: true` |
| `storymaker` | Storymaker video studio and its AI author. | `storymaker:`<br>`  enabled: true`<br>`  agent:`<br>`    enabled: true`<br>`    max_daily_jobs: 10`<br>`  render:`<br>`    timeout_seconds: 3600`<br>`    max_duration_seconds: 900` |
| `chibi_sensei` | Chibi Sensei training studio. | `chibi_sensei:`<br>`  enabled: true`<br>`  dataset:`<br>`    max_rows: 50000`<br>`  generator:`<br>`    max_daily_rows: 5000` |
| `findit` | Inventory, storage locations and stock projects. | `findit:`<br>`  enabled: false`<br>`  agent_access: false`<br>`  readonly: false` |
| `kaggle` | Kaggle workspace and notebook IDE. | `kaggle:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_download: false`<br>`  allow_remote_execute: false` |
| `decisions` | Optional decision model, local or provider-backed. | `decisions:`<br>`  enabled: false`<br>`  backend: local`<br>`  provider: ""`<br>`  model: ""`<br>`  deployment: auto`<br>`  cpu_fallback_allowed: false` |
| `decision_consumers` | Per-subsystem opt-ins for `decisions`; all off. | `decision_consumers:`<br>`  memory_rerank:`<br>`    enabled: false`<br>`  appraisal:`<br>`    enabled: false`<br>`  salience_gate:`<br>`    enabled: false`<br>`  mail_triage:`<br>`    enabled: false` |
| `agentmail` | Email relay into the agent. | `agentmail:`<br>`  enabled: false`<br>`  relay_to_agent: false`<br>`  allowed_senders: []`<br>`  max_attachment_mb: 10` |
| `ldap` | Directory service for sign-in. | `ldap:`<br>`  enabled: false`<br>`  readonly: true`<br>`  host: ""`<br>`  port: 636`<br>`  tls_mode: ""`<br>`  base_dn: ""`<br>`  bind_dn: ""` |
| `composio` | Composio toolkits; read access by default. | `composio:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_destructive: false`<br>`  allow_natural_language_input: false` |
| `package_manager` | Host package management. | `package_manager:`<br>`  enabled: false`<br>`  readonly: false`<br>`  auto_detect: true`<br>`  allow_install: true`<br>`  allow_remove: true`<br>`  allow_upgrade: true` |
| `mqtt` | MQTT broker and relay. | `mqtt:`<br>`  enabled: false`<br>`  broker: ""`<br>`  relay_to_agent: false`<br>`  allow_unauthenticated_relay: false`<br>`  allow_untrusted_transport: false` |

Secrets stay in the vault.

---

## Advanced Config Blocks

Remaining media and background blocks. The current overview is in the [Compact YAML Reference](#compact-yaml-reference).

### Media and Generation Features

Configurable in the Web UI under **Config → Media → Image Generation / Music Generation / Video Generation**. See the note above for `media_registry`.

### YAML Reference
```yaml
image_generation:
  enabled: false
  provider: ""
  model: ""
  default_size: "1024x1024"
  default_quality: "standard"
  default_style: "natural"
  prompt_enhancement: false
  max_monthly: 0

music_generation:
  enabled: false
  provider: ""
  model: ""
  max_daily: 0
  local:
    backend: auto             # auto, cuda, rocm, xpu, vulkan; CPU requires an explicit selection
    device: auto
    vram_reserve_gb: 1
    timeout_seconds: 1800

video_generation:
  enabled: false
  provider: ""
  model: ""
  default_duration_seconds: 6
  default_resolution: "768P"
  default_aspect_ratio: "16:9"
  poll_interval_seconds: 10
  timeout_seconds: 600
  max_daily: 0

media_registry:
  enabled: true
```

### Background Services

| Block | Purpose |
|-------|---------|
| `indexing` | Watch files, chunk, and update the RAG index |
| `mission_preparation` | Pre-analyze missions with the LLM and cache results |
| `maintenance` | Nightly maintenance, consolidation, and memory care |
| `agent.output_compression` | Compress retained tool outputs before the LLM context |
| `co_agents` | Configure specialist agents with budgets and circuit breakers |

### External Protocols and Bridges

| Block | Purpose |
|-------|---------|
| `mcp` | Use external MCP servers as a client |
| `mcp_server` | Expose AuraGo itself as an MCP server |
| `a2a` | Agent-to-agent communication and remote agents |
| `python_tool_bridge` | Expose selected native tools to Python skills |

### Security and Public Exposure

| Block | Purpose |
|-------|---------|
| `auth` | Login, sessions, TOTP, and lockout rules |
| `vault` | AES-GCM secret storage |
| `llm_guardian` | LLM-based risk analysis for tool calls and external content |
| `security_proxy` | Managed Caddy proxy with rate limiting / IP filtering |
| `cloudflare_tunnel` | Cloudflare Tunnel for remote access |
| `tailscale.tsnet` | Embedded Tailscale node with optional funnel |

---

## Summary

| Section | Purpose |
|-----------|---------|
| `providers` | Central LLM management |
| `llm` | Main LLM selection |
| `embeddings` | RAG/long-term memory |
| `agent` | Behavior & permissions |
| `tools.*` | Tool permissions |
| `server` | Web UI settings |
| `telegram/discord/email` | Integrations |

> [!TIP]
> Start with the minimal configuration and enable features as needed. The Web UI offers the safest and most convenient way to extend the configuration.

---

## Next Steps

Now that you understand AuraGo configuration:

1. **[Integrations](08-integrations.md)** – Configure Telegram, Discord, Email, and more
2. **[Security](14-security.md)** – Harden your AuraGo installation
3. **[Troubleshooting](16-troubleshooting.md)** – Fix common configuration issues

> [!TIP]
> Keep a backup of your working `config.yaml` before making major changes. Configuration errors can prevent AuraGo from starting.

---

**Previous Chapter:** [Chapter 6: Tools](./06-tools.md)
**Next Chapter:** [Chapter 8: Integrations](./08-integrations.md)
