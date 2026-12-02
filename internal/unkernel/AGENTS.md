# Browser Linux (unkernel) - Child DOX Contract

## Purpose

Serves the vendored unkernel page (a Linux kernel compiled to WebAssembly, https://github.com/pithings/unkernel) at `/unkernel/`. The Linux runs in the user's browser; this package only answers with files from `ui/unkernel/` and the headers the page needs. Design: `plans/2026-12-01-unkernel-design.md`; Stage 1 plan: `plans/2026-12-01-unkernel-stage1-hosting.md`. It also carries the guest network (Wisp, /api/unkernel/wisp). Stage 2 plan: plans/2026-12-02-unkernel-stage2-network.md.

## Ownership

- `handler.go`: `NewHandler`, the `/unkernel/` serving rules. `csp.go`: the page CSP and the sources of its inline code.
- `wisp_protocol.go` (packets), `wisp_policy.go` (`DialPolicy`), `wisp_server.go` (`NewWispHandler`): the guest network.
- Wiring elsewhere: `internal/server/unkernel_routes.go` (route, `unkernel.enabled`; also wires `/api/unkernel/wisp` and `/api/unkernel/status`), `internal/server/bluetooth_live.go` (capability `unkernel`), `internal/server/gzip_middleware.go` (skips the whole `/unkernel/` tree), `internal/config/unkernel.go`.
- `scripts/unkernel/` (vendor.mjs, pin.json, patches) writes `ui/unkernel/`; never edit files there by hand.

## Local Contracts

- Every response under `/unkernel/` replaces the main UI's headers: COOP `same-origin`, COEP `require-corp`, CORP `same-origin`, `X-Frame-Options: SAMEORIGIN`, the page CSP (`Policy`), `Permissions-Policy: display-capture=(self), fullscreen=(self), clipboard-read=(self), clipboard-write=(self), camera=(self), microphone=(self), serial=(self), usb=(self), bluetooth=(self), midi=()` (exactly the desktop iframe's `allow` features for the page's own origin; MIDI stays off, as on the main UI; for a same-origin document this header is the only gate, the iframe's `allow` list does not narrow it), no `Pragma`.
- The CSP hashes the inline scripts and inline event handlers of the served `index.html` once per process (`InlineScriptSources`, `'unsafe-hashes'` only for handlers). `connect-src 'self'` keeps every fetch on AuraGo's origin; keep `frame-ancestors 'self'`. Change `policyDirectives` only with a new measurement.
- Files: `fs.ValidPath` names, regular files only, content type from the fixed `contentTypes` table (never sniffed, never the OS registry). `http.ServeContent` with a strong ETag (size and modification time): `.erofs` images answer Range with 206 and one ETag on 200, 206 and 304.
- Caching: `release/` and `assets/` are `private, max-age=31536000, immutable`; everything else `private, no-cache`.
- Every file under `/unkernel/` leaves byte-exact: the gzip middleware skips the whole tree, and `.wasm.gz` answers without `Content-Encoding`.
- `vm` and `vm/…` answer 404 "The guest preview is switched off in AuraGo.": the preview is off from Stage 2 (patch 0003; design §12).
- **Wisp v1 only**, as `js/core/net-wisp.ts` speaks it:
  - little-endian stream ids and ports;
  - CONTINUE on stream 0 with credit 32 at open;
  - each stream queues 64 packets; the server sends CONTINUE `32 − queued` after every 16 packets written while at most 16 wait;
  - UDP and bad CONNECTs get CLOSE 0x41;
  - text messages and short packets end the connection; client CONTINUE and unknown types are ignored.
- **`DialPolicy`** resolves, checks every answer and dials only checked addresses; one blocked answer blocks the host.
  - Loopback only with `security.LoopbackEscapeHatch()`.
  - Always blocked: the host's interface addresses, fd00:ec2::254 and port 25.
  - Other restricted addresses (`security.IsRestrictedNetworkIP`) only when all three hold: the address is LAN (RFC 1918, ULA), `AllowLAN` is on, and an `AllowedHosts` entry matches (a CIDR, or host:port with the CONNECT host or the address).
- **Limits:**
  - 4 connections per principal and 16 in all; 128 streams per connection;
  - 16 MiB of queued guest bytes per connection; beyond that CLOSE 0x49;
  - dial 10 s; 60 s without destination progress or 30 min idle close a stream (0x47);
  - ping every 30 s, read timeout 75 s, write timeout 10 s;
  - the gate (`WispOptions.Allowed`) runs every 2 s and closes the connection with 1008.
- **Logging:** blocked destinations at debug level only (host, port).
- Missing asset set: 503 with `webassets.ErrUnavailable`'s message. The standalone asset-recovery server (`RunAssetRecovery`) serves only its recovery UI and answers 404 for every other path, `/unkernel/` included; only a full server without the asset set answers 503. `unkernel.enabled` off: 403. Methods other than GET and HEAD: 405. A session is required (generic auth; no bypass entry).
- Every extension of the `ui/unkernel` root in `assets/web-assets.json` has a `contentTypes` entry (`TestEveryShippedExtensionHasAContentType`).

## Work Guidance

- Updating unkernel: `documentation/unkernel.md`, "Updating unkernel". New files under `ui/unkernel/` need `git add -f`; `.gitattributes` keeps them binary-exact.
- The page shares AuraGo's origin: its service worker, `localStorage` keys `kw.*`, the OPFS/IndexedDB data disk and Web Lock `kwdisk:kwdata-v1` live next to AuraGo's. Patch 0001 keeps the page's service worker off scope `/` (AuraGo's `/sw.js`).
- The guest preview is off (decision 2026-12-02, design §12). Bringing it back needs a separate origin, not a sandbox: a sandboxed frame without allow-same-origin loses the service worker, and with it the sandbox protects nothing.

## Verification

- `go test ./internal/unkernel -count=1`
- `go test ./internal/security -run LoopbackEscapeHatch -count=1`
- `go test ./internal/server -run '(?i)(Unkernel|GzipMiddlewareSkipsUnkernel)' -count=1` (GOTMPDIR on C:)
- `node scripts/unkernel/vendor.mjs --check`
- Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopUnkernelBootsAlpineBrowser$' -count=1 -timeout 15m`

## Child DOX Index

None.
