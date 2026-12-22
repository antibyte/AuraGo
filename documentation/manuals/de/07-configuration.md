# Kapitel 7: Konfiguration

<p align="center">
  <a href="../images/manual-install.webp"><img src="../images/manual-install.webp" width="480" alt="AuraGo-Gopher beim Einrichten"></a>
</p>

Web-UI zuerst. YAML für Headless und GitOps. Secrets in den Vault, nicht in die Datei. `config_template.yaml` ist das Schema; eine Datei namens `config.yaml` im GitHub-Root gibt es nicht.

---

## Inhaltsverzeichnis

1. [Übersicht](#übersicht)
2. [Konfiguration über Web UI vs. YAML](#konfiguration-über-web-ui-vs-yaml)
3. [Die config.yaml-Struktur](#die-configyaml-struktur)
4. [Aufgabenbezogene Regeln](#aufgabenbezogene-regeln)
5. [Das Provider-System](#das-provider-system)
6. [Server-Einstellungen](#server-einstellungen)
7. [Agent-Verhalten](#agent-verhalten)
8. [Tool-Konfiguration](#tool-konfiguration)
9. [Skill Manager](#skill-manager)
10. [Media Registry](#media-registry)
11. [Background Tasks](#background-tasks)
12. [Embeddings-Konfiguration](#embeddings-konfiguration)
13. [Personality – Persönlichkeit](#personality--persönlichkeit)
14. [Co-Agents – Parallele Sub-Agenten](#co-agents--parallele-sub-agenten)
15. [Logging-Konfiguration](#logging-konfiguration)
16. [Weitere Konfigurationsblöcke (Übersicht)](#weitere-konfigurationsblöcke-übersicht)
17. [Neue Laufzeiten und lokale Integrationen](#neue-laufzeiten-und-lokale-integrationen)
18. [Häufige Konfigurationsbeispiele](#häufige-konfigurationsbeispiele)
19. [Umgebungsvariablen](#umgebungsvariablen)
20. [Konfigurationsvalidierung](#konfigurationsvalidierung)
21. [Kompakte YAML-Referenz](#kompakte-yaml-referenz)
22. [Erweiterte Konfigurationsblöcke](#erweiterte-konfigurationsblöcke)
23. [Zusammenfassung](#zusammenfassung)
24. [Nächste Schritte](#nächste-schritte)

---

## Übersicht

AuraGo wird über eine zentrale YAML-Konfigurationsdatei gesteuert: `config.yaml`. Die Standard-Konfigurationsdatei heißt `config.yaml` im Anwendungsverzeichnis. Das Projekt liefert eine Beispielkonfiguration mit.

> [!TIP]
> Die meisten Einstellungen lassen sich heute komfortabel über die Web-UI vornehmen. Änderungen an `config.yaml` erfordern in der Regel einen Neustart von AuraGo.

### Dateistruktur

```text
config.yaml          # Hauptkonfigurationsdatei
config_debug.yaml    # Debug-/Testkonfiguration (optional)
```

### Konfigurationsabschnitte

| Abschnitt | Zweck |
|-----------|-------|
| `server` | Web-Server: Host, Port und Limits |
| `llm` | Haupt-LLM: Provider und Modelleinstellungen |
| `providers` | Wiederverwendbare Provider-Definitionen (OpenAI, OpenRouter, Ollama usw.) |
| `embeddings` | Vektor-Embeddings für das Gedächtnis |
| `agent` | Kern-Verhalten und Limits des Agenten |
| `personality` | Personality Engine und Benutzerprofilierung |
| `tools` | Tool-Berechtigungen und Timeouts der eingebauten Tools |
| `rules` | Aufgabenbezogene Markdown-Leitplanken für den Agenten |
| `telegram` | Telegram-Bot-Integration |
| `whatsapp` | WhatsApp-Kanal (verknüpftes Gerät, Besitzer-Nummern) |
| `discord` | Discord-Bot-Integration |
| `email` | IMAP/SMTP-E-Mail-Einstellungen |
| `home_assistant` | Smart-Home-Integration |
| `docker` | Docker-Container-Verwaltung |
| `webhooks` | Konfiguration eingehender Webhooks |
| `budget` | Kostenkontrolle und Limits |
| `logging` | Logdatei-Einstellungen |
| `auth` | Authentifizierung der Web-UI |
| `storymaker` | Storymaker-Videostudio und sein KI-Autor |
| `chibi_sensei` | Chibi-Sensei-Trainingsstudio für kleine Modelle |
| `findit` | Inventar an Teilen, Geräten und Lagerorten |
| `kaggle` | Kaggle-Workspace und Notebook-IDE |

---

## Konfiguration über Web UI vs. YAML

### Web UI (empfohlen)

Die einfachste und sicherste Methode, AuraGo zu konfigurieren:

1. **Öffne die Web-Oberfläche** unter der Adresse, die der Installer ausgegeben hat — bei einer Neuinstallation `https://localhost` oder `https://localhost:8443` (nativ) beziehungsweise `https://localhost:8443` (Docker); bestehende Installationen ohne HTTPS nutzen `http://localhost:8088`
2. **Klicke auf das Radial-Menü** (≡) oben links
3. **Wähle "Konfiguration"**
4. **Navigiere links durch die 15 Gruppen:**
   - **KI-Modelle** – Anbieter, LLM Einstellungen, LLM-Router, Fallback-LLM, Lokale Modelle, Ollama, Embeddings, Bildverständnis, Budget, KI-Gateway, Manifest, OmniRoute
   - **Agent-Verhalten** – KI-Agent, Prompts und Personas, Persönlichkeit, Regeln, Heartbeat-Überwachung, Co-Agenten, Gedächtnisanalyse, Missionsvorbereitung, Entscheidungen, Optimierungen, Output-Kompression
   - **Sprache & Telefonie** – Sprach-zu-Text, Sprachausgabe, Sprachlabor, Echtzeit-Sprache, Telefonagent, Dograh, SIP-Telefon, Telnyx
   - **Agent-Werkzeuge** – Tool-Berechtigungen, Informations-Tools, Netzwerk-Tools, Brave Suche, Web-Scraper, Browser-Automation, Lokale Wikipedia, Sandkasten, Skill-Manager, Daemon-Skills
   - **Externe Tool-Quellen** – MCP-Server, Composio, Hugging Face, Kaggle, Manus, treg, EvoMap, YepAPI
   - **Apps & Arbeitsbereiche** – Virtueller Desktop, EasyDrag-Flows, Virtuelle Computer, Game Maker Studio, Forma Studio, CYD Creator, Chibi Sensei, Detektiv, Zeitung, Space Agent, Homepage
   - **Medien** – Bildgenerierung, SVG Generator, Musikgenerierung, Videogenerierung, Medienkonvertierung, Video und YouTube, Dokument-Ersteller
   - **Kommunikation** – Telegram, WhatsApp, Discord, Rocket.Chat, E-Mail, AgentMail, Benachrichtigungen, Webhooks
   - **Produktivität** – GitHub, Google Workspace, Google Workspace über gog, Paperless-ngx, Obsidian
   - **Speicher & Veröffentlichen** – S3-Speicher, WebDAV, Koofr, OneDrive, Netlify, Vercel, here.now, Cloudflare Tunnel
   - **Smart Home & Geräte** – Home Assistant, MQTT, Cheap Yellow Display, Chromecast, Bluetooth, MeshCore, 3D-Drucker, go2rtc-Kameras, Frigate NVR, RuView
   - **Infrastruktur & Monitoring** – Docker, Geräte, Proxmox, TrueNAS, Tailscale, Fritz!Box, AdGuard Home, Uptime Kuma, Grafana, Jellyfin, MeshCentral, Ansible, Fernsteuerung, LDAP / AD, SQL-Verbindungen
   - **Vernetzung & Sicherheit** – Web-Konfiguration & Login, Security-Proxy, Firewall, PromptSec Wächter, LLM Wächter, VirusTotal, MCP-Server, A2A-Protokoll
   - **System** – Server, Verzeichnisse, Datenbanken, Protokolle, Wartung, Indexierung, Lokale Netzwerkfreigaben, Sichern und Wiederherstellen, Updates
   - **⚠️ Gefahrenzone** – die Schalter, die dem Agenten weitreichende Rechte geben
5. **Aktiviere Toggles, fülle Felder aus** und klicke unten auf **Speichern**

> [!TIP]
> Sensible Werte wie API-Keys oder Passwörter werden automatisch im Vault gespeichert, wenn sie über die Web-UI eingegeben werden.

> [!TIP]
> Die Web-UI validiert die Konfiguration vor dem Speichern und verhindert damit Syntaxfehler.

Schema-basierte Integrationsabschnitte (unter anderem Telegram, Discord, Rocket.Chat, Home Assistant, Proxmox, S3, Frigate und Ansible) bieten einen schreibgeschützten **Verbindung testen**-Button. Die Tests arbeiten nur mit der **gespeicherten** Konfiguration und den hinterlegten Vault-Credentials; ungespeicherte oder unvollständige Bereiche bleiben gesperrt und zeigen den Grund dazu an. Die Tests führen ausschließlich Leseabfragen aus – sie senden keine Nachrichten, starten keine Playbooks und verändern keinen Remote-Zustand.

### Config-UX (Sidebar, Save-Leiste, ungespeicherte Änderungen)

| Feature | Verhalten |
|---------|----------|
| **Sidebar-Suche** | Bereiche filtern; Tastatur mit Pfeiltasten und Enter |
| **Fixe Save-Leiste** | Speichern und Status bleiben beim Scrollen sichtbar |
| **Ungespeicherte Änderungen** | Wechsel der Sidebar oder Browser Zurück/Vor → Bestätigungsdialog |
| **Save-Status** | Fortschritt für Screenreader (`role="status"`) |
| **Schalter** | Switch-Semantik und Tastaturbedienung |
| **Verbindungstests** | Schema-basierte Bereiche (u. a. Telegram, Discord, Rocket.Chat, Home Assistant, Proxmox, S3, Frigate, Ansible) bieten einen schreibgeschützten **Verbindung testen**-Button |

> Tipp: Hash-URLs wie `/config#server` springen direkt in einen Bereich.

### Welche Änderungen erfordern einen Neustart?

| Änderung | Neustart nötig? |
|----------|-----------------|
| `server` (Host, Port, HTTPS) | Ja |
| `agent.max_concurrent_loops` | Ja |
| `tools.skill_manager.enabled` | Ja |
| `tools.daemon_skills` | Ja |
| `sqlite` (Pfade der Datenbanken) | Ja |
| `directories` | Ja |
| `embeddings` (Provider und Modell) | Ja |
| `embeddings.corpus_max_size_mb` | Ja |
| `chromecast` | Ja |
| `webhooks.enabled` | Ja |
| `flows` (Laufzeitgrenzen) | Ja |
| `game_maker` (Laufzeit und Dienst) | Ja |
| `cyd_creator` (Builder und Dienst) | Ja |
| `agent.sudo_unrestricted` (mit gehärteter systemd-Unit) | Ja |
| LLM-Provider | Nein (zur Laufzeit umschaltbar) |
| Telegram-Bot-Token | Nein (Hot-Reload) |
| Discord-Bot-Token | Nein (Hot-Reload) |
| Persönlichkeits-Einstellungen | Nein |
| Gedächtnis-Einstellungen | Nein |
| Tool-Berechtigungen (außer Skill Manager und Daemon-Skills) | Nein |

### Direkte YAML-Bearbeitung

Fortgeschrittene Nutzer oder Docker-Deployments können `config.yaml` direkt bearbeiten:

```bash
nano config.yaml    # oder vim, code, notepad
```

1. Öffne `config.yaml` in einem Texteditor
2. Ändere die Datei nach YAML-Syntax
3. Speichere die Datei
4. Starte AuraGo neu

**Vorteile:**
- Vollständige Kontrolle
- Kommentare möglich
- Schneller für Bulk-Änderungen oder Git-Ops-Workflows

---

## Die config.yaml-Struktur

```yaml
# Hauptabschnitte
providers:        # LLM-Provider (mehrere möglich)
llm:              # Haupt-LLM Konfiguration
embeddings:       # Embedding-Modell für RAG
agent:            # Agent-Verhalten
server:           # Web-Server Einstellungen
tools:            # Tool-Berechtigungen
rules:            # Aufgabenbezogene Agent-Leitplanken

# Integrationen (Auswahl)
telegram:         # Telegram Bot
whatsapp:         # WhatsApp-Kanal (verknüpftes Gerät)
discord:          # Discord Bot
email:            # E-Mail (IMAP/SMTP)
home_assistant:   # Home Assistant
docker:           # Docker API
webhooks:         # Eingehende Webhooks
mcp:              # Model Context Protocol

# Weitere Features
budget:           # Kostenkontrolle
fallback_llm:     # Backup-LLM
co_agents:        # Parallele Sub-Agenten
maintenance:      # Nightly Maintenance
invasion_control: # Remote Deployment
indexing:         # Datei-Indexierung
sandbox:          # Isolierte Ausführung
notifications:    # Push-Benachrichtigungen
personality:      # Persönlichkeit & Stimmung
a2a:              # Agent-to-Agent Protokoll
music_generation: # KI-Musikgenerierung
security_proxy:   # Reverse Proxy & Schutz
egg_mode:         # Cluster-Worker-Mode
firewall:         # Firewall-Integration
journal:          # Auto-Journaleinträge
storymaker:       # Storymaker-Videostudio und KI-Autor
findit:           # Inventar, Lagerorte und Bestände
kaggle:           # Kaggle-Workspace und Notebook-IDE
```

---

## Aufgabenbezogene Regeln

Rules sind Markdown-Leitplanken, die AuraGo vor passenden Workflows oder Tool-Aufrufen lädt. Sie liegen unter `prompts/rules/<id>/rule.md`, werden in der Web-UI unter **Konfiguration → Agent-Verhalten → Regeln** bearbeitet und über Toolnamen, Workflow-Tags oder Keywords gematcht. Eingebaute Regeln sind im Binary enthalten, Dateien auf Disk überschreiben sie, und die UI kann die eingebaute Version wiederherstellen. Keywords treffen nur ganze Wörter (nach Keywords ab vier Buchstaben ist eine Endung wie `s`, `n` oder `en` erlaubt); URLs und externe Daten wie Mail- oder Webinhalte werden nicht durchsucht.

> 🖥️ **Web-UI:** Öffne **Konfiguration → Agent-Verhalten → Regeln**, um Regeln zu aktivieren und einzelne Regeldateien zu bearbeiten.

### YAML-Referenz
```yaml
rules:
  enabled: true
```

Homepage-Workflows erhalten zusätzlich das globale `prompts/rules/homepage/DESIGN.md`. Wenn im Homepage-Projektroot eine eigene `DESIGN.md` liegt, wird sie nur als Designsystem-Kontext angehängt; sie überschreibt keine Security-Policy und keine Tool-Berechtigungen.

---

## Das Provider-System

Der Block `providers` definiert wiederverwendbare LLM-Verbindungen. Mehrere Komponenten können denselben Provider über seine `id` referenzieren.

> 🆕 **Ab Version 2.x:** Das Provider-System ermöglicht die zentrale Verwaltung mehrerer LLM-Verbindungen.

> 🖥️ **Web-UI:** Gehe zu **Konfiguration → KI-Modelle → Anbieter**, um Verbindungen und Vault-Credentials zu verwalten. Speichere zuerst und öffne dann die Diagnose: Der **Metadatentest** erzeugt niemals Text; der **Modelltest** ist eine ausdrücklich gestartete, möglicherweise kostenpflichtige Generierung. Die Statusanzeige stellt keine Provider-Anfrage. Bei einem Speicherkonflikt bleibt dein Entwurf erhalten, bis du ausdrücklich neu lädst. Die aktive Verbindung für `llm`, `vision`, `whisper` oder `embeddings` weist du per Dropdown zu. Details zu Entfernen, OAuth, Limits und API-Umstellung: [Provider-Verwaltung](../../provider-management.md).

### YAML-Beispiel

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
  provider: openrouter-main    # Referenz auf die Provider-ID
  use_native_functions: true   # Function-Calling aktivieren
  temperature: 0.7             # Kreativität (0.0-2.0)
  structured_outputs: false    # Modus für strukturierte Ausgaben aktivieren

embeddings:
  provider: local-granite
  local:
    backend: auto
    context_size: 2048
    batch_size: 2048
```

### Unterstützte Provider-Typen

| Typ | Beschreibung | Beispiel-Basis-URL |
|-----|--------------|--------------------|
| `openai` | OpenAI API | `https://api.openai.com/v1` |
| `openrouter` | OpenRouter (einheitliche API) | `https://openrouter.ai/api/v1` |
| `ollama` | Lokale Ollama-Instanz | `http://localhost:11434/v1` |
| `anthropic` | Anthropic Claude (optionales Thinking-Budget) | `https://api.anthropic.com/v1` |
| `google` | Google Gemini | `https://generativelanguage.googleapis.com/v1beta` |
| `custom` | Beliebige OpenAI-kompatible API | Variabel |
| `glm` / `zai` | Z.ai-GLM-Modelle (OpenAI-kompatibel, eigener Transport) | Variabel |
| `xai` | xAI Grok | `https://api.x.ai/v1` |
| `deepseek` / `groq` / `mistral` / `moonshot` / `qwen` | DeepSeek, Groq, Mistral AI, Moonshot (Kimi) und Alibaba Qwen über die Manifest-kompatiblen Basen | Variabel |
| `agnes` | Agnes AI (OpenAI-kompatibel mit Thinking-Support; die Modellfamilien `agnes-image`/`agnes-video` bedienen Bild- und Videogenerierung) | `https://apihub.agnes-ai.com/v1` |
| `copilot` / `opencode-go` | GitHub Copilot bzw. OpenCode Go (eigenes Auth-/Routing-Schema) | Variabel |
| `workers-ai` | Cloudflare Workers AI (auch über das AI Gateway) | `https://api.cloudflare.com/client/v4` |
| `stability` / `ideogram` | Bildgenerierung: Stability AI bzw. Ideogram | Variabel |
| `vision` | Dedizierter Vision-/Bildanalyse-Endpunkt | Variabel |
| `minimax` | MiniMax (LLM, eigener Transport; auch TTS-Provider) | Variabel |
| `yepapi` | YepAPI (SEO/SERP/Social-Abrufe; Provider-Eintrag für die YepAPI-Tools) | Variabel |
| `manifest` | Manifest.build-Gateway (verwaltet/extern, OpenAI-kompatible Provider) | Variabel |
| `omniroute` | OmniRoute-OpenAI-Gateway (verwaltet oder extern) | Variabel |
| `huggingface` | Hugging-Face-Inference | Variabel |
| `cloudflare-rest` | Cloudflare-REST-API; bleibt eigenständig neben dem AI Gateway | Variabel |
| `cerebras` | Cerebras-Inference | Variabel |
| `perplexity` | Perplexity Sonar | Variabel |
| `llamacpp` / `lmstudio` | Lokale llama.cpp- bzw. LM-Studio-Server | `http://localhost:8080/v1` |

### LLM-Parameter

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `temperature` | `0.7` | Kreativität; `0` übernimmt den AuraGo-Standard `0.7` |
| `use_native_functions` | `true` | Native Function-Calling (Tool-Nutzung) |
| `structured_outputs` | `false` | Strukturierte JSON-Ausgaben; veralteter Fallback, wenn Provider oder Modell keine Capability melden |
| `helper_enabled` | `false` | Eigener Helper-LLM für interne Analysen und Hintergrundfeatures |
| `helper_provider` | `""` | Provider-ID des Helper-LLM |
| `helper_model` | `""` | Modell-Override für den Helper-LLM (kleiner und günstiger empfohlen) |
| `multimodal` | `false` | Veralteter Fallback, wenn Provider oder Modell keine Capability melden |
| `multimodal_provider_types_extra` | `[]` | Veraltete Fallback-Liste zusätzlicher multimodaler Providertypen |
| `anthropic_thinking.enabled` | `false` | Thinking aktiv; Claude-Modelle mit dauerhaft aktiviertem Thinking brauchen `true` |
| `anthropic_thinking.budget_tokens` | `10000` | Festes Thinking-Budget; `0` nutzt den Standard |
| `anthropic_thinking.model_allowlist` | `[]` | Exakt oder als Präfix erlaubte Modelle (mit `*`-Suffix); leer = automatische Erkennung |

> 🔍 **Deep Dive: Temperature-Einstellungen**
> - `0.0` – Deterministisch, gleiche Eingabe erzeugt immer dieselbe Ausgabe
> - `0.7` – Ausgewogene Balance aus Kreativität und Beständigkeit (empfohlen)
> - `1.0+` – Kreativer, halluziniert aber häufiger
> - `2.0` – Maximale Zufälligkeit, oft zusammenhangslos

> [!TIP]
> Welche Provider und Modelle die Web-UI anbietet, steuert der gebündelte Modellkatalog (`model_catalog`, siehe Blocktabelle unten). Der Katalog ist eine Momentaufnahme — neuere Modelle des Anbieters kannst du trotzdem eintragen.

> [!WARNING]
> **Empfohlene Migration:** Nutze das neue Provider-System für mehr Flexibilität. Die alte "inline" Konfiguration funktioniert zwar weiterhin, ist aber nicht mehr empfohlen.

---

## Server-Einstellungen

Der Block `server` steuert die Web-Oberfläche und die API-Endpunkte. Für Docker muss `host` auf `0.0.0.0` gesetzt werden.

> 🖥️ **Web-UI:** Gehe zu **Konfiguration → System → Server**, um Host, Port, HTTPS-Modus und Upload-Limits einzustellen.

```yaml
server:
  host: "127.0.0.1"
  port: 8088
  max_body_bytes: 10485760
  ui_language: "en"
  oauth_redirect_base_url: ""
  debug_pprof: false
  preview_enabled: false
  preview_domain: ""
  https:
    enabled: true             # gilt nur für Neuinstallationen; Upgrades behalten den bisherigen Transport
    cert_mode: selfsigned     # "auto" (Let's Encrypt), "custom", "selfsigned"
    domain: ""
    email: ""
    cert_file: ""             # custom-Modus: Pfad zur PEM-Zertifikatsdatei
    key_file: ""              # custom-Modus: Pfad zur PEM-Private-Key-Datei
    https_port: 443
    http_port: 0              # kein HTTP-Redirect-Port; 80 nur explizit für ACME HTTP-01
    behind_proxy: false
    trusted_proxy_cidrs: []
```

### Server-Optionen erklärt

| Option | Standard | Beschreibung |
|--------|----------|--------------|
| `host` | `127.0.0.1` | Netzwerkschnittstelle, an die gebunden wird. Für alle Schnittstellen `0.0.0.0` setzen (Docker) |
| `port` | `8088` | HTTP-Port für Web-UI und API |
| `max_body_bytes` | `10485760` (10 MB) | Maximale Größe für hochgeladene Dateien und Request-Bodies |
| `ui_language` | `en` | Sprache der Web-Oberfläche |
| `oauth_redirect_base_url` | `""` | Öffentliche Origin für OAuth-Callbacks; leer wird aus Host und Port abgeleitet, nie aus Request-Headern |
| `debug_pprof` | `false` | Profiling-Endpunkte unter `/debug/pprof` freigeben |
| `preview_enabled` | `false` | Separate Preview-Instanz aktivieren |
| `preview_domain` | `""` | Registrierbare Domain der Preview-Instanz; Wildcard-DNS und TLS müssen diesen Server erreichen |
| `https.enabled` | `true` (Neuinstallation) | HTTPS aktivieren; bestehende Installationen behalten ihren bisherigen Transport |
| `https.cert_mode` | `selfsigned` | Zertifikatsmodus: `selfsigned`, `auto` (Let's Encrypt, erst nach Domain und E-Mail), `custom` |
| `https.domain` | `""` | Domain für Let's Encrypt |
| `https.email` | `""` | Kontakt-E-Mail für Let's Encrypt |
| `https.cert_file` | `""` | Pfad zum PEM-Zertifikat (custom-Modus) |
| `https.key_file` | `""` | Pfad zum PEM-Private-Key (custom-Modus) |
| `https.https_port` | `443` | HTTPS-Port |
| `https.http_port` | `0` | HTTP-Port; `0` schaltet den HTTP-Redirect ab, `80` nur für die ACME-HTTP-01-Prüfung |
| `https.behind_proxy` | `false` | AuraGo läuft hinter einem Reverse Proxy |
| `https.trusted_proxy_cidrs` | `[]` | Erlaubte Quell-IPs und CIDRs der direkten Proxy-Hops, wenn `behind_proxy: true` gesetzt ist |

> [!TIP]
> Setze für Produktivumgebungen `host` auf `127.0.0.1` und nutze einen Reverse Proxy (nginx, Caddy, Traefik) mit HTTPS.

> [!WARNING]
> Setze AuraGo niemals ohne Authentifizierung direkt ins Internet. Aktiviere `auth` oder nutze ein VPN.

### Authentifizierung

```yaml
auth:
  enabled: true
  allow_unauthenticated_remote: false   # unsicher: nötig, wenn auth aus ist und ein entfernter Zugang existiert
  session_timeout_hours: 24
  require_origin_header: false          # strengerer CSRF-Modus: Origin-Header bei schreibenden Requests verlangen
  totp_enabled: false
  max_login_attempts: 5
  lockout_minutes: 15
  webauthn:
    enabled: false
    login_mode: ""                      # passkey oder second_factor, bevor du aktivierst
    rp_id: ""                           # stabiler DNS-Name ohne Schema und Port
    origins: []                         # exakte vertraute HTTPS-Origins
```

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `allow_unauthenticated_remote` | `false` | Ausdrückliche Freigabe für den Betrieb ohne Login bei entfernter Erreichbarkeit |
| `require_origin_header` | `false` | Origin-Header bei authentifizierten Schreib-Requests erzwingen |
| `max_login_attempts` | `5` | Fehlgeschlagene Versuche vor der Sperre |
| `lockout_minutes` | `15` | Dauer der Sperre in Minuten |
| `webauthn.enabled` | `false` | Passkey- oder Second-Factor-Login |
| `webauthn.origins` | `[]` | Nur exakte HTTPS-Origins; `http://localhost` ist nur für die Entwicklung gedacht |

> [!NOTE]
> `totp_enabled: true` allein aktiviert keine Zwei-Faktor-Anmeldung. Der Login wertet `TOTPEnabled && TOTPSecret != ""` aus; das TOTP-Secret ist Vault-only (`totp_secret`), wird vom Setup-Flow erzeugt und im Vault abgelegt. Einen Schlüssel `totp_secret` gibt es in `config.yaml` nicht.

> [!NOTE]
> Die Sperre zählt getrennt für `ip:<client-ip>` und `account:admin`; gesperrt wird, sobald einer der beiden Zähler `max_login_attempts` erreicht. Der Sperrzustand liegt nur im Arbeitsspeicher – ein Neustart setzt ihn zurück. Im Log stehen dazu nur `[Auth] Failed login attempt` und `[Auth] Failed TOTP attempt`, eine eigene Sperrzeile gibt es nicht.

---

## Agent-Verhalten

Der Block `agent` steuert, wie AuraGo denkt, sich erinnert und sich verhält.

> 🖥️ **Web-UI:** Gehe zu **Konfiguration → Agent-Verhalten → KI-Agent**, um Gedächtnis-Limits, Tool-Ausführung und die Schalter der Danger Zone anzupassen.

### YAML-Referenz
```yaml
agent:
  # Kerneinstellungen
  system_language: "English"
  context_window: 0              # 0 = beim Start automatisch vom Provider ermitteln
  max_tool_calls: 15
  max_concurrent_loops: 8         # parallele Agent-Loops; Änderung braucht einen Neustart
  max_cron_jobs: 1000             # Obergrenze für neue Cron-IDs
  step_delay_seconds: 0
  show_tool_results: false
  tool_output_limit: 50000        # max. Bytes eines einzelnen Tool-Ergebnisses (0 = automatisch 50000)
  debug_mode: false

  # Gedächtnis
  memory_compression_char_limit: 60000
  core_memory_max_entries: 80
  core_memory_cap_mode: hard      # "hard" = ablehnen, "soft" = warnen

  # System-Prompt
  system_prompt_token_budget: 0    # 0 = automatisch
  adaptive_system_prompt_token_budget: true
  workflow_feedback: true
  max_tool_guides: 3              # max. Tool-Guides, die in den Prompt injiziert werden

  # Zusätzliche Freigabepolitik; standardmäßig aus
  action_policy:
    enabled: false
    allow: []                     # exakte Freigaben für unbeaufsichtigte Risiko-Aktionen
    deny: []                      # harte Verbote; eine Freigabe überstimmt sie nie

  # Adaptive Tool-Filterung (spart Tokens bei den Tool-Schemas)
  adaptive_tools:
    enabled: true
    max_tools: 10
    max_total_tools: 20
    max_schema_tokens: 6500
    provider_profiles_enabled: true
    session_tool_retention_turns: 8
    decay_half_life_days: 7
    always_include: [filesystem, query_memory, manage_memory, execute_shell]

  # Wiederherstellung nach Provider- oder Tool-Fehlern
  recovery:
    max_provider_422_recoveries: 3      # Retries nach Provider-422-Fehlern
    min_messages_for_empty_retry: 5     # leere Antworten erst ab dieser Kontextgröße erneut versuchen
    duplicate_consecutive_hits: 2       # Circuit Breaker nach wiederholten identischen Tool-Aufrufen in Folge
    duplicate_frequency_hits: 3         # Circuit Breaker nach wiederholten identischen Tool-Aufrufen insgesamt
    identical_tool_error_hits: 3        # bei wiederholtem identischem Tool-Fehler aufhören
```

### Gedächtnis-Einstellungen

| Einstellung | Standard | Beschreibung |
|-------------|----------|--------------|
| `context_window` | `0` | Maximale Tokens im Gesprächskontext (0 = automatisch ermitteln) |
| `memory_compression_char_limit` | `60000` | Gedächtniseinträge oberhalb dieser Größe komprimieren |
| `core_memory_max_entries` | `80` | Maximale Zahl dauerhafter Gedächtniseinträge |
| `core_memory_cap_mode` | `hard` | `hard` = ablehnen, `soft` = warnen |

### Tool-Ausführung

| Einstellung | Standard | Beschreibung |
|-------------|----------|--------------|
| `max_tool_calls` | `15` | Maximale Zahl Tools pro Agentenantwort |
| `max_concurrent_loops` | `8` | Parallele Agent-Loops (Neustart nötig) |
| `max_cron_jobs` | `1000` | Obergrenze für neue Cron-IDs; bestehende Jobs bleiben nutzbar |
| `step_delay_seconds` | `0` | Verzögerung zwischen Tool-Aufrufen (für Rate-Limiting) |
| `show_tool_results` | `false` | Tool-Ergebnisse in der sichtbaren Antwort ausgeben |
| `tool_output_limit` | `50000` | Max. Bytes eines einzelnen Tool-Ergebnisses im Kontext (`0` = automatisch 50000) |

### System-Prompt

| Einstellung | Standard | Beschreibung |
|-------------|----------|--------------|
| `system_prompt_token_budget` | `0` | Maximale Tokens für den System-Prompt (`0` = automatisch) |
| `adaptive_system_prompt_token_budget` | `true` | Token-Budget des System-Prompts automatisch anpassen |
| `max_tool_guides` | `3` | Maximale Zahl injizierter Tool-Guides |
| `workflow_feedback` | `true` | Workflow-Feedback in den Antworten liefern |
| `action_policy.enabled` | `false` | Zusätzliche Freigabepolitik aktivieren |
| `action_policy.deny` | `[]` | Harte Verbote; eine Freigabe überstimmt sie nie |

### Danger Zone

Diese Berechtigungen schalten potenziell kritische Aktionen frei:

```yaml
agent:
  # Danger Zone - bei Neuinstallationen standardmäßig deaktiviert
  allow_shell: false              # Tool execute_shell
  allow_python: false             # execute_python, save_tool, execute_skill
  allow_unsafe_host_execution: false  # Host-Python, Windows-Shell und unsandboxte Linux-Shell ausdrücklich erlauben
  allow_unsandboxed_shell: false  # Host-Shell ohne Sandbox auf Linux und macOS braucht hier ein explizites true
  allow_filesystem_write: false   # Schreibzugriffe auf das Dateisystem
  allow_network_requests: false   # Tool api_request
  allow_remote_shell: false       # Tool execute_remote_shell
  allow_self_update: false        # Tool manage_updates
  allow_package_manager: false    # strukturierte Paketverwaltung des Betriebssystems (braucht zusätzlich package_manager.enabled)
  allow_mcp: false                # MCP-Server-Verbindungen
  # Hinweis: Web-Scraping wird jetzt über `tools.web_scraper.enabled` gesteuert
  # (siehe unten). Der alte Schlüssel `allow_web_scraper` wird beim Start
  # automatisch migriert und ist deprecated.
  sudo_enabled: false             # Tool execute_sudo (braucht einen Vault-Eintrag)
  sudo_unrestricted: false        # Sudo-Schreibzugriffe außerhalb des Installationsverzeichnisses erlauben
```

- `allow_shell` – Shell-Befehle erlauben
- `allow_python` – Python-Code ausführen
- `allow_filesystem_write` – Dateien schreiben
- `allow_network_requests` – HTTP-Requests
- `allow_remote_shell` – SSH-Remote-Shell
- `allow_self_update` – Auto-Update
- `allow_mcp` – MCP-Server
- `tools.web_scraper.enabled` – Web-Scraping (ersetzt `allow_web_scraper`)
- `sudo_enabled` – Sudo-Befehle (Passwort im Vault)
- `allow_unsafe_host_execution` – unsicherer Ausnahmefall für Host-Python, Windows-Shell und unsandboxte Linux-Shell
- `allow_unsandboxed_shell` – Host-Shell ohne Sandbox auf Linux und macOS
- `allow_package_manager` – Paketverwaltung (zusätzlich `package_manager.enabled` nötig)
- `sudo_unrestricted` – Sudo-Schreibzugriffe außerhalb des Installationsverzeichnisses

> [!WARNING]
> Ist `allow_filesystem_write` deaktiviert, kann der Agent keine Dateien verändern. Das begrenzt die Funktionalität, erhöht aber die Sicherheit.

> [!WARNING]
> `allow_unsafe_host_execution` und `allow_unsandboxed_shell` heben die Sandbox auf. Sie bleiben auch bei fehlendem Schlüssel `false`; nur ein ausdrückliches `true` schaltet sie frei.

> 🖥️ **Web-UI:** Öffne **Konfiguration → ⚠️ Gefahrenzone**, um `allow_shell`, `allow_python`, `allow_filesystem_write` und die übrigen Berechtigungsschalter umzuschalten.

### Weitere Agent-Schalter

```yaml
agent:
  # Kompaktiert ältere native Tool-Runden im laufenden Request
  history_compaction:
    enabled: true
    keep_recent_tool_rounds_full: 2

  # Erkennt strukturell unvollständige Text-Fortsetzungen ohne Tool-Aufruf
  announcement_detector:
    enabled: true

  # Gates für die automatische Erzeugung von Cheatsheets und Skills
  reuse_first:
    auto_materialize: true
    require_success_signal: true
    min_steps: 3
    max_artifacts_per_session: 1
```

`reuse_first.auto_materialize` ist standardmäßig an, verlangt aber ein Erfolgssignal: Läufe, in denen ein Tool-Fehler auftrat, werden nicht als Wissen übernommen.

### Output Compression

Kürzt übergroße Tool-Ausgaben zuerst über `tool_output_limit` und komprimiert danach den behaltenen Inhalt. Standard: aktiv.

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
      enabled: true             # große homogene Objekt-Arrays verdichten
      max_rows: 50
    reversible:
      enabled: true             # Originalausgaben archivieren, damit Verdichtungen später erweiterbar bleiben
      max_age_hours: 24
      primary_output_vault: true
      max_inline_chars: 0        # 0 = automatisch 3 % des Modell-Kontexts (6000-32000)
```

> Siehe `documentation/output_compression.md` für Details.

> 🔍 **Deep Dive: Kontextfenster**
> Das `context_window` sollte dem tatsächlichen Limit deines LLM-Modells entsprechen. Typische Werte:
> - GPT-3.5: 16384
> - GPT-4: 8192 oder 32768
> - Claude 3: 200000
> - Llama 3.1: 128000
> - Gemini: 1000000+

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Verhalten → Output-Kompression**.
2. Aktiviere die Kompression und passe Schwellenwerte sowie Shell-/Python-/API-Filter an.
3. Speichern.

---

## Tool-Konfiguration

Unter *Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen* kannst du einzelne Tools aktivieren, deaktivieren oder, sofern angeboten, auf Nur-Lesen stellen. Besonders nützlich für `memory`, `knowledge_graph`, `secrets_vault` oder `web_scraper`. Document Creator hat keine Nur-Lesen-Option. Geliefertes HTML/Markdown wird standardmäßig offline gerendert; die Admin-Freigabe erlaubt öffentliche externe Bilder, Fonts, Stylesheets und Skripte. Private Ziele bleiben gesperrt. Der Verbindungstest prüft die gespeicherten Einstellungen einschließlich des Sicherheitsnachweises. Details: [Document Creator](../../document-creator.md).

Eingebaute Tools, Skill-Uploads und Medienverfolgung lassen sich alle unter *Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen* in der Web-UI konfigurieren. Verwandte Bereiche sind *Konfiguration → Agent-Werkzeuge → Skill-Manager*, *Daemon-Skills*, *Informations-Tools*, *Netzwerk-Tools* und *Konfiguration → System → Datenbanken*.

### YAML-Referenz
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
    enabled: false             # opt-in; langlebige Daemon-Prozesse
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
    enabled: true              # Kalender- und Todo-Tools (manage_appointments, manage_todos)
  python_secret_injection:
    enabled: false
  media_conversion:
    enabled: false
    readonly: false
    ffmpeg_path: ""
    imagemagick_path: ""
    timeout_seconds: 120
  video_download:
    enabled: true              # Suche und Info; Download und Transkription sind separat freigegeben
    readonly: false
    allow_download: false
    allow_transcribe: false
    mode: docker               # docker oder native (braucht yt-dlp auf dem Host)
    max_file_size_mb: 500
  send_youtube_video:
    enabled: true
  browser_automation:
    enabled: false
  virtual_desktop:
    enabled: false             # braucht zusätzlich virtual_desktop.allow_agent_control
  virtual_computers:
    enabled: false             # braucht zusätzlich virtual_computers.enabled
  qr_code:
    enabled: false
    readonly: true             # erlaubt Presets und Scan, blockiert generate und batch_generate
  office_document:
    enabled: false
    readonly: false
  office_workbook:
    enabled: false
    readonly: false
  python_tool_bridge:
    enabled: false              # erlaubt Python-Skills, native Tools über die HTTP-Bridge zu rufen
    allowed_tools: []           # explizite Whitelist; leer = keine
    allowed_sql_connections: [] # SQL-Namen für die sql_query-Bridge; leer = gesperrt
  python_timeout_seconds: 30
  skill_timeout_seconds: 120
  background_timeout_seconds: 3600
  web_scraper:
    enabled: false                # lädt externe Seiten in den Agent-Kontext; bewusst aktivieren
    summary_mode: false
    summary_provider: ""
  wikipedia:
    summary_mode: false
    summary_provider: ""
  ddg_search:
    summary_mode: false
    summary_provider: ""
  pdf_extractor:
    enabled: true
    summary_mode: false
    summary_provider: ""
  document_creator:
    enabled: false
    backend: maroto
    output_dir: data/documents
    allow_remote_resources: false  # Admin-Freigabe für öffentliche HTML-/Markdown-Ressourcen
    gotenberg:
      url: ""  # nativ: http://127.0.0.1:3000; Docker: http://gotenberg:3000; privates /debug nötig
      timeout: 120
```

### Schlüsseloptionen

| Option | Standard | Beschreibung |
|--------|----------|--------------|
| `python_timeout_seconds` | `30` | Zeitlimit für Python-/Shell-Ausführung im Vordergrund |
| `skill_timeout_seconds` | `120` | Zeitlimit für die Skill-Ausführung |
| `background_timeout_seconds` | `3600` | Zeitlimit für Hintergrundausführungen, bevor sie erzwungen beendet werden |
| `skill_manager.allow_uploads` | `true` | Erlauben, neue Python-Skills hochzuladen |
| `skill_manager.require_scan` | `true` | Sicherheitsscan vor dem Aktivieren neuer Skills verlangen |
| `skill_manager.max_upload_size_mb` | `1` | Maximale Uploadgröße in MB |
| `media_registry.enabled` | `true` | Mediendateien in einem Registry-Index erfassen |
| `planner` | `enabled: true` | Kalender- und Todo-Tools (`manage_appointments`, `manage_todos`) |
| `daemon_skills` | `enabled: false` | Langlebige Daemon-Prozesse; der Stundenschlüssel heißt `max_budget_per_hour` |
| `media_conversion` | `enabled: false` | FFmpeg- und ImageMagick-Pfade, `timeout_seconds` |
| `video_download` | `enabled: true` | Suche und Info; `allow_download`, `allow_transcribe`, `readonly`, `mode`, `max_file_size_mb` |
| `send_youtube_video` | `enabled: true` | YouTube-Links als eingebettete Player im Web-Chat |
| `browser_automation` | `enabled: false` | Stealth-Browser-Sidecar |
| `virtual_desktop` | `enabled: false` | Braucht zusätzlich `virtual_desktop.allow_agent_control` |
| `virtual_computers` | `enabled: false` | Braucht zusätzlich `virtual_computers.enabled` |
| `qr_code` | `enabled: false` | `readonly: true` erlaubt Presets und Scan, blockiert `generate` und `batch_generate` |
| `office_document` / `office_workbook` | `enabled: false` | Brauchen zusätzlich `virtual_desktop.enabled` und `allow_agent_control` |
| `knowledge_graph` | `enabled: true` | `auto_extraction`, `prompt_injection`, `max_prompt_nodes`, `max_prompt_chars`, `retrieval_fusion`, `min_semantic_similarity`, `exclude_node_types`, `protect_optimize_sources` |

---

## Skill Manager

Der Skill Manager ist in der **Web-UI** unter *Konfiguration → Agent-Werkzeuge → Skill-Manager* erreichbar. Dort kannst du Python-Skills hochladen, aktivieren, deaktivieren und über den integrierten Sicherheits-Scan prüfen lassen.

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
      enabled: false             # optionaler externer NVIDIA-SkillSpector-CLI-Scanner
      command_path: skillspector
      timeout_seconds: 60
      max_output_kb: 512
```

- Alle hochgeladenen Skills werden auf verdächtige Muster gescannt
- **Python Secret Injection** unter **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** muss aktiv sein, damit Skills Vault-Secrets nutzen können (YAML: `tools.python_secret_injection.enabled`)
- Der Guardian kann optional Code-Reviews durchführen

---

## Media Registry

Die Media Registry wird primär über **`media_registry.enabled`** in der `config.yaml` aktiviert (kein eigener Config-Menüpunkt). Verwaltung generierter Medien erfolgt über die Seite **Galerie** (`/gallery`). Sie kümmert sich um das Katalogisieren von Bildern, Videos und Audiodateien inklusive EXIF-Metadaten und Duplikat-Erkennung.

```yaml
media_registry:
  enabled: true
```

---

## Background Tasks

Hintergrund-Verarbeitung für Follow-ups, Cron-Jobs und Wait-Events. In der **Web-UI** unter *Konfiguration → Agent-Verhalten → Optimierungen* (Gruppe **Hintergrundverarbeitung**) lassen sich Timeout- und Retry-Werte anpassen.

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

**Anwendungsfälle:**
- **Follow-ups**: "Erinnere mich morgen daran..."
- **Cron-Jobs**: Regelmäßige Aufgaben planen
- **Wait-Events**: Auf externe Ereignisse warten

---

## Embeddings-Konfiguration

Embeddings versorgen das Langzeitgedächtnis und die semantische Suche.

> 🖥️ **Web-UI:** Gehe zu **Konfiguration → KI-Modelle → Embeddings**, um Provider, Modell und Multimodal-Optionen zu wählen.

### YAML-Referenz
```yaml
embeddings:
  provider: local-granite    # Standard für Neuinstallierungen, Provider-ID, "internal" oder "disabled"
  local:
    backend: auto
    context_size: 2048
    batch_size: 2048
  internal_model: ""         # veraltet: Modell, wenn der Haupt-LLM-Provider genutzt wird
  external_url: ""           # veraltet: URL eines eigenen Endpunkts
  external_model: ""         # veraltet: Modell des eigenen Endpunkts
  multimodal: false
  multimodal_format: auto
  local_ollama:
    enabled: false
    model: nomic-embed-text
    container_port: 11435
    use_host_gpu: false
    gpu_backend: auto
```

### Embedding-Provider

| Provider | Beschreibung | Geeignet für |
|----------|--------------|--------------|
| `internal` | Nutzt den Haupt-LLM-Provider | Einfachheit, gemeinsamer API-Key |
| `ollama` | Lokale Embedding-Modelle | Datenschutz, keine API-Kosten |
| Eigener Endpunkt | Eigenes Embedding-Service | Performance-Optimierung |

### Empfohlene lokale Embedding-Modelle

| Modell | Dimensionen | Größe | Qualität |
|-------|-------------|-------|----------|
| `nomic-embed-text` | 768 | Klein | Gut |
| `mxbai-embed-large` | 1024 | Mittel | Sehr gut |
| `snowflake-arctic-embed` | 768 | Klein | Gut |

> [!TIP]
> Für lokale Installationen nutze Ollama mit `nomic-embed-text` – schnelle, kostenlose Embeddings ohne API-Kosten.

---

## Personality – Persönlichkeit

Unter *Konfiguration → Agent-Verhalten → Persönlichkeit* lässt sich das Verhalten und die Stimmung von AuraGo anpassen. Der Block `personality` steuert die Personality Engine, die Stimmungsanalyse und die Benutzerprofilierung.

> 🖥️ **Web-UI:** Öffne **Konfiguration → Agent-Verhalten → Persönlichkeit**, um das Basisprofil zu wählen, V2 zu aktivieren sowie Emotionssynthese, Inneren Voice und Persona-Booster zu konfigurieren.

### YAML-Referenz
```yaml
personality:
  core_personality: neutral
  engine: false
  engine_v2: false
  user_profiling: false
  user_profiling_threshold: 3
  emotion_synthesizer:
    enabled: false
    min_interval_seconds: 60
    max_history_entries: 100
    trigger_on_mood_change: true
    trigger_always: false
  inner_voice:
    enabled: false
    min_interval_secs: 60
    max_per_session: 20
    decay_turns: 3
    decay_max_age_secs: 300
  persona_booster:
    enabled: true               # stärkere Basisstimme plus temporäre Phasen (nicht für neutral)
    intensity: strong           # mild | strong | wild
    spontaneous: true
    cooldown_minutes: 20        # nur starke Auslöser starten in N Minuten eine neue Phase (0-1440)
```

### Persönlichkeits-Optionen erklärt

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `core_personality` | `neutral` | Basisprofil: `neutral`, `friend`, `professional`, `punk`, `terminator` |
| `engine` | `false` | Personality Engine aktivieren |
| `engine_v2` | `false` | LLM-basierte Stimmungsanalyse; `engine_v2: true` schaltet die Engine implizit ein |
| `user_profiling` | `false` | Präferenzen aus Gesprächen lernen |
| `user_profiling_threshold` | `3` | Bestätigungen, bevor ein Trait in den Prompt injiziert wird |
| `emotion_synthesizer.enabled` | `false` | Emotionssynthese für Antworten |
| `emotion_synthesizer.max_history_entries` | `100` | Maximale Zahl gespeicherter Emotionseinträge |
| `inner_voice.enabled` | `false` | Optionaler kurzer Gedanke des Agenten in der Ich-Form nach jeder Chat-Runde, als nicht vertrauenswürdige, nur tonwirksame Daten in den nächsten System-Prompt injiziert; seine Kategorie kann einen festen, von AuraGo formulierten Hinweis zum Arbeitsstil hinzufügen |
| `inner_voice.decay_turns` | `3` | Der Gedanke verfällt nach dieser Zahl an Runden |
| `inner_voice.decay_max_age_secs` | `300` | Absolute Altersgrenze, auch wenn keine neue Runde ankommt |
| `persona_booster.enabled` | `true` | Stärkere Basisstimme plus temporäre Phasen (nicht für `neutral`, Missionen oder Co-Agents) |
| `persona_booster.intensity` | `strong` | `mild`, `strong` oder `wild` |
| `persona_booster.spontaneous` | `true` | Zufällige Phasen erlauben |
| `persona_booster.cooldown_minutes` | `20` | Minuten, in denen nach einer Phase nur starke Auslöser eine neue starten (0–1440) |

> [!NOTE]
> `inner_voice` setzt `emotion_synthesizer` und `engine_v2` voraus; `emotion_synthesizer` benötigt `engine_v2`. AuraGo schaltet die fehlenden Stufen selbst nach, wenn du nur den Inneren Voice aktivierst.

### Adaptive Dynamik

Die Personality Engine führt transaktionale Dynamik-Werte mit, die zeigen, wie sich der Charakter im Umgang mit dir entwickelt: **Belastung** (steigt durch Kritik und Konflikte), **Vertrautheit** (wächst durch wiederkehrende, positive Interaktion) und **Reibung**. Belastung und Reibung klingen mit der Zeit ab; die Stimme und das Antwortverhalten beeinflussen sie live. Das Dashboard zeigt die aktuelle Dynamik auf der Persönlichkeits-Karte mit Verlaufs-Trend (stabil, erholt sich, angespannt) und bietet einen Reset an: `POST /api/personality/dynamics/reset` setzt die Dynamik auf null und den Affect auf Ruhewerte, ohne Traits, gelebte Notizen oder die aktive Persona zu verändern.

---

## Co-Agents – Parallele Sub-Agenten

Aktiviere spezialisierte Co-Agents für komplexe Aufgaben unter *Konfiguration → Agent-Verhalten → Co-Agenten*. Der Block `co_agents` konfiguriert parallele Sub-Agenten (Spezialisten), die AuraGo für komplexe Aufgaben starten kann.

> 🖥️ **Web-UI:** Öffne **Konfiguration → Agent-Verhalten → Co-Agenten**, um das System zu aktivieren, Parallelitätsgrenzen zu setzen und die Spezialisten zu konfigurieren.

### YAML-Referenz
```yaml
co_agents:
  enabled: false
  max_concurrent: 3
  budget_quota_percent: 25           # Anteil am Tagesbudget (0 = keine reservierte Quote)
  max_context_hints: 6
  max_context_hint_chars: 180
  max_result_bytes: 100000
  queue_when_busy: true
  cleanup_interval_minutes: 10
  cleanup_max_age_minutes: 30
  llm:
    provider: ""                   # Provider-ID; leer = Haupt-LLM übernehmen
  circuit_breaker:
    max_tool_calls: 12             # 0 bzw. nicht gesetzt fällt zur Laufzeit auf 10 zurück
    timeout_seconds: 300
    max_tokens: 0                  # 0 = unbegrenzt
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
      additional_prompt: ""      # leer = eingebaute mehrsprachige Schreibvorgaben
      cheatsheet_id: ""
```

### Co-Agents-Optionen erklärt

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `enabled` | `false` | Co-Agents aktivieren |
| `max_concurrent` | `3` | Maximale parallele Co-Agents |
| `budget_quota_percent` | `25` | Tagesbudget-Reserve (`0` = deaktiviert) |
| `max_result_bytes` | `100000` | Co-Agent-Ergebnisse nach dieser Byte-Zahl kürzen |
| `queue_when_busy` | `true` | Warteschlange bei voller Auslastung |
| `circuit_breaker.max_tool_calls` | `12` | Maximale Tool-Aufrufe, bevor ein Co-Agent abgebrochen wird |
| `circuit_breaker.timeout_seconds` | `300` | Maximale Laufzeit pro Co-Agent (Sekunden) |
| `retry_policy.max_retries` | `1` | Wiederholungen bei temporären Fehlern |
| `specialists.*.enabled` | `false` | Einzelnen Spezialistentyp aktivieren |
| `specialists.*.additional_prompt` | `""` | Zusätzliche Anweisungen pro Spezialist |

---

## Logging-Konfiguration

> 🖥️ **Web-UI:** Gehe zu **Konfiguration → System → Protokolle**, um Datei- und Prompt-Logging zu aktivieren.

### YAML-Referenz
```yaml
logging:
  enable_file_log: true
  enable_prompt_log: false    # schreibt vollständige LLM-Anfragen nach log/prompts.log (kann sensible Daten enthalten)
  log_dir: ./log
```

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `enable_file_log` | `true` | Logs in Dateien schreiben |
| `enable_prompt_log` | `false` | Vollständige LLM-Anfragen nach `log/prompts.log` schreiben (kann sensible Daten enthalten) |
| `log_dir` | `./log` | Verzeichnis für die Logdateien |

Die Logdateien werden automatisch rotiert und nach Datum benannt:
- `log/aurago_2026-03-08.log`
- `log/aurago_2026-03-07.log`

---

## Weitere Konfigurationsblöcke (Übersicht)

Die folgenden Blöcke können ebenfalls über die Web-UI oder ergänzend in `config.yaml` konfiguriert werden. Die wichtigsten Parameter sind hier kompakt zusammengefasst:

| Block | Zweck | YAML-Kurzbeispiel |
|-------|-------|-------------------|
| `telegram` | Telegram Bot | `telegram:`<br>`  telegram_user_id: 12345678`<br>`  readonly: false`<br>Bot-Token nur im Vault (`telegram_bot_token`) |
| `whatsapp` | WhatsApp-Kanal | `whatsapp:`<br>`  enabled: false`<br>`  mode: dedicated`<br>`  owner_numbers: []`<br>`  readonly: false` |
| `discord` | Discord Bot | `discord:`<br>`  enabled: false`<br>`  guild_id: "..."`<br>`  allowed_channel_ids: []`<br>Bot-Token nur im Vault (`discord_bot_token`) |
| `email_accounts` | E-Mail IMAP/SMTP (Array) | `email_accounts:`<br>`  - id: personal`<br>`    name: Personal`<br>`    imap_host: imap.gmail.com`<br>`    smtp_host: smtp.gmail.com` |
| `email` | *(Legacy)* E-Mail IMAP/SMTP | `email:`<br>`  enabled: false`<br>`  imap_host: imap.gmail.com`<br>`  smtp_host: smtp.gmail.com` |
| `home_assistant` | Home Assistant | `home_assistant:`<br>`  enabled: false`<br>`  url: "http://homeassistant.local:8123"`<br>`  allowed_services: []`<br>`  blocked_services: []` |
| `docker` | Docker API | `docker:`<br>`  enabled: false`<br>`  host: "unix:///var/run/docker.sock"`<br>`  allow_host_access: false` |
| `package_manager` | Paketverwaltung des Hosts | `package_manager:`<br>`  enabled: false`<br>`  readonly: false`<br>`  auto_detect: true`<br>`  allow_install: true`<br>`  allow_remove: true`<br>`  allow_upgrade: true` |
| `mqtt` | MQTT-Broker und Relay | `mqtt:`<br>`  enabled: false`<br>`  broker: ""`<br>`  relay_to_agent: false`<br>`  allow_unauthenticated_relay: false`<br>`  allow_untrusted_transport: false` |
| `homepage` | Verwaltete Website-Projekte | `homepage:`<br>`  enabled: false`<br>`  allow_deploy: false`<br>`  allow_container_management: true`<br>`  allow_local_server: false` |
| `budget` | Kostenkontrolle | `budget:`<br>`  enabled: true`<br>`  daily_limit_usd: 5`<br>`  enforcement: warn`<br>`  reset_hour: 0`<br>`  models: []`<br>`  default_cost:`<br>`    input_per_million: 0.4`<br>`    output_per_million: 0.7` |
| `fallback_llm` | Backup-LLM | `fallback_llm:`<br>`  enabled: false`<br>`  provider: ""` |
| `co_agents` | Parallele Sub-Agenten | `co_agents:`<br>`  enabled: false`<br>`  max_concurrent: 3` |
| `decisions` / `decision_consumers` | Optionales Entscheidungsmodell; jeder Verbraucher einzeln abschaltbar | `decisions:`<br>`  enabled: false`<br>`  backend: local`<br>`  provider: ""`<br>`  model: ""`<br>`  deployment: auto`<br>`  cpu_fallback_allowed: false`<br>`decision_consumers:`<br>`  memory_rerank:`<br>`    enabled: false` |
| `agentmail` | E-Mail-Relay in den Agenten | `agentmail:`<br>`  enabled: false`<br>`  relay_to_agent: false`<br>`  allowed_senders: []`<br>`  max_attachment_mb: 10` |
| `ldap` | Verzeichnisdienst für die Anmeldung | `ldap:`<br>`  enabled: false`<br>`  readonly: true`<br>`  tls_mode: ""`<br>`  base_dn: ""`<br>`  bind_dn: ""` |
| `composio` | Composio-Toolkits | `composio:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_destructive: false`<br>`  allow_natural_language_input: false` |
| `circuit_breaker` | Resilienz | `circuit_breaker:`<br>`  max_tool_calls: 20`<br>`  llm_timeout_seconds: 600` |
| `auth` | Login-Schutz | `auth:`<br>`  enabled: true`<br>`  session_timeout_hours: 24` |
| `llm_guardian` | Sicherheitsprüfung | `llm_guardian:`<br>`  enabled: false`<br>`  default_level: medium`<br>`  fail_safe: block`<br>`  cache_ttl: 300`<br>`  max_checks_per_minute: 60`<br>`  scan_documents: false`<br>`  scan_emails: false` |
| `guardian` | Regex- und PromptSanitizer-Prüfung | `guardian:`<br>`  max_scan_bytes: 16384`<br>`  scan_edge_bytes: 6144`<br>`  injection_guard:`<br>`    enabled: false`<br>`  promptsec:`<br>`    preset: strict` |
| `mcp_server` | MCP-Interoperabilität | `mcp_server:`<br>`  enabled: false`<br>`  require_auth: true` |
| `sandbox` | Isolierte Ausführung | `sandbox:`<br>`  enabled: true`<br>`  backend: docker`<br>`  network_enabled: false`<br>`  allow_local_python_fallback: false` |
| `notifications` | Push-Benachrichtigungen | `notifications:`<br>`  ntfy:`<br>`    enabled: false`<br>`  pushover:`<br>`    enabled: false` |
| `tailscale` | Tailscale VPN | `tailscale:`<br>`  enabled: false`<br>`  tsnet:`<br>`    enabled: false` |
| `ollama` | Lokale LLM-Verwaltung | `ollama:`<br>`  enabled: false`<br>`  url: ""`<br>`  managed_instance:`<br>`    enabled: false`<br>`    container_port: 11434`<br>`    use_host_gpu: false`<br>`    gpu_backend: auto` |
| `proxmox` / `ansible` | Infrastruktur | Jeweils `enabled: false`, `url: ""`, `readonly: false` |
| `meshcentral` | Control-WebSocket für Geräte, Wake, Strom und MeshAgent-Befehle | `enabled: false`, `readonly: true`, `allow_power_actions: false` |
| `github` | GitHub API | `github:`<br>`  enabled: false`<br>`  owner: ""` |
| `s3` / `onedrive` / `webdav` / `koofr` | Cloud-Speicher | Jeweils `enabled: false`, Endpoint/Credentials in UI/Vault |
| `paperless_ngx` | Dokumentenworkflow | `paperless_ngx:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""` |
| `telnyx` / `rocketchat` | Telefonie/Chat | `enabled: false`, Details über Web-UI |
| `google_workspace` | Google APIs | `google_workspace:`<br>`  enabled: false`<br>`  gmail: false`<br>`  drive: false` |
| `egg_mode` | Worker-Mode | `egg_mode:`<br>`  enabled: false`<br>`  master_url: ""`<br>`  egg_id: ""`<br>`  nest_id: ""`<br>`  tls_pin_sha256: ""`<br>`  tls_skip_verify: false` |
| `invasion_control` | Remote Deployment | `invasion_control:`<br>`  enabled: false`<br>`  readonly: false` |
| `security_proxy` | Reverse Proxy | `security_proxy:`<br>`  enabled: false`<br>`  domain: ""`<br>`  rate_limiting:`<br>`    enabled: false` |
| `indexing` | Datei-Indexierung; Medien je Ordner per `allow_media_analysis` freigeben | `indexing:`<br>`  enabled: true`<br>`  poll_interval_seconds: 60`<br>`  index_images: false` |
| `a2a` | Agent-to-Agent | `a2a:`<br>`  server:`<br>`    enabled: false`<br>`    port: 0`<br>`    streaming: false`<br>`  client:`<br>`    enabled: false` |
| `realtime_speech` | Live-Sprachsessions | `realtime_speech:`<br>`  enabled: false`<br>`  default_profile: ""` |
| `virtual_computers` | Verwaltete virtuelle Computer | `virtual_computers:`<br>`  enabled: false`<br>`  auto_setup: false`<br>`  readonly: false`<br>`  allow_internet: false`<br>`  allow_persistent: false`<br>`  allow_publish: false`<br>`  allow_volumes: false`<br>`  allow_agent_tasks: false` |
| `virtual_desktop` | Virtual Desktop und Browser-Computer | `virtual_desktop:`<br>`  enabled: true`<br>`  readonly: false`<br>`  allow_agent_control: false`<br>`  allow_generated_apps: true`<br>`  allow_python_jobs: false`<br>`  retronet_enabled: true` |
| `retro_games` | Index der browser-spielbaren Arcade-Spiele | `retro_games:`<br>`  enabled: true`<br>`  agent_access: true` |
| `unkernel` | Browser-Linux (Wisp) | `unkernel:`<br>`  enabled: true`<br>`  agent_access: true`<br>`  network:`<br>`    enabled: true`<br>`    allow_lan: false` |
| `manus` | Asynchrone Manus-Aufgaben | `manus:`<br>`  enabled: false`<br>`  read_only: true` |
| `ai_gateway` | Native Cloudflare-Routen und gemeinsame Datenschutzregeln; ausdrücklich gewählte `cloudflare-rest`-Anbieter bleiben eigenständig. | `ai_gateway:`<br>`  enabled: false`<br>`  account_id: ""`<br>`  gateway_id: ""`<br>`  huggingface_provider_slug: ""`<br>`  log_mode: metadata_only`<br>`  request_timeout_ms: 0`<br>`  metadata: {}` |
| `omniroute` | OpenAI-kompatibles Gateway | `omniroute:`<br>`  enabled: false`<br>`  mode: managed` |
| `evomap` | EvoMap GEP/A2A | `evomap:`<br>`  enabled: false`<br>`  readonly: true` |
| `music_generation` | KI-Musik | `music_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  max_daily: 0` |
| `firewall` | Firewall-Integration | `firewall:`<br>`  enabled: false`<br>`  mode: readonly` |
| `consolidation` | Nightly Gedächtnis-Optimierung | `consolidation:`<br>`  enabled: true`<br>`  auto_optimize: false`<br>`  archive_retain_days: 30`<br>`  catchup_minutes: 0` |
| `remote_control` | Verteilte Remote-Ausführung | `remote_control:`<br>`  enabled: false`<br>`  readonly: true`<br>`  discovery_port: 8092`<br>`  max_file_size_mb: 50` |
| `sql_connections` | Externe Datenbankverbindungen | `sql_connections:`<br>`  enabled: false`<br>`  max_pool_size: 5`<br>`  connection_timeout_sec: 30`<br>`  query_timeout_sec: 120` |
| `web_config` | Web-basierter Konfigurationseditor | `web_config:`<br>`  enabled: true` |
| `netlify` | Netlify-Sites | `netlify:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_deploy: false`<br>`  allow_site_management: false` |
| `fritzbox` | AVM Fritz!Box TR-064 | `fritzbox:`<br>`  enabled: false`<br>`  host: fritz.box`<br>`  port: 49000`<br>`  https: false` |
| `adguard` | AdGuard Home | `adguard:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""`<br>`  username: ""` |
| `journal` | Journaleinträge | `journal:`<br>`  auto_entries: true`<br>`  daily_summary: true` |
| `llm_router` | Optionaler task-basierter Modell-Router | `llm_router:`<br>`  enabled: false`<br>`  helper_fallback: true`<br>`  areas:`<br>`    coding: {provider: "", model: ""}` |
| `newspaper` | Persönliche Tageszeitung (Desktop-App) | `newspaper:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_email: false`<br>`  allow_telegram: false`<br>`  allow_whatsapp: false` |
| `treg` | treg-Katalog-Gateway (drei Agent-Tools) | `treg:`<br>`  enabled: false`<br>`  readonly: true`<br>`  max_call_cost_micro: 1000000`<br>`  allowed_endpoints: []` |
| `model_catalog` | Gebündelter Provider-/Modellkatalog für UI und Fähigkeitserkennung | `model_catalog:`<br>`  enabled: true`<br>`  disabled_providers: []`<br>`  catalog_only_visible: true` |
| `detective` | Gebundene Desktop-Recherchen (Intensitätsprofile) | `detective:`<br>`  enabled: true`<br>`  readonly: false`<br>`  profiles:`<br>`    quick: {seconds: 300, tools: 40, iterations: 60, tokens: 0}` |
| `flows` | Visuelle EasyDrag-Flows: Missionen mit eigener Engine ([Kapitel 11](11-missions.md#flow-missionen-easydrag)). Grenzen: Läufe 1–32, Zweige pro Lauf 1–16, Aufbewahrung 1–365 Tage, 10–5000 Läufe pro Flow; `ai_provider` leer = Hauptmodell. Änderungen an einer Grenze brauchen einen Neustart. `enabled` aus sperrt EasyDrag und die API sofort; veröffentlichte Flows laufen bis zum Neustart weiter, und einen schon laufenden Lauf kann man weiter stoppen. `ai_provider` gilt sofort. | `flows:`<br>`  enabled: true`<br>`  max_parallel_runs: 8`<br>`  max_parallel_nodes_per_run: 4`<br>`  run_retention_days: 30`<br>`  max_runs_per_flow: 200`<br>`  ai_provider: ""` |
| `local_wikipedia` | Offline-Wikipedia (Kiwix-ZIM), Agenten-Tool und Desktop-App | `local_wikipedia:`<br>`  enabled: false`<br>`  agent_access: true`<br>`  language: ""`<br>`  variant: nopic`<br>`  data_dir: ""`<br>`  update_check: true` |
| `storymaker` | Storymaker-Videostudio und KI-Autor | `storymaker:`<br>`  enabled: true`<br>`  agent:`<br>`    enabled: true`<br>`    max_daily_jobs: 10`<br>`  render:`<br>`    timeout_seconds: 3600`<br>`    max_duration_seconds: 900` |
| `chibi_sensei` | Chibi Sensei Trainingsstudio für kleine Modelle | `chibi_sensei:`<br>`  enabled: true`<br>`  dataset:`<br>`    max_rows: 50000`<br>`  generator:`<br>`    max_daily_rows: 5000` |
| `findit` | Inventar, Lagerorte und Bestandsprojekte | `findit:`<br>`  enabled: false`<br>`  agent_access: false`<br>`  readonly: false` |
| `kaggle` | Kaggle-Workspace und Notebook-IDE | `kaggle:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_download: false`<br>`  allow_remote_execute: false` |
| `brave_search` | Brave-Websuche für den Agenten | `brave_search:`<br>`  enabled: false`<br>`  country: ""`<br>`  lang: ""`<br>Token nur im Vault (`brave_search_api_key`) |
| `virustotal` | VirusTotal-Verdachtsprüfung für Dateien | `virustotal:`<br>`  enabled: false`<br>API-Key nur im Vault (`virustotal_api_key`) |
| `grafana` | Grafana-Metriken lesen | `grafana:`<br>`  enabled: false`<br>`  base_url: ""`<br>`  readonly: true`<br>`  request_timeout: 15`<br>API-Key nur im Vault (`grafana_api_key`) |
| `uptime_kuma` | Uptime Kuma abfragen und Ausfälle an den Agenten melden | `uptime_kuma:`<br>`  enabled: false`<br>`  base_url: ""`<br>`  poll_interval_seconds: 30`<br>`  relay_to_agent: false`<br>API-Key nur im Vault (`uptime_kuma_api_key`) |
| `obsidian` | Obsidian über das Local-REST-API-Plugin | `obsidian:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  host: "127.0.0.1"`<br>`  port: 27124`<br>API-Key nur im Vault (`obsidian_api_key`) |
| `truenas` | TrueNAS: Pools, Datasets, Snapshots, Freigaben | `truenas:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  host: ""`<br>`  port: 443`<br>API-Key nur im Vault (`truenas_api_key`) |
| `jellyfin` | Jellyfin-Medienserver | `jellyfin:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  host: ""`<br>`  port: 8096`<br>API-Key nur im Vault (`jellyfin_api_key`) |
| `vercel` | Vercel-Sites, Deployments und Umgebungsvariablen | `vercel:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_deploy: false`<br>`  allow_project_management: false` |
| `gog` | Google Workspace über gog | `gog:`<br>`  enabled: false`<br>`  readonly: true`<br>`  accounts: []`<br>Konten und Freigaben in der Konfigurations-UI |
| `dograh` | Dograh-Sprachstack, verwaltet oder extern | `dograh:`<br>`  enabled: false`<br>`  mode: managed`<br>`  readonly: true`<br>`  api_url: "http://dograh-api:8000"` |
| `space_agent` | Space-Agent-Sidecar im Docker | `space_agent:`<br>`  enabled: false`<br>`  auto_start: true`<br>`  port: 3100`<br>`  https_enabled: true` |
| `cyd` | Cheap Yellow Display (Wanddisplay mit Overlay) | `cyd:`<br>`  enabled: false`<br>`  poll_seconds: 5`<br>`  overlay_ttl_seconds: 30`<br>`  allow_agent_control: true` |
| `cyd_creator` | CYD Creator: Firmware bauen und ausliefern ([Kapitel 25](25-cyd-creator.md)) | `cyd_creator:`<br>`  enabled: false`<br>`  build_timeout_seconds: 300`<br>`  memory_mb: 2048`<br>`  cpu_cores: 2`<br>`  ota:`<br>`    enabled: true` |
| `ruview` | RuView Wi-Fi-Sensing, experimentell ([Kapitel 30](30-ruview.md)) | `ruview:`<br>`  enabled: false`<br>`  readonly: true`<br>`  agent_access: false`<br>`  mode: docker`<br>`  source: esp32` |
| `rtl_sdr` | RTL-SDR-Dongle und Aufnahmen. Wenn nur ein Empfänger angeschlossen ist, kannst Du die USB-Port-ID leer lassen. | `rtl_sdr:`<br>`  enabled: false`<br>`  read_only: false`<br>`  allow_agent: false`<br>`  device: ""`<br>`  quota_gb: 10` |
| `video_studio` | Video Studio ([Kapitel 26](26-video-studio.md)) | `video_studio:`<br>`  enabled: false`<br>`  readonly: false`<br>`  max_asset_size_mb: 4096`<br>`  render_timeout_seconds: 7200`<br>`  plan:`<br>`    enabled: true` |
| `svg_generator` | SVG-Generator mit lokalem Modell | `svg_generator:`<br>`  enabled: false` |
| `aura_saga` | AuraSaga: KI-Erzähler und Sprecher | `aura_saga:`<br>`  ai:`<br>`    enabled: true`<br>`    max_calls_per_day: 400`<br>`  narrator:`<br>`    enabled: true`<br>`    cache_mb: 200` |
| `beyond` | Beyond: Stuhkreis und Robinson ([Kapitel 41](41-beyond.md)) | `beyond:`<br>`  enabled: true`<br>`  max_calls_per_day: 3000`<br>`  max_parallel_runs: 2`<br>`  stuhkreis:`<br>`    max_turns: 24`<br>`  robinson:`<br>`    max_steps: 2000` |
| `homedash` | HomeDash-Dashboards ([Kapitel 49](49-homedash.md)); hat keine Seite in der Web-UI-Konfiguration | `homedash:`<br>`  enabled: true`<br>`  readonly: false`<br>`  agent:`<br>`    access: write`<br>`  limits:`<br>`    max_dashboards: 50`<br>Nur die Quellen `system` und `home_assistant` haben einen Adapter |
| `heartbeat` | Herzschlag-Überwachung: Aufgaben, Termine, Mails | `heartbeat:`<br>`  enabled: false`<br>`  check_tasks: false`<br>`  check_appointments: false`<br>`  check_emails: false` |
| `memory_analysis` | Gedächtnisanalyse: Schwelle und Reflexionstag | `memory_analysis:`<br>`  auto_confirm_threshold: 0.92`<br>`  reflection_day: sunday`<br>`provider` und `model` sind veraltete Kompatibilitätsfelder |
| `sqlite` | Pfade der SQLite-Dateien | `sqlite:`<br>`  short_term_path: ./data/short_term.db`<br>`  inventory_path: ./data/inventory.db`<br>`  media_registry_path: ./data/media_registry.db` |
| `learnings` | Belegbasierte Einsichten aus dem Gedächtnis | `learnings:`<br>`  enabled: false` |
| `code_graph` | Code-Graph für Go, JS, JSX, TS, TSX und Python | `code_graph:`<br>`  enabled: false` |
| `shell_sandbox` | Shell-Sandkasten für Befehle | `shell_sandbox:`<br>`  enabled: false`<br>`  allow_unsafe_fallback: false`<br>`  max_memory_mb: 1024`<br>`  max_cpu_seconds: 30` |
| `golangci_lint` | golangci-lint als Werkzeug (braucht die ausführbare Datei) | `golangci_lint:`<br>`  enabled: false` |
| `rustfs` | RustFS-Objektspeicher als Sidecar | `rustfs:`<br>`  enabled: false`<br>`  bucket: aurago`<br>`  agent_access: false`<br>`  permissions:`<br>`    allow_read: false`<br>`    allow_write: false`<br>`    allow_delete: false`<br>Zugangsdaten nur im Vault |
| `store_llm_relay` | Modell-Relay des Stores | `store_llm_relay:`<br>`  port: 8099`<br>`  docker_network: ""` |

> [!NOTE]
> Für Details zu allen verfügbaren Parametern siehe `config_template.yaml` im Projektverzeichnis.

### Schreibschalter je Integration

Jede Integration hat eigene Freigaben für schreibende oder löschende Aktionen. Alle sind standardmäßig aus:

| Integration | Schalter | Standard | Wirkung |
|-------------|---------|----------|---------|
| `github` | `allow_delete` | `false` | Repositorys löschen; unabhängig von der Repository-Whitelist |
| `google_workspace` | `gmail_send`, `gmail_modify_labels`, `calendar_write`, `docs_write`, `sheets_write` | `false` | Mails senden, Labels ändern, Kalender-, Docs- und Sheets-Einträge schreiben |
| `onedrive` | `allow_public_share` | `false` | Anonyme Links; bestehende OAuth-Freigaben werden nie erweitert |
| `paperless_ngx` | `allow_delete` | `false` | Dokumente löschen; `readonly` hat Vorrang |
| `proxmox` | `allow_destructive` | `false` | VMs und Container zerstören |
| `homepage` | `allow_local_server` | `false` | **DANGER ZONE:** führt Python direkt auf dem Host aus, wenn Docker fehlt |
| `docker` | `allow_host_access` | `false` (Neuinstallation) | Host-Pfade, `docker.sock`, Devices, privileged-Modus und Host-Namespaces; ältere Configs ohne den Schlüssel behalten den Altwert `true` |

---

## Neue Laufzeiten und lokale Integrationen

Die folgenden Blöcke sind in der aktuellen Web-UI bzw. in `config_template.yaml` verfügbar. Alle Funktionen bleiben standardmäßig deaktiviert oder schreibgeschützt.

### AuraGo-Qwen – lokales Test- und Fallback-Modell

AuraGo-Qwen ist ein kleines, auf AuraGo-Tool-Calls abgestimmtes lokales Modell. Es ist für Tests und als kontrollierter Fallback gedacht, nicht als Ersatz für ein leistungsfähiges Cloud- oder großes lokales Modell. Öffne **Konfiguration → KI-Modelle → Lokale Modelle**, prüfe zuerst die Hardware und starte Installation oder Smoke-Test erst nach einer ausdrücklichen Admin-Aktion.

```yaml
local_llm:
  enabled: false
  backend: auto             # auto, cuda, sycl, vulkan, cpu
  model_family: qwen        # qwen, ling oder experimentell spark
  model_variant: q4_k_m     # qwen: q4_k_m/q8_0; ling: q4_k_l; spark: q4_k_m
  mtp: off                  # qwen: off/auto/mtp2; ling/spark: off
  context_size: 16384       # qwen: 16384/32768; ling: 16384; spark: 65536
  idle_timeout_minutes: 15
  listen_port: 18081        # nur Native-Betrieb, Loopback
```

Verwaltet wird immer genau eine Modellfamilie gleichzeitig:

- **AuraGo-Qwen** (Standard): Varianten `q4_k_m` und `q8_0`, 16K- oder 32K-Kontext, MTP optional.
- **AuraGo-Ling**: fest `q4_k_l` mit MTP off und 16K-Kontext (32K erst nach separater Qualifikation), eigene gepinnte Hybrid-Runtime.
- **AuraGo-Spark** (experimentell): fest `q4_k_m`, MTP off, fester 64K-Kontext, Thinking an, ein Slot ohne Speculative Decoding; mindestens 6 GB VRAM.

Die Rollen `test_only`, `fallback` und `primary` werden erst nach Gesundheits-, Tool-Call-, Speicher- und GPU/KV-Offload-Prüfungen aktiv. Bei `primary` ist ein regulärer Provider als Fallback erforderlich. Der Provider-ID `aurago-qwen-local` darf nicht manuell unter `providers` eingetragen werden; Modellname und API-Alias ergeben sich aus der gewählten Familie. Downloads sind größen- und SHA-256-geprüft; experimentelle CPU-, iGPU-, SYCL- oder Vulkan-Pfade benötigen eine Hardware-Bestätigung. Details: [AuraGo-Qwen](../../local_llm_aurago_qwen.md). Der Pull des Runtime-Images bricht nicht nach einer festen Zeit ab, solange Docker noch Fortschritt meldet; er scheitert erst nach 15 Minuten ohne Fortschritt (nach den ersten zwei Stunden) oder wenn das Installationslimit von sechs Stunden endet.

### Speech Lab

Speech Lab bindet die lokale s2s-ASR-/TTS-Pipeline an AuraGo an. Die aktive Kombination aus ASR, TTS und Stimme wird aus einem gemeinsamen `/ready`-Snapshot übernommen; AuraGo führt weiterhin Gespräch, LLM, Tools, Guardian und Memory aus. Die Kanäle werden unabhängig aktiviert:

```yaml
speech_lab:
  enabled: false
  base_url: http://s2s-vulkan:8765
  deployment:
    mode: managed             # managed: AuraGo installiert den verifizierten GHCR-Bundle; external: bestehender s2s-Stack
    bundle: stable
    gpu_backend: auto         # auto, vulkan oder cpu-Testpfad
    auto_start: true
    auto_update: false
  language: de
  chat_llm_provider_id: ""    # optionaler AuraGo-Provider für per Speech Lab transkribierte Webchat-Turns
  timeout_seconds: 60
  sip_enabled: false
  chat_input_enabled: false
  chat_output_enabled: false
```

Im Managed-Modus installiert AuraGo den kryptografisch signierten Bundle-Stack (gepinnter Signaturschlüssel) erst nach Admin-Bestätigung; `auto_update: false` hält den verifizierten Stand, bis ein Admin ihn erneuert. `AURAGO_SPEECH_LAB_BASE_URL` kann die URL zur Laufzeit überschreiben; das Browser Lab wird standardmäßig über Port `8766` aus dem aktuellen AuraGo-Host abgeleitet. Es gibt keinen stillen Cloud-Fallback. Siehe [Speech Lab](../../s2s_speech_lab.md).

### Native SIP-Telefonie

Die SIP-Konfiguration liegt unter `sip` und wird unter **Konfiguration → Sprache & Telefonie → SIP-Telefon** bearbeitet. Das Feature bleibt deaktiviert und schreibgeschützt, bis Account, Netzwerk und Berechtigungen ausdrücklich eingerichtet sind. Das Digest-Passwort gehört ausschließlich in den Vault-Schlüssel `sip_endpoint_password`.

```yaml
sip:
  preset_id: ""               # vom geführten Provider-Setup verwaltet; leer = Expertenkonfiguration
  enabled: false
  readonly: true
  bind_host: 127.0.0.1
  bind_port: 5060
  transport: udp
  prefer_srv: false           # DNS-SRV-Ziele bevorzugen, wenn der Provider das verlangt
  registrar: ""
  advertised_signaling_host: ""
  tls:
    cert_file: ""
    key_file: ""
    server_name: ""
  browser_media:
    enabled: false            # authentifiziertes WebRTC-Audio im Virtual Desktop
    bind_host: ""             # leer erbt sip.bind_host
    udp_port: 30100
  media:
    rtp_port_start: 30000
    rtp_port_end: 30099
    advertised_host: ""
  inbound:
    route: agent              # agent, manual, reject
    allowed_callers: []       # Positivliste mit Wildcards
    denied_callers: []        # Negativliste; hat Vorrang vor allowed_callers
  outbound:
    allowed_domains: []      # leer nutzt sip.domain
    denied_domains: []       # Negativliste; hat Vorrang
    allowed_users: []         # leer sperrt alle Ziele
    denied_users: []          # Negativliste; hat Vorrang
  permissions:
    answer_inbound: false
    originate_outbound: false
    send_dtmf: false
    agent_hangup: true
  voice:
    backend: classic         # classic oder gemini_live
    language: auto
    allowed_tools: []         # leer = keine nativen Agent-Tools
    max_outbound_calls_per_day: 10
    max_response_chars: 1200
  history_retention_days: 90
```

Docker benötigt für aktive Gespräche explizite, vom PBX erreichbare Werte für `advertised_signaling_host` und `media.advertised_host`. V1 unterstützt G.711 sowie UDP/TCP/TLS, aber kein STUN, ICE, WS/WSS oder SRTP. Details zu Allowlisten, Browser-Telefon und Telefon-Agent stehen unter [Native SIP-Telefonie](../../sip_telephony.md).

### Game Maker Studio

Game Maker Studio ist ein isolierter Virtual-Desktop-Arbeitsbereich für offlinefähige Einzelspieler-Spiele. Neue Projekte und Änderungen bleiben standardmäßig gesperrt und werden erst nach erfolgreicher Pure-Go-esbuild-Validierung als Revision veröffentlicht.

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

Die eingebetteten Laufzeiten sind Phaser `4.2.1` und Three.js `0.186.1`; externe CDNs, APIs und Assets sind nicht erlaubt. Siehe [Game Maker Studio](../../game-maker-studio.md).

Neuere Fähigkeiten des Spiel-Agenten:

- **Bundled Asset-Packs:** Ein 220-Modell-Low-Poly-Pack, maritime und isometrische Welten sowie Effekt-/Audio-Presentation-Packs liegen lokal gebündelt und werden ohne externe Downloads eingebunden. AuraGo erzeugt weiterhin selbst keine 3D-Modelle.
- **Screenshot-Review:** Nach der Validierung prüft ein Vision-Pass Screenshots des laufenden Spiels und leitet begrenzte Reparaturen ein, bevor die Revision veröffentlicht wird.
- **Feedback und Progression:** Ein gemeinsames Runtime-Modul liefert Spieler-Feedback, Ergebnis-/Stufen-UI und Checkpoints (Phaser: `damagePlayer()` mit Checkpoints; Three.js: `api.damagePlayer(amount)`). Feedback ändert nie Spielwerte; ruhende Ein-Screen-Spiele bleiben gültig, ohne Kampf oder Leben zu verlangen.
- **Finishing-Fenster:** Ein Spiel mit akzeptiertem Plan, kompiliertem Build und zuletzt geänderten Quellen bekommt einmalig ein Verlängerungsfenster über das normale Job-Budget hinaus (halb des Budgets, maximal 15 Minuten); Validierung bleibt weiter nötig.

### Lokale Netzwerkfreigaben

`network_shares` verwaltet nur Shares auf dem AuraGo-Host. Die Erkennung bleibt passiv und installiert keine Pakete, startet keine Dienste und verändert keine globale Serverkonfiguration. Änderungen benötigen jeweils die passende Berechtigung und eine vorhandene, kanonische Directory unter `allowed_roots`.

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

Nur AuraGo-erstellte und im Ledger `data/network_shares.db` erfasste Shares dürfen geändert oder entfernt werden. Das Entfernen eines Shares löscht niemals Directory oder Dateien. Docker und gehärtete Services erlauben in der Standardkonfiguration nur lesbaren Status. Details: [Lokale SMB- und NFS-Freigaben](../../network_shares.md).

### Workspace Search und go2rtc

Der residente Workspace-Index wird über `workspace_search.enabled` gesteuert; er ist vom semantischen `indexing`-Indexer getrennt und speichert keine Dateiinhalte. Die Kamera-Integration `go2rtc` bleibt ebenfalls opt-in; Quellen und internes Passwort werden ausschließlich im Vault verwaltet. Die ausführlichen Grenzen stehen in [go2rtc](../../go2rtc.md) und im Abschnitt [Workspace Search](06-tools.md#10-workspace-search).

### Sprachausgabe – Phonon als lokaler Standard

Neue Installationen nutzen für die Sprachausgabe das mitgelieferte lokale **Phonon (CPU)** (`tts.provider: phonon`) für Deutsch, Englisch, Französisch, Spanisch und Portugiesisch. Andere Sprachen und nicht verfügbare Ressourcen nutzen sanoTTS. Die automatische Stimme folgt Sprache und Persona; eine manuelle Auswahl und weitere Stimmen-Downloads stehen in **Konfiguration → Sprache & Telefonie → Sprachausgabe** bereit. Bestehende Provider bleiben wählbar. Das Sprach-Lab (Speech Lab) behält seine eigene s2s-Pipeline. Details und Lizenzbedingungen stehen in `documentation/phonon.md`.

### Task-LLM-Router

Der optionale Router wählt für jede neue Chat-Aufgabe einen konfigurierten Provider und ein Modell. Er ist standardmäßig aus. Zuerst Provider unter **Konfiguration → KI-Modelle → Anbieter** anlegen (Zugangsdaten bleiben im Vault), dann unter **Konfiguration → KI-Modelle → LLM-Router** einem von neun Bereichen einen Provider zuweisen: `general`, `easy`, `normal`, `complex`, `coding`, `research`, `creativity`, `security` und `writing`. Spezialisierte Bereiche schlagen Schwierigkeitsgrade; ein leerer Bereich fällt auf das gewöhnliche aktive Modell zurück, nicht auf andere Router-Ziele. Die Entscheidung gilt für einen Agentenlauf inklusive Tool-Runden.

```yaml
llm_router:
  enabled: false
  decisions_fallback: true   # bei unsicherer Eingabe auf das Entscheidungsmodell zurückfallen
  helper_fallback: true      # lokaler Helper-LLM-Klassifizierer bei unsicherer Eingabe
  helper_timeout_ms: 1500    # 250-5000
  helper_max_calls_per_hour: 20
  areas:
    coding: {provider: "", model: ""}   # leer = gewöhnliches Modell
```

Web Chat, Desktop, Telegram, Discord, Rocket.Chat, SMS und autorisiertes MeshCore nutzen denselben Router; explizite Desktop- und Speech-Lab-Wahlen sowie vorbereitete Workflows, Game Maker, Detective, SIP und Missionen bleiben unangetastet. Eine kurze Fortsetzung („weiter") kann die vorherige Entscheidung bis zu zehn Minuten in derselben Sitzung wiederverwenden. Die Web-UI bietet lokalen Vorschau-Test und einmalige Helper-Fragen; das Dashboard zeigt Zähler seit Neustart. Details: [Task LLM router](../../llm-router.md).

### Newspaper – persönliche Tageszeitung

`newspaper` steuert die optionale, serverseitig erstellte Tagesausgabe der gleichnamigen Desktop-App (Kapitel 4). Interessen und Ziele leben im Newspaper-Profil der App, nie in YAML. Die Recherche läuft mit Zeit- und Seitenbudget; Ausgaben bleiben als Revisionen im Archiv.

```yaml
newspaper:
  enabled: false             # opt-in für die tägliche Recherche
  readonly: false            # Archiv behalten, aber Recherche und Zustellung blockieren
  budget_mode: auto          # auto skaliert das Budget nach Thema; fixed behält absolute Grenzen
  overview_sources: []       # freigegebene IDs; leer deaktiviert die Übersichtsquellen
  max_minutes: 30            # kumulatives Laufzeitlimit, 1-60
  max_pages: 60              # Limit abgerufener Seiten, 1-60
  max_searches: 32           # Suchanfragen inklusive Retries, 1-64
  max_editions: 365          # aufbewahrte Ausgaben-Revisionen, mindestens 30
  allow_email: false         # bestätigte E-Mail-Zustellung erlauben
  allow_telegram: false      # Zustellung an autorisierte Telegram-Nutzer erlauben
  allow_whatsapp: false      # Zustellung an die WhatsApp-Besitzer erlauben
  allow_chromecast: false    # Audiowiedergabe auf dem gewählten Cast-Gerät erlauben
```

Fehlgeschlagene Zustellungen melden Bounces zurück. Eine fehlgeschlagene oder unterbrochene Tagesrecherche ohne veröffentlichte Ausgabe darf manuell für dasselbe lokale Datum wiederholt werden (nächste nummerierte Revision); der Zeitplaner versucht pro Datum nur einmal. Kuratierte RSS-Quellen und ein Korrektur-Flow ergänzen die automatische Recherche.

### treg-Katalog-Gateway

`treg` stellt den dynamischen treg-Katalog über die drei Agent-Tools `treg_catalog`, `treg_call` und `treg_status` bereit. Die Integration ist optional, standardmäßig aus und read-only. Der Transport ist auf die öffentliche treg-API festgelegt; Token, Authentifizierung und Kosten-Header kommen nie vom Modell. Der Vault-Schlüssel ist `treg_token`.

```yaml
treg:
  enabled: false
  readonly: true             # blockiert alle Klassen außer read
  max_call_cost_micro: 1000000   # 1 USD pro Anruf; 0 erlaubt nur Zero-Budget-Anrufe
  allowed_endpoints: []      # UI-Genehmigungen binden endpoint_id, method, path, operation
```

Jeder Endpunkt braucht eine explizite Genehmigung mit der Operationsklasse `read`, `create`, `update` oder `delete` (maximal 256 Einträge). Das Kostelimit deckt nur treg-Gebühren. Ergebnisse trennen reservierte und abgerechnete Beträge; Statusabfragen laufen über serverseitige, an Token und Sitzung gebundene Referenzen (24 Stunden gültig). Administrative `/api/treg/`-Routen zeigen nur Status, Katalog, Endpunktdetails, Guthaben und Verbindungstest. Details: [treg-Integration](../../treg.md).

### Lokale Bildanalyse mit Mirage (optional)

Für Systeme ohne bildfähiges Modell kann AuraGo das kleine Cactus-Modell **Mirage** (51M Parameter, etwa 22 MB, Apache-2.0) in einem verwalteten Docker-Sidecar betreiben. Es wird nur genutzt, solange `vision.provider` leer ist: im `mode: fallback`, wenn das Hauptmodell keine Bilder lesen kann, im `mode: always` immer, wenn kein Anbieter gesetzt ist. Mirage liefert eine Klartext-Beschreibung aus Szene, Objekten (mit Position und Attributen), Text im Bild und Beziehungen; das Hauptmodell beantwortet Fragen zum Bild anhand dieses Textes. Mirage selbst beantwortet keine freien Fragen und analysiert keine Bild-URLs, nur lokale Bilder.

| Schlüssel | Standard | Bedeutung |
|-----------|----------|-----------|
| `vision.mirage.enabled` | `false` | Sidecar bauen und ausführen |
| `vision.mirage.mode` | `fallback` | `fallback` oder `always` |
| `vision.mirage.container_name` / `container_port` | `aurago_mirage` / `8791` | Containername, Host-Port auf 127.0.0.1 |
| `vision.mirage.image` | `python:3.12-slim` | Python-Basisimage des Sidecar-Builds |
| `vision.mirage.data_path` | `data/mirage` | Gewichte-Cache (wird beim ersten Start heruntergeladen) |
| `vision.mirage.gpu` | `auto` | `auto`, `none`, `nvidia`, `amd`, `intel`, `vulkan` (die Erkennung funktioniert unter Linux; Windows und macOS laufen auf der CPU) |
| `vision.mirage.max_objects` / `max_text_lines` | `20` / `30` | Limits für die Beschreibung |
| `vision.mirage.language` | leer | Ausgabesprache (en, de, fr, es, it, nl, pl); leer = Standard der Engine |

GPU-Geräte werden unter Linux durchgereicht, wenn sie erkannt werden; die Engine meldet aber noch kein GPU-Backend. Der Status zeigt das Backend, das die Engine meldet, derzeit CPU. Windows und macOS laufen auf der CPU. Die Vision-Seite zeigt den Zustand des Sidecars und dieses Backend. Der erste Start baut das Image und lädt das Modell, das dauert einige Minuten. Eine geänderte Einstellung erstellt den Container neu.

### Lokale Wikipedia

`local_wikipedia` lädt eine Kiwix-Wikipedia-Ausgabe (ZIM) herunter und liest sie offline in reinem Go – für das Agenten-Tool `local_wikipedia` und die Desktop-App **Wikipedia**. Standardmäßig aus; heruntergeladen wird erst, wenn ein Administrator unter **Konfiguration → Agent-Werkzeuge → Lokale Wikipedia** auf **Installieren** klickt.

```yaml
local_wikipedia:
  enabled: false
  agent_access: true        # schreibgeschütztes Tool local_wikipedia anbieten
  language: ""              # cs da de el en es fr hi it ja nl no pl pt sv zh; leer = Systemsprache
  variant: nopic            # nopic (ohne Medien) oder maxi (mit Medien)
  data_dir: ""              # leer = <data_dir>/wikipedia; nur nativ, in Docker ignoriert
  update_check: true        # tägliche Katalogprüfung; Updates nur per Klick
```

Eine Änderung von `language` oder `variant` startet nie einen Download; der Status meldet, dass die Auswahl von der installierten Ausgabe abweicht. Ein eigenes `data_dir` muss absolut sein und darf weder ein System- oder Programmverzeichnis noch AuraGos Datenverzeichnis selbst sein (sonst wird das Speichern abgelehnt). Dass der AuraGo-Dienst dort schreiben darf (systemd `ReadWritePaths`), prüft AuraGo erst beim Installieren (`data_dir_invalid`). Es gibt keine Vault-Schlüssel. Details: [Local Wikipedia](../../local-wikipedia.md).

### Storymaker – Videostudio und KI-Autor

`storymaker` steuert die Desktop-App **Storymaker**, die illustrierte Erklärvideos inszeniert und als MP4 mit Sprechtext, Untertiteln und getrennten Tonspuren exportiert. Sie ist standardmäßig an. Der Agent, der aus einem Thema einen Film schreibt, braucht `storymaker.agent.enabled`.

```yaml
storymaker:
    enabled: true
    agent:
        enabled: true               # Agent-Jobs aus der App und aus dem Chat
        provider: ""                # Provider für Agent-Jobs; leer = die Hauptroute
        model: ""                   # Modell-Override; leer = das Modell des Providers
        job_timeout_seconds: 1800   # 120-7200
        max_length_seconds: 180     # 15-3600
        max_daily_jobs: 10          # 1-1000
    render:
        timeout_seconds: 3600       # 60-14400
        max_duration_seconds: 900   # 10-3600
        browser_path: ""            # leer = System-Browser, dann gepinnter Download
        transport: ""               # leer = automatisch, oder png, webp, raw, screenshot
    narration:
        max_daily_chars: 100000     # veraltet, ohne Wirkung: Sprachausgabe ist immer die lokale Phonon-Stimme
        max_job_chars: 20000        # veraltet, ohne Wirkung
```

Die Sprachausgabe von Storymaker nutzt immer die lokale Phonon-Stimme, deshalb haben die beiden alten Schlüssel unter `narration` keine Wirkung. Sie werden in `config.yaml` weiter akzeptiert, erscheinen aber nicht mehr auf der Konfigurationsseite. Ein Export braucht FFmpeg und einen Browser. Siehe [Kapitel 34](34-storymaker.md) und das [Storymaker-Handbuch](../../storymaker.md).

### Chibi Sensei — Trainingsstudio für kleine Modelle

`chibi_sensei` steuert die Desktop-App **Chibi Sensei**, ein geführtes Studio zum Feintuning kleiner Modelle: Projekte, Zeilen, Importe, Prüfungen, JSONL-Export, Trainingsläufe auf Kaggle und einen lokalen Testchat für die trainierten Modelle. Generieren und Bereinigen rufen die konfigurierte Generator-Route auf; das Training nutzt die Kaggle-Integration (`kaggle.*`, auch `allowed_machine_shapes`); der Testchat führt llama.cpp auf diesem Server aus, und nichts wird heruntergeladen, bevor ein Administrator im Schritt Test bestätigt. Siehe das [Chibi-Sensei-Handbuch](../../chibi-sensei.md#training-on-kaggle) und [Die lokale Testlaufzeit](../../chibi-sensei.md#the-local-test-runtime).

```yaml
chibi_sensei:
    enabled: true
    storage:
        max_gb: 20                  # alles, was Chibi Sensei im Datenverzeichnis speichert (1-500)
    dataset:
        max_rows: 50000             # Zeilen pro Projekt (1000-50000)
    import:
        max_rows: 20000             # Zeilen pro Import (100-50000)
        max_file_mb: 50             # größte Workspace-Datei, die ein Import liest (1-500)
    generator:
        provider: ""                # Provider-ID für Erzeugen und Bereinigen; leer = Hauptroute
        model: ""                   # Modell-Override; leer = das Modell des Providers
        max_rows_per_job: 500       # Zeilen, die ein Erzeugungsjob hinzufügen darf (10-5000)
        max_daily_rows: 5000        # erzeugte plus bereinigte Zeilen pro lokalem Tag (100-100000)
    training:
        machine_shape: "NvidiaTeslaT4"  # Kaggle-GPU für Trainingsläufe: NvidiaTeslaT4 oder NvidiaL4; muss auch in kaggle.allowed_machine_shapes stehen
        delete_remote_after_run: true   # löscht nach einem Lauf den hochgeladenen Datensatz und das Notebook auf Kaggle (braucht kaggle.allow_delete)
    runtime:
        enabled: true               # lokaler Testchat im Schritt Test; nichts wird geladen, bevor ein Administrator bestätigt
        backend: "auto"             # auto, cpu, vulkan oder cuda; auto nimmt je nach Hardware Metal, CUDA, Vulkan oder den Prozessor
        idle_minutes: 10            # ein Testmodell, das so lange niemand benutzt hat, wird gestoppt (1-120)
        context_size: 4096          # Tokens, die ein Testchat aufnehmen kann (1024-32768)
```

### FindIt – Inventar und Lagerorte

`findit` verwaltet Teile, Geräte und Lagerorte mit Beständen und Projektreservierungen. Standardmäßig ist es aus. Der Agent darf nur mit `agent_access` lesen und bleibt dabei schreibgeschützt.

```yaml
findit:
  enabled: false
  agent_access: false
  readonly: false
```

Siehe [FindIt](../../findit.md).

### Kaggle – Workspace und Notebook-IDE

`kaggle` verbindet die Desktop-App **Kaggle** und ihre Notebook-IDE mit deinem Kaggle-Konto. Zugangsdaten liegen ausschließlich im verschlüsselten Vault, und jeder Schreibzugriff ist ein eigener Schalter, der im Nur-Lese-Modus aus bleibt.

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
  allowed_machine_shapes: []  # NvidiaTeslaT4, NvidiaL4; jeder Typ braucht zusätzlich allow_gpu
```

Siehe [Kaggle](../../kaggle.md).

---

## Häufige Konfigurationsbeispiele

> [!TIP]
> Diese YAML-Beispiele funktionieren für Headless- oder fortgeschrittene Setups, aber die **Web-UI ist heute der einfachere Weg**, AuraGo zu konfigurieren.

Heute lässt sich die Basis-Konfiguration bequem über die Web-UI einrichten. Für ein schnelles Starten per YAML genügt:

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

### Beispiel 1: Lokale Entwicklung mit Ollama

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

### Beispiel 2: Produktivbetrieb mit OpenRouter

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
  # Passwort-Hash und TOTP-Secret liegen ausschließlich im Vault
  # (Vault-Schlüssel password_hash und totp_secret) und werden nicht aus
  # config.yaml gelesen. 2FA wird erst aktiv, wenn der Setup-Flow das
  # TOTP-Secret im Vault abgelegt hat.

budget:
  enabled: true
  daily_limit_usd: 5.0
  enforcement: warn
  warning_threshold: 0.8
```

### Beispiel 3: Mehrere Nutzer mit Discord und Telegram

```yaml
# Mehrere Schnittstellen aktiviert
telegram:
  telegram_user_id: 12345678
  max_concurrent_workers: 5
  # bot_token ist Vault-only (Vault-Schlüssel telegram_bot_token)

discord:
  enabled: true
  guild_id: "123456789"
  allowed_user_id: "987654321"
  default_channel_id: "123456789"
  # bot_token ist Vault-only (Vault-Schlüssel discord_bot_token)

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
  # password ist Vault-only

home_assistant:
  enabled: true
  url: http://homeassistant.local:8123
  # access_token ist Vault-only
```

### Beispiel 4: Minimaler Headless-Server

```yaml
# Keine Web-UI, nur Telegram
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
  # bot_token ist Vault-only (Vault-Schlüssel telegram_bot_token)

# Nicht benötigte Features abschalten
web_config:
  enabled: false

chromecast:
  enabled: false
  advertise_host: ""
  read_only: false

auth:
  enabled: false
```

### Beispiel 5: Hochsichere Konfiguration

```yaml
# Gefährliche Operationen einschränken
agent:
  allow_shell: false
  allow_python: false
  allow_filesystem_write: false
  allow_network_requests: false
  allow_self_update: false
  sudo_enabled: false

# Nur lesende Integrationen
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

# Starke Authentifizierung
auth:
  enabled: true
  totp_enabled: true
  # Passwort-Hash und TOTP-Secret liegen ausschließlich im Vault
  # (Vault-Schlüssel password_hash und totp_secret). 2FA wird erst aktiv,
  # wenn der Setup-Flow das TOTP-Secret im Vault abgelegt hat.
  max_login_attempts: 3
  lockout_minutes: 60
```

### Beispiel 6: Docker-Deployment

```yaml
server:
  host: "0.0.0.0"           # Wichtig für Docker!
  port: 8088

directories:
  data_dir: "./data"
  workspace_dir: "./agent_workspace"
```

---

## Umgebungsvariablen

AuraGo unterstützt Umgebungsvariablen als Überschreibungen der Konfiguration. Das ist für Docker-Deployments und die Secret-Verwaltung praktisch.

### Benennungskonvention

Umgebungsvariablen werden in Großbuchstaben mit Unterstrichen geschrieben und mit `AURAGO_` präfixiert:

```bash
# Server-Einstellungen
AURAGO_SERVER_HOST=127.0.0.1

# Sicherheit
AURAGO_MASTER_KEY=...               # 64-stelliger Hex-Schlüssel für die Verschlüsselung

# LLM-Einstellungen
LLM_API_KEY=sk-or-v1-...
OPENAI_API_KEY=sk-...
CO_AGENTS_LLM_API_KEY=sk-...
FALLBACK_LLM_API_KEY=sk-...

# Speech Lab
AURAGO_SPEECH_LAB_BASE_URL=http://s2s-vulkan:8765

# Cluster-Worker (Egg-Mode)
AURAGO_EGG_MODE=true
AURAGO_MASTER_URL=wss://master.example.com/api/invasion/ws
AURAGO_SHARED_KEY=<hex-kodierter AES-256-Schlüssel>
AURAGO_EGG_ID=egg-1
AURAGO_NEST_ID=nest-1

# Integrationen
TAILSCALE_API_KEY=tskey-...
ANSIBLE_API_TOKEN=...
```

| Variable | Beschreibung |
|----------|--------------|
| `AURAGO_SERVER_HOST` | Server-Host |
| `AURAGO_MASTER_KEY` | Master-Key für Vault |
| `AURAGO_SPEECH_LAB_BASE_URL` | Basis-URL der Speech-Lab-Pipeline |
| `AURAGO_EGG_MODE` | Worker-Mode aktivieren (`true` oder `1`) |
| `AURAGO_MASTER_URL` | WebSocket-URL des Masters im Egg-Mode |
| `AURAGO_SHARED_KEY` | hex-kodierter AES-256-Schlüssel des Egg-Mode |
| `AURAGO_EGG_ID` | Kennung des Eggs |
| `AURAGO_NEST_ID` | Nest-Kennung des Workers |
| `LLM_API_KEY` | API-Key für Haupt-LLM |
| `OPENAI_API_KEY` | Fallback für LLM_API_KEY |
| `ANTHROPIC_API_KEY` | Fallback für LLM_API_KEY |
| `CO_AGENTS_LLM_API_KEY` | API-Key für die Co-Agents |
| `FALLBACK_LLM_API_KEY` | API-Key für das Backup-LLM |
| `EMBEDDINGS_API_KEY` | API-Key für Embeddings |
| `VISION_API_KEY` | API-Key für Vision |
| `WHISPER_API_KEY` | API-Key für Whisper/STT |

### Prioritätsreihenfolge

Die Konfiguration wird in dieser Reihenfolge geladen (höchste Priorität zuerst):

1. Umgebungsvariablen
2. Werte aus `config.yaml`
3. Standardwerte

### Docker-Compose Beispiel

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
> Lege den Vault-Master-Key bevorzugt in `./secrets/aurago_master.key` ab oder nutze Docker Secrets. Wenn kein Key gemountet ist, erzeugt AuraGo beim ersten Start einen Key im persistenten Datenvolume.

---

## Konfigurationsvalidierung

AuraGo validiert die Konfiguration beim Start:

```text
[INFO] Loading config from ./config.yaml
[INFO] Configuration validated successfully
[ERROR] Invalid config: providers section requires at least one provider
```

### Häufige Validierungsfehler

| Fehler | Lösung |
|--------|--------|
| `providers section requires at least one provider` | Provider konfigurieren und benötigte Zugangsdaten über Setup oder Konfiguration → KI-Modelle → Anbieter im Vault hinterlegen |
| `invalid yaml` | YAML-Syntax prüfen (Einrückungen!) |
| `invalid port number` | Port zwischen 1-65535 wählen |
| `directory not found` | Verzeichnispfad korrigieren |

---

## Kompakte YAML-Referenz

Für Headless und GitOps. Alltag bleibt **Menü → Konfiguration**. Die Quelle der Wahrheit ist `config_template.yaml`, nicht dieser Kasten.

| Block | Zweck | YAML-Schnipsel |
|-------|-------|----------------|
| `auth` | Web-UI-Authentifizierung: Anmeldung, Session, TOTP, WebAuthn | `auth:`<br>`  enabled: true`<br>`  allow_unauthenticated_remote: false`<br>`  session_timeout_hours: 24`<br>`  require_origin_header: false`<br>`  totp_enabled: false`<br>`  max_login_attempts: 5`<br>`  lockout_minutes: 15` |
| `llm_guardian` | Sicherheitsprüfung von Tool-Calls und externen Inhalten | `llm_guardian:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  default_level: medium`<br>`  fail_safe: block`<br>`  cache_ttl: 300`<br>`  max_checks_per_minute: 60`<br>`  scan_documents: false`<br>`  scan_emails: false` |
| `guardian` | Regex-basierte Eingabeprüfung und PromptSanitizer | `guardian:`<br>`  max_scan_bytes: 16384`<br>`  scan_edge_bytes: 6144`<br>`  promptsec:`<br>`    preset: strict` |
| `ai_gateway` | Native Cloudflare-Gateway-Routen und gemeinsame Datenschutzregeln. Ausdrücklich gewählte `cloudflare-rest`-Anbieter bleiben eigenständig. | `ai_gateway:`<br>`  enabled: false`<br>`  account_id: ""`<br>`  gateway_id: ""`<br>`  huggingface_provider_slug: ""`<br>`  log_mode: metadata_only`<br>`  request_timeout_ms: 0`<br>`  metadata: {}` |
| `mcp_server` | AuraGo als MCP-Server bereitstellen | `mcp_server:`<br>`  enabled: false`<br>`  allowed_tools: []`<br>`  require_auth: true` |
| `consolidation` | Nightly Gedächtnis-Optimierung; optionales tägliches Nachholen nach dem Morgenbriefing | `consolidation:`<br>`  enabled: true`<br>`  auto_optimize: false`<br>`  archive_retain_days: 30`<br>`  max_batch_messages: 200`<br>`  catchup_minutes: 0` |
| `web_config` | Web-basierter Konfigurationseditor | `web_config:`<br>`  enabled: true` |
| `remote_control` | Verteilte Remote-Ausführung | `remote_control:`<br>`  enabled: false`<br>`  readonly: true`<br>`  discovery_port: 8092`<br>`  max_file_size_mb: 50` |
| `mission_preparation` | Missionen per LLM voranalysieren | `mission_preparation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  timeout_seconds: 120`<br>`  max_essential_tools: 5` |
| `s3` | S3-kompatibler Speicher | `s3:`<br>`  enabled: false`<br>`  readonly: false`<br>`  endpoint: ""`<br>`  region: us-east-1`<br>`  bucket: ""` |
| `sql_connections` | Externe Datenbankverbindungen | `sql_connections:`<br>`  enabled: false`<br>`  max_pool_size: 5`<br>`  connection_timeout_sec: 30`<br>`  query_timeout_sec: 120` |
| `homepage` | Verwaltete Website-Projekte (kein Widget-Dashboard) | `homepage:`<br>`  enabled: false`<br>`  allow_deploy: false`<br>`  allow_container_management: true`<br>`  allow_local_server: false` |
| `meshcore` | Companion-Funk, Posteingang, Messenger | `meshcore:`<br>`  enabled: false` |
| `go2rtc` | Verwaltete Kameras; Quellen bleiben im Vault | `go2rtc:`<br>`  enabled: false` |
| `sip` / `speech_lab` | Native SIP und lokales ASR/TTS | siehe [SIP](../../sip_telephony.md) / [Speech Lab](../../s2s_speech_lab.md) |
| `local_llm` | Qwen, Ling, experimentelles Spark | siehe den Block Local LLM oben |
| `bluetooth` | BlueZ-Status und Wiedergabe | `bluetooth:`<br>`  enabled: true`<br>`  readonly: true` |
| `three_d_printers` | Klipper / Elegoo | `three_d_printers:`<br>`  enabled: false` |
| `here_now` | Permanente statische Sites | `here_now:`<br>`  enabled: false` |
| `netlify` | Netlify-Sites | `netlify:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_deploy: false`<br>`  allow_site_management: false` |
| `cloudflare_tunnel` | cloudflared-Integration | `cloudflare_tunnel:`<br>`  enabled: false`<br>`  readonly: false`<br>`  mode: auto`<br>`  auto_start: true` |
| `tailscale` | Tailscale-VPN-Integration | `tailscale:`<br>`  enabled: false`<br>`  readonly: false`<br>`  tailnet: ""`<br>`  tsnet:`<br>`    enabled: false`<br>`    hostname: "aurago"`<br>`    serve_http: false`<br>`    expose_homepage: false`<br>`    funnel: false`<br>`    allow_http_fallback: false` |
| `fritzbox` | AVM Fritz!Box TR-064 | `fritzbox:`<br>`  enabled: false`<br>`  host: fritz.box`<br>`  port: 49000`<br>`  https: false` |
| `google_workspace` | Gmail, Kalender, Drive | `google_workspace:`<br>`  enabled: false`<br>`  readonly: false`<br>`  gmail: false`<br>`  gmail_send: false`<br>`  calendar: false`<br>`  calendar_write: false`<br>`  drive: false`<br>`  docs_write: false` |
| `telnyx` | SMS- und Sprachintegration | `telnyx:`<br>`  enabled: false`<br>`  readonly: false`<br>`  phone_number: ""`<br>`  messaging_profile_id: ""` |
| `adguard` | AdGuard Home | `adguard:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""`<br>`  username: ""` |
| `image_generation` | KI-Bildgenerierung | `image_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  default_size: 1024x1024`<br>`  default_quality: standard`<br>`  default_style: natural`<br>`  prompt_enhancement: false`<br>`  max_monthly: 0` |
| `music_generation` | KI-Musikgenerierung | `music_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  max_daily: 0`<br>`  local:`<br>`    backend: auto`<br>`    device: auto`<br>`    vram_reserve_gb: 1`<br>`    timeout_seconds: 1800` |
| `video_generation` | KI-Videogenerierung | `video_generation:`<br>`  enabled: false`<br>`  provider: ""`<br>`  model: ""`<br>`  default_duration_seconds: 6`<br>`  default_resolution: 768P`<br>`  default_aspect_ratio: "16:9"`<br>`  max_daily: 0` |
| `onedrive` | Microsoft OneDrive | `onedrive:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_public_share: false`<br>`  client_id: ""`<br>`  tenant_id: common` |
| `paperless_ngx` | Dokumentenverwaltung | `paperless_ngx:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_delete: false`<br>`  url: ""` |
| `proxmox` | Proxmox-VE-Integration | `proxmox:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_destructive: false`<br>`  url: ""`<br>`  token_id: ""` |
| `meshcentral` | MeshCentral-Control-WebSocket für Gerätebestand, Wake, Strom und MeshAgent-Befehle | `meshcentral:`<br>`  enabled: false`<br>`  readonly: true`<br>`  allow_power_actions: false`<br>`  url: ""`<br>`  username: ""`<br>`  insecure: false`<br>`  ca_file: ""` |
| `ansible` | Ansible-Sidecar-Integration | `ansible:`<br>`  enabled: false`<br>`  readonly: false`<br>`  mode: sidecar`<br>`  url: ""`<br>`  timeout: 300` |
| `ollama` | Lokale Ollama-Verwaltung | `ollama:`<br>`  enabled: false`<br>`  readonly: false`<br>`  url: ""`<br>`  managed_instance:`<br>`    enabled: false`<br>`    container_port: 11434`<br>`    use_host_gpu: false`<br>`    gpu_backend: auto` |
| `rocketchat` | Rocket.Chat-Bot | `rocketchat:`<br>`  enabled: false`<br>`  url: ""`<br>`  user_id: ""`<br>`  channel: ""` |
| `github` | GitHub-Repository-Integration | `github:`<br>`  enabled: false`<br>`  readonly: false`<br>`  allow_delete: false`<br>`  owner: ""`<br>`  default_private: false` |
| `tts` | Sprachausgabe. Neue Installationen nutzen das gebündelte lokale CPU-Phonon für unterstützte Sprachen, mit sanoTTS als Fallback; andere Provider bleiben unter **Konfiguration → Sprache & Telefonie → Sprachausgabe** wählbar. | `tts:`<br>`  provider: phonon`<br>`  language: auto`<br>`  phonon:`<br>`    voice_id: ""`<br>`    cache_max_files: 500` |
| `notifications` | Push-Benachrichtigungsanbieter | `notifications:`<br>`  ntfy:`<br>`    enabled: false`<br>`    url: ""`<br>`    topic: ""` |
| `budget` | Token-Kostenverfolgung | `budget:`<br>`  enabled: true`<br>`  daily_limit_usd: 5`<br>`  enforcement: warn`<br>`  warning_threshold: 0.8`<br>`  reset_hour: 0`<br>`  models: []`<br>`  default_cost:`<br>`    input_per_million: 0.4`<br>`    output_per_million: 0.7` |
| `fallback_llm` | Ausweich-LLM | `fallback_llm:`<br>`  enabled: false`<br>`  provider: ""`<br>`  error_threshold: 2`<br>`  probe_interval_seconds: 60` |
| `a2a` | Agent-to-Agent-Protokoll | `a2a:`<br>`  server:`<br>`    enabled: false`<br>`    port: 0`<br>`    base_path: "/a2a"`<br>`    agent_name: "AuraGo"`<br>`    streaming: false`<br>`  client:`<br>`    enabled: false`<br>`    remote_agents: []` |
| `realtime_speech` | Live-Sprachsessions | `realtime_speech:`<br>`  enabled: false`<br>`  default_profile: ""`<br>`  park_after_seconds: 5` |
| `virtual_computers` | Verwaltete virtuelle Computer | `virtual_computers:`<br>`  enabled: false`<br>`  auto_setup: false`<br>`  readonly: false` |
| `virtual_desktop` | Virtual Desktop und Browser-Computer | `virtual_desktop:`<br>`  enabled: true`<br>`  readonly: false`<br>`  allow_agent_control: false`<br>`  allow_generated_apps: true`<br>`  allow_python_jobs: false`<br>`  retronet_enabled: true` |
| `retro_games` | Index der browser-spielbaren Arcade-Spiele | `retro_games:`<br>`  enabled: true`<br>`  agent_access: true` |
| `unkernel` | Browser-Linux (Wisp) | `unkernel:`<br>`  enabled: true`<br>`  agent_access: true`<br>`  network:`<br>`    enabled: true`<br>`    allow_lan: false` |
| `manus` | Asynchrone Manus-Aufgaben | `manus:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allowed_project_ids: []` |
| `omniroute` | OpenAI-kompatibles Gateway | `omniroute:`<br>`  enabled: false`<br>`  mode: managed`<br>`  auto_start: true` |
| `evomap` | EvoMap GEP/A2A-Integration | `evomap:`<br>`  enabled: false`<br>`  readonly: true`<br>`  base_url: https://evomap.ai` |
| `firewall` | Firewall-Integration | `firewall:`<br>`  enabled: false`<br>`  mode: readonly` |
| `security_proxy` | Schutzschicht für den öffentlichen Auftritt. `geo_blocking` ist noch nicht umgesetzt; der Proxy ignoriert es. | `security_proxy:`<br>`  enabled: false`<br>`  domain: ""`<br>`  rate_limiting:`<br>`    enabled: false`<br>`    requests_per_second: 10`<br>`  ip_filter:`<br>`    enabled: false`<br>`    mode: blocklist` |
| `egg_mode` | Verteilter Cluster-Worker | `egg_mode:`<br>`  enabled: false`<br>`  master_url: ""`<br>`  egg_id: ""`<br>`  nest_id: ""`<br>`  tls_pin_sha256: ""`<br>`  tls_skip_verify: false` |
| `indexing` | Datei-Indexierung für RAG. Medien je Ordner: `allow_media_analysis` pro `directories`-Eintrag. | `indexing:`<br>`  enabled: true`<br>`  poll_interval_seconds: 60`<br>`  index_images: false`<br>`  directories: []` |
| `co_agents` | Parallele Sub-Agenten | `co_agents:`<br>`  enabled: false`<br>`  max_concurrent: 3`<br>`  budget_quota_percent: 25`<br>`  llm:`<br>`    provider: ""`<br>`  retry_policy:`<br>`    max_retries: 1`<br>`  specialists:`<br>`    researcher:`<br>`      enabled: false` |
| `tools.daemon_skills` | Hintergrund-Daemon-Tools | `tools:`<br>`  daemon_skills:`<br>`    enabled: false`<br>`    max_concurrent_daemons: 5`<br>`    max_wakeups_per_hour: 6`<br>`    max_budget_per_hour: 0.50` |
| `journal` | Automatische Journaleinträge | `journal:`<br>`  auto_entries: true`<br>`  daily_summary: true` |
| `llm_router` | Optionaler task-basierter Modell-Router | `llm_router:`<br>`  enabled: false`<br>`  decisions_fallback: true`<br>`  helper_fallback: true`<br>`  areas:`<br>`    coding: {provider: "", model: ""}` |
| `newspaper` | Persönliche Tagesausgabe (Desktop-App) | `newspaper:`<br>`  enabled: false`<br>`  readonly: false`<br>`  budget_mode: auto`<br>`  overview_sources: []`<br>`  max_searches: 32`<br>`  allow_email: false`<br>`  allow_telegram: false`<br>`  allow_whatsapp: false`<br>`  allow_chromecast: false` |
| `treg` | treg-Katalog-Gateway (drei Agent-Tools) | `treg:`<br>`  enabled: false`<br>`  readonly: true`<br>`  max_call_cost_micro: 1000000`<br>`  allowed_endpoints: []` |
| `model_catalog` | Gebündelter Provider-/Modellkatalog für UI und Fähigkeitserkennung | `model_catalog:`<br>`  enabled: true`<br>`  disabled_providers: []`<br>`  catalog_only_visible: true` |
| `detective` | Gebundene Desktop-Recherchen (Aufwandsprofile) | `detective:`<br>`  enabled: true`<br>`  readonly: false`<br>`  extra_read_operations: {}`<br>`  profiles:`<br>`    quick: {seconds: 300, tools: 40, iterations: 60, tokens: 0}` |
| `flows` | EasyDrag-Flows: Missionen mit eigener Engine ([Kapitel 11](11-missions.md#flow-missionen-easydrag)). Grenzen: Läufe 1–32, Zweige pro Lauf 1–16, Aufbewahrung 1–365 Tage, 10–5000 Läufe pro Flow; `ai_provider` leer = Hauptmodell. Änderungen an einer Grenze brauchen einen Neustart. `enabled` aus sperrt EasyDrag und die API sofort. `ai_provider` gilt sofort. | `flows:`<br>`  enabled: true`<br>`  durable_enabled: false`<br>`  max_parallel_runs: 8`<br>`  max_parallel_nodes_per_run: 4`<br>`  run_retention_days: 30`<br>`  max_runs_per_flow: 200`<br>`  ai_provider: ""`<br>`  agent:`<br>`    read_only: false` |
| `local_wikipedia` | Offline-Wikipedia (Kiwix-ZIM), Agenten-Tool und Desktop-App | `local_wikipedia:`<br>`  enabled: false`<br>`  agent_access: true`<br>`  language: ""`<br>`  variant: nopic`<br>`  data_dir: ""`<br>`  update_check: true` |
| `storymaker` | Storymaker-Videostudio und KI-Autor | `storymaker:`<br>`  enabled: true`<br>`  agent:`<br>`    enabled: true`<br>`    max_daily_jobs: 10`<br>`  render:`<br>`    timeout_seconds: 3600`<br>`    max_duration_seconds: 900` |
| `chibi_sensei` | Chibi-Sensei-Trainingsstudio | `chibi_sensei:`<br>`  enabled: true`<br>`  dataset:`<br>`    max_rows: 50000`<br>`  generator:`<br>`    max_daily_rows: 5000` |
| `findit` | Inventar, Lagerorte und Bestandsprojekte | `findit:`<br>`  enabled: false`<br>`  agent_access: false`<br>`  readonly: false` |
| `kaggle` | Kaggle-Workspace und Notebook-IDE | `kaggle:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_download: false`<br>`  allow_remote_execute: false` |
| `decisions` | Optionales Entscheidungsmodell für lokale oder Provider-gestützte Entscheidungen | `decisions:`<br>`  enabled: false`<br>`  backend: local`<br>`  provider: ""`<br>`  model: ""`<br>`  deployment: auto`<br>`  cpu_fallback_allowed: false` |
| `decision_consumers` | Opt-ins pro Subsystem für `decisions`; alle aus | `decision_consumers:`<br>`  memory_rerank:`<br>`    enabled: false`<br>`  appraisal:`<br>`    enabled: false`<br>`  salience_gate:`<br>`    enabled: false`<br>`  mail_triage:`<br>`    enabled: false` |
| `agentmail` | E-Mail-Relay in den Agenten | `agentmail:`<br>`  enabled: false`<br>`  relay_to_agent: false`<br>`  allowed_senders: []`<br>`  max_attachment_mb: 10` |
| `ldap` | Verzeichnisdienst für die Anmeldung | `ldap:`<br>`  enabled: false`<br>`  readonly: true`<br>`  host: ""`<br>`  port: 636`<br>`  tls_mode: ""`<br>`  base_dn: ""`<br>`  bind_dn: ""` |
| `composio` | Composio-Toolkits; Lesezugriff per Voreinstellung | `composio:`<br>`  enabled: false`<br>`  read_only: true`<br>`  allow_destructive: false`<br>`  allow_natural_language_input: false` |
| `package_manager` | Paketverwaltung des Hosts | `package_manager:`<br>`  enabled: false`<br>`  readonly: false`<br>`  auto_detect: true`<br>`  allow_install: true`<br>`  allow_remove: true`<br>`  allow_upgrade: true` |
| `mqtt` | MQTT-Broker und Relay | `mqtt:`<br>`  enabled: false`<br>`  broker: ""`<br>`  relay_to_agent: false`<br>`  allow_unauthenticated_relay: false`<br>`  allow_untrusted_transport: false` |

Secrets bleiben im Vault.

---

## Erweiterte Konfigurationsblöcke

Restliche Medien- und Hintergrundblöcke. Die aktuelle Übersicht steht in der [kompakten YAML-Referenz](#kompakte-yaml-referenz).

### Medien- und Generierungsfeatures

In der Web-UI unter **Konfiguration → Medien → Bildgenerierung / Musikgenerierung / Videogenerierung** konfigurierbar. `media_registry` siehe Hinweis oben.

### YAML-Referenz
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
    backend: auto             # auto, cuda, rocm, xpu, vulkan; CPU braucht eine ausdrückliche Wahl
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

| Block | Zweck |
|-------|-------|
| `indexing` | Dateien überwachen, chunking und RAG-Index aktualisieren |
| `mission_preparation` | Missionen per LLM voranalysieren und Ergebnisse cachen |
| `maintenance` | Nightly Maintenance, Konsolidierung und Speicherpflege |
| `agent.output_compression` | Behaltene Tool-Ausgaben vor dem LLM-Kontext komprimieren |
| `co_agents` | Spezialisten-Agenten mit Budgets und Circuit Breakern konfigurieren |

### Externe Protokolle und Bridges

| Block | Zweck |
|-------|-------|
| `mcp` | Externe MCP-Server als Client nutzen |
| `mcp_server` | AuraGo selbst als MCP-Server bereitstellen |
| `a2a` | Agent-to-Agent-Kommunikation und Remote Agents |
| `python_tool_bridge` | Ausgewählte native Tools für Python-Skills freigeben |

### Sicherheit und Public Exposure

| Block | Zweck |
|-------|-------|
| `auth` | Login, Sessions, TOTP und Lockout-Regeln |
| `vault` | AES-GCM-Secret-Storage |
| `llm_guardian` | LLM-basierte Risikoanalyse für Tool Calls und externe Inhalte |
| `security_proxy` | Verwalteter Caddy-Proxy mit Rate-Limiting/IP-Filter |
| `cloudflare_tunnel` | Cloudflare Tunnel für Remote-Zugriff |
| `tailscale.tsnet` | Eingebetteter Tailscale-Node mit optionalem Funnel |

---

## Zusammenfassung

| Abschnitt | Zweck |
|-----------|-------|
| `providers` | Zentrale LLM-Verwaltung |
| `llm` | Haupt-LLM Auswahl |
| `embeddings` | RAG/Langzeitgedächtnis |
| `agent` | Verhalten & Berechtigungen |
| `tools.*` | Tool-Berechtigungen |
| `server` | Web-UI Einstellungen |
| `telegram/discord/email` | Integrationen |

> [!TIP]
> Beginne mit der Minimal-Konfiguration und aktiviere Features nach Bedarf. Die Web-UI bietet die sicherste und komfortabelste Methode, die Konfiguration zu erweitern.

---

## Nächste Schritte

Jetzt, wo du die AuraGo-Konfiguration verstehst:

1. **[Integrationen](08-integrations.md)** – Telegram, Discord, E-Mail und mehr einrichten
2. **[Sicherheit](14-security.md)** – Deine AuraGo-Installation härten
3. **[Troubleshooting](16-troubleshooting.md)** – Häufige Konfigurationsprobleme lösen

> [!TIP]
> Bewahre ein Backup deiner funktionierenden `config.yaml` auf, bevor du größere Änderungen machst. Konfigurationsfehler können verhindern, dass AuraGo startet.

---

**Vorheriges Kapitel:** [Kapitel 6: Werkzeuge](./06-tools.md)
**Nächstes Kapitel:** [Kapitel 8: Integrationen](./08-integrations.md)
