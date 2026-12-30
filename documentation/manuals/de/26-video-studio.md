# Kapitel 26: Video Studio – Videos im Virtuellen Desktop schneiden

Video Studio ist der Mehrspur-Videoschnitt im Virtuellen Desktop. Du legst Clips, Musik und Bilder auf eine Zeitleiste,
fügst Titel, Effekte und Übergänge hinzu und exportierst eine MP4-Datei, die AuraGo auf dem Server mit FFmpeg rendert.
Gedacht ist es für Projekte von bis zu 60 Minuten. Es ist keine Kamera-App, kein Untertitel-Generator und kein
KI-Schnittassistent, und es ist ab Werk ausgeschaltet.

Technische Details für Admins stehen in der [Betriebsreferenz](../../video-studio.md) (englisch).

## Inhaltsverzeichnis
1. [Einschalten](#einschalten)
2. [Erste Schritte](#erste-schritte)
3. [Medien und Zeitleiste](#medien-und-zeitleiste)
4. [Keyframes und Geschwindigkeitsrampen](#keyframes-und-geschwindigkeitsrampen)
5. [Farbe, Effekte, Masken und Keying](#farbe-effekte-masken-und-keying)
6. [Übergänge und Animationen](#übergänge-und-animationen)
7. [Vorschau, Bereichsprüfung und Export](#vorschau-bereichsprüfung-und-export)
8. [Projekte und Versionen](#projekte-und-versionen)
9. [Optionale KI-Clips](#optionale-ki-clips)
10. [Gut zu wissen: Grenzwerte](#gut-zu-wissen-grenzwerte)
11. [Tastenkürzel](#tastenkürzel)
12. [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)
13. [Wenn etwas nicht klappt](#wenn-etwas-nicht-klappt)

---

## Einschalten

Video Studio ist ab Werk ausgeschaltet. Ein Admin schaltet es unter **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** ein:

- **Virtuellen Desktop aktivieren** muss zuerst an sein. Erst dann erscheinen die Einstellungen von Video Studio.
- **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Video Studio → „Video Studio aktivieren“ (`video_studio.enabled`, Voreinstellung
  `false`). Ein Neustart ist nicht nötig; der Server liest die gespeicherten Werte bei jeder Anfrage.
- **Projekte schreibgeschützt öffnen** (`video_studio.readonly`, Voreinstellung `false`) öffnet jedes Projekt
  schreibgeschützt, wie der **Schreibgeschützte Modus** des Virtuellen Desktops. Abspielen und das Stoppen laufender
  Aufgaben gehen weiter, Änderungen nicht.
- **Video Studio prüfen** zeigt, ob der Server bereit ist (vorher speichern). Ein gutes Ergebnis lautet „Video Studio ist
  bereit.“ und nennt den Encoder.
- **FFmpeg:** Das Docker-Image enthält FFmpeg und FFprobe. Native Installationen brauchen beide im `PATH` oder einen Pfad
  unter **FFmpeg-Programmpfad (leer: automatisch)** (`video_studio.ffmpeg_path`). Effekte und Übergänge, die das FFmpeg
  des Servers nicht darstellen kann, sind im Editor ausgegraut.
- **Agent:** Video Studio fügt dem Agenten kein Werkzeug hinzu. Er kann deine Projekte weder öffnen noch ändern. KI-Clips
  laufen über die separate Videogenerierung.

Solange es aus ist, erscheint die App im Startmenü (Kategorie **Kreativ**) und zeigt „Video Studio ist in den
Einstellungen deaktiviert.“

## Erste Schritte

1. Öffne **Video Studio** aus dem Startmenü (Kategorie **Kreativ**). Das Fenster öffnet sich maximiert und zeigt die
   Startseite oder dein Projekt.
2. Klicke unter **Neues Projekt** auf ein Format: **Querformat**, **Hochformat**, **Quadrat** oder **Feed**. Wähle Namen,
   Größe und Bildrate und klicke dann **Projekt anlegen**. Größen: Querformat 720p, 1080p, 1440p oder 4K; Hochformat
   720p, 1080p oder 4K; quadratisch 720p, 1080p oder 2160p; 4:5 mit 1080 × 1350. Bildraten: 24, 25, 30, 50 oder 60 fps,
   dazu die NTSC-Raten 23,976, 29,97 und 59,94 fps.
3. Füge Medien mit **Medien hochladen** oder **Aus Dateien wählen** (Dateien auf dem Desktop) hinzu oder ziehe Dateien in
   das Fenster. Später findest du beides unter **Importieren** in der Bibliothek.
4. Drücke **+** bei einem Bibliothekseintrag, um ihn an die Abspielposition zu setzen, oder ziehe ihn auf eine Spur. Die
   `Leertaste` spielt ab und hält an.
5. Klicke oben rechts auf **Exportieren**, wenn das Video fertig ist.

**Das Fenster.** In der Kopfzeile stehen der Projektknopf, der Speicherstand, die Arbeitsbereiche und **Befehl suchen**.
Sie liegt in der Titelleiste, zusammen mit den Menüs und den Fensterknöpfen, damit der Schnitt mehr Platz hat. An einer
freien Stelle verschiebst du damit das Fenster. Ist das Fenster schmal, werden die Menüs zu einem Menüknopf.
Ein Arbeitsbereich ordnet das Fenster für eine bestimmte Arbeit an:

- **Plan** macht aus einer Idee ein Storyboard (siehe [Planmodus](#planmodus)). Er erscheint nur, wenn der Planmodus
  verfügbar ist. Auf der Startseite beginnst du ein Projekt mit **Mit dem Agenten planen** gleich auf diese Weise.
- **Schnitt** hat links die Bibliothek, in der Mitte das Bild, rechts den Inspektor und unten die Zeitleiste. Der
  Inspektor zeigt die Einstellungen des ausgewählten Clips.
- **Farbe** ist für die Farbkorrektur da.
- **Exportieren** macht aus dem Projekt eine Datei.

Ziehe an den Rändern zwischen den Bereichen, um ihre Größe zu ändern.

**Auf dem Handy** bleibt das Bild oben. Die Leiste unten öffnet **Medien**, **Titel**, **Effekte** und **Clip**; unter
**Mehr** findest du alles Übrige, zum Beispiel Sticker, Übergänge, den Plan, die Farbe und die Einstellungen. Ziehe einen
geöffneten Bereich nach unten, um ihn zu schließen. In der Zeitleiste gilt: Wischen verschiebt die Ansicht, Tippen wählt
einen Clip aus, und an seinen weißen Enden kürzt du ihn. Halte einen Clip gedrückt, um sein Menü zu öffnen, oder halte und
bewege ihn, um ihn zu verschieben. Mit zwei Fingern zoomst du.

**Du findest etwas nicht?** Drücke `Strg+K` oder klicke auf **Befehl suchen** und tippe, was du tun willst. Die Liste
führt den Befehl aus, zeigt sein Tastenkürzel und sagt, warum etwas gerade nicht geht. Sie findet auch Clips und
Markierungen. `?` öffnet die Liste aller Tastenkürzel.

Das Projekt speichert sich selbst. In der Kopfzeile steht dann **Gespeichert**; `Strg+S` speichert sofort. `Strg+Z` macht
einen Schritt rückgängig.

## Medien und Zeitleiste

Importe werden in das Projekt kopiert, deine Originaldatei ändert sich nie. Unter **Importieren** findest du
**Hochladen …** für Dateien von deinem Gerät und **Aus Dateien …** für Dateien auf dem Desktop. Gängige Formate
funktionieren, zum Beispiel MP4, MOV, MKV, WebM, MP3, WAV, FLAC, PNG, JPEG und WebP, dazu `.cube`-Dateien mit
Farbtabellen. Von einem GIF wird das erste Bild übernommen. JPEG- und GIF-Bilder kommen über **Hochladen …** oder durch
Ziehen in das Fenster ins Projekt. Ein Video, dessen längere Seite mehr als 16-mal so lang ist wie die kürzere, wird
abgelehnt.

- **Ordnung halten:** **Neuer Ordner** steht unter **Importieren**. Ziehe Medien auf einen Ordner. **Nach Art filtern**
  zeigt nur eine Medienart, **Ansicht und Sortierung** wechselt zwischen Kacheln und Liste.
- **Mehrere Einträge:** Wähle sie mit `Strg`- oder `Umschalt`-Klick aus. Eine Leiste fügt sie gemeinsam hinzu, verschiebt
  oder entfernt sie. Ein Rechtsklick öffnet das Menü eines Eintrags.
- **Aus der Kamera-App:** **An Video Studio senden** fügt dort ein aufgenommenes Video einem Projekt deiner Wahl hinzu. Es
  erscheint in den Medien; die Zeitleiste bleibt, wie sie ist.

Die Zeitleiste hat bis zu acht Video-, acht Audio- und acht Overlay-Spuren und bis zu 2000 Clips. Ein Clip, den du auf
eine Spur ziehst, überschreibt darunterliegendes Material; mit gehaltener Taste `Strg` fügst du ihn ein. Jeder
Spurkopf hat Knöpfe zum Stummschalten, Ausblenden und Sperren und ein Menü `…`, zum Beispiel für Höhe, Zielspur und
Löschen. Ein Doppelklick auf den Namen benennt die Spur um.

- **Werkzeuge:** Auswahlwerkzeug (`V`), Trimmwerkzeug (`T`) und Klingenwerkzeug (`B`). Mit dem Auswahlwerkzeug ziehst du
  am Rand eines Clips, um ihn zu kürzen oder zu verlängern. Mit dem Trimmwerkzeug ziehst du an einem Schnitt, um ihn zu
  verschieben, oder an einer freien Kante, damit der Rest der Spur nachrückt. Mit der Klinge klickst du auf einen Clip,
  um ihn zu teilen. Eine Zeile in der Zeitleiste sagt, was die Maus gerade tut.
- **Bearbeiten:** `S` teilt den ausgewählten Clip an der Abspielposition. `Entf` löscht, `Umschalt+Entf` löscht und
  schließt die Lücke. **Einrasten (N)** lässt Clips an anderen Clips, am Abspielkopf, an Markierungen und am Ein- und
  Auspunkt haften. **Magnetisch: Lücken schließen** schließt Lücken beim Verschieben und Löschen.
- **Ton:** Ziehe an der Linie eines Audioclips, um die Lautstärke zu ändern, und an den Griffen an seinen Enden, um ihn
  ein- und auszublenden. `Strg+L` verknüpft die ausgewählten Clips, damit Video und Ton zusammen bewegt werden (noch
  einmal löst sie). **Audio lösen** macht den Ton zu einem eigenen Clip, **Audio wieder anfügen** holt ihn zurück.
- **Tempo:** Du findest es im Inspektor im Reiter **Clip**, von 0,25× bis 16×. Der Ton behält seine Tonhöhe bis 4×. Dort
  stehen auch **Rückwärts abspielen** und **Standbild einfügen**.
- **Position und Größe:** Klicke auf ein Bild und ziehe es oder seine Ecken. Genaue Werte stehen im Inspektor im Reiter
  **Bild**. Staple Videospuren, um ein kleines Bild in einem großen zu zeigen.
- **Titel und Sticker:** Ein Klick auf **Titel**, **Untertitel**, **Bauchbinde**, **Abspann** oder einen Sticker setzt
  ihn an die Abspielposition auf eine Overlay-Spur. Ein Doppelklick auf einen Titel in der Zeitleiste öffnet seinen Text.
  Sticker bewegen sich nicht von selbst.
- **Markierungen:** `M` setzt eine Markierung an der Abspielposition. Ein Doppelklick auf die Fahne gibt ihr Namen, Farbe
  und Notiz.
- **Quellmonitor:** Ein Doppelklick auf einen Bibliothekseintrag zeigt ihn dir vorab. **Quelle** und **Programm** über dem
  Bild wechseln zwischen dem Eintrag und deiner Zeitleiste. `I` und `O` markieren den Teil, den du brauchst. **Einfügen**
  (`,`) und **Überschreiben** (`.`) setzen ihn auf die Zielspuren; die wählst du mit dem Symbol am Anfang eines
  Spurkopfs. Ziehe **Nur Bild** oder **Nur Ton** auf eine Spur, um nur einen Teil zu platzieren.

Im Inspektor ziehst du einen Wert seitwärts, um ihn zu ändern, oder klickst ihn an und tippst. Ein Doppelklick setzt ihn
zurück.

## Keyframes und Geschwindigkeitsrampen

Ein Keyframe merkt sich einen Wert an einem Zeitpunkt. Zwischen zwei Keyframes ändert sich der Wert von selbst, ein Bild
kann so wandern oder wachsen. Position, Größe, Drehung, Deckkraft, Zuschnitt, Maske und die meisten Effektwerte können
sich über die Zeit ändern:

1. Setze den Abspielkopf in den ausgewählten Clip.
2. Klicke im Inspektor auf die leere Raute neben einem Wert. Der aktuelle Wert wird zum ersten Keyframe.
3. Bewege den Abspielkopf und ändere den Wert. Dabei entsteht der nächste Keyframe.

Die Raute setzt oder entfernt einen Keyframe, die Pfeile daneben springen zwischen ihnen. Um die Animation zu beenden,
klicke mit rechts auf den Wert und wähle **Animation beenden, Wert behalten**. **Keyframes unter dem Clip zeigen** im
Clip-Menü öffnet Zeilen, in denen du die Keyframes verschieben kannst. Ein Rechtsklick legt dort fest, wie die Bewegung
beginnt und endet. Keyframes bleiben am Bild, Kürzen und Teilen behalten sie also auf demselben Bild der Quelle. Eine
Eigenschaft hat höchstens 64 Keyframes, ein Clip höchstens 512.

Geschwindigkeitsrampen ändern das Tempo innerhalb eines Clips. Du findest sie im Reiter **Bewegung** eines Videoclips:
**Beschleunigen**, **Abbremsen**, **Zeitlupe in der Mitte**, **Eigene** und **Keine**. **Dauer beibehalten** behält die
Länge des Clips. Für eine eigene Kurve wähle **In der Zeitleiste bearbeiten** und ziehe die Punkte in der
Geschwindigkeitszeile. Eine Rampe hat höchstens 16 Punkte. Der Ton eines Clips mit Rampe ist stumm; **Audio lösen**
behält ihn.

## Farbe, Effekte, Masken und Keying

**Farbe korrigieren.** Klicke in der Kopfzeile auf **Farbe**.

1. Wähle einen Clip im Filmstreifen unter dem Bild.
2. Wähle links einen Look, wenn du magst. Zeige auf eine Kachel, um ihn zu sehen, klicke, um ihn zu übernehmen, und stelle
   über den Kacheln seine Stärke ein. **LUT laden** fügt eine eigene `.cube`-Datei hinzu, eine Tabelle, die Farben
   umrechnet.
3. Passe das Bild unten an. Die drei Räder färben **Tiefen**, **Mitten** und **Lichter**; der Drehregler unter jedem Rad
   macht sie heller oder dunkler. **Belichtung und Farbe** hat Belichtung, Kontrast, Sättigung, Farbtemperatur und
   Tönung.
4. Vergleiche mit **Vorher** oder teile das Bild mit dem Knopf daneben in Vorher und Nachher.

Die Videoskope rechts messen Helligkeit und Farbe, damit du dich nicht allein auf deinen Bildschirm verlassen musst.

**Effekte verwenden.** Der Reiter **Effekte** der Bibliothek zeigt Effekte und Looks an einem Bild deines Projekts. Ein
Klick legt einen Effekt auf den ausgewählten Clip; du kannst ihn auch auf einen Clip ziehen. Die Einstellungen stehen im
Inspektor im Reiter **Bild** unter **Effekte**. Ein Clip hat höchstens acht Effekte, die von oben nach unten wirken.

- **Farbe:** Belichtung, Kontrast, Sättigung, Farbtemperatur, Tönung und die drei Farbräder.
- **LUT:** einer von acht eingebauten Looks oder deine eigene Datei. Nur 3D-`.cube`-Dateien funktionieren: 2 bis 65 Punkte
  je Achse, höchstens 16 MB je Datei, 32 je Projekt.
- **Weichzeichnen**, **Schärfen** und **Vignette** sind die übrigen Grundeffekte.
- **Chroma-Key** macht eine Farbe durchsichtig, zum Beispiel einen Greenscreen. Stelle die **Keyfarbe** ein (oder klicke
  **Greenscreen** bzw. **Bluescreen**; im Arbeitsbereich Farbe übernimmt **Im Bild wählen** sie aus dem Bild). Erhöhe
  **Ähnlichkeit**, bis der Hintergrund weg ist, und mache die Kante mit **Weichheit** weicher. **Farbsaum entfernen**
  beseitigt Farbränder.

**Zuschneiden und Spiegeln** stehen im Reiter **Bild** unter **Zuschnitt**. Mit **Im Bild zuschneiden** ziehst du die
Kanten direkt auf dem Bild; die `Eingabetaste` beendet das.

**Mischen und Maske** steht im selben Reiter. Die Liste **Mischmodus** mischt einen Clip mit den Spuren darunter: Normal,
Multiplizieren, Negativ multiplizieren, Ineinanderkopieren, Weiches Licht, Hartes Licht, Abdunkeln, Aufhellen, Differenz,
Ausschluss, Addieren, Subtrahieren, Farbig abwedeln und Farbig nachbelichten. **Maskenform** bietet **Keine**,
**Rechteck** und **Ellipse** und zeigt nur einen Teil des Clips. Mit **Im Bild bearbeiten** ziehst du die Maske, **Weiche
Kante** macht ihren Rand weich, **Maske umkehren** zeigt das Äußere. Die Maske folgt ihrem Clip beim Verschieben,
Skalieren und Drehen.

Die normale Vorschau (WebGL2) zeichnet Effekte, Mischmodi, Masken und Keying mit denselben Formeln wie der Export. Die
einfache 2D-Vorschau zeigt Zuschnitt und Spiegelung, aber keine Effekte, Mischmodi oder Masken, und sagt das auch.

## Übergänge und Animationen

Ein Übergang verbindet einen Clip mit dem nächsten Clip auf derselben Video- oder Overlay-Spur. Die beiden Clips
überlappen um die Länge des Übergangs, und der Übergang gehört zum ausgehenden Clip. Es gibt 24 Typen in vier Gruppen:
**Einfache Übergänge** (Überblenden, Über Schwarz, Über Weiß, Über Graustufen, Verpixeln), **Wischblenden**, **Schieben
und Zoomen** und **Formen**.

- Klicke im Reiter **Übergänge** der Bibliothek auf einen Typ, um ihn hinter den ausgewählten Clip zu setzen, oder ziehe
  ihn auf einen Schnitt.
- Im Inspektor ändert **Übergang zum nächsten Clip** im Reiter **Bewegung** Typ und Dauer.
- Klicke auf das Zeichen in der Zeitleiste, um einen Übergang zu ändern, oder drücke `Entf`, um ihn zu entfernen.

Ein neuer Übergang ist eine halbe Sekunde lang, höchstens drei Sekunden, und kürzer als beide Clips. Typen, die das FFmpeg
des Servers nicht darstellen kann, sind ausgegraut.

Bilder, Titel und Sticker können außerdem mit einer Animation erscheinen und verschwinden. Wähle im Reiter **Bewegung**
unter **Animation** aus, was **Am Anfang** und **Am Ende** passiert: **Blende**, **Nach oben gleiten**, **Nach unten
gleiten**, **Nach links gleiten**, **Nach rechts gleiten**, **Aufploppen**, **Wischen** und **Unschärfe**. Jede dauert 0,2
bis 3 Sekunden, standardmäßig eine halbe Sekunde.

## Vorschau, Bereichsprüfung und Export

**Vorschau.** Die Vorschau nutzt WebGL2, die schnelle Grafik des Browsers, wenn er sie anbietet. Fehlt sie oder schlägt
sie fehl, wechselt die Vorschau auf eine einfachere 2D-Darstellung und zeigt einen Hinweis; Bearbeiten und Export bleiben
davon unberührt. Die **Vorschauqualität** über dem Bild spielt mit **Voll** die Originale ab; **Automatisch**, **Halb**
und **Viertel** spielen kleine Kopien (Proxys, höchstens 960 × 540 Pixel), die nach dem Import im Hintergrund entstehen.
Schlägt ein Proxy fehl, läuft das Original.

Der Augenknopf über dem Bild zeigt Hilfslinien (**Schutzbereich**, **Titelbereich**, **Mittellinien**) und die
Videoskope und speichert mit **Aktuelles Bild exportieren (PNG)** das fertige Bild an der Abspielposition.

**Bereichsprüfung.** **Bereich exakt rendern** unter dem Bild rendert den Bereich zwischen Ein- und Auspunkt oder fünf
Sekunden um die Abspielposition genau so wie der Export. Bereiche über 60 Sekunden werden abgelehnt. Vergleiche mit
**Gerendert**, **Geteilt** und **Live-Vorschau**; `Esc` schließt den Vergleich.

**Export.**

1. Klicke in der Kopfzeile auf **Exportieren**.
2. Wähle eine Karte: **Wie Projekt**, **Full HD**, **4K**, **Hochformat**, **Quadrat** oder **Nur Ton**. Eine andere Größe
   stellt auch das Projekt um; einmal Rückgängig holt die alte Größe zurück.
3. Stelle Videoqualität, Audioqualität und Dateiname ein, wenn du magst. **Lautheit normalisieren** bringt den Ton auf eine
   übliche Lautstärke.
4. Wähle als Bereich **Ganzes Projekt** oder, wenn Ein- und Auspunkt gesetzt sind, **Ein bis Aus**.
5. Klicke **Export starten**. Die geschätzte Größe siehst du schon vor dem Start.

Das Ergebnis ist eine MP4-Datei mit H.264 und AAC, bei **Nur Ton** eine M4A-Datei. Exporte entstehen im Hintergrund auf dem
Server, du kannst also weiterschneiden. Die Liste rechts zeigt sie unter **Läuft**, **Nicht fertig** und **Fertig**. Dort
brichst du einen Export ab, startest ihn noch einmal, spielst ihn ab oder lädst ihn herunter. Das Schließen des Fensters
bricht einen Export nicht ab. Der Server braucht freien Speicherplatz für die Abschnitte, den gemischten Ton und die
Datei. Andere Aufgaben stehen unter **Hintergrundaufgaben**, dem runden Knopf in der Kopfzeile.

Admins wählen unter **Hardware-Encoding** (`video_studio.hardware_encoding`), ob die Grafikkarte beim Export hilft.
**Automatisch** (Voreinstellung) prüft die Grafikhardware und nimmt den ersten Encoder, der funktioniert; das Ergebnis gilt zehn Minuten. Die GPU kodiert nur.
Schlägt ein GPU-Export fehl, startet er einmal auf der CPU neu. **Aus (nur CPU)** nutzt immer den Prozessor.

## Projekte und Versionen

Der Projektknopf links in der Kopfzeile öffnet ein Feld: Dort benennst du das Projekt um, öffnest
**Projekteinstellungen** oder **Versionen**, duplizierst das Projekt oder wechselst zu einem zuletzt geöffneten. **Alle
Projekte** öffnet die Startseite mit allen Projekten. Dort kannst du sie suchen, sortieren, öffnen, umbenennen,
duplizieren oder löschen; der Knopf `…` auf einer Karte öffnet ihr Menü. Eine Kopie enthält Projektdatei, Medien und
Poster, aber keine Exporte oder Versionen. Beim Löschen verschwinden Medien, Exporte und Versionen des Projekts, und seine
Aufgaben werden abgebrochen. Das lässt sich nicht rückgängig machen.

Beim Speichern bleibt der bisherige Stand als automatische Version erhalten, wenn die neueste Version mindestens zehn
Minuten alt ist (bis zu 20). **Version jetzt speichern** legt eine Version mit optionaler Bezeichnung an; bis zu 10
manuelle Versionen bleiben erhalten. **Wiederherstellen** speichert zuerst deine Änderungen. Eine Version mit inzwischen
gelöschten Medien lässt sich nicht wiederherstellen.

## Optionale KI-Clips

Der Reiter **KI** in der Bibliothek erzeugt kurze Clips aus einem Textprompt über den Anbieter unter
**Konfiguration → Medien → Videogenerierung** (`video_generation.enabled`, Voreinstellung `false`). Der Schalter von Video Studio allein
reicht nicht: Die Videogenerierung muss eingeschaltet sein, mit einem Anbieter und seinem API-Schlüssel. Sonst bietet der
Reiter keine Clip-Erzeugung an oder erscheint gar nicht.

Schreibe unter **Clip beschreiben**, was der Clip zeigen soll, und klicke **Clip erzeugen**. Mit **Mit Startbild …** gibst
du ein Startbild vor, wenn der Anbieter das unterstützt. Der Anbieter bestimmt auch, welche Dauern du wählen kannst. Die
Erzeugung nutzt das Budget der Kategorie `video_generation` und stoppt, wenn es aufgebraucht ist oder das Projekt seine
Speichergrenze erreicht hat. Fertige Clips erscheinen in der Bibliothek. Agnes Video 2.5 erzeugt hier Text-zu-Video-Clips
mit 4 bis 12 Sekunden. Bei einem Chatmodell im Anbieterprofil wählt die Automatik Agnes Video 2.5 Flash mit 720p.

**Vertonung.** Wenn die Sprachausgabe eingerichtet ist, liest **Vertonung erstellen** im selben Reiter oder **Vertonung
erstellen …** unter **Importieren** bis zu 5000 Zeichen vor. Der Ton landet in den Medien und auf Wunsch an der
Abspielposition. Stimmen aus der Cloud können Geld kosten.

### Planmodus

Der Arbeitsbereich **Plan** in der Kopfzeile macht aus deiner Idee ein Storyboard: eine Liste von Szenen mit Bild,
Handlung, Sprechertext und Länge. Er erscheint, sobald ein Projekt geöffnet ist und der Planmodus verfügbar ist. Der Agent
plant, du prüfst und bearbeitest. Die Planung nutzt nur das Sprachmodell und erzeugt keine Bilder, Stimmen oder Videos.

- **Plan erstellen:** Beschreibe deine Idee (höchstens 4000 Zeichen) und wähle die **Ziellänge**. Der Agent plant; das
  Storyboard nennt dabei die Phase: *Szenenübersicht*, *Szenendetails*, *Plan wird geprüft* oder *Szene wird überarbeitet*.
  Solange der Agent arbeitet, lässt sich am Storyboard nichts ändern.
- **Neu planen …** lässt den Agenten ein neues Storyboard planen; es ersetzt den aktuellen Plan und deine Änderungen.
- **Stoppen** beendet die laufende Planung. Der Plan behält, was bisher geplant wurde.
- **Szene vom Agenten überarbeiten …** gibt dem Agenten einen Auftrag für genau eine Szene und ihre Übergänge. **Szene
  hinzufügen**, **Szene entfernen**, **Nach oben** und **Nach unten** ändern das Storyboard. Du kannst eine Szene auch an
  ihrem Griff verschieben.
- Klicke auf Titel, Handlung oder Sprechertext, um ihn zu ändern. Das Feld rechts zeigt den Rest der gewählten Szene: das
  **Startbild**, den **Übergang zur nächsten Szene**, den Bild-Prompt, den **Negativ-Prompt** und die Längen **Erzeugen**
  und **Verwenden**.
- **Stil und Ton** im selben Feld gilt für den ganzen Plan: **Stil**, **Figuren**, **Musik**, die Sprecherstimme,
  **Clip-Ton** und die **Ziellänge**. Mit eingerichteter Sprachausgabe sprechen **Vertonen** und **Alle vertonen** den
  Sprechertext.
- Deine Änderungen speichert Video Studio kurz nach der letzten Eingabe im Plan des Projekts; **Plan speichern** speichert
  sofort. Bearbeitet ein anderes Fenster den Plan, zeigt die Ansicht die neueste Fassung.
- Die Leiste unten nennt die Gesamtlänge, die Zahl der Szenen und die offenen Probleme, zum Beispiel „3 Probleme zu
  beheben“. Ein Klick darauf führt zum ersten. Ein Problem steht an der betroffenen Szene, etwa ein fehlender Titel, ein
  zu langer Prompt oder eine Länge, die der Anbieter nicht erzeugen kann.

**Grenzen.** Ein Plan hat höchstens 12 Szenen und 6 Figuren. Die Idee umfasst höchstens 4000 Zeichen, der Titel 120, der
Stil 2000, der Sprechertext 600, die Beschreibung einer Figur 600 und die Notiz einer Überarbeitung 1000 Zeichen. Die
Ziellänge liegt zwischen 5 und 120 Sekunden. Die Gesamtlänge darf höchstens 120 Sekunden betragen und höchstens 15 % vom
Ziel abweichen, und höchstens 4 Szenen dürfen nahtlos aufeinander folgen. Das Plan-Dokument selbst fasst höchstens
256 KiB.

**Konfiguration.** Unter **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Video Studio → **Planmodus**:
- **Planmodus aktivieren** (`video_studio.plan.enabled`, Voreinstellung an) schaltet den Planmodus ein.
- **Anbieter für die Planung** (`video_studio.plan.agent_provider`) wählt das Sprachmodell; leer bedeutet das Haupt-LLM.
- **Modell für die Planung (optional)** (`video_studio.plan.agent_model`) überschreibt dessen Modell; leer bedeutet das
  Modell des Anbieters.
- **Planungsaufträge pro Tag** (`video_studio.plan.max_daily_jobs`, Voreinstellung 20, 1–1000) begrenzt neue Pläne und
  Szene-Überarbeitungen je Tag.
- **Zeitlimit der Planung (Sekunden)** (`video_studio.plan.job_timeout_seconds`, Voreinstellung 900, 120–3600) beendet
  einen länger laufenden Auftrag; die bis dahin geplanten Szenen bleiben erhalten.

Der Planmodus braucht einen Videoanbieter, der ihn unterstützt, etwa MiniMax oder Google Veo, und eine eingerichtete
Videogenerierung; sonst zeigt die Ansicht „Planmodus ist nicht verfügbar“. Fehlt dem Agenten das Sprachmodell, sagt sie
„Für die Planung ist kein Sprachmodell verfügbar.“, und ist das Tageslimit erreicht, „Das heutige Planungslimit ist
erreicht. Versuche es morgen wieder.“

## Gut zu wissen: Grenzwerte

| Punkt | Grenze |
|---|---|
| Projektlänge | 60 Minuten |
| Spuren | 8 Video, 8 Audio, 8 Overlay |
| Clips und Markierungen | 2000 Clips, 500 Markierungen je Projekt |
| Mediendatei | standardmäßig 4096 MB (`max_asset_size_mb`, 1–32768) |
| Projektspeicher | standardmäßig 16384 MB (`max_project_size_mb`, 1–65536), inklusive Vorschauen und Versionen |
| Exportdatei | standardmäßig 8192 MB (`max_export_size_mb`, mindestens 512 MB) |
| Zeitlimit für das Rendern | standardmäßig 7200 Sekunden (`render_timeout_seconds`, 30–14400) |
| Quellbild | 16384 Pixel pro Seite, 64 Megapixel; die längere Seite höchstens 16-mal so lang wie die kürzere |
| Bildraten | 24, 25, 30, 50, 60 fps; NTSC 23,976, 29,97, 59,94 fps |
| Geschwindigkeit | 0,25× bis 16× |
| Effekte, Keyframes, Rampenpunkte | 8 Effekte je Clip; 64 Keyframes je Eigenschaft, 512 je Clip; 16 Rampenpunkte |
| Rückwärts | bis 5 Minuten Quelle |
| Bereichsprüfung | bis 60 Sekunden |
| LUT-Dateien | 3D-`.cube`, 2–65 Punkte je Achse, 16 MB je Datei, 32 je Projekt |

- Projekte werden im Format Version 3 gespeichert. Ältere AuraGo-Versionen können sie nicht öffnen. Aktualisiere deshalb
  alle Installationen, die dieselben Projekte nutzen.
- Nicht verfügbar: animierte Sticker, automatische Untertitel und ein KI-Schnittassistent.

## Tastenkürzel

`?` zeigt diese Liste in der App. Die Tasten zum Bearbeiten wirken im Arbeitsbereich **Schnitt**.

| Taste | Wirkung |
|---|---|
| `Strg+K`, `?` | Befehl suchen; Tastenkürzel zeigen |
| `Leertaste` | Abspielen oder anhalten |
| `J`, `K`, `L` | Rückwärts abspielen, anhalten, vorwärts abspielen (erneut: schneller) |
| `←`, `→` | Ein Bild zurück oder vor (mit Umschalt: eine Sekunde) |
| `Pos1`, `Ende` | Zum Anfang oder zum Ende |
| `↑`, `↓` | Vorheriger oder nächster Schnittpunkt |
| `I`, `O` | Ein- bzw. Auspunkt an der Abspielposition setzen |
| `Umschalt+I`, `Umschalt+O`, `Alt+X` | Zum Ein- bzw. Auspunkt springen; beide Punkte löschen |
| `M`, `Umschalt+M`, `Strg+Umschalt+M` | Markierung setzen; nächste Markierung; vorherige Markierung |
| `Strg+G` | Zu einem Timecode springen |
| `V`, `T`, `B` | Auswahl-, Trimm- und Klingenwerkzeug |
| `N`, `S` | Einrasten umschalten; ausgewählte Clips an der Abspielposition teilen |
| `Q`, `W` | Anfang bzw. Ende des Clips bis zur Abspielposition kürzen |
| `Entf`, `Umschalt+Entf` | Löschen; mit Umschalt auch die Lücke schließen |
| `Strg+C`, `Strg+X`, `Strg+V` | Kopieren, ausschneiden, an der Abspielposition einfügen (`Strg+Umschalt+V` schiebt den Rest weiter) |
| `Strg+Alt+V` | Attribute wie Bild, Ton oder Effekte auf die ausgewählten Clips einfügen |
| `Strg+D`, `Strg+A`, `Strg+L` | Duplizieren; alles auswählen; Clips verknüpfen oder lösen |
| `Alt+←`, `Alt+→` | Auswahl um ein Bild verschieben (mit Umschalt: zehn Bilder) |
| `Alt+K`, `Alt+↑`, `Alt+↓` | Keyframes setzen oder entfernen; vorheriger oder nächster Keyframe |
| `Umschalt+E`, `Umschalt+F10` | Ausgewählte Clips aus- oder einschalten; Clip-Menü öffnen |
| `+`, `-`, `Umschalt+Z` | Zeitleiste vergrößern oder verkleinern; Zeitleiste einpassen |
| `Strg`+Mausrad, `Umschalt`+Mausrad | Am Mauszeiger zoomen; Zeitleiste seitwärts scrollen |
| `,`, `.` | Eintrag aus dem Quellmonitor einfügen bzw. überschreiben |
| `#` (halten) | Bild ohne Farbkorrektur im Arbeitsbereich **Farbe** zeigen |
| `Strg+Z`, `Strg+Y`, `Strg+S` | Rückgängig; wiederholen (auch `Strg+Umschalt+Z`); speichern |

## Datenschutz und Sicherheit

- **Lokale Verarbeitung.** Importe werden kopiert. Schnitt, Proxys, Bereichsprüfungen und Exporte laufen auf deinem
  AuraGo-Server mit FFmpeg. Der Browser zeichnet nur die Vorschau.
- **Speicherort.** Projektmedien, Poster, Exporte und Versionen liegen in den Desktop-Dateien unter
  `Documents/Video Studio/<project-id>/`, standardmäßig im Verzeichnis `agent_workspace/virtual_desktop/`. Auftragsstatus
  und Vorschaudateien liegen unter `data/video_studio/`.
- **Was den Server verlässt.** Nur Anfragen, die du startest: Ein KI-Clip sendet deinen Prompt und das gewählte Startbild,
  die Planung sendet deine Idee und den Plan an das Sprachmodell, und eine Vertonung mit einer Cloud-Stimme sendet ihren
  Text. API-Schlüssel landen nie in Projektdateien.
- **Audit und Agent.** Video Studio schreibt keine eigenen Audit-Einträge, und der Agent hat kein Werkzeug dafür; der
  Planmodus arbeitet nur am Plan. Die Schreibschutz-Schalter blockieren jede Änderung; eine laufende Aufgabe lässt sich
  weiterhin stoppen.

## Wenn etwas nicht klappt

| Meldung | Was hilft |
|---|---|
| „Video Studio ist in den Einstellungen deaktiviert.“ | Ein Admin schaltet **Video Studio aktivieren** und **Virtuellen Desktop aktivieren** ein. |
| „FFmpeg ist auf diesem Server nicht verfügbar.“ | FFmpeg und FFprobe installieren oder den Pfad unter **FFmpeg-Programmpfad** setzen, dann **Video Studio prüfen** klicken. |
| „Aktiviere Video Studio und installiere FFmpeg/FFprobe auf dem Server. Details findest Du in der App.“ | Die Prüfung ist fehlgeschlagen. Behebe die beiden Punkte oben, speichere und prüfe erneut. |
| „Im Nur-Lese-Modus kannst du nicht bearbeiten.“ | Projekte oder Desktop sind schreibgeschützt. Ein Admin muss das ausschalten. |
| „Speichern fehlgeschlagen“ | Verbindung prüfen, dann in der Kopfzeile auf die Meldung klicken, um erneut zu speichern. |
| „Anderswo geändert“ | Ein anderes Fenster hat das Projekt geändert; das automatische Speichern ist pausiert. Klicke darauf und wähle die Fassung, die bleibt. |
| „Das Projekt wurde erneut geändert. Prüfe den Konflikt und versuche es noch einmal.“ | Fassung wählen und erneut versuchen. |
| „Das Projekt konnte nicht geladen werden. Prüfe die Verbindung und versuche es erneut.“ | Verbindung prüfen und das Fenster neu laden. |
| „Dieses Medium konnte nicht importiert werden.“ | Prüfen, ob ein anderer Player die Datei öffnet. Video Studio liest sie mit FFprobe. |
| „Diese Datei überschreitet das Serverlimit.“ | Eine kleinere Datei nutzen oder einen Admin bitten, die Grenze für die Mediengröße zu erhöhen. |
| „Dieses Projekt hat sein Speicherlimit erreicht. Entferne Medien oder verwende ein anderes Projekt.“ | **Ungenutzte Medien entfernen** oder ein anderes Projekt verwenden. |
| „Dieses Video ist zu breit oder zu hoch. Die längere Seite darf höchstens 16-mal so lang sein wie die kürzere.“ | Das Video außerhalb des Editors zuschneiden oder umwandeln und neu importieren. |
| „Das Projekt hat seine Grenze von 60 Minuten erreicht.“ / „Dieses Projekt hat die Clip-Grenze erreicht.“ | Die Zeitleiste kürzen bzw. ungenutzte Clips entfernen. |
| „Bereich exakt rendern funktioniert mit bis zu 60 Sekunden. Rücke Einpunkt und Auspunkt näher zusammen.“ | Den Bereich verkürzen. |
| „Das Rendern ist zwischen … und … fehlgeschlagen. Prüfe die Clips dort und versuche es erneut.“ | Die Clips in diesem Abschnitt prüfen und erneut exportieren. |
| „Das Video ist größer als die in den Video-Studio-Einstellungen festgelegte Exportgrenze.“ | Nur einen Bereich exportieren oder einen Admin bitten, die Exportgrenze zu erhöhen. |
| „Auf dem Server ist nicht genug Speicherplatz für diesen Export frei.“ | Einen Admin bitten, Speicherplatz freizugeben. |
| „Diese Aufgabe konnte nicht abgeschlossen werden.“ | **Hintergrundaufgaben** oder die Liste der Exporte öffnen, den Eintrag prüfen und erneut versuchen. |
| „Dem FFmpeg des Servers fehlt ein Filter, den dieses Projekt braucht. …“ | Den Effekt oder Übergang entfernen oder einen Admin bitten, FFmpeg zu aktualisieren. |
| Der Reiter **KI** fehlt oder bietet keine Clip-Erzeugung an | Ein Admin richtet die **Videogenerierung** ein. |
| „Das Budget für die Videoerzeugung ist vorerst aufgebraucht.“ | Warten oder einen Admin bitten, es zu prüfen. |
| „Der Anbieterstatus ist unklar; … Prüfe den Status, bevor Du eine weitere kostenpflichtige Anfrage startest.“ | Den Status beim Anbieter prüfen, bevor du eine weitere kostenpflichtige Erzeugung startest. |
| „Diese .cube-Datei kann nicht verwendet werden: Zeile … ist ungültig.“ | Eine 3D-`.cube`-Datei mit 2 bis 65 Punkten je Achse verwenden. |
| „Vorschau-Proxy fehlgeschlagen; das Original wird abgespielt“ | Das Original läuft. Über **Vorschau-Proxy erstellen** im Menü des Eintrags erneut versuchen. |

Wenn die Vorschau langsam ist oder Grafikfehler zeigt, kannst du in diesem Browser nur die einfache 2D-Vorschau erzwingen.
Führe in der Entwicklerkonsole `localStorage.setItem('aurago.videoStudio.previewEngine', '2d')` aus und öffne Video Studio
neu. `localStorage.removeItem('aurago.videoStudio.previewEngine')` schaltet es wieder ab.

---

**Siehe auch:** [Kapitel 4: Web-Oberfläche](./04-webui.md) · [Kapitel 8: Integrationen](./08-integrations.md) · [Kapitel 14: Sicherheit](./14-security.md) · [Kapitel 16: Troubleshooting](./16-troubleshooting.md)

---

**Vorheriges Kapitel:** [Kapitel 25: CYD Creator](./25-cyd-creator.md)
**Nächstes Kapitel:** [Kapitel 27: Bookshelf](./27-bookshelf.md)
