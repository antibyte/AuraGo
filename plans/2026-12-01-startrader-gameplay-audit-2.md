# StarTrader – Gameplay-Prüfung 2 (nach fünf Runden)

Stand: 2026-12-01, Code = origin/main 900fda385.
Methode: eigenes Anspielen im Dev-Harness (Seed ORION, Händler-Start, Normal, Deutsch: Kauf, Feilschen, Kurs,
Schnellreise, Sprung, Systemkarte, Landen, Verkauf, Cantina), drei Code-Lesungen (Flug/Kampf/Begegnungen,
Missionen/Fraktionen/Langzeit, erste Stunden/Bedienung) und Messläufe mit dem Soak-Bot (300 Spieltage,
3 Seeds × Händler/Schmuggler/Pirat, Normal + Leicht). **[bestätigt]** = im Code nachgelesen oder im Spiel/
Messlauf gesehen; ohne Vermerk = aus der Code-Lesung, plausibel, nicht einzeln nachgespielt.
Wichtig zu den Messläufen: der Soak-Bot ist ein schwacher, absichtlich leichtsinniger Spieler (1 von 7
Funkantworten falsch, keine Schnellreise, keine Versicherung, wenig Handel). Seine Kurven zeigen strukturelle
Lecks, nicht das Tempo eines guten Spielers. Ein guter Spieler hat im Anspielen das Startkapital in einer
Minute Echtzeit verdoppelt (Elektronik 215 → 450 cr, ein Sprung).

Pfade: `ui/js/desktop/apps/startrader/` wird weggelassen.

## Kurzfazit

Die ersten Minuten tragen jetzt (Hinweise, Sprungprompt, Ankunft, Gewinn ×2 nach einem Sprung). Die größten
Lücken liegen danach:
1. **Rückmeldung**: Erfolge sind unsichtbar – kein Handelsjournal, kein Gewinn pro Fahrt, Abschuss ohne
   sichtbare Prämie, Kampfstärke und Absichten des Gegners nicht lesbar, Ränge schalten nichts frei.
2. **Leerer Raum**: in sicheren Systemen passiert auf ~97 % der Fahrten nichts; Ereignisse (Seuche, Streik,
   Blockade) sind nur Nachrichten und Preisfaktoren, keine Aufträge.
3. **Laufbahnen und Langzeit**: nach dem Start unterscheiden sich Händler, Schmuggler, Kopfgeldjäger und Pirat
   nur im Startpaket; Missionslohn wächst nicht mit der Karriere; nach der Charter (25 Mio.) gibt es kein Ziel;
   große Rümpfe zahlen sich wegen der Markttiefe kaum aus.
4. **Kampf-Balance**: einige Waffen und die Tarnung sind ihr Geld nicht wert; tote KI-Pfade.

## A. Fehler und Ungereimtheiten (schnell zu beheben)

| # | Befund | Wo | Status |
|---|---|---|---|
| A1 | Deutscher Text „noch 73 T T" auf der Auftragstafel: `startrader.cantina.days_left` = „noch {days} T", der Wert bringt seine Einheit schon mit. Nur Deutsch betroffen. | `screens-cantina.js:311`, `assets/startrader/i18n/de/g2.json:12` | bestätigt im Spiel |
| A2 | Rettungstat wirkt diplomatisch nie: `ST.law.deed(world,'rescue',owner,null)` → `majorPair(state,a,null)` liefert null, der +1-Schub wird nie angewendet. | `sim-hails.js:392`, `law.js:811-816`, `diplomacy.js:612-639` | bestätigt |
| A3 | Polizei will gesuchte Kapitäne nie lebend fassen: `ionFirst = !!tgt.flags.wanted`, aber `flags.wanted` wird für den Spieler nie gesetzt (kein Spawner übergibt `wanted`). Polizeikämpfe sind immer tödlich. | `sim-ai-roles.js:195`, `sim.js:445` | bestätigt |
| A4 | Toter KI-Zweig: Marodeure legen Minen nur mit `hasMine`, kein NPC-Ausbau hat eine Mine. | `sim-ai.js:194-199`, `data-hulls.js:60` | |
| A5 | Beim Laden des Sprungantriebs verschwindet „SPRUNG [J] · Ziel"; das Landefeld zeigt dann den nächsten Körper: „LUORA: DER SPRUNGANTRIEB LÄDT." – liest sich wie eine Meldung von Planet Luora. Besser: „SPRUNG LÄDT · Xaoex". | `hud.js:761-784` (writeLand) | bestätigt im Spiel |
| A6 | Erster Schritt „Landen" öffnet den Schiff-Tab statt der Karte (`STEP_TAB.land = 'status'`); Tipp-Text „L startet, P Schnellreise, L landet" – L heißt im Hafen Start, im Flug Andocken. | `screens-hub.js:29`, `g1.json:181`, `input.js:9` | bestätigt |
| A7 | Cantina-Gerüchte: der erste Klick kostet schon 23 cr ohne Preisangabe; beide Gerüchte des Tages waren Piratenwarnungen; das Gespräch an der Bar endet mit „Funk beenden". | `screens-cantina.js:206-226` | bestätigt im Spiel |
| A8 | „Blockade"-Ereignis hebt nur Preise (×1,4/×1,25), Nachricht und Gerücht versprechen eine Blockade. | `events.js:15-16, 174` | |
| A9 | Speichern/Laden verschwinden im Flug und auf Schwer ohne Begründung. | `screens-menus.js:470-471`, `flow.js:130-132` | |
| A10 | Kaution steht nicht auf der Cantina-Karte; die Abbruch-Rückfragen nennen den Betrag nicht und widersprechen sich. | `screens-cantina.js`, `g2.json:29`, `g1.json:138` | |
| A11 | Schuldenfalle ohne Boden: ein Kapitän ohne Einnahmen zahlt ~1 % Zinsen pro Tag mit Zinseszins (Messlauf: 46 000 an Tag 30 → 606 000 an Tag 300); die Grenze 5 Mio. greift nie. | `player-services.js` loanRate, Zinsen `world.js` | bestätigt im Messlauf |
| A12 | Messlauf-Auffälligkeit (nicht geklärt): Schmuggler-Bot dockt und startet 1 051-mal in 70 Tagen ohne Sprung, 1 738 verweigerte Andockversuche. Kann ein Bot-Fehler sein oder eine Andock-Schleife bei einem abweisenden Hafen. | Soak-Messlauf `progress/logs` | offen |

## B. Rückmeldung und Lesbarkeit

| # | Befund | Wo | Vorschlag | Aufwand |
|---|---|---|---|---|
| B1 | Kein Handelsjournal: Verkäufe geben nur Ton und Sprechblase; das Logbuch kennt keinen Kauf/Verkauf; „Gewinn" im Schiff-Tab ist die Lebenssumme. | `screens-market.js:583-587`, `c.json:384-407` | Jeder Handel als Logbuchzeile (Ware, Menge, Preis, Gewinn ggü. Einkauf), Verkaufs-Toast mit Gewinn, „Letzte Fahrt"-Zeile (Gewinn seit dem letzten Abflug). | S–M |
| B2 | Abschuss ohne sichtbare Belohnung: die Prämie landet still in `player.claims`, der HUD sagt nur „Zerstört". | `sim-weapons-hit.js:379-381`, `hud.js:418-427`, `law.js:250-255` | Toast „Corsair zerstört, +2 800 cr Prämie (im Amt einlösen)"; beim Andocken „Prämien warten". | S |
| B3 | Gegner unlesbar: Zielanzeige ohne Absicht (greift an, flieht, plündert), ohne „kampfunfähig", ohne Bewaffnung; Stärkeverhältnis, Flucht- und Bluffchancen unsichtbar. | `hud.js:477-514`, `sim-weapons.js:81-95` | „Will:"-Zeile aus `ai.state`, Bedrohungszeile (ihre DPS gegen deine), DISABLED-Marke mit Timer und „Entern (B)" in Reichweite. | S |
| B4 | Feilschen ist ein Münzwurf: Chancen hängen von Gemüt und Laune ab, beides unsichtbar; eine „arglose" Händlerin war beim ersten Versuch beleidigt (+3 %). | `economy-trade.js:231-252` | Laune/Gemüt sichtbar machen oder Chancen als Wort („gute Chancen") am Knopf. | S |
| B5 | Schwierigkeit beschreibt nur den Tod; der Code ändert Schaden ×0,7/×1,25, Piratenzahl ×0,7/×1,3, Scans ×1,5, Schutz auf Leicht. | `sim-ai.js:12-14`, `sim-traffic.js:10`, `sim.js:276`, `f1.json:53-57` | Zwei Zeilen je Stufe, aus der PARAMS-Tabelle erzeugt; Normal als Empfehlung. | S |
| B6 | Hafen-Kopfzeile ohne Beschriftung (nackte Ruf-Zahl, „Tech 9", Sicherheitspunkte); Rumpf fehlt in der Fußzeile, keine Warnung beim Start mit beschädigtem Rumpf. | `screens-hub.js:224-270, 367-418` | „Ruf +12", „Sicherheit 3/5", Rumpfbalken neben Treibstoff, Rückfrage beim Start unter 50 %. | S |
| B7 | Systemkarte: Welten- und Hafenzeilen in der Seitenleiste sind nicht anklickbar; ein Hafen geht nur über das kleine Symbol, dann „Nav setzen", Esc, P (4–5 Schritte je Hafen). | `screens-map.js` (side rows), bestätigt im Spiel | Zeilen anklickbar, Knopf „Hinfliegen" (Nav + Schnellreise). | S |
| B8 | Markt: „Max"/„Alle" missverständlich, Mengenregler erlaubt `max(maxBuy, maxSell)`. | `screens-market.js:134-135, 494` | „Max kaufen"/„Alles verkaufen", Regler auf die aktive Seite begrenzen. | S |
| B9 | Werte im Werft/Ausrüster ohne Erklärung („Sprungweite", „ECM", „Punktverteidigung"). Viele Schriften unter 12 px, keine Schriftgrößen-Einstellung. | `a.json:223-258`, CSS | Ein Satz Erklärung je Wert (Hover + Hilfe); Textgrößen-Einstellung. | M |
| B10 | Begriffe schwanken: Auftrag/Mission, „Tafel" vs. „Entern (B)", Autopilot vs. Schnellreise. | `g1/g2/f1/f2.json` | Ein Glossar-Durchgang. | S |

## C. Leerer Raum und lebendige Galaxie

| # | Befund | Wo | Vorschlag | Aufwand |
|---|---|---|---|---|
| C1 | Sichere Systeme sind leer: Schnellreise-Begegnung 14 % bei Sicherheit 5 (45 % bei 0), davon ~1 % Pirat, ~2 % Notruf/Wrack je Fahrt; Notruf 6 %, Wrack 5 % je Besuch; der Asteroidengürtel ist nur Spawn-Fläche. | `sim-travel.js:79-110`, `sim-traffic.js:70, 420, 434`, `sim.js:191` | Orte im System: Trümmerfelder mit treibenden Frachtkapseln (`addPod`), Ionensturm (zieht Schild/Energie), Notruf/Wrack ~25 % je Besuch bei Sicherheit 4–5. | M |
| C2 | Preisentdeckung am Anfang: die Preiskarte zeigt nur den Heimathafen; Nachrichten-Tipps („Roboter in Quinaeara billig") erscheinen nicht auf der Karte; die Wirtschaftsansicht sagt nicht, was ein Typ billig verkauft. | `screens-map.js` Preise, `events.js` | Tipps aus Nachrichten/Gerüchten als „Gerücht"-Preis auf der Karte; Legende „Agrar: Getreide billig, Maschinen teuer". | S–M |
| C3 | Ereignisse erzeugen keine Aufträge: `missions-gen.js` liest `ST.events` nie; Seuche, Streik, Blockade bleiben Nachrichten. | `missions-gen.js:261, 284-296`, `events.js:145-165` | Versorgungsaufträge nach aktiven/kommenden Ereignissen gewichten, +25 % Lohn, Blockade-Ereignis → Blockadelauf ohne Krieg. | M |
| C4 | Gerüchte sind fast nur Piratenwarnungen, keine Handelstipps. | `screens-cantina.js`, Gerüchtetabelle | Gerüchte mit Preis-/Ereignistipps, die die Karte markieren. | S |
| C5 | NPC-Händler bewegen keine Märkte: Verkehr fliegt, Lager ändern sich nur durch den Spieler und die Rückkehr zum Gleichgewicht. | `economy.js:231-238, 500-505`, `sim-traffic.js` | Täglicher, geseedeter Warenfluss von Überschuss- zu Mangelhäfen. | M |
| C6 | Schnellreise-Piraten fordern immer, greifen nie direkt an; Kämpfe gibt es nur im Handflug. | `sim-travel.js:145` | 40 % greifen an. | S |
| C7 | Eine KI-Taktik für alle: keine Hilfe-Rufe der Piraten, keine Kapitulation bei wenig Rumpf, kein Nachsetzen mit Nachbrenner. | `sim-ai.js:154-200, 212, 253` | Rudel hilft, Kapitulation < 25 % Rumpf (Dialog existiert), Verfolger boosten. | M |
| C8 | Beutekapseln schwer einzusammeln (Radius+25, 90 s), meist unter Beschuss. | `sim-weapons-hit.js:259-279`, `sim.js:11` | Kurzer Kapsel-Sog (~300 u bei niedriger Geschwindigkeit). | S |

## D. Laufbahnen, Fortschritt, Langzeit

| # | Befund | Wo | Vorschlag | Aufwand |
|---|---|---|---|---|
| D1 | Laufbahnen nach dem Start gleich: `scenario` wird nur in `world.js`/`player.js` gelesen; Auftragstafel, Recht, Wirtschaft kennen sie nicht. | `missions-gen.js:520-523`, `player.js:15-20` | Gewichtstabelle je Laufbahn in `pickTemplate`; je Laufbahn eine eigene Auftragskette; Pirat: Lösegeld/Konvoi, Jäger: Steckbriefe. | S/M |
| D2 | Missionslohn wächst nicht: `rewardOf` kennt Gefahr, Eile, Ruf; Kurier 3 Sprünge ~3 240 Grund, max. ~12 000. | `missions-gen.js:432-450` | × (1 + 0,1 × Handelsrang-Index). | S |
| D3 | Ränge schalten nichts frei (nur Kreditgrenze/-zins, Kopfgeldbonus). | `player-services.js:63-80, 215`, `data-hulls.js:12-28` | `rankMin` je Rumpf (z. B. Leviathan Handelsrang 4, Warden Kampfrang 5), Rang-Aufstieg mit Toast + Logbuch. | S |
| D4 | Ruf bringt wenig (bis +40 % Lohn, −10 % Werft, −2 % Spanne). | `missions-gen.js:446`, `player-services.js:68`, `economy.js:165` | Stufen 25/60/85 mit je einer Freischaltung (Fraktionsausrüstung, Torpass-Rabatt, Fraktionsaufträge). | S/M |
| D5 | Charter-Balken misst nur Bargeld und fällt bei jedem Schiffskauf; keine Zwischenziele. | `screens-status.js:194-197` | Zweite Zeile Bargeld + Schiffswert, Meilensteine 1/5/15/25 Mio., „noch ~N Tage" aus dem Gewinn der letzten 30 Tage. | S |
| D6 | Nach der Charter kein Ziel: `flags.victory`, danach nichts. | `player-services.js:636-640` | Zweites Ziel (Vermögen 100 Mio. oder Charter einer Fraktionshauptstadt) auf der Ziele-Karte. | S/M |
| D7 | Große Rümpfe zahlen sich kaum aus: die Markttiefe begrenzt einen Lauf auf ~50 000 (Runde 3: Leviathan/Argosy 47–53k); Argosy 4,56 Mio., Bastion 9,39 Mio.; Lücke Leviathan → Argosy ×7. Messlauf: Mule/Packhorse ohne messbaren Handelsgewinn beim Bot. | Runde-3-Messung, `data-hulls.js` | Großraum-Aufträge für große Laderäume (Massengut, Kontrakte), Tiefe skaliert mit Bevölkerung/Hafengröße, Zwischenrumpf zwischen Leviathan und Argosy. | M |
| D8 | Kampfaufträge verschwinden für starke Schiffe: feste Drei-Rumpf-Pools, Gruppe nur im Band [0,5; maxRatio]. | `missions-data.js:137-142`, `missions-gen.js:84-85, 421-424` | Späte Pool-Rümpfe oder Verhältnis kappen statt Slot verwerfen. | M |
| D9 | Taten bewegen die Galaxie kaum: `DEED_CAP` 5 je Paar für die ganze Karriere. | `diplomacy.js:13-14, 627-639` | Kappe ~15; Kaperbrief/Kaperauftrag verschiebt die Front. | S/M |
| D10 | Schmuggelauftrag zahlt weniger als ein Kurier (kein LEGAL_PAY-Faktor), trägt Kaution und −8 Ruf. | `missions-gen.js:14`, `missions-data.js:58-62` | Faktor ~2 oder Schmuggelprämie. | S |
| D11 | Auftragsvielfalt: 11 Vorlagen, Kurier ~23 %, drei Ketten in 15 % der Tafeln; neue Aufträge alle 5 Tage, unsichtbar. | `missions-data.js`, `missions-gen.js:6, 611, 642` | 4–6 benannte Vorlagen; „Neue Aufträge in N Tagen". | M |
| D12 | Messlauf: Abflüsse überholen Einnahmen beim schwachen Bot – Kaution, Piratenzoll (bis 22 % der Einnahmen), Polizei-Aufgabe (~31 000 je Fall), Zinsen; Rettungskapsel setzt auf Sparrow zurück und lässt aktive Aufträge scheitern → Abwärtsspirale. Nettovermögen erreicht den Höhepunkt um Tag 60–120 und fällt in 6 von 9 Normal-Läufen. | `progress/out/final2` | Auffangnetz für Pleite (Zinsdeckel, Insolvenz-Option), Rettungskapsel lässt Aufträge mit Frist > 0 laufen, Versicherung beim ersten Schiffskauf anbieten. | M |

## E. Kampf-Balance

| # | Befund | Wo | Vorschlag | Aufwand |
|---|---|---|---|---|
| E1 | Flak 28 DPS, Reichweite 260, 7 000 cr gegen Pulslaser 27 DPS, 520, 900 cr; Railgun 37 DPS für 52 000 gegen Plasma 41 DPS für 24 000. | `data-equipment.js:27-29, 67-78` | Flak Reichweite 380, Splash 60, Preis 3 000; Railgun stärker oder 30 000. | S |
| E2 | Tarnung (240 000 cr) bricht einen laufenden Angriff nicht, der Getarnte kann nicht feuern. | `sim-services.js:9-22`, `sim-ai.js:65-68`, `sim-weapons.js:151-156, 389` | Angreifer verlieren das Ziel nach ~3 s; Schuss beendet die Tarnung. | S–M |
| E3 | Energie ist selten eine Entscheidung (Regeneration 0,2 × Max). | `ships.js:145` | Zwei Geschütze über der Regeneration. | S |

## F. Messdaten (Soak-Bot, 300 Tage)

- Händler Normal (3 Seeds): Netto Tag 30: 9,5k / 30,6k / 26,7k; Höhepunkt 50–107k um Tag 120–210; zwei von drei
  Läufen sterben (Tag 162, 219), einer endet mit 42k Schulden. Leicht: lebt, Netto 82k an Tag 300.
- Schmuggler Normal: alle drei sterben (Tag 64–108); Leicht lebt (34k).
- Pirat Normal: alle sterben bis Tag 41; Pirat Leicht: 65 Rettungen, keine Einnahmen, 606k Schulden.
- Einkommen: Aufträge 78–100 % in 8 von 12 Läufen; Handel dominiert nur im einzigen überlebenden Händlerlauf
  (83 %, 36 Routen, 17 Waren).
- Ränge: Handelsrang 1 frühestens Tag 71, sonst Tag 160–255; Charter bei keinem gemessenen Tempo erreichbar.
- Routen: Hunderte bis Tausende gewinnbringender Routen in zwei Sprüngen; wiederholter Verkauf drückt den Preis
  nur um ~10 %.
- Skripte und Rohdaten (temporärer Ordner, kann jederzeit bereinigt werden): `C:\Users\Andi\AppData\Local\Temp\claude\2d3bcda32946a1b3\bd00cad6-b1ed-4124-ac44-0f6f8da24ed5\scratchpad\progress\` (career.mjs, analyze.mjs, out/final2, out/control2).

## Vorschlag für Runden

1. **Runde „Rückmeldung"** (klein, größte Wirkung): A1–A7, A9, A10, B1–B3, B5–B8, D5, C6. Ein Durchgang über
   Hub, Markt, HUD, Cantina und Karte.
2. **Runde „Fortschritt und Laufbahnen"**: D1–D4, D6, D10, D11 (Teil), A11/D12 (Auffangnetz).
3. **Runde „Lebendige Galaxie"**: C1–C5, C7, C8, A8, D9.
4. **Runde „Kampf und Spätspiel"**: E1–E3, A3, A4, D7, D8, B4, B9, B10.
