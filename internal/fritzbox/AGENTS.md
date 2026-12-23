# Fritz!Box

## Purpose

FRITZ!Box transport, agent integration, read-only Desktop widget and independent Fritz Deluxe operator controls.

## Ownership

`internal/fritzbox` owns this domain. The contracts below also bind related server, UI, config, asset, and test work through the root routing table.

## Local Contracts

### Fritz Deluxe

- `OpenDesktop` takes only an operator connection. Keep `NewClientContext` and its feature checks for agent and widget users. Never publish an operator client to them or change integration flags to admit a Desktop action.
- `Desktop.Overview` reads Internet status without external addresses, radio state without channel discovery and an active host count without Mesh or DHCP. Keep full configuration in `Section` and preserve complete WAN reads for other callers.
- Bind SID, Digest and REST requests to the configured origins. Discover nested services and their actual actions, bound document sizes and validate each typed target against current state. Never expose a raw SOAP, router URL or credential interface. Name unsupported areas in the FRITZ!OS fallback.
- Use message identity independent of temporary SID and list position. Resolve it again before reading audio, marking or deleting. Phonebook changes use UIDs. Keep unknown write outcomes visible and avoid automatic replay. Thermostat target and actual values use half degrees. Temperature sensors use tenths.
- See `documentation/fritz-deluxe.md` for the operator matrix. Run `go test ./internal/fritzbox` and the `FritzDeluxe` server and Desktop browser fixtures. Keep physical router, provider and broadcast acceptance separate.

### Fritz!Box Desktop Widget Contract
- The opt-in `builtin-fritzbox` Desktop widget (hidden by default, added via the widget drawer) is read-only and uses only `GET /api/desktop/fritzbox/overview?sections=system,connection,devices,telephony` (`internal/server/desktop_fritzbox_widget.go`). The route requires the admin desktop scope, Virtual Desktop enabled (503 `desktop_disabled`) and `fritzbox.enabled` with a host (403 `fritzbox_disabled`); it never invokes an LLM and performs no switching actions.
- Section capabilities follow the Fritz!Box feature groups: system = `System.Enabled`, connection = `Network.Enabled`, devices = `Network.Enabled` plus `Hosts` or `WLAN`, telephony = `Telephony.Enabled` plus `CallLists` or `TAM`. Disabled sections are omitted; per-section failures return only the codes `auth_failed`, `timeout`, `unreachable` or `fetch_failed`, never raw errors.
- The payload is sanitized: no MAC addresses, serial numbers, answering-machine file paths/URLs, port forwardings, credentials or raw TR-064 text. Host and caller names are truncated to 48 runes, at most 40 hosts and 8 calls are returned, and bandwidth values are bit/s. The router password stays under Vault key `fritzbox_password`, read only when the widget backend client is rebuilt.
- One shared per-section TTL cache with single-flight serves all widget clients: system 5 min, connection 4 s (waits for a fresh value), devices/telephony 45 s (stale-while-revalidate), 10 s retry window after errors, backend client rebuilt after 10 min or on error, request wait capped at 15 s. Traffic history is a client-only ring buffer seeded from `X_AVM-DE_GetOnlineMonitor`; there is no server-side sampler or persistence.
- WAN reads live in `internal/fritzbox/service_wan.go` (`GetWANStatus`, `GetWANLinkInfo`, `GetOnlineMonitor`; PPP first, then IP connection) and require the Network feature group. Verify with `go test ./internal/fritzbox ./internal/desktop`, `go test ./internal/server -run 'FritzBox'` and `go test ./ui -run TestDesktopFritzBoxWidget`.

### Credentials and Runtime Lifetime
- New template installations start every Fritz!Box feature group read-only; explicitly saved write grants remain intact.
- With `https: true`, `buildBaseURL` builds the effective TR-064 origin on port 49443 when the configured port is the default 49000; other ports are used unchanged. Verify `TestBuildBaseURLRemapsDefaultTR064PortForHTTPS`.
- Register session IDs before authenticated requests and scrub URL-bearing errors at the client boundary. Router credentials stay bound to the configured TR-064/web origins and cannot follow foreign redirects. Non-Digest 401 responses retain their unread body.
- Router-generated call-list, phonebook and TAM-list URLs may advertise a LAN origin different from the configured hostname, TLS endpoint or forwarded port. `routerListURL` rebinds only the corresponding exact `/calllist.lua`, `/phonebook.lua` or `/tamcalllist.lua` export path and opaque query to the configured TR-064 origin; it never resolves or contacts the advertised foreign authority. Other foreign paths and redirects remain blocked. Verify `TestFritzRouterGeneratedListsUseConfiguredOrigin`, `TestFritzListURLRebindingIsLimitedToKnownExports` and `TestFritzReboundListStillRejectsForeignRedirect`.
- Pollers own their pooled client and inherit the server context. Configuration changes cancel the old generation immediately; drain it outside config locks before replacement. Stop waits for client operations and synchronous callbacks, then closes the client once. Login block waits and response bodies must be cancellable; logout is best-effort with a separate two-second limit.
- The server owns the Desktop widget cache. Acquire/release a backend lease for every refresh; retirement and shutdown close a client only after its last reader. Configuration/credential changes invalidate cache entries and backend identity. Preserve concurrent section refreshes.
- Verify lifecycle/security tests in fritzbox, configuration template/default tests and Fritz widget/runtime tests in server. Hardware acceptance remains separate.

## Verification

- Run `go test ./internal/fritzbox` and the named cross-component checks in the contracts above when those paths change.

## Child DOX Index

None.
