# Kapitel 6: Werkzeuge

<p align="center">
  <a href="../images/manual-tools.webp"><img src="../images/manual-tools.webp" width="560" alt="AuraGo-Gopher vor einer übervollen Home-Lab-Werkzeugkiste"></a>
</p>

Der Katalog ist groß und feature-gated. Rund 250 native Tools sind vorhanden — deine Instanz zeigt nur, was Config gerade erlaubt.

---

## Inhaltsverzeichnis

1. [Tool-Kategorien im Überblick](#tool-kategorien-im-überblick)
2. [Neue Plattform-Features](#neue-plattform-features)
3. [Konfiguration der wichtigsten Tools](#konfiguration-der-wichtigsten-tools)
4. [Adaptive Tools – Intelligente Filterung](#adaptive-tools--intelligente-filterung)
5. [Read-Only vs. Read-Write](#read-only-vs-read-write)
6. [Danger Zone](#danger-zone)
7. [Beispiele im Chat](#beispiele-im-chat)
8. [Netzwerk-Tools](#netzwerk-tools)
9. [Web Capture & Form Automation](#web-capture--form-automation)
10. [PDF Extractor](#pdf-extractor)
11. [Medien-Konvertierung & Video-Download](#medien-konvertierung--video-download)
12. [Eigene Tools erstellen](#eigene-tools-erstellen)
13. [Zusammenfassung](#zusammenfassung)

---

## Tool-Kategorien im Überblick

| Kategorie | Tools | Danger Zone |
|-----------|-------|-------------|
| **🗂️ Dateisystem** | Lesen, Schreiben, Bearbeiten, Suchen, Hashline-Editor | Ja |
| **🌐 Web & APIs** | Suche (DDG, Brave, Wikipedia), HTTP, Scraping, Screenshots, mDNS/UPnP/Whois/DNS | Nein (teilweise) |
| **🌐 Web & Sites** | Homepage scaffold, Build, Deploy, Registry, Netlify, Vercel | Nein (`homepage.enabled`) |
| **🐳 Docker** | Container, Images, Netzwerke, Sidecars | Ja |
| **🖥️ Proxmox** | VMs, LXCs, Snapshots | Ja |
| **🏠 Smart Home** | Home Assistant, MQTT, Wake-on-LAN, Frigate, AdGuard, Fritz!Box, 3D-Drucker, go2rtc, Netzwerkfreigaben | Ja (teilweise) |
| **☁️ Cloud** | Google Workspace, WebDAV, GitHub, S3, OneDrive, Koofr, Netlify, Vercel | Nein (teilweise) |
| **📧 Kommunikation** | E-Mail, Telegram, Discord, Telnyx, native SIP-Telefonie, Rocket.Chat, MQTT, MeshCentral, MeshCore, Bluetooth | Nein (teilweise) |
| **🎬 Medien-Generierung** | Bilder, Musik, Videos, TTS, Vision, Piper, Supertonic, Media Registry | Nein (Provider-Limits) |
| **🔧 System** | Metriken, Prozesse, Cron, Sandbox, Background Tasks, Daemon Skills | Teilweise |
| **🧠 Memory** | Gedächtnis, Notizen, Knowledge Graph, Cheatsheets, Core Memory | Nein |
| **🌐 Netzwerk** | Ping, Port-Scan, mDNS, UPnP, WHOIS, DNS-Lookup | Nein |
| **🖥️ Remote** | SSH, Invasion Control, MeshCentral, Ansible Sidecar | Ja |
| **📝 Dokumente** | PDF Creator/Extractor, Paperless NGX, JSON/YAML/XML/TOML-Editoren | Nein |
| **🎬 Medien-Konvertierung** | FFmpeg, ImageMagick, Video-Download, YouTube-Player, Transcription | Nein |
| **🛒 Skills & Python** | Skill Manager, Manifest, Python Tool Bridge, Daemon Skills | Nein (teilweise) |
| **🔐 Sicherheit & Vault** | Vault, AES-256-GCM, Secret Injection, LLM Guardian, SSH Key Manager | Nein |
| **🖥️ Virtual Desktop** | Code Studio, Pixel, Zipper, Game Maker Studio, Network Cameras, App-Launcher, SSH/SFTP/VNC, Office (Pixel/Calc/Writer) | Nein (teilweise) |
| **🚀 Missionen & Co-Agents** | Mission Control v2, Co-Agent Dispatcher, A2A, Handoff | Nein (teilweise) |
| **🔌 MCP & Composio** | Model Context Protocol Client/Server, Compos.io, AI Gateway | Nein (`agent.allow_mcp`) |
| **🛡️ Inventar & Wake-on-LAN** | SSH-Geräte-Inventar, WOL, SSH Key Manager | Ja (passiver Zugriff) |
| **📦 Browser-Automatisierung** | Headless Chrome, Formulare, Screenshot, PDF | Nein (teilweise) |
| **⏰ Heartbeat & Background** | Geplante Wake-ups, Background Tasks, Heartbeat Service | Nein |
| **🧰 Editoren** | JSON, YAML, XML, TOML, Office (Document, Workbook), Hashline | Nein |

---

## Neue Plattform-Features

Die aktuelle Version enthält mehrere leistungsstarke Erweiterungen:

| Feature | Beschreibung |
|---------|--------------|
| **LLM Guardian** | Risiko-Scanning von Tool-Calls und externen Inhalten vor der Ausführung |
| **Adaptive Tools** | Token-Optimierung durch kontextabhängige Tool-Auswahl |
| **Document Creator** | PDF-Erstellung für Rechnungen, Berichte |
| **PDF Extractor** | Text-Extraktion mit optionaler LLM-Zusammenfassung |
| **Video Generation** | KI-Text-zu-Video und Bild-zu-Video mit MiniMax Hailuo oder Google Veo |
| **Media Registry** | Generierte Bilder, Audio, Musik und Videos suchen, taggen und wiederverwenden |
| **MCP Client/Server** | Model Context Protocol für Interoperabilität |
| **Invasion Control** | Verteilte Orchestrierung über mehrere Hosts |
| **Homepage / Website-Projekte** | Docker-Dev-Workspace, fokussierte Tools, Registry & Historie |
| **Sudo-Execution** | Vault-gestütztes Credential-Handling für privilegierte Befehle |
| **Speech Lab** | Lokale ASR-/TTS-Pipeline für Chat und Telefonie, mit gemeinsamem Browser Lab |
| **Native SIP-Telefonie** | Eine SIP-Leitung, Browser-Telefon und optionaler Telefon-Agent mit Classic- oder Gemini-Live-Backend |
| **Game Maker Studio** | Isolierte Offline-2D-/3D-Spielentwicklung im Virtual Desktop |
| **Workspace Search** | Residenter Pure-Go-Index für schnelle Suche im Agent-Workspace |
| **Lokale Netzwerkfreigaben** | Read-only-Erkennung sowie kontrollierte SMB-/NFS-Verwaltung auf dem AuraGo-Host |
| **Realtime Speech** | Live-Sprachsessions mit getrennten OpenAI-, xAI-, Gemini- oder Speech-Lab-Profilen |
| **Virtual Computers** | Verwaltete Boring Computers mit VNC, Terminal, Volumes und Agent-Jobs |
| **Manus** | Richtliniengeschützte asynchrone Aufgaben und kontrollierte Dateiübertragung |
| **OmniRoute** | Verwaltetes oder externes OpenAI-kompatibles Gateway |
| **EvoMap** | Optionale GEP-/A2A-Integration mit sicherem Read-only-Standard |
| **MeshCore** | Companion-Funk, vertrauensbasierter Inbox, Desktop-Messenger |
| **go2rtc** | Verwaltete Kameras, Vault-Quellen, Viewer same-origin |
| **here.now** | Permanente Sites aus einem Workspace-Snapshot |
| **Lokales LLM** | Qwen, Ling, experimentelles Spark — nicht jede GPU-Runtime ist qualifiziert |
| **Bluetooth** | BlueZ, Just-Works-Pairing, Wiedergabe nur aus dem Workspace |
| **treg-Katalog** | `treg_catalog`, `treg_call`, `treg_status` — dynamischer API-Katalog mit expliziten Endpoint-Genehmigungen und Kostendeckel |
| **Lokale Wikipedia** | `local_wikipedia` — eine Offline-Wikipedia-Ausgabe (Kiwix-ZIM) durchsuchen und lesen; nur lesend |
| **Retro Games** | `retro_games` — den archive.org-Index der Retro-Spiele durchsuchen und ein Spiel in der Desktop-App Retro Games öffnen; nur lesend (siehe [Retro Games](../../retro-games.md)) |
| **ECalc** | `ecalc` — Elektronik-Rechner, Referenztabellen, Bauteilcodes und Steckerbelegungen: suchen, beschreiben, mit Einheiten rechnen, Tabellen und Belegungen lesen, Codes lesen und schreiben; `open` zeigt ein Element in der Desktop-App ECalc (siehe [Kapitel 32](32-ecalc.md)); immer verfügbar |
| **desktop_notes** | Desktop-Notizen lesen, durchsuchen und neu anlegen; bestehende Notizen sind für den Agenten unveränderbar (siehe [Desktop Notes](../../desktop-notes.md)) |
| **Store-Apps** | `node_red`, `olivetin`, `beszel`, `filebrowser`, `stirling_pdf`, `ziro_export` — verbundene Store-Instanzen lesen und kontrolliert auslösen, ohne Shell-Ausweichwege |
| **browser_linux** | `browser_linux` — Befehle und Dateien im Linux des Nutzers im eigenen Browser; nur solange die Seite geöffnet und die Agent-Steuerung erlaubt ist |
| **code_studio_workspace** | `code_studio_workspace` — Dateien lesen, suchen, schreiben und Befehle in einem gespeicherten Code-Studio-SSH-Workspace ausführen |
| **forma_model** | `forma_model` — editierbare Forma-Pipe-CAD-Modelle erstellen, prüfen, überarbeiten und exportieren |
| **game_maker_preview** | `game_maker_preview` — der unabhängige Browser des Game-Maker-Jobs: öffnen, neu laden, Logs, Screenshots, Eingaben, Telemetrie |
| **qr_code** | `qr_code` — QR-Codes lokal erzeugen (mit Logo, Rahmen, Stil und Export) und scannen; gescannter Inhalt ist nicht vertrauenswürdig |
| **tubewatch** | `tubewatch` — die vom Nutzer abonnierten YouTube-Kanäle in der TubeWatch-App: ungesehene Videos, Kanäle und Zusammenfassungen |
| **virtual_computer_ui** | `virtual_computer_ui` — native Anwendungen und Dialoge in einem Desktop Agent Workspace über Accessibility-Snapshots steuern |
| **wasbas** | `wasbas` — WasBas-BASIC-Programme headless prüfen und ausführen, Sprachreferenz durchsuchen, `.bas`-Dateien speichern und öffnen |

---

## Konfiguration der wichtigsten Tools

> [!TIP]
> Die bevorzugte Konfiguration erfolgt über die **Web-UI**. Die YAML-Beispiele unten sind eine alternative Referenz für Docker-Deployments und Git-Ops.

### 1. Dateisystem & Shell

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → ⚠️ Gefahrenzone**.
2. Aktiviere bei Bedarf **Shell-Ausführung (execute_shell)**, **Python / Skill-Ausführung (execute_python / execute_skill / save_tool)** und **Dateisystem-Schreibzugriff (filesystem write ops)**.
3. Speichern — ein Neustart kann erforderlich sein.

### YAML-Referenz
```yaml
agent:
  allow_shell: true              # Shell-Befehle erlauben
  allow_python: true             # Python-Ausführung erlauben
  allow_filesystem_write: true   # Datei-Schreibzugriff
```

### 2. Docker

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Infrastruktur & Monitoring → Docker**.
2. Aktiviere die Integration und trage die Host-URL ein (z. B. `unix:///var/run/docker.sock`).
3. Optional: **Nur-Lesen** für sicheres Monitoring aktivieren.
4. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
docker:
  enabled: true
  host: "unix:///var/run/docker.sock"
  # Oder für remote Docker:
  # host: "tcp://docker-host:2376"
```

### 3. Proxmox

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Infrastruktur & Monitoring → Proxmox**.
2. Aktiviere die Integration, trage URL und Node-Name ein.
3. Speichere Token-ID und Token-Secret im Vault.
4. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
proxmox:
  enabled: true
  url: "https://proxmox.example.com:8006"
  token_id: "root@pam!aurago"
  token_secret: ""              # Wird im Vault gespeichert
  node: "pve"
  insecure: false               # true = unsichere TLS akzeptieren
```

### 4. Home Assistant

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Smart Home & Geräte → Home Assistant**.
2. Aktiviere die Integration und trage die URL ein.
3. Speichere den Long-Lived Access Token im Vault.
4. Optional: **Nur-Lesen** aktivieren.
5. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
home_assistant:
  enabled: true
  url: "http://homeassistant.local:8123"
  # AccessToken wird im Vault gespeichert
  readonly: false               # true = nur lesen
```

### 5. Google Workspace (OAuth2)

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Produktivität → Google Workspace**.
2. Aktiviere die gewünschten Dienste und trage die OAuth2-Client-ID ein.
3. Starte die Authentifizierung über die Web-UI — das Token wird im Vault gespeichert.
4. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
google_workspace:
  enabled: true
```

Die Authentifizierung erfolgt über OAuth2 im Vault-Menü der Web-UI.

### 6. E-Mail

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Kommunikation → E-Mail**.
2. Aktiviere die Integration und trage IMAP-/SMTP-Einstellungen ein.
3. Speichere das Passwort im Vault (nicht in der Config!).
4. Optional: **Watch Enabled** für Posteingangs-Überwachung aktivieren.
5. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
email:
  enabled: true
  imap_host: "imap.gmail.com"
  imap_port: 993
  smtp_host: "smtp.gmail.com"
  smtp_port: 587
  username: "dein.email@gmail.com"
  watch_enabled: true
  watch_interval_seconds: 120
```

### 7. Web-Suche

### Einrichtung in der Web-UI
1. DuckDuckGo ist standardmäßig aktiv (**Konfiguration → Agent-Werkzeuge → Informations-Tools**).
2. Für Brave Search: **Konfiguration → Agent-Werkzeuge → Brave Suche** → API-Key im Vault speichern.
3. Speichern.

### YAML-Referenz
```yaml
# DuckDuckGo (kein API-Key nötig)
# Standardmäßig aktiviert

# Brave Search (optional, bessere Ergebnisse)
brave_search:
  enabled: true
  api_key: "BS..."
  country: "DE"
  lang: "de"
```

### 8. Medien-Generierung

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Medien → Bildgenerierung**, **Musikgenerierung** und **Videogenerierung**.
2. Aktiviere die gewünschten Provider und setze Tageslimits.
3. Speichere API-Keys im Vault.
4. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
image_generation:
  enabled: true
  provider: "openai"

music_generation:
  enabled: true
  provider: "minimax"
  max_daily: 10

video_generation:
  enabled: true
  provider: "minimax"      # oder "google"
  model: "hailuo-02"       # provider-spezifisch
  max_daily: 5
```

Die zugehörigen Tools sind `generate_image`, `generate_music` und `generate_video`. Generierte Dateien werden lokal gespeichert und in der Media Registry registriert, damit sie später gesucht, getaggt, erneut gesendet oder weiterverwendet werden können.

### 9. Homepage & statische Sites

Marketing-Sites und persönliche Homepages liegen im **Homepage-Workspace** (`data/homepage/` standardmäßig), nicht in `agent_workspace/workdir/`.

### Einrichtung in der Web-UI
1. **Konfiguration → Apps & Arbeitsbereiche → Homepage** aktivieren.
2. Workspace- und Registry-Pfade setzen; optional **Lokalen Server erlauben** ohne Docker.
3. Speichern. Für Deploy: **Netlify** und/oder **Vercel** aktivieren.
4. Optional: **Virtual Desktop → Homepage Studio** — Workbench-UI auf demselben Workspace: links der Assistenten-Chat mit Vorschlags-Chips, mittig die Preview-first-Live-Ansicht mit Gerätebreiten (Desktop/Tablet/Mobil), Vollbild und externem Öffnen, rechts der Inspektor mit **Websites** (verwaltete Sites mit Drift-Status, Deploy-Zielen, Deployments, Remote-Beobachtungen und Abgleich per Klick) und **Verlauf** (Suche, Typfilter, Pagination). Der **Baukasten** in derselben Werkzeugleiste bearbeitet eine Website visuell; siehe [Kapitel 4](04-webui.md#homepage-studio-baukasten).

### Fokussierte Agent-Tools (bevorzugt)

| Tool | Rolle |
|------|-------|
| `homepage_project` | Workspace, `init_project`, `exec`, `install_deps` |
| `homepage_file` | Dateien im Homepage-Workspace lesen/schreiben |
| `homepage_deploy` | `build`, `dev`, Publish, `deploy_netlify`, `deploy_vercel` |
| `homepage_quality` | `lint`, `check_js`, `lighthouse`, `screenshot` |
| `homepage_git` | Git-Workflow im Projekt |
| `homepage_registry` | Projektliste, Deploy-/Edit-Logs, **Projekt-Historie** |

Das kombinierte Legacy-Tool `homepage` wird nicht mehr als natives Schema angeboten. Nutze die fokussierten Tools oben — sie decken denselben Funktionsumfang ab.

**Regeln:** Quellen nur mit `homepage_file` — nicht `filesystem`. Kein `/workspace/...` per `execute_shell`. Vor größeren Änderungen `list_history`, danach `add_history`. Design-Regel: `prompts/rules/homepage/DESIGN.md`.

### YAML-Referenz
```yaml
homepage:
  enabled: true
  allow_local_server: false
```

Siehe [Integrationen](08-integrations.md#homepage--und-website-projekte) und [Interne Tools](22-internal-tools.md#homepage--statische-website-tool-familie).


---

### 10. Workspace Search

`workspace_search` ist der residente, Pure-Go-Suchindex für den vollständigen Agent-Workspace. Er benötigt weder CGO, mmap, FFI noch fsnotify und speichert keine Dateiinhalte dauerhaft. In `data/workspace_search.db` liegen nur Zugriffs- und Frecency-Metadaten.

Das native Tool bietet sechs Operationen:

| Operation | Zweck |
|-----------|-------|
| `find` | Dateien nach Pfad- oder Namensmuster finden |
| `grep` | Textdateien nach Text oder regulärem Ausdruck durchsuchen |
| `glob` | Pfad-Muster innerhalb des Workspace auswerten |
| `recent` | Zuletzt oder häufig verwendete Dateien nach Frecency auflisten |
| `rescan` | Den Index manuell neu aufbauen |
| `status` | Indexgröße, letzte Synchronisierung und Grenzen anzeigen |

Der Index wird aus `directories.workspace_dir` abgeleitet. Ausschlüsse wie `.git`, `node_modules`, virtuelle Umgebungen, Vault-Dateien und SQLite-Dateien bleiben standardmäßig außen vor. Die Treffergrenze und Größenlimits können per YAML angepasst werden:

```yaml
workspace_search:
  enabled: true
  max_file_size_mb: 10
  max_index_size_mb: 256
  max_results: 100
  poll_interval_seconds: 5
  fuzzy_threshold: 0.35
```

Die Suche ist vom semantischen RAG-Indexer getrennt: Sie liefert Dateitreffer und Textstellen direkt aus dem Workspace, während `indexing` Embeddings und Wissenskontext erzeugt.


---

## Adaptive Tools – Intelligente Filterung

**Spare Tokens, bleib fokussiert.** Das Adaptive Tools System filtert Tools basierend auf dem Gesprächskontext:

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Verhalten → Optimierungen**.
2. Aktiviere **Adaptive Tools** und passe `max_tools` / `max_total_tools` an.
3. Speichern.

### YAML-Referenz
```yaml
agent:
  adaptive_tools:
    enabled: true
    max_tools: 10               # Limit für adaptive/bevorzugte Tools
    max_total_tools: 20         # Gesamtlimit für native Tool-Schemas
    max_schema_tokens: 6500     # Grobe Schema-Token-Grenze (0 = unbegrenzt)
    provider_profiles_enabled: true
    session_tool_retention_turns: 8
    
    # Immer verfügbar (nicht filtern):
    always_include:
      - "filesystem"
      - "query_memory"
      - "manage_memory"
      - "execute_shell"
```

| Aspekt | Ohne Adaptive | Mit Adaptive |
|--------|---------------|--------------|
| **Tokens** | 50+ Tools im Prompt | Relevante Tools innerhalb eines Gesamtbudgets |
| **Kosten** | Höher | Niedriger |
| **Genauigkeit** | LLM überfordert | Präzisere Tool-Wahl |

Die Einstellung `max_tools` begrenzt nur adaptive beziehungsweise bevorzugte Tools. AuraGo behält zuerst hart benötigte Recovery-Tools, danach den kleinen weichen Always-Include-Kern und zuletzt genutzte Session-Tools, dann adaptive Tools. Tools wie `ddg_search`, `api_request`, `docker`, `execute_python`, `file_editor`, `manage_missions` und Virtual-Desktop-Helfer werden normalerweise über Intent, Kanal, letzte Nutzung oder `discover_tools` eingeblendet.

Das finale native Schema-Budget wird über `max_total_tools` gesteuert, wo es möglich ist. Providerprofile sind nur Stabilitäts-Overlays; normaler Chat, Bots, Missionen, Hintergrundaufgaben und Desktop-Sessions nutzen denselben Budgetpfad.

---

## Read-Only vs. Read-Write

Viele Tools unterstützen einen Read-Only-Modus:

### Einrichtung in der Web-UI
1. Öffne die Integration unter **Konfiguration** (z. B. **Konfiguration → Infrastruktur & Monitoring → Docker**).
2. Aktiviere **Read-only** im Formular der Integration.
3. Änderungen speichern.

### YAML-Referenz
```yaml
docker:
  enabled: true
  readonly: true        # nur Listen/Inspect/Logs

home_assistant:
  enabled: true
  readonly: true        # nur Status lesen; blockiert call_service
```

---

## Danger Zone

Die Danger Zone kontrolliert potenziell gefährliche Operationen:

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → ⚠️ Gefahrenzone** für Shell, Python, Netzwerk, MCP und Paketverwaltung.
2. Öffne **Konfiguration → Agent-Werkzeuge → Web-Scraper** für Scraping (ersetzt `allow_web_scraper`).
3. Speichern — ein Neustart kann erforderlich sein.

Neue Installationen starten mit ausgeschaltetem Web-Scraper (`tools.web_scraper.enabled: false`), weil er externe Seiten in den Agent-Kontext lädt; bestehende Konfigurationen behalten ihren Wert. Fehlt der Schlüssel in einer Konfiguration, schreibt ein Update das bisherige Verhalten (an, außer das veraltete `agent.allow_web_scraper` ist `false`); die Web-Scraper-Seite zeigt den aktuellen Wert.

### YAML-Referenz
```yaml
agent:
  allow_shell: true              # Shell-Befehle
  allow_python: true             # Python-Ausführung
  allow_filesystem_write: true   # Datei-Schreibzugriff
  allow_network_requests: true   # HTTP-Anfragen
  allow_remote_shell: true       # SSH auf Remote-Geräte
  allow_self_update: true        # Selbst-Updates
  allow_mcp: true                # MCP-Protokoll (zusätzlich mcp.enabled)
  allow_package_manager: false   # erfordert zusätzlich package_manager.enabled

tools:
  web_scraper:
    enabled: false               # lädt externe Seiten in den Agent-Kontext; bewusst aktivieren (ersetzt veraltetes allow_web_scraper)
```

> [!TIP]
> In Produktionsumgebungen nur das aktivieren, was wirklich benötigt wird.

---

## Beispiele im Chat

### Dateisystem
```text
Du: Liste alle Dateien im Projektordner
Agent: 📁 Projektordner:
       ├── main.go
       ├── go.mod
       └── config.yaml

Du: Erstelle eine Datei notes.txt mit "Wichtige Ideen"
Agent: ✅ Datei erstellt: notes.txt
```

### Docker
```text
Du: Zeige alle laufenden Container
Agent: 🐳 Laufende Container:
       ┌─────────┬────────┬─────────────┐
       │ NAME    │ STATUS │ PORTS       │
       ├─────────┼────────┼─────────────┤
       │ nginx   │ Up 2h  │ 80→8080/tcp │
       │ postgres│ Up 2h  │ 5432/tcp    │
       └─────────┴────────┴─────────────┘

Du: Starte den redis Container neu
Agent: 🔄 Container redis wird neu gestartet...
       ✅ Erfolgreich (3.2s)
```

### Home Assistant
```text
Du: Schalte das Wohnzimmerlicht aus
Agent: 🏠 Smart Home:
       ✅ Wohnzimmer Licht: AUS

Du: Wie warm ist es im Schlafzimmer?
Agent: 🌡️ Schlafzimmer-Sensor:
       Temperatur: 21.5°C
       Luftfeuchtigkeit: 45%
```

### Web-Suche
```text
Du: Suche nach aktuellen Go Best Practices
Agent: 🔍 Suche läuft...
       Gefunden: 5 Ergebnisse
       1. Go Code Review Comments
       2. Effective Go
       ...
```

### Video Generation
```text
Du: Erstelle ein kurzes 16:9-Video von einem Sonnenaufgang über einem futuristischen Home-Lab
Agent: 🎬 Video wird mit dem konfigurierten Provider generiert...
       ✅ Video erstellt und in der Media Registry registriert

Du: Sende mir das generierte Video
Agent: ▶️ Video mit Inline-Player angehängt
```

---

## Netzwerk-Tools

Diagnose-Tools für Netzwerk-Scanning und -Überwachung.

### Konfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Werkzeuge → Netzwerk-Tools**.
2. Aktiviere **Ping**, **Port-Scanner**, **mDNS-Scan** und **UPnP-Scan** nach Bedarf.
3. Speichern.

### YAML-Referenz
```yaml
tools:
  network_ping:
    enabled: true                 # ICMP Ping und Port-Scanner
  network_scan:
    enabled: true                 # mDNS/Bonjour Discovery
  upnp_scan:
    enabled: true                 # UPnP/SSDP Geräte-Discovery
```

### Verfügbare Tools

| Tool | Beschreibung |
|------|--------------|
| `network_ping` | ICMP Ping zu einem Host |
| `port_scanner` | TCP-Port-Scan auf einem Host |
| `mdns_scan` | mDNS/Bonjour Geräte im LAN finden |
| `upnp_scan` | UPnP/SSDP Geräte im LAN finden |

### Beispiele im Chat

```text
Ping google.com
Scanne die Ports auf 192.168.1.1
Finde alle Geräte im lokalen Netzwerk
Welche UPnP-Geräte sind verfügbar?
```

---

## Web Capture & Form Automation

Screenshots, PDF-Generierung und Browser-Automatisierung.

### Konfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Werkzeuge → Netzwerk-Tools** und aktiviere **Web Capture**.
2. Optional: **Form Automation** aktivieren (erfordert Web Capture).
3. Speichern.

### YAML-Referenz
```yaml
tools:
  web_capture:
    enabled: true                 # Screenshots und PDF von Webseiten
  form_automation:
    enabled: false                # Formular-Automatisierung (erfordert web_capture)
```

### Verfügbare Tools

| Tool | Beschreibung |
|------|--------------|
| `web_capture` | Screenshot oder PDF einer Webseite erstellen |
| `web_performance_audit` | Core Web Vitals messen (TTFB, FCP, LCP) |
| `form_automation` | Formular automatisch ausfüllen und absenden |

### Anforderungen

- Headless Chromium (wird bei Bedarf automatisch gestartet)
- Mehr RAM für große Seiten

### Beispiele im Chat

```text
Erstelle einen Screenshot von google.com
Speichere die Dokumentation als PDF
Fülle das Kontaktformular auf example.com aus
```

---

## PDF Extractor

Text aus PDF-Dokumenten extrahieren mit optionaler LLM-Zusammenfassung.

### Konfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Werkzeuge → Informations-Tools**.
2. Aktiviere **PDF Extractor** und optional **Summary Mode**.
3. Speichern.

### YAML-Referenz
```yaml
tools:
  pdf_extractor:
    enabled: true
    summary_mode: false           # Bei true: extrahierten Text per LLM zusammenfassen
```

### Verfügbare Tools

| Tool | Beschreibung |
|------|--------------|
| `pdf_extractor` | Den eingebauten PDF-Leser rufst Du über `execute_skill` mit `skill: "pdf_extractor"` auf. |

Für Fragen zu einzelnen Seiten nutze den Volltextmodus. In mehrseitigen PDFs
kennzeichnet `[Page 3 of 5]` den Text der dritten Seite in der Datei. Leere
Seiten und Scans ohne Textschicht zählen bei der Nummerierung mit.

### Beispiele im Chat

```text
Extrahiere den Text aus report.pdf
Fasse die wichtigsten Punkte aus invoice.pdf zusammen
```

---

## Medien-Konvertierung & Video-Download

Konvertierung von Audio-, Video- und Bilddateien sowie Video-Download von Plattformen wie YouTube.

### Konfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Medien → Medienkonvertierung** und **Video und YouTube**.
2. Konfiguriere FFmpeg-/ImageMagick-Pfade und Download-Modus.
3. Optional: **Konfiguration → Medien → Video und YouTube** → Send YouTube Video aktivieren.
4. Speichern.

### YAML-Referenz
```yaml
tools:
  media_conversion:
    enabled: true
    ffmpeg_path: ""
    imagemagick_path: ""
  video_download:
    enabled: true
    mode: "docker"                # docker oder native
    download_dir: "data/downloads"
    allow_transcribe: false
  send_youtube_video:
    enabled: true
```

### Verfügbare Tools

| Tool | Beschreibung |
|------|--------------|
| `media_conversion` | Dateien zwischen Formaten konvertieren (FFmpeg/ImageMagick) |
| `video_download` | Videos von YouTube und anderen Plattformen herunterladen |
| `send_youtube_video` | YouTube-Videos als eingebetteten Player senden |

### Anforderungen

- FFmpeg und/oder ImageMagick (systemweit installiert oder Pfade konfiguriert)
- Für Video-Download: yt-dlp (im Docker-Container oder systemweit)

### Beispiele im Chat

```text
Konvertiere video.mp4 in audio.mp3
Lade das YouTube-Video herunter
Sende mir das YouTube-Video als eingebetteten Player
```

---

## Eigene Tools erstellen

AuraGo kann zur Laufzeit neue Python-Tools erstellen:

```text
Du: Erstelle ein Tool, das Temperaturen umrechnet
Agent: 🛠️ Erstelle Temperatur-Konverter...
       ✅ Erstellt: temperature_converter.py
       
Du: Wie viel sind 25°C in Fahrenheit?
Agent: 🌡️ 25°C = 77°F
```

Erstellte Tools werden in `agent_workspace/tools/` gespeichert und sind sofort verfügbar.

---

## Zusammenfassung

| Kategorie | Highlights |
|-----------|------------|
| **250+ native Tools** | Für nahezu jede Home-Lab-Aufgabe |
| **Sicherheit** | Read-Only-Modus, Danger Zone, LLM Guardian |
| **Flexibilität** | Dynamische Tool-Erstellung zur Laufzeit |
| **Effizienz** | Adaptive Tools sparen Tokens |
| **Medien** | Bilder, Musik, Audio, Dokumente und Videos generieren und ausliefern |

> [!TIP]
> **Merke:** AuraGos Stärke liegt in der Kombination von Tools. Ein einzelner Chat kann Shell-Befehle, Web-Suchen, Docker-Operationen und E-Mail-Benachrichtigungen verketten – vollautomatisch!

---

**Nächste Schritte**

- **[Konfiguration](07-configuration.md)** — Tools feinjustieren
- **[Integrationen](08-integrations.md)** — Externe Dienste verbinden

---

**Vorheriges Kapitel:** [Kapitel 5: Chat-Grundlagen](./05-chat-basics.md)
**Nächstes Kapitel:** [Kapitel 7: Konfiguration](./07-configuration.md)


### Verwaltete Websites und Änderungshistorie

Homepage-Änderungen benötigen einen Zweck in reason und werden automatisch erfasst. Mit homepage_registry overview/get_site/list_events findest Du Identität, lokale und entfernte Orte sowie Änderungsgründe. Discover_workspace/adopt übernehmen bisher nicht erfasste Projekte. Details: [Verwaltete Websites](../../homepage-ledger.md).
