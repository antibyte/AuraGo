# StarTrader – Gameplay-Prüfung (Lücken, Balance, Konsistenz)

Stand: 2026-11-30, Code = origin/main 96496daf5 (StarTrader unverändert seit der Playtest-Runde).
Methode: eigenes Anspielen im Dev-Harness (Seed ANDROMEDA, Händler-Start, Normal), Messungen über
`StarTraderApp.debug` im laufenden Spiel, dazu vier Code-Lesungen (Wirtschaft, Flug/Kampf, Recht/Missionen,
Bedienung). Jeder Punkt mit **[bestätigt]** wurde im Code nachgelesen oder im Spiel nachgemessen; Punkte ohne
Vermerk stammen aus der Code-Lesung und sind plausibel, aber nicht einzeln nachgespielt.

Pfade: `ui/js/desktop/apps/startrader/` wird weggelassen.

## A. Fehler, die man sofort spürt

| # | Befund | Wo | Status |
|---|---|---|---|
| A1 | **Sternkarte im Flug scheitert beim ersten M** („Die Karte ist nicht verfügbar"), sobald man im Hafen die Galaxiekarte benutzt hat. Der Hinweis nach dem Start sagt aber genau „Kurs mit M setzen". Ursache: `setMode()` setzt nur `dataDirty`, `resize()` rechnet danach mit den alten Galaxie-Daten im System-Modus (`data.system` ist undefined). | `map-view.js:512-514` (resize), `map-view.js:541-544`, `map-view-system.js:188`, aufgerufen aus `screens-map.js:939-941` | bestätigt, reproduziert mit Stack |
| A2 | **Kartenseite im Hafen: „Schließen", Esc und 1–3 funktionieren nicht.** Esc öffnet kein Pausenmenü, 1 wechselt nicht zum Markt, der Schließen-Knopf tut nichts. | `screens-map.js:125-128, 772-777, 883-895`, `flow.js:638-650, 759-762` | bestätigt im Spiel |
| A3 | **Preis-Auswahl bleibt offen und verdeckt die halbe Karte**, auch in der Systemansicht, in der die Preis-Ebene gar nicht aktiv ist. Schließt nur durch erneuten Klick auf „Preise". | `screens-map.js:343` (`pickerOpen && overlay`), `show()` setzt `pickerOpen` nicht zurück (nur `screens-map.js:416`) | bestätigt im Spiel |
| A4 | **Auftragsfristen aus der Luftlinie**: Frist = gerade Strecke in ~100er-Sprüngen, nicht die echte Route des eigenen Schiffs. Am ersten Brett (Vean) waren 4 von 6 Reiseaufträgen mit der Sparrow unschaffbar (z. B. 20 Sprünge ≈ 51 Tage bei 29 Tagen Frist; Passagier 15 Sprünge ≈ 39 Tage bei 16 Tagen). Die Karte zeigt weder Sprünge noch Reisezeit. | `missions-gen.js:87-95, 410-412` | bestätigt (gemessen mit `routes.plan`) |
| A5 | **Feilschen „besserer Preis" bewirkt nichts.** Die Spanne liegt an 228 von 244 Häfen der Galaxie exakt auf dem Boden von 2 %; ein Feilsch-Erfolg (−2 %) wird wieder auf 2 % geklemmt. Temperament und Laune sind im Preis unsichtbar; Beleidigung (+3 %) ist eine reine Strafe. | `economy.js:155, 229-232`, `data-species.js:14-19`, `economy.js:18` | bestätigt (gemessen) |
| A6 | **Eingeschränkte Waren: Markt und Polizei widersprechen sich.** Ab Ruf 40 kauft man sie offen am Tresen, in Demokratie/Monarchie/Theokratie/Militär/Kommune beschlagnahmt die Polizei sie und verhängt eine Strafe. Eine Genehmigung („permit") gibt es nicht. | `economy.js:97` vs. `law.js:33, 486` | bestätigt |
| A7 | **Kopfgelder verfallen 10× schneller als im Handbuch**: 2 % pro Tag (nach 10 ruhigen Tagen) statt 2 % alle 10 Tage. Ein Flüchtiger ist nach wenigen Tagen kein Flüchtiger mehr. | `law.js:595, 619-631`; Handbuch Z. 331 | bestätigt |
| A8 | Polizei-Hinweis an Flüchtige: „Regeln Sie das im Verwaltungsamt" – das Amt verweigert Flüchtigen aber jeden Kontakt (Sackgasse). | `dialogue-data.js:379, 389`, `law.js:285, 439` | |
| A9 | Kaperauftrag läuft nach Kriegsende weiter; jeder Abschuss ist dann ein echtes Verbrechen. | `missions.js:153-157, 356-363`, `law.js:644-648` | |
| A10 | Blockadeläufe können zu Häfen führen, die einen wegen Ruf ≤ −50 nicht landen lassen (unlösbar, Kaution weg). | `missions-gen.js:290-301`, `law.js:440` | |
| A11 | Laden eines Spielstands im Hafen verwirft ungespeicherte Käufe ohne Rückfrage. | `flow.js:208-224`, `screens-menus.js:143-147` | |

## B. Balance und Spielkurve

| # | Befund | Zahlen / Wo | Status |
|---|---|---|---|
| B1 | **Laderaum ist fast wertlos, Kapital ist alles.** Die Markttiefe (Vorrat, Sättigung 3·S+20, Elastizität) deckelt den Gewinn pro Flug. Bei unbegrenztem Kapital, 4 Systeme um den Start: Sparrow (10) 24 800 cr, Mule (28) 29 800, Packhorse (55) 32 100, Leviathan (130) 32 700, Argosy (220) 33 200 – die Argosy füllt nur 168 von 220 Plätzen. Hightech (Antimaterie ≈ 10 600 cr/Einheit, Vorrat ~22) schlägt jede Massenware. Folge: Frachter-Laufbahn (Leviathan 640k, Argosy 4,5 Mio) zahlt sich nie aus; ab ~100k cr ist das Einkommen flach, die 25-Mio-Charta sind ~800 gleichartige Flüge. | `economy.js:173-194`, `economy-trade.js:95` | bestätigt (gemessen) |
| B2 | **Frühe Phase: Handel lohnt kaum, Aufträge und Notrufe lohnen 20–400×.** Start 2 000 cr; bester Handel ab Starthafen +69 cr, bester im Startsystem +279 cr (Werkzeug, Wissen dafür hat man nicht), mit Nachbarsystem +550. Dagegen: Kurierauftrag 6–8k, Notruf-Klick 400–1 200 cr, Lieferauftrag 8 exotische Tiere: Einkauf 28 990, Belohnung 139 020 (≈ 110k Gewinn). Der „Händler"-Start ist damit faktisch ein Auftrags-Spiel. | `missions-gen.js:13` (LEGAL_PAY cargo_supply 2.6), `missions-gen.js:365-383`, `dialogue-vars.js:228` | bestätigt (gemessen) |
| B3 | **Notruf ist ein Klick, kein Einsatz**: „Zu Hilfe eilen" zahlt sofort, das gerettete Schiff fliegt davon; man muss nicht hinfliegen. | `dialogue-vars.js:226-238`, `sim-traffic.js:337-347` | bestätigt im Spiel (+480 cr, Ruf +4) |
| B4 | **Anfängerkampf ist aussichtslos**: Sparrow 80 Hülle + 40 Schild, 1 Pulslaser (27 DPS), Tempo 170 – Corsair 180 + 170 Schild, 2 Pulslaser + Rakete (54 DPS), Tempo 225. „Fliehen" im Funkdialog bedeutet: Angriff nach 3 s (man ist langsamer, Cruise ist durch Massensperre blockiert). | `data-hulls.js:32, 41, 50, 59`, `dialogue-data.js:43, 70` | bestätigt |
| B5 | Kredite: 0,4 %/Tag, Rahmen bis 2 Mio – Geld ist ab der Mitte kein Engpass mehr, nur noch Markttiefe und Zeit. | `player-services.js:435-439`, `world.js:155` | |
| B6 | Ränge (Handel, Kampf), Bekanntheit und Clan-Ruf schalten nichts frei (nur Handelsrang → Kreditrahmen). Krieg beeinflusst das Landen nicht (Design verspricht es). | `player.js:24-25, 269-287`, `law.js:421-447` | |
| B7 | Polizei-Bestechung im Funk gilt für jeden (auch Unbescholtene), ohne Abklingzeit; nur das Amt hält die Regeln ein. | `dialogue-data.js:80-86, 107` vs. `law.js:340-367` | |
| B8 | Versicherung + Rettungskapsel: Rumpf kommt zurück, alle Ausrüstung ist weg (bei der Argosy Millionen). | `world.js:332-369` | |

## C. Tempo und Konsistenz der Schnellreise

| # | Befund | Wo | Status |
|---|---|---|---|
| C1 | **Jeder Pirat im Sensorbereich (6 000) sperrt Schnellreise und Zeitraffer** – auch neutrale, die einen gar nicht beachten. Dann bleibt der 60-s-Flug pro 10 000 Einheiten. | `sim.js:784` (Alarm 0.3 ohne Haltungsprüfung), `sim.js:699` (Grenze 0.2), `sim-travel.js:39` | bestätigt |
| C2 | **Schnellreise-Piraten greifen sofort an**, ohne Forderung (zahlen/Ladung/Bluff), ohne Rufprüfung, ohne Stärkevergleich – im normalen Flug gilt all das. | `sim-travel.js:131-137` vs. `sim-ai-roles.js:364-388, 465` | bestätigt |
| C3 | Schnellreise-Polizei scannt bei jeder Begegnung (im Flug höchstens einmal pro Fraktion und Besuch); Kopfgeldjäger und Marine-Warnungen gibt es in der Schnellreise nicht; das Risiko hängt nicht von der Strecke ab. | `sim-travel.js:74-101, 139-141` | |
| C4 | P ist jetzt Schnellreise, Handbuch und Design sagen „Autopilot"; Schnellreise ist nirgends dokumentiert. Bei Ankunft muss man noch L drücken. | `flow-space-actions.js:165-182`, Handbuch Z. 187, 235 | |
| C5 | Begegnung unterbricht die Schnellreise mitten auf der Strecke (bei mir 4 800 E vor dem Ziel); danach muss man P erneut drücken, ohne Hinweis. | `sim-travel.js` | gesehen im Spiel |

## D. Rückmeldung und Information („Was kann ich hier tun?")

| # | Befund | Wo |
|---|---|---|
| D1 | **Kein Einstieg**: Neue Karriere landet ohne Ziel und ohne Hinweis im Markt. Kein „erste Schritte", das 25-Mio-Ziel steht nur in Hilfe und Amt. Start ohne Kurs bleibt unkommentiert; J sagt „keine Route" auch wenn ein Planet Ziel ist. | `flow.js:282-283`, `screens-hub.js:347-371`, `flow-space-actions.js:158-161` |
| D2 | **Preise nur vom aktuellen Hafen**: Marktkarten zeigen keinen Vergleich „anderswo gesehen"; den besten Verkaufsort zeigt der Markt nur mit Handelscomputer (11 000 cr), ohne das zu sagen. | `screens-market.js:295-299, 395` |
| D3 | Marktkarte zeigt den sauberen Preis; Steuer (bis 12 %), Hehlerware (×0,6) und Spezialitäten (+15–45 % in anderen Systemen) werden nicht ausgewiesen. Spezialitäten sind der stärkste Handelsvorteil und im Spiel wie im Handbuch unerklärt. | `economy-trade.js:28-34, 139`, `galaxy-attrs.js:303-324` |
| D4 | Ausgegraute Knöpfe ohne Grund: Kaufen/Verkaufen/Max/Feilschen/Treibstoff im Markt (Maus tut nichts, Tastatur zeigt einen Grund), Kredit, Bestechung, Charta (vier Bedingungen nirgends gelistet). | `screens-market.js:465-485`, `screens-admin.js:140, 575-582` |
| D5 | Gründe im Flug fehlen: „Cruise beendet." ohne Grund (Texte existieren), Sprungabbruch ohne Grund, keine Anzeige „sprungbereit", kein Sternendatum im HUD. | `sim-flight.js:15-20, 285-290`, `hud.js:704-708` |
| D6 | Meldung „Polizeiverstärkung ist unterwegs" erscheint für Gefechte 9 000 E entfernt, ohne Bezug. | `sim-traffic.js:536` (keine Entfernungsprüfung) |
| D7 | Seitenleiste der Systemkarte zeigt den Planetenradius, aber nicht Entfernung, Reisezeit oder gesehene Preise. „Navigationspunkt gesetzt" und darunter „Kein Kurs gesetzt" gleichzeitig. | `screens-map-side.js` |
| D8 | Kaputter Spielstand: „Weiter" verschwindet auf dem Titel ohne Erklärung. Gescheiterte Auftragsfristen ändern Ruf/Kaution still (nur Logbuch). Logbuch hat keine Einträge für Begegnungen. | `screens-title.js:58-66`, `missions.js:217-228` |

## E. Dokumentation hinkt hinterher

- Design: Hard = Iron Man ohne Kapsel (Code: Kapsel rettet), jedes Verbrechen braucht Zeugen (Code: 5 Arten nicht), Krieg verweigert Landen (fehlt).
- Handbuch: P/Schnellreise, Kopfgeld-Verfall, Spezialitäten, Embargo, gefälschte Papiere, Spanne „2–18 %" (real 2 %).

## Empfohlene Reihenfolge

1. **Fehler und Ehrlichkeit (klein, je wenige Zeilen):** A1, A2, A3, A5, A6, A7, A8; Fristen aus der echten Route (A4) und Sprünge/Reisezeit auf der Auftragskarte; Handbuch zu P.
2. **Die erste Stunde:** Startkarte „Erste Schritte" mit Ziel, Preisgedächtnis auf den Marktkarten („zuletzt gesehen in …"), Gründe an allen grauen Knöpfen, Hinweis beim Start ohne Kurs, Cruise/Sprung-Gründe im HUD.
3. **Balance:** Markttiefe mit Bevölkerung und Warenwert so skalieren, dass Laderaum zählt (B1); Auftragslohn an der Marktmarge statt am Grundpreis ausrichten (B2); Notruf als Flugziel (B3); Anfänger-Piraten schwächer und „Fliehen" als echte Flucht (B4); Schnellreise-Begegnungen über dieselben Regeln wie im Flug (C1–C3).
