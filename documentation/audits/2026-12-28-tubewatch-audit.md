# TubeWatch — Audit

**Datum:** 28. Dezember 2026
**Scope:** `internal/tubewatch` (Domain, Store, Poller, Worker, Transkriptkette, Prompt, Import, Bild-Cache), HTTP-Adapter (`internal/server/tubewatch_*.go`), Agent-Tool (`internal/agent/tubewatch_tool.go`, `native_tools_tubewatch.go`, Intent-Helfer), yt-dlp-Anbindung (`internal/tools/tubewatch_ytdlp.go`, `video_subtitles.go`), Desktop-UI (`ui/js/desktop/apps/tubewatch.js`, `ui/css/desktop-app-tubewatch.css`, `tubewatch.*` in 16 `ui/lang/desktop/*.json`), Doku (`documentation/tubewatch.md`, beide Handbücher Kapitel 45, `prompts/tools_manuals/tubewatch.md`, Vertrag und Pläne A–D)
**HEAD:** `95c11db57` (2026-12-28)
**Arbeitsbaum:** 23 fremde Änderungen (Voxel Territory, `STATUS.md`, FindIt-Audit); TubeWatch unverändert
**Methodik:** Vollständige Lektüre des Domain-Pakets (3.672 LOC Produktion, 2.143 LOC Tests), des HTTP-Adapters, des Agent-Tools, der yt-dlp-Anbindung und der UI (768 Zeilen JS). Dazu `go vet`, fokussierte Tests in vier Paketen, eine Simulation der Poll-Slot-Berechnung und ein Abgleich jeder in den Handbüchern genannten Zahl gegen den Code. Ergänzt um drei parallele, unabhängige Prüfläufe (Backend-Core, Server/Agent-Tool, Desktop-UI), deren Befunde vor der Aufnahme einzeln gegen den Code verifiziert wurden; zwei Befunde wurden dabei verworfen, zwei mit eigenen Befunden zusammengeführt. Jeder Befund ist mit `file:line` belegt; unsichere Aussagen sind als Risiko gekennzeichnet.
**Grenzen:** Kein Betrieb gegen echtes YouTube (keine 429-/Rate-Messung), kein Benchmark der SQLite-Abfragen, kein Browser-Smoke-Lauf, keine Parallelitäts- oder Lasttests, keine Prüfung gegen einen laufenden Docker-Daemon, keine Prüfung der 16 Locale-Dateien im Detail, nur Windows/amd64.

---

## 1. Verdikt

TubeWatch ist **sorgfältig gebaut und ungewöhnlich gut dokumentiert**. Die Sicherheitsarchitektur trägt: Der Fetcher lässt nur vier YouTube-Hosts über HTTPS zu, pinnt jeden Hop neu gegen SSRF, wirft Zugangsdaten über Host-Grenzen weg und erkennt Consent-Weiterleitungen; die UI escaped jeden Serverwert, baut Links ausschließlich aus geprüften IDs und öffnet nur `https://www.youtube.com`; das Agent-Tool isoliert alle Fremdtexte und kann keinen Empfänger wählen. Read-only- und Disabled-Gates sitzen in jeder mutierenden Service-Methode, nicht nur im Handler.

Die Schwächen liegen im **Betriebsverhalten** und in der **Bedienbarkeit**, nicht in der Sicherheit. Die sechs wichtigsten Punkte:

1. **Der Poller prüft jeden Kanal im Mittel doppelt so oft wie eingestellt** (D-01). Die Slot-Berechnung liefert den nächsten Phasen-Slot *nach* dem letzten Poll, dessen Abstand gleichverteilt zwischen 1 Sekunde und einem Intervall liegt — im Mittel also ein halbes Intervall. Bei 1000 Kanälen und 30 Minuten sind das rund 2000 statt 1000 Feed-Requests pro Intervall, und ein einziges 429 von YouTube pausiert *alle* Kanäle für eine Stunde.
2. **Die Schema-Migration kann keine Spalten ergänzen** (D-02). `user_version` wird nach `CREATE TABLE IF NOT EXISTS` hochgesetzt; ein `ALTER TABLE` gibt es nicht. Der nächste Schema-Schritt wird damit ein Startabbruch statt einer Migration — dieselbe Falle, die der FindIt-Audit als F-01 beschreibt.
3. **Eine laufende Zustellung überschreibt einen gleichzeitig angeforderten manuellen Auftrag** (A-01): Der Tageszähler ist verbraucht, der Auftrag läuft nie, die UI zeigt keine Zusammenfassung. Dazu passt, dass ein Zeitstempel außerhalb der geschätzten Videolänge eine fertige Zusammenfassung verwirft (D-05) und die Längen- und Punktzahlen aus den Handbüchern nur erbeten, nicht durchgesetzt werden (D-04).
4. **Das Kanalmenü (⋯) ist per Tastatur praktisch nicht bedienbar** (C-01). Die Ursache liegt im gemeinsamen Menü-Helfer und betrifft damit auch andere Desktop-Apps; TubeWatch hat keinen eigenen Ausweg.
5. **Ein einzelner hängender Transkriptschritt blockiert den einzigen Worker samt Zustellung** (B-05) — bei Standard-Timeouts bis zu rund 30 Minuten, während die Dokumentation „a minute or two" verspricht.
6. **Der Zustands-Endpoint ist teurer als nötig** (D-03): 1000 korrelierte Subqueries pro Aufruf, ein Aufruf pro Minute pro Fenster, über eine einzige SQLite-Verbindung.

**Zählung:** 0 kritisch · 3 hoch · 15 mittel · 17 niedrig (35 Befunde: 10 Betrieb/Store/Zusammenfassungen, 8 Auftragslogik, 12 Desktop-UI, 5 Server/Agent).

---

## 2. Kennzahlen

| Messung | Ergebnis | Kontext |
|---|---:|---|
| `go vet ./internal/tubewatch` | sauber | Domain-Paket |
| `go test ./internal/tubewatch` | ok (4,3 s) | 36 Testdateien |
| `go test ./internal/server -run TubeWatch` | ok (83,9 s) | HTTP-Adapter, Pipeline, STT, Strict-Decoding |
| `go test ./internal/agent -run TubeWatch` | ok (84,2 s) | Tool, Gate, Katalog, Co-Agent-Regeln |
| `go test ./ui -run TubeWatch` | ok (90,3 s) | Wiring, Source, i18n (16 Locales) |
| Produktionscode Domain | 3.672 LOC | 13 Dateien |
| Tests Domain | 2.143 LOC | 23 Dateien |
| UI | 768 Zeilen / 51 KB | eine Datei, `window.TubeWatchApp` |
| `nextSlot`-Abstand bei Intervall 600 s | min 1 s · Mittel 300,5 s · max 600 s | Simulation über alle 600 Phasen |
| `nextSlot`-Abstand bei Intervall 1800 s | min 1 s · Mittel 900,5 s · max 1800 s | Simulation über alle 1800 Phasen |
| `nextSlot`-Abstand bei Intervall 3600 s | min 1 s · Mittel 1800,5 s · max 3600 s | Simulation über alle 3600 Phasen |

Die Slot-Zahlen sind exakt (deterministische Formel), die Testzeiten sind Einzelläufe auf Windows/amd64. Der Server/Agent-Prüflauf hat die Domain-, Server- und Agent-Tests unabhängig erneut ausgeführt (7,9 s / 26,5 s / 15,1 s, alle grün).

---

## 3. Befunde

### 3.1 Betrieb, Store und Zusammenfassungen (eigene Prüfung)

#### D-01 — Jeder Kanal wird im Mittel doppelt so oft geprüft wie eingestellt `[HOCH]`

**Ort:** `internal/tubewatch/poller.go:253-262` (`nextSlot`), `:139`, `:141`, `:172` (Zuweisung), `internal/tubewatch/store.go:198-200` (`DueChannels`), `internal/tubewatch/poller.go:66-126` (`pass`)

**Befund:** `nextSlot` liefert den nächsten Zeitpunkt, der zur festen Phase des Kanals passt und *nach* `now` liegt:

```go
phase, n := int64(h.Sum32())%sec, now.Unix()
return time.Unix(n-((n-phase)%sec+sec)%sec+sec, 0).UTC()
```

Der Abstand zwischen zwei Prüfungen desselben Kanals ist damit gleichverteilt in `(0, Intervall]`. Die Simulation über alle Phasen ergibt für 600 s Intervall einen Mittelwert von 300,5 s, für 1800 s 900,5 s, für 3600 s 1800,5 s — jeweils exakt die Hälfte, das Minimum liegt bei 1 Sekunde. `DueChannels` fragt `next_poll_at <= now`, also wird ein Kanal, der eine Sekunde vor seinem Slot geprüft wurde, 30 Sekunden später (nächster Tick) erneut geprüft. Innerhalb eines Passes kann derselbe Kanal zweimal vorkommen: `pass` ruft `DueChannels` in jeder Runde mit frischem `now` auf und sperrt nur *fehlgeschlagene* Kanäle über `failed` (`poller.go:71`, `:86-98`).

**Wirkung:** Die Last gegen YouTube ist doppelt so hoch wie dokumentiert — bei 1000 Kanälen und 30 Minuten rund 2000 statt 1000 Feed-Requests pro Intervall, dazu doppelte DB-Schreibzugriffe. Antwortet YouTube mit 429, pausiert TubeWatch **alle** Kanäle für eine Stunde (`poller.go:215-218`). Die Dokumentation verspricht das Gegenteil: „TubeWatch checks every channel once per interval and spreads the channels across that interval“ (`documentation/tubewatch.md:32`, DE-Handbuch Zeile 174-177).

**Empfehlung:** Mindestabstand erzwingen und die Phasenstreuung behalten:

```go
next := nextSlot(id, now, interval)
if next.Sub(now) < interval/2 {
    next = next.Add(interval)   // Abstand liegt dann in [Intervall/2, 1,5 × Intervall], Mittel = Intervall
}
```

Dazu ein tabellengetriebener Test über mehrere Phasen, der `next.Sub(now) >= interval/2` und die Gleichverteilung prüft.

**Aufwand:** S (ein Ausdruck plus Test).
**Sicherheit der Aussage:** belegt (Formel, Simulation und Aufrufstellen gelesen).

#### D-02 — Die Schema-Migration kann keine Spalten ergänzen `[HOCH]`

**Ort:** `internal/tubewatch/store.go:21` (`schemaVersion = 1`), `:23-44` (`schemaSQL`), `:63-101` (`OpenStore`)

**Befund:** Bei einem Versionssprung legt `OpenStore` ein Backup an (`:83-88`, gut), führt dann `schemaSQL` aus — ausschließlich `CREATE TABLE IF NOT EXISTS` und `CREATE INDEX IF NOT EXISTS` — und setzt anschließend `PRAGMA user_version = schemaVersion` (`:89-96`). Es gibt keine versionsspezifische Statement-Liste und kein `ALTER TABLE`. Der Audit-Manifest-Eintrag `SchemaVersioned: true` (`internal/audit/audit_manifests.go:343`) verspricht eine Versionierung, die die Mechanik nicht leisten kann.

**Wirkung:** Sobald `schemaVersion` auf 2 steigt und eine Spalte ergänzt wird, bleibt die bestehende Tabelle unverändert, die Datenbank gilt aber als migriert. Die erste Query auf die neue Spalte scheitert mit `no such column`; ein Neustart repariert nichts. Das ist heute unsichtbar und wird beim nächsten Schema-Schritt zum Startabbruch.

**Empfehlung:** Explizite Migrationsliste einführen und `user_version` pro erfolgreicher Stufe setzen:

```go
type migration struct {
    version int
    stmts   []string
}

var migrations = []migration{{1, []string{schemaV1}}}
// {2, []string{`ALTER TABLE videos ADD COLUMN ...`}}
```

Dazu ein Test, der eine v1-Fixture öffnet, auf v2 migriert und die neue Spalte liest.

**Aufwand:** M (2–3 Tage inklusive Fixture-Test).
**Sicherheit der Aussage:** belegt.

#### D-03 — Ein Verbindungs-Slot und 1000 korrelierte Subqueries pro Zustandsabruf `[MITTEL]`

**Ort:** `internal/tubewatch/store.go:68` (`dbutil.Open(path, dbutil.WithMaxOpenConns(1))`), `:47` (`channelCols`), `internal/tubewatch/service.go:199-227` (`State`), `ui/js/desktop/apps/tubewatch.js:23`, `:152`, `:751`

**Befund:** `channelCols` berechnet die ungesehenen Videos je Kanal über eine korrelierte Subquery:

```sql
(SELECT COUNT(*) FROM videos v WHERE v.channel_id = c.id AND v.seen = 0)
```

`State()` lädt damit alle Kanäle und führt pro Kanal eine Index-Probe aus. Die UI ruft `state` alle 60 Sekunden pro offenem Fenster auf (`REFRESH_MS = 60000`, ein `setInterval` pro Fenster), zusätzlich bei `visibilitychange` und nach jeder Mutation. Alle Zugriffe teilen sich **eine** SQLite-Verbindung; Lesen und Schreiben serialisieren dadurch.

**Wirkung:** Bei 1000 Kanälen und 50 Videos je Kanal (50 000 Zeilen) sind das rund 1000 Subqueries pro Minute pro Fenster. Ein langsamer `State()`-Aufruf blockiert über die eine Verbindung auch Poller- und Worker-Schreibzugriffe (Head-of-Head-Blocking). Die Antwortzeit steigt mit der Kanalzahl und mit der Zahl offener Fenster.

**Empfehlung:** `unseen` in einer einzigen Aggregation berechnen (`LEFT JOIN (SELECT channel_id, COUNT(*) AS unseen FROM videos WHERE seen = 0 GROUP BY channel_id)`), `State()` mit einer Revision/ETag versehen und der UI einen bedingten Abruf geben, damit unveränderte Zustände leer bleiben; optional `MaxOpenConns` auf 2–4 mit WAL erhöhen, damit Leser parallel zum Schreiber laufen.

**Aufwand:** M (Query) · M (bedingte Abrufe).
**Sicherheit der Aussage:** Befund belegt; die Größenordnung der Antwortzeit ist geschätzt, nicht gemessen.

#### D-04 — Längen- und Punktzahlen der Zusammenfassung werden nur erbeten, nicht durchgesetzt `[MITTEL]`

**Ort:** `internal/tubewatch/prompt.go:52` (`promptLengths`), `:271-321` (`parseSummary`), `documentation/manuals/de/45-tubewatch.md:238-241`, `documentation/manuals/en/45-tubewatch.md:234-237`

**Befund:** Die Vorgaben stehen nur im Prompt (`{280, 3, 5}`, `{500, 5, 8}`, `{900, 8, 12}`). Die Validierung prüft unabhängig von der gewählten Länge nur: TL;DR höchstens 1200 Zeichen (`promptTLDRRunes`), 1 bis 12 Punkte (`promptMaxPoints`), je Punkt höchstens 400 Zeichen (`promptPointRunes`). Ein Modell, das „kurz“ ignoriert, besteht die Prüfung.

**Wirkung:** Eine als „Kurz“ angeforderte Zusammenfassung kann mit 1200 Zeichen und 12 Punkten ankommen. Beide Handbücher stellen die Grenzen als Eigenschaften dar („bis 280 Zeichen“, „3 bis 5“), was der Code nicht garantiert. Für die Zustellung bedeutet das unnötig lange Nachrichten, die am Kanal-Limit gekürzt werden (`internal/server/tubewatch_pipeline.go:586-611`).

**Empfehlung:** `parseSummary` die gewählte Länge übergeben und die Grenzen durchsetzen (TL;DR ≤ `l.tldr` mit kleiner Toleranz, Punkte in `[minPoints, maxPoints]`); bei Verstoß entweder einmal nachfordern oder deterministisch kürzen. Anschließend die Handbücher an die tatsächliche Durchsetzung anpassen.

**Aufwand:** S–M.
**Sicherheit der Aussage:** belegt.

#### D-05 — Ein Zeitstempel jenseits der geschätzten Videolänge verwirft die ganze Zusammenfassung `[MITTEL]`

**Ort:** `internal/tubewatch/prompt.go:309-317`, `:256-262` (`transcriptDuration`), `internal/tubewatch/worker.go:293-316`

**Befund:** `parseSummary` lehnt die **gesamte** Antwort ab, wenn ein Punkt eine Sekunde trägt, die größer ist als die bekannte Dauer:

```go
n, err := strconv.Atoi(s)
if err != nil || n < 0 || (duration > 0 && n > duration) {
    return Summary{}, fmt.Errorf("%w: point %d has invalid seconds", errInvalidSummary, i+1)
}
```

Die Dauer ist eine Schätzung: letztes Segment plus 30 Sekunden (`vttSegmentSeconds`). Ein Punkt am Videoende oder ein Zeitstempel nach der letzten Untertitelzeile liegt leicht darüber. Der Worker wertet `errInvalidSummary` als Fehlversuch: Wiederholung nach 1 Minute und nach 5 Minuten, nach drei Versuchen `failed` mit Grund `invalid_summary` (`worker.go:25`, `:302-316`).

**Wirkung:** Eine inhaltlich einwandfreie Zusammenfassung wird verworfen, der Auftrag kostet bis zu drei LLM-Aufrufe statt einem und endet als `failed`; der Nutzer muss „Jetzt zusammenfassen“ drücken und steht zusätzlich im 10-Minuten-Cooldown (`internal/tubewatch/service.go:380`, `:403-405`).

**Empfehlung:** Zeitstempel außerhalb der Dauer stillschweigend verwerfen (Punkt ohne Sekunde behalten) und nur nicht-ganzzahlige oder negative Werte als Fehler werten. Die Dauer-Schätzung um einen Puffer (z. B. 60 s) erweitern.

**Aufwand:** S.
**Sicherheit der Aussage:** Codepfad belegt; die Häufigkeit ist geschätzt.

#### D-06 — `resume()` scannt beim Start die ganze Videotabelle, obwohl der Store das Requeue schon erledigt `[MITTEL]`

**Ort:** `internal/tubewatch/worker.go:96`, `:142-170`, `internal/tubewatch/store.go:97`, `internal/tubewatch/worker.go:124`

**Befund:** `OpenStore` setzt unterbrochene Aufträge bereits beim Öffnen per SQL zurück:

```sql
UPDATE jobs SET state='queued' WHERE state IN ('transcript','summarizing')
```

Zur Laufzeit fängt `RequeueStale` hängende Aufträge ab (`worker.go:124`, Schwelle 50 Minuten). `resume()` liest trotzdem beim ersten Worker-Lauf alle Videos seitenweise ein (bis zu 200 Seiten × 200 Videos, mit JOIN über Kanäle und Aufträge und mit `summary_json`) und sucht genau die Zustände, die das UPDATE soeben beseitigt hat — es findet also nichts.

**Wirkung:** Unnötige Startarbeit von bis zu 40 000 Zeilen bei 50 000 Videos, über die einzige Verbindung ausgeführt; damit blockiert sie den ersten Poll-Pass und die ersten HTTP-Anfragen nach dem Start.

**Empfehlung:** `resume()` entfernen oder auf eine SQL-Abfrage reduzieren (`SELECT ... FROM jobs WHERE state IN ('transcript','summarizing')`), die nach `OpenStore` ohnehin leer ist.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### D-07 — Der Tageszähler kann doppelt zählen, wenn der Save nach dem Increment scheitert `[NIEDRIG]`

**Ort:** `internal/tubewatch/worker.go:276-285`, `:215-231`

**Befund:** Der Zähler wird erhöht, **bevor** der Auftrag mit `Attempts = 1` persistiert wird:

```go
if !j.Manual && j.Attempts == 0 {
    if _, err := w.store.IncrementSummariesToday(ctx, w.now()); err != nil { ... }
    j.Attempts, countedNow = 1, true
}
j.State, j.UpdatedAt = JobSummarizing, w.now()
if !w.save(ctx, j) { return }
```

Schlägt `save` fehl oder stürzt der Prozess zwischen Increment und Save ab, bleibt `Attempts == 0` in der Datenbank. Beim nächsten Tick prüft `capped()` erneut (nur bei `Attempts == 0`) und der erste LLM-Versuch erhöht den Zähler noch einmal.

**Wirkung:** Das Tageslimit kann schneller verbraucht sein als dokumentiert („A job counts against the limit when its first summary attempt starts that day“, `documentation/tubewatch.md:56`). Praktisch selten, weil Increment und Save dieselbe Datenbank betreffen — ein Absturz dazwischen genügt aber.

**Empfehlung:** Increment und `Attempts`-Update in eine Transaktion legen oder den Tageszähler aus den persistierten Aufträgen ableiten (`SELECT COUNT(*) FROM jobs WHERE manual = 0 AND attempts > 0 AND updated_at >= Tagesbeginn`).

**Aufwand:** S–M.
**Sicherheit der Aussage:** Codepfad belegt, Eintrittswahrscheinlichkeit gering.

#### D-08 — Das manuelle Limit von 50 Anfragen pro Tag ist nicht atomar `[NIEDRIG]`

**Ort:** `internal/tubewatch/service.go:385-425`, `internal/tubewatch/store.go:558-563`, `:725-760`, `internal/tubewatch/service.go:292-296`

**Befund:** Prüfung (`ManualSummariesToday`), Anlegen des Auftrags (`PutJob`) und Erhöhen (`IncrementManualSummariesToday`) liegen in drei getrennten Aufrufen ohne Transaktion; der `Service` hat keinen Mutex, der die drei Schritte umfasst. Zwei parallele Anfragen bei Stand 49 können beide einen Auftrag anlegen. Ein Fehler beim Erhöhen wird nur protokolliert (`:420-422`), der Zähler driftet dann dauerhaft. `PutJob` ist ein Upsert auf `video_id` (`store.go:558-563`): Zwei Anfragen für dasselbe Video, die beide vor dem ersten Schreiben lesen, erzeugen genau eine Zeile, erhöhen den Zähler aber zweimal. Dasselbe Check-then-act-Muster gilt für die Kanalobergrenze (`service.go:292-296`: `CountChannels` → `resolve` → `InsertChannel`).

**Wirkung:** 51 statt 50 manuelle Anfragen an einem Tag sind möglich; die Handbücher nennen 50 als feste Grenze (`documentation/tubewatch.md:58`). Zusätzlich kann eine parallele Doppelanfrage für dasselbe Video zwei Zähler verbrauchen, obwohl die Dokumentation „only a request that actually queues a job counts" verspricht, und ein fehlgeschlagenes Erhöhen hinterlässt einen dauerhaft ungezählten Auftrag. Ein einfacher Doppelklick ist nicht betroffen, weil die zweite Anfrage den bereits wartenden Auftrag sieht und unverändert zurückgibt — das Fenster ist der Bereich zwischen Lesen und Schreiben beider Anfragen.

**Empfehlung:** Prüfung und Erhöhung in einer Transaktion zusammenfassen oder den Zähler aus den Aufträgen des Tages ableiten; dieselbe Kapselung für die Kanalobergrenze.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt (vom Server/Agent-Prüflauf unabhängig bestätigt).

#### D-09 — Ein großer Import wird gestreut, aber nicht gedrosselt `[NIEDRIG]`

**Ort:** `internal/tubewatch/takeout.go:17`, `:143`, `internal/tubewatch/service.go:73-74` (`gap: time.Second`), `internal/tubewatch/poller.go:66-126`

**Befund:** Der Import plant die Fälligkeiten mit drei Sekunden Versatz je Kanal (`NextPollAt: now.Add(time.Duration(res.Added) * importStagger)`), bei 1000 Kanälen also über 50 Minuten. Der Poller prüft fällige Kanäle mit einem festen Abstand von einer Sekunde und ohne Drosselung pro Host, bis zu 200 pro Pass. Die Streuung verschiebt damit nur den Start der Welle, sie begrenzt ihre Rate nicht.

**Wirkung:** Nach einem Import von 1000 Kanälen entstehen in den ersten Minuten bis zu rund 1000 Feed-Requests in etwa 25 Minuten. Antwortet YouTube mit 429, pausieren **alle** Kanäle für eine Stunde. Das Handbuch verspricht an dieser Stelle, der Versatz verhindere, dass der Import YouTube „überrennt“ (`documentation/manuals/de/45-tubewatch.md:342-343`) — das leistet er nicht.

**Empfehlung:** Zusätzliche Drosselung pro Host (Token-Bucket, z. B. ein Request pro zwei Sekunden für `www.youtube.com`) oder den Import-Versatz an die tatsächliche Poll-Kapazität koppeln. Zusammen mit D-01 ist das die wirksamste Maßnahme gegen die globale Pause.

**Aufwand:** M.
**Sicherheit der Aussage:** Risiko (hängt von YouTubes Schwellen ab; nicht gemessen).

#### D-10 — Dokumentationsabweichungen `[NIEDRIG]`

**Ort:** `prompts/tools_manuals/tubewatch.md:26`; `documentation/tubewatch.md:73`; `internal/server/tubewatch_pipeline.go:74-80`

**Befund:**

1. Das Agentenhandbuch erklärt `rate_limited` ausschließlich mit „YouTube is throttling“. Der Code liefert `rate_limited` auch für „beide Resolve-Slots belegt“ (`internal/agent/tubewatch_tool.go:285-290`), für das manuelle Tageslimit von 50 (`:357-359`) und für den 10-Minuten-Cooldown (`:360-362`). Der Agent kann dem Nutzer damit die falsche Ursache nennen.
2. Die englische Doku nennt weder die 5000-Zeilen-Grenze noch die 3-Sekunden-Streuung des Imports (beide stehen in `internal/tubewatch/takeout.go:16-17` und in beiden Handbüchern), noch die Zustellgrenzen für WhatsApp und E-Mail (`internal/server/tubewatch_pipeline.go:526-536`).
3. `twFresh` nutzt `time.Since` statt der injizierbaren Uhr (`Options.Now`, `internal/tubewatch/types.go:301`) und ist damit in Tests mit Fake-Clock nicht steuerbar — anders als der Rest des Pakets, der durchgehend `s.now()` verwendet.

**Wirkung:** Falsche Ursachenmeldung durch den Agenten; unvollständige englische Referenz; ein Testbarkeitsbruch, der das 12-Stunden-Verhalten der Untertitel-Wiederholung ungetestet lässt.

**Empfehlung:** Handbuchzeile um die drei weiteren Ursachen ergänzen; die englische Doku an die Handbücher angleichen; `twFresh` die Service-Uhr übergeben.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

### 3.2 Auftragslogik und Nebenläufigkeit (Backend-Core)

#### A-01 — Eine laufende Zustellung überschreibt einen gleichzeitig angeforderten manuellen Auftrag `[MITTEL]`

**Ort:** `internal/tubewatch/worker.go:362-431` (insb. `:386`, `:403-412`, `:429`), `internal/tubewatch/service.go:397-424`, `internal/tubewatch/store.go:558-578`, `:612-614`, `ui/js/desktop/apps/tubewatch.js:392`

**Befund:** `deliverPending` lädt die offenen Zustellungen als Schnappschuss und schreibt am Ende das komplette Auftrags-Struct zurück. `UpdateJob` überschreibt dabei **alle** Spalten (`state, reason, attempts, caption_tries, manual, source, next_run_at, delivery, delivery_error, updated_at`), `PutJob` aus `RequestSummary` ebenso. Fordert der Nutzer während eines laufenden Zustellaufrufs (bis `workerDeliverTimeout = 2 min`) eine Zusammenfassung an, setzt `RequestSummary` die Zeile auf `queued, manual=1, delivery=''` und erhöht den manuellen Zähler. Kehrt der Worker danach aus `w.deliver` zurück, schreibt er seinen veralteten Schnappschuss darüber.

**Wirkung:** Der manuelle Auftrag verschwindet spurlos: Der Tageszähler (50) ist verbraucht, der Auftrag läuft nie, die UI zeigt keine Zusammenfassung. Bei Notify-Zeilen ist das Fenster am größten, weil sie von der 10-Minuten-Sperre ausgenommen sind (`service.go:403`) und die UI für sie ✎ anbietet (`tubewatch.js:392`); bei normalen Zusammenfassungen tritt es auf, wenn die Zustellung länger als zehn Minuten nach dem Jobende noch läuft.

**Empfehlung:** Zustellung als Teilschreibzugriff ausführen (`UPDATE jobs SET delivery=?, delivery_error=?, updated_at=? WHERE video_id=? AND state='done' AND delivery='pending'`) oder optimistisch über eine Versionsspalte sperren; `UpdateJob` auf die vom Worker besessenen Spalten begrenzen.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt (beide Schreibpfade gelesen).

#### A-02 — „Jetzt zusammenfassen“ zieht einen wartenden automatischen Auftrag nicht vor `[MITTEL]`

**Ort:** `internal/tubewatch/service.go:397-400`, `internal/tubewatch/poller.go:187`, `internal/tubewatch/transcript.go:114-124`, `internal/agent/tubewatch_tool.go:348-354`, `ui/js/desktop/apps/tubewatch.js:392`

**Befund:** `RequestSummary` gibt jeden Auftrag in `queued`, `transcript` oder `summarizing` unverändert zurück („already in the pipeline: no reset, no extra work"). Ein automatischer Auftrag im Modus `summarize` steht ab Erkennung 30 Minuten auf `queued` (`SummaryDelay`), nach fehlgeschlagenen Untertitelversuchen bis zu sechs Stunden, bei Premieren stündlich. Das Agent-Tool meldet in diesem Zustand „A summary is already being prepared. Call summarize_video again in a minute or two to read it."; die Desktop-UI blendet ✎ und ↻ bei `queued` aus.

**Wirkung:** Ein ausdrücklicher Wunsch bewirkt bis zu 30 Minuten, bei wartenden Untertitelversuchen bis zu sechs Stunden nichts, und der Agent verspricht eine Rückmeldung in „a minute or two", die nicht kommen kann. Die Dokumentation sagt „**Summarize now** works for any listed video in any mode" (`documentation/tubewatch.md:58`) — für Videos mit wartendem automatischem Auftrag gilt das nicht.

**Empfehlung:** Für `state == queued && next_run_at > now` den Auftrag vorziehen (`next_run_at = now`, `manual = true`, Zähler und Cooldown wie bei einem neuen Wunsch) und den Worker wecken; im Agent-Tool die Meldung an `next_run_at` koppeln.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### A-03 — „Shorts einbeziehen“ während eines laufenden Polls verliert die stille Neu-Seedung `[MITTEL]`

**Ort:** `internal/tubewatch/store.go:239-258`, `:267-271`, `internal/tubewatch/poller.go:146`, `:172-174`

**Befund:** `pollChannel` arbeitet auf dem zu Beginn geladenen Kanal-Schnappschuss. Schaltet der Nutzer `include_shorts` ein, während ein Poll dieses Kanals läuft, setzt `UpdateChannelSettings` atomar `status='pending'` und `next_poll_at=now`. Der laufende Poll beendet sich mit seinem alten `seeding=false` und schreibt per `SaveChannelPoll` `status='ok'`, `last_polled_at` und den nächsten Slot — und überschreibt damit `pending`.

**Wirkung:** Beim nächsten Poll ist `seeding=false`, `include_shorts` aber aktiv; die bisher ausgefilterten Shorts werden als neue Videos mit `seen=0` eingefügt, samt Desktop-Benachrichtigung und automatischer Zusammenfassung bis zum Tageslimit. Die Dokumentation verspricht das Gegenteil (`documentation/tubewatch.md:34`).

**Empfehlung:** Die Neu-Seedung nicht über `status` transportieren, sondern über eine eigene Spalte oder Revision (`reseed_generation`), die `SaveChannelPoll` nur bedingt schreibt (`WHERE id=? AND reseed_generation=?`); alternativ `SaveChannelPoll` auf unveränderten Status bedingen und den Poll bei 0 betroffenen Zeilen verwerfen.

**Aufwand:** M.
**Sicherheit der Aussage:** Risiko (Mechanismus belegt, Eintritt timingabhängig).

#### A-04 — Die 4-Stunden-Grenze wird aus dem Transkript abgeleitet, nicht aus der Videolänge `[MITTEL]`

**Ort:** `internal/tubewatch/prompt.go:24-33`, `:264-269`, `internal/tubewatch/worker.go:268-271`, `internal/server/tubewatch_pipeline.go:106-131`, `:162-179`

**Befund:** `transcriptTooLong` prüft nur den Start des letzten Segments und die Zeichenzahl des Textes (`promptMaxSeconds = 4 h`, `promptMaxRunes = 400 000`). Die Videolänge aus dem yt-dlp-Probe (`YouTubeVideoMeta.Duration`) wird von der Caption-Quelle nicht weitergegeben; YepAPI liefert für Klartext keine Segmente, damit ist die Dauer 0.

**Wirkung:** Ein Video von 4 h 30 min, dessen Untertitel vor der 4-Stunden-Marke enden (langes Outro, Musik), wird zusammengefasst; ebenso ein 5-Stunden-Video mit YepAPI-Klartext unter 400 000 Zeichen. Dokumentation und Grenzentabelle nennen vier Stunden als harte Grenze (`documentation/tubewatch.md:52`, `:127`).

**Empfehlung:** Dauer als Feld auf `Transcript` durchreichen (Caption-Quelle: `res.Meta.Duration`, Sprache-zu-Text: `meta.Duration`) und in `transcriptTooLong` zusätzlich prüfen.

**Aufwand:** S–M.
**Sicherheit der Aussage:** belegt.

#### A-05 — Ohne yt-dlp endet der Auftrag als `skipped/disabled`, nicht als `no_transcript` `[NIEDRIG]`

**Ort:** `internal/tubewatch/transcript.go:51-54`, `documentation/tubewatch.md:133`

**Befund:** Sind keine Transkriptquellen verfügbar, liefert die Kette `JobSkipped` mit Grund `disabled`. Die Fehlersuche-Doku sagt „Without yt-dlp, videos end as `no_transcript` unless YepAPI or speech-to-text is on."

**Wirkung:** Nutzer und Agent sehen einen anderen Zustand als dokumentiert; die Fehlersuche führt in die Irre.

**Empfehlung:** Dokumentation an das Verhalten angleichen (Plan C ist maßgeblich) oder den Zustand auf `no_transcript` mit Grund `disabled` umstellen.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### A-06 — Die Wartezeit der Zustell-Wiederholung liegt nur im Speicher `[NIEDRIG]`

**Ort:** `internal/tubewatch/worker.go:66`, `:383-385`, `:422-428`

**Befund:** Nach dem ersten Fehlschlag wird `DeliveryError` persistiert, die Zwei-Minuten-Wartezeit aber nur in `retryAt` im Prozess gehalten. Nach einem Neustart ist die Map leer; der Auftrag wird beim nächsten Tick sofort erneut versucht.

**Wirkung:** Weicht von „A failed delivery is retried once after two minutes" (`documentation/tubewatch.md:75`) ab, wenn der Server während einer Störung des Zielkanals neu startet — der zweite Versuch kommt dann nach Sekunden und ist sofort der letzte.

**Empfehlung:** Nächsten Versuchszeitpunkt persistieren (Spalte `delivery_next_at` oder `updated_at + 2 min`) und in `PendingDeliveries` prüfen.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt (vom Server/Agent-Prüflauf unabhängig bestätigt).

#### A-07 — Die 10-Minuten-Sperre rechnet ab dem letzten Zustellversuch, nicht ab dem Jobende `[NIEDRIG]`

**Ort:** `internal/tubewatch/worker.go:386`, `:412`, `internal/tubewatch/service.go:403`

**Befund:** `RequestSummary` misst die Sperre an `Job.UpdatedAt`. `deliverPending` setzt `UpdatedAt` bei jedem Zustellversuch neu — auch bei einer Wiederholung.

**Wirkung:** „Jetzt zusammenfassen" bleibt einige Minuten länger gesperrt als dokumentiert („10 minutes after a job finished", `documentation/tubewatch.md:58`).

**Empfehlung:** Eigenes Feld `finished_at` schreiben, das nur beim terminalen Auftragszustand gesetzt wird.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### A-08 — Ein einzelnes übergroßes Transkript-Segment kann das Chunk-Budget sprengen `[NIEDRIG]`

**Ort:** `internal/tubewatch/prompt.go:168-201`, `:203-222`, `internal/tools/video_subtitles.go:32`

**Befund:** Im Segmentpfad werden Zeilen ungekürzt übernommen; die Chunk-Bedingung `if used > 0 && used+n > maxTokens` greift nicht, wenn `used == 0` ist und die einzelne Zeile das Budget übersteigt. Der Klartextpfad ist durch `promptSplitText` (höchstens ein Viertel Chunk je Zeile) geschützt, der Segmentpfad nicht.

**Wirkung:** Eine defekte oder präparierte Untertiteldatei mit sehr vielen Cues im selben 30-Sekunden-Fenster erzeugt einen Chunk weit über dem Budget; die Budgetberechnung in `twCompletion` (`internal/server/tubewatch_pipeline.go:387-390`) wird negativ, der Auftrag endet nach drei Versuchen als `failed/llm_failed`, statt dass der Text aufgeteilt wird.

**Empfehlung:** Auch im Segmentpfad Zeilen über `promptSplitText` teilen, wenn sie größer als ein halbes Chunk-Budget sind.

**Aufwand:** S.
**Sicherheit der Aussage:** Risiko (setzt eine ungewöhnliche Untertiteldatei voraus).

### 3.3 Desktop-UI

#### C-01 — Das Kanalmenü (⋯) ist per Tastatur praktisch nicht bedienbar `[HOCH]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:508-519`, `ui/js/desktop/core/menus-and-routing.js:387-438`

**Befund:** TubeWatch folgt dem Hausmuster und ruft `ctx.showContextMenu(rect.left, rect.bottom, [...])`. Das gemeinsame Menü hängt sich an `document.body` an (`menus-and-routing.js:417`), setzt aber **keinen Fokus** auf den ersten Eintrag und registriert nur einen Escape-Handler (`:436-437`). Es gibt weder Fokusfalle noch Pfeiltasten-, Home-, End- oder Tab-Navigation; der Fokus bleibt auf dem ⋯-Button hinter dem Menü.

**Wirkung:** Ein reiner Tastaturnutzer kann das Menü öffnen, aber Modus, „Shorts einbeziehen", Pausieren/Fortsetzen und Entfernen nicht gezielt erreichen: Die Menü-Buttons stehen am Ende des DOM hinter allen anderen fokussierbaren Elementen. Die Ursache liegt im gemeinsamen Helfer und betrifft damit auch andere Desktop-Apps; TubeWatch hat keinen eigenen Ausweg.

**Empfehlung:** In `showContextMenu` nach dem Anhängen den ersten nicht deaktivierten Eintrag fokussieren, `ArrowUp/ArrowDown/Home/End` und `Tab`/`Shift+Tab` implementieren und den Fokus beim Schließen auf den Auslöser zurückgeben. Regressionstest mit reinem Tastaturpfad.

**Aufwand:** M (im gemeinsamen Helfer, wirkt auf alle Apps).
**Sicherheit der Aussage:** belegt.

#### C-02 — Read-only-Einstellungen aktivieren die E-Mail-Felder wieder `[MITTEL]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:659`, `:675-676`, `:683-688`, `:695`

**Befund:** Die Felder werden beim Rendern korrekt deaktiviert, danach läuft aber immer `sync()`:

```js
const hidden = fields.delivery_channel.value !== 'email';
emailBox.hidden = hidden;
fields.email_account_id.disabled = hidden;
fields.email_to.disabled = hidden;
```

Ist der Desktop schreibgeschützt und als Zustellung bereits `email` gewählt, ist `hidden === false` — `sync()` setzt beide E-Mail-Felder wieder auf `disabled = false`. Die übrigen Felder bleiben gesperrt, „Speichern" ist deaktiviert und der Server verweigert die Änderung.

**Wirkung:** Der Dialog zeigt im Read-only-Modus editierbare Felder, obwohl `documentation/tubewatch.md:103` verlangt, dass Einstellungen vollständig deaktiviert sind. Der Nutzer kann tippen, aber nicht speichern — irreführend, kein Umgehen der Sperre.

**Empfehlung:** In `sync()` den Read-only-Zustand berücksichtigen (`const locked = hidden || ro();`) und einen Browsertest ergänzen, der den Dialog mit `delivery_channel: "email"` im Read-only-Modus öffnet.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### C-03 — „Gesehen" wird lokal vorab gesetzt und bei Fehlern nicht zurückgenommen `[MITTEL]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:211-220`, `:222-227`, `:147-159`, `:446-451`

**Befund:** `markSeen` mutiert den lokalen Zustand vor dem Request und behandelt Fehler nur als Toast; eine Rücknahme gibt es nicht. `openRow` ruft danach nur `paint()` auf, keinen `refresh()`. `visibleVideos()` filtert nicht nach `seen`.

**Wirkung:** (1) In der Ansicht „Neu" bleibt die gerade geöffnete Zeile sichtbar, während der Zähler in der Seitenleiste schon sinkt — bis zu 60 Sekunden lang. (2) Schlägt der Request fehl (Netzwerk, 5xx, Read-only-Wechsel nach dem Klick), bleibt die Zeile bis zum nächsten erfolgreichen Refresh als gesehen markiert und der Zähler reduziert. (3) Eine parallele, ältere Refresh-Antwort überschreibt die optimistische Änderung wieder.

**Empfehlung:** Nach Erfolg aktualisieren oder in der Ansicht „Neu" nach `seen` filtern; bei Fehler zurücknehmen und Refresh-Antworten über eine Generationsnummer absichern.

**Aufwand:** M.
**Sicherheit der Aussage:** belegt.

#### C-04 — Der Auto-Refresh kappt geladene Seiten oberhalb von 200 Einträgen `[MITTEL]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:152-159`, `:176-194`, `internal/tubewatch/service.go:239-243`

**Befund:** Der Refresh begrenzt die angeforderte Listenlänge hart auf `Math.min(200, Math.max(50, st.videos.length))`; „Mehr laden" hängt dagegen je 50 Einträge an und lässt `st.videos` über 200 wachsen. Die Server-API kappt ihrerseits auf 200.

**Wirkung:** Sobald der Nutzer mehr als 200 Videos geladen hat, verschwinden alle darüber hinaus geladenen Zeilen spätestens beim nächsten Refresh (60 Sekunden) oder nach der nächsten Mutation; der Cursor zeigt wieder auf Seite 3, „Mehr laden" erscheint erneut, expandierte Zeilen gehen verloren.

**Empfehlung:** Beim Refresh den bisherigen Umfang seitenweise nachladen oder die UI ausdrücklich bei 200 kappen und „Mehr laden" dann ausblenden. Regressionstest mit drei Seiten und anschließendem Refresh.

**Aufwand:** M.
**Sicherheit der Aussage:** belegt.

#### C-05 — Fokusverlust bei deaktivierten Aktionen und beim Read-only-Wechsel im offenen Dialog `[MITTEL]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:266-295`, `:300-302`, `:196-208`, `:176-193`, `:530-551`, `:689-693`

**Befund:** `paint()` und `paintItems()` stellen den Fokus über `data-fk` nur wieder her, wenn das neue Element existiert und nicht deaktiviert ist (`if (next && !next.disabled) next.focus();`). Genau die ausgelöste Aktion ist während der Anfrage aber deaktiviert (`disabled aria-busy="true"`), und `mutate()`/`more()` rufen vor dem Request `paint()` auf. Nach dem Neuaufbau fällt der Fokus auf `body`. Beim Read-only-Wechsel deaktiviert `onReadonly()` alle fokussierbaren Felder des Einstellungsdialogs; die Escape- und Tab-Behandlung hängt aber nur am Formular.

**Wirkung:** Tastaturnutzer verlieren nach „Jetzt prüfen", „Alle als gesehen markieren", „Mehr laden", Import und „Zusammenfassung anfordern" ihren Fokus. Wechselt der Desktop bei offenem Einstellungsdialog in Read-only, bleibt der Dialog offen, aber Escape und Fokusfalle funktionieren nicht mehr zuverlässig; der Fokus kann aus dem `aria-modal`-Dialog entweichen.

**Empfehlung:** Fokus bei entfernten oder deaktivierten Zielen auf einen sinnvollen Nachfolger setzen (Container mit `tabindex="-1"`, Suchfeld, „Schließen"); `onReadonly()` anschließend den Schließen-Button fokussieren lassen; Fokusfalle auf Dokumentebene absichern.

**Aufwand:** M.
**Sicherheit der Aussage:** belegt.

#### C-06 — Import-Fehlergründe erscheinen als rohe englische Maschinencodes `[MITTEL]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:625-631`, `internal/tubewatch/takeout.go:62`, `:130`, `:135`, `:149`

**Befund:** Das Backend liefert `ImportError.Reason` als Code (`invalid_channel_id`, `channel_limit`, `store_failed`); die UI gibt ihn unverändert aus. Diese Codes existieren in keiner der 16 Locale-Dateien.

**Wirkung:** Bei jedem fehlerhaften CSV-Eintrag zeigt der Importbericht in allen Sprachen technische Bezeichner statt verständlicher, übersetzter Gründe.

**Empfehlung:** Codes im Client auf `tubewatch.import_error_*` abbilden (mit sicherem Fallback) und in allen 16 Locales ergänzen; Test über alle Codes.

**Aufwand:** S–M.
**Sicherheit der Aussage:** belegt.

#### C-07 — Zwei deutsche Zeichenketten verwenden die Sie-Form `[NIEDRIG]`

**Ort:** `ui/lang/desktop/de.json:20145`, `:20147`

**Befund:** `"tubewatch.error.invalid_input": "Bitte prüfen Sie die Eingabe."` und `"tubewatch.error.duplicate": "Dieser Kanal ist bereits in Ihrer Liste."` verstoßen gegen die verbindliche Du-Regel; der vorhandene i18n-Test erkennt das nicht.

**Wirkung:** Sichtbar beim leeren oder ungültigen Eingabefeld im Hinzufügen-Dialog und beim Hinzufügen eines bereits gefolgten Kanals.

**Empfehlung:** „Bitte prüfe die Eingabe." und „Dieser Kanal ist bereits in deiner Liste."; den i18n-Test um eine Prüfung auf formelle Pronomen in deutschen TubeWatch-Werten ergänzen.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### C-08 — Kanalaktionen ohne Pending- und Erfolgsrückmeldung `[NIEDRIG]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:508-519`, `:196-209`

**Befund:** `patch` übergibt als Erfolgsmeldung `() => ''`, sodass kein Toast erscheint; der Kanal wird nicht als beschäftigt markiert, und `mutate` beendet sich bei laufendem Schlüssel kommentarlos (`if (st.busy.has(key)) return;`). Auch das Entfernen zeigt keinen Pending-Zustand.

**Wirkung:** Modus, „Shorts einbeziehen" und Pausieren/Fortsetzen aktualisieren sich erst nach Antwort und Refresh, ohne Rückmeldung. Eine zweite Aktion am selben Kanal während einer laufenden Änderung wird stillschweigend verworfen.

**Empfehlung:** Kanalbezogenen Busy-Zustand sichtbar machen (Menü deaktivieren oder `aria-busy` am Kanal), eine lokalisierte Erfolgsmeldung zurückgeben und bei belegtem Schlüssel warten oder eine Rückmeldung anzeigen.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### C-09 — Das Tageslimit in der Seitenleiste bleibt nach dem Speichern veraltet `[NIEDRIG]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:711-715`, `:328-335`, `:287-289`

**Befund:** Nach erfolgreichem `PUT settings` wird nur `st.state.settings = saved` gesetzt, der Dialog geschlossen und eine Meldung angezeigt — weder `paint()` noch `refresh()`.

**Wirkung:** Ändert der Nutzer das Tageslimit, zeigt die Seitenleiste bis zum nächsten `paint()` (bis zu 60 Sekunden) weiterhin den alten Stand „Heute x von y Zusammenfassungen", obwohl der Dialog beim erneuten Öffnen den neuen Wert zeigt.

**Empfehlung:** Nach der Übernahme mindestens `paint()` aufrufen; Test für den sichtbaren Seitenleistenwert nach dem Speichern.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### C-10 — Ungültige Schattenliste entfernt die Ungesehen-Markierung im Minimal-Theme `[NIEDRIG]`

**Ort:** `ui/css/desktop-app-tubewatch.css:71`, `ui/css/desktop-materials-minimal.css:22`, `:87`

**Befund:** `.tw-row.tw-unseen{box-shadow:inset 3px 0 0 var(--vd-accent,#2563eb),var(--vd-mat-card-shadow,none)}` — im Minimal-Theme ist `--vd-mat-card-shadow: none`. `none` ist in einer Schattenliste ungültig, die gesamte Deklaration wird verworfen.

**Wirkung:** Im Minimal-Theme fehlt bei ungelesenen Videos der farbige linke Balken; die Markierung bleibt nur über Schriftgewicht und Zähler erhalten.

**Empfehlung:** Kein `none` in die Liste setzen (z. B. `var(--vd-mat-card-shadow, 0 0 #0000)`) oder die Markierung als `border-inline-start` beziehungsweise Pseudo-Element umsetzen.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt (CSS-Grammatik; kein Browser-Rendering gemessen).

#### C-11 — Vollständiger DOM-Neuaufbau bei jedem Refresh `[NIEDRIG]`

**Ort:** `ui/js/desktop/apps/tubewatch.js:152`, `:176-194`, `:266-295`, `:342-353`, `:751`

**Befund:** Der 60-Sekunden-Timer ruft `refresh()`, das bei jedem Erfolg `paint()` ausführt; `paint()` ersetzt Kopfleiste, Hinweise und Seitenleiste komplett, `paintItems()` die gesamte Liste. Die Seitenleiste enthält bis zu 1000 Kanäle, die Liste alle geladenen Videos samt neuer `<img loading="lazy">`-Knoten. Die Scrollposition der Liste wird gesichert, die der Seitenleiste nicht.

**Wirkung:** Bei vielen Kanälen oder geladenen Videos entsteht jede Minute unnötige DOM- und Layout-Arbeit; die Seitenleiste kann ihre Scrollposition verlieren. Kein Funktionsverlust, aber ein Skalierungsrisiko bei 1000-Kanal-Listen.

**Empfehlung:** Unveränderte Bereiche überspringen (Hash oder Vergleich), `side.scrollTop` sichern, bei sehr langen Listen virtualisieren.

**Aufwand:** L.
**Sicherheit der Aussage:** Risiko (Renderpfad belegt, Auswirkung nicht im Browser gemessen).

#### C-12 — Ein zweites TubeWatch-Fenster pollt und rendert unabhängig `[NIEDRIG]`

**Ort:** `ui/js/desktop/core/menus-and-routing.js:556`, `ui/js/desktop/core/window-shell-runtime.js:1729`, `ui/js/desktop/apps/tubewatch.js:65`, `:751`

**Befund:** „Neues Fenster" öffnet mit `forceNew: true`; jede Instanz hält ihren eigenen Zustand und ihren eigenen 60-Sekunden-Timer. Innerhalb eines Fensters verhindert `render()` → `dispose(windowId)` doppelte Timer, zwischen zwei Fenstern gibt es keine Abstimmung.

**Wirkung:** Zwei offene Fenster erzeugen doppelte `state`- und `videos`-Anfragen pro Minute und können nach einer Änderung bis zu 60 Sekunden unterschiedliche Zähler und Listen zeigen.

**Empfehlung:** App-weiten Refresh-Koordinator (ein Timer, mehrere Abonnenten) oder eine Änderungsbenachrichtigung zwischen Instanzen einführen; alternativ als bewusstes Shell-Verhalten dokumentieren.

**Aufwand:** M.
**Sicherheit der Aussage:** belegt.

### 3.4 HTTP-Adapter, Agent-Tool und Betriebsübergänge (Server/Agent)

#### B-01 — Der Dienst folgt dem Virtual-Desktop-Schalter nur beim Serverstart `[MITTEL]`

**Ort:** `internal/server/server.go:1279-1284`, `internal/server/tubewatch_service.go:21-28`, `:77-83`, `internal/server/tubewatch_handlers.go:179-183`, `internal/tubewatch/service.go:119-135`, `internal/tubewatch/poller.go:67-69`, `internal/tubewatch/worker.go:120-122`, `documentation/tubewatch.md:7`

**Befund:** `initTubeWatch` wird ausschließlich im Startpfad aufgerufen und bricht bei deaktiviertem Desktop sofort ab; ein Live-Config-Reload ruft weder eine Initialisierung noch ein Schließen auf. `initNewspaper` und `initDetective` verhalten sich genauso (beide nur in `server.go:1281-1282`) — es ist das Hausmuster, nicht ein TubeWatch-Sonderfall. Wird der Desktop zur Laufzeit eingeschaltet, bleibt `s.TubeWatch` nil: jeder API-Aufruf antwortet 503 `unavailable`, und das Agent-Tool wird nie veröffentlicht. Wird er ausgeschaltet, greift nur die Policy (`tubeWatchPolicy` liest die Flags live); Poller, Worker, Datenbank-Handle und Bild-Cache laufen bis zum Shutdown weiter.

**Wirkung:** Die Dokumentation verspricht „TubeWatch has no switch of its own: it runs whenever the Virtual Desktop is on" (`documentation/tubewatch.md:7`). Wer den Desktop in der Konfiguration einschaltet, bekommt eine dauerhaft nicht verfügbare App, bis der Prozess neu startet. Kein Sicherheits- oder Kostenleck, aber ein Funktionsversprechen, das der Code nicht einlöst.

**Empfehlung:** Beim Config-Reload den Übergang von `VirtualDesktop.Enabled` auswerten (starten, wenn aktiviert und `s.TubeWatch == nil`; beim Deaktivieren Tool zurückziehen, `Close()` und Feld leeren) — oder die Aussage in der Dokumentation auf „gilt nach dem nächsten Neustart" korrigieren, dann aber für alle drei Apps.

**Aufwand:** M.
**Sicherheit der Aussage:** belegt (einzige Aufrufstelle im Startpfad, keine Reload-Hooks).

#### B-02 — Die Fähigkeitsanzeige weicht von der tatsächlichen Transkriptkette ab `[NIEDRIG]`

**Ort:** `internal/server/tubewatch_service.go:103-126` vs. `internal/server/tubewatch_pipeline.go:102-104`, `:288-292`, `internal/tools/video_subtitles.go:57-70`, `ui/js/desktop/apps/tubewatch.js:664`

**Befund:** `tubeWatchCapabilities` berechnet `YtDlp` im Docker-Modus nur aus `cfg.Docker.Enabled` (kein Ping) und `STT` aus `AllowTranscribe` plus Whisper-Provider. Die Kette prüft dagegen `tools.YtDlpAvailable(ctx, cfg)` (pingt den Docker-Daemon, lehnt Verzeichnisse ab) und für STT zusätzlich `!cfg.Tools.VideoDownload.ReadOnly`, `BaseURL` **oder** `Provider` sowie yt-dlp. Die Hinweise im Einstellungsdialog (`no_ytdlp`, `no_stt`) stammen direkt aus `capabilities`.

**Wirkung:** Bei aktiviertem, aber nicht erreichbarem Docker meldet der Dialog „yt-dlp vorhanden", obwohl Captions und STT übersprungen werden. Bei `tools.video_download.read_only` oder fehlendem yt-dlp wird STT als verfügbar angezeigt, obwohl `twSTTSource.Available` false liefert; bei einer nur über `BaseURL` konfigurierten Whisper-Instanz ist es umgekehrt. Die Dokumentation stellt die Anzeige als zuverlässig dar (`documentation/tubewatch.md:10`).

**Empfehlung:** Fähigkeiten aus denselben Prädikaten berechnen wie die Quellen (gemeinsame Hilfsfunktion für `YtDlpAvailable` und die STT-Bedingung inklusive `ReadOnly`).

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### B-03 — WhatsApp wird als Zustellkanal angeboten, ohne den verknüpften Besitzer zu prüfen `[NIEDRIG]`

**Ort:** `internal/server/tubewatch_service.go:135-137` vs. `internal/server/tubewatch_pipeline.go:447-459`, `documentation/tubewatch.md:68`

**Befund:** Die Fähigkeitsliste nimmt WhatsApp auf, sobald `whatsapp.enabled` gesetzt und nicht schreibgeschützt ist. Die Zustellung verlangt zusätzlich `s.whatsAppOwnerReady(cfg)`; ohne verknüpftes Gerät schlägt erst der Versand fehl. Bei ntfy und Pushover ist es umgekehrt: Die Liste prüft Topic und Schlüssel, `twChannelReady` nur `.Enabled`.

**Wirkung:** Der Besitzer kann WhatsApp wählen, obwohl kein Bot verknüpft ist; die erste Zusammenfassung endet nach zwei Versuchen als `failed` mit „Delivery failed". Die Dokumentation sagt „WhatsApp, using a linked owner".

**Empfehlung:** `whatsAppOwnerReady` in die Fähigkeitsprüfung aufnehmen und `twChannelReady` für ntfy/Pushover an dieselben Bedingungen binden.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt.

#### B-04 — Ein JSON-Body `null` setzt alle Einstellungen still zurück `[NIEDRIG]`

**Ort:** `internal/server/tubewatch_handlers.go:111-133`, `:261-266`, `internal/tubewatch/service.go:445-482`, `internal/tubewatch/types.go:117-128`, `:341-366`, `internal/tubewatch/worker.go:226-229`

**Befund:** `tubeWatchDecodeBody` weist bei `required = true` nur einen leeren Body ab (`io.EOF`). Der Body `null` dekodiert nach dokumentiertem `encoding/json`-Verhalten fehlerfrei in die Null-Struktur und lässt das Ziel unverändert; die Prüfung auf ein nachgestelltes Token sieht danach `io.EOF`. `PUT settings` übergibt damit Null-Einstellungen an `UpdateSettings`: Sprache, Länge und Modell werden auf Defaults gesetzt, `PollMinutes` auf 30, `STTMaxMinutes` auf 60 — `DailyCap` bleibt `0`, `STTFallback` wird `false`, Zustellkanal und E-Mail-Felder werden geleert.

**Wirkung:** Ein authentifizierter Schreibaufruf mit `null` (fehlerhafter Client, alte Version) schaltet automatische Zusammenfassungen ab (`DailyCap = 0` ⇒ `skipped/daily_limit`, `worker.go:226-229`), deaktiviert den STT-Fallback und löscht die Zustellkonfiguration — genau das, was die Leerbody-Sperre verhindern soll. Die Desktop-UI sendet immer ein vollständiges Objekt und ist nicht betroffen.

**Empfehlung:** Top-Level-Werte ablehnen, die keine Objekte sind (z. B. erst in `json.RawMessage` dekodieren und das erste Nicht-Whitespace-Zeichen gegen `{` prüfen) und `TestTubeWatchSettingsPutRejectsEmptyBody` um `null` erweitern.

**Aufwand:** S.
**Sicherheit der Aussage:** belegt (Dekodierverhalten ist dokumentiertes Standardverhalten; kein Testlauf).

#### B-05 — Die Transkriptphase hat keine eigene Deadline `[MITTEL]`

**Ort:** `internal/tubewatch/worker.go:95-140`, `:251`, `:286`, `internal/tubewatch/transcript.go:40-98`, `internal/tools/video_download.go:269-275`, `internal/tools/transcribe.go:121-149`, `documentation/tubewatch.md:88`

**Befund:** Der Worker verarbeitet Aufträge streng sequenziell und ruft `deliverPending` erst nach allen fälligen Aufträgen eines Ticks (`worker.go:133-139`). Die 45-Minuten-Grenze umschließt ausschließlich den LLM-Aufruf (`:286`); `runTranscriptChain` bekommt nur den Lebenszyklus-Kontext. Jede Quelle hat nur ein eigenes Timeout: jeder yt-dlp-Lauf `tools.video_download.timeout_seconds` (Fallback 5 Minuten, `video_download.go:270-273`), die Transkription `circuit_breaker.llm_timeout_seconds` (Fallback 10 Minuten, `transcribe.go:126-129`). Ein Auftrag kann in einem Durchlauf Probe und Untertitel (2 × 5 min), YepAPI und STT (Probe 5 + Download 5 + Transkription 10 min) durchlaufen.

**Wirkung:** Ein einzelnes hängendes Video blockiert alle nachfolgenden Aufträge **und** fällige Zustellungen für bis zu rund 30 Minuten. Manuell angeforderte Zusammenfassungen kommen dann deutlich später als die in der Dokumentation genannten „a minute or two". `RequeueStale` (Schwelle 50 Minuten) kann einen laufenden Auftrag nicht unterbrechen.

**Empfehlung:** `runTranscriptChain` unter eine eigene Deadline stellen (z. B. 15 Minuten) und Zustellungen in einem eigenen Tick-Schritt vor langen Aufträgen ausführen.

**Aufwand:** M.
**Sicherheit der Aussage:** Risiko (Zeitbudget aus den Code-Timeouts abgeleitet, nicht gemessen).

---

## 4. Geprüft und für korrekt befunden

Diese Punkte wurden gezielt gelesen und tragen; sie sind kein Befund.

- **Ausgehender Verkehr** (`internal/tubewatch/fetch.go:53-178`): Allowlist aus vier Hosts, nur HTTPS, kein Userinfo, nur Port 443 oder Standard, pro Hop ein neu gepinnter Strict-Public-Client, Header werden über Host-Grenzen verworfen (`:81-85`), maximal vier Weiterleitungen, Consent-Erkennung, Körpergrenzen (1 MiB Feed, 3 MiB Seite, 64 KiB oEmbed, 512 KiB Bild), 15 s Gesamt-Timeout.
- **Kanalauflösung** (`internal/tubewatch/resolve.go:265-268`): Die yt-dlp-Antwort wird mit `ValidChannelID` geprüft, bevor sie weiterverwendet wird; die Seite wird mit frühem Abbruch nach dem Canonical-Link gescannt.
- **Bild-Cache** (`internal/tubewatch/thumbs.go:83-128`): Dateiname aus geprüfter ID, Größengrenze, `http.DetectContentType` plus Abgleich mit dem deklarierten Typ, nur JPEG/PNG/WebP.
- **Import** (`internal/tubewatch/takeout.go:29-103`): 1 MiB, 5000 Zeilen, BOM-Toleranz, ID-Spalte nach Inhalt statt Überschrift, Fehlerliste auf 20 Einträge begrenzt.
- **Gates** (`internal/tubewatch/service.go:119-135`): `ErrDisabled`/`ErrReadOnly` in jeder mutierenden Methode; E-Mail-Ziel nur als einzelne einfache Adresse mit höchstens 254 Zeichen und nur mit konfiguriertem Konto (`service.go:463-476`).
- **Zustellung** (`internal/server/tubewatch_pipeline.go:402-539`, `:47-52`, `:626`): Ziele kommen ausschließlich aus der Konfiguration; der Link wird vor dem Senden gegen `https://www.youtube.com/watch?v=` geprüft; Kürzung pro Kanal mit erhaltenem Link (Telegram 4096 UTF-16-Einheiten, Discord 2000 Zeichen inklusive Titel, WhatsApp 4000 Runes, ntfy 4000 Bytes, Pushover 1024/250); Kopfzeilen-Injektion per E-Mail wird abgefangen (`twValidEmailTo`); Discord-Mentions werden entschärft (`twDiscordSafe`).
- **HTTP-Zugriffsschutz und Fehler-Mapping** (`internal/server/tubewatch_handlers.go:26-72`, `:170-183`): `requireDesktopPermission` mit Methoden-Scope, danach `newspaperOriginOK`; Schreibzugriffe nur mit `desktop:write`/`desktop:admin`; ohne Dienst 503; Fehlerantworten ohne interne Details, Protokollierung nur serverseitig; striktes Decoding mit Ablehnung unbekannter Felder und nachgestellter Tokens.
- **Rollen-, A2A- und Schema-Politik** (`internal/agent/tool_role_policy.go:87-90`, `:274-278`, `internal/agent/action_policy.go:54-60`, `:162-168`, `internal/agent/action_policy_risk.go:87`, `:156-158`, `internal/agent/tooling_policy.go:386`, `:548`): Co-Agenten und A2A-Peers dürfen nur `list_new` und `list_channels`, unbekannte Operationen fallen geschlossen aus; `remove_channel` ist über die `remove_`-Regel immer High-Risk; das Schema erscheint nur bei allen drei Schaltern und veröffentlichtem Dienst, und die additive Werkzeugauswahl injiziert keine nicht angebotenen Schemas.
- **Agent-Tool-Ausgabe und Budget** (`internal/agent/tubewatch_tool.go:50-55`, `:209`, `:256`, `:424`, `:477`, `internal/security/tool_output_trust.go:141`, `internal/security/external_content.go:135`, `internal/server/tubewatch_pipeline.go:371-373`, `:392`): Das Werkzeug ist als externes Web klassifiziert; Titel, Kanalnamen und Zusammenfassungen kommen ausschließlich im isolierten Block zurück, IDs und Codes nur nach Regex; das Antwortbudget von 4200 Bytes begrenzt die Liste; LLM-Aufrufe laufen unter dem `tubewatch`-Budget-Gate, YepAPI unter dem eigenen.
- **Worker** (`internal/tubewatch/worker.go`): Tageslimit wird **vor** dem Transkript geprüft (`:237`), jeder Schritt läuft unter einem Panic-Guard (`:110-117`), hängende Aufträge werden requeue-t, die Zustellung wird genau einmal wiederholt (die Zwei-Minuten-Wartezeit liegt allerdings nur im Speicher, siehe A-06), die Zusammenfassung wird bei Zustellfehlern nie gelöscht.
- **Lebenszyklus und Shutdown** (`internal/server/server.go:1283-1284`, `:2282-2296`, `internal/server/tubewatch_service.go:66-75`, `internal/tubewatch/service.go:79-109`): Beim Beenden werden zuerst die HTTP-Anfragen drainiert, dann das Tool zurückgezogen, dann Poller und Worker abgebrochen und der Store geschlossen. Die Initialisierung nur beim Start ist das Hausmuster von Newspaper und Detective; die Dokumentationslücke daraus ist B-01.
- **Sicherung** (`internal/config/sqlite_paths.go:107`, `internal/audit/audit_manifests.go:61`, `:179`, `:310`, `:343`): `tubewatch.db` liegt in der portablen Sicherung und in den Audit-Manifesten.
- **UI-Sicherheit** (`ui/js/desktop/apps/tubewatch.js:28-53`, `:722-765`): `esc()` für jeden Serverwert, Links nur aus geprüften IDs, `safeYouTubeURL` prüft Protokoll, Host, Port und Zugangsdaten, `noopener,noreferrer`, `AbortController` plus `dispose()` pro Fenster, Schutz vor veralteten Antworten (`viewKey`, `gen`), Fokus-Rückgabe über `data-fk`, Fokusfalle in Dialogen, Bildfehler blenden das Bild aus.
- **yt-dlp-Anbindung** (`internal/tools/video_subtitles.go:37-39`, `:200-225`, `internal/tools/video_download.go:269-279`): Sprachcodes und Video-ID werden gegen Option-Injektion geprüft, private Laufverzeichnisse mit Zufallsnamen, Pfadprüfung, 16-MiB-Grenze für Untertitel, globaler Ein-Slot mit Timeout.

---

## 5. Empfohlene Reihenfolge

| Rang | Maßnahme | Befund | Aufwand | Nutzen |
|---|---|---|---|---|
| 1 | Mindestabstand beim nächsten Poll-Slot | D-01 | S | halbiert die Last gegen YouTube, senkt das Risiko der globalen 1-Stunden-Pause |
| 2 | Zustellung als Teilschreibzugriff ausführen, `UpdateJob` auf eigene Spalten begrenzen | A-01 | S | verhindert verlorene manuelle Aufträge samt verbrauchtem Tageszähler |
| 3 | Zeitstempel außerhalb der Dauer verwerfen statt ablehnen | D-05 | S | spart bis zu zwei LLM-Aufrufe pro betroffenem Video |
| 4 | Migrationsliste mit `ALTER TABLE` und Fixture-Test | D-02 | M | verhindert einen Startabbruch beim nächsten Schema-Schritt |
| 5 | Kanalmenü im gemeinsamen Helfer per Tastatur bedienbar machen | C-01 | M | macht Modus, Shorts, Pause und Entfernen überhaupt erst erreichbar |
| 6 | Transkriptphase unter eine Deadline stellen, Zustellungen vorziehen | B-05 | M | verhindert Blockaden des einzigen Workers von bis zu 30 Minuten |
| 7 | Längen- und Punktzahlen durchsetzen | D-04 | S–M | Handbücher und Verhalten stimmen wieder überein |
| 8 | `unseen` aggregieren, `State()` bedingt abrufen | D-03 | M | Antwortzeit unabhängig von der Kanalzahl |
| 9 | Refresh über 200 Einträge nicht kappen | C-04 | M | geladene Listen bleiben über Minuten stabil |
| 10 | „Gesehen" erst nach Erfolg setzen, bei Fehler zurücknehmen | C-03 | M | Zähler und Liste bleiben konsistent |
| 11 | Dienst beim Desktop-Schalter starten und schließen | B-01 | M | die App funktioniert nach dem Einschalten ohne Neustart |
| 12 | `resume()` entfernen | D-06 | S | schnellerer Start, weniger Blockade auf der einen Verbindung |
| 13 | Host-Drosselung für Import und Poller | D-09 | M | schützt vor 429 bei großen Listen |
| 14 | Zähler atomar machen | D-07, D-08 | S–M | Limits stimmen exakt |
| 15 | `null`-Body ablehnen, Fähigkeiten und WhatsApp-Bereitschaft angleichen | B-02, B-03, B-04 | S | keine stillen Einstellungs-Resets, ehrliche Anzeige im Dialog |
| 16 | Wartenden automatischen Auftrag vorziehen, Meldung an `next_run_at` koppeln | A-02 | S | „Jetzt zusammenfassen" wirkt sofort statt nach bis zu sechs Stunden |
| 17 | Neu-Seedung über eigene Revision statt `status` | A-03 | M | Shorts werden nach dem Einschalten wirklich still nachgeladen |
| 18 | Videolänge in die 4-Stunden-Grenze einbeziehen | A-04 | S–M | die dokumentierte Grenze gilt auch bei früh endenden Untertiteln |
| 19 | Zustell-Wiederholung persistieren, Segmentpfad teilen | A-06, A-08 | S | dokumentiertes Verhalten auch nach Neustart, keine Budget-Überschreitung |
| 20 | UI-Kleinkorrekturen: Read-only-Felder, Fokus, Import-Gründe, Sie-Form, Schattenliste, Seitenleiste, Erfolgsmeldungen | C-02, C-05–C-10 | S–M | konsistente Bedienung und Sprache in allen 16 Locales |
| 21 | Handbücher, Agentenhandbuch und `twFresh`-Uhr angleichen | D-10, A-05, A-07 | S | korrekte Ursachenmeldung, vollständige Referenz, testbare 12-Stunden-Regel |
| 22 | Renderpfad und Zweitfenster entlasten | C-11, C-12 | L / M | weniger DOM-Arbeit bei großen Listen, keine doppelten Abrufe |

---

## 6. Testabdeckungslücken

- **Kein Test für `nextSlot`.** Die Slot-Formel hat keine eigene Prüfung; ein Test über mehrere Phasen würde D-01 sofort sichtbar machen.
- **Kein Migrationstest über v1 hinaus.** Es gibt keine Fixture, die eine ältere Schema-Version öffnet — D-02 bleibt bis zum ersten Versionssprung unsichtbar.
- **Kein Test für die Längen-Durchsetzung.** `parseSummary` wird mit festen Grenzen getestet, nicht gegen die gewählte Länge (D-04).
- **Kein Test für Zeitstempel knapp außerhalb der Dauer.** Ein Punkt mit `seconds == duration+1` würde heute als `invalid_summary` enden (D-05).
- **Kein Test für den Import großer Listen.** Die 5000-Zeilen-Grenze und die 3-Sekunden-Streuung werden nicht gegen die Poll-Kapazität geprüft (D-09).
- **Kein Test für `resume()`.** Der Startscan wird nicht gemessen oder abgeschaltet (D-06).
- **Kein Test für die doppelte Zählung.** Ein Save-Fehler zwischen Increment und `Attempts`-Update ist nicht abgedeckt (D-07).
- **Kein Parallelitätstest für Limit, Cooldown und Kanalobergrenze.** Die vorhandenen Tests laufen rein sequenziell; die Fenster aus D-08 und A-01 bleiben unentdeckt.
- **Kein Test für den Live-Toggle des Virtuellen Desktops.** Geprüft wird nur der Startzustand, nicht das Einschalten zur Laufzeit (B-01).
- **Kein Test für `PUT settings` mit `null`.** Die vorhandene Prüfung deckt nur den leeren Body ab (B-04).
- **Kein Konsistenztest zwischen Fähigkeitsanzeige und Kette.** `tubeWatchCapabilities` wird nie gegen die `Available`-Prädikate der Quellen oder gegen `twChannelReady` geprüft (B-02, B-03).
- **Kein Test für die Zustell-Wiederholung über einen Neustart.** Der Verlust der Wartezeit ist ungetestet (A-06).
- **Kein Test für die Transkriptphase unter Zeitdruck.** Es gibt keinen Test mit mehreren gleichzeitigen Aufträgen oder einem hängenden `runTranscriptChain` (B-05).
- **Kein Tastaturtest für das Kanalmenü und die Fokusführung.** Die UI-Tests prüfen Klicks, nicht den Fokuspfad (C-01, C-05).
- **Kein Test für den Refresh mit mehr als 200 geladenen Einträgen** (C-04) und **kein Test für „Gesehen" bei fehlgeschlagenem Request** (C-03).
- **Handler-Ebene:** kein Test für `GET avatar/{id}`, den `multipart/form-data`-Importpfad, `PATCH channels` mit unbekannten Feldern und `DELETE` mit ungültiger ID; ungültiger Cursor und ungültiges `limit` werden nicht auf HTTP-Ebene geprüft.
- **Agent-Rollenpfad:** kein Test mit widersprüchlichen Operationsangaben (`tc.Operation` gegen `Params.operation`) über den Co-Agent- und A2A-Pfad; der Codepfad wirkt fail-closed, ist aber nicht belegt.

---

## 7. Anhang: Umfang der Prüfung

Gelesene Dateien (vollständig, soweit nicht anders vermerkt):

- `internal/tubewatch`: `types.go`, `service.go`, `store.go` (Schema, Migration, Kanal-/Video-Queries, Cursor, Zähler), `poller.go`, `worker.go`, `transcript.go`, `prompt.go` (Längen, Validierung, Merge), `takeout.go`, `fetch.go`, `resolve.go` (Fallback-Pfad), `thumbs.go` (Auszug), `vtt.go` (Auszug)
- `internal/server`: `tubewatch_handlers.go` (vollständig), `tubewatch_pipeline.go` (vollständig), `tubewatch_service.go`, `tubewatch_tool.go`, `server.go:1279-1284`, `:2282-2296`, `desktop_auth.go` (Auszug), `newspaper_handlers.go:42-50` (Origin-Prüfung), `whatsapp_tool.go:54-60`
- `internal/agent`: `tubewatch_tool.go` (vollständig), `native_tools_tubewatch.go`, `agent_loop_helpers.go:772-790`, `tool_role_policy.go:87-90`, `:274-278`, `action_policy.go:54-60`, `:162-168`, `action_policy_risk.go:87`, `:156-158`, `tooling_policy.go:386`, `:548`, `canonical_action.go:328`
- `internal/tools`: `tubewatch_ytdlp.go`, `video_subtitles.go`, `video_download.go:259-280`, `transcribe.go:121-156`, `notification.go` (Auszug)
- `internal/security`: `tool_output_trust.go:141`, `external_content.go:74-135`
- `internal/config/sqlite_paths.go`, `internal/audit/audit_manifests.go`, `internal/desktop/types.go:834`
- `ui/js/desktop/apps/tubewatch.js` (vollständig), `ui/js/desktop/core/menus-and-routing.js:387-438`, `:556`, `ui/js/desktop/core/window-shell-runtime.js:1729`, `ui/css/desktop-app-tubewatch.css:71`, `ui/css/desktop-materials-minimal.css:22`, `:87`, `ui/lang/desktop/de.json:20145`, `:20147`, `ui/desktop_tubewatch_i18n_test.go`
- Doku: `documentation/tubewatch.md` (vollständig), `documentation/manuals/de/45-tubewatch.md`, `documentation/manuals/en/45-tubewatch.md` (Auszug), `prompts/tools_manuals/tubewatch.md`, `documentation/tubewatch/plans/2026-11-29-contract.md`

Zusätzlich drei unabhängige Prüfläufe (verifier): Backend-Core (Auftragslogik, Nebenläufigkeit, Transkriptkette), Server/Agent-Tool (Auth, Grenzen, Isolation, Zustellung, Lebenszyklus) und Desktop-UI (Bedienung, Fokus, i18n, DOM-Sicherheit). Der Server/Agent-Lauf hat die fokussierten Tests erneut ausgeführt. Zwei Befunde dieser Läufe wurden nach eigener Prüfung verworfen (vermeintlich fehlende 12-Stunden-Regel, vermeintlich fehlende Cache-Header für Bilder), zwei mit eigenen Befunden zusammengeführt (D-08, A-06).

Nicht geprüft: die 16 Locale-Dateien nur stichprobenartig (TubeWatch-Schlüssel in `de.json`, Import-Fehlercodes in allen Dateien), die Browser-Smoke-Suite (nicht ausgeführt), das Verhalten gegen echtes YouTube, die Performance der SQLite-Abfragen unter Last und das Zusammenspiel mit einem laufenden Docker-Daemon.

---

## 8. Umsetzungsstand (28. Dezember 2026)

**Auftrag:** alle 22 Positionen der Rangfolge aus Abschnitt 5 umsetzen, danach lokal committen.

**Ergebnis:** alle 22 Positionen sind umgesetzt, kein Befund aus Abschnitt 3 ist offen. Die drei hohen Befunde (D-01, D-02, C-01) sind geschlossen, die 32 weiteren ebenfalls.

**Grenzen der Umsetzung:** kein Betrieb gegen echtes YouTube, keine Last- und Parallelitätstests, kein Benchmark der SQLite-Abfragen (siehe „Grenzen“ im Kopf). Zwei Positionen haben keinen eigenen Test: die 15-Minuten-Deadline der Transkriptphase (B-05, eine Konstante) und der entfernte Startscan (D-06).

| Rang | Befund | Umsetzung | Nachweis |
| --- | --- | --- | --- |
| 1 | D-01 | `nextSlot` hält mindestens ein halbes Intervall Abstand zur vorherigen Prüfung, die Phasenstreuung bleibt | `internal/tubewatch/poller.go` (`nextSlot`), `TestNextSlotKeepsMinimumDistance` |
| 2 | A-01 | `Store.SaveDelivery` schreibt nur die Zustellspalten und nur bei `state='done' AND delivery='pending'`; der Worker schreibt keinen Auftrags-Schnappschuss mehr | `TestTubeWatchWorkerDeliveryKeepsManualRequest`, `TestStoreDeliveryRetrySurvivesRestart` |
| 3 | D-05 | `parseSummary` verwirft einen Zeitstempel jenseits der bekannten Dauer stillschweigend und behält den Punkt; `promptDurationBuffer = 60` | `TestTubeWatchSummaryValidation` (Fall „seconds past end keeps the point“) |
| 4 | D-02 | `schemaVersion = 2`, `schemaV1` plus `migrations`-Liste (v2: `reseed_generation`, `delivery_next_at`, `finished_at`), stufenweise Migration mit Backup | `TestStoreMigratesV1Fixture` |
| 5 | C-01 | `showContextMenu` fokussiert den ersten aktiven Eintrag, Tab und Shift+Tab zykliert im Menü, Escape und eine Auswahl geben den Fokus an den Auslöser zurück | `TestDesktopTubeWatchContextMenuKeyboardBrowser` |
| 6 | B-05 | `workerTranscriptTimeout = 15 min` umschließt die Transkriptkette; Zustellungen laufen vor und nach der Auftragsschleife | kein eigener Test (Konstante, Abbruch über den Kontext) |
| 7 | D-04 | `promptLengthFor` ist die einzige Quelle der Grenzen; `parseSummary` kürzt TL;DR und Punkte deterministisch, `errPointCount` fordert einmal nach | `TestTubeWatchSummaryValidation`, `TestTubeWatchSummaryAsksOnceForMissingPoints` |
| 8 | D-03 | `unseen` per LEFT-JOIN-Aggregation; `GET state` sendet ein `ETag` und antwortet `304` mit leerem Body; der Client fragt mit `If-None-Match` über `body.version` | `TestTubeWatchStateETagAndNotModified`, UI-Quelltest |
| 9 | C-04 | `LIST_CAP = 200`: die App kippt ausdrücklich bei 200 und blendet „Mehr laden“ aus; ein Refresh hält die geladenen Zeilen | UI-Quelltest (`LIST_CAP`) |
| 10 | C-03 | „Gesehen“ wird erst nach dem erfolgreichen Request gesetzt (`seenPending`), `st.mutation` verwirft überholte Refresh-Antworten, die Ansicht „Neu“ filtert nach `seen` | UI-Quelltest (`st.seenPending`, `mutation !== st.mutation`) |
| 11 | B-01 | `syncTubeWatch` in `replaceConfigSnapshot` startet und schließt den Dienst mit dem Desktop-Schalter; `tubeWatchMu` schützt das Feld | `TestTubeWatchFollowsTheDesktopSwitch` |
| 12 | D-06 | `resume()` ist entfernt; das Requeue beim Öffnen erledigt weiterhin der Store | `TestTubeWatchStoreRequeueStale` (Requeue im Store) |
| 13 | D-09 | `hostGate` hält zwei Sekunden Abstand pro `www.youtube.com`, für Feed und Avatar-Backfill | `TestHostGateSpacesRequestsPerHost` |
| 14 | D-07, D-08 | `Store.CountSummaryAttempt`, `Store.QueueManualSummary` und `Store.InsertChannelCapped` prüfen, schreiben und zählen jeweils in einer Transaktion | `TestStoreCountsAttemptWithTheJob`, `TestTubeWatchWorkerUncountedAttemptStaysQueued`, `TestTubeWatchRequestSummaryCooldown`, `TestChannelCapAddAndImport` |
| 15 | B-02, B-03, B-04 | Die Fähigkeitsliste benutzt die Prädikate der Kette und der Sender; `tubeWatchDecodeBody` lehnt einen Body ab, der kein JSON-Objekt ist | `TestTubeWatchInitAndCapabilities`, `TestTubeWatchSettingsPutRejectsEmptyBody` (um `null`, `[]`, `123` und `"x"` erweitert) |
| 16 | A-02 | Ein wartender `queued`-Auftrag wird vorgezogen (`pullForward`), zählt gegen das manuelle Limit und weckt den Worker; das Agent-Tool meldet `next_run_at` und unterscheidet „pulled forward“ von „already being prepared“ | `TestTubeWatchRequestSummaryCooldown`, `go test ./internal/agent -run TubeWatch` |
| 17 | A-03 | `reseed_generation` plus bedingtes `SaveChannelPoll`; der Poller verwirft einen Poll, der die Neu-Seedung überschreiben würde | `TestPollerKeepsReSeedRequestedDuringThePoll` |
| 18 | A-04 | `Transcript.Duration` wird von der Caption-Quelle und der Sprache-zu-Text-Quelle durchgereicht; `transcriptTooLong` und `transcriptDuration` beachten die bekannte Videolänge | `TestTubeWatchPromptChunksAndMerges` |
| 19 | A-06, A-08 | `delivery_next_at` wird persistiert und in `PendingDeliveries` geprüft; `promptSegmentLines` teilt übergroße Segmentzeilen | `TestStoreDeliveryRetrySurvivesRestart`, `TestTubeWatchPromptSplitsOversizedSegments` |
| 20 | C-02, C-05–C-10 | Read-only sperrt die E-Mail-Felder; ein verlorener Fokus wandert auf das Suchfeld oder den Listencontainer; Import-Gründe sind in allen 16 Locales übersetzt; Du-Form in `de.json`; die Ungesehen-Markierung ist ein Pseudo-Element; die Seitenleiste zeigt das Tageslimit nach dem Speichern; Kanalaktionen melden `aria-busy` und „Kanal aktualisiert.“ | `TestTubeWatchTranslations`, `TestTubeWatchSourceRules` |
| 21 | D-10, A-05, A-07 | `twFresh` benutzt `Service.Now()`; Handbücher, Agentenhandbuch und Referenz sind angeglichen; `finished_at` ist die Basis der 10-Minuten-Sperre | `TestTubeWatchStoreUsesServiceClock`, `TestTubeWatchRequestSummaryCooldown` |
| 22 | C-11, C-12 | `paint()` überspringt unverändertes Markup und hält beide Scrollpositionen; alle offenen Fenster teilen einen Refresh-Timer und eine bedingte Zustandsabfrage | UI-Quelltest (`refreshSubscribers`, `loadSharedState`) |

### 8.1 Angeglichene Dokumentation

- `documentation/tubewatch.md`: Dienst folgt dem Desktop-Schalter, Mindestabstand und Host-Drosselung, Längen-Durchsetzung, Transaktionen, Vorziehen wartender Aufträge, persistierte Zustell-Wiederholung, `next_run_at`, `rate_limited`-Ursachen, `skipped/disabled` ohne Transkriptquelle, WhatsApp- und E-Mail-Grenzen, Importgrenzen.
- `documentation/manuals/de/45-tubewatch.md` und `documentation/manuals/en/45-tubewatch.md`: dieselben Punkte in beiden Sprachen, dazu die geänderte Bedienung (Tastaturmenü, 200er-Kappe, geteilter Refresh, Rückmeldungen) und die Du-Form der Fehlermeldung.
- `prompts/tools_manuals/tubewatch.md`: `rate_limited`-Ursachen und `next_run_at`.
- `documentation/tubewatch/plans/2026-11-29-contract.md`: Stand-Notizen zu Schema v2 und `GET state` mit `ETag`/`304`.
- DOX-Pass: `internal/server/AGENTS.md` (Lebenszyklus, `ETag`, Body-Prüfung, Fähigkeiten), `ui/AGENTS.md` (Tastaturvertrag des Kontextmenüs), `ui/js/desktop/apps/AGENTS.md` (Abschnitt TubeWatch).

### 8.2 Offene Testabdeckungslücken aus Abschnitt 6

- Kein Test für die Transkriptphase unter Zeitdruck (B-05).
- Kein Browser-Test für den Refresh mit mehr als 200 geladenen Einträgen (C-04) und für „Gesehen“ bei fehlgeschlagenem Request (C-03); beide sind nur über Quelltext-Zusicherungen abgedeckt.
- Kein Parallelitätstest für Limit, Cooldown und Kanalobergrenze (D-08, A-01); die Transaktionen sind einzeln getestet, nicht unter Last.
- Handler-Ebene weiterhin ohne Test: `GET avatar/{id}`, der `multipart/form-data`-Importpfad, `PATCH channels` mit unbekannten Feldern, `DELETE` mit ungültiger ID, ungültiger Cursor und ungültiges `limit`.
- Agent-Rollenpfad mit widersprüchlichen Operationsangaben weiterhin ohne Test.

Geschlossen sind die Lücken zu `nextSlot` (D-01), zur Migration über v1 hinaus (D-02), zur Längen-Durchsetzung (D-04), zu Zeitstempeln knapp außerhalb der Dauer (D-05), zur Import-Drosselung (D-09), zur doppelten Zählung (D-07), zum Live-Toggle des Virtuellen Desktops (B-01), zu `PUT settings` mit `null` (B-04), zur Konsistenz zwischen Fähigkeitsanzeige und Kette (B-02, B-03), zur Zustell-Wiederholung über einen Neustart (A-06) und zum Tastaturpfad des Kanalmenüs (C-01).

---

## 9. Nachprüfung und zweite Umsetzungsrunde (28./29. Dezember 2026)

**Auftrag:** „prüfe deine änderungen auf fehler und nebenwirkungen" — Prüfung des Commits `37bbc65eb` (die 22 Positionen aus Abschnitt 8) auf Fehler und Nebenwirkungen; danach „Alles beheben".

**Ergebnis der Prüfung:** 1 Blocker, 3 Majors, 10 Minors. Die Prüfung war lesend. Sie hat unter anderem gezeigt, dass die erste Runde einen bestehenden Browser-Test (`TestDesktopSDKContextMenuDismissBrowser`) nie ausgeführt hatte, den ihre Änderung am geteilten `showContextMenu` brach.

**Ergebnis der Umsetzung:** alle 14 Befunde sind behoben. B-1 war bereits durch den fremden Commit `1ae263be4` behoben; die 13 übrigen sind in dieser Runde umgesetzt.

**Grenzen dieser Runde:** kein Race-Detector (`-race requires cgo` auf diesem Host), kein Betrieb gegen echtes YouTube, keine Last- und Parallelitätstests. M-1 und m-1 waren in der Prüfung nur aus dem Quelltext abgeleitet; beide haben jetzt einen Test, der ohne die Korrektur fehlschlägt.

| Befund | Ort | Umsetzung | Nachweis |
| --- | --- | --- | --- |
| B-1 | `ui/js/desktop/core/menus-and-routing.js:387-477` | Der Fokusklau im geteilten `showContextMenu` brach SDK-Apps. Behoben durch den fremden Commit `1ae263be4` (SDK-Pfad `focusMenu: false`); in dieser Runde nicht geändert | `TestDesktopSDKContextMenuDismissBrowser`, `TestDesktopSDKContextMenuPositionBrowser` |
| M-1 | `internal/tubewatch/worker.go:227-242`, `transcript.go:41-54, 78-97` | Läuft eine Runde der Transkriptkette in die 15-Minuten-Frist, gilt das als vorübergehender Fehler: der Auftrag wird mit `chainMinRetryGap` erneut eingeplant, gezählt über `CaptionTries`, und endet erst ab `workerTranscriptTries = 3` als `failed`/`transcript_failed`. Ein Urteil, das die Kette selbst erreicht hat (Transkript, eigener Wiederholungszeitpunkt), bleibt unberührt | `TestTubeWatchWorkerTranscriptTimeoutRetries` |
| M-2 | `internal/tubewatch/store.go:117-129` | `applyMigration` führt alle Anweisungen einer Migration und `PRAGMA user_version` in einer Transaktion aus; ein Fehler rollt zurück, die Datenbank bleibt auf der alten Version und der nächste Start gelingt | `TestStoreMigrationIsAtomic` |
| M-3 | `internal/server/server.go:793`, `tubewatch_service.go:83-106`, `internal/tubewatch/service.go:95-108` | Start und Stopp laufen nie unter `CfgMu`: `syncTubeWatch` merkt nur den Wunsch (`tubeWatchLife.want`, `gen++`) und stößt `go applyTubeWatchState()` an; die Arbeit läuft unter `tubeWatchLife.apply`, die neueste Anfrage gewinnt. `startTubeWatch(ctx)` registriert die Server-Lifetime einmal, `closeTubeWatch` beendet den Lebenszyklus. Der Telegram-Versand wartet per `select` auf den Kontext | `TestTubeWatchFollowsTheDesktopSwitch`, `TestTubeWatchNewestRequestWinsWithoutBlockingTheCaller` |
| m-1 | `internal/tubewatch/store.go:704-709`, `service.go:418-426` | `QueueManualSummary` zieht einen wartenden Auftrag nur noch vor, wenn die Zeile keine manuelle Anfrage und noch nicht fällig ist; ein zweiter Aufruf zählt nicht erneut | `TestStoreManualSummaryCountsOnce` |
| m-2 | `internal/tubewatch/prompt.go:296-305` | `transcriptDuration` bevorzugt die vom Transkript gemeldete Dauer vor der Schätzung | `TestTubeWatchPromptDurationPrefersReported` |
| m-3 | `internal/tubewatch/prompt.go:478-481` | `promptClipWords` sucht die Wortgrenze in Runes statt in Bytes | `TestTubeWatchPromptClipWordsCountsRunes` |
| m-4 | `internal/server/tubewatch_service.go:159-166`, `tubewatch_handlers.go:218-233` | Eine yt-dlp/Docker-Probe pro Fähigkeitsberechnung, an `twSTTReady` weitergereicht, kein TTL-Cache. Der Kommentar im State-Handler sagt jetzt, dass ein `304` den Body spart, nicht die Arbeit | `TestTubeWatchInitAndCapabilities` |
| m-5 | `internal/server/tubewatch_service.go:164-185`, `tubewatch_pipeline.go:137-160` | Die YepAPI-Fähigkeit benutzt das Prädikat der Kette selbst (`twYepReady`: beide Schalter, Budget, Schlüssel). Telegram und Discord benutzen die Prädikate des Sendepfads, die E-Mail-Konten werden über `newspaperEmailAccountIn` geprüft (Port, Benutzername, Passwort aus Config oder Vault). Der Hinweistext `tubewatch.no_yepapi` sagt in allen 16 Locales, dass YepAPI nicht verfügbar ist, statt „aus"/„off" | `TestTubeWatchInitAndCapabilities`, `TestTubeWatchTranslations` |
| m-6 | `internal/agent/tubewatch_tool.go:348-353` | `tubeWatchNextRunAt` verwirft die Nullzeit und `Unix() <= 0`; beide Zweige melden `next_run_at` nur, wenn der Auftrag eines hat | `TestTubeWatchSummarizeVideoReportsNextRunAtOnlyWhenSet` |
| m-7 | `internal/server/tubewatch_handlers.go:233` | `If-None-Match` wird über alle Header-Zeilen geprüft (`strings.Join(r.Header.Values(...), ",")`) | `TestTubeWatchStateETagAndNotModified` (Fall mit mehreren Header-Zeilen) |
| m-8 | `documentation/tubewatch.md:138` | Die `rate_limited`-Zeile trennt die Fälle: Kanalauflösungen und YouTube-Drosselung → ein paar Minuten; 50 Tages-Zusammenfassungen → nächster lokaler Tag; 10-Minuten-Sperre → abwarten. Ebenso im Agentenhandbuch und in beiden Handbüchern | Doku-Abgleich |
| m-9 | `ui/js/desktop/apps/tubewatch.js:63-83, 200-213, 256-275` | `invalidateSharedState()` (Generationszähler, `etag = ''`, laufende Anfrage verworfen) nach jeder erfolgreichen Mutation; `loadSharedState` meldet veraltete Antworten als `stale`, `refresh()` lädt erneut | `TestTubeWatchSourceRules`, Bundle `--check` |
| m-10 | `ui/js/desktop/core/menus-and-routing.js:449-477`, `window-interactions-runtime.js:971-986` | Fokussierende Menüs registrieren Keydown und Pointerdown am `document` (Capture, Guard `state.contextMenu === menu`); `closeContextMenu()` entfernt beide mit demselben Capture-Flag und gibt den Fokus über `restoreContextMenuFocus` an den Auslöser zurück — außer ein Pointer-Druck außerhalb des Menüs hat es geschlossen, dann gehört der Fokus dem Zeiger | `TestDesktopTubeWatchContextMenuKeyboardBrowser`, `TestDesktopSDKContextMenuDismissBrowser`, `TestDesktopShellMenuDismissBrowser` |

### 9.1 Angeglichene Dokumentation und DOX

- `documentation/tubewatch.md`: YepAPI-Hinweis und -Voraussetzungen (beide Schalter, Schlüssel im Vault, Budget), `next_run_at` „when the job has one", `rate_limited` nach Ursache getrennt.
- `documentation/manuals/de/45-tubewatch.md` und `documentation/manuals/en/45-tubewatch.md`: dieselben Punkte, dazu der wörtliche Hinweistext des Fensters („YepAPI ist nicht verfügbar …").
- `prompts/tools_manuals/tubewatch.md`: `next_run_at` und `rate_limited`.
- DOX-Pass: `internal/server/AGENTS.md` (Lebenszyklus außerhalb von `CfgMu`, `If-None-Match` über alle Zeilen, Fähigkeitsprädikate mit `twYepReady` und `newspaperEmailAccountIn`), `ui/AGENTS.md` (Tastatur- und Fokusvertrag des Kontextmenüs), `ui/js/desktop/apps/AGENTS.md` (`invalidateSharedState()`).
- `internal/agent/AGENTS.md` bleibt unverändert: die Datei führt TubeWatch nicht; der Vertrag des Werkzeugs steht im Agentenhandbuch und in diesem Audit.

### 9.2 Verifikation dieser Runde

- `gofmt -l` ohne Ausgabe für alle geänderten Go-Dateien; `go vet ./internal/tubewatch ./internal/server ./internal/agent` sauber.
- `go test ./internal/tubewatch`, `go test ./internal/server -run TubeWatch`, `go test ./internal/server -run Newspaper`, `go test ./internal/agent -run TubeWatch`: grün.
- Browser-Tests mit `AURAGO_RUN_BROWSER_SMOKE=1`: `TestDesktopTubeWatchContextMenuKeyboardBrowser`, `TestDesktopSDKContextMenuDismissBrowser`, `TestDesktopSDKContextMenuPositionBrowser`, `TestDesktopShellMenuDismissBrowser`, `TestDesktopIconShortcutsStayOnDesktopBrowser`, `TestDesktopTubeWatchBrowser`: grün.
- `node --check ui/js/desktop/apps/tubewatch.js` ohne Fehler; Bundle neu gebaut, `node scripts/build-ui-bundles.js --check` ohne Abweichung.
- Alle 16 Locale-Dateien parsen; `TestTubeWatchSourceRules`, `TestTubeWatchTranslations` und `TestTubeWatchWiring` grün.

### 9.3 Offen

- Kein Race-Detector (`-race requires cgo`).
- Kein Betrieb gegen echtes YouTube; die 429- und Drosselungsannahmen bleiben ungetestet.
- Keine Last- oder Parallelitätstests; die neue Lebenszyklus-Sperre ist über Reihenfolge und Ergebnis belegt, nicht unter Last.
- Der E-Mail-Abgleich aus m-5 betrifft die Kontoauswahl im Einstellungsdialog; der Versandweg selbst ist unverändert.