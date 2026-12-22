# AuraGo Configuration Reference

All settings live in a single `config.yaml` file in the project root directory. Copy `config.yaml`, fill in your values, and start AuraGo.

AuraGo-Qwen's managed local test/fallback runtime is documented in
[local_llm_aurago_qwen.md](local_llm_aurago_qwen.md), including its Linux/GPU
requirements, quality limits, release gate, and reserved provider contract.

> **Authoritative defaults:** When this document and your running `config.yaml` disagree, treat **`config_template.yaml`** in the repository root as the source of truth for default values and available keys.

> **Minimal required:** A configured provider and `llm.provider` referencing it. Enter credentials through Setup or Config → Providers so they stay in the encrypted Vault; local providers may need no key. See [Provider management](provider-management.md) for saved tests, diagnostics and the versioned API.

---

## `server`

| Key | Default | Description |
|---|---|---|
| `host` | `"127.0.0.1"` | Bind address. Use `"0.0.0.0"` to allow LAN/network access. **Never expose 0.0.0.0 to the internet without a reverse proxy + authentication.** |
| `port` | `8088` | HTTP port for the Web UI and REST API. |
| `max_body_bytes` | `10485760` | Maximum accepted request body size in bytes (10 MiB). |
| `debug_pprof` | `false` | Expose Go's `/debug/pprof` profiling endpoints. Keep disabled unless actively profiling a trusted local instance. |
| `preview_domain` | `""` | Separate registrable site for isolated guest apps. Wildcard DNS/TLS must reach this server. |
| `preview_enabled` | `false` | Enable the preview site only after staged app/login/WebSocket acceptance. |
| `oauth_redirect_base_url` | `""` | Public origin for OAuth callbacks, e.g. `https://aurago.example.com`. Empty derives it from `host`/`port`, never from request headers. |

### `server.https`

Fresh installations use HTTPS as the default transport; upgrades keep the transport they already have.

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Serve the Web UI and REST API over HTTPS. Fresh installations only; upgrades preserve the existing transport. |
| `cert_mode` | `"selfsigned"` | `"auto"` (Let's Encrypt), `"custom"` (uploaded certificate), or `"selfsigned"` (auto-generated). |
| `domain` | `""` | Domain the certificate is issued for. |
| `email` | `""` | Contact address used for certificate issuance. |
| `cert_file` | `""` | `custom` mode: path to the PEM certificate file. |
| `key_file` | `""` | `custom` mode: path to the PEM private key file. |
| `https_port` | `443` | TLS listener port. |
| `http_port` | `0` | HTTP listener port. `0` disables it; select `80` explicitly for Let's Encrypt HTTP-01. |
| `behind_proxy` | `false` | Accept forwarded headers only from the proxies listed in `trusted_proxy_cidrs`. |
| `trusted_proxy_cidrs` | `[]` | Explicit immediate proxy source IPs/CIDRs, used when `behind_proxy` is `true`. |

On a new installation AuraGo picks the first bindable TLS port (`443`, then `8443`) and writes it to `https_port`. An already saved port is never changed.

---

## `llm`

Primary LLM provider for all agent reasoning.

| Key | Default | Description |
|---|---|---|
| `provider` | `""` | **Required.** Provider entry ID from the `providers` list. |
| `use_native_functions` | `true` | Deprecated compatibility fallback for native function calling. Provider/model `capabilities.tool_calling` decides this for known models. |
| `temperature` | `0.7` | Creativity/randomness (0.0–2.0). |
| `structured_outputs` | `false` | Deprecated compatibility fallback for strict structured tool schemas. Provider/model `capabilities.structured_outputs` decides this for known models. |
| `multimodal` | `false` | Deprecated compatibility fallback for image-capable chat models. Provider/model `capabilities.multimodal` decides this for known models. |
| `helper_enabled` | `false` | Enable dedicated helper LLM for internal analysis. |
| `helper_provider` | `""` | Provider ID for helper LLM (smaller/cheaper recommended). |
| `helper_model` | `""` | Model override for helper LLM. |

> ⚠️ **Legacy:** `base_url`, `api_key`, and `model` under `llm` still work for backward compatibility, but the provider system (`providers` + `llm.provider`) is the recommended approach.

---

## `providers`

Provider entries describe concrete API endpoints and models. Model capabilities are stored per provider/model so tool calling, structured outputs, and multimodal uploads can be enabled only where the selected model supports them.

```yaml
providers:
  - id: main
    type: openrouter
    name: "Main LLM"
    base_url: "https://openrouter.ai/api/v1"
    model: "openai/gpt-4o"
    capabilities:
      auto: true
      tool_calling: true
      structured_outputs: true
      multimodal: true
      detected_model: "openai/gpt-4o"
      source: "openrouter"
```

| Key | Default | Description |
|---|---|---|
| `capabilities.auto` | `true` | When `true` or omitted, AuraGo refreshes capability checkboxes from model metadata when the provider type/model changes. |
| `capabilities.tool_calling` | `false` | Enables native tool calling for this provider/model when effective. |
| `capabilities.structured_outputs` | `false` | Enables strict structured output schemas for this provider/model when effective. |
| `capabilities.multimodal` | `false` | Enables image/file input promotion for the main chat path when effective. |
| `capabilities.detected_model` | `""` | Model ID the stored detected values belong to. Used to refresh stale auto values after model changes. |
| `capabilities.source` | `""` | Detection source, such as `manual`, `openrouter`, `models.dev`, `model_only_fallback`, `heuristic`, or `legacy_fallback`. |

Detection order is manual provider overrides first, then live OpenRouter metadata when available, the generated `models.dev` registry, conservative local heuristics, and finally the deprecated global `llm` fallback fields for unknown models.

---

## `embeddings`

`corpus_max_size_mb` defaults to **1024 MiB (1 GiB)** and accepts integers from
1 to 1048576. It caps the whole document database including file chunks, excludes
temporary WAL files, and applies after restart. The existing corpus dashboard
reports capacity and pause reasons; see [memory persistence](memory-persistence.md).

Used for long-term memory (RAG) vector indexing.

| Key | Default | Description |
|---|---|---|
| `provider` | `"local-granite"` (new installs) | `"local-granite"` runs the pinned Granite 97M multilingual model locally. `"internal"`, `"external"`, managed Ollama, configured provider IDs, and `"disabled"` remain supported. Existing files are not migrated automatically. |
| `local.backend` | `"auto"` | Local Granite backend preference: `auto`, `cpu`, `cuda`, `coreml`, `metal`, or `vulkan`. `auto` benchmarks suitable GPU paths first and falls back to the fastest valid CPU path. Legacy `directml` values are normalized to `auto` while loading. |
| `local.context_size` | `2048` | Maximum tokens per input for Local Granite. The model supports more, but 2,048 is the resource-conscious AuraGo default. |
| `local.batch_size` | `2048` | Batch and micro-batch size for the local runtime. |
| `external_url` | `""` | Legacy compatibility field: URL of a dedicated external embeddings endpoint (e.g. Ollama). Only used when `provider = "external"`. |
| `external_model` | `""` | Legacy compatibility field: model name for the external embeddings endpoint. |
| `api_key` | `""` | Legacy external-mode key; `EMBEDDINGS_API_KEY` remains supported. A selected provider ID uses only that provider's Vault credential, including OAuth. Empty parent selections inherit; selecting a different provider never inherits the main key. Keyless local providers can stay empty. |

On Linux, AuraGo only considers native Vulkan available when the service can
open a `/dev/dri/renderD*` device for reading and writing. The supplied
installers add existing `render` and `video` groups to the systemd unit through
`SupplementaryGroups`. They also forward the corresponding numeric host GIDs
as `AURAGO_GPU_GROUP_IDS` so managed Vulkan containers can use Docker
`GroupAdd` without changing the service user's permanent account memberships.
Hand-written units must grant equivalent device access. Docker Compose
deployments can set `AURAGO_GPU_GROUP_IDS` to the comma-separated host GIDs.

Local Granite is text-only and produces 384-dimensional, CLS-pooled, L2-normalized vectors. Its INT8 ONNX and Q8_0 GGUF artifacts, ONNX Runtime 1.26.0, and llama.cpp b9994 are downloaded over HTTPS with pinned sizes and SHA-256 hashes. Downloads resume through `.part` files and are cached below `data/embeddings/`. The application remains available while initial setup runs.

In Docker, managed llama.cpp probes and runtimes receive exactly one read-only model mount and use a temporary internal network shared only with AuraGo. Docker Engine 26 or newer uses a read-only named-volume subpath. Older engines require `data/embeddings` to be mounted as its own volume; otherwise the Docker candidate is skipped and the native/CPU fallback remains active.

`GET /api/embeddings/status` reports setup, download, backend, GPU verification, benchmark, and fallback state. `POST /api/embeddings/benchmark` repeats hardware selection. Switching between ONNX and GGUF schedules the existing controlled VectorDB/KG reset for the next restart so vectors from different fingerprints are never mixed.

---

## `agent`

Core agent behaviour settings.

| Key | Default | Description |
|---|---|---|
| `system_language` | `"English"` | Language for system prompts and agent responses. Any natural language name works (e.g. `"German"`, `"French"`). |
| `max_concurrent_loops` | `8` | Maximum agent loops that may run at the same time. |
| `allow_unsandboxed_shell` | `false` | Explicitly permit the Linux/macOS host shell without a sandbox. Missing/null stays false on upgrades, even with `allow_shell` enabled. |
| `allow_unsafe_host_execution` | `false` | Explicit host Python/Windows shell exception; also permits unsandboxed Linux/macOS shell. Existing tool gates still apply. |
| `step_delay_seconds` | `0` | Pause (seconds) between tool calls. Useful to avoid rate-limiting (HTTP 429) errors with slow providers. |
| `memory_compression_char_limit` | `60000` | Character threshold at which the agent compresses older messages in the prompt. |
| `tool_output_limit` | `50000` | Max characters of a single tool result fed into context (`0` = unlimited). |
| `context_window` | `0` | Model context window size in tokens. `0` = auto-detect from provider API at startup. |
| `system_prompt_token_budget` | `0` | Soft cap on system prompt tokens (`0` = automatic). |
| `adaptive_system_prompt_token_budget` | `true` | Automatically adjust system prompt token budget. |
| `show_tool_results` | `false` | Show tool call results in the Web UI by default. Can be toggled live with `/debug on\|off`. |
| `debug_mode` | `false` | Inject debug instructions into the system prompt so the agent reports internal errors with helpful details. |
| `adaptive_tools.enabled` | `true` | Enable adaptive tool filtering to reduce token usage. Explicit `false` keeps all enabled tools visible. |
| `adaptive_tools.max_tools` | `10` | Maximum adaptive/preferred tool schemas before required and always-include tools are added. Only tools the request ranked (name, search, manuals, family, your usage) take these slots: free slots stay empty instead of being filled by unranked schemas, and `generate_image`, `generate_music` and `generate_video` stay always-visible only when the request asks for that kind of media (otherwise they compete for a slot like any other tool). |
| `adaptive_tools.max_total_tools` | `20` | Maximum final native tool schemas after hard-required tools are kept. |
| `adaptive_tools.max_schema_tokens` | `6500` | Estimated token cap for the final native schemas, including Strict projection. Optional tools are dropped when needed. A required set above the limit stops the request with `tool_schema_budget_exceeded`. Explicit `0` disables the configured cap. |
| `adaptive_tools.always_include` | `[filesystem, query_memory, manage_memory, execute_shell]` | Prefer these tools before ranked tools. Their schemas can be dropped to fit the request. |
| `adaptive_tools.provider_profiles_enabled` | `true` | Apply provider-specific stability overlays for tool budgets and response-header timeouts. |
| `adaptive_tools.session_tool_retention_turns` | `8` | Keep tools used in recent turns visible as soft always-include tools. |
| `importance_scoring.enabled` | `true` | Score messages so context trimming keeps the most useful conversation entries. |
| `importance_scoring.mode` | `"active"` | `"active"` applies importance-based trimming; `"log_only"` records diagnostics only. |
| `auto_learning.enabled` | `true` | Learn small reusable rules from recurring tool/error patterns and successful recoveries. |
| `auto_learning.mode` | `"active"` | `"active"` injects relevant learned rules into prompts; `"log_only"` keeps them out of prompts. |
| `reuse_first.auto_materialize` | `true` | Automatically create cheatsheets/skills after substantial reusable runs. |
| `reuse_first.require_success_signal` | `true` | Only auto-create reuse artifacts when the turn completed without tool errors. |
| `reuse_first.min_steps` | `3` | Minimum distinct tool steps before automatic reuse materialization can run. |
| `reuse_first.max_artifacts_per_session` | `1` | Maximum automatic cheatsheets and skills per session. |
| `history_compaction.enabled` | `true` | Compact older complete native tool-call rounds before LLM history compression. |
| `history_compaction.keep_recent_tool_rounds_full` | `2` | Keep this many recent complete tool-call rounds unchanged. |
| `recovery.max_provider_422_recoveries` | `3` | Automatic retries after provider 422 errors. |
| `background_tasks.enabled` | `true` | Enable persistent background task execution. |

> **Removed `agent` keys:** `agent.max_tool_calls` moved to `circuit_breaker.max_tool_calls` (default `20`), and `agent.discover_tools_snapshot_ttl_minutes` was removed without a replacement. Both are stripped from `config.yaml` while loading, and older files are migrated automatically. The `discover_tools` snapshot TTL is now a fixed runtime value of 5 minutes.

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
        reversible:
            enabled: true
            primary_output_vault: true
            max_inline_chars: 0      # 0 = automatic from the model context (6000-32000 bytes)
```

> See [output_compression.md](output_compression.md) for details.

## `personality`

> 🆕 Moved from `agent` to its own top-level section in recent versions.

| Key | Default | Description |
|---|---|---|
| `engine` | `false` | Enable heuristic mood & trait engine. |
| `engine_v2` | `false` | Enable LLM-based mood analysis. |
| `core_personality` | `"neutral"` | Active personality profile, e.g. `neutral`, `punk`, `friend`. |
| `user_profiling` | `false` | Auto-detect user preferences from conversation. |
| `user_profiling_threshold` | `3` | Confirmations needed before injecting a detected trait into the prompt. |
| `emotion_synthesizer.enabled` | `false` | Enable emotion synthesis. |
| `inner_voice.enabled` | `false` | Enable subconscious nudge engine (requires `emotion_synthesizer` + `engine_v2`). |

---

## `telegram`

| Key | Default | Description |
|---|---|---|
| `bot_token` | vault-only | Get it from [@BotFather](https://t.me/botfather) and store it via the UI or vault key `telegram_bot_token`; it is not written to `config.yaml`. |
| `telegram_user_id` | `0` | Numeric Telegram user ID of the allowed user. `0` = silent discovery mode (first message sender becomes the owner). |
| `max_concurrent_workers` | `5` | How many Telegram messages may run an agent loop at the same time. Values ≤ 0 fall back to 5. |
| `readonly` | `false` | When `true`, the bot still answers incoming messages, but the agent may not send on its own (blocks `send_telegram` and the `telegram` notification channel). |

See [telegram_setup.md](telegram_setup.md) for full setup instructions.

---

## `discord`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable Discord bot integration. |
| `readonly` | `false` | When `true`, the agent can only read Discord messages but cannot send them. (The status API reports this flag as `read_only`.) |
| `bot_token` | vault-only | Get it from the [Discord Developer Portal](https://discord.com/developers/applications) and store it via the UI or vault key `discord_bot_token`; it is not written to `config.yaml`. |
| `guild_id` | `""` | Server (guild) ID for channel listing commands. |
| `allowed_user_id` | `""` | Required Discord user ID for inbound control. Leave empty to block user messages. |
| `default_channel_id` | `""` | Default channel for outbound agent messages when no channel is specified. |
| `allowed_channel_ids` | `[]` | Channels the agent may read from and write to. **Empty keeps the previous behaviour** (every channel the bot can reach) and only logs a hint at startup. When set, only these channels plus `default_channel_id` are usable; the agent is told which key to change. |
| `max_concurrent_workers` | `5` | How many Discord messages may run an agent loop at the same time. Values ≤ 0 fall back to 5. |

See [discord_setup.md](discord_setup.md) for full setup instructions.

---

## `whisper`

Speech-to-text for Telegram voice messages.

| Key | Default | Description |
|---|---|---|
| `provider` | `""` | Provider entry ID from the `providers` list. Empty reuses the main LLM's base URL and API key. |
| `api_key` | `""` | Legacy compatibility field: the inline key of an older Whisper setup. A resolved `provider` entry takes precedence. |
| `base_url` | `""` | Legacy compatibility field: the inline API base URL of an older Whisper setup. A resolved `provider` entry takes precedence. |
| `model` | `""` | Legacy compatibility field: the inline model of an older Whisper setup. A resolved `provider` entry takes precedence; when empty, the provider default is used. |

---

## `vision`

Image analysis for the `analyze_image` tool and Telegram photo messages.

| Key | Default | Description |
|---|---|---|
| `provider` | `""` | Provider entry ID from the `providers` list. Empty reuses the main LLM's base URL and API key. |
| `api_key` | `""` | Legacy compatibility field: the inline key of an older vision setup. A resolved `provider` entry takes precedence. |
| `base_url` | `""` | Legacy compatibility field: the inline API base URL of an older vision setup. A resolved `provider` entry takes precedence. |
| `model` | `""` | Legacy compatibility field: the inline model of an older vision setup. A resolved `provider` entry takes precedence; when empty, the vision tool falls back to `google/gemini-2.0-flash-001`. |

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

---

## `maintenance`

Scheduled nightly agent run for housekeeping. The agent loads `agent_workspace/prompts/maintenance.md` and executes autonomously.

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the nightly maintenance loop. |
| `time` | `"04:00"` | Time to run in `HH:MM` (24h, local system time). |

While nightly maintenance runs, user chats are briefly treated as maintenance via the global busy lock. The dashboard shows this as `busy`.

### `maintenance.retention`

Retention windows for deterministic nightly cleanups. Defaults match the previous hardcoded values.

| Key | Default | Maps to |
|---|---|---|
| `patterns_days` | `90` | Old interaction patterns |
| `archive_events_days` | `90` | Archive event log entries |
| `mood_log_days` | `30` | Mood log entries |
| `error_patterns_days` | `7` | Stale unresolved error patterns |
| `profile_stale_days` | `30` | Low-confidence user profile entries |
| `done_notes_days` | `7` | Completed notes marked done |
| `operational_issues_days` | `30` | Planner operational issues |

Each nightly run is recorded in the `maintenance_runs` SQLite table with sanitized per-phase durations, processed/deferred counts, errors, and current local integration checks. After the ledger is persisted, AuraGo creates one typed, idempotent morning briefing for that run. Persistent chat summaries remain owned exclusively by chat context compression. The dashboard overview and `/api/dashboard/maintenance/status` expose `last_run`, `last_status`, `next_run`, phase results, and integration checks.

---

## `fallback_llm`

Automatic failover to a second LLM endpoint when the primary fails repeatedly.

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable LLM failover. |
| `base_url` | `""` | Fallback provider API URL. |
| `api_key` | `""` | Fallback API key. |
| `model` | `""` | Fallback model name. |
| `error_threshold` | `2` | Number of consecutive errors before switching to the fallback. |
| `probe_interval_seconds` | `60` | How often (seconds) the primary is probed for recovery. |

---

## `circuit_breaker`

Safeguards against infinite loops, hangs, and runaway tool calls.

| Key | Default | Description |
|---|---|---|
| `max_tool_calls` | `20` | Hard limit on tool calls per request. |
| `llm_timeout_seconds` | `600` | Timeout for a single LLM API call. |
| `llm_per_attempt_timeout_seconds` | `120` | Timeout for one API attempt within a retry loop. |
| `llm_stream_chunk_timeout_seconds` | `30` | Abort a streaming response when no chunk arrives within this window. |
| `maintenance_timeout_minutes` | `10` | Maximum duration for a nightly maintenance run. |
| `retry_intervals` | `["10s","2m","10m"]` | Backoff intervals for LLM API errors before giving up. |
| `final_retry_interval` | `"30s"` | Retry delay used after the configured backoff intervals are exhausted. |

---

## `logging`

| Key | Default | Description |
|---|---|---|
| `log_dir` | `"./log"` | Directory for log files. |
| `enable_file_log` | `true` | Write logs to rotating files in `log_dir` in addition to stdout. |

---

## `email`

IMAP inbox monitoring and SMTP sending.

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable email integration. |
| `readonly` | `false` | When `true`, the agent can only read emails but cannot send them. |
| `imap_host` | `""` | IMAP server hostname (e.g. `imap.gmail.com`). |
| `imap_port` | `993` | IMAP port. `993` = IMAPS (TLS). |
| `smtp_host` | `""` | SMTP server hostname (e.g. `smtp.gmail.com`). |
| `smtp_port` | `587` | SMTP port. `587` = STARTTLS. Use `465` for implicit TLS. |
| `username` | `""` | Email address / login. |
| `password` | vault-only | App password (not your regular account password). Store via the UI or vault key `email_password`; it is not written to `config.yaml`. |
| `from_address` | `""` | Sender address. Defaults to `username` if empty. |
| `watch_enabled` | `false` | Periodically poll inbox for new emails and wake the agent. |
| `watch_interval_seconds` | `120` | Poll interval in seconds. |
| `watch_folder` | `"INBOX"` | IMAP folder to watch. |
| `relay_cheatsheet_id` | `""` | Optional cheatsheet appended as trusted instructions when the inbox watcher forwards new mail to the agent. |

---

## `agentmail`

AgentMail API inboxes, messages, labels, drafts, attachments, and optional inbound relay.

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the AgentMail integration and expose focused `agentmail_*` tools. Legacy `agentmail` dispatch remains accepted. |
| `readonly` | `false` | When `true`, the agent can list/read AgentMail data but cannot create, update, delete, send, reply, or forward. |
| `api_key` | vault-only | Store via the UI or vault key `agentmail_api_key`; it is not written to `config.yaml`. |
| `inbox_id` | `""` | Primary AgentMail inbox ID used by the UI, relay service, and tool defaults. |
| `auto_create_inbox` | `false` | Reserved for setup flows that create the configured inbox automatically. |
| `username` | `""` | Inbox username to use when creating an inbox. |
| `domain` | `""` | Optional AgentMail domain for inbox creation. |
| `display_name` | `""` | Display name for the inbox. |
| `use_websocket` | `true` | Prefer AgentMail WebSockets for inbound mail relay. |
| `poll_interval_seconds` | `120` | Poll interval used as fallback or when WebSockets are disabled. |
| `relay_to_agent` | `false` | Wake the agent when new messages arrive in `inbox_id`. Disabled in egg mode. |
| `relay_cheatsheet_id` | `""` | Optional cheat sheet whose content is appended as instructions to each relayed new-mail prompt. |
| `allowed_senders` | `[]` | Who may reach the agent through the relay: full addresses or `@domain` entries (that exact domain), compared case-insensitively on the `From` address. With `relay_to_agent` on and the list empty, no mail reaches the agent and the owner gets a quarantine notice per message; with entries, mail from any other sender is ignored (logged by message ID, no notice, no label). The `From` header can be forged: keep the list short and `llm_guardian.scan_emails` on. The security check warns while the relay runs without either. |
| `max_attachment_mb` | `10` | Maximum size for attachments sent through AgentMail tools. |
| `allow_delete` | `false` | Allow deleting provider inboxes, messages and drafts; read-only still blocks every write. |
| `base_url` | `"https://api.agentmail.to"` | Public HTTPS REST API base URL without URL credentials, query or fragment. Redirects stay on the exact configured origin. |
| `websocket_url` | `"wss://ws.agentmail.to/v0"` | AgentMail WebSocket endpoint. |

AgentMail is separate from the legacy IMAP/SMTP `email` integration, so existing `fetch_email` and `send_email` tools keep their current behavior.

---

## `home_assistant`

Smart-home control via the Home Assistant REST API.

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable Home Assistant integration. |
| `readonly` | `false` | When `true`, the agent can only read device states but cannot call services (no toggling devices). |
| `url` | `"http://localhost:8123"` | Home Assistant base URL. |
| `access_token` | vault-only | Long-Lived Access Token (generate in your HA profile). Store via the UI or vault key `home_assistant_access_token`; it is not written to `config.yaml`. |
| `allowed_services` | `[]` | Full `domain.service` allowlist. Empty permits ordinary services; `shell_command`, `python_script`, `script` and `hassio` always require an explicit full entry. Read-only and blocklist take precedence. |
| `blocked_services` | `[]` | Explicit `call_service` denylist, evaluated before `allowed_services`. |

---

## `docker`

Container management via the Docker Engine API.

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable Docker integration. |
| `readonly` | `false` | When `true`, the agent can only list/inspect containers and images but cannot start, stop, create, or remove them. |
| `host` | `""` | Docker socket/host. Empty = auto-detect (`/var/run/docker.sock` on Linux, `npipe:////./pipe/docker_engine` on Windows). |
| `allow_host_access` | `false` | **Security-relevant.** When `true`, agent-driven `docker compose up/create/build` may use host paths outside the workspace, `docker.sock`, devices, privileged mode, host namespaces, `cap_add` and unconfined `security_opt`. Configs written before this key existed load as `true`; fresh installations get `false`. |

See [docker_installation.md](docker_installation.md) and [manuals/en/08-integrations.md#docker-integration](manuals/en/08-integrations.md#docker-integration) for details.

---

## `co_agents`

Parallel sub-agent system — spawn independent LLM workers for complex sub-tasks.

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the co-agent system. |
| `max_concurrent` | `3` | Maximum number of simultaneously running co-agents. |
| `budget_quota_percent` | `25` | Daily budget percentage reserved for co-agents (`0` = disabled). |
| `max_result_bytes` | `100000` | Truncate co-agent results after this many bytes. |
| `queue_when_busy` | `true` | Queue requests when all co-agent slots are busy. |
| `cleanup_interval_minutes` | `10` | Interval for stale co-agent cleanup. |
| `cleanup_max_age_minutes` | `30` | Max age before a finished co-agent entry is removed. |
| `max_context_hints` | `6` | Max context hints passed into co-agent prompts. |
| `max_context_hint_chars` | `180` | Max characters per context hint. |
| `llm.provider` | `""` | Provider ID for co-agents; empty inherits the main LLM provider. |
| `llm.base_url` | `""` | Falls back to main provider `base_url` if empty. |
| `llm.api_key` | `""` | Falls back to main provider `api_key` if empty. |
| `llm.model` | `""` | Falls back to main provider `model` if empty. Recommended: a smaller, faster model. |
| `circuit_breaker.max_tool_calls` | `12` | Tool call limit per co-agent task. |
| `circuit_breaker.timeout_seconds` | `300` | Max runtime per co-agent in seconds. |
| `circuit_breaker.max_tokens` | `0` | Token budget per co-agent task. `0` = unlimited. |
| `retry_policy.max_retries` | `1` | Retries for transient LLM failures. |
| `retry_policy.retry_delay_seconds` | `5` | Delay between co-agent retries. |
| `specialists.*.enabled` | `false` | Enable individual specialist types (`researcher`, `coder`, `designer`, `security`, `writer`). |

See [manuals/en/15-coagents.md](manuals/en/15-coagents.md) for details.

---

## `budget`

Optional daily token cost tracking and enforcement.

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable budget tracking. |
| `daily_limit_usd` | `5` | Daily spending limit in USD. `0` = track only, never block. |
| `enforcement` | `"warn"` | `warn` = log + UI warning only. `partial` = block co-agents, vision, STT when exceeded. `full` = block all LLM calls. |
| `reset_hour` | `0` | Hour (0–23) for daily counter reset. `0` = midnight. |
| `warning_threshold` | `0.8` | Trigger warning at this fraction of `daily_limit_usd` (e.g. `0.8` = 80%). |
| `models` | *(list)* | Per-model cost rates. Each entry: `name`, `input_per_million`, `output_per_million` (USD). |
| `default_cost.input_per_million` | `0.4` | Fallback input cost for models not listed above. |
| `default_cost.output_per_million` | `0.7` | Fallback output cost for models not listed above. |

Daily enforcement is checked before each model request, including retries in an
already running co-agent. `partial` keeps main chat available; an in-flight
response can still spend beyond the limit and is recorded once before the next
request is refused.

---

## `directories`

Override default runtime directory paths. All paths are relative to the working directory (where `aurago` is started from).

| Key | Default |
|---|---|
| `data_dir` | `"./data"` |
| `workspace_dir` | `"./agent_workspace/workdir"` |
| `tools_dir` | `"./agent_workspace/tools"` |
| `prompts_dir` | `"./prompts"` |
| `skills_dir` | `"./agent_workspace/skills"` |
| `agent_skills_dir` | `"./agent_workspace/agent_skills"` |
| `vectordb_dir` | `"./data/vectordb"` |

---

## `rules`

Task rules are Markdown guardrails loaded before matching agent workflows. Built-in defaults live in the binary; user overrides are stored under `prompts/rules/<id>/rule.md`, with optional `prompts/rules/homepage/DESIGN.md` for homepage design guidance. Disk files override embedded defaults and can be restored from the Config UI.

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable automatic task-rule injection based on tool, workflow, and keyword matching. |

Manage rules in **Config → Rules**. Homepage tasks also receive the global homepage `DESIGN.md`; if a homepage project contains its own `DESIGN.md`, AuraGo reads it as design context only.

Keywords match whole words only (a plural or inflection ending such as `s`, `en` or `'s` is accepted after keywords of four or more letters), and URLs and external data such as mail or web content are not searched. A rule is always loaded before the first call of one of its tools, whatever the text says.

---

## `sqlite`

Paths for AuraGo's SQLite databases. Long-term semantic memory is **not** stored here — it lives in `directories.vectordb_dir` (chromem). Back up the vector store separately with `include_vectordb` in backup settings.

| Key | Default | Notes |
|---|---|---|
| `short_term_path` | `"./data/short_term.db"` | Conversation short-term memory |
| `long_term_path` | `"./data/long_term.db"` | **Deprecated** — legacy SQLite LTM; included in backups only when the file still exists |
| `inventory_path` | `"./data/inventory.db"` | SSH device inventory |
| `invasion_path` | `"./data/invasion.db"` | Invasion Control |
| `cheatsheet_path` | `"./data/cheatsheets.db"` | Cheatsheets |
| `image_gallery_path` | `"./data/image_gallery.db"` | Image gallery metadata |
| `remote_control_path` | `"./data/remote_control.db"` | Remote control sessions |
| `media_registry_path` | `"./data/media_registry.db"` | Media registry |
| `homepage_registry_path` | `"./data/homepage_registry.db"` | Homepage projects |
| `game_maker_path` | `"./data/game_maker.db"` | Game Maker projects |
| `detective_path` | `"./data/detective.db"` | Detective research store |
| `cyd_creator_path` | `"./data/cyd_creator.db"` | CYD creator projects |
| `contacts_path` | `"./data/contacts.db"` | Address book |
| `planner_path` | `"./data/planner.db"` | Planner |
| `virtual_desktop_path` | `"./data/virtual_desktop.db"` | Virtual desktop state |
| `virtual_computers_path` | `"./data/virtual_computers.db"` | Virtual computers |
| `site_monitor_path` | `"./data/site_monitor.db"` | Site monitoring |
| `sql_connections_path` | `"./data/sql_connections.db"` | External SQL connection configs |
| `skills_path` | `"./data/skills.db"` | Skills registry |
| `knowledge_graph_path` | `"./data/knowledge_graph.db"` | Knowledge graph |
| `optimization_path` | `"./data/optimization.db"` | Optimizer state |
| `prepared_missions_path` | `"./data/prepared_missions.db"` | Prepared missions |
| `mission_history_path` | `"./data/mission_history.db"` | Mission history |
| `push_path` | `"./data/push.db"` | Push notifications |
| `launchpad_path` | `"./data/launchpad.db"` | Launchpad apps |
| `network_shares_path` | `"./data/network_shares.db"` | Network shares |

Additional SQLite files are backed up as well when they exist. Under `directories.data_dir`: `system_tasks.db`, `galaxa.db`, `desktop_store.db`, `tresor.db`, `forma.db`, `huggingface.db`, `kaggle.db`, `manus.db`, `sip_calls.db`, `docker_manager.db`, `meshcore.db`, `findit.db`, `chibi_sensei.db`, `homedash.db`, `tubewatch.db`, `mailer/mailer.db`, `retrogames/retrogames.db` (the Retro Games index with favorites and history), `personal-radio/radio.db`, `rtl-sdr/receiver.db`, `go2rtc/detections.db` and `bookshelf/catalog.sqlite`. Next to `sqlite.game_maker_path`: `flows.db`, `detective.db` (the legacy Detective store) and `newspaper.db`. The document corpus lives in `directories.vectordb_dir/documents.sqlite`.

---

## `tools`

Enable/disable built-in agent tools and set read-only mode. The core tool set is enabled by default, but several optional tools are disabled by default and must be enabled explicitly — the same applies when the `tools:` section is absent from `config.yaml`.

### `tools.memory`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable core memory tools (`manage_memory`, `query_memory`). |
| `readonly` | `false` | When `true`, the agent can only read memories but cannot add, update, or delete them. |

### `tools.knowledge_graph`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the knowledge graph tool. |
| `readonly` | `false` | When `true`, the agent can only search the graph but cannot add/delete nodes or edges. |

### `tools.secrets_vault`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the secrets vault tool. |
| `readonly` | `false` | When `true`, the agent can only read secrets but cannot store new ones. |

### `tools.scheduler`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the cron scheduler runtime and tool. When `false`, persisted jobs are loaded but not run. |
| `readonly` | `false` | When `true`, active jobs keep running but the agent can only list scheduled jobs and cannot add, remove, enable, or disable them. |

### `tools.notes`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable notes/todo management. |
| `readonly` | `false` | When `true`, the agent can only view notes but cannot create, modify, or delete them. |

### `tools.missions`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable Mission Control. |
| `readonly` | `false` | When `true`, the agent can only view missions but cannot create, modify, delete, or run them. |

### `tools.stop_process`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `stop_process` tool. When disabled, the agent can only list processes. |

### `tools.inventory`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable device inventory queries. |

### `tools.memory_maintenance`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable memory maintenance tools (`archive_memory`, `optimize_memory`). |

### `tools.wol`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the wake-on-LAN tool (sends a magic packet to devices with a MAC address). |

### `tools.web_capture`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `web_capture` tool (screenshot and PDF via headless Chromium). |

### `tools.network_ping`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `network_ping` (ICMP) and port-scanner tools. |

### `tools.network_scan`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `mdns_scan` tool (mDNS/Bonjour local network discovery). |

### `tools.form_automation`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `form_automation` tool (headless browser form fill/submit). Also requires `tools.web_capture`. |

### `tools.upnp_scan`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `upnp_scan` tool (UPnP/SSDP device discovery on the LAN). |

### `tools.contacts`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `address_book` tool (contact management). |

### `tools.planner`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `manage_appointments` and `manage_todos` tools (calendar and task management). |

### `tools.python_secret_injection`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Allow Python tools to request Vault secrets via `vault_keys`. Disabled by default for security. |

### `tools.python_tool_bridge`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Allow Python skills to call native AuraGo tools over the HTTP bridge. |
| `allowed_tools` | `[]` | Whitelist of native tool names skills may call. Empty = none; an explicit whitelist is required. |
| `allowed_sql_connections` | `[]` | SQL connection names allowed for `sql_query` over the bridge. Empty blocks SQL bridge calls. |

### `tools.web_scraper`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `web_scraper` tool (outbound page scraping into the agent context). Enable deliberately. |
| `summary_mode` | `false` | Summarize scraped content with a separate LLM before returning it to the agent. |
| `summary_provider` | `""` | Deprecated compatibility field; helper-owned summaries use `llm.helper_*`. |

### `tools.wikipedia`

| Key | Default | Description |
|---|---|---|
| `summary_mode` | `false` | Summarize Wikipedia content with a separate LLM before returning it to the agent. |
| `summary_provider` | `""` | Deprecated compatibility field; helper-owned summaries use `llm.helper_*`. |

### `tools.ddg_search`

| Key | Default | Description |
|---|---|---|
| `summary_mode` | `false` | Summarize DDG search results with a separate LLM before returning them to the agent. |
| `summary_provider` | `""` | Deprecated compatibility field; helper-owned summaries use `llm.helper_*`. |

### `tools.pdf_extractor`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `pdf_extractor` tool. |
| `summary_mode` | `false` | Summarize extracted PDF text with a separate LLM before returning it to the agent. |
| `summary_provider` | `""` | Deprecated compatibility field; helper-owned summaries use `llm.helper_*`. |

### `tools.document_creator`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `document_creator` tool. |
| `backend` | `"maroto"` | `maroto` (built-in) or `gotenberg` (Docker sidecar). |
| `output_dir` | `"data/documents"` | Directory for generated documents. |
| `allow_remote_resources` | `false` | Allow public resources in supplied HTML/Markdown. Off keeps the input offline unless an admin opts in. |
| `gotenberg.url` | `""` | Gotenberg API URL: native `http://127.0.0.1:3000`, Docker `http://gotenberg:3000`. |
| `gotenberg.timeout` | `120` | Gotenberg request timeout in seconds. |

### `tools.media_conversion`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `media_conversion` tool. |
| `readonly` | `false` | When `true`, conversions may not write files; info stays available. |
| `ffmpeg_path` | `""` | Optional ffmpeg binary path override. |
| `imagemagick_path` | `""` | Optional ImageMagick binary path override. |
| `timeout_seconds` | `120` | Per-conversion timeout in seconds. |

### `tools.send_youtube_video`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Show YouTube links as embedded players in the Web Chat. Disable for privacy-hardened installations. |

### `tools.video_download`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the `video_download` tool (search and info). Download and transcribe stay separately gated. |
| `readonly` | `false` | Hard read-only override: when `true`, download and transcribe are blocked. |
| `allow_download` | `false` | Opt in to downloading video/audio files. |
| `allow_transcribe` | `false` | Opt in to downloading audio and running speech-to-text. |
| `mode` | `"docker"` | `docker` (auto-managed container) or `native` (requires `yt-dlp` on the host). |
| `yt_dlp_path` | `""` | Native mode only: optional `yt-dlp` binary path override; auto-detected when empty. |
| `download_dir` | `"data/downloads"` | Project-local directory for downloaded media. |
| `max_file_size_mb` | `500` | Maximum downloaded file size in MB (`0` = unlimited). |
| `timeout_seconds` | `300` | Per-command timeout in seconds. |
| `default_format` | `"bestvideo[height<=720]+bestaudio/best[height<=720]/best"` | yt-dlp format string. 720p for new installations; a saved `best` stays `best`. |
| `max_search_results` | `10` | Maximum number of search results returned to the agent. |
| `container_image` | `"ghcr.io/jauderho/yt-dlp@sha256:90cd9016efc4451153c8bc35cc7a0d9a8cba0e796818e52f3b4d28b9736ac91c"` | Docker image used in `docker` mode (digest-pinned). |
| `auto_pull` | `true` | Pull the container image automatically when it is missing. |

### `tools.browser_automation`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `browser_automation` tool (stealth browser sidecar). |

### `tools.virtual_desktop`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `virtual_desktop` tool. Also requires `virtual_desktop.allow_agent_control`. |

### `tools.virtual_computers`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `virtual_computers` tool. Also requires `virtual_computers.enabled`. |

### `tools.qr_code`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Agent QR generation and scanning. The desktop dialog is independent. |
| `readonly` | `true` | Permits presets and scanning, blocks `generate` and `batch_generate`. |

### `tools.office_document`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `office_document` tool. Also requires `virtual_desktop.enabled` and `virtual_desktop.allow_agent_control`. |
| `readonly` | `false` | When `true`, only reading is allowed; write, patch and export are blocked. |

### `tools.office_workbook`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable the `office_workbook` tool. Also requires `virtual_desktop.enabled` and `virtual_desktop.allow_agent_control`. |
| `readonly` | `false` | When `true`, only read/evaluate is allowed; write, set_cell, set_range and export are blocked. |

### `tools.skill_manager`

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Enable the Skill Manager Web UI and API. |
| `allow_uploads` | `true` | Allow users to upload new Python skills. |
| `readonly` | `false` | When `true`, skills can be viewed but not changed. |
| `require_scan` | `true` | Require a security scan before a new skill is enabled. |
| `max_upload_size_mb` | `1` | Maximum upload size in MB. |
| `auto_enable_clean` | `false` | Automatically enable skills that pass the security scan. |
| `scan_with_guardian` | `false` | Use the LLM Guardian for code review on upload (opt-in, costs tokens). |
| `skillspector.enabled` | `false` | Optional external NVIDIA SkillSpector CLI scanner. |
| `skillspector.command_path` | `"skillspector"` | Executable name or absolute path. |
| `skillspector.timeout_seconds` | `60` | Per-scan timeout in seconds. |
| `skillspector.max_output_kb` | `512` | Maximum JSON output captured from the scanner. |

### `tools.daemon_skills`

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Enable long-running daemon skill processes (opt-in). |
| `max_concurrent_daemons` | `5` | Maximum number of simultaneous daemon processes. |
| `global_rate_limit_secs` | `60` | Minimum seconds between any two wake-ups. |
| `max_wakeups_per_hour` | `6` | Per-skill circuit breaker threshold. |
| `max_budget_per_hour` | `0.50` | Hourly wake-up cost cap in USD. |

### Tool execution timeouts

| Key | Default | Description |
|---|---|---|
| `tools.python_timeout_seconds` | `30` | Timeout for foreground Python/shell execution. |
| `tools.skill_timeout_seconds` | `120` | Timeout for skill execution. |
| `tools.background_timeout_seconds` | `3600` | Timeout for background Python/shell/tool execution before it is terminated. |

---

## `storymaker`

The Storymaker video studio and its AI author. See the [Storymaker guide](storymaker.md) and [chapter 34](manuals/en/34-storymaker.md).

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Shows the app and answers its API. Off: the app is hidden and the API answers `storymaker_disabled`. |
| `agent.enabled` | `true` | Allows agent jobs from the app and from chat. |
| `agent.provider` | `""` | LLM provider for agent jobs. Empty: the main route with its configured failover. A chosen provider is pinned to the job without failover. |
| `agent.model` | `""` | Model for agent jobs. Empty: the model of the provider. |
| `agent.job_timeout_seconds` | `1800` | A job that runs longer stops, and its valid scenes stay (120–7200). |
| `agent.max_length_seconds` | `180` | A longer request is shortened to this length (15–3600). |
| `agent.max_daily_jobs` | `10` | New films and revisions from the app and chat, plus exports from chat, per day (1–1000). |
| `render.timeout_seconds` | `3600` | An export that runs longer is stopped (60–14400). |
| `render.max_duration_seconds` | `900` | The longest video that can be exported (10–3600). |
| `render.browser_path` | `""` | Absolute path of Chrome or Chromium. Empty: the browser installed on the system, else a pinned download. |
| `render.transport` | `""` | How frames reach FFmpeg (`png`, `webp`, `raw`, `screenshot`). Empty is the measured default. |
| `narration.max_daily_chars` | `100000` | Legacy, no effect: Storymaker narration uses only the local Phonon voice. Still accepted in `config.yaml`, not shown on the config page. |
| `narration.max_job_chars` | `20000` | Legacy, no effect: Storymaker narration uses only the local Phonon voice. Still accepted in `config.yaml`, not shown on the config page. |

---

## `chibi_sensei`

The Chibi Sensei training studio: dataset studio, training runs on Kaggle and a local test chat for the trained models. Generation and cleaning call the configured generator route; training needs the Kaggle integration and the `training` settings; the test chat runs llama.cpp on this server (`runtime`). See [Chibi Sensei](chibi-sensei.md#training-on-kaggle) and [The local test runtime](chibi-sensei.md#the-local-test-runtime).

| Key | Default | Description |
|---|---|---|
| `enabled` | `true` | Off: the app is hidden and the API answers `chibi_disabled`. |
| `storage.max_gb` | `20` | 1–500. |
| `dataset.max_rows` | `50000` | 1000–50000. |
| `import.max_rows` | `20000` | 100–50000. |
| `import.max_file_mb` | `50` | 1–500. |
| `generator.provider` | `""` | Empty: main route. |
| `generator.model` | `""` | Empty: the provider's model. |
| `generator.max_rows_per_job` | `500` | 10–5000. |
| `generator.max_daily_rows` | `5000` | 100–100000; cleaning counts its rows too. |
| `training.machine_shape` | `NvidiaTeslaT4` | Kaggle GPU for training runs: `NvidiaTeslaT4` or `NvidiaL4`. It must also be listed in `kaggle.allowed_machine_shapes`. Any other value is rejected when you save. |
| `training.delete_remote_after_run` | `true` | After a run, delete the uploaded dataset and the notebook on Kaggle. Needs `kaggle.allow_delete`; without it they stay on Kaggle and the run lists them. |
| `runtime.enabled` | `true` | Local test chat on or off. Nothing is downloaded until an administrator confirms the install in the Test step; see [The local test runtime](chibi-sensei.md#the-local-test-runtime). |
| `runtime.backend` | `auto` | `auto`, `cpu`, `vulkan` or `cuda`. `auto` takes Metal on Apple silicon, else CUDA, else Vulkan, else the processor. |
| `runtime.idle_minutes` | `10` | 1–120. A test model that nobody used for this long is stopped. |
| `runtime.context_size` | `4096` | 1024–32768. Tokens one test chat can hold. |

---

## `findit`

Inventory of parts, equipment and storage locations. See [FindIt](findit.md).

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Shows the app and answers its API. |
| `agent_access` | `false` | Offers the read-only `findit` tool to the agent. |
| `readonly` | `false` | The app may be used for lookups only; writes and imports are refused. |

---

## `kaggle`

Kaggle workspace and notebook IDE. See [Kaggle](kaggle.md).

| Key | Default | Description |
|---|---|---|
| `enabled` | `false` | Shows the app and answers its API. |
| `read_only` | `true` | When `true`, every write operation stays blocked. |
| `auth_mode` | `token` | `token` or an explicitly selected legacy mode. |
| `allow_download` | `false` | Download datasets, models and competition files. |
| `allow_create` | `false` | Create datasets, models and notebooks. |
| `allow_update` | `false` | Update existing datasets, models and notebook versions. |
| `allow_publish` | `false` | Publish private versions publicly. |
| `allow_delete` | `false` | Delete datasets and models. |
| `allow_submit` | `false` | Submit files or notebook versions to a competition. |
| `allow_remote_execute` | `false` | Run notebooks on Kaggle instead of local Python. |
| `allow_gpu` | `false` | Request GPU accelerators for remote runs. |
| `allow_tpu` | `false` | Request TPU accelerators for remote runs. |
| `allow_internet` | `false` | Allow internet access from remote notebooks. |
| `allowed_owners` | `[]` | Your own account is always allowed; further accounts require an explicit entry. |
| `allowed_machine_shapes` | `[]` | Machine shapes a notebook run may request: `NvidiaTeslaT4`, `NvidiaL4`. A run that names one also needs `allow_gpu` and a GPU run. Unknown names are dropped when the configuration loads. |

---

# Kosten und LLM-Auswahl

Dieser Abschnitt gibt einen Überblick über die Kostenstruktur beim Betrieb von AuraGo und hilft bei der Auswahl der passenden LLM-Provider und Modelle.

## LLM-Auswahl: Was ist wichtig?

Bei der Auswahl eines LLMs für AuraGo sollten folgende Faktoren berücksichtigt werden:

| Faktor | Bedeutung |
|--------|-----------|
| **Kontextfenster** | Größere Kontextfenster (128K+ Token) ermöglichen längere Gespräche und komplexere Aufgaben ohne Speicherverlust. |
| **Tool-Calling-Fähigkeit** | Das Modell sollte zuverlässig Funktionsaufrufe (Tools) generieren können. Flash-Modelle mit Funktionsaufruf-Unterstützung sind oft ausreichend. |
| **Geschwindigkeit** | Für Echtzeit-Interaktionen sind schnelle Modelle (Flash, Lite) besser geeignet. |
| **Kosten** | Die Kosten pro 1 Million Token variieren stark zwischen kostenlosen, günstigen und Premium-Modellen. |
| **Verfügbarkeit** | Einige Modelle haben Rate-Limits oder sind nur zu bestimmten Zeiten verfügbar. |

### Empfohlene Modellkategorien

- **Haupt-Agent**: Ein mittelgroßes Modell mit gutem Preis-Leistungs-Verhältnis (z.B. Gemini Flash, MiniMax)
- **Co-Agenten (Sub-Agenten)**: Kleinere, schnelle und besonders preiswerte Modelle, da hier die Token-Menge schnell summiert
- **Vision**: Ein multimodales Modell mit Bildverständnis (z.B. Gemini Flash mit Vision)
- **Whisper (STT)**: Ein schnelles Modell für Sprach-zu-Text (Flash-Kategorie)

---

## OpenRouter: Kostenlos experimentieren

**OpenRouter** (openrouter.ai) ist ein universeller API-Gateway, der Zugriff auf über 200 LLMs verschiedener Anbieter bietet.

### Vorteile für Einsteiger

| Feature | Beschreibung |
|---------|--------------|
| **Gratis-Modelle** | OpenRouter bietet eine Vielzahl von `:free`-Modellen, die **komplett kostenlos** nutzbar sind |
| **Keine Kreditkarte** | Für die kostenlosen Modelle ist keine Zahlungsmethode erforderlich |
| **Breite Auswahl** | Experimentieren Sie mit verschiedenen Modellen, ohne bei jedem Anbieter ein Konto erstellen zu müssen |
| **Fallback** | Automatisches Routing zu alternativen Modellen bei Ausfällen |

### Kostenlose Modelle für den Start

Für erste Experimente eignen sich folgende `:free`-Modelle:

```yaml
# config.yaml - Beispiel für kostenlose OpenRouter-Modelle
llm:
  provider: openrouter
  base_url: "https://openrouter.ai/api/v1"
  # Set the provider key through Setup or Config into the encrypted Vault.
  model: "arcee-ai/trinity-large-preview:free"  # Standard: kostenlos, gute Tool-Ausführung

# Alternative kostenlose Optionen:
# model: "google/gemini-2.0-flash-exp:free"     # Schnell, gutes Kontextfenster
# model: "meta-llama/llama-3.3-70b-instruct:free" # Open-Source-Modell
```

> **Hinweis**: Kostenlose Modelle haben oft Rate-Limits (z.B. 20 Anfragen/Minute). Für produktiven Einsatz sollten Sie auf bezahlte Modelle umsteigen.

---

## MiniMax: Preiswerter Betrieb

**MiniMax** (minimaxi.com) bietet einige der **preiswertesten Token-Pläne** auf dem Markt und ist ideal für kostensensiblen Dauerbetrieb.

### Preisvorteile

| Aspekt | Details |
|--------|---------|
| **Token-Preise** | Extrem niedrige Kosten pro 1M Token – oft um die 0,10–0,30 $ |
| **Günstige Co-Agenten** | Besonders für Sub-Agenten geeignet, da hier viele parallele Anfragen entstehen |
| **Gute Leistung** | Die MiniMax-Modelle bieten solide Qualität für Tool-Calling und Textgenerierung |

### Konfiguration für MiniMax

```yaml
# config.yaml - Beispiel für MiniMax als Haupt-Provider
providers:
  - id: minimax
    type: minimax
    name: "MiniMax"
    base_url: "https://api.minimax.io/v1"      # China: https://api.minimaxi.com/v1
    # Set the provider key through Config into the encrypted Vault.
    model: "MiniMax-M2.7"

llm:
  provider: minimax

# Co-Agenten mit MiniMax (besonders preiswert)
co_agents:
  enabled: true
  max_concurrent: 3
  llm:
    provider: minimax
    model: "MiniMax-M2.7-highspeed"  # Optional schnelleres Modell für parallele Aufgaben
```

> **Empfehlung**: MiniMax eignet sich besonders für den Co-Agenten-Betrieb, da hier die Token-Kosten durch parallele Ausführung schnell summieren können.

---

## Sub-Agenten (Co-Agenten): Anforderungen

Die **Co-Agenten** sind parallele Sub-Agenten, die komplexe Aufgaben in kleinere Teilaufgaben aufteilen. Sie haben spezifische Anforderungen:

### Grobe Anforderungen an Co-Agenten-LLMs

| Anforderung | Begründung |
|-------------|------------|
| **Niedrige Latenz** | Co-Agenten laufen oft parallel – langsame Modelle blockieren den Gesamtfortschritt |
| **Kostengünstig** | Bei 3+ parallelen Agenten summieren sich Token-Kosten schnell |
| **Tool-Calling** | Muss zuverlässig Tools aufrufen können, aber nicht perfekt |
| **Kleines Kontextfenster ausreichend** | Co-Agenten bearbeiten meist spezifische, begrenzte Teilaufgaben |
| **Rate-Limit-tolerant** | Viele parallele Anfragen erfordern gute Rate-Limits oder günstige Preise |

### Empfohlene Strategie

1. **Haupt-Agent**: Qualitativ hochwertiges Modell mit großem Kontextfenster (z.B. Gemini Flash, GPT-4o-mini)
2. **Co-Agenten**: Preiswerte, schnelle Modelle (z.B. MiniMax, kleinere OpenRouter-Modelle)
3. **Vision/STT**: Dedizierte, schnelle Flash-Modelle

### Beispiel: Optimierte Kostenstruktur

```yaml
# Haupt-Agent: Qualität
llm:
  provider: openrouter
  base_url: "https://openrouter.ai/api/v1"
  # Credentials come from the selected provider's encrypted Vault entry.
  model: "google/gemini-2.0-flash-001"

# Co-Agenten: Preiswert & schnell
co_agents:
  enabled: true
  max_concurrent: 3
  llm:
    provider: openrouter
    base_url: "https://openrouter.ai/api/v1"
    # Credentials come from the selected provider's encrypted Vault entry.
    model: "google/gemini-2.0-flash-lite-preview-06-17"  # Günstiger Flash-Variante

# Vision: Schnelles Bildverständnis
vision:
  provider: openrouter
  base_url: "https://openrouter.ai/api/v1"
  # Credentials come from the selected provider's encrypted Vault entry.
  model: "google/gemini-2.0-flash-lite-preview-09-2025"
```

---

## Budget-Tracking aktivieren

AuraGo bietet integriertes Budget-Tracking, um die Kosten im Blick zu behalten:

```yaml
budget:
  enabled: true
  daily_limit_usd: 2.00        # Tägliches Limit in USD
  enforcement: warn            # warn = nur Warnung, partial = Co-Agenten blockieren, full = alle LLM-Calls blockieren
  reset_hour: 0                # Reset um Mitternacht
  warning_threshold: 0.8       # Warnung bei 80% des Limits
  models:
    - name: "google/gemini-2.0-flash-001"
      input_per_million: 0.075   # $0,075 pro 1M Input-Token
      output_per_million: 0.30   # $0,30 pro 1M Output-Token
    - name: "MiniMax-Text-01"
      input_per_million: 0.10
      output_per_million: 0.10
```

Mit dieser Konfiguration behalten Sie die Kontrolle über Ihre LLM-Kosten und können das System entsprechend Ihrem Budget optimieren.


---

## `guardian` — PromptSec / Prompt Injection Defense

AuraGo uses the local `promptsec` Go library as the first line of defense against prompt injection. All guards run in-process without external API calls unless LLM-as-Judge escalation is enabled.

```yaml
guardian:
  max_scan_bytes: 16384
  scan_edge_bytes: 6144
  promptsec:
    preset: strict
    sanitizer:
      normalize: true
      dehomoglyph: true
      decode: true
    embedding:
      enabled: false
      threshold: 0.75
    policy: ""                       # "", "rag", "support", "coding", "translation", "custom"
    custom_policy:
      disallowed_tasks: []
    taint:
      enabled: false
      default_level: untrusted
    llm_judge:
      enabled: false
      mode: uncertain
      timeout_secs: 2
      policy: ""
    use_sanitized_output: false
```

| Key | Default | Description |
|---|---|---|
| `max_scan_bytes` | `16384` | Maximum bytes scanned by the regex/heuristic guard before windowing. |
| `scan_edge_bytes` | `6144` | Bytes kept from start and end when windowing large inputs. |
| `promptsec.preset` | `"strict"` | Heuristic preset: `strict`, `moderate`, `lenient`. |
| `promptsec.sanitizer.normalize` | `true` | Strip zero-width/invisible Unicode characters. |
| `promptsec.sanitizer.dehomoglyph` | `true` | Replace confusable/homoglyph characters (e.g. Cyrillic look-alikes). |
| `promptsec.sanitizer.decode` | `true` | Decode base64/hex-obfuscated payloads before scanning. |
| `promptsec.embedding.enabled` | `false` | Enable local cosine-similarity classifier against known attack vectors. |
| `promptsec.embedding.threshold` | `0.75` | Similarity threshold for the embedding guard (0.0–1.0). Character n-gram similarity, not a danger probability. |
| `promptsec.policy` | `""` | Context-aware policy: `rag`, `support`, `coding`, `translation`, `custom`. |
| `promptsec.custom_policy.disallowed_tasks` | `[]` | Tasks blocked when `policy: custom`. |
| `promptsec.taint.enabled` | `false` | Track data provenance/trust levels through the pipeline. |
| `promptsec.taint.default_level` | `"untrusted"` | Default trust level: `untrusted`, `suspicious`, `trusted`. |
| `promptsec.llm_judge.enabled` | `false` | Escalate uncertain/policy detections to the LLM Guardian. |
| `promptsec.llm_judge.mode` | `"uncertain"` | When to call the judge: `uncertain`, `always`, `threat_detected`, `no_threat`. |
| `promptsec.llm_judge.timeout_secs` | `2` | Maximum wait time for the judge LLM. |
| `promptsec.llm_judge.policy` | `""` | Optional app-specific policy text for the judge. |
| `promptsec.use_sanitized_output` | `false` | Forward the sanitized promptsec output to the agent/LLM. |

Legacy `spotlight`, `canary`, and `structure` values in existing YAML files are accepted, reported in the Configuration Migration notice, and removed while loading or saving. The config API rejects attempts to enable them again. Sanitized output is forwarded only when `use_sanitized_output` is explicitly enabled; LLM Guardian document and email scans remain separate opt-in settings.

> **Recommendation:** Keep `sanitizer` enabled (default). Enable `embedding` or `llm_judge` only when you need stronger detection and accept the small latency/cost trade-off.
