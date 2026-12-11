# AuraGolf – Wetter und Tageszeit (Design)

Stand: 2026-12-10. Vom Nutzer am 2026-12-10 beauftragt; die zwei Entscheidungen aus dem Fragebogen vom 2026-12-10 sind unten festgehalten.

Ziel: Piratenbucht (`pirate`, Bahnen 1–6) und Dschungeltempel (`temple`, Bahnen 7–12) bekommen eine Wetter- und Tageszeitsimulation, die in den Einstellungen abschaltbar ist. Nasses Gras rollt kürzer, bei Regen bilden sich Pfützen, die den Ball bremsen. Alles wird pro Runde zufällig erzeugt und ist für alle Spieler einer Runde identisch.

Abgrenzung: Die Mondstation (`moon`, Bahnen 13–18) bleibt unverändert. Keine neuen 3D-Modelle, keine Audiodateien, keine Abhängigkeiten, keine getrennten Bestwerte je Wetter. Bestehende Schüsse bleiben bitgleich: die 18 aufgezeichneten Routen in `scripts/test-minigolf-courses.mjs` müssen unverändert durchlaufen.

## 1. Entscheidungen des Nutzers

- **Ballphysik:** nur Nässe und Pfützen beeinflussen den Ball. Wind ist rein optisch.
- **Rundenverlauf:** Wetter und Tageszeit wechseln pro Bahn, die Tageszeit schreitet fort. Zufall pro Runde, für alle Spieler gleich.

## 2. Feste Regeln

- Ein gemeinsamer Schalter „Wetter & Tageszeit“ in den Einstellungen, Standard an, sofort wirksam (auch mitten in der Runde). Ausgeschaltet sieht jede Bahn aus wie bisher und der Ball rollt wie bisher.
- Code, Kommentare und Doku sind englisch, die App-Sprache ist Deutsch (Du, echte Umlaute).
- Neue `minigolf.*`-Schlüssel stehen in allen 16 Locales direkt nach `minigolf.tutorial_skip`.
- Neue Module importieren nur `three`, `minigolf-shared.js` und einander; die reinen Teile deckt `scripts/test-minigolf-look.mjs` ab.
- Reduzierte Bewegung blendet Regen und Blitze aus; Pfützen und Bremswirkung bleiben.
- Physik ohne Wetter bleibt bitgleich: `applyRolling` rechnet dann exakt wie vorher, die Pfützenprüfung läuft in einer eigenen Wegwerf-Welt.

## 3. Wettermodell (`minigolf-weather.js`, rein)

- `WEATHER_WORLDS = ['pirate', 'temple']`, `WEATHER_KINDS = ['clear', 'cloudy', 'rain', 'storm']`, `MAX_PUDDLES = 24`.
- Der Runden-Seed (uint32) und die Ordnungszahl der Bahn (Anzahl Wetterbahnen vor ihr, `weatherOrdinal`) bestimmen alles: `weatherCondition(seed, ordinal)` liefert Art, Uhrzeit, Phase (`day|dawn|dusk|night`), Wind, Bewölkung, Nässe und die gewünschte Pfützenanzahl. Gleicher Seed und gleiche Bahn geben dasselbe Wetter, auch nach dem Fortsetzen.
- Die Art wechselt garantiert jede Bahn (`NEXT_KIND` ohne Wiederholung). Die erste Wetterbahn startet zwischen 6 und 10 Uhr, jede Bahn rückt die Uhr um 1,4–2,0 h vor, nachts (20–4 Uhr) um 2,6–3,2 h.
- Nässe: Sturm 1, Regen `round(intensität·20)/20` (Intensität 0,5–0,9), sonst 0. Gewünschte Pfützen: Sturm 7–10, Regen 3–6, sonst 0.
- `puddleLayout(course, condition)` liefert `{ specs, count }`: `count` ist die durch die Spurlänge gedeckelte Anzahl (`PUDDLE_SPAN`: Regen 5,5 m, Sturm 3,2 m Spur je Pfütze, mindestens 2), `specs` sind doppelt so viele Kandidaten. Sie liegen neben `path` und `corridors` innerhalb der Spur (`|Versatz| + r ≤ 0,8 m`), mit Abstand zu Abschlag (1,3 m + r), Loch (1,25 m + r) und zueinander (0,35 m), Radius 0,28–0,56 m. `puddleSpecs` gibt nur die Kandidaten zurück.
- `weatherLook(look, condition)` leitet den Look einer Welt aus Tageszeit und Bewölkung ab (Himmel, Nebel, Sonne/Mond, Fülllicht, Umgebung, Bloom, Farbkorrektur, Wasser). Die Sonnen- und Mondscheibe blendet am Hand-over (Sonnenhöhe −0,20) aus, die Nachtsterne entstehen prozedural im Dome-Shader (`nightStars`), damit `sky.stars === 0` für `pirate` und `temple` bleibt.
- `formatHour(hour, lang)` und `weatherLine(condition, puddles, tr)` liefern die Anzeige.

## 4. Physik (`minigolf-physics.js`)

- `rollDistance(speed, surface, wetness)`, `createPhysics(course, { weather })`, `setWeather({ wetness, puddles, count })`, `getPuddles()`.
- Nässe skaliert Rollwiderstand und -drift (`WET_BRAKE` 0,5; `WET_DRAG` 0,35). Eine Pfütze addiert `PUDDLE_BRAKE` 1,0 m/s² und `PUDDLE_DRAG` 2,2 1/s, am Rand linear über `PUDDLE_EDGE` 0,1 m.
- Die Sonde behält die ersten `count` Kandidaten, deren Mitte und acht Randpunkte (`PUDDLE_RING`) auf Gras oder Sand liegen, höchstens 2 cm Höhenunterschied und Normale ≥ 0,985 (`PUDDLE_FLATNESS`, `PUDDLE_MIN_NORMAL`). Sie läuft in einer eigenen Wegwerf-Welt mit einem Schritt, weil Rapier 0.21.0 vor dem ersten `world.step()` keine Strahlen beantwortet.
- Schussvorschau (`predict`) und die Meter-Anzeige der Stärke berücksichtigen Nässe und Pfützen; Stärke → Startgeschwindigkeit bleibt trocken.

Messwerte auf flachem Gras, Pfütze bei x = 3 m mit r = 0,5 m, Abschlag bei x = 0:

| Fall | Trocken | Nass (1,0) | Pfütze | Pfütze + nass |
|---|---|---|---|---|
| Power 0,35 | 9,80 m | – | 6,32 m | 4,61 m |
| Power 0,5 | 14,01 m | 10,07 m | 10,22 m | 7,38 m |
| Power 1,0 | 28,0 m | – | 23,94 m | 17,35 m |

Ein Putt mit Power 0,15 bleibt in der Pfütze liegen (x = 2,99 m), ein Ball aus der Pfützenmitte kommt mit Power 0,15 heraus (5,63 m), mit Power 0,05 noch nicht (3,39 m). Eine Pfütze neben der Linie verändert den Schuss nicht.

## 5. Szene

- `minigolf-weather-fx.js`: Regen als GPU-animierte `LineSegments` (bis 1600 Striche, Budget über die Stufe), Pfützen als ein `InstancedMesh` mit Shader für Umriss, Spiegelung und Tropfenringe.
- `minigolf-weather-scene.js`: der abgeleitete Look, die Umgebungskarten (LRU mit 4 Einträgen, Schlüssel `welt:seed:ordinal`), Sturmblitze (Exposure ×(1 + 0,55 · Blitz), nur bei Bewegung), `flagFly` und `windFlags` (Fahne dreht mit 2,5 rad/s in Windrichtung und flattert stärker) sowie die Freigabe der Pfützen.
- `minigolf-scene.js` ruft `setWeather(condition)`, `setPuddles(list)` und meldet `stats().weather`; `minigolf-sky.js`, `minigolf-water.js` und `minigolf-sealife.js` bekamen `setLook(next)`.

## 6. Spiel, Anzeige, Speicher

- `normalizeSettings()` kennt `weather` (Standard an); der `change`-Handler auf `[data-weather]` speichert und wendet sofort an.
- `createRound(courses, { seed })` legt den Seed in die Runde; `validateSave` akzeptiert ihn als optionalen Schlüssel (uint32), `cloneSave` übernimmt nur einen gültigen. Ein Spielstand ohne Seed bleibt gültig und bekommt beim Laden oder Fortsetzen einen zufälligen Seed, der sofort zurückgeschrieben wird.
- Die Plakette zeigt die Wetterzeile in einem eigenen Element `[data-plaque-weather]`, das Bahn-Banner wiederholt sie, die Karte zeichnet die Pfützen.

## 7. Tests und Verifikation

- `scripts/test-minigolf-look.mjs`: Wettermodell, Layout, abgeleiteter Look, `flagFly`/`windFlags` und `createSceneWeather` (Umgebungs-Cache, Blitze, Pfützen).
- `scripts/test-minigolf-physics.mjs`: Rollmodell, bitgleiche trockene Schüsse, Nässe, Pfützenbremse, Sonde, Vorschau.
- `scripts/test-minigolf-model.mjs`: Seed-Erzeugung, Speichern, Validieren, Klonen.
- `scripts/test-minigolf-ui.mjs`: die acht Wetterschlüssel in `en.json`.
- `TestDesktopMinigolfBrowser`: Wetter auf `pirate` und `temple`, keins auf `moon`, Schalter aus und wieder an ergibt dasselbe Wetter.
- Lösbarkeit: alle 12 Wetterbahnen mit den Seeds 11 und 222 bei Regen und Sturm (48 Läufe) bleiben lösbar.

## 8. Befunde aus der Verifikation

1. `minigolf-weather-fx.js` legte den Regen-Puffer mit `maxStreaks * 3` statt `* 6` Floats an; `createWeatherFx` warf damit beim Anlegen der Szene. Der neue Testabschnitt hat das gefunden.
2. Die Verdrängung im Umgebungs-Cache nutzte `Map.delete(key).dispose()`; `delete` gibt aber `true`/`false` zurück. Ab der fünften Wetterbedingung einer Sitzung wäre die Szene ausgestiegen.
3. Das Spiel übergab `count: specs.length` an die Physik und behielt damit bis zu doppelt so viele Pfützen wie das Layout vorsieht (gemessen: 11 statt 7). Seit der Korrektur `count: layout.count` gilt die geprüfte Anzahl.
4. `minigolf-scene.js` lag mit 1163 Zeilen über dem Budget von 1100 Zeilen; der Wetteranteil der Szene ist deshalb in `minigolf-weather-scene.js` ausgelagert.

## 9. Texte

`weather`, `weather_hint`, `group_weather`, `weather_clear`, `weather_cloudy`, `weather_rain`, `weather_storm`, `weather_puddles` – in allen 16 Locales direkt nach `minigolf.tutorial_skip`.
