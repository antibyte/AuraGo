# Kapitel 48: TurboFlash — Firmware im Browser flashen

TurboFlash ist eine App im Virtual Desktop. Sie schreibt Firmware auf ausgewählte
Mikrocontroller und prüft das Ergebnis durch Rücklesen — vollständig im Browser, ohne
Zusatzsoftware und ohne dass eine Datei den Rechner verlässt.

Der entscheidende Punkt: **Das Board hängt am Rechner mit dem geöffneten Browser, nicht am
AuraGo-Server.** TurboFlash arbeitet mit Web Serial und WebUSB, also mit den Schnittstellen, die
Chrome und Edge dem Browser direkt geben. Der Server liefert nur die App aus und prüft, ob du
den Hardwarezugriff freigegeben hast.

Der Profilkatalog umfasst 18 Ziele für AVR-, ESP32- und STM32-Boards, jeweils mit Protokoll,
Verdrahtung, erlaubtem Flashbereich und Prüfverfahren. Ein Flashvorgang läuft immer mit einem
Plan: TurboFlash berechnet davor die betroffenen Flashseiten, schreibt nur diese und liest sie
danach wieder ein.

## Inhaltsverzeichnis

1. [Öffnen und starten](#öffnen-und-starten)
2. [Was TurboFlash braucht](#was-turboflash-braucht)
3. [Die Hardware-Freigaben des Desktops](#die-hardware-freigaben-des-desktops)
4. [Die Oberfläche auf einen Blick](#die-oberfläche-auf-einen-blick)
5. [Die Board-Profile](#die-board-profile)
6. [Verdrahtung und Bootmodus](#verdrahtung-und-bootmodus)
7. [Die Firmware-Datei wählen](#die-firmware-datei-wählen)
8. [Der Schreibplan](#der-schreibplan)
9. [Der Flashvorgang](#der-flashvorgang)
10. [Rücklesen und Verifikation](#rücklesen-und-verifikation)
11. [Abbruch und Wiederaufnahme](#abbruch-und-wiederaufnahme)
12. [Konfiguration](#konfiguration)
13. [Grenzen](#grenzen)
14. [Fehlersuche](#fehlersuche)
15. [Verweise](#verweise)

---

## Öffnen und starten

TurboFlash ist fester Bestandteil des Virtual Desktop und hat **keinen eigenen Schalter**. Die App
taucht im Startmenü unter **Entwicklung** auf, sobald der Virtual Desktop läuft
(`virtual_desktop.enabled`). Auch wenn die Hardwarefreigaben noch aus sind, bleibt die App
sichtbar — sie zeigt dir dann, welche Freigabe fehlt.

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche — im Browser, in dem auch das Board hängt. |
| 2 | Im Startmenü unter **Entwicklung** findest du **TurboFlash**. |
| 3 | Wähle unter **Board und Anschluss** das Ziel aus der Liste. |
| 4 | Beachte den Verdrahtungshinweis unter der Auswahl und richte Kabel und Bootmodus danach ein. |
| 5 | Klicke **Gerät auswählen** und bestätige die Geräteauswahl des Browsers. |
| 6 | Wähle die Firmwaredatei (oder ziehe sie in das Fenster) und prüfe die **Betroffenen Flashbereiche**. |
| 7 | Klicke **Firmware flashen** und warte auf die Prüfung. |

Die App lässt sich jederzeit öffnen. Sie sendet nichts an den AuraGo-Server, solange du kein
Gerät auswählst und keinen Flashvorgang startest. Sie braucht einen Browser, der Web Serial und
WebUSB beherrscht — in der Praxis Chrome oder Edge auf einem Desktop-Rechner. Firefox und Safari
bringen kein Web Serial mit.

## Was TurboFlash braucht

| Voraussetzung | Bedeutung |
| --- | --- |
| Chrome oder Edge auf dem Rechner mit dem Board | Nur diese Browser stellen Web Serial und WebUSB bereit. |
| HTTPS oder `localhost` | Web Serial und WebUSB arbeiten nur in einem sicheren Kontext. |
| Das oberste Fenster | Eingebettete Ansichten, Workspace-Dokumente und Vorschauen bekommen vom Server kein Serial- und kein USB-Recht; dort meldet sich TurboFlash mit „Öffne den Desktop in einem eigenen Fenster über HTTPS oder localhost.“ |
| Administratorrechte in AuraGo | Die Hardwarefreigaben werden nur an Administratoren ausgeliefert. |
| Ein beschreibbares Gerät (`virtual_desktop.readonly` aus) | Im Nur-Lese-Modus ist das Flashen abgeschaltet. |
| Das Board oder der Programmer am Browser-Rechner | Nicht am AuraGo-Server, nicht im Docker-Container. |
| Die passende Hardware-Freigabe | Serielle Profile brauchen die Serial-Freigabe, USB-Profile die USB-Freigabe. |

TurboFlash braucht **keinen Docker-Container, keinen LLM-Anbieter und keine Netzverbindung**. Es
gibt kein AuraGo-Werkzeug, mit dem der Agent Firmware schreiben könnte: Flashen ist eine
Handlung, die ausschließlich du im Browser auslöst.

Der Browser wählt das Profil, liest die Firmware, berechnet den Plan, öffnet das Gerät, schreibt
und prüft. Der AuraGo-Server liefert nur die App aus und prüft, ob die Hardwarefreigabe erteilt
ist. Das Board empfängt den Flashinhalt, liest ihn zurück und bildet die Prüfsumme.

## Die Hardware-Freigaben des Desktops

AuraGo gibt den Hardwarezugriff nicht mit dem Desktop selbst frei, sondern mit zwei eigenen
Schaltern. Beide stehen in der Web-Oberfläche unter **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** und sind
**ab Werk aus**:

| Schalter | Web-UI | Freigabe für |
| --- | --- | --- |
| `virtual_desktop.serial_browser_enabled` | **Serielle Anschlüsse an diesem Computer** | Web Serial: Uno, Nano, Mega, Leonardo, Micro, ATtiny1616, ESP32, STM32 über UART |
| `virtual_desktop.usb_browser_enabled` | **USB-Geräte an diesem Computer** | WebUSB: USBasp, STM32F411 über DFU, ST-LINK, CMSIS-DAP |

Die Freigaben sind unabhängig voneinander und wirken nur für das jeweilige Transportverfahren.
Ein ESP32-Profil braucht also die Serial-Freigabe, ein ST-LINK-Profil die USB-Freigabe. Wer
beide einschaltet, kann beide Arten von Boards bedienen.

Für beide Schalter gilt:

- **Nur für Administratoren.** Eine angemeldete Sitzung ohne Administratorrechte bekommt die
  Freigabe nicht zu sehen — auch nicht über ein API-Token.
- **Im Nur-Lese-Modus sind sie wirkungslos.** Der Server zieht sie zurück, sobald
  `virtual_desktop.readonly` gesetzt ist.
- **Sie gelten für den Browser-Rechner**, nicht für den AuraGo-Server. Ein USB-Programmer am
  Server ist nicht erreichbar.

Änderst du einen der beiden Schalter, während ein Flashvorgang läuft, bricht der Vorgang ab: Die
App beobachtet die Live-Freigabe und stoppt den Schreibvorgang.

### Was die App meldet, wenn etwas fehlt

Fehlt eine Voraussetzung, steht der Grund als Klartext in der App — nicht als Fehlermeldung
nach dem Versuch:

| Meldung in der App | Bedeutung |
| --- | --- |
| Der Desktop-Hardwarezugriff ist nicht verfügbar. | Der Virtual Desktop ist abgeschaltet. |
| Im Nur-Lese-Modus ist Flashen deaktiviert. | `virtual_desktop.readonly` ist gesetzt. |
| Öffne den Desktop in einem eigenen Fenster über HTTPS oder localhost. | Kein sicherer Kontext oder die App läuft eingebettet. |
| Nutze Chrome oder Edge am Desktop mit Unterstützung für diesen Anschluss. | Der Browser oder die Seite erlaubt das Verfahren nicht. |
| Aktiviere „Serielle Anschlüsse an diesem Computer“ … | Die Serial-Freigabe fehlt. |
| Aktiviere „USB-Geräte an diesem Computer“ … | Die USB-Freigabe fehlt. |

## Die Oberfläche auf einen Blick

Die App ist in zwei Bereiche geteilt: einen scrollbaren Körper mit Ziel, Firmware und einer
Illustration des gewählten Boards — und darüber eine feste Aktionsleiste mit den Schaltflächen
und dem Fortschritt.

| Bereich | Inhalt |
| --- | --- |
| Kopf | Einleitungssatz und ein Abzeichen mit dem Transport: **Web Serial** oder **WebUSB**. Ohne gewähltes Profil steht dort nichts. |
| **Zielgerät** | Auswahl **Board und Anschluss** (gruppiert nach AVR, ESP32, STM32), Verdrahtungshinweis, Schaltfläche **Gerät auswählen**, Anzeige **Gerät ausgewählt**, Zeile mit der fehlenden Freigabe. |
| **Firmware** | Schaltfläche **Wähle die Firmwaredateien oder ziehe sie hierher**, Liste der gewählten Dateien mit optionaler **Startadresse**, Liste **Betroffene Flashbereiche**, Fehlerzeile. |
| Illustration | Eine transparente Aufnahme des gewählten Boards. Ohne Profil steht dort das TurboFlash-Logo. |

### Die Aktionsleiste

| Bedienelement | Wirkung |
| --- | --- |
| Zustimmungshaken | Nur bei den USBasp-Profilen sichtbar: „Ich bestätige das Löschen des gesamten AVR-Flashs einschließlich Bootloader. Je nach Fuse-Einstellung kann auch der EEPROM gelöscht werden.“ Ohne den Haken bleibt **Firmware flashen** gesperrt. |
| **Firmware flashen** | Startet den Vorgang. Aktiv, sobald Profil, Gerät und Plan vorliegen. |
| **Abbrechen** | Bricht einen laufenden Vorgang ab. Nur während eines Laufs sichtbar. |
| **Bootloader-Port auswählen** | Erscheint nur, wenn das Board einen eigenen Bootloader-Port öffnet (Leonardo, Micro). |
| Fortschrittsbalken | Ohne feste Länge, solange das Ziel noch nicht erkannt ist; danach zählt er die Flashseiten. |
| Statuszeile | Die aktuelle Phase: Zielgerät wird erkannt …, Flashseiten werden vorbereitet …, Firmware wird geschrieben …, Flash wird geprüft … |
| Detailzeile | Der konkrete Fehlercode mit Klartext, zum Beispiel bei einer Prüfverweigerung. |

## Die Board-Profile

Die Auswahl ist nach Familien gruppiert. Jedes Profil beschreibt genau ein Ziel: ein Protokoll,
einen erlaubten Flashbereich, eine Seitengröße und eine Identitätsprüfung. Zwei Profile teilen
sich dieselbe Illustration: Die beiden Nano-Varianten und die beiden STM32F103-Wege nutzen
jeweils das Bild desselben Boards.

| Profil | Familie | Transport | Protokoll | Datei | Flashbereich |
| --- | --- | --- | --- | --- | --- |
| Arduino Uno R3 | AVR | Web Serial | STK500v1 | HEX | 32256 Byte, Seite 128 Byte |
| Arduino Nano (Optiboot) | AVR | Web Serial | STK500v1 | HEX | 30720 Byte, Seite 128 Byte |
| Arduino Nano (ATmegaBOOT) | AVR | Web Serial | STK500v1 | HEX | 30720 Byte, Seite 128 Byte |
| Arduino Mega 2560 | AVR | Web Serial | STK500v2 | HEX | 253952 Byte, Seite 256 Byte |
| Arduino Leonardo | AVR | Web Serial | AVR109 (Caterina) | HEX | 28672 Byte, Seite 128 Byte |
| Arduino Micro | AVR | Web Serial | AVR109 (Caterina) | HEX | 28672 Byte, Seite 128 Byte |
| ATmega328P · USBasp | AVR | WebUSB | USBasp | HEX | 32768 Byte, Seite 128 Byte |
| ATtiny85 · USBasp | AVR | WebUSB | USBasp | HEX | 8192 Byte, Seite 64 Byte |
| ATtiny1616 · SerialUPDI | AVR | Web Serial | SerialUPDI | HEX | 16384 Byte, Seite 64 Byte |
| ESP32 | ESP32 | Web Serial | esptool ROM-Loader und RAM-Stub | BIN | 16 MiB, Seite 4096 Byte |
| ESP32-S2 | ESP32 | Web Serial | esptool ROM-Loader und RAM-Stub | BIN | 16 MiB, Seite 4096 Byte |
| ESP32-S3 | ESP32 | Web Serial | esptool ROM-Loader und RAM-Stub | BIN | 16 MiB, Seite 4096 Byte |
| ESP32-C3 | ESP32 | Web Serial | esptool ROM-Loader und RAM-Stub | BIN | 16 MiB, Seite 4096 Byte |
| ESP32-C6 | ESP32 | Web Serial | esptool ROM-Loader und RAM-Stub | BIN | 16 MiB, Seite 4096 Byte |
| STM32F103C8 · UART | STM32 | Web Serial | ST ROM-Bootloader über UART | HEX, BIN | 65536 Byte ab 0x08000000, Seite 1024 Byte |
| STM32F411CE · USB-DFU | STM32 | WebUSB | ST ROM DFU | HEX, BIN | 512 KiB ab 0x08000000, Sektoren 16/64/128 KiB |
| STM32F103C8 · ST-LINK | STM32 | WebUSB | SWD über ST-LINK | HEX, BIN | 65536 Byte ab 0x08000000, Seite 1024 Byte |
| STM32F103C8 · CMSIS-DAP v2 | STM32 | WebUSB | SWD über CMSIS-DAP v2 | HEX, BIN | 65536 Byte ab 0x08000000, Seite 1024 Byte |

### Der Identitätscheck

Vor dem ersten Schreibbefehl liest TurboFlash die Kennung des Chips und bricht ab, wenn sie nicht
zum Profil passt. Das ist der Schutz gegen „Falsches Board, richtige Datei“:

| Familie | Prüfung |
| --- | --- |
| AVR (seriell) | Die drei Signaturbytes des Controllers, zum Beispiel 0x1E 0x95 0x0F beim ATmega328P. |
| AVR (USBasp) | Dieselbe Signaturprüfung, zusätzlich nach dem Löschen erneut. |
| ATtiny1616 | Die Signaturzeile im NVM-Bereich. |
| ESP32 | Der aus dem ROM gemeldete Chipname muss zum Profil passen (ESP32, ESP32S2, ESP32S3, ESP32C3, ESP32C6). Zusätzlich werden der Chip im Image-Header, die gemeldete Flashgröße und der Schutzzustand geprüft. |
| STM32 UART | Die Ziel-ID des Bootloaders (0x410 für den F103) und die gemeldete Flashgröße. |
| STM32 DFU | Das vom Bootloader gemeldete interne Flashlayout muss Sektor für Sektor zum Profil passen. |
| STM32 SWD | Die Ziel-ID 0x410 und die Flashgröße aus dem Ziel; der Flash muss entsperrt sein. |
| STM32 ST-LINK | Zusätzlich zur Ziel-ID prüft TurboFlash die Firmware der Probe. |

Ein Mismatch bricht mit „Der angeschlossene Chip passt nicht zum gewählten Profil“ ab; beim
DFU-Profil mit „Das DFU-Gerät meldet ein anderes internes Flashlayout“, beim ESP32-Image mit
„Der Firmwareheader nennt einen anderen ESP32-Chip“, bei einem geschützten Gerät mit „Das Gerät
ist geschützt oder erlaubt den benötigten Flashzugriff nicht“, bei einer zu alten Probe mit
„Aktualisiere die ST-LINK-Firmware und verbinde den Programmer im Normalmodus neu.“

## Verdrahtung und Bootmodus

Unter der Profilauswahl steht ein kurzer Verdrahtungshinweis, der zum gewählten Protokoll passt.
Die wichtigsten Punkte:

| Protokoll | Hinweis der App |
| --- | --- |
| STK500v1 und v2 (Uno, Nano, Mega) | Verbinde das Board mit einem USB-Datenkabel. TurboFlash startet den seriellen Bootloader neu. |
| AVR109 (Leonardo, Micro) | Verbinde das Board per USB. Der Reset mit 1200 Baud öffnet einen eigenen Bootloader-Port. |
| USBasp | Verbinde USBasp mit den ISP-Pins. Prüfe die Zielversorgung und den Spannungsjumper am Programmer. |
| SerialUPDI | Verbinde einen spannungskompatiblen SerialUPDI-Adapter über eine Datenleitung und gemeinsame Masse. |
| ESP32 | Verbinde ein USB-Datenkabel. Halte bei Bedarf BOOT gedrückt, tippe auf RESET und lass BOOT los. |
| STM32 UART | Verbinde einen 3,3-V-UART-Adapter mit gekreuztem TX/RX und gemeinsamer Masse. Setze BOOT0 auf High und starte das Board neu. |
| STM32 DFU | Starte den STM32-ROM-Bootloader und verbinde den nativen USB-Port. Die DFU-Schnittstelle kann einen passenden Treiber benötigen. |
| STM32 SWD | Verbinde SWDIO, SWCLK und Masse sowie bei Bedarf die Referenzspannung. Versorge das Ziel und verbinde den Programmer per USB. |

Zusätzlich aus der Gerätedokumentation: Der STM32-UART-Bootloader hört auf PA9 (TX) und PA10
(RX) — der Adapter-TX geht an PA10, der Adapter-RX an PA9. Das Ziel wird so versorgt, wie es die
Probe verlangt. Ein USBasp mit 5-V-Signalpegel braucht ein passendes Ziel oder einen
Pegelwandler. Schließe jede Software, die denselben Port schon hält: Ein USB-Kabel ohne
Datenleitungen lässt das Board gar nicht erst erscheinen. Unter Windows braucht WebUSB einen
WinUSB-kompatiblen Treiber für die jeweilige USB-Schnittstelle, unter Linux passende
udev-Berechtigungen.

## Die Firmware-Datei wählen

Die Datei wählst du über die Schaltfläche **Wähle die Firmwaredateien oder ziehe sie hierher** —
oder per Drag & Drop in das Firmware-Feld.

| Dateityp | Adresse | Einsatz |
| --- | --- | --- |
| `.hex` | Steht in der Datei (Intel-HEX-Datensätze mit erweiterten Adressen). | AVR-Boards und STM32, wenn das Boardprogramm HEX erzeugt. |
| `.bin` | Muss von dir eingegeben werden. | ESP32 und STM32, wenn das Boardprogramm ein reines Binärbild erzeugt. |

Die Dateiendung entscheidet, wie TurboFlash die Datei liest. Passt die Endung nicht zum Profil,
wird die Datei abgewiesen.

### Startadressen für BIN-Dateien

Jede BIN-Datei bekommt ein eigenes Feld **Startadresse**. Für eine einzelne Datei füllt TurboFlash
die Adresse des Profils vor (beim ESP32 also 0x0, bei den STM32-Profilen 0x08000000). Bei
mehreren Dateien bleiben die Felder leer und du trägst die Offsets selbst ein.

- Format: `0x` gefolgt von bis zu acht Hexadezimalziffern oder bis zu zehn Dezimalziffern.
- Für ESP32 müssen die Adressen an **4 KiB** ausgerichtet sein; sonst lehnt TurboFlash die Datei
  ab.
- Für die STM32-Profile muss die Adresse im Flashbereich des Profils liegen.

### ESP32 mit mehreren Dateien

Ein ESP32-Image besteht in der Regel aus mehreren Teilen: Bootloader, Partitionstabelle und
Anwendung. Wähle alle Teile als einzelne BIN-Dateien aus und trage für jeden Teil den Offset aus
dem Build-Ausgabeprotokoll ein. TurboFlash legt sie in einem einzigen Vorgang auf dem Board ab.
Die Reihenfolge der Dateien ist egal, weil jede Datei ihre eigene Adresse trägt — was zählt, ist
der korrekte Offset.

### Grenzen der Dateiauswahl

| Grenze | Wert |
| --- | --- |
| Dateien je Profil | 1, bei ESP32 bis zu 16 |
| Gesamtgröße der gewählten Dateien | 32 MiB |
| Größe des zusammengeführten Images | 16 MiB |
| Erlaubte Endungen | `.hex`, `.bin` — je nach Profil |

## Der Schreibplan

Bevor irgendetwas geschrieben wird, liest TurboFlash die Datei, berechnet daraus den Plan und
zeigt das Ergebnis unter **Betroffene Flashbereiche** an — als Liste von Adressen wie
„0x08000000 – 0x080003FF“. Dieser Plan ist die Grundlage für alles Weitere: Es wird genau diese
Seite geschrieben, und genau diese Seite wird zurückgelesen.

### Wie der Plan entsteht

1. Die Datei wird gelesen: HEX-Datensätze werden mit ihren Adressen übernommen, BIN-Dateien
   bekommen die eingegebene Startadresse.
2. Benachbarte Bereiche werden zusammengeführt. **Überlappende** Bereiche werden abgewiesen —
   eine Datei darf also nicht zweimal dieselbe Adresse belegen.
3. Jeder Bereich wird in die Flashseiten des Profils zerlegt: 128 Byte bei den AVR-Boards, 1024
   Byte beim STM32 UART und SWD, 4096 Byte beim ESP32, Sektoren beim DFU-Profil.
4. Bereiche außerhalb des erlaubten Flashbereichs des Profils werden abgewiesen.

### Was mit den nicht beschriebenen Bytes passiert

Bei den Profilen, die seitenweise schreiben können, liest TurboFlash jede teilweise beschriebene
Seite vorher aus dem Board, ersetzt nur die beschriebenen Bytes und schreibt die ganze Seite
zurück. Der Rest der Seite bleibt unverändert — ein ESP32- oder STM32-Image löscht den Rest des
Flashs also nicht.

Eine Ausnahme ist der USBasp: Dort löscht der Programmer den **gesamten** Chip, bevor er
schreibt. Deshalb ist dort eine eigene Zustimmung nötig, und die Anzeige der betroffenen
Bereiche umfasst dann den kompletten Flash.

## Der Flashvorgang

**Firmware flashen** startet den Vorgang. Die Statuszeile nennt danach die Phase:

| Phase | Was passiert |
| --- | --- |
| Zielgerät wird erkannt … | Der Port oder das USB-Gerät wird geöffnet, die Chipidentität wird gelesen. |
| Flashseiten werden vorbereitet … | Die zu schreibenden Seiten werden erzeugt; teilweise beschriebene Seiten werden dabei aus dem Board gelesen. |
| Firmware wird geschrieben … | Die Seiten werden geschrieben. Beim ESP32 fasst der Writer die Seiten zu einem Durchgang zusammen. |
| Flash wird geprüft … | Jede geplante Seite wird zurückgelesen und verglichen. |

Der Fortschrittsbalken zählt während der Schreib- und Prüfphase die Seiten; er hat keine feste
Länge, das Ganze hängt an Board und Dateigröße.

### Der Bootloader-Port

Leonardo und Micro öffnen beim Reset einen eigenen Bootloader-Port. TurboFlash löst das in zwei
Schritten: Erst setzt es das Board mit einem Reset auf 1200 Baud zurück, dann fordert es dich
mit **Bootloader-Port auswählen** auf, den seriellen Port des Bootloaders zu bestätigen. Erscheint
der Port nicht — oder verschwindet er wieder — öffne die Auswahl erneut und setze das Board
zurück. Du hast dafür 45 Sekunden Zeit.

Erwählst du den falschen Port, bricht der Vorgang mit „Der angeschlossene Chip passt nicht zum
gewählten Profil“ ab, bevor geschrieben wird.

### Nur ein Vorgang zur Zeit

TurboFlash lässt pro Browserherkunft nur einen Flashvorgang laufen. Startest du in einem zweiten
Tab, bekommst du „TurboFlash flasht bereits in einem anderen Fenster oder Tab.“ — der zweite
Vorgang startet nicht.

## Rücklesen und Verifikation

Der wichtigste Unterschied zu einem klassischen Flash-Werkzeug: **TurboFlash prüft das Ergebnis
und meldet den Erfolg erst danach.** Ein grüner Status bedeutet „gelesen und verglichen“, nicht
„geschrieben“.

| Profil | Wie geprüft wird |
| --- | --- |
| AVR (STK500v1, STK500v2, AVR109), USBasp, ATtiny1616 (SerialUPDI), STM32 UART, DFU, SWD | Jede geplante Seite wird zurückgelesen und byteweise mit der geplanten Fassung verglichen. |
| ESP32 | Der RAM-Stub bildet eine MD5-Prüfsumme über jeden geschriebenen Bereich; TurboFlash vergleicht sie mit der lokal berechneten Summe. |

Stimmen die Daten nicht überein, bricht TurboFlash mit „Die aus dem Flash gelesenen Daten
weichen von der Firmware ab“ ab. Da bis dahin geschrieben wurde, lautet das Ergebnis in der App
**„Flashvorgang unterbrochen. Verbinde das Gerät neu und flashe die Firmware erneut.“**

### Was nach der Prüfung passiert

| Profil | Abschluss |
| --- | --- |
| AVR (seriell) | Der Bootloader wird verlassen, das Board läuft normal an. |
| ESP32 | Das Board wird hart zurückgesetzt und startet die neue Firmware. |
| STM32 UART | Der Bootloader wird, wenn er es unterstützt, zum Start veranlasst. |
| STM32 DFU | Der Download endet mit einem leeren DFU-DOWNLOAD, der das Manifest auslöst. Das Board muss danach **von Hand** in den normalen Bootmodus zurück und neu gestartet werden. |
| STM32 SWD | Der Flash wird wieder gesperrt und der Kern zurückgesetzt. |
| USBasp | Kein Abschlussbefehl — der Chip wurde vollständig gelöscht und beschrieben. |

Beim DFU-Profil ist das die einzige Stelle, an der TurboFlash bewusst keine Arbeit für dich
übernimmt. Dort steht nach erfolgreicher Prüfung: **„Flash geprüft. Stelle den normalen
Bootmodus wieder her und setze das Board zurück.“**

## Abbruch und Wiederaufnahme

| Auslöser | Was passiert |
| --- | --- |
| **Abbrechen** in der Aktionsleiste | Der Vorgang endet mit „Vorgang abgebrochen.“ |
| Gerät wird getrennt | Der Vorgang endet mit „Das Gerät wurde getrennt.“ |
| Freigabe wird entzogen | Der Vorgang endet, das Gerät wird verworfen. |
| Sitzung endet oder Fenster wird geschlossen | Der Vorgang endet; offene Geräte werden geschlossen. |

Wurde bereits geschrieben, gilt das Ergebnis als **unterbrochen**: „Flashvorgang unterbrochen.
Verbinde das Gerät neu und flashe die Firmware erneut.“ Dann ist der Flash möglicherweise
unvollständig, und es gibt **keine automatische Wiederholung**. Du verbindest das Gerät neu und
flashst das vollständige Image erneut. Nach jedem Abbruch wird die Verbindung sauber geschlossen,
damit ein neues Board angeschlossen werden kann.

## Konfiguration

TurboFlash hat **keine eigenen Einstellungen**. Alles, was es beeinflusst, sind die Schalter der
Umgebung:

| Schalter | Wirkung |
| --- | --- |
| `virtual_desktop.enabled` | Der Virtual Desktop läuft — TurboFlash startet mit. |
| `virtual_desktop.readonly` | Der Desktop ist schreibgeschützt; das Flashen ist abgeschaltet. |
| `virtual_desktop.serial_browser_enabled` | Erlaubt die Web-Serial-Profile. |
| `virtual_desktop.usb_browser_enabled` | Erlaubt die WebUSB-Profile. |

TurboFlash speichert nichts: keine Firmware, keine Gerätedaten, keine Protokolle. Es gibt keine
Datenbank, keine Konfigurationsdatei und keinen Cache außerhalb des Browsers. Nach dem Schließen
des Fensters ist nichts übrig.

## Grenzen

- **Die Hardware-Abnahme steht aus.** Die Profile in diesem Kapitel beschreiben, was implementiert
  ist. Die Ergebnisse der Prüfung an echter Hardware sind im Deep-Dive noch als offen vermerkt;
  die automatisierten Tests arbeiten mit simulierten Geräten. Rechne beim ersten Board mit
  Überraschungen und benutze zum Ausprobieren eine Wegwerf-Platine.
- **Fuses, Option Bytes und Schutzmechanismen liegen außerhalb des Schreibbereichs.** TurboFlash
  ändert sie nicht. Ein Chip mit gesetztem Schreibschutz wird abgewiesen.
- **Der USBasp löscht den ganzen Chip.** Bootloader und — je nach Fuse-Einstellung — auch der
  EEPROM gehen dabei verloren.
- **Die DFU-USB-ID ist nicht eindeutig.** Mehrere STM32-Bausteine teilen sich dieselbe
  USB-Kennung; wähle das exakte Board von Hand.
- **Geprüft wird nur, was geplant war.** Bytes außerhalb der geplanten Seiten werden nicht
  gegengelesen — sie wurden ja auch nicht verändert.
- **Ein Abbruch kann den Flash unvollständig hinterlassen.** Es gibt keine Wiederaufnahme, nur
  einen neuen vollständigen Durchlauf.
- **Es flieht nichts zum Server.** Firmware, Portdaten und Gerätekennungen bleiben im Browser.
- **Nur Chrome und Edge, und nur im obersten Fenster.** Andere Browser melden „Nutze Chrome oder
  Edge am Desktop mit Unterstützung für diesen Anschluss“; eingebettete Ansichten, Workspace-Apps
  und Vorschauen bekommen vom Server kein Serial- und kein USB-Recht.
- **Der Agent kann nicht flashen.** Es gibt kein AuraGo-Werkzeug dafür.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| „Der Desktop-Hardwarezugriff ist nicht verfügbar.“ oder „Im Nur-Lese-Modus ist Flashen deaktiviert.“ | Der Virtual Desktop ist abgeschaltet oder `virtual_desktop.readonly` ist gesetzt. Beide Fälle stehen weiter oben im Kapitel. |
| „Öffne den Desktop in einem eigenen Fenster über HTTPS oder localhost.“ | Kein sicherer Kontext oder die App läuft in einer eingebetteten Ansicht. Öffne den Desktop direkt im Browser über HTTPS oder `localhost`. |
| „Nutze Chrome oder Edge am Desktop mit Unterstützung für diesen Anschluss.“ | Der Browser beherrscht Web Serial oder WebUSB nicht, oder die Seite erlaubt das Verfahren nicht. |
| Die App fordert zum Einschalten der Serial-Freigabe auf | `virtual_desktop.serial_browser_enabled` ist aus. Schalte **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Serielle Anschlüsse an diesem Computer ein. |
| Die App fordert zum Einschalten der USB-Freigabe auf | `virtual_desktop.usb_browser_enabled` ist aus. Schalte **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → USB-Geräte an diesem Computer ein. |
| „Geräteauswahl beendet“ ohne Gerät | Du hast die Browser-Auswahl abgebrochen oder abgelehnt. Klicke erneut auf **Gerät auswählen**. |
| „Zugriff verweigert. Prüfe Browserfreigabe, USB-Treiber und Geräteberechtigungen …“ | Der Browser oder das Betriebssystem verweigert den Zugriff auf die Schnittstelle. Prüfe den WebUSB-Treiber unter Windows beziehungsweise die udev-Regeln unter Linux. |
| „Das Gerät konnte nicht geöffnet. Schließe andere Apps, die es verwenden …“ | Der Port ist belegt, zum Beispiel durch ein offenes Serial-Terminal. Schließe die andere Anwendung. |
| „TurboFlash flasht bereits in einem anderen Fenster oder Tab.“ | In diesem Browser läuft bereits ein Vorgang. Schließe das andere Fenster oder warte auf dessen Ende. |
| „Der Programmer erreicht das Zielgerät nicht. Prüfe Verdrahtung und Bootmodus.“ | Kabel, Spannung oder Bootmodus stimmen nicht. Prüfe die Verdrahtung und den Bootmodus. |
| „Das Gerät antwortet nicht mehr.“ | Zeitüberschreitung bei der Kommunikation. Prüfe Anschluss und Bootmodus. |
| „Das Gerät wurde getrennt.“ | Kabel oder Board wurden während des Vorgangs abgeklemmt. Baue neu auf. |
| „Der angeschlossene Chip passt nicht zum gewählten Profil.“ | Falsches Board, falscher Bootloader oder ein Board in einem anderen Modus. Prüfe Board und Profil. |
| „Der Firmwareheader nennt einen anderen ESP32-Chip.“ | Das Image gehört zu einem anderen ESP32-Typ. Nimm das passende Image. |
| „Die Intel-HEX-Datensätze oder Prüfsummen sind ungültig.“ | Die Datei ist beschädigt oder keine Intel-HEX-Datei. Erzeuge sie neu. |
| „Prüfe Dateityp, Größe und Anzahl der Firmwaredateien für dieses Board.“ | Falsche Endung, zu große Datei, leere Auswahl oder zu viele Dateien für dieses Profil. |
| „Gib eine gültige Startadresse ein. ESP32-Adressen müssen an 4 KiB ausgerichtet sein.“ | Die Startadresse fehlt, ist unzulässig oder beim ESP32 nicht ausgerichtet. Trage den Offset aus dem Build-Protokoll ein. |
| „Die Firmware reicht über den zulässigen Flashbereich hinaus.“ | Adresse oder Dateigröße passt nicht zum Board. Prüfe Profil und Adresse. |
| „Die Firmwarebereiche überlappen sich.“ | Zwei Dateien belegen dieselbe Adresse. Korrigiere die Offsets. |
| „Das DFU-Gerät meldet ein anderes internes Flashlayout.“ | Das Board in der DFU-Schnittstelle ist nicht das erwartete. Wähle das exakte Board. |
| „Der erkannte ESP32 meldet keine nutzbare Flashgröße.“ | Der Chip ließ sich nicht auslesen oder der Flash ist geschützt. Prüfe Board und Kabel. |
| „Das Gerät ist geschützt oder erlaubt den benötigten Flashzugriff nicht.“ | Secure Boot, Flash-Verschlüsselung oder ein gesetzter Schreibschutz blockieren den Vorgang. |
| „Aktualisiere die ST-LINK-Firmware und verbinde den Programmer im Normalmodus neu.“ | Die Probe ist im Massenspeicher- oder Trace-Modus statt im Debug-Modus, oder ihre Firmware ist zu alt. |
| „Die aus dem Flash gelesenen Daten weichen von der Firmware ab.“ | Der Schreibvorgang war unvollständig oder das Board wurde gestört. Baue neu auf und flashe das vollständige Image erneut. |
| „Bestätige die vollständige Chiplöschung, um fortzufahren.“ | Bei den USBasp-Profilen fehlt der Zustimmungshaken in der Aktionsleiste. |
| „Kommunikation fehlgeschlagen. Prüfe Anschluss und Bootmodus.“ | Die Verbindung ist abgebrochen oder das Gerät hat nicht wie erwartet geantwortet. |

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop, die App-Übersicht und Quick Connect
- [Kapitel 7](07-configuration.md) — die Konfigurationsschalter der Installation
- [Kapitel 14](14-security.md) — Administratorrechte, Read-only-Modus und die Grenzen des Desktops
- [Kapitel 16](16-troubleshooting.md) — die allgemeine Fehlersuche
- [TurboFlash (Deep Dive)](../../turboflash.md) — Protokollgrundlagen und die künftige Hardware-Abnahme
- [TurboFlash-Grafiken (Deep Dive)](../../turboflash-artwork.md) — die Bildvorlagen der Boards
- [Desktop API (Deep Dive)](../../desktop-api.md) — Rechte, Read-only-Modus und Aufruflaufzeit
- [Quick Connect: serieller Zugriff (Deep Dive)](../../quick-connect-serial.md) — die seriellen
  Anschlüsse desselben Freigabeschalters

---

**Vorheriges Kapitel:** [Kapitel 47: Chibi Sensei](./47-chibi-sensei.md)
**Nächstes Kapitel:** [Kapitel 49: HomeDash](./49-homedash.md)
