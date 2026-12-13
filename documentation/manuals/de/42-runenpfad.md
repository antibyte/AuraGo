# Kapitel 42: Runenpfad — 2D-Action-Plattformer

Runenpfad ist ein 2D-Action-Plattformer im Virtual Desktop. Das Spiel läuft vollständig im
Browser: die Simulation, die Grafik, der Ton und die Musik entstehen auf deinem Rechner, es
gibt keinen Server-Spielserver, keine Konten und keinen Cloud-Speicher. Du brauchst keinen
zusätzlichen Dienst, kein Docker-Image und keine Installation — die App gehört zum Lieferumfang
von AuraGo.

Das Spiel hat 30 Level in sechs Welten, drei spielbare Helden, einen Endlosen Runenturm, eine
Nebenhandlung mit sechs Rätseln (der Siebte Echo), ein Kampagnen-Ranking mit bis zu 90 Sternen,
eine tägliche Prüfung im Turm und 20 Abzeichen. Alles, was du erreichst, liegt im Browser
deines Geräts.

## Öffnen und starten

Runenpfad ist ein eingebauter Desktop-Eintrag der Kategorie **Spiele**. Er erscheint im Startmenü
neben Aura Drift, AuraGolf, AuraPinball und StarTrader.

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü unter **Spiele** findest du **Runenpfad**. |
| 3 | Klicke auf das Symbol. Das Fenster öffnet maximiert. |
| 4 | Die App lädt die Sprite- und Klangpakete und startet in deinem höchsten freigeschalteten Level. |

Das Fenster hat eine Standardgröße von 1180 × 740 Pixeln, lässt sich aber wie jedes Desktop-
Fenster frei skalieren. Die Spielfläche ist ein Canvas, das sich der Fenstergröße anpasst; der
Zoom liegt zwischen 0,85 und 2 und sinkt während eines Bosskampfes leicht, damit du den Boss
samt seiner Angriffsflächen siehst. Unter 820 Pixeln Fensterbreite wechselt die Oberfläche in ein
schmales Layout (kleinere HUD-Leiste, zweispaltige Reiter, kleinere Kacheln in der Weltkarte).

### Voraussetzung: der Game-Maker-Dienst

Runenpfad bezieht seine Sprites und Klänge aus den mitgelieferten Game-Maker-Paketen, die der
Server unter `/api/game-maker/asset-packs/` ausliefert. Dafür muss der Game-Maker-Dienst
laufen:

- **Konfiguration → Apps & Arbeitsbereiche → Game Maker Studio** → „Game Maker Studio aktivieren" (`game_maker.enabled`). Der
  Schalter ist in der Vorlage **aus** und muss eingeschaltet werden. Das Aktivieren erfordert
  danach einen Neustart von AuraGo.
- Der **Nur-Lesen-Sicherheitsmodus** (`game_maker.readonly`, Standard: an) genügt. Runenpfad liest
  die Pakete nur und schreibt nichts in den Game Maker.
- Der **Schreibgeschützte Modus des Desktops** (`virtual_desktop.readonly`) stört das Spiel nicht.
  Er blockiert Schreibzugriffe des Desktops auf dem Server, nicht den Spielstand im Browser.

Zum Abrufen der Pakete braucht deine Sitzung lediglich Lesezugriff auf den Desktop. Adminrechte
sind nicht nötig.

Läuft der Dienst nicht, zeigt die App statt des Spiels die Fehlerkarte **„Die 2D-Sprites oder
Klänge des Game Makers sind gerade nicht erreichbar."** mit der Schaltfläche **„Nochmal
versuchen"**. Nach dem Neustart mit aktiviertem Game Maker genügt ein Klick.

## Die Oberfläche

Oben sitzt eine Leiste mit dem Levelnamen und den Werten, rechts daneben fünf Schaltflächen:

| Schaltfläche | Wirkung |
| --- | --- |
| **Held** | Wechselt zwischen Wächter, Waldläuferin und Runenwirkerin. |
| **Welten** | Öffnet die Weltkarte mit den Reitern je Welt, dem Turm und der Chronik. |
| **Runenwerkstatt** | Öffnet die Werkstatt mit Heldenkarten und den vier Upgrade-Spuren. |
| **Ton an** / **Ton aus** | Schaltet Klänge und Effekte stumm oder wieder an. |
| **Pause** | Öffnet das Pausenmenü. |

In der Werteleiste stehen Münzen, Juwele, der Schlüsselstatus, die Sterne, die Zeit und — im
Turm — die Etage. Darunter läuft eine Hinweiszeile mit den Plaketten **Rune-Probe** (der aktive
Rune-Trial), **Runenkraft** (der aktive Segen) und **Kombo {n}**.

### Die drei Helden

| Held | Herzen | Fähigkeiten |
| --- | --- | --- |
| **Wächter** | 5 | Breiter Schwertschlag, der Kisten zerschlägt und Geschoss pariert; Stampfer in der Luft (Unten + Angriff). |
| **Waldläuferin** | 4 | Doppelsprung, Runenpfeile auf Distanz, Ausweichrolle (Shift / K). |
| **Runenwirkerin** | 4 | Zielsuchende Runenblitze, kurzer Sprung nach vorn mit Unverwundbarkeit beim Landen (Shift / K). Kein Doppelsprung. |

Wechselst du den Helden, startet das aktuelle Level neu. Steht schon Fortschritt im Level, fragt
die App mit einem zweiten Klick nach, ob du wirklich wechseln willst.

## Steuerung

Die Tastenbelegung steht auch im Pausenmenü unter der Überschrift der Steuerung. Auf schmalen
Fenstern oder mit einem Touch-Gerät erscheinen zusätzlich Bildschirmtasten.

| Aktion | Tasten |
| --- | --- |
| Bewegen, Leitern und Seile | `A` / `D` oder ← / →, `W` / `S` oder ↑ / ↓ |
| Springen | `Space`, `W`, `↑` |
| Angreifen | `J`, `Z`, `Enter` |
| Aufgeladener Angriff | `J` / `Z` / `Enter` halten und loslassen |
| Stampfer (Wächter) | in der Luft `↓` + Angriff |
| Ausweichrolle (Waldläuferin) / Blinzeln (Runenwirkerin) | `K`, `Shift`, `X` |
| Trink einen Heiltrank | `Q`, `H` |
| Wandsprung | zur Wand halten, dann springen |
| Kante greifen | `↑` oder Sprung zum Hochklettern, `↓` zum Fallenlassen |
| Mit einem Charakter sprechen | `E` oder `↑` im Stillstand |
| Pause / Level neu starten | `Esc` / `P`, `R` |

Ein Neustart eines Levels, in dem du schon Fortschritt gemacht hast, verlangt einen zweiten
Tastendruck — egal ob über das Pausenmenü oder über `R`.

### Gamepad

Ein angeschlossenes Gamepad mit Standardbelegung wird erkannt; das Pausenmenü zeigt dann eine
zusätzliche Zeile. Belegung: **A** springen, **X** angreifen (halten lädt auf), **B** Spezial,
**Y** heilen, **LB** / **RB** reden, **Start** Pause, der linke Stick bewegt. Trifft dich ein
Schlag oder landet ein Stampfer, vibriert das Pad, sofern der Browser Vibration erlaubt.

### Touch

Auf Touch-Geräten blendet die App eine Bildschirmsteuerung ein: links Bewegung, rechts Sprung,
Angriff und Spezial. Oben und Unten erscheinen nur drinnen in Gebäuden, wo du frei in acht
Richtungen gehst. Die Richtungstasten der Bildschirmsteuerung sind mindestens 48 Pixel hoch,
alle Schaltflächen der App mindestens 40 Pixel — auch auf kleinen Displays.

## Die sechs Welten und die 30 Level

Jede Welt hat fünf Level. Das fünfte Level jeder Welt endet in einem Weltboss, der den
Stufenschlüssel bewacht. Der sechste Boss, Hräsvelg, der Sturmadler, lauert im sechsten Level
der sechsten Welt.

| Welt | Level | Boss | Eigenheit |
| --- | --- | --- | --- |
| 1 · Smaragdwald | 1–5 | Alpha-Keiler | Grasboden, Pilzflächen, Ranken aus Seilen, Wegsteine mit Runenpfaden. |
| 2 · Wurzelgewölbe | 6–10 | Tiefen-Goblinvogt | Dunkel, Kristalle, Höhlenleuchten, Felsblöcke und Drachenflüge. |
| 3 · Sonnenstaub-Wüste | 11–15 | Sonnen-Wächterorb | Sand, Kanonen, Geysirfelder, Flammenstrahlen, fliegende Greifvögel. |
| 4 · Frostgipfel | 16–20 | Gletscher-Quadrokopter | Glatteisflächen mit wenig Grip, Schnee, Eisstollen, Sturmschweif. |
| 5 · Uhrwerk-Zitadelle | 21–25 | Chronos-Kampfmech | Metall, Förderbänder, Pendelsägen, Feuerspeier, Uhrwerk-Gegner. |
| 6 · Himmelsstiege | 26–30 | Hräsvelg, der Sturmadler | Windböen als Hauptgefahr, Sturmkarten, Runensäulen als Schutz. |

Die Welt öffnet sich, sobald das letzte Level der Welt davor abgeschlossen ist; im Reiter steht
bis dahin „Gesperrt" mit dem Hinweis, welches Level fehlt. Der Turm wechselt alle sieben Etagen
in die Himmelsstiege, sobald die sechste Welt existiert.

### Levelnamen und Zielzeiten

Die Zielzeit eines Levels ist die Basiszeit plus der Bonus der Prüfungsstrecke, die vor dem
Schlüssel liegt. „Unter X" in der Erfolgskarte bezieht sich immer auf diese Gesamtziel.

| Level | Name | Zielzeit | Level | Name | Zielzeit |
| --- | --- | --- | --- | --- | --- |
| 1 | Flüsterwald | 1:19 | 16 | Eispforte | 2:16 |
| 2 | Holzbrücke | 1:54 | 17 | Gletscherspanne | 2:45 |
| 3 | Moos-Wachturm | 2:23 | 18 | Eiszapfen-Aufstieg | 2:44 |
| 4 | Kronenpfad | 2:33 | 19 | Frostwind-Feste | 3:08 |
| 5 | Lichtung des Alpha-Keilers | 2:11 | 20 | Gipfel der Kryo-Drohne | 2:29 |
| 6 | Pilzgrotte | 2:08 | 21 | Messing-Gießerei | 2:38 |
| 7 | Brüchige Kluft | 2:28 | 22 | Zahnrad-Tresor | 2:39 |
| 8 | Tiefenschacht | 2:36 | 23 | Dampfleitung | 3:01 |
| 9 | Kristallsenke | 3:05 | 24 | Obsidian-Wall | 3:05 |
| 10 | Halle des Goblinvogts | 2:19 | 25 | Kern des Erz-Koloss | 2:58 |
| 11 | Dünenposten | 2:13 | 26 | Observatoriums-Treppe | 2:24 |
| 12 | Sandstein-Bastion | 2:33 | 27 | Windschlucht | 2:40 |
| 13 | Versunkenes Aquädukt | 2:48 | 28 | Donnerterrasse | 2:53 |
| 14 | Spiegelgrat | 3:00 | 29 | Wolkenbruch-Brücke | 3:03 |
| 15 | Sonnenkern-Heiligtum | 2:26 | 30 | Hräsvelgs Horst | 2:36 |

### Drei Sterne pro Level

Die Erfolgskarte zählt drei Ziele auf und markiert die erreichten:

1. **Portal erreicht** — der Stufenschlüssel ist gesammelt, das Exit-Portal ist durchlaufen.
2. **Alle 3 Juwelen** — jedes Level birgt genau drei versteckte Edelsteine (rot, blau, grün).
3. **Unter der Zielzeit oder ohne Treffer** — wer die Zielzeit reißt oder den ganzen Lauf ohne
   einen einzigen Treffer übersteht, bekommt diesen Stern.

Ein abgeschlossenes Level bringt also einen Stern, der perfekte Lauf drei. Über alle 30 Level sind
das 90 Sterne. Die Weltkarte zeigt je Welt „★ Summe/15".

### Prüfungsstrecken

Jedes Kampagnenlevel enthält vor dem Schlüssel eine Prüfungsstrecke: eine feste Strecke aus Gruben,
Stacheln, bröckelnden Plattformen, Pendeln, Fähren, Kanonen, Flammenstrahlen, Förderbändern oder
zwei Wächtern. Es gibt zwölf Varianten, jede mit eigener Breite und eigenem Zeitbonus; eine
Sicherheitsmarke am Anfang der Strecke reaktiviert den Wiederbelebungspunkt.

### Rune-Proben

Ab Level 2 trägt jedes Level genau eine **Rune-Probe**, die das LevelPlaying verändert. Sie
wechselt in sechs Varianten und steht als Plakette in der Hinweiszeile. Level 1 bleibt ein
sauberes Tutorial, der Turm vergibt eine Probe je Etage.

| Probe | Wirkung |
| --- | --- |
| **Flinke Gegner** | Gegner bewegen sich 40 % schneller und haben mehr Leben. |
| **Brüchiger Boden** | Bröckelnde Plattformen zerfallen deutlich schneller. |
| **Finsternis** | Das Licht schwindet, nur deine Rune leuchtet. |
| **Gier** | Münzen zählen mehr (2,5-fach), dafür lauern mehr Gegner. |
| **Sturm** | Plattformen rasen, Sturmböen werfen dich zurück. |
| **Segnung** | Mehr Heiltränke und Herzen im Level. |

## Der Siebte Echo

Am Anfang jedes Kampagnenlevels schwebt eine Messingastrolabe. Stehst du in der Nähe und drückst
**E** (oder klickst auf das Schild über dem Startpunkt), öffnet sich die Nebenhandlung „Der Siebte
Echo": eine Geschichte über die Nacht, in der der Pfad brach. Die Levelzeit steht still, solange
das Fenster offen ist.

Die Geschichte besteht aus sechs Tafeln, die sich paarweise öffnen lassen. Jede Tafel ist ein
eigenes Rätsel:

| Rätsel | Aufgabe |
| --- | --- |
| **Lichter** | Schalte jedes Sternenfeld an, indem du eine Kachel und ihre vier Nachbarn umschaltest. |
| **Strahl** | Drehe die Spiegel, damit der Strahl durch alle Sterne zum Mond läuft. |
| **Zwillinge** | Führe Sonne und Mond zu ihren gestrichelten Kreisen. Sie bewegen sich gegeneinander; Wände trennen ihre Züge. |

Steuerung im Rätsel: Pfeiltasten oder WASD bewegen die Auswahl, **Enter** oder **J** aktivieren
eine Kachel, **H** (oder **Q**) holt einen Hinweis, **Z** (oder **Backspace**) nimmt einen Zug
zurück, **R** beginnt das Brett neu, **Esc** schließt das Fenster. Bei den Zwillingen bewegen
die Pfeiltasten die beiden Wanderer direkt.

Regeln und Belohnungen:

- Der erste Durchgang eines Bretts bringt **12 Münzen**.
- Wer die angezeigte kürzeste Lösung schafft, bekommt einen Stern für dieses Brett.
- Ein gelöstes Brett kannst du jederzeit wiederholen, um dein Ergebnis zu verbessern.
- Nach dem sechsten Brett wartet eine endgültige Wahl: **„Gemeinsam weitergehen"** — ein zusätzliches
  Herz an jedem neuen Kontrollpunkt — oder **„Loslassen"** — fünf zusätzliche Münzen an jedem
  neuen Kontrollpunkt. Die Wahl muss bestätigt werden und bleibt im Spielstand.

### Das Kometenrennen

Hast du das Echo mindestens einmal gelöst, wartet beim Verlassen des Startgebiets ein Komet auf
dich. Läuft er zuerst zum ersten Kontrollpunkt, bekommst du **250 Stufenpunkte**. Das Rennen
gibt es einmal pro Levelbesuch; verliert du, spielst du trotzdem weiter. Der Komet stellt seine
Bedingungen vorher an: eine Warnung erscheint, und die verbleibende Zeit läuft sichtbar ab. Das
Dorf, der Turm und der tägliche Aufstieg bleiben von dem Rennen verschont.

## Der Endlose Runenturm

Der Turm ist ein endloser Modus mit erzeugten Etagen. Du betrittst ihn über den Reiter
**Endlos-Runenturm** in der Weltkarte mit der Schaltfläche **„Turm betreten"**; die Etage steigt
von Lauf zu Lauf, jede Etage wird aus einem seed abgeleitet und ist damit für alle Spieler
gleich aufgebaut. Auf jeder dritten Etage wartet ein Boss; ab der sechsten Etage ist jeder
zweite dieser Bossetage ein Drache — ein Frostwurm im Gletscher, ein Glutdrache in allen anderen
Welten.

Jede Etage ab der vierten trägt einen **Ebenenmodifikator**, der als Marke in der Hinweiszeile
steht. Acht Modifikatoren wechseln sich ab:

| Modifikator | Wirkung |
| --- | --- |
| **Glaskanone** | Deine Treffer richten doppelten Schaden an, du hast auf der Etage aber höchstens zwei Herzen. |
| **Schwache Schwerkraft** | Sprünge tragen höher und weiter, Stürze sind langsam. |
| **Schwarm** | Jeder zweite Gegner bringt einen Zwilling mit. |
| **Dünne Luft** | Keine Luftsprünge auf dieser Etage. |
| **Münzregen** | Jede Münze ist doppelt so viel wert. |
| **Düsternis** | Die Etage liegt in tiefem Schatten; Laternen und Runen weisen den Weg. |
| **Brüchige Böden** | Falltüren zerbröckeln viel schneller, sobald du sie betrittst. |
| **Hast** | Alle Gegner bewegen sich 30 Prozent schneller. |

### Der tägliche Aufstieg

Einmal am Tag bietet der Turm den **Täglichen Aufstieg**: fünf Etagen, die für alle an diesem Tag
identisch sind, jede mit zwei Modifikatoren. Schaffst du alle fünf, gibt es **60 Münzen**, einmal
am Tag ausgezahlt. Die beste Etagenzahl und die beste Zeit des Tages bleiben gespeichert, und
ein Aufstieg an aufeinanderfolgenden Tagen baut eine Serie auf. Die Karte im Turm-Reiter zeigt
den heutigen Stand, die Serie und die beiden Modifikatoren des Tages.

### Abzeichen

Zwanzig Abzeichen belohnen Meilensteine über die Kampagne, den Turm, den täglichen Aufstieg, das
Tagebuch und die Duelle. Jedes zahlt seine Münzen einmal, wenn du es erreichst, und eine Meldung
kündigt es an. Die Abzeichen-Seite liegt im Reiter **Chronik** unter der Szenenliste. Beispiele:
Boss Slayer (drei Sterne in jedem Bosslevel), Star Collector (drei Sterne in jedem Kampagnenlevel),
Tower Master (Etage 30), Daily Victor (alle fünf Etagen eines Tagesaufstiegs), Three Days Strong
(drei Tage in Folge), Charged Up (zehn Gegner mit aufgeladenem Angriff), Wall Dancer (25
Wandsprünge), Three Heroes (ein gewonnenes Level mit jedem der drei Helden) und Ember's Fate
(das Schicksal des Drachen Brandur). Die Abzeichen der sechs Weldenlohnungen zahlen 20 Münzen,
die der sechsten Welt 50.

## Punkte, Kombos und Bestleistungen

Punkte sammelst du im Level und in der Kampagne:

| Aktion | Punkte |
| --- | --- |
| Münze | 25 je Münzenwert |
| Juwel | 100 |
| Stern-Bonustteil | 150 |
| Herz | 50 |
| Truhe | 250 und 10 Münzen |
| Stufenschlüssel | 200 |
| Runenaltar (Runenkraft) | 150 |
| Abzeichen und Turm-Boni | eigener Betrag |
| Abschluss | zusätzlich 150 je Stern |

Ein **Kombo** entsteht, wenn du Gegner im Abstand von höchstens 2,5 Sekunden tötest. Der
Multiplikator steigt mit der Zahl der Kills: alle drei Kills erhöhen ihn um 0,5, gedeckelt bei
×3. Der HUD zeigt „Kombo {n}" und den aktuellen Faktor.

Bestleistungen merkt sich das Spiel je Level: die **Bestzeit** (die Erfolgskarte meldet „Neue
Bestzeit!") und die **Sterne**. Die Weltkarte zeigt beides je Level, die Turmkarte die beste
Etage und der tägliche Aufstieg seine eigene Bestmarke. Die Kampagne zählt alle Punkte in einem
Gesamtwert.

## Die Runenwerkstatt

Die Werkstatt (Schaltfläche **Runenwerkstatt** oben) hat zwei Teile: die Heldenkarten mit Porträt,
Beschreibung und Wertebalken und die vier dauerhaften Upgrade-Spuren. Jede Spur hat fünf Stufen,
angezeigt als fünf Punkte; die Stufe lässt sich nicht wieder senken.

| Spur | Wirkung | Kosten |
| --- | --- | --- |
| **Lebenskraft** | +1 maximales Herz je Stufe. | 15, danach +20 je Stufe |
| **Klinge & Bogen** | Höherer Schaden von Schwertschlag und Runenpfeilen. | 20, danach +25 |
| **Runenstiefel** | Höheres Tempo und Sprung; ab Stufe 4 ein zusätzlicher Luftsprung. | 18, danach +22 |
| **Alchemiebeutel** | Mehr Start-Heiltränke und größerer Münzmagnet. | 14, danach +18 |

Die Preise stehen als „Verbessern (x)" am Knopf. Du startest mit 25 Münzen und alle vier Spuren
auf Stufe 1. Ein Rabatttoken, das Figuren im Turm verkaufen, senkt einen Upgrade-Preis um 30 %
und wird dabei verbraucht.

## Der Spielstand liegt im Browser

Alles, was du erreichst, steht in einem einzigen Eintrag des `localStorage` deines Browsers unter
dem Schlüssel **`aurago.runenpfad.v1`**. Der Server kennt diesen Stand nicht, und AuraGo legt
keine Kopie davon an.

Im Speicher liegen:

- freigeschaltete Level, Sterne je Level und Bestzeiten,
- Münzen, Gesamtpunktzahl und die vier Upgrade-Spuren,
- Heldenwahl, Ton-, Musik- und Grafikeinstellung samt Lautstärken,
- Fortschritt der Nebenhandlung, Abzeichen, beste Turmetage und Serie beim Tagesaufstieg,
- Ruf, Erinnerung, Questen und Gegenstände der Charaktere.

Was das für dich bedeutet:

- **Dein Fortschritt hängt an Browser und Gerät.** Ein anderer Browser, ein privates Fenster oder
  ein anderer Rechner startet bei Level 1. Es gibt keinen Abgleich zwischen Geräten.
- **Leeren des Browserdatens löscht den Spielstand.** Ebenso ein Zurücksetzen der Seitendaten
  für die Domain.
- **Der Spielstand ist nicht geschützt.** Wer an denselben Browser und dasselbe Profil kommt,
  kann deinen Stand lesen und verändern. Der Eintrag enthält keine personenbezogenen Daten, aber
  auch keine Geheimnisse — er ist ein Spielstand, keine Zugangsberechtigung.
- **Der schreibgeschützte Desktop blockiert den Spielstand nicht.** `virtual_desktop.readonly`
  sperrt Schreibzugriffe auf dem Server; dein Spielstand entsteht im Browser und bleibt davon
  unberührt. Umgekehrt gilt: Ein Fortschritt, den du im Browser löschst, ist auch für einen
  nicht schreibgeschützten Desktop weg.
- **Der Stand ist anfällig für Beschädigung.** Liest die App einen unbrauchbaren Eintrag, legt sie
  einen Startstand an und sichert den alten Inhalt unter **`aurago.runenpfad.v1.bak`**, bevor sie
  überschreibt. Sehr große Einträge (über 16 KB) werden abgewiesen.

**Fortschritt zurücksetzen** im Pausenmenü löscht den Spielstand bewusst und beginnt bei Level 1
neu. Der Knopf verlangt einen zweiten Klick, bevor er ausführt.

## Einstellungen

Das Pausenmenü (Schaltfläche **Pause** oder `Esc`) enthält die Einstellungen des Spiels:

| Element | Wirkung |
| --- | --- |
| **Weiterspielen** | Schließt das Menü. |
| **Level neu starten** | Startet das Level neu; ein zweiter Klick bei vorhandenem Fortschritt. |
| **Ton an** / **Ton aus** | Effektklänge und Umgebungsgeräusche stumm. Der Schalter in der oberen Leiste tut dasselbe. |
| **Musik an** / **Musik aus** | Die prozedurale Musik stumm. Standardmäßig an. |
| **Grafik: GPU-Effekte** / **Grafik: klassisches Canvas** | Schaltet die WebGL2-Nachbearbeitung (Bloom, Lichtstrahlen, Wärmeflimmern, Farbkorrektur, Filmkorn) um. |
| **Effekt-Lautstärke**, **Musik-Lautstärke** | Zwei Schieberegler, die in Stufen von 5 % arbeiten. |
| **Fortschritt zurücksetzen** | Löscht den Spielstand (zweiter Klick). |

Der Ton startet aus Browsergründen erst nach deiner ersten Eingabe — Tastatur, Maus oder
Touch. Ohne diese Freigabe bleibt die Audioausgabe stumm, auch wenn „Ton an" gesetzt ist. Die
Schaltfläche **Grafik: GPU-Effekte** erscheint nur, wenn der Browser WebGL2 beherrscht und der
Postprocessing-Pass gestartet werden konnte; sonst zeichnet die App durchgehend die schlichte
2D-Fläche. Reduzierte Bewegung im Betriebssystem wird respektiert: Wolken, Polarlichter, Stern-
funkeln und Sonnenstrahlen stehen dann still.

### Schwierigkeit

Runenpfad kennt keinen Schwierigkeitsregler. Die Härte kommt aus den Rune-Proben, den
Prüfungsstrecken, den Ebenenmodifikatoren des Turms, dem Tagesaufstieg und dem Wechsel des Helden.
Wer es leichter mag, spielt mit der Runenwirkerin und kauft früh Runenstiefel — die beiden
verändern Sprunghöhe und Tempo spürbar.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| **„Die 2D-Sprites oder Klänge des Game Makers sind gerade nicht erreichbar."** | Der Game-Maker-Dienst ist aus. **Konfiguration → Apps & Arbeitsbereiche → Game Maker Studio** → „Game Maker Studio aktivieren", speichern, AuraGo neu starten, dann im Spiel **„Nochmal versuchen"**. |
| **Der Ton bleibt stumm, obwohl „Ton an" steht.** | Der Browser erlaubt Audio erst nach einer Eingabe. Klicke oder tippe einmal ins Spiel. |
| **Keine Bildschirmtasten auf dem Handy.** | Die App zeigt sie nur bei grobem Zeiger (`pointer: coarse`) oder nach einer echten Berührung. Prüfe außerdem, ob das Fenster breiter als das Gerät ist. |
| **Das Gamepad reagiert nicht.** | Es wird nur das erste Pad mit Standardbelegung genommen. Öffne ein anderes Menü, damit der Fokus im Dialog wandert. |
| **Der Spielstand ist weg.** | Anderer Browser, privates Fenster, geleerte Seitendaten oder „Fortschritt zurücksetzen" im Pausenmenü. Eine Sicherung liegt unter `aurago.runenpfad.v1.bak` in den Browserdaten. |
| **Der Turm startet nicht.** | Mitten in einem Gebäude lässt sich der Turm nicht starten. Öffne ihn über **Welten → Endlos-Runenturm → Turm betreten**. |
| **Der tägliche Aufstieg ist schon erledigt.** | Der Aufstieg zahlt einmal am Tag; die Karte zeigt „Heute geschafft". |
| **Der Held wechselt nicht sofort.** | Ein zweiter Klick bestätigt den Wechsel, weil das Level sonst neu beginnt. |
| **Kein GPU-Effekt.** | Der Schalter erscheint nur bei verfügbarem WebGL2. Fehlt er, zeichnet die App das klassische Canvas. |

## Grenzen und Ehrlichkeit

- **Der Spielstand ist an den Browser gebunden.** Es gibt keine Konten, keine Synchronisation
  zwischen Geräten und keinen serverseitigen Spielstand.
- **Runenpfad ist keine LLM-Anwendung.** Das Spiel rechnet selbst; der Agent hat keinen Zugriff
  auf das Spiel und kann es nicht steuern.
- **Ohne Game-Maker-Dienst läuft nichts.** Die Sprite- und Klangpakete kommen vom Server, sie
  liegen nicht im Desktop-Bundle.
- **Es gibt keine Schwierigkeitsstufen.** Die Rune-Probe und die Turm-Modifikatoren sind die
  einzigen Härtegrade.
- **Der Katalogtext ist veraltet.** Der App-Eintrag im Server nennt noch „fünf Welten und
  fünfundzwanzig Level"; das Spiel hat inzwischen sechs Welten und 30 Level. Maßgeblich ist das,
  was du im Spiel siehst.
- **Der Turm ist jederzeit betretbar.** Das Deep-Dive-Dokument spricht von einer Freischaltung nach
  Kampagnenmeilensteinen; im Code liegt die Schaltfläche **„Turm betreten"** immer bereit.
- **Kampagnenlevel sind linear freigeschaltet.** Ein Level lässt sich erst spielen, wenn das
  vorherige abgeschlossen ist. Umgekehrt kannst du ein bereits freigeschaltetes Level jederzeit
  neu starten.
- **Die Hauptgeschichte ist lang.** 30 Level, drei Helden, sechs Welten und eine Nebenhandlung mit
  eigenem Ende — das ist ein Spiel für mehrere Abende.

## Verweise

- [Kapitel 4](04-webui.md) — die Web-Oberfläche, in der der Virtual Desktop und die Konfiguration
  liegen
- [Kapitel 7](07-configuration.md) — alle Konfigurationsschalter, auch die für den Game Maker
- [Kapitel 14](14-security.md) — Rechte, Sitzungen und der schreibgeschützte Modus
- [Kapitel 16](16-troubleshooting.md) — allgemeine Hilfe bei Fehlern in der Oberfläche
- [Kapitel 33](33-aura-drift.md) — ein anderes Spiel im Virtual Desktop, ähnliche Bedienung
- [Kapitel 37](37-startrader.md) — ein weiteres Spiel mit eigener Speicherung im Browser
- [Runenpfad](../../runenpfad.md) — die technische Beschreibung des Spiels: Welten, Level, Rune-Proben,
  Turm, Steuerung und Speicherung

---

**Vorheriges Kapitel:** [Kapitel 41: Beyond](./41-beyond.md)
**Nächstes Kapitel:** [Kapitel 43: AuraGolf](./43-auragolf.md)
