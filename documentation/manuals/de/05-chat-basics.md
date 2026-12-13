# Kapitel 5: Chat-Grundlagen

<p align="center">
  <a href="../images/manual-chat.webp"><img src="../images/manual-chat.webp" width="560" alt="AuraGo-Gopher am Chat-Rechner"></a>
</p>

Sag, was du willst. Nicht, welches Tool er nehmen soll — außer du musst.

## Inhaltsverzeichnis

1. [Grundlagen der Kommunikation](#grundlagen-der-kommunikation)
2. [Nachrichtentypen und Formate](#nachrichtentypen-und-formate)
3. [Datei-Uploads und Verarbeitung](#datei-uploads-und-verarbeitung)
4. [Sichere Secret-Eingabe](#sichere-secret-eingabe)
5. [Bildanalyse](#bildanalyse)
6. [Sprachnachrichten (Telegram)](#sprachnachrichten-telegram)
7. [Chat-Verlauf und Kontext](#chat-verlauf-und-kontext)
8. [Kontext und Memory in Konversationen](#kontext-und-memory-in-konversationen)
9. [Memory-Systeme im Überblick](#memory-systeme-im-überblick)
10. [Best Practices für Prompts](#best-practices-für-prompts)
11. [Beispiel-Konversationen](#beispiel-konversationen)
12. [Fehlerbehebung](#fehlerbehebung)
13. [Kurzreferenz](#kurzreferenz)
14. [Zusammenfassung: Dos and Don'ts](#zusammenfassung-dos-and-donts)
15. [Nächste Schritte](#nächste-schritte)

---

## Grundlagen der Kommunikation

AuraGo versteht natürliche Sprache. Du musst keine speziellen Befehle lernen, um Aufgaben zu erledigen. Schreib einfach, wie du es einem menschlichen Assistenten erklären würdest.

### Sprache und Formulierung

AuraGo erkennt automatisch die Sprache deiner Nachricht und antwortet entsprechend:

```text
Du: Kannst du mir helfen, ein Python-Skript zu schreiben?
Du: Can you help me write a Python script?
Du: Peux-tu m'aider à écrire un script Python?
```

> [!TIP]
> Die Standardsprache des Agents wird unter **Konfiguration → Agent-Verhalten → KI-Agent** → System Language gesetzt (YAML: `agent.system_language`). Du kannst jederzeit die Sprache im Chat wechseln.

### Klare vs. komplexe Anfragen

| Art | Beispiel | Ergebnis |
|-----|----------|----------|
| **Einfach** | „Was ist die Hauptstadt von Frankreich?“ | Direkte Antwort |
| **Strukturiert** | „Liste alle Dateien im Ordner X, filtere nach .txt und zeige die neuesten 5 an“ | Präzise Ausführung |
| **Kontextuell** | „Wie war nochmal der Name des Projekts, über das wir gestern gesprochen haben?“ | Nutzt Memory-System |

### Sei spezifisch

| ❌ Zu vage | ✅ Spezifisch |
|-----------------|---------------|
| „Mach irgendwas mit Dateien“ | „Liste alle PDF-Dateien in /documents und sortiere sie nach Größe“ |
| „Prüfe das System“ | „Zeige CPU-Auslastung und verfügbaren RAM“ |
| „Fixe es“ | „Starte den Docker-Container 'nginx' neu“ |

### Kontext geben

```text
Du: Erstelle ein Backup-Skript
Agent: [Erstellt ein generisches Skript]

Du: Erstelle ein Backup-Skript für meine PostgreSQL-Datenbank,
    das täglich um 2 Uhr läuft und 7 Tage Backups aufbewahrt
Agent: [Erstellt ein spezifisches, zielgerichtetes Skript]
```

### Schrittweise für komplexe Aufgaben

Bei Aufgaben mit mehreren Teilen zerlege sie in Schritte:

```text
Du: Finde zuerst alle Log-Dateien, die größer als 100 MB sind
Agent: 3 Dateien gefunden: /var/log/syslog.1, /var/log/nginx/access.log

Du: Komprimiere sie jetzt und verschiebe sie nach /backup/logs
Agent: Dateien komprimiert und verschoben

Du: Erstelle zum Schluss eine Zusammenfassung der Arbeit
Agent: Zusammenfassung erstellt
```

## Nachrichtentypen und Formate

### Textnachrichten

Die gebräuchlichste Form der Kommunikation. Unterstützt:

- **Normale Texteingabe** – Standard-Konversationen
- **Markdown-Formatierung** – Wird von AuraGo in der Antwort verwendet
- **Code-Blöcke** – Werden mit Syntax-Highlighting dargestellt

```text
Du: Erkläre mir den Unterschied zwischen REST und GraphQL
Agent: 🔍 **REST vs. GraphQL**

REST:
- Mehrere Endpoints (/users, /posts)
- Feste Datenstruktur
- HTTP-Methoden (GET, POST, PUT, DELETE)

GraphQL:
- Einzelner Endpoint
- Flexible Abfragen
- Präzise Datenabfrage
```

```text
Du: Wie ist das Wetter heute?
Du: Erkläre Docker-Container
Du: Schreibe eine Python-Funktion, die Fibonacci-Zahlen berechnet
```

### Code-Blöcke

Teile Code zur Analyse oder Bearbeitung:

```text
Du:
    def calculate_total(items):
        return sum(item['price'] for item in items)

    Kannst du dieser Funktion Fehlerbehandlung hinzufügen?
```

### Strukturierte Daten

Gib Daten als JSON, YAML oder Markdown an:

```text
Du:
    {
      "server": "192.168.1.100",
      "port": 8080,
      "ssl": true
    }

Erzeuge daraus einen curl-Befehl.
```

### Befehle und Parameter

Steuerbefehle für den Chat:

| Befehl | Funktion | Beispiel |
|--------|----------|----------|
| `/help` | Alle verfügbaren Befehle anzeigen | `/help` |
| `/reset` | Chat-Verlauf löschen | `/reset` |
| `/stop` | Laufende Aktion abbrechen | `/stop` |
| `/restart` | AuraGo neu starten | `/restart` |
| `/debug on` | Detaillierte Tool-Ausgaben | `/debug on` |
| `/debug off` | Kompakte Ausgaben (Standard) | `/debug off` |
| `/budget` | Heutige API-Kosten anzeigen | `/budget` |
| `/personality <name>` | Persönlichkeit wechseln | `/personality friend` |
| `/voice` | Sprachausgabe ein-/ausschalten | `/voice` |
| `/warnings` | System-Warnungen anzeigen | `/warnings` |
| `/sudopwd` | Sudo-Passwort im Vault speichern | `/sudopwd <passwort>` |
| `/credits` | OpenRouter Credits anzeigen | `/credits` |
| `/addssh` | SSH-Server zum Inventar hinzufügen | `/addssh host=server1 user=root pass=geheim` |

Operator-Befehle (`/restart`, `/debug`, `/personality`, `/voice`, `/sudopwd`, `/addssh`) ändern Host- oder Prozesszustand. Angenommen werden sie in der Web-Konsole, im Desktop-Chat, in privaten Telegram-Chats, in WhatsApp-Owner-Chats (eigene DMs und der Self-Chat) und in Discord-DMs. Telegram-Gruppen, Discord-Serverkanäle und der geteilte Rocket.Chat-Raum lehnen sie ab; Rocket.Chat nimmt sie mit `rocketchat.allow_operator_commands: true` an.

Für Tool-Aufrufe funktioniert auch ein klarer Parameterstil:

```text
Du: Suche im Web query="Go 1.21 Release-Datum" max_results=5
Du: Erstelle Datei path="config.yml" content="[YAML-Inhalt]"
```

> [!TIP]
> AuraGo ist flexibel. Probiere aus, welcher Stil am besten zu deinem Anwendungsfall passt.

### Mehrzeilige Nachrichten

Nutze `Shift + Enter` für Zeilenumbrüche:

```text
Du: Schreibe eine Funktion, die:
- Eine Liste von Zahlen nimmt
- Die geraden Zahlen filtert
- Das Quadrat davon berechnet

[Shift + Enter]

Und bitte mit Type-Hinweisen.
```

## Datei-Uploads und Verarbeitung

### Unterstützte Dateiformate

| Kategorie | Formate | Verwendung |
|-----------|---------|------------|
| **Text** | .txt, .md, .csv, .json, .yaml | Lesen, Analysieren, Bearbeiten |
| **Dokumente** | .pdf, .docx | Extrahieren, Zusammenfassen |
| **Code** | .go, .py, .js, .ts, .html | Review, Debuggen, Erklären |
| **Daten** | .csv, .xlsx, .xml | Verarbeitung, Konvertierung, Reporting |
| **Bilder** | .jpg, .png, .gif, .webp | Analyse, OCR, Beschreibung (siehe Bildanalyse) |
| **Archive** | .zip, .tar, .tar.gz | Extrahieren, Inhalte anzeigen |

### Datei hochladen

**In der Web-UI:**
1. Klicke auf das 📎-Symbol unter dem Chat-Eingabefeld
2. Wähle eine oder mehrere Dateien aus
3. Schreibe eine Nachricht mit Kontext
4. Sende ab

**Via Telegram:**
- Sende die Datei direkt an den Bot
- Oder nutze die „Datei senden“-Funktion

### Beispiele für Datei-Interaktionen

```text
Du: [Datei: server.log]
Du: Analysiere diesen Log und finde alle ERROR-Einträge

Agent: 🔍 Log-Analyse:
   Gefunden: 3 ERROR-Einträge
   
   [14:23:05] ERROR: Connection timeout to database
   [14:45:12] ERROR: Failed to authenticate user 'admin'
   [15:01:33] ERROR: Disk space critical (< 5%)
```

```text
Du: [Datei: config.yaml]
Du: Erkläre mir die wichtigsten Einstellungen in dieser Konfiguration

Agent: 📄 Konfigurationsübersicht:
   - Server läuft auf Port 8088
   - LLM: OpenRouter mit Modell trinity-large
   - Memory-System aktiviert
   - Budget-Tracking deaktiviert
```

**Dokument-Analyse:**
```text
Du: [Upload: report.pdf]
Du: Fasse die zentralen Erkenntnisse aus diesem Bericht zusammen
Agent: 📄 Zusammenfassung: Der Bericht zeigt drei Haupttrends...
```

**Code-Review:**
```text
Du: [Upload: main.go]
Du: Prüfe diesen Code auf Sicherheitsprobleme
Agent: 🔍 Code-Review: 2 potenzielle Probleme gefunden...
```

**Datenverarbeitung:**
```text
Du: [Upload: sales.csv]
Du: Berechne den Gesamtumsatz je Monat
Agent: 📊 Monatlicher Umsatz:
   Januar: $12,450
   Februar: $15,230
   ...
```

> [!TIP]
> Die Obergrenze für eine Anfrage setzt `server.max_body_bytes` (Standard 10 MB). Größere Dateien teilst du am besten auf oder legst sie in den Workspace und verweist auf den Pfad.

## Sichere Secret-Eingabe

Benötigt der Agent einen API-Key, ein Token, Passwort oder ähnliche
Zugangsdaten, kann er im angemeldeten Web Chat oder in einer schreibbaren,
gekoppelten AgoDesk-Sitzung einen eigenen sicheren Dialog öffnen. Der Dialog
zeigt die Erklärung des Agents und den benannten Vault-Key. Der maskierte Wert
wird jedoch direkt im verschlüsselten AuraGo-Vault gespeichert. Agent, Modell,
Chatverlauf, Tool-Trace, Logs und Memories erhalten den Wert niemals.

Füge Secrets nie in eine normale Chatnachricht ein. Ist der sichere Dialog
nicht verfügbar, nutze die passende vertrauenswürdige Konfigurations- oder
Credential-Oberfläche. Über den Dialog gespeicherte Keys können namentlich
referenziert werden; ihre Werte bleiben auch für agentengesteuertes Python,
Sandboxen, Custom Tools und Skills verborgen.

## Bildanalyse

AuraGo kann Bilder analysieren und beschreiben – sowohl in der Web-UI als auch über Telegram.

### Funktionsweise

Die Bildanalyse nutzt ein bildfähiges Modell (Vision-LLM), um:
- Objekte zu erkennen
- Text zu extrahieren (OCR)
- Szenen zu beschreiben
- Code-Screenshots zu analysieren

**Web-UI:**
1. Lade ein Bild hoch (JPG, PNG)
2. Stelle deine Frage zum Bild

```text
Du: [Upload: screenshot.png]
Du: Welche Fehlermeldung siehst du in diesem Screenshot?
Agent: 🔍 Ich sehe ein Fehlerdialog mit "Connection timeout"...
```

**Telegram:**
1. Sende oder leite ein Bild weiter
2. Ergänze die Frage als Bildunterschrift

### Beispiele und Anwendungsfälle

```text
Du: [Bild: screenshot.png]
Du: Was zeigt dieser Screenshot?

Agent: 📸 Bildanalyse:
   Das Bild zeigt einen VS Code Editor mit geöffneter 
   main.go Datei. Der Code enthält eine HTTP-Handler-
   Funktion. Unten rechts ist ein Fehlerindikator zu 
   sehen (rotes X), was auf einen Syntax-Fehler hindeutet.
```

```text
Du: [Bild: diagramm.jpg]
Du: Erstelle eine Textbeschreibung dieses Architektur-Diagramms

Agent: 📊 Architekturbeschreibung:
   Das Diagramm zeigt eine 3-Schicht-Architektur:
   
   1. Präsentationsschicht (Web-UI, Telegram)
   2. Anwendungsschicht (Agent Core, Tools)
   3. Datenschicht (SQLite, VectorDB)
   
   Pfeile zeigen bidirektionale Kommunikation zwischen 
   allen Schichten.
```

| Szenario | Beispiel-Frage |
|----------|---------------|
| **Screenshots** | „Welcher Fehler wird angezeigt?“ / „Erkläre dieses UI-Element“ |
| **Dokumente** | „Extrahiere den Text aus dieser gescannten Seite“ |
| **Diagramme** | „Erkläre dieses Architekturdiagramm“ |
| **Fotos** | „Was ist auf diesem Bild zu sehen?“ / „Identifiziere dieses Objekt“ |
| **Diagramme (Verlauf)** | „Welchen Trend zeigt diese Grafik?“ |
| **Code-Screenshots** | „Wandle dieses Code-Snippet in Text um“ |

> 🔍 **Deep Dive: Vision-LLM konfigurieren**
> Die Bildanalyse hängt am Provider-System: Unter *Konfiguration → KI-Modelle → Anbieter* weist du der Rolle `vision` eine Verbindung zu (YAML: `vision.provider` mit der ID eines Eintrags aus `providers`). Ist `vision.provider` leer, übernimmt das Hauptmodell die Bildanalyse. Kann das Hauptmodell keine Bilder lesen, springt optional der lokale Mirage-Sidecar ein (`vision.mirage`, siehe [Kapitel 7](07-configuration.md)). Die älteren Schlüssel `vision.api_key`, `vision.base_url` und `vision.model` werden nur noch für Altinstallationen ausgewertet.

## Sprachnachrichten (Telegram)

Über Telegram kannst du auch Sprachnachrichten senden, die automatisch transkribiert werden.

### Aktivierung und Nutzung

In `config.yaml`:
```yaml
telegram:
  bot_token: "dein-token"
  telegram_user_id: 12345678
```

1. Halte das Mikrofon-Symbol in Telegram gedrückt
2. Spreche deine Nachricht
3. Lasse los – AuraGo transkribiert und antwortet
4. Optional: Sprachantwort (wenn TTS aktiviert ist)

### Beispiel

```text
[🎙️ Sprachnachricht empfangen]
Transkription: "Schicke eine E-Mail an Max mit dem Betreff 
Besprechung morgen und dem Text Wir treffen uns um 10 Uhr"

Agent: ✅ E-Mail wird vorbereitet...
   An: max@example.com
   Betreff: Besprechung morgen
   
   Möchtest du die E-Mail jetzt senden?
```

```text
[Du: 🎤 Sprachnachricht]
      ↓
[Transkription] → "Wie hoch ist die CPU-Auslastung des Systems?"
      ↓
[Agent verarbeitet die Anfrage]
      ↓
[Textantwort] → "💻 CPU-Auslastung: 23 % über 4 Kerne"
[Optional TTS] → 🔊 Sprachantwort
```

### Best Practices für Sprachnachrichten

| Mach | Nicht |
|----|-------|
| Sprich deutlich und in mittlerem Tempo | Murmeln oder zu schnell sprechen |
| Nutze ruhige Umgebungen | Aus lauten Orten senden |
| Halte Nachrichten unter einer Minute | Sehr lange Monologe aufnehmen |
| Nenne den Kontext ausdrücklich | Annehmen, dass der Kontext bekannt ist |

> [!TIP]
> Sprachnachrichten sind besonders nützlich unterwegs oder für längere Anfragen. Die Transkription erfolgt mit Whisper oder vergleichbaren Diensten; die Transkriptionsgenauigkeit beeinflusst die Qualität der Antworten.

## Chat-Verlauf und Kontext

### Wie der Kontext funktioniert

AuraGo behält den Konversationskontext bei, um kohärente Gespräche zu führen:

```text
Du: Erstelle eine Todo-Liste für mein Projekt
Agent: ✅ Liste erstellt mit 5 Standard-Aufgaben

Du: Füge noch "Dokumentation schreiben" hinzu
Agent: ✅ "Dokumentation schreiben" zur Liste hinzugefügt
       
       Aktuelle Aufgaben:
       1. Projektstruktur erstellen
       2. README schreiben
       3. Dokumentation schreiben
```

```text
Du: Ich heiße Alex
Agent: Schön, dich kennenzulernen, Alex!

Du: Wie heiße ich?
Agent: Du heißt Alex. ← aus dem früheren Verlauf
```

> [!TIP]
> **Der Agent erinnert sich an den vorherigen Kontext**, auch wenn du nicht explizit wiederholst, worum es geht.

### Chat zurücksetzen

Nutze `/reset` für einen frischen Start:
- Löscht den aktuellen Chat-Verlauf
- Behält gespeicherte Notizen und Long-Term-Memory
- Nützlich bei Kontext-Verwirrung oder neuem Thema

```text
Du: /reset
Agent: 🔄 Chat-Verlauf wurde zurückgesetzt.
       Wie kann ich dir helfen?
```

**Zurücksetzen, wenn:**
- ein völlig neues Thema beginnt
- der vorherige Kontext den Agenten verwirrt
- unerwartetes Verhalten auftritt
- sensible Informationen entfernt werden sollen

**Nicht zurücksetzen, wenn:**
- du mitten in einer mehrstufigen Aufgabe bist
- der Agent den vorherigen Kontext braucht
- du auf früheren Ergebnissen aufbauen willst

> [!WARNING]
> `/reset` leert das Kurzzeitgedächtnis. Long-Term-Memories, Notizen und Core-Fakten bleiben erhalten.

### Nachrichten-Threading (Web-UI)

Die Web-UI zeigt Nachrichten in einem Thread-Format:

```text
┌─────────────────────────────────────────┐
│ 👤 Du: Aufgabe A                        │
│ 🤖 Agent: arbeitet an Aufgabe A...      │
│    ├─ Tool: filesystem.list_files       │
│    ├─ Tool: filesystem.read_file        │
│    └─ Result: Aufgabe A erledigt        │
├─────────────────────────────────────────┤
│ 👤 Du: Jetzt Aufgabe B                  │
│ 🤖 Agent: arbeitet an Aufgabe B...      │
└─────────────────────────────────────────┘
```

## Kontext und Memory in Konversationen

### Arten von Memory

AuraGo nutzt mehrere Memory-Systeme:

| Speichertyp | Was er speichert | Dauer |
|-------------|------------------|-------|
| **Kurzzeit (Short-term)** | Chat-Verlauf der aktiven Sitzung | Bis zur Archivierung oder zum Zurücksetzen |
| **Core Memory** | Wichtige Fakten über dich | Dauerhaft |
| **Langzeit (RAG)** | Semantischer Suchindex | Dauerhaft |
| **Knowledge Graph** | Entitäten und Beziehungen | Dauerhaft |
| **Notizen/To-dos** | Explizit gespeicherte Einträge | Bis zur Löschung |

### Kontext über Gespräche hinweg

**Innerhalb eines Gesprächs:**
```text
Du: Erstelle ein Python-Skript, das Dateien sichert
Agent: [Erstellt das Skript]

Du: Füge ihm Fehlerbehandlung hinzu
Agent: [Ändert dasselbe Skript - weiß, was mit "ihm" gemeint ist]
```

**Über Gespräche hinweg (über Memory):**
```text
[Gestern] Du: Ich arbeite als Softwareentwickler
[Heute]   Du: Was mache ich beruflich?
Agent: Du bist Softwareentwickler.
```

### Kontext-Fenster-Einstellungen

| Einstellung | Standard | Beschreibung |
|-------------|----------|--------------|
| `agent.context_window` | 0 | Globale Obergrenze für den Kontext; 0 = kein konfiguriertes Limit, es gelten die Grenzen von Provider und Modell |
| `agent.memory_compression_char_limit` | 60000 | Ab dieser Zeichenmenge wird der Verlauf komprimiert |
| `agent.system_prompt_token_budget` | 0 | Reserviert für System-Instruktionen; 0 = automatisch |
| `consolidation.stm_retention_messages` | 500 | Maximale STM-Zeilen je Sitzung, danach wird archiviert und gekürzt (0 = aus) |

> 🔍 **Deep Dive: Kontext-Kompression**
> Wenn der Kontext zu groß wird, nutzt AuraGo ein intelligentes Komprimierungssystem:
> 1. Ältere Nachrichten werden zusammengefasst
> 2. Wichtige Fakten werden in das Long-Term-Memory übertragen
> 3. Der Agent behält den „Sinn“ des Gesprächs bei

### Verwalten, was der Agent merkt

**Wichtige Fakten bewusst speichern:**
```text
Du: Merke dir: Mein Datenbank-Passwort steht in /secrets/db.env
Agent: Fakt dauerhaft zum Kerngedächtnis hinzugefügt.

Du: Notiz: Server-Neustart am Sonntag um 2 Uhr geplant
Agent: ✅ Notiz mit Erinnerung erstellt
```

**Gespeicherte Informationen prüfen:**
```text
Du: Was weißt du über mich?
Agent: Das ist, was ich merke:
   - Name: Alex
   - Beruf: Softwareentwickler
   - Interessen: KI, Hausautomation
```

> 🔍 **Deep Dive:** Der Agent nutzt RAG (Retrieval-Augmented Generation), um relevante Erinnerungen zu laden. Bei einer Frage durchsucht er seinen Speicher nach semantisch ähnlichen Informationen und nimmt passende Fakten in den Kontext auf.

## Memory-Systeme im Überblick

AuraGo verfügt über mehrere Speicher-Ebenen:

```text
┌─────────────────────────────────────────────────────┐
│  Short-Term Memory                                  │
│  Aktueller Chat-Verlauf der aktiven Sitzung        │
├─────────────────────────────────────────────────────┤
│  Core Memory                                        │
│  Wichtige Fakten, die immer verfügbar sind         │
├─────────────────────────────────────────────────────┤
│  Long-Term Memory (RAG)                             │
│  Vektorbasierte semantische Suche                  │
├─────────────────────────────────────────────────────┤
│  Knowledge Graph                                    │
│  Strukturierte Entitäten und Beziehungen           │
└─────────────────────────────────────────────────────┘
```

### Short-Term Memory

Der aktuelle Gesprächskontext. Wird automatisch verwaltet.

### Core Memory

Permanente Fakten, die AuraGo immer „im Kopf“ behält:

```text
Du: Merke dir: Mein Lieblings-Editor ist VS Code
Agent: Fakt dauerhaft zum Kerngedächtnis hinzugefügt.

[Später, neuer Chat]
Du: Welchen Editor sollte ich nutzen?
Agent: Du hast erwähnt, dass VS Code dein 
       Lieblings-Editor ist. Ich empfehle ihn dir!
```

### Long-Term Memory (RAG)

Semantische Suche über alle vergangenen Gespräche:

```text
Du: Erinnerst du dich an das Python-Skript, das wir 
    letzte Woche für die Datenverarbeitung geschrieben haben?

Agent: 🔍 Long-Term Memory durchsucht...
       Ja! Du meinst wahrscheinlich das Skript 
       'data_processor.py' vom 15.03., das CSV-Dateien 
       parst und in JSON umwandelt.
```

### Knowledge Graph

Strukturierte Informationen über Entitäten (Personen, Projekte, Konzepte):

```text
Du: Erstelle einen Knowledge Graph für mein Projekt "Aura"
Du: Das Projekt hat 3 Module: Core, UI und API
Du: Max arbeitet am Core, Lisa an der UI

[Knowledge Graph wird automatisch aktualisiert]
```

## Best Practices für Prompts

### 1. Sei spezifisch

| ❌ Zu allgemein | ✅ Spezifisch |
|-----------------|---------------|
| „Schreibe Code“ | „Schreibe eine Go-Funktion, die eine E-Mail validiert“ |
| „Suche etwas“ | „Suche nach Go 1.22 Release Notes auf GitHub“ |
| „Zeige Dateien“ | „Liste alle .go Dateien im aktuellen Verzeichnis“ |

### 2. Kontext geben

```text
Du: Ich arbeite an einem REST-API-Projekt in Go.
    Die Struktur folgt dem Clean Architecture Pattern.
    
    Erstelle einen neuen Endpoint für Benutzer-Registrierung.
```

### 3. Schrittweise arbeiten

```text
Du: Schritt 1: Erstelle die Datenbank-Verbindung
Du: Schritt 2: Schreibe die Migration für die users-Tabelle
Du: Schritt 3: Implementiere den Registrierungs-Handler
```

### 4. Beispiele nennen

```text
Du: Erstelle eine Regex, die E-Mail-Adressen validiert.
    Beispiele für gültige Adressen:
    - user@example.com
    - name.surname@company.co.uk
    
    Beispiele für ungültige Adressen:
    - @example.com
    - user@.com
```

### 5. Format wünschen

```text
Du: Zeige mir die Systeminformationen als Tabelle
Du: Fasse das Dokument in 3 Stichpunkten zusammen
Du: Erkläre es mir wie einem Anfänger
```

### Die 5-W-Fragen

Nutze für komplexe Aufgaben die 5-W-Methode:

| Frage | Beispiel |
|-------|----------|
| **Was** | „Erstelle ein Python-Skript“ |
| **Wer** | „Für mein Entwicklungsteam“ |
| **Wann** | „Soll sofort funktionieren“ |
| **Wo** | „Im Ordner /projects/utils“ |
| **Warum** | „Zur Automatisierung von Backups“ |

### Aufbau eines guten Prompts

Effektive Prompts enthalten meist:

1. **Aufgabe** – Was erledigt werden soll
2. **Kontext** – Relevanter Hintergrund
3. **Format** – Wie die Ausgabe aussehen soll
4. **Einschränkungen** – Grenzen oder Anforderungen

### Vorlagen und typische Fehler

**Analyse-Aufgabe:**
```text
Analysiere [Ding] und liefere:
- Kernbefunde
- Risiken oder Probleme
- Empfehlungen

Kontext: [relevanter Hintergrund]
Format: [Stichpunkte/Absätze/Tabelle]
```

**Erstellungs-Aufgabe:**
```text
Erstelle ein [Ding], das [Zweck] erfüllt.
Anforderungen:
- Muss [Funktion] unterstützen
- Soll [Randfall] abdecken
- Nutze [Technologie/Vorgehen]
```

**Vergleichs-Aufgabe:**
```text
Vergleiche [Option A] vs [Option B] für [Anwendungsfall].
Berücksichtige:
- Performance
- Bedienung
- Wartung
- Kosten
```

| Technik | Beispiel |
|---------|---------|
| **Rollenvergabe** | „Handle dich als erfahrener DevOps-Engineer...“ |
| **Schrittweise** | „Erst X, dann Y, zuletzt Z“ |
| **Ausgabeformat** | „Gib die Ergebnisse als JSON zurück...“ |
| **Beispiele** | „Wenn die Eingabe A ist, soll die Ausgabe B sein“ |
| **Einschränkungen** | „Höchstens 100 Wörter“ / "Keine personenbezogenen Daten" |

| Fehler | Besserer Ansatz |
|---------|-----------------|
| Zu vage | Konkrete Details und Einschränkungen ergänzen |
| Mehrere unabhängige Aufgaben | In getrennte Nachrichten aufteilen |
| Wissen vorausgesetzt | Den nötigen Kontext liefern |
| Keine Formatvorgabe | Gewünschtes Format klar angeben |

> [!TIP]
> Wenn du nicht das gewünschte Ergebnis bekommst, formuliere die Anfrage neu oder zerlege sie in kleinere Schritte.

## Beispiel-Konversationen

### Level: Anfänger

**Einfache Begrüßung und Frage:**
```text
Du: Hallo! Was kannst du alles machen?

Agent: Hallo! 👋 Ich bin AuraGo, dein persönlicher 
       KI-Assistent. Ich kann:
       
       📁 Dateien verwalten (erstellen, lesen, bearbeiten)
       🔍 Im Web suchen und Informationen finden
       💻 Code schreiben und erklären
       📧 E-Mails senden (wenn konfiguriert)
       🏠 Smart-Home-Geräte steuern
       
       Und vieles mehr! Was interessiert dich?
```

**Eine einfache Datei erstellen:**
```text
Du: Erstelle eine Datei mit meinen Einkäufen

Agent: Gerne! Was genau soll in die Datei? 
       Zum Beispiel:
       
       einkaufsliste.txt:
       - Milch
       - Brot
       - Äpfel
       
       Soll ich diese Liste erstellen oder hast du 
       andere Artikel?

Du: Ja, genau die Liste

Agent: ✅ Datei erstellt: agent_workspace/workdir/einkaufsliste.txt
       Inhalt: Milch, Brot, Äpfel
```

**Einfache Informationsanfrage:**
```text
Du: Wie spät ist es?
Agent: 🕐 Aktuelle Zeit: 14:32 UTC

Du: Zeige mir die Dateien in meinem Workspace
Agent: 📁 Workspace-Inhalt:
   - document.txt
   - backup.zip
   - notes/
```

**Einfache Dateioperation:**
```text
Du: Erstelle eine Textdatei namens hello.txt
Agent: ✅ hello.txt erstellt

Du: Schreibe "Hello, AuraGo!" hinein
Agent: ✅ hello.txt mit Inhalt aktualisiert

Du: Zeige mir, was in der Datei steht
Agent: 📄 Inhalt von hello.txt:
   Hello, AuraGo!
```

### Level: Fortgeschritten

**Code-Review mit Datei:**
```text
Du: [Datei: main.go]
Du: Bitte reviewe diesen Code und gib Verbesserungsvorschläge

Agent: 🔍 Code-Review für main.go:

       ✅ Gut:
       - Klare Struktur mit main() und init()
       - Nutzung von fmt für Logging
       
       ⚠️ Verbesserungsvorschläge:
       1. Zeile 23: Error-Handling fehlt bei file.Open()
       2. Zeile 45: Hardcoded Port – besser über 
          Umgebungsvariable
       3. Zeile 67: Goroutine ohne WaitGroup könnte zu 
          Race Conditions führen
       
       🔧 Konkrete Änderungen:
       [Zeigt verbesserte Code-Version]
```

**Komplexe Suche:**
```text
Du: Suche im Web nach aktuellen Best Practices für 
    Go Error Handling 2024
    
    Konzentriere dich auf:
    - Error Wrapping
    - Custom Error Types
    - Error Handling in Goroutines

Agent: 🔍 Suche läuft...
       📄 3 relevante Artikel gefunden
       
       Zusammenfassung der Best Practices 2024:
       
       1. **Error Wrapping**
          Nutze fmt.Errorf mit %w:
          return fmt.Errorf("failed to connect: %w", err)
       
       2. **Custom Error Types**
          Definiere spezifische Fehler für dein Domain:
          type ValidationError struct { Field string }
       
       3. **Goroutine Errors**
          Nutze errgroup oder Kanäle für Fehler-Propagation
```

**Web-Recherche:**
```text
Du: Suche nach der neuesten Go-Programmiersprach-Version
Agent: 🔍 Suche läuft...
   
   Go 1.21 wurde im August 2023 veröffentlicht mit:
   - Eingebauten min-/max-Funktionen
   - Neues slog-Paket für strukturiertes Logging
   - Verbesserte Generics

Du: Zeige mir, wie man die min-/max-Funktionen nutzt
Agent: 📖 Beispiel:
   minVal := min(10, 5, 8)  // gibt 5 zurück
   maxVal := max(10, 5, 8)  // gibt 10 zurück
```

**Systeminformationen:**
```text
Du: Prüfe die Systemressourcen und warne mich, wenn die Festplattenbelegung über 80 % liegt
Agent: 🔍 Systemprüfung:
   💻 CPU: 12 % Auslastung
   🧠 RAM: 4.2 GB / 16 GB belegt
   💾 Festplatte: 67 % belegt (334 GB / 500 GB)
   
   ✅ Alle Werte im normalen Bereich
```

### Level: Experte

**Multi-Step Workflow:**
```text
Du: Ich möchte ein automatisiertes Backup-Skript erstellen:

1. Es soll alle 6 Stunden laufen
2. Backup von ~/Documents und ~/Projects
3. Komprimierung als tar.gz mit Zeitstempel
4. Upload zu WebDAV (wenn konfiguriert)
5. Löschung von Backups älter als 30 Tage
6. Status-Email bei Erfolg/Fehler

Erstelle das komplette Setup.

Agent: 🚀 Erstelle automatisiertes Backup-System...

Schritt 1/6: Backup-Skript erstelle
✅ backup.sh erstellt mit:
   - Timestamp-Generierung
   - Incremental backup Option
   - Fehler-Handling

Schritt 2/6: Cron-Job konfigurieren
✅ Cron-Eintrag: 0 */6 * * * /path/to/backup.sh

Schritt 3/6: WebDAV-Upload
✅ Upload-Funktion integriert
   Prüft Verbindung vor Upload

Schritt 4/6: Cleanup-Logik
✅ Löscht Backups > 30 Tage
   Behält mindestens 5 Backups

Schritt 5/6: Email-Benachrichtigung
✅ Erfolgsmeldung mit Statistik
⚠️ Fehlermeldung mit Log-Auszug

Schritt 6/6: Test-Modus
🧪 Möchtest du einen Testlauf starten?
```

**Selbstmodifizierender Agent:**
```text
Du: Ich möchte, dass du dir ein neues Tool erstellst.

Es soll "weather_check" heißen und:
- Die aktuelle Wetterdaten für einen Ort abfragen
- Eine einfache Zusammenfassung geben
- Open-Meteo API nutzen (kein API-Key nötig)

Erstelle das Tool und teste es mit "Berlin".

Agent: 🛠️ Erstelle neues Tool "weather_check"...
       
       ✅ Tool erstellt: agent_workspace/tools/weather_check.py
       ✅ In Manifest registriert
       ✅ Tool steht jetzt zur Verfügung
       
       🧪 Teste Tool mit Berlin...
       🌤️ Wetter in Berlin:
       Aktuell: 18°C, leicht bewölkt
       Gefühlt: 16°C
       Wind: 12 km/h aus SW
       Niederschlag: 0% Wahrscheinlichkeit
       
       Heute: Max 21°C, Min 12°C
       Morgen: Max 23°C, sonnig
```

**Multi-Step-Automatisierung:**
```text
Du: Ich muss alle Log-Dateien der letzten Woche analysieren
Agent: 🔍 Suche Log-Dateien der letzten 7 Tage...
   Gefunden: 12 Dateien (45 MB insgesamt)

Du: Extrahiere alle ERROR-Einträge und speichere eine Zusammenfassung
Agent: 📊 Verarbeitung...
   - 12 Log-Dateien geparst
   - Gefunden: 47 ERROR-Einträge
   - Zusammenfassung gespeichert unter: error_summary_2024.txt

Du: Erstelle jetzt ein Skript, das das jede Montag automatisch erledigt
Agent: ✅ weekly_log_analyzer.py erstellt
   - Per cron für Montags um 9 Uhr geplant
   - Schreibt nach /reports/weekly/
```

**Docker-Verwaltung:**
```text
Du: Liste alle laufenden Container und ihren Ressourcenverbrauch auf
Agent: 🐳 Docker-Container:
   ┌─────────────┬────────┬─────────┬──────────┐
   │ Name        │ Status │ CPU     │ Memory   │
   ├─────────────┼────────┼─────────┼──────────┤
   │ nginx       │ Up 3d  │ 0.5%    │ 15 MB    │
   │ postgres    │ Up 3d  │ 2.1%    │ 128 MB   │
   │ redis       │ Up 3d  │ 0.3%    │ 8 MB     │
   └─────────────┴────────┴─────────┴──────────┘

Du: Starte nginx neu und prüfe, ob er gesund ist
Agent: 🔄 Starte nginx neu...
   ✅ Container erfolgreich neu gestartet
   🔍 Health-Check: BESTANDEN
   📊 Antwortzeit: 23ms
```

**Erstellung eines eigenen Tools:**
```text
Du: Erstelle ein Tool, das Wetterdaten für eine Stadt abruft
Agent: 🛠️ Erstelle Wetter-Tool...
   ✅ Erstellt: get_weather.py
   
   Verwendung: get_weather(city="Berlin")
   
   Funktionen:
   - Aktuelle Temperatur
   - Luftfeuchtigkeit
   - Wetterlage
   - 3-Tage-Vorhersage

Du: Teste es mit London
Agent: 🌤️ Wetter in London:
   Temperatur: 14°C
   Lage: Leichter Regen
   Luftfeuchtigkeit: 82%
   
   Vorhersage:
   - Morgen: 16°C, bewölkt
   - Übermorgen: 18°C, sonnig
```

> [!TIP]
> Beginne einfach und steigere die Komplexität schrittweise. AuraGo lernt deine Vorlieben und deine Arbeitsweise mit der Zeit.

## Fehlerbehebung

| Problem | Mögliche Ursache | Lösung |
|---------|------------------|--------|
| Agent versteht nicht, was ich will | Zu komplexe Anfrage | In kleinere Schritte aufteilen |
| Falsche Tool-Ausführung | Unklare Formulierung | Spezifischer werden, Beispiele nennen |
| Kein Kontext aus früheren Chats | `/reset` wurde genutzt | Wichtige Infos in Notizen speichern |
| Zu lange Antworten | Keine Format-Vorgabe | „Kurze Antwort“ oder "In Stichpunkten" ergänzen |
| Agent „halluziniert“ Fakten | Kein Web-Zugriff bei Fakten | „Suche im Web nach...“ explizit sagen |

## Kurzreferenz

### Essentielle Befehle
```text
/help          - Alle Befehle anzeigen
/reset         - Chat-Verlauf leeren
/stop          - Aktuelle Aktion abbrechen
/restart       - AuraGo-Server neu starten
/debug on/off  - Debug-Modus umschalten
/budget        - API-Kosten anzeigen
/personality   - Persönlichkeit wechseln
/voice         - Sprachausgabe umschalten
/warnings      - Systemwarnungen anzeigen
/sudopwd       - Sudo-Passwort im Vault speichern
/credits       - OpenRouter-Guthaben anzeigen
/addssh        - SSH-Server registrieren
```

### Nachrichtenmuster, die gut funktionieren
```text
"Zeige mir..."          - Für Informationsabruf
"Erstelle eine..."      - Für Datei-/Skript-Erstellung
"Erkläre..."            - Zum Lernen und Dokumentieren
"Vergleiche..."         - Für Analyse und Entscheidungen
"Fixe/verbessere..."    - Für Code-Bearbeitung
"Richte ... ein"        - Für Konfigurationsaufgaben
"Merke dir..."          - Zum Speichern von Fakten
"Was weißt du über..."  - Für Gedächtnis-Abruf
```

---

## Zusammenfassung: Dos and Don'ts

| ✅ Do | ❌ Don't |
|-------|----------|
| Sei spezifisch bei Anfragen | Sei zu vage („Mach irgendwas mit...“) |
| Gib Kontext bei komplexen Aufgaben | Erwarte, dass der Agent alles errät |
| Nutze `/reset` bei neuen Themen | Den alten Kontext endlos mitführen |
| Speichere wichtige Infos als Notizen | Alles nur im Chat erwähnen |
| Überprüfe Tool-Ausgaben | Blind vertrauen, besonders bei kritischen Operationen |
| Nutze Debug-Modus bei Problemen | Frustriert aufgeben |

---

> [!TIP]
> **Merke:** Je besser du kommunizierst, desto besser werden die Ergebnisse. AuraGo ist ein Werkzeug – du bist der Architekt!

## Nächste Schritte

- **[Werkzeuge](06-tools.md)** – Alle verfügbaren Tools im Detail
- **[Konfiguration](07-configuration.md)** – Feintuning deines Agents
- **[Integrationen](08-integrations.md)** – Telegram, Discord, Email einrichten

*Ende von Teil 1 — Ankommen. Weiter geht's mit Teil 2: Die Spielzeuge.*

---

**Vorheriges Kapitel:** [Kapitel 4: Web-Oberfläche](./04-webui.md)
**Nächstes Kapitel:** [Kapitel 6: Werkzeuge](./06-tools.md)
