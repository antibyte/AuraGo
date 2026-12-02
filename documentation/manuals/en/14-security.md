# Chapter 14: Security

<p align="center">
  <a href="../images/manual-security.webp"><img src="../images/manual-security.webp" width="560" alt="AuraGo gopher beside a brass vault with the Danger Zone lever off"></a>
</p>

Vault closed, jail on, Danger Zone on purpose. Personality does not change that.

> [!WARNING]
> **Critical:** AuraGo executes code on your system. Proper security configuration is not optional but mandatory.

---

## Table of Contents

1. [The AES-256 Vault](#the-aes-256-vault)
2. [LLM Guardian](#llm-guardian)
3. [Sudo](#sudo)
4. [Web UI Authentication](#web-ui-authentication)
5. [Setting Up Password Protection](#setting-up-password-protection)
6. [Enabling Two-Factor Authentication (2FA)](#enabling-two-factor-authentication-2fa)
7. [Danger Zone – Capability Gates](#danger-zone--capability-gates)
8. [Agent Filesystem and Docker Isolation](#agent-filesystem-and-docker-isolation)
9. [Read-Only vs Read-Write Mode](#read-only-vs-read-write-mode)
10. [File Locks and Instance Prevention](#file-locks-and-instance-prevention)
11. [Rate Limiting](#rate-limiting)
12. [Ingress Trust and Public Boundaries](#ingress-trust-and-public-boundaries)
13. [Outbound Requests and Host Execution](#outbound-requests-and-host-execution)
14. [Security Best Practices](#security-best-practices)
15. [Vault Management](#vault-management)
16. [Incident Response](#incident-response)
17. [Deep Dive: Cryptographic Implementation](#deep-dive-cryptographic-implementation)
18. [Public Access](#public-access)
19. [Summary](#summary)

---

## The AES-256 Vault

The vault is the heart of AuraGo's security architecture. All sensitive data – API keys, passwords, tokens – is stored encrypted here.

### Technical Details

```text
┌─────────────────────────────────────────────────────────┐
│                    AES-256-GCM Vault                    │
├─────────────────────────────────────────────────────────┤
│  • Encryption: AES-256 in GCM mode                     │
│  • Key length: 256 Bit (64 hex characters)             │
│  • Nonce: 96 Bit, randomly generated per operation     │
│  • Authentication: Galois/Counter Mode (AEAD)          │
│  • File locking: Prevents parallel access              │
└─────────────────────────────────────────────────────────┘
```

### What Is Stored in the Vault?

| Category | Examples |
|----------|----------|
| **API Keys** | OpenRouter, OpenAI, Google Workspace |
| **Credentials** | SMTP/IMAP passwords, database passwords |
| **Tokens** | OAuth refresh tokens, bot tokens |
| **Internal** | Master key derivatives, session secrets |

> [!TIP]
> The vault is stored in `data/vault.bin`. The master password (64 hex characters) is read from the `AURAGO_MASTER_KEY` environment variable.

### Agent Access to the Vault

> 🔒 **Important Security Note:**
>
> The agent **never** has direct access to secrets stored in the vault for internal integrations and tools. It cannot read or retrieve these secrets.
>
> **Exception:** Secrets that the agent **created itself** (e.g., via chat or API) can be retrieved and managed by it at any time.
>
> The application (not the agent) loads vault secrets at runtime and securely injects them into the appropriate tools without the agent ever seeing the plaintext values.

### Initializing the Vault

```bash
# Generate master key (only once)
openssl rand -hex 32
# Output: a1b2c3d4e5f6... (64 characters)

# Set as environment variable
export AURAGO_MASTER_KEY="your-generated-key"

# Start AuraGo – vault will be created automatically
./aurago
```

## LLM Guardian

An optional second model looks at tool calls and untrusted content before dispatch. Personality never bypasses it.

### How It Works

```text
┌─────────────────────────────────────────────────────────────┐
│                     LLM Guardian Flow                       │
├─────────────────────────────────────────────────────────────┤
│  1. Agent generates a tool call                              │
│  2. Guardian analyzes the call with a dedicated LLM          │
│  3. A risk score is computed (0-100)                        │
│  4. High risk or quarantine: the tool is not executed       │
│  5. Only an allow verdict executes the tool                 │
└─────────────────────────────────────────────────────────────┘
```

### What Gets Monitored

| Category | Examples |
|----------|----------|
| **Tool calls** | Dangerous shell commands, data deletion, system changes |
| **External data** | Prompt injection attempts, malicious content |
| **Files** | Malware, suspicious attachments |
| **Emails** | Phishing attempts, suspicious content |

### Configuration

### Web UI Setup
1. Open **Config → Security → LLM Guardian**.
2. Enable the Guardian, pick provider and check level.
3. Store API keys in the vault.
4. Save and restart if prompted.

### YAML Reference
```yaml
llm_guardian:
  enabled: false                     # Enable the Guardian
  provider: ""                       # Provider ID (reference to a providers entry)
  model: ""                          # Model override (empty = provider default)
  default_level: "medium"            # Default check level (low | medium | high | strict)
  fail_safe: "block"                 # Behavior on Guardian errors: block | quarantine | allow
  cache_ttl: 300                     # Cache validity in seconds
  max_checks_per_minute: 60         # Max checks per minute
  tool_overrides: {}                 # Tool-specific level overrides
  allow_clarification: false         # Allow follow-up questions to the user
  scan_documents: false              # Scan uploaded documents
  scan_emails: false                 # Scan incoming emails
```

> [!NOTE]
> The LLM Guardian uses the provider system. Create a dedicated provider entry for the Guardian and reference it via the `provider` ID.

`scan_emails` and `scan_documents` are opt-in checks and disabled by default. Once either is enabled, their ingress paths accept content only on an explicit allow. Scanner errors, incomplete coverage, and size-limit overflow quarantine the original; an authorized agent target receives only a fixed safe notice. This ingress rule is independent of `fail_safe` and cannot be switched to allow by setting it to `allow` or `quarantine`.

### Check Levels

| Level | Description | Use case |
|-------|-------------|----------|
| `low` | Basic checking | Development, testing |
| `medium` | Standard checking (default) | Normal use |
| `high` | Intensified checking | Production environments |
| `strict` | Maximum checking | High-security environments |

### Fail-Safe Behavior

| Value | Description |
|-------|-------------|
| `block` | On Guardian errors the tool call is blocked (default) |
| `quarantine` | On Guardian errors the tool call is not executed; the model receives a fixed notice without the scanner reason |
| `allow` | On Guardian errors the tool call is allowed |

### Best Practices

- Use a **dedicated provider** for the Guardian (not the main LLM)
- Pick a **fast, inexpensive model** for real-time scans
- Configure **exceptions** for frequent, harmless operations
- Watch the **Guardian logs** for suspicious patterns

`fail_safe: block` is the closed default; MeshCore and other untrusted inlets still fail closed even if a global allow is set.

## Sudo

`/sudopwd` stores the password in the vault. `sudo_enabled` must be on. `sudo_unrestricted` is a second gate and needs a systemd unit without `ProtectSystem=strict`. Writes outside the install directory stay denied until both are true.

### Security Concept

```text
┌─────────────────────────────────────────────────────────────┐
│                   Sudo Execution Flow                       │
├─────────────────────────────────────────────────────────────┤
│  1. User sets the sudo password with /sudopwd               │
│  2. Password is stored securely in the vault                │
│  3. Password never appears in chat or logs                   │
│  4. Commands run with sudo                                   │
│  5. Automatic timeout after a configurable time              │
└─────────────────────────────────────────────────────────────┘
```

### Setup

#### Step 1: Store the sudo password in the vault

```bash
# Type in chat
/sudopwd

# Or directly in the vault under the key "sudo_password"
```

#### Step 2: Enable sudo in the Web UI

### Web UI Setup
1. Open **Config → Danger Zone**.
2. Enable **Sudo Execution** and set the timeout.
3. Save.

### YAML Reference
```yaml
agent:
  sudo_enabled: true           # Allow sudo execution
  sudo_timeout_minutes: 10     # Timeout after 10 minutes
```

### Usage

```text
You: /sudopwd
Agent: 🔐 Sudo password stored securely in the vault.

You: Install the nginx package
Agent: 🛠️ Shell: sudo apt install nginx -y
       ✅ Package installed successfully
```

### Security Notes

> [!IMPORTANT]
> - The sudo password is **never** shown in chat or logged
> - It is stored only in the encrypted vault
> - The password only reaches `sudo -v`; commands run with `sudo -n` and a closed stdin. This needs sudo timestamp caching enabled (`timestamp_timeout` ≠ 0) or a NOPASSWD rule for the AuraGo user
> - Sudo mode has an **automatic timeout**
> - Every sudo execution is recorded in the **journal**
> - Combine sudo with the **LLM Guardian** for extra safety

### Read-Only Mode

For especially sensitive systems sudo can be disabled entirely (**Config → Danger Zone**):

### YAML Reference
```yaml
agent:
  sudo_enabled: false          # No sudo execution allowed
```

In this case sudo commands are rejected with an error message.

## Web UI Authentication

AuraGo ships a layered authentication system for the web interface.

### Overview of Auth Methods

| Method | Strength | Use case |
|--------|----------|----------|
| **Password (bcrypt)** | High | Baseline protection for the web UI |
| **TOTP 2FA** | Very high | Extra protection for external access |
| **Session cookies** | High | Stateless authentication |
| **IP rate limiting** | Medium | Brute-force protection |

### Bcrypt Password Hashing

- **Algorithm:** bcrypt with cost factor 12
- **Salt:** Automatic, unique per password
- **Cost:** ~250 ms per hashing operation (protection against rainbow tables)

### TOTP (Time-Based One-Time Password)

- **Standards:** RFC 6238 / RFC 4226
- **Time window:** 30 seconds
- **Tolerance:** ±1 window (90 second grace period)
- **QR code:** Compatible with Google Authenticator, Authy, Bitwarden

---

## Setting Up Password Protection

### Step 1: Initial Configuration

### Web UI Setup
1. Open **Config → Server → Web Config & Login**.
2. Enable login protection, session timeout and rate limiting.
3. Set the password and optionally TOTP via `POST /api/auth/password` and `POST /api/auth/totp/setup` (or directly in the web UI).
4. Save.

### YAML Reference
```yaml
# config.yaml
auth:
    enabled: true
    session_timeout_hours: 24
    totp_enabled: false
    max_login_attempts: 5
    lockout_minutes: 15
```

The password hash, TOTP secret and session secret are stored in the **vault** (`auth_password_hash`, `auth_totp_secret`, `auth_session_secret`), not in `config.yaml`. Set them through the web UI (**Config → Server → Web Config & Login** or `/auth/login`) or the API (`POST /api/auth/password`, `/api/auth/totp/setup`).

### Step 2: Set the Password in the Web UI

1. Start AuraGo with `auth.enabled: true`
2. Open the web UI (`http://localhost:8088`)
3. You are redirected to the setup page automatically
4. Choose a strong password (at least 12 characters, mixed character sets)

> [!WARNING]
> Without a configured password, authentication is disabled automatically to prevent a lockout!

### Hashing a Password Manually (CLI)

If you want to set the password directly in `config.yaml`:

```bash
# With Python
python3 -c "import bcrypt; print(bcrypt.hashpw(b'your-password', bcrypt.gensalt(12)).decode())"

# With Node.js
node -e "const bcrypt = require('bcrypt'); console.log(bcrypt.hashSync('your-password', 12))"
```

---

## Enabling Two-Factor Authentication (2FA)

### Prerequisites

- Password authentication is configured
- A TOTP app is installed (Google Authenticator, Authy, …)

### Setup

1. **Enable it in the web UI:** **Config → Server → Web Config & Login** → enable TOTP, or in the YAML reference:
   ```yaml
   auth:
       totp_enabled: true
       totp_secret: ""              # Generated automatically
   ```

2. **Restart AuraGo**

3. **Scan the QR code:**
   - Open the login page `/auth/login` and follow the TOTP setup wizard (or call `POST /api/auth/totp/setup` directly for the QR code)
   - Scan the displayed QR code with your authenticator app
   - Confirm with `POST /api/auth/totp/confirm` and the 6-digit code

### Important Notes on 2FA

> [!IMPORTANT]
> **Save a backup code!:** If you lose access to your authenticator, you cannot log in without the TOTP secret. Export the secret from the config or store it separately.

```yaml
# Backup: keep this value safe!
auth:
    totp_secret: "JBSWY3DPEHPK3PXP"    # Base32-encoded secret
```

## Danger Zone – Capability Gates

The Danger Zone allows granular control over what the agent can do.

### Agent Capability Gates

> 🖥️ **Web UI:** Open **Config → Danger Zone** for `agent.allow_*` capability gates. Per-integration **Read-only** toggles are on each integration's own Config page (e.g. **Config → Docker**, **Config → Home Assistant**).

Danger Zone toggles live under `agent.allow_*`:

### YAML Reference
```yaml
agent:
  allow_shell: false
  allow_python: false
  allow_unsafe_host_execution: false   # additionally required for Windows shell and host Python
  allow_unsandboxed_shell: false       # lets the Linux/macOS host shell run without a sandbox
  allow_filesystem_write: false
  allow_network_requests: false
  allow_remote_shell: false
  allow_self_update: false
  allow_mcp: false
  allow_package_manager: false   # also requires package_manager.enabled
  sudo_enabled: false
  sudo_unrestricted: false
```

Per-integration read-only mode uses top-level `readonly` flags, e.g.:

```yaml
docker:
  enabled: true
  readonly: true     # list/inspect only
home_assistant:
  enabled: true
  readonly: true     # get_states only
tools:
  web_scraper:
    enabled: false   # outbound page scraping into agent context; enable deliberately (replaces deprecated agent.allow_web_scraper)
```

`docker.allow_host_access` is the Docker counterpart of a Danger Zone gate: it decides whether agent `docker compose up/create/build` may use the host (binds outside the workspace, `/var/run/docker.sock`, devices, privileged mode, host namespaces). Existing configurations keep it `true`, fresh installs start with `false`; the security check warns while it is on. Without it, agent Compose also runs with a minimal environment that holds none of AuraGo's variables. Details: [Docker Integration](08-integrations.md#docker-integration).

### Integration Capabilities

| Integration | Read-Only Mode | Effect |
|-------------|---------------|--------|
| Docker | true | List containers only, no start/stop |
| Home Assistant | true | View states only, no control |
| Email | true | Read only, no sending |

### Interface

In the Web UI (Configuration → Danger Zone):
- Toggle switches for each capability
- Red indicators for dangerous features
- Confirmation dialogs for critical changes

## Agent Filesystem and Docker Isolation

Two additional default boundaries limit what the agent can reach regardless of tool permissions:

- **Workspace jail:** agent file access (filesystem and file-editor tools) is jailed to `agent_workspace`. From the working directory, `../skills` and `../tools` stay reachable; attempts such as `../../config.yaml` or `data/` fail path resolution. Defense-in-depth additionally blocks protected system paths (data directory, `config.yaml`, vault, SQLite databases, `.env`, and the master key file) case-insensitively and with symlinks resolved. Files served under `/files/` follow symlinks and junctions only while they stay inside the served directory; links leaving `agent_workspace` or a media directory are not served.
- **Docker inspect redaction:** agent `docker inspect` output redacts `AURAGO_*` environment variables and keys ending in `_PASSWORD`, `_SECRET`, `_TOKEN`, `_API_KEY`, `_ACCESS_KEY`, `_PRIVATE_KEY`, or `_MASTER_KEY`. The AuraGo app container itself (compose service `aurago`) is hidden from inspect, lifecycle, log, exec, and copy access, and the managed Garage container is invisible as well.

## Read-Only vs Read-Write Mode

### Comparison

| Aspect | Read-only | Read-write |
|--------|-----------|------------|
| **Security** | 🔒 Very high | 🔓 Higher risk |
| **Usefulness** | Limited | Full |
| **Typical use** | Monitoring, research | Automation, control |
| **Error message** | "Tool is in read-only mode" | – |

### Granular Control

Per integration under **Config → Integrations → …** (toggle **Read-only**):

### YAML Reference
```yaml
# Example: safe configuration for monitoring
docker:
    enabled: true
    readonly: true              # Show containers, do not change them

home_assistant:
    enabled: true
    readonly: true              # Read temperature, do not control heating

email:
    enabled: true
    readonly: true              # Read mail, do not send

# The agent can still:
# - read and write files in the workspace
# - run web searches
# - execute Python code
```

---

## File Locks and Instance Prevention

AuraGo uses several locking mechanisms to prevent data corruption and race conditions.

### Vault File Lock

```go
// Internal mechanism
fileLock := flock.New(vaultFile + ".lock")
// Locks during read/write operations
```

- **File:** `data/vault.bin.lock`
- **Purpose:** Prevents concurrent vault access
- **Timeout:** None - blocks until released

### Instance Lock

```text
┌─────────────────┐
│  aurago.lock    │  ← Prevents parallel AuraGo instances
└─────────────────┘
```

- **File:** `data/aurago.lock` (the agent loop is guarded by `agent.lock` the same way)
- **Purpose:** Prevents multiple AuraGo processes from running at once
- **Cleanup:** Removed automatically on clean shutdown

> [!WARNING]
> If AuraGo crashes, the lock file may remain. Remove it manually: `rm data/aurago.lock`

## Rate Limiting

Protects against brute force and overload.

### Default Configuration

### Web UI Setup
1. Open **Config → Web Config & Login**.
2. Set **Max Login Attempts** and **Lockout Minutes**.
3. Save.

### YAML Reference
```yaml
# Config (in auth section)
auth:
  max_login_attempts: 5
  lockout_minutes: 15
```

### How It Works

| Attempt | Action |
|---------|--------|
| 1-4 | Error counted, login still possible |
| 5 | Account locked for 15 minutes |
| After lockout | Counter resets |

### Checking Lockout Status

```bash
# Visible in the log:
# [Auth] IP 192.168.1.100 locked out until 2026-03-08T14:30:00
```

> [!TIP]
> Behind a reverse proxy (nginx, Traefik), `X-Forwarded-*` headers count only when `server.https.behind_proxy: true` is set **and** the immediate peer is listed in `server.https.trusted_proxy_cidrs`. Without this, client-supplied forwarding claims are discarded. Details below under [Ingress trust](#ingress-trust-and-public-boundaries).

---

## Ingress Trust and Public Boundaries

AuraGo treats inbound headers, embed access, and WebSocket origins explicitly instead of trusting them:

- **Forwarding headers:** `X-Forwarded-Host`, `X-Forwarded-Proto`, and the client IP count only when `server.https.behind_proxy: true` **and** the immediate TCP peer is in `server.https.trusted_proxy_cidrs` (a list of proxy IPs/CIDRs). Everything else is client-controlled and ignored.

```yaml
server:
  https:
    behind_proxy: true
    trusted_proxy_cidrs: ["192.168.1.10", "10.0.0.0/24"]
```

- **Auth-off exception:** Starting AuraGo without login (`auth.enabled: false`) while any remote listener is configured requires an explicit `auth.allow_unauthenticated_remote: true` at startup and config save. The exception never opens `/speech-lab/` — that proxy requires a real AuraGo session regardless of the auth setting. Configured inbound webhook and integration authentication stays active as well.
- **Auth-off host checks:** Requests still require an IP literal, localhost, the local machine name or an explicitly configured trusted hostname, including reads and native clients without an Origin header. A matching Origin on an arbitrary hostname or an unvalidated Bearer does not bypass this DNS-rebinding protection.
- **Desktop embed tickets:** Media and file references in desktop embeds go through `/desktop-ticket/<ticket>/...`. The short-lived ticket carries credentials in a path segment, is stripped before routing and access logging, and is scoped to desktop file paths (`/files/desktop/`) or the printer camera streams; query tokens are rejected.
- **Speech Lab browser:** `/speech-lab/` requires an AuraGo session; writes and the WebSocket Origin must be same-origin, and the backend must be a configuration-owned private address. AuraGo credentials are stripped by the proxy; in external mode only the server-side `speech_lab.browser_backend_url` points to the s2s web backend — never a legacy URL in the browser.
- **CSP:** The main UI at `/` carries a report-only Content Security Policy without `unsafe-inline`; desktop apps keep their own stricter policy.

---

## Outbound Requests and Host Execution

### SSRF Protection for Outbound HTTP

`api_request`, the web scraper, and public provider probes during Setup use an SSRF-protected client: DNS resolution selects a public IP, the dial is pinned to that IP, redirects are revalidated, and system proxies are disabled. Credentialed probes also refuse redirects to another origin. Loopback, private, CGNAT, and metadata addresses are blocked; `AURAGO_SSRF_ALLOW_LOOPBACK` remains an explicit development escape hatch. Explicitly permitted local Ollama and configured integration/LLM endpoints retain their own address policy.

### Network MCP Servers

An MCP server with network access rejects private destination addresses unless that server grants `allow_private_network: true`; DNS is pinned per connection, and cross-origin redirects and SSE message endpoints are rejected.

### Browser Automation with Egress Sidecar

Browser automation requires a nonempty sidecar token and an attested sidecar (`egress-v1`). The managed sidecar joins only a Docker-internal network. A separate `browser-egress` container joins that network and the outbound network, accepts proxy clients only from the internal subnet, and carries the route out. Chromium uses `http://browser-egress:7332` and disables non-proxied WebRTC UDP. `cloak_proxy` stays empty. Navigation, resources, and WebSockets follow the same egress policy.

```yaml
browser_automation:
  cloak_proxy: ""                  # must stay empty; the sidecar owns the filter
  egress_network: aurago-app       # Docker network, must be internal: true; created automatically on native installs
  outbound_network: bridge         # different Docker network with a route out
  allowed_private_origins: []      # exact home-lab origin URLs allowed by the policy
```

Compose profile `browser-automation` starts `browser-egress` beside the sidecar. The sidecar has no route of its own.

On a native (non-Docker) install, AuraGo creates the `egress_network` itself when it is missing. It is a Docker-internal bridge network labelled `aurago.managed: browser-automation`. An existing network with that name that is not internal is never changed, and the sidecar then refuses to start. Docker/Compose installs do not change; Compose provides `aurago-app`.

- Docker does not publish ports of a container that sits only on an internal network. A native AuraGo therefore reaches the managed sidecar at its address on that network, not at `127.0.0.1:7331`.
- A sidecar image built before the egress policy (no `aurago.browser-automation.policy=egress-v1` image label) is rebuilt automatically when `auto_build` is on. Otherwise AuraGo logs a warning and does not start it.

### Host Execution without Isolation

Windows shell and every host Python path — including Agent Skill scripts and background Python jobs — need `agent.allow_unsafe_host_execution: true` in addition to the existing tool gate. Every allowed execution emits an audit warning in the log. The Linux/macOS host shell without an effective sandbox needs explicit `agent.allow_unsandboxed_shell: true` or `agent.allow_unsafe_host_execution: true`. Missing or null `allow_unsandboxed_shell` stays false when loading or upgrading configurations, even if `allow_shell` is enabled. Explicit true/false values remain unchanged; this includes true values written by an older upgrader whose origin was not recorded.

The command policy recognizes literal `command`/BusyBox wrappers and refuses executing `find` forms. These checks supplement the isolation supervisor; they are not a complete shell sandbox. Unsandboxed execution can bypass Desktop Notes and file-tool mutation protection.

Child-process environment filtering removes the AWS access-key ID together with secret/session credentials. Process-completion results and follow-up prompts scrub registered secrets before shortening and persistence. Docker inspect also masks short `-p` password forms conservatively, which can hide port or project arguments using the same spelling.

Host commands that run this way can read AuraGo's data folder, including `data/vault.bin` and the linked WhatsApp device keys in `data/whatsapp/device.db`; agent file tools refuse both files, this exception does not.

```yaml
agent:
  allow_unsafe_host_execution: false   # unsafe: set only after a deliberate decision
```

> [!WARNING]
> Both flags (`auth.allow_unauthenticated_remote`, `agent.allow_unsafe_host_execution`) follow the danger-zone philosophy: default `false`, visible in the log, and set only when you accept the consequence.

---

## Security Best Practices

### Production Checklist

- [ ] Master key backed up securely (offline)
- [ ] Web UI authentication enabled
- [ ] 2FA activated for admin accounts
- [ ] Unnecessary tools disabled
- [ ] Read-only mode for risky integrations
- [ ] Firewall configured (only localhost or VPN)
- [ ] Regular backups of `data/` directory
- [ ] Logs monitored for suspicious activity

### Network Security

```text
Internet
   │
   ▼
[Firewall] ← Block direct access
   │
   ▼
[Reverse Proxy] ← SSL/TLS termination
   │ (Authentication here)
   ▼
[AuraGo] ← Bind to localhost only
   127.0.0.1:8088
```

**Recommended setup:**
- AuraGo binds to `127.0.0.1`
- Nginx/Traefik as reverse proxy
- VPN (WireGuard/Tailscale) for remote access
- Or: Use built-in auth + SSL

## Vault Management

### Status Check

```text
Du: Check vault status
Agent: 🔐 Vault Status:
   Status: locked/unlocked
   Items: 12 secrets
   Last access: 2024-01-15 14:30
```

### Reset Vault

> [!WARNING]
> **All secrets will be lost!:**

```bash
# Backup old vault
mv data/vault.bin data/vault.bin.backup.$(date +%s)

# Generate new key
export AURAGO_MASTER_KEY=$(openssl rand -hex 32)

# Restart – creates empty vault
./aurago
```

### Rotate Master Key

1. Create a password-protected backup with the old key (`POST /api/backup/create` with a `password`). Vault secrets are only exported when a password is set.
2. Stop AuraGo, set the new `AURAGO_MASTER_KEY`, and start AuraGo so the vault is initialized with the new key.
3. Import the backup (`POST /api/backup/import` as multipart form with `file` and `password`). The vault secrets are staged and re-encrypted with the new key.
4. If the import response has `awaiting_confirmation: true`, confirm the restore with `POST /api/backup/restore-status` (`{"action":"confirm","id":"<restore_id>"}`). The restore changes security-relevant settings, so the next start does not apply it without this confirmation.
5. Restart AuraGo. The staged restore is applied only at this start. Check the outcome with `GET /api/backup/restore-status`.

See [Chapter 21: API Reference](21-api-reference.md#backup-api) for the request details.

## Incident Response

### Compromised API Key

1. Revoke key at provider (OpenRouter, etc.)
2. Generate new key
3. Update in AuraGo config
4. Restart AuraGo

### Forgotten Password

**With TOTP still working:**
- Use TOTP to authenticate
- Change password in settings

**Without TOTP:**
- Manual vault reset required
- All secrets lost

### Lost TOTP Device

1. Find backup of TOTP secret (shown during setup)
2. Restore to new authenticator app
3. Or: Disable TOTP via config file (requires file access)

### Log Analysis

```bash
# Filter auth-related events
grep "\[Auth\]" log/aurago.log

# Patterns for attack attempts
grep "failed login\|locked out\|unauthorized" log/aurago.log

# Vault access
grep "vault\|secret" log/aurago.log | grep -v "secret_key"
```

---

## Deep Dive: Cryptographic Implementation

### AES-256-GCM Details

```go
// Simplified view
block, _ := aes.NewCipher(key)      // 256-bit key
gcm, _ := cipher.NewGCM(block)      // GCM mode
nonce := make([]byte, gcm.NonceSize()) // 96-bit nonce
io.ReadFull(rand.Reader, nonce)     // Cryptographically secure

ciphertext := gcm.Seal(nonce, nonce, plaintext, nil)
```

**Security properties:**
- **Confidentiality:** AES-256 encryption
- **Integrity:** GCM authentication (AEAD)
- **Non-replay:** Unique nonce per operation
- **Forward secrecy:** No implicit key derivation

### Session Cookie Security

```text
Cookie: aurago_session=<payload>.<hmac>

payload = base64("user|<expiry_unix>")
hmac = SHA256(secret + payload)
```

- **HttpOnly:** Prevents XSS access to the cookie
- **SameSite=Strict:** CSRF protection
- **HMAC-SHA256:** Integrity protection
- **Expiry:** Configurable (default: 24 hours)

---

## Public Access

| Protection | Recommendation |
|------------|----------------|
| Login | Enable auth before anything stops being localhost-only |
| TOTP | 2FA for every internet-facing deployment |
| Proxy trust | Set `behind_proxy` + `trusted_proxy_cidrs`, otherwise forwarding headers are ignored |
| Security Proxy | Managed Caddy for TLS termination, rate limiting, IP filtering and Basic Auth |
| Tunnel / VPN | Cloudflare Tunnel or Tailscale instead of port forwarding |
| Webhooks | Token or HMAC, narrow scopes, rate limits |
| Danger Zone | Off until you actually need the feature |
| Unsafe exceptions | Keep `allow_unauthenticated_remote`, `allow_unsafe_host_execution` and `allow_unsandboxed_shell` at `false` |
| Backups | Encrypt `.ago` backups and keep the passphrase out of the repository |

If compromise is suspected: rotate keys with the provider, invalidate webhook tokens, read the logs, and regenerate vault secrets.

## Summary

| Feature | Configuration | Recommended setting |
|---------|---------------|---------------------|
| Vault encryption | `AURAGO_MASTER_KEY` env | 64 random hex characters |
| Password auth | `auth.enabled` | `true` (production) |
| 2FA | `auth.totp_enabled` | `true` (external access) |
| Session timeout | `auth.session_timeout_hours` | `24` |
| Rate limiting | `auth.max_login_attempts` | `5` |
| Proxy trust | `server.https.trusted_proxy_cidrs` | Explicit proxy IPs/CIDRs |
| SSRF protection | `internal/security/ssrf.go` | Always on, no gate |
| Host execution | `agent.allow_unsafe_host_execution` | `false` |
| Host shell without sandbox | `agent.allow_unsandboxed_shell` | `false` |
| Docker gate | `docker.readonly` | `true` (monitoring) |
| Vault gate | `tools.secrets_vault.readonly` | `true` |

---

> [!TIP]
> **Next steps:**
> - **[Co-agents](15-coagents.md)** – Use parallel agents safely
> - **[Configuration](07-configuration.md)** – Fine-tune every parameter
> - **[Docker deployment](../../docker_installation.md)** – Isolated production environment

---

**Previous Chapter:** [Chapter 13: Dashboard](./13-dashboard.md)
**Next Chapter:** [Chapter 15: Co-agents](./15-coagents.md)
