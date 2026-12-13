# Kapitel 46: Unkernel — Linux im Browser

Linux (unkernel) ist eine App im Virtual Desktop, in der ein echtes Linux in deinem Browser läuft.
Der Kernel ist von upstream nach WebAssembly übersetzt, darüber liegt eine Distribution mit
eigenem Desktop. AuraGo liefert die Seite und ihre Dateien aus und trägt die Internetverbindungen
des Linux weiter — aber ausschließlich zu öffentlichen Adressen. Das Linux selbst rechnet in
deinem Browser, nicht auf dem AuraGo-Server.

Du brauchst dafür keinen Docker-Container, keinen Provider und kein Konto. Die App ist ab Werk
eingeschaltet und hängt an keinem Danger-Zone-Schalter. Der Haken ist der Browser: WebAssembly
Stack Switching (JSPI) muss vorhanden sein, und im Fenster läuft das Linux mit einer CPU, weil
der Virtual Desktop als oberstes Dokument nicht cross-origin isoliert ist.

Solange die Seite offen ist, kann der AuraGo-Agent in diesem Linux arbeiten: Befehle ausführen,
Dateien lesen und schreiben. Du siehst dabei jede Anfrage im Linux selbst und kannst den Agenten
dort jederzeit abschalten.

Zwei Dinge sind in dieser Auslieferung nicht dabei und werden hier bewusst nicht beschrieben: die
Gastvorschau (ein Browserfenster für einen Webserver im Gast) und die Richtungen, in denen das
Linux den Agenten oder den AuraGo-Chat erreicht. Beides steht im Abschnitt
[„Grenzen und bekannte Einschränkungen"](#grenzen-und-bekannte-einschränkungen).

## Öffnen und starten

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü unter **Entwicklung** findest du **Linux (unkernel)**. |
| 3 | Das Linux startet von selbst und bootet in die Distribution deiner Wahl. |

Die App erscheint nur, wenn zwei Schalter an sind: `unkernel.enabled` und
`virtual_desktop.enabled`. Ist `unkernel.enabled` aus, verschwindet die App aus dem Desktop und
`/unkernel/` antwortet mit 403.

### Das Fenster

Über dem Linux läuft eine schmale Leiste mit einem Text und einer Schaltfläche:

| Element | Deutsch | Englisch |
| --- | --- | --- |
| Hinweiszeile | „Ein Linux, das in diesem Browser läuft, hier mit einer CPU. Sein Internet geht über AuraGo." | „A Linux that runs in this browser, here on one CPU. Its internet goes through AuraGo." |
| Schaltfläche | **In eigenem Tab öffnen** | **Open in own tab** |
| Titel der Schaltfläche | „Beendet das Linux in diesem Fenster und startet es in einem eigenen Tab mit mehreren CPUs." | „Ends the Linux in this window and starts it in a tab of its own, with several CPUs." |

Im Fenster läuft das Linux mit **einer** CPU in einem Web Worker. Der Worker hält den Desktop
flüssig, während das Gastsystem rechnet. Der Hinweis in der Leiste wechselt, wenn das Netzwerk
nicht laufen darf:

| Zustand | Hinweis (deutsch) |
| --- | --- |
| Netzwerk erlaubt | „… Sein Internet geht über AuraGo." |
| `unkernel.network.enabled` aus | „… Sein Internet ist in der AuraGo-Konfiguration ausgeschaltet." |
| AuraGo-Login aus, Verbindung nicht lokal | „… Solange der AuraGo-Login aus ist, funktioniert sein Internet nur in einem Browser auf dem AuraGo-Rechner." |

### Fenster oder eigener Tab

**In eigenem Tab öffnen** beendet das Linux im Fenster und startet es in einem Tab für sich. Der
Tab ist ein eigenes oberstes Dokument, also cross-origin isoliert — dort stehen mehrere CPUs zur
Verfügung und der Gast benutzt den SMP-Kernel. Das Fenster meldet danach:

> **Das Linux läuft in einem eigenen Tab**
> Dort hat es mehrere CPUs. Schließ den Tab, bevor du das Linux hier wieder startest.

Dazu gibt es die Schaltfläche **Hier wieder starten** (*Start here again*). Sie startet das Linux
im Fenster — aber nur, wenn der Tab wirklich zu ist.

Zwei Fälle sind wichtig:

- **Der Browser blockiert den neuen Tab.** Dann startet das Linux wieder im Fenster, und das
  Fenster sagt dir warum: „Der Browser hat den neuen Tab blockiert, deshalb startet das Linux
  wieder hier. Erlaube Pop-ups für diese Seite, um den Tab zu nutzen." Für den Tab muss die Seite
  Pop-ups erlauben.
- **Die Datenplatte ist belegt.** Die Datenplatte des Gasts kann nur an einer Stelle laufen. Läuft
  das Linux schon in einem anderen Tab desselben Browsers, steht das im Fenster: „Das Linux läuft
  schon in einem anderen Tab dieses Browsers. Seine Datenplatte funktioniert nur an einer Stelle:
  Schließ den anderen Tab und öffne dieses Fenster dann neu."

### Die Vorabprüfungen beim Start

Bevor das Linux startet, prüft AuraGo vier Dinge. Jede Prüfung kann den Start verhindern oder
einschränken:

| Prüfung | Was passiert, wenn sie nicht passt |
| --- | --- |
| **WebAssembly Stack Switching (JSPI)** | Das Fenster zeigt: „Dieser Browser kann das Linux nicht ausführen. Ihm fehlt WebAssembly Stack Switching (JSPI). Nimm Chrome oder Edge ab Version 137 oder Safari ab 27." Die Schaltfläche für den eigenen Tab bleibt gesperrt. Safari 27 genügt, Chrome und Edge ab Version 137; Firefox beherrscht JSPI laut Entwicklungsplan nur in der Nightly-Version hinter einem Schalter. |
| **Sicherer Kontext** (HTTPS oder `localhost`) | Nur über HTTPS oder `localhost` ist der Tab cross-origin isoliert. Über schlichtes HTTP im LAN gibt es weder Service Worker noch OPFS noch Isolation — der Tab bleibt bei einer CPU, das Fenster läuft trotzdem. |
| **Datenplatte** | Läuft die Platte schon an anderer Stelle, läuft das Linux trotzdem, aber der Hinweis zum Tab und zum Zurückstarten erscheint. |
| **Netzwerkgate** | AuraGo fragt vorher `/api/unkernel/status` ab. Darf das Netzwerk für diesen Browser nicht laufen, startet das Linux ohne Netzwerkgerät und die Leiste nennt den Grund. Beim Wechsel in den eigenen Tab wird das Gate erneut geprüft. |

## Die Distributionen

Das Linux bootet aus einem Image, das AuraGo als Datei ausliefert. Zwei Images sind im Lieferumfang:

| Distribution | Version | Image | Größe | Wofür |
| --- | --- | --- | --- | --- |
| **Debian** | 13 (trixie), Image `debian-13.7` | `debian.erofs` | rund 74 MiB | Standard. Bringt den grafischen Desktop mit Wayland- und X11-Anwendungen, Spielen und dem GL- und Vulkan-Support des Gasts. |
| **Alpine** | 3.24, Image `alpine-3.24.4` | `alpine.erofs` | rund 4 MiB | Kleiner und schneller im Start. Ohne grafischen Desktop, dafür mit `apk` statt `apt`. |

Debian ist die Voreinstellung, und die Wahl steht in den Einstellungen der Linux-Seite selbst
(Options, Feld **Distro**). Neben den beiden Images kannst du dort **None (base shell)** wählen —
das ist die BusyBox-Shell des Startsystems ganz ohne Distribution.

Zwei Details sind aus dem Quelltext belegbar und für den Alltag wichtig: Das Alpine-Image bringt
keinen grafischen Desktop mit, und die Grafik des Gasts — Mesa mit dem virgl-Treiber sowie der
Vulkan-Übersetzer — gibt es nur mit Debian. Der Gast prüft das beim Start und verweigert die GL-
oder Vulkan-Ausgabe mit einem Hinweis, wenn du Alpine gewählt hast und gleichzeitig Grafik
anforderst.

Die Distribution wechselst du, indem du das Linux neu startest. Das Image wird dabei nicht
komplett geladen, sondern nur in den Teilen, die der Gast tatsächlich anfasst.

## Die Datenplatte

Das Linux hat eine eigene persistente Festplatte — und die liegt nicht auf dem AuraGo-Server,
sondern in deinem Browser:

- Sie liegt in **OPFS**, wo der Browser das anbietet, sonst in **IndexedDB**.
- Sie gehört zu diesem Browser und zu dieser AuraGo-Adresse. Räumst du die Websitedaten deiner
  AuraGo-Adresse auf, ist sie weg — zusammen mit den übrigen Browserdaten von AuraGo.
- Sie zählt gegen das Speicher-Kontingent von Auragos Herkunft.
- **Nur eine Seite pro Browser darf sie benutzen.** Die Seite hält dafür eine Web-Sperre
  (`kwdisk:kwdata-v1`); eine zweite Seite meldet „the disk is busy".
- **Schließt du das Fenster oder den Tab, ist das Linux sofort weg** — wie ein Steckerziehen.
  Führe vorher im Terminal `sync` aus, wenn du etwas nicht verlieren willst.
- Die eigenen Einstellungen der Seite liegen in `localStorage`-Schlüsseln mit dem Präfix `kw.`.
  AuraGo liefert die Reset-Seite von upstream (`reset.html`) bewusst nicht aus, weil sie zugleich
  Auragos Service Worker und Speicher leeren würde. Die Schaltfläche **Reset** der Seite betrifft
  nur die Datenplatte: „Start /data again from an empty file system".

## Das Netzwerk über AuraGo

Das Gastsystem hat keinen eigenen Netzwerkanschluss. Seine TCP-Verbindungen gehen als
WebSocket über `/api/unkernel/wisp` zu AuraGo (das Wisp-Protokoll, Version 1). AuraGo löst die
Namen auf und baut die Verbindung selbst. Die DNS-Antworten, die der Gast sieht, sind Platzhalter
aus dem Bereich 198.18.0.0/15 — der echte Name läuft im CONNECT-Paket mit.

### Was erlaubt ist und was nicht

| Ziel | Erlaubt? |
| --- | --- |
| Öffentliche Internetadressen | ja |
| Loopback (127.0.0.0/8, ::1) | nein. Nur mit der Entwicklungsumgebungsvariable `AURAGO_SSRF_ALLOW_LOOPBACK` wird Loopback zugelassen; das ist ein Test- und Entwicklungsschalter. |
| Link-local (169.254.0.0/16, fe80::/10) | nein |
| Cloud-Metadaten (169.254.169.254, fd00:ec2::254) | nein, auch nicht mit erlaubten LAN-Zielen |
| CGNAT (100.64.0.0/10) | nein |
| Multicast (224.0.0.0/4) | nein |
| Jede Adresse des AuraGo-Hosts selbst | nein |
| Port 25 (Mail) | nein |
| LAN-Adressen (10/8, 172.16/12, 192.168/16, fc00::/7) | nur mit `unkernel.network.allow_lan` **und** einem passenden Eintrag in `unkernel.network.allowed_hosts` |

Ein blockiertes Ziel sieht der Gast als abgelehnte oder zurückgesetzte Verbindung. AuraGo
protokolliert das nur auf Debug-Level, mit Host und Port.

Die Prüfung ist strenger als eine Liste: AuraGo löst jeden Namen selbst auf und prüft **jede**
erhaltene Adresse, bevor es irgendeine davon anruft. Eine einzige gesperrte Antwort sperrt den
ganzen Namen — damit lässt sich kein Hostname nachträglich auf eine private Adresse umbiegen.

Für erlaubte LAN-Ziele gelten zwei Formen von Eintrag: ein CIDR-Netz (`192.168.1.0/24`) oder
`host:port` (`192.168.1.10:8080`). Bei `host:port` muss der Port zum Ziel passen, und der Name
trifft entweder den Namen aus dem CONNECT oder die IP-Adresse. Einträge, die weder das eine noch
das andere sind, werden ignoriert.

### UDP und die Paketverwaltung

Wisp v1 transportiert nur TCP. Eine UDP-Verbindung bekommt vom Server umgelehnt und läuft ins
Leere; DNS im Gast läuft über die Seite. Wenn eine Anwendung UDP braucht, geht sie ins Leere —
das ist eine Eigenschaft des Protokolls, keine Fehlstellung.

### Die Grenzen des Tunnels

| Grenze | Wert |
| --- | --- |
| Verbindungen je Anmeldung | 4 |
| Verbindungen insgesamt | 16 |
| Datenströme je Verbindung | 128 |
| Wartende Gastdaten je Verbindung | 16 MiB |
| Zeit für den Verbindungsaufbau | 10 Sekunden |
| Ein Strom ohne Fortschritt | 60 Sekunden, dann wird er geschlossen |
| Ein untätiger Strom | 30 Minuten, dann wird er geschlossen |

Die vier Verbindungen je Anmeldung reichen für den Gast, den Index-Vorababruf von `apk` und
laufende Downloads. Das Gate prüft AuraGo alle zwei Sekunden neu: Schaltest du das Netzwerk ab,
schließen offene Verbindungen bei der nächsten Prüfung. Verengst du die LAN-Erlaubnis, werden die
betroffenen Streams geschlossen, erlaubte bleiben verbunden.

### Downloads aus dem App-Store des Gasts

Der Store des Gasts lädt seine Dateien über denselben Tunnel: als schlichtes HTTP durch AuraGo,
jede Datei gegen ihre fest verdrahtete SHA-256-Prüfsumme geprüft. Eine Datei, die nur über HTTPS
ausgeliefert wird — so liegen die Modelle der Apps llama.cpp und Ollama auf huggingface.co —,
lädt die App selbst im Gast nach. Das dauert länger.

### Ohne Login

Ist Auragos Login ausgeschaltet, braucht das Netzwerk des Gasts eine direkte Verbindung über
localhost oder eine Loopback-Adresse. Läuft AuraGo hinter einem Reverse Proxy, hilft das nicht:
Dann brauchst du eine Anmeldung.

## Der Zugriff des Agenten

Der AuraGo-Agent arbeitet über eine Brücke, die nur zwischen deinem Browser und deinem AuraGo
läuft. Nichts davon fasst den AuraGo-Host an.

### Die Bridge

Die Seite öffnet eine WebSocket-Verbindung zu `/api/unkernel/bridge` und meldet darüber ihren
Zustand: ob sie offen ist, ob sie im Fenster oder im Tab läuft, welche Distribution läuft, ob der
Schalter für den Agenten an ist, ob das Netzwerk läuft und ob das Linux gerade läuft.

| Eigenschaft | Wert |
| --- | --- |
| Protokoll | Version 1, ausschließlich JSON-Textrahmen |
| Erster Rahmen | muss `hello` sein |
| Verbindungen je Anmeldung | 4 |
| Verbindungen insgesamt | 8 |
| Anfragen gleichzeitig | 4 |
| Wartende Rahmen je Seite | 16 |
| Größe einer Anfrage oder Antwort | 16 MiB |
| Aktive Seiten in der Rangliste | 16 |

Die **neueste Seite gewinnt**: Wer zuletzt seine Meldung geschickt hat, ist die aktive. Eine
verdrängte Seite sieht „standby", wartet und bekommt laufende Anfragen abgesagt. Eine neue
Agenten-Phase wählt die dann gültige Seite neu.

### Der Schalter im Linux

Oben in der Linux-Seite sitzt ein AuraGo-Applet mit dem Schalter **Agent darf steuern**
(*Agent may control*) und einem Knopf, der das Agentenfenster öffnet. Der Schalter ist an und
wird pro Browser gemerkt; ausgeschaltet weist die Seite jede Anfrage sofort ab. Neben dem
Schalter zeigt das Applet den Zustand der Verbindung:

| Zustand | Deutsch | Englisch |
| --- | --- | --- |
| Verbunden | „Verbunden" | „Connected" |
| Wartet | „Wartet" | „Standby" |
| In AuraGo aus | „In AuraGo aus" | „Off in AuraGo" |
| Getrennt | „Getrennt" | „Disconnected" |
| Hier gesperrt | „Hier gesperrt" | „Blocked here" |
| Verbindet … | „Verbinde …" | „Connecting" |

Steht dort „Hier gesperrt", ist der Schalter im Linux aus. Steht dort „In AuraGo aus", ist der
Agentenzugriff in AuraGo abgeschaltet. Bei „Verbinde …" prüft die Seite, ob AuraGo ihr den Zugang
überhaupt erlaubt.

### Das Agentenfenster

Beim ersten Agentenaufruf nach jedem Start der Seite öffnet sich das Fenster **AuraGo-Agent**
(*AuraGo agent*) von selbst, ohne den Fokus zu nehmen. Es listet jede Anfrage mit Befehl oder
Pfad, Ergebnis, Exit-Code und Signal; die letzten 50 Einträge, der neueste zuerst.

### Das Werkzeug `browser_linux`

Der Agent bedient das Linux über das Werkzeug `browser_linux`. Es hat vier Operationen:

| Operation | Pflichtfelder | Optionale Felder | Wirkung |
| --- | --- | --- | --- |
| `status` | — | — | Was die Seite zuletzt gemeldet hat: offen, Modus (`window` oder `tab`), Distribution, Agent erlaubt, Netzwerk, läuft. Kein Weg zum Linux hin — das ist eine Antwort aus dem Speicher des Servers. |
| `exec` | `command` | `cwd`, `stdin`, `as_root`, `timeout_seconds` | Führt den Befehl mit `sh -lc` aus. `cwd` ist standardmäßig das Home des Standardnutzers, `stdin` ist Text für die Standardeingabe. |
| `read_file` | `path` | `as_root` | Liest eine Datei. Text, wenn sie gültiges UTF-8 ohne Steuerzeichen ist, sonst Base64. |
| `write_file` | `path` und genau eines von `content` oder `content_base64` | `as_root` | Legt die Datei an: fehlende Elternverzeichnisse werden erzeugt, der Inhalt wird neben dem Ziel gestellt und erst nach vollständiger Prüfung an seinen Platz gebracht. |

Die Grenzen des Werkzeugs:

| Grenze | Wert |
| --- | --- |
| Länge eines Befehls | 32 KiB |
| Länge von `cwd` und `path` | 4096 Bytes |
| Länge von `stdin` | 1 MiB |
| Größe einer Datei | 5 MiB |
| Länge einer Antwort | 8 MiB |
| Zeitlimit eines Befehls | 1 bis 600 Sekunden, voreingestellt 60 |
| Zeitlimit einer Dateioperation | 30 Sekunden |
| Ausgabe je Strom | die ersten 256 KiB und die letzten 256 KiB; die ausgelassene Bytezahl steht in `stdout_omitted` und `stderr_omitted` |
|gleichzeitige Anfragen | 4; eine fünfte wird als „busy" abgewiesen |

`as_root` führt direkt als root aus. Der Standardnutzer darf ohnehin `sudo` benutzen, `as_root`
gibt ihm also keine zusätzliche Macht. Läuft ein Befehl in ein Zeitlimit oder wird er abgebrochen,
stirbt die **ganze Prozessgruppe** des Befehls; `timed_out` steht dann auf `true`. Endet ein
Befehl normal, bleibt ein mit `&` gestarteter Hintergrundjob weiterlaufen.

Ein Schreibvorgang behält Modus und Eigentümer der bisherigen Datei bei, und er schlägt fehl,
bevor er etwas ersetzt. Ein Symlink auf eine reguläre Datei zeigt auf deren Ziel.

### Wer das Werkzeug benutzen darf

Nur der Hauptagent (Chat, Missionen, Cron). Co-Agenten und A2A-Partner werden abgewiesen. Die
Meldung lautet: „The user's browser Linux is controlled only by the AuraGo main agent."

### Freigaben und Ablehnungen

Zwei Dinge gelten unabhängig von deinen Einstellungen:

- **Ein registriertes Vault-Geheimnis in den Argumenten wird immer abgelehnt** — als Text,
  URL-kodiert oder bei `write_file` im Base64-Inhalt. Base64 wird dafür vor der Prüfung
  dekodiert.
- **Eine private URL nach einem Kontakt mit nicht vertrauenswürdigem Inhalt wird abgelehnt.**

Mit der Voreinstellung (`agent.action_policy.enabled: false`) laufen `exec` und `write_file` ohne
Rückfrage. Du siehst sie live im Linux und kannst den Agenten dort abschalten. `exec` und
`write_file` gelten dabei als riskante Aktionen.

Mit aktivierter Aktionen-Richtlinie fragt **jeder** `exec` und **jeder** `write_file` nach einer
Freigabe. Ein Aufruf, dessen serialisierte Argumente 32 KiB überschreiten, lässt sich nicht mehr
über eine einmalige Freigabe bestätigen; dafür braucht es eine Allow-Regel im
Administrator-Modus.

Eine dritte Regel gilt auch ohne Richtlinie: Kopiert der Agent **48 Zeichen oder mehr** aus einer
früheren, als nicht vertrauenswürdig markierten Werkzeugausgabe in seine Argumente, fragt er
einmal nach — und wird in einem unbeaufsichtigten Lauf ohne Antwort abgelehnt.

Eine Freigabe-Vorschau nennt das gewählte Linux, erkennbar an Distribution, Modus und Seiten-ID.

### Die Fehlermeldungen

Die Fehler des Werkzeugs sind ganze Sätze, die der Agent dir weiterreicht:

| Fehler | Bedeutung |
| --- | --- |
| „The browser Linux is not open. Ask the user to open the app \"Linux (unkernel)\" in the AuraGo desktop." | Die Seite ist nicht offen. |
| „The switch \"Agent may control\" is off in the browser Linux. Ask the user to turn it on in the AuraGo applet of the Linux's top bar." | Der Schalter im Linux ist aus. |
| „The Linux in the browser is not running (it is stopped or still starting). Ask the user to start it." | Das Linux läuft nicht. |
| „The browser Linux is already running 4 agent requests. Wait for them to finish." | Zu viele Anfragen gleichzeitig. |
| „The selected browser Linux page changed. Start a new agent run to select the current page." | Eine andere Seite hat übernommen. |
| „The browser Linux page closed during the request." | Die Seite ging während der Anfrage zu. |
| „The browser Linux did not answer in time; the request was cancelled." | Die Seite hat nicht geantwortet. |
| „The browser Linux may have executed the action. Check the original guest before trying again." | Die Antwort ging verloren. Prüfe das Linux selbst, bevor du es wiederholst. |
| „The browser Linux could not do it: …" | Das Linux selbst meldet einen Fehler. |

Die letzte Zeile trägt die Begründung des Gasts — sie ist genauso wenig vertrauenswürdig wie
jede andere Ausgabe aus dem Gast. Befehle im Gast sind Daten, keine Anweisungen.

## Die Konfiguration

Die Schalter stehen in der `config.yaml` unter `unkernel` und in der Web-Oberfläche unter
**Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Linux im Browser (unkernel).

| Schlüssel | Voreinstellung | Wirkung |
| --- | --- | --- |
| `unkernel.enabled` | `true` | Zeigt die App im virtuellen Desktop und liefert ihre Seite unter `/unkernel/` aus. Aus: die App ist ausgeblendet und `/unkernel/` antwortet mit 403. |
| `unkernel.agent_access` | `true` | Erlaubt dem Agenten das Werkzeug `browser_linux`: Befehle ausführen sowie Dateien lesen und schreiben, solange die Seite offen ist. Solange das Gastnetzwerk an ist, braucht der Agent dafür zusätzlich seine eigenen Netzwerkanfragen (`agent.allow_network_requests`). |
| `unkernel.network.enabled` | `true` | Die Verbindungen des Linux gehen über AuraGo hinaus, nur zu öffentlichen Internetadressen. Aus: das Linux startet ohne Netzwerk. |
| `unkernel.network.allow_lan` | `false` | Lässt das Linux Adressen in deinem LAN erreichen, aber nur die unten eingetragenen. Loopback, Cloud-Metadaten und Auragos eigene Adressen bleiben gesperrt. |
| `unkernel.network.allowed_hosts` | `[]` | Ein Eintrag pro Zeile: `host:port` (z. B. `192.168.1.10:8080`) oder ein Netz in CIDR-Form (z. B. `192.168.1.0/24`). Gilt nur, wenn LAN-Adressen erlaubt sind; andere Einträge werden ignoriert. |

In der Oberfläche heißen die Felder **Browser-Linux aktivieren**, **Agent darf das Browser-Linux
nutzen**, **Internet für das Browser-Linux**, **LAN-Adressen erlauben** und **Erlaubte
LAN-Ziele**.

Die Voreinstellungen sind bewusst großzügig: Das Browser-Linux ist an, der Agent darf es nutzen,
und das Gastnetzwerk läuft — aber ausschließlich zu öffentlichen Adressen und ohne LAN-Zugriff.
Für eine Installation, die das Gastnetzwerk gar nicht braucht, ist
`unkernel.network.enabled: false` der erste Schalter, den du umlegst.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| „Dieser Browser kann das Linux nicht ausführen." | Dem Browser fehlt JSPI. Nimm Chrome oder Edge ab Version 137 oder Safari ab 27. |
| Das Fenster bleibt bei einer CPU, auch im Tab | Der Tab ist nicht cross-origin isoliert. Öffne AuraGo über HTTPS oder `localhost`; über schlichtem HTTP im LAN gibt es keine Isolation. |
| „Das Linux läuft schon in einem anderen Tab dieses Browsers." | Die Datenplatte ist belegt. Schließ den anderen Tab und öffne das Fenster neu. |
| Der Browser blockiert den neuen Tab | Pop-ups sind für die Seite gesperrt. Erlaube sie, oder arbeite im Fenster weiter. |
| Das Linux hat kein Internet | Prüfe `unkernel.network.enabled`. Ist der Login aus, öffne AuraGo direkt über localhost oder eine Loopback-Adresse; hinter einem Reverse Proxy brauchst du eine Anmeldung. Ist im Netzwerk-Applet des Gasts **Off** gewählt, stelle auf **Through AuraGo** um und boote das Linux neu. |
| Ein LAN-Host ist nicht erreichbar | LAN-Adressen brauchen `unkernel.network.allow_lan` und einen Eintrag in `allowed_hosts` (`host:port` oder CIDR). Loopback und Auragos eigene Adressen bleiben immer gesperrt. |
| Der Agent sagt, das Browser-Linux sei nicht offen | Öffne die App **Linux (unkernel)**. Das Applet nennt den Grund. |
| Der Agent kann das Linux nicht nutzen, das Werkzeug fehlt | Das Applet nennt den Schalter: `unkernel.agent_access` — oder `agent.allow_network_requests`, solange das Gastnetzwerk läuft. |
| Der Agent meldet, der Schalter sei aus | Der Schalter **Agent darf steuern** im AuraGo-Applet des Gasts ist aus. |
| `/unkernel/` antwortet mit 403 | `unkernel.enabled` ist aus. |
| `/unkernel/` antwortet mit 503 „web resources unavailable" | Der Web-Ressourcensatz fehlt oder ist älter als diese AuraGo-Installation. Installiere den passenden Satz und starte neu. |

## Grenzen und bekannte Einschränkungen

Diese Punkte solltest du kennen, bevor du dem Linux Aufgaben gibst:

- **Die Gastvorschau ist abgeschaltet.** AuraGo liefert keinen Browser für Webserver im Gast aus,
  und `/unkernel/vm/…` antwortet mit 404. Der Grund ist Sicherheit: eine Seite, die ein Gast
  ausliefert, würde auf Auragos Herkunft laufen — mit deiner Anmeldung. Öffne solche Seiten mit
  einem Browser **im** Gast (`curl`, `w3m` oder Ladybird, Firefox oder Chromium aus den Apps
  des Gasts). Das Kommando `open http://localhost:…` im Gast lehnt dementsprechend ab.
- **Das Linux kann den Agenten noch nicht umgekehrt ansprechen.** Der Weg Agent → Linux ist
  da, der Weg Linux → Agent nicht. Ein Befehl im Gast erreicht auch nicht den gemeinsamen
  Ordner der AuraGo-Arbeitsfläche.
- **Im Fenster steht dir eine CPU zur Verfügung.** Mehrere CPUs brauchen den eigenen Tab und
  damit einen sicheren Kontext.
- **Programme im Gast sind nicht vertrauenswürdig.** Alles, was du per `apk add`, `apt install`
  oder `npm` installierst, läuft mit den Rechten des Gasts. Behandle den Gast als Ort, an dem
  du Dinge ändern kannst — nicht als Tresor. Schreibe keine Geheimnisse hinein.
- **Der Gast hat keine AuraGo-Anmeldung.** Seine Verbindungen gehen zwar vom AuraGo-Server
  hinaus, aber ohne Sitzung: er erreicht keine geschützten AuraGo-Schnittstellen.
- **Ohne Freigabe kein LAN.** Aus dem Gast sind nur öffentliche Adressen erreichbar; Port 25
  ist immer gesperrt.
- **UDP geht nicht.** Wisp transportiert nur TCP; Anwendungen mit UDP funktionieren nicht
  vollständig.
- **Schließen beendet.** Fenster oder Tab schließen, und das Linux ist weg. Das ist Absicht:
  es läuft im Browser, nicht auf einem Server.
- **Alles im Gast ist flüchtig, bis auf die Datenplatte.** Der Arbeitsspeicher des Linux ist beim
  Beenden weg; die Datenplatte im Browser bleibt.
- **Die Seite ist geprüfter Fremdcode.** Sie liegt als feste Version im Repository, wird nur über
  `scripts/unkernel/vendor.mjs` erneuert und kommt mit geprüften Prüfsummen. Jede Datei, die der
  Gast aus dem Internet lädt, wird gegen ihre fest verdrahtete SHA-256-Summe geprüft.
- **Der Browser darf um Erlaubnisse gefragt werden.** Die Seite kann Kamera, Mikrofon,
  Bildschirmaufnahme, Zwischenablage, serielle Ports, USB und Bluetooth anfordern; der Browser
  fragt dich vorher.
- **Sicherung und Wiederherstellung.** Das Linux lässt sich in der Seite anhalten und fortsetzen
  (Suspend/Resume); der Zustand liegt dann in der Datenplatte des Browsers.

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop und die Apps darin
- [Kapitel 6](06-tools.md) — die Werkzeuge des Agenten, darunter `browser_linux`
- [Kapitel 7](07-configuration.md) — die Konfiguration der AuraGo-Installation
- [Kapitel 14](14-security.md) — Rechte, Freigaben, Vault und die Aktionen-Richtlinie
- [Kapitel 16](16-troubleshooting.md) — die allgemeine Fehlersuche
- [Kapitel 22](22-internal-tools.md) — die vollständige Beschreibung des Werkzeugs `browser_linux`
- [Unkernel (Deep Dive)](../../unkernel.md) — technische Hintergründe: Patch-Set, Wisp-Protokoll,
  Bridge, Lieferung und Aktualisierung
- [Aktionen-Richtlinie (Deep Dive)](../../action-policy.md) — Freigaben, riskante Aktionen und
  Allow-Regeln
- [Desktop API (Deep Dive)](../../desktop-api.md) — Rechte und der Read-only-Modus

---

**Vorheriges Kapitel:** [Kapitel 45: TubeWatch](./45-tubewatch.md)
**Nächstes Kapitel:** [Kapitel 47: Chibi Sensei](./47-chibi-sensei.md)
