# Kapitel 19: Skills

<p align="center">
  <a href="../images/manual-tools.webp"><img src="../images/manual-tools.webp" width="480" alt="AuraGo-Gopher vor der Werkzeugkiste"></a>
</p>

Zwei Familien: **Python-Skills** zum Ausführen, **Agent Skills** (`SKILL.md`) für wiederholbare Abläufe. Neue Agent Skills nur über den Skill Manager, nicht per Hand in den Ordner legen.

Einige Einträge in `list_skills` wie `pdf_extractor` laufen direkt in AuraGo. Du erkennst sie an der Kennzeichnung `builtin`. Dafür brauchst Du kein Python. Die Freigaben im Skill Manager und in der jeweiligen Integration gelten weiterhin. Bei `executable=false` prüfe vor dem nächsten Versuch die Aktivierung und den Sicherheitsstatus.

Nach dem Start läuft die Prüfung der Agent Skills im Hintergrund. Ein langsamer Guardian oder SkillSpector verzögert dadurch weder die Weboberfläche noch löst er einen Update-Rollback aus. Game Maker bleibt bis zur Prüfung seiner Skills nicht verfügbar. Beim Herunterfahren werden offene Prüfungen ohne Freigabe abgebrochen; die Startprüfung ist auf fünf Minuten begrenzt.

> [!TIP]
> **Skill Manager:** Uploads, Aktivierung und Sicherheits-Scan über **Konfiguration → Agent-Werkzeuge → Skill-Manager** oder die Seite **Skills** (`/skills`).

---

## Inhaltsverzeichnis

1. [Was sind Skills?](#was-sind-skills)
2. [Skill-Architektur](#skill-architektur)
3. [Vault Secrets in Skills nutzen](#vault-secrets-in-skills-nutzen)
4. [Beispiele](#beispiele)
5. [Skills erstellen und verwalten](#skills-erstellen-und-verwalten)
6. [Best Practices](#best-practices)
7. [Vordefinierte Templates nutzen](#vordefinierte-templates-nutzen)
8. [Troubleshooting](#troubleshooting)
9. [Zusammenfassung](#zusammenfassung)
10. [Skill-Handbuch (Dokumentation)](#skill-handbuch-dokumentation)
11. [Agent Skills (Markdown-Pakete)](#agent-skills-markdown-pakete)

---

## Was sind Skills?

Skills sind benutzerdefinierte Python-Skripte, die als erweiterte Werkzeuge im Agenten verfügbar gemacht werden. Sie ergänzen die eingebauten Tools und sind ideal für:

- **Wiederkehrende Aufgaben** mit komplexer Logik
- **API-Integrationen** mit Authentication
- **Datenverarbeitung** und -transformation
- **Web Scraping** mit spezifischen Anforderungen
- **Verbindungen zu externen Diensten**

---

## Skill-Architektur

Ein Skill besteht aus zwei Dateien:

```text
agent_workspace/skills/
├── mein_skill.json       # Manifest (Beschreibung, Parameter)
└── mein_skill.py         # Python-Code (Implementierung)
```

### Das Manifest (JSON)

Das Manifest beschreibt den Skill für den Agenten:

```json
{
  "name": "wetter_abfrage",
  "description": "Holt aktuelle Wetterdaten für eine Stadt",
  "parameters": {
    "stadt": "Name der Stadt",
    "einheit": "Temperatureinheit (celsius oder fahrenheit)"
  },
  "returns": "Temperatur, Luftfeuchtigkeit und Wetterbeschreibung",
  "executable": "wetter_abfrage.py",
  "dependencies": ["requests"],
  "vault_keys": ["openweather_api_key"]
}
```

> [!NOTE]
> `parameters` kann auch ein vollständiges JSON Schema sein (mit `type`, `properties`, `required`, `enum`, etc.). Das vereinfachte Key→Description-Format oben wird automatisch unterstützt.

**Felder erklärt:**

| Feld | Beschreibung | Pflicht |
|------|--------------|---------|
| `name` | Eindeutiger Name des Skills | Ja |
| `description` | Was macht der Skill (für den Agenten sichtbar) | Ja |
| `parameters` | JSON Schema der Eingabeparameter | Ja |
| `returns` | Beschreibung der Rückgabewerte | Nein |
| `executable` | Python-Datei die ausgeführt wird | Ja |
| `dependencies` | Liste der pip-Pakete | Nein |
| `vault_keys` | Liste der Vault-Secret-Namen | Nein |
| `internal_tools` | Native AuraGo-Tools, die der Skill über die Python Tool Bridge aufrufen darf | Nein |
| `daemon` | Konfiguration für einen Hintergrund-Daemon | Nein |
| `category`, `tags` | Metadaten für den Skill-Manager | Nein |
| `cheatsheet_ids` | Verknüpfte Cheatsheet-IDs | Nein |
| `documentation` | Pfad zu einem Markdown-Handbuch, relativ zu `skills_dir`; Standard ist `<name>.md` | Nein |

> [!NOTE]
> `internal_tools` wirkt nur, wenn `tools.python_tool_bridge.enabled: true` gesetzt ist **und** `tools.python_tool_bridge.allowed_tools` mindestens einen Tool-Namen enthält. Beides ist standardmäßig aus (`enabled: false`, `allowed_tools: []`). Die Freigabe liegt unter **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen**.

### Der Python-Code

Der Python-Code enthält die eigentliche Logik:

```python
#!/usr/bin/env python3
"""
Skill: Wetter Abfrage
Holt aktuelle Wetterdaten von OpenWeatherMap.
"""

import os
import sys
import json
import requests


def main(stadt: str, einheit: str = "celsius") -> dict:
    """
    Hauptfunktion des Skills.
    
    Args:
        stadt: Name der Stadt
        einheit: celsius oder fahrenheit
    
    Returns:
        Dictionary mit Wetterdaten
    """
    # API Key aus dem Vault
    api_key = os.environ.get('AURAGO_SECRET_OPENWEATHER_API_KEY')
    
    if not api_key:
        return {
            "status": "error",
            "message": "API Key nicht konfiguriert. Bitte im Vault unter 'openweather_api_key' hinterlegen."
        }
    
    # Einheit für API
    units = "metric" if einheit == "celsius" else "imperial"
    
    # API-Request
    url = "https://api.openweathermap.org/data/2.5/weather"
    params = {
        "q": stadt,
        "appid": api_key,
        "units": units
    }
    
    try:
        response = requests.get(url, params=params, timeout=30)
        response.raise_for_status()
        data = response.json()
        
        return {
            "status": "success",
            "data": {
                "stadt": data["name"],
                "land": data["sys"]["country"],
                "temperatur": data["main"]["temp"],
                "einheit": einheit,
                "luftfeuchtigkeit": data["main"]["humidity"],
                "beschreibung": data["weather"][0]["description"],
                "windgeschwindigkeit": data["wind"]["speed"]
            }
        }
        
    except requests.exceptions.RequestException as e:
        return {
            "status": "error",
            "message": f"API Fehler: {str(e)}"
        }


if __name__ == "__main__":
    # Parameter werden als JSON via stdin übergeben
    try:
        params = json.load(sys.stdin)
        result = main(**params)
        print(json.dumps(result, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({
            "status": "error",
            "message": str(e)
        }), file=sys.stderr)
        sys.exit(1)
```

---

## Vault Secrets in Skills nutzen

Skills können auf Secrets aus dem Vault zugreifen, um API-Keys, Tokens oder Passwörter zu verwenden.

### Schritt 1: Secret im Vault speichern

1. **Web-UI öffnen** → "Secrets" → "Neuer Secret"
2. **Name eingeben**: z.B. `openweather_api_key`
3. **Wert eingeben**: Dein API-Key
4. **Speichern**

> [!IMPORTANT]
> In Skills verfügbar sind nur Secrets, die der Agent selbst über `secrets_vault` angelegt hat. Von dir in der Oberfläche oder im Secret-Dialog eingegebene Werte sowie System-Secrets werden blockiert und nicht an Skills übergeben.

### Schritt 2: Im Manifest deklarieren

```json
{
  "vault_keys": ["openweather_api_key", "weitere_keys"]
}
```

### Schritt 3: Im Python-Code nutzen

```python
import os

# Secrets sind verfügbar als: AURAGO_SECRET_<KEY_NAME>
# Der Name wird automatisch: uppercase, Sonderzeichen werden zu _
api_key = os.environ.get('AURAGO_SECRET_OPENWEATHER_API_KEY')
```

### Sicherheitshinweise

> [!IMPORTANT]
> Die isolierte Python-Ausführung nimmt keine Vault-Geheimnisse oder Zugangsdaten vom Host an. Die Beispiele mit Umgebungsvariablen setzen eine ausdrücklich erlaubte Hostausführung und eine zulässige Zuweisung im Skill Manager voraus.
>
> Eine virtuelle Python-Umgebung trennt Abhängigkeiten. Ein auf dem Host gestarteter Prozess kann seine Umgebungsvariablen lesen. Gib daher nur die unbedingt nötigen Werte frei.
>
> **Empfehlung:**
> - Verwende dedizierte, eingeschränkte API-Keys für Skills (nicht deine Haupt-Keys)
> - Aktiviere **Python Secret Injection** unter **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** nur wenn nötig
> - Überprüfe den Code von Skills aus unbekannten Quellen vor der Ausführung

- AuraGo filtert registrierte Geheimnisse aus der Ausgabe. Schreibe trotzdem keine Geheimnisse in Ausgaben, Fehlermeldungen oder Handbücher.
- Erfordert **Python Secret Injection** unter **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** (`tools.python_secret_injection.enabled: true`)

---

## Beispiele

### Beispiel 1: Einfacher Datei-Analyzer

**Manifest** (`file_analyzer.json`):
```json
{
  "name": "file_analyzer",
  "description": "Analysiert eine Textdatei und gibt Statistiken zurück",
  "parameters": {
    "dateipfad": "Pfad zur zu analysierenden Datei"
  },
  "executable": "file_analyzer.py"
}
```

**Python** (`file_analyzer.py`):
```python
#!/usr/bin/env python3
import os
import json
import sys


def main(dateipfad: str) -> dict:
    """Analysiere eine Datei und gib Statistiken zurück."""
    
    if not os.path.exists(dateipfad):
        return {
            "status": "error", 
            "message": f"Datei nicht gefunden: {dateipfad}"
        }
    
    with open(dateipfad, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()
    
    lines = content.split('\n')
    words = content.split()
    
    return {
        "status": "success",
        "data": {
            "dateipfad": dateipfad,
            "groesse_bytes": os.path.getsize(dateipfad),
            "anzahl_zeilen": len(lines),
            "anzahl_woerter": len(words),
            "anzahl_zeichen": len(content)
        }
    }


if __name__ == "__main__":
    params = json.load(sys.stdin)
    result = main(**params)
    print(json.dumps(result, ensure_ascii=False))
```

**Verwendung im Chat:**
```text
Du: Nutze den file_analyzer Skill für die Datei dokument.txt
Agent: 🛠️ Skill: file_analyzer
       
       ✅ Analyse abgeschlossen:
       - Größe: 12,450 Bytes
       - Zeilen: 234
       - Wörter: 1,892
       - Zeichen: 12,448
```

### Beispiel 2: GitHub Repository Info

**Manifest** (`github_repo.json`):
```json
{
  "name": "github_repo",
  "description": "Holt Informationen über ein GitHub Repository",
  "parameters": {
    "owner": "Repository Besitzer",
    "repo": "Repository Name"
  },
  "executable": "github_repo.py",
  "dependencies": ["requests"],
  "vault_keys": ["gh_access_token"]
}
```

> [!NOTE]
> Verwende einen eigenen Namen wie `gh_access_token` für deinen GitHub Personal Access Token. Speichere ihn unter diesem Namen im Vault. `github_token` ist für die Systemnutzung reserviert.

**Python** (`github_repo.py`):
```python
#!/usr/bin/env python3
import os
import json
import sys
import requests


def main(owner: str, repo: str) -> dict:
    """Hole GitHub Repository Informationen."""
    
    token = os.environ.get('AURAGO_SECRET_GH_ACCESS_TOKEN')
    
    url = f"https://api.github.com/repos/{owner}/{repo}"
    headers = {}
    
    if token:
        headers["Authorization"] = f"token {token}"
    
    try:
        response = requests.get(url, headers=headers, timeout=30)
        response.raise_for_status()
        data = response.json()
        
        return {
            "status": "success",
            "data": {
                "name": data["name"],
                "beschreibung": data["description"],
                "stars": data["stargazers_count"],
                "forks": data["forks_count"],
                "sprache": data["language"],
                "erstellt_am": data["created_at"][:10],
                "letztes_update": data["updated_at"][:10]
            }
        }
    except requests.exceptions.RequestException as e:
        return {"status": "error", "message": f"API Fehler: {str(e)}"}


if __name__ == "__main__":
    params = json.load(sys.stdin)
    result = main(**params)
    print(json.dumps(result, ensure_ascii=False))
```

### Beispiel 3: Daten-Konverter

**Manifest** (`daten_konverter.json`):
```json
{
  "name": "daten_konverter",
  "description": "Konvertiert Daten zwischen JSON, CSV und YAML",
  "parameters": {
    "daten": "Die zu konvertierenden Daten als String",
    "von_format": "Quellformat (json, csv, yaml)",
    "zu_format": "Zielformat (json, csv, yaml)"
  },
  "executable": "daten_konverter.py",
  "dependencies": ["pyyaml", "pandas"]
}
```

**Python** (`daten_konverter.py`):
```python
#!/usr/bin/env python3
import json
import sys
from io import StringIO


def main(daten: str, von_format: str, zu_format: str) -> dict:
    """Konvertiere Daten zwischen verschiedenen Formaten."""
    
    try:
        # Parse Eingabe
        if von_format == "json":
            parsed = json.loads(daten)
        elif von_format == "yaml":
            import yaml
            parsed = yaml.safe_load(daten)
        elif von_format == "csv":
            import pandas as pd
            df = pd.read_csv(StringIO(daten))
            parsed = df.to_dict('records')
        
        # Konvertiere Ausgabe
        if zu_format == "json":
            output = json.dumps(parsed, indent=2, ensure_ascii=False)
        elif zu_format == "yaml":
            import yaml
            output = yaml.dump(parsed, allow_unicode=True, default_flow_style=False)
        elif zu_format == "csv":
            import pandas as pd
            if isinstance(parsed, list) and len(parsed) > 0:
                df = pd.DataFrame(parsed)
                output = df.to_csv(index=False)
            else:
                return {"status": "error", "message": "CSV erfordert Liste von Objekten"}
        
        return {
            "status": "success",
            "data": {
                "ausgabe": output,
                "eintraege": len(parsed) if isinstance(parsed, list) else 1
            }
        }
        
    except Exception as e:
        return {"status": "error", "message": f"Konvertierungsfehler: {str(e)}"}


if __name__ == "__main__":
    params = json.load(sys.stdin)
    result = main(**params)
    print(json.dumps(result, ensure_ascii=False))
```

---

## Skills erstellen und verwalten

### Sicherheits-Scans

Uploads, generierte Skills und Agent-Skill-Pakete werden vor der Aktivierung geprüft. AuraGo führt immer die eingebauten statischen Checks aus und kann optional VirusTotal, LLM Guardian und NVIDIA SkillSpector einbinden.

SkillSpector ist standardmäßig deaktiviert und wird nicht automatisch installiert. Wenn du es unter **Konfiguration → Agent-Werkzeuge → Skill-Manager** aktivierst, ruft AuraGo die konfigurierte CLI im statischen Modus auf:

```text
skillspector scan <target> --no-llm --format json
```

Es werden kein SkillSpector-MCP-Server, kein Sidecar und keine LLM-Zugangsdaten verwendet. Die Ergebnisse fließen in den normalen Sicherheitsstatus ein: `SAFE` wird `clean`, `CAUTION` wird `warning`, und `DO_NOT_INSTALL` wird `dangerous`. Mit dem Button **Scanner testen** in den Skill-Manager-Einstellungen prüfst du, ob der konfigurierte Befehl verfügbar ist.

### Qualitätsprüfung agenten-erstellter Skills

Die nächtliche Wartung prüft Skills und `SKILL.md`-Pakete, deren gespeicherte Herkunft exakt `agent` ist. Nichts davon gilt für System-, Nutzer- oder kuratierte Skills – diese bleiben unveränderlich. Eine Verbesserung erfordert hohe Klassifizierer-Konfidenz (mindestens 0,95) plus vollständige Staging-Validierung und ein sauberes Sicherheits-Ergebnis; eine Löschung erfordert mindestens 0,98 plus deterministische, objektive Nachweise und entfernt Dateien, Registry und Versionen endgültig (zurück bleibt nur ein wartungsseitiger Grabstein ohne Quellenangabe). Fehlende Nutzung allein rechtfertigt nie eine Löschung. Schreibgeschützte Skills, Mehrdeutigkeit, Abbruch, Credential-Signale, Scanner-Warnungen, feste Referenzen oder gescheiterte Daemon-Stops verhindern jede Mutation.

### Skill erstellen

1. Öffne **Skills → Python-Skills**. Wähle eine Vorlage, lade eine `.py`-Datei hoch, importiere ein exportiertes Paket oder prüfe einen **KI-Entwurf** vor dem Speichern. Ein Entwurf allein legt keinen Skill an. Beim Schließen des Dialogs brichst Du die laufende Anfrage ab.
2. Prüfe Code, Eingaben, Ausgabe und Scanstatus. Der Paketimport übernimmt die Parameter und die Beschreibung des Rückgabewertes. Importierte Skills bleiben bis zur Freigabe deaktiviert. Verwende bei einer ausstehenden Prüfung **Verifizieren** in den Details.
3. Starte den freigegebenen Skill mit einem kleinen Beispiel. Vergleiche das tatsächliche Ergebnis mit der Anleitung. Eine bestandene Sicherheitsprüfung bestätigt noch keine korrekte Berechnung.

In der Sandbox ruft `execute_skill` die gleichnamige Vorlagenfunktion mit den Feldern aus `skill_args` auf. Eigenständige Python-Programme ohne diese Funktion lesen ein JSON-Objekt über `sys.stdin` oder `input()` und schreiben das Ergebnis nach `stdout`. Ein Exit-Code ungleich null meldet einen Fehler. Für einen Test im Manager muss auch eine Vorlage ihren Startblock für die Standardeingabe behalten.

Für einen **Agent Skill** legst Du die Anleitung im Agent-Skill-Manager an oder importierst ein Paket. Nach Prüfung und Freigabe lädt `activate_agent_skill` die Anleitung. Erst `run_agent_skill_script` startet einen registrierten Helfer. Übergib `args` als JSON-Objekt.

### Skills anzeigen

```text
Du: Welche Skills sind verfügbar?
Agent: 🛠️ Verfügbare Skills:
       - file_analyzer: Analysiert Textdateien
       - github_repo: GitHub Repository Informationen
       - daten_konverter: Konvertiert JSON/CSV/YAML
```

### Skill ausführen

```text
Du: Führe den file_analyzer Skill aus mit dateipfad="readme.txt"

Oder einfacher:
Du: Analysiere die Datei readme.txt mit dem file_analyzer
```

### Skill löschen

Wähle im Skill Manager den richtigen Eintrag und verwende **Löschen**. Exportiere zuvor das Paket, wenn Du es später wiederherstellen möchtest.

---

## Best Practices

### 1. Parameter-Validierung

Validiere immer die Eingaben:

```python
def main(url: str, max_items: int = 10) -> dict:
    # URL validieren
    if not url.startswith(('http://', 'https://')):
        return {"status": "error", "message": "URL muss mit http:// oder https:// beginnen"}
    
    # Bereich validieren
    if not (1 <= max_items <= 100):
        return {"status": "error", "message": "max_items muss zwischen 1 und 100 liegen"}
```

### 2. Timeouts setzen

Nutze immer Timeouts bei HTTP-Requests:

```python
import requests

# Timeout in Sekunden
response = requests.get(url, timeout=30)
```

### 3. Fehlerbehandlung

Fange spezifische Fehler ab:

```python
try:
    # Deine Logik
    return {"status": "success", "data": result}
except FileNotFoundError:
    return {"status": "error", "message": "Datei nicht gefunden"}
except requests.exceptions.RequestException as e:
    return {"status": "error", "message": f"Netzwerkfehler: {e}"}
except Exception as e:
    return {"status": "error", "message": f"Unerwarteter Fehler: {e}"}
```

### 4. Ressourcen schließen

Verwende Context Manager:

```python
# Gut - Datei wird automatisch geschlossen
with open(dateipfad, 'r') as f:
    content = f.read()

# Schlecht - Datei bleibt offen
f = open(dateipfad, 'r')
content = f.read()
```

### 5. Dependencies deklarieren

Liste alle benötigten pip-Pakete im Manifest:

```json
{
  "dependencies": ["requests", "beautifulsoup4", "pandas"]
}
```

Die Pakete werden beim ersten Aufruf automatisch installiert.

---

## Vordefinierte Templates nutzen

AuraGo bietet 15 Templates für häufige Skill-Typen.

### Templates anzeigen

```text
Du: Welche Skill-Templates gibt es?
Agent: 📋 Verfügbare Templates:
       - minimal_skill: Minimaler Starter-Skill nur mit Standardbibliothek
       - api_client: REST-API-Client mit Auth
       - data_transformer: Datenformat-Konvertierung
       - notification_sender: Benachrichtigungen via Telegram, Discord, E-Mail oder Webhook
       - monitor_check: Health-Check für HTTP-Endpunkte, TCP-Ports und DNS
       - log_analyzer: Logdateien auswerten, Fehler finden, Statistiken bilden
       - docker_manager: Docker-Container über die Docker Engine API verwalten
       - backup_runner: Backups als komprimierte Archive mit Rotation anlegen
       - database_query: SQL-Abfragen gegen SQLite, PostgreSQL oder MySQL
       - ssh_executor: Befehle auf entfernten Hosts per SSH ausführen
       - mqtt_publisher: MQTT-Themen veröffentlichen und abonnieren
       - daemon_monitor: Daemon, der eine Ressource überwacht und den Agenten weckt
       - daemon_watcher: Daemon, der ein Verzeichnis auf Dateiänderungen überwacht
       - daemon_listener: Daemon, der auf einem Unix-Socket oder einer Named Pipe lauscht
       - daemon_mission: Daemon, der ein Backup-Verzeichnis überwacht und eine Mission auslösen kann
```

### Skill aus Template erstellen

```text
Du: Erstelle einen Skill aus dem Template minimal_skill mit dem Namen mein_helfer
```

Der Agent ruft dafür das Werkzeug `create_skill_from_template` auf:

```json
{
  "action": "create_skill_from_template",
  "template": "minimal_skill",
  "name": "mein_helfer",
  "description": "Kleiner eigener Helfer-Skill"
}
```

Die verfügbaren Templates listet das Werkzeug `list_skill_templates` auf.

---

## Troubleshooting

### Skill wird nicht gefunden

| Problem | Lösung |
|---------|--------|
| Dateiname falsch | Prüfe dass `.json` und `.py` identisch benannt sind |
| JSON ungültig | Validiere das JSON mit einem Online-Validator |
| Rechte fehlen | Stelle sicher dass die Dateien lesbar sind |
| Cache veraltet | Rufe `list_skills` auf um den Cache zu aktualisieren |

### Import Fehler

```text
ModuleNotFoundError: No module named 'requests'
```

**Lösung:** Füge `requests` zu den `dependencies` im Manifest hinzu.

### Vault Key nicht verfügbar

```text
AURAGO_SECRET_MEIN_KEY ist None
```

**Lösung:**
1. Prüfe dass **Python Secret Injection** unter **Konfiguration → Agent-Werkzeuge → Tool-Berechtigungen** aktiviert ist
2. Stelle sicher dass der Key im Vault existiert
3. Verifiziere dass der Agent den Wert selbst über `secrets_vault` angelegt hat. Werte, die du in der Oberfläche oder im Secret-Dialog eingegeben hast, System-Secrets und nicht klassifizierte Altwerte werden bewusst nicht an Skills übergeben.

### Timeout bei der Ausführung

**Lösung:**
- Erhöhe das Timeout in der Konfiguration
- Führe lange Operationen im Hintergrund aus
- Optimiere den Code (z.B. Streaming für große Daten)

---

## Zusammenfassung

| Aspekt | Beschreibung |
|--------|--------------|
| **Struktur** | 2 Dateien: `.json` (Manifest) + `.py` (Code) |
| **Speicherort** | `agent_workspace/skills/` |
| **Secrets** | Via `vault_keys` im Manifest deklarieren, als `AURAGO_SECRET_*` nutzen; nur agent-erstellte Werte |
| **Dependencies** | Im Manifest angeben, werden automatisch installiert |
| **Parameter** | Werden als JSON via stdin übergeben |
| **Rückgabe** | JSON-String via stdout |

---

## Skill-Handbuch (Dokumentation)

Jeder Skill kann ein optionales **Handbuch** besitzen — eine Markdown-Datei, die dem Agenten (und Menschen) erklärt, wie der Skill funktioniert, was seine Parameter bedeuten, was er zurückgibt und worauf bei der Nutzung zu achten ist.

### Warum ein Handbuch anlegen?

Der Agent lädt das Handbuch **bei Bedarf**, bevor er den Skill aufruft — nicht dauerhaft im System-Prompt. Das bedeutet:

- Ausführliche Erklärungen belasten das Kontextfenster nicht
- Der Agent liest das Handbuch nur, wenn er den Skill wirklich benötigt
- Grenzfälle, Beispiel-Aufrufe und Fehlercodes können frei dokumentiert werden

### Speicherort

```text
agent_workspace/skills/
├── mein_skill.json    # Manifest
├── mein_skill.py      # Code
└── mein_skill.md      # Handbuch (optional, gleicher Basisname)
```

Das Handbuch trägt **denselben Basisnamen** wie Manifest und Python-Datei. AuraGo erkennt es automatisch beim Start.

### Größenbeschränkung

Handbücher sind auf **64 KB** begrenzt. Das reicht für jede praxisnahe Skill-Dokumentation.

### Handbuch erstellen

**Über das Web-UI:**

1. Öffne **Skills** und klicke auf einen Skill
2. Klicke auf **📖 Handbuch hinzufügen** (oder das Stift-Symbol, wenn bereits eines existiert)
3. Schreibe oder füge Markdown-Inhalt in den Editor ein
4. Optional: Lade über **Datei hochladen** eine `.md`- oder `.txt`-Datei von der Festplatte
5. Klicke auf **Speichern**

**Über Agent-Tools:**

Der Agent kann Handbücher selbst erstellen und aktualisieren:

```text
get_skill_documentation  – aktuelles Handbuch eines Skills lesen
set_skill_documentation  – Handbuch eines Skills schreiben oder ersetzen
```

Beispiel im Chat:
```text
Du:    Schreibe ein Nutzungshandbuch für meinen file_analyzer-Skill.
Agent: 🛠️ set_skill_documentation(name="file_analyzer", documentation="# file_analyzer\n…")
       ✓ Handbuch gespeichert.
```

**Über die REST-API:**

```http
PUT /api/skills/{id}/documentation
Content-Type: application/json

{
  "content": "# Mein Skill\n\nBeschreibt Parameter und Nutzung.\n"
}
```

### API-Übersicht Skills

Die Skill-Verwaltung stellt folgende Routen bereit:

| Route | Zweck |
|-------|-------|
| `GET /api/skills` | Skills auflisten |
| `POST /api/skills` | Skill anlegen |
| `POST /api/skills/upload` | Skill-Datei hochladen |
| `GET /api/skills/templates` | Templates auflisten |
| `POST /api/skills/templates` | Skill aus Template anlegen |
| `GET /api/skills/stats` | Statistiken über die Skills |
| `GET /api/skills/available-tools` | Für die Python Tool Bridge freigegebene Tools |
| `GET /api/skills/skillspector/status` | Status des SkillSpector-Scans |
| `GET /api/skills/{id}/documentation` | Handbuch lesen |
| `PUT /api/skills/{id}/documentation` | Handbuch schreiben oder ersetzen |
| `DELETE /api/skills/{id}/documentation` | Handbuch löschen |
| `POST /api/skills/{id}/documentation/upload` | Handbuch als Datei hochladen |
| `POST /api/skills/{id}/test` | Skill testen |
| `POST /api/skills/{id}/approve-warning` | Sicherheitswarnung freigeben |
| `POST /api/skills/generate` | Skill-Entwurf erzeugen |
| `POST /api/skills/import` | Skill importieren |

### Empfohlene Handbuch-Struktur

```markdown
# skill_name

Ein-Satz-Beschreibung, was dieser Skill tut.

#### Parameter

| Name     | Typ    | Pflicht | Beschreibung                          |
|----------|--------|---------|---------------------------------------|
| `stadt`  | string | ja      | Name der Stadt                        |
| `einheit`| string | nein    | `celsius` (Standard) oder `fahrenheit`|

#### Rückgabewert

```json
{
  "status": "success",
  "data": {
    "temperatur": 22.5,
    "beschreibung": "leicht bewölkt"
  }
}
```

#### Beispiel-Aufruf

Frage den Agenten: „Wie ist das Wetter in Berlin?"

#### Hinweise

- Benötigt das Vault-Secret `openweather_api_key`
- Im Free-Tier auf 60 Aufrufe pro Minute begrenzt
```

---

## Agent Skills (Markdown-Pakete)

Getrennt von Python-Skills in `agent_workspace/skills/`: **Agent Skills** sind Markdown-Pakete im Agent Skill Manager.

### Mitgeliefert: Modern Web Guidance

`modern-web-guidance` wird automatisch installiert und aktiviert, auch nach
einem AuraGo-Update in bestehenden Installationen. Der Skill enthält 209 lokale
Anleitungen zu HTML, CSS, Barrierefreiheit, Performance und Browser-APIs aus
[GoogleChromes Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance-src).
Der Agent aktiviert ihn bei passenden Webaufgaben und liest gezielt die
benötigten Referenzen. Dafür brauchst Du weder Node.js oder npm noch einen
Download oder API-Schlüssel. Angaben zur Browser-Unterstützung beziehen sich
auf die mitgelieferte Version und werden nicht live aktualisiert.

Auf der Seite **Skills** kannst Du ihn deaktivieren; diese Einstellung bleibt
bei Neustarts und Paket-Updates erhalten. Beim Start prüft AuraGo das komplette
Paket gegen die im Programm enthaltenen Dateien. Lokale Änderungen oder ein
gleichnamiger eigener Skill bleiben erhalten und verhindern das automatische
Ersetzen. Verwende für Anpassungen eine Kopie mit eigenem Namen. Die Referenzen
liegen normalerweise unter
`agent_workspace/agent_skills/modern-web-guidance/references/`; ein abweichendes
Skill-Verzeichnis muss innerhalb der erlaubten Dateipfade des Agenten liegen.

### API

- `GET/POST /api/agent-skills`
- `GET/PUT/DELETE /api/agent-skills/{id}`
- `POST /api/agent-skills/{id}/files`
- `POST /api/agent-skills/{id}/files/rename`
- `POST /api/agent-skills/{id}/files/upload`
- `GET /api/agent-skills/{id}/files/raw`
- `POST /api/agent-skills/{id}/test`
- `POST /api/agent-skills/{id}/verify`
- `POST /api/agent-skills/{id}/approve-warning`
- `POST /api/agent-skills/import`

Der Agent lädt sie über `list_agent_skills`, `activate_agent_skill` und `run_agent_skill_script`.

---

**Nächste Schritte**

- **[Kapitel 6: Werkzeuge](06-tools.md)** – Die eingebauten Tools kennenlernen
- **[Kapitel 14: Sicherheit](14-security.md)** – Sicherheitsrichtlinien für Skills
- **Konfiguration → Agent-Werkzeuge → Skill-Manager** bzw. Seite **Skills** (`/skills`) → Neue Skills entdecken

*Ende von Teil 4 — Vorsicht und Tiefe. Weiter geht's mit Teil 5: Nachschlagen.*

---

**Vorheriges Kapitel:** [Kapitel 18: Anhang](./18-appendix.md)
**Nächstes Kapitel:** [Kapitel 20: Chat-Commands](./20-chat-commands.md)
