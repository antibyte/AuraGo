# Radar (LAN Discovery & Device Inspector)

**Radar** is AuraGo's built-in Virtual Desktop network scanner and device inspector. It performs multi-source LAN discovery and protocol fingerprinting with two scan depths (**Quick Scan** and **Deep Scan**), interactive real-time visualizations, SQLite scan history, and read-only agent integration via `network_radar`.

## Capabilities

- **Quick Scan (`quick`)**: ARP/NDP neighbor cache parsing, ICMP/TCP ping sweep, Avahi/mDNS & UPnP/SSDP discovery, reverse DNS, and top 28 homelab/common TCP ports (~5–12 s).
- **Deep Scan (`deep`)**: Extended TCP port profiles (`homelab_250`, `top_1000`, or `custom`) plus key UDP probes, HTTP/HTTPS metadata & title extraction, TLS certificate inspection (self-signed, expired, expiring soon), SSH banner reading, unauthenticated SMB2/NTLM challenge metadata, NetBIOS NBSTAT, WS-Discovery/ONVIF, NTP, and opt-in read-only SNMPv2c (`public`).
- **Single-Host Tools**: Targeted **Deep Probe**, bounded 10-sample **Live Ping** with RTT sparkline, confirmed **Wake-on-LAN**, **Quick Connect** handoff, and safe unverified **Add to Inventory** (`protocol=none`).
- **Visualizations**:
  - **Radar Scope**: 60 fps HiDPI Canvas2D tactical display with Latency Rings or Category Sectors, rotating phosphor sweep, acquisition ripples, Deep-Scan target-lock reticle, port micro-orbits, 4 palettes (*Emerald*, *Cyan*, *Amber*, *Theme Match*), pan/zoom, and hover telemetry.
  - **Topology**: Interactive hub-and-spoke constellation distinguishing wired vs. wireless (FRITZ!Box Wi-Fi) links with draggable nodes and link filters.
  - **Cards & Table**: Searchable, faceted, sortable views keeping the search input mounted so focus never drops during live SSE updates.
  - **Device Dossier Inspector**: Inline custom label, notes, and trusted flag; 4 ARIA tabs (`Overview`, `Ports & Services`, `Protocols`, `Security & History`).
- **Exports**: Client-side JSON, formula-safe CSV, and Markdown reports (Desktop Save Dialog or browser download).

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
- All device-supplied strings (hostnames, banners, titles, certificates, mDNS TXT, UPnP, SMB/NetBIOS/SNMP) are treated as untrusted external data.
- Scan history and user metadata persist in SQLite at `data/radar.db` (`config.RadarDBFilename`), retaining up to 50 completed scans.
- Optional sonar audio pings are muted by default and use local Web Audio synthesis (zero external assets).
