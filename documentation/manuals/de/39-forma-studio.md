# Kapitel 39: Forma Studio — 3D-Modelle erzeugen, prüfen und übergeben

Forma Studio ist eine App im Virtuellen Desktop, die aus einer Beschreibung ein echtes 3D-Modell macht. Du
schreibst zum Beispiel „ein blauer Übertopf mit breitem Rand, 120 mm Durchmesser und 90 mm Höhe", der Agent
schreibt daraus Forma-Pipe-Quelltext, und die lokale Engine rechnet daraus Geometrie. Das Ergebnis landet als
Revision in einer privaten Modellbibliothek. Du kannst es in 3D prüfen, drehen, exportieren oder an Layerling,
Storymaker und den Game Maker übergeben.

Die Oberfläche läuft vollständig im Browser des Virtual Desktop, die Arbeit passiert aber auf dem AuraGo-Host:
Geometrie, PNG-Vorschauen und die Bibliothek liegen auf dem Server. Deshalb läuft ein Auftrag weiter, wenn du das
Fenster schließt.

Forma ist standardmäßig aus. Du brauchst ein Sprachmodell (den Haupt-LLM oder einen eigenen Anbieter für Forma),
den Virtual Desktop und — wenn du Modelle anlegen willst — Schreibrechte.

## Aktivieren und starten

### Die Schalter

Alles dreht sich um den Block `forma` in der Konfiguration. In der Web-UI findest du ihn unter
**Konfiguration → Apps & Arbeitsbereiche → Forma Studio**.

| Schalter | Vorgabe | Wirkung |
| --- | --- | --- |
| `forma.enabled` | `false` | Aktiviert die Modellbibliothek und zeigt Forma Studio im Virtual Desktop. Ohne diesen Schalter gibt es die App nicht. |
| `forma.read_only` | `true` | Erlaubt Suchen, Ansehen und Herunterladen gespeicherter Revisionen, sperrt aber Bibliotheksschreibzugriffe, Aufträge und das Speichern auf dem Desktop. Der Schreibschutz hat Vorrang vor allen Schreibrechten. |
| `forma.agent_read` | `false` | Der Hauptagent darf in einem privaten Besitzer-Chat die Sprachreferenz lesen, die Bibliothek durchsuchen und Revisionen prüfen. |
| `forma.agent_write` | `false` | Der Hauptagent darf Modelle erstellen und überarbeiten — nur wenn `forma.read_only` aus ist. |
| `forma.game_maker_enabled` | `false` | Erlaubt dem Game-Maker-Agenten, im aktuellen 3D-Entwurf eigene Modelle zu bauen und von dir ausgewählte Revisionen zu übernehmen. |
| `forma.storymaker_enabled` | `false` | Erlaubt, ausgewählte Revisionen als 3D-Requisiten in Storymaker-Projekte zu kopieren und dort eigene Modelle zu bauen. |
| `forma.provider` | `""` | Leer bedeutet: das Haupt-LLM deiner AuraGo-Installation. |
| `forma.model` | `""` | Leer bedeutet: das konfigurierte Modell des gewählten Anbieters. |

```yaml
forma:
  enabled: true
  read_only: false
  agent_read: true
  agent_write: true
  game_maker_enabled: true
  storymaker_enabled: true
  provider: ""
  model: ""
```

Die Schalter sind unabhängig voneinander. `forma.read_only` gilt für die ganze Bibliothek, `forma.agent_read` und
`forma.agent_write` steuern nur den Chat-Zugang des Agenten. Game Maker und Storymaker arbeiten mit ihren eigenen
Projektfreigaben und dürfen in einem beschreibbaren Projekt auch dann Modelle kopieren, wenn die Bibliothek selbst
schreibgeschützt ist.

### Erst der Selbsttest

Bevor du loslegst, prüfe die Engine: Im selben Konfigurationsabschnitt startet **Geometrie-Selbsttest starten**
einen kleinen Bau auf dem Server. Der Test ruft keinen Modell-Anbieter auf und braucht nur den Admin-Zugriff der
Web-UI. Antwortet er mit „Selbsttest bestanden", nennt er dir die Dreieckszahl des Testmodells.

### Im Desktop öffnen

Aktiviert, erscheint **Forma Studio** im Startmenü unter **Kreativ**. Ohne `forma.enabled` bleibt der Eintrag
unsichtbar; der Server meldet die Verfügbarkeit an den Desktop, und der Eintrag verschwindet wieder, wenn du Forma
abschaltest. Auf einer Worker-Instanz im Egg-Mode bleibt Forma unabhängig von der Konfiguration abgeschaltet.

Für den Fernzugriff über den Browser brauchst du die AuraGo-Anmeldung. Ohne Anmeldung nutzt nur ein direkt lokaler
Browser Forma; hinter einem Reverse Proxy ist die Anmeldung Pflicht. API-Clients brauchen eine passende
Desktop-Token-Scope.

## Der Aufbau der App

Forma Studio besteht aus vier Bereichen:

| Bereich | Was du dort tust |
| --- | --- |
| Kopfzeile | Modellbibliothek ein- und ausblenden, **Neues Modell**, Modellname mit Revisionsnummer, **Änderung anfordern**, **Exportieren** und das Menü **Verwalten** |
| Modellbibliothek (links) | Alle gespeicherten Modelle mit Vorschaubild, Name und Revisionsnummer; Suche, Aktualisieren, Blättern |
| Bühne (Mitte) | Die 3D-Ansicht mit den schwebenden Ansichtswerkzeugen und darunter die Prüfwerte des Modells |
| Fußzeile | Fortschrittsbalken, Statuszeile, **Letzte Anfrage**, **Auftrag abbrechen** und ein Sprung in die Einstellungen |

Im Menü **Verwalten** (⋯) liegen **In Layerling öffnen**, **Einzelteile in Layerling öffnen**, **Umbenennen** und
**Löschen**. Das Menü erscheint nur, wenn ein Modell ausgewählt ist.

Bis 670 Pixel Breite legt sich die Bibliothek über die Bühne und schließt sich wieder, sobald du ein Modell
wählst oder Escape drückst. Das Modell bleibt dabei sichtbar.

## Ein Modell beschreiben

### Der Dialog „Neues Modell"

**Neues Modell** öffnet einen Dialog mit zwei Feldern:

- **Modellname** (bis zu 120 Zeichen). Lässt du das Feld leer, vergibt AuraGo den Namen „Forma".
- **Beschreibe Dein Modell** (bis zu 8000 Zeichen, Pflichtfeld).

Je genauer die Beschreibung, desto brauchbarer das Ergebnis. Nenne Maße **mit Einheit** (also 120 mm statt „120"),
Materialien und den Verwendungszweck. „Ein Beistelltisch aus Eiche mit abgerundeten Beinen und einer 45 cm breiten
Platte" ist mehr wert als „ein Tisch". Für Druckarbeiten gib die Maße in Millimetern an, für Spiele in Metern.

Mit **Starten** reicht der Auftrag ein. Der Dialog schließt sich, und Studio beginnt zu arbeiten.

### Der Dialog „Änderung anfordern“

**Änderung anfordern** nimmt denselben Dialog für ein vorhandenes Modell: Der Name steht fest, darunter liegt ein
leeres Prompt-Feld. Beschreibe die Änderung, zum Beispiel „Mach den Körper dunkelblau, die Reifen schwarz und die
Felgen silbern" oder „Gib dem Topf ein Ablaufloch in der Mitte". Deine Texte aus einem offenen Dialog bleiben im
Fenster zwischengespeichert, bis du sie abschickst.

Eine gelungene Änderung erzeugt eine **neue Revision** desselben Modells. Eine unterbrochene oder ungültige
Änderung lässt die vorherige Revision unverändert stehen — es geht nichts verloren.

### Der Live-Entwurf

Während der Agent arbeitet, zeigt die Bühne den **Live-Entwurf**: die letzte geprüfte Vorschau, nicht ein fertiges
Modell. Bei einem Auto siehst du zuerst die Karosserie und später die Räder und die Zierleisten. Du kannst die
Ansicht währenddessen drehen, schwenken und zoomen; die Kamera bleibt stehen, während die Geometrie wächst.

Ist eine Stufe fehlgeschlagen, bleibt die letzte geprüfte Vorschau sichtbar, während Forma repariert. Bei Modellen
ohne Werkzeugaufrufe kann Studio für neue Aufträge zuerst eine kleine Skizze zeigen, wenn die erste Stufe rechtzeitig
fertig ist.

Während ein Live-Entwurf läuft, bleiben Export und die Layerling-Aktionen gesperrt. Sie werden frei, sobald die
Revision gespeichert ist. Klickst du während des Auftrags in der Bibliothek auf ein Modell, springst du zurück auf
die gespeicherte Version.

## Auftrag, Fortschritt und Abbruch

Die Statuszeile nennt die Phase, und der Fortschrittsbalken läuft mit. Die Phasen:

| Phase | Anzeige |
| --- | --- |
| Wartet auf den Start | „Wartet auf den Start …" |
| Entwurf | „Der Agent entwirft das Modell …" |
| Geometrie | „Geometrie wird erstellt …" |
| Prüfung | „Modell wird geprüft …" |
| Speichern | „Revision wird gespeichert …" |
| Fertig | „Modell ist fertig" |
| Abgebrochen | „Auftrag abgebrochen" |
| Fehlgeschlagen | „Der Auftrag ist fehlgeschlagen." |

Studio fragt den Auftrag etwa alle 1,1 Sekunden ab. Schlägt die Verbindung fehl, steht dort „Verbindung zum Auftrag
wird wiederhergestellt …" und Studio versucht es nach 2,5 Sekunden erneut.

**Auftrag abbrechen** stoppt die Arbeit. Die bisherige Revision bleibt erhalten, der Auftrag gilt als abgebrochen.
Schließt du das Fenster während eines Auftrags und öffnest Forma Studio erneut, nimmt Studio den laufenden Auftrag
anhand seiner Kennung wieder auf, ohne den Prompt ein zweites Mal zu senden.

Zwei Aufträge laufen höchstens gleichzeitig; ein dritter wird mit der Servermeldung „Forma is busy. Try again
shortly." abgewiesen. Ein einzelner Auftrag hat drei Minuten Zeit.

## Die Modellbibliothek

### Modelle und Revisionen

Jedes gespeicherte Modell ist eine Versionsfolge. Revision 1 ist der erste Bau, jede weitere Bearbeitung hängt eine
neue Revision an. Bis zu 1000 Revisionen hält ein Modell. Wird eine Bearbeitung auf einer veralteten Revision
aufgesetzt, lehnt AuraGo sie ab („Das Modell hat sich geändert. Lade die neueste Revision und versuche es noch
einmal") — lade das Modell neu und wiederhole die Änderung auf der aktuellen Revision.

Die Liste zeigt pro Modell ein Vorschaubild der jeweils neuesten Revision, den Namen und die Revisionsnummer. Ein
Klick auf das Modell öffnet es in der Bühne.

### Suchen und blättern

Das Suchfeld filtert die Bibliothek nach Namen; die Suche startet nach einer kurzen Pause von selbst. Die Liste
zeigt 30 Modelle pro Seite, mit **Zurück** und **Weiter** blätterst du weiter. Ist die Bibliothek leer, steht das
ausdrücklich da; passt kein Name zur Suche, ebenso.

### Anheften

Studio merkt sich für jede Ansicht genau ein Modell **mit einer bestimmten Revision**. Diese angeheftete Auswahl
gilt für die Vorschau in der Bibliothek, für den Download und für den Export auf dem Desktop. Während ein
Live-Entwurf angezeigt wird, bleibt die angeheftete gespeicherte Auswahl erhalten, ihre Export- und
Layerling-Aktionen sind in dieser Ansicht aber gesperrt. Drehst, löschst oder benennst du um, arbeitet Studio
immer auf der angehefteten Revision.

### Revisionen ansehen

Die Revisionsnummer in der Kopfzeile ist zugleich ein Knopf. Er öffnet den **Revisionsverlauf** mit allen Revisionen
und ihrem Zeitpunkt. Ein Klick auf eine ältere Revision zeigt sie in der Bühne an; die aktuelle Revision ist in der
Liste deaktiviert.

### Wiederherstellen, umbenennen, löschen

- **Revision wiederherstellen**: Steht nur bereit, wenn du gerade keine aktuelle Revision ansiehst. Nach der
  Rückfrage legt AuraGo den Inhalt der gewählten Revision als **neue** Revision an. Die Historie bleibt erhalten,
  nichts wird überschrieben.
- **Umbenennen**: Im Menü **Verwalten**. Der neue Name darf bis zu 120 Zeichen haben. Das Umbenennen legt eine
  Revision an.
- **Löschen**: Im Menü **Verwalten**, mit Rückfrage. Dabei verschwindet das Modell **mit allen Revisionen** aus der
  Bibliothek. Das lässt sich nicht rückgängig machen.

## Der Viewer

### Kamera und Ansichtswerkzeuge

Mit der Maus drehst du die Kamera um das Modell, schiebst das Bild und zoomst mit dem Scrollrad. Das schwebende
Werkzeugfeld über der Bühne bietet:

| Werkzeug | Wirkung |
| --- | --- |
| Ansicht (Perspektive, Vorne, Seite, Oben) | Wechselt die Kameraposition. Vorne, Seite und Oben sind orthogonale Ansichten; dort ist das Drehen gesperrt, Schwenken und Zoomen bleiben möglich. |
| Achsenkreuz (X, Y, Z) | Zeigt die aktuelle Orientierung der Szene. |
| **Einpassen** | Setzt die Kamera so, dass das Modell vollständig im Bild steht. |
| **Raster** | Blendet das Bodenraster ein oder aus. |
| **Drahtgitter** | Schaltet die Materialien auf Drahtgitterdarstellung. |
| **Drehen** | Öffnet das Dreh-Menü (siehe unten). |

Die Kamera wird beim Laden eines Modells automatisch passend gesetzt. Beim Wachsen des Live-Entwurfs bleibt die
Sicht erhalten.

### Das Raster und sein Impuls

Der Rasterboden bekommt einen kurzen Lichtimpuls, der durch das Raster läuft — beim leeren Start, beim Laden eines
Modells, beim ersten geprüften Entwurf und jedes Mal, wenn du das Raster wieder einschaltest. Der Impuls dauert
etwa anderthalb Sekunden und endet von selbst; danach hält der Viewer die Bildschleife an. Bei reduzierter Bewegung,
abgeschalteten Desktop-Animationen oder ausgeblendetem Raster bleibt er aus.

### Wenn kein WebGL da ist

Braucht dein Browser kein WebGL oder lässt sich das Modell nicht laden, zeigt Studio statt der 3D-Ansicht das
passende gerenderte PNG. Ein Hinweis **PNG-Vorschau** steht dann über dem Bild. Alle Bedienelemente bleiben
erreichbar.

### Prüfwerte

Unter der Bühne stehen die gemessenen Werte des Modells: **X × Y × Z** in Millimetern, die Anzahl der Dreiecke und
die Anzahl der Teile. Darunter listet das Feld **Materialien** die verwendeten Materialien mit Farbfeld und Namen.

## Ein Modell drehen

Manchmal steht ein Modell falsch herum, etwa wenn ein Auto auf der Seite liegt. Dafür gibt es das **Drehen**-Menü im
Ansichtswerkzeugfeld: sechs Schaltflächen, **X +90°**, **X −90°**, **Y +90°**, **Y −90°**, **Z +90°** und **Z −90°**.

So funktioniert das:

- Du drehst **die aktuelle gespeicherte Revision**. Eine historische Revision, ein laufender Live-Entwurf oder ein
  schreibgeschützter Desktop lässt die Schaltflächen deaktiviert.
- AuraGo legt eine **neue Revision** an. Die alte bleibt im Verlauf und lässt sich wiederherstellen.
- Die Drehung schwenkt um die Mitte der Modellgrenzen. Das Modell bleibt damit an seinem Platz, und Teile, Materialien
  und Gruppen bleiben erhalten.
- Vor dem Speichern prüft AuraGo das Ergebnis: Alle Teilnamen und Dreieckszahlen müssen erhalten bleiben, und die
  neuen Grenzen müssen exakt den gedrehten Grenzen entsprechen. Passt etwas nicht, wird nichts gespeichert.
- Export, Layerling, Game Maker und Storymaker verwenden danach die gedrehte Revision.

Ein Modell, das aus Instanzen (`inst()`) aufgebaut ist, lässt sich nicht als Ganzes drehen. Studio meldet dann
„Dieses Modell lässt sich nicht als Ganzes drehen. Fordere stattdessen eine neue Ausrichtung an." — dann bitte den
Agenten, das Modell neu auszurichten.

## Exportieren

**Exportieren** öffnet einen Dialog mit dem Format und zwei Wegen, die Datei zu bekommen.

### Die Formate

| Format | Inhalt | Wofür |
| --- | --- | --- |
| GLB | Eigenständige 3D-Szene mit Materialien, in Metern, Y nach oben | Weitergabe an Spiele und Viewer |
| STL | Trianguliertes Netz für den Slicer | 3D-Druck. STL hat kein Einheitenfeld, also prüfe den Maßstab |
| 3MF | Druckdatei mit angegebener Einheit | 3D-Druck mit maßhaltiger Einheit |
| PNG | Gerenderte Vorschau | Ansehen und Teilen |
| .forma | Der bearbeitbare Forma-Pipe-Quelltext | Weiterbearbeiten, Versionierung, Nachvollziehbarkeit |

### Herunterladen im Browser

**Herunterladen** legt die Datei über die Artefakt-Route im Download-Ordner deines Browsers ab. Der Dateiname
lautet `forma-<Modell-ID>-r<Revision>.<Format>`, zum Beispiel `forma-7f3a91-r3.glb`.

Wichtig für den Druck: Der normale Download rechnet **nicht** um. STL enthält die Rohwerte des Modells. Rechne die
Größe selbst nach oder gib im Prompt die Maße in der Einheit an, in der der Slicer rechnet. Erst der Weg nach
Layerling rechnet bewusst in Millimeter um.

### Auf dem Desktop speichern

**Auf dem Desktop speichern** öffnet die Ordnerwahl des Virtual Desktop (vorgeschlagen ist „Desktop"). AuraGo legt
die Datei dort unter demselben Namen ab und meldet in der Statuszeile den zurückgegebenen Pfad, zum Beispiel
„Gespeichert unter Desktop/forma-7f3a91-r3.glb".

Dafür brauchst du Schreibrechte für den Desktop. Vorhandene Dateien werden nicht überschrieben: Liegt dort schon
eine Datei mit demselben Namen, lehnt AuraGo das Speichern ab. Gib dann einen anderen Ordner an oder lösche die
alte Datei.

## Übergabe an Layerling

Beide Aktionen liegen im Menü **Verwalten** und öffnen ein **neues, beschreibbares Layerling-Fenster**. Du brauchst
dafür aktiviertes Layerling und Schreibrechte auf dem Desktop.

| Aktion | Was ankommt |
| --- | --- |
| **In Layerling öffnen** | Die komplette Szene als **ein** STL-Körper. Passt das Modell nicht auf die Arbeitsfläche, wird es einheitlich skaliert und mittig platziert. Die Skalierung ist rückgängig machbar. |
| **Einzelteile in Layerling öffnen** | Die benannten Einzelteile als **3MF**-Körper, mit ihrer Anordnung und ihren gespeicherten Grundfarben in einem einzigen Importvorgang. Auch hier wird auf die Arbeitsfläche eingepasst, mit Platz für Layerlings 10-mm-Importversatz. |

Beide Wege rechnen in Millimetern. Layerling zeigt den angewandten Maßstab an. Prüfe Größe und Platzierung, bevor
du slicst oder sicherst — das Slicen und Speichern bleibt bei dir. Der Unterschied liegt im Ergebnis: Der erste Weg
liefert ein geschlossenes Netz ohne Farben, der zweite die benannten Teile mit ihren gespeicherten Grundfarben.

## Übergabe an Storymaker

Für Storymaker brauchst du zwei Schalter: Storymaker selbst und zusätzlich `forma.storymaker_enabled`.

1. Öffne ein Katalog-Projekt in Storymaker.
2. Wähle eine Storyboard-Szene.
3. Öffne **Bibliothek** und dort den Reiter **Forma-Modelle**.
4. Wähle ein Modell. Die angezeigte Version wird als 3D-Requisite in die Szene kopiert.

Die Projektkopie übersteht Änderungen am Original und bleibt offline nutzbar. Mit aktiviertem Storymaker-Agenten
kannst du ihn auch bitten, für das aktuelle Projekt eigene Requisiten zu bauen. Beide Wege brauchen ein
beschreibbares Projekt und lassen die Bibliothek des Eigentümers unverändert.

Pro Projekt gelten Grenzen: höchstens 24 verschiedene Modelle, zusammen 32 MiB, je Modell 8 MiB und 60.000
Dreiecke.

## Übergabe an den Game Maker

Für den Game Maker brauchst du `forma.game_maker_enabled` zusätzlich zum Game Maker selbst.

In einem **3D**-Projekt filtert der Asset-Browser die Bibliothek nach Forma-Modellen. Wähle pro Modell eine
Revision aus und entscheide, ob sie in das Spiel kommt — pro Auftrag sind bis zu **acht** Forma-Revisionen
möglich.

Aus jeder gewählten Revision wird ein lokales GLB mit passendem Manifest im Projekt. Der Spiel-Agent sieht nur die
gewählten Kopien und die eigenen Projektdateien. Sobald das Spiel veröffentlicht ist, nutzen das Spiel und der
ZIP-Export diese Kopien — auch wenn du das Original in Forma Studio später änderst oder löschst. Wähle eine neuere
Revision aus, um eine spätere Änderung ins Spiel zu holen.

Der Agent kann im aktuellen Entwurf auch eigene statische Modelle bauen, zum Beispiel eine Reihe Laternen für eine
Hafenszene. Private Bibliothek, Prompt-Verlauf und Forma-Quelltext bleiben außerhalb des Spielexports.

## Der Agent und das Werkzeug `forma_model`

Forma Studio ist nur die Oberfläche. Der Hauptagent hat mit dem Werkzeug `forma_model` dieselbe Bibliothek im Chat.
Die sieben Operationen:

| Operation | Was passiert |
| --- | --- |
| `reference` | Liest die lokale Forma-Pipe-Sprachreferenz, optional zu einem Thema, seitenweise abrufbar |
| `list` | Listet die private Bibliothek, optional nach Name gefiltert |
| `create` | Baut ein Modell aus vollständigem Forma-Pipe-Quelltext und legt es in der Bibliothek ab |
| `revise` | Überarbeitet eine bestehende Revision und legt eine neue an |
| `inspect` | Prüft Geometrie und liefert Maße, Dreieckszahl, Teile und Materialien; auf Wunsch mit Bildfeedback aus einem multimodalen Modell |
| `read` | Holt den editierbaren Forma-Pipe-Quelltext einer Revision zurück |
| `export` | Exportiert eine festgehaltene Revision und liefert Dateiname, Größe, Prüfsumme und Download-Adresse |

Voraussetzungen:

- Der Chat muss ein **privater Besitzer-Chat** sein. In Gruppenchats, bei Co-Agenten, in Missionen oder im
  Wartungsmodus steht das Werkzeug nicht zur Verfügung.
- Forma muss aktiviert sein.
- `create` und `revise` brauchen `forma.agent_write` und einen ausgeschalteten Schreibschutz. Die übrigen
  Operationen brauchen `forma.agent_read`.
- Das Werkzeug funktioniert auch, wenn der Virtual Desktop abgeschaltet ist.

Behalte Modell-ID und Revision, wenn du dich auf ein genaues Ergebnis beziehen willst. Bitte den Agenten
zusätzlich, die Vorschau zu prüfen, wenn das Modell oder die konfigurierte Vision-Route Bilder verarbeiten kann.

## Datenhaltung und Backups

Die versionierte Bibliothek liegt in `forma.db` im konfigurierten Datenverzeichnis (`directories.data_dir`). Sie liegt
absichtlich **außerhalb** des Desktop-Arbeitsbereichs und taucht deshalb nicht in der Dateiverwaltung auf. Nimm die
Datei in deine Backups auf.

Die Engine selbst läuft als eingebettetes WebAssembly ohne Dateisystem, Netzwerk, Umgebung und Shell. Jede
Instanz bekommt frischen Speicher, 128 MiB linearen Speicher und eine Frist von zwölf Sekunden; zwei Instanzen
dürfen gleichzeitig laufen.

## Grenzen und bekannte Einschränkungen

| Grenze | Wert |
| --- | --- |
| Forma-Pipe-Quelltext je Aufbau | 64 KiB |
| Benannte Teile je Szene | 64 |
| Dreiecke je Aufbau | 250.000 |
| Exportdatei (GLB, STL, 3MF) | 16 MiB |
| PNG-Vorschau | 2 MiB |
| Revisionen je Modell | 1000 |
| Aufträge gleichzeitig | 2 |
| Auftragsdauer | 3 Minuten |
| Frist je WebAssembly-Instanz | 12 Sekunden |

Weitere ehrliche Grenzen:

- **Schreibgeschützter Desktop**: Ist der Virtual Desktop auf Nur-Lesen gesetzt, kannst du nur ansehen und
  herunterladen. Anlegen, Ändern, Drehen, Umbenennen, Löschen und der Desktop-Export bleiben gesperrt.
- **Statische Geometrie**: Forma erzeugt Geometrie, keine Animation, keine Physik und keine Rigging-Daten. Getrennte,
  benannte Teile kann Spiele-Code verschieben.
- **Drehen**: Nicht jedes Modell lässt sich als Ganzes drehen (siehe oben).
- **Live-Entwurf**: Während eines Auftrags sind Export und Layerling gesperrt, und nur die letzte geprüfte Stufe ist
  sichtbar — kein Zwischenschritt-Zugriff.
- **Fehlende Werkzeugaufrufe**: Modelle ohne Tool-Calling liefern schlechtere Zwischenvorschauen.
- **Maßstab**: STL trägt keine Einheit. Prüfe die Größe immer im Slicer, bevor du druckst.
- **Pro Aufbau**: Alle Grenzwerte gelten je einzelnen Bau, nicht für die ganze Bibliothek.

## Fehlersuche

Studio übersetzt sechs bekannte Fehlercodes in eigene Texte. Alle anderen Codes zeigt es **mit der englischen
Servermeldung** an. Die Prüfmeldungen der Engine (Diagnostics) hängt Studio als Text an die Meldung an.

### Die übersetzten Codes

| Code | Anzeige in Studio | Ursache und Abhilfe |
| --- | --- | --- |
| `agent_no_build` | „Forma konnte nach den Prüfungen kein gültiges Modell erstellen. Beschreibe zuerst die Grundform und fordere danach die Details an." | Der Agent hat kein gültiges Modell geliefert. Beschreibe einfacher: erst die Grundform, dann Details. |
| `provider_unavailable` | „Für Forma ist kein nutzbares Sprachmodell eingerichtet. Prüfe den Anbieter und das Modell in den Forma-Einstellungen." | Kein Anbieter oder kein Modell konfiguriert, oder die Route fällt aus. Prüfe `forma.provider` und `forma.model`. |
| `model_response_invalid` | „Das Sprachmodell hat keine vollständige, verwertbare Antwort geliefert. Versuche es erneut oder vereinfache Deine Beschreibung." | Unvollständige oder unbrauchbare Antwort des Modells. |
| `model_request_failed` | „Die Anfrage an den Anbieter für das Sprachmodell ist fehlgeschlagen. Versuche es erneut." | Der Aufruf beim Anbieter ist gescheitert. Später erneut versuchen. |
| `model_limit` | „Das Sprachmodell hat sein Eingabe- oder Ausgabelimit erreicht. Kürze Deine Beschreibung oder teile die Aufgabe in Schritte auf." | Das Modell hat die Tokengrenze erreicht. Kürzen oder aufteilen. |
| `rotate_unsupported` | „Dieses Modell lässt sich nicht als Ganzes drehen. Fordere stattdessen eine neue Ausrichtung an." | Das Modell besteht aus Instanzen und kann nicht gedreht werden. |

### Weitere Codes

Diese Meldungen kommen unverändert vom Server und stehen deshalb auf Englisch.

| Code | Servermeldung | Bedeutung |
| --- | --- | --- |
| `revision_conflict` | „The model changed. Reload the latest revision and retry." | In der Zwischenzeit wurde das Modell geändert. Neu laden und die Änderung auf der aktuellen Revision wiederholen. |
| `invalid_source` | „Forma could not build the source." | Der Quelltext ist ungültig oder zu groß. Vereinfache die Beschreibung. |
| `resource_limit` | „The source or geometry exceeds a Forma resource limit." | Zu große Quelle, zu viele Teile oder Dreiecke. Reduziere Details und Wiederholungen. |
| `busy` | „Forma is busy. Try again shortly." | Zwei Aufträge laufen bereits. |
| `timeout` | „The Forma operation timed out." | Der Auftrag hat die drei Minuten überschritten. Abbrechen und kleiner anfordern. |
| `budget_blocked` | „The model budget is exhausted." | Das Modellbudget ist leer. |
| `budget_unavailable` | „The model budget is unavailable." | Das Budget ist nicht erreichbar. |
| `read_only` | „Forma is read-only." | Der Schreibschutz ist aktiv. |
| `permission_denied` | „This Forma operation needs an explicit grant." | Es fehlt eine Freigabe. |
| `disabled` | „Forma is disabled." | `forma.enabled` ist nicht gesetzt. |
| `unavailable` | „The Forma library or runtime is unavailable." | Engine oder Bibliothek sind nicht verfügbar. |
| `not_found` | „The Forma model or revision was not found." | Modell oder Revision gibt es nicht (mehr). |
| `cancelled` | „The operation was cancelled or its permission changed." | Der Auftrag wurde abgebrochen oder die Rechte haben sich geändert. |
| `invalid_request` | „Check the Forma arguments." | Ungültige Eingabe. |
| `internal_error` | „Forma could not complete this operation." | Interner Fehler. |

Fehlt die App im Startmenü, ist `forma.enabled` nicht gesetzt oder der Virtual Desktop ist aus. Zeigt Studio
„Forma Studio ist deaktiviert", stimmt die Konfiguration nicht mit dem laufenden Server überein — die Einstellungen
werden beim Speichern übernommen.

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop und die App-Übersicht
- [Kapitel 6](06-tools.md) — das Werkzeug `forma_model` in der Werkzeugliste
- [Kapitel 7](07-configuration.md) — die Konfiguration der AuraGo-Installation
- [Kapitel 8](08-integrations.md#layerling-desktop-cad) — Layerling als Desktop-CAD
- [Kapitel 14](14-security.md) — Rechte, Freigaben und der schreibgeschützte Desktop
- [Kapitel 34](34-storymaker.md) — Storymaker und seine 3D-Requisiten
- [Forma Studio (Deep Dive)](../../forma-studio.md) — technische Hintergründe zu Engine, Bibliothek und Übergaben
- [Layerling (Deep Dive)](../../layerling.md) — der CAD-Editor im Desktop
- [Game Maker Studio (Deep Dive)](../../game-maker-studio.md#custom-3d-models) — eigene 3D-Modelle im Spiel
- [Storymaker (Deep Dive)](../../storymaker.md) — die Projektseite von Storymaker

---

**Vorheriges Kapitel:** [Kapitel 38: WasBas](./38-wasbas.md)
**Nächstes Kapitel:** [Kapitel 40: SystemGuard](./40-systemguard.md)
