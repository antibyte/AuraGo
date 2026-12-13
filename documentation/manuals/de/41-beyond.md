# Kapitel 41: Beyond — zwei KI-Experimente zum Zuschauen

Beyond ist eine App des Virtuellen Desktops mit zwei Experimenten, die du nur zusiehst. Im **Stuhkreis**
diskutieren vier aus den zwölf eingebauten AuraGo-Persönlichkeiten ein Thema miteinander. Im **Robinson** versucht
ein einzelner Agent, allein auf einer zufällig erzeugten Insel zu überleben. Beide Experimente laufen auf dem
AuraGo-Server; das Fenster zeigt nur, was passiert.

Du steuerst nichts. Du kannst zusehen, zoomen, lesen und bei Robinson die Schrittzahl des Laufs auffüllen. In die
Welt selbst eingreifen kannst du nicht: keine Befehle an den Agenten, kein Verschieben von Gegenständen, kein
Bauen einer Insel.

Beyond ist ab Werk eingeschaltet, braucht aber ein Modell. Ohne Modell, ohne Tagesbudget oder bei erreichtem
Tageslimit verweigert die Startseite jeden Start und nennt den Grund. Jedes Fenster führt höchstens einen Lauf;
wie viele Läufe gleichzeitig laufen dürfen, bestimmt `beyond.max_parallel_runs` (Voreinstellung 2).

## Öffnen und aktivieren

Öffne **Beyond** im Startmenü unter der Kategorie **AI**. Die Startseite zeigt das Logo, den Untertitel „Zwei
KI-Experimente zum Zuschauen.", zwei Karten mit **Öffnen** und darüber die Betriebsfakten: das verwendete
**Modell** und die **verbleibenden Aufrufe heute**.

Fehlt etwas, steht ein Banner über den Karten, und die Startknöpfe bleiben gesperrt:

| Banner | Ursache | Behebung |
| --- | --- | --- |
| Beyond ist in den Einstellungen ausgeschaltet. | `beyond.enabled: false` | `enabled: true` in der `config.yaml` |
| Es ist kein Modell konfiguriert. | weder Anbieter noch Modell | Modell wählen (Administrator) oder `beyond.model` setzen |
| Das Tagesbudget ist aufgebraucht. | das KI-Budget von AuraGo für die Kategorie `beyond` | Budget anheben oder bis zum nächsten Tag warten |
| Das Tageslimit für Aufrufe ist erreicht. | `beyond.max_calls_per_day` | Wert anheben oder bis zum nächsten Tag warten |

### Modell und Anbieter

Nur Administratoren sehen den Kasten **Modell**. Dort wählst du den Anbieter und trägst das Modell ein; die
Vorschlagsliste füllt sich aus den konfigurierten Providern. **Standardmodell** (leerer Anbieter) heißt: AuraGo
nimmt sein Hauptmodell. **Modell speichern** schreibt `beyond.provider` und `beyond.model` in die `config.yaml`
und gilt sofort. Das Modell gilt für beide Experimente.

Robinson braucht zusätzlich ein Modell, das Werkzeugaufrufe beherrscht. Sonst endet der Lauf sofort mit dem
Grund „Das gewählte Modell unterstützt keine Werkzeugaufrufe."

### Read-only-Desktop

Auf einem schreibgeschützten Desktop verweigert AuraGo jeden Start; die Startseite sagt das: „Der Desktop ist
schreibgeschützt: Starts sind gesperrt, Stoppen ist erlaubt." Ein laufender Lauf lässt sich weiterhin stoppen.

### Konfiguration

Der Block `beyond` steht in der `config.yaml`. Die Web-Oberfläche führt dafür keinen eigenen Bereich; die Werte
änderst du in der Datei, und sie gelten, sobald AuraGo die Konfiguration neu lädt — nach einem Neustart des
Servers sicher.

| Schlüssel | Erlaubte Werte | Bedeutung | Vorgabe |
| --- | --- | --- | --- |
| `enabled` | `true` / `false` | Schaltet beide Experimente ab; Starts werden verweigert | `true` |
| `provider` | bis 200 Zeichen, keine Steuerzeichen | Anbieter für beide Experimente; leer = AuraGo-Hauptmodell | `""` |
| `model` | bis 200 Zeichen, keine Steuerzeichen | Modell; leer = das Modell des Anbieters | `""` |
| `max_calls_per_day` | 0–100000 | Modellaufrufe pro Tag; 0 schaltet die KI ab | 3000 |
| `max_parallel_runs` | 1–4 | Läufe gleichzeitig; ein weiterer Start wird als „busy" abgelehnt | 2 |
| `stuhkreis.max_turns` | 4–60 | Beiträge einer Diskussion | 24 |
| `stuhkreis.turn_delay_ms` | 0–10000 | Pause zwischen zwei Beiträgen | 1500 |
| `robinson.max_steps` | 10–10000 | Schritte eines Überlebenslaufs | 2000 |
| `robinson.max_days` | 1–30 | Spieltage eines Überlebenslaufs | 7 |
| `robinson.seed` | beliebige 64-Bit-Zahl | feste Insel; 0 zieht für jeden Lauf eine neue | 0 |

Die Voreinstellungen stehen, bevor die YAML gelesen wird: ein ausdrückliches `0` oder `false` bleibt ein echter
Wert. Nichts wird geklemmt — eine Zahl außerhalb ihres Bereichs macht die Konfiguration ungültig, und Beyond
startet dann nichts mehr.

## Was du siehst und was du tust

| Beobachtung | Deine Bedienung |
| --- | --- |
| Stuhkreis | Beiträge lesen, Tempo ändern, Vorlesen ein- und ausschalten, den Lauf stoppen |
| Robinson | Karte zoomen und verschieben, Gedanken lesen, Tagebuch und Werkstatt lesen, Lagerstellen ansteuern, den Lauf stoppen |
| Beide | den Zähler von Beiträgen beziehungsweise Schritten ablesen, die verbleibenden Aufrufe des Tages prüfen |

Was nicht geht: Du kannst dem Modell keine Anweisung geben, dem Robinson nichts befehlen, keine Karte zeichnen,
keine Insel bauen und keine Figur auswählen. Die Welt reagiert ausschließlich auf das Modell. Dein einziger
Eingriff in einen Lauf ist das Stoppen — und bei Robinson das Auffüllen der Schritte.

## Stuhkreis

### Der Kreis

Beim Öffnen zieht AuraGo vier verschiedene Persönlichkeiten aus den zwölf eingebauten AuraGo-Persönlichkeiten
und zeigt sie mit ihren Bildern. **Neu mischen** zieht eine neue Besetzung. Eine gezogene Besetzung ist zehn
Minuten lang startbar und wird vom Start verbraucht.

### Das Thema

Es gibt zehn Themen in aufsteigenden Stufen: vom Alltag über zwischenmenschliche und gesellschaftliche Fragen
bis zu Technik, Philosophie, Tiefgründigkeit und Absurdität. Die Liste zeigt zu jedem Thema „Stufe N · Kategorie ·
Text". **Zufälliges Thema** wählt eines aus. Die Diskussion läuft in der Sprache der Oberfläche.

### Der Lauf

**Start** beginnt die Diskussion. Der aktive Sprecher ist im Stuhlkreis hervorgehoben, über dem Chat steht, wer
gerade nachdenkt („{name} denkt nach …"). Jeder Beitrag erscheint im Chat mit Namen, Stimmung und der Person, an
die er gerichtet ist („an {name}"). Die Beiträge werden Zeichen für Zeichen getippt; **Tempo** (1×, 2×, 4×)
stellt die Geschwindigkeit.

Die Reihenfolge ist fair: Jede Person spricht einmal pro Runde. Ist jemand gemeint, der noch an der Reihe ist,
spricht er als Nächstes; sonst der nächste freie Platz im Uhrzeigersinn.

Nach `stuhkreis.max_turns` Beiträgen zieht AuraGo eine der vier Personen und lässt sie die ganze Diskussion
zusammenfassen. Die Zusammenfassung steht als eigener Eintrag unter dem Chat und kostet einen zusätzlichen
Modellaufruf.

### Das Vorlesen

**Vorlesen** erscheint nur, wenn Phonon als Sprachausgabe eingestellt ist und die lokalen Stimmen für die Sprache
der Diskussion bereitstehen. Dann liest die App die Beiträge und die Zusammenfassung der Reihe nach mit der
passenden Stimme vor. Der Knopf lässt sich jederzeit umschalten, und der Browser merkt sich die Einstellung. Ist
die Sprachausgabe gerade nicht verfügbar, meldet die App „Vorlesen ist gerade nicht verfügbar." und stellt die
Wiedergabe ein.

Phonon spricht Deutsch, Englisch, Spanisch, Französisch und Portugiesisch. Der Text bleibt in jeder
Oberflächensprache stehen.

### Status und Ende

Am Ende der Werkzeugleiste steht der Zustand („Läuft", „Beendet", „Fehlgeschlagen", „Gestoppt") mit dem Grund,
daneben der Zähler „Züge: 12 von 24". Die Gründe der Beendigung:

| Grund | Was passiert ist |
| --- | --- |
| Die geplante Anzahl an Zügen ist erreicht. | Die Diskussion lief planmäßig zu Ende. |
| Von Dir gestoppt. | Du hast auf **Stopp** geklickt; das Protokoll bleibt. |
| Der Lauf wurde vom Server beendet. | Konfiguration, Read-only-Modus oder Server haben den Lauf beendet. |
| Der Modellanbieter hat einen Fehler gemeldet. | Der Anbieter hat die Anfrage abgelehnt. |

Endet die Diskussion an einem Fehler des Modells — falsche Form, abgeschnittene Antwort, kein verwertbarer Inhalt,
zurückgehaltener Prompt oder ein zu langer Prompt —, nennt die Statuszeile den genauen Grund; alle stehen in der
Fehlersuche am Ende des Kapitels. Fehlt ein Modell, ist das Budget leer oder das Tageslimit erreicht, nennt die
Startseite schon vorher den Grund.

Jeder Beitrag kostet genau einen Modellaufruf, die Zusammenfassung einen weiteren. Ein Beitrag darf einmal
wiederholt werden:

| Erste Antwort | zweiter Versuch |
| --- | --- |
| Form passt nicht | schlichtes JSON mit Erinnerung und der üblichen Erlaubnis |
| am Token-Limit abgeschnitten | größere Erlaubnis, wenn die Route Raum dafür hat |
| nichts Brauchbares darin | Erinnerung und größere Erlaubnis, wenn möglich |

## Robinson

### Der Lauf

Wähle oben die Persönlichkeit des Robinson (**Zufällig** ist die Voreinstellung) und drücke **Start**. Der Server
erzeugt die Insel, der Seed steht in der Werkzeugleiste und macht den Lauf wiederholbar: Setze ihn als
`robinson.seed`, um dieselbe Insel wiederzubekommen. **Neue Insel** startet einen weiteren Lauf.

### Die Insel

Die Insel ist ein Raster von 40 × 28 Feldern, das aus dem Seed erzeugt wird: Tiefwasser, Flachwasser, Sand,
Gras, Dschungel, Fels, Klippen, eine Süßwasserquelle und ein kleiner Berg. Die Höhen werden geglättet, bevor sie in
die Flächen geschnitten werden; die Küste folgt deshalb einer Kurve und nicht der Treppe der Kacheln. Der Berg
steht auf einer Seite der Insel — Nord, Ost oder West, aus dem Seed gezogen —; der Süden gehört dem Startstrand.
Alles auf der Insel ist vom Startstrand aus erreichbar. Was der Agent gräbt, bleibt als Loch auf der Karte
stehen. Tiefwasser und Klippen kann man nicht überqueren; Flachwasser, Dschungel, Fels und der Berg kosten
doppelte Zeit.

### Die Karte

Die Karte ist eine eigene Ansicht mit vier Knäufen unten rechts:

| Knopf | Wirkung |
| --- | --- |
| − | Verkleinern |
| 1× (der aktuelle Zoomwert) | die ganze Insel zeigen |
| + | Vergrößern |
| ◎ | auf Robinson zentrieren |

Das Mausrad zoomt um den Zeiger, Ziehen verschiebt die Insel, ein Doppelklick setzt die Ansicht zurück. Der Hinweis
unter der Karte nennt das: „Mausrad: Zoomen · Ziehen: Verschieben · Doppelklick: Ansicht zurücksetzen". Der Zoom
reicht von 1× bis 4×. Beim ersten Schritt springt die Karte auf die größte Stufe und stellt Robinson in die Mitte;
solange ein Zoom steht, folgt die Karte ihm, soweit die Grenzen des Verschiebs das erlauben. Zeigst du mit dem
Zeiger auf ein Objekt, eine Struktur, eine Dekoration, eine brennende Kachel oder einen Haifisch, nennt ein
Kästchen, was dort liegt. Über der Figur schwebt die Sprechblase mit dem letzten Gedanken — fünf Sekunden lang, auf
160 Zeichen gekürzt.

### Das HUD

Über der Karte steht die Leiste mit dem Zustand des Laufs:

| Feld | Inhalt |
| --- | --- |
| Tag und Uhr | Spieltag und Uhrzeit; ein Marker weist die Nacht (20:00 bis 06:00) aus |
| Tageszeit und Wasser | eine von sechs Tagesphasen (Morgendämmerung, Morgen, Mittag, Nachmittag, Abenddämmerung, Nacht) und die Tide (Ebbe, Mittelwasser, Flut) |
| Wetter | Klar, Bewölkt, Nebel, Regen, Sturm oder Hitzewelle, dazu der Wind von 0 bis 3 |
| Vorhersage | das Wetter des nächsten Zeitfensters, wenn es sich unterscheidet |
| Temperatur | die Lufttemperatur in °C und die Stufe des gefühlten Wetters |
| Bedingungen | was dem Agenten zusetzt, mit den Stunden, die es noch anhält (nass, betrunken, vergiftet, krank, erschöpft) |
| Hunger, Durst, Energie, Gesundheit | vier Balken von 0 bis 100 |
| Hand | die getragenen Gegenstände, sonst „leer" |
| Schritte | „Schritte: 312 / 2000" und der Knopf **Schritte auffüllen** |

### Tagebuch und Werkstatt

Rechts neben der Karte stehen **Tagebuch** und **Werkstatt** als zwei Reiter.

Das **Tagebuch** führt die Gedanken des Agenten und darunter in einem Satz, was er getan hat: „gräbt ein Loch bei
12,14", „macht Feuer", „nimmt eine Kokosnuss auf", „geht nach 9,20". Der Satz entsteht aus dem Werkzeug und seinen
Argumenten. Ein Schritt ohne Gedanken bekommt einen eigenen Eintrag, ein gescheiterter Schritt keine Aktionszeile —
nur den Grund im Log. Das Tagebuch behält die letzten 60 Einträge.

Die **Werkstatt** zeigt, was der Agent an dieser Stelle bauen kann: jedes Rezept mit der Zahl der Zutaten in
Reichweite gegenüber der benötigten Zahl, einem Häkchen bei „herstellbar", der Bauzeit, den Nährwerten und dem
Hinweis, was gerade fehlt („Kein Feuer in Reichweite", „Bauplatz belegt", „Trockener Boden nötig"). Die Zahl am
Reiter zählt die herstellbaren Rezepte. Baut der Agent eine Station, erscheint sie oben in der Werkstatt mit ihrer
Produktion; ein Klick darauf richtet die Karte auf die Station aus.

### Log, Werkzeuge und Legende

Darunter liegen drei eingeklappte Kästen, deren Titel aufklappen:

- **Log** — jede Aktion mit Werkzeug, Argumenten, Ergebnis, Dauer und dem, was die Welt in diesem Schritt getan hat.
  Reaktionen der Welt stehen dabei abgesetzt vom Handeln des Agenten.
- **Werkzeuge** — die 17 Werkzeuge, die dem Agenten zur Verfügung stehen, mit ihren Parametern.
- **Kartenlegende** — die neun Böden der Insel mit Farbe und Name, dazu die Orte mit ihren Koordinaten.

### Die Werkzeuge des Robinson

Der Agent kann nur diese Werkzeuge benutzen; die Werkzeuge von AuraGo selbst sind aus einem Experiment nicht
erreichbar.

| Werkzeug | Parameter | Wirkung | Zeit |
| --- | --- | --- | --- |
| `look` | `radius` | beschreibt die Umgebung | 2 min |
| `walk_to` | `x`, `y` | geht einen Weg entlang; scheitert, wenn das Ziel nicht erreichbar ist | 3 min pro Feld, 6 auf langsamem Grund |
| `pick_up` | `object_id` | nimmt etwas in die Hand (zwei passen, drei mit einem Korb) | 1 min |
| `drop` | `object_id` | legt Getragenes ab | 1 min |
| `carry_to` | `object_id`, `x`, `y` | holt etwas und bringt es an den Ort | Summe der Einzelschritte |
| `use` | `object_id`, `target_id` | feste Rezepte: Feuerzeug auf einen Holzstapel, Kokosnuss auf Stein, Stöcke und Wedel für einen Unterstand, Umschlag oder Verband auf den Agenten, Beil auf eine Palme | 5 min |
| `throw` | `object_id`, `x`, `y` | wirft bis zu sechs Felder weit; eine getroffene Palme lässt eine Kokosnuss fallen, ein getroffener Krebs wird betäubt | 2 min |
| `stack` | `object_id`, `target_id` | legt ein Objekt auf ein anderes in Reichweite; drei Stöcke ergeben einen Holzstapel, drei Steine einen Steinhaufen | 3 min |
| `dig` | `x`, `y` | gräbt mit dem Spaten: Wurzel, Wasser oder nichts; das Loch bleibt sichtbar, wirkt als Feuerschutz und sammelt Regenwasser | 20 min, Energie −8 |
| `forage` | `x`, `y` (optional) | erntet eine bereite Falle oder ein Beet; sonst durchsucht er den Landstrich (12 Stunden Sperre je Feld) und weitet den Blick vom Berg aus | 15 min, Energie −5 |
| `light_fire` | `target_id` | zündet einen Holzstapel mit dem Feuerzeug an | 5 min |
| `extinguish` | `x`, `y` | schlägt ein Feuer auf einem Feld in Reichweite aus; ein Palmwedel geht schneller | 15 min, 5 min mit Wedel |
| `craft` | `object_ids` | fertigt aus den genannten Gegenständen ein neues Ding | 5–30 min |
| `eat` | `object_id` | isst Essen in Reichweite, auch gekochte Gerichte und Rationen | 5 min |
| `drink` | `object_id` (optional) | trinkt aus Quelle, Sammelbehälter, Destille, Regenwasser, Muschel, offener Kokosnuss oder Rumbflasche | 5 min |
| `rest` | `minutes` | schläft 30 bis 480 Minuten; Unterstand und Hängematte verbessern die Erholung | — |
| `wait` | `minutes` | wartet 10 bis 120 Minuten | — |

Feuerzeug und Spaten sind immer dabei und lassen sich nicht ablegen. Drei misslungene Aufrufe hintereinander
beenden den Lauf mit dem Grund „Der Agent hat dreimal hintereinander einen Schritt versucht, der nicht möglich
war."; drei Antworten hintereinander ohne Werkzeugaufruf beenden ihn mit „Der Agent hat aufgegeben."

### Werte und Zeit

Hunger, Durst, Energie und Gesundheit stehen zwischen 0 und 100; ein neuer Lauf startet bei Hunger 60, Durst 60,
Energie 80 und Gesundheit 100. Pro Spielstunde fallen Hunger um 4, Durst um 6 und Energie um 5, solange der Agent
wach ist; Schlaf bringt 12 Energie zurück, in einem Unterstand mehr. Ist Hunger oder Durst 0, verliert er 3
Gesundheit pro Stunde; sind alle Werte über 40, gewinnt er 1 pro Stunde zurück. Der Lauf endet, wenn die Gesundheit
0 erreicht.

### Wetter, Tageszeit, Ebbe und Flut

Das Wetter wechselt alle drei Stunden und ist für jede Insel fest: Klar, Bewölkt, Nebel, Regen, Sturm oder
Hitzewelle, mit Wind von 0 bis 3 und einer Vorhersage für das nächste Zeitfenster. Regen, Sturm und das Waten im
Flachwasser machen den Agenten nass, wenn er nicht geschützt ist; ein Lagerfeuer, die Mittagssonne oder ein Stoff
trocknen ihn schneller.

Die Tageszeit läuft durch sechs Phasen (Morgendämmerung, Morgen, Mittag, Nachmittag, Abenddämmerung, Nacht), die
Tide am Strand durch drei Zustände (Ebbe, Mittelwasser, Flut) in einem Zyklus von zwölf Stunden. Sie wirkt auf das
Tempo im Flachwasser, auf das Sammeln am Strand und auf die Reichweite der Haie bei Ebbe. Die Sicht wird bei
Dunkelheit, Nebel und Sturm enger und wächst mit einer brennenden Fackel, einem Lagerfeuer oder von einem Berg
aus.

Das gefühlte Wetter (−5 bis +5) rechnet Lufttemperatur (Höchstwert um 14:00, Tiefstwert um 02:00), Wetter,
Mikroklima des Landstrichs, Windschutz durch Steinhaufen und Gelände, die Stufe des Unterstands, Lagerfeuer,
brennende Fackeln, Nässe und Rum zusammen.

| Stufe | Kälte: Energie / Gesundheit pro Stunde | Stufe | Hitze: Durst / Gesundheit pro Stunde |
| --- | --- | --- | --- |
| −1 | −2 / 0 | +1 | −1 / 0 |
| −2 | −3 / −2 | +2 | −2 / 0 |
| −3 | −4 / −4 | +3 | −4 / 0 |
| −4 | −5 / −6 | +4 | −6 / −3 |
| −5 | −6 / −9 | +5 | −9 / −6 |

Starke Stürme zehren an Unterständen, die nicht verstärkt sind, außerhalb des Dschungels.

### Essen, Gift und Reaktionen

Ein Teil des Essens ist giftig, und der Agent kann es nicht sehen: Ob ein Pilz, eine Beere oder eine Wurzel
giftig ist, steht fest durch den Seed der Insel und die Kennung des Objekts. Weder Karte noch Prompt noch
Momentaufnahme verraten es; der Agent erfährt es erst nach dem Essen.

| Essen | giftig | Wirkung |
| --- | --- | --- |
| Pilz | 40 % | `poisoned` für 3 Stunden: −8 Gesundheit und −10 Durst auf einmal, ein Erbrechen (−15 Hunger, −10 Durst) eine Stunde vor dem Ende |
| Beeren | 25 % | dasselbe |
| Wurzel | 10 % | dasselbe |
| Roher Fisch, roher Krebs | — | 25 % `sick` für 2 Stunden |
| Offene Kokosnuss | nie | — |

Jede Reaktion der Welt — nass werden, trocknen, Gift, Krankheit, Erbrechen, ein breitendes Feuer, eine Verbrennung,
ein Bauwerk, das niederbrannte, ein Blitzschlag — ist ein eigenes Ereignis und kommt beim Agenten an, bevor die
Fakten des Schritts selbst. Jede Art wird nur einmal pro Schritt gemeldet. Im Log steht sie als Satz, vom Handeln
des Agenten abgesetzt; im HUD stehen die Bedingungen mit den Stunden, die sie noch anhalten.

### Feuer und Waldbrand

Ein Lagerfeuer brennt acht Stunden und wärmt den Agenten, ist aber nicht harmlos: Alle zehn Minuten versucht ein
brennendes Lagerfeuer, Gras und Dschungel daneben anzuzünden — aber nur bei Wind 2 oder mehr und wenn es nicht
regnet. Eine brennende Kachel macht dasselbe mit ihren Nachbarn, Sand eingeschlossen, bei jedem Wetter. Die
Wahrscheinlichkeit liegt bei 10 % plus 8 % je Windstufe; Fels, Klippen, Wasser und die Quelle brennen nicht. Jeder
Würfel gehört zu einem Zehn-Minuten-Abschnitt und nicht zu einem Schritt: wer viele kurze Schritte macht, setzt die
Insel nicht öfter in Brand als einer mit langen Schritten.

| Was passiert | Folge |
| --- | --- |
| Eine Kachel brennt | Sie brennt 30 Minuten, vernichtet die Objekte darauf, die Palme, einen Unterstand, einen Holzstapel und einen Regenfänger — ein Lagerfeuer und ein Steinhaufen bleiben — und kostet den Agenten 10 Gesundheit je zehn Minuten, solange er darin steht |
| Es regnet | Kacheln brennen sechsmal so schnell und geben kein Feuer weiter; ein brennendes Lagerfeuer geht nach 30 Minuten Regen aus, behält aber den Brennstoff |
| Ein Sturm | ein Blitzschlag setzt gelegentlich eine Kachel in Brand (4 % je zehn Minuten) |
| Der Agent schlägt ein Feuer aus | `extinguish` auf einem Feld in Reichweite: 15 Minuten, 5 mit einem Palmwedel; ein Feld, das nicht brennt, antwortet mit „not_burning" |

Auf der Karte ist eine brennende Kachel ein `!`, der Prompt nennt die Anzahl brennender Kacheln und die nächste,
und das Fenster zeichnet die Flammen, ihren Schein in der Nacht und den Hinweis „Brennende Kachel". Das Feuer
breitet sich deterministisch aus: dieselbe Insel und dieselben Handlungen brennen auf dieselbe Weise.

### Wrack und Haie

Eine Seite der Insel trägt ein Schiffswrack im Wasser, mindestens acht Felder vom Startstrand entfernt. Im
Ladraum liegen Beil, Hammer, drei Bretter, zwei Nägel, ein Seil, ein Stoff und eine Flasche Rum; die Dinge liegen
auf dem Wrack und im Wasser darum, der Agent muss also schwimmen. Das Wasser in drei Feldern um das Wrack ist
das Wasser der Haie: Alle zehn Minuten, die der Agent dort verbringt, nimmt er 10 Gesundheit, und das Log nennt
den Biss. Auf der Karte ist das Wrack ein `w`; der Zeiger über dem Wasser, in dem eine Flosse schwimmt, sagt dir,
dass dort Haie sind. Die Fracht liegt genau in diesem Wasser — der Agent muss abwägen.

Der Agent weiß, dass Haie im Wasser jagen, aber nicht, wo. Die Regeln sagen es ihm, seine Karte zeigt das Wrack
und nie die Flossen, und auch das Umschauen zeigt sie nicht. Erst der Strand beim Wrack oder ein Biss verraten ihm
die Gefahr; der Biss steht im Log, und das Log kommt in den Prompt des nächsten Schritts.

Das Beil des Wracks fällt eine Palme: Sie lässt drei Wedel und eine Kokosnuss zurück. Der Rum wird getrunken, nicht
gegessen: Er stillt 15 Durst und macht den Agenten zwei Stunden betrunken — ein Schlaf bringt danach die
anderthalbfache Energie, und der Kater kostet 1 Gesundheit pro Stunde. Der Verband wird aus dem Stoff des Wracks
gefertigt und stellt 10 Gesundheit her, wenn er benutzt wird.

### Die Hütte

Die Hütte ist der zweite Unterstand der Insel: vier Pfosten und ein Dach aus Brettern. Der Agent baut sie aus dem
Wrack — drei Bretter, zwei Nägel und ein Seil, mit dem Hammer in der Hand — oder aus der Insel: ein aus
Treibholz gesägtes Brett und ein aus drei Lianen gedrehtes Seil ersetzen die Teile des Wracks, die Nägel kommen
weiterhin von dort. Die Hütte steht auf dem Feld des Agenten. Ein Feuer, das innerhalb von zwei Feldern
entzündet wird, brennt sie nieder — aber nur bei Wind 3 oder mehr.

### Der Tod

Ist die Gesundheit weg, stirbt der Agent: Die Karte zeigt den Sturz und dann seine Leiche mit dem Blut darum, und
das Log nennt die Ursache in einem Satz. Die Leiche gehört zur Ursache — wer von Haien gefressen wurde, liegt
anders als wer verbrannte. Der Lauf endet mit dem Grund „Der Agent ist gestorben.", und die Insel behält die
Leiche.

| Ursache | Was ihm die letzte Gesundheit genommen hat |
| --- | --- |
| `sharks` | das Wasser des Wracks: 10 Gesundheit je zehn Minuten dort |
| `fire` | ein brennendes Feld: 10 Gesundheit je zehn Minuten, solange er darin steht |
| `poison` | das Gift eines Pilzes, einer Beere oder einer Wurzel: 8 Gesundheit auf einmal |
| `hunger` | Hunger bei 0: 3 Gesundheit pro Stunde |
| `thirst` | Durst bei 0: 3 Gesundheit pro Stunde |
| `cold` | die Kälte ab Stufe −2: 2 bis 9 Gesundheit pro Stunde |
| `heat` | die Hitze ab Stufe +4: 3 bis 6 Gesundheit pro Stunde |
| `rum` | der Kater des Rums: 1 Gesundheit pro Stunde |

Die Ursache, die ihm zuletzt Gesundheit genommen hat, ist die Todesursache. Nehmen mehrere Ursachen im selben
Schritt Gesundheit, kommen zuerst die Werte (Durst vor Hunger), dann der Rum, dann die Kälte und die Hitze. Ein
toter Agent bleibt tot: Die Gesundheit erholt sich bei 0 nicht, nichts heilt ihn danach.

### Die Schritte auffüllen

Die Schritte des Laufs stehen im HUD. Ist das Budget aufgebraucht, endet der Lauf mit dem Grund „Die geplante
Anzahl an Schritten ist erreicht." — und behält Insel und Protokoll. Der Knopf **Schritte auffüllen** holt beim
Server 500 weitere Schritte; der Lauf geht dort weiter, wo er aufgehört hat. Der Server nimmt pro Anfrage bis zu
5000 Schritte an.

Jeder Schritt kostet genau einen Modellaufruf. Der Agent bekommt den vollständigen Persönlichkeitstext, die Karte,
die bekannten Objekte, seine Werte und die letzten Log-Einträge, und antwortet mit einem Gedanken und höchstens einem
Werkzeugaufruf. Weitere Aufrufe in einer vollständigen Antwort werden ignoriert und gemeldet.

Ein Versuch hat zwei Minuten Zeit. Ein Timeout, ein vorübergehender Ausfall des Anbieters oder eine Drosselung kann
denselben Schritt einmal wiederholen. Liefert der Anbieter eine Wartezeit mit, wartet Robinson so lange und endet
den Lauf, wenn die Wartezeit zwei Minuten überschreitet. KI-Budget und Tageslimit gelten auch für den Versuch. Nur
eine erfolgreiche Antwort bewegt die Insel weiter.

## Kosten und Modellwahl

Welches Modell die Experimente benutzen, entscheidest du in der `config.yaml` (`beyond.provider`,
`beyond.model`) oder — als Administrator — auf der Startseite. Ist der Anbieter leer, nimmt AuraGo sein
Hauptmodell; kann die gewählte Route den Anbieter nicht bedienen, weicht AuraGo auf die Hauptroute aus.

Der Platz für eine Antwort ist knapp, damit ein Lauf nicht das Budget frisst:

| Experiment | Platz für die Antwort | Temperatur |
| --- | --- | --- |
| Stuhkreis | 1200 Token je Beitrag | 0,85 |
| Robinson | 600 Token je Schritt | 0,7 |

Modelle, die selbst denken, brauchen davon mehr: Ihr Reasoning teilt sich den Platz mit der Antwort, und solche
Routen starten bei 8192 Token. Der Wiederholungsversuch verdoppelt den Platz, sofern die Route ihn hergibt. Das
Ausgabelimit und der Kontext des Modells können den Platz wieder verringern. Das Betriebslog vermerkt in der
Zeile `[Beyond] model call` den gefitten Platz und die genutzten Reasoning-Token.

Zwei Grenzen begrenzen die Kosten:

- Das **KI-Budget** von AuraGo zählt jeden Beitrag, jeden Schritt und jeden Wiederholungsversuch unter der
  Kategorie `beyond`.
- Das **Tageslimit** `max_calls_per_day` zählt dieselben Aufrufe. Die Startseite zeigt, wie viele Aufrufe heute
  noch frei sind; der Zähler steht in der Datei `beyond/usage.json` im Datenverzeichnis. Ist sie nicht lesbar, gilt
  der Tag als blockiert.

Hinzu kommen die Grenzen des Laufs: Der Server beendet einen Lauf spätestens nach 45 Minuten, einen Robinson-Lauf
mit aufgefüllten Schritten spätestens nach 4 Stunden. Höchstens zwei Modellaufrufe laufen gleichzeitig. Sind
`max_parallel_runs` Läufe aktiv, wird ein weiterer Start abgelehnt.

## Rechte, Betrieb und Datenhaltung

- **Modell wählen** dürfen nur Administratoren; der Kasten **Modell** erscheint nur bei ihnen.
- **Starten** verlangt Schreibrechte auf dem Desktop. Ein schreibgeschützter Desktop verweigert Starts, erlaubt
  aber das Stoppen.
- **Läufe liegen nur im Arbeitsspeicher** des Servers. Ein Neustart von AuraGo nimmt sie mit; es gibt in dieser
  Version keine Speicherung von Läufen oder Protokollen. Der Server behält höchstens 21 Läufe und räumt beendete
  nach 30 Minuten weg.
- **Schließen des Fensters beendet den Lauf**, damit keine Kosten auf unbeaufsichtigten Runs entstehen. Auch ein
  Wechsel zur anderen Ansicht beendet das laufende Experiment.
- Der Zähler der Tagesaufrufe ist die einzige Datei, die Beyond anlegt.

## Datenschutz und Sicherheit

- **Modell- und Inseltexte sind nicht vertrauenswürdig.** Sie werden als externe Daten gekennzeichnet, vor dem
  Senden geprüft und ausschließlich als Text dargestellt — niemals als HTML, niemals als Befehl.
- **Fehlermeldungen sind fest.** Sie richten sich nach HTTP-Status und Fehlercode; die Meldung des Servers, der
  Prompt und der Modelltext gelangen nie in eine Fehlermeldung.
- **Der Sicherheitsscan kann einen Prompt zurückhalten.** Dann endet die Diskussion mit dem Grund „Der Text wurde
  von der Sicherheitsprüfung zurückgehalten." — meist, weil ein Persönlichkeitstext aus `prompts/personalities/`
  auffällig ist.
- **Die Werkzeuge des Agenten bleiben in seiner Welt.** Ein Aufruf aus einem Experiment erreicht nie die Werkzeuge
  von AuraGo.
- **Keine Personalien.** Der Cast besteht aus den zwölf eingebauten AuraGo-Persönlichkeiten; eigene Persönlichkeiten
  kann Beyond in dieser Version nicht verwenden.

## Fehlersuche

| Symptom | Abhilfe |
| --- | --- |
| Die Startknöpfe bleiben gesperrt, ein Banner nennt den Grund | `beyond.enabled`, `max_calls_per_day`, die Modellroute und das Budget prüfen |
| Ein Start wird abgelehnt, weil so viele Läufe laufen wie erlaubt | einen Lauf beenden oder `max_parallel_runs` erhöhen |
| Robinson endet sofort mit „Das gewählte Modell unterstützt keine Werkzeugaufrufe." | ein Modell mit Werkzeugaufrufen wählen |
| Robinson endet mit einem Anbieterfehler | im Serverlog die Zeile `[Beyond] model call` ansehen: `provider_category` und `provider_http_status` verraten die Art des Fehlers; das Providerkonto prüfen oder ein anderes Modell wählen |
| Die Diskussion endet mit „Das Modell hat auch im zweiten Versuch nicht in der geforderten Form geantwortet." | ein anderes Modell wählen |
| Das Experiment endet mit „Die Antwort des Modells wurde am Token-Limit abgeschnitten." | gefitten Platz und genutzte Reasoning-Token im Log prüfen; ein Modell mit geringerem Reasoning-Bedarf lässt mehr Platz |
| Die Diskussion endet mit „Das Modell hat keine verwertbare Antwort geliefert." | ein anderes Modell wählen |
| Die Diskussion endet mit „Der Text wurde von der Sicherheitsprüfung zurückgehalten." | die Persönlichkeitstexte in `prompts/personalities/` prüfen |
| Die Diskussion endet mit „Die Eingabe ist zu lang für das Modell." | ein Modell mit größerem Kontextfenster wählen |
| Robinson endet mit „Der Agent hat dreimal hintereinander einen Schritt versucht, der nicht möglich war." | neu starten; es wird eine neue Insel gezogen |
| Nach dem Start erscheint keine Insel | neu starten; es wird ein neuer Seed gezogen |
| Robinson endet mit „Die maximale Anzahl an Tagen ist erreicht." | `robinson.max_days` erhöhen oder den Lauf neu starten |
| Robinson endet mit „Der Agent hat aufgegeben." | ein anderes Modell wählen |
| Nichts bewegt sich, alles erscheint auf einmal | die Animationseinstellung des Systems einschalten |
| **Vorlesen** fehlt | in der Web-Oberfläche unter **Sprachausgabe** den Anbieter Phonon wählen; die Stimmen für die Sprache installieren |

## Grenzen

Beyond ist ein Zuschauerstück, kein Spiel: Du kannst die Experimente beobachten, aber nicht in sie eingreifen. Der
Stuhkreis diskutiert nur die zehn festen Themen, der Robinson kennt nur seine siebzehn Weltwerkzeuge. Beide
Experimente hängen an der Qualität des gewählten Modells — ein schwaches Modell antwortet zu kurz, schneidet ab
oder gibt gar keine verwertbare Antwort.

Was es in dieser Version nicht gibt: gespeicherte Läufe, eigene Inseln, eigene Persönlichkeiten für die
Experimente, mehrere Beobachter an einem Lauf und ein Zurückspulen. Robinson ist zudem an ein Modell mit
Werkzeugaufrufen gebunden; das Vorlesen gibt es nur mit Phonon und nur in fünf Sprachen.

Der technische Leitfaden ist [Beyond](../../beyond.md).

## Verweise

- [Kapitel 4](04-webui.md) — der Virtuelle Desktop und die Apps darin
- [Kapitel 7](07-configuration.md) — die `config.yaml` und ihre Pflege
- [Kapitel 10](10-personality.md) — die zwölf AuraGo-Persönlichkeiten und ihre Texte
- [Kapitel 14](14-security.md) — Read-only-Modus, Rechte und der Sicherheitsscan
- [Kapitel 16](16-troubleshooting.md) — die allgemeine Fehlersuche
- [Beyond (Deep Dive)](../../beyond.md) — technische Hintergründe: Werkzeuge, Rezepte, Wetter, Feuer und Kosten
- [Phonon (Deep Dive)](../../phonon.md) — die lokale Sprachausgabe hinter dem Vorlesen

---

**Vorheriges Kapitel:** [Kapitel 40: SystemGuard](./40-systemguard.md)
**Nächstes Kapitel:** [Kapitel 42: Runenpfad](./42-runenpfad.md)
