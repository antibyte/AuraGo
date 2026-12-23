# Kapitel 36: Synth Studio – Synthesizer und DAW im Virtual Desktop

Synth Studio ist ein Synthesizer und eine kleine DAW im Virtual Desktop. Der Ton entsteht auf dem Rechner, der den Browser
ausführt; der AuraGo-Server speichert nur die Projektdateien über die reguläre Desktop-Datei-API. Einen Cloud-Musikdienst und
einen Audio-Nebenprozess brauchst du nicht.

Du ordnest Spuren und Clips an, designst eigene Klänge, spielst mit Akkordpads und Arpeggios, programmierst Patterns live in
Strudel und mischst das Ergebnis. Der vollständige Vertrag steht im [Synth-Studio-Handbuch](../../synth-studio.md).

## Inhaltsverzeichnis
1. [Synth Studio öffnen](#synth-studio-öffnen)
2. [Oberflächen](#oberflächen)
3. [Die neun Arbeitsmodi](#die-neun-arbeitsmodi)
4. [Die Bibliothek](#die-bibliothek)
5. [Regler, Fader und Kurven](#regler-fader-und-kurven)
6. [Der Master-Streifen](#der-master-streifen)
7. [Strudel-Livecoding](#strudel-livecoding)
8. [Der Tracker](#der-tracker)
9. [SID Studio](#sid-studio)
10. [Retro Speech](#retro-speech)
11. [Musikalische Werkzeuge](#musikalische-werkzeuge)
12. [MIDI-Tastatur und Dateien](#midi-tastatur-und-dateien)
13. [Speichern und Exportieren](#speichern-und-exportieren)
14. [Wenn kein Ton kommt](#wenn-kein-ton-kommt)

---

## Synth Studio öffnen

Öffne **Synth Studio** aus dem Startmenü, in der Kategorie **Kreativ**. Das Fenster öffnet sich maximiert.

Die Konsole oben bleibt in allen neun Ansichten gleich. Von links nach rechts enthält sie:
- den Projektnamen (klicke ihn an, um den Song umzubenennen) und die Schaltfläche **Projektmenü**;
- **Speichern**, **Rückgängig** und **Wiederholen**;
- die Transportsteuerung mit **Wiedergabe**, **Pause**, **Stopp** und **Aufnehmen**;
- ein Display mit der Position (**Takt · Schlag**), **Tempo**, der Taktart (**Takt**), der Tonart (ein Klick öffnet die
  Einstellungen für Tonart und Skala), dem Loop-Bereich mit den Schaltern **Schleife** und **Metronom** sowie dem Analyser
  (ein Klick wechselt seine Ansicht);
- die Ausgangsanzeige (ein Klick öffnet den Master-Streifen **Master**), den Regler **Master-Pegel**, die Taste
  **Bibliothek** und die Taste **MIDI-Tastatur**.

In **RB-338**, **Tracker**, **SID**, **Speech** und **Strudel** zeigt die Konsole den eigenen Transport und das eigene Display
des Geräts an derselben Stelle; der Song-Transport ist ausgeblendet. Die Statuszeile unten zeigt den Speicherstatus, die
Auswahl **Aktiver Track** mit den Schaltflächen **M** (Stummschalten) und **S** (Solo) sowie eine Zeile mit Tastenhinweisen.

Die Leertaste spielt und pausiert, wenn kein Knopf den Fokus hat. `Alt+L` öffnet und schließt die Bibliothek, `Strg/Cmd+S`
speichert, `Strg/Cmd+Umschalt+S` speichert eine Kopie, `Strg/Cmd+Z` macht rückgängig und `Strg/Cmd+Umschalt+Z` stellt wieder
her. `Esc` schließt das oberste offene Overlay: die Geführte Tour, das MIDI-Panel, den Master-Streifen oder die Bibliothek.

Bei schmaleren Fenstern passt sich das Layout an. Unter etwa 1.400 px Breite
entfällt in der Konsole die dB-Anzeige neben dem Master-Regler, unter etwa 1.240 px stehen Bedienung und Transport in zwei
Zeilen. Unter etwa 1.100 px zeigt die Leiste links nur noch Symbole; die Namen bleiben in den Tooltips.

Das **Projektmenü** enthält **Neuer Song**, **Projekt öffnen**, **Kopie speichern**, **MIDI importieren**, die Gruppe
**Exportieren** (siehe [Speichern und Exportieren](#speichern-und-exportieren)), **Beispielsong**, die Wahl unter
**Oberfläche** und die **Geführte Tour**.

Ein Projekt nutzt 4/4 und ein konstantes Tempo von 40–240 BPM, mit höchstens sechzehn Spuren (bis zu fünfzehn melodischen
Spuren plus Drum- oder gerenderten RB-338-, Tracker- oder SID-Audio-Clips und Retro-Speech-Spuren). **Beispielsong** lädt
„Neon Sketch“, einen Synthwave-Song in a-Moll mit 112 BPM über 32 Takte. Der leere Song bietet unter „Starte einen Loop“
die Vorlagen Elektronisch, Entspannt und Retro an; sie sind Sechzehntakt-Sätze, die pausiert starten. Ein verborgener
Browser-Tab pausiert die Wiedergabe; wenn du nur das Desktop-Fenster minimierst, läuft sie weiter. Das Menü **Demo-Songs**
im Speech-Tab lädt einen von vier Songs (siehe [Retro Speech](#retro-speech)).

## Oberflächen

Synth Studio gibt es in drei Oberflächen: **Graphit** (der Standard), **Nussbaum** und **Silber**. Wähle eine unter
**Oberfläche** im **Projektmenü**. Die Wahl bleibt in diesem Browser gespeichert und gilt für jedes offene
Synth-Studio-Fenster. Eine Oberfläche ändert nur das Aussehen; Klang und Projekt bleiben gleich.

## Die neun Arbeitsmodi

Die Leiste links schaltet zwischen neun Arbeitsbereichen um. Sie hat zwei Gruppen: **Song** mit **Arrangieren**,
**Sound**, **Spielen** und **Mixer**; **Geräte** mit **RB-338**, **Tracker**, **SID**, **Speech** und **Strudel**. Die
Tasten `Alt+1` bis `Alt+9` öffnen die Modi in der Reihenfolge der folgenden Tabelle, die nicht die Reihenfolge der Leiste
ist.

| Taste | Modus | Wofür er da ist |
|-------|-------|-----------------|
| `Alt+1` | **Arrangieren** | Die Zeitleiste mit Spuren und Clips. Jede Spur hat ein **FX**-Abzeichen, das **Sound-Design** für diese Spur öffnet. Wähle einen Clip, um seine Noten im unteren Bereich zu bearbeiten; er hat die Reiter **Noten**, **Sound** und **Kanal**. **Schnell-Klang** öffnet den Reiter Sound des Bereichs. Melodische Piano-Rolls bieten **Skalen-Falt**, um Tasten außerhalb der Skala auszublenden, sowie **Editor vergrößern** und **Schließen** für den Noteneditor. |
| `Alt+2` | **Sound-Design** | Der Klang der gewählten Spur: links die Spurliste und die **Presets**, daneben der Klang mit der **Effektkette** (bis zu vier Effekte) und einer spielbaren Klaviatur mit **Oktave** und **Halten**. Bei einer Schlagzeugspur stehen dort Pads. **Sound gestalten** öffnet den Synthesizer. |
| `Alt+3` | **Spielen** | Eine Tonart-Leiste über zwei Reitern: **Live-Bühne** (Szenen, Akkord-Pads, das **XY-Pad**, **Live-Effekte**, die Aufnahme und die Automation) und **Kompositions-Studio** (die Generatoren mit Ziel-Clip und Vorschau). |
| `Alt+4` | **Mixer** | Der **Spur-Mixer**: ein Kanalzug je Spur mit bis zu vier Effekten, den Sends für Hall und Echo, Panorama, **M**, **S** und Fader. Rechts daneben steht der **Ausgang** mit Pegel, EQ, Kompressor, Hall und Echo. |
| `Alt+5` | **Strudel** | Der Livecoding-Editor über die volle Höhe, mit einer einblendbaren **Referenz**-Seitenleiste klickbarer Snippets. |
| `Alt+6` | **RB-338** | Das Doppel-303/808/909-Rack, standardmäßig in der **Fokus-Ansicht** oder im klassischen **Voll-Rack**. **An Arrange senden** sendet einen Clip von höchstens 512 KiB. |
| `Alt+7` | **Tracker** | Der ProTracker-MOD-Editor und ein Player für Amiga- und PC-Modulformate, mit **Demos** und **An Arrange senden**; siehe [Der Tracker](#der-tracker). |
| `Alt+8` | **SID** | Der GoatTracker-2-Editor für den Soundchip des Commodore 64 und ein SID-Player mit 50 klassischen Stücken, mit **Demos** und **An Arrange senden**; siehe [SID Studio](#sid-studio). |
| `Alt+9` | **Speech** | Retro Speech: drei emulierte Sprachchips (TI-99/4A, Votrax SC-01A, SPO256-AL2) sprechen und singen deutschen und englischen Text, mit Vorlagen, Silben, Testtastatur und vier Demo-Songs; siehe [Retro Speech](#retro-speech). |

Doppelklicke eine freie Spur, um einen Clip anzulegen, und wähle einen Clip aus, um die Noten im Piano-Roll oder im
Schlagraster zu bearbeiten.

## Die Bibliothek

Die Klangbibliothek ist eine Schublade, die von der Seite hereinfährt. Standardmäßig ist sie zu. Öffne und schließe sie mit
der Schaltfläche **Bibliothek** in der Konsole oder mit `Alt+L`; der Zustand der Schublade wird gemerkt.

- **Werksbänke.** Fünf Bänke mit je vierundzwanzig Synthesizer-Voreinstellungen — Drums, Bass, Leads, Pads und Keys/Plucks —
  insgesamt 120 Werksklänge. Es sind kompakte synthetisierte Näherungen, keine aufgenommenen akustischen Orchester.
- **General MIDI.** Die zusätzliche General-MIDI-Bank enthält 128 synthetisierte Klänge und ein Schlagzeug.
- **Meine Synths.** Programmiere mit dem eingebauten Synthesizer einen eigenen Klang, dann landet er in der Bank „Meine
  Synths“, erscheint in den Instrumentlisten wie eine Werksbank und bleibt in diesem Browser. Es werden höchstens
  vierundzwanzig eigene Synths behalten.
- **Suche und Schlagworte.** Die Bibliothek trennt Auswahl, Vorschau und Einfügen und sucht in allen Bänken, bis du eine
  Kategorie wählst. Das Suchfeld heißt „Sound suchen…“. Die Suche trifft Namen und Schlagworte; die Listen **Favoriten** und
  **Zuletzt verwendet** bleiben pro Browser.
- Das **Synth Studio Kit** deckt 48 Schlagnoten ab (35 bis 81 und 85), alle in einem
  einheitlichen Klang. Das separate
  Instrument **GM Drums** folgt stattdessen der General-MIDI-Schlagkarte.

## Regler, Fader und Kurven

Werte stellst du mit Drehreglern und Fadern ein. Ziehe einen Drehregler nach oben oder unten, um ihn zu ändern; mit
`Umschalt` geht es feiner. Hat er den Tastaturfokus, ändern ihn auch das Mausrad und die Pfeiltasten. Ein Doppelklick setzt
ihn zurück, wenn es einen Standardwert gibt. Die Spurlautstärke in **Arrangieren** ist ein waagerechter Fader, die Fader im
**Mixer** sind senkrecht.

Ein Fader, den du an seiner Kappe greifst, springt nicht; ein Klick neben die Kappe bringt ihn dorthin. Im Mixer ist die Kappe
oben 0 dB, und ein Doppelklick bringt einen Fader auf 0 dB zurück.

Der Hüllkurven-Abschnitt des Sound-Designers benutzt vier senkrechte Fader (Anstieg, Abfall, Halten, Ausklang) neben dem
Bild der Hüllkurve. Die Punkte im Bild und in der Filterkurve lassen sich ebenfalls ziehen. Der Designer arbeitet mit einem
Entwurf in diesem Browser: Deine Züge ändern den Entwurf und die Vorschau, erzeugen aber keinen Undo-Schritt im Projekt.

Das Klangpanel bietet **Sound gestalten** an und macht daraus einen vollen Synthesizer über dem Patch-Modell der
Stimmen-Engine: 14 Oszillator-Wellenformen (inklusive Zugriegel-Orgel, Metall-Glockenspiel, warmem Analog-Sägezahn und
hohlem Rohrblatt), Sub-Oszillator und Rauschen, drei FM-Modulatoren, das Filter, die Lautstärkehüllkurve, die
Tonhöhenkurve und ein LFO. Mit **Mutieren** variierst du den aktuellen Entwurf behutsam, und **Zufallsklang** erzeugt auf
Knopfdruck spielbare Patches aus sechs musikalischen Archetypen. Jede Änderung meldet sofort ein Vorschaumodul neu an,
sodass die Anhörtasten immer den aktuellen Entwurf spielen.

## Der Master-Streifen

Die Ausgangsanzeige in der Konsole öffnet den Master-Streifen, der **Master** heißt. Er enthält den Ausgangspegel, den
Kompressor mit Schwellwert, Verhältnis, Knie, Anstieg und Ausklang, einen Drei-Band-EQ, einen Brickwall-Limiter, die
Stereo-Breite und den Charakter der gemeinsamen Plate- und Echo-Busse. Der Limiter ist eine transparente Ausgangsgrenze
bei −0,3 dBFS: Pegel unterhalb des Knies bleiben unverändert, lautere Spitzen werden sanft auf die Grenze geführt statt zu
clippen. Wiedergabe und WAV-Export teilen sich denselben Wert; die Grenze liegt hinter Stereo-Breite und Live-Effekten.

Der große Regler für den Ausgangspegel zeigt Dezibel (`−∞` bei null), daneben stehen die Pegelanzeigen für links und rechts.
Der Regler **Master-Pegel** in der Konsole stellt denselben Pegel ein. Die Lampe **Clip** leuchtet bei einer Übersteuerung.
Die Anzeigen verändern den Ton nie.

Im Mixer bleibt der Master-Streifen neben den Kanälen angedockt. In den anderen Ansichten öffnet er sich als Feld rechts.

Die EQ-Gruppe zeigt den live berechneten Frequenzgang der drei Bänder, und der Sound-Designer zeigt den Frequenzgang des
Stimmenfilters (Typ, Grenzfrequenz, Resonanz) mit einer Grenzfrequenzmarke. Die Kurven sind reines SVG, berechnet aus
denselben Filtertypen, Frequenzen und Grenzfrequenzabbildungen, die auch die Audio-Engine nutzt.

Jede Spur trägt eine geordnete Kette aus bis zu vier Effekt-Einschüben plus zwei Sends. Die Anzeige zählt die belegten
Plätze, zum Beispiel `2 / 4`. Zur Auswahl stehen 21 Effekte: Chorus, Phaser, Tremolo, Flanger, Rotary, Bitcrush, Soft
Clip, Drei-Band-EQ, Stereo-Breite, Cabinet, Delay, Reverb, Tape, Auto Pan, Ring Mod, **Shimmer-Hall**,
**Ping-Pong-Delay**, **Wavefolder**, **Formantfilter** (Vokal-Morphing A–U), **Kammresonator** und **Auto-Filter**. In der
Sound-Ansicht kannst du Effekte in der Kette nach vorn oder hinten rücken, aus- und einschalten oder unter **Ketten…**
eine fertige Zusammenstellung laden. Jeder Einschub stellt seine eigenen Charakterparameter bereit. Die Kette läuft nach
dem Spur-Pan, und die Reverb- und Delay-Sends verlassen den Fader, weshalb die Spurlautstärke auch ihre eigenen Ausklänge
regelt. Ein Klick auf den Analyser in der Konsole wechselt seine Ansichten.

## Strudel-Livecoding

Wechsle in den Modus **Strudel** (`Alt+5`), um Patterns mit der lokalen Strudel-1.4.0-Engine zu schreiben und laufen zu
lassen. **Start / Aktualisieren** oder Strg+Enter wertet den aktuellen Code aus; Updates behalten die laufende Uhr. Die
Schaltfläche **Stopp** und Stopp/Pause der Konsole halten ihn sofort an. Ein Start der Arrangierung stoppt Strudel, und
Strudel startet die Arrangierung nicht. Das Schließen des Fensters, das Verbergen des Browser-Tabs oder das Entziehen der
Desktop-Schreibrechte stoppen ebenfalls den Evaluator.

Die Werkzeugleiste enthält **Start / Aktualisieren**, **Stopp**, eine Statusanzeige, **Beispiele**, das Menü **Datei** mit
**Code öffnen** und **Code herunterladen** sowie die Links zur **Anleitung**. Die Seitenleiste **Referenz** listet klickbare
Snippets für Schlagzeug, Effekte und Synths und lässt sich einklappen.

Die acht eingebauten Demo-Stücke (Neon-Synthwave, Acid-Techno, Liquid Drum & Bass,
Klangfläche, Dub-Techno, Melodie, Rhythmus und 8-Bit-Chiptune) benutzen eingebaute
Synthesizer und AudioWorklet-Effekte. Lokal synthetisierte Drum-Stimmen (`bd`, `sd`,
`cp`, `hh`, `oh`, `rim`, `cb`, `lt`, `mt`, `ht`) ersetzen die Drum-Samples des
Online-REPLs, sodass Patterns wie `s("bd sd cp hh")` ohne Netz und Downloads
funktionieren. Externe Sample-Bänke (`samples(...)`), MIDI und Mikrofonzugriff
sind im Evaluator gesperrt.

Der Skizzenentwurf (höchstens 64 KiB) bleibt in diesem Browser. **Code öffnen** importiert eine `.strudel`-Textdatei nach
einer Rückfrage; **Code herunterladen** speichert eine portable Kopie. Dieser Code ist getrennt von der `.aurasynth`-Datei
der Arrangierung, der Undo-Historie und den WAV-, MIDI- und Spur-Exporten, also exportiere ihn, bevor du den
Browser-Speicher leerst. Ist Autoplay blockiert, klicke auf „Hier klicken, um den Ton zu aktivieren“ in der Workbench.
Fehler erscheinen über dem Editor und halten den Evaluator an; behebst du den Code und startest ihn neu, beginnt eine
frische Instanz. Der Evaluator hat einen undurchsichtigen Sandbox-Origin und kann weder das DOM noch den Speicher, die
Zugangsdaten oder die API-Antworten des Desktops lesen. Strudel und seine Integration stehen unter AGPL-3.0-or-later.

## Der Tracker

Der Modus **Tracker** (`Alt+7`) bearbeitet ProTracker-MOD-Dateien und spielt die klassischen Amiga-
und PC-Modulformate ab. Originale Player laufen als WebAssembly im Browser: libopenmpt mit einer
kleinen AuraGo-Bearbeitungserweiterung und der HivelyTracker-Replayer. Ein Umschalter wählt **Editor** oder **Player**.
Die Konsole zeigt den eigenen Transport des Trackers. Startest du die Tracker-Wiedergabe, stoppen Arrange, Strudel und RB-338,
und umgekehrt.

**Editor.** Der Editor arbeitet mit MOD-Dateien mit 4, 6 oder 8 Kanälen. Das Menü **Datei**
enthält **Neu**, **Öffnen**, **Speichern**, **Speichern unter** und **WAV exportieren**; daneben liegen **Demos** und
**An Arrange senden**.
- Links: die **Order-Liste**, mit bis zu 128 Positionen, Einfügen, Löschen und Duplizieren, Songlänge
  und Neustartposition.
- Mitte: das **Pattern**-Raster mit 64 Zeilen, mit Stumm, Solo und einer VU-Anzeige je Kanal.
- Rechts: die Liste **Samples** mit dem Inspektor (Name, Lautstärke 0–64, Finetune -8..+7, Loop-Start und -Länge).
- Konsole: **Song abspielen**, **Pattern abspielen**, **Stopp** und **Edit** (Editiermodus), dazu die Anzeige mit Position,
  Pattern und Zeile, **Speed**, **BPM**, **Folgen** und **MIDI**.
- Werkzeugzeile: Rückgängig und Wiederholen, **Oktave**, **Schritt**, **Lautstärke** und **Ausgabe** mit dem Amiga-Modell
  (A500 oder A1200) und der Stereotrennung.
- Schublade unten: Die Tasten **Sample-Editor**, **Sample-Browser** und **Effektreferenz** öffnen sie.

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
- Der Sample-Browser listet die klassischen Sample-Disketten ST-01..ST-10 von Aminet: Ein Klick auf einen Namen
  spielt ein Sample an, **Übernehmen** legt es samt Loop in den gewählten Platz.

**Player.** Der Player öffnet:
- die MOD-Familie, OctaMED, Oktalyzer, DigiBooster, S3M, XM, IT und die weiteren Formate, die
  libopenmpt liest;
- AHX und HVL.

Er zeigt Format, Titel, Nachricht, Kanäle, Subsongs und Dauer. Er bietet **Abspielen**, **Pause**, **Stopp**, die
Subsong-Wahl, die **Songposition** (Spulen, nur libopenmpt-Formate), **Wiederholen**, eine schreibgeschützte
**Pattern**-Ansicht, **Kanalpegel**, ein **Oszilloskop**, den **Amiga-Filter** und die **Stereotrennung**, WAV-Export des
aktuellen Subsongs (höchstens 15 Minuten), **Im Editor öffnen** für MODs mit höchstens acht Kanälen sowie die Liste
**Tracker-Module** mit **Zuletzt geöffnet**.

**UADE:** Exotische Amiga-Formate wie Future Composer, TFMX, Hippel, Delta Music und Sonic Arranger
spielt UADE ab (GPL-2.0-or-later). Braucht ein Format eine zweite Datei, etwa TFMX `mdat.*` mit
`smpl.*`, liest der Player sie aus demselben Desktop-Ordner oder aus den zusammen hochgeladenen
Dateien und nennt sie, wenn sie fehlt.

**Demos.** **Demos** lädt eines von fünf eigenen Modulen: „Copper Bars“, „Warehouse 92“,
„Crystal Keep“ und „Quiet Pixels“ mit je vier Kanälen sowie „Eight Lanes“ mit acht Kanälen. Alle
sind auf dieselbe Lautheit gemastert.

**An Arrange senden.** Berechnet den **Ganzen Song** oder das **Aktuelle Pattern** zu einem Clip auf einer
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

Der Modus **SID** (`Alt+8`) schreibt und spielt Musik für den Soundchip des Commodore 64, den SID. Ein Umschalter wählt
**Editor** oder **Player**. Wie der Tracker zeigt der Modus den eigenen Transport in der Konsole und blendet den
Song-Transport aus; sein Start stoppt die Wiedergabe in den anderen Modi. Die Engines sind der Originalcode von
GoatTracker 2 und libsidplayfp, nach WebAssembly übersetzt; sie laufen in deinem Browser. Lässt sich eine Engine nicht
laden, zeigt der Tab einen Hinweis, und der Rest von Synth Studio arbeitet weiter. Blockiert der Browser Autoplay, klicke
auf den Ton-Hinweis im Tab.

**Editor.** Der Editor arbeitet mit GoatTracker-2-Songs (`.sng`):
- drei Stimmen mit je einer eigenen Order-Liste und bis zu 32 Subtunes;
- bis zu 208 Patterns mit 1 bis 128 Zeilen; jede Zeile enthält Note, Instrument und Befehl mit Wert;
- 63 Instrumente und vier Tabellen (Wave, Pulse, Filter und Speed);
- die Schublade **Werkzeuge** zeigt die **Tabellen**, die **Instrumente**, die **Register** und die Referenz der **Befehle**.

Noten gibst du über die Computertastatur ein, wie bei GoatTracker als Klaviatur über zwei Reihen, oder über eine
MIDI-Tastatur. Die Konsole bietet **Song abspielen**, **Pattern abspielen**, **Stopp**, **Edit** (Editiermodus),
**Folgen** und **MIDI**; **Oktave** und **Schritt** stehen in der Werkzeugzeile darunter. Das **SID-Modell** (6581 oder
8580), die **Videonorm** (PAL oder NTSC) und die übrigen Player-Einstellungen gehören zum Editor und zum Entwurf; die
`.sng`-Datei speichert sie nicht. Instrumente lädst und speicherst du als `.ins`-Dateien.

**Export.** **SID exportieren** und **PRG exportieren** erzeugen eine Datei, die auf einem echten C64 oder in einem
Emulator läuft. **WAV exportieren** berechnet den aktuellen Subtune.

**Player.** Der Player spielt `.sid`-Dateien (PSID und RSID) und die übrigen Formate, die libsidplayfp liest. Er zeigt
Titel, Autor, Erscheinungsjahr, Chipmodell, Takt, Subtunes, Dauer und STIL-Hinweise. Er bietet Subtune-Auswahl, Modell-
und Takt-Vorgabe, Filterkurven, Digi-Boost, Schleife, die Spieldauer, die Stimmen unter **Stimmen (Klick schaltet
stumm)**, eine Registeransicht und WAV-Export (höchstens 15 Minuten). Seine Listen sind **Klassiker** (50 Stücke aus der
High Voltage SID Collection), **Demos**, **Ordner** (ein Desktop-Ordner) und **Zuletzt**. Die C64-ROMs, die RSID- und
BASIC-Stücke brauchen, liefert AuraGo mit.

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
- Öffnen und Speichern laufen über die Desktop-Dateidialoge (Ordner `Documents/Synth Studio`); Hochladen, Herunterladen
  und Ziehen und Ablegen funktionieren ebenso.
- Eine PSID- oder RSID-Datei (an ihrem Header erkannt), die du im Tracker-Player öffnest, wird dem Player von SID Studio
  angeboten.
- Ein ungespeicherter Song bleibt als Entwurf in diesem Browser und wird beim nächsten Öffnen des Fensters angeboten.

## Retro Speech

Der Modus **Speech** (`Alt+9`) spricht und singt Text mit Emulationen dreier Sprachchips aus den frühen 1980er-Jahren: dem
Sprachsynthesizer des **TI-99/4A** (CD2501E), dem **Votrax SC-01A** und dem **SPO256-AL2**. Die Chip-Kerne stammen aus
MAME und laufen als WebAssembly in deinem Browser; die ROMs von Votrax und AL2 liefert AuraGo mit. Wie der Tracker und SID
Studio zeigt der Tab seinen eigenen Transport in der Konsole und blendet den Song-Transport aus. Startest du die
Wiedergabe in einem dieser Modi, stoppt die Wiedergabe in allen anderen. Lässt sich die Engine nicht laden, zeigt der Tab
einen Hinweis, und der Rest von Synth Studio arbeitet weiter.

**Was die Chips können.** Geprüft haben wir das mit einer Spracherkennung, nicht mit Zuhörern. Auf Englisch ist der
TI-99/4A am besten zu verstehen, bei einzelnen Wörtern wie bei ganzen Sätzen; dem Votrax und dem SPO256-AL2 gelingen
kurze, einfache Wendungen am besten. Beim Singen sind alle drei bei tiefen Tönen am deutlichsten, bis etwa B3, darüber
werden sie undeutlicher. Deutsche Sätze sind auf allen drei Chips schwer zu verstehen, einzelne Wörter und kurze
Wendungen gelingen besser. **Tipp:** Muss eine Zeile verständlich sein, nimm zuerst den TI-99/4A, lass ihn tief
singen, und schreibe schwierige Wörter mit Silbengrenzen oder in Phonemen.

**Der Tab, von oben nach unten:**
- Die Zielzeile zeigt **Freier Text** oder „Bearbeitung: <Spur> · <Clip>“, wenn in Arrange ein Sprach-Clip gewählt ist.
  **Neue Sprachspur** legt eine Sprachspur auf dem Chip des Tabs an, mit einem viertaktigen Clip, der den aktuellen Text
  und je Silbe eine Viertelnote enthält (höchstens sechzehn).
- Die Chip-Karten wählen den Chip: **TI-99/4A (CD2501E)**, **Votrax SC-01A** und **SPO256-AL2**. Ist das ROM eines Chips
  nicht geladen, lässt sich seine Karte nicht wählen.
- Das Textfeld hat einen Schalter für die **Sprache** (Englisch oder Deutsch) und **Vorlagen**: eine Begrüßung, einen
  Countdown, das Alphabet, einen Wetterbericht, „Ich bin ein Computer“, einen deutschen Roboter, Zahlen und einen
  Abschied.
- Die Leiste **Silben** zeigt, wie der Text zerlegt wird. Klicke ein Wort an, um seine Phoneme zu bearbeiten; sie stehen
  danach in eckigen Klammern im Text.
- Regler: **Tempo**, **Gleiten**, **Vibratotiefe**, **Vibratotempo** und **Chiptakt**. Der Chiptakt verschiebt die
  Taktfrequenz des Chips um bis zu zwölf Halbtöne; Tonhöhe und Sprechtempo ändern sich dabei gemeinsam, wie beim echten
  Chip.
- **Sprechen**, **Stopp**, **WAV exportieren** (der gesprochene Text als Mono-WAV mit 44,1 kHz und 16 Bit) und das Menü
  **Demo-Songs**.
- Die **Testtastatur** zeigt die Töne C3 bis C5 und singt den Text Silbe für Silbe. Die Computertastatur arbeitet wie im
  Tracker und in SID Studio: Die unterste Buchstabenreihe beginnt links bei C3, die oberste bei C4 und reicht bis E5. Auch
  eine MIDI-Tastatur singt auf einer Sprachspur.

Die Leertaste spricht oder stoppt, `Esc` schließt zuerst den Phonem-Editor, wenn er offen ist, und stoppt sonst. Die
Fußzeile zeigt „Esc: Stopp · Buchstabentasten: singen · Leertaste: Sprechen/Stopp · Alt+1–9: Bereiche“. Ist ein
Sprach-Clip gewählt, bearbeiten Text, Chip und Regler diesen Clip und seine Spur, und jede Änderung lässt sich rückgängig
machen.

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

**Singen in Arrange.** Füge aus der Bibliothek die Spur **Retro-Sprache** hinzu (ein Eintrag je Chip) und schreibe Noten
in ihren Clip. Die Clip-Leiste über dem Piano-Roll enthält das Feld **Sprechtext**, den Schalter **Sprache**, den
Renderstatus und **Im Speech-Tab öffnen**. Jeder Notenanfang singt die nächste Silbe; Noten, die gemeinsam beginnen,
singen eine Silbe als Akkord mit bis zu vier Stimmen. Sind alle Silben gesungen, beginnt der Text wieder von vorn. Der
Clip wird im Hintergrund gerendert und spielt dann wie jeder andere Clip; WAV- und Spuren-Export enthalten ihn. Ein Clip
ohne Noten bleibt stumm, und ein Clip über 180 Sekunden wird nicht gerendert.

**Die Demo-Songs.** Das Menü **Demo-Songs** enthält vier Songs: Silicon Heart (Synth-Pop, Englisch),
Nachtstrom (Electro, Deutsch), Lullaby for a Lost Satellite (Ballade, Englisch) und Three Chip Choir (a cappella,
Englisch). Ein Klick lädt den Song, wechselt zu Arrange und startet ihn. Bei ungespeicherter Arbeit fragt Synth Studio
zuerst nach. **Beispielsong** im Projektmenü lädt stattdessen „Neon Sketch“.

## Musikalische Werkzeuge

Der Modus Spielen bietet acht diatonische Akkordpads, Tonleitenhilfe für neun Tonleitern und Modi (Dur, Natürliches Moll,
Dorisch, Phrygisch, Lydisch, Mixolydisch, Harmonisch Moll, Moll-Pentatonik und Hirajoshi), einen live spielbaren und
druckbaren Arpeggiator (inklusive Konvergierend, Divergierend und Oberton-Pedal), gesetzte melodische und rhythmische
Variationen sowie einen euklidischen Schlaggenerator. Halte die Pads oder benutze die Bildschirm-, Tastatur- oder
MIDI-Tastatur für live gespielte Arpeggios; der Schalter **Latch** lässt den letzten Akkord nach dem Loslassen weiterlaufen.

Alle Generatoren folgen demselben Ablauf: Clip wählen, **Vorschau vorbereiten**, **Original** und **Variante** in einer
Schleife vergleichen, dann **Übernehmen** oder **Abbrechen**. Übernehmen schreibt gewöhnliche Noten als einen
Undo-Schritt. Der sichtbare Startwert, die eingegebenen Noten und die Regler bestimmen das wiederholbare Ergebnis.
Tonleiterbeschränkungen wirken nur auf neue Noten. Neue Projekte starten in C-Dur ohne Beschränkungen.

| Werkzeug | Was es tut |
|----------|------------|
| **Groove-Labor** | Quantisiert, swingt, humanisiert und transponiert einen vorhandenen Clip in einem deterministischen, gesetzten Durchgang. |
| **Akkordfolge** | Schreibt eine ganze diatonische Akkordfolge in den Clip: Pop, Ballade, Jazz, Moll, Episch, Kanon, Verträumt, Darkwave oder Trance. |
| **Basslinie** | Folgt derselben Akkordfolge mit Root-, Oktav-, Walking-, Driving-Eighth- oder Acid-303-Bounce-Mustern. |
| **Melodiegenerator** | Komponiert eine deterministische Motiv-Melodie passend zu Tonart und Tonleiter. |
| **Harmonisierer** | Ergänzt bestehende Clip-Noten um eine parallele, tonleitergebundene Harmoniestimme (Terz, Quinte, Sexte, Oktave, Power-Quinte oder Unterterz). |
| **Clip umkehren** | Spiegelt den gewählten Clip in der Zeit. |

Die sechs momentanen Live-Effekte liegen vor der Limiter-Grenze des Master-Streifens: **Filter-Drop** zieht den
Master-Tiefpass über 1,5 Beats nach unten und zurück, **Hochpass-Riser** baut über 2 Beats Spannung auf, **Stutter**
zerhackt den Mix sechzehnmal über einen Takt, **Tape-Stopp** bremst die Tonhöhe wie ein Plattenspieler herunter,
**Dub-Echo** wirft einen rhythmischen Bandpass-Echo-Impuls ein und **Beat-Roll** wiederholt einen Achtel-Ausschnitt im
Takt. Sie folgen dem aktuellen Tempo, sind reine Performance und kommen weder ins Projekt noch in den WAV-Mixdown noch in
den Spur-Export.

Lege bis zu acht benannte **Szenen** aus den aktuellen Loop-Grenzen an. Eine Szene wiederholt diesen Arrangierungsbereich;
ein weiteres Pad reiht sie für den nächsten Takt ein, und weitere Pads ersetzen diese wartende Wahl. Stopp wirkt sofort
und verwirft wartende Aktionen. Das **XY-Pad** regelt die **Klangfarbe** der gewählten Spur waagerecht und den **Hall**
senkrecht. Aktiviere **Automation aufnehmen** vor einer Geste während der Wiedergabe, um Klangfarben- und Hall-Punkte zu
schreiben; eine Geste ist ein Undo-Schritt. **Automation bearbeiten** und **Automation löschen** arbeiten auf der
gespeicherten Kurve.

## MIDI-Tastatur und Dateien

Drücke in der Konsole die Taste **MIDI**, um das Panel **MIDI-Tastatur** zu öffnen, und verbinde eine Tastatur
ausdrücklich mit **MIDI verbinden**; das Panel zeigt den Status und die Liste **Eingabegerät auswählen**. Die LED an der
Taste leuchtet, solange Noten gehalten werden. Web MIDI braucht einen unterstützenden Browser und einen sicheren Kontext
(HTTPS oder eine vom Browser anerkannte lokale Herkunft). Ein fehlendes Gerät oder eine verweigerte Berechtigung blockiert
das Bearbeiten mit der Maus nicht, und angefordert wird nur MIDI-Eingabe; SysEx und MIDI-Ausgabe werden nicht benutzt.

Wähle die Aufnahmespur, aktiviere den optionalen Ein-Takt-**Einzähler** und nimm auf. **Aufnahme quantisieren** folgt dem
aktuellen Raster. Der **Aufnahmeversatz** von -200 bis +200 ms gleicht das Eingabegerät und den Browser aus; stelle ihn
mit deiner echten Tastatur ein. Eine Aufnahme ist auf 64 Takte begrenzt; erreicht sie vorher den Grenzwert für Ereignisse,
Dateigröße oder Zeitleiste, endet sie dort und behält die aufgenommenen Noten. Teile längere Darbietungen in mehrere Clips
auf.

Der Import akzeptiert begrenzte Standard-MIDI-Dateien vom Typ 0 und Typ 1 mit konstantem unterstütztem Tempo und 4/4-Takt,
über **MIDI importieren** im Projektmenü oder im MIDI-Panel. Nicht unterstützte Controller-Nachrichten, wechselndes Tempo
oder Taktmaß, Typ 2 und SMPTE-Zeitplanung führen zu einem Fehler, statt die Arrangierung still zu verändern. MIDI-Exporte
benutzen General-MIDI-Näherungen für die eigenen Synth-Studio-Voreinstellungen; nimm WAV für den tatsächlichen
Synthesizerklang und die Ton-/Reverb-Automatisierung.

## Speichern und Exportieren

Projekte sind versionierte `.aurasynth`-JSON-Dateien im Desktop-Speicher; der Standardordner ist `Documents/Synth Studio`.
**Speichern** in der Konsole schreibt das Projekt, und **Kopie speichern** im Projektmenü schreibt es in eine neue Datei.
Neue Projekte nutzen Format v3: Harmonie auf Projektebene, bis zu acht benannte Szenen mit Taktbereich,
Automatisierungspunkte auf Spur-Ebene, eine Effektkette je Spur und ein Master-Streifen auf Projektebene. Sobald eine
gerenderte Audiospur (RB-338, Tracker oder SID) hinzukommt, wechselt das Projekt auf Format v4. Die Prüfung akzeptiert v1
bis v5; v1 und v2 bleiben unverändert gültig. Der Editor hebt eine Kopie im Speicher an. Bei einer v1-Datei verlangt das
Speichern im regulären Dialog einen neuen Dateinamen (Vorschlag `<name>.v2.aurasynth`) und lehnt ein Speichern über den
Originalpfad ab, so bleibt die Originaldatei geschützt. Eine v2-Datei wird im Speicher auf v3 gehoben und lässt sich über
den Originalpfad speichern. Eine Retro-Speech-Spur hebt das Projekt auf Format v5; ältere Dateien öffnen sich weiterhin
unverändert.

Bearbeiten erzeugt lokale Wiederherstellungsentwürfe; benannte Projekte speichern automatisch. Ein fehlgeschlagenes
Speichern lässt das Dokument geändert und behält einen rettbaren Entwurf. Im schreibgeschützten Desktop-Modus
(„Schreibgeschützt“) kannst du Dateien öffnen und abspielen, aber nicht bearbeiten, aufnehmen oder speichern.

Die Gruppe **Exportieren** im Projektmenü bietet **WAV**, **MIDI** und **Spuren (ZIP)**. Darunter können die Dateiaktionen des
Projektmenüs die WAV-, die MIDI- oder die Projektdatei `Synth Studio (.aurasynth)` per E-Mail senden.

- **WAV** lädt Stereo-44,1-kHz-PCM16 mit demselben Renderer wie die Wiedergabe herunter, einschließlich der Spureffekte.
  Es rendert einen endlichen Durchgang der Arrangierung und hängt einen Effektausgang an; die Transportschleife und das
  Metronom werden nicht exportiert. Die Ausgangsgrenze hält dichte Projekte bei −0,3 dBFS, ohne harte Clips zu erzeugen.
  Der gesamte Render einschließlich Ausgang ist auf fünf Minuten, 12.000 Noten und 256 überlappende Stimmen begrenzt.
- **Spuren (ZIP)** rendern je eine WAV pro Spur nach dem Fader und vor dem Master, mit Noten, und packen sie als
  store-only ZIP mit UTF-8-Namen. Spuren ohne Noten werden übersprungen; Masterpegel, EQ, Kompression und Breite werden
  neutralisiert, während der Plate-/Echo-Charakter und die Sends hinter dem Fader erhalten bleiben, damit die Spuren
  anderswo gemischt werden können. Die gemeinsame Ausgangsgrenze bleibt aktiv und schützt auch heiße Spuren vor Clipping.
- **MIDI** exportiert die Arrangierung für andere Programme, mit General-MIDI-Näherungen für deine eigenen Synths.

## Wenn kein Ton kommt

| Symptom | Was du prüfst |
|---------|---------------|
| Es ist überhaupt nichts zu hören | Öffne den Master-Streifen über die Ausgangsanzeige **Master** in der Konsole und lies den Ausgangspegel ab; `−∞` heißt stumm. Drehe ihn dort oder am Regler **Master-Pegel** in der Konsole hoch. |
| Die Pegelanzeige bleibt dunkel | Es kommt kein Ton am Ausgang an. Prüfe Stummschaltung, Solo und Lautstärke der Spuren und ob der Song läuft. In den Geräten zeigt deren eigene Anzeige den Pegel. |
| Eine Spur ist stumm | Prüfe den Spurkopf: Dort liegen Lautstärke, Stummschaltung und Solo. Reverb- und Delay-Sends verlassen den Fader, die Spurlautstärke regelt also auch ihre eigenen Ausklänge. |
| Der Ton bricht ab, wenn du in eine andere App wechselst | Ein verborgener Browser-Tab pausiert die Wiedergabe; wenn du nur das Desktop-Fenster minimierst, läuft sie weiter. |
| Der Modus Strudel ist stumm oder das Pattern hört von selbst auf | Ist Autoplay blockiert, klicke auf „Hier klicken, um den Ton zu aktivieren“ in der Workbench. Das Schließen des Fensters, das Verbergen des Browser-Tabs oder das Entziehen der Desktop-Schreibrechte stoppen den Evaluator. |
| Die MIDI-Aufnahme kommt zu früh oder zu spät | Stelle den **Aufnahmeversatz** im MIDI-Panel von -200 bis +200 ms ein und kalibriere ihn mit deiner Tastatur. |
| Eine lange Aufnahme hört zu früh auf | Ein Take ist auf 64 Takte begrenzt und endet auch an der Grenze für Ereignisse, Dateigröße oder Zeitleiste. Teile längere Darbietungen in aufeinanderfolgende Clips auf. |
| Der Export ist stumm oder bricht ab | WAV rendert einen endlichen Durchgang der Arrangierung und hängt einen Effektausgang an; die Transportschleife und das Metronom werden nicht exportiert. Der gesamte Render einschließlich Ausgang ist auf fünf Minuten, 12.000 Noten und 256 überlappende Stimmen begrenzt. |
| Es lässt sich nichts speichern | Im schreibgeschützten Desktop-Modus („Schreibgeschützt“) funktionieren Öffnen und Abspielen, aber Bearbeiten, Aufnehmen und Speichern sind abgeschaltet. |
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

**Siehe auch:** [Kapitel 4: Web-Oberfläche](./04-webui.md) · [Kapitel 22: Interne Tools](./22-internal-tools.md) ·
[Kapitel 26: Video Studio](./26-video-studio.md) · [Kapitel 14: Sicherheit](./14-security.md) · [Kapitel 16:
Troubleshooting](./16-troubleshooting.md)

---

**Vorheriges Kapitel:** [Kapitel 34: Storymaker](./34-storymaker.md)
**Nächstes Kapitel:** [Kapitel 37: StarTrader](./37-startrader.md)
