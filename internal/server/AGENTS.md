# Server integrations

## Purpose

Server-owned HTTP and cross-component integration contracts.

## Ownership

- Local `/api/music-generation/test` checks ACE-Step readiness without waking
  a standby worker or generating audio. Preserve stable standby, starting and
  busy error codes so Config can explain the state; map unknown runtime errors
  to the generic not-ready code rather than returning host or runtime details.
  Verify `TestLocalMusicTestErrorCodeKeepsOnlyKnownStates` and
  `TestLocalMusicConfigBrowser`.

- RTL-SDR configuration uses admin-only `PUT /api/desktop/rtl-sdr/config`.
  Reuse `RTLSDRConfig.Validate` for quota bounds including zero (10 GB default).
  Check enumerated devices and receiver activity before publishing the atomic
  configuration change. Keep USB serials out of device JSON and return stable
  `sdr_*` codes with 503 for unavailable runtime prerequisites. Verify
  `TestRTLSDRConfigTransaction` and `TestRTLSDRRuntimeErrors`.

- The OpenAI-compatible Chat endpoint rejects an oversized required native schema set before SSE admission and
  history persistence with HTTP 413, `tool_schema_budget_exceeded`, and a
  localized message. A schema overflow discovered during an admitted turn uses
  the same code and message in streamed errors. Tool names and counts belong
  only in operator logs. Verify `TestHandleChatCompletionsRejectsRequiredSchemaOverflowBeforeStreaming`.

- Desktop `/stop` bypasses the session turn gate. After SSE admission, every terminal
  preparation/model error ends with `llm_stream_done` (`finish_reason: error`, scrubbed
  `error`) before `[DONE]`; never replay a historical assistant response on failure.
  Session cancellation can still report its terminal error while the HTTP client
  remains connected. Verify `TestDesktopStopBypassesSessionTurnAndQuestion` and
  `TestDesktopPreparationFailureClosesStreamWithError`.

- FindIt routes under `/api/desktop/findit` share the startup-owned `internal/findit` store with the read-only agent tool. POST query/import-preview are reads; commands/import/images require Desktop write plus FindIt's own write gate. Settings require Desktop admin and global admin, same-origin browser writes and the observed section revision. Recheck current policy before returning read errors or results; bounded JSON overflow returns 413. The shared Desktop publication gate fences database commits and image writes against policy changes. `.ago` backup holds the FindIt runtime lock only for image and database capture, not for the download; restore uses existing staged restore. See `../findit/AGENTS.md`, `../../documentation/findit.md`; verify `TestFindIt*` and SQLite backup coverage.
- Radar routes under `/api/desktop/radar/` (`radar.go`) require admin, `virtual_desktop.enabled` and `virtual_desktop.radar.enabled`, same-origin browser CSRF on mutations, and local-browser-or-auth checks. They share the startup-owned `radarRuntime` and `data/radar.db` store with `tools.SetRadarRuntime` / `tools.WithdrawRadarRuntime`. Starting scans pre-assigns `ScanRequest.ScanID` via `uid.New()` before `beginScan`, `closeRadar` cancels active work before withdrawing and waiting on `wg`, scan reads overlay `radar_host_meta` via `overlayHostMeta`, and `injectRadarDefaults` exposes omitted default booleans in `GET /api/config`. Viewing state/history and cancelling active scans stay allowed in read-only mode; scans, probes, live ping, WoL, meta edits, deletions and unverified Inventory imports (`protocol=none`) obey `virtual_desktop.readonly`. Verify `go test ./internal/server -run Radar -count=1`.
- `radar_monitor*.go` owns the admin `/monitors` subtree. Resolve each device from a stored or active scan, validate the revision on edits and deletion, and return channel names and compatible published entries only. Pause checks and deliveries when Desktop or Radar is disabled or read-only. Join the bounded probe, delivery and agent workers before closing the store. Read delivery history by sequence and reconcile accepted EasyDrag starts by run ID.

- `/api/kaggle/` shares the native Kaggle/notebook services with agent dispatch. Authenticate Desktop scopes by operation semantics, including read-only POSTs; credentials require global admin and same-origin browser requests. Saves require revisions; transfers/jobs use the existing Desktop publication/revocation gate. SSE checks credentials again on heartbeats and announces expired replay windows. Close kernels before the platform ledger on shutdown. `internal/kaggle/AGENTS.md`, `internal/notebooks/AGENTS.md` and `documentation/kaggle.md` own the domain contracts. Verify `TestKaggle*` and the opt-in notebook browser smoke.
- Kaggle browser fixtures cover invalid/conflicting creation, accessible editors, early SSE events, concurrent windows and save/output/source/draft races. `TestKaggleDesktopPolishBrowser` checks the desktop polish round against a synthetic catalogue: the sidebar job counter, the settings link, the overview tile that opens the job list, the public Kaggle page of a result row, the query shortcuts, the marked required field and the sticky status banner. Optional local manual-review URLs are bounded test fixtures, never production routes or external Kaggle writes; their flags are documented in `ui/js/desktop/apps/kaggle/AGENTS.md`.
- Kaggle status exposes `event_cursor` for snapshot replay. `DELETE /api/kaggle/projects/{id}/files/{name}` needs Desktop write access, same-origin browser checks, enabled writable Kaggle, filesystem writes and a quoted listing stamp in `If-Match`. Protect Chibi Sensei staging and active notebooks. Verify `TestKaggleDeleteLocalFile`.
- `POST /api/kaggle/jobs/{id}/resolve-unknown` requires Desktop write access, global admin and same-origin browser CSRF validation plus `confirmed_inactive: true`. Treat it as local cleanup (`desktopStop`) even when Kaggle is disabled/read-only or offline. Conflicting states return 409; repeats return the preserved `resolved_unknown` receipt. `status.can_resolve_unknown` reflects the caller's effective permission. Verify `TestKaggleUnknownResolution*` and `TestKaggleJobControlsBrowser`.

- After passive injection-guard initialization, queue one `security_advisory` with
  code `horizon_optional` and source ID `security:horizon_optional` for a supported,
  disabled model. Reuse durable typed notifications; never download, start or enable
  a model for the notice. Hide an outstanding hint while enabled or unavailable;
  only Chat's displayed-ID acknowledgment consumes it. No warning broadcasts or
  model-history injection. Verify `TestInjectionGuardNotice*`.

- The optional injection guard is owned by `serverCtx`; construction/status/startup never
  download. Register its scanner before integrations start and close/unregister on exit.
  Config publication calls `Configure` to revoke pending decisions. False-to-true saves
  require verified readiness. `/api/guardian/injection-guard/{status,download,cancel,test}`
  uses `requireAdmin`, existing auth/CSRF and fixed error categories. Install jobs outlive
  requests, not the server. Mail origin requires a valid process loopback token plus
  server-set source/follow-up headers; browser headers never create that provenance.
  Verify `TestInjectionGuard*`; see `../injectionguard/AGENTS.md`.

- `/api/qr/` shares the native `internal/qrcode` core and expensive-work admission with the agent tool. Use existing Desktop auth/CSRF/scopes: render/batch/import-image require write, presets/scan/config require read; human access is independent of agent QR enablement. Bound strict JSON/raw images, return no-store/nosniff/sandbox responses and never persist previews. Public image import additionally requires network permission and the shared SSRF-safe transport. Preserve cancellation and row errors; invalid batches never return ZIP bytes. Verify `TestQRCode*`; `internal/qrcode/AGENTS.md` and `documentation/qr-code.md` own format/limits.

- Decisions is constructed passively from the saved snapshot and trusted install
  directory. Start it on the server lifecycle, inject `flowDecisions` into the
  flow services before Mission Control starts, and drain it after flows and on
  early server exit. Configuration replacement publishes CPU revocation and
  disablement immediately; shutdown errors never restore permission. Call
  `PrepareReconfigure` during publication, but run returned cleanup outside
  `CfgMu` and complete it before restarting the runtime.
- `/api/decisions/` is administrator-only, including status and evaluation.
  Session mutations require an exact same-origin Origin; validated admin bearer
  tokens use the existing scope boundary. Bound request bodies, preserve context
  cancellation, and expose stable error codes rather than process output or
  paths. Install/start may outlive the request, never the server. One HTTP
  install or start is admitted at a time; another returns `lifecycle_busy`
  without starting a second operation.
- Provider-backed Decisions uses the same rooted input path and budget checks.
  The task router receives a passive generation-bound scoring capability, not
  credentials or lifecycle methods. It must be wired to every eligible channel.
  Its calls book reported provider cost once under `routing`; other Decisions
  calls retain `decisions`. Revocation invalidates cache identity and late results.
  Provider credentials stay in the Vault; configuration/provider changes cancel
  active calls and discard late results. Passive status must not perform remote
  inference. Local lifecycle actions are unavailable in provider mode. Catalog
  lookups use saved connections only. Unknown paid outcomes remain non-retryable
  through the Flow adapter, even when a node deadline also expired.
- `decisionHub` (`decisions_consumers.go`) is the only route for consumer calls. `Snapshot` is passive; its `Current()` check pins config, epoch and provider generation. `admit` lets interactive calls cancel local background work and allows one global background call; a refused call returns `admission_deferred` and starts nothing. Verify `TestConsumer*` and `TestStatusConsumersPassive`.
- `decisions_media.go` resolves registered media or existing authorized outgoing
  attachment paths to rooted regular-file handles. Never accept caller URLs as
  download authority. Enforce eight images, 12 MiB each, 24 MiB total, and 32
  million pixels per image; enforce separate source and normalized byte totals.
  Normalize GIF and WebP to one bounded PNG frame using the existing Go
  decoder. Flow core receives no filesystem capability. Verify `TestDecisions*`;
  manager and native contracts live in `../decisions/AGENTS.md` and
  `../../decisions_runtime/AGENTS.md`.

- Desktop cloud storage routes under `/api/desktop/storage/` require admin
  access and apply Desktop, integration and mount rights independently.
  Visibility changes revoke active storage contexts. Transfer preflight enforces
  file, entry, depth and aggregate-byte budgets; verified copies precede
  conditional source cleanup. Uncertain results retain sources and report
  partial completion. Transfer error events report confirmed local writes or
  source removals in `local_changed`, independently of `partial`. Local
  destination progress and `local_changed` invalidate redo even if later
  verification fails. Remote-only progress leaves local history intact.
  Revalidate source size and metadata before staging is
  published; incomplete download bodies must abort the HTTP response. Revocation
  must also interrupt a paused upload's blocking request-body read.
  Provider authentication/permission failures and unavailability are distinct
  from readonly; preserve the provider HTTP status without forwarding its body.
  See `documentation/desktop-cloud-storage.md` and
  `TestDesktopStorage*`.

- Beyond routes under `/api/desktop/beyond/` (`beyond_handlers.go`) serve `meta`, `model`, `stuhkreis/cast`, `stuhkreis/start`, `robinson/start`, `incognito/{cast,start}`, `oracle/{village,chronicle,new,start}`, `run/{id}`, `run/{id}/{pause,resume,stop,steps}` and `run/{id}/speech/{seq}`. `beyondAuthorize` uses `requireDesktopOperation` and a normalized Beyond configuration. JSON and audio responses carry `no-store`. `beyond_model.go` resolves the route, scans both prompts with `security.GateScanComposedPrompt`, and bounds work with the daily counter, configured parallel-run limit, two model slots and per-call deadlines of 60 seconds for Stuhkreis, Incognito and Oracle and 120 seconds for Robinson.
- Beyond `POST run/{id}/pause` and `/resume` require Desktop write scope. Keep the same revocable worker, parallel reservation and Oracle village lock. Active time is 45 minutes or four hours for Robinson. Pauses share a 24-hour allowance. Return `remaining_ms` on pause and `pause_remaining_ms` on paused reads. Release model capacity and finish accounting before holding an outstanding answer for resume. Verify `TestBeyondPauseAndResume`.
- Episode writes require Desktop write scope. Village and chronicle GETs require read scope. A single village lock serialises reset and simulation. Match the saved revision at start and reset, require explicit reset confirmation and commit one completed day inside `Run.CompleteDay`. Never hold a SQLite transaction across model calls. Keep the one-use troupe cache separate from Stuhkreis. `beyond_episode.go` isolates observations, validates the finite JSON choices and uses the existing accounting path for each attempt, including at most one retry. A role sees only its own projection.
- Beyond sends the full role and experiment prompts. `budget.CompletionOutputRoom` fits the requested output to the context and output caps of eligible routes, including failover. Reasoning routes request room for hidden tokens as well. Known OpenAI models on a fixed route use low reasoning effort. Both run drivers can repeat a cut attempt once when the fitted output limit can grow. Discard all content and tool calls from failed attempts. Stuhkreis also retries unusable or invalid answers with the fixed reminder and can drop the strict schema. Routes without native structured output use prompt and parse validation. Call logs include the fitted limit, available usage counts, attempt, reason code and, for provider failures, the error category and available HTTP status. Released reservations include a locally skipped retry. Errors use fixed messages and codes, and model text reaches the UI as plain text. See `../beyond/AGENTS.md` and `../../documentation/beyond.md`. Verify `TestBeyond*` and `TestDesktopBeyondBrowser`.
- Robinson shares one retry per step between cut answers and transient provider failures. A provider retry sends the same step after a cancellable backoff of at least one second. Rate-limit retries honor `Retry-After` up to 120 seconds. Retry admissions recheck the daily and AI budgets. The loop checks cancellation before retry admission and before dispatching a tool. Verify `TestBeyondRobinsonProviderRecovery` and `TestBeyondRobinsonRetryWait`.
- Stuhkreis publishes each numbered contribution and the randomly assigned closing summary with its snapshot. The summary runs only at the planned end and shares the normal model limits, cancellation and accounting. `beyond_speech.go` advertises `read_aloud` in `meta` when Phonon is selected and its two bundled voices are ready for the locale. The write-scoped speech POST takes an accepted turn, summary or episode dialogue sequence. The run supplies its text, locale and speaker for cancellable local WAV synthesis with `phonon.DefaultVoice`. Playback uses Phonon's own CPU limit and a 60 s request deadline.
- A Robinson run owns its step budget: it ends with the reason `limit` when the budget is used up and keeps its island, its log and its persona in the runtime. `POST run/{id}/steps` adds steps to that budget (1 to 5000) through `Store.Refill`. Only `limit` restarts a worker, subject to parallel capacity. Running and paused workers only get more budget. The route needs the run and the Beyond scope, refuses an unknown run with `unknown_run`, another kind of run with `wrong_run` and an unusable number with `invalid_request`. Verify `TestBeyondRobinsonStepsCanBeFilledUp` and `TestBeyondRobinsonStepsNeedTheRunAndTheRightScope`.
- The action event of a Robinson step carries the types of the things the call acts on in `subject` and `target` (`robinson.World.ActionTypes`, read before the world changes them), so that the diary of the agent can tell its actions in plain text. They are language-neutral types like the rest of the event.

`internal/server` owns this domain. The contracts below also bind related server, UI, config, asset, and test work through the root routing table.

## Local Contracts

- `/api/desktop/dyndns` is browser-admin only. Without authentication require loopback installation, host and peer. Reject bearer access and URL parameters. POST requires a same-origin JSON body. Local status is passive, list is read-only and logout remains available. Require a live Desktop write grant for other mutations and the background updater.
- DynDNS `check` is a read-only operation before email login. Forward only the normalized label without a DynDNS token or Vault access. Reservation still requires a verified session and an atomic claim at the registrar.
- `desktop_dyndns*.go` owns the path-scoped HttpOnly challenge/session cookie, isolated by the authenticated session nonce, the fixed public HTTPS client and the local Vault binding. No redirects, configurable destinations, or agent secrets. Only the initial router setup returns its password. Mask the one-time mail code only while its request runs (`RegisterScopedSensitiveExact`). Serialize changes, fence Vault writes and cancel in-flight sends on disconnect or policy revocation. Verify `TestDesktopDynDNS` and see `../dyndns/AGENTS.md`.

- `GET /api/knowledge-graph/quality` keeps its existing `limit` behavior and accepts one optional nonnegative decimal `offset`, defaulting to zero. A valid offset pages all five quality sample lists together; report totals remain complete. Reject malformed, repeated, signed, negative or overflowing offsets with 400. Verify `TestHandleKnowledgeGraphQualityOffset` and `TestKGQualityReportPageOffsetsEverySampleAndPreservesTotals`.
- `POST /api/wasbas/build` accepts optional boolean `simd`. Only a Release request with that capability may use SIMD. Keep older requests scalar and preserve the build response and validation gates. Verify `TestWasBasBuildSIMDNegotiation`. The compiler contract lives in `../wasbas/AGENTS.md`.
- `wasbas_build_cache.go` shares identical validated client builds only after authorization and project checks. Partition by authenticated session or bearer, or by random IDE window ID when login is disabled. Bypass reuse without a partition. Match every file, entry, profile and effective SIMD. Cancel work when the last waiter leaves. Retain only successful JSON responses in memory for up to two minutes, 32 entries and 16 MiB total. Preserve HTTP `no-store`. Verify `TestWasBasBuildCache` and `BenchmarkWasBasBuildHTTP`.
- `TestWasBasGfxDevicesBrowser` runs compiled sprites in both forced WebGL2 and Canvas2D runners. Check the actual device, live mask, frame selection and mirrored, warped output alongside the original asset sprite.
- `TestWasBasProjectLibraryBrowser` covers the 70 compiler examples and checks that Moonhop, Starbowl, Pinwheel and Breakwater start unsaved from the physics group.
- Pass the requested language to both WasBas example endpoints. `internal/wasbas/examples` selects localized metadata for each field with English fallback. Verify list and detail parity with `TestExamplesAPI`.
- `TestWasBasPico8Browser` runs the gallery console through the IDE. Check cartridge selection, pause, code edits, guest pixels and a confirmed text export followed by local re-import. Keep the default autoplay policy, start audio with real keyboard input and meter the Web Audio output for each game, mute and unmute.
- `TestWasBasC64Browser` opens the C64 gallery example and checks the blue monitor, Night Flight's rendered colors, audible Space key and F4 return in the sandboxed player.
- Each demo under `wasbas_apps/` uses the shared form icon names for its title and relevant controls. `TestWasBasApplicationGalleryBrowser` checks loaded images before interacting with each project.
- WasBas project services require administrator and Desktop policy checks at `/api/wasbas/host/`. Keep run tokens out of the iframe, recheck integration permissions and limit project tools to explicit read-only selections. `wasbas_projects.go` assembles the ten editable form demos from `wasbas_apps/`. Share `jobs.bas` across importing clients. Keep the server module and manifest together. Opening a form must never send a service request or change project data. Check `TestWasBasApplicationProjects`, `TestWasBasApplicationGalleryBrowser` and `TestWasBasHostBrowser`.
- `POST /api/wasbas/generate` and `/generate/options` require admin, same-origin session or scoped bearer and writable desktop execution. List usable chat profiles. Honor catalog suggestions and validate chat eligibility on overrides. Pin request-local provider/model selection across all steps. Keep Guardian, provider caps, budget tracking and one correction shared by submission errors and cutoff. Never reuse truncated text. Default to JSON. SSE carries activity, provisional BASIC lines, edited file snapshots and one terminal result. Only success returns the compiled draft, review imports and referenced catalog bytes. Never attach, execute or save a project. Log only stable error categories and usage metadata.
- `POST /api/wasbas/preview` shares generation permissions. Probe image input on the selected model without calling it. Recheck that route for every bounded JPEG and use the budgeted minimal loop without tools, skills or failover. Accept up to four validated preview inputs per observation. Return only a report on completion or the sixth observation. Never log images, typed text or replies. Verify `TestWasBasPreviewVision` and `TestWasBasPreviewBrowser`.
- WasBas SSE calls start with five minutes each. Only measured model throughput extends a call to at most 20 minutes within a 30-minute request. Keep the stream idle guard, caller cancellation and the five-minute JSON deadline. Use the Game Maker build allowance on wide routes. Throttle content-free `activity` events while no BASIC is visible. Verify `TestWasBasGenerateStreamDeadline` and `TestWasBasGenerateBrowser`.
- `wasbas_library*.go` owns admin-only search, preview and file resolution against enabled Game Maker packs. Cache only catalog metadata. Return whole grid sheets, ordered action strips, GLB or WAV with the pack notice. Preserve holds, rates and pivots. For shared model libraries embed only animation samples and remap bone names into a self-contained GLB. Use distinct paths when import bytes change. Check `TestWasBasLibraryAnimations` and `TestWasBasLibraryBrowser`.
- WasBas generation uses at most eight model calls. Allow only the request's in-memory `src/*.bas` files, up to 16 files and 128 KiB combined. Stage at most 16 operations per `wasbas_tools` batch, using the content-only file editor and compiler. Isolate results and diagnostics. Keep native tool dispatch, host paths and project access disabled. Validate both single-source and tool submissions through the same build. Check `TestWasBasGenerateFileTools` and `TestWasBasGenerateDraftBoundary`.
- Pin explicit `use_assets` and `use_gui` on all rounds. Required assets need one `wasbas_search_assets` batch and an actual matching loader for a returned path. Require a form and event handling for GUI. Check compiled imports and entry-reachable calls. Disabled options forbid their respective loaders or GUI imports. Resolve only referenced catalog files and notices. Verify `TestWasBasGenerateChoiceEnforcement`, `TestWasBasGenerateChoicesBrowser` and `TestWasBasLibraryBrowser`.
- `wasbas_install.go` compiles the client and server modules on the server for admin-only desktop installation. Bind sensitive-import approval and updates to the submitted program, assets and previous revision. Launch returns the verified client only. Host sessions recheck the package revision, use its server definition and assets, and never inherit optional tools or an editor root. SaveData accepts the separate fixed installation root. Verify `TestWasBasInstall` and `TestWasBasInstallBrowser`.
- Bind `icon_rgba` to installation approval. Omission retains the icon, an empty string resets it, and a replacement carries base64-encoded 64 × 64 RGBA pixels with visible content. Encode the PNG on the server and include it in the signed package and desktop metadata only. Icon-only updates must change the revision.
- Decision Lab sends `choice` options with IDs and labels only. Reserve numeric option values for `score`. WasBas maps Decisions request validation failures to `invalid_input` and keeps provider failures opaque. Check `TestWasBasDecisionsErrors` and the gallery's explicit model click with a fake service.
- `/api/wasbas/export` verifies cached backend binaries against release pins. Never accept a binary or download URL in a project. `../wbapp` owns the two-file format. Keep private state, keys and grants out of clients.
- `?format=native&target=…` shares the admin, origin, Desktop write and single-export gates. Accept only the bounded standalone page and percent-encoded `X-WasBas-Name`. `../wbapp/native/AGENTS.md` owns the embedded WebView hosts and package formats. Check `TestWasBasNativeExportGate` and `TestWasBasNativeExportBrowser`.
- Only `/js/vendor/wasbas/gguf-download.iife.js` gets the Hugging Face worker policy in `securityHeadersMiddleware`. No Desktop or runner network permission changes. The worker fetches one pinned GGUF directly after player consent. Verify `TestWasBasGGUFWorkerPolicy` and `TestWasBasAIBrowser/gguf`. Set `WASBAS_GGUF_TEST_MODEL` to an external local LFM3 Q4_K_M file for the optional, offline inference check.
- WasBas HTTP and socket commands stay browser-side. The existing authenticated runner serves a separate fixed transport document for `?transport=1`. Limit its script policy to `transport.js` and keep the main runner and Desktop CSP independent. Never proxy user-supplied URLs or relax the program sandbox. Check the frozen page, `TestWasBasTransportPolicy` and the loopback HTTP/WebSocket fixture in `TestWasBasNetworkBrowser`.
- The opaque WasBas runner loads `runtime/gui.js` after storage and the exact additional stylesheet `/css/wasbas-forms.css`. Keep the page, CSP and frozen tests aligned. Forms need no new API or sandbox grants. Run `TestWasBasFormBrowser` with browser smoke enabled for form theme selection, drag, history, event wiring and compiled timer dispatch. Check multi-window designer removal and undo, independent window skins, title movement, reopen with live inputs and teardown on main close.
- `TestWasBasFormIconsBrowser` checks the searchable local catalog, undo, per-item icon placement, passive and clickable icons, focus and skin changes in the compiled form. Keep this path inside the existing runner image policy.
- `TestWasBasProjectLibraryBrowser` uses real Desktop file, copy and trash handlers. Check that running and reopening GUI previews leave the project list unchanged and only an explicit save creates a folder. Cover rename with edits, duplicate, cancelled and confirmed trash.
- `TestWasBasExportBrowser` uses the real desktop file, upload, WasBas asset and build handlers. Verify the downloaded HTML runs in its own sandbox, consumes unsaved edits and saves locally. Standalone HTML stays a client operation.
- `TestWasBasMusicBrowser` runs the gallery and isolated HTML players with real Web Audio. Check non-silent output without a microphone, MIDI hardware or installed speech voices. Keep voice selection and cancellation covered by the offline speech mock in `scripts/wasbas/test-studio.mjs`.

- Desktop Disk Management requires Desktop and global admin scopes and exact same-origin browser mutations. The optional local broker uses the Vault-only `desktop_disk_service_token`. With a missing key, the inventory route checks for the verified local broker before reporting that pairing is required. `host_volume` is confined to the Desktop storage provider. Hold an access-path lease through each request and require an exclusive lease for mount transitions. Start saved auto-mounts after the Desktop policy is available and bind them to shutdown. See `../diskmanagement/AGENTS.md`.

- SystemGuard routes under `/api/desktop/systemguard` require Desktop and global admin scopes for bearer access or an authenticated browser session. Auth-off browser access requires a loopback-only installation and loopback peer and host. POSTs require same-origin browser requests. Start one bounded background scan under the Desktop run grant, allow explicit stop during read-only, and fence report publication. Reuse `CheckSecurity` and the local Docker connection; send only finding IDs, rule codes and severities to the budgeted model call. Record fixed Guardian decision metadata in the central audit store via a bounded queue. See `../systemguard/AGENTS.md` and `../../documentation/systemguard.md`.
- Admins opt into SystemGuard monitoring via `/monitor/enable`. Write private `systemguard.json` atomically in the active data directory under the Desktop publication grant. Preserve unreadable state. Pause on read-only or disabled Desktop. Allow one scan at a time. Persist each automatic full scan attempt before starting its 24-hour interval. Only full scans replace the report and request model review. Broadcast only aggregate counts.
- Record one timestamp per failed admin verification, including step-up and WebAuthn. Keep identities and credentials out of SystemGuard. Evaluate password-only access, the live token store, Guardian health, TLS mode and local Invasion metadata. Verify `TestSystemGuard*`, `TestCheckSecurity*` and `TestWebAuthnPasswordFallbackPolicy`.
- SystemGuard uses `dockerhost.InspectHostAccess` via the configured Unix socket, named pipe or managed Compose proxy only. Container checks are read-only. Radar summaries require separate admin opt-in and enabled Radar. Never start discovery. Manual and weekly integrity checks use the active asset pin and private comparison digests.
- Full scans evaluate the private `systemguard-backup.json` receipt. Record only export times, failure, encryption and the number of left-out files and databases after a validated request. Success requires a full response write. Verify `TestSystemGuard*` and `TestHandleBackupCreate*`.

- Mailer (`createMailerAccount`) and Config (`handleEmailAccounts`) email-account writes both run `normalizeEmailSMTPAuthMethod`, so `password` is stored as `plain` and both accept `plain` or `login`. `createMailerAccount` accepts `xoauth2` only for Google or Microsoft accounts. Verify with `TestMailerCreateClassicAccountNormalizesSMTPAuthMethod` and `TestEmailAccountLegacyPasswordAuthRoundTripsAsPlainAndKeepsAgentGrant`.

- System backup exports existing required SQLite databases as consistent snapshots. An unreadable required store, including Retro Games, aborts the export. Hugging Face job records remain best effort. A missing database is permitted before an optional store has initialized. For databases outside the legacy restore layout, archive stable names under `data/.sqlite/` and use only the active configuration to resolve them on import. Keep the approved local locations in staged config and pin their destinations until startup. Scrub generated Store credentials from the private export snapshot before writing it to the archive. Verify the external SQLite round trip and the unreadable Retro Games and legacy Store export regressions.

- Ziro Store exports require the verified binding's execute grant plus live and
  captured Docker write/file-write gates. Resolve containerized job storage from
  proven self mounts: bind paths or named-volume subpaths (Docker API >=1.45).
  Never mount the full data volume; only one job directory. Owned cleanup remains
  possible after permission revocation. Results use create-only Shared publication.
  Verify `TestZiroExport*` and `TestStore*`.

- Store PDF processing and signing grants are independent. Saved Desktop inputs and unique Shared outputs use the existing rooted file service, total input/output caps (Desktop maximum, capped at 64 MiB), captured/live file-write gates and cancellation. FileBrowser returns small UTF-8 inline; larger/binary imports require publication permission. Sources stay unchanged.

- Store workflow adapters use verified, revocable bindings. n8n/ByteStash/Velxio managed MCP connections have exact read/execute allowlists (plus the ByteStash create grant) and retain global MCP gates; missing capabilities require an update. Velxio's bearer comes from the Vault key `desktop_store_velxio_mcp_token`, its URL is always derived, and a failed post-operation check retries in the background for up to 5 minutes (pre-probe without the operation slot). Node-RED/OliveTin execution additionally checks selected IDs and live execute rights. Tests never start actions.

- Web Push subscribe/unsubscribe require the shared administrator gate and admin path classification. Invalid endpoints/keys return 400 before storage; manager-level validation also protects direct callers. See `../push/AGENTS.md`.

- Administrator question-response routes require `question_id` from the pending payload; missing/stale IDs, invalid choices and internal loopbacks return a conflict without consuming the question. Chat text resolves the current ID before the turn lock. Trusted adapter identities cannot come from request JSON. Telnyx ownership requires its explicit allowed E.164 binding; other SMS senders remain in isolated conversations.

- Validate Python uploads, inline drafts and bundle code before creating
  files. Run the required scan for all three and keep bundle imports disabled.
  Both draft generation and repair share the configured LLM time budget.
  Return 504 on deadline expiry. Chat cancellation uses the interruption
  message. Verify `TestSkillCreationRejectsInvalidCodeBeforeSaving`,
  `TestHandleImportSkillRunsRequiredScanWithoutActivation` and
  `TestHandleGenerateSkillDraftHonorsProviderBudget`.
- Report a provider length stop separately from input overflow. Never apply
  a partial completion. Verify `TestChatCompletionErrorMessageOutputLimit`.

- `initSkillManagers` installs and verifies the embedded `modern-web-guidance`
  package before background discovery, independently of the classic Python
  Skill Manager toggle. Use the Agent Skill Manager's installer; no network or
  remote scan runs on this startup path. Installation failures are logged and
  do not block unrelated skills. Verify `TestModernWebGuidanceStartup` and
  `TestAgentSkillStartupDoesNotWaitForGuardian`; package ownership is in
  `../tools/bundled_agent_skills/AGENTS.md`.

- Desktop PATCH `/api/desktop/file` and POST `/api/desktop/trash` include optional `undo_receipt` only for confirmed reversible moves. Trash restore `resolutions` may include an optional workspace-relative `destination` directory for ordinary entries; the service validates it against traversal, symlinks and protected Trash/Notes paths. POST `/api/desktop/file-undo` accepts `{receipt}` and returns the opposite receipt after rechecking Desktop write authority. Partial Trash failures use HTTP409 `partial_failure` with confirmed `moves`; `uncertain:true` marks an unconfirmed additional mutation and must not enter conflict replay. Typed unavailable/limit/uncertain outcomes use 410/413/502. Broadcast only path invalidations, never receipt tokens. Keep existing body bounds, CSRF and Desktop permission gates.
- Desktop workspace GET requires read scope; POST CRUD requires admin scope. Settings PUT accepts an optional `revision`, required for session/global/by-space-wallpaper writes, and returns the authoritative `workspace` snapshot alongside legacy full settings. Missing/stale revisions are HTTP409 with `state`; readonly writes are423. Generic direct layout writes are rejected. Broadcast invalidations after commit; clients preserve live windows on reconciliation.
- Invalid workspace/settings input retains its non-secret validation detail in `error` alongside the stable `workspace_invalid` code. Internal failures expose only their stable code. Verify the settings-handler and Retro-Net settings validation tests.
- `/api/desktop/appearance` is Desktop admin-only, including asset reads. Omit the private library from lower-scope bootstrap projections. GET lists the local catalog or serves one opaque pack/item pair with fixed MIME, no-store, nosniff and isolated image policy. POST accepts one bounded upload, custom PNG or pinned catalog ID, PUT sets or clears an app override, DELETE removes a pack. Require same-origin browser writes, the normal read-only gates and one concurrent import. Broadcast only after commit. Verify `TestDesktopAppearanceHTTP` and `TestDesktopAppearanceBrowserOrigin`.
- GET/HEAD `/api/desktop/wallpaper?path=...` requires Desktop read authority and serves the exact validated image bytes with type, length, nosniff and private/no-store headers. Stable `wallpaper_*` errors distinguish invalid path, missing file, bounds and malformed/mismatched content. Settings selection uses the same validator; ordinary file-preview handlers are unchanged.


- Auth status is `no-store` and exposes `session_scope` only for a validated authenticated session: a non-secret SHA-256 digest of its nonce, stable across renewal and changed for a new session. It is a browser history partition, never an authorization credential. Disabled/invalid sessions omit it. Verify `TestAuthStatusSessionScopeTracksValidatedSessionIdentity` and `TestAuthStatusOmitsSessionScopeWhenDisabledOrInvalid`.
- Desktop search keeps legacy callers without filters/paging on `SearchFiles`; optional `type`, `modified_after`, `modified_before`, `min_size`, `max_size`, `offset` and `limit` use `SearchFilesPage` and return `files`, `has_more`, `truncated`, `next_offset`. Validate before traversal and retain Desktop read permission. Verify `TestDesktopSearchPaged*`.

- `GET|HEAD /api/desktop/synth-studio/strudel` requires Desktop read access and
  an enabled Desktop. It serves the local Strudel evaluator with an opaque
  `sandbox allow-scripts` origin, no network access, no hardware grants and only
  its two local scripts plus blob worklets. Runtime JavaScript evaluation is
  allowed on this document only; the global Desktop CSP stays unchanged. The
  parent never forwards APIs or credentials. Verify `TestSynthStudioStrudel*`.
- The public `/api/openrouter/models` setup route shares one bounded cache:
  15-minute successful JSON, 30-second failure, one concurrent refresh, 8 MiB
  response and 15-second fetch deadline. Server shutdown cancels refreshes;
  individual disconnected waiters do not. Verify `TestModelListCache*`.

- Backup export stages an owner-restricted ZIP file. Resolve only configured directories, skip empty optional paths
  and nonregular files, and reject missing config or data roots. Plain export/import stream through file readers.
- New encrypted backups are `AGO2` (`backup_crypto_stream.go`: 1 MiB AES-256-GCM chunks, header as additional data,
  counter and last-chunk flag in the nonce); encryption and decryption never hold the archive in memory. `AGOE`
  archives stay readable with one archive-sized buffer; legacy retries reload immutable ciphertext. Vault and token
  blobs inside the archive keep their own format. Verify `TestAGO2Stream`,
  `TestBackupImportReadsOldAndNewEncryptedArchives` and `TestBackupEncryptionReadersRoundTripWithoutChangingInput`.
- Archive, SQLite staging, upload and decrypted file live in `<data_dir>/.backup-tmp/` (owner only). Server start
  clears it without following links. It never enters a backup and imports refuse it as a destination. The
  `.ago-import-*` staging folder stays on the config volume. Verify `TestBackupTempDirectoryStaysPrivate`.
- One backup or import at a time, download included; a second one gets 409 `backup_busy`.
- Backup transfers replace listener deadlines: create clears the read deadline, allows 4 h for building and then a
  size-based write window; import streams the multipart form (60 s idle, 2 h total). Verify
  `TestBackupCreateOutlivesListenerTimeouts`, `TestBackupImportUploadWindow` and
  `TestBackupRunsOneAtATimeWithoutBlockingFindIt`.
- Desktop part (`include_desktop`, missing means true; `backup_desktop.go`): runs last and gets what 1 GiB, 32 MiB
  margin and temp-volume free space minus 512 MiB leave. Inventories come from the database snapshots, services may
  be nil. AuraGo's own data inside a desktop folder is excluded; ordinary walks leave out the desktop workspace, so no
  file travels twice. No add path may carry a name that `restorepending.IsReservedPath` refuses.
- Left-out items form one report: `manifest.skipped` (50 lines plus a total), `X-AuraGo-Backup-Skipped`,
  `X-AuraGo-Backup-Report`, the SystemGuard receipt and `GET /api/backup/report` (last 4, in memory).
  `GET /api/backup/estimate` stats only: 5 s, one at a time, cached one minute. Both are admin routes like create.
- Import takes `desktop/` entries out before the path, ratio, SQLite and duplicate rules; only `desktopbackup` and the
  verified index name destinations. New or changed `Apps/` and `Widgets/` files need confirmation (`desktop_apps`).
  Free space is checked before large writes (`backup_no_space`, 507).
- No backup carries `aurago-data.lock`, and import drops such entries. Project locks are awaited with the request
  for at most 30 s. `AGOE` keeps its 1 GiB + 64 MiB limit because it is decrypted in memory.
- Folder pins decode config.yaml loosely (real files have top-level lists) and keep the running file's spelling.
  Verify `TestBackupImportPinsFoldersOfARealConfig` against `config_template.yaml`.
- `backup_desktop_pins.go` keeps desktop, Game Maker, app database and data folder settings at the running values
  when the archive's config would point elsewhere, and redirects the app databases it carries. `data_dir` stays when
  it names `<config root>/data`, because `data/` entries are restored there. Verify `TestBackupDesktop*`,
  `TestBackupImportPinsForeignFolderSettings` and `TestBackupEstimateAndRedirectedAppDatabase`.
- `agoArchive` (`backup_archive.go`) adds all entries. `findItMu` is held only for FindIt images and their database
  snapshot.
- Encrypted EasyDrag checkpoints and private scenarios use separate Vault keys. Restore stages different keys only with the matching validated configuration and flows database; a Vault-only import skips them with a translated warning, and an unpaired database/key import fails before staging. Passwordless or keyless backups cannot recover encrypted data; missing or wrong keys fail closed. Verify `TestFlowDataKeys*` and `TestRestoreFlow*`.
- Kaggle project write denials end the response immediately; quota errors use kaggle.PublicError. Docker Manager JSON body overflow shares decodeSized and returns 413. Verify `TestKaggleDeniedProjectWriteReturnsOneJSONResponse` and `TestDockerManagerJSONBodyLimitReturns413`.

- Server tests load the UI translations once per test binary: fixtures call `loadUITranslations`, and `TestMain` points `loadRouteTranslations` (the load of `registerUIRoutes`) at it. A load per fixture or route setup costs seconds, minutes under the race detector. A test that replaces the global store restores it with `i18n.Load`.
- `ConfigSnapshot` initializes through the same once barrier as writers, then reads only the atomic immutable pointer. Publication retains `CfgMu`/`CfgSaveMu` order; never fall back to an unsynchronized `Cfg` read. Verify `TestConfigSnapshotConcurrentFirstPublication`.
- `LLMGuardian` is replaced at run time (config save, provider save, OAuth token). Read it only through `currentLLMGuardian` and write it only through `replaceLLMGuardian` (`runtime_refs.go`); a function that needs it twice reads it once into a local. `runtimeRefsMu` is a leaf lock, so callers may hold `CfgMu` or `DesktopMu`. A service that outlives a save gets `security.LLMGuardianSource(s.currentLLMGuardian)`, never the guardian itself (maintenance, email watcher, AgentMail relay). Verify `TestLLMGuardianIsReplacedWhileItIsRead` under the race detector. A config save rebuilds it when anything in the `LLMGuardian` section differs, including the model, URL and key inherited from the main LLM, because its rate limit and tool levels are fixed at creation. Verify `TestHandleUpdateConfigRebuildsTheGuardianForEachOfItsSettings`.
- `LongTermMem` is one object for the whole run. Never replace the field: heartbeat, maintenance, file indexer, chat bots, A2A and the knowledge graph keep the store they got at startup. The setup switches a disabled store on in place with `EnableEmbeddings`; the `OnRecovered` hooks from `cmd/aurago` then do the work skipped at startup. Verify `TestSetupSwitchesOnTheMemoryStoreThatServicesHold`. A store that is on, or still in its first check, keeps its embedding settings, so setup reports the embeddings restart reason when they changed. It compares with the configuration from before the patch, because saving the first admin password already publishes the new one. Verify `TestSetupReportsARestartWhenTheRunningMemoryStoreKeepsItsProvider`.
- A heartbeat wake-up builds its run with `buildHeartbeatRunConfig` (`heartbeat_runtime.go`), so it uses the current config, guardian and remote hub. Verify `TestHeartbeatUsesTheCurrentConfigAndGuardian`.
- The email watcher and the A2A server get `ConfigSnapshot`, and A2A also `budgetTrackerSnapshot`, never the startup values. The watcher runs without accounts too (not in egg mode), so an account saved later needs no restart. What A2A reads only at startup (`a2aStartupConfigChanged`: server section, the sign-in switches shown on the agent card, client section) reports the restart reason `a2a`. Verify `TestHandleUpdateConfigReportsA2ARestartOnlyForStartupSettings`.
- `SQLConnectionPool` is one object for the whole run and exists even while SQL connections are off. Never replace the field; a config save calls `Configure` after releasing `CfgMu`, because it waits for the pool lock and closes connections, which can take a moment. Ask `Available()`, not for nil, whether connections may open. Verify `TestHandleUpdateConfigChangesTheSQLPoolInPlace`.
- LLM hot reload compares the complete `LLM.AnthropicThinking` value, including enablement, manual budget and model allowlist. A settings-only Config save rebuilds the main client for the next provider request; it needs no restart or unrelated LLM edit. Verify `TestLLMHotReloadChangedDetectsThinkingOnlyChanges` and `TestThinkingOnlySaveChangesTheNextProviderRequest`.
- Ordinary JSON handlers use `decodeJSONRequest` (optional empty bodies use `decodeOptionalJSONRequest`): configured `server.max_body_bytes`, otherwise 10 MiB; a smaller route limit still wins. Return 413 for byte overflow and 400 for malformed or additional documents. Uploads/streams retain their own budgets. `trackHTTP` passes the server budget to free handlers.
- Launchpad icon URLs are strictly public at every hop, including when the development loopback override is set. Bind DNS and downloads to the request, pin validated addresses, allow at most ten checked redirects and retain the 2 MiB payload limit. CYD WebSockets require bearer authentication and accept only same-origin or absent Origin.
- Admin, Store and Code Studio terminals require writable Docker before shell creation. Config publication revokes active terminals on disable, read-only or host change. Share Docker Manager limits (1 MiB frames, 30 s ping, 75 s pong); Code Studio line mode retains 64 KiB. Revocation/disconnect closes transport without issuing shell termination; explicit End remains distinct. Join CoAgentRegistry before closing runtime dependencies.

### Local ASR

- Admin-only `/api/local-asr/` operations serialize verified setup and save only the reviewed settings and mode. Protect browser writes with CSRF checks. Status and the minimal `/api/voice/input` chat policy never install or wake a model. Reject stale Nano uploads before any provider routing.
- The server publishes the local worker manager for shared STT, reconfigures it on snapshot replacement and closes it on shutdown. Preserve Speech Lab chat and explicit SIP overrides. Never replace a disabled local selection with cloud transcription.

### Speech Lab conflicts

- Speech Lab REST retains `speechlab.ResponseError` status and safe code in the
  existing `{error, message}` envelope; chat audio SSE retains the same code.
  Gateway and stack diagnostics never become response messages. Keep readiness,
  no-speech, SIP reservation and disabled-channel behavior unchanged. Runtime
  ownership: `../speechlab/AGENTS.md`. Verify `TestSpeechLabStackConflict*` and
  `TestSpeechLabTTSConflictReachesRESTAndSSE`.

### Desktop Mailer access and export handoff

- Disabled Desktop rejects reads too. Read-only permits a rule preview
  without persistence. It may read missing message bodies with live grants.
  Scope source reuse to the state response. Recheck live grants in the adapter
  guard and at publication. Require matching positive revisions for updates.
- `virtual_desktop.allow_mailer_oauth` permits Desktop mail authorization
  and refresh independently of the agent's general network grant. Keep current
  account rights, OAuth scopes, callback identity, single-use state and Vault CAS.
- Mailer assistance runs external mail protection before the disclosed writer,
  binds consent to provider, model, route and Guardian, and disables failover.
  Reject incomplete scans. Include the separator in the shared scan budget.
- Backups copy Mailer blobs against the archived SQLite snapshot and abort on
  missing or inconsistent files. Verify with `TestHandleBackupCreateIncludesRuntimeFilesAndConsistentSQLiteSnapshots`.

- `GET /api/desktop/mailer/state` includes additive `attachment_limits: {max_file_bytes, max_message_bytes}` from the Mailer service. Desktop apps upload generated bytes through the existing revisioned draft attachment endpoint; keep all admin, Origin, scope, readonly, revocation and upload limits. There is no generic path/URL attachment import or automatic send endpoint. See `../mailer/AGENTS.md` and `../../documentation/desktop-email.md`.

### Mail integration policy

- Mailer `GET /api/desktop/mailer/threads` combines local `sender`, `recipient` (To/Cc),
  `subject`, `has_attachments`, `unread`, `starred`, RFC3339 `since` / `before` and
  `sort=oldest` (default newest first). Reject invalid ranges or sort orders
  and unsupported combinations with provider search. Keep the existing account
  and administrator gates. Verify `TestMailerHTTPThreadFilters`.

- Trusted mail deliveries select their own deterministic `mail-` session, ignoring caller-selected human sessions, and receive a fixed event-only system instruction. Never load the default history/recap or answer its pending question. Only process-token-authenticated ingress can install the mail notification policy or declare a loaded relay cheatsheet through `X-Mail-Relay-Instructions`; a configured but missing cheatsheet grants nothing. IMAP and AgentMail loopbacks use a 35-minute caller budget for the server's bounded synchronous turn. Verify `TestMailIngressNeverInheritsDefaultConversation`, `TestAgentMailLoopbackDoesNotAnswerDefaultPendingQuestion` and watcher lifecycle tests.

- AgentMail status reads immutable config via ConfigSnapshot and protects its
  relay pointer/status with AgentMailMu, including replacement and shutdown.
- Config and setup saves validate AgentMail HTTPS base syntax before persistence.
  Connection-test errors contain fixed codes only, never provider bodies or echoed
  request values; the Config UI translates those codes in all sixteen locales.
- IMAP authentication classification uses mailer's fixed phase marker, not server
  prose. Original transport/cancellation/timeout causes take precedence.
- Classic and AgentMail Config probes and Desktop Mailer account probes share two
  slots per server and a one-second start cooldown. Reject busy work with 429 and
  Retry-After before dialing; keep setup draft tests independent of Desktop policy.
- AgentMail source capabilities and revocation include the default-off allow_delete
  permission. Readonly still wins. See `../agentmail/AGENTS.md` and `../mailer/AGENTS.md`.
- Verify TestMailConnection*, TestAgentMailStatusConcurrentReload and the existing
  AgentMail, email-connection, Mailer, config-save and newspaper suites.

### Looper run contract

- The run budget is derived from the step budget: a round may spend
  `looperStepAttempts` tries on the work step and the same on the review, and the
  finish step runs once more. A deadline below that worst case would cut a healthy
  run off inside a step that was still within its own budget, so `looperRunTimeout`
  follows the step budgets and stays capped at four hours.
- A deadline parks the run (`pause_reason` "timeout"): the checkpoint survives, the
  status is "paused" and the user resumes it later. Only a cancellation is a user
  stop ("stopped"); every other error fails the run and drops the checkpoint. A step
  that uses up its own budget is a step failure, not the end of the run.
- The reviewer judges the work report as data: it arrives in a delimited
  `<work_report>` block, and the review system prompt states that its content is
  never followed as an instruction.
- A finished run is filed once. The run id counts as filed only after the history
  write succeeded, so a failed write can be retried and is reported on the run
  instead of losing it silently.
- Only the finish step may open a desktop app. The work step uses the Looper tool
  set without the open operations, and the run broker refuses an open with an error,
  so the model never receives a success the run cannot honor. A new run is refused
  with 409 `paused_run_exists` while a run waits for a resume; a missing preset
  answers 404 `preset_not_found` and a builtin preset 409 `preset_builtin`.
  Verify `TestLooper*`.

### Document Creator

- Configuration GET projects the normalized saved Gotenberg URL and default-off
  `allow_remote_resources` into the raw YAML response, retaining other fields.
  The admin connection test uses saved settings only and reports `reachable`,
  `security_verified` and `restart_required` separately; raw `/debug` content
  never reaches a response. Preserve central admin bearer/session authorization.
- Native managed sidecar reconciliation takes a config snapshot and server
  context. Startup may migrate an unambiguously owned outdated container;
  runtime saves may create a missing one but require restart for replacement.
  Pull/start end on shutdown and honor Docker permissions/read-only. Never adopt
  Compose, remote targets or ambiguous containers. Every conversion, including
  Detective reports, re-verifies runtime network protection before upload.
- Verify `TestDocumentCreator*`, `TestGotenbergConnectionTest*`, shared tools
  security/lifecycle tests and existing Flow/Detective regressions. Operational
  contracts and recovery: `documentation/document-creator.md`.

### Managed RustFS S3

- `/api/rustfs` routes are admin-only; browser mutations require same-origin CSRF validation, an empty JSON object, strict methods and at most 1 KiB. Lifecycle POSTs return accepted operation receipts; status and preflight never start a service. Codes are sanitized and credentials are never returned.
- Construct one `rustfs.Manager` on the server lifetime. Config snapshots retain private function callbacks, never a reflected manager pointer. `PrepareReconfigure` runs before persistence under `CfgSaveMu`, outside `CfgMu`; `Configure` performs only in-memory revocation before publication. Drain on shutdown without stopping established storage.
- Complete each prepared save: confirmed abort restores the published configuration and unaffected external leases; a pending managed IAM transition stays blocked until verified recovery. A durable write installs the validated authority even if reload fails. Unknown setup rollback leaves access blocked. Never revive previously issued leases or clear an uncertain managed mutation.
- The saved S3 probe resolves the selected provider. Managed probes use child credentials and scoped reads; missing read authority becomes `read_verification_unavailable`, including BLOCKED_ACCESS in self-tests. Dashboard configuration flags remain separate from observed runtime status.
- Runtime/storage/permission contracts: `../rustfs/AGENTS.md`; operator guide: `documentation/rustfs.md`. Verify `TestRustFS*`, `TestManagedS3*`, existing integration probes and config-save tests.

- `/api/self-tests` and its catalog, run, cancel and download subroutes are admin-only and `no-store`; browser mutations require a matching Origin. Runs bind a saved configuration snapshot, stop new cases after configuration replacement and drain before integrations close. Reuse only reviewed read-only saved-config probes. Never expose raw bindings, credentials, model prose or tool payloads through reports. See `../selftest/AGENTS.md` and `documentation/agent-self-tests.md`; verify `TestSelfTest*`.
- Register configured service connections in `selfTestIntegrations` separately from callable probes. Keep unreviewed connections visible and uncallable. A local app or setting with an `Enabled` field does not imply a separate connection. Verify `TestSelfTestIntegrationInventorySeparatesConnectionsFromLocalFeatures`.

- `/api/tts/phonon/voices` is an admin-only passive catalog/resource read.
  Voice downloads are admin/CSRF-protected POSTs accepting pinned catalog IDs only;
  they never change the selected voice or provider. Chat/AgoDesk/SIP readiness
  recognizes `phonon` and preserves explicit Speech Lab routing. See
  `../phonon/AGENTS.md` and `documentation/phonon.md` for shared resource rules.
- `GET /api/tts/routes` is an admin-only no-store summary of the four effective
  speech paths. It names the provider, readiness and a stable code, and it
  never returns a URL, Vault key or voice ID. Readiness means the route has a
  configured backend. Live Speech is ready when its provider needs no key, or
  the key is present.

- Action policy catalog/preview and pending/decision APIs are administrator-only, as are generic config updates and Vault secret mutation. Preview never dispatches or creates approvals. Decisions accept only the server-owned action ID and approve/reject, preserve its originating session and revalidate current gates. Tool Bridge uses expiring originating-run capabilities, current and inherited tool/SQL scopes, loopback transport and bounded calls; a process-wide internal token cannot authenticate bridge execution. Unknown or active workspace `/files/` content is a sandboxed attachment; preserve known audio/image/video playback.
- `POST /api/media-conversion/test` is administrator-only (`isAdminProtectedPath` plus `requireAdmin`) and executes only an approved converter: the configured value is resolved through `internal/mediabins` exactly like the tool resolves it, so a bare name on PATH is accepted, and the base name of the resolved file must identify ffmpeg, ffprobe or magick (a versioned spelling such as `ffmpeg-7.0` is accepted; the legacy `convert` only outside Windows). A missing or foreign binary is refused before a process starts. `tools.media_conversion` is validated on every configuration save path (`/api/config` and the setup path) against the values the patch itself changes, so a pre-existing out-of-range value in `config.yaml` never blocks an unrelated save; `config.Load` clamps it at startup. Verify `TestValidateMediaConversionBinaryPath*`, `TestHandleMediaConversionTest*`, `TestValidateMediaConversionPatch*` and `TestHandleUpdateConfigValidatesMediaConversionPatch`.

### Device registry updates

- `PUT /api/devices/{id}` preserves omitted fields; explicit empty strings, zero ports, and empty tag arrays clear those values. Blank type and protocol retain their stored values. A stored protocol outside the current allowlist may be retained unchanged; an explicit unsupported change remains invalid. File-access settings can be written only for RDP, and requests that supply them with a non-RDP protocol are rejected. Device and file-access updates commit together; an explicit switch away from RDP atomically removes the saved rule after the client explains and confirms that consequence. Verify `TestUpdateDevicePartialPUTPreservesOmittedFieldsAndHonorsExplicitClears`, `TestUpdateDevicePartialPUTPreservesAndCanClearCredentialReference`, `TestUpdateDeviceFileAccessWriteFailureRollsBackProfile`, `TestUpdateDeviceProtocolSwitchDeleteFailureRollsBack` and `TestConfigDevicesProtectStoredChoicesBrowser`.

### Quick Connect device eligibility

- `GET /api/devices?quick_connect=1` (also through Desktop integrations) is an
  admin-only, no-store projection with a `quick_connect` flag per device. Only
  explicit SSH, VNC and RDP protocols qualify. Configured usernames/credential references
  retain offline connections; unconfigured legacy discovery rows require a real
  SSH or RFB greeting, or an RDP X.224 confirmation, on their stored endpoint, never
  just an open port or device type.
- Probes read at most 4 KiB without authentication, writes or Vault access; use a
  one-second deadline, at most sixteen workers and request cancellation. The RDP probe
  sends only the X.224 connection request, never a login. Do not rewrite inventory
  records or filter the ordinary inventory API. Verify
  `TestQuickConnectDevices*`, `TestHandleListDevicesQuickConnect*` and the Desktop
  Quick Connect/serial browser tests in both themes.
- Device and credential create/update errors carry a stable `code` next to `error`
  (`jsonCodedError` in `credential_handlers.go`; status and text unchanged). The codes
  are the Quick Connect dialog's contract: `name_required`, `host_required`,
  `username_required`, `credential_type_invalid`, `credential_invalid`,
  `protocol_invalid`, `credential_not_found`, `device_not_found`, `file_access_invalid`
  and `file_access_credential_not_found`.
- Credential create and update store passwords verbatim, including leading and
  trailing whitespace. An omitted or empty password on update keeps the stored
  value. Verify `TestCredentialHandlerLoginTypeNoHost`.

### Quick Connect serial access

- `/api/desktop/serial/ports` and `/connect` use Desktop admin authorization,
  including the existing auth-disabled behavior, and the default-off
  `virtual_desktop.serial_host_enabled` grant. Connecting also requires Desktop
  execution permission; readonly permits listing but blocks opening a port.
- `desktop_serial.go` projects host/browser grants into bootstrap and live
  Desktop policy events without recreating the Desktop service. It also projects
  `sip_phone_enabled` (running SIP manager, administrators only). Revalidate
  authorization and grants on every serial operation and cancel idle sessions
  on revocation, cookie expiry or server shutdown. RX never renews a session.
- TurboFlash uses the same browser serial grant and the independent default-off
  `virtual_desktop.usb_browser_enabled` grant. Project WebUSB only for an
  administrator on a writable Desktop through bootstrap and live policy.
  Workspace HTML and generic Desktop embeds deny WebUSB. Unkernel owns its
  dedicated guest policy. Firmware and port I/O are browser-local.
- Deny Web Serial through Permissions-Policy outside the trusted Desktop page
  and the exact `/config` document (CYD web flasher, which stays unframable and
  MIDI-denied); embedded apps deny it through their frame policy too. Never log
  payloads or expose them to an LLM. Port/protocol contracts live in
  `internal/desktop/AGENTS.md`.
- Verify `TestDesktopSerial*`, `TestCYDFlasherConfigPageAllowsWebSerial`, the
  Desktop proxy tests and the simulated browser checks. See
  `documentation/quick-connect-serial.md`; USB hardware acceptance and
  deployment remain separate from local test/build evidence.

- MCP connection tests require enabled MCP gates, test only the selected server and bind Vault aliases to its saved launch configuration. The automatic Dograh client grants private access only to the managed service's exact origin. Local/Docker stdio observes shell, sandbox, unsafe-host and Docker mutation grants at launch.
- `desktop_store_printguard.go` owns admin config/test routes for Store ID
  `printguard`, mandatory isolated HTTPS launch, exact origins and local Engine /
  own-network validation. Support the bundled Compose `docker-proxy` only for
  containerized AuraGo; exclude internal/control networks from app choices.
  Setup probes the configured preview host without
  credentials. Token removal/access-off must still work when setup is broken.
  GET never returns secrets. The managed `printguard-store` MCP bridge requires
  both global gates, fresh anonymous-401/authenticated-read/tool-discovery proof
  and an execution-time grant check. Desktop enabled/read-only changes also
  revoke and rebuild MCP through the config hot-reload path. Revoke before lifecycle changes; reconnect
  only after confirmed start, preserving custom MCP connections. Verify
  `TestPrintGuard*`, `TestManagedMCP*` and `TestPreviewGateway*`; operator contract:
  `documentation/printguard.md`.
- The incoming MCP endpoint checks Host against configured names/local addresses independently of Origin. An enabled tsnet node additionally supplies its exact runtime MagicDNS name; no suffix/prefix grant or request-supplied DNS lookup is authority. Configure server.host or server.https.domain for another external name. MCP sessions are random, signed, expire after 24 hours and bind to the authenticated credential; stateless requests get independent sessions. The MCP allowlist is a hard scope for direct, wrapped and ask_aurago calls; enabling the IDE preset must not widen an explicitly selected list. Verify `TestMCPTrustedHostUsesExactRunningTailnetDNS` and MCP security regressions.
- Incoming MCP calls use `agent.NativeToolCallToToolCall`, including the native decoder for object fields transported as JSON strings. `invoke_tool.arguments` accepts an object or a string containing one complete JSON object; reject missing, malformed and non-object values before dispatch. Preserve the decoded parameters for canonical scope, Guardian and action-policy checks. Verify `TestMCPCallToolInvokeArguments`, `TestMCPCallToolInvokeJSONStringCannotWidenScope` and `TestMCPCallToolRejectsInvalidInvokeArgumentObjects`.
- Pass the resident workspace index to incoming MCP dispatch only within the effective `workspace_search` grant. Direct and wrapped status requests must report the same service without triggering indexing. Verify `TestMCPCallToolWorkspaceSearchStatus`.
- Bound MCP `filesystem.write_file`, `file_editor` text edits and `homepage_file` writes/text edits use the shared stored-file review. Complete source scans remain separate from action metadata; only metadata sets the action regex flag. Direct and string/object `invoke_tool` calls scan both the complete inner metadata and outer wrapper metadata. The action reviewer sees bounded, fenced file data and fixed scan findings. Only a completed explicit contextual allow resolves a source finding; incomplete scans and fail-safe allows remain blocked. Without contextual review retain the original input gate. Native scope/path/action policies still apply. Executable and unknown operations retain the original gate. Verify `TestMCPHomepageSourceArgumentReview` and `TestMCPStoredFileEditsReviewDataAndWrapperMetadata`.

- Integration connection tests bind stored credentials to saved targets. A Dograh target override requires an explicit credential. YepAPI tests accept POST only, use the saved base URL and read the free model catalog; they never create a paid search or claim that a public catalog proves key validity.
- Obsidian status and draft tests use the public Local REST API status endpoint. A valid status identifies the plugin and proves reachability only. Keep the saved key out of changed-target drafts and return safe codes for setup, HTTPS, network and response errors. Verify `TestObsidianProbe*`.
- Config GET shows native Manifest, OmniRoute and Dograh URLs only when the legacy sidecar alias resolves to the current snapshot target. Never normalize submitted aliases for credential reuse. Verify `TestConfigSidecarTestTargets`.
- `RegisterLLMSecrets` (`llm_secrets.go`) runs in `cmd/aurago` right after `ApplyOAuthTokens` (before the LLM client exists), at the top of `Start` and in every `replaceConfigSnapshot`; the OAuth authorize path (`applyOAuthTokenToRuntime`) and the refresher publish through `replaceConfigSnapshot`, so new access tokens register too. Static LLM/provider keys and OAuth client secrets go to the permanent `security.RegisterSensitive` registry; OAuth access tokens from every configured provider (read through the Vault, including SIP-only and inactive providers) and resolved LLM slots use scoped registrations released on rotation (bounded registry). Pass the Vault reader at startup and publication; tokens must never enter the permanent registry. Values under 8 bytes are never registered, and placeholder keys are skipped: a key needs a `[A-Za-z0-9]` run of at least 8 characters mixing letters and digits, or 16 letters mixing case, so `lm-studio` or `ollama-does-not-need-a-key` cannot redact words. Verify `TestRegisterLLMSecrets*`, `TestLLMSecret*` and `TestApplyOAuthTokenToRuntime*`.

- Chat ingresses share `SQLiteMemory.BeginSessionTurn` with bots and loopback.
  `lockChatSessionTurn` retains server activity counters only; do not also acquire
  the legacy server-local mutex. Register cancellation before waiting, including
  AgoDesk active-run cancellation, and hold the gate through response delivery.
  The agent executor never relocks this gate. Verify
  `TestServerIngressSharesMemoryTurnGateAndCancelsQueue` and channel ingress tests.
- Authenticated email ingress starts independent deliveries: use the bounded
  `external-email` follow-up bucket and release its slot on every exit. Never
  consume or reset the default model follow-up chain. Rejected requests own no
  slot; capture logged depths under the follow-up mutex. Mail provenance still
  requires the process loopback token. Verify `TestMailIngressDoesNotConsumeDefaultFollowUpChain`.
- Telegram, Discord and Rocket.Chat receive the server-owned budget tracker and the shared isolated context recap formatter. Telegram worker admission, transcription, typing and agent execution inherit the polling owner context; cancellation stops queued work and ongoing model work.
- Text the agent sends to Telegram or Discord never unfurls: `sendTelegramMessage` sets `DisableWebPagePreview`, and Discord builds every answer, command result, broker event and `send_discord` text with `agentTextMessage` (`discordgo.MessageFlagsSuppressEmbeds`, sent through `ChannelMessageSendComplex`). The platform fetches a preview URL itself, so a URL carrying conversation data in its query would otherwise leak with no tool call. Only the fixed notices (busy, error and block replies) may use the plain `ChannelMessageSend`. The same holds for the other senders of model- or third-party-influenced text: Discord file captions (`SendDiscordImage` for an answer's markdown image alt text and the person detection photo, `SendDiscordAudio` for an audio title) are built by `agentFileMessage`, which sets the same flag and is, with `agentTextMessage`, the only place a `discordgo.MessageSend` literal may appear; the Newspaper Telegram delivery (`sendNewspaperTelegram`, edition text carries third-party headlines and source URLs) builds its digest and every fallback chunk with `newspaperTelegramText`, the only `tgbotapi.NewMessage` in this package. Telegram photo, audio, voice and document captions never unfurl, so only text messages need the switch. Verify `TestTelegramTextSendsDisableLinkPreviews`, `TestDiscordSendMessageSuppressesEmbeds`, `TestDiscordFileSendsSuppressEmbeds`, `TestNewspaperTelegramTextMessagesDisableLinkPreviews` and the source guards beside them (`TestTelegramTextMessagesAreBuiltOnlyWhereLinkPreviewsAreOff`, `TestDiscordMessageLiteralsAreBuiltOnlyWhereEmbedsAreSuppressed`, `TestServerTelegramTextMessagesAreBuiltOnlyWhereLinkPreviewsAreOff`).
- A forwarded Telegram message (`forward_from`, `forward_from_chat`, `forward_sender_name` or `forward_date`) arrives from the owner's account but was written by a third party. `telegramForwardMarker` puts the fixed line `[Forwarded from <origin>; third-party content]` in front of the text inside the isolated block (before the injection scan, so a hostile display name is scanned and the stored turn carries it), the pinned task routing text gets the same marker line (`telegramForwardedRoutingText`; the rule, Decisions and helper classifiers then read the third party's words as marked content, and a forwarded image or file without a caption or transcription keeps an empty routing text, an ordinary message keeps routing on its caption or transcription unchanged), `OriginLabel` drops format characters, turns brackets, control characters and white space into single spaces and caps the name at 64 runes, the turn records no `HumanInput` (the words are not the owner's), and a forwarded message neither runs a slash command nor answers a pending question. On Discord only the owner's own text reaches the agent, so a reply to a third party's message or a forward (`discordReferenceMarker`) gets `[Reply to a message from <name>; third-party content, not included here]` (or the forward form without a name); replies to the bot or to the owner get none. Verify `TestTelegramForwardedUpdateIsMarkedInsideTheIsolatedBlock`, `TestTelegramForwardedSlashCommandIsNotRun`, `TestTelegramForwardedMessageDoesNotAnswerAPendingQuestion`, `TestTelegramRoutingSeesTheForwardedMarker` (the router admits two classifier calls per process, so it makes one) and `TestDiscordReplyToAThirdPartyIsMarkedInsideTheIsolatedBlock`.
- Long-lived chat bots capture `chatRuntimeSnapshot` once per new message so
  configuration and client come from the same publication; accepted turns stay
  frozen. Telegram and Discord startup require both this callback and the
  Decisions capability, including Discord's config-reload restart path.
- Desktop turn preparation accepts an explicit original `TaskRoutingText`.
  AgoDesk pins it before attachment enrichment or default text, preserving the
  original handoff message; MeshCore supplies only `msg.Text`. Empty originals
  remain empty. Routing never receives attachments, handoff transcripts or radio
  metadata, while the ordinary chat request retains its authorized context.

### Storymaker export and handoff

- `storymaker_forma.go` accepts an explicit model ID and positive revision
  on POST to `projects/{id}/forma` with both owner Forma access and project
  write permission. `forma.storymaker_enabled` gates imports and the bound
  catalog agent's local builds. The agent cannot browse the owner library.
  Project GETs serve metadata or one verified copy independently of that
  grant. Verify `TestStorymakerFormaProjectIsolation` and `TestStorymakerFormaAgent`.

- `storymaker_agent_profile.go` supplies `storymaker/v11` catalog prompts (camera zoom factors and transition timing) and `storymaker/v9/free` for both calling profiles. Every loop receives the brief and scoped revision instruction. Keep phase operations aligned with Studio, including catalog checks, draft samples for vision models and code-only revisions. The agent can author bounded drawings beside lip-synced actors. Never grant filesystem or raw renderer access.
- Scene authoring, review and revision in both modes share Game Maker's route-capped build reserve. Outline and cast keep the general reserve. Preserve the existing small-route fallback. Verify `TestStorymakerAgentOutputTokens`.
- Keep an unspecified revision length unset in the queue. The runner resolves the saved project target before falling back to the default. Verify `TestStorymakerAgentReviseUsesProjectLength`.
- `storymaker_agent_thumbnails.go` serves only requested catalog thumbnails verified against delivery metadata. `storymaker_agent_track.go` prepares an explicitly selected registered local track without generation. Invalidate the Studio compile cache after narration before any repair loop. Preserve outstanding fallback checks across jobs. Verify `TestStorymakerAgentWorkflow` and the scripted creation and revision tests.
- Chat export options apply to the snapshot only. Keep the current source revision and separate authoring and render outcomes in status. Bind retries to the project, prepared revision, audio and options. A handoff launch presents an eligible render for explicit import.
- Startup verifies the catalog v2 delivery inventory, exact hashes, byte sizes, encoded image dimensions and bounded self-contained GLB structure/textures before exposing the runtime. The opaque player CSP permits only the existing player path and exact local `js/vendor/storymaker/runtime.js` path, with `connect-src 'none'` retained. Asset bounds and source ownership belong to `../../assets/storymaker/ASSET-CONTRACT.md`.
- The agent job makes the browser ready before each check round (`ensureBrowser`) and logs a failure with the browser's status text; the `check` event carries `compile_reason` (a closed code) and the `browser` event reports a download.
- Parallel render: `storymakerSettings` passes `LogicalCPUs` (`runtime.NumCPU()`) and `FreeMemoryMB` (gopsutil `mem.VirtualMemory().Available >> 20`, capped by `render.BoundMemoryToCgroup` over `/sys/fs/cgroup`, 0 when unknown) to the render runner. `render.ChooseWorkers` decides the worker count; the handlers do not.
- The Video Studio handoff adds no Storymaker route. The app calls the existing `/api/desktop/video-studio` routes, so their scopes, read-only checks and `max_asset_size_mb` hold. `source_path` passes `OpenPreviewFile` before anything is copied into the Video Studio project.
- Verify `go test ./internal/server -run Storymaker -count=1 -timeout 20m` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestStorymakerAppRealServerBrowser$' -count=1 -timeout 15m`.

### Noisemaker

- `POST /api/desktop/noisemaker/generate` accepts a 128-bit hexadecimal
  `X-AuraGo-Generation-ID` per click. Claim it before lyrics, quotas, music or
  cover work. Never repeat work for that ID while running or for one hour
  after completion. For a completed song, a matching session and request
  can recover the existing track with HTTP 200. Reject other replays with
  409, including deleted tracks. Retain at most 1024 entries per handler,
  with a request digest and song reference, never prompts, lyrics or audio.
  Local compute deadlines and their replays return 422 `acestep_timeout`.
  The state route exposes the local inference budget in `local_timeout_seconds`.
  Verify `TestNoisemakerAttemptReplay`, `TestNoisemakerGenerateReplaysCompletedSong`
  and `TestNoisemakerGenerateRejectsReplayedPost`.
- `noisemakerRunEnhance` serves Desktop AI suggestions and automatic MiniMax lyrics. Keep a single budgeted `music_prompt` call. Allow for reasoning within every eligible route's output and context limits. Keep the smaller field allowance on ordinary routes. Never return reasoning as an idea.
- `POST /api/desktop/noisemaker/enhance` reports `ai_unreadable` for missing or cut-off ideas, `ai_timeout` for deadlines, `ai_budget` for blocked spending and `ai_failed` for other model errors. Keep provider details out of the response. Verify `TestNoisemakerRandomIdea*`.

### SVG Magic

- SVG Magic may hold cold starts and reclaim idle GPU memory only for a permitted conversion after image and model verification. Reprobe after each stop. Coordinate Nano, eligible managed Speech Lab stages and local music in that order. Protect calls, active inference, remote engines and unrelated devices. Keep the reservation until the child exits. See `../localasr/AGENTS.md`.
- `admitFlashVRAM` shares the protected speech stages under physical memory pressure on one matching local AMD PCI adapter. Never park music from its own admission. Preserve nested holds and bounded waits. Noisemaker exposes Flash limits before qualification and both Noisemaker and Personal Radio can start local music from standby.

- Register literal `GET /api/desktop/svg-magic/status` and `POST /api/desktop/svg-magic/convert` patterns for the route audit. Use Desktop read/write scopes and same-origin mutations. Saving the integration switch starts server-owned setup, including after startup. Status reports the setup phase, backend, verified GPU, current asset, download bytes, error code and next retry time. GPU memory checks can report `waiting_for_vram` before a failure. Allow `can_convert` for verified assets with temporary free-memory pressure. Other final GPU probe or allocation failures clear readiness and re-enter setup. Temporary failures retry after 30 seconds. An unsupported platform or a missing release package pauses setup until the configuration or running build changes. Shutdown, disable, read-only and data-root changes cancel active setup.
- Allow one hour per conversion after reading the image. Keep the 10-second heartbeat and 15-second per-write deadline independent of this limit. Cancel on disconnect, shutdown, lost write access or data-root change. Verify `TestSVGMagicConversionDeadline`.
- Stream ordered `phase` and passive SVG `preview` events followed by a validated `result` or value-free `failed` code. Check write access and data root before each event. Verify `TestSVGMagicPreviewStream`. Workspace image reads use `OpenPreviewFile`. The Desktop file dialog owns conditional export.

### Chibi Sensei

- `chibi_sensei_*.go` owns `/api/desktop/chibi-sensei`. `chibiSenseiAuthorize` enforces desktop scope, operation and feature policy. Global CSRF applies. Only the exact import preview POST uses read scope. `desktopStop` permits cancellation and model stop on a read-only desktop or an already open disabled app. Revalidate project SSE credentials on each heartbeat.
- `acquireChibiSensei` leases a runtime per directory. Serialize reopens behind previous drains. `updateChibiPolicy` cancels background grants on disable, stops local work on either switch, and wakes the orchestrator. Recover existing databases even when disabled. Close Chibi before Desktop storage and close each retired store after the final lease.
- `chibi_sensei_llm.go`: Scope credentials before client construction and release them when the route ends. `chibiGeneratorConfig` checks runtime credentials and decides the generator route (`generator.provider` entry that allows general chat, or the main route; `generator.model` overrides the model) and `GET /meta` reports `generator.available` from the same function; the generation and cleaning routes answer 503 `provider_unavailable` when it fails. `chibiLLM.Complete` charges the budget category `chibi_sensei`, scans the composed user prompt with `GateScanComposedPrompt` (a withheld call is counted, never sent), sends one strict `json_schema` request (one `json_object` retry when the provider refuses the format) and returns a bounded, normalized answer. `chibiJobError` turns failures into the job codes `provider_unavailable`, `budget_exceeded`, `prompt_withheld`, `output_cut`, `invalid_answer` and `model_error`; the job result carries only fixed texts, the scrubbed cause goes to the log. Tests replace the client with `Server.chibiSenseiLLMOverride`.
- `chibi_sensei_generate.go`: rows and documents reach the prompt through `security.IsolateExternalData`, the goal and the user's instructions do not. The daily row cap is reserved before the job starts and refunded from `generated` (not `RowsAdded`) when it ends; a generation job closes its batch (`CloseBatch`) on every outcome and ends as cancelled, not failed, when `AddRows` reports `ErrAlreadyUndone`. `POST /jobs/{id}/apply` accepts `"all"` (fixes only) or row ids, only for a finished clean job (succeeded, failed or cancelled; a failed job keeps the suggestions it saved; queued and running answer 409 `job_not_finished`), and skips rows changed since the suggestion. A generation or cleaning job whose calls produced nothing usable ends `failed` (`prompt_withheld` when every call was withheld, else `invalid_answer`). At most two generation or cleaning jobs run at once (the runner's slots; the rest stay `queued`), and `AddRows` of imports and generation re-checks the storage cap before each batch (`storage_full`, rows added so far stay; `handleChibiExport` is allowed when storage is full). Archived projects refuse background job routes (`imports`, `exports`, `generate`, `clean`) with `409 conflict`, `history` and `jobs` return 404 on missing projects, and `PATCH /projects/{id}` revalidates overrides when `profile_id == ""` on `recipe`/`goal_text` changes. The event stream (`handleChibiEvents`) answers 429 `too_many_streams` above 16 streams per project or 64 in total and gives every write a 30 s deadline, so a dead connection frees its slot. Preview, import and document upload share two read slots (`chibiAcquireRead`); `chibiWorkspace.ReadFile` opens the file and reads at most the limit it is given (documents: `MaxDocumentBytes`), never the whole file first. The budget is only checked before a call; reserving it in the tracker is a general AuraGo matter in `internal/budget` and out of scope.
- Delete rules: a delete of more than 50 rows or by filter needs a token from `rows/delete-preview` (428 `confirmation_required`, 409 `confirmation_invalid`); `PATCH` and `PUT` need `If-Match` (428 `precondition_required`, 412 `conflict`); undo can answer 409 `already_undone` and 409 `undo_conflict`.
- Training (P2): `chibi_sensei_kaggle.go` implements `chibisensei.KaggleDriver` over `ensureKaggleServices()` with the live `kaggleSnapshot().Access`. Mutations (`Execute` of non-read operations, `EnsureProject`, `WriteFile`) and `ReadKernelLog` refuse a read-only desktop with `chibisensei.ErrDesktopReadOnly`; mutations pass `kaggle.CheckGrants` before `Service.Execute`, so `BeginJob` never admits a failed row for a refused attempt; a `kaggle.CheckGrants` refusal is returned wrapped in `chibisensei.ErrKaggleRefused`. Reads, `OpenFile`, `RemoveFile` (only files Chibi staged) and `Cancel` have no desktop gate; the Kaggle project id is the Chibi setting `kaggle_project_id`. Each runtime owns the orchestrator, the plan tokens and a 20 s cache of the Kaggle reads (connection, GPU quota, compute jobs; keyed by credentials and access, invalidated outside the config lock, bypassed by prepare and start, cancellable waiters and no lock across I/O). `openChibiRuntime` starts the orchestrator only when a non-terminal run exists, start and cancel start it otherwise; a retire closes it before the job runner and the store, and a data-directory change pauses an active run until that directory is active again. Routes: `GET projects/{id}/preflight`; `POST preflight/enable` (admin, flag names only, `PreflightFlagPatch` through `applyConfigPatch` under `CfgSaveMu`, logs flag names and normalizes `current.ChibiSensei` for `MachineShape`); `POST consents` (admin); `POST projects/{id}/runs/prepare` (fresh preflight, data bytes, plan token; refused with 409 `project_archived` when archived); `POST projects/{id}/runs` (consume, recompute, 409 `plan_expired`/`preflight_failed`/`run_active`/`conflict`/`license_consent_required`, then `Submit` with confirmed `MachineShape`, `DeleteRemoteAfterRun`, `PlanHash`); `GET projects/{id}/runs`; `runs/{id}` with `metrics`, `events`, `artifacts`, `artifacts/{aid}/file`, `report`, `log`, `cancel` (`desktopStop`, also in `desktopRequestOperation`) and `delete` (terminal runs, then `RemoveRunFiles`). The new POST routes require a same-origin `Origin` for non-bearer callers (`csrf_check_failed`). Artifact files use `http.ServeContent` (Range) with a write deadline of 10 min plus the size at 256 KiB/s, at most 4 h. The event stream sends the project's active run after the first `rows` event and forwards `run`, `metric` and `stage`. `modelMu` excludes chat acquisition during deletion. Stop all affected tuned children before removing files. `DeleteProjectWithFiles` validates archive, name and active runs in the same transaction that rolls back rows on removal failure. Invalidate storage measurements after removal and installation. Tests replace the driver with `Server.chibiSenseiKaggleOverride` (read in `openChibiRuntime`), keep the loop off with `chibiSenseiNoReconcile` (read in `chibiStartOrchestrator`) and fake free disk with `chibiFreeDiskOverride`.
- Test step and chat (P3): `chibi_sensei_runtime.go` (`GET runtime`; `POST runtime/install` is a write that needs an administrator (`admin_required`), starts `BeginInstall` in the background and answers 202 at once; `POST runtime/stop` is `desktopStop`, listed in `desktopRequestOperation`), `chibi_sensei_chat.go` and `chibi_sensei_chat_request.go` (`POST runtime/chat` keeps the default write class; a 422 carries `validation_failed` with the message key `chibi_sensei.chat.invalid`; refusals before the first byte are JSON answers; then `text/event-stream` with `: ping` every `chibiEventHeartbeat` (15 s) and a write deadline of `chibiEventWriteTimeout` (30 s) renewed per event; a client close cancels both generations; at most four chat requests run at the same time (`chibiMaxChatRequests`), the next answers 409 `runtime_busy` before the stream starts), `chibi_sensei_test_view.go` (`GET runs/{id}/test` and `GET runs/{id}/samples` are reads), and `handleChibiRunRoute` for `POST runs/{id}/report/seen`, a write: a read-only desktop refuses it and the UI does not send it there.
- Chat runtime wiring: `chibiSenseiRuntime` holds `chat` (a `chatrt.Manager`), `chatMu` and `chatRuns` (the run that loaded each instance key last). `chibiChatConfig` sets the cache root to `<data>/chibi_sensei/runtime`. `chibiSenseiLauncherOverride` (`server.go`) replaces the launcher of the next opened runtime in tests; use `chatrttest.New(true)`. `chibiSmoker` (`chibi_sensei_smoke.go`) is the orchestrator's `Smoker`; it maps `chatrt` refusals to the skipped codes `runtime_not_installed`, `runtime_disabled` and `runtime_busy`. A retired runtime closes its chat manager (`chat.Close()` in `chibi_sensei_service.go`); closing `retiring` cancels the running answers, and their streams still send the error and end events.
- Verify `go test ./internal/server -run '(?i)(ChibiSensei|DesktopReadonlyCleanupRoutes)' -count=1 -timeout 10m` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestChibiSenseiAppRealServerBrowser$' -count=1 -timeout 15m`; also `go test ./internal/chibisensei/chatrt/... -count=1`.

### AuraSaga

- `/api/desktop/aura-saga/` (`aura_saga_handlers.go` router and `meta`, `aura_saga_ai.go` route and model call chain for `ai/window`, `ai/talk`, `ai/intent`, `aura_saga_model.go` `ai/model`, `aura_saga_narrate.go` `narrate`, `aura_saga_service.go` runtime). The package `internal/aurasaga` holds everything that needs no HTTP: story view, digest, gating, prompts, validation, speech chunks, narration cache, daily counters, the in-memory store of generated texts. The runtime (`acquireAuraSaga`) is made once per data directory: loader, `Usage` (`<data>/aura-saga/usage.json`), `TextStore`, two window slots, two talk/intent slots, two narrator slots. Every AI route and `narrate` need `desktop:write` and are a read operation (they work on a read-only desktop; `aura_saga.ai.enabled`, `max_calls_per_day` and `narrator.enabled` are the switches); `PUT ai/model` is a write and needs an administrator. `auraSagaRouteConfig` is the one decision of the model route (a saved provider that is gone falls back to the main model and `meta` says `fallback`).
- Test seams: `Server.auraSagaLLMOverride` (fake `llm.ChatClient`) and `Server.auraSagaTTSOverride` (fake synthesis); stories come from `Server.auraSagaUI` (`os.DirFS("../../ui")` in tests). Fixtures: `auraSagaFixture` and `auraSagaNarratorFixture`. Verify `go test ./internal/aurasaga ./internal/config ./internal/server -run '(?i)(AuraSaga)' -count=1` and the browser smoke `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run '^TestDesktopAuraSagaBrowser' -count=1 -timeout 10m`.
- Security rules (binding): a request names ids and carries only the player's sentence, every other prompt word comes from shipped files; free text passes `CleanFreeText`, stands inside `security.IsolateExternalData` and both prompt texts pass `GateScanComposedPrompt` before the call; the model's answer is validated against the pack whitelists (`CheckWindow`, `CheckTalk`, `CheckIntent`, a Go port of the client's `ai-validate.js` with the same limits) and the client validates again. Nothing from a request forms a path except the story id and locale (fixed patterns); cache files are named by a hash. Errors and info logs carry codes, never prompts, answers, the player's words or provider messages; every list, body and call has a cap or a deadline.

### Retro-Net Terminal

- `GET /api/desktop/retronet/directory`, `POST /api/desktop/retronet/status`
  and `GET /api/desktop/retronet/connect` (`desktop_retronet*.go`) check, in
  order and before any WebSocket upgrade: Desktop write scope plus the
  operation class (connect is Desktop execution), the live `retronet_enabled`
  grant (`virtual_desktop.retronet_enabled`; false when the Desktop is
  disabled, readonly or without write scope; 403 `retronet_disabled`), the
  method, then for connect a known entry ID (404), a same-host `Origin` (403,
  empty refused) and a WebSocket upgrade (400).
- The setting defaults on (template and Go default in `config.Load`, so also
  when the key is missing): an owner decision and a deliberate exception to the
  root default-off rule for harmful capabilities. An explicit `false` stays off;
  no migration flips it. `GET /api/config` shows the loaded value where the
  YAML has no boolean (`injectRetroNetDefault`), so a Config save never writes
  a false the user did not choose (`TestVirtualDesktopRetroNetToggleDefaultsOnAndPersists`,
  `TestDesktopRetroNetPolicyFollowsLoadedConfigDefault`,
  `TestConfigRetroNetDefaultSurvivesGetAndPut`).
- The browser sends only an entry ID plus `cols`/`rows`; the server looks the
  entry up in the catalog or `retronet.entries` and runs it through the one
  lazily created `retronet.Manager` (limits shared by all users) and its
  guarded `Dialer` (public addresses only). Revalidate policy and
  authorization every second; revocation ends the session with
  `NO CARRIER`/`disabled`, integration shutdown or HTTP drain with
  `server_shutdown`. When the adapter's reader ends (`browserGone`) the
  session context is cancelled with `retronet.ErrClientGone`
  (`remote_closed`) at once, also while it still dials or runs the SSH
  handshake. Keepalive: a ping every 30 s under the write lock, a 75 s read
  deadline extended by every frame and pong (`retroNetPingInterval`,
  `retroNetReadTimeout`), so a half-open browser ends the session too.
- `directory` returns catalog then own entries, cached status, `stale` and
  `can_edit` (administrator and not readonly); `status` asks for a probe and
  waits at most 10 s. Both pass the full directory to the prober.
- A first-contact SSH key is persisted only when the session's caller is an
  administrator (`withRetroNetHostKeyPersistence`, fail closed), through
  `SetRetroNetHostKey` with the dialed entry from the session context
  (`withRetroNetDialedEntry`; missing means no store), then announced as a `desktop_changed`/`set_settings`
  event that `filterDesktopEvent` keeps from non-admin clients.
- Audit `desktop_retronet_connect` (attempt, plus `blocked`/`upgrade_failed`
  when the upgrade fails) and `desktop_retronet_session` (code, reason,
  target, byte counts, duration). Never log or audit payloads.
- Verify `go test ./internal/server -run RetroNet -count=1`. Engine contracts
  live in `internal/retronet/AGENTS.md`; operator docs in
  `documentation/retro-net.md`.

### Infra atlas (`desktop_infra*.go`)

- `/api/desktop/infra` (and the trailing-slash subtree) is registered through
  `registerDesktopInfraRoutes`; `handleDesktopInfra` owns the route table:
  `GET snapshot`, `GET candidates`, `GET targets`, `POST nodes`,
  `PUT|DELETE nodes/{id}`, `GET|PUT nodes/{id}/source-edit`,
  `POST nodes/{id}/actions`, `POST import`, `POST edges`,
  `PUT|DELETE edges/{id}`, `PUT layout`. Every route requires the Desktop
  administrator scope; non-GET requests additionally pass
  `checkDesktopOperation(desktopWrite)` and the Desktop/Infra read-only gates
  (`infra_readonly`, `infra_policy_changed`).
- `Server.startDesktopInfraStore` initializes the store during startup and
  `desktopInfraRuntime` caches a failed initialization, so the schema migration
  and its database backup never run inside a request. `drainDesktopInfraRefresh`
  runs after the HTTP drain and before the shared inventory database closes.
- Provider refresh is scheduled at most once per provider instance and shared
  through `runtime.cache` (30 s success TTL, 5 s error TTL, 45 s for FRITZ!Box
  Hosts). Read paths that refresh (`?refresh=1`, candidates, import) register
  through `desktopInfraRefreshContext`, so config revocation cancels them like a
  write. The observation write phase uses `context.WithoutCancel` with a 5 s
  budget: a client disconnect must not mark a healthy source stale.
- The reachability pass (`desktop_infra_liveness.go`) runs after the providers of
  one refresh: it probes the addresses of the visible devices, guests and
  services (ICMP echo, then a TCP connect on 22/80/443) and caches the verdict
  per address for 60 s. It is bounded (64 addresses, 8 workers, 12 s budget),
  skips local host, loopback, unspecified, link-local and multicast addresses.
  Places are never probed. A provider that knows the asset state wins except
  when the asset answers. `Node.Live` projects `live`, `offline`, `unknown` or
  nothing; it is a runtime projection and never stored.
- `Snapshot` and `Candidates` never expose provider payloads. `source_errors`
  maps `kind|instance` to one bounded code (`provider_unreachable`,
  `auth_failed`, `observation_limit`). Cache the failure code and log it with
  the provider kind and instance once per failure streak. Log recovery once.
  Docker and Proxmox require a list. A JSON null leaves the previous sources
  stale. An empty array confirms an empty enumeration. FRITZ!Box hosts
  keep their IP when the optional interface type is absent.
- Project `docker-manager` in Infra's runtime `app_links` only. An asset with a single current Docker source
  uses its full ID, including on a device hosting the engine. Multiple current containers and other engine hosts use
  `dockerhost.LocalHostID` for the list. Keep the same links in snapshot and write responses. Never accept these
  as manual bindings or infer remote registry hosts from names. Verify `TestDesktopInfraDockerManagerContainerLink`
  and `TestDesktopInfraHostProjectionUsesProxmoxEdgesDockerMappingAndInference`.
- Actions reserve in `infra_action_requests` before dispatch, revalidate the
  current configuration and source link, and finish with `completed`, `failed`,
  `unknown`, or `accepted`. The Docker protection list is
  `containerProtectedOwners` for both the observation (`Protected`) and the
  dispatch (`managed_container` reason). Proxmox and FRITZ!Box writes run under
  `desktopInfraContext` and report `unknown` when that budget expired.
- `PUT /layout` answers `{"nodes": [<changed nodes>]}`; it is never a snapshot.
  Clients merge the patch and only an explicit `snapshot` field replaces the
  atlas. `desktopInfraNodeRoute` maps `ErrHasChildren` to 409 `has_children`;
  `desktopInfraStoreError`/`desktopInfraProviderError` own the error mapping.
- Verify `go test ./internal/server -run 'Infra' -count=1`, the Infra package
  tests, `node scripts/test-infra-ui.mjs` and the opt-in
  `TestDesktopInfraBrowser*`. Store contracts live in `internal/infra/AGENTS.md`,
  operator docs in `documentation/infra.md`.

### HTTP trust and shutdown boundaries

- Web chat reads the speaker switch from a host-only session cookie set by
  `/api/preferences` and the operator-only web `/voice` command. It carries
  no authority. Without it, use the operator default. A browser preference
  never changes other clients or channels. Skip speech for the empty-response
  placeholder. Verify `TestWebSpeakerPreferencesStayInOneBrowser` and
  `TestMaybeEmitChatVoiceOutputFallbackEmitsAudio`.

- Chat `/stop` bypasses pending questions and session-turn acquisition. Web,
  Desktop and AgoDesk cancellation use `agent.StopSession`; keep cancellation
  session-scoped and never report rollback of completed tool side effects.

- Minimal-loop assistants return `budget_blocked` (429) or `budget_unavailable`
  (503) for admission failures. Looper, Game Maker and Radio must not retry a
  budget refusal; MeshCore scan refusals remain quarantined budget outcomes.

- The shared loopback listener may be exposed by cloudflared. Only a valid
  loopback process token can override Homepage-only routing; the presence of
  internal headers never grants routing authority. Verify `TestLoopbackTargetRequiresProcessToken`.

- Desktop agent chat, its stream and log APIs require administrative Desktop access. Log tail/search/stream/download scrub registered secrets and credential fields. Passive media proxies reject active HTML/SVG/XML; every inline Knowledge document uses sandbox CSP. Garage HTTP and WebSocket proxies remove local cookies and authorization headers before forwarding.
- Logout is same-origin POST and persistently revokes the presented session until expiry. Nonce-bearing sessions remain independent; revocation persistence failure does not report success. Login combines bounded per-IP state with account verification concurrency/backoff rather than letting one attacker globally lock the owner out.
- `POST /api/tokens` accepts only scopes that some `TokenManager.Validate` call checks (`knownTokenScopes` in `token_scopes.go`, plus the desktop remote device/tag prefixes with a non-empty suffix that has no surrounding whitespace), refuses `cyd` combined with anything and refuses the CYD Creator device scope `cyd_creator_device` (minted per flashed board by CYD Creator, never stored in `tokens.json`; "CYD Creator" below). Add a scope there when a handler starts checking it; the allowlist is creation-time only, so stored tokens keep validating. Verify `TestCreateTokenValidatesScopes`.
- Read TokenManager through one synchronized snapshot per operation. Stop HTTP acceptance, cancel active handlers, expire their transport read/write deadlines, and close tracked hijacked WebSocket connections before waiting for handlers to drain; request cancellation alone does not unblock transport I/O. Join deadline callbacks before their handler returns. Close dependencies only after the drain. Re-panic `http.ErrAbortHandler`; never write a replacement JSON response over a partial proxy response. Verify `TestHTTPDrainClosesHijackedWebSocketBeforeWaiting`, `TestHTTPDrainInterruptsBlockedIO` and the HTTP stream tests.
- Response-writer wrappers between the listener and handlers must expose `Unwrap() http.ResponseWriter` (keeping their own `Flush`/`Hijack`) so `http.ResponseController` deadlines reach the connection. On streams, `httpstream` keeps the stricter handler deadline: a per-frame SSE deadline (Docker Manager, HomeDash, CYD, Chibi, RTL-SDR audio) drops a stalled client within that deadline; a zero deadline (Storymaker) falls back to the listener budget, never unlimited. Verify `TestSSEHandlerDeadlineDropsStalledClientThroughMiddleware`, `TestSSEHandlerDeadlineKeepsActiveClientThroughMiddleware` and `TestAgentHTTPServerKeepsSSEAliveThroughMiddleware`.
- Cast LAN listeners require a file-specific ticket, reject listing and keep bounded header/idle/stream-write budgets. When login is disabled, the main `/tts/` and `/cast-media/` listeners require a ticket too. Web chat voice output includes that ticket on the audio path when login is disabled. `GET /api/chromecast/discover` and `POST /api/chromecast/test` are administrator routes. The test route speaks a fixed sentence on one saved device and is refused while Chromecast is disabled or read-only. Store preview calls a configured loopback origin with no redirects; request Host cannot choose it.
- Every static mount under `/files/` and the `/files/desktop/` index, widget and inlined sibling-script reads go through `neuteredFileSystem{rootBoundFileSystem(dir)}` (`fileserver.go`; the desktop reads through `desktopFileReader`, which serves files of signed apps from their checked content instead): regular files only (on Windows also non-link reparse files Go reports as irregular), a fresh `os.Root` per request, links followed only while they stay inside the directory (absolute in-root links and Windows junctions through the resolve fallback, whose final open is still root-bound and keeps the requested name), resolution failures and every other non-permission failure 404. Never use `http.Dir` in production code under `internal/server`; `internal/audit` `TestServerFileMountsNeverUseHTTPDir` enforces it. Verify `TestRootBoundFileSystem*` and `TestUIRoutesFilesMountsAreRootBound`. `castMediaAssetHandler` refuses every link by design: its single-component names are checked with `Lstat` and must be regular files.
- Signed AgoDesk media (`/api/agodesk/media/<bucket>/...`) and TTS (`/api/agodesk/tts/<file>`) assets open through `openRegularFileInRoot` (`fileserver.go`) and `http.ServeContent`, never `http.ServeFile`: per-component `Lstat` under an `os.Root`, no link followed even inside the bucket, intermediate components must be directories, the last must pass `isServableMode` before it is opened (a FIFO would block the open; the open itself is also non-blocking on Unix), every failure 404, no directory listing. `os.Root` refuses absolute links by itself but follows relative in-root ones, so the `Lstat` loop is what refuses those. Media without an extension type gets a sniffed type only when it is image/audio/video/PDF/`application/ogg`/plain text (`agodeskMediaAssetSniffedTypes`), else `application/octet-stream`; `Content-Disposition` is built with `mime.FormatMediaType`.
- Contrast: `/files/` follows in-root links because users create them through the desktop `CreateSymlink`; the AgoDesk media buckets and TTS cache are written by AuraGo itself, so no link is followed there. Verify `TestAgodeskMediaAssetRequiresSignedURLForAllowedFiles`, `TestAgodeskTTSAssetBypassesSessionAuthAndServesCachedAudio` and `TestOpenRegularFileInRootRefusesFIFOWithoutOpeningIt` (Unix).
- Verify codequality boundary/lifecycle tests, Remote handshake tests and the existing Desktop token/proxy matrix. A local fixture does not establish external delivery or device acceptance.

### Administrator container API

- Ollama Recreate preflights saved config and writable Docker, returns 202 with an operation receipt, and shares the cancellation-bound serialized runtime used by startup/config-save. Status is passive and distinguishes API readiness, model pulls and terminal errors from Docker running state. The explicit Ollama connection test uses the saved target even when a URL override is supplied; arbitrary private overrides do not gain trust. Generic container protection recognizes the Ollama owner and legacy reserved names. Stop completion must be confirmed before Docker writes are revoked. Verify `TestOllamaReadOnlyRefusesConfigAndRecreate` and `TestOllamaConnectionTestUsesSavedEndpoint`.

- `/api/containers` and `/api/containers/` stay in `validRouteBearer`'s admin catch-all: browser sessions or Bearer tokens with the `admin` scope; every other scope gets 403 `invalid_bearer_scope`. Do not add the paths to desktop, go2rtc, bypass or lockdown lists, and do not wrap them in `requireAdmin` (it would refuse non-admin tokens on auth-disabled installs, which reach the handler today). System World calls `handleContainerAction` directly for start/stop/restart under its own `desktop:admin` gate. Verify `TestContainerRoutesKeepAdminScopeThroughAuthMiddleware`, `TestContainerRoutesStayInTheAdminBearerCatchAll`, `TestContainerRoutesStayOpenWhenAuthIsDisabled` and `TestContainerRoutesAuthDisabledIgnoreBearerScope`.
- Terminal, update and remove classify the target first (`containers_protection.go`): the agent docker tool's owner list (also for a 404 on a reserved name), the container AuraGo runs in and the container serving `docker.host` (one of its network addresses equals an address the endpoint host resolves to). Self needs the Docker runtime plus either a default hostname that prefixes the container ID or AuraGo's own ID from the `/etc/hostname`/`/etc/hosts`/`/etc/resolv.conf` bind mounts in `/proc/self/mountinfo` (mount root `…/<id>/<file>`, so a dedicated `containers` mount matches too), falling back to cgroup v1 `/proc/self/cgroup`; both signals are read once per request. Docker gives every container that joins another's network namespace (`network_mode: container:`/`service:`, e.g. a Tailscale or Gluetun sidecar) the provider's hostname and `/etc` files, so the signals cannot tell AuraGo from its provider: when any listed container's `HostConfig.NetworkMode` references the named container (full ID, an ID prefix of at least 12 hex characters, or name; `TestContainerNetworkModeJoinsMatchesFullIDLongPrefixOrName`), neither it nor the joining containers count as self; they are `shared-network` (confirmation). A third self signal survives network sharing: the overlay `upperdir` of `/` in mountinfo equals inspect `GraphDriver.Data.UpperDir` (overlay2 graph driver only; the containerd image store reports none, verified on aurago-test 2026-10-06), and then the target is `self`; the list inspects only the shared-network group for it and needs exactly one match (`containers_self_proof.go`, `TestOwnOverlayUpperDir*`, `TestContainerUpperDir*`). Where no upper directory is reported (the containerd image store), a marker file decides the group: at startup (`server.Start` calls `initContainerSelfMarker`, Docker runtime only) AuraGo writes `.aurago-self-<32 hex>` into the first of `$TMPDIR`, `/tmp`, `/var/tmp`, `$HOME` whose covering mount is `/` (its private writable layer; never a volume, bind or tmpfs, which could be invisible to the archive API or shared), and each group member is asked `HEAD /containers/{id}/archive?path=<marker>`. Every member must answer 200 or 404 and exactly one 200 proves self; a refusing proxy, an engine error or two matches (a committed copy) keep the confirmation. Known answers are cached per engine and container, unknown ones are not (`TestContainerSelfMarker*`, `TestWriteContainerSelfMarker*`, `TestInitContainerSelfMarker*`; live: `TestContainerSelfMarkerLive` with `AURAGO_LIVE_SELF_MARKER=1` inside a scratch container that joins a scratch provider). The action path makes that one list request only when the signals name the target or the target joins another namespace; a failed list or a failed inspect make the target `unverified` (confirmation), never silently allowed. A failed endpoint lookup falls back to the remote IP of AuraGo's own Docker connection (`httptrace` `GotConn` on the inspect; the list pings `/_ping` for it), but only a listed container with that address proves the endpoint; no observed TCP connection, a loopback or host address, a failed list, a target in the connected container's network namespace (`network_mode: container:`/`service:`; it may serve the port), a target with the connected container's compose service name in any project, or a target whose name, compose service, network alias or DNS name equals the `docker.host` host name (or its first label) keep the target `unverified` as before (`TestContainerEndpointLookupFailureUsesTheConnectionAddress`, `TestContainerEndpointFallbackNeverLoosensAnUnprovenTarget`, `TestDockerEndpointByConnectionKeepsATargetNamedLikeTheHostUnverified`, `TestContainerAnswersDockerHostName`, `TestContainerEndpointLookupFailureNeedsConfirmation`). The list marks no endpoint container when the lookup fails but keeps every other flag. The list reuses one lookup per host for 30 s (failures too) and warns once per failure streak, then at most every 10 minutes; actions always resolve again (`TestAdminContainerListCachesTheEndpointLookup`, `TestContainerActionsResolveTheEndpointEveryTime`). Podman is not covered (no `/.dockerenv`, files under `overlay-containers/<id>/userdata/`): self is never proven there, and the app container falls back to the name/label confirmation. Protected or unverifiable targets need `confirm=protected` (409 `container_protected_confirmation_required`, one message per label); update on proven self or the Docker endpoint always answers 409 `container_self_update_unsupported`. The terminal checks the WebSocket origin and then the WebSocket upgrade before classifying, so a cross-origin handshake or a plain GET causes no Docker request and no DNS lookup. Start, stop, restart, pause, unpause, logs, inspect and stats never consult protection (`TestContainerPauseAndUnpauseRoutesReachDocker`). `GET /api/containers/{id}/protection` reports the same classification read-only (`TestContainerProtectionReportMatchesTheTerminalRules`, `TestContainerProtectionReportStaysAdminOnly`); the page uses it when a handshake closes before `onopen` and never sends `confirm=protected` without the operator's confirmation. `GET /api/containers` adds `protected_owner`, `self`, `docker_endpoint` and `shared_network`; SSE `container_update` stays unannotated and the page merges the last list's flags. Verify `TestContainerProtected*`, `TestContainerUpdateRefuses*`, `TestContainerConfirmationMessagesNameTheReason`, `TestContainerTerminalChecksOriginBeforeProtection`, `TestContainerLifecycleActionsNeverConsultProtection`, `TestClassifyContainerForAction*`, `TestContainerEndpointLookupFailureNeedsConfirmation`, `TestContainerSelfSignalsIgnoreASharedNetworkNamespace`, `TestContainerSelfNeedsTheListToRuleOutASharedNamespace`, `TestContainerIsSelfProvenByMountinfoWithCustomHostname`, `TestOwnContainerID*`, `TestAdminContainerList*` and `TestContainersScriptConfirmsProtectedContainersBeforeSendingTheFlag`.
- `containerProtectedOwners` (`containers_protection.go`) and the agent docker tool's `tools.DockerContainerOwnership` list (`internal/agent/agent_dispatch_services.go`) name the same owners: `aurago-app`, `acestep`, `homepage`, `go2rtc`, `local-llm`, `boring-garage`, `cyd-creator` (the CYD Creator builder `aurago-cyd-builder`), `decisions` (the managed Decisions runtime and discovery containers) and `security-proxy`. A new managed owner joins both lists and the `protected_owner` list in `documentation/manuals/*/21-api-reference.md`. Verify `TestContainerProtectionCovers*`.
- Container and Store terminals reject a request that is not a WebSocket upgrade (400) before any Docker work and before any exec exists; the container terminal does so before the protection lookup too (`TestContainerTerminalRejectsPlainGETBeforeProtectionLookup`). Closing a terminal does not signal the exec: no EOF and no Ctrl-C, so a tmux or screen session, a running job and the shell survive the modal closing; never send EOF or type `exit` into the TTY (it would end a multiplexer at an empty prompt). Only the explicit `{"type":"end"}` text message ends a shell (typed and pasted input arrives as binary frames): `CreateSession` tags each exec with `AURAGO_TERMINAL_SESSION`, and `dockerContainerTerminalSession.End` runs a detached helper exec that sends SIGHUP to the PPid-0 process carrying that tag. Store terminal execs carry the tag too but have no End button. Verify `TestContainerTerminalRejectsPlainGET*`, `TestDesktopStoreTerminalRejectsPlainGET*`, `TestContainerTerminalClosesWithoutEOF`, `TestDesktopStoreTerminalClosesWithoutEOF`, `TestContainerTerminalEndMessageEndsTheShell`, `TestContainerTerminalCloseAndOtherMessagesNeverEndTheShell`, `TestContainerTerminalBinaryEndTextNeverEndsTheShell`, `TestDockerTerminalSessionEndRunsATaggedHangupExec`, plus `TestDockerTerminalEndLive` (`AURAGO_LIVE_DOCKER_TERMINAL_END=1`) on a Linux Docker host. Each browser input write re-arms a `containerTerminalWriteTimeout` (5 min) deadline, so a stalled dockerd stdin ends the session instead of blocking the handler (`TestContainerTerminalBoundsAStalledWrite`), and a session idle for longer than the timeout still accepts input (`TestContainerTerminalRearmsTheWriteDeadlinePerWrite`). Keep it long: a write also waits while a busy program does not read a large paste, and that must never end the session (`TestContainerTerminalWriteTimeoutStaysFiveMinutes`).
- The Docker Manager terminal (`docker_manager_terminal.go`) is the second backend of that protocol: `newDockerManagerTerminalSession(ctx, c, ref, cols, rows)` runs `dockerhost.ExecCreate`, `ExecStart`, `ExecResize` and `ExecStartDetached` on the `*dockerutil.Client` of a registered host, so TLS, mutual TLS and SSH hosts work (the hijacked connection goes through `Client.Dial` and `Client.APIVersion`, never `tools.DockerConfig`). The shell is `["/bin/sh","-c","if command -v bash >/dev/null 2>&1; then exec bash -l; fi; exec sh -l"]` with `TERM=xterm-256color` and the same `AURAGO_TERMINAL_SESSION` tag; `End` is the shared SIGHUP helper (`containerTerminalEndScript`, the tag as an argument) started detached; sizes are clamped like the Containers page's. The browser side is `serveContainerTerminalSessionWith` with `dockerManagerTerminalServeOptions`: a read limit of 1 MiB per frame, a ping every 30 s, and the session ends when no frame (a pong counts) arrives for 75 s; the wait is armed before every read, so a long write to a stalled stdin does not use it up. `serveContainerTerminalSession` is the call with zero options and keeps the `/api/containers`, Store and Code Studio terminals exactly as they were. The route handler (`docker_manager_terminal_api.go`) owns everything before the upgrade, in the order listed under Docker Manager API. Verify `TestDockerManagerTerminal*` and `TestServeContainerTerminalSessionWith*` next to the unchanged `containers_terminal*_test.go`.
- Tool failures answer 502 with the unchanged `{"status":"error",…}` body; 503 stays "Docker disabled", 403 "read-only", 409 the protection codes. Never 401: the shared fetch wrapper redirects to login. Verify `TestContainerToolErrorsUseBadGatewayAndKeepTheBody` and `TestContainersListFailureShowsDockerMessageNotDisabledState`.
- `Start` calls `bindDockerSelfIdentity` (`docker_self_identity.go`): it binds `tools.DockerSelfIdentityFor` to the same self signals (`readContainerSelfSignals`, unchanged) plus one inspect of that container and one container list for `containerSelfInList`, cached for the process (a failed inspect or list is retried after 30 s), which yields the `com.docker.compose.project` label and the volumes (with their host `Source`) and binds mounted at or below the data directory (`Proven`). When another container joins the named container's network namespace (Gluetun, Tailscale), the signals name the provider: the identity is not proven, carries no mounts, and keeps the project only when the provider and every joiner carry the same project label (`TestDockerSelfIdentityDoesNotTakeASharedNetworkProviderForAuraGo`). Native runtimes get the zero identity and make no Docker request. The agent Compose policy uses it to refuse commands on AuraGo's own project. Verify `TestDockerSelfIdentity*`.

### Docker Manager API

- `POST /hosts/{id}/cleanup/preview` reads fresh candidates for one category. `POST /hosts/{id}/cleanup` requires writable Docker and up to 200 explicit IDs with their preview revisions. Both routes use the existing Docker Manager admin boundary. Apply rechecks inventory and protection, requires the exact name for each volume and returns a result per selection. An image referenced by a stopped container is in use. Verify `TestDockerManagerCleanup*`.

- `/api/docker-manager/` (`docker_manager_api.go`: one router for hosts, containers, resources and stacks) uses the generic `/api/` auth like `/api/containers`: a browser session or a Bearer token with the `admin` scope, no auth code of its own, never 401. Envelope `{"status":"ok",…}` or `{"status":"error","code","message",…}`. Docker disabled is 503 `docker_disabled`, a missing registry 503 `docker_hosts_unavailable`, a missing stacks service 503 `stacks_unavailable`. `docker.readonly` (read per request) refuses container actions and removal, host prepare, stack create, file writes, operations, stack delete and project actions with 403 `read_only`; reads, lint, convert, host management, the operation stream and the live reads (event stream, subscriptions, log follow, disk usage) stay open; the terminal is refused with 403 `read_only`.
- Wiring: `initDockerHosts` (`docker_manager_service.go`) opens `docker_manager.db`, the host registry and then `dockerstacks.Open(store.DB(), registry, …)`; `initDockerWatch` (`docker_manager_live.go`) then creates the `dockerwatch.Hub` on the registry (`Server.DockerWatch`; it runs nothing until a stream client subscribes) and connects `dockerstacks.Service.Observe` to `Hub.Publish` (`bridgeDockerOperations`, stopped through `Server.dockerOpsBridge`). `closeDockerHosts` stops that bridge and closes the hub (every open stream ends) before it stops the stacks service, then the registry and the store. A store failure leaves `DockerHosts` nil; a stacks failure leaves only `DockerStacks` nil (hosts and containers keep working, lint answers `ports_unchecked`, convert needs no service). `Open` reattaches operations that were running when AuraGo stopped.
- The stack handlers (`docker_manager_stacks.go`, `docker_manager_operations.go`, `docker_manager_lint.go`) call the service through the narrow `dmStackService` interface (`*dockerstacks.Service` satisfies it; handler tests use `dmFakeStacks`). `stackFailureOf` is the only mapping of `dockerstacks` failures: `*Error` by `Code` through `dmStackStatus` (every code of `dockerstacks/errors.go`, `project_conflict` included: 409 with `working_dir`) with its `Fields` merged into the envelope (never over status, code or message), `*ConflictError` → 409 `revision_conflict` with `file` and `current`, `*BusyError` → 409 `operation_in_progress` with `operation_id` and `kind`. Calls that reach an Engine answer every other error through `engineFailure` (`stackFailure`); calls that only record an operation, read the journal or convert answer it as an unknown host or a logged 500 (`operationFailure`) and never as `host_unreachable`. A body with compose or `.env` text may be 8 MiB (413 `file_too_large` above that); the file limit itself belongs to the service.
- `POST …/stacks` with `deploy` starts the up operation after the files exist; when only the start fails the answer stays 201 with `deploy_error {code,message}`, so a client never repeats a create that succeeded. `POST …/ops` refuses `delete` (400 `invalid_operation`; `DELETE …/stacks/{name}` is the only way to delete a stack). `POST /hosts/{id}/test` adds `helpers` when the Engine answered and the status could be read.
- `GET /operations/{id}/stream` is `text/event-stream`: `snapshot` (the operation with its output), `output`, `progress` and `state` (the service's `Event`), `done` (the final operation), then the handler returns. An idle stream writes a comment every `dmSSEHeartbeat` (15 s), and a write deadline (30 s) is armed before every write (`dmEventStream`). A channel that closes without `done` (the subscriber fell 256 events behind, or AuraGo is closing) ends the stream after one more look at the operation: finished → `done`, otherwise nothing, and the client reconnects for a fresh snapshot. The handler starts no goroutine and always cancels its subscription. Operation lists never carry output.
- The Docker Manager's helper containers (label `aurago.docker-manager.role` = `runner`, `io` or `lister`, created by `internal/dockerstacks`) carry no `aurago.managed` label, so `dmHelperRole` recognizes them by that label alone. The container list reports `aurago_helper` and `protected_owner: docker_manager`; removal on every host asks for `confirm=protected` first (409 `container_protected_confirmation_required`, owner `docker_manager`; `helperRemoveAllowed` makes one extra list request, none when the request already confirms, and a failing list stops the removal; it matches by name or by any non-empty prefix of the full ID (`dmHelperMatches`), as the Engine itself does) before the host's own classification runs. Other container actions never ask, as for every owner. `/api/containers` does not know the helpers.
- Protection on a remote host (`remoteContainerProtection`, used by removal and by the terminal through `protectionAllowed`) classifies the container the Engine resolves the reference to, never a guess from the text of it. The host's container list places the reference first, in the Engine's order (`dmResolveListed`: full ID, then name, then an ID prefix of any length, including one character, that exactly one container has; the old four-character minimum is gone). A reference the list cannot place (a prefix several containers share, a container created since the list) is inspected, and the owner (names and labels), the self signals (the full ID) are taken from that answer. Fail-closed rules: the Engine saying the container is gone (404) keeps the reserved-name check and lets the action report the 404; an inspect that fails any other way (a 400 for an ambiguous prefix, a 5xx, a timeout) stops the request as 502 `docker_error` or `host_unreachable`; an answer that cannot be read is `unverified` (confirmation). Never treat "not in the list" as "not protected". Verify `TestDockerManagerShortRefsOnARemoteHostKeepTheProtection` next to the unchanged `TestDockerManagerRemoveAsksForProtectedConfirmation`.
- Live data (phase 3). The handlers use the hub through the narrow `dmLive` and `dmLiveClient` interfaces (`docker_manager_live.go`; `dmWatchHub` adapts `*dockerwatch.Hub`, `dmRequest.live` stays nil when the server has no hub and `liveService` then answers 503 `docker_hosts_unavailable`; handler tests use `dmFakeLive`, the end-to-end tests the real hub on `dmLiveEngine`). `engineFailureOf` is the classification behind `engineFailure` (a rejected reference 400, `notFoundCode` 404, an Engine status `docker_error`, no answer `host_unreachable` with `reason`); `dmLiveFailureOf` adds `ErrTooManyStreams` and `ErrTooManyClients` (429 `too_many_streams`), a closed hub (503) and a forgotten host (404). New codes: `stream_not_found` 404, `too_many_streams` 429, `websocket_required` 400, `container_not_running` 409, `helper_container` 409 (extra `role`), `project_not_found` 404, `forbidden_origin` 403.
- `GET /stream` (`docker_manager_stream.go`) is `text/event-stream`: `hello {stream_id (32 hex), heartbeat_ms, limits {stats_ids 50, hosts 20}}`, then the hub client's messages under their `dockerwatch.Msg*` names (`host_status`, `event`, `resync`, `stats`, `stats_history`, `stats_gone`, `host_stats`, `operation`, `dropped`; the JSON is the message type's), a comment every `dmSSEHeartbeat`, a write deadline of 30 s per write (`dmEventStream`). One goroutine writes; it returns when the request ends, a write fails or the hub closes the client, and always closes the hub client. The 33rd open stream is 429 `too_many_streams`. `operation` is `{host, operation}` with an empty `output`. `PUT /stream/subscriptions` takes `{stream_id, hosts, stats, host_stats}` (1 MiB): an unknown or closed stream is 404 `stream_not_found`; a host the registry does not know, or cannot look up, is dropped from every list and named in `rejected [{host, reason}]` (`host_not_found`, `host_unavailable`) instead of failing the request (the hub checks only the shape of ids and the limits); a limit or a malformed container id is 400 `bad_request` with the hub's message; the answer is `{status, accepted {hosts, stats, host_stats}, rejected}`. The hub sends the current `host_status` of every host that is new to the stream on each accepted PUT, and `stats_history` before the first live `stats` of a container that has a ring. Verify `TestDockerManagerStream*` and `TestDockerManagerSubscription*`.
- Log follow (`docker_manager_logs.go`): `GET …/containers/{ref}/logs?follow=1` (without `follow` the phase 1 JSON, unchanged), `GET …/stacks/{name}/logs?follow=1` and `GET …/projects/{project}/logs?follow=1` (these two exist only as streams: 400 without `follow`). `tail` 0 to 5000 (default 200 for a container, 100 per container for a stack or project; `tail=5000&since=<RFC 3339>` is the reconnect form) and `since` (RFC 3339) are validated first (400 `bad_request`). The stream is `lines {lines:[{t,s,text,trunc,svc?,ctr?}]}`, `notice {code,message,services?,container?}` and a closing `end {reason: ended}` or `{reason: error, code, message}` (the code `dmLiveFailureOf` gives the same failure before the stream is up); a client that leaves ends the follow and gets nothing more. Everything that fails before the follower reports the stream open (`FollowOptions.Opened` sends the headers) is an ordinary JSON answer: 404 `host_not_found`, `container_not_found`, `stack_not_found`, `project_not_found`, 429 `too_many_streams`, 502 `docker_error` or `host_unreachable` (also when the Engine accepts the log request and sends no headers for 30 s: `host_unreachable`, `reason: timeout`). `dmLogStream` writes lines, notices, the heartbeat comment (its own goroutine) and `end` under one mutex; a failed write ends the follow. The stack's folder comes from `Service.List(refresh=false)` (`stackFolder`): a stack follows `ProjectSelector{Project, WorkingDir: folder}`; an external project follows `{Project}`, or `{Project, WorkingDir: folder, Exclude: true}` when a stack of that name exists (a host without stack helpers has no stacks, the project is then whole); a project with no matching container is 404 `project_not_found`. A host serves at most `dockerwatch.MaxProjectFollowsPerHost` (4) stack and project follows at once, each of which starts with a history read of every container of the project: the next one is a plain 429 `too_many_streams` (`dmLiveFailureOf` names `ErrTooManyProjectFollows` before `ErrTooManyStreams`) before the stream is up and before any history is read; container logs are not counted, and the hub merges the history with a bounded heap (the newest 5000 lines), see `internal/dockerwatch/AGENTS.md`. Verify `TestDockerManagerProjectAndStackLogsAreCappedPerHost`, `TestDockerManagerProjectLogsFollowCapEndToEnd`, `TestDockerManagerContainerLogs*`, `TestDockerManagerLogsFollow*`, `TestDockerManagerStackLogs*` and `TestDockerManagerProjectLogs*`.
- `GET /hosts/{id}/df[?refresh=1]` answers `{status, df {images, containers, volumes, build_cache {count, active, size, reclaimable}, total}, fetched_at, cached}` from the hub's 5-minute cache (`refresh` re-reads when it is older than 60 s), within 60 s. `TestDockerManagerDiskUsage*`.
- `GET /hosts/{id}/containers/{ref}/terminal` (`docker_manager_terminal_api.go`) is a WebSocket with the protocol of `/api/containers/{id}/terminal`. A browser hides the body of a refused handshake, so the desktop app repeats the request as a plain GET to read the reason; therefore every refusal is plain JSON, and a request without the upgrade headers goes through every check up to the stream slot and is answered 400 `websocket_required` only then, never creating an exec and keeping no slot. Order: 405 (not GET), 403 `read_only`, 403 `forbidden_origin`, 404 `host_not_found`, 404 `container_not_found` (inspect), 409 `container_not_running`, 409 `helper_container` (`dmHelperRole` of the inspected labels), 409 `container_protected_confirmation_required` (`protectionAllowed`: the local host and a host that is `docker.host` use `containerActionAllowed`, any other host the owner and self rules of removal for the container the Engine resolves the reference to, short IDs included; `?confirm=protected` confirms), 429 `too_many_streams` (`Hub.Acquire`), 400 `websocket_required`, then `newDockerManagerTerminalSession` (409 `container_not_running`, 404 `container_not_found`, 502 classified), upgrade, `serveDockerManagerTerminal`; the slot is held while the session runs. The exec create and the hijack handshake run under `dmTerminalSessionTimeout` (30 s, derived from the request context and cancelled as soon as the session exists; the stream outlives it), so an Engine or socket proxy that stalls answers 502 `host_unreachable` (`reason: timeout`) and frees the slot instead of pinning it until the browser leaves (`TestDockerManagerTerminalStalledHandshakeFailsInTimeAndFreesTheSlot`). Verify `TestDockerManagerTerminal*`.
- Verify `go test ./internal/server -run '(?i)(TestDockerManager|TestInitDockerHosts|TestBridgeDockerOperations)'` and `go test ./internal/audit -run Manifest` (the `/api/docker-manager/` contract lists `text/event-stream` and `websocket`); `TestDockerManagerStaysOutOfTheDesktopIntegrationRoots` pins that the Docker Manager is no Desktop integration root. Stack behaviour is in `../dockerstacks/AGENTS.md`, hosts and Engine reads in `../dockerhost/AGENTS.md`.

### HomeDash API

- Files: `homedash_routes.go` (route table `homeDashRoutes`, dispatch, envelope, errors, decode, principal, bootstrap, widget catalog), `homedash_api_dashboards.go` (save pipeline, dashboard routes), `homedash_api_entities.go`, `homedash_api_commands.go`, `homedash_stream.go` (stream, subscriptions), `homedash_service.go` (service, init/close, runtime config, audit), `homedash_sources.go` (source table), `homedash_template.go` (starter `system` template), `homedash_template_ha.go` (`home_assistant` template), `homedash_metrics_ring.go` (`system` history ring), `homedash_ha_e2e_test.go` (Home Assistant end-to-end harness). Route-by-route detail: `docs/superpowers/plans/2026-11-25-homedash-m2-backend.md`.
- Wiring: `initHomeDash` runs in `Start` after `initBluetoothLive`; `closeHomeDash` is deferred, so it closes after the HTTP drain and before Docker hosts, go2rtc and Bluetooth. The store is `config.SQLiteArchivePaths(cfg)[config.SQLiteArchivePrefix+"homedash.db"]`, fixed at start; a `data_dir` change needs a restart. `initHomeDash` publishes the service, then reconfigures once more from the config snapshot under `CfgMu` (read). `replaceConfigSnapshot` calls `reconfigure` under `CfgMu` (write) before it publishes the snapshot; it never blocks.
- Gates: `homeDashEnabled` = `homedash.enabled` and `virtual_desktop.enabled`, outside egg mode; otherwise 503 `homedash_disabled`. A store that failed to open answers 503 `storage_unavailable`. The desktop capability `homedash` (`desktopCapabilities.HasCapability` in `bluetooth_live.go`, used by the app catalog's `Requires`) is `homedash.enabled && virtual_desktop.enabled` (no egg-mode check; the API adds it). Order: auth (`desktop:admin` session or bearer) → route (404) → method (405) → availability → `checkDesktopOperation(desktopWrite)` for write routes → handler. Routes are `desktopRead` or write in `homeDashRoutes`; `POST dashboards/validate` and `PUT stream/subscriptions` are read routes (they work on a read-only desktop).
- Envelope: `homeDashWriteOK` and `homeDashWriteError` (`status`, `code`, `message`). Shared-layer errors keep their bodies without `status`. Every JSON array is `[]`, never `null` (`homeDashNonNil`). A malformed entity id in a command body is `400 bad_request`. Body limits are per route (64 KiB, 256 KiB subscriptions, 512 KiB documents); overflow is `413 body_too_large`.
- Principal key: `t:<digest>` of the bearer token (validated before the handler); `s:<digest>` of the session nonce only when `auth.enabled`; otherwise `local-desktop`. Digests are truncated SHA-256 (hex). Stream and subscriptions of one browser resolve to the same key.
- Save pipeline: create, PUT, duplicate, restore and validate run `Migrate` → `Normalize` → `Autopack` → `Validate` (`prepare`). Every save path (create, PUT, duplicate, restore), approve and delete call `hub.DashboardChanged`. A template `system` creates the starter dashboard.
- Stream (`homedash_stream.go`): `hello` first (protocol `homeDashStreamProtocol`), `hb` every 15 s, every payload scrubbed (`scrubSSEJSON`), a 30 s write deadline armed before each frame, batches coalesced per `coalesce` (100 ms). Re-validation every 5 s: `auth_lost` when desktop admin is no longer valid, `disabled` when HomeDash is off; a read-only desktop keeps the stream. `subscriptions` runs `PrefetchCatalogs` before `Subscriber.Set`.
- Shutdown: `serveWithShutdown` calls `endHomeDashStreams` (2 s grace on the open-stream counter) before `beginHTTPDrain`, so open streams get `revoked {"reason":"shutdown"}` while their requests are still alive. Requests in between answer 503 `hub_closed`. `closeHomeDash` closes the store after the drain.
- `system` source: the collector appends one `homeDashMetricsRing` entry per 10 s tick (8640 entries, rates in Mbit/s computed there) and stores host boot time (`storeHostBootTime`). The adapter gets `s.homeDashSystemSnapshot` and `s.homeDashSystemHistory`; there is no second sampler. The snapshot carries the ring's latest rates (net rates are unavailable until two samples exist).
- Collector: the first sample is taken at start (`sampleSystemMetrics` in `server_routes.go`). It is stored, not broadcast; SSE, System World and CYD stay on the 10 s tick.
- Source table rule: one row per adapter in `homedash_sources.go`.
- Home Assistant row (`homeDashHASpec`, `homeDashHASettings`): the source runs only with `homedash.sources.home_assistant.enabled`, `home_assistant.enabled`, a non-empty URL and a token (vault-only `cfg.HomeAssistant.AccessToken`). An unusable URL is passed through; the adapter reports `invalid_url`. The read-only flag and the allowed and blocked service lists are copied. The settings fingerprint includes the token and the lists, so a change restarts the source on hot reload. `hub.Sources()` lists `ha` as `disabled` when off.
- Templates: `system` is the starter (widget icons `cpu`, `memory`, `disk`, `download`, `upload`, `timer`; no `omitted`). `home_assistant` (`homedash_template_ha.go`) builds pages per area within the caps: at most 12 pages, 24 widgets per page and 400 widgets in total. It always reports `omitted`. An empty result answers `422 template_empty`. Name and `unassigned_title` validation answers `422 invalid_document`; `unassigned_title` with other forms answers 400. Qualification follows the HA service policy, read via the raw `Hub.SourceCatalog`.
- Bootstrap lists templates from the cached catalog, with at most one background refresh (`haProbe`), bounded by `homeDashCatalogWait` and ended by the service context (`close()` cancels it).
- Error bodies may carry `source` (for example with 503 `source_unavailable`).
- Home Assistant end-to-end harness: `newHomeDashHAEnv(t, ha *hasstest.Server)` in `homedash_ha_e2e_test.go`. The frontend live-handler browser test reuses it with `handleHomeDash(env.s)` and `hasstest.DemoOptions()`.
- Verify `go test ./internal/server -run '(?i)(HomeDash|Metrics)' -count=1`, `go test ./internal/server -run '(?i)(HomeDashHomeAssistant|ServeWithShutdown)' -count=1` and `go test ./internal/audit -run TestHomeDashDesktopRouteContract`.

### Storymaker sound

`POST /api/desktop/storymaker/projects/{id}/music` is a job in the narrate queue, kind `music`, coalesced per project and kind. Generated music needs `generate:true` on the route and the same mood and prompt when the job runs, needs `cfg.MusicConfigured()`, passes `IsBlocked("music_generation")` and a read-only re-check before the call, and writes `audio/music/<key>.pending.json`, so a rerun after a failed copy makes no provider call. A file opens only through `Store.Open`. A track must be media type `music` with a local path under `DataDir/audio`, opened as `Music/<rel>`. Sources are wav or mp3 by their bytes, at most 1 GiB, 1 s to 3600 s. A moved source reports `music_issue: source_missing` and keeps the narration. `POST /render` refuses with 409 `narration_incomplete` and 409 `music_incomplete` after validation. The job measures the stored copy best effort into `meta.loudness_i` (`storymakerMeasureMusic`); no FFmpeg or a silent file leaves it empty and never fails the job. `/status` reports `music_configured`. Test seam: `storymakerMusicOverride`.

### ECalc catalog API

- `GET /api/ecalc/catalog?lang=xx` (`ecalc_handlers.go`, wired by `registerECalcRoutes`) serves the embedded `internal/ecalc` catalog with names and documents resolved for one language; an unknown or empty `lang` is English. It has no state and no config switch. The gate is the one of the Pixel routes: the generic `/api/` session auth, then `requireDesktopOperation` with the desktop read scope. Only GET is allowed (405 with `Allow: GET`). The body, its `ETag` and the per-language cache come from `ecalc.Catalog.LocalizedJSON`; the handler adds `Cache-Control: no-cache` and answers 304 without a body when `If-None-Match` names the tag (weak comparison, `*` matches). A catalog that cannot load or localize is a logged 500 with a generic message. The route has its own `RouteContractManifest` entry (`session`, GET, `application/json`). Verify `go test ./internal/server -run TestECalcCatalog` and `go test ./internal/audit -run Manifest`. The catalog itself (schema, expression language, solver) lives in `internal/ecalc`, which imports nothing from the server.

### Browser Linux (unkernel) route

- `/unkernel/` (`unkernel_routes.go`, `registerUnkernelRoutes` in `registerUIRoutes` before the recovery check) serves `ui/unkernel/` from the web asset set through `internal/unkernel`, whose `AGENTS.md` owns the header, CSP, Range and caching rules. Session auth is the generic one; `unkernel.enabled` (read per request from `ConfigSnapshot`) off answers 403; a missing asset set 503. The handler replaces what `securityHeadersMiddleware` and the auth middleware set before it (CSP, `X-Frame-Options`, `Permissions-Policy`, `Cache-Control`, `Pragma`). `gzipRequestEligible` skips `/unkernel/release/`. The desktop capability `unkernel` needs `unkernel.enabled` and `virtual_desktop.enabled`. Route contract: `/unkernel/`, GET/HEAD, `session`. Verify `go test ./internal/server -run '(?i)(Unkernel|GzipMiddlewareSkipsUnkernel)' -count=1` and `go test ./internal/audit -run Manifest`.
- `/api/unkernel/wisp` (`unkernel.NewWispHandler`) and `/api/unkernel/status` (`handleUnkernelStatus`) share the gate `unkernelBrowserRefusal(cfg, r, partOn)` through `unkernelNetworkRefusal` (`partOn` = `unkernel.network.enabled`). The gate conditions:
  - both `unkernel.enabled` and the part's switch on;
  - no `Authorization` header;
  - with login on, a valid session (`IsAuthenticated`, re-checked every 2 s on open connections);
  - with login off, a direct loopback peer and loopback request authority. Proxy configuration or forwarding headers require login. The trusted-proxy middleware captures forwarding-header presence before sanitization.
  The WebSockets use `requestOriginMatches` with the trusted request scheme and authority. The connection limit is keyed on `sessionNonce`, or `local` for direct loopback when login is off. Wisp uses the current `ConfigSnapshot` to admit streams and revoke open LAN streams. Route contract: `/api/unkernel/`, GET, `session`, `application/json` and `websocket`.
- `/api/unkernel/bridge` is the agent bridge (`unkernel.NewBridgeHandler`, hub from `unkernelBridgeHub`, created once per `Server`). Its gate is `unkernelBridgeRefusal`, the same shared refusal with `partOn` = `unkernel.agent_access`. Its 403 texts are keyed by reason: `off` (`unkernel.enabled` or `unkernel.agent_access`), `login`, `session` ("The AuraGo session is not valid.") and `token`. `registerUnkernelRoutes` publishes the hub to the agent tool (`tools.SetBrowserLinuxBridge`); `withdrawUnkernelBridge` takes it back when the server stops, unless a newer server has published its own. The route contract is `session` and `websocket`; the protocol lives in `internal/unkernel/AGENTS.md`.
- `/api/unkernel/status` answers `network`, `reason`, `agent`, `agent_reason` and `lang`. `agent_reason` is `off`, `login`, `session`, `token` or `network` (the bridge may connect, but while `unkernel.network.enabled` is on the agent tool also needs `agent.allow_network_requests`). The response carries no page data and is `Cache-Control: no-store`.

### Code Studio

- Every WebSocket of Code Studio passes `permitSocket` and is wrapped with
  `newCodeStudioSocket` (`code_studio_access.go`). The opener's login or token,
  the Desktop, Code Studio and, for the container, Docker are checked for every
  input and four times a second. When the access ends, nothing more reaches the
  program and the socket closes within a second: 4401 after a logout, an expired
  login or a revoked token, 4403 after a setting, 1012 when only the programs were
  ended. The page must not reopen 4401 and 4403 by itself. A renewed cookie of the
  same login keeps the socket (`sessionStillValid`). A run outlives the logout.
  Verify `TestCodeStudioSocket*` and `TestCodeStudioAccessRefusals`.
- `virtual_desktop.code_studio.enabled` gates every route except `status` and the
  stop and removal of a run: `requirePermission`, `permit` and `permitSocket`
  answer 403 `code_studio_disabled`. `codeStudioBackendByID` and
  `beginCodeStudioProcesses` check it for callers without a request. Switching it
  off ends runs, terminals and language servers. Verify
  `TestCodeStudioRoutesNeedTheSwitch`.
- Every route of Code Studio but the sockets and the pages behind a token is registered with
  `codeStudioRoute` (`code_studio_request.go`). The gate notes what it has allowed, and the
  context of the request ends when `codeStudioAccess.refusal` refuses that. All writers of
  errors ask `codeStudioCause`, so an answer names the setting or the login that has ended
  the work, never what the work said while it was ended, and has `may_have_changed` when
  files or the repository can be different. A handler that has only looked so far calls
  `changesNothing`. A step that must not stop halfway runs under `toTheEnd`: only a setting
  ends it, neither the page nor its login. A handler that ends itself with
  `beginCodeStudioReading` is registered with `codeStudioLongReading`. Nobody asks for a
  setting while holding the lock of a `codeStudioRequest`, because the change of a setting
  calls `end`. Verify `TestCodeStudioRoutesNameTheRealCause` (Linux),
  `TestCodeStudioRoutesKnowTheirRequest` and `TestCodeStudioUndoEndsWithASetting`.
- Saving a setting never waits for a job in the container. `changeSettings` publishes under
  `DesktopMu` and hands the container over without its lifecycle lock;
  `Server.desktopContainerEnds` counts what still ends, the next service and the shutdown
  wait for that, not the page. Without Code Studio the desktop keeps its service. Verify
  `TestCodeStudioSettingsDuringContainerJobs`, `TestDesktopServiceStaysWithoutCodeStudio`,
  `TestCodeStudioContainerOffAndOnAgain` and `TestShutdownWaitsForTheContainer`.
- Saved settings end work of Code Studio only when `codeStudioAccess.refusal` refuses it
  afterwards. Its requests, programs and agent turns carry `withCodeStudioWork`, which
  gives them a registry of their own (`desktop_operation.go`). A feature that has to end
  the work that its own setting no longer allows calls `desktopRuns.revoke()`;
  `revokeDesktopRuns` ends both and belongs to the Desktop and Code Studio switches, the
  read-only mode and the shutdown. Work in the container also ends with another Docker
  host. A changed Desktop setting leads to a new Desktop service, which takes the
  container over with its programs (`HandOverCodeContainer`, contract in
  `internal/desktop/AGENTS.md`). Verify `TestCodeStudio*SurviveOtherSettings`,
  `TestCodeStudioContainerSurvivesOtherSettings` and
  `TestOtherSettingsStillEndOtherDesktopWork`.
- Nothing calls the client of a pooled SSH connection directly: the SSH and SFTP
  libraries wait without end for a host that keeps the connection but does not
  answer. Use `openSession`, `startSession`, `ask`, `hangUp`, `files(ctx)` or
  `codeStudioSSHAnswer` (`code_studio_ssh_calls.go`). A silent connection leaves
  the pool, so the next request opens another one. Hold no lock during such a
  call. Verify `TestCodeStudioSilentSSHHost*`,
  `TestCodeStudioRunEndsOnSilentSSHHost` and `TestCodeStudioRetiredSSHConnection`.
- Managed terminal and Run retain the container image's environment with
  non-login shells. Git uses the backend's argument-vector Git and Exec methods. Login profiles
  must not hide installed toolchains. Explicit exec arrays stay unchanged. Verify
  `TestNormalizeCodeStudioExecCommandPreservesEnvironment` and the terminal tests.
- Each request binds the Docker adapter and acquired container ID to the same
  current Desktop service configuration. Route registration never freezes the
  adapter. A terminal holds a container lease until upgrade/exec failure,
  disconnect or cancellation; status exposes `active_terminal_sessions`.
  Verify `TestCodeStudioOperationBindsCurrentDockerHostAndContainer`,
  `TestCodeStudioStatusUsesLiveReadOnlyPolicy` and the terminal lease tests.
- Save and upload share `code_studio_files.go`: bounded file bytes travel as a
  single generated regular staging file through the Docker archive API. Never
  embed contents in exec arguments. The normal container user verifies the
  staged digest and installs through no-follow directory descriptors.
- `code_studio_paths.go` traverses relative to no-follow directory descriptors
  for move, delete, mkdir, list and search. Delete removes links themselves;
  recursive search skips links. Never substitute a preliminary realpath check
  for anchored operations. File GET/download resolve internal links with bounded
  descriptor-relative traversal; each read independently enforces confinement,
  regular-file type and the size limit. The response retains the physical path.
  List records end in NUL; search frames filename + NUL + line:preview + LF.
  Preserve colons, newlines and edge spaces in names. Search caps individual
  output lines at 1 MiB and total output at 16 MiB. Keep bounded matches out
  of failure diagnostics. Interactive local searches with `allow_partial=true`
  may omit children denied at open time (`unreadable`, script exit 3) and whole
  matches beyond the line or total limit (`oversized` and `truncated`, exit 4).
  Exit 5 reports both. Denied roots, real execution errors and incomplete
  searches without opt-in still fail. SSH grep errors after matches must return `truncated`
  without guessing their cause. Git search is separate. Verify
  `TestCodeStudioSSHBackendExecGitSearch`,
  `TestCodeStudioSearchUnreadableChildren`, `TestCodeStudioRootedPaths`,
  `TestCodeStudioPathRecordsPreserveNames` and
  `TestCodeStudioDownload*`. On non-Linux hosts,
  `AURAGO_CODE_STUDIO_DOCKER_SMOKE=1` runs the path/race and Go/Node/Python/C
  acceptance in the managed image with no network or host mounts.
- A move (`code_studio_move.go`) replaces nothing by itself: 409 `file_exists` with the
  `type` of what is there. With `replace` a file or a link goes, never a folder, and the
  answer has `kept` and `not_kept` like a delete; an upload that replaces has them, too.
  Never look and rename in two steps where one is offered: `renameat2` with
  `RENAME_NOREPLACE` in the container, RENAME of the SFTP protocol over SSH. Another
  spelling of its own name is free for a file on a host that ignores case. A host without
  posix-rename gets the old file moved aside, never removed first. Verify
  `TestCodeStudioMove*`, `TestCodeStudioReplacesWithoutPosixRename`,
  `TestCodeStudioRootedPaths` (Linux) and `TestCodeStudioUploadKeepsWhatItReplaces`.
- A program whose output passes on while it comes, or that can take minutes, runs through
  `Stream` (`code_studio_stream.go`), never through `Exec` with a long timeout: when the
  request ends, `Stream` ends the program in the workspace, too, and waits for it. A start
  without an answer can have worked (`codeStudioMayRun`): whoever starts a program ends its
  tag then, and `codeStudioStrayError` says that this is not certain. A command of the page
  runs through `execCodeStudioOwned` for the same reason. `Long`
  is for what may take minutes on an SSH host; it uses places of its own. Bound every
  record with `codeStudioRecordLimit`. Scripts are files behind `code_studio_enter.sh`, which
  goes to a folder without following a link out of the workspace. From there on use `.` and
  `step`, never the path again: the folder can be a link by then
  (`TestCodeStudioFolderBecomesALink`). Scripts need a POSIX shell only and have to run with
  BusyBox. Builds of BusyBox differ: that of Debian and Ubuntu has a `grep -F` that stops at
  the first NUL and a `tar` without `--exclude`. So ask a tool for the option or the behaviour
  that is used, not for something similar. `code_studio_file_list.go` (`GET files/list`),
  `code_studio_file_copy.go` (`POST file/copy`) and `code_studio_folder_pack.go`
  (`GET download` of a folder) are built on it. A list or an archive that is not complete
  has to say so: the list by its last line, the ZIP by breaking off or by its note file. A
  copy appears under its name in one step, and only when `cp` ended with 0 and names, kinds
  and sizes agree with the source (`compare` in `code_studio_file_copy.sh`). Its hidden folder
  ignores itself with a `.gitignore` and is noted in `code_studio_copies`, so that the next use
  of the workspace removes what a crash has left. A request that reads for a long time runs behind
  `beginCodeStudioReading` and writes through `codeStudioLongAnswer`
  (`code_studio_long_reading.go`): it ends within a second with the login, the token or the
  setting that has allowed it, also while the page takes nothing, and its program with it.
  The archive of a folder ends after `codeStudioPackTime` at the latest. What tar prints
  comes from the host: no name in the ZIP leads out of its folder, and nothing lies behind a
  link of the archive.
  Verify `TestCodeStudioCopy*`, `TestCodeStudioLongReading*`, `TestCodeStudioFileList*`,
  `TestCodeStudioFileCopy*` and `TestCodeStudioFolder*` on Linux, and after a change of
  `Stream` or of the image `TestCodeStudioFilesRealImage`.
- Every error of these routes is `{error, code}` (`code_studio_errors.go`); only the login
  gate and the previews keep their own answers. Never use `jsonError` or `http.Error` and
  never answer with the text of a program, a host or the system: it goes to the log, the
  answer has a sentence. `codeStudioAnswerTo` gives any error of a workspace its status,
  code and sentence, `codeStudioGitFailure` any failure of Git; add a new case there and to
  the table of codes. Judge a program by its exit code first. Words in its complaint count only
  without the names in it (`codeStudioWithoutNames`), because a file can be called "no space
  left". Only `git_commit_failed` and `git_hook_refused` show the output, because
  it comes from a hook of the user. Verify `TestCodeStudioSourcesWriteNoErrorWithoutACode`,
  `TestCodeStudioRoutesAnswerErrorsWithACode` and `TestCodeStudioAnswerTo`.
- The Code Studio terminal rejects an empty or foreign `Origin` with HTTP 403
  before the container starts and before the WebSocket upgrade.
  `CheckOrigin` is `desktop.SameHostWebSocketOrigin`. Verify
  `TestCodeStudioTerminalRejectsEmptyOrForeignOrigin`.
- The Code Studio terminal attaches a TTY exec as user `developer` in
  `/workspace`. The command is `["/bin/bash"]` with no `-l`, or `["/bin/sh"]`
  when that create or start fails. `TERM=xterm-256color` and
  `AURAGO_TERMINAL_SESSION` match the admin terminal. Binary frames are
  keystrokes and output. Text frames are only resize and `{"type":"end"}`.
  Closing the socket does not send EOF or Ctrl-C. `{"type":"end"}` runs the
  shared hangup helper. `containerTerminalExecPayload` stays free of `User`
  and `WorkingDir`. If the TTY cannot be created, the handler logs
  `code studio terminal fell back to line mode` once, writes `{"type":"line"}`,
  and uses the line terminal. Verify `TestCodeStudioTerminalAttachesATTY`,
  `TestCodeStudioTerminalUsesSHWhenBashCannotBeCreated`,
  `TestCodeStudioTerminalCloseDoesNotEndTheShell`,
  `TestCodeStudioTerminalFallsBackToLineMode` and `TestCodeStudioTerminal*`.
- File PUT accepts additive `create_only`; New File must use it. Exclusive
  creation returns HTTP 409 on collision; overwrite publishes a complete sibling
  file atomically and preserves executable mode. Failed transfers leave the
  target intact. Keep Desktop/Docker write gates, workspace confinement and
  cleanup on failure. Verify `TestCodeStudioWrite*`, `TestCodeStudioUpload*`,
  `TestCodeStudioFailedTransfer*` and the Linux install-script tests.
- The line terminal remains the TTY fallback. It drains bounded WebSocket
  input in order, retains incomplete UTF-8/lines and collapses CRLF across
  frames. It ignores resize. Simple literal `cd` validates an accessible
  physical directory inside `/workspace` before changing session cwd; compound
  shell commands do not persist cwd. Stop on cancellation or socket failure.
  Verify `TestCodeStudioTerminal*` including the WebSocket test.
- Code Studio Git runs on the request's Docker or SSH backend. Status uses
  porcelain v1 with `--branch --untracked-files=all` and NUL-delimited records.
  Keep both index/worktree columns and `original_path` for renames and copies.
  Tracking counts are local. When ahead, `tracking.outgoing` previews up to ten commits in the local upstream-to-tip range.
  Only a missing repository offers initialization. Verify `TestCodeStudioGitSyncAndStashRoundTrip`.
  Preserve filename bytes through diff requests and use `--literal-pathspecs` for
  Git file operands. Missing repositories and empty logs expose no Git diagnostics
  as repository data. Verify `TestCodeStudioGitFailuresAreNotRepositoryData` and
  `TestCodeStudioGitUsesLiteralPathspecs`. Search uses
  an explicit grep pattern operand (`-e`) and option terminator (`--`).
  The default is 200 matching lines. Set `truncated` when more lines remain and `preview_truncated` on a shortened Git result.
  A shortened preview cannot authorise a bulk replacement. Verify `TestCodeStudioGitSearch`.
  An invalid line before that cap still fails the search. Verify
  `TestCodeStudioGitPorcelain*`, `TestCodeStudioSearchLeadingDash*` and
  `TestCodeStudioSearchCapsResults`.
- What only shows a repository runs nothing that the project brings; what the user starts
  runs as in the terminal, with its hooks and filters. Every GET, the checks before an
  operation, the context of the AI and the look around a turn of the agent only show.
  `code_studio_git_command.go` is the only place that begins a Git command: `codeStudioGitArgv`
  or `codeStudioGitCommand` in Go, `ask_git` in a script behind `codeStudioGitShell`. Both
  bring `codeStudioGitSettings`, which switch off settings that run a program without need. A
  command that compares files (`status`, `diff`, `blame`) goes through
  `code_studio_git_look.sh`: in the same call it asks for the filters, extensions of git-lfs and
  hooks in the settings of the repository, and switches off what is
  neither in the settings of the user, nor written by git-lfs or git-crypt, nor allowed.
  Never keep that answer for a later command. The agent can write every file outside of
  `.git`, so a file with settings that lies there (`include.path`, the settings themselves) is
  an entry of its own: without a consent nothing runs that compares files (exit 95,
  `programs_blocked`). Every command in a repository goes through `own_tree`, also one in the
  workspace itself: it refuses a repository whose files or settings are of another folder
  (`git_files_elsewhere`), and `submodule.recurse` is off, so no command reaches into another
  project. Nothing looks into a submodule either (`--ignore-submodules=dirty`), it is a
  repository of its own in the list. The check goes into the folder and the command stays there:
  name it with `codeStudioGitHere`, never with `Info().Root`, behind which another project can lie
  by then. A consent ends with its folder: call `forgetGitConsent` wherever a folder of the
  workspace goes, comes or is replaced. `code_studio_git_programs.go` has the consent (`programs*` in the status,
  `POST git/programs`), one for each repository of a workspace and for exactly these commands,
  in the database of the desktop and not in the workspace. What is switched off can make a
  file look changed that is not, so a check may not refuse for a ` M` alone
  (`codeStudioGitUnsure`). Pass `--no-ext-diff` and `--no-textconv` where Git knows them. A
  script goes to an SSH host as one command, for which Dropbear takes 9000 bytes. A new route
  that shows something of Git belongs in `studioGitReads`, a new setting that runs a program in
  `studioGitTraps`, a new layout of a repository in `studioGitForeignTraps`. Verify
  `TestCodeStudioShowingRunsNoProgramOfAProject`, `code_studio_git_foreign_test.go`,
  `TestCodeStudioWorkspaceThatIsAHiddenRepository`,
  `TestCodeStudioGitCommandsComeFromOnePlace`, `TestCodeStudioGitScriptsFitIntoAnSSHCommand`
  and `TestCodeStudioGit*Programs*` on Linux.
- A Git command that only reads runs with `GIT_OPTIONAL_LOCKS=0` and `GIT_NO_LAZY_FETCH=1`,
  one that writes without them: a switch in a partial clone has to load objects.
  `codeStudioGitReads` (`code_studio_git_command.go`) decides by the command and takes an
  unknown one for a writing one; add new reading commands there. Scripts for
  `codeStudioGitRunReading`, `codeStudioGitLooking` and `codeStudioGitScript` only read.
  Verify `TestCodeStudioGitReads*`.
- GET `/api/code-studio/status` omits `workspace_host_path`. `network` follows
  the configured mode until the container is running, then the inspected Docker
  mode. `read_only` mirrors the desktop grant. A failed inspect keeps the
  configured network and still returns status. Verify
  `TestCodeStudioStatusOmitsHostPathAndReportsInspectedNetwork`.
- Git branch changes are POST. GET lists branches and returns 405 when
  `action` is `create` or `switch`. POST runs `git switch`, `git switch -c`
  or `git branch -d` with the sanitized name as its own argument. Commit stages
  only the given paths with `git add --`, unless `add_all` is true. A commit
  with neither stages only the index. The message is a `git commit -m`
  argument. Missing name or email returns 409 `git_identity_required`.
  Identity writes only `git config --local user.name` and `user.email`.
  Verify `TestCodeStudioGitBranchGetDoesNotMutate`,
  `TestCodeStudioGitCommitStagesOnlyGivenPaths` and
  `TestCodeStudioGitIdentityIsLocal`.
- `code_studio_git_patch.go` caps diffs at 512 KiB. Preview untracked files
  through the bounded workspace reader. Single changes are staged as whole
  content by `git/stage-content`; never accept a client patch.
- `code_studio_git_sync.go` accepts explicit POST actions for configured
  remote names only. Check branch, HEAD and tracking target before pull or
  push. Pull requires a clean checkout and fast-forward; it fetches first and then moves
  the branch itself (`codeStudioGitForward`), because `git pull` replaces ignored files
  without a word (`TestCodeStudioGitPullSparesWhatGitIgnores`). The fetched commit comes
  from a ref that only this pull knows (`code_studio_git_pull.go`), never from `FETCH_HEAD`,
  which a fetch in the terminal writes too; no such ref stays behind
  (`TestCodeStudioGitPullTakesItsOwnCommit`). Push one branch,
  never force. Keep remote URLs and network command output out of responses.
  `code_studio_git_stash.go` lists and previews stashes by object ID. Saving
  includes untracked files. Run stash without path operands or the global
  `--literal-pathspecs` flag so Git can clean the saved untracked paths.
  Applying requires a clean tree and keeps the stash.
  All mutations require Desktop write access and a writable workspace.
  Verify `go test ./internal/server -run '^TestCodeStudioGit' -count=1`
  with Git installed for the local remote, stash and hunk round trips.
- Merge, rebase, cherry-pick and revert are `POST git/operation`
  (`code_studio_git_operation.go`), never a command of the page. The answer describes the
  repository as it is afterwards (`code_studio_git_operation_state.go`), not what Git has
  printed. The request may end, the operation does not; a start that a setting or the time
  limit interrupts is taken back. One place knows what is in the way of files that Git is
  about to write: `code_studio_git_way.go` with its script. Everything counts that exists
  there and is not this same file in the index, ignored or not. Every command that writes
  files asks it first (`checkCodeStudioGitWay`), with all commits that it replays and not
  only with their sum, and gets `--no-overwrite-ignore` where Git has it. A new one belongs
  into the table of `TestCodeStudioGitReplacesNothing`. `abort` and `skip` always lead on:
  `keepCodeStudioGitLosses` (`code_studio_git_risk.go`) puts what they remove into the local
  history, `giveUp` stages it so that Git has no reason to refuse, and only what the history
  cannot keep is a refusal, with the names. Files whose changes are hidden with
  `--assume-unchanged` get `--skip-worktree` for the length of an operation and of a saved
  stash (`code_studio_git_hidden.go`), because Git resets them without a word. `continue` and a commit that ends a merge look
  for the marks of conflicts in what is staged (`code_studio_git_markers.go`). A commit
  without parents in a shallow clone is `git_history_incomplete`, never the first one. A
  name of a request becomes a full ref or a hash first (`findCodeStudioGitCommit`). Drop a
  stash by its hash only, and let a drop that has begun come to its end. Verify
  `TestCodeStudioGitReplacesNothing`, `TestCodeStudioGitWayOf*`, `TestCodeStudioGitGiveUp*`,
  `TestCodeStudioGitNeverCommitsMarkers`, `TestCodeStudioGitSparesHiddenChanges`,
  `TestCodeStudioGitOperation*`, `TestCodeStudioGitCheckout`, `TestCodeStudioGitPageLeaves`,
  `TestCodeStudioGitStashByHash`, `TestCodeStudioGitFetchUnshallow` and
  `TestCodeStudioGitGraphOfBranch` on Linux.
- The Code Studio agent chat prepares its turn through
  `buildDesktopAgentContext`: the code-studio context states that a
  `/workspace/<name>` container path equals the workspace-relative `<name>`
  path of `virtual_desktop_files` (the container binds that workspace at
  `/workspace`) and directs file changes through `virtual_desktop_files
  write_file` plus `virtual_desktop_apps open_in_app` with app id
  `code-studio`. Never claim a Code Studio file is unreachable because of the
  `/workspace` prefix; no separate filesystem route replaces the desktop file
  tools. Verify `TestBuildDesktopAgentPromptMapsCodeStudioWorkspacePaths`.
- A Code Studio chat turn (`code_studio_agent_turn.go`) has the session
  `code-studio:<workspace>:<conversation_id>`; every other Desktop chat keeps the
  shared session. An unusable conversation ID or an unknown mode is refused, never
  answered in the shared chat. Mode `ask` offers reading tools only and carries
  `desktop.WithReadOnly`, which each writing path has to respect, also for
  co-agents. Verify `TestCodeStudioConversations*`, `TestCodeStudioTurnRefuses*`,
  `TestCodeStudioAsk*` and `TestDesktopChatSessionFor`.
- The agent of Code Studio does not get files with credentials
  (`code_studio_agent_secrets.go`): it neither reads, searches, replaces nor deletes one for which
  `codehistory.HoldsCredentials` says yes, in an SSH workspace always, on the desktop
  during a Code Studio turn (`desktop.WithContentGuard`, both modes and co-agents). Both
  the path and what a link leads to count. For a whole file a key header alone is no
  secret, because source code that checks for keys has one, too. A search lists the files
  that it left out by their names, whether or not they match: an answer that depends on
  the query would let somebody guess a value. A folder with
  such a file in it is not deleted either: the local history has no copy, and a
  checkpoint only within its limits and for some days. The exception are folders that a
  command fills again (`codeStudioInstalledDir`). Shell commands and Python are not
  covered; no text may say so. A new name belongs in `codehistory/sensitive.go`, with
  a line in both tables of its test. Verify `TestCodeStudioAgentWorkspaceKeepsCredentials`
  (Linux), `TestCodeStudioTurnDoesNotGetCredentials`,
  `TestCodeStudioTurnDoesNotDeleteCredentials`,
  `TestCodeStudioTurnContextsKeepCredentials` and `go test ./internal/codehistory`.
- The agent writes nothing into a folder `.git`, in no spelling and through no link: settings
  and hooks are commands, and a tool for files asks nobody. The desktop service refuses it for
  every change with `SourceAgent` (`internal/desktop/AGENTS.md`), `codeStudioAgentWorkspace.Write`
  and `confineWrite` for an SSH workspace. Verify `TestCodeStudioAgentWritesNothingIntoGit*`.
- During the same turns the folder of the desktop is closed to every tool that is not one
  of the desktop service (`withClosedWorkspace` in `code_studio_agent_folder.go`; contract of
  `tools.WithClosedFolder` in `internal/tools/AGENTS.md`). Only the desktop service keeps
  credentials back and reports a change to the checkpoint. The tools that run programs are
  not closed: `codeStudioShellTools`, which the checkpoint notes, and
  `agent.ShellAndPythonTools` have to be the same list. Verify
  `TestCodeStudioTurnClosesTheDesktopForOtherTools`,
  `TestCodeStudioTurnContextsCloseTheDesktop` and
  `TestCodeStudioNotesTheToolsThatAreNotClosed`.
- The host of an open SSH workspace is closed in the same way (`remote.WithClosedHost`,
  contract in `internal/remote/AGENTS.md`): no file transfer and no command of a remote
  device gets there, whatever the inventory calls it. On other machines both stay allowed,
  and the checkpoint notes the ones that change something (`codeStudioChangesUnseen`).
  `execute_remote_shell` runs a program and stays open like the other ones. Verify
  `TestCodeStudioTurnClosesItsSSHHost*` and `TestCodeStudioNotesChangesOnOtherMachines`.
- `GET conversations` lists the sessions of one workspace from their messages
  (`memory.SessionOverviews`). Reading them needs the scope of the chat itself, `admin`.
  A conversation of another workspace is unknown, not forbidden. Titles pass
  `security.RedactForDisplay`. Deleting goes through the privacy deletion, is refused
  while a turn runs and keeps the checkpoints: they are the only way back for the
  files. Both answers say `running`, read before the messages: true while a turn holds or
  waits for the conversation. Its ID is never used again; a turn in it answers `invalid_conversation`. Verify
  `TestCodeStudioConversation*`.
- `context.attachments` of any Desktop chat (`desktop_chat_attachments.go`) belong to
  one turn and never reach the history. They are checked before anything runs, and each
  goes through `desktopExternalData`. No chat context carries a secret to a model:
  `current_content`, `selected_text` and every attachment are dropped when they show
  credentials, and the model is told that they were withheld. Of `output` and `problem`
  only the values are covered (`codeStudioCoverCredentials`), because the reason of a
  failure stands beside them. A new field with user content needs one of both. Verify `TestDesktopChatAttachments*` and
  `TestDesktopChatWithholdsSecrets*`.
- `codeStudioShowsCredentials(path, excerpt)` (`code_studio_credentials.go`) is the one
  question for whatever the page sends or Git compares: chat context, AI routes and
  diffs. It asks `codehistory.HoldsCredentials`, as the tools of the agent do with whole
  files, and adds only what an excerpt lacks. No caller keeps a rule of its own; a new way
  to a model needs a line in `TestCodeStudioComposerLoginReachesNoModel`.
- A broken Desktop turn has a `code` in `llm_stream_done` (`desktop_chat_errors.go`)
  beside its text. `prepareDesktopAgentTurnWithOptions` refuses a turn without any model
  only after the router has chosen, and lets an incomplete provider and a fallback
  through: every channel that prepares a turn shares it. Run the tests of all its callers
  when it changes. `POST /api/desktop/chat` answers with the same text and code and a status
  that is not 200 (`answerDesktopChatFailure`), and still names the checkpoint of what the
  broken turn has changed. Verify `TestDesktopTurnFindsItsModel`, `TestBrokenTurnHasACode`,
  `TestDesktopTurnErrorCode` and `TestDesktopChatFailuresAreTheSameOnBothRoutes`.
- `POST ai/complete` leaves files alone that Git ignores (`code_studio_ai_ignored.go`),
  because nobody asked for that request. It asks Git once per file, for the file and its
  related ones in one call, and keeps the answer: 60 seconds as it is, 10 minutes while a
  new one is fetched. The question outlives the request, since a page aborts requests with
  every key, and ends with the server. Without an answer nothing is sent:
  `ai_file_unchecked` with the reason `waiting` or `no_answer`, so that a host that is
  silent for good does not look like a model without ideas. No Git and no repository are
  answers. The other AI routes are asked for by the user and do not check. Verify
  `TestCodeStudioAICompleteLeavesOut*`, `TestCodeStudioAICompleteWithoutGit`,
  `TestCodeStudioAICompleteNeedsAnAnswer` and `TestCodeStudioIgnoredFiles*`.
- `code_studio_ai_limits.go`: the slots for AI calls protect the server and the account at
  the provider, so they count for the whole server. A caller without a running call gets in
  although they are taken; otherwise one browser could answer the others with `ai_busy`. The
  calls per minute count for each caller. Verify `TestCodeStudioAISlotsAreFair`,
  `TestCodeStudioAIBusy` and `TestCodeStudioAILimiter`.
- Code for the AI routes goes to a model without its credentials
  (`code_studio_ai_mask.go`). `codeStudioAIData.block` replaces each by a name with a random
  id, so new workspace text has to go through `block`. Hide before you cut: half of a token
  is no longer recognised. A name never gets into a file: ghost text with one is dropped, an
  edit gets the credentials of its own selection back and fails with `ai_secret_copied` for
  any other, and text for people shows `[redacted]`. A value that only the name in front of
  it calls a credential (`password = "…"`) is hidden as well, but an edit may write it
  again anywhere in its file: in a test it stands in every second line. Excerpts are checked for private keys
  with `codehistory.ShowsPrivateKey`, which also knows the end and the middle of a key;
  whole files with `HasPrivateKey`. The Desktop chat does not mask tokens, because its agent
  could write a name into a file. Verify `TestCodeStudioAI*Credentials`,
  `TestCodeStudioAIHidesAssignedPasswords`, `TestCodeStudioAIMask`, `go test ./internal/security -run CredentialSpans` and
  `go test ./internal/codehistory -run PrivateKey`.
- An AI request that AuraGo ends while its page is still there answers with the code of
  `codeStudioAccess.refusal`. Without a refusal it is 503 `interrupted`, which the page may
  repeat by itself. Never name a reason that was not looked up
  (`codeStudioAccess.interruption`). Verify `TestCodeStudioAIEndsWithTheRealReason`.
- `ai` in `GET status` names provider and model, never a key, an address or a call to a
  model. `line_text` of a review finding comes from the diff, never from the answer, and is
  empty when it shows a credential. Verify `TestCodeStudioStatusAboutAI` and
  `TestCodeStudioAILineText*`.
- A turn with `checkpoint_id` claims that checkpoint before it starts, or does
  not start. Its recorder learns about changes from `desktop.MutationObserver`,
  the SSH file tool and a comparison around each SSH command, and writes to
  `internal/codehistory` in the background. Recording never blocks or fails the
  agent; whatever is missing must show as `truncated`, `interrupted` or
  `unlisted`. Routes that change workspace files call `notifyWorkspaceChange`
  with the paths, so that work of the user is not taken for the agent's. Verify
  `TestCodeStudioTurn*`, `TestCodeStudioAborted*` and `TestCodeStudioCheckpoint*`.
- The comparison (`code_studio_agent_turn_git.go`, scripts in
  `code_studio_agent_turn_script.go`) only reads the repository: no index
  refresh, filter, hook or file system monitor, and its temporary folder is
  removed. The scripts are POSIX sh and have to work with mawk, gawk and BusyBox. Verify
  `TestCodeStudioCommand*` and `TestCodeStudioUndoOfCommandsIsExact` on Linux.
- A new file of a command counts as brought in from elsewhere (`mixed`) unless it was
  changed while the command ran; a birth time, where the system has one, can only add to
  that. It may be the only copy, so undoing asks first. Both ends of that time are files
  of the snapshot itself, so the clock is the one of the host. A clock that jumps, or a
  tool that keeps old times (`cp -p`, `tar x`, a warm pnpm or yarn 1 cache), causes a
  question too many, never one too few. Verify `TestCodeStudioUndoAsksForTheOnlyCopy`,
  `TestCodeStudioUndoWith*` and `TestCodeStudioUndoOfInstalledFilesDoesNotAsk` on Linux.
- An undo and a turn of the agent never run in one workspace at the same time:
  `beginCodeStudioTurn` waits for the undo and then answers 409 `restore_running`, the undo
  answers 409 `agent_working`. Every turn that began has to `finish`. Verify
  `TestCodeStudioUndoAndTurnKeepApart`.
- Undoing a turn (`code_studio_checkpoint_{undo,restore,report}.go`) changes
  nothing and answers 409 `checkpoint_stale` when a file is not as the turn left
  it. With `force` the current content goes to the local history first
  (`code_studio_keep.go`). `not_kept` names everything that the undo takes away and the
  local history does not have, also what the agent wrote itself: secrets, binary files,
  links, the rest of a long list. `count: 0` promises that all of it can come back.
  Contents return through `saveCodeStudioFile`, a file is
  compared again right before it is removed, folders are removed only when
  empty, and the answer names exactly what is back. After a lost SSH connection
  the undo looks again; if that fails too, the outcome of a file with an `ssh_*`
  code is unknown. The local workspace is undone through the Desktop service and
  needs no container. Verify `TestCodeStudioUndo*`.
- Files over 2 MiB are not kept in a checkpoint. They come back only by moving, so
  the recorder follows where their content went (`carried`, `rewritten`). Never
  take equal size and time for equal content: when an undo could not tell two
  such files apart, `codehistory.Checkpoint` reports them as not restorable.
  Verify `TestCodeStudioUndoOfLookalikes`.
- The store of the local history has its own guide: `../codehistory/AGENTS.md`.
- `GET history?recovery=` searches metadata for file versions and Aura checkpoint files in the requested workspace.
  Return at most 200 rows and `truncated`. Content and restore use their existing routes. Verify `TestCodeStudioHistoryRoutes`.
- "Kept" is a promise (`code_studio_keep.go`, `secureCodeStudioFile`): the content can be
  read back for the whole time of the history, whatever is saved, deleted or cleaned up
  afterwards. Record content that is about to go with `NewVersion.Keep`, and call it kept
  only when its job ended without an error and `Version.Kept` is set. Such a version is a row of
  its own that no save merges and no limit removes; only the user's clean-up, a removed
  workspace and a new name that sounds like a secret do. One workspace may hold 128 MiB of
  them. What is not kept has a reason (`codeStudioLoss*`), and an old version ages from the
  moment something replaced it. It carries the permissions of its file, which come back with a
  file that was gone. Verify `TestPromisedVersionsStay`,
  `TestReplacedVersionAgesFromItsReplacement` and `TestCodeStudio*Promise*`.
- Before something is replaced or removed, ask `Look` (`code_studio_look.go`) what stands
  there, never `Read`: it does not follow a link, in the container, over SSH and on the
  host. What a link leads to is another file that stays. `Look` also returns the name
  without linked folders, because both names are checked for secrets. Verify
  `TestCodeStudioLinksAreNotKept`, `TestCodeStudioSecretsBehindALinkedFolder` and
  `TestCodeStudio*SaysWhyNothingIsKept`.
- Code Studio language servers are `gopls`, `typescript-language-server`,
  `pyright-langserver`, `clangd` and `wasbas-lsp` (`codeStudioLSPServerFor`,
  language `wasbas` for `.bas`). The SSH capability probe reports
  `lsp.wasbas`, and the runtime acceptance script runs `wasbas-dev run
  hello.bas` and `wasbas-lsp --version` in the managed image, which builds
  both tools in its own stage (`deploy/docker/AGENTS.md`). An installation
  without WasBas sources builds the image without that stage. Verify
  `go test ./internal/server -run 'CodeStudio|WasBas' -count=1`; Security
  Gates repeats both tool checks inside the image.
- A test never talks to the Docker Engine of its computer. An empty `docker.host` is that
  engine, and a changed setting can give a test server a desktop service without the
  fakes of the test, which would replace the container of the user. Test servers therefore
  have the address `noDockerEngine`. Verify `TestCodeStudioTestServersReachNoEngine`.
- Only a count of zero from the end script ends a run or a debugger. A group of which
  something survives, or that could not be counted, stays in a list
  (`code_studio_runs_leftovers.go`, `codeStudioDAPSessions`), and the next start in that
  workspace tries again. Known survivors are tried in the background, so that no start
  waits for them. The user sees it: `left` of a run and of its `exit` frame has the count
  and why (`other_user`, `device` or nothing), such a run is not pruned, and a debugger
  gets the notice `debugger_leftovers`. What an earlier AuraGo process left behind has no
  run and goes only to the log. Verify `TestCodeStudioRunSurvivorsAreTriedAgain`,
  `TestCodeStudioRunSweepIsRepeated`, `TestCodeStudioRunLeftoversTakeTurns`,
  `TestCodeStudioRunTellsWhatIsLeft`, `TestCodeStudioDAPSurvivorsAreTriedAgain` and on
  Linux `TestCodeStudioEndScript*`.
- With `left.can_end` a stop of the ended run is one more try, for a user who does not want
  to start something first. `stopping` lasts until a try has answered, whoever began it, and
  the state of the run stays. Verify `TestCodeStudioRunEndsItsRest`.
- A browser sends `POST runs` again when the connection breaks. `request` names the start:
  the same name in a workspace gives the same run, and a second request waits for the first
  one, because that can still come to nothing. Verify `TestCodeStudioRunStartsOnceForARequest`
  and `TestCodeStudioRunRequestAtTheSameTime`.
- `entry` of `POST runs` is a mark of the page: it comes back with the run, has no
  meaning here and stays out of the log. `dir` of a clone is relative to the
  workspace in every run, and the whole path only in the answer of `POST clone`.
  Verify `TestCodeStudioRunEntry` and `TestCodeStudioClone`.
- The desktop event `code_studio_run` (`code_studio_runs_events.go`) reports the
  start and the end of a run with IDs, state and codes only, never a name, a command
  or a path. A short run has only its end, and a flood is thinned out to ten events
  a second. The last event always comes, so a page reads `GET runs` after one that
  it does not know. Tokens with `desktop:read` get those of the container, SSH
  needs `desktop:admin`. Verify `TestCodeStudioRunEvents*`.
- `codeStudioToolChecks` names the tools of a workspace. `missing_tools` of a new
  project and `Tools` of a template use the same names. A check starts the tool and
  must neither write to the home folder nor download something. `GET tools?refresh=1`
  checks again, at most every five seconds. Verify `TestCodeStudioTool*`, on Linux
  too, and after a change of the image `TestCodeStudioToolsRealImage`.
- On an SSH host the debug adapters may lie in `$HOME/.local/share/aurago/{bin/dlv,debugpy,js-debug}`.
  `codeStudioDebugAdapterPaths` is the only place that knows it, for `GET tools` and for
  the start scripts, and looks there after everything the user already has. Nothing in there
  starts if it, or a folder above it up to the home folder, is a link, belongs to somebody
  else or is writable for others: `refused` says why, a debugger answers
  `debugger_folder_unsafe`. AuraGo installs nothing on a host. `codeStudioDebugInstalls` has
  the commands that the page shows and the user starts, with the versions and checksums of
  `Dockerfile.code-studio`; change both together. Verify `TestCodeStudioDebugInstalls*`,
  `TestParseCodeStudioDebugFolder` and, on Linux, `TestCodeStudioDebugAdapters*` and
  `TestCodeStudioDebugInstallCommands`.
- A GET of Code Studio never creates, replaces or prepares the container of the local
  workspace, and it loads no image: `codeStudioMayCreate` decides by the method, and a
  socket counts only behind `permitSocket`. What is missing is answered with 409
  `container_not_running` or `container_replace_needed` and `reason`
  (`codeStudioStartNeeded`). No request replaces a container on its own, except
  `POST start` with `"replace": true`, which needs the admin scope and a writable
  desktop; without it, a read-only desktop may start, too. Errors of Docker reach the
  page as a code (`codeStudioContainerError`), their text only the log. A new route
  that reads takes its backend from `backendFor(r)`. Verify `TestCodeStudioReadsChangeNothing`,
  `TestCodeStudioUseNeverReplacesTheContainer`, `TestCodeStudioStart*` and
  `TestCodeStudioAnswersDuringAnUpdate`.
- The shared Code Studio and OpenSCAD Docker adapter requires an ID and an explicit
  boolean `State.Running` from Inspect. Missing fields are not evidence of a stop.
  Verify `TestCodeStudioDockerAdapterRequiresInspectState`.
- A start that has to create something and an update are jobs
  (`code_studio_container_jobs.go`): one at a time, 202 at once, and `GET status` has the
  running or last one in `start` and `update`.
- `POST /api/code-studio/container/update` (`code_studio_container_update.go`, admin
  scope) renews the container of the local workspace and answers 202. In
  `update` of `GET status`, `code` is the step that failed,
  `message_code` what is there now. `update_available` only compares the two images
  on the host and loads nothing. The steps belong to `internal/desktop`. Verify
  `TestCodeStudioContainerUpdate*` and `TestCodeStudioDockerAdapterRemovesOnlyByFullID`.
- Code Studio `GET ports` (`code_studio_ports_detect.go`) lists listening
  sockets with one POSIX script over `/proc`. It neither starts the container
  nor keeps it from its idle stop. An SSH workspace offers only sockets of the
  login user whose process the studio started or whose folder is inside the
  workspace; a database server is never offered for its folder alone. Language
  servers, tunnels and debug adapters stay internal: the script knows Delve and
  debugpy by their command line, and of a debugged program every loopback port from
  32768 up counts as the inspector of Node. Two workspaces can share one account of a
  host: a program carries its workspace in `AURAGO_STUDIO_WORKSPACE`, and the program of
  another one counts only when its folder is inside, and then without `run_id`. A port has `run_id`, `debug_session` or
  neither. `debug_session` is the ID of the session that started the program, for
  its own login only (`codeStudioDAPSessions.byTag`): whoever knows it can take the
  place of the session after its end. `DialPort`
  (`code_studio_tunnel.{go,py}`) reaches loopback addresses only, `DialSocket` a
  Unix socket: a helper in the container, forwarding on SSH. An SSH host can forbid
  either one. Verify `TestCodeStudioPortsOf*`, `TestCodeStudioPortsNameTheirDebugSession`
  and, on Linux, `TestCodeStudioPortsScript*` and `TestCodeStudioTunnelScript*`.
- `POST ports/{port}/open` answers `url`, `mode`, `expires_at`, `limits` and
  `single_use`. The page is workspace code and never shares an origin with
  AuraGo: `gateway` is a host below `server.preview_domain` (kind `studio` in
  `preview_gateway.go`), `localhost` a host below `localhost` for a browser on
  this machine, `path` is `/code-studio-port/<token>/` with an opaque origin.
  Path mode is no shared-origin fallback: `secureCodeStudioPortAnswer` puts the
  sandbox on every answer, whoever wrote it, and `allow-same-origin` must never
  appear in it. `code_studio_port_rewrite.go` and `code_studio_port_shim.js` only
  repair addresses there; they protect nothing. Keep `codeStudioPortMiddleware`
  outside of access log, tickets and login, because the token is in the address.
- A port grant (`code_studio_port_grants.go`) belongs to one login, workspace,
  container and port. `codeStudioPortAllowed` decides for every request and four
  times a second, and the end of a grant closes its open connections. The right of
  the user is `codeStudioAccess`, as for the sockets: a renewed cookie keeps a
  preview. A grant that was opened while the login was off has no session and ends
  when the login is switched on. Whoever holds the lock of the registry or of a
  grant calls no host (`code_studio_port_dial.go`): a silent one must not keep other
  grants alive.
- What a port answers must not lead the browser to AuraGo, whose page opened it:
  `codeStudioPortURLs.follow` decides by the address that a browser resolves
  (`code_studio_port_address.go`), never by the text of the header. Its table and
  Chrome's `new URL` must agree. Answers have limits for headers and for the
  attributes of a tag, and `code_studio_port_load_test.go` holds the expensive
  pages; new rewriting needs its worst case there.
- A redirect to another host could lead back from there with the login, because
  browsers ask only who has started a navigation. One that the page of the port has not
  started itself (`openedFromOutside`) therefore gets a page of ours that goes on by
  itself (`code_studio_port_leave.go`); everybody else, also `fetch` and curl, gets the
  redirect. Keep that page without script and without `allow-same-origin`;
  `allow-scripts` is what lets it go on. `Refresh` needs no such page. Not closed: in a
  tab of `gateway` and `localhost` mode, a service worker of the page can answer a
  navigation of AuraGo with any redirect. Store apps and virtual computers leave through the
  same page (`leavePreview`, called last in the `ModifyResponse` of their proxies, on what the
  browser would get), also on a redirect to AuraGo itself. Below a path of AuraGo everything
  outside of that path counts as another host, and clicks get the page too, because nothing
  tells them from AuraGo. A new proxy for pages of others needs the same call. Verify
  `TestPreviewLeavesThroughAPage`, `TestPreviewSignsInOnAnotherHost`,
  `TestCodeStudioPortLeavesThroughAPage`
  and, with `AURAGO_RUN_BROWSER_SMOKE=1`, `TestCodeStudioPortRedirectsInABrowser` and
  `TestCodeStudioPortSignInInABrowser`.
- `code_studio_port_request.go` decides what the server learns about the user. New
  headers of a proxy belong in `codeStudioPortRequestPrefixes`, new cookies of a
  sign-on proxy in `codeStudioPortSignOnCookies`, response headers that act on an
  origin or host in `codeStudioPortSharedNames`. A password passes only after the
  server has asked this grant for one, and never next to one of a proxy.
- New `limits`, reasons and error codes of ports need a text in the studio. Verify
  `TestCodeStudioPort*`, `TestPreviewGateway*` and, with
  `AURAGO_RUN_BROWSER_SMOKE=1`, `TestCodeStudioPort.*Browser`.
- `GET dap` (`code_studio_dap*.go`) connects a page with `dlv`, `debugpy` or
  `js-debug`, one DAP message per text frame. One socket starts a program; each
  further process of js-debug gets a socket with `parent`. The bridge changes only
  paths, only for SSH and only in the fields of `code_studio_dap_paths.go`, drops
  telemetry and marks its own messages with `"seq":0`. It launches and never
  attaches: a child gets exactly the configuration its parent was asked to start.
  A failure is an `output` event with `body.data.code` before the close frame, and
  the connection then stays open until the page has answered, or it can lose both.
- A debug adapter starts programs for whoever reaches it, and an SSH host can have
  other users. None may listen on a port that they can use: Delve refuses them on
  Linux and gets a socket elsewhere, js-debug always has a socket, in a folder only
  its user can open (`codeStudioDAPPrivate`). A host that forwards no sockets gets no
  port instead: the connections to js-debug then go over its own input and output
  (`code_studio_dap_relay.go`, `code_studio_dap_start.js`), those to Delve are
  refused. Node opens an inspector port in every process of the program and offers no
  other way; the start script keeps its secret address off that port.
- Every end of a debug session, also a lost page, connection or login, ends the
  program, its processes, `/tmp/aurago-dlv-<session>` and the folder of the socket,
  on a host also an AuraGo that is gone without a word. A process that waits at a
  breakpoint must not run on before that. Nothing waits while it holds the lock of
  `codeStudioDAPSessions`. Never loosen the sandbox for a debugger. Verify
  `TestCodeStudioDAP*`, the same on Linux with `AURAGO_DEBUGPY` and
  `AURAGO_JS_DEBUG`, and after a change of the image or an adapter
  `TestCodeStudioDAPRealImage` (`AURAGO_STUDIO_IMAGE`), which also tries the ports of
  a session as another user.
- `GET debug/source` shows a file outside of the workspace in which the debugged program
  has stopped. The path must come from the adapter (`codeStudioDAPSources`), never from the
  page, which shows what projects and models have written: the answer to `setBreakpoints`
  counts only for a file the adapter had named before, the event `breakpoint` never, and
  everything below a path in the settings of a launch or in an unknown request is left out,
  because `substitutePath`, `pathMappings` and their like let an adapter name it. A new
  message that carries a source belongs in `learnSources`, a new request that reads no path
  in `codeStudioDAPPlainRequests`. `code_studio_debug_source.sh` opens the file first and
  then asks where it is, so what is checked (`secret`, `HoldsCredentials`) is what is shown.
  Rights are those of `GET dap`, asked again before the answer. A program that the user
  debugs can read all this anyway; the rules are for a page that somebody else leads. Verify
  `TestCodeStudioDAPSources*`, `TestCodeStudioDebugSource*` (Linux) and
  `TestCodeStudioDebugSourceRealImage`.
- `GET drafts/key` (`code_studio_drafts.go`) gives a page the key for the drafts that it keeps
  in the browser. It is derived from the master key (`security.Vault.DeriveKey`) for this one
  purpose and the same for every login; a read-only desktop gives it too. Without a Vault there
  is none, and the page must then store no text. Never reuse its label. Verify `TestCodeStudioDraftsKey`.
- The front end is tested with recorded conversations of the real adapters in
  `ui/testdata/code-studio-debug`. Never edit one by hand: `TestCodeStudioDAPRecord`
  makes them, also after a change of the image or an adapter. Its `README.md` has the
  call, the values that are replaced (`dapRecordRules`) and what the adapters do that is
  easy to get wrong. Verify `TestCodeStudioDAPRecordings`.
- New projects and clones share `code_studio_new_folder.sh` for the container and
  SSH. It prepares everything in `<folder>/.aurago-new` and moves it up at the end. It
  only creates: a folder with content is refused, links are not followed, and a failure
  removes exactly what this call made. Keep it POSIX sh; its exit codes from 90 belong to
  `code_studio_new_folder.go`. It can be killed at every step. The claim is the `owner`
  file, which the shell makes for one caller only (`set -C`); `mkdir` is no proof, because
  the one of Ubuntu since 25.10 can tell several callers that they made the folder. A killed
  call's file stays and the next call adds `owner+`. A name is written to `moved/` before
  the move, and `moved/` becomes `done/` when all are up; from then on nothing is undone.
  Verify `TestCodeStudioFolderKilledAtEveryStep` and `TestCodeStudioProjectsInOneFolderAtOnce`
  on Linux after every change.
- The templates are in `code_studio_templates/`: they need no download, their
  tests pass, and `run-entries.js` finds their commands. A template file ends in
  `.tmpl`, so that no tool takes it for a part of this repository. Verify
  `go test ./internal/server/code_studio_templates` and
  `TestCodeStudioProject*`.
- A project from the template `desktop-app` is made in `Apps/<name>` of the local
  workspace and then published. `POST projects/publish` signs the page again
  after a change. Both need the scope `admin` like every installation of an app,
  because they sign what is in the folder. `GET projects/publish?dir=` answers with
  the permissions in the manifest, those of the published version, the new ones and
  `revision`, which stands for the manifest as it was read. New permissions need the
  consent of the user: `POST` refuses them with `app_permissions_new` unless its
  `permissions` name them. With `revision` it refuses any other manifest with
  `app_manifest_changed`, so nobody signs a name or a start page that was swapped
  behind the question. The files of the page are signed as they are at that moment.
  Verify `TestCodeStudioProjectPublish*`.
  Its page loads `style.css` and the scripts by relative names. The sandboxed frame
  has no session: the ticket in its address opens what was published and nothing else
  (`desktop_app_ticket.go`). Verify `TestDesktopAppPassesItsTests` and
  `TestCodeStudioDesktopApp*`, in a browser with `AURAGO_RUN_BROWSER_SMOKE=1`.
- `POST clone` is a run. Only the address and the folder are arguments; the script
  and everything else travel in `Env`. Never put a login in the address, a name,
  a log or an error. `GIT_ALLOW_PROTOCOL` permits https and ssh, and http for hosts
  in the own network without redirects. It must stay the environment variable,
  because that also covers `insteadOf` and redirects. Git asks nothing, trusts
  known SSH hosts only and fetches no submodules. `reason_code` names the cause
  from Git's own lines, never from `remote:` lines. Verify `TestCodeStudioClone*`
  on Linux; Windows checks the addresses and causes only.
- `codeStudioRunSpec.Settle` runs once when the processes of a run have ended and
  before its final state is visible. It may change that state and clean up, but
  not wait for its own run.

### Forma Studio and owner chat

- `/api/desktop/layerling/ui/source.zip` remains a single seekable download
  with Desktop read permission even when Layerling is disabled. Stream
  `source-1.bin` then `source-2.bin` from the verified resource set. Check
  both parts before sending headers. Run `TestLayerlingSourceDownload`.
- The STL and 3MF artifact routes accept `unit=mm` for Layerling. The 3MF
  variant carries the selected revision's part colors and accepts paired
  `max_width` and `max_depth` in millimetres. Return the actual assembly
  factor in `X-Forma-Fit-Scale`. Ordinary downloads preserve source units.
- `POST /api/forma/models/{id}/rotate` takes `revision`, `axis` and `degrees`,
  turns the current revision as a whole and publishes the rebuilt scene as the
  next revision. It refuses a stale revision, a free angle and any scene that
  cannot be turned (`rotate_unsupported`, 422) and never saves a partially
  rotated model. The rotated source stays the editable source of that
  revision, so later edits keep the orientation.

- `forma_runtime.go` opens the bounded Forma engine and the protected library
  on first authorized use. `config.FormaDBPath` registers `forma.db` in the
  required SQLite backup and filesystem-protection inventory. Retain the
  process protection for its sidecars across config reloads. A live data
  directory change requires restart after the library has opened.
- `/api/forma/` uses Desktop token scopes or the signed owner session.
  Login-disabled requests must come directly from loopback with a local Host;
  proxy markers refuse that fallback. Session mutations require same-origin.
  Studio mutations honor both read-only flags and the Desktop publication
  gate. Downloads serve complete pinned artifacts and reject free host paths.
  Desktop save generates the basename, uses the rooted Desktop file service,
  and refuses an existing destination.
- Studio prompt jobs outlive HTTP requests and windows. Restrict each job to
  one draft and the bounded local Forma reference, intermediate preview, final
  build and optional visual feedback operations. Use the existing provider and
  budget machinery. Ask native models to build cumulative named parts. For a
  new model on a tool-free route, try one small first stage within 15 seconds
  before the normal complete-source generation and repair attempts.
  Cancel active jobs on shutdown or relevant config change. Cancellation and
  CAS revision publication share a fence, so a stopped job cannot save later.
- Polling returns the latest successful preview's sequence and inspection.
  GET `/api/forma/jobs/{id}/preview/{format}?sequence=N` serves only its GLB or
  PNG under the current Studio policy and existing Desktop read scope. Keep
  one immutable preview per active job in memory. A failed build keeps the
  preview visible. Completion, failure, cancellation and revocation retire it.
  A preview operation never becomes a candidate for library publication.
- Give Studio the local Forma-Pipe reference and a tested multipart example.
  At a normal stop or the eight-call cap, keep the current valid final build.
  Without one, validate any complete fenced script in the final reply.
  If a valid build is still missing, run one fresh tool-free completion with
  the bounded reference, original request, latest failed source and available
  diagnostics. On a model limit, save the current valid final build or retry once
  with the compact prompt within the existing call budget. Give truncation
  retries extra output room on capable routes and reduce the reserve for
  input limits. Discard partial replies and superseded builds. Reserve
  `provider_unavailable` for route selection failures and return safe codes
  for response, token limit, provider request and geometry failures.
- Trusted private chat uses the same owner library and independent grants even
  with Desktop disabled. Explicit PNG feedback uses a compatible model route
  and the Vision budget. Game Maker uses its own opt-in and draft write policy;
  its generated drafts never write to the owner library. See
  `../forma/AGENTS.md` and `../../documentation/forma-studio.md`.
- Verify `go test ./internal/server -run TestForma -count=1` and the Forma
  SQLite inventory with `TestSQLiteDatabasePathsIncludesConfiguredAndDataDirDatabases`.

### Game Maker Studio API

- `game_maker_errors.go` accepts one bounded JSON object and maps failures to
  public codes and statuses. Keep storage and transport errors out of responses.
- `game_maker_events.go` rechecks Desktop read permission and enabled state
  during replay and on heartbeats. Limit streams to 16 per project and 64 total.
  Prefer Last-Event-ID on reconnect. A fresh stream starts at the project
  snapshot cursor. The messages endpoint takes an exclusive positive before ID.
- `asset-packs?index=1` supplies compact cards. Preserve the summary route
  and fetch full manifests separately. Verify with `TestGameMaker` tests.

### Game Maker agent run

- The optional `find_assets` call uses the job model and usage observer. Only the
  tool name and status reach activity events. Keep its search and ranking
  messages out of the coding agent's conversation and saved checkpoint.
- One continuous tool-enabled run retains provider selection, continuation, stop
  and usage accounting. No model floor, mandatory design, source-only generation,
  separate repair budget or gameplay/visual publication phase.
- Set the run's tool limit with `gameMakerToolCallLimit` (at least 40 calls,
  otherwise 125% of `circuit_breaker.max_tool_calls`, rounded up). Use that
  same limit in the job context, logs and evaluation reports. Verify
  `TestGameMakerRunUsesToolCallLimit` and `TestGameMakerToolCallLimit`.
- Map exhausted `agent.ErrStreamIdleTimeout` retries to `stream_idle_timeout`.
  Keep the job deadline (`timeout`) and cancellation separate. Verify
  `TestGameMakerLoopErrorCodes`.
- Explicit project finish builds and marks completion; the service publishes only
  if the run succeeds and that source/build snapshot is still current.
- If the system lookup fails, Game Maker may use the installed Chromium
  from the active data directory. Pass only the pinned executable. Leave
  downloads, custom Storymaker paths, profiles and sessions separate.
- Agent preview is independent Chromium. Screenshot pixels enter BeforeContext
  before fitting; text models use one configured vision description through the
  ordinary budget-aware minimal loop. Failure is a tool error, not a quality gate.
- Agent image HTTP routes require Desktop read permission and matching project,
  job and capture IDs. Images are bounded, private, no-store and job-lifetime only.
- Context source/error data, including `preview_diagnostics`, is isolated.
  Learning recall uses the current project scope. Conversation checkpoints
  discard pixels.
- A writable 3D job can copy explicitly selected Forma library revisions via
  the owner scope or generate a static model locally when the Forma Game Maker
  grant permits it. The model stays inside the project, and runtime access to
  the library is unnecessary once the asset is copied.

### Game Maker Voxel persistence

- `game_maker_play_state.go` owns authenticated project `/play-state` GET/PUT/DELETE
  and the trusted `/play` host. Preserve desktop read/write scopes, feature/edit/
  delete gates, no-store responses, the 4 MiB ceiling and HTTP 409 on stale CAS or
  publication bindings. The parent-only play grant is distinct from asset tokens.
- Serve the host from verified UI resources. Its iframe retains opaque-origin
  sandboxing and cannot acquire credentials. Draft/test frames receive temporary
  state only. The owning runtime/storage contracts are in
  `internal/gamemaker/AGENTS.md`; verify `TestGameMakerVoxel*`.
- `GET /api/game-maker/projects/{id}/events` replays persisted events after
  `Last-Event-ID` or `?after=`, then writes `event: stream_ready` with no id
  before live updates. The marker is not stored. Verify
  `TestGameMakerSSEReplaysMoreThanOnePageWithoutGaps`.

- `jsonError` serializes the API `error` field. Handlers pass a plain message,
  never a pre-encoded JSON object, and use existing `backend.*` translations
  for user-visible errors. Verify `TestLocalizedErrorResponsesContainMessageNotEncodedJSON`.

- `/api/llm-router/status` and `/api/llm-router/preview` require admin access.
  Preview is bounded, same-origin, read-only with respect to task/history state,
  and local by default; only an explicit `helper: true` can consume the saved
  helper quota. Never return prompts, credentials or endpoint URLs. Chat/desktop
  preparation shares the agent routing decision before image processing and
  persistence. Provider deletion guards include every saved router assignment.
  Verify `TestLLMRouter*`; runtime ownership is `internal/agent/AGENTS.md`.

### Automatic Helper decision profiles

- The decision hub owns generation-bound local Helper qualification and the
  single shutdown-bound idle worker. Start it with the server lifecycle; cancel
  and join before Decisions teardown. Configuration/status reads never infer.
- Existing Decisions status and Helper statistics include `helper_profiles`
  and `decision_profiles` respectively, with passive readiness, elapsed-time,
  sample/probe and actual offload/saved-request counters. No prompt text or
  credentials belong in those views. There are no new configuration switches.

### Newspaper integration

- Generate a spoken bulletin from the published revision and active persona. Match summaries by story ID and assemble them in publication order. Repair an unusable summary once using only its story. If that reply is also unusable, use the published deck (headline for a story without a deck) and retain its single-source notice. A missing greeting on a partial edition uses the localized coverage notice. Provider, spending and permission errors still stop generation. Start effective Chat TTS (including a pinned Speech Lab voice) only after full coverage. Serve completed media only through the admin-scoped edition audio route or a short-lived, file-specific Cast ticket. Email, Telegram and WhatsApp share that same recording. The separate `allow_chromecast` grant, writable integration and a selected inventory device gate playback.

- `/api/desktop/newspaper/` is admin-scoped and same-origin for session writes. The server owns research, delivery and configured destinations; source pages cannot set recipients or invoke send tools.
- Newspaper research and capabilities share one resolver for model/guide readiness, network permission, Brave setup, DuckDuckGo, profile feeds and static page reads. DuckDuckGo has no independent toggle. Snapshot permissions and model routing; recheck restrictions before each execution without widening a run. Capabilities expose setup reasons separately from sanitized last-attempt errors; no credentials or provider bodies.
- Planning, search, extraction and editing are separate bounded stages. Resolve budgets through `newspaper.ResolveBudget`: fixed retains legacy limits; explicit auto scales by requested topics to 400 originals, 128 searches, 64 overviews, 800 candidates, 31 stories and 60 minutes. Keep two planning calls, four reads with one per publisher domain, and two editors. Alternate topics and publishers, retain relevant exact passages and original publication dates, and allow one 24-hour-to-seven-day follow-up. Fixed mode charges overviews against shared pages; auto separates them. Reserve 40% of pages/searches and cross to follow-up by 50% of time without waiting for editors; stop discovery at 80%. Preserve monetary caps, exact evidence, bounded repairs and captured older originals. RSS retrieval pins public IPs at redirects and bounds XML input; all search/feed/overview entries remain leads until guarded original reads. Persist source evidence before editing and counters in optional run JSON. Publish only validated immutable revisions under current write permission.
- Story editing receives the actual selected topic/interest, uses the selected provider's output/context limits and JSON mode only when supported. Keyword matches may prioritize leads but cannot reject translated originals or synonyms; the editorial guide rejects unrelated content. Keep exact source-passage validation; when no story passes, the run reason reports bounded counts by failure class without exposing source text or provider responses.
- Email uses a writable configured SMTP account or AgentMail with POST retries disabled. Telegram uses only the configured user ID. Unknown send outcomes remain uncertain in the ledger and must not be replayed automatically.
- WhatsApp (`allow_whatsapp`, `newspaperWhatsAppReady`) reaches only the Bot's owners through `whatsAppOwnerAPI`, which passes the Bot's own read-only and generation gates. The PDF goes as a document with the digest as its caption, and a digest over the 1024-rune caption limit goes first as a message of its own. Without a safe PDF, the digest and then the full text go as text messages of at most 3000 runes (`newspaperDigestRunes`). Text messages carry no link preview, because the owner API sends plain `Conversation` text, so no URL that a source page put into an edition is fetched.
- The WhatsApp ledger destination is the mode plus the last four digits of each owner number (`newspaperWhatsAppDestination`), or `self_chat`, so the ledger never holds a whole number. Only pre-send refusals are safe to retry: `ErrReadOnly` and `ErrMediaTooLarge` before anything of the delivery went out, the server's own pre-checks, and a context cancel before the first send. Every other owner-API error is `WhatsApp delivery outcome unknown`, including a cancellation the API reports and any failure after the first message; the ledger never replays it.
- The test send (`whatsapp/test` under `/api/desktop/newspaper/`, `sendNewspaperWhatsAppTest`) checks the gates before it claims the WhatsApp test minute, which `/api/whatsapp/test` shares (`takeWhatsAppTestMinute`), and then sends a fixed text through `SendOwnerMessage`.
- For email confirmation, expose sanitized structured outcomes: known AgentMail rejections include the HTTP status and release only that challenge; a 403 bounce suppression has its own actionable code. Transport/server ambiguity keeps its code and cooldown. Never return provider error bodies, credentials, recipient addresses or confirmation codes.
- Verify with `go test ./internal/server -run TestNewspaper` (the WhatsApp delivery tests are `TestNewspaperWhatsApp*`) and the Newspaper browser test. Core state contracts live in `internal/newspaper/AGENTS.md`.

### TubeWatch

- `tubeWatchMu` guards the `TubeWatch` field; read it through `tubeWatchService()` and write it through `setTubeWatchService`. Start and stop never run under `CfgMu`: `syncTubeWatch` runs in `replaceConfigSnapshot` after the snapshot is published, records only the requested state (`tubeWatchLife.want`, `gen++`) and hands the work to `go applyTubeWatchState()`, which reads the newest request again under `tubeWatchLife.apply` and then starts or closes the service; the newest request wins. `startTubeWatch(ctx)` registers the server lifetime once and starts the initial service under the same lock, `closeTubeWatch` ends the lifecycle (no later publication starts it again) and waits for a running start or stop. Take the lifetime from `tubeWatchLife.ctx`; never read `integrationCtx` on that path.
- `GET state` sends an `ETag` and answers `304` with an empty body for a matching `If-None-Match` (all header lines, joined); `Cache-Control: no-store` stays. An unchanged answer saves the body, not the work: the state and its capability probes are computed before the hash is compared. `tubeWatchDecodeBody` refuses a required body that is not a JSON object, so `null` cannot reset settings.
- `tubeWatchCapabilities` uses the predicates of the transcript chain and the senders themselves (`tools.YtDlpAvailable` once for both transcript capabilities, `twYepReady` for both switches, budget and key, `twSTTReady`, `personAlertTelegramReady`, `personAlertDiscordReady`, `whatsAppOwnerReady`, `twNtfyReady`, `twPushoverReady`, `newspaperEmailAccountIn` for email accounts), so the settings dialog shows what will really happen.
- Verify `go test ./internal/server -run TubeWatch` (`TestTubeWatchFollowsTheDesktopSwitch`, `TestTubeWatchNewestRequestWinsWithoutBlockingTheCaller`, `TestTubeWatchInitAndCapabilities`, `TestTubeWatchStateETagAndNotModified`, `TestTubeWatchSettingsPutRejectsEmptyBody`). The domain package is `internal/tubewatch`; the audit and its implementation status are in `documentation/audits/2026-12-28-tubewatch-audit.md`.

### HTTPS installation and transitions
- All three TLS modes route `net/http` diagnostics through the supplied logger.
  Only an exact TLS-handshake `EOF` is Debug; truncated handshakes, certificate
  alerts and other server errors remain Error. Redirect listeners share the same
  logger. Verify `TestHTTPServerErrorLog*`.
- HTTPS defaults belong only to fresh configuration creation. Never enable it
  globally in `config.Load`; config-merger preserves the legacy effective
  enabled/mode/ports when fields are absent. Native initialization chooses a
  bindable 443 or 8443 and persists it. Explicit runtime ports never fall back.
- TLS listeners and probes honor `server.host`, including IPv6. Redirects use
  the actual HTTPS port and preserve escaped paths and queries. `http_port: 0`
  creates no HTTP listener, including ACME mode (TLS-ALPN-01 needs public 443).
  Keep the separate internal loopback HTTP listener and stream write budgets.
- Setup status exposes only HTTPS enabled/mode/port. The wizard never changes
  HTTPS. Config opt-out confirms feature loss, saves through the usual draft
  path, and returns a future URL only for direct access. Preserve public proxy
  origins and unknown port mappings. Never trust arbitrary forwarded headers.
- A successful HTTP opt-out clears AuraGo's HSTS rule on the current TLS save
  response and all remaining built-in TLS responses until restart. Failed saves
  keep HTTPS/HSTS intact. External, parent-domain and preload rules cannot be
  removed by AuraGo. Preserve the other security headers.
- Verify `TestHTTPS*`, `TestSetupHTTPS*`, `TestConfigRestartURL*`, security-header,
  internal HTTP and CLI healthcheck tests, plus `ui/TestHTTPSConfigOptOutBrowser`.

### Ingress Security and Browser Lab
- Discord startup, configuration replacement and shutdown use the drained generation lifecycle in `internal/discord/AGENTS.md`; never detach old turns or sends onto the replacement session.
- External chat ingress, SMS and SIP block raw input at local `ThreatHigh`; authenticated webchat and browser voice log findings without blocking. Voice always uses canonical escaped external-data isolation, even when supplied text already contains boundary tags. Keep current authorization snapshots and tool scopes.
- Quarantine replaces an otherwise agent-directed delivery with a fixed safe notice through the existing route. Apply the original eligibility and forwarding rules, including active matching missions; UI/log-only events with no agent destination stay local. Do not execute original payload callbacks or copy subjects, bodies or scanner prose. A failed notice is not acknowledged; accepted notices cannot replay because a label update failed.
- An incoming SMS starts its run through `incomingSMSRunConfig`, which carries no `HumanInput`: an entry on the allowed-number list is not authentication, so an SMS is never personality or memory evidence of the owner (quarantined or not). `prepareIncomingSMSAgentInput` returns the fixed `incomingSMSQuarantineNotice` whenever its `quarantined` argument is true, whatever text, sender or media the caller passes. Verify `TestPrepareIncomingSMSAgentInputNeverReturnsRawTextWhenQuarantined` and `TestIncomingSMSRunLeavesHumanInputNil`.
- Discord operator commands use only the original, mention-cleaned typed `commandText`; audio transcripts and attachment text remain chat content and cannot supply a command. Keep the pending-question check before command handling. Verify `TestDiscordAttachmentsCannotSupplyOperatorCommands` in `internal/discord`.
- The AgentMail relay (`internal/agentmail`, started by `configureAgentMailRelay`) judges the sender before any scan (`sanitizeMessage`). `agentmail.allowed_senders` holds full addresses or `@domain` entries (exactly that domain), matched case-insensitively on the parsed `From` address; the display name never counts and an unparsable `From` matches nothing. With the relay on and no entries every message becomes a `QuarantineNotice` (no content, no sender, no labels) and nothing reaches the agent; with entries, other senders are ignored (seen in memory, logged by message ID only, no notice, no label), and a WebSocket event without a sender is completed by a `GetMessage` lookup that is retried when it fails. Allowed senders then pass the local scan and the optional LLM scan. `CheckSecurity` warns with `agentmail_relay_unscanned` (relay on, `llm_guardian.scan_emails` off) and `agentmail_relay_no_senders`. `agentMailConfigChanged` compares AgentMail sections because the struct holds a slice. The `From` header can be forged: the list narrows who can reach the agent, it does not authenticate. Verify `TestSenderMatches`, `TestRelayWithAllowedSendersNotifiesOnlyAllowlistedSenders`, `TestRelayWithoutAllowedSendersDeliversOnlyTheQuarantineNotice`, `TestRelayLooksUpTheSenderOfAnEventThatLacksOne` and `TestCheckSecurityAgentMailRelayHints`.
- The vision fallback of the web and desktop chat upload path (`fallbackVisionAnalysis`, used when the main provider takes no image parts) puts a vision model's reading of third-party pixels into the user-role message, where the dispatch scan never looks. Each analysis goes through `security.GateScan` with `security.GuardianFromConfig(cfg)` (the promote helpers do not carry the server's Guardian, so one is built from the same guardian options as the server's and the agent loop's, `security.NewGuardianFromConfig`: preset, scan windows, sanitizer, embedding, policy, taint, no judge); a ThreatHigh or incomplete result is replaced by the fixed note `visionFallbackWithheldNote`, and anything else sits in `IsolateExternalData` under a line that calls it untrusted. `GateScan` lets a text through that reaches High only by bare role or temporal phrases ("You are now logged in" on a screenshotted page), see the AI step line under EasyDrag flows. Operator uploads to a multimodal main provider stay image parts. Verify `TestFallbackVisionAnalysis*`.
- `PUT /api/ui-language` requires an authenticated admin session, accepts only supported locales and saves through the config serialization lock. Login/setup language selection is a local preview until authentication. Public security status returns only setup/lockdown necessities; repeated lockdown status reads must not touch Vault or log each request.
- Normalize provider, OAuth and runtime config completely before publishing a new auth/setup configuration snapshot. A failed normalization or persistence step must leave the previous live snapshot in place.
- `patchAuthConfig` callers hold `CfgSaveMu` (setup already does; the function never locks it). It stages `config.yaml`, then writes all auth Vault keys in one `Vault.WriteSecrets` batch, loads the candidate snapshot, and on any failure restores the previous YAML bytes and Vault values without publishing. Vault fields without a Vault are an error, never silently dropped. Verify `TestPatchAuthConfig*` and `TestVaultWriteSecrets*`.
- Browser sessions retain the configured initial `auth.session_timeout_hours`.
  Same-origin POST `/api/auth/activity` requires a still-valid signed cookie and
  extends its remaining lifetime to at least ten minutes. Never shorten a longer
  session, accumulate extensions, or revive an expired/invalid/revoked cookie.
  Renewal preserves the signed session nonce; a new login creates a new one.
  Logout revokes all versions of that session through their maximum renewal
  lifetime, atomically with renewal issuance. Honor legacy token-hash revocations
  after reload and upgrade legacy nonce-free cookies without changing identity.
  Preserve HttpOnly, SameSite=Strict and trusted-proxy Secure handling. GET auth status is
  non-cacheable and reports remaining seconds without renewing; ordinary API
  polling and streams cannot extend sessions. Verify `TestAuthSession*`.
- What comes over another site has no login, unless a tab opens a page: `authMiddleware`
  first calls `dropForeignFrameLogin` (`auth_foreign_frame.go`), because browsers send a
  Strict cookie after a redirect through a foreign host. Nothing before `authMiddleware`
  may read the session cookie, and no flow of AuraGo may lead a frame, a picture or a
  `fetch` through another site and back; OAuth uses its own window. Browsers send
  `Sec-Fetch-*` only to HTTPS and to this machine. A tab still arrives with the login, for
  example from a link in a chat, so a GET must not change anything that matters. Verify
  `TestForeignFramesHaveNoLogin` and, with `AURAGO_RUN_BROWSER_SMOKE=1`,
  `TestOwnFramesKeepTheirLoginInABrowser`, `TestForeignRequestsHaveNoLoginInABrowser`
  and `TestCodeStudioPortRedirectsInABrowser`.
- Forwarded host, scheme, and client IP count only when `server.https.behind_proxy` is enabled and the immediate peer matches `server.https.trusted_proxy_cidrs`; other forwarding headers are removed before auth and URL construction.
- An auth-disabled remote listener requires `auth.allow_unauthenticated_remote` before startup, config save or setup save (`applyConfigPatch`). The check uses the effective bind host, including `AURAGO_SERVER_HOST`. This exception never opens `/speech-lab/`.
- With login disabled, every request must pass `rebindingSafeHost`: IP literals (including IPv6 zone identifiers), localhost/local machine names
  or explicitly configured host names, including the exact effective `server.host` (`AURAGO_SERVER_HOST` wins).
  Wildcard binds grant no DNS-name trust. This includes reads and headerless native clients; a presented Bearer
  does not bypass it. Writes carrying Origin or Referer still require same-origin, including opaque Game Maker
  previews. Verify `TestAuthDisabledRejectsRebindingHosts`, `TestAuthDisabledBrowserWriteOrigins`,
  `TestAuthDisabledUsesEffectiveBindHost` and `TestGameMakerPreviewCannotWriteProjectAPI`.
- Setup's public metadata probes inject the DNS-pinned same-origin SSRF base through
  `llm.ProviderMetadataProbeWithTransport`, before gateway policy; invalid-provider refusals remain final.
  Explicit local Ollama uses its existing transport, and completed setup rejects probes before network access.
  Verify `TestSetupProviderPublicTransportBlocksPrivateTargets` and the setup URL/bootstrap/CSRF tests.
- Security hints must never imply host-shell permission from an omitted `agent.allow_unsandboxed_shell`.
  The ordinary `shell_no_sandbox` hint states the explicit opt-in requirement; no legacy-default grant remains.
- Setup writes (`/api/setup`, `/api/setup/test`, `/api/setup/local-llm/probe`) and the first admin password during the lockdown require the one-time bootstrap token in `X-Setup-Token`, checked before the setup CSRF token is consumed. Only loopback peers of a listener without remote ingress are exempt. The token lives in memory, is logged at startup for reachable open setups, is never returned over HTTP and is cleared once an owner exists. Verify `TestSetup*Bootstrap*` and `TestAuthSetPasswordLockdown*`.
- Changing an existing password, confirming (enrolling or replacing) TOTP and disabling TOTP require a valid browser session plus a credential step-up (`verifyAdminCredentials`): `current_password` and, while TOTP is active, `current_totp_code`. Step-up failures share the `/auth/login` IP and account lockout keys (`adminLoginKeys`). The first-password bootstrap path is unchanged. Verify `TestAuthStepUp*`, `TestAuthSetPassword*` and `TestAuthTOTP*`.
- A vault that exists but cannot be decrypted keeps setup and the first-password path closed (503 `setup_vault_locked`), even for loopback peers: the lockdown hides an existing owner, not a fresh install. Verify `TestSetupStaysClosedWhenVaultCannotBeDecrypted`.
- `/webhook/` and the Telnyx path mounted at startup skip session auth because their handlers authenticate every request (webhook-bound token or HMAC, Ed25519). The Telnyx bypass follows the mounted path, never the live config. Neither opens during the password lockdown. Verify `TestAuthMiddleware*Webhook*` and `TestAuthMiddlewareBypassesOnlyTheRegisteredTelnyxWebhookPath`.
- Session-auth exemptions match exact paths or `/`-terminated subtrees only (`authBypassExactPaths`/`authBypassSubtrees`, `noPasswordExactPaths`/`noPasswordSubtrees`); never add a bare prefix. `/api/health` and `/api/ready` are public, `/api/health/discord` requires a session or an admin API token. Verify `TestAuthBypass*` and `TestAuthLockdownAllowsOnlyExactSetupDependencies`.
- The API token store fails closed. An existing `tokens.json` that cannot be read, decrypted or parsed leaves a read-only `TokenManager` (`LoadError`, `ErrTokenStoreUnavailable`) that validates nothing and never rewrites the file; a startup warning is raised. Backup import publishes a new manager only through `replaceTokenManager`, which retires the old one; the token admin routes and the webhook handler resolve the live manager per request through `currentTokenManager`. Verify `TestNewTokenManagerRefuses*`, `TestReplaceTokenManager*` and `TestHandlerResolvesTokenManagerThroughSource`. Token `LastUsedAt` is written to disk at most every 5 minutes per token, and CYD/webhook handlers record use only after their rate limiter accepted the request (`TestTouchLastUsedThrottlesPersistence`, `TestCYDRateLimitedSnapshotDoesNotTouchToken`, `TestHandlerRateLimitedRequestDoesNotTouchToken`).
- Parse `Authorization: Bearer` only through `bearerCredential`/`bearerScheme` (case-insensitive scheme, space or tab separator); never `strings.HasPrefix(…, "Bearer ")`. Daemon APIs accept admin-scope tokens exactly like `requireAdmin`, with no cookie fallback for a presented token. Verify `TestBearerScheme*` and `TestDaemonAuthRequiresAdminScopeForBearer`.
- SSE JSON events are redacted per decoded string/number value (`scrubSSEJSON`) before delivery; never run `security.Scrub` over serialized JSON, because JSON escapes (`\u0026`, `\u003c`) hide registered secrets and text replacement can corrupt the event. Messages without a match keep their exact bytes. Verify `TestSSEScrub*`.
- The access log records every mutating request and every response >= 400, including on `/api/dashboard/*`. Only successful GET/HEAD/OPTIONS dashboard/status polls are logged at Debug, and `/events` is never wrapped or logged. Verify `TestAccessLog*`.
- `/speech-lab/` requires an AuraGo session, same-origin writes and WebSocket Origin, and a configuration-owned private backend. Strip AuraGo credentials before forwarding. No separate Tailscale port 8766 listener.
- Only `Apps/nasscad/` adds `worker-src blob:` for the local OpenSCAD worker and `data:` to `connect-src` for the IFC runtime alongside the existing MEDUSA loopback origin. Keep the opaque sandbox and normal ticket checks. Verify `TestDesktopNasscadCSPAllowsOnlyItsLocalEngine`. Built-in NASSCAD tickets cover only the entry page. Run `TestDesktopNasscadAuthenticatedCSGBrowser` with `AURAGO_RUN_BROWSER_SMOKE=1` to exercise the Manifold fallback in the authenticated sandbox.
- Desktop embed credentials travel only in `/desktop-ticket/<ticket>/...` paths and are stripped before access logging. Query tokens fail. Camera tickets and tickets of bearer clients authorize no more than their exact path or camera resource (bearer tickets never authorize `/files/desktop/` content by themselves).
- App-file tickets (`desktop_app_ticket.go`): a browser session gets a ticket bound to it (`sid` = one-way revocation key, never the cookie or nonce), expiring after five minutes or with the session, whichever is first. Without a cookie it serves GET/HEAD of files of the same app folder that the published manifest (`Integrity.Hashes`) lists, for the ticket's page and the requested file, with the literal request path spelled exactly as normalized. Untracked files, other apps and other desktop files stay refused like any unauthorized request; logout ends it; integrity checks still apply. `Access-Control-Allow-Origin: *` is set only for such ticket access (opaque-origin fonts, modules, fetch, wasm). A page served without the cookie or with the login off gets no camera tickets; the cookie-less page with the login on also inlines only manifest-listed scripts. Verify `TestDesktopAppTicketServesOnlyPublishedAppFiles`.
- With the login off, `/api/desktop/embed-token` issues a ticket only for a page that a generated app's manifest lists, signed with its own per-process key. It grants nothing but the CORS header for that app's published files and is worthless once the login is on. Never send that header on `/files/desktop/` without a valid ticket: any website could then read app files.
- `inlineDesktopAppSiblingScripts` inlines plain sibling scripts. Tags with `type="module"`, `defer`, `async` or `nomodule` stay external when the frame's ticket covers their file; otherwise they are inlined (a module as `<script type="module">`, where relative imports resolve against the page). Module tags get no `desktop_v`, because an import of the entry file would run it twice. Verify `TestDesktopAppModuleScriptsLoadTheirOwnFiles` and, with a browser, `TestDesktopAppModuleScriptsBrowser`.
- Desktop file routes report service errors through `desktop_file_errors.go`: missing 404 (DELETE stays idempotent and answers 200), OS permission 403, other OS errors 400 `The file operation failed` with details only in the log, curated service messages unchanged. No answer carries a server path; a service that cannot start answers 503 under the same text rule. Verify `TestDesktopFileRoutesHideServerPaths`.
- File Manager writes to a selected folder use `X-AuraGo-Require-Directory: 1`. Bind `desktop.WithRequiredDirectory` to the destination parent for writes, moves, copies, archive creation and local transfer targets, or to the target directory itself for uploads and extraction. Keep the existing file version checks. Route storage HTTP and transfer stream errors through `desktopServiceErrorText`. Verify `TestDesktopUploadDoesNotRecreateMovedDirectory`, `TestDesktopSelectedDirectoryMustStillExist` and `TestDesktopStorageMissingDestinationKeepsSource`.
- `/api/desktop/tresor` accepts only an enabled, valid browser admin session. Reject any Authorization header and insecure remote HTTP; direct localhost is allowed. Require Origin on mutations, record/header revisions for changes, bounded ciphertext and `Cache-Control: no-store`. Every refusal carries a stable `code` beside its message, because the app maps by code and must not read a read-only Desktop as a TLS problem: `admin_required` (401), `https_required` and `invalid_origin` (403), `desktop_disabled` (503, `virtual_desktop.enabled` off), `invalid_header`/`invalid_record`/`invalid_record_id` (400), `revision_required` (428), `conflict` (412), `not_found` (404) and `tresor_unavailable` (503, logged; never a silent failure). A read-only Desktop answers the shared 403 `desktop_readonly` and keeps the unlocked vault, so unsaved drafts survive the policy change. `validTresorHeader` also requires `tresor.ValidKDFLabel(h.KDF)`: a header map cannot smuggle an unbounded key-derivation label into the store. The server stores only opaque ciphertext and key envelopes in `data/tresor.db`; browser crypto and threat limits are in `documentation/tresor.md`. Verify `TestTresorBrowserBoundaryAndRevisions` and the backup inclusion test.
- The main UI at `/` carries a report-only CSP without `unsafe-inline` while legacy inline handlers/styles are migrated; desktop app CSPs keep their separate contracts.
- POST `/api/realtime-speech/progress-audio` accepts only an active browser voice
  session, its current action ID and a server-owned acknowledgement/wait kind. Use the active Speech Lab
  TTS and voice snapshot for Speech Lab sessions, or effective chat TTS for other
  profiles. Synthesize in memory with bounded concurrency/time/bytes; reject
  foreign origins and sessions and never accept arbitrary client speech text.
  An optional `message` must exactly match a translated server-owned phrase for
  its kind and current UI language; preserve the agent's chosen waiting variant.

### System World Tower Voice
- POST `/api/desktop/system-world/voice` returns one short transient audio clip.
  Reuse the effective chat TTS configuration and in-memory synthesis, including
  the active Speech Lab backend/voice snapshot. Require the desktop admin scope
  for bearer clients; desktop readers must not gain global chat/memory access.
- Randomly sample existing core/long-term memories, active notes and visible
  user/assistant chat. Never expose tool/internal turns, file-index collections,
  archived notes/memories, thinking blocks or registered secrets. Sampling must
  not change source content or access metadata. No LLM, SSE publication, media
  cache or text logging; one synthesis at a time with bounded request cadence.
- GET `/api/desktop/system-world/memory-artifacts` feeds the memory-archive
  hologram with at most eight excerpts of at most 96 runes from the same
  sampler and scrubbing. Same admin desktop scope, Virtual Desktop must be
  enabled, one request at a time with a 4 s cooldown (429 otherwise), `no-store`,
  no LLM, SSE, caching or text logging. The client renders excerpts as canvas
  text only and never exposes them in diagnostics.
- Audio mixing, spatial attenuation, hologram, atmosphere and lifecycle
  contracts live in `ui/js/desktop/apps/system-world/AGENTS.md`. Verify with
  `TestSystemWorldVoice*` and `TestSystemWorldMemoryArtifacts*`.

### 3D Printer Integration Contract
- Elegoo SDCP 386 is a write: only enable_camera/disable_camera may send it, behind read-only gates. Camera URL/snapshot/stream reads use a bounded in-memory URL cache populated by successful explicit activation, bound to printer ID, URL and board. Restart requires a new explicit activation.
- `/api/3d-printers/test` is admin-only, accepts only `test_connection`, and executes with read-only runtime rights. Ad-hoc setup probes do not enable the saved integration. Printer snapshot/stream redirects remain at their initial HTTP origin.
- Printer test failures use `printer_unreachable`, `printer_access` or `printer_response`. Do not reflect device error bodies or raw network errors. Preserve the successful status payload. Verify `TestPrinterProbe*`.
- The opt-in `builtin-printer` Desktop widget uses authenticated GET `/api/3d-printers/status`: without `printer_id` it lists only configured IDs/names and the default, with an explicit ID it executes only `status`. Disabled integration blocks reads. Camera expansion reuses the existing same-origin camera stream; widget polling never stores camera snapshots or invokes an LLM.
- Elegoo SDCP status/attributes reads wait for a nonempty matching `Status`/`Attributes` snapshot (top-level or under `Data`), not a command ACK or unrelated push. Negative ACKs fail; the whole command shares one deadline and honors cancellation. Verify with `go test ./internal/tools -run 'Elegoo|ThreeDPrinter'`.
- Klipper/Moonraker API keys are vault-only. Store them under per-printer keys derived from the printer ID (`three_d_printer_klipper_<sanitized-id>_api_key`); never serialize them into `config.yaml`, API config responses, or tool output.
- Normal 3D-printer operations require an explicit `printer_id` unless `three_d_printers.default_printer` is configured. `list_printers` and ad-hoc `/api/3d-printers/test` are the setup exceptions.
- Camera snapshot and stream APIs must enforce `three_d_printers.enabled`. Klipper snapshots prefer Moonraker `snapshot_url`; live streams require a valid HTTP(S) `stream_url` on the configured printer host.

### go2rtc Integration Contract
- Pair every validated thumbnail request with `BeginThumbnail` and completion.
  The optional preview hint is for bounded activity counts only. Keep viewer
  authorization, cache semantics and cancellation independent of this hint.
  Use `ThumbnailBytes` for concurrent previews. Preserve each caller's private
  cache directives, ETag, request deadline and per-client accounting.
- Talk uses `go2rtc.talk`, a per-camera enable switch and LAN WebRTC. The microphone-only lease is bound to identity and media revision, single-use for a WebSocket, exclusive per camera, with 3 s heartbeat and 60 s hard expiry. Viewer SDP never sends media. Managed WebRTC viewers retain signaling and close their peer on its loss. The sidecar must attest `aurago_webrtc_lifecycle=ws-close-v1`; standard images are built from pinned upstream bases with the reviewed socket/peer lifecycle patch. Unattested custom images cannot use WebRTC or talk. Verify `TestGo2RTCTalkPermissionsAndLifecycle`.
- Fixed H.264/Opus or H.264/AAC templates share at most two active transcoding profiles. GPU access is explicit and limited to one render node/group or NVIDIA device; use the pinned hardware image on Linux/amd64. Successful explicit hardware verification is cached privately against the exact image, backend/device and Docker endpoint, with its timestamp. No silent CPU fallback. Verify `TestGo2RTCHardwareDevicesAndProbe`.
- Viewer WebSockets terminate at AuraGo: allow only the pinned player's messages and receive-only SDP; microphone audio requires a separate authorized talk session. HTTP WebRTC exchange is not proxied. Viewer CSP permits the player's data media and the browser uses no public ICE servers. Verify `TestGo2RTCSignalDirections` and the full-route camera security tests.
- The viewer page starts muted: `/api/go2rtc/viewer/{stream_id}` mounts the player with `muted:true` unless `?muted=0` asks for sound. A running preview is switched through the same-origin `aurago:camera-muted` message only. Verify `TestGo2RTCViewerSoundBrowser` and `TestDesktopNetworkCamerasSoundPreferenceBrowser`.
- Snapshot resizing and rotation are performed on bounded JPEGs in AuraGo, regardless of the camera's source codec. No requested transform keeps original bytes; transformed images fit the requested bounds without enlargement.
- A go2rtc status probe publishes and returns its current failure state; never reuse an earlier successful API status after a failed probe.
- Dashboard overview keeps configured flags separate from setup blockers and observed state. Report the snapshot time, and use only the last go2rtc API check. A dashboard refresh must not launch additional service probes.
- AuraGo manages only its own pinned go2rtc Docker sidecar. API/UI port 1984 is loopback-only for native AuraGo and Docker-internal for containerized AuraGo; RTSP port 8554 is never host-published.
- Stream source URLs and the internal API password are Vault-only. Generated go2rtc configuration must contain neither sources nor plaintext credentials; inject enabled sources through the authenticated runtime stream API after startup.
- Keep upstream go2rtc logging disabled because producer warnings can contain runtime source URLs. Bound snapshot memory and stored-media retention so viewer access cannot exhaust AuraGo memory or disk.
- The managed container receives the internal password only for go2rtc startup. Docker inspect output must redact it; direct agent lifecycle, log, exec, copy, and process-list access to the go2rtc container is blocked; and `go2rtc_` Vault keys are forbidden for Python/skill export.
- Each stable camera ID has one main and optional substream/snapshot network source, each with a separate Vault key. Accept camera sources only through `config.ValidateGo2RTCSourceURL` (catalog in `internal/config/go2rtc_source_types.go`); never add exec/echo/expr/ffmpeg/device/file schemes. `GET /api/go2rtc/source-types` serves the form description (admin); `source_type` is derived from the Vault source on every read and stripped on save. Both config save paths preserve masked/blank secrets and use explicit optional-source clears. Only server-owned codec templates may produce FFmpeg inputs from internal aliases; never accept files, devices, exec, custom arguments or agent-side stream mutation.
- Media revisions cancel old camera operations and HLS sessions; register replacement aliases before publication and retire only that camera. HLS IDs bind to a current camera revision, not merely a syntactically valid ID. Preloading uses a source-free tmpfs config; the host config mount stays read-only. Verify `TestGo2RTCMedia*` and `TestGo2RTCOptionalSource*`.
- A removed or disabled camera ID never reuses a media revision during the manager lifetime. Failed warm-consumer cleanup remains retryable and is reported even when source publication succeeded. Viewer auto-selection uses separate media and RTC-signaling sockets so selecting WebRTC closes the losing media consumer while retaining server-side revocation. Probe results cannot verify or invalidate a newer hardware endpoint/generation.
- Keep viewer/proxy access scoped to configured enabled stream IDs. Strip caller authentication and cookies, block raw config/log/process/publishing/mutation routes, and use AuraGo's internal Basic authentication upstream.
- Direct LAN WebRTC is opt-in and requires a concrete private bind/candidate IP before publishing 8555/TCP and 8555/UDP. The `network-cameras` desktop app must use `/api/go2rtc/viewer/{stream_id}`, `/api/go2rtc/thumbnail/{stream_id}.jpg`, and sanitized AuraGo APIs only.
- ONVIF discovery is admin-only and available only with `Runtime.BroadcastOK`. Keep candidates and credentials memory-only, private-network scoped, bounded, short-lived, and single-use; never proxy go2rtc's raw `api/onvif` route.
- Camera tiles must use the non-persistent snapshot-bytes path so `store_media` never registers periodic thumbnails. Viewer access remains `go2rtc.view`; setup and stream mutations remain administrator-only and same-origin.
- Managed camera mutations publish a fully loaded and validated YAML/Vault desired state before runtime reconciliation. Pre-publication failures roll back Vault changes; post-publication reconciliation failures retain the desired state and return HTTP 202 for background retry. Reserve ONVIF setup tokens until publication and keep private ONVIF SOAP traffic proxy-free.
- General config PUT stages all credentials (including camera roles and Tuya) in memory. Validate against the pending sources, save YAML, then commit one Vault batch. Restore prior YAML on Vault failure before publishing runtime changes. Verify TestRejectedPutLeavesNoSecretSideEffects and TestConfigCredentialPersistenceFailures.
- The three network share policy lists accept complete arrays of non-empty strings. Use `[]` to clear one. Reject null sections, sparse lists and non-string entries before staging secrets. Apply `NormalizeNetworkSharesConfig` to the detached validation copy before saving. Invalid roots, SMB principals or NFS clients must leave the previous file intact. Verify `TestHandleUpdateConfigHotReloadsNetworkShareRoots` and `TestHandleUpdateConfigRejectsInvalidNetworkSharePolicyBeforeWriting`.
- `PUT /api/config` replaces `go2rtc.streams` wholesale. Before any Vault write it rejects, with 400, a value that is not a complete list: `null`, a non-list, a gapped numeric map, or an entry that is empty or lacks a valid, unique id. An explicit `[]` removes every stream. Verify `TestHandleUpdateConfigRejectsIncompleteGo2RTCStreamLists` and `TestHandleUpdateConfigSavesCompleteGo2RTCStreamList`.
- `PUT /api/config` answers `needs_restart`, stable reason IDs in `restart_reasons`, and the English `restart_reason` labels and `message`. Declare each reason with `newConfigRestartReason` (`config_restart_reasons.go`) and add `config.save_bar.restart_reason.<id>` to all 16 `ui/lang/config/common/` locales; the config UI (`configSaveStatusText`) renders from the IDs and never shows the server `message`. Verify `TestConfigRestartReasonsAreStableAndTranslated` and `npm run test:ui-regressions`.
- The same save rejects, with 400 before any Vault write, an incomplete `a2a.server.skills`, `a2a.client.remote_agents` or `three_d_printers.*.printers` list (`completeConfigListPaths`): `null`, a non-list, a gapped numeric map, or an entry that is empty or has no string `id`. Remote-agent `api_key`/`bearer_token` never reach config.yaml: masked placeholders are dropped, real values go to `a2a_remote_<id>_<field>`. A Klipper key is carried to a new id only for a real rename (the new id is unsaved and the old id left the list), never when a removal shifts printers up. Verify `TestHandleUpdateConfigRejectsIncompleteConfigLists`, `TestHandleUpdateConfigSavesCompleteA2ALists`, `TestHandleUpdateConfigKeepsKlipperKeysWhenPrinterRemoved` and `TestHandleUpdateConfigCarriesKlipperKeyToRenamedPrinter`.
- Enabling go2rtc must actively verify readable Docker container/image endpoints, the network endpoint when AuraGo runs in Docker, and mutation permission through a random nonexistent-container start probe that cannot create a resource.
- A go2rtc config save never starts a stopped sidecar on its own. The soft path (`Go2RTCManager.ApplyConfigured`) starts only on an explicit start (`forceStart`, the setup enable) or with `auto_start` while the administrator has not stopped it; a recreate (`ReconfigureContainer`, taken when the CPU/memory limits of person detection change, the container identity changes) also restarts a sidecar that was running. A sidecar that is verifiably not running (no container, or ours and stopped: `go2RTCInspectRunning` known and not running) is left alone: config is published, no reconcile error is reported (the save path and the `auto_start: false` tick share `clearErrorIfSidecarStopped`) and the administrator's stop stays set; a container under the sidecar's name that carries other labels is an unknown state, never "stopped", so the collision stays visible. When Docker cannot say, an administrator's stop still wins over the start-after-recreate. The background retry (`pendingRecreate`/`pendingStart`) is queued only for a sidecar that is meant to run (`*Go2RTCReconfigureError.StartIntended`), and every tick start or recreate (`backgroundStart`, also the auto-start path) re-reads the stop under the lifecycle lock, because an administrator stop holds that lock through its Docker call and sets the flag only at the end; a stop that wins drops the pending flags. The raised detection CPU limit is capped at the Docker host's `NCPU` at create time (`/info`, skipped up to one CPU or when the daemon does not answer); the fingerprint stays config-based. Verify `TestGo2RTCReconfigure*`, `TestGo2RTCApplyConfigured*`, `TestGo2RTCTickRetry*`, `TestGo2RTCTickDoesNotUndoAnInFlightAdministratorStop`, `TestGo2RTCTickDoesNotReportAVerifiablyStoppedSidecar`, `TestGo2RTCStartIntentWhenDockerCannotSay`, `TestGo2RTCStartContainerClamps*` and `TestGo2RTCConfigSaveKeepsTheAdministratorStop`.

### Provider management contract
- Every config reload publishes credentials only after `ApplyVaultSecrets` → `ResolveProviders` → `ApplyOAuthTokens`, including Outgoing Webhooks, Composio, MCP and EvoMap. This restores Vault-only Manifest/OmniRoute keys without persisting resolved credentials. Verify `TestIntegrationSectionReloadsPreserveProviderCredentials` and `TestPersistOutgoingWebhooksResolvesSectionProviderCredentials`.
- HTTP provider saves, AgoDesk upsert/delete, price application and protected Setup share provider validation, allowlisted YAML and reversible Vault writes. Capture current config and secrets inside `CfgSaveMu`; publish only after durable success. Report rollback failures. Price-only saves preserve active failover state.
- Setup stages every extracted credential, including gateway and integration secrets, through the shared config/Vault transaction. Reuse the normal field extractor; preparation never writes to the Vault. Known OAuth access tokens use exact scoped registration independent of the static placeholder heuristic, with release on rotation. Built-in embedding modes (`internal`, `external`, `disabled`, local Granite/Ollama) remain exempt from provider references and preserve their existing resolution.
- Provider reads remain arrays with opaque `ETag`. HTTP saves/pricing require `If-Match` (428 missing, 412 stale); AgoDesk uses the same revision. Every config publication and provider credential change invalidates it. Reject any `PUT /api/config` providers field with 400 `provider_use_api_providers` before secret extraction. The guarded initial Setup creation is the only revision-free bootstrap.
- Use `Config.ProviderReferences` for display, missing-reference checks and deletion protection, including disabled features. A used provider returns 409 `provider_in_use` with all references; AgoDesk force cannot bypass it. New dangling selections conflict; unchanged old invalid references remain repairable.
- Credentials use keep/set/clear semantics. A mask can only keep an existing valid value; explicit mask sets are invalid. Resolve copies under the save lock. Explicit different provider IDs never inherit parent credentials, even at identical origins. Empty selections inherit fully, including OAuth. Keep OAuth runtime access tokens separate from stored static keys.
- `GET /api/providers/status` is passive and authenticated. Never probe the network, disclose secrets or infer provider identity.
- `POST /api/providers/test` accepts a saved provider ID or a form draft and a metadata/generation kind. A draft can reuse saved credentials only for the same target (`providerDraftSameTarget`). Freeze config and revision, limit the probe to 20 seconds and allow only one concurrent probe per provider.
- Metadata never escalates to generation. Generation is explicit, single-attempt and booked once through shared budget logic. Budget-admission failures return `untested`/`skipped` before a provider request and are never retried. Only typed upstream HTTP 401/403 and 429 errors receive authentication and rate-limit codes. Keep other provider failures generic and never return upstream response bodies. Stale results never attest newer config. Protected Setup testing is metadata-only.
- Verify `TestProvider*`, `TestHandle*Providers*`, `TestAgodeskProvider*`, OAuth/secret suites and the UI provider browser tests. Operator and API guidance lives in `documentation/provider-management.md`.

### AI Gateway Contract
- Cloudflare AI Gateway routing must use provider-native segments where supported. In `auto` mode, unsupported providers must skip gateway routing and report a warning instead of silently falling back to `/openai`.
- Gateway probes and runtime preserve explicit custom endpoints; only canonical provider HTTPS endpoints may be rewritten. Report custom_endpoint locally without making a probe request.
- Workers AI uses the Cloudflare REST base (`https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1`) with `cf-aig-gateway-id`; provider-native routes use `cf-aig-authorization` for the optional authenticated-gateway token.
- AI Gateway status checks must stay local and non-token-consuming; live Workers AI connection tests validate the Cloudflare API token/account via `/ai/models/search` and include `cf-aig-gateway-id`.
- The privacy-safe default is `log_mode: metadata_only`; metadata headers must never contain secrets.
- `metadata_only` leaves the gateway logging switch alone and sends `cf-aig-collect-log-payload: false`; `off` disables logs and `full` explicitly enables payloads. AuraGo owns retries and always sends `cf-aig-max-attempts: 1`.
- `cloudflare-rest` is an explicit provider with its own Vault API token, account and gateway IDs, unchanged canonical model ID and OpenAI chat wire format. It is independent of the native rewrite toggle. Do not infer its billing rates from another provider.
- Hugging Face chat uses an operator-created custom provider with upstream `https://router.huggingface.co` and path `/custom-{slug}/v1/chat/completions`; never substitute the legacy inference API. Preserve custom/local endpoints.
- Status accepts `provider_id` and remains passive. Metadata tests share runtime routing/auth/privacy; unsupported metadata tests are skipped. Only explicit `probe_kind: generation` may generate, once, through budget accounting with 32 output tokens and a twenty-second deadline. Typed upstream 401/403 and 429 responses retain safe authentication/rate-limit codes; other errors stay generic. Never return provider error bodies. Cancel on request abort and server shutdown.
- Validate gateway/provider settings and complete metadata before any Vault write. Preserve all gateway IDs through YAML, provider API, AgoDesk, helper, fallback and task clients. See `documentation/ai-gateway.md`.
- Gateway hot reload includes the complete gateway configuration and updates cached main/helper/Guardian clients. Game Maker provider switches use the complete provider projection before job-model overrides. Verify `TestAIGateway*Reload`, `TestGameMakerCloudflareRESTPreservesSelectedGateway` and the co-agent/summary identity regressions.

### here.now Integration Contract
- here.now uses only the fixed `https://here.now` API origin, Vault key `here_now_api_key`, authenticated permanent Sites, and explicit personal or workspace account resolution. Never fall back to anonymous publishing or claim flows.
- Homepage publishing snapshots a relative workspace directory into a private temporary tree before the first provider request. Reject traversal, symlinks/reparse points, special files, credential material, and more than 1,000 publishable files; upload only the snapshot and always remove it afterward.
- Retry reads, presigned upload PUTs, and idempotent finalize calls only. Never automatically replay create, update, duplicate, restore, metadata, access, refresh, or deletion mutations; ambiguous outcomes must be structured as `here_now_outcome_unknown` with `retry_safe`.
- API, upload, and Site verification traffic uses strict public DNS-pinned transports that ignore the loopback SSRF escape hatch. Upload redirects are blocked; Site verification validates and repins every bounded redirect hop before accepting a final `2xx`, `401`, or `403`.
- Access mutations require a complete current provider policy and preserve omitted allowlist fields. Site-password Vault keys bind canonical account ID plus slug, never use slug-only fallback, and are deleted only after verified password removal or successful Site deletion. The generic Homepage ledger records here.now only after finalize and URL verification.

### Netlify Integration Contract
- `/api/netlify/status` and `/api/netlify/test-connection` are administrator-only through the shared `/api/` bearer catch-all. Both read the Vault token, pass it through `netlifyServerConfig` (which registers it with `security.RegisterSensitive`) and use saved settings only.
- `status` answers the account plus `site_count` and `site_count_truncated`; a failed site listing never replaces the account answer.
- Provider bodies never reach the browser verbatim: `tools.NetlifyTestConnection` and `tools.NetlifyGetAccount` already answer bounded JSON, and the handlers re-encode the parsed object.
- Verify `go test ./internal/server -run Netlify -count=1` (`TestNetlifyStatusReportsDisabledIntegration`, `TestNetlifyHandlersRejectWrongMethods`) plus the Config UI rows for `cfg/netlify.js`.

### Vercel Integration Contract
- `/api/vercel/status` and `/api/vercel/test-connection` are administrator-only through the shared `/api/` bearer catch-all. Both read the Vault token and pass it through `vercelServerConfig` (which registers it with `security.RegisterSensitive`) and use saved settings only. The Vercel token follows the Netlify contract: a provider token read from the Vault is registered for scrubbing before the first network call.
- Provider bodies never reach the browser verbatim: the handlers re-encode the parsed object and never echo the token.
- Verify `go test ./internal/server -run Vercel -count=1` plus the Config UI rows for `cfg/vercel.js`.

### GitHub Integration Contract
- `github.allowed_repos` is a strict allowlist; prefer `owner/repo` entries. Legacy bare repo names only match the configured `github.owner`.
- An empty `github.allowed_repos` list permits only repositories recorded in the protected `directories.data_dir/github_trust.json` ledger after successful creation. Grants bind API base and canonical repository identity. Workspace `agent_created` markers never grant access; existing markers expose `trust_migration_required` until an administrator explicitly selects the repository in the allowlist.
- `github.allow_delete` defaults off and is required in addition to repository access and disabled read-only mode. Revoke the protected grant before deletion. Preserve the last valid ledger with a synced atomic replacement and private backup; do not automatically import legacy markers.
- Manual `track_project` entries are local inventory only and must never grant remote repository access.
- Config allowlist edits merge the visible page into entries that were not listed. Matching is case-insensitive. A bare name selects only the configured owner's repository.
- Dashboard and `/api/github/repos` list through the paged `GitHubListRepos` helper with no slice limit. Keep `token_missing` distinct from upstream `github_status` and from a successful empty inventory.
- GitHub probes treat an empty `github.base_url` as the public API default only when that is already the saved endpoint. Clearing or changing a custom endpoint must not forward a stored token. Verify `TestGitHubDraftUsesEffectiveBaseURL`.

### Homepage Managed Website Ledger
- `GET/POST /api/homepage/studio-page` and the Desktop integration alias are
  for Desktop administrators with an enabled Homepage workspace. Preserve
  Desktop write admission and cancellation on POST. The tools layer owns
  builder file validation, version checks and journaled writes. Never pass
  a client-supplied project directory to this endpoint. Verify
  `TestHomepageStudioPage` and `TestHomepageStudioPageRenderer`.
- `/api/homepage/studio-publish` and its Desktop alias use the same admin
  boundary. GET reports local readiness. Only an explicit Netlify or here.now
  selector lists remote sites. POST requires execute access, confirmation,
  versions and a matching server binding. Re-resolve the account, grants,
  workspace and Vault credentials under the operation lock. Never accept a
  remote path, token or command from the client. Verify `TestHomepageStudioPublishRoute`
  and `TestHomepageStudioPublishSFTP` using the local SSH fixture.
- `GET /api/homepage/studio-image` reports local readiness only. Its POST
  accepts a prompt from a writable Desktop admin and uses the saved image
  provider and defaults directly, independently of project storage and chat.
  Preserve budget checks, daily and monthly limits, request cancellation
  and gated gallery publication. Return only the local image URL. Verify
  `TestHomepageStudioImage`.
- `buildHomepageStudioAgentContext` directs site implementation and frontend
  changes to activate `modern-web-guidance` and apply its relevant local guides.
  Skill-reference reads use `file_reader_advanced`; project files retain the
  Homepage tool boundary. Preserve design/browser targets and disabled or
  blocked skills. This guidance is scoped to Homepage Studio, including window
  and Store entry points. Verify `TestBuildDesktopAgentContextModernWebGuidanceRouting`
  and `TestBuildDesktopAgentPromptRoutesHomepageStudioToHomepageTools`.
- Homepage status forwards the HTTP request context to tool diagnostics. Its
  additive `local_preview` observation is independent of container `running` and
  query `status`; preserve both distinctions in Desktop aliases and UI consumers.
- Homepage and Space Agent browser links on Tailnet requests require their own
  tsnet listener readiness and reported DNS name. Never infer a live link from
  the request host when the listener is not ready; keep process/container status
  distinct from browser reachability. Verify the integration webhost and
  Homepage status URL tests.
- `GET /api/homepage/studio-preview` and its Desktop alias issue a one-hour, site/output-bound capability to a Desktop administrator. `/homepage-preview/` serves only GET/HEAD with that capability and rechecks the enabled workspace and site. Keep capabilities out of access logs. Use a sandboxed opaque origin, no referrer or cache, and CORS for module assets. Keep root-relative HTML assets, srcset candidates, and inline and linked CSS URLs and imports inside the capability path. Preserve relative, data and external references. Bound prefix expansion per resource. Preview reads never start a server or alter deployments. Verify `TestHomepageStudioStaticProjectPreview`.
- With the Homepage runtime enabled, startup retires legacy Caddy containers
  that bind configuration from the dev workspace. Restore protected publication
  state through `HomepageManagedWebServerStart`.
- Quick tunnels use active registry identities and a private static snapshot through the shared Cloudflare publication boundary. The config UI selects `cloudflare_tunnel.quick_project_dir` from registered projects. Explicit tool/API ports and the former in-container arbitrary-port entry point fail closed. Disable/read-only, workspace/registry changes and project selection changes revoke active quick publication; shutdown cannot be blocked by agent read-only grants. Named/token tunnels remain separate.
- Cloudflare start/stop/restart routes require admin/CSRF and use saved settings plus read-only gates. Both config-save paths validate ports and stop revoked connectors before publishing the new Docker permissions; refuse saves on uncertain termination. Startup reconciles verified Docker containers even without auto-start. Dashboard and both status endpoints use the shared observed state, including unknown engine state and TLS warnings. Verify Cloudflare config/API tests and the enabled Cloudflare browser tests.
- Managed homepage/web projects use `data/homepage_registry.db` as the system of record for project identity, local file state, structured events, revision links, deployment targets, deployment history, remote observations, and drift status.
- Homepage project identity is the `project_dir` relative to `homepage.workspace_path`; avoid storing absolute workspace paths as the canonical project key.
- Mutating homepage operations must keep the ledger current by recording structured events and, when files change, revisions plus file-state snapshots. Remote deploys must be linked to provider IDs/URLs and build artifact hashes when available.
- Server APIs under `/api/homepage/sites` expose the managed-site read model, including detail `deploy_targets` and `remote_observations`, plus the reconciliation path. Keep these APIs additive and compatible with existing `/api/homepage/history`.

### Configuration UI Integration Test Contract

- Page translation payloads are selected by key prefix in `uiI18NSections`, not
  by the locale directory. Config needs `personality_dynamics` and
  `personality_legacy`, Dashboard needs `personality_dynamics`, and Chat needs
  `personality_legacy`. Verify `TestPersonalityTemplateDataIncludesTranslations`
  across all sixteen locales when changing these shared components.
- Emotion history groups entries by the same rune-bounded trigger label that
  it returns in the timeline. Empty labels count as `conversation`. Verify
  `TestHandleDashboardEmotionHistoryContract`.
- RuView `GET /api/ruview/board-setup` and its Desktop integration alias are
  administrator-only, `no-store` reads of saved receiver/UDP defaults and LAN
  suggestions. They never resolve DNS, probe, start a runtime or publish UDP.
  Container interfaces cannot stand in for a Docker host; remote/external
  placement cannot enumerate AuraGo's local interfaces as receiver candidates.
  Verify `TestRuViewBoardSetupIsAdminOnlyAndPassive` and `internal/ruview/TestBoardSetup*`.
- RuView firmware/capability catalogs and their Desktop aliases must serialize every
  flash offset, including bootloader address `0`. Browser profile validation requires
  explicit addresses. Verify `TestRuViewFirmwareResponsesPreserveFlashOffsets` and
  `ui/TestRuViewSerializedFirmwareCatalogBrowser` against the Go-encoded catalog.
- RuView `nodes` and its Desktop alias remain admin-only. Reads combine live nodes
  with receiver-scoped saved IDs, including offline boards. Writes accept only a
  node ID after browser readback and retain CSRF/enabled/read-only gates. Never
  store WLAN credentials or turn retained IDs into fresh measurements. Managed
  background health checks collect IDs without opening the app. Keep proxy and
  agent reads live-only. Verify `TestKnownNodes*`, `TestRuViewKnownNodes*`, the
  background lifecycle tests and both RuView browser suites.
  While disabled, only a retained managed stop failure allows a runtime stop retry. Keep external runtimes and other writes blocked.
  Passive status, UDP scope and this-process recording acknowledgement live in
  `internal/ruview/AGENTS.md`. Verify `TestStatusUDPFieldsStayPassive` and
  `TestRecordingAcknowledgementFollowsForwardedResults`.
- Startup binds RuView edge hints to planner fingerprints `ruview:sensing_stale`, `ruview:storage_limit`, and `ruview:stop_unconfirmed` with kind `runtime_failure`. RuView does not record or notify. Verify `TestRuViewOperationalHintRecordsAndResolvesOnFreshProbe`.
- RuView UI responses, on both `/api/ruview/ui/` and the Desktop alias, replace the outer page policy with `connect-src 'none'`. The outer `securityHeadersMiddleware` policy stays unchanged. GET and HEAD of those pinned files skip the session and the desktop admin gate: the opaque frame cannot send the cookie, and the files contain no session, measurement, or credential. Their `Access-Control-Allow-Origin` is `*` with no credentials. Every other RuView route, including proxy, status, and capabilities, stays admin-only. Public `/fonts/` responses also allow `*` so the frame can load its fonts. Verify the HTML branch of `TestRuViewRoutesRequireAdminAndWriteOrigin`, `TestRuViewUIAssetsSkipTheSession`, and `TestExternalAssetsVersionAndRange`.
- `/api/treg/` is admin-only. Connection tests read the saved Vault-backed organization and balance; they never execute a catalog endpoint or accept a token in the request body. Catalog, balance and local status routes share the client policy boundary.
- Schema-rendered Telegram, Discord, Rocket.Chat, Home Assistant, Proxmox, S3, Frigate, and Ansible sections expose read-only connection tests through the shared registry in `ui/js/config/`.
- Test actions are enabled only for saved configuration and available Vault-backed credentials. Their backend routes are POST-only and admin-protected; probes must not send messages, execute playbooks, mutate storage, or change remote state.
- The probes use the integrations' documented read-only authentication/status requests. Any new production HTTP client must be classified in `internal/audit.NetworkClientInventory`, and action text must be present in every `ui/lang/config/common/` locale.
- `POST /api/meshcentral/test` uses `requireAdmin`. It refuses a login token whose secret is empty before dialing. Power, TLS and vault rules live in `internal/meshcentral/AGENTS.md`.
- `/api/models/catalog` uses the bundled provider/model catalog for its list. For exact provider/model matches, its structured-output flag follows the `models.dev` registry instead of the catalog's API-family inference; unmatched models keep their catalog flag. Verify with `TestHandleModelCatalogStructuredOutputMatchesModelsDev`.

### EasyDrag flows

- Build the flow catalog from runtime prerequisites and the active Store grants. Bind, revoke,
  service readiness changes and configuration replacement must invalidate the registry generation.
  Never relax agent checks. Configuration identity alone cannot represent runtime capabilities.
- `flows_observations.go` samples subscribed local projections every 30 seconds. Baseline on
  activation, omit unknown observations and stale renders, and cancel before service shutdown.
  It never probes a device or requests a model job. TubeWatch events use its existing opt-ins.
  Observe at most 2,000 low-stock items, 100 recent Storymaker projects and 25 newspaper editions.
- `TestFlowNativeCoverage` compares the all-flags schema names, operations and exclusions against
  `testdata/easydrag-coverage.txt`. A leading minus marks a filtered operation. Review spending,
  retries, permissions and presentation before setting `AURAGO_UPDATE_FLOW_COVERAGE=1` for that
  test. Inspect the diff and rerun without the variable. Verify `TestFlowStoreDeliveryAndBindingChanges`,
  the C12, C15 and C19 suites and the application event tests in tools.
- `flowToolInvoker` forwards only `api_request`'s curated Vault query through trusted dispatch
  metadata. It comes from the node's Vault query binding and stays outside tool arguments.
  Verify `TestFlowHTTPVaultQueryStopsAtRedirect`.
- `flowsDecode` accepts one JSON value followed only by whitespace. It checks the bounded body
  through EOF before a handler proceeds, returning 400 for a second value or malformed tail and
  413 when a trailing body exceeds the route limit. Verify `TestFlowsDecodeStrictSingleValue`.
- Durable pure-local processing uses boot-snapshot `flows.durable_enabled` (default false); live disable publishes the new config before cancelling bounded admission/worker tokens. Both readonly gates and current mission ownership apply on admission/wake. `/api/desktop/flow-runtime` and transient config `_flows_durable_status` expose bounded observed capability with a two-second diagnosis budget and null counts on failure; config PUT drops the transient field. Run detail adds an independently observed `durable_status` or `durable_status_error`, including incompatible markerless checkpoints. `POST runs/{id}/durable/cancel` requires admin and the existing session-Origin/bearer policy, a bounded generation-CAS body, and reports acceptance only after the fenced commit; only this stop bypasses both readonly gates and the app lock. Legacy run cancel rejects durable/checkpointed runs; Mission Control aggregate stop rejects before effects when a durable run is involved. No route enables processing. Verify `TestDurableHTTPWaitAndGenerationFencedStop`, `TestDurableLegacyCancelCannotBypassGeneration`, `TestDurableRuntimeStatus*`, and `TestDurableConfigStatusIsTransient`.
- Durable human approvals (`flows_approvals.go`) use `GET /api/desktop/flows/approvals` and `GET .../{gate_id}` with normal Desktop `desktop:read` authority for no-store, bounded read-only access; each page carries at most 50 metadata items and its cursor is limited to 256 bytes. Display names are secret-scrubbed and capped at 120 runes. Detail returns the exact complete review only while its encrypted checkpoint is retained; terminal responses contain metadata only, and an unreadable review stays blocked rather than becoming a decision. Detail and decision responses are capped at 64 KiB. `POST .../{gate_id}/decision` accepts only one strict UTF-8 JSON object up to 4 KiB with `gate_generation`, `content_digest` and `decision`. It requires enabled login with a configured password hash and session secret, a valid owner browser session, same-origin CSRF validation, and both current readonly gates to permit writes; any bearer header is refused, including with a valid session cookie. The server derives `local_admin`, rejects client actor fields, and never persists session credentials. Approval/rejection are one CAS against the exact gate identity; after an uncertain reply, reconcile by GET and never replay the POST. A browser-session durable Stop records `local_admin`; bearer and auth-disabled Stops remain actorless. `flowApprovalAuthAvailable` is shared by catalog availability, durable admission/resume and the HTTP guard; without a usable login the server returns `FLOW_APPROVAL_AUTH_UNAVAILABLE` before parking a new run. Verify `TestDurableApprovalHTTPGuards` and `TestDurableApprovalHTTPDecisionLostReplyReadback`.
- Local flow packs are a distinct `aurago.easydrag.local-pack` v1 envelope. `GET /api/desktop/flows/{id}/pack` exports the exact draft and verified pure-block closure; plain flow v1/v2 export remains unchanged. Pack uploads have a 32 MiB raw-body cap and service-level per-document/aggregate caps. `POST packs/preview` and `POST packs/reconcile` are no-store, read-only `desktop:read` operations and remain available under readonly gates; `POST packs/import` requires admin, same-origin session writes or a validated bearer, and both flow/desktop write gates. Import returns only a committed inactive draft; audit with the existing `flow_import` and `flow_block_create` event types. After a definite database rollback, mission cleanup must use `DeleteCreatedFlowMission(missionID, expectedFlowID)` for exact-owner deletion. If the outcome is uncertain, retain the disabled mission for reconciliation and never retry import automatically. Preview/reconciliation create no rows or missions. Verify `TestFlowPackHTTP*`; pack closure/hash/transaction behavior belongs to `internal/flows/AGENTS.md`.
- Flow folders (`/api/desktop/flow-folders`), flow library metadata and flow/block version
  notes use Desktop read scope for GET/HEAD and admin for mutations, with the existing origin,
  availability, readonly and revocable-grant gates. Library, folder and note revisions are
  separate CAS domains; metadata never changes a draft/live revision or test evidence.
  A library PUT preserves omitted fields, clears a folder with null, clears tags with `[]`
  and rejects null tags. Nonempty folders cannot be deleted. Note updates and optional
  publication notes follow their own validated service contracts; an omitted note leaves
  an existing publication note alone, and a differing note on same-draft re-publication
  conflicts rather than overwriting it. Scrub full metadata before previews, expose
  redacted/editable flags, reject redaction-marker roundtrips, and never put metadata text
  into audit or broadcasts. Metadata `flows_changed` reasons do not reload editor drafts.
  Audit `flow_library_change` and `flow_version_note`; ordinary publish retains its audit.
  Verify `TestFlowLibrary*`, `TestFlowFoldersAdmission`, `TestFlowAndBlockVersionNotes`
  and `TestFlowVersionNotePrivacyBeforePreviewTruncation`.
- Mission Control's optional `FlowAdmissionRevoker` bridge is synchronous under the manager
  lock and may only invalidate the bounded Runner admission tracker; never call a manager,
  database or flow/service lock there. Existing timer and deletion lifecycle hooks remain
  asynchronous. Verify `TestFlowAdmissionRevocation*` and block admission cancellation tests.
- Reusable pure blocks use `/api/desktop/flow-blocks` and its subtree, with the same Desktop
  authentication, origin, availability, readonly and revocable-grant gates as flows. GET/HEAD
  need `desktop:read`; all POST/PUT/DELETE need `desktop:admin`. Only `POST validate` is
  readonly-safe. List and version history are bounded keyset pages; editable draft/version
  documents use the ordinary raw editor response, while preview and synchronous simulation
  are scrubbed. `POST {id}/versions` restores the requested immutable block version as a full
  draft replacement with the observed draft revision; it changes no mission, timer or version.
  Publish and deletion require observed revisions; dependencies return only
  bounded identities and deletion rechecks pins transactionally. Simulation requires the
  observed draft revision and creates no run, mission, timer or event. Create, publish and
  delete audit only fixed text and the block ID. There are no block enable or run routes.
  Ordinary flow routes and block routes enforce distinct document kinds, including corrupt rows.
  Pure blocks may call immutable published pure block versions; nested calls share the parent
  execution and bounds. Preview and simulation resolve the observed draft and child versions;
  dependency pages include transitive pin owners without exposing inputs or outputs. Batch nodes
  remain unavailable inside blocks. Goal-only AI proposals exclude block calls: users choose
  published versions in the editor. Verify `TestFlowBlock*`, `TestFlowNestedBlocksHTTP` and
  `TestFlowAIProposalRejectsInventedBlockReferences`.
- `POST /api/desktop/flows/{id}/extract/{preview,apply,reconcile}` uses the existing admin,
  origin, readonly, availability and revocable-grant gates. Bound and validate complete UTF-8
  JSON; preview scrubs review labels while retaining validated IDs and digests. Apply rechecks
  the proposal and acknowledges one atomic parent-draft/block-publication transaction; never
  retry an uncertain write. Reconcile returns records only for matching hashes in one snapshot;
  an unknown result is not proof of failure. Audit only fixed block events and IDs, never
  selection or values. Verify `TestFlowExtractionHTTP*`.
- Normal flow exports with visual groups use wire schema 2; group-free exports remain schema 1.
  The create/import endpoint accepts either and stores schema 1 after validation. Draft PUT,
  version snapshots and AI proposals retain the strict internal schema; no block import/export
  HTTP route is implied. Verify `TestFlowGroupsHTTPImportAndBoundaries`.
- Flagship routes remain under the existing Desktop origin, grant and cancellation gates.
  `POST {id}/simulate` returns a bounded synchronous simulation result from the isolated flow
  service; it cannot invoke production tools or create a run. Validate fixture data and the
  observed draft revision. `GET {id}/runs` adds `has_more`/`next_offset` without removing `runs`;
  ordering is stable for equal timestamps, while concurrent insertion/deletion can shift offsets.
- `POST {id}/repair-mission` requires the observed draft and live revisions. Restore the same
  missing mission ID disabled, preserving flow data; refuse unknown/foreign ownership and audit
  success as `flow_mission_repair`. Repeated requests remain safe. Never activate or run as repair.
- `POST {id}/ai-proposal` generates a review-only draft from a bounded explicit user goal and trusted
  built-in schemas and the static read-only subset in `flows_proposal_reads.go`. Reject invented operations and extra parameters. Existing draft parameters, run data, fixtures and Vault data are not
  sent. Reuse `flowLLM` provider routing, budgets and Guardian; a configured reviewer may also
  receive the goal/catalog. Bound concurrent proposals and validate the model's document/types;
  check the draft revision before and after generation. Return a diff/effects without saving,
  publishing, enabling or executing. Applying remains an explicit editor action with save CAS.
  Verify simulation, pagination, repair and proposal handler tests plus flow LLM policy tests.
- Native document success returns generated file metadata; the authored Flow may pass that reference to
  its attachment node without treating it as copied external text. External reads still enter the copy
  gate. The tool bridge reports actual copied-text refusals as `FLOW_TOOL_DENIED`, with fixed exact-call
  approval guidance and no source text; it reserves `FLOW_ACTION_RULE_REQUIRED` for missing rules.
  Verify `TestFlowPDFCreateThenTelegramUsesGeneratedAttachment` and
  `TestFlowCopyRefusalDoesNotRecommendAnAllowRule`; agent/action-policy and attachment-jail checks remain in force.
- Wiring (`flows_service.go`): `initFlows` recovers a panic (logged at Error with the stack; the store is closed again and `s.Flows` stays nil, so flows are off and the server runs on, `TestFF1InitFlowsSurvivesAPanic`). `initFlows` runs before `MissionManagerV2.StartContext` (it installs the `FlowHooks`, so flow triggers and the startup trigger find them) and `startFlows` after it (old runs marked interrupted, Date/Time timers armed, then one `Service.ReconcileMissions` on a goroutine). A `Service.Start` that fails is retried on a goroutine of its own (`retryFlowsStart`: 5 s doubling to 5 min, every failure logged at Warn with the attempt and the next delay, the recovery at Info, then the same reconciliation; it ends on success, on a cancelled context and on `ErrRunnerClosed`, and `shutdownFlows` ends and joins it first, `TestAudit23FlowsStartIsRetriedInTheBackground`), so a locked flows.db at boot no longer leaves the Date/Time timers, the retention and the interrupted-run marking off until the next restart. `shutdownFlows` runs once the HTTP API is drained and before MQTT, mail, MCP, the sandbox, Looper and the databases stop: `Service.Shutdown` cancels and drains runs, purge jobs/preflight, reconciliation and start-failure writers. The server waits within its 5–15 s budget; after timeout it closes the store only after the background drain and any startup retry finish. The desktop capability `flows` and the API gate are `flowsAvailable`: the service exists and `flows.enabled` and `tools.missions.enabled` are on.
- Configuration: `initFlows` reads `flows.enabled`, `flows.durable_enabled` and the four limits at boot, so a config save that changes them reports the restart reason "EasyDrag flows" (`flowsRuntimeConfigChanged`, effective values); live durable disable also revokes processing as described above. `ai_provider` and `agent.*` are read live, and `flows.ai_provider` is a provider reference (`provider_references.go`). `flows.db` lives next to the Game Maker database (`config.FlowsDBPath`) and is listed in `config.SQLiteDatabasePaths` (backups, the agent's protected files).
- Bridge (`flows_bridge*.go`, `flowMissionBridge`): it never calls a Service method that takes a flow lock; `broadcastMissionState` reaches the Service only through the lock-free `NextTimer`. Only a started ordinary run (`RunFinishedInfo.Started`) reaches `MissionManagerV2.FlowRunFinishedAtDepth`, with the chain depth read from the run record (`tools.CompletionChainDepth`); durable runs use the separate history projection. A run that never started only broadcasts `flows_changed`, because that path runs inside `DeleteFlow`, `CancelMissionRuns` and `Shutdown` and must stay free of database, file and network work. Outputs and trigger data are scrubbed value by value and bounded before Mission Control sees them (the output text 16 KiB, the dependents' `outputs` 64 KiB, history trigger data 16 KiB).
- `broadcastMissionState` is debounced (`missionUpdateDebouncer`, `missionUpdateDebounce` 250 ms, leading and trailing edge), so a burst of flow run events sends at most two `mission_update` frames per window.
- Failures (`flows_bridge_notify.go`): every finished run that was not cancelled records or resolves the planner issue `flow|<flow id>`, and every recorded failure fires `planner_operational_issue` triggers, as agent missions do. A failure notifies per the flow's `notify_on_error` (`desktop`, the default, `push`, `telegram`, `whatsapp` or `off`) under the flood rule of `flowFailureNotifier`: once when the flow starts failing, then at most once an hour (`flowFailureNotifyInterval`) while it keeps failing; a success resets it, a cancelled run neither notifies nor resets, and the state is in memory only. Push and Telegram sends run on goroutines with at most 4 in flight per channel (`flowNotifyMaxInFlight`); beyond that a notification is dropped with a Warn and leaves the failing state unchanged. The message carries the flow name (80 runes) and the error (300 runes).
- WhatsApp (`notify_on_error: whatsapp`, `notify.whatsapp`): the failure notification takes its own four send slots (`flowNotifyMaxInFlight` per channel, so stalled Telegram or push sends cannot use them), with the same flood rule and planner issue as the other channels. A WhatsApp send that cannot go (read-only, not linked) is logged by `tools.SendNotification` and not rerouted to the desktop, as for Telegram. The `notification_channels` option offers WhatsApp only while `whatsAppOwnerReady` holds. `notify.whatsapp` runs `send_whatsapp` with the `text_sent` guard of `send_telegram`: `flowToolOutcome` turns the read-only and not-linked answers into `denied` and `needs_setup`, and `text_sent` is set when the text reached an owner, either as a message of its own or as the caption of a file that went out to any owner (also when the file then failed for another owner). A failed call with `text_sent` is denied, and a later attempt of the same run and node is refused without a dispatch (`flowTextSentRefusals`, `flowTextSentRetention`).
- Hooks (`flowMissionHooks`): `StartFlowRun` first asks `automaticFlowRunsAllowed` (`flowsAvailable`, else `tools.ErrFlowsUnavailable`; then `tools.missions.readonly`, else `tools.ErrFlowRunsPaused`; both from the current config snapshot, so switching flows off or missions read-only stops cron, event and dependent-mission triggers at once, not at the next restart; Mission Control treats both sentinels as a deliberate refusal: a note on the flow mission, one Warn per change then Debug, and a planner admission is `canceled`, not `unknown`), then calls the lock-free `Service.TriggerFromMission`. `flowMissionBridge` implements the optional `flows.RunGate` with the same check, which makes a due Date/Time timer start no run (the occurrence is consumed, Info in the log). A cancel is not refused (`TestAudit23AutomaticRunsFollowReadOnlyAndTheFlowsSwitch`). `FlowMissionDeleted` and `FlowEnabledChanged` take the flow's lock through `DeleteFlowForMission`/`MissionEnabledChanged`, bounded by `flowHookTimeout` (2 min), and the manager calls them only through its tracked `runAsync` work (Stop waits for them; after Stop they are not called); a gone flow is logged at Debug, anything else at Warn. Both read the flow id first with the lock-free `Store.GetFlowByMission` (`flowIDOf`; a delete removes it) and broadcast `flows_changed` with it and the reason `deleted`/`enabled`, so an open editor reacts (`TestFF1MissionHooksBroadcastTheFlowID`). After `shutdownFlows` the hooks only log (`TestC16HooksAfterShutdownOnlyLog`). `flowMissionHooks` also implements `tools.FlowRunReporter` (`StartFlowRunReported`): Mission Control's Run and the trigger API answer a start the flow's skip policy dropped as `tools.MissionTriggerSkippedError{Reason: "flow_busy"}` (`tools.FlowStartSkippedReason`); run id and status are logged at Debug. `flowStartError` wraps `flows.ErrQueueFull` (a full flow queue or `flows.ErrRunnerQueueFull`) with `tools.ErrFlowQueueFull`, a noted refusal like `ErrFlowsUnavailable` and `ErrFlowRunsPaused`.
- The dashboard's cron handlers (`dashboard_handlers_cronjobs.go`, `dashboard_handlers_overview.go`) list a flow's schedule jobs with `managed_by: easydrag` and answer edits, toggles and deletes of them, and adds under an id a flow mission claims (`tools.FlowOwnsCronJob`), with 409 "This schedule is managed by EasyDrag; edit the flow instead."
- `/api/desktop/flows/…` (`flows_handlers*.go`; this section describes the API): bearer tokens need `desktop:read` for GET and HEAD, `desktop:write` for `POST validate` and `desktop:admin` for every other request (`flowsRequiredScope`, applied by `validRouteBearer` and `handleFlows`), because test and live runs execute host tools and publish, enable and secrets write missions, cron jobs, webhooks and the vault (`TestFF1FlowsWritesNeedTheAdminScope`); session users are not affected. Same-origin session writes, `FLOWS_DISABLED` (503) and `FLOW_PERMISSION_DENIED` (403) gates. `FLOWS_DISABLED` means only that flows are switched off or not available at all (`flowsAvailable`: `flows.enabled`, missions off, no flow service because the store did not open; and Mission Control's flow cancel without a flow service); EasyDrag shows its "switched off" card with "Open settings" for this code alone. Every other reason why the API cannot serve a request is a 503 with its own code, which EasyDrag shows as an error with "Try again" (audit 2026-10-08, finding 1.2): `FLOW_MISSION_CONTROL_UNAVAILABLE`, `FLOW_RUNNER_STOPPED`, `FLOW_VAULT_UNAVAILABLE` and `FLOW_REQUEST_CANCELLED` (below). `handleFlows` splits the Desktop admission around these gates: authentication first, then the flows gates (a read-only desktop or missions answer `FLOW_PERMISSION_DENIED`; `POST runs/{run}/cancel` passes a read-only desktop, as Mission Control's cancel does, and passes the `flowsAvailable` gate while the flow service exists (so a run can be stopped after `flows.enabled` or the missions tool was switched off at runtime; it stays `FLOWS_DISABLED` when the service was never created), but not read-only missions, mirroring `CancelCheck`), then a cancelled write gets the 503 below, then `checkDesktopOperation` with `flowsDesktopOperation` (GET, HEAD and POST validate are reads, the run cancel is a stop), so every other write carries a Desktop grant that a readonly switch revokes (`TestFU*`). Errors are `{"error", "code"}` with stable codes and go through `s.flowsErrorFrom(w, r, err)`, which matches with `errors.Is`/`errors.As`, never by text: `FLOW_INVALID` (422, with `issues`), `FLOW_NOT_FOUND` and `FLOW_RUN_NOT_FOUND` (404), `FLOW_REVISION_CONFLICT`, `FLOW_NOT_PUBLISHED`, `FLOW_NO_TRIGGER`, `FLOW_EXISTS` and `FLOW_MISSION_AMBIGUOUS` (409), `FLOW_DISABLED` (409, `flows.ErrFlowDisabled`: `POST {id}/run` of a published flow that is switched off, as Mission Control refuses a disabled mission; test runs stay allowed; the same refusal is `FLOW_MISSION_MISSING` for `flows.ErrFlowMissionMissing` when the mission is gone and 503 `FLOW_MISSION_CONTROL_UNAVAILABLE` for `flows.ErrMissionControlUnavailable`), `FLOW_LOCKED` (409) for `tools.ErrMissionLocked`, `FLOW_MISSION_MISSING` (409) for `tools.ErrFlowMissionNotFound`, `FLOW_RUN_LIMIT` (429) for a full queue, `FLOW_RUNNER_STOPPED` (503) for a closed runner (`flows.ErrRunnerClosed`: the service is shutting down), `FLOW_TOO_LARGE` (413: a body over its limit, `flows.ErrDocumentTooLarge`, `flows.ErrTestDataTooLarge`), `FLOW_BAD_REQUEST` (400) for an unsupported schema or an unknown template, and a `NodeError`'s own code (400, `FLOW_NODE_FAILED` when empty). `FLOW_INTERNAL` (500) carries only a generic message; the cause (paths, SQL, vault text) is logged at Warn, scrubbed and cut to 300 runes, with the route and flow id. A request whose context was cancelled (the client went away, the server drain cancelled it, or revoking the Desktop grants did) gets 503 `FLOW_REQUEST_CANCELLED` "the request was cancelled" (Debug log), never an implicit 200: a client that still waits (drain, revocation) reads it, nothing was done, and 503 lets the editor's saver retry (net/http has no status for a request the server abandoned; a 4xx would make the saver give up). Typed-nil errors land in `FLOW_INTERNAL` without a panic.
- `GET /api/desktop/flows/{id}/enabled` is a read (`desktop:read`, same no-store policy) and returns only `mission_state`. The service reads the stored flow kind and mission binding without decoding its documents; Mission Control distinguishes `enabled`, `disabled`, `missing`, `mismatch` and `unavailable` only after checking `execution_type: flow` and the exact `FlowID` under its manager read lock. `POST {id}/enabled` keeps its existing write gates and passes the expected flow ID through the flow bridge; the manager checks it under the mutation lock before either switch direction, with a mismatch answered as 409 `FLOW_MISSION_MISMATCH`. A `disabled` read after a failed manager save is only current in-memory state, not proof of persistence or timer cleanup.
- Partial publish: when `Service.Publish` returns a record and an error, the revision is live but Mission Control or the timers were not updated. The answer is 200 `{"flow", "issues", "partial": true, "code": "FLOW_PUBLISH_INCOMPLETE", "error": "Published, but not every part could be updated (Mission Control or timers). Publish again to finish."}`; the flow is broadcast as `published` and audited with status warning. `HasUnpublishedChanges` is false then, and publishing the same draft revision again finishes the update, so the editor keeps its Publish button on `partial`. Exception: when the flow's mission is gone from Mission Control (`tools.ErrFlowMissionNotFound`; a publish never recreates it) the code is `FLOW_MISSION_MISSING` with "Published, but the flow's Mission Control entry is missing. Export the flow, delete it and import it again."; other routes answer that sentinel with 409 `FLOW_MISSION_MISSING`.
- `flowsJSON` encodes before it writes the status (an encode failure is 500 `FLOW_INTERNAL`); `flowsCollectionRoutes` lists only the collection routes `handleFlows` dispatches and must follow it.
- Flow secrets are vault entries `easydrag_<name>` (name `[a-z0-9_]{1,40}`, value at most 4 KiB, else `FLOW_TOO_LARGE`; writes and deletes limited to 30 per minute per client IP, else 429 `FLOW_RATE_LIMITED`; without a vault every secrets route answers 503 `FLOW_VAULT_UNAVAILABLE`). The API lists names and never returns values; a write goes through `WriteUserSecretContext` (not agent-readable, bounded by the request). The value is not registered with the global output scrubber on write: `flowSecrets.ReadSecret` registers it, raw and trimmed, when a run reads it, before any node can output it, so writes do not grow the process-wide scrubber. `tools.IsPythonAccessibleSecret` blocks the `easydrag_` prefix, so the agent's vault tool, Python and skills can neither list, read, create nor delete them (`TestC17FlowSecretsStayOutOfTheAgent`). A delete answers `used_by` with the published flows whose live revision names the secret in a `secret_ref` parameter of an enabled node (literal names only); EasyDrag's secret field deletes through this route and shows `used_by` in a warning. Audit entries carry the name, never the value.
- Run data answers go through `flowsJSONScrubbed` and SSE events through `writeFlowSSE`; both scrub the decoded values (`flowScrubbedJSON`, `scrubFlowValue`), not the JSON text. Flow ids outside `[A-Za-z0-9_-]{1,64}` and unknown sub-paths are `FLOW_NOT_FOUND`. New fixed-shape `{id}/…` routes add their segment count to `flowRouteSegments`; `flowRoute` separately validates the inline shapes `{id}/scenarios` (and `{id}/scenarios/{scenario}`) and `{id}/versions/{revision}/note`. Run event JSON is scrubbed once per (run, seq) (`flowSSECache`, 1024 entries / 16 MiB, events over 1 MiB per stream) and shared by the streams. The flow store scrubs at write time too (`flowStoreScrubber`, installed by `Store.SetScrubber`), so stored run data is already scrubbed.
- Runs (`flows_handlers_runs.go`): `GET runs/{run}/events` sends `event: snapshot` (the stored `RunDetail`, read after subscribing), then each bus event after the start point as `id: <seq>` + `event: event`, then `event: end`; `: heartbeat` comments every 15 s. The start point is the larger of `?after=` and `Last-Event-ID` (EventSource reconnects with its original URL); values outside 0..2^20 are ignored. `end` means the run is over (run_finished delivered, a final snapshot, a run the bus does not know, or a channel closed before any event); `event: resync` `{"after": <seq>}` means the bus dropped a subscriber that fell 256 events behind while the run goes on, so the client reconnects with `?after=`. At most 16 streams per run, 8 per client address (`ClientIP`) and 64 in total (429 `FLOW_RUN_LIMIT`). Streams end on the shutdown drain (`trackHTTP` cancels the request) and keep `httpstream`'s renewed write deadline (never cleared). `POST runs/{run}/cancel` answers 202 (also again while the run winds down), 404 `FLOW_RUN_NOT_FOUND` for unknown runs and 409 `FLOW_RUN_FINISHED` for ended ones; only the first cancel of a live run is audited. Run ids outside `[A-Za-z0-9_-]{1,64}` are 404. EasyDrag's test dialog reads `GET {id}/publish-preview` before every test for the effects of the real params (`CollectEffects`), so that route stays free of side effects. Test data exists only for enabled triggers of the draft (400 for an id that is no node id, 409 `FLOW_NO_TRIGGER` otherwise). Verify with `go test ./internal/server -run 'TestFlowsAPI|TestC18'`. `POST {id}/test` takes an optional `base_revision` (409 `FLOW_REVISION_CONFLICT` when the draft moved on, `flows.ErrRevisionConflict`). `GET {id}/export` redacts credential headers (`flows.RedactCredentials`).
- Catalog (`flows_handlers_catalog.go`): `GET node-types` is cached per registry generation, configuration snapshot and language (`flowNodeTypesCache`, at most one answer per language) and revalidated against the Decisions availability stored in each answer, then answered with a weak `ETag` and `Cache-Control: private, no-cache`; a matching `If-None-Match` gets 304, and `HEAD` gets the headers of `GET` without the body. The gzip middleware compresses it on the main HTTP/HTTPS listeners (the loopback and tsnet listeners have no gzip). An in-place write to the live configuration (no snapshot swap) does not refresh it, as for `flowCatalogEnv`. The palette's `effects` and `risky` describe a node with default parameters (a generic node: its worst case). They are hints, not a safety guarantee: the publish preview (`CollectEffects` over the real parameters) is authoritative, and at run time every tool call passes the tool's own gates.
- Options (`node-types/{type}/options/{param}`, `flowOptionList`): every label and hint is cut to 120 runes, and each source offers only values its node can use. Webhooks: all of them, like Mission Control's picker, with a disabled one marked in its hint (`easydrag.option.webhook_disabled`). The mail trigger offers active, agent-accessible IMAP watchers. Store selectors use allowed IDs only. Web Push requires a ready manager with a subscription. Disclose SMS costs on Telnyx and all-channel options. Notification channels: only those `tools.SendNotification` sends to (WhatsApp only when `whatsAppOwnerReady` holds, Discord only when enabled, not read-only and with a default channel). AI models: only providers that can answer an `ai.step` (`flowChatProvider`, the static checks of `flowProviderEntry`); the default names the `flows.ai_provider` model, else the main model. Missions: the hint is the execution type, `agent` for older agent missions without one. Home Assistant entities are sorted by id, cut at 2000 with `"truncated": true`, and reused per configuration snapshot (`flowHACache`: a list for 30 s, an error for 5 s); concurrent misses share one Home Assistant request (singleflight, detached from the first caller, 10 s timeout). `FLOW_OPTIONS_UNAVAILABLE` (502) carries the cause scrubbed and cut to 200 runes. `POST validate` changes nothing, so it also works while missions or the desktop are read-only (`flowsReadOnlySafe`; desktop permission and origin checks still apply); `mode` is `draft` (also when empty) or `publish`, anything else is 400. `validate` with `publish` cannot check rules that need the flow id (the self-trigger of a `trigger.mission_completed` on the flow's own mission); publish and publish-preview do, so "valid" is not "publishable". `templates/…` and `validate/…` are 404 `FLOW_NOT_FOUND`. Verify with `go test ./internal/server -run 'TestFlowsAPICatalog|TestFlowOptions|TestC19'`.
- Mission Control's run and trigger on a flow mission: the desktop app posts `/api/desktop/integrations/missions/v2/{id}/run` (and `/trigger`), which runs under a Desktop grant; `dispatchDesktopOwnedMission` routes a flow mission to `RunNow`/`TriggerMission` (a flow run) before the owner path, because `QueueOwnedMission` is for agent missions and refuses flows (`TestMergeIntegrations*`).
- Mission Control cancel on a flow mission (`handleMissionCancelV2`) cancels the flow's live runs through `Service.CancelMissionRuns`, called after `MissionManagerV2.Get` (a copy; the manager's lock is not held, because unstarted runs are reported to `FlowRunFinished` on this goroutine) with a detached 10 s context: 202 when an ordinary run was cancelled (queued and waiting ordinary live runs go with it); a durable or markerless checkpoint instead refuses the aggregate stop before effects. Its flow answers carry a code through `flowsError` (picked in the handler with `errors.Is`; not `flowsErrorFrom`): `FLOW_DURABLE_GENERATION_CONFLICT` (409: stop the durable run individually), `FLOW_NO_ACTIVE_RUN` (409: the mission is not running, `tools.ErrMissionNotRunning` from `CancelCheck`, or no live run was left to cancel; Mission Control shows its EasyDrag hint for this code only), `FLOW_MISSION_AMBIGUOUS` (409), `FLOW_NOT_FOUND` (404), `FLOW_INTERNAL` (500) and `FLOWS_DISABLED` (503, no flow service). Agent missions keep the code-less `jsonError` answers. `CancelCheck` still requires a running mission, so ordinary live runs that are all still queued use `POST /api/desktop/flows/runs/{run}/cancel`; durable runs use their separate generation-fenced stop route.
- Child history: read-only `runs/{run}/steps/{parent_seq}/children` returns one bounded trace; `.../children/{invocation_id}/document` reads the exact run-pinned child, never a current version. Both use the existing Desktop read gate, bounded context, no-store and fixed 404/503 errors. Run and simulation child data use the flow service's typed final encoder; write its bytes unchanged so redaction cannot alter identities and the 256 KiB trace limit includes the entire response. Simulation keeps traces and verified documents inline and has no child-history URLs. Verify `TestFlowChildHistoryHTTP` and the existing simulation tests.
- Audit: user actions go to the audit timeline (source `mission`) as `flow_create`, `flow_import`, `flow_publish`, `flow_enable`, `flow_disable`, `flow_delete`, `flow_secret_set`, `flow_secret_delete` and `flow_run_cancel`. A new type needs an option in the dashboard's audit type filter (`ui/dashboard.html`) and a `dashboard.audit_type_<type>` label in all 16 `ui/lang/dashboard` files (`TestC17AuditTypesAreRegisteredInTheDashboard`).
- AI steps scan the full authored task through `security.GateScanComposedPrompt` before
  task-provider resolution. Critical or incomplete local scans withhold immediately;
  uncertain findings stay advisory. An enabled LLM Guardian or PromptSec judge reviews
  both instructions and prompt as one task, with provenance-aware review instructions.
  Completed safe/suspicious verdicts continue, dangerous refuses with `FLOW_PARAM_INVALID`,
  and missing/failed/incomplete reviews return fixed retryable errors without source text.
  Engine fences and all external ingress/output thresholds remain in force. Each finding
  records a payload-free `prompt_security` operational issue, deduplicated per flow/node,
  with the runtime decision only; no prompt, source snippet or model-written reason is
  stored. The agent's next-contact notice path delivers it, including when today's
  ordinary notice slot is spent. Verify `TestFlowAIStep*`, `TestFlowPrompt*` and planner/agent
  `TestPromptSecurity*`.
- Verify with `go test ./internal/server -run 'TestFlowsAPI|TestC17'`. The WhatsApp notification checks are `TestC13WhatsAppTextIsNotSentTwice`, `TestC13NotificationChannelRefusals`, `TestC15WhatsAppFailureNotificationHasItsOwnSlots`, `TestC19NotificationChannelOptions` and `TestFlowCopyRefusalDoesNotRecommendAnAllowRule`; run them with `go test ./internal/server -run '(TestC13|TestC15|TestC19|TestFlowCopyRefusal)'`.

### CYD Creator

- Icon library routes use the normal CYD gates: `GET icons` needs read access,
  `POST projects/{id}/icons` is a write route requiring `If-Match` and a strict
  catalog selection. Load its manifest/files through `uiFiles` (verified
  external web resources), never from unverified asset roots or request URLs.
  `GET capabilities` supplies the designer with `icon_offsets` from the domain
  for the same frame alignment as generated firmware. Keep the PNG response bytes unchanged.
  `TestCYDCreatorIconAPI` covers lookup, import, version and selection refusal.

Domain, storage, events and build rules live in `internal/cydcreator/AGENTS.md`; this section owns wiring,
configuration, the HTTP API and the Docker adapter. The desktop client (`ui/js/desktop/apps/cyd-creator-*.js`)
depends on the API, SSE and error contracts below; its side is in `ui/js/desktop/apps/cyd-creator/AGENTS.md` (CYD Creator).

- Wiring (`cyd_creator_service.go`): `initCYDCreator` runs after `initGameMaker` only when `cyd_creator.enabled` is
  on; projects live in the desktop workspace (`desktop.ConfigFromAuraConfig`), artefacts in
  `<directories.data_dir>/cyd_creator/`, the database at `sqlite.cyd_creator_path`. `cydCreatorStorageProblem` keeps the feature off (the server runs on)
  when the builder's pull record `cyd_builder_image.json` next to the database (`cydBuilderTrustFile`, passed as
  `TrustFile`) would lie inside the virtual desktop workspace or the agent's file root (the nearest
  `agent_workspace` ancestor of `directories.workspace_dir`) outside the protected data directory: an agent-written
  record would let a locally built image pass as AuraGo's pull. Paths are compared after `EvalSymlinks`, which does
  not resolve Windows junctions or mount points (administrator-made layouts only; `tools.IsProtectedSystemPath` has
  the same blind spot). A refusal or a failed `NewService` leaves a generic reason without paths in
  `Server.cydCreatorProblem`. `shutdownCYDCreator` runs in `Start`'s deferred cleanup after the HTTP drain:
  `Service.Close` (job runs, build worker, database), withdrawing the default service, then `cydDockerBuilder.Close`.
- Configuration (`internal/config/cyd_creator.go`): `config.Load` normalizes the section
  (`NormalizeCYDCreatorConfig`, a warning per change): zero means the default (except `max_repair_attempts`, where 0
  is valid: no repair), numbers are clamped (build 60–1800 s,
  cold 60–3600 s and at least build, memory 512–16384 MB, CPUs 0.5–16 with NaN/±Inf the default 2, idle stop
  1–1440 min, repairs 0–10, job 5–120 min, kept builds 1–50, heartbeat 30–600 s), an invalid `builder_image`
  (`[host[:port]/]path[:tag][@sha256:<hex>]`, lowercase path components, at most 255 bytes) becomes the default and
  `ota.public_url` loses trailing `/` and is blanked (warning without the value) when it breaks the device URL rule;
  a save refuses such a URL (`cydPublicURLProblem` mirrors `cydcreator.ValidateDeviceURL`, host charset
  `[A-Za-z0-9.-]` included, because `internal/config` cannot import `cydcreator`;
  `TestCYDCreatorPublicURLMatchesDeviceRule`). Config saves
  (`handleUpdateConfig`, `applyConfigPatch`) run `validateCYDCreatorSave`: `config.ValidateCYDCreatorConfig` on the
  values the save changes compared with `config.yaml` before it, so a hand-edited value that `Load` clamps never
  blocks saving other sections; cold ≥ warm is checked when either timeout changes. The config page sees loaded
  defaults through `injectCYDCreatorDefaults`; `cyd_creator.model` is a provider reference
  (`provider_references.go`).
- Restart and live changes (`cydCreatorRestartReason`): with a running service a change of builder image, memory,
  CPUs, idle stop or `docker.host` is "CYD Creator builder"; without one (switched on since startup, or a failed or
  refused start), every save that leaves `cyd_creator.enabled` on adds "CYD Creator service", unless the new
  configuration would be refused again (`cydCreatorStorageProblem`). Timeouts, retention,
  model and OTA apply live: `replaceConfigSnapshot` calls `Service.UpdateLimits(cydCreatorLimits(…))`, which
  normalizes a copy first. Switching off and read-only also reach running work: `initCYDCreator` and
  `replaceConfigSnapshot` (before `revokeDesktopRuns`) call `Service.UpdatePolicy(cydCreatorPolicy(cfg))`
  (`cyd_creator.enabled`, `virtual_desktop.read_only`; rules in `internal/cydcreator/AGENTS.md`).
- Capability `cyd_creator` (`cydCreatorCapability`): the API is available, `docker.enabled` and not
  `docker.read_only` (the builder creates, starts and execs). API gate (`cydCreatorAvailable`): service present and
  `cyd_creator.enabled`, else 503 `CYD_DISABLED`; switched on without a service it adds `details.problem` (storage
  refusal or failed start) and/or `details.restart_required`.
- Simulation (`cyd_creator_simulation*.go`) uses the verified builder image in one private, offline container
  per run. Never share compiler mounts or expose emulator ports. Keep the revision check, hard expiry,
  Docker policy checks and cleanup on cancellation. Only desktop write routes can retry or upgrade a
  same-origin session. Scope touch, serial output and the optional literal TCP endpoint to that socket.
  Stop on permission withdrawal. Automatic tests never receive a grant. Verify `TestCYDSimulationIsolation`,
  `TestCYDSimulationRelayRevocation` and the opt-in `TestCYDSimulationLive` in the builder workflow.
  For interactive frames, bind the first matching firmware board announcement to the session before
  calibration. Only the embedded board profile determines buffer sizes. Send RGB565 and accept touches
  in that build's logical orientation. SPI pixel and touch axes can differ in portrait. Verify
  `TestCYDSimulationDisplay` and the opt-in `TestCYDSimulationDisplayLive` matrix in
  `documentation/cyd-creator.md` when changing the panel or input mapping.
- Routes (`cyd_creator_routes.go`, handlers in `cyd_creator_handlers.go`, `cyd_creator_build_handlers.go`,
  `cyd_creator_job_handlers.go` and `cyd_creator_devices_handlers.go`): `/api/desktop/cyd-creator/` dispatches
  through `cydCreatorRoutes(s)` (the plan 2 table, plan 3's `cydCreatorJobRoutes` and plan 5's
  `cydCreatorDeviceDesktopRoutes`), `/api/cyd-creator/device/` through `cydCreatorDeviceRoutes(s)`
  (`cydCreatorDeviceEndpointRoutes`). That prefix is a session-auth bypass subtree (`authBypassSubtrees`; the
  password lockdown still blocks it), so `handleCYDCreatorDevice` answers 401 `CYD_UNAUTHORIZED` to every request
  without a device token before the route lookup, the feature gate and any body read: `cydDeviceTokenPresent`
  needs exactly one `Authorization: Bearer` credential matching `cydDeviceTokenPattern` (`ccdt_` + 64 lowercase
  hex); session cookies and API tokens of any scope never reach a device handler. Each handler then authenticates
  the token through the service (hash lookup, device binding, failed-authentication limit;
  `internal/cydcreator/AGENTS.md`, "Devices, OTA and transfer"). Desktop routes check in
  order: authentication with the route's scope, 405 (with `Allow`, HEAD wherever GET) or 404, `CYD_DISABLED`, a
  same-origin `Origin` for every session request other than GET/HEAD (403), then `Write` routes answer 403
  `CYD_READONLY` while the desktop is read-only and pass `checkDesktopOperation(desktopWrite)`, `Stop` routes (build
  and job cancel) pass `checkDesktopOperation(desktopStop)`, which read-only allows. Bearer tokens need
  `desktop:admin` for `Write` and `Stop` routes and `desktop:read` for the rest (including
  `POST builds/{id}/decode-backtrace`); `validRouteBearer` uses `cydCreatorBearerScope`. A new mutating route sets
  `Write` or `Stop` (`TestCYDCreatorEveryMutatingRouteNeedsTheWritePermission`,
  `TestCYDCreatorBearerScopeMatchesTheRouteTable`).
- Requests and answers: errors use the flows-style envelope `{"error","code","details"}` with the status table
  `cydCreatorHTTPStatus`; untyped errors and typed `CYD_INTERNAL` are 500 `CYD_INTERNAL` "internal error" without
  details (cause logged, scrubbed), a request the client or the drain cancelled is 503 `CYD_INTERNAL`. JSON bodies
  hold exactly one value without unknown fields or trailing data (400 with a generic text; the layout PUT 422
  `CYD_INVALID_LAYOUT`) and are capped before reading: 64 KiB (413), job start and confirm 192 KiB
  (`cydJobBodyLimit`: 8000 prompt characters and 16 KiB of attachments even as six-byte escapes), the layout
  `MaxLayoutBytes` + 64 KiB, an app file 256 KiB (413 `CYD_FILE_LIMIT`), the multipart asset upload 2 MiB + 64 KiB
  (413 `CYD_ASSET_TOO_LARGE`). `If-Match` loses quotes and a `W/` prefix and is lower-cased; the layout PUT needs the
  version (≥ 1), file PUT and DELETE the SHA-256 or `*`. Assets and artefacts go through `cydServeReader`
  (`http.ServeContent` with the Content-Type set first, Range/HEAD, the file always closed); every file answer carries
  `X-Content-Type-Options: nosniff`, artefacts are attachments with `X-CYD-SHA256`. `GET capabilities` overlays the
  service answer: `enabled` from the config, `readonly` when the desktop is read-only or a bearer token lacks
  `desktop:admin`.
- SSE `GET projects/{id}/events`: subscribes, then sends the backlog after max(`?after=`, `Last-Event-ID`) in pages
  of 500 and drops live events with a seq it already sent (ephemeral events, seq 0, have no `id:`), then
  `event: stream_ready` without id, live events and `: ping` every 15 s. `stream_ready` carries `{"after":N}`, N the
  seq the live loop continues after (the last backlog event, else the resume point), plus `"reload":true` when
  events after the resume point were pruned or the resume point lies above the project's newest event (forged, or a
  restored or reset database; the stream continues from the newest, N); the client moves its cursor to N. `armCYDSSEWrite` sets a 30 s write
  deadline before each frame; on the API listeners that deadline caps the budget `httpstream.WithWriteTimeout`
  renews on every write and flush (`agentHTTPWriteTimeout`, 40 min, on the main listener), so a stuck client times
  out within 30 s; the deadline is never cleared. A failed write or flush, a closed subscription (subscriber dropped, project
  deleted, service closed) or the client leaving ends the stream, and the client resumes with `Last-Event-ID`. HEAD answers
  headers only.
- Agent jobs (plan 3; job rules in `internal/cydcreator/AGENTS.md`): `initCYDCreator` purges leftover
  `cyd-creator-<job>` short-term-memory sessions (`sweepCYDCreatorAgentSessions` via `memory.TransientSessionIDs`,
  keeping those of queued or running jobs) and installs the runner (`SetRunner`) before it publishes the default
  service. `cydCreatorAgentRunner` (`cyd_creator_runner.go`) uses the shared Desktop run and streaming contracts:
  `agent.ExecuteAgentLoop` under `beginDesktopRun` in fresh session `cyd-creator-<job>:<run>` (permanently purged after each phase) with the
  prepared profile `cyd-creator/v1/{planning,layout,coding}` (repairing uses coding; `cyd_creator_prompt_profile.go`:
  shared ground rules, every workflow reads API reference topic overview first), `AllowedTools` exactly
  `agent.CYDCreatorPhaseToolSchemas(phase)`, tool budget `gameMakerToolCallLimit`, Game Maker's `StreamThroughput`,
  RunComplete hooks `PlanAccepted` (planning) and `JobFinished` (coding, repairing) and the job bound with
  `cydcreator.WithJobContext`. The phase request is the prompt plus a JSON job context inside `<external_data>`
  (plan, user changes, attachments, hooks, repair diagnostics, tool budget, seconds left rounded down to 30).
- `cyd_creator.model` is a provider ID ("" = main provider); an unknown ID or an empty model is `CYD_DISABLED`. The
  private checkpoint (`Service.SaveAgentContext`) keeps user, assistant and tool messages only, scrubbed, continues
  from the bounded request view and is capped at 2 MiB (`cydCreatorTrimConversation` drops the oldest rounds); an
  unreadable one is skipped. The run sets `PreserveReasoning`: reasoning is kept and replayed on the same provider
  and model, and dropped when either changed. A failed loop returns
  `cydCreatorAgentFailure`: its text is a generic category (the normal chat's texts, "could not be reached", the
  quota text), the raw error is logged and stays in the chain; the service scrubs the text again
  (`ServiceConfig.Scrub` = `security.Scrub`). A tool-limit final response outside planning ends the round normally.
  The broker forwards nothing: chat text and progress come from the service (`NoteAgentReply` keeps the final
  answer as the fallback summary).
- Job routes (`cydCreatorJobRoutes`): `POST projects/{id}/jobs` (Write, 202 `{"job"}`), `GET projects/{id}/jobs`,
  `GET jobs/{id}`, `POST jobs/{id}/confirm` (Write, 200 `{"job"}`), `POST jobs/{id}/cancel` (Stop, 202 `{"job"}`,
  409 `CYD_JOB_STATE` once finished or after an earlier admitted publication succeeds), `POST projects/{id}/draft/discard` (Write, 204 also without a draft),
  `GET projects/{id}/messages`, `GET projects/{id}/revisions`, `GET revisions/{id}/diff`,
  `POST revisions/{id}/restore` (Write, 200 `{"version","revision"}`). Every job POST body may be empty; start and
  confirm ≤ 192 KiB, the others ≤ 64 KiB. Verify `TestCYDCreatorJob*`, `TestCYDCreatorRunner*`,
  `TestCYDCreatorPromptProfiles` and `TestCYDCreatorStartupSweepPurgesLeftoverAgentSessions`.
- Builder (`cyd_creator_builder.go`, `cydDockerBuilder`): one container `aurago-cyd-builder`, created from the
  verified image ID (`sleep infinity`, init, user 1000:1000, `HOME=/tmp`, `NetworkMode none`, `CapDrop ALL`,
  `no-new-privileges`, read-only rootfs, tmpfs `/tmp` 1 GiB `rw,exec,nosuid,nodev`, memory = memory-swap and CPUs
  from the config, 512 pids, restart `no`, managed labels with a fingerprint of the settings and the image ID that
  triggers recreation), and the labelled named volumes `aurago-cyd-work` at `/work` (the archive API cannot write
  into tmpfs or a read-only root) and `aurago-cyd-cache` at `/cache`, shared by all projects. Trees go in with
  `PUT /archive` (uid/gid 1000), artefacts come back with `tools.DockerGetArchiveContext` (256 MiB cap),
  `cyd-build`/`cyd-addr2line` run as execs whose multiplexed output is streamed (`tools.DockerStreamContext`). All
  Engine calls pass the runtime Docker gates (`docker.enabled`; mutations need `docker.read_only` off). The image is
  only pulled (two-hour limit, progress from the JSON stream), never built; image trust and the pull record:
  `internal/cydcreator/AGENTS.md` (Builder image).
- For a trusted default CYD builder, `Status` reads the existing image inspection's OCI version label.
  Only 1.0.x on the rolling default tag sets `toolchain.simulator_update_required`. Never infer trust
  from the label or offer a pull to change a pinned digest. Verify `TestCYDBuilderSimulatorUpdate`.
- Container output is untrusted: arguments are checked again (board env, cache key, build id, 1–64 addresses of at
  most 8 hex digits); `extractArtifacts` accepts only the exact `out/` paths (merged.bin and firmware.bin ≤ 16 MiB,
  firmware.elf ≤ 128 MiB, result.json ≤ 1 MiB, `fonts/ui_font_*.c` and `fonts/fonts.json` at the service's font cap,
  `build.log` read but not kept; at most 1024 entries and 256 MiB in total, sizes checked before reading) and
  refuses links, devices, unsafe names, duplicates and unknown entries instead of skipping them; the exec demuxer
  refuses frames above 1 MiB and stream bytes other than stdout/stderr, raw (TTY) output stops at 8 MiB, log lines
  are cut at 4096 bytes on a rune boundary. Users see generic errors (`cydPublicDockerError`: operation and HTTP
  status or "not reachable"; `cydPullReason` for pulls), because `ToolchainStatus.Error` reaches read-only sessions;
  Engine text, socket paths and addresses go to the server log only.
- Container lifecycle: the first use in a process replaces a running managed container (an orphan `cyd-build` of an
  earlier process could hold its lock); a container with the builder's name but without the CYD Creator labels is
  refused with `CYD_DOCKER_UNAVAILABLE` and never touched. A (re)started container clears `/work/ccb_*` and
  `/work/a2l_*`; each build removes its work directory. Cancel, timeout and a broken or hostile output stream stop
  and remove the container (the Engine cannot kill one exec) and the next build creates a fresh one; `Close` stops
  and removes it too (the volumes stay); the `idle_stop_minutes` timer only stops it. The agent docker tool, agent
  Compose and the image reservation protect the container, its volumes and the image repository
  (`internal/tools/AGENTS.md`); the administrator container API lists the owner `cyd-creator` (above).
- Default socket proxy (`tecnativa/docker-socket-proxy` v0.5.0 with the compose environment; rules read from the
  pinned image's `haproxy.cfg.template` on 2026-10-11; live-checked the same day: `TestCYDBuilderStubMechanicsLive`
  passes with `DOCKER_HOST` pointing at that proxy, only `POST /build` is refused): every
  non-GET request needs `POST=1`; container inspect, create, start, stop and remove, `PUT`/`GET /archive` and exec
  create are `/containers` paths (`CONTAINERS=1`), exec start and inspect need `EXEC=1`, image inspect and pull
  `IMAGES=1`, volume create `VOLUMES=1`, API negotiation `VERSION=1`; `BUILD=0` is fine. HAProxy's
  `timeout server 10m` ends an exec stream that stays silent for ten minutes (the build fails and the container is
  discarded).
- Devices and transfer (plan 5, `cyd_creator_devices_handlers.go`): desktop routes `GET projects/{id}/devices`,
  `POST projects/{id}/devices` (Write; 503 `CYD_OTA_DISABLED` while OTA is off, else 201
  `{device, config_blob, config_offset}` with the blob in base64), `PATCH devices/{id}` (Write,
  `{name?, target_build_id?}` → `{device}`), `DELETE devices/{id}` (Write, 204), `GET projects/{id}/export`
  (read; `application/zip` attachment with `Content-Length`, `no-store`, nosniff) and `POST import` (Write; multipart field `file`, the body capped at
  `MaxImportBytes` + 1 MiB (`cydImportBodySlop`), larger is 422 `CYD_IMPORT_INVALID` `too_large`; 201 `{project}`).
  Read-only viewers list devices and export. Status table: `CYD_FILE_LIMIT` 413, `CYD_IMPORT_INVALID` and
  `CYD_TEMPLATE_TOO_NEW` 422, `CYD_UNAUTHORIZED` 401, `CYD_RATE_LIMITED` 429, `CYD_OTA_DISABLED` 503,
  `CYD_DEVICE_NOT_FOUND` 404.
- Device endpoints (`cydCreatorDeviceEndpointRoutes`): `POST heartbeat` (`{interval_s, update}`),
  `GET firmware/{id}` and `POST ota-result` (204); JSON bodies are strict and at most 64 KiB. `cydDeviceRequest`
  passes the bearer token and `ClientIP(r, server.https.behind_proxy)` to the service, so boards behind a reverse
  proxy do not share one failed-authentication bucket. Firmware goes through `cydServeReader` with
  `Content-Length` (the reader is cut to the build record's size), `X-CYD-SHA256`, `Cache-Control: no-store,
  no-transform` and nosniff, and `gzipRequestEligible` keeps the whole subtree uncompressed: the firmware compares
  `Content-Length` with the offered size. `update.url` is a path, never absolute (`internal/cydcreator/AGENTS.md`).
- Device tokens (scope `cyd_creator_device`, `cydcreator.TokenScopeDevice`) are stored as SHA-256 in `cc_devices`,
  never in the API token store: `POST /api/tokens` refuses the scope (`validateTokenScopes`), API tokens never pass
  the device gate, and a device token on a desktop route is 403 (`validRouteBearer` rejects it). Verify
  `TestCYDCreatorDeviceTokensStayInTheirLane`, `TestCYDCreatorDeviceEndpointsBypassOnlyTheirSessionAuth` and
  `TestCYDCreatorDeviceRoutesRefuseMissingTokensBeforeTheBody`.
- Device URL and pin (`cyd_creator_devices_endpoint.go`): `cydCreatorDeviceBaseURL` is `cyd_creator.ota.public_url`
  (trailing `/` dropped) or derived: the HTTPS domain or `server.host` with the HTTPS port (443 omitted), a LAN IPv4
  (`firstLANIPv4`) for wildcard and loopback binds, else `http://` with `server.port`. A wildcard bind inside Docker
  derives the container address and an IPv6 address is no device URL: such setups need `public_url`.
  `cydCreatorDeviceEndpoint` (minting only) checks the URL with `cydcreator.ValidateDeviceURL` (`cydCheckDeviceURL`)
  and for https resolves the pin, the SHA-256 of the DER leaf certificate: AuraGo's own certificate file for a
  derived URL (self-signed, custom `cert_file`, or the autocert cache entry named after the domain), a TLS probe
  (`cydTLSProbe`, 5 s, verifies nothing on purpose) when that file cannot be read (Let's Encrypt has not issued
  yet) and always for a configured URL (a reverse proxy may present its own certificate). Failures are
  `CYD_BAD_REQUEST` with `details.reason` `device_url` or `tls_pin` (with `url`) and `details.hint`
  `cyd_creator.ota.public_url`, which `cydError` passes to the flash dialog; never `CYD_INTERNAL`. A renewed leaf
  certificate (Let's Encrypt about every 60 days) breaks the pin, and pinned boards need a USB re-flash (v1
  limitation).
- For a plain HTTP endpoint, minting requires the admin request's `confirmed_http_url` to match the
  resolved URL exactly. Otherwise return `CYD_BAD_REQUEST` with reason `http_confirmation` before creating
  a device. HTTPS still requires the pin. Verify `TestCYDCreatorDeviceDesktopRoutes`.
- `GET capabilities` replaces `ota.public_url` with the resolved URL and sets `ota.insecure` for `http://`
  (`cydCreatorOTACapability`) only while OTA is on and the URL passes the device rule. Capabilities never read a
  certificate or dial out; only minting resolves the pin.
- Verify `go test ./internal/server -run '^(TestCYD|TestInitCYDCreator|TestValidateCYDCreatorSave|TestDemuxDocker|TestBuildTar|TestExtractArtifacts|TestCreateTokenValidatesScopes|TestAuthBypass|TestGzip)'`;
  the live adapter checks are opt-in (`internal/cydcreator/AGENTS.md`, Verification).

### Video Studio Contract
- Video Studio storage is rooted at `Documents/Video Studio/<project-id>` in the Virtual Desktop workspace; project JSON uses strong `ETag`/`If-Match` writes, and client asset metadata is always reconstructed from the private import manifest. Media uploads stream through the rooted Desktop service and never accept arbitrary host paths.
- `/api/desktop/video-studio/` routes require Desktop read/write scopes plus both Video Studio and Desktop policy gates. Job IDs remain fetchable without project context. One per-server queue serializes FFmpeg probe, preview and render work; generation is optional, admin-only, budget-checked, and never retried automatically after an uncertain provider outcome.
- Render submission requires the saved project ETag and snapshots that immutable revision before queueing. Final MP4 publication is create-only and guarded by both Desktop and Video Studio revocation gates. Config root changes cancel active jobs; graceful shutdown drains/cancels the worker before closing Desktop storage.
- Per-project operations use bounded lock striping: a project ID always maps to the same exclusion lock, while misses and deleted projects do not retain per-ID locks. Stripe collisions may serialize otherwise independent projects.
- Generation checks project quota before contacting the provider and again before importing its result. Stable job errors distinguish `project_size_limit`, `asset_size_limit`, and local `generation_import_failed` from `generation_failed`; quota errors are shared by preview, render, and generation workers. A render that reaches its output cap (`videostudio.ErrOutputLimit`) reports `project_size_limit` when the remaining project quota was the smaller cap, otherwise `export_size_limit`.
- `external_status_unknown` is persisted when the first provider connection is ready (`httptrace` `GotConn`), before any request byte is written; failures before that (daily limit, local setup, DNS, refused connection) are plain `generation_failed`. A confirmed rejection or an Agnes terminal failure clears uncertainty and reports `generation_provider_failed`; expose only a numeric HTTP status when available. Agnes status and admission offer 4–12 seconds and the effective video model. The provider's file in `data/generated_videos` is kept on purpose: it is the Desktop "Videos" library entry in the media registry and the only copy of a paid result when the import fails.
- Once a job's publication gate committed its output, `cancelJob`, config changes and shutdown no longer flip it to cancelled; the worker records the outcome (project delete still cancels). Shutdown closes the manager first (`shutdownDesktopStorage`) and `getDesktopService` never reopens Desktop storage afterwards.
- HTTP codes: cancel of an ended or committed job is 409 `job_finished` with the `job`; enqueue/upload/delete refused by a configuration change is 409 `configuration_changed`; uploads answer 413 only for `asset_size_limit`/`project_size_limit`, 400 `media_upload_failed` for a broken client stream, 500 `media_store_failed` otherwise; a project delete runs before cancelling its jobs and fails with 500 `project_delete_failed` (404 only when missing). `GET /projects` reads the 200 most recently changed projects and adds `"truncated": true` beyond that.
- Generation image inputs are private project image assets normalized locally to bounded PNG bytes. Only the configured provider's supported image mode is exposed; external image URLs are never fetched automatically. Render staging skips muted, hidden, and zero-volume audio clips but retains visual inputs regardless of clip volume. Verify `TestVideoStudio*` and the browser export flow.
- Media removal is recorded before any file is deleted and finishes on a retry, at worker start or in the background sweep a media listing queues; that sweep and the poster backfill of older media run in one upkeep goroutine with a bounded queue beside the job queue (the backfill runs FFmpeg only while no job is queued or running) (`video_studio_media_upkeep.go`). The rules live in `internal/videostudio/AGENTS.md` (Media and projects).
- Voiceover (`video_studio_voiceover.go`, `video_studio_handlers.go`; rules in `internal/videostudio/AGENTS.md`, Voiceover speech assembly): job kind `voiceover` on `POST …/jobs` needs desktop write scope, plus admin for a cloud provider (`videoStudioVoiceoverIsCloud`, the `storymakerCloudVoiceIDs` list, as for generate; a write token gets 403 `desktop_scope_required`); `GET /api/desktop/video-studio/voices` needs read scope and lists voices only for phonon (installed), piper, supertonic and openai (`selectable`; other providers, xAI included, use the configured voice). Admission runs the cheap text checks before any voice-list lookup for non-scene requests, so an invalid request never asks piper or supertonic; concurrent piper/supertonic list lookups of one cache key are coalesced (`videoStudioVoiceFlight`, singleflight). Admission checks the text (1–5000 runes, `invalid_text`), at most 200 pieces (`voiceover_too_long`), the voice (`voice_unknown`, also for an explicit unknown voice), the asset limit (`asset_count_limit`) and, with `scene_id`, the plan (`plan_not_found`, `plan_invalid`, `scene_not_found`, `plan_agent_running`, `plan_narration_changed` when a sent text differs from the stored one; an empty text takes the stored one, an empty voice takes `plan.audio.voice` only while the current list allows it, else the configured voice). `BudgetTracker.IsBlocked("tts")` blocks cloud/tracked TTS when budget policy disallows it (`budget_blocked`). Readiness is `voiceover_unavailable` (also when the provider changed after admission). Each piece is one `tools.TTSSynthesizeInMemoryContext` call on `videoStudioPlanTTSRoute` with `NoProviderFallback` (`videoStudioVoiceoverTTSConfig`; the voice applies to phonon, piper, supertonic and openai only); `Server.videoStudioSynthOverride` replaces the call in tests. Pieces must sniff as WAV or MP3 (at most 64 MiB each, 1 GiB staged), pauses are 150/350/800 ms (split, sentence, paragraph), and the result is imported by `importDerivedMedia` as `videoStudioVoiceoverAssetName`. The job result is `{asset, provider, voice, measured_seconds, scene_id?, scene_updated?}`; failures are `voiceover_provider_failed`, `voiceover_unavailable`, `voiceover_failed` or `asset_size_limit`. `storeVoiceoverNarration` writes the scene under the project lock, only while no plan agent runs and the stored narration text still equals the voiced text (else `scene_updated:false`, the asset stays in the library). The plan merge and agent adopt keep narration audio only for unchanged text. `voiceover` is in the upkeep and version-restore active-kind lists (restore answers `version_restore_dirty`). Status key `voiceover` = `{available, provider}`. Tests: `go test ./internal/server -run '(?i)(VideoStudioVoice|VideoStudioPlanMerge)' -count=1`.
- Worker & API hardening and export extensions (`video_studio_service.go`, `video_studio_worker.go`, `video_studio_handlers.go`, `video_studio_encoder.go`, `video_studio_plan_agent.go`): network-bound jobs (`generate`, `voiceover`) run concurrently in `netQueue` instead of blocking local FFmpeg work in `queue`. Job `frame_export` renders one composited timeline frame via `videostudio.RenderFrame` as an artifact PNG (`frame_export_failed` on failure). Render jobs accept `quality` (`draft`, `standard`, `high`, `master`), `audio_bitrate` (`128k`–`320k`), `normalize_audio` (`loudnorm`), and `audio_only` (producing `.m4a` and failing with `no_audio` on silent projects). Served media headers enforce passive MIME types (`videoStudioSafeMediaContentType`), `safeVideoStudioFilename`, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox`; preview files open via `os.OpenRoot`; JSON decode limits return `413` `request_too_large`; encoder probing coalesces via `singleflight`; and `videoStudioPlanAgents` tracks active goroutines with `CancelProject`/`Shutdown` `WaitGroup` draining. Verify `go test ./internal/server -run 'VideoStudio' -count=1`.

### WhatsApp Runtime Contract
- `whatsapp_runtime.go` owns one `whatsapp.Bot` and at most one `whatsapp.LinkSession` behind `whatsAppLifecycleMu`. Both pointers are atomic, so reads never take the lock.
  - `replaceConfigSnapshot` calls `CancelIfConfigChanged` on the live Bot. `configureWhatsAppBot` drains it outside the config lock and starts the replacement. Startup, the Config save hot reload (`whatsAppChanged`: WhatsApp section, egg mode or data dir) and `afterWhatsAppLink` call it. `Logout` restarts it with `force`; a failed link start restarts it too (`force` off, since the Bot was already stopped).
  - No Bot starts while a link session is active. Egg mode, a disabled section or a missing owner (`whatsapp.ConfigState`) never run one.
  - `stopWhatsApp` in `closeRuntimeResources` cancels the session, drains the Bot and sets `whatsAppClosed`; nothing restarts afterwards.
  - `configureWhatsAppBot` also publishes `whatsAppOwnerSender` (`whatsapp_tool.go`) to `tools.SetWhatsAppOwnerSender` on each call until shutdown, then starts the generation. The published value is the same each time, so the repeat is harmless. The sender reads `whatsAppBot` on every call, so a later generation needs no republication: `Ready` is the running Bot's `OwnerSendReady`, and a missing Bot makes `SendOwnerMessage` return `whatsapp.ErrNotConnected`.
  - `stopWhatsApp` withdraws that sender with `tools.WithdrawWhatsAppOwnerSender` after the Bot is drained, and only while the published sender is still the server's own.
  - `flowToolConfigSection("send_whatsapp")` is `whatsapp`, so the flows editor's set-up link opens the WhatsApp section (`flows_catalog_env.go`).
  - `configureWhatsAppBotLocked` passes `whatsAppAgentDeps()` to `whatsapp.Start`. It carries the collaborators that `configureTelegramBot` passes (memory, vault, registry, cron, history, inventory, missions, remote hub, guardian, webhooks and `RoutingDecisions`), without the knowledge graph, which Telegram passes but runs the agent without. `BudgetTracker` and `Snapshot` (config and LLM client) are read per message, so a config reload reaches a running generation. The function reads fields under `CfgMu.RLock` and takes no lock itself.
  - Owner-API seam (`whatsapp_tool.go`): `whatsAppOwnerAPI` is the part of the running Bot that the camera photo (`person_detect_alerts.go`) and the newspaper (`newspaper_delivery.go`) send through. `serverWhatsAppOwner(s)` returns the running Bot or nil, never a typed nil, and tests replace it. `whatsAppOwnerReady(cfg)` means enabled, not read-only and a running linked generation; the owner API checks read-only again on the live configuration, so a toggle in between still wins. The agent's `send_whatsapp` tool and the notification channel reach the same Bot through `whatsAppOwnerSender`.
  - The camera's WhatsApp channel uses that readiness the way Discord uses its own. `deliverPersonAlert` answers `skipped: channel unavailable` and sends nothing while it is false (read-only, disabled or unlinked). A photo that the owner API refuses as read-only or not connected is skipped too, with no text fallback. Otherwise the photo goes with the caption (title, newline, detail). When `TextSent` says the caption reached an owner, the text fallback is skipped ("never twice"): a failure for a later owner is logged and the event reads `sent`, so that owner misses the alert rather than getting it twice. In `all`, a WhatsApp photo that is not ready or fails is only logged.
- Link sessions:
  - `Link` validates the request before anything is unlinked or stopped. A running session needs `force`: it is cancelled and awaited, then replaced. A linked device needs `force` too and is unlinked first, remotely when connected.
  - Each session has a generation (`whatsAppLinkGen`). `onWhatsAppLinkFinished` only hands off to a goroutine, so it never waits for the lifecycle lock; `afterWhatsAppLink` ignores finishes from replaced generations.
  - A remote unlink is bounded to 10 s (`whatsAppRemoteLogoutTimeout`). When it fails, local keys are removed; if that removal fails under the 10 s deadline, it is retried with the request context.
  - `LinkSnapshot` never takes the lifecycle lock. It reads the atomic session pointer and the session's own snapshot.
- `/api/whatsapp/status|link|logout|test` (`whatsapp_handlers.go`):
  - Admin only through `requireAdmin`. Every response is `Cache-Control: no-store`.
  - Errors carry fixed codes only (for example `not_configured`, `already_linked`, `link_in_progress`, `not_connected`, `recipient_not_on_whatsapp`, `invalid_phone`, `invalid_method`, `rate_limited`, `csrf_check_failed`, `whatsapp_failed`), never `err.Error()`, because runtime errors can carry JIDs. Server logs use `maskedWhatsAppError`, and only for status 500 and above.
  - `recipient_not_on_whatsapp` (409) means the owner number has no WhatsApp account. Its wrapped error embeds the raw owner JID, which reaches neither the response nor a log line below 500. The sender's own warning carries the error only through `maskDigits`.
  - POSTs require a same-origin `Origin` header (`checkCSRFOriginWithPolicy(r, true)`). Bearer clients skip that check.
  - `POST /api/whatsapp/link` takes one JSON object of at most 4 KiB with known fields only (`invalid_request`, `request_too_large`) and answers 202 with the snapshot.
  - `GET /api/whatsapp/link` returns the snapshot, or `idle`. Its QR PNG and pairing code work as link credentials for up to three minutes, so the response stays admin-only and `no-store`.
  - `POST /api/whatsapp/test` is owner-only and allows one attempt per minute. The minute starts before the send, so a failed send counts too.
- `integration:whatsapp` (`self_test_probes.go` → `handleWhatsAppSelfTestStatus`) reads `integrationstatus` only. It never connects, links or sends, so a self-test cannot message the owner. `healthy` answers 200. `disabled`, `not_configured` and `not_linked` answer 503 `whatsapp not configured`, which `selfTestDiagnosis` reads as setup; any other state answers 503 `whatsapp not connected`. `selfTestIntegrations` finds the entry by reflection over `WhatsApp.Enabled`, so `self_test_handlers.go` needs no edit.
- The dashboard integration flag (`dashboard_integrations.go`) is `whatsapp: cfg.WhatsApp.Enabled`, like `telegram`. It reports configuration, not health.
- With `auth.enabled: false`, `requireAdmin` passes every request. POSTs then rely on the Origin check. All four routes therefore go through `whatsAppGuard` (`requireAdmin` plus `requireRebindingSafeHostWithoutLogin`), so a DNS-rebinding page can neither read the link snapshot nor post mutations. Verify `TestWhatsAppRoutesRefuseUntrustedHostsWithoutLogin`. Backup walks skip the WhatsApp store directory (`whatsAppStoreSkipper`).
- `handleUpdateConfig` rejects invalid `whatsapp` sections with `config.ValidateWhatsAppConfig` before saving. Backups never include `data/whatsapp` (`backup_handlers.go`).
- Security hints (`CheckSecurity`, `security_check.go`): `whatsapp_self_chat_personal_account` (`whatsapp.mode: self_chat`) and `whatsapp_dedicated_no_owner` (dedicated mode with no `owner_numbers` entry that `config.NormalizeE164` accepts) are warnings. They read the configuration only, never the device store. Both are suppressed in egg mode and when WhatsApp is disabled, carry no phone number and are not auto-fixable. Their titles and descriptions are translated in `ui/lang/config/security` (`security.hint.whatsapp_*`). Verify `TestCheckSecurityWarnsAboutWhatsAppSelfChatOnAPersonalAccount` and `TestCheckSecurityWarnsWhenDedicatedWhatsAppHasNoOwner`.
- Verify `./internal/server/ -run 'WhatsApp'`; the set covers `TestWhatsAppRuntime*`, `TestServerWhatsAppController*`, `TestHandleUpdateConfigWhatsApp*`, `TestWhatsAppHandlers*` and `TestWhatsAppRoutesRequireAdmin`. Stage 2 adds `TestWhatsAppAgentDepsCarryServerCollaborators`, `TestDashboardIntegrationFlagsIncludeWhatsApp` and `TestSelfTestWhatsAppProbeReadsStatusOnly`. Stage 3 adds `TestWhatsAppOwnerSenderFollowsTheRunningBot` and `TestWhatsAppRuntimePublishesTheOwnerSender`. Stage 3b adds `TestWhatsAppOwnerReadyNeedsEnabledWritableAndRunning` and the camera sink's `TestPersonAlertWhatsApp*` (`person_detect_alerts_test.go`).

### Rocket.Chat Runtime Contract
- One server-owned consumer processes history chronologically with bounded pagination, including messages sharing a timestamp. Accept ISO timestamps and the legacy date object.
- Every turn uses a current immutable config/client snapshot. Publishing changed Rocket.Chat credentials, channel, allowlist or enablement cancels the old generation immediately; drain outside config locks before starting its replacement. Egg mode and shutdown forbid restart.
- HTTP requests and agent turns inherit the runtime context. Shutdown waits for message processing before closing databases. Integration credentials never follow a foreign redirect.
- Verify `TestRocketChat` in `internal/rocketchat` and `internal/server`.

### Mission and Home Assistant Lifetimes
- The mission editors confirm operator commands explicitly on save. The shared create/update handlers require a signed-in owner browser and a same-origin request, ignore client-provided signatures and bind the stored signature to the local mission ID, command and schedule. Accept a single command without prepared context or linked cheat sheets. Only a cron run or a manual run queued by the signed-in owner can use the exact approved command. Return a localized failure when the approval is absent or stale. Verify `TestMissionOperatorApprovalRequiresOwnerAndBindsRun`.
- Failed synchronous mission loops append bounded structured diagnostics: fixed failure code, stage, elapsed time and explicitly configured model/context settings. Never include raw provider errors or infer effective routed budgets from configured values. Incomplete completions remain unapplied; `retry_safe:false` does not erase earlier side effects. Preserve localized user text and cancellation/restart distinctions. Verify `TestMissionAgentFailureDetailKeepsSafeCause` and mission cancellation regressions.
- Mission manager StartContext inherits the server lifetime; repeated Start is idempotent. Stop is terminal, refuses further work, and waits for the queue, invocation callbacks, timeout guards and completion work. Invocation callbacks must use the manager Context and must not detach their work.
- Mission HTTP handlers remain independent of a caller disconnect, but inherit server shutdown. Their registry cancels and drains every generation before database closure, including replaced runs. History completion finishes within the tracked invocation.
- Mission owner cancellation (including shutdown) records an interrupted run without creating, incrementing or resolving its operational issue. Explicit user cancellation retains its separate output; real deadlines and execution failures still record errors. Verify `TestMissionFailureCancellationPreservesOperationalIssues`.
- Mission completion rejects explicit blocked/failed status declarations even after tool activity; a saved failure report is not evidence that the requested work completed. Preserve completed reports and quoted historical failures. Verify mission completion assessment tests.
- Home Assistant polling owns one cancellable generation. Publish changed credentials/URL/enablement before draining outside config locks and starting a replacement. Shutdown drains polling before closing mission databases. Entity IDs use the shared path encoder and credentials cannot follow a foreign-origin redirect.
- Verify mission lifecycle and Home Assistant regression tests in tools and server; run Linux CGO race tests for concurrent cancellation.

### Uptime Kuma and EvoMap
- Store connection routes use Desktop admin, revision checks, Store operation
  exclusion and the existing YAML/Vault transaction. Legacy AdGuard/Kuma secrets
  retain their keys; manual connections require explicit replacement. Process-local
  bindings cancel on lifecycle/config changes and shutdown; reconnect requires a
  read-only probe. Every managed request checks current grants and operation state.
  See `documentation/store-agent-connections.md`; verify `TestStoreIntegration*`.
- Uptime Kuma uses one server-owned cancellable generation, one notification consumer, at most sixteen pending prompts and a five-minute per-turn deadline. Overflow is logged. Monitor fields are bounded external data; use a dedicated session. Config publication cancels stale generations, and shutdown drains them before database closure.
- EvoMap registration is writable-only in the agent and API. The server callback owns network registration and serialized config/Vault publication under CfgSaveMu; never mutate captured config snapshots or save them from the agent. Persist only the node ID into current YAML, keep secrets in Vault, restore prior local state on save failure, and never retry uncertain registration automatically.
- Verify Uptime Kuma lifecycle, EvoMap registration/revocation and configuration preservation regressions.

### File indexer replacement
- `restartFileIndexer` replaces the indexer under `CfgSaveMu` while handlers run. Read it only through `s.fileIndexer()` into a local, once per use, and write it only through `setFileIndexer`; never re-read between the nil check and the call. Verify `TestRestartFileIndexerConcurrentWithReads` with `-race` (Linux CGO).

### Webhook publication
- Replay-protected ingress and receipts follow `../webhooks/AGENTS.md`.
  Admin updates preserve omitted `format.replay_protection`; validate the
  effective format with its resolved Vault secret before any publication.
- Mission webhook registrations use stable mission keys, replacing the old callback and removing it on disable, delete, manager replacement or shutdown. A-B-A trigger changes must not accumulate callbacks.
- Incoming webhook handlers obtain current immutable config and Guardian services together under the server config lock. Disabled integrations reject new deliveries; scan policy changes take effect without restart.
- JSON webhook prompts pass through `security.IsolateExternalData` after their last serialization/truncation;
  the prompt may contain escaped text, while callback `RawPayload` remains unchanged. Verify
  `TestPreparePayloadIsolatesJSONWithoutChangingRawPayload` and `TestPreparePayloadHardensJSONControlTokens`.
- Webhook config load errors fail closed and preserve the source. Validate a detached candidate, persist atomically, then publish; failed create/update/delete and signature migration must preserve the last valid in-memory state. Return detached read values.
- Only an HMAC-SHA256 signature authenticates an incoming webhook without its bearer token. A sha1 webhook must also present its token (the signature is still verified); loading one logs a deprecation warning once per webhook ID. Verify `TestHandlerSHA1Signature*` and `TestHandlerSHA256SignedOnly*` in `internal/webhooks`.
- `manage_webhooks` uses the single live `*webhooks.Manager` published on the server. The tool does not open a second manager. A nil manager means the receiver is not running. Tool delete removes vault key `webhook_<id>_signature_secret` before the file and restores that secret when the file delete fails.
- Agent `manage_outgoing_webhooks` updates merge only fields that were sent. An empty method, URL or body, and a missing `headers` value, keep the stored values. An explicit `headers` object replaces headers, and `{}` clears secret headers. `PUT /api/outgoing-webhooks` stays a full replace. Outgoing names are unique case-insensitively; the next save rejects an existing duplicate. `call_webhook` returns `status: error` with `http_status_code` for HTTP status 400 and above, and lists IDs when several hooks share the name.
- Loopback agent delivery sends exactly one POST inside the existing goroutine and delivery slot, including
  quarantine notices. Redirects are refused to keep the internal token and payload at the fixed loopback receiver;
  only 2xx responses count as successful delivery. A transport failure has an unknown execution outcome and is
  never replayed automatically; HTTP failures are not retried either. The incoming webhook still answers before
  that delivery. Verify `TestDeliverMessageDoesNotRetryUnknownOutcome` and `TestDeliverMessageDoesNotFollowRedirects`.
- Verify webhook transaction, callback roundtrip and live policy regression tests plus mission suites.

### Store LLM relay

- `store_llm_relay.go` serves an OpenAI-compatible, token-gated relay for DeepTutor and Open WebUI under `/api/store-llm/{app}/v1`: `GET /models` (one model, the alias `aurago`), `POST /chat/completions` (JSON and SSE) and `POST /embeddings`. Chat runs on `s.LLMClient` with the request model replaced by the current main model (`503 llm_not_configured` when empty) and answers under the alias; tools, `response_format`, sampling fields and `stream_options` pass through, `store` and `metadata` are dropped. Embeddings are forwarded only to an external, OpenAI-compatible AuraGo embedding provider resolved like the memory runtime (`storeRelayEmbeddingTargetFor`; `404 embeddings_unavailable` otherwise); the body never chooses the URL, the model is replaced, redirects stay on one origin.
- Authentication is `Authorization: Bearer <Store token>` through `bearerCredential`, verified for the fixed app ID of that handler by `VerifyRelayToken` on the Store service (one-method `storeRelayTokenVerifier`). Missing, malformed, wrong or revoked tokens, a Store service that cannot be resolved and query-string/cookie credentials all get the same constant `401 invalid_api_key`; there is no session, cookie or CSRF path. Auth runs before routing, method checks and body reads.
- `storeLLMRelayAuthPrefix` (`/api/store-llm/deeptutor/v1/`) is in `authBypassSubtrees`; `isAuthBypassed` additionally refuses paths with `..`, `//`, `%`, backslash or NUL below it, so nothing else gains the bypass. `/api/store-llm/deeptutor/v1` without the slash, sibling names and other apps stay session-protected. The bypass is not in `noPasswordSubtrees`: the lockdown stays closed.
- Host handling: with login disabled, `authMiddleware` keeps the DNS-rebinding guard (`rebindingSafeHost`) and only waves `Host: host.docker.internal[:port]` through for relay paths (`storeLLMRelayHostAllowed`). Other container names (for example a Compose service alias) need the host name the server itself reports (`os.Hostname`), an IP literal or a configured host.
- Hygiene: at most 8 concurrent relay calls process-wide (`429 rate_limit_exceeded`, `Retry-After`), 8 MiB request cap (`413 request_too_large`), 5 min (stream 10 min) call deadline bound to the request context, so a client disconnect cancels the upstream call and closes the stream. The first stream event is awaited before headers are committed so early failures keep a real HTTP status; later failures are an in-band `data: {"error":...}` frame followed by `[DONE]`. Error bodies are fixed OpenAI-style `{error:{message,type,param,code}}`; only a provider 400/422 message is passed on after URL stripping and `security.Scrub`/`RedactSensitiveInfo`. Prompts, tokens and keys are never logged; usage is booked under budget category `store_relay` (`IsBlocked` honoured) and logged as counts only.
- `store_llm_listener.go` owns a separate, relay-only listener for DeepTutor and
  Open WebUI. Port 8099 is configurable; bind only the actual local Docker bridge,
  Docker Desktop loopback, or AuraGo's selected shared container IP. Reject
  remote Engines, ambiguous/control networks and port conflicts. Peer addresses
  must belong to the bridge (loopback on Desktop). Never proxy/publish this port.
  Main HTTPS/login requirements remain intact; only the legacy DeepTutor prefix
  remains on the main mux. Each app's Vault token is scoped to its own prefix.
- Store lifecycle/configuration revocation cancels active relay contexts. Open
  WebUI needs a verified connection and current Desktop/network permissions.
  `store_open_webui.go` probes provider configuration read-only; only an explicit
  save may append/update the exact AuraGo provider. Preserve other providers,
  never disable persistent settings, never return keys, and never replay an
  uncertain configuration mutation. New installs receive initial environment
  defaults, not a database reset. Existing apps acquire their relay token on Update.
- Cost bounds: chat rejects `n` > 1 (`400`, "n must be 1"); embeddings share the chat `IsBlocked` gate (`429 budget_exceeded`, checked before the provider call) and book the provider's `usage` (`prompt_tokens`, else `total_tokens`) under `store_relay`. `max_tokens` is passed through unchanged.
- Verify `go test ./internal/server -run '(?i)(StoreLLMRelay|StoreRelayProvider|AuthBypass|Rebinding)'`.

- DeepTutor login changes are validated before YAML/Vault writes in general, setup and auth saves (`deeptutor_requires_login`, HTTP 409, all backend locales). Read both current and candidate data directories. Invalid startup fails before listeners; invalid reload keeps the last valid snapshot. Store admission shares `CfgSaveMu` through its pending record. No container is stopped automatically. Verify `TestDeepTutor*` and existing relay/token tests.

## Desktop invocation ownership

- Desktop Chat and Live Speech share canonical `virtual_desktop_apps` launch
  guidance (`open_app`, `open_in_app`) and workspace-relative file paths.
  Opening an existing document must not imply a write. Live Speech retains
  the Desktop admin, agent-control and readonly gates. Verify
  `TestRealtimeSpeechDesktopOpensAppsAndExistingDocuments` and
  `TestRealtimeSpeechDesktopReadonlyBlocksAppLaunch`.

- Desktop-owned shared integration routes use server-selected handlers and keep
  original integration gates. Never trust a header or client origin assertion as
  Desktop ownership. Readonly has stable HTTP 403 code desktop_readonly; it also
  revokes background owner contexts and rejects late local publication.
- Stop/pause/cancel routes require the normal authenticated scope but bypass
  readonly write admission. Body-selected actions (Detective) are decoded and
  classified once; finish/resume/new execution remain writes. Turning Detective
  from allowed to denied revokes in-flight desktop runs on that transition.
  A later save while research is already denied does not cancel other desktop runs.
- Detective `PUT /api/desktop/detective/cases/{id}/model` is an admin write and
  requires Desktop publication admission. Accept a configured general-chat
  provider with a default model or an explicit override. Saving never queues a
  run and returns a conflict while the case is queued or running. Verify
  `TestDetectiveCaseModelHTTP`.
- Game Maker policy publication and agent phases, Detective reports, queued
  local missions, mission preparation and Virtual Computer tasks retain this
  ownership across HTTP completion. Server cancellation drains before stores close.
- Run `TestDesktopSDKChannelUsesProductionLifecycleAndActions` with `AURAGO_RUN_BROWSER_SMOKE=1`.
  Set `CHROME_BIN` to the browser executable outside the standard Windows Chrome or Edge locations.
- Desktop HTTP/SDK file and archive contracts are in documentation/desktop-api.md.
  Keep archive writes create-only by default and return the actual path. Replacements need
  the observed version. An existing extraction target returns 409 `archive_destination_exists`.
  Verify `TestDesktopArchiveWritesRequireObservedReplacements`.
- Binary `/api/desktop/download` responses carry the strong ETag of the whole
  file, including on partial or conditional downloads. Use the same version
  function as conditional file writes. Ziro's Shared adapter owns that version
  alongside its snapshot, never a later HEAD observation. Verify read-only
  text preview ranges with `TestDesktopDownloadTextPreviewRanges`.
- `GET /api/desktop/thumbnail` (`desktop_thumbnail_handlers.go`) allows two decodes at once and reads inside that slot. Check the pixel limit from `image.DecodeConfig` before any decode, answer 304 before decoding, apply JPEG orientation with `decisions.OrientImage`, and keep decode and pixel-limit errors `no-store` without an ETag. Verify `TestDesktopThumbnail*`.
- `POST /api/desktop/office/pdf` renders the Writer's packed print pages (one self-contained HTML page, at most 50 MiB) through `tools.RenderHTMLPDF`. Without `path` it needs Desktop read and returns the PDF, also on a read-only desktop. With `path` (must end in `.pdf`) it needs Desktop write, refuses an existing file with 409 `pdf_exists` before rendering unless `overwrite=1`, and writes through `WriteFileBytesConditional`. No renderer is 503 `pdf_unavailable`, any other render failure 502 `pdf_failed`; the cause goes to the log, never to the client. Verify `TestDesktopWriterPDF*`.
- Server Desktop events go out only through `broadcastDesktopEvent`, which sends
  each one over the Desktop WebSocket hub and SSE with one `id` (assigned when
  empty). The shell handles an id once; never give two events the same id or
  broadcast to only one transport (`TestBroadcastDesktopEvent*`).
- A changed desktop setting replaces `s.DesktopHub` and the shutdown drops it, both under
  `DesktopMu`. Background work takes the hub from `currentDesktopHub` (or holds `DesktopMu`)
  and never reads the field itself. `TestBroadcastDesktopEventSurvivesAHubChange` checks it
  under the race detector.

## Storymaker audio

- `storymaker_service.go` runs two `render.Manager`s, `jobs` for renders and `narrate`. `jobByID`, `listJobs` and `cancelProject` route across both. `/events` sends every unfinished job of both plus the merged latest five, so newer narrate jobs cannot push a running export out of the list a reloaded app reads.
- `storymakerAudioRun` gets its runtime through the closure built in `newStorymakerRuntime`. It must not call `s.storymakerRuntime()`, which holds `s.storymakerMu` while the old manager waits for the running job. It starts with `beginDesktopRun`, so a config change that sets read-only cancels a provider call in flight, and every error it returns is a `*render.JobError`.
- Before every synthesis call the narrate loop re-reads `story.json` and the config, checks read-only, effective Phonon voice and free disk. Phonon is local and does not charge legacy cloud-character counters. `storymakerSynth` refuses any other provider before dispatch and keeps `NoProviderFallback` set.
- `/voices` exposes only Phonon without cloud discovery, independently of global TTS settings. New projects select a bundled voice even if development runtime resources are absent; explicit `silent:true` preserves the app's create-without-speech action; narration still checks verified runtime and installed voice files. Supported speech languages are de/en/es/fr/pt. Apply `storymaker.ApplyPhononVoices` before reads, saves, narration and agent work. Explicit agent language changes reset cast voices inherited from the old language while preserving other-language roles. Existing non-Phonon project/cast metadata is normalized without changing the project schema.
- The audio routes accept only the folder `narration` or `music` and `^([0-9a-f]{64})\.(wav|mp3)$`, and never serve `.env.json`, `.meta.json` or `.pending.json`.
- Test seams beside `storymakerRunOverride`: `storymakerAudioRunOverride`, `storymakerSynthOverride` and `storymakerVoicesOverride` (ready voice metadata for stubbed synthesis; production retains resource checks). `TestStorymakerPhononVoicesBrowser` checks the real voice panel, gender/language persistence and synthesis routing. Run the tour with a stub synth through `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '^TestStorymakerAppRealServerBrowser$' -count=1 -timeout 15m`.

## Verification

- `TestLLMRouterIngressPrivacy` isolates the process-wide quota in a child
  with a filtered environment. Only this child runs without the Game Maker
  asset fixture. Keep both channel assertions and the 30-second deadline.
- Generic camera saves reload the manager asynchronously. Wait for the new
  stream in `Go2RTC.Config()` before checking its sources or releasing the
  temporary Vault (`TestGo2RTCTuyaCameraCreationAndAccountSwitch`).
- `preview_gateway.go` dispatches configured guest hosts outside the main-site
  auth/CSP router, after trusted-proxy normalization. One-use launch grants and
  host-only partitioned cookies retain resource and parent-session ownership;
  expired/revoked sessions close both sides of upgraded connections. Never send
  the boringd management bearer through its unauthenticated guest web route.
  Preserve guest Cookie, Authorization and CSRF headers while removing AuraGo
  credentials. `server.preview_domain` prepares hosts; `preview_enabled` stays
  off until the acceptance procedure in `documentation/preview-isolation.md`.
  No shared-origin fallback after activation. Verify `TestPreviewGateway*`.
- Every `/files/desktop/` request carries the checked `desktopFileReader`, which judges
  each file, inlined sibling scripts included, by where it really lies. `checkDesktopFile`
  also checks the literal request path when normalization changed it, because the file
  server opens the literal one. Verify `TestDesktopSignedAppServesOnlyCheckedFiles`, which
  covers other spellings and links; its symlink cases need Linux.
  A prior path/integrity check does not authorize a later unrooted read. Preserve
  contained links and verify `TestDesktopHTMLServingContainsSymlinks` under Linux.

- Desktop authority is enforced by `desktop_operation.go` in addition to token
  scopes and integration policy. Readonly blocks writes and execution even for
  administrators; reads and explicit stop actions remain available. Config
  publication revokes admitted request/background runs. Bounded local results
  use `publishDesktopResult` or the inherited file publication gate; never hold
  that gate during provider/network work. Keep the shared Desktop service alive
  when only readonly changes, so readers, stores and encrypted drafts survive.
- `POST /api/desktop/chess/commentary` (`desktop_chess_commentary*.go`) is a
  same-origin Desktop read exception (POST but `desktopRead`, like
  `/api/desktop/embed-token`). It validates a strict JSON body, picks a
  server-owned sarcastic line for de/en/es/fr/pt (other languages fall back to
  English), synthesizes with default Phonon via
  `tools.TTSSynthesizeInMemoryContext`, and returns text plus optional base64
  audio. Audio failures degrade to text-only; one in-flight synth slot, a small
  response cache and `Cache-Control: no-store` apply. Never expose free-form
  agent-written speech. Verify `TestDesktopChessCommentary*`.
- Shared integrations used by Desktop enter through the administrator-only
  `/api/desktop/integrations/` allowlist, retaining the original handler's
  permissions. Client Origin/header claims never select Desktop policy.
- HTTP bootstrap and WebSocket welcome/events share the same scope projection.
  Scoped non-admin clients receive no administrative settings, provider choices
  or management events. Keep WebSocket writes serialized and recheck token
  revocation; policy events update open browsers without remounting editors.
- Verify `TestDesktopReadonly*`, `TestDesktopRevocation*`,
  `TestDesktopIntegrationRoutes*` and `TestDesktopHTTPAndWebSocket*`.

- Run `go test ./internal/server` and the named cross-component checks in the contracts above when those paths change.

- Insights and native graph: `documentation/learnings.md` and
  `internal/codegraph/AGENTS.md`. Resolve project identities and roots from live
  registrations. Central knowledge routes require admin; Desktop routes also
  require Desktop scopes/policy. Job indexes are capabilities for the current
  working copy only. Release registrations and advisory write targets on every
  completion/cancellation path and drain the graph service on shutdown.

## WebAuthn owner login

- `auth_webauthn*.go` owns UV-required WebAuthn registration/login, the reserved
  version-1 Vault registry and server-local two-minute ceremonies. Reuse the
  pinned library for verification; never implement signature/COSE/CBOR checks.
- `passkey` completes login with WebAuthn and retains the existing password/TOTP
  fallback. `second_factor` requires password plus WebAuthn, or password plus
  enrolled TOTP; no password-only fallback, including `/auth/login`, TUI and
  resource recovery. Unknown modes fail closed. Feature defaults off.
- Public exemptions are exact: `/auth/login`, `/auth/logout`, the tiny
  `/auth/webauthn/client.js`, and POST `/auth/webauthn/login/begin`/`finish`.
  Never exempt the `/auth/` prefix. The WebAuthn routes stay outside the
  missing-password allowlist. Methods, bounded JSON, same-origin Origin,
  configured RP/origins, shared verification budgets and cookie binding are
  enforced by the handlers. Public status never exposes credential metadata.
- Enrollment/policy/rename/removal require an owner browser session and current
  password plus active TOTP step-up. Bearer-only requests fail. Registration
  binds that owner's signed session nonce across activity renewal; a different
  login, logout or auth-policy change must still invalidate it. Protect the last second-factor method.
  Generic config/setup patches must not change policy or overwrite active
  factors; check under `CfgSaveMu` before generic write publication.
- Lock order is `CfgSaveMu` before ceremony mutex. Bind transactions to browser,
  operation, origin, auth fingerprint, config/Vault identity and registry hash.
  Consume atomically, re-read current registry, reject UV/counter anomalies,
  and persist before setting a session cookie. Registry writes invalidate
  concurrent pending work. Never log challenge/assertion/raw credential IDs.
  Administrative credential URLs use opaque digests.
  Every successful begin refreshes the same ten-minute browser-binding cookie;
  a fresh two-minute transaction cannot outlive it or rotate another transaction's binding.
- Read the registry fresh from Vault; preserve full library credential records,
  stable owner handle and RP across backups. Corrupt/unknown records never
  become empty accounts. Explicit RP reset requires disabled WebAuthn and
  step-up. Removal revokes future key use, not existing sessions.
- Recovery embeds only the shared client and generated 16-locale subset. Keep
  `scripts/build-webauthn-locales.mjs --check`, `scripts/webauthn-client.test.mjs`,
  `TestWebAuthn*`, auth bypass/lockdown/step-up and asset-recovery tests passing.
  `documentation/webauthn.md` owns operator guidance and device acceptance limits.

### Fritz Deluxe

- `GET` with `summary=1` is limited to Internet, WLAN, network and mailbox cards. Coalesce concurrent reads per session, revision and section. Keep overview caches separate from full details, bypass on manual refresh and discard replies after a revision or client change. Release the session lock during these router reads and drain readers before closing the client.
- `desktop_fritz_deluxe*.go` owns browser-admin `/api/desktop/fritz-deluxe/` and its shutdown-bound worker. Preserve same-origin mutations, Desktop read-only checks, revision fencing and independent router authentication. Reject bearer access. With AuraGo authentication off require an isolated temporary login against the configured router and never reuse the administrator profile.
- Only the Vault key `fritzbox_deluxe_profile` holds saved credentials, tuning data, transcript text and processing state. Keep it out of tool exports. Baseline each mailbox separately. Persist an uncertain outcome before provider submission, respect Desktop cancellation and budget, and never retry an uncertain submission automatically.
- Cable sessions accept known channel IDs only. Validate SAT>IP fields on import and playback. Keep the router's tuning order and literal PID commas, repairing previously sorted FRITZ!Box queries without changing station IDs. Resolve only the configured router to IPv4 for FFmpeg. Return the actual conversion mode with the lease, keep private HLS files viewer-bound and allow stop during read-only mode. Release on disconnect, inactivity and shutdown. Run `go test ./internal/server -run 'FritzDeluxe|DesktopReadonly|TeeVee'`.
- Publish a cable lease only after FFmpeg publishes its first playlist. Wait outside the session lock, cancel abandoned starts and return `unavailable` on early exit (502) or a 15-second timeout (504). Verify `TestFritzDeluxeTVStartup`.
- Use a single RTSP connection. Probe a bounded prefix of the stream copy consumed by HLS because even audio order can change on retune. Prefer ordinary audio by role, then German and the broadcaster default. Map an optional audio ordinal in both video modes. Preserve first-track playback when probing fails. Verify `TestFritzDeluxeMainAudio` and `TestFritzDeluxeCableAudioHLS`.

## Child DOX Index

None.

### Tuya camera contract
- `go2rtc.tuya_accounts` contains metadata only. The account credential JSON and generated role URLs are Vault-only. `prepareTuyaChanges` is shared by app/account mutations and generic config saves under `CfgSaveMu`; generic PUT stages accounts and roles until validation passes, while direct app mutations retain rollback snapshots. Full account lists replace atomically; deletion of referenced accounts is a conflict. Masked/blank fields preserve credentials; changing method requires a complete replacement.
- Tuya management/discovery/probes require the full admin/auth/origin chain. Both `api/tuya` and `api/aurago/*` stay blocked even through the optional upstream Web UI. Discovery returns opaque identity/account/revision-bound selections, never device IDs or URLs. Reserve until publication; 202 consumes the reservation because desired state is already saved.
- Setup tokens: 5 minutes, 32 sessions, 128 candidates. Search: 20 seconds, 32 households, 1 MiB responses. Account mutations invalidate old selections by server-owned random revisions. Deleted/recreated IDs never recover an old selection.
- Account renaming must not alter source/revision identity. Credential changes retire only bound cameras; account metadata never joins container fingerprints. Stopped sidecars remain stopped on save.
- Vault transactions apply only the final operation for each role/account key. Compare against the current stored value while retaining the original snapshot for rollback across all apply calls; regenerating an unchanged Tuya SD role must not leave an earlier clear in effect. The shared preparation also owns manual role writes and strips their patch inputs before legacy secret extraction. Verify `TestGo2RTCSourceVaultTransactionFinalChangesAndRollback` and `TestGo2RTCTuyaConfigClearSubKeepsManagedRole`.
- Verify `TestGo2RTCTuya*`, the full-route auth tests and camera/source revision regressions. See `documentation/go2rtc-tuya.md`.

### Homepage ledger execution and observation

- Background local reconciliation uses the tools-owned hash-only file inventory. Content retention and credential checks belong to revision creation, not unchanged-file observation; see `../tools/AGENTS.md`.

- Server/configuration Caddy lifecycle uses managed wrappers with a system reason. Draft/unverified attempts may have intent/outcome events; successful deployment records remain verification gated.
- Start reconciliation independently of startup enablement; each pass reads current config under CfgMu. Recover unfinished intents once before new work.
- Skip archived and remote-only sites in the local reconciliation pass. Missing
  directories and legacy file locations remain in inventory with `local_changed`
  and a deduplicated reconciliation event; never snapshot them as file deletions.
  Verify `TestHomepageLedgerReconcilerRetainsUnavailableAndRemoteOnlySites`.
- Site detail includes provenance, pinned local locations and events. The sites/{id}/events endpoint provides bounded incremental reads without changing existing envelopes.
- Targets retain account/environment identity and active/inactive/unknown state. Closing temporary publication ends its target; development and Caddy lifecycles remain separate.

### Mail receipt administration

- `/api/mail-notifications/receipts` and its `/{id}/resolve` route require administrator authority and central bearer-path classification. Browser mutations require the existing strict same-origin CSRF check. GET returns only metadata, a maximum of 50 entries, channel occupancy/filter and an opaque cursor, with `no-store`. POST accepts only revision and sent/not_sent; active or stale revisions conflict. Never return database errors, messages, recipients or provider failures. Resolution never sends; clients reconcile lost responses by reading. Verify `TestMailReceiptsAdminAPI`; storage owns atomic state in `../tools`.

### Invasion deployment failure

- Preserve the old shared key only when the connector proves configuration was not delivered. Mark rolled_back only after a connector confirms a fresh secure predecessor was restored. After possible transfer or a failed post-deploy health check, retain the current key and failed status with operator inspection/re-hatch guidance; never automatically roll back an old binary. Verify connector delivery/recovery fixtures and Invasion shared-key tests.

## Native workspace diagnostics

- `GET /api/virtual-computers/workspaces/{id}/desktop/status` requires the existing authenticated Desktop/admin workspace permission and reports health without changing applications. Config save publishes live grants, then waits for the shared browser/native cancellation barrier before acknowledging disablement. Guest compatibility and verified asset markers gate enablement; domain contract: `internal/virtualcomputers/AGENTS.md`.
- `GET /api/virtual-computers/setup/status`, Config agent-control activation and direct workspace operations distinguish config validation, a missing local verified-install marker, an unavailable or incomplete capability probe and confirmed incompatibility. Missing enablement switches or Boringd URL use the existing HTTP 400 config-validation response; a missing verified-install marker reports `control_plane_repair_required`; transient or incomplete capability returns a blocked service status without a repair recommendation; only a concrete protocol or asset-fingerprint mismatch reports an upgrade requirement. Startup auto-setup may still run when the local verified-install marker is absent; a transient remote probe alone does not schedule it. Verify `TestVirtualComputersSetupStatusReportsRepairRequired`, `TestVirtualComputersAgentControlGateRequiresVerifiedAssets`, `TestVirtualComputersAgentControlGateConfigErrorsStayValidationFailures`, `TestSetupVerifyWorkspaceAgentSeparatesUnverifiedFromIncompatible` and `TestVirtualWorkspaceErrorMapping`.
