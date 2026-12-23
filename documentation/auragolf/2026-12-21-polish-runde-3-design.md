# AuraGolf: Polish-Runde 3 (Design)

Stand: 2026-12-21. Auftrag: Feinschliff und liebevolle Details für Look und Spielgefühl; Überarbeitungen
sind erlaubt, ebenso Tripo, Blender und ElevenLabs. Grundlage sind 65 Screenshots des Stands `61d1f0e4e`.

## Befund

1. Der Ball ist klein, matt und in der Spielerfarbe eingefärbt. Auf türkisem Filz verschwindet er.
2. Filz, Sand, Schnee und Fels sind glatte Farbflächen ohne Struktur. Aus der Nähe wirkt das wie Plastik.
3. Auf dem Wasser liegen schräge weiße Striche, die wie Regen oder ein Darstellungsfehler aussehen.
4. Es fehlt Kontakt zwischen Objekten und Boden (keine Umgebungsverdeckung) und der Miniatur-Eindruck.
5. Schläger, Fahne und Zielhilfe sind einfache Grundformen; die Fahne weht nicht.
6. Vor dem Loch gibt es keine Spannung: Der Ball fällt in normaler Geschwindigkeit, die Kamera bleibt fern.
7. Maskottchen stehen in der Sichtlinie zum Ball (Loch 7).
8. Ass-Feier, Ergebniskarte und Menüs sind funktional, aber schlicht.
9. Geräusche sind kurze Bibliotheksklänge, die Umgebung ist synthetisch. Drei Musikstücke haben eine
   ungeklärte Lizenz.

## Feste Grenzen

- **Physik bleibt bitgleich.** Keine Änderung an `minigolf-physics.js`, `minigolf-collision.js`,
  `minigolf-mechanics.js`, den Kurs-GLBs oder `manifest.json`. Zeitlupe skaliert nur das `dt`, das in
  `physics.step` geht; der feste Schritt von 1/120 s bleibt.
- `prefers-reduced-motion`: keine Zeitlupe, kein Zoom, kein Wackeln, keine wehende Fahne.
- Stufen: `low` bleibt ohne neue Pässe und ohne Detail-Shader. `medium` bekommt die Oberflächen, aber keine
  Umgebungsverdeckung. `high` bekommt alles. Der automatische Regler darf jederzeit umschalten.
- Keine Inhalte aus dem Internet zur Laufzeit. Bundle höchstens 6 MiB.
- `minigolf-scene.js` bleibt unter 1100 Zeilen. Neues kommt in eigene Module, die Szene ruft sie nur auf.
- Neue Texte in allen 16 Sprachen.

## Paket A: Oberflächen, Ball und Ausrüstung

| Punkt | Umsetzung |
| --- | --- |
| Detail-Shader | Neues Modul `minigolf-surface.js`. Ergänzt die Kit-Materialien nach Node-Namen um prozedurale Struktur in Weltkoordinaten: Filz mit Fasern und breiten Mähstreifen quer zur Bahn, Sand mit Riefen und Körnern, Metall gebürstet, Holz- und Steinbanden mit Maserung und hellerer Oberkante, Inselboden je Welt (Sand, Jungle-Erde, Regolith, Asche, Schnee mit Glitzern, Marsstaub). Nur Farbe, Rauheit und Normale, keine Verschiebung. Struktur blendet mit der Entfernung aus, damit nichts flimmert. |
| Golfball | Weißer, leicht glänzender Ball mit echten Dimples (Normalen auf einem Fibonacci-Gitter), farbigem Äquatorband und Punkt in der Spielerfarbe, feiner Lichtkante. Er muss in allen sechs Welten sofort zu sehen sein. |
| Schläger | Neues Modul `minigolf-gear.js`: Schlägerkopf mit Kante, Hals, Schaft und Griff, Akzent in der Spielerfarbe. |
| Fahne | Stoffwimpel mit echter Wellenbewegung aus dem Shader, Lochnummer auf dem Stoff, schlanke Stange. Die Fahne reagiert auf `kickFlag`. |
| Loch | Metallring mit Glanz, dunkler Becher mit Verlauf nach unten. |

## Paket B: Wasser, Licht und Bildwirkung

| Punkt | Umsetzung |
| --- | --- |
| Wasser | Die Strich-Muster entfallen. Neu: zwei gegenläufige Wellennormalen, weiches Kaustik-Netz im Flachen, Sonnenglitzer als kleine Punkte, sanfter Himmelsreflex, Schaumsaum mit unruhiger Kante. Eiswasser und Lava im selben Qualitätsniveau. |
| Umgebungsverdeckung | Halb aufgelöster Pass nur auf `high`, zeitlich stabil, kurz im Radius (Kontakt an Banden, Requisiten und Ball). |
| Miniatur-Effekt | Sanfte Unschärfe am oberen und unteren Bildrand in der Übersicht; in der Nahansicht fast null. Der Ball und das Loch bleiben immer scharf. |
| Licht je Welt | Temple, Frost und Volcano heller im Mittelbereich, klarer Hell-Dunkel-Abstand zwischen Bahn und Boden, Schatten farbig statt schwarz. |
| Fackeln und Feuer | Flammen in Temple und Volcano als bewegte, weiche Flammen statt fester Zapfen. |

## Paket C: Spielgefühl

| Punkt | Umsetzung |
| --- | --- |
| Zielhilfe | Leuchtendes Band mit laufenden Pfeilen statt Punkten; Farbe und Breite folgen der Kraft (grün, gelb, rot). Der Ring um den Ball ist fein und pulsiert leicht. |
| Schlag | Schläger holt je nach Kraft aus, kurzer Treffer-Moment (40 bis 70 ms), Ball wird kurz gestaucht, Filzfasern spritzen. |
| Rollen | Spur als weiches Band in Spielerfarbe, Breite nach Tempo. Bei hohem Tempo öffnet sich die Kamera leicht. |
| Bande | Aufprall mit Funken, Spänen oder Staub nach Material, kleiner Stoß in der Kamera ab hoher Geschwindigkeit. |
| Loch-Drama | Neues Modul `minigolf-drama.js`: Nähert sich der Ball langsam genug dem Loch, sinkt die Zeit weich auf etwa 35 % und die Kamera rückt heran. Endet nach dem Fallen oder dem Vorbeirollen. Höchstens 1,6 s echte Zeit, je Schlag einmal. |
| Einlochen | Ball kreist sichtbar in den Becher, Ring und Lichtsäule in Weltfarbe, Fahne schlägt aus. |
| Feiern | Ass: Zeitlupe, Goldregen, Raketen in Salven, große Schrift. Birdie und Par gestaffelt kleiner. |
| Maskottchen | Verblassen in der Sichtlinie zum Ball. Bei gutem Ergebnis hüpfen sie, bei einem Fehlschlag drehen sie sich weg. |

## Paket D: Oberfläche

| Punkt | Umsetzung |
| --- | --- |
| Hauptmenü | Weltkarten mit großem Bild aus dem Spiel, Farbverlauf, Fortschritt (Sterne, Bestwert) und ruhiger Bewegung beim Überfahren. „Noch kein Bestwert“ bricht nicht mehr um. |
| Bahnauswahl | Kacheln mit Bild der Bahn, Sterne, Bestwert, Weltfarbe. |
| Ergebniskarte | Ergebnis als große Marke, Sterne springen einzeln ein, Zahlen zählen hoch, Score-Symbole wie auf echten Karten (Kreis für Birdie, Quadrat für Bogey). Am Ende einer Runde: Pokal und Platzierung. |
| HUD | Weniger Kästen, einheitliche Glasflächen, Schlagzähler hüpft bei Änderung, Kraftanzeige mit Farbskala und Marken. |

## Paket E: Klang

Alle neuen Aufnahmen kommen aus ElevenLabs. Laufzeit-Schnittstelle: `audio.effect(type, options)`.

| Neu | Verwendung |
| --- | --- |
| `strike` (sanft, fest) | Schlag, nach Kraft gemischt |
| `cup.drop` | Ball fällt in den Becher |
| `impact.*` | Banden je Material |
| `roll.soft`, `roll.hard` | Rollen auf Filz und hartem Boden |
| `lava`, `ice` | Lava- und Eiswasser-Treffer |
| `crowd` (Typen `cheer`, `applause`, `aww`, `gasp`) | Reaktionen der Zuschauer |
| `firework` | Raketen bei Ass und Rundensieg |
| `slowmo` | Beginn des Loch-Dramas |
| `whoosh` | Kameraflug zum Ball |
| `flag` | Ball trifft die Fahne |
| Umgebung je Welt | Aufgenommene Schleifen statt reiner Synthese |
| Musik | Sieben neue Stücke (Menü und sechs Welten), dazu Sieges-Jingles je Welt |

Die drei Stücke mit ungeklärter Lizenz entfallen damit. Herkunft (Prompt, Generierungs-ID, Prüfsumme) steht in
`assets/minigolf/audio/`. Budgets: Effekte und Umgebung 2 MiB, Musik 6 MiB.

## Paket F: 3D-Modelle

Neue Tripo-Modelle über den vorhandenen Weg (`assets/minigolf/models/`): Pokal für die Siegerehrung sowie
sichtbar einfache Requisiten (Volcano-Ahorn, Moon-Rover und -Felsen, Temple-Totem und -Idol, Pirate-Kanone).
Der Fußabdruck wächst nie, die Bahnen bleiben also spielbar wie bisher. Pack höchstens 4 MiB.

## Prüfung

- `npm run test:minigolf` und die Go-Tests zu AuraGolf.
- Aufgezeichnete Routen unverändert.
- Screenshot-Vergleich alt gegen neu für alle sechs Welten, Menüs, Ass und `prefers-reduced-motion`.
- Bildrate und Zeichenaufrufe je Stufe gegen den Ausgangsstand.
