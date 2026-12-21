# Desktop Radar — Design Record

Status: Approved (2026-12-21)

## Decisions
1. **Visual style (1A)**: Outer chrome, toolbar, filter strip, cards, table, and device dossier inspector adopt AuraGo's `--vd-mat-*` material tokens and `--ds-color-*-fg` status tokens (seamless across Standard, Fruity, light/dark, and all themes). The Canvas2D Radar Scope and Network Topology viewport is a dark tactical glass instrument with 4 selectable scope palettes: Emerald Phosphor, Tactical Cyan, Amber Sonar, and Theme Match.
2. **Permissions & activation (2A)**: Always visible for admins in Desktop (`virtual_desktop.radar.enabled`, default `true`). Active scans, single-host probes, live pings, Wake-on-LAN, label/note edits, scan deletions, and Inventory imports respect `virtual_desktop.readonly` and `virtual_desktop.radar.enabled`. Viewing state/history and cancelling an active scan stay allowed during read-only.
3. **Agent integration (3)**: Read-only native agent tool `network_radar` gated by `virtual_desktop.enabled`, `virtual_desktop.radar.enabled`, and `virtual_desktop.radar.agent_access` (default `true`), sharing the server-owned Radar runtime/store via `tools.SetRadarRuntime` / `tools.WithdrawRadarRuntime`. All network-derived fields are marked untrusted via `security.UntrustedContentTool` and isolated at dispatch.

## Scan Tiers
- **Quick Scan (`quick`)**: Auto-detect LAN interface/subnet, read OS ARP/NDP neighbor cache, parallel ICMP ping sweep (privileged → unprivileged UDP → TCP sentinel liveness fallback) + second ARP harvest, Avahi/mDNS (`avahi-browse -artp` or native `miekg/dns`), UPnP/SSDP (`goupnp` with strict peer-IP XML guard), reverse DNS, Top-28 TCP port scan, embedded offline OUI vendor lookup (with randomized MAC flag), AuraGo Inventory/Infra/FRITZ!Box correlation, device classification & confidence score. Max subnet `/20`.
- **Deep Scan (`deep`)**: All Quick Scan phases plus extended TCP port profiles (`homelab_250`, `top_1000`, `custom` up to 4096 ports), speed profiles (`polite`, `balanced`, `fast`), UDP probes (NetBIOS NBSTAT `137`, WS-Discovery `3702`, NTP `123`, opt-in SNMP v1/v2c `161` `public`), HTTP/HTTPS header & title fingerprinting (no redirects, 32 KiB cap), TLS certificate inspection (CN, issuer, SANs, expiry, self-signed), SSH banner, SMB2/NTLM challenge metadata, RTSP OPTIONS, safe Redis/MQTT/Telnet/FTP/VNC/RDP probes, IPv6 dual-stack correlation, 4-sample RTT/jitter/loss profiling, and passive security hygiene notes. Max subnet `/22`.
- **Single-Host Deep Probe & Live Ping**: On-demand deep probe for one device and bounded 1..10-sample live ping with RTT sparkline.

## Safety & Isolation
- Zero new Go dependencies; CGO-free across Linux/macOS/Windows amd64/arm64.
- Target CIDR/host validation restricts scanning strictly to private/LAN/Link-Local/Tailscale ranges (loopback allowed only via internal test flag).
- Fixed-command subprocess execution (`arp`, `ip`, `netsh`, `ndp`, `avahi-browse`) uses `sandbox.FilterEnv(os.Environ())`, bounded output (`<= 1 MiB`), and context cancellation.
- UPnP Location fetches verify `http`/`https` and exact responding private LAN IP, disable redirects, and cap reads at 64 KiB.
- HTTP/HTTPS probes disable redirects and cap body reads at 32 KiB.
- Inventory import always uses `inventory.UpsertDeviceByName(..., true)` (`protocol: none`, never overwrites authenticated records).
- CSS class/ID prefix is `rdr-` everywhere (no `ad` substring, no `cc-` prefix).
- Persistent store lives in `data/radar.db` (`config.RadarDBFilename`), retaining latest 50 scans and persistent host labels/notes/trusted markers.
