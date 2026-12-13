# Kapitel 44: AuraPinball — Flipper mit vier Tischen

AuraPinball ist ein Flipper-Spiel im Virtual Desktop. Es bringt vier eigene Tische mit:
Cyber Neon Metropolis, Deep Sea Leviathan, Lost Temple of the Sun und Clockwork
Observatory. Du spielst allein oder mit bis zu vier Personen nacheinander am selben
Rechner. Echte Flipperphysik, Multiball, ein Training, eine Bestenliste je Tisch, Lampen,
Ton und ein Punktmatrix-Display gehören dazu.

Alles läuft im Browserfenster des Virtual Desktop. AuraPinball braucht keinen Anbieter,
keinen API-Schlüssel, keinen Docker-Dienst und keine Internetverbindung: Tische, Bilder,
Klang und Musik liegen vollständig in AuraGo. Die App startet keinen Serverdienst und legt
nichts auf dem Server ab — sie läuft komplett in der Seite, in der du sie geöffnet hast.

Dieses Kapitel führt dich durch Bedienung, Spielregeln, die vier Tische, die Einstellungen
und die Grenzen. Die technischen Hintergründe — Physik, Regelpakete, Renderer, Prüfungen —
stehen im Deep Dive [AuraPinball](../../pinball.md).

## Öffnen und starten

AuraPinball ist fester Bestandteil des Virtual Desktop und hat keinen eigenen Schalter.
Aktiviert ist es, sobald der Virtual Desktop läuft (`virtual_desktop.enabled`).

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü unter **Spiele** findest du **AuraPinball**. |
| 3 | AuraPinball öffnet sich maximiert im Desktop-Fenster. |
| 4 | Wähle in der Lobby einen Tisch und starte mit **Spiel starten** oder **Training**. |

Die App trägt weder Berechtigungen noch Abhängigkeiten: Sie verlangt keine
Administratorrechte, kein API-Token und keine Installation. Sie braucht aber **WebGL 2**.
Fehlt die Hardwarebeschleunigung, zeigt die App statt des Tisches den Fehler „Du brauchst
WebGL 2. Aktiviere die Hardwarebeschleunigung und versuche es erneut." und bietet
**Erneut versuchen** an.

## Die Lobby

Beim Start lädt die App den Tisch Cyber Neon Metropolis; während des Ladens steht „Tisch
wird geladen…". Danach erscheint die Lobby mit vier Tischkarten, die jeweils
Vorschaubild, Titel und einen Satz zum Tisch zeigen. Ein Klick auf eine Karte lädt den
gewählten Tisch nach — die Auswahl wirkt sofort auf das Menü darunter.

| Element | Was es tut |
| --- | --- |
| Tischkarten | Wählen einen der vier Tische. |
| **Spieler** | Legt die Zahl der Spielenden fest, 1 bis 4. |
| Namensfelder | Eine Zeile je Spieler. Ohne eigene Eingabe steht „Spieler 1", „Spieler 2" und so fort. |
| **Spiel starten** | Startet eine Partie mit den eingestellten Spielern. |
| **Training** | Startet eine Trainingsrunde mit einem Spieler. |
| **Bestenliste** | Zeigt die zehn besten Ergebnisse des gewählten Tisches. |
| **Einstellungen** | Öffnet die Einstellungen (siehe unten). |
| **Spielanleitung** | Zeigt Steuerung, Grundregeln und die Tischhinweise. |

Die Namensfelder lassen 48 Zeichen zu; in der Bestenliste werden höchstens 24 Zeichen
eines Namens gespeichert. Alle vier Tische sind sofort verfügbar — es gibt keine
Freischaltung, keine Voraussetzung und keinen Fortschritt, den man abwarten müsste.

## Die vier Tische

Jeder Tisch ist eine eigene Regelpackung: eigene Lampen, eigene Schüsse, eigene Modi,
ein eigener Wizard-Modus, eine eigene Multiball-Variante und eine eigene Kombination von
Geheimnis und Super-Skillshot.

| Tisch | Lampen | Blinker | Schüsse | Pfade | Flipper |
| --- | --- | --- | --- | --- | --- |
| Cyber Neon Metropolis | 80 | 5 | 7 | 6 | 2 + 1 oben rechts |
| Deep Sea Leviathan | 76 | 5 | 6 | 2 | 2 + 1 oben links |
| Lost Temple of the Sun | 78 | 5 | 6 | 5 | 2 + 1 oben rechts |
| Clockwork Observatory | 75 | 6 | 6 | 4 | 2 |

Die beiden großen Flipper bedienst du wie gewohnt. Ein dritter, kurzer Flipper sitzt auf
drei Tischen weiter oben und wird von derselben Taste ausgelöst wie einer der beiden
Hauptflipper — er bringt die Kugel zu Zielen, die mit den unteren Flippern nicht erreichbar
sind. Der Clockwork Observatory hat nur die beiden klassischen Flipper.

Auf allen vier Tischen gilt derselbe Rahmen: drei Kugeln je Spieler, acht Sekunden
Kugelschutz plus 1,5 Sekunden Nachfrist, ein Skillshot, ein Super-Skillshot, vier Modi,
ein Wizard-Modus nach allen vier Modi, Multiball mit drei Kugeln, ein Kugelschutz von
zehn Sekunden, ein Replay bei 40 000 000 Punkten und ein Geheimnis-Kombo über drei
Schüsse.

### Cyber Neon Metropolis

Chrom, Neon und die Stadt darüber: Der FIREWALL-Bank aus drei Zielen öffnet das Schloss im
Tresor; die rechte Rampe füttert das Schloss ebenfalls. Drei gesperrte Kugeln starten
GRIDLOCK MULTIBALL: Der Bank fällt, der Tresor gibt seine Kugeln frei, und der Tisch füllt
sich auf drei Kugeln auf. Die vier Rampen und Orbits sind Jackpots.

Die vier Standup-Ziele N-E-O-N ergeben zusammen ein Wort: Jeder vollständige Durchlauf
erhöht den Bonus-Multiplikator, zündet den Modus-Schuss und schaltet beim zweiten und
dritten Mal Extra-Ball und Kickback frei. Die drei UPLINK-Ziele am oberen Flipper zahlen
250 000, spätere Durchläufe 750 000; der erste Durchlauf zündet zusätzlich den Extra-Ball
und verlängert einen laufenden Modus um zehn Sekunden.

Der Data Core startet die vier Modi:

| Modus | Aufgabe | Zeit | Punkte je Schuss |
| --- | --- | --- | --- |
| HACK THE GRID | Sechs Rampe | 45 s | 400 000 |
| BLACKOUT | Vier Treffer auf ein wanderndes Ziel | 45 s | 750 000 |
| NEON CHASE | Fünf Orbits | 40 s | 500 000 |
| OVERCLOCK | Dreißig Bumper-Treffer | 35 s | 100 000 |

Nach allen vier Modi startet der nächste Data-Core-Schuss den Wizard SYSTEM MELTDOWN:
vier Kugeln, zwanzig Sekunden Kugelschutz, Jackpots ab 5 000 000 und je 1 000 000 höher.
Sechs Jackpots zünden den Super-Jackpot am Data Core. Der Super-Skillshot ist der Data
Core innerhalb von sechs Sekunden nach dem Abschuss. Das Geheimnis MATRIX-BREACH ist die
Reihenfolge linke Rampe, rechte Rampe, Data Core — jeder Schritt hat zwölf Sekunden Zeit
und zahlt 750 000 Punkte plus einen Bonus-Multiplikator-Schritt.

### Deep Sea Leviathan

Uralte Ruinen in einer lebendigen Tiefsee: Die gefangene Perle zündet nach mehreren
Treffern das Schloss an der Tentakelrampe; ist es einmal gelitet, genügen zwei Treffer. Ein
Tentakel-Schuss bei gelitetem Schloss sperrt die Kugel virtuell, drei Schlösser starten
ABYSS MULTIBALL mit drei Kugeln und zehn Sekunden Kugelschutz.

Die fünf Sonar-Ziele zünden den Tiefsee-Griff: Der Magnet am Rumpf hält eine Kugel 1,5
Sekunden fest und wirft sie zum versunkenen Schiff. Fängt der Schiffs-Scoop sie binnen
zwei Sekunden, zahlt das 1 000 000 Punkte. Die Sonar zünden außerdem den Kickback neu.

Das versunkene Schiff startet die vier Modi:

| Modus | Aufgabe | Zeit | Punkte je Schuss |
| --- | --- | --- | --- |
| TSUNAMI | Fünf Treffer | 45 s | 400 000 |
| SONAR-SUCHLAUF | Fünf Treffer auf wandernde Ziele | 40 s | 500 000 |
| VERSUNKENER SCHATZ | Drei Treffer im Schiffs-Scoop | 50 s | 750 000 |
| KRAKENJAGD | Vier Treffer auf wandernde Ziele | 45 s | 750 000 |

Nach allen vier Modi startet der nächste Schiffs-Schuss den Wizard LEVIATHAN ERWACHT: vier
Kugeln, zwanzig Sekunden Kugelschutz, Jackpots ab 5 000 000. Sechs Jackpots zünden den
Super-Jackpot am Schiff. Der Super-Skillshot ist der Schiffs-Scoop innerhalb von sechs
Sekunden. Das Geheimnis MAELSTROM-GEHEIMNIS ist die Reihenfolge Strömungsrampe,
Tentakelrampe, gefangene Perle.

### Lost Temple of the Sun

Ein Gold- und Dschungel-Tempel. Der SUN-Bank aus vier Zielen öffnet die Tore des Idols
und zündet einen Modus; danach schließen sich die Tore wieder und der Bank setzt sich
zurück. Zwanzig Pop-Bumper-Treffer zünden das Schloss im rechten Orbit — dort wird die
Kugel gehalten, bis die dritte gesperrte Kugel GOLDEN MULTIBALL startet: drei Kugeln,
zehn Sekunden Kugelschutz, Jackpots auf linker Rampe, rechter Rampe, linkem Orbit und
Idol. Der Idol-Scoop wird dabei zum Super-Jackpot-Schuss.

Die beiden Juwel-Ziele zahlen 100 000, wenn beide getroffen sind; danach wechseln sie sich
ab zwischen Bonus-Multiplikator-Schritt und neu gezündetem Kickback. Das Idol startet die
vier Modi:

| Modus | Aufgabe | Zeit | Punkte je Schuss |
| --- | --- | --- | --- |
| EXPEDITION | Fünf Orbits | 40 s | 500 000 |
| PFAD DER SCHLANGE | Fünf Rampen | 40 s | 500 000 |
| RÄTSEL DES IDOLS | Vier Schüsse in fester Reihenfolge | 45 s | 750 000, danach +250 000 |
| FINSTERNIS | Fünfundzwanzig Bumper- und Bank-Treffer | 35 s | 100 000 |

Bei FINSTERNIS dimmt die Beleuchtung. Nach allen vier Modi startet der nächste
Idol-Schuss den Wizard TEMPEL DER SONNE: vier Kugeln, zwanzig Sekunden Kugelschutz,
Jackpots ab 5 000 000. Sechs Jackpots zünden den Super-Jackpot am Idol. Der Extra-Ball
wird nach zwei abgeschlossenen Moden an der linken Rampe gezündet, der Super-Skillshot
ist die linke Rampe innerhalb von acht Sekunden nach dem Abschuss. Das Geheimnis
SONNEN-GEHEIMNIS ist die Reihenfolge linke Rampe, linker Orbit, Idol-Scoop.

### Clockwork Observatory

Ein Uhrwerk-Observatorium aus Messing und Glas. Die Spieluhr läuft mit dem Tisch mit:
Jeder Schuss stellt sie eine Stunde weiter, das Teleskop zwei, ein Pendelschlag eine —
höchstens alle 0,6 Sekunden. Zwölf Lampen am Ring des Drehgestells zeigen die Stunde. Bei
zwölf startet MITTERNACHTS-MULTIBALL: drei Kugeln, zehn Sekunden Kugelschutz, Jackpots an
Kommet-Rampe, Meridian-Rampe, Orrery-Bahn und linkem Orbit. Der rechte Orbit kann
währenddessen eine Kugel hinzufügen.

Die vier Standup-Ziele S-T-A-R rechts neben dem Drehgestell zahlen 100 000, stellen die Uhr
eine Stunde weiter, zünden beide Gravitationsfelder zehn Sekunden lang und arretieren das
Pendel zwölf Sekunden. Das Teleskop startet die vier Modi:

| Modus | Aufgabe | Zeit | Punkte je Schuss |
| --- | --- | --- | --- |
| METEORSCHAUER | Fünf Rampen | 40 s | 500 000 |
| VENUSTRANSIT | Vier Schüsse in fester Reihenfolge | 45 s | 750 000, danach +250 000 |
| GROSSE KONJUNKTION | Vier Treffer auf ein wanderndes Ziel | 45 s | 750 000 |
| SUPERNOVA | Zwanzig Treffer auf Bumper, Ziele und Pendel | 35 s | 100 000 |

Bei SUPERNOVA dimmt die Beleuchtung. Hält eine der beiden Gravitationsfelder eine Kugel
0,8 Sekunden fest, wirft es sie zum Mund des Teleskopkanals; ein Teleskop-Schuss binnen
zwei Sekunden zahlt 1 000 000 als GRAVITY-SLINGSHOT. Nach allen vier Modi startet der
nächste Teleskop-Schuss den Wizard GROSSES PLANETARIUM: vier Kugeln, zwanzig Sekunden
Kugelschutz, Jackpots ab 5 000 000. Sechs Jackpots zünden den Super-Jackpot am Teleskop.
Der Super-Skillshot ist das Teleskop innerhalb von acht Sekunden nach dem Abschuss. Das
Geheimnis STERNENGUCKER ist die Reihenfolge Orrery-Bahn, Teleskop, Meridian-Rampe.

## Steuerung

Die Vorgaben gelten für Tastatur und Gamepad. Beide Belegungen lassen sich in den
Einstellungen ändern.

### Tastatur

| Aktion | Taste |
| --- | --- |
| Linker Flipper | Linke Umschalttaste |
| Rechter Flipper | Rechte Umschalttaste |
| Abschuss | Leertaste halten und loslassen |
| Start | 1 |
| Stoß nach links / rechts / vorn | Pfeil links / rechts / oben |
| Pause | Escape |
| Kamera wechseln | C |
| Trainingskugel zurücksetzen | R |

Der Abschuss ist ein Zug: Halte die Leertaste, um den Stößel zu spannen, und lasse sie
los, um zu schießen. Die Stärke zeigt ein Balken im HUD an.

### Gamepad

| Aktion | Taste |
| --- | --- |
| Linker Flipper | Button 5 |
| Rechter Flipper | Button 6 |
| Abschuss | Button 8 (rechter Trigger) |
| Start | Button 9 (Back/Select) |
| Stoß nach links / rechts / vorn | Button 15 / 16 / 13 (D-Pad) |
| Pause | Button 10 (Start) |
| Kamera wechseln | Button 4 (Y) |
| Trainingskugel zurücksetzen | Button 3 (X) |

Die Nummern in Klammern sind die, die AuraPinball in den Einstellungen anzeigt. Der linke
Stick stoßt ebenfalls nach links, rechts und vorn. Wird das Gamepad während
einer Runde getrennt, pausiert das Spiel und meldet „Gamepad getrennt. Verbinde es vor dem
Fortsetzen wieder."

### Tasten ändern

In den Einstellungen stehen unter **Tastatur** und **Gamepad** alle Aktionen. Wähle eine
Aktion und drücke die neue Taste oder den neuen Knopf; Escape bricht das Einstellen der
Tastatur ab. Ist die neue Belegung schon vergeben, tauschen die beiden Aktionen ihre
Tasten. Nimmt eine andere Aktion die Start-Taste, weicht AuraPinball auf 2, S oder T aus.

In Menüs behalten Leertaste und Eingabetaste ihre normale Bedeutung; das Spiel bekommt sie
erst, wenn es läuft.

## Spielablauf und Regeln

### Spieler und Kugeln

Jeder Spieler erhält drei Kugeln. Ist eine Kugel verloren, beginnt der nächste Spieler —
bis alle Spieler ihre drei Kugeln gespielt haben. Am Ende steht der Match auf dem DMD und
in der Abschlussliste: Eine zweistellige Zahl wird angezeigt, und wer mit seinen letzten
zwei Ziffern auf sie passt, gewinnt.

### Kugelschutz

Zu Beginn jeder Kugel sind acht Sekunden Kugelschutz aktiv, plus 1,5 Sekunden Nachfrist.
Die Uhr startet erst, wenn die Kugel den ersten Schalter trifft. Verliert die Kugel
trotzdem, landet sie wieder im Stoßkanal und wird nach kurzer Zeit automatisch erneut
ausgespielt; das DMD meldet „KUGEL GERETTET". Während des Multiballs gelten zehn
Sekunden, im Wizard-Modus zwanzig.

### Skillshot

Beim Abschuss leuchtet zufällig eine der drei oberen Gassen. Triffst du sie, bevor eine
andere Schaltung auslöst, gibt es 250 000 Punkte. Der Super-Skillshot ist der
tischspezifische Schuss aus der Tabelle oben und zahlt 1 000 000 Punkte.

### Gassen und Bonus

Die drei oberen Gassen und die vier unteren Gassen lassen sich mit einem kurzen
Flipperdruck weiterschalten. Alle drei oberen Gassen erhöhen den Bonus-Multiplikator,
alle vier unteren zünden den Kickback. Der Bonus-Multiplikator steigt bis 5×; er wird am
Ende jeder Kugel zusammen mit den übrigen Bonuspositionen ausgezählt. Halte beide Flipper,
um die Auszählung zu überspringen.

Die Bonuspositionen sind auf allen Tischen gleich:

| Position | Punkte |
| --- | --- |
| Rampen | 25 000 |
| Orbits | 15 000 |
| Ziele | 5 000 |
| Bumper | 1 000 |
| Spinner | 500 |
| Modi | 250 000 |
| Schlösser | 50 000 |
| Combos | 50 000 |

### Combos

Schüsse in schneller Folge zählen als Combo. Innerhalb von drei Sekunden gibt es 100 000
Punkte je Stufe nach der ersten.

### Überraschungen

Vier versteckte Ereignisse lohnen sich in jeder Runde:

| Ereignis | Auslöser | Punkte |
| --- | --- | --- |
| Lazarus-Retter | Eine ungesicherte Außenrinne führt zurück aufs Spielfeld | 350 000 |
| Spinner-Rausch | 16 Spinner-Drehungen binnen 2,4 Sekunden, danach acht Sekunden Overdrive | 300 000 |
| Bumper-Gewitter | 14 Bumper-Treffer binnen vier Sekunden | 300 000 |
| Warp-Schleife | Drei Orbits binnen neun Sekunden | 500 000 |

Dazu kommt das Geheimnis-Kombo jedes Tisches: drei bestimmte Schüsse in fester Reihenfolge
mit je zwölf Sekunden Zeit, 750 000 Punkte und einem Bonus-Multiplikator-Schritt.

### Extra-Ball und Replay

Tischaktionen zünden den Extra-Ball; er wird an einem bestimmten Schuss des Tisches
eingesammelt. Erreicht ein Spieler 40 000 000 Punkte, gibt es einmal pro Partie einen
Extra-Ball dazu.

### Bestenliste

Jeder Tisch führt seine eigenen zehn besten Ergebnisse. Qualifiziert sich eine Partie,
trägst du drei Initialen ein: A bis Z, 0 bis 9, Leerzeichen oder ← zum Löschen. Die
Flipper wählen den Buchstaben, Start oder Abschuss bestätigt. Nach 45 Sekunden endet die
Eingabe. Der Eintrag landet in der Bestenliste des Tisches und bleibt im Browserprofil
gespeichert.

### Tilt

Harte Stöße sammeln sich an. Jeder Stoß kann eine Tilt-Warnung auslösen; beim dritten
Warnungspunkt kippt die Kugel: Flipper und Spulen sind tot, Licht und Musik gehen aus,
der Bonus geht verloren. Passive Wände und Kugelkontakte wirken weiter. Die nächste Kugel
stellt alles wieder her. Im Training gibt es keinen Tilt.

## DMD und Lampen

Das Punktmatrix-Display misst 192 × 48 Pixel und wird in Code gezeichnet. Es zeigt die
Grundszene des Spiels — Spieler, Punktzahl, Kugel, Training — und darüber immer die
wichtigste Meldung, zum Beispiel „MULTIBALL!", „SKILL SHOT", „TILT", „BONUS ×3" oder
„REPLAY AB". Es kennt Szenen für das Anziehungsspiel, die Modusauswahl, die
Bonuszählung, den Match, die Initialeneingabe und das Spielende. Die Anzeige aktualisiert
sich mit 30 Bildern pro Sekunde, eine Meldung verdrängt eine andere nach ihrer Dringlichkeit
— ein Tilt zwingt alles andere aus dem Bild.

Rund um das Display zeigt das HUD:

- einen **Abschuss-Balken**, der die Stärke des gespannten Stoßels anzeigt,
- eine **Kugelschutz-Anzeige** mit den verbleibenden Sekunden,
- einen **Initialen-Hinweis**, solange du einen Namen einträgst,
- eine **Statuszeile** für Meldungen wie Speicherwarnung oder Tonfehler.

Das Display selbst ist für Screenreader ausgeblendet; alle Meldungen kommen zusätzlich
als Text in einer Live-Region, damit sie vorlesbar sind.

Die Lampen sind je Tisch einzeln belegt und dimmen, leuchten oder blinken je nach Zustand.
Gemeinsam zählen alle vier Tische rund 300 Lampen und 21 Blinker. Welche Lampe gerade
zündet, hängt vom Spielstand ab — EXTRA BALL, SCHLOSS, JACKPOT, SUPER, KICKBACK, MODUS,
COMBO, WIZARD und SPINNER gibt es auf jedem Tisch.

## Ton

Der Ton läuft über drei getrennte Regler: **Mechanik** für die Klangereignisse des
Tisches, **Musik** für die Titelmusik und **Atmosphäre** für den Hintergrund. Alle drei
Regler stehen auf 0 bis 1 und lassen sich wirklich auf null stellen — eine Null bleibt eine
Null, auch nach einer Änderung. Die Klangereignisse liegen bewusst über dem Musikbett; ein
Treffer duckt die Musik kurz ab.

Der Ton startet erst, wenn du eine Partie startest oder fortsetzt — Browser erlauben
Klang erst nach einer Nutzereingabe. Fehlt die Tonbereitschaft, meldet die Statuszeile
„Einige Soundeffekte sind nicht verfügbar." Das Spiel läuft weiter.

Jeder Tisch hat seine eigene Musik und sein eigenes Raumbild: Neon mit Synthwave und
vorbeifahrenden Fahrzeugen, Leviathan mit dunklem Unterwassergetöse und wal-artigen
Anschwellen, Tempel mit Insekten und Vogelstimmen, Observatory mit Grillen, Wind und
einem weichen Uhrenticken. Die Musik wechselt selbständig den Abschnitt — Anziehung,
Hauptteil, Modus, Multiball, Wizard, Bonus und Highscore sind eigene Abschnitte, und im
Tilt verstummt sie.

Die Sprachansagen kommen ausschließlich aus Stimmen, die auf deinem Gerät installiert sind,
und nur in der Sprache der Oberfläche. Fehlt eine passende Stimme, bleibt die Option
**Sprachansagen** deaktiviert und die Ansagen bleiben stumm; das Spiel ist trotzdem
vollständig spielbar. Die Klänge selbst stammen aus Creative-Commons-0.0-Sammlungen; die
mitgelieferte Musik und die meisten Effekte werden zur Laufzeit synthetisiert. Die Grafik
stammt aus three.js (MIT).

## Kamera und Darstellung

Die Werkzeugleiste über dem Tisch bietet die Kameraauswahl, **Vollbild** und **Pause**.

| Kamera | Was du siehst |
| --- | --- |
| Ballkamera | Blick von hinten über die Flipper, der der Kugel folgt. Standard. |
| Spielkamera | Fester Blick, in dem das ganze Spielfeld sichtbar bleibt. |
| Übersicht | Senkrecht von oben, zum Platzieren der Schüsse. |
| Präsentation | Die ganze Maschine im Raum; das Spiel pausiert, du kannst sie mit der Maus drehen. |

Die Taste C wechselt zwischen Ballkamera, Spielkamera und Übersicht. Der Wechsel ist
weich über eine halbe Sekunde. Die Ballkamera folgt der tiefsten Kugel im Spiel mit einem
kurzen Vorhalt entlang ihrer Geschwindigkeit und hält beide Flipper im Bild; liegen
mehrere Kugeln weit auseinander, zoomt sie heraus. Bei **Effekte reduzieren** oder der
Systemeinstellung „reduzierte Bewegung" folgt die Kamera der Kugel nicht, sondern zeigt
die ruhige Spielkamera.

Die Grafikqualität (Niedrig, Ausgewogen, Hoch) steuert Auflösung, Schatten, Bloom,
transparente Materialien und die Spielfeldspiegelung. Sie ändert niemals die Simulation und
die Kollisionen: Ein Spiel läuft unter jeder Qualität identisch.

## Mehrspieler und Training

Bis zu vier Personen spielen nacheinander am selben Rechner. Jede Kugel gehört einem
Spieler; danach übernimmt der nächste. Punkte, Bonus-Multiplikator, Kugelschutz, Modi und
der Zählstand werden je Spieler getrennt geführt und am Ende nebeneinander angezeigt. Eine
Partie lässt sich mitten im Spiel pausieren und im selben Fenster fortsetzen — sie bleibt
dabei im Arbeitsspeicher der Seite und wird nicht gespeichert.

Das Training ist eine eigene Runde für einen Spieler: unbegrenzte Kugeln, kein Replay, kein
Eintrag in die Bestenliste. Mit R setzt du die Trainingskugel zurück, ohne die Partie zu
beenden. Stöße lösen im Training keinen Tilt aus.

## Einstellungen

Die Einstellungen erreichst du in der Lobby über **Einstellungen** und während einer Partie
über das Pausenmenü. Sie werden sofort übernommen und im Browserprofil gespeichert.

| Einstellung | Wert | Vorgabe |
| --- | --- | --- |
| Grafik | Niedrig / Ausgewogen / Hoch | Hoch |
| Kamera | Ballkamera / Spielkamera / Übersicht | Ballkamera |
| Mechanik | 0 bis 1 | 0,65 |
| Musik | 0 bis 1 | 0,5 |
| Atmosphäre | 0 bis 1 | 0,3 |
| Sprachansagen | an / aus | an |
| Effekte reduzieren | an / aus | aus |
| Tastatur | Belegung aller Aktionen | siehe oben |
| Gamepad | Belegung aller Aktionen | siehe oben |

Die Präsentation erreichst du nur über die Kameraauswahl in der Werkzeugleiste; sie ist
kein dauerhaftes Setting. Eine gespeicherte Einstellung „Spielkamera" aus einer früheren
Version, als es die Ballkamera noch nicht gab, wandert genau einmal auf die Ballkamera.

## Lokale Daten

Der Browser speichert zwei Dinge:

| Schlüssel | Inhalt |
| --- | --- |
| `aurago.desktop.pinball.settings.v1` | Deine geprüften Einstellungen. |
| `aurago.desktop.pinball.scores.v1` | Bis zu zehn Ergebnisse je Tisch. |

Diese Daten gehören zu dem Browserprofil, in dem du spielst. Auf einem anderen Rechner,
in einem anderen Browser oder in einem privaten Fenster ist die Bestenliste leer. Kann der
Browser nicht speichern, bleibt die Partie spielbar und die Statuszeile meldet „Dein
Browser kann gerade nicht speichern. Ergebnisse bleiben in dieser Sitzung." — dann
verlieren die Ergebnisse das Spielende.

Die laufende Physik wird nicht gespeichert und nicht übertragen. Eine Partie lässt sich
nicht auf einem zweiten Gerät fortsetzen.

## Grenzen

- **WebGL 2 ist Pflicht.** Ohne WebGL 2 startet die App nicht; das Spiel wird nicht
  angezeigt.
- **Kein Online-Spiel.** Es gibt keine Partie über das Netz, keine Rangliste zwischen
  Geräten und keine geteilten Ergebnisse.
- **Der Tisch ist fest.** Die Geometrie, die Modi und die Punktwerte eines Tisches sind
  Teil des Programms. Es gibt keine Editorfunktion und keine benutzerdefinierten Tische.
- **Bestenlisten bleiben im Browser.** Gelöschte Browserdaten oder ein anderes Profil
  nehmen die Liste mit.
- **Eine Partie pro Seite.** Wird das Fenster geschlossen oder neu geladen, ist die laufende
  Partie weg.
- **Fester Simulationstakt.** Die Physik rechnet mit 480 Schritten pro Sekunde. Ein sehr
  langsamer Bildaufbau verlangsamt das Spiel, statt es anzuhalten: Ein Frame holt höchstens
  0,05 Sekunden und 32 Schritte nach. Das Spiel friert also nie ein, läuft in diesem Fall
  aber langsamer als in Echtzeit.
- **Sprachansagen folgen deinem Gerät.** Sie hängen an installierten Stimmen und an der
  Sprache der Oberfläche, nicht an AuraGo.
- **Kein Mehrspieler über Netz.** Mehrspieler bedeutet Hotseat am selben Rechner.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| „Du brauchst WebGL 2. Aktiviere die Hardwarebeschleunigung und versuche es erneut." | Der Browser stellt kein WebGL 2 bereit. Aktiviere die Hardwarebeschleunigung und öffne die App neu; sonst bleibt nur ein Browser mit WebGL-2-Unterstützung. |
| „Der Tisch konnte nicht geladen werden." mit **Erneut versuchen** | Der Tisch oder eine seiner Dateien war nicht ladbar. Ein Klick auf **Erneut versuchen** lädt ihn erneut; bleibt der Fehler, prüfe die Web-Assets der Installation. |
| „Einige Soundeffekte sind nicht verfügbar." | Die Klangausgabe oder einzelne Klangkonumente fehlen. Das Spiel läuft weiter, nur ohne diese Effekte. |
| „Dein Browser kann gerade nicht speichern. Ergebnisse bleiben in dieser Sitzung." | Der Browser blockiert das Schreiben (privates Fenster, voller Speicher, strenge Datenschutzeinstellungen). Deine Einstellungen und Ergebnisse gehen beim Schließen des Fensters verloren. |
| „Gamepad getrennt. Verbinde es vor dem Fortsetzen wieder." | Das Gamepad wurde während der Runde abgesteckt. Schließe es wieder an und setze das Spiel fort; ohne Gamepad geht es auch mit der Tastatur. |
| „Dein Browser kann gerade kein Vollbild öffnen." | Der Browser hat den Vollbildaufruf abgelehnt. Das Spiel läuft im Fenstermodus weiter. |
| Das Spiel reagiert auf keine Taste | Das Fenster hat den Fokus verloren. Klicke in das Fenster; bei Verlust des Fokus pausiert AuraPinball ohnehin. |
| „Für diese Sprache ist keine Offline-Stimme installiert, daher bleiben die Ansagen stumm." | Für die Sprache der Oberfläche ist keine Stimme auf dem Gerät vorhanden. Installiere die Stimme im System, oder spiele ohne Ansagen weiter. |
| Der dritte, obere Flipper bewegt sich nicht von selbst | Er wird von derselben Taste ausgelöst wie einer der beiden Hauptflipper und gehört zum Tisch, nicht zur Spielersteuerung. |
| Der Tisch wirkt ruckelnd oder langsam | Die Hardwarebeschleunigung ist aus oder die Grafikqualität steht auf Niedrig. Stelle die Grafik auf Hoch und prüfe, ob die Hardwarebeschleunigung im Browser aktiv ist. |

## Verweise

- [AuraPinball (Deep Dive)](../../pinball.md) — Physik, Regelpakete, Renderer, Prüfskripte und
  die Werkzeuge für den Dev-Alltag
- [Kapitel 4](04-webui.md) — der Virtual Desktop, das Startmenü und die App-Übersicht
- [Kapitel 7](07-configuration.md) — die Konfiguration der AuraGo-Installation
- [Kapitel 16](16-troubleshooting.md) — allgemeine Fehlersuche in der Web-Oberfläche
- [Kapitel 33](33-aura-drift.md) — der zweite 3D-Spaß im Virtual Desktop, mit ähnlichem
  Kamera- und Effektkonzept
- [Kapitel 37](37-startrader.md) — ein weiteres eingebautes Spiel ohne externe Dienste
- [Desktop API (Deep Dive)](../../desktop-api.md) — Rechte, Read-only-Modus und Aufruflaufzeit
  der Desktop-Apps

---

**Vorheriges Kapitel:** [Kapitel 43: AuraGolf](./43-auragolf.md)
**Nächstes Kapitel:** [Kapitel 45: TubeWatch](./45-tubewatch.md)
