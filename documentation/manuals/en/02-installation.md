# Chapter 2: Installation

Fresh installs use HTTPS with a local certificate: native port 443 or 8443, Docker container port 8443 published as host port 8443. Use the address reported by installation. Existing HTTP configs stay unchanged. See [HTTPS and browser trust](../../https.md).

<p align="center">
  <a href="../images/manual-install.webp"><img src="../images/manual-install.webp" width="560" alt="AuraGo gopher unpacking the binary and resource bundle at a workbench"></a>
</p>

Three roads, same gopher: installer, Docker, or build it yourself. The full UI arrives as a **matching resource set** — not a second website, and not entirely inside the binary.

## Table of Contents

1. [System Requirements](#system-requirements)
2. [Installation Methods](#installation-methods)
3. [CLI Flags](#cli-flags)
4. [Initial Configuration](#initial-configuration)
5. [Verify Installation](#verify-installation)
6. [Directory Structure After Installation](#directory-structure-after-installation)
7. [Updating](#updating)
8. [Uninstallation](#uninstallation)
9. [Troubleshooting](#troubleshooting)
10. [Next Steps](#next-steps)

---

## System Requirements

### Minimum
- 64-bit operating system (Linux, macOS, Windows 10+)
- 512 MB RAM (without local models)
- 500 MB free disk plus the UI set
- Internet, once a hosted model or the first download is needed

### Recommended
- 2 GB RAM or more (local models and GPU runtimes want much more)
- Python 3.10+ (for skill execution)
- SSD

### Supported Platforms

| Operating System | amd64 (Intel/AMD) | arm64 (Apple M/ARM) |
|------------------|-------------------|---------------------|
| Linux            | ✅                | ✅                  |
| macOS            | ✅                | ✅                  |
| Windows          | ✅                | ✅                  |

## Installation Methods

### Option A: Installer Script (Recommended for Linux)

**Verified install (recommended).** Download the installer and its checksum list from the latest release, and run the script only if the checksum matches:

```bash
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS && bash install.sh
```

**Quick install (runs the script from the main branch).** The fastest method – a single command:

```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | bash
```

The script will:
1. Detect your OS and architecture
2. Download the correct binary + resources
3. Extract everything to `~/aurago/`
4. Create a systemd service for auto-start
5. Ask whether AuraGo should use Bluetooth and, on "yes", prepare the server for it

**With custom directory** (the installer reads `AURAGO_DIR`, default `~/aurago`):
```bash
AURAGO_DIR=/opt/aurago bash install.sh
```
With the quick install, set the variable on the `bash` side of the pipe:
```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | AURAGO_DIR=/opt/aurago bash
```

**Older versions:** the installer always installs the latest release. For an older version, use the manual install (Option C) with the assets of `https://github.com/antibyte/AuraGo/releases/tag/<tag>`.

**Answer the Bluetooth question in advance:**
```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | AURAGO_BLUETOOTH=yes bash
```
The answer is remembered. Change it later with `./update.sh --bluetooth` or
`./update.sh --no-bluetooth`. Details are in `documentation/bluetooth.md`.

**Installer details:** The installer copies `config_template.yaml` to `config.yaml` and writes HTTPS, host and ports into the configuration via `--init-only`. It asks "Allow access from other devices on your network?" — on "yes" AuraGo binds to `0.0.0.0` instead of `127.0.0.1` — and whether to use HTTPS, optionally with Let's Encrypt instead of a local certificate.

### Option B: Docker (Recommended for Isolated Environments)

The safest method – AuraGo runs in a container:

```bash
git clone https://github.com/antibyte/AuraGo.git
cd AuraGo
docker compose up -d
```

Open **https://localhost:8443**. The published port comes from `docker-compose.yml` and can be changed with `AURAGO_HTTPS_PORT`; the container listens on 8443 internally. The image ships volumes and the UI set. It creates a vault key if none is supplied. Keep that key with the backups.

The default stack starts without Docker daemon access. To enable Docker management, use the Compose extension in the [Docker guide](../../docker_installation.md#4-docker-socket-security).

Do **not** place a `config.yaml` next to the container — that file is not in the repo. The template is `config_template.yaml`. A host bind named `./config.yaml` easily becomes a directory under Docker. Optional: `config/config.yaml`. Details: [Docker guide](../../docker_installation.md).

> **Docker advantage:** isolation, easier backups, no Python on the host.

> LAN access needs no manual step: the image sets `AURAGO_SERVER_HOST=0.0.0.0`, and that variable overrides `server.host` unconditionally. A native installation asks the same question in the installer ("Allow access from other devices on your network?").

**Docker details:**

| Item | Value |
|------|-------|
| Config in the container | `/app/data/config.yaml` (in the `aurago_data` volume); the template lives in the image as `/app/config.yaml.default` |
| `config.yaml` in the image | deliberately not included — the entrypoint writes it itself on first start |
| User | `aurago` (UID 1001), not root |
| Exposed ports | `8443` (HTTPS), `8088` (HTTP), `8099` (Egg server), `8089` (internal TCP bridge) |
| Volumes | `/app/data` → `aurago_data`, `/app/agent_workspace/workdir` → `aurago_workdir`, `/app/data/models/aurago-qwen35` → `aurago_models` |
| Healthcheck | CLI probe with `--interval=30s --timeout=10s --start-period=300s --retries=5` |
| Master key | the generated key lives in `/app/data/.env` inside the `aurago_data` volume |
| Sidecars | `docker compose up -d` also starts the Gotenberg sidecar; browser automation needs `--profile browser-automation` |

The first start writes the configuration itself: HTTPS on 8443, `http_port: 0`, `cert_mode: selfsigned`, host `0.0.0.0`. If an existing configuration is broken YAML, the entrypoint backs it up as `config.yaml.corrupt.<timestamp>` and resets it to the template.

### Option C: Manual Installation

**Step 1: Download**

[Download and verify the executable and `resources.dat` from the same release](../../release-signatures.md#verify-a-manual-release) before executing or unpacking them.


Download from GitHub Releases:

| File | Description |
|------|-------------|
| `aurago_linux` / `aurago_linux_arm64` | The AuraGo executable for Linux (amd64 / arm64 — must be pinned to the same resource set) |
| `aurago_darwin_amd64` / `aurago_darwin_arm64` | The AuraGo executable for macOS |
| `aurago_windows_amd64.exe` / `aurago_windows_arm64.exe` | The AuraGo executable for Windows |
| `aurago-web-assets-<id>.tar.gz` | Full web UI, desktop, Game Maker runtimes |
| `resources.dat` | Prompts, skills and other backend resources — **not a UI replacement** |

**Step 2: Create directory**

```bash
mkdir ~/aurago && cd ~/aurago
# Move downloaded files here
chmod +x aurago   # Linux/macOS only
```

**Step 3: Run setup**

```bash
./aurago --setup
```

The setup will:
- Extract `resources.dat`
- Create `config.yaml` from `config_template.yaml` (or from a minimal fallback)
- Generate a master key (see "2. Set Master Key")
- Install a system service — skipped only in Docker or when a service already exists

Then install and verify the UI set:

```bash
./aurago --install-assets aurago-web-assets-<id>.tar.gz
./aurago --check-assets
```

Without a matching set — or with an unpinned binary — you only get the recovery page.

### Option D: Build from Source

For developers or if you want to modify the code:

**Prerequisites:**
- Go 1.27.5+
- Python 3.10+ (optional, for tools)

```bash
# Clone repository
git clone https://github.com/antibyte/AuraGo.git
cd AuraGo

# Build
go run ./cmd/assetpack -out deploy -stage assets/web
go build -ldflags="-s -w $(cat deploy/web-assets.ldflags)" -o aurago ./cmd/aurago

# Or build release artifacts
./scripts/make_deploy.sh  # Linux/macOS
# or
./scripts/make_deploy.bat   # Windows
```

## CLI Flags

The flags that matter for an installation (`aurago --help` lists all of them):

| Flag | Effect |
|------|--------|
| `--config <path>` | Path to the configuration file (default `config.yaml`) |
| `--init-only` | Apply flags to config and vault, then exit immediately — used by the installer and by the Docker entrypoint |
| `--check-config` | Validate the configuration syntax and exit |
| `--https` | Enable HTTPS; `--https=false` turns it off |
| `--host <address>` | Bind address to save into the configuration |
| `--cert-mode <mode>` | `selfsigned`, `auto` (Let's Encrypt) or `custom` |
| `--domain <domain>` | Domain for HTTPS and Let's Encrypt |
| `--email <address>` | Email address for Let's Encrypt |
| `--https-port <port>` | HTTPS port; `0` selects 443 or 8443 |
| `--http-port <port>` | HTTP port for redirect and ACME challenge; `0` disables the listener |
| `--password <password>` | Set the initial login password (hashed and stored in the vault) |
| `--password-file <file>` | Read the initial login password from a file with mode 0600 |
| `--healthcheck` | Check local readiness and exit |
| `--healthcheck-timeout <duration>` | Maximum wait for `--healthcheck` (default 60s) |
| `--healthcheck-require-tsnet` | Require the main tsnet node and its listener to be ready |
| `--assets-dir <path>` | Versioned web asset root (default: `<binary directory>/assets/web`) |
| `--assets-info` | Print this binary's pinned asset metadata and exit |
| `--import-assets-dir <path>` | Verify and atomically import an unpacked asset root |

> [!TIP]
> `--init-only` and `--check-config` are the flags the Docker entrypoint uses: it writes the initial configuration with them and validates it before the server starts.

## Initial Configuration

> [!TIP]
> **Recommended:** After the first start, open the Web UI (**Menu → Config → AI models → Providers**) to add your LLM provider and API key. Credentials are stored securely in the vault. Editing `config.yaml` directly is only needed for headless or scripted setups.

### 1. Configure API Key (Web UI — Recommended)

1. Open the address the installer printed — on a fresh installation `https://localhost` or `https://localhost:8443` (native) and `https://localhost:8443` (Docker). Your browser warns about the self-signed certificate; accept the exception or switch TLS later under **Config → System → Server**.
2. Go to **Menu → Config → AI models → Providers**.
3. Add a provider (e.g. OpenRouter), paste your API key, and select a model.
4. Under **Config → AI models → LLM Settings**, set **Provider** to your new provider ID.
5. Click **Save**.

### 1b. Configure Provider Settings in YAML (Optional)

Edit `config.yaml`:

```bash
nano config.yaml   # or vim, code, notepad
```

Merge these provider settings into the generated configuration; keep its server
and HTTPS settings. Store the API key through the wizard or Config UI in the Vault.

```yaml
providers:
  - id: main
    type: openrouter
    name: "Main LLM"
    base_url: https://openrouter.ai/api/v1
    model: "google/gemini-2.0-flash-001"

llm:
  provider: "main"

```

> [!TIP]
> **No API key?:** Visit [openrouter.ai](https://openrouter.ai) – there are free models available. The provider system allows multiple LLM providers with failover; details in [Chapter 7: Configuration](07-configuration.md).

> [!NOTE]
> The provider system (using `providers:` list) is the recommended configuration method for AuraGo 2.x. The provider ID is then referenced in the `llm.provider` field.

### 2. Set Master Key

The master key encrypts the secrets vault. The required format is **exactly 64 hex characters** (32 bytes) — a key in any other format is rejected.

AuraGo reads the key in this order; the first source that has content wins and later sources never overwrite it:

| Rank | Source | Format |
|------|--------|--------|
| 1 | Environment variable `AURAGO_MASTER_KEY` | 64 hex characters |
| 2 | File named by `AURAGO_MASTER_KEY_FILE` | raw 64 hex characters, not a dotenv file |
| 3 | Docker secret `/run/secrets/aurago_master_key` | raw 64 hex characters |
| 4 | System credential `/etc/aurago/master.key` | dotenv: `AURAGO_MASTER_KEY=<hex>` |
| 5 | `<configDir>/.env` | dotenv: `AURAGO_MASTER_KEY=<hex>` |

`AURAGO_MASTER_KEY_FILE` is only consulted when `AURAGO_MASTER_KEY` is empty. `/etc/aurago/master.key` is read as a dotenv file — it holds the line `AURAGO_MASTER_KEY=<hex>`, not the bare key.

**Where the key lives:**

- **Installer with a systemd service:** `install.sh` moves the key to `/etc/aurago/master.key` (directory `0700`, file `0600`, owner `root:root`) and **deletes** the local `.env`. The systemd unit reads that file as its `EnvironmentFile`. `export $(cat .env | xargs)` fails here — there is no `.env` any more.
- **Installer without a systemd service:** the key stays in `~/aurago/.env`.
- **Manual installation:** the key stays in `<install directory>/.env`.
- **Docker:** the key lives in `/app/data/.env` inside the `aurago_data` volume. Alternatively, create `./secrets/aurago_master.key` on the host; the container mounts `./secrets` to `/run/optional-secrets` and reads the file on startup.

A Docker start aborts if an externally supplied key differs from the persisted one — otherwise the existing vault could no longer be read.

> [!IMPORTANT]
> Keep the key safe! Without it, the vault cannot be decrypted.

### 3. First Login Password

On a fresh installation the installer generates a random password, prints it at the end of the installation and writes it to `~/aurago/firstpassword.txt` (mode 0600). Use it for the first login in the Web UI, then change it. An existing password stays in place — the setup wizard does not overwrite it.

For headless installs you set the password yourself:

```bash
# Pass the password directly
./aurago --init-only --password 'my-password'

# or read it from a file with restrictive permissions (0600)
./aurago --init-only --password-file /path/to/password.txt
```

> [!IMPORTANT]
> Delete `firstpassword.txt` after the first login. Only the hash is stored in the vault.

### 4. Set Up System Service

**Linux (systemd):**
```bash
# The installer already creates and enables the service.
sudo systemctl enable --now aurago
sudo systemctl status aurago
```

`scripts/install_service_linux.sh` belongs to a source checkout: the script derives its install directory from its own location and therefore services the repository, not `~/aurago`. For an installed instance the unit comes from `install.sh` — for a manual installation from `./aurago --setup` in the install directory.

**macOS (launchd):**
```bash
launchctl load ~/Library/LaunchAgents/com.aurago.agent.plist
```

**Windows:**
```powershell
# Created automatically during setup
# Manual start:
schtasks /Run /TN AuraGo
```

## Verify Installation

### 1. Start AuraGo

```bash
# Manual — the path depends on how AuraGo was installed
./aurago                      # Manual installation (Option C)
~/aurago/bin/aurago_linux     # Installer (Option A)

# Or via service
sudo systemctl start aurago
```

### 2. Check Logs

```bash
# Direct in console (when starting manually)

# Or via service
sudo journalctl -u aurago -f   # Linux
tail -f log/aurago.log     # Direct
```

The log shows AuraGo's startup messages. The address the Web UI listens on was printed by the installer at the end; it is also in `config.yaml` under `server.https.https_port` and `server.port`.

### 3. Open Web UI

Navigate to the address the installer printed: on a fresh installation `https://localhost` (port 443) or `https://localhost:8443`. Existing installations without HTTPS still reach the UI at `http://localhost:8088`.

You should see the login screen or chat (depending on auth configuration).

### 4. Complete the Setup Wizard

While the configuration is incomplete, AuraGo walks you through the setup wizard at `/setup` on first start. It picks a provider profile or manual setup, asks for provider, API key and admin password, and tests the connection. The routes behind it are reachable even without a finished configuration:

| Route | Purpose |
|-------|---------|
| `/setup` | The wizard as a web page |
| `/api/setup/status` | Current state of the configuration |
| `/api/setup` | Saves the settings (POST) |
| `/api/setup/profiles` | Known provider profiles |
| `/api/setup/test` | Connection test for a provider |
| `/api/setup/ollama` | Detects a local Ollama installation |
| `/api/setup/local-llm/probe` | Probes a local LLM |
| `/api/setup/local-llm/job` | Starts that probe as a job |

The wizard is described in detail in [Chapter 3: Quick start](03-quickstart.md).

## Directory Structure After Installation

```text
~/aurago/
├── bin/
│   ├── aurago_linux              # Executable (installer)
│   ├── config-merger_linux       # Config merger
│   └── aurago-remote_linux       # Remote agent
├── start.sh                      # Start script of the installer
├── update.sh                     # Updater
├── resources.dat                 # Can be deleted after setup
├── firstpassword.txt             # First login password (delete after the first login)
├── .env                          # Master key — only without a systemd service
├── config.yaml                   # Your configuration
├── agent_workspace/
│   ├── skills/                   # Python skills
│   ├── agent_skills/             # Agent skills
│   ├── tools/                    # Agent-created tools
│   └── workdir/                  # Sandbox (jail root for file tools)
├── prompts/                      # Identity, rules, personalities (not under workdir)
├── assets/web/                   # Installed UI resource set
├── data/
│   ├── short_term.db             # Chat history
│   ├── vault.bin                 # Secrets (AES-256-GCM)
│   ├── vectordb/                 # Semantic memory
│   ├── embeddings/               # Embedding cache (Docker)
│   ├── models/aurago-qwen35/     # Local models (Docker)
│   └── *.db                      # Inventory, invasion, media, knowledge graph, …
└── log/
    ├── aurago.log                # Application
    └── web_access.log            # HTTP access
```

> [!NOTE]
> The installer puts the executable in `~/aurago/bin/aurago_linux`. A manual installation (Option C) places it directly as `~/aurago/aurago`. The systemd unit starts the executable from its own directory with `--config ~/aurago/config.yaml`.

The master key lives in `~/aurago/.env` (without a systemd service), in `/etc/aurago/master.key` (with a systemd service) or in `/app/data/.env` (Docker).

## Updating

### Installer Script (Option A)
Run the updater from the install directory. The installer put `update.sh` there; the binary is `bin/aurago_linux`:
```bash
cd ~/aurago
./update.sh
```

### Manual installation (Option C)

[Verify the target release's executable and resources](../../release-signatures.md#verify-a-manual-release)
in a staging directory. Stop AuraGo and back up the existing installation,
including its configuration, data and original key. Install the verified pair
together. Run `--setup` and `--check-assets` before restarting the service.
Restore the entire previous installation if any step fails. See the
[installation guide](../../installation.md#updating) for the exact sequence.

### Docker
```bash
docker compose pull
docker compose up -d
```

> [!TIP]
> `resources.dat` does NOT need to be re-extracted – your config is preserved.

### Installer and Updater Display

`install.sh` and `update.sh` draw a colour logo, step counters, cards and spinners when they run in a terminal. Anywhere else (a pipe, a log file, the in-app updater writing `log/update.log`) they print plain timestamped lines without escape codes. Override the detection with environment variables:

| Variable | Effect |
|----------|--------|
| `AURAGO_UI=plain` | Force plain lines, even in a terminal |
| `AURAGO_UI=full` | Force the full look, even when piped |
| `AURAGO_NO_ANIM=1` | Keep colours and layout, skip every animation (also implied by `CI`) |
| `NO_COLOR=1` | No colours |

The look degrades on its own: truecolor → 256 colours → 8 colours, and UTF-8 box drawing → ASCII. The shared code lives in `scripts/aurago-tui.sh` and is embedded verbatim in both scripts by `scripts/sync-tui-kit.sh`; an audit test keeps the copies identical. Preview it with `bash scripts/aurago-tui.sh`.

## Uninstallation

**Linux:**
```bash
sudo systemctl stop aurago
sudo systemctl disable aurago
sudo rm /etc/systemd/system/aurago.service
rm -rf ~/aurago
```

> [!WARNING]
> The uninstall removes the service and `~/aurago`, **but not** `/etc/aurago/master.key`. The master key outlives the uninstall. If the installation should disappear for good, delete the key deliberately afterwards: `sudo rm -f /etc/aurago/master.key`. An existing vault cannot be decrypted without the key.

**macOS:**
```bash
launchctl unload ~/Library/LaunchAgents/com.aurago.agent.plist
rm ~/Library/LaunchAgents/com.aurago.agent.plist
rm -rf ~/aurago
```

**Windows:**
```powershell
schtasks /Delete /TN AuraGo /F
Remove-Item -Recurse -Force C:\Users\$env:USERNAME\aurago
```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Recovery/login page only | Unpinned binary or missing UI set. AuraGo then starts only the standalone recovery server on `127.0.0.1:8088` — it creates no vault and installs no service. `./aurago --check-assets`, `--install-assets`, or rebuild with asset flags. [Web assets](../../web-assets.md) |
| `resources.dat not found` | Put the file next to the binary (prompts/skills — not the UI) |
| `AURAGO_MASTER_KEY is missing` | Supply the key from the matching source: `AURAGO_MASTER_KEY` as environment variable, `AURAGO_MASTER_KEY_FILE` as a file with the raw hex key, `/etc/aurago/master.key` or `<configDir>/.env` — see "2. Set Master Key" |
| `config.yaml` is a directory | Docker created the `./config.yaml` bind mount as a directory. Remove that mount and use `./config/config.yaml` instead. |
| Port already in use | Change port in **Config → System → Server** (YAML: `server.port`) |
| Python venv error | Install Python 3.10+: `sudo apt install python3 python3-venv` |
| Permission denied (Docker) | `sudo usermod -aG docker $USER` and re-login |

## Next Steps

- **[Quick Start](03-quickstart.md)** – First 5 minutes with AuraGo
- **[Web Interface](04-webui.md)** – Learn the UI
- **[Configuration](07-configuration.md)** – Fine-tuning

The full web interface is installed as a matching local resource set; the binary retains a small recovery/login page. See [resources and offline installation](../../web-assets.md).

---

**Previous Chapter:** [Chapter 1: Introduction](./01-introduction.md)
**Next Chapter:** [Chapter 3: Quick start](./03-quickstart.md)
