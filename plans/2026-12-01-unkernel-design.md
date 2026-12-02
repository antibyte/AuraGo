# unkernel in AuraGo — design

Date: 2026-12-01. Status: approved by the user in chat, section by section (purpose "shared Linux" as a tech demo with a
real AuraGo connection in the browser; the real unkernel.dev desktop; all four connections; window plus own tab;
`aurago` in the normal chat; delivery B "check everything in").

Decisions of 2026-12-02, before Stage 2: the guest preview is switched off (§4.2 item 5, §12); the page fetches its
downloads only over its Wisp connection to AuraGo, never directly (§4.2 item 2). Stage 2 planning also fixed the Wisp
limits and the login rule (§5).

Decisions of 2026-12-02, before Stage 3: (a) `browser_linux` follows the same Wisp rules as the user's guest network,
because agent traffic cannot be told apart from the guest's (one guest, one Wisp connection). While
`unkernel.network.enabled` is on, it also needs `agent.allow_network_requests` and the run's network permission;
`exec` and `write_file` are high risk in the action policy, like `execute_remote_shell`, and a registered Vault secret
in the arguments is detected (§6.2, §12). (b) Defaults: `unkernel.agent_access: true` and the page switch "Agent may
control" on; the switch is saved per browser (§6.2, §10). (c) A timed-out or cancelled `exec` kills the command's whole
process group (§6.2). (d) `exec` keeps the first and the last 256 KiB of each output stream (§6.2).

unkernel (https://github.com/pithings/unkernel) is a real Linux kernel compiled to WebAssembly. User programs are
unmodified aarch64 binaries on an emulated CPU (kwemu, with a JIT); the kernel itself runs as native wasm with a real
MMU. It boots Alpine or Debian in the browser in about a second. Its upstream web page (unkernel.dev) is a complete
desktop: windows, Dock, launcher, terminals, settings, and on Debian Wayland/X11 apps and games through its wland
compositor and guest GL.

This design brings that desktop into AuraGo as a first-party tech demo. The Linux machine runs entirely in the user's
browser, and it is really connected to AuraGo: its internet goes through AuraGo, the AuraGo agent can work in it,
programs in it can talk to the agent, both share a folder, and the agent can look at its screen.

## 1. Decisions

| Topic | Decision |
| --- | --- |
| Purpose | Tech demo of a Linux that the user and the AuraGo agent share. The VM runs in the user's browser, not on the server. |
| Desktop | The upstream unkernel.dev page (MIT), built by AuraGo with a small patch set. No home-made terminal wrapper. |
| Connections | Internet through AuraGo (always) plus all four: Agent → Linux, Linux → Agent, shared folder, the agent sees the screen. |
| Placement | A window in the AuraGo desktop (one CPU in a Web Worker) plus a button "Open in own tab" (cross-origin isolated, several CPUs). |
| `aurago` command | Lands in the normal AuraGo chat (session `default`), marked as coming from the browser Linux; the page asks for consent once per session. |
| Delivery | Option B: the built page, the kernels and the distro images are checked into the repository and shipped in the web asset set. Offline-capable; about 100 MB of Git history per update is accepted. |

## 2. Upstream facts this design relies on

- Pinned release `v0.3.0-261130-3ef745b` (2026-11-30), commit `3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`: ABI 4,
  Linux 7.3.4+, base `base-244d9d9a4fba2896`. Upstream releases almost daily and is pre-1.0, so AuraGo pins one tag
  and updates deliberately.
- Licences: the project is GPL-2.0-or-later; the SDK and the page (`js/`, `web/`) are MIT; the kernel and its base
  system (busybox) are GPL-2.0-only; `virgl.wasm` and `kwvk-naga.wasm` carry MIT/Apache code with GPL-2.0-or-later
  glue (upstream `THIRD-PARTY.md`).
- Browser support needs JSPI: Chrome/Edge 137+, Safari 27+ (iOS/iPadOS 27); Firefox only in Nightly behind a flag.
- The page build (`web/vite.config.ts`, `web/scripts/kernel.ts`) has a release mode: `KW_KERNEL_RELEASE=<tag>`
  downloads only `page.json` at build time, and the page loads every kernel and image file at run time from
  `KW_MIRROR` + `/<tag>/<file>`. `KW_WISP` sets the default Wisp servers; a relative URL is on the page's own origin.
- Release-mode files (from `page.json`): `unkernel-up.wasm.gz` (3.9 MB), `unkernel-smp.wasm.gz` (4.2 MB),
  `kwvk-naga.wasm.gz` (0.5 MB), `virgl.mjs` (0.1 MB), `virgl.wasm` (0.5 MB), `alpine.erofs` (4.0 MB, image
  `alpine-3.24.4-1126495fedd7c694`), `debian.erofs` (77.8 MB). About 91 MB in total. The Stage 1 spike confirms the
  exact set the page requests.
- The SDK's worker mode works on a page that is not cross-origin isolated (input and frames then go through messages,
  up to 20 ms late while the guest is busy); only several CPUs need isolation. The page picks worker mode by itself
  only when isolated; `?worker=1` forces it.
- In worker mode vsock runs on the page's thread, so host commands (`commands`) and host file systems (`mounts`, 9p
  over vsock) work there too.
- The guest network in the browser is Wisp v1 over one WebSocket: CONNECT (TCP or UDP), DATA, CONTINUE, CLOSE. Wisp
  carries no DNS: the client hands the guest fake addresses from 198.18.0.0/15 and sends host names to the server,
  which resolves them.
- The client (`js/core/net-wisp.ts`) speaks v1 only: no v2 INFO packet, no WebSocket subprotocol. Stream ids and ports
  are little-endian; the CONNECT payload is the stream type, the port and the host name without a length. The client
  waits for CONTINUE on stream 0 as the handshake; its credit becomes every new TCP stream's credit, and a CONTINUE on
  a stream sets that stream's credit again (an absolute value). Only client-to-server data is flow-controlled. DATA
  carries up to 64 KiB. The client never half-closes and sends CLOSE only with reason 0x02. It sends UDP CONNECTs for
  guest UDP except DHCP and DNS.
- Besides the guest's network, the page opens Wisp connections of its own: apk's index prefetch at boot (Alpine with
  network) and each download of the app installer (`download.ts`). Downloads from sites without CORS go as plain HTTP
  over Wisp and are checked against a pinned SHA-256. Files marked `cors`, and files with a `mirror`, are fetched
  directly with `fetch()`. When a page download fails, the app's own script fetches the file inside the guest.
- `?net=0` boots without a network device and is not saved, but a Reboot from the page saves the network choice in
  `kw.settings` (`wisp=0` for off); `?net=1` does not clear it.
- The guest preview (`web/src/preview.ts`, `web/public/vm-sw.js`): a service worker at scope `/vm/` relays
  `/vm/<vmId>/<port>/…` to the page that runs that kernel; the vmId is 6 random bytes (12 hex digits). It is opened by
  the Browser window, the Ports applet, Ctrl-A p and the guest's `open`/`xdg-open`, which asks the user first.
- The page's persistent data disk lives in OPFS and is guarded by `navigator.locks`, so two pages of one browser
  never run the same disk.
- The page hard-codes about 13 root paths (`/vm-sw.js`, `/vm/`, `/licenses.md`, manifest icons, `vm-ws.js`).
- The page reaches external hosts from the browser in a few places: `picsum.photos` (random wallpaper),
  `mirror.unkernel.dev` (CORS mirror for Debian packages via `fetchRoutes`), the Tailscale control plane, online
  docs. The default Wisp server `wisp.unkernel.dev` accepts only unkernel's own origins.
- Upstream has a root `pnpm-lock.yaml` and `pnpm-workspace.yaml`; the page builds with Node 24 and pnpm.

## 3. Architecture

```
AuraGo desktop (browser)                                  AuraGo server (Go)
 app "Linux (unkernel)" ──iframe /unkernel/?worker=1──►  page /unkernel/ (COOP/COEP, own CSP)
  └ unkernel desktop (upstream page + AuraGo patches)
     ├ kernel in a Web Worker ◄── /unkernel/release/<tag>/…   (checked in, Range requests)
     ├ network ──────────────── wss /api/unkernel/wisp   ──►  Wisp server ──► Internet (SSRF rules)
     ├ bridge ───────────────── wss /api/unkernel/bridge ◄─►  bridge hub ◄── agent tool browser_linux
     ├ /mnt/aurago (9p) ─────── /api/unkernel/files      ──►  Workspace/unkernel/
     └ command aurago ───────── /v1/chat/completions     ──►  normal AuraGo chat
```

New and changed parts:

- `scripts/unkernel/` — `vendor.mjs` (build and check), `pin.json` (tag, commit, ABI, file hashes),
  `patches/*.patch` (the page patch set).
- `ui/unkernel/` — the built page, `release/<tag>/` with the release files and `page.json`, plus licence and source
  files (§11).
- `internal/unkernel/` — new Go package: serving rules for `/unkernel/`, the Wisp server, the bridge hub, the
  shared-folder file service, config defaults. Its own `AGENTS.md` (force-added: new `AGENTS.md` files are
  git-ignored in this repository).
- `internal/server` — route registration and auth wiring.
- Agent tool `browser_linux` — tool definition, dispatch, config gate, tool disclosure, manual.
- Virtual Desktop builtin app `unkernel` — window, "Open in own tab", i18n in all 16 languages.
- `assets/web-assets.json` — a separate root for `ui/unkernel` with its own extension list
  (`.html .js .mjs .css .json .webmanifest .png .svg .woff2 .wasm .gz .erofs .md .txt`).
- Config section `unkernel` and its Config UI.
- `licences/THIRD_PARTY_LIBRARIES.md`, `documentation/unkernel.md`.

## 4. Vendoring and delivery

### 4.1 Vendor script

`node scripts/unkernel/vendor.mjs` (needs Node 24 and pnpm, only when updating):

1. Clones the pinned tag into a fresh temporary directory and checks the commit against `pin.json`.
2. Applies `scripts/unkernel/patches/*.patch` in order; any reject stops the run.
3. Installs the dependencies from upstream's lockfile (`pnpm install --frozen-lockfile`) and builds the page with
   `KW_KERNEL_RELEASE=<tag>`, `KW_LOCAL=0`, `KW_MIRROR=/unkernel/release`, `KW_WISP=/api/unkernel/wisp` and Vite
   base `/unkernel/`.
4. Downloads the release files listed in §2 and verifies size and SHA-256 against the release's `page.json`.
5. Replaces `ui/unkernel/` with the result and writes the licence and source files (§11), the source tarball made
   with `git archive` at the pinned commit.

`vendor.mjs --check` (no network) verifies the checked-in files against `pin.json` and that every patch still applies
to the pinned source; a Go test or CI step runs it.

Updating: raise the tag in `pin.json`, rebase the patches, run the script, review the built diff (supply chain),
commit.

### 4.2 Page patch set

The patches touch only the page (MIT code):

1. Base path `/unkernel/`: Vite `base`, the service worker (`/unkernel/vm-sw.js`, scope `/unkernel/vm/`), guest
   preview paths, `vm-ws.js`, manifest icons, links to `licenses.md` and `reset.html`.
2. External reach removed: `DEFAULT_ROUTES` empty (all guest traffic goes through Wisp), the built-in wallpaper as
   default and the picsum option hidden, the Tailscale network mode hidden, online docs reduced to a link. The Control
   Center's random-wallpaper tile (picsum photos) is removed. In Stage 1 the page CSP blocks the Store downloads that
   the page fetches directly (`cors` and `mirror` files: the stories260K model of the llama.cpp and Ollama apps from
   huggingface.co; k3s, ubuntu-base, filmcraft and VLC packages from mirror.unkernel.dev).
   **Decision 2026-12-02 (Stage 2):** the page fetches every download over its own Wisp connection to AuraGo, never
   directly. A patch makes `download.ts` ignore `cors` and `mirror`, so each file goes as plain HTTP over Wisp and is
   checked against its pinned SHA-256, as upstream already does for sites without CORS. mirror.unkernel.dev and the
   original package sites answer plain HTTP. A file served only over HTTPS (the huggingface.co model) fails in the page,
   and the app's own script fetches it inside the guest over Wisp (upstream's fallback, slower). The CSP keeps
   `connect-src 'self'`; there is no download proxy and no further external host.
3. AuraGo module (`web/src/aurago/`): bridge client, host command `aurago`, `/mnt/aurago` mount, the "AuraGo agent"
   window, the AuraGo taskbar applet (bridge state, "Agent may control" switch, screen share button), the consent
   dialog, strings loaded from AuraGo's language files with English fallback. Hooked into the kernel creation
   (`commands`, `mounts`) and the launcher (tile "AuraGo"). Stage 3 brings the bridge client, the "AuraGo agent" window
   and the applet with the switch as patch `0005-aurago-agent.patch`; the `aurago` command, the mount and the consent
   dialog follow in Stages 4-5.
4. Network applet text: "Internet through AuraGo". The settings drop the "Wisp, custom servers" option: the CSP
   allows no other Wisp server.
5. Guest preview off (**decision 2026-12-02**, Stage 2; §12). The page registers no preview service worker and
   unregisters the one Stage 1 registered (only scope `/unkernel/vm/`, never AuraGo's own at `/`); `vm-sw.js` becomes a
   worker that removes itself and answers 404. The Browser window, the Ports applet's Open and Copy URL, Ctrl-A p and
   the Settings preview field are gone or say "off in AuraGo"; the guest's `open http://localhost:…` refuses with that
   message, while `open https://…` to another site still opens a new tab after the user confirms. Pages a guest server
   serves can still be viewed in a browser inside the Linux (Ladybird, Firefox or Chromium from the apps), which renders
   in the guest and reaches AuraGo only as pixels.

### 4.3 Serving `/unkernel/`

- Every response under `/unkernel/`: `Cross-Origin-Opener-Policy: same-origin`,
  `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin`.
- `Permissions-Policy` on every response under `/unkernel/`: `display-capture=(self), fullscreen=(self), clipboard-read=(self), clipboard-write=(self), camera=(self), microphone=(self), serial=(self), usb=(self), bluetooth=(self), midi=()`. It names exactly the desktop iframe's `allow` features for AuraGo's own origin and keeps MIDI off, as the main UI does. For a same-origin document this header is the only gate: the iframe's `allow` list does not narrow it.
- Own CSP, starting point (the spike adjusts it): `default-src 'self'; script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self' blob:; connect-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:;
  style-src 'self' 'unsafe-inline'; font-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none';
  base-uri 'self'`. `connect-src 'self'` blocks every external fetch from the page, including anything the patches
  miss.
- `.erofs` as `application/octet-stream` with Range support; `.wasm.gz` as gzip bytes without `Content-Encoding`
  (the SDK gunzips them itself); neither goes through the gzip middleware. Files under `release/<tag>/` are
  immutable for caching.
- When the asset set is missing (recovery mode): 503 with the usual message.
- `/unkernel/vm/…` is the preview scope. Stage 1 answers it with a 503 explanation when the page's service worker is
  not active; from Stage 2 (preview off) with 404 and the text "The guest preview is switched off in AuraGo".

### 4.4 Desktop app

- Builtin app `unkernel`, title "Linux (unkernel)", its own local SVG icon (not upstream's logo).
- The window shows an iframe `/unkernel/?worker=1` with
  `allow="display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth"`.
  In the window the page is not cross-origin isolated (its top-level document, the AuraGo desktop, is not), so it
  runs one CPU in a Web Worker and does not block the AuraGo desktop.
- Header button "Open in own tab": unloads the iframe (frees the disk lock), then opens `/unkernel/` in a new tab without
  `noopener`. With `noopener`, `window.open` always returns null, so a blocked tab could not be told apart from a
  successful one. The window then drops the tab's `opener` itself (the page's COOP cuts it as well); on a blocked tab
  it starts the Linux in the window again and says why (`desktop.unkernel_tab_blocked`). That tab is cross-origin
  isolated and uses several CPUs.
- Before loading, the window checks JSPI support and shows a hint instead of the iframe when it is missing.
- Debian is the default distro, as on unkernel.dev; Alpine can be chosen in the page's settings. The data disk lives
  in the browser (OPFS), per browser.
- From Stage 2 the window asks `GET /api/unkernel/status` before it loads the page. When the network may not run for
  this browser it adds `net=0` (the page then boots without a network device) and says why in its note. When the
  network runs it drops, once, a `wisp=0` that a Reboot saved while Stage 1 forced `net=0`. From Stage 3 the status also
  answers `agent` (bool), `agent_reason` (`""`, `"off"`, `"login"`, `"session"`, `"token"` or `"network"`, where
  `network` means the agent cannot see the tool because `agent.allow_network_requests` is off while the guest network is
  on) and `lang` (AuraGo's UI language), which the page uses for its applet and strings.

## 5. Internet: Wisp server

`wss /api/unkernel/wisp` (same-origin WebSocket, AuraGo session required):

- Wisp v1. On open the server sends CONTINUE on stream 0 with a credit of 32 packets per TCP stream. A stream holds up
  to twice that: the credit plus what was in flight when it was granted. As a stream drains, the server grants
  `32 − queued` again, because the client sets credit absolutely. CONNECT type TCP dials; type UDP is refused with
  CLOSE reason `0x41`. A text message or a packet shorter than its header ends the connection; CONTINUE from the client
  and unknown types (a v2 INFO) are ignored.
- The server resolves the host name, checks every answer and dials only checked addresses (no DNS rebinding); one
  blocked answer blocks the host. The check uses the existing SSRF classification (`security.IsRestrictedNetworkIP`).
  `validatedSSRFDialTarget` is package-private and dials only the first address, so the Wisp policy has its own
  resolve-and-check loop on the same rules. `AURAGO_SSRF_ALLOW_LOOPBACK` allows loopback for development and tests, as
  for the other SSRF-protected clients.
- Default policy: public internet only. Always blocked: loopback, link-local, cloud metadata (169.254.169.254 and
  fd00:ec2::254), CGNAT, multicast, every address of the AuraGo host's own network interfaces (this covers its listen
  addresses), port 25. LAN (RFC 1918, ULA) only with `unkernel.network.allow_lan` and only the entries in
  `unkernel.network.allowed_hosts` (host:port or CIDR; other entries are ignored).
- Limits (Stage 2 planning raised "2 connections per login" and "idle 5 min"):
  - at most 4 Wisp connections per login and 16 in all. The page opens one for the guest, one for apk's index
    prefetch and one per running download;
  - 128 streams per connection;
  - 16 MiB of guest data waiting for slow destinations per connection;
  - dial timeout 10 s;
  - a destination that takes no data for 60 s closes the stream (`0x47`);
  - idle timeout 30 min per stream, so idle SSH or IMAP sessions survive.
- Gate: the WebSocket handshake needs a same-host `Origin` and no bearer token. With AuraGo's login off, only a
  browser on the AuraGo computer itself gets the network: loopback, judged after the trusted-proxy rules (§12,
  point 2). The server checks the gate again every 2 s and closes the connection when a switch goes off or the session
  ends.
- `GET /api/unkernel/status` answers `{"network": bool, "reason": "" | "off" | "login" | "session" | "token"}` for the
  desktop window (§4.4). From Stage 3 it also answers `agent`, `agent_reason` and `lang` (see §4.4).
- CLOSE reasons (Wisp v1): `0x02` the destination closed, `0x03` network error, `0x41` invalid (UDP too), `0x42`
  unreachable, `0x43` connect timeout, `0x44` refused, `0x47` transfer or idle timeout, `0x48` blocked by policy,
  `0x49` throttled (stream limit or buffer budget). Blocked destinations are logged at debug level.

## 6. Agent → Linux: bridge and `browser_linux`

### 6.1 Bridge

`wss /api/unkernel/bridge` (same-origin WebSocket, JSON text frames). Its gate is the Wisp gate (§5): a same-host
`Origin`, an AuraGo session and no bearer token; with AuraGo's login off, only loopback after the trusted-proxy rules
(§12, point 2). The server re-checks the gate every 2 s and closes the connection when `unkernel.enabled` or
`unkernel.agent_access` goes off or the session ends. The first frame from the page must be `hello`; anything else
closes the connection with 1002.

- page → server: `hello` (protocol version, page id, mode window/tab, distro, agent allowed, network, running), `state`
  (the same fields, on every change), `result` (request id and either the result or an error code and message).
- server → page: `active` (this page is the active one), `standby` (a newer page took over), `request` (id, operation,
  arguments, timeout), `cancel` (id).
- The newest page wins: its `hello` makes it active, the previous page gets `standby`, and its pending requests fail
  with "page replaced". At most 4 requests are in flight per page; at most 4 bridge connections per login and 8 in all.
  The server waits the operation's timeout plus 10 s for a result; the page enforces the operation's timeout itself.
  Payloads are limited to 16 MiB.

### 6.2 Tool `browser_linux`

Actions:

- `status` — page open?, mode, distro, agent allowed?, network?, running? Answered from the hub's last page report,
  without a round trip.
- `exec` — `command` (run with `sh -lc`), optional `cwd` (default: the user's home), `stdin` (text), `as_root`,
  `timeout_seconds` (default 60, max 600). Returns exit code, signal, stdout, stderr and the omitted byte count per
  stream. Each stream keeps its first and last 256 KiB; the program runs until it ends or times out. Large results then
  go through AuraGo's usual output vault. `as_root` runs as root; the default user `user` (uid 1000) has passwordless
  sudo or doas on both distro images anyway. On timeout or cancel the page kills the whole process group (kwtty starts
  every command in its own session); a command that ends normally leaves its background jobs running.
- `read_file` / `write_file` — `path`, text `content` or `content_base64`, up to 5 MiB. `read_file` returns text when
  the file is valid UTF-8, otherwise base64; `write_file` creates missing parent directories.
- `screenshot` — see §9.

Errors are plain sentences the agent can relay. They cover: page not open, switch "Agent may control" off, Linux not
running, busy (4 requests in flight), page replaced, page closed, timeout, too large, and network requests off for the
agent or the run.

Visibility: the "AuraGo agent" window opens by itself, without taking focus, at the first agent request after each page
start and lists every request (command, output, exit code). The switch "Agent may control" lives in an AuraGo applet of
the page's top bar, is on by default, is saved per browser and, while off, refuses agent requests.

Availability: the tool is available when `unkernel.enabled` and `unkernel.agent_access` are on; it goes through the
normal tool disclosure. While `unkernel.network.enabled` is on, it also needs `agent.allow_network_requests` and the
run's network permission. Its manual says that the Linux runs in the user's browser, that it only works while the page is open,
and that it gives the agent TCP access to the internet under the Wisp rules.

## 7. Linux → Agent: the `aurago` command

- A host command `aurago` (SDK `commands`, `/run/kw/bin/aurago` in the guest). `aurago "question"` or
  `… | aurago` (stdin when no argument), `aurago --help`.
- The first call of a page session (one boot; a reload asks again) opens a consent dialog in the page that shows the
  text: "Allow once" / "Allow for this session" / "Deny". Deny ends the command with exit code 1.
- The page posts to `/v1/chat/completions` with `stream: true`, session `default` and a new ingress marker header
  (`X-AuraGo-Ingress: unkernel`, accepted only on same-origin requests with a valid session). The message is stored
  and shown in the normal AuraGo chat with the marker "Browser Linux"; the streamed answer goes to the command's
  stdout and, as usual, to the chat. Ctrl-C (the command's abort signal) cancels the request.
- One request at a time; at most 30 requests per 10 minutes.
- Launcher tile "AuraGo": a terminal app that runs a small read loop around `aurago` (prompt `aurago> `).

## 8. Shared folder `/mnt/aurago`

- Server: `/api/unkernel/files` (stat, list, read with ranges, write with offset and truncate, mkdir, remove,
  rename). The root is fixed to `unkernel/` in the Virtual Desktop workspace (what the Files app shows as Workspace),
  created on demand and accessed through `os.Root`, so `..` and symlinks cannot escape. Limits: 100 MiB per file,
  1 GiB for the folder.
- Page: an SDK `Fs` over these endpoints with a short attribute cache (about 1 s), mounted at `/mnt/aurago`. Guest
  writes reach AuraGo at once; changes made by the agent or the Files app show in the guest within about a second.
- Planning verifies that the agent's file tools reach this folder.

## 9. The agent sees the screen

- The AuraGo applet in the page has "Share screen with AuraGo". It calls `getDisplayMedia` with `preferCurrentTab`
  (audio off); the browser shows its sharing indicator. The share lasts until the user stops it or the page closes;
  the state goes to the server.
- `browser_linux` `screenshot` (optional `question`): the page draws the current frame onto a canvas (longest side at
  most 1600 px) and returns a PNG. The server stores it in `Workspace/unkernel/screenshots/<UTC time>.png` (the newest
  20 are kept) and, with a `question`, runs the same vision analysis as `analyze_image`. Result: path, size,
  analysis.
- In window mode the capture shows the whole AuraGo tab, including other windows. The share button says so.
- Without an active share the tool says so, and the agent asks the user to share.

## 10. Configuration

```yaml
unkernel:
  enabled: true          # app, /unkernel/ and all endpoints
  agent_access: true     # tool browser_linux; while network.enabled it also needs agent.allow_network_requests
  aurago_command: true   # command aurago in the guest
  shared_folder: true    # /mnt/aurago
  network:
    enabled: true        # Wisp endpoint
    allow_lan: false
    allowed_hosts: []    # host:port or CIDR, used only with allow_lan
```

All switches appear in the Config UI with help texts in all 16 languages. A switched-off part answers its endpoint
with 403, and the page shows that part as off.

## 11. Licences

- `licences/THIRD_PARTY_LIBRARIES.md`: §3 the unkernel page (MIT) and the npm packages its bundle carries (from the
  build's `licenses.md`); §9 the kernel (GPL-2.0-only), busybox (GPL-2.0), the GPL-2.0-or-later glue in `virgl.wasm`
  and `kwvk-naga.wasm`, and the distro images (Alpine and Debian packages under their own licences).
- `ui/unkernel/` carries upstream's `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, the built `licenses.md`, a
  `SOURCES.md`, and the unkernel source tarball of the pinned commit (about 4 MB, as RB338 ships its `sources.zip`).
  `SOURCES.md` names the tag and commit, the Linux 7.3.4 source on kernel.org and the source archives of the distro
  images.
- Open, to be decided by the user: whether this source offer is sufficient for the GPL-2.0 binaries AuraGo now
  distributes (Linux kernel, busybox, GPL packages inside the distro images).

## 12. Security

Trust boundaries:

- Guest programs are untrusted (anything apt or apk installs). The kernel wasm and kwemu isolate them. They reach the
  outside only through Wisp (§5), `aurago` after consent (§7) and `/mnt/aurago` (§8). They have no AuraGo cookies:
  their TCP connections leave from the AuraGo server through Wisp. The guest preview was the exception: the preview and
  desktop iframes have no `sandbox` and are same-origin with AuraGo, so HTML a guest serves under `/unkernel/vm/` runs
  as AuraGo itself. Through `parent` and `top` it reaches the AuraGo window and can call every AuraGo API the signed-in
  user can, with the SameSite=Strict session cookie. Stage 1 was not exploitable from outside: the guest had no network
  and no shared folder, so only the user could put content there; the vmId is 6 random bytes, so a cross-site page
  cannot address it; SameSite=Strict keeps the session out of cross-site frames and navigations. The user accepted it
  for Stage 1 (option (a), 2026-12-02).
  From Stage 2 content from the internet reaches the guest (apt, npm, pip, git, Store server apps), and a guest program
  can ask to open the preview (`open http://localhost:…`): one confirm click would hand that content AuraGo's session.
  **Decision 2026-12-02: the preview is switched off from Stage 2 (§4.2 item 5).** A sandbox does not help: without
  `allow-same-origin` the guest page gets an opaque origin and the service worker no longer handles its requests, so the
  preview breaks; with it the sandbox protects nothing. A dedicated origin was the alternative: a second port with its
  own service worker and a relay frame. Ports separate neither cookies nor SameSite, so it would also need an Origin
  check across AuraGo's APIs and a second port in Docker, reverse proxies and Tailscale. It stays possible as a later
  stage of its own.
- The page is checked-in, pinned code on AuraGo's origin and has the same power as the rest of the AuraGo UI. It
  changes only through the vendor script (lockfile at the tag, hashed binaries, reviewed diff).
- Agent → Linux: guest output is untrusted tool output and gets the existing tool-output protection.
  `browser_linux` gives the agent raw TCP egress under the Wisp rules; that is why it has its own switch and says so
  in its manual. Decided 2026-12-02: while the guest network is on, `browser_linux` also needs
  `agent.allow_network_requests` and the run's network permission (§6.2).

Points for the security review (Stages 2 to 4):

1. `aurago` messages after "Allow for this session" are normal user turns. A malicious guest program could use that.
   Should they be classified as external ingress (like e-mail) instead?
2. Wisp while AuraGo login is disabled: anyone who reaches the port gets an egress proxy. Decided in Stage 2 planning:
   Wisp refuses when login is off, unless the request comes from loopback after the trusted-proxy rules (§5).
3. Agent egress through `browser_linux` next to AuraGo's own web-tool restrictions. Decided before Stage 3: the tool
   follows the guest network's Wisp rules; while that network is on it also needs `agent.allow_network_requests` and
   the run's network permission (§6.2).
4. Supply chain of the page bundle on updates.
5. Screenshots in window mode include other AuraGo windows (consent-based, documented).

## 13. Error handling

- Browser without JSPI: the window shows a hint; the page itself also reports it.
- Asset set missing: 503 with the usual message. The standalone asset-recovery server (`RunAssetRecovery`) serves only its recovery UI and answers 404 for every other path, `/unkernel/` included; only a full server without the asset set answers 503.
- Wisp: blocked or unreachable destinations close the stream with a reason; the guest sees refused or reset.
- Network not available for this browser (a switch is off, or the login rule): the window boots the page with `net=0`
  and its note says why. An open Wisp connection closes within 2 s when a switch goes off or the session ends.
- Bridge: each case of §6.2 is a clear tool error: page not open, switch off, Linux not running, busy, page replaced,
  page closed, timeout, too large, network requests off for the agent or the run. On timeout or cancel the page kills
  the guest's process group.
- Page already running in another tab: the page's disk lock reports it; the window adds a hint.
- Shared folder: quota and I/O errors map to errno values (ENOSPC, EIO, EACCES).
- Screen share ended by the user: state update; `screenshot` reports it.

## 14. Tests

Essential tests only.

- Go unit tests in `internal/unkernel`: Wisp (handshake, credit, UDP refused, blocks for loopback, LAN, metadata and
  port 25, DNS pinning), files (`..`, symlink escape,
  limits), serving (COOP/COEP/CSP headers, Range on `.erofs`, `.wasm.gz` without `Content-Encoding`, gzip middleware
  skipped).
- Bridge and tool (short): `internal/unkernel/bridge_test.go` covers no page, a round trip, agent off without a request
  frame, newest page wins (the old page gets standby, its pending requests fail), timeout sends cancel, and the gate
  closes the connection. `internal/tools/browser_linux_test.go` covers the validation and error sentences (table), exec
  pass-through and write_file sending base64.
- Tool tests: dispatch, schema, config gates, tool disclosure.
- Guards: `TestShippedWebAssetsLoadNothingExternal` covers `ui/unkernel`; `vendor.mjs --check`.
- One browser test (rod, Chrome with JSPI): boot Alpine in the AuraGo window, `exec` through the bridge, a round trip
  through `/mnt/aurago`, Wisp to a local test server through the existing `AURAGO_SSRF_ALLOW_LOOPBACK` escape hatch
  (a test resolver maps a test host name to 127.0.0.1; inside the guest, 127.0.0.1 is the guest itself). For Stage 3 it covers exec through the bridge, the agent window entry, the switch-off sentence and
  the group kill on timeout.
- By hand on aurago-test: a demo checklist with the Debian desktop and a GUI app, `apt install`, agent exec,
  `aurago`, shared folder, screenshot.

## 15. Stages

Each stage has its own commits, demo, i18n and documentation.

1. **Hosting.** Starts with a spike: build the page with base `/unkernel/`, serve it with the headers of §4.3, boot
   Alpine without network in the window and in a tab, check worker mode, service worker and preview paths. If the
   base path cannot work, the fallback is a dedicated origin (a second listener) for the page. Then: vendor script,
   patch set, checked-in build, serving, desktop app, licences. Demo: the Debian desktop boots without network.
2. **Internet.** Wisp server, `unkernel.network` config and its Config UI, the status endpoint, the guest preview
   switched off and page downloads over Wisp (two more page patches). Demo: `apt install` works. Plan:
   `plans/2026-12-02-unkernel-stage2-network.md`.
3. **Agent → Linux.** Bridge hub, `browser_linux` (status, exec, read_file, write_file), agent window, switch. Plan:
   `plans/2026-12-02-unkernel-stage3-agent.md`.
4. **Linux → Agent.** `aurago`, consent dialog, chat ingress, launcher tile.
5. **Shared folder.** File service and the page's `Fs`.
6. **Screen.** Share button, `screenshot`, vision.

## 16. To verify during planning

- How `ui/` files are served (embedded FS or asset set directory) and whether Range requests work on them.
- Whether the main UI's CSP and Permissions-Policy allow the iframe and the features in §4.4.
- How the web chat shows a message that arrives through `/v1/chat/completions` with session `default` from another
  client, and where the ingress marker fits.
- Which language-file route the page can use for its strings. Answer: the page asks `/api/unkernel/status` for `lang`
  and loads `/api/i18n?lang=<lang>&sections=unkernel` (locale area `ui/lang/unkernel/`), with English as fallback.
- That the agent's file tools reach `Workspace/unkernel/`.
- The Chrome version of the rod test setup (JSPI needs 137+).

## 17. Not in the first delivery

UDP over Wisp, Tailscale, several active pages at once, cropping the screenshot to the window, a server-side VM,
automated tests of the Debian GUI apps, and AuraGo integration of the page's serial, USB and Bluetooth features
(they keep working as upstream offers them).
