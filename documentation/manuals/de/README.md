<p align="center">
  <a href="../images/manual-hero.webp"><img src="../images/manual-hero.webp" width="560" alt="AuraGos türkiser Gopher liest ein gezeichnetes Home-Lab-Handbuch an einer Werkbank"></a>
</p>

<h1 align="center">AuraGo Benutzerhandbuch</h1>

<p align="center"><strong>Ein Gopher. Eine lächerliche Werkzeugkiste. Jetzt mit Inhaltsverzeichnis.</strong></p>

Dein selbst gehosteter Agent kann per SSH aufs NAS, über Mesh-Funk antworten, ein Browser-Spiel bauen und sich merken, woran ihr gestern gehangen habt. Dieses Handbuch erklärt, wie du ihn aufsetzt, mit ihm sprichst und die Spielzeuge einschaltest — ohne die Danger Zone aus Versehen weit zu öffnen.

<p align="center">
  <a href="#die-werkzeugkiste">Kapitel</a> · <a href="03-quickstart.md">Schnellstart</a> · <a href="faq.md">FAQ</a> · <a href="../en/README.md">English</a>
</p>

[![Gezeichnete Feature-Karte: der Gopher verbindet Home-Lab, Gedächtnis, Studios, Funk, Autopilot und virtuelle Arbeitsflächen](../../../assets/readme/gopher-feature-map.webp)](../../../assets/readme/gopher-feature-map.webp)

Die Illustrationen sind Anleitungszeichnungen, keine UI-Screenshots. Klicke ein Bild für die Vollgröße.

## Die Werkzeugkiste

- **dein Home Lab, auf Sprechbasis.** Docker, Proxmox, TrueNAS, Home Assistant, MQTT, Fritz!Box, AdGuard, Tailscale, SSH und Wake-on-LAN.
- **Ein Desktop mit Nebenquests.** Chat, Dateien, Terminal, Galerie, Kalender, Radio, Winamp-artiger Player. Dazu Code Studio, Homepage Studio und Game Maker.
- **Etwas herstellen.** Storymaker macht aus einem Thema ein illustriertes Erklärvideo, Synth Studio ist Synth und DAW, Aura Drift das 3D-Rennspiel, ECalc die Elektronik-Sammlung und FindIt das Inventar.
- **Er erinnert sich.** Verlauf, Kernfakten, lokale Embeddings, Dokument-RAG, Knowledge Graph, Notizen, Journal. Persönlichkeit ändert den Ton, nicht die Rechte.
- **Autopilot.** Missionen, Cron, Webhooks, Co-Agenten. **Invasion Control** schlüpft Worker-„Eggs“ auf Remote-„Nests“. Ja, so heißen die wirklich.
- **Sprache und Funk.** Telegram, Discord, Rocket.Chat, E-Mail, Realtime Speech, SIP, Speech Lab. **MeshCore** für vertrauenswürdige Direktnachrichten und eingeschränkte Kanalantworten.
- **Seltsames Zeug.** 3D-Drucker, go2rtc-Kameras, Bluetooth-Audio, ESP32 Cheap Yellow Display, here.now, lokale Modelle (Qwen, Ling, experimentelles Spark). Skills und MCP, wenn dir das noch nicht reicht.

[Alle Integrationen](08-integrations.md) · [Tool-Katalog](22-internal-tools.md) · [Persönlichkeiten](10-personality.md) · [AgoDesk](https://github.com/antibyte/agodesk)

### Ja, es gibt einen echten Desktop

[![Echter AuraGo Virtual Desktop: App-Launcher, Galerie, Radio und ein Winamp-artiger Player](../../screenshots/desktop.png)](../../screenshots/desktop.png)

*Echter Screenshot. Der Desktop ist experimentell.*

<details>
<summary>Themes (Chat)</summary>

| Cyberwar | Retro CRT | Dark Sun | Lollipop |
|:--------:|:---------:|:--------:|:--------:|
| [![Cyberwar](../../screenshots/theme1.png)](../../screenshots/theme1.png) | [![Retro CRT](../../screenshots/theme2.png)](../../screenshots/theme2.png) | [![Dark Sun](../../screenshots/theme3.png)](../../screenshots/theme3.png) | [![Lollipop](../../screenshots/theme4.png)](../../screenshots/theme4.png) |

Es gibt 13 Chat-Themes, darunter auch Standard und Hell. Der Virtual Desktop kennt **16 Themes**, darunter **Standard** und **Fruity**.

</details>

### AgoDesk — derselbe Agent, direkt auf dem Rechner

<p align="center">
  <a href="../../../assets/readme/agodesk.png"><img src="../../../assets/readme/agodesk.png" width="640" alt="AgoDesk-Desktop-Chat verbunden mit AuraGo"></a>
</p>

**[AgoDesk für Windows und Linux](https://github.com/antibyte/agodesk)** bringt Chat, Sprache und Datei-Uploads ohne Browser. Computer- und Browser-Use nur in dem Rahmen, den du freigibst.

## So hängt es zusammen

[![Systemverdrahtung: Kanäle und Trigger erreichen die Agent-Schleife; Modelle, Gedächtnis und Co-Agenten hängen daran; gegatetes Tool-Dispatch erreicht Infrastruktur und Medien](../../../assets/readme/system-wiring.svg)](../../../assets/readme/system-wiring.svg)

Nachrichten und Missionen landen in der **Agent-Schleife**. Sie baut Kontext, ruft dein Modell, führt erlaubte Tools aus und liest die Ergebnisse. **Co-Agenten** liefern Teilaufgaben zurück. Zugangsdaten holen Service-Clients aus dem **Vault**. Die volle Web-UI ist ein **versioniertes lokales Ressourcenpaket**; im Binary bleibt eine kleine Reparatur-/Anmeldeseite.

Persönlichkeit ändert den Ton, nicht die Rechte. Shell, Python, Schreiben, Netz und Remote-Ausführung haben eigene Danger-Zone-Schalter. Guardian prüft zusätzlich. Schalte ein, was du brauchst.

[Gedächtnis](09-memory.md) · [Sicherheit](14-security.md) · [Web-Assets](../../web-assets.md) · [Architektur](../../architecture.md)

## Schnellstart

> **Immer noch Work in Progress.** Ein Maintainer, ungleichmäßige Tests, manchmal raue Kanten. Linux zuerst; Windows und macOS sind weniger erprobt. Features hängen von Rechten, Providern, Hardware und oft Docker ab.

**Geprüfte Installation (empfohlen):**

```bash
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS && bash install.sh
```

**Schnellinstallation (führt das Skript aus dem main-Branch aus):**

```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | bash
```

Der Installer startet AuraGo und druckt URL plus Erstpasswort. Bei einer Neuinstallation ist das **https://localhost** oder **https://localhost:8443** (selbstsigniertes Zertifikat), bei bestehenden Installationen ohne HTTPS weiterhin **http://localhost:8088**. Passwort ändern, `/setup` zu Ende bringen, ein Modell wählen, dann etwas Harmloses wie **„Zeig mir Systeminformationen.“**

Daten liegen bei deiner Installation. **Gehostete Modelle sehen trotzdem ihre Request-Inhalte.** Self-hosted heißt nicht automatisch offline. Nach außen: Login, HTTPS, optional 2FA. Mehr in [Kapitel 14](14-security.md).

[Kapitel 2: Installation](02-installation.md) · [Kapitel 3: Schnellstart](03-quickstart.md) · [Docker-Guide](../../docker_installation.md)

## Handbuch-Karte

### Teil 1 — Ankommen
1. [Einführung](01-introduction.md) — Was das Ding ist, und was nicht
2. [Installation](02-installation.md) — Binary, Docker, Build, Ressourcenpaket
3. [Schnellstart](03-quickstart.md) — Die ersten fünf Minuten
4. [Web-Oberfläche](04-webui.md) — Chat, Desktop, Konfiguration, Themes
5. [Chat-Grundlagen](05-chat-basics.md) — Wie du mit dem Agenten redest

### Teil 2 — Die Spielzeuge
6. [Werkzeuge](06-tools.md) — Der große Werkzeugkasten
7. [Konfiguration](07-configuration.md) — Provider-System und Feintuning
8. [Integrationen](08-integrations.md) — Vom NAS bis zum Funkgerät
9. [Gedächtnis](09-memory.md) — Verlauf, Kernfakten, RAG, Graph
10. [Persönlichkeit](10-personality.md) — Dieselbe Toolbox, andere Haltung

### Teil 3 — Autopilot
11. [Mission Control](11-missions.md) — Geplante Arbeit
12. [Invasion Control](12-invasion.md) — Eggs und Nests
13. [Dashboard](13-dashboard.md) — Zahlen, Issues, Affect, 3D-Graph

### Teil 4 — Vorsicht und Tiefe
14. [Sicherheit](14-security.md) — Vault, Jail, Guardian, 2FA
15. [Co-Agenten](15-coagents.md) — Helfer für Teilaufgaben
16. [Troubleshooting](16-troubleshooting.md) — Wenn nur die Recovery-Seite da ist
17. [Glossar](17-glossary.md) — Begriffe
18. [Anhang](18-appendix.md) — Kurzreferenz
19. [Skills](19-skills.md) — Python-Skills und Agent Skills

### Teil 5 — Nachschlagen
20. [Chat-Commands](20-chat-commands.md) — Slash-Befehle direkt im Chat
21. [API-Referenz](21-api-reference.md) — REST-Endpunkte, SSE, Auth
22. [Interne Tools](22-internal-tools.md) — Der vollständige Werkzeugkatalog
23. [Interna](23-internals.md) — Module, Datenflüsse, Architektur

### Teil 6 — Studio- und Desktop-Apps
24. [EasyDrag](24-easydrag.md) — Automationen per Drag & Drop (erweitert Mission Control aus Kapitel 11)
25. [CYD Creator](25-cyd-creator.md) — Apps für das Cheap Yellow Display (gehört zur Integrations-Familie aus Kapitel 8)
26. [Video Studio](26-video-studio.md) — Mehrspur-Videoeditor mit Keyframes, LUTs, Masken und FFmpeg-Export (standardmäßig aus)
27. [Bookshelf](27-bookshelf.md) — Bibliothek und E-Book-Reader für EPUB, MOBI, FB2, CBZ, TXT und PDF
28. [Mailer](28-mailer.md) — Mail-Client für IMAP-, POP3- und SMTP-Konten, Google über gog und AgentMail
29. [Infra](29-infra.md) — Die gemeinsame Homelab-Karte: Karten-, Topologie- und Listenansicht mit Live-Stromwerten
30. [RuView](30-ruview.md) — Experimentelles Wi-Fi-Sensing mit ESP32-Boards (erweitert Kapitel 8)
31. [Pixel](31-pixel.md) — Ebenen-Bildeditor mit Masken, 84 Filtern, 43 Generatoren, KI-Freistellen und OpenRaster-Projekten
32. [ECalc](32-ecalc.md) — Elektronik-Formelsammlung: Rechner mit Schaltplänen, Live-Ergebnissen und E-Reihen-Werten für Widerstände
33. [Aura Drift](33-aura-drift.md) — 3D-Rennspiel mit 2D-Ersatzansicht: deterministische Reifenphysik, acht Strecken und Autos, sieben Modi, Live-Wetter, Style-Punkte und Waffen
34. [Storymaker](34-storymaker.md) — Illustrierte Erklärvideos: Szenen inszenieren, Sprechtext schreiben, MP4 mit Untertiteln und Tonspuren exportieren und den Film vom KI-Autor schreiben lassen
36. [Synth Studio](36-synth-studio.md) — Fünf Arbeitsmodi, Library-Drawer, 3D-Knobs und Fader, Live-EQ- und Filterkurven, Stem-Export und ein Strudel-Livecoding-Modus
37. [StarTrader](37-startrader.md) — Offline-Weltraum-Handelsspiel: 64 Galaxien mit Zufalls-Seed, lebendige Märkte, Fraktionen im Krieg, Aufträge, das Gesetz und 3D-Flug mit taktischer 2D-Ansicht

### Teil 7 — Neue Apps, Werkzeuge und Spiele
38. [WasBas](38-wasbas.md) — BASIC schreiben, prüfen und als Browser-App teilen
39. [Forma Studio](39-forma-studio.md) — 3D-Modelle erzeugen, prüfen und übergeben
40. [SystemGuard](40-systemguard.md) — Guardian-Entscheidungen und Systemscan
41. [Beyond](41-beyond.md) — Zwei KI-Experimente zum Zuschauen
42. [Runenpfad](42-runenpfad.md) — 2D-Action-Plattformer mit 30 Leveln in sechs Welten
43. [AuraGolf](43-auragolf.md) — Minigolf mit 36 Löchern in sechs Welten
44. [AuraPinball](44-aurapinball.md) — Flipper mit vier Tischen
45. [TubeWatch](45-tubewatch.md) — YouTube-Kanäle beobachten und archivieren
46. [Unkernel](46-unkernel.md) — Linux im Browser, mit Zugriff für den Agenten
47. [Chibi Sensei](47-chibi-sensei.md) — Trainingsstudio für kleine Modelle
48. [TurboFlash](48-turboflash.md) — Firmware im Browser flashen
49. [HomeDash](49-homedash.md) — Dashboards für Geräte und Sensoren
50. [Code Studio](50-code-studio.md) — Entwicklungsumgebung mit Git, Terminal und Aura

> Die Nummer 35 bleibt frei: Kapitel 35 (Goldfish Adventure) wurde mit Commit `f09250232` entfernt.

[FAQ](faq.md) · [Handbuch-Start](../README.md) · [Release Notes](../../release-notes-2026-10-audit-remediation.md)

## Lesepfade

Sieben Routen durchs Handbuch — je nachdem, was du vorhast:

- 🌱 **Erstkontakt:** [Einführung](01-introduction.md) → [Installation](02-installation.md) → [Schnellstart](03-quickstart.md) → [Web-Oberfläche](04-webui.md) → [Chat-Grundlagen](05-chat-basics.md)
- 🔌 **Werkbank:** [Integrationen](08-integrations.md) → [Werkzeuge](06-tools.md) → [Dashboard](13-dashboard.md) → [Chat-Commands](20-chat-commands.md)
- 🛡️ **Betrieb & Absicherung:** [Konfiguration](07-configuration.md) → [Sicherheit](14-security.md) → [Troubleshooting](16-troubleshooting.md) → [Interna](23-internals.md)
- 🧠 **Automatisierer:** [Gedächtnis](09-memory.md) → [Persönlichkeit](10-personality.md) → [Mission Control](11-missions.md) → [Co-Agenten](15-coagents.md) → [Skills](19-skills.md) → [Interne Tools](22-internal-tools.md)
- 📖 **Nachschlagen:** [Glossar](17-glossary.md) · [Anhang](18-appendix.md) · [API-Referenz](21-api-reference.md) · [FAQ](faq.md)
- 🎮 **Spiele:** [Aura Drift](33-aura-drift.md) → [StarTrader](37-startrader.md) → [Runenpfad](42-runenpfad.md) → [AuraGolf](43-auragolf.md) → [AuraPinball](44-aurapinball.md)
- 🧩 **Neue Apps und Werkzeuge:** [WasBas](38-wasbas.md) → [Forma Studio](39-forma-studio.md) → [SystemGuard](40-systemguard.md) → [TubeWatch](45-tubewatch.md) → [Unkernel](46-unkernel.md) → [Chibi Sensei](47-chibi-sensei.md) → [TurboFlash](48-turboflash.md) → [HomeDash](49-homedash.md) → [Code Studio](50-code-studio.md)

## Chat-Kurzbefehle

```text
/help          Alle Befehle
/reset         Chat-Verlauf löschen
/stop          Laufende Aktion abbrechen
/restart       AuraGo neu starten
/debug on/off  Debug-Modus
/budget        Kosten
/personality   Persönlichkeit wechseln
/voice         Sprachausgabe
/warnings      Systemwarnungen
/sudopwd       Sudo-Passwort in den Vault
/addssh        SSH-Host merken
/credits       OpenRouter-Guthaben
```

Die native Tool-Liste ist groß und feature-gated — rund 250 Namen sind dokumentiert, und nicht jede Installation sieht alle davon. Maßgeblich sind [Kapitel 22](22-internal-tools.md) und das, was Config gerade erlaubt.

## Wichtige Hinweise

**Web-UI zuerst.** Mission Control und Invasion Control leben in der UI und der REST-API, nicht als extra CLI.

**Workspace-Jail.** Datei-Tools bleiben in `agent_workspace`. `config.yaml` und `data/` sind von dort aus nicht lesbar. Frag nach Systeminfos, nicht nach der Config-Datei.

**Exponieren nur mit Absicht.** AuraGo kann Shell und Dateien anfassen. Nach außen: VPN, Reverse-Proxy oder eingebaute Auth plus 2FA.

Die UI spricht **16 Sprachen**. Pick your company in **Konfiguration → Agent-Verhalten → Persönlichkeit**.

[![Flaggen der 16 UI-Sprachen](../../../assets/readme/language-flags.webp)](../../../assets/readme/language-flags.webp)

*Stand: 12. Dezember 2026. Die englische Fassung ist [hier](../en/README.md).*
