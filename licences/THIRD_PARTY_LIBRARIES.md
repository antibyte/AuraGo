# Third-Party Libraries and Assets

Modern Web Guidance (GoogleChrome and contributors, Apache-2.0) ships as an
offline Agent Skill with 217 unchanged guides from distribution revision
`f86bda736bdb4cf7391e097b74adb0c2c8b700d0` (v1.0.5). The entrypoint is adapted
to AuraGo; the compressed package includes the upstream license and provenance.
See [notices](THIRD_PARTY_NOTICES.md#modern-web-guidance).

Synth Studio bundles Strudel 1.4.0 (`@strudel/web`, AGPL-3.0-or-later) locally.
The engine and its integration run in a network-disabled sandbox document.
Full upstream/package notices, package/integration source download and pinned
hashes ship in `ui/js/vendor/strudel/`; the workbench links the source ZIP.
The browser combination containing Strudel follows AGPL terms; independent MIT
source retains its license, and this JavaScript dependency is not linked into Go.

Synth Studio's RB-338 mode runs the OpenRB-338 engine (orb-engine, rbs, rbm;
GPL-3.0-only) compiled to WebAssembly, with its drum kit `Standard.rbm`
(Propellerhead ReBirth 2.01 material, shipped by the owner's decision of
2026-11-20). Licence texts, source ZIP and pinned hashes ship in
`ui/js/vendor/rb338/`. The browser combination containing it follows GPL
terms; independent MIT source retains its license, and this module is not
linked into Go.

Optional Horizon Labs `prompt-injection-guard-small` (Apache-2.0), revision
`0e3774536debbcd71dbb8534ef71451b583853b8`: unchanged official quantized ONNX model
and tokenizer, administrator-initiated download, size/SHA-256 pins in
`internal/injectionguard/model.go`. Uses the shared ONNX Runtime 1.26.0 CPU bundles
(MIT). Full Apache text: `licences/texts/Apache-2.0.txt`; provenance and operation:
[prompt-injection protection](../documentation/prompt-injection-protection.md).

[Local speech recognition](../documentation/local-asr.md) optionally downloads Cohere Transcribe 2 Nano Q5_K (Apache-2.0, cstr GGUF conversion) and CrispASR 0.8.59 (MIT, with platform-specific third-party libraries). See `internal/localasr/manifest.json`.

Gradium Phonon `ptts` 0.4.0 (MIT/Apache-2.0), its Apache-2.0 voice catalog and
the CC BY-NC 4.0, noncommercial-only Phonon 40m multilingual weights are delivered
as separate local speech resources. See [provenance and attribution](../documentation/phonon.md).

The WasBas speech engine (`ui/js/vendor/wasbas/wasbas-speech.wasm` and `wasbas-speech-relaxed.wasm`) is AuraGo's crate
`tools/wasbas-speech` (MIT OR Apache-2.0) compiled to WebAssembly with Gradium's `ptts` 0.10.2 (MIT OR Apache-2.0,
gradium-ai/xn-ptts tag v0.10.2) and its Rust dependencies. The licence of every compiled-in crate ships in
`wasbas-speech-LICENSES.txt`. The modules contain no weights; they load the Phonon speech resources above. Binaryen
134.0.0 (Apache-2.0) optimizes them at build time and is not shipped.

Inventory of external libraries, runtimes, fonts, icons, and other third-party assets used by **AuraGo**.

The German compact listing and the license texts that must travel with a redistribution are in [`licences/UEBERSICHT.md`](UEBERSICHT.md).

Layerling 1.214.0 (commit `5a57d95586713fd0e17c9b8b2cc8525453d95a8d`, tag `v1.214.0`)
is an optional AGPL-3.0-only browser CAD application, vendored in `ui/js/vendor/layerling`.
Its license and complete corresponding source archive (including AuraGo's
adapter and build instructions) are available as `LICENSE.txt` and one `source.zip` download from the two verified source parts.
Layerling also bundles liblouis 3.40.0 (LGPL-2.1-or-later) with its UEB tables.
See `ui/js/vendor/layerling/liblouis/COPYING.LESSER` and `README.txt` for the license,
[upstream source](https://github.com/liblouis/liblouis/releases/tag/v3.40.0) and rebuild instructions.
The running editor exposes both downloads. The Japanese and Chinese typefaces are generated
from Zen Maru Gothic and Resource Han Rounded (SIL OFL-1.1). The runtime ships
`OFL.txt` and `OFL-resource-han-rounded.txt` alongside them.
See `scripts/layerling/README.md` and [Layerling upstream](https://github.com/henmedia/layerling).

NASSCAD 4.7.0 (commit `c1f3c69f14c17269d3dc387400f13dd57a84fc13`, after tag
`v4.7.0-agpl`) is bundled under AGPL-3.0-only for NassLab's own code.
Personal and commercial use of the application is allowed. Models and exports
remain the user's. For the browser adaptation and corresponding source, see
`scripts/vendor-nasscad.mjs`, `scripts/nasscad-*-adapter.mjs`,
`ui/js/desktop/apps/nasscad-email-frame.js` and `internal/desktop/bundled_apps/nasscad/`.
The local OpenSCAD 2026.07.26 WebAssembly build is GPL-3.0-or-later.
`THIRD-PARTY.md` covers the libraries, examples and fonts. The workspace includes
`SOURCE.md` and `openscad-wasm-build.zip` with build instructions and notices.
Original and adapted checksums are in `provenance.json`.

- **AuraGo project license:** [MIT](../LICENSE) for the source code; distributed binaries are GPL-3.0 combined works because the WhatsApp channel links GPL-3.0 code (see §9)
- **Dependency versions refreshed:** 2026-12-13
- **Sources:** `go.mod`, root `package.json`, `browser_automation_sidecar/package.json`, `ui/js/vendor/`, `ui/fonts/`, `ui/img/`, `THIRD_PARTY_NOTICES.md`

> **Note:** Upstream license texts are authoritative. This document is an attribution inventory. Versions may drift; check `go.mod` / `package.json` / vendored file headers for the exact pin in your checkout.
>
> Transitive Go modules are resolved via `go.sum` and are not listed exhaustively. Direct / first-party-used components are listed below.

---

## Table of contents

1. [Go — direct dependencies](#1-go--direct-dependencies)
2. [Go — notable indirect / platform](#2-go--notable-indirect--platform)
3. [Frontend — vendored JS/CSS/WASM](#3-frontend--vendored-jscsswasm)
4. [Frontend — npm packages (build / vendor sources)](#4-frontend--npm-packages-build--vendor-sources)
5. [Browser automation sidecar](#5-browser-automation-sidecar)
6. [Fonts](#6-fonts)
7. [Icon themes and UI assets](#7-icon-themes-and-ui-assets)
8. [On-demand / optional runtimes](#8-on-demand--optional-runtimes)
9. [Copyleft components (attention)](#9-copyleft-components-attention)

---

## 1. Go — direct dependencies

The PDF parser is a locally maintained source copy in `internal/pdftext/parser`,
based on ledongthuc/pdf `6c8c28e0e8a0` (BSD-3-Clause, Copyright 2009 The Go Authors).
It includes bounded parsing/cancellation patches documented in
`documentation/dependencies.md`. The verbatim license is also shipped in
`licences/texts/ledongthuc-pdf-BSD-3-Clause.txt`.

Shared QR generation/scanning adds `github.com/makiuchi-d/gozxing` v0.1.1 ([upstream](https://github.com/makiuchi-d/gozxing), MIT plus ZXing Apache-2.0) and `github.com/go-text/typesetting` v0.3.5 ([upstream](https://github.com/go-text/typesetting), Unlicense OR BSD-3-Clause, HarfBuzz translation MIT). Copyright notices are in `THIRD_PARTY_NOTICES.md`; the corresponding licence families are in `licences/texts/`.

QR caption resources under `ui/fonts/qr/` are Noto Sans Arabic/Devanagari, Noto Sans CJK SC, Noto Emoji and Liberation Serif (OFL-1.1). Exact upstream revisions, URLs, hashes and sizes are in `ui/fonts/qr/manifest.json`; original OFL texts accompany the fonts. Go Sans/Mono come from the existing `golang.org/x/image/font/gofont` module. `jsqr` 1.4.0 ([upstream](https://github.com/cozmo/jsQR), Apache-2.0) is a pinned development-only independent decoder fixture and is not shipped in production UI. Mini QR is a functional reference only; no upstream code/assets are copied.

| Package | Version (from `go.mod`) | License | Project |
|---|---|---|---|
| `gopkg.in/yaml.v3` | v3.0.1 | MIT and Apache-2.0 | https://github.com/go-yaml/yaml |
| `github.com/sashabaranov/go-openai` | v1.44.0 | Apache-2.0 | https://github.com/sashabaranov/go-openai |
| `codeberg.org/readeck/go-readability/v2` | v2.1.3 | MIT | https://codeberg.org/readeck/go-readability |
| `github.com/BurntSushi/toml` | v1.6.0 | MIT | https://github.com/BurntSushi/toml |
| `github.com/JohannesKaufmann/html-to-markdown/v2` | v2.5.3 | MIT | https://github.com/JohannesKaufmann/html-to-markdown |
| `github.com/PuerkitoBio/goquery` | v1.14.0 | BSD-2-Clause | https://github.com/PuerkitoBio/goquery |
| `github.com/SherClockHolmes/webpush-go` | v1.4.0 | MIT | https://github.com/SherClockHolmes/webpush-go |
| `github.com/a2aproject/a2a-go/v2` | v2.9.0 | Apache-2.0 | https://github.com/a2aproject/a2a-go |
| `github.com/beevik/etree` | v1.8.1 | BSD-2-Clause | https://github.com/beevik/etree |
| `github.com/blevesearch/snowballstem` | v0.9.0 | BSD-3-Clause | https://github.com/blevesearch/snowballstem |
| `github.com/bwmarrin/discordgo` | v0.29.0 | BSD-3-Clause | https://github.com/bwmarrin/discordgo |
| `github.com/danielthedm/promptsec` | v0.1.0 | Apache-2.0 | https://github.com/danielthedm/promptsec |
| `github.com/emiago/diago` | v0.42.2 | MPL-2.0 | https://github.com/emiago/diago |
| `github.com/emiago/sipgo` | v1.7.6 | BSD-2-Clause | https://github.com/emiago/sipgo |
| `github.com/dlclark/regexp2` | v1.12.0 | MIT | https://github.com/dlclark/regexp2 |
| `github.com/ebitengine/purego` | v0.11.3 | Apache-2.0 | https://github.com/ebitengine/purego |
| `github.com/eclipse/paho.mqtt.golang` | v1.5.2 | EPL-2.0 or EDL-1.0 (BSD-3-Clause); GPL-3.0 binaries use EDL-1.0 | https://github.com/eclipse/paho.mqtt.golang |
| `github.com/go-ldap/ldap/v3` | v3.4.15 | MIT | https://github.com/go-ldap/ldap |
| `github.com/go-rod/rod` | v0.116.2 | MIT | https://github.com/go-rod/rod |
| `github.com/go-sql-driver/mysql` | v1.11.0 | MPL-2.0 | https://github.com/go-sql-driver/mysql |
| `github.com/go-telegram-bot-api/telegram-bot-api/v5` | v5.5.1 | MIT | https://github.com/go-telegram-bot-api/telegram-bot-api |
| `github.com/gocolly/colly/v2` | v2.3.0 | Apache-2.0 | https://github.com/gocolly/colly |
| `github.com/gofrs/flock` | v0.13.2 | BSD-3-Clause | https://github.com/gofrs/flock |
| `github.com/gorilla/websocket` | v1.5.4-0.20250319132907-e064f32e3674 | BSD-2-Clause | https://github.com/gorilla/websocket |
| `github.com/huin/goupnp` | v1.3.1 | BSD-2-Clause | https://github.com/huin/goupnp |
| `github.com/hajimehoshi/go-mp3` | v0.3.4 | Apache-2.0 | https://github.com/hajimehoshi/go-mp3 |
| `github.com/johnfercher/maroto/v2` | v2.4.4 | MIT | https://github.com/johnfercher/maroto |
| `github.com/klauspost/compress` | v1.21.0 | BSD-3-Clause (`zstd/internal/xxhash`: MIT) | https://github.com/klauspost/compress |
| `github.com/lib/pq` | v1.12.3 | MIT | https://github.com/lib/pq |
| `github.com/miekg/dns` | v1.1.74 | BSD-3-Clause | https://github.com/miekg/dns |
| `github.com/minio/minio-go/v7` | v7.4.1 | Apache-2.0 | https://github.com/minio/minio-go |
| `github.com/odvcencio/gotreesitter` | v0.59.0 | MIT; `grammars/runtime` also compiles two GPL-3.0 scanners (caddy, disassembly) and MPL-2.0 nim files, see §9 | https://github.com/odvcencio/gotreesitter |
| `github.com/pdfcpu/pdfcpu` | v0.16.4 | Apache-2.0 | https://github.com/pdfcpu/pdfcpu |
| `github.com/philippgille/chromem-go` | v0.7.0 | MPL-2.0 | https://github.com/philippgille/chromem-go |
| `github.com/pkg/sftp` | v1.13.13 | BSD-2-Clause | https://github.com/pkg/sftp |
| `github.com/pkoukk/tiktoken-go` | v0.1.8 | MIT | https://github.com/pkoukk/tiktoken-go |
| `github.com/prometheus-community/pro-bing` | v0.9.1 | MIT | https://github.com/prometheus-community/pro-bing |
| `github.com/robfig/cron/v3` | v3.0.1 | MIT | https://github.com/robfig/cron |
| `github.com/shirou/gopsutil/v4` | v4.26.11 | BSD-3-Clause | https://github.com/shirou/gopsutil |
| `github.com/tailscale/go-winio` | v0.0.0-20231025203758-c4f33415bf55 | MIT | https://github.com/tailscale/go-winio |
| `github.com/tetratelabs/wazero` | v1.12.0 | Apache-2.0 | https://github.com/wazero/wazero |
| `github.com/tidwall/gjson` | v1.22.1 | MIT | https://github.com/tidwall/gjson |
| `github.com/tidwall/sjson` | v1.2.12 | MIT | https://github.com/tidwall/sjson |
| `github.com/ulikunitz/xz` | v0.5.18 | BSD-3-Clause | https://github.com/ulikunitz/xz |
| `github.com/vishen/go-chromecast` | v0.3.4 | Apache-2.0 | https://github.com/vishen/go-chromecast |
| `github.com/xeipuuv/gojsonschema` | v1.2.0 | Apache-2.0 | https://github.com/xeipuuv/gojsonschema |
| `github.com/xuri/excelize/v2` | v2.11.1 | BSD-3-Clause | https://github.com/qax-os/excelize |
| `go.mau.fi/whatsmeow` | v0.0.0-20261222190848-64f7de68a738 | MPL-2.0 | https://github.com/tulir/whatsmeow |
| `golang.org/x/crypto` | v0.62.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/crypto |
| `golang.org/x/image` | v0.49.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/image |
| `golang.org/x/net` | v0.65.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/net |
| `golang.org/x/sync` | v0.25.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/sync |
| `golang.org/x/sys` | v0.51.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/sys |
| `google.golang.org/grpc` | v1.86.0 | Apache-2.0 | https://github.com/grpc/grpc-go |
| `modernc.org/sqlite` | v1.64.0 | BSD-3-Clause | https://gitlab.com/cznic/sqlite |
| `github.com/aws/aws-sdk-go-v2` | v1.51.2 | Apache-2.0 | https://github.com/aws/aws-sdk-go-v2 |
| `github.com/chromedp/cdproto` | v0.162.7 | MIT | https://github.com/chromedp/cdproto |
| `github.com/chromedp/chromedp` | v0.25.0 | MIT | https://github.com/chromedp/chromedp |
| `github.com/creack/pty` | v1.1.25-0.20260601142114-9246436fffe8 | MIT | https://github.com/creack/pty |
| `github.com/emersion/go-imap` | v1.2.1 | MIT | https://github.com/emersion/go-imap |
| `github.com/emersion/go-message` | v0.18.2 | MIT | https://github.com/emersion/go-message |
| `github.com/emersion/go-sasl` | v0.0.0-20241020182733-b788ff22d5a6 | MIT | https://github.com/emersion/go-sasl |
| `github.com/evanw/esbuild` | v0.28.2 | MIT | https://github.com/evanw/esbuild |
| `github.com/fxamacker/cbor/v2` | v2.10.0 | MIT | https://github.com/fxamacker/cbor |
| `github.com/go-asn1-ber/asn1-ber` | v1.5.8 | MIT | https://github.com/go-asn1-ber/asn1-ber |
| `github.com/go-text/typesetting` | v0.3.5 | BSD-3-Clause | https://github.com/go-text/typesetting |
| `github.com/go-webauthn/webauthn` | v0.18.2 | BSD-3-Clause | https://github.com/go-webauthn/webauthn |
| `github.com/godbus/dbus/v5` | v5.2.4 | BSD-2-Clause | https://github.com/godbus/dbus |
| `github.com/google/uuid` | v1.6.0 | BSD-3-Clause | https://github.com/google/uuid |
| `github.com/hirochachacha/go-smb2/v2` ([local patch](../third_party/go-smb2/AURAGO_PATCHES.md)) | v2.0.0-20261011164520-7f69f6587832 | BSD-2-Clause | https://github.com/hirochachacha/go-smb2 |
| `github.com/itlightning/dateparse` | v0.2.1 | MIT | https://github.com/itlightning/dateparse |
| `github.com/makiuchi-d/gozxing` | v0.1.1 | MIT AND Apache-2.0 | https://github.com/makiuchi-d/gozxing |
| `github.com/mdlayher/vsock` | v1.4.0 | MIT | https://github.com/mdlayher/vsock |
| `github.com/phpdave11/gofpdf` | v1.4.3 | MIT | https://github.com/phpdave11/gofpdf |
| `github.com/pion/ice/v4` | v4.4.1 | MIT | https://github.com/pion/ice |
| `github.com/pion/interceptor` | v0.1.53 | MIT | https://github.com/pion/interceptor |
| `github.com/pion/logging` | v0.2.4 | MIT | https://github.com/pion/logging |
| `github.com/pion/sdp/v3` | v3.0.20 | MIT | https://github.com/pion/sdp |
| `github.com/pion/webrtc/v4` | v4.2.19 | MIT | https://github.com/pion/webrtc |
| `github.com/tiendc/go-deepcopy` | v1.7.2 | MIT | https://github.com/tiendc/go-deepcopy |
| `github.com/ysmood/gson` | v0.7.3 | MIT | https://github.com/ysmood/gson |
| `go.bug.st/serial` | v1.8.0 | BSD-3-Clause | https://pkg.go.dev/go.bug.st/serial |
| `golang.org/x/term` | v0.49.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/term |
| `golang.org/x/text` | v0.45.0 | BSD-3-Clause | https://pkg.go.dev/golang.org/x/text |
| `google.golang.org/protobuf` | v1.36.12 | BSD-3-Clause | https://pkg.go.dev/google.golang.org/protobuf |
| `tailscale.com` | v1.106.8 | BSD-3-Clause | https://github.com/tailscale/tailscale |

---

## 2. Go — notable indirect / platform

Selected transitive modules that matter operationally (not exhaustive):

| Package | License | Project |
|---|---|---|
| `github.com/aws/aws-sdk-go-v2/config` and `github.com/aws/smithy-go` | Apache-2.0 | https://github.com/aws/aws-sdk-go-v2 |
| `github.com/golang-jwt/jwt/v5` | v5.4.0 | https://github.com/golang-jwt/jwt |
| `github.com/google/uuid` | v1.6.0 | https://github.com/google/uuid |
| `github.com/phpdave11/gofpdf` | v1.4.3 | https://github.com/phpdave11/gofpdf |
| `github.com/ysmood/*` (rod ecosystem) | MIT | https://github.com/ysmood |
| `go.mau.fi/libsignal` | GPL-3.0 | https://github.com/tulir/libsignal-protocol-go |
| `go.mau.fi/util` | MPL-2.0 | https://github.com/mautrix/go-util |
| `github.com/beeper/argo-go` | MIT | https://github.com/beeper/argo-go |
| `github.com/elliotchance/orderedmap/v3` | MIT | https://github.com/elliotchance/orderedmap |
| `github.com/mattn/go-colorable` | MIT | https://github.com/mattn/go-colorable |
| `github.com/petermattis/goid` | Apache-2.0 | https://github.com/petermattis/goid |
| `github.com/rs/zerolog` | MIT | https://github.com/rs/zerolog |
| `github.com/vektah/gqlparser/v2` | MIT | https://github.com/vektah/gqlparser |
| `golang.org/x/oauth2` | v0.38.0 | https://pkg.go.dev/golang.org/x/oauth2 |
| `golang.org/x/text` | v0.45.0 | https://pkg.go.dev/golang.org/x/text |
| `google.golang.org/protobuf` | v1.36.12 | https://github.com/protocolbuffers/protobuf-go |
| `gvisor.dev/gvisor` | v0.0.0-20261117040555-0303b2605d5e | https://github.com/google/gvisor |
| `modernc.org/libc` / `mathutil` / `memory` | BSD-3-Clause | https://gitlab.com/cznic |
| WireGuard / wintun related (`golang.zx2c4.com/*`, Tailscale forks) | MIT / BSD-style | https://www.wireguard.com/ |

Full module graph: `go list -m all` / `go.sum`.

---

## 3. Frontend — vendored JS/CSS/WASM

Shipped under `ui/` in the verified external Web UI resource set. Paths relative to repo root.

Browser packages and SHA-256 checksums are recorded in `ui/js/vendor/manifest.json`; regenerate and verify them with `npm run build:browser-vendor` / `-- --check`. Editor and scene bundles retain their own manifests.

### Core UI libraries

| Asset / component | Path | License | Project |
|---|---|---|---|
| Chart.js v4.6.4 | `ui/chart.min.js` | MIT | https://www.chartjs.org / https://github.com/chartjs/Chart.js |
| markdown-it 15.2.1 | `ui/js/vendor/markdown-it.min.js` | MIT | https://github.com/markdown-it/markdown-it |
| marked | `ui/js/vendor/marked.min.js` | MIT | https://github.com/markedjs/marked |
| highlight.js | `ui/js/vendor/highlight.min.js` | BSD-3-Clause | https://github.com/highlightjs/highlight.js |
| highlight.js GitHub themes | `ui/css/hljs-github.min.css`, `ui/css/hljs-github-dark.min.css` | BSD-3-Clause (theme lineage) | https://github.com/highlightjs/highlight.js |
| DOMPurify 3.5.2 | `ui/js/vendor/purify.min.js` | Apache-2.0 **or** MPL-2.0 | https://github.com/cure53/DOMPurify |
| Mermaid | `ui/js/vendor/mermaid.min.js` | MIT | https://github.com/mermaid-js/mermaid |
| Mermaid math plugin, with MathJax 4.1.3 and the MathJax TeX font 4.1.3 | `ui/js/vendor/mermaid-math.min.js` | MIT (plugin); Apache-2.0 (MathJax, TeX font) | https://github.com/mermaid-js/mermaid / https://github.com/mathjax/MathJax-src |
| CodeMirror 6 (bundled) | `ui/js/vendor/codemirror-bundle.esm.js` | MIT | https://codemirror.net / https://github.com/codemirror/dev |
| xterm.js | `ui/js/vendor/xterm.min.js`, `ui/css/xterm.css` | MIT | https://github.com/xtermjs/xterm.js |
| xterm-addon-fit | `ui/js/vendor/xterm-addon-fit.min.js` | MIT | https://github.com/xtermjs/xterm.js |
| xterm-addon-search 0.16.0 | `ui/js/vendor/xterm-addon-search.min.js` (find bars of Quick Connect and Code Studio) | MIT | https://github.com/xtermjs/xterm.js |
| xterm-addon-webgl 0.19.0 | `ui/js/vendor/xterm-addon-webgl.min.js` | MIT | https://github.com/xtermjs/xterm.js |
| PDF.js 6.5.438 | `ui/js/vendor/pdf.min.js`, `ui/js/vendor/pdf.worker.min.js` | Apache-2.0 | https://github.com/mozilla/pdf.js |
| hls.js v1.7.5 | `ui/js/vendor/hls.min.js` | Apache-2.0 | https://github.com/video-dev/hls.js |
| force-graph | `ui/js/vendor/force-graph.min.js` | MIT | https://github.com/vasturiano/force-graph |
| qrcode | `ui/js/vendor/qrcode.min.js` | MIT | https://github.com/davidshimjs/qrcodejs (common embed lineage) |
| noVNC | `ui/js/vendor/novnc.min.js` | MPL-2.0 | https://github.com/novnc/noVNC |
| IronRDP browser client 0.12.1 / 0.9.0 | `ui/js/vendor/ironrdp/` (iron-remote-desktop, iron-remote-desktop-rdp, wasm; Quick Connect RDP) | MIT OR Apache-2.0 | https://github.com/Devolutions/IronRDP |
| esptool-js 0.8.0 | `ui/js/vendor/esptool-js/esptool-js.min.mjs` (bundles pako and atob-lite for CYD Creator, TurboFlash and ESPSDR) | Apache-2.0 (pako: MIT AND Zlib, atob-lite: MIT) | https://github.com/espressif/esptool-js |
| ESP-WebSDR 6995ed789, ESP-SDR b1e65189a | `ui/js/vendor/espsdr/` (receiver, native USB, firmware, sources) | GPL-3.0-or-later, ESP-DSP and ESP-IDF components Apache-2.0 | [ESPARGOS](https://github.com/ESPARGOS/esp-web-sdr), [build and source pins](../documentation/espsdr.md) |

### 3D / graphics

| Asset / component | Path | License | Project |
|---|---|---|---|
| PixiJS 8.24.0 | `ui/js/vendor/storymaker/runtime.js` | MIT; verbatim notice in adjacent `LICENSES.txt` | https://github.com/pixijs/pixijs |
| GSAP 3.15.1 | `ui/js/vendor/storymaker/runtime.js` | Standard No Charge License; see adjacent `LICENSES.txt` and restrictions in `THIRD_PARTY_NOTICES.md` | https://gsap.com/community/standard-license/ |
| @pixi/colord 2.9.6 | Included in the Storymaker PixiJS runtime | MIT; upstream text retained in `storymaker-colord-LICENSE.txt` and the generated runtime `LICENSES.txt` | https://github.com/pixijs/colord |
| three.js 0.188.0 and WebGL GTAO 0.187.0 | `ui/js/vendor/three.min.js`; Storymaker's local runtime, including GLTFLoader and SkeletonUtils | MIT; bundled notices retained in `ui/js/vendor/storymaker/LICENSES.txt` | https://threejs.org / https://github.com/mrdoob/three.js |
| Lucide icons (lucide-static 1.82.0) | ui/img/storymaker/icons/lucide.json | ISC; Feather-derived icons MIT; texts in adjacent LICENSE.txt and NOTICE.txt | https://lucide.dev |
| Lucide icons, Homepage Studio subset (285 icons, inline SVG path data; 247 Lucide and 38 editor icons) | ui/js/desktop/apps/homepage-studio-icons.js, generated by scripts/gen-homepage-studio-icons.mjs | ISC; Feather-derived icons MIT; texts and icon list in `ui/js/desktop/apps/homepage-studio-icons.NOTICE.txt` | https://lucide.dev |
| GLTFLoader | `ui/js/vendor/GLTFLoader.min.js` | MIT | three.js examples |
| STLLoader | `ui/js/vendor/STLLoader.min.js` | MIT | three.js examples |
| OrbitControls | `ui/js/vendor/OrbitControls.min.js` | MIT | three.js examples |
| DRACOLoader | `ui/js/vendor/DRACOLoader.min.js` | MIT | three.js examples |
| Google Draco decoder | `ui/js/vendor/draco/*` | Apache-2.0 | https://github.com/google/draco |

### Chess / games

| Asset / component | Path | License | Project |
|---|---|---|---|
| chess.js + cm-chessboard vendor bundle | `ui/js/vendor/chess-vendor.esm.js` | BSD-2-Clause (chess.js) + MIT (cm-chessboard) | https://github.com/jhlywa/chess.js · https://github.com/shaack/cm-chessboard |
| cm-chessboard CSS | `ui/css/cm-chessboard.css` | MIT | https://github.com/shaack/cm-chessboard |
| Stockfish 19.0.2 lite (WASM engine) | `ui/js/vendor/stockfish/*` | **GPL-3.0** | https://stockfishchess.org / https://github.com/official-stockfish/Stockfish · npm `stockfish` |

### Desktop media player

| Asset / component | Path | License | Project |
|---|---|---|---|
| Webamp | `ui/js/vendor/webamp/*` | MIT | https://github.com/captbaritone/webamp |

### Realtime speech (browser VAD)

See also `documentation/third_party/realtime_speech_browser_runtime.md`.

| Asset / component | Path | License | Project |
|---|---|---|---|
| ONNX Runtime Web 1.31.1 | `ui/js/realtime-speech/vendor/ort*.js`, `*.wasm`, `*.mjs` | MIT | https://github.com/microsoft/onnxruntime |
| Silero VAD v6.2.1 | `ui/js/realtime-speech/vendor/silero_vad_v6.2.1.onnx` | MIT | https://github.com/snakers4/silero-vad |

### Browser Linux (unkernel)

The unkernel page (https://github.com/pithings/unkernel, tag `v0.3.0-261130-3ef745b`, commit `3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`) is built by `scripts/unkernel/vendor.mjs` with the patches in `scripts/unkernel/patches/` and shipped in `ui/unkernel/`; `scripts/unkernel/pin.json` pins every file. The page build's `ui/unkernel/licenses.md` lists every bundled npm package with its licence text. The kernel, the GL and Vulkan modules and the distro images are in section 9.

| Asset / component | Path | License | Project |
|---|---|---|---|
| unkernel page and SDK | `ui/unkernel/index.html`, `ui/unkernel/assets/*`, `ui/unkernel/vm-sw.js`, `ui/unkernel/vm-ws.js` | MIT (`ui/unkernel/LICENSE-MIT`) | https://github.com/pithings/unkernel |
| React, React DOM 19.3.1 | bundled in `ui/unkernel/assets/` | MIT | https://react.dev |
| wterm (`@wterm/dom` 0.5.10) | bundled in `ui/unkernel/assets/` | Apache-2.0 | https://wterm.dev |
| wland 0.1.0-261125-0023837 | bundled in `ui/unkernel/assets/` | MPL-2.0 AND MIT | https://github.com/pithings/wland |
| Geist, Geist Mono 5.3.0 (Fontsource) | `ui/unkernel/assets/*.woff2` | OFL-1.1 | https://vercel.com/font |
| Tailwind CSS 4.3.5 | compiled into `ui/unkernel/assets/*.css` | MIT | https://tailwindcss.com |
| Further packages of the page bundle | `ui/unkernel/assets/` | see `ui/unkernel/licenses.md` | — |

---

## 4. Frontend — npm packages (build / vendor sources)

Root `package.json` (`aurago-web-assets`) — used to build/vendor UI assets; not all are runtime CDN loads.

| Package | Declared version | License | Project |
|---|---|---|---|
| `@codemirror/*` (autocomplete, commands, language packs, state, view, lint, search, theme-one-dark, …) | ^6.x | MIT | https://github.com/codemirror/dev |
| `@codemirror/merge` | 6.13.0 | MIT | https://code.haverbeke.berlin/codemirror/merge |
| `@lezer/highlight` | 1.2.5 | MIT | https://github.com/lezer-parser/highlight |
| `chess.js` | 1.4.0 | BSD-2-Clause | https://github.com/jhlywa/chess.js |
| `cm-chessboard` | 8.15.8 | MIT | https://github.com/shaack/cm-chessboard |
| `headroom-ai` | ^0.46.0 | Apache-2.0 | https://www.npmjs.com/package/headroom-ai |
| `onnxruntime-web` | 1.31.1 | MIT | https://github.com/microsoft/onnxruntime |
| `stockfish` | 19.0.2 | **GPL-3.0** | https://www.npmjs.com/package/stockfish |
| `rollup` | ^4.71.0 | MIT | https://rollupjs.org |
| `@rollup/plugin-node-resolve` | ^16.1.0 | MIT | https://github.com/rollup/plugins |

---

## 5. Browser automation sidecar

`browser_automation_sidecar/package.json`:

| Package | Declared version | License | Project |
|---|---|---|---|
| `playwright-core` | 1.65.2 | Apache-2.0 | https://github.com/microsoft/playwright |
| `cloakbrowser` | ^0.8.1 | MIT | https://www.npmjs.com/package/cloakbrowser |

---

## 6. Fonts

Self-hosted under `ui/fonts/` (see `ui/fonts/fonts.css`).

| Family | Typical license | Project / source |
|---|---|---|
| Geist | SIL Open Font License 1.1 | https://vercel.com/font · https://github.com/vercel/geist-font · `ui/fonts/Geist-Regular.woff2` also carries the Latin coverage of the Storymaker fallback chain |
| Geist Mono | SIL Open Font License 1.1 | https://github.com/vercel/geist-font |
| Inter | SIL Open Font License 1.1 | https://github.com/rsms/inter · `ui/fonts/Inter-LICENSE.txt` · the Greek subset `ui/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1pL7SUc.woff2` and the Greek Extended subset `ui/fonts/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa2ZL7SUc.woff2` are also Storymaker fallback faces |
| Noto Sans Devanagari | SIL Open Font License 1.1 | https://github.com/notofonts/devanagari · `ui/fonts/qr/NotoSansDevanagari.ttf`, licence `ui/fonts/qr/OFL-Devanagari.txt`, revision and hash in `ui/fonts/qr/manifest.json`; QR captions and Storymaker fallback face |
| Noto Sans Arabic | SIL Open Font License 1.1 | https://github.com/notofonts/arabic · `ui/fonts/qr/NotoSansArabic.ttf`, licence `ui/fonts/qr/OFL-Arabic.txt`, revision and hash in `ui/fonts/qr/manifest.json`; QR captions and Storymaker fallback face |
| Noto Sans CJK SC | SIL Open Font License 1.1 | https://github.com/notofonts/noto-cjk · `ui/fonts/qr/NotoSansCJKsc.otf`, licence `ui/fonts/qr/OFL-CJK.txt`, revision and hash in `ui/fonts/qr/manifest.json`; QR captions and Storymaker fallback face |
| Darker Grotesque | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Darker+Grotesque |
| Exo 2 | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Exo+2 |
| Oxanium | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Oxanium |
| Special Elite | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Special+Elite |
| Schoolbell | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Schoolbell |
| Shadows Into Light Two | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Shadows+Into+Light+Two |
| Press Start 2P | SIL Open Font License 1.1 | https://fonts.google.com/specimen/Press+Start+2P |
| Montserrat | SIL Open Font License 1.1 | https://github.com/JulietaUla/Montserrat · npm `@fontsource/montserrat@5.3.0` (weight 500, latin + latin-ext; CYD Creator designer preview, `Montserrat-LICENSE.txt`) |
| JetBrains Mono | SIL Open Font License 1.1 | https://github.com/JetBrains/JetBrainsMono · npm `@fontsource/jetbrains-mono@5.3.0` (weight 400, latin + latin-ext; CYD Creator designer preview, RuView, Retro CRT and 8bit chat themes) and release 2.304 `JetBrainsMono-SemiBold.woff2` (weight 600, RuView, Retro CRT and 8bit chat themes); `JetBrainsMono-LICENSE.txt` |
| Datatype | Check upstream (self-hosted specialty face) | Vendor/original foundry for the Datatype files in `ui/fonts/` |
| Px437 IBM VGA 8x16 (The Ultimate Oldschool PC Font Pack, VileR) | CC BY-SA 4.0 | https://int10h.org/oldschool-pc-fonts/ · `ui/fonts/Px437_IBM_VGA_8x16.woff`, unmodified (attribution: `ui/fonts/Px437-LICENSE.txt`) |
| C64 Pro Mono 1.2.1 (C64 TrueType, Style) | Style C64 TrueType licence (custom): only in software provided to end users free of charge, `@font-face` embedding allowed, no modification or renaming, no separate download | http://style64.org/c64-truetype · `ui/fonts/C64_Pro_Mono-STYLE.woff`, unmodified, original file name (licence text and hashes: `ui/fonts/C64_Pro_Mono-LICENSE.txt`) |

---

## 7. Icon themes and UI assets

### Third-party icon themes (GPL)

| Theme | Path | License | Project |
|---|---|---|---|
| Papirus Icon Theme | `ui/img/papirus/` (+ `LICENSE-Papirus.txt`) | **GPL-3.0** | https://github.com/PapirusDevelopmentTeam/papirus-icon-theme |
| WhiteSur Icon Theme | `ui/img/whitesur/` (+ `LICENSE-WhiteSur.txt`) | **GPL-3.0** | https://github.com/vinceliuice/WhiteSur-icon-theme |

Manifests: `ui/img/papirus/manifest.json`, `ui/img/whitesur/manifest.json`.

### First-party / project assets (AuraGo)

Not third-party, listed for completeness:

| Asset class | Path examples | Notes |
|---|---|---|
| Logos, favicons | `ui/aurago_logo*.png`, `ui/favicon*`, `ui/web-app-manifest-*.png` | AuraGo branding |
| Chat / persona / tool icons | `ui/img/chat-ui-icons/`, `ui/img/persona*`, sprites | Project artwork |
| Wallpapers | `ui/img/wallpapers/` | Project media |
| 3D models | `ui/3d/*.glb` | Project models |
| Sample media | `assets/media_samples/`, `assets/*_samples/` | Bundled samples |
| Code Studio project pictures | `ui/img/code-studio/` | Screenshots of the bundled project templates, made by `scripts/code-studio-template-samples.mjs` |

### Embedded third-party media

| Asset | Path | License | Source |
|---|---|---|---|
| "Pedestrians using crosswalk (Unsplash)" by Peter Miranda (800 px resize, JPEG q85), self-test photo of the person detector | `internal/persondetect/selftest_reference.jpg` (`go:embed`) | CC0 1.0 Universal | https://commons.wikimedia.org/wiki/File:Pedestrians_using_crosswalk_(Unsplash).jpg |
| Storymaker whoosh takes, rendered with earshot 0.4.0 from a fit of "Short Whoosh, 13x" by Kinoton | `assets/storymaker/sfx/whoosh_*.wav`, `ui/img/storymaker/sfx/whoosh_*.wav` | CC0 1.0 Universal | https://freesound.org/people/Kinoton/sounds/427979/ |
| Storymaker click takes, rendered with earshot 0.4.0 from a fit of "Plastic Clicks.flac" by qubodup | `assets/storymaker/sfx/click_*.wav`, `ui/img/storymaker/sfx/click_*.wav` | CC0 1.0 Universal | https://freesound.org/people/qubodup/sounds/167829/ |
| Storymaker ding and success takes, rendered with earshot 0.4.0 from a fit of "Small Bell #2" by steffcaffrey | `assets/storymaker/sfx/ding_*.wav`, `assets/storymaker/sfx/success_*.wav`, the same names in `ui/img/storymaker/sfx/` | CC0 1.0 Universal | https://freesound.org/people/steffcaffrey/sounds/452379/ |
| Storymaker pop, error and typing takes, code-made with earshot 0.4.0 forge sounds, no recording | `assets/storymaker/sfx/pop_*.wav`, `assets/storymaker/sfx/error_*.wav`, `assets/storymaker/sfx/typing_*.wav`, the same names in `ui/img/storymaker/sfx/` | earshot is MIT; the rights reading of rendered output is open, see `assets/storymaker/README.md` | earshot 0.4.0 (git 591fa3e) |
| Storymaker footstep takes (wood, concrete, carpet, grass), converted with ffmpeg from Kenney "Impact Sounds" `footstep_*` as shipped in michxlai/stickman-skill | `assets/storymaker/sfx/step-*.wav`, `ui/img/storymaker/sfx/step-*.wav` | CC0 1.0 Universal | https://kenney.nl/assets/impact-sounds |
| System World ambience loop "Pontoon, marina" by Joseph SARDIN (`water`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/water.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/pontoon-marina-s1444.html |
| System World ambience loop "Wind in the Trees" by Joseph SARDIN (`leaves`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/leaves.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html |
| System World ambience loop "Birds in the City #1" by Joseph SARDIN (`birds`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/birds.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/birds-in-the-city-1-s3575.html |
| System World ambience loop "Gulls on the Harbor" by Joseph SARDIN (`gulls`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/gulls.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/gulls-on-the-harbor-s2573.html |
| System World ambience loop "XY_City hum_Night_River_ambience.wav" by softwalls (`city`), from the Freesound MP3 preview, cut and encoded with ffmpeg | `ui/3d/system-world/audio/city.ogg` | CC0 1.0 Universal | https://freesound.org/people/softwalls/sounds/385104/ |
| System World ambience loop "Rain_light_3.mp3" by SoundAppProject (`rain`), from the Freesound MP3 preview, cut and encoded with ffmpeg | `ui/3d/system-world/audio/rain.ogg` | CC0 1.0 Universal | https://freesound.org/people/SoundAppProject/sounds/537558/ |
| System World recording "Tram Passing #2" by Joseph SARDIN (`tram`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/tram.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/sound-3541-tramway-qui-passe-2.html |
| System World recording "light footsteps on concrete walking.wav" by rsellick (`steps`), from the Freesound MP3 preview, cut and encoded with ffmpeg | `ui/3d/system-world/audio/steps.ogg` | CC0 1.0 Universal | https://freesound.org/people/rsellick/sounds/545543/ |
| System World island surface and plant pictures, one picture per prompt, generated with the OpenAI Codex CLI built-in image generation (2026-12-22); prompt and SHA-256 of each picture are recorded | `ui/3d/system-world/island/tex/`, `ui/3d/system-world/island/plants/` (maps made by `assets/system-world/island/textures.py` and `plant_atlas.py`) | Not stated in the provenance record | `assets/system-world/island-image-sources.json` |
| System World island music and generated sounds, generated with ElevenLabs (2026-12-22); prompt and SHA-256 of each chosen take are recorded, takes not kept | `ui/3d/system-world/island/audio/` | Not stated in the provenance record | `assets/system-world/island-audio-sources.json` |
| System World island models, terrain, plant geometry and kit: the project's own Blender and Python authoring | `ui/3d/system-world/island/`, `assets/system-world/island/` | Project work (see the repository licence) | Authored in `assets/system-world/island/` |

---

### WasBas GGUF inference

The browser player uses wllama 4.1.0, llama.cpp and @noble/hashes 2.5.1. See [the runtime and optional model notices](THIRD_PARTY_NOTICES.md#wasbas-gguf-inference).

### WasBas native exports

The embedded Windows launcher templates carry the [Microsoft.Web.WebView2 1.0.4370.26](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4370.26) static loader (BSD-3-Clause) and the [zlib 1.4](https://www.zlib.net/) decompressor (Zlib). See [the notices](THIRD_PARTY_NOTICES.md#wasbas-native-exports). The WebView engines are system dependencies.

## 8. On-demand / optional runtimes

Documented in `THIRD_PARTY_NOTICES.md`. **Not** embedded in the default source tree/binary. The embedding runtime is downloaded when `embeddings.provider` is `local-granite`; a Wikipedia edition is downloaded only when an administrator installs one under Local Wikipedia; the Network Cameras person detector downloads its D-FINE model and its ONNX Runtime when a detector starts for the first time; the Pixel image editor downloads its two AI background-removal models (ISNet general-use and BiRefNet general lite) only when a user clicks "Download model" in the Cutout panel. All are verified by size + SHA-256.

| Component | Use | License | Project |
|---|---|---|---|
| [ACE Music](https://acemusic.ai) V1 Flash Q4_0 | Optional local music model with a bundled py3langid classifier | [Community License and acceptable use policy](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash/blob/main/LICENSE), classifier BSD-3-Clause | [GGUF conversion](https://huggingface.co/audio-cpp/ACE-Music-V1-Flash-GGUF) |
| audio.cpp | Native Flash inference in the optional Vulkan image | Apache-2.0 | [Source](https://github.com/0xShug0/audio.cpp/tree/231079aeb4b763d88f2754e28ba58ec4d2532bde) |
| IBM Granite Embedding 97M Multilingual R2 | Local embeddings model | Apache-2.0 | https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2 |
| ONNX Runtime 1.26.0 (native) | ONNX inference | MIT | https://github.com/microsoft/onnxruntime |
| ONNX Runtime WebGPU 1.27.0 (`onnxruntime-webgpu` wheel, native; linux/amd64, windows/amd64, darwin/arm64) | GPU/iGPU inference for person detection | MIT (the wheel also lists Dawn: BSD-3-Clause, and LLVM-derived code: University of Illinois/NCSA) | https://pypi.org/project/onnxruntime-webgpu/ |
| DirectX Shader Compiler `dxcompiler.dll` 1.9.0.1 / `dxil.dll` 1.8.2502.11 (Windows wheel only) | Shader compilation of the WebGPU provider (Direct3D 12) | University of Illinois/NCSA (upstream project); Microsoft-signed binaries, extracted unmodified from the wheel and not redistributed by AuraGo | https://github.com/microsoft/DirectXShaderCompiler |
| D-FINE-N ONNX (AnnotateIt export of `ustc-community/dfine-nano-coco`, revision 571d3971bfb4) | Person detection, "standard" model | Apache-2.0 | https://huggingface.co/AnnotateIt/dfine-nano-coco-onnx |
| D-FINE-S ONNX (onnx-community conversion of `ustc-community/dfine-small-coco`, revision a3cf03147a9b) | Person detection, "accurate" model | Apache-2.0 (original weights; the conversion repository declares no license) | https://huggingface.co/onnx-community/dfine_s_coco-ONNX |
| ISNet general-use ONNX (`isnet-general-use.onnx`, rembg release `v0.0.0`) | Pixel background removal, "AI standard" engine (on demand) | Apache-2.0 | https://github.com/xuebinqin/DIS (files: https://github.com/danielgatis/rembg/releases/tag/v0.0.0) |
| BiRefNet general lite ONNX (`BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx`, rembg release `v0.0.0`) | Pixel background removal, "AI precise" engine (on demand) | MIT | https://github.com/ZhengPeng7/BiRefNet (files: https://github.com/danielgatis/rembg/releases/tag/v0.0.0) |
| llama.cpp (pinned build) | GGUF embedding server / sidecars; Chibi Sensei test chat (native runtime) | MIT | https://github.com/ggml-org/llama.cpp |
| Ebitengine PureGo | CGO-free native calls | Apache-2.0 | https://github.com/ebitengine/purego |
| dlclark/regexp2 | Tokenizer regex | MIT | https://github.com/dlclark/regexp2 |
| Kiwix Wikipedia ZIM edition (one, administrator-selected) | Local Wikipedia content | CC BY-SA 4.0 (text); media under individual licenses | https://library.kiwix.org |

### CYD Creator builder image (`ghcr.io/antibyte/aurago-cyd-builder`)

Pulled on demand when CYD Creator is enabled; not part of the AuraGo binary. Firmware built in it links the
Arduino core and the libraries an app uses. The image's notice, `/usr/share/doc/aurago-cyd-builder/NOTICE`
(source: `deploy/docker/cyd-builder/NOTICE`), names each GPL, LGPL and MPL component with its exact version and
upstream source.

| Component | Use | License | Project |
|---|---|---|---|
| esp32sim `7b6559d7c727f5fff016cb89bc402ec668623d4d` with AuraGo's board and transport changes | Offline CYD firmware tests | MIT and Apache-2.0 (ADC), see `/opt/cyd-sim/LICENSE` and `LICENSE-ADC` | https://github.com/mikroverk/esp32sim |
| Espressif ROM ELFs 20260528 | ESP32 rev300 and ESP32-S3 rev0 boot ROMs | Apache-2.0, see builder NOTICE | https://github.com/espressif/esp-rom-elfs |
| Base image `node:22-bookworm-slim` | Node.js 22 runtime for lv_font_conv; Debian 12 packages `python3`, `curl`, `tini`, `unzip`, `ca-certificates` | Node.js: MIT; Debian packages: their own licences (`/usr/share/doc/*/copyright` in the image) | https://hub.docker.com/_/node |
| PlatformIO Core 6.1.19 | Build system | Apache-2.0 | https://github.com/platformio/platformio-core |
| PlatformIO's Python dependencies (hash-pinned in `deploy/docker/cyd-builder/requirements.txt`) | PlatformIO runtime | MIT (ajsonrpc, anyio, bottle, charset-normalizer, h11, marshmallow, tabulate, urllib3, wsproto, pip, setuptools), BSD-3-Clause (click, colorama, idna, pyserial, starlette, uvicorn), BSD-2-Clause (semantic-version), Apache-2.0 (requests), Apache-2.0 OR BSD-2-Clause (packaging), PSF-2.0 (typing_extensions), MPL-2.0 (certifi), public domain (pyelftools) | https://pypi.org |
| SCons 4.8.1 (PlatformIO `tool-scons` 4.40801.0) | Build engine | MIT | https://github.com/SCons/scons |
| PlatformIO espressif32 6.13.0 | ESP32 platform | Apache-2.0 | https://github.com/platformio/platform-espressif32 |
| Arduino-ESP32 2.0.17 (ESP-IDF 4.4.7 libraries) | Firmware core | LGPL-2.1-or-later (core), Apache-2.0 (IDF; bundled third-party components keep their own licences, e.g. FreeRTOS MIT, lwIP BSD-3-Clause) | https://github.com/espressif/arduino-esp32 |
| Xtensa GCC toolchains (esp32, esp32s3) 8.4.0 | Compilers | GPL-3.0 with GCC runtime exception | https://github.com/espressif/crosstool-NG |
| esptool 4.11.0 | merge_bin | GPL-2.0-or-later | https://github.com/espressif/esptool |
| LVGL 9.5.0 | UI library | MIT | https://github.com/lvgl/lvgl |
| LovyanGFX 1.2.30 | Display/touch drivers | MIT AND BSD-2-Clause | https://github.com/lovyan03/LovyanGFX |
| WiFiManager 2.0.17 | Captive portal | MIT | https://github.com/tzapu/WiFiManager |
| ArduinoJson 7.4.3 | JSON | MIT | https://github.com/bblanchon/ArduinoJson |
| PubSubClient 2.8, DallasTemperature 4.0.6, DHT sensor library 1.4.7, Adafruit BusIO 1.17.4, Adafruit BMP280 3.0.0 | Curated sensor/MQTT libraries | MIT | PlatformIO registry |
| OneWire 2.3.8 | 1-Wire bus | MIT-style permissive (Jim Studt notice plus the Dallas Semiconductor/Maxim notice in `OneWire.cpp`) | https://github.com/PaulStoffregen/OneWire |
| Adafruit BME280 2.3.0 | Sensor library | BSD-3-Clause | https://github.com/adafruit/Adafruit_BME280_Library |
| Adafruit Unified Sensor 1.1.15 | Sensor abstraction | Apache-2.0 | https://github.com/adafruit/Adafruit_Sensor |
| Adafruit NeoPixel 1.15.5 | LED library | LGPL-3.0 | https://github.com/adafruit/Adafruit_NeoPixel |
| lv_font_conv 1.5.3 | Font conversion | MIT | https://github.com/lvgl/lv_font_conv |
| Montserrat, Inter 4.1, JetBrains Mono 2.304, Font Awesome 5 Free (LVGL subset) | Device fonts | SIL OFL 1.1 | licence texts in `/opt/cyd/fonts/licenses/` |

### Code Studio workspace image (`ghcr.io/antibyte/aurago-code-studio`)

Pulled or built on demand when Code Studio is enabled (`deploy/docker/Dockerfile.code-studio`); not part of the
AuraGo binary. AuraGo starts these tools as programs of their own. Their licence files stay in the image.

| Component | Use | License | Project |
|---|---|---|---|
| Delve v1.28.0 | Debug adapter for Go | MIT (Copyright (c) 2014 Derek Parker); its Go modules MIT, BSD and Apache-2.0, all in `/opt/aurago-debug/delve/licenses/` | https://github.com/go-delve/delve |
| debugpy 1.8.23 | Debug adapter for Python | MIT (Copyright (c) Microsoft Corporation); contains PyDev.Debugger, EPL-1.0, whose text and sources are in `/opt/aurago-debug/debugpy/debugpy/` (`ThirdPartyNotices.txt`, `_vendored/pydevd/`) | https://github.com/microsoft/debugpy |
| js-debug 1.151.0 (`js-debug-dap`) | Debug adapter for JavaScript and TypeScript | MIT (Copyright (c) Microsoft Corporation), `/opt/aurago-debug/js-debug/LICENSE` | https://github.com/microsoft/vscode-js-debug |
| pytest | Python tests | MIT; Debian 12 package `python3-pytest`, `/usr/share/doc/python3-pytest/copyright` | https://github.com/pytest-dev/pytest |

---

## 9. Copyleft components (attention)

These use strong or network-relevant copyleft licenses. Redistributors should review obligations carefully:

| Component | License | Where used |
|---|---|---|
| Stockfish | GPL-3.0 | Desktop chess engine (`ui/js/vendor/stockfish/`) |
| Papirus icons | GPL-3.0 | Virtual Desktop icon theme |
| WhiteSur icons | GPL-3.0 | Virtual Desktop icon theme (fruity theme) |
| DOMPurify | Apache-2.0 **or** MPL-2.0 (dual) | HTML sanitization |
| Diago | MPL-2.0 | Native SIP endpoint and RTP media handling |
| go-sql-driver/mysql | MPL-2.0 | MySQL client |
| chromem-go | MPL-2.0 | Embedded vector DB |
| whatsmeow | MPL-2.0 | WhatsApp channel |
| go.mau.fi/util | MPL-2.0 | WhatsApp channel (whatsmeow dependency) |
| go.mau.fi/libsignal | GPL-3.0 | WhatsApp channel (whatsmeow dependency); makes distributed AuraGo binaries GPL-3.0 combined works |
| Sculta v0.5.1 (Forma Studio) | GPL-3.0-or-later | Embedded WASM for Forma Studio and optional Game Maker modeling. Exact corresponding source and build instructions in [notices](THIRD_PARTY_NOTICES.md#forma). |
| gotreesitter `grammars/runtime`: `caddy_scanner.go`, `disassembly_scanner.go` | GPL-3.0 | Native code graph; compiled by default (build tag `!gotreesitter_no_copyleft`, not set by the release builders); the linker drops the scanner functions and keeps their data; distributed AuraGo binaries are GPL-3.0 combined works for this reason as well |
| gotreesitter `grammars/runtime`: `nim_scanner.go`, `support_nim.go` | MPL-2.0 | Native code graph; same build tag and linker behaviour |
| Eclipse Paho MQTT | EPL-2.0 or EDL-1.0 (BSD-3-Clause); GPL-3.0 binaries use EDL-1.0 | MQTT client |
| noVNC | MPL-2.0 | VNC in virtual computers UI |
| Arduino-ESP32 core | LGPL-2.1-or-later | CYD Creator builder image; linked into CYD firmware |
| esptool | GPL-2.0-or-later | CYD Creator builder image (`merge_bin`) |
| Xtensa GCC toolchains | GPL-3.0 (runtime libraries under the GCC runtime library exception) | CYD Creator builder image (compilers) |
| certifi | MPL-2.0 | CYD Creator builder image (PlatformIO dependency, unmodified) |
| Adafruit NeoPixel | LGPL-3.0 | CYD Creator builder image; linked only when an app selects it |
| PyDev.Debugger (inside debugpy 1.8.23) | EPL-1.0 | Code Studio workspace image; its Python files unmodified, runs as a program of its own; text `texts/EPL-1.0.txt` |
| Px437 IBM VGA 8x16 font | CC BY-SA 4.0 (share-alike) | Terminal Retro-Net 80×25 BBS mode, Retro CRT and 8bit chat themes (`ui/fonts/Px437_IBM_VGA_8x16.woff`) |
| C64 Pro Mono font (Style) | Style C64 TrueType licence (custom, not open source): AuraGo must stay free of charge; file unmodified under its original name; never offered as a separate download | Terminal Retro-Net 40×25 Commodore 64 mode (`ui/fonts/C64_Pro_Mono-STYLE.woff`) |
| unkernel kernel bundles: Linux 7.3.4 with unkernel's `arch/wasm` and kwemu, BusyBox in the base system | GPL-2.0-only (unkernel's own parts GPL-2.0-or-later) | Browser Linux, `ui/unkernel/release/v0.3.0-261130-3ef745b/unkernel-up.wasm.gz`, `unkernel-smp.wasm.gz`; licence `ui/unkernel/LICENSE`; sources `ui/unkernel/SOURCES.md` and `ui/unkernel/unkernel-3ef745b6d1bb-source.tar.gz` |
| BusyBox 1.37.0 (Alpine `busybox-static` 1.37.0-r31) | GPL-2.0-only | Browser Linux, base initramfs inside the kernel bundles; source at busybox.net and Alpine aports 3.24-stable (`ui/unkernel/SOURCES.md`) |
| unkernel GL renderer (virglrenderer 1.3.0 with unkernel glue) and Vulkan translator (naga) | GPL-2.0-or-later as a whole; parts MIT, Apache-2.0, BSD-3-Clause (`ui/unkernel/THIRD-PARTY.md`) | Browser Linux, `virgl.mjs`, `virgl.wasm`, `kwvk-naga.wasm.gz` |
| Alpine Linux 3.24 and Debian 13 guest images | each package under its own licence (GPL family among them) | Browser Linux, `alpine.erofs`, `debian.erofs`; sources per `ui/unkernel/SOURCES.md` |
| wland (page bundle; relay `wlandr` in the Debian image) | MPL-2.0 AND MIT | Browser Linux and Debian image |

---

## How to regenerate / audit

```bash
# Go modules
go list -m all
go list -m -json all   # machine-readable, includes path

# Licences of every module linked into cmd/aurago (blocks a release on anything else)
go test ./internal/audit -run TestLinkedGoModulesHaveGPL3CompatibleLicenses -count=1

# Frontend declared deps
npm ls --all
# Sidecar
cd browser_automation_sidecar && npm ls --all
```

Related docs:

- `LICENSE` — AuraGo MIT license
- `THIRD_PARTY_NOTICES.md` — local embedding runtime, SIP, Local Wikipedia and other attributions
- `documentation/third_party/realtime_speech_browser_runtime.md` — Silero + ORT web pins

---

## Disclaimer

License classifications above are based on license files in the module cache, package metadata, and file headers at generation time. Always verify against the license file shipped with the exact version you distribute. This is not legal advice.

### Additional Desktop icon artwork

Tela, Candy and Fluent (GPL-3.0) and Buuf For Many Desktops (CC BY-NC-SA 2.5,
noncommercial) are pinned local asset selections. See `THIRD_PARTY_NOTICES.md`,
`documentation/desktop-icon-themes.md` and the packaged per-file provenance and
license texts under `ui/img/{tela,candy,fluent,buuf-nestort}/`. Original AuraGo
supplements are identified separately as MIT. Voxel Harbour (`ui/img/voxel-harbour/`)
and the Voxel World pictures (`ui/img/themes/voxel-world/`) are original AuraGo
artwork (MIT) with their sources in `assets/voxel-harbour/`. So are Night Sketchbook
(`ui/img/night-sketchbook/`) and the Electronic Dreams pictures
(`ui/img/themes/night-sketchbook/`) with their sources in `assets/night-sketchbook/`,
Paper Theatre (`ui/img/paper-theatre/`) and the Crazy pictures
(`ui/img/themes/paper-theatre/`) with their sources in `assets/paper-theatre/`,
and Mother of Pearl (`ui/img/giger-dock/`) and the Giger pictures and model
(`ui/img/themes/giger-dock/`) with their sources in `assets/giger-dock/`.

## Optional native application automation

`vercel-labs/agent-desktop` v1.3.1 (Apache-2.0) supplies the unmodified CLI and
Linux clipboard helper in the managed Debian desktop guest. Both architecture
archives have fixed size/SHA-256 pins; AT-SPI packages come from Debian. No npm
runtime dependency is added. See `THIRD_PARTY_NOTICES.md` and the embedded
`internal/virtualcomputers/guest_workspace_agent/agent-desktop-LICENSE.txt`.
