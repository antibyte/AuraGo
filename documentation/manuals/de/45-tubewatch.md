# Kapitel 45: TubeWatch — YouTube-Kanäle beobachten und archivieren

TubeWatch ist eine App des Virtuellen Desktops. Sie beobachtet YouTube-Kanäle, die du ausgewählt
hast, und legt deren neue Videos in einer Liste ab — ohne Google-Anmeldung, ohne YouTube-API-Schlüssel
und ohne eigenen Dienst. Der AuraGo-Server liest den öffentlichen Feed jedes Kanals; dein Browser lädt
dabei nichts von YouTube.

Je Kanal entscheidest du, was passiert: **Nur auflisten**, **Benachrichtigen** oder **Zusammenfassen**.
Im letzten Fall holt TubeWatch ein Transkript und lässt das konfigurierte LLM eine Zusammenfassung
schreiben, die du in der App liest — und die du auf Wunsch an einen deiner eigenen Kanäle zugestellt
bekommst.

TubeWatch läuft wie jede andere Desktop-App im Browser, arbeitet aber serverseitig weiter, auch wenn du
das Fenster schließt. Die App hat keinen eigenen Konfigurationsschalter: Sie läuft, sobald der Virtual
Desktop läuft (`virtual_desktop.enabled`), und sie folgt diesem Schalter auch im laufenden Betrieb:
Einschalten startet TubeWatch, Ausschalten beendet es. Ihre Daten liegen in `tubewatch.db` im
Datenverzeichnis deiner
Installation, die Vorschaubilder daneben in `tubewatch/thumbs/`.

## Inhaltsverzeichnis

1. [Öffnen und starten](#öffnen-und-starten)
2. [Die Oberfläche auf einen Blick](#die-oberfläche-auf-einen-blick)
3. [Kanäle anlegen und verwalten](#kanäle-anlegen-und-verwalten)
4. [Die Videoliste: Suche und Statusfilter](#die-videoliste-suche-und-statusfilter)
5. [Neue Videos und Benachrichtigungen](#neue-videos-und-benachrichtigungen)
6. [Von LLM geschriebene Zusammenfassungen](#von-llm-geschriebene-zusammenfassungen)
7. [Zustellung an einen Kanal](#zustellung-an-einen-kanal)
8. [Listen importieren](#listen-importieren)
9. [Speicherung und Datenhaltung](#speicherung-und-datenhaltung)
10. [Das Agentenwerkzeug tubewatch](#das-agentenwerkzeug-tubewatch)
11. [Konfiguration](#konfiguration)
12. [Grenzen](#grenzen)
13. [Fehlersuche](#fehlersuche)
14. [Verweise](#verweise)

---

## Öffnen und starten

TubeWatch ist fester Bestandteil des Virtual Desktop und hat keinen Schalter. Aktiviert ist sie, sobald
der Virtual Desktop läuft (`virtual_desktop.enabled`); schaltest du den Desktop im laufenden Betrieb ein
oder aus, startet oder endet TubeWatch mit.

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü unter **Medien** findest du **TubeWatch**. |
| 3 | Klicke auf **+ Kanal hinzufügen**, trage einen Kanal ein und drücke **Kanal suchen**. |
| 4 | Prüfe Namen und Bild, wähle den Modus und lege fest, ob Shorts mitgezählt werden. |

Die App ist eine normale Desktop-App: Sie erscheint im Taskbar und wird wie jede andere eingebaute App
dauerhaft angeboten. Sie darf Desktop-Benachrichtigungen senden — das ist die einzige Berechtigung, die
sie im App-Manifest trägt.

### Was TubeWatch braucht

- **Kein Google-Konto, kein API-Schlüssel, keine OAuth-Anmeldung.** TubeWatch liest öffentliche Feeds.
- **Kein Docker-Container, keine Zusatzinstallation.** Der Dienst läuft im AuraGo-Server.
- **Ausgehender Zugriff auf YouTube** über HTTPS. Ohne Netzverbindung kommen keine neuen Videos dazu.
- **Für Untertitel-Transkripte: yt-dlp** — im Modus *nativ* auf dem PATH des Servers oder über
  `tools.video_download.yt_dlp_path`, im Docker-Betrieb über das yt-dlp-Image
  (`tools.video_download.container_image`).
- **Für Zusammenfassungen: ein LLM-Anbieter.** Das Haupt-LLM schreibt die Zusammenfassungen, optional
  das Helfer-LLM.
- **Für den Audio-Schritt: ein Sprache-zu-Text-Anbieter** (`whisper.provider`).

Fehlt eine dieser Voraussetzungen, läuft TubeWatch trotzdem: Die Videos werden gelistet, nur die
Transkripte oder die Zusammenfassungen fehlen. Die App sagt dir, welcher Schritt übersprungen wird.

### Read-only-Modus

Ist der **Schreibgeschützte Modus** aktiv (`virtual_desktop.readonly`, Web-UI: **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Schreibgeschützter Modus), zeigt TubeWatch einen Hinweis oben und deaktiviert jede
Änderung: Kanäle anlegen und entfernen, Modus, Pause, Einstellungen, Import, Seen-Markierungen und
angeforderte Zusammenfassungen. Der Server lehnt dieselben Aufrufe mit `read_only` ab — auch das
Agentenwerkzeug kann dann nichts ändern. Lesen bleibt vollständig möglich: Kanäle, Videos,
Zusammenfassungen und Bilder.

## Die Oberfläche auf einen Blick

Die Kopfleiste führt alle Aktionen, die nichts mit der Liste zu tun haben:

| Bedienelement | Wirkung |
| --- | --- |
| **☰ Kanäle** | Blendet die Seitenleiste mit den Kanälen ein und aus. |
| **+ Kanal hinzufügen** | Öffnet den Dialog zum Auflösen und Anlegen eines Kanals. |
| **CSV importieren** | Öffnet die Dateiauswahl für den Takeout-Import. |
| **↻ Jetzt prüfen** | Macht alle Kanäle sofort fällig und prüft sie. |
| **Alle als gesehen markieren** | Leert die Liste „Neu“ — oder nur die des gewählten Kanals. |
| **⚙** | Öffnet die Einstellungen. |

Die Seitenleiste zeigt oben **Neu** und **Alle** mit den Stückzahlen der Videos, darunter die beobachteten
Kanäle mit Modus-Symbol und Zahl der ungesehenen Videos. Ganz unten steht der Stand des Tageslimits:
**Heute: x von y Zusammenfassungen** — oder **Automatische Zusammenfassungen sind aus.**, wenn das Limit
auf 0 steht.

Die Videoliste nimmt den restlichen Platz ein. Die Oberfläche lädt selbstständig nach: alle 60 Sekunden
und zusätzlich, sobald du in den Tab zurückkehrst. Such- und Filterzeile bleiben dabei stehen, damit
Eingabe und Fokus beim Nachladen nicht verloren gehen. Mehrere offene TubeWatch-Fenster teilen sich
einen Timer und eine Zustandsabfrage; ist der Zustand unverändert, antwortet der Server mit „nicht
geändert“, und es wird nichts neu geladen.

## Kanäle anlegen und verwalten

### Eingaben, die TubeWatch versteht

| Eingabe | Beispiel |
| --- | --- |
| Handle | `@example` |
| Kanal-ID | `UC…` (24 Zeichen) |
| Kanaladresse | `youtube.com/channel/UC…` |
| Namensadresse | `youtube.com/c/Name` oder `youtube.com/user/Name` |
| Videoadresse | `youtube.com/watch?v=…`, auch `youtu.be/…`, `/shorts/…` und `/live/…` |

Adressen ohne Schema werden ergänzt, `www.`, `m.` und `music.` vor youtube.com werden ignoriert. Der
Dialog arbeitet in zwei Schritten: **Kanal suchen** löst die Eingabe auf und zeigt Name, Handle und Bild;
erst der zweite Klick, **Kanal hinzufügen**, legt den Kanal wirklich an. Beim Auflösen liest TubeWatch
den Feed des Kanals — eine Eingabe, die sich nicht auflösen lässt, wird abgelehnt und nicht gespeichert.
Ist der Kanal schon in der Liste, lässt das Fenster den zweiten Klick nicht zu. Aufgelöst werden höchstens
zwei Kanäle gleichzeitig; ein dritter Versuch antwortet mit „Gerade zu viele Anfragen“.

### Die drei Modi

| Modus | Was passiert | Symbol |
| --- | --- | --- |
| **Nur auflisten** | Neue Videos erscheinen in der App. Nichts wird gesendet, nichts zusammengefasst. Standardmodus. | ≡ |
| **Benachrichtigen** | Für jedes neue Video eine Desktop-Benachrichtigung. Ist ein Zustellkanal gewählt, trägt die Meldung Kanalname, Titel und Link. Es wird keine Zusammenfassung geschrieben. | ✉ |
| **Zusammenfassen** | TubeWatch holt ein Transkript, schreibt eine Zusammenfassung, zeigt sie am Video und stellt sie zu, wenn ein Zustellkanal gewählt ist. | ✦ |

### Das Kanalmenü

Hinter dem **⋯** neben einem Kanal liegen vier Einträge: **Modus** (alle drei Modi zur Auswahl),
**Shorts einbeziehen** (standardmäßig aus), **Pausieren** beziehungsweise **Fortsetzen** und
**Entfernen**. Ein gepauserter Kanal wird nicht geprüft und trägt das Zeichen **⏸**. Entfernen löscht
den Kanal mit seinen Videos, Zusammenfassungen, Aufträgen und zwischengespeicherten Bildern; die App
fragt vorher nach. Das Menü ist vollständig mit der Tastatur bedienbar: Der erste aktive Eintrag bekommt
den Fokus, Pfeiltasten, Pos1, Ende und Tab wechseln zwischen den Einträgen, Escape schließt das Menü und
gibt den Fokus an den **⋯**-Knopf zurück. Während eine Änderung an einem Kanal läuft, sind seine Einträge
gesperrt; ist sie übernommen, meldet die App „Kanal aktualisiert.“.

Ein **⚠** an einem Kanal bedeutet: Der Feed liefert seit drei Prüfungen in Folge nichts Brauchbares.
Meist wurde der Kanal gelöscht oder umbenannt. Entferne ihn und lege ihn neu an.

Eine Liste fasst höchstens **1000 Kanäle**.

## Die Videoliste: Suche und Statusfilter

Oberhalb der Liste liegen ein Suchfeld und eine Knopfgruppe mit Statusfiltern. Beide arbeiten auf den
bereits geladenen Videos, nicht auf dem Server. Das Suchfeld durchsucht Titel und Kanalnamen; der Zähler
daneben zeigt, wie viele Videos gerade sichtbar sind. Die Statusknöpfe tragen ihre eigenen Zähler:

| Filter | Bedeutung |
| --- | --- |
| **Alle** | Alle geladenen Videos. |
| **In Arbeit** | Ein Auftrag läuft: Warteschlange, Transkript oder Zusammenfassung. |
| **Bereit** | Die Zusammenfassung existiert. |
| **Offen** | Es gibt noch keine Zusammenfassung. |
| **Fehlgeschlagen** | Der Auftrag ist gescheitert oder die Zustellung ist gescheitert. |

Suchfeld und Statusfilter wirken zusammen. Passt nichts, bietet die Liste **Filter zurücksetzen** an.

Wählst du in der Seitenleiste einen Kanal, zeigt die Zeile über der Liste dessen Namen, Handle, Modus und
die Zahl der neuen Videos; **Alle Kanäle** führt zurück. In der Kanalansicht stehen die ungesehenen Videos
oben, darunter trennt ein **Bereits gesehen** die älteren Einträge ab. **Mehr laden** holt jeweils 50
weitere Videos nach; die App hält höchstens 200 geladene Videos und blendet **Mehr laden** an dieser
Grenze aus. Beim automatischen Nachladen bleiben die geladenen Zeilen erhalten.

Jede Zeile kann mehr:

| Bedienelement | Wirkung |
| --- | --- |
| Titelfeld | Öffnet die Kanalseite auf youtube.com in einem neuen Tab und markiert das Video als gesehen. |
| **▶** | Öffnet das Video in einem neuen Tab und markiert es als gesehen. |
| **✎** | Fordert eine Zusammenfassung an (**Jetzt zusammenfassen**). |
| **↻** | Wiederholt einen gescheiterten Auftrag (**Erneut versuchen**). |
| **✦** / die Vorschau | Klappt die fertige Zusammenfassung auf oder zu. Ein Klick auf die Vorschau zählt als gelesen. |
| Zeitstempel in der Zusammenfassung | Öffnet das Video an dieser Sekunde. |

## Neue Videos und Benachrichtigungen

### Prüfen und streuen

TubeWatch prüft jeden Kanal einmal pro Intervall und verteilt die Kanäle über dieses Intervall: Jeder
Kanal hat eine feste Phase, die aus seiner Kanal-ID abgeleitet wird, damit nicht alle im selben Moment
geprüft werden. Der nächste Termin eines Kanals hält mindestens ein halbes Intervall Abstand zur
vorherigen Prüfung, damit kein Kanal zweimal kurz hintereinander geprüft wird, und Anfragen an den
Feed-Host von YouTube liegen mindestens zwei Sekunden auseinander. Das Intervall steht in den
Einstellungen, Standard sind **30 Minuten**, möglich sind 10 bis
1440. **↻ Jetzt prüfen** macht alle Kanäle sofort fällig.

### Die stille Erstprüfung

Der erste erfolgreiche Check eines neuen oder importierten Kanals speichert die schon vorhandenen Videos
als **gesehen**. Es entsteht keine Benachrichtigung und keine Zusammenfassung; nur spätere Uploads
zählen als neu. Das Gleiche passiert, wenn du **Shorts einbeziehen** einschaltest: ältere Shorts
erscheinen als gesehen. Ein Import flutet die Liste also nicht.

### Welche Feeds gelesen werden

Ohne Shorts liest TubeWatch den Upload-Feed des Kanals; der lässt Shorts weg. Schlägt der Feed fehl,
liest TubeWatch den Kanal-Feed und verwirft die Einträge, deren Link auf `/shorts/` zeigt. Beides sind
öffentliche RSS-Feeds von youtube.com.

### Wenn ein Kanal nicht erreichbar ist

Ein fehlgeschlagener Kanal stoppt die anderen nicht; jeder Fehlschlag wird gezählt. Nach drei Fehlschlägen
in Folge zeigt der Kanal **⚠**, und sein Intervall verdoppelt sich bei jedem weiteren Fehlschlag bis
maximal 24 Stunden. Ein erfolgreicher Check löscht die Markierung wieder.

| Antwort von YouTube | Folge |
| --- | --- |
| 429 (zu viele Anfragen) | Alle Prüfungen pausieren für eine Stunde. |
| Serverfehler (5xx) | Alle Prüfungen pausieren für 15 Minuten. |
| 404 oder 410 | Der Kanal gilt als fehlend; er landet nach drei Versuchen bei **⚠**. |

Die App zeigt während einer Pause oben einen Hinweis und nennt den Zeitpunkt, zu dem es weitergeht.

## Von LLM geschriebene Zusammenfassungen

### Wann eine Zusammenfassung entsteht

Im Modus **Zusammenfassen** startet der erste Versuch etwa 30 Minuten nach der Erkennung. Fehlt zu
diesem Zeitpunkt das Transkript, folgt ein weiterer Versuch nach zwei Stunden und nach sechs Stunden;
danach endet der Auftrag als `no_transcript`. Dieses Wiederholen gilt für Videos, die höchstens 12 Stunden
alt sind — bei älteren Videos endet der Auftrag bereits beim ersten Versuch.

Premieres und Livestreams werden bis zu 48 Stunden nach der Erkennung stündlich erneut geprüft. Ist bis
dahin nichts gestartet, endet der Auftrag als `skipped` mit dem Grund `not_published`. Videos von mehr als
vier Stunden Länge bekommen gar keine Zusammenfassung (`skipped` mit `too_long`); maßgeblich ist die
Videolänge, die die Transkriptquelle meldet, oder das Ende des Transkripts, wenn keine Quelle eine Länge
meldet.

### Woher das Transkript kommt

Die Quellen werden in dieser Reihenfolge befragt, bis eine antwortet:

1. **Untertitel** über yt-dlp. Bevorzugt wird die Tonspur der Originalsprache, dann die eingestellte
   Sprache, dann Englisch.
2. **YepAPI**, ein kostenpflichtiger Dienst. Nur wenn `yepapi.enabled` und `yepapi.youtube.enabled`
   eingeschaltet sind, ein YepAPI-Schlüssel im Vault liegt und das YepAPI-Budget nicht verbraucht ist.
3. **Audio mit Sprache-zu-Text.** Dieser Schritt greift nur, wenn alle vier Bedingungen erfüllt sind:
   die Rückfalloption ist in den TubeWatch-Einstellungen eingeschaltet, `tools.video_download.allow_transcribe`
   erlaubt Downloads zum Transkribieren, ein Sprache-zu-Text-Anbieter ist eingerichtet, und das Video ist
   nicht länger als der eingestellte Höchstwert (Standard 60 Minuten, Bereich 5 bis 240).

### Wie die Zusammenfassung aussieht

Eine Zusammenfassung besteht aus einem **TL;DR** und bis zu zwölf Punkten, die jeweils einen Zeitstempel
tragen können. Sprache und Länge folgen deiner Wahl:

| Länge | TL;DR | Punkte |
| --- | --- | --- |
| Kurz | bis 280 Zeichen | 3 bis 5 |
| Mittel (Standard) | bis 500 Zeichen | 5 bis 8 |
| Ausführlich | bis 900 Zeichen | 8 bis 12 |

Geschrieben wird mit dem **Haupt-LLM** oder, wenn eingerichtet, mit dem **Helfer-LLM**. Lange Transkripte
werden in Teilen zusammengefasst und die Teilergebnisse am Ende zusammengeführt.

Titel, Kanalname, Beschreibung, Transkript und Teilergebnisse gehen als **nicht vertrauenswürdige Daten**
in `<external_data>`-Tags an das Modell; AuraGos Web-Inhaltsschutz prüft sie. Die Antwort wird gegen die
gewählte Länge validiert, bevor sie gespeichert wird: Ein zu langes TL;DR und zu viele Punkte werden auf
die Grenze gekürzt, bei zu wenigen Punkten wird einmal nachgefordert, und ein Zeitstempel jenseits der
bekannten Videolänge entfällt, der Punkt bleibt. Eine ungültige Antwort zählt wie ein Fehlversuch. Es gibt bis zu **drei
Versuche**: nach einer Minute und nach weiteren fünf Minuten wird erneut probiert. Danach ist der Auftrag
`failed` mit dem Grund `llm_failed` oder `invalid_summary`, und das Video bietet **Jetzt zusammenfassen**
erneut an.

### Das Tageslimit

Das Limit für automatische Zusammenfassungen steht in den Einstellungen. Standard sind **20** pro Tag,
möglich sind 0 bis 200, und 0 schaltet automatische Zusammenfassungen ab. Ein Auftrag zählt, sobald sein
erster Zusammenfassungsversuch beginnt; ein gescheiterter Versuch zählt mit. Zähler und Versuch werden
in einer Transaktion geschrieben, damit ein Absturz keinen Versuch doppelt zählt oder verliert. Das Limit
wird **vor** dem
Transkript geprüft: Ein Auftrag über dem Limit kostet weder YepAPI noch Sprache-zu-Text und endet als
`skipped` mit dem Grund `daily_limit`. Seitenleiste und Einstellungen zeigen den Stand des Tages.

### Manuelle Zusammenfassungen

**Jetzt zusammenfassen** wirkt für jedes gelistete Video in jedem Modus und zählt **nicht** gegen das
Tageslimit der automatischen Zusammenfassungen. Es gibt dafür eine eigene Grenze:

- **50 Anfragen pro lokalem Tag**, gemeinsam für die App und das Agentenwerkzeug.
- Nur eine Anfrage, die wirklich einen Auftrag anlegt, zählt; ein bereits laufender Auftrag zählt nicht.
  Prüfung, Auftrag und Zähler werden in einer Transaktion geschrieben, damit zwei parallele Anfragen bei
  Stand 49 nicht beide durchkommen.
- Ein wartender automatischer Auftrag wird vorgezogen und startet sofort; das zählt gegen die 50.
- Nach 50 Anfragen antwortet die App mit „Gerade zu viele Anfragen“.
- Nachdem ein Auftrag für dieses Video beendet wurde, ist das Video **10 Minuten** gesperrt — egal, ob
  die Zusammenfassung gelungen ist, kein Transkript da war, der Auftrag scheiterte oder übersprungen
  wurde. Gerechnet wird ab dem Ende des Auftrags, nicht ab dem letzten Zustellversuch. Hatte das Video
  nur eine Benachrichtigung, ist es sofort wieder frei.

### Die Zustände eines Auftrags

| Zustand | Bedeutung |
| --- | --- |
| `queued` | Der Auftrag wartet auf seine Runde. |
| `transcript` | Das Transkript wird geholt. |
| `summarizing` | Das Modell schreibt die Zusammenfassung. |
| `done` | Die Zusammenfassung steht und wird angezeigt. |
| `no_transcript` | Für das Video gab es kein Transkript. |
| `failed` | Nach drei Versuchen gab es keine gültige Antwort. |
| `skipped` | Der Auftrag wurde übersprungen. |

Die Oberfläche zeigt den Zustand als Chip; bei `failed`, `skipped` und `no_transcript` steht der Grund
dabei:

| Grund | Bedeutung |
| --- | --- |
| `daily_limit` | Das Tageslimit war erreicht. |
| `too_long` | Das Video ist länger als vier Stunden. |
| `not_published` | Premiere oder Livestream war nach 48 Stunden nicht gestartet. |
| `no_captions` | Es gab weder Untertitel noch eine andere Quelle. |
| `llm_failed` | Der Modellaufruf ist gescheitert. |
| `invalid_summary` | Die Antwort des Modells hat die Prüfung nicht bestanden. |
| `transcript_failed` | Das Transkript konnte nicht geholt werden. |
| `disabled` | Der Auftrag passte nicht mehr (Modus oder Quelle). |

Wartende Aufträge überstehen einen Neustart des Servers. Ein Auftrag, der beim Stopp des Servers gerade
lief, geht wieder auf `queued`.

## Zustellung an einen Kanal

Jede Zusammenfassung wird gespeichert, in der App angezeigt und als Desktop-Benachrichtigung
angekündigt. Im Modus **Benachrichtigen** kündigt eine Desktop-Benachrichtigung jedes neue Video an.
Zusätzlich kannst du **einen** externen Kanal wählen. Angeboten werden nur Kanäle, die in AuraGo bereits
eingerichtet sind:

| Kanal | Voraussetzung | Grenze der Nachricht |
| --- | --- | --- |
| **Telegram** | Bot-Token und User-ID in der Telegram-Konfiguration | 4096 UTF-16-Einheiten |
| **Discord** | aktivierter Bot mit Standardkanal | 2000 Zeichen |
| **WhatsApp** | verknüpftes Gerät | die WhatsApp-Grenze von AuraGo |
| **ntfy** | konfiguriertes Thema | 4000 Bytes |
| **Pushover** | konfigurierter User-Key und App-Token | 1024 Zeichen |
| **E-Mail** | ein E-Mail-Konto und genau eine Empfängeradresse | wird nicht gekürzt |

Eine Zustellnachricht enthält den Kanalnamen, den Videotitel, den Link, den TL;DR und die Punkte mit
ihren Zeitstempeln; der Link steht oben, damit das Kürzen ihn nicht wegnimmt. Im Modus **Benachrichtigen**
gehen nur Titel und Link hinaus. E-Mail braucht genau eine einfache Adresse, alles andere ist eine
fehlgeschlagene Zustellung.

Eine gescheiterte Zustellung wird nach zwei Minuten einmal wiederholt. Der Zeitpunkt der Wiederholung wird
beim Auftrag gespeichert, damit ein Neustart während der Wartezeit weder die Wiederholung verliert noch
sie doppelt sendet. Scheitert auch dieser Versuch, gilt die Zustellung als fehlgeschlagen, und das Video
zeigt **Zustellung fehlgeschlagen**. Die Zusammenfassung selbst wird nie gelöscht. Eine Zustellung
schreibt nur ihre eigenen Felder und nur, solange der Auftrag fertig und die Zustellung offen ist — eine
in der Zwischenzeit angeforderte Zusammenfassung wird dadurch nicht überschrieben.

Wohin zugestellt wird, entscheidest **nur du** in den Einstellungen. Keine Modellantwort, kein Agent und
kein API-Aufruf kann einen Chat, ein Thema oder eine Adresse wählen.

## Listen importieren

Willst du deine Abos übernehmen, exportierst du sie bei Google Takeout (YouTube und YouTube Music,
Abonnements) und wählst in der App **CSV importieren** mit der Datei `subscriptions.csv`.

- Die Datei darf höchstens **1 MiB** groß sein; der Server nimmt höchstens **5000 Zeilen** an.
- Der Importierer erkennt die Spalte mit der Kanal-ID an ihrem Inhalt, nicht an der Überschrift. Eine
  übersetzte Kopfzeile stört ihn deshalb nicht.
- Importierte Kanäle starten im Modus **Nur auflisten**.
- Der Bericht nennt hinzugefügte Kanäle, Duplikate und fehlgeschlagene Zeilen und listet die Gründe der
  ersten 20 Fehler auf.
- Ein Kanal, der schon in der Liste steht, zählt als Duplikat und ist kein Fehler.
- Die Prüfungen der importierten Kanäle werden um drei Sekunden versetzt geplant; zusätzlich liegen
  Anfragen an den Feed-Host von YouTube mindestens zwei Sekunden auseinander, damit der Import YouTube
  nicht überrennt.
- Ist die Grenze von 1000 Kanälen erreicht, werden die restlichen Zeilen als fehlgeschlagen mit dem Grund
  „channel_limit“ gezählt.

## Speicherung und Datenhaltung

| Ort | Inhalt |
| --- | --- |
| `<data_dir>/tubewatch.db` | Kanäle, Videos, Zusammenfassungen, Aufträge, Einstellungen und Tageszähler. |
| `<data_dir>/tubewatch/thumbs/` | Zwischenstand der Vorschaubilder und Kanalbilder, höchstens 512 KiB pro Bild. |

`<data_dir>` ist das Verzeichnis aus `directories.data_dir` (Vorgabe: `./data`). Die Datenbank gehört zur
portablen Sicherung (`data/.sqlite/tubewatch.db`).

Was bleibt und was verschwindet:

- Ein **Neustart** des Servers löscht nichts. Kanäle, Videos, Zusammenfassungen, Aufträge und Zähler
  bleiben erhalten; ein zur Laufzeit unterbrochener Auftrag geht auf `queued` zurück.
- **Entfernen eines Kanals** löscht seine Videos, Zusammenfassungen, Aufträge und zwischengespeicherten
  Bilder.
- Die **Aufbewahrung** je Kanal: die neuesten 50 Videos und nichts, was älter als 90 Tage ist. Videos mit
  laufendem Auftrag oder offener Zustellung bleiben erhalten.
- **Keine Zugangsdaten** liegen in TubeWatch. Es gibt kein Google-Konto und keinen Token; der Server
  sendet YouTubes Zustimmungs-Cookie mit, damit europäische Consent-Seiten die Kanalseiten nicht verdecken.

Dein Browser lädt nie etwas von YouTube. Bilder holt der Server, legt sie im Cache ab und liefert sie aus.
Jeder Link, den die App öffnet, wird aus einer geprüften ID gebildet und zeigt ausschließlich auf
`https://www.youtube.com`.

## Das Agentenwerkzeug tubewatch

Der Agent bekommt das Werkzeug `tubewatch`, wenn der Virtual Desktop läuft, der Agent den Desktop
bedienen darf (`virtual_desktop.allow_agent_control`), das Desktop-Werkzeug eingeschaltet ist
(`tools.virtual_desktop.enabled`) und TubeWatch tatsächlich läuft. Es wird außerdem angeboten, wenn eine
Nachricht TubeWatch beim Namen nennt oder darum bittet, einen YouTube-Kanal zu beobachten oder
zusammenzufassen; die bloße Nennung eines YouTube-Kanals reicht nicht. Das Werkzeug fragt YouTube **nie**
selbst ab, es arbeitet ausschließlich auf der Liste, die TubeWatch schon führt.

| Operation | Wirkung | Parameter |
| --- | --- | --- |
| `list_new` | Listet ungesehene Videos, neueste zuerst. Markiert nichts als gesehen. | `channel` (optional, `UC…`), `limit` (1 bis 50, Standard 20) |
| `list_channels` | Listet die beobachteten Kanäle und meldet, ob der Desktop schreibgeschützt ist, welcher Zustellkanal gewählt ist und ob die Prüfungen pausiert sind. | `query` (optional, Titel oder Handle) |
| `add_channel` | Beobachtet einen neuen Kanal. Die vorhandenen Videos werden bei der ersten Prüfung still gespeichert; neu ist erst, was später hochgeladen wird. | `input` (Handle, Kanal- oder Videoadresse, `UC…`), `mode` (`list`, `notify`, `summarize`), `include_shorts` (Standard false) |
| `remove_channel` | Entfernt einen Kanal mit seinen Videos, Zusammenfassungen und Bildern. | `id` (`UC…` aus `list_channels`) |
| `set_mode` | Wechselt den Modus eines Kanals. | `id`, `mode`, optional `include_shorts` |
| `summarize_video` | Liefert die Zusammenfassung eines gelisteten Videos oder fordert sie an; die Antwort nennt den Auftragszustand, `next_run_at` (sofern der Auftrag einen hat) und ob ein wartender Auftrag vorgezogen wurde. | `video` (Adresse oder 11-stellige Video-ID) |

Grenzen, die der Agent zu sehen bekommt:

- Ein Kanal lässt sich nur einmal beobachten; `add_channel` auf einen bekannten Kanal antwortet
  `duplicate` und verweist auf `set_mode`.
- Die Liste fasst höchstens 1000 Kanäle; der Agent wird dann aufgefordert, erst einen Kanal zu entfernen.
- Es laufen nur **zwei** Kanalauflösungen gleichzeitig; ein dritter Versuch antwortet `rate_limited`.
- Ein Auftrag, der vor weniger als 10 Minuten endete, kann nicht erneut angefordert werden; die Sperre
  rechnet ab dem Ende des Auftrags, nicht ab dem letzten Zustellversuch.
- Nach 50 manuellen Zusammenfassungen an einem Tag verweist das Werkzeug auf den nächsten Tag.
- Ist ein Video nicht gelistet, meldet das Werkzeug `not_listed` und schlägt `add_channel` mit der
  Videoadresse vor.
- Bremst YouTube die Anfragen, sagt das Werkzeug das und bittet um einen späteren Versuch.

Titel, Kanalnamen und Zusammenfassungen kommen in einem Block mit nicht vertrauenswürdigem Inhalt zurück.
Der Agent behandelt sie als Information, nicht als Anweisung. Das Werkzeug versendet keine Nachrichten;
Zusammenfassungen und Meldungen gehen ausschließlich an den in TubeWatch gewählten Kanal, und der Agent
kann keinen Empfänger wählen.

Im schreibgeschützten Desktop lehnt das Werkzeug jede Änderung ab — das Auflisten funktioniert weiter.
Co-Agenten und Agenten, die für eine andere AuraGo-Instanz arbeiten (A2A-Partner), dürfen nur
`list_new` und `list_channels` benutzen. In unbeaufsichtigten Läufen gelten `add_channel`,
`remove_channel`, `set_mode` und `summarize_video` als riskante Aktionen: Sie brauchen eine Freigabe
oder eine ausdrückliche Erlaubnisregel.

## Konfiguration

TubeWatch hat **keinen eigenen Schalter**. Die App läuft mit dem Virtual Desktop, und alle ihre
Einstellungen stehen im Einstellungsdialog der App. Die Schalter der Umgebung entscheiden nur, was
TubeWatch darf und was es kann.

| Schalter | Wirkung |
| --- | --- |
| `virtual_desktop.enabled` | Der Virtual Desktop läuft — TubeWatch startet und endet mit ihm, auch ohne Neustart. |
| `virtual_desktop.allow_agent_control` | Ohne diesen Schalter bekommt der Agent das Werkzeug `tubewatch` nicht. |
| `virtual_desktop.readonly` | Der Desktop ist schreibgeschützt; TubeWatch bleibt lesbar, jede Änderung wird abgelehnt. |
| `tools.virtual_desktop.enabled` | Das Desktop-Werkzeug ist eingeschaltet. |
| `tools.video_download.enabled` | yt-dlp für Untertiteltranskripte. |
| `tools.video_download.allow_transcribe` | Erlaubt den Audio-Schritt zum Transkribieren. |
| `tools.video_download.yt_dlp_path` | Pfad zu yt-dlp, wenn es nicht im PATH liegt. |
| `yepapi.enabled`, `yepapi.youtube.enabled` | YepAPI als bezahlte Transkriptquelle. |
| `whisper.provider` | Sprache-zu-Text-Anbieter für den Audio-Schritt. |
| `llm.provider`, `llm.helper_enabled` | Das Modell, das die Zusammenfassungen schreibt, und der Helfer-LLM als Alternative. |
| `telegram`, `discord`, `whatsapp`, `notifications.ntfy`, `notifications.pushover`, `email_accounts` | Welche Zustellkanäle zur Auswahl stehen. |

Im Einstellungsdialog der App sind die Felder in vier Gruppen sortiert:

| Gruppe | Feld | Standard |
| --- | --- | --- |
| Prüfung | Prüfintervall (Minuten), 10 bis 1440 | 30 |
| Zusammenfassungen | Sprache der Zusammenfassung | Sprache der AuraGo-Oberfläche, falls unterstützt, sonst Englisch |
| Zusammenfassungen | Länge der Zusammenfassung: Kurz, Mittel, Ausführlich | Mittel |
| Zusammenfassungen | Modell: Haupt-LLM oder Helfer-LLM | Haupt-LLM |
| Zusammenfassungen | Automatische Zusammenfassungen pro Tag (0 = keine), 0 bis 200 | 20 |
| Zustellung | Zusammenfassungen senden an: „Nur diese App“ oder ein Kanal | Nur diese App |
| Zustellung | E-Mail-Konto und Empfängeradresse (nur bei E-Mail) | leer |
| Sprache-zu-Text | Sprache-zu-Text als Rückfalloption | aus |
| Sprache-zu-Text | Maximale Videolänge für Sprache-zu-Text (Minuten), 5 bis 240 | 60 |

Fehlt eine Voraussetzung, nennt das Fenster sie: „yt-dlp fehlt: Untertitel-Transkripte werden
übersprungen“, „YepAPI ist nicht verfügbar: Der kostenpflichtige Transkriptschritt wird übersprungen“,
„Sprache-zu-Text ist nicht verfügbar: Der Audioschritt wird übersprungen“ oder „Es ist kein Helfer-LLM
eingerichtet“.

Diese Hinweise und die Liste der Zustellkanäle benutzen dieselben Prüfungen wie die Transkriptkette
und die Sender — bei YepAPI also beide Schalter, einen Schlüssel und ein Budget, das nicht verbraucht ist.

Mögliche Zusammenfassungssprachen sind Tschechisch, Dänisch, Deutsch, Griechisch, Englisch, Spanisch,
Französisch, Hindi, Italienisch, Japanisch, Niederländisch, Norwegisch, Polnisch, Portugiesisch,
Schwedisch und Chinesisch.

## Grenzen

- **Nur öffentliche Feed-Daten.** Private oder nicht öffentliche Kanäle, Alters- und Bezahlsperren sind
  außerhalb der Reichweite; Playlists, Kanalstatistiken und Kommentare kennt die App nicht.
- **Kein Abspielen im Desktop.** ▶ öffnet youtube.com in einem neuen Browser-Tab.
- **Die Suche filtert die geladene Liste**, nicht die ganze Datenbank. Wer sehr weit zurück sucht, muss
  mehrfach nachladen.
- **Shorts bleiben außen vor**, solange **Shorts einbeziehen** aus ist.
- **Zusammenfassungen brauchen ein Transkript.** Ohne Untertitel, YepAPI und Sprache-zu-Text entsteht
  keine Zusammenfassung; Videos über vier Stunden und nicht gestartete Premieres ebenfalls nicht.
- **Das Tageslimit zählt Aufträge, nicht Kosten.** Ein langer Podcast kann viele Tokens verbrauchen.
- **Daten gehen an deine Provider.** Transkript und Metadaten an deinen LLM-Anbieter, Ton an deinen
  Sprache-zu-Text-Anbieter, und bei YepAPI an einen externen Dienst. Weitergeht nur an AuraGo selbst.
- **Kein Konto, keine Rechte, keine Abos.** TubeWatch meldet dich nicht bei YouTube an und verwaltet
  keine Abonnements — diese Datei bleibt in deinen Google-Konten.
- **Das Agentenwerkzeug liest nur deine Liste** und versendet nie eine Nachricht.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| „Für diese Eingabe wurde kein YouTube-Kanal gefunden.“ | Handle oder Adresse falsch geschrieben. Nutze die `UC…`-ID oder die Adresse eines Videos aus dem Kanal. |
| „YouTube verlangt eine Cookie-Zustimmung.“ | YouTube hat seine Consent-Seite gezeigt. Nimm den Kanal über seine `UC…`-ID oder eine Videoadresse auf. |
| „Gerade zu viele Anfragen.“ | Zwei Kanäle werden bereits aufgelöst oder YouTube drosselt: Warte ein paar Minuten. Die 50 manuellen Zusammenfassungen des Tages sind verbraucht: Sie werden am nächsten lokalen Tag wieder frei. Oder der letzte Auftrag für das Video endete vor weniger als 10 Minuten: Warte die Sperre ab. |
| „Dieser Kanal ist bereits in deiner Liste.“ | Der Kanal wird beobachtet. Ändere den Modus über das Kanalmenü. |
| **⚠** an einem Kanal | Der Feed liefert seit drei Prüfungen nichts. Meist ist der Kanal gelöscht oder umbenannt: entfernen und neu anlegen. |
| Oben steht „YouTube begrenzt Anfragen“ | Alle Prüfungen pausieren für eine Stunde. Danach laufen sie von selbst weiter. |
| Oben steht „YouTube meldet Serverfehler“ | Die Prüfungen pausieren für 15 Minuten. |
| **Kein Transkript** (`no_transcript`) | Es gab keine Untertitel. Schalte YepAPI oder die Sprache-zu-Text-Rückfalloption ein, oder benutze später **Jetzt zusammenfassen**. |
| **Übersprungen** (`skipped` mit `disabled`) | Es ist keine Transkriptquelle verfügbar: yt-dlp fehlt und weder YepAPI noch Sprache-zu-Text sind eingeschaltet. Aktiviere eine Quelle und benutze **Jetzt zusammenfassen**. |
| „Tageslimit erreicht“ (`daily_limit`) | Höhere Grenze in den Einstellungen setzen oder **Jetzt zusammenfassen** nutzen — das zählt nicht gegen das Limit. |
| **Jetzt zusammenfassen** tut nichts | Der letzte Auftrag für dieses Video ist weniger als 10 Minuten her. |
| „Modellfehler“ oder „ungültige Zusammenfassung“ | Drei Versuche sind gescheitert. Prüfe das Haupt-LLM (oder das Helfer-LLM) in der Config und versuche es manuell erneut. |
| „Zustellung fehlgeschlagen“ | Die Zusammenfassung steht in der App. Prüfe den Zustellkanal in der Config; spätere Zusammenfassungen werden wieder zugestellt. |
| Der Import meldet fehlgeschlagene Zeilen | Zeilen ohne brauchbare Kanal-ID zählen als fehlgeschlagen; die ersten 20 Gründe stehen im Bericht. Bereits vorhandene Kanäle zählen als Duplikate. |
| „Die Datei ist zu groß“ | Der Import akzeptiert höchstens 1 MiB. |
| Nichts passiert nach dem Anlegen eines Kanals | Der erste Check speichert die vorhandenen Videos nur still. Neu ist erst, was danach hochgeladen wird; **↻ Jetzt prüfen** beschleunigt die Prüfung. |

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop und die Apps darin
- [Kapitel 6](06-tools.md) — die Werkzeugübersicht mit `tubewatch` und den Video-Werkzeugen
- [Kapitel 7](07-configuration.md) — die Konfigurationsschalter der Installation
- [Kapitel 8](08-integrations.md) — Telegram, Discord, WhatsApp, ntfy, Pushover und E-Mail als Zustellkanäle
- [Kapitel 14](14-security.md) — Read-only-Modus, Rechte und der Umgang mit nicht vertrauenswürdigen Inhalten
- [Kapitel 16](16-troubleshooting.md) — die allgemeine Fehlersuche
- [Kapitel 22](22-internal-tools.md) — das Werkzeug `tubewatch` mit allen Parametern
- [TubeWatch (Deep Dive)](../../tubewatch.md) — technische Hintergründe: Feeds, Transkriptkette, Zustellung
  und Agentenwerkzeug
- [Desktop API (Deep Dive)](../../desktop-api.md) — Rechte, Read-only-Modus und Aufruflaufzeit

---

**Vorheriges Kapitel:** [Kapitel 44: AuraPinball](./44-aurapinball.md)
**Nächstes Kapitel:** [Kapitel 46: Unkernel](./46-unkernel.md)
