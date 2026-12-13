# Chapter 16: Troubleshooting

<p align="center">
  <a href="../images/manual-install.webp"><img src="../images/manual-install.webp" width="480" alt="AuraGo gopher unpacking an installation crate"></a>
</p>

Logs first, then toggles, then the resource set. `log/aurago.log` is the trail — not `supervisor.log`.

> Updated: 12 December 2026

---

## Table of Contents

1. [Diagnostic Approach](#diagnostic-approach)
2. [Installation Issues](#installation-issues)
3. [Connection Problems](#connection-problems)
4. [LLM/API Errors](#llmapi-errors)
5. [Memory and Performance Issues](#memory-and-performance-issues)
6. [Docker-Specific Problems](#docker-specific-problems)
7. [Reading Logs Effectively](#reading-logs-effectively)
8. [Debug Mode Usage](#debug-mode-usage)
9. [Diagnostic Commands](#diagnostic-commands)
10. [Recovery Procedures](#recovery-procedures)
11. [Getting Help](#getting-help)
12. [Extra Checks for Current Features](#extra-checks-for-current-features)
13. [Quick Reference](#quick-reference)

---

## Diagnostic Approach

When encountering issues, follow this systematic approach:

1. **Check the logs** – Always start with `log/aurago.log`
2. **Verify configuration** – Check settings in **Menu → Config** (or validate `config.yaml` on headless installs)
3. **Test connectivity** – Check network and API access
4. **Isolate the problem** – Disable integrations one by one
5. **Enable debug mode** – Get detailed error information

### Quick Diagnostic Checklist

```text
□ Is AuraGo running? (check process/systemctl status)
□ Is the Web UI accessible? (with HTTPS: https://localhost or https://localhost:8443, otherwise http://localhost:8088)
□ Are logs being written? (check log/aurago.log)
□ Is the LLM API key valid? (test with curl)
□ Is the master key set? (echo $AURAGO_MASTER_KEY)
□ Is the config.yaml valid? (check with YAML linter)
```

---

## Installation Issues

### Binary Won't Start

| Symptom | Cause | Solution |
|---------|-------|----------|
| `permission denied` | Missing execute permission | `chmod +x aurago` |
| `command not found` | Not in PATH | Use `./aurago` or add to PATH |
| `resources.dat not found` | Resource file missing | Ensure `resources.dat` is in the same directory |
| `no such file or directory` | Architecture mismatch | Download correct binary for your OS/arch |

### Recovery / Login Page Only

The full UI is missing, or the binary is not pinned to the resource set.

```bash
./aurago --assets-info
./aurago --check-assets
./aurago --install-assets aurago-web-assets-<id>.tar.gz
```

`assetpack` alone cannot repair an unpinned binary. Rebuild with the generated ldflags, verify, restart. [Web assets](../../web-assets.md).

### Missing Resources

`resources.dat` is the **backend archive** (prompts, skills, template). It does not replace the Web UI. If only the UI is missing, use `--check-assets` above.

> [!WARNING]
> **Error:** `resources.dat not found or corrupted`

**Solution:** Place the release asset `resources.dat` next to the binary. Do not rename a UI `tar.gz` to `resources.dat`. Then run `./aurago --setup` if prompts or skills are missing.

### Python venv Errors

```text
Error: failed to create virtual environment
```

**Solution:**
```bash
# Install Python 3.10+
sudo apt install python3 python3-venv python3-pip  # Debian/Ubuntu
brew install python@3.10                           # macOS

# Or set the path explicitly
export PYTHON_PATH=/usr/bin/python3.10
```

### Build from Source Failures

| Error | Solution |
|-------|----------|
| `go: command not found` | Install Go 1.27.4+: [golang.org/dl](https://golang.org/dl) |
| `module not found` | Run `go mod download` |
| `CGO errors` | Ensure CGO is disabled or gcc is installed |
| `sqlite build errors` | Use `CGO_ENABLED=0` when building |

---

## Connection Problems

### Web UI Not Accessible

> [!WARNING]
> **Symptom:** Browser shows "Connection refused" or "This site can't be reached"

**Checklist:**

1. **Verify AuraGo is running:**
   ```bash
   # Linux/macOS
   ps aux | grep aurago
   
   # Windows
   Get-Process | Where-Object { $_.Name -like "*aurago*" }
   ```

2. **Check host binding:**
   ```yaml
   # For local access only
   server:
     host: "127.0.0.1"
     port: 8088
   
   # For LAN access
   server:
     host: "0.0.0.0"
     port: 8088
   ```

3. **Check whether HTTPS is active:**
   Fresh installations start with HTTPS. Look up `https.enabled` and `https.https_port` in `config.yaml` and open `https://localhost:<port>`. The installer prints the finished URL and the first password (also stored in `firstpassword.txt`). Existing installations keep their previous transport.

4. **Check firewall:**
   ```bash
   # Linux (ufw) — HTTPS port 443 (Docker 8443); 8088 only for plain HTTP
   sudo ufw allow 443/tcp
   sudo ufw allow 8088/tcp
   
   # Linux (firewalld)
   sudo firewall-cmd --add-port=443/tcp --permanent
   sudo firewall-cmd --add-port=8088/tcp --permanent
   sudo firewall-cmd --reload
   ```

### Port Already in Use

> [!WARNING]
> **Error:** `bind: address already in use`

> On an HTTPS installation AuraGo also binds `server.https.https_port` (443 natively, 8443 in Docker); `server.https.http_port` is 0 then. Check both ports.

**Solution:**
```bash
# Find process using port 8088
# Linux/macOS
lsof -i :8088
sudo kill -9 <PID>

# Windows
netstat -ano | findstr :8088
taskkill /PID <PID> /F

# Or change port in the Web UI: Config → System → Server → Port
# YAML alternative:
server:
  port: 8089  # Use different port
```

### Telegram Bot Not Responding

| Check | Command/Action |
|-------|----------------|
| Token valid? | Test with: `curl https://api.telegram.org/bot<TOKEN>/getMe` |
| User ID correct? | Message @userinfobot to get your ID |
| Bot started? | Send `/start` to the bot |
| Webhook conflict? | Ensure no other bot uses same token |

### Discord Bot Issues

> [!WARNING]
> **Bot appears offline:**

1. Verify bot token in Discord Developer Portal
2. Check `gateway intents` are enabled (Server Members, Message Content)
3. Ensure bot has `Send Messages` permission in channel
4. Check **Config → Communication → Discord** → **Enabled** (YAML: `discord.enabled: true`)

---

## LLM/API Errors

### API Key Issues

> [!WARNING]
> **Error:** `401 Unauthorized` or `invalid_api_key`

**Solutions:**

1. **Verify API key is set** in **Config → AI models → Providers** (or check `config.yaml` on headless installs):
   ```bash
   # YAML alternative
   # The API key is configured in the providers block, not under llm.api_key
   cat config.yaml | grep api_key
   
   # Test API key directly
   curl -H "Authorization: Bearer YOUR_API_KEY" \
        https://openrouter.ai/api/v1/models
   ```

2. **Common provider issues:**

   | Provider | Common Issue | Solution |
   |----------|--------------|----------|
   | OpenRouter | Key not activated | Verify email, add credits |
   | OpenAI | Expired key | Generate new key in dashboard |
   | Ollama | Wrong base_url | Use `http://localhost:11434/v1` |
   | Local models | Model not loaded | `ollama pull <model>` first |

### Rate Limiting (429 Errors)

> [!WARNING]
> **Error:** `429 Too Many Requests`

**Solutions:**

> 🖥️ **Web UI:** **Config → Agent behavior → Agent** → **Step Delay Seconds**. For circuit breaker retries: **Config → Agent behavior → Optimizations** → Circuit Breaker.

- Raise `step_delay_seconds` (YAML: `agent.step_delay_seconds`)
- Pick a different or faster model under **Config → AI models → LLM Settings**
- Enable **Config → AI models → Budget** for a cost overview

### YAML Reference
```yaml
# Add delay between calls
agent:
  step_delay_seconds: 2  # Wait 2 seconds between tool calls
```

Or implement circuit breaker backoff:
```yaml
circuit_breaker:
  retry_intervals:
    - 10s   # First retry after 10 seconds
    - 2m    # Second retry after 2 minutes
    - 10m   # Third retry after 10 minutes
```

### Model Not Found

> [!WARNING]
> **Error:** `model not found` or `invalid model identifier`

**Solution:** Check the model ID under **Config → AI models → LLM Settings** (YAML: `llm.model`). For OpenRouter: verify it in the dashboard.

```bash
# List available models (OpenRouter example)
curl -H "Authorization: Bearer $API_KEY" \
     https://openrouter.ai/api/v1/models | jq '.[].id'

# Common free models to try:
# - arcee-ai/trinity-large-preview:free
# - meta-llama/llama-3.1-8b-instruct:free
# - google/gemini-2.5-flash-lite-preview-09-2025
```

### Fallback LLM Activation

If your primary LLM fails repeatedly, enable fallback.

> 🖥️ **Web UI:** **Config → AI models → Fallback LLM**.

### YAML Reference
```yaml
fallback_llm:
  enabled: true
  base_url: "https://openrouter.ai/api/v1"
  api_key: "sk-or-v1-BACKUP-KEY"
  model: "meta-llama/llama-3.1-8b-instruct:free"
  error_threshold: 2  # Switch after 2 consecutive errors
```

---

## Memory and Performance Issues

### High Memory Usage

> [!WARNING]
> **Symptom:** AuraGo using excessive RAM (>2GB)

**Causes and Solutions:**

| Cause | Solution |
|-------|----------|
| Large VectorDB | Reduce `memory_compression_char_limit` |
| Too many background processes | Kill with `/stop` or restart |
| Memory leak in Python tools | Restart AuraGo, check tool code |
| Unbounded chat history | Use `/reset` to clear |

**Configuration adjustments** (**Config → Agent behavior → Agent** for limits; YAML below for headless setups):

### YAML Reference
```yaml
agent:
  context_window: 8192        # Reduce context window
  memory_compression_char_limit: 25000  # Compress sooner

circuit_breaker:
  max_tool_calls: 15          # Hard limit on tool call chains
  llm_timeout_seconds: 120    # Shorter timeouts
```

> [!NOTE]
> There is no `agent.max_tool_calls`. The limit for tool call chains lives under `circuit_breaker.max_tool_calls`.

### Database Locked Errors

> [!WARNING]
> **Error:** `database is locked` (SQLite)

**Solutions:**
```bash
# 1. Check for multiple AuraGo instances
ps aux | grep aurago

# 2. Kill duplicate processes
kill -9 <PID>

# 3. If corruption suspected, restore from backup
cp data/short_term.db.backup data/short_term.db
```

### VectorDB Issues

> [!WARNING]
> **Error:** `chromem: index corrupted` or search returns no results

**Recovery:**
```bash
# Rebuild vector database
rm -rf data/vectordb/*

# On next start, AuraGo will recreate it
# You may need to re-index knowledge files
```

### Slow Response Times

| Symptom | Cause | Solution |
|---------|-------|----------|
| Long delays before response | Slow LLM provider | Switch to faster model |
| Tool execution slow | Network requests | Enable `step_delay_seconds` |
| First message slow | Cold start / model loading | Normal for some providers |
| All operations slow | Resource exhaustion | Check CPU/memory usage |

---

## Docker-Specific Problems

### Container Won't Start

> [!WARNING]
> **Error:** `Error response from daemon: driver failed programming external connectivity`

**Solution:**
```bash
# Port conflict - change in docker-compose.yml
ports:
  - "8089:8088"  # Map host 8089 to container 8088
```

### Web UI Not Accessible in Docker

> [!WARNING]
> **Critical:** Must use `host: "0.0.0.0"` in Docker!

```yaml
# config.yaml - CORRECT for Docker
server:
  host: "0.0.0.0"  # Listen on all interfaces
  port: 8088
```

### Permission Denied on Docker Socket

```bash
# Add user to docker group
sudo usermod -aG docker $USER

# Or fix permissions temporarily
sudo chmod 666 /var/run/docker.sock
```

### Volume Persistence Issues

> [!WARNING]
> **Data lost after container restart:**

**Check docker-compose.yml:**
```yaml
volumes:
  aurago_data:/app/data        # Must be named volume
  aurago_workdir:/app/agent_workspace/workdir
```

**Verify volumes exist:**
```bash
docker volume ls
docker volume inspect aurago_aurago_data
```

### Python Skills Fail in Docker

> [!WARNING]
> **Error:** `pip install failed` or `module not found`

**Solution:**
```bash
# Reset workdir volume
docker compose down
docker volume rm aurago_aurago_workdir
docker compose up -d
```

### Accessing Host Services from Docker

| Service | URL in Docker |
|---------|---------------|
| Home Assistant | `http://host.docker.internal:8123` |
| Ollama | `http://host.docker.internal:11434/v1` |
| Local API | `http://host.docker.internal:PORT` |

> [!TIP]
> **Linux users:** Add to `docker-compose.yml`:
> ```yaml
> extra_hosts:
> - "host.docker.internal:host-gateway"
> ```

---

## Reading Logs Effectively

### Log Locations

| Platform | Log Location |
|----------|--------------|
| Native | `log/aurago.log` (plus `log/web_access.log`) |
| Docker | `docker compose logs -f` |
| Systemd | `journalctl -u aurago -f` |

`log/aurago.log`, `log/web_access.log` and `log/maintenance.log` are readable by the AuraGo user only (`0600`); a log shipper running as another user needs group access, e.g. `chmod 640` on these files plus a group shared with the shipper. AuraGo leaves a mode without world access unchanged on restart.

### Log Levels

AuraGo uses structured logging with these levels:

- `DEBUG` – Detailed information for debugging
- `INFO` – General operational information
- `WARN` – Warning conditions
- `ERROR` – Error conditions

### Common Log Patterns

```text
# Normal startup (text format: time=… level=… msg=… plus key/value pairs)
time=… level=INFO msg="Starting AuraGo"
time=… level=INFO msg="Maintenance lock path initialized" path=…
time=… level=INFO msg="Server ready — accepting connections" addr=…
time=… level=INFO msg="Agent Skills initialized" agent_skills_dir=… game_maker_skills_ready=true

# Errors and warnings
time=… level=ERROR msg="Server failed" error=…
time=… level=WARN msg="Agent side effects did not drain before shutdown" error=…

# Clean shutdown
time=… level=INFO msg="Agent shutdown initiated..."
time=… level=INFO msg="Server stopped gracefully"
```

Lines are not formatted as `[INFO] …` but as text lines with `time=`, `level=` and `msg=`. `DEBUG` lines appear only with the `--debug` start flag.

### Filtering Logs

```bash
# View only errors
grep ERROR log/aurago.log

# Follow logs in real-time
tail -f log/aurago.log

# Last 100 lines
tail -n 100 log/aurago.log

# Search for specific tool
grep "execute_shell" log/aurago.log
```

---

## Debug Mode Usage

### Enabling Debug Mode

**Via chat command:**
```text
/debug on
```

**Effect:** Agent includes detailed error information in responses and shows tool results.

### Debug Indicators

| Indicator | Meaning |
|-----------|---------|
| 🔍 Debug badge in UI | Debug mode is active |
| Detailed error traces | Full stack traces in errors |
| Tool output visible | See raw tool responses |
| Verbose logging | More detailed log entries |

### When to Use Debug Mode

**Use debug mode when:**
- Troubleshooting tool failures
- Investigating unexpected behavior
- Reporting bugs
- Developing new tools

**Don't use debug mode when:**
- In production (verbose output)
- Sharing screenshots (may expose sensitive data)
- Performance is critical (adds overhead)

### Disabling Debug Mode

```text
/debug off
```

Or toggle:
```text
/debug  # Switches current state
```

---

## Diagnostic Commands

> The examples use `http://localhost:8088`. On an HTTPS installation (the default for fresh installs) replace the address with `https://localhost` or `https://localhost:8443` and add `-k` while the certificate is self-signed.

### System Information Commands

```bash
# Check if AuraGo is running
curl http://localhost:8088/api/health

# View current configuration (masked)
curl http://localhost:8088/api/config

# Check CPU, RAM and disk usage
curl http://localhost:8088/api/dashboard/system

# Build and version information
curl http://localhost:8088/api/system/info
```

### Chat-Based Diagnostics

| Command | Purpose |
|---------|---------|
| `/help` | List all available commands |
| `/budget` | Check API usage and costs |
| `/debug on` | Enable detailed output |
| `/reset` | Clear potentially corrupted chat state |
| `/stop` | Interrupt hanging operations |

### Config Validation

```bash
./aurago -check-config
```

### File System Diagnostics

```bash
# Check disk space
df -h

# Check AuraGo directory size
du -sh ~/aurago

# Verify file permissions
ls -la ~/aurago/data/

# Check for locked files
lsof +D ~/aurago/data/
```

### Network Diagnostics

```bash
# Test LLM connectivity
curl -I https://openrouter.ai/api/v1/models

# Check DNS resolution
nslookup openrouter.ai

# Test with actual API call
curl -H "Authorization: Bearer $API_KEY" \
     https://openrouter.ai/api/v1/chat/completions \
     -d '{"model":"gpt-3.5-turbo","messages":[{"role":"user","content":"Hi"}]}'
```

---

## Recovery Procedures

### Emergency Restart

```bash
# 1. Stop AuraGo
# Native:
Ctrl+C
# Or: killall aurago

# Systemd:
sudo systemctl stop aurago

# Docker:
docker compose down

# 2. Start again
./aurago
# Or: sudo systemctl start aurago
# Or: docker compose up -d
```

### Reset Chat History

> [!TIP]
> **Non-destructive:** Only clears conversation, keeps memories

```text
/reset
```

Or delete manually:
```bash
rm data/chat_history.json
rm data/short_term.db
```

### Chat History Could Not Be Loaded

At startup AuraGo checks `data/chat_history.json`. If the file is damaged (invalid JSON or empty), it is moved to `data/chat_history.json.corrupt-<time>-<id>` and a fresh history starts; the dashboard shows the warning "Chat history was unreadable and has been moved aside". The moved file stays unchanged for manual recovery.

If the file cannot be read at all (for example missing permissions or a lock held by another program), AuraGo leaves it untouched and saves no new messages until the next start; the dashboard shows a critical warning. Fix the permissions or close the locking program, then restart AuraGo.

### Vault Recovery

> [!WARNING]
> **Critical:** Without master key, encrypted data is lost forever

**If master key is lost:**
1. Stop AuraGo
2. Delete vault: `rm data/vault.bin`
3. Regenerate master key: `export AURAGO_MASTER_KEY=$(openssl rand -hex 32)`
4. Restart AuraGo and re-enter API keys

**Rotating master key (with old key):**
```bash
# 1. Export old key
export AURAGO_MASTER_KEY=<old_key>

# 2. Generate new key
export NEW_KEY=$(openssl rand -hex 32)

# 3. Use Web UI vault management to rotate
# Or manually migrate and re-encrypt
```

### Complete Reset (Fresh Start)

> [!WARNING]
> **Destructive:** Deletes all data!

```bash
# Backup first
tar czf aurago_backup_$(date +%Y%m%d).tar.gz ~/aurago/data ~/aurago/config.yaml

# Reset everything
rm -rf ~/aurago/data/*
rm -rf ~/aurago/agent_workspace/workdir/*
rm -f ~/aurago/.env

# Re-run setup
./aurago --setup
```

### Database Recovery

**SQLite corruption:**
```bash
# Check database integrity
sqlite3 data/short_term.db "PRAGMA integrity_check;"

# If corrupted, restore from backup
cp data/short_term.db.backup data/short_term.db

# Or recreate (data loss)
rm data/short_term.db
# Restart AuraGo - will recreate empty
```

---

## Getting Help

### Before Asking for Help

1. ✅ Check this troubleshooting guide
2. ✅ Review logs for error messages
3. ✅ Try debug mode (`/debug on`)
4. ✅ Search existing issues
5. ✅ Test with minimal config (default settings)

### Collect the Information

Before filing a bug, collect this:

```bash
# System info
echo "OS: $(uname -a)"
echo "AuraGo Build: $(curl -s http://localhost:8088/api/system/info | grep -o '"build_id":"[^"]*"')"
echo "AuraGo Revision: $(curl -s http://localhost:8088/api/system/info | grep -o '"vcs_revision":"[^"]*"')"
echo "Go Version: $(go version 2>/dev/null || echo 'not installed')"
echo "Python Version: $(python3 --version 2>/dev/null || echo 'not installed')"

# Last 50 log lines
tail -50 log/aurago.log > problem-report.log
```

### Information to Include

When reporting issues, provide:

```text
- AuraGo version: (`build_id` and `vcs_revision` from `GET /api/system/info`)
- Operating system: (uname -a)
- Installation method: (binary/Docker/source)
- LLM provider: (OpenRouter/OpenAI/Ollama)
- Relevant config.yaml sections (sanitized)
- Error messages from logs
- Steps to reproduce
```

### Community Resources

| Resource | Link | Purpose |
|----------|------|---------|
| GitHub Issues | github.com/antibyte/AuraGo/issues | Bug reports, feature requests |
| Discussions | github.com/antibyte/AuraGo/discussions | Q&A, ideas |
| Documentation | /documentation folder | Detailed guides |
| README | README.md | Quick reference |

### GitHub Issue Template

```markdown
**Description:**
Brief description of the issue

**Steps to Reproduce:**
1. Step one
2. Step two
3. ...

**Expected Behavior:**
What should happen

**Actual Behavior:**
What actually happens

**Logs:**
```
Paste relevant log entries here
```text

**Environment:**
- OS: Ubuntu 22.04
- Version: v1.2.3
- Installation: Docker
- LLM: OpenRouter with gpt-4
```

### Security Issues

> [!WARNING]
> **For security vulnerabilities, do NOT open public issues.:**

Contact: [Security contact information from project]

---

## Extra Checks for Current Features

| Area | Check |
|------|--------|
| Managed Ollama | `GET /api/ollama/managed/status`, Docker logs, GPU runtime, model volume |
| Security Proxy | `GET /api/proxy/status`, `GET /api/proxy/logs`, reload the Caddyfile with `POST /api/proxy/reload` |
| Web Push / PWA | HTTPS with an accepted certificate or localhost (self-signed LAN blocks the service worker). An installed app starts at `/`. After background or freeze `AuraSSE` reconnects; reload once after an asset update. `GET /api/push/status` |
| File KG Sync | `GET /api/debug/file-sync-status`, `GET /api/debug/kg-file-sync-stats`, check for orphaned nodes |
| Video Generation | Provider key in the vault, daily limit, model name, `POST /api/video-generation/test` |
| A2A | Agent card, auth mode, remote agent URL, enabled bindings |
| Speech Lab / SIP | `/ready` snapshot, ports 8765/8766, no cloud fallback |
| MeshCore | Companion connected? Operational Issues, not the normal chat inbox |
| go2rtc | Vault sources, container status, same-origin viewer only |
| Web assets | `./aurago --check-assets` — an unpinned binary stays on recovery |

For hard-to-reproduce errors, start with Debug Mode, then the status endpoints. Sidecars explain more than the chat alone.

---

> [!TIP]
> Most problems can be solved by reading the logs carefully. Take the time to understand the error messages.

## Quick Reference

There is no `E001`…`E008` catalog. Read the log line and the HTTP/JSON `error` field. Vault problems almost always mean `AURAGO_MASTER_KEY`. A recovery page without a resource ID means an unpinned binary. Chat cannot read `config.yaml` — that is the workspace jail.

> Logs, toggles, then the resource set. Restart is cheap; a missing master key is not.

---

**Previous Chapter:** [Chapter 15: Co-agents](./15-coagents.md)
**Next Chapter:** [Chapter 17: Glossary](./17-glossary.md)
