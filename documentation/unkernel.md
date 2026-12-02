# Linux in the browser (unkernel)

The desktop app **Linux (unkernel)** runs a real Linux in your browser. [unkernel](https://github.com/pithings/unkernel) is the Linux kernel compiled to WebAssembly, with Alpine or Debian on top and a desktop of its own. AuraGo ships the page and every file it needs; the Linux runs in the browser that opens it, not on the AuraGo server.

The guest's internet goes through AuraGo: the page tunnels the guest's TCP connections to AuraGo, and AuraGo connects to public internet addresses only. `apk add` and `apt install` work. The AuraGo agent can run commands in the Linux and read and write its files while the page is open; see *Agent access*.

## Open it

- **In a window:** Start menu, category Development, *Linux (unkernel)*. In the window the Linux runs on one CPU in a Web Worker, so the desktop stays responsive.
- **In its own tab:** *Open in own tab* ends the Linux in the window and opens it in a tab of its own. That tab is cross-origin isolated and uses several CPUs. The window then offers *Start here again*; close the tab first, because the data disk works in one place at a time. If the browser blocks the new tab, the Linux keeps running in the window and shows a notice.
- **Distro:** Debian with its desktop starts by default. Alpine is smaller and boots faster; choose it with the page's Distro setting.

Browser requirements:

- WebAssembly stack switching (JSPI): Chrome or Edge 137+, or Safari 27+ (Firefox only in Nightly behind a flag). Without it the window says so instead of starting.
- HTTPS or `localhost`. AuraGo's default HTTPS works. Over plain HTTP on a LAN address the browser offers no service worker, no OPFS and no cross-origin isolation: the window still runs on one CPU, but the multi-CPU tab does not work.

## Data

- The page keeps a persistent data disk in your browser (OPFS, or IndexedDB where OPFS is not available), per browser and per AuraGo address. Clearing the site data of your AuraGo address deletes it, together with AuraGo's own browser data.
- The disk counts against the storage quota of AuraGo's origin.
- Only one page per browser can run the disk (Web Lock `kwdisk:kwdata-v1`); a second window or tab reports that the disk is busy.
- Closing the window or the tab stops the Linux at once, like pulling the plug. Run `sync` in the terminal first.
- The page's own settings live in `localStorage` keys starting with `kw.`. To reset the page, use its own reset option in its settings. AuraGo does not ship upstream's `reset.html`: it would also clear AuraGo's service worker and storage.

## Configuration

## Network

- The page tunnels the guest's TCP connections to AuraGo over a WebSocket (`/api/unkernel/wisp`, the Wisp protocol). AuraGo resolves the names and connects; the guest's DNS answers are placeholders from 198.18.0.0/15.
- Allowed: public internet addresses.
- Always blocked: loopback, link-local, cloud metadata, CGNAT, multicast, every address of the AuraGo host itself and port 25 (mail).
- LAN addresses (10/8, 172.16/12, 192.168/16, fc00::/7) need `unkernel.network.allow_lan` and an `allowed_hosts` entry.
- UDP is not carried; DNS works through the page.
- The guest sees a blocked destination as a refused or reset connection; AuraGo logs it at debug level.
- With AuraGo's login switched off, the network needs a direct localhost or loopback-IP connection. Reverse proxies require an AuraGo session.
- Limits:
  - 4 connections per login (the guest, apk's index prefetch and downloads) and 16 in all;
  - 128 streams per connection;
  - 16 MiB of waiting data per connection;
  - 10 s to connect;
  - a stream ends after 60 s without progress or 30 min idle.
- Store apps: the page fetches their downloads over the same tunnel as plain HTTP and checks each file's pinned SHA-256. A file served only over HTTPS (the model of the llama.cpp and Ollama apps on huggingface.co) is fetched by the app inside the Linux instead, which takes longer.
- Switching the network off closes open connections at the next gate check (every 2 seconds). Narrowing the LAN allowlist closes the affected TCP streams at the next check and leaves allowed streams connected.
- A Reboot inside a window that started without a network saves the page's network as off, because the page reloads itself without AuraGo's `net=0`. The next time the window starts the Linux with the network, it clears that saved setting.

## Network configuration

```yaml
unkernel:
    enabled: true          # the Desktop app and its page at /unkernel/
    agent_access: true   # tool browser_linux; while network.enabled it also needs agent.allow_network_requests
    network:
        enabled: true      # the guest's internet through AuraGo
        allow_lan: false   # also LAN addresses, only those in allowed_hosts
        allowed_hosts: []  # host:port or CIDR, e.g. 192.168.1.10:8080 or 192.168.1.0/24
```

Config UI: *Virtual Desktop*, section *Linux in the browser (unkernel)*. When `enabled` is off, the app disappears from the desktop (after a reload) and `/unkernel/` answers 403. The window checks the current network gate at startup and when handing the guest off to its own tab.

## Agent access

The AuraGo agent uses the Linux through the tool `browser_linux`. It works only while the page is open and its Linux runs; the tool never touches the AuraGo host.

- `status`: what the page last reported (open, mode, distro, agent allowed, network, running). It makes no round trip to the Linux.
- `exec`: runs `command` with `sh -lc` (at most 32 KiB). Optional: `cwd` (default: the user's home), `stdin` (at most 1 MiB), `as_root` and `timeout_seconds` (1 to 600, default 60). The answer has the exit code, the signal, `timed_out`, the duration, the stdout and stderr, and the number of omitted bytes per stream. Each stream keeps its first and last 256 KiB.
- `read_file` and `write_file` handle files of at most 5 MiB. Reads use Base64 for binary data or text that exceeds the JSON response limit. Writes create missing parent directories and replace a regular file only after staging and checking the complete content. Existing mode and ownership are preserved or the write fails before replacement. A symlink to a regular file resolves to its target.

Requirements:

- `unkernel.enabled` and `unkernel.agent_access` (on by default), and the page's bridge to AuraGo (`/api/unkernel/bridge`, opened by the page itself).
- While `unkernel.network.enabled` is on, also `agent.allow_network_requests` and the run's network permission. The agent and the user share the one Wisp connection under the same rules.
- Only the main agent (chat, missions, cron) may use the tool. Co-agents and A2A peers are refused.
- The first call with an active guest binds the run and its approvals to that activation. A takeover, reconnect or close invalidates the binding. A new run can use the current guest. Approval previews identify the selected guest.

Page controls:

- The switch *Agent may control* in the AuraGo applet of the Linux's top bar. It is saved per browser and on by default. Switched off, the agent's requests are refused at once.
- The window *AuraGo agent* lists every request with its command or path and its result. It opens without taking focus at the first request after each page start.
- If a sent command or write loses its reply, AuraGo reports that the guest may have executed it. Check the original guest before trying again.

Effect at dispatch:

- With AuraGo's default settings (`agent.action_policy.enabled: false`) `exec` and `write_file` run without a prompt. The user sees them live in the page and can switch the agent off there.
- Always refused: a registered Vault secret written in the arguments (as text, URL-encoded, or for `write_file` inside `content_base64`), and a private URL after untrusted contact. Arguments must use the schema's exact lower-case names; any other key is refused.
- Copying 48 or more characters of earlier isolated output into the arguments asks once, even with the policy off, and is refused when the run is unattended.
- With the action policy on, every `exec` and `write_file` asks for approval. A call over 32 KiB cannot be approved and needs an allow rule.
- Timeout or cancel kills the whole process group of the command. A normal end kills nothing: a background job started with `&` keeps running.

Errors are sentences the agent relays to you, for example:

- "The browser Linux is not open. Ask the user to open the app "Linux (unkernel)" in the AuraGo desktop."
- "The switch "Agent may control" is off in the browser Linux. Ask the user to turn it on in the AuraGo applet of the Linux's top bar."
- "The Linux in the browser is not running (it is stopped or still starting). Ask the user to start it."
- "The browser Linux is already running 4 agent requests. Wait for them to finish."
- "The browser Linux did not answer in time; the request was cancelled."
- "The browser Linux could not do it: " followed by the page's own message.

## How AuraGo serves it

- Path `/unkernel/`, behind the normal AuraGo login. The files come from the web asset set (`ui/unkernel/` in the source tree).
- Every response carries `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin`, a `Permissions-Policy` that names exactly the desktop iframe's features for AuraGo's own origin (`display-capture`, `fullscreen`, `clipboard-read`, `clipboard-write`, `camera`, `microphone`, `serial`, `usb`, `bluetooth`, all `=(self)`; `midi=()` stays off) and the page's own Content-Security-Policy, which allows connections only to AuraGo's origin.
- Kernels (`*.wasm.gz`) and distro images (`*.erofs`) are the pinned release files under `/unkernel/release/<tag>/`. They go out byte for byte, with Range support and a year-long immutable cache.
- `/unkernel/vm/…` was the guest preview's scope. The preview is switched off; the server answers 404 there.
- `/api/unkernel/wisp` carries the guest network. `/api/unkernel/status` reports the network and agent gates for this browser.
- `/api/unkernel/bridge` is the agent bridge. It answers 403 while `unkernel.enabled` or `unkernel.agent_access` is off. Both WebSockets check the browser's origin against AuraGo's trusted request scheme and authority and use the AuraGo session. Direct loopback is the exception when login is off.

Which release files each mode loads (measured):

- The window (one CPU, Web Worker) loads `unkernel-up.wasm.gz`.
- The tab (several CPUs) loads `unkernel-smp.wasm.gz`.
- The distro image is read with Range requests, only the parts the guest touches. Alpine's boot fetched the first 1 MiB of `alpine.erofs`; Debian's boot fetched the first 4 MiB of the 74 MiB `debian.erofs`.

Measured boot to the shell prompt in Chrome 158: Alpine about 5 s in the tab and about 1.5 s in the window (warm cache); Debian about 5 s in the tab.

## What AuraGo changed

AuraGo builds the upstream page with five patches (`scripts/unkernel/patches/`):

1. `0001-base-path.patch`: the page lives under `/unkernel/` (Vite base, service worker `/unkernel/vm-sw.js` with scope `/unkernel/vm/`, preview paths, manifest, licence link); the release files load from `/unkernel/release/`; the page leaves AuraGo's own service worker alone.
2. `0002-no-external-reach.patch`: no requests to other hosts. That means no package mirror routes, the built-in wallpaper instead of photos from picsum.photos, and no Tailscale; the online documentation opens in a new tab instead of a frame. Nothing loads from another host on its own: the About dialog's credit links and the Docs button open a new tab only on click (`noopener`), and the page CSP blocks any other external load.
3. `0003-no-guest-preview.patch`: the guest preview is off. There is no preview service worker (the one an older build registered removes itself), no Browser window and no Open in the Ports applet. The guest's `open http://localhost:…` refuses with a hint.
4. `0004-network-through-aurago.patch`: every download of the page goes over its Wisp connection to AuraGo, never directly to another host. The network settings say "Through AuraGo" and no longer offer custom Wisp servers. A saved or `?wisp=` server list is ignored.
5. `0005-aurago-agent.patch`: the bridge client, the *AuraGo agent* window and the applet with the *Agent may control* switch. The page reports its state to `/api/unkernel/bridge` and runs the agent's requests in its own Linux.

## Updating unkernel

1. Raise `tag` and `commit` in `scripts/unkernel/pin.json`. Take `abi`, `base`, `linux` and the `release` entries from the new release's `page.json`, and check `sources` against `kernel/build.sh` and `guest/base/pins.sh`.
2. Rebase the patches on the new tag and export them again (`git diff` with `a/` and `b/` prefixes).
3. Run `node scripts/unkernel/vendor.mjs` (Node 24, git, network; on Windows a short `--work` directory such as `C:\disposable\ukw`). It rebuilds `ui/unkernel/` and records the output hashes and the build input digest in `pin.json`. Changes to the pin inputs, patch set or vendor script require this rebuild.
4. Review the diff of the built page (supply chain). Run `node scripts/unkernel/vendor.mjs --check`, `go test ./internal/unkernel` and the browser test, update the licence rows, and commit with `git add -f ui/unkernel`.

## Licences and sources

The page and SDK are MIT. The kernel bundles contain Linux and BusyBox (GPL-2.0-only); the GL and Vulkan modules are GPL-2.0-or-later; the distro images hold packages under their own licences. `ui/unkernel/` ships `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, the page's `licenses.md`, `SOURCES.md` and the source archive of the pinned commit. See also `licences/THIRD_PARTY_LIBRARIES.md`.

## Limits and security notes

- The guest preview is switched off. A web page that a server in the guest serves would run on AuraGo's origin, as AuraGo itself, with your sign-in. View such pages with a browser inside the Linux instead (`curl`, `w3m`, or Ladybird, Firefox or Chromium from the apps).
- Programs in the guest are untrusted. Their connections leave from the AuraGo server under the rules in *Network*; they get no AuraGo sign-in.
- The page is pinned, checked-in code on AuraGo's origin. It changes only through `scripts/unkernel/vendor.mjs` and a reviewed commit.
- The window lets the page ask for camera, microphone, screen capture, clipboard, serial, USB and Bluetooth; the browser asks you before any of them is used.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `/unkernel/` answers 503 "web resources unavailable" | The web asset set is missing or older than this AuraGo: install the matching asset set and restart. |
| `/unkernel/` answers 403 | `unkernel.enabled` is off. |
| The window says the browser cannot run the Linux | No JSPI: update the browser (Chrome/Edge 137+ or Safari 27+). |
| The window says the Linux already runs in another tab | Close that tab or the other window, then *Start here again*. |
| Only one CPU in the tab | The page is not cross-origin isolated: open AuraGo over HTTPS or localhost. |
| The Linux has no internet | Check `unkernel.network.enabled`. With login off, open AuraGo directly over localhost or a loopback IP. With a reverse proxy, sign in. If the page's own network setting is *Off*, choose *Through AuraGo* in its Network applet and reboot the Linux. |
| A LAN host is unreachable | LAN addresses need `unkernel.network.allow_lan` and an `allowed_hosts` entry (host:port or CIDR). Loopback and AuraGo's own addresses are always blocked. |
| `open http://localhost:8000` in the guest refuses | The guest preview is off; use a browser inside the Linux. |
| The agent says the browser Linux is not open | Open the app *Linux (unkernel)*; the note in the applet says why. |
| The agent cannot use the Linux, the tool is missing | The applet's note names the switch: `unkernel.agent_access`, or `agent.allow_network_requests` while the guest network is on. |
