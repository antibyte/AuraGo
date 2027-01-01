<p align="center">
  <a href="assets/readme/gopher-masthead.webp"><img src="assets/readme/gopher-masthead.webp" width="600" alt="AuraGo's turquoise gopher with big eyes and two buck teeth at a home-lab workbench, drawn in the README's illustrated style"></a>
</p>

<h1 align="center">AuraGo</h1>

<p align="center"><strong>One gopher. A ridiculous toolbox.</strong></p>

<p align="center">
  <a href="https://github.com/antibyte/AuraGo/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/antibyte/AuraGo?style=flat-square&labelColor=071522&color=2bb3a3"></a>
  <a href="LICENSE"><img alt="MIT license for the source" src="https://img.shields.io/badge/license-MIT-f2b134?style=flat-square&labelColor=071522"></a>
  <img alt="Go 1.27" src="https://img.shields.io/badge/Go-1.27-2bb3a3?style=flat-square&labelColor=071522">
  <img alt="Linux first" src="https://img.shields.io/badge/Linux-first-f2b134?style=flat-square&labelColor=071522">
  <img alt="16 UI languages" src="https://img.shields.io/badge/UI-16_languages-2bb3a3?style=flat-square&labelColor=071522">
</p>

AuraGo is a **self-hosted AI agent with a desktop in your browser**. Connect your NAS and ask, “Check the free space every morning and let me know when it drops below 100 GB.” Follow the job in Mission Control. You choose the model, local or hosted, and the tools the agent can use.

<p align="center">
  <a href="#quick-start"><strong>Install AuraGo</strong></a> · <a href="https://aurago.org/#gallery">Desktop tour</a> · <a href="https://aurago.org/#apps">App screenshots</a> · <a href="#fresh-from-the-workbench">What's new</a> · <a href="#the-toy-box">Features</a> · <a href="#what-do-i-need-to-run-it">Requirements</a> · <a href="documentation/manuals/en/README.md">English manual</a> · <a href="documentation/manuals/de/README.md">Deutsches Handbuch</a>
</p>

[![Mission Control tracks a NAS storage check beside Agent Chat on the AuraGo desktop](https://antibyte.github.io/aurago-web/screens/control-en.webp)](https://antibyte.github.io/aurago-web/screens/control-en.webp)

*Agent Chat and Mission Control with sample data. [Explore the desktop on aurago.org](https://aurago.org/) or [auragobot.de](https://auragobot.de/).*

## Fresh from the workbench

**Six new apps on `main` since [v2026.12.14](https://github.com/antibyte/AuraGo/releases/tag/v2026.12.14)**

- **[Radar](documentation/radar.md)** finds devices on your LAN. Pick one to monitor and trigger an [EasyDrag flow](documentation/manuals/en/24-easydrag.md) when it disappears or comes back.
- **[AuraGo DynDNS](documentation/dyndns.md)** keeps a name under `dyn.aurago.org` pointed at your changing public IP. AuraGo or your router can update it. Opening ports is a separate choice.
- **[Fritz Deluxe](documentation/fritz-deluxe.md)** brings FRITZ!Box traffic, voicemail and live TV into one window. Available features depend on your router and setup.
- **[ESPSDR](documentation/espsdr.md)** draws a live spectrum and waterfall from a compatible ESP32 receiver connected to the device running your browser.
- In **[Icons](documentation/desktop-icon-themes.md)**, install icon themes or replace individual app icons. In **[Fonts](documentation/desktop-icon-themes.md#install-and-use-icons-and-fonts)**, preview and install typefaces for the desktop.

[Compare with v2026.12.14](https://github.com/antibyte/AuraGo/compare/v2026.12.14...main) · [Check the latest release](https://github.com/antibyte/AuraGo/releases/latest) · [Watch the videos](https://aurago.org/#videos)

<details>
<summary>Earlier highlights</summary>

*November 2026*

- **Storymaker.** Turn a topic into an illustrated explainer, edit the scenes and export a narrated MP4. [Storymaker](documentation/manuals/en/34-storymaker.md)
- **Aura Drift.** Eight cars, eight tracks and a career with 24 events. [Racing guide](documentation/aura-drift.md)
- **FindIt, ECalc and Kaggle.** [Find a part](documentation/findit.md), [check a pinout](documentation/manuals/en/32-ecalc.md) or [run a notebook](documentation/kaggle.md).
- **Synth Studio.** Compose with a piano roll, record MIDI or live-code a pattern in Strudel. [Studio tour](documentation/manuals/en/36-synth-studio.md)
- **WhatsApp.** Link an owner-only channel for messages, voice notes, documents and newspaper delivery. [Setup](documentation/whatsapp_setup.md)

[All release notes](https://github.com/antibyte/AuraGo/releases)

</details>

## The toy box

[![Illustrated AuraGo feature map: the original gopher connects home-lab tools, memory, creative studios, voice and radio, automation and virtual workspaces](assets/readme/gopher-feature-map.webp)](assets/readme/gopher-feature-map.webp)

- **Your home lab, on speaking terms.** Connect Docker, Proxmox, TrueNAS, Home Assistant, MQTT, FRITZ!Box, AdGuard, Tailscale or SSH. [Infra](documentation/infra.md) maps the machines. [HomeDash](documentation/manuals/en/49-homedash.md) puts sensors and switches on a dashboard. [SystemGuard](documentation/systemguard.md) shows Guardian decisions and scan findings.
- **Put it on autopilot.** Run [missions](documentation/manuals/en/11-missions.md) on a schedule or from a webhook. Build [EasyDrag flows](documentation/manuals/en/24-easydrag.md) from events and actions. Looper works toward a goal within a budget. Invasion Control hatches worker “Eggs” on remote “Nests” over SSH or Docker. Yes, those are the actual names.
- **Give it a computer.** [Agent Workspaces](documentation/virtual_computers.md) provide disposable Firecracker VMs with a shell, files and a visible Chromium browser. For a Linux session in your own browser, open [Linux (unkernel)](documentation/manuals/en/46-unkernel.md).
- **Give it a voice.** Telegram, WhatsApp, Discord, Rocket.Chat, email, realtime speech and SIP telephony. [Speech Lab](documentation/s2s_speech_lab.md) adds local speech recognition and synthesis. [MeshCore](documentation/meshcore-en.md) carries trusted direct messages and restricted channel replies over radio.
- **Read the morning edition.** Get a personalized Newspaper, tune in to [Personal Radio](documentation/personal-radio.md) for your own music and news, or follow YouTube channels in [TubeWatch](documentation/manuals/en/45-tubewatch.md) with optional transcript summaries.
- **Bring your own antenna.** [RTL-SDR](documentation/rtl-sdr.md) tunes analog and DAB+ radio, records on a schedule and can transcribe speech. It needs Linux, a local Docker Engine and a compatible USB receiver.
- **Wikipedia in your pocket.** Download an edition with or without pictures. The agent can search and read it offline, and so can you in the desktop app. [Local Wikipedia](documentation/local-wikipedia.md)
- **Read, write, keep.** [Bookshelf](documentation/bookshelf.md) reads ebooks, comics and PDFs. [Mailer](documentation/mailer.md) syncs mail in the background. Writer, Sheets and Notes handle the paperwork. [Vault](documentation/tresor.md) encrypts private notes and files in your browser.
- **Eyes on the house.** [go2rtc cameras](documentation/go2rtc.md) support detection zones and photo alerts. A person entering a zone can trigger a flow or mission.
- **Plug in the weird stuff.** Connect Klipper/Moonraker and Elegoo 3D printers, put a tiny dashboard on an ESP32 Cheap Yellow Display or experiment with [RuView Wi-Fi sensing](documentation/ruview.md). Extend AuraGo with Python Skills, Agent Skills and MCP.

[All integrations](documentation/manuals/en/08-integrations.md) · [Tool catalog](documentation/manuals/en/22-internal-tools.md) · [Studios](#studios-make-things) · [Arcade](#yes-there-is-an-arcade-too) · [Under the hood](#under-the-hood)

### Yes, there is an actual desktop

The [Virtual Desktop](documentation/manuals/en/04-webui.md#virtual-desktop) on `main` has **89 built-in Start menu entries** across eight categories, **three Spaces** for your windows and **[16 desktop themes](documentation/desktop-themes.md)**. Press **F3** to see your Spaces. Try the harbour in Voxel World, a space station in Orbit or the animated sketchbook in Electronic Dreams.

[Browse all 89 apps with screenshots](https://aurago.org/#apps) · [Compare themes](https://aurago.org/#themes) · [Open the desktop tour](https://aurago.org/#gallery)

<details>
<summary>All 89 apps by Start menu category</summary>

- **Office (13)** — Bookshelf · Calculator · Calendar · Cheater · Editor · FindIt · Notes · People · Sheets · Todo · Vault · Wikipedia · Writer
- **Media (10)** — Camera · Gallery · Music Player · Noisemaker · Personal Radio · Radio · RTL-SDR · TeeVee · TubeWatch · Winamp
- **Creative (10)** — Forma Studio · Game Maker Studio · Homepage Studio · Layerling · NASSCAD · Pixel · Storymaker · SVG Magic · Synth Studio · Video Studio
- **AI & agents (10)** — Agent Chat · Beyond · Chibi Sensei · Detective · EasyDrag · Kaggle · Live Speech · Looper · Mission Control · Newspaper
- **Development (14)** — Code Studio · CYD Creator · Disk Management · ECalc · ESPSDR · Linux (unkernel) · Log Viewer · Quick Connect · SystemGuard · Terminal · TurboFlash · Virtual Computers · WasBas · WasBas Handbook
- **System (11)** — Docker Manager · Files · Fonts · Icons · Infra · Launchpad · Radar · Settings · Software Store · System World · Zipper
- **Communication (10)** — AuraGo DynDNS · Bluetooth · Fritz Deluxe · HA Switchboard · HomeDash · Mailer · MeshCore · Network Cameras · Phone · RuView
- **Games (11)** — Aura Drift · AuraGolf · AuraPinball · AuraSaga · Chess · Galaxa Deluxe · Pet Picker · Retro Games · Runenpfad · StarTrader · Voxel Territory

**Installed** is a separate group for extra apps from the Software Store. Your menu can vary with the release, hardware and permissions. The file viewer opens from Files, and OpenSCAD lives inside NASSCAD.

</details>

<details>
<summary>Radar and EasyDrag screenshots</summary>

**Radar** shows devices from a sample network. Choose a device to see the details or set up a monitor.

[![Radar with a network map and device inventory](https://antibyte.github.io/aurago-web/screens/apps/radar-en.webp)](https://antibyte.github.io/aurago-web/screens/apps/radar-en.webp)

**EasyDrag** can also run on a schedule. This weekday flow looks up news, summarizes it and sends a PDF to Telegram.

[![EasyDrag flow from a weekday timer through a news search and PDF creation to Telegram](https://antibyte.github.io/aurago-web/screens/automation-en.webp)](https://antibyte.github.io/aurago-web/screens/automation-en.webp)

</details>

<details>
<summary>Electronic Dreams desktop screenshot</summary>

[![Start menu on the blue hand-drawn Electronic Dreams desktop](https://antibyte.github.io/aurago-web/screens/dreams-en.webp)](https://antibyte.github.io/aurago-web/screens/dreams-en.webp)

</details>

<details>
<summary>Chat screenshot</summary>

[![AuraGo chat](documentation/screenshots/chat.png)](documentation/screenshots/chat.png)

</details>

<details>
<summary>Dashboard screenshot</summary>

[![AuraGo dashboard overview: sidebar with 14 sections, status line, Needs attention list, tiles, recent activity and agent state](documentation/screenshots/dashboard.png)](documentation/screenshots/dashboard.png)

*Overview with sample data from a local test instance, dark theme.*

</details>

### Studios: make things

**Make a part.** Ask [Forma Studio](documentation/forma-studio.md) for a 120 mm planter, inspect the model, then ask for a drainage hole. [Layerling](documentation/layerling.md) lets you work on the geometry yourself. [NASSCAD](documentation/manuals/en/04-webui.md#virtual-desktop) handles parametric modelling, Boolean operations and STL, OBJ or 3MF export. OpenSCAD is built in for `.scad` files.

**Ship a project.** [Code Studio](documentation/manuals/en/50-code-studio.md) runs in a managed container or an SSH folder. Edit with language support, inspect Git diffs, run tests and debug with Aura. [Homepage Studio](documentation/manuals/en/04-webui.md#virtual-desktop) lets you choose a design per site, preview changes and publish. Feeling nostalgic? [WasBas](documentation/manuals/en/38-wasbas.md) compiles QBasic-style programs to WebAssembly in your browser.

**Make a film.** Write and narrate scenes in [Storymaker](documentation/storymaker.md), then cut the result in [Video Studio](documentation/video-studio.md) with keyframes, masks and chroma key. FFmpeg handles export. [Pixel](documentation/manuals/en/31-pixel.md) edits the artwork and [SVG Magic](documentation/svg-generator.md) turns a bitmap into editable paths.

**Write the soundtrack.** [Synth Studio](documentation/synth-studio.md) has a piano roll, Web MIDI, live EQ curves, stem export and Strudel live coding. [Noisemaker](documentation/ace-step-local.md) can generate songs locally. Open an audio file in Music Player for the playlist and spectrum display, or launch Winamp for the old-school skin.

**Build a game.** [Game Maker Studio](documentation/game-maker-studio.md) helps you create 2D, 3D and [voxel games](documentation/game-maker-voxel.md). Try a build in the preview and publish when you choose Finish.

**Wire up a gadget.** Check a circuit in [ECalc](documentation/manuals/en/32-ecalc.md), design an ESP32 touch display in [CYD Creator](documentation/cyd-creator.md) or flash and verify a supported microcontroller in the browser with [TurboFlash](documentation/manuals/en/48-turboflash.md).

**Train a small model.** [Chibi Sensei](documentation/manuals/en/47-chibi-sensei.md) walks you through collecting examples, checking the dataset, training on Kaggle and testing the result locally.

### Yes, there is an arcade too

- **[Voxel Territory](documentation/voxel-territory.md)** — play a local match with bots or join a multiplayer game. [Watch the trailer](https://aurago.org/#videos)
- **[AuraGolf](documentation/minigolf.md)** — play 36 holes across six worlds. **[AuraPinball](documentation/pinball.md)** has four tables and hotseat play for up to four.
- **[Aura Drift](documentation/aura-drift.md)** — race a ghost, tackle a daily track or negotiate a hairpin while carrying a ticking bomb in Hot Potato.
- **AuraSaga** — type an action or choose one in an illustrated text adventure. **[Runenpfad](documentation/manuals/en/42-runenpfad.md)** is a 2D action platformer.
- **[StarTrader](documentation/startrader.md)** — haul freight across 64 galaxies. **[Galaxa Deluxe](documentation/galaxa-expansion.md)** is for the days when you'd rather shoot the aliens.
- **[Retro Games](documentation/retro-games.md)** plays titles from the Internet Archive. The Terminal can also dial a BBS or MUD through [Retro-Net](documentation/retro-net.md).

Prefer to watch? In [Beyond](documentation/beyond.md), three AI raccoons try to pass for a single human. Or water [Leafy](documentation/leafy.md) and see how far a houseplant can get across your desktop.

<p align="center">
  <a href="https://antibyte.github.io/aurago-web/#anthem"><img src="https://antibyte.github.io/aurago-web/media/anthem-preview.webp" width="420" alt="Watch DJ Gopher spin up Brain in the Machine, the AuraGo anthem"></a><br>
  <a href="https://antibyte.github.io/aurago-web/#anthem"><strong>Watch the AuraGo anthem</strong> · Brain in the Machine (3:38)</a>
</p>

### AgoDesk — your agent, right on your desktop

Prefer a desktop app? **AgoDesk for Windows and Linux** brings AuraGo to your machine: chat, voice conversations, drag-and-drop attachments and uploads to AuraGo's knowledge archive. Enable **computer and browser use** to let your agent work with local apps, web pages and files within the access you approve. Your favorite persona comes along, too.

<p align="center">
  <a href="assets/readme/agodesk.png"><img src="assets/readme/agodesk.png" width="640" alt="AgoDesk desktop chat connected to AuraGo, showing the punk persona, voice controls and attachment uploads"></a>
</p>

**[Get AgoDesk for Windows and Linux](https://github.com/antibyte/agodesk)** · [Downloads](https://github.com/antibyte/agodesk/releases)

## Choose your agent

[![Ten of AuraGo's twelve personas from the desktop group portrait, redrawn as an illustrated cast of friends, thinkers, punks and theatrical villains](assets/readme/persona-party.webp)](assets/readme/persona-party.webp)

Pick one of **twelve personalities** in **Config → Personality**. A thoughtful philosopher, a punk and a wonderfully overdramatic villain all have to ask for the same permissions. [Meet the personalities](documentation/manuals/en/10-personality.md)

**The interface supports 16 languages.**

[![Flags for all 16 UI languages: English, German, French, Spanish, Chinese, Japanese, Dutch, Portuguese, Polish, Czech, Italian, Swedish, Norwegian, Danish, Greek and Hindi](assets/readme/language-flags.webp)](assets/readme/language-flags.webp)

## Pick your path

| I want to… | Start here |
| --- | --- |
| install the signed release | [Quick start](#quick-start) |
| connect my home lab | [Integrations](documentation/manuals/en/08-integrations.md) |
| keep an eye on a device | [Radar](documentation/radar.md) and [HomeDash](documentation/manuals/en/49-homedash.md) |
| build an app | [Code Studio](documentation/manuals/en/50-code-studio.md) or [WasBas](documentation/manuals/en/38-wasbas.md) |
| cut a video | [Video Studio](documentation/video-studio.md) |
| make an explainer video | [Storymaker](documentation/storymaker.md) |
| race a car | [Aura Drift](documentation/aura-drift.md) |
| put the agent on autopilot | [Missions](documentation/manuals/en/11-missions.md) and [EasyDrag flows](documentation/manuals/en/24-easydrag.md) |
| work with local models and reference material | [Local models](documentation/local_llm_aurago_qwen.md) and [Local Wikipedia](documentation/local-wikipedia.md) |
| lock it down | [Security introduction](documentation/security_introduction.md) and [Security chapter](documentation/manuals/en/14-security.md) |
| talk to it from my phone | [Telegram setup](documentation/telegram_setup.md) · [WhatsApp setup](documentation/whatsapp_setup.md) · [more channels](documentation/manuals/en/08-integrations.md) |
| build a tiny desk gadget | [CYD Creator](documentation/cyd-creator.md) |

## Under the hood

[![AuraGo architecture: Web UI and AgoDesk connect to the HTTP server; messages and jobs enter the agent runtime, which uses models, local memory and gated tools to reach optional runtimes and integrations](assets/readme/system-wiring.svg)](documentation/architecture.md)

The **Go backend** serves the API and a verified local UI bundle matched to the executable. SQLite and the vector store keep data on your server. [Architecture guide](documentation/architecture.md)

Messages and mission triggers reach the **agent loop**. It builds context, calls your chosen model, runs allowed tools and reads the results before the next round. **Co-agents** return subtask results. The **vault** holds service credentials. Optional sidecars handle local inference, speech and browser workspaces.

The optional [LLM router](documentation/llm-router.md) can assign different models to different tasks. [Decisions](documentation/decisions.md) classifies ambiguous tasks. Both start disabled.

Shell commands, Python, file writes, network access and remote execution have separate Danger Zone switches. Guardian adds checks. Integrations, channels and workers have their own permissions.

### The gopher has more than one memory drawer

[![Memory retrieval: recent history, core facts, semantic memory and graph relationships feed context assembly; that context joins the current request for the model](assets/readme/gopher-memory-map.webp)](assets/readme/gopher-memory-map.webp)

**History** keeps recent turns. **Core Memory** holds facts you want the agent to remember. **Retrieval** finds related documents and memories, and the **knowledge graph** connects people, places and things. [Insights](documentation/learnings.md) keep their evidence and revisions, so you can [correct a mistake](documentation/memory-corrections.md) when you spot one.

[Memory deep dive](documentation/manuals/en/09-memory.md) · [Co-agents](documentation/manuals/en/15-coagents.md) · [Eggs and Nests](documentation/manuals/en/12-invasion.md)

## What do I need to run it?

**A Linux box with room for a gopher.** A small Debian server, a mini PC or a Proxmox LXC container will do for a native installation.

[![The AuraGo gopher setting up a Linux mini PC beside a Proxmox LXC host, with RAM, an SSD and an optional GPU on the workbench](assets/readme/gopher-hardware.webp)](assets/readme/gopher-hardware.webp)

| Host | Minimum | Suggested |
| --- | --- | --- |
| CPU | 2 cores | 4 cores |
| RAM | 2 GB | 8 GB |
| Free disk | **4 GB** | 20+ GB SSD |

The installer temporarily keeps two copies of the desktop assets. If the temporary files and AuraGo share a disk, allow about 6 GB free during installation and leave space for updates.

The base system runs without a GPU. Local models, speech, media libraries and optional services need room of their own. Video Studio can use hardware encoding when available. For [Docker](documentation/docker_installation.md), plan for at least 4 GB of RAM and 10 GB of disk space.

## Quick start

> [!WARNING]
> **Still a work in progress.** One maintainer, occasional rough edges. Linux comes first. Windows and macOS builds get less testing. Some apps need extra hardware, permissions, providers or downloads.

### Linux

Download the installer and choose **Binary install** for the signed release. The installer verifies the signature and checks the downloaded files. You don't need Go or Cosign for this path.

```bash
curl -fsSLO https://github.com/antibyte/AuraGo/releases/latest/download/install.sh
bash install.sh
```

1. Open the URL printed by the installer. On the same machine this is usually `http://localhost:8088`.
2. Sign in with the generated password, change it and remove `firstpassword.txt` from the installation directory.
3. Finish `/setup` with a local or hosted model. In Agent Chat, try **“Show me the system information for this server.”**

For a feature you saw on `main`, check the [release notes](https://github.com/antibyte/AuraGo/releases) first. The installer offers a separate **Source build** option. Downloading the installer from `main` alone still lets you choose a release binary.

<details>
<summary>Run the installer from the main branch</summary>

```bash
curl -fsSL https://raw.githubusercontent.com/antibyte/AuraGo/main/install.sh | bash
```

</details>

<details>
<summary>Run the published image with Docker Compose on Linux</summary>

```bash
git clone https://github.com/antibyte/AuraGo.git
cd AuraGo
docker compose up -d
```

Open `https://localhost:8443` on the host or substitute your server's address. On first start, get the one-time setup token from `docker compose logs aurago`. Keep that token private. Back up the data volume and its vault key together. [Docker setup and recovery](documentation/docker_installation.md)

</details>

<details>
<summary>Build from source with Go 1.27.5+, Node.js and npm</summary>

```bash
git clone https://github.com/antibyte/AuraGo.git
cd AuraGo
npm ci
node scripts/build-ui-bundles.js
go run ./cmd/assetpack -out deploy -stage assets/web
go build -trimpath -ldflags="-s -w $(cat deploy/web-assets.ldflags)" -o aurago ./cmd/aurago
./aurago --check-assets
```

The PowerShell variant lives in [documentation/web-assets.md](documentation/web-assets.md).

Copy `config_template.yaml` to `config.yaml`. Set a persistent, random 64-character hexadecimal `AURAGO_MASTER_KEY` in your environment or a protected `.env` before running `./aurago`. Keep the key with your backups. [Configuration](documentation/configuration.md).

</details>

Native release updates verify signatures automatically. If an older updater is blocked, follow the [verified repair procedure](documentation/release-signatures.md#existing-installations).

> [!IMPORTANT]
> AuraGo stores its databases locally. **Hosted models and external services receive the data you send them.** Review [permissions and access controls](documentation/security_introduction.md) before exposing your server to the internet.

## More rabbit holes

[English manual](documentation/manuals/en/README.md) · [Deutsches Handbuch](documentation/manuals/de/README.md) · [API](documentation/manuals/en/21-api-reference.md) · [Skills](documentation/manuals/en/19-skills.md) · [Troubleshooting](documentation/manuals/en/16-troubleshooting.md) · [Releases](https://github.com/antibyte/AuraGo/releases)

[Dashboard](documentation/manuals/en/13-dashboard.md) · [Detective](documentation/detective.md) · [Writer](documentation/autor.md) · [SIP](documentation/sip_telephony.md) · [Disk Management](documentation/desktop-disk-management.md) · [System World](documentation/system-world-2.md) · [Punk 3D pet](documentation/desktop-punk-pet.md)

[aurago.org](https://aurago.org/) · [auragobot.de](https://auragobot.de/) · [GitHub Pages](https://antibyte.github.io/aurago-web/) · [AgoDesk for Windows and Linux](https://github.com/antibyte/agodesk)

The executable contains a small recovery/login page. The full UI is a matching,
locally served resource set included by the installer and Docker image.
[Resource packaging and offline installation](documentation/web-assets.md).

Want to tinker? Start with [AGENTS.md](AGENTS.md), follow the build steps above, and test with `go test ./...`.

**Source code: [MIT licensed](LICENSE).** The release binaries link GPL-3.0 code (the WhatsApp stack and a few code-graph scanners), so the binaries we ship are GPL-3.0 combined works ([notices](licences/THIRD_PARTY_NOTICES.md)). Have fun. Mind the permissions.

*The illustrations are hand-inked-style renders. Prompts and provenance are in [assets/readme/imagegen-prompts.md](assets/readme/imagegen-prompts.md).*

<p align="center"><em>Made in Go by one maintainer and a turquoise gopher.</em></p>
