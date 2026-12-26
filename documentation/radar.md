# Radar (LAN Discovery & Device Inspector)

**Radar** is AuraGo's built-in Virtual Desktop network scanner and device inspector. It performs multi-source LAN discovery and protocol fingerprinting with two scan depths (**Quick Scan** and **Deep Scan**), live views of the results, SQLite scan history, and read-only agent integration via `network_radar`.

## Capabilities

- **Quick Scan (`quick`)**: ARP/NDP neighbor cache parsing, ICMP/TCP ping sweep, Avahi/mDNS & UPnP/SSDP discovery, reverse DNS, and top 28 homelab/common TCP ports (~5–12 s).
- **Deep Scan (`deep`)**: Extended TCP port profiles (`homelab_250`, `top_1000`, or `custom`) plus key UDP probes, HTTP/HTTPS metadata & title extraction, TLS certificate inspection (self-signed, expired, expiring soon), SSH banner reading, unauthenticated SMB2/NTLM challenge metadata, NetBIOS NBSTAT, WS-Discovery/ONVIF, NTP, and opt-in read-only SNMPv2c (`public`).
- **Single-Host Tools**: Targeted **Deep Probe**, bounded 10-sample **Live Ping** with RTT sparkline, confirmed **Wake-on-LAN**, **Quick Connect** handoff, and safe unverified **Add to Inventory** (`protocol=none`).
- **Views**: Radar Scope, Topology, Cards and Table over the same device list. See [User interface](#user-interface).
- **Device dossier**: Actions, live ping, and four tabs for one device, including your own label, notes, and trusted flag. See [Device dossier](#device-dossier).
- **Exports**: Client-side JSON, CSV, and Markdown reports. CSV cells that start with `=`, `+`, `-`, `@`, a tab, or a carriage return are prefixed with an apostrophe, so spreadsheets do not run them as formulas. Markdown cells escape Markdown syntax and replace control and bidirectional characters with spaces.

## User interface

Radar shows, from top to bottom, the command deck, the banners, the status strip and the filter bar. Below them is the workspace: the main view (radar scope, topology, cards or table) and the side panel (the device dossier, or the network overview when no device is selected).

### Command deck

- **Context line** under the title: the subtitle before the first scan; after a scan the subnet, the device count and the age of the run (refreshed every 30 seconds); while scanning the phase and percent; while cancelling the cancelling text.
- **Target**: a subnet select with the detected interfaces (name, CIDR, host count) and a custom CIDR entry. The CIDR field appears only for the custom entry.
- **Quick / Deep**: the scan mode. Each button has a hover text that says what the scan covers and how long it typically takes.
- **Options** (Deep mode only): port profile (Homelab 250, Top 1000 or Custom), custom ports (Custom profile only), speed (polite, balanced or fast), and an opt-in SNMP checkbox. SNMP uses the default community string; use it only on your own network.
- **Start / Stop**: Start runs a scan with the selected target and mode. While a scan runs, Stop takes the place of Start. While the cancel is pending, Stop shows the cancelling text and is disabled.
- **History**: select a stored scan to load it. Each entry shows the start time, the mode, the device count, and whether the run was cancelled or failed.
- **Delete scan**: deletes the loaded stored scan after confirmation. Disabled while a scan runs, when no stored scan is loaded, and in read-only mode.
- **Export**: JSON (complete scan data with ports and findings), CSV (one row per device) or Markdown (readable report). Text cells are escaped as described under [Exports](#capabilities). Export needs a loaded scan. When the desktop save dialog is available and the desktop is not read-only, the file is written to a path you choose. Otherwise the browser downloads the file.

On phone widths the target, mode, options, history, delete and export controls move into a drawer that opens with the more button below the deck row.

### Banners

- **Errors** name the failed action in their title (load, scan, probe, ping, Wake-on-LAN, export, delete, metadata or inventory), then give a readable sentence. Load errors have a Retry button. Errors are dismissed for the session.
- **Docker notice**: shown when the server reports limited Layer-2 visibility (see [Docker Networking](#docker-networking)). The summary expands on demand. Dismissing it is remembered per network mode.
- **Read-only notice**: shown when the desktop is read-only. It is dismissed for the session.

### Status strip

- **While scanning**: six phase steps (ARP, ping, discovery, ports, deep, correlate). Completed steps show a check mark and the active step is highlighted. A progress bar shows the percentage, and a ticker shows the host and probe that are being checked.
- **After a scan**: one line with the mode, the result (completed, cancelled or failed) and the finish time.
- **KPI tiles**: Devices, New, Alerts, Targets, Open ports and Elapsed. Devices, New and Alerts are buttons that filter the device list to all devices, new devices or devices with alerts. Click the active tile again to clear the filter. Zero values are dimmed. The other tiles only show values.

### Filter bar

- **View switch**: Radar Scope, Topology, Cards and Table. Below 640 px the labels are hidden and only the icons remain.
- **Search**: matches names, custom labels, IP and MAC addresses, vendor, category id, OS guess, notes, inventory name, FRITZ!Box interface, host names, discovery sources, ports, services, banners, HTTP titles, TLS subject, mDNS, UPnP, SMB, NetBIOS and SNMP text. Every word you type must match. The token `category:<id>` (for example `category:nas`) matches the category id exactly and combines with other words. Press `/` or Ctrl+F to focus the search field.
- **Facets**: All, New, Changed, Web UI, SSH / Remote, IoT / Smart Home, Server / NAS, Alerts, Unknown and Offline. Only one facet is active at a time, and each shows its count. Facets with a count of zero are dimmed. Web UI matches web ports such as 80, 443 or 8006 and devices with HTTP service data. SSH / Remote matches ports 22, 23, 3389, 5900, 5985 and 5986. Server / NAS matches server, NAS, router, network switch and VM or container categories.
- **Sort**: in Cards, a sort field and a direction button. In Table, the column headers. Both use the same sort state.
- **Count**: the number of visible devices and the total, for example `12 / 26`.
- **Side panel toggle**: shows or hides the side panel. The setting is remembered.

### Views

#### Radar Scope

- A radar display with the devices as blips in their category colour. The sweep turns faster while a scan runs. A gateway has a double ring, an offline device a dashed ring, a new device a pulsing ring, and a device with an alert a halo with a warning mark. This host has a centre marker labelled "This host". A device flashes when a scan discovers or updates it.
- **Layout** (top left): Latency Rings, where the rings mark 1, 5, 25 and 100 ms, or Category Sectors, which give each category a sector with its count on the rim.
- **Palette** (top right): Emerald, Cyan, Amber, or Theme, which follows the accent colour of the desktop theme. The stage is dark in every theme.
- **Sound** (top right): short local tones when a scan starts its sweep, when a device is discovered, and when a scan completes. Sound is off by default and the setting is remembered. Browsers start audio only after a click or key press in the app.
- **Legend** (bottom left): the categories present with their counts and a symbol key. The legend starts collapsed on narrow stages. Its state is remembered.
- **Zoom** (bottom right): zoom out, the zoom level (click to reset), zoom in, and fit.
- **Pointer**: hover shows a tooltip, click selects the device, drag pans, the wheel or a pinch zooms at the pointer, and a double-click resets the view.
- **Scan target**: while a scan runs, the device being checked is marked with corner brackets, a dashed line from the centre, and a label with the current probe step.
- **Large networks**: above 120 visible devices, only the selected, hovered, cursor, gateway, new and alert devices are labelled until the zoom reaches 180 %. Labels are placed again when a pan or zoom gesture ends, not on every frame.

#### Topology

- Devices are shown as nodes around a central hub, with curved links. Wired links are solid. Wireless links are dashed; Radar detects them from the FRITZ!Box interface name.
- **Link filter** (top left): All links, Web UIs, SSH / Remote, Smart Home / IoT, or Alerts. Nodes that do not match the filter are dimmed.
- Nodes can be dragged. Pan, zoom, tooltip, selection and keyboard behave as in Radar Scope, and a double-click resets the view. Above 120 visible devices, only the selected, hovered, hub, this host, new and alert devices are labelled until the zoom reaches 180 %.

#### Cards

- One card per device with the name, IP address, vendor, latency with a quality indicator, the category, state chips (this host, gateway, new, changed, trusted, alerts) and up to three open ports. Offline devices show an offline chip instead of the latency.
- Click selects a device. Arrow keys move the focus between cards, Home and End jump to the first and last card, and Enter or Space selects the focused card.
- Right-click (or the keyboard context-menu key) opens a menu with Open Web UI, Live Ping, Deep Probe, Copy IP and Copy MAC, when the desktop provides context menus.

#### Table

- Columns: Device, IP, MAC, Category, Latency, Ports, Sources and Status. Click a header to sort by that column and click again to reverse the order. Sources cannot be sorted. Narrow panes hide the less important columns first.
- Click or Enter or Space selects a row. ArrowUp and ArrowDown move between rows, and Home and End jump to the first and last row.

### Device dossier

The dossier opens when you select a device. Select the same device again to keep it open. Close it with the close button or with Escape.

- **Header**: name, IP and MAC with copy buttons, a status line (online with latency, or offline; number of discovery sources), and state chips.
- **Actions**:
  - **Open Web UI** (primary, when the device has a web port): opens the device's `http` or `https` address in a new tab. Only a dotted-quad IPv4 address with octets 0–255 is used; IPv6 addresses and host names are never opened.
  - **Deep Probe**: scans this device with the port profile, custom ports, speed and SNMP settings from the deck, then updates the device.
  - **Live Ping**: sends 10 samples and shows the result in the ping panel.
  - **Monitor** opens this device’s monitor settings. Open it again to change them.
  - **Wake-on-LAN** (when the device has a MAC address and is not this host): sends a magic packet after confirmation. The button shows "Sent" for a few seconds.
  - **Quick Connect** (when a remote-access port is open: SSH, Telnet, RDP, VNC or WinRM): opens the Quick Connect app for the device.
  - **Add to Inventory**: adds the device to the AuraGo inventory as an unverified entry.
  - **More**: Copy IP, Copy MAC and Copy JSON.
- **Live ping panel**: a sparkline with one dot per answered sample. A lost sample is drawn as a cross on the baseline. Below the chart: min, avg, max, jitter and loss.
- **Overview tab**: identity (vendor, category, OS, TTL, latency, inventory name, infrastructure node), a confidence meter from 0 to 100, the discovery sources as readable chips, and **Your notes** (custom label, notes, trusted switch and Save). Save is enabled once something has changed.
- **Ports & Services tab**: one row per open port with the service, product and version, the banner or HTTP title and status, and TLS details with warnings for self-signed and expired or expiring certificates. Web ports have an Open button.
- **Protocols tab**: mDNS, UPnP, SMB, NetBIOS, WS-Discovery, NTP and SNMP details, for the protocols that answered.
- **Security & History tab**: security notes with severity icon, title and detail, followed by the history (first and last seen, changes since the previous scan).

Edits in **Your notes** survive re-renders, such as live updates, tab changes and probes, until you save them or close the window.

### Device monitors

Select a device and choose **Monitor**. Set how many seconds Radar should wait after the first missed reply. The default is 60 seconds. Choose one or more actions under **Device unreachable** or **Reachable again**. You can use different actions for each event or leave either section empty.

- Pick any combination of configured notification channels. Each channel uses its existing recipients. Telnyx SMS may incur charges. Set the reminder interval in minutes to repeat only outage notifications. Zero disables reminders.
- **Activate agent** starts one background run per selected transition. Add an optional instruction for each event. This uses the agent’s usual permissions and model budget. The separate read-only `network_radar` tool keeps its own access policy.
- **Start EasyDrag flow** lists eligible entry points of enabled, published flows. Manual entries use their published inputs. An **App event** entry for **Radar · Device unreachable** or **Radar · Reachable again** receives the observation. See the [EasyDrag guide](manuals/en/24-easydrag.md).

For example, set a 60-second delay for a NAS, choose a notification and a diagnostic flow for an outage, then choose a recovery flow for its return. A 15-minute reminder repeats the notification alone. A brief interruption that clears before the confirmation check triggers nothing.

The AuraGo server checks immediately and normally every 15 seconds, with a check at the confirmation deadline. Closing Radar leaves checks running. The first successful reply arms the monitor silently, even when the device was offline at setup. A local probe error shows **Unknown**. It clears an unconfirmed outage and leaves a confirmed one open. The reported duration starts at the first missed reply.

Radar can follow a stable MAC address when a scan or local neighbor table reveals the new address and a live response confirms that identity. Across a routed network or a Docker bridge the required MAC may be invisible. Devices without a stable MAC stay bound to the displayed IP. A DHCP reservation helps avoid address reuse.

Open **Device monitors** on the command deck, or in the scan settings on a phone, to see all monitors even without a current scan. Pause suspends checks and new actions. Resume checks the device again. **Event history** shows times, duration, delivery results and EasyDrag run IDs. Unconfirmed attempts interrupted by restart are marked unknown. Removing a monitor also removes its event history and keeps the device in Radar.

### Network overview

Shown in the side panel when no device is selected. It is built from the devices of the current scan:

- **Device mix**: a bar per category. Click a category to filter the list to it (it sets the `category:` search token). Click it again to clear the filter.
- **Needs attention**: up to six devices with security notes, the most severe first. Click selects the device.
- **New and changed**: up to six devices that are new or changed since the previous scan. The section is hidden when there are none.
- **Response times**: device counts in the buckets below 1 ms, 1–5 ms, 5–25 ms, 25–100 ms and above 100 ms.

Before the first scan the overview says that devices appear as soon as the scan reports them.

### Side panel and layout

On wide layouts the side panel sits beside the main view. The panel toggle hides it. A selected device shows its dossier. With no device selected, the overview is shown when the app is at least 1100 px wide or when you have turned the panel on.

### States

- **First run**: a card with Quick and Deep start buttons and the detected subnet, shown when there is no scan result and no device yet.
- **Loading**: a spinner until the first state answer arrives.
- **Load error**: the error message, an optional short error code, and a Retry button. The banner is not repeated.
- **Radar switched off**: the workspace shows that Radar is turned off, with the setting path (Config > Virtual Desktop > Radar). All scan controls are disabled.
- **Scanning**: results update live, and Stop replaces Start.
- **No devices**: after a finished scan without devices, the stage says so. With the Docker notice it adds a hint.
- **No match**: when the search or facet hides every device, the stage and the cards or table say so. Clear filters restores the full list.

### Read-only mode

Monitor settings are locked and monitoring work stops while Desktop is read-only. You can still view monitors and their history. Disabling Desktop or Radar also suspends the checks.

When the desktop is read-only, the controls for the following actions are disabled and their tooltip explains why: Start, Delete scan, Deep Probe, Live Ping, Wake-on-LAN, Add to Inventory, and the label, notes, trusted and Save controls in the dossier. The same actions require `virtual_desktop.readonly: false` (see [Configuration & Permissions](#configuration--permissions)).

Stop stays enabled, so a running scan can still be cancelled. Viewing the history, the results and the dossier still works, and so does exporting (the browser downloads the file, because the desktop save dialog is not used). Open Web UI and Quick Connect stay available, since they only open other pages or apps.

### Keyboard shortcuts

Shortcuts work while focus is inside Radar. The single-key shortcuts do not fire while you type in a text field.

| Key | Where | Action |
| --- | --- | --- |
| `/` | Anywhere in Radar, outside text fields | Focus the search field |
| Ctrl+F (Cmd+F on macOS) | Anywhere in Radar | Focus the search field |
| `1` to `4` | Anywhere in Radar, outside text fields | Switch to Radar Scope, Topology, Cards or Table |
| Escape | Anywhere in Radar | Close the open menu or popover. Otherwise clear the search when the search field has focus and a value. Otherwise close the phone deck drawer. Otherwise close the dossier or the overview sheet (this clears the selection) |
| Arrow keys, Enter, Space | Radar Scope and Topology (focus the canvas) | Arrow keys step through the visible devices in IP order. Enter or Space opens the dossier of the current device |
| `+` (or `=`), `-` (or `_`), `0` | Radar Scope and Topology (focus the canvas) | Zoom in, zoom out, reset the view |
| Arrow keys, Home, End | Cards | Move the focus between cards. Enter or Space selects the focused card |
| ArrowUp, ArrowDown, Home, End, Enter, Space | Table | Move between rows. Enter or Space selects the focused row |
| ArrowLeft, ArrowRight, Home, End | Dossier tabs | Move between tabs and activate the focused tab |
| ArrowLeft, ArrowRight | Filter facets | Move the focus along the facet line |
| ArrowUp, ArrowDown | Export menu, dossier More menu | Move between menu items |

### Preferences

Radar keeps its display preferences in the browser's local storage, under the key `aurago.radar.prefs.v1`, as one JSON object. It remembers the scan mode, the port profile, the speed, the view, the scope layout, the palette, the sort field and direction, the side panel, the sound, the legend state and which Docker notices you dismissed. It does not store scan data, search text, filters, the selected subnet, custom ports, the SNMP choice or the selected device.

### Language

Radar's text is available in the 16 UI languages. Security note titles and details for the known notes (cleartext FTP and Telnet, Redis and MQTT without authentication, expired or expiring TLS certificates, randomized MAC address) use fixed translations. Other notes show the server text. Known server errors and network failures show a translated sentence. Any other error shows a translated generic sentence followed by the raw server code or message in monospace.

### Responsive behaviour

The layout follows the width of the Radar app, not the browser window. At 920 px and below the side panel becomes an overlay sheet that slides in from the right over a scrim; click the scrim or press Escape to close it, and at 640 px and below the sheet takes the full width. While the sheet is open the main column is inert: focus moves to the sheet's close button, and when the sheet closes focus returns to the element you opened it from. At 640 px and below the deck controls move into the phone drawer, and the view switch shows icons only.

## Configuration & Permissions

Configure under **Virtual Desktop → Radar** (`config_template.yaml`):

```yaml
virtual_desktop:
  radar:
    enabled: true        # Desktop app and /api/desktop/radar/* access (admin only)
    agent_access: true   # Enables read-only network_radar agent tool
```

- Viewing history, current results, and cancelling an active scan remain available when `virtual_desktop.readonly` is `true`.
- Starting scans, single-host probes, live ping, Wake-on-LAN, metadata edits, scan deletion, and Inventory import require `virtual_desktop.readonly: false`.
- The agent tool `network_radar` is read-only, gated by `virtual_desktop.enabled && virtual_desktop.radar.enabled && virtual_desktop.radar.agent_access`, denied to A2A peers, and wrapped in `<external_data>` untrusted-source isolation.

## Docker Networking

In **host network mode** (`network_mode: host`), Radar can inspect physical Layer-2 ARP/MAC neighbors and receive mDNS/UPnP multicast traffic directly from the LAN. In **Docker bridge mode**, Radar automatically detects the isolated interface and displays a warning banner explaining the limited Layer-2 visibility.

## Security & Storage

- Scan targets are strictly restricted to private RFC1918 LAN, link-local, and Tailscale ranges (public internet ranges are rejected).
- Radar's web requests go only to private addresses, do not follow redirects and send no credentials. UPnP description addresses that contain a user name or password are ignored.
- All device-supplied strings (hostnames, banners, titles, certificates, mDNS TXT, UPnP, SMB/NetBIOS/SNMP) are treated as untrusted external data. The user interface shows them as plain text only.
- Scan history and user metadata persist in SQLite at `data/radar.db` (`config.RadarDBFilename`), retaining up to 50 completed scans.
- The same database holds monitor settings, including optional instructions, and their event histories independently of scan retention. Keep secrets out of instructions. A database upgrade creates a private backup before migrating.
- Optional sonar audio pings are muted by default and use local Web Audio synthesis (zero external assets).
