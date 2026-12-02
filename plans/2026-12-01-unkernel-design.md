# unkernel in AuraGo — design

Date: 2026-12-01. Status: approved by the user in chat, section by section (purpose "shared Linux" as a tech demo with a
real AuraGo connection in the browser; the real unkernel.dev desktop; all four connections; window plus own tab;
`aurago` in the normal chat; delivery B "check everything in").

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
   default and the picsum option hidden, the Tailscale network mode hidden, online docs reduced to a link. Store apps that download in the page itself (model files from huggingface.co, llama.cpp from github.com, ubuntu-base, k3s and filmcraft from mirror.unkernel.dev) are blocked by the page CSP and cannot install in Stage 1, and the Control Center's random-wallpaper tile (picsum photos) is removed; how the page may reach those hosts is a Stage 2 question.
3. AuraGo module (`web/src/aurago/`): bridge client, host command `aurago`, `/mnt/aurago` mount, the "AuraGo agent"
   window, the AuraGo taskbar applet (bridge state, "Agent may control" switch, screen share button), the consent
   dialog, strings loaded from AuraGo's language files with English fallback. Hooked into the kernel creation
   (`commands`, `mounts`) and the launcher (tile "AuraGo").
4. Network applet text: "Internet through AuraGo".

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

## 5. Internet: Wisp server

`wss /api/unkernel/wisp` (same-origin WebSocket, AuraGo session required):

- Wisp v1. On open the server sends CONTINUE on stream 0 with a credit of 128 packets per TCP stream and grants new
  credit as it drains. CONNECT type TCP dials; type UDP is refused with CLOSE reason `0x41`.
- The server resolves the host name, checks every candidate address with the existing SSRF rules
  (`validatedSSRFDialTarget` in `internal/security`) and dials the checked IP (no DNS rebinding).
- Default policy: public internet only. Always blocked: loopback, link-local, cloud metadata, CGNAT, multicast,
  AuraGo's own listen addresses, port 25. LAN (RFC 1918, ULA) only with `unkernel.network.allow_lan` and only the
  entries in `unkernel.network.allowed_hosts` (host:port or CIDR).
- Limits: at most 2 Wisp connections per login, 128 streams per connection, dial timeout 10 s, idle timeout 5 min per
  stream.
- CLOSE reasons (Wisp v1): `0x42` unreachable, `0x43` connect timeout, `0x44` refused, `0x47` transfer timeout,
  `0x48` blocked by policy, `0x49` throttled (stream or connection limit). Blocked destinations are logged at debug
  level.

## 6. Agent → Linux: bridge and `browser_linux`

### 6.1 Bridge

`wss /api/unkernel/bridge` (same-origin WebSocket, AuraGo session required), JSON messages:

- page → server: `hello` (protocol version, page id, mode window/tab, distro, agent allowed, screen shared), `state`
  (changes of those), `result` (request id, ok, result or error).
- server → page: `request` (id, op, arguments), `cancel` (id), `standby` (another page became active).
- The most recently connected page is the active one. Requests time out after the operation's timeout plus 10 s; a
  cancelled or timed-out exec kills the guest process. Payloads are limited to 16 MiB.

### 6.2 Tool `browser_linux`

Actions:

- `status` — page open?, mode, distro, agent allowed?, screen shared?
- `exec` — `command` (run with `sh -lc`), optional `cwd`, `stdin`, `as_root` (default: user `user`, uid 1000,
  passwordless sudo), `timeout_seconds` (default 60, max 600). Returns exit code, signal, stdout, stderr; 64 KiB per
  stream inline, longer output through AuraGo's existing handling of large tool output.
- `read_file` / `write_file` — `path`, text `content` or `content_base64`, up to 5 MiB.
- `screenshot` — see §9.

Errors are plain sentences the agent can relay: page not open, agent switch off in the page, timeout, page closed
during the request.

Visibility: every agent request appears live in a page window "AuraGo agent" (command, output, exit code). The
taskbar switch "Agent may control" (default on) refuses agent requests while off.

The tool is available when `unkernel.enabled` and `unkernel.agent_access` are on; it goes through the normal tool
disclosure. Its manual says that the Linux runs in the user's browser, that it only works while the page is open,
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
  agent_access: true     # tool browser_linux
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
  their TCP connections leave from the AuraGo server through Wisp. The guest preview is the exception: the preview and
  desktop iframes have no `sandbox` and are same-origin with AuraGo, so HTML a guest serves under `/unkernel/vm/` runs
  as AuraGo itself. Through `parent` and `top` it reaches the AuraGo window and can call every AuraGo API the signed-in
  user can, with the SameSite=Strict session cookie. Stage 1 is not exploitable from outside: the guest has no network
  and no shared folder, so only the user can put content there; the vmId is 16 random bytes, so a cross-site page cannot
  address it; SameSite=Strict keeps the session out of cross-site frames and navigations. Content from outside reaching
  the guest filesystem (Stage 2: Wisp/apt, `/mnt/aurago`, the `aurago` command), or a reflected-XSS guest web app plus a
  lure that contains the vmId, changes this. Before Stage 2 decide between a sandboxed preview frame (a patch to the
  vendored bundle), a separate origin, or disabling the preview (Stage 1 plan, open item 3; accepted for Stage 1 as
  option (a) on 2026-12-02).
- The page is checked-in, pinned code on AuraGo's origin and has the same power as the rest of the AuraGo UI. It
  changes only through the vendor script (lockfile at the tag, hashed binaries, reviewed diff).
- Agent → Linux: guest output is untrusted tool output and gets the existing tool-output protection.
  `browser_linux` gives the agent raw TCP egress under the Wisp rules; that is why it has its own switch and says so
  in its manual.

Points for the security review (Stages 2 to 4):

1. `aurago` messages after "Allow for this session" are normal user turns. A malicious guest program could use that.
   Should they be classified as external ingress (like e-mail) instead?
2. Wisp while AuraGo login is disabled: anyone who reaches the port gets an egress proxy. Option: refuse Wisp when
   login is off, unless the request comes from loopback.
3. Agent egress through `browser_linux` next to AuraGo's own web-tool restrictions.
4. Supply chain of the page bundle on updates.
5. Screenshots in window mode include other AuraGo windows (consent-based, documented).

## 13. Error handling

- Browser without JSPI: the window shows a hint; the page itself also reports it.
- Asset set missing: 503 with the usual message. The standalone asset-recovery server (`RunAssetRecovery`) serves only its recovery UI and answers 404 for every other path, `/unkernel/` included; only a full server without the asset set answers 503.
- Wisp: blocked or unreachable destinations close the stream with a reason; the guest sees refused or reset.
- Bridge: page closed, timeout (the guest process is killed), switch off, payload too large: each a clear tool error.
- Page already running in another tab: the page's disk lock reports it; the window adds a hint.
- Shared folder: quota and I/O errors map to errno values (ENOSPC, EIO, EACCES).
- Screen share ended by the user: state update; `screenshot` reports it.

## 14. Tests

Essential tests only.

- Go unit tests in `internal/unkernel`: Wisp (handshake, credit, UDP refused, blocks for loopback, LAN, metadata and
  port 25, DNS pinning), hub (no page, timeout, newest page wins, payload limit), files (`..`, symlink escape,
  limits), serving (COOP/COEP/CSP headers, Range on `.erofs`, `.wasm.gz` without `Content-Encoding`, gzip middleware
  skipped).
- Tool tests: dispatch, schema, config gates, tool disclosure.
- Guards: `TestShippedWebAssetsLoadNothingExternal` covers `ui/unkernel`; `vendor.mjs --check`.
- One browser test (rod, Chrome with JSPI): boot Alpine in the AuraGo window, `exec` through the bridge, a round trip
  through `/mnt/aurago`, Wisp to a local test server through the existing `AURAGO_SSRF_ALLOW_LOOPBACK` escape hatch.
- By hand on aurago-test: a demo checklist with the Debian desktop and a GUI app, `apt install`, agent exec,
  `aurago`, shared folder, screenshot.

## 15. Stages

Each stage has its own commits, demo, i18n and documentation.

1. **Hosting.** Starts with a spike: build the page with base `/unkernel/`, serve it with the headers of §4.3, boot
   Alpine without network in the window and in a tab, check worker mode, service worker and preview paths. If the
   base path cannot work, the fallback is a dedicated origin (a second listener) for the page. Then: vendor script,
   patch set, checked-in build, serving, desktop app, licences. Demo: the Debian desktop boots without network.
2. **Internet.** Wisp server, `unkernel.network` config. Demo: `apt install` works.
3. **Agent → Linux.** Bridge hub, `browser_linux` (status, exec, read_file, write_file), agent window, switch.
4. **Linux → Agent.** `aurago`, consent dialog, chat ingress, launcher tile.
5. **Shared folder.** File service and the page's `Fs`.
6. **Screen.** Share button, `screenshot`, vision.

## 16. To verify during planning

- How `ui/` files are served (embedded FS or asset set directory) and whether Range requests work on them.
- Whether the main UI's CSP and Permissions-Policy allow the iframe and the features in §4.4.
- How the web chat shows a message that arrives through `/v1/chat/completions` with session `default` from another
  client, and where the ingress marker fits.
- Which language-file route the page can use for its strings.
- That the agent's file tools reach `Workspace/unkernel/`.
- The Chrome version of the rod test setup (JSPI needs 137+).

## 17. Not in the first delivery

UDP over Wisp, Tailscale, several active pages at once, cropping the screenshot to the window, a server-side VM,
automated tests of the Debian GUI apps, and AuraGo integration of the page's serial, USB and Bluetooth features
(they keep working as upstream offers them).
