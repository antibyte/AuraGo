# Browser Linux (unkernel) - Child DOX Contract

## Purpose

Serves the vendored unkernel page (a Linux kernel compiled to WebAssembly, https://github.com/pithings/unkernel) at `/unkernel/`. The Linux runs in the user's browser; this package only answers with files from `ui/unkernel/` and the headers the page needs. Design: `plans/2026-12-01-unkernel-design.md`; Stage 1 plan: `plans/2026-12-01-unkernel-stage1-hosting.md`.

## Ownership

- `handler.go`: `NewHandler`, the `/unkernel/` serving rules. `csp.go`: the page CSP and the sources of its inline code.
- Wiring elsewhere: `internal/server/unkernel_routes.go` (route, `unkernel.enabled`), `internal/server/bluetooth_live.go` (capability `unkernel`), `internal/server/gzip_middleware.go` (skips the whole `/unkernel/` tree), `internal/config/unkernel.go`.
- `scripts/unkernel/` (vendor.mjs, pin.json, patches) writes `ui/unkernel/`; never edit files there by hand.

## Local Contracts

- Every response under `/unkernel/` replaces the main UI's headers: COOP `same-origin`, COEP `require-corp`, CORP `same-origin`, `X-Frame-Options: SAMEORIGIN`, the page CSP (`Policy`), `Permissions-Policy: display-capture=(self), fullscreen=(self), clipboard-read=(self), clipboard-write=(self), camera=(self), microphone=(self), serial=(self), usb=(self), bluetooth=(self), midi=()` (exactly the desktop iframe's `allow` features for the page's own origin; MIDI stays off, as on the main UI; for a same-origin document this header is the only gate, the iframe's `allow` list does not narrow it), no `Pragma`.
- The CSP hashes the inline scripts and inline event handlers of the served `index.html` once per process (`InlineScriptSources`, `'unsafe-hashes'` only for handlers). `connect-src 'self'` keeps every fetch on AuraGo's origin; keep `frame-ancestors 'self'`. Change `policyDirectives` only with a new measurement.
- Files: `fs.ValidPath` names, regular files only, content type from the fixed `contentTypes` table (never sniffed, never the OS registry). `http.ServeContent` with a strong ETag (size and modification time): `.erofs` images answer Range with 206 and one ETag on 200, 206 and 304.
- Caching: `release/` and `assets/` are `private, max-age=31536000, immutable`; everything else `private, no-cache`.
- Every file under `/unkernel/` leaves byte-exact: the gzip middleware skips the whole tree, and `.wasm.gz` answers without `Content-Encoding`.
- `vm` and `vm/…` answer 503 with an explanation: the guest preview lives in the page's service worker (scope `/unkernel/vm/`), never on the server.
- Missing asset set: 503 with `webassets.ErrUnavailable`'s message. The standalone asset-recovery server (`RunAssetRecovery`) serves only its recovery UI and answers 404 for every other path, `/unkernel/` included; only a full server without the asset set answers 503. `unkernel.enabled` off: 403. Methods other than GET and HEAD: 405. A session is required (generic auth; no bypass entry).
- Every extension of the `ui/unkernel` root in `assets/web-assets.json` has a `contentTypes` entry (`TestEveryShippedExtensionHasAContentType`).

## Work Guidance

- Updating unkernel: `documentation/unkernel.md`, "Updating unkernel". New files under `ui/unkernel/` need `git add -f`; `.gitattributes` keeps them binary-exact.
- The page shares AuraGo's origin: its service worker, `localStorage` keys `kw.*`, the OPFS/IndexedDB data disk and Web Lock `kwdisk:kwdata-v1` live next to AuraGo's. Patch 0001 keeps the page's service worker off scope `/` (AuraGo's `/sw.js`).
- Guest previews are not sandboxed: the preview and desktop iframes are same-origin with AuraGo, so HTML a guest web server serves under `/unkernel/vm/` runs as AuraGo itself (upstream: "trusted content only"). Through `parent` and `top` it reaches the AuraGo window and every AuraGo API the signed-in user can call, with the SameSite=Strict session cookie. Stage 1 is not exploitable from outside: the guest has no network and no shared folder, so only the user can put content there; the vmId is 16 random bytes, so a cross-site page cannot address it; SameSite=Strict keeps the session out of cross-site frames and navigations. Content from outside reaching the guest filesystem (Stage 2: Wisp/apt, `/mnt/aurago`, the `aurago` command), or a reflected-XSS guest web app plus a lure that contains the vmId, changes this. Before Stage 2 decide between a sandboxed preview frame (a patch to the vendored bundle), a separate origin, or disabling the preview. Widening anything here needs the user's decision recorded in the Stage 1 plan's open items.

## Verification

- `go test ./internal/unkernel -count=1`
- `go test ./internal/server -run '(?i)(Unkernel|GzipMiddlewareSkipsUnkernel)' -count=1` (GOTMPDIR on C:)
- `node scripts/unkernel/vendor.mjs --check`
- Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopUnkernelBootsAlpineBrowser$' -count=1 -timeout 15m`

## Child DOX Index

None.
