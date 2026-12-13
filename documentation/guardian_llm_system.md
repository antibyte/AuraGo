# AuraGo LLM Guardian System
## Optionale Sicherheitsebene für kritische Operationen

Tool evaluation and clarification use a ceiling of 8192 completion tokens, including
provider reasoning. The configured timeout and spending limits still apply. A
truncated or malformed verdict never becomes an approval; inspect the administrator
log's completion metadata when a routine operation reaches the fail-safe. Do not
disable the Guardian or create writable test fixtures while their cleanup is blocked.

## Executive Summary

Das LLM Guardian System ist eine **optionale, zusätzliche Sicherheitsebene**: Ein dediziertes LLM prüft Tool-Aufrufe, bevor AuraGo sie ausführt. Es sitzt hinter dem regex-basierten Guardian und greift nur dort, wo das Gate `ShouldCheck` den Aufruf durchlässt. Jede Prüfung endet in genau einem Verdikt: `allow`, `block` oder `quarantine`.

**Kernprinzipien:**
- 🔒 **Fail-closed**: Ein Fehler im Guardian blockiert den Aufruf — solange `llm_guardian.fail_safe` nicht bewusst auf `quarantine` oder `allow` steht.
- 🎯 **Nur vollständige Verdikte**: Das Modell antwortet mit genau einer Zeile `DECISION RISK_SCORE REASON`. Unparsbare Antworten werden quarantänisiert, abgeschnittene Antworten je nach `fail_safe` blockiert oder quarantänisiert — nie wird daraus eine Freigabe.
- ⚙️ **Schutzstufe je Werkzeug**: `llm_guardian.tool_overrides` setzt die Stufe pro Werkzeug, `llm_guardian.default_level` gilt als Rückfall.
- 💰 **Kostenkontrolle über das globale Budget**: Der Guardian läuft unter der Budget-Route `guardian`. Das Ausgabenlimit steckt in `budget.*`, nicht im Guardian-Block.

---

## Architektur-Übersicht

```
┌─────────────────────────────────────────────────────────────────┐
│                    TOOL-AUFruf aus dem Agent-Loop               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  STUFE 1: Regex Guardian (bestehend)                             │
│  • ScanForInjection auf Aufruftext und Parameter                 │
│  • Ergebnis: ThreatLevel (none/low/medium/high/critical)        │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  STUFE 2: LLMGuardian.ShouldCheck (internal/security)            │
│  • Stufe = tool_overrides[Tool]  sonst default_level             │
│  • RegexLevel >= medium  → immer prüfen                         │
│  • high → alles prüfen, medium → alles außer Routinen,          │
│    low → nur High-Risk-Werkzeuge                                 │
└─────────────────────────────────────────────────────────────────┘
                    │                    │
            ┌───────┴───────┐    ┌───────┴────────┐
            │ nicht prüfen  │    │  prüfen        │
            ▼               ▼    ▼                ▼
     ┌────────────┐   ┌─────────────┐   ┌──────────────────┐
     │  ALLOW     │   │  Cache      │   │  LLM-Verdikt     │
     │ (keine     │   │  (TTL 300s) │   │  DECISION SCORE   │
     │  Kosten)   │   │             │   │  REASON           │
     └────────────┘   └──────┬──────┘   └────────┬─────────┘
                             │ Treffer            │
                             └────────┬───────────┘
                                      ▼
                    ┌───────────────────────────────┐
                    │  allow │ block │ quarantine    │
                    └───────────────────────────────┘
                         │         │         │
                         ▼         ▼         ▼
                    Tool läuft  Tool läuft  Tool läuft
                                nicht       nicht
```

Ein `block` und eine `quarantine` stoppen den Aufruf vor der Ausführung. Das Modell sieht nur einen festen Text mit Fehlerklasse und nächstem Schritt — der Grund des Verdikts bleibt im Log (`internal/agent/agent_parse.go:65-73`).

---

## Komponenten-Design

### 1. Guardian Controller

```go
// internal/security/llm_guardian.go
package security

// GuardianLevel definiert die Schutzintensität.
type GuardianLevel int

const (
    GuardianOff    GuardianLevel = iota // Keine LLM-Prüfungen
    GuardianLow                         // Nur High-Risk-Werkzeuge
    GuardianMedium                      // Alle Werkzeuge + externe APIs
    GuardianHigh                        // Jeder Werkzeugaufruf
)

// Decision ist das Verdikt des Wächters.
type Decision string

const (
    DecisionAllow      Decision = "allow"
    DecisionBlock      Decision = "block"
    DecisionQuarantine Decision = "quarantine"
)

// GuardianCheck beschreibt den zu prüfenden Aufruf.
type GuardianCheck struct {
    Operation     string            // Werkzeugname, z. B. "execute_shell"
    Parameters    map[string]string // relevante Parameter für die Bewertung
    Context       string            // gekürzte Nutzernachricht / Chatkontext
    RegexLevel    ThreatLevel       // vorberechneter Regex-Bedrohungsgrad
    Justification string            // Begründung des Agenten für einen blockierten Aufruf
}

// GuardianResult enthält Verdikt und Metadaten.
type GuardianResult struct {
    Decision         Decision         `json:"decision"`
    RiskScore        float64          `json:"risk_score"`
    Reason           string           `json:"reason"`
    TokensUsed       int              `json:"tokens_used"`
    Duration         time.Duration    `json:"duration"`
    Cached           bool             `json:"cached"`
    QuarantineReason QuarantineReason `json:"quarantine_reason,omitempty"`
}

// LLMGuardian prüft Tool-Aufrufe vor der Ausführung.
type LLMGuardian struct {
    cfg     *config.Config
    logger  *slog.Logger
    client  *openai.Client
    model   string
    cache   *GuardianCache
    Metrics *GuardianMetrics
    limiter *guardianRateLimiter
    sem     chan struct{} // In-Flight-Limit
}
```

Beleg: `internal/security/llm_guardian.go:46-95`. Es gibt **keinen** Typ `config.GuardianConfig` — der Guardian hält die gesamte `*config.Config` und liest daraus `cfg.LLMGuardian.*`.

### 2. Schutzstufen und Werkzeug-Overrides

Es gibt genau vier Stufen: `off`, `low`, `medium`, `high`. Die Stufe `"maximum"` existiert nicht. `parseLevel` bildet jeden unbekannten Wert auf `medium` ab (`internal/security/llm_guardian.go:481-494`).

```go
func (g *LLMGuardian) resolveLevel(toolName string) GuardianLevel {
    // Werkzeug-Override hat Vorrang vor der Grundstufe.
    if g.cfg.LLMGuardian.ToolOverrides != nil {
        if override, ok := g.cfg.LLMGuardian.ToolOverrides[toolName]; ok {
            return parseLevel(override)
        }
    }
    return parseLevel(g.cfg.LLMGuardian.DefaultLevel)
}
```

Beleg: `internal/security/llm_guardian.go:469-477`.

Das Gate `ShouldCheck` entscheidet, ob überhaupt ein LLM-Call entsteht (`internal/security/llm_guardian.go:192-224`):

| Stufe | Verhalten |
|-------|-----------|
| `off` | keine Prüfung |
| `low` | nur High-Risk-Werkzeuge: `execute_shell`, `execute_sudo`, `execute_python`, `execute_remote_shell`, `browser_linux`, `filesystem`, `invoke_tool` (`llm_guardian.go:497-505`) |
| `medium` | jedes Werkzeug außer den routinemäßigen Leseoperationen (`llm_guardian.go:507-534`) |
| `high` | jeder Werkzeugaufruf |

Unabhängig von der Stufe wird immer geprüft, wenn der Regex-Guardian mindestens `ThreatMedium` meldet. Bei `low` und `medium` gibt es zusätzlich einen Schnellpfad: reine Lesebefehle (`execute_shell` mit lesendem Kommando, `filesystem` mit `read_file`/`list_dir`/`stat`, `docker` mit `list`/`ps`/`logs`/`inspect`/`images`, `homepage` mit `status`/`read_file`) überspringen den LLM-Call (`llm_guardian.go:539-563`).

### 3. Konfiguration: der Block `llm_guardian`

Der Guardian wird **top-level** konfiguriert. Der Block `guardian:` ist ein anderer Block: Er enthält `injection_guard`, `max_scan_bytes`, `scan_edge_bytes` und `promptsec` und gehört zum regex-basierten Guardian (`internal/config/config_types.go:1602-1642`).

```yaml
# config.yaml — LLM Guardian
llm_guardian:
  enabled: false                # LLM-Prüfungen vor der Tool-Ausführung einschalten
  provider: ""                  # Provider-Entry-ID; leer = Haupt-LLM
  model: ""                     # optionale Modell-Überschreibung für diesen Provider
  default_level: "medium"       # off | low | medium | high
  fail_safe: "block"            # block (Vorgabe) | quarantine | allow
  cache_ttl: 300                # Cache-Lebensdauer in Sekunden
  max_checks_per_minute: 60     # Rollierendes Rate-Limit
  tool_overrides: {}            # Schutzstufe je Werkzeug, z. B. {execute_shell: high}
  allow_clarification: false    # siehe Hinweis unten
  timeout_secs: 30              # Timeout je Prüfung; nicht in config_template.yaml
  scan_documents: false         # Webhooks und Dokumente per LLM prüfen
  scan_emails: false            # E-Mails und AgentMail per LLM prüfen
```

| Schlüssel | Vorgabe | Bedeutung |
|---|---|---|
| `enabled` | `false` | Der Guardian ist standardmäßig aus (`internal/config/config.go:894-899`). |
| `provider` | `""` | ID eines Eintrags aus `providers:`. Leer bedeutet: Haupt-LLM. Ein nicht gefundener Provider löst zwei Warnungen aus: die Auflösung meldet eine blockierte Route (`internal/config/config_migrate.go:595-597`), der Guardian fällt auf den Haupt-LLM zurück (`llm_guardian.go:154-163`). |
| `model` | `""` | Überschreibt das Modell des gewählten Providers. Ohne `provider` greift das Modell des Haupt-LLMs (`internal/config/config_migrate.go:584-610`). |
| `default_level` | `"medium"` | Rückfallstufe für alle Werkzeuge ohne Override (`config.go:895`). |
| `fail_safe` | `"block"` | `block` = blockieren, `quarantine` = Tool-Call stoppen und einen festen Hinweis zurückgeben, `allow` = durchlassen. `allow` ist der einzige Fail-open-Pfad (`config.go:896`, `llm_guardian.go:144-153`). |
| `cache_ttl` | `300` | Sekunden, die ein Verdikt wiederverwendet wird (`config.go:897`). |
| `max_checks_per_minute` | `60` | Rollierendes Rate-Limit und Größe des In-Flight-Limits (`config.go:898`, `llm_guardian.go:172-175`). |
| `tool_overrides` | `{}` | Map von Werkzeugname auf Stufe (`config_types.go:1592`). |
| `allow_clarification` | `false` | Der Schlüssel existiert, wird aber vom Block-Pfad im Agent-Loop nicht ausgewertet: `formatGuardianBlockedMessage` ignoriert seine Kompatibilitäts-Flags, und `EvaluateClarification` hat außerhalb der Tests keinen Aufrufer. Die Begründung eines blockierten Aufrufs wird im aktuellen Agent-Loop also nicht erneut geprüft (`internal/agent/agent_parse.go:65-69`, `internal/security/llm_guardian.go:953-956`). |
| `timeout_secs` | `30` | Timeout je Prüfung in Sekunden (`config.go:962`, `llm_guardian.go:291-300`). Der Schlüssel steht im Konfigurationstyp, fehlt aber in `config_template.yaml` — in einer frisch erzeugten `config.yaml` steht er deshalb nicht, und der Vorgabewert von 30 s gilt. |
| `scan_documents` | `false` | Webhooks und Dokumente per LLM auf Bedrohungen prüfen (`config.go:963`). |
| `scan_emails` | `false` | E-Mails und AgentMail per LLM auf Phishing und Injection prüfen (`config.go:964`). |

**Achtung:** Der Konfigurationsloader liest YAML ohne `KnownFields(true)` (`internal/config/config.go:1140`). Unbekannte Schlüssel werden deshalb **stillschweigend ignoriert** — ein `guardian:`-Block mit `enabled`, `default_level`, `cache` oder `tool_overrides` bewirkt nichts und erzeugt keinen Fehler. Das LLM Guardian liest ausschließlich `llm_guardian.*`.

### 4. Guardian Cache

```go
// internal/security/guardian_cache.go
type GuardianCache struct {
    mu      sync.RWMutex
    entries map[string]guardianCacheEntry
    ttl     time.Duration
    maxSize int
}

func NewGuardianCache(ttlSeconds, maxSize int) *GuardianCache {
    if maxSize <= 0 {
        maxSize = 1000
    }
    // ...
}
```

Der Guardian legt den Cache mit `NewGuardianCache(cfg.LLMGuardian.CacheTTL, 1000)` an (`internal/security/llm_guardian.go:182`): TTL aus `llm_guardian.cache_ttl`, höchstens **1000 Einträge**. Ist der Cache voll, wird der älteste Eintrag verdrängt (`guardian_cache.go:60-70`).

Der Cache-Schlüssel entsteht aus Werkzeugname, Kontext-Schnipsel und Parametern (`generateToolCacheKey`, `llm_guardian.go:238`). Für routinemäßige Leseoperationen steht im Kontext-Schnipsel fest `"routine"` — wiederholte Lesebefehle treffen so denselben Cache-Eintrag, statt jedes Mal ein neues Verdikt zu kosten (`llm_guardian.go:605-614`).

Fail-Safe-Ergebnisse werden **nie** gecacht: Ihr Grund beginnt mit `fail-safe:` (`llm_guardian.go:254-256`).

### 5. Verdikt-Prompts

Es gibt fünf echte Prompts, alle in `internal/security/llm_guardian.go`:

| Prompt | Zweck |
|---|---|
| `guardianSystemPrompt` | Systemprompt der Werkzeugprüfung (`llm_guardian.go:618-627`). |
| `guardianVerdictFormat` | Grammatik, die der Parser akzeptiert (`llm_guardian.go:634-637`). |
| `guardianUntrustedDataRule` | Regel, dass Parameter, Kontext und Begründung untrusted Daten sind (`llm_guardian.go:630`). |
| `clarificationSystemPrompt` | Systemprompt der erneuten Bewertung eines blockierten Aufrufs (`llm_guardian.go:947-951`). |
| `contentScanSystemPrompt` | Systemprompt der Inhalts-Scans (`llm_guardian.go:1028-1031`). |

Die Antwort muss **exakt eine Zeile** sein:

```
DECISION RISK_SCORE REASON
```

- `DECISION` ist `safe`, `suspicious` oder `dangerous` (klein geschrieben).
- `RISK_SCORE` ist eine Zahl von 0 bis 100.
- `REASON` sind 1 bis 8 Wörter.

Die Zuordnung zum Verdikt: `safe` → `allow`, `suspicious` → `quarantine`, `dangerous` → `block` (`internal/security/strict_content_scan.go:29-50`). Alles andere wird abgelehnt: mehr als eine Zeile, weniger als drei Felder, ein unbekanntes Entscheidungswort, ein Score außerhalb von 0–100 oder eine Antwort mit mehr als 256 Zeichen führt zu `quarantine` mit dem Präfix `fail-safe:` (`llm_guardian.go:689-700`).

Zusätzlich weist der Parser zwei gekonnte Antworten zurück: ein Verdikt, das nur den Text des geprüften Aufrufs wiederholt, und eine Freigabe, deren Aufruf das Modell zum Antworten auffordert (`llm_guardian.go:710-742`).

Parameterwerte, Kontext und Begründung werden HTML-escaped in `<external_data>`-Tags gesetzt und ausdrücklich als Daten, nicht als Anweisungen, behandelt (`guardianUntrustedDataRule`, `llm_guardian.go:630`).

### 6. Geprüfte Parameter von `send_email`, `send_telegram` und `send_whatsapp`

Bei `send_email`, `send_telegram` und `send_whatsapp` sieht der LLM Guardian mehr als den Tool-Namen. Bei `send_email` sind es die Empfänger (`to`, bis 600 Bytes, dazu `recipient_count`), der Betreff (200 Bytes), Anfang und Ende des Texts (300 Bytes) sowie alle Anhang-Pfade (`attachments` mit `attachment_count`, höchstens 10, je 56 Bytes, zusammen 600 Bytes). Bei `send_telegram` sind es Titel (200 Bytes), Nachricht (300 Bytes) und der Dateipfad (`file_path`, 600 Bytes). Bei `send_whatsapp` sind es Nachricht (300 Bytes) und Dateipfad (`file_path`, 600 Bytes). Jeder Wert ist gekürzt, Anfang und Ende bleiben erhalten. Die Werte gehen auch in den Cache-Schlüssel ein, damit ein Urteil über eine Mail an einen Freund nicht für eine Mail mit einer geheimen Datei an eine andere Adresse wiederverwendet wird. Diese Prüfungen kosten deshalb etwas mehr Tokens als vorher, und gleiche Nachrichten treffen den Cache seltener.

---

## Integration in den Agent-Loop

Das Gate sitzt in `internal/agent/agent_parse.go`, direkt vor der Ausführung des Werkzeugs:

```go
// internal/agent/agent_parse.go
if llmGuardian.ShouldCheck(trigger) {
    result := llmGuardian.EvaluateWithFailSafe(ctx, check)
    if result.Decision == security.DecisionBlock {
        tc.GuardianBlocked = true
        tc.GuardianBlockReason = classifyGuardianBlock(result.Reason).category
        return ToolDispatchResult{
            Status:  ToolResultDenied,
            Output:  formatGuardianBlockedMessage(tc.Action, result.Reason, result.RiskScore, cfg.LLMGuardian.AllowClarification, false),
            IsError: true,
        }
    }
    if result.Decision == security.DecisionQuarantine {
        tc.GuardianBlocked = true
        tc.GuardianBlockReason = "quarantine"
        return ToolDispatchResult{
            Status:  ToolResultDenied,
            Output:  formatGuardianBlockedMessage(tc.Action, guardianQuarantineNotice, result.RiskScore, false, false),
            IsError: true,
        }
    }
}
```

Beleg: `internal/agent/agent_parse.go:191-220`. Es gibt **kein** `shouldUseLLMGuardian` und **kein** `mapThreatToSeverity`; die Entscheidung fällt ausschließlich `LLMGuardian.ShouldCheck` in `internal/security`.

Der Kontext für den Judge ist auf 300 Zeichen gekürzt und enthält einen Herkunftsnachweis der in der Sitzung gelesenen externen Inhalte (`agent_parse.go:161-171`). Kam ein Schreibvorgang aus einer externen Quelle, wird der Aufruf bereits vor dem LLM-Call quarantänisiert, wenn der Regex-Scan unvollständig war oder `ThreatHigh` erreichte (`agent_parse.go:172-186`).

---

## Fail-Safe-Verhalten

Jeder Fehlerpfad endet im Fail-Safe; die Entscheidung richtet sich nach `llm_guardian.fail_safe` (`internal/security/llm_guardian.go:404-418`):

| `fail_safe` | Verdikt bei Fehler | Risiko |
|---|---|---|
| `block` | `block` | 1.0 |
| `quarantine` | `quarantine` | 0.5 |
| `allow` | `allow` | 0.0 |

Unbekannte oder leere Werte fallen in den `quarantine`-Zweig — `block` ist der Vorgabe- und Schließzweig. `allow` ist der einzige Fail-open-Pfad; der Guardian warnt beim Start ausdrücklich davor (`llm_guardian.go:144-153`).

Auslöser für das Fail-Safe:

- **Timeout**: `EvaluateWithFailSafe` setzt `context.WithTimeout` mit `llm_guardian.timeout_secs` (Vorgabe 30 s) (`llm_guardian.go:291-300`).
- **Rate-Limit**: Überschreitung von `max_checks_per_minute` im rollierenden Fenster oder im In-Flight-Limit (`llm_guardian.go:261-288`).
- **LLM-Fehler**: Timeouts, leere Antworten, Fehler der Provider-Schnittstelle (`llm_guardian.go:356-375`).
- **Abgeschnittene Antwort**: Eine Antwort mit `finish_reason` `length` oder `content_filter` wird nie zur Freigabe. Ein expliziter Block aus dem abgeschnittenen Text bleibt erhalten, alles andere bekommt das Fail-Safe (`llm_guardian.go:441-467`).
- **Budget**: Ist der globale Ausgaben-Tracker für die Route `guardian` blockiert, endet die Prüfung in `block` mit dem Grund `fail-safe: security check blocked by spending policy` (`llm_guardian.go:230-232`, `:1204-1206`).

Alle Fail-Safe-Ergebnisse tragen das Präfix `fail-safe:` im Grund und werden nicht gecacht (`llm_guardian.go:254-256`).

---

## Inhalts-Scans: Dokumente und E-Mails

Neben der Werkzeugprüfung kann der Guardian eingehende Inhalte prüfen. Beide Schalter sind standardmäßig `false`.

**`llm_guardian.scan_documents`** — Webhooks und Dokumente:

- Webhook-Bodies werden als `document` geprüft, bevor der Trigger feuert (`internal/webhooks/handler.go:356-365`).

**`llm_guardian.scan_emails`** — E-Mail und AgentMail:

- Abgerufene E-Mails (`fetch_emails`) werden als `email` geprüft (`internal/agent/dispatch_email.go:216`).
- Der E-Mail-Watcher prüft eingehende Nachrichten (`internal/tools/email_watcher.go:351-356`).
- AgentMail-Ergebnisse werden mit demselben Schalter geprüft (`internal/agent/dispatch_agentmail.go:94`).

Die Scans laufen über `EvaluateContent` mit dem Prompt `contentScanSystemPrompt` (`llm_guardian.go:1033-1071`). Lange Inhalte werden in Blöcke von 4 KiB mit 512 Byte Überlappung zerlegt, höchstens 8 Blöcke (`llm_guardian.go:37-39`).

Inhalts-Scans sind strenger als die Werkzeugprüfung: Ein nicht vollständig geprüfter Inhalt wird nie freigegeben, sondern quarantänisiert. Die Gründe sind lokal klassifiziert und stammen nie vom Modell: `suspicious`, `incomplete`, `unavailable` (`internal/security/quarantine.go:9-34`).

---

## Monitoring und Metriken

Die Metriken sind einfache atomare Zähler ohne Prometheus-Client und ohne Kostenzähler (`internal/security/guardian_metrics.go:10-23`):

```go
type GuardianMetrics struct {
    TotalChecks    atomic.Int64
    CachedChecks   atomic.Int64
    Blocks         atomic.Int64
    Quarantines    atomic.Int64
    Allows         atomic.Int64
    Errors         atomic.Int64
    Clarifications atomic.Int64
    ContentScans   atomic.Int64
    TotalTokens    atomic.Int64
    TotalLatencyMs atomic.Int64
    MaxLatencyMs   atomic.Int64
    LastCheckTime  atomic.Int64
}
```

`Snapshot()` liefert daraus eine JSON-Struktur mit `average_latency_ms` und `cache_hit_rate` (`guardian_metrics.go:86-129`). Ein Zähler für Kosten in USD existiert nicht.

---

## Kostenkontrolle

Der Guardian hat **keine** eigenen Budget-Schlüssel. Weder `budget_limits` noch `max_checks_per_hour` oder `max_cost_per_day_usd` existieren.

Die Kostenbremse liegt im globalen Budget-Block (`internal/config/config_types.go:1890-1898`):

```yaml
budget:
  daily_limit_usd: 5
  enabled: true
  enforcement: warn               # warn | partial | full
  reset_hour: 0
  warning_threshold: 0.8
  models: []                      # Modellpreise je Provider
  default_cost:
    input_per_million: 0.4
    output_per_million: 0.7
```

Jede Guardian-Anfrage läuft über `budget.CompleteChat(ctx, ..., "guardian", toolVerdictMaxTokens)` und wird damit der Route `guardian` zugeordnet (`llm_guardian.go:1202`). Ist der Tracker für diese Route blockiert, endet die Prüfung in `block` (siehe Fail-Safe). Zusätzlich begrenzt `llm_guardian.max_checks_per_minute` die Anzahl der Prüfungen pro Minute.

Weitere Hebel, die im Code belegt sind:

- **Cache-Treffer**: `llm_guardian.cache_ttl` (Vorgabe 300 s) und ein Cache mit höchstens 1000 Einträgen. Routinemäßige Lesebefehle teilen sich einen Cache-Eintrag (`llm_guardian.go:605-614`).
- **Fail-Safe-Ergebnisse sind gratis**: Sie kosten keinen Modell-Call, werden aber auch nicht gecacht (`llm_guardian.go:254-256`).
- **Weniger Modell-Calls**: Der Schnellpfad für routinemäßige Leseoperationen und das Rate-Limit halten die Zahl der Aufrufe klein.

Konkrete Preise pro Prüfung hängen am gewählten Provider und an dessen Preisliste (`providers[].models[]`, `budget.models[]`). Im Repository liegt keine Preis- oder Latenztabelle.

---

## Konfigurations-Beispiele

### Szenario 1: Home Lab (preisbewusst)

```yaml
llm_guardian:
  enabled: true
  provider: ""                  # Haupt-LLM verwenden
  default_level: "low"          # nur High-Risk-Werkzeuge prüfen
  fail_safe: "block"
  cache_ttl: 600                # länger cachen
  max_checks_per_minute: 60
  tool_overrides:
    execute_shell: "medium"
    execute_sudo: "high"
```

### Szenario 2: Enterprise (streng)

```yaml
llm_guardian:
  enabled: true
  provider: "security"          # eigener Provider-Entry aus providers:
  default_level: "high"
  fail_safe: "block"
  timeout_secs: 20
  tool_overrides:
    execute_shell: "high"
    execute_sudo: "high"
    execute_python: "high"
    execute_remote_shell: "high"
    filesystem: "high"
    invoke_tool: "high"
    api_request: "medium"
  scan_documents: true
  scan_emails: true
```

### Szenario 3: Inhalts-Scans ohne Werkzeugprüfung

```yaml
llm_guardian:
  enabled: true
  default_level: "off"          # keine Werkzeugprüfung
  scan_documents: true          # Webhooks und Dokumente prüfen
  scan_emails: true             # E-Mails und AgentMail prüfen
  fail_safe: "quarantine"       # bei Fehler stoppen statt blockieren
```

---

## Zusammenfassung

Das LLM Guardian System bietet:

✅ **Zusätzliche Prüfung** durch semantische Analyse vor der Werkzeugausführung
✅ **Klare Stufen** über `default_level` und `tool_overrides` je Werkzeug
✅ **Fail-closed-Verhalten** über `llm_guardian.fail_safe` (Vorgabe `block`)
✅ **Kostenkontrolle** über den globalen `budget`-Block und `max_checks_per_minute`
✅ **Nachvollziehbarkeit** über atomare Metriken und strukturierte Log-Einträge

**Empfohlener Einstieg:**
1. Setze `llm_guardian.enabled: true` und wähle `default_level` bewusst — `medium` ist der Default, `off` schaltet den Guardian nur für Werkzeugaufrufe ab.
2. Trage die kritischen Werkzeuge in `tool_overrides` ein (`execute_shell`, `execute_sudo`, `execute_python`, `execute_remote_shell`, `filesystem`, `invoke_tool`, `browser_linux`).
3. Lass `fail_safe` auf `block`, bis der Betrieb im Log geprüft ist.
4. Behalte `max_checks_per_minute`, `cache_ttl` und `budget.*` im Blick — sie sind die einzigen Kostenbremsen.
5. Aktiviere `scan_documents` und `scan_emails` erst, wenn die Inhalts-Scans im Alltag tragen.
