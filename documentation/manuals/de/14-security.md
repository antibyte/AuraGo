# Kapitel 14: Sicherheit

<p align="center">
  <a href="../images/manual-security.webp"><img src="../images/manual-security.webp" width="560" alt="AuraGo-Gopher neben einem Messing-Tresor, das Danger-Zone-Hebel ist aus"></a>
</p>

Vault zu, Jail an, Danger Zone bewusst. Persönlichkeit ändert daran nichts.

> Stand: 12. Dezember 2026

> [!CAUTION]
> AuraGo führt Code auf deinem System aus. Eine korrekte Sicherheitskonfiguration ist nicht optional, sondern zwingend erforderlich.

---

## Inhaltsverzeichnis

1. [Der AES-256 Vault](#der-aes-256-vault)
2. [LLM Guardian – KI-gestützte Sicherheitsüberwachung](#llm-guardian--ki-gestützte-sicherheitsüberwachung)
3. [Sudo Execution – Privilegierte Befehle](#sudo-execution--privilegierte-befehle)
4. [Web UI Authentication](#web-ui-authentication)
5. [Passwort-Schutz einrichten](#passwort-schutz-einrichten)
6. [Zwei-Faktor-Authentifizierung (2FA) aktivieren](#zwei-faktor-authentifizierung-2fa-aktivieren)
7. [Passkeys (WebAuthn)](#passkeys-webauthn)
8. [Danger Zone – Capability Gates](#danger-zone--capability-gates)
9. [Agent-Dateisystem und Docker-Isolation](#agent-dateisystem-und-docker-isolation)
10. [Read-only vs Read-write Modus](#read-only-vs-read-write-modus)
11. [File Locks und Instance Prevention](#file-locks-und-instance-prevention)
12. [Rate Limiting konfigurieren](#rate-limiting-konfigurieren)
13. [Eingangs-Vertrauen und öffentliche Grenzen](#eingangs-vertrauen-und-öffentliche-grenzen)
14. [Ausgehende Verbindungen und Host-Ausführung](#ausgehende-verbindungen-und-host-ausführung)
15. [Security Best Practices](#security-best-practices)
16. [Vault Management](#vault-management)
17. [Incident Response](#incident-response)
18. [Deep Dive: Kryptographische Implementierung](#deep-dive-kryptographische-implementierung)
19. [Öffentlicher Zugang](#öffentlicher-zugang)
20. [Zusammenfassung](#zusammenfassung)

---

## Der AES-256 Vault

Der Vault ist das Herzstück der AuraGo-Sicherheitsarchitektur. Hier werden alle sensiblen Daten – API-Keys, Passwörter, Tokens – verschlüsselt gespeichert.

### Technische Details

```text
┌─────────────────────────────────────────────────────────┐
│                    AES-256-GCM Vault                    │
├─────────────────────────────────────────────────────────┤
│  • Verschlüsselung: AES-256 im GCM-Modus               │
│  • Schlüssellänge: 256 Bit (64 Hex-Zeichen)            │
│  • Nonce: 96 Bit, pro Operation zufällig generiert     │
│  • Authentifizierung: Galois/Counter Mode (AEAD)       │
│  • Atomarer Schreibvorgang: Temp-Datei + Rename         │
└─────────────────────────────────────────────────────────┘
```

### Was wird im Vault gespeichert?

| Kategorie | Beispiele |
|-----------|-----------|
| **API-Keys** | OpenRouter, OpenAI, Google Workspace |
| **Zugangsdaten** | SMTP/IMAP-Passwörter, Datenbank-Passwörter |
| **Token** | OAuth-Refresh-Tokens, Bot-Tokens |
| **Intern** | Master-Key-Derivate, Session-Secrets |

> [!TIP]
> Der Vault wird in `data/vault.bin` gespeichert. Das Master-Passwort (64 Hex-Zeichen) wird aus der Umgebungsvariable `AURAGO_MASTER_KEY` gelesen.

### Agent-Zugriff auf den Vault

> 🔒 **Wichtiger Sicherheitshinweis:**
>
> Der Agent hat **niemals** direkten Zugriff auf die im Vault gespeicherten Geheimnisse bei internen Integrationen und Tools. Er kann diese weder lesen noch abrufen.
>
> **Ausnahme:** Geheimnisse, die der Agent **selbst angelegt** hat (z.B. über den Chat oder die API), kann er jederzeit abrufen und verwalten.
>
> Die Anwendung (nicht der Agent) lädt Vault-Secrets zur Laufzeit und injiziert sie sicher in die entsprechenden Tools, ohne dass der Agent jemals die Klartext-Werte sieht.

### Vault initialisieren

```bash
# Master-Key generieren (nur einmal)
openssl rand -hex 32
# Ausgabe: a1b2c3d4e5f6... (64 Zeichen)

# In Umgebungsvariable setzen
export AURAGO_MASTER_KEY="dein-generierter-key"

# AuraGo starten – Vault wird automatisch erstellt
./aurago
```

---

## LLM Guardian – KI-gestützte Sicherheitsüberwachung

Der LLM Guardian überwacht alle Aktionen des Agenten und schützt vor potenziell gefährlichen oder unerwünschten Aktionen. Er fungiert als unabhängige Sicherheitsebene zwischen dem Agenten und der Tool-Ausführung.

### Funktionsweise

```text
┌─────────────────────────────────────────────────────────────┐
│                     LLM Guardian Flow                       │
├─────────────────────────────────────────────────────────────┤
│  1. Agent generiert Tool-Call                               │
│  2. Guardian analysiert den Call mit dediziertem LLM        │
│  3. Risiko-Score wird berechnet (0-100)                     │
│  4. Bei hohem Risiko oder Quarantäne: Tool läuft nicht     │
│  5. Nur bei Freigabe: Tool wird ausgeführt                  │
└─────────────────────────────────────────────────────────────┘
```

### Was wird überwacht?

| Kategorie | Beispiele |
|-----------|-----------|
| **Tool-Calls** | Gefährliche Shell-Befehle, Datenlöschung, Systemänderungen |
| **Externe Daten** | Prompt Injection Versuche, bösartige Inhalte |
| **Dateien** | Malware, verdächtige Anhänge |
| **Emails** | Phishing-Versuche, Suspicious Content |

### Konfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Vernetzung & Sicherheit → LLM Wächter**.
2. Aktiviere den Guardian, wähle Provider und Prüfstufe.
3. Speichere API-Keys im Vault.
4. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
llm_guardian:
  enabled: false                     # Guardian aktivieren
  provider: ""                       # Provider-ID (Referenz auf providers-Eintrag)
  model: ""                          # Modell-Override (leer = Provider-Default)
  default_level: "medium"            # Standard-Prüfstufe
  fail_safe: "block"                 # Verhalten bei Guardian-Fehler: "block" | "quarantine" | "allow"
  cache_ttl: 300                     # Cache-Gültigkeit in Sekunden
  max_checks_per_minute: 60          # Max Prüfungen pro Minute
  timeout_secs: 30                   # Zeitlimit je Guardian-Prüfung (Standard: 30)
  tool_overrides: {}                 # Tool-spezifische Level-Overrides
  allow_clarification: false         # Rückfragen beim User erlauben
  scan_documents: false              # Hochgeladene Dokumente scannen
  scan_emails: false                 # Eingehende E-Mails scannen
```

> [!NOTE]
> Der LLM Guardian nutzt das Provider-System. Erstelle einen eigenen Provider-Eintrag für den Guardian und referenziere ihn über die `provider`-ID.

`scan_emails` und `scan_documents` sind optionale Prüfungen und standardmäßig deaktiviert. Sobald eine davon aktiviert ist, wird Inhalt nur bei ausdrücklicher Freigabe weitergegeben. Scannerfehler, unvollständige Abdeckung und überschrittene Größenlimits quarantänisieren das Original; ein berechtigtes Agentenziel erhält nur einen festen, sicheren Hinweis. Diese Regel für eingehende Inhalte ist unabhängig von `fail_safe` und kann daher nicht mit `allow` oder `quarantine` auf Freigabe umgestellt werden.

### Prüfstufen

| Stufe | Beschreibung | Anwendungsfall |
|-------|--------------|----------------|
| `off` | Keine LLM-Prüfung | Guardian vollständig abgeschaltet |
| `low` | Grundlegende Prüfung | Entwicklung, Testing |
| `medium` | Standard-Prüfung (Default) | Normale Nutzung |
| `high` | Verstärkte Prüfung | Produktivumgebungen |

### Fail-Safe-Verhalten

| Wert | Beschreibung |
|------|-------------|
| `block` | Bei Guardian-Fehler wird der Tool-Call blockiert (Default) |
| `quarantine` | Bei Guardian-Fehler wird der Tool-Call nicht ausgeführt; das Modell erhält einen festen Hinweis ohne Scannergrund |
| `allow` | Bei Guardian-Fehler wird der Tool-Call erlaubt |

### Best Practices

- Verwende einen **dedizierten Provider** für den Guardian (nicht das Haupt-LLM)
- Wähle ein **schnelles, kostengünstiges Modell** für Echtzeit-Scans
- Konfiguriere **Ausnahmen** für häufige, unbedenkliche Operationen
- Überwache die **Guardian-Logs** auf verdächtige Muster

---

## Sudo Execution – Privilegierte Befehle

AuraGo unterstützt die Ausführung von Befehlen mit erhöhten Rechten (sudo). Das Sudo-Passwort wird über den `/sudopwd` Befehl sicher im Vault gespeichert.

### Sicherheitskonzept

```text
┌─────────────────────────────────────────────────────────────┐
│                   Sudo Execution Flow                       │
├─────────────────────────────────────────────────────────────┤
│  1. Benutzer setzt Sudo-Passwort mit /sudopwd               │
│  2. Passwort wird sicher im Vault gespeichert               │
│  3. Passwort ist nie im Chat oder Logs sichtbar             │
│  4. Befehle werden mit sudo ausgeführt                      │
│  5. Zeitlimit wie bei jedem Shell-Befehl (Standard: 30 s) │
└─────────────────────────────────────────────────────────────┘
```

### Einrichtung

#### Schritt 1: Sudo-Passwort im Vault speichern

```bash
# Im Chat eingeben
/sudopwd

# Oder direkt im Vault unter dem Schlüssel "sudo_password"
```

#### Schritt 2: Sudo in der Web-UI aktivieren

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → ⚠️ Gefahrenzone**.
2. Aktiviere **Sudo Execution**.
3. Speichern.

### YAML-Referenz
```yaml
agent:
  sudo_enabled: true           # Sudo-Execution erlauben
  sudo_unrestricted: false     # Schreiben außerhalb des Installationsverzeichnisses erlauben
```

> [!NOTE]
> Ein konfigurierbarer Sudo-Timeout existiert nicht. `agent.sudo_timeout_minutes` wird nicht ausgewertet – entferne es aus deiner `config.yaml`.

### Verwendung

```text
Du: /sudopwd
Agent: 🔐 Sudo-Passwort wurde sicher im Vault gespeichert.

Du: Installiere das Paket nginx
Agent: 🛠️ Shell: sudo apt install nginx -y
       ✅ Paket erfolgreich installiert
```

### Sicherheitshinweise

> [!IMPORTANT]
> - Das Sudo-Passwort wird **niemals** im Chat angezeigt oder geloggt
> - Es ist nur im verschlüsselten Vault gespeichert
> - Das Passwort erreicht nur `sudo -v`; Befehle laufen mit `sudo -n` und geschlossenem stdin. Voraussetzung: sudo-Timestamp-Caching aktiv (`timestamp_timeout` ≠ 0) oder eine NOPASSWD-Regel für den AuraGo-Benutzer
> - Der Sudo-Modus läuft über dieselbe Shell-Ausführung wie `execute_shell` und hat deshalb dasselbe Zeitlimit (`tools.python_timeout_seconds`, Standard: 30 s). Einen eigenen Sudo-Timeout gibt es nicht.
> - Jede Sudo-Ausführung wird im **Journal protokolliert**
> - Kombiniere Sudo mit dem **LLM Guardian** für zusätzliche Sicherheit

### Read-Only Modus

Für besonders sensible Systeme kann Sudo komplett deaktiviert werden (**Konfiguration → ⚠️ Gefahrenzone**):

### YAML-Referenz
```yaml
agent:
  sudo_enabled: false          # Keine Sudo-Ausführung erlaubt
```

In diesem Fall werden sudo-Befehle mit einer Fehlermeldung abgelehnt.

---

## Web UI Authentication

AuraGo bietet ein mehrschichtiges Authentifizierungssystem für die Web-Oberfläche.

### Übersicht der Auth-Methoden

| Methode | Sicherheit | Anwendungsfall |
|---------|------------|----------------|
| **Passwort (bcrypt)** | Hoch | Basisschutz der Web-UI |
| **TOTP 2FA** | Sehr hoch | Zusätzliche Sicherheit für externen Zugriff |
| **Session-Cookies** | Hoch | Stateless-Authentifizierung |
| **IP-Rate-Limiting** | Mittel | Schutz gegen Brute-Force |

### bcrypt-Passwort-Hashing

- **Algorithmus:** bcrypt mit Cost-Faktor 12
- **Salt:** Automatisch, pro Passwort eindeutig
- **Zeitaufwand:** ~250ms pro Hashing-Operation (Schutz gegen Rainbow Tables)

### TOTP (Time-based One-Time Password)

- **Standard:** RFC 6238 / RFC 4226
- **Zeitfenster:** 30 Sekunden
- **Toleranz:** ±1 Fenster (90 Sekunden Grace Period)
- **QR-Code:** Kompatibel mit Google Authenticator, Authy, Bitwarden

---

## Passwort-Schutz einrichten

### Schritt 1: Erstkonfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Vernetzung & Sicherheit → Web-Konfiguration & Login**.
2. Aktiviere Login-Schutz, Session-Timeout und Rate-Limiting.
3. Setze Passwort und optional TOTP über `POST /api/auth/password` bzw. `GET /api/auth/totp/setup` mit anschließendem `POST /api/auth/totp/confirm` (oder direkt in der Web-UI).
4. Speichern.

### YAML-Referenz
```yaml
# config.yaml
auth:
    enabled: true
    session_timeout_hours: 24
    totp_enabled: false
    max_login_attempts: 5
    lockout_minutes: 15
```

Passwort-Hash, TOTP-Secret und Session-Secret werden im **Vault** gespeichert (`auth_password_hash`, `auth_totp_secret`, `auth_session_secret`), nicht in der `config.yaml`. Setze sie über die Web-UI (**Konfiguration → Vernetzung & Sicherheit → Web-Konfiguration & Login** bzw. `/auth/login`) oder die API (`POST /api/auth/password`, `GET /api/auth/totp/setup`).

### Schritt 2: Passwort über die Web-UI setzen

1. Starte AuraGo mit `auth.enabled: true`
2. Öffne die Web-UI (bei HTTPS `https://localhost` oder `https://localhost:8443`, sonst `http://localhost:8088`)
3. Du wirst automatisch zur Einrichtungsseite weitergeleitet
4. Wähle ein starkes Passwort (mindestens 8 Zeichen, besser 12 oder mehr, gemischte Zeichensätze)

> [!WARNING]
> Ohne gesetztes Passwort wird die Authentifizierung automatisch deaktiviert, um einen Lockout zu verhindern!

### Passwort manuell hashen (CLI)

Falls du das Passwort direkt in der `config.yaml` setzen möchtest:

```bash
# Mit Python
python3 -c "import bcrypt; print(bcrypt.hashpw(b'dein-passwort', bcrypt.gensalt(12)).decode())"

# Mit Node.js
node -e "const bcrypt = require('bcrypt'); console.log(bcrypt.hashSync('dein-passwort', 12))"
```

---

## Zwei-Faktor-Authentifizierung (2FA) aktivieren

### Voraussetzungen

- Passwort-Authentifizierung ist eingerichtet
- TOTP-App installiert (Google Authenticator, Authy, etc.)

### Einrichtung

Das TOTP-Secret liegt **ausschließlich im Vault** (`auth_totp_secret`) und ist kein Schlüssel der `config.yaml` – das Feld trägt `yaml:"-"`. Du kannst es deshalb nicht von Hand in die Konfiguration schreiben. Auch `auth.totp_enabled: true` allein schaltet 2FA **nicht** frei: Der Login wertet `totp_enabled` nur zusammen mit einem vorhandenen Secret aus.

1. **In der Web-UI aktivieren:** **Konfiguration → Vernetzung & Sicherheit → Web-Konfiguration & Login** → TOTP aktivieren und dem Assistenten folgen.

2. **Alternativ über die API:**
   - `GET /api/auth/totp/setup` erzeugt ein neues Secret und liefert `secret` und `uri` (otpauth) zurück. Der Aufruf braucht eine aktive Session und aktiviert 2FA noch **nicht**.
   - `POST /api/auth/totp/confirm` mit `secret`, `code` und `current_password` prüft den ersten 6-stelligen Code und schaltet 2FA anschließend frei. Ist bereits ein Secret aktiv, kommt zusätzlich `current_totp_code` hinzu.

3. **QR-Code scannen:**
   - Öffne die Login-Seite `/auth/login` und folge dem TOTP-Setup-Assistenten
   - Scan den angezeigten QR-Code mit deiner Authenticator-App
   - Bestätige mit dem 6-stelligen Code

Ein Neustart ist nicht nötig: Die Bestätigung schreibt das Secret in den Vault und veröffentlicht sofort eine neue Konfiguration.

### Wichtige Hinweise zur 2FA

> [!IMPORTANT]
> **Secret sichern!:** Wenn du den Zugang zu deinem Authenticator verlierst, kannst du dich ohne das TOTP-Secret nicht mehr anmelden. Das Secret steht nur während der Einrichtung im Klartext zur Verfügung – in der Antwort von `GET /api/auth/totp/setup` beziehungsweise in der Anzeige des Assistenten. Sichere es an einem getrennten Ort. Es steht nicht in der `config.yaml`, und die API sieht nicht vor, ein gespeichertes Secret später noch einmal auszugeben.

2FA deaktivierst du mit `DELETE /api/auth/totp` und `current_password` (bei aktivem Secret zusätzlich `current_totp_code`). Ist TOTP der letzte verbleibende zweite Faktor, lehnt AuraGo die Deaktivierung mit `409` und dem Code `webauthn_last_factor` ab.

---

## Passkeys (WebAuthn)

Passkeys sind kryptografische Schlüssel, die in deinem Browser, auf deinem Smartphone oder auf einem USB-Sicherheitsschlüssel liegen. AuraGo spricht WebAuthn (FIDO2) und kann sich damit **passwortlos** anmelden oder das Passwort als **zweiter Faktor** absichern.

### Anmelde-Modi

| `login_mode` | Bedeutung |
|--------------|-----------|
| `passkey` | Passwortlos: Der Passkey allein meldet dich an |
| `second_factor` | Nach dem Passwort wird zusätzlich ein registrierter Authenticator verlangt |

### YAML-Referenz

```yaml
auth:
  webauthn:
    enabled: true
    login_mode: "passkey"            # "passkey" | "second_factor"
    rp_id: "aurago.example.com"     # Kleinbuchstaben-Domain ohne abschließenden Punkt
    origins:                          # 1 bis 8 Origins
      - "https://aurago.example.com"
```

### Regeln für `rp_id` und `origins`

- `rp_id` muss eine Kleinbuchstaben-Domain **ohne** abschließenden Punkt sein und darf keine öffentlicheSuffix (Public Suffix) sein.
- `origins` enthält zwischen **eins und acht** Einträge. Jeder Eintrag darf nur Schema, Host und optional einen Port enthalten – keinen Pfad, keine Query, kein Fragment und keine Wildcards.
- Jeder Origin muss `https` verwenden. `http://localhost` ist für die Entwicklung erlaubt, wenn `rp_id: "localhost"` gesetzt ist.
- Der Host jedes Origins muss exakt `rp_id` entsprechen oder eine Subdomain davon sein.

> [!IMPORTANT]
> AuraGo wählt die Relying Party nie aus der Anfrage. Der Betreiber legt `rp_id` und `origins` fest – ein Aufrufer kann sie nicht überschreiben.

### Registrierung

1. Melde dich wie gewohnt mit Passwort (und TOTP, falls aktiv) an.
2. Öffne **Konfiguration → Vernetzung & Sicherheit → Web-Konfiguration & Login** und aktiviere **Passkeys (WebAuthn)**.
3. Registriere den Authenticator im Browser. Dafür ist eine angemeldete Sitzung nötig; zusätzlich verlangt AuraGo eine erneute Bestätigung mit dem aktuellen Passwort oder dem TOTP-Code.
4. Der registrierte Schlüssel wird im Vault abgelegt; AuraGo verwaltet höchstens **16** registrierte Schlüssel. Weitere Schlüssel verwaltest du über **API → Auth → WebAuthn-Credentials** (`PATCH`/`DELETE` auf `/api/auth/webauthn/credentials/<id>`).

### API-Endpunkte

| Endpunkt | Zweck |
|----------|-------|
| `POST /auth/webauthn/login/begin` | Login-Ceremonie starten (Challenge) |
| `POST /auth/webauthn/login/finish` | Login-Ceremonie abschließen |
| `POST /api/auth/webauthn/register/begin` | Registrierung starten (angemeldete Sitzung nötig) |
| `POST /api/auth/webauthn/register/finish` | Registrierung abschließen |
| `GET /api/auth/webauthn/credentials` | Registrierte Schlüssel auflisten |
| `GET /api/auth/webauthn/settings` | WebAuthn-Status und -Modus auslesen |

> [!NOTE]
> Die Login-Endpunkte lehnen Anfragen mit `Authorization`-Header, fehlendem Origin-Header und `Sec-Fetch-Site: cross-site` ab. Ein fehlgeschlagener Passkey-Versuch wird nicht mit einem falschen TOTP-Code beantwortet, sondern mit einem festen Hinweis.

---

## Danger Zone – Capability Gates

Die Danger Zone kontrolliert, welche potenziell gefährlichen Fähigkeiten der Agent besitzen darf. Jede Funktion kann einzeln auf **Nur-Lesen** oder **Deaktiviert** gesetzt werden.

### Tool-spezifische Gates

Die Agenten-Capability-Gates liegen unter `agent.allow_*` (Web-UI: **Konfiguration → ⚠️ Gefahrenzone**):

```yaml
agent:
  allow_shell: false                    # Shell-Ausführung
  allow_python: false                   # Python-Ausführung
  allow_unsafe_host_execution: false    # zusätzlich nötig für Windows-Shell und Host-Python
  allow_unsandboxed_shell: false        # erlaubt die Linux-/macOS-Host-Shell ohne Sandbox
  allow_filesystem_write: false
  allow_network_requests: false         # api_request
  allow_remote_shell: false
  allow_self_update: false
  allow_mcp: false
  allow_package_manager: false
  sudo_enabled: false
  sudo_unrestricted: false
```

`allow_unsafe_host_execution` ist eine bewusste Ausnahme: Ohne sie läuft Windows-Shell und Host-Python (auch Skills und Hintergrund-Jobs) nicht, unabhängig von `allow_shell`/`allow_python`. `allow_unsandboxed_shell` ist die engere Ausnahme nur für die Linux-/macOS-Host-Shell ohne Sandbox. Details unter [Ausgehende Verbindungen und Host-Ausführung](#ausgehende-verbindungen-und-host-ausführung).

`docker.allow_host_access` ist das Docker-Gegenstück zu diesen Gates: Es entscheidet, ob `docker compose up/create/build` des Agenten den Host nutzen darf (Binds außerhalb des Workspace, `/var/run/docker.sock`, Geräte, privilegierter Modus, Host-Namespaces). Bestehende Konfigurationen behalten `true`, neue Installationen starten mit `false`; der Sicherheitscheck warnt, solange es eingeschaltet ist. Ohne ihn läuft Compose des Agenten außerdem mit einer minimalen Umgebung ohne AuraGos Variablen. Details: [Docker Integration](08-integrations.md#docker-integration).

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen**.
2. Aktiviere Tools einzeln und setze bei Bedarf **Nur-Lesen**.
3. Speichern.

### Per-Tool Gates
Die Tool-Schalter liegen in der `tools`-Sektion der `config.yaml`:

```yaml
# tools: Sektion in config.yaml
tools:
    memory:
        enabled: true
        readonly: false           # Agent darf Memories nicht ändern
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
        readonly: false           # ❌ Empfohlen: true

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
        enabled: true              # Prozesse beenden erlaubt?

    inventory:
        enabled: true

    memory_maintenance:
        enabled: true              # Archivierung, Optimierung
```

### Integration-spezifische Gates

| Integration | Read-Only Option | Beschreibung |
|-------------|------------------|--------------|
| **Docker** | `docker.readonly` | Keine Container-Start/Stop-Operationen |
| **Home Assistant** | `home_assistant.readonly` | Nur Gerätestatus lesen, nicht steuern |
| **Email** | `email.readonly` | Kein Versand von E-Mails |
| **Discord** | `discord.readonly` | Nur lesen, keine Nachrichten senden |

> [!TIP]
> **Best Practice:** Starte mit `readonly: true` für alle kritischen Integrationen und aktiviere Schreibzugriff nur bei Bedarf.

### Oberfläche

In der Web-UI (**Konfiguration → ⚠️ Gefahrenzone**):
- Umschalter für jede Fähigkeit
- Rote Markierungen für gefährliche Funktionen
- Bestätigungsdialoge für kritische Änderungen

---

## Agent-Dateisystem und Docker-Isolation

Zwei zusätzliche Standardgrenzen begrenzen, was der Agent unabhängig von Tool-Berechtigungen erreichen kann:

- **Workspace-Jail:** Der Agent-Dateizugriff (Filesystem- und File-Editor-Tools) ist auf `agent_workspace` eingesperrt. Vom Arbeitsverzeichnis aus bleiben `../skills` und `../tools` erreichbar; Zugriffe wie `../../config.yaml` oder auf `data/` scheitern an der Pfadauflösung. Defense-in-Depth blockiert zusätzlich case-insensitiv und symlink-aufgelöst die geschützten Systempfade (Datenverzeichnis, `config.yaml`, Vault, SQLite-Datenbanken, `.env` und Master-Key-Datei). Unter `/files/` ausgelieferte Dateien folgen Symlinks und Junctions nur, solange sie im ausgelieferten Verzeichnis bleiben; Links, die aus `agent_workspace` oder einem Medienverzeichnis herausführen, werden nicht ausgeliefert.
- **Docker-Inspect-Redaktion:** Agent-`docker inspect`-Ausgaben redigieren `AURAGO_*`-Umgebungsvariablen und Keys mit Endungen wie `_PASSWORD`, `_SECRET`, `_TOKEN`, `_API_KEY`, `_ACCESS_KEY`, `_PRIVATE_KEY` oder `_MASTER_KEY`. Der Agent-Container selbst (compose-App `aurago`) bleibt für Inspect-, Lifecycle-, Log-, Exec- und Copy-Zugriffe ausgeblendet; der verwaltete Garage-Container ist ebenfalls unsichtbar.

---

## Read-only vs Read-write Modus

### Vergleich

| Aspekt | Read-only | Read-write |
|--------|-----------|------------|
| **Sicherheit** | 🔒 Sehr hoch | 🔓 Erhöhtes Risiko |
| **Nutzen** | Begrenzt | Vollständig |
| **Einsatz** | Monitoring, Recherche | Automatisierung, Steuerung |
| **Fehlermeldung** | "Tool is in read-only mode" | – |

### Granulare Kontrolle

Integrationen jeweils unter **Konfiguration → … → …** (Toggle **Nur-Lesen**):

### YAML-Referenz
```yaml
# Beispiel: Sichere Konfiguration für Monitoring
docker:
    enabled: true
    readonly: true              # Container anzeigen, aber nicht ändern

home_assistant:
    enabled: true
    readonly: true              # Temperatur lesen, Heizung nicht steuern

email:
    enabled: true
    readonly: true              # E-Mails lesen, nicht senden

# Der Agent kann trotzdem:
# - Dateien im Workspace lesen/schreiben
# - Web-Searches durchführen
# - Python-Code ausführen
```

---

## File Locks und Instance Prevention

AuraGo verwendet mehrere Locking-Mechanismen, um Datenkorruption und Race Conditions zu verhindern.

### Vault File Lock

```go
// Interner Mechanismus
fileLock := flock.New(vaultFile + ".lock")
// Sperrt während Lese-/Schreiboperationen
```

- **Datei:** `data/vault.bin.lock`
- **Funktion:** Verhindert gleichzeitige Vault-Zugriffe
- **Timeout:** Kein Timeout – blockiert bis zur Freigabe

### Instance Lock

```text
┌─────────────────┐
│  aurago.lock    │  ← Verhindert parallele AuraGo-Instanzen
└─────────────────┘
```

- **Datei:** `data/aurago.lock`
- **Zweck:** Verhindert, dass mehrere AuraGo-Prozesse gleichzeitig laufen
- **Neustart:** Wird beim sauberen Beenden automatisch aufgeräumt

> [!WARNING]
> Falls AuraGo abstürzt, kann die Lock-Datei bestehen bleiben. Lösche sie manuell: `rm data/aurago.lock`

---

## Rate Limiting konfigurieren

Das integrierte Rate Limiting schützt vor Brute-Force-Angriffen auf den Login.

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Vernetzung & Sicherheit → Web-Konfiguration & Login**.
2. Setze **Max Login Attempts** und **Lockout Minutes**.
3. Speichern.

### YAML-Referenz
```yaml
auth:
    max_login_attempts: 5          # Fehlversuche vor Lockout
    lockout_minutes: 15            # Sperrdauer in Minuten
```

### Funktionsweise

| Versuch | Aktion |
|---------|--------|
| 1–4 | Fehler wird gezählt, Login weiter möglich |
| 5 | Account wird für 15 Minuten gesperrt |
| Nach Sperre | Zähler wird zurückgesetzt |

Fehlversuche werden gegen **zwei** Schlüssel gezählt: die Client-IP (`ip:<Adresse>`) und das Konto (`account:admin`). Jeder Schlüssel hat einen eigenen Zähler, und der Login ist gesperrt, sobald **einer** von beiden die Grenze erreicht. Beide Zähler erfassen auch Fehlversuche aus der Re-Authentifizierung, also beim Passwortwechsel, beim Ersetzen des TOTP-Secrets und bei WebAuthn-Schritten. Während einer Sperre antwortet der Login mit `429`.

Der Sperrzustand liegt nur im Arbeitsspeicher. Ein Neustart von AuraGo hebt eine laufende Sperre auf.

### Lockout-Status prüfen

Für eine Sperre gibt es **keine** eigene Logzeile. Sichtbar sind allein die einzelnen Fehlversuche:

```bash
# Fehlgeschlagene Passwort- und TOTP-Anmeldungen
grep -i "Failed login attempt\|Failed TOTP attempt" log/aurago.log
```

> [!TIP]
> Bei Reverse-Proxy-Einsatz (nginx, Traefik) zählen `X-Forwarded-*`-Header nur, wenn `server.https.behind_proxy: true` gesetzt ist **und** die unmittelbare Gegenstelle in `server.https.trusted_proxy_cidrs` steht. Ohne diese Konfiguration werden clientgelieferte Weiterleitungsangaben verworfen. Details unten unter [Eingangs-Vertrauen](#eingangs-vertrauen-und-öffentliche-grenzen).

---

## Eingangs-Vertrauen und öffentliche Grenzen

AuraGo behandelt Eingangs-Header, Embed-Zugriffe und Websocket-Ursprünge explizit statt ihnen zu vertrauen:

- **Weiterleitungs-Header:** `X-Forwarded-Host`, `X-Forwarded-Proto` und die Client-IP gelten nur bei `server.https.behind_proxy: true` und nur, wenn die unmittelbare TCP-Gegenstelle in `server.https.trusted_proxy_cidrs` (Liste von Proxy-IPs/CIDRs) steht. Alles andere ist clientkontrolliert und wird ignoriert.

```yaml
server:
  https:
    behind_proxy: true
    trusted_proxy_cidrs: ["192.168.1.10", "10.0.0.0/24"]
```

- **Auth-aus-Freigabe:** Startet AuraGo ohne Login (`auth.enabled: false`) und lauscht nicht nur auf localhost, verlangt der Start (und jede Config-Speicherung) ausdrücklich `auth.allow_unauthenticated_remote: true`. Die Ausnahme öffnet niemals `/speech-lab/` — dieser Proxy verlangt unabhängig von der Auth-Einstellung eine echte AuraGo-Sitzung. Konfigurierte eingehende Webhook- und Integrations-Authentifizierungen bleiben ebenfalls aktiv.
- **Hostprüfung ohne Anmeldung:** Auch lesende Zugriffe und native Clients ohne Origin-Header brauchen eine IP-Adresse, localhost, den lokalen Rechnernamen oder einen ausdrücklich konfigurierten vertrauenswürdigen Hostnamen. Eine passende Origin auf einem beliebigen Hostnamen oder ein ungeprüfter Bearer umgehen diesen DNS-Rebinding-Schutz nicht.
- **Desktop-Embed-Tickets:** Medien- und Datei-Referenzen in Desktop-Embeds laufen über `/desktop-ticket/<ticket>/...`. Das kurzlebige Ticket trägt die Zugangsdaten im Pfadsegment, wird vor Routing und Zugriffslogging entfernt und gilt nur für Desktop-Dateipfade (`/files/desktop/`) oder die Drucker-Kamerastreams; Query-Token werden abgelehnt.
- **Speech-Lab-Browser:** `/speech-lab/` verlangt eine AuraGo-Sitzung, schreibende Zugriffe und WebSocket-Origin müssen same-origin sein, und das Backend ist eine konfigurationseigene private Adresse. AuraGo-Anmeldedaten werden vom Proxy gestrippt; im External-Modus zeigt nur der serverseitige `speech_lab.browser_backend_url` auf den s2s-Web-Backend — niemals eine Legacy-URL im Browser.
- **CSP:** Die Haupt-UI unter `/` trägt eine report-only Content-Security-Policy ohne `unsafe-inline`; Desktop-Apps behalten ihre eigene, strengere Policy.

---

## Ausgehende Verbindungen und Host-Ausführung

### SSRF-Schutz für ausgehende HTTP-Anrufe

`api_request`, der Web-Scraper und öffentliche Provider-Prüfungen im Setup nutzen einen SSRF-geschützten Client: Die DNS-Auflösung wählt eine öffentliche IP, die Verbindung wird an diese IP gebunden, Weiterleitungen werden erneut geprüft und System-Proxies sind deaktiviert. Prüfungen mit Zugangsdaten verweigern außerdem Weiterleitungen zu einer anderen Origin. Loopback-, private, CGNAT- und Metadaten-Adressen werden blockiert; `AURAGO_SSRF_ALLOW_LOOPBACK` bleibt eine ausdrückliche Entwicklungsausnahme. Ausdrücklich erlaubtes lokales Ollama und konfigurierte Integrations-/LLM-Endpunkte behalten ihre eigene Adressprüfung.

### Netzwerk-MCP-Server

Ein MCP-Server mit Netzwerkzugriff lehnt private Zieladressen ab, solange dieser Server nicht `allow_private_network: true` setzt; DNS wird pro Verbindung gepinnt, Cross-Origin-Weiterleitungen und SSE-Message-Endpunkte auf andere Ursprünge werden abgelehnt.

### Browser-Automatisierung mit Egress-Sidecar

Browser-Automatisierung verlangt ein nichtleeres Sidecar-Token und einen attestierten Sidecar (`egress-v1`). Der verwaltete Sidecar hängt nur an einem Docker-internen Netz. Ein eigener Container `browser-egress` hängt an diesem Netz und am ausgehenden Netz, nimmt Proxy-Clients nur aus dem internen Subnetz an und trägt die Route nach außen. Chromium nutzt `http://browser-egress:7332` und schaltet nicht-proxied WebRTC-UDP ab. `cloak_proxy` bleibt leer. Navigation, Ressourcen und WebSockets folgen derselben Egress-Policy.

```yaml
browser_automation:
  cloak_proxy: ""                  # muss leer bleiben; der Sidecar betreibt den Filter
  egress_network: aurago-app       # Docker-Netz, muss internal: true sein; auf nativen Installationen automatisch angelegt
  outbound_network: bridge         # anderes Docker-Netz mit einer Route nach außen
  allowed_private_origins: []      # exakte Home-Lab-Origin-URLs, die die Policy erlaubt
```

Das Compose-Profil `browser-automation` startet `browser-egress` neben dem Sidecar. Der Sidecar hat selbst keine Route nach außen.

Auf einer nativen (Nicht-Docker-)Installation legt AuraGo das `egress_network` selbst an, wenn es fehlt. Es ist ein Docker-internes Bridge-Netz mit dem Label `aurago.managed: browser-automation`. Ein bestehendes Netz mit diesem Namen, das nicht internal ist, wird nie verändert; der Sidecar startet dann nicht. Docker-/Compose-Installationen ändern sich nicht; Compose stellt `aurago-app` bereit.

- Docker veröffentlicht keine Ports eines Containers, der nur in einem internen Netz hängt. Ein natives AuraGo erreicht den verwalteten Sidecar daher über dessen Adresse in diesem Netz, nicht über `127.0.0.1:7331`.
- Ein Sidecar-Image, das vor der Egress-Policy gebaut wurde (ohne Image-Label `aurago.browser-automation.policy=egress-v1`), wird bei eingeschaltetem `auto_build` automatisch neu gebaut. Sonst schreibt AuraGo eine Warnung ins Log und startet ihn nicht.

### Host-Ausführung ohne Isolation

Windows-Shell und jeder Host-Python-Pfad — inklusive Agent-Skill-Skripten und Hintergrund-Python-Jobs — brauchen zusätzlich zum bestehenden Tool-Gate `agent.allow_unsafe_host_execution: true`. Jede erlaubte Ausführung erzeugt eine Audit-Warnung im Log. Die Linux-/macOS-Host-Shell ohne wirksame Sandbox braucht ausdrücklich `agent.allow_unsandboxed_shell: true` oder `agent.allow_unsafe_host_execution: true`. Fehlendes oder leeres `allow_unsandboxed_shell` bleibt beim Laden und bei Updates `false`, auch wenn `allow_shell` eingeschaltet ist. Ausdrücklich gesetzte Werte bleiben erhalten; das gilt auch für von älteren Updatern geschriebene `true`-Werte, deren Herkunft nicht gespeichert wurde.

Die Befehlsprüfung erkennt ausgeschriebene `command`-/BusyBox-Hüllen und verweigert ausführende `find`-Varianten. Diese Prüfungen ergänzen den Isolations-Supervisor und bilden keine vollständige Shell-Sandbox. Ausführung ohne Sandbox kann den Schutz von Desktop Notes und die Mutationssperren der Datei-Tools umgehen.

Die Filterung der Kindprozess-Umgebung entfernt die AWS-Access-Key-ID zusammen mit Secret- und Session-Zugangsdaten. Prozessabschluss-Ergebnisse und Folgeprompts schwärzen registrierte Geheimnisse vor Kürzung und Speicherung. Docker-Inspect maskiert auch kurze `-p`-Passwortformen vorsorglich; dadurch können gleich geschriebene Port- oder Projektargumente verdeckt werden.

Befehle, die so laufen, können AuraGos Datenordner lesen, auch `data/vault.bin` und die Schlüssel des verknüpften WhatsApp-Geräts in `data/whatsapp/device.db`; die Datei-Tools des Agenten verweigern beide Dateien, diese Ausnahme nicht.

```yaml
agent:
  allow_unsafe_host_execution: false   # unsicher: nur nach bewusster Entscheidung setzen
```

> [!WARNING]
> Beide Flags (`auth.allow_unauthenticated_remote`, `agent.allow_unsafe_host_execution`) stehen in der Danger-Zone-Philosophie: standardmäßig `false`, im Log sichtbar, nur setzen, wenn du die Konsequenz trägst.

---

## Security Best Practices

### Checkliste für Produktivumgebungen

- [ ] **Master-Key** ist 64 zufällige Hex-Zeichen (so verlangt es der Code)
- [ ] **Master-Key** ist zusätzlich sicher offline gesichert
- [ ] **Passwort** hat mindestens 8 Zeichen (Code-Minimum), 12 oder mehr Zeichen sind empfohlen
- [ ] **Web-UI-Authentifizierung** ist aktiviert
- [ ] **2FA** ist für externen Zugriff und für Admin-Konten aktiviert
- [ ] **HTTPS** wird verwendet (nicht HTTP)
- [ ] **VPN** für externen Zugriff (WireGuard, Tailscale)
- [ ] **Firewall** blockiert Port 8088 von außen (nur localhost oder VPN)
- [ ] **Unnötige Tools** sind deaktiviert
- [ ] **Read-only Gates** für sensible bzw. riskante Integrationen
- [ ] **Rate Limiting** ist aktiv
- [ ] **Logging** ist aktiviert und auf verdächtige Aktivitäten überwacht
- [ ] **Backups** des `data/`-Verzeichnisses inklusive `data/vault.bin` existieren

### Netzwerksicherheit

```text
┌─────────────────────────────────────────────────────────┐
│                     Internet                            │
└────────────────┬────────────────────────────────────────┘
                 │ Firewall: Port 8088 von außen blockiert
                 ▼
┌─────────────────────────────────────────────────────────┐
│  VPN (WireGuard/Tailscale)                              │
└────────────────┬────────────────────────────────────────┘
                 │ VPN-Tunnel
                 ▼
┌─────────────────────────────────────────────────────────┐
│  Reverse Proxy (nginx/Traefik)                          │
│  • TLS-Terminierung                                     │
│  • Zusätzliche Auth-Layer                               │
└────────────────┬────────────────────────────────────────┘
                 │ LAN
                 ▼
┌─────────────────────────────────────────────────────────┐
│  AuraGo (127.0.0.1:8088)                                │
│  • Interne Auth + 2FA                                   │
│  • Vault verschlüsselt                                  │
└─────────────────────────────────────────────────────────┘
```

**Empfohlene Einrichtung:**
- AuraGo bindet an `127.0.0.1`
- nginx/Traefik als Reverse Proxy
- VPN (WireGuard/Tailscale) für den Fernzugriff
- Alternativ: eingebaute Authentifizierung + SSL

---

## Vault Management

### Vault-Status prüfen

```bash
# Über die Web-UI
GET /api/vault/status

# Response:
{
    "exists": true
}
```

Der Endpoint meldet, ob der Vault bereits angelegt wurde. Die gespeicherten Schlüssel (ohne Werte) listet `GET /api/vault/secrets` auf.

### Vault zurücksetzen

> [!WARNING]
> Dies löscht ALLE gespeicherten Secrets unwiderruflich!

```bash
# 1. AuraGo stoppen
pkill aurago                # oder ./scripts/kill_all.sh

# 2. Alte Vault-Datei sichern
mv data/vault.bin data/vault.bin.backup.$(date +%s)

# 3. Vault-Datei löschen
rm data/vault.bin

# 4. Optional: Neuen Master-Key generieren
export AURAGO_MASTER_KEY="$(openssl rand -hex 32)"

# 5. AuraGo neu starten – der Vault wird neu angelegt
./aurago
```

Der neue Vault ist leer. Passwort-Hash, TOTP-Secret und Session-Secret liegen ebenfalls im Vault und sind mit dem Reset verloren. Bleibt `auth.enabled: true` in der `config.yaml` gesetzt, startet AuraGo im **Lockdown**: Die Oberfläche bleibt gesperrt, bis über `/setup` ein neues Passwort gesetzt ist. Setze für den Reset deshalb `auth.enabled: false` und aktiviere den Login nach dem Setzen des neuen Passworts wieder.

### Vault-Schlüssel rotieren

AuraGo bietet keine CLI-Flags `--export-vault` / `--import-vault`. Backups entstehen stattdessen über die Backup-API, und ein neuer Master-Key wird beim Start mit dem neuen Key in den Vault geschrieben.

> Die `curl`-Beispiele nutzen `http://localhost:8088`. Bei einer HTTPS-Installation ersetze die Adresse durch `https://localhost` oder `https://localhost:8443` und ergänze `-k` für das selbstsignierte Zertifikat. Ist der Login aktiviert, verlangen die Backup-Endpunkte zusätzlich eine Admin-Sitzung (`Cookie: aurago_session=…`) oder ein Admin-Bearer-Token.

```bash
# 1. Aktuellen Vault über die Backup-API sichern (mit altem Key).
#    Vault-Secrets und Desktop-Dateien, die nach Zugangsdaten aussehen, sind nur mit Passwort dabei.
curl -X POST http://localhost:8088/api/backup/create \
     -H "Content-Type: application/json" \
     -d '{"password": "starkes-passwort"}' \
     -o vault_backup.aurago

# 2. AuraGo stoppen
./scripts/kill_all.sh     # oder systemctl stop aurago

# 3. Alte Vault-Datei beiseitelegen – mit dem neuen Key lässt sie sich nicht entschlüsseln
mv data/vault.bin data/vault.bin.old.$(date +%s)

# 4. Neuen Master-Key setzen
export AURAGO_MASTER_KEY="$(openssl rand -hex 32)"
echo "AURAGO_MASTER_KEY=$AURAGO_MASTER_KEY" >> .env

# 5. AuraGo starten – der Vault wird mit dem neuen Key neu angelegt
./aurago

# 6. Backup über die Backup-API importieren (wird nur gestaged, noch nicht angewendet)
curl -X POST http://localhost:8088/api/backup/import \
     -F file=@vault_backup.aurago \
     -F password=starkes-passwort

# 7. AuraGo neu starten – der wartende Restore wird erst beim Start angewendet
./scripts/kill_all.sh     # oder systemctl restart aurago
./aurago          # bei systemd: systemctl start aurago
```

Meldet der Import `awaiting_confirmation: true`, ändert der Restore sicherheitsrelevante Einstellungen. Neue oder geänderte Apps und Widgets auf dem Desktop zählen ebenso (Kategorie `desktop_apps`), weil ihr Code in AuraGo läuft. Bestätige ihn vor dem Neustart mit `POST /api/backup/restore-status` (`{"action":"confirm","id":"<restore_id>"}`), sonst wird er beim Start nicht angewendet.

Danach prüfst du das Ergebnis mit `GET /api/backup/restore-status` (Feld `last.status` sollte `applied` sein).

Das Archiv enthält außerdem die Desktop-Dateien und die Projekte von CYD Creator und Game Maker (Schalter **Desktop-Dateien und Projekte**, standardmäßig an). Ohne Passwort fehlen Dateien, die nach Zugangsdaten oder Schlüsseln aussehen. Die Medien-Ordner Fotos, Musik und Videos, unfertige Builds und Caches sind nicht enthalten; siehe [System backup and restore](../../maintenance.md#system-backup-and-restore) (Englisch).

> [!NOTE]
> Vollständige API-Referenz: [Kapitel 21: API-Referenz](21-api-reference.md#backup-api)

---

## Incident Response

### Szenario 1: Verdacht auf Kompromittierung

```bash
# Sofortmaßnahmen:

1. AuraGo stoppen
   pkill aurago

2. Netzwerkverbindung trennen (bei VM: Netzwerk-Adapter deaktivieren)

3. Logs sichern
   cp -r log/ incident_logs_$(date +%Y%m%d)/

4. Vault-Datei prüfen (Zeitstempel)
   ls -la data/vault.bin

5. Master-Key rotieren (siehe oben)
```

Ist ein API-Key betroffen, widerrufst du ihn beim Provider (OpenRouter, OpenAI, …), erzeugst einen neuen Key, hinterlegst ihn in AuraGo und startest AuraGo neu.

### Szenario 2: Lockout (Passwort vergessen)

```bash
# Wenn du das Passwort vergessen hast:

1. AuraGo stoppen
   pkill aurago

2. Auth in der config.yaml deaktivieren
   # Unter "auth:" die Zeile "enabled: true" auf "enabled: false" setzen

3. AuraGo starten und neues Passwort setzen
   ./aurago
   # → Web-UI öffnen → /auth/login (bzw. `POST /api/auth/password`)

4. Auth wieder aktivieren
```

Beim Anmelden verlangt AuraGo immer das Passwort; ein TOTP-Code ersetzt es nicht. Solange `auth_password_hash` in `data/vault.bin` liegt, verlangt `POST /api/auth/password` zusätzlich eine bestehende Sitzung und antwortet sonst mit 401. Dann bleibt nur der Weg über den [Vault zurücksetzen](#vault-zurücksetzen) – dabei gehen alle Secrets verloren. Liegt der Passwort-Hash nicht im Vault (frische Installation oder bereits zurückgesetzter Vault), genügt der Weg oben.

### Szenario 3: TOTP verloren

```bash
# Ohne Backup des TOTP-Secrets:

1. Config editieren
   # Unter "auth:" die Zeile "totp_enabled: false" setzen

2. AuraGo neu starten

3. 2FA neu einrichten (QR-Code wird neu generiert)
```

Hast du das TOTP-Secret gesichert, trägst du es in eine neue Authenticator-App ein und meldest dich mit dem vorhandenen Passwort an – ein Reset ist dann nicht nötig. Das Secret liegt im Vault unter `auth_totp_secret`; die Web-UI zeigt es beim Einrichten der 2FA an.

### Log-Analyse

```bash
# Auth-bezogene Ereignisse filtern
grep "\[Auth\]" log/aurago.log

# Muster für Angriffsversuche
# (Die Logmeldung lautet "[Auth] Failed login attempt"; eine Sperrung hat
#  keine eigene Logzeile, sondern zeigt sich an den wiederholten Fehlversuchen.)
grep -i "failed login\|unauthorized" log/aurago.log

# Vault-Zugriffe
grep "vault\|secret" log/aurago.log | grep -v "secret_key"
```

---

## Deep Dive: Kryptographische Implementierung

### AES-256-GCM Details

```go
// Vereinfachte Darstellung
block, _ := aes.NewCipher(key)      // 256-Bit Schlüssel
gcm, _ := cipher.NewGCM(block)      // GCM-Modus
nonce := make([]byte, gcm.NonceSize()) // 96-Bit Nonce
io.ReadFull(rand.Reader, nonce)     // Kryptographisch sicher

ciphertext := gcm.Seal(nonce, nonce, plaintext, nil)
```

**Sicherheitseigenschaften:**
- **Vertraulichkeit:** AES-256 Verschlüsselung
- **Integrität:** GCM-Authentifizierung (AEAD)
- **Non-Replay:** Eindeutiger Nonce pro Operation
- **Forward Secrecy:** Keine implizite Key-Derivation

### Session-Cookie Sicherheit

```text
Cookie: aurago_session=<payload>.<hmac>

payload = base64("user|<expiry_unix>")
hmac = SHA256(secret + payload)
```

- **HttpOnly:** Verhindert XSS-Zugriff auf Cookie
- **SameSite=Strict:** CSRF-Schutz
- **HMAC-SHA256:** Integritätsschutz
- **Ablauf:** Konfigurierbar (Standard: 24 Stunden)

---

## Öffentlicher Zugang

| Schutz | Empfehlung |
|--------|------------|
| Login | Auth an, bevor irgendetwas nicht mehr nur localhost ist |
| TOTP | 2FA für jeden internetseitigen Zugriff |
| Proxy-Vertrauen | `behind_proxy` + `trusted_proxy_cidrs` setzen, sonst Forward-Header ignorieren |
| Security Proxy | Verwaltetes Caddy für TLS, Ratenbegrenzung, IP-Filter und Basic Auth |
| Tunnel / VPN | Cloudflare Tunnel oder Tailscale statt Port-Forward |
| Webhooks | Token oder HMAC, enge Scopes, Rate-Limits |
| Danger Zone | Aus, bis du das Feature wirklich brauchst |
| Unsafe-Ausnahmen | `allow_unauthenticated_remote`, `allow_unsafe_host_execution` und `allow_unsandboxed_shell` bleiben `false` |
| Backups | `.ago`-Backups verschlüsseln, Passphrase nicht ins Repo. Ohne Passwort lässt der Desktop-Teil Dateien aus, die nach Zugangsdaten oder Schlüsseln aussehen; mit Passwort sind sie dabei |

Bei Verdacht: Keys beim Provider drehen, Webhook-Tokens ungültig machen, Logs lesen, Vault-Secrets neu erzeugen.

## Zusammenfassung

| Feature | Konfiguration | Empfohlene Einstellung |
|---------|---------------|------------------------|
| Vault-Verschlüsselung | `AURAGO_MASTER_KEY` env | 64 zufällige Hex-Zeichen |
| Passwort-Auth | `auth.enabled` | `true` (Produktion) |
| 2FA | `auth.totp_enabled` | `true` (externer Zugriff) |
| Session-Timeout | `auth.session_timeout_hours` | `24` |
| Rate Limiting | `auth.max_login_attempts` | `5` |
| Proxy-Vertrauen | `server.https.trusted_proxy_cidrs` | Explizite Proxy-IPs/CIDRs |
| SSRF-Schutz | `internal/security/ssrf.go` | Immer aktiv, kein Gate |
| Host-Ausführung | `agent.allow_unsafe_host_execution` | `false` |
| Host-Shell ohne Sandbox | `agent.allow_unsandboxed_shell` | `false` |
| Docker-Gate | `docker.readonly` | `true` (Monitoring) |
| Vault-Gate | `tools.secrets_vault.readonly` | `true` |

---

> [!TIP]
> **Nächste Schritte:**
> - **[Co-Agenten](15-coagents.md)** – Parallele Agenten sicher nutzen
> - **[Konfiguration](07-configuration.md)** – Feintuning aller Parameter
> - **[Docker-Deployment](../../docker_installation.md)** – Isolierte Produktivumgebung

---

**Vorheriges Kapitel:** [Kapitel 13: Dashboard](./13-dashboard.md)
**Nächstes Kapitel:** [Kapitel 15: Co-Agenten](./15-coagents.md)
