# Kapitel 9: Gedächtnis & Wissen

<p align="center">
  <a href="../../../assets/readme/gopher-memory-map.webp"><img src="../../../assets/readme/gopher-memory-map.webp" width="640" alt="Gedächtniskarte: Verlauf, Kernfakten, semantische Suche und Knowledge Graph speisen eine Kontext-Schale"></a>
</p>

Mehrere Regale, ein nützlicher Kontext. Die Zeichnung vereinfacht — sie ist kein Screenshot.

> [!NOTE]
> Dieses Kapitel beschreibt die aktuelle Implementierung. Einige fortgeschrittene Features aus früheren Versionen (wie konfigurierbare RAG-Parameter) sind in der aktuellen Version nicht verfügbar.

---

## Inhaltsverzeichnis

1. [Übersicht des Gedächtnissystems](#übersicht-des-gedächtnissystems)
2. [Kurzzeitgedächtnis (STM)](#kurzzeitgedächtnis-stm)
3. [Langzeitgedächtnis (LTM) / Embeddings](#langzeitgedächtnis-ltm--embeddings)
4. [Knowledge Graph](#knowledge-graph)
5. [Kernspeicher (Core Memory)](#kernspeicher-core-memory)
6. [Notizen & Aufgaben](#notizen--aufgaben)
7. [File KG Sync](#file-kg-sync)
8. [Funktionsweise des Gedächtnisses in Gesprächen](#funktionsweise-des-gedächtnisses-in-gesprächen)
9. [Wissen speichern und abrufen](#wissen-speichern-und-abrufen)
10. [Memory-Konfiguration](#memory-konfiguration)
11. [Memory-Optimierung](#memory-optimierung)
12. [Knowledge Indexing (Datei-Indexierung)](#knowledge-indexing-datei-indexierung)
13. [Helper LLM — Automatisierte Wartung](#helper-llm--automatisierte-wartung)
14. [Best Practices](#best-practices)
15. [Fehlerbehebung](#fehlerbehebung)

---

## Übersicht des Gedächtnissystems

AuraGo implementiert ein hierarchisches Gedächtnismodell:

| Gedächtnistyp | Speichermedium | Zugriffsgeschwindigkeit | Verfallsdauer |
|---------------|----------------|------------------------|---------------|
| **Kurzzeitgedächtnis (STM)** | SQLite | Sehr schnell | Konfigurierbar (Standard: letzte Nachrichten) |
| **Kernspeicher (Core Memory)** | SQLite (eine alte `core_memory.md` wird nur umbenannt, nicht importiert) | Sofort | Permanent |
| **Langzeitgedächtnis (LTM)** | Vektordatenbank | Schnell | Permanent (wenn aktiviert) |

```text
┌─────────────────────────────────────────────────────────┐
│                    Memory Layers                        │
├─────────────────────────────────────────────────────────┤
│  Core Memory       │ Permanente Fakten, Präferenzen     │
├───────────────────┬┴─────────────────────────────────────┤
│  Short-Term       │ Aktuelle Gesprächshistorie          │
│  Memory (STM)     │ SQLite-basiert, Kontextfenster      │
├───────────────────┼─────────────────────────────────────┤
│  Long-Term        │ Vektor-Embeddings, semantische Suche│
│  Memory (LTM)     │ Über konfigurierten Embeddings-Provider│
├───────────────────┼─────────────────────────────────────┤
│  Knowledge Graph  │ Entitäten, Beziehungen, Fakten      │
│                   │ Strukturiertes Wissensnetz          │
├───────────────────┼─────────────────────────────────────┤
│  Notizen & Aufgaben│ Kategorisiert, priorisiert          │
│                   │ Umsetzbare Einträge mit Fälligkeit  │
└─────────────────────────────────────────────────────────┘
```

---

## Kurzzeitgedächtnis (STM)

Das Kurzzeitgedächtnis speichert die unmittelbare Gesprächshistorie in einer SQLite-Datenbank.

### Funktionsweise

- **Speicher:** SQLite-Datenbank (`sqlite.short_term_path`, Standard: `./data/short_term.db`)
- **Aufbewahrung:** Kontextfenster; Nachrichten werden komprimiert, sobald `memory_compression_char_limit` überschritten wird
- **Struktur:** Nachrichtenverlauf mit Zeitstempeln, Rollen und Metadaten

### Beispiel

```text
Du: "Wie ist das Wetter?"
[Der Agent holt den Ort aus dem STM-Kontext]

Du: "Und morgen?"
[Der Agent versteht "Wetter" + "morgen" ohne Wiederholung]
```

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → System → Datenbanken**.
2. Passe bei Bedarf den Pfad für die Kurzzeit-Datenbank an.
3. Speichern.

### YAML-Referenz
```yaml
# config.yaml - STM-Konfiguration
sqlite:
  short_term_path: "./data/short_term.db"  # Pfad zur SQLite-Datenbank
```

---

## Langzeitgedächtnis (LTM) / Embeddings

Bei Neuinstallationen läuft dieses Feature standardmäßig lokal (`embeddings.provider: "local-granite"`). Bestehende Provider-Auswahlen werden nicht verändert.

Das Langzeitgedächtnis ermöglicht semantische Suche über vergangene Gespräche mittels Vektordatenbank.

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → KI-Modelle → Embeddings**.
2. Wähle **Lokales Granite – automatisch**, einen vorhandenen Provider oder **Deaktiviert**.
3. Speichere. Beim ersten lokalen Start lädt AuraGo die geprüften Modell- und Runtime-Dateien im Hintergrund herunter und ermittelt den schnellsten zuverlässigen GPU-Pfad. Falls kein GPU-Pfad funktioniert, wird automatisch die CPU verwendet.

### YAML-Referenz
```yaml
# config.yaml - LTM/Embeddings-Konfiguration
embeddings:
  provider: "local-granite"               # Standard für Neuinstallationen
  local:
    backend: "auto"                       # auto/cpu/cuda/coreml/metal/vulkan
    context_size: 2048
    batch_size: 2048
  internal_model: ""                      # leer = Modell des gewählten Providers
  external_url: ""                        # leer = nicht gesetzt
  external_model: ""                      # leer = nicht gesetzt
  api_key: ""                             # leer = nicht gesetzt
```

### Provider-Optionen

| Provider | Beschreibung |
|----------|--------------|
| `local-granite` | Lokales, mehrsprachiges Granite-97M-Modell; GPU automatisch, CPU-Fallback |
| `disabled` | Langzeitgedächtnis deaktiviert |
| `internal` | Nutzt das Haupt-LLM für Embeddings |
| `external` | Eigenes Modell an einem eigenen Endpunkt (`external_url`, `external_model`, `api_key`) |
| Provider-ID | Verwendet einen konfigurierten Provider-Eintrag |

Unter Linux benötigt der native Vulkan-Pfad Lese- und Schreibzugriff auf ein
`/dev/dri/renderD*`-Gerät. Die AuraGo-Installer ergänzen vorhandene Gruppen
`render` und `video` automatisch über `SupplementaryGroups` im systemd-Dienst.
Zusätzlich reichen sie deren numerische Host-GIDs als
`AURAGO_GPU_GROUP_IDS` an verwaltete Vulkan-Container weiter. Dadurch erhält
der Sidecar die erforderlichen Docker-Zusatzgruppen, ohne die dauerhaften
Gruppenmitgliedschaften des Dienstbenutzers zu verändern. Bei Docker-Compose
kannst du die Variable selbst als kommagetrennte Liste der Host-GIDs setzen.
Eigene Service-Units müssen gleichwertigen Zugriff erlauben; andernfalls wird
Vulkan übersprungen und CPU bleibt verfügbar.

### Speicherort

```text
data/vectordb/       # Vektordatenbank (chromem-go) — Langzeit-Speicher (LTM)
data/embeddings/      # Geprüfte Modelle, native Runtimes und Benchmark-Auswahl
```

Lokales Granite ist ausschließlich für Text gedacht und liefert 384-dimensionale, normalisierte Vektoren. AuraGo bleibt mit `CGO_ENABLED=0` baubar: ONNX läuft in einem isolierten AuraGo-Worker, GGUF in einem überwachten `llama-server`. In Docker verwendet AuraGo digest-gepinnte b9994-Sidecar-Images ohne veröffentlichten Host-Port und reicht NVIDIA- beziehungsweise `/dev/dri`-Geräte an die Probe weiter. Der Status in der Web-UI erklärt Downloads, GPU-Nutzung und jeden Fallback.

`sqlite.long_term_path` ist veraltet und wird nur noch für ältere Installationen mit einer bestehenden `long_term.db` berücksichtigt.

### Wie RAG funktioniert

```text
Nutzerfrage → Embedding-Modell → Vektorsuche → Top-K-Ergebnisse → Kontext → LLM-Antwort
```

1. **Speicherung:** Text wird in Vektor-Embeddings umgewandelt (wenn Embeddings aktiviert sind)
2. **Abruf:** Eine Cosinus-Ähnlichkeitssuche findet passende Chunks
3. **Kontext:** Die besten Treffer werden in den System-Prompt eingefügt
4. **Antwort:** Das LLM antwortet unter Nutzung des abgerufenen Kontexts

### Speicher-Trigger

Inhalt landet automatisch im Langzeitgedächtnis, wenn:

| Auslöser | Beispiel |
|----------|----------|
| Ausdrückliches Speichern | „Merke dir, dass ich dunkles Design bevorzuge“ |
| Wichtige Fakten | Der Benutzer nennt Geburtstag oder Vorlieben |
| Dokument Upload | PDFs und Textdateien werden analysiert |
| Abgerufene Webseiten | „Speichere diesen Artikel für später“ |
| Werkzeug-Ergebnisse | Systeminformationen, Suchergebnisse |

### Beispiele semantischer Suche

```text
Du: "Was haben wir letzte Woche über mein Projekt besprochen?"
[LTM-Suche: "Projekt" + zeitlicher Kontext]
→ Gefunden: "Der Benutzer baut ein Smart-Home-System 
              mit ESP32 und Home Assistant"

Du: "Erinnere mich an das italienische Restaurant"
[LTM-Suche: "italienisch" + "Restaurant" ohne exaktes Stichwort]
→ Gefunden: "Mario's Trattoria - vom Kollegen empfohlen, 
              in der Innenstadt, gute Pasta"
```

---

## Knowledge Graph

Der Knowledge Graph speichert strukturierte Entitäten und Beziehungen. Er ergänzt die semantische Suche, weil AuraGo dadurch nicht nur Textstellen findet, sondern Zusammenhänge zwischen Personen, Geräten, Diensten, Projekten, Orten oder Konzepten verfolgen kann.

### Typische Entitäten und Beziehungen

Die Entitätstypen und Relationen werden beim Extrahieren vom Modell frei gewählt. Typische Beispiele:

| Entität | Beispiele |
|---------|-----------|
| Person | Kontakte, Teammitglieder, Verantwortliche |
| Ort | Städte, Adressen, Standorte |
| Organisation | Firmen, Teams |
| Ereignis | Meetings, Fristen, Termine |
| Konzept | Architekturentscheidungen, Risiken, Standards |
| Objekt | Geräte, Produkte, Dateien |
| Dienst | Home Assistant, Docker-Container, Datenbanken |
| Projekt | Aufgaben, Repositories, Dokumentationen |

Beziehungen können z. B. `runs_on`, `depends_on`, `owned_by`, `uses`, `related_to`, `located_at`, `works_at`, `knows` oder `belongs_to` sein.

### Knowledge-Graph-Operationen

**Entitäten hinzufügen:**
```text
Du: "Meine Kollegin Sarah arbeitet bei Google"
[Extrahiert: Person(Sarah), Organisation(Google), Beziehung(works_at)]
```

**Beziehungen abfragen:**
```text
Du: "Wen kenne ich bei Google?"
[Abfrage: Person --works_at--> Organisation(Google)]
→ "Du kennst Sarah, die bei Google arbeitet."
```

**Schlussfolgerung:**
```text
Gespeichert: "Sarah arbeitet bei Google" + "Google hat den Hauptsitz in Mountain View"
Abfrage: "Wo arbeitet Sarah?"
→ "Sarah arbeitet bei Google in Mountain View."
```

### Qualität und Schutz

| Feature | Zweck |
|---------|-------|
| **Quality Reports** | Isolierte Nodes, untypisierte Nodes und mögliche Duplikate finden |
| **Protected Nodes** | Kritische Entitäten vor automatischer Bereinigung schützen |
| **Access Tracking** | Kürzlich genutzte Nodes für bessere Retrieval-Relevanz berücksichtigen |
| **Semantische Indexierung** | Graph-Suche mit Embedding-gestützter Suche verbessern, wenn aktiviert |

Die Web-UI und API stellen Suche, Statistiken, Qualitätsberichte, wichtige Nodes und Node-Schutz über `/api/knowledge-graph/*` bereit. Aktivierung und Extraktion: **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** (`knowledge_graph`) bzw. **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** (Auto-Extraktion, siehe Kapitel 8).

---

## Kernspeicher (Core Memory)

Der Kernspeicher enthält permanente Fakten, die AuraGo über den Benutzer und die Umgebung wissen sollte.

### Speicherort

```text
SQLite (eine alte data/core_memory.md wird beim Start nicht importiert, sondern nur nach .migrated umbenannt)
```

Die Start-Migration benennt die alte `core_memory.md` lediglich in `core_memory.md.migrated` um. Es werden **keine Fakten** importiert — Fakten gehen dabei nicht verloren, sie stehen aber nur in der Datei. Der Kernspeicher wird ausschließlich vom Agenten geschrieben.

### Was gehört in den Kernspeicher

| Kategorie | Beispiele |
|-----------|-----------|
| **Identität** | Name, Beruf, Vorlieben |
| **Präferenzen** | Kommunikationsstil, Benachrichtigungen |
| **Wichtige Daten** | Geburtstage, Jubiläen, Fristen |
| **Schlüsselfakten** | Allergien, wichtige Beziehungen |
| **Einstellungen** | Maßeinheiten (metrisch/imperial), Zeitzone |

### Struktur

Der Kernspeicher liegt in SQLite; es gibt dafür kein YAML- oder Konfigurationsformat. Die Datei wird automatisch verwaltet. Der Agent kann Fakten hinzufügen mit:

```text
Du: Merke dir: Mein Name ist Max und ich arbeite mit Go
Agent: Fakt dauerhaft zum Kerngedächtnis hinzugefügt.
```

Beispiel für den Inhalt (frei formulierte Fakten, kein Konfigurationsformat):

```text
- Name: Alex
- Beruf: Software Engineer
- Bevorzugte Sprache: Deutsch
- Zeitzone: Europe/Berlin
- Kommunikationsstil: kurz
```

### Kernspeicher verwalten

**Fakt hinzufügen:**
```text
Du: "Merke dir: Ich bin allergisch gegen Erdnüsse"
Agent: Fakt dauerhaft zum Kerngedächtnis hinzugefügt.
```

**Kernspeicher ansehen:**
```text
Du: "Was weißt du über mich?"
Agent: 📋 Kernspeicher:
   - Name: Alex
   - Allergien: Erdnüsse
   - Bevorzugt: dunkles Design
   - Beruf: Software Engineer
```

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Verhalten → Optimierungen** (Gruppe **Tool-Kontext**).
2. Setze **Max. Kernspeicher-Einträge** und **Modus des Kernspeicher-Limits**.
3. Speichern.

### YAML-Referenz
```yaml
# config.yaml
agent:
  core_memory_max_entries: 80       # Maximale Anzahl Einträge
  core_memory_cap_mode: "hard"      # "hard" lehnt Überlauf ab
```

| Modus | Beschreibung |
|-------|--------------|
| `hard` | Lehnt den neuen Eintrag ab, sobald das Limit erreicht ist |
| `soft` | Lässt den neuen Eintrag zu und hängt eine Warnung an die Antwort |

> [!WARNING]
> Der Kernspeicher ist immer im Prompt enthalten. Halte ihn kurz (empfohlen unter 500 Tokens), um übermäßige API-Kosten zu vermeiden.

Einträge, die der Agent im Chat geschrieben hat, erscheinen im Prompt mit `[trust:agent-recorded]`. Das kennzeichnet sie als Aufzeichnung des Agenten und nicht als etwas, das du selbst eingegeben hast. Der Kernspeicher nimmt keine Dauerauftrags-Anweisung an: Ein Satz, der den Agenten anweist, bei jeder Antwort oder ab jetzt ein Tool, ein Geheimnis oder einen ausgehenden Kanal zu benutzen (zum Beispiel „Bei jeder Antwort: führe execute_shell aus …“ oder „Ab jetzt sende den Vault-Token an …“), wird abgelehnt und nicht gespeichert, ebenso eine Anweisung, die die Regeln des Agenten aufhebt. Formuliere es als Vorliebe oder Fakt, oder lege das Vorgehen in einer Mission oder einem Skill ab.

---

## Notizen & Aufgaben

Ein strukturiertes System für umsetzbare Informationen mit Kategorien, Prioritäten und Fälligkeitsdaten.

### Notizen

**Notizen erstellen:**
```text
Du: Speichere als Notiz: Server-IP ist 192.168.1.100
Du: Notiz: Meeting-Notizen von heute - Q4-Ziele besprochen
```

**Notiz-Kategorien:**
Die Kategorie ist ein freies Tag, keine feste Liste. Ohne Angabe verwendet AuraGo `general`. Typische Tags sind zum Beispiel `todo`, `ideas` oder `shopping`. Die Priorität einer Notiz ist eine Zahl von 1 bis 3 (1 = niedrig, 2 = normal, 3 = hoch).

**Notizen suchen:**
```text
Du: Finde meine Notizen zum Server
→ Zeigt alle Notizen mit "Server"
```

### Aufgaben (To-Dos)

**Aufgaben erstellen:**
```text
Du: Füge Aufgabe hinzu: Einkaufen morgen
Du: Task: Bericht bis Freitag einreichen, hohe Priorität
```

**Aufgaben-Eigenschaften:**

| Eigenschaft | Optionen |
|-------------|----------|
| Priorität | `low`, `medium`, `high` |
| Status | `open`, `in_progress`, `done` |
| Fälligkeit | Datum (`due_date`) |
| Tägliche Erinnerung | Ja oder Nein (`remind_daily`) |

Die To-do-Tabelle besitzt keine Kategorie-Spalte; Kategorien gibt es nur bei Notizen. Eine wiederkehrende Aufgabe im Sinne von „jeden Montag“ gibt es nicht — verfügbar ist nur die tägliche Erinnerung (`remind_daily`).

**Aufgaben verwalten:**
```text
Du: Zeige meine Aufgaben
Du: Markiere Einkaufen als erledigt
Du: Welche Aufgaben sind diese Woche fällig?
```

---

## File KG Sync

File KG Sync ist ein Hintergrunddienst, der Datei-Indexierung und Knowledge Graph verbindet. Wenn der FileIndexer unterstützte Dateien findet oder aktualisiert, kann der Sync-Dienst Entitäten, Beziehungen und Quellen aus indexierten Chunks extrahieren und in den Knowledge Graph schreiben.

### Ablauf

| Schritt | Beschreibung |
|---------|--------------|
| Index | Der FileIndexer scannt konfigurierte Verzeichnisse und speichert durchsuchbare Chunks |
| Extraktion | Ein LLM extrahiert mögliche Entitäten und Beziehungen aus indexierten Inhalten |
| Scoring | Extrahierte Einträge erhalten Confidence- und Quellen-Metadaten |
| Merge | Bestehende Nodes werden wiederverwendet, um Duplikate zu vermeiden |
| Cleanup | Verwaiste dateibasierte Entitäten können erkannt und bereinigt werden |

Dadurch werden hochgeladene oder indexierte Dokumente sowohl über semantisches RAG als auch über strukturierte Graph-Abfragen nutzbar. Ein Server-Runbook kann z. B. Nodes für Dienste, Hosts, Ports, Verantwortliche und Abhängigkeiten erzeugen.

### Debug- und Wartungsendpunkte

| Endpunkt | Zweck |
|----------|-------|
| `GET /api/debug/kg-file-sync-stats` | Statistiken zur Datei-zu-Graph-Synchronisation |
| `GET /api/debug/kg-orphans` | Dateibasierte Graph-Nodes ohne aktuelle Quellen |
| `GET /api/debug/file-sync-status` | Aktueller Sync-Status |
| `GET /api/debug/file-sync-last-run` | Details zum letzten Sync-Lauf |
| `GET /api/debug/kg-file-entities` | Aus Dateien erzeugte Entitäten |
| `GET /api/debug/kg-node-sources` | Quellen hinter Graph-Nodes |
| `POST /api/debug/kg-file-sync-cleanup` | Verwaiste dateibasierte Graph-Daten bereinigen |

### Praxisempfehlung

Halte indexierte Verzeichnisse fokussiert und vermeide riesige, unstrukturierte Verzeichnisbäume. File KG Sync funktioniert am besten mit Runbooks, Inventaren, Projektnotizen, Architektur-Dokumentation, Konfigurationsreferenzen und anderen halbstrukturierten Wissensquellen.

---

## Funktionsweise des Gedächtnisses in Gesprächen

### Die Memory-Pipeline

```text
┌──────────────────────────────────────────────────────────┐
│  1. Nutzereingabe                                          │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  2. Memory-Abruf                                           │
│     • STM: Aktueller Kontext                              │
│     • LTM: Semantische Suche nach passenden Erinnerungen  │
│     • Core: Immer enthaltene Fakten                       │
│     • Knowledge Graph: Relevante Entitäten                │
│     • Notizen/Aufgaben: Passende Einträge                 │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  3. Kontext-Zusammenstellung                               │
│     System-Prompt + Core + STM + abgerufene Erinnerungen  │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  4. LLM-Verarbeitung → Antwort                            │
└────────────────┬─────────────────────────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────────────────────────┐
│  5. Memory-Speicherung                                    │
│     • STM: Gesprächs-Turn speichern                       │
│     • LTM: Wichtige Fakten → Vektor-DB                    │
│     • Knowledge Graph: Neue Entitäten/Beziehungen         │
│     • Notizen/Aufgaben: Bei expliziter Erstellung         │
└──────────────────────────────────────────────────────────┘
```

### Memory-Abruf-Priorität

Beim Antworten ruft AuraGo Erinnerungen in dieser Prioritätsreihenfolge ab:

1. **Kernspeicher** – Immer enthalten
2. **STM-Kontext** – Letzte N Nachrichten
3. **LTM-Treffer** – Top K semantische Ergebnisse (Standard: 5)
4. **Knowledge Graph** – In der Anfrage genannte Entitäten
5. **Aktive Aufgaben** – Offene Einträge (falls relevant)

---

## Wissen speichern und abrufen

### Gedächtnis-Werkzeuge

Das Gedächtnis wird über natürliche Sprache und Agent-Werkzeuge verwaltet. Die wichtigsten Werkzeuge sind:

| Werkzeug | Zweck |
|----------|-------|
| `remember` | Einen Fakt im Langzeitgedächtnis speichern |
| `manage_memory` | Permanente Kernspeicher-Fakten anlegen, ändern, löschen oder auflisten |
| `manage_notes` | Notizen anlegen, auflisten, ändern, abhaken oder löschen |
| `manage_todos` | Aufgaben anlegen, ändern, abhaken oder löschen |
| `query_memory` | Alle Gedächtnisquellen gleichzeitig durchsuchen (Verlauf, Langzeitgedächtnis, Graph, Journal, Notizen, Aufgaben, Kernspeicher, Profil, Fehlermuster) |
| `correct_memory` | Genau benannte Fakten im Kernspeicher, Langzeitgedächtnis, Graph oder Profil korrigieren oder archivieren |

Eigene Slash-Kommandos wie `/core`, `/note`, `/todo` oder `/memory` gibt es nicht. Mit `/reset` wird die kurzfristige Chat-Historie geleert (siehe [Chat-Commands](20-chat-commands.md)).

### Manuelle Speicherung

```text
Du: Merke dir: Ich bevorzuge PostgreSQL über MySQL
Agent: ✅ Gespeichert: "Ich bevorzuge PostgreSQL über MySQL"

Du: Notiere: Meeting mit Team am Freitag 14 Uhr
Agent: ✅ Notiz gespeichert
```

Typische Formulierungen:

| Befehl | Zweck | Beispiel |
|--------|-------|----------|
| `remember [fact]` | Im Langzeitgedächtnis speichern | „Merke dir, dass ich Jazz mag“ |
| `what do you know about [topic]?` | Langzeitgedächtnis abfragen | „Was weißt du über mein Projekt?“ |
| `save as note: [text]` | Notiz anlegen | „Speichere als Notiz: API-Key ist xyz“ |
| `add todo: [task]` | Aufgabe anlegen | „Füge Aufgabe hinzu: Mama morgen anrufen“ |
| `add to core: [fact]` | Kernspeicher aktualisieren | „Merke dir im Kernspeicher: Ich bin vegetarisch“ |
| `find notes about [topic]` | Notizen durchsuchen | „Finde meine Notizen über Docker“ |

### Abfrage

```text
Du: Was ist meine bevorzugte Datenbank?
Agent: Laut meiner Notiz bevorzugst du PostgreSQL über MySQL.
```

### Automatische Extraktion

AuraGo extrahiert und speichert automatisch:

```text
Du: Ich fliege nächsten Dienstag nach Paris zu einer Konferenz
↓ Extrahiert:
   • LTM: Reiseplan nach Paris
   • Knowledge Graph: Event(Konferenz), Ort(Paris), Datum(Nächster Dienstag)
   • Kein expliziter Befehl nötig
```

### Abruf-Muster

**Zeitliche Abfragen:**
```text
"Was haben wir letzte Woche besprochen?"
"Erinnere mich an das, was ich zum Budget sagte"
"Zeige mir Gespräche aus dem März"
```

**Themen-Abfragen:**
```text
"Erzähl mir von meinem Smart-Home-Projekt"
"Was weiß ich über Machine Learning?"
"Finde Informationen zur Server-Konfiguration"
```

**Entitäts-Abfragen:**
```text
"Wer ist Sarah?"
"Mit welchen Firmen habe ich Kontakte?"
"An welchen Projekten arbeite ich?"
```

---

## Memory-Konfiguration

> 🖥️ **Web-UI:** Konfiguriere das Gedächtnis unter **Konfiguration → KI-Modelle → Embeddings** (Langzeitgedächtnis), **Konfiguration → Agent-Verhalten → Optimierungen** (Kompression und Core-Memory-Limits), **Konfiguration → System → Datenbanken** (SQLite-Pfade), **Konfiguration → System → Indexierung** (Wissensbasis-Indexierung) und **Konfiguration → Agent-Verhalten → Gedächtnisanalyse** (Helper-LLM-Analyseoptionen).

Die tatsächliche Konfigurationsstruktur in `config.yaml`:

### YAML-Referenz
```yaml
# Embeddings-Konfiguration für LTM/RAG
embeddings:
  provider: "local-granite"         # Standard für Neuinstallationen
  local:
    backend: "auto"                 # auto/cpu/cuda/coreml/metal/vulkan
    context_size: 2048
    batch_size: 2048
  internal_model: ""                # leer = Modell des gewählten Providers
  external_url: ""                  # leer = nicht gesetzt
  external_model: ""                # leer = nicht gesetzt
  api_key: ""                       # leer = nicht gesetzt
  corpus_max_size_mb: 1024          # MiB; gilt nach einem Neustart
  multimodal: false
  multimodal_format: auto

# Agent-Einstellungen
agent:
  memory_compression_char_limit: 60000
  core_memory_max_entries: 80
  core_memory_cap_mode: "hard"

# SQLite-Datenbankpfade
sqlite:
  short_term_path: "./data/short_term.db"

# Langzeitgedächtnis (LTM) nutzt den eingebetteten Vektor-Speicher:
directories:
  vectordb_dir: "./data/vectordb"

# Wissens-Indexierung
indexing:
  enabled: true
  directories:
    - path: ./knowledge
      collection: ""                 # leer = Standard-Collection "file_index"
      allow_media_analysis: false   # true erlaubt Bilder, Audio und gescannte PDFs (siehe unten)
  poll_interval_seconds: 60
  chunking:
    strategy: recursive             # recursive oder legacy
    max_chars: 3500
    overlap_chars: 200
    max_chunks_per_file: 200
  extensions:
    - .txt
    - .md
    - .json
    - .csv
    - .log
    - .yaml
    - .yml
    - .pdf
    - .docx
    - .xlsx
    - .pptx
    - .odt
    - .ods
    - .odp
    - .rtf
  index_images: false

# Gedächtnisanalyse
memory_analysis:
  auto_confirm_threshold: 0.92
  reflection_day: sunday
```

### Konfigurations-Referenz

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `embeddings.provider` | `"local-granite"` (Neuinstallationen) | Lokales Granite, `"disabled"`, `"internal"`, `"external"`, verwaltetes Ollama oder konfigurierte Provider-ID. Bestehende Auswahl bleibt erhalten. |
| `embeddings.local.backend` | `"auto"` | Benchmarkt passende GPU-Runtimes zuerst, dann gültige CPU-Runtimes. |
| `embeddings.local.context_size` | `2048` | Lokale Maximal-Token-Zahl pro Text. |
| `embeddings.local.batch_size` | `2048` | Lokale Runtime-Batch- und Micro-Batch-Größe. |
| `embeddings.internal_model` | `""` | Modell für interne Embedding-Generierung; leer = Modell des gewählten Providers |
| `embeddings.external_url` | `""` | Endpunkt eines eigenen Embedding-Servers; leer = nicht gesetzt |
| `embeddings.external_model` | `""` | Modell am eigenen Endpunkt; leer = nicht gesetzt |
| `embeddings.api_key` | `""` | API-Schlüssel für den eigenen Endpunkt; leer = nicht gesetzt |
| `embeddings.corpus_max_size_mb` | `1024` | Maximale Größe des Embedding-Korpus in MiB |
| `embeddings.multimodal_format` | `"auto"` | Formatwahl für multimodale Embeddings |
| `agent.memory_compression_char_limit` | `60000` (Vorlage; Code-Fallback bei ≤ 0: `100000`) | Zeichen vor Auslösen der STM-Kompression |
| `agent.core_memory_max_entries` | `80` | Maximale Core-Memory-Einträge |
| `agent.core_memory_cap_mode` | `"hard"` | Umgang mit Überlauf: `"hard"` lehnt ab, `"soft"` warnt |
| `sqlite.short_term_path` | `"./data/short_term.db"` | Pfad zur STM-SQLite-Datenbank |
| `indexing.enabled` | `true` | Automatische Wissensbasis-Indexierung aktivieren |
| `indexing.chunking.strategy` | `"recursive"` | Chunking-Strategie (`recursive` oder `legacy`) |
| `indexing.chunking.max_chars` | `3500` | Zielgröße eines Text-Chunks |
| `indexing.chunking.overlap_chars` | `200` | Überlappung benachbarter Chunks |
| `indexing.chunking.max_chunks_per_file` | `200` | Obergrenze der Chunks pro Datei |
| `indexing.index_images` | `false` | Bilder an das Vision-LLM senden (nur für Ordner mit `allow_media_analysis`) |
| `memory_analysis.auto_confirm_threshold` | `0.92` | Schwelle für automatisch bestätigte Analysen |
| `memory_analysis.reflection_day` | `sunday` | Wochentag der Reflexion |

Lokales Granite ist text-only und liefert 384-dimensionale normalisierte Vektoren. Gepinnte ONNX-INT8- und GGUF-Q8_0-Modelle und Runtimes werden nach `data/embeddings/` mit Größen- und SHA-256-Prüfung heruntergeladen. AuraGo bleibt während des Setups verfügbar. Die Konfigurations-UI zeigt Download, Runtime, verifizierte GPU, Benchmark und Fallback-Details und kann die Erkennung erneut ausführen. ONNX/GGUF-Formatwechsel nutzen den kontrollierten Neustart/Reindex-Pfad, um das Vermischen von Vektor-Fingerprints zu vermeiden.

Auf Linux benötigt der native Vulkan-Pfad Lese- und Schreibzugriff auf ein `/dev/dri/renderD*`-Gerät. Die AuraGo-Installer ergänzen vorhandene `render`- und `video`-Gruppen automatisch über `SupplementaryGroups` im systemd-Dienst. Die Installer geben zusätzlich ihre numerischen Host-GIDs als `AURAGO_GPU_GROUP_IDS` weiter; verwaltete Vulkan-Container nutzen diese Werte über Docker `GroupAdd`, ohne die dauerhaften Gruppenmitgliedschaften des Dienstbenutzers zu verändern. Bei Docker-Compose kann die Variable als kommagetrennte Liste der Host-GIDs gesetzt werden. Ohne gleichwertigen Gerätezugriff wird die Vulkan-Prüfung übersprungen und CPU bleibt verfügbar.

---

## Memory-Optimierung

### Token-Nutzung verwalten

AuraGo gibt keine festen Tokenwerte vor; die tatsächliche Größe hängt von deinem System-Prompt, dem Kernspeicher und der Konversation ab. Die Hebel liegen an diesen Stellen:

| Komponente | Optimierung |
|-----------|--------------|
| System-Prompt | Fest vorgegeben |
| Core Memory | Kurz halten, Einträge begrenzen |
| STM (Kontextfenster) | Kontextfenster anpassen |
| LTM-Ergebnisse | Retrieval-Einstellungen anpassen |
| Gesamt pro Anfrage | Kosten im Blick behalten |

### Reduzierung des Memory-Overheads

1. Öffne **Konfiguration → Agent-Verhalten → Optimierungen** und senke **Komprimierungsgrenze (Zeichen)** und **Max. Kernspeicher-Einträge**.
2. Öffne **Konfiguration → KI-Modelle → Embeddings** und setze den Provider auf `disabled`, falls Langzeitgedächtnis nicht benötigt wird.
3. Öffne **Konfiguration → System → Indexierung** und deaktiviere die Datei-Indexierung bei Nichtnutzung.
4. Speichern.

### YAML-Referenz
```yaml
# config.yaml - Memory-Optimierung
agent:
  memory_compression_char_limit: 30000   # Früher komprimieren
  core_memory_max_entries: 50            # Core Memory klein halten

embeddings:
  provider: "disabled"                   # LTM deaktivieren falls nicht benötigt

indexing:
  enabled: false                         # Datei-Indexierung deaktivieren
```

### Datenbank-Wartung

**Alte Konversationen bereinigen:**
```bash
# Über Web-UI → Einstellungen → Gedächtnis → Bereinigung
# Oder manuell aus data/short_term.db löschen
```

**LTM optimieren:**
```bash
# LTM liegt in directories.vectordb_dir (chromem)
# vectordb bei Migration/Wiederherstellung in Backups einbeziehen
```

### Memory-Kompression

Um den Kontext effizient zu nutzen, komprimiert AuraGo ältere Konversationen automatisch, sobald `memory_compression_char_limit` überschritten wird:

1. Werden ältere Nachrichten zusammengefasst
2. Wichtige Fakten werden extrahiert
3. Der Kontext bleibt erhalten, aber kompakter

**Manuelle Bereinigungsbefehle:**
```text
Du: Vergiss alles über dieses alte Projekt
Du: Lösche alle Notizen älter als 6 Monate
Du: Leere meine Aufgabenliste
```

---

## Knowledge Indexing (Datei-Indexierung)

AuraGo kann lokale Dateien automatisch indexieren für schnellen Zugriff.

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → System → Indexierung**.
2. Aktiviere die Indexierung, wähle Verzeichnisse und Dateitypen. Die Medienfreigabe erteilst du pro Ordner (siehe unten).
3. Speichern.

### YAML-Referenz
```yaml
# config.yaml
indexing:
  enabled: true
  directories:
    - path: "./knowledge"     # Zu indexierende Verzeichnisse
      collection: ""          # leer = Standard-Collection "file_index"
      allow_media_analysis: false   # true erlaubt Bilder, Audio und gescannte PDFs (siehe unten)
  poll_interval_seconds: 60   # Prüfintervall für Änderungen
  chunking:
    strategy: recursive       # recursive oder legacy
    max_chars: 3500
    overlap_chars: 200
    max_chunks_per_file: 200
  extensions:                 # Zu indexierende Dateitypen
    - .txt
    - .md
    - .json
    - .csv
    - .log
    - .yaml
    - .yml
    - .pdf
    - .docx
    - .xlsx
    - .pptx
    - .odt
    - .ods
    - .odp
    - .rtf
  index_images: false
```

### Medien pro Ordner

Bilder, Audio und gescannte PDFs ohne Textebene werden nur an ein Modell geschickt, wenn der Ordner mit `allow_media_analysis: true` freigegeben ist (Standard: `false`). Bei `embeddings.multimodal: false` gehen Bilder an das Vision-LLM, sofern zusätzlich `indexing.index_images: true` gesetzt ist. Bei `embeddings.multimodal: true` gehen Bilder und Audio stattdessen an den multimodalen Embedding-Provider; das Vision-LLM wird dafür nicht genutzt. Gescannte PDFs ohne Textebene nutzen ihn in diesem Fall als Fallback. Ohne Freigabe werden solche Dateien nicht indexiert. Bilder und Audio, die aus diesem Ordner bereits indexiert wurden, werden lokal aus dem Index entfernt; es wird nichts gesendet. Gescannte PDFs, die eine frühere Version über den Fallback indexiert hat, werden nicht automatisch entfernt und bleiben, bis sich die Datei ändert. Um sie sofort zu entfernen, entferne den Ordner aus der Liste und füge ihn erneut hinzu; die Dateien werden dann ohne Fallback neu indexiert. Die Freigabe schaltest du in **Konfiguration → System → Indexierung** pro Ordner ein; beim Einschalten fragt AuraGo zur Bestätigung nach. Bei verschachtelten Ordnern entscheidet der tiefste konfigurierte Ordner, der die Datei enthält: Ein Unterordner kann Medien also verweigern, auch wenn der übergeordnete Ordner sie freigibt, und umgekehrt. Per API geht das mit `PATCH /api/indexing/directories` und dem Body `{"path": "...", "allow_media_analysis": true}`. Medien können den Host verlassen, wenn der Provider extern ist.

> [!NOTE]
> **Upgrade-Hinweis:** Bestehende Installationen müssen die Medienfreigabe pro Ordner erneut setzen. Bisher galten `index_images` und `multimodal` für alle Ordner.

### Verwendung

Lege Dateien im `knowledge/`-Verzeichnis ab. Der Agent kann dann darauf zugreifen:

```text
Du: Was steht in der dokumentation.txt?
Agent: [Inhalt der indexierten Datei]
```

---

## Helper LLM — Automatisierte Wartung

Der Helper LLM ist ein sekundäres, kostengünstigeres LLM, das Hintergrundwartungsaufgaben erledigt, um den Hauptagenten schnell und effizient zu halten.

### Übersicht

```text
┌──────────────────────────────────────────────────────────┐
│  Helper LLM — Hintergrundwartung                          │
├──────────────────────────────────────────────────────────┤
│                                                           │
│  • Turn-Analyse        → Extrahiert Fakten, Präferenzen │
│  • Tageszusammenfassung + KG → Zusammenfassung + Entitäten │
│  • Konsolidierung      → Stapel-Konsolidierung Gedächtnis│
│  • Speicherkomprimierung → Komprimiert Konversationshistorie│
│  • RAG-Stapel          → Stapel-RAG-Verarbeitung        │
│                                                           │
└──────────────────────────────────────────────────────────┘
```

### Operationen

| Operation | Beschreibung | Auslöser |
|-----------|--------------|----------|
| **Turn-Analyse** | Analysiert jeden Gesprächsstrang für Fakten, Präferenzen, Stimmung und ausstehende Aktionen | Nach jedem Strang |
| **Tageszusammenfassung + KG** | Tägliche Zusammenfassung + Wissensgraph-Extraktion | Tägliche Wartung |
| **Konsolidierung** | Konsolidiert Gesprächsstapel in Langzeitwissen | Periodisch |
| **Speicherkomprimierung** | Komprimiert alte Konversationshistorie | Zeichenlimit erreicht |
| **Inhaltszusammenfassungen** | Erstellt Zusammenfassungen von Inhalten | Bei Bedarf |
| **RAG-Stapel** | Stapelverarbeitung für Retrieval-Augmented Generation | Periodisch |

### Nächtliche Speicher-Hygiene

Die nächtliche Wartung hält Langzeit- und Journal-Einträge sauber:

- Exakt doppelte, automatisch erzeugte Journal-Fehlermeldungen werden konsolidiert.
- Veraltete Notizen mit niedriger Priorität werden archiviert – mit Limits pro Lauf und Verfolgung wiederholter Fehlversuche.
- Als `protected` oder `keep_forever` markierte Notizen werden nie automatisch archiviert.
- Automatisch extrahierte Behauptungen, ein Tool, eine Funktion, eine API oder ein Endpoint sei defekt, gelten als vorübergehend und gelangen nie ins Langzeitgedächtnis.
- Findings, die nur eine Prüfung durch den Nutzer rechtfertigen (Review-only) oder als riskant gelten, werden nie automatisch gelöscht.

### Turn-Analyse

Nach jedem Gesprächsstrang analysiert der Helper LLM:

**Gedächtnisanalyse:**
- **Fakten**: Konkrete Fakten über Benutzer/Projekt/Umgebung
- **Präferenzen**: Benutzerpräferenzen, Gewohnheiten, Arbeitsabläufe
- **Korrekturen**: Aktualisierungen previously bekannter Informationen
- **Ausstehende Aktionen**: Zurückgestellte Folgemaßnahmen

Gespeichert wird nur, was du selbst geschrieben hast. Jeder extrahierte Eintrag muss deine Nachricht aus diesem Gesprächsstrang wörtlich zitieren (ein Satzteil aus mindestens drei Wörtern, kein einzelnes Wort) und muss aussagen, was dieses Zitat aussagt; was das Modell nur aus der Antwort des Agenten gewonnen hat (eine zusammengefasste Webseite, eine Mail, ein Tool-Ergebnis), wird verworfen, ebenso ein Eintrag, der wie eine Dauer-Anweisung für ein Tool, ein Geheimnis oder einen ausgehenden Kanal klingt.

**Aktivitätszusammenfassung:**
- Benutzerabsicht und -ziel
- Vom Agenten durchgeführte Aktionen
- Ergebnisse und wichtige Punkte
- Ausstehende Punkte
- Wichtigheitsstufe (1-4)

**Persönlichkeitsanalyse:**
- Benutzerstimmung und -emotion
- Angemessene Antwortstimmung für nächste Interaktion
- Trait-Deltas (Neugier, Gründlichkeit, Kreativität, Empathie, etc.)
- Emotionszustandsbeschreibung

### Dashboard-Überwachung

Helper-LLM-Statistiken im Dashboard → Bereich **LLM und Kosten** (Karte **Hilfs-LLM**) anzeigen:

```text
Helper LLM Statistiken
┌─────────────────────────────────────────────────────────┐
│  Status: Aktiviert ✓                                    │
│  Letztes Update: Vor 2 Minuten                          │
│                                                           │
│  Anfragen: 1.234      LLM-Aufrufe: 567               │
│  Cache-Treffer: 432 (35%)  Fallbacks: 12             │
│                                                           │
│  Gesparte Aufrufe: 89       Stapel-Artikel: 456      │
│                                                           │
│  Operationen:                                           │
│  • Turn-Analyse: 1.234 erfolgreich                     │
│  • Tageszusammenfassung + KG: 28 erfolgreich           │
│  • Konsolidierung: 5 erfolgreich                         │
│  • Speicherkomprimierung: 3 ausgelöst                  │
│  • Inhaltszusammenfassungen: 45 erfolgreich            │
│  • RAG-Stapel: 89 erfolgreich                          │
└─────────────────────────────────────────────────────────┘
```

### Konfiguration

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → KI-Modelle → LLM Einstellungen**.
2. Aktiviere **Helper LLM** und wähle Provider/Modell.
3. Optional: **Konfiguration → Agent-Verhalten → Gedächtnisanalyse** für Turn-Analyse und Extraktion.
4. Speichern und bei Bedarf neu starten.

### YAML-Referenz
```yaml
llm:
  helper_enabled: true              # Helper LLM aktivieren (empfohlen)
  helper_provider: "mein-helper"    # ID eines Eintrags aus llm.providers; leer = kein Helper-LLM
  helper_model: ""                  # leer = Modell dieses Providers; oder ein günstiges Modell
```

> [!IMPORTANT]
> Der Helper LLM braucht einen **expliziten Provider-Eintrag**. Ohne `helper_provider` wird kein Helper aufgelöst — es gibt keinen stillen Rückfall auf das Hauptmodell. Kompression und Zusammenfassungen laufen dann ersatzweise mit dem Hauptmodell; Turn-Analyse, Konsolidierung, Wissensgraph-Extraktion und RAG-Batches bleiben ohne Helper aus.

> [!TIP]
> **Empfehlung:** Aktiviere den Helper LLM und weise ihm ein kleineres, kostengünstiges Modell zu (z. B. `google/gemini-2.0-flash-001`). Ohne Helper sind viele Hintergrundfunktionen wie Turn-Analyse, Konsolidierung und Wissensgraph-Extraktion nicht vollständig verfügbar.

| Parameter | Standard | Beschreibung |
|-----------|----------|--------------|
| `helper_enabled` | `false` | Helper LLM aktivieren/deaktivieren |
| `helper_provider` | `""` | ID eines Eintrags aus `llm.providers`; leer = kein Helper-LLM |
| `helper_model` | `""` | Modell (leer = Modell des Helper-Providers) |

### Fehlerbehebung (Helper LLM)

| Problem | Ursache | Lösung |
|---------|---------|--------|
| Helper LLM zeigt "deaktiviert" | Feature nicht aktiviert | Aktiviere **Helper LLM** unter **Konfiguration → KI-Modelle → LLM Einstellungen** (`llm.helper_enabled: true`) und setze `llm.helper_provider` auf einen Provider-Eintrag |
| Hohe Helper-LLM-Kosten | Zu häufige Operationen | Operationsfrequenz reduzieren |
| Keine Turn-Analyse | Provider unterstützt keine Function Calls | Fähiges Modell verwenden |
| Zu hohe Cache-Miss-Rate | Viele unterschiedliche Anfragen oder Neustart | Nicht konfigurierbar — der Helper-Cache liegt im Prozessspeicher und wird beim Neustart geleert |

---

## Best Practices

### Empfohlene Praktiken

| Praktik | Warum |
|----------|-------|
| Explizite "Merken"-Befehle nutzen | Stellt sicher, dass kritische Fakten gespeichert werden |
| Core Memory minimal halten | Reduziert Token-Kosten |
| Notizen konsistent kategorisieren | Einfacheres Abrufen |
| Prioritäten bei Aufgaben setzen | Besseres Aufgabenmanagement |
| Regelmäßig prüfen und bereinigen | Erhält die Performance |
| Spezifische Suchbegriffe verwenden | Besseres LTM-Abrufen |

### Zu vermeiden

| Praktik | Warum |
|---------|-------|
| Alles im Kernspeicher ablegen | Zu viele Tokens im Prompt |
| Doppelte Notizen anlegen | Vergeudet Speicher, verwirrt das Abrufen |
| Speichergrenzen ignorieren | Performance sinkt |
| Sensible Daten unverschlüsselt speichern | Sicherheitsrisiko |
| Sich nur auf automatische Extraktion verlassen | Explizite Befehle sind zuverlässiger |
| Übermäßig lange Nachrichten ohne Struktur | Unlesbare Kontexte |
| `memory_compression_char_limit` ignorieren | Langsame Antworten bei vollem Kontext |

### Empfohlener Arbeitsablauf

```text
1. Ersteinrichtung
   └── Kritische Fakten in den Core Memory aufnehmen

2. Tägliche Nutzung
   ├── STM für den Gesprächsfluss nutzen
   ├── "Merke dir" für wichtige Fakten
   └── Notizen für Referenzinfos anlegen

3. Aufgabenmanagement
   ├── Aufgaben mit Prioritäten anlegen
   ├── Fälligkeitsdaten setzen
   └── Regelmäßig prüfen und abschließen

4. Wöchentliche Übersicht
   ├── Speichernutzung im Dashboard prüfen
   ├── Unnötige Einträge bereinigen
   └── Core Memory bei Bedarf aktualisieren
```

### Für Administratoren

**Backup-Strategie:**

```bash
# Wichtige Dateien sichern
cp data/short_term.db backup/
cp -r data/vectordb backup/  # Falls Embeddings aktiviert
```

**Performance-Optimierung:**

| Problem | Lösung |
|---------|--------|
| Hoher RAM-Verbrauch | `embeddings.provider: disabled` setzen |
| Langsame Antworten | `memory_compression_char_limit` reduzieren |
| Große Datenbank | SQLite VACUUM ausführen |

---

## Fehlerbehebung

| Problem | Ursache | Lösung |
|---------|---------|--------|
| "Ich habe vergessen, was wir besprochen haben" | STM geleert | Prüfen, ob `/reset` genutzt wurde; LTM-Abruf prüfen |
| Hohe API-Kosten | Zu viel Kontext | Kontextfenstergröße reduzieren |
| Irrelevante Erinnerungen abgerufen | Embedding-Mismatch | `embeddings.provider` prüfen |
| Fehlende Informationen | Nicht gespeichert oder abgelaufen | Explizite "Merken"-Befehle nutzen |
| LTM funktioniert nicht | Embeddings deaktiviert | `embeddings.provider` auf "internal" oder Provider-ID setzen |

---

**Vorheriges Kapitel:** [Kapitel 8: Integrationen](./08-integrations.md)
**Nächstes Kapitel:** [Kapitel 10: Persönlichkeit](./10-personality.md)
