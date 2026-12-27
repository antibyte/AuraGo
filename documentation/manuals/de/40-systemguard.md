# Kapitel 40: SystemGuard — Guardian-Entscheidungen und Systemscan

SystemGuard zeigt Dir Guardian-Entscheidungen, prüft die lokale AuraGo-Laufzeit und meldet
auf Wunsch Änderungen. Die Prüfungen sind passiv. Bei einem Vollscan kann der Agent die
Befunde priorisieren. Die Überwachung speichert einen lokalen Vergleichsstand und ändert
keine der geprüften Einstellungen.

SystemGuard ist kein Scanner für das Internet. Er prüft keine Schwachstellen-Datenbank, keine
bekannten Exploits und keine Erreichbarkeit von außen. Was er sieht, steht in diesem Kapitel
genau — und was er nicht sieht, ebenso.

## Öffnen und starten

SystemGuard ist fester Bestandteil des Virtual Desktop und hat keinen eigenen Schalter. Aktiviert
ist er, sobald der Virtual Desktop läuft (`virtual_desktop.enabled`).

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü unter **Entwicklung** findest du **SystemGuard**. |
| 3 | Melde dich als Administrator an (siehe unten), sonst verweigert der Server den Zugriff. |
| 4 | Öffne **Systemscan** und starte mit **Systemscan starten** einen ersten Scan. |

### Administratorzugriff

SystemGuard ist eine Administrator-App. Der Server verlangt für alle Anfragen an
`/api/desktop/systemguard` Administratorrechte — eine angemeldete Browser-Sitzung mit
Administratorrechten genügt, ein API-Token muss den Scope `desktop:admin` tragen.

Ist die Web-UI-Anmeldung deaktiviert, bleibt SystemGuard nur in einer rein lokalen Installation
erreichbar: Die Anfrage muss dann über Loopback kommen und der Server darf keinen
Fernzugriff erlauben. Aus der Ferne antwortet die App dann mit:

> Melde Dich als Administrator an, um SystemGuard über diese Verbindung zu öffnen.

Läuft AuraGo hinter einem Reverse Proxy, mit HTTPS, Cloudflare Tunnel oder Tailscale, gilt das
ohnehin: Ohne Anmeldung ist die Fernverwaltung gesperrt.

### Read-only-Modus

Ist der **Schreibgeschützte Modus** aktiv (`virtual_desktop.readonly`, Web-UI: **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Schreibgeschützter Modus), bleibt SystemGuard lesbar. Du siehst Bericht
und Guardian-Meldungen, und du kannst einen laufenden Scan abbrechen. Ein neuer Scan lässt
sich dann nicht starten — der Server antwortet mit einem Rechtefehler.

### Bedienung der Reiter

Mit **←** und **→** wechselst Du den Reiter. Mit **Home** und **End** springst Du
an den Anfang oder ans Ende. Die Vorschau im Taskbar zeigt nur das App-Symbol, niemals Inhalte
des Berichts.

## Die vier Reiter

| Reiter | Inhalt |
| --- | --- |
| **Übersicht** | Letzter Scan mit Fundstellen nach Schweregrad, Prüfungsbilanz, Scanumfang und Plattform; Guardian-Zähler; die wichtigsten Fundstellen. |
| **Guardian-Meldungen** | Die Ereignishistorie des Guardians, filterbar nach Quelle und Entscheidung. |
| **Systemscan** | Der vollständige Bericht des letzten Scans: Prüfungen, Firewall, Updates, Fundstellen und Portlisten. |
| **Überwachung** | Automatische Prüfungen einschalten, Änderungen ansehen und akzeptierte Risiken verwalten. |

### Überwachung

Mit **Überwachung aktivieren** legst Du einen lokalen Vergleichsstand an. Die Überwachung
läuft bei geschlossenem Fenster weiter und pausiert im schreibgeschützten Desktop. Zu den
Prüfungen gehören Zugriffsrechte auf sensible Dateien, privilegierte Tokens, Tokens ohne
Ablaufdatum oder mit mindestens 90 Tagen Inaktivität, TLS-Zertifikate mit höchstens 30 Tagen
Restlaufzeit, Invasion-Verbindungen, Guardian-Ausfälle und wiederholte Fehlanmeldungen.

Änderungen an der Konfiguration und Anmeldewarnungen lösen eine Prüfung aus. Alle fünf Minuten
prüft SystemGuard Guardian, Anmeldungen, Einstellungen und Tokens. Alle 30 Minuten kommen Ports
und Firewall hinzu. Nur der erste und der tägliche Vollscan sowie manuelle Vollscans können
Modellbudget verbrauchen. Nach einem abgebrochenen automatischen Vollscan wartet SystemGuard
24 Stunden bis zum nächsten automatischen Versuch. Du kannst weiterhin manuell prüfen.
Neue Warnungen und kritische Befunde lösen eine Desktop-Meldung aus.
Unter **Offen** kannst Du ein Risiko für sieben Tage oder dauerhaft akzeptieren. Unter
**Akzeptiert** kannst Du es wieder öffnen. Eine vollständige Prüfung kann einen Befund als
behoben markieren. Beim Stoppen bleiben Vergleichsstand und Verlauf in `systemguard.json`
im Datenverzeichnis erhalten. Der ausführliche Scanbericht bleibt im Arbeitsspeicher.

### Erweiterte Prüfungen

- **Docker** zeigt bei bis zu 64 aktiven Containern kurze IDs zu privilegiertem Betrieb, direktem Socket-Zugriff und sensiblen Host-Pfaden. Prüfe den Container im Docker Manager. Auch ein schreibgeschützt eingebundener Socket kann Anfragen an Docker erlauben.
- **Backups** prüft SystemGuard bei jedem Vollscan. Der Server vermerkt in `systemguard-backup.json`, wann ein Export versucht und wann er vollständig übertragen wurde. Fehlgeschlagene, unverschlüsselte, unvollständige oder mindestens sieben Tage alte Exporte lösen Warnungen aus. Frühere und externe Backups bleiben unbekannt. Prüfe selbst, ob sich die gespeicherte Datei wiederherstellen lässt.
- **Dateiintegrität** prüft SystemGuard bei manuellen Scans und ab dem ersten automatischen Vollscan wöchentlich. Für die Weboberfläche gilt das im Programm festgelegte Manifest. Für das Programm, Tools und Skills speichert die Überwachung die erste vollständige Messung als Vergleich. Auch ein gewünschtes Update kann eine Änderung auslösen. Prüfe den Anlass, bevor Du sie akzeptierst. Die Wochenübersicht zeigt offene Warnungen und kritische Befunde, akzeptierte Risiken und zuletzt behobene Probleme.
- **Radar-Ergebnisse einbeziehen** kannst Du bei aktiviertem Radar separat einschalten, auch für manuelle Scans. SystemGuard liest nur Zeitpunkt und Anzahl der Warnungen aus dem letzten abgeschlossenen Scan. Details siehst Du in Radar. Ab sieben Tagen gelten die Daten als veraltet. Es startet kein Netzwerkscan.

### Die Statusleiste

Unter der Reiterleiste läuft eine schmale Statuszeile. Sie nennt die aktuelle Phase und — solange
ein Scan läuft — die Startzeit mit der bis dahin vergangenen Zeit:

| Anzeige | Bedeutung |
| --- | --- |
| Wird geladen... | Die App holt ihre Daten. |
| Bereit | Kein Scan läuft; die Oberfläche ist bereit. |
| System wird geprüft … | Die Prüfungen auf dem Rechner laufen. |
| Agent bewertet die Befunde … | Die Befunde liegen vor, der Agent priorisiert sie. |
| Scan wird abgebrochen … | Du hast den Scan gestoppt, er wird beendet. |
| Abgeschlossen | Der Scan ist fertig. |
| Scan abgebrochen | Der Scan wurde gestoppt. |
| Zeitlimit erreicht | Der Scan hat das Zeitlimit überschritten. |

Während eines laufenden Scans zeigt die Statuszeile zusätzlich einen Fortschrittsbalken ohne
feste Länge — der Scan arbeitet in mehreren Prüfungen nacheinander, es gibt keinen
Prozentsatz. In der Zeile steht außerdem das Modell, das die Bewertung übernimmt, sobald eines
eingetragen ist.

Schlägt ein Ladevorgang fehl, erscheint rechts **Erneut versuchen** und die Zeile färbt sich
rot. Die Meldung **Diese Ansicht konnte nicht geladen werden.** weist auf einen Verbindungs-
oder Serverfehler hin, nicht auf ein falsches Verhalten der App.

## Die Übersicht

### Der letzte Scan

Die große Karte oben zeigt den zuletzt abgeschlossenen Scan:

- den Zeitpunkt, zu dem er fertig war,
- die Zahl der Fundstellen, daneben je ein Chip für **Kritisch**, **Warnung** und
  **Information** — aber nur für die Schweregrade, die im Bericht vorkommen,
- den Scanumfang und die Plattform, zum Beispiel „AuraGo-Rechner · ubuntu 22.04“ oder
  „AuraGo-Container · ubuntu 22.04“,
- die Prüfungsbilanz als „x/y Prüfungen“: so viele Prüfungen waren ohne Beanstandung,
- den Sprung **Alle ansehen** in den Reiter **Systemscan**.

Hast du noch nie gescannt, steht dort stattdessen der Aufruf „Starte einen Systemscan, um aktuelle
Sicherheitsbefunde zu sehen.“ mit einer Startschaltfläche.

### Der Guardian-Block

Die Karte darunter fasst den lokalen Schutz zusammen:

- **Lokaler Schutz** mit dem Zustand des LLM Guardian: **Aktiv**, wenn der Guardian bereitsteht,
  **Aus**, wenn er in der Konfiguration abgeschaltet ist, und **Ungeprüft**, wenn er eingeschaltet
  ist, aber im laufenden Server noch nicht bereitsteht.
- Zwei Zähler: **Blockiert** und **In Quarantäne**. Sie stehen in getrennten Tönen, damit
  blockierte und zurückgehaltene Aktivität nicht verwechselt werden.
- Das **Fail-safe**-Verhalten (`llm_guardian.fail_safe`), sofern der Guardian bereitsteht.
- Der Hinweis „LLM-Guardian-Zähler für diesen Serverlauf“: diese Zähler sind flüchtig, ein
  Neustart setzt sie zurück.
- Ein Hinweis, wenn Meldungen nicht erfasst werden konnten: „n Guardian-Meldungen konnten nicht
  erfasst werden.“ Dann hat die Historie Lücken — typischerweise bei sehr hoher Last.

Sind die Zähler nicht verfügbar, weil der Guardian nicht läuft, steht statt der Zahl ein
Strich.

### Die wichtigsten Fundstellen

Unter den beiden Karten listet die Übersicht bis zu drei Fundstellen. Die vom Agenten
priorisierten stehen vorn und tragen den Chip **Priorität des Agenten**. **Alle ansehen** öffnet
die vollständige Liste im Scan-Reiter.

## Die Guardian-Meldungen

Der zweite Reiter zeigt die Ereignishistorie: jede Entscheidung, die der Guardian in diesem
Serverlauf getroffen hat und festhalten konnte.

### Filtern

Oberhalb der Liste liegen zwei Auswahlfelder und eine Schaltfläche:

| Bedienelement | Wirkung |
| --- | --- |
| **Quelle** | Zeigt nur Ereignisse eines bestimmten Kanals oder Werkzeugs. |
| **Entscheidung** | **Alle**, **Blockiert** oder **In Quarantäne**. |
| **Filter zurücksetzen** | Setzt beide Filter zurück. Die Schaltfläche ist nur aktiv, wenn überhaupt ein Filter gesetzt ist. |

Zur Auswahl stehen alle bekannten Quellen:

A2A, AuraGo, AgentMail, AuraGo Desktop, Discord, E-Mail, IMAP, IMAP Watcher, EasyDrag,
Heartbeat, MeshCore, Missions, MQTT, Rocket.Chat, SIP, Live Speech, Telegram, Telnyx SMS, Web,
Web Chat, Webhook, WhatsApp.

Unten blättern **Vorherige Seite** und **Nächste Seite** durch die Liste; daneben steht der
Bereich, etwa „1–30 / 128“. Eine Seite fasst 30 Ereignisse zusammen. Beim Laden zeigt die Liste
zunächst Platzhalterzeilen, die dann durch die echten Einträge ersetzt werden.

### Ein Ereignis lesen

Jeder Eintrag ist eine Karte mit vier Teilen:

1. **Entscheidung und Quelle** — ein Chip **Blockiert** oder **In Quarantäne** und der Name der
   Quelle. Blockierte und quarantänisierte Ereignisse tragen getrennte Farben.
2. **Zeitpunkt** — der genaue Zeitstempel der Entscheidung.
3. **Stufe** — wo die Entscheidung fiel, dazu optional das Werkzeug und der Name der Operation
   als Code.
4. **Grund** — der fest vergebene Grund, optional mit dem Regelcode dahinter.

### Die Stufen

| Stufe | Wann sie fällt |
| --- | --- |
| Eingehende Nachricht | Eine eingehende Nachricht aus einem Kanal. |
| Tool-Aufruf | Der Agent wollte ein Werkzeug aufrufen. |
| Tool-Ausgabe | Die Rückgabe eines Werkzeugs enthielt auffälligen Inhalt. |
| Externer Inhalt | Aus externer Quelle gelesener Inhalt. |
| Rückfrage | Eine Rückfrage an dich. |

### Die Gründe

| Grund | Bedeutung |
| --- | --- |
| Die Sicherheitsprüfung war unvollständig. | Die Prüfung hat nicht alles abgedeckt. |
| Die Sicherheitsprüfung war nicht verfügbar. | Die Prüfung lief nicht oder brach ab. |
| Die Sicherheitsprüfung hat verdächtige Inhalte erkannt. | Der Inhalt sah nach einem Angriff aus. |
| Das Kostenlimit hat die Prüfung gestoppt. | Die Prüfung lief in ein Budget- oder Zeitlimit. |
| Die Sicherheitsprüfung hat zu lange gedauert. | Die Prüfung überschritt ihr Zeitlimit. |
| Der Umgang mit Zugangsdaten hat die Blockierung ausgelöst. | Es ging um ein Geheimnis oder einen Token. |
| Ein riskantes Muster zur Codeausführung hat die Blockierung ausgelöst. | Es ging um ein Muster für Remote-Code-Ausführung. |
| Eine Guardian-Regel hat die Aktion blockiert. | Eine fest verdrahtete Regel hat gegriffen. |

### Was ein Ereignis nicht enthält

Ein Guardian-Ereignis trägt bewusst nur Metadaten. Nachrichteninhalte, Werkzeugargumente,
Benutzerkennungen, Ziele und die Begründungstexte des Modells stehen nicht darin. Was du liest,
ist die Entscheidung und ihre technische Begründung — nicht das, was der Agent sagen wollte.

### Historie und Zähler

Die Historie beginnt mit der ersten Entscheidung, die der Server protokolliert hat; davor gibt es
keine Einträge. Sie liegt im Audit-Protokoll des Servers und steht dort auch nach einem Neustart
zur Verfügung. Die Zähler in der Übersicht zählen dagegen nur den laufenden Serverlauf.

## Der Systemscan

### Starten und abbrechen

**Systemscan starten** startet einen Lauf. Während der Lauf läuft, trägt dieselbe Schaltfläche
**Scan abbrechen** und ein Drehindikator zeigt, dass gearbeitet wird. Ein Abbruch beendet den
Scan, ohne den bisherigen Bericht zu zerstören.

Der Lauf ist serverseitig begrenzt: ein Scan dauert höchstens 100 Sekunden, die anschließende
Bewertung durch den Agenten höchstens 40 Sekunden. Wird die Grenze überschritten, endet der
Lauf mit **Zeitlimit erreicht**.

### Was geprüft wird

| Prüfung | Was der Server liest |
| --- | --- |
| Lokale TCP- und UDP-Ports | Welche Sockets der Rechner oder der Container bindet. |
| Firewall | Welche Firewall-Profile aktiv sind und wie sie eingehend behandeln. |
| Rechte der Konfigurationsdatei | Wer `config.yaml` lesen oder ändern darf. |
| Rechte der Vault-Datei | Wer auf die verschlüsselte `data/vault.bin` zugreifen darf. |
| Systemupdates | Was im lokalen Update-Cache des Systems steht. |
| AuraGo-Konfiguration | Die Sicherheitsprüfung der AuraGo-Konfiguration. |
| Docker-Portfreigaben und Zugriffsrechte | Freigaben, Privilegien und sensible Einbindungen der lokalen Docker-Verbindung. |
| Backups und Dateiintegrität | Exportnachweis, UI-Manifest und lokale Vergleichswerte. |
| Radar | Auf Wunsch der letzte abgeschlossene Scan. |

### Die Prüfungen

Jede Prüfung endet in einem von vier Zuständen:

| Zustand | Bedeutung |
| --- | --- |
| Geprüft | Die Prüfung lief durch und fand nichts. |
| Befund | Die Prüfung fand einen Mangel. |
| Teilweise geprüft | Es gab nur einen Teil der Nachweise. |
| Ungeprüft | Die Quelle war nicht verfügbar — meist fehlende Rechte oder ein fehlendes Werkzeug. |

Die Übersicht nennt dieselbe Bilanz als „x/y Prüfungen“; dabei zählt nur „Geprüft“ als
bestanden.

### Firewall und Updates

Die Firewall-Karte nennt je Profil den Namen, den Zustand und die Standardregel für eingehenden
Verkehr — „Blockiert eingehend standardmäßig“ oder „Erlaubt eingehend standardmäßig“. Die
Update-Karte nennt die Zahl der ausstehenden Updates, die Quelle des Nachweises („Windows-Update-Cache“
oder „Lokaler APT-Index“) und den Zeitstempel des Nachweises.

### Die Fundstellen

Jede Fundstelle trägt einen Schweregrad, einen Regelcode, einen Titel und einen Text. Bei den
technischen Fundstellen liefert die Oberfläche Titel und Text aus ihrer Übersetzung; bei den
Befunden aus der Konfigurationsprüfung kommen Titel und Text vom Server und stehen dort auf
Englisch.

Beispiele für feste Regelcodes der technischen Prüfungen

| Code | Bedeutung |
| --- | --- |
| `listener_scope_drift` | Die Port-Bindung weicht von der Konfiguration ab. |
| `firewall_disabled` | Die Firewall ist deaktiviert. |
| `config_permissions` | Die Rechte der Konfigurationsdatei sind zu weit. |
| `vault_permissions` | Die Rechte der Vault-Datei sind zu weit. |
| `updates_pending` | Im lokalen Cache liegen ausstehende Updates. |
| `docker_wide_binding` | Ein Docker-Port ist auf allen Schnittstellen freigegeben. |

Die Konfigurationsprüfung liefert zusätzlich die Hinweise aus Auragos eigener Sicherheitsprüfung —
etwa „Authentication disabled“, „No HTTPS configured“ oder „Two-factor authentication not
enabled“. Ihre Codes sind dieselben, die auch die Web-UI in der Sicherheitsübersicht verwendet.

### Die Filter im Bericht

Zwei Filter arbeiten auf dem bereits geladenen Bericht, nicht auf dem Server:

- **Fundstellen nach Schweregrad** — eine Knopfgruppe **Alle**, **Kritisch**, **Warnung**,
  **Information** mit den jeweiligen Zahlen. Knöpfe ohne Treffer blendet die Oberfläche aus.
- **Ports nach Adresse, Port oder Dienst** — ein Suchfeld mit dem Hinweis „Nach Port, Adresse oder
  Dienst filtern“. Es greift auf Adresse, Port, Protokoll, Bindung, Prozess, PID und
  Container-Zielport. Neben dem Feld steht „x von insgesamt y“.

Beide Filter sitzen außerhalb der neu aufgebauten Bereiche. Dadurch überstehen Filterwert und
Fokus, während die Oberfläche im Hintergrund weiter nachgeladen wird.

### Die Portlisten

Die Tabelle „Lokale TCP- und UDP-Ports“ führt fünf Spalten:

| Spalte | Inhalt |
| --- | --- |
| Bind-Adresse | Die Adresse, an die der Socket gebunden ist. |
| Port | Der Port; bei Docker-Freigaben als „port → containerport“. |
| Protokoll | TCP oder UDP. |
| Bindung | **Loopback**, **Bestimmte Schnittstelle** oder **Alle Schnittstellen**. |
| Prozess oder Dienst | Der Prozessname und die PID, soweit ermittelbar. |

Bei Docker-Freigaben kommt eine zweite Tabelle für die veröffentlichten Ports hinzu. Findet der
Scan keine lokalen Ports, steht dort „Keine lokalen Ports gefunden.“ Passt nichts zum Filter,
lautet die Zeile „Nichts passt zu diesem Filter.“

### Wie lange der Bericht bleibt

Der letzte abgeschlossene Bericht bleibt im Arbeitsspeicher des Servers und steht dort, bis der
Server neu startet. Auch ein abgebrochener Scan nimmt dem Bericht nichts: Der vorige Stand
bleibt sichtbar, und der Status am Kopf des Berichts meldet den Abbruch.

## Die vier Laufzeitumgebungen

Was der Scan nachweisen kann, hängt davon ab, wo AuraGo läuft:

| Umgebung | Nachweise, die der Scan sieht |
| --- | --- |
| Windows | Lokale Sockets, aktive Windows-Firewall-Profile, Dateizugriffsregeln und ausstehende Updates aus dem lokalen Windows-Update-Cache. |
| Linux | Sockets der lokalen Netzwerk-Namespace, lesbare nftables-Eingangsregeln, Dateimodi und ausstehende Updates aus einem vorhandenen APT-Index. |
| macOS | Sichtbare lokale Sockets, der Zustand der Application-Firewall und POSIX-Dateimodi. |
| Docker | Prüfungen im Container selbst und die Portfreigaben der bereits eingerichteten lokalen Docker-Verbindung. |

SystemGuard nutzt für Docker nur einen lokalen Unix- oder Named-Pipe-Socket
oder den Socket-Proxy aus dem Compose-Setup. Ein entferntes Docker-Ziel liegt außerhalb des
Scanbereichs und liefert keine Freigaben.

## Die Grenzen der Nachweise

Diese Punkte solltest du vor jeder Bewertung des Berichts kennen:

- **Die Erreichbarkeit aus dem Internet bleibt ungeprüft.** Ein gebundener Port zeigt, wo ein
  Dienst lauscht — nicht, ob er von außen erreichbar ist. Die Oberfläche weist darauf bei jedem
  Bericht hin.
- **Es gibt keine Schwachstellenabdeckung.** Der Scan gleicht nichts gegen eine
  Schwachstellen-Datenbank ab und bewertet keine bekannten Schwachstellen der laufenden
  Software. Ein grüner Bericht heißt „kein Auffälliges in diesen Prüfungen“, nicht „sicher“.
- **Firewall-Nachweise hängen an den Rechten.** Auf Linux liest der Scan nftables; wer das nicht
  lesen darf, erhält „Ungeprüft“.
- **Auf macOS gilt die Abdeckung ohne Root-Rechte als teilweise.** Dann fehlen Prozessnamen
  teilweise, und die Prüfung steht auf „Teilweise geprüft“. Die Bindungsart bleibt sichtbar.
- **Versions- und Update-Angaben sind lokale Nachweise.** Sie stammen aus dem Windows-Update-Cache
  oder einem vorhandenen APT-Index und sind keine frische Updateprüfung.
- **Der Bericht ist flüchtig.** Er liegt im Arbeitsspeicher und ist nach einem Neustart der
  AuraGo-Instanz weg.

## Die Bewertung durch den Agenten

Hat der Scan Fundstellen gefunden, lässt der Server sie anschließend vom konfigurierten Agenten
bewerten. Die Bewertung ist eine Priorisierung, keine zweite Prüfung:

- Der Agent bekommt ausschließlich die IDs des Berichts, die Regelcodes und die
  Schweregrade. Keine Dateinhalte, keine Pfade, keine Prozesslisten, keine Zugangsdaten.
- Er wählt bis zu drei IDs aus, die zuerst angesehen werden sollen, und gibt nur diese Liste
  zurück.
- Der Aufruf läuft im bestehenden Modellbudget unter der Kennung `systemguard`. Ist das Budget
  erschöpft, entfällt die Bewertung — der Bericht bleibt trotzdem vollständig nutzbar.
- Ohne Fundstellen gibt es keine Bewertung.

Das Ergebnis steht als eine Zeile im Kopf des Berichts, etwa „Agentenbewertung · Abgeschlossen“.
Mögliche Zustände sind **Abgeschlossen**, **Nicht verfügbar**, **Budgetgrenze erreicht**,
**Zeitlimit erreicht** und **Bewertung fehlgeschlagen**. Schlägt die Bewertung fehl oder ist sie
nicht verfügbar, bleiben die technischen Fundstellen vollständig nutzbar — sie stehen dann nur
ohne Prioritätsmarkierung da.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| „Melde Dich als Administrator an, um SystemGuard über diese Verbindung zu öffnen.“ | Die Sitzung hat keine Administratorrechte, oder die Verbindung kommt von einem entfernten Rechner, während die Web-UI-Anmeldung aus ist. Melde dich an oder öffne SystemGuard lokal im Browser. |
| „Diese Ansicht konnte nicht geladen werden.“ mit **Erneut versuchen** | Der Server war nicht erreichbar oder hat die Anfrage abgelehnt. Noch einmal versuchen; bleibt es dabei, den Serverzustand prüfen. |
| Die Startschaltfläche ist ausgegraut | Der Desktop läuft im schreibgeschützten Modus, oder ein laufender Scan wird gerade abgebrochen. |
| Die Statuszeile bleibt auf „System wird geprüft …“ stehen | Der Scan arbeitet noch. Warte ab oder beende ihn mit **Scan abbrechen**. |
| In der Übersicht stehen Striche statt der Guardian-Zähler | Der LLM Guardian ist nicht bereit oder abgeschaltet. Ohne Guardian gibt es auch keine Guardian-Meldungen in der Historie. |
| „n Guardian-Meldungen konnten nicht erfasst werden.“ | Die Historie hat Lücken. Der Server konnte unter Last nicht alle Ereignisse in die Warteschlange übernehmen. |
| Eine Prüfung zeigt „Ungeprüft“ | Die Nachweisquelle war nicht verfügbar: fehlende Rechte, ein fehlendes Werkzeug oder ein unerreichbarer Docker-Socket. |
| Der Bericht ist nach einem Neustart leer | Berichte liegen nur im Arbeitsspeicher. Nach dem Neustart einmal neu scannen. |
| Die Firewall-Zeile fehlt | Auf dieser Plattform war keine Firewall lesbar. Die Prüfung steht dann auf „Ungeprüft“. |

## Verweise

- [Kapitel 14](14-security.md) — LLM Guardian, Vault, Agent-Dateisystem und Jail: wo SystemGuard
  an die bestehenden Grenzen angrenzt
- [Kapitel 4](04-webui.md) — der Virtual Desktop und die App-Übersicht
- [Kapitel 7](07-configuration.md) — die Konfiguration der AuraGo-Installation
- [Kapitel 8](08-integrations.md) — die Docker-Anbindung und ihre Ports
- [Kapitel 21](21-api-reference.md) — die Desktop-API und ihre Rechte
- [SystemGuard (Deep Dive)](../../systemguard.md) — technische Hintergründe zu Prüfungen, Grenzen
  und Agentenbewertung
- [Desktop API (Deep Dive)](../../desktop-api.md) — Rechte, Read-only-Modus und Aufruflaufzeit
- [LLM Guardian (Deep Dive)](../../guardian_llm_system.md) — die Entscheidungslogik des Guardian

---

**Vorheriges Kapitel:** [Kapitel 39: Forma Studio](./39-forma-studio.md)
**Nächstes Kapitel:** [Kapitel 41: Beyond](./41-beyond.md)
