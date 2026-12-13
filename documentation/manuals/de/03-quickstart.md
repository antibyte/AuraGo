# Kapitel 3: Schnellstart

<p align="center">
  <a href="../images/manual-chat.webp"><img src="../images/manual-chat.webp" width="560" alt="AuraGo-Gopher am Retro-Rechner im Chat"></a>
</p>

Fünf Minuten. Setup durchklicken, etwas Harmloses fragen, nicht die Config-Datei anfassen.

## Inhaltsverzeichnis

1. [Voraussetzungen](#voraussetzungen)
2. [Der Quick Setup Wizard](#der-quick-setup-wizard)
3. [Der erste Chat](#der-erste-chat)
4. [Wichtige Chat-Befehle](#wichtige-chat-befehle)
5. [Dateien hochladen](#dateien-hochladen)
6. [Die ersten Tools kennenlernen](#die-ersten-tools-kennenlernen)
7. [Navigation in der Web-UI](#navigation-in-der-web-ui)
8. [Dark/Light Theme](#darklight-theme)
9. [Nächste Schritte](#nächste-schritte)
10. [Schnell-Checkliste](#schnell-checkliste)

---

## Voraussetzungen

- AuraGo ist [installiert](02-installation.md) und läuft
- Du hast einen [API-Key](02-installation.md#1-api-key-konfigurieren-web-ui--empfohlen) konfiguriert
- Die Web-UI ist unter der Adresse erreichbar, die der Installer am Ende ausgegeben hat. Neuinstallationen laufen mit HTTPS und einem lokal erzeugten Zertifikat: nativ `https://localhost` (Port 443) oder `https://localhost:8443`, im Docker `https://localhost:8443`. Der Browser warnt beim ersten Aufruf vor dem selbstsignierten Zertifikat.

## Der Quick Setup Wizard

Beim ersten Start öffnet AuraGo den Setup-Wizard unter `/setup`. Oben auf der ersten Seite stellst du die Sprache ein (16 Sprachen); die Auswahl gilt für die Oberfläche und für die Arbeitssprache des Agenten.

### Schritt 1: Setup-Plan wählen

Du wählst ein vorkonfiguriertes Anbieter-Profil oder die manuelle Einrichtung. Jedes Profil bringt einen kompletten LLM-Stack mit (Hauptmodell, Vision, Sprache-zu-Text, Embeddings, Helper-LLM) — du gibst nur API-Key und Admin-Passwort ein.

| Profil | Was du bekommst |
|--------|----------------|
| **OpenRouter** (empfohlen) | Zugriff auf über 200 Modelle aller großen Anbieter; Hauptmodell `google/gemini-3.1-flash-lite`, Vision, Sprache-zu-Text und Embeddings über denselben Key |
| **Agnes AI** | OpenAI-kompatible Text-, Bild- und Videomodelle; kostenlose Nutzung möglich |
| **MiniMax Coding Plan** | Token-Plan mit `MiniMax-M2.7` (optional High-Speed); dazu Bild-, Musik- und Videogenerierung sowie Sprachausgabe |
| **Alibaba Coding Plan** | Qwen-Max-Modelle mit Coding-Optimierung |
| **StepFun Step Plan** | schnelle Agenten-Modelle mit eigenem Helper-LLM |
| **Kimi Code** | Moonshot-Modelle mit sehr langem Kontext |
| **Local (Ollama)** | läuft auf deinem Rechner, kein API-Key; der Wizard erkennt den laufenden Ollama-Server und seine Modelle |
| **Custom** | alles manuell konfigurieren |

### Schritt 2: Einrichtung

Mit einem Profil ist dieser Schritt kurz: **Admin-Passwort** (mindestens 8 Zeichen, mit Stärkeanzeige und Wiederholung) und **API-Key** samt **Verbindung testen**. Beim MiniMax-Plan wählst du zusätzlich die Region (international oder China) und High-Speed. Beim Ollama-Profil entfällt der API-Key; dafür wählst du ein erkanntes Modell oder trägst eines von Hand ein.

Wählst du **Custom**, gehst du stattdessen durch vier Seiten:

1. **Verbindung** — Provider (OpenRouter, Agnes AI, OpenAI, Anthropic, Google, Ollama, Benutzerdefiniert), API-Key, Modell (bei OpenRouter mit Modell-Browser) und Admin-Passwort. Unter „Erweitert" stehen Base-URL, native Funktionsaufrufe und die Arbeitssprache des Agenten als Freitext.
2. **Fähigkeiten** — Embeddings (lokal, intern, Ollama oder aus), Vision und Sprache-zu-Text mit Modus (multimodal, Whisper, lokal).
3. **Persönlichkeit** — Helper-LLM, Grundpersönlichkeit und Wartung.
4. **Sicherheit** — die Vertrauensstufe, siehe nächster Schritt.

### Schritt 3: Mutprobe (Vertrauensstufe)

Die letzte Seite legt fest, was der Agent darf. Stufe 2 ist vorausgewählt und empfohlen; ändern kannst du das jederzeit in der Konfiguration.

| Stufe | Rechte |
|-------|--------|
| 1 — „Ich traue ihm noch nicht" | nur minimale Rechte: alles schreibgeschützt, keine Shell, kein Python, keine Dateischreibrechte |
| 2 — „Ich bin vorsichtig" (empfohlen) | einige sichere Funktionen: Webzugriff, Python in der Sandbox, Gedächtnisverwaltung |
| 3 — „Ich bin mutig" | Shell, Python, Dateisystem und Netzwerkzugriff, aber kein Sudo und kein Selbst-Update |
| 4 — „Ist mir doch egal" | voller, uneingeschränkter Zugriff |

Unter „Erweitert" auf dieser Seite kannst du außerdem ein **lokales LLM** einrichten (Familie Qwen, Ling oder Spark; Backend CUDA, SYCL, Vulkan oder CPU; Variante, MTP und Rolle) und mit **Probe** testen.

### Nach dem Setup: Erfolgsbildschirm

Der **Erfolgsbildschirm** bestätigt das Speichern und zeigt optional **Neustart empfohlen** sowie einen Hinweis auf einen laufenden lokalen LLM-Job. Unter **Probier deine erste Nachricht aus** stehen drei fertige Prompts („Was kannst du alles?", „Fasse mir eine Webseite zusammen: ", „Erinnere mich morgen um 9 Uhr daran, "). Darunter folgen **empfohlene nächste Schritte** als Deep-Links zu `/config#providers`, `/config#web_config`, `/config#server` und `/config#backup_restore` sowie **Zum Chat**.


## Der erste Chat

Nach dem Setup landest du im **Chat** – das Herzstück von AuraGo.

### Die Chat-Oberfläche

```text
┌─────────────────────────────────────────────┐
│ ⚡ AURAGO              🌙         ≡         │  ← Header
├─────────────────────────────────────────────┤
│                                             │
│  👤 Hallo! Wie kann ich dir helfen?        │  ← Agent
│                                             │
│  🤖 Hi! Ich bin dein neuer Assistent.      │  ← Du
│                                             │
├─────────────────────────────────────────────┤
│  📎  [Nachricht eingeben...]  [➤]          │  ← Eingabe
└─────────────────────────────────────────────┘
```

### Deine ersten Nachrichten

**Test 1: Einfache Begrüßung**
```text
Du: Hallo!
Agent: Hallo! Schön, dich kennenzulernen. Wie kann ich dir heute helfen?
```

**Test 2: Eine Datei erstellen**
```text
Du: Erstelle eine Datei test.txt mit dem Inhalt "Hallo Welt"
Agent: ✅ Ich habe die Datei test.txt erstellt.
   📄 Inhalt: "Hallo Welt"
   📁 Pfad: agent_workspace/workdir/test.txt
```

**Test 3: Systeminformationen**
```text
Du: Zeige mir Systeminformationen
Agent: 🔍 Systeminformationen:
   💻 CPU: 4 Kerne, 15% Auslastung
   🧠 RAM: 8 GB gesamt, 3.2 GB frei
   💾 Disk: 100 GB gesamt, 45 GB frei
   🖥️  OS: Linux x86_64
```

## Wichtige Chat-Befehle

AuraGo versteht spezielle Befehle, die mit `/` beginnen:

| Befehl | Funktion |
|--------|----------|
| `/help` | Alle verfügbaren Befehle anzeigen |
| `/reset` | Chat-Verlauf löschen, frischer Start |
| `/stop` | Laufende Agent-Aktion abbrechen |
| `/debug on` | Detaillierte Tool-Ausgaben anzeigen |
| `/debug off` | Kompakte Ausgaben (Standard) |
| `/budget` | Heutige API-Kosten anzeigen |
| `/personality friend` | Persönlichkeit wechseln |

### Beispiele

```text
Du: /help
Agent: 📋 Verfügbare Befehle:
   /help, /reset, /stop, /debug on/off, 
   /budget, /personality <name>

Du: /budget
Agent: 💰 Budget-Übersicht (heute):
   Eingegeben: 1,245 Tokens
   Ausgegeben: 3,892 Tokens
   Geschätzte Kosten: $0.0023
```

## Dateien hochladen

1. **Klick** auf das Paperclip-Symbol 📎 unter dem Chat
2. **Wähle** eine Datei aus
3. **Sende** eine Nachricht mit Kontext

```text
Du: [Datei: dokument.pdf]
Du: Fasse dieses Dokument zusammen
Agent: 📄 Zusammenfassung von dokument.pdf:
   Das Dokument behandelt...
```

> [!TIP]
> Unterstützte Formate: TXT, PDF, Bilder (JPG, PNG), Code-Dateien, und mehr.

## Die ersten Tools kennenlernen

AuraGo hat rund 250 eingebaute Tools. Hier sind einige zum Ausprobieren:

### Dateisystem
```text
Du: Liste alle Dateien im aktuellen Verzeichnis
Du: Erstelle einen Ordner "projekte"
Du: Zeig mir Systeminformationen
```

Datei-Tools bleiben in `agent_workspace`. `config.yaml` und `data/` sind von dort aus nicht lesbar — das ist die Workspace-Jail, kein Bug.

### Web & Suche
```text
Du: Suche im Web nach "Go 1.21 Release Notes"
Du: Rufe die Seite example.com ab und zeige den Titel
```

### System
```text
Du: Wie spät ist es?
Du: Zeige den aktuellen Pfad
Du: Welches Betriebssystem läuft hier?
```

### Notizen
```text
Du: Speichere als Notiz: "Morgen Umzug nicht vergessen"
Du: Zeige alle meine Notizen
```

## Navigation in der Web-UI

Klicke auf das **Radial-Menü** (☰ oben rechts) für den Hauptmenü:

| Bereich | Funktion |
|---------|----------|
| Chat | Hauptgespräch |
| Dashboard | Metriken, Issues, Affect |
| Desktop | Virtual Desktop mit Apps, Fenstern und Spaces |
| Missionen | Geplante Arbeit — nicht Eggs/Nests |
| Spickzettel | Cheat-Sheets mit Markdown und Anhängen |
| Medienansicht | Bilder, Audio, Videos und Dokumente |
| Wissenszentrale | Kontakte, Dateien, Geräte, Zugangsdaten und Termine |
| Container | Docker-Container mit Logs, Inspect und Terminal |
| Fähigkeiten | Skills und Agent-Skills verwalten |
| Konfiguration | Einstellungen |
| Invasion | Remote-Eggs auf Nests |

## Dark/Light Theme

Klicke auf das **Mond/Sonne-Symbol** (🌙/☀️) im Header, um zwischen Dark und Light Mode zu wechseln.

## Nächste Schritte

| Wenn du... | Dann... |
|------------|---------|
| Mehr über die UI erfahren willst | → [Kapitel 4: Web-Oberfläche](04-webui.md) |
| Besser chatten lernen willst | → [Kapitel 5: Chat-Grundlagen](05-chat-basics.md) |
| Alle Tools erkunden willst | → [Kapitel 6: Werkzeuge](06-tools.md) |
| Telegram einrichten willst | → [Kapitel 8: Integrationen](08-integrations.md) |
| Die Konfiguration verstehen willst | → [Kapitel 7: Konfiguration](07-configuration.md) |

## Schnell-Checkliste

- [ ] AuraGo installiert und gestartet
- [ ] Quick Setup Wizard durchlaufen
- [ ] Erste Chat-Nachricht gesendet
- [ ] Ein Tool ausprobiert (/help, Datei erstellen, etc.)
- [ ] Eine Datei hochgeladen (optional)
- [ ] Theme gewechselt (optional)
- [ ] Alle UI-Bereiche angeklickt

> 🎉 **Herzlichen Glückwunsch!** du hast AuraGo erfolgreich eingerichtet und die ersten Schritte gemacht.

---

**Vorheriges Kapitel:** [Kapitel 2: Installation](./02-installation.md)
**Nächstes Kapitel:** [Kapitel 4: Web-Oberfläche](./04-webui.md)
