# Kapitel 4: Die Web-Oberfläche

<p align="center">
  <a href="../images/manual-desktop.webp"><img src="../images/manual-desktop.webp" width="560" alt="AuraGo-Gopher in einem gezeichneten Retro-Desktop mit CRT und Mini-Fenstern"></a>
</p>

Chat, Config, Desktop, Missions — eigene Seiten, kein Single-Page-Framework. Die Dateien kommen aus dem **lokalen Ressourcenpaket**, nicht aus `go:embed` der ganzen `ui/`-Quelle. Fehlt das Paket, bleibt die Reparaturseite.

> Stand: 12. Dezember 2026

Die meisten Seiten brauchen `web_config.enabled: true`. Navigation lädt neu.

[![Echter Virtual Desktop](../../screenshots/desktop.png)](../../screenshots/desktop.png)

```text
┌────────────────────────────────────────────────────────────┐
│ ⚡ AURA  GO    [Header-Buttons]              🌙         ≡  │
├────────────────────────────────────────────────────────────┤
│                                                            │
│                      [Hauptbereich]                        │
│                                                            │
│                                                            │
└────────────────────────────────────────────────────────────┘
```

## Inhaltsverzeichnis

1. [Der Header](#der-header)
2. [Das Radial-Menü](#das-radial-menü)
3. [Die Chat-Oberfläche](#die-chat-oberfläche)
4. [Das Dashboard](#das-dashboard)
5. [Die Konfigurations-Oberfläche](#die-konfigurations-oberfläche)
6. [Virtual Desktop](#virtual-desktop)
7. [Mission Control](#mission-control)
8. [Looper](#looper)
9. [Invasion Control](#invasion-control)
10. [Responsive Design](#responsive-design)
11. [Tipps & Tricks](#tipps--tricks)
12. [Fehlerbehebung](#fehlerbehebung)
13. [Nächste Schritte](#nächste-schritte)

---

## Der Header

Der Header ist auf allen Seiten identisch und enthält:

### Links: Logo
- **AURA** (in Akzentfarbe) + **GO** (in Standardfarbe)
- Klick öffnet den Chat (Startseite)

### Mitte: Header-Buttons (kontextabhängig)
Je nach Seite werden verschiedene Buttons angezeigt:

**Im Chat:**
- `Neuer Chat` – Chat zurücksetzen
- `Debug` – Debug-Pill (klickbar zum Umschalten)
- `Agent aktiv` – Status-Pill

**Im Dashboard:**
- Menü-Button für die Bereichs-Seitenleiste (nur in Fenstern bis 900 px Breite) und der Dichte-Umschalter (**Komfortabel** / **Kompakt**)

**In der Konfiguration:**
- `Speichern` – Änderungen speichern
- `Neustart` – AuraGo neu starten

### Rechts: Globale Steuerung

| Symbol | Funktion |
|--------|----------|
| 🌙 / ☀️ | Dark/Light Theme umschalten |
| ≡ | Radial-Menü öffnen |

## Das Radial-Menü

Das Radial-Menü ist die Hauptnavigation. Es öffnet sich als kreisförmiges Menü von der oberen rechten Ecke.

### Menüpunkte

| Icon | Name | Beschreibung |
|------|------|--------------|
| 💬 | Chat | Haupt-Chat-Oberfläche |
| 📊 | Dashboard | System-Metriken und Analytics |
| ▣ | Desktop | Virtual Desktop mit Apps, Fenstern und Spaces |
| 🚀 | Missionen | Automatisierte Aufgaben |
| 📋 | Spickzettel | Cheat-Sheets mit Markdown und Anhängen |
| 📁 | Medienansicht | Bilder, Audio, Videos und Dokumente mit Mehrfachauswahl |
| 📚 | Wissenszentrale | Kontakte, Dateien, Geräte, Zugangsdaten und Termine |
| 🐳 | Container | Docker-Container mit Logs, Inspect und Terminal |
| 🧩 | Fähigkeiten | Skills verwalten, Agent-Skills erstellen, importieren und testen |
| ⚙️ | Konfiguration | Konfiguration bearbeiten |
| 🥚 | Invasion | Remote-Deployment |
| 🔓 | Abmelden | Abmelden (wenn Auth aktiviert) |

> Die Seiten **Pläne** (`/plans`) und **TrueNAS Speicher** (`/truenas`) sind im Menü ausgeblendet, direkt über ihre URL aber erreichbar. Die frühere Bildergalerie liegt heute unter `/media`; `/gallery` leitet dorthin weiter.

### Bedienung

1. **Klicke** auf ≡ (oder irgendwo außerhalb zum Schließen)
2. **Wähle** einen Menüpunkt
3. **Die Seite** wechselt sofort

> [!TIP]
> Auf Mobilgeräten kannst du auch von rechts nach links wischen.

## Die Chat-Oberfläche

Der Chat ist die am häufigsten genutzte Ansicht.

### Aufbau

```text
┌─────────────────────────────────────────────┐
│ Header                                      │
├─────────────────────────────────────────────┤
│                                             │
│ 🤖 Hallo! 👋                                │  ← Agent-Nachricht
│                                             │
│ 🧑 Kannst du mir bei Go helfen?            │  ← Deine Nachricht
│                                             │
│ 🤖 Natürlich! Was möchtest du wissen?      │  ← Agent-Nachricht
│     🛠️ Tool: web_search                     │
│     📄 Suchergebnisse...                    │
│                                             │
├─────────────────────────────────────────────┤
│ 📎 [Eingabefeld                    ] [➤]  │
└─────────────────────────────────────────────┘
```

### Nachrichten-Bubbles

**Agent-Nachrichten:**
- Heller/dunkler Hintergrund (je nach Theme)
- Links ausgerichtet
- Zeigen Tool-Ausführungen an

**deine Nachrichten:**
- Farbiger Hintergrund (Akzentfarbe)
- Rechts ausgerichtet
- Zeigen Anhänge/Dateien an

### Eingabebereich

| Element | Funktion |
|---------|----------|
| 📎 | Datei-Anhang hochladen |
| Textfeld | Nachricht eingeben |
| ➤ / Enter | Senden |

**Tastenkürzel:**
- `Enter` – Nachricht senden
- `Shift + Enter` – Neue Zeile
- `Strg + C` – Während der Ausgabe: Abbrechen

### Tool-Ausgaben

Wenn der Agent Tools nutzt, werden diese angezeigt:

```text
🛠️ Tool: execute_shell
   $ ls -la
   
   📁 Ausgabe:
   total 128
   drwxr-xr-x  5 user user  4096 ...
```

Klicke auf den Pfeil ▼/▶ um Details ein-/auszuklappen.

## Das Dashboard

Das Dashboard (`/dashboard`) beantwortet „Ist alles in Ordnung?“ und sammelt die Statistiken. Eine Seitenleiste gliedert 14 Bereiche:

| Gruppe | Bereiche |
|--------|----------|
| — | **Lagebild**: Statuszeile, Liste **Braucht Aufmerksamkeit** und Kacheln |
| **Agent** | **Persönlichkeit**, **Gedächtnis**, **Benutzer** |
| **Wissen** | **Wissensgraph**, **Dateisync** |
| **Betrieb** | **Probleme**, **Automationen**, **System und Dienste**, **Audit**, **Logs** |
| **Analyse** | **LLM und Kosten**, **Prompts**, **Tools** |

Der Statusblock oben in der Seitenleiste zeigt in jedem Bereich den Gesamtzustand; Badges zählen Aufmerksamkeitspunkte, offene Probleme und Automationsfehler. In Fenstern bis 900 px Breite wird die Seitenleiste zur Schublade hinter dem Menü-Button. Jeder Bereichskopf hat einen Aktualisieren-Button, und Links wie `/dashboard#automations` öffnen einen Bereich direkt.

Details: [Kapitel 13: Dashboard](13-dashboard.md)

## Die Konfigurations-Oberfläche

Hier bearbeitest du die `config.yaml` über ein Web-Formular.

### Struktur

```text
┌─────────────────────────────────────────────┐
│ Konfiguration                    [Save]     │
├──────────┬──────────────────────────────────┤
│          │                                  │
│ ▶ Server │  Host: [127.0.0.1   ]           │
│ ▶ LLM    │  Port: [8088        ]           │
│ ▶ Agent  │                                  │
│ ▶ Tools  │  [✓] Enable Web UI             │
│ ...      │                                  │
│          │                                  │
└──────────┴──────────────────────────────────┘
```

### Navigation

**Linke Sidebar:**
- Kategorien aufklappbar (Buttons mit `aria-expanded`)
- **Suche** filtert Bereiche nach Titel und Beschreibung; Tastatur mit Pfeiltasten und Enter
- **Ungespeicherte Änderungen**-Pill im Header bei dirty State

**Hauptbereich:**
- Formularfelder je nach Kategorie
- Tooltips bei Hover über Feldnamen
- Validierung in Echtzeit

### Änderungen speichern

1. **Werte ändern** in den Formularfeldern (Pill **Ungespeicherte Änderungen** bei dirty State).
2. **Fixe Save-Leiste** unten: **Speichern**, Live-Status, Button deaktiviert während des Speicherns.
3. Bestätigungsdialog beim Bereichswechsel mit ungespeicherten Änderungen (Sidebar, Hash, Browser Zurück/Vor).
4. **AuraGo neu starten**, wenn UI oder Doku es verlangen.

> [!WARNING]
> Verworfene Änderungen nur nach Bestätigung im Modal.

## Virtual Desktop

Der Virtual Desktop öffnet Workspace-basierte Apps direkt im AuraGo-Browser-Desktop. Er ist für Dateiarbeit, Coding, Medienbearbeitung und verwaltete Docker-Apps gedacht, ohne die Web-UI verlassen zu müssen. Drei virtuelle **Spaces** (Taskbar-Pager, `Strg+Alt+←/→`, Flächenübersicht per `F3` oder `Strg+Alt+↑`) gruppieren Fenster pro Arbeitsbereich; Desktop-Icons, Widgets und Gadgets bleiben global.

### Enthaltene Apps

| App | Zweck |
|-----|-------|
| **Files** | Virtuellen Desktop-Workspace durchsuchen und Dateien in der passenden App öffnen |
| **Code Studio** | Entwicklungsumgebung für einen Container oder einen SSH-Ordner: Editor mit Sprachhilfe, Suche, Git, Terminal, HTML-Vorschau und Aura. Alles dazu in [Kapitel 50](50-code-studio.md) |
| **CYD Creator** | Apps für Cheap-Yellow-Display-Boards (ESP32/ESP32-S3) entwerfen, coden und bauen: ein Designer, ein Agent, der den Code schreibt, ein Docker-Build, Flashen über Web Serial und Updates über WLAN ([Kapitel 25](25-cyd-creator.md)) |
| **Terminal** | Workspace-Terminal mit wählbaren CRT-Stilen (Retro-Röhren-Look); mit **Retro-Net** (standardmäßig an) zusätzlich ein Wählerverzeichnis für Telnet-BBS, C64-Boards, MUDs u. a. — siehe unten |
| **Writer / Sheets / Notes / Viewer** | Nativer DOCX-Textprozessor, native Tabellenkalkulation, Rich-Notiz-Editor (Liste, Live-Vorschau, Tags, Rich-Layout) und Dateibetrachter. Im deutschen Startmenü heißen sie „Autor", „Tabellen" und „Notizen" |
| **Editor** | Textdateien im Workspace bearbeiten |
| **Pixel** | Ebenen-Bildeditor mit Masken, Mischmodi, Auswahlen, Retuschewerkzeugen, 84 Filtern und Anpassungen, 43 Generatoren, Freistellen (auf dem Gerät oder KI-Modelle auf Abruf), Befehlspalette und OpenRaster-Projekten (`.ora`). Dazu kommt das ältere KI-Panel mit Providern ([Kapitel 31](31-pixel.md)) |
| **Video Studio** | Mehrspur-Videoeditor mit Keyframes, Speed-Ramps, LUTs, Masken, Chroma-Key, WebGL2-Vorschau und FFmpeg-Export. Standardmäßig aus ([Kapitel 26](26-video-studio.md)) |
| **Bookshelf** | Bibliothek und E-Book-Reader für EPUB, MOBI/KF8, FB2, CBZ, TXT und PDF aus lokalen Ordnern, Uploads und verbundenen Quellen ([Kapitel 27](27-bookshelf.md)) |
| **Mailer** | Mail-Client für IMAP-, POP3- und SMTP-Konten, Google über gog und AgentMail, mit Hintergrund-Sync ([Kapitel 28](28-mailer.md)) |
| **Infra** | Die gemeinsame Homelab-Karte: Karten-, Topologie- und Listenansicht mit Live-Stromwerten, gefüllt aus ausdrücklichen Quell-Importen; Quellenänderungen und Energieaktionen sind optional ([Kapitel 29](29-infra.md)) |
| **Zipper** | ZIP-Archive durchsuchen, Dateien in den Workspace extrahieren und Archive neu erstellen |
| **Camera / Gallery / Music Player** | Kamera-Aufnahme, Galerie und zwei Musikplayer: „Winamp" im Retro-Gewand und der vollwertige Musikplayer: Musikbibliothek nach Titeln, Alben, Interpreten und Ordnern, Playlists und Favoriten, zehn 3D-Visualizer mit Kinomodus, mitlaufende Songtexte, Equalizer, Klangeffekte, lückenlose Wiedergabe mit Überblenden, Einschlaf-Timer und System-Medientasten |
| **Radio / TeeVee / Noisemaker** | Retro-Radioempfänger, CRT-Fernseher für Live-Streams (IPTV); Noisemaker: KI-Musikstudio als Werkbank – links die Song-Erstellung (Einfach-Modus mit Genre-Presets oder Eigener Modus mit Stil, Lyrics, Titel und lokalen ACE-Step-Reglern), rechts die Bibliothek (Raster/Liste, Suche, Favoriten, Mehrfachauswahl) und unten eine persistente Player-Leiste mit Warteschlange, Shuffle/Repeat, Visualizer und „Jetzt läuft“-Ansicht. Fenstermenüs (Datei/Bearbeiten/Ansicht/Wiedergabe) und Kontextmenüs decken alle Aktionen ab. |
| **TubeWatch** | YouTube-Kanäle ohne Google-Login und ohne API-Key verfolgen: neue Videos je Kanal auf einen Blick, wahlweise mit Benachrichtigung oder einer vom LLM geschriebenen Zusammenfassung ([TubeWatch](../../tubewatch.md)) |
| **Synth Studio** | Musik mit synthetischen Instrumenten und MIDI im Browser anordnen und aufnehmen: 120 Werksounds plus eine General-MIDI-Bank, ein Piano-Roll-Editor, ein Strudel-Live-Coding-Modus sowie WAV-, MIDI- und Stem-Exports ([Kapitel 36](36-synth-studio.md)) |
| **Game Maker Studio** | Isolierte Offline-2D-/3D-Spielentwicklung mit Sprite-Bibliothek und Asset-Browser |
| **OpenSCAD / 3D Viewer** | Parametrisches 3D-Modellieren mit Vorschau bzw. STL-Betrachter |
| **Forma Studio** | 3D-Modelle aus Textprompts erzeugen, in 3D prüfen und nacharbeiten: der Agent schreibt Forma-Pipe-Quelltext, die lokale Engine macht daraus Geometrie ([Forma Studio](../../forma-studio.md)) |
| **SVG Magic** | PNG- und JPEG-Bilder in bearbeitbare Vektorgrafiken umwandeln (Unlimited-SVG auf dem Server) ([SVG Magic](../../svg-generator.md)) |
| **Layerling** | Lokaler Browser-CAD-Editor (Projekte als `.lyl`; öffnet STL, OBJ, 3MF, STEP/STP und SVG, exportiert STL, OBJ, 3MF, STEP und PNG). Optional; Agent-Zugriff standardmäßig aus — Details in [Kapitel 8](08-integrations.md#layerling-desktop-cad) |
| **Homepage Studio** | Verwaltete Website-Projekte bauen, prüfen und deployen. Der Design-Picker bietet 25 mitgelieferte DESIGN.md-Templates mit je einem Vorschaubild, und eine Auswahl gilt für eine Website |
| **Software Store** | Verwaltete Docker-Apps installieren und bedienen: unter anderem Homarr, n8n, Node-RED, Open WebUI, DeepTutor, ByteStash, IT Tools, FileBrowser Quantum, OliveTin, AdGuard Home, Excalidraw, Uptime Kuma, Node64, Stirling PDF, QuakeJS Rootless, RomM, Beszel, Dozzle, Arcane, code-server, Termix, CommandCode, Velxio, OpenSCAD, Ziro Designer, PrintGuard und God's Eye View ([Kapitel 8](08-integrations.md)) |
| **Docker Manager** | Lokale und entfernte Compose-Stacks verwalten, Live-Logs und Ressourcenverbrauch ansehen, ein Terminal öffnen und mit **Aufräumen** Speicherplatz freigeben |
| **Quick Connect** | SSH-, VNC-, RDP- und serielle Verbindungen verwalten |
| **Network Cameras** | go2rtc-Kamera-Streams ansehen; Personenerkennung mit Ereignissen, Zonen und Scharfschaltung |
| **Virtual Computers** | Boring-Computers-Maschinen und Workspaces steuern |
| **MeshCore** | Desktop-Messenger für das MeshCore-Funkgerät (siehe Kapitel 8) |
| **Telefon** | SIP-Telefon im Browser: wählen, Anrufe und Kontakte, Tastatur, Lautstärke und Geräte im Gespräch, optional als Telefon auf dem Desktop (siehe Kapitel 8) |
| **Live Speech / Agent Chat** | Realtime-Sprachfenster und Desktop-Chat mit dem Agenten |
| **Mission Control / Looper** | Automatisierte Aufgaben und iterative Agent-Workflows |
| **Kaggle** | Kaggle-Datasets, Modelle, Notebooks, Wettbewerbe, Benchmarks und Foren erkunden, Notebooks mit lokalem Python bearbeiten oder auf Kaggle ausführen und Ergebnisse in ein Projekt laden ([Kaggle](../../kaggle.md)) |
| **EasyDrag** | Visueller Editor für Flows: Auslöser und Schritte, die als Missionen laufen ([Kapitel 24](24-easydrag.md)). Nur sichtbar, solange Flows und Missionen eingeschaltet sind |
| **Calendar / Todo / People / Pet Picker** | Terminplanung, Aufgaben, Kontakte (mit KG-Anreicherung) und Auswahl der animierten Persona-Haustiere (OpenPets) |
| **FindIt** | Lokales Inventar für Elektronikbauteile, PC-Komponenten, Geräte, Werkzeuge und Verbrauchsmaterial: Artikelspezifikationen, Bestand je Lagerort, Stücklisten für Projekte, CSV-Import/-Export, Fotos und Etiketten ([FindIt](../../findit.md)) |
| **Wikipedia** | Die auf dieser AuraGo-Instanz installierte Offline-Wikipedia durchsuchen und lesen: Titelvorschläge und Volltextsuche im lokalen Kiwix-Index, ganz ohne Netzwerkzugriff ([Local Wikipedia](../../local-wikipedia.md)) |
| **Chibi Sensei** | Schritt für Schritt einen eigenen Datensatz für ein kleines Sprachmodell sammeln, prüfen und auf Kaggle trainieren; das fertige GGUF-Modell kannst du herunterladen ([Chibi Sensei](../../chibi-sensei.md)) |
| **Beyond** | Zwei KI-Experimente zum Zuschauen: vier AuraGo-Persönlichkeiten diskutieren ein Thema im Kreis, und ein Agent versucht, auf einer zufällig erzeugten Insel allein zu überleben ([Beyond](../../beyond.md)) |
| **Cheater** | Cheat-Sheet-Verwaltung mit Markdown und Anhängen |
| **WasBas** | BASIC-IDE: QBasic-artige Programme schreiben, prüfen und ausführen; sie werden zu WebAssembly kompiliert, Projekte liegen im Workspace ([WasBas](../../wasbas.md)) |
| **WasBas Handbook** | Das WasBas-Handbuch als App: Tour durch die Sprache, vollständige Referenz und jede Fehlermeldung erklärt, mit Beispielen, die sich in der IDE öffnen |
| **SystemGuard** | Guardian-Entscheidungen nachlesen und die AuraGo-Laufzeit passiv auf Sicherheitsrisiken prüfen ([SystemGuard](../../systemguard.md)) |
| **TurboFlash** | Mikrokontroller-Firmware über eine browserseitige Verbindung flashen und verifizieren ([TurboFlash](../../turboflash.md)) |
| **Disk Management** | Laufwerke des Servers ansehen und Mount-Punkte verwalten ([Disk Management](../../desktop-disk-management.md)) |
| **Calculator / Settings / Log Viewer** | Rechner, Desktop-Einstellungen und Live-Logtail. **System Info** gibt es zusätzlich: Es öffnet sich über das Kontextmenü des Desktops, nicht über das Startmenü |
| **ECalc** | Elektronik-Formelsammlung: interaktive Rechner mit Schaltplänen, gesetzten Formeln und Live-Ergebnissen, dazu E-Reihen-Werte für Widerstände. Läuft im Browser und braucht keine Einrichtung ([Kapitel 32](32-ecalc.md)) |
| **Aura Drift** | Offline-3D-Rennspiel mit 2D-Ersatzansicht: deterministische Reifenphysik, acht Strecken und Autos, sieben Modi, synthetisierter Sound und optionale Waffen ([Kapitel 33](33-aura-drift.md)) |
| **StarTrader** | Offline-Weltraum-Handelsspiel: 64 Galaxien mit Seed, Märkte, Fraktionen im Krieg, Aufträge und das Gesetz, 3D-Flug mit taktischer 2D-Ansicht und Strudel-Soundtrack ([Kapitel 37](37-startrader.md)) |
| **Storymaker** | Erklärvideos: Szenen mit Comicfiguren, Requisiten und Umgebungen inszenieren, den Sprechtext schreiben, Stimme und Musik wählen, die Vorschau ansehen und ein MP4 mit Ton, Untertiteln und getrennten Tonspuren exportieren, danach in Video Studio weiterschneiden (der Export braucht FFmpeg und einen Browser). Der Storymaker-Agent schreibt den Film aus einem Thema, in der App oder aus dem Chat, siehe [Storymaker](../../storymaker.md) |
| **Galaxa Deluxe / Chess / Systemwelt** | Arcade-Spiel, Schach (mit Agent-Gegner) und begehbare 3D-Insel, die Dein System zeigt: Terrassen über einer Lagune, Wasserfälle, Gärten und sieben Gebäude, deren Laternen den Zustand ihres Bereichs anzeigen. Roboter leben dort, Du kannst laufen, Straßenbahn fahren und fliegen, mit dem Rennboot vier kleine Inseln besuchen, in der Spielhalle spielen und aus der Telefonzelle anrufen (dafür braucht es Live Speech). Beim Schach zeigt die 3D-Ansicht mit den lebenden Figuren jeden Schlagzug als kurze Duellszene von etwa fünf Sekunden. Ein Klick auf das Brett oder Escape überspringt sie |
| **NASSCAD** | Bauteile offline modellieren, mit booleschen Operationen kombinieren und als STL, OBJ oder 3MF exportieren. Öffne in NASSCAD **OpenSCAD**, um `.scad`-Dateien direkt im Browser zu bearbeiten. F5 zeigt die Vorschau, F6 rendert das Modell. |
| **AuraGolf** | 36 Low-Poly-3D-Minigolf-Löcher in sechs Welten für ein bis vier Personen auf demselben Gerät, mit Bestnoten und Übungsmodus ([AuraGolf](../../minigolf.md)) |
| **Runenpfad** | 2D-Action-Plattformer mit 30 Kampagnen-Leveln in sechs Welten, Weltbossen, drei Sternen pro Level, dem Seventh Echo und dem Endless Tower; nutzt die Sprite- und Sound-Packs des Game Maker Studios ([Runenpfad](../../runenpfad.md)) |
| **AuraSaga** | Illustrierte Textabenteuer: tippe oder klicke dich durch verzweigte Geschichten mit mehreren Enden, auch ohne KI spielbar |
| **AuraPinball** | Vier originale 3D-Flipper-Tische mit physikalischen Flippern, Multiball, Training und lokalem Mehrspieler ([AuraPinball](../../pinball.md)) |
| **Retro Games** | Im Browser spielbare Klassiker von archive.org – MS-DOS, Internet Arcade, Console Living Room, Commodore 64, Amiga, Apple II, ZX Spectrum und Windows 3.x – in einem Desktop-Fenster, mit lokalem Index, Favoriten und einer Hall of Fame ([Retro Games](../../retro-games.md)) |
| **Linux (unkernel)** | Ein echtes Linux (Alpine oder Debian), das im Browser läuft: ein nach WebAssembly übersetzter Kernel mit eigenem Desktop, im Fenster (eine CPU) oder in einem eigenen Tab (mehrere CPUs). Sein Internet läuft über AuraGo (nur öffentliche Adressen). Der AuraGo-Agent kann darin Befehle ausführen, solange die Seite offen ist ([Linux (unkernel)](../../unkernel.md)) |
| **Newspaper** | Persönliche Tageszeitung: serverseitige Recherche mit geprüften Quellen, Ressorts, Archiv aller Ausgaben und optionaler E-Mail-/Telegram-Zustellung. Jede Ausgabe wird als unveränderliche Revision gespeichert, damit spätere Profiländerungen nicht stillschweigend ändern, was du gelesen oder verschickt hast ([Newspaper](../../newspaper.md)) |
| **Detective** | Gebundene Desktop-Recherchen mit einstellbarer Intensität, belegten Berichten und Export. Jeder Fall hat eine eigene Modellunterhaltung, Beweise, Berichtsrevisionen und einen Aktivitätsverlauf; die Recherche landet nicht im normalen Desktop-Chat ([Detective](../../detective.md)) |
| **Personal Radio** | Eigener Radiosender: Stationen mit Themen- und Musikauswahl, persönliche Audio-Bibliothek, Nachrichten und Sprachbeiträge ([Personal Radio](../../personal-radio.md)) |
| **RTL-SDR** | Empfang für einen RTL-SDR-Stick: Live-Abstimmung (analog und DAB+), Aufnahmen, Zeitpläne und automatische Spracherkennung (ASR). Der Server empfängt, nimmt auf und transkribiert, der Browser steuert und spielt ab ([RTL-SDR](../../rtl-sdr.md)) |
| **RuView** | Wi-Fi-Sensing (experimentell): Dashboard, Observatory und Pose Fusion für ESP32-CSI oder RSSI, plus Kalibrierung, Aufnahmen und Training — Anleitung in [Kapitel 30](30-ruview.md), Verwaltung in [Kapitel 8](08-integrations.md#ruview-wi-fi-sensing) |
| **Bluetooth** | Bluetooth-Adapter des Servers verwalten: suchen, koppeln (mit Zahlenvergleich), verbinden, vertrauen, entfernen und den Server sichtbar machen. Nur sichtbar, wenn der Server einen Adapter meldet; die Anbindung läuft über BlueZ, also unter Linux ([Bluetooth](../../bluetooth.md)) |
| **HA Switchboard** | Home-Assistant-Schalter als nostalgisches Pult mit Silberhebeln (nur ausgewählte `switch.*`-Entitäten) |
| **HomeDash** | Live-Dashboards für dein Zuhause und diesen Server: Sensoren, Schalter und Systemwerte auf einen Blick ([HomeDash](../../homedash-visual-system.md)) |
| **Tresor** | Browser-verschlüsselter Desktop-Safe: Einträge (Namen, Notizen, Dateien) liegen ausschließlich verschlüsselt in `data/tresor.db`; der Server sieht nur Ciphertext. Passwort plus Wiederherstellungsschlüssel, Versionen, automatisches Speichern von Notizen und Verriegeln beim Schließen |
| **Launchpad** | Verwaltete URL-Sammlungen als Desktop-App: Links mit Kategorien und Symbolen (Suche im Icon-Katalog, Icon-Download) |
| **God's Eye View** | Store-App: 3D-Globus auf Cesium-Basis im verwalteten Container. Der Store-Dialog nimmt optionale Provider-Keys (nur Vault) und erlaubte AuraGo-Ursprünge auf; Start/Stop bleibt im Store, das Fenster startet maximiert und erhält Mikrofon-Fähigkeit nur für sich selbst |

Jede App, die Dateien öffnet oder speichert, nutzt denselben Dateidialog. Er merkt sich zuletzt verwendete Ordner und den letzten Ordner jeder App, zeigt deine Favoriten (dieselben wie im Dateimanager), durchsucht den aktuellen Ordner und seine Unterordner (**Strg+F**) und zeigt eine Vorschau für Bilder, Audio, Video und Text. Nutze die Pfeiltasten, Enter und Escape; **Alt+Pfeil nach oben** wechselt in den übergeordneten Ordner. Ziehe Dateien auf die Liste, um sie in den aktuellen Ordner hochzuladen. Upload-Felder in Apps öffnen denselben Dialog, sodass du eine Datei aus dem Virtuellen Desktop oder eine Datei von diesem Gerät wählen kannst.

Noisemaker hat KI-Helfer. **Song vorschlagen** füllt Idee, Stil, Titel und Songtext aus. Das KI-Menü der Songtexte kann Songtexte schreiben oder fortsetzen, den Refrain eingängiger machen, ihn kürzen, Reime und Fluss verbessern, eine Bridge ergänzen oder einen eigenen Wunsch umsetzen. **Tags prüfen** prüft die Abschnitts-Tags im Songtext wie [Verse] und [Chorus] gegen das, was der aktive Anbieter versteht (ACE-Step oder MiniMax), und **Mit KI korrigieren** behebt genau die gefundenen Punkte. MiniMax nimmt höchstens 3500 Zeichen Songtext an. Jede KI-Änderung lässt sich über **Rückgängig** in der Rückgängig-Leiste zurücknehmen. **Variante vorschlagen** im Kontextmenü der Bibliothek erzeugt eine neue Fassung auf Basis eines Titels. Die KI-Helfer nutzen das Chat-LLM nur, wenn auf eine Schaltfläche geklickt wird.

Deep Dives zu den neueren Apps: [FindIt](../../findit.md), [Kaggle](../../kaggle.md), [Local Wikipedia](../../local-wikipedia.md), [Synth Studio](../../synth-studio.md), [AuraGolf](../../minigolf.md), [Retro Games](../../retro-games.md), [TubeWatch](../../tubewatch.md), [Runenpfad](../../runenpfad.md), [AuraPinball](../../pinball.md), [Chibi Sensei](../../chibi-sensei.md), [Beyond](../../beyond.md), [WasBas](../../wasbas.md), [SystemGuard](../../systemguard.md), [TurboFlash](../../turboflash.md), [Disk Management](../../desktop-disk-management.md), [Forma Studio](../../forma-studio.md), [SVG Magic](../../svg-generator.md), [Newspaper](../../newspaper.md), [Detective](../../detective.md), [Personal Radio](../../personal-radio.md), [RTL-SDR](../../rtl-sdr.md) und [Bluetooth](../../bluetooth.md); die Einrichtungsschalter für FindIt, Kaggle und die lokale Wikipedia stehen in [Kapitel 7](07-configuration.md).

#### Homepage Studio: Baukasten

Öffne **Baukasten** in der Werkzeugleiste von Homepage Studio, um eine Website ohne Agent visuell zu bearbeiten. Freie Abschnitte setzen ihre Elemente überall auf die Fläche, mit Hilfslinien zum Einrasten und Abstandsangaben. Im Panel **Bausteine** findest du die Elemente und eine Bibliothek mit 23 fertigen Abschnitten. Das Layout für Handy und Tablet ist automatisch, bis du auf diesem Gerät etwas änderst. Nicht gespeicherte Arbeit bleibt als lokaler Entwurf im Browser erhalten und wird nach einem Neuladen wieder angeboten. Die vollständige Anleitung mit allen Tastenkürzeln steht in [Verwaltete Websites](../../homepage-ledger.md#build-a-website-without-the-agent).

#### Homepage Studio: Änderungen in der Vorschau markieren

Wähle in der Vorschau-Leiste **Seite annotieren** (Stift-Symbol). Die Schaltfläche ist deaktiviert, solange keine Vorschau verfügbar ist. AuraGo erfasst die Seite in der Breite des gewählten Geräts (1280, 768 oder 390 px) und zeigt sie als Standbild. Klicke ein Element an oder ziehe über einen Bereich, schreib, was sich ändern soll, und drück Enter. Ein leerer Kommentar verwirft die Markierung. Jede Markierung bekommt eine Nummer und erscheint als Chip über dem Chat-Eingabefeld. Du kannst bis zu 20 Markierungen setzen.

Mit deiner nächsten Nachricht gehen die Markierungen mit: Der Agent bekommt deine Kommentare, die nummerierten Ausschnitte und die Element-Details (Selektor, Text, Attribute, Position). Du kannst die Markierungen auch ohne Nachrichtentext senden. Die gesendete Nachricht listet deine Kommentare nummeriert auf und zeigt ein Vorschaubild der markierten Seite.

Mit **Seitenpfad** und **Neu erfassen** markierst du eine Unterseite. Wenn Markierungen vorhanden sind, fragt Neu erfassen vorher nach und verwirft sie dann. **Fertig** kehrt zur Live-Vorschau zurück und behält die Markierungen als Chips.

Per Tastatur wechseln Tab und Umschalt+Tab zwischen den Elementen der Seite, und Enter setzt eine Markierung am markierten Element. Nach dem letzten Element geht Tab weiter zu **Seitenpfad**, **Neu erfassen** und **Fertig**. Esc schließt zuerst das offene Kommentarfeld; ein zweites Esc beendet den Annotationsmodus. Entf auf einem Chip löscht dessen Markierung.

AuraGo erfasst die lokale Vorschau und öffentliche Deployments. Markierungen werden verworfen, wenn du das Ziel wechselst. Bei einem Deployment-Ziel verwirft auch der Wechsel zu einer anderen Website sie. Markierungen werden nicht gespeichert; nach einem Neuladen der Seite sind sie weg.

### Speicherplatz im Docker Manager freigeben

Öffne **Docker Manager → Aufräumen** und wähle einen Host. Unter **Ungenutzte Images** findest Du auch heruntergeladene Images mit Tag. Ein gestoppter Container zählt als Nutzer seines Images. Wähle einzelne Images oder alle Images auf der sichtbaren Seite aus, prüfe ihre Gesamtgröße und bestätige das Löschen. Gemeinsam genutzte Schichten können den tatsächlichen Platzgewinn verringern.

Über die Kategorieauswahl kannst Du auch gestoppte Container, ungenutzte lokale Netzwerke und Volumes aufräumen. Beim Entfernen eines Containers gehen Änderungen in seiner beschreibbaren Schicht verloren. Seine Volumes bleiben erhalten. Um die Daten eines Volumes zu löschen, wähle es aus und gib seinen Namen ein. Anschließend siehst Du das Ergebnis für jeden Eintrag. Im Nur-Lese-Modus kannst Du die Vorschau öffnen.

### Retro-Net im Terminal

**Retro-Net** verwandelt das Desktop-Terminal in ein Wählerverzeichnis für Textdienste, die noch online sind: Telnet-Bulletin-Boards, Commodore-64-Boards, Multi-User-Dungeons, Telehack, eine ASCII-Weltkarte, die Star-Wars-ASCII-Animation, den Free Internet Chess Server und einige anonyme SSH-Spiele. Du wählst einen Eintrag, das Terminal „wählt" mit kurzer Modem-Sequenz, und die Sitzung läuft im gewählten CRT-Stil.

- Standardmäßig aktiviert (`virtual_desktop.retronet_enabled`); Schalter: **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → „Retro-Net im Terminal". Braucht einen aktivierten Desktop; Read-only-Modus deaktiviert es.
- Jede Verbindung läuft über den AuraGo-Server — Dienstbetreiber sehen dessen öffentliche IP. Telnet ist unverschlüsselt: gib niemals ein Passwort ein, das du anderweitig nutzt (das Terminal erinnert nach jedem `CONNECT` daran).
- Der Server wählt nur Verzeichnis-Einträge per ID, niemals Host/Port aus dem Browser, und verweigert private/reservierte Zieladressen sowie Mail-Ports (25, 465, 587).
- Sitzungsbytes werden nie geloggt; das Desktop-Audit-Log protokolliert Verbindungsversuch, aufgelöstes Ziel, Ergebniscode, Dauer und Bytezähler.

Details: [Retro-Net-Deep-Dive](../../retro-net.md) und [Kapitel 8](08-integrations.md).

### Quick Connect

**Quick Connect** öffnet SSH-Terminals, VNC- und RDP-Desktops und serielle Konsolen in einem Fenster; ein Dateien-Tab übernimmt die Dateiübertragung. Die Seitenleiste zeigt deine Geräte und seriellen Profile, der Hauptbereich die laufende Sitzung.

- **Server hinzufügen:** Klicke in der Seitenleiste auf **+** oder wähle **Datei → Server hinzufügen**. Fehler stehen direkt am falschen Feld; der Port muss zwischen 1 und 65535 liegen.
- **Suchen und verbinden:** `/` springt in das Suchfeld; ist die Geräteliste ausgeblendet, blendet `/` sie vorher ein. Pfeil nach unten wechselt in die Liste, die Pfeiltasten wählen eine Zeile, Pos1 und Ende springen zur ersten und letzten Zeile. Enter im Suchfeld verbindet das erste passende Gerät, Enter auf einer gewählten Zeile verbindet dieses Gerät. Läuft noch eine andere Sitzung, fragt Quick Connect, bevor sie beendet wird; wählst du das Gerät der laufenden Sitzung, holt Quick Connect diese einfach wieder nach vorn. Escape leert ein gefülltes Suchfeld und schließt Dialoge.
- **Statusleiste:** Unter der Sitzung stehen Verbindungszustand, Protokoll, Ziel (zum Beispiel `Benutzer@Host:22`), die Sitzungsdauer, sobald die Verbindung steht, und bei SSH die Terminalgröße. Der Zustand heißt bei allen Protokollen **Bereit**, **Verbinde**, **Verbunden**, **Getrennt** oder **Fehler**.
- **Geräteliste und Sitzung:** Bis 600 Pixel Fensterbreite, also auf dem Handy oder in einem schmalen Fenster, wechseln sich Geräteliste und Sitzung ab. Ein Klick auf ein Gerät zeigt seine Sitzung. Die Schaltfläche **Geräte** in der Statusleiste wechselt zwischen beiden. In breiteren Fenstern blendet **Geräte** die Liste ein oder aus, und Quick Connect merkt sich die Wahl. **Ctrl+Shift+L** macht dasselbe.
- **Trennen:** **Trennen** beendet SSH-, VNC-, RDP- und serielle Verbindungen, auch während des Verbindens. Die letzte Ausgabe bleibt lesbar. Danach bietet Quick Connect **Erneut verbinden** an, nach einer abgelehnten Anmeldung außerdem **Bearbeiten**.
- **Terminal (SSH und seriell):** Rechtsklick auf das Terminal oder die Schaltfläche **Terminal-Menü** über dem Terminal öffnet ein Menü mit Kopieren, Einfügen, Alle auswählen, Im Terminal suchen, Schriftgröße und Trennen. Diese Tasten wirken im Terminal:

| Taste | Wirkung |
| --- | --- |
| Ctrl+Shift+C / Ctrl+Shift+V | Kopieren / Einfügen |
| Ctrl+C | Kopiert, wenn Text markiert ist, und hebt die Markierung auf. Ohne Markierung sendet Ctrl+C wie gewohnt einen Abbruch an das Programm. |
| Ctrl+Shift+F | Im Terminal suchen |
| Ctrl+Plus, Ctrl+Minus, Ctrl+0 | Schrift vergrößern, verkleinern, Standardgröße |
| Ctrl+Shift+L | Geräteliste ein- oder ausblenden |
| Ctrl+Shift+E | Dateien-Tab öffnen |
| F5, Ctrl+N | Gehören dem Programm im Terminal, zum Beispiel `mc` oder `htop`. |

Im Suchfeld führt **Enter** zum nächsten älteren Treffer, **Shift+Enter** zum neueren. **Escape** schließt die Suche und gibt den Fokus wieder dem Terminal. Die Schriftgröße gilt für SSH- und serielle Terminals und bleibt in diesem Browser gespeichert. Auf dem Mac gelten **⌘C** und **⌘V** wie in jeder App; **⌘F** öffnet die Suche, **⌘+**, **⌘-** und **⌘0** ändern die Schrift.

- **Phosphor-Schalter:** Der Knopf rechts in der Statusleiste wechselt zwischen **Auto → Grün → Bernstein → Eis**. Auto übernimmt die Akzentfarbe des Desktop-Themes; Grün, Bernstein und Eis bleiben in jedem Theme gleich. Die Wahl wird in diesem Browser gespeichert, offene Terminals wechseln sofort.
- **Dateien-Tab:** Bei SSH-Geräten wechselst du mit zwei Knöpfen in der Werkzeugleiste zwischen dem persönlichen Ordner und dem gesamten Dateisystem; RDP-Geräte bleiben beim persönlichen Ordner beziehungsweise bei der Freigabe. Die Systemordner `/etc`, `/root`, `/proc`, `/sys`, `/dev`, `/run` und `/var/run` sind gesperrt, außer sie liegen in deinem persönlichen Ordner. Der Tab merkt sich den zuletzt geöffneten Ordner je Gerät, solange das Fenster offen ist. Gibt es eine Datei schon, fragt Quick Connect, ob sie überschrieben werden soll, beim Hochladen mehrerer Dateien einmal für alle (auch „Nur neue Dateien“ ist möglich). Uploads laufen nacheinander mit Fortschrittsanzeige weiter, auch wenn du den Tab wechselst oder ein anderes Gerät verbindest; jede Zeile lässt sich abbrechen. Schließt du währenddessen das Fenster, fragt Quick Connect vorher. Eine Datei darf höchstens 50 MiB groß sein, Ordner lassen sich nicht hochladen oder kopieren.
- **Remote Control installieren…:** Rechtsklick auf ein SSH-Gerät installiert AuraGo Remote darauf oder aktualisiert eine bestehende Installation. Der Dialog prüft das Gerät zuerst per SSH und zeigt System, Rechte und Server-Adresse. Details: [Remote Control, Installation aus Quick Connect](../../remote-control.md#install-from-quick-connect) (englisch).
- **Verbindungsziel:** Die eigene IP-Adresse oder der Hostname des Geräts hat immer Vorrang. Der Host aus den verknüpften Zugangsdaten gilt nur, wenn das Gerät keine Adresse hat, und der Gerätename, wenn beides fehlt. So können mehrere Server dieselben Zugangsdaten nutzen.
- **Anmeldung im Terminal:** Ein SSH-Gerät braucht kein gespeichertes Passwort. Fehlt es, wird das Passwort oder der Schlüssel abgelehnt oder verlangt der Server einen weiteren Schritt wie einen Einmalcode, fragt das Terminal dich danach. Deine Eingabe gilt nur für diese Verbindung und wird nicht gespeichert. Der Dateien-Tab und die Installation von Remote Control brauchen ein gespeichertes Passwort oder einen Schlüssel und können keinen Einmalcode beantworten.
- **Zugangsdaten:** VNC-Zugangsdaten brauchen keinen Benutzernamen. SSH akzeptiert Passwörter und private Schlüssel ohne Passphrase; ein passphrasegeschützter oder PuTTY-Schlüssel wird abgelehnt und nie als Passwort an den Server gesendet.
- **Sitzungsgrenzen:** Ein SSH-Terminal wird nach `virtual_desktop.remote_idle_timeout_minutes` (Standard 5) ohne Terminalausgabe und ohne Eingabe geschlossen, laufende Ausgabe wie `tail -f` hält es also offen, außerdem nach `virtual_desktop.remote_max_session_minutes` (Standard 60). Der Server nennt den Grund, bevor er die Sitzung schließt.

Details zu seriellen Verbindungen: [Quick Connect: serieller Zugriff](../../quick-connect-serial.md).

### Personal Radio

**Personal Radio** ist eine eingebaute Desktop-App für deinen eigenen Radiosender: importierte und/oder generierte Musik, thematische Moderation durch das konfigurierte LLM und optional recherchierte Nachrichten über die aktive Sprachausgabe. Vier Setup-Seiten: **Station** (Name, Themes, Sprache, Moderationsstil, Frequenz), **Musik** (lokal, generiert oder gemischt; gewichtete Genres als `Jazz:2` pro Zeile, Stimmung, Gesang, Tempo 30–300 BPM), **Nachrichten** (aus, alle 30 oder 60 Minuten; international, national, regional) und **Betrieb** (Start-Reserve, Rotation, Bibliotheksziel, Speicher- und Tageslimits). Eine Station muss gestoppt sein, bevor du ihr Profil änderst oder löschst. Das bestehende Internet-Radio bleibt eine separate App.

Details: [Personal-Radio-Deep-Dive](../../personal-radio.md) und [Kapitel 8](08-integrations.md).

### Animated Personas in Live Speech

Webchat und Desktop **Live Speech** teilen sich ein kompaktes animiertes Persona-Panel: Die gewählte Persona hört zu, denkt und bewegt beim Vorlesen der Assistenten-Antwort den Mund. Statische Chat-Avatare und die bestehenden Sprach-Session-Regler bleiben unberührt. Die Animationen sind lokal mitgelieferte Rive-Dateien — je Persönlichkeit eine (u. a. Butler, Silber, Manager, Kommandantin, Professor, Vampir, Assistentin, Punk, Terminator); `custom` behält sein statisches Bild. Asset-Katalog und technischer Vertrag: [Animated-Personas-Deep-Dive](../../animated-personas.md).

### Widgets

Über den Widget-Drawer lassen sich Widgets wie Systemmonitor, Uhr, Wetter und Chat anheften. Das optionale Widget **builtin-meshcore** ist standardmäßig ausgeblendet und zeigt die neuesten MeshCore-Gespräche nur lesend. Weitere optionale Widgets: persistente **Klebezettel** (Papier-Notizen mit Raster-Ausrichtung und gemeinsamer Breite), das read-only **Fritz!Box-Widget** (Verbindungs-/WAN-Status, Traffic, Geräte und Telefonie mit Pager), das opt-in **Drucker-Widget** (Status und Kamerabild des konfigurierten 3D-Druckers) und die wachsende Desktop-Pflanze **Leafy** (gießen, düngen, Ranken schneiden). Der animierte Desktop-Pet (OpenPets) wird über die Desktop-Einstellungen (`pet.enabled`) gesteuert und spiegelt den Agentenzustand in Animationen wider. Eine zweite Einstellung, `pet.always_on_top`, ist standardmäßig aus: Der Pet liegt dann unterhalb der Fenster-Ebene, und mit eingeschalteter Option hebt sich die Pet-Ebene über die Fenster. Der Pet-Picker bietet außerdem **Punk 3D**, einen 3D-Begleiter mit Skin und dreißig lokal mitgelieferten Mesh2Motion-Bewegungen, der dem Zeiger folgt und auf die Arbeitsereignisse des Agenten reagiert.

### Hinweise zum Software Store

Der Software Store nutzt vollständig von AuraGo verwaltete Docker-Container. Apps können Zugangsdaten über den Vault bereitstellen, Operationsfortschritt anzeigen und Open-Links für konfigurierte Ports liefern. Arcane nutzt einen Docker-Socket-Proxy-Companion für Docker-Verwaltungszugriff. Dozzle und der Beszel-Agent erreichen Docker nur über schreibgeschützte Socket-Proxy-Companions. Diese Proxys und der Proxy von Arcane laufen ohne Linux-Capabilities; das gilt ab ihrer nächsten Installation oder ihrem nächsten Update. Termix bringt einen `guacd`-Companion-Container für RDP/VNC mit und unterstützt zusätzlich SSH- und Telnet-Verwaltung über die eigene Web-UI.

Ein **Update** im Store behält die bisherigen Container gestoppt und in `<name>.prev` umbenannt, bis die neue Version läuft. Schlägt das Update fehl, stellt AuraGo diese Container unverändert wieder her; nach einem erfolgreichen Update entfernt es sie.

Eine fehlgeschlagene **Installation** entfernt nur, was diese Installation angelegt hat. Daten-Volumes, Vault-Geheimnisse und Workspace-Dateien, die eine frühere Deinstallation behalten hat, bleiben erhalten und werden bei der nächsten Installation wieder verwendet. Belegt ein Container, den der Software Store nicht angelegt hat, bereits den Namen, den die App braucht, stoppt die Installation, bevor sie einen Container anlegt, und nennt den Container; benenne ihn um (zum Beispiel `docker rename <name> <name>-old`) oder entferne ihn und installiere dann erneut.

### Sounds

UI-Sounds für den Virtual Desktop sind **opt-in** und **standardmäßig aus**. Unter **Einstellungen → Sound** kannst du sie aktivieren, eines von **sechzehn** synthetischen Themes wählen (Kristall, Holz, Analog, Werkstatt, Wasser, Amiga, Cyberpunk, Black Gloss, Crazy, Lollipop, Organic, Elektronische Träume, Windows XP, Grüner Schleim, Voxelwelt, Orbit) oder **Dem Desktop-Theme folgen**, die Master-Lautstärke regeln und Kategorien für Fenster, Benachrichtigungen, Navigation sowie Dateien/Dialoge einzeln schalten. Mit **Anhören** auf einer Theme-Karte hörst du eine Vorschau, ohne die gespeicherte Auswahl zu ändern. Vor der ersten Wiedergabe braucht der Browser-Tab eine normale Nutzergeste; während Session-Restore und bei ausgeblendetem Tab bleiben die Sounds stumm.

### Wallpaper

Der Virtual Desktop bietet **einundzwanzig Standbild-Hintergründe** (u. a. Gruppenfoto, Aurora, Mitternacht, Schiefer, Glut, Wald, Alpenglühen, Stadtregen, Ozeanklippe, Aurora-Glas, Nebelfluss, Papierwellen, Das Dock, Dimension, Elektronische Träume, Grüner Schleim, Minimal, Orbit, Papiertheater, Voxelwelt und Windows XP Bliss) plus vier **opt-in animierte** Wallpaper: **Silk Flow** und **Firefly Dusk** (ruhig) sowie **Neon Overdrive** und **Fractal Trip** (lebhaft). Standard-Hintergrund ist **Gruppenfoto**. Die animierten Wallpaper laufen als Shader auf einer eigenen WebGL-Leinwand hinter der gesamten Oberfläche, rendern unterhalb der Geräteauflösung, pausieren bei ausgeblendetem Tab, verdecktem Vollbildfenster oder Bildschirmschoner und zeigen ein Standbild, wenn das System reduzierte Bewegung wünscht. **City Rain** erweitert das Standbild um einen Tropfen-Effekt, der den Hintergrund real bricht (WebGL2 mit Fallback).

### Bildschirmschoner

Der Virtual Desktop hat einen **optionalen** Bildschirmschoner, der **standardmäßig aus** ist. Unter **Einstellungen → Bildschirmschoner** kannst du ihn aktivieren, die Leerlaufzeit (1 Minute bis 1 Stunde) festlegen und eine Szene wählen:

- **Tiefsee** – biolumineszente Quallen und ein gleitender Mantarochen in 3D (Three.js mit in Blender erstellten Modellen).
- **Ereignishorizont** – ein raygetracetes Schwarzes Loch, dessen Gravitation das Sternenlicht um eine glühende Akkretionsscheibe krümmt.
- **Nordlicht** – Polarlichtvorhänge über verschneiten Gipfeln, gespiegelt in einem stillen See.
- **Flüssige Tinte** – eine echte GPU-Strömungssimulation, die leuchtende Tinte durch die Dunkelheit wirbelt.
- **Sternenstaub-Uhr** – Hunderttausende Partikel formen die aktuelle Uhrzeit und ab und zu das AuraGo-Logo.
- **Zufällig** – bei jedem Start eine andere Szene.

Mit **Vorschau** auf einer Szenenkarte siehst du die Szene sofort. Das optionale Uhr-Overlay zeigt Uhrzeit und Datum und wandert langsam, um den Bildschirm zu schonen. Jede Mausbewegung, jeder Klick, Tastendruck oder jede Berührung bringt dich zurück zum Desktop; diese Eingabe wird nicht an den Desktop weitergereicht. Der Bildschirmschoner sperrt die Sitzung nicht.

Er startet nicht, solange der Browser-Tab ausgeblendet ist, ein Fenster im Vollbild läuft, ein Video mit Ton spielt, ein Anruf klingelt oder ein eingebetteter Fernbildschirm (VNC, Container-Konsole) den Tastaturfokus hat. Das Rendering passt seine Auflösung an die GPU an, pausiert in ausgeblendeten Tabs, gibt beim Aufwachen alle GPU-Ressourcen frei und zeigt ein Standbild statt der Animation, wenn das System reduzierte Bewegung wünscht oder WebGL nicht verfügbar ist. Die Einstellung gilt – wie die übrigen Desktop-Einstellungen – für die gesamte Installation.

### Themes

- **Chat:** 13 Themes, darunter Ocean, Sandstorm, ThreeDee, das **Black-Matrix**-Theme (eine Regenstadt aus Code), das **Dark-Sun**-Theme (eine Sternwarte am Lavameer unter ewiger Sonnenfinsternis), das **Papyrus**-Theme (eine altägyptische Malerei, die auf ihrem Blatt lebendig wird), das **8bit**-Theme (ein Pixelabenteuer, in dem der Gopher durch eine Landschaft läuft, deren Licht der Uhrzeit folgt), das **Cyberwar**-Theme (ein Lagezentrum mit Weltkarte, Radar und Schutzschild), das **Retro-CRT**-Theme (ein Röhrenterminal von 1983, dessen Leuchtfarbe Du am Drehknopf zwischen Grün, Bernstein und Weiß umschaltest), das **Galaxy**-Theme (ein Forschungsschiff am Ereignishorizont eines Schwarzen Lochs) und das **Lollipop**-Theme (ein Bonbontal mit Schokoladenfluss, Gummibärchen und Keksbahn). 8bit, Sandstorm, Papyrus, Dark Sun, Black Matrix, Cyberwar, Retro CRT, Galaxy und Lollipop reagieren auf den Chat.
  - **Cyberwar** zeigt eine flache Weltkarte. Dein Standort ist die Stadt deiner Zeitzone im Browser; sie wird nicht übertragen. Eine gesendete Nachricht geht als Lichtbogen hinaus, die Antwort kommt als Welle zurück, jedes Werkzeug des Agenten bekommt einen grünen Bogen, und Fehler zerschellen rot am Schutzschild. Die Leiste rechts zeigt echte Werte: Verbindung, Token, Kosten, Auslastung, Netzwerk und die letzten Werkzeugaufrufe. Die Bedrohungsanzeige steigt bei fehlgeschlagenen Werkzeugen und bei Verbindungsverlust. Die Städte und Angriffe auf der Karte sind reine Animation. Bei reduzierter Bewegung steht die Karte still.
  - **Dark Sun** zeigt eine Sternwarte am Lavameer: eine Küste aus schwarzem Basalt unter einer Sonne, die immer verfinstert bleibt, und einen Gopher-Titanen, der eine riesige Armillarsphäre aus Bronze trägt. Höhe und Farbe der Sonne folgen deiner Uhr, vom kupfernen Morgen über den weißgoldenen Mittag und den blutroten Abend bis zur kalten Nacht mit Sternen und Polarlicht. Wenn du eine Nachricht sendest, fängt die Linse einen Strahl der Korona, und Raben fliegen auf. Arbeitet der Agent, drehen sich die Ringe, ihre Zeichen glühen, und jedes gestartete Werkzeug entzündet eine Feuerschale; ein fehlgeschlagenes bläst eine aus. Mit der fertigen Antwort blitzt der Diamantring auf. Bei einem Fehler bricht die Sonne aus, der Himmel wird rot, und es regnet Asche. In ruhigen Zeiten ziehen Raben oder ein Komet vorbei. Bei reduzierter Bewegung steht das Bild still, ohne WebGL2 erscheint ein Standbild.
  - **Black Matrix** zeigt eine verregnete Stadt in 2D, die ganz aus fallendem Code besteht. Rund um den Gopher mit seinem Regenschirm ist sie wirklich: grüne Dämmerung, warm erleuchtete Fenster, Pfützen. Bewegst du den Mauszeiger, öffnet sich auch dort der Code. Licht und Zahl der erleuchteten Fenster folgen deiner Uhr. Wenn du eine Nachricht sendest, steigen ihre Buchstaben leuchtend in den Code auf. Arbeitet der Agent, fällt der Code schneller, und eine Hochbahn fährt vorbei; jedes gestartete Werkzeug schaltet das passende Neonschild ein, bei einem fehlgeschlagenen brennt es durch. Mit der fertigen Antwort öffnet sich der Code, und die ganze Stadt wird für einen Moment wirklich. Bei einem Fehler fällt der Strom aus, bis die Lichter Haus für Haus zurückkehren. In ruhigen Zeiten kommen eine Katze, Spaziergänger, ein Motorroller, Tauben, ein Luftschiff oder ein Gewitter vorbei. Bei reduzierter Bewegung steht das Bild still, ohne WebGL2 erscheint ein Standbild.
  - **Sandstorm** zeigt eine gemalte Wüste in 2D: Dünen ziehen in mehreren Ebenen vorbei, und der Gopher steuert ein Segelschiff durch den Sand. Das Licht folgt deiner Uhr, vom Morgengrauen über den hellen Mittag und den glühenden Abend bis zur Sternennacht mit brennenden Laternen. Wenn du eine Nachricht sendest, fliegt der Falke los. Arbeitet der Agent, wächst am Horizont eine Sturmwand, die Segel füllen sich, und das Schiff wird schneller; jedes gestartete Werkzeug lässt einen Sanddelfin springen, jedes erfolgreiche zündet eine Laterne an. Fehler bringen Blitz und Donner, und mit der fertigen Antwort klart es auf. In ruhigen Zeiten ziehen eine Karawane, ein Wüstenwal oder ein fernes Schiff vorbei. Bei reduzierter Bewegung steht das Bild still, ohne WebGL2 erscheint ein Standbild.
  - **Papyrus** zeigt eine altägyptische Malerei in 2D auf echtem Papyrus: den Nil mit Booten, Fischen und Nilpferd, Pyramiden und Tempel und den Gopher als Schreiber mit seiner Katze. Die Sonnenbarke zieht nach deiner Uhr über den Himmel; nachts wölbt sich die Sternengöttin Nut über das Land, und die Lampe brennt. Wenn du eine Nachricht sendest, trägt ein Ibis sie fort. Arbeitet der Agent, schreibt der Gopher Hieroglyphen in die Spalten; jedes gestartete Werkzeug bringt einen Gabenträger, jedes erfolgreiche legt eine Gabe ab, und bei einem fehlgeschlagenen zerbricht der Topf. Ein Fehler kippt das Tintenfass um, die fertige Antwort bekommt ein Siegel. In ruhigen Zeiten kommen ein Skarabäus, ein Krokodil, Ibisse oder ein Falke vorbei. Bei reduzierter Bewegung steht das Bild still, ohne WebGL2 erscheint ein Standbild.
  - **Ocean** zeigt ein lebendiges Aquarium hinter dem Chat: ein Korallenriff, auf das von oben Sonnenstrahlen fallen, Riff- und Schwarmfische, dazu Manta, Haie und Schildkröte, die vorbeiziehen, und hin und wieder ein Walhai. Eine gesendete Nachricht lässt von unten eine Blasenwolke aufsteigen, und wenn eine gestreamte Antwort fertig ist, zieht ein Lichtband über das Wasser. Während der Assistent arbeitet, schwimmen die Tiere bis zu etwa ein Drittel schneller. Bei reduzierter Bewegung im System und ohne WebGL2 bleibt ein Standbild.
  - **ThreeDee** zeigt zwei animierte Roboter, die nachts auf einem Neonmeer kämpfen: eine spiegelnde Wasserfläche mit einem leuchtenden Gitter, aus der zeitweise die Buchstaben AURA GO aufsteigen, Kristallberge links (türkis) und rechts (violett), ein Ringplanet, Polarlicht und die Milchstraße. Der weiße Roboter schwebt auf einem Triebwerk, der rote steht auf zwei Triebwerken, die Wasser hochwerfen; Kopf und Arme bewegen sich, beim roten auch die Beine, und die Gesichter ändern sich mit der Lage. Sie kämpfen mit Lasern, Plasma, Raketen, Granaten, einem Dauerstrahl, Schilden, Teleport, Rammstoß, Fassrolle, treibenden Minen und brennenden Ölflecken. Wenn du eine Nachricht sendest, wenn eine Antwort eintrifft oder ein Fehler auftritt, reagieren die Roboter mit einer Geste, und bei einem Fehler flackert zusätzlich das Gitter. Während du tippst, blicken sie zum Chat, und nach etwa einer Minute ohne Aktivität legen sie eine Waffenruhe ein. Ohne WebGL, auf Bildschirmen unter 768 px und bei reduzierter Bewegung ersetzt ein Standbild die Szene.
  - **Klanglandschaft:** Ein Knopf im Header neben dem Lautsprecher öffnet das Panel der Klanglandschaft. Er erscheint nur in Themes mit einer Klanglandschaft, derzeit Ocean, ThreeDee, Galaxy, Lollipop, Cyberwar, Retro CRT, 8bit, Sandstorm, Papyrus, Dark Sun und Black Matrix. Sie ist standardmäßig aus. Das Panel hat den Schalter und vier Regler: Gesamtlautstärke, Atmosphäre (die Umgebungsschicht), Musik und Effekte (die Klänge wie Walgesang, die Duell-Geräusche von ThreeDee und die Töne im Chat). Der Klang wird leiser, solange Sprache oder anderer Ton läuft, und bleibt stumm, solange das Mikrofon offen ist oder Echtzeit-Sprache läuft. Er spielt nur in einem Tab, dem zuletzt genutzten. Nach dem Neuladen braucht der Browser einen Klick oder einen Tastendruck, bevor Ton starten darf. Die Einstellung wird in diesem Browser gespeichert.
  - **Theme-Optik** gibt jedem Theme seinen eigenen optischen Hintergrund: Eine gemeinsame WebGL-Schicht malt das Licht des aktiven Themes hinter die Nachrichten, und sowohl die Web-Chat-Seite als auch das Agent-Chat im Desktop rendern sie. Jedes Theme liefert nur sein eigenes Rezept (Palette, Effekt, Intensität, Tempo und Mischung); das Standard-Theme bleibt eine schlichte Fläche, reduzierte Bewegung zeichnet ein einzelnes Standbild, und ohne WebGL-Kontext bleibt die schlichte Fläche stehen.
- **Virtual Desktop:** **16 Themes**. **Standard** (Windows-/Ubuntu-artige Produktivitätsoberfläche mit Taskbar), **Fruity** (Apple-inspiriert mit Dock und Topbar), **Amiga**, **Cyberpunk**, **Black Gloss**, **Crazy**, **Lollipop**, **Organic**, **Elektronische Träume**, **Windows XP**, **Grüner Schleim**, **Voxelwelt**, **Orbit**, **Dimension**, **Giger** und **Minimal**. Das Theme legt Farbschema, Fensterdekoration, Taskbar beziehungsweise Dock und die Cursor-Optik fest.

## Mission Control

Geplante Aufgaben und vorbereitete Prompts — **nicht** Eggs und Nests. Die findest du unter [Invasion Control](12-invasion.md).

Die App ist eine zweigeteilte Werkbank:

- **Links: Missionsliste.** Gruppiert in *Läuft gerade*, *Wartet* und *Missionen*. Suche, Filter (alle / manuell / geplant / ausgelöst / Flows / Fehler) und Sortierung (Name, letzter Lauf, nächster Lauf, Priorität) sitzen in der Werkzeugleiste. Fährst du über eine Zeile, erscheint ein *Jetzt ausführen*-Knopf; ein Rechtsklick öffnet das vollständige Menü. Mit den Pfeiltasten bewegst du die Auswahl, `Enter` springt in die Details, `Entf` löscht. Ziehe den Trenner, um die Liste breiter oder schmaler zu machen, oder blende sie mit `Strg+B` aus.
- **Rechts: Details.** Der Kopf zeigt den Zustand der Mission, wann sie läuft und die wichtigste Aktion — *Jetzt ausführen*, *Lauf abbrechen* (lokale Missionen) oder *Aus Warteschlange entfernen*. Der Tab **Übersicht** zeigt die Aufgabe, nächsten und letzten Lauf, Anzahl der Läufe, Ausführungseinstellungen, den vorbereiteten Kontext und die letzte Ausgabe (mit Kopieren). Der Tab **Verlauf** listet vergangene Läufe mit Auslöser, Dauer und Ergebnis; klicke einen Lauf an, um seine Ausgabe zu lesen. Filtere nach Erfolg, Fehlern oder abgebrochenen Läufen.
- **Editor.** *Neue Mission* (`Strg+N`), *Bearbeiten* (`Strg+E`) und *Duplizieren* (`Strg+D`) öffnen den Editor im rechten Bereich. Er hat drei Abschnitte: *Aufgabe* (Name, Beschreibung, aktiv), *Wann ausführen* (manuell, geplant mit einem Zeitplan-Baukasten in Klartext oder einer der gruppierten Auslöser mit seinen Einstellungen) und *Ausführung* (Priorität, lokales oder entferntes Ziel, Sperre, automatische Vorbereitung, Cheatsheets — eingeklappt, solange nichts davon in Benutzung ist). Felder mit Problemen werden nach dem ersten Speicherversuch markiert und verschwinden, sobald du sie korrigierst. Ungespeicherte Änderungen sind geschützt, wenn du die Mission wechselst oder das Fenster schließt.

Die Statusleiste zeigt, wie viele Missionen es gibt, wie viele laufen oder warten, den nächsten geplanten Lauf und ob Live-Updates verbunden sind. Unter 720 px Breite wechselt die App in eine einspaltige Ansicht mit einem Knopf *Zurück zur Liste*.

Flows aus EasyDrag tragen das Abzeichen *EasyDrag*; bei ihnen ersetzt **In EasyDrag öffnen** das *Bearbeiten*, und **Neuer Flow** öffnet EasyDrag ([Kapitel 24](24-easydrag.md)).

Details zu Auslösern, Zeitplänen, Remote-Ausführung und der REST-API stehen unter [Missionen](11-missions.md).

## Looper

Looper ist eine eigene Desktop-App für eine kurze, zielgetriebene Agentenschleife. Du beschreibst das fertige Ergebnis, den Arbeitsschritt jeder Runde und wie die Schleife das Artefakt bewerten soll. Ein optionaler Abschluss kann die Datei auf dem Desktop öffnen.

Jede Runde arbeitet am Artefakt, danach bewertet ein tool-freier Review den Arbeitsbericht. Liefert die Bewertung keinen verwertbaren Score, zählt das nicht als Punktzahl 0: Die Runde wird als „Kein Score“ markiert, fließt nicht in die Stillstandserkennung ein, und drei solche Runden in Folge beenden den Lauf mit einer Fehlermeldung, statt Budget zu verbrennen. Schreibt ein Arbeitsschritt Tool-Call-Text statt einer Antwort, aber es gibt schon Tool-Ausgabe, behält die Schleife diese Ausgabe und geht in den Review. Ein fehlgeschlagener Abschluss markiert eine fertige Schleife nicht als fehlgeschlagen. Die Schleife endet beim Zielwert, bei der Rundengrenze, wenn sich die Punktzahl nicht mehr verbessert, oder wenn du pausierst oder stoppst.

Pause wartet die laufende Runde ab und zeigt das an („Pause nach dieser Runde“); eine Pause in der letzten Runde hat nichts mehr zu pausieren. Einen pausierten Lauf kannst du fortsetzen, mit **Loop bearbeiten** ändern und dann fortsetzen oder mit **Lauf beenden** abschließen, wodurch er als gestoppt im Verlauf landet.

Solange ein Loop läuft, klappt der Editor zu einer Zusammenfassung zusammen und die Lauf-Ansicht bekommt das Fenster: ein Score-Ring gegen den Zielwert, Rundenfortschritt, der aktuelle Schritt, eine Live-Uhr, Token-Verbrauch und Kosten, ein Score-Diagramm mit Ziellinie und jede Runde als Karte, die sich nach Abschluss einklappt. Am Ende erklärt eine Zeile, warum der Lauf endete. Ungespeicherte Änderungen zeigt ein Punkt an, sie bleiben als Entwurf erhalten, wenn du das Fenster schließt, und vor dem Wechsel zu einem anderen Loop fragt die App nach. `Strg`/`Cmd` + `Enter` startet den Loop. Der Status-Stream überträgt nur neue Log-Einträge, deshalb bleiben lange Läufe leicht. Fehlgeschlagene Läufe zeigen den Fehler im Lauf-Bereich. Die letzten 20 Läufe bleiben im Verlauf.

Kosten werden mit den Modellpreisen aus den Budget-Einstellungen berechnet, denselben, mit denen das Tagesbudget belastet wird; ein Modell ohne hinterlegten Preis erscheint als „grobe Schätzung“. Looper beachtet das Tagesbudget: Steht die Durchsetzung auf `partial` oder `full`, startet er bei aufgebrauchtem Budget nicht, und ein laufender Loop pausiert an der nächsten Rundengrenze, statt weiter Geld auszugeben. Setze ihn fort, sobald das Budget zurückgesetzt oder das Limit erhöht wurde.

Der Lauf wird nach jeder abgeschlossenen Runde gesichert. Startet der Server mitten im Lauf neu, kommt der Loop pausiert zurück, mit dem Hinweis „Der Server wurde während des Laufs neu gestartet“; der Editor zeigt seine Einstellungen, und **Fortsetzen** wiederholt die unterbrochene Runde. Ein sauberes Herunterfahren während eines Laufs verhält sich genauso, statt ihn als gestoppt abzulegen. Jeder Lauf im Verlauf behält die Einstellungen, mit denen er gestartet wurde: Öffne ihn und wähle **In Editor laden** oder **Erneut starten**. Ältere Läufe, die vor dieser Aufzeichnung gespeichert wurden, bleiben lesbar, lassen sich aber nicht wiederverwenden.

Fünf mitgelieferte Beispiele liegen unter `Documents/Looper/` im Desktop-Workspace: Kurzgeschichte, Python-Werkzeug, Recherche-Briefing, Projekt-README und Lernkarten. Eigene Loops speicherst du daneben.

## Invasion Control

Für das Deployment von Remote-Agenten auf Zielservern.

### Konzept

- **Nester** = Zielserver (wo der Remote-Agent deployed wird)
- **Eier** = Agent-Konfigurationen (was genau deployed wird)

### Status-Anzeigen

| Badge | Bedeutung |
|-------|-----------|
| 🟢 Running | Agent läuft |
| 🟡 Hatching | Wird gestartet |
| 🔴 Failed | Fehler aufgetreten |
| ⚪ Idle | Bereit, aber nicht aktiv |

## Responsive Design

Die Web-UI passt sich an verschiedene Bildschirmgrößen an:

### Desktop (> 1024px)
- Alle Features verfügbar
- Sidebar sichtbar
- Mehrspaltige Layouts

### Tablet (768px - 1024px)
- Kompaktere Ansicht
- Einige Sidebars kollabieren
- Touch-optimiert

### Mobile (< 768px)
- Einspaltiges Layout
- Radial-Menü primäre Navigation
- Vereinfachte Eingabe
- Logo-Text ausgeblendet (nur Icon)

## Tipps & Tricks

### Tastenkürzel

| Kürzel | Funktion |
|--------|----------|
| `Strg + K` | Schnell-Suche öffnen |
| `Strg + /` | Tastenkürzel anzeigen |
| `Esc` | Modal schließen, Menü schließen |
| `Strg + Enter` | Im Chat: Senden |

### Die URL-Leiste

- `https://localhost/` – Chat (Standard bei Neuinstallationen; ohne HTTPS `http://localhost:8088/`)
- `/dashboard` – Dashboard
- `/desktop` – Virtual Desktop
- `/missions` – Mission Control
- `/cheatsheets` – Spickzettel
- `/media` – Medienansicht
- `/knowledge` – Wissenszentrale
- `/containers` – Container
- `/skills` – Fähigkeiten
- `/config` – Konfiguration
- `/invasion` – Invasion Control

## Fehlerbehebung

| Problem | Lösung |
|---------|--------|
| Seite bleibt weiß | Browser-Cache leeren, F5 drücken |
| Buttons reagieren nicht | AuraGo-Prozess prüfen (`ps aux \| grep aurago`) |
| Schrift zu klein/groß | Browser-Zoom (Strg + +/-) |
| Mobile Ansicht komisch | Querformat probieren, Browser-App nutzen |

## Nächste Schritte

- **[Chat-Grundlagen](05-chat-basics.md)** – Effektiv kommunizieren
- **[Werkzeuge](06-tools.md)** – Alle Tools kennenlernen
- **[Konfiguration](07-configuration.md)** – Feintuning

---

**Vorheriges Kapitel:** [Kapitel 3: Schnellstart](./03-quickstart.md)
**Nächstes Kapitel:** [Kapitel 5: Chat-Grundlagen](./05-chat-basics.md)
