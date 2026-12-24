# Kapitel 49: HomeDash — Dashboards für Geräte und Sensoren

HomeDash ist eine App im Virtual Desktop. Sie macht aus einem Dokument ein Dashboard: Seiten mit Kacheln, die Sensoren, Schalter und Systemwerte anzeigen — und steuern, wenn die Quelle Befehle annimmt. Das Dokument liegt auf dem Server, nicht im Browser. Zwei Fenster, zwei Browser und ein Tablet zeigen dieselbe Seite, und alle Werte kommen live vom Server.

HomeDash läuft vollständig im Browser. Es braucht keine zusätzliche Hardware, keinen eigenen Port und kein Docker-Container. Zwei Bedingungen müssen aber stimmen: HomeDash selbst muss eingeschaltet sein, und der Virtual Desktop muss laufen. Als Datenquelle dienen Home Assistant und der Server selbst.

## Öffnen und aktivieren

HomeDash gehört zum Virtual Desktop und hat keinen eigenen Schalter in der Web-Oberfläche. Die Schalter stehen in `config.yaml` unter dem Block `homedash`; die allgemeinen Regeln der Konfiguration stehen in [Kapitel 7](07-configuration.md).

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü unter **Kommunikation** findest du **HomeDash**. |
| 3 | Öffne die App. Die Startseite listet deine Dashboards. |

Die App erscheint im Startmenü nur, wenn `homedash.enabled` **und** `virtual_desktop.enabled` eingeschaltet sind. Ist HomeDash aus, antwortet die API mit dem Code `homedash_disabled`, und die App zeigt den Hinweis „HomeDash ist ausgeschaltet“.

### Administratorzugriff

HomeDash ist eine Administrator-App. Der Server verlangt für alle Anfragen an `/api/desktop/homedash/` den Scope `desktop:admin` — eine angemeldete Browser-Sitzung mit Administratorrechten genügt, ein API-Token muss den Scope tragen. Ist die Web-UI-Anmeldung deaktiviert, bleibt HomeDash nur lokal erreichbar.

### Zwei Read-only-Schalter

Es gibt zwei getrennte Schreibschutz-Stufen:

| Schalter | Wirkung |
| --- | --- |
| `homedash.readonly` | Blockiert **jeden** Gerätebefehl. Dashboards bleiben ansehen, bearbeiten und speichern. |
| `virtual_desktop.readonly` | Blockiert alle schreibenden Zugriffe der Desktop-Apps. HomeDash zeigt dann das Banner „Schreibgeschützter Desktop: Dashboards lassen sich ansehen, aber nicht ändern.“ und blendet Anlegen und Löschen aus. |

Ein einzelnes Widget kann zusätzlich gesperrt sein, wenn die Quelle das Kommando nicht erlaubt. Das Widget behält dann seine volle Stärke und bekommt ein Schloss-Symbol; die Statuszeile nennt den Grund.

## Die Startseite

Die Startseite trägt den Titel **Dashboards**. Ist noch nichts angelegt, steht dort „Erstelle Dein erstes Dashboard“ und drei Wege:

| Weg | Was entsteht |
| --- | --- |
| **Start-Dashboard erstellen** | Ein fertiges System-Dashboard mit CPU, Arbeitsspeicher, Festplatte, Netzwerk und Laufzeit dieses Servers. |
| **Leeres Dashboard** | Eine leere Seite. Der Designer öffnet sich sofort. |
| **Home-Assistant-Dashboard** | Eine Seite pro Raum mit allen Geräten, die HomeDash steuern kann. Dieser Weg erscheint nur, wenn Home Assistant als Quelle bereitsteht. |

Darunter steht **Importieren …**, um ein vorhandenes Dokument als Datei einzulesen. Sobald es Dashboards gibt, stehen dieselben Wege im Menü der Schaltfläche **Neues Dashboard**.

Die Liste zeigt je Dashboard eine Miniatur der ersten Seite in ihrem eigenen Theme, darunter den Namen, das Theme, den Zeitpunkt der letzten Änderung und — falls der Agent gespeichert hat — den Hinweis „vom Agenten gespeichert“. Über das Stecknadel-Symbol legst du ein Dashboard zusätzlich als Symbol auf den Desktop; das Papierkorb-Symbol löscht es nach einer Rückfrage.

Ist ein Dashboard geöffnet, wechselst du mit einem Klick auf seinen Namen in der Titelleiste zu einem anderen. Die Schaltfläche **Aussehen** daneben öffnet das Aussehen-Panel über der laufenden Seite, ohne den Bearbeitungsmodus.

## Quellen und Entitäten

Eine Entität ist ein Wert, den eine Quelle liefert. Jede trägt eine Id der Form `<Quelle>:<native Id>`, zum Beispiel `system:cpu` oder `ha:light.kueche`. Die Id steht im Dokument, im Filter der Geräteliste und in der Adresszeile der API.

In dieser Fassung sind genau zwei Quellen angebunden:

| Quelle | Id-Präfix | Was kommt von dort |
| --- | --- | --- |
| **System** | `system:` | Die Messwerte des Servers, an dem AuraGo läuft. |
| **Home Assistant** | `ha:` | Die Entitäten deiner Home-Assistant-Instanz. |

Die sechs System-Entitäten sind fest eingebaut:

| Entität | Anzeige | Einheit |
| --- | --- | --- |
| `system:cpu` | CPU | Prozent |
| `system:memory` | Arbeitsspeicher | Prozent |
| `system:disk` | Festplatte | Prozent |
| `system:net_rx` | Netzwerk empfangen | Mbit/s |
| `system:net_tx` | Netzwerk senden | Mbit/s |
| `system:uptime` | Laufzeit | — |

Die Namen der System-Entitäten werden in der Oberfläche übersetzt; das Dokument und die API behalten die englischen Namen. Für `system:uptime` gibt es keine Verlaufsdaten.

Die Konfiguration kennt zusätzlich die Schalter für zehn weitere Quellen — go2rtc, Fritz!Box, MQTT, Docker, Proxmox, 3D-Drucker, Uptime Kuma, AdGuard, TrueNAS und Bluetooth. **Diese Schalter haben in dieser Fassung keine Wirkung**, weil für diese Quellen kein Adapter existiert. Sie sind für spätere Fassungen reserviert; ein Dashboard kann sie deshalb auch nicht anzeigen.

### Geräte finden

Die Palette des Designers listet die Geräte über die API. Sie kennt vier Filter: **Alle Bereiche**, **Alle Arten**, **Alle Quellen** und ein Suchfeld. Der Bereich kommt aus der Home-Assistant-Entitätenregistrierung, die Art aus der Domäne des Geräts (`light`, `switch`, `sensor` …).

## Der Widget-Katalog

Der Katalog des Servers kennt 24 Widget-Typen mit zusammen 47 Varianten. Die Oberfläche dieser Fassung stellt **zehn** davon dar:

| Typ | Varianten | Was du siehst |
| --- | --- | --- |
| **switch** | pill, rocker, push, tile | Ein Schalter, ein Gerät mit An/Aus. |
| **light** | slider, fader, dial, tile | Eine Lampe mit Helligkeit, Farbtemperatur und Farbe. |
| **climate** | dial, stepper, scale | Heizung, Klimaanlage, Thermostat. |
| **temperature** | numeral, thermometer, comfort | Temperaturwert, optional mit Feuchte. |
| **sensor** | numeral, sparkline, icon | Ein beliebiger Messwert, optional mit Verlauf. |
| **gauge** | arc, needle, bar, tank | Ein Messwert als Anzeige mit Warn- und Alarmgrenze. |
| **select** | segmented, list | Ein Gerät mit Auswahloptionen. |
| **number** | stepper, slider | Ein Zahlwert, etwa ein Dimmer. |
| **action** | button | Eine Szene, ein Skript oder ein Knopf. |
| **entity** | tile | Ein beliebiges Gerät als Kachel. |

Die restlichen 14 Typen — darunter `binary`, `cover`, `fan`, `lock`, `media`, `chart`, `camera`, `status_list`, `battery`, `room`, `clock`, `heading`, `nav` und `weather` — sind im Katalog beschrieben, aber noch nicht gezeichnet. Eine Seite, die sie verwendet, zeigt an dieser Stelle den Hinweis „In dieser Version nicht verfügbar“.

## Raster und Layout

Jedes Widget liegt in einem Raster aus Zellen. Die Größe steht in Zellen, nicht in Pixeln.

| Größe | Wert |
| --- | --- |
| Spalten | 12 (groß), 8 (mittel), 4 (klein) |
| Zeilenhöhe | automatisch, oder fest von 48 bis 200 Pixeln |
| Abstand | 0 bis 32 Pixel |
| Automatische Zellgröße | 56 bis 180 Pixel |
| Seiten | höchstens 12 |
| Widgets je Seite | höchstens 120 |
| Widgets je Dashboard | höchstens 400 |
| Größe des Dokuments | höchstens 256 KiB |

Die drei Spaltenzahlen sind Breakpoints: die Werkzeugleiste nennt sie **Desktop · 12 Spalten**, **Tablet · 8 Spalten** und **Smartphone · 4 Spalten**. Ein Layout beschreibt die Positionen für „groß“, „mittel“ und „klein“. Für „mittel“ und „klein“ kannst du eine eigene Anordnung hinterlegen; fehlt sie, ordnet HomeDash die Widgets automatisch an.

Ob die Seite scrollt oder ihre Höhe an den Bildschirm anpasst, stellst du unter **Größe am Bildschirm** im Aussehen-Panel ein.

## Der Designer

Der Bearbeitungsmodus öffnet sich mit **Bearbeitungsmodus** im Fenstermenü oder mit Strg+E. Die Ansicht wechselt von der Seite zur Werkbank:

| Bereich | Inhalt |
| --- | --- |
| **Bearbeitungswerkzeuge** | Die Leiste oben: Undo, Redo, Zoom, Seitenwechsel, Speicherstatus. |
| **Widgets und Geräte** | Die Palette links mit zwei Reitern: **Geräte** und **Widgets**. |
| **Eigenschaften** | Der Inspektor rechts mit vier Reitern: **Aktionen**, **Daten**, **Aussehen**, **Optionen**. |
| **Aussehen …** | Ein eigenes Fenster mit Theme, Farben, Abständen, Raster, Eckenrundung und Hintergrund. |

Ein Widget legst du an, indem du es aus der Palette auf die Seite ziehst. Alternativ wählst du es in der Palette und drückst die Eingabetaste; **Strg+V** fügt kopierte Widgets ein.

Die Palette zeigt bei jedem Widget-Typ eine kleine Live-Vorschau. Im Reiter **Geräte** findest du die echten Entitäten deiner Quellen; ziehst du eine davon auf die Seite, legt HomeDash das passende Widget automatisch an — eine dimmbare Lampe wird zum Regler, ein Schalter zur Kachel.

### Auswählen und Bearbeiten

| Aktion | Wirkung |
| --- | --- |
| Klick | Wählt ein Widget aus. |
| Umschalt oder Strg/Cmd-Klick | Schaltet ein Widget zur Auswahl hinzu oder entfernt sie. |
| Ziehen mit gedrückter Maustaste | Markiert einen Bereich. |
| Escape | Hebt die Auswahl auf. |
| Ziehen an einem Rand | Verändert die Größe; die Kantengriffe stehen an den Kacheln. |

Im Inspektor stellst du je Widget ein: Titel, Symbol, Variante, Theme, Zahlenbereiche, Warn- und Alarmgrenze, Nachkommastellen, Verlaufszeitraum, Aktionen beim Tippen und beim Halten sowie eine Bestätigung für heikle Befehle.

### Tastenkürzel

| Tastenkürzel | Wirkung |
| --- | --- |
| Strg+Z | Rückgängig |
| Strg+Umschalt+Z, Strg+Y | Wiederholen |
| Strg+A | Alle Widgets der Seite auswählen |
| Strg+E | Bearbeitungsmodus ein und aus |
| Strg+Alt+Bild auf / Bild ab | Seite wechseln |
| Escape | Auswahl, dann Drawer, dann Bearbeitungsmodus beenden |
| Entf | Auswahl löschen |

### Speichern

Jede Änderung landet in einer Warteschlange und wird gebündelt gespeichert. Die Leiste oben zeigt den Zustand:

| Anzeige | Bedeutung |
| --- | --- |
| **Gespeichert** | Alles ist auf dem Server. |
| **Wird gespeichert …** | Der Speichervorgang läuft. |
| **Erneut versuchen** | Der Versuch ist fehlgeschlagen; die App probiert es selbst erneut. |
| **Anderswo geändert** | Ein anderes Fenster oder der Agent hat das Dashboard zwischendurch gespeichert. Ein Dialog bietet „their“ oder „mine“ an. |
| **Nicht gespeichert: schreibgeschützt** | Der Desktop ist schreibgeschützt oder HomeDash steht auf `readonly`. |

Ein geöffnetes Dashboard kann nur in einem Fenster bearbeitet werden. Versucht ein zweites Fenster dasselbe Dashboard zu öffnen, zeigt es den Hinweis „Wird in einem anderen Fenster bearbeitet“ und verlinkt dorthin.

## Das Aussehen

Das Aussehen-Panel arbeitet auf dem ganzen Dashboard, nicht auf einzelnen Widgets. Du öffnest es über **Aussehen** in der Titelleiste oder im Bearbeitungsmodus. Jede Änderung ist sofort zu sehen und wird automatisch gespeichert; öffnest du das Panel aus der Titelleiste, stellt **Zurücksetzen** das Aussehen wieder her, das du vorgefunden hast. Das Panel ist in vier Bereiche gegliedert:

| Bereich | Einstellung | Werte |
| --- | --- | --- |
| **Theme** | Stil der Oberfläche | acht Themes, siehe unten |
| **Farben** | Farbmodus | Automatisch, Hell, Dunkel, Desktop-Farben, Eigene |
| **Farben** | Akzent, Flächenton, Helligkeit | nur sichtbar bei „Eigene“ |
| **Fläche** | Hintergrund | Vom Theme, Einfarbig, Verlauf |
| **Fläche** | Eckenrundung | 0,5 bis 1,5 als Faktor auf den Grundwert |
| **Raster** | Abstände | Kompakt, Ausgewogen, Großzügig |
| **Raster** | Größe am Bildschirm | Scrollen, An Bildschirm anpassen |
| **Raster** | Zeilenhöhe | Automatisch, oder fest mit 48 bis 200 Pixeln |
| **Raster** | Lücken auf dieser Seite schließen | ein Schalter: die Widgets rücken in freie Flächen nach oben |

### Die acht Themes

| Theme | Charakter |
| --- | --- |
| **Glas** | Klare Glasflächen mit weichem Licht vor einem ruhigen Verlauf |
| **Polarlicht** | Dunkle Scheiben mit Lichtkante vor Nordlicht |
| **Minimal** | Papier und Tinte, feine Linien, keine Schatten |
| **Blaupause** | Technische Zeichnung auf blauem Film, Werte in Bleistiftgelb |
| **Taktil** | Gerätefront mit Drehknöpfen, Kippschaltern und Leuchtanzeigen |
| **Knete** | Runde, matte Formen in Pastell, jede Widget-Art in ihrer Farbe |
| **Instrument** | Cockpit-Anzeige mit Segmentziffern und leuchtenden Bögen |
| **Art déco** | Lack und Messing mit gestuften Ecken |

Jedes Theme bringt eigene Farben für hell und dunkel mit. **Automatisch** folgt dabei dem Desktop, **Hell** und **Dunkel** legen die Helligkeit fest. **Desktop-Farben** übernimmt Flächen und Akzent vom Desktop-Theme, **Eigene** berechnet eine Palette aus deinem Akzent und dem Flächenton. Wählst du bei **Desktop-Farben** ein anderes Theme, wechselt der Farbmodus auf **Automatisch**, damit du die Farben des Themes siehst.

Dashboards aus früheren Fassungen behalten ihren Farbmodus und sehen in den Farben unverändert aus.

Die Gestaltungsregeln der Themes stehen im [Deep Dive zum visuellen System](../../homedash-visual-system.md).

## Der Kiosk-Modus

HomeDash sieht einen Wandbetrieb vor: ein Tablet an der Wand zeigt ein Dashboard im Vollbild, ohne dass jemand am Rechner sitzt. Dafür gibt es einen eigenen Block `homedash.kiosk` mit Paarung, Geräte-Limit und Ablauf.

**In dieser Fassung ist der Kiosk-Modus noch nicht nutzbar.** Die Bausteine liegen im Server — der Speicher kennt Paarungscodes, Geräte und Tokens, die Befehlsprüfung kennt die erlaubte Menge eines Geräts, und jedes Dashboard trägt einen Kiosk-Block mit Startseite, Leerlauf-Abdunklung und Seitenrotation. Es gibt aber weder eine öffentliche Seite noch eine API-Route dafür, und die Dashboard-Datei enthält die Einstellungen nur als Vorgriff. Schalte `homedash.kiosk.enabled` nicht: es öffnet keine Seite.

## Home Assistant

HomeDash spricht Home Assistant über die Websocket-Schnittstelle an. Der Adapter liest Zustände und Entitätenregistrierung, und er schickt typisierte Dienstaufrufe für Befehle. Der Zugriff nutzt dieselbe Anbindung wie die übrige AuraGo-Integration:

1. Öffne **Konfiguration → Smart Home & Geräte → Home Assistant** und trage URL und Long-Lived Access Token ein; die Einrichtung steht in [Kapitel 8](08-integrations.md).
2. Lasse `homedash.sources.home_assistant.enabled` eingeschaltet.
3. Setze `homedash.sources.home_assistant.control` auf `true`, wenn HomeDash nicht nur anzeigen, sondern auch schalten und dimmen soll.

Liegt der Token nicht im Vault, oder ist die URL leer, startet die Quelle nicht. Eine nicht erreichbare oder unvollständig konfigurierte URL meldet die Quelle als „nicht erreichbar“ — die Oberfläche zeigt dann das Banner „Home Assistant ist nicht erreichbar“.

Verbindet sich die Websocket-Schnittstelle nicht, fällt HomeDash auf die REST-Schnittstelle zurück und fragt in Abständen von `poll_seconds` Sekunden ab. Das funktioniert nur, solange die Instanz REST-Anfragen beantwortet; danach versucht HomeDash es wieder mit der Websocket.

Sind in deiner Instanz Dienste gesperrt oder eine Nur-Lese-Integration aktiv, übernimmt HomeDash diese Regeln: Ein Gerät, dessen Dienst nicht erlaubt ist, verliert die entsprechende Fähigkeit und lässt sich nicht steuern. Das Widget bleibt sichtbar.

### Das Home-Assistant-Dashboard

Der Weg **Home-Assistant-Dashboard** legt automatisch eine Seite je Raum an. Auf jeder Seite stehen die Geräte, die Home Assistant meldet und die HomeDash steuern darf, in einer festen Reihenfolge: Licht, Schalter, Eingabeschalter, Szenen, Skripte, Knöpfe, Auswahlfelder und Zahlenwerte. Je Seite passen 24 Geräte hinein.

Findet Home Assistant kein Gerät, das sich steuern lässt, bleibt das Dashboard leer und die App meldet „Home Assistant hat kein Gerät, das dieses Dashboard steuern kann.“

## Live-Daten per SSE

HomeDash hält eine dauerhafte Verbindung zum Server — einen Server-Sent-Events-Strom. Der Browser sendet darin seine Wünsche, der Server schickt Änderungen.

| Rahmen | Inhalt |
| --- | --- |
| `hello` | Beginn des Stroms mit der Strom-Id, der Protokollversion und dem Limit für Entitäten je Strom. |
| `snapshot` | Der vollständige Zustand der angeforderten Entitäten, dazu der Zustand der Quellen. |
| `entity` | Neue Entitäten, die zur Katalogliste dazukamen. |
| `state` | Geänderte Werte. |
| `removed` | Entitäten, die es nicht mehr gibt. |
| `source` | Der Zustand einer Quelle: bereit, gestört oder nicht erreichbar. |
| `dashboard_changed` | Ein Dashboard wurde gespeichert. |
| `hb` | Der Herzschlag; der Server sendet ihn alle 15 Sekunden. |
| `revoked` | Der Server beendet den Strom, etwa weil die Sitzung abgelaufen ist. |

Die Abonnementliste schickt der Browser 250 Millisekunden nach der letzten Änderung. Sie wird immer vollständig ersetzt, nicht ergänzt. Antwortet der Server mit einer Ablehnung, bleibt die betroffene Entität unbekannt.

Bricht die Verbindung ab, verbindet sich der Browser selbst wieder — nach 1, 2, 4, 8, 16 und 30 Sekunden, jeweils mit etwas Zufall. Währenddessen zeigt die Oberfläche **Verbinde…** und danach **Offline**; die zuletzt bekannten Werte bleiben stehen und werden als „veraltet“ markiert.

Ein Fenster abonniert nur die Entitäten, die es gerade zeigt, und nur solange es sichtbar ist. Wechselst du das Dashboard oder schließt du das Fenster, fällt das Abonnement nach 30 Sekunden weg.

## Befehle

Ein Widget, das eine Fähigkeit hat, kann das Gerät steuern. Der Weg vom Klick bis zum Gerät ist lang, und jede Stufe kann den Befehl stoppen:

1. Die Oberfläche prüft, ob die Entität verfügbar, bekannt und nicht gesperrt ist.
2. Der Server prüft die Reihenfolge: Ist HomeDash an? Ist der Desktop schreibgeschützt? Ist `homedash.readonly` gesetzt? Darf die Quelle steuern? Ist die Fähigkeit erlaubt?
3. Braucht der Befehl eine Bestätigung, antwortet der Server mit `409 confirmation_required`. Das Widget zählt dann vier Sekunden herunter und erwartet einen zweiten Klick.
4. Danach greifen die Grenzen: höchstens `commands_per_minute` Befehle je Sitzung oder Gerät, höchstens vier gleichzeitig laufende Befehle je Quelle, und für stufenlose Werte wie Helligkeit oder Farbe höchstens alle 1250 Millisekunden ein Zwischenwert.
5. Der Server schickt den Dienstaufruf und meldet mit `202 Accepted`, dass der Befehl angenommen wurde. Der neue Zustand kommt über den Live-Strom.

Bis der neue Wert eintrifft, zeigt die Oberfläche den erwarteten Zustand sofort an, nach 250 Millisekunden den Hinweis „Wird gesendet…“. Bestätigt der Server den Wert, erscheint für 600 Millisekunden ein Haken. Kommt nach acht Sekunden keine Bestätigung, springt die Anzeige zurück und die Statuszeile nennt „Vom Gerät nicht bestätigt“.

### Wann ein Befehl abgelehnt wird

| Antwort | Was du siehst |
| --- | --- |
| `read_only` | Das Widget ist gesperrt; die Statuszeile nennt den Grund, die Oberfläche bleibt bedienbar. |
| `desktop_readonly` | Wie oben, zusätzlich schaltet die ganze App in den schreibgeschützten Zustand. |
| `confirmation_required` | Das Widget zählt herunter und wartet auf den zweiten Klick. |
| `rate_limited` | „Zu viele Befehle, versuch es gleich noch mal.“ |
| `source_unavailable` | Die Quelle ist nicht erreichbar; der Befehl wurde nicht gesendet. |
| `command_failed` | Die Quelle hat den Dienst abgelehnt. |
| `entity_not_found` | Die Entität gibt es nicht mehr. |

### Bedienung mit der Tastatur

| Element | Tasten |
| --- | --- |
| Schalter, Lampe (an/aus) | Leertaste oder Eingabe schaltet |
| Regler (Helligkeit, Zahlenwert) | Pfeiltasten stellen, Bild auf/ab um 10 Prozent, Pos1/Ende auf die Enden |
| Auswahl mit Segmenten | Pfeiltasten wechseln, Eingabe wählt sofort |
| Auswahlliste | Eingabe öffnet, Pfeiltasten wählen, Escape schließt |
| Stellschraube | Pfeiltasten, Bild auf/ab, Pos1/Ende |
| Aktionsknopf | Eingabe oder Leertaste |

Bei Lichtern öffnet ein langer Druck (oder Umschalt+Eingabe) das Detailblatt mit Helligkeit, Farbtemperatur, Farbe und Effekt. Lange Drücke auf andere Geräte tun nichts.

## Konfiguration

Alle Schalter stehen in `config.yaml` unter `homedash`. HomeDash hat in dieser Fassung keine eigene Seite in der Web-UI-Konfiguration.

### Die Hauptschalter

| Schalter | Vorgabe | Bereich | Wirkung |
| --- | --- | --- | --- |
| `homedash.enabled` | `true` | — | HomeDash läuft. Ohne diesen Schalter antwortet die API mit `homedash_disabled`. |
| `homedash.readonly` | `false` | — | Blockiert alle Gerätebefehle. |
| `homedash.agent.access` | `write` | off, read, write | Legt fest, wie weit der Agent HomeDash benutzen darf. |
| `homedash.kiosk.enabled` | `false` | — | Wanddisplay — in dieser Fassung ohne Wirkung. |
| `homedash.kiosk.max_devices` | `10` | 1–100 | Gepaarte Displays insgesamt. |
| `homedash.kiosk.pairing_ttl_minutes` | `15` | 5–60 | Lebensdauer eines Paarungslinks. |
| `homedash.kiosk.device_ttl_days` | `0` | 0 oder 1–3650 | 0 heißt: bis zum Widerruf. |
| `homedash.kiosk.allow_control` | `true` | — | `false` macht jedes Display zur reinen Anzeige. |

### Grenzen

| Schalter | Vorgabe | Bereich | Wirkung |
| --- | --- | --- | --- |
| `homedash.limits.max_dashboards` | `50` | 1–500 | Dashboards insgesamt. |
| `homedash.limits.max_streams` | `32` | 4–128 | Offene Desktop-Streams. |
| `homedash.limits.max_kiosk_streams` | `16` | 1–100 | Offene Display-Streams. |
| `homedash.limits.max_subscriptions` | `300` | 50–1000 | Entitäten je Stream. |
| `homedash.limits.commands_per_minute` | `60` | 10–600 | Befehle je Sitzung oder Display. |

### Verlauf

| Schalter | Vorgabe | Bereich | Wirkung |
| --- | --- | --- | --- |
| `homedash.history.ring_points` | `360` | 60–2880 | Punkte je Entität im Speicher. |
| `homedash.history.ring_entities` | `500` | 50–5000 | Entitäten mit Verlauf im Speicher. |
| `homedash.history.sample_seconds` | `60` | 10–600 | Abstand zweier Punkte. |

Der Verlauf liegt im Arbeitsspeicher des Servers und ist nach einem Neustart weg. Für Home Assistant kommen die älteren Werte aus Home Assistant selbst, soweit der Adapter sie anbietet.

### Quellen

Jede Quelle hat einen eigenen Schalter. Der Schalter der Quelle muss eingeschaltet **und** — bei Home Assistant — die Integration selbst eingeschaltet sein:

```yaml
homedash:
  enabled: true
  readonly: false
  sources:
    system:
      enabled: true
      poll_seconds: 5
    home_assistant:
      enabled: true
      control: true
      poll_seconds: 5
```

`poll_seconds` gilt nur beim Rückfall auf die REST-Schnittstelle; über die Websocket kommen die Werte sofort. Für `system` liegt der Vorgabe bei 5 Sekunden (2–60), für `home_assistant` ebenfalls bei 5 Sekunden (2–60).

### Datenablage

Die Dashboards liegen in `homedash.db` im Datenverzeichnis der AuraGo-Instanz — dieselbe Datei wie bei den anderen SQLite-Speichern. Jedes Dashboard führt seine Revisionen; die letzten 20 und die freigegebene Revision bleiben erhalten, ältere fallen weg.

## Grenzen und bekannte Einschränkungen

Diese Punkte solltest du vor dem Aufbau einer Wandanzeige oder eines Automationsablaufs wissen:

- **Der Kiosk-Modus ist nicht fertig.** Es gibt weder eine Seite noch eine Route dafür. Die Schalter unter `homedash.kiosk` haben keine Wirkung.
- **Zehn der zwölf Quellen fehlen.** Nur System und Home Assistant sind angebunden. Die anderen Schalter tun nichts.
- **Vierzehn Widget-Typen fehlen.** Der Katalog kennt sie, die Oberfläche zeichnet sie nicht. Betroffene Zellen zeigen „In dieser Version nicht verfügbar“.
- **Der Agent hat keinen Zugang.** `homedash.agent.access` wird geprüft und gespeichert, aber in dieser Fassung gibt es kein Werkzeug, mit dem der Agent HomeDash bearbeitet.
- **Der Verlauf liegt nur im Speicher.** Nach einem Neustart des Servers ist er weg. Für dauerhafte Verläufe brauchst du Home Assistant oder eine eigene Historie.
- **Ein Dashboard, ein Editor.** Ein geöffnetes Dashboard kann nur in einem Fenster bearbeitet werden.
- **Die Kamera-Sicht ist nicht implementiert.** Die API kann ein Einzelbild liefern, aber es gibt kein Kamera-Widget in der Oberfläche.
- **Die Geschichte kennt nur wenige Domänen.** Verlaufsdaten gibt es für Sensoren, Zahlenwerte, Eingabezahlen, Schalter, Eingabeschalter und Binärsensoren. Klima-Entitäten melden zwar eine Verlaufsfähigkeit, liefern aber noch keine Werte.
- **Home Assistant entscheidet über die Steuerbarkeit.** Gesperrte Dienste, eine Nur-Lese-Integration oder eine fehlende Freigabe nehmen dem Widget die Fähigkeit — sichtbar bleibt es.
- **Die Befehlsgrenze zählt je Sitzung.** Mehrere offene Fenster teilen sich das Konto der Sitzung, nicht jedes ein eigenes.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| HomeDash fehlt im Startmenü | `homedash.enabled` oder `virtual_desktop.enabled` ist aus. Beide einschalten. |
| „HomeDash ist ausgeschaltet“ | Dasselbe, hier gemeldet von der API. |
| Keine Werte, aber die Seite steht | Die Quelle ist nicht erreichbar. Prüfe das Banner und die Erreichbarkeit von Home Assistant. |
| „Home Assistant ist nicht erreichbar“ | URL oder Token fehlen, oder die Instanz antwortet nicht. Integration prüfen. |
| Ein Widget zeigt „In dieser Version nicht verfügbar“ | Der Typ ist im Katalog, aber noch nicht gezeichnet. Wähle einen anderen Typ. |
| Das Widget lässt sich nicht bedienen | Die Fähigkeit fehlt oder die Quelle sperrt das Kommando. Die Statuszeile nennt den Grund. |
| Der Klick tut nichts | Das Gerät ist schreibgeschützt oder gesperrt. Siehe die beiden Read-only-Schalter oben. |
| Der Befehl muss zweimal geklickt werden | Das Kommando gilt als heikel und verlangt eine Bestätigung. Der Countdown läuft vier Sekunden. |
| „Zu viele Befehle, versuch es gleich noch mal“ | Die Grenze `commands_per_minute` ist erreicht. Kurz warten. |
| „Anderswo geändert“ | Ein anderes Fenster oder der Agent hat gespeichert. Im Dialog entscheiden, welche Fassung gilt. |
| Die Werte bleiben stehen und tragen „veraltet“ | Der Live-Strom ist abgebrochen. Die Anzeige verbindet sich selbst wieder. |
| Nach dem Neustart ist der Verlauf leer | Der Verlauf liegt nur im Arbeitsspeicher. |

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop und die App-Übersicht
- [Kapitel 7](07-configuration.md) — die Konfiguration der AuraGo-Instanz
- [Kapitel 8](08-integrations.md) — die Home-Assistant-Anbindung
- [Kapitel 14](14-security.md) — Administratorrechte, Vault und Read-only-Modi
- [Kapitel 21](21-api-reference.md) — die Desktop-API und ihre Rechte
- [HomeDash (Deep Dive)](../../homedash-visual-system.md) — die acht Themes, die Farbtokens und die Gestaltungsregeln

---

**Vorheriges Kapitel:** [Kapitel 48: TurboFlash](./48-turboflash.md)
**Nächstes Kapitel:** [Kapitel 50: Code Studio](./50-code-studio.md)
