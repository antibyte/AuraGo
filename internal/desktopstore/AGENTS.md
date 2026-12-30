# Desktop Store

## Purpose

Store app configuration, runtime, assets, and publication.

## Ownership

`internal/desktopstore` owns this domain. The contracts below also bind related server, UI, config, asset, and test work through the root routing table.

## Local Contracts

### PrintGuard

- `printguard.go` owns the CPU/Intel/NVIDIA v2.6.3 digest pins, fixed GPU grants,
  five-minute readiness budget and desired/previous runtime revisions. Only web
  port 8000 is published on loopback; `/data` is a named volume. No arbitrary
  devices, USB, RTSP/RTMP publication or direct LAN/Tailscale access.
  A selected shared network uses the managed container's DNS/8000 for readiness;
  the published host loopback is not reachable inside the AuraGo container.
- `desktop_store_printguard_config` is Vault-only, including the write-only API
  token and agent mode. The installed ledger carries only the runtime revision.
  Normal uninstall keeps data/settings; explicit `delete_data` removes both.
  Profile changes use normal parked-container replacement; each Vault revision
  keeps its exact image, network, origins and device grants so a later catalog
  pin change cannot invalidate the previous runtime's rollback.
- `ReadPrintGuardAgentBinding` reads existing SQLite state without initialization
  or migration and fails closed for operations in progress. Verification binds
  token, mode, active runtime and process/revocation epoch; no stale probe or
  previous process may authorize a new connection. See
  `documentation/printguard.md` for setup and acceptance boundaries.
- Verify `TestPrintGuard*`, the complete Store suite, managed MCP tests and the
  server/UI PrintGuard tests. Fixtures do not prove real GPU/printer operation.

### CommandCode Image

- `commandcode_assets/Dockerfile` installs `command-code` as the updatable range
  `^1.93.0` on Node 22 and lets npm resolve
  `@opentelemetry/semantic-conventions` itself; neither package is pinned to a
  fixed version. The CLI up to 1.88.0 default-imports that OTel package, whose
  import entry is native ESM with named exports only from 1.44.0 on, so those
  CLI releases abort on start with "does not provide an export named
  'default'". From 1.89.0 the CLI imports the named exports instead and starts
  with every 1.x of that package, so the floor keeps a resolution below that
  switch out while npm installs the newest matching 1.x. A manual downgrade
  below 1.89.0 needs `@opentelemetry/semantic-conventions@1.43.0` again.
  The release workflow and embedded fallback build share this build context;
  update the floor here to invalidate Docker's install cache.
  The build runs `command-code --version` as the unprivileged image user, so a
  broken resolution fails the image build instead of the first start. Verify
  `command-code --version` as the unprivileged image user after updates.
- The Store pulls `ghcr.io/antibyte/aurago-commandcode:latest` and probes the
  CLI in the image before it installs it: an image whose dependency tree cannot
  start the CLI is rebuilt from the embedded build context, and an image that
  still cannot start the CLI fails the install with a clear error. Every
  install and update then runs `refreshCommandCodeCLI`: a one-layer build on
  the local tag that installs `command-code@latest` (cache key
  `COMMAND_CODE_REFRESH` changes per run), hands the npm tree to `developer`
  and reruns the start gate. A failed refresh is logged and keeps the working
  image. The image user owns `/usr/local/lib/node_modules` and the
  `command-code` package so the CLI's own updater can swap itself in place.
  Dockerfile changes (preview, entrypoint, toolchains) still require image
  publication and a Store update before installed apps change.
- The entrypoint adds one absolute import of image-owned
  `/usr/local/share/aurago/commandcode-preview.md` to user memory
  `~/.commandcode/AGENTS.md`, including existing home volumes. Preserve all
  personal/project instructions and never duplicate the import on restart.
  Keep the guide in both published and embedded fallback build contexts; it
  explains `/workspace`, preview ports/gateway and shell lifecycle. Verify
  `TestCommandCodePreviewMemoryPreservesInstructions` with Bash available.
- CommandCode preview HTTP and WebSocket requests strip reserved AuraGo cookies
  and internal credential headers. Preserve guest Authorization, CSRF and login
  cookies; verify `TestCommandCodePreviewPreservesGuestAuthWithoutAuraGoCredentials`.

### Read-only Docker Monitoring

- Dozzle and the optional local Beszel agent must use a managed Tecnativa socket
  proxy with the exact read-only environment profile `POST=0`,
  `CONTAINERS=1`, `EVENTS=1`, `INFO=1`, `PING=1`, `SECRETS=0`, `VERSION=1`,
  and `AUTH=0`. Do not grant `EXEC`, image/build, network, or volume access.
- Dozzle and its proxy share only `aurago-store-dozzle-net`; Dozzle connects via
  `DOZZLE_REMOTE_HOST=tcp://aurago-store-dozzle-socket-proxy:2375`. The proxy
  has no published host port. The Beszel proxy exposes only container port 2375
  on a dynamically allocated `127.0.0.1` host binding. Its optional agent keeps
  host networking and metrics, uses the loopback proxy through `DOCKER_HOST`,
  and never mounts the Docker socket. Keep hub/agent data and Vault secrets in
  their existing paths.
- Never add a direct Docker socket bind to either monitoring app or the Beszel
  agent. Existing installations report the computed `update_required` flag
  while their stored container configuration uses the old direct socket path.
  Startup and status reads do not recreate containers; migrate only when the
  operator invokes the existing Store Update action, which replaces the
  app/companion configuration through the normal update and rollback path.
- Catalog host binds (the read-only Docker socket of the Dozzle, Beszel and
  Arcane socket proxies) are trusted only while the record's image names the
  catalog image's repository; tag and digest are ignored so rollbacks to older
  tags recreate (`catalogTrustedBinds`, `storeImageRepository`,
  `TestToolsDockerAdapterTrustsCatalogBindsOnlyForTheCatalogImageRepository`).
- Verify catalog config, loopback port allocation against all app and companion
  ports, and legacy migration behavior with `go test ./internal/desktopstore`.
  A local Docker proxy smoke test should cover successful logs, events and stats
  reads plus denial of Engine mutation methods.

### OpenSCAD catalog image

- The OpenSCAD catalog image is the digest pin `openscad/openscad@sha256:147e48525bec392bcf628d7a6d5ea4ccac71b16251952328f86e1061cbf47c37`, the same reference as Desktop `defaultOpenSCADImage`.

### DeepTutor

- Login remains mandatory while installed, even when stopped or Desktop is disabled. `DeepTutorNeedsLogin` passively reads installed and pending/running metadata; it performs no initialization. `AdmitDeepTutor` serializes operation admission and durable pending records with server config saves. Recheck relay requirements before every non-cleanup operation, including start/restart; stop and uninstall stay available.

- `deeptutor` (category `ai`, icon `book`, `open_maximized`) is pinned to the
  digest of `ghcr.io/hkuds/deeptutor:1.7.2` (amd64+arm64 index
  `sha256:9b8b21ea…6da8`, see `catalog.go`). Port 3782, one named volume
  `data` at `/app/data`. The image starts as root (supervisord drops to its own
  user and runs `chown -R /app/data`), so it opts into no hardening. DeepTutor
  has no login of its own; the description says so. An image bump needs the new
  digest, a re-run of the live checks below and `documentation/deeptutor.md`.
- The LLM comes from AuraGo through the token-gated relay `DeepTutorRelayPath`
  (`/api/store-llm/deeptutor/v1`, handlers in `internal/server`). The server
  implements `LLMRelayProvider` (`Config.LLMRelay`); a nil provider, a provider
  error or an invalid origin fails the install before the image pull
  (`prepareDeepTutorInstall`) with a secret-free operation error.
- Model relays retain mandatory AuraGo login. The dedicated listener uses port
  8099 (configurable), native Linux's local Docker bridge address, Docker Desktop
  loopback, or AuraGo's selected application bridge IP when containerized. HTTPS
  and the main server bind are unchanged. A remote Engine or ambiguous network
  fails closed; no LAN/Tailscale publication. See `documentation/store-agent-connections.md`.
- The relay token is the generated secret `llm_relay_token` (Vault key
  `desktop_store_deeptutor_llm_relay_token`, never exposed). `resolveEnv` runs
  the generic generated-secret path and then strips the token env, so the
  installed record (`env_json`, `secret_refs_json`, `extra_hosts_json`) never
  holds the token, the relay URL or the merge script. `runtimeContainerSpec`
  (now `runtimeContainerSpec(ctx, app)`) adds them at every container create
  (install, update, rollback recreate): `AURAGO_DT_RELAY_URL`,
  `AURAGO_DT_RELAY_TOKEN`, `AURAGO_DT_VISION`, `AURAGO_DT_EMBEDDINGS`,
  `AURAGO_DT_CONTEXT` (omitted when unknown) and `AURAGO_DT_MERGE_PY`, plus
  `RelayInfo.ExtraHosts` and `Entrypoint`. An Update therefore re-resolves a
  changed AuraGo address or token. Reading the token with the Vault failing
  fails the create; it is never regenerated silently there.
- `VerifyRelayToken` accepts only DeepTutor and Open WebUI, each with its own
  Vault token. Stopped apps and active Store operations are refused. Open WebUI
  additionally needs a saved read grant and a verified server binding; SHA-256 digests compared with `subtle`. Uninstall without
  `delete_data` keeps the Vault token but the relay refuses it (no record);
  `delete_data` rotates it.
- `ContainerSpec.Entrypoint` becomes the create payload's `Entrypoint` only when
  non-empty. DeepTutor's is `/bin/sh -c <deepTutorWrapper> aurago-deeptutor`:
  run `python -I -c "$AURAGO_DT_MERGE_PY"` (fail-open: a non-zero exit prints
  one stderr line and DeepTutor still starts), unset the script and the token
  from the environment, then `exec /app/entrypoint.sh "$@"`. `-I` keeps the
  working directory `/app` (maybe writable by DeepTutor's user) and `PYTHON*`
  variables out of root's import path. The image has no Cmd (`docker inspect`:
  Entrypoint `["/app/entrypoint.sh"]`, Cmd `null`), so `"$@"` is empty and
  `exec /app/entrypoint.sh "$@"` is correct; dropping the default Cmd is
  harmless. Do not "fix" this.
- `deeptutor_assets/aurago_catalog_merge.py` (stdlib, runs as root before the
  image's own directory setup and `chown`) merges ONE llm profile and, when the
  relay reports embeddings, ONE embedding profile into
  `/app/data/user/settings/model_catalog.json`, keyed by the fixed ids
  `llm-profile-a0a0a0a0`/`llm-model-a0a0a0a0` and
  `embedding-profile-a0a0a0a0`/`embedding-model-a0a0a0a0`. A fingerprint of
  url|token|vision|embeddings|context in `.aurago-managed.json` makes a restart
  a no-op (also records which managed profiles were ever created, so a profile
  the user deleted does not return). A changed fingerprint updates only
  `base_url`, `api_key` and the model alias of existing managed profiles. Managed
  profiles become active only for a service without a usable profile; every
  other profile and unknown key is kept. A damaged catalog gets a
  `model_catalog.json.corrupt-<unix>` copy and a fresh start, and is never
  treated as applied. Writes are atomic and 0600. The embedding dimension is
  filled from one probe request to the relay (bounded, no redirects, no proxy)
  because GraphRAG needs a known dimension; a failed probe leaves it empty.
  Vision, context window and capabilities are only set when a profile is created.
  The script runs as root while DeepTutor's user can write `/app/data`, so it
  never follows a planted link: it refuses to merge (one stderr line, exit 0,
  DeepTutor still starts) when the settings directory or a parent below the data
  root is a symlink or resolves elsewhere, or when the catalog or the marker is
  a symlink, a hard-linked file or not a regular file (a FIFO cannot hang the
  start); files are opened with `O_NOFOLLOW` and the corrupt-catalog copy uses
  `O_EXCL`. Verified in the real image on its default path (symlinked
  `user/settings`, symlinked `user`, symlinked catalog and marker, hard link,
  FIFO, planted backup names); the Go link tests skip where symlinks are not
  allowed (Windows without privilege).
- Verified against the real image `1.7.2` on 2026-11-09 (Docker Desktop,
  linux/amd64): entrypoint `/app/entrypoint.sh`, no Cmd, root, workdir `/app`,
  Python 3.11. `model_catalog.py` does not validate ids (`setdefault` only).
  Binding `custom` accepts `api_format: openai_chat` with `wire_api:
  chat_completions` (formats: auto, openai_chat, openai_responses, anthropic).
  The `custom` embedding base URL is used verbatim and must be the full
  `.../embeddings` URL; `dimension: ""` resolves to 0 (provider default).
  DeepTutor's own `ModelCatalogService.load()` left the merged file
  byte-identical, `resolve_llm_runtime_config()` returned model `aurago`,
  binding `custom`, the relay URL and the context window, and with a user
  profile already active the user's stayed active. The wrapper text itself was
  run in the image with `/app/entrypoint.sh` swapped for `env`: token and
  script gone from the environment, a failing merge still reached the exec.
- Not covered by unit tests: a full DeepTutor start with the wrapper and a chat
  through the relay (live Track C check). The token is visible in `docker
  inspect` and in the catalog file inside the data volume; the real provider
  key never enters the container. A stale managed embedding profile stays after
  AuraGo stops offering embeddings (remove it in the DeepTutor settings).
- Verify `TestDeepTutor*`, `TestInstallDeepTutor*`, `TestUpdateDeepTutor*`,
  `TestVerifyRelayToken`, `TestDockerCreatePayloadEntrypoint` (the Python merge
  tests skip without a Python 3 on PATH) and the server `StoreLLMRelay` tests.
  See `documentation/deeptutor.md`.

### Node64

- `node64` (category `system`, icon `monitor`) is pinned to the digest of
  `ghcr.io/ipv64net/node64:1.4.0` (amd64/arm64/armv7 index). Web port 8080 is
  the only published port; the DNS filter and proxy modules (53/80/443) are not
  exposed, there is no Docker-socket bind and no companion. Data is the named
  volume `data` at `/data` (already owned by the image user 65532, so a fresh
  volume works). The UI sends `X-Frame-Options: DENY` and `frame-ancestors
  'none'`, so the catalog sets `Metadata open_external` and the Desktop opens
  the app in its own tab; do not add iframe workarounds.
- The admin is created on the first start from `NODE64_ADMIN_USER=admin` and the
  generated secret `admin_password` (`NODE64_ADMIN_PASSWORD`, Vault key
  `desktop_store_node64_admin_password`, `Expose: true` so the Store credentials
  button shows it; the 64-hex value satisfies Node64's 10-character minimum).
  A restart on the existing volume logged no admin creation; the Vault value
  stays the same across Updates.
- Hardening is the probed set from "Store Container Hardening" (`node64` in
  `verifiedCatalogHardening`). Re-probe with the exact flags when the digest
  changes. ICMP ping checks cannot run without capabilities; TCP and HTTP checks
  work (stated in the description and `documentation/node64.md`).
- Live check on 2026-11-09 (Docker Desktop 29.9.2, linux/amd64) with the exact
  catalog env and hardening: healthy after about 2 s, log line "admin user
  created from environment", `GET /` redirects to `/login` (no `/setup`
  wizard), the form login with the generated password returns 303 `/`, a wrong
  password 401, the password never appears in the container log. Verify
  `TestNode64*`, `TestCatalogHardening*` and `TestDefaultCatalogContainsInitialApps`.

### Velxio

- `velxio` (category `dev`, icon `code`, `open_external`) is pinned to
  `ghcr.io/davidmonterocrespo24/velxio@sha256:6aa5200e…0429` (image tag
  `master` built 2026-11-18, source commit `5ed52d7332b8bd87f4dcd71f1ed49d8ffad964aa`,
  AGPL-3.0). The image has no HEALTHCHECK; readiness is the Store's web-port
  check. An image bump needs a new digest, a re-probe of the steps below, and
  updates to the catalog comment, `documentation/velxio.md` and the licence table.
- Ports: `PrimaryPort` web on container 80. `ExtraPorts` `agent-mcp` on container
  8002 with `HostIP 127.0.0.1`. The MCP port is always loopback in LAN mode too.
  `IsAgentOnlyPort` (any ID starting with `agent-`) makes `IsHTTPPort` false, so
  `agent-*` ports are never openable, previewed or put on Tailscale. The UI
  hides them from the extra-port buttons.
- Generic rule: a catalog `HostIP` pin must be a loopback address. `NewService`
  rejects anything else for primary and extra ports. `allocatePortBindings` and
  `updatePortBindings` use the pinned address. No other entry sets `HostIP` on
  app ports, and no other ID starts with `agent-`.
- Volumes: `data` (`/app/data`), `arduino15` (`/root/.arduino15`), `arduino`
  (`/root/Arduino`), `ccache` (`/var/cache/ccache`), `build`
  (`/var/lib/velxio-build`). Env is `VELXIO_NEWS=off` only. No `Hardening`, no
  companions, no host or workspace binds. The image runs as root.
- Token: generic generated secret `mcp_token` (env `AURAGO_VELXIO_MCP_TOKEN`,
  Vault key from `VelxioMCPTokenKey()`, `desktop_store_velxio_mcp_token`,
  `Expose` false, so no credentials button). `addGeneratedRuntimeEnv` injects it
  at every create (install, update, rollback recreate). The installed record
  never holds it. A missing Vault value fails the create closed.
- Wrapper: `velxioContainerSpec` (called from `runtimeContainerSpec` after the
  token is injected) sets `Entrypoint` to `/bin/sh -c <velxioWrapper>
  aurago-velxio`, and adds `AURAGO_VELXIO_MCP_PORT=8002` (Go constant
  `velxioMCPPort`) and `AURAGO_VELXIO_MCP_PY` (the embedded launcher). The
  wrapper runs `python -I -c "$AURAGO_VELXIO_MCP_PY"` in a 5-second restart loop
  in a background subshell, unsets the script and token in the shell, then runs
  `exec /app/entrypoint.sh "$@"`. Keep `"$@"`: the image has no Cmd once an
  Entrypoint is set, so the list is empty. `-I` keeps `/app` and `PYTHON*` out of
  the import path; the script inserts `/app` itself. Do not change the wrapper
  text without a re-probe.
- Launcher (`velxio_assets/aurago_velxio_mcp.py`, `AGPL-3.0-or-later`): waits up
  to 30 minutes for `http://127.0.0.1:8001/health` before importing
  `app.mcp.server`, because that import runs arduino-cli config and a core
  install. Disables FastMCP DNS-rebinding protection (the token replaces it),
  sets `stateless_http` and `json_response`, serves `streamable_http_app()` on
  `0.0.0.0:8002` behind a bearer check (`hmac.compare_digest`, 401 otherwise).
  Only `lifespan` scopes pass unchecked; any other non-HTTP scope (websocket)
  is closed without reaching FastMCP. Without a token it prints one stderr line
  and idles (`time.sleep(3600)`) instead of exiting, so the restart loop does
  not log every 5 seconds. These two points differ from the probed script.
- Persisted records are not trusted for the pin: the runtime spec re-applies
  each catalog `HostIP` pin to the matching port binding before every create.
- Readiness: `velxioReadinessTimeout` is 15 minutes on the web port only. A late
  MCP start never fails an install.
- Agent connection: `IntegrationApps`, `storeMCPApps` and
  `IntegrationPortID` (returns `agent-mcp`) include Velxio. Read is the five
  design tools; Execute adds `compile_project` and `run_project`; read-only
  Desktop withholds the compile tools. The URL is always derived. The probe
  checks `tools/list` only. After a failed post-operation check, a settle loop
  pre-probes `tools/list` every 10 s for up to 5 minutes without the operation
  slot or `CfgSaveMu`.
- Probe evidence (Docker Desktop 29.9.3, linux/amd64, 2026-11-20, wrapper run by
  hand, not through the Store): image entrypoint `null`, Cmd
  `["/app/entrypoint.sh"]`, root, workdir `/app`, about 7.15 GB unpacked,
  Python 3.12.16, mcp 1.30.0. Web `/health` 200 after 75 s and MCP after 79 s on
  fresh volumes; 17 s and 24 s on restart. `tools/list` returns 7 tools. Wrong or
  missing token gets 401. `compile_project` (blink, `arduino:avr:uno`) returns a
  2556-byte hex in about 1 s. Root sends `X-Frame-Options: SAMEORIGIN`.
  Importing `app.mcp.server` runs the arduino-cli init, which is why the launcher
  waits for `:8001/health`.
- Store-path evidence (2026-11-21, opt-in Go test outside the repo, real Docker
  adapter and Vault, LAN bind mode): web on `0.0.0.0`, `agent-mcp` on
  `127.0.0.1` only, five named volumes, wrapper entrypoint; MCP answered 74-104 s
  after the install returned (the TCP readiness check passes at once because
  Docker's port proxy accepts early), 16-18 s after a Store restart; AuraGo's
  MCP client compiled blink with the Vault token, a wrong token got 401; PID 1
  holds neither token nor script; uninstall with `delete_data` removed the
  container, volumes and token. Rerun: `C:\disposable\_velxio-live` (overlay
  test `TestVelxioLive`, `AURAGO_VELXIO_LIVE=1`), not in the repo.
- Not verified: ESP32 emulation, arm64, containerized AuraGo on a shared network,
  an agent chat that uses the tools, the Connect to agent dialog in a browser.
- Verify `TestVelxio*`, `TestInstallVelxio*`, `TestCatalogPinnedPortHostMustBeLoopback`,
  `TestDefaultCatalogContainsInitialApps`, and the server `TestVelxio*` tests.
  See `documentation/velxio.md`.

### God's Eye View Store Contract

- `internal/desktopstore/gods_eye.go` owns app-specific setup for catalog ID
  `gods-eye-view`. The admin GET/PUT `/api/desktop/store/apps/gods-eye-view/config`
  uses existing authentication, CSRF, Desktop/Docker write gates and the exclusive
  Store operation slot. GET returns configured flags, exact allowed HTTP(S)
  origins and pending status only; PUT accepts known keys, explicit removals and
  at most eight origins. Blank/omitted key fields preserve existing values.
- Every catalog entry declares `Category` from `desktop.DesktopAppCategories()`
  (office, media, creative, ai, dev, system, comms, games; never `installed`),
  and an entry that fronts a builtin (`DesktopAppID`) uses that builtin's
  category. `desktopAppManifest` copies it into the Desktop manifest, so the
  start menu sorts Store apps with the builtins; `ScheduleBrandingReconcile`
  back-fills installed apps after a restart. Verify
  `TestStoreCatalogEntriesCarryStartMenuCategories`.
- Every Store catalog icon must pass the real Desktop icon allowlist before
  app/shortcut registration. `gods-eye-view` is a dedicated allowed icon using
  the packaged logo. Verify catalog icons and installation with the real
  Desktop service/Vault, not only the Store's mock adapters.
- Desired and previous active provider settings live only in encrypted Vault
  `desktop_store_gods-eye-view_config`. SQLite and operation JSON contain no
  provider values, only the active revision. Resolve credentials when creating
  a container, never inherit AuraGo provider credentials, and preserve the old
  runtime configuration on failed replacement. Retain settings on uninstall
  unless `delete_data` explicitly removes both cache volume and Vault settings.
- `internal/desktopstore/gods_eye_assets/` builds pinned upstream commit
  `759652207fd1279ece97f0f19af566feb9a82146` with Node 24 and `npm ci`. The full
  Vite service on 4173 retains live proxies, runs as non-root and mounts only
  the named `.gev-cache` volume. Installations pull the published
  `ghcr.io/antibyte/aurago-gods-eye-view:gev-7596522-1` image; never build locally
  during installation. Catalog inclusion alone does not start the service.
- The image adapter removes upstream POWER-UP settings and rejects `/api/setup`
  writes. `frame-ancestors` allows only configured AuraGo origins and defaults
  to none. The app-specific Tailscale proxy preserves that policy. Local, LAN
  and Tailscale access keep the existing Store paths; LAN access is optional
  and grants access to configured provider quotas. Google/Cesium keys remain
  browser-visible by upstream design; other keys stay server-side.
- The pinned `style.css` adapter raises contrast for labels and command dock icons on bright
  globe imagery and removes inactive traffic/CCTV loading chips from the
  accessibility tree while retaining their visible live status. Its strict
  source test runs before image packaging; do not loosen these exact upstream
  seams without reviewing the pinned CSS.
- The release workflow builds amd64/arm64, runs the adapter/provider mock test
  within each image build, generates provenance/SBOM and signs the image digest.
  Manual `docker-publish.yml` dispatch accepts `image=gods-eye-view` to publish
  only this Store image with the workflow's package-write/OIDC credentials.
  Keep cosign-installer on a verified release tag; the bare `v4` ref is absent.
  Verify with Store/handler/Tailscale `TestGodsEye*`, the UI browser contract,
  and anonymous image pulls for both architectures before claiming publication.

### Catalog Host Binds

- Host binds declared in `DefaultCatalog()` (`HostBinds` of an entry or a
  companion, such as the read-only Docker socket of the socket-proxy
  companions) are the only binds the Store passes as trusted to
  `tools.DockerCreateRequestContextWithTrustedBinds`, matched by exact host
  path, container path and read-only flag against the code catalog at create
  time. Persisted record binds are trusted only while they still equal the
  current catalog; managed workspace binds and every other bind keep the
  generic Docker bind policy. A new catalog `HostBinds` entry is trusted
  automatically, so review it like a policy exemption. Verify
  `TestToolsDockerAdapterTrustsOnlyCatalogHostBinds`.
- The trusted catalog binds are exactly the read-only Docker sockets of the
  Arcane, Dozzle and Beszel `socket-proxy` companions; without the exemption
  their creation fails the generic bind check. Legacy Dozzle and Beszel-agent
  records with a direct socket bind are not trusted: the Store Update rebuilds
  them from the catalog. A failed Update restores the parked legacy containers
  without a create, so the bind check is not involved; only the
  remove-and-recreate fallback (engine without rename) still fails it for such
  records.

### Store Container Hardening

- Hardening beyond Docker's defaults plus `no-new-privileges` (`CapDrop`,
  `CapAdd`, `ReadonlyRootfs`, `Tmpfs`, `PidsLimit`) is opt-in per catalog image:
  `CatalogEntry.Hardening` for an app, `CompanionTemplate.Hardening` for a
  companion. There is no global default; many Store images start as root and
  switch users (`PUID`/`PGID`, s6-overlay) or run many threads, so a blanket
  setting breaks them. Both fields are `json:"-"`, so the catalog API is
  unchanged.
- An opt-in needs live evidence first: run the image with exactly that
  hardening on a real Docker host and record the date, host and image digest in
  the catalog comment and the commit body, then add the `app` or
  `app/companion` key to `verifiedCatalogHardening` in `hardening_test.go`.
  `TestCatalogHardeningOptInsAreVerifiedOnly` fails for any unverified opt-in.
- Hardening is resolved by app/companion ID from the current catalog every time
  a container is created (`runtimeContainerSpec`, `companionRuntimeSpec`);
  installed records do not store it and are not migrated. An opt-in therefore
  applies on the next create (install, update, a fallback rollback recreate,
  or companion recreation), not retroactively to running containers.
- A rollback restores the parked previous containers, which keep the
  hardening they were created with
  (`TestRollbackRestoresParkedContainersWithoutReapplyingHardening`). Only the
  fallback for engines without rename, and containers that were already
  missing, recreate the previous record's image with the current catalog
  hardening. Keep image swaps and hardening changes in separate catalog
  changes for that path
  (`TestCatalogHardeningAppliesOnRollbackWithCurrentCatalog`).
- Most catalog images use floating tags such as `:latest`, so a probe verifies
  the digest it ran against, not the tag. Re-verify an opted-in image when its
  upstream changes and update the recorded digest.
- `arcane/socket-proxy`, `dozzle/socket-proxy` and `beszel/socket-proxy` are
  opted in (`CapDrop: ALL`). Each was probed in its own setup: Arcane's and
  Dozzle's on their private networks, Beszel's on its loopback host port (F-S3
  probe; the digests are in the catalog comments). `node64` is opted in with
  `CapDrop: ALL`, `ReadonlyRootfs` and `Tmpfs {"/tmp": ""}` (probed on
  2026-11-09, Docker Desktop 29.9.2 linux/amd64, digest in the catalog comment;
  an empty tmpfs option string is what `--tmpfs /tmp` sends and yields Docker's
  default `noexec` tmpfs). Every other image keeps Docker's default capabilities.
- Verify `TestCatalogHardening*`, `TestDockerCreatePayload*Hardening*`,
  `TestInstallArcaneAppliesOnlyVerifiedHardening` and
  `TestInstallMonitoringProxiesApplyOnlyVerifiedHardening`.

### Store Update Rollback

- `update()` replaces companions first and the app last. Each previous
  container is stopped and renamed to `<name>.prev` (`parkedContainerName`)
  before its replacement is created. A stopped container holds no host port
  and no network DNS name and keeps its ID, volumes, binds and networks.
- Parked containers are removed only after the replacements run (readiness)
  and the record is saved. A failed update removes the replacements first,
  renames the parked containers back and starts them when the app was
  running; the previous record is kept. The previous companions keep their
  env this way (`CompanionApp.Env` is not persisted, so a record-based
  recreate would lose it; `TestFailedUpdateRestoresPreviousCompanionsWithTheirEnv`).
- A rename conflict means a stale `.prev` from an earlier update; it is
  removed (the container under the original name wins). A missing container
  whose `.prev` exists (interrupted update) is adopted and stopped. A `.prev`
  is removed or adopted only when its `aurago.desktop_store.app_id` label is
  the app's (`isAppStoreContainer`); uninstall and the success path check the
  label too and skip an empty container name. A container that does not stop,
  and engines that cannot rename, fall back to the old remove-and-recreate path
  with a warning.
- The rollback starts a restored container when the app was running or the
  container itself was running before the update. It runs, with the save of the
  previous record, on a context detached from the operation
  (`updateRollbackTimeout`), so a shutdown or the operation deadline cannot cut
  it short. Rollback errors are joined with "; " because the Store window shows
  them.
- Companions the update does not recreate (the Beszel agent without its
  Vault secrets) are left alone by the update and its rollback.
- Startup never touches parked containers. The next Update adopts or replaces
  them, and Uninstall removes them.
- Install and update check the companions they started once the app is ready.
  Only `exited`/`dead` with a non-zero exit code fails the operation, and only
  when a second inspect after `CompanionRecheck` (1.5 s in production; Podman
  can show a companion as exited while it restarts it) finds it still exited
  with an unchanged restart count. Restarting,
  health `starting`/`unhealthy`, exit 0 and inspect errors are logged, and
  companions an update did not replace are never checked. Do not turn this into a
  must-be-running or health check: RomM's MariaDB initializes slowly, Termix's
  guacd reports health `starting` until its first probe, and the optional Beszel
  agent may crash-loop on a bad key without breaking the hub. Verify
  `TestInstallFailsWhenACompanionExitedWithAnError`,
  `TestCompanionStatesThatDoNotFailAnInstall` and `TestUpdate*Companion*`.
- Verify `TestParkContainerHandlesEveryEngineAnswer`, `TestLegacy*UpdateFailure*`,
  `TestUpdate*Parked*`, `TestUpdateOfAStoppedAppRestoresItStopped`,
  `TestFailedUpdateRestoresPreviousCompanionsWithTheirEnv`,
  `TestUninstallRemovesParkedLeftovers`; the four remove-and-recreate tests set
  `renameErr` and pin the fallback.

### Store Install Cleanup

- Persist generated environment credentials in the Vault. Store app records keep ordinary environment values and Vault references. Resolve and register generated values at container creation, including update rollback. Before Store schema backups, move legacy values to missing Vault keys and scrub the database rows. The system backup applies the same cleanup to the private snapshot before archiving it, including when the Store has never started. Verify `TestStoreMigratesLegacyGeneratedEnvWithoutRotatingKeys`, `TestInstallRomMCreatesDatabaseCompanionNetworkAndSecrets` and `TestBackupCreateScrubsLegacyStoreDatabaseEvenBeforeStoreStartup`.

- An install records what it creates in `desktop_store_install_resources`
  (`install_journal.go`): an attempt marker, workspace dirs and generated-secret
  Vault keys that did not exist, volumes and the private network that did not
  exist, and every container it creates. A failed install removes only those;
  the journal is cleared after a successful install and on uninstall.
- The preflight runs after `prepareAutoCompanions`, before the record is saved
  and before any Docker create. A container with a target name stops the install
  (`ContainerNameConflictError`, operation `error_code`
  `container_name_in_use`, translated as `desktop.store.error_container_name_in_use`
  in all 16 Desktop locales) unless its labels are exactly this app's or
  companion's Store labels; such a leftover of an earlier attempt is removed, so
  it never blocks a retry. A blocked install removes its secrets and workspace
  dirs but no Docker resource.
- Pre-existing volumes, secrets and workspace files (an uninstall without
  `delete_data` keeps them) are reused and never removed by a failed install; do
  not turn them into a blocker, the reinstall that reuses them is a feature
  (`TestUninstallRemovesVolumesOnlyWhenRequested`).
- Before a pending schema migration, `backupBeforeMigrationLocked` requires a
  private, WAL-inclusive, synced `dbutil.BackupSQLite` copy at
  `<db>.before-install-journal.bak`. Existing copies remain; a conflict inserts
  a unique suffix before `.bak`. Fresh/current databases take no copy. Any
  backup or schema-inspection failure aborts initialization before DDL. See
  `documentation/migration-backups.md`; verify `TestStoreMigration*`.
- Installing records without an attempt marker (written before the journal)
  keep the old remove-by-record cleanup (`TestInstallReplacesFailedInstallingRecord`,
  `TestInitRecoversInterruptedInstallingOperation`). The interrupted-install
  recovery removes the journaled Docker resources in the background.
- Verify `install_journal_test.go` and `TestSoftwareStoreTranslatesStructuredOperationErrors`
  (`ui`).

### Ziro Designer

- `ziro-designer` is a creative `container-web-app`, metadata
  `store_ui=ziro-designer`, pinned image `aurago-ziro-designer:ziro-7b45970-1`,
  container port 8080. It has no volumes, workspace/socket binds or secrets;
  Store lifecycle and uninstall never own or delete its Shared projects.
- `ziro_designer_assets/AGENTS.md` owns the pinned build, static server,
  GPL source distribution and browser adapter. Publish both architectures
  through `docker-publish.yml` (`image=ziro-designer`) before catalog installation.
- The Ziro icon is an original local SVG copied to Papirus/WhiteSur; register
  its key in Desktop preferred icons and regenerate Windows XP mappings.
- Shared operations stay in the trusted Desktop wrapper and existing conditional
  file API. See `documentation/ziro-designer.md` for manual saves, partial failure,
  draft recovery, offline library limits and the real-image browser test.

## Verification

- `integration.go` owns per-app Vault settings, shared-network metadata and the
  connection/lifecycle exclusion. Install alone grants no access. DNS publishing
  is AdGuard-only, on an explicit address and exact port 53/TCP+UDP; Docker bind
  failures use normal update rollback. `delete_data` invokes owned configuration
  cleanup; ordinary uninstall retains settings. Verify `TestStoreIntegration*`.

- Desktop Store jobs inherit the Desktop revocation context. Stop remains an
  explicit cleanup action, still subject to Docker permissions. Interrupted
  pending/running operations record a bounded cleanup failure using
  `InterruptOperation`; already terminal operations cannot be overwritten.

- Run `go test ./internal/desktopstore` and the named cross-component checks in the contracts above when those paths change.

## Child DOX Index

- `ziro_designer_assets/AGENTS.md` — Offline Ziro image and document bridge.
