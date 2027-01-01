# Chapter 4: The Web Interface

<p align="center">
  <a href="../images/manual-desktop.webp"><img src="../images/manual-desktop.webp" width="560" alt="AuraGo gopher inside a hand-inked retro desktop with a CRT and tiny windows"></a>
</p>

Chat, Config, Desktop, Missions — separate pages, not a SPA framework. The files come from the **local resource set**, not from `go:embed` of the whole `ui/` tree. Missing set: recovery page.

> Updated: 12 December 2026

Most pages need `web_config.enabled: true`. Navigation reloads the page.

[![Real Virtual Desktop](../../screenshots/desktop.png)](../../screenshots/desktop.png)

```text
┌────────────────────────────────────────────────────────────┐
│ ⚡ AURA  GO    [Header Buttons]              🌙         ≡  │
├────────────────────────────────────────────────────────────┤
│                                                            │
│                      [Main Area]                           │
│                                                            │
│                                                            │
└────────────────────────────────────────────────────────────┘
```

## Table of Contents

1. [The Header](#the-header)
2. [The Radial Menu](#the-radial-menu)
3. [The Chat Interface](#the-chat-interface)
4. [The Dashboard](#the-dashboard)
5. [The Config Interface](#the-config-interface)
6. [Virtual Desktop](#virtual-desktop)
7. [Mission Control](#mission-control)
8. [Looper](#looper)
9. [Invasion Control](#invasion-control)
10. [Responsive Design](#responsive-design)
11. [Tips & Tricks](#tips--tricks)
12. [Troubleshooting](#troubleshooting)
13. [Next Steps](#next-steps)

---

## The Header

The header is identical on all pages and contains:

### Left: Logo
- **AURA** (in accent color) + **GO** (in default color)
- Click opens the chat (homepage)

### Center: Header Buttons (Context-Dependent)
Different buttons appear depending on the page:

**In Chat:**
- `New Session` – Reset chat
- `debug` – Debug pill (clickable to toggle)
- `Agent Active` – Status pill

**In Dashboard:**
- Menu button for the section sidebar (only in windows up to 900 px wide) and the density toggle (**Comfortable** / **Compact**)

**In Config:**
- `Save` – Save changes
- `Restart` – Restart AuraGo

### Right: Global Controls

| Symbol | Function |
|--------|----------|
| 🌙 / ☀️ | Toggle dark/light theme |
| ≡ | Open radial menu |

## The Radial Menu

The radial menu is the main navigation. It opens as a circular menu from the top-right corner.

### Menu Items

| Icon | Name | Description |
|------|------|-------------|
| 💬 | Chat | Main chat interface |
| 📊 | Dashboard | System metrics and analytics |
| ▣ | Desktop | Virtual Desktop with apps, windows and spaces |
| 🚀 | Missions | Automated tasks |
| 📋 | Cheat Sheets | Cheat sheets with markdown and attachments |
| 📁 | Media View | Images, audio, videos and documents with multi-select |
| 📚 | Knowledge Center | Contacts, files, devices, credentials and appointments |
| 🐳 | Containers | Docker containers with logs, inspect and terminal |
| 🧩 | Skills | Manage skills; create, import and test agent skills |
| ⚙️ | Config | Edit settings |
| 🥚 | Invasion | Remote deployment |
| 🔓 | Logout | Sign out (if auth enabled) |

> The **Plans** (`/plans`) and **TrueNAS Storage** (`/truenas`) pages are hidden from the menu but still reachable directly via their URL. The former image gallery now lives at `/media`; `/gallery` redirects there.

### Operation

1. **Click** on ≡ (or anywhere outside to close)
2. **Select** a menu item
3. **The page** switches immediately

> [!TIP]
> On mobile devices, you can also swipe from right to left.

## The Chat Interface

The chat is the most frequently used view.

### Layout

```text
┌─────────────────────────────────────────────┐
│ Header                                      │
├─────────────────────────────────────────────┤
│                                             │
│ 🤖 Hello! 👋                                │  ← Agent message
│                                             │
│ 🧑 Can you help me with Go?                │  ← Your message
│                                             │
│ 🤖 Of course! What would you like to know? │  ← Agent message
│     🛠️ Tool: web_search                     │
│     📄 Search results...                    │
│                                             │
├─────────────────────────────────────────────┤
│ 📎 [Input field                    ] [➤]  │
└─────────────────────────────────────────────┘
```

### Message Bubbles

**Agent Messages:**
- Light/dark background (depending on theme)
- Left-aligned
- Show tool executions

**Your Messages:**
- Colored background (accent color)
- Right-aligned
- Show attachments/files

### Input Area

| Element | Function |
|---------|----------|
| 📎 | Upload file attachment |
| Text field | Type message |
| ➤ / Enter | Send |

**Keyboard Shortcuts:**
- `Enter` – Send message
- `Shift + Enter` – New line
- `Ctrl + C` – During output: Cancel

### Tool Outputs

When the agent uses tools, they are displayed:

```text
🛠️ Tool: execute_shell
   $ ls -la
   
   📁 Output:
   total 128
   drwxr-xr-x  5 user user  4096 ...
```

Click the arrow ▼/▶ to expand/collapse details.

## The Dashboard

The dashboard (`/dashboard`) answers "Is everything OK?" and holds the statistics. A sidebar groups 14 sections:

| Group | Sections |
|-------|----------|
| — | **Overview**: status line, **Needs attention** list and tiles |
| **Agent** | **Personality**, **Memory**, **User** |
| **Knowledge** | **Knowledge graph**, **File sync** |
| **Operations** | **Problems**, **Automations**, **System and services**, **Audit**, **Logs** |
| **Analytics** | **LLM and costs**, **Prompts**, **Tools** |

The status block at the top of the sidebar shows the overall state on every section; badges count attention items, open problems and automation errors. In windows up to 900 px wide the sidebar becomes a drawer behind the menu button. Every section header has a refresh button, and links like `/dashboard#automations` open a section directly.

Details: [Chapter 13: Dashboard](13-dashboard.md)

## The Config Interface

Here you edit the `config.yaml` via a web form.

### Structure

```text
┌─────────────────────────────────────────────┐
│ Configuration                    [Save]     │
├──────────┬──────────────────────────────────┤
│          │                                  │
│ ▶ Server │  Host: [127.0.0.1   ]           │
│ ▶ LLM    │  Port: [8088        ]           │
│ ▶ Agent  │                                  │
│ ▶ Tools  │  [✓] Enable Web UI             │
│ ...      │                                  │
│          │                                  │
└──────────┴──────────────────────────────────┘
```

### Navigation

**Left Sidebar:**
- Categories expandable (semantic buttons with `aria-expanded`)
- **Search** filters sections by title and description; keyboard navigation with arrows and Enter
- **Unsaved changes** pill in the header when any field is dirty

**Main Area:**
- Form fields per category
- Tooltips on hover over field names
- Real-time validation

### Saving Changes

1. **Change values** in the form fields (the unsaved-changes pill appears when something is dirty).
2. Use the **sticky save bar** at the bottom: **Save**, live status text, and disabled state while a save is in progress.
3. Confirm when prompted if you switch sections with unsaved edits (sidebar click, hash change, or browser Back/Forward).
4. **Restart AuraGo** when the UI or docs indicate it (server port, some integrations).

> [!WARNING]
> **Attention:** Leaving a section without saving discards in-memory edits only after you confirm discard in the modal.

## Virtual Desktop

The Virtual Desktop opens workspace-backed apps in AuraGo's browser desktop. It is designed for file work, coding, media editing, and managed Docker apps without leaving the Web UI. Three virtual **Spaces** (taskbar pager, `Ctrl+Alt+←/→`, Spaces overview via `F3` or `Ctrl+Alt+↑`) group windows per workspace; desktop icons, widgets, and gadgets stay global.

### Included Apps

| App | Purpose |
|-----|---------|
| **Files** | Browse the virtual desktop workspace and open files in the right app |
| **Code Studio** | Development environment for a container or an SSH folder: editor with language help, search, Git, terminal, HTML preview and Aura. All about it in [Chapter 50](50-code-studio.md) |
| **CYD Creator** | Design, code and build apps for Cheap Yellow Display boards (ESP32/ESP32-S3): a designer, an agent that writes the code, a Docker build, flashing over Web Serial and updates over Wi-Fi ([Chapter 25](25-cyd-creator.md)) |
| **Terminal** | Workspace terminal with selectable CRT styles (retro tube look); with **Retro-Net** (on by default) also a dialing directory for Telnet BBSes, C64 boards, MUDs and more — see below |
| **Writer / Sheets / Notes / Viewer** | Native DOCX word processor, native spreadsheet, and rich note editor (list, live preview, tags, rich layout), plus a file viewer. The German start menu calls them „Autor", „Tabellen" and „Notizen" |
| **Editor** | Edit text files in the workspace |
| **Pixel** | Layered image editor with masks, blend modes, selections, retouch tools, 84 filters and adjustments, 43 generators, background removal (on the device, or AI models downloaded on demand), a command palette and OpenRaster (`.ora`) projects. Also has the older provider-based AI panel ([Chapter 31](31-pixel.md)) |
| **Video Studio** | Multitrack video editor with keyframes, speed ramps, LUTs, masks, chroma key, a WebGL2 preview and FFmpeg export. Off by default ([Chapter 26](26-video-studio.md)) |
| **Bookshelf** | Library and ebook reader for EPUB, MOBI/KF8, FB2, CBZ, TXT and PDF from local folders, uploads and connected sources ([Chapter 27](27-bookshelf.md)) |
| **Mailer** | Mail client for IMAP, POP3 and SMTP accounts, Google via gog and AgentMail, with background sync ([Chapter 28](28-mailer.md)) |
| **Infra** | The shared homelab map: map, topology and list views with live power readings, filled from explicit source imports; source edits and power actions are optional ([Chapter 29](29-infra.md)) |
| **Zipper** | Browse ZIP archives, extract files into the workspace, and create new archives |
| **Camera / Gallery / Music Player** | Camera capture, gallery, and two music players: the retro „Winamp" player and the full music player: a music library by songs, albums, artists and folders, playlists and favorites, ten 3D visualizers with a cinema mode, synced lyrics, equalizer, sound effects, gapless playback with crossfade, a sleep timer and system media keys |
| **Radio / TeeVee / Noisemaker** | Vintage stereo radio receiver, CRT television for live streams (IPTV); Noisemaker: AI music studio laid out as a workbench – song creation on the left (Simple mode with genre presets or Custom mode with style, lyrics, title and local ACE-Step controls), the library on the right (grid/list, search, favorites, multi-select) and a persistent player bar below with queue, shuffle/repeat, visualizer and a Now Playing view. Window menus (File/Edit/View/Playback) and context menus cover every action. |
| **Synth Studio** | Arrange and record music with synthetic and MIDI instruments in the browser: 120 factory sounds plus a General MIDI bank, a piano-roll editor, a Strudel live-coding mode and WAV, MIDI and stem exports ([Chapter 36](36-synth-studio.md)) |
| **TubeWatch** | Follow YouTube channels without a Google login or an API key: new videos per channel at a glance, optionally with a notification or an LLM-written summary ([TubeWatch](../../tubewatch.md)) |
| **Game Maker Studio** | Isolated offline 2D/3D game creation with a sprite library and asset browser |
| **OpenSCAD / 3D Viewer** | Parametric 3D modeling with preview and an STL viewer |
| **Forma Studio** | Generate 3D models from text prompts, review them in 3D and refine them: the agent writes Forma-Pipe source and the local engine turns it into geometry ([Forma Studio](../../forma-studio.md)) |
| **SVG Magic** | Convert PNG and JPEG images into editable vector drawings (Unlimited-SVG on the server) ([SVG Magic](../../svg-generator.md)) |
| **Layerling** | Local browser CAD editor (projects as `.lyl`; opens STL, OBJ, 3MF, STEP/STP and SVG, exports STL, OBJ, 3MF, STEP and PNG). Optional; agent access off by default — details in [chapter 8](08-integrations.md#layerling-desktop-cad) |
| **Homepage Studio** | Build, validate, and deploy managed website projects. The design picker offers 25 bundled DESIGN.md templates with a preview image each, and one selection applies to one site |
| **Software Store** | Install and operate managed Docker apps: among them Homarr, n8n, Node-RED, Open WebUI, DeepTutor, ByteStash, IT Tools, FileBrowser Quantum, OliveTin, AdGuard Home, Excalidraw, Uptime Kuma, Node64, Stirling PDF, QuakeJS Rootless, RomM, Beszel, Dozzle, Arcane, code-server, Termix, CommandCode, Velxio, OpenSCAD, Ziro Designer, PrintGuard and God's Eye View ([chapter 8](08-integrations.md)) |
| **Docker Manager** | Manage local and remote Compose stacks, inspect live logs and resource usage, open a terminal, and free disk space with **Clean up** |
| **Quick Connect** | Manage SSH, VNC, RDP and serial connections |
| **Network Cameras** | View go2rtc camera streams; person detection with events, zones and arming |
| **Virtual Computers** | Operate Boring Computers machines and workspaces |
| **MeshCore** | Desktop messenger for the MeshCore radio (see Chapter 8) |
| **Phone** | SIP phone in the browser: dial, recents and contacts, calls with keypad, volume and devices, optional phone on the desktop (see Chapter 8) |
| **Live Speech / Agent Chat** | Realtime voice window and desktop chat with the agent |
| **Mission Control / Looper** | Automated tasks and iterative agent workflows |
| **Kaggle** | Explore Kaggle datasets, models, notebooks, competitions, benchmarks and forums, edit notebooks with local Python or run them on Kaggle, and download results into a project ([Kaggle](../../kaggle.md)) |
| **EasyDrag** | Visual editor for flows: triggers and steps that run as missions ([Chapter 24](24-easydrag.md)). Only listed while flows and missions are enabled |
| **Calendar / Todo / People / Pet Picker** | Scheduling, tasks, contacts (KG-enriched), and the animated persona pets (OpenPets) picker |
| **FindIt** | Local inventory for electronic parts, PC components, devices, tools and supplies: item specifications, stock per storage location, project bills of material, CSV import/export, photos and labels ([FindIt](../../findit.md)) |
| **Wikipedia** | Search and read the offline Wikipedia edition installed on this AuraGo: title suggestions and full-text search over the local Kiwix index, with no network access ([Local Wikipedia](../../local-wikipedia.md)) |
| **Chibi Sensei** | Build a dataset for a small language model step by step, check it and train it on Kaggle; the finished GGUF model can be downloaded ([Chibi Sensei](../../chibi-sensei.md)) |
| **Beyond** | Two AI experiments to watch: four AuraGo personalities discuss a topic in a circle, and an agent tries to survive alone on a randomly generated island ([Beyond](../../beyond.md)) |
| **Cheater** | Cheat-sheet manager with Markdown and attachments |
| **WasBas** | BASIC IDE: write, check and run QBasic-style programs; they are compiled to WebAssembly, and projects live in the workspace ([WasBas](../../wasbas.md)) |
| **WasBas Handbook** | The WasBas BASIC handbook as an app: a guided tour of the language, the complete reference and every error explained, with examples that open in the IDE |
| **SystemGuard** | Review Guardian decisions and passively check the AuraGo runtime for security risks ([SystemGuard](../../systemguard.md)) |
| **TurboFlash** | Flash and verify microcontroller firmware over a browser-local connection ([TurboFlash](../../turboflash.md)) |
| **Disk Management** | Inspect server drives and manage mount points ([Disk Management](../../desktop-disk-management.md)) |
| **Calculator / Settings / Log Viewer** | Calculator, desktop settings and a live log tail. **System Info** exists as well: it opens from the desktop context menu, not from the start menu |
| **ECalc** | Electronics formula collection: interactive calculators with schematics, typeset formulas and live results, plus E-series values for resistors. Runs in the browser and needs no setup ([Chapter 32](32-ecalc.md)) |
| **Aura Drift** | Offline 3D racer with a 2D fallback: deterministic tyre physics, eight tracks and cars, seven modes, synthesized sound and optional weapons ([Chapter 33](33-aura-drift.md)) |
| **StarTrader** | Offline space trading game: 64 seeded galaxies, markets, factions at war, missions and the law, 3D flight with a 2D tactical view and a Strudel soundtrack ([Chapter 37](37-startrader.md)) |
| **Galaxa Deluxe / Chess / System World** | Arcade shooter, chess (with agent opponent), and an explorable 3D island that shows your system: terraces above a lagoon, waterfalls, gardens, and seven buildings whose lanterns show the state of their area. Robots live there, and you can walk, ride the tram, fly, sail a race boat to four small islands, play the games hall, and phone from the booth (Live Speech needed). In the Chess 3D view with the living figures, each capture plays a short duel scene of about five seconds. A click on the board or Escape skips it |
| **NASSCAD** | Model parts offline, combine them with Boolean operations and export STL, OBJ or 3MF. Open **OpenSCAD** inside NASSCAD to edit `.scad` files in the browser. Press F5 for a preview or F6 to render the model. |
| **AuraGolf** | 36 low-poly 3D minigolf holes in six worlds for one to four players on the same device, with best scores and a practice mode ([AuraGolf](../../minigolf.md)) |
| **Runenpfad** | A 2D action-platformer with 30 campaign levels across six worlds, world bosses, three stars per level, the Seventh Echo and the Endless Tower, using the Game Maker Studio sprite and sound packs ([Runenpfad](../../runenpfad.md)) |
| **AuraSaga** | Illustrated text adventures: type or click your way through branching stories with several endings, playable without AI |
| **AuraPinball** | Four original 3D pinball tables with physical flippers, multiball, training and local multiplayer ([AuraPinball](../../pinball.md)) |
| **Retro Games** | Browser-playable classics from archive.org — MS-DOS, Internet Arcade, Console Living Room, Commodore 64, Amiga, Apple II, ZX Spectrum and Windows 3.x — in a desktop window, with a local index, favorites and a Hall of Fame ([Retro Games](../../retro-games.md)) |
| **Linux (unkernel)** | A real Linux (Alpine or Debian) that runs in your browser: a kernel compiled to WebAssembly with its own desktop, in a window (one CPU) or in a tab of its own (several CPUs). Its internet goes through AuraGo (public addresses only). The AuraGo agent can run commands in it while its page is open ([Linux (unkernel)](../../unkernel.md)) |
| **Storymaker** | Explainer videos: stage scenes with cartoon people, props and environments, write the narration, pick a voice and music, watch a live preview and export an MP4 with sound, captions and separate audio tracks, then continue in Video Studio (needs FFmpeg and a browser for the export). The Storymaker agent writes the film from a topic, in the app or from chat — see [Storymaker](../../storymaker.md) |
| **Newspaper** | Personal daily edition: server-side research with vetted sources, sections, an archive of all editions, and optional email/Telegram delivery. Each edition is stored as an immutable revision, so later profile edits do not silently change what you read or send ([Newspaper](../../newspaper.md)) |
| **Detective** | Bounded desktop research with adjustable effort, cited reports, and exports. Each case has its own model conversation, evidence, report revisions and activity feed; the research does not land in the ordinary Desktop chat ([Detective](../../detective.md)) |
| **Personal Radio** | Your own radio station: topic and music selection per station, a personal audio library, news, and speech segments ([Personal Radio](../../personal-radio.md)) |
| **RTL-SDR** | Receive-only RTL-SDR stick support: live tuning (analog and DAB+), recordings, schedules, and automatic speech recognition (ASR). The server receives, records and transcribes; the browser provides the controls and speakers ([RTL-SDR](../../rtl-sdr.md)) |
| **RuView** | Wi-Fi sensing (experimental): dashboard, observatory and pose fusion for ESP32 CSI or RSSI, plus calibration, recording and training — walkthrough in [Chapter 30](30-ruview.md), management in [chapter 8](08-integrations.md#ruview-wi-fi-sensing) |
| **Bluetooth** | Manage the server's Bluetooth adapter: scan, pair (with number comparison), connect, trust, remove and make the server visible. Shown only when the server reports an adapter; the integration runs through BlueZ, so on Linux ([Bluetooth](../../bluetooth.md)) |
| **HA Switchboard** | Home Assistant switches as a nostalgic switchboard with silver levers (selected `switch.*` entities only) |
| **HomeDash** | Live dashboards for your home and this server: sensors, switches and system values at a glance ([HomeDash](../../homedash-visual-system.md)) |
| **Tresor** | Browser-encrypted desktop vault: entries (names, notes, files) are stored only as ciphertext in `data/tresor.db`; the server never sees plaintext. Password plus recovery key, revisions, automatic note saving, and locking on close |
| **Launchpad** | Managed URL collections as a desktop app: links with categories and icons (search in the icon catalog, icon download) |
| **God's Eye View** | Store app: a Cesium-based 3D globe in a managed container. The Store setup dialog takes optional provider keys (Vault only) and allowed AuraGo origins; start/stop stays in the Store, the frame starts maximized and grants microphone capability to itself only |

Every app that opens or saves a file uses the same file dialog. It remembers recent folders and each app's last folder, lists your favourites (the same ones as in the file manager), searches the current folder and its subfolders (**Ctrl+F**), and previews images, audio, video and text. Use the arrow keys, Enter and Escape; **Alt+Up** goes to the parent folder. Drop files onto the list to upload them to the folder you are in. Upload fields in apps open the same dialog, so you can choose a Virtual Desktop file or a file from this device.

Noisemaker has AI helpers. **Suggest a song** fills in idea, style, title and lyrics. The lyrics AI menu can write or continue lyrics, make the chorus catchier, shorten them, improve rhymes and flow, add a bridge, or follow your own request. **Check tags** checks the section tags in the lyrics, such as [Verse] and [Chorus], against what the active provider understands (ACE-Step or MiniMax), and **Fix with AI** corrects exactly the problems it found. MiniMax accepts at most 3500 characters of lyrics. Every AI change can be reverted with **Undo** in the undo bar. **Suggest a variation** in the library context menu creates a new take based on a track. The AI helpers use the chat LLM only when you click them.

Deep dives for the newer apps: [FindIt](../../findit.md), [Kaggle](../../kaggle.md), [Local Wikipedia](../../local-wikipedia.md), [Synth Studio](../../synth-studio.md), [AuraGolf](../../minigolf.md), [Retro Games](../../retro-games.md), [TubeWatch](../../tubewatch.md), [Runenpfad](../../runenpfad.md), [AuraPinball](../../pinball.md), [Chibi Sensei](../../chibi-sensei.md), [Beyond](../../beyond.md), [WasBas](../../wasbas.md), [SystemGuard](../../systemguard.md), [TurboFlash](../../turboflash.md), [Disk Management](../../desktop-disk-management.md), [Forma Studio](../../forma-studio.md), [SVG Magic](../../svg-generator.md), [Newspaper](../../newspaper.md), [Detective](../../detective.md), [Personal Radio](../../personal-radio.md), [RTL-SDR](../../rtl-sdr.md) and [Bluetooth](../../bluetooth.md); the setup switches for FindIt, Kaggle and the local Wikipedia are in [chapter 7](07-configuration.md).

#### Homepage Studio: page builder

Open **Page builder** in the Homepage Studio toolbar to edit a site visually, without an agent. Free sections place their elements anywhere on the canvas, with snapping guides and distance labels. The **Blocks** panel holds the elements and a library of 23 ready-made sections. Phone and tablet layouts are automatic until you change them on that device. Unsaved work is kept as a local draft in the browser and offered again after a reload. The complete guide, with the keyboard shortcuts, is in [Managed websites](../../homepage-ledger.md#build-a-website-without-the-agent).

#### Homepage Studio: marking changes in the preview

Select **Annotate page** (pen icon) in the preview toolbar. The button is disabled when no preview is available. AuraGo captures the page at the width of the selected device (1280, 768 or 390 px) and shows it as a still image. Click an element or drag over an area, type what should change and press Enter. An empty comment cancels the mark. Each mark gets a number and appears as a chip above the chat input. You can add up to 20 marks.

Your next message sends the marks along: the agent receives your comments, the numbered crops and the element details (selector, text, attributes, position). You can send marks without typing a message. The sent message lists your comments by number and shows a thumbnail of the marked image.

Use **Page path** and **Recapture** to capture a sub-page. If marks exist, Recapture asks for confirmation and then discards them. **Done** returns to the live preview and keeps the marks as chips.

With the keyboard, Tab and Shift+Tab move between the page's elements, and Enter adds a mark to the focused element. Tab past the last element moves on to **Page path**, **Recapture** and **Done**. Esc closes an open comment box first; a second Esc leaves annotate mode. Delete on a chip removes its mark.

AuraGo captures the local preview and public deployments. Marks are discarded when you change the target. With a deployed target, switching to another site discards them too. Marks are not saved, so reloading the page removes them.

### Free space in Docker Manager

Open **Docker Manager → Clean up** and choose a host. **Unused images** includes downloaded images with tags. A stopped container still counts as using its image. Select individual images or all images on the visible page, review their combined size and confirm removal. Shared layers can reduce the space you recover.

The category picker also offers stopped containers, unused local networks and unused local volumes. Removing a container discards its writable layer and preserves its volumes. To erase a volume's data, select it and type its exact name. Each result shows whether Docker removed the item or why it was skipped. In read-only mode you can review the candidates.

### Retro-Net in the Terminal

**Retro-Net** turns the Desktop terminal into a dialing directory for text services that are still online: Telnet bulletin board systems, Commodore 64 boards, multi-user dungeons, Telehack, an ASCII world map, the Star Wars ASCII animation, the Free Internet Chess Server and a few anonymous SSH games. You pick an entry, the terminal "dials" with a short modem sequence, and the session runs inside the chosen retro terminal style.

- Enabled by default (`virtual_desktop.retronet_enabled`); switch: **Config → Apps & workspaces → Virtual Desktop** → "Retro-Net in the Terminal". It needs an enabled Desktop, and read-only mode disables it.
- Every connection runs through the AuraGo server — service operators see the server's public IP. Telnet is unencrypted: never type a password you use anywhere else (the terminal repeats this reminder after every `CONNECT`).
- The server dials only entries stored in the directory, by ID — never a host or port from the browser — and refuses private/reserved target addresses as well as mail ports (25, 465, 587).
- Session bytes are never logged; the Desktop audit log records each connection attempt, resolved target, result code, duration and byte counts.

Details: the [Retro-Net deep dive](../../retro-net.md) and [chapter 8](08-integrations.md).

### Quick Connect

**Quick Connect** opens SSH terminals, VNC and RDP desktops and serial consoles in one window; a Files tab handles file transfer. The sidebar lists your devices and serial profiles; the main area shows the session.

- **Add a server:** click **+** in the sidebar header, or choose **File → Add Server**. Errors appear at the field that needs fixing; the port must be from 1 to 65535.
- **Find and connect:** press `/` to move to the search field; if the device list is hidden, `/` shows it first. Arrow Down moves into the list, the arrow keys select a row, and Home and End jump to the first and last row. Enter in the search field connects the first matching device, and Enter on a selected row connects that device. While another session is running, Quick Connect asks before ending it; choosing the device of the running session just brings that session back. Escape clears a non-empty search field and closes dialogs.
- **Status bar:** under the session it shows the connection state, the protocol, the target (for example `user@host:22`), the session time once connected and, for SSH, the terminal size. The state reads **Ready**, **Connecting**, **Connected**, **Disconnected** or **Error** for every protocol.
- **Device list and session:** up to 600 pixels of window width (phones and narrow windows), the device list and the session take turns. Clicking a device shows its session. The **Devices** button in the status bar switches between them. In wider windows it shows or hides the list, and Quick Connect remembers your choice. **Ctrl+Shift+L** does the same.
- **Disconnect:** **Disconnect** ends SSH, VNC, RDP and serial connections, also while they are still connecting. The last output stays readable. Quick Connect then offers **Reconnect**, and after a refused sign-in also **Edit**.
- **Terminal (SSH and serial):** right-click the terminal, or use the **Terminal menu** button above it, to open a menu with Copy, Paste, Select All, Find in terminal, text size and Disconnect. These keys work in the terminal:

| Key | Action |
| --- | --- |
| Ctrl+Shift+C / Ctrl+Shift+V | Copy / paste |
| Ctrl+C | Copies when text is selected and clears the selection. Without a selection, Ctrl+C sends the interrupt to the program as usual. |
| Ctrl+Shift+F | Find in terminal |
| Ctrl+Plus, Ctrl+Minus, Ctrl+0 | Larger text, smaller text, default size |
| Ctrl+Shift+L | Show or hide the device list |
| Ctrl+Shift+E | Open the Files tab |
| F5, Ctrl+N | Belong to the program in the terminal, for example `mc` or `htop`. |

In the find bar, **Enter** goes to the next older match and **Shift+Enter** to the newer one. **Escape** closes the bar and returns the focus to the terminal. The text size applies to SSH and serial terminals and is kept in this browser. On a Mac, **Cmd+C** and **Cmd+V** work as in other apps, **Cmd+F** opens the find bar, and **Cmd** with **+**, **-** or **0** changes the text size.

- **Phosphor switch:** the button at the right end of the status bar cycles **Auto → Green → Amber → Ice**. Auto takes the accent colour of the desktop theme; Green, Amber and Ice stay the same in every theme. The choice is saved in this browser, and open terminals change at once.
- **Files tab:** for SSH devices two toolbar buttons switch between the home folder and the whole file system; RDP devices stay with the home folder or share. The system folders `/etc`, `/root`, `/proc`, `/sys`, `/dev`, `/run` and `/var/run` are blocked unless they lie inside your home folder. The tab remembers the last folder per device for as long as the window is open. When a file already exists, Quick Connect asks before overwriting it, once for all files of an upload (with an **Only new files** choice). Uploads run one after another with a progress bar and keep going when you switch tabs or connect another device; each row can be cancelled. Closing the window while files are on their way asks first. A file can be at most 50 MiB, and folders cannot be uploaded or copied.
- **Install Remote Control…:** right-click an SSH device to install AuraGo Remote on it, or update an existing installation. The dialog checks the device over SSH first and shows its system, rights and server address. Details: [Remote Control, Install from Quick Connect](../../remote-control.md#install-from-quick-connect).
- **Connection target:** a device's own IP address or host name always wins. The host stored in a linked credential is used only when the device has no address, and the device name when neither is set, so several servers can share one credential.
- **Sign-in in the terminal:** an SSH device needs no stored password. If none is stored, if the server refuses the stored password or key, or if it asks for a further step such as a one-time code, the terminal asks you. Your input applies to this connection only and is not saved. The Files tab and the Remote Control installation need a stored password or key and cannot answer a one-time code.
- **Credentials:** a VNC credential needs no user name. SSH accepts passwords and private keys without a passphrase; a passphrase-protected or PuTTY key is rejected and never sent to the server as a password.
- **Session limits:** an SSH terminal is closed after `virtual_desktop.remote_idle_timeout_minutes` (default 5) with neither terminal output nor input, so running output such as `tail -f` keeps it open, and after `virtual_desktop.remote_max_session_minutes` (default 60). The server reports the reason before it closes the session.

Serial connections are described in [Quick Connect serial access](../../quick-connect-serial.md).

### Personal Radio

**Personal Radio** is a built-in Desktop app for your own station: imported and/or generated music, themed moderation through the configured LLM, and optional researched news through the active speech output. Four setup pages: **Station** (name, themes, language, moderation style, frequency), **Music** (local, generated or mixed; weighted genres like `Jazz:2` per line, mood, vocals, tempo 30–300 BPM), **News** (off, every 30 or 60 minutes; international, national, regional) and **Operation** (start reserve, rotation, library target, storage and daily limits). Stop a station before changing or deleting its profile. The existing Internet Radio app remains separate.

Details: the [Personal Radio deep dive](../../personal-radio.md) and [chapter 8](08-integrations.md).

### Animated Personas in Live Speech

Webchat and Desktop **Live Speech** share a compact animated persona panel: the selected persona listens, thinks and moves its mouth with assistant playback. Static chat avatars and the existing voice-session controls stay separate. The animations are locally shipped Rive files — one per personality (including butler, silver, manager, commander, professor, vampire, secretary, punk, terminator); `custom` keeps its static image. Asset catalog and runtime contract: the [animated personas deep dive](../../animated-personas.md).

### Widgets

The widget drawer pins widgets such as system monitor, clock, weather, and chat. The optional **builtin-meshcore** widget is hidden by default and shows the latest MeshCore conversations read-only. Further optional widgets: persistent **paper sticky notes** (grid-aligned with a shared width), the read-only **Fritz!Box widget** (connection/WAN status, traffic, devices, and telephony with a pager), the opt-in **printer widget** (status and camera image of the configured 3D printer), and the growing desktop plant **Leafy** (water, fertilize, cut vines). The animated desktop pet (OpenPets) is controlled by the desktop setting `pet.enabled` and mirrors the agent state through animations. A second setting, `pet.always_on_top`, is off by default: the pet then sits below the window layer, and switching it on raises the pet layer above the windows. The pet picker also offers **Punk 3D**, a skinned 3D companion with thirty locally packaged Mesh2Motion movements that follows the pointer and reacts to the agent's work events.

### Software Store Notes

The Software Store uses AuraGo-managed Docker containers. Apps can expose credentials through the Vault, show operation progress, and provide open links for their configured ports. Arcane uses a Docker socket proxy companion for Docker management access. Dozzle and the Beszel agent reach Docker only through read-only socket-proxy companions. These proxies and Arcane's proxy run with all Linux capabilities dropped, starting with their next install or update. Termix includes a `guacd` companion container for RDP/VNC support and also supports SSH and Telnet management from its own Web UI.

A Store **Update** keeps the previous containers, stopped and renamed to `<name>.prev`, until the new version runs. If the update fails, AuraGo restores those containers as they were; after a successful update it removes them.

A failed **Install** removes only what that install created. Data volumes, Vault secrets and workspace files that an earlier uninstall kept stay in place and are used again by the next install. If a container that the Software Store did not create already uses the name the app needs, the install stops before it creates any container and names the container; rename it (for example `docker rename <name> <name>-old`) or remove it, then install again.

### Sounds

UI sounds for the Virtual Desktop are **opt-in** and **off by default**. Open **Settings → Sound** to enable them, pick one of **sixteen** synthesized themes (Crystal, Wood, Analog, Workshop, Water, Amiga, Cyberpunk, Black Gloss, Crazy, Lollipop, Organic, Electronic Dreams, Windows XP, Green Slime, Voxel World, Orbit) or **follow the desktop theme**, adjust master volume, and toggle categories for windows, notifications, navigation, and files/dialogs. Use **Preview** on a theme card to listen without changing your saved selection. Sounds require a normal user gesture in the browser tab before the first playback; they stay silent during session restore and while the tab is hidden.

### Wallpapers

The Virtual Desktop offers **twenty-one still wallpapers** (including Group Shot, Aurora, Midnight, Slate, Ember, Forest, Alpine Dawn, City Rain, Ocean Cliff, Aurora Glass, Nebula Flow, Paper Waves, The Dock, Dimension, Electronic Dreams, Green Slime, Minimal, Orbit, Paper Theatre, Voxel World and Windows XP Bliss) plus four **opt-in animated** wallpapers: **Silk Flow** and **Firefly Dusk** (calm) as well as **Neon Overdrive** and **Fractal Trip** (wild). The default wallpaper is **Group Shot**. The animated wallpapers run as shaders on a dedicated WebGL canvas behind the whole shell, render below device resolution, pause while the tab is hidden, a maximized window covers them, or the screensaver is active, and draw a still frame when the system requests reduced motion. **City Rain** extends the still image with a droplet effect that genuinely refracts the wallpaper (WebGL2 with fallback).

### Screensaver

The Virtual Desktop has an **opt-in** screensaver that is **off by default**. Open **Settings → Screensaver** to enable it, choose the idle time (1 minute to 1 hour) and pick a scene:

- **Deep Sea** – bioluminescent jellyfish and a gliding manta ray in 3D (Three.js with Blender-authored models).
- **Event Horizon** – a ray-traced black hole whose gravity bends starlight around a glowing accretion disk.
- **Northern Lights** – aurora curtains above snowy peaks, mirrored in a still lake.
- **Liquid Ink** – a real GPU fluid simulation swirling glowing ink through the dark.
- **Stardust Clock** – hundreds of thousands of particles assemble the current time and, now and then, the AuraGo logo.
- **Random** – a different scene every time the screensaver starts.

Use **Preview** on a scene card to watch it immediately. The optional clock overlay shows time and date and drifts slowly to protect the display. Any mouse movement, click, key press or touch returns to the desktop; that input is not passed on to the desktop. The screensaver does not lock the session.

It does not start while the browser tab is hidden, a window is in fullscreen, a video with sound is playing, a call is ringing or an embedded remote screen (VNC, container console) has keyboard focus. Rendering adapts its resolution to the GPU, pauses in hidden tabs, releases all GPU resources on wake, and shows a still poster instead of animation when the system requests reduced motion or WebGL is unavailable. The setting applies to the whole installation, like the other desktop settings.

### Themes

- **Chat:** 13 themes, including Ocean, Sandstorm, ThreeDee, the **Black Matrix** theme (a rainy city made of code), the **Dark Sun** theme (an observatory on a lava sea under an endless eclipse), the **Papyrus** theme (an ancient Egyptian painting that comes alive on its sheet), the **8bit** theme (a pixel adventure in which the gopher runs through a landscape whose light follows the time of day), the **Cyberwar** theme (a situation room with a world map, radar and shield), the **Retro CRT** theme (a terminal of 1983 with a picture tube; a knob switches its glow between green, amber and white), the **Galaxy** theme (a research ship at the event horizon of a black hole), and the **Lollipop** theme (a candy valley with a chocolate river, gummy bears and a biscuit train). 8bit, Sandstorm, Papyrus, Dark Sun, Black Matrix, Cyberwar, Retro CRT, Galaxy and Lollipop react to the chat.
  - **Cyberwar** shows a flat world map. Your place is the city of your browser's time zone, which is not transmitted. A sent message leaves as an arc of light, the answer returns as a wave, every tool of the agent gets a green arc, and errors shatter in red on the shield. The strip on the right shows real values: connection, tokens, cost, load, network and the last tool calls. The threat dial rises with failed tools and a lost connection. The cities and attacks on the map are pure animation. With reduced motion the map stands still.
  - **Dark Sun** shows an observatory on a lava sea: a coast of black basalt under a sun that always stays eclipsed, and a gopher titan carrying a giant armillary sphere of bronze. The height and colour of the sun follow your clock, from a copper morning through a white-gold noon and a blood-red evening to a cold night with stars and aurora. When you send a message, the lens catches a ray of the corona and ravens take off. While the agent works, the rings turn, their signs glow, and every started tool lights a fire bowl; a failed one blows a bowl out. The finished answer makes the diamond ring flash. On an error the sun erupts, the sky turns red and ash falls. In quiet times ravens or a comet pass by. With reduced motion the picture stands still, and without WebGL2 a still picture appears.
  - **Black Matrix** shows a rainy city in 2D that consists entirely of falling code. Around the gopher with its umbrella it is real: green dusk, warmly lit windows, puddles. The code also opens wherever you move the pointer. The light and the number of lit windows follow your clock. When you send a message, its letters rise glowing into the code. While the agent works, the code falls faster and an elevated train passes by; every started tool switches on the matching neon sign, and a failed one blows its fuse. When the answer is finished, the code opens and the whole city becomes real for a moment. On an error the power fails until the lights return house by house. In quiet times a cat, people on a walk, a scooter, pigeons, an airship or a thunderstorm come by. With reduced motion the picture stands still, and without WebGL2 a still picture appears.
  - **Sandstorm** shows a painted desert in 2D: dunes glide past in several layers, and the gopher steers a sailing ship through the sand. The light follows your clock, from dawn through bright noon and a glowing evening to a starry night with burning lanterns. When you send a message, the falcon takes off. While the agent works, a wall of storm rises on the horizon, the sails fill and the ship speeds up; every started tool makes a sand dolphin leap, and every successful one lights a lantern. Errors bring lightning and thunder, and the finished answer clears the sky. In quiet times a caravan, a desert whale or a distant ship passes by. With reduced motion the picture stands still, and without WebGL2 a still picture appears.
  - **Papyrus** shows an ancient Egyptian painting in 2D on real papyrus: the Nile with boats, fish and a hippo, pyramids and a temple, and the gopher as a scribe with a cat. The sun barque crosses the sky by your clock; at night the star goddess Nut bends over the land and the lamp burns. When you send a message, an ibis carries it away. While the agent works, the gopher writes hieroglyphs into the columns; every started tool brings a bearer, every successful one leaves an offering, and a failed one breaks its pot. An error knocks over the ink pot, and the finished answer gets a seal. In quiet times a scarab, a crocodile, a flock of ibises or a falcon comes by. With reduced motion the picture stands still, and without WebGL2 a still picture appears.
  - **Ocean** shows a live aquarium behind the chat: a coral reef lit by sunbeams from above, reef fish and a glittering school, a manta, sharks and a turtle that swim past, and now and then a whale shark. Sending a message releases a burst of bubbles that rises from the bottom of the window, and when a streamed answer finishes, a band of light sweeps across the water. While the assistant works, the animals swim up to about a third faster. Reduced motion in the system and missing WebGL2 fall back to a still picture.
  - **ThreeDee** shows two animated robots fighting on a neon sea at night: a mirroring water surface with a glowing grid, from which the letters AURA GO rise from time to time, crystal mountains on the left (teal) and on the right (violet), a ringed planet, aurora and the Milky Way. The white robot floats on one jet, the red one stands on two jets that throw up water; heads and arms move, on the red one the legs too, and the faces change with the situation. They fight with lasers, plasma, rockets, grenades, a continuous beam, shields, teleport, ramming dash, barrel roll, floating mines and burning oil slicks. When you send a message, when an answer arrives or an error occurs, the robots react with a gesture, and on an error the grid also flickers. While you type they look at the chat, and after about a minute without activity they make a truce. Without WebGL, on screens under 768 px and with reduced motion, a still picture replaces the scene.
  - **Soundscape:** a button in the header, next to the speaker button, opens the Soundscape panel. It appears only in themes that have a soundscape, currently Ocean, ThreeDee, Galaxy, Lollipop, Cyberwar, Retro CRT, 8bit, Sandstorm, Papyrus, Dark Sun, and Black Matrix. It is off by default. The panel has the switch and four sliders: Master volume, Atmosphere (the ambient layer), Music and Effects (the sound effects, such as whale songs, the duel sounds of ThreeDee and the chat sounds). The sound goes quiet while speech or other audio plays, and it is silent while the microphone is open or realtime speech runs. It plays in one tab only, the tab you used last. After a reload the browser needs one click or key press before sound may start. The setting is stored in this browser.
  - **Theme optics** gives every theme its own optical backdrop: one shared WebGL layer paints the light of the active theme behind the messages, and both the Web Chat page and the Desktop Agent Chat render it. Each theme only supplies its own recipe (palette, effect, intensity, speed and blend); the Standard theme keeps a plain surface, reduced motion draws a single still frame, and a missing WebGL context leaves the plain surface in place.
- **Virtual Desktop:** **16 themes**. **Standard** (Windows/Ubuntu-style productivity surface with taskbar), **Fruity** (Apple-inspired with dock and topbar), **Amiga**, **Cyberpunk**, **Black Gloss**, **Crazy**, **Lollipop**, **Organic**, **Electronic Dreams**, **Windows XP**, **Green Slime**, **Voxel World**, **Orbit**, **Dimension**, **Giger** and **Minimal**. A theme sets the color scheme, window decorations, taskbar or dock, and the cursor look.

## Mission Control

Scheduled work and prepared prompts — **not** eggs and nests. Those live under [Invasion Control](12-invasion.md).

The app is a two-pane workbench:

- **Left: mission list.** Grouped into *Running now*, *Waiting* and *Missions*. Search, filter (all / manual / scheduled / triggered / flows / errors) and sort (name, last run, next run, priority) live in the toolbar. Hover a row for a quick *Run now* button; right-click for the full menu. Arrow keys move the selection, `Enter` jumps into the details, `Del` deletes. Drag the divider to resize the list, or hide it with `Ctrl+B`.
- **Right: details.** The header shows the mission's state, when it runs and the primary action — *Run now*, *Cancel run* (local missions) or *Remove from queue*. The **Overview** tab shows the task, next/last run, run count, execution settings, the prepared context and the last output (with copy). The **History** tab lists past runs with trigger, duration and result; click a run to read its output. Filter by success, errors or cancelled runs.
- **Editor.** *New mission* (`Ctrl+N`), *Edit* (`Ctrl+E`) and *Duplicate* (`Ctrl+D`) open the editor in the right pane. It has three sections: *Task* (name, description, active), *When to run* (manual, scheduled with a plain-language schedule builder, or one of the grouped triggers with its settings) and *Execution* (priority, local or remote target, lock, auto-prepare, cheatsheets — collapsed unless in use). Fields with problems are highlighted after the first save attempt and clear as soon as you fix them. Unsaved changes are protected when you switch missions or close the window.

The status bar shows how many missions exist, how many are running or waiting, the next scheduled run and whether live updates are connected. Below 720 px width the app switches to a single pane with a *Back to list* button.

Flows from EasyDrag carry the *EasyDrag* badge; for them **Open in EasyDrag** replaces *Edit*, and **New flow** opens EasyDrag ([Chapter 24](24-easydrag.md)).

Details on triggers, schedules, remote execution and the REST API are in [Missions](11-missions.md).

## Looper

Looper is a separate desktop app for a short, goal-driven agent loop. You describe the finished result, the work to do in every round, and how the loop should judge the artifact. An optional finish step can open the file on the desktop.

Each round works on the artifact, then a tool-free review scores the work report. A review that returns no usable score is not counted as score 0: the round is marked "No score", it does not feed the stall check, and three such rounds in a row end the run with an error instead of burning budget. If a work step writes tool-call text instead of a final answer but already produced tool output, the loop keeps that output and continues to review. A failed finish step does not mark a completed loop as failed. The loop stops when the target score is reached, the round limit is hit, the score stops improving, or you pause or stop it.

Pause waits for the current round and says so ("Pausing after this round"); a pause requested during the final round has nothing left to pause. A paused run can be resumed, opened for editing with **Edit loop** and then resumed with your changes, or ended with **End run**, which files it in History as stopped.

While a loop runs, the editor folds into a summary card and the Run view takes the window: a score ring against the target, round progress, the current step, a live clock, token use and cost, a score chart with the target line, and every round as a card that folds away once it is done. When the run ends, a line explains why. Unsaved edits are marked with a dot, survive closing the window as a draft, and switching to another loop asks first. `Ctrl`/`Cmd` + `Enter` starts the loop. The status stream sends only new log entries, so long runs stay light. Failed runs show the error in the Run pane. The last 20 runs stay in History.

Costs are priced with the model rates from the budget settings, the same ones the daily budget is charged with; a model without a configured price is shown as "rough estimate". Looper respects the daily budget: with enforcement set to `partial` or `full` it refuses to start once the budget is used up, and a running loop pauses at the next round boundary instead of overspending. Resume it after the budget resets or once the limit is raised.

The run is checkpointed after every finished round. If the server restarts mid-run, the loop comes back paused with a note ("The server restarted during this run"), the editor shows its settings, and **Resume** repeats the interrupted round. A clean server shutdown during a run behaves the same instead of filing it as stopped. Every run in History keeps the settings it was started with: open it and choose **Load into editor** or **Run again**. Runs saved before that was recorded stay readable but cannot be reused.

Five built-in examples live under `Documents/Looper/` in the desktop workspace: short story, Python tool, research briefing, project README, and flashcards. Save your own loops next to them.

## Invasion Control

For deploying remote agents.

### Concept

- **Nests** = Target servers (where to deploy)
- **Eggs** = Agent configurations (what to deploy)

### Status Indicators

| Badge | Meaning |
|-------|---------|
| 🟢 Running | Agent is running |
| 🟡 Hatching | Starting up |
| 🔴 Failed | Error occurred |
| ⚪ Idle | Ready but not active |

## Responsive Design

The Web UI adapts to different screen sizes:

### Desktop (> 1024px)
- All features available
- Sidebar visible
- Multi-column layouts

### Tablet (768px - 1024px)
- More compact view
- Some sidebars collapse
- Touch-optimized

### Mobile (< 768px)
- Single-column layout
- Radial menu primary navigation
- Simplified input
- Logo text hidden (icon only)

## Tips & Tricks

### Keyboard Shortcuts

| Shortcut | Function |
|----------|----------|
| `Ctrl + K` | Open quick search |
| `Ctrl + /` | Show keyboard shortcuts |
| `Esc` | Close modal, close menu |
| `Ctrl + Enter` | In chat: Send |

### The Address Bar

- `https://localhost/` – Chat (default on fresh installations; without HTTPS `http://localhost:8088/`)
- `/dashboard` – Dashboard
- `/desktop` – Virtual Desktop
- `/missions` – Mission Control
- `/cheatsheets` – Cheat Sheets
- `/media` – Media View
- `/knowledge` – Knowledge Center
- `/containers` – Containers
- `/skills` – Skills
- `/config` – Configuration
- `/invasion` – Invasion Control

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Page stays white | Clear browser cache, press F5 |
| Buttons not responding | Check AuraGo process (`ps aux \| grep aurago`) |
| Font too small/large | Browser zoom (Ctrl + +/-) |
| Mobile view broken | Try landscape mode, use browser app |

## Next Steps

- **[Chat Basics](05-chat-basics.md)** – Communicate effectively
- **[Tools](06-tools.md)** – Learn all tools
- **[Configuration](07-configuration.md)** – Fine-tuning

---

**Previous Chapter:** [Chapter 3: Quick start](./03-quickstart.md)
**Next Chapter:** [Chapter 5: Chat basics](./05-chat-basics.md)
