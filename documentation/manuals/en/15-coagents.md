# Chapter 15: Co-Agents

<p align="center">
  <a href="../images/manual-missions.webp"><img src="../images/manual-missions.webp" width="480" alt="Two smaller helper gophers beside the main gopher"></a>
</p>

Helpers for subtasks. Their own model, their own limits, no access to your personality notes.

---

## Table of Contents

1. [What Are Co-Agents?](#what-are-co-agents)
2. [When to Use Co-Agents](#when-to-use-co-agents)
3. [Configuration](#configuration)
4. [Spawning Co-Agents](#spawning-co-agents)
5. [Managing Co-Agents](#managing-co-agents)
6. [Use Cases and Examples](#use-cases-and-examples)
7. [Limitations and Constraints](#limitations-and-constraints)
8. [Resource Management](#resource-management)
9. [Security Considerations](#security-considerations)
10. [Monitoring](#monitoring)
11. [Deep Dive: Co-Agent Lifecycle](#deep-dive-co-agent-lifecycle)
12. [Troubleshooting](#troubleshooting)
13. [Summary](#summary)

---

## What Are Co-Agents?

Co-agents are independent helper agents that the main agent can dynamically spawn. They work in parallel on sub-tasks and deliver their results back.

```text
┌────────────────────────────────────────────────────────────┐
│                        Main Agent                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                 │
│  │Personality│  │  Memory   │  │  Tools   │                 │
│  │  Engine   │  │  (R/W)   │  │ Dispatch │                 │
│  └──────────┘  └────┬─────┘  └──────────┘                 │
│                     │ READ-ONLY Snapshot                    │
│         ┌───────────┼───────────┐                          │
│         ▼           ▼           ▼                          │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐                    │
│  │Co-Agent 1│  │Co-Agent 2│  │Co-Agent 3│  (max_concurrent)│
│  │ Model B  │  │ Model B  │  │ Model B  │                  │
│  │ Task: A  │  │ Task: B  │  │ Task: C  │                  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘                 │
│       │ Result       │ Result      │ Result                │
│       └──────────────┴─────────────┘                       │
│                      ▼                                     │
│              CoAgentRegistry                               │
└────────────────────────────────────────────────────────────┘
```

### Core Principles

| Principle | Description |
|-----------|-------------|
| **Isolation** | Co-agents don't affect main agent's personality or memory |
| **Read-Only Memory** | Co-agents get a snapshot but can't write back |
| **Own Limits** | Each co-agent has its own token counter and circuit breaker |
| **Security** | All security features (Guardian, path traversal checks) apply |
| **No User Interaction** | Co-agents only communicate via result channel |
| **Deterministically Stoppable** | Main agent can stop any co-agent via `context.Cancel()` |

---

## When to Use Co-Agents

### Ideal Use Cases

| Scenario | Example | Why Co-Agents? |
|----------|---------|----------------|
| **Parallel Research** | "Research Go 1.26 features, Docker best practices and Python CVEs at the same time" | 3x faster than sequential |
| **Multi-Server Analysis** | "Check logs on 5 servers" | Isolated error handling per server |
| **Data Aggregation** | "Compare prices from 4 different providers" | No influence from previous results |
| **Multi-Source Analysis** | "Extract data from PDF, website and API" | Specialized tools per source |
| **Data Processing** | "Process 10 files independently" | No blocking of main agent |
| **Code Review** | "Syntax, security, performance checks" | Different models per aspect |
| **A/B Testing** | "Compare two approaches" | Concurrent execution |

### Anti-Patterns

> [!WARNING]
> Co-agents are NOT suitable for:
> - **Tasks with dependencies** (Task B needs the result of Task A; co-agents do not communicate with each other)
> - **Context-sensitive operations** (where every step builds on the previous one)
> - **Very simple tasks** (the overhead is too high)
> - **Real-time interactions** (no user feedback during the execution)
> - **Memory-intensive operations** (resource contention)

---

## Configuration

> [!TIP]
> **Web UI first:** Open **Config → Agent behavior → Co-Agents** to enable the system, set concurrency limits, assign a provider, and configure specialists. YAML below is for headless or advanced setups.

### Web UI Setup
1. Open **Config → Agent behavior → Co-Agents**.
2. Enable co-agents and set **Max Concurrent** agents.
3. Configure the co-agent LLM provider (or leave empty to use the main provider).
4. Tune circuit breaker limits and optional **Budget Quota Percent**.
5. Enable or disable specialists (researcher, coder, designer, security, writer).
6. Save changes and restart AuraGo if needed.

### YAML Reference

```yaml
# Co-agent system (optional parallel helpers)
co_agents:
  enabled: false              # Enable co-agent system
  max_concurrent: 3           # Max parallel co-agents
  queue_when_busy: true       # Queue when all slots are busy
  max_context_hints: 6        # Max context hints per co-agent
  max_context_hint_chars: 180 # Max characters per context hint
  max_result_bytes: 100000    # Max result size in bytes (~100 KB)
  budget_quota_percent: 25         # Daily budget share for co-agents (0 = disabled)
  cleanup_interval_minutes: 10 # Automatic cleanup interval
  cleanup_max_age_minutes: 30 # Max age of completed co-agents

  # LLM configuration for co-agents
  llm:
    provider: ""                   # Provider ID (reference to a providers entry, e.g. "openrouter")
    base_url: ""                   # Empty = main provider
    api_key: ""                    # Empty = main provider API key
    model: ""                      # Empty = main model; e.g. "meta-llama/llama-3.1-8b-instruct:free"

  # Own limits per co-agent
  circuit_breaker:
    max_tool_calls: 12        # Max tool calls per task (default: 12)
    timeout_seconds: 300      # Max runtime per co-agent (default: 5 min)
    max_tokens: 0             # Token budget (0 = unlimited)

  # Retries after a failed start
  retry_policy:
    max_retries: 1            # Number of retries
    retry_delay_seconds: 5    # Wait time between attempts
    retryable_error_patterns: # Substring patterns for retryable errors
      - deadline exceeded
      - timeout
      - timed out
      - temporarily unavailable
      - temporary failure
      - rate limit
      - too many requests
      - connection reset
      - connection refused
      - connection aborted
      - broken pipe
      - eof
      - unavailable
      - network is unreachable

  # Specialist roles (each role: enabled, additional_prompt, cheatsheet_id, llm.provider, circuit_breaker)
  specialists:
    researcher:
      enabled: false
    coder:
      enabled: false
    designer:
      enabled: false
    security:
      enabled: false
    writer:
      enabled: false
```

### Defaults

| Parameter | Default | Description |
|-----------|---------|-------------|
| `enabled` | `false` | Disabled – must be enabled explicitly |
| `max_concurrent` | `3` | Concurrent co-agents |
| `queue_when_busy` | `true` | Queue when all slots are busy |
| `max_context_hints` | `6` | Max context hints |
| `max_context_hint_chars` | `180` | Max characters per hint |
| `max_result_bytes` | `100000` | Max result size (~100 KB) |
| `budget_quota_percent` | `25` | Budget share for co-agents |
| `cleanup_interval_minutes` | `10` | Cleanup interval |
| `cleanup_max_age_minutes` | `30` | Max age of completed agents |
| `max_tool_calls` | `12` | Tool calls per task |
| `timeout_seconds` | `300` | 5 minute timeout |
| `max_tokens` | `0` | Unlimited |

A queued co-agent waits at most `timeout_seconds` for a free slot. If no slot frees up in time it is marked `failed` and never occupies a slot. The `timeout_seconds` runtime budget starts when the co-agent leaves the queue.

### Delegated rights and limits

A child inherits its parent's tool and Agent Skill scopes. An explicitly empty scope allows nothing; role restrictions and current configuration may only narrow permissions. The original human request remains the authorization context, separate from the model-written assignment. External/private-content provenance and its expiry times survive delegation. Initialized databases and services remain available for permitted reads.

Researcher keeps Python data processing, including Python sandbox and Agent Skill scripts, but cannot use shell, sudo or remote shell. Designer cannot execute free code or Agent Skill scripts. Security keeps Shell/Python for analysis under the existing permissions and sandbox; these interpreters are not technically read-only. Registered skills retain their configured gates. Writer has no tools.

The resolved `max_tool_calls` is a hard bound even in Homepage workflows. `max_tokens` covers all accounted model responses across rounds and retries; exhaustion stops further work. Status counters accumulate while running and survive errors, timeout and cancellation. Budget/quota exhaustion blocks new starts, including queued work at promotion, but not status, results or an explicitly requested stop. Ending the parent's HTTP request does not stop a child.

`max_context_hint_chars` counts Unicode code points, with additional UTF-8-safe prompt byte/token limits. Both the child loop and its transport use the selected provider's identity and capabilities.

### Writer Specialist Default

The `writer` specialist uses a multilingual natural-writing default in `co_agents.specialists.writer.additional_prompt`. It helps the author co-agent avoid generic AI wording, preserve the requested language and register, and keep rewrites honest without inventing facts. Writer co-agents have no runtime tools and write from supplied material. Missing facts are returned to the main agent; the style prompt cannot grant tool access. Set the field to `""` to disable this default, or replace it with your own writing rules.

The compact guidance adapts [Humanizer 3.0](https://github.com/blader/humanizer/blob/main/SKILL.md): revise artificial contrasts, inflated claims, and repetitive closing lines while preserving the writer's voice. It adds German and multilingual conventions, protects quotations and technical literals, and silently checks for lost claims, invented details, and fresh formulaic phrasing before delivery. Updates preserve existing custom additional prompts. Attribution and the MIT license are in `THIRD_PARTY_NOTICES.md`.

### Model Selection

> [!TIP]
> Use a smaller, faster model for co-agents than for the main agent:

| Main Agent | Co-Agent (recommended) | Why |
|------------|------------------------|-----|
| GPT-4 | Llama-3.1-8B | Cost |
| Claude-3-Opus | Gemini-Flash | Speed |
| Arcee-Trinity | Qwen-2.5-7B | Local models |

---

## Spawning Co-Agents

### Spawn Operation

The main agent spawns co-agents via the `co_agent` tool with the `spawn` operation:

```json
{
  "action": "co_agent",
  "operation": "spawn",
  "task": "Research the latest Go 1.26 features. Use web_search and summarize the top 5 changes.",
  "context_hints": ["We are working on a backend project", "Focus on performance"]
}
```

### Success Response

```json
{
  "status": "ok",
  "co_agent_id": "coagent-1",
  "state": "running",
  "available_slots": 2,
  "message": "Co-Agent started. Use operation 'list' to check status and 'get_result' when completed."
}
```

The `message` text comes from the code unchanged. While the co-agent is queued, AuraGo sends `Co-Agent queued because all slots are busy. Use operation 'list' to monitor queue position.` instead.

### Status Check

```json
{
  "action": "co_agent",
  "operation": "list"
}
```

**Response:**
```json
{
  "status": "ok",
  "available_slots": 0,
  "max_slots": 3,
  "co_agents": [
    {
      "id": "coagent-1",
      "task": "Go 1.26 features...",
      "state": "completed",
      "runtime": "34.2s",
      "tokens_used": 2100,
      "tool_calls": 5
    },
    {
      "id": "coagent-2",
      "task": "Docker multi-stage best practices...",
      "state": "running",
      "runtime": "28.5s"
    }
  ]
}
```

### Get Result

```json
{
  "action": "co_agent",
  "operation": "get_result",
  "co_agent_id": "coagent-1"
}
```

If the co-agent is still queued or running, `get_result` waits server-side for a bounded interval. A running co-agent has not failed merely because no partial tokens are visible; non-streaming LLM calls may stay quiet until the provider responds.

**Response:**
```json
{
  "status": "ok",
  "co_agent_id": "coagent-1",
  "result": "## Go 1.26 Features\n1. Improved garbage collector..."
}
```

---

## Managing Co-Agents

### Available Operations

| Operation | Parameters | Description |
|-----------|------------|-------------|
| `spawn` | `task`, `context_hints`, `priority`, `output_schema` | Start a generic co-agent |
| `spawn_specialist` | `task`, `specialist`, `context_hints`, `priority`, `output_schema` | Start a specialist (`researcher`, `coder`, `designer`, `security`, `writer`) |
| `list` | — | Show all co-agents with status |
| `get_result` | `co_agent_id` | Wait briefly and get finished result or current terminal status |
| `stop` | `co_agent_id` | Cancel running co-agent |
| `stop_all` | — | Cancel all co-agents |

### Stop Co-Agent

```json
// Stop a single co-agent
{
  "action": "co_agent",
  "operation": "stop",
  "co_agent_id": "coagent-2"
}

// Stop all of them (emergency)
{
  "action": "co_agent",
  "operation": "stop_all"
}
```

### Co-Agent States

| State | Meaning | Possible actions |
|-------|---------|------------------|
| `queued` | Waiting for a free slot | `list` |
| `running` | Still running | `list`, `get_result`, `stop` only on explicit request |
| `completed` | Finished successfully | `get_result` |
| `failed` | An error occurred | `get_result` (shows the error) |
| `cancelled` | Cancelled manually | `list` |

---

## Use Cases and Examples

### Example 1: Parallel Research

**User request:**
> "Research in parallel: 1) Latest Go 1.26 features, 2) Docker multi-stage best practices, 3) Python 3.12 CVEs"

**Execution by the main agent:**

```json
// Spawn co-agent 1
{"action": "co_agent", "operation": "spawn", "task": "Research Go 1.26 features"}
→ coagent-1

// Spawn co-agent 2
{"action": "co_agent", "operation": "spawn", "task": "Research Docker multi-stage best practices"}
→ coagent-2

// Spawn co-agent 3
{"action": "co_agent", "operation": "spawn", "task": "Research Python 3.12 CVEs"}
→ coagent-3
```

**After completion:**
```json
{"action": "co_agent", "operation": "get_result", "co_agent_id": "coagent-1"}
{"action": "co_agent", "operation": "get_result", "co_agent_id": "coagent-2"}
{"action": "co_agent", "operation": "get_result", "co_agent_id": "coagent-3"}
```

**Total runtime:** ~35 seconds instead of ~90 seconds sequentially

### Example 2: Multi-Server Log Analysis

```json
// One co-agent per server
{"action": "co_agent", "operation": "spawn",
 "task": "Analyze /var/log/syslog on server01 for errors. Use ssh_execute."}

{"action": "co_agent", "operation": "spawn",
 "task": "Analyze /var/log/syslog on server02 for errors. Use ssh_execute."}

{"action": "co_agent", "operation": "spawn",
 "task": "Analyze /var/log/syslog on server03 for errors. Use ssh_execute."}
```

**Result:** a combined error report from all servers

### Example 3: Data Extraction from Different Sources

```json
// PDF analysis
{"action": "co_agent", "operation": "spawn",
 "task": "Extract all tables from report.pdf", "context_hints": ["Q4 financial report"]}

// Website scraping
{"action": "co_agent", "operation": "spawn",
 "task": "Scrape prices from example.com/products"}

// API call
{"action": "co_agent", "operation": "spawn",
 "task": "Call the REST API: GET api.example.com/v2/stats"}
```

**Example:** distribute 10 PDFs over 3-4 co-agents and merge the results.

---

## Limitations and Constraints

### Architectural Limits

| Limit | Value | Explanation |
|-------|-------|-------------|
| **Max Concurrent** | Configurable (default: 3) | Limits RAM/CPU usage |
| **Nested Co-Agents** | Forbidden | Co-agents cannot spawn sub-co-agents |
| **Memory Writes** | Forbidden | Co-agents cannot change memory/notes/KG |
| **Cron Jobs** | Forbidden | No access to the scheduler |
| **User Interaction** | None | Progress and results go to the registry |
| **Max tool calls** | 12 | Configurable |
| **Max runtime** | 300s | Configurable |
| **Max tokens** | Unlimited (0) | Configurable |

### Tool Blacklist

Co-agents **cannot** use:

| Tool | Restriction |
|------|-------------|
| `correct_memory`, `remember_learning` | Only the main agent may correct memory |
| `manage_memory`, `core_memory` | No writing (only `read`, `query`, `list`, `get`, `view_profile`) |
| `remember` | No storing of new facts |
| `manage_knowledge`, `knowledge_graph` | No write operations (only `query`, `search`, `get`, `get_node`, `get_neighbors`, `subgraph`) |
| `get_secret`, `secrets_vault` | No access to the secrets vault |
| `manage_notes`, `notes`, `todo` | Only `list` |
| `manage_journal`, `journal` | Only `list`, `search`, `get_summary` |
| `manage_plan` | Only `list`, `get` |
| `manage_appointments` | Only `list`, `get` |
| `manage_todos` | Only `list`, `get` |
| `co_agent`, `co_agents` | No recursion (no sub-co-agents) |
| `virtual_workspace`, `virtual_browser`, `virtual_computer_ui` | No access (workspaces and the virtual desktop belong to the main agent) |
| `browser_linux` | No access to the main agent's Linux browser |
| `code_studio_workspace` | No access to Code Studio SSH workspaces |
| `tubewatch` | Only `list_new`, `list_channels` |
| `follow_up` | No self-scheduling |
| `wait_for_event` | No access to wait-for-event scheduling |
| `question_user`, `request_vault_secret` | No questions to the user |
| `cron_scheduler`, `manage_schedule`, `schedule_cron` | No cron access |
| `manage_missions` | Only `list`, `get` and `status` |
| `manage_webhooks` | No webhook management |
| `manage_outgoing_webhooks` | Only `list` |
| `manage_updates` | Only `check` |
| `save_tool`, `create_skill_from_template`, `set_skill_documentation` | No new persistent tools or skills |
| `manage_daemon` | Only `list`, `status` |

Requests that arrive over A2A run as co-agents too, with more limits: they cannot write files with the file tools or the editors, the archive, PDF, image and media tools lose their write operations, and they cannot change the virtual desktop's generated code or homepage projects (those tools keep only their read operations), they cannot run shell commands, Python code, skills or saved tools, and their text is passed to the agent as isolated external data, never as the owner's request. Reading memory, the knowledge graph, the journal and notes, web tools and the other read operations stay open to a remote agent, other tools without a restriction, such as the Office tools, desktop notes and QR codes, stay open to a peer as well, so enable the A2A server only for peers you trust with that access.

Peers can inspect Docker resources, check Ansible status and inventory, and
list MCP servers and tools. Docker Compose, Ansible execution and MCP tool
invocation require a local agent.

They **can** use:
- Read operations (query_memory, search)
- Filesystem tools
- Web tools
- Execution tools (with same restrictions)

### Time Limits

Under **Config → Agent behavior → Co-Agents** → Circuit Breaker:

### YAML Reference
```yaml
# Default: 5 minutes per co-agent
circuit_breaker:
  timeout_seconds: 300
```

> [!WARNING]
> When a co-agent hits its timeout, it is killed hard. The result is then incomplete.

---

## Resource Management

### Memory Usage

| Component | Per Co-Agent | With 3 Concurrent |
|------------|--------------|------------------|
| LLM context | ~2-8 MB | ~6-24 MB |
| History (ephemeral) | ~1-4 MB | ~3-12 MB |
| Goroutine stack | ~2 KB | ~6 KB |
| **Total** | ~3-12 MB | ~9-36 MB |

Each co-agent:
- Gets its own in-memory history (ephemeral)
- Shares read-only access to databases
- Uses the same Python venv

**Recommendation:** Monitor RAM with `max_concurrent: 3` on systems with 4GB+ RAM.

### CPU Usage

- Co-agents run in their own goroutines (lightweight threads)
- Parallelism is managed by the Go scheduler
- CPU usage scales with the number of concurrent co-agents, the complexity of the tasks and the LLM response times
- LLM calls are network-bound, not CPU-bound

### Token Budget

Set `max_tokens` to prevent cost explosion.

> 🖥️ **Web UI:** **Config → Agent behavior → Co-Agents** → Circuit Breaker → **Max Tokens**.

### YAML Reference
```yaml
# Optional: token limit per co-agent
co_agents:
  circuit_breaker:
    max_tokens: 8000  # Cumulative budget for all model responses
```

---

## Security Considerations

### Applicable Security Features

| Feature | Applies to Co-Agents? | Implementation |
|---------|---------------------|----------------|
| Path traversal guards | ✅ Yes | Same `DispatchToolCall` code |
| Guardian | ✅ Yes | Same Guardian instance |
| Docker name validation | ✅ Yes | Same code in docker.go |
| HTTP client timeouts | ✅ Yes | Same clients/timeouts |
| Vault encryption | ✅ Yes | Same Vault instance |
| Shell execution sandbox | ✅ Yes | Same workspace restrictions |
| Circuit breaker | ✅ Yes | Own, configurable limits |
| Context timeout | ✅ Yes | `context.WithTimeout` per co-agent |

### Additional Safeguards

1. **Recursion guard:** no `co_agent` tool for co-agents
2. **Slot limit:** limits parallel execution
3. **Timeout:** hard time limit per co-agent
4. **Token budget:** optionally limitable
5. **No user contact:** progress is recorded internally; no questions to you
6. **Memory isolation:** write operations blocked by the tool blacklist

### Risk Analysis

| Risk | Severity | Mitigation |
|------|----------|------------|
| File overwrite conflict | Medium | Shared workspace = acceptable risk |
| Token budget exceeded | Medium | Token limit + timeout |
| Blocking shell process | Low | Timeout + process registry |
| Injection in results | Low | Main agent treats as plain text |
| Rate limiting | Medium | Max concurrent limit |

### Best Practices

- Use cheaper/faster model for co-agents
- Set reasonable timeouts
- Monitor token usage
- Don't exceed 3-5 concurrent agents
- Use read-only mode where possible

---

## Monitoring

### Web UI

Dashboard → **Tools** section → **Activity** card lists the co-agents:
- Task (or ID), with a specialist icon where one is set
- State: queued, running, completed, failed or cancelled
- Runtime, queue position and retry count

```text
┌─────────────────────────────────────────┐
│  Co-Agent Status                        │
├─────────────────────────────────────────┤
│  🟢 coagent-1  [completed]  34s         │
│  🟡 coagent-2  [running]    28s         │
│  🟡 coagent-3  [running]    22s         │
│                                         │
│  Slots: 0/3 occupied                    │
└─────────────────────────────────────────┘
```

### API

Co-agents have **no** dedicated `/api/co-agents` routes. Monitor them via:

> [!NOTE]
> The example uses `http://localhost:8088`. On an HTTPS installation (the default for fresh installs) replace the address with `https://localhost` or `https://localhost:8443` and add `-k` while the certificate is self-signed.

```bash
# Dashboard activity (includes coagents array)
curl http://localhost:8088/api/dashboard/activity

# Or via the co_agent tool:
# {"action":"co_agent","operation":"list"}
# {"action":"co_agent","operation":"get_result","co_agent_id":"coagent-1"}
```

### Logging

Co-agent activities are logged with `component=co-agent`:

```text
2026-03-08T10:30:00Z [co-agent] [co_id=coagent-1] Co-Agent started task="Research..."
2026-03-08T10:30:34Z [co-agent] [co_id=coagent-1] Co-Agent completed tokens=2100
2026-03-08T10:30:34Z [co-agent] [co_id=coagent-2] Co-Agent stopped (timeout)
```

### Operational Limits and Safety

| Area | Guidance |
|------|----------|
| Concurrency | Keep `max_concurrent` low until you know the token and CPU impact |
| Budgets | Assign explicit per-agent token limits and use circuit breakers |
| Tool access | Do not grant memory-writing, destructive, or nested co-agent capabilities unless required |
| Result handling | Treat co-agent results as supporting evidence, not automatically trusted truth |
| Long tasks | Prefer Mission Control, daemon skills, or `wait_for_event` for work that must survive long waits |

Specialists are best used for bounded, independently verifiable work: research, code review, security checks, writing drafts, and parallel data gathering. Avoid using them for tasks that require live user interaction or privileged changes.

### Metrics

| Metric | Source | Use |
|--------|--------|-----|
| Runtime | Registry | Performance analysis |
| Tokens used | Registry | Cost control |
| Tool calls | Registry | Efficiency measurement |
| Success rate | Logs | Reliability |

---

## Deep Dive: Co-Agent Lifecycle

```text
Main Agent                          Co-Agent Goroutine
    │                                      │
    ├─ spawn("Analyse X")                  │
    │   ├─ Snapshot authority; check quota │
    │   ├─ Independent cancel context     │
    │   ├─ Registry.Register() ──────────► │ Goroutine starts
    │   └─ return co_agent_id              │ ├─ Wait for slot if queued
    │                                      │ ├─ Recheck quota; start timeout
    │                                      │ ├─ Own provider/client + prompt
    │   ... Main agent keeps working ...   │ ├─ ExecuteAgentLoop()
    │                                      │ │  ├─ LLM Call
    ├─ list() ◄─ Status: "running"         │ │  ├─ Tool Dispatch
    │                                      │ │  ├─ LLM Call
    │                                      │ │  └─ Final Answer
    │                                      │ └─ Registry.Complete(result)
    │                                      │
    ├─ list() ◄─ Status: "completed"       │
    ├─ get_result(id) ◄─ Result            │
    └─ Merges result into the answer       │
```

### Resource Sharing

| Resource | Sharing model | Reason |
|----------|---------------|--------|
| **Config** | Independent provider/config snapshot | Own limits, personality disabled |
| **LLM client** | Own instance | Different model, own rate limits |
| **ShortTermMem** | Shared, read-only | SQLite is thread-safe |
| **LongTermMem** | Shared, read-only | VectorDB with RWMutex |
| **Vault** | Shared reference | Thread-safe, API keys needed |
| **HistoryManager** | Own instance | Ephemeral (not persisted) |
| **CronManager** | nil | No cron access |

---

## Troubleshooting

### Problem: "all 3 co-agent slots are occupied"

**Fix:**
```json
// Check running co-agents
{"action": "co_agent", "operation": "list"}

// Clean up old co-agents or wait
{"action": "co_agent", "operation": "stop_all"}
```

**Prevention:** Raise `max_concurrent` under **Config → Agent behavior → Co-Agents**:
```yaml
co_agents:
  max_concurrent: 5
```

### Problem: Co-Agent Hangs (Timeout)

**Symptom:** Status stays `running` with no progress

**Fix:**
```json
// Stop it manually
{"action": "co_agent", "operation": "stop", "co_agent_id": "coagent-X"}
```

**Prevention:** Lower `timeout_seconds` or `max_tool_calls` under **Config → Agent behavior → Co-Agents**:
```yaml
circuit_breaker:
  timeout_seconds: 120
  max_tool_calls: 8
```

### Problem: Result Is Empty

**Causes:**
1. Task was too vague
2. Co-agent hit its timeout
3. The LLM returned no content

**Debug:**
```json
// Give more context with context_hints
{"action": "co_agent", "operation": "spawn",
 "task": "...",
 "context_hints": ["Very precise instruction", "Expected format: Markdown list"]}
```

---

## Summary

| Aspect | Recommendation |
|--------|----------------|
| **Enable** | `co_agents.enabled: true` |
| **Model** | Cheaper/faster than the main agent |
| **Concurrency** | 3 for standard workloads, 5+ for servers |
| **Timeout** | 120–300 seconds depending on the task |
| **Token budget** | 0 (unlimited) or 8000+ when controlling cost |
| **Good for** | Parallel, independent tasks |
| **Avoid** | Dependent tasks, real-time interaction |

---

> [!TIP]
> **Next steps:**
> - **[Security](14-security.md)** – Configure co-agents safely
> - **[Configuration](07-configuration.md)** – Every parameter in detail
> - **[Tools](06-tools.md)** – Learn the available tools

---

**Previous Chapter:** [Chapter 14: Security](./14-security.md)
**Next Chapter:** [Chapter 16: Troubleshooting](./16-troubleshooting.md)
