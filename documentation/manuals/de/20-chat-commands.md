# Kapitel 20: Chat-Commands

<p align="center">
  <a href="../images/manual-chat.webp"><img src="../images/manual-chat.webp" width="400" alt="AuraGo-Gopher am Chat-Rechner"></a>
</p>

Slash-Commands beginnen mit `/`. Abkürzungen, keine zweite API.

> Stand: 12. Dezember 2026

---

## Inhaltsverzeichnis

1. [Übersicht aller Commands](#übersicht-aller-commands)
2. [Detaillierte Beschreibungen](#detaillierte-beschreibungen)
3. [Programmatische Verwendung](#programmatische-verwendung)
4. [Troubleshooting](#troubleshooting)
5. [Weiterführende Links](#weiterführende-links)

---

## Übersicht aller Commands

| Command | Beschreibung | Verfügbarkeit |
|---------|--------------|---------------|
| `/help` | Zeigt alle verfügbaren Befehle mit Kurzbeschreibung | Immer |
| `/reset` | Löscht den Chat-Verlauf und das Kurzzeitgedächtnis | Immer |
| `/stop` | Unterbricht die aktuelle Aktion des Agenten | Immer |
| `/restart` | Startet den AuraGo-Server neu | Operator |
| `/debug [on/off]` | Aktiviert/Deaktiviert den Debug-Modus | Operator |
| `/personality [name]` | Listet Persönlichkeiten auf oder wechselt sie | Operator |
| `/budget [en]` | Zeigt den aktuellen Budget-Status | Wenn Budget-Tracking aktiv |
| `/sudopwd <passwort>` | Speichert oder löscht (`--clear`) das sudo-Passwort im Vault | Operator |
| `/voice [on/off]` | Schaltet Sprachausgabe (TTS) ein/aus | Operator |
| `/warnings` | Zeigt aktive System-Warnungen an | Immer |
| `/addssh` | Registriert einen neuen SSH-Server | Operator |
| `/credits` | Zeigt OpenRouter Credits und Verbrauch | Nur bei OpenRouter |

**Operator**-Befehle ändern Host- oder Prozesszustand. Sie werden in der Web-Konsole, im Desktop-Chat, in privaten Telegram-Chats, in **WhatsApp-Owner-Chats** (eigene DMs und der Self-Chat) und in Discord-DMs angenommen; Telegram-Gruppen, Discord-Serverkanäle und der geteilte Rocket.Chat-Raum lehnen sie ab (Rocket.Chat nimmt sie mit `rocketchat.allow_operator_commands: true` an).

---

## Detaillierte Beschreibungen

### `/help`
Zeigt eine Liste aller registrierten Commands mit ihren Kurzbeschreibungen an.

**Beispiel:**
```text
/help
```

**Ausgabe:**
```text
📜 **Verfügbare Befehle:**

• /reset: Löscht den aktuellen Chat-Verlauf (Short-Term Memory).
• /stop: Unterbricht die aktuelle Aktion des Agenten.
• /help: Zeigt diese Hilfe an.
...
```

---

### `/reset`
Löscht den aktuellen Chat-Verlauf und das Kurzzeitgedächtnis (Short-Term Memory). Dies ist nützlich, um einen "frischen Start" zu machen, ohne die Langzeitspeicher oder andere Daten zu beeinflussen.

> **Session-Umfang:** In Multi-Session-Chats löscht `/reset` nur das STM der aktiven Session. Der globale History-Manager wird nur bei Session `default` geleert.
>
> **Auto-Learning:** Bei `agent.auto_learning.enabled: true` startet `/reset` eine leichte Session-Retrospektive (`RunSessionRetro`).

**Beispiel:**
```text
/reset
```

**Ausgabe:**
```text
🧹 Chat-Verlauf und Kurzzeitgedächtnis wurden gelöscht.
```

> [!NOTE]
> Das Langzeitgedächtnis (LTM) und der Knowledge Graph bleiben erhalten.

---

### `/stop`
Unterbricht die aktuell laufende Aktion des Agenten. Dies ist hilfreich, wenn der Agent in eine Endlosschleife gerät oder eine unerwünschte Aktion ausführt.

**Beispiel:**
```text
/stop
```

**Ausgabe:**
```text
🛑 AuraGo wurde angewiesen, die aktuelle Aktion zu unterbrechen.
```

---

### `/restart`
Startet den AuraGo-Server neu. Dies kann nützlich sein, nachdem Änderungen an der Konfiguration vorgenommen wurden, die einen Neustart erfordern.

**Beispiel:**
```text
/restart
```

**Ausgabe:**
```text
🔄 AuraGo wird neu gestartet...
```

> [!NOTE]
> Der Neustart erfolgt asynchron nach einer kurzen Verzögerung von 1 Sekunde.

---

### `/debug [on|off]`
Aktiviert oder deaktiviert den Debug-Modus des Agenten. Im Debug-Modus werden detailliertere Fehlermeldungen im System-Prompt aktiviert.

**Syntax:**
```text
/debug [on|off|1|0|true|false]
```

**Beispiele:**
```text
/debug on      # Debug-Modus aktivieren
/debug off     # Debug-Modus deaktivieren
/debug         # Toggle (umschalten)
```

**Ausgabe (aktiviert):**
```text
🔍 **Agent Debug-Modus aktiviert.** Der Agent meldet Fehler jetzt mit detaillierten Informationen.
```

**Ausgabe (deaktiviert):**
```text
🔇 **Agent Debug-Modus deaktiviert.** Der Agent verhält sich normal.
```

---

### `/personality [name]`
Listet alle verfügbaren Persönlichkeiten auf oder wechselt zu einer spezifischen Persönlichkeit.

**Syntax:**
```text
/personality [name]
```

**Beispiele:**
```text
/personality                       # Listet alle Persönlichkeiten
/personality friend                # Wechselt zur Freund-Persönlichkeit
/personality professional          # Wechselt zur Profi-Persönlichkeit
/personality neutral               # Wechselt zur neutralen Persönlichkeit
```

**Ausgabe (Listen):**
```text
🎭 **Verfügbare Persönlichkeiten:**

• neutral
• friend ✅ (aktiv)
• professional
• punk
• terminator
• thinker
• mcp
• secretary
• servant
• psycho
• evil
• mistress

Nutze `/personality <name>` zum Umstellen.
```

**Ausgabe (Wechseln):**
```text
🎭 Persönlichkeit auf **friend** umgestellt. Die Änderung ist permanent.
```

> [!NOTE]
> Persönlichkeiten werden als Markdown-Dateien im `prompts/personalities/` Verzeichnis gespeichert.

---

### `/budget [en]`
Zeigt den aktuellen Budget-Status an, einschließlich der Tageskosten, des Limits und der verwendeten Modelle.

**Syntax:**
```text
/budget [en|english]
```

**Parameter:**
- `en` (optional) – Zeigt die Ausgabe auf Englisch an

**Beispiele:**
```text
/budget        # Deutsch
/budget en     # Englisch
```

**Ausgabe:**
```text
💰 **Budget Status (2026-03-28)**

Heutige Kosten: $0.42 / $5.00 (8.4%)
Verwendete Modelle:
  • google/gemini-2.0-flash-001: $0.32
  • anthropic/claude-3.5-sonnet: $0.10
```

> [!NOTE]
> Budget-Tracking muss in der Konfiguration aktiviert sein (`budget.enabled: true`).

---

### `/voice [on|off]`
Schaltet die Sprachausgabe (TTS) ein oder aus. Wenn kein Argument angegeben wird, wird der aktuelle Zustand umgeschaltet.

**Syntax:**
```text
/voice [on|off|1|0|true|false]
```

**Beispiele:**
```text
/voice on      # Sprachausgabe aktivieren
/voice off     # Sprachausgabe deaktivieren
/voice         # Umschalten
```

---

### `/warnings`
Zeigt alle aktiven System-Warnungen aus dem Warnungs-Registry mit Schweregrad (critical/warning/info) an.

**Beispiel:**
```text
/warnings
```

---

### `/sudopwd <passwort>`
Speichert das sudo-Passwort sicher im Vault für das `execute_sudo` Tool. Das Passwort wird AES-256-GCM verschlüsselt gespeichert.

**Syntax:**
```text
/sudopwd <passwort>
/sudopwd --clear
```

**Parameter:**
- `passwort` – Das sudo-Passwort
- `--clear` – Löscht das gespeicherte Passwort

**Beispiele:**
```text
/sudopwd meinSicheresPasswort123
/sudopwd --clear
```

**Ausgabe:**
```text
✅ Sudo-Passwort erfolgreich im Vault gespeichert.
⚠️ Hinweis: `agent.sudo_enabled` ist noch deaktiviert. Aktiviere es in der Config.
```

> 🔒 **Sicherheit:** Das Passwort wird niemals im Klartext gespeichert oder protokolliert.

---

### `/addssh`
Registriert einen neuen SSH-Server im Inventar und speichert die Zugangsdaten sicher im Vault.

**Syntax:**
```text
/addssh host=NAME user=USER [ip=IP] [pass=PASS|keypath=PATH] [port=22] [tags=tag1,tag2]
```

**Parameter:**
| Parameter | Erforderlich | Beschreibung |
|-----------|--------------|--------------|
| `host` | Ja | Hostname des Servers |
| `user` | Ja | SSH-Benutzername |
| `ip` | Nein | IP-Adresse (falls von hostname abweichend) |
| `pass` | Bedingt | Passwort (entweder pass oder keypath) |
| `keypath` | Bedingt | Pfad zum SSH-Schlüssel |
| `port` | Nein | SSH-Port (Standard: 22) |
| `tags` | Nein | Komma-getrennte Tags |

**Beispiele:**
```text
/addssh host=server1 user=root pass=geheim
/addssh host=server2 user=admin keypath=/home/user/.ssh/id_rsa port=2222 tags=produktion,web
```

**Ausgabe:**
```text
✅ Server server1 erfolgreich registriert mit ID: abc-123-def
```

---

### `/credits`
Zeigt den aktuellen OpenRouter-Kontostand und den Verbrauch an. Nur verfügbar, wenn OpenRouter als LLM-Provider konfiguriert ist.

**Beispiel:**
```text
/credits
```

**Ausgabe:**
```text
💳 **OpenRouter Credits**

Kontostand: $25.43
Genutzter Betrag heute: $0.42
Verbleibend: $25.01
```

> [!NOTE]
> Dieser Command ist nur verfügbar, wenn ein OpenRouter-Provider konfiguriert ist (Haupt-LLM, Helper-LLM oder Provider-Liste).

---

## Programmatische Verwendung

Commands können auch programmatisch über die API ausgelöst werden. Der Endpunkt liegt nicht im Auth-Bypass und verlangt dieselbe Authentifizierung wie die Web-UI: eine Sitzung oder ein Bearer-Token.

> [!NOTE]
> Das Beispiel nutzt `http://localhost:8088`. Bei einer HTTPS-Installation (Standard ab Neuinstallation) ersetze die Adresse durch `https://localhost` oder `https://localhost:8443` und ergänze `-k`, solange das Zertifikat selbst signiert ist.

```bash
# Via Chat-Completion API
curl -X POST http://localhost:8088/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer DEIN-API-TOKEN" \
  -d '{
    "messages": [{"role": "user", "content": "/reset"}]
  }'
```

---

## Troubleshooting

| Problem | Lösung |
|---------|--------|
| Command wird nicht erkannt | Stelle sicher, dass du mit `/` beginnst und keine Leerzeichen davor hast |
| `/budget` zeigt keine Daten | **Konfiguration → KI-Modelle → Budget** aktivieren (YAML: `budget.enabled: true`) |
| `/credits` funktioniert nicht | Nur bei OpenRouter als Provider verfügbar |
| `/addssh` meldet Fehler | Prüfe, ob `host` und `user` angegeben sind, sowie `pass` oder `keypath` |

---

## Weiterführende Links

- [Web-Oberfläche](04-webui.md) – Alternative zur Command-Zeile
- [REST API Referenz](21-api-reference.md) – Programmatischer Zugriff
- [Sicherheit](14-security.md) – Vault und Verschlüsselung

---

**Vorheriges Kapitel:** [Kapitel 19: Skills](./19-skills.md)
**Nächstes Kapitel:** [Kapitel 21: REST API Referenz](./21-api-reference.md)
