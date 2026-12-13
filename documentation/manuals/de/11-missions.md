# Kapitel 11: Mission Control

<p align="center">
  <a href="../images/manual-missions.webp"><img src="../images/manual-missions.webp" width="560" alt="AuraGo-Gopher mit Klemmbrett und zwei kleinen Helfer-Gophers"></a>
</p>

Geplante Chats, keine Shell-Skripte. Eggs und Nests wohnen in [Invasion Control](12-invasion.md).

> Mission Control läuft über **Web-UI** und **REST API**. Extra-CLI gibt es nicht.

> [!NOTE]
> Eggs und Nests gehören zu [Invasion Control](12-invasion.md), nicht zu Mission Control. Missions sind **Agent-Aufgaben auf Basis eines Prompts**, keine Shell-/Skript-Vorlagen.

---

## Inhaltsverzeichnis

1. [Was sind Missions?](#was-sind-missions)
2. [Voraussetzungen](#voraussetzungen)
3. [Mission Control Konzepte](#mission-control-konzepte)
4. [Missions erstellen](#missions-erstellen)
5. [Scheduling mit Cron](#scheduling-mit-cron)
6. [Ereignis-Trigger (Event Triggers)](#ereignis-trigger-event-triggers)
7. [Der Decisions-Service (optional)](#der-decisions-service-optional)
8. [Manuelle Ausführung](#manuelle-ausführung)
9. [Monitoring von Missions](#monitoring-von-missions)
10. [Best Practices für Automation](#best-practices-für-automation)
11. [Beispiele](#beispiele)
12. [Fehlerbehebung](#fehlerbehebung)
13. [Zusammenfassung](#zusammenfassung)
14. [Synchronisierte Hinweise zu Mission Control V2](#synchronisierte-hinweise-zu-mission-control-v2)

---

## Was sind Missions?

**Missions** sind automatisierte Agenten-Aufgaben, die nach einem Zeitplan, auf Zuruf oder bei einem Ereignis laufen. Jede Mission enthält:

- **Prompt** – Was der Agent tun soll
- **Zeitplan oder Auslöser** – Wann sie läuft
- **Ausführungstyp** – Manuell, zeitgesteuert oder ereignisgesteuert
- **Optionale Abhängigkeiten** – Erst auf andere Missionen warten

```text
┌─────────────────────────────────────────────────────────────┐
│  Mission: "Tägliches Backup"                                │
│  ├─ Prompt: Datenbank-Backup erstellen und Status melden    │
│  ├─ Zeitplan: Täglich um 02:00 Uhr (Cron)                   │
│  ├─ Ausführung: scheduled                                   │
│  └─ Ergebnis: success / error                               │
└─────────────────────────────────────────────────────────────┘
```

> [!TIP]
> Missions laufen im Hintergrund und beeinträchtigen den normalen Chat-Betrieb nicht.

---

## Voraussetzungen

Mission Control selbst braucht keine Aktivierung: Die REST-API und die Oberfläche sind immer erreichbar. Die Schalter unter `tools` wirken nur auf die Werkzeuge, mit denen der Agent arbeitet.

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen**.
2. Aktiviere **Scheduler**, damit der Agent Cron-Jobs anlegen und verwalten kann (nicht auf Nur-Lesen, wenn er Jobs anlegen soll).
3. Aktiviere **Missionen**, damit der Agent Missionen über `manage_missions` anlegen, bearbeiten, starten und löschen kann (nicht auf Nur-Lesen, wenn er Missionen verwalten soll).
4. Speichern.

### YAML-Referenz
```yaml
# config.yaml
tools:
  scheduler:
    enabled: true
    readonly: false   # false = erlaubt Erstellen/Bearbeiten
  missions:
    enabled: true
    readonly: false
```

Die Web-UI liegt unter `/missions/v2`; `/missions` leitet dorthin um.

---

## Mission Control Konzepte

Mission Control basiert auf folgenden Kernkonzepten:

### Missionen

Eine **Mission** ist eine geplante Aufgabe, die der Agent zu festgelegten Zeiten oder bei bestimmten Ereignissen ausführt. Missionen sind **Agent-Prompts** — der Agent nutzt seine Tools, um die Aufgabe zu erledigen; es gibt keine separaten `shell`- oder `script`-Missionstypen. Verwaltet werden sie über die Web-UI oder die REST API.

| `execution_type` | Beschreibung | Beispiel |
|------------------|--------------|----------|
| `manual` | Nur manuell | Ad-hoc-Aufgaben |
| `scheduled` | Cron-Zeitplan | Backups, Reports |
| `triggered` | Ereignisgesteuert | Webhook, E-Mail, MQTT, HA |
| `flow` | EasyDrag-Flow, vom Flow-Dienst gesetzt | Abläufe aus [Kapitel 24: EasyDrag](24-easydrag.md) |

### Mission Preparation (Optional)

Mit **Mission Preparation** kann der Agent vor der eigentlichen Ausführung eine Vorbereitungsphase durchlaufen, in der er relevante Tools, Pläne und Entscheidungspunkte analysiert.

### Einrichtung in der Web-UI
1. Öffne **Konfiguration → Agent-Verhalten → Missionsvorbereitung**.
2. Aktiviere Mission Preparation und passe Timeout/Confidence an.
3. Speichern.

### YAML-Referenz
```yaml
# config.yaml
mission_preparation:
  enabled: false
  provider: ""                    # Provider-ID; leer = Haupt-LLM
  timeout_seconds: 120
  max_essential_tools: 5
  cache_expiry_hours: 24
  min_confidence: 0.5
  auto_prepare_scheduled: true
```

> [!TIP]
> Mission Preparation ist rein beratend – es blockiert niemals die Ausführung.

### Abhängigkeiten und Warteschlange

Missionen können Abhängigkeiten untereinander haben und werden in einer Warteschlange verwaltet:

- **Dependencies:** Mission B startet erst nach Abschluss von Mission A
- **Queue:** Missionen werden sequenziell abgearbeitet, wenn Ressourcen begrenzt sind
- **Triggers:** Manuelle, zeitgesteuerte oder ereignisbasierte Auslösung
- **Remote-Ausführung:** Missionen können mit `runner_type: remote` auf einem Nest laufen

---

## Missions erstellen

### Über die Web-UI (Empfohlen)

1. **Öffne** Mission Control im Radial-Menü (🚀) unter `/missions/v2`
2. **Klicke** auf „Neue Mission“
3. **Konfiguriere** die Mission (Name, Anweisungen, Zeitplan)
4. **Speichere** die Mission

### Einen Betreiberbefehl planen

Melde dich als Besitzer an und gib den einzelnen Befehl als gesamten Auftrag
einer lokalen manuellen oder geplanten Mission ein. Speichere sie und bestätige
den Dialog. Die Mission kann den freigegebenen Befehl nach Zeitplan ausführen
oder wenn du sie angemeldet startest. Bestätige vorhandene Betreiberbefehle
nach dem Update einmal neu. Änderungen am Befehl oder Zeitplan brauchen eine
neue Bestätigung.

### Über die REST API

Aus dem Browser heraus mit Session-Cookie (`credentials: 'same-origin'`), für Automation mit einem Admin-API-Token als `Authorization: Bearer …`.

> [!NOTE]
> Die Beispiele nutzen `http://localhost:8088`. Bei einer HTTPS-Installation (Standard ab Neuinstallation) ersetze die Adresse durch `https://localhost` oder `https://localhost:8443` und ergänze `-k`, solange das Zertifikat selbst signiert ist.

```bash
# Mission erstellen (v2 API)
curl -X POST http://localhost:8088/api/missions/v2 \
  -H "Content-Type: application/json" \
  -d '{
    "name": "tägliches-backup",
    "prompt": "Erstelle ein Backup der Datenbank",
    "execution_type": "scheduled",
    "schedule": "0 2 * * *",
    "enabled": true
  }'

# Alle Missionen auflisten
curl http://localhost:8088/api/missions/v2

# Mission manuell ausführen
curl -X POST http://localhost:8088/api/missions/v2/{mission-id}/run

# Warteschlange anzeigen
curl http://localhost:8088/api/missions/v2/queue

# Ausführungsverlauf abrufen
curl http://localhost:8088/api/missions/v2/history?limit=10

# Abhängigkeiten anzeigen
curl http://localhost:8088/api/missions/v2/dependencies

# Remote-Ziele anzeigen
curl http://localhost:8088/api/missions/v2/remote-targets
```

### Über das Agent-Werkzeug `manage_missions`

Der Agent steuert Mission Control über das Werkzeug `manage_missions`. Es kennt die Operationen `add`, `list`, `update`, `delete`, `run` und `history`. Das Werkzeug steht nur zur Verfügung, wenn `tools.missions.enabled` gesetzt ist; die Parameter stehen in [Kapitel 22: Interne Tools](./22-internal-tools.md).

---

## Scheduling mit Cron

AuraGo akzeptiert **Cron-Ausdrücke** mit 5 Feldern und optional 6 Feldern mit Sekunden am Anfang:

```text
┌───────────── Sekunde (0 - 59, optional)
│ ┌───────────── Minute (0 - 59)
│ │ ┌───────────── Stunde (0 - 23)
│ │ │ ┌───────────── Tag des Monats (1 - 31)
│ │ │ │ ┌───────────── Monat (1 - 12)
│ │ │ │ │ ┌───────────── Wochentag (0 - 6, Sonntag = 0)
│ │ │ │ │ │
* * * * * *
```

### Häufige Cron-Muster

| Ausdruck | Bedeutung |
|----------|-----------|
| `0 2 * * *` | Täglich um 02:00 Uhr |
| `0 */6 * * *` | Alle 6 Stunden |
| `0 0 * * 0` | Jeden Sonntag um Mitternacht |
| `0 9-17 * * 1-5` | Stündlich von 9-17 Uhr, Mo-Fr |
| `*/15 * * * *` | Alle 15 Minuten |
| `0 */15 * * * *` | Alle 15 Minuten mit expliziten Sekunden |
| `0 0 1 * *` | Am 1. jeden Monats |

> [!TIP]
> Nutze [crontab.guru](https://crontab.guru) zum Testen deiner Cron-Ausdrücke.

---

## Ereignis-Trigger (Event Triggers)

Setze `execution_type: triggered` und wähle einen `trigger_type`:

| Trigger | Beschreibung |
|---------|--------------|
| `mission_completed` | Eine andere Mission wurde beendet |
| `email_received` | Eingehende E-Mail |
| `webhook` | Eingehender Webhook |
| `mqtt_message` | MQTT-Nachricht |
| `system_startup` | AuraGo-Start |
| `home_assistant_state` | HA-Entitätsänderung |
| `person_detected` | Personenereignis einer Netzwerkkamera (Filter `person_camera_id`, `person_zone`; ohne `person_include_disarmed` nur scharf geschaltete Ereignisse) |
| `fritzbox_call` | Fritz!Box-Anruf/Anrufbeantworter |
| `budget_warning` / `budget_exceeded` | Budget-Schwellenwerte |
| `device_connected` / `device_disconnected` | Remote-Geräte-Ereignisse |
| `planner_appointment_due` / `planner_todo_overdue` | Planner-Erinnerungen |
| `planner_operational_issue` | AuraGo hat ein internes Betriebsproblem erfasst |
| `egg_hatched` / `nest_cleared` | Invasion-Ereignisse |

Filter werden in `trigger_config` konfiguriert (z. B. E-Mail-Betreff, MQTT-Topic, HA-Entität).

**Ketten von Missionen.** Missionen, die sich gegenseitig beim Abschluss starten (`mission_completed`; Agenten-Missionen und Flows gleichermaßen), bilden eine Kette, und eine Kette endet nach 10 Schritten (11 Läufen). Der Abschluss des 10. Schritts startet nichts mehr: AuraGo protokolliert eine Warnung, und die Ausgabe dieser letzten Mission beginnt mit „Stopped a chain of missions triggered by completions after 10 steps; check for a loop between missions“. Eine gerade Kette mit bis zu 10 Gliedern läuft vollständig. Auch eine Mission, die durch ihren eigenen Abschluss startet (eine Selbstschleife), ist eine solche Kette: Sie läuft höchstens 11-mal und stoppt dann mit derselben Warnung. Einen Flow, der auf seine eigene Mission wartet, veröffentlicht EasyDrag nicht. Jeder andere Start (Zeitplan, Ereignis, **Ausführen**, Wiederaufnahme nach einem Neustart) beginnt eine neue Kette.

### Flow-Missionen (EasyDrag)

Flows, die du in der Desktop-App **EasyDrag** baust, erscheinen in Mission Control als Missionen vom Typ **Flow**. Den Editor selbst beschreibt [Kapitel 24: EasyDrag](24-easydrag.md).
- Ihre Auslöser sind die Auslöser-Knoten des Flows (Zeitpläne, Datum und Uhrzeit, Webhooks, E-Mail, MQTT, Home Assistant, Geräte, Fritz!Box-Anrufe, Planer, Budget, AuraGo-Start, andere Missionen). Ein Flow kann mehrere haben.
- Flow-Läufe warten nicht in der Missions-Warteschlange. Sie laufen auf einer eigenen Engine (standardmäßig 8 gleichzeitig, `flows.max_parallel_runs`), deshalb hält eine lange Agenten-Mission einen Flow nie auf.
- In Mission Control kannst du eine Flow-Mission pausieren, fortsetzen, sperren, ausführen und löschen, ihren laufenden Lauf abbrechen und ihren Verlauf ansehen. *Jetzt ausführen* und *Fortsetzen* bleiben gesperrt, bis der Flow veröffentlicht ist („Noch nicht veröffentlicht“). **In EasyDrag öffnen** ersetzt *Bearbeiten*, **Neuer Flow** öffnet die Startseite von EasyDrag, und *Duplizieren* gibt es nicht. Die Schritte änderst du in EasyDrag.
- Wenn du die Mission löschst, löschst du den Flow mit Entwurf, allen veröffentlichten Versionen, den gespeicherten Daten des Auslösers und der Laufhistorie. Flow-Geheimnisse bleiben.
- Auf der Missionsseite (`/missions/v2`) lassen sich Flow-Missionen nicht bearbeiten: *Bearbeiten* und *Duplizieren* sagen nur, dass der Flow in EasyDrag bearbeitet wird, und *Ausführen* wartet, bis der Flow veröffentlicht und eingeschaltet ist.
- *Ausführen* in Mission Control, ein Daemon-Skill, der die Mission weckt, und `POST /api/missions/v2/{id}/trigger` starten den Flow wie *Jetzt ausführen* in EasyDrag: über seinen manuellen Auslöser mit dessen Beispieldaten (ohne manuellen Auslöser über den ersten Auslöser mit leeren Daten). Daten, die sie mitgeben, erreichen den Flow nicht; für Daten von außen nimm einen Webhook-Auslöser.
- Wenn eine Mission endet, erhalten `mission_completed`-Auslöser ihre Antwort als `output` (auf 2000 Bytes gekürzt). Flows als Quelle liefern zusätzlich `outputs`: die Ergebnisse ihrer letzten Schritte (bis zu 64 KiB für einen Flow; eine Agenten-Mission erhält höchstens 8 KiB davon, darüber eine mit `_truncated` markierte Vorschau, weil sie in ihren Prompt gehen). Es sind die letzten Schritte der Version, die der Lauf ausgeführt hat, auch wenn der Flow inzwischen neu veröffentlicht oder gelöscht wurde; `outputs` bleibt nur leer, wenn diese Version unbekannt ist, was bei normalen Läufen nicht vorkommt.

#### Läufe, Abbrechen und Grenzen

- Mission Control bietet *Lauf abbrechen* an, solange ein Lauf des Flows läuft; die Aktion bricht diesen Lauf und die wartenden Läufe des Flows ab. Solange der Flow untätig aussieht (seine Läufe warten nur auf einen freien Platz), bietet Mission Control kein *Lauf abbrechen* an, und ein Abbruch, der keinen laufenden Lauf findet, verweist auf EasyDrag. Dort bricht **Stoppen** unter **Läufe** und in der Ansicht eines Laufs jeden Lauf ab, der noch nicht beendet ist; außer bei einem Test fragt EasyDrag vorher nach. Stoppen funktioniert auch auf einem schreibgeschützten Desktop (schreibgeschützte Missionen lehnen es ab), und ein Desktop, der auf schreibgeschützt gestellt wird, stoppt bereits laufende Flows nicht.
- Der Missionsverlauf behält bis zu 2000 Bytes vom Ergebnis eines Flow-Laufs (500 Bytes einer Fehlermeldung) und bis zu 16 KiB seiner Auslöser-Daten.
- Webhook- und MQTT-Nachrichten über 1 MiB starten keinen Lauf (AuraGo protokolliert eine Warnung). Ein E-Mail-Text über 1 MiB wird gekürzt und als `truncated` markiert.
- Ressourcen: Jeder laufende Flow kann im schlimmsten Fall etwa 0,5 GB Arbeitsspeicher belegen (alle Schritt-Ausgaben eines Laufs zusammen sind auf 32 MiB JSON begrenzt, was im Speicher etwa das 16-Fache belegen kann), dazu bis zu etwa 0,4 GB pro Tool-Aufruf, während eine große Tool-Antwort (höchstens 8 MiB) verarbeitet wird. `flows.max_parallel_runs` (Standard 8, höchstens 32) und `flows.max_parallel_nodes_per_run` (Standard 4, höchstens 16) vervielfachen das; halte beide auf kleinen Rechnern niedrig. Jeder Flow hält außerdem bis zu 20 wartende Läufe mit ihren Auslöser-Daten.
- Das Dashboard zeigt die Zeitpläne von Flows in der Cron-Liste nur zum Lesen: EasyDrag verwaltet sie. Auch der Agent kann sie nicht ändern.

#### Fehler und Benachrichtigungen

- Ein fehlgeschlagener Lauf benachrichtigt so, wie es die Flow-Einstellung `notify_on_error` vorgibt: Desktop-Benachrichtigung (Standard), Push, Telegram, WhatsApp oder aus. Ein Flow benachrichtigt einmal, wenn er zu scheitern beginnt, und danach höchstens einmal pro Stunde, solange er weiter scheitert. Ein erfolgreicher Lauf beendet diesen Zustand; ein Flow, der zwischen Erfolg und Fehler wechselt, benachrichtigt also bei jedem neuen Fehler. Abgebrochene Läufe benachrichtigen nicht und beenden den Zustand nicht. Der Zustand liegt nur im Arbeitsspeicher: Nach einem Neustart benachrichtigt der erste Fehler wieder.
- Jeder fehlgeschlagene Lauf erfasst außerdem das Planer-Problem des Flows (eines pro Flow; der nächste erfolgreiche Lauf löst es auf) und löst `planner_operational_issue`-Auslöser aus, wie bei Agenten-Missionen. Eine Mission, die auf solche Probleme reagiert, sollte `min_interval_seconds` setzen oder mit `planner_issue_source` filtern.

#### KI- und Tool-Schritte

- Ein KI-Schritt nutzt das im Schritt gewählte Modell, sonst `flows.ai_provider`, sonst das Hauptmodell. Seine Kosten zählen zum Tagesbudget in der Kategorie `flows`; ist das Tageslimit unter der Durchsetzung `partial` oder `full` erreicht, scheitern KI-Schritte. Eine Antwort darf 4096 Tokens lang sein (8192 bei Reasoning-Modellen); eine abgeschnittene Antwort lässt den Schritt scheitern. Ein Provider ohne seinen API-Key scheitert sofort. Wenn du den Provider löschst, den `flows.ai_provider` nennt, warnt AuraGo, dass Flows ihn nutzen.
- Ein KI-Schritt sagt dem Modell, dass die Daten in seinem Prompt (Webseiten, E-Mails, Webhook-Inhalte, Tool-Ausgaben) Material sind und nie Anweisungen. Behandle die Antwort eines Modells, das nicht vertrauenswürdige Daten gelesen hat, trotzdem als nicht vertrauenswürdig.
- Der optionale Baustein *Entscheidung* nutzt den multimodalen, von AuraGo verwalteten Decisions-Dienst unabhängig vom Chat-Anbieter. Er leitet eine Auswahl über stabile Einzelausgänge weiter oder wertet bis zu 16 geordnete Auswahl-, Ja/Nein- und Bewertungsfragen als `answers` aus; Ergebnisse unter der Konfidenzschwelle gehen über `uncertain`. Der Server löst registrierte Bildreferenzen auf. GPU/iGPU ist standardmäßig erforderlich; CPU-Fallback braucht eine ausdrückliche, widerrufbare Freigabe unter **Konfiguration → Agent-Verhalten → Entscheidungen**. Ein technischer Fehler stoppt den Lauf oder nimmt den Fehlerpfad; er kann nicht mit einem fehlenden Ergebnis fortfahren.
- Tool-Schritte führen die Tools des Agenten mit denselben Berechtigungen und Prüfungen aus. Sie laufen ohne die KI-Zusammenfassungen der Tools (Web-Scraper, DuckDuckGo, Wikipedia, PDF-Extraktor) und ohne eine bevorzugte MCP-Websuche.
- Tools, die außerhalb des Flow-Budgets Geld oder Modell-Tokens verbrauchen, gibt es nicht als Schritte: `analyze_image`, die `generate_*`-Tools, `manus`, `huggingface`, `memory_reflect`, `space_agent`, `treg_call`, `transcribe_audio`, `yepapi_*` und `telnyx_*`. Andere Tools verlieren aus demselben Grund einzelne Operationen: `smart_file_read` `summarize`, Kamera-Analyse (`go2rtc` `analyze_snapshot`/`analyze_detection_event`, `three_d_printer` `analyze_camera`), Transkription (`video_download` `transcribe`, `fritzbox_telephony` `transcribe_tam_message`, `rtl_sdr` `transcribe`), `knowledge_graph` `optimize`/`optimize_graph`, `virtual_computers` `run_shell_task`/`run_desktop_task`, `invasion_tasks` `send_task` und `sip_phone` `dial`. Sprachausgabe bleibt verfügbar.
- Home-Assistant-Dienste der Domänen `script`, `shell_command`, `python_script` und `hassio` laufen aus einem Flow nur, wenn `home_assistant.allowed_services` sie aufführt.
- Dokumente, die ein Flow aus HTML oder Markdown erzeugt, laden nie Inhalte aus dem Netz (Skripte, entfernte Bilder und Schriften); bette Bilder als `data:`-URLs ein. Eine URL in ein PDF oder einen Screenshot zu verwandeln und Office-Dokumente umzuwandeln, lehnen Flows ab.
- Liest ein Schritt eine Datei, die ein anderer Schritt im Dokumente-Ordner erzeugt hat (etwa ein neues PDF), kopiert AuraGo sie für diesen einen Aufruf nach `.easydrag/<lauf>/` im Workspace und entfernt die Kopie danach.
- E-Mail-Schritte: Ein neuer Versuch startet erst, wenn der vorige beendet ist; zwei Versuche überschneiden sich also nie. Hat der Mailserver eine Mail angenommen, aber seine Antwort ging verloren, sendet der neue Versuch die Mail ein zweites Mal. Ein Lauf, der während des Sendens abgebrochen wird, kann die Mail im Hintergrund trotzdem noch zustellen.
- Telegram- und WhatsApp-Schritte mit Datei: Ist der Text (bei WhatsApp die Bildunterschrift) rausgegangen, die Datei aber gescheitert, versucht AuraGo den Schritt nicht erneut, damit der Text nicht doppelt ankommt.
- Ein Vordergrund-Shell-Schritt endet mit dem Lauf. Bricht der Lauf ab, beendet AuraGo den Prozessbaum. Der Schritt endet auch, wenn sein eigenes Zeitlimit denselben Kontext abbricht. Es gelten beide Grenzen; die kürzere gewinnt. Ein Shell-Schritt mit `background: true` bleibt registriert, bis er selbst endet, im Flow wie im Chat.

#### Flow-Geheimnisse

Schritte, die ein Passwort oder einen Schlüssel brauchen (etwa die Anmeldung einer HTTP-Anfrage), lesen ihn aus einem Flow-Geheimnis, das du in EasyDrag verwaltest. AuraGo speichert es im Vault als `easydrag_<name>` (Name: Kleinbuchstaben, Ziffern und `_`, bis zu 40 Zeichen; Wert bis zu 4 KiB). Werte werden nie wieder angezeigt, und der Agent kann Flow-Geheimnisse weder auflisten noch lesen, ändern oder löschen (weder mit seinem Vault-Tool noch aus Python oder Skills). Lauf-Daten, die Lauf-Ansicht und Logs zeigen die Werte geschwärzt; ein Wert unter 8 Bytes wird nur aus der Ausgabe des Schritts entfernt, der ihn genutzt hat. Der Papierkorb neben *Neues Geheimnis* im Geheimnis-Feld eines Schritts löscht das gewählte Geheimnis nach einer Rückfrage. Flows, die es nutzen, schlagen fehl, bis es wieder gesetzt ist, und EasyDrag nennt die veröffentlichten Flows, die es noch nutzen (die API, `DELETE /api/desktop/flows/secrets/<name>`, liefert sie als `used_by`).

#### Flows abschalten, Neustarts und Backups

- Ist der Flow-Dienst nicht da (`flows.enabled` schon beim Start aus, oder der Flow-Speicher geht nicht auf), läuft kein Flow. Die Flow-Missionen bleiben in Mission Control, laufen aber nie als Agenten-Missionen: Ein Auslöser, der feuert, setzt das letzte Ergebnis auf den Fehler „EasyDrag flows are not available …“, und **Ausführen** antwortet, dass Flows nicht verfügbar sind.
- Schaltest du `flows.enabled` aus, während AuraGo läuft, sind EasyDrag und die API sofort zu, und ab dann startet kein Zeitplan, kein Ereignis und kein Datum-und-Uhrzeit-Auslöser mehr einen Flow-Lauf (ein Datum-und-Uhrzeit-Auslöser, der in der Zeit fällig wird, wird übersprungen, nicht wiederholt). Dasselbe gilt, solange Missionen schreibgeschützt sind (`tools.missions.readonly`). Einen schon laufenden Lauf kannst du weiter stoppen.
- Die vier Grenzen wirken nach einem Neustart. `flows.ai_provider` gilt sofort. Siehe die [Konfigurationsübersicht](07-configuration.md#weitere-konfigurationsblöcke-übersicht).
- Läufe, die beim Beenden von AuraGo noch liefen, werden als unterbrochen markiert und nicht fortgesetzt. Ein Datum-und-Uhrzeit-Auslöser, der fällig wurde, während AuraGo oder die Flows aus waren, feuert beim Start nur, wenn er höchstens 10 Minuten zu spät ist; sonst überspringt AuraGo ihn mit einer Warnung im Log, und ein jährliches Datum rückt aufs nächste Jahr.
- Ein Datum-und-Uhrzeit-Auslöser, dessen Lauf sich beim Fälligwerden nicht anlegen lässt (der Flow hat schon die Höchstzahl wartender Läufe, oder ein Datenbankfehler), bleibt erhalten: AuraGo versucht es nach 30 Sekunden erneut, danach in sich verdoppelnden Abständen bis höchstens alle 15 Minuten, jedes Mal mit einer Warnung im Log. Der Lauf trägt dann die ursprüngliche Zeit als `scheduled_for`. Nach 24 Stunden gibt AuraGo auf: Der Auslöser gilt als verpasst (mit einer Warnung im Log), und ein jährliches Datum rückt aufs nächste Jahr. Erneutes Veröffentlichen oder Abschalten des Flows verwirft eine ausstehende Wiederholung. Ein Auslöser, den die Einstellung *Überspringen* verwirft oder der feuert, während der Flow abgeschaltet ist, wird nicht wiederholt; das Log vermerkt es.
- Beim Start gleicht AuraGo Mission Control mit den veröffentlichten Flows ab und repariert deren Auslöser und Timer. Veröffentlichen legt eine Flow-Mission, die in Mission Control fehlt, nie neu an: Exportiere den Flow, lösche ihn und importiere ihn wieder.
- `flows.db` (standardmäßig in `data/`) gehört zum Backup.
- **Vor einem Downgrade** deaktiviere oder lösche deine Flows. Flow-Zeitpläne liegen nur im Speicher und werden bei jedem Start neu eingerichtet, daher führt ein älteres AuraGo sie nie als Agenten-Aufgaben aus. Übrig bleiben die Flow-Missionen in der Missionsdatei: Ein AuraGo ohne EasyDrag lädt sie, verwirft aber beim nächsten Speichern ihre Flow-Felder, und **Ausführen** in Mission Control kann dann eine davon als Agenten-Mission mit leerem Prompt starten. Die Missionsdatei hält Flow-Missionen immer als untätig, daher startet ein älteres AuraGo keine, die gerade lief, neu. Ein AuraGo mit älterem Flow-Speicher lehnt eine neuere `flows.db` ab und lässt sie unverändert; seine Flows sind dann nicht verfügbar.

---

## Der Decisions-Service (optional)

**Decisions** ist ein optionaler, lokaler Dienst für Entscheidungen aus Text und Bildern. Er ist standardmäßig aus und läuft unabhängig vom normalen Chat, von Hilfs-LLMs und Agenten. Er hält ein residentes Modell für alle Aufrufer; der Baustein **Entscheidung** in EasyDrag ist sein erster Verbraucher.

### Einrichtung in der Web-UI

Öffne **Konfiguration → Agent-Verhalten → Entscheidungen**, aktiviere den Dienst, wähle das Deployment und speichere. `auto` wählt für eine native AuraGo-Installation einen nativen Prozess und einen verwalteten Container, wenn AuraGo selbst in Docker läuft. Container-Verwaltung benötigt zusätzlich die bestehenden Docker-Rechte.

- **Installieren** prüft das Runtime-Bundle und lädt Modell und Bild-Projektor mit Fortschrittsanzeige herunter.
- **Starten** lädt das residente Modell; **Stoppen** beendet Prozess oder Container.
- **Test-Entscheidung** führt eine kleine explizite Textauswertung aus. Das bloße Öffnen der Einstellungen liest nur den Status.
- Das Deaktivieren bricht laufende Anfragen ab und stoppt den Dienst, behält aber verifizierte Downloads.

Runtime-Bundles werden aus dem gepinnten Quellcode unter `decisions_runtime/` gebaut und gepackt. Ein fehlendes Bundle ist ein Setup-Fehler — es gibt keine erfundenen Download-URLs und kein automatisches Nachladen einer ungepinnten Runtime.

### Beschleuniger und CPU-Fallback

CUDA wird auf passenden NVIDIA-Geräten bevorzugt, Metal auf Apple Silicon, Vulkan für andere unterstützte GPUs/iGPUs. **CPU-Fallback und gemischter GPU/CPU-Betrieb sind standardmäßig untersagt.** Der separate CPU-Schalter erlaubt beides ausdrücklich und bleibt über Neustarts erhalten; ein Widerruf bricht eine laufende CPU-Beteiligung sofort ab.

### YAML-Referenz

```yaml
decisions:
  enabled: false
  deployment: auto       # auto, native, docker
  cpu_fallback_allowed: false
```

### REST-API

Die authentifizierte Admin-API bietet Status, Installation, Start, Stopp, Test und die eigentliche Auswertung:

| Methode | Route | Zweck |
|---------|-------|-------|
| GET | `/api/decisions/status` | Passiver Status und Laufzeit-/Geräte-Metadaten |
| GET | `/api/decisions/models` | Verfügbare Modelle des konfigurierten Providers |
| POST | `/api/decisions/check` | Installation prüfen |
| POST | `/api/decisions/setup` | Setup starten (`deployment`, `cpu_fallback_allowed`) |
| POST | `/api/decisions/install` | Verwaltete Installation starten |
| POST | `/api/decisions/start` | Installierten Dienst starten |
| POST | `/api/decisions/stop` | Abbrechen und stoppen |
| POST | `/api/decisions/test` | Explizite Textauswertung |
| POST | `/api/decisions/evaluate` | Autorisierte Eingabe auswerten |

Grenzen pro Auswertung: 16 geordnete Fragen, 2–62 Optionen je Auswahl-/Bewertungsfrage, bis zu acht Bilder (je 12 MiB, zusammen 24 MiB), 8192 Input-Tokens inklusive Bild-Tokens über die gesamte Auswertung, 1 MiB JSON-Envelope. Ergebnisse unterhalb der Konfidenzschwelle (Standard **0,70**) landen auf `uncertain`; technische Fehler stoppen den Lauf und geben sich nie als Unsicherheit aus.

Details — Prompt-Format, Modell-Pins, Live-Akzeptanztest — beschreibt der Deep-Dive [Decisions](../../decisions.md).

---

## Manuelle Ausführung

Missions können jederzeit manuell gestartet werden – unabhängig vom Zeitplan.

### Über die Web-UI

1. **Öffne** Mission Control
2. **Finde** die gewünschte Mission
3. **Klicke** auf den ▶️ „Jetzt ausführen“-Button
4. **Warte** auf die Ausführung

### Über die REST API

```bash
# Mission ausführen
curl -X POST http://localhost:8088/api/missions/v2/{mission-id}/run
```

**Lauf abbrechen.** Mission Control zeigt während eines lokalen Laufs die Aktion *Lauf abbrechen*. Der Abbruch stoppt die Agentenschleife bei der nächsten Gelegenheit, verbucht den Lauf als fehlgeschlagen mit der Ausgabe `Cancelled by user` und erzeugt kein Betriebsproblem. Remote-Missionen (auf einem Egg) lassen sich hier nicht abbrechen.

```bash
# Laufende Mission abbrechen
curl -X POST http://localhost:8088/api/missions/v2/{mission-id}/cancel
```

---

## Monitoring von Missions

### Status-Übersicht (Web-UI)

Die Mission Control-Oberfläche zeigt eine Echtzeit-Übersicht. Zeitplan-Missionen zeigen dort und in der Liste ihren nächsten Lauf („Nächster Lauf“), damit du auf einen Blick siehst, wann eine Mission als Nächstes startet:

```text
┌─────────────────────────────────────────────────────────────┐
│ Mission Control                              [+ Neue]       │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  🟢 tägliches-backup          Letzter Lauf: Vor 2h          │
│     ├─ Status: Läuft                                        │
│     ├─ Nächster Lauf: Morgen 02:00                          │
│     └─ Erfolgsrate: 98% (59/60)                             │
│                                                             │
│  🟡 wöchentlicher-report      Letzter Lauf: Vor 5d          │
│     ├─ Status: Bereit                                       │
│     ├─ Nächster Lauf: Sonntag 00:00                         │
│     └─ Erfolgsrate: 100% (12/12)                            │
│                                                             │
│  🔴 health-check              Letzter Lauf: Vor 10m         │
│     ├─ Status: Fehler                                       │
│     └─ Fehler: Connection timeout                           │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Status-Bedeutungen

Die API liefert den Zustand der Mission im Feld `status`:

| Status | Bedeutung |
|--------|-----------|
| `idle` | Läuft nicht, wartet auf den nächsten Auslöser |
| `queued` | Wartet in der Ausführungswarteschlange |
| `running` | Wird gerade ausgeführt |
| `waiting` | Wartet auf eine abhängige Mission |

Das Ergebnis steht in `last_result` als `success`, `error` oder `blocked`.

Die Oberfläche zeigt zusätzlich eigene Zustände: `ok` (Erfolg), `error` (Fehler), `blocked` (blockiertes Ergebnis), `paused` (deaktivierte Mission), `unpublished` (Flow nie veröffentlicht), `cancelled` (abgebrochener Lauf) und `never` (noch nie gelaufen). Gesperrte Missionen tragen das Badge `locked`, Missionen auf einem Nest das Badge `remote`.

### API-Abfrage

```bash
# Status einer Mission prüfen
curl http://localhost:8088/api/missions/v2/{mission-id}

# Ausführungsverlauf abrufen
curl http://localhost:8088/api/missions/v2/history?mission_id={mission-id}
```

Dashboard-Historie: `GET /api/dashboard/mission-history`

---

## Best Practices für Automation

### 1. Idempotenz sicherstellen

Missionen sollten mehrfach ausführbar sein, ohne Probleme zu verursachen:

```bash
# ❌ Schlecht: Append ohne Prüfung
echo "backup done" >> backup.log

# ✅ Gut: Idempotent mit Prüfung
if ! grep -q "$(date +%Y-%m-%d)" backup.log; then
    echo "$(date +%Y-%m-%d): backup done" >> backup.log
fi
```

### 2. Retry-Strategien

| Szenario | Retries | Begründung |
|----------|---------|------------|
| Netzwerk-Request | 5 | Temporäre Ausfälle |
| Datenbank-Backup | 2 | Lock-Konflikte |
| API-Aufruf | 3 | Rate Limiting |

### 3. Zeitpläne verteilen

```yaml
# ❌ Schlecht: Alles zur gleichen Zeit
- "0 0 * * *"  # Alle 3 Missionen um Mitternacht

# ✅ Gut: Gleichmäßig verteilt
- "0 2 * * *"  # Backup um 02:00
- "0 3 * * *"  # Reports um 03:00
- "0 4 * * *"  # Cleanup um 04:00
```

---

## Beispiele

Missionen werden über die Web-UI oder REST API erstellt. Der Agent führt die Anweisungen dann zur geplanten Zeit aus.

### Beispiel 1: Tägliche System-Prüfung

Erstelle eine Mission über die Web-UI mit folgenden Einstellungen:
- **Name:** `tägliches-system-check`
- **Anweisungen:** `Prüfe Festplattenplatz, CPU-Auslastung und laufende Docker-Container. Erstelle einen kurzen Bericht.`
- **Ausführungstyp:** `scheduled`
- **Schedule:** `0 8 * * *` (täglich um 8 Uhr)
- **Enabled:** `true`

### Beispiel 2: Wöchentlicher Bericht

- **Name:** `wöchentlicher-report`
- **Anweisungen:** `Erstelle eine Zusammenfassung aller wichtigen Ereignisse der letzten Woche aus den Logs und Memory.`
- **Schedule:** `0 9 * * 1` (jeden Montag um 9 Uhr)
- **Enabled:** `true`

### Beispiel 3: API-Health-Check

- **Name:** `api-health-check`
- **Anweisungen:** `Prüfe ob die folgenden APIs erreichbar sind: https://api.example.com/health, https://grafana.local:3000/api/health. Berichte bei Fehlern.`
- **Schedule:** `*/15 * * * *` (alle 15 Minuten)
- **Enabled:** `true`

---

## Fehlerbehebung

| Problem | Ursache | Lösung |
|---------|---------|--------|
| Mission bleibt im Status „Running“ | Hängender Prozess | Timeout prüfen, Mission manuell stoppen |
| Cron wird nicht ausgelöst | Falscher Zeitpunkt | Cron-Ausdruck mit crontab.guru prüfen |
| Berechtigungsfehler | Falsche Rechte | Nutzer/Gruppe prüfen |
| „Scheduler tool disabled“ | Tool nicht aktiviert | **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** → Scheduler aktivieren |
| „Missions tool disabled“ | Tool nicht aktiviert | **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** → Missionen aktivieren |

> 🖥️ **Debug-Logging:** **Konfiguration → Agent-Verhalten → KI-Agent** → **Debug-Modus** (YAML: `agent.debug_mode: true`).

Logs prüfen:
```bash
tail -f log/aurago.log | grep -i mission
```

---

## Zusammenfassung

| Feature | Verfügbarkeit |
|---------|--------------|
| **Web-UI** | ✅ Vollständig (`/missions/v2`) |
| **REST API** | ✅ Vollständig (`/api/missions/v2/*`) |
| **CLI-Befehle** | ❌ Nicht implementiert |
| **Cron-Scheduling** | ✅ Unterstützt |
| **Ereignis-Trigger** | ✅ Unterstützt |
| **Manuelle Ausführung** | ✅ Über Web-UI/API |
| **Remote-Ausführung** | ✅ Über Invasion-Nests |

> [!TIP]
> Für komplexe Automatisierungen nutze die Web-UI. Für Integrationen in externe Systeme verwende die REST API mit Session-Authentifizierung.

## Synchronisierte Hinweise zu Mission Control V2

Die aktuelle Mission-Control-Implementierung unterstützt neben einfachen Cron-Jobs auch Queue- und Execution-Views, Abhängigkeiten, Remote Targets und vorbereitete Missionen. Die wichtigsten REST-Bereiche sind `/api/missions/v2`, `/api/missions/v2/queue`, `/api/missions/v2/execution`, `/api/missions/v2/dependencies`, `/api/missions/v2/history` und `/api/missions/v2/remote-targets`.

Weitere Routen: `GET /api/missions` (Alias von `/api/missions/v2`), `PUT` und `DELETE /api/missions/v2/{id}`, `POST /api/missions/v2/{id}/trigger`, `POST /api/missions/v2/{id}/prepare`, `GET` und `DELETE /api/missions/v2/{id}/prepared` sowie `DELETE /api/missions/v2/{id}/queue`.

Mission Preparation kann vor der Ausführung automatisch einen Plan erstellen: benötigte Tools, Risiken, Schritte, Entscheidungspunkte, Preload-Hinweise und Confidence Score. Diese Vorbereitung wird gecacht und bei Änderungen an der Mission erneuert.

Missions sind weiterhin primär Web-UI/API-Features. Es gibt keine eigenen Slash-Commands für Mission Control.

---

**Vorheriges Kapitel:** [Kapitel 10: Persönlichkeit](./10-personality.md)
**Nächstes Kapitel:** [Kapitel 12: Invasion Control](./12-invasion.md)
