# Kapitel 2: Installation

Neue Installationen verwenden HTTPS mit einem lokalen Zertifikat: nativ Port 443 oder 8443, im Docker-Container Port 8443 mit Freigabe auf 8443. Nutze die bei der Installation angezeigte Adresse. Bestehende HTTP-Konfigurationen bleiben erhalten. Siehe [HTTPS und Browservertrauen](../../https.md).

<p align="center">
  <a href="../images/manual-install.webp"><img src="../images/manual-install.webp" width="560" alt="AuraGo-Gopher packt Binary und Ressourcenpaket an der Werkbank aus"></a>
</p>

Drei Wege, derselbe Gopher: Installer, Docker oder selbst bauen. Die volle UI kommt als **passendes Ressourcenpaket** mit — nicht als zweite Website und nicht vollständig im Binary.

## Inhaltsverzeichnis

1. [Systemanforderungen](#systemanforderungen)
2. [Installationsmethoden](#installationsmethoden)
3. [CLI-Flags](#cli-flags)
4. [Erstkonfiguration](#erstkonfiguration)
5. [Installation verifizieren](#installation-verifizieren)
6. [Dateistruktur nach Installation](#dateistruktur-nach-installation)
7. [Update durchführen](#update-durchführen)
8. [Deinstallation](#deinstallation)
9. [Troubleshooting](#troubleshooting)
10. [Nächste Schritte](#nächste-schritte)

---

## Systemanforderungen

### Minimal
- 64-bit Betriebssystem (Linux, macOS, Windows 10+)
- 512 MB RAM (ohne lokale Modelle)
- 500 MB freier Speicherplatz plus das UI-Paket
- Internetverbindung, sobald ein gehostetes Modell oder der erste Download nötig ist

### Empfohlen
- 2 GB RAM oder mehr (lokale Modelle und GPU-Runtimes brauchen deutlich mehr)
- Python 3.10+ (für Skill-Ausführung)
- SSD

### Unterstützte Plattformen

| Betriebssystem | amd64 (Intel/AMD) | arm64 (Apple M/ARM) |
|----------------|-------------------|---------------------|
| Linux          | ✅                | ✅                  |
| macOS          | ✅                | ✅                  |
| Windows        | ✅                | ✅                  |

## Installationsmethoden

### Option A: Installer-Skript (empfohlen für Linux)

**Geprüfte Installation (empfohlen).** Lade den Installer und die Prüfsummenliste aus dem neuesten Release herunter und führe das Skript nur aus, wenn die Prüfsumme stimmt:

```bash
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS && bash install.sh
```

**Schnellinstallation (führt das Skript aus dem main-Branch aus).** Die schnellste Methode – ein einziger Befehl:

```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | bash
```

Das Skript:
1. Erkennt dein Betriebssystem und Architektur
2. Lädt die passende Binary + Ressourcen herunter
3. Extrahiert alles nach `~/aurago/`
4. Erstellt einen systemd-Service für Autostart
5. Fragt, ob AuraGo Bluetooth nutzen soll, und richtet den Server bei „ja“ dafür ein

**Mit benutzerdefiniertem Verzeichnis** (der Installer liest `AURAGO_DIR`, Standard `~/aurago`):
```bash
AURAGO_DIR=/opt/aurago bash install.sh
```
Bei der Schnellinstallation setzt du die Variable auf der `bash`-Seite der Pipe:
```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | AURAGO_DIR=/opt/aurago bash
```

**Ältere Versionen:** Der Installer installiert immer das neueste Release. Für eine ältere Version nutzt du die manuelle Installation (Option C) mit den Assets von `https://github.com/antibyte/AuraGo/releases/tag/<tag>`.

**Bluetooth-Frage vorab beantworten:**
```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | AURAGO_BLUETOOTH=yes bash
```
Die Antwort wird gespeichert. Später ändern mit `./update.sh --bluetooth` oder
`./update.sh --no-bluetooth`. Details stehen in `documentation/bluetooth.md`.

**Installer-Details:** Der Installer kopiert `config_template.yaml` nach `config.yaml` und schreibt HTTPS, Host und Ports über `--init-only` in die Konfiguration. Er fragt „Allow access from other devices on your network?" — bei „Ja" bindet AuraGo auf `0.0.0.0` statt `127.0.0.1` — und ob HTTPS genutzt werden soll, optional mit Let's Encrypt statt eines lokalen Zertifikats.

### Option B: Docker (empfohlen für isolierte Umgebung)

Die sicherste Methode – AuraGo läuft in einem Container:

```bash
git clone https://github.com/antibyte/AuraGo.git
cd AuraGo
docker compose up -d
```

Öffne **https://localhost:8443**. Der veröffentlichte Port steht in `docker-compose.yml` und lässt sich mit `AURAGO_HTTPS_PORT` ändern; der Container lauscht intern auf 8443. Das Image bringt Volumes und das UI-Paket mit. Es erzeugt einen Vault-Key, wenn keiner gesetzt ist. Key mit den Daten sichern.

Der Standardstack startet ohne Zugriff auf den Docker-Daemon. Aktiviere Docker-Verwaltung bei Bedarf über die Compose-Erweiterung im [Docker-Guide](../../docker_installation.md#4-docker-socket-security).

Lege **kein** `config.yaml` aus dem GitHub-Root daneben — die Datei existiert im Repo nicht. Vorlage ist `config_template.yaml`. Ein Host-Mount namens `./config.yaml` wird unter Docker leicht zum Verzeichnis. Optional: `config/config.yaml`. Details: [Docker-Guide](../../docker_installation.md).

> **Docker-Vorteil:** Isolation, einfacheres Backup, Python nicht auf dem Host.

> Für LAN-Zugriff ist kein Handgriff nötig: Das Image setzt `AURAGO_SERVER_HOST=0.0.0.0`, und diese Variable überschreibt `server.host` bedingungslos. Eine native Installation fragt dieselbe Entscheidung im Installer ab („Allow access from other devices on your network?").

**Docker-Details:**

| Punkt | Wert |
|-------|------|
| Konfiguration im Container | `/app/data/config.yaml` (im Volume `aurago_data`); die Vorlage liegt als `/app/config.yaml.default` im Image |
| `config.yaml` im Image | absichtlich nicht enthalten — der Entrypoint legt sie beim ersten Start selbst an |
| Benutzer | `aurago` (UID 1001), kein root |
| Exponierte Ports | `8443` (HTTPS), `8088` (HTTP), `8099` (Egg-Server), `8089` (interne TCP-Brücke) |
| Volumes | `/app/data` → `aurago_data`, `/app/agent_workspace/workdir` → `aurago_workdir`, `/app/data/models/aurago-qwen35` → `aurago_models` |
| Healthcheck | CLI-Sonde mit `--interval=30s --timeout=10s --start-period=300s --retries=5` |
| Master Key | der erzeugte Key liegt in `/app/data/.env` im Volume `aurago_data` |
| Sidecars | `docker compose up -d` startet auch den Gotenberg-Sidecar; die Browser-Automation braucht `--profile browser-automation` |

Der erste Start schreibt die Konfiguration selbst: HTTPS auf 8443, `http_port: 0`, `cert_mode: selfsigned`, Host `0.0.0.0`. Ist eine vorhandene Konfiguration syntaktisch kaputt, sichert der Entrypoint sie als `config.yaml.corrupt.<timestamp>` und setzt sie auf die Vorlage zurück.

### Option C: Manuelle Installation

**Schritt 1: Download**

[Lade und prüfe das Binary und `resources.dat` aus demselben Release](../../release-signatures.md#verify-a-manual-release), bevor Du Dateien ausführst oder entpackst.


Lade von GitHub Releases:

| Datei | Beschreibung |
|-------|--------------|
| `aurago_linux` / `aurago_linux_arm64` | Die AuraGo-Executable für Linux (amd64 / arm64; muss auf dasselbe Ressourcen-Set gepinnt sein) |
| `aurago_darwin_amd64` / `aurago_darwin_arm64` | Die AuraGo-Executable für macOS |
| `aurago_windows_amd64.exe` / `aurago_windows_arm64.exe` | Die AuraGo-Executable für Windows |
| `aurago-web-assets-<id>.tar.gz` | Volle Web-UI, Desktop, Game-Maker-Runtimes |
| `resources.dat` | Prompts, Skills und andere Backend-Ressourcen — **ersetzt die UI nicht** |

**Schritt 2: Verzeichnis erstellen**

```bash
mkdir ~/aurago && cd ~/aurago
# Bewege die heruntergeladenen Dateien hierhin
chmod +x aurago   # Nur Linux/macOS
```

**Schritt 3: Setup ausführen**

```bash
./aurago --setup
```

Das Setup:
- Extrahiert `resources.dat`
- Erzeugt `config.yaml` aus `config_template.yaml` (oder aus einem minimalen Fallback)
- Generiert einen Master-Key (siehe „2. Master Key")
- Installiert einen System-Service — übersprungen nur im Docker-Container oder wenn bereits ein Dienst existiert

Danach das UI-Paket einspielen und prüfen:

```bash
./aurago --install-assets aurago-web-assets-<id>.tar.gz
./aurago --check-assets
```

Ohne passendes Paket oder ungepinntes Binary siehst du nur die Reparaturseite.

### Option D: Aus dem Quellcode bauen

Für Entwickler oder wenn du den Code modifizieren willst:

**Voraussetzungen:**
- Go 1.27.5+
- Python 3.10+ (optional, für Python-Tools)

```bash
# Repository klonen
git clone https://github.com/antibyte/AuraGo.git
cd AuraGo

# Bauen
go run ./cmd/assetpack -out deploy -stage assets/web
go build -ldflags="-s -w $(cat deploy/web-assets.ldflags)" -o aurago ./cmd/aurago

# Oder Release-Artefakte bauen
./scripts/make_deploy.sh  # Linux/macOS
# oder
./scripts/make_deploy.bat   # Windows
```

## CLI-Flags

Die wichtigsten Flags des Binaries (`aurago --help` zeigt alle):

| Flag | Wirkung |
|------|---------|
| `--config <pfad>` | Pfad zur Konfigurationsdatei (Standard `config.yaml`) |
| `--init-only` | Flags an Config und Vault anwenden und sofort beenden — vom Installer und vom Docker-Entrypoint benutzt |
| `--check-config` | YAML-Syntax der Konfiguration prüfen und beenden |
| `--https` | HTTPS aktivieren; `--https=false` schaltet es aus |
| `--host <adresse>` | Bind-Adresse in die Konfiguration schreiben |
| `--cert-mode <modus>` | `selfsigned`, `auto` (Let's Encrypt) oder `custom` |
| `--domain <domain>` | Domain für HTTPS und Let's Encrypt |
| `--email <adresse>` | E-Mail-Adresse für Let's Encrypt |
| `--https-port <port>` | HTTPS-Port; `0` wählt 443 oder 8443 |
| `--http-port <port>` | HTTP-Port für Redirect und ACME-Challenge; `0` deaktiviert den Listener |
| `--password <passwort>` | Erstes Login-Passwort setzen (wird als Hash im Vault abgelegt) |
| `--password-file <datei>` | Erstes Login-Passwort aus einer Datei mit Modus 0600 lesen |
| `--healthcheck` | Lokale Bereitschaft prüfen und beenden |
| `--healthcheck-timeout <dauer>` | Maximale Wartezeit für `--healthcheck` (Standard 60s) |
| `--healthcheck-require-tsnet` | Verlangt, dass der tsnet-Knoten und sein Listener bereit sind |
| `--assets-dir <pfad>` | Wurzel der versionierten Web-Assets (Standard: `<binary-verzeichnis>/assets/web`) |
| `--assets-info` | Gepinnte Asset-Metadaten des Binaries ausgeben und beenden |
| `--import-assets-dir <pfad>` | Entpackten Asset-Root verifizieren und atomar übernehmen |

> [!TIP]
> `--init-only` und `--check-config` sind die Flags, die der Docker-Entrypoint nutzt: Er schreibt damit die Erstkonfiguration und prüft sie, bevor der Server startet.

## Erstkonfiguration

> [!TIP]
> **Empfohlen:** Nach dem ersten Start die Web-UI öffnen (**Menü → Konfiguration → KI-Modelle → Anbieter**), LLM-Provider und API-Key eintragen. Zugangsdaten landen sicher im Vault. `config.yaml` direkt bearbeiten ist nur für Headless- oder Skript-Setups nötig.

### 1. API-Key konfigurieren (Web-UI — empfohlen)

1. Öffne die Adresse, die der Installer ausgegeben hat — bei einer Neuinstallation `https://localhost` oder `https://localhost:8443` (nativ) beziehungsweise `https://localhost:8443` (Docker). Der Browser warnt vor dem selbstsignierten Zertifikat; bestätige die Ausnahme oder stelle TLS später unter **Konfiguration → System → Server** um.
2. Gehe zu **Menü → Konfiguration → KI-Modelle → Anbieter**.
3. Lege einen Provider an (z. B. OpenRouter), trage den API-Key ein und wähle ein Modell.
4. Unter **Konfiguration → KI-Modelle → LLM Einstellungen** den **Provider** auf die neue Provider-ID setzen.
5. Auf **Speichern** klicken.

### 1b. Provider in YAML konfigurieren (optional)

Bearbeite `config.yaml`:

```bash
nano config.yaml   # oder vim, code, notepad
```

Ergänze diese Provider-Einstellungen in der erzeugten Konfiguration und behalte
deren Server- und HTTPS-Einstellungen. Speichere den API-Key über den Assistenten
oder die Config-Seite im Vault.

```yaml
providers:
  - id: main
    type: openrouter
    name: "Haupt-LLM"
    base_url: https://openrouter.ai/api/v1
    model: "google/gemini-2.0-flash-001"

llm:
  provider: main
```

> [!TIP]
> **Keinen API-Key?:** Besuche [openrouter.ai](https://openrouter.ai) – es gibt auch kostenlose Modelle. Das Provider-System erlaubt mehrere LLM-Provider mit Failover; Details im [Kapitel 7: Konfiguration](07-configuration.md).

> [!NOTE]
> Das Provider-System (mit der `providers:`-Liste) ist die empfohlene Konfigurationsmethode für AuraGo 2.x. Die Provider-ID wird dann im Feld `llm.provider` referenziert.

### 2. Master Key

Der Master Key verschlüsselt den Secrets-Vault. Pflichtformat sind **genau 64 Hex-Zeichen** (32 Byte) — ein Schlüssel in einem anderen Format wird abgelehnt.

AuraGo liest den Key in dieser Reihenfolge; die erste Quelle mit Inhalt gewinnt, spätere Quellen überschreiben sie nicht:

| Rang | Quelle | Format |
|------|--------|--------|
| 1 | Umgebungsvariable `AURAGO_MASTER_KEY` | 64 Hex-Zeichen |
| 2 | Datei aus `AURAGO_MASTER_KEY_FILE` | rohe 64 Hex-Zeichen, keine Dotenv-Datei |
| 3 | Docker-Secret `/run/secrets/aurago_master_key` | rohe 64 Hex-Zeichen |
| 4 | System-Credential `/etc/aurago/master.key` | Dotenv: `AURAGO_MASTER_KEY=<hex>` |
| 5 | `<configDir>/.env` | Dotenv: `AURAGO_MASTER_KEY=<hex>` |

`AURAGO_MASTER_KEY_FILE` wird nur ausgewertet, wenn `AURAGO_MASTER_KEY` leer ist. `/etc/aurago/master.key` wird als Dotenv-Datei gelesen — dort steht die Zeile `AURAGO_MASTER_KEY=<hex>`, nicht nur der rohe Schlüssel.

**Wo der Key liegt:**

- **Installer mit systemd-Dienst:** `install.sh` verschiebt den Key nach `/etc/aurago/master.key` (Verzeichnis `0700`, Datei `0600`, Owner `root:root`) und **löscht** die lokale `.env`. Der systemd-Unit liest die Datei als `EnvironmentFile`. `export $(cat .env | xargs)` schlägt hier fehl — die `.env` gibt es dann nicht mehr.
- **Installer ohne systemd-Dienst:** Der Key bleibt in `~/aurago/.env`.
- **Manuelle Installation:** Der Key bleibt in `<installationsverzeichnis>/.env`.
- **Docker:** Der Key liegt in `/app/data/.env` im Volume `aurago_data`. Alternativ legst du `./secrets/aurago_master.key` auf dem Host an; der Container mountet `./secrets` nach `/run/optional-secrets` und liest die Datei beim Start.

Ein Docker-Start bricht ab, wenn ein extern gesetzter Key vom gespeicherten abweicht — sonst wäre der vorhandene Vault nicht mehr lesbar.

> [!IMPORTANT]
> Bewahre den Key sicher auf! Ohne ihn kann der Vault nicht entschlüsselt werden.

### 3. Erstes Login-Passwort

Der Installer erzeugt bei einer Neuinstallation ein zufälliges Passwort, gibt es am Ende der Installation aus und legt es in `~/aurago/firstpassword.txt` ab (Modus 0600). Damit meldest du dich in der Web-UI an; ändere es danach. Ein bereits gesetztes Passwort bleibt erhalten — der Setup-Assistent überschreibt es nicht.

Für Installationen ohne Bildschirm setzt du das Passwort selbst:

```bash
# Passwort direkt übergeben
./aurago --init-only --password 'mein-passwort'

# oder aus einer Datei mit restriktiven Rechten (0600) lesen
./aurago --init-only --password-file /pfad/zur/passwort.txt
```

> [!IMPORTANT]
> Lösche `firstpassword.txt` nach dem ersten Login. Im Vault liegt nur der Hash.

### 4. System-Service einrichten

**Linux (systemd):**
```bash
# Der Installer legt den Dienst an und aktiviert ihn.
sudo systemctl enable --now aurago
sudo systemctl status aurago
```

`scripts/install_service_linux.sh` gehört zu einem Source-Checkout: Das Skript leitet sein Installationsverzeichnis aus seinem eigenen Ort ab und bedient damit das Repository, nicht `~/aurago`. Bei einer installierten Instanz kommt der Unit aus `install.sh` — bei einer manuellen Installation aus `./aurago --setup` im Installationsverzeichnis.

**macOS (launchd):**
```bash
launchctl load ~/Library/LaunchAgents/com.aurago.agent.plist
```

**Windows:**
```powershell
# Wird automatisch beim Setup erstellt
# Manuell starten:
schtasks /Run /TN AuraGo
```

## Installation verifizieren

### 1. AuraGo starten

```bash
# Manuell — der Pfad hängt von der Installationsart ab
./aurago                      # Manuelle Installation (Option C)
~/aurago/bin/aurago_linux     # Installer (Option A)

# Oder via Service
sudo systemctl start aurago
```

### 2. Logs prüfen

```bash
# Direkt in der Konsole (beim manuellen Start)

# Oder via Service
sudo journalctl -u aurago -f   # Linux
tail -f log/aurago.log     # Direkt
```

Im Log stehen die Startmeldungen von AuraGo. Die Adresse, unter der die Web-UI läuft, hat der Installer am Ende ausgegeben; sie steht außerdem in `config.yaml` unter `server.https.https_port` und `server.port`.

### 3. Web-UI öffnen

Navigiere zu der Adresse, die der Installer ausgegeben hat: bei einer Neuinstallation `https://localhost` (Port 443) oder `https://localhost:8443`. Bestehende Installationen ohne HTTPS erreichen die UI weiterhin unter `http://localhost:8088`.

Du solltest den Login-Screen oder den Chat sehen (je nach Auth-Konfiguration).

### 4. Setup-Assistenten abschließen

Solange die Konfiguration unvollständig ist, führt AuraGo dich beim ersten Start durch den Setup-Assistenten unter `/setup`. Er wählt ein Anbieter-Profil oder die manuelle Einrichtung, fragt nach Provider, API-Key und Admin-Passwort und testet die Verbindung. Die Routen dahinter sind auch ohne fertige Konfiguration erreichbar:

| Route | Zweck |
|-------|-------|
| `/setup` | Der Assistent als Webseite |
| `/api/setup/status` | Aktueller Stand der Konfiguration |
| `/api/setup` | Speichert die Einstellungen (POST) |
| `/api/setup/profiles` | Bekannte Anbieter-Profile |
| `/api/setup/test` | Verbindungstest für einen Provider |
| `/api/setup/ollama` | Erkennt eine lokale Ollama-Installation |
| `/api/setup/local-llm/probe` | Prüft ein lokales LLM |
| `/api/setup/local-llm/job` | Startet diese Prüfung als Job |

Der Assistent ist in [Kapitel 3: Schnellstart](03-quickstart.md) ausführlich beschrieben.

## Dateistruktur nach Installation

```text
~/aurago/
├── bin/
│   ├── aurago_linux              # Executable (Installer)
│   ├── config-merger_linux       # Config-Merger
│   └── aurago-remote_linux       # Remote-Agent
├── start.sh                      # Startskript des Installers
├── update.sh                     # Updater
├── resources.dat                 # Kann nach Setup gelöscht werden
├── firstpassword.txt             # Erstes Login-Passwort (nach dem ersten Login löschen)
├── .env                          # Master Key — nur ohne systemd-Dienst
├── config.yaml                   # Deine Konfiguration
├── agent_workspace/
│   ├── skills/                   # Python-Skills
│   ├── agent_skills/             # Agent-Skills
│   ├── tools/                    # Agent-erstellte Tools
│   └── workdir/                  # Sandkasten (Jail-Wurzel für Datei-Tools)
├── prompts/                      # Identity, Regeln, Persönlichkeiten (nicht unter workdir)
├── assets/web/                   # Installiertes UI-Ressourcenpaket
├── data/
│   ├── short_term.db             # Chat-Verlauf
│   ├── vault.bin                 # Secrets (AES-256-GCM)
│   ├── vectordb/                 # Semantisches Gedächtnis
│   ├── embeddings/               # Embedding-Cache (Docker)
│   ├── models/aurago-qwen35/     # Lokale Modelle (Docker)
│   └── *.db                      # Inventar, Invasion, Medien, Knowledge Graph, …
└── log/
    ├── aurago.log                # Anwendung
    └── web_access.log            # HTTP-Zugriff
```

> [!NOTE]
> Der Installer legt das Executable nach `~/aurago/bin/aurago_linux`. Bei einer manuellen Installation (Option C) liegt es direkt als `~/aurago/aurago`. Der systemd-Unit startet das Executable aus seinem eigenen Verzeichnis mit `--config ~/aurago/config.yaml`.

Der Master Key liegt je nach Variante in `~/aurago/.env` (ohne systemd-Dienst), in `/etc/aurago/master.key` (mit systemd-Dienst) oder in `/app/data/.env` (Docker).

## Update durchführen

### Installer-Skript (Option A)
Starte den Updater im Installationsverzeichnis. Der Installer hat dort `update.sh` abgelegt; das Binary ist `bin/aurago_linux`:
```bash
cd ~/aurago
./update.sh
```

### Manuelle Installation (Option C)

[Prüfe Binary und Ressourcen des Ziel-Releases](../../release-signatures.md#verify-a-manual-release)
in einem separaten Verzeichnis. Stoppe AuraGo und sichere die bisherige
Installation einschließlich Konfiguration, Daten und Originalschlüssel.
Übernimm beide geprüften Dateien gemeinsam. Führe `--setup` und danach
`--check-assets` aus, bevor Du den Dienst neu startest. Stelle bei einem
Fehler den vollständigen vorherigen Stand wieder her. Die genauen Schritte
stehen in der [Installationsanleitung](../../installation.md#updating).

### Docker
```bash
docker compose pull
docker compose up -d
```

> [!TIP]
> `resources.dat` muss NICHT neu extrahiert werden – deine Config bleibt erhalten.

### Darstellung von Installer und Updater

`install.sh` und `update.sh` zeigen in einem Terminal ein farbiges Logo, Schrittzähler, Karten und Spinner. Überall sonst (Pipe, Logdatei, der In-App-Updater mit `log/update.log`) schreiben sie schlichte Zeilen mit Zeitstempel und ohne Escape-Codes. Die Erkennung lässt sich per Umgebungsvariable überstimmen:

| Variable | Wirkung |
|----------|---------|
| `AURAGO_UI=plain` | Schlichte Zeilen erzwingen, auch im Terminal |
| `AURAGO_UI=full` | Volle Darstellung erzwingen, auch bei Umleitung |
| `AURAGO_NO_ANIM=1` | Farben und Layout behalten, aber keine Animation (gilt auch bei gesetztem `CI`) |
| `NO_COLOR=1` | Keine Farben |

Die Darstellung vereinfacht sich selbst: Truecolor → 256 Farben → 8 Farben sowie UTF-8-Rahmen → ASCII. Der gemeinsame Code liegt in `scripts/aurago-tui.sh` und wird von `scripts/sync-tui-kit.sh` unverändert in beide Skripte eingebettet; ein Audit-Test hält die Kopien identisch. Vorschau mit `bash scripts/aurago-tui.sh`.

## Deinstallation

**Linux:**
```bash
sudo systemctl stop aurago
sudo systemctl disable aurago
sudo rm /etc/systemd/system/aurago.service
rm -rf ~/aurago
```

> [!WARNING]
> Die Deinstallation entfernt den Dienst und `~/aurago`, **aber nicht** `/etc/aurago/master.key`. Der Master Key überlebt die Deinstallation. Wenn die Installation endgültig verschwinden soll, lösche ihn bewusst danach: `sudo rm -f /etc/aurago/master.key`. Ein bestehender Vault lässt sich ohne den Key nicht mehr entschlüsseln.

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

| Problem | Lösung |
|---------|--------|
| Nur Reparatur-/Anmeldeseite | Binary ist ungepinnt oder das UI-Paket fehlt. AuraGo startet dann nur den eigenständigen Recovery-Server auf `127.0.0.1:8088` — er legt keinen Vault an und installiert keinen Dienst. `./aurago --check-assets`, `--install-assets`, sonst mit Asset-Flags neu bauen. [Web-Assets](../../web-assets.md) |
| `resources.dat not found` | Datei neben die Binary legen (Prompts/Skills — nicht die UI) |
| `AURAGO_MASTER_KEY is missing` | Den Key aus der passenden Quelle setzen: `AURAGO_MASTER_KEY` als Umgebungsvariable, `AURAGO_MASTER_KEY_FILE` als Datei mit rohem Hex-Schlüssel, `/etc/aurago/master.key` oder `<configDir>/.env` — siehe „2. Master Key" |
| `config.yaml` ist ein Verzeichnis | Docker hat den Bind-Mount `./config.yaml` als Verzeichnis angelegt. Den Mount entfernen und stattdessen `./config/config.yaml` verwenden. |
| Port bereits belegt | Port unter **Konfiguration → System → Server** ändern (YAML: `server.port`) |
| Python venv Fehler | Python 3.10+ installieren: `sudo apt install python3 python3-venv` |
| Permission denied (Docker) | `sudo usermod -aG docker $USER` und neu einloggen |

## Nächste Schritte

- **[Schnellstart](03-quickstart.md)** – Die ersten 5 Minuten mit AuraGo
- **[Web-Oberfläche](04-webui.md)** – Die UI kennenlernen
- **[Konfiguration](07-configuration.md)** – Feintuning

Die vollständige Weboberfläche wird als passendes lokales Ressourcenpaket installiert; im Binary bleibt eine kleine Reparatur-/Anmeldeseite. Details: [Ressourcen und Offline-Installation](../../web-assets.md).

---

**Vorheriges Kapitel:** [Kapitel 1: Einführung](./01-introduction.md)
**Nächstes Kapitel:** [Kapitel 3: Schnellstart](./03-quickstart.md)
