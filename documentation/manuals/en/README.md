<p align="center">
  <a href="../images/manual-hero.webp"><img src="../images/manual-hero.webp" width="560" alt="AuraGo's turquoise gopher reading a hand-inked home-lab field guide at a workbench"></a>
</p>

<h1 align="center">AuraGo User Manual</h1>

<p align="center"><strong>One gopher. A ridiculous toolbox. Now with page numbers.</strong></p>

Your self-hosted agent can SSH into a NAS, answer over mesh radio, build a browser game and remember what you were doing yesterday. This handbook is how you install it, talk to it and switch the toys on — without leaving the Danger Zone wide open.

<p align="center">
  <a href="#the-toy-box">Chapters</a> · <a href="03-quickstart.md">Quick start</a> · <a href="faq.md">FAQ</a> · <a href="../de/README.md">Deutsch</a>
</p>

[![Illustrated AuraGo feature map: the original gopher connects home-lab tools, memory, creative studios, voice and radio, automation and virtual workspaces](../../../assets/readme/gopher-feature-map.webp)](../../../assets/readme/gopher-feature-map.webp)

The drawings are instruction-booklet art, not UI screenshots. Click any image for full size.

## The Toy Box

- **Your home lab, on speaking terms.** Docker, Proxmox, TrueNAS, Home Assistant, MQTT, Fritz!Box, AdGuard, Tailscale, SSH and Wake-on-LAN.
- **A desktop with side quests.** Chat, files, terminal, gallery, calendar, radio, a Winamp-style player. Plus Code Studio, Homepage Studio and Game Maker.
- **Make something.** Storymaker turns a topic into an illustrated explainer video, Synth Studio is the synth and DAW, Aura Drift the 3D racer, ECalc the electronics reference and FindIt the inventory.
- **It remembers.** History, core facts, local embeddings, document RAG, a knowledge graph, notes, a journal. Personality changes the tone, not the permissions.
- **Autopilot.** Missions, cron, webhooks, co-agents. **Invasion Control** hatches worker “Eggs” on remote “Nests”. Yes, those are the actual names.
- **Voice and radio.** Telegram, Discord, Rocket.Chat, email, realtime speech, SIP, Speech Lab. **MeshCore** for trusted direct messages and restricted channel replies.
- **The weird stuff.** 3D printers, go2rtc cameras, Bluetooth audio, an ESP32 Cheap Yellow Display, here.now, local models (Qwen, Ling, experimental Spark). Skills and MCP if that still is not enough.

[All integrations](08-integrations.md) · [Tool catalog](22-internal-tools.md) · [Personalities](10-personality.md) · [AgoDesk](https://github.com/antibyte/agodesk)

### Yes, There Is an Actual Desktop

[![Real AuraGo Virtual Desktop: app launcher, media gallery, radio and a Winamp-style player](../../screenshots/desktop.png)](../../screenshots/desktop.png)

*Real screenshot. The desktop is experimental.*

<details>
<summary>Chat themes</summary>

| Cyberwar | Retro CRT | Dark Sun | Lollipop |
|:--------:|:---------:|:--------:|:--------:|
| [![Cyberwar](../../screenshots/theme1.png)](../../screenshots/theme1.png) | [![Retro CRT](../../screenshots/theme2.png)](../../screenshots/theme2.png) | [![Dark Sun](../../screenshots/theme3.png)](../../screenshots/theme3.png) | [![Lollipop](../../screenshots/theme4.png)](../../screenshots/theme4.png) |

There are 13 chat themes, including Standard and Light. Virtual Desktop has **16 themes**, including **Standard** and **Fruity**.

</details>

### AgoDesk — the Same Agent, on Your Machine

<p align="center">
  <a href="../../../assets/readme/agodesk.png"><img src="../../../assets/readme/agodesk.png" width="640" alt="AgoDesk desktop chat connected to AuraGo"></a>
</p>

**[AgoDesk for Windows and Linux](https://github.com/antibyte/agodesk)** gives you chat, voice and uploads without a browser. Computer and browser use stay inside the access you approve.

## How It Connects

[![AuraGo system wiring: channels and triggers reach the agent loop; models, memory and co-agents connect to it; gated tool dispatch reaches infrastructure and media](../../../assets/readme/system-wiring.svg)](../../../assets/readme/system-wiring.svg)

Messages and mission triggers reach the **agent loop**. It builds context, calls your model, runs allowed tools and reads the results. **Co-agents** return subtasks. Service clients take credentials from the **vault**. The full web UI is a **versioned local resource set**; the binary keeps a small recovery/login page.

Personality changes the tone, not the permissions. Shell, Python, writes, network and remote execution have their own Danger Zone gates. Guardian adds checks. Enable what you need.

[Memory](09-memory.md) · [Security](14-security.md) · [Web assets](../../web-assets.md) · [Architecture](../../architecture.md)

## Quick Start

> **Still a work in progress.** One maintainer, uneven tests, occasional rough edges. Linux comes first; Windows and macOS are less tested. Features depend on permissions, providers, hardware and often Docker.

**Verified install (recommended):**

```bash
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS && bash install.sh
```

**Quick install (runs the script from the main branch):**

```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | bash
```

The installer starts AuraGo and prints your URL and first-login password. On a fresh installation that is **https://localhost** or **https://localhost:8443** (self-signed certificate); existing installations without HTTPS still use **http://localhost:8088**. Change the password, finish `/setup`, pick a model, then try something harmless like **“Show me system information.”**

Your data stays with the installation. **Hosted models still see their request inputs.** Self-hosted does not automatically mean offline. For internet-facing access use login, HTTPS and optional 2FA. More in [Chapter 14](14-security.md).

[Chapter 2: Installation](02-installation.md) · [Chapter 3: Quick start](03-quickstart.md) · [Docker guide](../../docker_installation.md)

## Manual Map

### Part 1 — Arrive
1. [Introduction](01-introduction.md) — What it is, and what it is not
2. [Installation](02-installation.md) — Binary, Docker, build, resource set
3. [Quick start](03-quickstart.md) — The first five minutes
4. [Web UI](04-webui.md) — Chat, desktop, Config, themes
5. [Chat basics](05-chat-basics.md) — How to talk to the agent

### Part 2 — The Toys
6. [Tools](06-tools.md) — The big toolbox
7. [Configuration](07-configuration.md) — Provider system and fine-tuning
8. [Integrations](08-integrations.md) — From NAS boxes to radios
9. [Memory](09-memory.md) — History, core facts, RAG, graph
10. [Personality](10-personality.md) — Same toolbox, different attitude

### Part 3 — Autopilot
11. [Mission Control](11-missions.md) — Scheduled work
12. [Invasion Control](12-invasion.md) — Eggs and nests
13. [Dashboard](13-dashboard.md) — Numbers, issues, affect, 3D graph

### Part 4 — Care and Depth
14. [Security](14-security.md) — Vault, jail, Guardian, 2FA
15. [Co-agents](15-coagents.md) — Helpers for subtasks
16. [Troubleshooting](16-troubleshooting.md) — When you only get the recovery page
17. [Glossary](17-glossary.md) — Terms
18. [Appendix](18-appendix.md) — Short reference
19. [Skills](19-skills.md) — Python skills and Agent Skills

### Part 5 — Look Up
20. [Chat commands](20-chat-commands.md) — Slash commands right in the chat
21. [API reference](21-api-reference.md) — REST endpoints, SSE, auth
22. [Internal tools](22-internal-tools.md) — The full tool catalog
23. [Internals](23-internals.md) — Modules, data flow, architecture

### Part 6 — Studio and Desktop Apps
24. [EasyDrag](24-easydrag.md) — Automations by drag and drop (extends Mission Control from chapter 11)
25. [CYD Creator](25-cyd-creator.md) — Apps for the Cheap Yellow Display (part of the integrations family from chapter 8)
26. [Video Studio](26-video-studio.md) — Multitrack video editor with keyframes, LUTs, masks and FFmpeg export (off by default)
27. [Bookshelf](27-bookshelf.md) — Library and ebook reader for EPUB, MOBI, FB2, CBZ, TXT and PDF
28. [Mailer](28-mailer.md) — Mail client for IMAP, POP3 and SMTP accounts, Google via gog and AgentMail
29. [Infra](29-infra.md) — The shared homelab map: map, topology and list views with live power readings
30. [RuView](30-ruview.md) — Experimental Wi-Fi sensing with ESP32 boards (extends chapter 8)
31. [Pixel](31-pixel.md) — Layered image editor with masks, 84 filters, 43 generators, AI background removal and OpenRaster projects
32. [ECalc](32-ecalc.md) — Electronics formula collection: calculators with schematics, live results and E-series values for resistors
33. [Aura Drift](33-aura-drift.md) — Offline 3D racer with a 2D fallback: deterministic tyre physics, eight tracks and cars, seven modes, live weather, style scoring and weapons
34. [Storymaker](34-storymaker.md) — Illustrated explainer videos: stage scenes, write the narration, export an MP4 with captions and stems, and let the AI author write the film from a topic
36. [Synth Studio](36-synth-studio.md) — Five workspace modes, a library drawer, 3D knobs and faders, live EQ and filter response curves, stem export and a Strudel live-coding mode
37. [StarTrader](37-startrader.md) — Offline space trading game: 64 seeded galaxies, living markets, factions at war, missions, the law, and 3D flight with a 2D tactical view

### Part 7 — New Apps, Tools and Games
38. [WasBas](38-wasbas.md) — Write BASIC, check it and share it as a browser app
39. [Forma Studio](39-forma-studio.md) — Generate, check and hand over 3D models
40. [SystemGuard](40-systemguard.md) — Guardian decisions and system scan
41. [Beyond](41-beyond.md) — Two AI experiments to watch
42. [Runenpfad](42-runenpfad.md) — 2D action platformer with 30 levels in six worlds
43. [AuraGolf](43-auragolf.md) — Minigolf with 36 holes in six worlds
44. [AuraPinball](44-aurapinball.md) — Flippers with four tables
45. [TubeWatch](45-tubewatch.md) — Watching and archiving YouTube channels
46. [Unkernel](46-unkernel.md) — Linux in the browser, with agent access
47. [Chibi Sensei](47-chibi-sensei.md) — Training studio for small models
48. [TurboFlash](48-turboflash.md) — Flashing firmware in the browser
49. [HomeDash](49-homedash.md) — Dashboards for devices and sensors
50. [Code Studio](50-code-studio.md) — Development environment with Git, terminal and Aura

> Number 35 stays free: chapter 35 (Goldfish Adventure) was removed with commit `f09250232`.

[FAQ](faq.md) · [Handbook hub](../README.md) · [Release notes: audit remediation](../../release-notes-2026-10-audit-remediation.md)

## Reading Paths

Seven routes through the manual — depending on what you are here for:

- 🌱 **First contact:** [Introduction](01-introduction.md) → [Installation](02-installation.md) → [Quick start](03-quickstart.md) → [Web UI](04-webui.md) → [Chat basics](05-chat-basics.md)
- 🔌 **The workbench:** [Integrations](08-integrations.md) → [Tools](06-tools.md) → [Dashboard](13-dashboard.md) → [Chat commands](20-chat-commands.md)
- 🛡️ **Run & harden:** [Configuration](07-configuration.md) → [Security](14-security.md) → [Troubleshooting](16-troubleshooting.md) → [Internals](23-internals.md)
- 🧠 **Automation:** [Memory](09-memory.md) → [Personality](10-personality.md) → [Mission Control](11-missions.md) → [Co-agents](15-coagents.md) → [Skills](19-skills.md) → [Internal tools](22-internal-tools.md)
- 📖 **Look it up:** [Glossary](17-glossary.md) · [Appendix](18-appendix.md) · [API reference](21-api-reference.md) · [FAQ](faq.md)
- 🎮 **Games:** [Aura Drift](33-aura-drift.md) → [StarTrader](37-startrader.md) → [Runenpfad](42-runenpfad.md) → [AuraGolf](43-auragolf.md) → [AuraPinball](44-aurapinball.md)
- 🧩 **New apps and tools:** [WasBas](38-wasbas.md) → [Forma Studio](39-forma-studio.md) → [SystemGuard](40-systemguard.md) → [TubeWatch](45-tubewatch.md) → [Unkernel](46-unkernel.md) → [Chibi Sensei](47-chibi-sensei.md) → [TurboFlash](48-turboflash.md) → [HomeDash](49-homedash.md) → [Code Studio](50-code-studio.md)

## Chat Shortcuts

```text
/help          All commands
/reset         Clear chat history
/stop          Cancel the current action
/restart       Restart AuraGo
/debug on/off  Debug mode
/budget        Cost overview
/personality   Switch personality
/voice         Voice output
/warnings      System warnings
/sudopwd       Store a sudo password in the vault
/addssh        Remember an SSH host
/credits       OpenRouter credits
```

The native tool list is large and feature-gated — around 250 names are documented, and not every install advertises all of them. [Chapter 22](22-internal-tools.md) and whatever Config currently allows are the source of truth.

## Important Notes

**Web UI first.** Mission Control and Invasion Control live in the UI and the REST API, not as extra CLI commands.

**Workspace jail.** File tools stay inside `agent_workspace`. `config.yaml` and `data/` are not readable from there. Ask for system information, not for the config file.

**Expose it on purpose.** AuraGo can touch a shell and files. Facing the internet: VPN, a reverse proxy, or built-in auth plus 2FA.

The UI speaks **16 languages**. Pick your company in **Config → Agent behavior → Personality**.

[![Flags for all 16 UI languages](../../../assets/readme/language-flags.webp)](../../../assets/readme/language-flags.webp)

*Updated 12 December 2026. German edition [here](../de/README.md).*
