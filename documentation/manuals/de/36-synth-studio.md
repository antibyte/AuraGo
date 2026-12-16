# Kapitel 36: Synth Studio – Synthesizer und DAW im Virtual Desktop

Synth Studio ist ein Synthesizer und eine kleine DAW im Virtual Desktop. Der Ton entsteht auf dem Rechner, der den Browser
ausführt; der AuraGo-Server speichert nur die Projektdateien über die reguläre Desktop-Datei-API. Einen Cloud-Musikdienst und
einen Audio-Nebenprozess brauchst du nicht.

Du ordnest Spuren und Clips an, designst eigene Klänge, spielst mit Akkordpads und Arpeggios, programmierst Patterns live in
Strudel und mischst das Ergebnis. Der vollständige Vertrag steht im [Synth-Studio-Handbuch](../../synth-studio.md).

## Inhaltsverzeichnis
1. [Synth Studio öffnen](#synth-studio-öffnen)
2. [Die neun Arbeitsmodi](#die-neun-arbeitsmodi)
3. [Die Bibliothek](#die-bibliothek)
4. [Regler, Fader und Kurven](#regler-fader-und-kurven)
5. [Der Master-Streifen](#der-master-streifen)
6. [Strudel-Livecoding](#strudel-livecoding)
7. [Der Tracker](#der-tracker)
8. [SID Studio](#sid-studio)
9. [Retro Speech](#retro-speech)
10. [Musikalische Werkzeuge](#musikalische-werkzeuge)
11. [MIDI-Tastatur und Dateien](#midi-tastatur-und-dateien)
12. [Speichern und Exportieren](#speichern-und-exportieren)
13. [Wenn kein Ton kommt](#wenn-kein-ton-kommt)

---

## Synth Studio öffnen

Öffne **Synth Studio** aus dem Startmenü, in der Kategorie **Kreativ**. Das Fenster öffnet sich maximiert.

Die zweizeilige Steuerleiste hält alles Wesentliche kompakt im Blick: Oben sitzen neben dem Projekttitel die Modus-Tabs
(**Arrangieren**, **Sound-Design**, **Spielen**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**, **Speech**; per `Alt+1` bis `Alt+9` erreichbar),
der Bibliotheks- und der schwebende **MIDI**-Schalter mit Status-LED sowie die Datei- und Export-Aktionen. Darunter sitzt
die globale Transportleiste mit Abspielen, Pause, Stopp, Aufnahme, Positions-LCD, Tempo, Metronom, Loop-Bereich, dem
globalen **Aktiven Track**-Wechsler samt `M`/`S`-Tasten, Rückgängig/Wiederherstellen, Analyser und **Master**. In
**Strudel**, **RB-338**, **Tracker**, **SID** und **Speech** blendet die globale Transportleiste sich automatisch aus, damit die Editoren den vollen Platz
nutzen. Die Leertaste spielt und pausiert, `Alt+L` schaltet die Bibliothek um, `Strg/Cmd+S` speichert, `Strg/Cmd+Z` macht
rückgängig und `Esc` schließt offene Overlays.

Ein Projekt nutzt 4/4 und ein konstantes Tempo von 40–240 BPM, mit höchstens sechzehn Spuren (bis zu fünfzehn melodischen
Spuren plus Drum- oder gerenderten RB-338-, Tracker- oder SID-Audio-Clips und Retro-Speech-Spuren). Die Schaltfläche **Beispielsong** lädt „Neon Sketch“, einen
Synthwave-Song in a-Moll mit 112 BPM über 32 Takte; die Vorlagen Electronic, Chill und Retro sind Sechzehntakt-Sätze, die
pausiert starten. Ein verborgenes Browser-Tab pausiert die Wiedergabe; wenn du nur das Desktop-Fenster minimierst, läuft sie
weiter. Das Menü **Demo-Songs** im Speech-Tab lädt einen von vier Songs (siehe [Retro Speech](#retro-speech)).

## Die neun Arbeitsmodi

Über die Modus-Tabs im Kopf wechselst du ohne langes Scrollen zwischen den neun fokussierten Arbeitsbereichen:

| Modus | Wofür er da ist |
|-------|-----------------|
| **Arrangieren** | Kompakte Zeitleiste mit Spuren, Inline-**FX**-Abzeichen, **Skalen-Falt** im melodischen Piano-Roll, Vergrößern/Schließen des Noteneditors und optionaler **Schnell-Klang**-Leiste rechts (ab `1100 px`). |
| **Sound-Design** | Dreiteiliges Sound-Cockpit: linke Spurleiste zum schnellen Wechseln, 2-Spalten-Klangformung + 2×2-Effektkette in der Mitte und das fest verankerte **Oktav- & Anhör-Dock** unten; der **Sound-Designer** ordnet Signalfluss (Oszillator / Sub & Rauschen / FM-Operatoren, Filter, Hüllkurve) klar nebeneinander an. |
| **Spielen** | Zweigeteilt über eine gemeinsame Tonart-/Skalenleiste: **Live-Bühne** (4×2 Szenen, 4×2 Akkord-Pads, XY-Pad + Makros, Live-FX und Take-Rekorder auf einem Bildschirm) sowie das **Kompositions-Studio** als Master-Detail-Werkbank für alle Generatoren und Variationen. |
| **Mixer** | Horizontale Konsole vertikaler Kanalzüge (Fader, Pan, Reverb/Delay-Sends, M/S, FX-Sprung) direkt neben dem angedockten **Master-Streifen**. |
| **Strudel** | Livecoding-Editor über volle Höhe mit einblendbarer **Referenz**-Seitenleiste zum direkten Einfügen von Drum-, Synth- und Effekt-Snippets. |
| **RB-338** | Doppel-303/808/909-Rack standardmäßig in der scrollfreien **Fokus-Ansicht** (aktives Gerät + 4-Kanal-Live-Mixer + Master & getabbte Effekte) mit Umschalter auf das klassische **Voll-Rack**, dazu „An Arrange senden“ (Clip höchstens 512 KiB). |
| **Tracker** | ProTracker-MOD-Editor (4, 6 oder 8 Kanäle) und ein Player für Amiga- und PC-Modulformate, mit Demos und „An Arrange senden“; siehe [Der Tracker](#der-tracker). |
| **SID** | GoatTracker-2-Editor für den Soundchip des Commodore 64 und ein SID-Player mit 50 klassischen Stücken, mit Demos und „An Arrange senden“; siehe [SID Studio](#sid-studio). |
| **Speech** | Retro Speech: drei emulierte Sprachchips (TI-99/4A, Votrax SC-01A, SPO256-AL2) sprechen und singen deutschen und englischen Text, mit Vorlagen, Silben, Testtastatur und vier Demo-Songs; siehe [Retro Speech](#retro-speech). |

Doppelklicke eine freie Spur, um einen Clip anzulegen, und wähle einen Clip aus, um die Noten im Piano-Roll oder im
Schlagraster zu bearbeiten. Mit **Skalen-Falt** im Piano-Roll blendest du nicht zur gewählten Tonleiter passende Tasten aus.

## Die Bibliothek

Die Klangbibliothek ist eine Schublade, die von der Seite hereinfährt. Standardmäßig ist sie zu; öffne und schließe sie mit
der Bibliotheksschaltfläche im Kopf, und der Zustand der Schublade wird gemerkt.

- **Werksbänke.** Fünf Bänke mit je vierundzwanzig Synthesizer-Voreinstellungen — Drums, Bass, Leads, Pads und Keys/Plucks —
  insgesamt 120 Werksklänge. Es sind kompakte synthetisierte Näherungen, keine aufgenommenen akustischen Orchester.
- **General MIDI.** Die zusätzliche General-MIDI-Bank enthält 128 synthetisierte Klänge und ein Schlagzeug.
- **Meine Synths.** Programmiere mit dem eingebauten Synthesizer einen eigenen Klang, dann landet er in der Bank „Meine
  Synths“, erscheint in den Instrumentlisten wie eine Werksbank und bleibt in diesem Browser. Es werden höchstens
  vierundzwanzig eigene Synths behalten.
- **Suche und Schlagworte.** Die Bibliothek trennt Auswahl, Vorschau und Einfügen und sucht in allen Bänken, bis du eine
  Kategorie wählst. Die Suche trifft Namen und Schlagworte; Favoriten sowie eine Liste der zuletzt benutzten Klänge bleiben
  pro Browser.
- Das **Synth Studio Kit** deckt die 47 Schlagnoten von 35 bis 81 mit einer stimmigen Stimme ab. Das separate
  Instrument **GM Drums** folgt stattdessen der General-MIDI-Schlagkarte.

## Regler, Fader und Kurven

Bereichsschieberegler werden als 3D-Knobs gezeichnet, die Spur Lautstärke als waagerechter Fader. Ziehe einen Knob nach oben
oder unten, um ihn zu ändern; mit Umschalt sind die Schritte feiner. Hat ein Knob den Tastaturfokus, ändert das Mausrad ihn,
und die Pfeiltasten verschieben ihn in Schritten. Ein Doppelklick löst die Schaltfläche Reset der Zeile aus, wenn es sie gibt.

Der Hüllkurven-Abschnitt des Sound-Designers benutzt vier senkrechte Fader (Anstieg, Abfall, Halten, Ausklang) neben einer
kleinen Hüllkurvenform, die deinen Zug vorwegnimmt. Ein senkrechter Fader verhält sich wie die anderen Regler: Track ziehen
oder anklicken, Mausrad und Pfeiltasten im Fokus, und ein Doppelklick bringt den Wert auf den Standard des Patches zurück. Der
Designer bearbeitet einen Browser-Entwurf, ein Faderzug ändert also den Entwurf und die Vorschau, erzeugt aber nie einen
Undo-Schritt im Projekt.

Das Klangpanel bietet **Design sound** an und macht daraus einen vollen Synthesizer über dem Patch-Modell der Stimmen-Engine:
14 Oszillator-Wellenformen (inklusive Zugriegel-Orgel, Metall-Glockenspiel, warmem Analog-Sägezahn und hohlem Rohrblatt),
Sub-Oszillator und Rauschen, drei FM-Modulatoren, das Filter, die Lautstärkehüllkurve, die Tonhöhenkurve und ein
LFO. Mit **Mutieren** variierst du den aktuellen Entwurf behutsam, und **Zufallsklang** erzeugt auf Knopfdruck spielbare
Patches aus sechs musikalischen Archetypen. Jede Änderung meldet sofort ein Vorschaumodul neu an, sodass die Anhörtasten
immer den aktuellen Entwurf spielen.

## Der Master-Streifen

Die Schaltfläche **Master** in der Transportleiste öffnet den Master-Streifen: Ausgangspegel, den Kompressor mit Schwellwert,
Verhältnis, Knie, Anstieg und Ausklang, eine dreikanalige EQ, einen Brickwall-Limiter, die Stereo-Breite und den Charakter der
gemeinsamen Plate- und Echo-Busse. Der Limiter ist eine transparente Ausgangsgrenze bei −0,3 dBFS: Pegel unterhalb des Knies
bleiben unverändert, lautere Spitzen werden sanft auf die Grenze geführt statt zu clippen. Wiedergabe und WAV-Export teilen
sich denselben Wert; die Grenze liegt hinter Stereo-Breite und Live FX.

Der Ausgangspegel ist ein großer Hero-Knob mit Dezibel-Anzeige (20 × log10 der Verstärkung, `-inf` bei null) und daneben eine
16-segmentige LED-Anzeige (grün, gelb, rot über 48 dB). Die Anzeige liest denselben Analyser-Peak, läuft nur, solange der
Streifen offen ist, und verändert den Ton nie.

Die EQ-Gruppe zeigt den live berechneten Frequenzgang der drei Bänder, und der Sound-Designer zeigt den Frequenzgang des
Stimmenfilters (Typ, Grenzfrequenz, Resonanz) mit einer Grenzfrequenzmarke. Die Kurven sind reines SVG, berechnet aus
denselben Filtertypen, Frequenzen und Grenzfrequenzabbildungen, die auch die Audio-Engine nutzt.

Jede Spur trägt eine geordnete Kette aus bis zu vier Effekt-Einschüben plus zwei Sends. Zur Auswahl stehen 21 Effekte:
Chorus, Phaser, Tremolo, Flanger, Rotary, Bitcrush, Soft Clip, dreikanalige EQ, Stereo-Breite, Cabinet, Delay, Reverb,
Tape, Auto Pan, Ring Mod, **Shimmer-Hall**, **Ping-Pong-Delay**, **Wavefolder**, **Formantfilter** (Vokal-Morphing A–U),
**Kammresonator** und **Auto-Filter**. Einschübe lassen sich per ↑/↓ umsortieren oder über kuratierte **Effektketten** mit
einem Klick laden. Jeder Einschub stellt seine eigenen Charakterparameter bereit. Die Kette läuft nach dem Spur-Pan, und
die Reverb- und Delay-Sends verlassen den Fader, weshalb die Spurlautstärke auch ihre eigenen Ausklänge regelt. Ein Klick auf
den Analyser in der Transportleiste schaltet zwischen **Spektrum** (mit Peak-Hold), **Oszilloskop** und **Spiegel** um.

## Strudel-Livecoding

Wechsle in den Modus **Strudel**, um Patterns mit der lokalen Strudel-1.3.0-Engine zu schreiben und laufen zu lassen.
**Run / Update** oder Strg+Enter wertet den aktuellen Code aus; Updates behalten die laufende Uhr. Die Stopp-Schaltfläche und
Stopp/Pause der Haupttransportleiste halten ihn sofort an. Ein Start der Arrangierung stoppt Strudel, und Strudel startet die
Arrangierung nicht. Das Schließen des Fensters, das Verbergen des Browser-Tabs oder das Entziehen der Desktop-Schreibrechte
stoppen ebenfalls den Evaluator.

Die acht eingebauten Demo-Stücke (Neon-Synthwave, Acid-Techno, Liquid Drum & Bass,
Klangfläche, Dub-Techno, Melodie, Rhythmus und 8-Bit-Chiptune) benutzen eingebaute
Synthesizer und AudioWorklet-Effekte. Lokal synthetisierte Drum-Stimmen (`bd`, `sd`,
`cp`, `hh`, `oh`, `rim`, `cb`, `lt`, `mt`, `ht`) ersetzen die Drum-Samples des
Online-REPLs, sodass Patterns wie `s("bd sd cp hh")` ohne Netz und Downloads
funktionieren. Externe Sample-Bänke (`samples(...)`), MIDI und Mikrofonzugriff
sind im Evaluator gesperrt.

Der Skizzenentwurf (höchstens 64 KiB) bleibt in diesem Browser. **Open** importiert eine `.strudel`-Textdatei nach einer
Rückfrage; **Download code** speichert eine portable Kopie. Dieser Code ist getrennt von der `.aurasynth`-Datei der
Arrangierung, der Undo-Historie und den WAV-, MIDI- und Spur-Exporten, also exportiere ihn, bevor du den Browser-Speicher
leerst. Ist Autoplay blockiert, klicke auf die Sound-Schaltfläche in der Workbench. Fehler erscheinen über dem Editor und
halten den Evaluator an; behebst du den Code und startest ihn neu, beginnt eine frische Instanz. Der Evaluator hat einen
undurchsichtigen Sandbox-Origin und kann weder das DOM noch den Speicher, die Zugangsdaten oder die API-Antworten des Desktops
lesen. Strudel und seine Integration stehen unter AGPL-3.0-or-later.

## Der Tracker

Der Modus **Tracker** (`Alt+7`) bearbeitet ProTracker-MOD-Dateien und spielt die klassischen Amiga-
und PC-Modulformate ab. Originale Player laufen als WebAssembly im Browser: libopenmpt mit einer
kleinen AuraGo-Bearbeitungserweiterung und der HivelyTracker-Replayer. Ein Schalter in der
Werkzeugleiste wählt **Editor** oder **Player**. Die globale Transportleiste ist in diesem Modus
ausgeblendet. Startest du die Tracker-Wiedergabe, stoppen Arrange, Strudel und RB-338, und
umgekehrt.

**Editor.** Der Editor arbeitet mit MOD-Dateien mit 4, 6 oder 8 Kanälen.
- Links: die Orderliste, mit bis zu 128 Positionen, Einfügen, Löschen und Duplizieren, Songlänge
und Neustartposition.
- Mitte: das Pattern-Raster mit 64 Zeilen, mit Stumm, Solo und einer VU-Anzeige je Kanal.
- Rechts: die Sample-Liste mit dem Inspektor (Name, Lautstärke 0–64, Finetune -8..+7,
Loop-Start und -Länge).
- Transportleiste: Song abspielen, Pattern abspielen, Stopp, die Edit-LED, POS/PAT/ROW, Speed,
BPM, Oktave, Schrittweite, das Amiga-Modell (A500 oder A1200), Stereobreite und Lautstärke.
- Schublade unten: der Sample-Editor, der Sample-Browser und die Effektreferenz.

| Taste | Aktion |
|-------|--------|
| `Z S X D C V G B H N J M` | Noten der aktuellen Oktave |
| `Q 2 W 3 E R 5 T 6 Y 7 U`, `I 9 O 0 P` | Noten der nächsten zwei Oktaven |
| Hex-Ziffern | Sample-, Effekt- und Parameterspalten |
| Pfeiltasten, `Tab` / `Umschalt+Tab` | Cursor bewegen, nächster oder vorheriger Kanal |
| `Bild auf` / `Bild ab`, `Pos1` / `Ende` | 16 Zeilen, erste oder letzte Zeile |
| `Entf`, `Einfg`, `Rücktaste` | Feld leeren, Zeile einfügen, Zeile löschen |
| `Leertaste`, `Umschalt+Leertaste` | Abspielen oder stoppen, Pattern abspielen |
| `Esc` | Edit-Modus ein oder aus (ein offenes Popover schließt zuerst) |
| Ziffernblock `+` / `-` | Oktave hoch oder runter |
| `Umschalt`+Pfeile, `Strg+C` / `Strg+X` / `Strg+V` | Block markieren, kopieren, ausschneiden, einfügen |
| `Strg+Pfeil hoch` / `Strg+Pfeil runter` (mit `Umschalt`: eine Oktave) | Block um einen Halbton transponieren |
| `Strg+Z` / `Strg+Umschalt+Z` | Rückgängig oder wiederherstellen (200 Schritte) |

Tasten wirken nie, solange ein Textfeld den Fokus hat. Bei eingeschaltetem Edit-Modus schreibt eine
Note in die Zelle, und der Cursor rückt um die Schrittweite weiter; ohne Edit-Modus spielen die
Tasten die Note nur an. Eine angeschlossene MIDI-Tastatur gibt ebenfalls Noten ein.

**Samples.** Der Sample-Editor bietet Zoom, Auswahl, ziehbare Loop-Marken, Zuschneiden,
Ausschneiden/Kopieren/Einfügen, Stille, Normalisieren, Umkehren, Ein- und Ausblenden, Verstärkung,
halbe Rate und „auf C-3 stimmen“.
- Er importiert WAV, IFF 8SVX und rohe 8-Bit-Daten, wandelt sie mit Dither in 8 Bit um und kürzt
sie mit einem Hinweis auf 131.070 Byte. Er exportiert WAV und 8SVX.
- **Instrument aufnehmen** macht aus einem Synth-Studio-Klang ein Sample, das auf C-3 in
Originaltonhöhe klingt.
- Der Sample-Browser listet die klassischen Sample-Disketten ST-01..ST-10 von Aminet: Ein Klick
spielt ein Sample an, **Verwenden** legt es samt Loop in den gewählten Platz.

**Player.** Der Player öffnet:
- die MOD-Familie, OctaMED, Oktalyzer, DigiBooster, S3M, XM, IT und die weiteren Formate, die
libopenmpt liest;
- AHX und HVL.

Er zeigt Format, Titel, Nachricht, Kanäle, Subsongs und Dauer. Er bietet Abspielen, Pause, Stopp,
Subsong-Wahl, Spulen (nur libopenmpt-Formate), Schleife, eine schreibgeschützte Pattern-Ansicht,
VU-Anzeigen, ein Oszilloskop, das Amiga-Filter und die Stereobreite, WAV-Export des aktuellen
Subsongs (höchstens 15 Minuten), **Im Editor öffnen** für MODs mit höchstens acht Kanälen und eine
Liste der zuletzt geöffneten Dateien.

**UADE:** Exotische Amiga-Formate wie Future Composer, TFMX, Hippel, Delta Music und Sonic Arranger
spielt UADE ab (GPL-2.0-or-later). Braucht ein Format eine zweite Datei, etwa TFMX `mdat.*` mit
`smpl.*`, liest der Player sie aus demselben Desktop-Ordner oder aus den zusammen hochgeladenen
Dateien und nennt sie, wenn sie fehlt.

**Demos.** **Demos** lädt eines von fünf eigenen Modulen: „Copper Bars“, „Warehouse 92“,
„Crystal Keep“ und „Quiet Pixels“ mit je vier Kanälen sowie „Eight Lanes“ mit acht Kanälen. Alle
sind auf dieselbe Lautheit gemastert.

**An Arrange senden.** Berechnet den ganzen Song oder das aktuelle Pattern zu einem Clip auf einer
Audiospur namens „Tracker“. Vorher fragt es, ob das Projekttempo dem Modul folgen soll.
- Der Clip behält das Modul (höchstens 1 MiB) und wird beim Öffnen des Projekts neu berechnet.
- WAV- und Spur-Export enthalten ihn.
- **Im Tracker bearbeiten** am Clip öffnet das Modul im Editor.

**Dateien und Grenzen.**
- Öffnen und Speichern laufen über die Desktop-Dateidialoge (Ordner `Documents/Synth Studio`);
Hochladen, Herunterladen und Ziehen und Ablegen funktionieren ebenso.
- Der Editor nimmt 15-Sample-SoundTracker, M.K., M!K!, FLT4, FLT8 und 4CHN/6CHN/8CHN. Andere
Formate und MODs mit mehr als acht Kanälen öffnen im Player.
- Speichern schreibt kanonische M.K.-, M!K!-, 6CHN- oder 8CHN-Dateien.
- `.mod`-Dateien öffnen sich nicht per Doppelklick vom Desktop, weil `go.mod` dieselbe Endung hat.
- Ein ungespeichertes Modul bleibt als Entwurf in diesem Browser und wird beim nächsten Öffnen des
Fensters angeboten.

## SID Studio

Der Modus **SID** (`Alt+8`) schreibt und spielt Musik für den Soundchip des Commodore 64, den SID. Ein
Umschalter wählt **Editor** oder **Player**. Wie der Tracker blendet der Tab die globale Transportleiste aus, und
sein Start stoppt die Wiedergabe in den anderen Modi. Die Engines sind der Originalcode von GoatTracker 2 und
libsidplayfp, nach WebAssembly übersetzt; sie laufen in deinem Browser. Lässt sich eine Engine nicht laden, zeigt der
Tab einen Hinweis, und der Rest von Synth Studio arbeitet weiter. Blockiert der Browser Autoplay, klicke auf den
Ton-Hinweis im Tab.

**Editor.** Der Editor arbeitet mit GoatTracker-2-Songs (`.sng`):
- drei Stimmen mit je einer eigenen Order-Liste und bis zu 32 Subtunes;
- bis zu 208 Patterns mit 1 bis 128 Zeilen; jede Zeile enthält Note, Instrument und Befehl mit Wert;
- 63 Instrumente und vier Tabellen (Wave, Pulse, Filter und Speed);
- die Schublade zeigt die Tabellen, die SID-Register und eine Befehlsreferenz.

Noten gibst du über die Computertastatur ein, wie bei GoatTracker als Klaviatur über zwei Reihen, oder über eine
MIDI-Tastatur. Die Transportleiste spielt den Song, das Pattern oder ab dem Cursor und bietet Stopp, Aufnahme, Oktave,
Schrittweite und Mitlaufen. Chipmodell (6581 oder 8580), PAL oder NTSC und die übrigen Player-Einstellungen gehören zum
Editor und zum Entwurf; die `.sng`-Datei speichert sie nicht. Instrumente lädst und speicherst du als `.ins`-Dateien.

**Export.** **SID exportieren** und **PRG exportieren** erzeugen eine Datei, die auf einem echten C64 oder in einem
Emulator läuft. **WAV exportieren** berechnet den aktuellen Subtune.

**Player.** Der Player spielt `.sid`-Dateien (PSID und RSID) und die übrigen Formate, die libsidplayfp liest. Er zeigt
Titel, Autor, Erscheinungsjahr, Chipmodell, Takt, Subtunes, Dauer und STIL-Hinweise. Er bietet Subtune-Auswahl,
Modell- und Takt-Vorgabe, Filterkurven, Digi-Boost, Schleife, die Spieldauer, Stimmen-Stummschaltung, eine
Registeransicht und WAV-Export (höchstens 15 Minuten). Seine Listen enthalten 50 klassische Stücke aus der High
Voltage SID Collection, die Demos, einen Desktop-Ordner und deine zuletzt geöffneten Dateien. Die C64-ROMs, die RSID-
und BASIC-Stücke brauchen, liefert AuraGo mit.

**Demos.** **Demos** lädt einen von fünf eigenen Songs in den Editor: ein Titelthema, ein Demo-Intro, eine
Chip-Ballade, einen Filter-Groove und einen Jingle. Jeder ist auf höchstens 1 LU Abweichung von -16 LUFS integriert gemastert.

**An Arrange senden.** Berechnet einen Clip auf einer Audiospur namens „SID“.
- Aus dem Editor wird der Song zuerst als `.sid`-Datei exportiert. Lässt sich seine Länge nicht messen, etwa weil er
  endlos läuft, ist der Clip drei Minuten lang.
- Aus dem Player wird die geöffnete Datei mit ihrer bekannten Länge gesendet.
- Nur PSID- und RSID-Dateien bis 128 KiB lassen sich senden. Der Clip behält die Datei und wird beim Öffnen des
  Projekts neu berechnet; WAV- und Spur-Export enthalten ihn.
- **In SID Studio öffnen** am Clip öffnet die Datei im Player.

**Dateien.**
- Öffnen und Speichern laufen über die Desktop-Dateidialoge (Ordner `Documents/Synth Studio`); Hochladen,
  Herunterladen und Ziehen und Ablegen funktionieren ebenso.
- Eine PSID- oder RSID-Datei (an ihrem Header erkannt), die du im Tracker-Player öffnest, wird dem Player von SID Studio angeboten.
- Ein ungespeicherter Song bleibt als Entwurf in diesem Browser und wird beim nächsten Öffnen des Fensters angeboten.

## Retro Speech

Der Modus **Speech** (`Alt+9`) spricht und singt Text mit Emulationen dreier Sprachchips aus den frühen 1980er-Jahren:
dem Sprachsynthesizer des **TI-99/4A** (CD2501E), dem **Votrax SC-01A** und dem **SPO256-AL2**. Die Chip-Kerne stammen
aus MAME und laufen als WebAssembly in deinem Browser; die ROMs von Votrax und AL2 liefert AuraGo mit. Wie der Tracker
und SID Studio blendet der Tab die globale Transportleiste aus. Startest du die Wiedergabe in Arrange, Strudel,
RB-338, Tracker, SID Studio oder Speech, stoppt die Wiedergabe in allen anderen. Lässt sich die Engine nicht laden,
zeigt der Tab einen Hinweis, und der Rest von Synth Studio arbeitet weiter.

**Was die Chips können.** Spricht ein Chip englischen Text, ist der Votrax meist gut zu verstehen und der SPO256-AL2
oft. Am schwersten zu verstehen ist der TI-99/4A: In unseren Tests erkannte eine Spracherkennung bei ihm kaum einen
ganzen Satz, und ein langsameres Tempo half nur wenig. Beim Singen ist der Votrax in jeder Lage am deutlichsten. Der
TI-99/4A ist nur bei tiefen Tönen deutlich (etwa A2 bis G3), der AL2 nur bei sehr tiefen (etwa E2 bis C3). Ganze
deutsche Sätze sind auf allen drei Chips schwer zu verstehen, einzelne Wörter gelingen besser. **Tipp:** Muss eine
Zeile verständlich sein, nimm zuerst den Votrax, und schreibe schwierige Wörter mit Silbengrenzen oder in Phonemen.

**Der Tab, von oben nach unten:**
- Die Zielzeile zeigt **Freier Text** oder „Bearbeitung: <Spur> · <Clip>“, wenn in Arrange ein Sprach-Clip gewählt ist.
  **Neue Sprachspur** legt eine Sprachspur auf dem Chip des Tabs an, mit einem viertaktigen Clip, der den aktuellen Text
  und je Silbe eine Viertelnote enthält (höchstens sechzehn).
- Die Chip-Karten wählen den Chip. Ist das ROM eines Chips nicht geladen, lässt sich seine Karte nicht wählen.
- Das Textfeld hat einen Umschalter Englisch/Deutsch und **Vorlagen**: eine Begrüßung, einen Countdown, das Alphabet,
  einen Wetterbericht, „Ich bin ein Computer“, einen deutschen Roboter, Zahlen und einen Abschied.
- Die Leiste **Silben** zeigt, wie der Text zerlegt wird. Klicke ein Wort an, um seine Phoneme zu bearbeiten; sie stehen
  danach in eckigen Klammern im Text.
- Regler: Tempo, Gleiten, Vibratotiefe, Vibratotempo und Chiptakt. Der Chiptakt verschiebt die Taktfrequenz des Chips um
  bis zu zwölf Halbtöne; Tonhöhe und Sprechtempo ändern sich dabei gemeinsam, wie beim echten Chip.
- **Sprechen**, **Stopp**, **WAV exportieren** (der gesprochene Text als Mono-WAV mit 44,1 kHz und 16 Bit) und das Menü
  **Demo-Songs**.
- Die **Testtastatur** zeigt die Töne C3 bis C5 und singt den Text Silbe für Silbe. Die Computertastatur arbeitet wie im
  Tracker und in SID Studio: Die unterste Buchstabenreihe beginnt links bei C3, die oberste bei C4 und reicht bis E5.
  Auch eine MIDI-Tastatur singt auf einer Sprachspur.

Die Leertaste spricht oder stoppt, `Esc` schließt zuerst den Phonem-Editor, wenn er offen ist, und stoppt sonst. Die
Fußzeile zeigt „Buchstabentasten: singen“. Ist ein Sprach-Clip gewählt, bearbeiten Text, Chip und Regler diesen Clip und
seine Spur, und jede Änderung lässt sich rückgängig machen.

**Text schreiben.**
- Englische Wörter kommen aus dem CMU Pronouncing Dictionary; unbekannte Wörter folgen Ausspracheregeln. Deutsch hat
  eigene Regeln.
- Ziffern werden als Wörter gelesen: 1984 wird auf Deutsch zu „neunzehnhundertvierundachtzig“ und auf Englisch zu
  „nineteen eighty-four“.
- Ein Bindestrich im Wort setzt eine Silbengrenze und wird nicht gesprochen: `Ro-bo-ter`.
- Ein Unterstrich verbindet Wörter zu einer gesungenen Einheit, und `~` hält den vorigen Vokal auf einer neuen Note
  (Melisma).
- Phoneme in eckigen Klammern ersetzen ein Wort, zum Beispiel `[HH AH0 L OW1]`. Ein unbekanntes Phonem färbt das Wort
  rot, und es wird übersprungen.
- `.` `!` `?` und `,` formen die Sprechmelodie und setzen Pausen; sie brauchen keine Noten.
- Ein einzelner Großbuchstabe wird buchstabiert. Nur das englische „A“ vor einem Wort gilt als Artikel. Auf Deutsch
  werden auch Wörter aus zwei bis vier Großbuchstaben ohne Vokal sowie bekannte Abkürzungen wie CDU buchstabiert.
- Häufige Fremdwörter wie „Computer“ oder „Maschine“ werden richtig betont. Seltenere Wörter können falsch betont sein,
  und englische Wörter in einem deutschen Text werden nach deutschen Regeln gelesen. Schreibe solche Wörter bei Bedarf
  in Phonemen.

**Singen in Arrange.** Füge aus der Bibliothek die Spur **Retro-Sprache** hinzu (ein Eintrag je Chip) und schreibe Noten
in ihren Clip. Tippe den Text in das Feld **Sprechtext** über dem Piano-Roll und wähle die Sprache. Jeder Notenanfang
singt die nächste Silbe; Noten, die gemeinsam beginnen, singen eine Silbe als Akkord mit bis zu vier Stimmen. Sind alle
Silben gesungen, beginnt der Text wieder von vorn. Der Clip wird im Hintergrund gerendert und spielt dann wie jeder
andere Clip; WAV- und Spuren-Export enthalten ihn. **Im Speech-Tab öffnen** öffnet den Clip im Tab. Ein Clip ohne Noten
bleibt stumm, und ein Clip über 180 Sekunden wird nicht gerendert.

**Die Demo-Songs.** Das Menü **Demo-Songs** im Speech-Tab enthält vier Songs: Silicon Heart (Synth-Pop, Englisch),
Nachtstrom (Electro, Deutsch), Lullaby for a Lost Satellite (Ballade, Englisch) und Three Chip Choir (a cappella,
Englisch). Ein Klick lädt den Song, wechselt zu Arrange und startet ihn. Bei ungespeicherter Arbeit fragt Synth Studio
zuerst nach. Die Schaltfläche **Beispielsong** im Kopf lädt weiterhin „Neon Sketch“.

## Musikalische Werkzeuge

Der Modus Spielen bietet acht diatonische Akkordpads, Tonleitenhilfe für neun Tonleitern und Modi (Dur, Natürliches Moll,
Dorisch, Phrygisch, Lydisch, Mixolydisch, Harmonisch Moll, Moll-Pentatonik und Hirajoshi), einen live spielbaren und
druckbaren Arpeggiator (inklusive Konvergierend, Divergierend und Oberton-Pedal), gesetzte melodische und rhythmische
Variationen sowie einen euklidischen Schlaggenerator. Halte die Pads oder benutze die Bildschirm-, Tastatur- oder
MIDI-Tastatur für live gespielte Arpeggios; der Latch-Schalter lässt den letzten Akkord nach dem Loslassen weiterlaufen.

Alle Generatoren folgen demselben Ablauf: Clip wählen, Vorschau vorbereiten, Original und Variante in einer Schleife
vergleichen, dann Apply oder Cancel. Apply schreibt gewöhnliche Noten als einen Undo-Schritt. Der sichtbare Startwert, die
eingegebenen Noten und die Regler bestimmen das wiederholbare Ergebnis. Tonleiterbeschränkungen wirken nur auf neue Noten.
Neue Projekte starten in C-Dur ohne Beschränkungen.

| Werkzeug | Was es tut |
|----------|------------|
| **Groove-Labor** | Quantisiert, swingt, humanisiert und transponiert einen vorhandenen Clip in einem deterministischen, gesetzten Durchgang. |
| **Akkordfolge-Generator** | Schreibt eine ganze diatonische Akkordfolge in den Clip: Pop, Ballade, Jazz, Moll, Episch, Kanon, Verträumt, Darkwave oder Trance. |
| **Basslinien-Generator** | Folgt derselben Akkordfolge mit Root-, Oktav-, Walking-, Driving-Eighth- oder Acid-303-Bounce-Mustern. |
| **Melodiegenerator** | Komponiert eine deterministische Motiv-Melodie passend zu Tonart und Tonleiter. |
| **Harmonisierer** | Ergänzt bestehende Clip-Noten um eine parallele, tonleitergebundene Harmoniestimme (Terz, Quinte, Sexte, Oktave, Power-Quinte oder Unterterz). |
| **Clip umkehren** | Spiegelt den gewählten Clip in der Zeit. |

Die sechs momentanen Live FX liegen vor der Limiter-Grenze des Master-Streifens: **Filter-Drop** zieht den Master-Tiefpass
über 1,5 Beats nach unten und zurück, **Hochpass-Riser** baut über 2 Beats Spannung auf, **Stutter** zerhackt den Mix
sechzehnmal über einen Takt, **Tape-Stopp** bremst die Tonhöhe wie ein Plattenspieler herunter, **Dub-Echo** wirft einen
rhythmischen Bandpass-Echo-Impuls ein und **Beat-Roll** wiederholt einen Achtel-Ausschnitt im Takt. Sie folgen dem aktuellen
Tempo, sind reine Performance und kommen weder ins Projekt noch in den WAV-Mixdown noch in den Spur-Export.

Lege bis zu acht benannte Szenen aus den aktuellen Loop-Grenzen an. Eine Szene wiederholt diesen Arrangierungsbereich; ein
weiteres Pad reiht sie für den nächsten Takt ein, und weitere Pads ersetzen diese wartende Wahl. Stopp wirkt sofort und
verwirft wartende Aktionen. Das XY-Pad regelt den Ton der gewählten Spur waagerecht und die Reverb senkrecht. Aktiviere Record
automation vor einer Geste während der Wiedergabe, um Ton-/Reverb-Punkte zu schreiben; eine Geste ist ein Undo-Schritt.

## MIDI-Tastatur und Dateien

Öffne das MIDI-Panel und verbinde eine Tastatur ausdrücklich. Web MIDI braucht einen unterstützenden Browser und einen
sicheren Kontext (HTTPS oder eine vom Browser anerkannte lokale Herkunft). Ein fehlendes Gerät oder eine verweigerte
Berechtigung blockiert das Bearbeiten mit der Maus nicht, und angefordert wird nur MIDI-Eingabe; SysEx und MIDI-Ausgabe werden
nicht benutzt.

Wähle die Aufnahmespur, aktiviere das optionale Ein-Takt-Einzählen und nimm auf. Die Quantisierung folgt dem aktuellen Raster.
Der Latenzversatz von -200 bis +200 ms gleicht das Eingabegerät und den Browser aus; stelle ihn mit deiner echten Tastatur
ein. Eine Aufnahme ist auf 64 Takte begrenzt; erreicht sie das Grenzwert für Ereignisse, Dateigröße oder Zeitleiste, enden die
bereits aufgenommenen Noten, und teile längere Darbietungen in aufeinanderfolgende Clips auf.

Der Import akzeptiert begrenzte Standard-MIDI-Dateien vom Typ 0 und Typ 1 mit konstantem unterstütztem Tempo und 4/4-Takt.
Nicht unterstützte Controller-Nachrichten, wechselndes Tempo oder Taktmaß, Typ 2 und SMPTE-Zeitplanung führen zu einem Fehler,
statt die Arrangierung still zu verändern. MIDI-Exporte benutzen General-MIDI-Näherungen für die eigenen
Synth-Studio-Voreinstellungen; nimm WAV für den tatsächlichen Synthesizerklang und die Ton-/Reverb-Automatisierung.

## Speichern und Exportieren

Projekte sind versionierte `.aurasynth`-JSON-Dateien im Desktop-Speicher; der Standardordner ist `Documents/Synth Studio`.
Neue Projekte nutzen Format v3: Harmonie auf Projektebene, bis zu acht benannte Szenen mit Taktbereich, Automatisierungspunkte
auf Spur-Ebene, eine Effektkette je Spur und ein Master-Streifen auf Projektebene. Sobald eine gerenderte Audiospur (RB-338,
Tracker oder SID) hinzukommt, wechselt das Projekt auf Format v4. Die Prüfung akzeptiert v1 bis v5; v1 und v2 bleiben
unverändert gültig. Der Editor hebt eine Kopie im Speicher an. Bei einer v1-Datei verlangt das Speichern im regulären Dialog einen neuen
Dateinamen (Vorschlag `<name>.v2.aurasynth`) und lehnt ein Speichern über den Originalpfad ab, so bleibt die
Originaldatei geschützt. Eine v2-Datei wird im Speicher auf v3 gehoben und lässt sich über den Originalpfad
speichern. Eine Retro-Speech-Spur hebt das Projekt auf Format v5; ältere Dateien öffnen sich weiterhin unverändert.

Bearbeiten erzeugt lokale Wiederherstellungsentwürfe; benannte Projekte speichern automatisch. Ein fehlgeschlagenes Speichern
lässt das Dokument geändert und behält einen rettbaren Entwurf. Im schreibgeschützten Desktop-Modus kannst du Dateien öffnen
und abspielen, aber nicht bearbeiten, aufnehmen oder speichern.

Das Export-Menü bietet WAV, MIDI und Spuren.

- **WAV** lädt Stereo-44,1-kHz-PCM16 mit demselben Renderer wie die Wiedergabe herunter, einschließlich der Spureffekte. Es
  rendert einen endlichen Durchgang der Arrangierung und hängt einen Effektausgang an; die Transportschleife und das
  Metronom werden nicht exportiert. Die Ausgangsgrenze hält dichte Projekte bei −0,3 dBFS, ohne harte Clips zu erzeugen.
  Der gesamte Render einschließlich Ausgang ist auf fünf Minuten, 12.000 Noten und 256 überlappende Stimmen begrenzt.
- **Spuren** rendern je eine WAV pro Spur nach dem Fader und vor dem Master, mit Noten, und packen sie als store-only ZIP mit
  UTF-8-Namen. Spuren ohne Noten werden übersprungen; Masterpegel, EQ, Kompression und Breite werden
  neutralisiert, während der Plate-/Echo-Charakter und die Sends hinter dem Fader erhalten bleiben, damit die Spuren
  anderswo gemischt werden können. Die gemeinsame Ausgangsgrenze bleibt aktiv und schützt auch heiße Spuren vor Clipping.
- **MIDI** exportiert die Arrangierung für andere Programme, mit General-MIDI-Näherungen für deine eigenen Synths.

## Wenn kein Ton kommt

| Symptom | Was du prüfst |
|---------|---------------|
| Es ist überhaupt nichts zu hören | Öffne den Master-Streifen mit der Schaltfläche **Master** und lies den Ausgangspegel ab: der Hero-Knob zeigt den Dezibelwert und liest bei null `-inf`. Drehe ihn hoch. |
| Die LED-Anzeige bleibt dunkel | Die Anzeige läuft nur, solange der Master-Streifen offen ist, und liest den Analyser-Peak. Öffne den Streifen und sieh dir den Analyser in der Transportleiste an. |
| Eine Spur ist stumm | Prüfe den Spurkopf: Dort liegen Lautstärke, Stummschaltung und Solo. Die Spurlautstärke ist ein waagerechter Fader, und Reverb- und Delay-Sends verlassen den Fader, sie regelt also auch ihre eigenen Ausklänge. |
| Der Ton bricht ab, wenn du in eine andere App wechselst | Ein verborgenes Browser-Tab pausiert die Wiedergabe; wenn du nur das Desktop-Fenster minimierst, läuft sie weiter. |
| Der Modus Strudel ist stumm oder das Pattern hört von selbst auf | Ist Autoplay blockiert, klicke auf die Sound-Schaltfläche in der Workbench. Das Schließen des Fensters, das Verbergen des Browser-Tabs oder das Entziehen der Desktop-Schreibrechte stoppen den Evaluator. |
| Die MIDI-Aufnahme kommt zu früh oder zu spät | Stelle den Latenzversatz im MIDI-Panel von -200 bis +200 ms ein und kalibriere ihn mit deiner Tastatur. |
| Eine lange Aufnahme hört zu früh auf | Ein Take ist auf 64 Takte begrenzt und endet auch an der Grenze für Ereignisse, Dateigröße oder Zeitleiste. Teile längere Darbietungen in aufeinanderfolgende Clips auf. |
| Der Export ist stumm oder bricht ab | WAV rendert einen endlichen Durchgang der Arrangierung und hängt einen Effektausgang an; die Transportschleife und das Metronom werden nicht exportiert. Der gesamte Render einschließlich Ausgang ist auf fünf Minuten, 12.000 Noten und 256 überlappende Stimmen begrenzt. |
| Es lässt sich nichts speichern | Im schreibgeschützten Desktop-Modus funktionieren Öffnen und Abspielen, aber Bearbeiten, Aufnehmen und Speichern sind abgeschaltet. |
| Dein eigener Synth fehlt in einem anderen Browser | Eigene Synths liegen nur im Browser. Ein Projekt aus einem anderen Browser öffnet trotzdem und behält seine Spur, der Synth erscheint dort aber als „Missing synth“, bis du ihn dort neu designst. |
| Der Tracker zeigt einen Engine-Hinweis | Die WebAssembly-Engine konnte nicht geladen werden. Lade die Seite neu; der Rest von Synth Studio arbeitet weiter. |
| Ein Modul öffnet im Player statt im Editor | Der Editor nimmt ProTracker-MODs mit 4, 6 oder 8 Kanälen; andere Formate und MODs mit mehr Kanälen sind nur abspielbar. |
| „An Arrange senden“ lehnt das Modul ab | Ein Tracker-Clip speichert das Modul, und das darf höchstens 1 MiB groß sein. |
| SID Studio zeigt einen Engine-Hinweis | Die WebAssembly-Engine konnte nicht geladen werden. Lade die Seite neu; der Rest von Synth Studio arbeitet weiter. |
| Ein RSID- oder BASIC-Stück bleibt stumm | Diese Stücke brauchen die C64-ROMs, die AuraGo mitliefert. Meldet der Player sie als fehlend, lade die Seite neu. |
| „An Arrange senden“ lehnt eine SID-Datei ab | Ein SID-Clip speichert die Datei; sie muss eine PSID- oder RSID-Datei von höchstens 128 KiB sein. |
| Der Tab Speech zeigt einen Engine-Hinweis | Die Sprach-Engine (`speech.wasm`) konnte nicht geladen werden. Lade die Seite neu; der Rest von Synth Studio arbeitet weiter. |
| Ein Sprach-Clip bleibt stumm | Der Clip braucht Noten: Jeder Notenanfang singt eine Silbe. Ein Clip über 180 Sekunden wird nicht gerendert; sein Status zeigt das an. |
| Eine Chip-Karte lässt sich nicht wählen | Das ROM dieses Chips konnte nicht geladen werden. Lade die Seite neu; die anderen Chips arbeiten weiter. |
| Ein Wort klingt falsch | Schreibe es mit Silbengrenzen (`Ro-bo-ter`) oder in Phonemen in eckigen Klammern, zum Beispiel `[K AH0 M P Y UW1 T ER0]`. Klicke das Wort in der Silbenleiste an, um seine Phoneme zu bearbeiten. |
| Englische Wörter klingen seltsam | Das englische Wörterbuch konnte nicht geladen werden; dann bestimmen Ausspracheregeln die Aussprache jedes Wortes. Lade die Seite neu. |

---

**Siehe auch:** [Kapitel 4: Web-Oberfläche](./04-webui.md) · [Kapitel 22: Interne Tools](./22-internal-tools.md) · [Kapitel 26: Video Studio](./26-video-studio.md) · [Kapitel 14: Sicherheit](./14-security.md) · [Kapitel 16: Troubleshooting](./16-troubleshooting.md)

---

**Vorheriges Kapitel:** [Kapitel 34: Storymaker](./34-storymaker.md)
**Nächstes Kapitel:** [Kapitel 37: StarTrader](./37-startrader.md)
