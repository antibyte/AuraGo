# unkernel Stage 1 (Hosting) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AuraGo serves the pinned, patched unkernel page and its release files at `/unkernel/`. The Desktop app "Linux (unkernel)" boots Alpine or Debian in the user's browser without guest network: in a window (one CPU, Web Worker) and, through "Open in own tab", in a cross-origin isolated tab (several CPUs).

**Architecture:**
- **Vendoring.** `scripts/unkernel/vendor.mjs` clones tag `v0.3.0-261130-3ef745b` and applies two page patches (`0001-base-path`, `0002-no-external-reach`). It builds the page with Vite base `/unkernel/` against a local stand-in for GitHub's release API, downloads the seven pinned release files, and writes everything to `ui/unkernel/` with SHA-256 pins in `scripts/unkernel/pin.json`.
- **Asset set.** `ui/unkernel/` ships in the web asset set as its own root.
- **Serving.** The new package `internal/unkernel` serves `/unkernel/` with:
  - COOP, COEP and CORP headers;
  - its own CSP, with hashes of the page's inline code;
  - Range requests and a strong ETag;
  - immutable caching for `release/` and `assets/`;
  - 503 when the asset set is missing, 403 when switched off.

  It overrides the main UI headers that the outer middlewares set before it.
- **Switch.** `unkernel.enabled` gates both the route and the desktop capability `unkernel`.
- **Desktop app.** A builtin app embeds the page in an iframe at `/unkernel/?worker=1&net=0`.

**Tech Stack:**
- Go 1.27.4 (`net/http`, `io/fs`, `log/slog`, `testing/fstest`).
- Node 24.11.1 with corepack and `pnpm@12.14.0` (build only); Node 22+ for `--check`.
- git.
- go-rod v0.116.2 with Chrome 158 (JSPI).
- Vanilla JS and CSS for the desktop app.
- AuraGo web asset set (`cmd/assetpack`, `internal/webassets`).
- PowerShell 7 on Windows 11. Git Bash only where a step says so.

---

## Summary

Stage 1 of `plans/2026-12-01-unkernel-design.md` (§15 item 1) is "Hosting".

**Task 1 is a time-boxed spike (3 h) outside the repository.** It does the following:
- builds the patched page;
- serves it with the §4.3 headers;
- boots Alpine top-level in a tab and in a same-origin iframe with `?worker=1`, in Chrome 158;
- checks isolation, worker mode, the service worker scope `/unkernel/vm/`, the CSP, same-origin-only requests and the exact list of release files requested.

If the base path cannot work, the work STOPS and the user decides about a dedicated origin. Otherwise the spike's findings F1 to F10 feed Tasks 2, 3, 5 and 9.

**Tasks 2 to 12 build the shipped result:**

| Task | Content |
| --- | --- |
| 2 | Vendor tooling and the patch set |
| 3 | The vendored page, its asset root, the guards and CI |
| 4 | Config switch |
| 5 | Package `internal/unkernel` |
| 6 | Server wiring |
| 7 | Config UI and its 16 languages |
| 8 | Desktop app |
| 9 | Rod smoke test |
| 10 | Licences |
| 11 | Documentation |
| 12 | Final verification and landing |

**Pushing is left to the user:** about 100 MB of binaries; see Open items.

**No main-UI header change is needed.**
- `/desktop` already allows same-origin frames (`frame-src 'self' http: https:`).
- Its Permissions-Policy is `serial=(self)` plus `midi=(self)`. The other features of the `allow` list default to `self`, so the iframe can receive them.
- The `/unkernel/` handler replaces its own `X-Frame-Options`, CSP, `Permissions-Policy`, `Cache-Control` and `Pragma`.

## Verified facts (path:line)

### AuraGo

**(a) UI serving, Range, gzip, global headers**
- **UI file source.**
  - `internal/server/server_routes_ui.go:55-56`: `uiBuildVersion = webassets.SetID`, `uiFiles = webassets.Namespace("ui")`.
  - `:688` `registerUIRoutes`; `:689-701` global `mime.AddExtensionType`.
  - `:703` `s.registerAssetRecoveryRoutes(mux)`; `:704-706` `index.html` check, then `registerRecoveryUI`.
  - `:1009-1059` the `/` handler uses `versionedUIHandler`.
- **Range.** `internal/server/assets_handlers.go:131-158` `versionedUIHandler` (`http.FileServer`, Range works). Test precedent: `internal/server/assets_handlers_test.go:70-105`.
- **Asset store (`internal/webassets/assets.go`).**
  - `:23-25` limits: archive 1536 MiB, expanded 2 GiB, 25000 files.
  - `:27` `ErrUnavailable` = "web resources unavailable; install the matching asset set and restart AuraGo".
  - `:59-73` `ValidPath`; `:124` `Default` is not ready until opened; `:191-199` `Store.Open`.
  - `:201-221` `Namespace`: a prefix that is not allowed, or a store that is not ready, returns `ErrUnavailable`. Ancestors of manifest paths are allowed (`:166-175`).
- **Middleware chain** (`internal/server/server.go:2181`): trustedProxy → previewHost → desktopTicket → panicRecovery → **gzip** → accessLog → **securityHeaders** → **auth** → mux.
- **Gzip (`internal/server/gzip_middleware.go`).**
  - `:26-37` middleware.
  - `:39-73` `gzipRequestEligible` (Range skip `:46-48`; `/files/` skip `:63-66`).
  - `:75-89` `gzipPathEligible` (`.gz`, `.wasm` not eligible).
  - `:91-114` content-type eligibility. Tests: `internal/server/gzip_middleware_test.go:13-254`.
- **`securityHeadersMiddleware` (`internal/server/server.go:2362-2463`).**
  - `:2374-2377` sets `Permissions-Policy: serial=()`, or `serial=(self)` for `/desktop` and `/config`.
  - `:2378-2380` sets `X-Frame-Options: DENY`.
  - `:2394-2408` CSP with `frame-ancestors 'none'` and `frame-src 'self' http: https:`.
  - `:2427-2452` Cache-Control: `public, max-age=3600` for `.js`/`.wasm`/…, otherwise `no-store` plus `Pragma`.
  - `:2456-2460` adds `midi=()`.
  - `:2461` calls `next` after setting headers, so a route can override them.
- **Auth.** `internal/server/auth.go:773-834`: the bypass lists do not contain `/unkernel/`. `:1050-1063` sets `no-store` plus `Pragma` on authenticated requests. `:1074-1079` redirects to login.
- **No COOP/COEP** is set anywhere in `internal/server`.
- **AuraGo's own service worker.** `ui/sw.js:1-160`, scope `/`; it only answers GET static files carrying `?v=` (`:20`). Registered at `ui/js/shared/register-sw.js:8`.
- **PWA tests.** `ui/delivery_regressions_test.go:134-187` read only `ui/site.webmanifest` and top-level `ui/*.html`.

**(b) Builtin app pattern**
- **Manifest and capabilities.**
  - `internal/desktop/types.go:805-893` `BuiltinApps`: terminal `:835`, homedash `:846`, ecalc `:864`, flags loop `:882-891`.
  - `internal/desktop/capabilities.go:24-42` `AppRequirementsMet` / `FilterAvailableApps`.
  - `internal/server/bluetooth_live.go:14-46` `desktopCapabilities.HasCapability` (homedash `:39-42`).
  - Test helpers: `testFindApp` at `internal/desktop/service_test.go:112`; `staticCapabilities` at `internal/desktop/capabilities_test.go:8`.
- **Desktop core files** (all in `ui/js/desktop/core/`).
  - `module-loader.js`: tubewatch entry `:826-829`. The file has 1080 lines; the budget is <1100 (`ui/desktop_js_line_budget_test.go:72`).
  - `desktop-foundation.js`: `appGlobalName` `:627-691` (tubewatch `:671`); dispose `:1154-1157`.
  - `menus-and-routing.js`: ecalc block `:1805-1813`.
  - `window-shell-runtime.js`: sizes `:1327-1394` (tubewatch `:1344`); min sizes `:1396-1412` (ecalc `:1403`, storymaker `:1404`).
  - `session-runtime.js:1` `SESSION_SKIP_APP_IDS`.
  - `window-interactions-runtime.js:926` `closeWindow(id)` (async).
- **Bundle.** `scripts/build-ui-bundles.js:153` writes `main.bundle.js`. `package.json:44` `build:ui`; `:49` `check:ui`.
- **Desktop tests (`ui/`).**
  - `ui/desktop_i18n_cleanup_test.go:142-178`: literal `t('desktop.x')` keys must exist in 16 languages; scans `js/desktop/**` and `cfg/virtual_desktop.js` (`:206-225`).
  - `ui/desktop_i18n_cleanup_test.go:180-204`: `desktop.app_<id>` must exist.
  - `ui/desktop_app_materials_test.go:686-714`: app CSS must contain `--vd-mat-`.
  - `ui/desktop_ecalc_registration_test.go:10-38`: logo is a self-contained SVG.
  - `ui/desktop_retro_games_registration_test.go:13-77`: marker pattern via `rawDesktopAssetText`.
  - `ui/embed.go`: `Content` = `os.DirFS(ui/)`.
- **Locales.** `ui/lang/desktop/<16>.json`; the anchor `desktop.app_todo` is present in all 16.

**(c) Asset set**
- `assets/web-assets.json:5`: the `ui` root has a `directories` whitelist (`3d cfg css dashboard partials js lang fonts img`), so `ui/unkernel` needs its own root.
- `cmd/assetpack/main.go`:
  - `:29-38` flags `-out`, `-stage`, `-release`;
  - `:69` skips dot directories;
  - `:74` licence names (`LICENSE*`, `THIRD_PARTY*`);
  - `:75-77` extension filter;
  - `:78-80` drops `.test.`, `.spec.`, `.map`;
  - `:88-91` rewrites CR LF to LF for text extensions;
  - `:92-95` duplicate check;
  - `:208` prints the size.
- Tests that read the spec only use `Source=="ui"`: `ui/storymaker_catalog_test.go:515-547`, `internal/server/dashboard_template_test.go:18-78`.
- `Dockerfile:30,:79-82` packs the set into the image.

**(d) Guards**
- `ui/external_assets_test.go:12-89` walks `ui/` (so also `ui/unkernel`). It checks five hosts, remote CSS `url()`, and remote `src` / `link` elements.
- `ui/plugin_safe_classes_test.go:14-55` walks all of `ui/`; skip line `:20`.

**(e) Licences**
- `licences/THIRD_PARTY_LIBRARIES.md`: §3 `:182-249` (Realtime speech `:240-247`, `---` `:249`); §9 `:400-426`.
- `licences/UEBERSICHT.md`: Sonderfälle `:90-123`; Virtueller Desktop `:125-164` (Retro Games `:162`).
- `licences/THIRD_PARTY_NOTICES.md:30-49`: the OpenRB-338 section.
- `licences/AGENTS.md:11-64`: Local Contracts.
- `licences/texts/GPL-2.0-only.txt` exists.

**(f) Config**
- `internal/config/config_types.go:535-539` `RetroGamesConfig`; field at `:2100`.
- `internal/config/config.go:591-594` RetroGames defaults.
- `config_template.yaml:544-547`.
- `internal/config/retro_games_test.go:14-25` `loadRetroGamesYAML`; `:27-81` the defaults and template tests.
- `ui/cfg/virtual_desktop.js`:
  - `:30` `renderVirtualDesktopSection`;
  - `:92` `html += vdCfgRetroGames();`;
  - `:119-132` `vdCfgToggleRow` (help falls back to `<label>_help`);
  - `:242-253` `vdCfgRetroGames`;
  - `:276` `function vdCfgStorymaker() {`.
- Locale anchors in all 16 languages: `ui/lang/config/common/en.json:45` `config.retro_games.save_first`; `ui/lang/config/virtual_desktop/en.json:10` `config.retro_games.agent_access_help`.
- The config page loads every `config.*` key (`internal/server/server_routes_ui.go:75-76`).
- Hot reload: `replaceConfigSnapshot` (`internal/server/homedash_service_test.go:98-111`). `ConfigSnapshot` is at `server.go:567`.

**(g) Rod harness**
- `ui/desktop_audit_browser_test.go:36-79` `desktopAuditBrowserWith(t, handlers, tweak)`:
  - `/` is `http.FileServer(http.FS(Content))`; a more specific handler pattern wins;
  - `auditTest.openApp` / `closeWindow`;
  - `fixtureErrors`;
  - a 30-second total page timeout.
- Longer tests use `.CancelTimeout().Timeout(...)` (`ui/desktop_docker_manager_browser_test.go:447`).
- `ui/precision_workspace_browser_test.go:13-18`: tests need `AURAGO_RUN_BROWSER_SMOKE=1`.
- `go.mod:30` rod v0.116.2.

**(h) Docs**
- `internal/audit/desktop_features_docs_test.go:218-261` checks that links resolve in en/de `04-webui.md`.
- Manual rows: `documentation/manuals/en/04-webui.md:277` and `documentation/manuals/de/04-webui.md:278` (Retro Games).
- Root `AGENTS.md`: `:202-207` Child DOX Index table; `:271` the Local Wikipedia row.
- `internal/server/AGENTS.md:501-503` ECalc API section.
- `ui/js/desktop/apps/AGENTS.md` ends at `:7609`.
- `.gitignore:143-144`: non-root `AGENTS.md` files are ignored.
- `internal/audit/audit_manifests.go:197-199`: route contracts for `/desktop`, `/files/desktop/` and `/`. The test is at `internal/audit/audit_manifests_test.go:92-153`.

**CI**
- `.github/workflows/security-gates.yml:47-48` bundle check, `js-security` job, Node 22.
- `:345-365` the `windows-runtime` job; `:362-363` Storymaker vendor `--check`.
- `.gitattributes:102-118` patch precedents; last line `:126`.

### Upstream (pinned source; read as data)

**Build config and scripts**
- `package.json`: pnpm@12.14.0, node >= 24, `LICENSE` and `LICENSE-MIT` at the root.
- `web/vite.config.ts:168` `export default defineConfig({`; `:249` `const abs = (u: string) => \`new URL(${JSON.stringify(u)})\`;` (throws for a relative mirror).
- `web/scripts/kernel.ts`:
  - `:99-100` `KW_GITHUB_API` / `KW_GITHUB`;
  - `:336-357` `resolve` (API with `GITHUB_TOKEN`, redirect fallback);
  - `:368-378` download with digest check;
  - `:417` `KW_MIRROR`;
  - `:429` release mode downloads only `page.json`.
- `kernel/build.sh:114-118` `LINUX_BASE=7595a62d45ee1a2297eafa5f2ef5d0a45142d84d`.
- `guest/base/pins.sh:6-9` Alpine 3.24, `busybox-static-1.37.0-r31.apk`.

**Root paths in the page**
- `web/index.html`:
  - `:29` `href="/llms.txt"`;
  - `:103-188` and `:206` inline scripts;
  - `:189` `href="../assets/logo.svg"`;
  - `:191` `href="/apple-touch-icon.png"`;
  - `:193` `href="/manifest.webmanifest"`;
  - **`:242` inline handler `onclick="location.reload()"`.**
- `web/public/manifest.webmanifest:2,6,7,14-17`.
- `web/public/vm-sw.js:14,33,51,132,136` (`:228` uses `SHIM`).
- `web/public/vm-ws.js:4,33`.
- `web/src/sw.ts:8-9,61-66` (`dropLegacyScope` unregisters scope `/`, which is AuraGo's SW).
- `web/src/preview.ts:11` ("trusted content only"); `:66,174,183`.
- `web/src/components/About.tsx:58`.

**External reach**
- `web/src/config.ts:246-258` `DEFAULT_ROUTES`; `:299-322` `kw.settings` is a JSON object of strings; `:661` `params.delete("net");`; `:718-735` Tailscale.
- `web/src/desktop.ts:44` PICSUM; `:125`, `:143`, `:146`.
- `web/src/components/DesktopSettings.tsx:43-44,76-80`.
- `web/src/components/applets/Network.tsx:211,345-346`.
- `web/src/components/Settings.tsx:137-138`.
- `web/src/docs.ts:65-72`.

**Runtime facts**
- `web/src/kw.ts:117-118` `KW.preview.open(port)`; `web/src/preview.ts:139` "Nothing answered on the guest's port …".
- The lock name `kwdisk:kwdata-v1` is in `web/src/data.ts:30-42`.
- `web/src/boot.ts:681`: the apk prefetch runs only with net and Alpine.
- `web/src/ui.ts:661`: Reboot saves `wisp=0` when net is off.
- `web/test/headless.mjs:112,123-125`: prompt check `/⇒\s*$/m` on `KW.screenText()` plus `#app` `dataset.state==="running"`.

**Release files (`page.json` of the tag)** — all from `v0.3.0-261130-3ef745b`. Header fields: `tag v0.3.0-261130-3ef745b`, `abi 4`, `base base-244d9d9a4fba2896`, `linux 7.3.4+`.

| file | bytes | sha256 |
| --- | --- | --- |
| unkernel-up.wasm.gz | 3906743 | 3661cb394c788052985eb3c0b0798634a3aab89ff113734cfacbd61be8839852 |
| unkernel-smp.wasm.gz | 4162671 | 527a787e45dc19ac2cbb3ba2eb6eabdc4d4b866d87973d3f7bfe9d2162fa343e |
| kwvk-naga.wasm.gz | 465794 | 6a7b99db948d0fbecdf125df787ae4a8c3e81171d595feaad6bcb1e5a5b570ca |
| virgl.mjs | 112812 | ab244c6bbd34b22a36a3042b01acb92412d109ef7f6ca61c41abc1b2d8276115 |
| virgl.wasm | 490165 | 8d0fa5ff9ac7c9360f82fd3d88b530e2d9510076d0d6fef0a7ff2cb344d35979 |
| alpine.erofs (alpine-3.24.4-1126495fedd7c694) | 4046848 | b7f5c84d35dbcb999a8b59e57928fc3411e5f153d7cbf8422dd8efee60da15af |
| debian.erofs (debian-13.7-d52108f96c62d403) | 77791232 | 3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450 |

Total 90,976,265 bytes.

## Files

**Create**

*Vendoring*
- `scripts/unkernel/vendor.mjs`: build and `--check` of the vendored page.
- `scripts/unkernel/pin.json`: tag, commit, sources, release files, per-file SHA-256.
- `scripts/unkernel/patches/0001-base-path.patch`: the page under `/unkernel/`.
- `scripts/unkernel/patches/0002-no-external-reach.patch`: no requests to other hosts.
- `ui/unkernel/**` (generated): the built page, `release/v0.3.0-261130-3ef745b/` (7 files plus `page.json`), `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, `licenses.md`, `SOURCES.md`, `unkernel-3ef745b6d1bb-source.tar.gz`.

*Go*
- `internal/unkernel/csp.go`: the page CSP and the sources for its inline code.
- `internal/unkernel/handler.go`: `/unkernel/` serving rules.
- `internal/unkernel/csp_test.go`, `internal/unkernel/handler_test.go`: unit tests.
- `internal/unkernel/AGENTS.md`: the package contract (force-add).
- `internal/server/unkernel_routes.go`: route registration and the switch.
- `internal/server/unkernel_routes_test.go`: middleware interplay, 403, capability.
- `internal/config/unkernel.go`: `UnkernelConfig`.
- `internal/config/unkernel_test.go`: defaults and template.
- `internal/desktop/unkernel_app_test.go`: manifest and capability gate.

*UI and docs*
- `ui/js/desktop/apps/unkernel.js`: the window app (`window.UnkernelApp`).
- `ui/css/desktop-app-unkernel.css`: app styles (prefix `uk-`).
- `ui/img/desktop-icons/unkernel.svg`: the app icon.
- `ui/desktop_unkernel_registration_test.go`: wiring markers.
- `ui/desktop_unkernel_browser_test.go`: the rod smoke test.
- `ui/config_unkernel_test.go`: Config UI markers and translations.
- `documentation/unkernel.md`: operator guide.

**Modify**

*Repo, CI and server*
- `.gitattributes` (append after `:126`).
- `assets/web-assets.json` (new root after `:9`).
- `.github/workflows/security-gates.yml` (after `:48`, after `:363`).
- `ui/plugin_safe_classes_test.go:20`.
- `internal/server/server_routes_ui.go:703`.
- `internal/server/gzip_middleware.go:63-66`.
- `internal/server/gzip_middleware_test.go` (append).
- `internal/server/bluetooth_live.go:42`.
- `internal/audit/audit_manifests.go:198`.

*Config*
- `internal/config/config_types.go:2100`.
- `internal/config/config.go:594`.
- `config_template.yaml:547`.
- `ui/cfg/virtual_desktop.js:92`, `:275`.

*Desktop*
- `internal/desktop/types.go:835`.
- `ui/js/desktop/core/module-loader.js:829`.
- `ui/js/desktop/core/desktop-foundation.js:671`.
- `ui/js/desktop/core/menus-and-routing.js:1813`.
- `ui/js/desktop/core/window-shell-runtime.js:1344`, `:1404`.
- `ui/js/desktop/core/session-runtime.js:1`.
- `ui/js/desktop/bundles/main.bundle.js` (regenerated).

*Locales*
- `ui/lang/desktop/*.json` (16 files).
- `ui/lang/config/common/*.json` (16 files).
- `ui/lang/config/virtual_desktop/*.json` (16 files).

*Licences and docs*
- `licences/THIRD_PARTY_LIBRARIES.md` (`:249`, `:426`).
- `licences/UEBERSICHT.md` (`:123`, `:162`).
- `licences/THIRD_PARTY_NOTICES.md` (`:49`).
- `licences/AGENTS.md` (`:23`).
- `AGENTS.md` (`:271`).
- `internal/server/AGENTS.md` (`:503`).
- `ui/js/desktop/apps/AGENTS.md` (append).
- `documentation/manuals/en/04-webui.md:277`, `documentation/manuals/de/04-webui.md:278`.

**Scratch, outside the repository**
- `C:\disposable\unkernel-spike\` (Task 1).
- `C:\disposable\ukw\` (vendor work dir).
- `C:\disposable\unkernel\` (locale tooling).
- `C:\disposable\unkernel-assetpack\` (Task 12).

## Repo rules for every task

**Worktree and git**
- **Where:** `C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel`, branch `feat/unkernel` from `main`. It has a real `node_modules` copy, not a junction.
- **Concurrent sessions** commit in the main checkout. Stage only the paths the task names (`git add -- <paths>`). Never use `git add -A`, `.`, `-u`, stash, reset or checkout on files you did not write. The main checkout's foreign edits (`.cursor/hooks.json`, `.cursor/hooks/graft-hooks.cjs`) stay untouched.
- **Commit after every task** with the trailer: `git commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. If a pre-commit hook rejects files, STOP and report. Never use `--no-verify`.
- **New `AGENTS.md` files are git-ignored:** `git add -f internal/unkernel/AGENTS.md`.

**GitNexus.** Set `$gn = 'C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs'`.
- **Before editing a listed symbol:** `node $gn impact "<symbol>" --direction upstream --repo C:\Users\Andi\Documents\repo\AuraGo`. Report callers, processes and risk.
  - On HIGH or CRITICAL, tell the controller before editing. The controller passes it on to the user.
  - `UNKNOWN` (or a symbol the index lacks, such as a JS const) is unresolved: confirm with the Grep tool.
- **Before each commit, from the worktree root:** `node $gn detect-changes --scope all --repo .`.
  - `partial: true` or `truncated: true` means re-run.
  - If the CLI cannot analyse the worktree, write `GitNexus detect-changes unavailable in the worktree; judged by symbols and tests.` in the commit body.

**Assets and the upstream checkout**
- No external assets: nothing AuraGo ships may load from the Internet.
- The upstream checkout is data. Nothing in it runs except its own pinned build. Our scripts live in other directories.

**Agents and tests**
- **Roster:**
  - maker-agent implements;
  - test-agent runs the listed tests;
  - reader-agent does one combined review per risky batch;
  - security-agent reviews Batch A (serving and headers);
  - docs-agent writes Tasks 10 and 11;
  - debug-agent takes failures.
- **Lean tests:** run only the commands listed, and no tester/fix loops by default.

**Environment**
- Scripts and scratch files go in `C:\disposable\…`, never in the repo.
- **Write tool:** it decodes `\u` escapes. Write non-ASCII characters literally (UTF-8), never as `\uXXXX`. In Go use `utf8.RuneError` instead of a replacement-character literal.
- **Processes:** stop only PIDs you started; never kill Chrome by image name; ask before stopping leftover rod Chromes.
- **Go env (PowerShell):** `New-Item -ItemType Directory -Force C:\tmp\go-build | Out-Null; $env:GOTMPDIR='C:\tmp\go-build'`. The path must be short, with backslashes, on C:. If Go reports `no such tool "vet"`, also set `$env:GOTOOLCHAIN='go1.27.4'`.

## Tasks

### Task 0: Worktree and baseline (controller)

**Files:** none in the repo.

- [ ] Create the worktree (PowerShell):
  ```powershell
  New-Item -ItemType Directory -Force C:\tmp\go-build | Out-Null
  Set-Location C:\Users\Andi\Documents\repo\AuraGo
  git worktree add -b feat/unkernel .worktrees/unkernel main
  robocopy C:\Users\Andi\Documents\repo\AuraGo\node_modules C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel\node_modules /E /MT:16 /NFL /NDL /NJH /NJS /NP
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }
  ```
- [ ] Baseline:
  ```powershell
  Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel
  npm run check:ui
  ```
  Expected: exit 0, no drift reported.
- [ ] Check the root AGENTS.md trap now: `git -C C:\Users\Andi\Documents\repo\AuraGo ls-files -v AGENTS.md`. Record whether the line starts with `h` (assume-unchanged); Task 12 needs it.

### Task 1: Spike (time box 3 h; controller or maker-agent with network)

**Files:** none in the repo. Everything lives under `C:\disposable\unkernel-spike\`:
- `src\`: upstream clone, data;
- `site\unkernel\`: the served page, data;
- `tools\`: our scripts;
- `profile\`: Chrome;
- `requests.log`, `build.log`, `findings.txt`.

**STOP rule:** if the page cannot boot under `/unkernel/` in a tab or in the iframe for reasons of the base path (not just CSP adjustments or a missed root path that an extra patch edit fixes), stop after 3 h at the latest. Report F1 to F10 to the user. The fallback is a dedicated origin (a second listener) for the page; do not start Task 2.

#### 1.1 Clone

- [ ] Clone and check the commit (PowerShell):
  ```powershell
  $spike = 'C:\disposable\unkernel-spike'
  New-Item -ItemType Directory -Force $spike, "$spike\tools\probe", "$spike\site", "$spike\profile" | Out-Null
  git -c core.autocrlf=false -c core.longpaths=true -c advice.detachedHead=false clone --quiet --depth 1 --branch v0.3.0-261130-3ef745b https://github.com/pithings/unkernel.git "$spike\src"
  git -C "$spike\src" rev-parse HEAD
  ```
  Expected: `3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`.

#### 1.2 Patch edits

Upstream indents with tabs: keep tabs. Make edit list A, then commit it as `0001`; make edit list B, then commit it as `0002`:

```powershell
git -C "$spike\src" -c user.name=spike -c user.email=spike@localhost commit -qam "0001 base path"
git -C "$spike\src" -c user.name=spike -c user.email=spike@localhost commit -qam "0002 no external reach"
```

Later fixes (finding F4) are amended into the matching commit with `git commit --fixup` plus `git -c sequence.editor=: rebase -i --autosquash v0.3.0-261130-3ef745b`.

**Edit list A (0001-base-path)**

A1 `web/vite.config.ts`
- Line 168 `export default defineConfig({` becomes two lines:
  ```ts
  export default defineConfig({
  	base: "/unkernel/", // AuraGo serves the page under /unkernel/ (scripts/unkernel/patches/0001-base-path.patch)
  ```
- Line 249 `				const abs = (u: string) => \`new URL(${JSON.stringify(u)})\`;` becomes:
  ```ts
  				const abs = (u: string) => `new URL(${JSON.stringify(u)}, globalThis.location.href)`; // AuraGo: KW_MIRROR is a path on the page's origin
  ```

A2 `web/index.html`. Apply these edits bottom-up, so the upstream line numbers below still hold for each step.
- `:193` `href="/manifest.webmanifest"` → `href="/unkernel/manifest.webmanifest"`
- `:191` `href="/apple-touch-icon.png"` → `href="/unkernel/apple-touch-icon.png"`
- `:189` `<link rel="icon" type="image/svg+xml" href="../assets/logo.svg">` stays as it is: Vite resolves `../assets/logo.svg` (the upstream repository's `assets/logo.svg`) at build time and writes it as a hashed file under `/unkernel/assets/`. P7 checks this.
- Delete upstream `:18-29`: the `og:*` and `twitter:card` meta tags (they name unkernel.dev and only serve link previews), the "For agents" comment (`:28`) and the `llms.txt` alternate link (`:29`). Upstream `:1-35` has no other absolute `https://` URL in the head (no canonical, no preconnect). The only other ones are `og:url` and `og:image` at `:22-23`, which the same deletion removes.

A3 `web/public/manifest.webmanifest`
- `"id": "/",` → `"id": "/unkernel/",`
- `"start_url": "/",` → `"start_url": "/unkernel/",`
- `"scope": "/",` → `"scope": "/unkernel/",`
- The four icon srcs `"/icon-192.png"`, `"/icon-512.png"`, `"/icon-maskable-512.png"`, `"/apple-touch-icon.png"` → `"/unkernel/icon-192.png"`, `"/unkernel/icon-512.png"`, `"/unkernel/icon-maskable-512.png"`, `"/unkernel/apple-touch-icon.png"`.

A4 `web/public/vm-sw.js`
- `:14` `// get <script src="/vm-ws.js"> right after their doctype: that shim's` → `// get <script src="/unkernel/vm-ws.js"> right after their doctype: that shim's`
- `:33` `const PREVIEW_RE = /^\/vm\/([A-Za-z0-9_-]{1,64})\/(\d{1,5})(\/.*)?$/;` → `const PREVIEW_RE = /^\/unkernel\/vm\/([A-Za-z0-9_-]{1,64})\/(\d{1,5})(\/.*)?$/;`
- `:51` `const SHIM = "/vm-ws.js";` → `const SHIM = "/unkernel/vm-ws.js";`
- `:132` ``	const prefix = `/vm/${vmId}/${port}`;`` → ``	const prefix = `/unkernel/vm/${vmId}/${port}`;``
- `:136` `	const pages = all.filter((c) => !new URL(c.url).pathname.startsWith("/vm/"));` → `	const pages = all.filter((c) => { const p = new URL(c.url).pathname; return p.startsWith("/unkernel/") && !p.startsWith("/unkernel/vm/"); });`

A5 `web/public/vm-ws.js`
- `:4` `// <script src="/vm-ws.js" data-kw-vm data-kw-port> into each HTML document` → `// <script src="/unkernel/vm-ws.js" data-kw-vm data-kw-port> into each HTML document`
- `:33` (tab-indented) `const PREVIEW_RE = /^\/vm\/…/;` → the same regex as in A4.

A6 `web/src/sw.ts`
- `:8` `const SW_URL = "/vm-sw.js";` → `const SW_URL = "/unkernel/vm-sw.js";`
- `:9` `const SCOPE = "/vm/";` → `const SCOPE = "/unkernel/vm/";`
- `:62-65`: the four body lines of `dropLegacyScope`, from `if (!swSupported()) return;` to `}).catch(() => {});`, become one line:
  ```ts
  	// AuraGo: scope / is AuraGo's own service worker (/sw.js), never this page's; leave it alone.
  ```

A7 `web/src/preview.ts`
- `:66` ``export const previewUrl = (port: number, path = "/"): string => `/vm/${vmId}/${port}${path}`;`` → ``export const previewUrl = (port: number, path = "/"): string => `/unkernel/vm/${vmId}/${port}${path}`;``
- `:174` `	if (location.pathname.startsWith("/vm/")) return null;` → `	if (location.pathname.startsWith("/unkernel/vm/")) return null;`
- `:183` `	const m = /^\/vm\/[\w-]+\/\d+(?=\/)/.exec(from);` → `	const m = /^\/unkernel\/vm\/[\w-]+\/\d+(?=\/)/.exec(from);`

A8 `web/src/components/About.tsx:58`
- `<A href="/licenses.md">licenses</A>` → `<A href="/unkernel/licenses.md">licenses</A>`

**Edit list B (0002-no-external-reach)**

B1 `web/src/config.ts`
- `:246` `export const DEFAULT_ROUTES: Readonly<Record<string, string>> = Object.freeze({` becomes the two lines below. Upstream's table stays under the new name, exported, so `noUnusedLocals` does not flag it.
  ```ts
  export const DEFAULT_ROUTES: Readonly<Record<string, string>> = Object.freeze({}); // AuraGo: none, so the page reaches no host but its own origin and all guest traffic goes through AuraGo's Wisp server
  export const UPSTREAM_ROUTES: Readonly<Record<string, string>> = Object.freeze({
  ```
- After `:661` `	params.delete("net");` insert:
  ```ts
  	// AuraGo: no Tailscale, neither from the URL nor from saved settings (the page reaches no host but its own origin).
  	for (const k of ["tailscale", "tsserver", "tsserverkey", "tshost"]) { url.delete(k); params.delete(k); }
  ```

B2 `web/src/desktop.ts`
- `:125` `wallpaper: { kind: "random" }` → `wallpaper: { kind: "default" }`
- `:143` `	let wallpaper: Wallpaper = { kind: "random" };` → `	let wallpaper: Wallpaper = { kind: "default" }; // AuraGo: no photos (picsum.photos); Random and saved photos fall back to the built-in wallpaper`
- `:146` `	else if (w?.kind === "photo") { const photo = parsePhoto(w.photo); if (photo) wallpaper = { kind: "photo", photo }; }` → `	// AuraGo: a saved photo (picsum.photos) is not restored.`

B3 `web/src/components/DesktopSettings.tsx`
- Delete `:43-44` (`<H3>Photos</H3>` and `<Photos />`). Then delete what these edits leave unused (`noUnusedLocals`): the `Photos` and `Thumb` function components (`:101-106` and the whole `Photos` function from `:108`), the `url` local in `Builtins` (`:70`, used only by the Random tile), and every import only they used, such as `PHOTOS`, `morePhotos`, `photoLink` and `thumbUrl`. The type check in Task 1 names any others.
- Delete `:76-80`, the `<Tile label="Random photo, a new one each load" …>…</Tile>` block (5 lines).

B4 `web/src/components/applets/Network.tsx`
- Delete `:211` (the `tailscale` entry of `MODES`).
- Delete `:345-346` (`<Sep />` and `<TailscaleSection pick={pick} />`). Then delete the imports they leave unused: `Sep` (from `../ControlCenter.tsx`; keep `type PopoverProps`) and `TailscaleSection` (from `../TailscalePanel.tsx`; keep `openTailscaleSettings` and `tailscaleBar`).

B5 `web/src/components/Settings.tsx`
- Delete `:137-138` (`<H3>Tailscale</H3>` and `<TailscaleSettings />`). Then delete the `TailscaleSettings` import (`:52`), which is then unused.

B6 `web/src/docs.ts`
- `:66-71` (the body of `openDocs`, from `hideDisplay();` to `});`) becomes:
  ```ts
  	// AuraGo: the docs site is another origin; it opens in a tab of its own instead of a frame here.
  	window.open(DOCS_URL, "_blank", "noopener,noreferrer");
  ```

After the B6 body is replaced, delete what only the old body used (`noUnusedLocals`): the imports `createElement` (`:22`), `Docs` (`:24`) and `hideDisplay` (`:26`), the whole `./wm.ts` import (`:28`; `wm$` was used only by `firstGeom`), the `firstGeom` function (`:55-62`), `DOCS_DOCK` (`:48`) and their comments. `DOCS_WIN` stays exported.

**External reach after edit list B.** The only external links left are the About dialog's credit links and the Docs button (B6). Both are click navigation into a new tab with `noopener`; nothing loads automatically. The page CSP (`default-src 'self'`, `connect-src 'self'`, `img-src 'self' data: blob:`) blocks any automatic external load at runtime, and `TestShippedWebAssetsLoadNothingExternal` scans `ui/unkernel/` like the rest of `ui/`.

#### 1.3 Build (runs the upstream build, as requested)

- [ ] Build:
  ```powershell
  Set-Location "$spike\src"
  $env:CI='1'; $env:COREPACK_ENABLE_DOWNLOAD_PROMPT='0'
  corepack pnpm@12.14.0 install --frozen-lockfile
  $env:KW_KERNEL_RELEASE='v0.3.0-261130-3ef745b'; $env:KW_LOCAL='0'; $env:KW_MIRROR='/unkernel/release'; $env:KW_WISP='/api/unkernel/wisp'
  corepack pnpm@12.14.0 -C web build 2>&1 | Tee-Object "$spike\build.log"
  Remove-Item Env:KW_KERNEL_RELEASE, Env:KW_LOCAL, Env:KW_MIRROR, Env:KW_WISP, Env:CI, Env:COREPACK_ENABLE_DOWNLOAD_PROMPT
  ```
  The build uses upstream's normal GitHub API path. An optional `$env:GITHUB_TOKEN` avoids the 60/h limit. If the build fails on Windows, record it (F1, F10) and retry in the container (Task 3 Step 2, "Linux-only fallback (Docker or WSL)") before judging the base path.
- [ ] Type check with upstream's own script (`typecheck`, `tsc -p .`; `vite build` does not type-check, and edit list B can leave unused locals behind):
  ```powershell
  Set-Location "$spike\src"
  corepack pnpm@12.14.0 -C web run typecheck 2>&1 | Tee-Object "$spike\tsc.log"
  ```
  Expected: exit 0. An error in a file the patches touch comes from edit list A or B: fix that edit and rerun. Errors only in files the patches do not touch are upstream's; record them in F1 and go on.
- [ ] Find the page root (F2):
  ```powershell
  Get-ChildItem "$spike\src\web\.output" -Recurse -Filter vm-sw.js | ForEach-Object FullName
  ```
  The page root is the directory holding `vm-sw.js`. Record whether `index.html` is there.
- [ ] Copy the page:
  ```powershell
  $sw = Get-ChildItem "$spike\src\web\.output" -Recurse -Filter vm-sw.js | Select-Object -First 1
  if (-not $sw) { throw 'page root not found: no vm-sw.js under web\.output' }
  $root = $sw.DirectoryName
  robocopy $root "$spike\site\unkernel" /E /XF *.br *.gz *.zst *.map reset.html profile.html smp-probe.html og.png llms.txt /NFL /NDL /NJH /NJS /NP
  if ($LASTEXITCODE -ge 8) { throw "robocopy $LASTEXITCODE" }
  ```
  Only if `index.html` was missing, render it once from the built server and record that in F2:
  ```powershell
  $env:HOST='127.0.0.1'; $env:PORT='8790'
  $srv = Start-Process node -ArgumentList "$spike\src\web\.output\server\index.mjs" -WorkingDirectory "$spike\src\web" -PassThru -WindowStyle Hidden
  Start-Sleep 3; curl.exe -fsS http://127.0.0.1:8790/unkernel/ -o "$spike\site\unkernel\index.html"; Stop-Process -Id $srv.Id
  Remove-Item Env:HOST, Env:PORT
  ```

#### 1.4 Tools

- [ ] Write `C:\disposable\unkernel-spike\tools\fetch-release.ps1`:
  ```powershell
  # Downloads the pinned unkernel release files and checks size and SHA-256 (page.json unchecked here; Task 2 pins it).
  param([string]$Dest = 'C:\disposable\unkernel-spike\site\unkernel\release\v0.3.0-261130-3ef745b')
  $ErrorActionPreference = 'Stop'
  $tag = 'v0.3.0-261130-3ef745b'
  $files = @(
    @{ n = 'unkernel-up.wasm.gz'; s = 3906743; h = '3661cb394c788052985eb3c0b0798634a3aab89ff113734cfacbd61be8839852' },
    @{ n = 'unkernel-smp.wasm.gz'; s = 4162671; h = '527a787e45dc19ac2cbb3ba2eb6eabdc4d4b866d87973d3f7bfe9d2162fa343e' },
    @{ n = 'kwvk-naga.wasm.gz'; s = 465794; h = '6a7b99db948d0fbecdf125df787ae4a8c3e81171d595feaad6bcb1e5a5b570ca' },
    @{ n = 'virgl.mjs'; s = 112812; h = 'ab244c6bbd34b22a36a3042b01acb92412d109ef7f6ca61c41abc1b2d8276115' },
    @{ n = 'virgl.wasm'; s = 490165; h = '8d0fa5ff9ac7c9360f82fd3d88b530e2d9510076d0d6fef0a7ff2cb344d35979' },
    @{ n = 'alpine.erofs'; s = 4046848; h = 'b7f5c84d35dbcb999a8b59e57928fc3411e5f153d7cbf8422dd8efee60da15af' },
    @{ n = 'debian.erofs'; s = 77791232; h = '3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450' },
    @{ n = 'page.json'; s = 0; h = '' }
  )
  New-Item -ItemType Directory -Force -Path $Dest | Out-Null
  foreach ($f in $files) {
    $out = Join-Path $Dest $f.n
    curl.exe -fsSL --retry 3 -o $out "https://github.com/pithings/unkernel/releases/download/$tag/$($f.n)"
    if ($LASTEXITCODE -ne 0) { throw "download $($f.n) failed" }
    if ($f.h) {
      $len = (Get-Item $out).Length
      $hash = (Get-FileHash -Algorithm SHA256 $out).Hash.ToLower()
      if ($len -ne $f.s -or $hash -ne $f.h) { throw "$($f.n): $len bytes, $hash" }
    }
    "$($f.n) ok"
  }
  ```
- [ ] Write `C:\disposable\unkernel-spike\tools\serve.mjs`:
  ```js
  // Spike server: serves <site>/unkernel/ under /unkernel/ with the headers of design §4.3, Range on every file, a
  // desktop stand-in at /host.html, and logs every request and CSP report to <log>.
  // Usage: node serve.mjs <site dir> <log file>
  import { createServer } from "node:http";
  import { appendFileSync, createReadStream } from "node:fs";
  import { readFile, stat } from "node:fs/promises";
  import { createHash } from "node:crypto";
  import path from "node:path";

  const SITE = path.resolve(process.argv[2] ?? "site");
  const LOG = path.resolve(process.argv[3] ?? "requests.log");
  const PAGE = path.join(SITE, "unkernel");
  const PORT = 8765;
  const ALLOW = "display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth";
  const TYPES = {
  	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  	".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  	".wasm": "application/wasm", ".gz": "application/gzip", ".erofs": "application/octet-stream", ".png": "image/png",
  	".svg": "image/svg+xml", ".woff2": "font/woff2", ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  };
  const log = (line) => appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
  const hash = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

  // Same rules as internal/unkernel InlineScriptSources: inline scripts, then inline event handlers with 'unsafe-hashes'.
  function scriptSources(html) {
  	const text = html.replace(/\r\n?/g, "\n");
  	const out = [];
  	const add = (s) => { if (!out.includes(s)) out.push(s); };
  	const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  	for (const m of text.matchAll(scripts)) if (!/\ssrc\s*=/i.test(m[1])) add(hash(m[2]));
  	const handlers = [...text.replace(scripts, "").matchAll(/\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)];
  	if (handlers.length) {
  		add("'unsafe-hashes'");
  		for (const m of handlers) add(hash((m[1] ?? m[2]).replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")));
  	}
  	return out;
  }
  let policy = null;
  async function csp() {
  	policy ??= [
  		"default-src 'self'", `script-src 'self' 'wasm-unsafe-eval' ${scriptSources(await readFile(path.join(PAGE, "index.html"), "utf8")).join(" ")}`.trim(),
  		"worker-src 'self' blob:", "connect-src 'self'", "img-src 'self' data: blob:", "media-src 'self' data: blob:",
  		"style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "frame-src 'self'", "frame-ancestors 'self'",
  		"object-src 'none'", "base-uri 'self'", "form-action 'self'", "report-uri /unkernel/csp-report",
  	].join("; ");
  	return policy;
  }
  const HOST_HTML = `<!doctype html><meta charset="utf-8"><title>AuraGo desktop stand-in</title>
  <style>html,body{margin:0;height:100%;background:#222}iframe{border:0;width:1180px;height:760px}</style>
  <iframe src="/unkernel/?worker=1&net=0&distro=alpine&askleave=0" allow="${ALLOW}"></iframe>`;

  createServer(async (req, res) => {
  	const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  	let p;
  	try { p = decodeURIComponent(url.pathname); } catch { p = url.pathname; }
  	log(`${req.method} ${url.pathname}${url.search} range=${req.headers.range ?? "-"} dest=${req.headers["sec-fetch-dest"] ?? "-"}`);
  	if (p.startsWith("/spike-mark/")) { log(`MARK ${p.slice(12)}`); res.writeHead(204); return res.end(); }
  	if (p === "/host.html") { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }); return res.end(HOST_HTML); }
  	if (p === "/unkernel/csp-report" && req.method === "POST") {
  		let body = "";
  		req.on("data", (c) => { body += c; });
  		req.on("end", () => { log(`CSP-VIOLATION ${body}`); res.writeHead(204); res.end(); });
  		return;
  	}
  	if (!p.startsWith("/unkernel/")) { log(`OUTSIDE ${url.pathname}`); res.writeHead(404, { "content-type": "text/plain" }); return res.end("outside /unkernel/\n"); }
  	const headers = {
  		"content-security-policy": await csp(), "cross-origin-opener-policy": "same-origin",
  		"cross-origin-embedder-policy": "require-corp", "cross-origin-resource-policy": "same-origin",
  		"x-frame-options": "SAMEORIGIN", "x-content-type-options": "nosniff",
  	};
  	const rel = p.slice("/unkernel/".length) || "index.html";
  	if (rel === "vm" || rel.startsWith("vm/")) {
  		log(`VM-FALLBACK ${url.pathname}`);
  		res.writeHead(503, { ...headers, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  		return res.end("<!doctype html><title>preview</title><p>server fallback: the service worker did not answer</p>");
  	}
  	const file = path.join(PAGE, ...rel.split("/"));
  	if (!file.startsWith(PAGE + path.sep)) { res.writeHead(404); return res.end(); }
  	const info = await stat(file).catch(() => null);
  	if (!info || !info.isFile()) { log(`MISSING ${url.pathname}`); res.writeHead(404, { ...headers, "content-type": "text/plain" }); return res.end("not found\n"); }
  	const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
  	const type = TYPES[path.extname(file).toLowerCase()] ?? (path.basename(file).startsWith("LICENSE") ? "text/plain; charset=utf-8" : "application/octet-stream");
  	const cache = rel.startsWith("release/") || rel.startsWith("assets/") ? "private, max-age=31536000, immutable" : "private, no-cache";
  	Object.assign(headers, { "content-type": type, "cache-control": cache, etag, "accept-ranges": "bytes" });
  	if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers); return res.end(); }
  	const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  	if (m && (m[1] || m[2])) {
  		const start = m[1] ? Number(m[1]) : Math.max(0, info.size - Number(m[2]));
  		const end = m[1] && m[2] ? Math.min(Number(m[2]), info.size - 1) : info.size - 1;
  		if (start >= info.size || start > end) { res.writeHead(416, { ...headers, "content-range": `bytes */${info.size}` }); return res.end(); }
  		res.writeHead(206, { ...headers, "content-range": `bytes ${start}-${end}/${info.size}`, "content-length": end - start + 1 });
  		if (req.method === "HEAD") return res.end();
  		return createReadStream(file, { start, end }).pipe(res);
  	}
  	res.writeHead(200, { ...headers, "content-length": info.size });
  	if (req.method === "HEAD") return res.end();
  	createReadStream(file).pipe(res);
  }).listen(PORT, "127.0.0.1", () => log(`listening on http://127.0.0.1:${PORT}/ for ${SITE}`));
  ```
- [ ] Write `C:\disposable\unkernel-spike\tools\probe\main.go`:
  ```go
  // Spike probe for unkernel under /unkernel/: boots the page top level in a tab and in a same-origin iframe
  // (host.html) and prints what the page reports. serve.mjs must listen on 127.0.0.1:8765.
  // Usage: go run . <profile dir> [debian]
  package main

  import (
  	"fmt"
  	"net/http"
  	"os"
  	"path/filepath"
  	"time"

  	"github.com/go-rod/rod"
  	"github.com/go-rod/rod/lib/launcher"
  )

  const base = "http://127.0.0.1:8765"

  const promptJS = `()=>{const w=%s;if(!w||!w.KW)return false;const s=typeof w.KW.screenText==='function'?w.KW.screenText():'';return /⇒\s*$/m.test(s)&&w.document.getElementById('app')?.dataset.state==='running'}`

  const swJS = `()=>{const w=%s;return w.navigator.serviceWorker.getRegistrations().then(rs=>rs.some(r=>new URL(r.scope).pathname==='/unkernel/vm/'))}`

  const factsJS = `async()=>{const w=%s;const c=w.KW.config;const rs=await w.navigator.serviceWorker.getRegistrations();return JSON.stringify({isolated:w.crossOriginIsolated,worker:c.worker,cpus:c.cpus,net:c.net,guest:c.distro?c.distro.name:'none',datastore:c.datastore,sw:rs.map(r=>new URL(r.scope).pathname),fatal:w.KW.errors.filter(e=>e.fatal).map(e=>e.kind+': '+e.message),foreign:w.performance.getEntriesByType('resource').map(e=>e.name).filter(n=>!n.startsWith(location.origin+'/'))})}`

  const previewJS = `async()=>{const w=%s;w.KW.preview.open(8000);for(let i=0;i<150;i++){const f=w.document.querySelector('iframe[data-kw-preview]');const d=f&&f.contentDocument;const t=d&&d.body?d.body.innerText.trim():'';if(t)return t.slice(0,300);await new Promise(r=>setTimeout(r,200));}return 'no preview text after 30 s'}`

  func mark(label string) {
  	if res, err := http.Get(base + "/spike-mark/" + label); err == nil {
  		res.Body.Close()
  	}
  }

  func probe(p *rod.Page, mode, win string) {
  	p = p.Timeout(4 * time.Minute)
  	start := time.Now()
  	p.MustWait(fmt.Sprintf(promptJS, win))
  	boot := time.Since(start)
  	p.MustWait(fmt.Sprintf(swJS, win))
  	fmt.Printf("%s bootMs=%d facts=%s\n", mode, boot.Milliseconds(), p.MustEval(fmt.Sprintf(factsJS, win)).Str())
  	fmt.Printf("%s preview=%q\n", mode, p.MustEval(fmt.Sprintf(previewJS, win)).Str())
  }

  func main() {
  	if len(os.Args) < 2 {
  		fmt.Fprintln(os.Stderr, "usage: go run . <profile dir> [debian]")
  		os.Exit(2)
  	}
  	bin := os.Getenv("CHROME_BIN")
  	if bin == "" {
  		bin = `C:\Program Files\Google\Chrome\Application\chrome.exe`
  	}
  	u := launcher.New().Bin(bin).Headless(true).Leakless(false).NoSandbox(true).UserDataDir(os.Args[1]).
  		// Nothing but 127.0.0.1 resolves: a request to another host fails instead of leaving the machine.
  		Set("host-resolver-rules", "MAP * ~NOTFOUND , EXCLUDE 127.0.0.1").
  		MustLaunch()
  	browser := rod.New().ControlURL(u).MustConnect()
  	defer browser.MustClose()
  	fmt.Println("CHROME", browser.MustVersion().Product)

  	if len(os.Args) > 2 && os.Args[2] == "debian" {
  		mark("DEBIAN")
  		tab := browser.MustPage(base + "/unkernel/?distro=debian&net=0&askleave=0").Timeout(5 * time.Minute)
  		start := time.Now()
  		tab.MustWait(`()=>document.getElementById('app')?.dataset.state==='running'`)
  		time.Sleep(20 * time.Second) // let the Debian desktop draw
  		tab.MustSetViewport(1280, 800, 1, false)
  		shot := filepath.Join(filepath.Dir(os.Args[1]), "debian-tab.png")
  		tab.MustScreenshot(shot)
  		fmt.Printf("DEBIAN runningMs=%d facts=%s screenshot=%s\n", time.Since(start).Milliseconds(), tab.MustEval(fmt.Sprintf(factsJS, "window")).Str(), shot)
  		return
  	}

  	mark("TAB")
  	tab := browser.MustPage(base + "/unkernel/?distro=alpine&net=0&askleave=0&autohide=0")
  	probe(tab, "TAB", "window")
  	tab.MustClose()

  	mark("FRAME")
  	host := browser.MustPage(base + "/host.html")
  	host.MustWait(`()=>!!document.querySelector('iframe')`)
  	probe(host, "FRAME", "document.querySelector('iframe').contentWindow")
  	host.MustClose()
  	mark("END")
  }
  ```
- [ ] Probe module:
  ```powershell
  Set-Location C:\disposable\unkernel-spike\tools\probe
  go mod init ukprobe
  go get github.com/go-rod/rod@v0.116.2
  go mod tidy
  ```

#### 1.5 Run

- [ ] Run everything:
  ```powershell
  pwsh -File C:\disposable\unkernel-spike\tools\fetch-release.ps1
  $serve = Start-Process node -ArgumentList 'C:\disposable\unkernel-spike\tools\serve.mjs','C:\disposable\unkernel-spike\site','C:\disposable\unkernel-spike\requests.log' -PassThru -WindowStyle Hidden
  Set-Location C:\disposable\unkernel-spike\tools\probe
  go run . C:\disposable\unkernel-spike\profile
  go run . C:\disposable\unkernel-spike\profile-debian debian
  Stop-Process -Id $serve.Id
  ```
- [ ] Evaluate:
  ```powershell
  Select-String -Path C:\disposable\unkernel-spike\requests.log -Pattern 'CSP-VIOLATION|OUTSIDE|VM-FALLBACK|MISSING'
  Select-String -Path C:\disposable\unkernel-spike\requests.log -Pattern 'MARK |GET /unkernel/release/' | ForEach-Object Line
  Get-ChildItem C:\disposable\unkernel-spike\site\unkernel -Recurse -File -Include *.html,*.js,*.mjs,*.webmanifest | Where-Object { $_.FullName -notmatch '\\release\\' } | Select-String -Pattern '["''`]/(vm-sw\.js|vm-ws\.js|vm/|licenses\.md|manifest\.webmanifest|apple-touch-icon\.png|icon-[a-z0-9-]+\.png|llms\.txt|reset\.html)' | Select-Object Path, LineNumber
  Select-String -Path C:\disposable\unkernel-spike\site\unkernel\index.html -Pattern '\.\./assets/' | Select-Object LineNumber
  Select-String -Path C:\disposable\unkernel-spike\site\unkernel\assets\*.js -Pattern '/unkernel/release/v0\.3\.0-261130-3ef745b/' -List | Select-Object Path
  Get-ChildItem C:\disposable\unkernel-spike\site\unkernel -Recurse -File | Group-Object Extension | Select-Object Name, Count
  ```

**Pass criteria (all required):**
- **P1 build:** the build exits 0, and the bundle contains `/unkernel/release/v0.3.0-261130-3ef745b/`.
- **P2 tab:** `TAB` shows the prompt reached, `isolated:true`, `worker:true`, `sw` containing `/unkernel/vm/`, and a preview text containing `Nothing answered on the guest's port 8000`. Not the server fallback text.
- **P3 frame:** `FRAME` shows the prompt reached, `isolated:false`, `worker:true`, `sw` containing `/unkernel/vm/`, and the same preview text.
- **P4 log:** no `CSP-VIOLATION`, `OUTSIDE` or `VM-FALLBACK` lines. `MISSING` lines are recorded and explained.
- **P5 release files:**
  - tab: `unkernel-smp.wasm.gz` when `cpus>1` (else `unkernel-up.wasm.gz`), plus `alpine.erofs` (Range requests);
  - frame: `unkernel-up.wasm.gz` plus `alpine.erofs`.
- **P6 errors:** `fatal` is empty and `foreign` is empty in both modes.
- **P7 root paths:** the root-path grep prints nothing, and the built `index.html` has no `../assets/` reference left (Vite rewrites upstream `index.html:189` `href="../assets/logo.svg"` to a hashed file under `/unkernel/assets/`; if `../assets/` is still there, add that rewrite to A2).

**Findings to write in `C:\disposable\unkernel-spike\findings.txt`** (a working log, not a deliverable):
- **F1** Build: OS, duration, warnings, and how `KW_WISP` appears in the bundle.
- **F2** The page root path, and whether `index.html` was written by the build.
- **F3** Files and extensions of `site\unkernel` (the `Group-Object` output), and where `licenses.md` lives.
- **F4** Leftover root paths and the extra patch edits made (file, old → new) or inert snippets.
- **F5** The final CSP (directives changed, and why).
- **F6** Tab facts, boot time and preview text.
- **F7** Frame facts, boot time and preview text.
- **F8** Release files requested per mode (between the `MARK` lines), including Debian's.
- **F9** Chrome version (`CHROME …` line) and timings.
- **F10** Deviations (Windows build problems, flags needed, Debian screenshot outcome `debian-tab.png`).

**How later tasks use the findings**

| Finding | Used by |
| --- | --- |
| F2 | Task 2 `findPageRoot`/`renderedIndex` (the code covers both outcomes; F2 says which path runs). |
| F3 | Task 3 asset-root extensions and Task 5 `contentTypes`. For a new extension, add it to both; `TestEveryShippedExtensionHasAContentType` enforces that. |
| F4 | Extra hunks in the Task 2 patches, or entries in `ROOT_PATH_ALLOWED` with a reason. |
| F5 | Task 5 `policyDirectives` plus test expectations. |
| F6, F7 | Task 9 expected facts. |
| F8 | `documentation/unkernel.md`. |
| F9 | Task 9 timeouts: keep 5 min unless F9 shows a frame boot above 60 s; then raise to 10× the boot time. |
| F10 | Task 3 container fallback. |

- [ ] Report P1 to P7 and F1 to F10 to the controller. No commit (nothing in the repo changed).

### Task 2: Vendor tooling and patch set

**Batch:** Tasks 2 and 3 are sequential (they share pin.json); review R1 after Task 3.

**Files:**
- Create `scripts/unkernel/vendor.mjs`, `scripts/unkernel/pin.json`, `scripts/unkernel/patches/0001-base-path.patch`, `scripts/unkernel/patches/0002-no-external-reach.patch`.
- Modify `.gitattributes` (append after line 126).

- [ ] **Step 1: `.gitattributes`.** Append:
  ```gitattributes

  # Browser Linux (unkernel): the vendored page and release files are pinned by SHA-256 in scripts/unkernel/pin.json; never convert them.
  ui/unkernel/** -text -whitespace
  # The unkernel page patches must apply byte-exact to the pinned upstream source from Windows checkouts.
  scripts/unkernel/patches/*.patch text eol=lf whitespace=-blank-at-eol,-space-before-tab
  ```
- [ ] **Step 2: export the patches** from the spike clone (PowerShell). Add any F4 hunks to the matching commit first.
  ```powershell
  $src = 'C:\disposable\unkernel-spike\src'
  $out = 'C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel\scripts\unkernel\patches'
  New-Item -ItemType Directory -Force $out | Out-Null
  git -C $src -c core.autocrlf=false diff --no-color --no-ext-diff --no-textconv --no-renames --src-prefix=a/ --dst-prefix=b/ --output="$out\0001-base-path.patch" v0.3.0-261130-3ef745b HEAD~1
  git -C $src -c core.autocrlf=false diff --no-color --no-ext-diff --no-textconv --no-renames --src-prefix=a/ --dst-prefix=b/ --output="$out\0002-no-external-reach.patch" HEAD~1 HEAD
  git -C $src worktree add --detach C:\disposable\unkernel-patch-fresh v0.3.0-261130-3ef745b
  git -C C:\disposable\unkernel-patch-fresh -c core.autocrlf=false apply --check --whitespace=nowarn "$out\0001-base-path.patch"
  git -C C:\disposable\unkernel-patch-fresh -c core.autocrlf=false apply --whitespace=nowarn "$out\0001-base-path.patch"
  git -C C:\disposable\unkernel-patch-fresh -c core.autocrlf=false apply --check --whitespace=nowarn "$out\0002-no-external-reach.patch"
  ```
  Expected: no output, exit 0. Check the diff stat:
  - `0001` touches `web/vite.config.ts`, `web/index.html`, `web/public/manifest.webmanifest`, `web/public/vm-sw.js`, `web/public/vm-ws.js`, `web/src/sw.ts`, `web/src/preview.ts`, `web/src/components/About.tsx`, plus any F4 files;
  - `0002` touches `web/src/config.ts`, `web/src/desktop.ts`, `web/src/components/DesktopSettings.tsx`, `web/src/components/applets/Network.tsx`, `web/src/components/Settings.tsx`, `web/src/docs.ts`.
- [ ] **Step 3: write `scripts/unkernel/pin.json`.** `files` stays empty until Task 3.
  ```json
  {
    "upstream": "https://github.com/pithings/unkernel",
    "tag": "v0.3.0-261130-3ef745b",
    "commit": "3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56",
    "abi": 4,
    "base": "base-244d9d9a4fba2896",
    "linux": "7.3.4+",
    "pnpm": "12.14.0",
    "patches": [
      "0001-base-path.patch",
      "0002-no-external-reach.patch"
    ],
    "sources": {
      "linuxVersion": "7.3.4",
      "linuxCommit": "7595a62d45ee1a2297eafa5f2ef5d0a45142d84d",
      "busyboxApk": "busybox-static-1.37.0-r31.apk",
      "alpine": "3.24",
      "debian": "13 (trixie)",
      "virglrenderer": "1.3.0"
    },
    "release": [
      {
        "file": "unkernel-up.wasm.gz",
        "size": 3906743,
        "sha256": "3661cb394c788052985eb3c0b0798634a3aab89ff113734cfacbd61be8839852"
      },
      {
        "file": "unkernel-smp.wasm.gz",
        "size": 4162671,
        "sha256": "527a787e45dc19ac2cbb3ba2eb6eabdc4d4b866d87973d3f7bfe9d2162fa343e"
      },
      {
        "file": "kwvk-naga.wasm.gz",
        "size": 465794,
        "sha256": "6a7b99db948d0fbecdf125df787ae4a8c3e81171d595feaad6bcb1e5a5b570ca"
      },
      {
        "file": "virgl.mjs",
        "size": 112812,
        "sha256": "ab244c6bbd34b22a36a3042b01acb92412d109ef7f6ca61c41abc1b2d8276115"
      },
      {
        "file": "virgl.wasm",
        "size": 490165,
        "sha256": "8d0fa5ff9ac7c9360f82fd3d88b530e2d9510076d0d6fef0a7ff2cb344d35979"
      },
      {
        "file": "alpine.erofs",
        "size": 4046848,
        "sha256": "b7f5c84d35dbcb999a8b59e57928fc3411e5f153d7cbf8422dd8efee60da15af",
        "image": "alpine-3.24.4-1126495fedd7c694"
      },
      {
        "file": "debian.erofs",
        "size": 77791232,
        "sha256": "3287d779063081d036e1e616ef0b41c601736ad46ad778ad048644a26eaa7450",
        "image": "debian-13.7-d52108f96c62d403"
      }
    ],
    "files": {}
  }
  ```
- [ ] **Step 4: write `scripts/unkernel/vendor.mjs`.** It is complete as shown. `ROOT_PATH_ALLOWED` gets entries only from F4.
  ```js
  #!/usr/bin/env node
  // Vendors the unkernel page (https://github.com/pithings/unkernel) into ui/unkernel/.
  // Design: plans/2026-12-01-unkernel-design.md §4.1; plan: plans/2026-12-01-unkernel-stage1-hosting.md.
  //
  //   node scripts/unkernel/vendor.mjs [--work <dir>] [--keep]
  //       Build (Node 24, git, network): clone the pinned tag, apply patches/*.patch, build the page with Vite base
  //       /unkernel/ against a local stand-in for GitHub's release API, download the pinned release files, replace
  //       ui/unkernel/ and record every file's SHA-256 in pin.json.
  //   node scripts/unkernel/vendor.mjs --check
  //       Verify (Node 22+, git, no network): ui/unkernel/ matches pin.json, assetpack ships every file unchanged, and
  //       every patch still applies to the pinned source in the shipped source archive.
  //
  // The upstream checkout is data. Nothing from it runs except its pinned build (pnpm install --frozen-lockfile and
  // pnpm -C web build through corepack) and, only when the build writes no index.html, its built server once.
  import { spawn, spawnSync } from "node:child_process";
  import { createHash } from "node:crypto";
  import { createReadStream, existsSync } from "node:fs";
  import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
  import http from "node:http";
  import net from "node:net";
  import os from "node:os";
  import path from "node:path";
  import { fileURLToPath } from "node:url";
  import { gunzipSync } from "node:zlib";

  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const ROOT = path.resolve(HERE, "..", "..");
  const PIN_FILE = path.join(HERE, "pin.json");
  const PATCH_DIR = path.join(HERE, "patches");
  const OUT = path.join(ROOT, "ui", "unkernel");
  const ASSET_SPEC = path.join(ROOT, "assets", "web-assets.json");
  const API_REPO = "pithings/unkernel";
  const MIRROR = "/unkernel/release";
  const WISP = "/api/unkernel/wisp";
  // Page files AuraGo does not ship: reset.html clears every service worker, cache and storage of the origin (AuraGo's
  // too), profile.html and smp-probe.html are upstream's measuring pages, og.png is the social preview image, llms.txt
  // is upstream's agent index (it points at upstream's docs, not at AuraGo). ROOT_PATH_PATTERN still matches llms.txt.
  const SKIP_ROOT_FILES = new Set(["reset.html", "profile.html", "smp-probe.html", "og.png", "llms.txt"]);
  // Nitro's precompressed copies (compressPublicAssets) and source maps.
  const SKIP_EXTENSIONS = new Set([".br", ".gz", ".zst", ".map"]);
  // What cmd/assetpack rewrites from CR LF to LF.
  const TEXT_EXTENSIONS = new Set([".html", ".css", ".js", ".mjs", ".json", ".txt", ".md", ".svg", ".webmanifest"]);
  // Root-absolute paths of the upstream page; patches/0001-base-path.patch moves every one under /unkernel/.
  const ROOT_PATH_PATTERN = /["'`]\/(vm-sw\.js|vm-ws\.js|vm\/|licenses\.md|manifest\.webmanifest|apple-touch-icon\.png|icon-[a-z0-9-]+\.png|llms\.txt|reset\.html)/g;
  // Exact snippets of inert matches (spike finding F4), each with its reason in a comment. Empty: none is allowed.
  const ROOT_PATH_ALLOWED = [];
  const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

  const args = process.argv.slice(2);
  const flag = (name) => args.includes(name);
  const option = (name) => {
  	const i = args.indexOf(name);
  	return i >= 0 ? args[i + 1] : undefined;
  };
  const log = (msg) => console.log(`[unkernel] ${msg}`);
  class VendorError extends Error {}
  const fail = (msg) => {
  	throw new VendorError(msg);
  };
  const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const fileSha256 = (file) =>
  	new Promise((resolve, reject) => {
  		const h = createHash("sha256");
  		createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  	});
  const short = (pin) => pin.commit.slice(0, 12);
  const sourceArchiveName = (pin) => `unkernel-${short(pin)}-source.tar.gz`;
  const local = (dir, rel) => path.join(dir, ...rel.split("/"));

  function run(cmd, argv, opts = {}) {
  	const r = spawnSync(cmd, argv, {
  		cwd: opts.cwd ?? ROOT,
  		env: opts.env ?? process.env,
  		encoding: "utf8",
  		stdio: opts.capture ? ["ignore", "pipe", "pipe"] : "inherit",
  		maxBuffer: 64 << 20,
  	});
  	if (r.error) fail(`${cmd} ${argv.join(" ")}: ${r.error.message}`);
  	if (r.status !== 0 && !opts.allowFail) fail(`${cmd} ${argv.join(" ")} exited with ${r.status}${opts.capture ? `\n${r.stderr}` : ""}`);
  	return r;
  }
  const GIT_CONFIG = ["-c", "core.autocrlf=false", "-c", "core.longpaths=true", "-c", "advice.detachedHead=false"];
  const git = (argv, opts) => run("git", [...GIT_CONFIG, ...argv], opts);

  // Async on purpose: a synchronous child would block the stand-in server this process answers the build from.
  function runAsync(cmd, argv, opts) {
  	return new Promise((resolve, reject) => {
  		const child = spawn(cmd, argv, { cwd: opts.cwd, env: opts.env, stdio: "inherit" });
  		child.on("error", (e) => reject(new VendorError(`${cmd}: ${e.message}`)));
  		child.on("exit", (code, signal) =>
  			code === 0 ? resolve() : reject(new VendorError(`${argv.slice(1).join(" ")} exited with ${code ?? signal}`)),
  		);
  	});
  }

  // corepack's script next to this Node (corepack.cmd cannot be spawned without a shell on Windows).
  function corepackScript() {
  	const dir = path.dirname(process.execPath);
  	for (const candidate of [
  		path.join(dir, "node_modules", "corepack", "dist", "corepack.js"),
  		path.join(dir, "..", "lib", "node_modules", "corepack", "dist", "corepack.js"),
  	]) {
  		if (existsSync(candidate)) return candidate;
  	}
  	fail(`corepack not found next to ${process.execPath}: use Node 24 (it bundles corepack) or the container fallback`);
  }

  async function readPin() {
  	const pin = JSON.parse(await readFile(PIN_FILE, "utf8"));
  	for (const key of ["upstream", "tag", "commit", "abi", "base", "linux", "pnpm", "patches", "release", "sources"]) {
  		if (pin[key] === undefined) fail(`pin.json lacks ${key}`);
  	}
  	pin.files ??= {};
  	return pin;
  }

  async function writePin(pin) {
  	pin.files = Object.fromEntries(Object.entries(pin.files).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  	await writeFile(PIN_FILE, `${JSON.stringify(pin, null, 2)}\n`);
  }

  async function listFiles(dir, prefix = "") {
  	const out = [];
  	for (const entry of await readdir(prefix ? local(dir, prefix) : dir, { withFileTypes: true })) {
  		const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
  		if (entry.isDirectory()) out.push(...(await listFiles(dir, rel)));
  		else if (entry.isFile()) out.push(rel);
  		else fail(`${local(dir, rel)} is not a regular file`);
  	}
  	return out.sort();
  }

  // The rules of cmd/assetpack and webassets.ValidPath: a file assetpack would drop never reaches the browser.
  async function packProblems(files) {
  	const spec = JSON.parse(await readFile(ASSET_SPEC, "utf8"));
  	const root = spec.roots.find((r) => r.source === "ui/unkernel");
  	if (!root) return ["assets/web-assets.json has no root with source ui/unkernel: the page would not reach the web asset set"];
  	const problems = [];
  	for (const rel of files) {
  		const name = rel.split("/").pop();
  		const ext = path.extname(name).toLowerCase();
  		const license = name.toUpperCase().startsWith("LICENSE") || name.startsWith("THIRD_PARTY");
  		if (!license && !root.extensions.includes(ext)) {
  			problems.push(`${rel}: assetpack drops "${ext}" files; add the extension to the ui/unkernel root in assets/web-assets.json and to contentTypes in internal/unkernel/handler.go, or skip the file in vendor.mjs`);
  		}
  		if (rel.includes(".test.") || rel.includes(".spec.") || rel.endsWith(".map")) problems.push(`${rel}: assetpack drops test files and source maps`);
  		if (/[\\:]/.test(rel) || rel.split("/").some((part) => part.startsWith(".") || part !== part.replace(/[. ]+$/, "") || RESERVED_NAME.test(part.split(".")[0]))) {
  			problems.push(`${rel}: not a valid asset path (webassets.ValidPath)`);
  		}
  	}
  	return problems;
  }

  async function crlfProblems(dir, files) {
  	const problems = [];
  	for (const rel of files) {
  		if (!TEXT_EXTENSIONS.has(path.extname(rel).toLowerCase())) continue;
  		if ((await readFile(local(dir, rel))).includes("\r\n")) problems.push(`${rel}: CR LF line ends, which assetpack rewrites to LF; the shipped bytes would not match pin.json`);
  	}
  	return problems;
  }

  // A minimal tar reader: regular files of a git archive (ustar names, pax "path" records).
  function* tarEntries(buf) {
  	let off = 0;
  	let longName = null;
  	while (off + 512 <= buf.length) {
  		const header = buf.subarray(off, off + 512);
  		if (header.every((b) => b === 0)) break;
  		const field = (start, end) => header.subarray(start, end).toString("utf8").replace(/\0.*$/s, "");
  		const size = parseInt(field(124, 136).trim() || "0", 8);
  		const type = String.fromCharCode(header[156] || 48);
  		const prefix = field(345, 500);
  		const name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
  		const body = buf.subarray(off + 512, off + 512 + size);
  		off += 512 + Math.ceil(size / 512) * 512;
  		if (type === "x") {
  			const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"));
  			longName = m ? m[1] : null;
  			continue;
  		}
  		longName = null;
  		if (type === "0") yield { name, body };
  	}
  }

  // Every patch, in order, against the files it changes, taken from the shipped source archive of the pinned commit.
  async function patchProblems(pin) {
  	const archive = path.join(OUT, sourceArchiveName(pin));
  	if (!existsSync(archive)) return [`ui/unkernel/${sourceArchiveName(pin)} is missing: the patches cannot be checked`];
  	const wanted = new Set();
  	for (const name of pin.patches) {
  		const text = await readFile(path.join(PATCH_DIR, name), "utf8");
  		for (const m of text.matchAll(/^diff --git a\/(\S+) b\//gm)) wanted.add(m[1]);
  	}
  	const top = `unkernel-${short(pin)}/`;
  	const tmp = await mkdtemp(path.join(os.tmpdir(), "uk-check-"));
  	try {
  		let found = 0;
  		for (const { name, body } of tarEntries(gunzipSync(await readFile(archive)))) {
  			if (!name.startsWith(top) || !wanted.has(name.slice(top.length))) continue;
  			const file = local(tmp, name.slice(top.length));
  			await mkdir(path.dirname(file), { recursive: true });
  			await writeFile(file, body);
  			found++;
  		}
  		const problems = [];
  		if (found !== wanted.size) problems.push(`the source archive lacks ${wanted.size - found} of the files the patches change`);
  		git(["init", "-q"], { cwd: tmp, capture: true });
  		for (const name of pin.patches) {
  			const r = git(["apply", "--whitespace=nowarn", path.join(PATCH_DIR, name)], { cwd: tmp, capture: true, allowFail: true });
  			if (r.status !== 0) problems.push(`patches/${name} does not apply to ${short(pin)}:\n${r.stderr.trim()}`);
  		}
  		return problems;
  	} finally {
  		await rm(tmp, { recursive: true, force: true });
  	}
  }

  async function check() {
  	const pin = await readPin();
  	if (!Object.keys(pin.files).length) fail("pin.json lists no files: run node scripts/unkernel/vendor.mjs (the build) first");
  	if (!existsSync(OUT)) fail("ui/unkernel/ is missing: run node scripts/unkernel/vendor.mjs");
  	const files = await listFiles(OUT);
  	const present = new Set(files);
  	const problems = [];
  	for (const [rel, want] of Object.entries(pin.files)) {
  		if (!present.has(rel)) problems.push(`ui/unkernel/${rel} is missing`);
  		else if ((await fileSha256(local(OUT, rel))) !== want) problems.push(`ui/unkernel/${rel} differs from pin.json`);
  	}
  	for (const rel of files) if (!Object.hasOwn(pin.files, rel)) problems.push(`ui/unkernel/${rel} is not in pin.json`);
  	for (const f of pin.release) {
  		const rel = `release/${pin.tag}/${f.file}`;
  		if (pin.files[rel] !== f.sha256) problems.push(`${rel}: pin.json files and release disagree`);
  	}
  	problems.push(...(await packProblems(files)), ...(await crlfProblems(OUT, files)), ...(await patchProblems(pin)));
  	if (problems.length) fail(`check failed:\n- ${problems.join("\n- ")}`);
  	log(`check ok: ${files.length} files match pin.json; the patches apply to ${short(pin)}`);
  }

  const releaseURL = (pin, file) => `${pin.upstream}/releases/download/${encodeURIComponent(pin.tag)}/${file}`;

  async function download(url) {
  	let last;
  	for (let attempt = 1; attempt <= 3; attempt++) {
  		try {
  			const res = await fetch(url, { headers: { "user-agent": "aurago-vendor" }, redirect: "follow" });
  			if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  			return Buffer.from(await res.arrayBuffer());
  		} catch (e) {
  			last = e;
  			log(`download ${url} failed (attempt ${attempt}): ${e.message}`);
  		}
  	}
  	fail(`cannot download ${url}: ${last.message}`);
  }

  // The files page.json makes the page load, as "<file> <size> <sha256>": the kernels and the Vulkan translator
  // gzipped, the GL renderer and the distro images plain.
  function pageJsonFiles(page) {
  	const out = [];
  	for (const f of [page.kernel?.gz, page.kernelSmp?.gz, page.vk?.gz]) if (f) out.push(f);
  	for (const g of page.gl ?? []) out.push(g);
  	for (const d of page.distros ?? []) out.push(d);
  	return out.map((f) => `${f.file} ${f.size} ${f.sha256}`).sort();
  }

  function checkPageJson(bytes, pin) {
  	let page;
  	try {
  		page = JSON.parse(bytes.toString("utf8"));
  	} catch {
  		fail("page.json is not JSON");
  	}
  	for (const key of ["tag", "abi", "base", "linux"]) {
  		if (page[key] !== pin[key]) fail(`page.json ${key} is ${JSON.stringify(page[key])}, pin.json says ${JSON.stringify(pin[key])}`);
  	}
  	const want = pin.release.map((f) => `${f.file} ${f.size} ${f.sha256}`).sort();
  	const got = pageJsonFiles(page);
  	if (want.join("\n") !== got.join("\n")) fail(`page.json lists other files than pin.json:\n  page.json: ${got.join(", ")}\n  pin.json:  ${want.join(", ")}`);
  }

  // The build asks GitHub's API for the release and downloads page.json; it gets the verified bytes from here, so the
  // build needs no token, hits no rate limit, and cannot pick another release.
  function startGitHubStandIn(pin, pageJson) {
  	return new Promise((resolve, reject) => {
  		const server = http.createServer((req, res) => {
  			const url = new URL(req.url, "http://127.0.0.1");
  			const base = `http://127.0.0.1:${server.address().port}`;
  			if (url.pathname === `/repos/${API_REPO}/releases/tags/${pin.tag}` || url.pathname === `/repos/${API_REPO}/releases/tags/${encodeURIComponent(pin.tag)}`) {
  				res.writeHead(200, { "content-type": "application/json" });
  				res.end(JSON.stringify({ tag_name: pin.tag, published_at: "", assets: [{ name: "page.json", browser_download_url: `${base}/download/page.json`, digest: `sha256:${sha256(pageJson)}` }] }));
  				return;
  			}
  			if (url.pathname === "/download/page.json" || url.pathname === `/${API_REPO}/releases/download/${pin.tag}/page.json`) {
  				res.writeHead(200, { "content-type": "application/json" });
  				res.end(pageJson);
  				return;
  			}
  			log(`stand-in: unexpected ${req.method} ${url.pathname}`);
  			res.writeHead(404);
  			res.end();
  		});
  		server.on("error", reject);
  		server.listen(0, "127.0.0.1", () => resolve(server));
  	});
  }

  function buildEnv(pin, standIn) {
  	const env = {};
  	for (const [k, v] of Object.entries(process.env)) {
  		if (k.toUpperCase().startsWith("KW_") || ["GITHUB_TOKEN", "GH_TOKEN"].includes(k.toUpperCase())) continue;
  		env[k] = v;
  	}
  	const base = `http://127.0.0.1:${standIn.address().port}`;
  	return Object.assign(env, {
  		CI: "1",
  		COREPACK_ENABLE_DOWNLOAD_PROMPT: "0",
  		KW_KERNEL_RELEASE: pin.tag,
  		KW_LOCAL: "0",
  		KW_MIRROR: MIRROR,
  		KW_WISP: WISP,
  		KW_GITHUB_API: base,
  		KW_GITHUB: base,
  	});
  }

  // Spike finding F2: the directory that holds vm-sw.js is the page root.
  function findPageRoot(src) {
  	for (const candidate of [path.join(src, "web", ".output", "public", "unkernel"), path.join(src, "web", ".output", "public"), path.join(src, "web", "dist")]) {
  		if (existsSync(path.join(candidate, "vm-sw.js"))) return candidate;
  	}
  	fail("the build left no page root with vm-sw.js (looked in web/.output/public/unkernel, web/.output/public, web/dist)");
  }

  async function copyPage(from, to) {
  	await cp(from, to, {
  		recursive: true,
  		filter: (source) => {
  			const rel = path.relative(from, source);
  			if (!rel) return true;
  			const parts = rel.split(path.sep);
  			if (parts.some((p) => p.startsWith("."))) return false;
  			if (parts.length === 1 && SKIP_ROOT_FILES.has(parts[0])) return false;
  			return !SKIP_EXTENSIONS.has(path.extname(source).toLowerCase());
  		},
  	});
  }

  function freePort() {
  	return new Promise((resolve, reject) => {
  		const s = net.createServer();
  		s.on("error", reject);
  		s.listen(0, "127.0.0.1", () => {
  			const { port } = s.address();
  			s.close(() => resolve(port));
  		});
  	});
  }

  // Spike finding F2 fallback: when the build serves index.html from its server instead of writing it, start the
  // built server once and keep the page it renders.
  async function renderedIndex(src, env) {
  	const entry = path.join(src, "web", ".output", "server", "index.mjs");
  	if (!existsSync(entry)) fail("the build wrote no index.html and has no .output/server/index.mjs to render it");
  	const port = await freePort();
  	const child = spawn(process.execPath, [entry], { cwd: path.join(src, "web"), env: { ...env, HOST: "127.0.0.1", PORT: String(port), NITRO_HOST: "127.0.0.1", NITRO_PORT: String(port) }, stdio: "ignore" });
  	try {
  		const deadline = Date.now() + 30_000;
  		while (Date.now() < deadline) {
  			for (const p of ["/unkernel/", "/"]) {
  				try {
  					const res = await fetch(`http://127.0.0.1:${port}${p}`);
  					const text = await res.text();
  					if (res.ok && text.includes("/unkernel/assets/")) return text;
  				} catch {
  					// not up yet
  				}
  			}
  			await new Promise((r) => setTimeout(r, 500));
  		}
  		fail("the built server did not render the page within 30 s");
  	} finally {
  		child.kill();
  	}
  }

  async function basePathProblems(stage, files) {
  	const problems = [];
  	if (!(await readFile(path.join(stage, "index.html"), "utf8")).includes("/unkernel/assets/")) {
  		problems.push("index.html does not load its bundle from /unkernel/assets/: the Vite base did not apply");
  	}
  	for (const rel of files) {
  		if (rel.startsWith("release/") || ![".html", ".js", ".mjs", ".webmanifest"].includes(path.extname(rel).toLowerCase())) continue;
  		const text = await readFile(local(stage, rel), "utf8");
  		for (const m of text.matchAll(ROOT_PATH_PATTERN)) {
  			const snippet = text.slice(Math.max(0, m.index - 40), m.index + 60);
  			if (ROOT_PATH_ALLOWED.some((allowed) => snippet.includes(allowed))) continue;
  			problems.push(`${rel}: root path ${m[0].slice(1)} (...${snippet.replace(/\s+/g, " ")}...): move it under /unkernel/ in patches/0001-base-path.patch`);
  		}
  	}
  	return problems;
  }

  async function releaseReferenceProblems(stage, files, pin) {
  	const shipped = new Set(pin.release.map((f) => f.file));
  	const pattern = /\/unkernel\/release\/([^/"'`\s]+)\/([A-Za-z0-9._-]+)/g;
  	const problems = [];
  	let mirrorSeen = false;
  	for (const rel of files) {
  		if (rel.startsWith("release/") || ![".html", ".js", ".mjs"].includes(path.extname(rel).toLowerCase())) continue;
  		const text = await readFile(local(stage, rel), "utf8");
  		if (text.includes(MIRROR)) mirrorSeen = true;
  		for (const m of text.matchAll(pattern)) {
  			if (decodeURIComponent(m[1]) !== pin.tag) problems.push(`${rel}: loads release files of ${m[1]}, pin.json says ${pin.tag}`);
  			else if (!shipped.has(m[2]) && m[2] !== "page.json") problems.push(`${rel}: loads release file ${m[2]}, which pin.json does not ship`);
  		}
  	}
  	if (!mirrorSeen) problems.push(`no page file mentions ${MIRROR}: KW_MIRROR did not apply`);
  	return problems;
  }

  function sourcesMarkdown(pin) {
  	const image = (file) => pin.release.find((f) => f.file === file)?.image ?? "";
  	const rows = pin.release.map((f) => `| \`release/${pin.tag}/${f.file}\` | ${f.size} | \`${f.sha256}\` |`);
  	// One array element per line, joined with "\n": the output starts at column 0 whatever the indentation of this code.
  	const lines = [
  		"# Sources of the browser Linux (unkernel)",
  		"",
  		"AuraGo ships the unkernel page and its release files in this directory. `scripts/unkernel/vendor.mjs` in the AuraGo",
  		"repository builds them from the pinned upstream release; this file says where every part comes from.",
  		"",
  		"## The page and SDK (MIT)",
  		"",
  		`- Upstream: ${pin.upstream}, tag \`${pin.tag}\`, commit \`${pin.commit}\`.`,
  		`- AuraGo's changes, applied before the build: ${pin.patches.map((p) => `\`scripts/unkernel/patches/${p}\``).join(", ")}.`,
  		"- The npm packages bundled into the page, with their licence texts: `licenses.md` (written by the page build).",
  		"- Licences: `LICENSE-MIT` (page and SDK), `LICENSE` (the project, GPL-2.0-or-later); notices: `THIRD-PARTY.md`.",
  		"",
  		"## Release files",
  		"",
  		`From ${pin.upstream}/releases/tag/${pin.tag}, unchanged. \`release/${pin.tag}/page.json\` lists them as the page loads them.`,
  		"",
  		"| File | Bytes | SHA-256 |",
  		"| --- | --- | --- |",
  		...rows,
  		"",
  		"## Complete source",
  		"",
  		`\`${sourceArchiveName(pin)}\` is \`git archive\` of commit \`${pin.commit}\`: the kernel's \`arch/wasm\` and its Linux`,
  		"patches (`kernel/patches/linux`), the build scripts of the kernel, the base system, the GL renderer (`gl/`) and the",
  		"Vulkan translator (`vk/`), the recipes of the guest images (`guest/`), the SDK (`js/`) and the page (`web/`).",
  		"The upstream sources it builds on:",
  		"",
  		`- **Linux ${pin.sources.linuxVersion}** (GPL-2.0-only): https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git at commit \`${pin.sources.linuxCommit}\`, plus \`kernel/patches/linux\` from the archive.`,
  		`- **BusyBox** (GPL-2.0-only), Alpine package \`${pin.sources.busyboxApk}\` in the base system: https://busybox.net and Alpine's aports, branch ${pin.sources.alpine}-stable, \`main/busybox\` (https://gitlab.alpinelinux.org/alpine/aports).`,
  		`- **virglrenderer ${pin.sources.virglrenderer}** (MIT) with \`gl/patches/virglrenderer\` from the archive: https://gitlab.freedesktop.org/virgl/virglrenderer.`,
  		`- **Alpine Linux ${pin.sources.alpine}** image \`alpine.erofs\` (${image("alpine.erofs")}): packages under their own licences; sources in Alpine's aports, branch ${pin.sources.alpine}-stable.`,
  		`- **Debian ${pin.sources.debian}** image \`debian.erofs\` (${image("debian.erofs")}): packages under their own licences (\`/usr/share/doc/*/copyright\` in the guest); the installed versions are in \`/var/lib/dpkg/status\` in the guest, their sources at https://snapshot.debian.org and https://sources.debian.org.`,
  	];
  	return lines.join("\n") + "\n";
  }

  async function checkSources(src, pin) {
  	if (!(await readFile(path.join(src, "kernel", "build.sh"), "utf8")).includes(pin.sources.linuxCommit)) {
  		fail(`kernel/build.sh does not pin Linux ${pin.sources.linuxCommit}: update pin.json sources`);
  	}
  	if (!(await readFile(path.join(src, "guest", "base", "pins.sh"), "utf8")).includes(pin.sources.busyboxApk)) {
  		fail(`guest/base/pins.sh does not pin ${pin.sources.busyboxApk}: update pin.json sources`);
  	}
  }

  async function build() {
  	if (Number(process.versions.node.split(".")[0]) < 24) fail(`the build needs Node 24 or newer, this is ${process.version}`);
  	const pin = await readPin();
  	const workRoot = option("--work") ?? os.tmpdir();
  	await mkdir(workRoot, { recursive: true });
  	const work = await mkdtemp(path.join(workRoot, "uk-"));
  	let standIn = null;
  	try {
  		const src = path.join(work, "src");
  		const stage = path.join(work, "stage");
  		log(`clone ${pin.upstream} ${pin.tag} into ${src}`);
  		git(["clone", "--quiet", "--depth", "1", "--branch", pin.tag, `${pin.upstream}.git`, src]);
  		const head = git(["-C", src, "rev-parse", "HEAD"], { capture: true }).stdout.trim();
  		if (head !== pin.commit) fail(`tag ${pin.tag} is at ${head}, pin.json says ${pin.commit}`);
  		await checkSources(src, pin);
  		for (const name of pin.patches) {
  			const file = path.join(PATCH_DIR, name);
  			git(["-C", src, "apply", "--check", "--whitespace=nowarn", file]);
  			git(["-C", src, "apply", "--whitespace=nowarn", file]);
  			log(`applied ${name}`);
  		}
  		const pageJson = await download(releaseURL(pin, "page.json"));
  		checkPageJson(pageJson, pin);
  		const pinnedPage = pin.files[`release/${pin.tag}/page.json`];
  		if (pinnedPage && pinnedPage !== sha256(pageJson)) fail("page.json differs from the one pin.json recorded");
  		standIn = await startGitHubStandIn(pin, pageJson);
  		const env = buildEnv(pin, standIn);
  		const corepack = corepackScript();
  		await runAsync(process.execPath, [corepack, `pnpm@${pin.pnpm}`, "install", "--frozen-lockfile"], { cwd: src, env });
  		await runAsync(process.execPath, [corepack, `pnpm@${pin.pnpm}`, "-C", "web", "build"], { cwd: src, env });
  		standIn.close();
  		standIn = null;
  		const pageRoot = findPageRoot(src);
  		await copyPage(pageRoot, stage);
  		if (!existsSync(path.join(stage, "index.html"))) await writeFile(path.join(stage, "index.html"), await renderedIndex(src, env));
  		for (const required of ["vm-sw.js", "vm-ws.js", "licenses.md", "manifest.webmanifest"]) {
  			if (!existsSync(path.join(stage, required))) fail(`the build wrote no ${required} into the page root ${pageRoot}`);
  		}
  		const releaseDir = path.join(stage, "release", pin.tag);
  		await mkdir(releaseDir, { recursive: true });
  		for (const f of pin.release) {
  			const bytes = await download(releaseURL(pin, f.file));
  			if (bytes.length !== f.size || sha256(bytes) !== f.sha256) fail(`${f.file}: ${bytes.length} bytes, sha256 ${sha256(bytes)}; pin.json says ${f.size}, ${f.sha256}`);
  			await writeFile(path.join(releaseDir, f.file), bytes);
  			log(`release ${f.file} ok (${f.size} bytes)`);
  		}
  		await writeFile(path.join(releaseDir, "page.json"), pageJson);
  		for (const name of ["LICENSE", "LICENSE-MIT", "THIRD-PARTY.md"]) await cp(path.join(src, name), path.join(stage, name));
  		git(["-C", src, "archive", "--format=tar.gz", `--prefix=unkernel-${short(pin)}/`, "-o", path.join(stage, sourceArchiveName(pin)), pin.commit]);
  		await writeFile(path.join(stage, "SOURCES.md"), sourcesMarkdown(pin));
  		const files = await listFiles(stage);
  		const problems = [
  			...(await packProblems(files)),
  			...(await crlfProblems(stage, files)),
  			...(await basePathProblems(stage, files)),
  			...(await releaseReferenceProblems(stage, files, pin)),
  		];
  		if (problems.length) fail(`the built page is not ready to ship:\n- ${problems.join("\n- ")}`);
  		await rm(OUT, { recursive: true, force: true });
  		await cp(stage, OUT, { recursive: true });
  		pin.files = {};
  		for (const rel of files) pin.files[rel] = await fileSha256(local(OUT, rel));
  		await writePin(pin);
  		log(`wrote ui/unkernel/ (${files.length} files) and pin.json`);
  	} finally {
  		if (standIn) standIn.close();
  		if (flag("--keep")) log(`kept ${work}`);
  		else await rm(work, { recursive: true, force: true });
  	}
  }

  try {
  	if (flag("--check")) await check();
  	else await build();
  } catch (e) {
  	if (!(e instanceof VendorError)) throw e;
  	console.error(`[unkernel] ${e.message}`);
  	process.exitCode = 1;
  }
  ```
- [ ] **Step 5: syntax and the failing check** (PowerShell, worktree root):
  ```powershell
  node --check scripts/unkernel/vendor.mjs
  node scripts/unkernel/vendor.mjs --check
  ```
  Expected: the first prints nothing. The second FAILS with `[unkernel] pin.json lists no files: run node scripts/unkernel/vendor.mjs (the build) first` and exit code 1.
- [ ] **Step 6: line ends.** `git add -- .gitattributes scripts/unkernel` then `git ls-files --eol scripts/unkernel/patches`. Expected: `i/lf w/lf attr/text eol=lf` for both patches.
- [ ] **Step 7: commit.** Run detect-changes, then `git commit -m "feat(unkernel): vendor script, pin and page patch set" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 3: Vendored page, asset root, guards, CI

**Batch:** follows Task 2. Review R1 (reader-agent, one combined review of Tasks 2 and 3) covers:
- the vendor script;
- the patches;
- a skim of the built diff: new hosts, `eval`, `new Function`, root paths;
- `SOURCES.md`.

**Files:**
- Modify `assets/web-assets.json:9-10` (new root).
- Generate `ui/unkernel/**`; `scripts/unkernel/pin.json` gets `files`.
- Modify `ui/plugin_safe_classes_test.go:20`.
- Modify `.github/workflows/security-gates.yml` (after `:48`, after `:363`).

- [ ] **Step 1: asset root.** In `assets/web-assets.json`, after the `gamemaker/asset_packs` root (`:9`), add a comma at the end of line 9 and insert:
  ```json
      {"source": "ui/unkernel", "target": "ui/unkernel", "extensions": [".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".png", ".svg", ".woff2", ".wasm", ".gz", ".erofs", ".md", ".txt"]}
  ```
  Add any extension F3 showed, here and in Task 5's `contentTypes`.
- [ ] **Step 2: build.** PowerShell, worktree root, network:
  ```powershell
  node scripts/unkernel/vendor.mjs --work C:\disposable\ukw
  ```
  Expected tail:
  - `[unkernel] release debian.erofs ok (77791232 bytes)`;
  - `[unkernel] wrote ui/unkernel/ (<N> files) and pin.json`.
  A `the built page is not ready to ship` failure lists what to fix: extra patch hunks (export again per Task 2 Step 2), skip lists, or extensions.

  **Linux-only fallback (Docker or WSL)** if the Windows build fails (F1/F10). Use the `node:24-bookworm` container (the `bash -c` command below). If TLS fails in containers, export the root certificate that issues github.com's certificate on this machine (Chrome certificate viewer, Base-64) to `C:\disposable\unkernel\certs\host-root.pem`.
  ```powershell
  docker run --rm -v "C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel:/repo" -v "C:\disposable\unkernel\certs:/certs:ro" -w /repo node:24-bookworm bash -c "cat /etc/ssl/certs/ca-certificates.crt /certs/host-root.pem > /tmp/ca.pem; GIT_SSL_CAINFO=/tmp/ca.pem NODE_EXTRA_CA_CERTS=/certs/host-root.pem node scripts/unkernel/vendor.mjs --work /tmp/ukw"
  ```
  Linux-only fallback (WSL, `/mnt/c` path): if Docker Desktop is stopped, use WSL Ubuntu-24.04 with Node 24 (NodeSource), and run `node scripts/unkernel/vendor.mjs --work /tmp/ukw` in `/mnt/c/Users/Andi/Documents/repo/AuraGo/.worktrees/unkernel`.
- [ ] **Step 3: check passes.** `node scripts/unkernel/vendor.mjs --check`. Expected: `[unkernel] check ok: <N> files match pin.json; the patches apply to 3ef745b6d1bb`.
- [ ] **Step 4: skip the vendored page in the class-prefix guard** (third-party build output, not AuraGo's class namespace). Impact first: `node $gn impact "TestUIAvoidsCookieConsentClassPrefix" --direction upstream --repo C:\Users\Andi\Documents\repo\AuraGo`. Then change `ui/plugin_safe_classes_test.go:20`:
  ```go
  			if path == filepath.Join("js", "vendor") || path == "unkernel" || d.Name() == "testdata" || d.Name() == "node_modules" {
  ```
- [ ] **Step 5: guards.**
  ```powershell
  $env:GOTMPDIR='C:\tmp\go-build'
  go test ./ui -run '^(TestShippedWebAssetsLoadNothingExternal|TestUIAvoidsCookieConsentClassPrefix|TestStorymakerCatalogFitsTheAssetSet)$' -count=1 -v
  go test ./internal/server -run '^TestDashboardTemplatePartialsAreListedAndPacked$' -count=1
  ```
  Expected: three `--- PASS` lines and `ok`. If `TestShippedWebAssetsLoadNothingExternal` names a file under `unkernel/`:
  - an inert string: add the exact string to `externalAssetAllowed` (`ui/external_assets_test.go:21`) with a comment;
  - a real load: add a hunk to `0002-no-external-reach.patch` and rebuild.
- [ ] **Step 6: CI.**
  - In `.github/workflows/security-gates.yml` after line 48 (`run: node scripts/build-ui-bundles.js --check`) insert:
    ```yaml

          - name: Verify the vendored unkernel page
            run: node scripts/unkernel/vendor.mjs --check
    ```
  - After line 363 (`run: node scripts/build-storymaker-vendor.mjs --check`) insert:
    ```yaml
          - name: Verify the vendored unkernel page on Windows
            run: node scripts/unkernel/vendor.mjs --check
    ```
- [ ] **Step 7: stage and verify.** `-f` because the vendored set is fully pinned and some names could match `.gitignore` patterns:
  ```powershell
  git add -- assets/web-assets.json scripts/unkernel/pin.json ui/plugin_safe_classes_test.go .github/workflows/security-gates.yml
  git add -f -- ui/unkernel
  (git ls-files ui/unkernel | Measure-Object).Count
  ((Get-Content scripts/unkernel/pin.json -Raw | ConvertFrom-Json).files.PSObject.Properties | Measure-Object).Count
  ```
  Expected: both counts are equal.
- [ ] **Step 8: commit.** Run detect-changes, then `git commit -m "feat(unkernel): vendor the unkernel page and release v0.3.0-261130-3ef745b" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. About 95 MB; the push stays an open item.
- [ ] **Review R1** (reader-agent). Fixes, if any, go in a follow-up commit.

### Task 4: Config switch `unkernel.enabled`

**Batch A** (Tasks 4, 5, 6; maker sequential; test-agent runs the batch; review R2 = security-agent + reader-agent combined after Task 6).

**Files:**
- Create `internal/config/unkernel.go`, `internal/config/unkernel_test.go`.
- Modify `internal/config/config_types.go:2100`, `internal/config/config.go:591-594`, `config_template.yaml:544-547`.

- [ ] **Impact:** `Config` (CRITICAL hub: warn; the change is one additive field) and `load` (ambiguous name; the defaults function in `internal/config/config.go` around `:398`).
- [ ] **Failing test.** Write `internal/config/unkernel_test.go`:
  ```go
  package config

  import (
  	"bytes"
  	"os"
  	"path/filepath"
  	"testing"

  	"gopkg.in/yaml.v3"
  )

  func TestUnkernelDefaultsOn(t *testing.T) {
  	for name, content := range map[string]string{
  		"empty file":   "{}\n",
  		"null section": "unkernel:\n",
  	} {
  		if cfg := loadRetroGamesYAML(t, content); !cfg.Unkernel.Enabled {
  			t.Fatalf("%s: unkernel = %+v, want enabled", name, cfg.Unkernel)
  		}
  	}
  	if cfg := loadRetroGamesYAML(t, "unkernel:\n  enabled: false\n"); cfg.Unkernel.Enabled {
  		t.Fatal("explicit off ignored")
  	}
  }

  func TestUnkernelTemplateMatchesLoadDefaults(t *testing.T) {
  	data, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
  	if err != nil {
  		t.Fatalf("read config_template.yaml: %v", err)
  	}
  	var doc map[string]yaml.Node
  	if err := yaml.Unmarshal(data, &doc); err != nil {
  		t.Fatalf("parse template: %v", err)
  	}
  	node, ok := doc["unkernel"]
  	if !ok {
  		t.Fatal("config_template.yaml has no unkernel: block")
  	}
  	raw, err := yaml.Marshal(&node)
  	if err != nil {
  		t.Fatal(err)
  	}
  	var tpl UnkernelConfig
  	dec := yaml.NewDecoder(bytes.NewReader(raw))
  	dec.KnownFields(true)
  	if err := dec.Decode(&tpl); err != nil {
  		t.Fatalf("decode unkernel block: %v", err)
  	}
  	if loaded := loadRetroGamesYAML(t, "{}\n").Unkernel; tpl != loaded {
  		t.Fatalf("template = %+v, defaults = %+v", tpl, loaded)
  	}
  }
  ```
- [ ] **Run:** `$env:GOTMPDIR='C:\tmp\go-build'; go test ./internal/config -run '(?i)(UnkernelDefaultsOn|UnkernelTemplateMatchesLoadDefaults)' -count=1`. Expected FAIL: `cfg.Unkernel undefined` (build failure).
- [ ] **Implement.**
  - Create `internal/config/unkernel.go`:
    ```go
    package config

    // UnkernelConfig controls the browser Linux (unkernel): the Desktop app "Linux (unkernel)" and its page at /unkernel/
    // (internal/unkernel). The Linux runs in the user's browser; the server only serves the page and its files.
    type UnkernelConfig struct {
    	Enabled bool `yaml:"enabled" json:"enabled"`
    }
    ```
  - In `internal/config/config_types.go` after line 2100 (`RetroGames …`) insert:
    ```go
    	Unkernel          UnkernelConfig          `yaml:"unkernel" json:"unkernel"`
    ```
  - In `internal/config/config.go` after line 594 (`cfg.RetroGames.AgentAccess = true`) insert:
    ```go

    	// The browser Linux (unkernel) is on by default: the Desktop app and its page at /unkernel/.
    	cfg.Unkernel.Enabled = true
    ```
  - In `config_template.yaml` after line 547 insert:
    ```yaml
    # Browser Linux (unkernel): a real Linux (Alpine or Debian) that runs in the browser; AuraGo only serves the page.
    unkernel:
        enabled: true                  # the Desktop app Linux (unkernel) and its page at /unkernel/
    ```
  - Then `gofmt -l internal/config` (expected: no output).
- [ ] **Run again:** the same command. Expected: `ok  aurago/internal/config`. Also `go test ./cmd/config-merger -count=1` → `ok`.
- [ ] **Commit:** detect-changes, then `git add -- internal/config/unkernel.go internal/config/unkernel_test.go internal/config/config_types.go internal/config/config.go config_template.yaml`, then `git commit -m "feat(unkernel): config switch unkernel.enabled" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 5: Package `internal/unkernel`

**Batch A.**

**Files:** create `internal/unkernel/csp.go`, `internal/unkernel/handler.go`, `internal/unkernel/csp_test.go`, `internal/unkernel/handler_test.go`. The new package has no existing symbols to impact.

- [ ] **Failing tests.**
  - `internal/unkernel/csp_test.go`:
    ```go
    package unkernel

    import (
    	"bytes"
    	"crypto/sha256"
    	"encoding/base64"
    	"strings"
    	"testing"
    )

    func hashSource(script string) string {
    	sum := sha256.Sum256([]byte(script))
    	return "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
    }

    func TestInlineScriptSourcesFollowTheHTMLParser(t *testing.T) {
    	lf := []byte("<script>a()\nb()</script><script src=\"/x.js\"></script><script data-src=\"y\">c()</script>" +
    		"<button onclick=\"location.reload()\">R</button><a onmouseover='go(&quot;x&quot;)'>x</a>")
    	crlf := bytes.ReplaceAll(lf, []byte("\n"), []byte("\r\n"))
    	want := []string{hashSource("a()\nb()"), hashSource("c()"), "'unsafe-hashes'", hashSource("location.reload()"), hashSource(`go("x")`)}
    	for name, html := range map[string][]byte{"LF": lf, "CRLF": crlf} {
    		if got := InlineScriptSources(html); strings.Join(got, " ") != strings.Join(want, " ") {
    			t.Errorf("%s: sources = %v, want %v", name, got, want)
    		}
    	}
    	if got := InlineScriptSources([]byte("<p>no code</p>")); len(got) != 0 {
    		t.Errorf("plain markup: sources = %v", got)
    	}
    	if strings.Contains(Policy(nil), "sha256") || !strings.Contains(Policy(want[:1]), "script-src 'self' 'wasm-unsafe-eval' "+want[0]+";") {
    		t.Errorf("Policy = %q", Policy(want[:1]))
    	}
    }
    ```
  - `internal/unkernel/handler_test.go`:
    ```go
    package unkernel

    import (
    	"encoding/json"
    	"net/http"
    	"net/http/httptest"
    	"os"
    	"path/filepath"
    	"strings"
    	"testing"
    	"testing/fstest"
    	"time"
    )

    const testIndex = "<!doctype html>\n<html><head>\n<script>window.KW = { t0: Date.now() };</script>\n" +
    	"<script type=\"module\" crossorigin src=\"/unkernel/assets/index-abc.js\"></script>\n</head><body>\n" +
    	"<script>\n  document.documentElement.dataset.boot = \"1\";\n</script>\n" +
    	"<button type=\"button\" onclick=\"location.reload()\">Reload</button>\n</body></html>\n"

    var testModTime = time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)

    func testFiles() fstest.MapFS {
    	file := func(data string) *fstest.MapFile {
    		return &fstest.MapFile{Data: []byte(data), Mode: 0o644, ModTime: testModTime}
    	}
    	return fstest.MapFS{
    		"index.html":                    file(testIndex),
    		"assets/index-abc.js":           file("console.log('page')\n"),
    		"vm-sw.js":                      file("self.addEventListener('fetch', () => {})\n"),
    		"LICENSE":                       file("GPL-2.0\n"),
    		"release/v-test/kernel.wasm.gz": file("\x1f\x8b\x08\x00kernel"),
    		"release/v-test/alpine.erofs":   file("0123456789abcdef"),
    	}
    }

    // serve runs h with the headers the outer middlewares (securityHeadersMiddleware, the auth middleware) leave on every
    // response before the route handler runs.
    func serve(t *testing.T, h http.Handler, method, target string, headers map[string]string) *httptest.ResponseRecorder {
    	t.Helper()
    	req := httptest.NewRequest(method, target, nil)
    	for k, v := range headers {
    		req.Header.Set(k, v)
    	}
    	rec := httptest.NewRecorder()
    	rec.Header().Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
    	rec.Header().Set("Permissions-Policy", "serial=()")
    	rec.Header().Add("Permissions-Policy", "midi=()")
    	rec.Header().Set("X-Frame-Options", "DENY")
    	rec.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
    	rec.Header().Set("Pragma", "no-cache")
    	h.ServeHTTP(rec, req)
    	return rec
    }

    func directive(policy, name string) string {
    	for _, d := range strings.Split(policy, ";") {
    		if d = strings.TrimSpace(d); d == name || strings.HasPrefix(d, name+" ") {
    			return d
    		}
    	}
    	return ""
    }

    func TestPageCarriesIsolationHeadersAndItsOwnPolicy(t *testing.T) {
    	rec := serve(t, NewHandler(Options{Files: testFiles()}), http.MethodGet, "/unkernel/", nil)
    	if rec.Code != http.StatusOK || rec.Body.String() != testIndex {
    		t.Fatalf("GET /unkernel/ = %d %q", rec.Code, rec.Body.String())
    	}
    	hdr := rec.Header()
    	for name, want := range map[string]string{
    		"Cross-Origin-Opener-Policy":   "same-origin",
    		"Cross-Origin-Embedder-Policy": "require-corp",
    		"Cross-Origin-Resource-Policy": "same-origin",
    		"X-Frame-Options":              "SAMEORIGIN",
    		"X-Content-Type-Options":       "nosniff",
    		"Content-Type":                 "text/html; charset=utf-8",
    		"Cache-Control":                "private, no-cache",
    	} {
    		if got := hdr.Get(name); got != want {
    			t.Errorf("%s = %q, want %q", name, got, want)
    		}
    	}
    	if len(hdr.Values("Permissions-Policy")) != 0 || hdr.Get("Pragma") != "" || hdr.Get("ETag") == "" {
    		t.Errorf("headers = %v", hdr)
    	}
    	policy := hdr.Get("Content-Security-Policy")
    	wantScript := "script-src 'self' 'wasm-unsafe-eval' " + hashSource("window.KW = { t0: Date.now() };") + " " +
    		hashSource("\n  document.documentElement.dataset.boot = \"1\";\n") + " 'unsafe-hashes' " + hashSource("location.reload()")
    	if got := directive(policy, "script-src"); got != wantScript {
    		t.Errorf("script-src = %q, want %q", got, wantScript)
    	}
    	if directive(policy, "frame-ancestors") != "frame-ancestors 'self'" || directive(policy, "connect-src") != "connect-src 'self'" {
    		t.Errorf("policy = %q", policy)
    	}
    }

    func TestImagesAnswerRangesWithOneStrongETag(t *testing.T) {
    	h := NewHandler(Options{Files: testFiles()})
    	const image = "/unkernel/release/v-test/alpine.erofs"
    	full := serve(t, h, http.MethodGet, image, nil)
    	etag := full.Header().Get("ETag")
    	if full.Code != http.StatusOK || full.Body.String() != "0123456789abcdef" || etag == "" || strings.HasPrefix(etag, "W/") {
    		t.Fatalf("GET = %d %q etag %q", full.Code, full.Body.String(), etag)
    	}
    	part := serve(t, h, http.MethodGet, image, map[string]string{"Range": "bytes=4-7"})
    	if part.Code != http.StatusPartialContent || part.Body.String() != "4567" || part.Header().Get("Content-Range") != "bytes 4-7/16" || part.Header().Get("ETag") != etag {
    		t.Fatalf("Range = %d %q %q etag %q", part.Code, part.Body.String(), part.Header().Get("Content-Range"), part.Header().Get("ETag"))
    	}
    	for _, rec := range []*httptest.ResponseRecorder{full, part} {
    		hdr := rec.Header()
    		if hdr.Get("Content-Type") != "application/octet-stream" || hdr.Get("Cache-Control") != immutableCache || hdr.Get("Content-Encoding") != "" || hdr.Get("Accept-Ranges") != "bytes" {
    			t.Errorf("headers = %v", hdr)
    		}
    	}
    	if same := serve(t, h, http.MethodGet, image, map[string]string{"If-None-Match": etag}); same.Code != http.StatusNotModified || same.Header().Get("ETag") != etag {
    		t.Errorf("If-None-Match = %d etag %q", same.Code, same.Header().Get("ETag"))
    	}
    	if beyond := serve(t, h, http.MethodGet, image, map[string]string{"Range": "bytes=99-"}); beyond.Code != http.StatusRequestedRangeNotSatisfiable {
    		t.Errorf("Range past the end = %d", beyond.Code)
    	}
    }

    func TestGzippedKernelGoesOutAsItsBytes(t *testing.T) {
    	rec := serve(t, NewHandler(Options{Files: testFiles()}), http.MethodGet, "/unkernel/release/v-test/kernel.wasm.gz", map[string]string{"Accept-Encoding": "gzip"})
    	if rec.Code != http.StatusOK || rec.Body.String() != "\x1f\x8b\x08\x00kernel" {
    		t.Fatalf("GET = %d %q", rec.Code, rec.Body.String())
    	}
    	if rec.Header().Get("Content-Type") != "application/gzip" || rec.Header().Get("Content-Encoding") != "" || rec.Header().Get("Cache-Control") != immutableCache {
    		t.Errorf("headers = %v", rec.Header())
    	}
    }

    func TestSwitchMethodsAndPaths(t *testing.T) {
    	off := serve(t, NewHandler(Options{Files: testFiles(), Enabled: func() bool { return false }}), http.MethodGet, "/unkernel/", nil)
    	if off.Code != http.StatusForbidden || !strings.Contains(off.Body.String(), "unkernel.enabled") || off.Header().Get("Cross-Origin-Embedder-Policy") != "require-corp" {
    		t.Fatalf("switched off = %d %q", off.Code, off.Body.String())
    	}
    	h := NewHandler(Options{Files: testFiles()})
    	for _, tc := range []struct {
    		method, target string
    		code           int
    		contentType    string
    		body           string
    	}{
    		{http.MethodGet, "/unkernel/LICENSE", http.StatusOK, "text/plain; charset=utf-8", "GPL-2.0"},
    		{http.MethodGet, "/unkernel/vm-sw.js", http.StatusOK, "text/javascript; charset=utf-8", "addEventListener"},
    		{http.MethodGet, "/unkernel/vm/0a1b2c/8000/", http.StatusServiceUnavailable, "text/html; charset=utf-8", "service worker"},
    		{http.MethodGet, "/unkernel/missing.js", http.StatusNotFound, "", ""},
    		{http.MethodGet, "/unkernel/assets", http.StatusNotFound, "", ""},
    		{http.MethodGet, "/unkernel/assets/", http.StatusNotFound, "", ""},
    		{http.MethodGet, "/unkernel/../secret", http.StatusNotFound, "", ""},
    		{http.MethodPost, "/unkernel/", http.StatusMethodNotAllowed, "", ""},
    	} {
    		rec := serve(t, h, tc.method, tc.target, nil)
    		if rec.Code != tc.code || (tc.contentType != "" && rec.Header().Get("Content-Type") != tc.contentType) || !strings.Contains(rec.Body.String(), tc.body) {
    			t.Errorf("%s %s = %d %q %q", tc.method, tc.target, rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
    		}
    	}
    	if got := serve(t, h, http.MethodPost, "/unkernel/", nil).Header().Get("Allow"); got != "GET, HEAD" {
    		t.Errorf("Allow = %q", got)
    	}
    	head := serve(t, h, http.MethodHead, "/unkernel/release/v-test/alpine.erofs", nil)
    	if head.Code != http.StatusOK || head.Header().Get("Content-Length") != "16" || head.Body.Len() != 0 {
    		t.Errorf("HEAD = %d length %q body %d", head.Code, head.Header().Get("Content-Length"), head.Body.Len())
    	}
    }

    func TestMissingAssetSetAnswers503(t *testing.T) {
    	// Without Files the handler reads the installed web asset set, which a test binary never has.
    	rec := serve(t, NewHandler(Options{}), http.MethodGet, "/unkernel/", nil)
    	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), "web resources unavailable") {
    		t.Fatalf("GET without asset set = %d %q", rec.Code, rec.Body.String())
    	}
    	if rec.Header().Get("Cross-Origin-Embedder-Policy") != "require-corp" {
    		t.Error("the 503 lost the isolation headers")
    	}
    }

    func TestEveryShippedExtensionHasAContentType(t *testing.T) {
    	data, err := os.ReadFile(filepath.Join("..", "..", "assets", "web-assets.json"))
    	if err != nil {
    		t.Fatal(err)
    	}
    	var spec struct {
    		Roots []struct {
    			Source     string   `json:"source"`
    			Extensions []string `json:"extensions"`
    		} `json:"roots"`
    	}
    	if err := json.Unmarshal(data, &spec); err != nil {
    		t.Fatal(err)
    	}
    	for _, root := range spec.Roots {
    		if root.Source != "ui/unkernel" {
    			continue
    		}
    		for _, ext := range root.Extensions {
    			if _, ok := contentTypes[ext]; !ok {
    				t.Errorf("assets/web-assets.json ships %s files under ui/unkernel, but contentTypes has no type for them", ext)
    			}
    		}
    		return
    	}
    	t.Fatal("assets/web-assets.json has no ui/unkernel root")
    }
    ```
- [ ] **Run:** `go test ./internal/unkernel -count=1`. Expected FAIL: `undefined: NewHandler` (build failure).
- [ ] **Implement.**
  - `internal/unkernel/csp.go`:
    ```go
    package unkernel

    import (
    	"bytes"
    	"crypto/sha256"
    	"encoding/base64"
    	stdhtml "html"
    	"regexp"
    	"strings"
    )

    // policyDirectives is the page's own Content-Security-Policy: design §4.3, as measured by the Stage 1 spike (finding
    // F5 of plans/2026-12-01-unkernel-stage1-hosting.md). connect-src 'self' keeps every fetch of the page on AuraGo's
    // origin, including anything the patch set misses. data: in font-src and media-src covers assets Vite inlines.
    var policyDirectives = []string{
    	"default-src 'self'",
    	"script-src 'self' 'wasm-unsafe-eval'",
    	"worker-src 'self' blob:",
    	"connect-src 'self'",
    	"img-src 'self' data: blob:",
    	"media-src 'self' data: blob:",
    	"style-src 'self' 'unsafe-inline'",
    	"font-src 'self' data:",
    	"frame-src 'self'",
    	"frame-ancestors 'self'",
    	"object-src 'none'",
    	"base-uri 'self'",
    	"form-action 'self'",
    }

    // Policy returns the page policy with scriptSources (from InlineScriptSources) added to script-src.
    func Policy(scriptSources []string) string {
    	directives := append([]string(nil), policyDirectives...)
    	if len(scriptSources) > 0 {
    		for i, d := range directives {
    			if strings.HasPrefix(d, "script-src ") {
    				directives[i] = d + " " + strings.Join(scriptSources, " ")
    			}
    		}
    	}
    	return strings.Join(directives, "; ")
    }

    var (
    	inlineScriptPattern = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script\s*>`)
    	srcAttributePattern = regexp.MustCompile(`(?i)\ssrc\s*=`)
    	eventHandlerPattern = regexp.MustCompile(`(?i)\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')`)
    )

    // InlineScriptSources returns the script-src sources the inline code of html needs: a 'sha256-…' source per inline
    // <script> and, when the markup has inline event handlers (upstream index.html has onclick="location.reload()" on
    // its boot error card), 'unsafe-hashes' plus a source per handler. Browsers hash the text after the HTML parser
    // turned CR LF and lone CR into LF, and handler values after decoding character references, so this does the same.
    func InlineScriptSources(html []byte) []string {
    	text := bytes.ReplaceAll(html, []byte("\r\n"), []byte("\n"))
    	text = bytes.ReplaceAll(text, []byte("\r"), []byte("\n"))
    	var out []string
    	seen := map[string]bool{}
    	add := func(source string) {
    		if !seen[source] {
    			seen[source] = true
    			out = append(out, source)
    		}
    	}
    	for _, m := range inlineScriptPattern.FindAllSubmatch(text, -1) {
    		if !srcAttributePattern.Match(m[1]) {
    			add(sourceHash(m[2]))
    		}
    	}
    	var handlers []string
    	for _, m := range eventHandlerPattern.FindAllSubmatch(inlineScriptPattern.ReplaceAll(text, nil), -1) {
    		value := m[1]
    		if value == nil {
    			value = m[2]
    		}
    		handlers = append(handlers, sourceHash([]byte(stdhtml.UnescapeString(string(value)))))
    	}
    	if len(handlers) > 0 {
    		add("'unsafe-hashes'")
    		for _, h := range handlers {
    			add(h)
    		}
    	}
    	return out
    }

    func sourceHash(code []byte) string {
    	sum := sha256.Sum256(code)
    	return "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
    }
    ```
  - `internal/unkernel/handler.go`:
    ```go
    // Package unkernel serves the vendored unkernel page (ui/unkernel/, design plans/2026-12-01-unkernel-design.md) at
    // /unkernel/ with the headers the page needs: cross-origin isolation, its own CSP, byte ranges on the distro images
    // and immutable caching for the pinned release files. The Linux itself runs in the user's browser.
    package unkernel

    import (
    	"errors"
    	"fmt"
    	"io"
    	"io/fs"
    	"log/slog"
    	"net/http"
    	"path"
    	"strings"
    	"sync"

    	"aurago/internal/webassets"
    )

    // Prefix is the URL path the page lives under (scripts/unkernel/patches/0001-base-path.patch).
    const Prefix = "/unkernel/"

    const immutableCache = "private, max-age=31536000, immutable"

    // contentTypes is fixed: never the platform's MIME registry, never sniffed. Every extension of the ui/unkernel root in
    // assets/web-assets.json needs an entry (TestEveryShippedExtensionHasAContentType).
    var contentTypes = map[string]string{
    	".html":        "text/html; charset=utf-8",
    	".js":          "text/javascript; charset=utf-8",
    	".mjs":         "text/javascript; charset=utf-8",
    	".css":         "text/css; charset=utf-8",
    	".json":        "application/json",
    	".webmanifest": "application/manifest+json",
    	".wasm":        "application/wasm",
    	".gz":          "application/gzip",
    	".erofs":       "application/octet-stream",
    	".png":         "image/png",
    	".svg":         "image/svg+xml",
    	".woff2":       "font/woff2",
    	".md":          "text/plain; charset=utf-8",
    	".txt":         "text/plain; charset=utf-8",
    }

    // Options configure NewHandler. Zero values: the installed web asset set, always enabled, slog.Default().
    type Options struct {
    	Files   fs.FS
    	Enabled func() bool
    	Logger  *slog.Logger
    }

    type handler struct {
    	files   fs.FS
    	enabled func() bool
    	logger  *slog.Logger

    	policyMu sync.Mutex
    	policy   string
    }

    // NewHandler returns the /unkernel/ handler. Register it for Prefix.
    func NewHandler(opts Options) http.Handler {
    	h := &handler{files: opts.Files, enabled: opts.Enabled, logger: opts.Logger}
    	if h.files == nil {
    		h.files = webassets.Namespace("ui/unkernel")
    	}
    	if h.enabled == nil {
    		h.enabled = func() bool { return true }
    	}
    	if h.logger == nil {
    		h.logger = slog.Default()
    	}
    	return h
    }

    // currentPolicy hashes the served index.html once per process. Without it (no asset set yet) the plain policy
    // goes out uncached.
    func (h *handler) currentPolicy() string {
    	h.policyMu.Lock()
    	defer h.policyMu.Unlock()
    	if h.policy != "" {
    		return h.policy
    	}
    	data, err := fs.ReadFile(h.files, "index.html")
    	if err != nil {
    		return Policy(nil)
    	}
    	h.policy = Policy(InlineScriptSources(data))
    	return h.policy
    }

    func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
    	header := w.Header()
    	// The outer middlewares set the main UI's values before this handler runs; the page needs its own. Without a
    	// Permissions-Policy the desktop iframe's allow list delegates the features (serial=() would switch serial off).
    	header.Del("Permissions-Policy")
    	header.Del("Pragma")
    	header.Del("Content-Security-Policy-Report-Only")
    	header.Set("Content-Security-Policy", h.currentPolicy())
    	header.Set("Cross-Origin-Opener-Policy", "same-origin")
    	header.Set("Cross-Origin-Embedder-Policy", "require-corp")
    	header.Set("Cross-Origin-Resource-Policy", "same-origin")
    	header.Set("X-Frame-Options", "SAMEORIGIN")
    	header.Set("X-Content-Type-Options", "nosniff")
    	if r.Method != http.MethodGet && r.Method != http.MethodHead {
    		header.Set("Allow", "GET, HEAD")
    		writeText(w, http.StatusMethodNotAllowed, "method not allowed")
    		return
    	}
    	if !h.enabled() {
    		writeText(w, http.StatusForbidden, "The browser Linux (unkernel) is switched off: unkernel.enabled in the AuraGo configuration.")
    		return
    	}
    	name, ok := strings.CutPrefix(r.URL.Path, Prefix)
    	if !ok {
    		http.NotFound(w, r)
    		return
    	}
    	if name == "" {
    		name = "index.html"
    	}
    	if name == "vm" || strings.HasPrefix(name, "vm/") {
    		writePreviewFallback(w)
    		return
    	}
    	if !fs.ValidPath(name) {
    		http.NotFound(w, r)
    		return
    	}
    	h.serveFile(w, r, name)
    }

    func (h *handler) serveFile(w http.ResponseWriter, r *http.Request, name string) {
    	f, err := h.files.Open(name)
    	if err != nil {
    		h.writeOpenError(w, r, name, err)
    		return
    	}
    	defer f.Close()
    	info, err := f.Stat()
    	if err != nil {
    		h.writeOpenError(w, r, name, err)
    		return
    	}
    	if !info.Mode().IsRegular() {
    		http.NotFound(w, r)
    		return
    	}
    	content, ok := f.(io.ReadSeeker)
    	if !ok {
    		h.logger.Error("unkernel: page file cannot seek", "path", name)
    		writeText(w, http.StatusInternalServerError, "internal error")
    		return
    	}
    	header := w.Header()
    	header.Set("Content-Type", contentTypeFor(name))
    	if strings.HasPrefix(name, "release/") || strings.HasPrefix(name, "assets/") {
    		header.Set("Cache-Control", immutableCache)
    	} else {
    		header.Set("Cache-Control", "private, no-cache")
    	}
    	// One strong ETag for 200, 206 and 304: the page reads the .erofs images with Range requests.
    	header.Set("ETag", fmt.Sprintf(`"%x-%x"`, info.Size(), info.ModTime().UnixNano()))
    	http.ServeContent(w, r, name, info.ModTime(), content)
    }

    func contentTypeFor(name string) string {
    	base := path.Base(name)
    	if strings.HasPrefix(strings.ToUpper(base), "LICENSE") {
    		return "text/plain; charset=utf-8"
    	}
    	if ct, ok := contentTypes[strings.ToLower(path.Ext(base))]; ok {
    		return ct
    	}
    	return "application/octet-stream"
    }

    func (h *handler) writeOpenError(w http.ResponseWriter, r *http.Request, name string, err error) {
    	switch {
    	case errors.Is(err, webassets.ErrUnavailable):
    		writeText(w, http.StatusServiceUnavailable, webassets.ErrUnavailable.Error())
    	case errors.Is(err, fs.ErrNotExist), errors.Is(err, fs.ErrInvalid):
    		http.NotFound(w, r)
    	default:
    		h.logger.Warn("unkernel: cannot open page file", "path", name, "error", err)
    		http.NotFound(w, r)
    	}
    }

    func writeText(w http.ResponseWriter, status int, msg string) {
    	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
    	w.Header().Set("Cache-Control", "no-store")
    	w.WriteHeader(status)
    	_, _ = io.WriteString(w, msg+"\n")
    }

    const previewFallback = `<!doctype html>
    <html lang="en"><meta charset="utf-8"><title>Guest preview</title>
    <body style="font:15px/1.5 system-ui,sans-serif;margin:2rem;max-width:42rem">
    <h1 style="font-size:1.2rem">The guest preview needs the page's service worker</h1>
    <p>Guest previews under /unkernel/vm/ are answered by the unkernel page's service worker in the browser that runs the
    Linux. It is not active here: open <a href="/unkernel/">the Linux page</a>, start the Linux and open the preview from
    it. Service workers need HTTPS or localhost.</p>
    </body></html>
    `

    // writePreviewFallback answers /unkernel/vm/…: those requests belong to the page's service worker (scope
    // /unkernel/vm/); the server only sees them when that worker is not active.
    func writePreviewFallback(w http.ResponseWriter) {
    	w.Header().Set("Content-Type", "text/html; charset=utf-8")
    	w.Header().Set("Cache-Control", "no-store")
    	w.WriteHeader(http.StatusServiceUnavailable)
    	_, _ = io.WriteString(w, previewFallback)
    }
    ```
    If F5 changed directives, apply them to `policyDirectives` and to the two tests that pin `script-src`, `frame-ancestors` and `connect-src`.
- [ ] **Run again:** `gofmt -l internal/unkernel` (no output); `go vet ./internal/unkernel`; `go test ./internal/unkernel -count=1 -v`. Expected: 7 `--- PASS`, then `ok`.
- [ ] **Commit:** detect-changes, then `git add -- internal/unkernel/csp.go internal/unkernel/handler.go internal/unkernel/csp_test.go internal/unkernel/handler_test.go`, then `git commit -m "feat(unkernel): serve the page with isolation headers, own CSP and ranges" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 6: Server wiring

**Batch A.** Then review R2 (security-agent plus reader-agent, one combined review of Tasks 4 to 6). Focus:
- the header overrides (`Permissions-Policy` removal and the allow list);
- CSP strictness and `'unsafe-hashes'` scope;
- `X-Frame-Options SAMEORIGIN`;
- session auth;
- traversal (`fs.ValidPath` plus `os.Root`);
- Range/ETag;
- the gzip skip;
- the 403/503 paths;
- the documented same-origin guest preview risk.

**Files:**
- Create `internal/server/unkernel_routes.go`, `internal/server/unkernel_routes_test.go`.
- Modify `internal/server/server_routes_ui.go:703`, `internal/server/gzip_middleware.go:63-66`, `internal/server/gzip_middleware_test.go` (append), `internal/server/bluetooth_live.go:39-42`, `internal/audit/audit_manifests.go:197-198`.

- [ ] **Impact:** `registerUIRoutes`, `gzipRequestEligible`, `HasCapability`, `RouteContractManifest` (warn on HIGH/CRITICAL).
- [ ] **Failing tests.**
  - `internal/server/unkernel_routes_test.go`:
    ```go
    package server

    import (
    	"net/http"
    	"net/http/httptest"
    	"strings"
    	"testing"
    	"testing/fstest"
    	"time"

    	"aurago/internal/config"
    	"aurago/internal/unkernel"
    )

    func unkernelTestFiles() fstest.MapFS {
    	at := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
    	file := func(data string) *fstest.MapFile { return &fstest.MapFile{Data: []byte(data), Mode: 0o644, ModTime: at} }
    	return fstest.MapFS{
    		"index.html":                    file("<!doctype html><script>window.KW={}</script><div id=app></div>"),
    		"assets/index-abc.js":           file(strings.Repeat("console.log('unkernel page');\n", 40)),
    		"release/v-test/kernel.wasm.gz": file("\x1f\x8b\x08\x00kernel-bytes"),
    		"release/v-test/alpine.erofs":   file("0123456789"),
    	}
    }

    // newUnkernelTestServer wires the route as registerUnkernelRoutes does, inside the middlewares that touch its
    // headers: gzip, the security headers and, like the auth middleware for a signed-in request, no-store plus Pragma.
    func newUnkernelTestServer(t *testing.T, enabled bool) http.Handler {
    	t.Helper()
    	cfg := &config.Config{}
    	cfg.Unkernel.Enabled = enabled
    	s := &Server{Cfg: cfg}
    	mux := http.NewServeMux()
    	mux.Handle("/unkernel/", s.unkernelHandler(unkernelTestFiles()))
    	signedIn := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
    		w.Header().Set("Pragma", "no-cache")
    		mux.ServeHTTP(w, r)
    	})
    	return gzipMiddleware(securityHeadersMiddleware(signedIn, false, false))
    }

    func getUnkernel(h http.Handler, target string, headers map[string]string) *httptest.ResponseRecorder {
    	req := httptest.NewRequest(http.MethodGet, target, nil)
    	for k, v := range headers {
    		req.Header.Set(k, v)
    	}
    	rec := httptest.NewRecorder()
    	h.ServeHTTP(rec, req)
    	return rec
    }

    func TestUnkernelRouteKeepsItsHeadersThroughTheMiddleware(t *testing.T) {
    	if unkernel.Prefix != "/unkernel/" {
    		t.Fatalf("unkernel.Prefix = %q, but the route is registered at /unkernel/", unkernel.Prefix)
    	}
    	h := newUnkernelTestServer(t, true)
    	kernel := getUnkernel(h, "/unkernel/release/v-test/kernel.wasm.gz", map[string]string{"Accept-Encoding": "gzip"})
    	hdr := kernel.Header()
    	if kernel.Code != http.StatusOK || kernel.Body.String() != "\x1f\x8b\x08\x00kernel-bytes" || hdr.Get("Content-Encoding") != "" {
    		t.Fatalf("kernel = %d %q encoding %q", kernel.Code, kernel.Body.String(), hdr.Get("Content-Encoding"))
    	}
    	for name, want := range map[string]string{
    		"Cache-Control":                "private, max-age=31536000, immutable",
    		"Pragma":                       "",
    		"Permissions-Policy":           "",
    		"X-Frame-Options":              "SAMEORIGIN",
    		"Cross-Origin-Embedder-Policy": "require-corp",
    		"Cross-Origin-Opener-Policy":   "same-origin",
    		"Content-Type":                 "application/gzip",
    	} {
    		if got := hdr.Get(name); got != want {
    			t.Errorf("%s = %q, want %q", name, got, want)
    		}
    	}
    	if csp := hdr.Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'self'") || strings.Contains(csp, "frame-ancestors 'none'") || !strings.Contains(csp, "connect-src 'self';") {
    		t.Errorf("Content-Security-Policy = %q, want the page's own policy", csp)
    	}
    	image := getUnkernel(h, "/unkernel/release/v-test/alpine.erofs", map[string]string{"Range": "bytes=2-4", "Accept-Encoding": "gzip"})
    	if image.Code != http.StatusPartialContent || image.Body.String() != "234" || image.Header().Get("ETag") == "" {
    		t.Errorf("Range = %d %q etag %q", image.Code, image.Body.String(), image.Header().Get("ETag"))
    	}
    	page := getUnkernel(h, "/unkernel/", nil)
    	if page.Code != http.StatusOK || !strings.Contains(page.Header().Get("Content-Security-Policy"), "'sha256-") || page.Header().Get("Cache-Control") != "private, no-cache" {
    		t.Errorf("page = %d csp %q cache %q", page.Code, page.Header().Get("Content-Security-Policy"), page.Header().Get("Cache-Control"))
    	}
    }

    func TestUnkernelRouteAnswers403WhenSwitchedOff(t *testing.T) {
    	rec := getUnkernel(newUnkernelTestServer(t, false), "/unkernel/", nil)
    	if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "unkernel.enabled") {
    		t.Fatalf("switched off = %d %q", rec.Code, rec.Body.String())
    	}
    }

    func TestUnkernelDesktopCapabilityFollowsBothSwitches(t *testing.T) {
    	for _, tc := range []struct{ unkernel, desktop, want bool }{
    		{true, true, true}, {true, false, false}, {false, true, false}, {false, false, false},
    	} {
    		cfg := &config.Config{}
    		cfg.Unkernel.Enabled = tc.unkernel
    		cfg.VirtualDesktop.Enabled = tc.desktop
    		if got := (desktopCapabilities{s: &Server{Cfg: cfg}}).HasCapability("unkernel"); got != tc.want {
    			t.Errorf("unkernel=%v desktop=%v: capability %v, want %v", tc.unkernel, tc.desktop, got, tc.want)
    		}
    	}
    }
    ```
  - Append to `internal/server/gzip_middleware_test.go`:
    ```go

    func TestGzipMiddlewareSkipsUnkernelTree(t *testing.T) {
    	for _, p := range []string{
    		"/unkernel/release/v0.3.0-261130-3ef745b/alpine.erofs",
    		"/unkernel/release/v0.3.0-261130-3ef745b/unkernel-up.wasm.gz",
    		"/unkernel/release/v0.3.0-261130-3ef745b/virgl.mjs",
    	} {
    		r := httptest.NewRequest(http.MethodGet, p, nil)
    		r.Header.Set("Accept-Encoding", "gzip")
    		if gzipRequestEligible(r) {
    			t.Errorf("%s is eligible for gzip; /unkernel/ files must leave byte-exact", p)
    		}
    	}
    	r := httptest.NewRequest(http.MethodGet, "/unkernel/assets/index-abc.js", nil)
    	r.Header.Set("Accept-Encoding", "gzip")
    	if gzipRequestEligible(r) {
    		t.Error("the unkernel page bundle must not be compressed: the strong ETag covers the whole /unkernel/ tree")
    	}
    }
    ```
- [ ] **Run:** `$env:GOTMPDIR='C:\tmp\go-build'; go test ./internal/server -run '(?i)(Unkernel|GzipMiddlewareSkipsUnkernel)' -count=1`. Expected FAIL: `s.unkernelHandler undefined` (build failure).
- [ ] **Implement.**
  - `internal/server/unkernel_routes.go`:
    ```go
    package server

    import (
    	"io/fs"
    	"net/http"

    	"aurago/internal/unkernel"
    	"aurago/internal/webassets"
    )

    // unkernelFiles is the vendored unkernel page in the web asset set (assets/web-assets.json root ui/unkernel).
    var unkernelFiles fs.FS = webassets.Namespace("ui/unkernel")

    // registerUnkernelRoutes serves the browser Linux page at /unkernel/ (internal/unkernel). It is registered in
    // recovery mode too: without the asset set the handler answers 503 with the usual message. The session gate is the
    // generic auth middleware; /unkernel/ is in no bypass list.
    func (s *Server) registerUnkernelRoutes(mux *http.ServeMux) {
    	mux.Handle("/unkernel/", s.unkernelHandler(unkernelFiles))
    }

    func (s *Server) unkernelHandler(files fs.FS) http.Handler {
    	return unkernel.NewHandler(unkernel.Options{Files: files, Enabled: s.unkernelEnabled, Logger: s.Logger})
    }

    // unkernelEnabled reads unkernel.enabled from the current config snapshot, so a Config UI change applies at once.
    func (s *Server) unkernelEnabled() bool {
    	cfg := s.ConfigSnapshot()
    	return cfg != nil && cfg.Unkernel.Enabled
    }
    ```
  - `internal/server/server_routes_ui.go`: after line 703 (`s.registerAssetRecoveryRoutes(mux)`) insert `	s.registerUnkernelRoutes(mux)`.
  - `internal/server/gzip_middleware.go`: after the `/files/` block (`:63-66`) insert:
    ```go
    	if strings.HasPrefix(p, "/unkernel/") {
    		// The unkernel handler sets its own validators (internal/unkernel): every file under /unkernel/
    		// leaves byte-identical, so its strong ETag holds.
    		return false
    	}
    ```
    The whole `/unkernel/` tree skips gzip, not only the release files. Spec coverage records why.
  - `internal/server/bluetooth_live.go`: after the `homedash` case (line 42) insert:
    ```go
    	case "unkernel":
    		// The desktop app catalog shows Linux (unkernel) (manifest Requires ["unkernel"]) only with both switches on.
    		cfg := c.s.ConfigSnapshot()
    		return cfg != nil && cfg.Unkernel.Enabled && cfg.VirtualDesktop.Enabled
    ```
  - `internal/audit/audit_manifests.go`: after line 198 (`/files/desktop/`) insert:
    ```go
    		// Browser Linux page (internal/unkernel): the vendored unkernel page and its pinned release files, session only.
    		{Pattern: "/unkernel/", Methods: []string{"GET", "HEAD"}, Auth: "session", Category: "desktop"},
    ```
- [ ] **Run again:**
  ```powershell
  gofmt -l internal/server internal/audit
  go vet ./internal/server
  go test ./internal/server -run '(?i)(Unkernel|GzipMiddleware|RetroGamesCapability)' -count=1
  go test ./internal/audit -run '(?i)(RouteContractManifest|Manifest)' -count=1
  ```
  Expected: no gofmt output, then `ok` twice.
- [ ] **Commit:** detect-changes, then `git add -- internal/server/unkernel_routes.go internal/server/unkernel_routes_test.go internal/server/server_routes_ui.go internal/server/gzip_middleware.go internal/server/gzip_middleware_test.go internal/server/bluetooth_live.go internal/audit/audit_manifests.go`, then `git commit -m "feat(unkernel): /unkernel/ route, gzip skip and desktop capability" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
- [ ] **Review R2.** Fixes go in a follow-up commit.

### Task 7: Config UI and its translations

**Batch B** (Tasks 7 and 8; review R3 = reader-agent after Task 8).

**Files:**
- Modify `ui/cfg/virtual_desktop.js` (`:92` and before `:276`), `ui/lang/config/common/<16>.json` (after `config.retro_games.save_first`), `ui/lang/config/virtual_desktop/<16>.json` (after `config.retro_games.agent_access_help`).
- Create `ui/config_unkernel_test.go`.
- Scratch: `C:\disposable\unkernel\insert-locale-keys.mjs`, `C:\disposable\unkernel\config-keys.json`.

- [ ] **Impact:** `renderVirtualDesktopSection` (JS; the index may answer UNKNOWN, so confirm with Grep that only `ui/cfg/*.js` calls it).
- [ ] **Failing test.** `ui/config_unkernel_test.go`:
  ```go
  package ui

  import (
  	"encoding/json"
  	"os"
  	"path/filepath"
  	"strings"
  	"testing"
  	"unicode/utf8"
  )

  var unkernelLangs = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

  func unkernelConfigLang(t *testing.T, section, lang string) map[string]string {
  	t.Helper()
  	data, err := os.ReadFile(filepath.Join("lang", "config", section, lang+".json"))
  	if err != nil {
  		t.Fatal(err)
  	}
  	var m map[string]string
  	if err := json.Unmarshal(data, &m); err != nil {
  		t.Fatalf("%s/%s: %v", section, lang, err)
  	}
  	return m
  }

  func TestConfigUnkernelBlockIsWired(t *testing.T) {
  	data, err := os.ReadFile(filepath.Join("cfg", "virtual_desktop.js"))
  	if err != nil {
  		t.Fatal(err)
  	}
  	src := string(data)
  	for _, marker := range []string{"html += vdCfgUnkernel();", "function vdCfgUnkernel()", "const prefix = 'config.unkernel.';", "'unkernel.enabled'"} {
  		if !strings.Contains(src, marker) {
  			t.Errorf("virtual_desktop.js lacks %q", marker)
  		}
  	}
  }

  func TestConfigUnkernelTranslations(t *testing.T) {
  	keys := map[string][]string{
  		"common":          {"config.unkernel.title", "config.unkernel.help", "config.unkernel.enabled"},
  		"virtual_desktop": {"config.unkernel.enabled_help"},
  	}
  	for section, sectionKeys := range keys {
  		english := unkernelConfigLang(t, section, "en")
  		for _, lang := range unkernelLangs {
  			m := unkernelConfigLang(t, section, lang)
  			for _, key := range sectionKeys {
  				if v := strings.TrimSpace(m[key]); v == "" || strings.ContainsRune(v, utf8.RuneError) {
  					t.Errorf("%s/%s: %s missing or broken", section, lang, key)
  				}
  				if lang != "en" && key != "config.unkernel.title" && m[key] == english[key] {
  					t.Errorf("%s/%s: %s is untranslated", section, lang, key)
  				}
  				if lang == "de" {
  					for _, formal := range []string{" Sie ", " Ihre ", " Ihnen "} {
  						if strings.Contains(" "+m[key]+" ", formal) {
  							t.Errorf("de: %s uses formal address", key)
  						}
  					}
  				}
  			}
  		}
  	}
  }
  ```
- [ ] **Run:** `$env:GOTMPDIR='C:\tmp\go-build'; go test ./ui -run '(?i)(ConfigUnkernelBlockIsWired|ConfigUnkernelTranslations)' -count=1`. Expected FAIL: missing markers and keys.
- [ ] **Implement the UI block.**
  - In `ui/cfg/virtual_desktop.js` after line 92 (`html += vdCfgRetroGames();`) insert `    html += vdCfgUnkernel();`.
  - Insert directly before `function vdCfgStorymaker() {`:
    ```js
    function vdCfgUnkernel() {
        const data = configData.unkernel || (configData.unkernel = {});
        if (typeof data.enabled !== 'boolean') data.enabled = true;
        const prefix = 'config.unkernel.';
        let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
        html += '<div class="field-grid two-cols">';
        html += vdCfgToggleRow(prefix + 'enabled', '', data.enabled === true, 'unkernel.enabled');
        html += '</div>';
        return html;
    }

    ```
- [ ] **Write the locale tool** `C:\disposable\unkernel\insert-locale-keys.mjs` (used by Tasks 7 and 8):
  ```js
  // Inserts translation keys into AuraGo locale files after an anchor key, keeping each file's line ends and indent.
  // Usage: node insert-locale-keys.mjs <repo root> <keys.json>
  // keys.json: { "groups": [ { "dir": "ui/lang/desktop", "anchor": "desktop.app_todo", "langs": { "en": { "k": "v" } } } ] }
  import { readFile, writeFile } from "node:fs/promises";
  import path from "node:path";

  const [root, keysFile] = process.argv.slice(2);
  if (!root || !keysFile) {
  	console.error("usage: node insert-locale-keys.mjs <repo root> <keys.json>");
  	process.exit(2);
  }
  const LANGS = ["cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"];
  const spec = JSON.parse(await readFile(keysFile, "utf8"));
  let failed = false;
  for (const group of spec.groups) {
  	for (const lang of LANGS) {
  		const entries = group.langs[lang];
  		if (!entries) {
  			console.error(`${group.dir}: no ${lang} entries`);
  			failed = true;
  			continue;
  		}
  		const file = path.join(root, ...group.dir.split("/"), `${lang}.json`);
  		const text = await readFile(file, "utf8");
  		const eol = text.includes("\r\n") ? "\r\n" : "\n";
  		const before = JSON.parse(text);
  		const lines = text.split(eol);
  		const at = lines.findIndex((l) => l.trimStart().startsWith(`${JSON.stringify(group.anchor)}:`));
  		if (at < 0) {
  			console.error(`${file}: anchor ${group.anchor} not found`);
  			failed = true;
  			continue;
  		}
  		const indent = /^\s*/.exec(lines[at])[0];
  		const fresh = [];
  		for (const [key, value] of Object.entries(entries)) {
  			if (Object.hasOwn(before, key)) {
  				if (before[key] !== value) {
  					console.error(`${file}: ${key} exists with another value`);
  					failed = true;
  				}
  				continue;
  			}
  			fresh.push(`${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  		}
  		if (!fresh.length) continue;
  		const anchorHadComma = lines[at].trimEnd().endsWith(",");
  		if (!anchorHadComma) lines[at] = `${lines[at].trimEnd()},`;
  		lines.splice(at + 1, 0, ...fresh.map((l, i) => (i < fresh.length - 1 || anchorHadComma ? `${l},` : l)));
  		const out = lines.join(eol);
  		if (Object.keys(JSON.parse(out)).length !== Object.keys(before).length + fresh.length) {
  			console.error(`${file}: key count mismatch`);
  			failed = true;
  			continue;
  		}
  		await writeFile(file, out);
  		console.log(`${path.relative(root, file)}: +${fresh.length}`);
  	}
  }
  process.exit(failed ? 1 : 0);
  ```
- [ ] **Write `C:\disposable\unkernel\config-keys.json`.** All characters are literal UTF-8; no `\u` escapes.
  ```json
  {
    "groups": [
      {
        "dir": "ui/lang/config/common",
        "anchor": "config.retro_games.save_first",
        "langs": {
          "en": {"config.unkernel.title": "Linux in the browser (unkernel)", "config.unkernel.help": "Desktop app with a real Linux (Alpine or Debian) that runs in the browser: a kernel compiled to WebAssembly. AuraGo serves the page and its files from the web resources; nothing of it runs on the server. In this version the Linux has no internet access yet.", "config.unkernel.enabled": "Enable the browser Linux"},
          "de": {"config.unkernel.title": "Linux im Browser (unkernel)", "config.unkernel.help": "Desktop-App mit einem echten Linux (Alpine oder Debian), das im Browser läuft: ein nach WebAssembly übersetzter Kernel. AuraGo liefert die Seite und ihre Dateien aus den Web-Ressourcen aus; auf dem Server läuft davon nichts. In dieser Version hat das Linux noch keinen Internetzugang.", "config.unkernel.enabled": "Browser-Linux aktivieren"},
          "fr": {"config.unkernel.title": "Linux dans le navigateur (unkernel)", "config.unkernel.help": "Application de bureau avec un vrai Linux (Alpine ou Debian) qui tourne dans le navigateur : un noyau compilé en WebAssembly. AuraGo fournit la page et ses fichiers depuis les ressources web ; rien ne tourne sur le serveur. Dans cette version, le Linux n'a pas encore accès à Internet.", "config.unkernel.enabled": "Activer le Linux du navigateur"},
          "es": {"config.unkernel.title": "Linux en el navegador (unkernel)", "config.unkernel.help": "Aplicación de escritorio con un Linux real (Alpine o Debian) que se ejecuta en el navegador: un kernel compilado a WebAssembly. AuraGo sirve la página y sus archivos desde los recursos web; nada de ello se ejecuta en el servidor. En esta versión el Linux aún no tiene acceso a Internet.", "config.unkernel.enabled": "Activar el Linux del navegador"},
          "it": {"config.unkernel.title": "Linux nel browser (unkernel)", "config.unkernel.help": "App desktop con un vero Linux (Alpine o Debian) che gira nel browser: un kernel compilato in WebAssembly. AuraGo serve la pagina e i suoi file dalle risorse web; sul server non gira nulla. In questa versione il Linux non ha ancora accesso a Internet.", "config.unkernel.enabled": "Attiva il Linux nel browser"},
          "pt": {"config.unkernel.title": "Linux no navegador (unkernel)", "config.unkernel.help": "App de desktop com um Linux real (Alpine ou Debian) que roda no navegador: um kernel compilado para WebAssembly. O AuraGo entrega a página e os arquivos a partir dos recursos web; nada disso roda no servidor. Nesta versão o Linux ainda não tem acesso à Internet.", "config.unkernel.enabled": "Ativar o Linux no navegador"},
          "nl": {"config.unkernel.title": "Linux in de browser (unkernel)", "config.unkernel.help": "Desktop-app met een echte Linux (Alpine of Debian) die in de browser draait: een kernel die naar WebAssembly is vertaald. AuraGo levert de pagina en haar bestanden uit de webresources; op de server draait er niets van. In deze versie heeft de Linux nog geen internettoegang.", "config.unkernel.enabled": "Browser-Linux inschakelen"},
          "da": {"config.unkernel.title": "Linux i browseren (unkernel)", "config.unkernel.help": "Skrivebordsapp med en rigtig Linux (Alpine eller Debian), der kører i browseren: en kerne oversat til WebAssembly. AuraGo leverer siden og dens filer fra webressourcerne; intet af det kører på serveren. I denne version har Linux endnu ikke internetadgang.", "config.unkernel.enabled": "Aktivér browser-Linux"},
          "no": {"config.unkernel.title": "Linux i nettleseren (unkernel)", "config.unkernel.help": "Skrivebordsapp med en ekte Linux (Alpine eller Debian) som kjører i nettleseren: en kjerne kompilert til WebAssembly. AuraGo leverer siden og filene fra webressursene; ingenting av det kjører på serveren. I denne versjonen har Linux ennå ikke internettilgang.", "config.unkernel.enabled": "Aktiver nettleser-Linux"},
          "sv": {"config.unkernel.title": "Linux i webbläsaren (unkernel)", "config.unkernel.help": "Skrivbordsapp med ett riktigt Linux (Alpine eller Debian) som körs i webbläsaren: en kärna kompilerad till WebAssembly. AuraGo levererar sidan och dess filer från webbresurserna; inget av det körs på servern. I den här versionen har Linux ännu ingen internetåtkomst.", "config.unkernel.enabled": "Aktivera webbläsar-Linux"},
          "pl": {"config.unkernel.title": "Linux w przeglądarce (unkernel)", "config.unkernel.help": "Aplikacja pulpitu z prawdziwym Linuksem (Alpine lub Debian), który działa w przeglądarce: jądro skompilowane do WebAssembly. AuraGo serwuje stronę i jej pliki z zasobów webowych; nic z tego nie działa na serwerze. W tej wersji Linux nie ma jeszcze dostępu do internetu.", "config.unkernel.enabled": "Włącz Linuksa w przeglądarce"},
          "cs": {"config.unkernel.title": "Linux v prohlížeči (unkernel)", "config.unkernel.help": "Aplikace pro plochu se skutečným Linuxem (Alpine nebo Debian), který běží v prohlížeči: jádro přeložené do WebAssembly. AuraGo dodává stránku a její soubory z webových prostředků; nic z toho neběží na serveru. V této verzi Linux zatím nemá přístup k internetu.", "config.unkernel.enabled": "Zapnout Linux v prohlížeči"},
          "el": {"config.unkernel.title": "Linux στον περιηγητή (unkernel)", "config.unkernel.help": "Εφαρμογή επιφάνειας εργασίας με ένα πραγματικό Linux (Alpine ή Debian) που τρέχει στον περιηγητή: ένας πυρήνας μεταγλωττισμένος σε WebAssembly. Το AuraGo σερβίρει τη σελίδα και τα αρχεία της από τους πόρους web· τίποτα από αυτά δεν τρέχει στον διακομιστή. Σε αυτή την έκδοση το Linux δεν έχει ακόμη πρόσβαση στο διαδίκτυο.", "config.unkernel.enabled": "Ενεργοποίηση του Linux στον περιηγητή"},
          "hi": {"config.unkernel.title": "ब्राउज़र में Linux (unkernel)", "config.unkernel.help": "असली Linux (Alpine या Debian) वाला डेस्कटॉप ऐप, जो ब्राउज़र में चलता है: WebAssembly में कंपाइल किया गया कर्नेल। AuraGo पेज और उसकी फ़ाइलें वेब संसाधनों से देता है; इनमें से कुछ भी सर्वर पर नहीं चलता। इस संस्करण में Linux को अभी इंटरनेट नहीं मिलता।", "config.unkernel.enabled": "ब्राउज़र Linux चालू करें"},
          "ja": {"config.unkernel.title": "ブラウザー上の Linux (unkernel)", "config.unkernel.help": "ブラウザー内で動く本物の Linux (Alpine または Debian) のデスクトップアプリです。WebAssembly にコンパイルされたカーネルで動きます。AuraGo はページとそのファイルを Web リソースから配信するだけで、サーバー上では何も動きません。このバージョンでは、Linux はまだインターネットにアクセスできません。", "config.unkernel.enabled": "ブラウザー Linux を有効にする"},
          "zh": {"config.unkernel.title": "浏览器中的 Linux（unkernel）", "config.unkernel.help": "一个桌面应用，内含在浏览器中运行的真实 Linux（Alpine 或 Debian）：编译为 WebAssembly 的内核。AuraGo 从 Web 资源提供页面及其文件，服务器上不运行任何内容。此版本中，Linux 暂时无法访问互联网。", "config.unkernel.enabled": "启用浏览器 Linux"}
        }
      },
      {
        "dir": "ui/lang/config/virtual_desktop",
        "anchor": "config.retro_games.agent_access_help",
        "langs": {
          "en": {"config.unkernel.enabled_help": "Shows the app Linux (unkernel) in the virtual desktop and serves its page at /unkernel/. Off: the app is hidden and /unkernel/ answers 403."},
          "de": {"config.unkernel.enabled_help": "Zeigt die App Linux (unkernel) im virtuellen Desktop und liefert ihre Seite unter /unkernel/ aus. Aus: Die App ist ausgeblendet und /unkernel/ antwortet mit 403."},
          "fr": {"config.unkernel.enabled_help": "Affiche l'application Linux (unkernel) dans le bureau virtuel et sert sa page sous /unkernel/. Désactivé : l'application est masquée et /unkernel/ répond 403."},
          "es": {"config.unkernel.enabled_help": "Muestra la aplicación Linux (unkernel) en el escritorio virtual y sirve su página en /unkernel/. Desactivado: la aplicación se oculta y /unkernel/ responde 403."},
          "it": {"config.unkernel.enabled_help": "Mostra l'app Linux (unkernel) nel desktop virtuale e serve la sua pagina in /unkernel/. Disattivato: l'app è nascosta e /unkernel/ risponde 403."},
          "pt": {"config.unkernel.enabled_help": "Mostra o app Linux (unkernel) no desktop virtual e entrega a página em /unkernel/. Desligado: o app fica oculto e /unkernel/ responde 403."},
          "nl": {"config.unkernel.enabled_help": "Toont de app Linux (unkernel) in het virtuele bureaublad en levert de pagina onder /unkernel/. Uit: de app is verborgen en /unkernel/ antwoordt met 403."},
          "da": {"config.unkernel.enabled_help": "Viser appen Linux (unkernel) på det virtuelle skrivebord og leverer dens side under /unkernel/. Fra: appen er skjult, og /unkernel/ svarer med 403."},
          "no": {"config.unkernel.enabled_help": "Viser appen Linux (unkernel) på det virtuelle skrivebordet og leverer siden under /unkernel/. Av: appen er skjult, og /unkernel/ svarer med 403."},
          "sv": {"config.unkernel.enabled_help": "Visar appen Linux (unkernel) på det virtuella skrivbordet och levererar dess sida under /unkernel/. Av: appen döljs och /unkernel/ svarar med 403."},
          "pl": {"config.unkernel.enabled_help": "Pokazuje aplikację Linux (unkernel) na wirtualnym pulpicie i serwuje jej stronę pod /unkernel/. Wyłączone: aplikacja jest ukryta, a /unkernel/ odpowiada kodem 403."},
          "cs": {"config.unkernel.enabled_help": "Zobrazí aplikaci Linux (unkernel) ve virtuální ploše a dodává její stránku pod /unkernel/. Vypnuto: aplikace je skrytá a /unkernel/ odpovídá kódem 403."},
          "el": {"config.unkernel.enabled_help": "Εμφανίζει την εφαρμογή Linux (unkernel) στην εικονική επιφάνεια εργασίας και σερβίρει τη σελίδα της στο /unkernel/. Ανενεργό: η εφαρμογή κρύβεται και το /unkernel/ απαντά με 403."},
          "hi": {"config.unkernel.enabled_help": "वर्चुअल डेस्कटॉप में Linux (unkernel) ऐप दिखाता है और उसका पेज /unkernel/ पर देता है। बंद होने पर ऐप छिपा रहता है और /unkernel/ 403 लौटाता है।"},
          "ja": {"config.unkernel.enabled_help": "仮想デスクトップに Linux (unkernel) アプリを表示し、そのページを /unkernel/ で配信します。オフにするとアプリは非表示になり、/unkernel/ は 403 を返します。"},
          "zh": {"config.unkernel.enabled_help": "在虚拟桌面中显示 Linux (unkernel) 应用，并在 /unkernel/ 提供其页面。关闭时应用隐藏，/unkernel/ 返回 403。"}
        }
      }
    ]
  }
  ```
- [ ] **Insert the keys:** `node C:\disposable\unkernel\insert-locale-keys.mjs C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel C:\disposable\unkernel\config-keys.json`. Expected: 32 lines `…: +3` / `…: +1`, exit 0.
- [ ] **Run again:** `go test ./ui -run '(?i)(ConfigUnkernel|ConfigRetroGames|I18n)' -count=1`. Expected: `ok`.
- [ ] **Commit:** detect-changes, then `git add -- ui/cfg/virtual_desktop.js ui/config_unkernel_test.go ui/lang/config/common ui/lang/config/virtual_desktop`, then `git commit -m "feat(unkernel): config UI switch in 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 8: Desktop app "Linux (unkernel)"

**Batch B.** Then review R3 (reader-agent, Tasks 7 and 8 together).

**Files:**
- Modify `internal/desktop/types.go:835`, `ui/js/desktop/core/module-loader.js:829`, `ui/js/desktop/core/desktop-foundation.js:671`, `ui/js/desktop/core/menus-and-routing.js:1813`, `ui/js/desktop/core/window-shell-runtime.js:1344` and `:1404`, `ui/js/desktop/core/session-runtime.js:1`, `ui/js/desktop/bundles/main.bundle.js` (regenerated), `ui/lang/desktop/<16>.json` (after `desktop.app_todo`).
- Create `ui/js/desktop/apps/unkernel.js`, `ui/css/desktop-app-unkernel.css`, `ui/img/desktop-icons/unkernel.svg`, `ui/desktop_unkernel_registration_test.go`, `internal/desktop/unkernel_app_test.go`.
- Scratch: `C:\disposable\unkernel\desktop-keys.json`.

- [ ] **Impact:** `BuiltinApps`, `appGlobalName`, `renderAppContent`, `appWindowSize`, `appWindowMinSize`. `DESKTOP_APP_ASSETS` and `SESSION_SKIP_APP_IDS` are consts: confirm their users with Grep.
- [ ] **Failing tests.**
  - `internal/desktop/unkernel_app_test.go`:
    ```go
    package desktop

    import (
    	"os"
    	"path/filepath"
    	"testing"
    )

    // Linux (unkernel) is a dev app shown only while the server reports the "unkernel" capability (unkernel.enabled and
    // the virtual desktop on). Its icon is app-owned artwork (logo_path), like HomeDash's.
    func TestBuiltinUnkernelAppRequiresItsCapability(t *testing.T) {
    	app := testFindApp(t, BuiltinApps(), "unkernel")
    	if app.Entry != "builtin://unkernel" || app.Name != "Linux (unkernel)" || app.Category != "dev" || app.Runtime != BuiltinRuntime {
    		t.Fatalf("unkernel manifest = %+v", app)
    	}
    	if app.Icon != "unkernel" || app.Metadata["logo_path"] != "/img/desktop-icons/unkernel.svg" {
    		t.Fatalf("unkernel icon = %q, metadata = %v", app.Icon, app.Metadata)
    	}
    	if len(app.Requires) != 1 || app.Requires[0] != "unkernel" {
    		t.Fatalf("unkernel requires = %v, want [unkernel]", app.Requires)
    	}
    	if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
    		t.Fatalf("unkernel must be a visible, permanent builtin: %+v", app)
    	}
    	if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{}); len(got) != 0 {
    		t.Fatalf("without the capability the app must stay hidden: %+v", got)
    	}
    	if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{"unkernel": true}); len(got) != 1 {
    		t.Fatalf("with the capability the app must show: %+v", got)
    	}
    	if _, err := os.Stat(filepath.Join("..", "..", "ui", "img", "desktop-icons", "unkernel.svg")); err != nil {
    		t.Fatalf("icon artwork missing: %v", err)
    	}
    }
    ```
  - `ui/desktop_unkernel_registration_test.go`:
    ```go
    package ui

    import (
    	"strings"
    	"testing"

    	"aurago/internal/desktop"
    )

    func TestDesktopUnkernelRegistration(t *testing.T) {
    	var app *desktop.AppManifest
    	for _, candidate := range desktop.BuiltinApps() {
    		if candidate.ID == "unkernel" {
    			found := candidate
    			app = &found
    		}
    	}
    	if app == nil || app.Name != "Linux (unkernel)" || app.Category != "dev" || app.Entry != "builtin://unkernel" || strings.Join(app.Requires, ",") != "unkernel" {
    		t.Fatalf("manifest = %+v", app)
    	}
    	svg, err := Content.ReadFile(strings.TrimPrefix(app.Metadata["logo_path"], "/"))
    	if err != nil {
    		t.Fatalf("the unkernel logo is not in ui/: %v", err)
    	}
    	if text := string(svg); !strings.HasPrefix(text, "<svg ") || strings.Contains(text, "href") || strings.Contains(text, "<script") {
    		t.Fatalf("the unkernel logo must be a self-contained SVG: %.120s", text)
    	}

    	loader := rawDesktopAssetText(t, "js/desktop/core/module-loader.js")
    	if !strings.Contains(loader, "unkernel: { styles: appStyles('/css/desktop-app-unkernel.css'), scripts: ['/js/desktop/apps/unkernel.js'] },") {
    		t.Fatal("module loader does not register the unkernel assets")
    	}
    	script := rawDesktopAssetText(t, "js/desktop/apps/unkernel.js")
    	for _, marker := range []string{
    		"const WINDOW_URL = '/unkernel/?worker=1&net=0';",
    		"const TAB_URL = '/unkernel/?net=0';",
    		"const FRAME_ALLOW = 'display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth';",
    		"const DISK_LOCK = 'kwdisk:kwdata-v1';",
    		"window.open(TAB_URL, '_blank', 'noopener');",
    		"window.UnkernelApp = { render, dispose };",
    	} {
    		if !strings.Contains(script, marker) {
    			t.Errorf("unkernel.js lacks %q", marker)
    		}
    	}
    	// The page needs its origin (service worker, OPFS, Web Locks): the frame must never be sandboxed.
    	if strings.Contains(strings.ToLower(script), "sandbox") {
    		t.Error("unkernel.js mentions sandbox")
    	}

    	foundation := rawDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
    	routing := rawDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
    	shell := rawDesktopAssetText(t, "js/desktop/core/window-shell-runtime.js")
    	session := rawDesktopAssetText(t, "js/desktop/core/session-runtime.js")
    	bundle := rawDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
    	markers := []struct{ name, source, marker string }{
    		{"foundation", foundation, "unkernel: 'UnkernelApp',"},
    		{"routing", routing, "if (appId === 'unkernel') {"},
    		{"routing", routing, "window.UnkernelApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t }))"},
    		{"size", shell, "unkernel: { width: 1180, height: 760 },"},
    		{"min size", shell, "if (appId === 'unkernel') return { width: 640, height: 480 };"},
    		{"session", session, "'startrader', 'unkernel'"},
    	}
    	for _, m := range markers {
    		if !strings.Contains(m.source, m.marker) {
    			t.Errorf("%s lacks %q", m.name, m.marker)
    		}
    		if !strings.Contains(bundle, m.marker) {
    			t.Errorf("bundle lacks %s marker %q (run npm run build:ui)", m.name, m.marker)
    		}
    	}
    }
    ```
- [ ] **Run:**
  ```powershell
  $env:GOTMPDIR='C:\tmp\go-build'
  go test ./internal/desktop -run '^TestBuiltinUnkernelAppRequiresItsCapability$' -count=1
  go test ./ui -run '^TestDesktopUnkernelRegistration$' -count=1
  ```
  Expected FAIL: `app "unkernel" not found` and `manifest = <nil>`.
- [ ] **Implement.**
  1. `internal/desktop/types.go` after line 835 (terminal):
     ```go
     		{ID: "unkernel", Name: "Linux (unkernel)", Version: "0.3.0", Icon: "unkernel", Entry: "builtin://unkernel", Runtime: BuiltinRuntime, Category: "dev", Description: "A real Linux (Alpine or Debian) that runs in your browser: a kernel compiled to WebAssembly with its own desktop.", Requires: []string{"unkernel"}, Metadata: map[string]string{"logo_path": "/img/desktop-icons/unkernel.svg"}},
     ```
  2. `ui/js/desktop/apps/unkernel.js`:
     ```js
     // Linux (unkernel): the vendored unkernel page (ui/unkernel/, served at /unkernel/ by internal/unkernel) in a desktop
     // window. In the window the page is not cross-origin isolated (the desktop is its top-level document), so it runs
     // one CPU in a Web Worker (?worker=1). "Open in own tab" ends it here and opens the page in a tab of its own, which
     // is isolated and uses several CPUs. Stage 1 has no guest network (net=0); Stage 2 removes it.
     (function () {
         'use strict';

         const WINDOW_URL = '/unkernel/?worker=1&net=0';
         const TAB_URL = '/unkernel/?net=0';
         const FRAME_ALLOW = 'display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth';
         // The page's data disk lock (upstream web/src/data.ts): held while a page of this browser runs the disk.
         const DISK_LOCK = 'kwdisk:kwdata-v1';

         const instances = new Map();

         function hasJSPI() {
             return typeof WebAssembly === 'object' && typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function';
         }

         async function diskInUse() {
             try {
                 if (!navigator.locks || typeof navigator.locks.query !== 'function') return false;
                 const state = await navigator.locks.query();
                 return (state.held || []).some(lock => lock.name === DISK_LOCK);
             } catch (_) {
                 return false;
             }
         }

         function render(host, id, ctx) {
             dispose(id);
             const t = key => ctx.t(key);
             const esc = ctx.esc;
             host.innerHTML = `<div class="uk-app">
                 <div class="uk-bar">
                     <span class="uk-note">${esc(t('desktop.unkernel_window_note'))}</span>
                     <button type="button" class="uk-btn" data-action="tab" title="${esc(t('desktop.unkernel_open_tab_title'))}">${esc(t('desktop.unkernel_open_tab'))}</button>
                 </div>
                 <p class="uk-hint" role="status" hidden></p>
                 <div class="uk-stage"></div>
             </div>`;
             const root = host.firstElementChild;
             const stage = root.querySelector('.uk-stage');
             const hint = root.querySelector('.uk-hint');
             const tabButton = root.querySelector('[data-action="tab"]');
             const state = { frame: null, seq: 0, disposed: false };
             instances.set(id, state);

             // remove() only: navigating the frame away first could make the page ask before it unloads.
             function removeFrame() {
                 if (state.frame) {
                     state.frame.remove();
                     state.frame = null;
                 }
             }

             function showMessage(title, text, actionLabel) {
                 removeFrame();
                 stage.innerHTML = `<div class="uk-msg"><h3>${esc(title)}</h3><p>${esc(text)}</p>${actionLabel ? `<button type="button" class="uk-btn" data-action="here">${esc(actionLabel)}</button>` : ''}</div>`;
             }

             async function start() {
                 const seq = ++state.seq;
                 hint.hidden = true;
                 stage.innerHTML = '';
                 if (!hasJSPI()) {
                     tabButton.disabled = true;
                     showMessage(t('desktop.unkernel_no_jspi_title'), t('desktop.unkernel_no_jspi'), '');
                     return;
                 }
                 tabButton.disabled = false;
                 const busy = await diskInUse();
                 if (state.disposed || seq !== state.seq) return;
                 if (busy) {
                     hint.textContent = t('desktop.unkernel_disk_busy');
                     hint.hidden = false;
                 }
                 const frame = document.createElement('iframe');
                 frame.className = 'uk-frame';
                 frame.title = t('desktop.app_unkernel');
                 frame.setAttribute('allow', FRAME_ALLOW);
                 frame.src = WINDOW_URL;
                 stage.append(frame);
                 state.frame = frame;
             }

             root.addEventListener('click', async event => {
                 const button = event.target.closest('button[data-action]');
                 if (!button || !root.contains(button)) return;
                 if (button.dataset.action === 'tab') {
                     // Free the disk lock first. Wait at most 1 s for the old page to let go, so the click's user activation still covers window.open.
                     const seq = ++state.seq;
                     hint.hidden = true;
                     removeFrame();
                     for (let i = 0; i < 20 && await diskInUse(); i++) await new Promise(r => setTimeout(r, 50));
                     if (seq !== state.seq) return;
                     window.open(TAB_URL, '_blank', 'noopener');
                     showMessage(t('desktop.unkernel_in_tab_title'), t('desktop.unkernel_in_tab'), t('desktop.unkernel_reload'));
                 } else if (button.dataset.action === 'here') {
                     start();
                 }
             });

             start();
         }

         function dispose(id) {
             const state = instances.get(id);
             if (!state) return;
             state.disposed = true;
             if (state.frame) state.frame.remove();
             instances.delete(id);
         }

         window.UnkernelApp = { render, dispose };
     })();
     ```
  3. `ui/css/desktop-app-unkernel.css`:
     ```css
     /* Linux (unkernel) (uk-): a bar over the unkernel page's iframe. Bar, buttons and hint paint from the --vd-mat-*
        materials with --vd-theme-* fallbacks; the stage stays black, it is the guest's screen. */
     .uk-app{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--vd-mat-canvas,var(--vd-theme-app-bg,#f3f3f5));color:var(--vd-text,#1f2328);font:14px/1.45 var(--vd-font-ui,system-ui,sans-serif)}
     .uk-app *{box-sizing:border-box}
     .uk-bar{display:flex;align-items:center;gap:10px;padding:6px 10px;background:var(--vd-mat-bar,var(--vd-theme-chrome-bg,#e8e8ec));box-shadow:var(--vd-mat-bar-edge,none);border-bottom:1px solid var(--vd-mat-divider,var(--vd-theme-border,#8a8a8a55))}
     .uk-note{flex:1;min-width:0;overflow:hidden;color:var(--vd-mat-label-color,var(--vd-theme-muted,#5f6368));font-size:12px;text-overflow:ellipsis;white-space:nowrap}
     .uk-btn{display:inline-flex;align-items:center;justify-content:center;min-height:30px;padding:0 12px;border:1px solid var(--vd-mat-btn-border,var(--vd-theme-border,#8a8a8a55));border-radius:var(--vd-mat-btn-radius,8px);background:var(--vd-mat-btn,var(--vd-theme-control-bg,#fff));box-shadow:var(--vd-mat-btn-shadow,none);color:var(--vd-mat-btn-text,var(--vd-text,#1f2328));font:inherit;font-weight:600;white-space:nowrap;cursor:pointer}
     .uk-btn:hover:not(:disabled){background:var(--vd-mat-btn-hover,var(--vd-theme-control-hover,#ececf0))}
     .uk-btn:disabled{opacity:.5;cursor:not-allowed}
     .uk-btn:focus-visible{outline:var(--ds-focus-ring-width,2px) solid var(--ds-color-border-focus,var(--vd-accent,#2563eb));outline-offset:2px}
     .uk-hint{margin:0;padding:8px 12px;border-bottom:1px solid var(--vd-mat-divider,var(--vd-theme-border,#8a8a8a55));background:var(--vd-mat-card,var(--vd-theme-panel-bg,#fff));color:var(--ds-color-warning-fg,#894e04);font-weight:600}
     .uk-hint[hidden]{display:none}
     .uk-stage{position:relative;flex:1;min-height:0;background:#000}
     .uk-frame{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}
     .uk-msg{display:grid;place-content:center;justify-items:center;gap:10px;height:100%;padding:24px;color:#e6e6e6;text-align:center}
     .uk-msg h3{margin:0;font-size:16px}
     .uk-msg p{max-width:52ch;margin:0;color:#b8b8b8}
     ```
  4. `ui/img/desktop-icons/unkernel.svg`. The file must start with `<svg `; no XML declaration, no BOM.
     ```svg
     <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="Linux (unkernel)">
       <defs>
         <linearGradient id="uk-bg" x1="0" y1="0" x2="0" y2="1">
           <stop offset="0" stop-color="#334155"/>
           <stop offset="1" stop-color="#0b1220"/>
         </linearGradient>
       </defs>
       <rect x="8" y="12" width="112" height="104" rx="22" fill="url(#uk-bg)"/>
       <path d="M8 34a22 22 0 0 1 22-22h68a22 22 0 0 1 22 22v4H8z" fill="#475569"/>
       <circle cx="26" cy="25" r="4" fill="#f87171"/>
       <circle cx="40" cy="25" r="4" fill="#fbbf24"/>
       <circle cx="54" cy="25" r="4" fill="#34d399"/>
       <path d="M28 58l18 14-18 14" fill="none" stroke="#34d399" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
       <rect x="56" y="82" width="30" height="8" rx="2" fill="#e2e8f0"/>
       <rect x="82" y="48" width="24" height="24" rx="3" fill="none" stroke="#94a3b8" stroke-width="4"/>
       <path d="M89 48v-6M99 48v-6M89 78v-6M99 78v-6M82 55h-6M82 65h-6M112 55h-6M112 65h-6" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/>
     </svg>
     ```
  5. Core wiring. `ui/js/desktop/core/module-loader.js` is at 1080 lines with a budget of <1100, so use exactly one line.
     - `module-loader.js` after line 829 (the tubewatch entry's closing `},`):
       ```js
               unkernel: { styles: appStyles('/css/desktop-app-unkernel.css'), scripts: ['/js/desktop/apps/unkernel.js'] },
       ```
     - `desktop-foundation.js` after line 671 (`tubewatch: 'TubeWatchApp',`):
       ```js
                   unkernel: 'UnkernelApp',
       ```
     - `menus-and-routing.js` after line 1813 (the end of the ecalc block):
       ```js
               if (appId === 'unkernel') {
                   if (!window.UnkernelApp) {
                       window.AuraDesktopModules.loadAppScript('unkernel').then(() => renderAppContent(id, appId, context)).catch(err => renderAppError(id, appId, err));
                       return;
                   }
                   if (typeof window.UnkernelApp.render === 'function') {
                       return window.UnkernelApp.render(contentEl(id), id, Object.assign({}, context || {}, { esc, t }));
                   }
               }
       ```
     - `window-shell-runtime.js` after line 1344 (`tubewatch: { width: 1080, height: 720 },`):
       ```js
                   unkernel: { width: 1180, height: 760 },
       ```
       and after line 1404 (storymaker min size; the number is 1405 after the first insert):
       ```js
               if (appId === 'unkernel') return { width: 640, height: 480 };
       ```
     - `session-runtime.js:1` becomes:
       ```js
           const SESSION_SKIP_APP_IDS = new Set(['sip-phone', 'live-speech', 'quick-connect', 'galaxa-deluxe', 'aura-drift', 'music-player', 'startrader', 'unkernel']);
       ```
  6. `C:\disposable\unkernel\desktop-keys.json` (literal UTF-8):
     ```json
     {
       "groups": [
         {
           "dir": "ui/lang/desktop",
           "anchor": "desktop.app_todo",
           "langs": {
             "en": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "A Linux that runs in this browser, here on one CPU. It has no internet access yet.", "desktop.unkernel_open_tab": "Open in own tab", "desktop.unkernel_open_tab_title": "Ends the Linux in this window and starts it in a tab of its own, with several CPUs.", "desktop.unkernel_disk_busy": "The Linux already runs in another tab of this browser. Its data disk works in one place only: close that tab, then open this window again.", "desktop.unkernel_no_jspi_title": "This browser cannot run the Linux", "desktop.unkernel_no_jspi": "It lacks WebAssembly stack switching (JSPI). Use Chrome or Edge 137 or newer, Firefox 153 or newer, or Safari 27 or newer.", "desktop.unkernel_in_tab_title": "The Linux runs in its own tab", "desktop.unkernel_in_tab": "It has several CPUs there. Close that tab before you start the Linux here again.", "desktop.unkernel_reload": "Start here again"},
             "de": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Ein Linux, das in diesem Browser läuft, hier mit einer CPU. Es hat noch keinen Internetzugang.", "desktop.unkernel_open_tab": "In eigenem Tab öffnen", "desktop.unkernel_open_tab_title": "Beendet das Linux in diesem Fenster und startet es in einem eigenen Tab mit mehreren CPUs.", "desktop.unkernel_disk_busy": "Das Linux läuft schon in einem anderen Tab dieses Browsers. Seine Datenplatte funktioniert nur an einer Stelle: Schließ den anderen Tab und öffne dieses Fenster dann neu.", "desktop.unkernel_no_jspi_title": "Dieser Browser kann das Linux nicht ausführen", "desktop.unkernel_no_jspi": "Ihm fehlt WebAssembly Stack Switching (JSPI). Nimm Chrome oder Edge ab Version 137, Firefox ab 153 oder Safari ab 27.", "desktop.unkernel_in_tab_title": "Das Linux läuft in einem eigenen Tab", "desktop.unkernel_in_tab": "Dort hat es mehrere CPUs. Schließ den Tab, bevor du das Linux hier wieder startest.", "desktop.unkernel_reload": "Hier wieder starten"},
             "fr": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Un Linux qui tourne dans ce navigateur, ici sur un seul processeur. Il n'a pas encore accès à Internet.", "desktop.unkernel_open_tab": "Ouvrir dans un onglet à part", "desktop.unkernel_open_tab_title": "Arrête le Linux dans cette fenêtre et le démarre dans un onglet à part, avec plusieurs processeurs.", "desktop.unkernel_disk_busy": "Le Linux tourne déjà dans un autre onglet de ce navigateur. Son disque de données ne fonctionne qu'à un seul endroit : fermez cet onglet, puis rouvrez cette fenêtre.", "desktop.unkernel_no_jspi_title": "Ce navigateur ne peut pas exécuter le Linux", "desktop.unkernel_no_jspi": "Il lui manque la commutation de pile WebAssembly (JSPI). Utilisez Chrome ou Edge 137 ou plus récent, Firefox 153 ou plus récent, ou Safari 27 ou plus récent.", "desktop.unkernel_in_tab_title": "Le Linux tourne dans son propre onglet", "desktop.unkernel_in_tab": "Il y dispose de plusieurs processeurs. Fermez cet onglet avant de redémarrer le Linux ici.", "desktop.unkernel_reload": "Redémarrer ici"},
             "es": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Un Linux que se ejecuta en este navegador, aquí con una sola CPU. Todavía no tiene acceso a Internet.", "desktop.unkernel_open_tab": "Abrir en una pestaña propia", "desktop.unkernel_open_tab_title": "Detiene el Linux en esta ventana y lo inicia en una pestaña propia, con varias CPU.", "desktop.unkernel_disk_busy": "El Linux ya se ejecuta en otra pestaña de este navegador. Su disco de datos solo funciona en un sitio: cierra esa pestaña y vuelve a abrir esta ventana.", "desktop.unkernel_no_jspi_title": "Este navegador no puede ejecutar el Linux", "desktop.unkernel_no_jspi": "Le falta el cambio de pila de WebAssembly (JSPI). Usa Chrome o Edge 137 o posterior, Firefox 153 o posterior, o Safari 27 o posterior.", "desktop.unkernel_in_tab_title": "El Linux se ejecuta en su propia pestaña", "desktop.unkernel_in_tab": "Allí tiene varias CPU. Cierra esa pestaña antes de volver a iniciar el Linux aquí.", "desktop.unkernel_reload": "Volver a iniciar aquí"},
             "it": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Un Linux che gira in questo browser, qui con una sola CPU. Non ha ancora accesso a Internet.", "desktop.unkernel_open_tab": "Apri in una scheda propria", "desktop.unkernel_open_tab_title": "Chiude il Linux in questa finestra e lo avvia in una scheda propria, con più CPU.", "desktop.unkernel_disk_busy": "Il Linux è già in esecuzione in un'altra scheda di questo browser. Il suo disco dati funziona in un solo posto: chiudi quella scheda, poi riapri questa finestra.", "desktop.unkernel_no_jspi_title": "Questo browser non può eseguire il Linux", "desktop.unkernel_no_jspi": "Gli manca il cambio di stack di WebAssembly (JSPI). Usa Chrome o Edge 137 o successivi, Firefox 153 o successivi, oppure Safari 27 o successivi.", "desktop.unkernel_in_tab_title": "Il Linux è in esecuzione nella sua scheda", "desktop.unkernel_in_tab": "Lì ha più CPU. Chiudi quella scheda prima di riavviare il Linux qui.", "desktop.unkernel_reload": "Riavvia qui"},
             "pt": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Um Linux que roda neste navegador, aqui com uma só CPU. Ainda não tem acesso à Internet.", "desktop.unkernel_open_tab": "Abrir em aba própria", "desktop.unkernel_open_tab_title": "Encerra o Linux nesta janela e o inicia em uma aba própria, com várias CPUs.", "desktop.unkernel_disk_busy": "O Linux já está rodando em outra aba deste navegador. O disco de dados dele funciona em um só lugar: feche essa aba e abra esta janela de novo.", "desktop.unkernel_no_jspi_title": "Este navegador não consegue executar o Linux", "desktop.unkernel_no_jspi": "Falta a troca de pilha do WebAssembly (JSPI). Use Chrome ou Edge 137 ou mais recente, Firefox 153 ou mais recente, ou Safari 27 ou mais recente.", "desktop.unkernel_in_tab_title": "O Linux está rodando em uma aba própria", "desktop.unkernel_in_tab": "Lá ele tem várias CPUs. Feche essa aba antes de iniciar o Linux aqui de novo.", "desktop.unkernel_reload": "Iniciar aqui de novo"},
             "nl": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Een Linux die in deze browser draait, hier op één CPU. Hij heeft nog geen internettoegang.", "desktop.unkernel_open_tab": "In eigen tabblad openen", "desktop.unkernel_open_tab_title": "Stopt de Linux in dit venster en start hem in een eigen tabblad, met meerdere CPU's.", "desktop.unkernel_disk_busy": "De Linux draait al in een ander tabblad van deze browser. Zijn gegevensschijf werkt maar op één plek: sluit dat tabblad en open dit venster daarna opnieuw.", "desktop.unkernel_no_jspi_title": "Deze browser kan de Linux niet uitvoeren", "desktop.unkernel_no_jspi": "WebAssembly stack switching (JSPI) ontbreekt. Gebruik Chrome of Edge 137 of nieuwer, Firefox 153 of nieuwer, of Safari 27 of nieuwer.", "desktop.unkernel_in_tab_title": "De Linux draait in een eigen tabblad", "desktop.unkernel_in_tab": "Daar heeft hij meerdere CPU's. Sluit dat tabblad voordat je de Linux hier opnieuw start.", "desktop.unkernel_reload": "Hier opnieuw starten"},
             "da": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "En Linux, der kører i denne browser, her på én CPU. Den har endnu ikke internetadgang.", "desktop.unkernel_open_tab": "Åbn i egen fane", "desktop.unkernel_open_tab_title": "Stopper Linux i dette vindue og starter den i en egen fane med flere CPU'er.", "desktop.unkernel_disk_busy": "Linux kører allerede i en anden fane i denne browser. Dens datadisk virker kun ét sted: luk den fane, og åbn så dette vindue igen.", "desktop.unkernel_no_jspi_title": "Denne browser kan ikke køre Linux", "desktop.unkernel_no_jspi": "Den mangler WebAssembly stack switching (JSPI). Brug Chrome eller Edge 137 eller nyere, Firefox 153 eller nyere eller Safari 27 eller nyere.", "desktop.unkernel_in_tab_title": "Linux kører i sin egen fane", "desktop.unkernel_in_tab": "Der har den flere CPU'er. Luk den fane, før du starter Linux her igen.", "desktop.unkernel_reload": "Start her igen"},
             "no": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "En Linux som kjører i denne nettleseren, her på én CPU. Den har ennå ikke internettilgang.", "desktop.unkernel_open_tab": "Åpne i egen fane", "desktop.unkernel_open_tab_title": "Stopper Linux i dette vinduet og starter den i en egen fane med flere CPU-er.", "desktop.unkernel_disk_busy": "Linux kjører allerede i en annen fane i denne nettleseren. Datadisken virker bare på ett sted: lukk den fanen, og åpne dette vinduet på nytt.", "desktop.unkernel_no_jspi_title": "Denne nettleseren kan ikke kjøre Linux", "desktop.unkernel_no_jspi": "Den mangler WebAssembly stack switching (JSPI). Bruk Chrome eller Edge 137 eller nyere, Firefox 153 eller nyere, eller Safari 27 eller nyere.", "desktop.unkernel_in_tab_title": "Linux kjører i sin egen fane", "desktop.unkernel_in_tab": "Der har den flere CPU-er. Lukk den fanen før du starter Linux her igjen.", "desktop.unkernel_reload": "Start her igjen"},
             "sv": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Ett Linux som körs i den här webbläsaren, här på en CPU. Det har ännu ingen internetåtkomst.", "desktop.unkernel_open_tab": "Öppna i egen flik", "desktop.unkernel_open_tab_title": "Stoppar Linux i det här fönstret och startar det i en egen flik med flera CPU:er.", "desktop.unkernel_disk_busy": "Linux körs redan i en annan flik i den här webbläsaren. Dess datadisk fungerar bara på ett ställe: stäng den fliken och öppna sedan det här fönstret igen.", "desktop.unkernel_no_jspi_title": "Den här webbläsaren kan inte köra Linux", "desktop.unkernel_no_jspi": "Den saknar WebAssembly stack switching (JSPI). Använd Chrome eller Edge 137 eller senare, Firefox 153 eller senare, eller Safari 27 eller senare.", "desktop.unkernel_in_tab_title": "Linux körs i en egen flik", "desktop.unkernel_in_tab": "Där har det flera CPU:er. Stäng den fliken innan du startar Linux här igen.", "desktop.unkernel_reload": "Starta här igen"},
             "pl": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Linux działający w tej przeglądarce, tutaj na jednym procesorze. Na razie nie ma dostępu do internetu.", "desktop.unkernel_open_tab": "Otwórz we własnej karcie", "desktop.unkernel_open_tab_title": "Zatrzymuje Linuksa w tym oknie i uruchamia go we własnej karcie z wieloma procesorami.", "desktop.unkernel_disk_busy": "Linux działa już w innej karcie tej przeglądarki. Jego dysk danych działa tylko w jednym miejscu: zamknij tamtą kartę, a potem otwórz to okno ponownie.", "desktop.unkernel_no_jspi_title": "Ta przeglądarka nie może uruchomić Linuksa", "desktop.unkernel_no_jspi": "Brakuje jej przełączania stosu WebAssembly (JSPI). Użyj Chrome lub Edge 137 lub nowszego, Firefoksa 153 lub nowszego albo Safari 27 lub nowszego.", "desktop.unkernel_in_tab_title": "Linux działa we własnej karcie", "desktop.unkernel_in_tab": "Ma tam wiele procesorów. Zamknij tamtą kartę, zanim ponownie uruchomisz Linuksa tutaj.", "desktop.unkernel_reload": "Uruchom tutaj ponownie"},
             "cs": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Linux, který běží v tomto prohlížeči, zde na jednom procesoru. Zatím nemá přístup k internetu.", "desktop.unkernel_open_tab": "Otevřít ve vlastní kartě", "desktop.unkernel_open_tab_title": "Ukončí Linux v tomto okně a spustí ho ve vlastní kartě s více procesory.", "desktop.unkernel_disk_busy": "Linux už běží v jiné kartě tohoto prohlížeče. Jeho datový disk funguje jen na jednom místě: zavři tu kartu a pak toto okno otevři znovu.", "desktop.unkernel_no_jspi_title": "Tento prohlížeč nemůže spustit Linux", "desktop.unkernel_no_jspi": "Chybí mu přepínání zásobníku WebAssembly (JSPI). Použij Chrome nebo Edge 137 či novější, Firefox 153 či novější, nebo Safari 27 či novější.", "desktop.unkernel_in_tab_title": "Linux běží ve vlastní kartě", "desktop.unkernel_in_tab": "Tam má více procesorů. Než Linux znovu spustíš tady, zavři tu kartu.", "desktop.unkernel_reload": "Znovu spustit zde"},
             "el": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "Ένα Linux που τρέχει σε αυτόν τον περιηγητή, εδώ με μία CPU. Δεν έχει ακόμη πρόσβαση στο διαδίκτυο.", "desktop.unkernel_open_tab": "Άνοιγμα σε δική του καρτέλα", "desktop.unkernel_open_tab_title": "Τερματίζει το Linux σε αυτό το παράθυρο και το ξεκινά σε δική του καρτέλα, με πολλές CPU.", "desktop.unkernel_disk_busy": "Το Linux τρέχει ήδη σε άλλη καρτέλα αυτού του περιηγητή. Ο δίσκος δεδομένων του λειτουργεί μόνο σε ένα σημείο: κλείσε εκείνη την καρτέλα και άνοιξε ξανά αυτό το παράθυρο.", "desktop.unkernel_no_jspi_title": "Αυτός ο περιηγητής δεν μπορεί να εκτελέσει το Linux", "desktop.unkernel_no_jspi": "Του λείπει η εναλλαγή στοίβας WebAssembly (JSPI). Χρησιμοποίησε Chrome ή Edge 137 ή νεότερο, Firefox 153 ή νεότερο, ή Safari 27 ή νεότερο.", "desktop.unkernel_in_tab_title": "Το Linux τρέχει σε δική του καρτέλα", "desktop.unkernel_in_tab": "Εκεί έχει πολλές CPU. Κλείσε εκείνη την καρτέλα πριν ξεκινήσεις ξανά το Linux εδώ.", "desktop.unkernel_reload": "Νέα εκκίνηση εδώ"},
             "hi": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "इस ब्राउज़र में चलने वाला Linux, यहाँ एक CPU पर। इसे अभी इंटरनेट नहीं मिलता।", "desktop.unkernel_open_tab": "अलग टैब में खोलें", "desktop.unkernel_open_tab_title": "इस विंडो में Linux को बंद करता है और उसे कई CPU वाले अलग टैब में शुरू करता है।", "desktop.unkernel_disk_busy": "Linux इस ब्राउज़र के दूसरे टैब में पहले से चल रहा है। उसकी डेटा डिस्क एक ही जगह काम करती है: वह टैब बंद करें, फिर यह विंडो दोबारा खोलें।", "desktop.unkernel_no_jspi_title": "यह ब्राउज़र Linux नहीं चला सकता", "desktop.unkernel_no_jspi": "इसमें WebAssembly स्टैक स्विचिंग (JSPI) नहीं है। Chrome या Edge 137 या नया, Firefox 153 या नया, या Safari 27 या नया इस्तेमाल करें।", "desktop.unkernel_in_tab_title": "Linux अपने अलग टैब में चल रहा है", "desktop.unkernel_in_tab": "वहाँ उसके पास कई CPU हैं। यहाँ Linux दोबारा शुरू करने से पहले वह टैब बंद करें।", "desktop.unkernel_reload": "यहाँ फिर से शुरू करें"},
             "ja": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "このブラウザーで動く Linux です。ここでは CPU 1 個で動きます。まだインターネットには接続できません。", "desktop.unkernel_open_tab": "専用タブで開く", "desktop.unkernel_open_tab_title": "このウィンドウの Linux を終了し、複数の CPU を使える専用タブで起動します。", "desktop.unkernel_disk_busy": "Linux はこのブラウザーの別のタブですでに動いています。データディスクは 1 か所でしか使えません。そのタブを閉じてから、このウィンドウを開き直してください。", "desktop.unkernel_no_jspi_title": "このブラウザーでは Linux を実行できません", "desktop.unkernel_no_jspi": "WebAssembly のスタック切り替え (JSPI) に対応していません。Chrome または Edge 137 以降、Firefox 153 以降、Safari 27 以降を使ってください。", "desktop.unkernel_in_tab_title": "Linux は専用タブで動いています", "desktop.unkernel_in_tab": "そちらでは複数の CPU を使えます。ここで Linux を再び起動する前に、そのタブを閉じてください。", "desktop.unkernel_reload": "ここで再び起動"},
             "zh": {"desktop.app_unkernel": "Linux (unkernel)", "desktop.unkernel_window_note": "在此浏览器中运行的 Linux，这里只使用一个 CPU。暂时无法访问互联网。", "desktop.unkernel_open_tab": "在独立标签页中打开", "desktop.unkernel_open_tab_title": "结束此窗口中的 Linux，并在拥有多个 CPU 的独立标签页中启动它。", "desktop.unkernel_disk_busy": "Linux 已在此浏览器的另一个标签页中运行。它的数据盘只能在一处使用：请关闭那个标签页，然后重新打开此窗口。", "desktop.unkernel_no_jspi_title": "此浏览器无法运行 Linux", "desktop.unkernel_no_jspi": "它缺少 WebAssembly 栈切换（JSPI）。请使用 Chrome 或 Edge 137 及以上、Firefox 153 及以上或 Safari 27 及以上版本。", "desktop.unkernel_in_tab_title": "Linux 正在独立标签页中运行", "desktop.unkernel_in_tab": "在那里它可以使用多个 CPU。在此处再次启动 Linux 之前，请先关闭那个标签页。", "desktop.unkernel_reload": "在此处重新启动"}
           }
         }
       ]
     }
     ```
     Insert: `node C:\disposable\unkernel\insert-locale-keys.mjs C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel C:\disposable\unkernel\desktop-keys.json`. Expected: 16 lines `ui\lang\desktop\<lang>.json: +10`.
  7. Bundle: `npm run build:ui`, then `npm run check:ui`. Expected: exit 0, no drift.
- [ ] **Run again:**
  ```powershell
  go test ./internal/desktop -run '(?i)(BuiltinUnkernelApp|Categor)' -count=1
  go test ./ui -run '(?i)(DesktopUnkernelRegistration|DesktopBuiltinAppNamesExistInAllLanguages|DesktopUsedI18nKeysExistInAllLanguages|DesktopAppMaterialsAdoptedByApps|VirtualDesktopFirstPartyJSFilesStayBelowLineBudget|DesktopAppIconMarkupCallsPassAnExplicitSize|ShippedWebAssetsLoadNothingExternal)' -count=1 -v
  ```
  Expected: `ok` and seven `--- PASS` lines in `./ui`.
- [ ] **Commit:** detect-changes, then stage the files of this task (`git add -- internal/desktop/types.go internal/desktop/unkernel_app_test.go ui/js/desktop/apps/unkernel.js ui/css/desktop-app-unkernel.css ui/img/desktop-icons/unkernel.svg ui/desktop_unkernel_registration_test.go ui/js/desktop/core ui/js/desktop/bundles/main.bundle.js ui/lang/desktop`), then `git commit -m "feat(unkernel): desktop app Linux (unkernel) in 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
- [ ] **Review R3.** Fixes go in a follow-up commit.

### Task 9: Browser smoke test

**Files:** create `ui/desktop_unkernel_browser_test.go`. maker-agent writes it; test-agent runs it.

This task tests behaviour built in Tasks 3, 5 and 8, so it has no red step. A failure is a defect in those tasks; route it to debug-agent. The browser test covers the window only; the tab path ("Open in own tab") is checked by hand in the manual checklist (Task 12).

- [ ] **Write the test:**
  ```go
  package ui

  import (
  	"net/http"
  	"os"
  	"path/filepath"
  	"testing"
  	"time"

  	"aurago/internal/unkernel"
  )

  const unkernelFrameAllow = "display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth"

  // TestDesktopUnkernelBootsAlpineBrowser opens Linux (unkernel) in the real Desktop shell and waits for Alpine's shell
  // prompt in its window. The page and its release files are the vendored ones (ui/unkernel), served by
  // internal/unkernel with the isolation headers and the page CSP; the guest has no network (Stage 1).
  // Needs Chrome with JSPI (137 or newer) and AURAGO_RUN_BROWSER_SMOKE=1.
  func TestDesktopUnkernelBootsAlpineBrowser(t *testing.T) {
  	requirePrecisionBrowserSmoke(t)
  	if _, err := os.Stat(filepath.Join("unkernel", "index.html")); err != nil {
  		t.Skipf("the vendored unkernel page is missing (node scripts/unkernel/vendor.mjs): %v", err)
  	}
  	page := desktopAuditBrowserWith(t, map[string]http.Handler{
  		unkernel.Prefix: unkernel.NewHandler(unkernel.Options{Files: os.DirFS("unkernel")}),
  	}, nil).CancelTimeout().Timeout(5 * time.Minute)

  	// The page reads its saved settings from this origin's localStorage: boot Alpine (small) instead of Debian.
  	page.MustEval(`()=>{localStorage.setItem('kw.settings',JSON.stringify({distro:'alpine'}));auditTest.openApp('unkernel')}`)
  	page.MustWait(`()=>!!document.querySelector('.uk-frame')`)
  	want := "/unkernel/?worker=1&net=0|" + unkernelFrameAllow + "|false"
  	if got := page.MustEval(`()=>{const f=document.querySelector('.uk-frame');return [f.getAttribute('src'),f.getAttribute('allow'),f.hasAttribute('sandbox')].join('|')}`).Str(); got != want {
  		t.Fatalf("frame = %q, want %q", got, want)
  	}

  	// Same origin: the desktop page reads the frame's window directly.
  	page.MustWait(`()=>{const w=document.querySelector('.uk-frame')?.contentWindow;const s=w&&w.KW&&typeof w.KW.screenText==='function'?w.KW.screenText():'';return /⇒\s*$/m.test(s)&&w.document.getElementById('app')?.dataset.state==='running'}`)
  	page.MustWait(`()=>document.querySelector('.uk-frame').contentWindow.navigator.serviceWorker.getRegistrations().then(rs=>rs.some(r=>new URL(r.scope).pathname==='/unkernel/vm/'))`)
  	facts := page.MustEval(`async()=>{const w=document.querySelector('.uk-frame').contentWindow;const c=w.KW.config;const rs=await w.navigator.serviceWorker.getRegistrations();const scope=rs.map(r=>new URL(r.scope).pathname).find(p=>p==='/unkernel/vm/')||'';return [w.crossOriginIsolated,c.worker,c.net,c.distro?c.distro.name:'none',scope,w.KW.errors.filter(e=>e.fatal).length].join('|')}`).Str()
  	if facts != "false|true|false|alpine|/unkernel/vm/|0" {
  		t.Fatalf("page facts (isolated|worker|net|guest|service worker scope|fatal errors) = %s", facts)
  	}

  	page.MustEval(`()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='unkernel');return auditTest.closeWindow(w.id)}`)
  	page.MustWait(`()=>!document.querySelector('.uk-frame')`)
  	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
  		t.Fatalf("desktop errors: %s", got)
  	}
  }
  ```
  If F7 reported facts other than `false|true|false|alpine|/unkernel/vm/|0` for a documented reason, align the expectation and say why in a comment. If F10 needed Chrome flags, pass them through the `tweak` argument.
- [ ] **Run:**
  ```powershell
  $env:GOTMPDIR='C:\tmp\go-build'; $env:AURAGO_RUN_BROWSER_SMOKE='1'
  go test ./ui -run '^TestDesktopUnkernelBootsAlpineBrowser$' -count=1 -timeout 15m -v
  Remove-Item Env:AURAGO_RUN_BROWSER_SMOKE
  ```
  Expected: `--- PASS: TestDesktopUnkernelBootsAlpineBrowser` and `ok`. Without the variable it SKIPs.
- [ ] **Commit:** detect-changes, then `git add -- ui/desktop_unkernel_browser_test.go`, then `git commit -m "test(unkernel): boot Alpine in the desktop window (rod smoke)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 10: Licences

**Batch C** (Tasks 10 and 11; docs-agent; review R4 = reader-agent, light).

**Files:** modify `licences/THIRD_PARTY_LIBRARIES.md` (before `:249`, after `:426`), `licences/UEBERSICHT.md` (after `:123`, after `:162`), `licences/THIRD_PARTY_NOTICES.md` (after `:49`), `licences/AGENTS.md` (after `:23`).

- [ ] **Failing check (PowerShell):** `Select-String -Path licences\THIRD_PARTY_LIBRARIES.md, licences\UEBERSICHT.md, licences\THIRD_PARTY_NOTICES.md, licences\AGENTS.md -Pattern 'unkernel' -List | Measure-Object | ForEach-Object Count`. Expected: `0`.
- [ ] **`licences/THIRD_PARTY_LIBRARIES.md`, before the `---` at line 249**, insert:
  ```markdown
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

  ```
  **After line 426** (the C64 row) insert:
  ```markdown
  | unkernel kernel bundles: Linux 7.3.4 with unkernel's `arch/wasm` and kwemu, BusyBox in the base system | GPL-2.0-only (unkernel's own parts GPL-2.0-or-later) | Browser Linux, `ui/unkernel/release/v0.3.0-261130-3ef745b/unkernel-up.wasm.gz`, `unkernel-smp.wasm.gz`; licence `ui/unkernel/LICENSE`; sources `ui/unkernel/SOURCES.md` and `ui/unkernel/unkernel-3ef745b6d1bb-source.tar.gz` |
  | BusyBox 1.37.0 (Alpine `busybox-static` 1.37.0-r31) | GPL-2.0-only | Browser Linux, base initramfs inside the kernel bundles; source at busybox.net and Alpine aports 3.24-stable (`ui/unkernel/SOURCES.md`) |
  | unkernel GL renderer (virglrenderer 1.3.0 with unkernel glue) and Vulkan translator (naga) | GPL-2.0-or-later as a whole; parts MIT, Apache-2.0, BSD-3-Clause (`ui/unkernel/THIRD-PARTY.md`) | Browser Linux, `virgl.mjs`, `virgl.wasm`, `kwvk-naga.wasm.gz` |
  | Alpine Linux 3.24 and Debian 13 guest images | each package under its own licence (GPL family among them) | Browser Linux, `alpine.erofs`, `debian.erofs`; sources per `ui/unkernel/SOURCES.md` |
  | wland (page bundle; relay `wlandr` in the Debian image) | MPL-2.0 AND MIT | Browser Linux and Debian image |
  ```
- [ ] **`licences/UEBERSICHT.md`.**
  - After line 123 (Emularity):
    ```markdown
    | unkernel v0.3.0-261130-3ef745b | GPL-2.0-only (Linux-Kernel, BusyBox), GPL-2.0-or-later (GL- und Vulkan-Module), Distro-Pakete unter eigenen Lizenzen; Seite und SDK MIT | Browser-Linux im Desktop. Ausgeliefert in `ui/unkernel/` mit `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, `licenses.md`, `SOURCES.md` und dem Quellarchiv des gepinnten Commits (`unkernel-3ef745b6d1bb-source.tar.gz`). Text: `texts/GPL-2.0-only.txt`. Ob dieses Quellangebot für die GPL-2.0-Binärdateien reicht, entscheidet noch der Projektinhaber. |
    ```
  - After line 162 (Retro Games; the number is 163 after the first insert):
    ```markdown
    | Linux (unkernel) | unkernel v0.3.0-261130-3ef745b: Seite (React 19.3.1, wterm 0.5.10, wland, Geist-Schriften, Tailwind CSS), Kernel-Bundles, GL- und Vulkan-Module, Alpine- und Debian-Abbilder | MIT (Seite), Apache-2.0 (wterm), MPL-2.0 AND MIT (wland), OFL-1.1 (Geist); GPL-2.0-only (Kernel, BusyBox), GPL-2.0-or-later (GL, Vulkan); Distro-Pakete eigene Lizenzen |
    ```
- [ ] **`licences/THIRD_PARTY_NOTICES.md`, after line 49** (before `## Storymaker renderer`):
  ```markdown

  ## Browser Linux (unkernel)

  The Linux (unkernel) desktop app ships unkernel `v0.3.0-261130-3ef745b` (commit
  `3ef745b6d1bbe3c0af1f96cb0ed5591bf7ea2d56`, https://github.com/pithings/unkernel,
  Copyright (C) 2026 Pooya Parsa and contributors) in `ui/unkernel/`. The page and
  SDK are MIT; AuraGo builds the page with the patches in `scripts/unkernel/patches/`
  (added 2026-12-01, MIT). The release files ship unchanged: the kernel bundles
  (Linux 7.3.4 and BusyBox 1.37.0, GPL-2.0-only), the GL renderer and the Vulkan
  translator (GPL-2.0-or-later as a whole) and the Alpine Linux 3.24 and Debian 13
  images (each package under its own licence). They run in the user's browser;
  nothing of them is linked into the Go binaries. Upstream's notices travel in
  `ui/unkernel/THIRD-PARTY.md`, the page bundle's in `ui/unkernel/licenses.md`, the
  licence texts in `ui/unkernel/LICENSE` and `LICENSE-MIT`. The source of the pinned
  commit is `ui/unkernel/unkernel-3ef745b6d1bb-source.tar.gz`, and
  `ui/unkernel/SOURCES.md` names the Linux, BusyBox, virglrenderer, Alpine and
  Debian sources. The GPL-2.0 text is [GPL-2.0-only](texts/GPL-2.0-only.txt).
  ```
- [ ] **`licences/AGENTS.md`, after line 23** (the Strudel bullet):
  ```markdown
  - The browser Linux (unkernel) in `ui/unkernel/` is a browser dependency, not a Go-linked module: page and SDK MIT, kernel bundles GPL-2.0-only, GL and Vulkan modules GPL-2.0-or-later, distro images per package. `scripts/unkernel/vendor.mjs` writes the shipped `LICENSE`, `LICENSE-MIT`, `THIRD-PARTY.md`, `licenses.md`, `SOURCES.md` and the source archive of the pinned commit; keep `THIRD_PARTY_LIBRARIES.md` §3 and §9, the two `UEBERSICHT.md` rows and the `THIRD_PARTY_NOTICES.md` section in step with `scripts/unkernel/pin.json`. Whether this source offer suffices for the GPL-2.0 binaries is an open decision of the project owner.
  ```
- [ ] **Run again:** the same `Select-String` count prints `4`. Also `$env:GOTMPDIR='C:\tmp\go-build'; go test ./internal/audit -run '(?i)(WhatsAppLicenseNoticesStayAligned|LocalWikipedia.*Licen|PersonDetection)' -count=1` → `ok`.
- [ ] **Commit:** detect-changes, then `git add -- licences/THIRD_PARTY_LIBRARIES.md licences/UEBERSICHT.md licences/THIRD_PARTY_NOTICES.md licences/AGENTS.md`, then `git commit -m "docs(licences): browser Linux (unkernel)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 11: Documentation

**Batch C.**

**Files:**
- Create `documentation/unkernel.md`, `internal/unkernel/AGENTS.md`.
- Modify `AGENTS.md:271`, `internal/server/AGENTS.md:503`, `ui/js/desktop/apps/AGENTS.md` (append after `:7609`), `documentation/manuals/en/04-webui.md:277`, `documentation/manuals/de/04-webui.md:278`.

- [ ] **Failing check:**
  - `Test-Path documentation\unkernel.md, internal\unkernel\AGENTS.md` prints `False False`.
  - `Select-String -Path AGENTS.md, internal\server\AGENTS.md, ui\js\desktop\apps\AGENTS.md, documentation\manuals\en\04-webui.md, documentation\manuals\de\04-webui.md -Pattern 'unkernel' -List | Measure-Object | ForEach-Object Count` prints `0`.
- [ ] **Write `documentation/unkernel.md`:**
  ````markdown
  # Linux in the browser (unkernel)

  The desktop app **Linux (unkernel)** runs a real Linux in your browser. [unkernel](https://github.com/pithings/unkernel) is the Linux kernel compiled to WebAssembly, with Alpine or Debian on top and a desktop of its own. AuraGo ships the page and every file it needs; the Linux runs in the browser that opens it, not on the AuraGo server.

  This version has no network in the guest: no `apk add`, no `apt install`. Later versions route the guest's internet through AuraGo and connect it to the agent.

  ## Open it

  - **In a window:** Start menu, category Development, *Linux (unkernel)*. In the window the Linux runs on one CPU in a Web Worker, so the desktop stays responsive.
  - **In its own tab:** *Open in own tab* ends the Linux in the window and opens it in a tab of its own. That tab is cross-origin isolated and uses several CPUs. The window then offers *Start here again*; close the tab first, because the data disk works in one place at a time.
  - **Distro:** Debian with its desktop starts by default. Alpine is smaller and boots faster; choose it with the page's Distro setting.

  Browser requirements:

  - WebAssembly stack switching (JSPI): Chrome or Edge 137+, Firefox 153+, Safari 27+. Without it the window says so instead of starting.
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
  - Every response carries `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`, `Cross-Origin-Resource-Policy: same-origin` and the page's own Content-Security-Policy, which allows connections only to AuraGo's origin.
  - Kernels (`*.wasm.gz`) and distro images (`*.erofs`) are the pinned release files under `/unkernel/release/<tag>/`. They go out byte for byte, with Range support and a year-long immutable cache.
  - `/unkernel/vm/…` belongs to the page's service worker (the guest preview). The server only answers it with an explanation when that worker is not active.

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
  - The guest preview (a web server in the guest, shown through the page's service worker) runs the guest's HTML on AuraGo's origin, with your AuraGo session. Open previews only of content you trust.
  - The page is pinned, checked-in code on AuraGo's origin. It changes only through `scripts/unkernel/vendor.mjs` and a reviewed commit.
  - The window lets the page ask for camera, microphone, screen capture, clipboard, serial, USB and Bluetooth; the browser asks you before any of them is used.

  ## Troubleshooting

  | Symptom | Cause and fix |
  | --- | --- |
  | `/unkernel/` answers 503 "web resources unavailable" | The web asset set is missing or older than this AuraGo: install the matching asset set and restart. |
  | `/unkernel/` answers 403 | `unkernel.enabled` is off. |
  | The window says the browser cannot run the Linux | No JSPI: update the browser (Chrome/Edge 137+, Firefox 153+, Safari 27+). |
  | The window says the Linux already runs in another tab | Close that tab or the other window, then *Start here again*. |
  | Only one CPU in the tab | The page is not cross-origin isolated: open AuraGo over HTTPS or localhost. |
  ````
- [ ] **Write `internal/unkernel/AGENTS.md`:**
  ```markdown
  # Browser Linux (unkernel) - Child DOX Contract

  ## Purpose

  Serves the vendored unkernel page (a Linux kernel compiled to WebAssembly, https://github.com/pithings/unkernel) at `/unkernel/`. The Linux runs in the user's browser; this package only answers with files from `ui/unkernel/` and the headers the page needs. Design: `plans/2026-12-01-unkernel-design.md`; Stage 1 plan: `plans/2026-12-01-unkernel-stage1-hosting.md`.

  ## Ownership

  - `handler.go`: `NewHandler`, the `/unkernel/` serving rules. `csp.go`: the page CSP and the sources of its inline code.
  - Wiring elsewhere: `internal/server/unkernel_routes.go` (route, `unkernel.enabled`), `internal/server/bluetooth_live.go` (capability `unkernel`), `internal/server/gzip_middleware.go` (skips the whole `/unkernel/` tree), `internal/config/unkernel.go`.
  - `scripts/unkernel/` (vendor.mjs, pin.json, patches) writes `ui/unkernel/`; never edit files there by hand.

  ## Local Contracts

  - Every response under `/unkernel/` replaces the main UI's headers: COOP `same-origin`, COEP `require-corp`, CORP `same-origin`, `X-Frame-Options: SAMEORIGIN`, the page CSP (`Policy`), no `Permissions-Policy` (the desktop iframe's `allow` list delegates the features), no `Pragma`.
  - The CSP hashes the inline scripts and inline event handlers of the served `index.html` once per process (`InlineScriptSources`, `'unsafe-hashes'` only for handlers). `connect-src 'self'` keeps every fetch on AuraGo's origin; keep `frame-ancestors 'self'`. Change `policyDirectives` only with a new measurement.
  - Files: `fs.ValidPath` names, regular files only, content type from the fixed `contentTypes` table (never sniffed, never the OS registry). `http.ServeContent` with a strong ETag (size and modification time): `.erofs` images answer Range with 206 and one ETag on 200, 206 and 304.
  - Caching: `release/` and `assets/` are `private, max-age=31536000, immutable`; everything else `private, no-cache`.
  - Every file under `/unkernel/` leaves byte-exact: the gzip middleware skips the whole tree, and `.wasm.gz` answers without `Content-Encoding`.
  - `vm` and `vm/…` answer 503 with an explanation: the guest preview lives in the page's service worker (scope `/unkernel/vm/`), never on the server.
  - Missing asset set: 503 with `webassets.ErrUnavailable`'s message. `unkernel.enabled` off: 403. Methods other than GET and HEAD: 405. A session is required (generic auth; no bypass entry).
  - Every extension of the `ui/unkernel` root in `assets/web-assets.json` has a `contentTypes` entry (`TestEveryShippedExtensionHasAContentType`).

  ## Work Guidance

  - Updating unkernel: `documentation/unkernel.md`, "Updating unkernel". New files under `ui/unkernel/` need `git add -f`; `.gitattributes` keeps them binary-exact.
  - The page shares AuraGo's origin: its service worker, `localStorage` keys `kw.*`, the OPFS/IndexedDB data disk and Web Lock `kwdisk:kwdata-v1` live next to AuraGo's. Patch 0001 keeps the page's service worker off scope `/` (AuraGo's `/sw.js`).
  - Guest previews run guest HTML on AuraGo's origin (upstream: "trusted content only"). Widening anything here needs the user's decision recorded in the Stage 1 plan's open items.

  ## Verification

  - `go test ./internal/unkernel -count=1`
  - `go test ./internal/server -run '(?i)(Unkernel|GzipMiddlewareSkipsUnkernel)' -count=1` (GOTMPDIR on C:)
  - `node scripts/unkernel/vendor.mjs --check`
  - Browser: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopUnkernelBootsAlpineBrowser$' -count=1 -timeout 15m`

  ## Child DOX Index

  None.
  ```
- [ ] **Root `AGENTS.md`, after line 271** (Local Wikipedia Contract):
  ```markdown
  | Browser Linux (unkernel) | `internal/unkernel/AGENTS.md`, `ui/js/desktop/apps/AGENTS.md`, `internal/server/AGENTS.md` | Vendored unkernel page (`scripts/unkernel/`, `ui/unkernel/`, patch set and pin), `/unkernel/` serving rules (isolation headers, own CSP, Range, caching, 503/403), config `unkernel`, Desktop app `unkernel`; operator guide `documentation/unkernel.md`; design `plans/2026-12-01-unkernel-design.md`. |
  ```
- [ ] **`internal/server/AGENTS.md`, after line 503** (ECalc catalog API):
  ```markdown

  ### Browser Linux (unkernel) route

  - `/unkernel/` (`unkernel_routes.go`, `registerUnkernelRoutes` in `registerUIRoutes` before the recovery check) serves `ui/unkernel/` from the web asset set through `internal/unkernel`, whose `AGENTS.md` owns the header, CSP, Range and caching rules. Session auth is the generic one; `unkernel.enabled` (read per request from `ConfigSnapshot`) off answers 403; a missing asset set 503. The handler replaces what `securityHeadersMiddleware` and the auth middleware set before it (CSP, `X-Frame-Options`, `Permissions-Policy`, `Cache-Control`, `Pragma`). `gzipRequestEligible` skips `/unkernel/release/`. The desktop capability `unkernel` needs `unkernel.enabled` and `virtual_desktop.enabled`. Route contract: `/unkernel/`, GET/HEAD, `session`. Verify `go test ./internal/server -run '(?i)(Unkernel|GzipMiddlewareSkipsUnkernel)' -count=1` and `go test ./internal/audit -run Manifest`.
  ```
- [ ] **`ui/js/desktop/apps/AGENTS.md`, appended at the end:**
  ```markdown

  ## Linux (unkernel)

  - `unkernel.js` (`window.UnkernelApp`, styles `css/desktop-app-unkernel.css`, prefix `uk-`) shows the vendored page `/unkernel/?worker=1&net=0` in an iframe with the allow list `display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth` and no `sandbox` attribute (the page needs its origin: service worker, OPFS, Web Locks). In the window the page is not cross-origin isolated and runs one CPU in a Web Worker.
  - "Open in own tab" removes the iframe first (that frees the data disk lock `kwdisk:kwdata-v1`), then waits at most 1 s for the old page to release the lock, and opens `/unkernel/?net=0` with `noopener` inside the click's user activation, so popup blockers allow it; the window then offers "Start here again".
  - Before the iframe the window checks JSPI (`WebAssembly.Suspending`, `WebAssembly.promising`) and shows a hint instead; a held disk lock (`navigator.locks.query()`) adds a hint above the frame.
  - `net=0` is Stage 1 only: Stage 2 (Wisp through AuraGo) removes it from both URLs and rewrites `desktop.unkernel_window_note` in all 16 locales.
  - Gated by the desktop capability `unkernel`, skipped by session restore (`SESSION_SKIP_APP_IDS`), singleton window. Closing the window stops the Linux at once; users run `sync` first (`documentation/unkernel.md`).
  - Tests: `ui/desktop_unkernel_registration_test.go`, `internal/desktop/unkernel_app_test.go`, browser `ui/desktop_unkernel_browser_test.go`.
  ```
- [ ] **Manual rows.**
  - `documentation/manuals/en/04-webui.md`, after line 277 (Retro Games):
    ```markdown
    | **Linux (unkernel)** | A real Linux (Alpine or Debian) that runs in your browser: a kernel compiled to WebAssembly with its own desktop, in a window (one CPU) or in a tab of its own (several CPUs). No internet access in the guest yet ([Linux (unkernel)](../../unkernel.md)) |
    ```
  - `documentation/manuals/de/04-webui.md`, after line 278 (Retro Games):
    ```markdown
    | **Linux (unkernel)** | Ein echtes Linux (Alpine oder Debian), das im Browser läuft: ein nach WebAssembly übersetzter Kernel mit eigenem Desktop, im Fenster (eine CPU) oder in einem eigenen Tab (mehrere CPUs). Der Gast hat noch keinen Internetzugang ([Linux (unkernel)](../../unkernel.md)) |
    ```
- [ ] **Run again:** the `Test-Path` call prints `True True`, the `Select-String` count prints `5`, and `go test ./internal/audit -run '(?i)(DocumentationLinksResolve|DesktopFeature)' -count=1` → `ok`.
- [ ] **Root AGENTS.md trap.** If Task 0 saw `h AGENTS.md`, the worktree edit is still fine (a new worktree has its own index). Task 12 protects the main checkout's local copy.
- [ ] **Commit:** detect-changes, then:
  ```powershell
  git add -- documentation/unkernel.md AGENTS.md internal/server/AGENTS.md ui/js/desktop/apps/AGENTS.md documentation/manuals/en/04-webui.md documentation/manuals/de/04-webui.md
  git add -f -- internal/unkernel/AGENTS.md
  git commit -m "docs(unkernel): operator guide, DOX contracts and manual rows" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```
- [ ] **Review R4** (reader-agent): one pass over Tasks 10 and 11.

### Task 12: Final verification and landing (controller)

**Files:** none new.

- [ ] **Targeted suite** (test-agent; PowerShell, worktree root):
  ```powershell
  $env:GOTMPDIR='C:\tmp\go-build'
  go vet ./internal/unkernel ./internal/server ./internal/config ./internal/desktop
  go test ./internal/unkernel ./internal/config ./internal/desktop -count=1
  go test ./internal/server -run '(?i)(Unkernel|GzipMiddleware|RetroGamesCapability|DashboardTemplate)' -count=1
  go test ./internal/audit -run '(?i)(Manifest|DocumentationLinksResolve)' -count=1
  go test ./ui -run '(?i)(Unkernel|ShippedWebAssetsLoadNothingExternal|UIAvoidsCookieConsentClassPrefix|DesktopBuiltinAppNamesExistInAllLanguages|DesktopUsedI18nKeysExistInAllLanguages|DesktopAppMaterialsAdoptedByApps|LineBudget)' -count=1
  node scripts/unkernel/vendor.mjs --check
  npm run check:ui
  ```
  Expected: every line `ok`, `check ok: …`, `check:ui` exit 0.
- [ ] **One smoke run** (Task 9 command) → PASS.
- [ ] **Asset set dry run.** Needs about 3.5 GB free on C:; delete afterwards.
  ```powershell
  go run ./cmd/assetpack -out C:\disposable\unkernel-assetpack\out -stage C:\disposable\unkernel-assetpack\stage
  ```
  Expected: `Assets <id>: <N> files, <raw> MB raw, <archive> MB archive` with:
  - archive below 1610 MB (1536 MiB);
  - raw below 2147 MB;
  - N below 25000.

  Record the numbers for the user, then `Remove-Item -Recurse -Force C:\disposable\unkernel-assetpack`.
- [ ] **detect-changes** over the branch: `node $gn detect-changes --scope compare --base-ref main --repo .`. Report the touched processes.
- [ ] **Rebase and overlap check** (PowerShell):
  ```powershell
  $main = 'C:\Users\Andi\Documents\repo\AuraGo'
  git -C $main\.worktrees\unkernel rebase main
  $changed = git -C $main diff --name-only main...feat/unkernel
  $dirty = git -C $main status --porcelain | ForEach-Object { $_.Substring(3) }
  Compare-Object $changed $dirty -IncludeEqual -ExcludeDifferent
  ```
  Expected: no output (no overlap). If the rebase moved `main`, re-run the targeted suite lines for the packages whose files changed.
- [ ] **Root AGENTS.md trap.** If `git -C $main ls-files -v AGENTS.md` starts with `h`:
  1. Run `git -C $main show HEAD:AGENTS.md > C:\disposable\unkernel\AGENTS.head.md`.
  2. Compare `(Get-FileHash C:\disposable\unkernel\AGENTS.head.md).Hash` with `(Get-FileHash $main\AGENTS.md).Hash`.
  3. If they differ (foreign local edits hidden by the flag), copy `$main\AGENTS.md` to `C:\disposable\unkernel\AGENTS.main-local.md` before merging.
  4. After the merge, put that copy back with the new row added by hand at the same place (after the Local Wikipedia row), so the foreign edits survive.
  5. Tell the user.
- [ ] **Land:** `git -C $main merge --ff-only --no-overwrite-ignore feat/unkernel`. Expected: `Fast-forward`.
- [ ] **Do not push.** Hand back to the user with:
  - the commit list;
  - the asset numbers;
  - the open items below;
  - the demo checklist for aurago-test: deploy, open the desktop, *Linux (unkernel)* boots the Debian desktop without network in the window, *Open in own tab* uses several CPUs, toggle `unkernel.enabled` off and see 403.
- [ ] **Cleanup:** after the user confirms, `git worktree remove .worktrees/unkernel`, then `git -C C:\disposable\unkernel-spike\src worktree remove --force C:\disposable\unkernel-patch-fresh` (Task 2 Step 2 registered that worktree in the spike clone), then delete `C:\disposable\ukw` and `C:\disposable\unkernel-spike`.

## Risks

**Build and vendoring**
- **Windows build of the upstream page** (pnpm on Windows, long paths, Nitro nightly). Mitigation: short `--work C:\disposable\ukw`, `core.longpaths`, the container or WSL fallback in Task 3; F1 tells early.
- **Nitro output layout** (page root, or `index.html` rendered by the server instead of written). `findPageRoot` and `renderedIndex` cover both; F2 confirms.

**Page behaviour and serving**
- **Inline code and CSP.** Upstream `index.html` has two inline scripts and one inline handler (`onclick="location.reload()"`). The handler is covered by `'unsafe-hashes'` plus its hash. Code paths the spike does not exercise (sound worklets, GL, data: URLs that Vite inlines) can still violate the CSP. Mitigation: F5, and the Stage 1 demo tries Debian and sound; violations show in the browser console.
- **AuraGo's own service worker** (scope `/`) controls `/unkernel/` documents. It only answers `?v=` requests (`ui/sw.js:20`), so unkernel requests pass through. Patch 0001 stops the page from unregistering it.
- **ETag from modification time:** a re-extracted asset set changes ETags and causes one-time re-downloads. Release files are immutable-cached anyway.
- **Guest preview on AuraGo's origin:** the preview and desktop iframes have no `sandbox` and are same-origin with AuraGo, so HTML that a guest web server serves through the preview (`/unkernel/vm/`) runs as AuraGo itself: through `parent` and `top` it reaches the AuraGo window and every AuraGo API the signed-in user can call, with the SameSite=Strict session cookie. That breaks the guest/AuraGo boundary in design §12. Stage 1 has no guest network, no shared folder and no agent access, so only the user can put content there; the vmId is 16 random bytes, and SameSite=Strict keeps the session out of cross-site frames. Stage 2 (Wisp/apt, `/mnt/aurago`, the `aurago` command) changes this. Accepted for Stage 1 as option (a) on 2026-12-02; the decision is due before Stage 2. See open item 3.

**Data and network**
- **Shared origin storage:** the data disk counts against AuraGo's quota, and clearing site data wipes both.
- **Abrupt stop:** closing the window or using "Open in own tab" stops the guest at once, so unsynced writes are lost. This is documented; Stage 2 can call `KW.sync` before teardown.
- **Plain-HTTP LAN installs:** no isolation, no service worker, no OPFS; one CPU in IndexedDB mode only. This is documented.

**Size and opt-in tests**
- **Asset set and image size:** about +95 MB raw. The archive goes from about 1.21 GB to about 1.30 GB of the 1.5 GiB limit. The Docker image grows about 91 MB, and CI checkouts get heavier. Task 12 measures it.
- **The opt-in all-apps sweep** (`AURAGO_AURORA_ALL_APPS=1`) now also opens Linux (unkernel) and boots Debian; expect a slower sweep.

**Process**
- **External-asset guard:** a future upstream build could trip `TestShippedWebAssetsLoadNothingExternal`. Resolution path in Task 3, Step 5.
- **Root `AGENTS.md` assume-unchanged trap** in the main checkout: handled in Task 12.
- **Concurrent sessions** in the main checkout: only own paths are staged, plus the overlap check before the fast-forward.

## Open items for the user

1. **GPL source offer (design §11).** AuraGo now distributes GPL-2.0-only binaries: the Linux kernel, BusyBox and GPL packages inside the Debian and Alpine images. Is shipping the pinned source archive plus `SOURCES.md` pointers (kernel.org commit, BusyBox and aports, Debian snapshot) enough? Or should AuraGo also mirror the exact Debian and Alpine source packages, or give a written offer?
2. **Pushing about 100 MB of binaries.** `debian.erofs` is 77.8 MB: GitHub warns above 50 MB and rejects above 100 MB. Every unkernel update adds about 100 MB of Git history. Push as is, use Git LFS, or keep the release files out of Git and fetch them at packaging time (that would change design decision B)?
3. **Guest preview on AuraGo's origin.** The preview and desktop iframes have no `sandbox` and are same-origin with AuraGo, so HTML that a guest web server serves in the preview runs as AuraGo itself: through `parent` and `top` it can call every AuraGo API the signed-in user can, with the SameSite=Strict session cookie (upstream: "trusted content only"). Stage 1 is not exploitable from outside: the guest has no network and no shared folder, so only the user can put content there; the vmId is 16 random bytes, so a cross-site page cannot address it; SameSite=Strict keeps the session out of cross-site frames and navigations. Stage 2 changes this: content from outside reaching the guest filesystem (Wisp/apt, `/mnt/aurago`, the `aurago` command), or a reflected-XSS guest web app plus a lure that contains the vmId. The user accepted (a) for Stage 1 on 2026-12-02; the choice is due before Stage 2:
   - (a) accept and document, as done now;
   - (b) disable the preview with a patch;
   - (c) serve the page from a dedicated origin.

   **Decided on 2026-12-02 for Stage 2: (b), the preview is switched off** (design §4.2 item 5, §12; plan
   `plans/2026-12-02-unkernel-stage2-network.md`).
4. **Asset set and Docker image size:** accept about +91 MB (numbers from Task 12)?
5. **Default distro in the window.** Debian (the design's default, 78 MB, desktop on one CPU) or Alpine for the window? Stage 1 keeps upstream's Debian default.
6. **Store apps that download in the page (Stage 2).** Model files from huggingface.co, llama.cpp from github.com, ubuntu-base, k3s and filmcraft from mirror.unkernel.dev are fetched by the page itself, not by the Linux. The page CSP (`connect-src 'self'`) blocks them, so those apps cannot install in Stage 1, and nothing loads automatically. How the page may reach them (through AuraGo, or by dropping those entries) is a Stage 2 question. Patch 0002 also removes the Control Center's random-wallpaper tile (picsum photos), commit a588a4503; the patch now touches 7 files. **Decided on 2026-12-02: the page fetches every download over its Wisp connection to AuraGo, never directly** (design §4.2 item 2).

## Spec coverage

- [ ] §3 New parts:
  - [ ] `scripts/unkernel/` (Task 2)
  - [ ] `ui/unkernel/` (Task 3)
  - [ ] `internal/unkernel/` serving and its `AGENTS.md` (Tasks 5, 11)
  - [ ] `internal/server` wiring (Task 6)
  - [ ] Desktop app (Task 8)
  - [ ] the asset root (Task 3)
  - [ ] config section `unkernel.enabled` (Tasks 4, 7)
  - [ ] licences and docs (Tasks 10, 11)

  Wisp, bridge, files and the `browser_linux` tool are later stages.
- [ ] §4.1 Vendor script, all five steps. Includes `--check` without network in CI, on Linux and Windows (Tasks 2, 3).
- [ ] §4.2 Patch set, items 1 (base path) and 2 (no external reach) (Tasks 1, 2). Items 3 and 4 are Stage 2 and later.
- [ ] §4.3 Serving (Tasks 5, 6):
  - [ ] COOP, COEP and CORP on every response
  - [ ] own CSP
  - [ ] `.erofs` with Range
  - [ ] `.wasm.gz` without `Content-Encoding`
  - [ ] gzip skipped for the whole `/unkernel/` tree. This is wider than design §4.3, which only requires the release files to skip it; this keeps the strong ETag valid for every file.
  - [ ] immutable `release/`
  - [ ] 503 without the asset set
- [ ] §4.4 Desktop app (Task 8):
  - [ ] title, own SVG icon
  - [ ] iframe `?worker=1` with the `allow` list
  - [ ] "Open in own tab" (unload, then `noopener`)
  - [ ] JSPI hint
  - [ ] disk-lock hint
  - [ ] Debian default

  `net=0` is Stage 1 only.
- [ ] §10 Configuration: `enabled` only for Stage 1, in the Config UI with help in 16 languages; 403 when off (Tasks 4, 5, 7).
- [ ] §11 Licences (Tasks 3, 10):
  - [ ] the §3 page and npm rows
  - [ ] the §9 kernel, BusyBox, GL/Vulkan, distro images and wland rows
  - [ ] `ui/unkernel/` licence files, `SOURCES.md`, source tarball
  - [ ] the open decision recorded
- [ ] §12 Security: the one exception, a guest preview on AuraGo's origin (`/unkernel/vm/`), is recorded in the spec and in open item 3; the decision is open before Stage 2.
- [ ] §13 Error handling for Stage 1 (Tasks 5, 8): JSPI hint, 503, disk busy. The page reports its own errors.
- [ ] §14 Tests for Stage 1:
  - [ ] serving unit tests (Task 5)
  - [ ] the external-asset guard covering `ui/unkernel` (Task 3)
  - [ ] `vendor.mjs --check` in CI (Task 3)
  - [ ] one rod test booting Alpine in the AuraGo window (Task 9); the tab path is checked by hand (Task 12 checklist)
- [ ] §15 Stage 1:
  - [ ] the spike first, with the STOP rule (Task 1)
  - [ ] then the vendor script, patch set, checked-in build, serving, desktop app and licences (Tasks 2 to 10)
  - [ ] the Debian demo without network (Task 12 checklist)
- [ ] §16 points to verify during planning:
  - [ ] how `ui/` files are served and whether Range works: asset set via `os.Root`, `http.ServeContent` (facts a, c)
  - [ ] whether the main UI's CSP and Permissions-Policy allow the iframe and the §4.4 features: they do; the handler drops its own `Permissions-Policy` (Summary)
  - [ ] the rod Chrome version: Chrome 158, JSPI available (F9 confirms)
