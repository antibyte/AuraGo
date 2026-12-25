# Kapitel 38: WasBas. BASIC schreiben, prüfen und als Browser-App teilen

WasBas ist die BASIC-IDE von AuraGo. Du schreibst Programme in einer QBasic-artigen Sprache, der Prüfer
zeigt dir jeden Fehler mit Datei, Zeile und Spalte, und der Compiler übersetzt das Programm in
WebAssembly, das im Browser läuft. WasBas braucht keinen Docker-Container, keinen Provider und kein
Konto: Die IDE ist eine App des Virtuellen Desktops und läuft vollständig im Browser. Übersetzt wird
ebenfalls im Browser — dort braucht es WebAssembly mit Garbage Collection (WasmGC). Chrome beherrscht
das, Firefox seit Version 120 und Safari seit 18.2 laut der jeweils aktuellen Browserdokumentation;
gemessen wurde hier nur Chrome.

WasBas ist standardmäßig vorhanden, hat keinen eigenen Schalter in der Konfiguration und verlangt keine
zusätzliche Berechtigung. Deine Programme liegen als Projekte in deinem Workspace, unter dem Ordner
`WasBas`. Der Compiler läuft als Go-Dienst auf deiner AuraGo-Installation, das übersetzte Programm
selbst aber im Browser — es verlässt deine Maschine nicht.

Dieses Kapitel beschreibt die IDE und ihre Laufzeit. Die Sprache selbst — Befehle, Klassen,
Fehlernummern — steht im **WasBas-Handbuch**, das als eigene App mitläuft und das du jederzeit mit F1
aus der IDE heraus öffnen kannst. Alle Beispiele in diesem Kapitel verweisen dorthin.

## WasBas öffnen

Öffne **WasBas** im Startmenü unter **Entwicklung**. Die IDE startet mit einer Startseite: links stehen
die **Projekte** und darunter die **Beispiele**, in der Mitte wartet der Editor, rechts der Runner mit dem
Programmfenster, unten das Panel mit **Konsole**, **Probleme** und **Ausgabe**.

Rechts in der Werkzeugleiste wählst du die Ansicht:

| Ansicht | Was du siehst |
| --- | --- |
| **Code** | nur der Editor |
| **Entwurf** | nur der Formular-Designer |
| **Geteilt** | Editor und Runner nebeneinander; das ist die Voreinstellung |
| **Vorschau** | nur der Runner |

In einem schmalen Fenster (< 700 Pixel) fällt die geteilte Ansicht weg: Dann zeigt die IDE entweder den
Editor oder den Runner, je nachdem, ob gerade ein Programm läuft. Die Trenner zwischen den Flächen lassen
sich ziehen; ein Doppelklick auf einen Trenner setzt ihn zurück. Deine Größen merkt sich der Browser.

## Die Werkzeugleiste

Jede Schaltfläche macht genau eine Sache. Die Tastenkürzel stehen im Tooltip der Schaltfläche.

| Schaltfläche | Wirkung | Taste |
| --- | --- | --- |
| **Befehle und Dateien** | öffnet die Palette für Befehle, Dateien, Projekte und Beispiele | Strg+Shift+P |
| **Projektleiste** | klappt die linke Liste ein und aus | — |
| **Ausführen** | übersetzt das Projekt und startet das Programm | F5 |
| **Stopp** | beendet ein laufendes Programm | Umschalt+F5 |
| **Neu starten** | beendet das Programm und startet es erneut | — |
| **Build-Profil** | wählt zwischen **Debug**, **IDE** und **Release** | — |
| **Als Projekt speichern** | macht aus einer Beispielvorschau ein eigenes Projekt | Strg+S |
| **Speichern** | schreibt alle geänderten Dateien | Strg+S |
| **Formatieren** | ordnet den Text der aktuellen Datei | Umschalt+Alt+F |
| **Mikrofon** | schaltet die Mikrofonfreigabe für den laufenden Lauf frei | — |
| **Exportieren** | lädt das Programm als eigenständige Browser-App herunter | — |
| **Handbuch** | öffnet das WasBas-Handbuch | F1 |

Die Profile sind nicht nur Kosmetik. **Debug** und **IDE** bauen den Code mit Prüfungen, die einen
Fehler mit Zeilennummer melden; ein Endlosschleifenprogramm bricht dort mit einem Limitfehler ab.
**Release** lässt es laufen. Das Ergebnis eines Programms, das normal endet, ist in allen drei Profilen
gleich.

### Vorschau mit einem Modell testen

Starte Dein Programm mit **F5**. Wähle in der Kopfzeile der Vorschau neben dem Vollbildsymbol
**Vorschau testen**. Wähle einen Anbieter und ein Modell mit Bildeingabe. Formuliere den Testauftrag
möglichst konkret, etwa „Gib 42 ein und prüfe, ob die Summe nach dem Klick auf Addieren stimmt“.

Mit **Vorschau testen** gibst Du bis zu sechs potenziell kostenpflichtige Aufrufe frei. Das Modell
erhält jeweils einen Screenshot der Programmfläche und kann dort mit virtueller Maus und Tastatur
Eingaben machen. Das Programm reagiert wie bei Deiner eigenen Bedienung. Verwende Testdaten und
prüfe vorher, ob die sichtbaren Informationen an den gewählten Anbieter gehen dürfen.
Du kannst den Test mit **Stopp** im Testbericht beenden. Ist das Programm bereits fertig,
kann das Modell noch die letzte Ausgabe beurteilen.

## Projekte und Dateien

Ein Projekt ist ein Ordner mit WasBas-Dateien. Die IDE legt alle Projekte unter dem Namen `WasBas` in
deinen Workspace, jedes in einem eigenen Ordner, zum Beispiel `WasBas/Mein Programm`. Jeder Projektordner
enthält die Datei `wasbas.json` und die `.bas`-Dateien des Programms.

`wasbas.json` benennt die **Einsprungdatei**, also die Datei, aus der das Programm startet. Ein neues
Projekt sieht so aus:

```text
{
  "entry": "src/main.bas"
}
```

Findet die IDE keinen Einsprungpunkt, sucht sie in dieser Reihenfolge: die Datei, die `wasbas.json`
nennt, dann `src/main.bas`, dann `main.bas`, und zuletzt die einzige `.bas`-Datei des Projekts. Die
Anweisungen der Einsprungdatei bilden das Programm; andere Dateien liefern Code, den das Programm über
`Import` benutzt. Ein Projekt darf höchstens **200 `.bas`-Dateien** und **2 MiB Quelltext** enthalten.
Hast du mehr, öffnet die IDE die ersten 200 und sagt es dir; der Compiler weist das Projekt dann mit
WB5003 (zu viel Quelltext) oder WB5005 (zu viele Dateien) ab.

### Dateien anlegen und verwalten

- **Neues Projekt**: das Plus neben **Projekte**. Ein Name beginnt mit Buchstabe oder Ziffer und darf
  Buchstaben, Ziffern, Leerzeichen, Punkte, Bindestriche und Unterstriche enthalten, höchstens 64 Zeichen,
  und nicht auf Punkt oder Leerzeichen enden. Die IDE legt den Ordner, `wasbas.json` und `src/main.bas`
  an. Die neue Datei beginnt mit einem Kommentar, der den Projektnamen enthält.
- **Neue Datei**: das Plus neben der Tableiste. Der Pfad muss auf `.bas` enden, Ordner trennst du mit
  `/`, zum Beispiel `src/util.bas`. Die Datei öffnet in einem neuen Tab.
- **Einzeldatei**: eine `.bas`-Datei außerhalb eines Projektordners öffnet als *Einzeldatei-Projekt*.
  Die IDE sucht den Ordner dieser Datei nicht ab; sie steht für sich allein.
- **Projektaktionen**: die drei Punkte neben einem Projekt oder ein Rechtsklick auf den Namen. Du kannst
  ein Projekt anheften, es umbenennen (**F2**, offene Änderungen bleiben erhalten), den gespeicherten Stand
  duplizieren (die Kopie enthält auch die Dateien) oder den ganzen Ordner nach einer Bestätigung in den
  Papierkorb des Desktops verschieben (**Entf**). Aus dem Papierkorb lässt er sich wiederherstellen.

### Beispiele sind Vorschauen

Jedes Beispiel öffnet **im Speicher**, ohne Ordner und ohne Datei. Du kannst es bearbeiten, starten und
exportieren. Erst **Als Projekt speichern** (Strg+S) fragt nach einem neuen Namen und legt ein echtes
Projekt mit dem aktuellen Code, dem Formularaufbau und den mitgelieferten Dateien an. In einem
schreibgeschützten Workspace laufen und exportieren Programme weiterhin, nur Speichern und Anlegen
sind gesperrt; die IDE weist dann oben auf den schreibgeschützten Arbeitsbereich hin.

## Der Editor

Der Editor ist der Bereich, in dem du Programme schreibst.

- **Farben**: Schlüsselwörter, Namen, Texte und Kommentare sind unterschiedlich gefärbt.
- **Hover**: Zeige auf einen Namen, und du siehst die Signatur eines eingebauten Befehls oder Art und Typ
  einer eigenen Deklaration.
- **Vervollständigung**: Strg+Leertaste öffnet die Liste der passenden Namen — Schlüsselwörter,
  eingebaute Befehle und alles, was im Gültigkeitsbereich liegt.
- **Gehe zur Definition**: F12 mit dem Cursor auf einem Namen springt zur Deklaration. Findet der Editor
  keine, meldet er „Keine Definition gefunden“.
- **Formatieren**: Umschalt+Alt+F ordnet die Datei. Bei Syntaxfehlern ändert der Formatierer nichts und
  verlangt stattdessen, die Fehler zu beheben.
- **Prüfen**: Der Prüfer läuft von selbst, 300 Millisekunden nach dem letzten Tastendruck. Er markiert
  die Probleme im Text und füllt die Liste **Probleme**. Der Status in der Ecke zeigt „Prüfe…“, während
  er arbeitet, danach die Anzahl der Probleme.

Ein Problem hat vier Teile: die **Schwere** (Fehler, Warnung, Information, Hinweis), den **Code** wie
WB2001, die **Meldung** und den **Ort** (Datei, Zeile, Spalte — Zeilen und Spalten zählen ab 1). Ein
Fehler verhindert den Start, eine Warnung nicht: Sie zeigt meist auf eine Variable, die nie benutzt
wird, oder auf einen gerundeten Wert. Behebe die Probleme von oben nach unten; oft verschwinden mit
dem ersten mehrere.

### Konsole, Probleme und Ausgabe

Das Panel unten hat drei Reiter, deren Inhalt beim Bearbeiten erhalten bleibt.

- **Konsole**: alles, was das Programm gedruckt hat, in der Reihenfolge des Drucks — auch das, was der
  Programmbildschirm später gelöscht hat. Darunter steht eine Zeile, wie der letzte Lauf endete:
  beendet, angehalten oder mit einem Laufzeitfehler. **Konsole leeren** leert nur die Anzeige.
- **Probleme**: alle Fehler und Warnungen des letzten Prüflaufs, mit der Anzahl im Reiter.
- **Ausgabe**: das Ergebnis des letzten Builds: Einsprungdatei, Profil, Größe in Bytes, Liste der Module
  und Importe. Vor dem ersten Build steht dort „Noch kein Build“.

Erscheint ein **Laufzeitfehler**, nennt die Konsole Nummer, Meldung und Zeile. Zwei Schaltflächen in der
Zeile helfen weiter: „Gehe zu Zeile“ setzt den Editor auf die Stelle, das Fragezeichen öffnet den
Handbucheintrag zu diesem Fehler.

## Suchen und Befehle

- **Strg+P**: Dateien, Projekte und Beispiele in einer Palette.
- **Strg+Shift+P**: dieselbe Palette, zusätzlich mit den Editorbefehlen — Suchen und Ersetzen, Gehe zu
  Zeile, Rückgängig, Wiederholen, Kommentar umschalten, Zeilenumbruch umschalten und alle
  Werkzeugleistenbefehle.
- **Strg+Shift+F**: sucht in **allen** offenen BASIC-Dateien, auch in ungespeicherten Änderungen. Die
  ersten 100 Treffer erscheinen mit Dateiname und Zeilennummer; ein Klick springt zur Stelle.
- Im Editor selbst: Strg+F öffnet die Suche, Strg+Alt+G geht zu einer Zeile, Strg+/ schaltet einen
  Kommentar um, Alt+Z schaltet den Zeilenumbruch um. Strg+Z und Strg+Y machen Änderungen in der
  aktuellen Datei rückgängig und wieder.

Mit den Pfeiltasten und der Eingabetaste wählst du in der Palette, Escape schließt sie.

## Der Formular-Designer

Die Werkzeugpalette gruppiert sichtbare Steuerelemente und Komponenten. Ziehe ein
Chart auf das Formular und füge eine DataSource in der Komponentenleiste hinzu.
Wähle das Chart als Target und ein DataGrid als GridTarget. Beide zeigen dann
ein numerisches JSON-Array. Rufe `Data1_Reload` aus einem Ereignis auf.
Settings stellt Load, Save und Value für Programmeinstellungen bereit. Die
generierten Ereignisbindungen bleiben im markierten Block. Deine Prozeduren
bearbeitest Du außerhalb dieses Blocks.

Dialog, HTTP, WebSocket, Dateiübertragung, Dokumente, Bilder, Audio und Sprache
haben explizite BASIC-Operationen. Datenbanken und Dokumente prüfen HostCan.
Der Datei-Export fragt im übergeordneten Fenster nach. Kamera und Mikrofon
fragen beim Start nach Zustimmung. TextAI, Transcription und ImageDescription
verarbeiten Daten nach Modellfreigabe lokal. Stop oder Cancel gibt laufende
Ressourcen frei. Beim Öffnen startet keine Verbindung und kein Gerät oder Modell.

Die Projekte unter `internal/wasbas/testdata/projects/measurements` und
`medianote` zeigen Datenbindung und Medienverarbeitung. Mit
`node scripts/wasbas/build-designer-examples.mjs` kannst Du sie neu erzeugen.

Der Designer ist der Weg zu einer grafischen Oberfläche. Du ziehst Steuerelemente aus der Werkzeugleiste
auf ein leeres Formular, änderst ihre Eigenschaften rechts und schreibst mit einem Doppelklick auf ein
Steuerelement die Ereignisprozedur.

Ein Formular hat bis zu **128 Steuerelemente**, Timer eingeschlossen. Alle Fenster eines Programms teilen
sich **eine** Grafikfläche für 2D und 3D.

### Vom Knopf zum Ereignis

1. Ziehe ein Textfeld, einen Knopf und eine Beschriftung aus der Werkzeugleiste auf das Formular. Die
   Namen lauten Text1, Command1 und Label1.
2. Wähle Command1 und ändere **Caption** auf *Anzeigen*. Der **Name** ist der Name, unter dem der Code
   das Steuerelement anspricht.
3. Doppelklick auf den Knopf: WasBas legt `Sub Command1_Click()` an und öffnet den Editor dort.
4. F5 startet das Programm. Der Schließen-Knopf des Formulars beendet die Ereignisschleife, Umschalt+F5
   hält das Programm an.

Der Designer schreibt seinen Code in einen gekennzeichneten Block im Einsprungfile. **Eigene Prozeduren
gehören nach außerhalb dieses Blocks.** Der Designer weigert sich, einen Block zu überschreiben, den du
von Hand geändert hast.

### Mehrere Fenster

**Fenster hinzufügen** legt ein weiteres Formular an. Jedes Fenster hat eigene Steuerelemente, ein eigenes
Design, einen eigenen Titel und eine eigene Position. In der Objektliste wählst du ein Fenster; das erste
Formular ist das Hauptfenster und bleibt im Projekt, ein ausgewähltes zweites Fenster lässt sich samt
seinen Steuerelementen entfernen, und **Rückgängig** holt beides zurück.

Zur Laufzeit verschiebst du ein Fenster am Titelleistenrand mit der Maus oder mit dem Finger. Der
Schwerpunkt auf der Titelleiste und die Pfeiltasten verschieben um acht Pixel, mit Umschalt um ein Pixel.
Der Streifen unter den Fenstern holt ein verdecktes Fenster nach vorne und öffnet ein geschlossenes
wieder; die Werte in seinen Steuerelementen bleiben erhalten. **Das Schließen des Hauptfensters beendet
die erzeugte Schleife**, ein zweites Fenster schließt nur sich selbst und lässt das Programm weiterlaufen.

### Formular-Designs

Wähle das Fenster in der Objektliste und klicke in den Eigenschaften unter **Design** auf eine der
neun Kacheln. Das Design gilt für das ganze Fenster, auch für später hinzugefügte Steuerelemente.
Beim Speichern übernimmt WasBas die Auswahl in den BASIC-Quelltext.

| Vorschaubild | Theme-Wert | Aussehen |
| --- | --- | --- |
| VB6 | `VB6` | klassische Windows-Steuerelemente; der Standard |
| AuraGo | `AuraGoDark` oder `AuraGoLight` | dunkle oder helle AuraGo-Palette |
| iOS | `iOS` | abgerundete Steuerelemente |
| Futuristisch | `Futuristic` | leuchtende Anzeige |
| Schwarzglanz | `GlossyBlack` | polierte schwarze Flächen |
| Glas | `Glass` | durchscheinendes Glas |
| Ubuntu | `Ubuntu` | dunkle Titelleiste, helle Flächen und orange Akzente |
| Amiga | `Amiga` | blaue Titelleiste, kantige Schalter und Festbreitenschrift wie auf der Workbench |

Zieh **Symbol** auf ein Formular und öffne die Eigenschaft **Symbol**. Du kannst die 100 Motive nach
Kategorie filtern oder nach Bezeichnung und BASIC-Namen suchen. Zieh das Symbol auf die gewünschte Größe.
Neue Symbole dienen zuerst nur der Anzeige. Wenn das Symbol eine Aktion auslösen soll, schalte unter
**Verhalten** die Eigenschaft **Anklickbar** ein und verknüpfe das Klickereignis. Mit
`GuiSet "Icon1", "Clickable", "0"` schaltest Du die Interaktion wieder aus. Dabei bleiben die Farben erhalten.
Wähle unter **Symbolfarbe** zwischen **Farbe**, **Schwarz** und **Weiß**. Farbe folgt dem Design
des Formulars. Schwarz und Weiß bleiben auch beim Designwechsel erhalten. Die Auswahl gilt für
das jeweilige Steuerelement, bei einer Werkzeugleiste für alle ihre Symbole.
Dieselbe Auswahl findest Du bei Fenstertiteln, Schaltflächen, Beschriftungen, Links, Kontrollkästchen,
Optionsfeldern, Rahmen, Statusleisten und Bildfeldern. Ein gültiges Bild hat Vorrang.
Bei Menüs, Werkzeugleisten, Reitern und Baumansichten wählst Du unter **Symbole** den jeweiligen Eintrag.
Mit `GuiSet "Tools1", "Icons", "open||save"` bleibt zum Beispiel der mittlere Eintrag frei.

Bestehende Formulare öffnen im klassischen VB6-Stil. Mit `GuiSet "Form1", "Theme", "Glass"` wechselst
du das Design auch zur Laufzeit; ein ausdrücklich gesetzter Farbwert hat Vorrang vor dem Theme. Das
exportierte HTML enthält alle Stile und arbeitet offline.

### Timer und Grafik

Wähle im Feld **Ereignisse** ein Ereignis und klicke **Ereignis bearbeiten**; das erste Ereignis
öffnet auch ein Doppelklick. Ein Timer mit Intervall 500 ruft seine Prozedur ungefähr zweimal pro Sekunde
auf. Interval 0 oder **Enabled** auf False pausiert ihn, und ein verborgenes Fenster pausiert seine
Timer. Ein Timer ist nur im Entwurf sichtbar.

Ein Fenster kann die gemeinsame Grafikfläche beherbergen. **Canvas2D** und **Canvas3D** nehmen je eine
2D-Ebene und eine 3D-Welt auf. Der Designer setzt den Bildschirm auf, und das Paint-Ereignis zeichnet.
**3D-Beispiel** legt in einem leeren Projekt einen rotierenden Würfel, einen Schieberegler, einen Timer und
einen Zurücksetzen-Knopf an.

## Netzwerk und Daten

WasBas kann HTTP- und WebSocket-Anfragen stellen und JSON- und XML-Dokumente bearbeiten. Dieselben
Befehle stehen in Formularprojekten und in normalen BASIC-Projekten zur Verfügung.

### Die Freigabe pro Lauf

Bevor das Programm eine Anfrage stellt, zeigt die IDE einen Dialog **Netzwerkzugriff erlauben?** an. Er
nennt die Methode und das Ziel, zum Beispiel `GET  https://example.org`. Die Freigabe gilt für **diesen
Programmlauf**, für diese Methode und dieses Ziel (den Origin); alle Pfade auf demselben Origin teilen
sie sich. Ablehnen sperrt weitere Anfragen des Laufs. Stopp und Neustart beginnen von vorn.

Die Anfrage läuft über einen eigenen Transportrahmen, nicht über AuraGo. Es gibt keine Proxy-Verbindung
und keine rohen TCP- oder UDP-Sockets.

### Die Grenzen

- Erlaubt sind **HTTPS** und **WSS**. Für **127.0.0.1** und **localhost** sind auch **HTTP** und **WS**
  erlaubt, damit du lokal testen kannst.
- Der Host, unter dem AuraGo läuft, ist als Ziel gesperrt: Das Programm kann nicht auf die
  AuraGo-Oberfläche zugreifen.
- HTTP überträgt keine Anmeldedaten und folgt keinen Weiterleitungen. Ein HTTP-Server muss anonyme
  Lesezugriffe erlauben, zum Beispiel mit `Access-Control-Allow-Origin: *`.
- Beim WebSocket-Handshake darf der Browser Cookies des Ziels mitsenden.
- URLs mit Benutzername oder Passwort, mit Ankerzeichen oder mit unerlaubtem Schema werden abgewiesen.
- Lege keine Geheimnisse in Programmcode oder exportierte Dateien.

### JSON und XML ohne Netz

Die Datenbefehle arbeiten auch ganz offline, auch im exportierten Programm. JSON-Zeiger verwenden
nullbasierte Feldnummern, XML-Elementpfade wie `/cities/city[2]` wählen das zweite passende Kind.
Dokumente sind auf **1 MiB** und **64 Ebenen** begrenzt; XML kennt keine DTD und keine Entitäten.

Netzwerkbefehle liefern eine Nummer, keinen Wert. Du wartest, bis der Lauf fertig ist, prüfst den Status
und liest den Text, dann gibst du den Griff mit `NetClose` frei. Ohne Netz — im Interpreter oder im
Server — liefern sie den Griff 0.

## Sprites, Animation und Kollisionen

`Sprite2D` bewegt ein Bild, `SpritePath` führt es entlang einer Route aus geraden Strecken und
kubischen Kurven. Bildsheets liefern mehrere Frames, die du einzeln anspringen kannst; ein Sprite lässt
sich skalieren, drehen, spiegeln und deformieren.

Die Kollisionsprüfung arbeitet mit der **Maske** des Bildes, also mit den undurchsichtigen Pixeln, nicht
mit einem Rechteck. Renderer und Maske teilen jeden Frame entlang seiner Diagonalen von oben links nach
unten rechts. Zwei Objekte gelten als überlappend, wenn ihre Kontaktfläche positiv ist; eine gemeinsame
Kante zählt nicht. Die Prüfung rechnet in Weltkoordinaten, also vor der Kamera, und bezieht Frame,
Spiegelung, Drehung und Deformation ein. Bei schneller Bewegung hilft nur ein kleineres Zeitschritt:
Prüfe jeden Zwischenstand einzeln.

Die Galerie zeigt drei Beispiele dafür: **Koi Garden** lässt einen Schwarm Fische entlang einer
Bézier-Route schwimmen, **Prism Pass** vergleicht Rümpfe Pixel für Pixel und rechnet Simulation in
Zwischenschritten, **Silk Sky** verbindet deformierte Streifen mit Lenkung, Tweens und Stößen.

## Mikrofon

Programme können Pegelwerte des Mikrofons lesen. Der Knopf **Mikrofon** in der Werkzeugleiste erscheint
erst, wenn ein laufender Build den BASIC-Befehl `MicLevel` benutzt. Er ist dann ein **vertrauenswürdiger
Klick**: Ohne Klick auf diesen Knopf fordert der Desktop nichts an. Die Freigabe gilt nur für den
aktuellen Lauf und nur für Pegelwerte, nicht für das Rohsignal.

Der Desktop schickt vier quantisierte Werte, höchstens alle 40 Millisekunden, in drei Frequenzbändern
(getrennt bei 250 Hz und 2500 Hz). Der Mikrofonstrom und einzelne Proben bleiben im Desktop; das Programm
bekommt nur die Pegel und kann sie speichern. Ohne Lauf liefert die Anzeige 0, im Interpreter −1.

## Als Browser-App exportieren

**Exportieren** macht aus deinem Projekt eine einzelne HTML-Datei, die ohne AuraGo läuft.

1. Klicke **Exportieren**. Die IDE nimmt eine Kopie des aktuellen Textes aller offenen Projektdateien,
   auch der ungespeicherten Änderungen. Dein Projekt bleibt, wie es ist.
2. Vergib einen Dateinamen und prüfe die Liste unter **Dateien einbetten**. Voreingestellt sind alle
   sichtbaren Dateien im Ordner `assets/` des Projekts. **Eine Datei darf bis zu 16 MiB groß sein, die
   Auswahl insgesamt bis zu 64 MiB.**
3. Klicke **HTML herunterladen**. Der Export baut das Programm immer im Profil **Release**, auch wenn du
   gerade in einem anderen Profil testest. Schlägt der Build fehl, stehen die Fehler unter **Probleme**.
4. Öffne die heruntergeladene Datei in einem Browser mit WasmGC. Das Programm startet von selbst.

Die Datei enthält das übersetzte Programm, die Laufzeit und die ausgewählten Dateien. Sie funktioniert
offline und lässt sich weitergeben, ohne AuraGo zu installieren. Ist ein Browser SIMD-fähig, wählt der
Export die Vektorversion; sonst die skalare.

Was **nicht** drin ist: der Quelltext, die Debug-Karten und die Spielstände. Was **drin** ist: der
Bytecode, die Konstanten und die eingebetteten Dateien. Wer die HTML-Datei bekommt, kann das lesen —
schütze Geheimnisse im Code. Gespeicherte Spiele bleiben in AuraGo; jeder Export startet mit einem
eigenen leeren Speicher im Browser.

Der Browser entscheidet über lokalen Speicher und Mikrofonzugriff bei einer Datei, die von der Platte
geöffnet wurde. Der Export läuft in einer abgeschotteten Umgebung mit strenger Content-Security-Policy.

## Die Galerie

Unter **Beispiele** liegen 40 fertige Programme in neun Gruppen. Die Gruppen kannst du auf- und zuklappen;
was du aufklappst, merkt sich der Browser. Die Suche in der Projektleiste findet auch Beispiele in
zugeklappten Gruppen.

| Gruppe | Anzahl | Was drin ist |
| --- | --- | --- |
| **GUI & Formulare** | 3 | WaveScope, Orbit Lab, Step Grid — starten sofort und zeigen den Formularaufbau |
| **Sprites & Animation** | 3 | Koi Garden, Prism Pass, Silk Sky |
| **Netzwerk & Daten** | 3 | JSON Explorer, XML Navigator, Echo Terminal |
| **Tempo & Klang** | 3 | PULSE 128, Sprite-Schwarm, Domino-Kaskade |
| **Spiele** | 6 | Snake, Sternenfänger, Prismenbrecher, Höhlenflieger, Der Leuchtturm, Glowdigger |
| **3D-Welten** | 4 | Messing-Planetarium, Neon-Stadt, Voxel-Flug, Raytracer |
| **Grafik & Simulation** | 4 | Flug in die Mandelbrot-Menge, Spiel des Lebens, Sternengarten, ZX Spectrum 48K |
| **Retro · QBasic** | 8 | klassische QBasic-Demos im Bildmodus SCREEN 13: Sternenlicht, Neon-Plasma, Inferno, Tunnelflug, Metabälle, Regenteich, Julia-Verwandlung, Vektorwürfel |
| **Algorithmen** | 6 | Primzahlsieb bis zwei Millionen, Türme von Hanoi, N-Damen-Problem, SortLab, 1.000 Stellen von Pi, Taschenrechner |

Die drei GUI-Beispiele starten von selbst; in der Ansicht **Entwurf** siehst du ihre Steuerelemente.
**PULSE 128** ist das aufwendigste Beispiel: Es rechnet 8.192 unabhängige Kurven mit SIMD, zeigt den
Fortschritt im Bild und liefert Ton, wenn du in das Bild klickst. Die acht QBasic-Demos zeichnen den
ganzen Bildschirm in jedem Frame neu; ihre Tasten sind überall gleich: `+` und `-` ändern die Detailstufe,
die Leertaste pausiert, `H` blendet die Anzeige aus, Escape beendet die Demo.

Öffnest du ein Beispiel ein zweites Mal, bleiben deine Änderungen erhalten. Alle Beispiele öffnen als
Vorschau; erst **Als Projekt speichern** macht daraus ein Projekt in deinem Workspace.

## Das WasBas-Handbuch

**WasBas Handbook** ist eine eigene App im Startmenü unter **Entwicklung**. Sie enthält das vollständige
Handbuch zur Sprache: **44 Kapitel** in fünf Teilen, dazu ein alphabetisch geteilter Referenzteil mit
24 Kapiteln und sechs Anhänge zu Übersetzungsfehlern, Laufzeitfehlern, Operatoren, Tasten, Unterschieden
zum Original QBasic und einem Glossar — sieben Teile insgesamt. Das Buch ist **nur auf Englisch**
vorhanden.

Der Editor und das Handbuch sind verbunden:

- **F1** im Editor schlägt das Wort unter dem Cursor nach. Gibt es einen Eintrag, öffnet er ihn; sonst
  sucht das Handbuch nach dem Wort und listet die Fundstellen.
- Die Fragezeichen-Schaltflächen in **Probleme** und in der Konsole öffnen den Eintrag zu einem
  Übersetzungs- oder Laufzeitfehler.
- **Handbook** in der Werkzeugleiste öffnet das Buch bei seinem ersten Kapitel.
- Im Handbuch selbst: **Strg+K** oder `/` setzt den Fokus in das Suchfeld, Alt+Links und Alt+Rechts gehen
  zurück und vor, die Seitenleiste zeigt die Teile, Kapitel und Abschnitte, und die Schaltfläche **PDF**
  öffnet das ganze Buch als PDF in einem neuen Tab.
- Der Knopf **Im Editor öffnen** bei einem Beispiel öffnet den Beispieltext in WasBas — als Vorschau, die
  du mit **Als Projekt speichern** retten kannst.

## Der Agent und das Werkzeug `wasbas`

Der Agent arbeitet mit demselben Compiler, aber ohne Browser und ohne Bildschirm. Dafür gibt es das
Werkzeug `wasbas` mit fünf Operationen:

| Operation | Was sie tut |
| --- | --- |
| `check` | übersetzt ein Programm, ohne es zu starten, und liefert alle Diagnosen mit Datei, Zeile, Spalte und Quellzeile |
| `run` | führt ein Programm headless aus; `stdin` speist `Input`, `keys` die InKey-Warteschlange, `frames` beendet ein Grafikprogramm nach so vielen Bildern, `max_steps` und `timeout_ms` begrenzen den Lauf |
| `docs` | durchsucht die Sprachreferenz nach einem eingebauten Befehl, einem Schlüsselwort oder einem Thema |
| `save` | schreibt Quelltext als `.bas`-Datei unterhalb `WasBas/`; fehlt `wasbas.json`, wird es mit dieser Datei als Einsprung angelegt |
| `open` | öffnet ein Projekt oder eine Datei in der WasBas-App |

`check`, `run` und `docs` mit Inline-Code brauchen nichts weiter. Ein `path` braucht den Virtual
Desktop, `save` und `open` zusätzlich einen schreibbaren Desktop.

Ein headless Lauf zeichnet und spielt nichts: Maus, Gamepad und Touch liefern 0, `LoadImage` und
`LoadSound` lesen nur die Dateien des Projekts, und das Netzwerk ist unerreichbar. Statt der
Pixels bekommst du das Protokoll der Zeichenbefehle, den Textbildschirm und eine Fehlerbeschreibung. Das
Werkzeug ist in [Kapitel 6](06-tools.md) aufgeführt, die vollständige Beschreibung steht in
[Kapitel 22](22-internal-tools.md).

## Fehlersuche

| Meldung | Ursache | Abhilfe |
| --- | --- | --- |
| „Übersetzung mit n Fehlern gescheitert“ | das Programm hat Übersetzungsfehler; es läuft nicht | Reiter **Probleme** öffnen und die Fehler von oben nach unten beheben |
| „Laufzeitfehler 11: Division durch null (Zeile 5)“ | das Programm ist zur Laufzeit abgestürzt | „Gehe zu Zeile“ drücken, dann den Fehler im Code beheben |
| „Der Runner ist nicht gestartet“ | der Programmrahmen im Browser kam nicht hoch | prüfen, ob die Seite geladen ist, und den Lauf erneut starten |
| „Der Runner reagierte nicht und wurde neu gestartet“ | ein Programm ohne Bremse hat auf **Stopp** nicht reagiert | das Programm mit `Sleep` oder `Flip` unterbrechbar machen |
| „Die gespeicherten Daten des Programms konnten nicht geladen oder gespeichert werden“ | der Projektspeicher ist kaputt oder nicht beschreibbar | Projekt schließen und neu öffnen; die Datei `.wasbas/save/store.json` im Projekt prüfen |
| „Mikrofon nicht verfügbar. Prüfe die Berechtigung im Browser.“ | der Browser verweigert den Mikrofonzugriff | die Berechtigung in den Browser-Einstellungen erlauben |
| „Programm anklicken, um den Ton einzuschalten“ | der Browser blockiert den Ton, bis du das Programm anklickst | ins Programm klicken |
| Der Export bricht mit „Wähle höchstens 64 MiB aus, bis zu 16 MiB pro Datei“ ab | die Auswahl der Dateien ist zu groß | einzelne Dateien abwählen |

## Grenzen und Ehrlichkeit

- **3D braucht WebGL2.** Ohne WebGL2 melden alle 3D-Befehle den Laufzeitfehler 73 mit dem Zusatz
  „3D graphics need WebGL2“. Der QB-Bildschirm läuft weiterhin auf Canvas2D.
- **Nicht unterstützte Modellformate**: Draco-Kompression, KTX2/basisu, MTL-Dateien und `.gltf`-Dateien
  mit externen Puffern oder Bildern. Solche Modelle melden Laufzeitfehler 73.
- **Kopierte Modelle**: eine Kopie eines geskelettierten Modells behält die Haut des Originals. Lade das
  Modell für eine zweite Figur erneut.
- **Ein verlorener WebGL-Kontext** ist ungetestet.
- **Native VB6-Projektdateien, COM- und ActiveX-Steuerelemente** gehören nicht zu diesem Format.
- **Sicherheitsgrenzen**: Der Export enthält Bytecode, Konstanten und die eingebetteten Dateien. Lege
  keine Geheimnisse hinein. Der Mikrofonstream bleibt im Desktop, das Netzwerk braucht eine Freigabe pro
  Lauf, und die Grenzen des Projekts liegen bei 2 MiB Quelltext und 200 Dateien.
- **Nicht gemessen**: 5.000 Sprites auf einem Desktop-Chrome, der Export in Firefox oder Safari, und die
  Größe der exportierten Datei. WasBas misst seine Leistung mit einem Benchmark-Satz, der als Messwert
  gilt, nicht als Prüfschranke.
- **Server**: Auf dem Server läuft nicht das WebAssembly, sondern ein Go-Interpreter. wazero kann die
  Module nicht laden, weil WasmGC dort nicht unterstützt wird.

## Verweise

- [WasBas](../../wasbas.md) — die technische Referenz: Compiler, Laufzeit-ABI, Netzwerk- und Sprite-Verträge,
  Profile und Messwerte.
- [WasBas-Handbuch, Kapitel 2: Die IDE](../../wasbas-manual/en/02-ide.md) — die englische Originalfassung
  des IDE-Kapitels mit denselben Schritten und Beispielen.
- [Kapitel 4](04-webui.md) — die Übersicht aller Apps des Virtuellen Desktops.
- [Kapitel 6](06-tools.md) — die Werkzeuge des Agenten, darunter `wasbas`.
- [Kapitel 22](22-internal-tools.md) — die vollständige Beschreibung des Werkzeugs `wasbas`.

---

**Vorheriges Kapitel:** [Kapitel 37: StarTrader](./37-startrader.md)
**Nächstes Kapitel:** [Kapitel 39: Forma Studio](./39-forma-studio.md)
