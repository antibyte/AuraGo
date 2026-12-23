# Kapitel 43: AuraGolf — Minigolf mit 36 Löchern

AuraGolf ist ein 3D-Minigolfspiel für den Virtuellen Desktop. Es läuft komplett im Browser und
arbeitet offline: kein Konto, kein Provider, kein Netzwerkaufruf, keine zusätzliche Komponente und
kein Konfigurationsschalter. Bahnen, Welten, Musik und Klänge liegen als fertiges Paket in den
Web-Ressourcen deiner AuraGo-Installation. Du brauchst einen Browser mit WebGL2 und aktivierter
Hardwarebeschleunigung.

Gespielt wird lokal an einem Gerät: ein bis vier Personen teilen sich dieselbe Bahn, ziehen
nacheinander und geben den Schlag ab. Kein Online-Modus, keine Rangliste, keine Konten. Fortschritt
und Bestwerte liegen im Browser, in dem du spielst.

## Öffnen und starten

AuraGolf findest du im Startmenü unter **Spiele**. Das Spiel öffnet sich in einem eigenen
Desktop-Fenster.

Beim ersten Öffnen lädt das Spiel die Welten-Vorschauen. Läuft der Ladevorgang ins Leere, zeigt
das Fenster **Der Platz konnte nicht geladen werden. Versuche es noch einmal.** mit der Schaltfläche
**Noch einmal**. Fehlt WebGL2, erscheint stattdessen **3D-Grafik ist nicht verfügbar. Aktiviere die
Hardwarebeschleunigung und versuche es erneut.** — anders als bei [Aura Drift](33-aura-drift.md)
gibt es keine flache 2D-Ersatzansicht.

Rechne beim ersten Laden mit Zeit: Gemessen liegt die Zeit bis zum ersten Bild bei 7 bis 14
Sekunden, im Median bei etwa 10 Sekunden. Die Messung lief auf einem Software-Renderer ohne GPU;
auf einer echten Grafikkarte ist sie schneller.

## Der Startbildschirm

Unter dem Titel „AuraGolf“ und dem Satz „Eine kleine Auszeit, ein Putt nach dem anderen.“ steht die
Zeile „36 Bahnen · 6 Welten · 1–4 Spieler“. Darunter folgt die Auswahl **Runde wählen**:

| Karte | Was dahinter steckt |
| --- | --- |
| **Alle 36 Bahnen** | Die vollständige Runde über alle sechs Welten in der Reihenfolge 1 bis 36, Par 146. |
| **Piratenbucht** bis **Tharsis** | Je eine Karte pro Welt mit je sechs Bahnen, Vorschaubild, Par der Welt, Bestwert und Sternensumme. |
| **Training** | Freies Üben: danach wählst du eine beliebige Bahn aus. |

Alle Welten und alle Bahnen sind von Anfang an frei spielbar. Es gibt keine Freischaltung.

Ist eine Runde unterbrochen worden, steht darüber eine Karte **Runde fortsetzen** mit der Angabe
„Bahn 7 von 36 · Spieler: …“. Die unfertige Runde bleibt gespeichert, bis du sie fortsetzt oder
eine neue Runde startest.

**Sterne.** Jede Bahn zeigt bis zu drei Sterne für den eigenen Bestwert: drei für unter Par, zwei
für genau Par, einen für über Par. Ohne Bestwert gibt es keinen Stern. Die Weltkarten und die
Karte „Alle 36 Bahnen“ zeigen die Summe der Sterne (etwa „12/108“).

**Training.** Die Karte „Training“ führt zu **Bahn zum Üben wählen**. Dort stehen die 36 Bahnen
nach Welten gruppiert; jede Kachel zeigt Nummer, Namen, Par, Bestwert und Sterne.

In breiten Fenstern stehen die sechs Weltkarten nebeneinander. Bei schmaleren Fenstern rücken sie
auf mehrere Zeilen oder in eine Spalte zusammen.

## Die sechs Welten

Jede Welt ist eine eigene Diorama-Insel mit eigenem Himmel, eigenem Licht, eigenen Requisiten und
eigener Schwerkraft. Jede Welt beginnt sanft und endet mit einem Finale.

| Welt | Bahnen | Par | Schwerkraft | Banden | Eigenheiten |
| --- | --- | --- | --- | --- | --- |
| **Piratenbucht** | 1–6 | 21 | 9,81 m/s² | Holz | Sand um eine türkise Lagune, ein Schiff als Leitmotiv, Palmen, Fässer, eine Kanone. Segelboote wippen vor Stelzhäusern, Haie, Schildkröten, Mantas und ein auftauchender Wal patrouillieren die Lagune. |
| **Dschungeltempel** | 7–12 | 23 | 9,81 m/s² | Stein | Ein gemeißelter Steinkopf als Leitmotiv, Totems, Fackeln, Lianen, Farn, ein Wasserfall, ein Sonnenrad. Jadefarbene Bahnen vor dunklem Moos. Am Rand stehen zwei Desktop-Maskottchen: **Kroko**, das Krokodil, und **Rexi**, der T-Rex. |
| **Mondstation** | 13–18 | 21 | 4,00 m/s² | Metall | Die Insel treibt im All über einem Sternenfeld mit Milchstraßenband, die Erde hängt am Himmel. Habitatstation, Schüsselantenne, Rover, Mondfelsen und Solarzellen prägen die violetten Bahnen. Hier gibt es kein offenes Wasser: Wer über eine offene Kante oder in eine Grube fällt, liegt außerhalb des Platzes. |
| **Glutkaldera** | 19–24 | 27 | 9,81 m/s² | Stein | Der Weg windet sich zwischen roten Ahornen, Laternentoren und Pagoden, an einem Kegel vorbei. Schmelzströme fließen zwischen den Basaltsäulen; wer in die Lava fällt, bekommt einen Strafschlag. Regen fällt hier als Asche. |
| **Gletscherkrone** | 25–30 | 27 | 9,81 m/s² | Stein | Blick über einen türkisen Fjord, verschneite Fichten und Chalets. Die dunkelblaue Bahn kreuzt Eiskanäle und offene Spalten. Eine trockene Gletscherspalte gilt als außerhalb des Platzes. Regen fällt hier als Schnee. |
| **Tharsis** | 31–36 | 27 | 3,71 m/s² | Metall | Eine blaue Route durch eine Forschungsstation mit Glashabitaten, Startplätzen, Solarfeldern und Schüsseln. Rote Tafelberge stehen über einem entfernten Schluchtgrund. Die Schluchten sind trocken und gelten als außerhalb des Platzes. Mit 3,71 m/s² bleibt der Ball fast so lange in der Luft wie auf dem Mond. |

Die Bahnen jeder Welt sind so gebaut, dass die Hauptroute vom Abschlag bis zum Loch führt; die
meisten haben zusätzlich eine riskante Abkürzung — ein Steg ohne Banden, ein Sprung über Wasser
oder eine Schlucht, ein Tunnel hinter einer Tür, ein Teleporter oder eine Kanone.

### Alle 36 Bahnen

Die Längenangabe ist die Länge der Hauptroute in Metern.

| Nr. | Name | Par | Länge | Was auf der Bahn liegt |
| --- | --- | --- | --- | --- |
| 1 | Ankerbucht | 2 | 12 m | gerade, Kurve, Green; das Schiff vor Anker neben dem Green |
| 2 | Fasskegeln | 3 | 17 m | Sandgerade und Bank, Holzplatz mit drei Fasskegeln |
| 3 | Plankensteg | 3 | 22 m | Gabelung: Sandbunker oder ein Steg ohne Banden über die Lagune; Leuchtturm |
| 4 | Kanonenbucht | 4 | 27 m | Kanonendeck, Rampe, Steg auf Pfählen um die Lagune; die Kanone schießt über das Wasser |
| 5 | Schmugglerhöhle | 4 | 27 m | Luke-Teleporter zu einem Fass, Schädelhöhlen-Tunnel, schwingender Anker |
| 6 | Krakenstrudel | 5 | 33 m | Gabelung über einen Kanal (Brücke oder Sprung), zwei Kegel, Zugbrücke, Trichter |
| 7 | Tempelstufen | 3 | 16 m | drei Terrassen, Kurve, Green; der Steinkopf über den Stufen |
| 8 | Rollender Stein | 3 | 19 m | Gabelung: langer Weg oder ein Tal, das ein rollender Findling überquert |
| 9 | Steinkopf | 4 | 24 m | Gabelung: um den Kopf herum oder durch seinen Mund, hinter einer Steintür |
| 10 | Pendelstämme | 4 | 26 m | zwei Brücken über einen Kanal: eine mit Banden und zwei Logpendeln, eine ohne |
| 11 | Heiliger Brunnen | 4 | 27 m | Stufen, Teichplatz, Idol-Portale (Teleporter), Haarnadelkurve, Trichterbrunnen |
| 12 | Goldener Thron | 5 | 34 m | Rampe, Gabelung: zwei Steintüren im Wechseltakt und ein Findling, oder ein Sprung über die Schlucht |
| 13 | Aufsetzer | 2 | 14 m | gerade, Hügel, Green: die erste Lektion in geringer Schwerkraft |
| 14 | Boost-Spur | 3 | 22 m | zwei Boost-Platten, geneigte Kurve, Regolith, ein Platz mit Grube, zwei Neon-Kegel |
| 15 | Kraterrinne | 3 | 24 m | Gabelung: S-förmige Halfpipe oder ein Sprung über die Schlucht |
| 16 | Beam-Station | 4 | 25 m | zwei Teleporter, Brücke über einen Riss, drehende Radarantenne |
| 17 | Schwerelos | 4 | 33 m | Gabelung: Umweg hinter einer Schott-Tür oder ein weiter Sprung über die Schlucht; zwei Kegel |
| 18 | Orbit-Looping | 5 | 35 m | Boost-Platte, senkrechter Loop, Gabelung (Stahltür-Umweg oder Halfpipe), Trichter |
| 19 | Lavagraben | 3 | 32 m | Sprung über den ersten Lavastrom, Platz mit Lavabecken und zwei Basaltfässern, geneigte Kurve zum Green |
| 20 | Basaltbrücke | 4 | 28 m | erhöhte Gabelung: links ein Basalt-Viadukt über den Lavastrom, rechts ein Sprung darüber |
| 21 | Asche-Looping | 4 | 37 m | erhöhte Gabelung, deren Viadukt-Zweig in einem Loop mit Boost-Platte endet; rechts ein Sprung über die Lava; Green als Trichter |
| 22 | Schlacken-Halfpipe | 5 | 33 m | Halfpipe um einen Lavasee, Schiebblock, geneigte Kurve, Hügel, Lavabombe am Pendel |
| 23 | Obsidiantreppe | 5 | 47 m | Platz, Teleporter, Basalt-Viadukt, Stufen hinunter zur unteren Spur und zurück unter der Brücke |
| 24 | Eruption | 6 | 54 m | Sprung über den ersten Strom, Boost und Loop, Platz mit Lavabecken, Tor, Gabelung, Trichter |
| 25 | Eistor | 3 | 31 m | Eisfläche, schließendes Tor, Kurve, Sprung über den ersten Eiskanal |
| 26 | Eishöhle | 4 | 35 m | Gletschertunnel, Kurve, Kegel vor dem Green |
| 27 | Gletscherspalte | 4 | 38 m | Sprung über eine echte Spalte, Brücke über den zugefrorenen Kanal, geneigte Kurve, Eislücke |
| 28 | Schneeballhang | 5 | 47 m | Halfpipe, rollender Schneeball, Stufen hinunter, Sprung über Eis, Schiebblock |
| 29 | Frost-Looping | 5 | 46 m | erhöhte Brücke mit Boost-Platte in den Loop, schwingender Eisball, Schlucht vor dem Trichter |
| 30 | Lawine | 6 | 49 m | Gabelung (Eishöhle oder Sprung über die Spalte), Teleporter, Kegel, Sprung über Eis, Trichter |
| 31 | Weitsprung | 3 | 34 m | zwei weite Sprünge über die ersten Schluchten, dazwischen eine geneigte Kurve |
| 32 | Kraterrand | 4 | 37 m | zwei geneigte Kurven am Kraterrand, Sprung über die Schlucht, Halfpipe ins Green |
| 33 | Doppellooping | 5 | 42 m | Boost-Platte in den ersten Loop (Radius 1,3 m), Kurve, zweiter Boost in den zweiten Loop (Radius 1,5 m), Sprung |
| 34 | Schluchtbrücke | 4 | 43 m | Steg über der Schlucht darunter, Stufen hinunter zur Spur, Sprung |
| 35 | Basistunnel | 5 | 47 m | Gabelung (Basistunnel oder Sprung über die Schlucht), Radarantenne, Kegel, letzter Sprung |
| 36 | Olympus | 6 | 53 m | Sprung über die erste Schlucht, Boost in den Loop, Gabelung mit Nebenzweig, Teleporter, Trichter |

## Runde und Spieler

Nach der Wahl der Runde fragt das Spiel **Wer spielt?**:

- **Anzahl der Spieler**: eins bis vier.
- **Farbe**: acht Farben — Creme, Koralle, Himmelblau, Flieder, Limette, Gold, Rosa, Petrol. Jede
  Farbe ist in einer Runde nur einmal vergeben; bereits vergebene Farben sind gesperrt.
- **Name**: bis zu 24 Zeichen. Zwei gleiche Namen bekommen automatisch eine Nummer angehängt.

Die Farbe markiert den Ball, den Chip im HUD, die Zeile im Scorecard und die Stufe des Siegerpodests.
Der Ball selbst ist weiß; Band und zwei Punkte tragen die Farbe.
Die Bälle der anderen Spieler bleiben halbtransparent, tragen ihren Namen und stehen dem aktiven
Ball nie im Weg; überlagern sie den aktiven Ball, verschwinden sie.

Gespielt wird abwechselnd: Nach jedem Schlag ist der nächste Spieler dran. Das HUD zeigt einen Chip
je Spieler mit Name, Schlagzahl und dem Vermerk „am Zug“; der Schlag zählt, sobald der Ball getroffen
wird.

**Übungsmodus.** Im Training spielst du eine einzelne Bahn in beliebiger Besetzung. Trainingsrunden
zählen nicht in die Bestwerte der Runden, verbessern aber den Bestwert der jeweiligen Bahn. Nach
dem Training gibt es **Andere Bahn**, das zurück ins Bahnraster führt.

**Bestwerte.** Für jede Bahn merkt sich das Spiel die niedrigste Schlagzahl, die auf ihr erreicht
wurde — die beste aller Spieler dieser Bahn. Zusätzlich hält das Spiel einen Bestwert je Runde:
für die vollständige Runde und für jede einzelne Welt.

## Zielen und schlagen

### Zielen

**Mit der Maus**: Zieh vom Ball nach hinten weg, wie bei einer Steinschleuder. Die Stärke folgt dem
Zug auf dem Bildschirm und hängt nicht vom Zoom der Kamera ab. Loslassen schlägt. Loslassen direkt
neben dem Ball, ein Rechtsklick, ein zweiter Finger oder Escape bricht den Zug ab.

**Mit der Tastatur**: ← und → drehen die Richtung, ↑ und ↓ regeln die Stärke, die Leertaste schlägt.
Gehaltene Tasten wirken stetig, mit Umschalt laufen die Schritte feiner. Die Pfeiltasten wirken nur
im Zielmodus; alle Kürzel stehen in der Tabelle unter [Steuerung](#steuerung).

Beim Beginn eines Zuges richtet sich die Richtung von selbst nach dem Weg vor dem Ball aus und
zeigt auf das Loch, sobald der Ball nahe daran ist oder neben dem Weg liegt.

### Die Vorschau

Ein fließendes Zielband zeigt, wohin der Ball rollen würde. Es reicht bis zur ersten Bande und ein
Stück darüber hinaus, damit du den Rückprall siehst. Seine Breite wächst mit der Kraft, seine Farbe
wechselt von Grün über Gelb nach Rot. Auf mittlerer und hoher Grafikstufe laufen Pfeile am Band
entlang; auf niedriger Stufe und bei reduzierter Bewegung stehen sie still. Eine Markierung zeigt den
ersten Kontakt mit einer Bande, ein farbig abgestufter Ring die Stärke. Die Anzeige der Stärke nennt
zusätzlich die erwartete Rollstrecke auf flachem Rasen.

Die Vorschau rechnet mit denselben Regeln wie das Spiel: Sie berücksichtigt Kegel und Boost-Platten
und endet an einem Teleporter, an einer Kanone oder im Loch, wenn der Ball dort fallen würde. Ein
Band, das in Wasser oder außerhalb des Platzes endet, färbt sein Ende rot. Ziehst du zurück in die
tote Zone, dimmen Ring und Anzeige: der Zug wird abgebrochen.

**Sanfte Zielführung.** Standardmäßig richtet das Spiel einen Schlag innerhalb von vier Grad zum
Loch hin aus, und zwar höchstens um drei Grad. Wer lieber exakt zielt, schaltet die Führung in den
Einstellungen ab.

### Der Ball auf der Bahn

| Oberfläche | Bremsung | Bemerkung |
| --- | --- | --- |
| Rasen | 0,80 m/s² plus 0,45 pro Sekunde | Bezugsgröße: Volle Kraft rollt auf flachem Rasen 28 m. |
| Sand | 2,60 m/s² plus 1,30 pro Sekunde | Deutlich kürzer; der Ball bleibt im Sand liegen. |
| Holz | 0,70 m/s² plus 0,42 pro Sekunde | Wie Rasen, nur etwas zügiger. |
| Stein | 0,65 m/s² plus 0,40 pro Sekunde | Am schnellsten. |

Dazu kommen die Banden: Holz prallt mit 0,78 zurück, Stein mit 0,82, Metall mit 0,80. Ball und Bahn
bewegen sich mit festen 120 Schritten pro Sekunde; der Ball hat einen Radius von 16 Zentimetern.

Das Loch nimmt den Ball bis zu 2,4 m/s auf. Ein schnellerer Ball schlägt über den Rand, hüpft
höchstens drei Zentimeter hoch und rollt weiter — er fällt nicht vom Platz.

**Strafschläge.** Wasser und ein Ball außerhalb des Platzes kosten je einen Schlag; der Ball kehrt
an die Stelle zurück, von der du zuletzt geschlagen hast.

**Schlaglimit.** Eine Bahn endet nach `max(12, 2 · Par + 2)` erfolglosen Putts, und auf der Karte
wird ein Schlag mehr gezählt. Auf allen Bahnen mit Par 2 bis 5 sind das 12 Putts und 13 Schläge;
auf den Par-6-Bahnen 24 (Eruption), 30 (Lawine) und 36 (Olympus) sind es 14 Putts und 15 Schläge. Zwei
Putts vor Schluss warnt das Spiel („Nur noch 2 Schläge auf dieser Bahn.“), der letzte wird
angekündigt („Letzter Schlag auf dieser Bahn!“).

**Ein Schlag, der nicht endet.** Rollt der Ball nach 20 Sekunden noch, kommt er dort zur Ruhe, wo er
ist; das Spiel meldet „Der Ball war zu lange unterwegs und bleibt hier liegen.“ Auf den 36
mitgelieferten Bahnen kommt das nicht vor — der längste dort gemessene Schlag dauert 12,8 Sekunden.

**Knapp daneben.** Bleibt der Ball weniger als 0,7 m vom Lochzentrum liegen, sagt das Spiel „So
knapp!“ und öffnet die Fahne kurz.

### Hindernisse

| Hindernis | Wo | Was es tut |
| --- | --- | --- |
| **Kegel** | Piratenbucht, Mondstation, Glutkaldera, Gletscherkrone, Tharsis | Ein massiver Körper — Fass, Neon-Säule oder Trommel aus dem Material der Welt — schlägt den Ball mit Mindestgeschwindigkeit weg. |
| **Boost-Platte** | Mondstation, Glutkaldera, Gletscherkrone, Tharsis | Eine leuchtende Platte hebt den Ball beim Eintritt auf eine feste Geschwindigkeit: 9 m/s auf Mond und Tharsis, 12 m/s auf Glutkaldera und Gletscherkrone. Ein Looping braucht kurz davor eine Boost-Platte. |
| **Teleporter** | alle Welten | Ein Ring oder eine Luke: Der Ball erscheint am Ausgang (Fass, Idolveranda, Transporterplatte) und behält eine Mindestgeschwindigkeit. Meist eine Abkürzung. |
| **Kanone** | Piratenbucht | Fängt den Ball ein, hält ihn kurz und schießt ihn in einem Bogen auf einen Zielpunkt. |
| **Bewegte Hindernisse** | alle Welten | Schwingender Anker und schwingende Stämme, Zugbrücke, Stein- und Schott-Türen, rollender Findling, Radarantenne sowie in den jüngeren Welten Schiebblock, Lavabombe, Eisball am Pendel, rollender Schneeball und eine zweite Radarantenne. Sie laufen periodisch mit einem gemeinsamen Zyklus je Bahn, folgen der Spielzeit und werden aus genau der Form gezeichnet, an der der Ball abprallt. |

**Die Insel unter der Bahn.** Der Boden liegt sechs Zentimeter unter der Fahrbahn, auch unter Hügeln
und steilen Kurven. Die Lücken unter den Sprüngen sind ein Wassergraben auf Piratenbucht und
Dschungeltempel, Lava auf der Glutkaldera, Eiswasser auf der Gletscherkrone und eine Schlucht ohne
Flüssigkeit auf Mondstation und Tharsis.

Goldene Chevrons an den Rändern markieren den Absprung, zwei mintgrüne Balken die Landung. Das sind
gemalte Hinweise auf dem Boden; nur eine Boost-Platte in der Bahnmitte beschleunigt den Ball.

## Treffer und Feiern

Beim Schlag holt der Putter aus, je nach Kraft weiter, und der Ball staucht sich kurz in
Schlagrichtung. Im Moment des Treffers hält das Bild für einen Augenblick an. Ein fester Schlag auf
Rasen wirbelt Filzfasern auf. Jeder Schlag klingt nach seiner Kraft: weich, normal oder fest. Bei
reduzierter Bewegung holt der Putter nicht aus.

**Zeitlupe am Loch.** Nähert sich der Ball dem Loch langsam genug, um hineinzufallen oder
herauszurollen, wird die Zeit auf etwa ein Drittel verlangsamt, und die Kamera rückt näher an den
Becher heran. Das dauert höchstens 1,6 Sekunden und passiert einmal pro Schlag. Die Physik bleibt
dabei unverändert; nur das Tempo ändert sich. Ein Ball, der am Loch vorbeirollt, beendet die
Zeitlupe. Unter reduzierter Bewegung gibt es keine Zeitlupe.

**Einlochen.** Der Ball kreist sichtbar in den Becher, eine Lichtsäule in der Farbe der Welt steigt
auf und die Fahne schlägt aus. Die Kamera bleibt etwa 0,8 Sekunden am Becher, bevor sie zum nächsten
Ball gleitet.

**Feiern je nach Ergebnis.** Jeder Ball im Becher bekommt einen goldenen Ring auf dem Grün und eine
Lichtsäule in der Farbe der Welt. Je besser das Ergebnis, desto mehr kommt dazu:

- **Par:** etwas Konfetti in den Farben der Welt.
- **Birdie und Adler:** eine Krone aus Funken und zwei kleine Raketen; die Wertung erscheint nach
  1,6 Sekunden.
- **Ass (Hole-in-one):** elf Raketen in Salven über etwa vier Sekunden, ein Goldregen und ein
  Kameraschwenk um den Becher. Die Wertung erscheint nach 3,4 Sekunden.
- **Bogey und schlechter:** nur der Ring und die Lichtsäule.

Bei reduzierter Bewegung bleiben nur die Ringe.

**Wasser und Lava.** Beim Platschen steigt ein Ring auf, und Tropfen spritzen hoch. Lava wirft
glühende Brocken, Eiswasser helle Splitter. Die Kamera hält dabei etwa 0,75 Sekunden auf der Stelle.

**Knapp daneben.** Rollt der Ball am Loch vorbei oder hüpft er über den Rand, blitzt ein heller Ring
auf, die Fahne öffnet sich kurz und das Publikum seufzt.

**Neben der Bahn gelandet.** Landet der Ball neben der Bahn im Boden, spritzen Körner auf, und eine
kleine Staubwolke steigt auf. Bei reduzierter Bewegung entfällt das.

**Maskottchen.** Kroko und Rexi am Dschungeltempel hüpfen nach einem guten Schlag (Par oder besser)
und drehen sich nach einem schlechten Schlag oder einem Platscher weg. Steht ein Maskottchen zwischen
Kamera und Ball, wird es ausgeblendet. Bei reduzierter Bewegung stehen sie still.

**Der Pokal.** Am Ende einer Runde zeigt die Wertung einen goldenen Pokal, der sich langsam dreht,
den Bewegungen des Zeigers leicht folgt und einen Lichtstreifen über das Gold laufen lässt. Auf
niedriger Grafikstufe oder ohne 3D-Unterstützung erscheint ein flacher Pokal. Bei reduzierter
Bewegung steht der 3D-Pokal still.

## Kamera und Ansichten

Die Kamera startet mit einem Flug: Sie fährt beim Laden die Bahn entlang, 2,2 m hinter dem Pfad
und 3,2 m darüber, und schaut 2,5 m nach vorn. Der Flug dauert je Meter Bahn 0,35 Sekunden, also
zwischen 2,5 und 6 Sekunden. Er endet sofort, wenn du klickst, scrollst, eine Taste drückst, die
Ansicht ziehst, schlägst oder **Zum Ball** benutzt. Mit reduzierter Bewegung entfällt der Flug ganz.

Danach zeigt die Kamera die Bahnübersicht. Sie richtet sich nach der Größe der Insel: eine kleine
Insel behält den festen Blick auf den Mittelpunkt zwischen Abschlag und Loch, eine größere wird von
bis zu 90 m Entfernung so eingerahmt, dass Strecken, Gabelungen und Loops ins Bild passen. **O**
(**Bahnübersicht**) ruft sie wieder auf, **F** (**Zum Ball**) führt zurück zum Ball.

Mit **C** wechselst du zwischen den beiden Arbeitsweisen:

| Ansicht | Was du siehst |
| --- | --- |
| **Kamera** | Die Umgebung. Ziehen mit der linken Maustaste verschiebt das Spielfeld am Boden, Ziehen mit der rechten Maustaste dreht die Ansicht, das Mausrad zoomt. In dieser Ansicht lässt sich nicht schlagen; das Spiel fordert dich zum Zielen auf. |
| **Zielen** | Die Nahansicht am Ball mit Zielband, Kraftanzeige und dem Pfeil am Rand, der auf das Loch zeigt, wenn es außerhalb des Bildes liegt. |

Zwei Einstellungen steuern die Kamera: **Kamera bei jedem Schlag hinter dem Ball** (aus) rückt die
Ansicht zu Beginn jedes Zuges hinter den Ball, **Folge dem Ball beim Rollen** (an) lässt sie dem
rollenden Ball folgen.

Ist die Bahn für alle Spieler beendet, schwenkt die Kamera vor der Wertung um den Becher. Bei
reduzierter Bewegung springt sie direkt.

## Steuerung

| Eingabe | Wirkung |
| --- | --- |
| Ziehen vom Ball weg, loslassen | Zielen und schlagen |
| Ziehen mit der linken Maustaste, das nicht am Ball beginnt | Ansicht über den Boden verschieben |
| Ziehen mit der rechten Maustaste | Ansicht drehen |
| Mausrad | Zoom |
| ← und → | Zielrichtung (mit Umschalt feiner) |
| ↑ und ↓ | Stärke (mit Umschalt feiner) |
| Leertaste | Schlag |
| C | Kamera und Zielen wechseln |
| M | Bahnkarte ein- und ausblenden |
| F | Zum Ball |
| O | Bahnübersicht |
| Escape | Zug abbrechen, dann einen Menüschritt zurück, dann das offene Panel schließen oder pausieren |
| ? | Spielanleitung öffnen |

Auf Touch-Geräten wechselst du mit dem Knopf **Kamera** zwischen Kamera- und Zielmodus. Im
Zielmodus zieht ein Finger von jeder Stelle des Bildes zurück und schlägt; zwei Finger zoomen und
verschieben. Im Kameramodus schaust du dich mit einem Finger um.

**Bahnkarte.** Der Knopf **Karte** blendet eine Karte der Bahn ein. Sie zeigt Grenzen, Wasser,
Abschlag, Loch, alle Bälle und den vorhergesagten Weg des aktiven Balls. Ob die Karte eingeblendet
ist, merkt sich das Spiel.

## Wetter und Tageszeit

Vier Welten simulieren Wetter und Tageszeit: Piratenbucht, Dschungeltempel, Glutkaldera und
Gletscherkrone. Mondstation und Tharsis behalten ihren eigenen Himmel.

Jede Runde zieht einen Seed. Er legt für jede Bahn Wetterart, Uhrzeit, Wind, Nässe und die
Pfützen fest. Alle Spieler einer Runde spielen denselben Himmel und dieselben Pfützen, und eine
fortgesetzte Runde behält ihren Himmel. Das Wetter wechselt auf jeder Bahn, die Uhr läuft weiter —
die Nacht schneller als den Tag.

Die vier Arten heißen in der Anzeige **Sonnig**, **Bewölkt**, **Regen** und **Gewitter**. Regen und
Gewitter machen die Bahn nass und legen Pfützen; Sonnig und Bewölkt lassen sie trocken.

Auf der Glutkaldera fällt dasselbe Wetter als Asche (Ascheregen, Aschesturm), auf der Gletscherkrone
als Schnee (Schneefall, Schneesturm). Dort ändert sich nur Farbe, Länge und Geschwindigkeit der
Streifen; Asche und Schnee machen die Bahn nicht nass und lassen keine Pfützen stehen.

Nasses Gras rollt kürzer. Pfützen entstehen auf flachem Gras und Sand neben der Strecke, niemals auf
Brücken, Banden, Hängen, am Abschlag oder am Loch. Ein kräftiger Schlag verliert über eine Pfütze
etwa ein Viertel seiner Rollweite, ein langsamer Putt bleibt darin stehen, und ein Ball in Ruhe in
einer Pfütze kommt mit einem leichten Schlag heraus. Der Wind dreht nur die Fahne und neigt den
Regen; den Ball berührt er nie.

Wetterzeile und Bahnkarte nennen Wetterart, Uhrzeit und Pfützen, und die erwartete Rollstrecke in
der Kraftanzeige sinkt auf nasser Bahn.

Die Simulation lässt sich in den Einstellungen unter **Wetter & Tageszeit** abschalten und auch
mitten in einer Runde wieder einschalten. Dann behält jede Bahn ihr schlichtes Weltbild.

## Wertung und Bestnoten

Am Ende jeder Bahn erscheint ein Banner mit dem Ergebnis: Hole-in-one, Adler, Birdie, Par, Bogey
oder „Doppel-Bogey oder schlechter“. Dazu kommt eine Zeile bei einem neuen Bestwert (außer im
Training) und eine Serie-Meldung, wenn du drei Bahnen in Folge unter Par spielst („3 Bahnen in
Folge unter Par!“).

Sind alle Spieler mit der Bahn fertig, erscheint die **Scorecard**: eine Tabelle mit einer Zeile je
Spieler, einer Spalte je Bahn, einer Par-Zeile und den Spalten **Gesamt** und **±Par**. Die
Ergebnisse der beendeten Bahn sind farblich markiert. **Nächste Bahn** führt weiter.

Nach der letzten Bahn steht das Ergebnis: Bei mehreren Spielern ein Podium mit den ersten drei
Plätzen, bei gleicher Summe teilen sich die Spieler den Platz (1, 1, 3). Bei einem einzelnen Spieler
gibt es eine Ergebniskarte mit Gesamt, ±Par und Bestwert. Dazu zeigt die Wertung den goldenen Pokal
(siehe [Treffer und Feiern](#treffer-und-feiern)). **Nochmal spielen** startet denselben
Modus mit denselben Spielern und Farben neu.

## Einstellungen

Das Einstellungsfenster öffnest du über das Zahnrad in der Kopfzeile. Es ist in fünf Gruppen
gegliedert:

### Ton

- **Musik**: Regler von 0 bis 100 Prozent, Standard 20 Prozent. Der aktuelle Titel steht daneben,
  **Nächster Titel** springt weiter, **Stummschalten** blendet alles aus.
- **Soundeffekte**: Regler von 0 bis 100 Prozent, Standard 65 Prozent.

Ton startet erst nach einem Klick oder Tastendruck. Kann die Musik nicht geladen werden, meldet das
Spiel „Musik ist nicht verfügbar. Du kannst weiterspielen.“

**Klang.** Die Schläge klingen je nach Kraft weich, normal oder fest. Banden, Becher, Wasser, Lava,
Kanone und Teleporter haben eigene Geräusche, und das Publikum jubelt, klatscht, seufzt oder staunt
je nach Ergebnis. Jede Welt hat ihre eigene Atmosphäre und ein eigenes Siegesjingle. Die Musik
wechselt mit der Welt und überblendet sich dabei sanft.

### Grafik

Die Stufe **Automatisch** startet bei *Mittel*. Sie fällt auf *Niedrig*, wenn zwei Sekunden lang
weniger als 38 Bilder pro Sekunde ankommen, frühestens sechs Sekunden nach der letzten Änderung,
und steigt auf *Mittel* zurück, wenn zehn Sekunden lang mindestens 55 Bilder pro Sekunde ankommen,
frühestens zwölf Sekunden nach der letzten Änderung. Wechselt das Spiel die Stufe selbst, sagt ein
Hinweis: „Die Grafik wurde für flüssigeres Spielen angepasst.“

| | Niedrig | Mittel | Hoch |
| --- | --- | --- | --- |
| Pixelverhältnis | 1 | bis 1,5 | bis 2 |
| Schatten | keine (Schlagschatten unter dem Ball) | 1024 px, PCF | 2048 px, PCF |
| Bloom | aus | an, ein Drittel der Auflösung | an, halbe Auflösung |
| Farbkorrektur | aus | an | an |
| Umgebungsverdeckung und Tiefenunschärfe | aus | aus | an |
| Umgebungskarte | an | an | an |
| Himmel | Verlauf, Sonne, Erde; keine Wolken, kein Funkeln, keine Sternschnuppen | plus Wolken und Sternschnuppen | plus buntes Sternfunkeln und Glitzern |
| Wasser | statischer Verlauf und Schaumsaum | animiert | plus Lichtreflexe |
| Oberflächen und Kontaktschatten | aus | an | an |
| Ballgrübchen | aus | an | an |
| Flammen an Fackeln und Feuerschalen | einfache Flammen des Kits | weiche Flammen | weiche Flammen |
| Wehende Fahnen | aus | an | an |
| Streuprops | aus | an | an |
| Meerestiere (Piratenbucht) | aus | mittel (10 Haie, 6 Schwärme, Schildkröten, Mantas, Wal) | voll (15 Haie, 11 Schwärme, Schildkröten, Mantas, Wal) |
| Maskottchen (Dschungeltempel) | 1 nächstes | 2 nächste | 2 nächste |
| Partikel (je Pool; Konfetti: halb) | 60 | 160 | 320 |
| Ballspur | aus | an | an |
| 3D-Pokal am Rundenende | flacher Pokal | an | an |

### Steuerung

- **Sanfte Zielführung zum Loch** (Standard an): richtet Schüsse innerhalb von vier Grad zum Loch
  aus, höchstens um drei Grad.
- **Kamera bei jedem Schlag hinter dem Ball** (Standard aus)
- **Folge dem Ball beim Rollen** (Standard an)

### Wetter

- **Wetter & Tageszeit** (Standard an) mit einem erklärenden Hinweis darunter.

### Anzeige

- **Dekorative Bewegung reduzieren**: schaltet Einflug, Kamerafahrten, Rundflug beim Hole-in-one,
  Kamerawackeln, dekorative Partikel, Konfetti und Feuerwerk, Zeitlupe und Nahansicht am Loch, das
  Wachsen des goldenen Rings, das Pulsieren des Lochglühens, das Wippen von Pflanzen, Fackeln und
  Lampen, die drehende Schüssel, die Teleporterringe, das Wehen der Flaggen, die wandernden Pfeile am
  Zielband sowie die Wasser- und Himmelsanimation ab. Ball und Spur bleiben, der Pokal steht still,
  die Maskottchen stehen still — die bewegten Hindernisse bewegen sich weiter, weil sie zum Spiel
  gehören.

Die reduzierte Bewegung folgt auch der Systemeinstellung des Betriebssystems; das Kästchen in
AuraGolf schaltet sie zusätzlich ab.

## Speichern

Alles, was AuraGolf speichert, liegt im Browser, in dem du spielst — nicht auf dem Server und nicht
in deinem AuraGo-Konto. Drei Einträge gibt es:

| Eintrag | Inhalt |
| --- | --- |
| `aurago.desktop.minigolf.round.v2` | Die laufende Runde mit den Farben der Spieler und dem Seed, der das Wetter festlegt. |
| `aurago.desktop.minigolf.best.v2` | Bestwerte je Runde, Bestwerte je Bahn und der Kurssatz, zu dem sie gehören. |
| `aurago.desktop.minigolf.settings.v1` | Lautstärken, Grafikstufe, Bewegung, Folge- und Zielkamera, Zielführung, Wetter, Einführungsstand und Kartenanzeige. |

Gespeichert wird nach jedem abgeschlossenen Schlag. Öffnest du das Spiel erneut, setzt es an der
letzten abgeschlossenen Position fort; ein unterbrochener Schlag zählt nicht. Ist der Speicher im
Browser blockiert, bleibt das Spiel spielbar und meldet „Der Spielstand kann in diesem Browser
nicht gespeichert werden. Du kannst weiterspielen.“

**Zurückgesetzte Stände.** Die alten Einträge `round.v1` und `best.v1` werden ohne Übernahme
einmal gelöscht. Gibt es danach keinen v2-Stand, meldet das Spiel einmalig „AuraGolf wurde
überarbeitet. Alte Spielstände und Bestwerte wurden zurückgesetzt.“

**Der Wechsel von 18 auf 36 Bahnen.** Die 18 Bahnen eines früheren Stands haben neue Kennungen
bekommen. Eine Runde, die mit den alten Kennungen gespeichert wurde, lässt sich deshalb nicht mehr
fortsetzen; eine Runde des alten 18-Bahn-Satzes selbst läuft weiterhin als 18-Bahn-Runde. `best.v2`
merkt sich den Kurssatz: Ändert er sich, fallen die Runden-Bestwerte des alten Satzes weg, die
Bahn-Bestwerte solcher Bahnen bleiben aber erhalten, die es noch gibt.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| Das Fenster bleibt beim Text „Die Greens werden vorbereitet…“ stehen. | Der Kurs lädt nicht. „Noch einmal“ wiederholt den Versuch. Läuft es weiter, prüfe die Web-Ressourcen deiner Installation. |
| „3D-Grafik ist nicht verfügbar.“ oder die Karte bleibt dunkel. | Der Browser liefert kein WebGL2 oder die Hardwarebeschleunigung ist aus. Aktiviere sie in den Browsereinstellungen und starte das Fenster neu. Ein 2D-Ersatz gibt es nicht. |
| „Der Spielstand kann in diesem Browser nicht gespeichert werden.“ | Der Browser blockiert den lokalen Speicher (privater Modus, Speicherberechtigung). Das Spiel läuft weiter, hält aber keine Stände. |
| „Musik ist nicht verfügbar.“ | Die Klänge konnten nicht geladen werden. Der Ton startet erst nach einem Klick oder Tastendruck; klicke einmal ins Fenster. |
| Das Spiel ruckelt. | Stelle die Grafik auf **Niedrig** oder lasse sie auf **Automatisch**. Automatisch fällt ohnehin auf *Niedrig*, wenn die Bildrate zu lange zu niedrig bleibt. |
| Die Fahne weht nicht, der Pokal ist flach. | Die Grafik steht auf **Niedrig**, die Bewegung ist reduziert oder der Browser liefert kein 3D (WebGL2). Auf *Mittel* oder *Hoch* wehen die Fahnen, und der Pokal dreht sich. |
| Der Ball bleibt an einer Bande hängen oder rollt unerwartet zurück. | Der Einlauf-Abschnitt endet bei einer Gabelung; die Vorschau zeigt nur bis zur ersten Bande und ein Stück Rückprall. |
| Nach dem Laden fliegt die Kamera lange über die Bahn. | Der Einflug dauert bis zu 6 Sekunden. Ein Klick, ein Tastendruck oder **Zum Ball** beendet ihn sofort. |
| Nichts passiert, obwohl du zielen willst. | Im Kameramodus lässt sich nicht schlagen. Mit **C** oder dem Knopf **Kamera** in den Zielmodus wechseln. |
| Eine alte Runde lässt sich nicht fortsetzen. | Ihr Kurssatz wurde durch den Wechsel von 18 auf 36 Bahnen abgelöst. Neue Runde starten. |

Wird der Tab minimiert oder in den Hintergrund geschoben, pausieren Simulation und Ton. Das
Pausenmenü bietet **Fortsetzen**, **Hilfe** und **Hauptmenü**; **Hauptmenü** lässt die Runde gespeichert
im Hintergrund liegen.

## Grenzen

- **Kein Mehrspieler über das Netz.** Ein bis vier Personen spielen an einem Gerät und ziehen
  abwechselnd. Es gibt keine Online-Runden und keine Rangliste.
- **Kein Server-Speicher.** Bestwerte und Spielstände gehören dem Browserprofil, in dem du spielst.
- **Kein 2D-Ersatz.** AuraGolf braucht WebGL2 und Hardwarebeschleunigung.
- **Fester Kurssatz.** Die 36 Bahnen sind fest eingebaut; es gibt keinen Kurs-Editor.
- **Blender ist Werkzeug, nicht Abhängigkeit.** Zur Laufzeit wird Blender nicht gebraucht.
- **Sterne nur für den Bestwert.** Die Sterne zählen den besten Wert einer Bahn, nicht den
  Verlauf einer Runde.
- **Lizenzhinweis.** Die sieben Musikstücke sind mit ElevenLabs erzeugt, und die meisten Klänge
  ebenfalls; die übrigen Klänge sind gemeinfreie (CC0) Aufnahmen. Die Credits im Spiel nennen jede
  Quelle und ihre Lizenz.
- **Messungen sind Maschinenwerte.** Die Ladezeiten und Bildraten in der technischen Doku stammen
  von einem Software-Renderer und sind kein Hardware-Nachweis.

## Verweise

- Technische Doku: [AuraGolf](../../minigolf.md) — Aufbau des Spielpakets, Physik, Wetter, Klang,
  Budgets und Prüfverfahren.
- Übersicht über alle Apps: [Kapitel 4](04-webui.md).
- Allgemeine Hilfe bei Installations- und Browserproblemen: [Kapitel 16](16-troubleshooting.md).
- Ebenfalls ein reines Browser-Spiel ohne Provider: [Aura Drift](33-aura-drift.md).

---

**Vorheriges Kapitel:** [Kapitel 42: Runenpfad](./42-runenpfad.md)
**Nächstes Kapitel:** [Kapitel 44: AuraPinball](./44-aurapinball.md)
