# Linux in the browser (unkernel)

The desktop app **Linux (unkernel)** runs a real Linux in your browser. [unkernel](https://github.com/pithings/unkernel) is the Linux kernel compiled to WebAssembly, with Alpine or Debian on top and a desktop of its own. AuraGo ships the page and every file it needs; the Linux runs in the browser that opens it, not on the AuraGo server.

This version has no network in the guest: no `apk add`, no `apt install`. Later versions route the guest's internet through AuraGo and connect it to the agent.

## Open it

- **In a window:** Start menu, category Development, *Linux (unkernel)*. In the window the Linux runs on one CPU in a Web Worker, so the desktop stays responsive.
- **In its own tab:** *Open in own tab* ends the Linux in the window and opens it in a tab of its own. That tab is cross-origin isolated and uses several CPUs. The window then offers *Start here again*; close the tab first, because the data disk works in one place at a time. If the browser blocks the new tab, the Linux starts in the window again and says so.
- **Distro:** Debian with its desktop starts by default. Alpine is smaller and boots faster; choose it with the page's Distro setting.

Browser requirements:

- WebAssembly stack switching (JSPI): Chrome or Edge 137+, or Safari 27+ (Firefox only in Nightly behind a flag). Without it the window says so instead of starting.
- HTTPS or `localhost`. AuraGo's default HTTPS works. Over plain HTTP on a LAN address the browser offers no service worker, no OPFS and no cross-origin isolation: the window still runs on one CPU, but the guest preview and the multi-CPU tab do not work.

## Data

- The page keeps a persistent data disk in your browser (OPFS, or IndexedDB where OPFS is not available), per browser and per AuraGo address. Clearing the site data of your AuraGo address deletes it, together with AuraGo's own browser data.
- The disk counts against the storage quota of AuraGo's origin.
- Only one page per browser can run the disk (Web Lock `kwdisk:kwdata-v1`); a second window or tab reports that the disk is busy.
- Closing the window or the tab stops the Linux at once, like pulling the plug. Run `sync` in the terminal first.
- The page's own settings live in `localStorage` keys starting with `kw.`. To reset the page, use its own reset option in its settings. AuraGo does not ship upstream's `reset.html`: it would also clear AuraGo's service worker and storage.

## Configuration

```yaml
unkernel:
    enabled: true    # the Desktop app and its page at /unkernel/
```

Config UI: *Virtual Desktop*, section *Linux in the browser (unkernel)*. When it is switched off, the app disappears from the desktop (after a reload) and `/unkernel/` answers 403.

## How AuraGo serves it

- Path `/unkernel/`, behind the normal AuraGo login. The files come from the web asset set (`ui/unkernel/` in the source tree).
- Every response carries `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin`, a `Permissions-Policy` that names exactly the desktop iframe's features for AuraGo's own origin (`display-capture`, `fullscreen`, `clipboard-read`, `clipboard-write`, `camera`, `microphone`, `serial`, `usb`, `bluetooth`, all `=(self)`; `midi=()` stays off) and the page's own Content-Security-Policy, which allows connections only to AuraGo's origin.
- Kernels (`*.wasm.gz`) and distro images (`*.erofs`) are the pinned release files under `/unkernel/release/<tag>/`. They go out byte for byte, with Range support and a year-long immutable cache.
- `/unkernel/vm/…` belongs to the page's service worker (the guest preview). The server only answers it with an explanation when that worker is not active.

Which release files each mode loads (measured):

- The window (one CPU, Web Worker) loads `unkernel-up.wasm.gz`.
- The tab (several CPUs) loads `unkernel-smp.wasm.gz`.
- The distro image is read with Range requests, only the parts the guest touches. Alpine's boot fetched the first 1 MiB of `alpine.erofs`; Debian's boot fetched the first 4 MiB of the 74 MiB `debian.erofs`.

Measured boot to the shell prompt in Chrome 158: Alpine about 5 s in the tab and about 1.5 s in the window (warm cache); Debian about 5 s in the tab.

## What AuraGo changed

AuraGo builds the upstream page with two patches (`scripts/unkernel/patches/`):

1. `0001-base-path.patch`: the page lives under `/unkernel/` (Vite base, service worker `/unkernel/vm-sw.js` with scope `/unkernel/vm/`, preview paths, manifest, licence link); the release files load from `/unkernel/release/`; the page leaves AuraGo's own service worker alone.
2. `0002-no-external-reach.patch`: no requests to other hosts. That means no package mirror routes, the built-in wallpaper instead of photos from picsum.photos, and no Tailscale; the online documentation opens in a new tab instead of a frame. Nothing loads from another host on its own: the About dialog's credit links and the Docs button open a new tab only on click (`noopener`), and the page CSP blocks any other external load.

## Updating unkernel

1. Raise `tag` and `commit` in `scripts/unkernel/pin.json`. Take `abi`, `base`, `linux` and the `release` entries from the new release's `page.json`, and check `sources` against `kernel/build.sh` and `guest/base/pins.sh`.
2. Rebase the patches on the new tag and export them again (`git diff` with `a/` and `b/` prefixes).
3. Run `node scripts/unkernel/vendor.mjs` (Node 24, git, network; on Windows a short `--work` directory such as `C:\disposable\ukw`). It rebuilds `ui/unkernel/` and the file hashes in `pin.json`.
4. Review the diff of the built page (supply chain). Run `node scripts/unkernel/vendor.mjs --check`, `go test ./internal/unkernel` and the browser test, update the licence rows, and commit with `git add -f ui/unkernel`.

## Licences and sources

The page and SDK are MIT. The kernel bundles contain Linux and BusyBox (GPL-2.0-only); the GL and Vulkan modules are GPL-2.0-or-later; the distro images hold packages under their own licences. `ui/unkernel/` ships `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, the page's `licenses.md`, `SOURCES.md` and the source archive of the pinned commit. See also `licences/THIRD_PARTY_LIBRARIES.md`.

## Limits and security notes

- No guest network in this version.
- The guest preview (a web server in the guest, shown through the page's service worker) is not sandboxed and runs on AuraGo's origin. HTML the guest serves there acts as AuraGo itself, with your sign-in: it can reach the AuraGo window and call the AuraGo features you can use. Open previews only of content you trust.
- Some Store apps download in the page itself, not inside the Linux: model files from huggingface.co, llama.cpp from github.com, ubuntu-base, k3s and filmcraft from mirror.unkernel.dev. The page's Content-Security-Policy blocks those downloads, so these apps cannot install in this version. Nothing loads automatically.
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
