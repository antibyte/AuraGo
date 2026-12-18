# WasBas AI and media — plan 4: exports, Go engine, handbook, close-out

> **To the agents that run this plan.** Read `C:\disposable\wasbas\cactus\EXEC-BRIEF.md` first. This plan does not repeat its rules: own files only, the commit helper, impact before edits, detect before commits, package-scoped Go commands, no network, no downloads, scratch files in `C:/disposable/wasbas/cactus/work/<task id>/`, and a report of at most 250 words. Where this plan contradicts the code in a way that changes a contract, report **BLOCKED**. Do not improvise. The code wins over plan wording only where the contract stays the same, for example a renamed local variable or a moved line.

## Header

**Goal.** This is the last stage of the WasBas AI and media feature:
- Programs that use the AI models, the microphone and the camera can leave the IDE. Exports either carry the models, load them from huggingface.co on first start, or use the models of the AuraGo server.
- The Go interpreter runs the real models through wazero when the server's store holds them.
- The handbook gets its chapters, and the PDF is rebuilt once.
- The stage ends with reviews, a fix round, a stage exit run and the final report.

**Spec sections covered (rev 3).**
- §4.10: the model source modes `host`, `remote` and `embed`, and the Cache API.
- §6: the Go engine `internal/wasbas/cactus`, `AIBudget`, the deadline shift and the wiring.
- §7: export kinds, the page payload, the engine and model elements, the pack format, the wbserver route and the policy.
- §9: the stage-4 locale keys.
- §10: CSP and the sandbox.
- §11: limits.
- §12: stage 4.
- §13: the Go reference test, export tests per mode and wbapp tests.
- §14: handbook and developer docs.
- §15: carried into the close-out as "not verified".

**Shippable afterwards.** The whole feature:
- AI, microphone and camera programs in all export kinds, with a defined result or a translated refusal per kind and mode;
- the agent's `wasbas` tool and `wasbas-dev run --models` with the real engine;
- the handbook with PDF.

**Exit criteria.**
1. Tests build one export per model mode and run it in headless Chrome with a real model served from `C:/disposable/wasbas/cactus/dl/models` (S4-T15):
   - `embed`: single HTML from `file://`;
   - `remote`: single HTML from `http://127.0.0.1` with a cache hit on reload, and from `file://` without a cache;
   - `host`: installed in AuraGo, and as a ZIP pack in an in-process wbserver.
2. All six gallery demos 49–54 export with a correct model payload (S4-T15 `payloads`).
3. `TestReferenceModels` passes with `WASBAS_AI_MODELS` set:
   - Q1 canonical text is byte-identical to the Node reference;
   - every anchor vector has cosine ≥ 0.99999;
   - the `en5` transcript and the `synth` description match canonically (S4-T07, S4-T09).
4. After the single PDF build (S4-T25), `TestFresh`, `TestCoverage` and `TestExamples` are green.
5. Both reviews are done, the fix round is committed, the stage exit run is green, and the final report is delivered (S4-T27).

---

## Gap findings (each with its decision)

**G1. How the engine glue reaches the worker in an export.**
- Spec §7 says "glue and ai-worker.js go in `workerSources`". Plan 2 H1 planned a `glue` field in `wb:ai-engine`.
- The code makes both wrong. `par.js:400-403` joins **every** value of `R.workerSources` into each thread worker, so Cactus glue there would end up in thread workers. A code-carrying message is also a worse pattern than page text.
- In an export, `scriptBase` is `"*/js/wasbas/runtime/"` (`data-wb-parent="*"`, `runner.js:905,1042`), so `ai.js:275` `importScripts` would fail.
- **Decision.**
  - Add a separate global `WasBasRuntime.aiWorkerSources = [cactusJsText, aiWorkerJsText]`, inlined in the runner `srcdoc` of AI exports.
  - `ai.js startWorker` builds the Blob from it when present.
  - `wb:ai-engine` stays `{type, wasm}` with no glue field.
- Report this as a deviation (spec §7, plan 2 H1).

**G2. Exports leave out the AI and model code.**
- `wasbas-export.js runtime()` (lines 118–187) has no `wb_ai` family, so `ai.js` is never inlined.
- The export page does not inline `wasbas-models.js`, so `wasbas-run.js:434` gets `models = null`.
- `standalone.js` passes no `modelStatus`.
- **Decision:** S4-T12 and S4-T14 add them. Only programs whose build imports `wb_ai.*` get them; non-AI exports stay byte-for-byte the same.

**G3. The dialog does not know the models before it exports.**
- Imports are known only after `compile()`, which today runs at submit (line 534). Sizes must show before the export.
- **Decision.**
  - On open, start a quiet `compile(false, true)` in the background. It shows nothing on failure.
  - When it resolves with `wb_ai` imports, show the models fieldset with sizes.
  - The submit reuses that result. If it failed, the submit compiles again and shows diagnostics as today.

**G4. The wrong text above the native size limit.**
- Spec §7 says "`wasbas.export.limit` above 128 MiB". That text is about assets ("Select up to 64 MiB in total…") and would mislead.
- **Decision:** add the new key `wasbas.export.models_too_big`. Report this as a deviation.

**G5. ZIP with embedded models.**
- Uploading 74 MB of models from the browser is wasteful, and the server already holds the verified store.
- **Decision.**
  - The browser sends only the names, in the multipart part `models`.
  - The AuraGo server reads them from its store and packs `models/<name>.cact` entries.
  - The page payload marks them `mode: "host"`. The page fetches `/wb/models/<name>` from the portable server.

**G6. The pack format.**
- `LoadPackage` (`internal/wbapp/package.go:133,156`) accepts exactly 3 entries and `len(m.Files)==2`.
- **Decision.**
  - Accept up to 3 extra `models/<name>.cact` entries. Each must use the Store method (zero-copy slice of the archive), carry a catalogue name, the pinned size and the pinned SHA-256, and be listed in the payload with mode `host`.
  - `MaxArchive` goes from 152 to 232 MiB.
  - Old `wasbas-server` binaries reject such packs. Releases pair the binary with the same source (`scripts/make_release.ps1:313-321` pins), so only dev setups with stale `WASBAS_RUNTIME_PINS` are affected.
  - Tests run `wbserver` in process.

**G7. The wbserver write timeout.** `http.Server.WriteTimeout` is 60 s; a 35 MB model on a slow link needs longer. **Decision:** the `/wb/models/` handler sets its own write deadline of now + 10 min with `http.NewResponseController`.

**G8. Package dependency.** `wbapp` must know the model pins. Importing `internal/wasbas/models` pulls in `internal/security`, which `wasbas-server` already links through `internal/wbserver/network.go:18`. **Decision:** `wbapp` imports `models`. `wbapp.ModelLookup` is an exported variable that tests replace with a dummy catalogue.

**G9. Where the Cache API applies.**
- The spec says verified fetched bytes go into the Cache API "where the origin has one".
- **Decision.**
  - Detect the cache by trial: `caches.open('wasbas-models-v1')` inside `try`. Do not infer it from the URL scheme.
  - `host` and `remote` use the cache. `embed` never does, because the bytes are in the page.
  - Cache hits are verified again before use.
  - Chrome `file://` pages are secure contexts with an opaque origin and no CacheStorage (S4-T02 confirms). Plain-HTTP LAN pages have neither the cache nor `crypto.subtle`, so they fall back to the pure-JS SHA-256 and a re-download per page load.

**G10. Bound on the session copy.** Plan 3 does not decide it, and S2 security F3 asks for one. **Decision.**
- The parent `Map` keeps the engine plus only the models of the current run's required list. `start()` drops the others.
- `embed` keeps no copy: it decodes from the page element on each run.

**G11. Texts in exports.**
- `wasbas.models.offline` tells the user to put a file into the AuraGo data directory, which is wrong in an export.
- `wasbas.models.ask` names the host and size but not the check.
- **Decision:**
  - `remote` uses the new key `wasbas.models.remote_notice` for its question;
  - a network failure in `remote` mode shows the new key `wasbas.models.remote_offline`;
  - without a cache, `wasbas.models.no_cache` appears after a download.

**G12. Native apps.**
- **Decision:** native is `embed` only, per spec, and the page must stay ≤ 128 MiB, checked in the dialog before export.
- The camera in native hosts is unchanged by this stage: `Info.plist` has only the microphone string.
- The WebView2, WebKitGTK, WKWebView and Android WebView hosts are prebuilt and cannot be launched here, so native AI runs are listed as not verified.

**G13. Memory limit versus the declared module maximum.** The module declares memory 258..32768 pages. **Decision:** `WithMemoryLimitPages(8192)` (512 MiB), unless S4-T03 measures more for three models in one instance (open point O6). Growth beyond the limit fails `memory.grow`, so `malloc` returns 0.

**G14. The interpreter engine is unusable** (331 s for init). **Decision:** `cactus.Supported()` is true only on `GOARCH` `amd64` or `arm64` (wazero compiler). Elsewhere no provider is created.

**G15. Canonical JSON in Go.**
- The probe's `canonJSON` (`C:\disposable\wasbas\cactus\probe-wazero\main.go:496-583`) uses a different timing-key rule from `ai-worker.js:17-18` and Go number formatting.
- **Decision:** `cactus.Canonical` mirrors `ai-worker.js canonical`:
  - the same key set and suffix regex;
  - key order kept;
  - JS `Number::toString` for numbers;
  - `JSON.stringify` string escaping.

**G16. Time.**
- `interp.Options` has no `AIBudget`. The deadline (`interp.go:182`) would kill a run during a 4 s `cactus_init`.
- `internal/tools/wasbas.go:319` wraps the run in `timeout + slack`.
- **Decision:**
  - interp shifts the deadline by the measured AI call time;
  - `AIBudget` defaults to 120 s per run, with 60 s per call;
  - the tool context grows by the budget when a provider is set.

**G17. Which hosts run the Go interpreter with a store.**
- `service.Run` has one caller: the agent tool, `internal/tools/wasbas.go:321`. `wasbas-dev run` calls `interp.Run` directly (`cmd/wasbas-dev/build.go:146`).
- **Decision:** only these two get a provider: the tool when the store holds a ready model, and `wasbas-dev` with `--models`.
- These never get a provider:
  - `internal/wbapp/worker.go:79` (server actions);
  - `internal/wasbas/manual/run.go:178` (handbook);
  - the conformance and examples tests;
  - thread instances.

**G18. Thread instances.** **Decision:** S4-T08 checks `internal/wasbas/interp/par.go` and forces `AI = nil` for every instance other than the main one, if instances copy `it.opts`.

**G19. Install in AuraGo.** The only AI refusal is the export submit (`wasbas-export.js:537`). Install is compiled by the server, and `wasbas-player.js` already passes `modelStatus` and `api`. **Decision:** `host` mode works as is. S4-T15 proves it with a real model, and the install dialog shows the `models_host` line.

**G20. Integrity of the engine files in exports.** **Decision:** the exporter verifies `cactus.wasm` and `cactus.js` against `MODELS.engine` before it embeds them. The export page verifies the decoded `#wb-engine` again before every use.

**G21. Model output in the agent's context.** With the Go provider, model text can reach the agent through the `wasbas` tool's stdout. **Decision:** the security review checks how this tool result is wrapped as untrusted data (S4-T21 item 8). No code change is planned.

**G22. The default model mode in the dialog.** **Decision:** `embed` where allowed, because an HTML file opened from disk has no cache and `remote` would download on every start. Open point O1.

**G23. Old key.** **Decision:** `wasbas.export.ai_later` is removed from the code and from all 16 locales together with the refusal (S4-T14).

---

## Shared contracts

### X1. Page payload `models` (export page JSON, `<script type="application/json" id="package">`)

```json
"models": [{"name": "needle3", "size": 35335380, "sha256": "c9d915ec…", "mode": "embed"}]
```

- The field is present only when the build imports `wb_ai.*`, with 1–3 entries.
  - Order and names come from `IDE.modelsUtil.requiredModels(imports)` (V3: catalogue order).
  - Names are unique.
  - `size` and `sha256` are copied from `MODELS.models[name]`.
- All entries share one `mode`:

| Export kind | Allowed `mode` |
|---|---|
| Single HTML | `embed`, `remote` |
| Native (Windows/Linux/macOS/Android) | `embed` |
| ZIP backend | `remote`, or `host` (= "embed" in the dialog: models are pack entries) |
| Install in AuraGo | — (no payload; the player runs in `host` mode against `/api/wasbas/models…`) |

- The page compares each entry with its own frozen `MODELS`. A mismatch posts `wb:ai-model {name, error:'checksum'}` for that model.

### X2. Page elements and runner `srcdoc`

- Every AI export page has `<script type="application/octet-stream" id="wb-engine">BASE64</script>`.
  - It holds standard base64 of `cactus.wasm` (1,409,412 bytes), with no line breaks.
  - It is placed directly after the `package` script, before the inline scripts.
- Mode `embed` adds one `<script type="application/octet-stream" id="wb-model-<name>">BASE64</script>` per model, after `wb-engine`.
  - Each element is a separate Blob part, so no 100 MB string concatenation happens.
- The runner `srcdoc` head of an AI build holds `WasBasRuntime.aiWorkerSources = ["<cactus.js>", "<ai-worker.js>"];` (G1).
  - Built with `inline('WasBasRuntime.aiWorkerSources = ' + JSON.stringify([cactusText, workerText]).replace(/</g, '\x5cu003c') + ';')`, the same escaping as line 182.
- Inline script order in the page: devices, **models** (`wasbas-models.js`, AI builds only), bridge (`wasbas-run.js`), player (`standalone.js`).

### X3. Content-Security-Policy

- `const policyFor = (workers) => …` keeps its body. Callers pass `threads || ai`, so AI builds get `worker-src blob:` in both the page meta and the runner `srcdoc` meta.
- Mode `remote` widens `connect-src` by `IDE.modelsUtil.REMOTE_HOSTS`, default `"https://huggingface.co https://*.huggingface.co https://*.hf.co"`. The final list comes from S4-T01.
  - Plain page: `connect-src data: blob: <hosts>`.
  - Backend page: `connect-src 'self' data: blob: <hosts>`.
  - Transport page: unchanged; it already has `https:`.
- The `srcdoc` meta is not widened. It inherits the page policy (spec §10).

### X4. Model source (`ui/js/desktop/apps/wasbas/wasbas-models.js`)

```
createModelSource({api, t, status, fetch, delay, subtle, pollMs,
                   mode = 'host', backend = false, page = null, caches, catalog = MODELS})
  → {start(imports, runId, post), stop(), held()}
```

- `catalog` is a test seam with the same shape as `MODELS`.
- `held()` returns the keys of the session `Map`. It exists for tests.

**Engine.** When `page` has `#wb-engine`, decode it to the pinned size and verify it. Otherwise fetch `WASM_URL` as today. In both cases verify against `catalog.engine.files['cactus.wasm']`. The engine is kept in the `Map` under `'engine'`.

**Per required model, by mode:**

| Mode | Source order | Question | Kept in `Map` | Cache API |
|---|---|---|---|---|
| `embed` | `#wb-model-<name>` → decode → verify | never | no | no |
| `host`, `backend:false` (AuraGo IDE, player) | `Map` → cache → today's list/ask/POST/poll/GET flow | `status.ask(name, size)`, key `wasbas.models.ask` | yes | match before, put after |
| `host`, `backend:true` (portable server) | `Map` → cache → `GET /wb/models/<name>` (same-origin credentials) | never | yes | match before, put after |
| `remote` | `Map` → cache → ask → stream `remoteURL(name)` | `status.ask(name, size, 'wasbas.models.remote_notice')` | yes | match before, put after |

- `remoteURL(name)` = `'https://huggingface.co/' + repo + '/resolve/' + revision + '/' + file` from the catalogue.
- Remote fetch options: `{credentials: 'omit', cache: 'no-store', redirect: 'follow', referrerPolicy: 'no-referrer', signal}`.
  - The body is read into a preallocated `Uint8Array(size)`.
  - A body longer than `size` ends with `checksum`.
  - A shorter body ends with `network`.
  - A thrown fetch ends with `offline` when `navigator.onLine === false`, else `network`. The status line is `remote_offline`.
- Cache:
  - name `wasbas-models-v1`;
  - key `'https://wasbas-models.invalid/' + sha256`;
  - value `new Response(copy, {headers: {'Content-Type': 'application/octet-stream'}})`.
  - A hit is verified (size + SHA). A bad hit is deleted and treated as a miss.
  - `put` failures are ignored.
- No cache after a `remote` download: call `status.note('no_cache')` when `status.note` exists.
- Bound (G10): at `start()`, delete every `Map` key that is neither `'engine'` nor in this run's required list.
- `stop()` also aborts a running remote fetch through the job's `AbortController`.
- Verify everything with `verify(bytes, sha, subtle)`. Its pure-JS fallback (commit 4cc2139ca) covers pages without `crypto.subtle`.

**Status object.**
- `createModelStatus(root, node, t)` gains an optional third parameter on `ask(name, size, key = 'wasbas.models.ask')`.
- It gains a method `note(key)`, which shows `t(key)` after the chip text, separated by `' · '`. `clear()` clears the note.
- It gains a state `remote_offline`, with text `wasbas.models.remote_offline` and `{name}`.
- The early-return rule at line 316 also keeps `remote_offline`.

**`IDE.modelsUtil` exports** (existing ones kept):
- `REMOTE_HOSTS`, `remoteURL(name)`;
- `decodeBase64(text, size) → Uint8Array | null`, `toBase64(bytes) → Promise<string>`;
- `modelModes(kind)`, `modelSize(names)`, `embedEstimate(names, assetBytes)`, `NATIVE_MAX`;
- `serverModel(o)`.

Definitions:

```
modelModes(kind): 'html' → ['embed','remote']; 'backend' → ['embed','remote']; 'native' → ['embed']; 'install' → ['host']
modelSize(names) = Σ MODELS.models[n].size
embedEstimate(names, assetBytes) = ceil((modelSize(names) + 1409412) * 4 / 3) + ceil(assetBytes * 4 / 3) + 4 MiB
NATIVE_MAX = 128 * 1024 * 1024
serverModel({api, status, name, bytes, signal, fetch, delay, pollMs, subtle, progress})
  → Promise<{ok: true, bytes?: ArrayBuffer} | {ok: false, reason, line}>
```

`serverModel` is the AuraGo host flow (list, ask, POST download, poll, and with `bytes:true` GET plus verify), factored out of `run()` with unchanged behaviour. `run()` uses it.

### X5. Messages

No new message types. `wb:ai-engine {wasm}`, `wb:ai-model {name, bytes | error}`, `wb:ai-progress {loaded, total}` and `wb:ai-status {state, busy, name?}` are as in K10, V3 and H1.
- Error values come from `ai.js REASONS`: `missing`, `declined`, `offline`, `checksum`, `network`, `failed`, `no engine`.

### X6. Pack format (`internal/wbapp/package.go`)

- `const MaxArchive = 232 << 20`.
- `var ModelLookup = models.Lookup`: "tests replace it with a dummy catalogue; do not call t.Parallel in such tests".
- `type ModelFile struct { Name string; Data []byte }`.
- `type pageModel struct { Name string \`json:"name"\`; Size int64 \`json:"size"\`; SHA256 string \`json:"sha256"\`; Mode string \`json:"mode"\` }`. `pagePayload` gains `Models []pageModel \`json:"models"\``.
- `func PackModels(page []byte, d Definition, files []ModelFile) ([]byte, error)`. `Pack(page, d)` becomes `return PackModels(page, d, nil)`.
- Model entries:
  - named `models/<name>.cact`;
  - method `zip.Store`, mode `0600`;
  - listed in the manifest `files` map with their digest;
  - manifest `version` stays `1`.
- `Package` gains `Models map[string][]byte`. Each value is a zero-copy subslice of the archive.
- Payload rules (`checkModels`, used by `parsePage`):
  - ≤ 3 entries;
  - catalogue names, unique;
  - size and SHA equal to the pin;
  - one mode;
  - native → `embed` only; backend → `remote` or `host` only.
- Pack rules (`matchModels`): the set of payload names with mode `host` equals the set of `files` names. Every file has len == pin size and `Digest` == pin SHA.
- `LoadPackage` rules:
  - 3–6 entries;
  - non-model names exactly as today;
  - a model entry has the Store method, compressed size = uncompressed size = pin size, an in-range data offset and a catalogue name;
  - `len(m.Files) == 2 + len(models)`;
  - each model digest equals the manifest digest and the pin;
  - the payload host set equals the pack model set.
- Every violation returns the existing `denied` error.

### X7. wbserver route

- `GET` or `HEAD` `/wb/models/<name>`, placed after the session check.
- `<name>` must be a key of the loaded package's `Models`; otherwise `http.NotFound`.
- Headers:
  - `Content-Type: application/octet-stream`;
  - `Cache-Control: no-store`;
  - `X-Content-Type-Options: nosniff`;
  - `ETag: "<pin sha256>"`.
- Write deadline: now + 10 min.
- The body uses `http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))`.

### X8. AuraGo export endpoint (`POST /api/wasbas/export?target=…`, backend branch)

- Optional multipart part `models`: a JSON array of 1–3 unique catalogue names, at most 256 bytes. It is valid only for backend exports.
- Errors:
  - bad list → `400 {"error":"invalid_models"}`;
  - model not in the store, or a short read → `409 {"error":"model_missing","name":"<name>"}`.
- Test seam: the `Server` field `wasbasExportModel func(name string) ([]byte, error)`. `nil` reads the store.

### X9. Go provider (`internal/wasbas/cactus`)

```go
const (
    MemoryPages = 8192             // 512 MiB; S4-T03 may change it (O6)
    CallLimit   = 60 * time.Second // per provider call (enforced by interp, also a backstop here)
    SlotWait    = 10 * time.Second // var slotWait = SlotWait for tests
    OutCap      = 65536            // complete
    MediaOutCap = 262144           // transcribe, describe (V5)
    MaxTokens   = 256
    MaxAborts   = 3
)
func Supported() bool                          // GOARCH amd64 or arm64
func CheckEngine(wasm []byte) error            // size and SHA-256 == models.EngineInfo.Files["cactus.wasm"]
func Canonical(text string) (string, error)    // G15
type Store interface {
    Status(name string) models.Status
    Open(name string) (*os.File, error)
}
type Provider struct{ /* unexported */ }
func NewProvider(engine []byte, store Store) *Provider
// interp.AI (V6):
func (p *Provider) Available(model string) bool
func (p *Provider) Complete(ctx context.Context, system, tools, text string) (string, error)
func (p *Provider) Embed(ctx context.Context, text string) ([]float32, error)
func (p *Provider) Transcribe(ctx context.Context, pcm []float32, language, keywords string) (string, error) // S4-T09
func (p *Provider) Describe(ctx context.Context, rgb []byte, w, h int, options, language string) (string, error) // S4-T09
func (p *Provider) Close() // idempotent
```

Process-wide state:
- one `wazero.Runtime` built with `wazero.NewRuntimeConfigCompiler().WithCoreFeatures(api.CoreFeaturesV2).WithMemoryLimitPages(MemoryPages).WithCloseOnContextDone(true)`;
- one host module `a` with the 16 inert stubs of X10;
- one `CompiledModule`, compiled on first use and kept for the life of the process (this is the compilation cache);
- one slot, `make(chan struct{}, 1)`.

Errors are `*interp.AIError{Code, Detail}`:

| Case | Code | Detail |
|---|---|---|
| model not ready in the store at load time | 92 | `missing` |
| model file hash differs while loading | 92 | `checksum` |
| `cactus_load` < 0, or lost in a restart reload | 92 | `failed` |
| engine cannot instantiate or construct | 92 | `no engine` |
| slot not free within `slotWait` (sticky for the provider) | 93 | `busy` |
| a trap or a host panic in a call, after a successful restart | 93 | `engine restarted` |
| the third abort in a row | 93 | `engine stopped after repeated failures` |
| call context deadline (instance closed by wazero) | 93 | `time limit` |
| engine rc < 0 | 93 | `cactus_last_error` text or `complete failed` / `embed failed` / `transcribe failed` / `describe failed` |
| answer is not JSON | 93 | `unreadable answer` |

interp cuts the detail to 200 code points.

### X10. Inert imports of module `a`

The behaviour comes from `probe-wazero/main.go:50-157`, with two changes:
- `c` (`fd_write`) discards the bytes and only writes the total. The engine's output is never kept or logged.
- `l` uses the provider's own start time.

| Import | Behaviour |
|---|---|
| `a` | `__cxa_throw`: panic (abort) |
| `b` | `fd_close`: 8 |
| `c` | `fd_write`: see above |
| `d` | `-8` |
| `e` | `_abort_js`: panic |
| `f` | 0 |
| `g` | 8 |
| `h` | 0 bytes |
| `i` | `-59` |
| `j` | 0 |
| `k` | 0, 0 |
| `l` | `clock_time_get` |
| `m` | resize-heap per the probe |
| `n`, `o`, `p` | `-44` |

There are no other host functions: no WASI and no file system.

Exports (the letters must match `ui/js/vendor/wasbas/cactus.js`; S4-T06 tests the mapping):

| Letter | Export |
|---|---|
| `r` | ctor |
| `s` | last_error |
| `u` | init |
| `v` | reset |
| `y` | transcribe |
| `z` | describe |
| `A` | load(i32, i64) |
| `B` | models |
| `C` | set_audio |
| `E` | complete |
| `F` | embed |
| `G` | free |
| `H` | malloc |

### X11. interp and service

- `interp.Options` gains `AIBudget time.Duration`. 0 means 120 s.
- Per call:
  - `ctx = WithTimeout(it.ctx or Background, min(60 s, budget − spent))`;
  - after the call, `spent += d` and `it.deadline = it.deadline.Add(d)`;
  - budget used up → the job is state 3 with reason `time limit`;
  - a call context that hit its own deadline while the run context is alive → reason `time limit`.
- One step per AI row (S4-T08 step 4).
- `service.RunOptions` gains `AI interp.AI` and `AIBudget time.Duration`. The cap is `maxAIBudget = 120 * time.Second`.
- Thread instances get `AI == nil` (G18).

### X12. CLI and tool

- `wasbas-dev run`:
  - `--models DIR`;
  - `--engine FILE`, default `ui/js/vendor/wasbas/cactus.wasm`;
  - `--ai-budget-ms N`, 0 = 120000.
- Error texts (exit code `exitUsage`):
  - `run: --engine: <err>`;
  - `run: --engine is not the pinned cactus.wasm`;
  - `run: --models needs an amd64 or arm64 build`;
  - `run: --ai-budget-ms must not be negative`.
- Tool: `wasbasAI(cfg *config.Config) interp.AI` returns a provider when all of these hold:
  - `cactus.Supported()`;
  - the engine asset loads and passes `CheckEngine`;
  - `cfg.Directories.DataDir != ""`;
  - `models.NewStore(<DataDir>/wasbas-models, noFetch).StatusAll()` has a `ready` entry.

  Otherwise it returns `nil`. The run context grows by 120 s when a provider is set.

### X13. Runtime errors and reasons

The numbers are unchanged (`interp.go:89`): 92 "AI model not available", 93 "AI request failed", 94 "AI job was cancelled". Reasons that exist only in Go: `busy`, `time limit`, `engine stopped after repeated failures` (also JS), `checksum` on load.

### X14. Locale keys

Add these to **all 16** files under `ui/lang/wasbas/`: `en`, `de`, `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv`, `zh`. The other 14 languages get natural translations with the placeholders kept; German uses "du" as the file does.

| Key | EN | DE |
|---|---|---|
| `wasbas.export.models` | AI models | KI-Modelle |
| `wasbas.export.models_embed` | Include in the app (works offline, larger file) | In die App packen (läuft offline, größere Datei) |
| `wasbas.export.models_remote` | Download from huggingface.co on first start | Beim ersten Start von huggingface.co laden |
| `wasbas.export.models_host` | The app uses the models of this AuraGo server. | Die App nutzt die Modelle dieses AuraGo-Servers. |
| `wasbas.export.models_size` | Models: {names} · {size} | Modelle: {names} · {size} |
| `wasbas.export.models_total` | The export will be about {size}. | Der Export wird etwa {size} groß. |
| `wasbas.export.models_embed_only` | Desktop and Android apps always include the models. | Desktop- und Android-Apps enthalten die Modelle immer. |
| `wasbas.export.models_too_big` | With the AI models this app would be about {size}. A desktop or Android app can be at most 128 MiB. Choose another format. | Mit den KI-Modellen wäre diese App etwa {size} groß. Eine Desktop- oder Android-App darf höchstens 128 MiB groß sein. Wähle ein anderes Format. |
| `wasbas.export.models_declined` | The export needs the AI models on this server. Download them, or choose “Download from huggingface.co on first start”. | Der Export braucht die KI-Modelle auf diesem Server. Lade sie herunter oder wähle „Beim ersten Start von huggingface.co laden“. |
| `wasbas.export.models_missing` | The AI model {name} is not on this AuraGo server. | Das KI-Modell {name} liegt nicht auf diesem AuraGo-Server. |
| `wasbas.models.remote_notice` | This app uses the AI model {name} ({size}). Download it from huggingface.co? The file is checked before use. | Diese App nutzt das KI-Modell {name} ({size}). Von huggingface.co herunterladen? Die Datei wird vor der Nutzung geprüft. |
| `wasbas.models.remote_offline` | No connection to huggingface.co: the AI model {name} could not be loaded. | Keine Verbindung zu huggingface.co: Das KI-Modell {name} konnte nicht geladen werden. |
| `wasbas.models.no_cache` | This page cannot keep AI models. The next start downloads them again. | Diese Seite kann KI-Modelle nicht speichern. Der nächste Start lädt sie erneut. |

- Remove `wasbas.export.ai_later` from all 16 files (S4-T14).
- Size text everywhere: `Math.round(bytes / 1048576) + ' MB'`, the convention of `wasbas-models.js:363`.
- The export page carries these labels:
  - `MODEL_LABELS = ['ask','download','not_now','progress','ready','working','failed','offline','declined','remote_notice','remote_offline','no_cache']`, prefix `wasbas.models.`.

### X15. Limits (spec §11, as built)

| What | Limit |
|---|---|
| Go engine | 1 per process; 512 MiB wasm memory (O6); 120 s AI time per run; 60 s per call; 10 s slot wait |
| Native page | ≤ 128 MiB |
| Pack | ≤ 232 MiB |
| Models per export | ≤ 3 |
| Browser memory | 144 MiB after three loads; about 250 MiB after the first vision call; plus the parent session copy (G10) and the worker's copies kept for restarts |

---

## Batch table

| Batch | Tasks | Gate | Parallel and shared files |
|---|---|---|---|
| B0 | S4-T01 (coordinator), S4-T02, S4-T03 | none; may run before stage 3 ends | all parallel; scratch files only, no commits |
| B1 | S4-T04 ∥ S4-T06, then S4-T05 (after T04) and S4-T07 (after T06) | after B0; does not wait for stage 3 | T04 `internal/wbapp/*`; T05 `internal/wbserver/*`; T06/T07 `internal/wasbas/cactus/*`; disjoint |
| B2 | S4-T08 ∥ S4-T09, then S4-T10 | after S3-T24 (stage 3 exit) and B1 | T08 `interp`, `service`; T09 `cactus`; T10 `internal/tools`, `cmd/wasbas-dev`; disjoint |
| B3 | S4-T11, then S4-T12 ∥ S4-T13, then S4-T14, then S4-T15 | after S3-T24 and S4-T04/T05 | T11 locales; T12 `wasbas-models.js`, `ai.js`, `wasbas-run.js`, new unit test; T13 `internal/server/wasbas_export.go` + new test; T14 `wasbas-export.js`, `standalone.js`, locales, export browser test; T15 new browser test. B2 and B3 may run at the same time (disjoint files) |
| B4 | S4-T16 ∥ S4-T18 (docs-agents), then S4-T17 (after T16) and S4-T19 (after T18) | after B3 and S3-T14 | T16/T17 handbook sources + `ui/wasbas-manual` (`--no-pdf`); T18/T19 `documentation/wasbas.md`, `internal/wasbas/AGENTS.md`, `scripts/AGENTS.md`. Only T17 builds the handbook |
| B5 | S4-T20 ∥ S4-T21 | after B1–B4 | read-only |
| B6 | S4-T22, then S4-T23 → S4-T24 (only if docs findings), then S4-T25, S4-T26, S4-T27 | after B5 | sequential |

**Never overlapping.**
- `go generate ./internal/wasbas/examples` is not planned in this stage. If the fix round needs it, that task runs alone.
- Handbook output (`ui/wasbas-manual/*`) is written only by S4-T17, S4-T24 and S4-T25, one at a time.

**Coordinator full runs, one per batch at a calm moment** (not inside tasks):
- **B1:** `go test ./internal/wbapp/... ./internal/wbserver/... ./internal/wasbas/cactus/... -count=1`.
- **B2:**
  - `go test ./internal/wasbas/... -count=1 -p 1 -parallel 4`;
  - `go test ./internal/tools/... -count=1 -run '(?i)wasbas'`;
  - `go test ./cmd/wasbas-dev/... -count=1`.
- **B3:**
  - `node scripts/test-wasbas.mjs`;
  - `node scripts/wasbas/test-models-export-unit.mjs`;
  - `go test ./ui -count=1 -run '(?i)(LineBudget|WasBas)'`;
  - `go test ./internal/server/... -count=1 -run '(?i)wasbas'` (non-browser);
  - the browser set of S4-T26 step 6.
- **B4:** `go test ./internal/wasbas/manual/... ./internal/wasbas/reference/... -count=1`. `TestFresh` is red until S4-T25.

---

## Tasks

### S4-T01 — Hugging Face redirect and CORS facts (coordinator)

**Agent.** The coordinator. This is the only task with network access. No agent does it.

**Goal.** Fix the `REMOTE_HOSTS` list and the CORS facts that the export pages rely on.

**Gate.** None.

**Files.** New `C:/disposable/wasbas/cactus/work/S4-T01/REPORT.md`; no repo files.

**Steps.**
1. For each pinned model (repo and revision from `internal/wasbas/models/catalog.go:39-67`), run:
   `curl -sIL -H "Origin: null" https://huggingface.co/<repo>/resolve/<revision>/<file>`
   and again with `-H "Origin: http://127.0.0.1:8080"`.
2. Record, for each hop: the status, the `Location` host, `access-control-allow-origin`, `access-control-expose-headers` and `content-length` on the final hop.
3. Write `REPORT.md` with:
   - the host list. Each redirect host must be covered by `https://huggingface.co`, `https://*.huggingface.co` or `https://*.hf.co`; otherwise add exactly that host;
   - the decision for `REMOTE_HOSTS`;
   - whether `Origin: null` (`file://`) is allowed.

**Tests.** None.

**Commit.** None.

**Depends.** None.

**Output used by.** S4-T12 (`REMOTE_HOSTS`), O4, S4-T21.

### S4-T02 — browser probe: about 100 MB of embedded models in one HTML page (maker-agent)

**Goal.** Measure whether a single HTML page with all three models embedded is usable in Chrome. Record the facts about `file://`, localhost and plain-HTTP origins.

**Gate.** None.

**Files.** Scratch only: `C:/disposable/wasbas/cactus/work/S4-T02/` (`gen.mjs`, `embed3.html`, `embed1.html`, `serve.mjs`, `REPORT.md`).

**Steps.**
1. `gen.mjs` (Node) reads:
   - `C:\disposable\wasbas\cactus\dl\models\{needle3,whistle,mirage}.cact`;
   - `C:\disposable\wasbas\cactus\dl\wasm-4.2.2\cactus.wasm`.
2. It writes `embed3.html`:
   - `<script type="application/octet-stream" id="wb-engine">` and three `id="wb-model-<name>"` elements in standard base64;
   - one inline script that records, into `document.title` as JSON:
     - `t_dcl`: ms from navigation start to `DOMContentLoaded`;
     - `fromBase64`: whether `Uint8Array.fromBase64` exists;
     - per model: decode time with `Uint8Array.fromBase64` (when present) and with chunked `atob` (4 MiB base64 steps);
     - per model: verify time with `crypto.subtle.digest` (when present) and with the pure-JS `sha256Hex` (copy it from `ui/js/desktop/apps/wasbas/wasbas-models.js:63-125`);
     - `isSecureContext`, `typeof crypto.subtle`, `typeof caches`;
     - the result of `caches.open('wasbas-models-v1')` (ok or the error name);
     - with a cache: `put` and `match` times for needle3.
3. `embed1.html` is the same with needle3 only.
4. Launch headless Chrome with the harness in `C:\disposable\wasbas\cactus\probe\` (its `REPORT.md` says how it started Chrome). Use only processes you start; stop them by PID. Open each page:
   - (a) from `file://`;
   - (b) from `http://127.0.0.1:<port>/` served by `serve.mjs` (Node `http`, static);
   - (c) from `http://<this machine's LAN IPv4>:<port>/`, which is not a secure context. If no LAN address exists, write "not measured".
5. Memory: sum the private bytes of the Chrome processes you started, by PID, before navigation and after the title is set.
6. Write `REPORT.md`:
   - a table of all numbers per page and origin;
   - the recommendation for O2:
     - **keep embed** for single HTML when `t_dcl` < 30 s and the extra memory < 1.5 GB for `embed3.html`;
     - otherwise propose a cap in bytes.

**Tests.** None beyond the probe.

**Commit.** None.

**Depends.** None.

### S4-T03 — wazero probe: three models in one instance, timeout, restart (maker-agent)

**Goal.** Measure memory and timing for one instance with all three models, the error shape of a context timeout, and the re-instantiate time.

**Gate.** None.

**Files.** Scratch only: copy `C:\disposable\wasbas\cactus\probe-wazero\` (its own `go.mod`) to `C:/disposable/wasbas/cactus/work/S4-T03/` and edit the copy. `REPORT.md`.

**Steps.**
1. Use one runtime, compiler engine, `CoreFeaturesV2`. First run without a memory limit; then repeat with `WithMemoryLimitPages(8192)`.
2. In **one** instance: ctor, load needle3, load whistle, load mirage.
   - After each step, record `Memory().Size()/65536` pages and Go `runtime.MemStats` `Sys` and `HeapInuse`.
3. Then, after each step record pages and time:
   - Q1 complete (system and tools from `internal/wasbas/testdata/ai/reference.json` key `q1`);
   - one embed;
   - transcribe:
     - use the `en5` input when `C:\disposable\wasbas\cactus\dl\models\en5.wav` exists (J20);
     - otherwise use the probe's tone, and say so;
   - describe on a 256×256 RGB.
4. Timeout:
   - wrap one describe call in a context with a 500 ms deadline, with `WithCloseOnContextDone(true)`;
   - record the returned error type and value (`*sys.ExitError`, exit code) and `mod.IsClosed()`;
   - record the time to instantiate a new instance and reload all three models.
5. Abort:
   - find the crafted abort case in `scripts/wasbas/test-ai-unit.mjs` or `ui/js/wasbas/runtime/ai-worker.js:5` (invalid trigger pattern in `cactus_init`);
   - run it;
   - record the error text, and that a new instance answers Q1 again.
6. `REPORT.md`:
   - all numbers;
   - whether 8192 pages suffice. If not, give the peak plus 25 %, rounded up to 64 MiB, as the O6 recommendation;
   - the exact Go error values for timeout and abort.

**Tests.** None beyond the probe.

**Commit.** None.

**Depends.** None.

### S4-T04 — AI model entries in backend packs (maker-agent)

**Goal.** Implement X6 in `wbapp`, with unit tests that use a dummy catalogue.

**Gate.** After B0.

**Files.**
- Edit `internal/wbapp/package.go`.
- New `internal/wbapp/package_models_test.go`.

**Steps.**
1. Impact: `node C:/disposable/wasbas/cactus/tools/impact.mjs Pack`, `LoadPackage`, `parsePage`, `MaxArchive`. Report callers (`internal/server/wasbas_export.go`, `cmd/wasbas-server/main.go`, `internal/wbapp/native`).
2. Add the import `aurago/internal/wasbas/models`, then add:
   - `var ModelLookup = models.Lookup` with the X6 doc comment;
   - `ModelFile`, `pageModel` and `pagePayload.Models`;
   - `const MaxArchive = 232 << 20`.
3. Write `func checkModels(list []pageModel, native bool) error` per X6 and call it at the end of `parsePage`; on error return `denied`.
4. Write `func matchModels(list []pageModel, files []ModelFile) error`:
   - the host set equals the file set;
   - each file passes `ModelLookup`, `len(Data) == Size` and `Digest(Data) == SHA256`.
5. `PackModels(page, d, files)`:
   - parse with `parsePage(page, false)`;
   - run `matchModels`;
   - marshal `private` as today;
   - build the manifest with the two existing files plus `"models/"+name+".cact": Digest(data)`;
   - write `manifest.json`, `public/index.html`, `private/app.json` (Deflate, as today), then the models in `files` order with `zipEntry(w, "models/"+f.Name+".cact", 0600, f.Data, zip.Store)`.

   `Pack(page, d)` becomes `return PackModels(page, d, nil)`.
6. `LoadPackage`:
   - accept `3 <= len(archive.File) <= 6`;
   - in the loop, an entry with prefix `models/` goes to a model branch:
     - `name := strings.TrimSuffix(strings.TrimPrefix(f.Name, "models/"), ".cact")`;
     - require `f.Name == "models/"+name+".cact"`, `ModelLookup(name)` ok, not seen, `f.Method == zip.Store`, `f.UncompressedSize64 == uint64(m.Size)`, `f.CompressedSize64 == uint64(m.Size)`, `f.Mode().IsRegular()`;
     - `off, err := f.DataOffset()` with `err == nil && off >= 0 && off+m.Size <= int64(len(data))`;
     - `mods[name] = data[off : off+m.Size : off+m.Size]`.
   - Other entries go through the existing branch unchanged.
   - After the loop:
     - `len(m.Files) != 2+len(mods)` → `denied`;
     - each model: `Digest(b) == m.Files["models/"+name+".cact"] && Digest(b) == pin.SHA256`, else `denied`.
   - Replace the final `p.Assets, e = checkPage(p.Page)` with:
     - `payload, e := parsePage(p.Page, false)`;
     - `matchModels(payload.Models, <mods as []ModelFile in catalogue order>)`;
     - `p.Assets = payload.Assets`;
     - `p.Models = mods`.
7. Tests in `package_models_test.go`. Do not use `t.Parallel()`. Swap `ModelLookup` with a two-entry dummy catalogue (`"needle3"` with 64 deterministic bytes, `"whistle"` with 32 bytes) and restore it in `t.Cleanup`. Build the page by copying the minimal backend page helper the existing wbapp tests use (find it with `grep -n "packageMarker\|id=\"package\"" internal/wbapp/*_test.go`); if none exists, build a page with the marker and `{"backend":true,"scalar":{"wasm_b64":"AGFzbQEAAAA=","imports":[]},"models":[…]}`. Tables:
   - `TestPackModels`:
     - a pack with needle3 (`host`) round-trips: `LoadPackage` gives `Models["needle3"]` equal to the bytes;
     - a wrong hash (one byte flipped in `Data`) → `PackModels` denied;
     - a pack whose model entry was rewritten as Deflate (build the zip by hand in the test) → `LoadPackage` denied;
     - a payload listing whistle but no file → denied;
     - four model entries → denied;
     - a `remote` payload with no files → ok, and `Models` is empty;
     - a native page with `remote` → `NativeImports` denied.
   - The existing tests stay green.

**Tests.**
- `go test ./internal/wbapp/... -count=1 -run '(?i)(PackModels|Pack|Load|Native)'`
- `go vet ./internal/wbapp/...`

**Commit.** `Pack verified AI model files into WasBas backend apps`

**Depends.** B0.

### S4-T05 — wbserver route `/wb/models/<name>` (maker-agent)

**Goal.** Implement X7.

**Gate.** After S4-T04.

**Files.**
- Edit `internal/wbserver/server.go`.
- New `internal/wbserver/models_test.go`.

**Steps.**
1. Impact on `ServeHTTP` (in `internal/wbserver/server.go`).
2. Find the field that holds the loaded `*wbapp.Package` in the server struct (grep `wbapp.Package` in `server.go`).
3. In `ServeHTTP`, directly after the session check and before `GET /wb/info`, add:
   `if (r.Method == http.MethodGet || r.Method == http.MethodHead) && strings.HasPrefix(r.URL.Path, "/wb/models/") { s.serveModel(w, r); return }`.
4. `func (s *Server) serveModel(w http.ResponseWriter, r *http.Request)`:
   - `name := strings.TrimPrefix(r.URL.Path, "/wb/models/")`;
   - `data, ok := <package>.Models[name]`;
   - `pin, pinOK := wbapp.ModelLookup(name)`;
   - when `!ok || !pinOK`, call `http.NotFound(w, r)`;
   - set the write deadline and headers per X7;
   - `http.ServeContent`.
5. Test `TestModelsRoute`, using the in-process server helpers of `internal/wbserver/server_test.go` (find the helper that builds a server with a session cookie). Swap `wbapp.ModelLookup` as in S4-T04 and pack a dummy needle3 with `wbapp.PackModels`.
   - With a session: GET returns 200, the bytes, and `ETag` = the dummy SHA.
   - A `Range: bytes=0-9` request returns 206 with 10 bytes.
   - `/wb/models/whistle` (not in the pack) returns 404.
   - `/wb/models/../x` returns 404.
   - Without a session, the server's existing unauthenticated answer (read it from `server.go` and assert that code).

**Tests.** `go test ./internal/wbserver/... -count=1 -run '(?i)(ModelsRoute|Server)'`

**Commit.** `Serve packed AI models from the portable WasBas server`

**Depends.** S4-T04.

### S4-T06 — the Cactus engine under wazero: core, complete and embed (maker-agent)

**Goal.** Implement X9 and X10 for `Available`, `Complete`, `Embed` and `Close`, with the slot, the restart path, the time and memory limits, and `Canonical`. Transcribe and describe come in S4-T09.

**Gate.** After S4-T03. Use its numbers and error shapes. If S4-T03 recommends more than 8192 pages, use 8192 anyway and leave O6 to the coordinator.

**Files.** New, in `internal/wasbas/cactus/`:
- `engine.go`: runtime, compile once, instance, export letters;
- `imports.go`: host module `a`;
- `canonical.go`;
- `provider.go`;
- `engine_test.go`, `canonical_test.go`, `provider_test.go`.

**Steps.**
1. `engine.go`:
   - package doc: "Package cactus runs the pinned Cactus engine (cactus.wasm) under wazero for the WasBas interpreter. It has no file system, no network and no host functions beyond the 16 inert imports of module a.";
   - the X9 constants; `Supported()`; `CheckEngine` against `models.EngineInfo.Files["cactus.wasm"]` (size, then `sha256`, lower-case hex), with errors `cactus: engine size differs` and `cactus: engine checksum differs`;
   - process-wide `shared` with a mutex: `rt wazero.Runtime`, `mod wazero.CompiledModule`, `err error`;
   - `func compiled(ctx context.Context, wasm []byte) (wazero.Runtime, wazero.CompiledModule, error)` builds the runtime once (config per X9), instantiates the host module of `imports.go` once, compiles once, and keeps a first error for the process;
   - `type instance struct{ mod api.Module; fns map[string]api.Function }`;
   - `newInstance(ctx)` uses `rt.InstantiateModule(ctx, mod, wazero.NewModuleConfig().WithName("").WithStartFunctions())`, then calls `r`;
   - helpers ported from `probe-wazero/main.go:165-227`: `call(ctx, letter, args...) (uint64, error)` returns errors and never panics; `malloc`, `free`, `putString` (NUL-terminated; empty string → pointer 0, like `ai-worker.js str()`), `cString(p, max)` (bounded read, copies out of memory), `lastError(ctx)` (bounded to 4096 bytes);
   - always fetch `mod.Memory()` again after a call.
2. `imports.go`: `func hostModule(rt wazero.Runtime) wazero.HostModuleBuilder`, exactly X10. Port the signatures from `probe-wazero/main.go:50-157`. `c` discards the bytes.
3. `canonical.go`: `Canonical(text string) (string, error)` streams with `json.Decoder` and `UseNumber`.
   - Keep key order.
   - Drop a key when it is in the set `prefill_tps decode_tps ttft_ms pass_ms peak_ram_mb total_time_ms time_to_first_token_ms prefill_tokens_per_second decode_tokens_per_second ram_usage_mb ms elapsed_ms latency_ms`, or when it matches `_(ms|tps|mb|sec|seconds)$` (copy from `ai-worker.js:17-18`).
   - Numbers: `strconv.ParseFloat`, then `jsNumber(f)`:
     - `-0` → `"0"`;
     - integers with `|f| < 1e21` print without exponent;
     - otherwise take the shortest digits from `strconv.FormatFloat(f, 'e', -1, 64)`;
     - ES rules: when `1e-7 <= |f| < 1e21`, use plain decimal notation; else `d[.ddd]e±n` with no leading zeros in the exponent (`1e-7`, `1.5e+21`).
   - Strings: escape `"` and `\`; `\b \f \n \r \t`; other code points < 0x20 as `\u00xx` (lower-case hex); everything else raw, including `<`, `>`, `&`, U+2028 and U+2029.
   - Write `\u` in Go source as `\x5cu` (brief).
   - Duplicate keys: keep the first position with the last value, like `JSON.parse`, by buffering object members.
4. `provider.go`:
   - `Provider` fields: `engine []byte`, `store Store`, `held`, `busy`, `stopped` (bool), `inst *instance`, `want []string` (models loaded or to reload, catalogue order), `failed map[string]bool`, `initKey string`, `aborts int`, `mu sync.Mutex`.
   - `NewProvider` copies nothing.
   - `Available(model)`: `Supported() && CheckEngine(p.engine) == nil && !p.failed[model] && p.store.Status(model).State == "ready"`. Cache the `CheckEngine` result in the provider.
   - `acquire(ctx)`: when held, nil. When busy, `&interp.AIError{93, "busy"}`. Otherwise `select` on the slot, `time.After(slotWait)` (sets busy and returns busy), and `ctx.Done()` (returns `time limit`).
   - `ensure(ctx, model)`:
     - instantiate when `inst == nil` (failure → 92 `no engine`);
     - then for each name in `want` (plus `model`) that is not loaded in this instance: `load(ctx, name)`.
   - `load`:
     - `f, err := p.store.Open(name)` (`os.ErrNotExist` → 92 `missing`); size from `models.Lookup`;
     - `ptr := malloc(size)` (0 → 92 `failed`);
     - `view, _ := mem.Read(ptr, size)`;
     - read the file in 1 MiB chunks straight into `view`, hashing with `sha256` as you go;
     - a mismatch → `free`, then 92 `checksum`;
     - `rc := call("A", ptr, uint64(size))`, then `free`;
     - rc < 0 → mark failed, 92 `failed`;
     - a trap → restart path.
   - `guarded(ctx, fn)`: classify the `call` error.
     - `*sys.ExitError` with `ExitCodeDeadlineExceeded` or `ExitCodeContextCanceled` (use the exact values from S4-T03): drop the instance (`inst = nil`, `initKey = ""`) and return 93 `time limit`. This does not count as an abort.
     - Any other error is an abort:
       - close the instance and `aborts++`;
       - at `aborts >= MaxAborts`, set `stopped`, close and return 93 `engine stopped after repeated failures`;
       - else instantiate again and reload `want` in order; a trap during the reload marks that name and all later names failed;
       - return 93 `engine restarted`.
     - A successful call sets `aborts = 0`.
   - `Complete` mirrors `ai-worker.js complete` (lines 154–198):
     - init key `system + "\x00" + tools`;
     - `u(a, b, 0)`; rc < 0 → 93 last error or `init failed`;
     - `v()`;
     - `E(input, 0, 0, MaxTokens, out, OutCap)`; rc < 0 → 93;
     - read the C string bounded to `OutCap`, then `Canonical` (error → 93 `unreadable answer`).
   - `Embed` mirrors lines 199–228: `dim := F(a, 0, 0, 0, 0)` (≤ 0 → 93); `o := malloc(dim*4)`; `F(a, 0, 0, o, dim)`; read `dim` little-endian float32 values.
   - Every method:
     - `p.mu.Lock`;
     - `stopped` → 93;
     - `acquire`;
     - `ensure(ctx, "needle3")`;
     - `guarded`;
     - return.
   - `Close()`: close the instance with `context.Background()`, release the slot when held, and mark the provider closed. Later calls return 93 `no engine`. Idempotent.
5. Tests (no models needed):
   - `TestEngineGlueMapping`:
     - read `ui/js/vendor/wasbas/cactus.js` (path from the test file: `filepath.Join("..", "..", "..", "ui", "js", "vendor", "wasbas", "cactus.js")`);
     - find the assignment lines of `_cactus_*`, `_malloc` and `_free` to `wasmExports[...]` (look at the file's tail and write the regexp for the form you find);
     - assert the X10 letters.
   - `TestEngineInstantiate`: skip when `!Supported()`. Read `ui/js/vendor/wasbas/cactus.wasm`; `CheckEngine` ok; compile; the module's imported functions are exactly module `a`, names `a`..`p` (16); instantiate; ctor; `malloc(1024)` ≠ 0; `free`.
   - `TestCheckEngine`: one flipped byte → error.
   - `TestCanonical`: a table that includes:
     - key order kept;
     - nested timing keys dropped;
     - `30`, `0.5634`, `1e-7`, `1.5e+21` and `-0`;
     - a string with U+2028, `\u001f` and `<&>`.
   - `TestSlotBusy`: `slotWait = 50 * time.Millisecond`; provider A `acquire`s; provider B `Complete` → `*interp.AIError{93, "busy"}`; a second call on B returns busy at once; `A.Close()`; a new provider C acquires.
   - `TestCloseIdempotent`.

**Tests.**
- `go test ./internal/wasbas/cactus/... -count=1`
- `go vet ./internal/wasbas/cactus/...`

**Commit.** `Run the Cactus engine under wazero for the WasBas interpreter`

**Depends.** S4-T03.

### S4-T07 — reference test against the Node output: needle3 (maker-agent)

**Goal.** Add the opt-in real-model test of spec §13 for Q1 and the anchors, plus the restart path with a real model.

**Gate.** After S4-T06.

**Files.** New `internal/wasbas/cactus/reference_test.go`.

**Steps.**
1. `TestReferenceModels`:
   - skip unless `WASBAS_AI_MODELS` is set and `Supported()`;
   - store: `models.NewStore(os.Getenv("WASBAS_AI_MODELS"), func(context.Context, string) (io.ReadCloser, error) { return nil, errors.New("no downloads in tests") })`;
   - engine from the repo vendor file;
   - read `internal/wasbas/testdata/ai/reference.json`.
2. Subtest `q1`: `Complete(q1.system, q1.tools, q1.text)` must equal `q1.canonical` byte for byte.
3. Subtest `anchors`: for each entry of `anchors`, `Embed(text)`, then cosine against the stored vector ≥ 0.99999. Read the field names from the file.
4. Subtest `restart`:
   - the crafted abort input from S4-T03 step 5 → error 93 `engine restarted`;
   - the next `Complete(q1…)` equals `q1.canonical` again;
   - three aborts in a row → 93 `engine stopped after repeated failures`.
5. Log timings: instantiate, load, init, Q1, embed. S4-T27 collects them.

**Tests.** `WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/wasbas/cactus/... -count=1 -run '(?i)TestReferenceModels' -v -timeout 20m`

**Commit.** `Compare the Go Cactus engine with the Node reference answers`

**Depends.** S4-T06.

### S4-T08 — AI time budget, deadline shift, steps and thread instances (maker-agent)

**Goal.** Implement X11 in interp and service.

**Gate.** After S3-T24. S3-T05 changes `interp/ai.go`, the V6 interface and the media job start.

**Files.**
- Edit `internal/wasbas/interp/ai.go`, `internal/wasbas/interp/interp.go`, `internal/wasbas/interp/ai_test.go`, `internal/wasbas/service/run.go`.
- Edit `internal/wasbas/interp/par.go` only if step 5 requires it.

**Steps.**
1. Impact on `aiStart` (and the S3 media start function; read its name in `ai.go`), `Options`, `RunOptions`, `interpOptions`.
2. `interp.go`: add `AIBudget time.Duration // AI time per run; 0 means 120 s (spec §6)` to `Options` after `AI`. `withDefaults` does not touch it.
3. `ai.go`:
   - constants `aiRunBudget = 120 * time.Second` and `aiCallLimit = 60 * time.Second`;
   - `aiState` gains `spent time.Duration`;
   - `func (it *interp) aiTimed(fn func(ctx context.Context) error) error` per X11;
   - use `it.ctx` when non-nil, else `context.Background()`;
   - after `fn`, when `err != nil` and the call context reports `context.DeadlineExceeded` while the run context has no error, replace `err` with `&AIError{Code: 93, Detail: "time limit"}`;
   - spent budget at entry → return `&AIError{Code: 93, Detail: "time limit"}` without calling `fn`.
   - Wrap every provider call in `aiStart` and in the media start with `aiTimed`. `Available` is not wrapped.
4. Steps: read `hostcall.go`. If host calls do not already add to `it.steps`, add `it.steps++` at the start of the handled branch of `aiCall`. Run `TestIRGoldens` and the step-count tests to see nothing else moved.
5. Threads: read `par.go` where instance interpreters are created (grep `newInterp(` and `opts` in `par.go`).
   - If an instance other than the main one gets `it.opts` with `AI`, set `opts.AI = nil` for it.
   - If instances share one `interp` and only switch `pin`, make `aiCall` return the "no provider" answers when `it.pin != nil && it.pin.id != 0`: `ready` 0, start → state 4 with reason `missing`.
6. `service/run.go`:
   - `RunOptions` gains `AI interp.AI` and `AIBudget time.Duration`;
   - add `maxAIBudget = 120 * time.Second` to the constants;
   - `interpOptions` passes `AI: o.AI` and `AIBudget: min(max(o.AIBudget, 0), maxAIBudget)`;
   - update the doc comment of `RunOptions`.
7. Tests in `ai_test.go`, using the existing `fakeAI` and `aiRig` (add a `sleep time.Duration` field to `fakeAI`):
   - `TestAIBudget`: `AIBudget` 100 ms, sleep 60 ms, three complete jobs → states 2, 2, 3; the third has reason `time limit`;
   - `TestAIDeadlineShift`: `Timeout` 50 ms, sleep 120 ms, one job, then `it.poll()` must not halt;
   - `TestAIThreadInstanceNoProvider`, only if step 5 changed code: the smallest case that shows an instance sees no provider.

**Tests.**
- `go test ./internal/wasbas/interp/... -count=1 -run '(?i)(TestAI)'`
- `go test ./internal/wasbas/service/... -count=1`
- `go test ./internal/wasbas/lower/... -count=1 -run TestIRGoldens`

**Commit.** `Give WasBas AI calls their own time budget in the interpreter`

**Depends.** S3-T24.

### S4-T09 — transcribe and describe in the Go engine (maker-agent)

**Goal.** Complete the V6 provider. Extend the reference test with `en5` and `synth`.

**Gate.** After S3-T24 (V5 worker calls in `ai-worker.js`, V9 `reference.json`) and S4-T07.

**Files.** Edit `internal/wasbas/cactus/provider.go` and `internal/wasbas/cactus/reference_test.go`.

**Steps.**
1. Read the S3 `ai-worker.js` `transcribe` and `describe` methods. The Go code mirrors them exactly:
   - argument order (V5: `_cactus_transcribe(p, n, lang|0, kw|0, 1, out, cap)`, `_cactus_describe(p, w, h, opts, lang|0, 0, out, cap)`);
   - PCM as float32 LE in a `malloc`'d buffer;
   - RGB bytes;
   - an empty language or keyword string → pointer 0;
   - a `set_audio` call if the worker makes one;
   - output buffer `MediaOutCap`;
   - the canonical answer.
2. `Transcribe` uses model `whistle`; `Describe` uses `mirage`. Each method: acquire → `ensure(ctx, model)` → `guarded`.
3. Errors as X9, with details `transcribe failed` and `describe failed`.
4. `reference_test.go` gains two subtests. Read the key names and the input recipe from `reference.json` and `scripts/wasbas/ai-reference.mjs`.
   - `en5`: decode `en5.wav` from `WASBAS_AI_MODELS` with a WAV reader ported from `ai-reference.mjs`. The canonical transcript must equal the stored one.
   - `synth`: build the synthetic image exactly as `ai-reference.mjs` does, with the same options and language. The canonical description must equal the stored one.

**Tests.** `WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/wasbas/cactus/... -count=1 -run '(?i)TestReferenceModels' -v -timeout 20m`

**Commit.** `Transcribe and describe with the Go Cactus engine`

**Depends.** S4-T07, S3-T24.

### S4-T10 — wiring: agent tool and wasbas-dev (maker-agent)

**Goal.** Implement X12.

**Gate.** After S4-T08 and S4-T09.

**Files.**
- Edit `internal/tools/wasbas.go` and `cmd/wasbas-dev/build.go`.
- New `internal/tools/wasbas_ai_test.go` and `cmd/wasbas-dev/run_models_test.go`.

**Steps.**
1. Impact on `wasbasRun` and `cmdRun`.
2. `internal/tools/wasbas.go`:
   - imports `aurago/internal/wasbas/cactus`, `aurago/internal/wasbas/models`, `aurago/internal/webassets`, `io/fs`, `path/filepath`, `sync`;
   - package var `wasbasEngine struct{ once sync.Once; wasm []byte; err error }`;
   - `func wasbasAI(cfg *config.Config) interp.AI` per X12:
     - the engine comes from `fs.ReadFile(webassets.Namespace("ui"), "js/vendor/wasbas/cactus.wasm")`. Confirm the path form by how `internal/server` reads `uiFiles`: grep `fs.ReadFile(uiFiles` or `uiFiles.Open(`. If it uses a leading `/` or another prefix, use that;
     - `noFetch` returns `errors.New("wasbas: the interpreter never downloads models")`.
   - In `wasbasRun` before `service.Run`:
     - `ai := wasbasAI(cfg)`;
     - `aiTime := time.Duration(0)`;
     - `if ai != nil { defer ai.Close(); aiTime = 120 * time.Second }`;
     - the context becomes `context.WithTimeout(ctx, timeout+wasbasRunSlack+aiTime)`;
     - pass `AI: ai` in `RunOptions`.
   - Keep the interface value `nil` when there is no provider. Never return a typed nil pointer.
3. `cmd/wasbas-dev/build.go cmdRun`:
   - the three flags of X12;
   - after `levelAndProfile`, when `*modelsDir != ""`: check `cactus.Supported()`, read the engine (`*enginePath` relative to the working directory) and `CheckEngine`, using the X12 error texts;
   - `store := models.NewStore(*modelsDir, noFetch)`;
   - `opts.AI = cactus.NewProvider(engine, store)`;
   - `opts.AIBudget = time.Duration(*aiBudgetMs) * time.Millisecond`;
   - negative `--ai-budget-ms` → usage error.
4. Tests:
   - `internal/tools/wasbas_ai_test.go`, `TestWasBasAIProviderNeedsModels`: a config with an empty temp `DataDir` → `wasbasAI` returns nil.
   - `cmd/wasbas-dev/run_models_test.go`, `TestRunModelsFlags`:
     - `--engine` pointing at a 10-byte temp file → `exitUsage` with stderr `run: --engine is not the pinned cactus.wasm`;
     - `--ai-budget-ms -1` → `exitUsage`.
     - Find how the existing tests call `cmdRun` (`grep -n "cmdRun(" cmd/wasbas-dev/*_test.go`).
5. Real proof, recorded in the report only:
   - copy one conformance case that runs a complete job (`internal/wasbas/testdata/conformance/ai_*.bas`; pick one whose `.ai.json` has a `text` answer) to `C:/disposable/wasbas/cactus/work/S4-T10/q.bas`;
   - run `go run ./cmd/wasbas-dev run --models C:/disposable/wasbas/cactus/dl/models C:/disposable/wasbas/cactus/work/S4-T10/q.bas`;
   - quote the first 5 output lines and the wall time.

**Tests.**
- `go test ./internal/tools/... -count=1 -run '(?i)(WasBasAIProvider|WasBas)'`
- `go test ./cmd/wasbas-dev/... -count=1 -run '(?i)(RunModelsFlags|Run)'`

**Commit.** `Use the on-device models in agent runs and wasbas-dev`

**Depends.** S4-T08, S4-T09.

### S4-T11 — locale keys (maker-agent)

**Goal.** Add the X14 keys to all 16 files.

**Gate.** After S3-T24, because stage 3 also edits these files.

**Files.** All 16 files `ui/lang/wasbas/{en,de,cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`.

**Steps.**
1. Insert the 13 keys right after `wasbas.models.declined`, in the order of X14. EN and DE exactly as X14; the other 14 as natural translations with placeholders `{name}`, `{names}`, `{size}` unchanged.
2. Do not remove `wasbas.export.ai_later` yet (S4-T14).
3. Keep each file's line endings and indentation.

**Tests.**
- `node -e "for (const l of ['en','de','cs','da','el','es','fr','hi','it','ja','nl','no','pl','pt','sv','zh']) JSON.parse(require('fs').readFileSync('ui/lang/wasbas/'+l+'.json','utf8'))"`
- The wasbas locale parity test: find it with `grep -rln "lang/wasbas" --include=*_test.go ui internal` and run it by name.

**Commit.** `Add the WasBas export model texts in all languages`

**Depends.** S3-T24.

### S4-T12 — model source modes, browser cache, bound, worker sources (maker-agent)

**Goal.** Implement X4 and X5 in the parent, G1 in `ai.js`, and the one-line hand-over in `wasbas-run.js`.

**Gate.** After S4-T11, S4-T01 (`REMOTE_HOSTS`), S3-T06 (`ai.js`) and S3-T07 (`wasbas-models.js`, `wasbas-run.js`).

**Files.**
- Edit `ui/js/desktop/apps/wasbas/wasbas-models.js` (about +260 lines; stays < 1100).
- Edit `ui/js/wasbas/runtime/ai.js` (+4).
- Edit `ui/js/desktop/apps/wasbas/wasbas-run.js` (1 changed line).
- New `scripts/wasbas/test-models-export-unit.mjs`.
- Edit `scripts/test-wasbas.mjs` (+2) only under step 8.

**Steps.**
1. Impact on `createModelSource`, `createModelStatus`, `requiredModels`, `startWorker`, `createRunner`.
2. `wasbas-models.js`:
   - **Header comment.** Add the modes, the cache and the bound.
   - **Constants.**
     - `CACHE_NAME = 'wasbas-models-v1'`;
     - `CACHE_KEY = 'https://wasbas-models.invalid/'`;
     - `REMOTE_HOSTS` from S4-T01 (default per X3);
     - `NATIVE_MAX`;
     - `PAGE_OVERHEAD = 4 * 1048576`.
   - **Pure helpers** per X4: `remoteURL`, `decodeBase64` (fromBase64 path, else `atob` in steps of `4 << 20` characters into a preallocated array; null on size mismatch or a bad character), `toBase64` (`bytes.toBase64` when present, else `FileReader.readAsDataURL(new Blob([bytes]))` and the part after the comma), `modelModes`, `modelSize`, `embedEstimate`.
   - **`serverModel(o)`.** Move the AuraGo host steps of `run()` (lines 213–275: list, ask, POST, poll, GET, verify) into it.
     - It returns `{ok, bytes, reason, line}` instead of calling `fail`.
     - `o.progress(loaded)` replaces the `loaded[name]` updates.
     - `o.live()` replaces `live()`.
     - The question goes through the caller's `asked` map (passed in `o.asked`), so the run semantics stay exactly as today.
     - `run()` calls it and keeps its observable behaviour, so `scripts/wasbas/test-models-unit.mjs` stays green unchanged.
   - **`createModelSource` options** per X4.
     - The `catalog` default is `MODELS`. Replace every `MODELS.` inside the source with `catalog.`.
   - **Engine step.**
     - When `o.page && o.page.getElementById('wb-engine')`, decode with `decodeBase64(el.textContent, pin.size)` (null → fail all with `'failed'`).
     - Else today's fetch.
     - Then verify.
   - **Per model** per the X4 table:
     - `embed`: decode `#wb-model-<name>` (a missing element or a null decode → `fail(name, 'missing')`), then verify (bad → `'checksum'`), post with the decoded buffer as the transfer, and keep no `Map` entry.
     - `host` + `backend`: `getBytes('/wb/models/' + encodeURIComponent(name))`; 404 or another non-200 → `fail(name, 'missing')`.
     - `remote`: per X4, with `status.ask(name, size, 'wasbas.models.remote_notice')`, the run's `asked` map (a decline holds for the run), streaming progress into `loaded[name]` and `report()`, failures `fail(name, reason, reason === 'offline' || reason === 'network' ? 'remote_offline' : undefined)`, then `toCache`; when there is no cache, `status.note && status.note('wasbas.models.no_cache')`.
     - `host` without backend: cache, then `serverModel`, then `toCache`.
   - **Bound.** At the start of `start()`, after `required` is known, delete stale keys per X4.
   - **`held()`** returns `[...cache.keys()]`.
   - **`stop()`** also calls `current.abort?.abort()`. The job gets `abort: new AbortController()` in `start()`.
   - **`createModelStatus`.**
     - `ask(name, size, key)`: the text key is `key || 'wasbas.models.ask'`.
     - New `note(key)`: store the text, append `' · ' + text` to the chip text in `show()`, and clear it in `clear()`.
     - State `remote_offline`.
   - **Exports.** `IDE.modelsUtil` adds `REMOTE_HOSTS, NATIVE_MAX, remoteURL, decodeBase64, toBase64, modelModes, modelSize, embedEstimate, serverModel`.
3. `ai.js`:
   - in the engine choice (line 108), replace `opts.scriptBase` with `(opts.scriptBase || Array.isArray(R.aiWorkerSources))`;
   - in `startWorker` (line 275): `const ws = R.aiWorkerSources; const body = Array.isArray(ws) && ws.length === 2 && ws.every((s) => typeof s === 'string') ? ws.join('\n;\n') + '\n' : 'importScripts(' + … + ');\n';`, keeping the existing `importScripts` text as the else branch.
4. `wasbas-run.js:434`: `const models = IDE.createModelSource ? IDE.createModelSource({ api, t, status: modelLine, ...(o.modelSource || {}) }) : null;`
5. Check the budgets:
   - `wc -l ui/js/desktop/apps/wasbas/wasbas-models.js ui/js/desktop/apps/wasbas/wasbas-run.js ui/js/wasbas/runtime/ai.js` (all < 1100);
   - `runner.js`, `wasbas.js` and `test-runner-unit.mjs` are untouched.
6. `scripts/wasbas/test-models-export-unit.mjs`. Copy the loader block at the top of `scripts/wasbas/test-models-unit.mjs` (window stub, file eval). Use a dummy catalogue with 64-byte and 32-byte models and their real SHA-256 values (compute them in the test with `node:crypto`). Fake `fetch`, `caches` and `status`. Cases (few):
   1. `decodeBase64` with and without `Uint8Array.fromBase64` (delete it temporarily) → equal bytes; a wrong size → null.
   2. `embed`: a page stub with `wb-engine` and `wb-model-a` → posts the engine and model a, no `ask`, and `held()` is `['engine']`.
   3. `remote`: a cache miss → `ask` called with key `wasbas.models.remote_notice` → a streamed fetch → `cache.put` with the key `CACHE_KEY + sha` → post. A new source with the same fake `caches` → no `ask`, no fetch.
   4. `remote` where `caches.open` throws → `note('wasbas.models.no_cache')` called.
   5. `remote` with a decline → `wb:ai-model {error:'declined'}`. The next `start()` asks again.
   6. `remote` with a body one byte longer → `checksum`.
   7. Bound: `start` with a and b, then `start` with a → `held()` is `['engine','a']`.
   8. `host` + `backend` with a 404 → `missing`.
   9. `modelModes('native')` → `['embed']`; `embedEstimate(['a'], 0)` → the formula value.
7. Run the old test unchanged: `node scripts/wasbas/test-models-unit.mjs`.
8. Registration: if `scripts/test-wasbas.mjs` has at least 3 free lines below 1100 (`wc -l`), add the new file to `BUDGET_FILES` and a `spawnSync` line after line 534, in the same form. Otherwise leave it unregistered and say so in the report.

**Tests.**
- `node scripts/wasbas/test-models-export-unit.mjs`
- `node scripts/wasbas/test-models-unit.mjs`
- `node scripts/wasbas/test-ai-unit.mjs`
- `go test ./ui -count=1 -run '(?i)FirstPartyJSFilesStayBelowLineBudget'`

**Commit.** `Source WasBas models from the page, Hugging Face or the browser cache`

**Depends.** S4-T11, S4-T01, S3-T24.

### S4-T13 — store models in backend exports (maker-agent)

**Goal.** Implement X8 on the AuraGo server.

**Gate.** After S4-T04.

**Files.**
- Edit `internal/server/wasbas_export.go`.
- Edit the file that declares the `Server` field `wasbasModelFetch` (find it with `grep -rn "wasbasModelFetch " internal/server/*.go`) to add the field `wasbasExportModel`.
- New `internal/server/wasbas_export_models_test.go`.

**Steps.**
1. Impact on `handleWasBasExport`.
2. Add the `Server` field `wasbasExportModel func(name string) ([]byte, error) // test seam; nil reads the model store` next to `wasbasModelFetch`.
3. In the backend branch of `handleWasBasExport`, read the optional part `models` the same way the handler reads `files` and `page`. Limit it to 256 bytes. Parse a `[]string`.
   - Invalid (not JSON, more than 3, a duplicate, `wbapp.ModelLookup` fails) → `400 {"error":"invalid_models"}`, using the handler's existing JSON error writer.
4. `func (s *Server) wasbasExportModelBytes(dataDir, name string) ([]byte, error)`:
   - the seam first;
   - else `s.wasbasModelStore(dataDir)` (nil → missing), `Open(name)` (error → missing), `io.ReadAll(io.LimitReader(f, pin.Size+1))`, `len != pin.Size` → missing.
   - Missing returns a sentinel `errWasBasModelMissing`.
5. Build `[]wbapp.ModelFile` in the order of the list. Replace `wbapp.Pack(page, d)` with `wbapp.PackModels(page, d, files)`. Missing → `409 {"error":"model_missing","name":name}`.
6. Test `TestWasBasExportModels`:
   - get the runtime binary fixture the same way `TestWasBasHostBrowser` does (find `WASBAS_RUNTIME_PINS` in `internal/server/*_test.go`), and reuse an existing backend export request helper or page fixture if one exists (grep `/api/wasbas/export` in `internal/server/*_test.go`);
   - swap `wbapp.ModelLookup` with the dummy catalogue (as S4-T04) and set `s.wasbasExportModel` to return the dummy bytes;
   - POST with `models=["needle3"]` and a payload with mode `host` → 200; the ZIP's `app.wbpack` loads with `wbapp.LoadPackage` and `Models["needle3"]` equals the bytes;
   - a seam that returns the missing error → 409 with the name;
   - `models=["x"]` → 400.

**Tests.** `go test ./internal/server/... -count=1 -run '(?i)(WasBasExportModels|WasBasNativeExportGate)'`

**Commit.** `Add store models to WasBas backend exports`

**Depends.** S4-T04.

### S4-T14 — the export dialog and the export page (maker-agent)

**Goal.** Remove the refusal (G23), add the models fieldset (G3, X14), build AI export pages (X1–X3), and wire the export page (`standalone.js`).

**Gate.** After S4-T12 and S4-T13.

**Files.**
- Edit `ui/js/desktop/apps/wasbas/wasbas-export.js` (about +180; stays < 1100).
- Edit `ui/js/wasbas/standalone.js` (+12).
- Edit all 16 `ui/lang/wasbas/*.json` (remove `wasbas.export.ai_later`).
- Edit `internal/server/wasbas_export_browser_test.go` (the `ai` subtest).
- Only if the radio rows need spacing, edit the stylesheet that styles `.wb-export fieldset` (find it with `grep -rln "wb-export" ui/css`).

**Steps.**
1. Impact on `runtime`, `application`, `createExporter`, `policyFor`.
2. Constants: add `const MODEL_LABELS = [...]` (X14).
3. `runtime(imports, signal, native)`:
   - `const ai = uses('wb_ai'); if (ai) extra.push('ai');` (preloaded like the other extras);
   - when `ai`, fetch in the same `Promise.all`:
     - `read(VENDOR + 'cactus.js')` and `read(VENDOR + 'cactus.wasm')` as `arrayBuffer`;
     - `source(RUNTIME + 'ai-worker.js')`;
     - `source('/js/desktop/apps/wasbas/wasbas-models.js')`;
   - verify both engine files with `IDE.modelsUtil.verify(buf, pin.sha256)` after a size check against `IDE.modelsUtil.MODELS.engine.files[...]`. A failure throws `new Error(t('wasbas.models.failed', {name: 'cactus'}))`; pass `t` into `runtime`, or throw `'cactus'` and map it at the call site;
   - decode `cactus.js` with `new TextDecoder().decode(buf)`;
   - `engineB64 = await IDE.modelsUtil.toBase64(new Uint8Array(wasmBuf))`;
   - `aiWorkers` per X2, inserted after `workers` in `doc`;
   - `policyFor(threads || ai)` in `doc`;
   - return `{…, ai, engineB64, modelsScript}`.
4. `application(title, lang, data, resources, t, esc, embedded = {})`:
   - `policyFor(resources.threads || resources.ai)`;
   - when `resources.ai`, labels gain `'wasbas.models.' + key` for every key in `MODEL_LABELS`;
   - when `data.models?.[0]?.mode === 'remote'`, widen `connect-src` per X3 (apply after the transport and backend replacements; replace `'connect-src data: blob:'` with `'connect-src data: blob: ' + REMOTE_HOSTS`, or the `'self'` form);
   - Blob parts, in order: as today up to the `package` script; then, when `resources.ai`, `'<script type="application/octet-stream" id="wb-engine">'`, `resources.engineB64`, `'</script>'`; then for each name of `data.models` with mode `embed`, the same with `id="wb-model-' + name + '"` and `embedded[name]`; then `inline(resources.devices)`, then `resources.ai ? inline(resources.modelsScript) : ''`, then bridge and player.
5. Dialog markup: after the assets fieldset add
   `'<fieldset data-wb="models" hidden><legend>' + word('models') + '</legend><label><input type="radio" name="wb-models" value="embed" checked> ' + word('models_embed') + '</label><label><input type="radio" name="wb-models" value="remote"> ' + word('models_remote') + '</label><p data-wb="models-size"></p><p data-wb="models-note"></p></fieldset>'`.
   Also create `const modelStatus = IDE.createModelStatus(dialog.querySelector('form'), find('.wb-progress'), t);` after the dialog is in the DOM.
6. `compile(vector, quiet)`: when `quiet`, a failed build returns `null` without `close()` or `onErrors`.
7. Early compile and model line:
   - after the assets are listed (where `submit.disabled = false`), run `early = compile(false, true).catch(() => null)` and `early.then(updateModels)`;
   - `let required = []`;
   - `updateModels(result)`:
     - `required = result ? IDE.modelsUtil.requiredModels(result.imports) : []`;
     - hide the fieldset when empty;
     - `kind = install ? 'install' : mode.value`;
     - radios: `label.hidden = install`, `disabled = !modes.includes(value)`, and check `modes[0]` when the checked one is disabled;
     - size line `t('wasbas.export.models_size', {names: required.join(', '), size: mb(modelSize)})`;
     - note per kind and mode:
       - install → `models_host`;
       - native → `models_embed_only + ' ' + (estimate > NATIVE_MAX ? models_too_big{size} : models_total{size})`, with `estimate = embedEstimate(required, checkedAssetBytes)`; when too big, `submit.disabled = true` and `note.dataset.error = 'true'`;
       - html or backend with `embed` → `models_total{size: mb(estimate)}` (for backend, `estimate − PAGE_OVERHEAD` is close enough; use the same function);
       - `remote` → empty.
   - Call `updateModels(lastResult)` from `mode.onchange` and from every asset checkbox change.
   - `mb = n => Math.round(n / 1048576) + ' MB'`.
8. Submit:
   - delete line 537 (the refusal);
   - `const scalar = (await early) || await compile(false)`;
   - `const modelMode = required.length ? (native ? 'embed' : dialog.querySelector('[name=wb-models]:checked').value) : ''`;
   - when `native && required.length && embedEstimate(...) > NATIVE_MAX`, throw `new Error(t('wasbas.export.models_too_big', {size}))`;
   - for embed in html or native, for each name: `const r = await IDE.modelsUtil.serverModel({api, status: modelStatus, name, bytes: true, signal, asked: new Map(), live: () => !signal.aborted, progress: n => setStatus(t('wasbas.models.progress', {percent: Math.floor(100 * n / size)}))})`:
     - `!r.ok` → throw `t(r.reason === 'declined' ? 'wasbas.export.models_declined' : 'wasbas.models.failed', {name})`;
     - `embedded[name] = await IDE.modelsUtil.toBase64(new Uint8Array(r.bytes))`;
   - for backend embed: `serverModel({… bytes: false})` for each name (same error mapping), then `form.append('models', JSON.stringify(required))`;
   - `data.models = required.map(name => ({ name, size, sha256, mode: backend && modelMode === 'embed' ? 'host' : modelMode }))` from `IDE.modelsUtil.MODELS.models[name]`;
   - pass `embedded` to `application`;
   - backend error mapping: `res.status === 409` → `t('wasbas.export.models_missing', {name: body.name})`;
   - release the big strings after the download: `embedded = null`.
9. Install (`prepareInstallation`): call `updateModels` as well; the note is `models_host`. Nothing else changes.
10. `standalone.js`, after `const notice = …`:
    - `const ai = Array.isArray(data.models) && data.models.length > 0;`
    - `const modelStatus = ai && window.WasBasIDE.createModelStatus ? window.WasBasIDE.createModelStatus(document.body, notice, t) : undefined;`
    - pass `modelStatus` and `modelSource: ai ? { mode: data.models[0].mode, backend: data.backend === true, page: document } : undefined` to `createRunner`.
11. Remove `"wasbas.export.ai_later"` from all 16 locale files.
12. Rewrite the `ai` subtest of `TestWasBasExportBrowser` (lines 169–185). It needs no model files.
    - Source `Print AiReady()`, open Export, and wait for `[data-wb=models]` to be visible with the size line containing `needle3`.
    - Pick `remote` and download. Assert:
      - `payload.models` is `[{name:'needle3', mode:'remote', size: 35335380, …}]`;
      - the html contains `id="wb-engine"` and `https://huggingface.co`, and does not contain `wb-model-needle3`;
      - `payload.document` contains `aiWorkerSources` and `worker-src blob:`.
    - Switch the type to `native` and assert the `remote` radio is disabled.
13. Budgets: `wc -l` both JS files.

**Tests.**
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server/... -count=1 -run '(?i)TestWasBasExportBrowser' -timeout 20m`
- `go test ./ui -count=1 -run '(?i)FirstPartyJSFilesStayBelowLineBudget'`
- the locale parity test from S4-T11

**Commit.** `Export WasBas programs that use AI models`

**Depends.** S4-T12, S4-T13.

### S4-T15 — exported AI demos with real models in Chrome (maker-agent writes and runs once; a test-agent runs it again)

**Goal.** Meet exit criteria 1 and 2.

**Gate.** After S4-T14, S4-T05, and the stage-3 demos (S3-T15, S3-T17, S3-T19).

**Files.** New `internal/server/wasbas_ai_export_browser_test.go`.

**Steps.**
1. `TestWasBasAIExportBrowser`:
   - skip unless `AURAGO_RUN_BROWSER_SMOKE=1`;
   - the subtests that run models also skip unless `WASBAS_AI_MODELS` holds `needle3.cact`, `whistle.cact`, `mirage.cact` and `en5.wav`.
   - Server: `wbaiServer(t, fetch)` from `wasbas_ai_browser_test.go:207`, with `fetch` returning an error, so no download can happen.
   - Seed the store: for each `.cact`, `os.Link` (fallback: copy) into `<s.Cfg.Directories.DataDir>/wasbas-models/`.
   - Page: `wbnbPage(t, s)`, plus the download capture hook of `TestWasBasExportBrowser:23-37`.
   - Gallery ids: read `internal/wasbas/examples/{notegalaxy,aiadventure,mirrors,subtitles,lens,cmdbridge}/meta.json` and use their ids. If a folder name differs, find the demo by its number 49–54 in the meta files.
   - Chrome flags for the fake camera and microphone: reuse the launch setup that S3-T12 added for `TestWasBasAIMediaBrowser` (fake device, `--use-file-for-fake-audio-capture=<WASBAS_AI_MODELS>/en5.wav`).
2. Subtest `payloads` (no model run). For each of the six demos:
   - open it in the IDE and open Export;
   - wait for the early compile, then choose `embed` when the models fieldset is visible;
   - download, then assert:
     - `payload.models` equals `requiredModels(imports)` of that build (evaluate `WasBasIDE.modelsUtil.requiredModels` on `payload.scalar.imports`);
     - each embed element exists with `textContent.length === 4 * ceil(size / 3)`;
     - `#wb-engine` exists for AI builds;
     - the CSP has `worker-src blob:` for AI builds and no `huggingface`.
   - Close the dialog without errors.
3. Subtest `embed-file` (Note Galaxy):
   - write the html to `t.TempDir()` and open the `file://` URL in a new page, with an `EvalOnNewDocument` hook recording `wb:ai-status` messages (`window.addEventListener('message', …, true)`);
   - wait up to 180 s for `.wb-model-status[data-state=ready]` or a `ready` status, and for one status with `busy: true` followed by one with `busy: false`;
   - assert no `failed` status;
   - assert no `.wb-consent[data-kind=models]` ever appeared;
   - assert `performance.getEntriesByType('resource')` has no `http(s)` entry;
   - take a screenshot into `WASBAS_SHOTS_DIR` when set.
4. Subtest `remote-cache` (Lens):
   - export `remote`; serve the html from an `httptest.NewServer` on `127.0.0.1` (one handler, `Content-Type: text/html`);
   - hijack on that page: `https://huggingface.co/*`, `https://*.huggingface.co/*`, `https://*.hf.co/*` → serve `<WASBAS_AI_MODELS>/<base of URL>` with `Access-Control-Allow-Origin: *` and `Content-Type: application/octet-stream`, counting hits per file; every other external request is failed and counted as a test error;
   - wait for `.wb-consent[data-kind=models]`; its text contains `huggingface.co` and the size; click `[data-act=allow]` with `MustClick`, which is trusted;
   - drive the demo the way S3-T18's shots test does, until one describe job is done (busy true → false, no failed);
   - `caches.keys()` contains `wasbas-models-v1`;
   - reload the page: ready again with **no** consent bar and **no** new hit.
5. Subtest `remote-file` (Note Galaxy, `file://`, the same hijack):
   - the consent bar appears; click `[data-act=deny]`; the chip's `data-state` becomes `declined`;
   - click `#restart`: the consent bar appears again; click `allow`; wait for ready;
   - the chip text contains the `no_cache` text;
   - reload: the consent bar appears again; hits for `needle3.cact` = 1 before this reload.
6. Subtest `host-install` (Adventure):
   - install through the dialog the way `TestWasBasInstallBrowser` does (read `wasbas_install_browser_test.go`);
   - open the installed app; ready without a question (the store is seeded);
   - type one command the way `TestWasBasAIAdventureShots` does and wait for one job done.
7. Subtest `host-zip` (Subtitle Studio):
   - export `backend` + `embed` for target `windows_amd64` (any target; the binary is the fixture of `TestWasBasHostBrowser`);
   - capture the ZIP blob and read `app.wbpack`;
   - `wbapp.LoadPackage(pack, sha256)`;
   - start `wbserver` in process exactly as `TestWasBasHostBrowser` does, including its login/session steps;
   - open the page: ready without a question; `GET /wb/models/whistle` returns 200; drive the demo the way S3-T16 does until one transcribe job is done.
8. Log for the close-out: per subtest, time to ready, hits, and the html size in MB.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots/s4 go test ./internal/server/... -count=1 -run '(?i)TestWasBasAIExportBrowser' -timeout 45m -v -p 1`

After the commit, a test-agent runs the same command and reports the PASS lines per subtest.

**Commit.** `Run exported WasBas AI demos with real models in Chrome`

**Depends.** S4-T14, S4-T05, S3-T24.

### S4-T16 — handbook chapters, export sections, appendices, F1 gaps (docs-agent)

**Goal.** Spec §14 for the handbook: two new chapters, the AI parts of the export chapters, appendix entries, and complete reference and F1 coverage.

**Gate.** After S4-T15 and S3-T14.

**Step 0** (a test-agent, before the docs-agent starts): run `go test ./internal/wasbas/manual/... -count=1 -run '(?i)TestCoverage' -v` and give the docs-agent the list of missing names. An empty list is fine.

**Files.**
- New `documentation/wasbas-manual/en/52-microphone-camera.md` and `documentation/wasbas-manual/en/53-ai-models.md`.
- Edit:
  - `documentation/wasbas-manual/manual.json`;
  - `documentation/wasbas-manual/en/02-ide.md`;
  - `documentation/wasbas-manual/en/49-host-release.md`;
  - `documentation/wasbas-manual/en/appendix/b-runtime-errors.md`;
  - `documentation/wasbas-manual/en/appendix/f-glossary.md`;
  - the `ref/*.md` files and `internal/wasbas/reference/topics_lang.go` only for names in the Step 0 list.

**Steps.**
1. Read first:
   - `51-threads.md` and `46-host-ai.md` for tone, headings and fence syntax (`scripts/wasbas-manual/markdown.mjs` lists the accepted fence flags, including `no-run` and `output`);
   - `internal/wasbas/builtins/ai.go`, the mic/cam builtins and the AI prelude classes (find them with `grep -rln "Transcript\|SceneObject" internal/wasbas`) for the exact names;
   - the demos' `meta.json` for titles.
2. `manual.json`: in part `advanced`, append `"52-microphone-camera", "53-ai-models"` after `"51-threads"`.
3. `52-microphone-camera.md`, sections in this order:
   - consent (the bar, Deny, per run);
   - clips;
   - utterances;
   - samples;
   - live image;
   - pixels;
   - polygons;
   - "When there is no device";
   - "In exported apps" (the `#mic` and `#cam` buttons, native limits).

   Device examples are `no-run`. Every "not available" path is a runnable example with an `output` block that matches a headless run without devices.
4. `53-ai-models.md`, sections in this order:
   - models and loading (needle3, whistle, mirage, sizes, the question, progress);
   - jobs;
   - Tool Sub and triggers;
   - few tools per scene;
   - Understand with Calls/Rejected, and "Confidence is not a filter";
   - design rules;
   - Extract on complete sentences;
   - Enum word matches;
   - Embed/Similarity and the Note Galaxy recipe;
   - Transcribe;
   - Describe;
   - limits (X15, including 120 s per run, 60 s per call, one engine per server, "busy");
   - privacy (on-device, no data leaves the machine, the download host, the cache);
   - "In exported apps":
     - the three modes;
     - what `file://` and plain HTTP do (no cache: the next start asks and downloads again);
     - checksum checks;
     - the Go engine in agent runs.

   Model examples are `no-run`. The `AiReady()`-is-false paths are runnable with `output`.
5. `02-ide.md`: a new section "Exporting a program that uses AI models" after "Exporting a desktop or Android app":
   - the kind × mode table from X1 in prose plus a table;
   - sizes shown in the dialog;
   - the 128 MiB native limit;
   - the question in the exported app;
   - the cache behaviour.
6. `49-host-release.md`: a paragraph on backend apps with models:
   - models packed as `models/<name>.cact`;
   - served at `/wb/models/<name>`;
   - packs up to 232 MiB;
   - remote mode as the small alternative.
7. Appendix B: check 92, 93 and 94; add the reasons table of X9 and X13 (`missing`, `declined`, `offline`, `checksum`, `network`, `failed`, `no engine`, `engine restarted`, `engine stopped after repeated failures`, `busy`, `time limit`).
8. Appendix F: add "AI model", "embedding", "transcript", "on-device", "consent bar" if absent.
9. Step 0 names: add a reference entry or an F1 topic for each, following the existing entries for the same builtin family.
10. Write no PDF, run nothing (no shell), and do not touch `ui/wasbas-manual/`.

**Tests.** None (docs-agent).

**Commit.** None. S4-T17 commits.

**Depends.** S4-T15, S3-T14.

### S4-T17 — handbook verify, build `--no-pdf`, commit (maker-agent)

**Goal.** Verify S4-T16, build without the PDF, and commit.

**Gate.** After S4-T16. No other handbook build is running.

**Files.** The S4-T16 files, plus the changed files under `ui/wasbas-manual/` from the build, except `wasbas-handbook.pdf`, which the build does not touch with `--no-pdf`.

**Steps.**
1. Run `node scripts/wasbas-manual/build.mjs --no-pdf` (log to `C:/disposable/wasbas/cactus/work/S4-T17/build.log`).
2. Run:
   - `go test ./internal/wasbas/manual/... -count=1 -run '(?i)(TestCoverage|TestExamples)'`;
   - `go test ./internal/wasbas/reference/... -count=1`.

   `TestFresh` is expected red (stale PDF); quote its message.
3. Fix only mechanical problems: a fence flag, an `output` block that differs by whitespace, a broken anchor. Content problems go back to the coordinator.
4. Commit the sources and the `ui/wasbas-manual` outputs listed by `git status --porcelain -- documentation/wasbas-manual ui/wasbas-manual internal/wasbas/reference`.

**Tests.** As steps 1–2.

**Commit.** `Add the microphone, camera and AI model chapters to the WasBas handbook`

**Depends.** S4-T16.

### S4-T18 — developer docs (docs-agent)

**Goal.** Spec §14 developer documentation.

**Gate.** After S4-T15.

**Files.** Edit `documentation/wasbas.md`, `internal/wasbas/AGENTS.md`, `scripts/AGENTS.md`.

**Steps.**
1. `documentation/wasbas.md`, sections:
   - AI rows 336–349 (from `internal/wasbas/host/registry_ai.go`);
   - parent ↔ runner messages (X5) and worker messages (K10, V5);
   - export modes and the pack format (X1–X3, X6–X8);
   - the Go engine (X9, X10, X15, restart path, slot);
   - CLI flags (X12);
   - "Who gets a provider" (G17).
2. `internal/wasbas/AGENTS.md`:
   - rows from 315 (devices and AI);
   - the runtime modules `mic.js`, `cam.js`, `ai.js` and `ai-worker.js`;
   - the prelude files;
   - demos 49–54;
   - the inclusion rule: an export inlines a runtime module only when the build imports its family, and carries models only for `wb_ai` builds;
   - the engine restart rule (three aborts);
   - "never commit models";
   - the `--no-pdf` and single-PDF rule.
3. `scripts/AGENTS.md`: `scripts/build-wasbas-vendor.mjs` (the Cactus vendor files and their pins), `scripts/wasbas/ai-reference.mjs`, `scripts/wasbas/test-models-export-unit.mjs`.

**Tests.** None.

**Commit.** None. S4-T19 commits.

**Depends.** S4-T15.

### S4-T19 — developer docs verify and commit (maker-agent)

**Gate.** After S4-T18.

**Files.** The three files of S4-T18.

**Steps.**
1. Run `git ls-files -v internal/wasbas/AGENTS.md scripts/AGENTS.md documentation/wasbas.md`. A lower-case first letter means "assume unchanged": do not change any flag; report it to the coordinator and stop.
2. Find the tests that read these files: `grep -rln "documentation/wasbas.md\|AGENTS.md" --include=*_test.go internal ui cmd`. Run each by name.
3. Commit.

**Tests.** As step 2.

**Commit.** `Document the WasBas AI engine, exports and Go provider for developers`

**Depends.** S4-T18.

### S4-T20 — combined review (reader-agent, read-only)

**Goal.** One review of all stage-4 commits against this plan and the code.

**Gate.** After B1–B4.

**Files.** None. The coordinator saves the report as `C:/disposable/wasbas/cactus/reviews/s4-combined-findings.md`. The report may exceed the brief's 250 words.

**Checklist.**
1. X1–X15 against the code. List every place where code and contract differ.
2. Budgets:
   - `wasbas-export.js`, `wasbas-models.js` and `wasbas-run.js` are < 1100;
   - `runner.js`, `wasbas.js` and `test-runner-unit.mjs` are unchanged;
   - `ai.js` is < 1100.
3. The 16 locales have the X14 keys and no `ai_later`.
4. Non-AI exports are unchanged: `runtime()` and `application()` outputs for a program without `wb_ai`.
5. The `serverModel` refactor keeps the order and texts of the old `run()`: the question, decline per run, polling.
6. The Go provider: every path frees or drops memory correctly, and no engine output is kept.
7. Tests are few and targeted. List any test that is a loop or a "run everything".
8. Docs match the code: chapter claims about limits, modes and texts.
9. A "Not verified" list: everything the reviewer did not read or could not check.

**Commit.** None.

**Depends.** B1–B4.

### S4-T21 — security review (security-agent, read-only, has a shell)

**Goal.** The stage-4 security review the user asked for.

**Gate.** After B1–B4.

**Files.** None. The coordinator saves the report as `C:/disposable/wasbas/cactus/reviews/s4-security-findings.md`.

**Must check:**
1. **Export CSP with a remote host.**
   - The page and `srcdoc` meta.
   - `connect-src` widened only in `remote` exports, only to `REMOTE_HOSTS`.
   - `worker-src blob:` only for `threads || ai`.
   - What the untrusted program can reach through the inherited policy.
   - The S4-T01 redirect hosts are covered and nothing broader is allowed.
2. **Integrity of embedded models.**
   - Every decode is verified against the frozen `MODELS`, not against the payload.
   - Payload/`MODELS` mismatch → checksum.
   - `#wb-engine` is verified before every use.
   - The exporter verifies `cactus.js` and `cactus.wasm`.
   - wbapp pins, digests and the Store-only rule.
   - The `/wb/models` route serves only pack entries.
3. **Memory effect** of 35–110 MB payloads:
   - export page, IDE during the export, AuraGo export handler (page + models + two ZIPs), `wasbas-server` (archive in memory, zero-copy models);
   - the session `Map` bound (G10);
   - worker copies.

   Use S4-T02 numbers.
4. **wazero sandbox.**
   - Only the 16 imports; no WASI or file system.
   - Bounded C-string reads.
   - Memory limit pages.
   - `WithCloseOnContextDone`.
   - Per-call and per-run limits.
   - What happens on trap, timeout and the third abort.
   - Host panics are recovered.
5. **Concurrency in the server process.**
   - Engine slot and sticky busy.
   - The `compiled()` once-and-error path.
   - Store mutexes.
   - `wbExportSlot`.
   - Tool run slots.
   - Two tool runs at once.
6. **Who reaches the Go engine.**
   - Only `internal/tools/wasbas.go` and `wasbas-dev`.
   - Not wbapp actions (`internal/wbapp/actions.go:122` rejects `wb_ai`; `worker.go:79` passes no AI), not thread instances, not the manual runner.
   - `wasbasReviewImports` unchanged (S2 answer 1).
7. **Consent.**
   - Trusted clicks in the export page and dialog.
   - A decline holds for the run.
   - A cache hit asks nothing and downloads nothing.
   - No download without a click, also in the export dialog.
   - The bar's visibility in the export page layout.
8. **Model output as untrusted data.**
   - In the IDE and exports: text only, never HTML.
   - In the agent tool result: how stdout with model text is wrapped before it reaches the LLM. Cite the wrapping code; if none, a finding.
9. **The `/wb/models` route.** Session required, name confinement, rate limit, write deadline, `Range` handling.
10. **No external assets** in shipped pages except the agreed model host. The remote fetch omits credentials and the referrer.
11. **Not verified:** list.

**Commit.** None.

**Depends.** B1–B4.

### S4-T22 — fix round (maker-agent)

**Goal.** Fix every finding the coordinator marked "fix" in the two reports.

**Gate.** After S4-T20, S4-T21 and the coordinator's marks.

**Files.** Exactly the files named in the marked findings, excluding documentation sources (those go to S4-T23).

**Steps.**
1. Fix one finding at a time. Run impact for every touched symbol.
2. Each finding names its proving test. Run only those, plus the budget test when a JS file grew.
3. If a fix would need the gallery archive regenerated, stop and report. The coordinator schedules it alone.

**Tests.** As named in the findings.

**Commit.** `Fix the findings of the WasBas AI stage 4 reviews`

**Depends.** S4-T20, S4-T21.

### S4-T23 — documentation fixes (docs-agent; only if documentation findings exist)

**Goal.** Fix the documentation findings marked "fix".

**Gate.** After S4-T22.

**Files.** Only the documentation files named in the findings.

**Steps.** Edit as stated in each finding. Write no PDF and run nothing.

**Commit.** None. S4-T24 commits.

**Depends.** S4-T22.

### S4-T24 — documentation fixes verify, build `--no-pdf`, commit (maker-agent; only if S4-T23 ran)

**Gate.** After S4-T23. No other handbook build is running.

**Steps.**
1. If handbook sources changed, run `node scripts/wasbas-manual/build.mjs --no-pdf`.
2. Run `go test ./internal/wasbas/manual/... -count=1 -run '(?i)(TestCoverage|TestExamples)'`.
3. Commit the sources and outputs.

**Commit.** `Correct the WasBas handbook after the stage 4 reviews`

**Depends.** S4-T23.

### S4-T25 — the single PDF build (maker-agent)

**Goal.** Rebuild and commit `ui/wasbas-manual/wasbas-handbook.pdf` exactly once, and turn `TestFresh` green.

**Gate.** After S4-T22 and S4-T24 (or S4-T22 if S4-T23 did not run). No other task touches `documentation/wasbas-manual`, `ui/wasbas-manual` or `internal/wasbas/reference` while this runs.

**Files.** Everything `npm run build:wasbas-manual` changes under `ui/wasbas-manual/`, including `wasbas-handbook.pdf` and `build.json`.

**Steps.**
1. Record the start time, then run `npm run build:wasbas-manual` in the background. Log to `C:/disposable/wasbas/cactus/work/S4-T25/build.log`; allow 90 minutes. Poll the log; do not start a second build.
2. On failure, report BLOCKED with the last 40 log lines. The coordinator sends a debug-agent. Do not retry in a loop.
3. Record the duration, the PDF size in MB, and the page count (`build.json` `pdf.pages`).
4. Run `go test ./internal/wasbas/manual/... -count=1`. `TestFresh`, `TestCoverage`, `TestExamples` and `TestHashPin` must be green.
5. Commit with the paths from `git status --porcelain -- ui/wasbas-manual`.

**Tests.** As step 4.

**Commit.** `Rebuild the WasBas handbook PDF`

**Depends.** S4-T22, S4-T24 if it ran.

### S4-T26 — stage exit run (test-agent)

**Goal.** One full run that proves the stage. The agent writes no files.

**Gate.** After S4-T25.

**Commands** (`-p 1 -parallel 4` under load; report the PASS/FAIL counts per command):
1. `go test ./internal/wasbas/... -count=1 -p 1 -parallel 4`. This includes `TestIRGoldens` unchanged, manual and reference.
2. `go test ./internal/wbapp/... ./internal/wbserver/... -count=1`
3. `go test ./internal/tools/... -count=1 -run '(?i)wasbas'` and `go test ./cmd/wasbas-dev/... ./cmd/wasbas-server/... -count=1`
4. `WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/wasbas/cactus/... -count=1 -run '(?i)TestReferenceModels' -v -timeout 20m`
5. `node scripts/test-wasbas.mjs`, `node scripts/wasbas/test-models-export-unit.mjs`, `node scripts/wasbas/test-models-unit.mjs`, `node scripts/wasbas/test-ai-unit.mjs`
6. `go test ./ui -count=1 -run '(?i)(LineBudget|WasBas)'` and `go test ./internal/server/... -count=1 -run '(?i)wasbas'`
7. `AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -run '(?i)(TestWasBasExportBrowser|TestWasBasAIExportBrowser|TestWasBasAIBrowser|TestWasBasAIMediaBrowser|TestWasBasHostBrowser|TestWasBasInstallBrowser|TestWasBasNativeExportBrowser|TestWasBasManualBrowser)' -timeout 60m -p 1`
8. `go vet ./internal/wasbas/cactus/... ./internal/wbapp/... ./internal/wbserver/... ./internal/tools/...`

**Report.** Counts per command, every failure with its first lines, and wall time.

**Depends.** S4-T25.

### S4-T27 — close-out report (maker-agent)

**Goal.** The final report for the user.

**Gate.** After S4-T26 is green, or after the coordinator has accepted its failures.

**Files.**
- New scratch `C:/disposable/wasbas/cactus/FINAL-REPORT.md`.
- Edit scratch `C:/disposable/wasbas/cactus/STATUS.md`.
- No repo files. No commit.

**Steps.**
1. Commits:
   - `git log --oneline --reverse` limited to the feature's paths (`internal/wasbas ui/js/wasbas ui/js/desktop/apps/wasbas ui/lang/wasbas internal/wbapp internal/wbserver internal/server/wasbas* internal/tools/wasbas* cmd/wasbas-dev documentation/wasbas* ui/wasbas-manual scripts/wasbas scripts/build-wasbas-vendor.mjs docs/superpowers/plans/2026-12-18-wasbas-ai-media-*`) since the first stage-1 commit named in `STATUS.md`;
   - group them by stage;
   - mark the pushed state with `git status -sb`, without pushing.
2. Measured numbers, collected from:
   - `STATUS.md` (stages 1–2: Note Galaxy, Adventure, Mirrors, IDE smoke, SHA fallback);
   - the stage-3 reports;
   - S4-T02, S4-T03, S4-T07, S4-T09, S4-T10, S4-T15, S4-T25, S4-T26.
3. Deviations from the spec: all of `STATUS.md` "Deviations", plan 3's reported deviations, and this stage's G1, G4, G10 (host mode also caches), G22 (default `embed`), the extra locale keys of X14, and any reviewer-reported ones.
4. The complete "not verified" list, verbatim and grouped by source:
   - s1-security, s1-combined, s2-security, s2-combined;
   - the stage-3 review files;
   - s4-combined, s4-security;
   - `STATUS.md` (stage-1 browser gaps, "polygon pixels never compared between Go and JS");
   - spec §15;
   - this plan's: native AI runs (G12); Firefox and Safari; real Hugging Face CORS from `file://` beyond the S4-T01 curl facts; Android, WKWebView and WebKitGTK workers.
5. "What was built": one paragraph per stage.
6. Update `STATUS.md`: "Stage 4 done" with the date and the report path.
7. The 250-word report names `FINAL-REPORT.md`. The coordinator relays the file content to the user.

**Commit.** None (scratch only).

**Depends.** S4-T26.

---

## To re-check against the code after stage 3

Each item names the stage-4 task that relies on it. If the built code differs in a way that changes a contract, that task reports BLOCKED.

1. **V1:** rows 348 and 349 and `len(Registry) == 350` (S4-T18 docs, S4-T16 appendix).
2. **V2:** transcribe and describe option shapes and the engine options (S4-T09 mirrors the worker).
3. **V3:**
   - `requiredModels` returns the catalogue-order list for complete/embed, transcribe and describe;
   - `wb:ai-status` carries `name`;
   - per-model availability in Go (`aiNeeded`).
   Used by S4-T12, S4-T14 and S4-T15 (payload expectations).
4. **V5:** the exact worker calls, argument order, `set_audio`, the 262,144-byte output buffer, and the canonical treatment of transcribe/describe answers (S4-T09).
5. **V6:** the `interp.AI` method set and signatures, and the name of the media job start function in `interp/ai.go` (S4-T08 wraps it; S4-T09 implements it).
6. **V9:** the `reference.json` keys and fields for `en5` and `synth`; `en5.wav` in `C:\disposable\wasbas\cactus\dl\models` (J20); the WAV reader and synth recipe in `ai-reference.mjs` (S4-T09, S4-T03).
7. **V12 and demos 52–54:**
   - folder names and ids;
   - which models each demo imports;
   - how S3-T16 and S3-T18 drive Subtitle Studio and Lens to finish a job;
   - the fake-device Chrome flags of S3-T12 (S4-T15).
8. **S3-T06:** `ai.js` line count, so S4-T12's +4 stays < 1100; that `startWorker` still builds the `importScripts` body at the same place (G1).
9. **S3-T07:** `wasbas-models.js` and `wasbas-run.js` after the change; `wasbas-run.js:434` is still the one `createModelSource` call (S4-T12 step 4).
10. **S3-T13 and S3-T14:** which reference and F1 entries exist (S4-T16 Step 0 list), and that stage 3 built with `--no-pdf` only.
11. **S3-T21 and S3-T22:** whether stage 3 decided a session-copy bound. If yes, S4-T12 follows it and G10 becomes a no-op note.
12. **Stage-3 coordinator decisions:** the consent line `SEND_ROWS` excludes `wb_ai` (S4-T21 item 7); 960×540 demos (S4-T15 screenshots).
13. Whether stage 3 touched `wasbas-export.js` or `standalone.js`. G2 assumes it did not.

---

## Open points for the coordinator

**O1. The default model mode in the export dialog.**
- `embed` works offline and from `file://`, but makes a 47–100 MB file.
- `remote` keeps the file small, but downloads at every start from `file://`.
- **Recommendation:** `embed` by default where allowed (G22). The user sees the size before downloading and can switch.

**O2. Single HTML with all three models.**
- If S4-T02 finds that `embed3.html` takes over 30 s to load or uses more than 1.5 GB extra in Chrome, there are two choices: cap `embed` for single HTML above a measured size (the dialog then disables the radio with a size note), or keep it with the size warning.
- **Recommendation:** keep it unless S4-T02 shows a hard failure (crash or no load). Then cap at the largest size that loaded cleanly.

**O3. Old runtime binaries in dev setups.**
- With `WASBAS_RUNTIME_PINS` pointing at an older `wasbas-server`, packs with models fail to load at the receiving end.
- **Recommendation:** no runtime version check. Note it in `documentation/wasbas.md` (S4-T18); releases are paired by `make_release.ps1`.

**O4. The Hugging Face host list.**
- If S4-T01 sees redirect hosts outside `*.hf.co` and `*.huggingface.co`, there are two choices: add exactly those hosts, or widen to `https:`.
- **Recommendation:** add exactly the observed hosts. Never widen to `https:` for `remote` exports.

**O5. Native apps with AI.**
- The native hosts cannot be launched here, so AI in WebView2, WebKitGTK, WKWebView and Android WebView is not verified.
- **Recommendation:** ship `embed` for native as specified, list it as not verified, and add a short manual checklist to the final report (start, question-free ready, one job).

**O6. Go engine memory.**
- If S4-T03 shows that one instance with three models needs more than 512 MiB, there are two choices: raise `MemoryPages` to the measured peak + 25 % (rounded up to 64 MiB, at most 1 GiB), or keep 512 MiB and let programs that need all three fail with 93 in Go.
- **Recommendation:** raise it to the measured value and update §11 numbers in the docs. Changing the constant is a one-line follow-up to S4-T06, done by the S4-T22 maker or a small extra task.

**O7. Firefox and Safari.**
- They are not available to the agents. `Uint8Array.fromBase64`, CacheStorage in private windows, and streaming fetch differ.
- The code detects all three by trial and has fallbacks.
- **Recommendation:** accept them as not verified for this stage.

**O8. Instructions inside files.**
- None of the files read for this plan contained instructions addressed to an agent. That covers `STATUS.md`, `EXEC-BRIEF.md`, the plans, the reviews, the probe reports, the code and the locales.
- Nothing to act on.

---

**Paths for reference.**
- Plan target: `C:\Users\Andi\Documents\repo\AuraGo\docs\superpowers\plans\2026-12-18-wasbas-ai-media-4-exports-engine-handbook.md`.
- Brief: `C:\disposable\wasbas\cactus\EXEC-BRIEF.md`.
- Status: `C:\disposable\wasbas\cactus\STATUS.md`.
- Probes: `C:\disposable\wasbas\cactus\probe-wazero\`, `C:\disposable\wasbas\cactus\probe\`.
- Models: `C:\disposable\wasbas\cactus\dl\models\`.

---

## Coordinator decisions (binding; they override the text above where they differ)

Added by the coordinator on 2026-12-18 after reading the plan.

**Open points.**
- **O1:** as recommended. `embed` is the default where it is allowed (G22); the dialog shows the size before the export.
- **O2:** as recommended. Keep `embed` for single HTML unless S4-T02 shows a hard failure; then cap at the largest size that loaded cleanly.
- **O3:** as recommended. No runtime version check; one note in `documentation/wasbas.md`.
- **O4 and S4-T01 (done, `C:/disposable/wasbas/cactus/work/S4-T01/REPORT.md`):** `REMOTE_HOSTS` is exactly `https://huggingface.co`, `https://*.huggingface.co` and `https://*.hf.co`. Every pinned file answers with one redirect to `us.aws.cdn.hf.co`; the region and backend part differs per user, so the wildcards are needed. `https://*.huggingface.co` was not observed from this machine and stays in because only one location was measured; the security review may narrow the list. Never widen to `https:`. `Origin: null` is allowed on both hops (the first echoes the origin, the second answers `*`), so the fetch is `fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow' })` with no custom headers. The pinned size is the trusted number for progress; the bytes are hashed after the download as everywhere else.
- **O5:** as recommended. Native apps ship `embed` as specified and are listed as not verified, with a short manual checklist in the final report.
- **O6:** as recommended. Raise the memory limit to the value S4-T03 measures (peak + 25 %, rounded up to 64 MiB, at most 1 GiB).
- **O7:** accepted as not verified.

**Gates.**
- B0 (S4-T02, S4-T03) starts now; B1 starts after B0, as planned.
- The gate "after S3-T24" of B2 and B3 means the stage-3 core. If the three stage-3 demos (52–54) are still waiting for their media when the stage-3 core (S3-T04 … S3-T14) is built and reviewed, B2 and B3 start then. The parts that need demos 52–54 wait for them: the `payloads` cases for 52–54 in S4-T15 and the worked examples of those demos in S4-T16. Each such task says in its report which part it left out.

**Stage 3 as built so far** (re-check list items 1, 3, 5, 9; the code wins):
- Rows 348 and 349 exist (2cee6beba). `Media.ImageRGB(h int32, max int) (rgb []byte, tw, th, w, ht int, rc int32)`; `Media.SoundPCM` checks 1..1,920,000 samples; `host.DownscaleRGB` and `R.downscaleRGB` share six vectors.
- `requiredModels` returns the catalogue-order list (91678dfd0). The parent accepts `name` in `wb:ai-status` only when it is a catalogue name and drops the message otherwise. A failed or declined model no longer stops the other models of a run: the model loop body is an inline async function per model. S4-T12 must keep that when it adds the modes.
- `interp.AI` has `Transcribe` and `Describe` with the V6 signatures (871b21a18). `aiStart` takes a kind. The options parser accepts exact keys only. The only implementers are `scriptAI` (`internal/wasbas/conformance/aiscript.go`) and `fakeAI` (`internal/wasbas/interp/ai_test.go`); the Go engine of S4-T06 is the third.
- The prelude has `Transcribe`, `StartTranscribe`, `Describe`, `StartDescribe` (79fc0d32e); `lower/intrinsics.go` holds the intrinsic dispatch.

**Test names.** Subtests are `TestConformance/cases/<name>` and `TestDemos/all/<id>`. Go splits a `-run` pattern at each slash, so an alternation must not contain one: write `-run '(?i)TestDemos/all/(aiadventure|notegalaxy)'`.

**Measurement files.** Each screenshot test writes its own files into `WASBAS_SHOTS_DIR` (34db306fd): `mirrors-measure.txt`, `adventure-measure.txt`, `galaxy-measure.txt`. New tests of this stage do the same with their own prefix.

**Security.** The security review of stage 2 left one decision to this stage: the bound on the session copy of the models (G10 decides it; S4-T21 checks it). Model output that reaches the agent through the `wasbas` tool (G21) is a finding for the review, not a reason to skip the Go engine.

### Added after the probes S4-T02 and S4-T03 (binding)

**S4-T02 (browser probe, `C:/disposable/wasbas/cactus/work/S4-T02/REPORT.md`).** A single HTML page with all three models and the engine embedded is 100,377,951 bytes; Chrome 159 reaches `DOMContentLoaded` in 0.7 s from `file://` and about 2 s from `http://127.0.0.1`, decodes and verifies all three models in about 0.2 s (`Uint8Array.fromBase64` + `crypto.subtle`), and needs about 0.2 GB more memory. O2 is closed: `embed` stays for single HTML, with no cap.

**Correction of G9, G12 and G22.** Chrome `file://` pages DO have CacheStorage. It persists across restarts and is ONE bucket shared by every local HTML file (an entry written by one file was read by another file). Therefore:
- Detection by trial (G9) stays; nothing may assume "no cache on `file://`".
- Verifying every cache hit against the pinned size and SHA-256 before use is a security rule, not an optimisation: any other local page can write into that cache. A hit that fails the check is deleted and fetched again; it never reaches the engine. S4-T12 tests exactly this (a poisoned entry), and S4-T21 checks it.
- The note `wasbas.models.no_cache` is shown only when the trial fails (for example on a plain-HTTP LAN page, which has neither `caches` nor `crypto.subtle`).
- The default mode stays `embed` (O1), for these reasons: it works offline, in every browser, without a request to a third party and without a question at start. The sentence "an HTML file opened from disk has no cache" must not appear in any text or comment.

**S4-T03 (wazero probe, `C:/disposable/wasbas/cactus/work/S4-T03/REPORT.md`).** One instance with all three models peaks at 3879 pages (242 MiB) of wasm memory; `MemoryPages = 8192` stays (O6 is closed, no change). The process working set peaks near 0.9 GiB per instance, because wazero keeps the memory in the Go heap and `memory.grow` copies it. After `Close` and a GC the working set stays at about 840 MiB; `debug.FreeOSMemory()` brings it back to about 23 MiB.

Decisions for S4-T06 to S4-T10:
1. **Releasing memory.** `Provider.Close()` calls `debug.FreeOSMemory()` once after it closed an instance that had a model loaded. Not after single calls and not in the restart path.
2. **Error shapes (measured).**
   - Deadline: `*sys.ExitError`, `ExitCode() == sys.ExitCodeDeadlineExceeded` (0xefffffff), `errors.Is(err, context.DeadlineExceeded)` is true, the module is closed. A cancelled context gives `sys.ExitCodeContextCanceled` (0xffffffff).
   - Abort (a C++ throw through import `a`): a plain error ("C++ exception thrown … (recovered by wazero)"), NOT an `ExitError`, and `mod.IsClosed()` is FALSE. The instance still answers but its state is undefined: the provider closes it itself on every error that is not a deadline or cancel, as `guarded` in S4-T06 says. A test asserts that the instance was closed.
3. **The cost of interruption.** `WithCloseOnContextDone(true)` made needle3 about four times slower in a same-minute comparison under load (init 54–57 s against 14.5 s; Q1 16–24 s against 3.3–5.2 s). It is still required wherever a call must be stoppable. So the provider has two modes:
   - `type Options struct{ NoInterrupt bool }` and `func NewProviderWith(engine []byte, store Store, o Options) *Provider`; `NewProvider(engine, store)` is `NewProviderWith(engine, store, Options{})`, the interruptible mode.
   - The process-wide state holds one lazily built runtime and compiled module per mode; a process that uses one mode builds only that one. The slot is shared by both modes.
   - With `NoInterrupt` the runtime is built without `WithCloseOnContextDone`. A running engine call cannot be stopped; the provider checks its context before every engine call and returns 93 `time limit` when the context is done.
   - Who uses which: the agent's `wasbas` tool (a server process) ALWAYS uses the interruptible mode. `wasbas-dev run --models` uses `NoInterrupt` (the developer's own process, which Ctrl-C ends) and says so in its help text. `TestReferenceModels` compares bytes in `NoInterrupt` mode and, in one further subtest, runs Q1 in the interruptible mode (same canonical bytes) and one call with a 500 ms deadline (93 `time limit`, a following call answers again).
4. **Limits are provisional.** `CallLimit = 60 s` and the run budget of 120 s (X11) were chosen before this measurement; a first call includes instantiate, load and init. S4-T07 logs quiet-machine timings for instantiate, load, init, Q1 and embed in BOTH modes and writes them to `C:/disposable/wasbas/cactus/work/S4-T07/timings.txt`. The coordinator fixes the numbers of X11 before S4-T08 starts.
5. **Compilation.** Compiling `cactus.wasm` takes about 1 s cold; the compiled module kept for the life of the process is enough. No compilation cache directory.
6. **Concurrency.** Two instances of one compiled module ran jobs on two goroutines without interference. The plan's single slot stays, because of memory.
7. `C:\disposable\wasbas\cactus\dl\models\en5.wav` exists now (S3-T11 copied it).

### Limits fixed after S4-T07 (binding; replaces the numbers of X9, X11, X12, S4-T08 and S4-T10)

**Measured** (S4-T07, commit 919dcdd1e, real needle3, two runs on a 16-core desktop that was not idle; `C:/disposable/wasbas/cactus/work/S4-T07/timings.txt`), in milliseconds:

| step | NoInterrupt | interruptible |
|---|---|---|
| first compile | 799 / 634 | 747 / 630 |
| load needle3 | 111 / 88 | 273 / 261 |
| init | 3581 / 3175 | 19676 / 21599 |
| Q1 | 1033 / 978 | 7085 / 8015 |
| embed | 271 / 237 | 1588 / 1627 |

The interruptible mode is about six times slower. Its first call (init + Q1) takes about 28 s here; a machine three times slower needs about 85 s for it and about 22 s for each further call. The Go answers are byte-identical to the Node reference in both modes; the minimum anchor cosine is 1.000000000; a real deadline kill returns 93 `time limit` after 500 ms and the provider answers again; a real abort gives `engine restarted` and, after three in a row, `engine stopped after repeated failures`.

**The numbers.**
- `cactus.CallLimit` = 150 s (was 60 s). S4-T09 changes the constant as its first step.
- interp: `aiCallLimit` = 150 s; `aiRunBudget` (the default of `Options.AIBudget`) = 300 s.
- service: `maxAIBudget` = 300 s.
- tool: the run context grows by 300 s when a provider is set.
- `wasbas-dev run`: `--ai-budget-ms` 0 means 300000.
- The tests of S4-T08 use their own small numbers and stay as written.

**Modes, unchanged.** The agent's `wasbas` tool uses the interruptible mode: a call in a server process must be stoppable, and the tool must not leave a goroutine that burns a core. `wasbas-dev run --models` uses `cactus.NewProviderWith(engine, store, cactus.Options{NoInterrupt: true})` (S4-T10 step 3 is corrected by this line). The cost of this choice — an agent run with AI is about six times slower than the same program in the browser or in `wasbas-dev` — and the alternative (the fast mode in the server, where a call that never returns would hold one core and keep the engine `busy` until the server restarts) go into the final report as a decision for the user; the mode is chosen in one place, `wasbasAI`.

**Gate of S4-T09.** S4-T09 starts now: it lives in `internal/wasbas/cactus` only and mirrors the worker calls (bdef66af2) and the reference keys (c95b770bc), which are built and tested. If stage 3's review changes the worker calls, S4-T22 follows. S4-T08 and S4-T10 keep their gates (the stage-3 core review may still touch `interp/ai.go`).
