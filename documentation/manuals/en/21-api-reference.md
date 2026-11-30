# Chapter 21: REST API Reference

<p align="center">
  <a href="../images/manual-tools.webp"><img src="../images/manual-tools.webp" width="400" alt="AuraGo gopher in front of the toolbox"></a>
</p>

JSON, admin auth where it hurts, SSE at `GET /events`. No public chat `/ws`. Default origin: `http://localhost:8088`.

> Updated: 8 November 2026. Routes are what the server registers, not a wish list.

---

## Table of Contents

First things first: [Authentication](#authentication). Ten domain groups, one section per endpoint:

| Group | Endpoints |
|---------|------------|
| [Chat & Agent APIs](#chat--agent-apis) | [Chat](#chat-api), [Skills](#skills-api), [Agent Skills](#agent-skills-api), [Daemon Skills](#daemon-skills-api), [Agent Questions](#agent-questions-api), [Helper LLM](#helper-llm-api), [Planner](#planner-api), [Sandbox](#sandbox-api), [A2A](#a2a-protocol-api) |
| [LLM & Provider APIs](#llm--provider-apis) | [Provider](#provider-api), [Ollama](#ollama-api), [OpenRouter](#openrouter-api), [Local LLM](#local-llm-api), [Security Proxy](#security-proxy-api), [Embeddings](#embeddings-api) |
| [Memory & Knowledge APIs](#memory--knowledge-apis) | [Memory](#memory-api), [Knowledge](#knowledge-api), [Knowledge Graph](#knowledge-graph-api), [Cheat Sheets](#cheat-sheets-api), [Indexing](#indexing-api), [SQL Connections](#sql-connections-api), [Local Wikipedia](#local-wikipedia-api) |
| [Missions & Automation APIs](#missions--automation-apis) | [Mission Control](#mission-control-api), [Invasion Control](#invasion-control-api), [Cron](#cron-api), [Background Tasks](#background-tasks-api), [Webhook](#webhook-api) |
| [People & Organization](#people--organization) | [People](#people-api), [Contacts](#contacts-api), [Appointments](#appointments-api), [Todos](#todos-api), [Preferences](#preferences-api), [Space Agent](#space-agent-api), [Warnings](#warnings-api) |
| [Media & Creativity](#media--creativity) | [Upload](#upload-api), [Pixel Image Editor](#pixel-image-editor-api), [Music Generation](#music-generation-api), [Video Generation](#video-generation-api), [Document Creator](#document-creator-api), [Game Maker](#game-maker-api), [Newspaper](#newspaper-api), [Detective](#detective-api), [Personal Radio](#personal-radio-api), [Radio Browser](#radio-browser-api), [RTL-SDR](#rtl-sdr-api), [Noisemaker](#noisemaker-api), [Storymaker](#storymaker-api), [ECalc](#ecalc-api), [Chibi Sensei](#chibi-sensei-api), [Kaggle](#kaggle-api) |
| [Devices & Messengers](#devices--messengers) | [Device](#device-api-device-registry), [3D Printer](#3d-printer-api), [Bluetooth](#bluetooth-api), [go2rtc](#go2rtc-api), [CYD](#cheap-yellow-display-api), [MeshCore](#meshcore-api), [Native SIP](#native-sip-api), [Realtime Speech](#realtime-speech-api), [Speech Lab](#speech-lab-api), [AgentMail](#agentmail-api), [Notification](#notification-api), [Push (PWA)](#push-api-pwa), [here.now](#herenow-api), [Manus](#manus-api), [OmniRoute](#omniroute-api) |
| [Configuration & Security](#configuration--security) | [Config](#config-api), [Config Rules](#config-rules-api), [Vault](#vault-api), [Credentials](#credentials-api), [Token](#token-api), [Security](#security-api), [Personality](#personality-api), [Budget](#budget-api), [i18n](#i18n-api), [Setup](#setup-api), [Update](#update-api) |
| [System & Operations](#system--operations) | [Dashboard](#dashboard-api), [Container](#container-api), [Backup](#backup-api), [Network Shares](#network-shares-api), [System](#system-api), [Health Check](#health-check), [SSE Events](#sse-events), [Operational Issues](#operational-issues-api) |
| [Desktop & Workspaces](#desktop--workspaces) | [Desktop](#desktop-api), [Desktop Workspace](#desktop-workspace-api), [Desktop Log](#desktop-log-api), [Launchpad](#launchpad-api), [Tresor](#tresor-api), [Virtual Computers](#virtual-computers-api), [System World](#system-world-api), [EvoMap](#evomap-api), [FindIt](#findit-api), [Homepage Design Templates](#homepage-design-templates-api) |
| **Wrap-up** | [Error Handling](#error-handling), [Related Links](#related-links) |

---

## Authentication

### Check Auth Status
```http
GET /api/auth/status
```

**Response:**
```json
{
  "enabled": true,
  "password_set": true,
  "totp_enabled": false,
  "authenticated": true
}
```

### Set Password
```http
POST /api/auth/password
Content-Type: application/json

{
  "new_password": "new-secret",
  "current_password": "old-secret",
  "current_totp_code": "123456"
}
```

Sets or changes the login password. Without a session only the first password is accepted (no password set yet; during the lockdown the `X-Setup-Token` bootstrap header is also required). Changing an existing password requires an active browser session, `current_password` and, while TOTP is active, `current_totp_code`. Failed attempts count toward the login lockout (`auth.max_login_attempts`, `auth.lockout_minutes`). The change rotates the session secret and signs out every browser session.

Errors: `403` with `code` `current_password_required` or `current_totp_required`, `401` `invalid_credentials`, `429` `too_many_attempts`.

### TOTP Setup
```http
GET /api/auth/totp/setup
```

Generates a new TOTP secret and returns the `otpauth` URI. Requires authentication. Does not activate 2FA until confirmed.

### TOTP Confirm
```http
POST /api/auth/totp/confirm
Content-Type: application/json

{
  "secret": "BASE32SECRET",
  "code": "123456",
  "current_password": "secret",
  "current_totp_code": "654321"
}
```

Verifies the first code of the new secret and activates two-factor authentication. Requires an active session and `current_password`; when TOTP is already active, `current_totp_code` from the current authenticator is required as well. Without a configured password the endpoint answers `409`.

### Disable TOTP
```http
DELETE /api/auth/totp
Content-Type: application/json

{
  "current_password": "secret",
  "current_totp_code": "123456"
}
```

Disables TOTP authentication. Requires an active session, `current_password` and `current_totp_code`.

### Login
```http
POST /auth/login
Content-Type: application/x-www-form-urlencoded

password=secret&totp_code=123456
```

**Response:**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

### Logout
```http
POST /api/auth/logout
```

---

## Chat & Agent APIs

Conversation, skills, questions, planning, and sandbox execution.

### Chat API

#### Chat Completion (OpenAI-Compatible)
```http
POST /v1/chat/completions
Content-Type: application/json

{
  "messages": [
    {"role": "user", "content": "Hello AuraGo!"}
  ],
  "stream": true
}
```

**Response:**
```json
{
  "id": "chatcmpl-123",
  "object": "chat.completion",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "Hello! How can I help you?"
      },
      "finish_reason": "stop"
    }
  ]
}
```

#### Get Chat History
```http
GET /history
```

**Response:**
```json
[
  {
    "id": "msg-123",
    "role": "user",
    "content": "Hello!",
    "timestamp": "2026-03-28T10:00:00Z"
  }
]
```

#### Clear Chat History
```http
DELETE /clear
```

#### Interrupt Current Action
```http
POST /api/admin/stop
```

#### List Chat Sessions
```http
GET /api/chat/sessions
```

Returns recent chat sessions from short-term memory.

#### Create Chat Session
```http
POST /api/chat/sessions
```

Creates a new chat session and returns its metadata.

#### Get Chat Session
```http
GET /api/chat/sessions/{id}
```

Returns session metadata and visible messages for the session.

#### Delete Chat Session
```http
DELETE /api/chat/sessions/{id}
```

### Skills API

#### List Skills
```http
GET /api/skills
```

**Response:**
```json
{
  "skills": []
}
```

#### Create Skill
```http
POST /api/skills
Content-Type: application/json

{
  "name": "My Skill",
  "description": "Description",
  "code": "..."
}
```

**Response:**
```json
{
  "id": "skill-123",
  "success": true
}
```

#### Manage Skill
```http
GET /api/skills/{id}
PUT /api/skills/{id}
DELETE /api/skills/{id}
```

#### Test Skill
```http
POST /api/skills/{id}/test
```

#### Verify Skill
```http
POST /api/skills/{id}/verify
```

#### Export Skill
```http
GET /api/skills/{id}/export
```

#### Skill Versions
```http
GET /api/skills/{id}/versions
```

#### Skill Audit
```http
GET /api/skills/{id}/audit
```

#### Templates
```http
GET /api/skills/templates
POST /api/skills/templates
```

#### Import Skill
```http
POST /api/skills/import
Content-Type: multipart/form-data
```

#### Generate Skill Draft
```http
POST /api/skills/generate
Content-Type: application/json

{
  "description": "A skill that analyzes files"
}
```

#### Skill Statistics
```http
GET /api/skills/stats
```

#### Get Skill Manual
```http
GET /api/skills/{id}/documentation
```

**Response:**
```json
{
  "status": "ok",
  "skill_id": "user_my_skill_1714123456789",
  "has_documentation": true,
  "content": "# my_skill\n\nDoes useful things.\n"
}
```

Returns `has_documentation: false` and `content: ""` when no manual exists.
Returns `404` if the skill ID is not found.

#### Create / Replace Skill Manual
```http
PUT /api/skills/{id}/documentation
Content-Type: application/json

{
  "content": "# my_skill\n\nMarkdown content here.\n"
}
```

**Response:**
```json
{ "status": "saved" }
```

| Status | Meaning |
|--------|---------|
| `200`  | Manual saved |
| `400`  | Skill ID missing or content invalid |
| `403`  | Skill Manager is in read-only mode |
| `413`  | Content exceeds 64 KB limit |

Sending an empty `content` value deletes the existing manual.

#### Delete Skill Manual
```http
DELETE /api/skills/{id}/documentation
```

**Response:**
```json
{ "status": "deleted" }
```

Returns `403` if the Skill Manager is in read-only mode. Deleting a non-existent manual is a no-op.

#### Upload Skill Manual File
```http
POST /api/skills/{id}/documentation/upload
Content-Type: multipart/form-data

file=<binary>  (field name: "file")
```

Accepts `.md`, `.markdown`, and `.txt` files. Maximum size: 64 KB.

**Response:**
```json
{ "status": "uploaded" }
```

| Status | Meaning |
|--------|---------|
| `200`  | File stored |
| `400`  | Wrong file extension |
| `403`  | Read-only mode or uploads disabled (`allow_uploads: false`) |
| `413`  | File exceeds 64 KB limit |

#### Daemon Skill Settings
```http
GET /api/skills/{id}/daemon
PUT /api/skills/{id}/daemon
```

Reads or updates daemon-specific manifest settings (`wake_agent`, `trigger_mission_id`, `cheatsheet_id`) for daemon skills.

### Agent Skills API

Agent Skills are filesystem-based skills managed separately from the classic Skill Manager.

#### List Agent Skills
```http
GET /api/agent-skills
GET /api/agent-skills?enabled=true&search=keyword
```

#### Create Agent Skill
```http
POST /api/agent-skills
Content-Type: application/json

{
  "name": "my_skill",
  "description": "Does useful things",
  "body": "# SKILL.md content"
}
```

#### Import Agent Skill
```http
POST /api/agent-skills/import
Content-Type: multipart/form-data
```

#### Manage Agent Skill
```http
GET /api/agent-skills/{id}
GET /api/agent-skills/{id}?content=true
PUT /api/agent-skills/{id}
DELETE /api/agent-skills/{id}
```

#### Verify / Approve / Test
```http
POST /api/agent-skills/{id}/verify
POST /api/agent-skills/{id}/approve-warning
POST /api/agent-skills/{id}/test
```

#### Agent Skill Files
```http
GET /api/agent-skills/{id}/files?path=scripts/run.py
PUT /api/agent-skills/{id}/files
POST /api/agent-skills/{id}/files
```

### Daemon Skills API

Long-running daemon skills supervised by the daemon subsystem.

#### List Daemons
```http
GET /api/daemons
```

#### Refresh Daemon List
```http
POST /api/daemons/refresh
```

Rescans skills from disk and reconciles running daemons.

#### Daemon Status / Actions
```http
GET /api/daemons/{id}
POST /api/daemons/{id}/start
POST /api/daemons/{id}/stop
POST /api/daemons/{id}/reenable
```

### Agent Questions API

Interactive question prompts shown in the Web UI while the agent waits for user input.

#### Question Status
```http
GET /api/agent/question-status?session=default
```

Returns `{"status":"none"}` or `{"status":"pending","question":{...}}`.

#### Submit Answer
```http
POST /api/agent/question-response
Content-Type: application/json

{
  "session_id": "default",
  "selected_value": "option_a",
  "free_text": ""
}
```

### Helper LLM API

#### Stats
```http
GET /api/debug/helper-llm/stats
GET /api/dashboard/helper-llm
```

### Planner API

#### List Plans
```http
GET /api/plans
```

**Response:**
```json
{
  "plans": []
}
```

#### Get Active Plan
```http
GET /api/plans/active
```

#### Manage Plan
```http
GET /api/plans/{id}
PUT /api/plans/{id}
DELETE /api/plans/{id}
```

### Sandbox API

#### Sandbox Status
```http
GET /api/sandbox/status
```

#### Shell Sandbox Status
```http
GET /api/sandbox/shell-status
```

### A2A Protocol API

#### A2A Status
```http
GET /api/a2a/status
```

#### Remote Agents
```http
GET /api/a2a/remote-agents
POST /api/a2a/remote-agents
PUT /api/a2a/remote-agents/{id}
DELETE /api/a2a/remote-agents/{id}
```

#### Agent Card
```http
GET /api/a2a/card
```

#### A2A Test
```http
POST /api/a2a/test
```

---

## LLM & Provider APIs

Model wiring, failover, and embeddings.

### Provider API

#### List Providers
```http
GET /api/providers
```

Reads return an array and an opaque quoted `ETag`. Save that revision and send
it as `If-Match` for both writes below:

```http
PUT /api/providers
If-Match: "<revision>"

POST /api/providers/pricing?id=main
If-Match: "<revision>"
```

Successful writes return the new revision. Missing revisions return **428**;
stale revisions return **412**. Provider removal with saved references returns
**409**, `provider_in_use`, and all references, including disabled features.
Any `providers` field on `PUT /api/config` returns **400**,
`provider_use_api_providers`, before any mutation. AgoDesk list/get and writes
use the same `revision`; force cannot bypass reference protection.

#### Pricing, passive diagnostics and explicit tests

```http
GET /api/providers/pricing?id=main
GET /api/providers/status
POST /api/providers/test
Content-Type: application/json

{"provider_id":"main","probe_kind":"metadata"}
```

Status is authenticated and never probes providers. Test kind defaults to
`metadata`; `generation` is explicit, potentially paid and booked through the
budget path. Tests accept no endpoint/credential overrides, use saved settings,
last at most 20 seconds and allow one concurrent test per provider. Unsupported
metadata does not trigger generation. A stale result does not confirm a newer
revision. Secrets stay in the Vault; a credential mask only keeps an existing
valid value and an empty field clears it.

See [Provider management](../../provider-management.md) for bootstrap, conflicts
and the full compatibility contract.

### Ollama API

#### List Models
```http
GET /api/ollama/models
```

#### Managed Ollama Status
```http
GET /api/ollama/managed/status
```

Returns the managed Docker container state, detected runtime, model volume status, GPU availability where detectable, and configured default models.

#### Recreate Managed Ollama
```http
POST /api/ollama/managed/recreate
```

Recreates the managed `aurago_ollama_managed` container after configuration changes.

### OpenRouter API

#### OpenRouter Models
```http
GET /api/openrouter/models
```

### Local LLM API

All Local LLM endpoints are administrator-only and return sanitized status.

```http
GET  /api/local-llm/status
POST /api/local-llm/probe
POST /api/local-llm/install
POST /api/local-llm/action
POST /api/local-llm/role
POST /api/local-llm/acknowledgement
```

The `action` endpoint handles lifecycle actions such as `start`, `stop`,
`recreate`, and `smoke_test`. Experimental hardware operations require the
current hardware-fingerprint acknowledgement.

### Security Proxy API

#### Proxy Lifecycle
```http
GET /api/proxy/status
POST /api/proxy/start
POST /api/proxy/stop
POST /api/proxy/destroy
POST /api/proxy/reload
GET /api/proxy/logs
```

The Security Proxy API controls the managed Caddy protection layer in front of AuraGo: TLS termination, rate limiting, IP filtering and Basic Auth. Geo-blocking is not implemented yet.

### Embeddings API

#### Reset Embeddings
```http
POST /api/embeddings/reset
```

---

## Memory & Knowledge APIs

Memory, knowledge graph, indexing, and external data sources.

### Memory API

#### Archive Memory
```http
POST /api/memory/archive
Content-Type: application/json

{
  "session_id": "default",
  "before_message_id": 123
}
```

**Response:**
```json
{
  "success": true,
  "archived": 5
}
```

#### Memory Activity Overview
```http
GET /api/memory/activity-overview
```

### Knowledge API

#### Knowledge Files
```http
GET /api/knowledge
POST /api/knowledge/upload
Content-Type: multipart/form-data
```

#### Manage Knowledge File
```http
GET /api/knowledge/{id}
DELETE /api/knowledge/{id}
```

### Knowledge Graph API

#### Nodes
```http
GET /api/knowledge-graph/nodes
POST /api/knowledge-graph/nodes
```

#### Edges
```http
GET /api/knowledge-graph/edges
POST /api/knowledge-graph/edges
```

#### Node Detail
```http
GET /api/knowledge-graph/node/{id}
POST /api/knowledge-graph/node/protect
```

#### Edge Mutate
```http
POST /api/knowledge-graph/edge
```

#### Search / Stats / Quality
```http
GET /api/knowledge-graph/search
GET /api/knowledge-graph/stats
GET /api/knowledge-graph/quality
GET /api/knowledge-graph/important
```

`/api/knowledge-graph/quality` reports isolated nodes, untyped nodes, and likely duplicate candidates. `POST /api/knowledge-graph/node/protect` marks important nodes as protected so automated cleanup does not remove them accidentally.

`/api/knowledge-graph/search?q=` returns `nodes` and `edges`. When part of the search failed, the response adds `incomplete: true`; when the graph could not be searched at all, it answers `503` with an `error` field instead of an empty result.

#### File Sync Debugging
```http
GET /api/debug/kg-file-sync-stats
GET /api/debug/kg-orphans
GET /api/debug/file-sync-status
GET /api/debug/file-sync-last-run
GET /api/debug/kg-file-entities
GET /api/debug/kg-node-sources
POST /api/debug/kg-file-sync-cleanup
```

These endpoints inspect and maintain the background File KG Sync service that extracts entities and relationships from indexed files into the Knowledge Graph.

### Cheat Sheets API

#### Cheat Sheets
```http
GET /api/cheatsheets
POST /api/cheatsheets
```

**Response:**
```json
{
  "cheatsheets": []
}
```

#### Manage Cheat Sheet
```http
GET /api/cheatsheets/{id}
PUT /api/cheatsheets/{id}
DELETE /api/cheatsheets/{id}
```

### Indexing API

#### Indexing Status
```http
GET /api/indexing/status
```

#### Rescan
```http
POST /api/indexing/rescan
```

#### Manage Directories
```http
GET /api/indexing/directories
POST /api/indexing/directories
```

### SQL Connections API

#### List Connections
```http
GET /api/sql-connections
```

#### Create Connection
```http
POST /api/sql-connections
Content-Type: application/json

{
  "name": "Production DB",
  "driver": "postgres",
  "host": "db.example.lan",
  "port": 5432,
  "database_name": "mydb",
  "ssl_mode": "require"
}
```

For `postgres` and `mysql`, `ssl_mode` is required and must be one of the lowercase values `disable`, `require`, `verify-ca`, `verify-full`; a missing or other value is rejected with `400`. A `PUT` that changes `ssl_mode`, or switches `driver` to `postgres`/`mysql`, is checked against the same four values.

#### Test Connection
```http
POST /api/sql-connections/{id}/test
```

#### Manage Connection
```http
GET /api/sql-connections/{id}
PUT /api/sql-connections/{id}
DELETE /api/sql-connections/{id}
```

### Local Wikipedia API

Administrator routes manage the edition; desktop routes need `desktop:read`. Content paths are names inside the ZIM file, never file-system paths.

```http
GET  /api/local-wikipedia/catalog?lang=de          # Kiwix catalog for one language (cached 6 h)
GET  /api/local-wikipedia/status                   # state, progress, edition, update hint, disk numbers
POST /api/local-wikipedia/install                  # 202; {"replace_mode":"keep_old","confirm_unknown_space":false}
POST /api/local-wikipedia/cancel                   # keeps the partial download
POST /api/local-wikipedia/delete                   # removes ZIM, partial download and state
POST /api/local-wikipedia/check-update
GET  /api/desktop/local-wikipedia/status           # state, progress (0..1), edition, fulltext, readable, loading, update_available, error_code, can_manage
GET  /api/desktop/local-wikipedia/suggest?q=       # up to 10 titles
GET  /api/desktop/local-wikipedia/search?q=&limit= # up to 30 results (default 20)
GET  /api/desktop/local-wikipedia/random
GET  /api/desktop/local-wikipedia/main
GET  /api/desktop/local-wikipedia/content/{path}   # original ZIM content with Range and ETag
```

Administrator routes need a session or a Bearer token with the `admin` scope (403 `admin_required` otherwise); a cross-origin POST without a Bearer token answers 403 `csrf_check_failed`, a wrong method 405. Refusals answer `{"error","error_code","recommendation"}` without paths or host names: 409 for `busy`, `disabled`, `free_space_unknown`, `already_installed` and `no_operation`; 422 for `insufficient_disk_space` (with `required_bytes`, `free_bytes`, `can_delete_old`) and `data_dir_invalid`; 502 for `catalog_unreachable`; 400 for `unknown_language` and `invalid_request`; 503 for `localwiki_unavailable`; 500 for `localwiki_error`. `GET /api/local-wikipedia/status` reports `readable` (an installed edition is open and served; use it rather than `state` to decide whether content is available) and `loading` (the first load after startup or a changed storage directory is still running; the previous edition stays served meanwhile; poll until it is false). Desktop routes answer errors as `{"error","code"}`, for example `not_ready` (409), `busy` (503 with `Retry-After`), `timeout` (504), `query_too_long` (400) and `not_found` (404); errors on the content route are small HTML pages with an `aurago-local-wikipedia-error` meta marker. Every content answer carries a sandboxing Content-Security-Policy without scripts. The full code list is in [Local Wikipedia](../../local-wikipedia.md).

---

## Missions & Automation APIs

Missions, invasion, cron, background tasks, and webhooks.

### Mission Control API

#### List Missions
```http
GET /api/missions
GET /api/missions/v2
```

Mission objects returned by the list and by-id endpoints contain the persisted mission fields plus:

`next_run` (RFC 3339, optional) — next scheduled execution. Present only for enabled scheduled missions; derived at request time and not persisted. Also included in `mission_update` SSE payloads.

#### Create Mission
```http
POST /api/missions/v2
Content-Type: application/json

{
  "name": "Create Backup",
  "description": "Daily database backup",
  "trigger": {
    "type": "cron",
    "schedule": "0 2 * * *"
  },
  "actions": [
    {
      "type": "shell",
      "command": "pg_dump mydb > backup.sql"
    }
  ]
}
```

**Response:**
```json
{
  "id": "mission-456",
  "status": "queued"
}
```

#### Manage Mission
```http
GET /api/missions/v2/{id}
PUT /api/missions/v2/{id}
DELETE /api/missions/v2/{id}
```

#### Cancel Running Mission
```http
POST /api/missions/v2/{id}/cancel
```

`POST /api/missions/v2/{id}/cancel` — cancels the running local run of a mission. Responds `202 {"status":"cancelling"}`; the run ends shortly afterwards with result `error` and output `Cancelled by user` and is recorded in the history without an operational issue. `409` when the mission is not running or the run cannot be cancelled yet, `400` for remote missions, `404` for unknown IDs.

#### Queue
```http
GET /api/missions/v2/queue
```

#### Executions
```http
GET /api/missions/v2/execution
```

#### Dependencies
```http
GET /api/missions/v2/dependencies
```

### Invasion Control API

#### Nests
```http
GET /api/invasion/nests
```

#### Eggs
```http
GET /api/invasion/eggs
POST /api/invasion/eggs
PUT /api/invasion/eggs/{id}
DELETE /api/invasion/eggs/{id}
```

#### WebSocket
```http
WS /api/invasion/ws
```

### Cron API

#### Manage Cron Jobs
```http
GET /api/cron
POST /api/cron
PUT /api/cron
DELETE /api/cron?id={id}
DELETE /api/cron/{id}
```

Requires an administrator session. The legacy handler maps `GET=list`, `POST=add`, `PUT=update`, and `DELETE=remove`; failures use HTTP 400/404/500 instead of a success envelope.

**GET response:**
```json
{
  "jobs": []
}
```

### Background Tasks API

#### List Tasks
```http
GET /api/background-tasks
```

#### Get Task
```http
GET /api/background-tasks/{id}
```

### Webhook API

#### List Webhooks
```http
GET /api/webhooks
```

**Response:**
```json
{
  "webhooks": []
}
```

#### Create Webhook
```http
POST /api/webhooks
Content-Type: application/json

{
  "name": "GitHub Webhook",
  "url": "https://example.com/webhook",
  "events": ["push", "pull_request"]
}
```

**Response:**
```json
{
  "id": "webhook-456",
  "success": true
}
```

#### Manage Webhook
```http
GET /api/webhooks/{id}
PUT /api/webhooks/{id}
DELETE /api/webhooks/{id}
```

#### Webhook Log
```http
GET /api/webhooks/{id}/log
GET /api/webhooks/log
```

#### Test Webhook
```http
POST /api/webhooks/{id}/test
```

#### Webhook Presets
```http
GET /api/webhooks/presets
```

#### Webhook Receiver (Public)
```http
POST /webhook/{slug}
```

---

## People & Organization

Contacts, appointments, todos, preferences, and person-bound agents.

### People API

Knowledge-graph and contacts helpers for person-centric views.

#### Person Lookup
```http
GET /api/people/lookup?q=name&mode=fts
```

Searches the knowledge graph for person nodes and related edges. Answers `503` when the knowledge graph cannot be searched.

#### KG Persons
```http
GET /api/people/kg-persons?limit=100
```

Returns person nodes from the knowledge graph.

#### Upcoming Birthdays
```http
GET /api/people/upcoming?days=30
```

Returns upcoming birthdays from the contacts database.

### Contacts API

#### Contacts
```http
GET /api/contacts
POST /api/contacts
```

**Response:**
```json
{
  "contacts": []
}
```

#### Manage Contact
```http
GET /api/contacts/{id}
PUT /api/contacts/{id}
DELETE /api/contacts/{id}
```

### Appointments API

#### List / Create Appointments
```http
GET /api/appointments?q=search&status=scheduled
POST /api/appointments
```

#### Manage Appointment
```http
GET /api/appointments/{id}
PUT /api/appointments/{id}
DELETE /api/appointments/{id}
```

### Todos API

#### List / Create Todos
```http
GET /api/todos?q=search&status=open
POST /api/todos
```

#### Manage Todo
```http
GET /api/todos/{id}
PUT /api/todos/{id}
DELETE /api/todos/{id}
POST /api/todos/{id}/complete
```

#### Todo Items
```http
POST /api/todos/{id}/items
PUT /api/todos/{id}/items/{item_id}
DELETE /api/todos/{id}/items/{item_id}
POST /api/todos/{id}/items/reorder
```

### Preferences API

Per-session UI preferences that influence agent behavior.

#### Get Preferences
```http
GET /api/preferences
```

**Response:**
```json
{
  "speaker_mode": false
}
```

#### Update Preferences
```http
POST /api/preferences
Content-Type: application/json

{
  "speaker_mode": true
}
```

### Space Agent API

Space Agent sidecar integration for external messaging bridges.

#### Status
```http
GET /api/space-agent/status
```

#### Recreate Sidecar
```http
POST /api/space-agent/recreate
```

Starts an asynchronous fetch and image build for the configured Git ref. The existing container is replaced only after a successful build.

#### Send Message
```http
POST /api/space-agent/send
```

#### Bridge Messages
```http
POST /api/space-agent/bridge/messages
```

Inbound bridge endpoint with its own Bearer token authentication.

### Warnings API

Runtime health warnings surfaced in the Web UI.

#### List Warnings
```http
GET /api/warnings
```

Returns all warnings plus `total` and `unacknowledged` counts.

#### Acknowledge Warnings
```http
POST /api/warnings/acknowledge
Content-Type: application/json

{"id": "warning_id"}
```

Or acknowledge all:

```json
{"all": true}
```

---

## Media & Creativity

Uploads, image, music and video generation, documents, games, and radio.

### Upload API

#### Upload File
```http
POST /api/upload
Content-Type: multipart/form-data
```

#### Upload Voice Message
```http
POST /api/upload-voice
Content-Type: multipart/form-data
```

### Pixel Image Editor API

Pixel is the desktop image editor. It can save canvas data to the virtual desktop workspace and optionally use the configured image-generation provider.

#### Capabilities
```http
GET /api/pixel/config
```

Returns whether image generation is enabled, the resolved provider/model, default size/quality/style, and image-to-image support.

`supports_cutout_ai` is `true` when the local AI background removal can run on this server. It is `false` when the platform has no ONNX Runtime build for the AI cutout; the classic on-device engine in the editor works either way. Its status and model downloads are described below.

#### Generate Image
```http
POST /api/pixel/generate
Content-Type: application/json

{
  "prompt": "A clean product photo of a brass lamp",
  "size": "1024x1024",
  "quality": "standard",
  "style": "natural"
}
```

#### Enhance Image
```http
POST /api/pixel/enhance
Content-Type: application/json

{
  "source_path": "agent_workspace/virtual_desktop/image.png",
  "prompt": "Improve sharpness and lighting",
  "strength": 0.7
}
```

`source_data` may be provided instead of `source_path` as a base64 data URL.

#### Save Canvas
```http
POST /api/pixel/save
Content-Type: application/json

{
  "path": "Images/edited.png",
  "data": "data:image/png;base64,...",
  "format": "png",
  "quality": 92
}
```

Relative paths are stored under the configured data workspace.

`format` is `png`, `jpeg` (alias `jpg`) or `ora`. It must agree with the file extension; otherwise the request fails with
`400` and `Image format and filename must agree`. A path ending in `.ora`, or `format: "ora"`, saves an OpenRaster project
(layers, masks, blend modes, locks), which GIMP and Krita open:

```http
POST /api/pixel/save
Content-Type: application/json

{
  "path": "Images/project.ora",
  "data": "data:application/zip;base64,...",
  "format": "ora"
}
```

`data` is the base64 encoded ZIP archive; the server ignores the data URL prefix. The archive is validated before anything is
written: at most 32 MiB (or the lower desktop file size limit), at most 128 entries, a stored `mimetype` entry first that
reads `image/openraster`, safe entry names (no `..`, no absolute paths), a `stack.xml` of at most 1 MiB, layer and mask PNGs
that pass the image checks and fit the document, and at most 512 MiB uncompressed in total.

A successful save returns `200`:

```json
{"status": "ok", "path": "Images/project.ora", "size": 183204, "version": "..."}
```

The same `version` is sent in the `ETag` header. Send it back as `If-Match` on the next save of that file, so that a newer
change from another window is not overwritten. Errors use `{"error": "..."}`: `400` for invalid input or a format mismatch,
`413` for a file that is too large, and `503` when the Virtual Desktop service is unavailable. In a read-only Virtual Desktop
the request is refused with `403` and `"code": "desktop_readonly"`.

#### AI Cutout Status
```http
GET /api/pixel/cutout/status
```

Reports whether the local AI background removal can run, the state of its two models and whether a cutout is running. It
never downloads anything and needs read access to the Virtual Desktop. Other methods return `405`.

```json
{
  "available": true,
  "runtime_ready": false,
  "busy": false,
  "models": [
    {"id": "standard", "name": "ISNet general-use", "license": "Apache-2.0", "size_bytes": 178648008, "ready": false, "downloading": false, "progress": 0, "error": ""},
    {"id": "precise", "name": "BiRefNet general lite", "license": "MIT", "size_bytes": 224005088, "ready": false, "downloading": false, "progress": 0, "error": ""}
  ]
}
```

- `available`: the platform has an ONNX Runtime build for the AI cutout (the same value as `supports_cutout_ai`).
- `runtime_ready`: the ONNX Runtime library is present.
- `busy`: a cutout is running. Only one cutout runs at a time.
- `progress`: from `0` to `1` while a model is downloading.
- `error`: the last download error, or an empty string.

The models are `standard` (ISNet general-use, Apache-2.0, from the rembg v0.0.0 release) and `precise` (BiRefNet general lite,
MIT, from the same release). Sizes and SHA-256 hashes are pinned in `internal/pixelmatte/model.go`.

#### Prepare AI Cutout Model
```http
POST /api/pixel/cutout/prepare
Content-Type: application/json

{"model": "standard"}
```

Starts the background download of the model and, when it is missing, the ONNX Runtime for the platform. This is the only
request that downloads anything. A download runs once per model; repeated calls join it, and it continues until it finishes
or the server stops, even if the request has ended.

| Status | Body | Meaning |
|---|---|---|
| `202 Accepted` | `{"status": "downloading"}` | Download started, or already running |
| `200 OK` | `{"status": "ready"}` | Model and runtime are already present |
| `400 Bad Request` | `{"status": "error", "error": "model must be standard or precise"}` | Unknown model or invalid JSON |
| `409 Conflict` | `{"status": "unavailable", "error": "AI cutout is not available on this platform"}` | No ONNX Runtime build for this platform |
| `403 Forbidden` | `"code": "desktop_readonly"` | The Virtual Desktop is read-only |

#### Run AI Cutout
```http
POST /api/pixel/cutout
Content-Type: application/json

{
  "model": "standard",
  "source_data": "data:image/png;base64,..."
}
```

`model` is `standard` or `precise`. `source_data` is a PNG or JPEG image as a data URL. The request body may be up to 44 MiB,
and the decoded image up to 32 MiB and 32 megapixels. The model must be downloaded first (see `prepare`). The Pixel editor
scales the image to at most 2048 pixels on its longer side before it uploads, so the returned mask has the size of the
uploaded image, and the editor scales it back to the document.

A successful run returns `200`:

```json
{"status": "ok", "mask": "data:image/png;base64,...", "width": 1024, "height": 683, "ms": 1870}
```

`mask` is an 8-bit grayscale PNG of `width` × `height`. Bright pixels are the subject, so the luminance is the alpha value.
`ms` is the run time in milliseconds. Image data is never written to the logs.

| Status | Body | Meaning |
|---|---|---|
| `400 Bad Request` | `{"status": "error", "error": "..."}` | Unknown model, missing `source_data`, an encoding that is not a data URL, or an image that is not a valid PNG or JPEG or exceeds the limits |
| `403 Forbidden` | `"code": "desktop_readonly"` | The Virtual Desktop is read-only |
| `409 Conflict` | `{"status": "not_ready", "error": "The AI cutout model is not downloaded yet"}` | The model is missing: call `prepare` first |
| `409 Conflict` | `{"status": "unavailable", "error": "..."}` | No ONNX Runtime build for this platform |
| `413 Payload Too Large` | `{"status": "error", "error": "Image request is too large"}` | The request body is above 44 MiB |
| `429 Too Many Requests` | `{"status": "busy", "error": "Another cutout is running"}` | Another run is in progress |
| `504 Gateway Timeout` | `{"status": "timeout", "error": "The cutout took too long"}` | The run exceeded 180 seconds |
| `500 Internal Server Error` | `{"status": "error", "error": "Background matting failed"}` | The worker failed; the details are in the server log |

The older provider-based endpoints (`/api/pixel/generate`, `/enhance`, `/remove-bg` and `/upscale`) are separate. They use the
image-generation provider and do not run the local models.

### Music Generation API

#### Test Connection
```http
POST /api/music-generation/test
```

### Video Generation API

#### Test Connection
```http
POST /api/video-generation/test
```

Validates provider configuration and credential availability for the configured video-generation backend.

### Document Creator API

#### Test Gotenberg Connection
```http
POST /api/document-creator/test
```

### Game Maker API

Virtual Desktop clients use these authenticated, project-scoped endpoints:

```http
GET    /api/game-maker/capabilities
GET    /api/game-maker/projects
POST   /api/game-maker/projects
GET    /api/game-maker/projects/{project}
PATCH  /api/game-maker/projects/{project}
DELETE /api/game-maker/projects/{project}
POST   /api/game-maker/projects/{project}/jobs
GET    /api/game-maker/projects/{project}/events
POST   /api/game-maker/jobs/{id}/cancel
GET    /api/game-maker/projects/{project}/revisions
POST   /api/game-maker/projects/{project}/revisions/{number}/restore
POST   /api/game-maker/projects/{project}/preview-token
GET    /api/game-maker/preview/{token}/index.html
GET    /api/game-maker/projects/{project}/export
```

Preview tokens are short-lived and bound to the project and, when applicable,
the active job. Game Maker event streams support reconnecting with
`Last-Event-ID` or the `after` query parameter.

### Newspaper API

Admin-scoped; session writes require same-origin. The server owns research and delivery — source pages cannot set recipients or invoke send tools.

```http
GET  /api/desktop/newspaper/capabilities
GET  /api/desktop/newspaper/profile                     # ETag
PUT  /api/desktop/newspaper/profile                     # If-Match required
GET  /api/desktop/newspaper/editions                    # Editions + latest run
POST /api/desktop/newspaper/editions                    # Start a run (202)
GET  /api/desktop/newspaper/editions/{id}               # Edition (ETag) or run
GET  /api/desktop/newspaper/editions/{id}/events        # Events + sources
POST /api/desktop/newspaper/editions/{id}/stop          # Cancel the run (202)
GET  /api/desktop/newspaper/editions/{id}/deliveries
POST /api/desktop/newspaper/editions/{id}/deliver       # Idempotency-Key required
GET  /api/desktop/newspaper/export?format=pdf
POST /api/desktop/newspaper/email/challenge
POST /api/desktop/newspaper/email/confirm
POST /api/desktop/newspaper/telegram/test
```

Errors answer with structured, sanitized codes; provider error bodies, credentials, and recipients are never returned.

### Detective API

Reads require an enabled Virtual Desktop; writes fail with 403 when `detective.readonly`, `virtual_desktop.readonly`, or agent control is disabled. Private sources must be approved under `detective.extra_read_operations`.

```http
GET    /api/desktop/detective/capabilities
GET    /api/desktop/detective/cases                    # Case summaries
POST   /api/desktop/detective/cases                    # Create a case (201)
GET    /api/desktop/detective/cases/{key}              # Full case
DELETE /api/desktop/detective/cases/{key}
GET    /api/desktop/detective/cases/{key}/events?after=
POST   /api/desktop/detective/cases/{key}/run          # start/stop/finish (202)
GET    /api/desktop/detective/cases/{key}/export?revision=
POST   /api/desktop/detective/cases/{key}/autor        # Produce an authored revision
```

### Personal Radio API

Reads are always allowed while the Virtual Desktop is enabled; writes are blocked when `virtual_desktop.readonly` applies. Playback control checks conflicts against the active station (409).

```http
GET    /api/desktop/personal-radio/state
GET    /api/desktop/personal-radio/library
GET    /api/desktop/personal-radio/files
DELETE /api/desktop/personal-radio/unused
GET    /api/desktop/personal-radio/audio/{id}
POST   /api/desktop/personal-radio/heartbeat
POST   /api/desktop/personal-radio/playback
POST   /api/desktop/personal-radio/stations                     # Create station (201)
PATCH  /api/desktop/personal-radio/stations/{id}                # Save station
DELETE /api/desktop/personal-radio/stations/{id}                # If-Match revision
POST   /api/desktop/personal-radio/stations/{id}/preview        # Voice preview (WAV)
GET    /api/desktop/personal-radio/stations/{id}/news
POST   /api/desktop/personal-radio/stations/{id}/start          # plus pause/resume/stop/skip
GET    /api/desktop/personal-radio/stations/{id}/tracks
POST   /api/desktop/personal-radio/stations/{id}/imports
POST   /api/desktop/personal-radio/stations/{id}/upload
PATCH  /api/desktop/personal-radio/stations/{id}/tracks/{track} # favorite/blocked/weight
DELETE /api/desktop/personal-radio/stations/{id}/tracks/{track}
```

### Radio Browser API

Read-only proxy to the public radio-browser.info station database for the radio apps.

```http
GET /api/radio-browser/{...}
```

### RTL-SDR API

Receive-only and disabled by default; `rtl_sdr.enabled` unlocks the API, and writes require an approved configuration.

```http
PUT    /api/desktop/rtl-sdr/config                     # Save configuration
POST   /api/desktop/rtl-sdr/setup                      # Hardware qualification
GET    /api/desktop/rtl-sdr/state
GET    /api/desktop/rtl-sdr/devices
GET    /api/desktop/rtl-sdr/receiver
GET    /api/desktop/rtl-sdr/stream
POST   /api/desktop/rtl-sdr/tune                       # plus heartbeat/stop
POST   /api/desktop/rtl-sdr/scan                       # Start a scan
DELETE /api/desktop/rtl-sdr/scan                       # Cancel a scan
POST   /api/desktop/rtl-sdr/favorites
DELETE /api/desktop/rtl-sdr/favorites/{id}
POST   /api/desktop/rtl-sdr/recordings                 # Start a recording
GET    /api/desktop/rtl-sdr/recordings/{id}
DELETE /api/desktop/rtl-sdr/recordings/{id}
GET    /api/desktop/rtl-sdr/recordings/{id}/audio      # FLAC, ?download=1
POST   /api/desktop/rtl-sdr/recordings/{id}/stop
POST   /api/desktop/rtl-sdr/recordings/{id}/transcribe # Re-run ASR (202)
POST   /api/desktop/rtl-sdr/schedules
DELETE /api/desktop/rtl-sdr/schedules/{id}
```

### Noisemaker API

Local music generation (ACE-Step) behind `music_generation.enabled`. `state` reads the workbench and player, `enhance` refines prompt fragments, `generate` starts generation, `tracks` manages the library.

```http
GET    /api/desktop/noisemaker/state
POST   /api/desktop/noisemaker/enhance
POST   /api/desktop/noisemaker/lyrics/check
POST   /api/desktop/noisemaker/generate
GET    /api/desktop/noisemaker/tracks
DELETE /api/desktop/noisemaker/tracks/{id}
PATCH  /api/desktop/noisemaker/tracks/{id}
```

`enhance` accepts `kind` = `idea | style | lyrics | title | revise | song | variation` (`revise` takes `action` and an optional `instruction`, `variation` takes `mode` and `base`), and `state` returns `lyrics_guide`.

---

### Storymaker API

The Storymaker app and its AI author. Reads need `desktop:read`, writes `desktop:write`, and every story write carries the current ETag in `If-Match` (without it the answer is 428). The agent job routes need `storymaker.enabled` and `storymaker.agent.enabled`.

```http
GET    /api/desktop/storymaker/status                     # enabled, agent state, limits, FFmpeg and browser state, read-only flag
GET    /api/desktop/storymaker/player                     # the browser player document
GET    /api/desktop/storymaker/voices                     # the voices the narration can use
GET    /api/desktop/storymaker/projects                   # the project list
POST   /api/desktop/storymaker/projects                   # 201; creates a project (title, language, aspect, fps)
GET    /api/desktop/storymaker/projects/{id}
DELETE /api/desktop/storymaker/projects/{id}
PUT    /api/desktop/storymaker/projects/{id}/story        # If-Match: etag; saves the story document
GET    /api/desktop/storymaker/projects/{id}/jobs         # the render, narration and music jobs of the project
GET    /api/desktop/storymaker/projects/{id}/events       # SSE stream of job and scene events
POST   /api/desktop/storymaker/projects/{id}/render       # starts an export
POST   /api/desktop/storymaker/projects/{id}/narration    # generates the narration
POST   /api/desktop/storymaker/projects/{id}/narrate      # narrates the finished scenes
POST   /api/desktop/storymaker/projects/{id}/music        # the background music
POST   /api/desktop/storymaker/projects/{id}/make-silent    # removes the speech and keeps the on-screen text
POST   /api/desktop/storymaker/projects/{id}/restore-speech # undoes that while the silent copy exists
POST   /api/desktop/storymaker/projects/{id}/agent/revise  # asks the AI author for a revision
PUT    /api/desktop/storymaker/projects/{id}/scenes/{scene}/code     # the code scene source, at most 8 KiB
GET    /api/desktop/storymaker/projects/{id}/scenes/{scene}/bundle   # the compiled bundle
GET    /api/desktop/storymaker/projects/{id}/audio/{kind}/{name}     # the exported audio files
POST   /api/desktop/storymaker/agent/jobs                  # starts an AI author job (topic, length, language)
GET    /api/desktop/storymaker/agent/model                 # the author's model choice, the default and the chat providers with their models
PUT    /api/desktop/storymaker/agent/model                 # saves {provider, model} into storymaker.agent (empty = default); a provider that is gone falls back to the default
GET    /api/desktop/storymaker/jobs/{id}                   # one job
POST   /api/desktop/storymaker/jobs/{id}/cancel            # cancels a running job
```

Refusals answer `{"error","code"}`: 409 `busy` while a render, narration or music job runs for the project, 404 `project_not_found`, 400 `invalid_story` with the list of issues, 412 `precondition_failed` when the document changed since it was loaded, and 422 for a story that cannot be decoded. While an agent job runs, the project is locked and saving, narration and export are refused. An unattended job is limited by `storymaker.agent.max_daily_jobs` and the character limits of the voices. See [Chapter 34](34-storymaker.md) and the [Storymaker guide](../../storymaker.md).

---

### ECalc API

The electronics catalog is embedded in the binary, so the route needs no configuration switch and reads no network or files.

```http
GET  /api/ecalc/catalog?lang=de          # the localized catalog; an unknown language falls back to English
```

The answer carries the calculators, tables, component codes and pinouts with their units, defaults and formulas. The same catalog backs the ECalc desktop app and the `ecalc` agent tool ([Chapter 32](32-ecalc.md)).

---

### Chibi Sensei API

The Chibi Sensei training studio (datasets for small language models, their training on Kaggle and the local test chat). Reads need `desktop:read`, writes `desktop:write`; a job or run cancel and `POST /runtime/stop` are stop operations and also work while the desktop is read-only. The routes need `chibi_sensei.enabled`; generation and cleaning also need a usable generator model (`GET /meta` reports `generator.available`).

```http
GET  /api/desktop/chibi-sensei/meta                              # limits, recipes, profiles, generator availability
GET  /api/desktop/chibi-sensei/projects                          # and POST; one project: GET/PATCH (If-Match) .../projects/{id}
GET  /api/desktop/chibi-sensei/projects/{id}/rows                # paged, filtered rows; POST adds, PUT .../rows/{rowId} edits (If-Match)
POST /api/desktop/chibi-sensei/projects/{id}/imports             # 202 job; .../imports/preview parses the first rows
POST /api/desktop/chibi-sensei/projects/{id}/exports             # 202 job; canonical JSONL into the workspace
POST /api/desktop/chibi-sensei/projects/{id}/generate            # 202 job; one-shot LLM row generation
POST /api/desktop/chibi-sensei/projects/{id}/clean               # 202 job; LLM review of at most 500 rows
GET  /api/desktop/chibi-sensei/jobs/{jobId}/suggestions          # the review list of a cleaning job
POST /api/desktop/chibi-sensei/jobs/{jobId}/apply                # {"accept":"all"} (fixes only) or {"accept":[rowIds]}
GET  /api/desktop/chibi-sensei/projects/{id}/events              # server-sent events: job, rows, checks, run, metric, stage
GET  /api/desktop/chibi-sensei/projects/{id}/preflight?preset=   # training requirements; fix.flags names what an admin can enable
POST /api/desktop/chibi-sensei/preflight/enable                   # admin; {"flags":[...]} switches Kaggle settings on by name
POST /api/desktop/chibi-sensei/consents                           # 201; {"profile_id"} records the base-model license acceptance
POST /api/desktop/chibi-sensei/projects/{id}/runs/prepare         # {"preset"}; confirmation data and a 15-minute plan token
POST /api/desktop/chibi-sensei/projects/{id}/runs                 # 202; {"plan_token"} starts the Kaggle run; GET lists runs
GET  /api/desktop/chibi-sensei/runs/{runId}                       # one run; .../metrics, .../events, .../artifacts, .../report, .../log
GET  /api/desktop/chibi-sensei/runs/{runId}/artifacts/{aid}/file  # the file as an attachment (Range supported)
POST /api/desktop/chibi-sensei/runs/{runId}/cancel                # stop operation, also on a read-only desktop
POST /api/desktop/chibi-sensei/runs/{runId}/delete                # 204; finished runs only; local files and rows, not Kaggle
GET  /api/desktop/chibi-sensei/runtime                            # local test chat: state, backend, models, limits
POST /api/desktop/chibi-sensei/runtime/install                    # admin; 202 starts the one-time llama.cpp download
POST /api/desktop/chibi-sensei/runtime/stop                       # stops every test model; also on a read-only desktop
POST /api/desktop/chibi-sensei/runtime/chat                       # streamed answer from one or two models
GET  /api/desktop/chibi-sensei/runs/{runId}/test                  # Test step data: report, model files, chat defaults
GET  /api/desktop/chibi-sensei/runs/{runId}/samples               # evaluation examples, paged
POST /api/desktop/chibi-sensei/runs/{runId}/report/seen           # 204; marks the report card as seen
```

Errors are flat `{"error","code","message"}` documents. Generation and cleaning answer 503 `provider_unavailable`, 429 `budget_exceeded` and 429 `generator_daily_limit`; a second job of the same kind in a project answers 409 `job_active`. At most two generation or cleaning jobs run at once across all projects; further ones stay `queued`. A job that runs out of time ends `failed` with `error_code` `timeout`, one that finds the storage full while adding rows ends `failed` with `storage_full` (it keeps the rows it added). The event stream allows 16 streams per project and 64 in total; one more answers 429 `too_many_streams` (the UI then polls). The full route list, the data model and the limits are in the [Chibi Sensei guide](../../chibi-sensei.md); the settings are in [configuration](../../configuration.md#chibi_sensei).

Training answers 409 `preflight_failed`, `run_active` or `license_consent_required` with `missing` (the failing requirement IDs), 409 `plan_expired` when the plan token is unknown, used, older than 15 minutes or the plan changed, 409 `run_not_terminal`, 404 `run_not_found` and `artifact_not_found`, and 403 `admin_required`. The training POST routes require a same-origin `Origin` header from browsers (`csrf_check_failed`).

The runtime install, stop and chat routes and `report/seen` need `desktop:write`; from a browser the POSTs also need a same-origin `Origin` header. On a read-only desktop the install, chat and report routes answer 403 `desktop_readonly`; the stop route still works.

`GET /runtime`, `POST /runtime/install` and `POST /runtime/stop` answer `{"runtime": …}` with `state` (`disabled`, `unsupported`, `not_installed`, `installing`, `ready` or `failed`), `admin`, `build` (the pinned llama.cpp release, `b9994`), `backend` (`requested`, `selected`, `fallback`), `download` (`bytes`, `done_bytes`, `host`, `error_code`: `download_failed`, `checksum_mismatch`, `disk_full` or empty), `instances` (`key`, `run_id`, `kind` `tuned` or `base`, `state` `starting`, `ready`, `busy` or `stopping`, `backend`, `gpu_verified`, `idle_s`, `started`), `limits` (`max_instances`, `idle_minutes`, `context_size`) and `notice_code` (`gpu_fallback` or empty). `POST /runtime/install` is administrator only (403 `admin_required`). It starts the one-time download in the background and answers 202 at once; poll `GET /runtime` about once a second while `state` is `installing`. A second call during the download gives the same answer, and an installed runtime answers 202 with `state` `ready`. 503 `runtime_unavailable` means the runtime is disabled or the platform has no build. `POST /runtime/stop` stops every test model.

`POST /runtime/chat` streams one answer from one or two models. The body is `{"run_id", "targets", "sampling"}`. Each target is `{"kind": "tuned" | "base", "messages": [...]}`, each kind at most once. A conversation is an optional leading `system` message, then `user` and `assistant` messages alternating, ending with `user`; at most 20 user messages, 64 messages and 16,000 characters (counted in code points). `sampling` is optional: `temperature` (0 to 2), `top_p` (above 0 to 1), `top_k` (0 to 200), `max_tokens` (1 to 1024) and `seed` (0 or more); a missing field takes the profile's value. An unknown field answers 400 `invalid_request`. Before the stream starts, errors are JSON answers: 422 `validation_failed` (message key `chibi_sensei.chat.invalid`), 404 `run_not_found`, 409 `run_not_succeeded`, 422 `profile_unknown`, 404 `model_missing` (the message names the kind), 409 `runtime_not_installed`, 503 `runtime_unavailable` and 409 `runtime_busy` (more than four chat requests run at once, an install is running, or both model slots hold other models). Otherwise the answer is `text/event-stream` (`Cache-Control: no-store`) with the events `status` (`{"target","state"}`: `loading`, then `generating`), `delta` (`{"target","text"}`: answer text only; reasoning is dropped, and the text is untrusted, so show it as text), `done` (`{"target","finish_reason","prompt_tokens","completion_tokens","ms","tok_s","backend"}`; `finish_reason` is `stop` or `length`), `error` (`{"target","code","message"}`; `code` is `start_failed`, `generation_failed`, `context_exceeded`, `runtime_busy` or `cancelled`; the message is fixed English text) and `end` (`{}`). Each target ends with exactly one `done` or `error`, and `end` closes the stream. A `: ping` comment arrives every 15 seconds; closing the request stops both answers.

`GET /runs/{runId}/test` returns what the Test step shows before the first chat: `run`, `report` (or `null`), `report_seen`, `samples_total`, `models` (`tuned` and `base`, each with `available`, `bytes` and `reason`: empty, `missing`, `skipped` when there is no base model, or `invalid` when the header check failed) and `chat` (`system_role`, the profile's `sampling` and `max_tokens`). Model keys and file paths never leave the server. A run that did not succeed answers 409 `run_not_succeeded`.

`GET /runs/{runId}/samples` returns one page of the evaluation examples: `samples` (each with `index`, `prompt_messages` or `prompt_text`, `expected`, `base_output`, `tuned_output`, `base_ms`, `tuned_ms`, `truncated`, `base_match` and `tuned_match`, which are `null` without a match rule), `total` (after the filter), `offset` and `limit`. Query: `offset` (0 or more, default 0), `limit` (1 to 50, default 20) and `filter` (`all`, `different` for answers that differ after normalization, or `wrong` for answers the tuned model gets wrong). A non-number answers 400 `invalid_request`; an out-of-range value or an unknown filter answers 422 `validation_failed`; `samples_missing` (404) means the run has no examples file.

`POST /runs/{runId}/report/seen` marks the report card of a succeeded run as seen (204; a second call changes nothing; 409 `run_not_succeeded` for other runs). Runs carry `report_seen` and `smoke` (`null`, or `state` `ok`, `failed` or `skipped`, `code`, `ms` and `text` of at most 200 characters): a short generation check of the trained model after training. A failed check adds the warning `smoke_failed` when no other warning is set; the run still succeeds. `GET /meta` adds `runtime` (`enabled`, `backend`, `build`) and `chat` (`max_targets` 2, `max_turns` 20, `max_chars` 16000, `max_tokens_cap` 1024); each profile adds `sampling` (`temperature`, `top_p`, `top_k`, `repeat_penalty`, `presence_penalty`) and `max_new_tokens` (`assistant`, `specialist`).

---

### Kaggle API

Kaggle and its notebook IDE share one dispatcher below `/api/kaggle/`. The operation is the last path segment; the body carries the parameters. Credentials need the admin scope, the other operations need `desktop:read` or `desktop:write`, and every write outside the browser needs a Bearer token. The individual switches of `kaggle` (`allow_download`, `allow_create`, `allow_update`, `allow_publish`, `allow_delete`, `allow_submit`, `allow_remote_execute`, `allow_gpu`, `allow_tpu`, `allow_internet`) decide what the agent may do.

```http
GET    /api/kaggle/status                 # the state of the workspace, the notebooks and the account
GET    /api/kaggle/quotas                 # the remaining GPU, TPU and session quota
POST   /api/kaggle/test                   # checks the credentials
GET    /api/kaggle/projects               # the projects of the workspace
POST   /api/kaggle/operations             # the catalog operations (datasets, models, competitions, forums)
POST   /api/kaggle/runtime                # the local runtime and its stateful Jupyter notebooks
POST   /api/kaggle/jobs                   # starts a job
GET    /api/kaggle/jobs                   # the running and finished jobs
POST   /api/kaggle/jobs/{id}/cancel       # cancels a job
POST   /api/kaggle/jobs/{id}/resolve-unknown  # resolves an unknown outcome
GET    /api/kaggle/events                 # SSE stream of job events
POST   /api/kaggle/credentials            # admin only; stores the account in the Vault
```

See [Kaggle](../../kaggle.md) for the setup, the permissions and the difference between local Python and a Kaggle run.

---

## Devices & Messengers

Device registry, smart-home hardware, speech, and messenger channels.

### Device API (Device Registry)

#### List Devices
```http
GET /api/devices
```

**Response:**
```json
{
  "devices": []
}
```

#### Create Device
```http
POST /api/devices
Content-Type: application/json

{
  "hostname": "server1",
  "device_type": "server",
  "ip_address": "192.168.1.10",
  "ssh_port": 22,
  "ssh_user": "root",
  "tags": ["production", "web"]
}
```

**Response:**
```json
{
  "id": "dev-123",
  "success": true
}
```

#### Get Device
```http
GET /api/devices/{id}
```

#### Update Device
```http
PUT /api/devices/{id}
Content-Type: application/json

{
  "tags": ["new", "updated"]
}
```

#### Delete Device
```http
DELETE /api/devices/{id}
```

#### MAC Lookup
```http
GET /api/tools/mac_lookup?mac=aa:bb:cc:dd:ee:ff
```

### 3D Printer API

#### Test Connection
```http
POST /api/3d-printers/test
```

#### Camera Snapshot / Stream
```http
GET /api/3d-printers/{printer_id}/camera/snapshot
GET /api/3d-printers/{printer_id}/camera/stream
```

**Test response example:**
```json
{
  "printers": [
    {
      "name": "elegoo",
      "type": "elegoo_centauri_carbon",
      "status": "printing",
      "progress": 42.5
    }
  ]
}
```

### Bluetooth API

Linux/BlueZ only, admin only. `readonly` and `allow_playback` restrict the agent, not admins. `devices/action` accepts `wait: false` (answers 202) and `interactive: true`. Playback is workspace files or the media registry, never URLs.

```http
GET /api/bluetooth/status
POST /api/bluetooth/reprobe
POST /api/bluetooth/discover
POST /api/bluetooth/discovery
POST /api/bluetooth/discoverable
POST /api/bluetooth/power
POST /api/bluetooth/devices/action
GET /api/bluetooth/interactions/{id}
POST /api/bluetooth/interactions/{id}
POST /api/bluetooth/audio/test
POST /api/bluetooth/audio/stop
```

### go2rtc API

Admin setup; viewer routes need `go2rtc.view`. Sources and the internal password stay in the vault. The viewer proxy strips caller cookies.

```http
GET /api/go2rtc/status
POST /api/go2rtc/test
GET /api/go2rtc/viewer/{stream_id}
GET /api/go2rtc/thumbnail/{stream_id}.jpg
GET /api/go2rtc/detection/state?since={cursor}
GET /api/go2rtc/detection/events?stream_id=&from=&to=&before=&limit=
GET|DELETE /api/go2rtc/detection/events/{id}
GET /api/go2rtc/detection/images/{frame_id}?thumb=1
POST /api/go2rtc/detection/arm
PUT /api/go2rtc/detection/settings
POST /api/go2rtc/detection/test
POST /api/go2rtc/detection/retry
```

Stream mutations and ONVIF discovery are admin POST/PUT. HTTP 202 means the desired state is stored and runtime will catch up. Details: [go2rtc](../../go2rtc.md).

Person detection reads need `go2rtc.view`; arming, settings, test, retry and deleting events need an administrator and a same-origin request (403 `forbidden`). Errors are `{"error","code"}`, for example `detection_unavailable` (503), `detection_disabled` (409, from `arm` and `test` while detection is off), `detector_not_ready` (409), `frame_unavailable` (502) and `event_not_found` (404). Lists are always arrays, times UTC RFC 3339 with milliseconds, and ids large int64 numbers. `state?since=0` is a snapshot, a higher cursor returns later changes, and deletions leave no trace in the feed. A camera's `detection` object in `PATCH /api/go2rtc/streams/{id}` is merged key by key; `PUT settings` replaces the whole global block. Details: [Person detection](../../go2rtc.md#person-detection).

### Cheap Yellow Display API

Device endpoints for the ESP32 glass. Do not log the token. Config tests and firmware provision are admin.

```http
GET /api/cyd/status
POST /api/cyd/test
GET /api/cyd/snapshot
POST /api/cyd/heartbeat
POST /api/cyd/ack
GET /api/cyd/ws
GET /api/cyd/persona
```

`GET /api/cyd/persona` returns the active persona portrait as little-endian RGB565, 72×72. It is the same `/img/personas/<key>.png` file AgoDesk receives as `avatar_image_url`.

### MeshCore API

All MeshCore endpoints are administrator-protected.

```http
GET  /api/meshcore/status
GET  /api/meshcore/devices
GET  /api/meshcore/contacts
GET  /api/meshcore/channels
GET  /api/meshcore/messages          # newest 100 records; limit<=100, offset
POST /api/meshcore/scan
POST /api/meshcore/pair
POST /api/meshcore/test
POST /api/meshcore/recheck
GET  /api/meshcore/messenger/bootstrap
GET  /api/meshcore/messenger/conversations
GET  /api/meshcore/messenger/messages      # exclusive before cursor, max 50/page
POST /api/meshcore/messenger/send
POST /api/meshcore/messenger/conversation
POST /api/meshcore/messenger/reveal
POST /api/meshcore/messenger/invitation
POST /api/meshcore/messenger/manage
POST /api/meshcore/messenger/settings
```

Channel keys, BLE PINs, and protected message bodies never appear in API
responses; `reveal` releases sanitized plain text only for an explicit
administrator request. Connection and test failures surface through the
Operational Issue lifecycle.

### Native SIP API

Administrative SIP endpoints cover account configuration, provider presets,
tests, registration status, calls, browser-phone state, and agent routing.

```http
GET    /api/sip/config
PUT    /api/sip/config
DELETE /api/sip/config
GET    /api/sip/providers
POST   /api/sip/setup
POST   /api/sip/test
GET    /api/sip/status
GET    /api/sip/calls
POST   /api/sip/calls/{id}/{action}
GET    /api/sip/events
GET    /api/sip/app/state
GET    /api/sip/agent
PUT    /api/sip/agent
GET    /api/sip/agent/catalog
POST   /api/sip/agent/test
POST   /api/sip/browser-media/sessions
DELETE /api/sip/browser-media/sessions/{id}
```

The browser-media session endpoints are same-origin protected and scoped to the
authenticated Virtual Desktop phone. SIP passwords, RTP, raw headers, and
provider credentials are never returned by these APIs.

### Realtime Speech API

```http
GET    /api/realtime-speech/config
PUT    /api/realtime-speech/config
GET    /api/realtime-speech/catalog
GET    /api/realtime-speech/status
POST   /api/realtime-speech/test
POST   /api/realtime-speech/sessions
PATCH  /api/realtime-speech/sessions/{id}
DELETE /api/realtime-speech/sessions/{id}
POST   /api/realtime-speech/transcribe
POST   /api/realtime-speech/synthesize
POST   /api/realtime-speech/actions
DELETE /api/realtime-speech/actions/{request_id}
POST   /api/realtime-speech/turns
```

Configuration updates are atomic across YAML and per-profile Vault entries.
Session and action routes enforce same-origin requests, lease ownership, and
bounded request sizes. Action responses stream as SSE.

### Speech Lab API

```http
GET    /api/speech-lab/status
GET    /api/speech-lab/capability
GET    /api/speech-lab/catalog
GET    /api/speech-lab/suggestions
PUT    /api/speech-lab/stack
POST   /api/speech-lab/deployment/install
POST   /api/speech-lab/deployment/start
POST   /api/speech-lab/deployment/stop
POST   /api/speech-lab/deployment/update
DELETE /api/speech-lab/deployment
```

Status is authenticated and sanitized; capability, catalog, suggestions,
stack, and deployment mutations require administrator access. Stack updates
accept the active `{asr_id, tts_id, voice}` combination and are rejected while
a speech operation or SIP call is active.

### AgentMail API

#### Get Status
```http
GET /api/agentmail/status
```

**Response:**
```json
{
  "enabled": true,
  "inbox_id": "inbox_123",
  "address": "aurago@agentmail.io",
  "unread_count": 3
}
```

#### Test Connection
```http
POST /api/agentmail/test
```

**Response:**
```json
{
  "success": true,
  "message": "Connection successful"
}
```

### Notification API

#### Notifications
```http
GET /notifications
POST /notifications/read
```

### Push API (PWA)

#### VAPID Public Key
```http
GET /api/push/vapid-pubkey
```

#### Subscribe Push
```http
POST /api/push/subscribe
Content-Type: application/json

{
  "endpoint": "https://push.service/...",
  "keys": {
    "p256dh": "...",
    "auth": "..."
  }
}
```

#### Unsubscribe Push
```http
POST /api/push/unsubscribe
```

#### Push Status
```http
GET /api/push/status
```

### here.now API

Status and account catalog. Publish mutations stay in the Homepage/here.now contract; see [Chapter 8](08-integrations.md#herenow-integration).

```http
GET  /api/here-now/status
POST /api/here-now/test-connection
GET  /api/here-now/accounts
```

### Manus API

```http
GET /api/manus/status
POST /api/manus/test
GET /api/manus/projects
GET /api/manus/connectors
GET /api/manus/skills
```

These administrator-facing endpoints return sanitized account catalogs and
connection status. Task creation, waiting, messages, and controlled file
transfers are exposed through the policy-gated native `manus` tool rather than
an unrestricted REST surface.

### OmniRoute API

```http
GET  /api/omniroute/status
POST /api/omniroute/test
POST /api/omniroute/start
POST /api/omniroute/stop
```

The lifecycle endpoints control only AuraGo's configured managed sidecar or
test the configured external endpoint. Secrets and provider credentials remain
Vault-backed.

---

## Configuration & Security

Config, vault, tokens, credentials, and setup-facing endpoints.

### Config API

#### Get Configuration
```http
GET /api/config
```

**Response:**
```json
{
  "config": {
    "server": {
      "host": "127.0.0.1",
      "port": 8088
    },
    "llm": {
      "provider": "main"
    }
  }
}
```

#### Update Configuration
```http
PUT /api/config
Content-Type: application/json

{
  "server": {
    "host": "0.0.0.0",
    "port": 8080
  }
}
```

#### Configuration Schema
```http
GET /api/config/schema
```

#### Change UI Language
```http
POST /api/ui-language
Content-Type: application/json

{
  "language": "de"
}
```

### Config Rules API

Task rules are editable Markdown guardrails stored under `prompts/rules/<id>/rule.md`. All endpoints require admin access.

#### List Rules
```http
GET /api/config/rules
```

Returns the enabled state, rule metadata, and candidate tools/workflows for the rule editor.

#### Create Rule
```http
POST /api/config/rules
Content-Type: application/json

{
  "id": "homepage",
  "title": "Homepage rules",
  "enabled": true,
  "priority": 50,
  "tools": ["homepage"],
  "workflows": ["website"],
  "keywords": ["landing page"],
  "body": "Markdown rule body",
  "design": "Optional DESIGN.md content"
}
```

#### Get / Update / Delete Rule
```http
GET /api/config/rules/{id}
PUT /api/config/rules/{id}
DELETE /api/config/rules/{id}
```

#### Restore Built-In Rule
```http
POST /api/config/rules/{id}/restore
```

Removes the disk override so the embedded rule is used again.

### Vault API

#### Vault Status
```http
GET /api/vault/status
```

**Response:**
```json
{
  "initialized": true,
  "secret_count": 12
}
```

#### List Secrets
```http
GET /api/vault/secrets
```

#### Delete Secret
```http
DELETE /api/vault?key=secret_name
```

### Credentials API

#### List Credentials
```http
GET /api/credentials
```

#### Python-Accessible Credentials
```http
GET /api/credentials/python-accessible
```

#### Create Credential
```http
POST /api/credentials
Content-Type: application/json

{
  "name": "api_key_production",
  "type": "token",
  "value": "sk-...",
  "python_accessible": false
}
```

#### Update/Delete Credential
```http
PUT /api/credentials/{id}
DELETE /api/credentials/{id}
```

### Token API

#### List Tokens
```http
GET /api/tokens
```

#### Create Token
```http
POST /api/tokens
Content-Type: application/json

{
  "name": "API Access",
  "scopes": ["desktop:read"]
}
```

`scopes` defaults to `["webhook"]`. Accepted scopes are `admin`, `webhook`, `cyd`, `go2rtc.view`, `desktop:read`, `desktop:write`, `desktop:admin`, `desktop:remote`, `desktop:remote:device:<id>` and `desktop:remote:tag:<tag>`; unknown scopes are rejected with 400, and `cyd` (the short on-glass display code) is device-only and must be the token's only scope.

**Response** (`201 Created`):
```json
{
  "token": "aura_<32 hex characters>",
  "meta": {
    "id": "7e9df65a-9677-482d-a0ab-5588a3ba8069",
    "name": "API Access",
    "prefix": "aura_3f2...",
    "scopes": ["desktop:read"],
    "created_at": "2026-10-06T06:35:08Z",
    "enabled": true
  }
}
```

`token` is shown only once. `meta.expires_at` appears when `expires_at` was set. A `cyd` code also returns `display` (the nine characters as `XXX XXX XXX`) and `prefix` (`"aura_"`); its `meta.prefix` is `aura_...`.

#### Manage Token
```http
PUT /api/tokens/{id}
DELETE /api/tokens/{id}
```

### Security API

#### Security Status
```http
GET /api/security/status
```

#### Security Hints
```http
GET /api/security/hints
```

#### Auto-Hardening
```http
POST /api/security/harden
```

### Personality API

#### List Personalities
```http
GET /api/personalities
```

#### Update Personality
```http
POST /api/personality
Content-Type: application/json

{
  "core_personality": "tech"
}
```

**Response:**
```json
{
  "success": true
}
```

#### Personality State
```http
GET /api/personality/state
```

#### Personality Feedback
```http
POST /api/personality/feedback
Content-Type: application/json

{
  "mood": "happy",
  "trigger": "positive_interaction"
}
```

#### Personality Files
```http
GET /api/config/personality-files
POST /api/config/personality-files
DELETE /api/config/personality-files
```

### Budget API

#### Budget Status
```http
GET /api/budget
```

**Response:**
```json
{
  "today_usd": 0.5,
  "limit_usd": 5.0
}
```

#### OpenRouter Credits
```http
GET /api/credits
```

### i18n API

#### Translations
```http
GET /api/i18n?lang=en
```

### Setup API

#### Setup Status
```http
GET /api/setup/status
```

#### Setup Profiles
```http
GET /api/setup/profiles
```

Returns pre-configured provider profiles for the setup wizard plan selection step.

#### Test Provider Connection
```http
POST /api/setup/test
Content-Type: application/json

{
  "provider_type": "openrouter",
  "base_url": "https://openrouter.ai/api/v1",
  "api_key": "sk-or-...",
  "model": "openai/gpt-4o"
}
```

Performs a lightweight LLM connectivity test before saving setup. Only available while setup is incomplete.

#### Save Setup
```http
POST /api/setup
Content-Type: application/json

{
  "llm_provider": "openrouter",
  "api_key": "sk-or-..."
}
```

**Response:**
```json
{
  "success": true,
  "configured": true
}
```

Requires the CSRF token issued by `GET /api/setup/status`.

### Update API

#### Check for Updates
```http
GET /api/updates/check
```
Checks Git installs against `origin/main` and binary installs against the latest GitHub Release. If a binary install has an unknown local `.version` but a latest release is known, the response can set `update_available: true`.

#### Install Update
```http
POST /api/updates/install
```
Starts `update.sh --yes` in the background and returns `{"status":"started","message":"..."}` on success. The backend returns JSON `error` responses when self-update is disabled, AuraGo runs in Docker/container mode, the runtime is not Linux, `bash` is missing, or `update.sh` is missing.

#### Restart
```http
POST /api/restart
```

---

## System & Operations

Dashboard, containers, backups, system status, and event streams.

### Dashboard API

Routes called *administrator-only* below are registered behind `requireAdmin`: a Web UI session passes (every caller does while Web UI authentication is off); a bearer token needs the `admin` scope.

#### Summary
```http
GET /api/dashboard/summary
```

Administrator-only. One answer feeds the overview, the sidebar status block and the sidebar badges. Other methods return `405`. The server does not cache it (`Cache-Control: no-store`); the dashboard reuses an answer for 15 seconds.

**Response:**
```json
{
  "generated_at": "2026-10-19T09:41:00+02:00",
  "overall": "warning",
  "agent": {
    "model": "llama-3.3-70b-instruct",
    "provider": "openrouter",
    "personality": "friend",
    "context_window": 131072,
    "busy": false,
    "debug": false,
    "maintenance": true,
    "mood": "focused"
  },
  "context": {
    "total_chars": 48000
  },
  "last_activity_hours": 0.4,
  "maintenance": {
    "enabled": true,
    "last_run": "2026-10-19T03:00:04+02:00",
    "last_status": "completed",
    "next_run": "2026-10-20T03:00:00+02:00"
  },
  "health": {
    "cpu_percent": 18.4,
    "memory_percent": 46.2,
    "disk_percent": 61,
    "uptime_seconds": 273600,
    "sampled_at": "2026-10-19T09:40:52+02:00"
  },
  "attention": [
    {
      "id": "operational_issue:0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0",
      "severity": "warning",
      "code": "operational_issue",
      "params": {
        "kind": "runtime_failure",
        "occurrences": 3,
        "source": "maintenance",
        "title": "Backup target unreachable"
      },
      "section": "problems",
      "count": 1,
      "at": "2026-10-19T08:12:00+02:00"
    },
    {
      "id": "cron_errors",
      "severity": "warning",
      "code": "cron_errors",
      "params": {
        "first_id": "nightly-backup"
      },
      "section": "automations",
      "count": 1,
      "at": ""
    }
  ],
  "attention_more": 0,
  "badges": {
    "problems": 1,
    "automations": 1
  },
  "kpis": {
    "budget": {
      "enabled": true,
      "spent_usd": 0.42,
      "daily_limit_usd": 2,
      "percentage": 0.21,
      "state": "ok"
    },
    "automations": {
      "missions_running": 1,
      "missions_queued": 0,
      "missions_failed_24h": 0,
      "cron_errors": 1,
      "daemons_failed": 0
    },
    "knowledge": {
      "kg_nodes": 1284,
      "kg_edges": 3410,
      "core_facts": 37
    }
  },
  "recent_activity": [
    {
      "id": 5120,
      "timestamp": "2026-10-19T09:38:12+02:00",
      "source": "mission",
      "event_type": "mission_run",
      "target_name": "Morning briefing",
      "status": "success",
      "duration_ms": 41250,
      "section": "automations"
    }
  ],
  "unavailable": []
}
```

- `overall` is `critical` when an attention item is critical, `warning` when one is a warning, otherwise `ok`; `info` items never change `ok`.
- `agent`, `context`, `last_activity_hours` and `maintenance` use the keys of `GET /api/dashboard/overview`. `mood` stays empty unless the personality engine is on; `last_activity_hours` is `-1` when unknown.
- `health` is `null` until the 10-second metrics collector has taken its first sample; `uptime_seconds` counts from the AuraGo start.
- `attention` holds at most 8 items, sorted by severity (`critical`, `warning`, `info`), then `at` (newest first, empty last), then `code`; `attention_more` counts the items that were cut off. `code` is one of `operational_issue`, `cron_errors`, `missions_failed`, `daemon_failed`, `budget_warning`, `budget_blocked`, `disk_high`, `memory_high`, `indexer_error`, `memory_conflicts` and `localwiki_update`; `params` fills the client-side text `dashboard.attention.<code>`; `section` is the dashboard section the row links to; `at` is RFC 3339 or empty. The sanitized operational-issue `title` is the only free text.
- `badges.problems` counts all active operational issues; `badges.automations` adds cron jobs in error, failed mission runs of the last 24 hours and failed daemon skills.
- `kpis.budget` amounts are USD, `percentage` is a fraction (0–1) and `state` is `ok`, `warning` or `blocked`; `enabled` is `false` while budget tracking is off.
- `recent_activity` lists the latest 8 audit events without their summary or detail text; `section` is `automations` for mission events, otherwise `audit`.
- `unavailable` names the sources that failed for this answer: `health`, `operational_issues`, `missions`, `knowledge`, `memory` and `audit`. The answer stays `200` with zeros for those sources, and the server logs `[Dashboard] Summary source unavailable` with the error. A source that is not configured is not listed; it reports zeros or `enabled: false`.
- Raw error texts, file paths, tokens and issue fingerprints are never returned. The `id` of a `recent_activity` entry is the audit row id, which the audit delete route also takes.

#### System Metrics
```http
GET /api/dashboard/system
```

Samples the host for about one second.

**Response:**
```json
{
  "cpu": {
    "usage_percent": 15.2,
    "cores": 8,
    "model_name": "Example CPU"
  },
  "disk": {
    "total": 512110190592,
    "free": 142878743175,
    "used": 369231447417,
    "used_percent": 72.1
  },
  "host_uptime_seconds": 1209600,
  "memory": {
    "total": 17179869184,
    "available": 9311489098,
    "used": 7868380086,
    "used_percent": 45.8
  },
  "network": {
    "bytes_sent": 1843254211,
    "bytes_recv": 9725118976
  },
  "sse_clients": 2,
  "uptime_seconds": 86400
}
```

`host_uptime_seconds` appears only when the host uptime is known. The `system_metrics` SSE event (about every 10 seconds) carries the same fields plus `available`.

#### Dashboard Overview
```http
GET /api/dashboard/overview
```

The snapshot behind the **Operations & Services** card in the **System and services** section: `agent`, `integrations`, `missions`, `invasion`, `indexer`, `devices`, `mqtt`, `notes`, `security`, `context`, `last_activity_hours`, `cheatsheets`, `tunnel`, `skills`, `daemons`, `planner`, `maintenance`, `memory` and `local_wikipedia`.

#### Maintenance Status
```http
GET /api/dashboard/maintenance/status
```

Returns `{"status": "ok", "maintenance": {…}}` with the nightly maintenance summary.

#### Mood History
```http
GET /api/dashboard/mood-history
```

#### Emotion History
```http
GET /api/dashboard/emotion-history
```

#### Memory Overview
```http
GET /api/dashboard/memory
```

#### Memory Curation
```http
GET  /api/dashboard/memory/curation
POST /api/dashboard/memory/curation/dry-run
POST /api/dashboard/memory/curation/apply
POST /api/dashboard/memory/curation/{doc_id}
```

`apply` needs `{"confirm": "APPLY_MEMORY_CURATION"}`. `apply` and the per-document action (`{"action": …, "reason": …}`) are administrator-only.

#### Memory Hygiene
```http
GET  /api/dashboard/memory/hygiene
POST /api/dashboard/memory/hygiene/dry-run
POST /api/dashboard/memory/hygiene/apply
```

`apply` is administrator-only and needs `{"confirm": "APPLY_MEMORY_HYGIENE"}`; with `"include_kg": true` it also needs `"kg_confirm": "APPLY_KG_HYGIENE"`.

#### Memory Reflection
```http
POST /api/dashboard/memory/reflection/run
```

Administrator-only. Runs the weekly memory reflection now (**Run now** on the **Latest reflection** card).

#### Core Memory
```http
GET /api/dashboard/core-memory
```

#### Mutate Core Memory
```http
DELETE /api/dashboard/core-memory/mutate
Content-Type: application/json

{"id": 42}
```

Deletes one core fact; `{"all": true, "confirm": "DELETE_ALL_CORE_MEMORY"}` deletes all of them. `POST` and `PUT` answer `403`: only the agent writes core memory (`manage_memory`/`remember` tools).

#### Profile Data
```http
GET /api/dashboard/profile
PUT /api/dashboard/profile/entry
```

#### Activity Statistics
```http
GET /api/dashboard/activity
```

Returns runtime activity including cron jobs, processes, webhooks, background tasks, and active **co-agents** (`coagents` field).

#### GitHub Repositories
```http
GET /api/dashboard/github-repos
GET /api/github/repos
```

#### Logs
```http
GET /api/dashboard/logs
```

#### Notes
```http
GET   /api/dashboard/notes
PATCH /api/dashboard/notes
```

`PATCH` is administrator-only and sets the protection of one note: `{"id": 7, "protected": true, "keep_forever": false}` (all three fields are required).

#### Journal
```http
GET /api/dashboard/journal
GET /api/dashboard/journal/summaries
GET /api/dashboard/journal/stats
```

#### Guardian Status
```http
GET /api/dashboard/guardian
```

#### Error Overview
```http
GET /api/dashboard/errors
```

#### Prompt Statistics
```http
GET /api/dashboard/prompt-stats
```

#### Tool Statistics
```http
GET /api/dashboard/tool-stats
```

#### Prompt Optimization and Output Compression
```http
GET /api/dashboard/optimization
GET /api/dashboard/compression
```

#### Mission History
```http
GET /api/dashboard/mission-history?limit=10&offset=0&mission_id=&result=&trigger_type=&from=&to=
```

Returns `entries`, `total`, `limit` and `offset` — the same data as `GET /api/missions/v2/history`.

#### Audit Log
```http
GET    /api/dashboard/audit?limit=25&offset=0&q=&source=&status=&type=&from=&to=
DELETE /api/dashboard/audit/{id}
DELETE /api/dashboard/audit
```

Both `DELETE` routes are administrator-only. The bulk `DELETE` removes the entries that match the same filters and needs `confirm=DELETE_AUDIT_EVENTS` (query parameter or JSON field).

#### Cron Jobs
```http
GET    /api/dashboard/cronjobs?q=&source=&status=
PUT    /api/dashboard/cronjobs
DELETE /api/dashboard/cronjobs/{id}
```

All three are administrator-only. `GET` returns `jobs`, `total`, `enabled`, `disabled`, `errors` and `sources` for the filtered list (`status` is `enabled`, `disabled` or `error`). `PUT` takes `{"id": "nightly-backup", "cron_expr": "0 3 * * *", "task_prompt": "…", "disabled": false}` (`disabled` is optional). Jobs of an EasyDrag flow answer `409` to `PUT` and `DELETE`; without a scheduler every method answers `503`.

#### LLM Router Status
```http
GET /api/llm-router/status
```

Administrator-only. Returns the router settings and its in-memory `stats` since the restart.

#### Memory Conflicts
```http
POST /api/memory/conflicts/resolve
```

Administrator-only. `{"conflict_id": 12, "winning_doc_id": "…", "reason": "…"}` keeps the winning fact and supersedes the other; `{"conflict_id": 12, "action": "dismiss"}` keeps both facts.

#### Deletion Jobs
```http
GET  /api/privacy-deletions?limit=50
POST /api/privacy-deletions/{id}/retry
```

Administrator-only. The list returns `{"status": "ok", "jobs": […]}`; a retry answers `202`, or `409` when the job is not retryable.

### Container API

With authentication enabled, all container routes require a browser session or an API token with the `admin` scope.

#### List Containers
```http
GET /api/containers
```

**Response:**
```json
{
  "status": "ok",
  "count": 1,
  "containers": [
    {"id": "0123456789ab", "names": ["/aurago"], "image": "ghcr.io/antibyte/aurago:latest", "state": "running", "status": "Up 2 hours", "protected_owner": "aurago-app", "self": true}
  ]
}
```

#### Container Actions
```http
POST /api/containers/{id}/start
POST /api/containers/{id}/stop
POST /api/containers/{id}/restart
POST /api/containers/{id}/pause
POST /api/containers/{id}/unpause
GET /api/containers/{id}/protection
DELETE /api/containers/{id}
```

#### Protected Containers
`GET /api/containers` marks containers that AuraGo manages (`protected_owner`: `aurago-app`, `acestep`, `homepage`, `go2rtc`, `local-llm`, `boring-garage`, `cyd-creator`, `decisions`, `security-proxy`), the container AuraGo runs in (`self: true`) and the container that serves AuraGo's Docker endpoint (`docker_endpoint: true`). When AuraGo shares another container's network namespace (`network_mode: service:…` or `container:…`, for example a Tailscale or Gluetun sidecar), AuraGo cannot tell its own container from that provider; both are marked `shared_network: true` instead of `self`. The same applies when another container joins AuraGo's own network namespace, and to every container that shares one provider.

For these containers, `GET /api/containers/{id}/terminal` (WebSocket), `POST /api/containers/{id}/update` and `DELETE /api/containers/{id}` answer HTTP 409 with `code: "container_protected_confirmation_required"` unless the request carries `confirm=protected`. The `owner` field names the reason (`self`, `docker-endpoint`, `shared-network`, the managing owner or `unverified`). The same applies when Docker does not answer the ownership check (`owner: "unverified"`). If the Docker endpoint host cannot be resolved, AuraGo identifies the endpoint container by the address of its open Docker connection, but only when a listed container has that address. Otherwise the target counts as `unverified`: no TCP connection was observed, the address is a loopback or host address (a proxy behind a published port stays unknown), the target joins the connected container's network namespace (it may be the process serving the port), the target has the connected container's Compose service name in any project, or one of the target's names, aliases or DNS names equals the host name of `docker.host`. `POST /api/containers/{id}/update` on the AuraGo container itself or on the Docker endpoint container always answers HTTP 409 with `code: "container_self_update_unsupported"`: the update would stop AuraGo or its Docker connection before the replacement exists. Upgrade those with `docker compose pull && docker compose up -d` on the Docker host. Under Podman, AuraGo cannot identify its own container; the app container then needs only the confirmation (by its reserved name or owner label). Start, stop, restart, pause, unpause, logs, inspect and stats need no confirmation.

A terminal request that is not a WebSocket upgrade answers HTTP 400 before any shell starts. `GET /api/containers/{id}/protection` returns the classification without opening a shell: `owner` (the reason, empty when not protected), `protected`, `update_unsupported`, `read_only` and, for protected containers, the `message` of the 409 answer. Browsers cannot read the HTTP answer of a refused WebSocket handshake; the Containers page asks this route and then offers the confirmation. On an open terminal WebSocket, the text message `{"type":"end"}` ends the shell: AuraGo sends SIGHUP to the exec's own process, which it finds by the `AURAGO_TERMINAL_SESSION` variable of that session. Programs that detached from the shell, such as a tmux or screen server, keep running. Closing the WebSocket does not end the shell. With the overlay2 storage driver, AuraGo also recognises its own container behind a network sidecar: the overlay upper directory of its root filesystem (`/proc/self/mountinfo`) equals that container's `GraphDriver.Data.UpperDir`. The containerd image store (the default for new Docker 29 installations) does not report this directory. There AuraGo uses a marker file instead: at startup it writes a file with a random name into its own writable layer (for example `/tmp/.aurago-self-<random>`, never into a volume, bind mount or tmpfs) and asks Docker which container of the shared network group holds it (`HEAD /containers/{id}/archive`, which a Docker socket proxy must allow). Exactly one match proves the container AuraGo runs in. A container proven either way is `self`, and its update is refused. Without a proof (no writable directory on the container's own layer, a Docker answer other than 200 or 404, or several matches), a container marked `shared_network` (and not `docker_endpoint`) is never refused for update, only confirmed, even when it is the AuraGo container, and that update stops AuraGo.

A failure reported by Docker or the Docker tool layer answers HTTP 502 with the unchanged JSON body (`status: "error"`, `message`). `503` still means Docker is disabled and `403` that Docker is read-only.

#### Runtime Information
```http
GET /api/runtime
```

### Backup API

AuraGo backup archives use the `.ago` format. Archives are ZIP-based and can be encrypted with AES-256-GCM using Argon2id-derived keys. They include configuration, prompts and tools, consistent SQLite snapshots of AuraGo's databases (among them the detective, mailer, Hugging Face (best effort), Manus, SIP call log, Docker Manager, MeshCore, Personal Radio, RTL-SDR receiver, go2rtc detection, Bookshelf catalog and newspaper databases), vector DB data, core memory, the GitHub trust list, the Speech Lab deployment file, `data/documents/`, the agent skills directory, and selected workspace files. With a password, the archive also carries separately encrypted vault secrets and the API token store for cross-instance migration.

Files over 100 MiB in `data/documents/` are skipped and listed in the archive. SQLite databases may be larger than 100 MiB, up to the 1 GiB archive limit. Tailscale node state (`data/tsnet`), downloaded models, voices and caches, and the workspace search index are deliberately excluded, because node identity must not be cloned. The archive manifest records the app version and each database's `user_version`.

#### Create Backup
```http
POST /api/backup/create
Content-Type: application/json

{
  "include_vectordb": true,
  "include_workdir": false,
  "password": "strong-passphrase"
}
```

Returns the `.ago` archive as an `application/octet-stream` download with a `Content-Disposition` filename. Leave `password` empty for a plain ZIP-compatible `.ago`; set it to encrypt the archive and include portable vault/token exports. With a password, a failed vault or token export aborts the backup instead of silently omitting the secrets.

Databases outside the config root are not copied. Each one is listed in the manifest field `skipped` (for example `sqlite/elsewhere.db skipped (outside the config root)`) and counted in the response header `X-AuraGo-Backup-Skipped`, which is set only when at least one database was skipped. The same reasons apply to databases that are not a restorable location or whose snapshot failed. On import, the skipped entries appear in `warnings`.

#### Import Backup
```http
POST /api/backup/import
Content-Type: multipart/form-data
```

Form fields:

| Field | Required | Description |
|-------|----------|-------------|
| `file` | yes | `.ago` backup archive |
| `password` | no | Password for encrypted backups |

```bash
curl -X POST http://localhost:8088/api/backup/import \
     -F file=@aurago-backup.ago \
     -F password=strong-passphrase
```

The import changes nothing immediately. AuraGo validates the archive (paths, size limits, SQLite integrity, password), checks versions, and stages the files, the vault secrets (re-encrypted with the local master key) and the API token store in `data/.restore-pending/`. The restore is applied at the next start (see [Restore Status](#restore-status)). Only one pending restore exists; a new import replaces it.

Restored prompts, skills, agent skills, tools and the vector DB and workspace files are written to the directories configured in the `directories` section of the running instance (`prompts_dir`, `skills_dir`, `agent_skills_dir`, `tools_dir`, and the vector DB and workspace directories). Directory values in the archive's own `config.yaml` are ignored.

Version checks:

- An archive from a newer AuraGo version is rejected with HTTP `400`. This happens when the manifest's app version is newer than the installed one, or when any database `user_version` is newer than the live database.
- Older archives are accepted with warnings. Migrations run at startup.
- A corrupt manifest returns `400`. A missing manifest (very old backups) is accepted with a warning.

Success returns HTTP `200`:

```json
{
  "status": "ok",
  "pending_restore": true,
  "restore_id": "20261031T090000-3fa1c2b4d5e6",
  "restart_required": true,
  "awaiting_confirmation": false,
  "security_changes": null,
  "staged": 1280,
  "vault_restored": 12,
  "tokens_restored": 3,
  "warnings": [],
  "message": "..."
}
```

`status` is `partial` when the vault secrets or the token store could not be staged; the reason is listed in `warnings`. The fields `restored`, `skipped` and `schema_warning` no longer exist.

`restore_id` identifies the pending restore and is needed for the confirmation below. `restart_required` is `true` only when the restore can be applied at the next start without confirmation; while `awaiting_confirmation` is `true` it is `false`.

Errors return JSON `{"error": "..."}`. Uploads that are too large return `413`. Encrypted archives without a password, or with a wrong one, return `password_required` or `decryption_failed`, each with a `message`. An API token with a scope that AuraGo does not know returns `400` and the import is refused.

##### Security confirmation

Some restores change what can access AuraGo or what it can run. Compared with the running instance, a staged restore counts as security-relevant when it:

- switches login off (`auth.enabled` changes from `true` to `false`),
- changes `server.host`,
- carries a different password hash, two-factor (TOTP) secret or passkey (WebAuthn) state,
- switches two-factor login (`auth.totp_enabled`) or the Origin header requirement (`auth.require_origin_header`) off,
- adds API tokens or changes the hash or the scopes of an existing token,
- adds or changes files under the prompts, skills, agent skills or tools directories,
- adds or changes cron jobs (`data/crontab.json`), or
- replaces a database that holds connections, credentials or remote endpoints (`sql_connections.db`, `remote_control.db`, `inventory.db`, `invasion.db`, `mailer.db`) with different content.

If any of these apply, the import response has `awaiting_confirmation: true` and `security_changes` is an object. The restore stays staged, but the next start does **not** apply it until an administrator confirms it: in the config UI (**Config → Backup**, **Confirm restore**) or with `POST /api/backup/restore-status` (see below). Without a confirmation, nothing changes and the pending restore stays in place. If none of these apply, `security_changes` is `null` and the restore is applied at the next start as before.

`security_changes` has these fields. Fields that are `false` or `0` are omitted:

| Field | Type | Meaning |
|-------|------|---------|
| `auth_disabled` | boolean | Login is enabled now and the backup has it disabled. |
| `host_changed` | boolean | The backup's `server.host` differs from the current one. |
| `host_from`, `host_to` | string | Current and staged `server.host` (only when `host_changed`). |
| `password_hash_changed` | boolean | The staged login password hash differs from the current one. |
| `totp_disabled` | boolean | Two-factor login is on now and the backup has it off. |
| `totp_secret_changed` | boolean | The staged two-factor secret differs from the current one. |
| `webauthn_changed` | boolean | The staged passkey state differs from the current one. |
| `require_origin_disabled` | boolean | The Origin header requirement is on now and the backup has it off. |
| `token_count` | integer | Number of API tokens in the staged token store. |
| `new_token_count` | integer | Staged tokens that are new or whose stored hash differs. |
| `new_tokens` | array | Up to 20 of those tokens, each with `id`, `name` and `scopes`. |
| `files` | array | Changed prompts, skills, agent skills, tools, cron jobs and credential databases, one entry per category. |

Each `files` entry has `category` (`prompts`, `skills`, `agent_skills`, `tools`, `crontab` or `databases`), `new` and `changed` (counts of files, cron jobs or databases) and `examples` (up to 8 relative paths, job IDs or database names). Only categories with new or changed items appear. A changed database counts only for the credential databases listed above, compared by content.

Secret values, token hashes and password hashes are never returned; the secret fields are booleans. Review `new_tokens` and `files` before you confirm.

##### Confirm or discard

```http
POST /api/backup/restore-status
Content-Type: application/json

{"action": "confirm", "id": "20261031T090000-3fa1c2b4d5e6"}
```

| Status | Meaning |
|--------|---------|
| `200` | Confirmed. The response is `{"confirmed": true, "id": "...", "restart_required": true}`. Restart AuraGo to apply the restore. |
| `400` | The body is not `{"action": "confirm", "id": "..."}` or the id is empty. |
| `404` | No restore is pending. |
| `409` | The pending restore has a different id, for example because a new import replaced it. Reload the status and confirm again. |

Confirming an import that has no security changes is harmless. Confirmation is recorded in the staged manifest; the restore is still applied only at the next start.

The config UI (Backup section) asks for confirmation before an import, shows the pending restore with **Restart now** and **Discard pending restore**, and shows the outcome of the last restore. If a restore is awaiting confirmation, it shows the security changes and **Confirm restore** instead.

##### Login and backup access

With login disabled, the backup endpoints (`/api/backup/create`, `/api/backup/import` and `/api/backup/restore-status`) answer only when AuraGo is opened by IP address, `localhost`, the machine's host name, a configured domain (HTTPS domain, security proxy domain, OAuth redirect base URL or preview domain) or the Tailscale host name (only when the tsnet node is enabled: the bare configured name or the exact MagicDNS name of the running node, never a name that merely starts with it). Requests under any other host name get `403` with `"error": "login_required_for_host"`. This protects against DNS rebinding, where a web page under its own host name reaches AuraGo from a browser. Requests with a Bearer token skip this check; the endpoints remain administrator-only. Enable login before you use backup and restore, because with login disabled any client that reaches AuraGo on one of the trusted addresses can create and stage backups.

#### Restore Status

```http
GET    /api/backup/restore-status
POST   /api/backup/restore-status
DELETE /api/backup/restore-status
```

All three methods are administrator-only.

`GET` reports the pending restore and the outcome of the last one:

```json
{
  "pending": true,
  "pending_created_at": "2026-10-31T09:00:00Z",
  "id": "20261031T090000-3fa1c2b4d5e6",
  "awaiting_confirmation": true,
  "restart_required": false,
  "security_changes": {
    "auth_disabled": true,
    "token_count": 2,
    "new_token_count": 1,
    "new_tokens": [{"id": "t-1", "name": "ci", "scopes": ["admin"]}],
    "files": [{"category": "prompts", "new": 3, "changed": 0, "examples": ["prompts/a.md"]}]
  },
  "last": {
    "id": "...",
    "applied_at": "...",
    "status": "applied",
    "message": "..."
  }
}
```

`id` is the pending restore's id; it is an empty string when nothing is pending. `awaiting_confirmation` is `true` while a restore with security changes waits for `POST`. `restart_required` is `true` when a pending restore will be applied at the next start. `security_changes` has the fields described under [Security confirmation](#security-confirmation) and is `null` when there are none.

`last` is `null` until a restore has run. `status` is `applied`, `rolled_back` or `failed`, with an explanation in `message`.

`POST` confirms a pending restore; the body and status codes are described under [Confirm or discard](#confirm-or-discard).

`DELETE` discards a pending restore and returns `{"discarded": true}` or `{"discarded": false}`.

At the next start, before any database is opened, AuraGo applies the pending restore:

1. It copies the current files (and SQLite `-wal`/`-shm` files) to `data/.restore-rollback/<id>/`.
2. It publishes the staged files and removes stale `-wal`/`-shm` files.
3. It validates the restored `config.yaml`.
4. If any step fails, it restores the previous state and keeps starting.

Vault secrets and tokens are applied only if the file restore succeeded. The outcome is written to `data/.restore-last.json`. If AuraGo crashes during the apply, the next start recovers from the preserved rollback copy.

### Network Shares API

```http
GET    /api/network-shares/status
POST   /api/network-shares/reprobe
POST   /api/network-shares/validate
GET    /api/network-shares
POST   /api/network-shares
PUT    /api/network-shares/{id}
DELETE /api/network-shares/{id}
```

These endpoints are administrator-only. Validation is dry-run capable and does
not write host configuration or ledger state. Mutations affect only managed
shares and never delete their directories or files.

### System API

#### Operating System
```http
GET /api/system/os
```

#### Runtime Environment
```http
GET /api/runtime
```

#### Build and VCS Identity
```http
GET /api/system/info
```

Returns the running `build_id`, VCS revision and timestamp, and the
`vcs_modified` flag. Clean deployment acceptance should compare `build_id` with
the reviewed commit and reject modified artifacts.

### Health Check

#### Health
```http
GET /api/health
```

**Response:**
```json
{
  "status": "ok"
}
```

#### Readiness
```http
GET /api/ready
```

Returns `200` with `{"status":"ready"}` when initialization is complete, or `503` with `{"status":"initializing"}` while the server is still starting. Used by Docker health checks and load balancers.

### SSE Events

AuraGo supports Server-Sent Events (SSE) for real-time updates.

#### Connect to Event Stream
```http
GET /events
Accept: text/event-stream
```

#### Event Types

| Event | Description |
|-------|-------------|
| `system_metrics` | System metrics (CPU, RAM, etc.) |
| `container_update` | Container status changes |
| `personality_update` | Personality status |
| `tsnet_status` | Tailscale tsnet status |

**Example Stream:**
```text
data: {"type":"system_metrics","payload":{"available":{"cpu":true,"disk":true,"memory":true,"network":true},"cpu":{"usage_percent":15.2,"cores":8,"model_name":"Example CPU"},"disk":{"total":512110190592,"free":142878743175,"used":369231447417,"used_percent":72.1},"host_uptime_seconds":1209600,"memory":{"total":17179869184,"available":9311489098,"used":7868380086,"used_percent":45.8},"network":{"bytes_sent":1843254211,"bytes_recv":9725118976},"sse_clients":2,"uptime_seconds":86400}}

data: {"type":"container_update","payload":[{"id":"abc","state":"running"}]}
```

Typed events arrive as `data:` lines with a `{"type": …, "payload": …}` envelope; there are no `event:` lines. A few older messages (for example `budget_update`) carry an `event` field instead.

### Operational Issues API

```http
GET  /api/operational-issues
GET  /api/operational-issues/stale-preview
POST /api/operational-issues/archive-stale
POST /api/operational-issues/{id}/resolve
POST /api/operational-issues/{id}/archive
```

These endpoints are administrator-only.

List filters include `status`, `kind`, `severity`, `source`, `limit`, and
`offset`. Records are sanitized and use non-reversible public IDs. Archive and
resolve actions preserve the issue history.

---

## Desktop & Workspaces

Desktop apps, workspaces, and virtual environments.

### Desktop API

Desktop endpoints use the same session/auth model as the Web UI. Mutating operations require desktop admin/write permissions and respect `virtual_desktop.readonly`.

#### Desktop State
```http
GET /api/desktop/apps
GET /api/desktop/shortcuts
GET /api/desktop/widgets
GET /api/desktop/settings
POST /api/desktop/settings
GET /api/desktop/embed-token
```

#### Desktop Chat and Streams
```http
POST /api/desktop/chat
GET /api/desktop/chat/stream
GET /api/desktop/ws
GET /api/agodesk/ws
GET /api/agodesk/media/{bucket}/{path}
```

`/api/agodesk/ws` uses the AgoDesk JSON envelope protocol. Production clients must pair with `session.start`. Loopback development additionally requires an `AURAGO_AGODESK_DEV_TOKEN` of at least 32 characters and the matching `X-AuraGo-Agodesk-Dev-Token` header together with `?insecure_loopback=1`. After `session.accepted`, store `advertised_capabilities` and use the accepted `session_id` as the transport session.

Clients that negotiate `local.agent` can use `local.agent.remote_tool` for bounded Memory/query adapters, `local.agent.llm` for a Vault-backed direct provider completion, `local.agent.turn` for fire-and-forget history/activity synchronization, and `local.agent.handoff` for the only local-agent operation that starts the full AuraGo agent loop. LLM requests require a whole-second RFC3339 `client_timestamp`; omitted `provider_id` values select the active main provider. Prior assistant tool calls accept both the flat AuraGo form and OpenAI wire `function.arguments` JSON strings. LLM results preserve `request_id` and use `success`, `message`, `error_code`, and `error_message`; remote-tool failures keep their matching `.result` envelope.

AgoDesk chat can share AuraGo Web Chat sessions when `chat.sessions` is negotiated:

- `chat.sessions.list` returns recent `sess-*` conversations.
- `chat.session.create` starts New Chat and returns `chat.session`.
- `chat.session.load` loads a conversation and visible non-internal messages.
- `chat.message` should include both the AgoDesk `session_id` and active `conversation_id`.
- `chat.cancel` stops the active request and returns `chat.cancelled`.
- `chat.audio` is emitted only when `chat.audio_events` is negotiated. AuraGo-generated TTS paths use `/api/agodesk/tts/<filename>` so AgoDesk can fetch audio without a Web UI login cookie. `chat.voice_output` is offered only when AuraGo TTS is configured.
- `chat.media` is emitted when `chat.media_events` is negotiated for non-TTS images, audio/music, documents, videos, STL, links, and YouTube embeds. Protected `/files/...` assets are rewritten to short-lived signed `/api/agodesk/media/...` URLs for explicit buckets such as `images`, `generated_images`, `generated_videos`, `audio`, `documents`, and `downloads`; clients must keep the provided query parameters and refresh media metadata after `401`.
- `chat.voice_output.status` lets AgoDesk report the same `speaker_mode` preference used by Web Chat when speech output is enabled or disabled.
- `integrations.webhosts.list` returns the same integration webhost list used by the Web Chat integrations drawer when `integrations.webhosts` is negotiated.
- `system.warnings.list` and `system.warning.acknowledge` provide the Web Chat system warning snapshot and acknowledgement flow when `system.warnings` is negotiated.

See [AgoDesk backend protocol](../../agodesk_backend_protocol.md) for payload shapes and the client implementation checklist.

#### Remote Desktop Proxies
```http
GET /api/desktop/ssh
GET /api/desktop/vnc
```

#### EasyDrag Flows
```http
GET  /api/desktop/flows
POST /api/desktop/flows/validate
POST /api/desktop/flows/{id}/{test|run|publish|enabled}
```

Bearer tokens need `desktop:read` for `GET`, `desktop:write` for `POST /api/desktop/flows/validate` (it only checks the document it is sent) and `desktop:admin` for every other change: create, save, test and live runs, publish, switching on and off, test data, secrets, cancelling runs and deleting. Test runs execute the flow's tools on the host, and publishing creates missions, cron jobs and webhooks. Browser sessions are not affected. The editor is described in [EasyDrag](24-easydrag.md).

#### Desktop Software Store
```http
GET /api/desktop/store/catalog
GET /api/desktop/store/apps
POST /api/desktop/store/install
GET /api/desktop/store/operations/{operation_id}
POST /api/desktop/store/apps/{app_id}/{start|stop|restart|update}
DELETE /api/desktop/store/apps/{app_id}?delete_data=false
GET /api/desktop/store/apps/{app_id}/open-url?port_id=web
GET /api/desktop/store/apps/{app_id}/credentials
POST /api/desktop/store/apps/beszel/companions/agent/config
GET  /api/desktop/store/apps/gods-eye-view/config
PUT  /api/desktop/store/apps/gods-eye-view/config
```

Install request:
```json
{
  "app_id": "termix",
  "bind_mode": "local"
}
```

Store mutations return `202 Accepted` with an operation object. Poll `/api/desktop/store/operations/{operation_id}` until the operation reaches a terminal state.

#### Code Studio
```http
GET /api/code-studio/status
GET /api/code-studio/files?path=/workspace
GET /api/code-studio/file?path=/workspace/main.go
PUT /api/code-studio/file
PATCH /api/code-studio/file
DELETE /api/code-studio/file?path=/workspace/main.go
POST /api/code-studio/directory
POST /api/code-studio/upload
GET /api/code-studio/download?path=/workspace/main.go
POST /api/code-studio/exec
GET /api/code-studio/search?q=needle&path=/workspace
GET /api/code-studio/terminal
```

Code Studio paths are sanitized inside the container workspace and mounted at `/workspace`.
File operations and search remain anchored to that workspace during concurrent
path changes. Search returns at most 200 matches and sets `truncated` when more
exist. Filenames retain whitespace, newlines and colons.

The status object's additive `active_terminal_sessions` field counts connected
terminal sessions. They suspend automatic idle shutdown; closing the last session
starts a fresh idle interval. `read_only` reflects the current Desktop policy.
Docker host changes take effect on subsequent operations without restarting the
HTTP server. Existing exec and Git endpoints remain available.

### Desktop Workspace API

See the [Desktop HTTP and SDK contract](../../desktop-api.md) for readonly, scoped bootstrap/events, conditional file writes, conflict handling, archive previews and session compatibility.

### Desktop Log API

```http
GET  /api/desktop/logs/files
GET  /api/desktop/logs/tail
GET  /api/desktop/logs/stream        # SSE live tail
GET  /api/desktop/logs/search
GET  /api/desktop/logs/download      # HTTP 403 in desktop read-only mode
```

### Launchpad API

Manages the URL collections of the Launchpad desktop app (Chapter 4). Reads need a signed-in session; mutations follow the usual origin/CSRF rules. `launchpad_path` (Chapter 18) sets the storage location.

```http
GET    /api/launchpad/links            # All links
POST   /api/launchpad/links            # Create link
GET    /api/launchpad/links/{id}       # Single link
PUT    /api/launchpad/links/{id}       # Update link
DELETE /api/launchpad/links/{id}       # Delete link
GET    /api/launchpad/categories       # List categories
GET    /api/launchpad/icons/search     # Search the icon catalog
GET    /api/launchpad/icons/asset      # Serve a catalog icon
POST   /api/launchpad/icons/download   # Download and cache an icon
```

### Tresor API

Only for an enabled, valid browser admin session. `Authorization` headers are rejected, as is insecure remote HTTP (direct localhost stays allowed). Mutations require `Origin`, record/header revisions and return `Cache-Control: no-store`. The server stores only opaque ciphertext and key envelopes in `data/tresor.db` — plaintext and passwords never leave the browser.

```http
GET    /api/desktop/tresor             # Vault status (set up, revision)
POST   /api/desktop/tresor             # One-time setup (header)
PUT    /api/desktop/tresor             # Header operation (e.g. password change)
GET    /api/desktop/tresor/items       # List encrypted entries
POST   /api/desktop/tresor/items       # Create entry
GET    /api/desktop/tresor/items/{id}  # Read entry (ciphertext)
PUT    /api/desktop/tresor/items/{id}  # Write new revision
DELETE /api/desktop/tresor/items/{id}  # Delete entry
```

Storage and security contract: [documentation/tresor.md](../../tresor.md).

### Virtual Computers API

```http
GET    /api/virtual-computers/setup/status
POST   /api/virtual-computers/setup/preflight
POST   /api/virtual-computers/setup/install
POST   /api/virtual-computers/setup/repair
GET    /api/virtual-computers/status
GET    /api/virtual-computers/templates
GET    /api/virtual-computers/volumes
GET    /api/virtual-computers/volumes/{id}
POST   /api/virtual-computers/storage/test
POST   /api/virtual-computers/storage/switch/preview
POST   /api/virtual-computers/storage/switch/authorize
GET    /api/virtual-computers/tasks
POST   /api/virtual-computers/tasks
GET    /api/virtual-computers/tasks/{id}
DELETE /api/virtual-computers/tasks/{id}
GET    /api/virtual-computers/machines
```

Machine-specific actions are below `/api/virtual-computers/machines/{id}/`,
including screenshots, publish, fork, save, execute, VNC, TTY, and agent
channels. VNC and TTY are WebSocket endpoints and require Desktop write access;
the server keeps boringd credentials and private upstream URLs out of the
browser.

The storage-mode switch responds with HTTP 409 (`storage_switch_required`)
while volumes exist and no valid `X-AuraGo-Storage-Switch-Token` from
`storage/switch/authorize` is supplied.

### System World API

Feeds the System World app (Chapter 4) with sanitized excerpts and tower voice. Sampling never touches tool/internal turns, thinking blocks, or registered secrets; there is no LLM, SSE, caching, or text logging.

```http
POST /api/desktop/system-world/voice             # Short speech clip (desktop admin for bearer clients)
GET  /api/desktop/system-world/memory-artifacts  # At most 8 excerpts of 96 runes, 4-second cooldown → 429 otherwise
GET  /api/desktop/system-world/snapshot
GET  /api/desktop/system-world/history
GET  /api/desktop/system-world/events
GET  /api/desktop/system-world/entity
POST /api/desktop/system-world/actions           # Confirmed terminal actions, desktop admin
```

Actions run one at a time (409 while one is pending) and are rate-limited (429).

### EvoMap API

```http
GET  /api/evomap/status
POST /api/evomap/test
POST /api/evomap/register
```

Registration and status responses are sanitized. EvoMap payloads are treated
as untrusted external data and the current MVP does not enable publish, report,
or bounty mutations.

---

### FindIt API

Inventory of parts, equipment and storage locations. The routes need `desktop:read` for reads and `desktop:write` for commands and imports; `/settings` needs the admin scope. Every write from a browser needs a same-origin request, otherwise the answer is 403 `forbidden_origin`.

```http
GET    /api/desktop/findit/status                    # enabled, read-only, the counts of the inventory
GET    /api/desktop/findit/catalog                   # the fields, the templates and the locations
POST   /api/desktop/findit/query                    # a read-only search
POST   /api/desktop/findit/command                  # a write command with a request id
POST   /api/desktop/findit/import/preview           # a read-only CSV preview
POST   /api/desktop/findit/import                   # the CSV import
GET    /api/desktop/findit/export?entity=&project_id= # the CSV export
GET    /api/desktop/findit/images/{id}               # the photo of an item
GET    /api/desktop/findit/images/{id}/thumbnail     # its thumbnail
POST   /api/desktop/findit/settings                 # admin only; saves the FindIt settings
```

A read that the policy no longer allows answers 403 `policy_changed`; a disabled FindIt answers 403 `findit_disabled`, a read-only FindIt refuses writes with 403 `findit_readonly`, and a store that is not ready answers 503 `unavailable`. See [FindIt](../../findit.md).

---

### Homepage Design Templates API

The design templates of Homepage Studio. The catalog and the previews are read-only; selecting a template writes its `DESIGN.md` into a project and needs `desktop:write`.

```http
GET  /api/homepage/designs                    # the template catalog
GET  /api/homepage/designs/{id}               # one template with its DESIGN.md
GET  /api/homepage/designs/{id}/preview?variant=light   # the preview image (light, sepia, ...)
POST /api/homepage/designs/select             # binds a template to a project (design_id, project_id)
```

The remaining Homepage routes (the projects themselves, the sites and the deployment) belong to the Homepage contract in [Chapter 8](08-integrations.md).

---

## Error Handling

The API uses standard HTTP status codes:

| Code | Meaning |
|------|---------|
| 200 | OK |
| 400 | Bad Request |
| 401 | Unauthorized |
| 403 | Forbidden |
| 404 | Not Found |
| 500 | Internal Server Error |

**Error Response:**
```json
{
  "error": "Description of the error"
}
```

---

## Related Links

- [Chat Commands](20-chat-commands.md) – Alternative API via chat
- [Mission Control](11-missions.md) – Automation
- [Security](14-security.md) – Authentication & Vault

---

**Previous Chapter:** [Chapter 20: Chat commands](./20-chat-commands.md)
**Next Chapter:** [Chapter 22: Internal tools](./22-internal-tools.md)
