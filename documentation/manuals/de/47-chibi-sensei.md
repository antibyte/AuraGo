# Kapitel 47: Chibi Sensei — Trainingsstudio für kleine Modelle

Chibi Sensei ist eine App im Virtual Desktop. Sie führt dich in fünf Schritten durch den Bau eines eigenen Datensatzes für ein kleines Sprachmodell: Ziel festlegen, Beispiele sammeln und prüfen, auf Kaggle trainieren, das fertige Modell lokal testen. Das Ergebnis ist eine GGUF-Datei, die du herunterladen kannst.

Datensatz, Importe, Prüfungen und der Testchat rechnen auf dem AuraGo-Server; nur das Training findet auf einer GPU in deinem eigenen Kaggle-Konto statt. Dafür brauchst du ein Kaggle-Konto mit bestätigter Telefonnummer, ein im Vault gespeichertes API-Token und mehrere Freigaben in der Kaggle-Integration. Für den Testchat lädt AuraGo einmalig llama.cpp herunter — das bestätigt erst ein Administrator. Ohne die Kaggle-Freigaben bleibt die App trotzdem nutzbar: Projekte anlegen, Zeilen importieren, prüfen, bereinigen, erzeugen und exportieren.

## Öffnen und starten

| Schritt | Was du tust |
| --- | --- |
| 1 | Öffne den Virtual Desktop über die Web-Oberfläche. |
| 2 | Im Startmenü findest du **Chibi Sensei** in der Kategorie **KI & Agenten**. Das Fenster öffnet sich maximiert. |
| 3 | Melde dich an. Zum Lesen genügt die Anmeldung; ein Trainingslauf und das Installieren der Testlaufzeit brauchen Administratorrechte. |
| 4 | Klicke auf der Projektseite auf **Neues Projekt** und lege ein Ziel an. |

Die App erscheint nur, wenn `chibi_sensei.enabled` steht (Voreinstellung: an). Ist sie ausgeschaltet, verschwindet sie aus dem Startmenü, und die API antwortet mit `chibi_disabled`.

**Rechte.** Lesen braucht `desktop:read`, Schreiben `desktop:write`; ein API-Token muss den passenden Scope tragen. Einen **Trainingslauf starten** und die **Testlaufzeit installieren** darf nur eine Administratorin oder ein Administrator — sonst antwortet der Server mit 403 `admin_required`. Einen laufenden **Lauf stoppen** und **Stop models** gehen auch auf einem schreibgeschützten Desktop.

**Schreibgeschützter Desktop.** Ist der **Schreibgeschützte Modus** aktiv (`virtual_desktop.readonly`, Web-UI: **Konfiguration → Apps & Arbeitsbereiche → Virtueller Desktop** → Schreibgeschützter Modus), bleibt alles Lesbare sichtbar: Projekte, Zeilen, Prüfbericht, Zeugnis, Beispiele, Laufverlauf und Kaggle-Protokoll. Geändert werden kann nichts. Der Chat im Schritt Test ist abgeschaltet und sagt: „Dieser Desktop ist schreibgeschützt. Zeugnis und Beispiele kannst Du lesen, Chatten ist aber abgeschaltet.“ **Stop models** wirkt weiter.

**Die fünf Schritte.** Links führt eine Schrittleiste durch **Ziel**, **Daten**, **Training**, **Test** und **Nutzung**. Jeder Schritt trägt einen Zustand: **Offen**, **In Arbeit**, **Bereit**, **Erledigt** oder **Blockiert** — blockiert bedeutet, dass ein roter Punkt in der Prüfliste ihn verhindert. Rechts steht ein Führungsfeld mit dem Maskottchen **Sensei**: ein Tipp zum aktuellen Schritt und eine Hauptschaltfläche zum nächsten passenden Schritt — **Weiter zu den Daten**, **Datensatz prüfen**, **Weiter zum Training**, **Training starten**, **Mit Deinem Modell chatten**.

## Projekte anlegen

Ein Projekt besteht aus einem Namen, einem Zieltext (einem Absatz), einem Rezept und einem Basismodell. Die Projektseite zeigt je Projekt die Zahl der Beispiele, das gewählte Modell und den Fortschritt („Schritte: 2 von 5 abgeschlossen“). Oben findest du **Neues Projekt**, **Umbenennen**, **Archivieren**, **Wiederherstellen** und **Löschen**. Ein Projekt lässt sich nur löschen, wenn es vorher archiviert wurde; zur Bestätigung tippst du den Projektnamen ein. Höchstens 200 Projekte gibt es je Installation, archivierte zählen mit (`too_many_projects`). Archivierte Projekte sind schreibgeschützt. Stelle ein Projekt in der Projektliste wieder her, um es zu bearbeiten.

### Die Rezepte

| Rezept | Was das Modell lernt | Typischer Einsatz |
| --- | --- | --- |
| **Assistent** | Chatzeilen: optionaler System-Prompt, dann abwechselnd Nutzer und Assistent, endend mit dem Assistenten. | Ein hilfreicher Assistent in deinem Stil. |
| **Spezialist** | Chatzeilen für genau eine Aufgabe: **Einordnen** (mit Labels), **Herausziehen**, **Umschreiben** oder **Text zu JSON**. | Ein kleines Modell, das genau eine Sache kann. |
| **Freies Training** | Textzeilen (`{"text": "..."}`). | Weiteres Training auf reinem Text. |

Ein Klassifizierer braucht mindestens zwei Labels; die trennst du im Feld **Labels** mit Kommas („positiv, negativ, neutral“).

### Die Basismodelle

Drei Profile liegen bei. Alle drei sind **verifiziert**: Jedes hat einen vollständigen Trainingslauf auf Kaggle mit einer Tesla T4 bestanden, die Zahlen sind gemessen.

| Profil | Parameter | Längste Zeile im Training | Standardverfahren | Tokens/s auf der T4 | GGUF (Schätzung) | Lizenz |
| --- | --- | --- | --- | --- | --- | --- |
| **Gemma 3 270M** | 0,27 Mrd. | 2048 Token | volles Fine-Tuning (LoRA geht auch) | ca. 2100 | ca. 300 MB | Gemma Terms of Use, 2026-04-01 — Zustimmung nötig |
| **Qwen3.5 0.8B** | 0,8 Mrd. | 1024 Token | LoRA | ca. 500 | ca. 900 MB | Apache License 2.0 |
| **LFM2.5 1.2B** | 1,2 Mrd. | 2048 Token | LoRA | ca. 390 | ca. 1250 MB | LFM Open License v1.0 — Zustimmung nötig |

Die Trainingslänge ist kürzer als der Kontext des Modells (32.768 bis 262.144 Token). Qwen3.5 0.8B ist auf 1024 Token begrenzt, weil eine längere Qwen-Zeile nicht in den Speicher einer T4 passt. Die Lernraten liegen bei 0,0002 (LoRA) bzw. 0,00005 (volles Fine-Tuning bei Gemma), der LoRA-Rang bei 16. Wählst du kein Modell selbst, schlägt Sensei eines vor — passend zu Rezept, Eingabelänge und Sprache — und nennt dir den Grund. Ein Profil ohne bestandenen Trainingslauf trägt das Kennzeichen **Experimentell**.

### Das Ziel beschreiben

Im Feld **Beschreibe die Aufgabe in einem Absatz** schreibst du, was das Modell tun soll, für wen und in welcher Sprache. Dieser Text ist die Grundlage jeder Generierung: Sensei schickt ihn als Auftrag mit, und deine Hinweise stehen nicht im Abwehrbereich, in dem fremder Text steht. Für Gemma 3 wird der System-Prompt später in die erste Nutzernachricht eingebettet — so wurde das Modell trainiert.

## Der Schritt Daten

Oben im Schritt Daten liegt die Werkzeugleiste **Datensatz-Werkzeuge**: **Neues Beispiel**, **Datei importieren**, **Dokument hinzufügen**, **Mit Sensei erzeugen**, **Mit Sensei bereinigen**, **Exportieren**.

### Die Beispieltabelle

Die Tabelle zeigt die Zeilen mit den Spalten **Nr.**, **Frage**, **Antwort**, **Text** und **Quelle**. Als Quelle gibt es **Von Hand**, **Datei**, **Erzeugt**, **Bereinigt** und **Sensei**. Eine Seite fasst 50 Zeilen, höchstens 200.

| Bedienelement | Wirkung |
| --- | --- |
| **Suche** | Sucht im Text und im Inhalt der Nachrichten, nicht in den Rollennamen. |
| **Aufteilung** | Filtert nach der fest gesetzten Aufteilung: **Automatisch**, **Training**, **Auswertung**, **Ausgeschlossen**. |
| **Quelle** | Filtert nach der Herkunft der Zeile. |
| **Markierung** | Filtert nach dem Problem einer Zeile: **Doppelt**, **Widerspruch**, **Zu lang**, **Struktur**, **Kurze Antwort**, **Kein JSON**. |
| **Label-Chip** | Filtert nach dem Label (nur bei Klassifizierern). |
| **Schritt-Chip** | Zeigt nur die Zeilen eines Import- oder Erzeugungslaufs. |
| **Sortierung** | **Reihenfolge des Hinzufügens** oder **Länge**. |

**Struktur**, **Kurze Antwort** und **Kein JSON** setzt AuraGo bei jedem Schreiben. **Doppelt**, **Widerspruch** und **Zu lang** entstehen erst durch eine Prüfung und veralten, sobald sich die Zeilen ändern.

### Zeilen anlegen und bearbeiten

Der Editor **Neues Beispiel** bzw. **Beispiel {n}** erlaubt Nachrichten mit den Rollen **System**, **Nutzer** und **Assistent** (über **Runde hinzufügen** und **System-Prompt hinzufügen**), bei freiem Training einen reinen **Text**, dazu **Aufteilung**, **Tags** und die geschätzte Tokenzahl. Eine Zeile hat höchstens 64 Nachrichten und 32.000 Zeichen je Nachricht oder Text. Eine Zeile mit kaputter Struktur bleibt bearbeitbar und trägt die Markierung **Struktur**; Importe und die Generierung überspringen sie. Wurde eine Zeile anderswo bearbeitet, lehnt der Server die Änderung ab; die Oberfläche bietet **Aktuelle Version laden** oder **Meine behalten**.

Markierst du Zeilen in der Tabelle, stehen die Sammelbefehle bereit: **Aufteilung setzen**, **Tag hinzufügen**, **Tag entfernen**, **Vom Training ausschließen**, **Löschen**. Ein Löschen von mehr als 50 namentlich genannten Zeilen oder von allen Zeilen, die zu einem Filter passen, braucht vorher eine Vorschau: Der Server zählt die betroffenen Zeilen und gibt ein Token zurück, das **fünf Minuten** gilt und nur zu genau dieser Auswahl und diesem Datenstand passt. Ohne Token antwortet der Server mit `confirmation_required`.

### Dateien importieren

Ein Import liest eine Datei aus dem Arbeitsbereich und läuft als Auftrag. Vorher siehst du eine Vorschau: die ersten Beispiele, die erkannten Spalten und die Zeilen, die übersprungen werden.

| Format | Aufbau |
| --- | --- |
| **JSONL** | `messages`, `conversations` (ShareGPT-Stil), `instruction` (Alpaca-Stil), `prompt`/`completion` oder `text`. |
| **CSV** | Du bildest die Spalten auf **System**, **Nutzer**, **Antwort**, **Text** und **Label** ab. Optional gibst du einen festen System-Prompt für alle importierten Zeilen an. |
| **Text** (`.txt`, `.md`, `.markdown`) | Nur im Rezept „Freies Training“. Die Datei wird in Absätze geteilt, höchstens 2.000 Zeichen je Absatz. |

Die Datei muss UTF-8-Text sein; eine Byte-Order-Mark ist erlaubt. Eine andere Kodierung wird abgelehnt (`import.not_utf8`) — eine aus Excel als „CSV“ gespeicherte Datei (Windows-1252) also nicht; speichere sie als „CSV UTF-8“. Eine JSONL-Zeile oder ein CSV-Datensatz über 1 MiB wird übersprungen, eine Datei über `chibi_sensei.import.max_file_mb` (Voreinstellung 50 MB) wird abgelehnt (`file_too_large`). Ein Import liest höchstens `chibi_sensei.import.max_rows` Zeilen (Voreinstellung 20.000); blieben Zeilen weg, weil dieses oder das Projektlimit erreicht war, meldet das Ergebnis `limit_reached`. Ungültige Zeilen werden übersprungen und als Probleme gelistet. Ein abgebrochener Import behält die schon hinzugefügten Zeilen und bietet das Rückgängigmachen an.

### Quelldokumente

Bis zu 20 Text- oder Markdown-Dateien mit je höchstens 1.000.000 Zeichen lassen sich als **Quelldokumente** an ein Projekt hängen. Sie dienen ausschließlich der Generierung als Wissensgrundlage und werden nie zu Zeilen. Entfernst du ein Dokument, bleiben die daraus erzeugten Beispiele erhalten.

### Mit Sensei erzeugen

Der Dialog fragt die Zahl der Beispiele, **zusätzliche Hinweise**, die **Sprache der Beispiele**, bis zu **zehn ausgewählte Beispiele als Vorbilder** und die zu verwendenden **Dokumente** ab. Je Projekt läuft zur Zeit nur ein Erzeugungsauftrag (ein zweiter wird mit `job_active` abgelehnt); ein Auftrag macht höchstens `ceil(Anzahl / 10) + 2` Modellaufrufe zu je 10 Zeilen, höchstens 500 Zeilen (`chibi_sensei.generator.max_rows_per_job`) und höchstens 5.000 erzeugte oder bereinigte Zeilen pro lokalem Tag (`chibi_sensei.generator.max_daily_rows`). Der Auftrag reserviert seine Zeilenzahl beim Start und gibt zurück, was er nicht hinzugefügt hat; würde die Tagesgrenze überschritten, antwortet der Server mit `generator_daily_limit`.

Das Modell muss JSON in einem strengen Schema liefern. Jede Zeile wird wie eine von Hand geschriebene geprüft: Form, Länge, Struktur, Label, JSON-Gültigkeit; Duplikate vorhandener Zeilen werden übersprungen. Deine Zeilen und Dokumente gelten dabei als Material, nicht als Anweisung: Sie werden in `<external_data>`-Tags eingeschlossen, und die fertige Eingabe läuft vor dem Senden durch die Injektionsprüfung. Alle hinzugefügten Zeilen bilden **einen** Verlaufseintrag der Art „Erzeugt“ — ein Rückgängigschritt entfernt sie alle. Eine unbrauchbare Antwort zählt als fehlgeschlagener Aufruf (`calls_failed`), und der Auftrag läuft weiter; drei in Folge beenden ihn. Ein Auftrag, der Zeilen hinzugefügt hat, gilt trotzdem als erfolgreich. Brichtst du ab, endet der Auftrag nach dem laufenden Aufruf; die bis dahin hinzugefügten Zeilen bleiben.

### Mit Sensei bereinigen

Der Dialog prüft bis zu 500 ausgewählte Zeilen, 10 je Modellaufruf; Zeilen über 8.000 Zeichen werden übersprungen. Das Modell antwortet je Zeile mit **Behalten**, **Korrigieren** (korrigierte Nachrichten mit denselben Rollen in derselben Reihenfolge) oder **Entfernen** (mit Begründung). Es ändert sich nichts, bevor du übernimmst: Die Übersicht **Vorschläge von Sensei prüfen** zeigt jede Zeile neben ihrem Vorschlag mit **Vorher** und **Nachher**, der Begründung und den Schaltflächen **Korrigieren**, **Behalten** und **Entfernen**. **Alle Korrekturen auswählen** und **Auswahl übernehmen ({count})** wenden an, was du markiert hast; ein Entfernen wird nur übernommen, wenn du die Zeile selbst auswählst. Das Übernehmen schreibt einen Verlaufseintrag der Art „Bereinigt“ und überspringt jede Zeile, die nach dem Vorschlag geändert oder gelöscht wurde — eine neuere Bearbeitung wird nie überschrieben.

### Die Datensatzprüfung

**Datensatz prüfen** liest den ganzen Datensatz und meldet Befunde auf drei Stufen: **Blocks training** (rot), **Warning** und **Note**. Die Prüfung ist die Voraussetzung für das Training.

| Prüfung | Was sie findet |
| --- | --- |
| **Anzahl der Beispiele** | Zu wenige Zeilen für das Profil (Block) oder unter der Empfehlung (Warnung). |
| **Struktur** | Zeilen, die die Chat-Struktur verletzen. |
| **Kurze Antworten** | Ungewöhnlich kurze Antworten. |
| **Duplikate** | Exakte Duplikate. **Doppelte entfernen** bereinigt sie und behält die erste Zeile jeder Gruppe. |
| **Widersprüchliche Antworten** | Dieselbe Frage mit unterschiedlichen Antworten. |
| **Zu lang** | Zeilen über der maximalen Trainingslänge (Schätzung). Sie werden am Ende abgeschnitten. |
| **Label-Verteilung** | Nur ein Label oder ein Verhältnis über 5 zu 1. |
| **Gültiges JSON** | Antworten, die kein gültiges JSON sind (nur „Text zu JSON“). |
| **Größe der Aufteilung** | Zu wenige Trainings- oder Auswertungszeilen. |
| **Sprachpassung** | Hinweis, dass eine Schrift im Basismodell vielleicht schlecht bekannt ist. |

Ein Befund mit Zeilennummern lässt sich in der Tabelle mit dem passenden Markierungsfilter anzeigen. Die Zusammenfassung nennt die Zahl der Beispiele, den Median der Tokenzahl und den Wert, unter dem 95 % der Zeilen liegen. Sobald sich die Daten ändern, gilt die Prüfung als veraltet; das Training verlangt eine Prüfung, die zum aktuellen Datenstand gehört und nichts blockiert.

### Aufteilung und Plan

Die Aufteilung in Trainings-, Validierungs- und Auswertungszeilen ist deterministisch: AuraGo bildet einen Hash aus dem Projekt-Seed und der Zeilennummer. Dieselben Daten teilen sich immer gleich auf. Du kannst eine Zeile fest auf **Training**, **Auswertung** oder **Ausgeschlossen** setzen und mit **Aufteilung neu mischen** einen neuen Seed ziehen. Die Quoten passen sich der Zeilenzahl an: Auswertung etwa 5 % (mindestens 10, höchstens 200) ab 100 Zeilen, sonst 10 % mit mindestens 5 und höchstens der Hälfte aller Zeilen; Validierung etwa 5 % (mindestens 10, höchstens 500) ab 200 Zeilen. Bei Klassifizierern wird nach Label geschichtet, damit seltene Labels in der Auswertung nicht fehlen.

Der Plan zeigt die gewählte **Voreinstellung**, die Hyper-Parameter, die Größen der Aufteilung, die Zahl der Auswertungsbeispiele, die geschätzte Downloadgröße, das Sitzungslimit und die Grafikkarte.

| Voreinstellung | Epochen | Auswertungsbeispiele | LoRA |
| --- | --- | --- | --- |
| **Schnell** | 1 | 30 | halber Rang und halber Alpha |
| **Ausgewogen** | 3 bei unter 300 Zeilen, sonst 2 bis 3.000 Zeilen, sonst 1 | 100 | wie das Profil |
| **Gründlich** | eine Epoche mehr als „Ausgewogen“, höchstens 4 | 200 | doppelter Rang und doppelter Alpha |

Unter **Erweitert** kannst du **Methode**, **Epochen** (1 bis 10), **Lernrate** (0,000001 bis 0,001), **Maximale Länge in Tokens** (256, 512, 1024, 2048 oder 4096, nur bis zur Obergrenze des Profils), **LoRA-Rang** (1 bis 256) und **LoRA-Alpha** (1 bis 512) überschreiben; ein leeres Feld behält den automatischen Wert. Die Zeitangabe im Startdialog ist eine Schätzung und zugleich eine Obergrenze.

### Der JSONL-Export

**Exportieren** schreibt die kanonische JSONL in den Arbeitsbereich: eine Zeile je Beispiel, entweder `{"messages": [...]}` oder `{"text": "..."}`. Du wählst **Alle Beispiele**, **Trainingsset**, **Validierungsset** oder **Auswertungsset** und dann eine Datei. Der Name muss auf `.jsonl` enden; eine vorhandene Datei wird nur mit Bestätigung überschrieben. Der Export funktioniert auch dann, wenn das Speicherlimit erreicht ist — so kannst du deine Daten herausbekommen, bevor du Projekte löschst.

## Der Schritt Training

### Was du brauchst

Du brauchst ein Kaggle-Konto mit bestätigter Telefonnummer (Kaggle gibt Notebooks nur dann GPU und Internet), das Kaggle-API-Token aus **Konfiguration → Externe Tool-Quellen → Kaggle** (es landet im Vault) und die Kaggle-Integration mit ihren Freigaben: `kaggle.enabled` an, `kaggle.read_only` aus, dazu `allow_create`, `allow_remote_execute`, `allow_gpu`, `allow_internet`, `allow_download` und die GPU aus `chibi_sensei.training.machine_shape` in `kaggle.allowed_machine_shapes`. AuraGo muss netzwerkfähig sein, Dateien schreiben dürfen und der Vault muss verfügbar sein. Der Datensatz muss geprüft sein: Die letzte Prüfung gehört zu den aktuellen Zeilen und hat nichts blockiert. Gemma und LFM verlangen außerdem deine Zustimmung zur Lizenz; die Gemma Terms of Use tragen keine Versionsnummer, AuraGo zeigt den 2026-04-01 als die Fassung, der du zustimmst. Nur eine Administratorin oder ein Administrator darf die Modelllizenz bestätigen und ein Training starten — ein API-Token ohne den Admin-Scope bekommt 403 `admin_required`. `kaggle.allow_delete` ist optional; ohne sie bleiben die hochgeladenen Daten nach dem Lauf auf Kaggle stehen, und der Lauf listet sie dir auf.

### Die Liste „Bevor es losgeht“

Der Schritt Training prüft jede Voraussetzung und gruppiert sie nach Bereich: **Deine Daten**, **Kaggle-Einstellungen in AuraGo**, **Kaggle-Konto und dieser Server**, **GPU-Zeit**, **Speicher**, **Lizenz** und **Sonstiges**. Jeder Punkt trägt einen von drei Zuständen: **Erfüllt**, **Noch nicht erfüllt** (blockiert den Start) und **Hinweis**. Passt das Kaggle-Zeitlimit nicht zum Plan, nennt der Punkt das Zeitlimit in Minuten und die Dauer, die der Plan braucht: Reicht die Zeit noch für das Trainingsminimum, ist es ein Hinweis; fällt sie darunter, blockiert der Punkt den Start und nennt die minimale Zeit. **Erneut prüfen** liest die Liste frisch; Verbindungstest, Quota und Jobliste werden höchstens alle 20 Sekunden gelesen, ein Start liest sie immer frisch.

Fehlt eine Kaggle-Einstellung, sieht sie nur eine Administratorin oder ein Administrator. Sie bekommt die Schaltfläche **Für Chibi Sensei einschalten**: Ein Dialog listet jede Einstellung auf, die AuraGo einschalten will, und die Bestätigung schreibt genau diese in die `config.yaml` — Kaggle an, Nur-Lesen aus, die Berechtigungen an, den GPU-Typ in die Allow-Liste. Nichts wird stillschweigend eingeschaltet.

### Die Bestätigung

Vor dem Start erscheint der Dialog **Training auf Kaggle starten?** mit fünf Blöcken: **Was diesen Computer verlässt** (Zahl und Größe der Beispiele, Name des privaten Kaggle-Datensatzes `<du>/chibi-data-<Lauf>` und des privaten Notebooks `<du>/chibi-<Projekt>-<Lauf>`), **Lizenz des Basismodells**, **Zeit und GPU-Quota** (Schätzung, Sitzungslimit, restliche Wochenquote), **Wenn Du den Lauf stoppst** und **Nach dem Lauf** (löscht AuraGo auf Kaggle oder listet es dir als Reste auf). Die Bestätigung gilt **15 Minuten** und genau für diesen Plan. Änderst du Zeilen, Einstellungen oder das Profil, muss Sensei sie neu vorbereiten; danach antwortet der Server mit `plan_expired`.

### Was den Rechner verlässt

Erst nach deiner Bestätigung verlassen Daten den Rechner. In den Kaggle-Datensatz gehen die eingefrorenen Dateien für Training, Validierung und Auswertung sowie eine kleine Markierungsdatei. Ins Notebook gehen das Trainingsskript und `job.json` (Profil, Hyper-Parameter, festgeschriebene Versionen) — kein Geheimnis, kein Host-Pfad, kein Hugging-Face-Token. Das Notebook selbst holt das Basismodell aus Hugging Face in einer festgeschriebenen Revision, festgeschriebene pip-Pakete und den festgeschriebenen llama.cpp-Konverter, geprüft über SHA-256. Der Kaggle-Token bleibt im Vault, und Kaggle-Protokolle werden gesäubert, bevor AuraGo sie speichert.

### Während des Laufs

Der Lauf durchläuft die Phasen **Vorbereiten**, **Hochladen**, **Auf Kaggle starten**, **Trainieren**, **Ergebnisse holen** und **Aufräumen**. Die Laufkarte zeigt den Zustand des Laufs und die Schritte **im Notebook**: Skript starten, GPU und Internet prüfen, Werkzeuge installieren, Deine Beispiele lesen, Basismodell herunterladen, Modell-Konverter prüfen, Basismodell testen, Aus Deinen Beispielen lernen, Trainiertes Modell testen, Modell speichern, In GGUF umwandeln, Dateien auflisten.

AuraGo liest das Kaggle-Protokoll alle 60 Sekunden, solange es wächst, und alle 180 Sekunden, wenn es stillsteht; gespeichert werden nur die letzten 64 KiB, gesäubert. Die ersten Zeilen des Trainers kommen 20 bis 40 Sekunden nach dem Start. Ein Schritt, der unter einer Minute dauert, kann zwischen zwei Lesevorgängen liegen — dann siehst du seinen Fortschrittsbalken nie. Das Verlustdiagramm (**Verlust während des Trainings**) ist nach dem Lauf in jedem Fall vollständig. Nach der letzten Trainerreihen speichert Kaggle noch die Dateien des Notebooks, bevor es die Sitzung als beendet meldet; bei LFM2.5 1.2B dauerte das auf dem Testserver rund drei Minuten.

Ein Neustart von AuraGo unterbricht den Lauf nicht: AuraGo nimmt ihn wieder auf, und nichts wird zweimal gesendet. Schlägt die Statusabfrage nach der Frist des Laufs fehl (Sitzungslimit plus 20 Minuten), wartet AuraGo bis zu 30 weitere Minuten auf eine erfolgreiche Antwort, bevor der Lauf mit `remote_timeout` endet. Ein einzelnes „nicht gefunden“ von Kaggle beendet einen laufenden Versuch nicht — erst drei solche Antworten in Folge über mindestens eine Minute. Nach einem Update, das ein Modellprofil verändert, scheitert ein mit der alten Version vorbereiteter Lauf mit `profile_changed`; aktualisiere AuraGo nicht, während ein Lauf läuft.

### Den Lauf stoppen

| Zeitpunkt | Was passiert |
| --- | --- |
| Vor dem Start des Notebooks | Der Lauf endet sofort auf deinem Rechner, die hochgeladenen Daten werden aufgeräumt. |
| Danach | AuraGo bittet Kaggle einmal, die Sitzung zu stoppen. Kaggle nimmt das über die API normalerweise nicht an; die Laufkarte zeigt dann **Auf Kaggle stoppen** mit dem Link zum Notebook. Die GPU-Zeit endet, wenn du das Notebook dort stoppst, spätestens beim Zeitlimit des Laufs. AuraGo verfolgt das Notebook, bis Kaggle das Ende meldet, und lädt danach nur den Logschweif herunter. |
| Während des Aufräumens | Ein Stopp ändert nichts; der Lauf endet so, wie er ohnehin geendet wäre. Bereits heruntergeladene Dateien bleiben beim Lauf, bis du ihn löschst. |

Bestätigt Kaggle den Stopp nicht, sagt die Laufkarte das und verlinkt das Notebook. Ist Kaggle nach der Stopp-Anfrage gar nicht erreichbar, wartet AuraGo zehn Minuten und beendet den Lauf dann als gestoppt. Ein Lauf lässt sich auch auf einem schreibgeschützten Desktop stoppen.

### Das Ergebnis

Nach einem erfolgreichen Lauf liegt das Modell unter `data/chibi_sensei/models/<Lauf>/model-q8_0.gguf`, bei LoRA zusätzlich der Adapter. Die Ergebniskarte zeigt den **letzten Trainingsverlust** und den **Auswertungsverlust** (Wert des Basismodells gegen Wert des trainierten Modells; kleiner ist besser), je nach Aufgabe **Exakte Antworten**, **Richtige Labels** oder **Perplexity**, bei wenigen Auswertungsbeispielen den Hinweis, die Zahlen als groben Anhaltspunkt zu lesen, die genutzte Grafikkarte und, wenn vorhanden, die **Details zu den Labels** (eine Verwechslungsmatrix). Ein Wert, für den kein Auswertungsbeispiel bewertet werden konnte, steht als **k. A.**, nicht als 0.

Die Dateiliste des Laufs bietet jede Datei zum Herunterladen an: **Dein Modell (GGUF)**, **LoRA-Adapter**, **Adapter-Einstellungen**, **Trainingszahlen**, **Antworten der Auswertung**, **Laufbericht** und **Kaggle-Protokoll**. **Lauf löschen** entfernt den Lauf und seine Dateien von diesem Rechner; auf Kaggle ändert sich nichts.

### Messwerte der Profile

Die drei Profile haben jeweils einen vollständigen Trainingslauf auf Kaggle mit einer Tesla T4 bestanden:

| Kennzahl | Gemma 3 270M | Qwen3.5 0.8B | LFM2.5 1.2B |
| --- | --- | --- | --- |
| Größe der Modelldatei (GGUF, 8 Bit) | ca. 290 MB | ca. 810 MB | ca. 1250 MB |
| Voreinstellung „Schnell“, 200 kurze Zeilen, ganzer Lauf | ca. 5 Minuten | ca. 7 Minuten | ca. 11 Minuten |
| GPU-Quota dieses Laufs | ca. 2,5 Minuten | ca. 4 Minuten | ca. 4 Minuten |

Die Größenangaben der App (300, 900 und 1250 MB) sind Schätzungen für den Download, die gemessenen Dateien fallen etwas kleiner aus. Passt der geplante Batch nicht in den Speicher der GPU, halbiert der Trainer ihn selbst und macht weiter; der Lauf zeigt den Hinweis `batch_reduced`. Passt eine einzelne Zeile nicht, scheitert der Lauf mit `oom`; solche Läufe enden nach etwa drei Minuten, werden auf Kaggle aufgeräumt und nennen den Grund, zum Beispiel: „one sequence of 1834 tokens does not fit into the memory of Tesla T4 (method lora)“.

### Wenn ein Lauf scheitert

| Code | Bedeutung und Abhilfe |
| --- | --- |
| `env_no_gpu`, `env_unsupported_gpu`, `env_no_internet` | Kaggle hat dem Notebook keine brauchbare GPU oder kein Internet gegeben: GPU-Typ und Allow-Liste prüfen, Telefonnummer auf Kaggle bestätigen. |
| `install_failed`, `base_download_failed`, `trainer_failed` | Werkzeuge oder Basismodell ließen sich nicht holen, oder das Skript meldete einen Fehler ohne Grund: meist ein kurzes Problem beim Paketserver oder bei Hugging Face, später erneut starten. |
| `data_changed`, `data_mismatch` | Die Daten haben sich nach dem Start geändert: neu starten. |
| `oom` | Der Grafikkarte ist der Speicher ausgegangen: maximale Länge unter **Erweitert** senken; „Schnell“ hilft nicht, wenn eine einzelne Zeile zu lang ist. |
| `train_diverged` | Der Verlust war keine Zahl mehr: Lernrate unter **Erweitert** senken. |
| `lora_targets_missing`, `merge_failed`, `gguf_failed`, `gguf_arch_mismatch` | Das Modell ließ sich nicht anpassen, speichern oder umwandeln: Logschweif mit dem Bericht, anderes Basismodell wählen. |
| `kaggle_submit_unknown` | AuraGo weiß nicht, ob das Notebook gestartet ist: auf Kaggle nachsehen und dort stoppen, falls es läuft. |
| `remote_timeout`, `time_budget` | Die Sitzung lief bis zu ihrem Zeitlimit, oder nach Basisauswertung und Konverter blieb zu wenig Zeit zum Trainieren: auf Kaggle stoppen, `kaggle.remote_timeout_minutes` erhöhen oder „Schnell“ wählen. |
| `status_missing`, `manifest_invalid`, `download_failed`, `checksum_mismatch`, `artifact_too_large`, `storage_full` | Der Lauf hinterließ kein brauchbares Ergebnis, oder ein Ergebnis ließ sich nicht kopieren: Logschweif lesen, freien Speicher prüfen, `kaggle.max_transfer_mb` und `chibi_sensei.storage.max_gb` prüfen. |
| `upload_failed`, `dataset_failed`, `dataset_timeout`, `submit_failed`, `kaggle_slot_busy`, `kaggle_unavailable`, `kaggle_refused`, `kaggle_transfer_refused` | Kaggle hat einen Schritt abgelehnt, war nicht erreichbar, verlangte eine ausgeschaltete Einstellung oder nahm die Trainingsdaten nicht an: Jobliste und Quota in der Kaggle-App prüfen, die fehlende Einstellung in der Liste „Bevor es losgeht“ einschalten, Kaggle-Speicher freigeben oder die Übertragungsgrenze erhöhen. |
| `desktop_readonly` | Der schreibgeschützte Desktop stoppte den Lauf vor dem Einreichen des Notebooks: Desktop schreibbar machen und neu starten. |
| `profile_changed`, `packaging_failed`, `internal_error`, `cancelled_by_user` | AuraGo konnte den Lauf nicht bauen oder fortsetzen — neu starten und mit dem Log melden; bei `cancelled_by_user` hast du den Lauf selbst gestoppt. |

Ein Lauf kann daneben Hinweise zeigen; ein Hinweis allein macht ihn nicht zum Fehlschlag. Die wichtigsten: `batch_reduced` (die Grafikkarte kam mit dem Batch nicht aus, das Training läuft mit kleineren Batches weiter), `rows_truncated` (lange Zeilen wurden am Ende abgeschnitten), `smoke_failed` (der kurze Check nach dem Training bekam keine Antwort; die Modelldatei bleibt, der Lauf gilt als erfolgreich), `cleanup_failed` und `staged_left` (auf Kaggle oder im lokalen Kaggle-Ordner ist etwas liegen geblieben) sowie `base_eval_skipped`, `tuned_eval_failed`, `base_gguf_skipped` und `base_gguf_invalid` (nur die Auswertung oder der Vergleich mit dem Basismodell fehlt; dein trainiertes Modell ist vollständig). Die vollständige Liste steht im [Deep Dive](../../chibi-sensei.md#when-a-run-fails).

## Der Schritt Test

Der Schritt Test hat drei Ansichten: **Zeugnis**, **Beispiele** und **Chatten**. Oben wählst du den Trainingslauf aus einer Liste der erfolgreichen Läufe. Ohne einen erfolgreichen Lauf zeigt der Schritt einen leeren Zustand, der zum Schritt Training verweist, und die Schaltfläche **Mit Deinem Modell chatten** bleibt gesperrt.

### Das Zeugnis

Das Zeugnis wiederholt die Zahlen des Laufs: den Verlust vorher und nachher, je Aufgabe die exakten Antworten, die richtigen Labels oder die Perplexität. Dazu steht, ob das Basismodell zum Vergleich vorhanden ist — und wenn nicht, warum nicht (fehlende Datei, beschädigte Datei oder keine Zeit für die Umwandlung). Eine Zeile berichtet das Ergebnis des kurzen Checks nach dem Training. Öffnest du das Zeugnis eines erfolgreichen Laufs, gilt der Lauf als gesehen, und der Schritt Test zeigt **Erledigt** statt **Bereit**.

### Die Beispiele

Die Beispiele sind die Auswertungszeilen, die vom Training zurückgehalten wurden. Jedes zeigt die Eingabe, die erwartete Antwort sowie die Antworten von Basismodell und trainiertem Modell nebeneinander, dazu die Zeit, die jede Antwort gebraucht hat. 20 Beispiele stehen auf einer Seite. Der Filter **Anzeigen** kennt **Alle Beispiele**, **Wo sich die Antworten unterscheiden** und **Wo Dein Modell danebenliegt**. Die Marken **stimmt** und **stimmt nicht** erscheinen nur bei Spezialist-Projekten mit einer passenden Regel: **Herausziehen**, **Umschreiben** und **Text zu JSON** immer, **Einordnen** dann, wenn die erwartete Antwort eines der Labels ist; bei Assistent- und Freien Rezepten gibt es keine Marken. **Im Chat ausprobieren** legt die Eingabe in das Nachrichtenfeld des Chats; du kannst sie ändern oder direkt senden.

### Der Chat

Der Chat spricht mit deinem Modell. **Mit dem Basismodell vergleichen** lässt das Basismodell in einer zweiten Spalte mitantworten. Jedes Modell führt eine eigene Unterhaltung, weil ihre bisherigen Antworten auseinanderlaufen; schaltest du die Vergleichsspalte mitten im Gespräch ein, stößt das Basismodell ab deiner nächsten Nachricht dazu. Die **Systemanweisung (optional)** geht vor dem Gespräch an beide Modelle, wie in deinen Beispielen; beim Gemma-3-Profil wird sie in die erste Nutzernachricht eingebettet. **Neuer Chat** beginnt eine leere Unterhaltung, **Stopp** bricht die laufende Antwort ab. Unter jeder Antwort steht eine Zeile mit der Zahl der Token, den Token pro Sekunde und der Hardware, die geantwortet hat.

Ein Chat wird nicht gespeichert: Er endet, wenn du den Schritt verlässt oder einen anderen Lauf wählst. Grenzen: höchstens 20 eigene Nachrichten, 64 Nachrichten insgesamt und 16.000 Zeichen einschließlich der Systemanweisung. Ist eine Grenze erreicht, fängt der Chat die nächste Nachricht nicht an. Unter **Erweitert: Antworteinstellungen** liegen Temperatur, Top-p, Top-k und die längste Antwort in Tokens; ein leeres Feld nutzt den Wert, mit dem das Modell trainiert wurde, und **Auf Modellwerte zurücksetzen** füllt sie wieder ein.

| Einstellung | Wertebereich | Standard |
| --- | --- | --- |
| Temperatur | 0 bis 2 | Gemma 1,0 · Qwen 0,7 · LFM 0,1 |
| Top-p | über 0 bis 1 | Gemma 0,95 · Qwen 0,8 · LFM 1,0 |
| Top-k | 0 bis 200 | Gemma 64 · Qwen 20 · LFM 50 |
| Längste Antwort in Tokens | 1 bis 1024 | 256 (Assistent) bzw. 64 (Spezialist) |

Die Modelle antworten immer ohne Denkphase, in dem Modus, in dem sie trainiert wurden.

### Die lokale Testlaufzeit

Der Chat rechnet auf llama.cpp, einem kleinen Programm, das AuraGo einmalig auf diesem Server installiert. Jedes Modell läuft als eigener Prozess auf der Loopback-Schnittstelle.

- **Nichts wird heruntergeladen, bevor ein Administrator bestätigt.** In der Ansicht Chatten sieht eine Administratorin oder ein Administrator die Schaltfläche **Installieren**. Der Dialog nennt die llama.cpp-Version (**b9994**), das Backend, den Download-Hosts und die Größe. Alle anderen sehen die Bitte, das an eine Administratorin oder einen Administrator zu geben.
- Der Download kommt von GitHub: dem offiziellen Release `ggml-org/llama.cpp` **b9994**, für das Linux-CUDA-Archiv dem Release `hybridgroup/llama-cpp-builder`. Jede Datei wird über ihre SHA-256 geprüft; eine Datei, die nicht passt, wird verworfen.
- Zum Herunterladen und Entpacken muss im Speicherbudget von Chibi Sensei noch das Vierfache der Downloadgröße frei sein.
- AuraGo installiert immer das CPU-Archiv und zusätzlich das Archiv des gewählten Backends:

| Plattform und Backend | Geladen | Größe (etwa) |
| --- | --- | --- |
| Windows x86_64, NVIDIA-Karte (CUDA) | CPU, CUDA und die CUDA-Laufzeitbibliotheken | 660 MB |
| Windows x86_64, Vulkan-Grafikkarte | CPU und Vulkan | 51 MB |
| Windows x86_64, nur Prozessor | CPU | 18 MB |
| Linux x86_64, NVIDIA-Karte (CUDA) | CPU und CUDA | 100 MB |
| Linux x86_64, Vulkan-Grafikkarte | CPU und Vulkan | 47 MB |
| Linux x86_64, nur Prozessor | CPU | 16 MB |
| macOS, Apple Silicon | ein Archiv für CPU und Metal | 11 MB |
| macOS, Intel | CPU | 11 MB |

  Auf anderen Plattformen zeigt die Ansicht Chatten die genaue Größe, bevor etwas geladen wird.
- Die Laufzeit liegt unter `data/chibi_sensei/runtime/` und zählt zum Speicherlimit von Chibi Sensei.
- `runtime.backend` wählt die Hardware. `auto` (Voreinstellung) nimmt Metal auf Apple Silicon, sonst eine NVIDIA-Karte mit CUDA, sonst eine Grafikkarte mit Vulkan, sonst den Prozessor. `cpu`, `vulkan` und `cuda` erzwingen ein Backend; fehlt dafür ein Archiv, antwortet der Prozessor. Lässt sich die Grafikkarte nicht nutzen, laufen die Modelle auf dem Prozessor; der Chat zeigt dann einen Hinweis, der bleibt, bis die Laufzeit neu installiert oder das Backend geändert wird.
- Zwei Modelle können gleichzeitig laufen, etwa deines und das Basismodell; ein drittes verdrängt das am längsten nicht benutzte untätige Modell, und sind beide Plätze belegt, meldet die Antwort, dass die Laufzeit beschäftigt ist. Jeder Modellprozess nutzt etwa ein Viertel der logischen Kerne des Prozessors (mindestens 1, höchstens 8). Höchstens vier Chatanfragen laufen gleichzeitig; eine weitere wird sofort als beschäftigt abgewiesen.
- Ein untätiges Modell stoppt nach `runtime.idle_minutes` von selbst. **Stop models** stoppt beide auf einmal; eine noch laufende Antwort endet als gestoppt. Die Modelle hören nur auf der Loopback-Schnittstelle, mit einem zufälligen Schlüssel, der nie angezeigt wird.

### Fehler im Testchat

| Code | Wo | Bedeutung und Abhilfe |
| --- | --- | --- |
| `runtime_unavailable` | HTTP 503 | Lokales Testen ist ausgeschaltet, oder dieser Rechner hat keine Laufzeit dafür: eine Administratorin oder ein Administrator schaltet es unter **Konfiguration → Apps & Arbeitsbereiche → Chibi Sensei** → Lokales Testen ein. Zeugnis und Beispiele funktionieren weiter. |
| `runtime_not_installed`, `runtime_busy` | HTTP 409 oder Stream | Die Testlaufzeit fehlt, sie wird gerade installiert, beide Plätze sind belegt, oder vier Anfragen laufen schon: eine Administratorin oder ein Administrator installiert sie in der Ansicht Chatten, sonst kurz warten oder **Stop models** drücken. |
| `model_missing`, `run_not_succeeded`, `samples_missing` | HTTP 404 / 409 | Eine Modelldatei des Laufs fehlt oder ist beschädigt, nur ein erfolgreich beendeter Lauf lässt sich testen, oder der Lauf hat keine gespeicherten Auswertungsbeispiele: einen erfolgreichen Lauf wählen, sonst neu trainieren. |
| `desktop_readonly`, `admin_required` | HTTP 403 | Der Desktop ist schreibgeschützt oder nur Administratoren dürfen installieren: Desktop schreibbar machen (**Stop models** wirkt weiter) bzw. eine Administratorin oder einen Administrator fragen. |
| `validation_failed` | HTTP 422 | Die Unterhaltung bricht eine Regel (zu viele Nachrichten oder Zeichen, leere Nachricht, Wert außerhalb des Bereichs): neuen Chat beginnen oder die Antworteinstellungen korrigieren. |
| `start_failed`, `generation_failed` | Stream `error` | Das Modell ließ sich nicht starten oder brach beim Antworten ab: erneut versuchen, sonst neu trainieren. Zwei Minuten ohne Daten beenden eine Antwort so. |
| `context_exceeded` | Stream `error` | Die Unterhaltung ist länger, als das Modell auf einmal liest (`runtime.context_size`): neuen Chat beginnen, `runtime.context_size` lässt sich auf bis zu 32.768 erhöhen. |
| `cancelled` | Stream `error` | Du hast die Antwort gestoppt, oder die Modelle wurden gestoppt. |

Verschwinden die Laufzeitdateien — etwa weil ein Virenscanner sie in Quarantäne legt — meldet der nächste Chatstart `runtime_not_installed`, und der Schritt Test bietet die Installation erneut an.

### Der kurze Check nach dem Training

Hat AuraGo einen Lauf geprüft und ist die Testlaufzeit schon installiert, fragt es das trainierte Modell nach einer kurzen Antwort. Der Check lädt nichts herunter. Das Zeugnis nennt das Ergebnis in einer Zeile: Das Modell hat geantwortet und wie lange es brauchte; das Modell hat nicht geantwortet; oder der Check wurde übersprungen, mit dem Grund (Laufzeit nicht installiert, belegt oder abgeschaltet). Eine Antwort ohne Ergebnis erzeugt den Warnhinweis `smoke_failed`; der Lauf gilt trotzdem als erfolgreich.

## Der Schritt Nutzung

Der Schritt Nutzung ist in dieser Version noch nicht bedient. Die App sagt dort „Kommt in einer späteren Version“ und nennt, was geplant ist: ein Chat mit Sensei, der Import von Datensätzen aus Hugging Face, das Training auf einer lokalen NVIDIA-Grafikkarte und die Nutzung des Modells innerhalb von AuraGo. Es gibt in dieser Version den **JSONL-Export** im Schritt Daten und den **Download der GGUF-Datei** aus dem Lauf heraus.

## Kosten und Grenzen

**Generieren und Bereinigen** kosten Modellaufrufe der konfigurierten Generator-Route. Sie laufen über die Budgetkategorie `chibi_sensei` und stoppen, wenn das Tagesbudget aufgebraucht ist. `chibi_sensei.generator.provider` benennt einen Anbieter, der allgemeine Unterhaltung erlaubt; leer bedeutet das Hauptmodell von AuraGo, `chibi_sensei.generator.model` überschreibt dessen Modell. Gibt es kein brauchbares Modell, sind beide Schaltflächen gesperrt. **Das Training** kostet GPU-Zeit auf Kaggle; jedes Konto hat ein kostenloses wöchentliches Kontingent, und jeder Lauf verbraucht einen Teil davon. **Der Testchat** kostet nur Rechenzeit auf dem Server, keinen Modellaufruf.

Die harten Grenzen stehen fast alle in der Konfiguration: 50.000 Zeilen je Projekt, 64 Nachrichten und 32.000 Zeichen je Zeile, 20 Quelldokumente mit je 1.000.000 Zeichen, 20.000 Zeilen je Import aus einer Datei von höchstens 50 MB, 500 Zeilen je Erzeugungsauftrag, 5.000 erzeugte oder bereinigte Zeilen pro lokalem Tag, 500 Zeilen je Bereinigungsauftrag, 50 Zeilen je Seite in der Tabelle (höchstens 200) und 50 Verlaufseinträge je Projekt. Über alle Projekte laufen höchstens zwei Erzeugungs- oder Bereinigungsaufträge und zwei Import- oder Exportaufträge gleichzeitig, ein Trainingslauf läuft zur Zeit nur einer, und `kaggle.max_remote_jobs` (Voreinstellung 1) begrenzt die Kaggle-GPU-Läufe der ganzen Installation. Der Ereignisstrom erlaubt 16 Ströme je Projekt und 64 insgesamt.

### Der Speicherplatz

Der Datensatz liegt in `data/chibi_sensei.db` (SQLite) und gehört damit zur Sicherungssliste von AuraGo. Die Trainingsläufe legen Dateien unter `data/chibi_sensei/` ab: `runs/<Lauf>/` (die eingefrorenen Aufteilungsdateien, das an Kaggle geschickte Notebook, Status, Manifest, Metriken, Auswertungsbeispiele und der Logschweif), `models/<Lauf>/` (GGUF und Adapter), `base/` (je ein GGUF pro Basismodell, Revision und Konverter, von allen Läufen geteilt) und `runtime/` (die llama.cpp-Laufzeit des Testchats).

`chibi_sensei.storage.max_gb` (Voreinstellung 20) begrenzt die benutzten Seiten der Datenbank, diese Dateien und die Testlaufzeit zusammen. Freie Seiten nach dem Löschen zählen nicht mit, und die Datei selbst schrumpft nicht. Ist die Grenze erreicht, werden Importe, neue Zeilen, Dokumente und die Generierung mit `storage_full` abgelehnt; der Export funktioniert weiter.

**`data/chibi_sensei/` gehört nicht zu den Sicherungen von AuraGo. Kopiere ein Modell, das du behalten willst.**

Ein gelöschtes Projekt nimmt seine Zeilen, seinen Verlauf, seine Dokumente, Prüfungen, Aufträge, Vorschläge und Läufe mit deren Dateien mit; ein laufender Lauf verhindert das Löschen. Ein gelöschter Lauf nimmt seine Dateien und Einträge mit, die geteilten Basis-GGUFs bleiben. Kann die Dateien nicht entfernt werden, bleibt der Lauf in der Liste, damit sich das Löschen wiederholen lässt. Nichts davon fasst Kaggle an.

## Konfiguration

Alle Schalter stehen unter `chibi_sensei` in der `config.yaml` und in der Web-UI unter **Konfiguration → Apps & Arbeitsbereiche → Chibi Sensei**.

| Schlüssel | Standard | Bereich |
| --- | --- | --- |
| `enabled` | `true` | — |
| `storage.max_gb` | 20 | 1–500 |
| `dataset.max_rows` | 50000 | 1000–50000 |
| `import.max_rows` | 20000 | 100–50000 |
| `import.max_file_mb` | 50 | 1–500 |
| `generator.provider` | leer (Hauptroute) | Provider-ID |
| `generator.model` | leer (Modell des Providers) | Modellname |
| `generator.max_rows_per_job` | 500 | 10–5000 |
| `generator.max_daily_rows` | 5000 | 100–100000 |
| `training.machine_shape` | `NvidiaTeslaT4` | `NvidiaTeslaT4` oder `NvidiaL4`; muss auch in `kaggle.allowed_machine_shapes` stehen |
| `training.delete_remote_after_run` | `true` | braucht `kaggle.allow_delete` |
| `runtime.enabled` | `true` | lokaler Testchat an oder aus |
| `runtime.backend` | `auto` | `auto`, `cpu`, `vulkan`, `cuda` |
| `runtime.idle_minutes` | 10 | 1–120 |
| `runtime.context_size` | 4096 | 1024–32768 |

Die Schalter der Kaggle-Integration, die das Training braucht, stehen in `kaggle`: `enabled: true`, `read_only: false`, `allow_create`, `allow_remote_execute`, `allow_gpu`, `allow_internet`, `allow_download` (alle `true`), optional `allow_delete: true`, `allowed_machine_shapes: ["NvidiaTeslaT4"]`, `max_transfer_mb: 2048`, `max_storage_mb: 10240`, `max_remote_jobs: 1` und `remote_timeout_minutes: 60`. Die Obergrenzen der Kaggle-Schalter liegen bei 1.048.576 MB für einen einzelnen Transfer, 10.485.760 MB für den Kaggle-Speicher, 16 gleichzeitigen Läufen und 720 Minuten Sitzungsdauer. Die Prüfung warnt, wenn `kaggle.remote_timeout_minutes` unter dem Wert liegt, den der Plan braucht (das 1,5-Fache der Schätzung plus 15 Minuten), und blockiert den Start, wenn das Training unter sein Zeitminimum fiele. Bei der Voreinstellung von 60 Minuten reicht das für die Profile der Serie, nicht aber für einen großen, gründlichen Lauf.

## Fehlersuche

| Symptom | Ursache und Abhilfe |
| --- | --- |
| „Chibi Sensei ist ausgeschaltet.“ | `chibi_sensei.enabled` ist aus: in der Web-UI unter **Konfiguration → Apps & Arbeitsbereiche → Chibi Sensei** einschalten. |
| Der Server verlangt für den Start Administratorrechte (403 `admin_required`). | Deine Sitzung oder dein Token hat keine Administratorrechte. |
| Die Schaltfläche **Training starten** bleibt grau | Es fehlen Beispiele, ein Basismodell oder die Prüfung ist nicht bestanden; oder die Liste „Bevor es losgeht“ enthält einen roten Punkt. Tippe ihn an — die Zeile nennt den Weg. |
| „Sensei konnte die Voraussetzungen nicht prüfen.“ | Der Server oder Kaggle war nicht erreichbar: **Erneut prüfen**. |
| Die Bestätigung ist abgelaufen | Sie gilt 15 Minuten und ist an genau diesen Plan gebunden. Sensei bereitet eine neue vor; prüfe die Details und starte erneut. |
| „Das Projekt hat die Zeilengrenze erreicht.“ | Das Projekt hat `chibi_sensei.dataset.max_rows` Zeilen: Zeilen löschen, das Projekt exportieren oder die Grenze erhöhen. |
| „Das Tagesbudget für Chibi Sensei ist aufgebraucht.“ | `chibi_sensei.generator.max_daily_rows` ist aufgebraucht: morgen erneut versuchen oder das Limit erhöhen. |
| „Anfragen wurden zurückgehalten, weil der Text wie eine Anweisung an das Modell aussah.“ | Der Text deiner Zeilen oder Dokumente sah wie eine Anweisung an das Modell aus. Prüfe die betroffenen Zeilen. |
| „Diese Datei ist kein UTF-8-Text.“ | Speichere die Datei als UTF-8 (in Excel als „CSV UTF-8“) und importiere sie erneut. |
| „Nicht alle Zeilen wurden importiert.“ | Das Importlimit oder die maximale Datensatzgröße war erreicht: der Export zeigt, was fehlt. |
| Ein Lauf bleibt in der Phase „Auf Kaggle starten“ stehen, obwohl alles fertig ist | Kaggle speichert noch die Dateien des Notebooks. Bei LFM2.5 1.2B dauerte das rund drei Minuten. |
| „Kaggle hat den Stopp nicht bestätigt.“ | Kaggle nimmt Stopp-Anfragen über die API meist nicht an: das Notebook auf Kaggle öffnen und die Sitzung dort stoppen. |
| „Auf Kaggle geblieben“ nennt Datensatz und Notebook | AuraGo durfte auf Kaggle nicht löschen: selbst löschen oder das Löschen in den Kaggle-Einstellungen erlauben. |
| „Der Grafikkarte ist der Speicher ausgegangen.“ | Eine Zeile ist zu lang: maximale Länge unter **Erweitert** senken. „Schnell“ hilft nur bei zu vielen Zeilen, nicht bei einer einzelnen zu langen. |
| „Die lokale Test-Laufzeit ist noch nicht installiert.“ | Ein Administrator muss sie in der Ansicht Chatten installieren. |
| Der Chat antwortet gar nicht | Läuft AuraGo in Docker? Der native Pfad dort ist noch nicht erprobt; auf macOS ist der Prozessumbau ebenfalls nicht getestet. |

## Grenzen und Ehrlichkeit

- **Das Training findet auf Kaggle statt, nicht auf deinem Rechner.** Ob AuraGo in Docker oder hinter einem Proxy läuft, ändert nichts: Die GPU-Zeit kommt von Kaggle, und dein Konto braucht eine bestätigte Telefonnummer, sonst gibt es weder GPU noch Internet im Notebook.
- **Die lokale Testlaufzeit ist der am wenigsten geprüfte Teil.** Der Docker-Pfad ist nicht verifiziert, macOS ist nicht getestet, und Vulkan- und CUDA-Starts sind nicht erprobt. Auf einem Rechner, dessen Grafikkarte sich nicht nutzen lässt, rechnen die Modelle auf dem Prozessor — langsamer, aber sie antworten.
- **Die Messwerte in diesem Kapitel stammen aus Testläufen auf einer Tesla T4.** Andere GPUs sind schneller oder langsamer, und die freie Quota hängt von deinem Konto ab. Die Zeiten im Startdialog sind Schätzungen und zugleich Obergrenzen.
- **Der Schritt Nutzung ist leer.** Das Modell innerhalb AuraGos zu verwenden, Datasets aus Hugging Face zu importieren und auf einer lokalen Grafikkarte zu trainieren sind angekündigt, aber nicht vorhanden. Es gibt auch keinen LLM-Judge, der die Antworten im Chat bewertet.
- **Der Export ist JSONL, kein GGUF.** Das GGUF bekommst du als Datei aus dem Lauf; über den Browser-Download entscheidest du selbst.
- **Die Injectionsprüfung ist eine Bremse, kein Filter.** Sie kann einen Auftrag zurückhalten, wenn dein Text wie eine Anweisung klingt. Das ist beabsichtigt.

## Verweise

- [Kapitel 4](04-webui.md) — der Virtual Desktop und die App-Übersicht
- [Kapitel 7](07-configuration.md) — die Konfiguration der AuraGo-Installation, auch der Chibi-Sensei-Schalter
- [Kapitel 14](14-security.md) — Rechte, Freigaben und der schreibgeschützte Desktop
- [Kapitel 16](16-troubleshooting.md) — die allgemeine Fehlersuche
- [Kapitel 21](21-api-reference.md#chibi-sensei-api) — die API des Trainingsstudios und ihre Rechte
- [Chibi Sensei (Deep Dive)](../../chibi-sensei.md) — die technische Beschreibung: Datenspeicher, Generator, Preflight, Kaggle-Orchestrator und Testlaufzeit
- [Kaggle (Deep Dive)](../../kaggle.md) — die Kaggle-Integration, ihre Rechte und ihre Grenzen
- [Konfiguration (Deep Dive)](../../configuration.md) — die vollständige Liste aller Konfigurationsschalter

---

**Vorheriges Kapitel:** [Kapitel 46: Unkernel](./46-unkernel.md)
**Nächstes Kapitel:** [Kapitel 48: TurboFlash](./48-turboflash.md)
