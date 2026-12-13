# Chapter 12: Invasion Control

<p align="center">
  <a href="../images/manual-missions.webp"><img src="../images/manual-missions.webp" width="480" alt="AuraGo gopher with helpers at an autopilot bench"></a>
</p>

Eggs hatch on nests. The names are serious.

> **Web UI** and **REST API** only. Agent tools: `invasion_nests`, `invasion_tasks`, `invasion_artifacts`. The older name `invasion_control` stays compatible. There is no extra CLI.

Invasion Control deploys **AuraGo sub-agents** (Eggs) to remote or local targets (Nests). The master pushes a worker binary plus generated `config.yaml`, the Egg starts in **egg mode**, and connects back to the master over WebSocket.

> [!NOTE]
> Eggs are **LLM sub-agent configuration templates**, not shell scripts, cron jobs, or Docker image definitions. Nests and Eggs are stored in the invasion SQLite database, not in `config.yaml`.

---

## Table of Contents

1. [Concepts: Nests & Eggs](#concepts-nests--eggs)
2. [Prerequisites](#prerequisites)
3. [Web UI](#web-ui)
4. [Creating a Nest](#creating-a-nest)
5. [Creating an Egg](#creating-an-egg)
6. [Hatching (Deploying an Egg)](#hatching-deploying-an-egg)
7. [Hatch Status & Lifecycle](#hatch-status--lifecycle)
8. [Routing Options](#routing-options)
9. [Tasks, Artifacts & Messages](#tasks-artifacts--messages)
10. [Safe Reconfigure & Config History](#safe-reconfigure--config-history)
11. [Deployment Rollback & History](#deployment-rollback--history)
12. [Egg Mode (Worker Configuration)](#egg-mode-worker-configuration)
13. [Agent Tools: `invasion_nests`, `invasion_tasks`, `invasion_artifacts`](#agent-tools-invasion_nests-invasion_tasks-invasion_artifacts)
14. [REST API Reference](#rest-api-reference)
15. [Troubleshooting](#troubleshooting)
16. [Protocol Upgrade](#protocol-upgrade)
17. [Security Notes](#security-notes)
18. [Summary](#summary)

---

## Concepts: Nests & Eggs

### Nests (Deployment Targets)

A **Nest** describes *where* an Egg is deployed:

| Field | Values | Description |
|-------|--------|-------------|
| `access_type` | `ssh`, `docker`, `local` | How the master reaches the target |
| `deploy_method` | `ssh`, `docker_remote`, `docker_ssh`, `docker_local` | How the Egg binary is deployed |
| `docker_tls` | `""` (off), `tls`, `mtls` | `docker_remote` only: plain HTTP (default), TLS or mutual TLS to the Docker Engine |
| `route` | `direct`, `ssh_tunnel`, `tailscale`, `wireguard`, `custom` | How the Egg reaches the master WebSocket |
| `target_arch` | `linux/amd64`, `linux/arm64` | Binary architecture to deploy |
| `egg_id` | UUID | Assigned Egg template (required for hatch) |
| `hatch_status` | see below | Current deployment state |

Supported access types are **SSH**, **Docker API**, and **Local** only. Kubernetes is not implemented.

### Eggs (Sub-Agent Templates)

An **Egg** describes *how* the deployed worker behaves:

| Field | Description |
|-------|-------------|
| `name`, `description` | Human-readable labels |
| `model`, `provider`, `base_url` | LLM settings (used when `inherit_llm` is false) |
| `api_key_ref` | Vault reference for the Egg's API key |
| `inherit_llm` | Use the master's LLM config instead of Egg-specific fields (default: true) |
| `allowed_tools` | JSON array of tool IDs, e.g. `["shell","python"]` (empty = shell + python) |
| `allow_filesystem_write` | Egg filesystem write permission |
| `allow_network_requests` | Egg network access |
| `allow_unsandboxed_shell` | Egg shell execution without sandbox |
| `egg_port` | HTTP port on the target (default: `8099`) |
| `permanent` | Install as systemd service (`true`) or run once (`false`) |
| `include_vault` | Ship an encrypted vault export to the target: the Egg's API key and, for nests with **Copy this nest's secret into the egg vault**, the nest's own secret (use only on trusted hosts) |
| `active` | Whether the Egg can be assigned |

```text
┌─────────────────────────────────────────────────────────────┐
│  AuraGo Master (HQ)                                         │
│                                                             │
│  Eggs (templates)          Nests (targets)                  │
│  ├─ analytics-agent        ├─ prod-server (SSH)             │
│  ├─ edge-worker            ├─ docker-host (Docker API)      │
│  └─ inherit-llm-default   └─ local-docker (local)          │
│           │                         │                       │
│           └──────── Hatch ──────────┘                       │
│                     │                                       │
│                     ▼                                       │
│            Deployed Egg (egg_mode worker)                   │
│            connects via WS → /api/invasion/ws               │
└─────────────────────────────────────────────────────────────┘
```

---

## Prerequisites

### Web UI Setup
1. Open **Config → Networking & security → Web Config & Login** and ensure the Web UI/API is enabled (`web_config.enabled`).
2. Open **Invasion Control** at `/invasion` (radial menu) to manage nests and eggs.
3. To enable the REST API and the agent tools `invasion_nests`, `invasion_tasks` and `invasion_artifacts`, set `invasion_control.enabled: true` in YAML (no dedicated Config sidebar section yet).
4. Optionally adapt the database path `invasion_path` under **Config → System → Databases**.

### YAML Reference
```yaml
# config.yaml
web_config:
  enabled: true          # required for /api/invasion/* REST endpoints

invasion_control:
  enabled: false         # master switch for the Invasion REST API and the agent tools (default: false)
  readonly: false        # true = block hatch/stop/send_task/send_secret and other mutations

sqlite:
  invasion_path: ./data/invasion.db   # nests, eggs, tasks, deployment history
```

The Web UI page is always registered at `/invasion`. The REST API routes answer only with `invasion_control.enabled: true` (default `false`); otherwise they return HTTP 503 `Invasion Control is disabled` — including read requests. They also need `web_config.enabled` to be true and the invasion database to have initialized successfully.

When `invasion_control.readonly` is `true`, mutating API calls (hatch, stop, send-task, send-secret, safe-reconfigure, rollback, rotate-key, etc.) return HTTP 403.

---

## Web UI

Open **Invasion Control** at `/invasion` (also reachable from the radial menu).

The UI has **two tabs only**:

| Tab | Purpose |
|-----|---------|
| **Nests** | Manage deployment targets, assign Eggs, hatch, stop, reconfigure |
| **Eggs** | Manage sub-agent LLM configuration templates |

There is **no Deployments tab**. Deployment history is available via the REST API (`/api/invasion/nests/{id}/deployments`).

### Nest Card Actions

- **Edit** — connection settings, assigned Egg, deploy method, route
- **Hatch** — deploy the assigned Egg (when status is `idle`, `failed`, or `stopped`)
- **Stop** — stop the running Egg
- **Safe Reconfigure** — apply a whitelisted config patch without full redeploy
- **Config History** — view and roll back safe config revisions
- **Activate / Deactivate** — toggle `active`
- **Delete** — requires typing the exact nest name

### Egg Card Actions

- **Edit** — LLM settings, tools, port, permanent/vault/inherit flags
- **Activate / Deactivate**
- **Delete** — requires typing the exact egg name

---

## Creating a Nest

### Via Web UI

1. Open the **Nests** tab → **Create New**
2. Fill in the form:

| Field | Notes |
|-------|-------|
| Name | Required |
| Notes | Optional |
| Access Type | `SSH`, `Docker API`, or `Local` |
| Host / Port / Username | Required for SSH and Docker; hidden for Local unless the deploy method is `Docker (via SSH)` |
| Secret | SSH key or password; stored in vault (not returned by API). `Docker (Remote)` and `Docker (Local)` do not use it, so the field is hidden there unless a secret is stored, **Copy this nest's secret into the egg vault** is on, or you typed one |
| Copy this nest's secret into the egg vault | Off for new nests. With an Egg that has `include_vault`, copies this nest's secret (`nest_<id>`) into the Egg's vault, where the Egg can read it. Nests created before this option keep it on |
| Assign Egg | Select an Egg or leave empty |
| Deploy Method | `SSH`, `Docker (Remote)`, `Docker (via SSH)`, or `Docker (Local)` |
| Docker TLS | `Docker (Remote)` only: `Off`, `TLS` or `Mutual TLS`, plus CA / client certificate / key |
| Target Architecture | `linux/amd64` or `linux/arm64` |
| Route | How the Egg reaches the master WebSocket |
| Route Config | JSON, e.g. `{"tunnel_port":8443}` or a full WebSocket URL for `custom` |

3. Save, then use **Test Connection** (edit mode only) to validate reachability

### Via REST API

> [!NOTE]
> The examples use `http://localhost:8088`. On an HTTPS installation (the default for fresh installs) replace the address with `https://localhost` or `https://localhost:8443` and add `-k` while the certificate is self-signed. The routes require a session or a bearer token with the `admin` scope.

```bash
curl -X POST http://localhost:8088/api/invasion/nests \
  -H "Content-Type: application/json" \
  -d '{
    "name": "production-server-01",
    "access_type": "ssh",
    "host": "192.168.1.10",
    "port": 22,
    "username": "deploy",
    "secret": "-----BEGIN OPENSSH PRIVATE KEY-----\n...",
    "deploy_method": "ssh",
    "target_arch": "linux/amd64",
    "route": "direct",
    "active": true
  }'
```

Test the connection:

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/validate
```

Response:

```json
{
  "success": true,
  "message": "Connection successful (45ms)",
  "time_ms": 45
}
```

> [!TIP]
> Store SSH keys and passwords in the vault via the UI/API at creation time. Secrets are never included in list/get responses (`has_secret: true` indicates a stored credential).

REST field `export_nest_secret` (boolean): a create without it starts with `false`; an update without it keeps the current value. On the first start of this release, existing nests are set to `true`, so they keep copying their secret, and an `invasion.db` that already existed is first copied to `invasion.db.pre-export-nest-secret.bak` next to it.

### Transport Security for Docker Nests

Without **Docker TLS** (the default, see below), `Docker (Remote)` (`docker_remote`) talks to the Docker Engine API of the target over **plain HTTP** (default port `2375`). Every hatch and reconfigure copies the Egg's `config.yaml` into the container over that connection. The file contains the Egg shared key, the Egg vault key and, with `inherit_llm`, the master's LLM API key. Anyone who can read the traffic gets those secrets. Anyone who can reach the Engine port controls the remote Docker daemon, because an Engine without TLS does not authenticate callers.

Existing nests keep working. AuraGo warns about it in three places:
- in the nest form
- in the **Security Audit** panel of the configuration, as hint `invasion_docker_remote_plaintext`
- in the log, on every hatch and reconfigure

Use `Docker (Remote)` without TLS only on an isolated network, set **Docker TLS** on the nest, or switch the nest to `Docker (via SSH)` (the same container, see below) or to `SSH` (the binary). Both send every file through the encrypted SSH connection.

Switching a nest does not close the Engine's plain TCP listener. As long as `dockerd` runs with `-H tcp://…:2375`, anyone who reaches that port controls the Docker daemon. Remove that listener on the target host.

**Encrypted Docker (Remote).** Set **Docker TLS** on the nest:

| Docker TLS | Effect |
|------------|--------|
| Off (default) | Plain HTTP as before, default port `2375` |
| TLS | HTTPS. AuraGo verifies the Engine certificate against the CA you paste, or against the system certificates when the CA field is empty. Default port `2376` |
| Mutual TLS | As TLS, and AuraGo also presents a client certificate and key: the `dockerd --tlsverify` setup |

CA, client certificate and key are stored in the vault (`nest_docker_tls_<nest-id>`), never in the Invasion database, and the API never returns them. They are deleted with the nest or when TLS is switched off. AuraGo never skips certificate verification. `HTTP_PROXY` applies to plain nests, `HTTPS_PROXY` to TLS nests and `NO_PROXY` to both; through a proxy, TLS runs end to end.

REST fields: `docker_tls` (`""`, `"tls"`, `"mtls"`), `docker_tls_ca`, `docker_tls_cert`, `docker_tls_key`. An update without `docker_tls` keeps the current mode; empty PEM fields keep the stored material.

An empty CA field keeps a stored CA. To go back to the system certificates while staying on TLS, save twice: first with **Docker TLS** set to `Off`, which deletes the stored material, then with `TLS` and an empty CA field.

Before downgrading to a release without Docker TLS, switch TLS nests off or delete them. An older release ignores `docker_tls` and sends plain HTTP to the TLS port, so these nests stop working.

**Docker over SSH.** The deploy method `Docker (via SSH)` (`docker_ssh`) runs the same Egg container as `Docker (Remote)`. It reaches the Engine socket `/var/run/docker.sock` through an SSH connection built from the nest's host, port (default `22`), username and secret. Every request, including the config copy, is encrypted, and host keys are verified against `known_hosts` exactly as for SSH deploys.

Requirements on the target:
- the SSH user may use the Docker socket, for example as a member of the `docker` group. Membership in `docker` is equivalent to root on that host.
- `sshd` allows stream-local forwarding (`AllowStreamLocalForwarding`, default `yes`). `DisableForwarding yes` in `sshd_config` also refuses it, and so do `restrict` or `no-port-forwarding` on the key's line in `authorized_keys`.
- the Engine socket is `/var/run/docker.sock`. The path is fixed, so rootless Docker (socket under `$XDG_RUNTIME_DIR`) is not supported.
- the host key is in `~/.ssh/known_hosts` of the user that runs the AuraGo service, not of your own login. For a port other than `22` the entry is written as `[host]:port`, for example with `ssh-keyscan -p 2222 host >> ~/.ssh/known_hosts`.

Choose access type `SSH` for such nests. `Docker (via SSH)` ignores `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`: the SSH connection goes straight to the host.

| Error in Test Connection or `hatch_error` | Cause |
|-------------------------------------------|-------|
| `open /var/run/docker.sock: ssh: rejected: connect failed ("open failed")` | Either a forwarding policy refused the socket (`AllowStreamLocalForwarding no`, `DisableForwarding yes`, or `restrict` / `no-port-forwarding` in `authorized_keys`), or the socket is missing (Docker not running, rootless Docker) or the SSH user may not open it. OpenSSH answers both the same way; the target's `sshd` log shows `refused streamlocal port forward` only for a policy refusal |
| `negotiate Docker API: context deadline exceeded` | The SSH login, the socket open and the version answer did not finish within 20 seconds (the SSH login alone may take up to 10), see [Troubleshooting](#connection-refused--timeout) |

> [!WARNING]
> Older AuraGo versions treat unknown deploy methods as `SSH`. After a downgrade, a `docker_ssh` nest would deploy the binary over SSH instead of the container. Switch these nests to another method before downgrading.

---

## Creating an Egg

### Via Web UI

1. Open the **Eggs** tab → **Create New**
2. Configure:

| Field | Notes |
|-------|-------|
| Name | Required |
| Description | What this sub-agent does |
| Provider / Model / Base URL | Used when **Inherit LLM** is off |
| API Key | Stored in vault (`has_api_key` in API responses) |
| Egg Port | Default `8099` |
| Allowed Tools | JSON array, e.g. `["shell","python"]` |
| Permanent | Systemd service vs. one-shot run |
| Include Vault | Export master vault to target (security-sensitive) |
| Inherit LLM | Use master's LLM settings (default: on) |

### Via REST API

```bash
curl -X POST http://localhost:8088/api/invasion/eggs \
  -H "Content-Type: application/json" \
  -d '{
    "name": "edge-analytics",
    "description": "Lightweight analytics sub-agent",
    "inherit_llm": true,
    "egg_port": 8099,
    "allowed_tools": "[\"shell\",\"python\"]",
    "permanent": true,
    "active": true
  }'
```

Assign the Egg to a Nest (via UI dropdown or API):

```bash
curl -X PUT http://localhost:8088/api/invasion/nests/{nest-id} \
  -H "Content-Type: application/json" \
  -d '{"egg_id": "{egg-id}", "name": "production-server-01", ...}'
```

---

## Hatching (Deploying an Egg)

**Hatch** deploys the assigned Egg to the Nest:

1. Master generates a shared HMAC key and Egg `config.yaml` (with `egg_mode` enabled)
2. Binary (`linux/amd64` or `linux/arm64`), `resources.dat`, and config are transferred
3. Egg process starts on the target (systemd if `permanent`, otherwise one-shot). On an SSH nest, an Egg that still runs from an earlier hatch is replaced: the systemd service is restarted, and a one-shot process gets SIGTERM and up to 10 seconds to exit (then SIGKILL) before the new one starts
4. Egg connects to `ws[s]://<master>/api/invasion/ws` and authenticates
5. Master marks the nest `running` when the WebSocket connects

### Via Web UI

1. Ensure the Nest has an Egg assigned and is **active**
2. Click **Hatch** on the Nest card
3. Status updates automatically (`hatching` → `running` or `failed`)

### Via REST API

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/hatch
```

Response:

```json
{
  "status": "hatching",
  "nest_id": "...",
  "egg_id": "..."
}
```

Poll status:

```bash
curl http://localhost:8088/api/invasion/nests/{nest-id}/status
```

```json
{
  "nest_id": "...",
  "hatch_status": "running",
  "last_hatch_at": "2026-06-07T10:23:45Z",
  "hatch_error": "",
  "ws_connected": true,
  "telemetry": { "cpu_percent": 12, "mem_percent": 34, "uptime_seconds": 86400 }
}
```

Stop a running Egg:

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/stop
```

---

## Hatch Status & Lifecycle

### Nest `hatch_status` Values

| Status | Meaning |
|--------|---------|
| `idle` | No active deployment (initial state) |
| `hatching` | Deployment in progress |
| `running` | Egg deployed; WebSocket connected (or recently connected) |
| `failed` | Deployment or heartbeat failure (`hatch_error` has details) |
| `stopped` | Egg was stopped manually or lost connection |

Status transitions:

```text
idle ──Hatch──► hatching ──success──► running
                  │                      │
                  │ failure              ├── disconnect / stop ──► stopped
                  ▼                      │
               failed ◄── heartbeat timeout
                  │
                  └── Hatch again (from idle/failed/stopped)
```

The UI also shows:

- **WebSocket connected / disconnected** badge
- **Config drift / synced** badge (`desired_config_rev` vs `applied_config_rev`)
- **Telemetry** (CPU, memory, uptime) when connected

Heartbeat monitor: checks every 30 seconds; marks `failed` with `heartbeat timeout` after 90 seconds without a heartbeat.

---

## Routing Options

The `route` field controls how the deployed Egg reaches the master WebSocket (`/api/invasion/ws`):

| Route | Behavior |
|-------|----------|
| `direct` | Egg connects to nest `host` (or master host as fallback) |
| `ssh_tunnel` | Egg uses localhost; tunnel configured via `route_config` |
| `tailscale` | Egg connects via Tailscale IP/hostname |
| `wireguard` | Egg connects via WireGuard endpoint |
| `custom` | Full WebSocket URL in `route_config` |

For `docker_local` deployments, the master uses `host.docker.internal` so the container can reach the host.

Example `route_config` for SSH tunnel:

```json
{"tunnel_port": 8443}
```

Example `route_config` for custom route:

```text
wss://aurago.example.com/api/invasion/ws
```

---

## Tasks, Artifacts & Messages

Once an Egg is connected (`ws_connected: true`), the master can interact with it:

### Send a Task

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/send-task \
  -H "Content-Type: application/json" \
  -d '{"description": "Check disk usage and summarize", "timeout": 120}'
```

Task statuses: `pending` → `sent` → `acked` → `completed` / `failed` / `timeout`

```bash
curl http://localhost:8088/api/invasion/nests/{nest-id}/tasks
curl http://localhost:8088/api/invasion/tasks/{task-id}
```

### Send a Runtime Secret

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/send-secret \
  -H "Content-Type: application/json" \
  -d '{"key": "openrouter_api_key", "value": "sk-..."}'
```

Secrets are encrypted with the nest's shared key before transmission; the Egg decrypts them with the same key and stores them in its vault.

### Artifacts

Eggs can offer files back to the master:

- `POST /api/invasion/artifacts/offer` — Egg initiates upload (HMAC-signed)
- `POST /api/invasion/artifacts/upload/{token}` — Upload payload
- `GET /api/invasion/artifacts/{id}` — Download artifact

### Egg Messages

- `POST /api/invasion/messages` — Egg sends alerts/notifications to the master

Pending tasks are automatically re-sent after an Egg reconnects.

---

## Safe Reconfigure & Config History

**Safe Reconfigure** applies whitelisted changes to a running Egg without a full redeploy. Available in the Web UI (🔧 button) or via API:

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/safe-reconfigure \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gpt-4o-mini",
    "allowed_tools": ["shell", "python"],
    "allow_filesystem_write": true,
    "allow_network_requests": true
  }'
```

Allowed patch fields:

| Field | Description |
|-------|-------------|
| `inherit_llm` | Use the master's LLM config instead of the Egg's own fields (not combinable with `provider`, `base_url`, `model`) |
| `provider`, `base_url`, `model` | LLM settings (not combinable with `inherit_llm: true`) |
| `allowed_tools` | `shell`, `execute_shell_command`, `python`, `python_execute` |
| `allow_filesystem_write` | Agent filesystem write permission |
| `allow_network_requests` | Agent network access |
| `allow_unsandboxed_shell` | Unsandboxed shell permission |
| `allow_remote_shell` | Remote shell permission |
| `allow_self_update` | Self-update permission |

> [!WARNING]
> The Egg is restarted after applying changes.

View revision history:

```bash
curl "http://localhost:8088/api/invasion/nests/{nest-id}/config-history?limit=20"
```

Roll back an applied revision:

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/config-rollback \
  -H "Content-Type: application/json" \
  -d '{"revision_id": "{revision-id}"}'
```

Revision statuses: `pending`, `applying`, `applied`, `failed`, `rolled_back`

---

## Deployment Rollback & History

Deployment history is tracked per nest (API only, no UI tab):

```bash
curl http://localhost:8088/api/invasion/nests/{nest-id}/deployments
```

Deployment record statuses: `started`, `deployed`, `verified`, `failed`, `rolled_back`

Manual rollback to the previous deployment backup:

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/rollback
```

Rotate the master↔egg shared key on a connected nest:

```bash
curl -X POST http://localhost:8088/api/invasion/nests/{nest-id}/rotate-key
```

The Egg stores the new key in its vault and confirms it before the master commits the rotation. If the Egg rejects the rotation, the call returns `502` and the current key stays active; if it does not confirm in time, the call also returns `502` and the Egg is reconciled at its next connection (an Egg that stored the key anyway is accepted with it). The call returns `409` while a rotation is already in progress or still unresolved for this nest, or when the master's stored key and the live connection's key differ and cannot be reconciled (reconnect the Egg first). Tasks or secrets sent while a rotation is rejected or confirmed late are lost: the Egg drops the connection on the first message under the other key and reconnects, so resend them afterwards. Upgraded Eggs confirm that the key is stored, and the old key is retired at commit; an Egg on the previous binary can reconnect once with the old key within an hour (for example after a restart), but any reconnect under the new key first (a master restart, a network blip) retires the old key. Re-hatching a nest revokes every stored key, including pending and previous rotation keys. Update the master and all Eggs together for this release.

If a health check fails after deploy, the system attempts **automatic rollback**.

On an SSH nest the Egg lives in `~/.aurago-egg-<first 8 characters of the nest ID>` of the SSH user. The health check, the status and **Stop** look for a process of that user whose executable is that directory's `aurago`; an Egg that has exited fails the health check. A `permanent` Egg is the user unit `aurago-egg-<…>`, whose paths use `%h` (the user's home directory). Without `loginctl enable-linger <ssh-user>` (needs root), the user manager and a permanent Egg stop about 10 seconds after the user's last session ends, and start again with the next login.

---

## Egg Mode (Worker Configuration)

Deployed Eggs run with `egg_mode` enabled in their generated `config.yaml`. On worker instances: `egg_mode` only via YAML (`config.yaml`: master URL, egg/nest ID) — on the master, egg mode is set automatically during the hatch.

### YAML Reference
```yaml
egg_mode:
  enabled: true
  master_url: "wss://aurago.example.com/api/invasion/ws"
  shared_key: ""         # hex-encoded AES-256 key (set at deploy time)
  egg_id: ""
  nest_id: ""
  tls_pin_sha256: "<hex>" # written by the master for self-signed TLS
  tls_skip_verify: false  # legacy; only for configs written by older masters
```

For a master with self-signed TLS, the Egg pins the SHA-256 of the master's certificate on HTTP and WebSocket connections. The pin covers direct routes. A `custom` route through a TLS-terminating proxy (for example Cloudflare Tunnel) presents the proxy's certificate instead; the Egg accepts it when that certificate is trusted by the Egg host for the route's host name (a public CA, or a private CA installed in the host's trust store). Any other certificate is rejected. If the master had not written its certificate yet at hatch time, the Egg gets the legacy `tls_skip_verify: true` instead (the master logs a warning). The Egg logs a warning at startup when it has `tls_skip_verify` and no pin. In both cases a safe-reconfigure delivers the pin.

The master generates this configuration during hatch. You do not edit `egg_mode` manually for managed Eggs.

---

## Agent Tools: `invasion_nests`, `invasion_tasks`, `invasion_artifacts`

When `invasion_control.enabled` is true, the agent can manage nests, eggs, tasks and artifacts. The focused tools are `invasion_nests`, `invasion_tasks` and `invasion_artifacts`; `invasion_control` remains a compatible dispatch alias.

| Operation | Description |
|-----------|-------------|
| `list_nests`, `list_eggs` | List all records (no secrets) |
| `nest_status`, `egg_status` | Status lookup |
| `assign_egg` | Assign an Egg to a Nest |
| `hatch_egg`, `stop_egg` | Deploy or stop |
| `send_task`, `task_status`, `get_result` | Task management |
| `send_secret` | Send runtime secret to connected Egg |
| `list_artifacts`, `get_artifact`, `read_artifact` | Artifact access |
| `list_egg_messages`, `ack_egg_message` | Egg notifications |
| `upload_artifact`, `send_host_message` | Host → Egg communication |

See [Chapter 22: Internal Tools](22-internal-tools.md) for full parameter details.

---

## REST API Reference

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/invasion/nests` | GET, POST | List / create nests |
| `/api/invasion/nests/{id}` | GET, PUT, DELETE | Get / update / delete nest |
| `/api/invasion/nests/{id}/toggle` | POST | Enable/disable nest |
| `/api/invasion/nests/{id}/validate` | POST | Test connection |
| `/api/invasion/nests/{id}/hatch` | POST | Deploy assigned Egg |
| `/api/invasion/nests/{id}/stop` | POST | Stop running Egg |
| `/api/invasion/nests/{id}/status` | GET | Hatch status + telemetry |
| `/api/invasion/nests/{id}/send-task` | POST | Send task to connected Egg |
| `/api/invasion/nests/{id}/send-secret` | POST | Send encrypted secret |
| `/api/invasion/nests/{id}/tasks` | GET | Task history |
| `/api/invasion/nests/{id}/rotate-key` | POST | Rotate shared key |
| `/api/invasion/nests/{id}/rollback` | POST | Roll back deployment |
| `/api/invasion/nests/{id}/deployments` | GET | Deployment history |
| `/api/invasion/nests/{id}/safe-reconfigure` | POST | Apply safe config patch |
| `/api/invasion/nests/{id}/config-history` | GET | Config revision history |
| `/api/invasion/nests/{id}/config-rollback` | POST | Roll back config revision |
| `/api/invasion/eggs` | GET, POST | List / create eggs |
| `/api/invasion/eggs/{id}` | GET, PUT, DELETE | Get / update / delete egg |
| `/api/invasion/eggs/{id}/toggle` | POST | Enable/disable egg |
| `/api/invasion/tasks/{id}` | GET | Get task by ID |
| `/api/invasion/artifacts/offer` | POST | Egg artifact offer |
| `/api/invasion/artifacts/upload/{token}` | POST | Upload artifact |
| `/api/invasion/artifacts/{id}` | GET | Download artifact |
| `/api/invasion/messages` | POST | Egg message ingestion |
| `/api/invasion/ws` | WS | Egg ↔ master bridge |

---

## Troubleshooting

### Connection Refused / Timeout

1. Verify the target is reachable (`ping`, `ssh`)
2. Check firewall rules and correct port (22 for SSH and Docker via SSH, 2375 for Docker API, 2376 for Docker API with TLS)
3. Run **Test Connection** or `POST .../validate`
4. For SSH nests, ensure a secret is configured
5. `Docker (via SSH)` fails with `negotiate Docker API: context deadline exceeded`: the Docker API version check at the start of every operation includes the SSH login and the socket open. It allows 20 seconds; the SSH login alone may take up to 10 of them. Reverse DNS lookups (`UseDNS yes`), PAM or LDAP delays or a high-latency link can make the login slower. Speed up the login on the target, for example with `UseDNS no`, or use another deploy method.

### Authentication Failed

1. Verify username and SSH key/password
2. Check key permissions locally (`chmod 600`)
3. Confirm `authorized_keys` on the target

### Hatch Failed

1. Check `hatch_error` on the nest (UI or `GET /api/invasion/nests/{id}`)
2. Ensure the correct `target_arch` binary exists on the master
3. For Docker deployments, verify daemon access and `deploy_method`
4. Review server logs for deployment details
5. If a hatch fails before AuraGo sent the new egg configuration, AuraGo keeps the egg's previous shared key, so an egg that still runs keeps reconnecting. This covers a failed image pull, a refused container create and, for SSH nests, failures up to the binary upload. If the hatch fails later, or its health check fails and AuraGo rolls back to the previous egg, that egg cannot reconnect until a hatch succeeds.

### Egg Not Connecting (Stuck at `running` but `ws_connected: false`)

1. Verify `route` and `route_config` — the Egg must reach the master WebSocket
2. For `docker_local`, ensure the container can reach `host.docker.internal`
3. For HTTPS masters with self-signed TLS, check `tls_pin_sha256` in the Egg's config (the Egg logs "master certificate matches neither the pinned fingerprint nor a trusted chain"). After regenerating the master certificate: restart the master, then run a safe-reconfigure for each Egg so it receives the new pin. A `custom` route through a TLS-terminating proxy is accepted only when the proxy's certificate is trusted by the Egg host (public CA, or the private CA installed in the host's trust store); the pin covers the direct routes
4. Check firewall rules on the master port

### Heartbeat Timeout → `failed`

The Egg lost its WebSocket connection or stopped responding. Re-hatch or investigate the remote process.

| Error | Likely cause | Fix |
|-------|--------------|-----|
| `No egg assigned` | Missing `egg_id` | Assign an Egg before hatching |
| `Hatch already in progress` | Concurrent hatch | Wait for current hatch to finish |
| `No active WebSocket connection` | Egg offline | Re-hatch or check remote process |
| `Shared key not found` | Missing deploy state | Re-hatch the nest |

---

## Protocol Upgrade

Master and Eggs must both support protocol v2. An older peer is refused with
`invasion_protocol_upgrade_required`; update both binaries and restart or re-hatch
the affected Egg. There is no legacy authentication fallback. Keep clocks synchronized.
Every connection uses a fresh challenge and signed identities, message IDs and
ordered sequence numbers; captured messages cannot authenticate another connection.
Use WSS or an authenticated encrypted network for confidentiality. SSH deployment
and reconfiguration send private files over encrypted stdin and publish them atomically.

## Security Notes

> [!IMPORTANT]
> - Store SSH keys, passwords, and API keys in the vault — never in chat logs or plain config
> - `include_vault` ships encrypted vault data to the target; use only on trusted hosts
> - **Copy this nest's secret into the egg vault** gives the Egg the password or SSH key the master uses to log in to its host. It is off for new nests; switch it off for older nests whose Egg does not need it. Switching it off takes effect at the next hatch; a deployed Egg keeps its copy until then.
> - `inherit_llm` copies the master's API key into the Egg config — the Egg host must be trusted
> - Use `invasion_control.readonly: true` for monitoring-only setups
> - Rotate shared keys with `/rotate-key` if compromise is suspected
> - `Docker (Remote)` over plain HTTP sends Egg secrets in clear text; use it only on isolated networks, set Docker TLS, or switch to `Docker (via SSH)` or `SSH`

---

## Summary

| Feature | Availability |
|---------|--------------|
| **Web UI** (`/invasion`) | ✅ Nests + Eggs tabs |
| **REST API** | ✅ Complete |
| **CLI commands** | ❌ Not implemented |
| **SSH deployment** | ✅ `access_type: ssh`, `deploy_method: ssh` |
| **Docker deployment** | ✅ `docker_remote`, `docker_ssh`, `docker_local` |
| **Kubernetes** | ❌ Not implemented |
| **Deployments tab** | ❌ API only (`/api/invasion/nests/{id}/deployments`) |

### Next Steps

- **[Chapter 11: Mission Control](11-missions.md)** — Schedule agent tasks; remote missions can target connected Eggs
- **[Chapter 13: Dashboard](13-dashboard.md)** — Overview of system health
- **[Chapter 21: API Reference](21-api-reference.md)** — Full API listing
- **[Chapter 22: Internal Tools](22-internal-tools.md)** — `invasion_control` tool details

---

**Previous Chapter:** [Chapter 11: Mission Control](./11-missions.md)
**Next Chapter:** [Chapter 13: Dashboard](./13-dashboard.md)
