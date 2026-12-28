# Radar Network Scanner

## Purpose

CGO-free LAN discovery, device classification and persistent scan history for Desktop Radar and the read-only `network_radar` tool. Desktop also uses the device reachability state machine and durable monitor store.

## Ownership

- Own `internal/radar/` types, CIDR/target validation, OS neighbor readers (`arp_*.go`), embedded OUI vendor lookup (`oui_data.gz`), active/passive probes (ICMP/TCP, Avahi/mDNS, UPnP/SSDP, NetBIOS, WS-Discovery, NTP, opt-in SNMP, HTTP/TLS/SSH/SMB2/NTLM/RTSP/Redis/MQTT), classification, scan engine, and `data/radar.db`.
- HTTP/SSE routing, auth/CSRF/read-only enforcement, ecosystem correlator wiring, and Inventory/WoL bridges live in `internal/server/radar.go`.
- Agent tool publication and JSON budget fitting live in `internal/tools/radar.go`; native schema/dispatch/policy live in `internal/agent/`.
- Desktop presentation and Canvas2D visualizations live in `ui/js/desktop/apps/radar/` and `ui/css/desktop-app-radar.css`.

## Local Contracts

- Zero new Go dependencies; CGO-free across Linux, macOS, and Windows (amd64/arm64).
- Strictly validate targets against private LAN, link-local, and Tailscale ranges (`MaxQuickPrefixBits = 20`, `MaxDeepPrefixBits = 22`). Loopback scanning is enabled only through `AllowLoopbackForTest` in tests.
- Fixed subprocess probes (`ip`, `arp`, `netsh`, `ndp`, `route`, `avahi-browse`) apply `sandbox.FilterEnv(os.Environ())`, context cancellation, and a 1 MiB stdout cap.
- UPnP `Location` XML URLs must be `http`/`https` pointing to a validated private LAN IP literal, without user info (Go would send it as Basic auth). Description reads are capped at 128 KiB.
- HTTP/HTTPS probes contact only the scanned host's IP and cap body reads at 32 KiB. Both HTTP clients disable redirects, use no proxy and send no credentials. Keep the `internal/radar/` entry in `internal/audit/audit_manifests.go` in step with this.
- Sanitize all network-derived strings (valid UTF-8, no control characters, bounded lengths).
- Retain at most 50 scans in `data/radar.db` (`config.RadarDBFilename`). Back up before schema version upgrades via `dbutil.BackupSQLite`.
- `monitor.go` arms on a successful probe, times confirmed loss from the first miss and emits one recovery per outage. Uncertain probes interrupt a pending loss. Only notification targets repeat. `monitor_probe.go` requires a live answer and matching unambiguous neighbor identity to follow a stable MAC.
- Schema v2 keeps monitors and events independent of scan pruning. Commit state and per-target intents together in `monitor_store.go`. Claim before dispatch and preserve uncertain results after restart. Never replay a claimed mutation. The server owns scheduling and all outbound effects.

- SystemGuard may opt into `LatestSecuritySummary` while Radar is enabled. Return the latest completed warning and online host counts with the completion time from stored summary data only. An empty observation cannot retire a warning. No live probes or device payloads. Verify server `TestSystemGuardRadarOptInAndStoredSummary`.

## Work Guidance

- Regenerate `oui_data.gz` with `python scripts/build-radar-oui.py` (or `--csv <ieee-mal-oui.csv>` for the full IEEE registry).
- Keep all discovery probes read-only and non-intrusive; SNMP (`161/udp`) stays opt-in (`EnableSNMP: true`).
- Do not introduce global state; keep engine calls cancellation-safe and thread-safe for concurrent SSE streaming.

## Verification

- `go test -race ./internal/radar/... -count=1`
- Cross-compile check with `CGO_ENABLED=0` for `linux`, `darwin`, and `windows`.
- `go test ./internal/audit -run TestNetworkClientInventoryCoversProductionHTTPClients -count=1`

## Child DOX Index

None.
