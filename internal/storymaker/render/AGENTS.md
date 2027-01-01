# Storymaker Render Contract

This package turns a validated Storymaker story into an MP4: the job manager, the per-job loopback listener the headless browser talks to,
frame ingest, browser provisioning, the egress guard and the FFmpeg frame-input pipeline. The HTTP handlers live in `internal/server`
(`storymaker_*.go`); nothing here imports it. The design is `docs/superpowers/specs/2026-11-01-storymaker-design.md` (Rendering and export).

- Check ambience `end_ms` against its own scene and reject windows on one-shots. Mix the single PCM take modulo its frame count through the window, fading only its outer edges (up to 60 ms). `TestMotionLibraryExportBrowser` checks a repeat and the following silent scene in the exported SFX stem.
- **Jobs** (`jobs.go`): one render runs at a time from a queue of at most 16 (`ErrBusy`, HTTP 429 `busy`). `jobs.json` holds the public job
  fields plus the SHA-256 of the render prefix (`HashPrefix`); the prefix itself is never stored or logged. A job that was queued or running at
  start-up becomes `interrupted`; `<DataDir>/storymaker/staging/` is emptied at start. Progress is throttled (150 ms notification, 3 s
  persistence); state changes are announced and persisted at once. The request snapshot (`Plan`, built by `Runner.Prepare` at enqueue time) travels
  as the in-memory payload, so edits while a job waits change nothing.
- `SnapshotForma` pins verified project GLBs used by props and show beats
  during preparation, including compile checks. `addFormaAssets` extends
  only the job's private catalog and includes the models in the asset budget.
  Missing or modified geometry fails preparation. Verify `TestFormaSnapshotPinsOnlyReferencedGeometry`.
- **Listener** (`listener.go`): binds `127.0.0.1:0`, plain HTTP, own timeouts, no logging of paths, a Host check, and answers 404 for everything
  outside `/<prefix>/`. The prefix is 128 bits from `crypto/rand`. Every response below the base carries `Access-Control-Allow-Origin: *`
  (the render page has an opaque origin and sends `Origin: null`); the render page is the only response with the CSP (`RenderCSP`). It serves only
  the snapshot: the story, `catalog.json` and the files it names, its fonts, the code bundles, two player bundles and pinned local vendor bundle, copied when the job
  starts. A code scene can read the prefix from its worker (the blob text names the base): the prefix is a capability for this one job, not a
  secret against scene code. The prefix is the credential for reads only; a scene cannot obtain the token that `/report`, `/frame` and `/error` need.
- **Raster assets** (`render.go`, `raster_workers.go`): retain the checked startup manifest and snapshot every non-WAV v2 delivery dependency with bounded reads and exact hash/size verification. Later filesystem edits cannot replace the snapshot manifest. Serve images and embedded GLB models only from that snapshot with their actual MIME type. The CSP permits the exact local vendor path; its sandbox and egress barriers stay active. Worker selection additionally reserves 1280 MiB plus encoded catalog bytes per worker and 768 MiB shared headroom for Go/FFmpeg; unknown memory selects one raster worker. The reserve includes simultaneous decoded bitmaps and GPU copies.
- **Speech snapshot**: `Prepare` applies `storymaker.ApplyPhononVoices` using the snapshot catalog before validating and resolving audio. Test seeds must normalize with the same catalog before computing piece hashes; legacy cloud voice metadata cannot reuse incompatible speech in an export.
- **Narrate jobs** (`jobs.go`): the server runs a second `Manager` for narrate jobs (`MaxQueued` 128). `Kinds` names what a manager loads and accepts, and `Workers` other than 0 or 1 is refused. `EnqueueRequest.Coalesce` returns a queued or running job of the same project and kind with replayed true, under `m.mu` in the same step as the insert. `SetPieces` fills `pieces_done` and `pieces_total`. A narrate job has no `output` key.
- **Token** (`listener.go`): `boot.json` serves a 32-hex token from `crypto/rand` on its first GET only (`atomic.Bool` swap; HEAD consumes nothing). `/report`, `/frame` and `/error` compare `t` in constant time. A mismatch answers 403 `bad_token`, calls no hook and consumes nothing. `StartListener` refuses a shorter token.
- **Report** (`report.go`): at most 8 MiB. `parseReport` checks every field Go uses against its own plan, with `filmMS` from `frame_count` and `fps`, never the report's own value: known block, kind and scene, `Hashes[piece] == ref`, unique pairs, a piece prefix without a gap, at least piece 0 for each measured narration block, times inside the film, at most `MaxEvents` events and 8000 captions, and caption text that is a substring of its block (`captionKey`). An empty `audio_events` with measured blocks is refused. A `gain` from JS is ignored.
- **Audio info and fonts** (`render.go`, `listener.go`): `Plan.AudioJSON` is marshalled once and served in `boot.audio_info`, so it equals the `narration` of `GET /narration`; nil serves `{}`. `boot.fonts` lists the story's faces and every fallback face. The page fetches a face only when compile needs it, and a response over `max_bytes` is a readiness failure. `glyphs.json` is in the snapshot.- **Ingest** (`ingest.go`): frames only in the running state, strictly in order from 0, below the Go-computed limit (`render.max_duration_seconds`
  times fps), with the Content-Type of the transport (or `text/plain`, the CORS-simple form), a complete PNG (IHDR size, IEND trailer) or WebP
  (RIFF size, VP8/VP8L/VP8X size) of exactly the canvas size, or exactly width x height x 4 raw bytes. A frame is read fully before it is
  written (at most the greater of the scaled 4 MiB floor and raw RGBA size plus 1% and 64 KiB for PNG/screenshot) so a truncated body never reaches FFmpeg. Every refusal fails the job.
- **FFmpeg** (`ffmpeg.go`): frames on stdin, `-protocol_whitelist file,pipe` and `-format_whitelist` on every input, an explicit
  `scale=out_color_matrix=bt709:out_range=tv,format=yuv420p` plus the encoder's filter tail, `+faststart`, and AAC 192k from the mix WAV (input 1, `-format_whitelist wav`), or from `anullsrc` with `-t` for a film without sound
  (`-shortest` is gone; the frame gate checks the audio length). A hardware encoder gets 1.5 s after the first frame to fail; a failure in the
  stream restarts once with libx264 (`{restart:true}` to the page).
- **Mix** (`mix.go`, `mixinput.go`, `meter.go`): a pure Go stream mixer at 48 kHz in blocks of 4800 frames. FFmpeg decodes pieces and music to s16 in job staging (`-protocol_whitelist file -format_whitelist wav,mp3 -map 0:a:0`, `-t` and `-fs` against decode bombs), each hash once. Order: voice match (cap +6 dB), bed gain to the reference (narration minus 12 LU, -18 LUFS without narration, relative to volume 0.25, cap +24 dB), ducking (6 dB, attack 50 ms, release 400 ms, look-ahead 50 ms, threshold -45 dBFS), carve (2200 Hz, Q 1.0, -5 dB, 20 ms ramps, only inside spans), impact dips, master gain `min(-16-I, -1-TP, -0.1-max stem peak)`. No limiter. Mix minus the three stems is 0 at every sample before encoding, and only there. The meter is one FFmpeg process on a float pipe: I from ebur128, TP from loudnorm. `MeterStored` runs the same graph over a stored file on stdin, for the music job. A silent bed is dropped with the warning `music_silent`. `mixcheck.go` adds the detect-only warnings `bed_too_loud`, `bed_gap` and `mix_clipped` on the pass-3 stem blocks; they never change the mix or refuse an export. Narration faults (`narration_dropout`, `narration_clipped`) come from the piece envelopes and are warnings too.
- **Deferred start** (`render.go`, `listener.go`): `POST /report` validates and answers `pending` at once, a goroutine mixes on `mixCtx`, starts FFmpeg and the watchdog, and closes `startCh`. The page long-polls `GET /start` (held 20 s). `run.audioPath` survives `recoverEncoder`, so a hardware-encoder fallback keeps the mix. `execute` cancels the mix and waits for it before staging is removed.
- **Frame gate** (`gate.go`): packet count equal to the frame count and audio against video under 25 ms, after FFmpeg and before anything is published. See contract section 7.
- **Options and extras** (`options.go`, `subtitles.go`, `publishExtras`): `RenderOptions` joins the idempotency fingerprint, `high` sets CRF 18, `burn_in_captions` overrides `style.captions` in the snapshot before `Validate`. Stems and subtitles go to `exports/<slug>-<job8>/`, the library copy to `Videos/Storymaker/`. A failed extra leaves the MP4 and adds `stem_failed`, `subtitle_failed` or `library_failed`. A silent stem is omitted. The snapshot holds no sfx WAV.
- A render job records a source revision computed from the story etag and active code bundles. Idempotency also includes the prepared audio and options. A silent export only changes the snapshot. Preview overrides must match the story etag and are confined to CompileCheck. Verify the pixel and non-mutation checks in `TestStudioDraftFramesBrowser` and `TestSilentRenderSnapshot`.
- **Egress** (`egress.go`, `session.go`, `security.StartStrictCaptureProxy`): three independent layers keep the page on the render base. The CSP
  (`default-src 'none'`, `connect-src <base>/`, sandbox without `allow-popups` and `allow-same-origin`); a strict proxy that dials only the
  render origin (other loopback ports and `AURAGO_SSRF_ALLOW_LOOPBACK` do not count); and the CDP guard: navigations are paused and decided
  (`Fetch`, resource type Document), everything else is blocked natively by `Network.setBlockedURLs` patterns on the page and on every worker
  that auto-attaches (held until its block list is installed). `Fetch.enable` does not exist on a worker session in Chrome 156, and pausing a
  request that carries a frame costs about 35 ms, so the catch-all interception is only the fallback for a browser without block patterns
  (`GuardFull`). WebSocket handshakes are outside both mechanisms; CSP and proxy stop them. `TestEgressLayersEachStopTheProbe` proves each
  layer alone and all together against a loopback probe server.
- **DevTools payloads** (`egress.go`, `host-render.js`): `Network.enable` preserves at most 64 KiB total/per resource and includes at most one byte of POST data in notifications. Post encoded frames as ArrayBuffers: Chromium cannot account for Blob-backed POST sizes when enforcing those limits. URL decisions need no body. The URL block list, document interception and strict proxy remain independent barriers. Recheck `TestEgressLayersEachStopTheProbe` and a long MP4 export after changing these limits.
- **DevTools pipe** (`devtools_pipe*.go`): the render browser has no DevTools port. A port on loopback is reachable by every account of the
  host: `GET /json/list` names the render URL (the secret prefix) and the websocket drives the browser past the CSP and the CDP guard. So the
  browser starts with `--remote-debugging-pipe` (descriptors 3 and 4; on Windows the handles named by `--remote-debugging-io-pipes`) and rod
  gets a pipe `cdp.Client`, because rod's launcher only knows the websocket. The browser quits when its input closes, so a crashed server
  leaves no browser behind. `newLauncher` only builds the flag set. `TestRenderBrowserOpensNoDevToolsPort` checks `DevToolsActivePort` and the
  listening sockets of the browser tree; `devtools_pipe_test.go` covers the framing, start-up failures (with the browser's own output in the
  error, which `launchIssue` reads) and the kill path with the test binary as a fake browser, on Windows and Linux.
- `InstalledChromium` is a read-only lookup of the current platform pin. Require the local install directory, matching verification marker
  and regular binary. Game Maker may reuse this executable through the server, with its own browser and isolation.
  It never triggers a Storymaker probe or download. Verify `TestInstalledChromiumUsesOnlyExistingPinnedFiles`.
- **Browser** (`browser.go`): `render.browser_path`, else `launcher.LookPath()`, else the pinned Chromium (revision 1321438, SHA-256 per
  platform in `pinnedChromium`, downloaded into `<DataDir>/storymaker/chromium-<rev>/` by the first export, never by a status request). The
  agent job also calls `Browsers.Ensure` before a check round, so a first agent run downloads the pinned Chromium; a status request still
  never does. A browser is `ready` only after a cached headless launch probe. Production launches never set `NoSandbox` (`newLauncher` deletes the flag rod adds
  inside containers); `SetNoSandboxForTests` is the only way to set it and nothing outside tests calls it. The pinned download gives up when no
  byte arrives for 60 s (`downloadIdleTimeout`; a slow link that keeps delivering is left alone). On Ubuntu 23.10+ the pinned
  download only starts with its sandbox when `install.sh`/`update.sh` wrote the AppArmor profile that names
  `<install dir>/data/storymaker/chromium-*/chrome` (second profile of `/etc/apparmor.d/aurago-chromium-<user>`); the folder must stay
  below the data folder, because the hardened systemd unit can write only below the install directory. Moving it needs the profile
  (`chromium_sandbox_profile_text` in both scripts, pinned by `internal/audit/chromium_sandbox_profile_test.go`) and the installation
  guide changed with it.
- **Timeouts**: the browser setup of a first export (the Chromium download) runs under `render.timeout_seconds` before the render clock starts
  (`OpenPage` keeps the job context: the browser lives as long as it). Report within 3 minutes of the navigation, no frame within 10 s after FFmpeg started (after the mix, not when the report is accepted) kills the job as `code_error` (the timer is held while Go itself works on a delivered frame: FFmpeg write, hardware settle, software restart), overall
  `max(render.timeout_seconds, 3 x frames / measuredFPS[transport])`. Any `POST /error` from the page is fatal.
- **Frame probe** (`compilecheck.go`): runs inside the compile check only when `boot.layout` is set, never in exports. The page's `checks` list is kept to four codes (`flash`, `flash_unverified`, `dead_stretch`, `first_frame_empty`), forced to warnings, and the page's `probe_error` is not copied: Go turns a non-empty one into one `flash_unverified` warning at `/scenes/0` (scrubbed of the render secrets, then clipped to 200 characters), unless the page's own `checks` already hold a `flash_unverified`. The probe deadline is 20 s (`PROBE_DEADLINE_MS`) inside the compile deadline.
- **Compile check with stills** (`compilecheck.go`): with `Settings.Stills` the check bounds its time at 3 times `compileCheckLimit` (`stillsLimitFactor`), uses the screenshot transport and answers the report with `start`; without it nothing changes.
- **Workers** (`workers.go`): `ChooseWorkers(transport, logicalCPUs, freeMB, width, height, chunk, cjk, codeScenes)` sets `PageParams.Workers`. Chunk is 8, pre-roll 0 by default and 2 when on. All three go into `boot.json` with `omitempty`. `Settings.LogicalCPUs` and `Settings.FreeMemoryMB` come from the server, and `FreeMemoryMB` 0 means no legacy memory bound (catalog v2 additionally uses `BoundRasterWorkers` and selects one worker when unknown). Only `png` runs parallel, because worker encoding exists only for PNG. Ingest is unchanged: one in-order poster, one POST in flight, and the restart stays an answer to `/frame`. `TestParallelParityBrowser` pins identical RGBA for N workers against 1 on `firewall.json` and `speech.json`, pre-roll on and off. `TestParallelEncoderFailureBrowser` forces one encoder failure.
- **Visual acceptance**: `AURAGO_STORYMAKER_REVIEW_DIR` retains the reference MP4, subtitles and timing metrics. Set `AURAGO_STORYMAKER_BENCHMARK=1` separately for process-tree RSS sampling; OS enumeration must not slow ordinary export checks.
- **Tests**: everything but `browser_smoke_test.go`, `egress_smoke_test.go` and the parity test in `internal/server` runs without a browser (a
  fake page plays the render page against the real listener). The browser tests need `AURAGO_RUN_BROWSER_SMOKE=1`; the transport spike also
  needs `AURAGO_STORYMAKER_SPIKE=1`. On the Windows development box run them through `go test` with `GOTMPDIR=D:\tmp\go-build` (a repo-built
  executable cannot start Chrome there).
- **Legacy vector transport spike** (not a 3D performance baseline; task B13; `firewall.json`, 342 frames, 1920x1080, 30 fps, strict proxy and CDP guard active, every transport rendered
  twice; the two renders and all three transports give one sequence hash, so every transport is deterministic and pixel-identical to png).
  Development box (Windows, 16 CPUs, Chrome 156, FFmpeg 8.1.1): png 10.2 fps, WebP 4.9 to 5.3, screenshot 3.8; png peaks at 708 MB Chrome and
  40 MB Go heap. aurago-test (Linux, 12 CPUs, about 2 load from the live service, pinned Chromium 128, FFmpeg 8.0.1): png 8.7 to 8.9 fps
  (342 frames in 42 s), WebP 4.9, screenshot 4.0. png stays `DefaultTransport` (the fastest deterministic one), but on aurago-test it is below
  the 10 fps target of the spec; `measuredFPS` (6, 2.5, 1, 2.5) was not recalculated: 60 percent of 8.8 fps is 5.3, which would give a 15 minute
  video a 15300 s watchdog, above the 14400 s ceiling of `render.timeout_seconds` and the 13500 s that `TestRenderTimeoutFormula` pins.
  Pinned Chromium on aurago-test: the download (181 MB), checksum, unpacking, launch (Chrome 128.0.6568.0) and the export of `firewall.json`
  pass with `AURAGO_TEST_NO_SANDBOX=1`. Without it the launch failed with `No usable sandbox`: the AppArmor profile of the installation guide
  only named `~/.cache/rod/browser/chromium-*/chrome`, not the data folder the pinned download goes to. `install.sh`/`update.sh` and the
  guide now also name `<install dir>/data/storymaker/chromium-*/chrome`; the rerun of this step on aurago-test without
  `AURAGO_TEST_NO_SANDBOX=1` (after `./update.sh` there) is still open. FFmpeg 8.0.1 there passes the frame-input tests (the 5.1.9 floor is
  measured since phase 2: swatch and frame gate in `ffmpeg_test.go`, one `debian:12 --rm` container).
