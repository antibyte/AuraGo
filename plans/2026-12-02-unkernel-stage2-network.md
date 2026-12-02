# unkernel Stage 2 (Guest Network) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The browser Linux (unkernel) gets internet through AuraGo: `apk add` and `apt install` work in the guest. The guest preview is switched off, and the page fetches its own downloads only through AuraGo.

**Architecture:**
- **Wisp endpoint.** `internal/unkernel` gets a Wisp v1 server, `/api/unkernel/wisp`, built on gorilla/websocket.
- **Dial policy.** It resolves every host name itself, checks every answer with AuraGo's SSRF classification and dials only the checked addresses.
- **Status endpoint.** `/api/unkernel/status` tells the desktop window whether the network may run for this browser.
- **Config.** `unkernel.network` (`enabled`, `allow_lan`, `allowed_hosts`) is read per connection and per CONNECT, so Config UI changes apply at once.
- **Page patches.** Two more patches for the vendored page:
  - `0003-no-guest-preview` switches the guest preview off;
  - `0004-network-through-aurago` sends every page download over Wisp and renames the network texts.
  - The page is rebuilt with `scripts/unkernel/vendor.mjs`.
- **Desktop window.** It drops `net=0` when the network may run.

**Tech Stack:**
- Go 1.27.4: `net/http`, `net/netip`, `log/slog`, `github.com/gorilla/websocket` (already a direct dependency, `go.mod:39`).
- Node 24.11.1 with corepack and `pnpm@12.14.0` for the page build (Task 6 only); Node 22+ for `--check`.
- go-rod v0.116.2 with Chrome 158 (JSPI) for the browser smoke.
- Vanilla JS for the desktop window and the Config UI.
- PowerShell 7 on Windows 11; Git Bash only where a step says so.

---

## Summary

This is Stage 2 of `plans/2026-12-01-unkernel-design.md` (§15 item 2, "Internet").

Decisions of 2026-12-02, recorded in the spec before this plan:
- the guest preview is switched off (design §4.2 item 5, §12);
- the page fetches every download over its Wisp connection to AuraGo, never directly (design §4.2 item 2).

Planning also settled two security-review points (design §5, §12):
- Wisp refuses when AuraGo's login is off, unless the browser is on the AuraGo computer;
- limits: 4 connections per login and 16 in all, 32 packets of credit per stream, 16 MiB of queued guest data per connection, 30 min idle timeout.

| Task | Content | Agent |
| --- | --- | --- |
| 0 | Worktree and baseline | controller |
| 1 | Config `unkernel.network` | maker-agent |
| 2 | Wisp packets and the loopback escape hatch accessor | maker-agent |
| 3 | Dial policy | maker-agent |
| 4 | Wisp endpoint | maker-agent |
| 5 | Server wiring, status endpoint, preview path 404, route contract | maker-agent |
| R-A | Review of Tasks 1-5 | security-agent |
| 6 | Page patches 0003 and 0004, rebuild of `ui/unkernel/` | maker-agent (network) |
| 7 | Config UI and its translations | maker-agent |
| 8 | Desktop window: network gate and notes | maker-agent |
| R-B | Review of Tasks 6-8 | reader-agent |
| 9 | Browser smoke with the guest network | maker-agent, test-agent runs it |
| 10 | Documentation | docs-agent |
| 11 | Final verification and landing | controller, test-agent |

Dispatch grouping (lean): Tasks 1-3 in one maker dispatch, then Task 4, then Task 5. Tasks 7 and 8 in one dispatch.

**Pushing is left to the user**, as in Stage 1.

## Verified facts (path:line)

### AuraGo

**(a) SSRF classification (`internal/security`)**
- `ssrf.go:71`: `func IsRestrictedNetworkIP(ip net.IP) bool { return isPrivateIP(ip) }`.
- `ssrf.go:53-66` `isPrivateIP`: true unless `isStrictPublicIP` (`public_url.go:98-116`).
  - `addr.Unmap()`, then not `IsGlobalUnicast` means loopback, link-local, multicast or unspecified.
  - IPv6 must be in `2000::/3`.
  - `nonPublicURLPrefixes` (`public_url.go:15-45`) includes 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.168/16, 198.18/15, 224/4, 240/4, fc00::/7 and fe80::/10.
- `ssrf.go:90-93` `allowSSRFLoopback()` reads `AURAGO_SSRF_ALLOW_LOOPBACK` (`1` or `true`). It is unexported.
- `ssrf.go:98-104` `isAllowedPrivateIP` admits loopback only under that switch.
- `ssrf.go:174` `validatedSSRFDialTarget(ctx, addr)` is unexported and dials only the first validated address (`ssrf.go:205-209`). The nearest raw-TCP precedent is `internal/retronet/dial.go:111-127`: `security.IsRestrictedNetworkIP`, then a dial to the pinned IP.
- `fd00:ec2::254` is blocked only through fc00::/7. A LAN allow list must exclude it by name.

**(b) WebSocket precedent (Retro-Net)**
- `internal/server/desktop_retronet_ws.go`:
  - `:38-42` `websocket.Upgrader{ReadBufferSize: 4096, WriteBufferSize: 4096, CheckOrigin: desktop.SameHostWebSocketOrigin}`;
  - `:74` `conn.SetReadLimit`;
  - `:75` pong handler extends the read deadline;
  - `:102-109` single writer: `writeMu` plus `SetWriteDeadline` per write;
  - `:174-178` `WriteControl` ping;
  - `:184-190` `closeOnce`.
- `internal/desktop/ws_origin.go:9-23`: `SameHostWebSocketOrigin` refuses an empty `Origin` and compares the `Origin` host with `r.Host`.
- `go.mod:39`: gorilla/websocket is the only WebSocket library used in production code.

**(c) Auth, session, login**
- `internal/server/auth.go`:
  - `:113` cookie `aurago_session` (SameSite=Strict, `:391`).
  - `:125-140` `createSessionValue` and `signSessionValue`.
  - `:143-156` `sessionNonce(value)`: a stable per-login identity.
  - `:427-436` `IsAuthenticated(r, secret)` checks the signature, expiry and revocation.
  - `:752-761` `ClientIP(r, behindProxy)` uses the forwarded address only after `trustedProxyMiddleware` trusted the peer.
- `internal/server/auth.go:957-1081` `authMiddleware`:
  - `:964` `s.Cfg.Auth.Enabled`; login off passes everything (`:1009`).
  - `:1039-1048` bearer requests go through `validRouteBearer`.
  - `:1050-1063` the Origin/CSRF check covers unsafe methods only. A WebSocket upgrade is GET, so the handler checks `Origin` itself.
- `internal/server/homedash_routes.go:297-304` `homeDashPrincipal`: the precedent for a per-login key (session nonce only when login is on, else a shared key).
- `internal/server/desktop_handlers.go:290-303` `desktopWSAuthorizationValid`: the precedent for re-checking a WebSocket's authorization on a ticker (`:247-255`, every second).
- `internal/server/trusted_proxy.go:21`: `s.Cfg.Server.HTTPS.BehindProxy`.

**(d) Middleware and hijacking**
- Chain (`internal/server/server.go:2181`): trustedProxy → previewHost → desktopTicket → panicRecovery → gzip → accessLog → securityHeaders → auth → mux.
- `gzip_middleware.go:49-51` skips `Upgrade: websocket`.
- `server.go:2516-2522` `statusRecorder.Hijack`; `internal/httpstream/timeout.go:91-93` `Hijack`.
- Hijacked sockets are tracked and closed on shutdown (`http_drain_test.go:19`).
- `server_internal_http.go:19-21`: server read timeout 30 s, write timeout 40 min. WebSocket code re-arms its own deadlines per read and per write.

**(e) Stage 1 code this plan changes**
- `internal/server/unkernel_routes.go:18-20` `registerUnkernelRoutes` registers `/unkernel/` only; `:26-30` `unkernelEnabled` reads `ConfigSnapshot()` per request.
- `internal/server/server_routes_ui.go:704` calls it inside `registerUIRoutes`.
- `internal/unkernel/handler.go`:
  - `:127-129` `vm` and `vm/…` call `writePreviewFallback`;
  - `:195-200` `writeText` (text/plain, no-store);
  - `:202-219` `previewFallback` and `writePreviewFallback` (503 HTML).
- `internal/unkernel/handler_test.go:133` `TestSwitchMethodsAndPaths` expects 503 for `/unkernel/vm/0a1b2c/8000/`.
- `internal/config/unkernel.go:5-7` `UnkernelConfig{Enabled}`; `config.go:596-597` default on; `config_template.yaml:548-550`.
- `internal/config/unkernel_test.go:26-50` `TestUnkernelTemplateMatchesLoadDefaults` compares with `!=`. A slice field makes the struct incomparable, so the test moves to `reflect.DeepEqual`.
- `internal/config/config.go:1295` `NormalizeRuViewConfig(&cfg.RuView)` in `Load` is the precedent for a normalizer.
- `internal/audit/audit_manifests.go:196` has the `/api/` catch-all. Specific entries come before it (`/api/cyd/ws` with `ContentTypes: []string{"websocket"}`). `audit_manifests_test.go:92` requires every literal `mux.Handle(Func)` route to be covered.
- `ui/cfg/virtual_desktop.js`:
  - `:277-286` `vdCfgUnkernel` (one toggle);
  - `:121-123` `vdCfgHelpText` (missing help key falls back to `<label>_help`);
  - `:125-133` `vdCfgToggleRow`;
  - `:135-143` `vdCfgField`.
- Array precedent for the Config UI: `ui/cfg/browser_automation.js:150-151`, a textarea with `data-type="array-lines"`, parsed by `ui/js/config/state.js:173-174`.
- `ui/js/desktop/apps/unkernel.js`:
  - `:8-9` `WINDOW_URL = '/unkernel/?worker=1&net=0'`, `TAB_URL = '/unkernel/?net=0'`;
  - `:81` `allow`;
  - `:99` `window.open(TAB_URL, '_blank')`.
  The file reads no server state today.
- `ui/desktop_unkernel_registration_test.go:34-46` marker list; `ui/desktop_unkernel_browser_test.go:21-54` the Stage 1 smoke (facts `false|true|false|alpine|/unkernel/vm/|0`).
- `ui/desktop_audit_browser_test.go:36-79` `desktopAuditBrowserWith`:
  - a plain `httptest.NewServer(mux)`, so Hijack works;
  - extra handlers win over its `/api/` default;
  - it replaces `window.WebSocket` only in the desktop page, not in the unkernel frame or its worker.
- Locale anchors in all 16 languages:
  - `config.unkernel.enabled` in `ui/lang/config/common`;
  - `config.unkernel.enabled_help` in `ui/lang/config/virtual_desktop`;
  - `desktop.unkernel_tab_blocked` in `ui/lang/desktop`.
- `ui/config_unkernel_test.go:33` and `:41-43`: marker list and translation keys.
- `scripts/unkernel/pin.json:9-12`: `patches` (explicit order).
- `scripts/unkernel/vendor.mjs`:
  - `:517-522` applies `pin.patches` in order;
  - `:219-241` `--check` applies them to the shipped source archive;
  - `:34` `KW_WISP=/api/unkernel/wisp`.

### Upstream (pinned source 3ef745b; read as data)

**Wisp client (`js/core/net-wisp.ts`)**
- `:3` "NetStack backend for Wisp v1 servers". There is no INFO (0x05) and no subprotocol (`:110`, `:144`).
- `:60-62`: `RETRY_MS 5000`, `HANDSHAKE_TIMEOUT_MS 10000`, `MAX_PACKET = 64 * 1024`.
- `:7`, `:177`, `:241`: stream id and port little-endian. CONNECT payload (`:238-243`): type u8, port u16, host bytes without a length.
- `:158-162`: the first packet must be CONTINUE on stream 0; its u32 is every new TCP stream's credit (`:244`).
- `:182`: a stream CONTINUE sets that stream's credit absolutely.
- `:219` and `:229`: the client sends DATA only while credit > 0 and counts one per packet.
- The client never sends CONTINUE; CLOSE only with reason 0x02 (`:257`). It maps 0x44 to ECONNREFUSED (`:188`) and logs 0x41/0x48 on UDP once (`:189-192`).
- `js/core/net.ts:1015`: UDP CONNECTs for guest UDP except DHCP and DNS. `net.ts:1138-1141`: DNS A queries resolve to fake addresses (198.18.0.0/15) and the name goes into CONNECT (`net-wisp.ts:203`).

**Page Wisp connections**
- `web/src/net.ts:11-17`: a relative `KW_WISP` resolves on the page origin as ws:/wss:.
- One WebSocket per backend: the guest (`net.ts:37`, from the worker in worker mode), apk's index prefetch at boot with Alpine and network (`apk.ts:181`, `boot.ts:681`), and one per installer download (`download.ts:169`, `:244`).

**Network settings**
- `web/src/config.ts:660-661`: `?net=0` becomes `wisp=0`, not saved.
- `web/src/ui.ts:660`: a Reboot saves `wisp=0` when the network is off; `?net=1` does not clear it.
- Network options and texts:
  - `web/src/components/Options.tsx:399-411`: radios Wisp / "Wisp, custom servers" / Off, plus the custom server field;
  - `web/src/components/applets/Network.tsx`: `:108` "Internet through Wisp", `:183-186` path sketch, `:209` MODES "Wisp tunnel" (post-0002), `:266` "Wisp tunnel applies when you reboot".

**Downloads (`web/src/download.ts`)**
- `:168`: `const direct = opts.mirror ? f.mirror! : f.cors ? f.url : null;`, the only switch to a direct `fetch()`.
- `:172`: otherwise `httpGet` over Wisp, plain HTTP, SHA-256-checked (`:195-196`).
- `web/src/launcher.ts:493-499`: a failed page download is logged and "the guest fetches it instead".
- `web/src/apps/agents/llama.ts:113-126`: the app script downloads the model itself when it is missing.

**Guest preview**
- `web/src/preview.ts`:
  - `:55` `previewSupported = swSupported`;
  - `:73-86` `attachPreview` picks a 6-byte vmId (`:77`), serves guest WebSockets and registers the service worker;
  - `:309-315` `openPreview`; `:323-328` `togglePreview`.
- `web/src/sw.ts:61-66` (post-0001 `:61-63`): `dropLegacyScope`, called on every load from `boot.ts:1833`.
- Callers of the preview:
  - `web/src/open.ts:37-40` (guest hosts become the preview);
  - `web/src/components/applets/Ports.tsx:93-104` (Open, Copy URL);
  - `web/src/components/Settings.tsx:345-349` (PreviewOpen);
  - `web/src/keys.ts:57`, `:133` (Ctrl-A p);
  - `web/src/boot.ts:685` (`KW.preview`), `:1053-1057` (session restore, guarded by `previewSupported()`), `:2086-2092` (open/xdg-open).
- Only `open` and `xdg-open` are host commands of the page (`boot.ts:2086-2092`).

**Guest exec for the smoke**
- `boot.ts:2057` `KW.vm = vm`.
- `js/core/worker-host.ts:878`: `exec(file, args, opts)` resolves `{exitCode, stdout, stderr}` as strings, in worker mode too.

## Files

**Create**
- `internal/unkernel/wisp_protocol.go`, `internal/unkernel/wisp_protocol_test.go`: Wisp v1 packets.
- `internal/unkernel/wisp_policy.go`, `internal/unkernel/wisp_policy_test.go`: `DialPolicy`.
- `internal/unkernel/wisp_server.go`, `internal/unkernel/wisp_server_test.go`: `NewWispHandler`.
- `scripts/unkernel/patches/0003-no-guest-preview.patch`, `scripts/unkernel/patches/0004-network-through-aurago.patch`.

**Modify**
- Go:
  - `internal/security/ssrf.go` (after `:93`), `internal/security/ssrf_test.go` (append);
  - `internal/config/unkernel.go`, `internal/config/config.go` (`:597`, `:1295`), `config_template.yaml` (`:548-550`), `internal/config/unkernel_test.go`;
  - `internal/unkernel/handler.go` (`:127-129`, `:202-219`), `internal/unkernel/handler_test.go` (`:143`);
  - `internal/server/unkernel_routes.go`, `internal/server/unkernel_routes_test.go`;
  - `internal/audit/audit_manifests.go` (`:196`).
- Page: `scripts/unkernel/pin.json` (patches; files regenerated), `ui/unkernel/**` (regenerated).
- UI:
  - `ui/cfg/virtual_desktop.js` (`:277-286`), `ui/config_unkernel_test.go`;
  - `ui/lang/config/common/<16>.json`, `ui/lang/config/virtual_desktop/<16>.json`, `ui/lang/desktop/<16>.json`;
  - `ui/js/desktop/apps/unkernel.js`, `ui/desktop_unkernel_registration_test.go`, `ui/desktop_unkernel_browser_test.go`.
- Docs:
  - `documentation/unkernel.md`;
  - `internal/unkernel/AGENTS.md`, `internal/server/AGENTS.md` (`:505-507`), `ui/js/desktop/apps/AGENTS.md` (`:7611-7618`), `AGENTS.md` (unkernel row);
  - `documentation/manuals/en/04-webui.md:278`, `documentation/manuals/de/04-webui.md:279`.

**Scratch, outside the repository**
- `C:\disposable\ukw2-src` (patch clone), `C:\disposable\ukw2` (vendor work dir), `C:\disposable\unkernel-net` (locale tooling).

## Repo rules for every task

**Worktree and git**
- **Where:** `C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel-net`, branch `feat/unkernel-net` from `main`, with a real `node_modules` copy (a junction breaks a vendor check).
- **Staging:** the worktree has its own index. Stage only the paths the task names (`git add -- <paths>`); never `git add -A`, `.`, `-u`, stash, reset or checkout on files you did not write.
- **Commit after every task** with the trailer: `git commit -m "<subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. If a pre-commit hook rejects files, STOP and report. Never use `--no-verify`.
- **Tracked AGENTS.md files** (`internal/unkernel/AGENTS.md` and others) stage normally; only new ones would need `-f`.

**GitNexus.** Set `$gn = 'C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs'`.
- **Before editing a listed symbol:** `node $gn impact "<symbol>" --direction upstream --repo C:\Users\Andi\Documents\repo\AuraGo`. Report callers, processes and risk.
  - On HIGH or CRITICAL, tell the controller before editing; the controller passes it on to the user.
  - `UNKNOWN` (or a JS symbol the index lacks) is unresolved: confirm with Grep.
- **Before each commit, from the worktree root:** `node $gn detect-changes --scope all --repo .`.
  - `partial: true` or `truncated: true` means re-run.
  - The index lists the main checkout, not new worktrees. On 2026-12-02 the CLI answered `Repository "." not found` from a linked worktree. Then write `GitNexus detect-changes unavailable in the worktree; judged by symbols and tests.` in the commit body. Do not point `--repo` at the main checkout: that analyses other sessions' working tree.

**Agents and tests**
- **Roster** (each agent with its own model, no overrides):
  - maker-agent implements;
  - test-agent runs the listed tests;
  - security-agent reviews Batch A (R-A);
  - reader-agent reviews Batch B (R-B);
  - docs-agent writes Task 10;
  - debug-agent takes failures.
  Fixes go back to maker-agent.
- **Lean tests:** run only the listed commands. One combined review per batch, Critical and Important findings only, no re-review rounds for small fixes.
- **Formatting:** before each commit with Go files, `gofmt -l <the task's .go files>` must print nothing. Doc comments with a list need a `//` line between the list and a following paragraph.
- **Dry run (2026-12-02, planning):** the Go code of Tasks 1-5 was applied verbatim to a scratch worktree at 16c01d868. Results: `gofmt` clean; `go vet` clean for `internal/unkernel`, `internal/config`, `internal/security` and `internal/server`. Tests:
  - `go test ./internal/unkernel` (14 tests), `./internal/config` and `./internal/security -run LoopbackEscapeHatch`: green;
  - `./internal/server -run '(?i)(Unkernel|GzipMiddleware)'` and `./internal/audit -run Manifest`: green.

  The page patches, the Config UI, the desktop window and the browser smoke were not dry-run.

**Environment**
- Scripts and scratch files go in `C:\disposable\…`, never in the repo.
- **Write tool:** it decodes `\u` escapes. Write non-ASCII characters literally (UTF-8), never as `\uXXXX`.
- **Processes:** stop only PIDs you started; never kill Chrome by image name; ask before stopping leftover rod Chromes.
- **Go env (PowerShell):** `New-Item -ItemType Directory -Force C:\tmp\go-build | Out-Null; $env:GOTMPDIR='C:\tmp\go-build'`. If Go reports `no such tool "vet"`, also set `$env:GOTOOLCHAIN='go1.27.4'`. If D: is full, trim `D:\dev-cache\go-build` per the memory note before retrying.

## Tasks

### Task 0: Worktree and baseline (controller)

**Files:** none in the repo.

- [ ] Create the worktree (PowerShell):
  ```powershell
  New-Item -ItemType Directory -Force C:\tmp\go-build | Out-Null
  Set-Location C:\Users\Andi\Documents\repo\AuraGo
  git worktree add -b feat/unkernel-net .worktrees/unkernel-net main
  robocopy C:\Users\Andi\Documents\repo\AuraGo\node_modules C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel-net\node_modules /E /MT:16 /NFL /NDL /NJH /NJS /NP
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed: $LASTEXITCODE" }
  ```
- [ ] Baseline:
  ```powershell
  Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel-net
  $env:GOTMPDIR='C:\tmp\go-build'
  npm run check:ui
  go test ./internal/unkernel ./internal/config -count=1
  go test ./internal/server -run '(?i)Unkernel' -count=1
  node scripts/unkernel/vendor.mjs --check
  ```
  Expected: `check:ui` exit 0; three `ok`; `[unkernel] check ok: …`. Record any red test as pre-existing.
- [ ] Check the root AGENTS.md trap now: `git -C C:\Users\Andi\Documents\repo\AuraGo ls-files -v AGENTS.md`. Record whether the line starts with `h` (assume-unchanged); Task 11 needs it.

### Task 1: Config `unkernel.network`

**Files:**
- Modify: `internal/config/unkernel.go`, `internal/config/config.go:597` and `:1295`, `config_template.yaml:548-550`.
- Test: `internal/config/unkernel_test.go`.

- [ ] **Impact:**
  - `node $gn impact "UnkernelConfig" --direction upstream --repo C:\Users\Andi\Documents\repo\AuraGo`.
  - `node $gn impact "Load" --direction upstream --repo C:\Users\Andi\Documents\repo\AuraGo`. CRITICAL is expected, because every caller loads config. The change adds one normalizer call for the new field only; report it and go on.
- [ ] **Failing tests.** In `internal/config/unkernel_test.go`:
  - Replace the import block with:
    ```go
    import (
    	"bytes"
    	"os"
    	"path/filepath"
    	"reflect"
    	"strings"
    	"testing"

    	"gopkg.in/yaml.v3"
    )
    ```
  - Replace `TestUnkernelDefaultsOn` with:
    ```go
    func TestUnkernelDefaultsOn(t *testing.T) {
    	for name, content := range map[string]string{
    		"empty file":   "{}\n",
    		"null section": "unkernel:\n",
    	} {
    		cfg := loadRetroGamesYAML(t, content)
    		nw := cfg.Unkernel.Network
    		if !cfg.Unkernel.Enabled || !nw.Enabled || nw.AllowLAN || nw.AllowedHosts == nil || len(nw.AllowedHosts) != 0 {
    			t.Fatalf("%s: unkernel = %+v, want enabled, network on, no LAN, empty allowed_hosts", name, cfg.Unkernel)
    		}
    	}
    	if cfg := loadRetroGamesYAML(t, "unkernel:\n  enabled: false\n"); cfg.Unkernel.Enabled {
    		t.Fatal("explicit off ignored")
    	}
    	if cfg := loadRetroGamesYAML(t, "unkernel:\n  network:\n    enabled: false\n"); cfg.Unkernel.Network.Enabled || !cfg.Unkernel.Enabled {
    		t.Fatalf("network off = %+v", cfg.Unkernel)
    	}
    }

    func TestUnkernelAllowedHostsAreTrimmed(t *testing.T) {
    	cfg := loadRetroGamesYAML(t, "unkernel:\n  network:\n    allow_lan: true\n    allowed_hosts: [' 10.0.0.0/8 ', '', 'nas.lan:445']\n")
    	if got := strings.Join(cfg.Unkernel.Network.AllowedHosts, ","); !cfg.Unkernel.Network.AllowLAN || got != "10.0.0.0/8,nas.lan:445" {
    		t.Fatalf("network = %+v", cfg.Unkernel.Network)
    	}
    }
    ```
  - In `TestUnkernelTemplateMatchesLoadDefaults` replace the last check:
    ```go
    	if loaded := loadRetroGamesYAML(t, "{}\n").Unkernel; tpl != loaded {
    ```
    with
    ```go
    	if loaded := loadRetroGamesYAML(t, "{}\n").Unkernel; !reflect.DeepEqual(tpl, loaded) {
    ```
- [ ] **Run:** `$env:GOTMPDIR='C:\tmp\go-build'; go test ./internal/config -run '(?i)Unkernel' -count=1`. Expected FAIL: `cfg.Unkernel.Network undefined`.
- [ ] **Implement.** Replace `internal/config/unkernel.go` with:
  ```go
  package config

  import "strings"

  // UnkernelConfig controls the browser Linux (unkernel): the Desktop app "Linux (unkernel)", its page at /unkernel/
  // (internal/unkernel) and its guest network. The Linux runs in the user's browser; the server serves the page and
  // carries the guest's TCP connections (Wisp at /api/unkernel/wisp).
  type UnkernelConfig struct {
  	Enabled bool                  `yaml:"enabled" json:"enabled"`
  	Network UnkernelNetworkConfig `yaml:"network" json:"network"`
  }

  // UnkernelNetworkConfig is the guest network: public addresses only; LAN addresses (RFC 1918, ULA) only with
  // AllowLAN and an AllowedHosts entry ("host:port" or CIDR; other entries are ignored).
  type UnkernelNetworkConfig struct {
  	Enabled      bool     `yaml:"enabled" json:"enabled"`
  	AllowLAN     bool     `yaml:"allow_lan" json:"allow_lan"`
  	AllowedHosts []string `yaml:"allowed_hosts" json:"allowed_hosts"`
  }

  // NormalizeUnkernelConfig trims the allowed_hosts entries and drops empty ones; a missing list becomes empty.
  func NormalizeUnkernelConfig(c *UnkernelConfig) {
  	hosts := make([]string, 0, len(c.Network.AllowedHosts))
  	for _, h := range c.Network.AllowedHosts {
  		if h = strings.TrimSpace(h); h != "" {
  			hosts = append(hosts, h)
  		}
  	}
  	c.Network.AllowedHosts = hosts
  }
  ```
- [ ] In `internal/config/config.go` after `cfg.Unkernel.Enabled = true` (`:597`) insert:
  ```go
  	// Its guest network (Wisp through AuraGo, /api/unkernel/wisp) is on too: public addresses only, no LAN.
  	cfg.Unkernel.Network.Enabled = true
  	cfg.Unkernel.Network.AllowedHosts = []string{}
  ```
- [ ] In `internal/config/config.go` directly before `NormalizeRuViewConfig(&cfg.RuView)` (`:1295`) insert:
  ```go
  	NormalizeUnkernelConfig(&cfg.Unkernel)
  ```
- [ ] In `config_template.yaml` replace
  ```yaml
  # Browser Linux (unkernel): a real Linux (Alpine or Debian) that runs in the browser; AuraGo only serves the page.
  unkernel:
      enabled: true                  # the Desktop app Linux (unkernel) and its page at /unkernel/
  ```
  with
  ```yaml
  # Browser Linux (unkernel): a real Linux (Alpine or Debian) that runs in the browser. AuraGo serves the page and
  # carries the guest's internet (Wisp), public addresses only.
  unkernel:
      enabled: true                  # the Desktop app Linux (unkernel) and its page at /unkernel/
      network:
          enabled: true              # the guest's internet through AuraGo (/api/unkernel/wisp)
          allow_lan: false           # also LAN addresses (RFC 1918, ULA), only those in allowed_hosts
          allowed_hosts: []          # host:port or CIDR, e.g. 192.168.1.10:8080 or 192.168.1.0/24; other entries are ignored
  ```
- [ ] **Run:** `go test ./internal/config -run '(?i)Unkernel' -count=1`. Expected: `ok`.
- [ ] **Commit:** detect-changes, then `git add -- internal/config/unkernel.go internal/config/config.go internal/config/unkernel_test.go config_template.yaml`, then `git commit -m "feat(unkernel): unkernel.network config for the guest network" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 2: Wisp packets and the loopback escape hatch accessor

**Files:**
- Create: `internal/unkernel/wisp_protocol.go`, `internal/unkernel/wisp_protocol_test.go`.
- Modify: `internal/security/ssrf.go` (after `allowSSRFLoopback`, `:93`), `internal/security/ssrf_test.go` (append).

- [ ] **Failing tests.**
  - Append to `internal/security/ssrf_test.go` (package `security`):
    ```go
    func TestLoopbackEscapeHatchFollowsTheEnvironment(t *testing.T) {
    	for value, want := range map[string]bool{"": false, "0": false, "1": true, "true": true, "TRUE": true} {
    		t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", value)
    		if got := LoopbackEscapeHatch(); got != want {
    			t.Errorf("AURAGO_SSRF_ALLOW_LOOPBACK=%q: %v, want %v", value, got, want)
    		}
    	}
    }
    ```
  - Create `internal/unkernel/wisp_protocol_test.go`:
    ```go
    package unkernel

    import (
    	"bytes"
    	"encoding/hex"
    	"testing"
    )

    // The byte layouts follow unkernel's client (js/core/net-wisp.ts): little-endian stream ids and ports, a CONNECT
    // host without a length.
    func TestWispPacketsMatchTheClientsByteLayout(t *testing.T) {
    	raw, err := hex.DecodeString("012a00000001bb01" + hex.EncodeToString([]byte("example.com")))
    	if err != nil {
    		t.Fatal(err)
    	}
    	p, err := parseWispPacket(raw)
    	if err != nil || p.Type != wispConnect || p.Stream != 42 {
    		t.Fatalf("packet = %+v, %v", p, err)
    	}
    	info, ok := parseWispConnect(p.Payload)
    	if !ok || info.StreamType != wispStreamTCP || info.Port != 443 || info.Host != "example.com" {
    		t.Fatalf("connect = %+v, %v", info, ok)
    	}
    	if got := hex.EncodeToString(wispContinuePacket(0, 32)); got != "030000000020000000" {
    		t.Errorf("CONTINUE = %s", got)
    	}
    	if got := hex.EncodeToString(wispClosePacket(7, wispCloseBlocked)); got != "040700000048" {
    		t.Errorf("CLOSE = %s", got)
    	}
    	if got := encodeWispPacket(wispData, 1, []byte("hi")); !bytes.Equal(got, []byte{wispData, 1, 0, 0, 0, 'h', 'i'}) {
    		t.Errorf("DATA = %x", got)
    	}
    	if _, err := parseWispPacket([]byte{wispData, 1, 0, 0}); err == nil {
    		t.Error("a 4-byte packet parsed")
    	}
    	if _, ok := parseWispConnect([]byte{wispStreamTCP, 80, 0}); ok {
    		t.Error("a CONNECT without a host parsed")
    	}
    }
    ```
- [ ] **Run:** `go test ./internal/security -run TestLoopbackEscapeHatchFollowsTheEnvironment -count=1` and `go test ./internal/unkernel -run TestWispPackets -count=1`. Expected FAIL: undefined names.
- [ ] **Implement.**
  - In `internal/security/ssrf.go` directly after the closing brace of `allowSSRFLoopback` insert:
    ```go

    // LoopbackEscapeHatch reports whether AURAGO_SSRF_ALLOW_LOOPBACK is set. Dial policies outside this package use it
    // to admit loopback, and only loopback, as isAllowedPrivateIP does; development and tests only.
    func LoopbackEscapeHatch() bool { return allowSSRFLoopback() }
    ```
  - Create `internal/unkernel/wisp_protocol.go`:
    ```go
    package unkernel

    import (
    	"encoding/binary"
    	"errors"
    )

    // Wisp v1 (MercuryWorkshop wisp-protocol) as unkernel's client speaks it (js/core/net-wisp.ts): every WebSocket
    // binary message is one packet of type (u8), stream id (u32, little-endian) and payload. The client sends CONNECT,
    // DATA and CLOSE, reads CONTINUE and CLOSE, and speaks no v2 INFO packet.
    const (
    	wispConnect  byte = 0x01
    	wispData     byte = 0x02
    	wispContinue byte = 0x03
    	wispClose    byte = 0x04

    	wispStreamTCP byte = 0x01

    	wispCloseVoluntary   byte = 0x02 // the destination closed
    	wispCloseNetwork     byte = 0x03
    	wispCloseInvalid     byte = 0x41 // a bad CONNECT, UDP included
    	wispCloseUnreachable byte = 0x42
    	wispCloseTimeout     byte = 0x43
    	wispCloseRefused     byte = 0x44
    	wispCloseTransfer    byte = 0x47 // no progress, or idle too long
    	wispCloseBlocked     byte = 0x48
    	wispCloseThrottled   byte = 0x49

    	wispHeaderLen = 5
    )

    var errWispShortPacket = errors.New("wisp packet shorter than its header")

    type wispPacket struct {
    	Type    byte
    	Stream  uint32
    	Payload []byte
    }

    // parseWispPacket splits one WebSocket message; the payload shares msg's memory.
    func parseWispPacket(msg []byte) (wispPacket, error) {
    	if len(msg) < wispHeaderLen {
    		return wispPacket{}, errWispShortPacket
    	}
    	return wispPacket{Type: msg[0], Stream: binary.LittleEndian.Uint32(msg[1:5]), Payload: msg[wispHeaderLen:]}, nil
    }

    func encodeWispPacket(typ byte, stream uint32, payload []byte) []byte {
    	out := make([]byte, wispHeaderLen+len(payload))
    	out[0] = typ
    	binary.LittleEndian.PutUint32(out[1:5], stream)
    	copy(out[wispHeaderLen:], payload)
    	return out
    }

    func wispContinuePacket(stream, credit uint32) []byte {
    	var p [4]byte
    	binary.LittleEndian.PutUint32(p[:], credit)
    	return encodeWispPacket(wispContinue, stream, p[:])
    }

    func wispClosePacket(stream uint32, reason byte) []byte {
    	return encodeWispPacket(wispClose, stream, []byte{reason})
    }

    // wispConnectInfo is a CONNECT payload: stream type (u8), port (u16, little-endian), then the host name without a
    // length.
    type wispConnectInfo struct {
    	StreamType byte
    	Port       uint16
    	Host       string
    }

    func parseWispConnect(payload []byte) (wispConnectInfo, bool) {
    	if len(payload) < 4 {
    		return wispConnectInfo{}, false
    	}
    	return wispConnectInfo{StreamType: payload[0], Port: binary.LittleEndian.Uint16(payload[1:3]), Host: string(payload[3:])}, true
    }
    ```
- [ ] **Run** both commands again. Expected: `ok` twice.
- [ ] **Commit:** detect-changes, then `git add -- internal/security/ssrf.go internal/security/ssrf_test.go internal/unkernel/wisp_protocol.go internal/unkernel/wisp_protocol_test.go`, then `git commit -m "feat(unkernel): Wisp v1 packets and the loopback escape hatch accessor" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 3: Dial policy

**Files:**
- Create: `internal/unkernel/wisp_policy.go`, `internal/unkernel/wisp_policy_test.go`.

- [ ] **Failing test.** Create `internal/unkernel/wisp_policy_test.go`:
  ```go
  package unkernel

  import (
  	"context"
  	"errors"
  	"net/netip"
  	"testing"
  )

  // testPolicy resolves a few fixed names and treats 8.8.4.4 and 2001:4860:4860::8888 as the AuraGo host's own addresses.
  func testPolicy(allowLAN bool, hosts ...string) *DialPolicy {
  	names := map[string][]netip.Addr{
  		"public.test": {netip.MustParseAddr("93.184.216.34")},
  		"nas.lan":     {netip.MustParseAddr("192.168.1.10")},
  		"mixed.test":  {netip.MustParseAddr("93.184.216.34"), netip.MustParseAddr("10.0.0.7")},
  		"rebind.test": {netip.MustParseAddr("127.0.0.1")},
  		"mapped.test": {netip.MustParseAddr("::ffff:169.254.169.254")},
  	}
  	return &DialPolicy{
  		AllowLAN:     allowLAN,
  		AllowedHosts: hosts,
  		Resolve: func(_ context.Context, host string) ([]netip.Addr, error) {
  			if a, ok := names[host]; ok {
  				return a, nil
  			}
  			return nil, errors.New("no such host")
  		},
  		OwnAddrs: func() []netip.Addr {
  			return []netip.Addr{netip.MustParseAddr("8.8.4.4"), netip.MustParseAddr("2001:4860:4860::8888")}
  		},
  	}
  }

  func TestDialPolicyAllowsPublicAndGuardsTheRest(t *testing.T) {
  	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "")
  	for _, tc := range []struct {
  		name   string
  		policy *DialPolicy
  		host   string
  		port   uint16
  		want   byte // 0: allowed
  	}{
  		{"public literal", testPolicy(false), "93.184.216.34", 443, 0},
  		{"public name", testPolicy(false), "Public.Test.", 80, 0},
  		{"public IPv6 in brackets", testPolicy(false), "[2606:4700:4700::1111]", 443, 0},
  		{"port 25", testPolicy(false), "93.184.216.34", 25, wispCloseBlocked},
  		{"port 0", testPolicy(false), "93.184.216.34", 0, wispCloseInvalid},
  		{"bad name", testPolicy(false), "exa mple.test", 80, wispCloseInvalid},
  		{"empty name", testPolicy(false), "", 80, wispCloseInvalid},
  		{"unknown name", testPolicy(false), "nowhere.test", 80, wispCloseUnreachable},
  		{"loopback", testPolicy(false), "127.0.0.1", 80, wispCloseBlocked},
  		{"loopback by name", testPolicy(false), "rebind.test", 80, wispCloseBlocked},
  		{"metadata", testPolicy(true, "169.254.0.0/16"), "169.254.169.254", 80, wispCloseBlocked},
  		{"mapped metadata", testPolicy(true, "169.254.0.0/16"), "mapped.test", 80, wispCloseBlocked},
  		{"aws metadata v6", testPolicy(true, "fd00::/8"), "fd00:ec2::254", 80, wispCloseBlocked},
  		{"cgnat", testPolicy(true, "100.64.0.0/10"), "100.64.0.1", 80, wispCloseBlocked},
  		{"multicast", testPolicy(false), "224.0.0.251", 5353, wispCloseBlocked},
  		{"benchmark range", testPolicy(false), "198.18.0.5", 80, wispCloseBlocked},
  		{"own v4", testPolicy(false), "8.8.4.4", 443, wispCloseBlocked},
  		{"own v6", testPolicy(false), "2001:4860:4860::8888", 443, wispCloseBlocked},
  		{"lan without the switch", testPolicy(false, "10.0.0.0/8"), "10.0.0.7", 80, wispCloseBlocked},
  		{"lan not listed", testPolicy(true), "10.0.0.7", 80, wispCloseBlocked},
  		{"lan by cidr", testPolicy(true, "10.0.0.0/24"), "10.0.0.7", 80, 0},
  		{"lan by host:port", testPolicy(true, "nas.lan:445"), "nas.lan", 445, 0},
  		{"lan by host:port, other port", testPolicy(true, "nas.lan:445"), "nas.lan", 80, wispCloseBlocked},
  		{"lan by ip:port", testPolicy(true, "192.168.1.10:8080"), "192.168.1.10", 8080, 0},
  		{"mixed answers", testPolicy(false), "mixed.test", 443, wispCloseBlocked},
  		{"bad entry ignored", testPolicy(true, "not an entry", "10.0.0.0/24"), "10.0.0.7", 80, 0},
  	} {
  		addrs, got := tc.policy.destinations(context.Background(), tc.host, tc.port)
  		if got != tc.want || (got == 0) != (len(addrs) > 0) {
  			t.Errorf("%s: reason %#x, addresses %v, want %#x", tc.name, got, addrs, tc.want)
  		}
  	}
  }

  func TestDialPolicyLoopbackNeedsTheEscapeHatch(t *testing.T) {
  	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
  	if _, got := testPolicy(false).destinations(context.Background(), "127.0.0.1", 8080); got != 0 {
  		t.Fatalf("loopback with AURAGO_SSRF_ALLOW_LOOPBACK=1 = %#x, want allowed", got)
  	}
  	if _, got := testPolicy(false).destinations(context.Background(), "10.0.0.7", 80); got != wispCloseBlocked {
  		t.Fatalf("the escape hatch opened the LAN: %#x", got)
  	}
  }
  ```
- [ ] **Run:** `go test ./internal/unkernel -run TestDialPolicy -count=1`. Expected FAIL: `undefined: DialPolicy`.
- [ ] **Implement.** Create `internal/unkernel/wisp_policy.go`:
  ```go
  package unkernel

  import (
  	"context"
  	"errors"
  	"net"
  	"net/netip"
  	"strconv"
  	"strings"
  	"sync"
  	"time"

  	"aurago/internal/security"
  )

  // DialPolicy decides where guest connections may go (design §5).
  //   - Public addresses: always allowed.
  //   - LAN addresses (RFC 1918, ULA): only with AllowLAN and a matching AllowedHosts entry.
  //   - Never: loopback, link-local, cloud metadata, CGNAT, multicast, the AuraGo host's own addresses, port 25.
  //
  // It resolves host names itself and checks every answer, so a stream dials only checked addresses (no DNS
  // rebinding). One blocked answer blocks the host.
  type DialPolicy struct {
  	AllowLAN bool
  	// AllowedHosts: "host:port" or CIDR entries (unkernel.network.allowed_hosts), used only with AllowLAN. Entries
  	// that are neither are ignored.
  	AllowedHosts []string
  	// Resolve looks up a host name; nil uses net.DefaultResolver. Tests and the browser smoke test set it.
  	Resolve func(ctx context.Context, host string) ([]netip.Addr, error)
  	// OwnAddrs lists the AuraGo host's addresses; nil reads its network interfaces (cached for 30 s).
  	OwnAddrs func() []netip.Addr
  }

  var (
  	lanPrefixes = []netip.Prefix{
  		netip.MustParsePrefix("10.0.0.0/8"),
  		netip.MustParsePrefix("172.16.0.0/12"),
  		netip.MustParsePrefix("192.168.0.0/16"),
  		netip.MustParsePrefix("fc00::/7"),
  	}
  	// awsMetadataV6 lies in the ULA range; an allowed_hosts entry must never open it.
  	awsMetadataV6 = netip.MustParseAddr("fd00:ec2::254")
  )

  // destinations resolves a CONNECT's host and returns the addresses it may dial, or the Wisp CLOSE reason that
  // refuses it: invalid (0x41), unreachable (0x42), timeout (0x43) or blocked (0x48).
  func (p *DialPolicy) destinations(ctx context.Context, rawHost string, port uint16) ([]netip.Addr, byte) {
  	host, literal, ok := wispHost(rawHost)
  	if !ok || port == 0 {
  		return nil, wispCloseInvalid
  	}
  	if port == 25 {
  		return nil, wispCloseBlocked
  	}
  	addrs := []netip.Addr{literal}
  	if !literal.IsValid() {
  		found, err := p.resolve(ctx, host)
  		if err != nil || len(found) == 0 {
  			if errors.Is(err, context.DeadlineExceeded) || ctx.Err() != nil {
  				return nil, wispCloseTimeout
  			}
  			return nil, wispCloseUnreachable
  		}
  		addrs = addrs[:0]
  		for _, a := range found {
  			addrs = append(addrs, a.Unmap())
  		}
  	}
  	for _, a := range addrs {
  		if !p.allowed(a, host, port) {
  			return nil, wispCloseBlocked
  		}
  	}
  	return addrs, 0
  }

  func (p *DialPolicy) allowed(a netip.Addr, host string, port uint16) bool {
  	if !a.IsValid() {
  		return false
  	}
  	if a.IsLoopback() {
  		return security.LoopbackEscapeHatch()
  	}
  	if p.own(a) || a == awsMetadataV6 {
  		return false
  	}
  	if !security.IsRestrictedNetworkIP(net.IP(a.AsSlice())) {
  		return true
  	}
  	return p.AllowLAN && isLANAddr(a) && p.listed(a, host, port)
  }

  func isLANAddr(a netip.Addr) bool {
  	for _, prefix := range lanPrefixes {
  		if prefix.Contains(a) {
  			return true
  		}
  	}
  	return false
  }

  // listed reports whether an AllowedHosts entry names this destination. An entry matches when it is either:
  //   - a CIDR that contains the address, or
  //   - a host:port with the CONNECT's host name or the address itself, and the same port.
  func (p *DialPolicy) listed(a netip.Addr, host string, port uint16) bool {
  	for _, raw := range p.AllowedHosts {
  		entry := strings.TrimSpace(raw)
  		if prefix, err := netip.ParsePrefix(entry); err == nil {
  			if prefix.Contains(a) {
  				return true
  			}
  			continue
  		}
  		h, portText, err := net.SplitHostPort(entry)
  		if err != nil {
  			continue
  		}
  		n, err := strconv.ParseUint(portText, 10, 16)
  		if err != nil || uint16(n) != port {
  			continue
  		}
  		h = strings.TrimSuffix(strings.ToLower(h), ".")
  		if ip, err := netip.ParseAddr(h); err == nil {
  			if ip.Unmap() == a {
  				return true
  			}
  		} else if h == host {
  			return true
  		}
  	}
  	return false
  }

  var ownAddrs struct {
  	sync.Mutex
  	at   time.Time
  	list []netip.Addr
  }

  // interfaceAddrs lists the addresses of this host's network interfaces, cached for 30 s.
  func interfaceAddrs() []netip.Addr {
  	ownAddrs.Lock()
  	defer ownAddrs.Unlock()
  	if !ownAddrs.at.IsZero() && time.Since(ownAddrs.at) < 30*time.Second {
  		return ownAddrs.list
  	}
  	var list []netip.Addr
  	if addrs, err := net.InterfaceAddrs(); err == nil {
  		for _, a := range addrs {
  			if n, ok := a.(*net.IPNet); ok {
  				if ip, ok := netip.AddrFromSlice(n.IP); ok {
  					list = append(list, ip.Unmap())
  				}
  			}
  		}
  	}
  	ownAddrs.list, ownAddrs.at = list, time.Now()
  	return list
  }

  func (p *DialPolicy) own(a netip.Addr) bool {
  	list := p.OwnAddrs
  	if list == nil {
  		list = interfaceAddrs
  	}
  	for _, o := range list() {
  		if o == a {
  			return true
  		}
  	}
  	return false
  }

  func (p *DialPolicy) resolve(ctx context.Context, host string) ([]netip.Addr, error) {
  	if p.Resolve != nil {
  		return p.Resolve(ctx, host)
  	}
  	return net.DefaultResolver.LookupNetIP(ctx, "ip", host)
  }

  // wispHost normalizes a CONNECT host and returns the lower-case name and, for a literal, its address. A host is
  // either:
  //   - an IP literal (IPv6 with or without brackets, no zone), or
  //   - a DNS name of letters, digits, hyphens and underscores in dot-separated labels, at most 253 characters.
  func wispHost(raw string) (string, netip.Addr, bool) {
  	host := strings.TrimSuffix(strings.ToLower(raw), ".")
  	if host == "" || len(host) > 253 {
  		return "", netip.Addr{}, false
  	}
  	if a, err := netip.ParseAddr(strings.TrimSuffix(strings.TrimPrefix(host, "["), "]")); err == nil {
  		if a.Zone() != "" {
  			return "", netip.Addr{}, false
  		}
  		return host, a.Unmap(), true
  	}
  	for _, label := range strings.Split(host, ".") {
  		if label == "" || len(label) > 63 {
  			return "", netip.Addr{}, false
  		}
  		for _, c := range label {
  			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
  				return "", netip.Addr{}, false
  			}
  		}
  	}
  	return host, netip.Addr{}, true
  }
  ```
- [ ] **Run:** `go test ./internal/unkernel -run TestDialPolicy -count=1`. Expected: `ok`.
- [ ] **Commit:** detect-changes, then `git add -- internal/unkernel/wisp_policy.go internal/unkernel/wisp_policy_test.go`, then `git commit -m "feat(unkernel): dial policy for guest connections" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 4: Wisp endpoint

**Files:**
- Create: `internal/unkernel/wisp_server.go`, `internal/unkernel/wisp_server_test.go`.

Design notes (for the implementer):
- **Credit.** The stream-0 CONTINUE announces 32 packets, and each stream queues up to 64. The client sets credit absolutely, so the server grants `32 − queued` after every 16 packets written while at most 16 wait. Packets in flight are then bounded by the previous grant, and the queue never needs more than 64. A client that overflows the queue anyway gets CLOSE 0x49, never a blocked reader.
- **Server-to-client flow control.** It is the WebSocket itself: a slow browser blocks the shared writer, and that blocks every stream's destination reader.
- **Goroutines per stream:**
  - the dial goroutine, which then writes guest data to the destination;
  - one reader from the destination.
  Both end when the stream closes. `closeStream` is idempotent, closes the destination and drains the queue.

- [ ] **Failing test.** Create `internal/unkernel/wisp_server_test.go`:
  ```go
  package unkernel

  import (
  	"context"
  	"encoding/binary"
  	"errors"
  	"io"
  	"net"
  	"net/http"
  	"net/http/httptest"
  	"net/netip"
  	"strings"
  	"sync/atomic"
  	"testing"
  	"time"

  	"github.com/gorilla/websocket"
  )

  type wispTestServer struct {
  	url     string
  	allowed atomic.Bool
  }

  // startWisp serves NewWispHandler on httptest. Its policy knows echo.test (127.0.0.1, admitted by the loopback escape
  // hatch) and nothing else.
  func startWisp(t *testing.T) *wispTestServer {
  	t.Helper()
  	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
  	ts := &wispTestServer{}
  	ts.allowed.Store(true)
  	policy := &DialPolicy{
  		Resolve: func(_ context.Context, host string) ([]netip.Addr, error) {
  			if host == "echo.test" {
  				return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
  			}
  			return nil, errors.New("no such host")
  		},
  		OwnAddrs: func() []netip.Addr { return nil },
  	}
  	srv := httptest.NewServer(NewWispHandler(WispOptions{
  		Allowed: func(*http.Request) error {
  			if ts.allowed.Load() {
  				return nil
  			}
  			return errors.New("the guest network is switched off")
  		},
  		Principal:   func(*http.Request) string { return "test" },
  		CheckOrigin: func(r *http.Request) bool { return r.Header.Get("Origin") != "" },
  		Policy:      func() *DialPolicy { return policy },
  	}))
  	t.Cleanup(srv.Close)
  	ts.url = "ws" + strings.TrimPrefix(srv.URL, "http")
  	return ts
  }

  // dialWisp opens a connection and checks the handshake: CONTINUE on stream 0 with the credit.
  func dialWisp(t *testing.T, ts *wispTestServer) *websocket.Conn {
  	t.Helper()
  	c, resp, err := websocket.DefaultDialer.Dial(ts.url, http.Header{"Origin": {"http://aurago.test"}})
  	if err != nil {
  		status := 0
  		if resp != nil {
  			status = resp.StatusCode
  		}
  		t.Fatalf("dial: %v (HTTP %d)", err, status)
  	}
  	t.Cleanup(func() { _ = c.Close() })
  	if p := readWisp(t, c); p.Type != wispContinue || p.Stream != 0 || len(p.Payload) != 4 || binary.LittleEndian.Uint32(p.Payload) != wispCredit {
  		t.Fatalf("handshake = %+v, want CONTINUE on stream 0 with credit %d", p, wispCredit)
  	}
  	return c
  }

  func readWisp(t *testing.T, c *websocket.Conn) wispPacket {
  	t.Helper()
  	_ = c.SetReadDeadline(time.Now().Add(20 * time.Second))
  	kind, msg, err := c.ReadMessage()
  	if err != nil {
  		t.Fatalf("read: %v", err)
  	}
  	if kind != websocket.BinaryMessage {
  		t.Fatalf("message type %d, want binary", kind)
  	}
  	p, err := parseWispPacket(msg)
  	if err != nil {
  		t.Fatal(err)
  	}
  	return p
  }

  func sendWisp(t *testing.T, c *websocket.Conn, msg []byte) {
  	t.Helper()
  	if err := c.WriteMessage(websocket.BinaryMessage, msg); err != nil {
  		t.Fatalf("write: %v", err)
  	}
  }

  func connectPacket(stream uint32, streamType byte, host string, port uint16) []byte {
  	payload := append([]byte{streamType, byte(port), byte(port >> 8)}, host...)
  	return encodeWispPacket(wispConnect, stream, payload)
  }

  func echoServer(t *testing.T) uint16 {
  	t.Helper()
  	ln, err := net.Listen("tcp", "127.0.0.1:0")
  	if err != nil {
  		t.Fatal(err)
  	}
  	t.Cleanup(func() { _ = ln.Close() })
  	go func() {
  		for {
  			conn, err := ln.Accept()
  			if err != nil {
  				return
  			}
  			go func() {
  				defer conn.Close()
  				_, _ = io.Copy(conn, conn)
  			}()
  		}
  	}()
  	return uint16(ln.Addr().(*net.TCPAddr).Port)
  }

  func TestWispEchoesThroughATCPStreamAndGrantsCredit(t *testing.T) {
  	ts := startWisp(t)
  	port := echoServer(t)
  	c := dialWisp(t, ts)
  	sendWisp(t, c, connectPacket(1, wispStreamTCP, "echo.test", port))
  	// The guest may send right after CONNECT, before the dial finished.
  	for i := 0; i < wispCredit/2; i++ {
  		sendWisp(t, c, encodeWispPacket(wispData, 1, []byte("ping")))
  	}
  	echoed, credit := 0, uint32(0)
  	for echoed < 4*(wispCredit/2) || credit == 0 {
  		p := readWisp(t, c)
  		switch {
  		case p.Type == wispData && p.Stream == 1:
  			echoed += len(p.Payload)
  		case p.Type == wispContinue && p.Stream == 1 && len(p.Payload) == 4:
  			credit = binary.LittleEndian.Uint32(p.Payload)
  		case p.Type == wispClose:
  			t.Fatalf("stream %d closed with %x", p.Stream, p.Payload)
  		}
  	}
  	if credit < wispCredit/2 || credit > wispCredit {
  		t.Fatalf("CONTINUE credit %d, want %d..%d", credit, wispCredit/2, wispCredit)
  	}
  	sendWisp(t, c, wispClosePacket(1, wispCloseVoluntary))
  }

  func TestWispRefusesWhatThePolicyForbids(t *testing.T) {
  	ts := startWisp(t)
  	c := dialWisp(t, ts)
  	free, err := net.Listen("tcp", "127.0.0.1:0")
  	if err != nil {
  		t.Fatal(err)
  	}
  	closedPort := uint16(free.Addr().(*net.TCPAddr).Port)
  	_ = free.Close()
  	sendWisp(t, c, connectPacket(1, 0x02, "echo.test", 53)) // UDP
  	sendWisp(t, c, connectPacket(2, wispStreamTCP, "10.0.0.1", 80))
  	sendWisp(t, c, connectPacket(3, wispStreamTCP, "echo.test", 25))
  	sendWisp(t, c, connectPacket(4, wispStreamTCP, "nowhere.test", 80))
  	sendWisp(t, c, connectPacket(5, wispStreamTCP, "echo.test", closedPort))
  	want := map[uint32]byte{1: wispCloseInvalid, 2: wispCloseBlocked, 3: wispCloseBlocked, 4: wispCloseUnreachable, 5: wispCloseRefused}
  	got := map[uint32]byte{}
  	for len(got) < len(want) {
  		if p := readWisp(t, c); p.Type == wispClose && len(p.Payload) == 1 {
  			got[p.Stream] = p.Payload[0]
  		}
  	}
  	for id, reason := range want {
  		if got[id] != reason {
  			t.Errorf("stream %d closed with %#x, want %#x", id, got[id], reason)
  		}
  	}
  }

  func TestWispGateOriginAndConnectionLimit(t *testing.T) {
  	ts := startWisp(t)
  	status := func(origin string) int {
  		h := http.Header{}
  		if origin != "" {
  			h.Set("Origin", origin)
  		}
  		c, resp, err := websocket.DefaultDialer.Dial(ts.url, h)
  		if err == nil {
  			t.Cleanup(func() { _ = c.Close() })
  			return http.StatusSwitchingProtocols
  		}
  		if resp == nil {
  			t.Fatalf("dial: %v", err)
  		}
  		return resp.StatusCode
  	}
  	if got := status(""); got != http.StatusForbidden {
  		t.Errorf("no Origin: HTTP %d, want 403", got)
  	}
  	for i := 0; i < wispMaxPerLogin; i++ {
  		dialWisp(t, ts)
  	}
  	if got := status("http://aurago.test"); got != http.StatusTooManyRequests {
  		t.Errorf("connection %d of one login: HTTP %d, want 429", wispMaxPerLogin+1, got)
  	}
  	ts.allowed.Store(false)
  	if got := status("http://aurago.test"); got != http.StatusForbidden {
  		t.Errorf("switched off: HTTP %d, want 403", got)
  	}
  }

  func TestWispClosesWhenTheGateCloses(t *testing.T) {
  	ts := startWisp(t)
  	c := dialWisp(t, ts)
  	ts.allowed.Store(false)
  	_ = c.SetReadDeadline(time.Now().Add(3 * wispGateInterval))
  	for {
  		_, _, err := c.ReadMessage()
  		if err == nil {
  			continue
  		}
  		var ce *websocket.CloseError
  		if !errors.As(err, &ce) || ce.Code != websocket.ClosePolicyViolation {
  			t.Fatalf("read after the gate closed: %v, want close 1008", err)
  		}
  		return
  	}
  }
  ```
- [ ] **Run:** `go test ./internal/unkernel -run TestWisp -count=1`. Expected FAIL: `undefined: NewWispHandler`.
- [ ] **Implement.** Create `internal/unkernel/wisp_server.go`:
  ```go
  package unkernel

  import (
  	"context"
  	"errors"
  	"io"
  	"log/slog"
  	"net"
  	"net/http"
  	"net/netip"
  	"strings"
  	"sync"
  	"sync/atomic"
  	"syscall"
  	"time"

  	"github.com/gorilla/websocket"
  )

  // Limits and timeouts of the Wisp endpoint (design §5).
  const (
  	wispCredit       = 32             // packets announced per TCP stream
  	wispQueue        = 2 * wispCredit // packets a stream holds: its credit plus what was in flight when it was granted
  	wispMaxStreams   = 128            // streams per connection
  	wispMaxBuffered  = 16 << 20       // guest bytes waiting for destinations, per connection
  	wispReadLimit    = 72 << 10       // one WebSocket message; the client's DATA carries up to 64 KiB
  	wispReadChunk    = 32 << 10       // destination bytes per DATA packet
  	wispMaxPerLogin  = 4              // the guest, apk's index prefetch and running downloads
  	wispMaxConns     = 16
  	wispDialTimeout  = 10 * time.Second
  	wispStallTimeout = 60 * time.Second // a destination that takes no guest data for this long
  	wispIdleTimeout  = 30 * time.Minute
  	wispPingInterval = 30 * time.Second
  	wispReadTimeout  = 75 * time.Second
  	wispWriteTimeout = 10 * time.Second
  	wispGateInterval = 2 * time.Second
  )

  // WispOptions wires the Wisp endpoint (internal/server/unkernel_routes.go). Allowed, Principal, CheckOrigin and
  // Policy are required.
  type WispOptions struct {
  	// Allowed returns nil when r may use the guest network now: both switches on, the login rule met, the session
  	// still valid. It runs at the handshake and every two seconds while the connection lives; its error text is the
  	// 403 body.
  	Allowed func(r *http.Request) error
  	// Principal names the login, for the per-login connection limit.
  	Principal func(r *http.Request) string
  	// CheckOrigin refuses cross-site WebSocket handshakes.
  	CheckOrigin func(r *http.Request) bool
  	// Policy returns the current dial policy; it is read once per CONNECT, so Config UI changes apply to new streams.
  	Policy func() *DialPolicy
  	Logger *slog.Logger
  	// Dial connects to a checked address ("ip:port"); nil uses a net.Dialer.
  	Dial func(ctx context.Context, address string) (net.Conn, error)
  }

  type wispHandler struct {
  	opts     WispOptions
  	logger   *slog.Logger
  	upgrader websocket.Upgrader
  	mu       sync.Mutex
  	total    int
  	perLogin map[string]int
  }

  // NewWispHandler serves the guest network: Wisp v1 over a WebSocket (design §5).
  func NewWispHandler(opts WispOptions) http.Handler {
  	h := &wispHandler{opts: opts, logger: opts.Logger, perLogin: map[string]int{}}
  	if h.logger == nil {
  		h.logger = slog.Default()
  	}
  	if h.opts.Dial == nil {
  		h.opts.Dial = func(ctx context.Context, address string) (net.Conn, error) {
  			var d net.Dialer
  			return d.DialContext(ctx, "tcp", address)
  		}
  	}
  	h.upgrader = websocket.Upgrader{ReadBufferSize: 64 << 10, WriteBufferSize: 64 << 10, CheckOrigin: opts.CheckOrigin}
  	return h
  }

  func (h *wispHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
  	if r.Method != http.MethodGet {
  		w.Header().Set("Allow", "GET")
  		writeText(w, http.StatusMethodNotAllowed, "method not allowed")
  		return
  	}
  	if err := h.opts.Allowed(r); err != nil {
  		writeText(w, http.StatusForbidden, err.Error())
  		return
  	}
  	if !websocket.IsWebSocketUpgrade(r) {
  		writeText(w, http.StatusBadRequest, "the guest network needs a WebSocket upgrade")
  		return
  	}
  	if !h.opts.CheckOrigin(r) {
  		writeText(w, http.StatusForbidden, "cross-origin WebSocket refused")
  		return
  	}
  	login := h.opts.Principal(r)
  	if !h.acquire(login) {
  		writeText(w, http.StatusTooManyRequests, "too many guest network connections")
  		return
  	}
  	defer h.release(login)
  	conn, err := h.upgrader.Upgrade(w, r, nil)
  	if err != nil {
  		return // Upgrade answered the client already.
  	}
  	newWispSession(h, conn, r).run()
  }

  func (h *wispHandler) acquire(login string) bool {
  	h.mu.Lock()
  	defer h.mu.Unlock()
  	if h.total >= wispMaxConns || h.perLogin[login] >= wispMaxPerLogin {
  		return false
  	}
  	h.total++
  	h.perLogin[login]++
  	return true
  }

  func (h *wispHandler) release(login string) {
  	h.mu.Lock()
  	defer h.mu.Unlock()
  	h.total--
  	h.perLogin[login]--
  	if h.perLogin[login] <= 0 {
  		delete(h.perLogin, login)
  	}
  }

  type wispSession struct {
  	h         *wispHandler
  	conn      *websocket.Conn
  	req       *http.Request
  	ctx       context.Context
  	cancel    context.CancelFunc
  	writeMu   sync.Mutex
  	mu        sync.Mutex // streams and buffered
  	streams   map[uint32]*wispStream
  	buffered  int
  	closeOnce sync.Once
  }

  type wispStream struct {
  	id     uint32
  	queue  chan []byte
  	done   chan struct{}
  	once   sync.Once
  	connMu sync.Mutex
  	conn   net.Conn
  	active atomic.Int64 // unix nanoseconds of the last data either way
  }

  func newWispSession(h *wispHandler, conn *websocket.Conn, r *http.Request) *wispSession {
  	ctx, cancel := context.WithCancel(r.Context())
  	return &wispSession{h: h, conn: conn, req: r, ctx: ctx, cancel: cancel, streams: map[uint32]*wispStream{}}
  }

  func (s *wispSession) run() {
  	defer s.closeAll()
  	s.conn.SetReadLimit(wispReadLimit)
  	_ = s.conn.SetReadDeadline(time.Now().Add(wispReadTimeout))
  	s.conn.SetPongHandler(func(string) error { return s.conn.SetReadDeadline(time.Now().Add(wispReadTimeout)) })
  	if s.write(wispContinuePacket(0, wispCredit)) != nil {
  		return
  	}
  	go s.watch()
  	for {
  		kind, msg, err := s.conn.ReadMessage()
  		if err != nil {
  			return
  		}
  		_ = s.conn.SetReadDeadline(time.Now().Add(wispReadTimeout))
  		if kind != websocket.BinaryMessage {
  			s.closeWith(websocket.CloseUnsupportedData, "binary Wisp packets only")
  			return
  		}
  		p, err := parseWispPacket(msg)
  		if err != nil {
  			s.closeWith(websocket.CloseProtocolError, err.Error())
  			return
  		}
  		// CONTINUE from a client and unknown types (a v2 INFO packet) are ignored.
  		switch p.Type {
  		case wispConnect:
  			s.connect(p)
  		case wispData:
  			s.data(p)
  		case wispClose:
  			s.closeStream(p.Stream, 0, false)
  		}
  	}
  }

  // watch re-checks the gate, pings the browser and closes idle streams.
  func (s *wispSession) watch() {
  	tick := time.NewTicker(wispGateInterval)
  	defer tick.Stop()
  	lastPing := time.Now()
  	for {
  		select {
  		case <-s.ctx.Done():
  			return
  		case now := <-tick.C:
  			if s.h.opts.Allowed(s.req) != nil {
  				s.closeWith(websocket.ClosePolicyViolation, "the guest network was switched off")
  				return
  			}
  			if now.Sub(lastPing) >= wispPingInterval {
  				lastPing = now
  				if s.conn.WriteControl(websocket.PingMessage, nil, now.Add(wispWriteTimeout)) != nil {
  					s.shutdown()
  					return
  				}
  			}
  			s.closeIdle(now)
  		}
  	}
  }

  func (s *wispSession) connect(p wispPacket) {
  	info, ok := parseWispConnect(p.Payload)
  	if p.Stream == 0 || !ok || info.StreamType != wispStreamTCP {
  		_ = s.write(wispClosePacket(p.Stream, wispCloseInvalid)) // UDP too (design §5)
  		return
  	}
  	s.mu.Lock()
  	if _, taken := s.streams[p.Stream]; taken {
  		s.mu.Unlock()
  		s.closeStream(p.Stream, wispCloseInvalid, true)
  		return
  	}
  	if len(s.streams) >= wispMaxStreams {
  		s.mu.Unlock()
  		_ = s.write(wispClosePacket(p.Stream, wispCloseThrottled))
  		return
  	}
  	st := &wispStream{id: p.Stream, queue: make(chan []byte, wispQueue), done: make(chan struct{})}
  	st.touch()
  	s.streams[p.Stream] = st
  	s.mu.Unlock()
  	go s.dial(st, info)
  }

  // dial resolves and checks the destination, connects, then copies both ways until the stream ends.
  func (s *wispSession) dial(st *wispStream, info wispConnectInfo) {
  	ctx, cancel := context.WithTimeout(s.ctx, wispDialTimeout)
  	defer cancel()
  	addrs, reason := s.h.opts.Policy().destinations(ctx, info.Host, info.Port)
  	if reason != 0 {
  		if reason == wispCloseBlocked {
  			s.h.logger.Debug("[unkernel] guest connection blocked by policy", "host", info.Host, "port", info.Port)
  		}
  		s.closeStream(st.id, reason, true)
  		return
  	}
  	var conn net.Conn
  	var err error
  	for _, a := range addrs {
  		if conn, err = s.h.opts.Dial(ctx, netip.AddrPortFrom(a, info.Port).String()); err == nil {
  			break
  		}
  	}
  	if err != nil {
  		s.closeStream(st.id, dialFailure(ctx, err), true)
  		return
  	}
  	if !st.attach(conn) {
  		_ = conn.Close() // the guest closed the stream while it dialed
  		return
  	}
  	go s.toGuest(st, conn)
  	s.toDestination(st, conn)
  }

  // dialFailure maps a failed dial to its CLOSE reason. Windows reports a refusal as WSAECONNREFUSED, which is not
  // syscall.ECONNREFUSED, hence the text check.
  func dialFailure(ctx context.Context, err error) byte {
  	var netErr net.Error
  	if ctx.Err() != nil || (errors.As(err, &netErr) && netErr.Timeout()) {
  		return wispCloseTimeout
  	}
  	if errors.Is(err, syscall.ECONNREFUSED) || strings.Contains(strings.ToLower(err.Error()), "refused") {
  		return wispCloseRefused
  	}
  	return wispCloseUnreachable
  }

  // toGuest copies destination bytes to the guest as DATA packets; the WebSocket is the back pressure.
  func (s *wispSession) toGuest(st *wispStream, conn net.Conn) {
  	buf := make([]byte, wispReadChunk)
  	for {
  		n, err := conn.Read(buf)
  		if n > 0 {
  			st.touch()
  			if s.write(encodeWispPacket(wispData, st.id, buf[:n])) != nil {
  				s.shutdown()
  				return
  			}
  		}
  		if err != nil {
  			reason := wispCloseNetwork
  			if errors.Is(err, io.EOF) {
  				reason = wispCloseVoluntary
  			}
  			s.closeStream(st.id, reason, true)
  			return
  		}
  	}
  }

  // toDestination writes the guest's queued DATA to the destination and grants new credit as the queue drains.
  func (s *wispSession) toDestination(st *wispStream, conn net.Conn) {
  	written := 0
  	for {
  		select {
  		case <-st.done:
  			return
  		case data := <-st.queue:
  			s.release(len(data))
  			_ = conn.SetWriteDeadline(time.Now().Add(wispStallTimeout))
  			if _, err := conn.Write(data); err != nil {
  				reason := wispCloseNetwork
  				var netErr net.Error
  				if errors.As(err, &netErr) && netErr.Timeout() {
  					reason = wispCloseTransfer
  				}
  				s.closeStream(st.id, reason, true)
  				return
  			}
  			st.touch()
  			written++
  			if queued := len(st.queue); written >= wispCredit/2 && queued <= wispCredit/2 {
  				written = 0
  				if s.write(wispContinuePacket(st.id, uint32(wispCredit-queued))) != nil {
  					s.shutdown()
  					return
  				}
  			}
  		}
  	}
  }

  func (s *wispSession) data(p wispPacket) {
  	if len(p.Payload) == 0 {
  		return
  	}
  	s.mu.Lock()
  	st := s.streams[p.Stream]
  	if st == nil {
  		s.mu.Unlock()
  		return // a stream that closed meanwhile
  	}
  	if s.buffered+len(p.Payload) > wispMaxBuffered {
  		s.mu.Unlock()
  		s.closeStream(p.Stream, wispCloseThrottled, true)
  		return
  	}
  	select {
  	case st.queue <- p.Payload:
  		s.buffered += len(p.Payload)
  		s.mu.Unlock()
  		st.touch()
  	default:
  		s.mu.Unlock()
  		s.closeStream(p.Stream, wispCloseThrottled, true) // the client ignored its credit
  	}
  }

  // closeStream ends a stream once. It closes the destination, drops what the guest queued and, with notify, tells
  // the client why.
  func (s *wispSession) closeStream(id uint32, reason byte, notify bool) {
  	s.mu.Lock()
  	st := s.streams[id]
  	delete(s.streams, id)
  	s.mu.Unlock()
  	if st == nil {
  		return
  	}
  	st.once.Do(func() {
  		close(st.done)
  		if conn := st.detach(); conn != nil {
  			_ = conn.Close()
  		}
  		for drained := false; !drained; {
  			select {
  			case data := <-st.queue:
  				s.release(len(data))
  			default:
  				drained = true
  			}
  		}
  		if notify {
  			_ = s.write(wispClosePacket(id, reason))
  		}
  	})
  }

  func (s *wispSession) closeIdle(now time.Time) {
  	var idle []uint32
  	s.mu.Lock()
  	for id, st := range s.streams {
  		if now.Sub(time.Unix(0, st.active.Load())) > wispIdleTimeout {
  			idle = append(idle, id)
  		}
  	}
  	s.mu.Unlock()
  	for _, id := range idle {
  		s.closeStream(id, wispCloseTransfer, true)
  	}
  }

  func (s *wispSession) release(n int) {
  	s.mu.Lock()
  	s.buffered -= n
  	s.mu.Unlock()
  }

  // write sends one packet; the WebSocket allows one writer at a time.
  func (s *wispSession) write(msg []byte) error {
  	s.writeMu.Lock()
  	defer s.writeMu.Unlock()
  	_ = s.conn.SetWriteDeadline(time.Now().Add(wispWriteTimeout))
  	return s.conn.WriteMessage(websocket.BinaryMessage, msg)
  }

  func (s *wispSession) closeWith(code int, text string) {
  	_ = s.conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, text), time.Now().Add(time.Second))
  	s.shutdown()
  }

  func (s *wispSession) shutdown() {
  	s.closeOnce.Do(func() {
  		s.cancel()
  		_ = s.conn.Close()
  	})
  }

  // closeAll ends the session: the WebSocket, then every stream and its destination.
  func (s *wispSession) closeAll() {
  	s.shutdown()
  	s.mu.Lock()
  	ids := make([]uint32, 0, len(s.streams))
  	for id := range s.streams {
  		ids = append(ids, id)
  	}
  	s.mu.Unlock()
  	for _, id := range ids {
  		s.closeStream(id, 0, false)
  	}
  }

  func (st *wispStream) touch() { st.active.Store(time.Now().UnixNano()) }

  // attach hands the dialed connection to the stream; false when the stream closed meanwhile.
  func (st *wispStream) attach(conn net.Conn) bool {
  	st.connMu.Lock()
  	defer st.connMu.Unlock()
  	select {
  	case <-st.done:
  		return false
  	default:
  		st.conn = conn
  		return true
  	}
  }

  func (st *wispStream) detach() net.Conn {
  	st.connMu.Lock()
  	defer st.connMu.Unlock()
  	conn := st.conn
  	st.conn = nil
  	return conn
  }
  ```
- [ ] **Run:** `go test ./internal/unkernel -count=1` and `go vet ./internal/unkernel`. Expected: `ok`, no vet output.
- [ ] **One race run** (the package is concurrency-heavy). The Windows toolchain is CGO-free, so use WSL if it has Go 1.27.4:
  ```powershell
  wsl -d Ubuntu-24.04 -- bash -lc 'cd /mnt/c/Users/Andi/Documents/repo/AuraGo/.worktrees/unkernel-net && go test -race ./internal/unkernel -count=1'
  ```
  Expected: `ok`. If WSL has no suitable Go, skip and say so in the report.
- [ ] **Commit:** detect-changes, then `git add -- internal/unkernel/wisp_server.go internal/unkernel/wisp_server_test.go`, then `git commit -m "feat(unkernel): Wisp endpoint for the guest network" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 5: Server wiring, status endpoint, preview path 404, route contract

**Files:**
- Modify:
  - `internal/server/unkernel_routes.go` (whole file);
  - `internal/unkernel/handler.go:127-129` and `:202-219`;
  - `internal/audit/audit_manifests.go:196`.
- Test: `internal/server/unkernel_routes_test.go`, `internal/unkernel/handler_test.go:143`.

- [ ] **Impact:** `registerUnkernelRoutes`, `writePreviewFallback`, `RouteContractManifest` (`node $gn impact "<name>" --direction upstream --repo C:\Users\Andi\Documents\repo\AuraGo` each).
- [ ] **Failing tests.**
  - In `internal/unkernel/handler_test.go` replace the row
    ```go
    		{http.MethodGet, "/unkernel/vm/0a1b2c/8000/", http.StatusServiceUnavailable, "text/html; charset=utf-8", "service worker"},
    ```
    with
    ```go
    		{http.MethodGet, "/unkernel/vm/0a1b2c/8000/", http.StatusNotFound, "text/plain; charset=utf-8", "preview is switched off"},
    ```
  - In `internal/server/unkernel_routes_test.go` add `"github.com/gorilla/websocket"` to the imports and append:
    ```go
    const unkernelTestSecret = "unkernel-test-secret"

    func unkernelNetworkServer(authEnabled, network bool) *Server {
    	cfg := &config.Config{}
    	cfg.Unkernel.Enabled = true
    	cfg.Unkernel.Network.Enabled = network
    	cfg.Auth.Enabled = authEnabled
    	cfg.Auth.SessionSecret = unkernelTestSecret
    	return &Server{Cfg: cfg}
    }

    func TestUnkernelStatusReportsTheNetworkGate(t *testing.T) {
    	session := &http.Cookie{Name: sessionCookieName, Value: createSessionValue(unkernelTestSecret, time.Now().Add(time.Hour))}
    	for _, tc := range []struct {
    		name          string
    		auth, network bool
    		remote        string
    		cookie        *http.Cookie
    		bearer        bool
    		want          string
    	}{
    		{"signed in", true, true, "192.0.2.10:5000", session, false, `{"network":true,"reason":""}`},
    		{"switched off", true, false, "192.0.2.10:5000", session, false, `{"network":false,"reason":"off"}`},
    		{"no session", true, true, "192.0.2.10:5000", nil, false, `{"network":false,"reason":"session"}`},
    		{"token", true, true, "192.0.2.10:5000", session, true, `{"network":false,"reason":"token"}`},
    		{"login off, remote", false, true, "192.0.2.10:5000", nil, false, `{"network":false,"reason":"login"}`},
    		{"login off, local", false, true, "127.0.0.1:5000", nil, false, `{"network":true,"reason":""}`},
    	} {
    		req := httptest.NewRequest(http.MethodGet, "/api/unkernel/status", nil)
    		req.RemoteAddr = tc.remote
    		if tc.cookie != nil {
    			req.AddCookie(tc.cookie)
    		}
    		if tc.bearer {
    			req.Header.Set("Authorization", "Bearer some-token")
    		}
    		rec := httptest.NewRecorder()
    		unkernelNetworkServer(tc.auth, tc.network).handleUnkernelStatus(rec, req)
    		if rec.Code != http.StatusOK || strings.TrimSpace(rec.Body.String()) != tc.want || rec.Header().Get("Cache-Control") != "no-store" {
    			t.Errorf("%s: %d %s", tc.name, rec.Code, rec.Body.String())
    		}
    	}
    	s := unkernelNetworkServer(true, true)
    	s.Cfg.Unkernel.Enabled = false
    	rec := httptest.NewRecorder()
    	s.handleUnkernelStatus(rec, httptest.NewRequest(http.MethodGet, "/api/unkernel/status", nil))
    	if rec.Code != http.StatusForbidden {
    		t.Errorf("unkernel off: %d", rec.Code)
    	}
    }

    func TestUnkernelWispRouteNeedsASameHostOrigin(t *testing.T) {
    	s := unkernelNetworkServer(false, true) // login off; httptest clients come from loopback
    	mux := http.NewServeMux()
    	mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
    	srv := httptest.NewServer(mux)
    	defer srv.Close()
    	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/unkernel/wisp"
    	if _, resp, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {"https://evil.example"}}); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
    		t.Fatalf("foreign origin: %v %+v", err, resp)
    	}
    	c, _, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {srv.URL}})
    	if err != nil {
    		t.Fatalf("same host: %v", err)
    	}
    	defer c.Close()
    	_ = c.SetReadDeadline(time.Now().Add(10 * time.Second))
    	if _, msg, err := c.ReadMessage(); err != nil || len(msg) != 9 || msg[0] != 0x03 {
    		t.Fatalf("handshake = %x, %v; want a CONTINUE on stream 0", msg, err)
    	}
    }
    ```
- [ ] **Run:**
  ```powershell
  go test ./internal/unkernel -run TestSwitchMethodsAndPaths -count=1
  go test ./internal/server -run '(?i)Unkernel' -count=1
  ```
  Expected FAIL: 503 instead of 404; `handleUnkernelStatus` undefined.
- [ ] **Implement the preview path.**
  - In `internal/unkernel/handler.go` replace
    ```go
    	if name == "vm" || strings.HasPrefix(name, "vm/") {
    		writePreviewFallback(w)
    		return
    	}
    ```
    with
    ```go
    	if name == "vm" || strings.HasPrefix(name, "vm/") {
    		// The guest preview is off (design §12): a page a guest serves would run as AuraGo itself.
    		writeText(w, http.StatusNotFound, "The guest preview is switched off in AuraGo.")
    		return
    	}
    ```
  - Delete `const previewFallback = …` and `func writePreviewFallback` (`:202-219`, with their comments).
- [ ] **Implement the routes.** Replace `internal/server/unkernel_routes.go` with:
  ```go
  package server

  import (
  	"encoding/json"
  	"errors"
  	"io/fs"
  	"net"
  	"net/http"

  	"aurago/internal/desktop"
  	"aurago/internal/unkernel"
  	"aurago/internal/webassets"
  )

  // unkernelFiles is the vendored unkernel page in the web asset set (assets/web-assets.json root ui/unkernel).
  var unkernelFiles fs.FS = webassets.Namespace("ui/unkernel")

  // registerUnkernelRoutes serves the browser Linux: the page at /unkernel/ (internal/unkernel), its guest network at
  // /api/unkernel/wisp, and the network gate the desktop window reads at /api/unkernel/status.
  //
  // registerUIRoutes calls it before its recovery check, so a full server without the asset set answers 503 with the
  // usual message. The standalone asset-recovery server (RunAssetRecovery) serves only its recovery UI and answers
  // 404 here as everywhere else. The session gate is the generic auth middleware; none of these paths is in a bypass
  // list.
  func (s *Server) registerUnkernelRoutes(mux *http.ServeMux) {
  	mux.Handle("/unkernel/", s.unkernelHandler(unkernelFiles))
  	mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
  	mux.HandleFunc("/api/unkernel/status", s.handleUnkernelStatus)
  }

  func (s *Server) unkernelHandler(files fs.FS) http.Handler {
  	return unkernel.NewHandler(unkernel.Options{Files: files, Enabled: s.unkernelEnabled, Logger: s.Logger})
  }

  // unkernelEnabled reads unkernel.enabled from the current config snapshot, so a Config UI change applies at once.
  func (s *Server) unkernelEnabled() bool {
  	cfg := s.ConfigSnapshot()
  	return cfg != nil && cfg.Unkernel.Enabled
  }

  func (s *Server) unkernelWispHandler() http.Handler {
  	return unkernel.NewWispHandler(unkernel.WispOptions{
  		Allowed: func(r *http.Request) error {
  			if why := s.unkernelNetworkRefusal(r); why != "" {
  				return errors.New(unkernelNetworkReasons[why])
  			}
  			return nil
  		},
  		Principal:   s.unkernelPrincipal,
  		CheckOrigin: desktop.SameHostWebSocketOrigin,
  		Policy:      s.unkernelDialPolicy,
  		Logger:      s.Logger,
  	})
  }

  // unkernelNetworkReasons are the 403 texts of /api/unkernel/wisp; their keys are the reason codes of
  // /api/unkernel/status.
  var unkernelNetworkReasons = map[string]string{
  	"off":     "The browser Linux has no network: unkernel.enabled or unkernel.network.enabled is off in the AuraGo configuration.",
  	"login":   "AuraGo's login is off, so the browser Linux's network works only in a browser on the AuraGo computer itself.",
  	"session": "The AuraGo session is not valid.",
  	"token":   "The browser Linux's network takes the page's session, not a token.",
  }

  // unkernelNetworkRefusal says why r may not use the guest network now, or "" when it may (design §5 and §12,
  // point 2). The conditions:
  //   - both switches on;
  //   - no bearer token (only the page uses the network);
  //   - with login on, a valid session;
  //   - with login off, only a browser on the AuraGo computer itself (loopback, after the trusted-proxy rules).
  func (s *Server) unkernelNetworkRefusal(r *http.Request) string {
  	cfg := s.ConfigSnapshot()
  	if cfg == nil || !cfg.Unkernel.Enabled || !cfg.Unkernel.Network.Enabled {
  		return "off"
  	}
  	if r.Header.Get("Authorization") != "" {
  		return "token"
  	}
  	if !cfg.Auth.Enabled {
  		if ip := net.ParseIP(ClientIP(r, cfg.Server.HTTPS.BehindProxy)); ip == nil || !ip.IsLoopback() {
  			return "login"
  		}
  		return ""
  	}
  	if !IsAuthenticated(r, cfg.Auth.SessionSecret) {
  		return "session"
  	}
  	return ""
  }

  // unkernelPrincipal keys the per-login connection limit: the session nonce (stable across renewal), or one shared
  // key when login is off.
  func (s *Server) unkernelPrincipal(r *http.Request) string {
  	cfg := s.ConfigSnapshot()
  	if c, err := r.Cookie(sessionCookieName); err == nil && c.Value != "" && cfg != nil && cfg.Auth.Enabled {
  		return "s:" + sessionNonce(c.Value)
  	}
  	return "local"
  }

  // unkernelDialPolicy builds the dial policy from the current config, so Config UI changes apply to new streams.
  func (s *Server) unkernelDialPolicy() *unkernel.DialPolicy {
  	cfg := s.ConfigSnapshot()
  	if cfg == nil {
  		return &unkernel.DialPolicy{}
  	}
  	return &unkernel.DialPolicy{AllowLAN: cfg.Unkernel.Network.AllowLAN, AllowedHosts: cfg.Unkernel.Network.AllowedHosts}
  }

  // handleUnkernelStatus tells the desktop window whether the guest network may run for this browser, and if not, why.
  func (s *Server) handleUnkernelStatus(w http.ResponseWriter, r *http.Request) {
  	w.Header().Set("Cache-Control", "no-store")
  	if r.Method != http.MethodGet {
  		w.Header().Set("Allow", "GET")
  		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
  		return
  	}
  	if !s.unkernelEnabled() {
  		http.Error(w, "The browser Linux (unkernel) is switched off: unkernel.enabled in the AuraGo configuration.", http.StatusForbidden)
  		return
  	}
  	why := s.unkernelNetworkRefusal(r)
  	w.Header().Set("Content-Type", "application/json")
  	_ = json.NewEncoder(w).Encode(struct {
  		Network bool   `json:"network"`
  		Reason  string `json:"reason"`
  	}{why == "", why})
  }
  ```
- [ ] **Route contract.** In `internal/audit/audit_manifests.go` replace
  ```go
  		{Pattern: "/api/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "misc"},
  ```
  with
  ```go
  		// Browser Linux guest network (internal/server/unkernel_routes.go): the Wisp WebSocket and its status JSON, session only.
  		{Pattern: "/api/unkernel/", Methods: []string{"GET"}, Auth: "session", Category: "desktop", ContentTypes: []string{"application/json", "websocket"}},
  		{Pattern: "/api/", Methods: []string{"GET", "POST", "PUT", "DELETE"}, Auth: "session", Category: "misc"},
  ```
- [ ] **Run:**
  ```powershell
  go vet ./internal/unkernel ./internal/server
  go test ./internal/unkernel -count=1
  go test ./internal/server -run '(?i)(Unkernel|GzipMiddleware)' -count=1
  go test ./internal/audit -run '(?i)Manifest' -count=1
  ```
  Expected: no vet output, three `ok`.
- [ ] **Commit:** detect-changes, then `git add -- internal/server/unkernel_routes.go internal/server/unkernel_routes_test.go internal/unkernel/handler.go internal/unkernel/handler_test.go internal/audit/audit_manifests.go`, then `git commit -m "feat(unkernel): serve the guest network and its status; preview path answers 404" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Review R-A (security-agent): Tasks 1-5

One combined review of `git diff main...feat/unkernel-net -- internal/`. Report Critical and Important findings only. Check list:
- **SSRF classification:**
  - every address class of design §5, including IPv4-mapped IPv6, the 198.18/15 fake range and fd00:ec2::254;
  - DNS answers checked before any dial, and only checked addresses dialed;
  - the escape hatch admits loopback only.
- **Hostile client:**
  - a client that ignores credit, sends huge messages, opens 129 streams, reuses stream ids or sends text;
  - bounded memory: 64-packet queues, 16 MiB per connection, 72 KiB read limit;
  - no blocked reader and no goroutine leak when the browser or a destination stalls.
- **Gate:**
  - Origin check before the upgrade;
  - bearer refused;
  - the login-off loopback rule with and without `behind_proxy`;
  - the 2-second re-check closes the connection.
- **Information:** nothing beyond host and port logged, at debug level.

Fixes go to maker-agent; the controller checks the diff and reruns Task 5's commands.

### Task 6: Page patches 0003 and 0004, rebuild of `ui/unkernel/`

**Files:**
- Create: `scripts/unkernel/patches/0003-no-guest-preview.patch`, `scripts/unkernel/patches/0004-network-through-aurago.patch`.
- Modify: `scripts/unkernel/pin.json` (`patches`; `files` regenerated).
- Regenerate: `ui/unkernel/**`.

Both patches change MIT page code only. Every edit below names the text after patches 0001 and 0002.

- [ ] **Step 1: clone and apply 0001-0002** (PowerShell, network):
  ```powershell
  $src = 'C:\disposable\ukw2-src'
  $wt  = 'C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel-net'
  $out = "$wt\scripts\unkernel\patches"
  git -c core.autocrlf=false -c core.longpaths=true -c advice.detachedHead=false clone --quiet --depth 1 --branch v0.3.0-261130-3ef745b https://github.com/pithings/unkernel.git $src
  git -C $src -c core.autocrlf=false apply --whitespace=nowarn "$out\0001-base-path.patch"
  git -C $src -c core.autocrlf=false apply --whitespace=nowarn "$out\0002-no-external-reach.patch"
  git -C $src -c core.autocrlf=false commit -qam "AuraGo patches 0001-0002"
  ```
  Expected: no output, exit 0. The clone is data; nothing in it runs here.
- [ ] **Step 2: edits for 0003 (guest preview off)** in `$src` (Edit tool; tabs as in the files):
  1. `web/src/preview.ts`:
     - Replace `import { serviceWorker, swSupported } from "./sw.ts";` with `import { serviceWorker } from "./sw.ts";`.
     - Replace
       ```ts
       /** Service workers exist (secure contexts: https, localhost). */
       export const previewSupported = swSupported;
       ```
       with
       ```ts
       /** AuraGo: the guest preview is off (AuraGo design §12): a page a guest serves would run on AuraGo's origin, as AuraGo itself. */
       export const previewSupported = (): boolean => false;
       ```
     - Replace
       ```ts
       	vmId = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
       	serveWebSockets(vmId, () => vm);
       ```
       with
       ```ts
       	vmId = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
       	// AuraGo: no preview, so no relay for guest pages' WebSockets and no service worker.
       	if (!previewSupported()) { attached(); return; }
       	serveWebSockets(vmId, () => vm);
       ```
     - In `openPreview`, after the line `export function openPreview(port: number | string = lastPreviewPort(), path = "/", { show = true }: { show?: boolean } = {}): boolean {` insert `	if (!previewSupported()) return false; // AuraGo: the preview is off`.
     - In `togglePreview`, after the line `export function togglePreview(): void {` insert `	if (!previewSupported()) return; // AuraGo: the preview is off`.
  2. `web/src/sw.ts`: replace
     ```ts
     export function dropLegacyScope(): void {
     	// AuraGo: scope / is AuraGo's own service worker (/sw.js), never this page's; leave it alone.
     }
     ```
     with
     ```ts
     export function dropLegacyScope(): void {
     	// AuraGo: scope / is AuraGo's own service worker (/sw.js), never this page's; leave it alone.
     	// AuraGo: the guest preview is off (AuraGo design §12). Drop the preview worker that a Stage 1 page registered,
     	// by its exact scope: getRegistration() would also match AuraGo's own worker at /.
     	if (!swSupported()) return;
     	const scope = new URL(SCOPE, location.href).href;
     	navigator.serviceWorker.getRegistrations()
     		.then((all) => Promise.all(all.filter((r) => r.scope === scope).map((r) => r.unregister())))
     		.catch(() => {});
     }
     ```
  3. `web/public/vm-sw.js`: replace the whole file with
     ```js
     // SPDX-License-Identifier: MIT
     // Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
     // AuraGo: the guest preview is off (AuraGo design §12): a page a guest serves would run on AuraGo's origin, as
     // AuraGo itself. This worker only removes a registration that an older build made at scope /unkernel/vm/, and
     // answers what it still sees with 404.
     "use strict";
     self.addEventListener("install", () => { self.skipWaiting(); });
     self.addEventListener("activate", (event) => { event.waitUntil(self.registration.unregister()); });
     self.addEventListener("fetch", (event) => {
     	event.respondWith(new Response("The guest preview is switched off in AuraGo.\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } }));
     });
     ```
  4. `web/src/open.ts`: replace
     ```ts
     	if (GUEST_HOST.test(u.hostname.replace(/\.$/, ""))) {
     		if (u.protocol !== "http:") return { kind: "refused", msg: `the preview reaches the guest's servers over plain http only: ${u.href}` };
     		return { kind: "preview", url: u.href, port: u.port ? Number(u.port) : 80, path: u.pathname + u.search + u.hash };
     	}
     ```
     with
     ```ts
     	// AuraGo: the guest preview is off (AuraGo design §12); a browser inside the guest shows its own servers.
     	if (GUEST_HOST.test(u.hostname.replace(/\.$/, ""))) return { kind: "refused", msg: `the guest preview is switched off in AuraGo: open ${u.href} with a browser inside the Linux (curl, w3m, or Ladybird, Firefox or Chromium from the apps)` };
     ```
  5. `web/src/components/applets/Ports.tsx`: replace
     ```tsx
     			{web && (
     				<RowButton id={`tb-ports-open-${p.port}`}
     ```
     with
     ```tsx
     			{/* AuraGo: the preview is off (previewSupported() is false), so no Open */}
     			{web && sw && (
     				<RowButton id={`tb-ports-open-${p.port}`}
     ```
  6. `web/src/components/Settings.tsx`: replace
     ```tsx
     	if (!previewSupported()) return <p id="preview-status" className="text-muted">Needs a secure context (https or localhost): the preview runs on a service worker.</p>;
     ```
     with
     ```tsx
     	if (!previewSupported()) return <p id="preview-status" className="text-muted">The guest preview is off in AuraGo: a page the guest serves would run as AuraGo itself. Open guest web servers with a browser inside the Linux (curl, w3m, or Ladybird, Firefox or Chromium from the apps).</p>;
     ```
  7. `web/src/keys.ts`:
     - Delete the line `import { togglePreview } from "./preview.ts";`.
     - Replace
       ```ts
       	{ id: "preview", group: "app", keys: ["p"], label: "Browser: a web server in the guest (the last port, or 8000; in front, minimizes it)", brief: "browser", run: () => togglePreview() },
       ```
       with
       ```ts
       	{ id: "preview", group: "app", keys: ["p"], label: "Browser: the guest preview, switched off in AuraGo", brief: "browser", run: () => KW.ui!.toast("The guest preview is off in AuraGo: open guest web servers with a browser inside the Linux") },
       ```
- [ ] **Step 3: export 0003.**
  ```powershell
  git -C $src -c core.autocrlf=false diff --no-color --no-ext-diff --no-textconv --no-renames --src-prefix=a/ --dst-prefix=b/ --output="$out\0003-no-guest-preview.patch"
  git -C $src -c core.autocrlf=false diff --stat
  git -C $src -c core.autocrlf=false commit -qam "AuraGo patch 0003"
  ```
  Expected `--stat`: exactly `web/public/vm-sw.js`, `web/src/components/Settings.tsx`, `web/src/components/applets/Ports.tsx`, `web/src/keys.ts`, `web/src/open.ts`, `web/src/preview.ts`, `web/src/sw.ts`.
- [ ] **Step 4: edits for 0004 (network through AuraGo)** in `$src`:
  1. `web/src/download.ts`: replace
     ```ts
     	const direct = opts.mirror ? f.mirror! : f.cors ? f.url : null;
     ```
     with
     ```ts
     	// AuraGo: no direct fetch() of `cors` or `mirror` files. Every download goes as plain http over the page's Wisp
     	// connection to AuraGo (the page CSP keeps connect-src 'self'); a file served only over https fails here, and
     	// the app's own script fetches it inside the guest.
     	const direct = null as string | null;
     ```
  2. `web/src/components/Options.tsx`:
     - Replace
       ```tsx
       					<Radio id="opt-net-default" name="net" value="default" current={o.net} label="Wisp" />
       					<Radio id="opt-net-custom" name="net" value="custom" current={o.net} label="Wisp, custom servers" />
       ```
       with
       ```tsx
       					<Radio id="opt-net-default" name="net" value="default" current={o.net} label="Through AuraGo" />
       ```
     - Replace
       ```tsx
       				<small className="text-[11.5px] text-faint">Through {__KW_WISP__.length ? "this page's" : "this project's"} Wisp server, which sees the guest's connections.</small>
       ```
       with
       ```tsx
       				<small className="text-[11.5px] text-faint">Through AuraGo's Wisp endpoint, which sees the guest's connections and lets them reach public addresses only.</small>
       ```
  3. `web/src/components/applets/Network.tsx`:
     - Four substring replacements (each old text occurs once):

       | Old | New |
       | --- | --- |
       | `Internet through Wisp, ` | `Internet through AuraGo, ` |
       | `, Wisp server ${` | `, AuraGo at ${` |
       | `label: "Wisp tunnel", title: "The guest's connections go through a Wisp server"` | `label: "AuraGo", title: "The guest's connections go through AuraGo (Wisp), to public addresses only"` |
       | `next === "wisp" ? "Wisp tunnel" : "Tailscale"` | `next === "wisp" ? "Internet through AuraGo" : "Tailscale"` |

     - Two whole lines in `PathSketch` (tabs as in the file). Replace
       ```ts
       	const wisp = servers.length === 1 ? hostOf(servers[0]!).replace(/:\d+$/, "") : `Wisp ×${servers.length}`;
       	const wispTitle = `Wisp server${servers.length > 1 ? "s (the first to answer)" : ""}: ${servers.join(", ")}`;
       ```
       with
       ```ts
       	const wisp = "AuraGo";
       	const wispTitle = `AuraGo's Wisp endpoint: ${servers.join(", ")}`;
       ```
- [ ] **Step 5: export 0004.**
  ```powershell
  git -C $src -c core.autocrlf=false diff --no-color --no-ext-diff --no-textconv --no-renames --src-prefix=a/ --dst-prefix=b/ --output="$out\0004-network-through-aurago.patch"
  git -C $src -c core.autocrlf=false diff --stat
  ```
  Expected `--stat`: exactly `web/src/components/Options.tsx`, `web/src/components/applets/Network.tsx`, `web/src/download.ts`.
- [ ] **Step 6: pin the patch order.** In `scripts/unkernel/pin.json` replace the `patches` array with:
  ```json
    "patches": [
      "0001-base-path.patch",
      "0002-no-external-reach.patch",
      "0003-no-guest-preview.patch",
      "0004-network-through-aurago.patch"
    ],
  ```
- [ ] **Step 7: build** (PowerShell, worktree root, network):
  ```powershell
  node scripts/unkernel/vendor.mjs --work C:\disposable\ukw2
  ```
  Expected tail:
  - `[unkernel] release debian.erofs ok (77791232 bytes)`;
  - `[unkernel] wrote ui/unkernel/ (<N> files) and pin.json`.

  If the Windows build fails, use the `node:24-bookworm` container or WSL fallback of the Stage 1 plan (Task 3, Step 2) with `--work /tmp/ukw2`.
- [ ] **Step 8: check and guards.**
  ```powershell
  node scripts/unkernel/vendor.mjs --check
  go test ./ui -run '^(TestShippedWebAssetsLoadNothingExternal|TestUIAvoidsCookieConsentClassPrefix)$' -count=1
  go test ./internal/unkernel -count=1
  git diff --stat -- ui/unkernel
  Select-String -Path ui\unkernel\vm-sw.js -Pattern 'switched off in AuraGo'
  ```
  Expected:
  - `check ok: … the patches apply to 3ef745b6d1bb` and two `ok`;
  - the stat shows only `ui/unkernel/assets/*` bundles, `ui/unkernel/vm-sw.js` and `index.html` (asset hashes) changing, no release file;
  - one match in `vm-sw.js`.
- [ ] **Commit:** detect-changes, then:
  ```powershell
  git add -- scripts/unkernel/patches/0003-no-guest-preview.patch scripts/unkernel/patches/0004-network-through-aurago.patch scripts/unkernel/pin.json
  git add -f -- ui/unkernel
  (git ls-files ui/unkernel | Measure-Object).Count
  ((Get-Content scripts/unkernel/pin.json -Raw | ConvertFrom-Json).files.PSObject.Properties | Measure-Object).Count
  ```
  Both counts must be equal. Then `git commit -m "feat(unkernel): page patches for the guest network (preview off, downloads over Wisp)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 7: Config UI and its translations

**Files:**
- Modify: `ui/cfg/virtual_desktop.js:277-286`, `ui/config_unkernel_test.go`, `ui/lang/config/common/<16>.json`, `ui/lang/config/virtual_desktop/<16>.json`.
- Scratch: `C:\disposable\unkernel-net\set-locale-keys.mjs`, `C:\disposable\unkernel-net\config-keys.json`.

- [ ] **Impact:** `vdCfgUnkernel` (JS; the index may answer UNKNOWN, so confirm with Grep that only `ui/cfg/virtual_desktop.js` calls it).
- [ ] **Failing test.** In `ui/config_unkernel_test.go`:
  - Replace the marker list of `TestConfigUnkernelBlockIsWired` with:
    ```go
    	for _, marker := range []string{
    		"html += vdCfgUnkernel();",
    		"function vdCfgUnkernel()",
    		"const prefix = 'config.unkernel.';",
    		"'unkernel.enabled'",
    		"'unkernel.network.enabled'",
    		"'unkernel.network.allow_lan'",
    		`data-path="unkernel.network.allowed_hosts" data-type="array-lines"`,
    	} {
    ```
  - Replace the `keys` map of `TestConfigUnkernelTranslations` with:
    ```go
    	keys := map[string][]string{
    		"common":          {"config.unkernel.title", "config.unkernel.help", "config.unkernel.enabled", "config.unkernel.network_enabled", "config.unkernel.network_allow_lan", "config.unkernel.network_allowed_hosts"},
    		"virtual_desktop": {"config.unkernel.enabled_help", "config.unkernel.network_enabled_help", "config.unkernel.network_allow_lan_help", "config.unkernel.network_allowed_hosts_help"},
    	}
    ```
- [ ] **Run:** `go test ./ui -run '(?i)ConfigUnkernel' -count=1`. Expected FAIL: missing markers and keys.
- [ ] **Implement the UI block.** Replace `function vdCfgUnkernel() { … }` in `ui/cfg/virtual_desktop.js` with:
  ```js
  function vdCfgUnkernel() {
      const data = configData.unkernel || (configData.unkernel = {});
      if (typeof data.enabled !== 'boolean') data.enabled = true;
      const net = data.network || (data.network = {});
      if (typeof net.enabled !== 'boolean') net.enabled = true;
      if (typeof net.allow_lan !== 'boolean') net.allow_lan = false;
      if (!Array.isArray(net.allowed_hosts)) net.allowed_hosts = [];
      const prefix = 'config.unkernel.';
      let html = '<h3>' + t(prefix + 'title') + '</h3><p class="field-help">' + t(prefix + 'help') + '</p>';
      html += '<div class="field-grid two-cols">';
      html += vdCfgToggleRow(prefix + 'enabled', '', data.enabled === true, 'unkernel.enabled');
      html += vdCfgToggleRow(prefix + 'network_enabled', '', net.enabled === true, 'unkernel.network.enabled');
      html += vdCfgToggleRow(prefix + 'network_allow_lan', '', net.allow_lan === true, 'unkernel.network.allow_lan');
      html += '</div>';
      html += vdCfgField(prefix + 'network_allowed_hosts', '',
          '<textarea class="field-input" data-path="unkernel.network.allowed_hosts" data-type="array-lines" rows="3" placeholder="192.168.1.10:8080">' +
          escapeHtml(net.allowed_hosts.join('\n')) + '</textarea>');
      return html;
  }
  ```
- [ ] **Write the locale tool** `C:\disposable\unkernel-net\set-locale-keys.mjs`. It replaces the value of a key that exists and inserts new keys after an anchor (used by Tasks 7 and 8):
  ```js
  // Sets translation keys in AuraGo locale files: an existing key gets the new value on its own line, new keys go after
  // an anchor key; each file keeps its line ends and indent. Usage: node set-locale-keys.mjs <repo root> <keys.json>
  // keys.json: { "groups": [ { "dir": "ui/lang/desktop", "anchor": "desktop.unkernel_tab_blocked", "langs": { "en": { "k": "v" } } } ] }
  import { readFile, writeFile } from "node:fs/promises";
  import path from "node:path";

  const [root, keysFile] = process.argv.slice(2);
  if (!root || !keysFile) {
  	console.error("usage: node set-locale-keys.mjs <repo root> <keys.json>");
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
  		const lineOf = (key) => lines.findIndex((l) => l.trimStart().startsWith(`${JSON.stringify(key)}:`));
  		let changed = 0;
  		const fresh = [];
  		for (const [key, value] of Object.entries(entries)) {
  			if (!Object.hasOwn(before, key)) {
  				fresh.push([key, value]);
  				continue;
  			}
  			if (before[key] === value) continue;
  			const at = lineOf(key);
  			if (at < 0) {
  				console.error(`${file}: ${key} is not on a line of its own`);
  				failed = true;
  				continue;
  			}
  			const indent = /^\s*/.exec(lines[at])[0];
  			const comma = lines[at].trimEnd().endsWith(",") ? "," : "";
  			lines[at] = `${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}${comma}`;
  			changed++;
  		}
  		if (fresh.length) {
  			const at = lineOf(group.anchor);
  			if (at < 0) {
  				console.error(`${file}: anchor ${group.anchor} not found`);
  				failed = true;
  				continue;
  			}
  			const indent = /^\s*/.exec(lines[at])[0];
  			const anchorHadComma = lines[at].trimEnd().endsWith(",");
  			if (!anchorHadComma) lines[at] = `${lines[at].trimEnd()},`;
  			lines.splice(at + 1, 0, ...fresh.map(([k, v], i) => `${indent}${JSON.stringify(k)}: ${JSON.stringify(v)}${i < fresh.length - 1 || anchorHadComma ? "," : ""}`));
  		}
  		if (!changed && !fresh.length) continue;
  		const out = lines.join(eol);
  		const after = JSON.parse(out);
  		if (Object.keys(after).length !== Object.keys(before).length + fresh.length || Object.entries(entries).some(([k, v]) => after[k] !== v)) {
  			console.error(`${file}: verification failed`);
  			failed = true;
  			continue;
  		}
  		await writeFile(file, out);
  		console.log(`${path.relative(root, file)}: ${changed} changed, ${fresh.length} added`);
  	}
  }
  process.exit(failed ? 1 : 0);
  ```
- [ ] **Write `C:\disposable\unkernel-net\config-keys.json`.** All characters are literal UTF-8; no `\u` escapes.
  ```json
  {
    "groups": [
      {
        "dir": "ui/lang/config/common",
        "anchor": "config.unkernel.enabled",
        "langs": {
          "en": {"config.unkernel.help": "Desktop app with a real Linux (Alpine or Debian) that runs in the browser: a kernel compiled to WebAssembly. AuraGo serves the page and its files and carries the Linux's internet connections, to public addresses only; the Linux itself runs in the browser, not on the server.", "config.unkernel.network_enabled": "Internet for the browser Linux", "config.unkernel.network_allow_lan": "Allow LAN addresses", "config.unkernel.network_allowed_hosts": "Allowed LAN destinations"},
          "de": {"config.unkernel.help": "Desktop-App mit einem echten Linux (Alpine oder Debian), das im Browser läuft: ein nach WebAssembly übersetzter Kernel. AuraGo liefert die Seite und ihre Dateien aus und leitet die Internetverbindungen des Linux weiter, nur zu öffentlichen Adressen; das Linux selbst läuft im Browser, nicht auf dem Server.", "config.unkernel.network_enabled": "Internet für das Browser-Linux", "config.unkernel.network_allow_lan": "LAN-Adressen erlauben", "config.unkernel.network_allowed_hosts": "Erlaubte LAN-Ziele"},
          "fr": {"config.unkernel.help": "Application de bureau avec un vrai Linux (Alpine ou Debian) qui tourne dans le navigateur : un noyau compilé en WebAssembly. AuraGo fournit la page et ses fichiers et achemine les connexions Internet du Linux, uniquement vers des adresses publiques ; le Linux lui-même tourne dans le navigateur, pas sur le serveur.", "config.unkernel.network_enabled": "Internet pour le Linux du navigateur", "config.unkernel.network_allow_lan": "Autoriser les adresses du réseau local", "config.unkernel.network_allowed_hosts": "Destinations du réseau local autorisées"},
          "es": {"config.unkernel.help": "Aplicación de escritorio con un Linux real (Alpine o Debian) que se ejecuta en el navegador: un kernel compilado a WebAssembly. AuraGo sirve la página y sus archivos y encamina las conexiones a Internet del Linux, solo a direcciones públicas; el Linux en sí se ejecuta en el navegador, no en el servidor.", "config.unkernel.network_enabled": "Internet para el Linux del navegador", "config.unkernel.network_allow_lan": "Permitir direcciones de la LAN", "config.unkernel.network_allowed_hosts": "Destinos de la LAN permitidos"},
          "it": {"config.unkernel.help": "App desktop con un vero Linux (Alpine o Debian) che gira nel browser: un kernel compilato in WebAssembly. AuraGo serve la pagina e i suoi file e inoltra le connessioni Internet del Linux, solo verso indirizzi pubblici; il Linux stesso gira nel browser, non sul server.", "config.unkernel.network_enabled": "Internet per il Linux nel browser", "config.unkernel.network_allow_lan": "Consenti indirizzi LAN", "config.unkernel.network_allowed_hosts": "Destinazioni LAN consentite"},
          "pt": {"config.unkernel.help": "App de desktop com um Linux real (Alpine ou Debian) que roda no navegador: um kernel compilado para WebAssembly. O AuraGo entrega a página e os arquivos e encaminha as conexões de Internet do Linux, só para endereços públicos; o próprio Linux roda no navegador, não no servidor.", "config.unkernel.network_enabled": "Internet para o Linux no navegador", "config.unkernel.network_allow_lan": "Permitir endereços da LAN", "config.unkernel.network_allowed_hosts": "Destinos da LAN permitidos"},
          "nl": {"config.unkernel.help": "Desktop-app met een echte Linux (Alpine of Debian) die in de browser draait: een kernel die naar WebAssembly is vertaald. AuraGo levert de pagina en haar bestanden en stuurt de internetverbindingen van de Linux door, alleen naar publieke adressen; de Linux zelf draait in de browser, niet op de server.", "config.unkernel.network_enabled": "Internet voor de browser-Linux", "config.unkernel.network_allow_lan": "LAN-adressen toestaan", "config.unkernel.network_allowed_hosts": "Toegestane LAN-bestemmingen"},
          "da": {"config.unkernel.help": "Skrivebordsapp med en rigtig Linux (Alpine eller Debian), der kører i browseren: en kerne oversat til WebAssembly. AuraGo leverer siden og dens filer og sender Linux' internetforbindelser videre, kun til offentlige adresser; selve Linux kører i browseren, ikke på serveren.", "config.unkernel.network_enabled": "Internet til browser-Linux", "config.unkernel.network_allow_lan": "Tillad LAN-adresser", "config.unkernel.network_allowed_hosts": "Tilladte LAN-mål"},
          "no": {"config.unkernel.help": "Skrivebordsapp med en ekte Linux (Alpine eller Debian) som kjører i nettleseren: en kjerne kompilert til WebAssembly. AuraGo leverer siden og filene og videresender Linux-ens internettforbindelser, bare til offentlige adresser; selve Linux kjører i nettleseren, ikke på serveren.", "config.unkernel.network_enabled": "Internett for nettleser-Linux", "config.unkernel.network_allow_lan": "Tillat LAN-adresser", "config.unkernel.network_allowed_hosts": "Tillatte LAN-mål"},
          "sv": {"config.unkernel.help": "Skrivbordsapp med ett riktigt Linux (Alpine eller Debian) som körs i webbläsaren: en kärna kompilerad till WebAssembly. AuraGo levererar sidan och dess filer och vidarebefordrar Linux internetanslutningar, bara till publika adresser; själva Linux körs i webbläsaren, inte på servern.", "config.unkernel.network_enabled": "Internet för webbläsar-Linux", "config.unkernel.network_allow_lan": "Tillåt LAN-adresser", "config.unkernel.network_allowed_hosts": "Tillåtna LAN-mål"},
          "pl": {"config.unkernel.help": "Aplikacja pulpitu z prawdziwym Linuksem (Alpine lub Debian), który działa w przeglądarce: jądro skompilowane do WebAssembly. AuraGo serwuje stronę i jej pliki oraz przekazuje połączenia internetowe Linuksa, tylko na adresy publiczne; sam Linux działa w przeglądarce, nie na serwerze.", "config.unkernel.network_enabled": "Internet dla Linuksa w przeglądarce", "config.unkernel.network_allow_lan": "Zezwól na adresy LAN", "config.unkernel.network_allowed_hosts": "Dozwolone cele w LAN"},
          "cs": {"config.unkernel.help": "Aplikace pro plochu se skutečným Linuxem (Alpine nebo Debian), který běží v prohlížeči: jádro přeložené do WebAssembly. AuraGo dodává stránku a její soubory a předává internetová spojení Linuxu, jen na veřejné adresy; samotný Linux běží v prohlížeči, ne na serveru.", "config.unkernel.network_enabled": "Internet pro Linux v prohlížeči", "config.unkernel.network_allow_lan": "Povolit adresy v LAN", "config.unkernel.network_allowed_hosts": "Povolené cíle v LAN"},
          "el": {"config.unkernel.help": "Εφαρμογή επιφάνειας εργασίας με ένα πραγματικό Linux (Alpine ή Debian) που τρέχει στον περιηγητή: ένας πυρήνας μεταγλωττισμένος σε WebAssembly. Το AuraGo σερβίρει τη σελίδα και τα αρχεία της και προωθεί τις συνδέσεις του Linux στο διαδίκτυο, μόνο προς δημόσιες διευθύνσεις· το ίδιο το Linux τρέχει στον περιηγητή, όχι στον διακομιστή.", "config.unkernel.network_enabled": "Διαδίκτυο για το Linux του περιηγητή", "config.unkernel.network_allow_lan": "Να επιτρέπονται διευθύνσεις LAN", "config.unkernel.network_allowed_hosts": "Επιτρεπόμενοι προορισμοί LAN"},
          "hi": {"config.unkernel.help": "असली Linux (Alpine या Debian) वाला डेस्कटॉप ऐप, जो ब्राउज़र में चलता है: WebAssembly में कंपाइल किया गया कर्नेल। AuraGo पेज और उसकी फ़ाइलें देता है और Linux के इंटरनेट कनेक्शन आगे भेजता है, केवल सार्वजनिक पतों तक; Linux खुद ब्राउज़र में चलता है, सर्वर पर नहीं।", "config.unkernel.network_enabled": "ब्राउज़र Linux के लिए इंटरनेट", "config.unkernel.network_allow_lan": "LAN पतों की अनुमति दें", "config.unkernel.network_allowed_hosts": "अनुमत LAN गंतव्य"},
          "ja": {"config.unkernel.help": "ブラウザー内で動く本物の Linux (Alpine または Debian) のデスクトップアプリです。WebAssembly にコンパイルされたカーネルで動きます。AuraGo はページとそのファイルを配信し、Linux のインターネット接続を公開アドレスにだけ中継します。Linux 自体はサーバーではなくブラウザーで動きます。", "config.unkernel.network_enabled": "ブラウザー Linux のインターネット", "config.unkernel.network_allow_lan": "LAN アドレスを許可する", "config.unkernel.network_allowed_hosts": "許可する LAN の接続先"},
          "zh": {"config.unkernel.help": "一个桌面应用，内含在浏览器中运行的真实 Linux（Alpine 或 Debian）：编译为 WebAssembly 的内核。AuraGo 提供页面及其文件，并转发 Linux 的互联网连接，仅限公共地址；Linux 本身在浏览器中运行，而不是在服务器上。", "config.unkernel.network_enabled": "浏览器 Linux 的互联网", "config.unkernel.network_allow_lan": "允许局域网地址", "config.unkernel.network_allowed_hosts": "允许的局域网目标"}
        }
      },
      {
        "dir": "ui/lang/config/virtual_desktop",
        "anchor": "config.unkernel.enabled_help",
        "langs": {
          "en": {"config.unkernel.network_enabled_help": "The Linux's connections go out through AuraGo, to public internet addresses only. Off: the Linux starts without a network.", "config.unkernel.network_allow_lan_help": "Lets the Linux reach addresses in the LAN, but only those listed below. Loopback, cloud metadata and AuraGo's own addresses stay blocked.", "config.unkernel.network_allowed_hosts_help": "One entry per line: host:port (e.g. 192.168.1.10:8080) or a network in CIDR form (e.g. 192.168.1.0/24). Used only when LAN addresses are allowed; other entries are ignored."},
          "de": {"config.unkernel.network_enabled_help": "Die Verbindungen des Linux gehen über AuraGo hinaus, nur zu öffentlichen Internetadressen. Aus: Das Linux startet ohne Netzwerk.", "config.unkernel.network_allow_lan_help": "Lässt das Linux Adressen in deinem LAN erreichen, aber nur die unten eingetragenen. Loopback, Cloud-Metadaten und AuraGos eigene Adressen bleiben gesperrt.", "config.unkernel.network_allowed_hosts_help": "Ein Eintrag pro Zeile: host:port (z. B. 192.168.1.10:8080) oder ein Netz in CIDR-Form (z. B. 192.168.1.0/24). Gilt nur, wenn LAN-Adressen erlaubt sind; andere Einträge werden ignoriert."},
          "fr": {"config.unkernel.network_enabled_help": "Les connexions du Linux sortent par AuraGo, uniquement vers des adresses Internet publiques. Désactivé : le Linux démarre sans réseau.", "config.unkernel.network_allow_lan_help": "Permet au Linux d'atteindre des adresses du réseau local, mais seulement celles listées ci-dessous. Le loopback, les métadonnées cloud et les adresses propres d'AuraGo restent bloqués.", "config.unkernel.network_allowed_hosts_help": "Une entrée par ligne : hôte:port (p. ex. 192.168.1.10:8080) ou un réseau en notation CIDR (p. ex. 192.168.1.0/24). Utilisé seulement si les adresses du réseau local sont autorisées ; les autres entrées sont ignorées."},
          "es": {"config.unkernel.network_enabled_help": "Las conexiones del Linux salen a través de AuraGo, solo a direcciones públicas de Internet. Desactivado: el Linux arranca sin red.", "config.unkernel.network_allow_lan_help": "Permite al Linux llegar a direcciones de la LAN, pero solo a las indicadas abajo. El loopback, los metadatos de la nube y las direcciones propias de AuraGo siguen bloqueados.", "config.unkernel.network_allowed_hosts_help": "Una entrada por línea: host:puerto (p. ej. 192.168.1.10:8080) o una red en notación CIDR (p. ej. 192.168.1.0/24). Solo se usa si se permiten direcciones de la LAN; las demás entradas se ignoran."},
          "it": {"config.unkernel.network_enabled_help": "Le connessioni del Linux escono attraverso AuraGo, solo verso indirizzi Internet pubblici. Disattivato: il Linux si avvia senza rete.", "config.unkernel.network_allow_lan_help": "Permette al Linux di raggiungere indirizzi della LAN, ma solo quelli elencati sotto. Loopback, metadati cloud e indirizzi propri di AuraGo restano bloccati.", "config.unkernel.network_allowed_hosts_help": "Una voce per riga: host:porta (es. 192.168.1.10:8080) oppure una rete in notazione CIDR (es. 192.168.1.0/24). Usato solo se gli indirizzi LAN sono consentiti; le altre voci vengono ignorate."},
          "pt": {"config.unkernel.network_enabled_help": "As conexões do Linux saem pelo AuraGo, só para endereços públicos da Internet. Desligado: o Linux inicia sem rede.", "config.unkernel.network_allow_lan_help": "Deixa o Linux alcançar endereços da LAN, mas só os listados abaixo. Loopback, metadados de nuvem e os endereços do próprio AuraGo continuam bloqueados.", "config.unkernel.network_allowed_hosts_help": "Uma entrada por linha: host:porta (ex.: 192.168.1.10:8080) ou uma rede em notação CIDR (ex.: 192.168.1.0/24). Só vale quando endereços da LAN são permitidos; as outras entradas são ignoradas."},
          "nl": {"config.unkernel.network_enabled_help": "De verbindingen van de Linux gaan via AuraGo naar buiten, alleen naar publieke internetadressen. Uit: de Linux start zonder netwerk.", "config.unkernel.network_allow_lan_help": "Laat de Linux adressen in het LAN bereiken, maar alleen de hieronder vermelde. Loopback, cloudmetadata en de eigen adressen van AuraGo blijven geblokkeerd.", "config.unkernel.network_allowed_hosts_help": "Eén regel per item: host:poort (bijv. 192.168.1.10:8080) of een netwerk in CIDR-notatie (bijv. 192.168.1.0/24). Alleen gebruikt als LAN-adressen zijn toegestaan; andere items worden genegeerd."},
          "da": {"config.unkernel.network_enabled_help": "Linux' forbindelser går ud gennem AuraGo, kun til offentlige internetadresser. Fra: Linux starter uden netværk.", "config.unkernel.network_allow_lan_help": "Lader Linux nå adresser i LAN'et, men kun dem, der står nedenfor. Loopback, cloud-metadata og AuraGos egne adresser forbliver blokeret.", "config.unkernel.network_allowed_hosts_help": "Én post pr. linje: vært:port (f.eks. 192.168.1.10:8080) eller et netværk i CIDR-form (f.eks. 192.168.1.0/24). Bruges kun, når LAN-adresser er tilladt; andre poster ignoreres."},
          "no": {"config.unkernel.network_enabled_help": "Linux-ens forbindelser går ut gjennom AuraGo, bare til offentlige internettadresser. Av: Linux starter uten nettverk.", "config.unkernel.network_allow_lan_help": "Lar Linux nå adresser i LAN-et, men bare dem som står nedenfor. Loopback, sky-metadata og AuraGos egne adresser forblir blokkert.", "config.unkernel.network_allowed_hosts_help": "Én oppføring per linje: vert:port (f.eks. 192.168.1.10:8080) eller et nettverk i CIDR-form (f.eks. 192.168.1.0/24). Brukes bare når LAN-adresser er tillatt; andre oppføringer ignoreres."},
          "sv": {"config.unkernel.network_enabled_help": "Linux anslutningar går ut genom AuraGo, bara till publika internetadresser. Av: Linux startar utan nätverk.", "config.unkernel.network_allow_lan_help": "Låter Linux nå adresser i LAN:et, men bara de som står nedan. Loopback, molnmetadata och AuraGos egna adresser förblir blockerade.", "config.unkernel.network_allowed_hosts_help": "En post per rad: värd:port (t.ex. 192.168.1.10:8080) eller ett nät i CIDR-form (t.ex. 192.168.1.0/24). Används bara när LAN-adresser är tillåtna; andra poster ignoreras."},
          "pl": {"config.unkernel.network_enabled_help": "Połączenia Linuksa wychodzą przez AuraGo, tylko na publiczne adresy internetowe. Wyłączone: Linux uruchamia się bez sieci.", "config.unkernel.network_allow_lan_help": "Pozwala Linuksowi łączyć się z adresami w sieci LAN, ale tylko z tymi wpisanymi poniżej. Loopback, metadane chmury i własne adresy AuraGo pozostają zablokowane.", "config.unkernel.network_allowed_hosts_help": "Jeden wpis na wiersz: host:port (np. 192.168.1.10:8080) albo sieć w notacji CIDR (np. 192.168.1.0/24). Używane tylko, gdy adresy LAN są dozwolone; inne wpisy są pomijane."},
          "cs": {"config.unkernel.network_enabled_help": "Spojení Linuxu vedou ven přes AuraGo, jen na veřejné internetové adresy. Vypnuto: Linux se spustí bez sítě.", "config.unkernel.network_allow_lan_help": "Umožní Linuxu dosáhnout adres v síti LAN, ale jen těch uvedených níže. Loopback, cloudová metadata a vlastní adresy AuraGo zůstávají blokované.", "config.unkernel.network_allowed_hosts_help": "Jedna položka na řádek: hostitel:port (např. 192.168.1.10:8080) nebo síť v zápisu CIDR (např. 192.168.1.0/24). Platí jen, když jsou adresy v LAN povolené; ostatní položky se ignorují."},
          "el": {"config.unkernel.network_enabled_help": "Οι συνδέσεις του Linux βγαίνουν μέσω του AuraGo, μόνο προς δημόσιες διευθύνσεις του διαδικτύου. Ανενεργό: το Linux ξεκινά χωρίς δίκτυο.", "config.unkernel.network_allow_lan_help": "Επιτρέπει στο Linux να φτάνει σε διευθύνσεις του LAN, αλλά μόνο σε όσες αναφέρονται παρακάτω. Το loopback, τα μεταδεδομένα cloud και οι διευθύνσεις του ίδιου του AuraGo μένουν αποκλεισμένα.", "config.unkernel.network_allowed_hosts_help": "Μία καταχώριση ανά γραμμή: host:port (π.χ. 192.168.1.10:8080) ή ένα δίκτυο σε μορφή CIDR (π.χ. 192.168.1.0/24). Χρησιμοποιείται μόνο όταν επιτρέπονται διευθύνσεις LAN· οι άλλες καταχωρίσεις αγνοούνται."},
          "hi": {"config.unkernel.network_enabled_help": "Linux के कनेक्शन AuraGo से होकर बाहर जाते हैं, केवल सार्वजनिक इंटरनेट पतों तक। बंद होने पर Linux बिना नेटवर्क के शुरू होता है।", "config.unkernel.network_allow_lan_help": "Linux को LAN के पतों तक पहुँचने देता है, पर केवल नीचे दिए गए पतों तक। Loopback, क्लाउड मेटाडेटा और AuraGo के अपने पते अवरुद्ध रहते हैं।", "config.unkernel.network_allowed_hosts_help": "हर पंक्ति में एक प्रविष्टि: host:port (जैसे 192.168.1.10:8080) या CIDR रूप में एक नेटवर्क (जैसे 192.168.1.0/24)। यह केवल तब लागू होता है जब LAN पतों की अनुमति हो; बाकी प्रविष्टियाँ अनदेखी की जाती हैं।"},
          "ja": {"config.unkernel.network_enabled_help": "Linux の接続は AuraGo を経由して外に出ます。行き先は公開インターネットアドレスだけです。オフにすると、Linux はネットワークなしで起動します。", "config.unkernel.network_allow_lan_help": "Linux が LAN 内のアドレスに届くようにします。ただし下に書いたものだけです。ループバック、クラウドのメタデータ、AuraGo 自身のアドレスはブロックされたままです。", "config.unkernel.network_allowed_hosts_help": "1 行に 1 項目: host:port (例: 192.168.1.10:8080) または CIDR 形式のネットワーク (例: 192.168.1.0/24)。LAN アドレスを許可したときだけ使われます。それ以外の項目は無視されます。"},
          "zh": {"config.unkernel.network_enabled_help": "Linux 的连接经由 AuraGo 出去，仅限公共互联网地址。关闭时，Linux 启动时没有网络。", "config.unkernel.network_allow_lan_help": "允许 Linux 访问局域网中的地址，但仅限下面列出的地址。回环地址、云元数据和 AuraGo 自身的地址仍被阻止。", "config.unkernel.network_allowed_hosts_help": "每行一项：host:port（例如 192.168.1.10:8080）或 CIDR 形式的网络（例如 192.168.1.0/24）。仅在允许局域网地址时使用；其他条目会被忽略。"}
        }
      }
    ]
  }
  ```
- [ ] **Set the keys:** `node C:\disposable\unkernel-net\set-locale-keys.mjs C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel-net C:\disposable\unkernel-net\config-keys.json`. Expected: 32 lines; the common files report `1 changed, 3 added`, the virtual_desktop files `0 changed, 3 added`; exit 0.
- [ ] **Run again:** `go test ./ui -run '(?i)(ConfigUnkernel|I18n)' -count=1`. Expected: `ok`.
- [ ] **Commit:** detect-changes, then `git add -- ui/cfg/virtual_desktop.js ui/config_unkernel_test.go ui/lang/config/common ui/lang/config/virtual_desktop`, then `git commit -m "feat(unkernel): guest network switches in the Config UI, 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 8: Desktop window: network gate and notes

**Files:**
- Modify: `ui/js/desktop/apps/unkernel.js` (whole file), `ui/desktop_unkernel_registration_test.go:34-50`, `ui/lang/desktop/<16>.json`.
- Scratch: `C:\disposable\unkernel-net\desktop-keys.json`.

- [ ] **Impact:** `UnkernelApp` / `render` in `ui/js/desktop/apps/unkernel.js` (the index may answer UNKNOWN: Grep `UnkernelApp` and expect only `desktop-foundation.js`, `menus-and-routing.js` and the tests).
- [ ] **Failing test.** In `ui/desktop_unkernel_registration_test.go` replace the `script` marker list with:
  ```go
  	for _, marker := range []string{
  		"const FRAME_URL = '/unkernel/?worker=1';",
  		"const TAB_URL = '/unkernel/';",
  		"const STATUS_URL = '/api/unkernel/status';",
  		"const FRAME_ALLOW = 'display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth';",
  		"const DISK_LOCK = 'kwdisk:kwdata-v1';",
  		"const WISP_RESET_KEY = 'aurago.unkernel.wisp_reset_v1';",
  		"frame.src = pageUrl(FRAME_URL, net.network);",
  		"const tab = window.open(pageUrl(TAB_URL, state.network), '_blank');",
  		"try { tab.opener = null; }",
  		"window.UnkernelApp = { render, dispose };",
  	} {
  		if !strings.Contains(script, marker) {
  			t.Errorf("unkernel.js lacks %q", marker)
  		}
  	}
  	if strings.Contains(script, "?worker=1&net=0") || strings.Contains(script, "'/unkernel/?net=0'") {
  		t.Error("unkernel.js still hard-codes net=0 (Stage 1)")
  	}
  ```
- [ ] **Run:** `go test ./ui -run '^TestDesktopUnkernelRegistration$' -count=1`. Expected FAIL: missing markers.
- [ ] **Implement.** Replace `ui/js/desktop/apps/unkernel.js` with:
  ```js
  // Linux (unkernel): the vendored unkernel page (ui/unkernel/, served at /unkernel/ by internal/unkernel) in a desktop
  // window. In the window the page is not cross-origin isolated (the desktop is its top-level document), so it runs
  // one CPU in a Web Worker (?worker=1). "Open in own tab" ends it here and opens the page in a tab of its own, which
  // is isolated and uses several CPUs. The guest's internet goes through AuraGo (Wisp at /api/unkernel/wisp); when
  // /api/unkernel/status says it may not run for this browser, the page boots without a network device (net=0).
  (function () {
      'use strict';

      const FRAME_URL = '/unkernel/?worker=1';
      const TAB_URL = '/unkernel/';
      const STATUS_URL = '/api/unkernel/status';
      const FRAME_ALLOW = 'display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth';
      // The page's data disk lock (upstream web/src/data.ts): held while a page of this browser runs the disk.
      const DISK_LOCK = 'kwdisk:kwdata-v1';
      // The page's saved settings (upstream web/src/config.ts, a JSON object of strings). Stage 1 forced net=0, so a
      // Reboot from the page saved wisp=0 there; dropStage1NoNetwork removes that once.
      const SETTINGS_KEY = 'kw.settings';
      const WISP_RESET_KEY = 'aurago.unkernel.wisp_reset_v1';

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

      // The network gate of /api/unkernel/status; an error or any other answer counts as no network.
      async function networkState() {
          try {
              const res = await fetch(STATUS_URL, { credentials: 'same-origin', cache: 'no-store' });
              if (!res.ok) return { network: false, reason: 'off' };
              const body = await res.json();
              return { network: body.network === true, reason: typeof body.reason === 'string' ? body.reason : '' };
          } catch (_) {
              return { network: false, reason: 'off' };
          }
      }

      // The page's URL: without a network for this browser it boots without a network device (net=0).
      function pageUrl(base, network) {
          return network ? base : base + (base.includes('?') ? '&' : '?') + 'net=0';
      }

      function dropStage1NoNetwork() {
          try {
              if (localStorage.getItem(WISP_RESET_KEY)) return;
              localStorage.setItem(WISP_RESET_KEY, '1');
              const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
              if (settings && typeof settings === 'object' && settings.wisp === '0') {
                  delete settings.wisp;
                  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
              }
          } catch (_) { /* storage blocked or not JSON: leave it */ }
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
          const note = root.querySelector('.uk-note');
          const tabButton = root.querySelector('[data-action="tab"]');
          const state = { frame: null, seq: 0, disposed: false, network: false };
          instances.set(id, state);

          function networkNote(net) {
              if (net.network) return t('desktop.unkernel_window_note');
              if (net.reason === 'login') return t('desktop.unkernel_network_login');
              return t('desktop.unkernel_network_off');
          }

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
              const [busy, net] = await Promise.all([diskInUse(), networkState()]);
              if (state.disposed || seq !== state.seq) return;
              state.network = net.network;
              note.textContent = networkNote(net);
              if (net.network) dropStage1NoNetwork();
              if (busy) {
                  hint.textContent = t('desktop.unkernel_disk_busy');
                  hint.hidden = false;
              }
              const frame = document.createElement('iframe');
              frame.className = 'uk-frame';
              frame.title = t('desktop.app_unkernel');
              frame.setAttribute('allow', FRAME_ALLOW);
              frame.src = pageUrl(FRAME_URL, net.network);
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
                  // No 'noopener': with it window.open always returns null, so a blocked tab could not be told apart.
                  // The page's COOP (same-origin) cuts the opener link when it loads; dropping it here as well keeps it cut.
                  const tab = window.open(pageUrl(TAB_URL, state.network), '_blank');
                  if (!tab) {
                      // The browser blocked the tab and shows its own notice: start the Linux here again and say why.
                      await start();
                      if (!state.disposed) {
                          hint.textContent = t('desktop.unkernel_tab_blocked');
                          hint.hidden = false;
                      }
                      return;
                  }
                  try { tab.opener = null; } catch (_) { /* already cut by the page's COOP */ }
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
- [ ] **Write `C:\disposable\unkernel-net\desktop-keys.json`** (literal UTF-8). It changes `desktop.unkernel_window_note` and adds two keys after `desktop.unkernel_tab_blocked`:
  ```json
  {
    "groups": [
      {
        "dir": "ui/lang/desktop",
        "anchor": "desktop.unkernel_tab_blocked",
        "langs": {
          "en": {"desktop.unkernel_window_note": "A Linux that runs in this browser, here on one CPU. Its internet goes through AuraGo.", "desktop.unkernel_network_off": "A Linux that runs in this browser, here on one CPU. Its internet is switched off in the AuraGo configuration.", "desktop.unkernel_network_login": "A Linux that runs in this browser, here on one CPU. With AuraGo's login switched off, its internet works only in a browser on the AuraGo computer."},
          "de": {"desktop.unkernel_window_note": "Ein Linux, das in diesem Browser läuft, hier mit einer CPU. Sein Internet geht über AuraGo.", "desktop.unkernel_network_off": "Ein Linux, das in diesem Browser läuft, hier mit einer CPU. Sein Internet ist in der AuraGo-Konfiguration ausgeschaltet.", "desktop.unkernel_network_login": "Ein Linux, das in diesem Browser läuft, hier mit einer CPU. Solange der AuraGo-Login aus ist, funktioniert sein Internet nur in einem Browser auf dem AuraGo-Rechner."},
          "fr": {"desktop.unkernel_window_note": "Un Linux qui tourne dans ce navigateur, ici sur un seul processeur. Son Internet passe par AuraGo.", "desktop.unkernel_network_off": "Un Linux qui tourne dans ce navigateur, ici sur un seul processeur. Son accès à Internet est désactivé dans la configuration d'AuraGo.", "desktop.unkernel_network_login": "Un Linux qui tourne dans ce navigateur, ici sur un seul processeur. Tant que l'identification d'AuraGo est désactivée, son Internet ne fonctionne que dans un navigateur sur l'ordinateur d'AuraGo."},
          "es": {"desktop.unkernel_window_note": "Un Linux que se ejecuta en este navegador, aquí con una sola CPU. Su Internet pasa por AuraGo.", "desktop.unkernel_network_off": "Un Linux que se ejecuta en este navegador, aquí con una sola CPU. Su acceso a Internet está desactivado en la configuración de AuraGo.", "desktop.unkernel_network_login": "Un Linux que se ejecuta en este navegador, aquí con una sola CPU. Con el inicio de sesión de AuraGo desactivado, su Internet solo funciona en un navegador del equipo de AuraGo."},
          "it": {"desktop.unkernel_window_note": "Un Linux che gira in questo browser, qui con una sola CPU. La sua connessione a Internet passa da AuraGo.", "desktop.unkernel_network_off": "Un Linux che gira in questo browser, qui con una sola CPU. La sua connessione a Internet è disattivata nella configurazione di AuraGo.", "desktop.unkernel_network_login": "Un Linux che gira in questo browser, qui con una sola CPU. Con il login di AuraGo disattivato, la sua connessione a Internet funziona solo in un browser sul computer di AuraGo."},
          "pt": {"desktop.unkernel_window_note": "Um Linux que roda neste navegador, aqui com uma só CPU. A Internet dele passa pelo AuraGo.", "desktop.unkernel_network_off": "Um Linux que roda neste navegador, aqui com uma só CPU. A Internet dele está desligada na configuração do AuraGo.", "desktop.unkernel_network_login": "Um Linux que roda neste navegador, aqui com uma só CPU. Com o login do AuraGo desligado, a Internet dele só funciona num navegador no computador do AuraGo."},
          "nl": {"desktop.unkernel_window_note": "Een Linux die in deze browser draait, hier op één CPU. Zijn internet loopt via AuraGo.", "desktop.unkernel_network_off": "Een Linux die in deze browser draait, hier op één CPU. Zijn internet staat uit in de AuraGo-configuratie.", "desktop.unkernel_network_login": "Een Linux die in deze browser draait, hier op één CPU. Zolang de AuraGo-login uit staat, werkt zijn internet alleen in een browser op de AuraGo-computer."},
          "da": {"desktop.unkernel_window_note": "En Linux, der kører i denne browser, her på én CPU. Dens internet går gennem AuraGo.", "desktop.unkernel_network_off": "En Linux, der kører i denne browser, her på én CPU. Dens internet er slået fra i AuraGo-konfigurationen.", "desktop.unkernel_network_login": "En Linux, der kører i denne browser, her på én CPU. Når AuraGos login er slået fra, virker dens internet kun i en browser på AuraGo-computeren."},
          "no": {"desktop.unkernel_window_note": "En Linux som kjører i denne nettleseren, her på én CPU. Internettet går gjennom AuraGo.", "desktop.unkernel_network_off": "En Linux som kjører i denne nettleseren, her på én CPU. Internettet er slått av i AuraGo-konfigurasjonen.", "desktop.unkernel_network_login": "En Linux som kjører i denne nettleseren, her på én CPU. Når AuraGos innlogging er slått av, virker internettet bare i en nettleser på AuraGo-maskinen."},
          "sv": {"desktop.unkernel_window_note": "Ett Linux som körs i den här webbläsaren, här på en CPU. Dess internet går genom AuraGo.", "desktop.unkernel_network_off": "Ett Linux som körs i den här webbläsaren, här på en CPU. Dess internet är avstängt i AuraGo-konfigurationen.", "desktop.unkernel_network_login": "Ett Linux som körs i den här webbläsaren, här på en CPU. När AuraGos inloggning är avstängd fungerar dess internet bara i en webbläsare på AuraGo-datorn."},
          "pl": {"desktop.unkernel_window_note": "Linux działający w tej przeglądarce, tutaj na jednym procesorze. Jego internet idzie przez AuraGo.", "desktop.unkernel_network_off": "Linux działający w tej przeglądarce, tutaj na jednym procesorze. Jego internet jest wyłączony w konfiguracji AuraGo.", "desktop.unkernel_network_login": "Linux działający w tej przeglądarce, tutaj na jednym procesorze. Gdy logowanie AuraGo jest wyłączone, jego internet działa tylko w przeglądarce na komputerze z AuraGo."},
          "cs": {"desktop.unkernel_window_note": "Linux, který běží v tomto prohlížeči, zde na jednom procesoru. Jeho internet vede přes AuraGo.", "desktop.unkernel_network_off": "Linux, který běží v tomto prohlížeči, zde na jednom procesoru. Jeho internet je v konfiguraci AuraGo vypnutý.", "desktop.unkernel_network_login": "Linux, který běží v tomto prohlížeči, zde na jednom procesoru. Když je přihlašování do AuraGo vypnuté, jeho internet funguje jen v prohlížeči na počítači s AuraGo."},
          "el": {"desktop.unkernel_window_note": "Ένα Linux που τρέχει σε αυτόν τον περιηγητή, εδώ με μία CPU. Η σύνδεσή του στο διαδίκτυο περνά από το AuraGo.", "desktop.unkernel_network_off": "Ένα Linux που τρέχει σε αυτόν τον περιηγητή, εδώ με μία CPU. Η σύνδεσή του στο διαδίκτυο είναι απενεργοποιημένη στις ρυθμίσεις του AuraGo.", "desktop.unkernel_network_login": "Ένα Linux που τρέχει σε αυτόν τον περιηγητή, εδώ με μία CPU. Όσο η σύνδεση χρήστη του AuraGo είναι απενεργοποιημένη, το διαδίκτυό του λειτουργεί μόνο σε περιηγητή στον υπολογιστή του AuraGo."},
          "hi": {"desktop.unkernel_window_note": "इस ब्राउज़र में चलने वाला Linux, यहाँ एक CPU पर। इसका इंटरनेट AuraGo से होकर जाता है।", "desktop.unkernel_network_off": "इस ब्राउज़र में चलने वाला Linux, यहाँ एक CPU पर। AuraGo कॉन्फ़िगरेशन में इसका इंटरनेट बंद है।", "desktop.unkernel_network_login": "इस ब्राउज़र में चलने वाला Linux, यहाँ एक CPU पर। AuraGo का लॉगिन बंद होने पर इसका इंटरनेट केवल AuraGo वाले कंप्यूटर के ब्राउज़र में चलता है।"},
          "ja": {"desktop.unkernel_window_note": "このブラウザーで動く Linux です。ここでは CPU 1 個で動きます。インターネットには AuraGo を経由して接続します。", "desktop.unkernel_network_off": "このブラウザーで動く Linux です。ここでは CPU 1 個で動きます。インターネット接続は AuraGo の設定でオフになっています。", "desktop.unkernel_network_login": "このブラウザーで動く Linux です。ここでは CPU 1 個で動きます。AuraGo のログインがオフのときは、AuraGo のコンピューター上のブラウザーでだけインターネットにつながります。"},
          "zh": {"desktop.unkernel_window_note": "在此浏览器中运行的 Linux，这里只使用一个 CPU。它的互联网经由 AuraGo。", "desktop.unkernel_network_off": "在此浏览器中运行的 Linux，这里只使用一个 CPU。它的互联网已在 AuraGo 配置中关闭。", "desktop.unkernel_network_login": "在此浏览器中运行的 Linux，这里只使用一个 CPU。AuraGo 登录关闭时，它的互联网只能在 AuraGo 所在电脑上的浏览器中使用。"}
        }
      }
    ]
  }
  ```
- [ ] **Set the keys:** `node C:\disposable\unkernel-net\set-locale-keys.mjs C:\Users\Andi\Documents\repo\AuraGo\.worktrees\unkernel-net C:\disposable\unkernel-net\desktop-keys.json`. Expected: 16 lines `… 1 changed, 2 added`, exit 0.
- [ ] **Run:**
  ```powershell
  npm run build:ui
  npm run check:ui
  go test ./ui -run '(?i)(DesktopUnkernelRegistration|DesktopBuiltinAppNamesExistInAllLanguages|DesktopUsedI18nKeysExistInAllLanguages)' -count=1
  ```
  Expected: `check:ui` exit 0 and `ok`. `unkernel.js` loads on its own, so the bundle normally does not change.
- [ ] **Commit:** detect-changes, then `git add -- ui/js/desktop/apps/unkernel.js ui/desktop_unkernel_registration_test.go ui/lang/desktop` (plus `ui/js/desktop/bundles/main.bundle.js` only if `build:ui` changed it), then `git commit -m "feat(unkernel): desktop window follows the guest network gate" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Review R-B (reader-agent): Tasks 6-8

One combined review. Report Critical and Important findings only. Check list:
- **Patches:**
  - each patch does what Task 6 lists and nothing else;
  - `dropLegacyScope` matches the exact scope only;
  - `vm-sw.js` removes itself;
  - `open` still opens external `https://` tabs after confirmation;
  - no new external host in the built bundles: grep the new `ui/unkernel/assets/*.js` for `fetch(` sites added by the patches, and for `huggingface.co` and `mirror.unkernel.dev` used outside app definitions.
- **Config UI:** nested paths, the array-lines textarea round trip, help texts.
- **Desktop window:**
  - `pageUrl` for both URLs;
  - the one-time `wisp=0` reset never runs when the network is off;
  - notes for `off` and `login`;
  - German uses `du` and real umlauts.

### Task 9: Browser smoke with the guest network

**Files:**
- Modify: `ui/desktop_unkernel_browser_test.go` (whole file).

- [ ] **Write the test.** Replace `ui/desktop_unkernel_browser_test.go` with:
  ```go
  package ui

  import (
  	"context"
  	"errors"
  	"fmt"
  	"io"
  	"net/http"
  	"net/http/httptest"
  	"net/netip"
  	"net/url"
  	"os"
  	"path/filepath"
  	"strings"
  	"testing"
  	"time"

  	"aurago/internal/desktop"
  	"aurago/internal/unkernel"
  )

  const unkernelFrameAllow = "display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth"

  // TestDesktopUnkernelBootsAlpineBrowser opens Linux (unkernel) in the real Desktop shell and waits for Alpine's shell
  // prompt in its window. Then it fetches a page from a local test server inside the guest through the Wisp endpoint.
  //   - The page and its release files are the vendored ones (ui/unkernel), served by internal/unkernel with the
  //     isolation headers and the page CSP.
  //   - Inside the guest 127.0.0.1 is the guest itself. A test resolver therefore maps wisp-smoke.test to the server's
  //     127.0.0.1, which AURAGO_SSRF_ALLOW_LOOPBACK admits.
  //
  // Needs Chrome with JSPI (137 or newer) and AURAGO_RUN_BROWSER_SMOKE=1.
  func TestDesktopUnkernelBootsAlpineBrowser(t *testing.T) {
  	requirePrecisionBrowserSmoke(t)
  	if _, err := os.Stat(filepath.Join("unkernel", "index.html")); err != nil {
  		t.Skipf("the vendored unkernel page is missing (node scripts/unkernel/vendor.mjs): %v", err)
  	}
  	t.Setenv("AURAGO_SSRF_ALLOW_LOOPBACK", "1")
  	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
  		_, _ = io.WriteString(w, "hello from AuraGo\n")
  	}))
  	defer target.Close()
  	targetURL, err := url.Parse(target.URL)
  	if err != nil {
  		t.Fatal(err)
  	}
  	policy := &unkernel.DialPolicy{Resolve: func(_ context.Context, host string) ([]netip.Addr, error) {
  		if host == "wisp-smoke.test" {
  			return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
  		}
  		return nil, errors.New("only wisp-smoke.test resolves in this test")
  	}}
  	page := desktopAuditBrowserWith(t, map[string]http.Handler{
  		unkernel.Prefix: unkernel.NewHandler(unkernel.Options{Files: os.DirFS("unkernel")}),
  		"/api/unkernel/status": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
  			w.Header().Set("Content-Type", "application/json")
  			_, _ = io.WriteString(w, `{"network":true,"reason":""}`)
  		}),
  		"/api/unkernel/wisp": unkernel.NewWispHandler(unkernel.WispOptions{
  			Allowed:     func(*http.Request) error { return nil },
  			Principal:   func(*http.Request) string { return "smoke" },
  			CheckOrigin: desktop.SameHostWebSocketOrigin,
  			Policy:      func() *unkernel.DialPolicy { return policy },
  		}),
  	}, nil).CancelTimeout().Timeout(5 * time.Minute)

  	// The page reads its saved settings from this origin's localStorage: boot Alpine (small) instead of Debian.
  	page.MustEval(`()=>{localStorage.setItem('kw.settings',JSON.stringify({distro:'alpine'}));auditTest.openApp('unkernel')}`)
  	page.MustWait(`()=>!!document.querySelector('.uk-frame')`)
  	want := "/unkernel/?worker=1|" + unkernelFrameAllow + "|false"
  	if got := page.MustEval(`()=>{const f=document.querySelector('.uk-frame');return [f.getAttribute('src'),f.getAttribute('allow'),f.hasAttribute('sandbox')].join('|')}`).Str(); got != want {
  		t.Fatalf("frame = %q, want %q", got, want)
  	}

  	// Same origin: the desktop page reads the frame's window directly.
  	page.MustWait(`()=>{const w=document.querySelector('.uk-frame')?.contentWindow;const s=w&&w.KW&&typeof w.KW.screenText==='function'?w.KW.screenText():'';return /⇒\s*$/m.test(s)&&w.document.getElementById('app')?.dataset.state==='running'}`)

  	cmd := fmt.Sprintf("for i in 1 2 3 4 5; do wget -qO- http://wisp-smoke.test:%s/ && exit 0; sleep 2; done; exit 1", targetURL.Port())
  	out := page.MustEval(`async(cmd)=>{const r=await document.querySelector('.uk-frame').contentWindow.KW.vm.exec('/bin/sh',['-c',cmd]);return r.exitCode+'|'+String(r.stdout||'')+String(r.stderr||'')}`, cmd).Str()
  	if !strings.HasPrefix(out, "0|") || !strings.Contains(out, "hello from AuraGo") {
  		t.Fatalf("wget through Wisp = %q", out)
  	}

  	facts := page.MustEval(`async()=>{const w=document.querySelector('.uk-frame').contentWindow;const c=w.KW.config;const rs=await w.navigator.serviceWorker.getRegistrations();const preview=rs.some(r=>new URL(r.scope).pathname==='/unkernel/vm/');return [w.crossOriginIsolated,c.worker,c.net,c.distro?c.distro.name:'none',preview,w.KW.errors.filter(e=>e.fatal).length].join('|')}`).Str()
  	if facts != "false|true|true|alpine|false|0" {
  		t.Fatalf("page facts (isolated|worker|net|guest|preview worker|fatal errors) = %s", facts)
  	}

  	page.MustEval(`()=>{const w=[...auditTest.state.windows.values()].find(w=>w.appId==='unkernel');return auditTest.closeWindow(w.id)}`)
  	page.MustWait(`()=>!document.querySelector('.uk-frame')`)
  	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
  		t.Fatalf("desktop errors: %s", got)
  	}
  }
  ```
- [ ] **Run once** (test-agent; PowerShell, worktree root):
  ```powershell
  $env:GOTMPDIR='C:\tmp\go-build'; $env:AURAGO_RUN_BROWSER_SMOKE='1'
  go test ./ui -run '^TestDesktopUnkernelBootsAlpineBrowser$' -count=1 -timeout 15m -v
  ```
  Expected: `--- PASS`.
  - Alpine's apk index prefetch at boot cannot resolve its mirror in this test and closes with 0x42. That is not fatal.
  - If `fatal errors` is not 0, debug-agent reads `KW.errors` before anything is loosened.
- [ ] **Commit:** detect-changes, then `git add -- ui/desktop_unkernel_browser_test.go`, then `git commit -m "test(unkernel): smoke the guest network through Wisp in the desktop window" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 10: Documentation (docs-agent)

**Files:**
- `documentation/unkernel.md`;
- `internal/unkernel/AGENTS.md`, `internal/server/AGENTS.md` (`:505-507`), `ui/js/desktop/apps/AGENTS.md` (`:7611-7618`), `AGENTS.md` (unkernel row);
- `documentation/manuals/en/04-webui.md:278`, `documentation/manuals/de/04-webui.md:279`.

- [ ] **`documentation/unkernel.md`:**
  - Replace line 5 with:
    ```markdown
    The guest's internet goes through AuraGo: the page tunnels the guest's TCP connections to AuraGo, and AuraGo connects to public internet addresses only. `apk add` and `apt install` work. Later versions connect the Linux to the agent.
    ```
  - In line 16 replace `the guest preview and the multi-CPU tab do not work` with `the multi-CPU tab does not work`.
  - Insert after the `## Data` section:
    ```markdown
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
    ```
  - Replace the `## Configuration` YAML block and its sentence with:
    ````markdown
    ```yaml
    unkernel:
        enabled: true          # the Desktop app and its page at /unkernel/
        network:
            enabled: true      # the guest's internet through AuraGo
            allow_lan: false   # also LAN addresses, only those in allowed_hosts
            allowed_hosts: []  # host:port or CIDR, e.g. 192.168.1.10:8080 or 192.168.1.0/24
    ```

    Config UI: *Virtual Desktop*, section *Linux in the browser (unkernel)*. When `enabled` is off, the app disappears from the desktop (after a reload) and `/unkernel/` answers 403. The network switches apply to new connections at once; open connections close within 2 seconds when the network is switched off.
    ````
  - In `## How AuraGo serves it`:
    - Replace the `/unkernel/vm/…` bullet with: `` `/unkernel/vm/…` was the guest preview's scope. The preview is switched off; the server answers 404 there. ``
    - Add: `` `/api/unkernel/wisp` carries the guest network (WebSocket, same-host `Origin`, AuraGo session); `/api/unkernel/status` tells the window whether the network may run for this browser. ``
  - In `## What AuraGo changed` change "two patches" to "four patches" and append:
    ```markdown
    3. `0003-no-guest-preview.patch`: the guest preview is off. There is no preview service worker (the one an older build registered removes itself), no Browser window and no Open in the Ports applet. The guest's `open http://localhost:…` refuses with a hint.
    4. `0004-network-through-aurago.patch`: every download of the page goes over its Wisp connection to AuraGo, never directly to another host. The network settings say "Through AuraGo" and no longer offer custom Wisp servers.
    ```
  - In `## Limits and security notes` replace the first three bullets (no network, preview, Store downloads) with:
    ```markdown
    - The guest preview is switched off. A web page that a server in the guest serves would run on AuraGo's origin, as AuraGo itself, with your sign-in. View such pages with a browser inside the Linux instead (`curl`, `w3m`, or Ladybird, Firefox or Chromium from the apps).
    - Programs in the guest are untrusted. Their connections leave from the AuraGo server under the rules in *Network*; they get no AuraGo sign-in.
    ```
  - Append to the troubleshooting table:
    ```markdown
    | The Linux has no internet | The window's note says why: `unkernel.network.enabled` is off, or AuraGo's login is off and this browser is not on the AuraGo computer. If the page's own network setting is *Off*, choose *Through AuraGo* in its Network applet and reboot the Linux. |
    | A LAN host is unreachable | LAN addresses need `unkernel.network.allow_lan` and an `allowed_hosts` entry (host:port or CIDR). Loopback and AuraGo's own addresses are always blocked. |
    | `open http://localhost:8000` in the guest refuses | The guest preview is off; use a browser inside the Linux. |
    ```
- [ ] **`internal/unkernel/AGENTS.md`:**
  - Purpose: append `It also carries the guest network (Wisp, /api/unkernel/wisp). Stage 2 plan: plans/2026-12-02-unkernel-stage2-network.md.`
  - Ownership: add `wisp_protocol.go` (packets), `wisp_policy.go` (`DialPolicy`), `wisp_server.go` (`NewWispHandler`); and that `internal/server/unkernel_routes.go` also wires `/api/unkernel/wisp` and `/api/unkernel/status`.
  - Local Contracts:
    - Replace the `vm` bullet with: `` `vm` and `vm/…` answer 404 "The guest preview is switched off in AuraGo.": the preview is off from Stage 2 (patch 0003; design §12). ``
    - Add:
      ```markdown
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
      ```
  - Work Guidance: replace the guest-preview paragraph with `The guest preview is off (decision 2026-12-02, design §12). Bringing it back needs a separate origin, not a sandbox: a sandboxed frame without allow-same-origin loses the service worker, and with it the sandbox protects nothing.`
  - Verification: add `go test ./internal/security -run LoopbackEscapeHatch -count=1`.
- [ ] **`internal/server/AGENTS.md`** (Browser Linux section, `:505-507`): add a bullet:
  ```markdown
  - `/api/unkernel/wisp` (`unkernel.NewWispHandler`) and `/api/unkernel/status` (`handleUnkernelStatus`) share one gate, `unkernelNetworkRefusal`:
    - both `unkernel.enabled` and `unkernel.network.enabled` on;
    - no `Authorization` header;
    - with login on, a valid session (`IsAuthenticated`, re-checked every 2 s on open connections);
    - with login off, loopback only (`ClientIP` with `behind_proxy`).
    The WebSocket needs a same-host `Origin` (`desktop.SameHostWebSocketOrigin`). The connection limit is keyed on `sessionNonce`, or `local` when login is off. The dial policy is built per CONNECT from `ConfigSnapshot`. Route contract: `/api/unkernel/`, GET, `session`, `application/json` and `websocket`.
  ```
- [ ] **`ui/js/desktop/apps/AGENTS.md`** (Linux (unkernel) section):
  - The URLs are now `/unkernel/?worker=1` (window) and `/unkernel/` (tab). `pageUrl` adds `net=0` when `/api/unkernel/status` answers no network.
  - The note shows `desktop.unkernel_window_note`, `desktop.unkernel_network_off` or `desktop.unkernel_network_login`.
  - With the network on, `dropStage1NoNetwork` removes a saved `wisp=0` from `kw.settings` once (marker `aurago.unkernel.wisp_reset_v1`).
  - Delete the Stage-1-only `net=0` bullet.
- [ ] **Root `AGENTS.md`** unkernel row: add this to its scope column:
  ```markdown
  guest network (Wisp `/api/unkernel/wisp`, `/api/unkernel/status`, config `unkernel.network`; guest preview off)
  ```
- [ ] **Manual rows:**
  - en: replace `No internet access in the guest yet` with `Its internet goes through AuraGo (public addresses only)`;
  - de: replace `Der Gast hat noch keinen Internetzugang` with `Sein Internet läuft über AuraGo (nur öffentliche Adressen)`.
- [ ] **Run:** `go test ./internal/audit -run '(?i)DocumentationLinksResolve' -count=1` and `git diff --check`. Expected: `ok`, no output.
- [ ] **Commit** (controller): detect-changes, then `git add -- documentation/unkernel.md internal/unkernel/AGENTS.md internal/server/AGENTS.md ui/js/desktop/apps/AGENTS.md AGENTS.md documentation/manuals/en/04-webui.md documentation/manuals/de/04-webui.md`, then `git commit -m "docs(unkernel): guest network, preview off, Store downloads over Wisp" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.

### Task 11: Final verification and landing (controller)

**Files:** none new.

- [ ] **Targeted suite** (test-agent; PowerShell, worktree root):
  ```powershell
  $env:GOTMPDIR='C:\tmp\go-build'
  go vet ./internal/unkernel ./internal/security ./internal/server ./internal/config
  go test ./internal/unkernel ./internal/config -count=1
  go test ./internal/security -run '(?i)(LoopbackEscapeHatch|SSRF|PrivateIP|Restricted)' -count=1
  go test ./internal/server -run '(?i)(Unkernel|GzipMiddleware)' -count=1
  go test ./internal/audit -run '(?i)(Manifest|DocumentationLinksResolve)' -count=1
  go test ./ui -run '(?i)(Unkernel|ShippedWebAssetsLoadNothingExternal|DesktopBuiltinAppNamesExistInAllLanguages|DesktopUsedI18nKeysExistInAllLanguages|LineBudget)' -count=1
  node scripts/unkernel/vendor.mjs --check
  npm run check:ui
  ```
  Expected: every line `ok`, `check ok: …`, `check:ui` exit 0. `TestVirtualDesktopFirstPartyJSFilesStayBelowLineBudget` was red on main before this work (gallery.js, 2ed16075b). If it still fails, check that it names `gallery.js` only and record it as pre-existing.
- [ ] **One smoke run** (the Task 9 command) → PASS. Do not repeat it unless code changed after it.
- [ ] **detect-changes** over the branch: `node $gn detect-changes --scope compare --base-ref main --repo .`. Report the touched processes.
- [ ] **Rebase and overlap check** (PowerShell):
  ```powershell
  $main = 'C:\Users\Andi\Documents\repo\AuraGo'
  git -C $main\.worktrees\unkernel-net rebase main
  $changed = git -C $main diff --name-only main...feat/unkernel-net
  $dirty = git -C $main diff HEAD --name-only
  Compare-Object $changed $dirty -IncludeEqual -ExcludeDifferent
  ```
  Expected: no output (no overlap). If the rebase moved `main`, re-run the targeted suite lines for the packages whose files changed.
- [ ] **Root AGENTS.md trap.** If Task 0 recorded `h`, do as in the Stage 1 plan (Task 12):
  1. Back up the main checkout's `AGENTS.md`.
  2. Merge.
  3. Put the backup back, with this plan's row change added by hand.
  4. Tell the user.
- [ ] **Land:**
  - `git -C $main branch --show-current` must print `main`; then `git -C $main merge --ff-only --no-overwrite-ignore feat/unkernel-net`.
  - When `main` is checked out nowhere, use `git -C $main fetch . feat/unkernel-net:main` instead.
  - Expected: `Fast-forward`.
- [ ] **Do not push.** Hand back to the user with:
  - the commit list;
  - the open items below;
  - the demo checklist for aurago-test:
    1. Deploy.
    2. Open *Linux (unkernel)*: Debian boots and the note says "Its internet goes through AuraGo".
    3. `apt update && apt install -y cowsay` works; `curl -sI https://example.com` answers.
    4. `curl http://<a LAN address>` is refused.
    5. Switch `unkernel.network.enabled` off: within 2 s the connections close, and a new window starts without network and says so.
    6. The Ports applet has no Open; `open http://localhost:8000` refuses with the AuraGo hint.
    7. A Store app with page downloads (k3s or ubuntu-base) installs.
- [ ] **Cleanup** after the user confirms:
  1. `git worktree remove .worktrees/unkernel-net`.
  2. Delete `C:\disposable\ukw2`, `C:\disposable\ukw2-src` and `C:\disposable\unkernel-net`.
  3. Update the memory note `project_unkernel` (Stage 2 state).

## Risks

**Protocol and browser**
- **Client compatibility.** The byte layouts come from `net-wisp.ts` and are pinned by `TestWispPacketsMatchTheClientsByteLayout`; the smoke checks the real client end to end.
- **Credit semantics.** The client sets credit absolutely. The queue holds twice the credit, so packets in flight never overflow it. A client that ignores credit gets CLOSE 0x49 instead of growing memory.
- **Server-to-client flow.** Wisp does not flow-control this direction. A slow browser blocks the shared writer (10 s write timeout), which stalls all streams of that page; the same holds for upstream's own servers.

**Platforms**
- **Windows refusals.** WSAECONNREFUSED is not `syscall.ECONNREFUSED`, so the text check maps it. On Windows a refused local connect takes about 2 s (retries).
- **Login off behind a local reverse proxy.** Requests then come from loopback unless `server.https.behind_proxy` and the trusted proxy CIDRs are set. The trusted-proxy rules decide, as for every other AuraGo feature; documented.

**Resources and abuse**
- **Memory.** Worst case 16 MiB queued per connection × 16 connections = 256 MiB, only with stalled destinations and a hostile guest. The 60 s stall timeout releases it.
- **Egress from the AuraGo host.** Guest programs (anything apt installs) get the AuraGo host's public egress for TCP. They do not get its LAN (default), its loopback or its own addresses. That is the design's accepted trade (§12); the login rule keeps outsiders out.

**Page and its storage**
- **Stage 1 storage.**
  - A saved `wisp=0` from a Stage 1 Reboot is removed once.
  - A Stage 1 preview service worker unregisters on the next boot (`dropLegacyScope`) or when it next sees a request (the new `vm-sw.js`).
- **Page build.** The same Windows build path as Stage 1 (corepack cache start of pnpm 12, short `--work` path), with the container or WSL fallback.

**Tests**
- **apk prefetch in the smoke.** It cannot resolve its mirror and fails quietly; the smoke counts only fatal page errors.

## Open items for the user

1. **Plan approval.** This plan carries the decisions of 2026-12-02 and the settled review points 2 and 4/16/30-min limits (design §5). Approving the plan approves those limits.
2. **Push and live acceptance.** Stage 1 (16c01d868) is pushed and deployed to aurago-test (2026-12-02); this stage stays local until you push. The aurago-test checklist is in Task 11. aurago-test uses a self-signed certificate. The guest's WebSocket to the same origin should work once the page itself is accepted; this is not measured and is part of the live check.
3. **Later, not in this stage:** a separate-origin preview (design §12), UDP over Wisp, LAN access for the agent tool (Stage 3 decides how `browser_linux` relates to the Wisp rules, design §12 point 3).

## Spec coverage

- [ ] §2 Wisp client facts: Tasks 2 and 4 (byte layout, credit, UDP), smoke (Task 9).
- [ ] §4.2 Patch set:
  - [ ] item 2, Store downloads over Wisp (Task 6, patch 0004)
  - [ ] item 4, "Internet through AuraGo" and no custom servers (Task 6, patch 0004)
  - [ ] item 5, preview off (Task 6, patch 0003; Task 5, 404 on `/unkernel/vm/`)
- [ ] §4.3 `/unkernel/vm/…` answers 404 (Task 5).
- [ ] §4.4 window asks `/api/unkernel/status`, `net=0` when off, one-time `wisp=0` reset (Task 8).
- [ ] §5 Wisp server:
  - [ ] v1 handshake and credit (Task 4)
  - [ ] resolve, check every answer, dial checked addresses (Task 3)
  - [ ] the always-blocked classes, LAN only with `allow_lan` plus `allowed_hosts` (Task 3)
  - [ ] limits and timeouts (Task 4)
  - [ ] gate: Origin, no bearer, login rule, 2-second re-check (Tasks 4 and 5)
  - [ ] status endpoint (Task 5)
  - [ ] CLOSE reasons; debug log of blocked destinations (Tasks 3 and 4)
- [ ] §10 `unkernel.network` with Config UI and help in 16 languages (Tasks 1 and 7); 403 when off (Task 5).
- [ ] §12 preview decision implemented (Tasks 5, 6, 8, 10); review point 2 implemented (Task 5).
- [ ] §13 error handling: network off shows why (Task 8); connections close within 2 s (Task 4).
- [ ] §14 tests:
  - [ ] Wisp unit tests: handshake, credit, UDP refused, the blocks, DNS pinning by resolver injection (Tasks 3 and 4)
  - [ ] serving: 404 on the preview path (Task 5)
  - [ ] one browser test with Wisp to a local server (Task 9)
  - [ ] `vendor.mjs --check` (Task 6)
- [ ] §15 Stage 2 demo: `apt install` (Task 11 checklist).
