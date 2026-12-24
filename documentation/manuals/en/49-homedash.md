# Chapter 49: HomeDash — Dashboards for devices and sensors

HomeDash is an app in the virtual desktop. It turns a document into a dashboard: pages of tiles that show sensors, switches and system values — and control them when the source accepts commands. The document lives on the server, not in the browser. Two windows, two browsers and a wall tablet all show the same page, and every value arrives live from the server.

HomeDash runs entirely in the browser. It needs no extra hardware, no port of its own and no Docker container. Two conditions must hold, though: HomeDash itself has to be switched on, and the virtual desktop has to be running. Home Assistant and the server itself are the data sources.

## Opening and enabling

HomeDash is part of the virtual desktop and has no switch of its own in the web interface. Its switches live in `config.yaml` under the `homedash` block; the general rules for configuration are in [chapter 7](07-configuration.md).

| Step | What you do |
| --- | --- |
| 1 | Open the virtual desktop through the web interface. |
| 2 | In the start menu under **Communication** you find **HomeDash**. |
| 3 | Open the app. The home page lists your dashboards. |

The app appears in the start menu only when `homedash.enabled` **and** `virtual_desktop.enabled` are both on. If HomeDash is off, the API answers with the code `homedash_disabled`, and the app shows the notice "HomeDash is disabled".

### Administrator access

HomeDash is an administrator app. The server requires the scope `desktop:admin` for every request to `/api/desktop/homedash/` — a signed-in browser session with administrator rights is enough, an API token has to carry the scope. If the web UI login is switched off, HomeDash stays reachable locally only.

### Two read-only switches

There are two separate write-protection levels:

| Switch | Effect |
| --- | --- |
| `homedash.readonly` | Blocks **every** device command. Dashboards stay viewable, editable and savable. |
| `virtual_desktop.readonly` | Blocks all write access from desktop apps. HomeDash then shows the banner "Read-only desktop: dashboards can be viewed but not changed" and hides create and delete. |

A single widget can be locked as well, when the source does not allow the command. That widget keeps its full strength and gets a lock badge; the state line names the reason.

## The home page

The home page is titled **Dashboards**. If nothing has been created yet, it reads "Create your first dashboard" and offers three ways in:

| Way | What you get |
| --- | --- |
| **Create starter dashboard** | A ready-made system dashboard with CPU, memory, disk, network and uptime of this server. |
| **Empty dashboard** | One empty page. The designer opens straight away. |
| **Home Assistant dashboard** | One page per room with every device HomeDash can control. This option only appears when Home Assistant is available as a source. |

Below that sits **Import …**, which reads an existing document from a file. Once there are dashboards, the same ways are in the menu of the **New dashboard** button.

The list shows per dashboard a miniature of its first page in its own theme, with the name, the theme, the time of the last change and — if the agent saved it — the note "saved by the agent". The pin icon puts a dashboard on the desktop as an icon as well; the bin icon deletes it after a confirmation.

While a dashboard is open, a click on its name in the title bar switches to another one. The **Look** button next to it opens the look panel over the live page, without the edit mode.

## Sources and entities

An entity is a value that a source supplies. Each one carries an id of the form `<source>:<native id>`, for example `system:cpu` or `ha:light.kitchen`. That id appears in the document, in the device filter of the device list and in the API's query string.

Exactly two sources are wired up in this version:

| Source | Id prefix | What comes from it |
| --- | --- | --- |
| **System** | `system:` | The metrics of the machine AuraGo runs on. |
| **Home Assistant** | `ha:` | The entities of your Home Assistant instance. |

The six system entities are built in:

| Entity | Label | Unit |
| --- | --- | --- |
| `system:cpu` | CPU | Percent |
| `system:memory` | Memory | Percent |
| `system:disk` | Disk | Percent |
| `system:net_rx` | Network received | Mbit/s |
| `system:net_tx` | Network sent | Mbit/s |
| `system:uptime` | Uptime | — |

The names of the system entities are translated in the interface; the document and the API keep the English names. There is no history for `system:uptime`.

The configuration also knows the switches for ten further sources — go2rtc, Fritz!Box, MQTT, Docker, Proxmox, 3D printers, Uptime Kuma, AdGuard, TrueNAS and Bluetooth. **These switches have no effect in this version**, because no adapter exists for them. They are reserved for later versions, and for the same reason no dashboard can show them.

### Finding devices

The designer's palette lists devices through the API. It knows four filters: **All areas**, **All kinds**, **All sources** and a search field. The area comes from the Home Assistant entity registry, the kind from the domain of the device (`light`, `switch`, `sensor` …).

## The widget catalogue

The server catalogue knows 24 widget types with 47 variants in total. This version of the interface renders **ten** of them:

| Type | Variants | What you see |
| --- | --- | --- |
| **switch** | pill, rocker, push, tile | A switch, a device with on/off. |
| **light** | slider, fader, dial, tile | A lamp with brightness, colour temperature and colour. |
| **climate** | dial, stepper, scale | Heating, air conditioning, thermostat. |
| **temperature** | numeral, thermometer, comfort | A temperature value, optionally with humidity. |
| **sensor** | numeral, sparkline, icon | Any measured value, optionally with a history. |
| **gauge** | arc, needle, bar, tank | A measured value as an indicator with warning and alert threshold. |
| **select** | segmented, list | A device with options to choose from. |
| **number** | stepper, slider | A numeric value, a dimmer for instance. |
| **action** | button | A scene, a script or a button. |
| **entity** | tile | Any device as a tile. |

The remaining 14 types — among them `binary`, `cover`, `fan`, `lock`, `media`, `chart`, `camera`, `status_list`, `battery`, `room`, `clock`, `heading`, `nav` and `weather` — are described in the catalogue but not drawn yet. A page that uses one of them shows the notice "Not available in this version" in that cell.

## Grid and layout

Every widget sits in a grid of cells. Sizes are given in cells, not in pixels.

| Size | Value |
| --- | --- |
| Columns | 12 (large), 8 (medium), 4 (small) |
| Row height | automatic, or fixed from 48 to 200 pixels |
| Gap | 0 to 32 pixels |
| Automatic cell size | 56 to 180 pixels |
| Pages | at most 12 |
| Widgets per page | at most 120 |
| Widgets per dashboard | at most 400 |
| Document size | at most 256 KiB |

The three column counts are breakpoints: the toolbar calls them **Desktop · 12 columns**, **Tablet · 8 columns** and **Phone · 4 columns**. A layout describes the positions for "large", "medium" and "small". For "medium" and "small" you can store your own arrangement; where it is missing, HomeDash arranges the widgets automatically.

Whether the page scrolls or matches its height to the screen you set under **Size on screen** in the look panel.

## The designer

The edit mode opens with **Edit mode** in the window menu or with Ctrl+E. The view changes from the page to the workbench:

| Area | Content |
| --- | --- |
| **Edit toolbar** | The bar on top: undo, redo, zoom, page switch, save state. |
| **Widgets and devices** | The palette on the left with two tabs: **Devices** and **Widgets**. |
| **Properties** | The inspector on the right with four tabs: **Actions**, **Data**, **Look**, **Options**. |
| **Look …** | A separate panel with theme, colours, spacing, grid, corner rounding and background. |

You add a widget by dragging it from the palette onto the page. Alternatively you pick one in the palette and press the Enter key; **Ctrl+V** pastes copied widgets.

The palette shows a small live preview for every widget type. In the **Devices** tab you find the real entities of your sources; drag one onto the page and HomeDash creates the matching widget — a dimmable lamp becomes a slider, a switch becomes a tile.

### Selecting and editing

| Action | Effect |
| --- | --- |
| Click | Selects a widget. |
| Shift or Ctrl/Cmd click | Adds a widget to the selection or removes it. |
| Drag with the mouse button held | Marks an area. |
| Escape | Clears the selection. |
| Drag at an edge | Changes the size; the resize handles sit on the tiles. |

In the inspector you set per widget: title, icon, variant, theme, numeric ranges, warning and alert threshold, decimal places, history range, the actions on tap and on hold, and a confirmation for sensitive commands.

### Keyboard shortcuts

| Shortcut | Effect |
| --- | --- |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z, Ctrl+Y | Redo |
| Ctrl+A | Select all widgets on the page |
| Ctrl+E | Switch edit mode on and off |
| Ctrl+Alt+Page Up / Page Down | Change page |
| Escape | Selection, then drawer, then leave edit mode |
| Delete | Delete the selection |

### Saving

Every change goes into a queue and is saved in batches. The bar on top shows the state:

| Display | Meaning |
| --- | --- |
| **Saved** | Everything is on the server. |
| **Saving …** | The save is running. |
| **Retry now** | The attempt failed; the app retries by itself. |
| **Changed elsewhere** | Another window or the agent saved the dashboard in between. A dialog offers "theirs" or "mine". |
| **Not saved: read-only** | The desktop is read-only or HomeDash is set to `readonly`. |

An open dashboard can only be edited in one window. If a second window opens the same dashboard, it shows the note "Being edited in another window" and links to it.

## The look

The look panel works on the whole dashboard, not on single widgets. Open it with **Look** in the title bar or in the edit mode. Every change shows at once and is saved automatically; when you open the panel from the title bar, **Reset** brings back the look you found. The panel is split into four areas:

| Area | Setting | Values |
| --- | --- | --- |
| **Theme** | The style of the surface | eight themes, see below |
| **Colours** | Colour mode | Automatic, light, dark, desktop colours, custom |
| **Colours** | Accent, surface tint, brightness | only visible with "Custom" |
| **Surface** | Background | Theme, solid, gradient |
| **Surface** | Corner rounding | 0.5 to 1.5 as a factor on the base value |
| **Grid** | Spacing | Compact, Balanced, Spacious |
| **Grid** | Size on screen | Scroll, Fit to screen |
| **Grid** | Row height | Automatic, or fixed from 48 to 200 pixels |
| **Grid** | Close gaps on this page | a switch: the widgets move up into empty space |

### The eight themes

| Theme | Character |
| --- | --- |
| **Glass** | Clear glass panes with soft light in front of a calm gradient |
| **Aurora** | Dark panes with a light edge in front of northern lights |
| **Minimal** | Paper and ink, fine lines, no shadows |
| **Blueprint** | A technical drawing on blue film, values in pencil yellow |
| **Tactile** | A device front with knobs, rocker switches and lit displays |
| **Clay** | Round, matt shapes in pastels, one colour per kind of widget |
| **Instrument** | A cockpit display with segment digits and glowing arcs |
| **Deco** | Lacquer and brass with stepped corners |

Each theme brings its own colours for light and dark. **Automatic** follows the desktop, **Light** and **Dark** fix the brightness. **Desktop colours** takes surfaces and accent from the desktop theme, **Custom** computes a palette from your accent and the surface tint. If you pick another theme while **Desktop colours** is set, the colour mode changes to **Automatic** so that you see the colours of the theme.

Dashboards from earlier versions keep their colour mode, so their colours do not change.

The design rules of the themes are in the [deep dive on the visual system](../../homedash-visual-system.md).

## The kiosk mode

HomeDash has a wall mode in view: a tablet on the wall shows a dashboard full screen, without anyone sitting at a computer. There is a separate `homedash.kiosk` block for it, with pairing, a device limit and expiry.

**The kiosk mode is not usable in this version.** The building blocks are on the server — the store knows pairing codes, devices and tokens, the command check knows the permitted set of a device, and every dashboard carries a kiosk block with start page, idle dimming and page rotation. But there is neither a public page nor an API route for it, and the dashboard document only holds the settings as a preview. Do not switch `homedash.kiosk.enabled` on: it opens no page.

## Home Assistant

HomeDash talks to Home Assistant over the websocket interface. The adapter reads states and the entity registry, and it sends typed service calls for commands. The access uses the same integration as the rest of AuraGo:

1. Open **Config → Smart home & devices → Home Assistant** and enter URL and long-lived access token; the setup is in [chapter 8](08-integrations.md).
2. Leave `homedash.sources.home_assistant.enabled` on.
3. Set `homedash.sources.home_assistant.control` to `true` if HomeDash should not only show but also switch and dim.

If the token is not in the vault, or the URL is empty, the source does not start. An unreachable or incompletely configured URL makes the source report itself as unavailable — the interface then shows the banner "Home Assistant is not reachable".

When the websocket connection fails, HomeDash falls back to the REST interface and polls every `poll_seconds` seconds. That only works while the instance answers REST requests; after that HomeDash tries the websocket again.

If your instance blocks services or runs a read-only integration, HomeDash follows those rules: a device whose service is not allowed loses the matching capability and cannot be controlled. The widget stays visible.

### The Home Assistant dashboard

The **Home Assistant dashboard** option creates one page per area automatically. Each page holds the devices that Home Assistant reports and that HomeDash may control, in a fixed order: lights, switches, input booleans, scenes, scripts, buttons, select fields and numeric values. Each page holds 24 devices.

If Home Assistant reports no device that HomeDash can control, the dashboard stays empty and the app says "Home Assistant has no device that this dashboard can control."

## Live data over SSE

HomeDash keeps a permanent connection to the server — a server-sent-events stream. The browser sends its wishes in it, the server sends changes.

| Frame | Content |
| --- | --- |
| `hello` | The start of the stream with the stream id, the protocol version and the limit for entities per stream. |
| `snapshot` | The full state of the requested entities, plus the state of the sources. |
| `entity` | New entities that joined the catalogue. |
| `state` | Changed values. |
| `removed` | Entities that no longer exist. |
| `source` | The state of a source: ready, degraded or unavailable. |
| `dashboard_changed` | A dashboard was saved. |
| `hb` | The heartbeat; the server sends it every 15 seconds. |
| `revoked` | The server ends the stream, for example because the session expired. |

The browser sends its subscription list 250 milliseconds after the last change. It is always replaced in full, never extended. If the server rejects an id, that entity stays unknown.

If the connection drops, the browser reconnects on its own — after 1, 2, 4, 8, 16 and 30 seconds, each with a little jitter. Until then the interface shows **Connecting…** and then **Offline**; the last known values stay on screen and are marked as stale.

A window subscribes only to the entities it currently shows, and only while it is visible. When you change the dashboard or close the window, the subscription drops after 30 seconds.

## Commands

A widget that has a capability can control the device. The path from click to device is long, and every stage can stop the command:

1. The interface checks that the entity is available, known and not locked.
2. The server checks the order: Is HomeDash on? Is the desktop read-only? Is `homedash.readonly` set? May the source control? Is the capability allowed?
3. If the command needs a confirmation, the server answers with `409 confirmation_required`. The widget then counts down for four seconds and expects a second click.
4. After that the limits apply: at most `commands_per_minute` commands per session or device, at most four running commands per source, and for continuous values such as brightness or colour at most one intermediate value every 1250 milliseconds.
5. The server sends the service call and reports with `202 Accepted` that the command was accepted. The new state arrives over the live stream.

Until the new value arrives, the interface shows the expected state at once, and after 250 milliseconds the note "Sending…". Once the server confirms the value, a tick appears for 600 milliseconds. If no confirmation arrives within eight seconds, the display rolls back and the state line reads "Not confirmed by the device".

### When a command is refused

| Answer | What you see |
| --- | --- |
| `read_only` | The widget is locked; the state line names the reason, the interface stays usable. |
| `desktop_readonly` | As above, and in addition the whole app switches to the read-only state. |
| `confirmation_required` | The widget counts down and waits for the second click. |
| `rate_limited` | "Too many commands, try again in a moment." |
| `source_unavailable` | The source is not reachable; the command was not sent. |
| `command_failed` | The source refused the service. |
| `entity_not_found` | The entity no longer exists. |

### Operating with the keyboard

| Element | Keys |
| --- | --- |
| Switch, lamp (on/off) | Space or Enter toggles |
| Slider (brightness, numeric value) | Arrow keys set, Page Up/Down by 10 percent, Home/End to the ends |
| Segmented selection | Arrow keys change, Enter selects at once |
| Select list | Enter opens, arrow keys choose, Escape closes |
| Stepper | Arrow keys, Page Up/Down, Home/End |
| Action button | Enter or Space |

For lights, a long press (or Shift+Enter) opens the detail sheet with brightness, colour temperature, colour and effect. Long presses on other devices do nothing.

## Configuration

All switches live in `config.yaml` under `homedash`. HomeDash has no page of its own in the web UI configuration in this version.

### The main switches

| Switch | Default | Range | Effect |
| --- | --- | --- | --- |
| `homedash.enabled` | `true` | — | HomeDash runs. Without this switch the API answers with `homedash_disabled`. |
| `homedash.readonly` | `false` | — | Blocks all device commands. |
| `homedash.agent.access` | `write` | off, read, write | Sets how far the agent may use HomeDash. |
| `homedash.kiosk.enabled` | `false` | — | Wall display — without effect in this version. |
| `homedash.kiosk.max_devices` | `10` | 1–100 | Paired displays in total. |
| `homedash.kiosk.pairing_ttl_minutes` | `15` | 5–60 | Lifetime of a pairing link. |
| `homedash.kiosk.device_ttl_days` | `0` | 0 or 1–3650 | 0 means: until revoked. |
| `homedash.kiosk.allow_control` | `true` | — | `false` turns every display into a display-only device. |

### Limits

| Switch | Default | Range | Effect |
| --- | --- | --- | --- |
| `homedash.limits.max_dashboards` | `50` | 1–500 | Dashboards in total. |
| `homedash.limits.max_streams` | `32` | 4–128 | Open desktop streams. |
| `homedash.limits.max_kiosk_streams` | `16` | 1–100 | Open display streams. |
| `homedash.limits.max_subscriptions` | `300` | 50–1000 | Entities per stream. |
| `homedash.limits.commands_per_minute` | `60` | 10–600 | Commands per session or display. |

### History

| Switch | Default | Range | Effect |
| --- | --- | --- | --- |
| `homedash.history.ring_points` | `360` | 60–2880 | Points per entity in memory. |
| `homedash.history.ring_entities` | `500` | 50–5000 | Entities with history in memory. |
| `homedash.history.sample_seconds` | `60` | 10–600 | Distance between two points. |

The history lives in the server's memory and is gone after a restart. For Home Assistant the older values come from Home Assistant itself, as far as the adapter offers them.

### Sources

Every source has a switch of its own. The switch of the source must be on **and** — for Home Assistant — the integration itself must be on:

```yaml
homedash:
  enabled: true
  readonly: false
  sources:
    system:
      enabled: true
      poll_seconds: 5
    home_assistant:
      enabled: true
      control: true
      poll_seconds: 5
```

`poll_seconds` applies only when HomeDash falls back to the REST interface; over the websocket the values arrive immediately. For `system` the default is 5 seconds (2–60), for `home_assistant` likewise 5 seconds (2–60).

### Where the data lives

The dashboards live in `homedash.db` in the data directory of the AuraGo instance — the same file as the other SQLite stores. Every dashboard keeps its revisions; the last 20 and the approved revision are retained, older ones fall away.

## Limits and known restrictions

You should know these points before you build a wall display or an automation around HomeDash:

- **The kiosk mode is not finished.** There is neither a page nor a route for it. The switches under `homedash.kiosk` have no effect.
- **Ten of the twelve sources are missing.** Only system and Home Assistant are wired up. The other switches do nothing.
- **Fourteen widget types are missing.** The catalogue knows them, the interface does not draw them. Affected cells show "Not available in this version".
- **The agent has no access.** `homedash.agent.access` is checked and stored, but in this version there is no tool with which the agent could edit HomeDash.
- **The history lives in memory only.** After a server restart it is gone. For lasting histories you need Home Assistant or a history of your own.
- **One dashboard, one editor.** An open dashboard can only be edited in one window.
- **The camera view is not implemented.** The API can deliver a single image, but there is no camera widget in the interface.
- **History knows only a few domains.** There is history data for sensors, numbers, input numbers, switches, input booleans and binary sensors. Climate entities advertise a history capability but return no values yet.
- **Home Assistant decides what may be controlled.** Blocked services, a read-only integration or a missing permission take the capability away from the widget — it stays visible.
- **The command limit counts per session.** Several open windows share the account of the session; they do not each have their own.

## Troubleshooting

| Symptom | Cause and remedy |
| --- | --- |
| HomeDash is missing from the start menu | `homedash.enabled` or `virtual_desktop.enabled` is off. Switch both on. |
| "HomeDash is disabled" | The same, here reported by the API. |
| No values, but the page is there | The source is not reachable. Check the banner and the reachability of Home Assistant. |
| "Home Assistant is not reachable" | URL or token missing, or the instance does not answer. Check the integration. |
| A widget shows "Not available in this version" | The type is in the catalogue but not drawn yet. Choose another type. |
| The widget cannot be operated | The capability is missing or the source blocks the command. The state line names the reason. |
| The click does nothing | The device is read-only or locked. See the two read-only switches above. |
| The command has to be clicked twice | The command counts as sensitive and asks for a confirmation. The countdown runs for four seconds. |
| "Too many commands, try again in a moment" | The limit `commands_per_minute` is reached. Wait a moment. |
| "Changed elsewhere" | Another window or the agent saved. Decide in the dialog which version counts. |
| The values stay put and are marked stale | The live stream has dropped. The interface reconnects on its own. |
| After a restart the history is empty | The history lives in memory only. |

## References

- [Chapter 4](04-webui.md) — the virtual desktop and the app overview
- [Chapter 7](07-configuration.md) — the configuration of the AuraGo instance
- [Chapter 8](08-integrations.md) — the Home Assistant integration
- [Chapter 14](14-security.md) — administrator rights, the vault and read-only modes
- [Chapter 21](21-api-reference.md) — the desktop API and its rights
- [HomeDash (deep dive)](../../homedash-visual-system.md) — the eight themes, the colour tokens and the design rules

---

**Previous Chapter:** [Chapter 48: TurboFlash](./48-turboflash.md)
**Next Chapter:** [Chapter 50: Code Studio](./50-code-studio.md)
