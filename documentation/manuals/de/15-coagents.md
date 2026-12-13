# Kapitel 15: Co-Agenten

<p align="center">
  <a href="../images/manual-missions.webp"><img src="../images/manual-missions.webp" width="480" alt="Zwei kleine Helfer-Gophers neben dem Haupt-Gopher"></a>
</p>

Helfer für Teilaufgaben. Eigenes Modell, eigene Limits, kein Zugriff auf deine Persönlichkeitsnotizen.

---

## Inhaltsverzeichnis

1. [Was sind Co-Agenten?](#was-sind-co-agenten)
2. [Wann Co-Agenten nutzen?](#wann-co-agenten-nutzen)
3. [Konfiguration](#konfiguration)
4. [Co-Agenten spawnen](#co-agenten-spawnen)
5. [Co-Agenten verwalten](#co-agenten-verwalten)
6. [Use Cases und Beispiele](#use-cases-und-beispiele)
7. [Limitierungen und Constraints](#limitierungen-und-constraints)
8. [Ressourcen-Management](#ressourcen-management)
9. [Sicherheitsaspekte](#sicherheitsaspekte)
10. [Monitoring paralleler Agenten](#monitoring-paralleler-agenten)
11. [Deep Dive: Lifecycle eines Co-Agenten](#deep-dive-lifecycle-eines-co-agenten)
12. [Troubleshooting](#troubleshooting)
13. [Zusammenfassung](#zusammenfassung)

---

## Was sind Co-Agenten?

Co-Agenten sind eigenständige Helfer-Agenten, die der Haupt-Agent (Main Agent) dynamisch spawnen kann. Sie arbeiten parallel an Teilaufgaben und liefern ihre Ergebnisse zurück.

```text
┌────────────────────────────────────────────────────────────┐
│                        Main Agent                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐                 │
│  │Personality│  │  Memory   │  │  Tools   │                 │
│  │  Engine   │  │  (R/W)   │  │ Dispatch │                 │
│  └──────────┘  └────┬─────┘  └──────────┘                 │
│                     │ READ-ONLY Snapshot                    │
│         ┌───────────┼───────────┐                          │
│         ▼           ▼           ▼                          │
│  ┌─────────┐  ┌─────────┐  ┌─────────┐                    │
│  │Co-Agent 1│  │Co-Agent 2│  │Co-Agent 3│  (max_concurrent)│
│  │ Model B  │  │ Model B  │  │ Model B  │                  │
│  │ Task: A  │  │ Task: B  │  │ Task: C  │                  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘                 │
│       │ Result       │ Result      │ Result                │
│       └──────────────┴─────────────┘                       │
│                      ▼                                     │
│              CoAgentRegistry                               │
└────────────────────────────────────────────────────────────┘
```

### Kernprinzipien

| Prinzip | Beschreibung |
|---------|--------------|
| **Isolation** | Co-Agenten beeinflussen weder Personality-Engine noch Memory des Main-Agenten |
| **Read-Only Memory** | Co-Agenten erhalten einen Snapshot relevanter Informationen, schreiben aber nicht zurück |
| **Eigenes Limit** | Jeder Co-Agent hat eigenen Token-Counter und Circuit-Breaker |
| **Sicherheit** | Alle Security-Features (Guardian, Path-Traversal, etc.) gelten unverändert |
| **Keine User-Interaktion** | Co-Agenten kommunizieren nur über den Result-Channel mit dem Main-Agenten |
| **Deterministisch stoppbar** | Main-Agent kann jeden Co-Agenten per `context.Cancel()` sofort beenden |

---

## Wann Co-Agenten nutzen?

### Ideale Anwendungsfälle

| Szenario | Beispiel | Warum Co-Agenten? |
|----------|----------|-------------------|
| **Parallele Recherche** | „Recherchiere gleichzeitig: Go 1.26 Features, Docker Best Practices, Python CVEs“ | 3x schneller als sequenziell |
| **Datenaggregation** | „Analysiere Logs von 5 verschiedenen Servern“ | Isolierte Fehlerbehandlung pro Server |
| **Vergleichsstudie** | „Vergleiche Preise von 4 verschiedenen Anbietern“ | Keine Beeinflussung durch vorherige Ergebnisse |
| **Multi-Source-Analyse** | „Extrahiere Daten aus PDF, Website und API“ | Spezialisierte Tools pro Quelle |
| **Datenverarbeitung** | „Verarbeite 10 Dateien unabhängig“ | Keine Blockierung des Main-Agenten |
| **Code-Review** | „Syntax, Sicherheit, Performance-Prüfungen“ | Verschiedene Modelle pro Aspekt |
| **A/B-Test** | „Vergleiche zwei Ansätze“ | Gleichzeitige Ausführung |

### Wann NICHT nutzen

> [!WARNING]
> Co-Agenten sind NICHT geeignet für:
> - **Aufgaben mit Abhängigkeiten** (Task B braucht Ergebnis von Task A)
> - **Kontext-sensitive Operationen** (wo jeder Schritt auf dem vorherigen aufbaut)
> - **Sehr einfache Aufgaben** (Overhead zu hoch)
> - **Echtzeit-Interaktionen** (kein User-Feedback während der Ausführung)
> - **Speicherintensive Operationen** (Ressourcenkonkurrenz)

---

## Konfiguration

> [!TIP]
> **Zuerst die Web-UI:** Öffne **Konfiguration → Agent-Verhalten → Co-Agenten**, um das System zu aktivieren, Parallelitätsgrenzen zu setzen, einen Provider zuzuweisen und Spezialisten zu konfigurieren. Die YAML-Referenz unten gilt für Installationen ohne Web-UI oder für fortgeschrittene Setups.

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Verhalten → Co-Agenten**.
2. Aktiviere Co-Agenten und setze **Max Concurrent** (maximal gleichzeitige Agenten).
3. Konfiguriere den LLM-Provider der Co-Agenten (leer lassen = Haupt-Provider).
4. Passe Circuit-Breaker-Grenzen und optional **Budget Quota Percent** an.
5. Aktiviere oder deaktiviere Spezialisten (researcher, coder, designer, security, writer).
6. Speichere und starte AuraGo bei Bedarf neu.

### YAML-Referenz

```yaml
# Co-Agent System (optionale parallele Helfer)
co_agents:
  enabled: false                   # System aktivieren
  max_concurrent: 3                # Max. gleichzeitig laufende Co-Agenten
  queue_when_busy: true            # In Warteschlange, wenn alle Slots belegt sind
  max_context_hints: 6             # Max Kontext-Hinweise pro Co-Agent
  max_context_hint_chars: 180      # Max Zeichen pro Kontext-Hinweis
  max_result_bytes: 100000         # Max Ergebnisgröße in Bytes (~100 KB)
  budget_quota_percent: 25         # Max. Budget-Anteil für Co-Agenten (%) (0 = deaktiviert)
  cleanup_interval_minutes: 10     # Automatische Aufräum-Intervall
  cleanup_max_age_minutes: 30      # Max Alter abgeschlossener Co-Agenten

  # LLM-Konfiguration für Co-Agenten (Provider-Referenz)
  llm:
    provider: ""                   # Provider-ID (Referenz auf providers-Eintrag, z. B. "openrouter")
    base_url: ""                   # Leer = Haupt-Provider
    api_key: ""                    # Leer = Haupt-Provider API-Key
    model: ""                      # Leer = Haupt-Modell; z.B. "meta-llama/llama-3.1-8b-instruct:free"

  # Eigene Limits pro Co-Agent
  circuit_breaker:
    max_tool_calls: 12             # Max Tool-Calls pro Co-Agent-Auftrag
    timeout_seconds: 300           # Max Laufzeit pro Co-Agent (5 Min.)
    max_tokens: 0                  # Token-Budget (0 = unbegrenzt)

  # Wiederholungen bei fehlgeschlagenem Start
  retry_policy:
    max_retries: 1                 # Anzahl der Wiederholungen
    retry_delay_seconds: 5         # Wartezeit zwischen den Versuchen
    retryable_error_patterns:      # Teilstring-Muster für wiederholbare Fehler
      - deadline exceeded
      - timeout
      - timed out
      - temporarily unavailable
      - temporary failure
      - rate limit
      - too many requests
      - connection reset
      - connection refused
      - connection aborted
      - broken pipe
      - eof
      - unavailable
      - network is unreachable

  # Spezialisten-Rollen (je Rolle: enabled, additional_prompt, cheatsheet_id, llm.provider, circuit_breaker)
  specialists:
    researcher:
      enabled: false
    coder:
      enabled: false
    designer:
      enabled: false
    security:
      enabled: false
    writer:
      enabled: false
```

### Standardwerte

| Parameter | Default | Beschreibung |
|-----------|---------|--------------|
| `enabled` | `false` | Deaktiviert – muss explizit aktiviert werden |
| `max_concurrent` | `3` | Gleichzeitige Co-Agenten |
| `queue_when_busy` | `true` | Warteschlange, wenn alle Slots belegt sind |
| `max_context_hints` | `6` | Max Kontext-Hinweise |
| `max_context_hint_chars` | `180` | Max Zeichen pro Hinweis |
| `max_result_bytes` | `100000` | Max Ergebnisgröße (~100 KB) |
| `budget_quota_percent` | `25` | Budget-Anteil für Co-Agenten |
| `cleanup_interval_minutes` | `10` | Aufräum-Intervall |
| `cleanup_max_age_minutes` | `30` | Max Alter abgeschlossener Agenten |
| `max_tool_calls` | `12` | Tool-Calls pro Auftrag |
| `timeout_seconds` | `300` | 5 Minuten Timeout |
| `max_tokens` | `0` | Unbegrenzt |

Ein Co-Agent in der Warteschlange wartet höchstens `timeout_seconds` auf einen freien Slot. Wird rechtzeitig keiner frei, endet er als `failed` und belegt keinen Slot. Das Laufzeitbudget `timeout_seconds` beginnt erst, wenn der Co-Agent die Warteschlange verlässt.

### Vererbte Rechte und Grenzen

Ein Kindagent übernimmt die Tool- und Agent-Skill-Beschränkungen seines Elternlaufs. Eine ausdrücklich leere Freigabeliste erlaubt nichts; Rollenregeln und die aktuelle Konfiguration dürfen Rechte nur weiter einschränken. Der ursprüngliche menschliche Auftrag bleibt die Autorisierungsgrundlage, getrennt von der modellgeschriebenen Teilaufgabe. Herkunftsmarkierungen externer und privater Inhalte samt Ablaufzeiten bleiben erhalten. Initialisierte Datenbanken und Dienste stehen für erlaubte Lesezugriffe bereit.

Researcher behält Python zur Datenverarbeitung einschließlich Python-Sandbox und Python-Agent-Skill-Skripten, darf aber keine Shell, Sudo oder Remote-Shell verwenden. Designer darf keinen freien Code und keine Agent-Skill-Skripte ausführen. Security behält Shell/Python für Analysen unter den bestehenden Freigaben und Sandbox-Regeln; diese Interpreter sind technisch nicht schreibgeschützt. Registrierte Skills behalten ihre konfigurierten Freigaben. Writer hat keine Tools.

Der aufgelöste Wert von `max_tool_calls` bleibt auch bei Homepage-Aufgaben eine feste Obergrenze. `max_tokens` umfasst alle erfassten Modellantworten über Runden und Wiederholungen hinweg; nach Erschöpfung beginnt keine weitere Arbeit. Statuszähler werden laufend erhöht und bleiben bei Fehlern, Timeout und Abbruch erhalten. Budget und Quote sperren neue Starts einschließlich wartender Aufträge beim Ausführungsbeginn, aber keine Statusabfragen, Ergebnisse oder ausdrücklich beauftragten Stopps. Das Ende des HTTP-Requests des Elternlaufs stoppt den Kindagenten nicht.

`max_context_hint_chars` zählt Unicode-Codepoints. Zusätzlich gelten UTF-8-sichere Byte- und Tokenlimits für den Prompt. Kindlauf und Modellverbindung verwenden dieselbe Provider-Identität und dieselben Modellfähigkeiten.

### Standardprompt für den Writer-Spezialisten

Der `writer`-Spezialist nutzt standardmäßig einen mehrsprachigen Natural-Writing-Zusatzprompt in `co_agents.specialists.writer.additional_prompt`. Er hilft dem Autor-Co-Agenten, generische KI-Formulierungen zu vermeiden, Sprache und Register der Aufgabe zu erhalten und bei Umschreibungen keine Fakten zu erfinden. Writer-Co-Agenten haben keine Laufzeit-Tools und schreiben aus dem übergebenen Material. Fehlende Fakten melden sie dem Hauptagenten; der Stilprompt kann keine Tool-Rechte erteilen. Setze das Feld auf `""`, um den Default zu deaktivieren, oder ersetze ihn durch eigene Schreibregeln.

Der kompakte Zusatz übernimmt das Konzept von [Humanizer 3.0](https://github.com/blader/humanizer/blob/main/SKILL.md): künstliche Gegensätze, aufgeblasene Aussagen und wiederholte Schlusssätze gezielt überarbeiten, ohne die eigene Stimme zu glätten. Er ergänzt Regeln für deutsche und mehrsprachige Texte, schützt Zitate und technische Angaben und prüft vor der Ausgabe still auf verlorene Aussagen, erfundene Details und neue Floskeln. Bestehende eigene Zusatzprompts werden bei Updates nicht ersetzt. Herkunft und MIT-Lizenz stehen in `THIRD_PARTY_NOTICES.md`.

### Modell-Auswahl

> [!TIP]
> Nutze für Co-Agenten ein kleineres, schnelleres Modell als den Main-Agenten:

| Main-Agent | Co-Agent (Empfohlen) | Grund |
|------------|----------------------|-------|
| GPT-4 | Llama-3.1-8B | Kosten sparen |
| Claude-3-Opus | Gemini-Flash | Geschwindigkeit |
| Arcee-Trinity | Qwen-2.5-7B | Lokale Modelle |

---

## Co-Agenten spawnen

### Über das Tool-System

Der Main-Agent spawnnt Co-Agenten über das `co_agent`-Tool mit der Operation `spawn`:

```json
{
  "action": "co_agent",
  "operation": "spawn",
  "task": "Recherchiere die neuesten Go 1.26 Features. Nutze web_search und fasse die 5 wichtigsten Änderungen zusammen.",
  "context_hints": ["Wir arbeiten an einem Backend-Projekt", "Fokus auf Performance"]
}
```

### Antwort bei Erfolg

```json
{
  "status": "ok",
  "co_agent_id": "coagent-1",
  "state": "running",
  "available_slots": 2,
  "message": "Co-Agent started. Use operation 'list' to check status and 'get_result' when completed."
}
```

Der Text in `message` stammt unverändert aus dem Code. Steht der Co-Agent in der Warteschlange, meldet AuraGo stattdessen `Co-Agent queued because all slots are busy. Use operation 'list' to monitor queue position.`

### Status-Überprüfung

```json
{
  "action": "co_agent",
  "operation": "list"
}
```

**Antwort:**
```json
{
  "status": "ok",
  "available_slots": 0,
  "max_slots": 3,
  "co_agents": [
    {
      "id": "coagent-1",
      "task": "Go 1.26 features...",
      "state": "completed",
      "runtime": "34.2s",
      "tokens_used": 2100,
      "tool_calls": 5
    },
    {
      "id": "coagent-2",
      "task": "Docker multi-stage best practices...",
      "state": "running",
      "runtime": "28.5s"
    }
  ]
}
```

### Ergebnis abrufen

```json
{
  "action": "co_agent",
  "operation": "get_result",
  "co_agent_id": "coagent-1"
}
```

Wenn der Co-Agent noch queued oder running ist, wartet `get_result` serverseitig für ein begrenztes Intervall. Ein laufender Co-Agent ist nicht fehlgeschlagen, nur weil keine Teil-Tokens sichtbar sind; non-streaming LLM-Calls bleiben oft still, bis der Provider antwortet.

**Antwort:**
```json
{
  "status": "ok",
  "co_agent_id": "coagent-1",
  "result": "## Go 1.26 Features\n1. Improved garbage collector..."
}
```

---

## Co-Agenten verwalten

### Alle Operationen im Überblick

| Operation | Parameter | Beschreibung |
|-----------|-----------|--------------|
| `spawn` | `task`, `context_hints`, `priority`, `output_schema` | Startet einen allgemeinen Co-Agenten |
| `spawn_specialist` | `task`, `specialist`, `context_hints`, `priority`, `output_schema` | Startet einen Spezialisten (`researcher`, `coder`, `designer`, `security`, `writer`) |
| `list` | — | Zeigt alle Co-Agenten mit Status |
| `get_result` | `co_agent_id` | Wartet kurz und holt Ergebnis oder aktuellen Terminal-Status |
| `stop` | `co_agent_id` | Bricht laufenden Co-Agenten ab |
| `stop_all` | — | Bricht ALLE Co-Agenten ab |

### Co-Agenten stoppen

```json
// Einzelnen stoppen
{
  "action": "co_agent",
  "operation": "stop",
  "co_agent_id": "coagent-2"
}

// Alle stoppen (Notfall)
{
  "action": "co_agent",
  "operation": "stop_all"
}
```

### Zustände eines Co-Agenten

| Status | Bedeutung | Aktion möglich |
|--------|-----------|----------------|
| `queued` | Wartet auf einen freien Slot | `list` |
| `running` | Läuft noch | `list`, `get_result`, `stop` nur bei explizitem Abbruchwunsch |
| `completed` | Erfolgreich beendet | `get_result` |
| `failed` | Fehler aufgetreten | `get_result` (zeigt Fehler) |
| `cancelled` | Manuell abgebrochen | `list` |

---

## Use Cases und Beispiele

### Use Case 1: Parallele Recherche

**User-Anfrage:**
> „Recherchiere parallel: 1) Neueste Go 1.26 Features, 2) Docker Multi-Stage Best Practices, 3) Python 3.12 CVEs“

**Ausführung durch Main-Agent:**

```json
// Co-Agent 1 spawnen
{"action": "co_agent", "operation": "spawn", "task": "Recherchiere Go 1.26 Features"}
→ coagent-1

// Co-Agent 2 spawnen
{"action": "co_agent", "operation": "spawn", "task": "Recherchiere Docker Multi-Stage Best Practices"}
→ coagent-2

// Co-Agent 3 spawnen
{"action": "co_agent", "operation": "spawn", "task": "Recherchiere Python 3.12 CVEs"}
→ coagent-3
```

**Nach Abschluss:**
```json
{"action": "co_agent", "operation": "get_result", "co_agent_id": "coagent-1"}
{"action": "co_agent", "operation": "get_result", "co_agent_id": "coagent-2"}
{"action": "co_agent", "operation": "get_result", "co_agent_id": "coagent-3"}
```

**Gesamtlaufzeit:** ~35 Sekunden statt ~90 Sekunden sequenziell

### Use Case 2: Multi-Server Log-Analyse

```json
// Für jeden Server einen Co-Agenten
{"action": "co_agent", "operation": "spawn",
 "task": "Analysiere /var/log/syslog auf server01 auf Fehler. Nutze ssh_execute."}

{"action": "co_agent", "operation": "spawn",
 "task": "Analysiere /var/log/syslog auf server02 auf Fehler. Nutze ssh_execute."}

{"action": "co_agent", "operation": "spawn",
 "task": "Analysiere /var/log/syslog auf server03 auf Fehler. Nutze ssh_execute."}
```

**Ergebnis:** ein kombinierter Fehlerbericht aller Server

### Use Case 3: Daten-Extraktion aus verschiedenen Quellen

```json
// PDF-Analyse
{"action": "co_agent", "operation": "spawn",
 "task": "Extrahiere alle Tabellen aus report.pdf", "context_hints": ["Finanzbericht Q4"]}

// Website-Scraping
{"action": "co_agent", "operation": "spawn",
 "task": "Scrape Preise von example.com/produkte"}

// API-Abfrage
{"action": "co_agent", "operation": "spawn",
 "task": "Rufe REST-API ab: GET api.example.com/v2/stats"}
```

**Beispiel:** 10 PDFs auf 3-4 Co-Agenten verteilen, die Ergebnisse zusammenführen.

---

## Limitierungen und Constraints

### Architektonische Limits

| Limit | Wert | Erklärung |
|-------|------|-----------|
| **Max Concurrent** | Konfigurierbar (Default: 3) | Begrenzt RAM/CPU-Verbrauch |
| **Nested Co-Agents** | Verboten | Co-Agenten können keine Sub-Co-Agenten spawnen |
| **Memory Writes** | Verboten | Co-Agenten können Memory/Notes/KG nicht verändern |
| **Cron-Jobs** | Verboten | Kein Zugriff auf Scheduler |
| **User-Interaktion** | Keine | Fortschritt und Ergebnisse gehen an die Registry |
| **Max Tool-Calls** | 12 | Konfigurierbar |
| **Max Laufzeit** | 300s | Konfigurierbar |
| **Max Tokens** | Unbegrenzt (0) | Konfigurierbar |

### Tool-Blacklist für Co-Agenten

Co-Agenten können folgende Tools **NICHT** nutzen:

| Tool | Einschränkung |
|------|---------------|
| `correct_memory`, `remember_learning` | Nur der Main-Agent darf Gedächtnis korrigieren |
| `manage_memory`, `core_memory` | Kein Schreiben (nur `read`, `query`, `list`, `get`, `view_profile`) |
| `remember` | Kein Speichern neuer Fakten |
| `manage_knowledge`, `knowledge_graph` | Keine Write-Operationen (nur `query`, `search`, `get`, `get_node`, `get_neighbors`, `subgraph`) |
| `get_secret`, `secrets_vault` | Kein Zugriff auf den Secret-Vault |
| `manage_notes`, `notes`, `todo` | Nur `list` |
| `manage_journal`, `journal` | Nur `list`, `search`, `get_summary` |
| `manage_plan` | Nur `list`, `get` |
| `manage_appointments` | Nur `list`, `get` |
| `manage_todos` | Nur `list`, `get` |
| `co_agent`, `co_agents` | Keine Rekursion (keine Sub-Co-Agenten) |
| `virtual_workspace`, `virtual_browser`, `virtual_computer_ui` | Kein Zugriff (Workspaces und virtueller Desktop gehören dem Main-Agenten) |
| `browser_linux` | Kein Zugriff auf den Browser Linux des Main-Agenten |
| `code_studio_workspace` | Kein Zugriff auf Code-Studio-SSH-Workspaces |
| `tubewatch` | Nur `list_new`, `list_channels` |
| `follow_up` | Kein Self-Scheduling |
| `wait_for_event` | Kein Zugriff auf Warteschlüssel-Ereignisse |
| `question_user`, `request_vault_secret` | Keine Rückfragen an den Benutzer |
| `cron_scheduler`, `manage_schedule`, `schedule_cron` | Kein Cron-Zugriff |
| `manage_missions` | Nur `list`, `get` und `status` |
| `manage_webhooks` | Keine Webhook-Verwaltung |
| `manage_outgoing_webhooks` | Nur `list` |
| `manage_updates` | Nur `check` |
| `save_tool`, `create_skill_from_template`, `set_skill_documentation` | Keine neuen persistenten Tools oder Skills |
| `manage_daemon` | Nur `list`, `status` |

A2A-Anfragen laufen ebenfalls als Co-Agenten, mit weiteren Grenzen: Sie dürfen mit den Datei-Tools und den Editoren keine Dateien schreiben, die Archiv-, PDF-, Bild- und Medien-Tools verlieren ihre Schreiboperationen, und den virtuellen Desktop sowie die Homepage-Projekte dürfen sie nicht ändern (diese Tools behalten nur ihre Lese-Operationen), keine Shell-Befehle, kein Python, keine Skills und keine gespeicherten Tools ausführen, und ihr Text erreicht den Agenten als isolierte externe Daten, nie als Anfrage des Besitzers. Lesezugriffe auf Gedächtnis, Wissensgraph, Journal und Notizen, Web-Tools und die übrigen Lese-Operationen bleiben einem entfernten Agenten offen; andere Tools ohne Einschränkung, etwa die Office-Tools, Desktop-Notizen und QR-Codes, bleiben einer Gegenstelle ebenfalls offen; aktiviere den A2A-Server deshalb nur für Gegenstellen, denen du diesen Zugriff anvertraust.

A2A-Gegenstellen können Docker-Ressourcen einsehen, Ansible-Status und Inventar
abfragen und MCP-Server und -Tools auflisten. Docker Compose, Ansible-Ausführung
und Aufrufe von MCP-Tools brauchen einen lokalen Agenten.

Co-Agenten **dürfen**:
- Leseoperationen (`query_memory`, `search`)
- Dateisystem-Tools
- Web-Tools
- Ausführungswerkzeuge (mit denselben Einschränkungen)

### Zeitliche Limits

Unter **Konfiguration → Agent-Verhalten → Co-Agenten** → Circuit Breaker:

### YAML-Referenz
```yaml
# Default: 5 Minuten pro Co-Agent
circuit_breaker:
  timeout_seconds: 300
```

> [!WARNING]
> Wenn ein Co-Agent das Timeout erreicht, wird er hart beendet. Das Ergebnis ist dann unvollständig.

---

## Ressourcen-Management

### Speicher-Verbrauch

| Komponente | Pro Co-Agent | Bei 3 Concurrent |
|------------|--------------|------------------|
| LLM-Context | ~2-8 MB | ~6-24 MB |
| History (ephemeral) | ~1-4 MB | ~3-12 MB |
| Goroutine-Stack | ~2 KB | ~6 KB |
| **Gesamt** | ~3-12 MB | ~9-36 MB |

Jeder Co-Agent:
- bekommt seinen eigenen In-Memory-Verlauf (ephemeral)
- teilt sich den Nur-Lesen-Zugriff auf die Datenbanken
- nutzt dieselbe Python-Venv

**Empfehlung:** Beobachte den RAM-Verbrauch mit `max_concurrent: 3` auf Systemen mit 4 GB+ RAM.

### CPU-Nutzung

- Co-Agenten laufen in eigenen Goroutinen (leichte Threads)
- Parallelität durch Go-Scheduler verwaltet
- Die CPU-Last skaliert mit der Zahl gleichzeitiger Co-Agenten, der Komplexität der Aufgaben und den LLM-Antwortzeiten
- LLM-Calls sind Netzwerk-bound, nicht CPU-bound

### Token-Budget

Setze `max_tokens`, damit die Kosten nicht explodieren.

> 🖥️ **Web-UI:** **Konfiguration → Agent-Verhalten → Co-Agenten** → Circuit Breaker → **Max Tokens**.

### YAML-Referenz
```yaml
# Optional: Token-Limit pro Co-Agent
co_agents:
  circuit_breaker:
    max_tokens: 8000          # Kumulatives Budget für alle Modellantworten
```

> [!TIP]
> Setze `max_tokens` für kostenkontrollierte Umgebungen. Das Budget zählt alle erfassten Modellantworten einschließlich Wiederholungen; bei Erschöpfung beginnt keine weitere Arbeit.

---

## Sicherheitsaspekte

### Geltende Security-Features

| Feature | Gilt für Co-Agenten? | Implementierung |
|---------|---------------------|-----------------|
| Path-Traversal-Guards | ✅ Ja | Gleicher `DispatchToolCall` Code |
| Guardian | ✅ Ja | Gleiche Guardian-Instanz |
| Docker Name Validation | ✅ Ja | Gleicher Code in docker.go |
| HTTP Client Timeouts | ✅ Ja | Gleiche Clients/Timeouts |
| Vault Encryption | ✅ Ja | Gleiche Vault-Instanz |
| Shell Execution Sandbox | ✅ Ja | Gleiche Workspace-Beschränkungen |
| Circuit Breaker | ✅ Ja | Eigene, konfigurierbare Limits |
| Context Timeout | ✅ Ja | `context.WithTimeout` pro Co-Agent |

### Zusätzliche Schutzmaßnahmen

1. **Rekursions-Schutz:** Kein `co_agent`-Tool für Co-Agenten
2. **Slot-Limit:** Begrenzt parallele Ausführung
3. **Timeout:** Hartes Zeitlimit pro Co-Agent
4. **Token-Budget:** Optional begrenzbar
5. **Kein User-Kontakt:** Fortschritt wird intern erfasst; keine Rückfragen an dich
6. **Memory-Isolation:** Write-Ops per Tool-Blacklist blockiert

### Risiko-Analyse

| Risiko | Schwere | Mitigierung |
|--------|---------|-------------|
| Co-Agent überschreibt Datei, die Main-Agent liest | Mittel | Shared Workspace = akzeptables Risiko |
| Co-Agent verbraucht zu viele API-Tokens | Mittel | Token-Budget + Timeout |
| Co-Agent blockiert Server durch Shell-Prozess | Niedrig | Timeout + ProcessRegistry |
| Injection-Payload im Ergebnis | Niedrig | Main-Agent parsed als Plain-Text |
| Rate-Limiting durch parallele LLM-Calls | Mittel | `max_concurrent` begrenzen |

### Best Practices

- Nutze für Co-Agenten ein günstigeres/schnelleres Modell
- Setze vernünftige Timeouts
- Überwache den Token-Verbrauch
- Überschreite nicht 3-5 gleichzeitige Agenten
- Nutze nach Möglichkeit den Nur-Lesen-Modus

---

## Monitoring paralleler Agenten

### Über die Web-UI

Das Dashboard zeigt Co-Agenten im Bereich **Tools** auf der Karte **Aktivität** an:
- Auftrag (oder ID), mit Spezialisten-Symbol, wenn eines gesetzt ist
- Zustand: queued, running, completed, failed oder cancelled
- Laufzeit, Warteschlangenposition und Anzahl der Wiederholungen

```text
┌─────────────────────────────────────────┐
│  Co-Agent Status                        │
├─────────────────────────────────────────┤
│  🟢 coagent-1  [completed]  34s         │
│  🟡 coagent-2  [running]    28s         │
│  🟡 coagent-3  [running]    22s         │
│                                         │
│  Slots: 0/3 belegt                      │
└─────────────────────────────────────────┘
```

### Über die API

Co-Agenten haben **keine** eigenen `/api/co-agents`-Routen. Überwache sie so:

> [!NOTE]
> Das Beispiel nutzt `http://localhost:8088`. Bei einer HTTPS-Installation (Standard ab Neuinstallation) ersetze die Adresse durch `https://localhost` oder `https://localhost:8443` und ergänze `-k`, solange das Zertifikat selbst signiert ist.

```bash
# Dashboard-Aktivität (Feld coagents)
curl http://localhost:8088/api/dashboard/activity

# Oder per co_agent-Tool:
# {"action":"co_agent","operation":"list"}
# {"action":"co_agent","operation":"get_result","co_agent_id":"coagent-1"}
```

### Logging

Co-Agent-Aktivitäten werden mit `component=co-agent` geloggt:

```text
2026-03-08T10:30:00Z [co-agent] [co_id=coagent-1] Co-Agent started task="Recherchiere..."
2026-03-08T10:30:34Z [co-agent] [co_id=coagent-1] Co-Agent completed tokens=2100
2026-03-08T10:30:34Z [co-agent] [co_id=coagent-2] Co-Agent stopped (timeout)
```

### Operative Grenzen und Sicherheit

| Bereich | Empfehlung |
|---------|------------|
| Parallelität | `max_concurrent` niedrig halten, bis Token- und CPU-Effekt klar sind |
| Budgets | Je Co-Agenten ein explizites Token-Limit setzen und Circuit Breaker nutzen |
| Werkzeugzugriff | Memory-Schreibzugriff, destruktive Werkzeuge und verschachtelte Co-Agenten nur bei Bedarf erlauben |
| Ergebnisbehandlung | Co-Agenten-Ergebnisse als Hinweis behandeln, nicht als automatisch verlässliche Wahrheit |
| Lange Aufgaben | Für Aufgaben, die lange Wartezeiten überstehen müssen, Mission Control, Daemon-Skills oder `wait_for_event` nutzen |

Spezialisten eignen sich am besten für abgegrenzte, unabhängig prüfbare Aufgaben: Recherche, Code-Review, Sicherheitsprüfungen, Textentwürfe und parallele Datensammlung. Vermeide sie für Aufgaben, die eine unmittelbare Interaktion mit dem Benutzer oder privilegierte Änderungen brauchen.

### Metriken

| Metrik | Quelle | Nutzen |
|--------|--------|--------|
| Laufzeit | Registry | Performance-Analyse |
| Tokens Used | Registry | Kostenkontrolle |
| Tool Calls | Registry | Effizienz-Messung |
| Success Rate | Logs | Zuverlässigkeit |

---

## Deep Dive: Lifecycle eines Co-Agenten

```text
Main-Agent                          Co-Agent Goroutine
    │                                      │
    ├─ spawn("Analysiere X")               │
    │   ├─ Rechte kopieren; Quote prüfen   │
    │   ├─ Eigener Abbruchkontext          │
    │   ├─ Registry.Register() ──────────► │ Goroutine startet
    │   └─ return co_agent_id              │ ├─ Ggf. auf freien Slot warten
    │                                      │ ├─ Quote prüfen; Timeout starten
    │                                      │ ├─ Provider/Client + Prompt
    │   ... Main-Agent arbeitet weiter ... │ ├─ ExecuteAgentLoop()
    │                                      │ │  ├─ LLM Call
    ├─ list() ← Status: "running"         │ │  ├─ Tool Dispatch
    │                                      │ │  ├─ LLM Call
    │                                      │ │  └─ Final Answer
    │                                      │ └─ Registry.Complete(result)
    │                                      │
    ├─ list() ← Status: "completed"        │
    ├─ get_result(id) ← Ergebnis           │
    └─ Ergebnis in Antwort integrieren     │
```

### Ressourcen-Sharing

| Ressource | Sharing-Modell | Begründung |
|-----------|---------------|------------|
| **Config** | Eigener Provider-/Konfigurationssnapshot | Eigene Limits, Personality deaktiviert |
| **LLM Client** | Eigene Instanz | Anderes Model, eigene Rate-Limits |
| **ShortTermMem** | Shared, Read-Only | SQLite ist thread-safe |
| **LongTermMem** | Shared, Read-Only | VectorDB mit RWMutex |
| **Vault** | Shared Reference | Thread-safe, API-Keys benötigt |
| **HistoryManager** | Eigene Instanz | Ephemeral (nicht persistent) |
| **CronManager** | nil | Kein Cron-Zugriff |

---

## Troubleshooting

### Problem: „all 3 co-agent slots are occupied“

**Lösung:**
```json
// Laufende Co-Agenten prüfen
{"action": "co_agent", "operation": "list"}

// Alte Co-Agenten aufräumen oder warten
{"action": "co_agent", "operation": "stop_all"}
```

**Prävention:** Erhöhe `max_concurrent` unter **Konfiguration → Agent-Verhalten → Co-Agenten**:
```yaml
co_agents:
  max_concurrent: 5
```

### Problem: Co-Agent hängt (timeout)

**Symptom:** Status bleibt `running`, aber keine Fortschritte

**Lösung:**
```json
// Manuell stoppen
{"action": "co_agent", "operation": "stop", "co_agent_id": "coagent-X"}
```

**Prävention:** Reduziere `timeout_seconds` oder `max_tool_calls` unter **Konfiguration → Agent-Verhalten → Co-Agenten**:
```yaml
circuit_breaker:
  timeout_seconds: 120
  max_tool_calls: 8
```

### Problem: Ergebnis ist leer

**Ursachen:**
1. Task war zu vage
2. Co-Agent hat Timeout erreicht
3. LLM hat keinen Content zurückgegeben

**Debug:**
```json
// Mit context_hints mehr Kontext geben
{"action": "co_agent", "operation": "spawn",
 "task": "...",
 "context_hints": ["Sehr präzise Anweisung", "Erwartetes Format: Markdown-Liste"]}
```

---

## Zusammenfassung

| Aspekt | Empfehlung |
|--------|------------|
| **Aktivierung** | `co_agents.enabled: true` |
| **Modell** | Günstigeres/schnelleres als Main-Agent |
| **Concurrent** | 3 für Standard-Workload, 5+ für Server |
| **Timeout** | 120–300 Sekunden je nach Task |
| **Token-Budget** | 0 (unbegrenzt) oder 8000+ bei Kostenkontrolle |
| **Einsatz** | Parallele, unabhängige Aufgaben |
| **Vermeiden** | Abhängige Tasks, Echtzeit-Interaktion |

---

> [!TIP]
> **Nächste Schritte:**
> - **[Sicherheit](14-security.md)** – Co-Agenten sicher konfigurieren
> - **[Konfiguration](07-configuration.md)** – Alle Parameter im Detail
> - **[Tools](06-tools.md)** – Verfügbare Werkzeuge kennenlernen

---

**Vorheriges Kapitel:** [Kapitel 14: Sicherheit](./14-security.md)
**Nächstes Kapitel:** [Kapitel 16: Troubleshooting](./16-troubleshooting.md)
