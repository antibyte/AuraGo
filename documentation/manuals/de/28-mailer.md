# Kapitel 28: Mailer – E-Mail auf dem Desktop

Mailer ist die E-Mail-App in der Kategorie Kommunikation des Desktops. Er zeigt deine Postfächer (IMAP oder POP3 mit SMTP,
Google, Microsoft und AgentMail) in einem Fenster und synchronisiert sie im Hintergrund, auch wenn das Fenster geschlossen
ist. Einen Kalender, PGP und S/MIME gibt es nicht.

Technische Details für Admins (Konfiguration, OAuth-Callback-Adresse, Speicherung, API-Routen) stehen in der
[Betriebsreferenz](../../mailer.md) (englisch).

## Inhaltsverzeichnis
1. [Was du brauchst](#was-du-brauchst)
2. [Die ersten Schritte](#die-ersten-schritte)
3. [Konten verbinden](#konten-verbinden)
4. [Nachrichten lesen und ordnen](#nachrichten-lesen-und-ordnen)
5. [Schreiben und senden](#schreiben-und-senden)
6. [Schreibhilfe und Zusammenfassung](#schreibhilfe-und-zusammenfassung)
7. [Suche und Befehle](#suche-und-befehle)
8. [Tastenkürzel](#tastenkürzel)
9. [Einstellungen](#einstellungen)
10. [Synchronisierung im Hintergrund und Agentenzugriff](#synchronisierung-im-hintergrund-und-agentenzugriff)
11. [Auf dem Handy](#auf-dem-handy)
12. [Gut zu wissen](#gut-zu-wissen)
13. [Datenschutz und Sicherheit](#datenschutz-und-sicherheit)
14. [Wenn etwas nicht klappt](#wenn-etwas-nicht-klappt)

---

## Was du brauchst

Mailer ist eine eingebaute Desktop-App ohne eigenen Schalter in der Konfiguration. Sie ist da, solange der virtuelle
Desktop eingeschaltet ist, und sie hängt von diesen Einstellungen ab:

- **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → „Virtuellen Desktop aktivieren“ (`virtual_desktop.enabled`; die mitgelieferte
  `config_template.yaml` schaltet ihn ein, eine Config ohne den Schlüssel lässt ihn aus). Ist der
  Desktop aus, lehnt Mailer alle Änderungen ab.
- **Mailer → Einstellungen → Konten → „E-Mails im Hintergrund abrufen“**. Das ist Mailers eigener Ein-/Ausschalter, auf
  neuen Installationen ist er aus. Solange er aus ist, ruft Mailer keine neuen E-Mails ab, lädt keine Nachrichtentexte nach und
  lehnt Änderungen und Versand ab. Konten kannst du trotzdem verbinden. Der Wert steht in Mailers Datenbank, nicht in
  `config.yaml`.
- **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → „Schreibgeschützter Modus“ (`virtual_desktop.readonly`). Die Post bleibt lesbar, aber
  Entwürfe, Regeln, Lesemarkierungen, Kontoänderungen und Versand sind gesperrt.

Jede Kontoart hat eigene Voraussetzungen:

- **Klassische IMAP- oder POP3-Konten** brauchen Serverangaben und ein Passwort. Nutze TLS oder STARTTLS; siehe
  [E-Mail (IMAP/SMTP) Konfiguration](./08-integrations.md#e-mail-imapsmtp-konfiguration).
- **Google-Konten** brauchen die gog-Integration (**Konfiguration → Produktivität → Google Workspace über gog**) oder
  **Konfiguration → Produktivität → Google Workspace** mit Mail-Berechtigungen.
  Siehe [Google Workspace über gog](./08-integrations.md#google-workspace-über-gog).
- **Microsoft-Konten** brauchen deine eigene Microsoft-App-Registrierung (Client-ID und Client-Secret).
- **Google und Microsoft** können mit **OAuth nur für Mailer** in den Desktop-Einstellungen auf das Postfach zugreifen.
  Die Option ist anfangs ausgeschaltet. Du kannst damit `agent.allow_network_requests` ausgeschaltet lassen.
  Eine bereits erteilte Netzwerkfreigabe funktioniert weiterhin.
- **AgentMail** braucht **Konfiguration → Kommunikation → AgentMail** mit eingeschaltetem **Aktiviert** und einer primären Postfach-ID.
  Mailer verbindet dieses Postfach, legt aber keines an. Siehe [AgentMail Integration](./08-integrations.md#agentmail-integration).

## Die ersten Schritte

Ohne Konto begrüßt dich der Mailer mit „Verbinde dein erstes Konto“ und dem Knopf **Konto hinzufügen**.

1. Öffne **Mailer** im Startmenü, Kategorie Kommunikation.
2. Öffne die **Einstellungen** (Zahnrad unten links) und schalte unter **Konten** den Punkt **E-Mails im Hintergrund abrufen** ein.
3. Klicke auf **Konto hinzufügen** und wähle **E-Mail** (jeder Anbieter mit IMAP oder POP3), **Google** (Gmail und Google
   Workspace) oder **Microsoft** (Outlook und Microsoft 365). Schreib zuerst die Adresse: Bei bekannten Anbietern trägt der
   Mailer die Serverdaten selbst ein. Ein Konto, das AuraGo schon kennt, verbindest du unter **Vorhandene Konten**.
4. Klicke beim neuen Konto auf **Empfang testen** und **Versand testen**. Die Tests melden sich nur an, sie verschicken nichts.

Danach erscheint deine Post, und der Mailer hält sie im Hintergrund aktuell.

Für einen anderen SMTP-Server oder Benutzernamen trägst du ein eigenes SMTP-Passwort ein.
Zum Verschieben über IMAP braucht der Server MOVE, zum endgültigen Löschen UIDPLUS.
Fehlt nach dem Verschieben die neue Nachrichtenkennung, warte auf die nächste Synchronisierung.

## Konten verbinden

Eine Quelle ist ein Konto, das eine Integration bereits kennt: ein klassisches Konto, ein GoG-Konto, ein
Google-Workspace-Konto oder das AgentMail-Postfach. Verbinden kopiert keine Passwörter oder Tokens nach Mailer.

### Klassische IMAP- oder POP3-Konten

Klicke auf **Konto hinzufügen** → **E-Mail** und trage Kontoname, E-Mail-Adresse, **Empfangsprotokoll**, **Verschlüsselung beim
Empfang** (**TLS ab Verbindungsaufbau** oder **STARTTLS**), Posteingangsserver und -port, den **SMTP-Postausgangsserver**
samt Port und **Verschlüsselung beim Versand** sowie **Benutzername** und **Passwort** ein. Die **Server-Einstellungen**
sind eingeklappt und öffnen sich bei Bedarf.

- Das Feld **Posteingangsport** gilt für beide Protokolle und beginnt bei 993. Setze 995 für POP3 mit TLS, 143 für IMAP mit
  STARTTLS oder 110 für POP3 mit STARTTLS.
- Das Passwort landet im Tresor als `email_<id>_password`. SMTP-Benutzername und SMTP-Passwort sind optional; das
  SMTP-Passwort landet als `email_<id>_smtp_password`.
- Das neue Konto startet ohne Agentenzugriff und ohne Posteingangs-Watcher. Kann Mailer nicht verbinden, bleibt das Konto
  gespeichert: „Das Konto wurde angelegt, aber die Verbindung konnte nicht abgeschlossen werden.“
- Gibt es zu dieser Adresse schon ein Konto, sagt Mailer: „Zu dieser Adresse gibt es schon ein Konto.“

### Google-Konten

**Konto hinzufügen** → **Google** bietet **Gmail API** (der Standard), IMAP und POP3. Wähle in der Liste eine vorhandene
GoG- oder Google-Workspace-Quelle, oder richte mit **Google-OAuth einrichten** deine eigene Client-ID und dein Client-Secret ein
(das Secret landet im Tresor). Neue Google-Konten dürfen lesen, senden, Lesestatus, Labels und Ordner ändern, aber nicht
endgültig löschen. Zur Weiterleitungsadresse siehe die [Betriebsreferenz](../../mailer.md#oauth-application-registration).

### Microsoft-Konten und AgentMail

**Konto hinzufügen** → **Microsoft** braucht deine eigene Microsoft-App-Registrierung. Der Empfang läuft über IMAP oder POP3, der
Versand über Microsofts SMTP-Server. Richtlinien des Mandanten können die SMTP-Anmeldung sperren.

AgentMail erscheint als Quelle, sobald ein primäres Postfach eingerichtet ist. Antworten bleiben in der
AgentMail-Konversation, solange der Betreff gleich bleibt.

### Verbinden, Trennen und Kontooptionen

**Verbinden** verknüpft eine Quelle. **Trennen** löst ein verbundenes Konto von Mailer. Die Rückfrage lautet:
„Dieses Konto aus Mailer entfernen? Die gemeinsame Integration und gespeicherte Nachrichten bleiben erhalten.“ Integration
und Postfach beim Anbieter bleiben unangetastet.

Jedes verbundene Konto hat unter **Einstellungen → Konten** außerdem diese Schalter und Felder:

- **Aktiv**: ausgeschaltet heißt, das Konto wird nicht abgerufen. Der Status zeigt dann „Ausgeschaltet“.
- **Nur lesen**: Mailer kann ein Konto nur einschränken, nie erweitern.
- **Agent darf zugreifen**: erscheint nur bei E-Mail- und Google-Quellen (Details unter
  [Synchronisierung im Hintergrund und Agentenzugriff](#synchronisierung-im-hintergrund-und-agentenzugriff)).
- **Signatur**: die Signatur, die für dieses Konto gilt.
- **Ordner**: die Zuordnung für Archiv, Entwürfe, Spam, Gesendet und Papierkorb.
- **Neu anmelden** oder **Neu autorisieren**, wenn der Anbieter eine neue Anmeldung oder neue Berechtigungen braucht.
  Ist die Anmeldung abgelaufen, sagt die Karte: „Microsoft möchte, dass du dich neu anmeldest.“

Zugangsdaten änderst du nicht in Mailer, sondern in der AuraGo-Konfiguration unter „E-Mail“ (bei Google unter „Google Workspace über gog“ oder „Google Workspace“).

## Nachrichten lesen und ordnen

### Die drei Bereiche

Links stehen Konten, Ordner und Labels, in der Mitte die Liste deiner E-Mails, rechts die geöffnete Unterhaltung. Ist nichts
geöffnet, zeigt der Mailer rechts, was auf dich wartet: E-Mails, die nicht gesendet wurden, zurückgestellte Post für heute,
angefangene Entwürfe und Ungelesenes. Jeder Punkt hat einen Knopf, der dich direkt hinbringt.

- **Seitenleiste einklappen** (Taste `[`) macht die linke Spalte schmal. Bei Fenstern unter 1100 Pixeln passiert das von selbst.
- Die Breite der Liste änderst du, indem du an ihrem Rand ziehst.
- **Komfortabel** zeigt Vorschau und Anhänge, **Kompakt** zeigt mehr E-Mails auf einen Blick. Du wechselst mit `Umschalt`+`D`,
  im Menü **Mehr** über der Liste oder in den Einstellungen.

### Die Liste

Die Liste ist nach Tagen geordnet: heute, gestern, **Diese Woche**, **Letzte Woche**, danach nach Monaten. Ungelesenes erkennst
du am Punkt und an der fetten Schrift. Jede Zeile zeigt auch die Namen der ersten Anhänge und bis zu zwei Labels. Die Zahl
neben dem Absender sagt, aus wie vielen Nachrichten die Unterhaltung besteht.

- **Alle**, **Ungelesen**, **Markiert** und **Anhänge** über der Liste filtern mit einem Klick.
- Das Menü **Mehr** sortiert die Liste um, wählt alle geladenen E-Mails aus und markiert alles als gelesen.
- Kommt neue Post, während du weiter unten liest, bleibt die Liste stehen. Oben erscheint ein Hinweis wie „2 neue E-Mails“, ein
  Klick bringt dich hin.

### Aufräumen

Für jede häufige Aktion gibt es mehrere Wege. Nimm den, der dir liegt:

- **Beim Überfahren:** Zeigst du auf eine Zeile, erscheinen dort die Knöpfe zum Archivieren, Löschen, Zurückstellen und für
  den Lesestatus.
- **Rechtsklick:** Das Menü zeigt alle Aktionen und ihre Tasten.
- **Auswählen:** Zeigst du auf das Bild einer Zeile, wird es zum Kästchen. Ein Klick wählt die E-Mail aus, `Umschalt`+Klick einen
  ganzen Bereich, `Strg`+Klick einzelne Zeilen dazu. Unten erscheint eine Leiste mit allen Aktionen für die Auswahl.
- **Ziehen:** Zieh eine E-Mail oder die ganze Auswahl auf einen Ordner oder ein Label. Auf **Markiert** gezogen wird sie
  markiert, auf **Zurückgestellt** gezogen fragt der Mailer nach der Zeit. Ordner eines anderen Kontos nehmen sie nicht an.
- **Tasten:** Mit `J` und `K` blätterst du, mit `E` archivierst du, mit `Entf` löschst du. Alle Tasten stehen
  [weiter unten](#tastenkürzel).

Nach dem Archivieren oder Löschen öffnet der Mailer die nächste E-Mail. In den Einstellungen kannst du stattdessen **Zurück zur
Liste** wählen.

### Rückgängig

Archivieren, Löschen, Spam, Verschieben, Zurückstellen und Labels kannst du 6 Sekunden lang zurücknehmen: mit **Rückgängig** in
der Karte, die unten erscheint, oder mit `Z`. Der Ring in der Karte zeigt die Zeit. Solange du auf die Karte zeigst, bleibt er stehen.

- Erst wenn der Ring abgelaufen ist, geht die Änderung an deinen Anbieter. Schließt du den Mailer vorher, geht sie sofort raus.
- Einen Stern oder den Lesestatus einer einzelnen E-Mail nimmst du mit `Z` innerhalb von 30 Sekunden zurück, ganz ohne Karte.
- Lehnt der Anbieter eine Änderung ab, steht die E-Mail wieder an ihrem Platz, und die Karte bietet **Erneut versuchen** an.
- **Endgültig löschen** lässt sich nicht zurücknehmen. Darum fragt der Mailer vorher nach. Im Papierkorb löst auch `Entf` diese
  Frage aus.

### Zurückstellen

Eine zurückgestellte E-Mail verschwindet aus dem Posteingang und kommt zur gewählten Zeit wieder. In anderen Programmen bleibt
sie sichtbar. Zur Wahl stehen **Heute Abend** (18:00), **Morgen früh** (8:00), **Wochenende** (Samstag, 10:00) und **Nächste
Woche** (Montag, 8:00). Ist eine Vorgabe schon vorbei, bietet der Mailer eine passende andere an, zum Beispiel **In 3 Stunden**.
Einen eigenen Zeitpunkt wählst du im Kalender darunter.

Alles Zurückgestellte steht unter **Zurückgestellt**. **Zurückholen** legt eine E-Mail sofort wieder in den Posteingang.

### Eine Unterhaltung lesen

Der Mailer zeigt alle Nachrichten einer Unterhaltung untereinander. Schon gelesene sind auf eine Zeile gekürzt, ein Klick öffnet
sie. In langen Unterhaltungen fasst er die mittleren zusammen, zum Beispiel als „3 weitere Nachrichten“. Deine eigenen
Nachrichten heißen dort „Du“.

- **Bilder:** Bilder aus dem Internet bleiben ausgeblendet, denn darüber kann ein Absender sehen, dass du seine E-Mail
  geöffnet hast. **Bilder laden** zeigt sie nur für diese Nachricht. Das gilt auch beim Drucken. Adressen aus deinem Heimnetz lädt der Mailer nie.
- **Aussehen:** Einfache E-Mails übernehmen die Farben deines Desktops. Gestaltete Newsletter bleiben auf weißem Papier.
- **Einmalcodes:** Enthält eine E-Mail einen Anmeldecode, steht er als Knopf über dem Text. Ein Klick kopiert ihn.
- **Anhänge:** Bilder öffnen sich in einer großen Ansicht, in der du mit den Pfeiltasten blätterst. Alle anderen Dateien lädst
  du herunter, ab zwei Dateien auch gemeinsam mit **Alle laden**.
- **Zitate:** Ältere zitierte Texte sind hinter einem Knopf mit drei Punkten eingeklappt.
- **Links:** Zeigst du auf einen Link, steht unten, wohin er wirklich führt.
- **Kontakt:** Ein Klick auf den Absender öffnet seine Karte. Von dort kopierst du die Adresse, schreibst ihm, siehst alle seine
  E-Mails oder legst eine **Regel für diesen Absender** an.
- **Regeln:** Hat eine Regel die E-Mail verändert, steht das in einer kleinen Zeile. Ging dabei etwas schief, kannst du es dort
  wiederholen.
- **Drucken** und **EML herunterladen** findest du unter **Weitere Aktionen**.

Eine geöffnete E-Mail gilt sofort als gelesen. Unter **Einstellungen → Darstellung** stellst du das auf **Nach 3 Sekunden** oder
**Nur von Hand** um.

## Schreiben und senden

### Eine neue E-Mail

**Schreiben** (Taste `C`) öffnet ein eigenes Fenster. Beim Tippen einer Adresse schlägt der Mailer Kontakte vor. Stimmt eine
Adresse noch nicht, wird sie rot. **Von** erscheint nur, wenn du mehrere Konten zum Senden hast.

In der unteren Leiste findest du Dateien, Bilder und Sticker, die Formatierung (**Aa**), Vorlagen, Signaturen, die Schreibhilfe
und das Diktat, falls es in AuraGo eingerichtet ist. Dateien kannst du auch einfach ins Fenster ziehen. Markierst du Text,
erscheint die Formatierung direkt darüber.

Der Mailer speichert deinen Entwurf laufend. Unten steht, wann zuletzt. Während eine große Datei hochlädt, wartet das Speichern,
bis sie fertig ist. Hast du denselben Entwurf in zwei Fenstern geändert, fragt der Mailer, ob er deine Änderungen behalten oder
die andere Version laden soll.

### Antworten

Klicke unter der E-Mail in das Antwortfeld oder drücke `R` (antworten), `A` (allen antworten) oder `F` (weiterleiten). Du
schreibst direkt in der Unterhaltung. Die zitierte Nachricht ist eingeklappt, wird aber vollständig mitgeschickt.

- **In eigenem Fenster öffnen** holt die Antwort in ein großes Fenster.
- **Schließen, Entwurf behalten** legt sie beiseite. Sie ist wieder da, wenn du die Unterhaltung öffnest.
- Nimmt eine Adresse keine Antworten an, zum Beispiel `noreply`, sagt der Mailer das und bietet nur das Weiterleiten an.

### Senden

`Strg`+`Enter` oder **Senden** schickt die E-Mail ab. Danach hast du 10 Sekunden Zeit für **Rückgängig**, dann öffnet sich der
Entwurf wieder mit allem darin. Nach dem Versand schließt sich das Fenster von selbst, außer du
benutzt es gerade.

- **Später senden:** Der Pfeil neben **Senden** öffnet dieselbe Zeitauswahl wie beim Zurückstellen.
- **Vergessener Anhang:** Schreibst du „im Anhang“, ohne dass eine Datei dabei ist, erinnert dich der Mailer. Auch bei einem
  fehlenden Betreff fragt er einmal nach. **Trotzdem senden** geht immer.
- **Entwurf verwerfen** kannst du ebenfalls mit **Rückgängig** zurücknehmen.

### Der Postausgang

Der **Postausgang** zeigt oben, was dich braucht, dann alles, was unterwegs ist, und zuletzt das Erledigte. Eine nicht gesendete
E-Mail nennt den Grund. Mit **Noch einmal senden** oder **Bearbeiten** geht es weiter.

**Versandstatus unklar** heißt: Die Verbindung brach genau beim Senden ab, und niemand weiß, ob die E-Mail angekommen ist. Damit
sie nicht doppelt ankommt, schickt der Mailer sie nie von selbst noch einmal.

1. Klicke auf **In „Gesendet“ nachsehen**. Steht sie dort, ist alles gut.
2. Steht sie nicht dort, klicke auf **Neu schreiben**. Der Mailer legt einen neuen Entwurf mit demselben Inhalt an.

## Schreibhilfe und Zusammenfassung

Beides nutzt die KI-Anbieter, die du in AuraGo eingerichtet hast. Ohne Klick wird nichts verschickt, und vorher steht immer da,
welcher Text an welchen Anbieter geht. Empfänger und Anhänge gehen nie mit.

**Schreibhilfe** (Knopf mit den Funken im Schreibfenster): Wähle **Kürzen**, **Freundlicher**, **Sachlicher**, **Verbessern**,
**Übersetzen** oder **Aus Stichpunkten**, oder sag mit eigenen Worten, was sich ändern soll. Ist ein Teil des Textes markiert, gilt
das nur für diesen Teil. Du siehst **Vorher** und **Nachher** und entscheidest mit **Übernehmen** oder **Verwerfen**.

**Zusammenfassen** erscheint über Unterhaltungen ab drei Nachrichten oder bei langen Texten. **Vorschlag** neben dem Antwortfeld
schreibt dir einen Antwortentwurf. Beim ersten Mal zeigt der Mailer, was mitgeht, und wartet auf deine Zustimmung. Ist eine
Unterhaltung sehr lang, gehen nur die neuesten Nachrichten mit.

- Prüft der LLM Guardian deine E-Mails, sieht er den Text zuerst. Enthält er verdächtige Anweisungen an die KI, wird er nicht
  weitergegeben.
- Die Schreibhilfe kann nichts senden, keine Empfänger ändern und keine anderen E-Mails lesen.
- Ist kein Anbieter eingerichtet oder der Mailer schreibgeschützt, sind diese Knöpfe ausgeblendet.

## Suche und Befehle

Das Feld über der Liste sucht E-Mails und führt Befehle aus. Du öffnest es mit `Strg`+`K`, `Strg`+`F` oder `/`.

- **Suchen:** Tippe ein Wort und drücke `Enter`. Gesucht wird in allem, was der Mailer schon abgerufen hat.
- **Personen:** Tippe einen Namen, um alle E-Mails dieser Person zu sehen oder ihr zu schreiben.
- **Springen und handeln:** Tippe den Namen eines Ordners oder eines Befehls, zum Beispiel „Archiv“ oder „Aktualisieren“.
- **Erweitert** sucht nach **Von**, **An oder Cc**, **Betreff** und Zeitraum. Jeder Filter steht danach als Marke im Feld,
  das Kreuz entfernt ihn.
- **Beim Anbieter suchen:** Fehlt eine ältere E-Mail, durchsuchst du das gewählte Konto und den Ordner
  direkt beim Anbieter. Filter wirken dort nicht. Setzt du einen, sucht der Mailer wieder auf deinem Rechner.

## Tastenkürzel

`?` zeigt die Liste auch im Mailer. Die Tasten wirken nicht, während du in ein Feld schreibst.

| Taste | Wirkung |
|---|---|
| `J` / `K` | Nächste / vorige E-Mail |
| `Enter` | Öffnen |
| `E` | Archivieren |
| `Entf` oder `#` | In den Papierkorb, im Papierkorb endgültig löschen |
| `!` | Als Spam markieren |
| `B` | Zurückstellen |
| `V` | Verschieben |
| `L` | Label setzen |
| `S` | Markieren oder Markierung entfernen |
| `M` | Als gelesen oder ungelesen markieren |
| `X` | Auswählen |
| `Z` oder `Strg`+`Z` | Rückgängig |
| `R` / `A` / `F` | Antworten / allen antworten / weiterleiten |
| `C` | Neue E-Mail |
| `Strg`+`K` oder `/` | Suche und Befehle |
| `Umschalt`+`D` | Zwischen Komfortabel und Kompakt wechseln |
| `[` | Seitenleiste ein- oder ausklappen |
| `Esc` | Einen Schritt zurück |
| `Strg`+`Enter` | Im Schreibfenster: senden |
| `Strg`+`S` | Im Schreibfenster: Entwurf speichern |
| `Strg`+`K` | Im Schreibfenster: Link setzen |

## Einstellungen

Das Zahnrad unten in der Seitenleiste öffnet die Einstellungen.

- **Konten:** Für jedes Konto stellst du ein, ob es abgerufen wird (**Aktiv**), ob du nur liest (**Nur lesen**) und ob der Agent es
  nutzen darf (**Agent darf zugreifen**). Der Pfeil rechts zeigt Signatur, Ordnerzuordnung, Verbindungstests und **Trennen**.
- **Vorlagen** und **Signaturen:** Links die Liste, rechts das Bearbeiten mit Vorschau. Welche Signatur gilt, legst du je Konto fest.
- **Regeln:** Eine Regel liest sich wie ein Satz, zum Beispiel: Wenn der Absender „Nordbahn“ enthält, dann nach Reisen
  verschieben. Die Vorschau zeigt, welche E-Mails sie träfe, und auf Wunsch wendest du sie gleich auf diese an. Die Bedingung
  „hat Anhänge“ ignoriert Bilder, die im Text eingebettet sind.
- **Darstellung:** Dichte, was nach dem Archivieren oder Löschen passiert und wann eine E-Mail als gelesen gilt. Diese drei
  Einstellungen gelten nur in diesem Browser. Farben und Schrift kommen vom Desktop-Theme.

## Synchronisierung im Hintergrund und Agentenzugriff

Solange **E-Mails im Hintergrund abrufen** eingeschaltet ist, ruft AuraGo jedes Konto ab, auch bei geschlossenem
Mailer-Fenster. Ein ruhiges Postfach wird etwa alle fünf Minuten geprüft. Neue Post, eine unvollständige Seite, eine Löschung
oder ein Fehler holt die nächste Prüfung auf etwa eine Minute vor. Manuelle Abrufe und die erste Prüfung nach dem
Start laufen sofort. Offene Fenster aktualisieren sich live.

Unten in der Seitenleiste zeigt der Status den Stand des Abrufs, zum Beispiel **Gerade aktualisiert**, **Vor {n} Min.**,
**Verbindung gestört**, **Wird aktualisiert** oder **Bitte neu anmelden**.

**Agentenzugriff.** Der Agent hat eigene E-Mail-Werkzeuge. Sie arbeiten mit den Konten unter **Konfiguration → Kommunikation → E-Mail**
(`email_accounts`), die Agentenzugriff erlauben. In Mailer zeigt der Schalter **Agent darf zugreifen** das für E-Mail- und
Google-Quellen. Die Regeln dafür:

- **Agent darf zugreifen** setzt `agent_access` für ein Konto. Konten, die du in Mailer anlegst, starten ohne Zugriff.
  Ältere IMAP-Konten ohne diesen Eintrag behalten ihren bisherigen Zugriff.
- POP3-Konten und Konten mit OAuth oder XOAUTH2 geben dem Agenten nie Zugriff, auch wenn der Schalter an ist.
- Ein Konto „nur lesen“ lässt den Agenten Post lesen, aber nicht senden.
- AgentMail folgt dem Schalter **Aktiviert** unter **Konfiguration → Kommunikation → AgentMail**. Mailer ändert ihn nicht.

**Posteingangs-Watcher.** Unter **Konfiguration → Kommunikation → E-Mail** → „Posteingangs-Watcher“ schaltest du **„Watcher aktiv“** ein und setzt
**„Überwachter Ordner“** (ab Werk INBOX) und **„Intervall (Sekunden)“** (ab Werk 120). Der Watcher prüft IMAP-Konten mit
Agentenzugriff und meldet dem Agenten neue Post, die der Agent dann abrufen kann. Markierte Nachrichten meldet er getrennt.
Im selben Bereich heißt ausgeschaltetes **„Konto aktiv“**: Konto deaktiviert. Ausgeschaltetes **„E-Mail-Versand erlaubt“**
macht das Konto schreibgeschützt.

## Auf dem Handy

Auf schmalen Bildschirmen siehst du immer nur einen Bereich. Die Seitenleiste öffnest du über das Menü im Suchfeld.

- **Nach rechts wischen** archiviert eine E-Mail, **nach links wischen** stellt sie zurück.
- **Gedrückt halten** wählt eine E-Mail aus. Danach wählst du weitere durch Antippen.
- In einer geöffneten E-Mail liegen die wichtigsten Aktionen in der Leiste unten. Wischst du vom linken Rand nach innen, geht es
  zurück zur Liste.
- **Schreiben** schwebt unten rechts über der Liste.

## Gut zu wissen

| Punkt | Grenze |
|---|---|
| Anhang, je Datei | 25 MiB |
| Anhänge je ausgehender Nachricht | 25 MiB zusammen |
| Ausgehende Nachricht einschließlich Text | 32 MiB |
| Lokal gespeicherte Anhänge insgesamt | 512 MiB |
| Eingabe der Schreibhilfe | 32 KB Entwurf und 32 KB Kontext |
| Klassische E-Mail-Konten in Mailer | 100 |
| GoG-Konten insgesamt | 20 |
| IMAP-Nachricht, die sich laden lässt | 16 MiB |
| AgentMail-Anhänge, gesendet | `agentmail.max_attachment_mb` insgesamt (standardmäßig 10 MiB, höchstens die 25 MiB des Anbieters) |
| AgentMail-Anhänge, geladen | 25 MiB (Grenze des Anbieters) |

- **POP3-Post liegt auf deinem Rechner.** Ordner und Lesestatus sind lokal, und die Synchronisierung löscht nie Nachrichten auf
  dem Server.
- **Nicht in dieser Version:** Kalender, PGP und S/MIME sowie selbstständige Postfachaktionen der Schreibhilfe.

## Datenschutz und Sicherheit

**Was den Rechner verlässt.** Mailverkehr geht an die Server, die du eingetragen hast, an die Gmail-API für Google-Konten,
an Microsofts Server für Microsoft-Konten und an die AgentMail-API. Die Schreibhilfe schickt Entwurf und Kontext an deinen gewählten Anbieter und an den E-Mail-Prüfer, wenn
LLM Guardian E-Mails prüft. Externe Bilder laden direkt vom Server des Absenders. AuraGo leitet sie nicht weiter, daher sieht
der Absender deine Netzwerkadresse und den Zeitpunkt deines Öffnens.

**Was wo gespeichert wird.**

- `data/mailer/mailer.db`: Metadaten, Vorschauen, POP3-Kopien, Entwürfe, Regeln, Vorlagen, Signaturen, Postausgangsaufträge
  und Synchronisationsstände.
- `data/mailer/blobs/` enthält private Anhänge. Nach einer bestätigten Kopie in „Gesendet“ bei IMAP oder einem bestätigten
  Gmail-API-Versand gibt Mailer den Platz für diese Anhänge wieder frei. Bei unklarer Zustellung oder fehlgeschlagener
  Kopie bleiben die Dateien erhalten.
- Neue `.ago`-Sicherungen prüfen die zugehörigen Anhänge. Prüfe bei älteren Archiven vor der Wiederherstellung,
  ob die Dateien vorhanden sind.
- Vor einem Schema-Upgrade legt Mailer eine Sicherung neben der Datenbank an (`mailer.db.pre-v<n>-<Zeitstempel>.bak`, nur für
  den Eigentümer lesbar).
- Passwörter, Client-Secrets und OAuth-Tokens bleiben im Tresor: `email_<id>_password`, `email_<id>_smtp_password`,
  `email_<id>_oauth_client_secret` und `oauth_gog_client_<id>`. Die Konfiguration enthält nur Servernamen, Protokolle und
  Verweise.
- Sichere das Mailer-Verzeichnis und den Tresor gemeinsam. POP3-Post und nicht versendete Entwürfe sind kein Cache.

**Wer Mailer nutzen darf.** Die Mailer-API verlangt eine Administrator-Sitzung oder ein Token mit dem Recht `desktop:admin`,
und Änderungen brauchen eine Anfrage von derselben Herkunft. Ein eigenes Auditprotokoll hat Mailer in dieser Version nicht.

**Was der Agent darf und was nicht.** Der Agent erreicht nur Konten mit Agentenzugriff, über seine eigenen E-Mail-Werkzeuge,
die Mailers Datenbank nicht lesen. Die Schreibhilfe kann nichts senden, verschieben oder andere Post lesen. Regeln leiten nie
weiter und löschen nie endgültig. Schlägt die Zertifikatsprüfung eines Servers fehl, korrigiere den Servernamen oder vertraue
dem Zertifikat.

## Wenn etwas nicht klappt

| Meldung | Was hilft |
|---|---|
| „E-Mails konnten nicht geladen werden.“ | Klicke auf **Erneut versuchen**. Hilft das nicht, teste das Konto unter **Einstellungen → Konten**. |
| „Mailer ist schreibgeschützt. Änderungen sind deaktiviert.“ | Der schreibgeschützte Modus des Desktops oder ein Konto „nur lesen“ blockiert die Änderung. Dieselbe Meldung erscheint, wenn **E-Mails im Hintergrund abrufen** aus ist. Prüfe diesen Schalter zuerst. |
| „Die Aktion konnte nicht abgeschlossen werden.“ | Prüfe den Kontostatus unter **Einstellungen → Konten** und versuche es erneut. |
| „Hintergrundsynchronisierung pausiert“ | Schalte **E-Mails im Hintergrund abrufen** unter **Einstellungen → Konten** ein. |
| „Verbindungstest fehlgeschlagen“ | Prüfe Server, Port, Verschlüsselung, Benutzername und Passwort. Die Meldung nennt einen Fehlercode, der die Ursache verrät. |
| „Verbindungstest teilweise erfolgreich“ | Empfang oder Versand funktioniert, aber nicht beides. Teste jede Richtung einzeln. |
| „Das Konto wurde angelegt, aber die Verbindung konnte nicht abgeschlossen werden.“ | Das Konto ist gespeichert. Korrigiere die Einstellungen und verbinde es unter **Vorhandene Konten** erneut. |
| „Die Anmeldung ist erforderlich oder abgelaufen. Autorisiere dieses Konto erneut.“ | Klicke unter **Einstellungen → Konten** auf **Neu autorisieren**. |
| „Der Netzwerkzugriff ist in den AuraGo-Einstellungen deaktiviert.“ | Ein Admin aktiviert **OAuth nur für Mailer** in den Desktop-Einstellungen. |
| „Erlaube Pop-ups, um das Freigabefenster zu öffnen.“ | Erlaube Pop-ups für AuraGo und klicke danach auf **Im Freigabefenster fortfahren**. |
| „Nicht gesendet“ | Der **Postausgang** nennt den Grund. Klicke dort auf **Noch einmal senden** oder **Bearbeiten**. |
| „Upload fehlgeschlagen. Versuche es erneut oder entferne die Datei, bevor Du sendest.“ | Lade die Datei erneut hoch oder entferne den Anhang. Eine Datei darf höchstens 25 MiB groß sein. |
| „Dieser Entwurf wurde an anderer Stelle geändert. Lade ihn vor dem erneuten Speichern neu.“ | Wähle **Meine Änderungen behalten** oder **Andere Version laden**. |
| „Versandstatus unklar“ | Klicke auf **In „Gesendet“ nachsehen**, bevor du **Neu schreiben** wählst. |
| „Der lokale Mailer-Speicher ist voll. Gib vor der Synchronisierung Speicherplatz frei.“ | Gib Speicherplatz auf der Festplatte frei oder entferne alte Anhänge und Post. |

---

**Siehe auch:** [Kapitel 4: Web-Oberfläche](./04-webui.md) · [Kapitel 8: Integrationen](./08-integrations.md) ·
[Kapitel 14: Sicherheit](./14-security.md) · [Kapitel 16: Troubleshooting](./16-troubleshooting.md)

---

**Vorheriges Kapitel:** [Kapitel 27: Bookshelf](./27-bookshelf.md)
**Nächstes Kapitel:** [Kapitel 29: Infra](./29-infra.md)
