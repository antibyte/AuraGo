# Kapitel 50: Code Studio – die Entwicklungsumgebung im Virtual Desktop

Code Studio ist die Entwicklungsumgebung im Virtual Desktop. Du schreibst Code mit Sprachhilfe, suchst und ersetzt im ganzen
Projekt, arbeitest mit Git, startest Programme im Terminal und lässt dir von Aura helfen. Der Code liegt in einem
**Arbeitsbereich**: in einem Container, den AuraGo selbst verwaltet, oder in einem Ordner auf einem anderen Computer, den du über
SSH erreichst.

Für den Container brauchst du Docker auf dem AuraGo-Server.

## Inhalt
1. [Code Studio öffnen](#code-studio-öffnen)
2. [Aufbau](#aufbau)
3. [Arbeitsbereiche](#arbeitsbereiche)
4. [Alles über ein Suchfeld](#alles-über-ein-suchfeld)
5. [Dateien](#dateien)
6. [Editor](#editor)
7. [Suchen und Ersetzen](#suchen-und-ersetzen)
8. [Git](#git)
9. [Neues Projekt](#neues-projekt)
10. [Ausführen, Terminal und Probleme](#ausführen-terminal-und-probleme)
11. [Tests](#tests)
12. [Debuggen](#debuggen)
13. [Aura](#aura)
14. [HTML-Vorschau](#html-vorschau)
15. [Einstellungen](#einstellungen)
16. [Tastenkürzel](#tastenkürzel)
17. [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)
18. [Wenn etwas schiefgeht](#wenn-etwas-schiefgeht)

---

## Code Studio öffnen

Öffne **Code Studio** aus dem Startmenü. Beim ersten Öffnen startet AuraGo den Container. Das dauert beim allerersten Mal länger,
weil Docker das Abbild erst herunterlädt. Danach siehst du kleine Beispieldateien in Go, Python, C, JavaScript und TypeScript.

Ist keine Datei offen, steht dort die **Startseite**. Sie zeigt:

- ein Feld, in das du Aura einen Auftrag schreibst,
- die zuletzt geöffneten Dateien,
- **Starten:** was sich im Projekt ausführen lässt,
- **Arbeitsbereiche:** der Container und deine SSH-Ordner,
- **Offene Aufgaben im Code:** Stellen mit `TODO` und `FIXME`, siehe [Aufgaben im Code](#aufgaben-im-code).

Listen ohne Inhalt erscheinen nicht. Über das Haus in der linken Leiste kommst du jederzeit zurück zur Startseite.

Beim nächsten Öffnen findest du deine Tabs, die Aufteilung des Fensters und die offenen Ordner wieder, für jeden Arbeitsbereich
getrennt.

## Aufbau

- **Titelleiste:** links die Menüs und der Umschalter **Code**, **Debug** und **Review**, in der Mitte das Suchfeld, rechts Ausführen und die
  Knöpfe für die drei Bereiche rund um den Editor. Auf schmalen Fenstern stecken die Menüs hinter einem Knopf.
- **Linke Seitenleiste:** Dateien, Suche, Quellcodeverwaltung, Tests, Debug und Aufgaben. Du wechselst mit der schmalen Leiste ganz links. Ein zweiter Klick
  auf dasselbe Symbol schließt den Bereich.
- **Editor:** Tabs, darunter der Pfad der Datei mit dem Symbol am Cursor.
- **Unterer Bereich:** Terminal, Probleme, Ausgabe, Ports, Verlauf und beim Debuggen die Debug-Konsole.
- **Rechte Seitenleiste:** Aura und Vorschau.
- **Statusleiste:** Arbeitsbereich, Branch, Fehler und Warnungen, Position des Cursors, Einrückung, Sprache und Sprachserver. Die
  meisten Einträge lassen sich anklicken.

**Code**, **Debug** und **Review** sind drei Anordnungen des Fensters. **Debug** zeigt links die Debug-Ansicht und unten die Debug-Konsole, **Review** links
die Quellcodeverwaltung und unten den Verlauf. Hält ein Programm im Debugger an, wechselt das Fenster zu **Debug** und danach wieder zurück.
Code Studio merkt sich, was du in jeder Anordnung verschiebst. Ziehe die Ränder der Bereiche, um ihre Größe zu ändern, oder wähle einen Rand mit der Tabulatortaste und nimm die
Pfeiltasten.

Der **Zen-Modus** (**Strg+K**) blendet alles außer dem Code aus.

In einem schmalen Fenster und auf dem Smartphone liegen die Seitenleisten über dem Editor, und Menüs öffnen sich als Blatt am
unteren Rand.

## Arbeitsbereiche

Ein Klick auf den Eintrag ganz links in der Statusleiste oder **Datei → Arbeitsbereich wechseln…** zeigt den Container und deine
SSH-Ordner mit ihrem Zustand. Du kannst mehrere Code-Studio-Fenster öffnen und in jedem einen anderen Arbeitsbereich benutzen.

### Der Container

Der Container bringt Go, Python, Node.js, TypeScript, C und WasBas mit. Er hat **keinen Netzwerkzugriff**, bis du ihn erlaubst: unter
**Konfiguration → Virtual Desktop → Code Studio → Netzwerk erlauben**. Erst damit können `go`, `pip`, `npm` und Git etwas aus dem
Internet holen. Am schnellsten kommst du mit einem Klick auf **Netz aus** in der Statusleiste dorthin. Hast du den Zugriff erlaubt und
kommst zu Code Studio zurück, fragt es, ob es den Container ersetzen darf: Ein laufender Container bekommt sein Netzwerk erst dadurch. Wolltest
du gerade klonen, geht es danach von selbst weiter.

Benutzt du ihn eine Weile nicht, hält AuraGo ihn an (Voreinstellung: 30 Minuten). Die Statusleiste zeigt, bis wann er noch läuft. Ein
offenes Terminal hält ihn wach. Steht er still, startet er von selbst wieder, sobald du etwas tust, und was du gerade wolltest, geht danach
weiter.

Passt der Container nicht mehr zu den Einstellungen, etwa weil du den Netzwerkzugriff geändert hast, fragt Code Studio, bevor es ihn
ersetzt. Alles in `/workspace` bleibt. Laufende Programme enden, und was du außerhalb von `/workspace` installiert hast, ist danach weg.

### Ein Ordner über SSH

**Datei → Mit SSH-Ordner verbinden…** führt dich in Schritten:

1. Wähle einen Computer aus oder lege mit **Neuer Computer** einen an. **Verbindung testen** prüft den Zugang.
2. Beim ersten Mal zeigt Code Studio den **Fingerabdruck** des Computers und den Befehl, mit dem du ihn dort anzeigen lässt.
   Füge die Ausgabe in das Feld ein: Code Studio vergleicht beide. Vertraue dem Computer nur, wenn sie gleich sind.
3. Wähle den Ordner und öffne ihn.

Passwort oder Schlüssel bewahrt AuraGo in seinem Tresor auf. Meldet sich ein bekannter Computer mit einem anderen Schlüssel, öffnet
Code Studio ihn nicht und zeigt, wie du den alten Schlüssel vergisst, wenn du den Grund kennst.

Bis die Verbindung steht, arbeitest du im alten Arbeitsbereich weiter oder brichst mit **Abbrechen** ab. Eine Datei vom Desktop oder aus
dem Dateimanager öffnet sich immer in einem Fenster mit den Dateien dieses Computers.

Git, Sprachserver und Werkzeuge kommen bei einem SSH-Ordner von dem anderen Computer. Was dort fehlt, kann Code Studio nicht
benutzen.

## Alles über ein Suchfeld

**Strg+P** öffnet das Suchfeld in der Titelleiste. Es findet Dateien, Symbole und Befehle, und ein Zeichen am Anfang schränkt die
Suche ein:

| Anfang | Sucht |
|---|---|
| ohne | Dateien, Symbole und Befehle |
| `>` | Befehle (auch mit **Strg+Umschalt+P** oder **F1**) |
| `@` | Symbole in der offenen Datei |
| `#` | Symbole im ganzen Projekt |
| `:` | eine Zeile, etwa `:42` |

Bei der Symbolsuche siehst du, wie viele Repositorys schon durchsucht sind. Code Studio arbeitet jeweils bis zu acht gleichzeitig ab.
Bei unvollständigen Ergebnissen hilft ein genauerer Name.

**Enter** öffnet den Treffer, **Strg+Enter** öffnet ihn neben der jetzigen Datei. Mit **Umschalt+Enter** schickst du deine Eingabe als
Frage an Aura. Ist ein Befehl gerade nicht möglich, steht der Grund daneben.

## Dateien

- **Ein Klick** zeigt eine Datei in einem Vorschau-Tab, dessen Name kursiv ist. Der nächste Klick ersetzt sie. Ein **Doppelklick** oder
  eine Änderung hält den Tab offen.
- **Neue Datei, neuer Ordner und Umbenennen** tippst du direkt im Baum. Mit `ordner/datei.go` entsteht der Ordner gleich mit.
- **Verschieben:** Ziehe Dateien im Baum in einen anderen Ordner. Mit Strg oder Umschalt wählst du mehrere aus.
- **Kopieren:** **Strg+C** und **Strg+V** kopieren Dateien und Ordner im Baum, **Strg+X** schneidet sie aus, **Umschalt+Alt+↓** dupliziert sie. Du
  kannst auch mit gedrückter **Strg**-Taste ziehen. Alles steht auch im Kontextmenü. Einfügen geht in jedem Fenster mit demselben Arbeitsbereich.
  Fehlt etwas in der Kopie, nennt eine Meldung die Dateien.
- **Hochladen:** Ziehe Dateien von deinem Computer in den Baum oder nimm **Datei → Hochladen**. Gibt es den Namen schon, fragt Code
  Studio: ersetzen, beide behalten oder überspringen.
- **Herunterladen:** Im Kontextmenü einer Datei oder eines Ordners. Ein Ordner kommt als ZIP, auf Wunsch mit seinem Git-Verlauf.
- **Filtern:** Tippe im Baum einfach los oder nimm **Gehe zu → Dateien filtern**.
- **Nur diesen Ordner zeigen** im Kontextmenü macht einen Ordner zur Wurzel des Baums. **In diesem Ordner suchen** grenzt die Suche ein.

Farben und Buchstaben im Baum zeigen den Stand in Git: `M` geändert, `U` neu, ein Ordner trägt die Farbe seiner Dateien.

Unter dem Baum stehen zwei Abschnitte. Die **Gliederung** listet die Funktionen und Typen der offenen Datei und folgt dem Cursor. Die
**Zeitachse** zeigt die Commits der Datei und ihre gespeicherten Versionen.

### Bilder, PDF und andere Dateien

Was kein Text ist, öffnet sich im passenden Betrachter:

- **Bilder:** Das Mausrad oder zwei Finger zoomen, Ziehen verschiebt. **0** zeigt das ganze Bild, **1** die Originalgröße. Bei einem SVG
  führt **Quelltext anzeigen** zum Text.
- **PDF, Ton und Video** spielt oder zeigt Code Studio direkt im Tab, soweit der Browser das Format kennt.
- **Binärdateien:** Code Studio sagt, was es ist, und zeigt die ersten Bytes. **Sehr große Texte** und Texte, die nicht in UTF-8 geschrieben
  sind, siehst du nur zum Lesen, die großen nur am Anfang.

### Markdown-Seite und Tabelle

**Strg+Umschalt+V** oder das Auge über dem Editor zeigt neben einem Markdown-Text die fertige Seite, neben einer CSV- oder TSV-Datei eine
Tabelle. Beide folgen dem Text beim Tippen.

- In der Seite kannst du Aufgaben abhaken. Links zu Dateien im Projekt öffnen sich im Editor. Text und Seite scrollen gemeinsam, das
  lässt sich in den Einstellungen ausschalten.
- Bilder aus dem Internet lädt Code Studio erst, wenn du es erlaubst. Sonst wüsste der andere Server, dass du die Datei gerade ansiehst.
- In der Tabelle sortiert ein Klick auf den Spaltenkopf. Die Datei ändert sich dadurch nicht.

Eine Vorschau führt nichts aus, was in der Datei steht.

### Frühere Versionen

Bei jedem Speichern hebt AuraGo eine Version des Textes auf, auch wenn Aura die Datei geändert hat. Du findest sie in der **Zeitachse**.

- Ein Klick auf eine Zeile vergleicht die Version mit der Datei von jetzt, ein Klick auf einen Commit zeigt, was er geändert hat.
  Rechts steht die Datei selbst: Du kannst dort weiterschreiben oder mit dem Pfeil an einer Änderung nur diese Zeilen zurückholen.
- **Diese Version wiederherstellen** über dem Vergleich holt den ganzen alten Text zurück. Ist die Datei offen, kommt er in den Editor, und **Strg+Z** nimmt ihn
  wieder heraus.
- Aufgehoben werden bis zu 100 Versionen je Datei, 30 Tage lang. Gibt es für eine Datei keine, sagt die Zeitachse warum.
- **Datei → Lokaler Verlauf** löscht die Versionen einer Datei oder des ganzen Arbeitsbereichs. Ausschalten kannst du den Verlauf in den
  Einstellungen unter **Dateien**. Lösche ihn, wenn einmal ein Passwort in einer gewöhnlichen Datei stand.

### Gelöschtes zurückholen

Nach dem Löschen, Verwerfen und Ersetzen bietet eine Meldung **Rückgängig** an. Später geht das über **Bearbeiten → Letztes Löschen,
Verwerfen oder Ersetzen rückgängig machen**. Die Frage vor dem Löschen sagt dir vorher, was sich **nicht** zurückholen lässt. Das sind:

- Bilder und andere Binärdateien,
- Dateien über 1 MB,
- Dateien mit Zugangsdaten, etwa `.env` oder private Schlüssel,
- mehr als 200 Dateien auf einmal,
- die Commits eines Git-Repositorys, dessen Ordner du löschst.

## Editor

- **Sprachhilfe** gibt es für Go, TypeScript und JavaScript, Python, C und C++ und WasBas: Fehler beim Tippen, Vorschläge, Sprung zur
  Definition mit **Strg+Klick**, Verweise, Umbenennen und Schnellkorrekturen (siehe [Code verstehen](#code-verstehen)). Die Statusleiste zeigt, ob der Sprachserver läuft. Alle anderen Dateien
  bekommen Farben und eine Gliederung, soweit Code Studio die Sprache kennt.
- **Teilen:** **Ansicht → Rechts teilen** oder **Unten teilen** zeigt zwei Dateien oder zwei Stellen derselben Datei nebeneinander.
- **Tabs ziehen:** Ziehe einen Tab auf den Editor. Felder zeigen, wo er landet: hier, rechts oder unten. Ist der Editor schon geteilt,
  kommt er in die Hälfte, auf die du ihn ziehst. In der Tableiste änderst du die Reihenfolge. Auf einem Touchscreen hältst du den Tab
  kurz und bewegst ihn dann. Lässt du ihn ohne Bewegung los, öffnet sich sein Menü. **Esc** bricht ab.
- **Finden:** **Strg+F** sucht in der Datei, **Strg+H** ersetzt. Die Treffer sind auch an der Bildlaufleiste markiert.
- **Einrückung:** Code Studio übernimmt Leerzeichen oder Tabulatoren aus der Datei. Ein Klick auf den Eintrag in der Statusleiste
  ändert das.
- **Schriftgröße:** **Strg** und das Mausrad, **Strg++**, **Strg+-** und **Strg+0**.
- **Formatieren:** **Umschalt+Alt+F** für Go, JavaScript, TypeScript und WasBas.

Ein Punkt am Tab bedeutet: noch nicht gespeichert. Hat sich eine Datei auf der Festplatte geändert, während du daran schreibst,
überschreibt Code Studio nichts. Eine Leiste über dem Text lässt dich beide Fassungen vergleichen, den Stand der Festplatte laden oder ihn
überschreiben. Ein Fenster mit ungespeicherten Dateien fragt vor dem Schließen.

### Ungespeicherter Text

Stürzt der Browser ab oder lädst du die Seite neu, ist dein Text wieder da: Der Browser hebt etwa eine Sekunde nach dem Tippen eine
verschlüsselte Kopie auf, auch von der Nachricht für einen Commit. Der Text kommt als ungespeichert zurück, und eine Meldung bietet **Verwerfen** an. Hat sich die
Datei inzwischen geändert, fragt dich Code Studio wie sonst auch.

- Die Kopien liegen nur in diesem Browser. Sie verschwinden, sobald du speicherst oder verwirfst, spätestens nach 30 Tagen. Zusammen
  belegen sie höchstens 50 MB, dann gehen die ältesten zuerst.
- Lesen lassen sie sich nur, solange du angemeldet bist: Den Schlüssel gibt AuraGo erst nach der Anmeldung heraus, und der Browser speichert
  ihn nicht. Auch die Namen deiner offenen Dateien liegen verschlüsselt. Nach dem Abmelden bleiben die Kopien liegen und sind nach der
  nächsten Anmeldung wieder da. Unter **Einstellungen → Dateien** löschst du sie alle oder schaltest sie ab.
- Ohne Verschlüsselung hebt der Browser nichts auf. Das ist so, wenn du AuraGo in deinem Netzwerk über `http://` statt `https://` öffnest,
  wenn AuraGo keinen Tresor hat und solange der Virtual Desktop schreibgeschützt ist. Dein Text und deine offenen Tabs bleiben dann nur, bis
  du die Seite verlässt. Die Einstellungen nennen den Grund, und der Browser fragt vor dem Verlassen nach.
- Bei geschützten Dateinamen wie `.env` oder erkannten privaten Schlüsseln legt der Browser keine neue Kopie an. Speichere von Hand.
- Die Statusleiste zeigt, ob die Datei gespeichert ist, noch auf eine Sicherung wartet, im Browser gesichert ist oder keine Sicherung bekommt.

**Datei → Lokaler Verlauf → Wiederherstellungscenter** oder ein Klick auf den Speicherstatus öffnet die Suche nach Datei oder Aufgabe.
Hier vergleichst du Entwürfe, lokale Versionen und Änderungen von Aura. Die Suche zeigt bis zu 200 passende Einträge vom Server
und die Entwürfe dieses Browsers. Bei mehreren Fassungen bleiben die anderen erhalten. **Kopie speichern** legt eine eigene Datei
im selben Ordner an. **Verwerfen** entfernt nur den bestätigten Entwurf.

Beim Formatieren von JSON bleiben die Reihenfolge der Schlüssel, doppelte Schlüssel und die genaue Schreibweise von Zahlen erhalten.

### Code verstehen

Das alles kommt vom Sprachserver. Ohne ihn bleiben Farben, Gliederung und die Suche nach Symbolen in der Datei. Was ein Server nicht
kann, ist im Menü **Gehe zu** grau, und der Hinweis nennt den Grund.

- **Verweise zählen:** Über Funktionen und Typen steht, wie oft sie verwendet werden. Ein Klick auf die Zahl zeigt die Stellen. Nach dem
  Speichern wird neu gezählt.
- **Hinweise im Code:** Vor einem Wert steht klein der Name des Parameters, zum Beispiel `limit:`. In den Einstellungen kannst du auch
  Typen anzeigen lassen. Die Hinweise gehören nicht zum Text und werden nicht gespeichert.
- **Definition, Implementierung, Typ:** **F12** springt zur Definition, **Strg+F12** zur Implementierung, **Gehe zu → Gehe zur Typdefinition**
  zum Typ. Gibt es mehrere Ziele, wählst du aus einer Liste. **Alt+←** führt zurück.
- **Aufrufe:** **Umschalt+Alt+H** zeigt unten, wer die Funktion am Cursor aufruft und was sie selbst aufruft. Eine Zeile lässt sich weiter
  aufklappen, Enter springt zur Stelle.
- **Symbole im Projekt:** **Alt+T** sucht Funktionen und Typen in allen Dateien.

Hinweise und Zahlen schaltest du unter **Ansicht** oder in den Einstellungen aus.

## Suchen und Ersetzen

**Strg+Umschalt+F** sucht in allen Dateien. Die Treffer erscheinen beim Tippen, nach Dateien geordnet. Neben dem Feld schaltest du Groß-
und Kleinschreibung, ganze Wörter und reguläre Ausdrücke ein. Hinter den drei Punkten grenzt du die Suche auf Dateien ein oder nimmst
welche aus, etwa `*.go` oder `docs/`.

**Strg+Umschalt+H** öffnet das Feld zum Ersetzen. Du siehst vorher, was sich ändert, und ersetzt einen Treffer, eine Datei oder alles.
In geöffneten Dateien ändert Code Studio nur den Text im Editor. Ohne automatisches Speichern speicherst du sie selbst. Dateien, die sich seit der Suche geändert
haben, lässt es aus und nennt sie. Auch Einrückungen zählen. Bei unvollständigen Ergebnissen kannst du einzelne Treffer ersetzen.
Grenze die Suche ein, um eine ganze Datei oder alle Treffer zu ersetzen.

### Aufgaben im Code

**Ansicht → Aufgaben im Code** oder das Symbol mit den Häkchen in der linken Leiste sammelt alle Kommentare, die mit `TODO`, `FIXME`, `HACK` oder
`XXX` beginnen, nach Dateien geordnet. Aus `TODO(mia): Karte neu zeichnen` wird die Aufgabe „Karte neu zeichnen“ mit dem Namen davor.

- Ein Klick auf eine Aufgabe öffnet die Stelle. Mit den Pfeiltasten gehst du die Liste durch, mit der Leertaste zeigst du die Stelle und
  bleibst in der Liste. **Gehe zu → Nächste Aufgabe im Code** springt weiter, ohne dass die Liste offen ist.
- Oben schaltest du einzelne Stichwörter aus und wieder ein. **Strg+Klick** zeigt nur dieses eine. Das Filterfeld sucht in Text, Name und
  Pfad.
- Im Kontextmenü gibt **Aura erledigen lassen** die Aufgabe an Aura weiter. Du siehst den Text, bevor du ihn abschickst.

Nach dem Speichern liest Code Studio nur diese Datei neu. In einem Git-Repository fehlen die Dateien, die Git ignoriert. Ohne Git können
auch Aufgaben aus erzeugten Dateien dabei sein, darauf weist die Ansicht hin. Welche Stichwörter zählen, stellst du in den Einstellungen
unter **Dateien** ein.

## Git

**Strg+Umschalt+G** öffnet die Quellcodeverwaltung. Hat der Ordner noch kein Repository, legst du es dort an.

- **Vormerken:** Fahre über eine Datei und nimm das Plus. Ein Klick auf die Datei zeigt ihre Änderungen.
- **Vergleichen:** Links steht die alte Fassung, rechts die neue. Den Knopf für eine oder zwei Spalten findest du darüber, in einem schmalen
  Bereich ist es immer eine. Gehört die neue Fassung zu deiner Datei, schreibst du direkt hinein. Es ist derselbe Text wie im Editor, auch
  für **Strg+S** und **Strg+Z**. An jeder Änderung merkst du genau diese vor, nimmst sie wieder heraus oder holst die alten Zeilen zurück.
  **Alt+F5** geht zur nächsten Änderung, am Ende einer Datei zur nächsten Datei. Gleiche Zeilen sind eingeklappt, ein Klick zeigt sie.
  Unter **Git** in den Einstellungen wählst du, wie Vergleiche aussehen und ob Leerraum zählt.
- **Andere Vergleiche:** **Vergleichen mit…** im Menü einer Datei stellt zwei Dateien gegenüber. **Mit gespeichertem Stand vergleichen** im
  Menü eines Tabs zeigt, was du seit dem Speichern geändert hast. Hat etwas anderes die Datei geändert, führt **Vergleichen** in der
  Meldung dorthin: Du holst einzelne Stellen von der Festplatte in deinen Text und überschreibst dann.
- **Geänderte Zeilen:** Im Editor steht neben den Zeilennummern, was vom letzten Commit abweicht: grün für neue, blau für geänderte
  Zeilen und ein kleiner Keil, wo Zeilen gelöscht wurden. Vorgemerktes ist hohl gezeichnet. Ein Klick auf die Marke oder **Alt+F5** zeigt die
  alten Zeilen an Ort und Stelle. Von dort merkst du genau diese Änderung vor oder verwirfst sie. **Strg+Z** holt Verworfenes zurück.
  Beim Vormerken speichert Code Studio die Datei zuerst.
- **Committen:** Schreibe eine Nachricht und drücke den Knopf darunter. Er sagt immer, was er tut, etwa **2 Dateien committen**. Ist
  nichts vorgemerkt, fragt er, ob alle Änderungen in den Commit sollen. Der Knopf mit dem Funken daneben lässt Aura die Nachricht
  vorschlagen. Hast du schon etwas geschrieben, steht der Vorschlag darunter, und erst **Übernehmen** setzt ihn ein.
- **Danach** bietet derselbe Knopf den nächsten Schritt an: pushen, pullen, synchronisieren oder den Branch veröffentlichen. Vor dem
  ersten Push auf einen Branch fragt Code Studio nach. Prüfe Remote, Ziel und die Vorschau der ausgehenden Commits. Wenn sich das Ziel
  oder der lokale Commit während des Abrufs ändert, stoppt der Abgleich. Prüfe den neuen Stand, bevor du ihn erneut startest.
- **Prüfen lassen:** Die Lupe mit dem Funken neben **Vorgemerkt** und **Änderungen** lässt Aura diese Änderungen lesen. Was ihr auffällt,
  steht im Bereich **Prüfung** und als Funke neben der Zeile. Ein Klick darauf zeigt den Hinweis mit **Beheben**, **Fragen** und
  **Ausblenden**. Die Hinweise wandern mit ihrer Zeile und sagen, wenn du sie inzwischen geändert hast. Aura ändert dabei nichts.
- **Pull Request:** **Aus diesem Branch vorbereiten** lässt Aura Titel und Text schreiben. Du änderst beides, wie du willst. Der Knopf
  darunter kopiert den Text und öffnet die Seite von GitHub, GitLab oder Gitea. Den Pull Request erstellst du dort selbst.
- **Branches:** Ein Klick auf den Branch in der Statusleiste wechselt ihn oder legt einen neuen an.
- **Stashes:** **Änderungen stashen** legt deine Änderungen beiseite. Die Liste unter den Dateien bringt sie zurück.
- **Merge und Rebase** stehen im Menü der Ansicht (**…**) und im Kontextmenü eines Commits. Vorher sagt dir Code Studio, welche Commits
  dazukommen oder neu gemacht werden, und warnt dich, wenn ein Teil davon schon auf einem Server ist.
- **Cherry-Pick und Revert:** Wähle im Verlauf einen oder mehrere Commits aus, mit **Strg** oder **Umschalt**. Das Kontextmenü übernimmt ihre
  Änderungen in deinen Branch oder nimmt sie mit neuen Commits zurück.
- **Konflikte:** Bleibt einer dieser Schritte an Konflikten hängen, zeigt die Ansicht die betroffenen Dateien und die Knöpfe zum Fortsetzen,
  Auslassen oder Abbrechen. Ein Klick auf eine Datei öffnet sie im Editor. Beide Fassungen sind dort farbig und nach ihren Branches benannt. Über
  jedem Konflikt behältst du die eine, die andere oder beide, oder du vergleichst sie nebeneinander. Du kannst den Text auch von
  Hand ändern. Die Leiste über dem Editor zählt, was noch offen ist. Ist nichts mehr offen, drückst du **Als gelöst markieren**. Hat eine
  Seite die Datei gelöscht, wählst du dort, ob sie bleibt.
- **Verlauf:** Der Bereich **Verlauf** unten zeichnet die Commits aller Branches als Graph, mit Branches und Tags daran. Der offene
  Kreis ist der aktuelle Commit, darüber stehen deine offenen Änderungen. Ein Klick zeigt einen Commit daneben: Nachricht, Dateien und
  Vorgänger. Ein Klick auf eine Datei öffnet ihre Änderung. Ein Rechtsklick auf den Commit checkt ihn aus oder legt dort einen Branch oder
  ein Tag an.
- **Commits finden:** Die Lupe im Verlauf sucht nach Nachricht oder Hash und filtert nach Autor und Branch. **Verlauf der Datei** steht im
  Menü jeder Datei und zeigt nur ihre Commits. **Esc** zeigt wieder alle.
- **Letzten Commit korrigieren:** Im Menü der Ansicht (**…**) holt **Letzten Commit korrigieren** die Nachricht zurück ins Feld.
  Vorgemerkte Dateien kommen dazu. **Letzten Commit zurücknehmen** löst ihn auf, seine Dateien bleiben vorgemerkt. Beides geht nur, solange der Commit
  auf keinem Server ist.
- **Tags und Remotes** verwaltest du im selben Menü.
- **Programme eines Projekts:** Ein Repository kann Git eigene Programme starten lassen. Code Studio zeigt dir ihre Befehle und startet sie zum
  Anzeigen von Änderungen erst, wenn du sie erlaubst. Erlaube nur, was du kennst. Bis dahin kann eine Datei geändert aussehen, obwohl sie es
  nicht ist. Beim Vormerken, Wechseln und Committen startet Git sie wie im Terminal auch ohne diese Erlaubnis. Ändern sich die Befehle, fragt
  Code Studio neu, aber nicht, wenn sich ein Skript ändert, das sie starten. Deine Antwort änderst du oben in der Quellcodeverwaltung.
  Liest das Repository eine Datei mit weiteren Git-Einstellungen, steht sie auch in der Liste. Sie kann sich jederzeit ändern und neue
  Programme nennen. Deshalb zeigt Code Studio dann bis zu deiner Zustimmung gar keine Änderungen. Eine Erlaubnis endet, wenn du den Ordner in
  Code Studio löschst, verschiebst, ersetzt oder neu anlegst.
- **Autor einer Zeile:** Ruht der Cursor, steht hinter der Zeile, wer sie wann in welchem Commit geändert hat. Ein Klick darauf
  zeigt den Commit. **Git: Blame ein-/ausblenden** schreibt das links neben alle Zeilen.

Enthält der Arbeitsbereich mehrere Repositories, wählst du das aktive im Kopf der Ansicht. Es folgt der offenen Datei.

Code Studio spricht nur dann mit einem anderen Server, wenn du es verlangst. Aus dem Container heraus geht das erst mit erlaubtem
Netzwerkzugriff.

## Neues Projekt

**Datei → Neues Projekt…** legt ein fertiges kleines Programm an, das sofort läuft und Tests hat. Zur Wahl stehen ein Webdienst in Go, eine
Web-App ohne Pakete, ein Python-Programm, eine Desktop-App für AuraGo und ein Programm in WasBas. Du gibst einen Namen ein und kannst gleich
ein Git-Repository anlegen lassen. Danach nennt eine Karte die nächsten Schritte: starten, testen, Dateien öffnen.

Die **Desktop-App** liegt sofort als eigenes Fenster auf deinem Desktop. Nach einer Änderung nimmst du **Veröffentlichen und öffnen** im Menü
neben dem Startknopf. Verlangt die App dann mehr Rechte als vorher, siehst du sie und entscheidest.

**Datei → Repository klonen…** holt ein Repository von einer HTTPS- oder SSH-Adresse. Du kannst dabei weiterarbeiten. Nichts daraus startet von
selbst. Braucht der Server eine Anmeldung oder kennt SSH ihn noch nicht, bereitet Code Studio den Befehl im Terminal vor, und du schickst ihn
dort selbst ab. Zugangsdaten gibst du nur dort ein. Der Container braucht zum Klonen Netzwerkzugriff.

## Ausführen, Terminal und Probleme

Der grüne Pfeil in der Titelleiste startet, was daneben steht. Der Pfeil nach unten zeigt die Auswahl: die offene Datei, Skripte aus
`package.json`, Ziele aus dem `Makefile`, Programme unter `cmd/` und deine eigenen Starteinträge. Ein Klick auf einen Eintrag wählt ihn nur
aus, das kleine Dreieck daneben startet ihn. **F5** speichert zuerst alle geänderten Dateien und startet dann die Auswahl. Läuft sie schon,
startet F5 sie neu. **Umschalt+F5** stoppt sie.

Die offene Datei lässt sich mit Go, Python, JavaScript, TypeScript, C und WasBas ausführen, mit Rust nach dem Einrichten.
Ein Shell-Skript läuft mit der Shell und den Optionen aus seiner ersten Zeile (`#!/bin/bash -e`), ohne diese Zeile mit `bash`.
Eine Go-Datei startet das Programm ihres Ordners mit allen Dateien, die dazugehören. Bei einer Testdatei laufen ihre Tests.

Jedes gestartete Programm hat unten im Terminal seine eigene Zeile. Es läuft weiter, wenn du die Seite neu lädst oder das Fenster schließt, und du
findest es beim nächsten Öffnen wieder. Mit dem Programm endet auch, was es im Hintergrund gestartet hat. Ist es abgestürzt, steht der Grund oben an seiner Ausgabe, die Stelle unter **Probleme**, und **Mit Aura
beheben** gibt beides weiter.

### Starteinträge

**Neuer Starteintrag…** im Menü neben dem Startknopf speichert einen Befehl mit Ordner und Umgebungsvariablen. Du legst auch fest, was passiert, wenn
er schon läuft und wenn ein Port antwortet. Die Einträge stehen in `.code-studio/run.json` im Projekt, also auch im Repository. Trage dort keine
Passwörter ein.

Einen Eintrag, der aus dem Projekt stammt, zeigt Code Studio vor dem ersten Start mit Befehl, Ordner und Variablen. Hat er sich seit deinem letzten
Start geändert, fragt es noch einmal.

### Wenn etwas fehlt

Fehlen Pakete, eine virtuelle Umgebung oder ein Werkzeug, steht das vor dem Start da, mit dem Befehl zum Installieren. Er läuft erst, wenn du
klickst. **Ausführen → Werkzeuge des Arbeitsbereichs** zeigt, was vorhanden ist und was das Projekt braucht. Rust lässt sich dort einrichten, es
gehört nicht zum Container. `sudo`, bun, uv und Poetry gibt es im Container nicht.

Gibt es für den Container ein neueres Image, bietet Code Studio **Arbeitsbereich erneuern…** an. Deine Projekte bleiben. Programme, Anmeldungen und
SSH-Schlüssel, die du außerhalb von `/workspace` abgelegt hast, gehen dabei verloren.

### Server und Ports

Startet dein Programm einen Server, meldet Code Studio den Port und zeigt die Seite in der rechten Seitenleiste. Der Reiter **Ports** unten listet
alle auf. Die Vorschau lädt neu, sobald der Server nach einem Neustart wieder antwortet.

Die Seite läuft abgeschottet von AuraGo. Je nachdem, wie du AuraGo geöffnet hast, funktionieren Anmeldungen, gespeicherte Daten und Web Worker in
der Vorschau nicht. Das kleine **i** nennt den Grund und den Weg zu einer vollständigen Vorschau. `alert()` und `print()` zeigen ihre Fenster nur
in einem eigenen Browser-Tab. Der Port selbst ist im Netzwerk nicht offen, die Seite erreichst du
nur über AuraGo.

### Terminal, Probleme und Ausgabe

- **Terminal** (**Strg+Ö**, auf englischen Tastaturen **Strg+\`**): Mehrere Terminals stehen als Liste daneben, du kannst sie umbenennen und
  teilen. Ein Dateipfad in der Ausgabe öffnet mit **Strg+Klick** die Datei. Mehrzeiligen Text zeigt Code Studio vor dem Einfügen, wenn die Shell ihn sonst sofort ausführen würde.
  Endet die Verbindung, steht der Grund im Terminal.
- **Probleme** (**Strg+Umschalt+M**) sammelt, was Sprachserver und Prüfungen melden, nach Dateien geordnet. **Prüfungen ausführen** startet
  die Werkzeuge der Sprache, etwa `go vet` oder `tsc`. **F8** springt zum nächsten Problem. **Mit Aura beheben** gibt es an jedem Problem, im
  Menü an der Zeile (**Strg+.**) und für die Ausgabe einer fehlgeschlagenen Prüfung.
- **Ausgabe** (**Strg+Umschalt+U**) zeigt, was Prüfungen und Formatierer geschrieben haben.

## Tests

Der Kolben in der linken Leiste zeigt die Tests des Projekts, nach Dateien geordnet. Code Studio findet sie in Go, JavaScript und TypeScript (Node,
Vitest, Jest), Python (pytest, unittest) und Rust.

- **F4** führt den Test am Cursor aus, **Umschalt+F4** wiederholt die fehlgeschlagenen. Über jedem Test steht im Code ein Knopf dafür.
- Schlägt ein Test fehl, stehen erwarteter und erhaltener Wert an der Zeile und auf der Seite des Tests nebeneinander, dazu ein Vergleich,
  die Stelle und **Mit Aura beheben**.
- **Tests beim Speichern ausführen** startet nach jedem Speichern die Tests, die zur Datei gehören.
- **Ohne Ergebnis** heißt: Der Test steht im Code, das Werkzeug hat ihn in diesem Lauf aber nicht genannt.

## Debuggen

Code Studio debuggt Go, Python, JavaScript und TypeScript. Das Programm hält dort an, wo du willst, und du siehst, was in den Variablen ist.

### Ein Programm debuggen

- Klicke links neben eine Zeilennummer. Der rote Punkt ist ein **Haltepunkt**. Dann klickst du in der Titelleiste auf den Käfer oder drückst
  **Strg+Umschalt+F5**. Der Käfer debuggt, was auch der Startknopf ausführen würde. Der Pfeil daneben und **Ausführen → Wählen, was debuggt wird…**
  zeigen alles, was geht, und bei den anderen Einträgen den Grund.
- **Test am Cursor debuggen** gibt es im Menü eines Tests und in der Ansicht **Tests**.
- Hast du keinen Haltepunkt gesetzt, bietet die Debug-Ansicht **Am Anfang anhalten** an.

Vor dem Start speichert Code Studio alle geänderten Dateien. Programme, die du in Go debuggst, übersetzt es dafür eigens, beim ersten Mal dauert
das länger. In einem Arbeitsbereich lassen sich zwei Programme zugleich debuggen, in ganz AuraGo vier.

**Ein Programm hat beim Debuggen keine Eingabe.** Fragt es im Terminal nach etwas, bekommt es keine Antwort. Starte es dafür ohne Debugger.
WasBas-Programme lassen sich nicht debuggen.

### Haltepunkte

| Taste | Wirkung |
|---|---|
| `F9` | Haltepunkt in der Zeile setzen oder entfernen |
| `Umschalt+F9` | Haltepunkt bearbeiten |

Mit der rechten Maustaste auf eine Zeilennummer, auf dem Handy mit einem langen Druck, bestimmst du mehr:

- **Bedingung:** Das Programm hält nur an, wenn der Ausdruck wahr ist, zum Beispiel `preis > 100`.
- **Anzahl:** `5` hält nur beim fünften Mal an, `>8` ab dem neunten Mal, `%4` jedes vierte Mal.
- **Logtext:** Der Text steht in der Debug-Konsole, und das Programm läuft weiter. Werte schreibst du in geschweifte Klammern: `Preis ist {preis}`.

In der Debug-Ansicht stehen alle Haltepunkte. Dort schaltest du sie einzeln oder zusammen aus, setzt einen auf den Namen einer Funktion und legst mit
**Bei Fehlern anhalten…** fest, ob das Programm auch bei Fehlern stehen bleibt. Ein leerer Kreis bedeutet: Hier hält das Programm nicht an. Der
Grund steht im Hinweis.

### Schritt für Schritt

| Taste | Wirkung |
|---|---|
| `F5` | Weiterlaufen bis zum nächsten Halt |
| `F10` | Diese Zeile ausführen und in der nächsten anhalten |
| `F11` | In die Funktion hineingehen, die in der Zeile aufgerufen wird |
| `Umschalt+F11` | Den Rest der Funktion ausführen und danach anhalten |
| `Strg+F10` | Bis zum Cursor weiterlaufen |
| `Strg+Umschalt+F5` | Neu starten |
| `Umschalt+F5` | Beenden |

Belegt dein Browser **F11** selbst, nimm **Strg+F11** oder die Knöpfe der Leiste.

Hält das Programm an, zeigt die Debug-Ansicht links die **Variablen**, deine Ausdrücke unter **Überwachen** und die **Aufrufliste**. Ein Klick in der
Aufrufliste zeigt die Werte an jener Stelle. Mit **F2** änderst du einen Wert, und das Programm rechnet damit weiter. In der **Debug-Konsole**
unten liest du die Ausgabe und wertest Ausdrücke aus. Beides kann im Programm etwas verändern, denn es läuft wirklich.

**Diesen Halt erklären** gibt Aura die Stelle, die Aufrufliste und die Werte, die du siehst. Passwörter und Schlüssel, die Code Studio erkennt,
werden dabei verdeckt.

Die Debugger gehören zum Container. In einem SSH-Ordner müssen sie auf dem anderen Computer installiert sein. Fehlt einer, nennt Code Studio den Befehl
dafür.

### Werte im Code beim Debuggen

Hält ein Programm an, steht die Zeile auf goldenem Grund. Hinter den Zeilen davor siehst du, was in den Variablen ist. Es sind die Werte, die
die Debug-Ansicht geladen hat: Ist sie zu, stehen auch im Code keine. Abschalten kannst du das in den Einstellungen unter **Werte im Code
zeigen**.

- Bleibt der Mauszeiger auf einem Namen stehen, zeigt Code Studio seinen Wert zum Ausklappen. Auf dem Handy tippst du den Namen an. Gefragt
  wird nur nach Namen und ihren Feldern, nie nach einem Aufruf oder einer Zuweisung. Trotzdem kann das Lesen selbst Code ausführen, wenn ein
  Feld in Wahrheit eine Funktion ist, etwa ein Getter in JavaScript oder eine `@property` in Python.
- Die Leiste im Editor hat die Knöpfe zum Weiterlaufen und für einzelne Schritte. Hältst du einen Schritt gedrückt, geht es Zeile für Zeile weiter.
- Stürzt das Programm ab, steht unter der Zeile eine Karte mit der Meldung. **Mit Aura beheben** schlägt eine Änderung vor.
- Quelltext aus Bibliotheken öffnet sich zum Lesen. Haltepunkte kannst du auch dort setzen.

## Aura

**Strg+Umschalt+A** öffnet Aura in der rechten Seitenleiste. Schreibe einen Auftrag oder nimm einen der fertigen: **Erklären**, **Tests erzeugen**,
**Kommentare erzeugen** und **Refaktorieren**. Aura kann Dateien im Arbeitsbereich lesen und ändern und Befehle ausführen. Du siehst jeden
Schritt, und bei Rückfragen antwortest du direkt im Gespräch.

- Mit deiner Nachricht gehen die offene Datei und deine Auswahl mit. Der Chip über dem Feld zeigt das. Ein Klick darauf lässt die
  Datei weg.
- Code in einer Antwort kannst du kopieren oder am Cursor einfügen. Bei **Refaktorieren** und **Kommentare erzeugen** ersetzt
  **Übernehmen** die Stelle im Editor. **Strg+Z** nimmt es zurück.
- **Stopp** beendet die Antwort. Was schon geschehen ist, bleibt.

### Was Aura geändert hat

Hat Aura Dateien geändert, zeigt eine Karte im Gespräch, welche es sind.

- **Prüfen** öffnet jede Datei als Vergleich mit dem Stand vor dem Auftrag. Einzelne Änderungen nimmst du dort zurück.
- **Behalten** schließt die Sache ab.
- **Zurücksetzen** bringt die Dateien auf den Stand vor dem Auftrag. Angelegte Dateien werden gelöscht, gelöschte kommen zurück. Im Menü
  einer Zeile geht das auch für eine Datei allein.

Was du selbst geschrieben hast, geht dabei nicht verloren. Ungespeicherter Text bleibt in seinem Tab. Hast du eine Datei nach dem Auftrag
geändert, fragt Code Studio nach und legt deine Fassung vorher in die Zeitachse. Gibt es von einer Datei keine Kopie, etwa weil sie zu groß
ist, bleibt sie, wie sie ist, bis du sie ausdrücklich ankreuzt. Lässt sich eine Datei nicht zurücksetzen, steht der Grund in ihrer Zeile.

### Das Sprachmodell

Welches Sprachmodell Aura benutzt, stellst du in den Einstellungen ein. Die Auswahl gilt für den Assistenten auf dem ganzen Desktop.

## HTML-Vorschau

**Strg+Umschalt+V** zeigt die offene HTML-Datei in der rechten Seitenleiste und lädt sie nach dem Speichern neu. Du kannst die Größe eines
Smartphones, eines Tablets oder eines Bildschirms wählen und die Seite in einem eigenen Browser-Tab öffnen. Meldet die Seite Fehler,
stehen sie darunter, und **Aura fragen** legt sie als Auftrag bereit.

Die Seite läuft abgeschottet: Sie kommt weder an deine Anmeldung noch an andere Fenster. Einzelne Dateien dürfen bis zu 25 MB groß sein.

## Einstellungen

**Strg+,** öffnet die Einstellungen als Tab. Sie wirken sofort, lassen sich durchsuchen und einzeln oder zusammen zurücksetzen.

| Abschnitt | Was du einstellst |
|---|---|
| Darstellung | Farbschema des Codes, Schrift, Größe, Zeilenhöhe und Dichte |
| Editor | Einrückung, Tabulatorbreite, Zeilenumbruch, Marken an geänderten Zeilen, Autor der Zeile, Code-Intelligenz, Hinweise im Code und Zahl der Verweise |
| Dateien | automatisch speichern, ungespeicherten Text aufheben, beim Speichern formatieren, Leerzeichen am Zeilenende entfernen, letzte Zeile abschließen, Stichwörter für Aufgaben im Code, lokaler Verlauf, SVG-Dateien, Bildhintergrund und gemeinsames Scrollen |
| KI | das Sprachmodell von Aura, dazu, was sie zu sehen bekommt |
| Tastatur | die Übersicht aller Tastenkürzel |

Die Farben rund um den Code kommen vom Theme des Desktops.

## Tastenkürzel

**?** zeigt alle Tastenkürzel mit Suche, so wie sie auf deiner Tastatur stehen. Die Tabelle gilt für eine deutsche Tastatur.

| Taste | Wirkung |
|---|---|
| **Suchfeld und Navigation** | |
| `Strg+P` | Gehe zu Datei |
| `Strg+Umschalt+P`, `F1` | Befehlspalette |
| `Strg+Umschalt+O` | Gehe zu Symbol in der Datei |
| `Alt+T` | Gehe zu Symbol im Projekt |
| `Strg+G` | Gehe zu Zeile |
| `Alt+←`, `Alt+→` | Zurück, Vorwärts |
| `F8`, `Umschalt+F8` | Nächstes, voriges Problem |
| `F12`, `Strg+F12` | Zur Definition, zur Implementierung |
| `Alt+F5`, `Umschalt+Alt+F5` | Nächste, vorige Änderung seit dem letzten Commit |
| `Umschalt+F12` | Alle Verweise suchen |
| `Umschalt+Alt+H` | Aufrufe anzeigen |
| **Dateien und Tabs** | |
| `Strg+Alt+N` | Neue Datei |
| `Strg+O` | Datei öffnen |
| `Strg+S` | Speichern |
| `Alt+W` | Tab schließen |
| `Umschalt+Alt+T` | Geschlossenen Tab wieder öffnen |
| `Strg+Umschalt+E` | Tab wechseln |
| `F2`, `Entf` | Im Baum: umbenennen, löschen |
| `Strg+C`, `Strg+X`, `Strg+V` | Im Baum: kopieren, ausschneiden, einfügen |
| `Umschalt+Alt+↓` | Im Baum: duplizieren |
| **Bearbeiten** | |
| `Strg+Z`, `Strg+Y` | Rückgängig, Wiederholen |
| `Strg+F`, `Strg+H` | In der Datei suchen, ersetzen |
| `F3`, `Umschalt+F3` | Nächster, voriger Treffer |
| `Strg+Umschalt+F`, `Strg+Umschalt+H` | In allen Dateien suchen, ersetzen |
| `Strg+F3`, `Strg+Umschalt+F3` | Nächster, voriger Suchtreffer |
| `Strg+#` | Zeilenkommentar umschalten |
| `Strg+D` | Nächste gleiche Stelle auswählen |
| `Strg+Klick` | Zur Definition springen, wenn der Sprachserver läuft, sonst einen Cursor hinzufügen |
| `Alt+Klick` | Cursor hinzufügen |
| `Alt+↑`, `Alt+↓` | Zeile verschieben |
| `Umschalt+Alt+↑`, `Umschalt+Alt+↓` | Zeile kopieren |
| `Strg+Umschalt+K` | Zeile löschen |
| `Strg+Umschalt+ß`, `Strg+Umschalt+´` | Einklappen, Ausklappen |
| `Umschalt+Alt+F` | Dokument formatieren |
| `F2`, `Strg+.` | Symbol umbenennen, Schnellkorrektur |
| **Ansicht** | |
| `Strg+B`, `Strg+J`, `Strg+Alt+B` | Linke Seitenleiste, unterer Bereich, rechte Seitenleiste |
| `Strg+Umschalt+G` | Quellcodeverwaltung |
| `Strg+Umschalt+A` | Aura |
| `Strg+Umschalt+V` | Vorschau für HTML, Markdown, CSV und SVG |
| `Strg+Ö` | Terminal |
| `Strg+Umschalt+M`, `Strg+Umschalt+U` | Probleme, Ausgabe |
| `Strg+<` | Geteilten Editor umschalten |
| `Strg+K` | Zen-Modus |
| `Strg++`, `Strg+-`, `Strg+0` | Schrift größer, kleiner, zurücksetzen |
| `Strg+,` | Einstellungen |
| **Ausführen** | |
| `F5`, `Umschalt+F5` | Auswahl starten oder neu starten, stoppen |
| `F4`, `Umschalt+F4` | Test am Cursor ausführen, fehlgeschlagene Tests wiederholen |
| `Strg+Umschalt+F5` | Debuggen |
| `F9`, `Umschalt+F9` | Haltepunkt setzen oder entfernen, bearbeiten |
| `F10`, `F11`, `Umschalt+F11` | Beim Debuggen: Schritt darüber, hinein, heraus |
| `Strg+F10` | Beim Debuggen: bis zum Cursor weiterlaufen |

Im Terminal gehören die Tasten der Shell. Dort wirken weiter `Strg+J`, `Strg+P`, `F5`, der Zoom, die Taste des Terminals und fast alles
mit Strg und Umschalt oder Strg und Alt. Auf einem Mac nimmst du die Befehlstaste, wo hier Strg steht.

## Datenschutz und Sicherheit

- **Der Container** hat keinen Zugriff auf Docker und keine besonderen Rechte. Das Netzwerk ist aus, bis du es erlaubst.
- **Nichts startet von selbst.** Code Studio führt nichts aus einem Projekt aus, das du nicht gestartet hast. Vor dem ersten Start eines Eintrags aus
  `run.json` siehst du, was er ausführt.
- **Zugangsdaten in der Ausgabe** eines Programms verdeckt Code Studio, bevor Aura sie zu sehen bekommt, soweit es sie erkennt.
- **Was Aura sieht:** Deine Nachricht, die offene Datei und deine Auswahl gehen an das eingestellte Sprachmodell. Läuft es bei einem
  Anbieter im Internet, sieht dieser sie auch. Dateien mit Zugangsdaten, etwa `.env` oder private Schlüssel, geben die Dateiwerkzeuge
  nicht heraus. Für eine Prüfung, eine Commit-Nachricht oder einen Pull Request gehen die Änderungen mit, um die es geht, ohne solche
  Dateien. Ein Shell-Befehl, den Aura ausführt, kann sie trotzdem ausgeben. Was sie nie sehen darf, gehört nicht in den
  Arbeitsbereich.
- **Zugangsdaten** für SSH liegen im Tresor von AuraGo, nicht im Browser.
- **Ungespeicherter Text** liegt als verschlüsselte Kopie in deinem Browser (siehe [Ungespeicherter Text](#ungespeicherter-text)). Wer deinen
  Browser benutzt, kann ihn nur lesen, wenn du noch angemeldet bist.
- **Schreibgeschützt:** In einem schreibgeschützten Virtual Desktop kannst du lesen und suchen. Speichern, Terminal, Ausführen, Aura und
  alles, was Git ändert, sind gesperrt.

## Wenn etwas schiefgeht

- **Der Container startet nicht:** Läuft Docker auf dem AuraGo-Server? In einer Docker-Installation muss der Socket-Proxy das Herunterladen
  von Abbildern und das Ausführen von Befehlen erlauben, siehe [Docker-Installation](../../docker_installation.md). Die Leiste oben
  nennt den Grund. **Erneut versuchen** startet ihn noch einmal, und SSH-Ordner kannst du solange benutzen.
- **`npm install`, `pip install` oder Git finden keinen Server:** Der Netzwerkzugriff ist aus. Die Statusleiste zeigt dann **Netz aus**. Ein Klick
  darauf führt zur Einstellung, und wenn der Zugriff schon erlaubt ist, zum Ersetzen des Containers.
- **Keine Vorschläge beim Tippen:** Klicke in der Statusleiste auf den Sprachserver. Dort steht der Grund. In einem SSH-Ordner muss er auf
  dem anderen Computer installiert sein.
- **Ein Befehl ist grau:** Fahre mit der Maus darüber. Der Hinweis nennt den Grund.
- **Aura antwortet nicht:** Prüfe unter **Konfiguration**, ob ein Provider für das Sprachmodell eingetragen ist.
- **Kopieren klappt nicht:** Der Browser erlaubt es nur über HTTPS oder auf `localhost`.

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop und die App-Übersicht
- [Kapitel 7](07-configuration.md) — Konfiguration und Provider
- [Kapitel 14](14-security.md) — Rechte und Read-only-Modus
- [Kapitel 38](38-wasbas.md) — die Sprache WasBas
- [Docker-Installation (Deep Dive)](../../docker_installation.md) — Container und Socket-Proxy

---

**Vorheriges Kapitel:** [Kapitel 49: HomeDash](./49-homedash.md)
