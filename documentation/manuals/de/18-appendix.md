# Kapitel 18: Anhang

<p align="center">
  <a href="../images/manual-hero.webp"><img src="../images/manual-hero.webp" width="400" alt="AuraGo-Gopher mit Handbuch"></a>
</p>

Kurzreferenz. Die lange Wahrheit liegt in `config_template.yaml` und [Kapitel 21](21-api-reference.md).

> Stand: 12. Dezember 2026

## Inhaltsverzeichnis

1. [Konfigurationsreferenz (Kernstruktur)](#konfigurationsreferenz-kernstruktur)
2. [API Endpoints](#api-endpoints)
3. [Chat-Befehle Referenz](#chat-befehle-referenz)
4. [Tool-Referenz](#tool-referenz)
5. [Beispiel-Konfigurationen](#beispiel-konfigurationen)
6. [Umgebungsvariablen](#umgebungsvariablen)
7. [Datei-Pfade](#datei-pfade)
8. [Update-Historie (Changelog)](#update-historie-changelog)
9. [Nützliche Ressourcen](#nützliche-ressourcen)
10. [Aktualisierte Kurzreferenz aktueller Endpunkte](#aktualisierte-kurzreferenz-aktueller-endpunkte)
11. [Aktualisierte Tool-Kurzreferenz](#aktualisierte-tool-kurzreferenz)
12. [Lizenz](#lizenz)

---

## Konfigurationsreferenz (Kernstruktur)

Die folgenden Blöcke zeigen die Kernstruktur der `config.yaml` mit ihren Standardwerten. Sie sind eine Orientierung für Automatisierung und Headless-Deployments — die maßgebliche und vollständige Quelle bleibt `config_template.yaml`.

> [!TIP]
> **Web-UI zuerst:** Änderungen im Alltag über **Menü → Konfiguration** vornehmen, Details zu einzelnen Blöcken stehen unter **Konfiguration → Gruppe → Abschnitt**. Dieser Anhang dokumentiert die Kernstruktur der `config.yaml` — nicht alle Blöcke. Maßgeblich und vollständig ist `config_template.yaml`; eine Übersicht über alle 142 Top-Level-Blöcke bietet [Kapitel 07](07-configuration.md).

### Kernstruktur der config.yaml

```yaml
# ============================================
# AuraGo Configuration Reference
# ============================================

server:
  host: "127.0.0.1"           # Bind address (0.0.0.0 for LAN)
  port: 8088                  # HTTP port
  max_body_bytes: 10485760    # Max upload size (10MB, Template-Default)

# ── LLM Providers ── API keys and models are defined here
providers: []                  # Configured via Setup Wizard or Config UI
  # - id: main
  #   type: openrouter
  #   name: "Haupt-LLM"
  #   base_url: https://openrouter.ai/api/v1
  #   api_key: "sk-or-..."
  #   model: "google/gemini-2.0-flash-001"

llm:
  provider: ""                 # References provider id from providers list
  multimodal: false
  helper_enabled: false        # Dedicated helper LLM for analysis/background tasks
  helper_provider: ""          # Helper provider id (empty = no helper LLM)
  helper_model: ""             # Helper model override
  use_native_functions: true
  structured_outputs: false    # Enable constrained decoding
  temperature: 0.7

embeddings:
  provider: "local-granite"   # Standard bei Neuinstallierungen; eigene Provider bleiben möglich
  internal_model: ""
  local:
    backend: "auto"
    context_size: 2048
    batch_size: 2048
  external_url: ""
  external_model: ""
  api_key: ""

agent:
  system_language: "English"
  step_delay_seconds: 0
  memory_compression_char_limit: 60000
  system_prompt_token_budget: 0   # 0 = automatic
  adaptive_system_prompt_token_budget: true
  context_window: 0               # 0 = auto-detect from provider API
  show_tool_results: false
  debug_mode: false
  core_memory_cap_mode: "hard"
  core_memory_max_entries: 80
  tool_output_limit: 50000
  workflow_feedback: true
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
  # Web-Scraping wird jetzt über `tools.web_scraper.enabled` gesteuert (deprecated)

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

auth:
  enabled: true               # Anmeldeschutz standardmäßig aktiv
  session_timeout_hours: 24
  totp_enabled: false         # wirkt nur zusammen mit einem Secret im Vault
  max_login_attempts: 5
  lockout_minutes: 15
  # password_hash, session_secret und totp_secret tragen yaml:"-" und liegen
  # ausschließlich im Vault – sie sind keine Schlüssel der config.yaml.

budget:
  enabled: true
  daily_limit_usd: 5
  enforcement: "warn"
  reset_hour: 0
  warning_threshold: 0.8
  models:                     # Per-model pricing
    - name: "model-name"
      input_per_million: 0.5
      output_per_million: 1.5
  default_cost:
    input_per_million: 0.4
    output_per_million: 0.7

circuit_breaker:
  max_tool_calls: 20
  llm_timeout_seconds: 600
  llm_per_attempt_timeout_seconds: 120
  llm_stream_chunk_timeout_seconds: 30
  maintenance_timeout_minutes: 10
  retry_intervals: ["10s", "2m", "10m"]

fallback_llm:
  enabled: false
  base_url: ""
  api_key: ""
  model: ""
  error_threshold: 2
  probe_interval_seconds: 60

co_agents:
  enabled: false
  max_concurrent: 3
  llm:
    provider: ""
    base_url: ""
    api_key: ""
    model: ""
  circuit_breaker:
    max_tool_calls: 12
    timeout_seconds: 300
    max_tokens: 0              # 0 = unlimited
  budget_quota_percent: 25
  cleanup_interval_minutes: 10
  cleanup_max_age_minutes: 30
  max_context_hints: 6
  max_context_hint_chars: 180
  max_result_bytes: 100000

telegram:
  bot_token: ""
  telegram_user_id: 0
  max_concurrent_workers: 5
  readonly: false

discord:
  enabled: false
  readonly: false
  bot_token: ""
  guild_id: ""
  allowed_user_id: ""
  default_channel_id: ""
  allowed_channel_ids: []
  max_concurrent_workers: 5

email:
  enabled: false
  readonly: false
  imap_host: ""
  imap_port: 993
  smtp_host: ""
  smtp_port: 587
  username: ""
  password: ""
  from_address: ""
  watch_enabled: false
  watch_interval_seconds: 120
  watch_folder: "INBOX"

home_assistant:
  enabled: false
  readonly: false
  url: ""
  access_token: ""

docker:
  enabled: false
  readonly: false
  host: ""

proxmox:
  enabled: false
  readonly: false
  allow_destructive: false
  url: ""
  token_id: ""
  node: ""
  insecure: false

chromecast:
  enabled: false
  tts_port: 8090
  advertise_host: ""          # empty picks a LAN address; 127.0.0.1 is never published
  read_only: false            # blocks playback changes; discover and status stay available
  media_host_allowlist: []     # Optional private media hosts/IPs/CIDRs allowed for casting

tts:
  provider: "phonon"          # bundled CPU default; sanoTTS fallback for other languages
  language: "auto"            # sanoTTS follows the user language; unsupported voices use English
  elevenlabs:
    api_key: ""
    voice_id: ""
    model_id: "eleven_multilingual_v2"

vision:
  provider: ""                # Provider entry ID
  base_url: ""                # legacy/compat
  api_key: ""                 # legacy/compat
  model: ""                   # legacy/compat

whisper:
  provider: ""                # Provider entry ID
  base_url: ""                # legacy/compat
  api_key: ""                 # legacy/compat
  model: ""                   # legacy/compat

webdav:
  enabled: false
  url: ""
  username: ""
  password: ""

koofr:
  enabled: false
  base_url: "https://app.koofr.net"
  username: ""
  app_password: ""

mqtt:
  enabled: false
  broker: ""                  # MQTT broker address
  client_id: "aurago"
  username: ""
  password: ""
  topics: []                  # Topics to subscribe
  qos: 0                      # Quality of Service
  relay_to_agent: false       # Forward to agent
  allow_unauthenticated_relay: false  # Relays/MQTT mission triggers need a username or a client certificate over TLS unless true

meshcentral:
  enabled: false
  readonly: true
  allow_power_actions: false  # wake and power; also blocked while readonly is true
  url: ""
  username: ""
  insecure: false
  ca_file: ""                 # PEM CA; ignored when insecure is true
  blocked_operations: []      # Operations to block

maintenance:
  enabled: true
  time: "04:00"

logging:
  log_dir: "./log"
  enable_file_log: true
  enable_prompt_log: false

web_config:
  enabled: true

invasion_control:
  enabled: false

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

directories:
  data_dir: "./data"
  workspace_dir: "./agent_workspace/workdir"
  tools_dir: "./agent_workspace/tools"
  prompts_dir: "./prompts"
  skills_dir: "./agent_workspace/skills"
  vectordb_dir: "./data/vectordb"

sqlite:
  short_term_path: "./data/short_term.db"
  inventory_path: "./data/inventory.db"
  invasion_path: "./data/invasion.db"
  launchpad_path: "./data/launchpad.db"
  # LTM nutzt directories.vectordb_dir (nicht sqlite.long_term_path)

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

## API Endpoints

### REST API

| Methode | Endpoint | Beschreibung | Auth |
|---------|----------|--------------|------|
| GET | `/api/health` | Health-Check | Nein |
| GET | `/api/config` | Konfiguration abrufen (maskiert) | Ja* |
| POST | `/api/config` | Konfiguration aktualisieren | Ja* |
| GET | `/api/dashboard/system` | System-Kennzahlen (CPU, RAM, Disk, Netzwerk, Laufzeit) | Ja* |
| GET | `/api/memory/short-term` | Kurzzeitgedächtnis | Ja* |
| GET | `/api/memory/long-term` | Langzeitgedächtnis | Ja* |
| POST | `/api/memory/query` | Erinnerungen abfragen | Ja* |
| GET | `/api/tools` | Verfügbare Tools auflisten | Ja* |
| GET | `/api/vault/status` | Vault-Status | Ja* |
| POST | `/api/vault/rotate` | Master-Key rotieren | Ja* |
| GET | `/api/dashboard/activity` | Dashboard-Aktivität (inkl. `coagents`) | Ja* |
| POST | `/api/webhook/:token` | Eingehender Webhook | Token |

\* Wenn Authentifizierung aktiviert ist

### WebSocket / SSE

| Endpoint | Zweck |
|----------|-------|
| `GET /events` | Server-Sent Events (Chat und Live-UI) |
| `GET /api/agodesk/ws` | AgoDesk-Desktopclient |
| `WS /api/invasion/ws` | Invasion-Eggs |

Es gibt keinen öffentlichen Chat-`/ws` und kein `/api/tools/execute`. Die vollständige UI ist ein Ressourcenpaket; `/` ohne Pin ist die Reparaturseite. Vollständige Liste: [Kapitel 21](21-api-reference.md).

### Statische Dateien

| Endpoint | Beschreibung |
|----------|--------------|
| `/` | Chat oder Reparaturseite, je nach UI-Paket |
| `/desktop`, `/config`, `/dashboard` | Mehrseitige Oberfläche |
| `/attachments/*` | Hochgeladene Dateien der Nutzer |

## Chat-Befehle Referenz

### Befehlsübersicht

| Befehl | Beschreibung | Beispiel |
|--------|--------------|----------|
| `/help` | Alle Befehle anzeigen | `/help` |
| `/reset` | Chat zurücksetzen | `/reset` |
| `/stop` | Aktuelle Aktion stoppen | `/stop` |
| `/restart` | Agent neu starten | `/restart` |
| `/debug on` | Debug-Modus ein | `/debug on` |
| `/debug off` | Debug-Modus aus | `/debug off` |
| `/personality <name>` | Persönlichkeit wechseln | `/personality professional` |
| `/budget [en]` | Kosten anzeigen (optional: Englisch) | `/budget` |
| `/voice on` | Sprachausgabe ein | `/voice on` |
| `/voice off` | Sprachausgabe aus | `/voice off` |
| `/warnings` | Warnungen anzeigen | `/warnings` |
| `/sudopwd <pw>` | Sudo-Passwort setzen | `/sudopwd meinpass` |
| `/addssh` | SSH-Gerät hinzufügen | `/addssh` |
| `/credits` | OpenRouter Credits | `/credits` |

### Ausführliche Befehlsreferenz

#### `/help`
```text
Verwendung: /help

Listet alle verfügbaren Slash-Commands mit kurzer Beschreibung auf.

Beispiel:
Du: /help
Agent: 📜 Verfügbare Befehle:
  • /help: Zeigt diese Hilfe an
  • /reset: Löscht den Chat-Verlauf
  ...
```

#### `/reset`
```text
Verwendung: /reset

Löscht den Gesprächsverlauf der aktuellen Sitzung aus dem
Kurzzeitgedächtnis. Betrifft NICHT:
- Langzeit-Erinnerungen
- Knowledge Graph
- Notizen und To-Dos
- Core Memory

Sinnvoll wenn:
- Der Kontext zu lang wird
- Der Agent verwirrt wirkt
- Ein neues Thema beginnt
```

#### `/stop`
```text
Verwendung: /stop

Unterbricht die aktuelle Agenten-Aktion sofort. Sinnvoll wenn:
- Ein Tool-Aufruf zu lange dauert
- Der Agent in einer Endlosschleife steckt
- Du eine laufende Aufgabe abbrechen willst

Hinweis: Bereits abgeschlossene Aktionen werden nicht rückgängig gemacht.
```

#### `/restart`
```text
Verwendung: /restart

Startet den AuraGo-Server kontrolliert neu. Alle Verbindungen werden
getrennt. Der Agent:
1. Schließt die aktuelle Operation ab
2. Speichert den Zustand
3. Beendet sich mit Code 42
4. Startet neu (bei systemd/Service-Betrieb automatisch)
```

#### `/debug`
```text
Verwendung: /debug [on|off]

Steuert die Ausführlichkeit der Debug-Ausgabe.

Argumente:
  on        - Detaillierte Fehlermeldungen einschalten
  off       - Detaillierte Ausgabe ausschalten
  (keins)   - Aktuellen Zustand umschalten

Wenn aktiv:
- Vollständige Tool-Ausgaben
- Stacktraces bei Fehlern
- Ausführliches Logging
```

#### `/personality`
```text
Verwendung: /personality [name]

Ohne Argument: Listet verfügbare Persönlichkeiten
Mit Argument:  Wechselt zur angegebenen Persönlichkeit

Verfügbare Persönlichkeiten:
  - friend        (locker, warm)
  - professional  (förmlich, effizient)
  - neutral       (ausgewogen)
  - punk          (aufmüpfig)
  - terminator    (direkt, knapp)
  - mcp           (protokollorientiert)

Beispiel:
Du: /personality professional
Agent: 🎭 Persönlichkeit zu professional gewechselt
```

#### `/budget`
```text
Verwendung: /budget

Zeigt die API-Nutzung des heutigen Tages:
- Eingabe-Tokens
- Ausgabe-Tokens
- Geschätzte Kosten in USD
- Status des Tageslimits
- Zeitpunkt der Zurücksetzung

Nur verfügbar, wenn budget.enabled true ist.
```

## Tool-Referenz

### Tool-Kategorien

| Kategorie | Tools | Beschreibung |
|-----------|-------|--------------|
| System | execute_shell, execute_python, system_metrics | Grundlegende Systemoperationen |
| Dateisystem | filesystem, file_editor, file_search | Dateiverwaltung |
| Gedächtnis | manage_memory, query_memory, remember | Gedächtnisoperationen |
| Wissen | knowledge_graph | Knowledge Graph |
| Web | ddg_search, web_scraper, site_crawler, web_capture | Internetzugriff |
| Kommunikation | send_email, send_telegram, send_discord, send_whatsapp | Nachrichten |
| Smart Home | home_assistant, chromecast | Home Assistant |
| Infrastruktur | docker, proxmox, ollama | Infrastruktur-Verwaltung |
| Speicher | webdav, koofr | Cloud-Speicher |
| Planung | cron_scheduler, follow_up, manage_missions | Aufgabenplanung |
| Entwicklung | github, homepage_git | Entwicklerwerkzeuge |
| Hilfswerkzeuge | analyze_image, transcribe_audio | Sonstige |

### Häufige Tool-Parameter

#### Dateioperationen
```yaml
filesystem:
  operation: string    # read_file, write_file, delete, copy, move, list_dir, create_dir, stat, copy_batch, move_batch, delete_batch, create_dir_batch (erforderlich)
  file_path: string    # Pfad zur Datei oder zum Verzeichnis (erforderlich)
  content: string      # Zu schreibender Inhalt (bei write_file)
  destination: string  # Zielpfad (bei copy/move)
  items: []object      # Stapel-Elemente (bei den Batch-Operationen)

file_editor:
  operation: string    # str_replace, str_replace_all, insert_after, insert_before, append, prepend, delete_lines, hashline
  file_path: string    # Pfad der Datei (erforderlich)
```

#### Shell-Ausführung
```yaml
execute_shell:
  command: string     # Shell-Befehl (erforderlich)
  background: boolean # Im Hintergrund ausführen (optional)
```

> [!NOTE]
> Das Zeitlimit für Vordergrund-Ausführungen setzt `tools.python_timeout_seconds` (Standard: 30 Sekunden), nicht ein Parameter des Tools.

#### Python-Ausführung
```yaml
execute_python:
  code: string          # Vollständiger Python-Code (erforderlich)
  description: string   # Kurzbeschreibung des Skripts (optional)
  background: boolean   # Als Hintergrundprozess ausführen (optional)
  enable_tool_bridge: boolean  # AuraGo-Tools über die Loopback-API aufrufen (optional)
```

#### Websuche
```yaml
ddg_search:
  query: string        # Suchanfrage (erforderlich)
  max_results: int     # Anzahl Ergebnisse (optional, Standard: 5)
  search_query: string # Fokussierte Frage für den Summary-Modus (optional)

web_scraper:
  url: string          # Zu lesende URL (erforderlich)
  selector: string     # CSS-Selektor (optional)
  mode: string         # Scraping-Modus (optional)
```

#### Gedächtnisoperationen
```yaml
manage_memory:
  operation: string   # add, update, delete, remove, list (erforderlich)
  id: string          # ID des Eintrags (für update/delete)
  content: string     # Inhalt (für add/update)
  category: string    # Kategorie (optional)
  priority: int       # Priorität 1-10 (optional)

query_memory:
  query: string       # Suchanfrage (erforderlich)
  limit: int          # Maximale Treffer (optional, Standard: 5)
  threshold: float    # Ähnlichkeitsschwelle (optional)

recall_memory:
  ids: [string]       # Gedächtnis-IDs aus dem AVAILABLE CONTEXT INDEX

explore_kg:
  ids: [string]       # KG-Knoten-IDs aus dem AVAILABLE CONTEXT INDEX
  depth: int          # Traversierungstiefe 1-3 (optional)
  limit: int          # Max. Knoten/Kanten pro ID (optional)
```

#### E-Mail
```yaml
send_email:
  to: string          # Empfänger (erforderlich)
  subject: string     # Betreff (erforderlich)
  body: string        # Nachrichtentext (erforderlich)
  attachments: []string  # Dateipfade (optional)
```

#### Docker
```yaml
docker:
  operation: string      # list_containers, inspect, start, stop, restart, logs, create, run, list_images, pull, list_networks, list_volumes, exec, stats, compose, … (erforderlich)
  container_id: string   # Container-ID oder -Name
  image: string          # Image-Name mit optionalem Tag
```

#### Home Assistant
```yaml
home_assistant:
  operation: string   # get_states, get_state, call_service, list_services (erforderlich)
  entity_id: string   # Entity-ID (z. B. "light.living_room")
  domain: string      # HA-Domäne (z. B. "light", "switch")
  service: string     # Service (z. B. "turn_on", "turn_off", "toggle")
  service_data: object  # Zusätzliche Parameter des Service-Aufrufs (optional)
```

#### Planung
```yaml
cron_scheduler:
  operation: string   # add, list, remove, enable, disable (erforderlich)
  cron_expr: string   # Cron-Ausdruck (z. B. "0 9 * * *")
  task_prompt: string # Auszuführender Prompt
  id: string          # Job-ID (für remove/enable/disable)
  label: string       # Anzeigename

follow_up:
  task_prompt: string      # Aufgabenbeschreibung (erforderlich)
  delay_seconds: int       # Verzögerung vor dem Start (optional)
```

### Filesystem-Tools

| Tool | Parameter | Beschreibung |
|------|-----------|--------------|
| `filesystem` | `operation`, `file_path`, `content`, `destination` | Datei-Operationen |
| `file_editor` | `operation`, `file_path` | Textdateien bearbeiten |
| `execute_shell` | `command`, `background` | Shell-Befehle |
| `execute_python` | `code`, `description`, `background` | Python-Code |

### Web-Tools

| Tool | Parameter | Beschreibung |
|------|-----------|--------------|
| `ddg_search` | `query`, `max_results` | Websuche |
| `web_scraper` | `url`, `selector` | Webseite auslesen |
| `site_crawler` | `url`, `max_depth`, `max_pages` | Website crawlen |
| `api_request` | `method`, `url`, `headers`, `body` | API-Calls |

### Memory-Tools

| Tool | Parameter | Beschreibung |
|------|-----------|--------------|
| `manage_memory` | `operation`, `id`, `content` | Speicher verwalten |
| `query_memory` | `query`, `limit` | Semantische Suche |
| `remember` | `content`, `category` | Automatisch ins richtige Speichersystem schreiben |
| `knowledge_graph` | `operation`, `entity`, `relation` | Wissensgraph |

### Docker-Tools

| Tool | Parameter | Beschreibung |
|------|-----------|--------------|
| `docker` | `operation`, `container_id`, `image` | Docker-Management |

### Scheduling-Tools

| Tool | Parameter | Beschreibung |
|------|-----------|--------------|
| `cron_scheduler` | `operation`, `cron_expr`, `task_prompt` | Cron-Jobs |
| `manage_missions` | `operation`, `title`, `command` | Missionen |

## Beispiel-Konfigurationen

### Minimal (nur Chat)

```yaml
providers:
  - id: main
    type: openrouter
    base_url: https://openrouter.ai/api/v1
    api_key: "sk-or-v1-..."
    model: "google/gemini-2.0-flash-001"

llm:
  provider: main
```

Alles andere nutzt Defaults.

### Entwicklung

```yaml
providers:
  - id: main
    type: openrouter
    base_url: https://openrouter.ai/api/v1
    api_key: "sk-or-v1-..."
    model: "mistralai/mixtral-8x7b-instruct"

llm:
  provider: main

server:
  host: "127.0.0.1"
  port: 8088

agent:
  debug_mode: true
  show_tool_results: true

logging:
  enable_file_log: true
```

### Produktion mit vollem Funktionsumfang

```yaml
# Produktionsreife Konfiguration
server:
  host: "0.0.0.0"
  port: 8088

auth:
  enabled: true
  totp_enabled: true           # wirkt nur zusammen mit einem Secret im Vault
  # Passwort-Hash, Session-Secret und TOTP-Secret liegen im Vault,
  # nicht in der config.yaml. Siehe Kapitel 14.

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

### Docker-Konfiguration

```yaml
# Für den Docker-Betrieb
server:
  host: "0.0.0.0"  # Für Docker erforderlich!
  port: 8088

llm:
  api_key: "${LLM_API_KEY}"  # Aus der Umgebung
  model: "arcee-ai/trinity-large-preview:free"

# Host-Dienste erreichen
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

### Lokales Modell (Ollama)

```yaml
providers:
  - id: local
    type: ollama
    base_url: http://localhost:11434/v1
    model: "llama3.1:8b"

llm:
  provider: local

embeddings:
  provider: "external"
  external_url: "http://localhost:11434/v1"
  external_model: "nomic-embed-text"
```

### Smart-Home-Fokus

```yaml
# Optimiert für die Hausautomation
server:
  host: "0.0.0.0"
  port: 8088

llm:
  api_key: "..."
  model: "google/gemini-2.5-flash-lite-preview-09-2025"
  temperature: 0.3  # Deterministischer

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

## Umgebungsvariablen

### Erforderliche Variablen

| Variable | Beschreibung | Format |
|----------|--------------|--------|
| `AURAGO_MASTER_KEY` | Vault-Verschlüsselungsschlüssel | 64 Zeichen Hex |
| `AURAGO_MASTER_KEY_FILE` | Pfad zur Datei mit dem Master-Key | Dateipfad |

### Optionale Variablen

| Variable | Beschreibung | Standard |
|----------|--------------|----------|
| `AURAGO_SERVER_HOST` | Bind-Adresse des Servers (überschreibt `server.host`) | `127.0.0.1` |
| `AURAGO_ASSETS_DIR` | Wurzel des versionierten Web-Ressourcenpakets | `<Binary-Verzeichnis>/assets/web` |
| `LLM_API_KEY` | LLM-API-Key | Aus der Config |
| `EMBEDDINGS_API_KEY` | Embeddings-API-Key | Aus der Config |

> [!NOTE]
> `AURAGO_CONFIG_PATH`, `AURAGO_LOG_LEVEL` und `AURAGO_DATA_DIR` gibt es nicht. Der Config-Pfad kommt vom Flag `-config`, das Log-Level aus dem `logging`-Block der `config.yaml` und das Datenverzeichnis aus `directories.data_dir`.

### Master-Key generieren

```bash
# Linux/macOS
export AURAGO_MASTER_KEY=$(openssl rand -hex 32)

# Windows PowerShell
$env:AURAGO_MASTER_KEY = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })

# Länge prüfen (sollte 64 Zeichen sein)
echo ${#AURAGO_MASTER_KEY}        # Linux/macOS
$env:AURAGO_MASTER_KEY.Length     # PowerShell
```

### Docker-Umgebung

```bash
# .env-Datei anlegen
cat > .env << EOF
AURAGO_MASTER_KEY=$(openssl rand -hex 32)
EOF

# Oder direkt exportieren
export AURAGO_MASTER_KEY="dein-64-Zeichen-Hex-Key"
docker compose up -d
```

## Datei-Pfade

### Standard-Struktur

```text
~/aurago/
├── aurago                    # Binary
├── config.yaml               # Konfiguration
├── .env                      # Umgebungsvariablen
├── agent_workspace/
│   ├── prompts/              # System-Prompts
│   ├── skills/               # Python-Skills
│   ├── tools/                # Erstellte Tools
│   └── workdir/              # Arbeitsverzeichnis
├── data/
│   ├── vault.bin             # Verschlüsselter Vault (AES-256-GCM)
│   ├── short_term.db         # SQLite STM
│   ├── system_tasks.db       # Cron + Hintergrundtasks (SQLite)
│   └── vectordb/             # Langzeit-Speicher (chromem)
└── log/
    ├── aurago.log            # Anwendung
    └── web_access.log        # HTTP-Zugriff
```

### Plattform-spezifische Pfade

AuraGo legt keine betriebssystemabhängigen Standardverzeichnisse an. Konfiguration, Daten und Logs liegen relativ zum Arbeitsverzeichnis oder an den Pfaden, die in `config.yaml` stehen.

| Umgebung | Konfiguration | Daten und Logs |
|----------|---------------|----------------|
| Linux, macOS, Windows | `config.yaml` im Arbeitsverzeichnis | `directories.data_dir` (Vorgabe `./data`), `logging.log_dir` (Vorgabe `./log`) |
| Docker | `/app/data/config.yaml` | unter `/app/data`; das Image enthält nur `/app/config.yaml.default` |

### Konfigurationsdatei-Orte

| Datei | Zweck | Quelle |
|-------|-------|--------|
| `config.yaml` | Hauptkonfiguration | Flag `-config`, Vorgabe `config.yaml` im Arbeitsverzeichnis – es gibt **keine** Suchreihenfolge |
| `.env` | Umgebungsvariablen | `<Verzeichnis der config.yaml>/.env` |
| `/etc/aurago/master.key` | Vault-Master-Key | wird zusätzlich als Dotenv-Datei eingelesen |
| `prompts/` | System-Prompts | Config: `directories.prompts_dir` |

### Logs

Die Anwendungsausgabe läuft in `log/aurago.log`, HTTP-Zugriffe in `log/web_access.log`. Es gibt kein Rotationsschema über eine `supervisor.log`.

## Update-Historie (Changelog)

Versionsnummern und Feature-Listen gehören in GitHub Releases. Dieses Handbuch beschreibt den Stand vom **12. Dezember 2026**.

### Update-Checkliste

Beim Aktualisieren von AuraGo:

```text
□ Release Notes auf Breaking Changes prüfen
□ Verzeichnis data/ sichern (ein .ago-Backup enthält zusätzlich die Desktop-Dateien und Projekte)
□ Aktuelle Konfiguration sichern: cp config.yaml config.yaml.backup
□ Neues Binary herunterladen
□ config.yaml mit den neuen Standardwerten vergleichen
□ Dienst neu starten
□ Funktion mit dem Befehl /help prüfen
□ Logs auf Fehler prüfen
□ Remote Control: neue Enrollment-Tokens erstellen und vor dem Update installierte Remote-Agenten ersetzen, wenn die Release Notes das verlangen
```

## Nützliche Ressourcen

### Offizielle Ressourcen

| Ressource | Ort | Zweck |
|-----------|-----|-------|
| GitHub-Repository | github.com/antibyte/AuraGo | Quellcode, Issues |
| Releases | github.com/antibyte/AuraGo/releases | Fertige Binaries |
| Dokumentation | `documentation/` | Ausführliche Anleitungen |
| Discord-Bot einrichten | `documentation/discord_setup.md` | Bot-Setup und Bot-Token |

### LLM-Anbieter

| Anbieter | URL | Kostenlos nutzbar |
|----------|-----|--------------------|
| OpenRouter | openrouter.ai | Ja |
| OpenAI | platform.openai.com | Nein |
| Anthropic | anthropic.com | Nein |
| Ollama | ollama.com | Ja (lokal) |
| LM Studio | lmstudio.ai | Ja (lokal) |

### Community

| Plattform | Link | Zweck |
|-----------|------|-------|
| GitHub Issues | github.com/antibyte/AuraGo/issues | Fehlerberichte |
| GitHub Discussions | github.com/antibyte/AuraGo/discussions | Fragen und Antworten |

### Verwandte Projekte

| Projekt | URL | Zweck |
|---------|-----|-------|
| chromem-go | github.com/philippgille/chromem-go | Vektordatenbank |
| go-openai | github.com/sashabaranov/go-openai | OpenAI-Client |
| telegram-bot-api | github.com/go-telegram-bot-api | Telegram-Integration |
| discordgo | github.com/bwmarrin/discordgo | Discord-Integration |

### Lernressourcen

| Thema | Ressource |
|-------|-----------|
| YAML | yaml.org/spec |
| Markdown | markdownguide.org |
| Go | go.dev/doc |
| SQLite | sqlite.org/docs |
| Docker | docs.docker.com |

### Tools & Hilfsmittel

| Tool | Link |
|------|------|
| YAML Validator | yamllint.com |
| Cron-Generator | crontab.guru |
| bcrypt Generator | bcrypt-generator.com |
| TOTP Apps | Google Authenticator, Authy, Aegis |

---

## Aktualisierte Kurzreferenz aktueller Endpunkte

| Feature | Endpunkte |
|---------|-----------|
| Security Proxy | `GET /api/proxy/status`, `POST /api/proxy/start`, `POST /api/proxy/stop`, `POST /api/proxy/reload`, `GET /api/proxy/logs` |
| Web Push | `GET /api/push/vapid-pubkey`, `POST /api/push/subscribe`, `POST /api/push/unsubscribe`, `GET /api/push/status` |
| Video Generation | `POST /api/video-generation/test` |
| Managed Ollama | `GET /api/ollama/managed/status`, `POST /api/ollama/managed/recreate` |
| File KG Sync | `GET /api/debug/file-sync-status`, `GET /api/debug/kg-file-sync-stats`, `POST /api/debug/kg-file-sync-cleanup` |
| A2A | `GET /api/a2a/status`, `GET /api/a2a/card`, `GET /api/a2a/remote-agents`, `POST /api/a2a/test` |
| Backup/Restore | `POST /api/backup/create`, `POST /api/backup/import`, `GET /api/backup/estimate`, `GET /api/backup/report`, `GET /api/backup/restore-status`, `POST /api/backup/restore-status` (Bestätigung), `DELETE /api/backup/restore-status` |
| go2rtc | `GET /api/go2rtc/status`, `POST /api/go2rtc/test` |
| MeshCore | `GET /api/meshcore/status`, `POST /api/meshcore/test` |
| Bluetooth | `GET /api/bluetooth/status`, `POST /api/bluetooth/reprobe` |
| CYD | `GET /api/cyd/status`, `POST /api/cyd/test` |

## Aktualisierte Tool-Kurzreferenz

| Tool | Zweck |
|------|-------|
| `generate_video` | Kurze KI-Videos aus Text- oder Bildvorgaben erstellen |
| `send_video` | Videodateien mit Inline-Player an den Benutzer senden |
| `ldap` | LDAP/Active Directory durchsuchen und authentifizieren |
| `wait_for_event` | Hintergrundprozess, HTTP-Endpunkt oder Dateiänderung asynchron abwarten |
| `follow_up` | Autonome Folgeaufgabe nach der aktuellen Antwort planen |

---

## Lizenz

### AuraGo-Lizenz

Dieses Projekt wird wie besehen für den persönlichen und Bildungseinsatz bereitgestellt.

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

### Drittanbieter-Lizenzen

AuraGo verwendet die folgenden Open-Source-Komponenten:

| Bibliothek | Lizenz | Zweck |
|------------|--------|-------|
| go-openai | Apache-2.0 | OpenAI-API-Client |
| chromem-go | MPL-2.0 | Vektordatenbank |
| diago | MPL-2.0 | Nativer SIP-Dialog und Medienverarbeitung |
| sipgo | BSD-2-Clause | SIP-Protokollstack |
| go-mp3 | Apache-2.0 | Reines Go-Telefonie-TTS-Audio-Decoding |
| modernc.org/sqlite | BSD-3 | SQLite-Treiber |
| telegram-bot-api | MIT | Telegram-Bot |
| discordgo | BSD-3 | Discord-Bot |
| gopsutil | BSD-3 | Systemmetriken |
| golang.org/x/crypto | BSD-3 | Kryptografie |
| cron/v3 | MIT | Aufgabenplanung |
| vishen/go-chromecast | Apache-2.0 | Chromecast-Steuerung |
| yaml.v3 | MIT AND Apache-2.0 | YAML-Parsing |

Das kompakte Fremdprojekt-Inventar und die Lizenztexte, die bei einer Weiterverbreitung mitgegeben werden müssen, liegen in `licences/UEBERSICHT.md`. Die Upstream-Repositories bleiben die Quelle für einen gepinnten Image-Digest.

### Attribution

Wenn du AuraGo in Projekten oder Publikationen verwendest, denke bitte daran anzugeben:
- Das AuraGo-Projekt und seine Beitragenden
- Die zugrunde liegenden LLM-Provider
- Die verwendeten Open-Source-Bibliotheken

---

> [!TIP]
> Speichere dir diese Seite als Lesezeichen – sie ist die ultimative Referenz für alle technischen Details!

---

**Vorheriges Kapitel:** [Kapitel 17: Glossar](./17-glossary.md)
**Nächstes Kapitel:** [Kapitel 19: Skills](./19-skills.md)
