# Kapitel 21: REST API Referenz

<p align="center">
  <a href="../images/manual-tools.webp"><img src="../images/manual-tools.webp" width="400" alt="AuraGo-Gopher vor der Werkzeugkiste"></a>
</p>

JSON, Admin-Auth wo es weh tut, SSE unter `GET /events`. Kein öffentlicher Chat-`/ws`. Default-Origin: `http://localhost:8088`.

> Stand: 12. Dezember 2026. Routen ohne spezifizierte Mutation sind so, wie der Server sie registriert — nicht wie ein Wunschkonzert.

> **Transport der Beispiele:** Die Beispiele unten sprechen `http://localhost:8088` an — das ist die Adresse, unter der bestehende Installationen mit aktiviertem HTTP-Transport erreichbar sind. Eine Neuinstallation startet mit HTTPS: Die erste `config.yaml` setzt `https.enabled: true` und `cert_mode: selfsigned`, `http_port: 0` und `https_port` 443 (8443, wenn 443 belegt ist). Unter Docker läuft der Container auf 8443 und veröffentlicht `AURAGO_HTTPS_PORT` (Standard 8443). Für eine Neuinstallation ersetzt du in den Beispielen `http://localhost:8088` durch `https://localhost:8443` (Docker) beziehungsweise `https://localhost:443`; bei einem selbstsignierten Zertifikat braucht `curl` zusätzlich `-k`.

---

## Inhaltsverzeichnis

Vorab: [Authentifizierung](#authentifizierung) mit [WebAuthn](#webauthn-api). Zehn Domänen-Gruppen, jeder Endpunkt ein eigener Abschnitt:

| Gruppe | Endpunkte |
|--------|------------|
| [Chat & Agent-APIs](#chat--agent-apis) | [Chat](#chat-api), [Skills](#skills-api), [Agent Skills](#agent-skills-api), [Daemon Skills](#daemon-skills-api), [Agent Questions](#agent-questions-api), [Agent-Aktionen](#agent-aktionen-api), [Helper LLM](#helper-llm-api), [Planner](#planner-api), [Sandbox](#sandbox-api), [A2A](#a2a-protocol-api) |
| [LLM & Provider-APIs](#llm--provider-apis) | [Provider](#provider-api), [Ollama](#ollama-api), [OpenRouter](#openrouter-api), [Local LLM](#local-llm-api), [Security Proxy](#security-proxy-api), [Embeddings](#embeddings-api) |
| [Memory- & Wissens-APIs](#memory---wissens-apis) | [Memory](#memory-api), [Knowledge](#knowledge-api), [Knowledge Graph](#knowledge-graph-api), [Cheat Sheets](#cheat-sheets-api), [Indexing](#indexing-api), [SQL Connections](#sql-connections-api), [Lokale Wikipedia](#local-wikipedia-api) |
| [Missions- & Automatisierungs-APIs](#missions---automatisierungs-apis) | [Mission Control](#mission-control-api), [Invasion Control](#invasion-control-api), [Cron](#cron-api), [Background Tasks](#background-tasks-api), [Webhook](#webhook-api) |
| [Personen & Organisation](#personen--organisation) | [People](#people-api), [Contacts](#contacts-api), [Appointments](#appointments-api), [Todos](#todos-api), [Preferences](#preferences-api), [Space Agent](#space-agent-api), [Warnings](#warnings-api) |
| [Medien & Kreatives](#medien--kreatives) | [Upload](#upload-api), [Pixel Bildeditor](#pixel-bildeditor-api), [Music Generation](#music-generation-api), [Video Generation](#video-generation-api), [Document Creator](#document-creator-api), [Game Maker](#game-maker-api), [Newspaper](#newspaper-api), [Detective](#detective-api), [Personal Radio](#personal-radio-api), [Radio Browser](#radio-browser-api), [RTL-SDR](#rtl-sdr-api), [Noisemaker](#noisemaker-api), [Storymaker](#storymaker-api), [ECalc](#ecalc-api), [Chibi Sensei](#chibi-sensei-api), [Kaggle](#kaggle-api) |
| [Geräte & Messenger](#geräte--messenger) | [Geräte](#geräte-api-device-registry), [3D Printer](#3d-printer-api), [Bluetooth](#bluetooth-api), [go2rtc](#go2rtc-api), [TrueNAS](#truenas-api), [CYD](#cheap-yellow-display-api), [MeshCore](#meshcore-api), [Native SIP](#native-sip-api), [Realtime Speech](#realtime-speech-api), [Speech Lab](#speech-lab-api), [AgentMail](#agentmail-api), [Notification](#notification-api), [Push (PWA)](#push-api-pwa), [here.now](#herenow-api), [Manus](#manus-api), [OmniRoute](#omniroute-api) |
| [Konfiguration & Sicherheit](#konfiguration--sicherheit) | [Config](#config-api), [Config Rules](#config-rules-api), [Vault](#vault-api), [Credentials](#credentials-api), [Token](#token-api), [Security](#security-api), [Personality](#personality-api), [Budget](#budget-api), [i18n](#i18n-api), [Drittanbieter](#drittanbieter-integrationen-api), [Setup](#setup-api), [Update](#update-api) |
| [System & Betrieb](#system--betrieb) | [Dashboard](#dashboard-api), [Container](#container-api), [Backup](#backup-api), [Network Shares](#network-shares-api), [System](#system-api), [Tunnel, TLS und Infrastruktur](#tunnel-tls-und-infrastruktur-api), [Health Check](#health-check), [SSE Events](#sse-events), [Operational Issues](#operational-issues-api), [Betrieb und Reichweite](#betriebs--und-reichweiten-api) |
| [Desktop & Arbeitsflächen](#desktop--arbeitsflächen) | [Desktop](#desktop-api), [Desktop-Dateien](#desktop-dateien-api), [Desktop-Looper](#desktop-looper-api), [Desktop-Inhalte](#desktop-inhalte-api), [Desktop-Büro](#desktop-büro-api), [Desktop-Fernzugriff](#desktop-fernzugriff-api), [Desktop-Studios](#desktop-studios-api), [Code Studio](#code-studio-api), [OpenSCAD](#openscad-api), [WasBas](#wasbas-api), [Desktop Workspace](#desktop-workspace-api), [Desktop Log](#desktop-log-api), [Launchpad](#launchpad-api), [Tresor](#tresor-api), [Virtual Computers](#virtual-computers-api), [System World](#system-world-api), [EvoMap](#evomap-api), [FindIt](#findit-api), [Homepage-Vorlagen](#homepage-vorlagen-api) |
| **Abschluss** | [Fehlerbehandlung](#fehlerbehandlung), [Weiterführende Links](#weiterführende-links) |

---

## Authentifizierung

### Auth-Status prüfen
```http
GET /api/auth/status
```

**Antwort:**
```json
{
  "enabled": true,
  "password_set": true,
  "totp_enabled": false,
  "authenticated": true
}
```

### Passwort setzen
```http
POST /api/auth/password
Content-Type: application/json

{
  "new_password": "neues-geheim",
  "current_password": "altes-geheim",
  "current_totp_code": "123456"
}
```

Setzt oder ändert das Login-Passwort. Ohne Session ist nur das erste Passwort erlaubt (noch kein Passwort gesetzt; im Lockdown zusätzlich mit dem Bootstrap-Header `X-Setup-Token`). Ein vorhandenes Passwort zu ändern erfordert eine aktive Browser-Session, `current_password` und bei aktivem TOTP `current_totp_code`. Fehlversuche zählen zur Login-Sperre (`auth.max_login_attempts`, `auth.lockout_minutes`). Die Änderung rotiert das Session-Secret und meldet alle Browser-Sessions ab.

Fehler: `403` mit `code` `current_password_required` oder `current_totp_required`, `401` `invalid_credentials`, `429` `too_many_attempts`.

### TOTP einrichten
```http
GET /api/auth/totp/setup
```

Erzeugt ein neues TOTP-Secret und gibt die `otpauth`-URI zurück. Erfordert Authentifizierung. Aktiviert 2FA erst nach Bestätigung.

### TOTP bestätigen
```http
POST /api/auth/totp/confirm
Content-Type: application/json

{
  "secret": "BASE32SECRET",
  "code": "123456",
  "current_password": "geheim",
  "current_totp_code": "654321"
}
```

Verifiziert den ersten Code des neuen Secrets und aktiviert die Zwei-Faktor-Authentifizierung. Erfordert eine aktive Session und `current_password`; ist TOTP bereits aktiv, zusätzlich `current_totp_code` aus dem bisherigen Authenticator. Ohne gesetztes Passwort antwortet der Endpunkt mit `409`.

### TOTP deaktivieren
```http
DELETE /api/auth/totp
Content-Type: application/json

{
  "current_password": "geheim",
  "current_totp_code": "123456"
}
```

Deaktiviert TOTP. Erfordert eine aktive Session, `current_password` und `current_totp_code`.

### Login
```http
POST /auth/login
Content-Type: application/x-www-form-urlencoded

password=geheim&totp_code=123456
```

**Antwort:**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIs..."
}
```

### Logout
```http
POST /api/auth/logout
POST /auth/logout
```

Beide Routen beenden die aktuelle Sitzung. Die Formular-Variante `/auth/logout`
wird vom Anmeldeformular benutzt.

### Sitzungsaktivität
```http
POST /api/auth/activity
```

Meldet eine Benutzeraktivität an die Sitzungsverwaltung, damit die Sitzung nicht
unbenutzt abläuft. Braucht eine Sitzung.

### WebAuthn API

Passkey-Registrierung und -Anmeldung. Die Login-Routen sind öffentlich, weil sie
selbst erst eine Sitzung aufbauen; alle anderen Routen brauchen eine Sitzung,
die Registrierung zusätzlich einen Admin-Schritt mit aktuellem Passwort (und TOTP,
falls aktiv).

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/auth/webauthn/credentials` | Sitzung | Listet die registrierten Passkeys |
| `PATCH` | `/api/auth/webauthn/credentials/{id}` | Sitzung | Benennt einen Passkey um |
| `DELETE` | `/api/auth/webauthn/credentials/{id}` | Sitzung | Entfernt einen Passkey |
| `PUT` | `/api/auth/webauthn/settings` | Sitzung | Speichert die WebAuthn-Einstellungen |
| `POST` | `/api/auth/webauthn/register/begin` | Sitzung | Startet die Passkey-Registrierung |
| `POST` | `/api/auth/webauthn/register/finish` | Sitzung | Schließt die Registrierung ab |
| `GET` | `/auth/webauthn/client.js` | öffentlich | Client-Hilfsskript für die Anmeldung |
| `POST` | `/auth/webauthn/login/begin` | öffentlich | Startet die Passkey-Anmeldung |
| `POST` | `/auth/webauthn/login/finish` | öffentlich | Schließt die Passkey-Anmeldung ab |

`PATCH` und `DELETE` auf `/api/auth/webauthn/credentials` tragen die Passkey-ID im
Pfad; `PATCH` setzt nur das Label neu. Registrierung, Umbenennen und Löschen
verlangen einen Admin-Schritt mit aktuellem Passwort und, falls TOTP aktiv ist,
dem TOTP-Code.

---

## Chat & Agent-APIs

Konversation, Skills, Fragen, Planung und Sandbox-Ausführung.

### Chat API

#### Chat Completion (OpenAI-kompatibel)
```http
POST /v1/chat/completions
Content-Type: application/json

{
  "messages": [
    {"role": "user", "content": "Hallo AuraGo!"}
  ],
  "stream": true
}
```

**Antwort:**
```json
{
  "id": "chatcmpl-123",
  "object": "chat.completion",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "Hallo! Wie kann ich dir helfen?"
      },
      "finish_reason": "stop"
    }
  ]
}
```

#### Chat-Verlauf abrufen
```http
GET /history
```

**Antwort:**
```json
[
  {
    "id": "msg-123",
    "role": "user",
    "content": "Hallo!",
    "timestamp": "2026-03-28T10:00:00Z"
  }
]
```

#### Chat-Verlauf löschen
```http
DELETE /clear
```

#### Aktuelle Aktion unterbrechen
```http
POST /api/admin/stop
```

#### Chat-Sessions auflisten
```http
GET /api/chat/sessions
```

Gibt aktuelle Chat-Sessions aus dem Kurzzeitgedächtnis zurück.

#### Chat-Session erstellen
```http
POST /api/chat/sessions
```

Erstellt eine neue Chat-Session und gibt deren Metadaten zurück.

#### Chat-Session abrufen
```http
GET /api/chat/sessions/{id}
```

Gibt Session-Metadaten und sichtbare Nachrichten zurück.

#### Chat-Session löschen
```http
DELETE /api/chat/sessions/{id}
```

### Skills API

#### Skills auflisten
```http
GET /api/skills
```

**Antwort:**
```json
{
  "skills": []
}
```

#### Skill erstellen
```http
POST /api/skills
Content-Type: application/json

{
  "name": "Mein Skill",
  "description": "Beschreibung",
  "code": "..."
}
```

**Antwort:**
```json
{
  "id": "skill-789",
  "success": true
}
```

#### Skill verwalten
```http
GET /api/skills/{id}
PUT /api/skills/{id}
DELETE /api/skills/{id}
```

#### Skill testen
```http
POST /api/skills/{id}/test
```

#### Skill verifizieren
```http
POST /api/skills/{id}/verify
```

#### Skill exportieren
```http
GET /api/skills/{id}/export
```

#### Skill-Versionen
```http
GET /api/skills/{id}/versions
```

#### Skill-Audit
```http
GET /api/skills/{id}/audit
```

#### Templates
```http
GET /api/skills/templates
POST /api/skills/templates
```

#### Skill importieren
```http
POST /api/skills/import
Content-Type: multipart/form-data
```

#### Skill-Entwurf generieren
```http
POST /api/skills/generate
Content-Type: application/json

{
  "description": "Ein Skill der Dateien analysiert"
}
```

#### Skill-Statistiken
```http
GET /api/skills/stats
```

#### Skill-Handbuch abrufen
```http
GET /api/skills/{id}/documentation
```

**Antwort:**
```json
{
  "status": "ok",
  "skill_id": "user_mein_skill_1714123456789",
  "has_documentation": true,
  "content": "# mein_skill\n\nMacht nützliche Dinge.\n"
}
```

Gibt `has_documentation: false` und `content: ""` zurück, wenn kein Handbuch vorhanden ist.
Gibt `404` zurück, wenn die Skill-ID nicht gefunden wurde.

#### Skill-Handbuch erstellen / ersetzen
```http
PUT /api/skills/{id}/documentation
Content-Type: application/json

{
  "content": "# mein_skill\n\nMarkdown-Inhalt hier.\n"
}
```

**Antwort:**
```json
{ "status": "saved" }
```

| Status | Bedeutung |
|--------|-----------|
| `200`  | Handbuch gespeichert |
| `400`  | Skill-ID fehlt oder Inhalt ungültig |
| `403`  | Skill Manager ist im Nur-Lesen-Modus |
| `413`  | Inhalt überschreitet 64-KB-Grenze |

Ein leerer `content`-Wert löscht das vorhandene Handbuch.

#### Skill-Handbuch löschen
```http
DELETE /api/skills/{id}/documentation
```

**Antwort:**
```json
{ "status": "deleted" }
```

Gibt `403` zurück, wenn der Skill Manager im Nur-Lesen-Modus ist. Das Löschen eines nicht vorhandenen Handbuchs ist eine No-Op.

#### Skill-Handbuch-Datei hochladen
```http
POST /api/skills/{id}/documentation/upload
Content-Type: multipart/form-data

file=<binary>  (Feldname: "file")
```

Akzeptiert `.md`-, `.markdown`- und `.txt`-Dateien. Maximale Größe: 64 KB.

**Antwort:**
```json
{ "status": "uploaded" }
```

| Status | Bedeutung |
|--------|-----------|
| `200`  | Datei gespeichert |
| `400`  | Falsche Dateiendung |
| `403`  | Nur-Lesen-Modus oder Uploads deaktiviert (`allow_uploads: false`) |
| `413`  | Datei überschreitet 64-KB-Grenze |

#### Daemon-Skill-Einstellungen
```http
GET /api/skills/{id}/daemon
PUT /api/skills/{id}/daemon
```

Liest oder aktualisiert daemon-spezifische Manifest-Einstellungen (`wake_agent`, `trigger_mission_id`, `cheatsheet_id`) für Daemon-Skills.

### Agent Skills API

Agent Skills sind dateisystembasierte Skills, getrennt vom klassischen Skill Manager.

#### Agent Skills auflisten
```http
GET /api/agent-skills
GET /api/agent-skills?enabled=true&search=keyword
```

#### Agent Skill erstellen
```http
POST /api/agent-skills
Content-Type: application/json

{
  "name": "mein_skill",
  "description": "Macht nützliche Dinge",
  "body": "# SKILL.md Inhalt"
}
```

#### Agent Skill importieren
```http
POST /api/agent-skills/import
Content-Type: multipart/form-data
```

#### Agent Skill verwalten
```http
GET /api/agent-skills/{id}
GET /api/agent-skills/{id}?content=true
PUT /api/agent-skills/{id}
DELETE /api/agent-skills/{id}
```

#### Verifizieren / Freigeben / Testen
```http
POST /api/agent-skills/{id}/verify
POST /api/agent-skills/{id}/approve-warning
POST /api/agent-skills/{id}/test
```

#### Agent-Skill-Dateien
```http
GET /api/agent-skills/{id}/files?path=scripts/run.py
PUT /api/agent-skills/{id}/files
POST /api/agent-skills/{id}/files
```

### Daemon Skills API

Langlaufende Daemon-Skills, überwacht vom Daemon-Subsystem.

#### Daemons auflisten
```http
GET /api/daemons
```

#### Daemon-Liste aktualisieren
```http
POST /api/daemons/refresh
```

Scannt Skills von der Festplatte neu und gleicht laufende Daemons ab.

#### Daemon-Status / Aktionen
```http
GET /api/daemons/{id}
POST /api/daemons/{id}/start
POST /api/daemons/{id}/stop
POST /api/daemons/{id}/reenable
```

### Agent Questions API

Interaktive Fragen in der Web-UI, während der Agent auf Benutzereingaben wartet.

#### Frage-Status
```http
GET /api/agent/question-status?session=default
```

Gibt `{"status":"none"}` oder `{"status":"pending","question":{...}}` zurück.

#### Antwort senden
```http
POST /api/agent/question-response
Content-Type: application/json

{
  "session_id": "default",
  "selected_value": "option_a",
  "free_text": ""
}
```

### Agent-Aktionen API

Freigaben für Agentenwerkzeuge, die eine Bestätigung brauchen, und die
Vault-Rückfrage des Agenten an den Benutzer.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/agent/actions` | Admin | Listet offene Aktionsfreigaben |
| `POST` | `/api/agent/actions` | Admin | Entscheidet eine Freigabe (`{"id", "decision"}`) |
| `GET` | `/api/agent/action-policy/catalog` | Admin | Katalog der freigabepflichtigen Werkzeuge |
| `POST` | `/api/agent/action-policy/preview` | Admin | Prüft die Auswirkung eines Aufrufs im Voraus |
| `GET` | `/api/agent/vault-secret/status` | Sitzung | Status der offenen Vault-Rückfrage (`?session_id=`) |
| `POST` | `/api/agent/vault-secret/submit` | Sitzung | Beantwortet die Vault-Rückfrage |
| `POST` | `/api/agent/vault-secret/cancel` | Sitzung | Bricht die Vault-Rückfrage ab |

`POST /api/agent/action-policy/preview` nimmt `{"tool", "arguments"}` und optional
`mission_id` und `flow_id` entgegen.

### Helper LLM API

#### Stats
```http
GET /api/debug/helper-llm/stats
GET /api/dashboard/helper-llm
```

### Planner API

#### Pläne auflisten
```http
GET /api/plans
```

**Antwort:**
```json
{
  "plans": []
}
```

#### Aktiven Plan abrufen
```http
GET /api/plans/active
```

#### Plan verwalten
```http
GET /api/plans/{id}
PUT /api/plans/{id}
DELETE /api/plans/{id}
```

### Sandbox API

#### Sandbox-Status
```http
GET /api/sandbox/status
```

#### Shell-Sandbox-Status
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

## LLM & Provider-APIs

Modellanbindung, Failover und Embeddings.

### Provider API

#### Provider auflisten
```http
GET /api/providers
```

Die Listenantwort bleibt ein Array und liefert eine opake, zitierte `ETag`.
Sende diese Revision bei beiden Schreibzugriffen als `If-Match`:

```http
PUT /api/providers
If-Match: "<revision>"

POST /api/providers/pricing?id=main
If-Match: "<revision>"
```

Erfolgreiche Schreibzugriffe liefern die neue Revision. Fehlend: **428**,
veraltet: **412**. Löschen verwendeter Provider liefert **409**,
`provider_in_use`, mit allen Referenzen, auch deaktivierter Funktionen.
Jedes `providers`-Feld bei `PUT /api/config` liefert **400**,
`provider_use_api_providers`, vor jeder Änderung. AgoDesk nutzt dieselbe
`revision`; force umgeht den Referenzschutz nicht.

#### Preise, passive Diagnose und ausdrückliche Tests

```http
GET /api/providers/pricing?id=main
GET /api/providers/status
POST /api/providers/test
Content-Type: application/json

{"provider_id":"main","probe_kind":"metadata"}
```

Statusabfragen sind authentifiziert und starten keine Provider-Anfragen.
`probe_kind` ist standardmäßig `metadata`; `generation` ist ausdrücklich,
möglicherweise kostenpflichtig und wird über die Budgetlogik verbucht. Tests
nutzen gespeicherte Einstellungen ohne URL-/Credential-Overrides, dauern maximal
20 Sekunden und laufen höchstens einmal gleichzeitig je Provider. Ein nicht
unterstützter Metadatentest startet keine Generierung. Veraltete Ergebnisse
bestätigen keine neue Revision. Zugangsdaten bleiben im Vault: Eine Maske
behält nur einen vorhandenen gültigen Wert; ein leeres Feld löscht ihn.

Details zu Erstanlage, Konflikten und Kompatibilität:
[Provider-Verwaltung](../../provider-management.md).

### Ollama API

#### Modelle auflisten
```http
GET /api/ollama/models
```

#### Managed Ollama Status
```http
GET /api/ollama/managed/status
```

Gibt Status des verwalteten Docker-Containers, erkannte Runtime, Modell-Volume-Status, verfügbare GPU-Unterstützung soweit erkennbar und konfigurierte Standardmodelle zurück.

#### Managed Ollama neu erstellen
```http
POST /api/ollama/managed/recreate
```

Erstellt den verwalteten Container `aurago_ollama_managed` nach Konfigurationsänderungen neu.

### OpenRouter API

#### OpenRouter Modelle
```http
GET /api/openrouter/models
```

### Local LLM API

Alle Local-LLM-Endpunkte sind administratorgeschützt und liefern bereinigten Status.

```http
GET  /api/local-llm/status
POST /api/local-llm/probe
POST /api/local-llm/install
POST /api/local-llm/action
POST /api/local-llm/role
POST /api/local-llm/acknowledgement
```

Der Endpunkt `action` steuert Lebenszyklusaktionen wie `start`, `stop`,
`recreate` und `smoke_test`. Experimentelle Hardware-Aktionen benötigen die
aktuelle Hardware-Fingerprint-Bestätigung.

### Security Proxy API

#### Proxy-Lifecycle
```http
GET /api/proxy/status
POST /api/proxy/start
POST /api/proxy/stop
POST /api/proxy/destroy
POST /api/proxy/reload
GET /api/proxy/logs
```

Die Security Proxy API steuert die verwaltete Caddy-Schutzschicht vor AuraGo: TLS-Terminierung, Ratenbegrenzung, IP-Filter und Basic Auth. Geo-Blocking ist noch nicht umgesetzt.

### Embeddings API

#### Embeddings zurücksetzen
```http
POST /api/embeddings/reset
```

---

## Memory- & Wissens-APIs

Gedächtnis, Knowledge Graph, Indizierung und externe Datenquellen.

### Memory API

#### Gedächtnis archivieren
```http
POST /api/memory/archive
Content-Type: application/json

{
  "session_id": "default",
  "before_message_id": 123
}
```

**Antwort:**
```json
{
  "success": true,
  "archived": 5
}
```

#### Memory-Aktivitätsübersicht
```http
GET /api/memory/activity-overview
```

### Knowledge API

#### Knowledge-Dateien
```http
GET /api/knowledge
POST /api/knowledge/upload
Content-Type: multipart/form-data
```

#### Knowledge-Datei verwalten
```http
GET /api/knowledge/{id}
DELETE /api/knowledge/{id}
```

#### Inline-Vorschau
```http
GET /api/knowledge-inline/{id}
```

Liefert eine Datei aus dem Knowledge-Bereich für die Einbettung in einen iframe
(PDF und Bilder).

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
PUT    /api/knowledge-graph/edge
DELETE /api/knowledge-graph/edge?source=&target=&relation=
```

Nur für Administratoren. `PUT` aktualisiert eine Kante mit `{"source", "target", "relation", "new_relation", "properties"}`. `DELETE` entfernt die Kante über die Query-Parameter `source`, `target` und `relation`.

#### Search / Stats / Quality
```http
GET /api/knowledge-graph/search
GET /api/knowledge-graph/stats
GET /api/knowledge-graph/quality
GET /api/knowledge-graph/important
GET /api/knowledge-graph/health
```

`/api/knowledge-graph/quality` meldet isolierte Nodes, untypisierte Nodes und mögliche Duplikate. `POST /api/knowledge-graph/node/protect` markiert wichtige Nodes als geschützt, damit automatische Bereinigung sie nicht versehentlich entfernt.

`/api/knowledge-graph/search?q=` liefert `nodes` und `edges`. Schlägt ein Teil der Suche fehl, enthält die Antwort zusätzlich `incomplete: true`; kann der Graph gar nicht durchsucht werden, antwortet der Endpunkt mit `503` und einem `error`-Feld statt mit einem leeren Ergebnis.

#### Konflikte und Behauptungen
```http
GET  /api/knowledge-graph/conflicts
GET  /api/knowledge-graph/edge/claims?source=&target=&relation=
POST /api/knowledge-graph/conflicts/resolve
POST /api/knowledge-graph/merge
```

`GET /api/knowledge-graph/conflicts` listet die widersprüchlichen Fakten. `POST
/api/knowledge-graph/conflicts/resolve` löst einen Konflikt mit `{"conflict_id",
"claim_id", "reason"}` auf, `POST /api/knowledge-graph/merge` führt zwei Nodes mit
`{"source_id", "target_id"}` zusammen. Beide Schreibrouten sind nur für
Administratoren.

#### File-Sync-Debugging
```http
GET /api/debug/kg-file-sync-stats
GET /api/debug/kg-orphans
GET /api/debug/file-sync-status
GET /api/debug/file-sync-last-run
GET /api/debug/kg-file-entities
GET /api/debug/kg-node-sources
POST /api/debug/kg-file-sync-cleanup
```

Diese Endpunkte prüfen und warten den Hintergrunddienst File KG Sync, der Entitäten und Beziehungen aus indexierten Dateien in den Knowledge Graph extrahiert.

### Cheat Sheets API

#### Cheat Sheets
```http
GET /api/cheatsheets
POST /api/cheatsheets
```

**Antwort (GET):**
```json
{
  "cheatsheets": []
}
```

#### Cheat Sheet verwalten
```http
GET /api/cheatsheets/{id}
PUT /api/cheatsheets/{id}
DELETE /api/cheatsheets/{id}
```

### Indexing API

#### Indexing-Status
```http
GET /api/indexing/status
```

#### Neu scannen
```http
POST /api/indexing/rescan
```

#### Verzeichnisse verwalten
```http
GET    /api/indexing/directories
POST   /api/indexing/directories
PATCH  /api/indexing/directories
DELETE /api/indexing/directories
```

`POST` nimmt `{"path", "collection"}` auf und legt das Verzeichnis an; ein neues Verzeichnis startet ohne Medien-Opt-in. `PATCH` schaltet den Opt-in je Ordner: `{"path", "allow_media_analysis"}`. `DELETE` entfernt den Eintrag mit `{"path"}`. `GET` liefert `directories` und `media_analysis_available`.

### SQL Connections API

#### Verbindungen auflisten
```http
GET /api/sql-connections
```

#### Verbindung erstellen
```http
POST /api/sql-connections
Content-Type: application/json

{
  "name": "Produktions-DB",
  "driver": "postgres",
  "host": "db.example.lan",
  "port": 5432,
  "database_name": "mydb",
  "ssl_mode": "require"
}
```

Für `postgres` und `mysql` ist `ssl_mode` Pflicht und muss einer der kleingeschriebenen Werte `disable`, `require`, `verify-ca`, `verify-full` sein; ein fehlender oder anderer Wert wird mit `400` abgelehnt. Ein `PUT`, der `ssl_mode` ändert oder `driver` auf `postgres`/`mysql` umstellt, wird gegen dieselben vier Werte geprüft.

**Antwort:** `201 Created`
```json
{
  "id": "<connection-id>"
}
```

#### Verbindung testen
```http
POST /api/sql-connections/{id}/test
```

#### Verbindung verwalten
```http
GET /api/sql-connections/{id}
PUT /api/sql-connections/{id}
DELETE /api/sql-connections/{id}
```

### Local Wikipedia API

Administrator-Routen verwalten die Ausgabe; Desktop-Routen brauchen `desktop:read`. Content-Pfade sind Namen innerhalb der ZIM-Datei, nie Dateisystempfade.

```http
GET  /api/local-wikipedia/catalog?lang=de          # Kiwix-Katalog für eine Sprache (6 h Cache)
GET  /api/local-wikipedia/status                   # Zustand, Fortschritt, Ausgabe, Update-Hinweis, Speicherwerte
POST /api/local-wikipedia/install                  # 202; {"replace_mode":"keep_old","confirm_unknown_space":false}
POST /api/local-wikipedia/cancel                   # behält den Teil-Download
POST /api/local-wikipedia/delete                   # entfernt ZIM, Teil-Download und Zustand
POST /api/local-wikipedia/check-update
GET  /api/desktop/local-wikipedia/status           # state, progress (0..1), edition, fulltext, readable, loading, update_available, error_code, can_manage
GET  /api/desktop/local-wikipedia/suggest?q=       # bis zu 10 Titel
GET  /api/desktop/local-wikipedia/search?q=&limit= # bis zu 30 Treffer (Standard 20)
GET  /api/desktop/local-wikipedia/random
GET  /api/desktop/local-wikipedia/main
GET  /api/desktop/local-wikipedia/content/{path}   # Original-ZIM-Inhalt mit Range und ETag
```

Administrator-Routen brauchen eine Sitzung oder ein Bearer-Token mit dem Scope `admin` (sonst 403 `admin_required`); ein POST von einem fremden Ursprung ohne Bearer-Token antwortet mit 403 `csrf_check_failed`, eine falsche Methode mit 405. Abgelehnte Anfragen antworten mit `{"error","error_code","recommendation"}` ohne Pfade oder Hostnamen: 409 bei `busy`, `disabled`, `free_space_unknown`, `already_installed` und `no_operation`; 422 bei `insufficient_disk_space` (mit `required_bytes`, `free_bytes`, `can_delete_old`) und `data_dir_invalid`; 502 bei `catalog_unreachable`; 400 bei `unknown_language` und `invalid_request`; 503 bei `localwiki_unavailable`; 500 bei `localwiki_error`. `GET /api/local-wikipedia/status` meldet `readable` (eine installierte Ausgabe ist geöffnet und wird bedient; daran, nicht an `state`, erkennst du, ob Inhalte verfügbar sind) und `loading` (das erste Laden nach dem Start oder ein geändertes Speicherverzeichnis wird noch geladen; die bisherige Ausgabe wird währenddessen weiter bedient; frage ab, bis es false ist). Desktop-Routen melden Fehler als `{"error","code"}`, zum Beispiel `not_ready` (409), `busy` (503 mit `Retry-After`), `timeout` (504), `query_too_long` (400) und `not_found` (404); Fehler der Content-Route sind kleine HTML-Seiten mit einem Meta-Marker `aurago-local-wikipedia-error`. Jede Content-Antwort trägt eine Sandbox-Content-Security-Policy ohne Skripte. Die vollständige Codeliste steht im englischen Leitfaden [Local Wikipedia](../../local-wikipedia.md).

---

## Missions- & Automatisierungs-APIs

Missionen, Invasion, Cron, Hintergrundtasks und Webhooks.

### Mission Control API

#### Missionen auflisten
```http
GET /api/missions
GET /api/missions/v2
```

Die Missionsobjekte der Listen- und Einzelabfrage enthalten neben den gespeicherten Feldern zusätzlich:

`next_run` (RFC 3339, optional) — nächste geplante Ausführung. Nur bei aktiven Zeitplan-Missionen vorhanden; wird zur Laufzeit berechnet und nicht gespeichert. Ebenfalls Teil der `mission_update`-SSE-Nachrichten.

#### Mission erstellen
```http
POST /api/missions/v2
Content-Type: application/json

{
  "name": "Backup erstellen",
  "description": "Tägliches Backup der Datenbank",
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

**Antwort:**
```json
{
  "id": "mission-456",
  "status": "queued"
}
```

#### Mission verwalten
```http
GET /api/missions/v2/{id}
PUT /api/missions/v2/{id}
DELETE /api/missions/v2/{id}
```

#### Laufende Mission abbrechen
```http
POST /api/missions/v2/{id}/cancel
```

`POST /api/missions/v2/{id}/cancel` — bricht den laufenden lokalen Lauf einer Mission ab. Antwort `202 {"status":"cancelling"}`; der Lauf endet kurz darauf mit Ergebnis `error` und Ausgabe `Cancelled by user` und landet ohne Betriebsproblem im Verlauf. `409`, wenn die Mission nicht läuft oder noch nicht abgebrochen werden kann, `400` bei Remote-Missionen, `404` bei unbekannter ID.

#### Warteschlange
```http
GET /api/missions/v2/queue
```

#### Ausführungen
```http
GET /api/missions/v2/execution
```

#### Abhängigkeiten
```http
GET /api/missions/v2/dependencies
```

### Invasion Control API

#### Nests
```http
GET  /api/invasion/nests
POST /api/invasion/nests
```

`GET` listet die Nests mit Telemetrie und Verbindungsstatus. `POST` legt ein Nest an; der Body braucht mindestens `name` und `access_type` (Standard `ssh`), dazu optional `host`, `port`, `username`, `secret`, `route` und `route_config`.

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

#### Cron-Jobs verwalten
```http
GET /api/cron
POST /api/cron
PUT /api/cron
DELETE /api/cron?id={id}
DELETE /api/cron/{id}
```

Benötigt eine Admin-Sitzung. Der Legacy-Handler ordnet `GET=list`, `POST=add`, `PUT=update` und `DELETE=remove` zu; Fehler nutzen HTTP 400/404/500 statt einer erfolgreichen Antwort mit Fehlertext.

**Antwort (GET):**
```json
{
  "jobs": []
}
```

### Background Tasks API

#### Aufgaben auflisten
```http
GET /api/background-tasks
```

#### Aufgabe abrufen
```http
GET /api/background-tasks/{id}
```

### Webhook API

#### Webhooks auflisten
```http
GET /api/webhooks
```

**Antwort:**
```json
{
  "webhooks": []
}
```

#### Webhook erstellen
```http
POST /api/webhooks
Content-Type: application/json

{
  "name": "GitHub Webhook",
  "url": "https://example.com/webhook",
  "events": ["push", "pull_request"]
}
```

**Antwort:**
```json
{
  "id": "wh-001",
  "success": true
}
```

#### Webhook verwalten
```http
GET /api/webhooks/{id}
PUT /api/webhooks/{id}
DELETE /api/webhooks/{id}
```

#### Webhook-Log
```http
GET /api/webhooks/{id}/log
GET /api/webhooks/log
```

#### Webhook testen
```http
POST /api/webhooks/{id}/test
```

#### Webhook-Presets
```http
GET /api/webhooks/presets
```

#### Ausgehende Webhooks
```http
GET /api/outgoing-webhooks
PUT /api/outgoing-webhooks
```

`GET` liefert die Konfiguration der ausgehenden Webhooks, `PUT` speichert sie.

#### Webhook-Receiver (öffentlich)
```http
POST /webhook/{slug}
```

---

## Personen & Organisation

Kontakte, Termine, To-dos, Präferenzen und Personen-bezogene Agenten.

### People API

Knowledge-Graph- und Kontakt-Helfer für personenbezogene Ansichten.

#### Personensuche
```http
GET /api/people/lookup?q=name&mode=fts
```

Durchsucht den Knowledge Graph nach Personen-Nodes und zugehörigen Kanten. Antwortet mit `503`, wenn der Knowledge Graph nicht durchsucht werden kann.

#### KG-Personen
```http
GET /api/people/kg-persons?limit=100
```

Gibt Personen-Nodes aus dem Knowledge Graph zurück.

#### Anstehende Geburtstage
```http
GET /api/people/upcoming?days=30
```

Gibt anstehende Geburtstage aus der Kontakt-Datenbank zurück.

### Contacts API

#### Kontakte
```http
GET /api/contacts
POST /api/contacts
```

**Antwort (GET):**
```json
{
  "contacts": []
}
```

#### Kontakt verwalten
```http
GET /api/contacts/{id}
PUT /api/contacts/{id}
DELETE /api/contacts/{id}
```

### Appointments API

#### Termine auflisten / erstellen
```http
GET /api/appointments?q=search&status=scheduled
POST /api/appointments
```

#### Termin verwalten
```http
GET /api/appointments/{id}
PUT /api/appointments/{id}
DELETE /api/appointments/{id}
```

### Todos API

#### Todos auflisten / erstellen
```http
GET /api/todos?q=search&status=open
POST /api/todos
```

#### Todo verwalten
```http
GET /api/todos/{id}
PUT /api/todos/{id}
DELETE /api/todos/{id}
POST /api/todos/{id}/complete
```

#### Todo-Items
```http
POST /api/todos/{id}/items
PUT /api/todos/{id}/items/{item_id}
DELETE /api/todos/{id}/items/{item_id}
POST /api/todos/{id}/items/reorder
```

### Preferences API

Session-UI-Einstellungen, die das Agent-Verhalten beeinflussen.

#### Einstellungen abrufen
```http
GET /api/preferences
```

**Antwort:**
```json
{
  "speaker_mode": false
}
```

#### Einstellungen aktualisieren
```http
POST /api/preferences
Content-Type: application/json

{
  "speaker_mode": true
}
```

### Space Agent API

Space-Agent-Sidecar-Integration für externe Messaging-Bridges.

#### Status
```http
GET /api/space-agent/status
```

#### Sidecar neu erstellen
```http
POST /api/space-agent/recreate
```

Startet den asynchronen Abruf und Image-Build des konfigurierten Git-Refs. Der bisherige Container wird erst nach einem erfolgreichen Build ersetzt.

#### Nachricht senden
```http
POST /api/space-agent/send
```

#### Bridge-Nachrichten
```http
POST /api/space-agent/bridge/messages
```

Eingehender Bridge-Endpunkt mit eigener Bearer-Token-Authentifizierung.

#### Legacy-Weiterleitung
```http
GET /integrations/space-agent
```

Leitet auf die aktuelle Space-Agent-Browser-Oberfläche weiter, wenn die
Space-Agent-Integration aktiviert ist.

### Warnings API

Laufzeit-Gesundheitswarnungen für die Web-UI.

#### Warnungen auflisten
```http
GET /api/warnings
```

Gibt alle Warnungen sowie `total` und `unacknowledged` zurück.

#### Warnungen bestätigen
```http
POST /api/warnings/acknowledge
Content-Type: application/json

{"id": "warning_id"}
```

Oder alle bestätigen:

```json
{"all": true}
```

---

## Medien & Kreatives

Uploads, Bild-, Musik- und Video-Generierung, Dokumente, Spiele und Radio.

### Upload API

#### Datei hochladen
```http
POST /api/upload
Content-Type: multipart/form-data
```

#### Sprachnachricht hochladen
```http
POST /api/upload-voice
Content-Type: multipart/form-data
```

### Pixel Bildeditor API

Pixel ist der Desktop-Bildeditor. Er kann Canvas-Daten in den Virtual-Desktop-Workspace speichern und optional den konfigurierten Image-Generation-Provider nutzen.

#### Fähigkeiten
```http
GET /api/pixel/config
```

Gibt zurück, ob Bildgenerierung aktiv ist, welchen Provider/welches Modell AuraGo nutzt, welche Standardgröße/-qualität/-style gesetzt sind und ob Image-to-Image unterstützt wird.

`supports_cutout_ai` ist `true`, wenn das lokale KI-Freistellen auf diesem Server laufen kann. Es ist `false`, wenn die Plattform keinen ONNX-Runtime-Build für das KI-Freistellen hat. Der klassische Freistellmodus auf dem Gerät im Editor funktioniert in jedem Fall. Status und Modell-Downloads werden unten beschrieben.

#### Bild generieren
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

#### Bild verbessern
```http
POST /api/pixel/enhance
Content-Type: application/json

{
  "source_path": "agent_workspace/virtual_desktop/image.png",
  "prompt": "Improve sharpness and lighting",
  "strength": 0.7
}
```

`source_data` kann statt `source_path` als Base64-Data-URL übergeben werden.

#### Canvas speichern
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

Relative Pfade werden unter dem konfigurierten Data-Workspace gespeichert.

`format` ist `png`, `jpeg` (Alias `jpg`) oder `ora`. Er muss zur Dateiendung passen, sonst schlägt die Anfrage mit `400` und
„Image format and filename must agree“ fehl. Ein Pfad, der auf `.ora` endet, oder `format: "ora"` speichert ein
OpenRaster-Projekt (Ebenen, Masken, Mischmodi, Sperren), das GIMP und Krita öffnen:

```http
POST /api/pixel/save
Content-Type: application/json

{
  "path": "Images/project.ora",
  "data": "data:application/zip;base64,...",
  "format": "ora"
}
```

`data` ist das Base64-kodierte ZIP-Archiv; das Präfix der Data-URL ignoriert der Server. Das Archiv wird geprüft, bevor etwas
geschrieben wird: höchstens 32 MiB (oder die kleinere Dateigrößengrenze des Desktops), höchstens 128 Einträge, ein gespeicherter
Eintrag `mimetype` an erster Stelle mit dem Wert `image/openraster`, sichere Eintragsnamen (ohne `..` und ohne absolute Pfade),
eine `stack.xml` mit höchstens 1 MiB, Ebenen- und Masken-PNGs, die die Bildprüfungen bestehen und ins Dokument passen, und
insgesamt höchstens 512 MiB unkomprimiert.

Ein erfolgreiches Speichern liefert `200`:

```json
{"status": "ok", "path": "Images/project.ora", "size": 183204, "version": "..."}
```

Dieselbe `version` steht im Header `ETag`. Sende sie beim nächsten Speichern dieser Datei als `If-Match` zurück, damit eine
neuere Änderung aus einem anderen Fenster nicht überschrieben wird. Fehler liefern `{"error": "..."}`: `400` bei ungültigen
Eingaben oder einer falschen Formatangabe, `413` bei einer zu großen Datei und `503`, wenn der Dienst des Virtual Desktop nicht
verfügbar ist. Im schreibgeschützten Virtual Desktop wird die Anfrage mit `403` und `"code": "desktop_readonly"` abgelehnt.

#### KI-Freistellen: Status
```http
GET /api/pixel/cutout/status
```

Meldet, ob das lokale KI-Freistellen laufen kann, den Zustand seiner beiden Modelle und ob gerade ein Freistellvorgang läuft.
Es lädt nichts herunter und braucht Lesezugriff auf den Virtual Desktop. Andere Methoden liefern `405`.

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

- `available`: Die Plattform hat einen ONNX-Runtime-Build für das KI-Freistellen (derselbe Wert wie `supports_cutout_ai`).
- `runtime_ready`: Die ONNX-Runtime-Bibliothek ist vorhanden.
- `busy`: Ein Freistellvorgang läuft. Es läuft immer nur einer gleichzeitig.
- `progress`: Von `0` bis `1`, während ein Modell geladen wird.
- `error`: Der letzte Download-Fehler oder ein leerer Text.

Die Modelle sind `standard` (ISNet general-use, Apache-2.0, aus dem rembg-Release v0.0.0) und `precise` (BiRefNet general lite,
MIT, aus demselben Release). Größen und SHA-256-Hashwerte stehen fest in `internal/pixelmatte/model.go`.

#### KI-Freistellmodell vorbereiten
```http
POST /api/pixel/cutout/prepare
Content-Type: application/json

{"model": "standard"}
```

Startet den Hintergrund-Download des Modells und, falls er fehlt, der ONNX Runtime für die Plattform. Diese Anfrage ist die
einzige, die etwas herunterlädt. Pro Modell läuft der Download nur einmal; wiederholte Aufrufe schließen sich ihm an. Er läuft
weiter, bis er fertig ist oder der Server stoppt, auch wenn die Anfrage schon beendet ist.

| Status | Antwort | Bedeutung |
|---|---|---|
| `202 Accepted` | `{"status": "downloading"}` | Download gestartet oder läuft bereits |
| `200 OK` | `{"status": "ready"}` | Modell und Runtime sind bereits vorhanden |
| `400 Bad Request` | `{"status": "error", "error": "model must be standard or precise"}` | Unbekanntes Modell oder ungültiges JSON |
| `409 Conflict` | `{"status": "unavailable", "error": "AI cutout is not available on this platform"}` | Kein ONNX-Runtime-Build für diese Plattform |
| `403 Forbidden` | `"code": "desktop_readonly"` | Der Virtual Desktop ist schreibgeschützt |

#### KI-Freistellen ausführen
```http
POST /api/pixel/cutout
Content-Type: application/json

{
  "model": "standard",
  "source_data": "data:image/png;base64,..."
}
```

`model` ist `standard` oder `precise`. `source_data` ist ein PNG- oder JPEG-Bild als Data-URL. Der Anfragekörper darf bis zu
44 MiB groß sein, das dekodierte Bild bis zu 32 MiB und 32 Megapixel. Das Modell muss vorher geladen sein (siehe `prepare`). Der
Pixel-Editor verkleinert das Bild vor dem Hochladen auf höchstens 2048 Pixel an der längeren Seite. Die zurückgegebene Maske hat
daher die Größe des hochgeladenen Bildes, und der Editor skaliert sie auf das Dokument zurück.

Ein erfolgreicher Lauf liefert `200`:

```json
{"status": "ok", "mask": "data:image/png;base64,...", "width": 1024, "height": 683, "ms": 1870}
```

`mask` ist ein 8-Bit-Graustufen-PNG mit `width` × `height`. Helle Pixel gehören zum Motiv, die Helligkeit ist also der Alpha-Wert.
`ms` ist die Laufzeit in Millisekunden. Bilddaten werden nie in die Protokolle geschrieben.

| Status | Antwort | Bedeutung |
|---|---|---|
| `400 Bad Request` | `{"status": "error", "error": "..."}` | Unbekanntes Modell, fehlendes `source_data`, eine Kodierung, die keine Data-URL ist, oder ein Bild, das kein gültiges PNG oder JPEG ist oder die Grenzen überschreitet |
| `403 Forbidden` | `"code": "desktop_readonly"` | Der Virtual Desktop ist schreibgeschützt |
| `409 Conflict` | `{"status": "not_ready", "error": "The AI cutout model is not downloaded yet"}` | Das Modell fehlt: zuerst `prepare` aufrufen |
| `409 Conflict` | `{"status": "unavailable", "error": "..."}` | Kein ONNX-Runtime-Build für diese Plattform |
| `413 Payload Too Large` | `{"status": "error", "error": "Image request is too large"}` | Der Anfragekörper ist größer als 44 MiB |
| `429 Too Many Requests` | `{"status": "busy", "error": "Another cutout is running"}` | Ein anderer Lauf ist aktiv |
| `504 Gateway Timeout` | `{"status": "timeout", "error": "The cutout took too long"}` | Der Lauf hat 180 Sekunden überschritten |
| `500 Internal Server Error` | `{"status": "error", "error": "Background matting failed"}` | Der Worker ist fehlgeschlagen; Details stehen im Serverprotokoll |

Die älteren Provider-Endpunkte (`/api/pixel/generate`, `/enhance`, `/remove-bg` und `/upscale`) sind davon getrennt. Sie nutzen den
Bildgenerierungs-Provider und starten die lokalen Modelle nicht.

### Music Generation API

#### Test Connection
```http
POST /api/music-generation/test
```

### Video Generation API

#### Verbindung testen
```http
POST /api/video-generation/test
```

Validiert Provider-Konfiguration und Credential-Verfügbarkeit für das konfigurierte Video-Generation-Backend.

### Document Creator API

#### Test Gotenberg Connection
```http
POST /api/document-creator/test
```

### Game Maker API

Virtual-Desktop-Clients verwenden diese authentifizierten, projektbezogenen Endpunkte:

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

Preview-Tokens sind kurzlebig und an Projekt sowie gegebenenfalls den aktiven
Job gebunden. Event-Streams unterstützen die Wiederaufnahme über
`Last-Event-ID` oder den Query-Parameter `after`.

```http
GET /api/game-maker/model-limits?provider_id=&model=
GET /api/game-maker/asset-packs
GET /api/game-maker/asset-packs/{id}
```

`model-limits` meldet die Grenzen des gewählten Modells; `asset-packs` listet die
verfügbaren Asset-Pakete. Beide Routen brauchen `desktop:read`.

### Newspaper API

Admin-geschützt; Session-Schreibzugriffe verlangen Same-Origin. Die Recherche und Zustellung gehören dem Server — Quellseiten können keine Empfänger setzen oder Sendetools aufrufen.

```http
GET  /api/desktop/newspaper/capabilities
GET  /api/desktop/newspaper/profile                     # ETag
PUT  /api/desktop/newspaper/profile                     # If-Match nötig
GET  /api/desktop/newspaper/editions                    # Ausgaben + letzter Lauf
POST /api/desktop/newspaper/editions                    # Lauf starten (202)
GET  /api/desktop/newspaper/editions/{id}               # Ausgabe (ETag) oder Lauf
GET  /api/desktop/newspaper/editions/{id}/events        # Ereignisse + Quellen
POST /api/desktop/newspaper/editions/{id}/stop          # Lauf abbrechen (202)
GET  /api/desktop/newspaper/editions/{id}/deliveries
POST /api/desktop/newspaper/editions/{id}/deliver       # Idempotency-Key nötig
GET  /api/desktop/newspaper/export?format=pdf
POST /api/desktop/newspaper/email/challenge
POST /api/desktop/newspaper/email/confirm
POST /api/desktop/newspaper/telegram/test
```

Fehler antworten mit strukturierten, bereinigten Codes; Provider-Fehlerbody, Zugangsdaten und Empfänger werden nie zurückgegeben.

### Detective API

Lesezugriff verlangt einen aktivierten Virtual Desktop; Schreibzugriffe scheitern mit 403, wenn `detective.readonly`, `virtual_desktop.readonly` oder Agent-Steuerung deaktiviert ist. Privatquellen müssen unter `detective.extra_read_operations` freigegeben sein.

```http
GET    /api/desktop/detective/capabilities
GET    /api/desktop/detective/cases                    # Fall-Zusammenfassungen
POST   /api/desktop/detective/cases                    # Fall anlegen (201)
GET    /api/desktop/detective/cases/{key}              # Voller Fall
DELETE /api/desktop/detective/cases/{key}
GET    /api/desktop/detective/cases/{key}/events?after=
POST   /api/desktop/detective/cases/{key}/run          # start/stop/finish (202)
GET    /api/desktop/detective/cases/{key}/export?revision=
POST   /api/desktop/detective/cases/{key}/autor        # Autor-Revision erzeugen
```

### Personal Radio API

Lesen ist immer erlaubt, wenn der Virtual Desktop aktiv ist; Schreibzugriffe sind gesperrt, wenn `virtual_desktop.readonly` gilt. Wiedergabesteuerung prüft Konflikte gegen die laufende Station (409).

```http
GET    /api/desktop/personal-radio/state
GET    /api/desktop/personal-radio/library
GET    /api/desktop/personal-radio/files
DELETE /api/desktop/personal-radio/unused
GET    /api/desktop/personal-radio/audio/{id}
POST   /api/desktop/personal-radio/heartbeat
POST   /api/desktop/personal-radio/playback
POST   /api/desktop/personal-radio/stations                     # Station anlegen (201)
PATCH  /api/desktop/personal-radio/stations/{id}                # Station speichern
DELETE /api/desktop/personal-radio/stations/{id}                # If-Match-Revision
POST   /api/desktop/personal-radio/stations/{id}/preview        # Sprachvorschau (WAV)
GET    /api/desktop/personal-radio/stations/{id}/news
POST   /api/desktop/personal-radio/stations/{id}/start          # plus pause/resume/stop/skip
GET    /api/desktop/personal-radio/stations/{id}/tracks
POST   /api/desktop/personal-radio/stations/{id}/imports
POST   /api/desktop/personal-radio/stations/{id}/upload
PATCH  /api/desktop/personal-radio/stations/{id}/tracks/{track} # favorite/blocked/weight
DELETE /api/desktop/personal-radio/stations/{id}/tracks/{track}
```

### Radio Browser API

Gelesener Proxy zur öffentlichen radio-browser.info-Stationsdatenbank für die Radio-Apps.

```http
GET /api/radio-browser/{...}
```

### RTL-SDR API

Empfangsorientiert und standardmäßig deaktiviert; `rtl_sdr.enabled` schaltet die API frei, Schreibzugriffe brauchen eine freigegebene Konfiguration.

```http
PUT    /api/desktop/rtl-sdr/config                     # Konfiguration speichern
POST   /api/desktop/rtl-sdr/setup                      # Hardware-Qualifikation
GET    /api/desktop/rtl-sdr/state
GET    /api/desktop/rtl-sdr/devices
GET    /api/desktop/rtl-sdr/receiver
GET    /api/desktop/rtl-sdr/stream
POST   /api/desktop/rtl-sdr/tune                       # plus heartbeat/stop
POST   /api/desktop/rtl-sdr/scan                       # Scan starten
DELETE /api/desktop/rtl-sdr/scan                       # Scan abbrechen
POST   /api/desktop/rtl-sdr/favorites
DELETE /api/desktop/rtl-sdr/favorites/{id}
POST   /api/desktop/rtl-sdr/recordings                 # Aufnahme starten
GET    /api/desktop/rtl-sdr/recordings/{id}
DELETE /api/desktop/rtl-sdr/recordings/{id}
GET    /api/desktop/rtl-sdr/recordings/{id}/audio      # FLAC, ?download=1
POST   /api/desktop/rtl-sdr/recordings/{id}/stop
POST   /api/desktop/rtl-sdr/recordings/{id}/transcribe # ASR erneut anstoßen (202)
POST   /api/desktop/rtl-sdr/schedules
DELETE /api/desktop/rtl-sdr/schedules/{id}
```

### Noisemaker API

Lokale Musikgenerierung (ACE-Step) hinter `music_generation.enabled`. `state` liest Werkbank und Player, `enhance` verbessert Promptfragmente, `generate` startet die Erzeugung, `tracks` verwaltet die Bibliothek.

```http
GET    /api/desktop/noisemaker/state
POST   /api/desktop/noisemaker/enhance
POST   /api/desktop/noisemaker/lyrics/check
POST   /api/desktop/noisemaker/generate
GET    /api/desktop/noisemaker/tracks
DELETE /api/desktop/noisemaker/tracks/{id}
PATCH  /api/desktop/noisemaker/tracks/{id}
```

`enhance` akzeptiert `kind` = `idea | style | lyrics | title | revise | song | variation` (`revise` nimmt `action` und optional `instruction`, `variation` nimmt `mode` und `base`), und `state` liefert `lyrics_guide`.

---

### Storymaker API

Die Storymaker-App und ihr KI-Autor. Lesen braucht `desktop:read`, Schreiben `desktop:write`, und jeder Story-Write trägt den aktuellen ETag in `If-Match` (ohne ihn antwortet die API mit 428). Die Agent-Job-Routen brauchen `storymaker.enabled` und `storymaker.agent.enabled`.

```http
GET    /api/desktop/storymaker/status                     # aktiv, Agent-Zustand, Limits, FFmpeg- und Browser-Zustand, Read-only-Flag
GET    /api/desktop/storymaker/player                     # das Player-Dokument im Browser
GET    /api/desktop/storymaker/voices                     # die Stimmen für die Sprecherin
GET    /api/desktop/storymaker/projects                   # die Projektliste
POST   /api/desktop/storymaker/projects                   # 201; legt ein Projekt an (Titel, Sprache, Format, fps)
GET    /api/desktop/storymaker/projects/{id}
DELETE /api/desktop/storymaker/projects/{id}
PUT    /api/desktop/storymaker/projects/{id}/story        # If-Match: etag; speichert das Story-Dokument
GET    /api/desktop/storymaker/projects/{id}/jobs         # die Render-, Sprech- und Musikjobs des Projekts
GET    /api/desktop/storymaker/projects/{id}/events       # SSE-Stream der Job- und Szenenereignisse
POST   /api/desktop/storymaker/projects/{id}/render       # startet den Export
POST   /api/desktop/storymaker/projects/{id}/narration    # erzeugt die Sprecherin
POST   /api/desktop/storymaker/projects/{id}/narrate      # spricht die fertigen Szenen ein
POST   /api/desktop/storymaker/projects/{id}/music        # die Hintergrundmusik
POST   /api/desktop/storymaker/projects/{id}/make-silent    # nimmt die Sprache raus und behält den Text im Bild
POST   /api/desktop/storymaker/projects/{id}/restore-speech # macht das rückgängig, solange die stille Kopie existiert
POST   /api/desktop/storymaker/projects/{id}/agent/revise  # bittet den KI-Autor um eine Überarbeitung
PUT    /api/desktop/storymaker/projects/{id}/scenes/{scene}/code     # der Quelltext einer Code-Szene, höchstens 8 KiB
GET    /api/desktop/storymaker/projects/{id}/scenes/{scene}/bundle   # das kompilierte Bundle
GET    /api/desktop/storymaker/projects/{id}/audio/{kind}/{name}     # die exportierten Audiodateien
POST   /api/desktop/storymaker/agent/jobs                  # startet einen KI-Autor-Job (Thema, Länge, Sprache)
GET    /api/desktop/storymaker/agent/model                 # die Modellwahl des Autors, der Standard und die Chat-Anbieter mit ihren Modellen
PUT    /api/desktop/storymaker/agent/model                 # speichert {provider, model} in storymaker.agent (leer = Standard); ein entfernter Anbieter fällt auf den Standard zurück
GET    /api/desktop/storymaker/jobs/{id}                   # ein Job
POST   /api/desktop/storymaker/jobs/{id}/cancel            # bricht einen laufenden Job ab
```

Ablehnungen antworten mit `{"error","code"}`: 409 `busy`, solange für das Projekt ein Render-, Sprech- oder Musikjob läuft, 404 `project_not_found`, 400 `invalid_story` mit der Liste der Probleme, 412 `precondition_failed`, wenn sich das Dokument seit dem Laden geändert hat, und 422 für eine nicht dekodierbare Story. Läuft ein Agent-Job, ist das Projekt gesperrt und Speichern, Sprechen und Export werden abgelehnt. Ein unbeaufsichtigter Job ist durch `storymaker.agent.max_daily_jobs` und die Zeichenlimits der Stimmen begrenzt. Siehe [Kapitel 34](34-storymaker.md) und das [Storymaker-Handbuch](../../storymaker.md).

---

### ECalc API

Der Elektronik-Katalog steckt im Binary, deshalb braucht die Route keinen Config-Schalter und liest weder Netzwerk noch Dateien.

```http
GET  /api/ecalc/catalog?lang=de          # der lokalisierte Katalog; eine unbekannte Sprache fällt auf Englisch zurück
```

Die Antwort enthält die Rechner, Tabellen, Bauteilcodes und Steckerbelegungen mit Einheiten, Vorgaben und Formeln. Derselbe Katalog speist die Desktop-App ECalc und das Agenten-Tool `ecalc` ([Kapitel 32](32-ecalc.md)).

---

### Chibi Sensei API

Das Chibi-Sensei-Trainingsstudio (Datensätze für kleine Sprachmodelle, ihr Training auf Kaggle und der lokale Testchat). Lesen braucht `desktop:read`, Schreiben `desktop:write`; ein Job- oder Lauf-Abbruch und `POST /runtime/stop` sind Stopp-Operationen und funktionieren auch auf einem schreibgeschützten Desktop. Die Routen brauchen `chibi_sensei.enabled`; Generieren und Bereinigen brauchen zusätzlich ein nutzbares Generator-Modell (`GET /meta` meldet `generator.available`).

```http
GET  /api/desktop/chibi-sensei/meta                              # Limits, Rezepte, Profile, Verfügbarkeit des Generators
GET  /api/desktop/chibi-sensei/projects                          # und POST; ein Projekt: GET/PATCH (If-Match) .../projects/{id}
GET  /api/desktop/chibi-sensei/projects/{id}/rows                # Zeilen seitenweise und gefiltert; POST fügt hinzu, PUT .../rows/{rowId} ändert (If-Match)
POST /api/desktop/chibi-sensei/projects/{id}/imports             # 202 Job; .../imports/preview liest die ersten Zeilen
POST /api/desktop/chibi-sensei/projects/{id}/exports             # 202 Job; kanonisches JSONL in den Workspace
POST /api/desktop/chibi-sensei/projects/{id}/generate            # 202 Job; LLM-Zeilengenerierung in einzelnen Aufrufen
POST /api/desktop/chibi-sensei/projects/{id}/clean               # 202 Job; LLM-Prüfung von höchstens 500 Zeilen
GET  /api/desktop/chibi-sensei/jobs/{jobId}/suggestions          # die Prüfliste eines Bereinigungs-Jobs
POST /api/desktop/chibi-sensei/jobs/{jobId}/apply                # {"accept":"all"} (nur Korrekturen) oder {"accept":[Zeilen-IDs]}
GET  /api/desktop/chibi-sensei/projects/{id}/events              # Server-Sent Events: job, rows, checks, run, metric, stage
GET  /api/desktop/chibi-sensei/projects/{id}/preflight?preset=   # Voraussetzungen fürs Training; fix.flags nennt, was ein Admin einschalten kann
POST /api/desktop/chibi-sensei/preflight/enable                   # nur Admin; {"flags":[...]} schaltet Kaggle-Einstellungen per Name ein
POST /api/desktop/chibi-sensei/consents                           # 201; {"profile_id"} speichert die Zustimmung zur Lizenz des Basismodells
POST /api/desktop/chibi-sensei/projects/{id}/runs/prepare         # {"preset"}; Daten für die Bestätigung und ein Plan-Token (15 Minuten)
POST /api/desktop/chibi-sensei/projects/{id}/runs                 # 202; {"plan_token"} startet den Kaggle-Lauf; GET listet die Läufe
GET  /api/desktop/chibi-sensei/runs/{runId}                       # ein Lauf; .../metrics, .../events, .../artifacts, .../report, .../log
GET  /api/desktop/chibi-sensei/runs/{runId}/artifacts/{aid}/file  # die Datei als Download (Range möglich)
POST /api/desktop/chibi-sensei/runs/{runId}/cancel                # Stopp-Operation, auch auf einem schreibgeschützten Desktop
POST /api/desktop/chibi-sensei/runs/{runId}/delete                # 204; nur beendete Läufe; lokale Dateien und Zeilen, nicht Kaggle
GET  /api/desktop/chibi-sensei/runtime                            # lokaler Testchat: Zustand, Backend, Modelle, Limits
POST /api/desktop/chibi-sensei/runtime/install                    # nur Admin; 202 startet den einmaligen llama.cpp-Download
POST /api/desktop/chibi-sensei/runtime/stop                       # stoppt alle Testmodelle; auch auf einem schreibgeschützten Desktop
POST /api/desktop/chibi-sensei/runtime/chat                       # Antwort als Stream von einem oder zwei Modellen
GET  /api/desktop/chibi-sensei/runs/{runId}/test                  # Daten des Schritts Test: Bericht, Modelldateien, Chat-Standards
GET  /api/desktop/chibi-sensei/runs/{runId}/samples               # Auswertungsbeispiele, seitenweise
POST /api/desktop/chibi-sensei/runs/{runId}/report/seen           # 204; markiert den Berichtsschein als gesehen
```

Fehler sind flache Dokumente `{"error","code","message"}`. Generieren und Bereinigen antworten mit 503 `provider_unavailable`, 429 `budget_exceeded` und 429 `generator_daily_limit`; ein zweiter Job derselben Art im Projekt antwortet mit 409 `job_active`. Es laufen höchstens zwei Generierungs- oder Bereinigungsjobs gleichzeitig über alle Projekte; weitere bleiben `queued`. Ein Job, dem die Zeit ausgeht, endet `failed` mit dem `error_code` `timeout`; einer, der beim Hinzufügen von Zeilen den Speicher voll findet, endet `failed` mit `storage_full` (die bereits hinzugefügten Zeilen bleiben). Der Ereignisstrom erlaubt 16 Ströme je Projekt und 64 insgesamt; ein weiterer antwortet mit 429 `too_many_streams` (die Oberfläche fragt dann zyklisch ab). Die vollständige Routenliste, das Datenmodell und die Limits stehen im [Chibi-Sensei-Handbuch](../../chibi-sensei.md); die Einstellungen in der [Konfiguration](../../configuration.md#chibi_sensei).

Das Training antwortet mit 409 `preflight_failed`, `run_active` oder `license_consent_required` samt `missing` (die IDs der fehlenden Voraussetzungen), mit 409 `plan_expired`, wenn das Plan-Token unbekannt, schon benutzt oder älter als 15 Minuten ist oder sich der Plan geändert hat, mit 409 `run_not_terminal`, 404 `run_not_found` und `artifact_not_found` sowie 403 `admin_required`. Die POST-Routen des Trainings verlangen von Browsern einen passenden `Origin`-Header (`csrf_check_failed`).

Die Routen für Installation, Stopp, Chat und `report/seen` brauchen `desktop:write`; aus dem Browser brauchen die POSTs zusätzlich einen passenden `Origin`-Header. Auf einem schreibgeschützten Desktop antworten Installation, Chat und Bericht mit 403 `desktop_readonly`; der Stopp funktioniert weiterhin.

`GET /runtime`, `POST /runtime/install` und `POST /runtime/stop` antworten mit `{"runtime": …}` und enthalten `state` (`disabled`, `unsupported`, `not_installed`, `installing`, `ready` oder `failed`), `admin`, `build` (das festgeschriebene llama.cpp-Release, `b9994`), `backend` (`requested`, `selected`, `fallback`), `download` (`bytes`, `done_bytes`, `host`, `error_code`: `download_failed`, `checksum_mismatch`, `disk_full` oder leer), `instances` (`key`, `run_id`, `kind` `tuned` oder `base`, `state` `starting`, `ready`, `busy` oder `stopping`, `backend`, `gpu_verified`, `idle_s`, `started`), `limits` (`max_instances`, `idle_minutes`, `context_size`) und `notice_code` (`gpu_fallback` oder leer). `POST /runtime/install` ist nur für Administratoren (403 `admin_required`). Die Route startet den einmaligen Download im Hintergrund und antwortet sofort mit 202; solange `state` `installing` ist, fragt man `GET /runtime` etwa einmal pro Sekunde ab. Ein zweiter Aufruf während des Downloads liefert dieselbe Antwort, eine schon installierte Laufzeit antwortet mit 202 und `state` `ready`. 503 `runtime_unavailable` heißt, dass die Laufzeit abgeschaltet ist oder die Plattform kein Build hat. `POST /runtime/stop` stoppt alle Testmodelle.

`POST /runtime/chat` streamt die Antwort von einem oder zwei Modellen. Der Body ist `{"run_id", "targets", "sampling"}`. Jedes Ziel ist `{"kind": "tuned" | "base", "messages": [...]}`, jede Art höchstens einmal. Eine Unterhaltung besteht aus einer optionalen führenden `system`-Nachricht, dann `user`- und `assistant`-Nachrichten im Wechsel, am Ende `user`; höchstens 20 Nachrichten des Nutzers, 64 Nachrichten und 16.000 Zeichen (nach Unicode-Codepunkten gezählt). `sampling` ist optional: `temperature` (0 bis 2), `top_p` (über 0 bis 1), `top_k` (0 bis 200), `max_tokens` (1 bis 1024) und `seed` (0 oder mehr); ein fehlendes Feld nimmt den Wert des Profils. Ein unbekanntes Feld ergibt 400 `invalid_request`. Vor dem Stream sind Fehler JSON-Antworten: 422 `validation_failed` (Meldungsschlüssel `chibi_sensei.chat.invalid`), 404 `run_not_found`, 409 `run_not_succeeded`, 422 `profile_unknown`, 404 `model_missing` (die Meldung nennt die Art), 409 `runtime_not_installed`, 503 `runtime_unavailable` und 409 `runtime_busy` (mehr als vier Chat-Anfragen laufen gleichzeitig, eine Installation läuft oder beide Modellplätze sind von anderen Modellen belegt). Sonst ist die Antwort `text/event-stream` (`Cache-Control: no-store`) mit den Ereignissen `status` (`{"target","state"}`: erst `loading`, dann `generating`), `delta` (`{"target","text"}`: nur der Antworttext; Begründungsfelder werden verworfen, und der Text ist nicht vertrauenswürdig, also als reiner Text anzeigen), `done` (`{"target","finish_reason","prompt_tokens","completion_tokens","ms","tok_s","backend"}`; `finish_reason` ist `stop` oder `length`), `error` (`{"target","code","message"}`; `code` ist `start_failed`, `generation_failed`, `context_exceeded`, `runtime_busy` oder `cancelled`; die Meldung ist ein fester englischer Text) und `end` (`{}`). Jedes Ziel endet mit genau einem `done` oder `error`, `end` schließt den Stream. Alle 15 Sekunden kommt ein `: ping`-Kommentar; wird die Verbindung geschlossen, stoppen beide Antworten.

`GET /runs/{runId}/test` liefert, was der Schritt Test vor dem ersten Chat zeigt: `run`, `report` (oder `null`), `report_seen`, `samples_total`, `models` (`tuned` und `base`, je mit `available`, `bytes` und `reason`: leer, `missing`, `skipped`, wenn kein Basismodell da ist, oder `invalid`, wenn die Kopfprüfung scheitert) sowie `chat` (`system_role`, das `sampling` und `max_tokens` des Profils). Modellschlüssel und Dateipfade verlassen den Server nie. Ein Lauf, der nicht erfolgreich war, antwortet mit 409 `run_not_succeeded`.

`GET /runs/{runId}/samples` liefert eine Seite der Auswertungsbeispiele: `samples` (je mit `index`, `prompt_messages` oder `prompt_text`, `expected`, `base_output`, `tuned_output`, `base_ms`, `tuned_ms`, `truncated`, `base_match` und `tuned_match`; die Trefferfelder sind ohne Trefferregel `null`), `total` (nach dem Filter), `offset` und `limit`. Abfrage: `offset` (0 oder mehr, Standard 0), `limit` (1 bis 50, Standard 20) und `filter` (`all`, `different` für Antworten, die sich nach der Normalisierung unterscheiden, oder `wrong` für Antworten des trainierten Modells, die nicht stimmen). Keine Zahl ergibt 400 `invalid_request`; ein Wert außerhalb des Bereichs oder ein unbekannter Filter 422 `validation_failed`; `samples_missing` (404) heißt, dass der Lauf keine Beispieldatei hat.

`POST /runs/{runId}/report/seen` markiert den Berichtsschein eines erfolgreichen Laufs als gesehen (204; ein zweiter Aufruf ändert nichts; 409 `run_not_succeeded` für andere Läufe). Läufe tragen `report_seen` und `smoke` (`null` oder `state` `ok`, `failed` oder `skipped`, `code`, `ms` und `text` mit höchstens 200 Zeichen): ein kurzer Test des trainierten Modells nach dem Training. Ein fehlgeschlagener Test setzt die Warnung `smoke_failed`, wenn keine andere Warnung gesetzt ist; der Lauf bleibt erfolgreich. `GET /meta` ergänzt `runtime` (`enabled`, `backend`, `build`) und `chat` (`max_targets` 2, `max_turns` 20, `max_chars` 16000, `max_tokens_cap` 1024); jedes Profil bekommt `sampling` (`temperature`, `top_p`, `top_k`, `repeat_penalty`, `presence_penalty`) und `max_new_tokens` (`assistant`, `specialist`).

---

### Kaggle API

Kaggle und seine Notebook-IDE teilen sich einen Dispatcher unterhalb von `/api/kaggle/`. Die Operation ist das letzte Pfadsegment, die Parameter stehen im Body. Zugangsdaten brauchen den Admin-Scope, die übrigen Operationen `desktop:read` oder `desktop:write`, und jeder Schreibzugriff außerhalb des Browsers braucht ein Bearer-Token. Die einzelnen Schalter von `kaggle` (`allow_download`, `allow_create`, `allow_update`, `allow_publish`, `allow_delete`, `allow_submit`, `allow_remote_execute`, `allow_gpu`, `allow_tpu`, `allow_internet`) entscheiden, was der Agent darf.

```http
GET    /api/kaggle/status                 # Zustand von Workspace, Notebooks und Konto
GET    /api/kaggle/quotas                 # das restliche GPU-, TPU- und Session-Kontingent
POST   /api/kaggle/test                   # prüft die Zugangsdaten
GET    /api/kaggle/projects               # die Projekte des Workspace
POST   /api/kaggle/operations             # die Katalog-Operationen (Datensätze, Modelle, Wettbewerbe, Foren)
POST   /api/kaggle/runtime                # die lokale Laufzeit und ihre zustandsbehafteten Jupyter-Notebooks
POST   /api/kaggle/jobs                   # startet einen Job
GET    /api/kaggle/jobs                   # die laufenden und fertigen Jobs
POST   /api/kaggle/jobs/{id}/cancel       # bricht einen Job ab
POST   /api/kaggle/jobs/{id}/resolve-unknown  # klärt ein unbekanntes Ergebnis auf
GET    /api/kaggle/events                 # SSE-Stream der Job-Ereignisse
POST   /api/kaggle/credentials            # nur für Admins; legt das Konto im Vault ab
```

Siehe [Kaggle](../../kaggle.md) für Einrichtung, Berechtigungen und den Unterschied zwischen lokalem Python und einem Kaggle-Lauf.

---

## Geräte & Messenger

Geräteregister, Smart-Home-Hardware, Sprach- und Messenger-Kanäle.

### Geräte API (Device Registry)

#### Geräte auflisten
```http
GET /api/devices
```

**Antwort:**
```json
{
  "devices": []
}
```

#### Gerät erstellen
```http
POST /api/devices
Content-Type: application/json

{
  "hostname": "server1",
  "device_type": "server",
  "ip_address": "192.168.1.10",
  "ssh_port": 22,
  "ssh_user": "root",
  "tags": ["produktion", "web"]
}
```

**Antwort:**
```json
{
  "id": "dev-123",
  "success": true
}
```

#### Gerät abrufen
```http
GET /api/devices/{id}
```

#### Gerät aktualisieren
```http
PUT /api/devices/{id}
Content-Type: application/json

{
  "tags": ["neu", "aktualisiert"]
}
```

#### Gerät löschen
```http
DELETE /api/devices/{id}
```

#### MAC Lookup
```http
GET /api/tools/mac_lookup?mac=aa:bb:cc:dd:ee:ff
```

### 3D Printer API

#### Verbindung testen
```http
POST /api/3d-printers/test
```

#### Kamera-Snapshot / Stream
```http
GET /api/3d-printers/{printer_id}/camera/snapshot
GET /api/3d-printers/{printer_id}/camera/stream
```

#### Druckerstatus
```http
GET /api/3d-printers/status?printer_id=
```

Liefert den Status des Druckers ohne die vollständige Liste.

**Test-Antwort-Beispiel:**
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

Nur Linux/BlueZ, nur Admin. `readonly` und `allow_playback` schränken den Agenten ein, nicht Admins. `devices/action` akzeptiert `wait: false` (antwortet 202) und `interactive: true`. Wiedergabe nur Workspace-Dateien oder Media-Registry, keine URLs.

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

Admin-Setup, Viewer nur mit `go2rtc.view`. Quellen und das interne Passwort bleiben im Vault. Der Viewer-Proxy strippt Caller-Cookies.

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

Stream-Mutationen und ONVIF-Discovery sind Admin-POST/PUT. Ein HTTP 202 heißt: gewünschter Zustand ist gespeichert, die Runtime holt nach. Details: [go2rtc](../../go2rtc.md).

#### Lifecycle, Quellen und Einrichtung

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `POST` | `/api/go2rtc/start` | Admin | Startet die verwaltete go2rtc-Runtime |
| `POST` | `/api/go2rtc/stop` | Admin | Stoppt die verwaltete go2rtc-Runtime |
| `POST` | `/api/go2rtc/restart` | Admin | Startet die Runtime neu |
| `GET` | `/api/go2rtc/source-types` | Admin | Listet die unterstützten Quellentypen |
| `POST` | `/api/go2rtc/discovery` | Admin | Startet eine ONVIF-Discovery |
| `POST` | `/api/go2rtc/discovery/profiles` | Admin | Übernimmt ein Discovery-Profil (`{"candidate_id", "address", "username", "password"}`) |
| `POST` | `/api/go2rtc/setup/enable` | Admin | Schaltet die go2rtc-Einrichtung frei |
| `POST` | `/api/go2rtc/diagnostics/` | Admin | Lädt die Diagnosedaten der Runtime |
| `POST` | `/api/go2rtc/hardware/test` | Admin | Prüft die Hardware (Kamera, Mikrofon) |
| `POST` | `/api/go2rtc/tuya/discover` | Admin | Sucht Tuya-Geräte im Netzwerk |
| `POST` | `/api/go2rtc/tuya/test` | Admin | Prüft die Tuya-Zugangsdaten |
| `GET` | `/api/go2rtc/tuya/accounts` | Admin | Listet die Tuya-Konten |
| `POST` | `/api/go2rtc/tuya/accounts` | Admin | Legt ein Tuya-Konto an |
| `PATCH` | `/api/go2rtc/tuya/accounts/{id}` | Admin | Ändert ein Tuya-Konto |
| `DELETE` | `/api/go2rtc/tuya/accounts/{id}` | Admin | Entfernt ein Tuya-Konto |

#### Streams, Snapshot und Talk

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/go2rtc/streams` | Sitzung + `go2rtc.view` | Listet die Streams |
| `POST` | `/api/go2rtc/streams` | Admin | Legt einen Stream an |
| `PATCH` | `/api/go2rtc/streams/{id}` | Admin | Ändert einen Stream (`{"name", "enabled", "source", "detection"}`) |
| `DELETE` | `/api/go2rtc/streams/{id}` | Admin | Entfernt einen Stream |
| `GET` | `/api/go2rtc/app/state` | Sitzung + `go2rtc.view` | Zustand der go2rtc-App |
| `POST` | `/api/go2rtc/snapshot` | Sitzung + `go2rtc.view` | Erzeugt einen Snapshot (`{"stream_id", "width", "height", "rotate", "cache_seconds", "store"}`) |
| `GET` | `/api/go2rtc/proxy/` | Sitzung + `go2rtc.view` | Proxy auf die go2rtc-Oberfläche |
| `POST` | `/api/go2rtc/talk/{camera_id}` | Admin | Startet eine Talk-Sitzung und liefert `session` und `ws_url` |
| `GET` | `/api/go2rtc/talk/{camera_id}/ws?session=` | Admin | WebSocket der Talk-Sitzung |
| `DELETE` | `/api/go2rtc/talk/{camera_id}?session=` | Admin | Beendet die Talk-Sitzung |

Lesende Zugriffe der Personenerkennung brauchen `go2rtc.view`; Scharfschaltung, Einstellungen, Test, Retry und das Löschen von Ereignissen brauchen einen Administrator und einen Same-Origin-Request (403 `forbidden`). Fehler kommen als `{"error","code"}`, z. B. `detection_unavailable` (503), `detection_disabled` (409, von `arm` und `test` bei ausgeschalteter Erkennung), `detector_not_ready` (409), `frame_unavailable` (502) und `event_not_found` (404). Listen sind immer Arrays, Zeiten UTC im RFC-3339-Format mit Millisekunden, und die IDs von Ereignissen, Frames und Arm-Log sind fortlaufende SQLite-Zeilen-IDs (`INTEGER PRIMARY KEY AUTOINCREMENT`), keine Unix-Millisekunden. `state?since=0` liefert einen Schnappschuss, ein höherer Cursor die späteren Änderungen; Löschungen hinterlassen im Feed keine Spur. Das `detection`-Objekt einer Kamera in `PATCH /api/go2rtc/streams/{id}` wird schlüsselweise zusammengeführt; `PUT settings` ersetzt den ganzen globalen Block. Details: [Personenerkennung](../../go2rtc.md#person-detection).

### TrueNAS API

Schnittstelle zu einem TrueNAS-System. Die Routen sind nur registriert, wenn
`truenas.enabled` gesetzt ist; sie brauchen eine Sitzung. Lese- und Schreibrouten
trennen die Pfade über einen abschließenden Schrägstrich.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/truenas/status` | Sitzung | Übersicht über den TrueNAS-Zustand |
| `GET` | `/api/truenas/health` | Sitzung | Gesundheitszustand des Systems |
| `GET` | `/api/truenas/pools` | Sitzung | Listet die Pools |
| `POST` | `/api/truenas/pools/{id}/scrub` | Sitzung | Startet einen Pool-Scrub |
| `GET` | `/api/truenas/datasets` | Sitzung | Listet die Datasets (`?pool=`) |
| `POST` | `/api/truenas/datasets` | Sitzung | Legt ein Dataset an (`{"name", "compression", "quota_gb"}`) |
| `DELETE` | `/api/truenas/datasets/{name}` | Sitzung | Löscht ein Dataset (`?recursive=true`) |
| `GET` | `/api/truenas/snapshots` | Sitzung | Listet die Snapshots (`?dataset=`) |
| `POST` | `/api/truenas/snapshots` | Sitzung | Erstellt einen Snapshot (`{"dataset", "name", "recursive", "retention_days"}`) |
| `POST` | `/api/truenas/snapshots/{name}/rollback` | Sitzung | Setzt einen Snapshot zurück (`{"force"}`) |
| `DELETE` | `/api/truenas/snapshots/{name}` | Sitzung | Löscht einen Snapshot |
| `GET` | `/api/truenas/shares/smb` | Sitzung | Listet die SMB-Freigaben |
| `POST` | `/api/truenas/shares/smb` | Sitzung | Legt eine SMB-Freigabe an (`{"name", "path", "guest_ok", "timemachine"}`) |
| `DELETE` | `/api/truenas/shares/smb/{name}` | Sitzung | Löscht eine SMB-Freigabe |
| `GET` | `/api/truenas/shares/nfs` | Sitzung | Listet die NFS-Freigaben |
| `POST` | `/api/truenas/shares/nfs` | Sitzung | Legt eine NFS-Freigabe an |
| `DELETE` | `/api/truenas/shares/nfs/{name}` | Sitzung | Löscht eine NFS-Freigabe |

Schreibende Routen antworten mit `503`, wenn die Integration abgeschaltet ist, mit
`403` im Nur-Lesen-Modus und bei zerstörenden Aktionen ohne `truenas.allow_destructive`.

### Cheap Yellow Display API

Geräte-Endpunkte für das ESP32-Glas. Token nicht loggen. Config-Tests und Firmware-Provision sind Admin.

```http
GET /api/cyd/status
POST /api/cyd/test
GET /api/cyd/snapshot
POST /api/cyd/heartbeat
POST /api/cyd/ack
GET /api/cyd/ws
GET /api/cyd/persona
```

`GET /api/cyd/persona` liefert das aktive Persona-Portrait als Little-Endian-RGB565, 72×72. Das ist dieselbe Datei `/img/personas/<key>.png`, die AgoDesk als `avatar_image_url` erhält.

### MeshCore API

Alle MeshCore-Endpunkte sind administrator-geschützt.

```http
GET  /api/meshcore/status
GET  /api/meshcore/devices
GET  /api/meshcore/contacts
GET  /api/meshcore/channels
GET  /api/meshcore/messages          # neueste 100 Einträge; limit<=100, offset
POST /api/meshcore/scan
POST /api/meshcore/pair
POST /api/meshcore/test
POST /api/meshcore/recheck
GET  /api/meshcore/messenger/bootstrap
GET  /api/meshcore/messenger/conversations
GET  /api/meshcore/messenger/messages      # exklusiver before-Cursor, max. 50/Seite
POST /api/meshcore/messenger/send
POST /api/meshcore/messenger/conversation
POST /api/meshcore/messenger/reveal
POST /api/meshcore/messenger/invitation
POST /api/meshcore/messenger/manage
POST /api/meshcore/messenger/settings
```

Kanalschlüssel, BLE-PINs und geschützte Nachrichtentexte erscheinen in keiner
API-Antwort; `reveal` gibt bereinigten Klartext nur nach ausdrücklicher
Administratoren-Anfrage frei. Verbindungs- und Prüfprobleme erscheinen im
Operational-Issue-Lebenszyklus.

### Native SIP API

Die administrativen SIP-Endpunkte decken Account-Konfiguration, Provider-Presets,
Tests, Registrierungsstatus, Anrufe, Browser-Telefon-Status und Agent-Routing ab.

```http
GET    /api/sip/config
PUT    /api/sip/config
DELETE /api/sip/config
GET    /api/sip/providers
POST   /api/sip/setup
POST   /api/sip/test
GET    /api/sip/status
GET    /api/sip/calls
POST   /api/sip/calls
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

Die Browser-Media-Sessions sind Same-Origin-geschützt und auf das
authentifizierte Virtual-Desktop-Telefon begrenzt. SIP-Passwörter, RTP, rohe
Header und Provider-Credentials werden von diesen APIs nie zurückgegeben.

`GET /api/sip/calls` listet die Anrufe; `limit` begrenzt die Liste. `POST /api/sip/calls` wählt einen Anruf: der Body ist `{"target", "media_mode", "browser_session_id"}`, `media_mode` ist `agent` (Standard) oder `browser`. Die Anfrage muss Same-Origin sein.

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

Konfigurationsänderungen werden atomar über YAML und die Vault-Einträge pro
Profil ausgeführt. Session- und Action-Routen erzwingen Same-Origin,
Lease-Ownership und begrenzte Request-Größen. Action-Antworten werden als SSE gestreamt.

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

Der Status ist authentifiziert und bereinigt; Capability, Katalog, Vorschläge,
Stack und Deployment-Mutationen benötigen Administratorrechte. Stack-Updates
akzeptieren die aktive Kombination `{asr_id, tts_id, voice}` und werden während
einer Speech-Operation oder eines SIP-Anrufs abgelehnt.

### AgentMail API

#### Status abrufen
```http
GET /api/agentmail/status
```

**Antwort:**
```json
{
  "enabled": true,
  "inbox_id": "inbox_123",
  "address": "aurago@agentmail.io",
  "unread_count": 3
}
```

#### Verbindung testen
```http
POST /api/agentmail/test
```

**Antwort:**
```json
{
  "success": true,
  "message": "Connection successful"
}
```

### Notification API

#### Benachrichtigungen
```http
GET /notifications
POST /notifications/read
```

### Push API (PWA)

#### VAPID Public Key
```http
GET /api/push/vapid-pubkey
```

#### Push abonnieren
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

#### Push abbestellen
```http
POST /api/push/unsubscribe
```

#### Push-Status
```http
GET /api/push/status
```

### MQTT API

```http
GET  /api/mqtt/status
GET  /api/mqtt/messages?topic=
POST /api/mqtt/test
```

`GET /api/mqtt/messages` liest die zuletzt empfangenen Nachrichten eines Themas.
`POST /api/mqtt/test` prüft die Broker-Verbindung.

### here.now API

Status und Account-Katalog. Publish-Mutationen bleiben im Homepage-/here.now-Vertrag, siehe [Kapitel 8](08-integrations.md#herenow-integration).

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

Diese Endpunkte für Administratoren liefern bereinigte Account-Kataloge und
Verbindungsstatus. Aufgabenerstellung, Warten, Nachrichten und kontrollierte
Dateiübertragung laufen über das richtliniengeschützte native `manus`-Tool,
nicht über eine unbeschränkte REST-Oberfläche.

### OmniRoute API

```http
GET  /api/omniroute/status
POST /api/omniroute/test
POST /api/omniroute/start
POST /api/omniroute/stop
```

Die Lifecycle-Endpunkte steuern nur den konfigurierten AuraGo-Sidecar oder
testen den externen Endpoint. Secrets und Provider-Credentials bleiben im Vault.

---

## Konfiguration & Sicherheit

Config, Vault, Tokens, Credentials und setup-nahe Endpunkte.

### Config API

#### Konfiguration abrufen
```http
GET /api/config
```

#### Konfiguration aktualisieren
```http
PUT /api/config
Content-Type: application/json

{
  "server": {
    "host": "0.0.0.0",
    "port": 8088
  }
}
```

**Antwort:**
```json
{
  "success": true,
  "restart_required": false
}
```

#### Konfigurations-Schema
```http
GET /api/config/schema
```

#### UI-Sprache ändern
```http
POST /api/ui-language
Content-Type: application/json

{
  "language": "en"
}
```

### Config Rules API

Task Rules sind editierbare Markdown-Leitplanken unter `prompts/rules/<id>/rule.md`. Alle Endpunkte benötigen Admin-Zugriff.

#### Regeln auflisten
```http
GET /api/config/rules
```

Gibt den Aktivstatus, Regel-Metadaten und Kandidaten für Tools/Workflows im Regeleditor zurück.

#### Regel erstellen
```http
POST /api/config/rules
Content-Type: application/json

{
  "id": "homepage",
  "title": "Homepage-Regeln",
  "enabled": true,
  "priority": 50,
  "tools": ["homepage"],
  "workflows": ["website"],
  "keywords": ["landing page"],
  "body": "Markdown-Regeltext",
  "design": "Optionaler DESIGN.md-Inhalt"
}
```

#### Regel abrufen / aktualisieren / löschen
```http
GET /api/config/rules/{id}
PUT /api/config/rules/{id}
DELETE /api/config/rules/{id}
```

#### Eingebaute Regel wiederherstellen
```http
POST /api/config/rules/{id}/restore
```

Entfernt den Disk-Override, sodass wieder die eingebettete Regel verwendet wird.

### Vault API

#### Vault-Status
```http
GET /api/vault/status
```

**Antwort:**
```json
{
  "initialized": true,
  "secret_count": 12
}
```

#### Secrets auflisten
```http
GET /api/vault/secrets
```

Listet nur die Schlüssel, nie die Werte. Mit `?filter=user` bleiben interne und
systemverwaltete Secrets ausgeblendet.

#### Secret schreiben
```http
POST /api/vault/secrets
Content-Type: application/json

{
  "key": "mein_geheimnis",
  "value": "wert"
}
```

#### Secret löschen
```http
DELETE /api/vault/secrets?key=secret_name
```

Alle drei Routen sind nur für Administratoren. Der Legacy-Pfad bleibt gültig, ist
aber nicht der kanonische Weg:

```http
DELETE /api/vault?key=secret_name
```

### Credentials API

#### Credentials auflisten
```http
GET /api/credentials
```

#### Python-zugängliche Credentials
```http
GET /api/credentials/python-accessible
```

#### Credential erstellen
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

#### Credential aktualisieren/löschen
```http
PUT /api/credentials/{id}
DELETE /api/credentials/{id}
```

### Token API

#### Tokens auflisten
```http
GET /api/tokens
```

#### Token erstellen
```http
POST /api/tokens
Content-Type: application/json

{
  "name": "API-Zugriff",
  "scopes": ["desktop:read"]
}
```

`scopes` ist standardmäßig `["webhook"]`. Erlaubt sind `admin`, `webhook`, `cyd`, `go2rtc.view`, `desktop:read`, `desktop:write`, `desktop:admin`, `desktop:remote`, `desktop:remote:device:<id>` und `desktop:remote:tag:<tag>`; unbekannte Scopes werden mit 400 abgelehnt, und `cyd` (der kurze Code für das Display-Glas) gilt nur für das Gerät und muss der einzige Scope des Tokens sein.

**Antwort** (`201 Created`):
```json
{
  "token": "aura_<32 Hex-Zeichen>",
  "meta": {
    "id": "7e9df65a-9677-482d-a0ab-5588a3ba8069",
    "name": "API-Zugriff",
    "prefix": "aura_3f2...",
    "scopes": ["desktop:read"],
    "created_at": "2026-10-06T06:35:08Z",
    "enabled": true
  }
}
```

`token` wird nur einmal angezeigt. `meta.expires_at` erscheint, wenn `expires_at` gesetzt wurde. Ein `cyd`-Code liefert zusätzlich `display` (die neun Zeichen als `XXX XXX XXX`) und `prefix` (`"aura_"`); sein `meta.prefix` ist `aura_...`.

#### Token verwalten
```http
PUT /api/tokens/{id}
DELETE /api/tokens/{id}
```

### Security API

#### Sicherheits-Status
```http
GET /api/security/status
```

#### Sicherheitshinweise
```http
GET /api/security/hints
```

#### Auto-Hardening
```http
POST /api/security/harden
```

### Personality API

#### Persönlichkeiten auflisten
```http
GET /api/personalities
```

#### Persönlichkeit aktualisieren
```http
POST /api/personality
Content-Type: application/json

{
  "core_personality": "tech"
}
```

**Antwort:**
```json
{
  "success": true
}
```

#### Persönlichkeits-Status
```http
GET /api/personality/state
```

#### Persönlichkeits-Feedback
```http
POST /api/personality/feedback
Content-Type: application/json

{
  "mood": "happy",
  "trigger": "positive_interaction"
}
```

#### Persönlichkeits-Dateien
```http
GET /api/config/personality-files
POST /api/config/personality-files
DELETE /api/config/personality-files
```

#### Charakter-Notizen und Dynamik
```http
GET    /api/personality/character-notes
POST   /api/personality/character-notes
DELETE /api/personality/character-notes?id=
POST   /api/personality/dynamics/reset
```

`GET` listet die Charakter-Notizen. `POST` legt eine Notiz an oder ändert sie
(`{"id", "label", "visible", "protected", "action"}`). `DELETE` entfernt eine Notiz
über die ID im Query-Parameter. `POST /api/personality/dynamics/reset` setzt die
Stimmungsdynamik zurück.

#### Legacy-Einträge
```http
GET  /api/personality/legacy
POST /api/personality/legacy/review
```

Beide Routen sind nur für Administratoren. `GET` listet die alten Persönlichkeits-
einträge seitenweise (`?after=`, `?limit=`). `POST /api/personality/legacy/review`
entscheidet einen Eintrag (`{"id", "fingerprint", "action"}`).

### Budget API

#### Budget-Status
```http
GET /api/budget
```

**Antwort:**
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

#### Übersetzungen
```http
GET /api/i18n?lang=de
```

### Drittanbieter-Integrationen API

Status- und Prüfrouten der angebundenen Fremdsysteme. Die Prüfrouten testen die
Konfiguration, sie speichern nichts.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/adguard/status` | Sitzung | AdGuard-Status |
| `POST` | `/api/adguard/test` | Sitzung | Prüft die AdGuard-Verbindung |
| `GET` | `/api/ai-gateway/status` | Sitzung | Status des AI-Gateways (`?provider_id=`) |
| `POST` | `/api/ai-gateway/test` | Sitzung | Prüft einen Provider des AI-Gateways |
| `POST` | `/api/ansible/generate-token` | Sitzung | Erzeugt ein Ansible-Token |
| `POST` | `/api/ansible/test` | Admin | Prüft die Ansible-Verbindung |
| `GET` | `/api/assets/status` | Admin | Status der Asset-Verwaltung |
| `POST` | `/api/assets/install` | Admin | Installiert ein Asset |
| `POST` | `/api/assets/restart` | Admin | Startet die Asset-Verwaltung neu |
| `POST` | `/api/chromecast/discover` | Admin | Sucht Chromecast-Geräte |
| `POST` | `/api/chromecast/test` | Admin | Prüft ein Chromecast-Gerät (`{"device_id"}`) |
| `POST` | `/api/discord/test` | Admin | Prüft die Discord-Verbindung |
| `POST` | `/api/email-accounts/test` | Sitzung | Prüft ein E-Mail-Konto |
| `POST` | `/api/frigate/test` | Admin | Prüft die Frigate-Verbindung |
| `GET` | `/api/fritzbox/status` | Sitzung | Fritz!Box-Status (`?check=`) |
| `POST` | `/api/fritzbox/test` | Sitzung | Prüft die Fritz!Box-Verbindung |
| `GET` | `/api/grafana/status` | Sitzung | Grafana-Status |
| `POST` | `/api/grafana/test` | Sitzung | Prüft die Grafana-Verbindung |
| `GET` | `/api/huggingface/status` | Sitzung | Status von Hugging Face |
| `GET` | `/api/huggingface/jobs` | Sitzung | Listet die Hugging-Face-Jobs (`?limit=`) |
| `POST` | `/api/huggingface/test` | Sitzung | Prüft die Hugging-Face-Zugangsdaten |
| `GET` | `/api/jellyfin/status` | Sitzung | Jellyfin-Status |
| `POST` | `/api/jellyfin/test` | Admin | Prüft die Jellyfin-Verbindung |
| `GET` | `/api/koofr/status` | Sitzung | Koofr-Status |
| `POST` | `/api/koofr/test` | Sitzung | Prüft die Koofr-Verbindung |
| `POST` | `/api/ldap/test` | Sitzung | Prüft die LDAP-Verbindung |
| `POST` | `/api/media-conversion/test` | Admin | Prüft die Medienkonvertierung (`{"media_conversion"}`) |
| `POST` | `/api/meshcentral/test` | Admin | Prüft die MeshCentral-Verbindung |
| `GET` | `/api/mirage/status` | Sitzung | Mirage-Status |
| `GET` | `/api/netlify/status` | Sitzung | Netlify-Status |
| `POST` | `/api/netlify/test-connection` | Sitzung | Prüft die Netlify-Verbindung |
| `GET` | `/api/obsidian/status` | Sitzung | Obsidian-Status |
| `POST` | `/api/obsidian/test` | Admin | Prüft die Obsidian-Verbindung |
| `POST` | `/api/paperless/test` | Sitzung | Prüft die Paperless-Verbindung |
| `GET` | `/api/piper/status` | Sitzung | Piper-Status |
| `GET` | `/api/piper/voices` | Sitzung | Listet die Piper-Stimmen |
| `POST` | `/api/proxmox/test` | Admin | Prüft die Proxmox-Verbindung |
| `POST` | `/api/s3/test` | Admin | Prüft die S3-Verbindung |
| `GET` | `/api/supertonic/status` | Sitzung | Supertonic-Status |
| `GET` | `/api/supertonic/styles` | Sitzung | Listet die Supertonic-Stile |
| `GET` | `/api/tailscale/status` | Sitzung | Tailscale-Status |
| `POST` | `/api/tailscale/test` | Sitzung | Prüft die Tailscale-Verbindung |
| `GET` | `/api/telegram/status` | Sitzung | Telegram-Status |
| `POST` | `/api/telegram/test` | Admin | Prüft den Telegram-Bot |
| `POST` | `/api/telegram/test-connection` | Admin | Prüft die Telegram-Verbindung |
| `POST` | `/api/telnyx/test` | Sitzung | Prüft die Telnyx-Verbindung |
| `GET` | `/api/telnyx/status` | Sitzung | Telnyx-Status |
| `POST` | `/api/truenas/test` | Admin | Prüft die TrueNAS-Verbindung |
| `GET` | `/api/uptime-kuma/status` | Sitzung | Uptime-Kuma-Status |
| `POST` | `/api/uptime-kuma/test` | Sitzung | Prüft die Uptime-Kuma-Verbindung |
| `GET` | `/api/vercel/status` | Sitzung | Vercel-Status |
| `POST` | `/api/vercel/test-connection` | Sitzung | Prüft die Vercel-Verbindung |
| `GET` | `/api/webdav/status` | Sitzung | WebDAV-Status |
| `POST` | `/api/webdav/test` | Sitzung | Prüft die WebDAV-Verbindung |
| `POST` | `/api/yepapi/test` | Admin | Prüft die Yep-API-Verbindung |
| `POST` | `/api/home-assistant/test` | Admin | Prüft die Home-Assistant-Verbindung |
| `POST` | `/api/rocketchat/test` | Admin | Prüft die Rocket.Chat-Verbindung |
| `GET` | `/api/gog/` | Admin | Basis der Gog-Routen; der Unterpfad wählt die Aktion |
| `GET` | `/api/treg/` | Admin | Basis der TREG-Routen; der Unterpfad wählt die Aktion |
| `GET` | `/api/image-generation/test` | Sitzung | Status der Bildgenerierung |
| `POST` | `/api/image-generation/test` | Admin | Prüft den Bildgenerierungs-Provider |
| `GET` | `/api/google-workspace/test` | Sitzung | Status von Google Workspace |
| `POST` | `/api/google-workspace/test` | Admin | Prüft die Google-Workspace-Verbindung |
| `GET` | `/api/browser-automation/status` | Sitzung | Status der Browser-Automation |
| `POST` | `/api/browser-automation/test` | Sitzung | Prüft die Browser-Automation |
| `GET` | `/api/email-accounts` | Sitzung | Listet die E-Mail-Konten |
| `PUT` | `/api/email-accounts` | Sitzung | Speichert die E-Mail-Konten |
| `GET` | `/api/copilot/models` | Sitzung | Listet die Copilot-Modelle |
| `POST` | `/api/copilot/device-code` | Sitzung | Startet die Geräte-Anmeldung |
| `POST` | `/api/copilot/poll-token` | Sitzung | Holt das Token (`{"device_code"}`) |

#### Composio API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/composio/status` | Sitzung | Verbindungsstatus |
| `POST` | `/api/composio/test` | Sitzung | Prüft die Composio-Verbindung |
| `GET` | `/api/composio/toolkits` | Sitzung | Listet die Toolkits (`?q=`, `?cursor=`, `?limit=`) |
| `GET` | `/api/composio/tools` | Sitzung | Listet die Werkzeuge (`?toolkit_slug=`, `?q=`) |
| `GET` | `/api/composio/auth-configs` | Sitzung | Auth-Konfigurationen eines Toolkits (`?toolkit_slug=`) |
| `GET` | `/api/composio/connected-accounts` | Sitzung | Listet verbundene Konten (`?toolkit_slug=`) |
| `POST` | `/api/composio/connect-link` | Sitzung | Erzeugt einen Verbindungslink |
| `GET` | `/api/composio/callback` | öffentlich | Callback der Verbindung (`?connected_account_id=`) |
| `GET` | `/api/composio/selection` | Sitzung | Liest die Werkzeugauswahl |
| `PUT` | `/api/composio/selection` | Sitzung | Speichert die Werkzeugauswahl |

#### Dograh API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/dograh/status` | Sitzung | Status des Dograh-Sidecars |
| `POST` | `/api/dograh/test` | Sitzung | Prüft die Dograh-Verbindung |
| `POST` | `/api/dograh/start` | Sitzung | Startet den Sidecar |
| `POST` | `/api/dograh/stop` | Sitzung | Stoppt den Sidecar |
| `POST` | `/api/dograh/recreate` | Sitzung | Erzeugt den Sidecar neu |
| `POST` | `/api/dograh/provision-webhook` | Sitzung | Richtet den Webhook ein |
| `POST` | `/api/dograh/register-aurago-mcp-tool` | Sitzung | Registriert AuraGo als MCP-Werkzeug |

#### Homepage API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/homepage/status` | Sitzung | Status der Homepage-Integration |
| `GET` | `/api/homepage/detect-workspace` | Sitzung | Sucht das Homepage-Workspace |
| `POST` | `/api/homepage/test-connection` | Sitzung | Prüft die Homepage-Verbindung |
| `GET` | `/api/homepage/history` | Sitzung | Verlauf der Änderungen (`?q=`, `?limit=`, `?offset=`) |
| `DELETE` | `/api/homepage/history` | Sitzung | Leert den Verlauf |
| `GET` | `/api/homepage/sites` | Sitzung | Listet die Sites |
| `GET` | `/api/homepage/sites/{id}` | Sitzung | Eine Site (`?after=`, `?limit=`) |
| `POST` | `/api/homepage/sites/{id}` | Sitzung | Schreibt eine Site |
| `DELETE` | `/api/homepage/sites/{id}` | Sitzung | Löscht eine Site |
| `POST` | `/api/homepage/annotation-snapshot` | Sitzung | Speichert einen Annotations-Schnappschuss |
| `GET` | `/api/homepage/studio-preview` | Desktop:admin | Erzeugt einen Vorschau-Link (`?site_id=`) |

#### OneDrive API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/onedrive/auth/status` | Sitzung | Status der OneDrive-Anmeldung |
| `POST` | `/api/onedrive/auth/start` | Admin | Startet den Geräte-Code-Flow |
| `POST` | `/api/onedrive/auth/poll` | Admin | Fragt das Token ab (`{"device_code"}`) |
| `DELETE` | `/api/onedrive/auth/revoke` | Admin | Widerruft die OneDrive-Anmeldung |
| `GET` | `/api/onedrive/test` | Sitzung | Status des OneDrive-Kontos |
| `POST` | `/api/onedrive/test` | Admin | Prüft das OneDrive-Konto |

#### OAuth API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/oauth/status` | Sitzung | Status der Anmeldung (`?provider=`) |
| `GET` | `/api/oauth/start` | Sitzung | Startet den Authorization-Code-Flow (`?provider=`, `?redirect=`, `?launch=`) |
| `GET` | `/api/oauth/callback` | öffentlich | Callback (`?code=`, `?state=`, `?error=`) |
| `POST` | `/api/oauth/manual` | Sitzung | Trägt einen Code manuell ein (`{"url"}`) |
| `DELETE` | `/api/oauth/revoke` | Sitzung | Widerruft die Anmeldung (`?provider=`) |

#### MCP API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/mcp-servers` | Sitzung | Listet die MCP-Server |
| `PUT` | `/api/mcp-servers` | Sitzung | Speichert die MCP-Server |
| `GET` | `/api/mcp-secrets` | Sitzung | Listet die MCP-Secrets |
| `PUT` | `/api/mcp-secrets` | Sitzung | Speichert die MCP-Secrets |
| `GET` | `/api/mcp-preferences` | Sitzung | Liest die MCP-Einstellungen |
| `PUT` | `/api/mcp-preferences` | Sitzung | Speichert die MCP-Einstellungen |
| `GET` | `/api/mcp-server/tools` | Sitzung | Listet die Werkzeuge des MCP-Servers |
| `GET` | `/api/mcp-server/token` | Sitzung | Liest das Server-Token |
| `POST` | `/api/mcp-server/token` | Sitzung | Erzeugt ein neues Server-Token |
| `GET` | `/api/mcp-server/vscode-bridge` | Sitzung | Info zur VS-Code-Brücke |
| `GET` | `/api/mcp-runtime/servers` | Sitzung | Listet die Laufzeit-Server |
| `GET` | `/api/mcp-runtime/tools` | Sitzung | Listet die Laufzeit-Werkzeuge (`?server=`) |
| `POST` | `/api/mcp-runtime/test-connection` | Sitzung | Prüft die Verbindung zu einem Laufzeit-Server |
| `POST` | `/mcp` | öffentlich | MCP-Endpunkt (Bearer-Token oder Sitzung, im Handler geprüft) |

### Setup API

#### Setup-Status
```http
GET /api/setup/status
```

#### Setup-Profile
```http
GET /api/setup/profiles
```

Gibt vorkonfigurierte Provider-Profile für die Plan-Auswahl im Setup-Wizard zurück.

#### Ollama-Erkennung
```http
GET /api/setup/ollama
```

Sucht eine lokale Ollama-Installation und liefert die erkannte Runtime.

#### Local-LLM-Prüfung
```http
POST /api/setup/local-llm/probe
GET  /api/setup/local-llm/job?id=
```

`POST` prüft ein lokales Modell (`{"backend", "model_family"}`), `GET` fragt den
Status des gestarteten Prüflaufs ab.

#### Provider-Verbindung testen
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

Führt einen leichtgewichtigen LLM-Verbindungstest vor dem Speichern durch. Nur verfügbar, solange Setup noch nicht abgeschlossen ist.

#### Setup speichern
```http
POST /api/setup
Content-Type: application/json

{
  "llm_provider": "openrouter",
  "api_key": "sk-or-..."
}
```

**Antwort:**
```json
{
  "success": true,
  "restart_required": true
}
```

Erfordert den CSRF-Token von `GET /api/setup/status`.

### Update API

#### Update prüfen
```http
GET /api/updates/check
```
Prüft Git-Installationen gegen `origin/main` und Binary-Installationen gegen die neueste GitHub Release. Wenn bei einer Binary-Installation die lokale `.version` unbekannt ist, aber eine aktuelle Release-Version bekannt ist, kann die Antwort trotzdem `update_available: true` setzen.

#### Update installieren
```http
POST /api/updates/install
```
Startet `update.sh --yes` im Hintergrund und gibt bei Erfolg `{"status":"started","message":"..."}` zurück. Das Backend liefert JSON-`error`-Antworten, wenn Self-Update deaktiviert ist, AuraGo in Docker/Container läuft, das System nicht Linux ist, `bash` fehlt oder `update.sh` fehlt.

#### Neustart
```http
POST /api/restart
```

---

## System & Betrieb

Dashboard, Container, Backups, Systemstatus und Ereignisströme.

### Dashboard API

Unten als *nur für Administratoren* bezeichnete Routen hängen hinter `requireAdmin`: Eine Web-UI-Sitzung kommt durch (bei ausgeschalteter Web-UI-Anmeldung jeder Aufrufer); ein Bearer-Token braucht den Scope `admin`.

#### Zusammenfassung
```http
GET /api/dashboard/summary
```

Nur für Administratoren. Eine Antwort speist die Übersicht, den Statusblock der Seitenleiste und die Abzeichen der Seitenleiste. Andere Methoden liefern `405`. Der Server speichert sie nicht zwischen (`Cache-Control: no-store`); das Dashboard verwendet eine Antwort 15 Sekunden lang erneut.

**Antwort:**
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

- `overall` ist `critical`, wenn ein Hinweis kritisch ist, `warning`, wenn einer eine Warnung ist, sonst `ok`; `info`-Hinweise ändern `ok` nie.
- `agent`, `context`, `last_activity_hours` und `maintenance` verwenden die Schlüssel von `GET /api/dashboard/overview`. `mood` bleibt leer, solange die Persönlichkeits-Engine nicht eingeschaltet ist; `last_activity_hours` ist `-1`, wenn der Wert unbekannt ist.
- `health` ist `null`, bis der Metrik-Sammler (alle 10 Sekunden) seine erste Messung genommen hat; `uptime_seconds` zählt ab dem Start von AuraGo.
- `attention` enthält höchstens 8 Hinweise, sortiert nach Schwere (`critical`, `warning`, `info`), dann nach `at` (neueste zuerst, leere zuletzt), dann nach `code`; `attention_more` zählt die abgeschnittenen Hinweise. `code` ist einer von `operational_issue`, `cron_errors`, `missions_failed`, `daemon_failed`, `budget_warning`, `budget_blocked`, `disk_high`, `memory_high`, `indexer_error`, `memory_conflicts` und `localwiki_update`; `params` füllt den clientseitigen Text `dashboard.attention.<code>`; `section` ist der Dashboard-Bereich, auf den die Zeile verlinkt; `at` ist RFC 3339 oder leer. Der bereinigte `title` des Betriebsproblems ist der einzige Freitext.
- `badges.problems` zählt alle aktiven Betriebsprobleme; `badges.automations` addiert Cronjobs mit Fehler, fehlgeschlagene Mission-Läufe der letzten 24 Stunden und fehlgeschlagene Daemon-Skills.
- Die Beträge in `kpis.budget` sind USD, `percentage` ist ein Anteil (0–1), und `state` ist `ok`, `warning` oder `blocked`; `enabled` ist `false`, solange das Budget-Tracking ausgeschaltet ist.
- `recent_activity` listet die letzten 8 Audit-Ereignisse ohne deren Zusammenfassung oder Detailtext; `section` ist `automations` für Mission-Ereignisse, sonst `audit`.
- `unavailable` nennt die Quellen, die für diese Antwort ausgefallen sind: `health`, `operational_issues`, `missions`, `knowledge`, `memory` und `audit`. Die Antwort bleibt `200` mit Nullwerten für diese Quellen, und der Server protokolliert `[Dashboard] Summary source unavailable` mit dem Fehler. Eine nicht konfigurierte Quelle wird nicht aufgeführt; sie meldet Nullwerte oder `enabled: false`.
- Rohe Fehlertexte, Dateipfade, Token und Issue-Fingerprints werden nie zurückgegeben. Die `id` eines `recent_activity`-Eintrags ist die Audit-Zeilen-ID, die auch die Löschroute verwendet.

#### System-Metriken
```http
GET /api/dashboard/system
```

Misst den Host etwa eine Sekunde lang.

**Antwort:**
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

`host_uptime_seconds` erscheint nur, wenn die Betriebszeit des Hosts bekannt ist. Das SSE-Ereignis `system_metrics` (etwa alle 10 Sekunden) enthält dieselben Felder plus `available`.

#### Dashboard-Übersicht
```http
GET /api/dashboard/overview
```

Der Snapshot hinter der Karte **Betrieb & Dienste** im Bereich **System und Dienste**: `agent`, `integrations`, `missions`, `invasion`, `indexer`, `devices`, `mqtt`, `notes`, `security`, `context`, `last_activity_hours`, `cheatsheets`, `tunnel`, `skills`, `daemons`, `planner`, `maintenance`, `memory` und `local_wikipedia`.

#### Wartungsstatus
```http
GET /api/dashboard/maintenance/status
```

Liefert `{"status": "ok", "maintenance": {…}}` mit der nächtlichen Wartungszusammenfassung.

#### Stimmungsverlauf
```http
GET /api/dashboard/mood-history
```

#### Emotionsverlauf
```http
GET /api/dashboard/emotion-history
```

#### Memory-Übersicht
```http
GET /api/dashboard/memory
```

#### Memory-Kuration
```http
GET  /api/dashboard/memory/curation
POST /api/dashboard/memory/curation/dry-run
POST /api/dashboard/memory/curation/apply
POST /api/dashboard/memory/curation/{doc_id}
```

`apply` braucht `{"confirm": "APPLY_MEMORY_CURATION"}`. `apply` und die Aktion pro Dokument (`{"action": …, "reason": …}`) sind nur für Administratoren.

#### Memory-Hygiene
```http
GET  /api/dashboard/memory/hygiene
POST /api/dashboard/memory/hygiene/dry-run
POST /api/dashboard/memory/hygiene/apply
```

`apply` ist nur für Administratoren und braucht `{"confirm": "APPLY_MEMORY_HYGIENE"}`; mit `"include_kg": true` braucht es zusätzlich `"kg_confirm": "APPLY_KG_HYGIENE"`.

#### Memory-Reflexion
```http
POST /api/dashboard/memory/reflection/run
```

Nur für Administratoren. Startet die wöchentliche Memory-Reflexion jetzt (**Jetzt auslösen** auf der Karte **Letzte Reflexion**).

#### Core Memory
```http
GET /api/dashboard/core-memory
```

#### Core Memory mutieren
```http
DELETE /api/dashboard/core-memory/mutate
Content-Type: application/json

{"id": 42}
```

Löscht einen Core-Fakt; `{"all": true, "confirm": "DELETE_ALL_CORE_MEMORY"}` löscht alle. `POST` und `PUT` antworten mit `403`: nur der Agent schreibt Core Memory (Tools `manage_memory`/`remember`).

#### Profil-Daten
```http
GET    /api/dashboard/profile
PUT    /api/dashboard/profile/entry
DELETE /api/dashboard/profile/entry?category=&key=
```

`PUT /api/dashboard/profile/entry` schreibt `{"category", "key", "value"}`. `DELETE` entfernt den Eintrag über die Query-Parameter `category` und `key`.

#### Aktivitäts-Statistiken
```http
GET /api/dashboard/activity
```

Gibt Laufzeit-Aktivität zurück, inkl. Cron-Jobs, Prozesse, Webhooks, Background-Tasks und aktiver **Co-Agenten** (Feld `coagents`).

#### GitHub Repositories
```http
GET /api/dashboard/github-repos
GET /api/github/repos
```

#### Logs
```http
GET /api/dashboard/logs
```

#### Notizen
```http
GET   /api/dashboard/notes
PATCH /api/dashboard/notes
```

`PATCH` ist nur für Administratoren und setzt den Schutz einer Notiz: `{"id": 7, "protected": true, "keep_forever": false}` (alle drei Felder sind erforderlich).

#### Journal
```http
GET /api/dashboard/journal
GET /api/dashboard/journal/summaries
GET /api/dashboard/journal/stats
```

#### Guardian-Status
```http
GET /api/dashboard/guardian
```

#### Fehler-Übersicht
```http
GET /api/dashboard/errors
```

#### Prompt-Statistiken
```http
GET /api/dashboard/prompt-stats
```

#### Tool-Statistiken
```http
GET /api/dashboard/tool-stats
```

#### Prompt-Optimierung und Output-Kompression
```http
GET /api/dashboard/optimization
GET /api/dashboard/compression
```

#### Mission-Verlauf
```http
GET /api/dashboard/mission-history?limit=10&offset=0&mission_id=&result=&trigger_type=&from=&to=
```

Liefert `entries`, `total`, `limit` und `offset` — dieselben Daten wie `GET /api/missions/v2/history`.

#### Audit-Protokoll
```http
GET    /api/dashboard/audit?limit=25&offset=0&q=&source=&status=&type=&from=&to=
DELETE /api/dashboard/audit/{id}
DELETE /api/dashboard/audit
```

Beide `DELETE`-Routen sind nur für Administratoren. Das Sammel-`DELETE` entfernt die Einträge, die denselben Filtern entsprechen, und braucht `confirm=DELETE_AUDIT_EVENTS` (Query-Parameter oder JSON-Feld).

#### Cronjobs
```http
GET    /api/dashboard/cronjobs?q=&source=&status=
PUT    /api/dashboard/cronjobs
DELETE /api/dashboard/cronjobs/{id}
```

Diese Endpunkte benötigen Administratorrechte. `GET` liefert `jobs`, `total`, `enabled`, `disabled`, `errors` und `sources` für die gefilterte Liste (`status` ist `enabled`, `disabled` oder `error`). `PUT` nimmt `{"id": "nightly-backup", "cron_expr": "0 3 * * *", "task_prompt": "…", "disabled": false}` entgegen (`disabled` ist optional). Jobs eines EasyDrag-Flows antworten auf `PUT` und `DELETE` mit `409`; ohne Scheduler antwortet jede Methode mit `503`.

#### LLM-Router-Status
```http
GET /api/llm-router/status
POST /api/llm-router/preview
```

Nur für Administratoren. `GET` liefert die Einstellungen des Routers und seine
In-Memory-`stats` seit dem Neustart. `POST /api/llm-router/preview` zeigt, wie der
Router einen Text einordnet (`{"text", "helper", "classifier"}`).

#### Memory-Konflikte
```http
POST /api/memory/conflicts/resolve
```

Nur für Administratoren. `{"conflict_id": 12, "winning_doc_id": "…", "reason": "…"}` behält den Gewinner-Fakt und ersetzt den anderen; `{"conflict_id": 12, "action": "dismiss"}` behält beide Fakten.

#### Löschaufträge
```http
GET  /api/privacy-deletions?limit=50
POST /api/privacy-deletions/{id}/retry
```

Nur für Administratoren. Die Liste liefert `{"status": "ok", "jobs": […]}`; ein erneuter Versuch antwortet mit `202`, bei nicht wiederholbarem Auftrag mit `409`.

### Container API

Bei aktivierter Anmeldung erfordern alle Container-Routen eine Browser-Sitzung oder ein API-Token mit dem Scope `admin`.

#### Container auflisten
```http
GET /api/containers
```

**Antwort:**
```json
{
  "status": "ok",
  "count": 1,
  "containers": [
    {"id": "0123456789ab", "names": ["/aurago"], "image": "ghcr.io/antibyte/aurago:latest", "state": "running", "status": "Up 2 hours", "protected_owner": "aurago-app", "self": true}
  ]
}
```

#### Container-Aktionen
```http
POST /api/containers/{id}/start
POST /api/containers/{id}/stop
POST /api/containers/{id}/restart
POST /api/containers/{id}/pause
POST /api/containers/{id}/unpause
GET /api/containers/{id}/protection
DELETE /api/containers/{id}
```

#### Geschützte Container
`GET /api/containers` markiert Container, die AuraGo verwaltet (`protected_owner`: `aurago-app`, `acestep`, `homepage`, `go2rtc`, `local-llm`, `boring-garage`, `cyd-creator`, `decisions`, `security-proxy`), den Container, in dem AuraGo läuft (`self: true`), und den Container, über den AuraGo Docker erreicht (`docker_endpoint: true`). Teilt AuraGo den Netzwerk-Namespace eines anderen Containers (`network_mode: service:…` oder `container:…`, zum Beispiel ein Tailscale- oder Gluetun-Sidecar), kann AuraGo den eigenen Container nicht von diesem Anbieter unterscheiden; beide werden dann statt `self` mit `shared_network: true` markiert. Das gilt auch, wenn ein anderer Container dem Netzwerk-Namespace von AuraGo selbst beitritt, und für alle Container, die sich einen Anbieter teilen.

Für diese Container antworten `GET /api/containers/{id}/terminal` (WebSocket), `POST /api/containers/{id}/update` und `DELETE /api/containers/{id}` mit HTTP 409 und `code: "container_protected_confirmation_required"`, solange die Anfrage nicht `confirm=protected` enthält. Das Feld `owner` nennt den Grund (`self`, `docker-endpoint`, `shared-network`, den verwaltenden Besitzer oder `unverified`). Das gilt auch, wenn Docker die Eigentümerprüfung nicht beantwortet (`owner: "unverified"`). Lässt sich der Host des Docker-Endpunkts nicht auflösen, erkennt AuraGo den Endpunkt-Container an der Adresse seiner offenen Docker-Verbindung, aber nur, wenn ein gelisteter Container diese Adresse hat. Sonst gilt das Ziel als `unverified`: wenn keine TCP-Verbindung beobachtet wurde, die Adresse eine Loopback- oder Host-Adresse ist (ein Proxy hinter einem veröffentlichten Port bleibt unbekannt), das Ziel dem Netzwerk-Namespace des verbundenen Containers beitritt (es kann der Prozess sein, der den Port bedient), das Ziel den Compose-Dienstnamen des verbundenen Containers trägt (in einem beliebigen Projekt) oder einer der Namen, Aliasse oder DNS-Namen des Ziels dem Hostnamen von `docker.host` entspricht. `POST /api/containers/{id}/update` auf den AuraGo-Container selbst oder den Docker-Endpunkt-Container antwortet immer mit HTTP 409 und `code: "container_self_update_unsupported"`: Das Update würde AuraGo oder seine Docker-Verbindung stoppen, bevor der Ersatz existiert. Aktualisiere diese Container mit `docker compose pull && docker compose up -d` auf dem Docker-Host. Unter Podman kann AuraGo den eigenen Container nicht erkennen; der App-Container braucht dann nur die Bestätigung (über seinen reservierten Namen oder sein Owner-Label). Start, Stopp, Neustart, Pause, Fortsetzen (`unpause`), Logs, Inspect und Statistiken brauchen keine Bestätigung.

Eine Terminal-Anfrage ohne WebSocket-Upgrade antwortet mit HTTP 400, bevor eine Shell startet. `GET /api/containers/{id}/protection` liefert die Einstufung, ohne eine Shell zu öffnen: `owner` (der Grund, leer ohne Schutz), `protected`, `update_unsupported`, `read_only` und bei geschützten Containern die `message` der 409-Antwort. Browser können die HTTP-Antwort eines abgelehnten WebSocket-Handshakes nicht lesen; die Containers-Seite fragt deshalb diese Route und bietet danach die Bestätigung an. Auf einem offenen Terminal-WebSocket beendet die Textnachricht `{"type":"end"}` die Shell: AuraGo sendet SIGHUP an den eigenen Prozess des Exec, den es an der Variable `AURAGO_TERMINAL_SESSION` dieser Sitzung erkennt. Programme, die sich von der Shell gelöst haben, etwa ein tmux- oder screen-Server, laufen weiter. Das Schließen des WebSockets beendet die Shell nicht. Mit dem Storage-Treiber overlay2 erkennt AuraGo den eigenen Container auch hinter einem Netzwerk-Sidecar: Das Overlay-Upper-Verzeichnis seines Root-Dateisystems (`/proc/self/mountinfo`) stimmt mit `GraphDriver.Data.UpperDir` dieses Containers überein. Der containerd-Image-Store (Standard bei neuen Docker-29-Installationen) meldet dieses Verzeichnis nicht. Dort nutzt AuraGo stattdessen eine Markierungsdatei: Beim Start schreibt es eine Datei mit zufälligem Namen in seine eigene beschreibbare Schicht (etwa `/tmp/.aurago-self-<zufällig>`, nie in ein Volume, einen Bind-Mount oder ein tmpfs) und fragt Docker, welcher Container der gemeinsamen Netzwerkgruppe sie enthält (`HEAD /containers/{id}/archive`, das ein Docker-Socket-Proxy erlauben muss). Genau ein Treffer belegt den Container, in dem AuraGo läuft. Ein auf einem der beiden Wege belegter Container ist `self`, und sein Update wird abgelehnt. Ohne Beleg (kein beschreibbares Verzeichnis in der eigenen Schicht des Containers, eine Docker-Antwort außer 200 oder 404 oder mehrere Treffer) wird ein Container mit `shared_network` (und ohne `docker_endpoint`) beim Update nie abgelehnt, sondern nur bestätigt, auch wenn es der AuraGo-Container ist, und dieses Update stoppt AuraGo.

Ein Fehler von Docker oder der Docker-Werkzeugschicht antwortet mit HTTP 502 und unverändertem JSON-Body (`status: "error"`, `message`). `503` bedeutet weiterhin, dass Docker deaktiviert ist, `403`, dass Docker schreibgeschützt ist.

#### Runtime-Informationen
```http
GET /api/runtime
```

### Backup API

AuraGo-Backups verwenden das `.ago`-Format. Archive sind ZIP-basiert und können mit AES-256-GCM und Argon2id-abgeleiteten Schlüsseln verschlüsselt werden. Sie enthalten Konfiguration, Prompts und Tools, konsistente SQLite-Snapshots der AuraGo-Datenbanken (unter anderem Detective, Mailer, Hugging Face (Best-Effort), Manus, SIP-Anrufliste, Docker Manager, MeshCore, Personal Radio, RTL-SDR-Empfänger, go2rtc-Erkennungen, Bookshelf-Katalog und Newspaper), VectorDB-Daten, Kern-Gedächtnis, die GitHub-Vertrauensliste, die Speech-Lab-Deployment-Datei, `data/documents/`, das Verzeichnis der Agent-Skills, ausgewählte Workspace-Dateien und den Desktop-Teil (siehe unten). Mit Passwort enthält das Archiv zusätzlich separat verschlüsselte Vault-Secrets und den API-Token-Store für Instanzmigrationen.

Dateien über 100 MiB in `data/documents/` werden übersprungen und im Archiv aufgelistet. SQLite-Datenbanken können größer als 100 MiB sein, bis zum Archivlimit von 1 GiB. Tailscale-Node-Zustand (`data/tsnet`), heruntergeladene Modelle, Stimmen und Caches sowie der Suchindex des Workspaces sind bewusst ausgeschlossen, weil die Node-Identität nicht geklont werden darf. Das Archiv-Manifest enthält die App-Version und die `user_version` jeder Datenbank.

**Desktop-Teil.** Gesteuert über `include_desktop` (Standard `true`). Er enthält jede Datei des Virtual-Desktop-Workspaces einschließlich der Ordner `Apps/` und `Widgets/`, die Projektordner von CYD Creator und Game Maker mit ihren gespeicherten Revisionen und Dateiinhalten sowie CYD-Creator-Firmware-Builds, wenn sie hineinpassen. Fotos, Musik und Videos sind noch nicht enthalten. Papierkorb, temporäre und Staging-Dateien, `.aurago-restore`-Ordner, `node_modules`, `.venv`, `venv`, `__pycache__`, `.cache` und unveränderte mitgelieferte Pets werden ohne Warnung ausgelassen. Verknüpfungen, Junctions und eingebundene Laufwerke werden nicht verfolgt.

Grenzen: eine Datei bis 100 MiB, 80.000 Einträge und 1 GiB insgesamt für das Archiv. Der Desktop-Teil nimmt, was nach den anderen Teilen übrig bleibt. Dateien, die nicht hineinpassen, nicht lesbar sind, ohne Passwort nach Zugangsdaten oder Schlüsseln aussehen (`secret_no_password`) oder Verknüpfungen sind, werden ausgelassen und gemeldet; das Backup wird trotzdem erstellt. Jeder Grund steht mit Anzahl und Beispielen im Bericht (siehe [Backup-Bericht](#backup-bericht)).

#### Backup erstellen
```http
POST /api/backup/create
Content-Type: application/json

{
  "include_vectordb": true,
  "include_workdir": false,
  "include_desktop": true,
  "password": "starkes-passwort"
}
```

Gibt das `.ago`-Archiv als `application/octet-stream`-Download mit `Content-Disposition`-Dateiname zurück. Lass `password` leer für ein unverschlüsseltes, ZIP-kompatibles `.ago`; setze es, um das Archiv zu verschlüsseln und portable Vault-/Token-Exporte einzuschließen. Mit Passwort bricht ein fehlgeschlagener Vault- oder Token-Export das Backup ab, statt die Secrets stillschweigend wegzulassen. Verschlüsselte Archive entstehen im Format `AGO2` während des Sendens; die Antwort hat einen `Content-Length`.

`include_desktop` ist optional; fehlt der Wert, gilt `true`. `false` lässt den Desktop-Teil weg.

Datenbanken außerhalb des Konfigurationsverzeichnisses werden nicht kopiert. Jede steht im Manifest im Feld `skipped` (zum Beispiel `sqlite/elsewhere.db skipped (outside the config root)`). Dieselben Gründe gelten für Datenbanken ohne zulässigen Speicherort oder deren Snapshot fehlgeschlagen ist. Auch ausgelassene Desktop-Einträge stehen dort (höchstens 50 Zeilen plus eine Gesamtzeile). Beim Import erscheinen die übersprungenen Einträge in `warnings`.

Antwort-Header:

| Header | Bedeutung |
|--------|-----------|
| `X-AuraGo-Backup-Skipped` | Gesamtzahl der ausgelassenen Einträge (Datenbanken und Desktop-Einträge). Nur vorhanden, wenn etwas ausgelassen wurde. |
| `X-AuraGo-Backup-Report` | ID des Backup-Berichts. Immer vorhanden, wenn ein Bericht existiert. |

#### Backup-Schätzung

```http
GET /api/backup/estimate
```

Misst den Desktop-Teil, bevor du ein Backup erstellst. Der Durchlauf endet nach 5 Sekunden:

```json
{"available":true,"files":12,"bytes":3456,"fits_bytes":3456,"truncated":false,"skipped":0,"skipped_counts":{}}
```

`fits_bytes` ist die Menge, die in das Budget des Archivs passt. `truncated` ist `true`, wenn die Zählung nach 5 Sekunden abgebrochen wurde. `available` ist `false`, wenn kein Desktop-Ordner existiert.

#### Backup-Bericht

```http
GET /api/backup/report?id=<id>
```

Liefert den Bericht eines kürzlichen Backups, erkennbar an dem Header `X-AuraGo-Backup-Report`. Die letzten vier Berichte bleiben im Speicher und gehen beim Neustart verloren. Eine unbekannte ID liefert `404` mit `{"error": "not_found"}`.

```json
{"id":"...","created_at":"2026-12-31T09:00:00Z","files":12,"bytes":3456,
 "skipped":[{"path":"Documents/film.mkv","reason":"too_large","size":123}],
 "skipped_counts":{"too_large":1},"omitted":{"trash":3,"caches":120}}
```

`skipped` enthält höchstens 200 Einträge. `skipped_counts` ist vollständig. `omitted` zählt, was absichtlich ausgelassen wurde (Papierkorb, Caches, temporäre Dateien) und ist keine Warnung. Gründe: `too_large` (über 100 MiB), `total_limit` (das Limit von 1 GiB insgesamt ist voll), `too_many_files` (über 80.000 Einträge), `no_space`, `unreadable`, `changed_while_reading`, `link`, `mount`, `secret_no_password`, `name_not_supported`, `project_unavailable`, `collision` (der Desktop-Ordner liegt in einem Projekt- oder Datenordner) und `database_unreadable` (eine optionale Datenbank konnte nicht kopiert werden; `path` ist ihr Dateiname).

#### Backup importieren
```http
POST /api/backup/import
Content-Type: multipart/form-data
```

Form-Felder:

| Feld | Pflicht | Beschreibung |
|------|---------|--------------|
| `file` | ja | `.ago`-Backup-Archiv. Die Felder dürfen in beliebiger Reihenfolge kommen. |
| `password` | nein | Passwort für verschlüsselte Backups |

```bash
curl -X POST http://localhost:8088/api/backup/import \
     -F file=@aurago-backup.ago \
     -F password=starkes-passwort
```

Der Upload darf aus 1 GiB Archivdaten plus 256 MiB für Header bestehen. Ein größerer Upload liefert `413`.

Der Import ändert zunächst nichts. AuraGo prüft das Archiv (Pfade, Größenlimits, SQLite-Integrität, Passwort), prüft die Versionen und stagt die Dateien, die Vault-Secrets (mit dem lokalen Master-Key neu verschlüsselt) und den API-Token-Store in `data/.restore-pending/`. Der Desktop-Teil wird dort als eine einzige Datei gestagt, nach Prüfung der Hashes und des freien Speicherplatzes; die laufenden Desktop-Dateien bleiben unberührt. Der Restore wird beim nächsten Start angewendet (siehe [Restore-Status](#restore-status)). Es gibt immer nur einen wartenden Restore; ein neuer Import ersetzt ihn. Läuft schon ein Backup oder ein Import, antwortet ein weiterer mit `409` und `backup_busy`.

Wiederhergestellte Prompts, Skills, Agent-Skills, Tools sowie die Dateien der VectorDB und des Workspaces landen in den Verzeichnissen, die im Abschnitt `directories` der laufenden Instanz konfiguriert sind (`prompts_dir`, `skills_dir`, `agent_skills_dir`, `tools_dir` sowie die Verzeichnisse für VectorDB und Workspace). Verzeichniswerte in der `config.yaml` des Archivs werden ignoriert. Desktop-Dateien und Projekte gehen in den Virtual-Desktop-Workspace und in die Ordner von CYD Creator und Game Maker der laufenden Instanz; Pfade aus dem Archiv werden nie verwendet. Der Import behält außerdem die Ordner-Einstellungen der laufenden Instanz: `virtual_desktop.workspace_dir`, `game_maker.workspace_path`, `sqlite.cyd_creator_path`, `sqlite.game_maker_path` und `directories.data_dir`. Nennt die `config.yaml` des Archivs andere Pfade, bleiben die laufenden Pfade gültig.

Versionsprüfungen:

- Ein Archiv aus einer neueren AuraGo-Version wird mit HTTP `400` abgelehnt. Das ist der Fall, wenn die App-Version im Manifest neuer ist als die installierte oder die `user_version` einer Datenbank neuer ist als die aktive Datenbank.
- Ältere Archive werden mit Warnungen akzeptiert. Migrationen laufen beim Start.
- Ein beschädigtes Manifest ergibt `400`. Ein fehlendes Manifest (sehr alte Backups) wird mit Warnung akzeptiert.

Erfolg liefert HTTP `200`:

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

`status` ist `partial`, wenn die Vault-Secrets oder der Token-Store nicht gestagt werden konnten; der Grund steht in `warnings`. Die Felder `restored`, `skipped` und `schema_warning` gibt es nicht mehr.

Hat das Archiv einen Desktop-Teil, enthält die Antwort zusätzlich ein Objekt `desktop`. Bei Archiven ohne Desktop-Teil fehlt es:

```json
"desktop":{"files":12,"bytes":3456,"new":3,"replaced":2,"unchanged":7,"projects":1,"projects_replaced":1,"moved_aside":2,"ignored":0,
           "skipped":[{"path":"...","reason":"...","size":0}],"skipped_counts":{}}
```

`new`, `replaced` und `unchanged` zählen die Dateien, die der Restore anlegt, ersetzt oder unverändert lässt. `projects` zählt die Projekte von CYD Creator und Game Maker. `ignored` zählt Einträge, die nicht im Index stehen und übersprungen wurden. `projects_replaced` zählt die Projektordner, die als Ganzes ersetzt werden. `moved_aside` zählt Dateien, die nur in diesen Ordnern liegen; sie wandern in den Wiederherstellungsordner. Beide Felder stehen auch in `last.desktop`. Hat ein Archiv Projekte ohne deren Dateien, erscheint die Warnung `desktop_files_missing`; das gilt auch für ältere Archive.

Beim Restore bedeuten zwei Gründe: `type_conflict` (eine Datei trifft auf einen Ordner oder umgekehrt) und `collision` (zwei Einträge beanspruchen denselben Ort, oder dort liegt eine eigene Datei von AuraGo wie eine Datenbank, `config.yaml` oder `.env`). Ein solcher Eintrag wird ausgelassen, das laufende Objekt bleibt unverändert.

`restore_id` kennzeichnet den wartenden Restore und wird für die Bestätigung unten benötigt. `restart_required` ist nur `true`, wenn der Restore ohne Bestätigung beim nächsten Start angewendet wird; solange `awaiting_confirmation` `true` ist, ist es `false`.

Fehler liefern JSON `{"error": "...", "message": "..."}`. Zu große Uploads liefern `413`. Verschlüsselte Archive ohne oder mit falschem Passwort liefern `password_required` bzw. `decryption_failed`, jeweils mit einer `message`. Ein API-Token mit einem Scope, den AuraGo nicht kennt, liefert `400`; der Import wird abgelehnt. Fehler des Backups und des Desktop-Teils:

| `error` | HTTP | Bedeutung |
|---------|------|-----------|
| `backup_busy` | 409 | Ein Backup oder ein Import läuft bereits. Warte, bis er fertig ist. |
| `backup_no_space` | 507 | Nicht genug freier Speicherplatz. `needed_bytes` nennt den ungefähr benötigten Platz. |
| `desktop_index_invalid` | 400 | Der Desktop-Teil ist beschädigt. Es wurde nichts geändert. |
| `desktop_format_unsupported` | 400 | Das Archiv stammt aus einer neueren AuraGo-Version. Aktualisiere AuraGo zuerst. |

`backup_no_space` kommt nur beim Import vor. Geprüft werden der Upload, die entschlüsselte Kopie, die bereitgestellten Dateien und jedes Volume, auf dem ein Desktop-Ordner liegt. Beim Erstellen eines Backups kommt er nie vor: Ist der freie Platz knapp, nimmt der Desktop-Teil weniger auf, und der Bericht führt die Einträge als `no_space`.

##### Sicherheitsbestätigung

Manche Restores ändern, wer auf AuraGo zugreifen oder was AuraGo ausführen kann. Im Vergleich zur laufenden Instanz gilt ein gestagter Restore als sicherheitsrelevant, wenn er:

- den Login abschaltet (`auth.enabled` wechselt von `true` auf `false`),
- `server.host` ändert,
- einen anderen Passwort-Hash, ein anderes Zwei-Faktor-Geheimnis (TOTP) oder einen anderen Passkey-Zustand (WebAuthn) mitbringt,
- die Zwei-Faktor-Anmeldung (`auth.totp_enabled`) oder die Pflicht zum Origin-Header (`auth.require_origin_header`) abschaltet,
- API-Token hinzufügt oder bei einem vorhandenen Token Hash oder Scopes ändert,
- Dateien in den Verzeichnissen für Prompts, Skills, Agent-Skills oder Tools hinzufügt oder ändert,
- Cron-Jobs (`data/crontab.json`) hinzufügt oder ändert,
- Apps oder Widgets in den Desktop-Ordnern `Apps/` und `Widgets/` hinzufügt oder ändert (ihr Code läuft in AuraGo), oder
- eine Datenbank mit Verbindungen, Zugangsdaten oder Remote-Zielen (`sql_connections.db`, `remote_control.db`, `inventory.db`, `invasion.db`, `mailer.db`) durch eine mit anderem Inhalt ersetzt.

Trifft einer dieser Punkte zu, liefert die Import-Antwort `awaiting_confirmation: true`, und `security_changes` ist ein Objekt. Der Restore bleibt gestagt, wird beim nächsten Start aber **nicht** angewendet, bis ein Administrator ihn bestätigt: in der Config-UI (**Konfiguration → System → Sichern und Wiederherstellen**, **Wiederherstellung bestätigen**) oder per `POST /api/backup/restore-status` (siehe unten). Ohne Bestätigung ändert sich nichts, und der wartende Restore bleibt bestehen. Trifft keiner der Punkte zu, ist `security_changes` `null`, und der Restore wird wie bisher beim nächsten Start angewendet.

`security_changes` hat folgende Felder. Felder mit `false` oder `0` fehlen in der Antwort:

| Feld | Typ | Bedeutung |
|------|-----|-----------|
| `auth_disabled` | Boolean | Der Login ist jetzt aktiv, das Backup schaltet ihn ab. |
| `host_changed` | Boolean | `server.host` im Backup weicht vom aktuellen Wert ab. |
| `host_from`, `host_to` | String | Aktueller und gestagter `server.host` (nur bei `host_changed`). |
| `password_hash_changed` | Boolean | Der gestagte Login-Passwort-Hash weicht vom aktuellen ab. |
| `totp_disabled` | Boolean | Die Zwei-Faktor-Anmeldung ist jetzt aktiv, das Backup schaltet sie ab. |
| `totp_secret_changed` | Boolean | Das gestagte Zwei-Faktor-Geheimnis weicht vom aktuellen ab. |
| `webauthn_changed` | Boolean | Der gestagte Passkey-Zustand weicht vom aktuellen ab. |
| `require_origin_disabled` | Boolean | Die Pflicht zum Origin-Header ist jetzt aktiv, das Backup schaltet sie ab. |
| `token_count` | Integer | Anzahl der API-Token im gestagten Token-Store. |
| `new_token_count` | Integer | Gestagte Token, die neu sind oder deren gespeicherter Hash abweicht. |
| `new_tokens` | Array | Bis zu 20 dieser Token, jeweils mit `id`, `name` und `scopes`. |
| `files` | Array | Geänderte Prompts, Skills, Agent-Skills, Tools, Cron-Jobs, Zugangsdaten-Datenbanken sowie Desktop-Apps und -Widgets, ein Eintrag pro Kategorie. |

Jeder `files`-Eintrag hat `category` (`prompts`, `skills`, `agent_skills`, `tools`, `crontab`, `databases` oder `desktop_apps`), `new` und `changed` (Anzahl der Dateien, Cron-Jobs oder Datenbanken) und `examples` (bis zu 8 relative Pfade, Job-IDs oder Datenbanknamen). Es erscheinen nur Kategorien mit neuen oder geänderten Einträgen. Eine geänderte Datenbank zählt nur bei den oben genannten Zugangsdaten-Datenbanken und wird nach Inhalt verglichen.

Geheimnisse, Token-Hashes und Passwort-Hashes werden nie zurückgegeben; die Geheimnis-Felder sind Booleans. Prüfe `new_tokens` und `files`, bevor du bestätigst.

##### Bestätigen oder verwerfen

```http
POST /api/backup/restore-status
Content-Type: application/json

{"action": "confirm", "id": "20261031T090000-3fa1c2b4d5e6"}
```

| Status | Bedeutung |
|--------|-----------|
| `200` | Bestätigt. Die Antwort ist `{"confirmed": true, "id": "...", "restart_required": true}`. Starte AuraGo neu, um den Restore anzuwenden. |
| `400` | Der Body ist nicht `{"action": "confirm", "id": "..."}` oder die ID ist leer. |
| `404` | Es ist kein Restore vorgemerkt. |
| `409` | Der wartende Restore hat eine andere ID, etwa weil ein neuer Import ihn ersetzt hat. Lade den Status neu und bestätige erneut. |

Eine Bestätigung ohne sicherheitsrelevante Änderungen ist unschädlich. Die Bestätigung wird im gestagten Manifest vermerkt; angewendet wird der Restore trotzdem erst beim nächsten Start.

Die Config-UI (Bereich Backup) fragt vor einem Import nach einer Bestätigung, zeigt den wartenden Restore mit **Jetzt neu starten** und **Wartenden Restore verwerfen** und zeigt das Ergebnis des letzten Restores. Wartet ein Restore auf Bestätigung, zeigt sie stattdessen die Sicherheitsänderungen und **Wiederherstellung bestätigen**.

##### Login und Zugriff auf Backups

Ist der Login deaktiviert, antworten die Backup-Endpunkte (`/api/backup/create`, `/api/backup/import`, `/api/backup/estimate`, `/api/backup/report` und `/api/backup/restore-status`) nur, wenn AuraGo über eine IP-Adresse, `localhost`, den Host-Namen des Rechners, eine konfigurierte Domain (HTTPS-Domain, Domain des Security-Proxys, OAuth-Redirect-Basis-URL oder Preview-Domain) oder den Tailscale-Namen geöffnet wird (nur bei aktivem tsnet-Node: der konfigurierte Name ohne Punkt oder der exakte MagicDNS-Name des laufenden Nodes, nie ein Name, der nur damit beginnt). Andere Host-Namen erhalten `403` mit `"error": "login_required_for_host"`. Das schützt vor DNS-Rebinding, bei dem eine Webseite unter eigenem Host-Namen den Browser auf AuraGo zugreifen lässt. Anfragen mit Bearer-Token umgehen diese Prüfung; die Endpunkte bleiben nur für Administratoren erreichbar. Aktiviere den Login, bevor du Backup und Restore nutzt. Ohne Login kann jeder Client, der AuraGo über eine der vertrauenswürdigen Adressen erreicht, Backups erstellen und Restores vormerken.

#### Restore-Status

```http
GET    /api/backup/restore-status
POST   /api/backup/restore-status
DELETE /api/backup/restore-status
```

Alle drei Methoden sind nur für Administratoren verfügbar.

`GET` meldet den wartenden Restore und das Ergebnis des letzten Restores:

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

`id` ist die ID des wartenden Restores; ohne wartenden Restore ist sie ein leerer String. `awaiting_confirmation` ist `true`, solange ein Restore mit sicherheitsrelevanten Änderungen auf `POST` wartet. `restart_required` ist `true`, wenn ein wartender Restore beim nächsten Start angewendet wird. `security_changes` hat die Felder aus [Sicherheitsbestätigung](#sicherheitsbestätigung) und ist `null`, wenn es keine gibt.

`last` ist `null`, solange kein Restore gelaufen ist. `status` ist `applied`, `rolled_back` oder `failed`; die Erklärung steht in `message`.

`last.desktop` meldet den Desktop-Teil des letzten Restores. Er fehlt, wenn kein Desktop-Teil angewendet wurde:

```json
"desktop":{"new":3,"replaced":2,"unchanged":7,"projects_replaced":1,"moved_aside":2,"unknown_projects":["my-clock"],
           "skipped":[{"path":"...","reason":"...","size":0}],"skipped_counts":{"link":1},
           "kept_paths":["/srv/aurago/desktop/.aurago-restore/<id>/old"],"protected":true}
```

`unknown_projects` nennt Projekte, die das Backup nicht kennt; ihre Ordner bleiben erhalten, erscheinen aber nicht in der jeweiligen App. `kept_paths` nennt die Ordner `old/`, in denen die ersetzten Dateien bis zur nächsten erfolgreichen Wiederherstellung liegen. `protected` ist `true`, wenn ein Datenordner von CYD Creator oder Game Maker den 30-Tage-Schutz bekommen hat. `skipped` und `skipped_counts` können die Restore-Gründe `type_conflict` und `collision` enthalten. Bei einem älteren Archiv ohne Desktop-Teil kann `last.desktop` trotzdem `unknown_projects` und `kept_paths` enthalten, weil der Schutz der Daten von CYD Creator und Game Maker bei jeder Wiederherstellung ihrer Datenbank greift.

`POST` bestätigt einen wartenden Restore; Body und Statuscodes stehen unter [Bestätigen oder verwerfen](#bestätigen-oder-verwerfen).

`DELETE` verwirft einen wartenden Restore und liefert `{"discarded": true}` bzw. `{"discarded": false}`.

Beim nächsten Start, bevor eine Datenbank geöffnet wird, wendet AuraGo den wartenden Restore an:

1. Es entpackt die Desktop-Dateien neben die laufenden Ordner, in `.aurago-restore/<id>/new/`, und prüft sie. Die laufenden Desktop-Dateien bleiben vorerst unverändert.
2. Es kopiert die aktuellen Dateien (und SQLite-`-wal`/`-shm`-Dateien) nach `data/.restore-rollback/<id>/`.
3. Es veröffentlicht die gestagten Dateien und entfernt veraltete `-wal`/`-shm`-Dateien.
4. Es prüft die wiederhergestellte `config.yaml`. Das geschieht vor dem Austausch der Desktop-Dateien.
5. Es tauscht die Desktop-Dateien und Projekte durch Umbenennen aus. Ersetzte Einträge wandern nach `.aurago-restore/<id>/old/` in ihren Ordner.
6. Schlägt ein Schritt fehl, stellt es den vorherigen Zustand wieder her (zuerst die Desktop-Dateien) und startet weiter.

Vault-Secrets und Tokens werden nur angewendet, wenn die Dateiwiederherstellung erfolgreich war. Das Ergebnis steht in `data/.restore-last.json`. Stürzt AuraGo während der Anwendung ab, schließt der nächste Start die Wiederherstellung ab oder macht sie anhand der erhaltenen Kopien rückgängig. Ersetzte Dateien in `old/` bleiben bis zur nächsten erfolgreichen Wiederherstellung. Stellt ein Restore die Datenbank von CYD Creator oder Game Maker wieder her, wandert ihr Ordner `transactions/` nach `old/`, und die automatische Bereinigung unbekannter Daten pausiert 30 Tage.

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

Diese Endpunkte benötigen Administratorrechte. Die Validierung kann als
Dry-Run erfolgen und schreibt weder Host-Konfiguration noch Ledger. Mutationen
betreffen nur verwaltete Shares und löschen niemals deren Directories oder Dateien.

### System API

#### Betriebssystem
```http
GET /api/system/os
```

#### Runtime-Umgebung
```http
GET /api/runtime
```

#### Build- und VCS-Identität
```http
GET /api/system/info
```

Liefert `build_id`, VCS-Revision und Zeitstempel sowie das Flag
`vcs_modified`. Bei einer sauberen Deployment-Abnahme sollte `build_id` mit
dem geprüften Commit verglichen und ein verändertes Artefakt abgelehnt werden.

### Tunnel, TLS und Infrastruktur API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/cloudflare-tunnel/status` | Admin | Status des Cloudflare-Tunnels |
| `POST` | `/api/cloudflare-tunnel/start` | Admin | Startet den Cloudflare-Tunnel |
| `POST` | `/api/cloudflare-tunnel/stop` | Admin | Stoppt den Cloudflare-Tunnel |
| `POST` | `/api/cloudflare-tunnel/restart` | Admin | Startet den Cloudflare-Tunnel neu |
| `GET` | `/api/tunnel/status` | Sitzung | Status der Homepage-Tunnel |
| `POST` | `/api/tunnel/quick` | Sitzung | Startet einen Tunnel (`{"port", "project_dir"}`) |
| `GET` | `/api/tsnet/status` | Sitzung | Status des Tailscale-Knotens |
| `POST` | `/api/tsnet/start` | Admin | Startet den Tailscale-Knoten |
| `POST` | `/api/tsnet/stop` | Admin | Stoppt den Tailscale-Knoten |
| `POST` | `/api/tsnet/reauth` | Admin | Erneuert die Tailscale-Anmeldung |
| `POST` | `/api/tsnet/credentials` | Admin | Speichert die Tailscale-Zugangsdaten |
| `DELETE` | `/api/tsnet/credentials?node=` | Admin | Entfernt die Zugangsdaten eines Knotens |
| `GET` | `/api/cert/status` | Sitzung | Status des HTTPS-Zertifikats |
| `POST` | `/api/cert/upload` | Sitzung | Lädt ein Zertifikat hoch |
| `POST` | `/api/cert/regenerate` | Sitzung | Erzeugt ein neues selbstsigniertes Zertifikat |
| `GET` | `/api/manifest/status` | Sitzung | Status des App-Manifests |
| `POST` | `/api/manifest/start` | Sitzung | Startet die Manifest-Erzeugung |
| `POST` | `/api/manifest/stop` | Sitzung | Stoppt die Manifest-Erzeugung |
| `POST` | `/api/manifest/test` | Sitzung | Prüft die Manifest-Erzeugung |
| `GET` | `/api/docker-manager/` | Sitzung | Docker-Manager; der Unterpfad wählt die Aktion |
| `GET` | `/api/tts/routes` | Admin | Verfügbare TTS-Routen |
| `GET` | `/api/tts/phonon/voices` | Admin | Listet die Phonon-Stimmen |
| `POST` | `/api/tts/phonon/voices/{id}` | Admin | Lädt eine Stimme herunter |

### Health Check

#### Health
```http
GET /api/health
```

**Antwort:**
```json
{
  "status": "ok"
}
```

#### Readiness
```http
GET /api/ready
```

Gibt `200` mit `{"status":"ready"}` zurück, wenn die Initialisierung abgeschlossen ist, oder `503` mit `{"status":"initializing"}` während des Starts. Wird von Docker-Healthchecks und Load-Balancern genutzt.

#### Discord-Health
```http
GET /api/health/discord
```

Gibt den Verbindungsstatus des Discord-Bots zurück. Antwortet mit `503`, wenn Discord
aktiviert, aber nicht verbunden ist. Braucht eine Sitzung; nur `GET` ist erlaubt.

### SSE Events

AuraGo unterstützt Server-Sent Events (SSE) für Echtzeit-Updates.

#### Event-Stream verbinden
```http
GET /events
Accept: text/event-stream
```

#### Event-Typen

| Event | Beschreibung |
|-------|--------------|
| `system_metrics` | System-Metriken (CPU, RAM, etc.) |
| `container_update` | Container-Status-Änderungen |
| `personality_update` | Persönlichkeits-Status |
| `tsnet_status` | Tailscale tsnet Status |

**Beispiel-Stream:**
```text
data: {"type":"system_metrics","payload":{"available":{"cpu":true,"disk":true,"memory":true,"network":true},"cpu":{"usage_percent":15.2,"cores":8,"model_name":"Example CPU"},"disk":{"total":512110190592,"free":142878743175,"used":369231447417,"used_percent":72.1},"host_uptime_seconds":1209600,"memory":{"total":17179869184,"available":9311489098,"used":7868380086,"used_percent":45.8},"network":{"bytes_sent":1843254211,"bytes_recv":9725118976},"sse_clients":2,"uptime_seconds":86400}}

data: {"type":"container_update","payload":[{"id":"abc","state":"running"}]}
```

Typisierte Ereignisse kommen als `data:`-Zeilen mit einem Umschlag `{"type": …, "payload": …}` an; es gibt keine `event:`-Zeilen. Einige ältere Nachrichten (zum Beispiel `budget_update`) tragen stattdessen ein Feld `event`.

### Operational-Issues-API

```http
GET  /api/operational-issues
GET  /api/operational-issues/stale-preview
POST /api/operational-issues/archive-stale
POST /api/operational-issues/{id}/resolve
POST /api/operational-issues/{id}/archive
```

Diese Endpunkte benötigen Administratorrechte.

Listenfilter sind `status`, `kind`, `severity`, `source`, `limit` und `offset`.
Datensätze sind bereinigt und verwenden nicht umkehrbare öffentliche IDs.
Archivieren und Auflösen bewahren die Historie.

### Betriebs- und Reichweiten-API

Systemweite Benachrichtigungen, Kataloge, Medienlisten und die Schnittstellen nach
außen.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/system/notifications` | Sitzung | Listet die Systembenachrichtigungen |
| `POST` | `/api/system/notifications/read` | Sitzung | Markiert Benachrichtigungen als gelesen (`{"ids"}`) |
| `GET` | `/api/integrations/webhosts` | Sitzung | Listet die Webhosts der Integrationen |
| `GET` | `/api/models/catalog` | Sitzung | Katalog der verfügbaren Modelle |
| `GET` | `/api/providers/capabilities` | Sitzung | Fähigkeiten eines Providers (`?id=`, `?type=`, `?model=`) |
| `GET` | `/api/embeddings/status` | Sitzung | Status der Embeddings |
| `POST` | `/api/embeddings/test` | Sitzung | Prüft die Embeddings |
| `POST` | `/api/embeddings/benchmark` | Sitzung | Misst die Embedding-Leistung |
| `GET` | `/api/image-gallery` | Sitzung | Listet die Bilder der Galerie (`?provider=`, `?q=`, `?limit=`, `?offset=`) |
| `GET` | `/api/image-gallery/{id}` | Sitzung | Ein Bild (`?source=`) |
| `DELETE` | `/api/image-gallery/{id}` | Sitzung | Löscht ein Bild |
| `POST` | `/api/image-gallery/bulk-delete` | Sitzung | Löscht mehrere Bilder |
| `GET` | `/api/media` | Sitzung | Listet die Medien (`?type=`, `?q=`, `?limit=`, `?offset=`) |
| `GET` | `/api/media/{id}` | Sitzung | Ein Medium |
| `DELETE` | `/api/media/{id}` | Sitzung | Löscht ein Medium |
| `POST` | `/api/media/bulk-delete` | Sitzung | Löscht mehrere Medien |
| `POST` | `/api/skills/upload` | Sitzung | Lädt einen Skill als Datei hoch |
| `GET` | `/api/skills/available-tools` | Sitzung | Listet die für Skills verfügbaren Werkzeuge |
| `GET` | `/api/skills/skillspector/status` | Sitzung | Status des Skill-Spectors |
| `GET` | `/api/credentials/export/` | Sitzung | Exportiert die Credential-Daten |
| `GET` | `/api/missions/v2/remote-targets` | Sitzung | Listet die Remote-Ziele der Missionen |
| `POST` | `/api/internal/missions/sync` | Sitzung | Synchronisiert die internen Missionen |
| `POST` | `/api/a2a/remote-agents/test` | Sitzung | Prüft einen Remote-Agenten (`{"agent_id"}`) |
| `GET` | `/.well-known/agent-card.json` | öffentlich | A2A-Agent-Karte |
| `POST` | `/mcp` | öffentlich | MCP-Endpunkt (Bearer-Token oder Sitzung, im Handler geprüft) |
| `GET` | `/api/unkernel/status` | Sitzung | Status der Unkernel-Brücke |
| `GET` | `/api/unkernel/bridge` | Sitzung | WebSocket der Unkernel-Brücke |
| `GET` | `/api/unkernel/wisp` | Sitzung | Wisp-Schnittstelle der Unkernel-Brücke |
| `POST` | `/api/internal/tool-bridge/` | Sitzung | Führt ein Werkzeug über die interne Bridge aus |
| `GET` | `/api/python-tool-bridge/tools` | Sitzung | Listet die Werkzeuge der Python-Bridge |
| `GET` | `/api/self-tests` | Admin | Selbsttest-Katalog |
| `POST` | `/api/self-tests/` | Admin | Startet einen Selbsttest |
| `GET` | `/api/qr/presets` | Desktop:read | Listet die QR-Vorlagen |
| `POST` | `/api/qr/` | Desktop:write | Erzeugt einen QR-Code (`{"url", "spec", "csv", "content_type", "dry_run"}`) |
| `POST` | `/api/pixel/remove-bg` | Desktop:write | Schneidet ein Bild vom Hintergrund frei (`{"source_path"}` oder `{"source_data"}`) |
| `POST` | `/api/pixel/upscale` | Desktop:write | Vergrößert ein Bild (`{"source_path"}` oder `{"source_data"}`, `{"scale"}`) |
| `GET` | `/api/realtime-speech/audio-devices` | Sitzung | Listet die Audioausgabegeräte |
| `GET` | `/api/realtime-speech/headset` | Sitzung | WebSocket-Brücke zu einem Server-Headset (`?session=`, `?client=`, `?device=`) |
| `POST` | `/api/realtime-speech/progress-audio` | Sitzung | Spielt einen Fortschritts-Ton (`{"session_id", "client_id", "request_id", "kind", "message"}`) |
| `POST` | `/api/realtime-speech/speech-lab/activate` | Sitzung | Aktiviert eine Sprachlabor-Konfiguration |
| `GET` | `/api/cyd/firmware/status` | Sitzung | Status der Display-Firmware |
| `GET` | `/api/cyd/firmware/` | Sitzung | Liefert die Firmware-Datei |
| `POST` | `/api/cyd/firmware/provision` | Sitzung | Provisioniert die Firmware auf dem Display (`{"token", "url"}`) |
| `GET` | `/api/cyd/speak/` | Sitzung | Sprachausgabe des Displays |
| `GET` | `/api/whatsapp/status` | Admin | Status der WhatsApp-Anbindung |
| `GET` | `/api/whatsapp/link` | Admin | Zeigt den Link-Code für die Kopplung |
| `POST` | `/api/whatsapp/link` | Admin | Koppelt ein WhatsApp-Konto (`{"method", "phone"}`) |
| `POST` | `/api/whatsapp/logout` | Admin | Meldet das WhatsApp-Konto ab |
| `POST` | `/api/whatsapp/test` | Admin | Prüft die WhatsApp-Verbindung |

#### Invasion-Artefakte

```http
POST /api/invasion/artifacts/offer
POST /api/invasion/artifacts/upload/
GET  /api/invasion/artifacts/
GET  /api/invasion/tasks/
POST /api/invasion/messages
```

Die Artefakt-Routen nehmen Dateien der Eggs entgegen und liefern sie aus; die
Nachrichten-Route steuert den einzelnen Nest. Alle Routen sind session-geschützt
und nur aktiv, wenn das Invasion Control eingeschaltet ist.

---

## Desktop & Arbeitsflächen

Desktop-Apps, Arbeitsflächen und virtuelle Umgebungen.

### Desktop API

Desktop-Endpunkte verwenden dasselbe Session-/Auth-Modell wie die Web-UI. Schreibende Operationen benötigen Desktop-Admin-/Write-Rechte und beachten `virtual_desktop.readonly`.

#### Desktop-Status
```http
GET  /api/desktop/apps
GET  /api/desktop/widgets
GET  /api/desktop/settings
PUT  /api/desktop/settings
GET  /api/desktop/embed-token
```

`GET /api/desktop/settings` liest die Einstellungen, `PUT /api/desktop/settings` schreibt
sie (`{"key", "value"}` oder `{"settings"}`, optional `revision`). Die Route braucht
`desktop:admin`.

#### Desktop-Chat und Streams
```http
POST /api/desktop/chat
GET /api/desktop/chat/stream
GET /api/desktop/ws
GET /api/agodesk/ws
GET /api/agodesk/media/{bucket}/{path}
GET /api/agodesk/tts/{filename}
POST /api/agodesk/media/upload/
POST /api/agodesk/knowledge/upload/
```

`/api/agodesk/tts/{filename}` liefert eine TTS-Datei ohne Login-Cookie;
`/api/agodesk/media/upload/` und `/api/agodesk/knowledge/upload/` nehmen Dateien
des AgoDesk-Clients entgegen.

`/api/agodesk/ws` nutzt das AgoDesk-JSON-Envelope-Protokoll. Produktionsclients koppeln sich mit `session.start`. Lokale Entwicklung benötigt zusätzlich ein mindestens 32 Zeichen langes `AURAGO_AGODESK_DEV_TOKEN` und den passenden Header `X-AuraGo-Agodesk-Dev-Token` zusammen mit `?insecure_loopback=1`. Nach `session.accepted` speichert AgoDesk `advertised_capabilities` und nutzt die akzeptierte `session_id` als Transport-Session.

Clients mit ausgehandelter Capability `local.agent` können `local.agent.remote_tool` für begrenzte Memory-/Abfrage-Adapter, `local.agent.llm` für einen direkten Provider-Aufruf mit Vault-geschützten Zugangsdaten und `local.agent.turn` zur Fire-and-forget-Synchronisierung von Verlauf und Aktivität nutzen. Nur `local.agent.handoff` startet dabei den vollständigen AuraGo-Agentenloop. LLM-Requests benötigen einen sekundengenauen RFC3339-`client_timestamp`; ohne `provider_id` wird der aktive Hauptprovider verwendet. Vorherige Assistant-Tool-Calls akzeptieren sowohl die flache AuraGo-Form als auch OpenAI-Wire-JSON-Strings in `function.arguments`. LLM-Ergebnisse spiegeln die `request_id` und nutzen `success`, `message`, `error_code` und `error_message`; Remote-Tool-Fehler behalten ihren passenden `.result`-Envelope.

AgoDesk-Chat kann dieselben AuraGo-Webchat-Sessions nutzen, wenn `chat.sessions` ausgehandelt ist:

- `chat.sessions.list` liefert die letzten `sess-*`-Konversationen.
- `chat.session.create` startet New Chat und liefert `chat.session`.
- `chat.session.load` lädt eine Konversation und sichtbare, nicht-interne Nachrichten.
- `chat.message` sollte die AgoDesk-`session_id` und die aktive `conversation_id` senden.
- `chat.cancel` stoppt den aktiven Request und liefert `chat.cancelled`.
- `chat.audio` wird nur gesendet, wenn `chat.audio_events` ausgehandelt ist. AuraGo-generierte TTS-Pfade nutzen `/api/agodesk/tts/<filename>`, damit AgoDesk Audio ohne Web-UI-Login-Cookie abrufen kann. `chat.voice_output` wird nur angeboten, wenn AuraGo-TTS konfiguriert ist.
- `chat.media` wird gesendet, wenn `chat.media_events` ausgehandelt ist, und transportiert Nicht-TTS-Bilder, Audio/Musik, Dokumente, Videos, STL, Links und YouTube-Embeds. Geschützte `/files/...` Assets werden für explizite Buckets wie `images`, `generated_images`, `generated_videos`, `audio`, `documents` und `downloads` auf kurzlebig signierte `/api/agodesk/media/...` URLs umgeschrieben; Clients müssen die gelieferten Query-Parameter beibehalten und Media-Metadaten nach `401` neu laden.
- `chat.voice_output.status` erlaubt AgoDesk, dieselbe `speaker_mode`-Präferenz wie der Webchat zu melden, wenn Sprachausgabe aktiviert oder deaktiviert wird.
- `integrations.webhosts.list` liefert bei ausgehandeltem `integrations.webhosts` dieselbe Integrations-Webhost-Liste wie der Webchat-Integrationen-Drawer.
- `system.warnings.list` und `system.warning.acknowledge` liefern bei ausgehandeltem `system.warnings` die Systemwarnungen des Webchats und den Acknowledge-Flow.

Details zu Payloads und Client-Checkliste stehen im [AgoDesk Backend Protocol](../../agodesk_backend_protocol.md).

#### Remote-Desktop-Proxys
```http
GET /api/desktop/ssh
GET /api/desktop/vnc
```

#### EasyDrag-Flows
```http
GET  /api/desktop/flows
POST /api/desktop/flows/validate
POST /api/desktop/flows/{id}/{test|run|publish|enabled}
```

Bearer-Tokens brauchen `desktop:read` für `GET`, `desktop:write` für `POST /api/desktop/flows/validate` (prüft nur das mitgeschickte Dokument) und `desktop:admin` für jede andere Änderung: Anlegen, Speichern, Test- und Live-Läufe, Veröffentlichen, Ein- und Ausschalten, Testdaten, Geheimnisse, Abbrechen von Läufen und Löschen. Testläufe führen die Tools des Flows auf dem Host aus, und das Veröffentlichen legt Missionen, Cron-Jobs und Webhooks an. Browser-Sitzungen sind davon nicht betroffen. Den Editor beschreibt [EasyDrag](24-easydrag.md).

#### Desktop Software Store
```http
GET /api/desktop/store/catalog
GET /api/desktop/store/apps
POST /api/desktop/store/install
GET /api/desktop/store/operations/{operation_id}
POST /api/desktop/store/apps/{app_id}/{start|stop|restart|update}
DELETE /api/desktop/store/apps/{app_id}?delete_data=false
GET /api/desktop/store/apps/{app_id}/open-url?port_id=web
GET  /api/desktop/store/apps/{app_id}/credentials
POST /api/desktop/store/apps/beszel/companions/agent/config
GET  /api/desktop/store/apps/gods-eye-view/config
PUT  /api/desktop/store/apps/gods-eye-view/config
```

Install-Request:
```json
{
  "app_id": "termix",
  "bind_mode": "local"
}
```

Store-Mutationen geben `202 Accepted` mit einem Operation-Objekt zurück. Poll `/api/desktop/store/operations/{operation_id}`, bis die Operation einen finalen Status erreicht.

#### Code Studio
```http
GET /api/code-studio/status
GET /api/code-studio/files?path=/workspace
GET /api/code-studio/files/list?path=/workspace&limit=200000
GET /api/code-studio/file?path=/workspace/main.go
PUT /api/code-studio/file
PATCH /api/code-studio/file
DELETE /api/code-studio/file?path=/workspace/main.go
POST /api/code-studio/file/copy
POST /api/code-studio/directory
POST /api/code-studio/upload
GET /api/code-studio/download?path=/workspace/main.go
GET /api/code-studio/download?path=/workspace/project&git=1
POST /api/code-studio/exec
GET /api/code-studio/search?q=needle&path=/workspace
GET /api/code-studio/terminal
```

Code-Studio-Pfade werden im Container-Workspace sanitisiert und unter `/workspace` gemountet.

`files/list` liefert die Namen aller Dateien unter einem Ordner, ein JSON-Objekt pro
Zeile. Die letzte Zeile enthält `status` und `complete`; fehlt sie, ist die Liste
abgebrochen. `download` liefert einen Ordner als ZIP-Archiv; `git=1` nimmt `.git` mit.
Listen und Downloads enden innerhalb einer Sekunde, wenn die Anmeldung oder das Token
endet, das ZIP eines Ordners spätestens nach 12 Stunden. Ein abgebrochenes Archiv lässt
sich nicht öffnen.

`file/copy` kopiert eine Datei oder einen Ordner (`{"path", "new_path", "replace"}`). Die
Kopie erscheint erst unter ihrem Namen, wenn sie vollständig ist. Fehlt etwas, gibt es keine
Kopie, und die Antwort ist ein Fehler, zum Beispiel `permission_denied`, `disk_full` oder
`copy_failed`; `missing` nennt dann Anzahl und Pfade (`{"count", "paths"}`). `changed` nennt
Dateien, die sich während der Kopie geändert haben, `skipped` Pipes, Sockets und Geräte. Bis
zum Ende liegt die Kopie in einem versteckten Ordner `.aurago-copy-…`, den Git nicht anzeigt.
`left` nennt ihn, wenn AuraGo ihn nicht entfernen konnte; das holt AuraGo bei der nächsten
Benutzung des Arbeitsbereichs nach.

AuraGo beendet eine laufende Anfrage, sobald eine Einstellung sie nicht mehr erlaubt. Die
Antwort nennt dann den Grund: 403 mit `desktop_disabled`, `desktop_readonly`,
`code_studio_disabled`, `docker_disabled` oder `docker_readonly`. Nach einer Abmeldung oder mit
einem widerrufenen Token ist es 401 `unauthorized`. 503 `interrupted` heißt, dass Du die Anfrage
einfach wiederholen kannst. Steht `may_have_changed` in der Antwort, können sich Dateien oder das
Git-Repository schon geändert haben; lade sie neu. Ein Checkout, das Übernehmen eines Pulls,
Merge, Rebase, Cherry-Pick und Revert, ein neues Projekt und das Zurücknehmen von Änderungen des
Agenten laufen auch nach einer Abmeldung zu Ende.

### Desktop-Dateien API

Dateiflächen des Virtual Desktop. Lesen braucht `desktop:read`, Schreiben
`desktop:write`; die Dateiroute richtet den Scope nach der Methode. Die
Schreibschutzregeln stehen im [Desktop-HTTP- und SDK-Vertrag](../../desktop-api.md).

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/desktop/bootstrap` | Desktop:read | Lädt die Startdaten der Arbeitsfläche |
| `GET` | `/api/desktop/files` | Desktop:read | Listet ein Verzeichnis |
| `GET` | `/api/desktop/file?path=` | Desktop:read | Liest eine Datei (auch `HEAD`) |
| `PUT` | `/api/desktop/file` | Desktop:write | Schreibt eine Datei (`{"path", "content"}`) |
| `PATCH` | `/api/desktop/file` | Desktop:write | Benennt eine Datei um (`{"old_path", "new_path"}`) |
| `DELETE` | `/api/desktop/file?path=` | Desktop:write | Löscht eine Datei |
| `POST` | `/api/desktop/directory` | Desktop:write | Legt ein Verzeichnis an (`{"path"}`) |
| `POST` | `/api/desktop/copy` | Desktop:write | Kopiert eine Datei (`{"source_path", "dest_path"}`) |
| `POST` | `/api/desktop/trash` | Desktop:write | Bewegt Dateien in den Papierkorb oder stellt sie wieder her (`{"paths", "restore", "resolutions"}`) |
| `POST` | `/api/desktop/file-undo` | Desktop:write | Nimmt eine Dateioperation zurück (`{"receipt"}`) |
| `POST` | `/api/desktop/symlink` | Desktop:write | Legt einen symbolischen Link an (`{"target_path", "link_path"}`) |
| `POST` | `/api/desktop/batch-rename` | Desktop:write | Benennt mehrere Dateien um (`{"old_path", "new_name", "operations"}`) |
| `POST` | `/api/desktop/extract` | Desktop:write | Entpackt ein Archiv (`{"path", "dest"}`) |
| `POST` | `/api/desktop/archive` | Desktop:write | Packt Dateien zu einem Archiv (`{"paths", "dest"}`) |
| `GET` | `/api/desktop/archive/list?path=` | Desktop:read | Listet den Inhalt eines Archivs |
| `GET` | `/api/desktop/archive/entry?path=&entry=` | Desktop:read | Liest einen einzelnen Archiveintrag (auch `HEAD`) |
| `GET` | `/api/desktop/folder-size?path=` | Desktop:read | Berechnet die Größe eines Verzeichnisses |
| `GET` | `/api/desktop/search?path=&query=` | Desktop:read | Sucht in der Dateifläche |
| `POST` | `/api/desktop/upload` | Desktop:write | Lädt eine Datei hoch (`multipart/form-data`: `file`, `path`, `unique`) |
| `GET` | `/api/desktop/download?path=` | Desktop:read | Lädt eine Datei herunter (`?inline=1` zeigt sie im Browser) |
| `GET` | `/api/desktop/preview?path=` | Desktop:read | Liefert eine Vorschaudatei (auch `HEAD`) |
| `GET` | `/api/desktop/thumbnail?path=&size=` | Desktop:read | Liefert eine skalierte Vorschaugrafik (64-1024 px, JPEG oder PNG, gecacht, ETag) |

### Desktop-Looper API

Der Looper startet gespeicherte Abläufe im Virtual Desktop. Lesen braucht
`desktop:read`, jede Änderung `desktop:admin`.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/desktop/looper/status` | Desktop:read | Status des Loopers |
| `GET` | `/api/desktop/looper/active` | Desktop:read | Zeigt den laufenden Durchlauf |
| `POST` | `/api/desktop/looper/run` | Desktop:admin | Startet einen Durchlauf |
| `POST` | `/api/desktop/looper/stop` | Desktop:admin | Stoppt den Durchlauf |
| `POST` | `/api/desktop/looper/pause` | Desktop:admin | Pausiert den Durchlauf |
| `POST` | `/api/desktop/looper/resume` | Desktop:admin | Setzt den Durchlauf fort |
| `GET` | `/api/desktop/looper/presets` | Desktop:read | Listet die Presets |
| `POST` | `/api/desktop/looper/presets` | Desktop:admin | Legt ein Preset an |
| `PUT` | `/api/desktop/looper/presets/{id}` | Desktop:admin | Ändert ein Preset |
| `DELETE` | `/api/desktop/looper/presets/{id}` | Desktop:admin | Löscht ein Preset |
| `GET` | `/api/desktop/looper/runs` | Desktop:read | Listet die Durchläufe |
| `GET` | `/api/desktop/looper/runs/{id}` | Desktop:read | Ein Durchlauf mit Protokoll |
| `DELETE` | `/api/desktop/looper/runs/{id}` | Desktop:admin | Löscht einen Durchlauf |

### Desktop-Inhalte API

Apps, Notizen, Galerie, Notizbuch und die kleinen Widgets der Arbeitsfläche.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `POST` | `/api/desktop/shortcuts` | Desktop:write | Legt eine Verknüpfung an (`{"app_id"}` oder `{"dashboard_id"}`) |
| `DELETE` | `/api/desktop/shortcuts?id=` | Desktop:write | Entfernt eine Verknüpfung |
| `GET` | `/api/desktop/notes` | Desktop:read | Liest eine Notiz (`?path=`); `?index=1` listet, `?q=&folder=&tag=` sucht |
| `POST` | `/api/desktop/notes` | Desktop:write | Legt eine Notiz an (`{"path", "title", "content", "folder"}`) |
| `PUT` | `/api/desktop/notes` | Desktop:write | Speichert eine Notiz |
| `PATCH` | `/api/desktop/notes` | Desktop:write | Benennt eine Notiz um (`{"path", "new_path", "update_links"}`) |
| `GET` | `/api/desktop/gallery/metadata` | Desktop:read | Liest die Metadaten eines Bildes (`?path=`) |
| `PUT` | `/api/desktop/gallery/metadata` | Desktop:write | Speichert Beschreibung, Tags und Version |
| `POST` | `/api/desktop/gallery/metadata` | Desktop:admin | Setzt Metadaten im Auftrag des Agenten |
| `GET` | `/api/desktop/gallery/categories` | Desktop:read | Listet die Galerie-Kategorien |
| `PUT` | `/api/desktop/gallery/categories` | Desktop:write | Speichert die Kategorien (`{"categories", "version"}`) |
| `GET` | `/api/desktop/bookshelf` | Desktop:admin | Liest das Notizbuch; die Aktion hängt vom Unterpfad ab |
| `POST` | `/api/desktop/bookshelf` | Desktop:admin | Schreibt ins Notizbuch (Quellen, Sammlungen, Importe) |
| `GET` | `/api/desktop/plant` | Desktop:read | Liest den Zustand der Zimmerpflanze |
| `POST` | `/api/desktop/plant/actions` | Desktop:write | Führt eine Aktion an der Pflanze aus |
| `GET` | `/api/desktop/pets` | Desktop:read | Listet die Haustiere (`?id=`) |
| `POST` | `/api/desktop/pets` | Desktop:write | Führt eine Aktion aus (`?action=`) |
| `DELETE` | `/api/desktop/pets?id=` | Desktop:admin | Entfernt ein Haustier |
| `GET` | `/api/desktop/wallpaper?path=` | Desktop:read | Liefert ein eigenes Hintergrundbild (auch `HEAD`) |
| `GET` | `/api/desktop/workspaces` | Desktop:read | Listet die Arbeitsflächen |
| `POST` | `/api/desktop/workspaces` | Desktop:admin | Legt eine Arbeitsfläche an |
| `GET` | `/api/desktop/teevee/stream?url=` | Desktop:read | Streamt eine Videoquelle |
| `GET` | `/api/desktop/viewer/content?path=&entry=` | Desktop:read | Liefert Inhalt für den Viewer |
| `GET` | `/api/desktop/svg-magic/status` | Desktop:read | Status des SVG-Generators |
| `POST` | `/api/desktop/svg-magic/convert` | Desktop:write | Wandelt eine Eingabe in SVG um |
| `GET` | `/api/desktop/home-assistant/entities` | Desktop:admin | Listet die Home-Assistant-Entitäten |
| `GET` | `/api/desktop/home-assistant/states` | Desktop:admin | Listet die Zustände |
| `POST` | `/api/desktop/home-assistant/switch` | Desktop:admin | Schaltet einen Schalter (`{"entity_id", "state"}`) |
| `GET` | `/api/desktop/fritzbox/overview` | Desktop:admin | Zeigt die Fritz!Box-Übersicht (`?sections=`) |
| `GET` | `/api/desktop/galaxa/highscore` | Sitzung | Liest die Highscore-Liste |
| `POST` | `/api/desktop/galaxa/highscore/submit` | Desktop:write | Meldet einen Score (`{"name", "score", "stage"}`) |
| `GET` | `/api/desktop/storage/` | Desktop:admin | Listet die Speicherquellen und Einhänge |
| `POST` | `/api/desktop/storage/` | Desktop:admin | Legt eine Einhänge- oder Dateiaktion an |
| `DELETE` | `/api/desktop/storage/` | Desktop:admin | Entfernt einen Eintrag |
| `GET` | `/api/desktop/integrations/` | Desktop:admin | Listet die eingebundenen Integrationen |
| `GET` | `/api/ruview/` | Admin | Basis der RuView-Routen; der Unterpfad wählt die Aktion |
| `GET` | `/api/ruview/ui/` | öffentlich | Statische Oberfläche der RuView-Ansicht |
| `GET` | `/api/desktop/logs/download` | Desktop:admin | Lädt das Serverprotokoll herunter |
| `GET` | `/api/desktop/logs/stream` | Desktop:admin | SSE-Live-Tail des Protokolls (`?since=`) |

### Desktop-Büro API

Dokumente, Tabellen und PDF-Ausgabe der Office-Apps.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/desktop/office/document?path=&representation=` | Desktop:read | Liest ein Dokument; `representation=docx` liefert das native Format |
| `GET` | `/api/desktop/office/workbook?path=&representation=` | Desktop:read | Liest eine Tabelle |
| `POST` | `/api/desktop/office/assist` | Desktop:write | Hilfestellung für ein Dokument |
| `POST` | `/api/desktop/office/workbook/assist` | Desktop:read | Hilfestellung für eine Tabelle |
| `GET` | `/api/desktop/office/export?path=&kind=&format=&sheet=` | Desktop:read | Exportiert ein Dokument (`GET`) |
| `POST` | `/api/desktop/office/export` | Desktop:read | Exportiert ein Dokument (`POST`) |
| `POST` | `/api/desktop/office/pdf?path=&overwrite=` | Desktop:read, ohne `path` Desktop:write | Erzeugt eine PDF-Datei |

### Desktop-Fernzugriff API

SFTP, RDP, serielle Ports und Retro-Net. Alle Routen brauchen `desktop:remote`
und zusätzlich die Freigabe des jeweiligen Geräts; `desktop:remote` allein reicht
nicht, wenn das Ziel im Inventar nicht freigegeben ist.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/desktop/sftp/list?device_id=&path=` | Desktop:remote | Listet ein SFTP-Verzeichnis |
| `GET` | `/api/desktop/sftp/stat?device_id=&path=` | Desktop:remote | Fragt die Metadaten einer SFTP-Datei ab |
| `GET` | `/api/desktop/sftp/download?device_id=&path=` | Desktop:remote | Lädt eine SFTP-Datei herunter |
| `POST` | `/api/desktop/sftp/mkdir` | Desktop:remote | Legt ein SFTP-Verzeichnis an (`{"device_id", "path"}`) |
| `POST` | `/api/desktop/sftp/delete` | Desktop:remote | Löscht eine SFTP-Datei (`{"device_id", "path"}`) |
| `POST` | `/api/desktop/sftp/rename` | Desktop:remote | Benennt eine SFTP-Datei um (`{"device_id", "old_path", "new_path"}`) |
| `POST` | `/api/desktop/sftp/copy` | Desktop:remote | Kopiert eine SFTP-Datei (`{"device_id", "src_path", "dst_path"}`) |
| `POST` | `/api/desktop/sftp/move` | Desktop:remote | Verschiebt eine SFTP-Datei (`{"device_id", "src_path", "dst_path"}`) |
| `POST` | `/api/desktop/sftp/upload` | Desktop:remote | Lädt eine Datei per SFTP hoch |
| `POST` | `/api/desktop/sftp/hostkey` | Desktop:remote | Vertraut einem SFTP-Hostkey (`{"device_id", "fingerprint"}`) |
| `POST` | `/api/desktop/rdp/ticket` | Desktop:remote | Holt ein RDP-Ticket (`{"device_id"}`) |
| `POST` | `/api/desktop/rdp/pin/reset` | Desktop:remote | Setzt die RDP-PIN zurück |
| `GET` | `/api/desktop/rdp` | Desktop:remote | Öffnet den RDP-Proxy |
| `GET` | `/api/desktop/serial/ports` | Desktop:admin | Listet die seriellen Ports |
| `GET` | `/api/desktop/serial/connect` | Desktop:admin | Öffnet den seriellen Proxy |
| `GET` | `/api/desktop/retronet/directory` | Desktop:write | Listet die Retro-Net-Geräte |
| `POST` | `/api/desktop/retronet/status` | Desktop:write | Fragt den Retro-Net-Status ab |
| `GET` | `/api/desktop/retronet/connect` | Desktop:write | Öffnet die Retro-Net-Verbindung |
| `POST` | `/api/desktop/remote-agent/probe` | Admin | Prüft, ob AuraGo Remote auf einem Gerät erreichbar ist |
| `POST` | `/api/desktop/remote-agent/install` | Admin | Installiert AuraGo Remote auf einem SSH-Gerät |

Die SFTP- und RDP-Routen tragen die Geräte-ID im Query-Parameter `device_id`; ohne
freigegebenes Gerät antworten sie mit `403`.

### Remote-Control API

Der Remote-Hub verbindet AuraGo mit angemeldeten AuraGo-Remote-Agenten. Die
Routen sind nur registriert, wenn der Hub aktiv ist.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/remote/devices` | Admin | Listet die angemeldeten Geräte |
| `POST` | `/api/remote/devices` | Admin | Legt ein Gerät an |
| `GET` | `/api/remote/devices/{id}` | Admin | Ein Gerät |
| `PUT` | `/api/remote/devices/{id}` | Admin | Ändert ein Gerät (`{"name", "read_only", "allowed_paths", "tags"}`) |
| `DELETE` | `/api/remote/devices/{id}` | Admin | Entfernt ein Gerät |
| `POST` | `/api/remote/devices/{id}/approve` | Admin | Gibt ein angemeldetes Gerät frei |
| `POST` | `/api/remote/devices/{id}/reject` | Admin | Lehnt ein angemeldetes Gerät ab |
| `POST` | `/api/remote/devices/{id}/revoke` | Admin | Widerruft die Freigabe eines Geräts |
| `POST` | `/api/remote/enroll` | Admin | Startet die Registrierung (`{"device_name"}`) |
| `GET` | `/api/remote/audit` | Admin | Audit-Protokoll (`?device_id=`) |
| `GET` | `/api/remote/platforms` | Admin | Verfügbare Agent-Binaries |
| `GET` | `/api/remote/download/` | Admin | Lädt ein Agent-Binary herunter (`?name=`) |
| `GET` | `/api/remote/ws` | öffentlich | WebSocket des Remote-Hubs (eigene Schlüssel-Authentifizierung) |

### Desktop-Studios API

Die Kreativ-Apps der Arbeitsfläche. Alle Routen sind Prefix-Router: Der Unterpfad
wählt die Aktion.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/desktop/video-studio` | Desktop:read | Basis der Video-Studio-Routen |
| `GET` | `/api/desktop/video-studio/status` | Desktop:read | Status des Video-Studios |
| `GET` | `/api/desktop/video-studio/voices` | Desktop:read | Listet die verfügbaren Stimmen |
| `GET` | `/api/desktop/video-studio/projects` | Desktop:read | Listet die Projekte |
| `POST` | `/api/desktop/video-studio/projects` | Desktop:write | Legt ein Projekt an |
| `GET` | `/api/desktop/video-studio/jobs` | Desktop:read | Listet die Renderaufträge |
| `POST` | `/api/desktop/video-studio/jobs/{id}/cancel` | Desktop:write | Bricht einen Renderauftrag ab |
| `GET` | `/api/desktop/flow-runtime` | Desktop:read | Zustand der Flow-Laufzeit |
| `GET` | `/api/desktop/mailer/` | Desktop:admin | Mailer-Übersicht und Konten |
| `POST` | `/api/desktop/mailer/accounts/create` | Desktop:admin | Legt ein Mailkonto an |
| `GET` | `/api/desktop/mailer/oauth/start` | Desktop:admin | Startet den OAuth-Flow des Mailers |
| `GET` | `/api/desktop/mailer/oauth/callback` | Desktop:admin | Ende des OAuth-Flows des Mailers |
| `GET` | `/api/desktop/store/logos/{slug}.png` | Sitzung | Liefert das Logo eines Store-Eintrags |
| `GET` | `/api/desktop/chibi-sensei/` | Desktop:read | Chibi-Sensei-Daten (Details im [Chibi-Sensei-Handbuch](../../chibi-sensei.md)) |
| `GET` | `/api/desktop/aura-saga/meta` | Desktop:read | Metadaten von Aura Saga |
| `GET` | `/api/desktop/aura-saga/ai/model` | Desktop:admin | Modellwahl von Aura Saga |
| `PUT` | `/api/desktop/aura-saga/ai/model` | Desktop:admin | Speichert die Modellwahl |
| `POST` | `/api/desktop/aura-saga/ai/window` | Desktop:write | Fensteraktion in Aura Saga |
| `POST` | `/api/desktop/aura-saga/ai/talk` | Desktop:write | Dialog in Aura Saga |
| `POST` | `/api/desktop/aura-saga/ai/intent` | Desktop:write | Absichtserkennung in Aura Saga |
| `POST` | `/api/desktop/aura-saga/narrate` | Desktop:write | Erzählt eine Aura-Saga-Story |
| `GET` | `/api/desktop/beyond/meta` | Desktop:read | Metadaten von Beyond |
| `GET` | `/api/desktop/beyond/model` | Desktop:admin | Modellwahl von Beyond |
| `PUT` | `/api/desktop/beyond/model` | Desktop:admin | Speichert die Modellwahl |
| `POST` | `/api/desktop/beyond/stuhkreis/cast` | Desktop:write | Besetzt den Stuhlkreis |
| `POST` | `/api/desktop/beyond/stuhkreis/start` | Desktop:write | Startet den Stuhlkreis |
| `POST` | `/api/desktop/beyond/robinson/start` | Desktop:write | Startet einen Robinson-Lauf |
| `GET` | `/api/desktop/beyond/run/{id}` | Desktop:read | Liest einen Beyond-Lauf (`?since=`) |
| `POST` | `/api/desktop/beyond/run/{id}/stop` | Desktop:read | Stoppt einen Beyond-Lauf |
| `GET` | `/api/desktop/homedash/` | Desktop:admin | HomeDash-Dashboard |
| `GET` | `/api/desktop/tubewatch/` | Desktop:read | TubeWatch-Kanäle und Einstellungen |
| `POST` | `/api/desktop/chess/agent-move` | Desktop:write | Spielt einen Schachzug für den Agenten |
| `POST` | `/api/desktop/chess/commentary` | Desktop:write | Erzeugt die Schachkommentar-Datei |

### Code Studio API

Alle Routen dieser App. Sie arbeiten in dem Arbeitsbereich, den der Header
`X-Code-Studio-Workspace` oder `?ws=` nennt, ohne Angabe im lokalen. Pfade beginnen mit
`/workspace`. Git-Routen nehmen mit `?repo=` ein Repository in einem Unterordner. Für einen
SSH-Arbeitsbereich braucht ein API-Token Desktop:admin. Jede abgelehnte Anfrage liefert
`{"error", "code"}`; `code` bleibt gleich, der Text nicht.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/code-studio/lsp?lang=` | Desktop:write | WebSocket-Brücke zu einem Sprachserver (`go`, `typescript`, `python`, `cpp`) |
| `GET` | `/api/code-studio/dap?adapter=&session=` | Desktop:write | WebSocket-Brücke zu einem Debugger (`go`, `python`, `node`) |
| `GET` | `/api/code-studio/debug/source?session=&path=` | Desktop:write | Eine Datei außerhalb des Arbeitsbereichs, in der das debuggte Programm angehalten hat |
| `GET` | `/api/code-studio/ports` | Desktop:read | Ports, auf denen Programme des Arbeitsbereichs lauschen |
| `GET` | `/api/code-studio/tools` | Desktop:read | Werkzeuge des Arbeitsbereichs, `?refresh=1` sieht neu nach |
| `GET` | `/api/code-studio/drafts/key` | Desktop:write | Schlüssel für die Entwürfe, die der Browser aufhebt |
| `POST` | `/api/code-studio/start` | Desktop:write | Macht den Container des lokalen Arbeitsbereichs bereit; `{"replace": true}` ersetzt ihn (dann Desktop:admin) |
| `POST` | `/api/code-studio/container/update` | Desktop:admin | Lädt das aktuelle Image und erneuert den Container |
| `GET` | `/api/code-studio/runs` | Desktop:read | Listet gestartete Programme, Testläufe und Klone |
| `POST` | `/api/code-studio/runs` | Desktop:write | Startet ein Programm (`{"kind", "command", "cwd", "name", "env", "request"}`). Dieselbe `request` (8 bis 64 Buchstaben, Ziffern, `-`, `_`) ergibt denselben Lauf |
| `DELETE` | `/api/code-studio/runs/{id}` | Desktop:write | Vergisst einen beendeten Lauf samt Ausgabe |
| `POST` | `/api/code-studio/runs/{id}/stop` | Desktop:write | Beendet einen Lauf mit allem, was er gestartet hat; bei einem beendeten Lauf mit `left.can_end` das, was von ihm übrig ist |
| `GET` | `/api/code-studio/runs/{id}/stream?from=` | Desktop:write | WebSocket: Ausgabe ab einem Byte, Eingabe, Größe, Ende |
| `POST` | `/api/code-studio/ports/{port}/open` | Desktop:write | Gibt eine abgeschottete Adresse für den Port eines Programms im Arbeitsbereich aus |
| `POST` | `/api/code-studio/projects` | Desktop:write | Legt ein Projekt aus einer Vorlage an (`{"template", "name", "dir", "git_init"}`) |
| `GET` | `/api/code-studio/projects/publish?dir=` | Desktop:read | Nennt die Rechte, die eine Desktop-App vor dem Veröffentlichen verlangt, und `revision`, den Stand von `manifest.json` |
| `POST` | `/api/code-studio/projects/publish` | Desktop:admin | Veröffentlicht ein Projekt als Desktop-App (`{"dir", "permissions", "revision"}`); mit einer anderen `revision` antwortet AuraGo `app_manifest_changed` |
| `POST` | `/api/code-studio/clone` | Desktop:write | Klont ein Repository; die Antwort ist ein Lauf (`{"url", "dir", "branch"}`) |
| `GET` | `/api/code-studio/history?path=` | Desktop:read | Listet die aufgehobenen Fassungen einer Datei |
| `GET` | `/api/code-studio/history/{id}` | Desktop:read | Zeigt eine Fassung |
| `POST` | `/api/code-studio/history/restore` | Desktop:write | Stellt eine Fassung wieder her (`{"id", "expected_sha"}`) |
| `DELETE` | `/api/code-studio/history?path=` | Desktop:write | Löscht den Verlauf einer Datei, ohne `path` den des Arbeitsbereichs |
| `GET` | `/api/code-studio/checkpoints` | Desktop:read | Listet die Rücksetzpunkte des Arbeitsbereichs oder die einer Datei (`?path=`) |
| `POST` | `/api/code-studio/checkpoints` | Desktop:write | Legt einen Rücksetzpunkt an, bevor Aura Dateien ändert |
| `GET` | `/api/code-studio/checkpoints/{id}` | Desktop:read | Zeigt, was sich seit einem Rücksetzpunkt geändert hat; `?path=` für eine Datei |
| `POST` | `/api/code-studio/checkpoints/{id}/restore` | Desktop:write | Setzt Dateien auf diesen Stand zurück (`{"paths", "force"}`) |
| `DELETE` | `/api/code-studio/checkpoints/{id}` | Desktop:write | Löscht einen Rücksetzpunkt |
| `GET` | `/api/code-studio/conversations` | Desktop:admin | Listet die Gespräche mit Aura in diesem Arbeitsbereich |
| `GET` | `/api/code-studio/conversations/{id}` | Desktop:admin | Zeigt ein Gespräch |
| `DELETE` | `/api/code-studio/conversations/{id}` | Desktop:write | Löscht ein Gespräch |
| `POST` | `/api/code-studio/ai/complete` | Desktop:write | Schlägt Text an der Schreibmarke vor |
| `POST` | `/api/code-studio/ai/edit` | Desktop:write | Ändert markierte Zeilen nach einer Anweisung |
| `POST` | `/api/code-studio/ai/commit-message` | Desktop:write | Schlägt eine Commit-Nachricht für die vorgemerkten Änderungen vor |
| `POST` | `/api/code-studio/ai/review` | Desktop:write | Prüft Änderungen und liefert Funde mit Datei und Zeile (`{"scope", "base"}`) |
| `POST` | `/api/code-studio/ai/pull-request` | Desktop:write | Entwirft Titel und Text eines Pull Requests |
| `GET` | `/api/code-studio/git/repositories` | Desktop:read | Listet die Repositories im Arbeitsbereich |
| `GET` | `/api/code-studio/git/status` | Desktop:read | Git-Status des Arbeitsbereichs |
| `GET` | `/api/code-studio/git/diff` | Desktop:read | Git-Diff |
| `POST` | `/api/code-studio/git/programs` | Desktop:write | Erlaubt die Programme aus den Einstellungen eines Repositorys oder lehnt sie ab (`{"programs_id", "allow"}`) |
| `POST` | `/api/code-studio/git/commit` | Desktop:write | Legt einen Commit an |
| `POST` | `/api/code-studio/git/undo-commit` | Desktop:write | Nimmt den letzten Commit zurück, die Änderungen bleiben (`{"head", "branch"}`) |
| `POST` | `/api/code-studio/git/sync` | Desktop:write | Holt, zieht, überträgt oder veröffentlicht einen Branch (`{"action", "remote", "branch", "upstream", "head"}`) |
| `GET` | `/api/code-studio/git/remote` | Desktop:read | Listet die Remotes |
| `POST` | `/api/code-studio/git/remote` | Desktop:write | Fügt einen Remote hinzu, ändert oder entfernt ihn (`{"action", "name", "url"}`) |
| `GET` | `/api/code-studio/git/tag` | Desktop:read | Listet die Tags |
| `POST` | `/api/code-studio/git/tag` | Desktop:write | Legt einen Tag an, löscht oder überträgt ihn (`{"action", "name", "hash", "message", "remote"}`) |
| `POST` | `/api/code-studio/git/resolve` | Desktop:write | Löst den Konflikt einer Datei (`{"path", "action"}`: `ours`, `theirs`, `mark`, `delete`) |
| `GET` | `/api/code-studio/git/branch` | Desktop:read | Listet die Branches |
| `POST` | `/api/code-studio/git/branch` | Desktop:write | Erstellt, wechselt oder löscht einen Branch |
| `POST` | `/api/code-studio/git/identity` | Desktop:write | Setzt Name und E-Mail (`{"name", "email"}`) |
| `GET` | `/api/code-studio/git/log` | Desktop:read | Commit-Protokoll |
| `POST` | `/api/code-studio/git/stage` | Desktop:write | Merkt Dateien für den Commit vor (`{"paths"}`) |
| `POST` | `/api/code-studio/git/unstage` | Desktop:write | Nimmt vorgemerkte Dateien wieder heraus (`{"paths"}`) |
| `POST` | `/api/code-studio/git/stage-content` | Desktop:write | Merkt einen Teil einer Datei vor (`{"path", "expected_blob", "content"}`) |
| `POST` | `/api/code-studio/git/discard` | Desktop:write | Verwirft Änderungen (`{"paths"}`) |
| `POST` | `/api/code-studio/git/init` | Desktop:write | Initialisiert ein Repository |
| `GET` | `/api/code-studio/git/show` | Desktop:read | Zeigt ein Objekt aus dem Repository |
| `GET` | `/api/code-studio/git/file?ref=&path=` | Desktop:read | Liefert eine Datei unverändert aus einem Commit oder dem Index |
| `GET` | `/api/code-studio/git/blame` | Desktop:read | Zeigt die Zeilenherkunft |
| `GET` | `/api/code-studio/git/graph` | Desktop:read | Commits mit ihren Marken, von allen Branches oder von einem (`?branch=`) |
| `GET` | `/api/code-studio/git/operation` | Desktop:read | Der wartende Merge, Rebase, Cherry-Pick oder Revert; `?ref=` vergleicht einen Branch |
| `POST` | `/api/code-studio/git/operation` | Desktop:write | Startet, setzt fort, überspringt oder bricht ab (`{"kind", "action", "head", "ref"}`) |
| `POST` | `/api/code-studio/git/checkout` | Desktop:write | Checkt einen Commit ohne Branch aus (`{"hash"}`) |
| `POST` | `/api/code-studio/git/fetch` | Desktop:write | Holt von einem Remote (`{"remote", "unshallow"}`) |
| `GET` | `/api/code-studio/git/stash` | Desktop:read | Listet die Stashes |
| `POST` | `/api/code-studio/git/stash` | Desktop:write | Sichert, wendet an, verwirft oder holt einen Stash zurück (`{"action", "hash"}`) |
| `POST` | `/api/code-studio/preview` | Desktop:read | Gibt ein Vorschau-Token für `{"path"}` aus |
| `GET` | `/api/code-studio/workspaces` | Desktop:read | Listet die Arbeitsbereiche |
| `POST` | `/api/code-studio/workspaces` | Desktop:write | Legt einen Arbeitsbereich an |
| `DELETE` | `/api/code-studio/workspaces/{id}` | Desktop:write | Löscht einen Arbeitsbereich |
| `POST` | `/api/code-studio/workspaces/{id}/connect` | Desktop:write | Verbindet einen Arbeitsbereich |
| `GET` | `/api/code-studio/remote/devices` | Desktop:read | Listet die erreichbaren SSH-Geräte |
| `POST` | `/api/code-studio/remote/devices` | Desktop:write | Legt ein SSH-Gerät an |
| `POST` | `/api/code-studio/remote/trust` | Desktop:write | Vertraut einem SSH-Hostkey (`{"device_id", "fingerprint"}`) |
| `GET` | `/api/code-studio/remote/browse` | Desktop:read | Zeigt die Ordner eines SSH-Geräts |

**Programme eines Repositorys.** Die Einstellungen eines Repositorys können Programme
nennen, die Git zum Vergleichen oder Umwandeln von Dateien startet. Geschrieben haben kann
sie, wer das Projekt gemacht hat. Deshalb führt Code Studio sie nicht aus, nur um etwas
anzuzeigen. `git/status` nennt sie in `programs` (`{"name", "kind", "command"}`) mit
`programs_count`, `programs_id` und `programs_state`: `ask`, `allowed`, `refused` oder leer.
`POST git/programs` beantwortest Du mit der `programs_id`, die Du gesehen hast; hat sich die
Liste geändert, kommt `409 git_programs_changed`. Programme aus Deinen eigenen
Git-Einstellungen, git-lfs und git-crypt brauchen keine Zustimmung. Befehle, die Du selbst
startest, etwa ein Commit oder ein Checkout, führen Hooks und Filter aus wie Git im Terminal.
In ein Submodul schaut Code Studio nie hinein: Seine Änderungen siehst Du, wenn Du es in der
Liste der Repositories auswählst. Ein Eintrag mit
`"kind": "path"` ist kein Programm, sondern eine Datei, aus der das Repository weitere
Einstellungen liest. Weil sich so eine Datei jederzeit ändern kann, zeigt Code Studio ohne
Deine Zustimmung keine Änderungen an (`programs_blocked`). Löschst, verschiebst oder ersetzt Du
einen Ordner in Code Studio, gilt die Zustimmung für die Repositorys darin nicht mehr. Ein
Repository, das seine Dateien laut Einstellungen in einem anderen Ordner hat, öffnet Code
Studio nicht: `409 git_files_elsewhere`.

**Nichts wird stillschweigend ersetzt.** Bevor ein Checkout, ein Wechsel, ein Pull, ein
Merge, ein Rebase, ein Cherry-Pick, ein Revert, ein Stash oder ein Verwerfen Dateien
schreibt, sucht Code Studio nach Dateien von Dir, die im Weg sind, auch nach solchen, die Git
ignoriert. Die Antwort ist dann `409 git_would_overwrite` mit `files` (`{"count", "paths"}`,
höchstens 20 Namen), und nichts ist verändert. `skip` und `abort` legen Deine Änderungen seit
dem Start im lokalen Verlauf ab (`kept`). Kann der Verlauf eine davon nicht aufnehmen, werden
sie mit den Namen der Dateien abgelehnt. Auch Änderungen, die Du mit
`git update-index --assume-unchanged` vor Git verbirgst, bleiben erhalten.

**Konflikte.** `continue` und ein Commit, der einen Merge beendet, liefern
`409 git_conflict_markers` mit `files`, solange eine Datei noch die Marken ihres Konflikts
enthält. Mit `"as_is": true` nimmst Du die Dateien, wie sie sind.

**Flache Klone.** Braucht eine Operation Commits, die nicht heruntergeladen wurden, ist die
Antwort `409 git_history_incomplete`. `POST git/fetch` mit `"unshallow": true` holt sie.

**Debugger auf einem SSH-Host.** Der Container hat die Debugger für Go, Python und Node. Auf
einem SSH-Host nimmt Code Studio, was Du installiert hast, und danach, was es in
`~/.local/share/aurago` findet (`bin/dlv`, `debugpy` und `js-debug`). Von sich aus installiert es
nichts. Für einen SSH-Arbeitsbereich enthält `tools` das Feld `debuggers`: den Ordner (`folder`) und
für `dlv`, `debugpy` und `js_debug` jeweils die `version` und einen Befehl (`command`), den Du im
Terminal des Hosts startest. Die Befehle laden dieselben Versionen, die der Container hat. Bei
debugpy und js-debug vergleichen sie den Download mit einer festen Prüfsumme (`sha256`). Delve
veröffentlicht keine Prüfsumme für einen Download: Go baut es aus dem Quelltext und prüft diesen
gegen seine öffentliche Prüfsummen-Datenbank.

Was in diesem Ordner liegt, läuft mit Deinen Rechten. Deshalb startet Code Studio es nicht, wenn
der Ordner, etwas darin oder ein Ordner darüber bis zu Deinem Home-Ordner ein Link ist, jemand
anderem gehört oder von anderen beschrieben werden kann. `refused` nennt dann den Grund
(`reason`: `link`, `owner`, `writable` oder `unchecked`), den Pfad (`path`) und bei `writable` einen
Befehl (`command`), der es behebt. Zugriffslisten, wie macOS sie hat, werden nicht angesehen. Auf
einem Host mit mehreren Benutzern kann dort jeder den Port erreichen, den Node für seinen Debugger
öffnet; ihn schützt nur eine geheime Adresse.

**Quelltext von Bibliotheken.** `debug/source` liefert `path`, `content` und `truncated` (immer
`false`) zu einer Datei außerhalb des Arbeitsbereichs. Der Debugger muss sie in dieser Sitzung genannt
haben, zum Beispiel weil das Programm dort angehalten hat: Ein Pfad, den nur die Seite geschickt
hat, zählt nicht, und auch keiner unter einem Ordner aus den Starteinstellungen, etwa aus
`substitutePath` oder `pathMappings`. Die Sitzung muss offen sein und zu Deiner Anmeldung und
diesem Arbeitsbereich gehören. Dateien, die Zugangsdaten enthalten können, werden nie gezeigt, auch
nicht über einen Link. Dateien über 2 MiB sind `413 file_too_large`, andere Ablehnungen beginnen
mit `debug_source_`.

**Ports eines debuggten Programms.** Ein Port in `ports` hat `run_id`, wenn ein Lauf ihn geöffnet
hat, und `debug_session`, wenn es ein Programm war, das Du gerade debuggst. Der Port des Debuggers
selbst steht nicht in der Liste. Ebenso fehlt ein Port ab 32768, den ein debuggtes Programm auf
`127.0.0.1` öffnet, weil ihn nichts von dem des Debuggers unterscheidet.

### OpenSCAD API

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `GET` | `/api/openscad/status` | Desktop:read | Status des OpenSCAD-Containers |
| `POST` | `/api/openscad/render` | Desktop:write | Startet ein Rendering |
| `GET` | `/api/openscad/jobs/{id}` | Desktop:read | Status eines Renderauftrags |
| `GET` | `/api/openscad/jobs/{id}/files/{file}` | Desktop:read | Datei eines Renderauftrags (`?download=1`) |
| `POST` | `/api/openscad/jobs/{id}/save` | Desktop:write | Speichert das Ergebnis im Workspace |

### WasBas API

Der BASIC-Dialekt der AuraGo-Skriptsprache. `check` und `build` nehmen die
Projektdateien im Body entgegen (`{"files": [{"path", "text"}], "entry"}`).
Alle Routen brauchen `desktop:read`.

| Methode | Pfad | Schutz | Zweck |
|---------|------|--------|-------|
| `POST` | `/api/wasbas/check` | Desktop:read | Prüft ein Projekt und liefert Diagnose und Symbolindex |
| `POST` | `/api/wasbas/build` | Desktop:read | Baut ein Projekt (`{"profile", "simd"}` sind optional) |
| `POST` | `/api/wasbas/format` | Desktop:read | Formatiert Quelltext (`{"path", "text"}`) |
| `GET` | `/api/wasbas/reference` | Desktop:read | Liefert die Sprachreferenz (`?lang=`) |
| `GET` | `/api/wasbas/examples` | Desktop:read | Listet die Beispiele (`?lang=`) |
| `GET` | `/api/wasbas/examples/{id}` | Desktop:read | Liefert ein Beispiel (`?lang=`) |
| `GET` | `/api/wasbas/asset` | Desktop:read | Liefert eine Asset-Datei (`?path=`) |
| `GET` | `/api/wasbas/save?root=` | Desktop:read | Liest den gespeicherten Projektstand |
| `PUT` | `/api/wasbas/save?root=` | Desktop:read | Speichert den Projektstand |
| `GET` | `/api/desktop/wasbas/runner` | Desktop:read | Startet ein WasBas-Programm im Desktop (`?transport=1`) |

### Desktop-Workspace-API

Im [Desktop-HTTP- und SDK-Vertrag](../../desktop-api.md) findest du die Regeln für Schreibschutz, Berechtigungen, versionierte Dateizugriffe, Konfliktabfragen, Archivvorschauen und Sitzungskompatibilität.

### Desktop Log API

```http
GET  /api/desktop/logs/files
GET  /api/desktop/logs/tail
GET  /api/desktop/logs/stream        # SSE Live-Tail
GET  /api/desktop/logs/search
GET  /api/desktop/logs/download      # im Desktop-Read-only-Modus HTTP 403
```

### Launchpad API

Verwaltet die URL-Sammlungen der Launchpad-Desktop-App (Kapitel 4). Lesen braucht eine angemeldete Sitzung, Mutationen folgen den üblichen Origin-/CSRF-Regeln. `launchpad_path` (Kapitel 18) legt den Speicherort fest.

```http
GET    /api/launchpad/links            # Alle Links
POST   /api/launchpad/links            # Link anlegen
GET    /api/launchpad/links/{id}       # Einzelnen Link
PUT    /api/launchpad/links/{id}       # Link ändern
DELETE /api/launchpad/links/{id}       # Link löschen
GET    /api/launchpad/categories       # Kategorien listen
GET    /api/launchpad/icons/search     # Icon-Katalog durchsuchen
GET    /api/launchpad/icons/asset      # Katalog-Icon ausliefern
POST   /api/launchpad/icons/download   # Icon herunterladen und cachen
```

### Tresor API

Nur für einen aktivierten, gültigen Browser-Admin-Login. `Authorization`-Header werden abgelehnt, unsicheres Fern-HTTP ebenfalls (direktes Localhost bleibt erlaubt). Mutationen verlangen `Origin`, Record-/Header-Revisionen und liefern `Cache-Control: no-store`. Der Server speichert ausschließlich opaken Ciphertext und Key-Envelopes in `data/tresor.db` — Klartext und Passwörter verlassen den Browser nie.

```http
GET    /api/desktop/tresor             # Safe-Status (eingerichtet, Revision)
POST   /api/desktop/tresor             # Einmaliges Einrichten (Header)
PUT    /api/desktop/tresor             # Headervorgang (z. B. Passwortwechsel)
GET    /api/desktop/tresor/items       # Verschlüsselte Einträge listen
POST   /api/desktop/tresor/items       # Eintrag anlegen
GET    /api/desktop/tresor/items/{id}  # Eintrag (Ciphertext) lesen
PUT    /api/desktop/tresor/items/{id}  # Neue Revision schreiben
DELETE /api/desktop/tresor/items/{id}  # Eintrag löschen
```

Details zum Speicher- und Sicherheitsvertrag: [documentation/tresor.md](../../tresor.md).

### Virtual Computers API

```http
GET    /api/virtual-computers/setup/status
POST   /api/virtual-computers/setup/preflight
POST   /api/virtual-computers/setup/install
POST   /api/virtual-computers/setup/repair
GET    /api/virtual-computers/status
GET    /api/virtual-computers/templates
GET    /api/virtual-computers/volumes
POST   /api/virtual-computers/volumes
GET    /api/virtual-computers/volumes/{id}
POST   /api/virtual-computers/storage/test
POST   /api/virtual-computers/storage/switch/preview
POST   /api/virtual-computers/storage/switch/authorize
GET    /api/virtual-computers/tasks
POST   /api/virtual-computers/tasks
GET    /api/virtual-computers/tasks/{id}
DELETE /api/virtual-computers/tasks/{id}
GET    /api/virtual-computers/machines
POST   /api/virtual-computers/machines
```

Maschinenspezifische Aktionen liegen unter `/api/virtual-computers/machines/{id}/`,
darunter Screenshots, Publish, Fork, Save, Exec, VNC, TTY und Agent-Kanäle.
VNC und TTY sind WebSocket-Endpunkte und benötigen Desktop-Schreibrechte;
boringd-Credentials und private Upstream-URLs bleiben serverseitig.

`GET /api/virtual-computers/volumes` listet die Volumes, `POST` legt ein Volume an;
`GET /api/virtual-computers/machines` listet die Maschinen, `POST` legt eine an. Beide
Routen brauchen `desktop:read` zum Lesen und `desktop:write` zum Schreiben.

Der Speichermodus-Wechsel antwortet mit HTTP 409 (`storage_switch_required`),
solange Volumes existieren und kein gültiger `X-AuraGo-Storage-Switch-Token`
von `storage/switch/authorize` mitgeliefert wird.

#### Workspaces
```http
GET    /api/virtual-computers/workspaces
POST   /api/virtual-computers/workspaces
GET    /api/virtual-computers/workspaces/{id}
DELETE /api/virtual-computers/workspaces/{id}
```

`GET` listet die Workspaces (`?include_closed=true` schließt geschlossene ein),
`POST` legt einen an (`{"name", "owner", "persistent", "ttl_seconds", "volume_id"}`).
`GET /api/virtual-computers/workspaces/{id}` liefert die Details, `DELETE` beendet
den Workspace. Unter dem Pfad liegen weitere Aktionen (`/events`, `/desktop/status`,
`/jobs`, `/browser-sessions`, `/credential-grants`, `/checkpoint`).

#### Legacy-Volume-Import
```http
POST   /api/virtual-computers/legacy-volume-imports
DELETE /api/virtual-computers/legacy-volume-imports/{id}
POST   /api/virtual-computers/legacy-volume-imports/{id}/confirm
```

`POST` auf der Basisroute liefert eine Vorschau (`{"source_volume_id", "paths"}`) und
verlangt eine Bestätigung. `DELETE` bricht einen Import ab,
`POST …/confirm` bestätigt ihn (`{"ttl_seconds"}`). Alle drei Routen brauchen
`desktop:admin`.

### System World API

Speist die Systemwelt-App (Kapitel 4) mit bereinigten Auszügen und Turm-Stimme. Stichproben greifen nie auf Tool-/interne Turns, Denkblöcke oder registrierte Secrets zu; es gibt kein LLM, kein SSE, kein Caching und keine Text-Logs.

```http
POST /api/desktop/system-world/voice             # kurzer Sprachclip (Desktop-Admin für Bearer-Clients)
GET  /api/desktop/system-world/memory-artifacts  # max. 8 Auszüge à 96 Zeichen, 4-s-Cooldown → sonst 429
GET  /api/desktop/system-world/snapshot
GET  /api/desktop/system-world/history
GET  /api/desktop/system-world/events
GET  /api/desktop/system-world/entity
POST /api/desktop/system-world/actions           # bestätigte Terminal-Aktionen, Desktop-Admin
```

Aktionen laufen einzeln (409, wenn eine pending ist) und sind ratenbegrenzt (429).

### EvoMap API

```http
GET  /api/evomap/status
POST /api/evomap/test
POST /api/evomap/register
```

Registrierungs- und Statusantworten sind bereinigt. EvoMap-Payloads gelten als
nicht vertrauenswürdige externe Daten; der aktuelle MVP aktiviert keine Publish-,
Report- oder Bounty-Mutationen.

---

### FindIt API

Inventar für Teile, Geräte und Lagerorte. Lesen braucht `desktop:read`, Befehle und Importe `desktop:write`; `/settings` braucht den Admin-Scope. Jeder Schreibzugriff aus dem Browser braucht eine Same-Origin-Anfrage, sonst antwortet die API mit 403 `forbidden_origin`.

```http
GET    /api/desktop/findit/status                    # aktiv, Read-only, die Bestände im Inventar
GET    /api/desktop/findit/catalog                   # die Felder, die Vorlagen und die Lagerorte
POST   /api/desktop/findit/query                    # eine lesende Suche
POST   /api/desktop/findit/command                  # ein Schreibbefehl mit einer Request-ID
POST   /api/desktop/findit/import/preview           # eine lesende CSV-Vorschau
POST   /api/desktop/findit/import                   # der CSV-Import
GET    /api/desktop/findit/export?entity=&project_id= # der CSV-Export
GET    /api/desktop/findit/images/{id}               # das Foto eines Eintrags
GET    /api/desktop/findit/images/{id}/thumbnail     # sein Vorschaubild
POST   /api/desktop/findit/settings                 # nur für Admins; speichert die FindIt-Einstellungen
```

Eine Leseanfrage, die die Policy nicht mehr erlaubt, antwortet mit 403 `policy_changed`; ein abgeschaltetes FindIt mit 403 `findit_disabled`, ein schreibgeschütztes mit 403 `findit_readonly` und ein nicht bereiter Store mit 503 `unavailable`. Siehe [FindIt](../../findit.md).

---

### Homepage-Vorlagen API

Die Design-Vorlagen von Homepage Studio. Katalog und Vorschauen sind nur lesbar; das Auswählen einer Vorlage schreibt ihre `DESIGN.md` in ein Projekt und braucht `desktop:write`.

```http
GET  /api/homepage/designs                    # der Vorlagenkatalog
GET  /api/homepage/designs/{id}               # eine Vorlage mit ihrer DESIGN.md
GET  /api/homepage/designs/{id}/preview?variant=light   # das Vorschaubild (light, sepia, ...)
POST /api/homepage/designs/select             # bindet eine Vorlage an ein Projekt (design_id, project_id)
```

Die übrigen Homepage-Routen (die Projekte selbst, die Sites und das Deployment) gehören zum Homepage-Vertrag in [Kapitel 8](08-integrations.md).

---

## Fehlerbehandlung

Die API verwendet standard HTTP-Statuscodes:

| Code | Bedeutung |
|------|-----------|
| 200 | OK |
| 400 | Bad Request |
| 401 | Unauthorized |
| 403 | Forbidden |
| 404 | Not Found |
| 500 | Internal Server Error |

**Fehler-Antwort:**
```json
{
  "error": "Beschreibung des Fehlers"
}
```

---

## Weiterführende Links

- [Chat-Commands](20-chat-commands.md) – Alternative API via Chat
- [Mission Control](11-missions.md) – Automatisierung
- [Sicherheit](14-security.md) – Authentifizierung & Vault

---

**Vorheriges Kapitel:** [Kapitel 20: Chat-Commands](./20-chat-commands.md)
**Nächstes Kapitel:** [Kapitel 22: Interne Tools](./22-internal-tools.md)
