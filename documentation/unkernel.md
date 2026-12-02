# Linux in the browser (unkernel)

The desktop app **Linux (unkernel)** runs a real Linux in your browser. [unkernel](https://github.com/pithings/unkernel) is the Linux kernel compiled to WebAssembly, with Alpine or Debian on top and a desktop of its own. AuraGo ships the page and every file it needs; the Linux runs in the browser that opens it, not on the AuraGo server.

The guest's internet goes through AuraGo: the page tunnels the guest's TCP connections to AuraGo, and AuraGo connects to public internet addresses only. `apk add` and `apt install` work. Later versions connect the Linux to the agent.

## Open it

- **In a window:** Start menu, category Development, *Linux (unkernel)*. In the window the Linux runs on one CPU in a Web Worker, so the desktop stays responsive.
- **In its own tab:** *Open in own tab* ends the Linux in the window and opens it in a tab of its own. That tab is cross-origin isolated and uses several CPUs. The window then offers *Start here again*; close the tab first, because the data disk works in one place at a time. If the browser blocks the new tab, the Linux starts in the window again and says so.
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
- With AuraGo's login switched off, the network works only in a browser on the AuraGo computer itself. Anyone else who reaches the port could otherwise use it as a proxy.
- Limits:
  - 4 connections per login (the guest, apk's index prefetch and downloads) and 16 in all;
  - 128 streams per connection;
  - 16 MiB of waiting data per connection;
  - 10 s to connect;
  - a stream ends after 60 s without progress or 30 min idle.
- Store apps: the page fetches their downloads over the same tunnel as plain HTTP and checks each file's pinned SHA-256. A file served only over HTTPS (the model of the llama.cpp and Ollama apps on huggingface.co) is fetched by the app inside the Linux instead, which takes longer.
- Switching the network off closes open connections within 2 seconds; the window then starts the Linux without a network.
- A Reboot inside a window that started without a network saves the page's network as off, because the page reloads itself without AuraGo's `net=0`. The next time the window starts the Linux with the network, it clears that saved setting.

## Configuration

```yaml
unkernel:
    enabled: true          # the Desktop app and its page at /unkernel/
    network:
        enabled: true      # the guest's internet through AuraGo
        allow_lan: false   # also LAN addresses, only those in allowed_hosts
        allowed_hosts: []  # host:port or CIDR, e.g. 192.168.1.10:8080 or 192.168.1.0/24
```

Config UI: *Virtual Desktop*, section *Linux in the browser (unkernel)*. When `enabled` is off, the app disappears from the desktop (after a reload) and `/unkernel/` answers 403. The network switches apply to new connections at once; open connections close within 2 seconds when the network is switched off.

## How AuraGo serves it

- Path `/unkernel/`, behind the normal AuraGo login. The files come from the web asset set (`ui/unkernel/` in the source tree).
- Every response carries `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin`, a `Permissions-Policy` that names exactly the desktop iframe's features for AuraGo's own origin (`display-capture`, `fullscreen`, `clipboard-read`, `clipboard-write`, `camera`, `microphone`, `serial`, `usb`, `bluetooth`, all `=(self)`; `midi=()` stays off) and the page's own Content-Security-Policy, which allows connections only to AuraGo's origin.
- Kernels (`*.wasm.gz`) and distro images (`*.erofs`) are the pinned release files under `/unkernel/release/<tag>/`. They go out byte for byte, with Range support and a year-long immutable cache.
- `/unkernel/vm/…` was the guest preview's scope. The preview is switched off; the server answers 404 there.
- `/api/unkernel/wisp` carries the guest network (WebSocket, same-host `Origin`, AuraGo session); `/api/unkernel/status` tells the window whether the network may run for this browser.

Which release files each mode loads (measured):

- The window (one CPU, Web Worker) loads `unkernel-up.wasm.gz`.
- The tab (several CPUs) loads `unkernel-smp.wasm.gz`.
- The distro image is read with Range requests, only the parts the guest touches. Alpine's boot fetched the first 1 MiB of `alpine.erofs`; Debian's boot fetched the first 4 MiB of the 74 MiB `debian.erofs`.

Measured boot to the shell prompt in Chrome 158: Alpine about 5 s in the tab and about 1.5 s in the window (warm cache); Debian about 5 s in the tab.

## What AuraGo changed

AuraGo builds the upstream page with four patches (`scripts/unkernel/patches/`):

1. `0001-base-path.patch`: the page lives under `/unkernel/` (Vite base, service worker `/unkernel/vm-sw.js` with scope `/unkernel/vm/`, preview paths, manifest, licence link); the release files load from `/unkernel/release/`; the page leaves AuraGo's own service worker alone.
2. `0002-no-external-reach.patch`: no requests to other hosts. That means no package mirror routes, the built-in wallpaper instead of photos from picsum.photos, and no Tailscale; the online documentation opens in a new tab instead of a frame. Nothing loads from another host on its own: the About dialog's credit links and the Docs button open a new tab only on click (`noopener`), and the page CSP blocks any other external load.
3. `0003-no-guest-preview.patch`: the guest preview is off. There is no preview service worker (the one an older build registered removes itself), no Browser window and no Open in the Ports applet. The guest's `open http://localhost:…` refuses with a hint.
4. `0004-network-through-aurago.patch`: every download of the page goes over its Wisp connection to AuraGo, never directly to another host. The network settings say "Through AuraGo" and no longer offer custom Wisp servers. A saved or `?wisp=` server list is ignored.

## Updating unkernel

1. Raise `tag` and `commit` in `scripts/unkernel/pin.json`. Take `abi`, `base`, `linux` and the `release` entries from the new release's `page.json`, and check `sources` against `kernel/build.sh` and `guest/base/pins.sh`.
2. Rebase the patches on the new tag and export them again (`git diff` with `a/` and `b/` prefixes).
3. Run `node scripts/unkernel/vendor.mjs` (Node 24, git, network; on Windows a short `--work` directory such as `C:\disposable\ukw`). It rebuilds `ui/unkernel/` and the file hashes in `pin.json`.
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
| The Linux has no internet | The window's note says why: `unkernel.network.enabled` is off, or AuraGo's login is off and this browser is not on the AuraGo computer. If the page's own network setting is *Off*, choose *Through AuraGo* in its Network applet and reboot the Linux. |
| A LAN host is unreachable | LAN addresses need `unkernel.network.allow_lan` and an `allowed_hosts` entry (host:port or CIDR). Loopback and AuraGo's own addresses are always blocked. |
| `open http://localhost:8000` in the guest refuses | The guest preview is off; use a browser inside the Linux. |
