# Game Maker Studio

## Purpose

Create and refine offline 2D and 3D browser games with an isolated AuraGo agent.

## Ownership

- Files in `ui/js/desktop/apps/`: `game-maker-*.js`. Styles in `ui/css/`: `desktop-app-game-maker-studio.css`.
- Related guides: `internal/gamemaker/AGENTS.md`.
- `game-maker-studio-api.js`, `game-maker-studio-preview.js`,
  `game-maker-studio-modals.js`, and `game-maker-studio.js` implement Game
  Maker Studio: a project library, 2D/3D creation dialog with idea chips,
  agent progress (activity, elapsed time, usage and a job feed outside both panes), result cards for ready/failed jobs,
  revision history, change requests, and a live game preview in one maximized
  desktop window.

## Local Contracts

- Studio Assets uses the compact pack index. Search all cards after a short
  debounce and render a scroll window for large grids. Keep selection outside
  the DOM. Load detailed manifests on demand and cancel pending work on close.
  Verify full-catalog scrolling and playback with TestGameMakerWorldAssetBrowser.
- Game Maker Studio previews fixed sheets, assemblies and pixel atlases in
  `game-maker-studio-assets.js`. Decode the selected clip and layers before
  advancing. Share one clock across parts, pause offscreen and resume at the
  displayed pose. Release the clock, observer and object URLs on viewer changes.
  Keep the sheet aspect ratio. Verify with `TestGameMakerWorldAssetBrowser`.
  The same browser filters audio by localized category and searches stable
  sound IDs, names and tags. Default `ui-*` selections to the `ui` event.
  Preserve up to 40 distinct sound bindings in selection snapshots and jobs.
  Stop preview playback on replacement or close. Verify with
  `GAMEMAKER_PRESENTATION_BROWSER=1` and `TestPresentationBrowser/studio`.
  `game-maker-studio-models.js` owns one disposable 3D viewer per modal,
  sharing the pinned local 0.188.0 runtime helper. Cancel pending fetches and
  release rigs, controls, shadow maps and renderer on replacement/close/dispose.
  Render only on interaction or while an animation is playing and visible.
  Selection uses up to 64 `model_asset_ids`, separate from sprite pack selection.
  Keep all labels in the sixteen desktop locales and preserve both import flows.
- Game Maker modules load in their registered API/activity/preview/modals/assets/
  shell order. Preserve per-window state, disposal, accessible controls and
  container-responsive Agent/Preview panes.
- Show the request, current activity, usage, compiler/browser diagnostics, recent
  agent images and published revision. No check quota, repair count, guided-base
  nudge, model-size admission dialog or mandatory preview visibility.
- The interactive iframe remains playable and uses sandbox="allow-scripts
  allow-pointer-lock", without allow-same-origin. Parent bridges validate the
  exact iframe, project, channel and narrowly scoped revision grants.
- Independent server screenshots are labeled Agent view, including build ID.
  Accept only same-project agent-capture URLs; keep three displayed images.
  Their lifetime and state are independent of iframe reload/visibility.
- Browser diagnostics are build-scoped. No gameplay driver or automatic visual
  review runs in the iframe. Loading settles for arbitrary HTML, without a canvas.
- The repair button submits a fixed localized request. Include actual error
  messages and paths through `preview_diagnostics` only. The browser test
  verifies the request, diagnostics and preservation of the draft text.
- Continue/stop/provider/model selection and usage remain. Provider context/output
  limits are informational; no Game Maker minimum or compact editing mode.
- Failed/cancelled jobs retain drafts and the last revision. Retry restores the
  draft; revision restore/adopt/export preserve server integrity and permissions.
- Show the stream interruption hint for `stream_idle_timeout` and legacy
  `model stream stalled` errors with a missing or `internal` code. Keep the
  technical message in details. Verify `TestGameMakerStudioLayoutBrowser`.
- Keep Voxel parent-only saved-game grants, CAS/version conflicts, flush-before-
  replacement, new-window player bridge and opaque iframe isolation. Agent-browser
  saves are temporary and never share published save credentials.
- Existing asset selections, optional framework catalogs and revision history
  remain available. Old plan records may be shown as historical data.
- For `find_assets`, show the localized library search activity without the
  brief or candidate list. Keep automatic selection optional in the Assets hint.
  Verify `TestGameMakerActivityTerminalBrowser`.
- Visible strings use game_maker.* in all 16 desktop locales. Destructive actions
  use shell dialogs. Missing modules use game_maker.modules_load_failed.
- Load the Game Maker Studio projects, conversation, events, viewport, dialogs
  and jobs modules before the shell. They share `GameMakerStudioParts`. Invalidate
  the current view on project switch or deletion. Drop stale results, including
  errors, even after reopening the same project. Resume events from the project
  cursor and prepend older messages without moving the reading position.
- `game-maker-studio.js` - Game Maker Studio shell. The shell hosts
  `[data-gm-job-feed]` directly under `[data-gm-steps]`, outside both panes.
  `GameMakerStudioActivity` paints the phase, the shared elapsed time and the
  last eight public events, and hides the feed while `.gm-build-terminal` is
  connected. Assets and Export stay visible buttons. Sources, Knowledge,
  Revisions, Code Studio, Rename and Delete live only in `.gm-more`, which
  stays visible at every width. Knowledge is enabled only when a project is
  open and `window.AuraGoLearnings` exists. The sources item stays enabled.
  Export stays disabled until the open project has a revision. Missing
  skills/revisions modals throw `game_maker.modules_load_failed`
  via `state.context.t(key)`. Exposes `window.GameMakerStudioApp`.
  Its independent Agent view has an explicit, height-bounded grid row;
  status text and thumbnails must not squeeze the live game into a narrow band.
  Verify capture retention/disposal with `TestGameMakerAgentCaptureBrowser`
  and local, channel-bound diagnostics with `TestGameMakerDiagnosticFramesBrowser`.
  The diagnostics header exposes `[data-gm-fix-diagnostics]`
  (`data-gm-action="fix_diagnostics"`, localized via `game_maker.fix_diagnostics`
  and `game_maker.fix_diagnostics_prompt`) only while `error`/`runtime`
  diagnostics exist; it respects edit/job locks, keeps `<details>` open on
  click and keeps textarea drafts. Send the fixed repair prompt and at most
  20 distinct build/runtime messages in `preview_diagnostics` within the 256 KiB
  encoded job limit. Localize API errors separately. Verify with
  `TestGameMakerDiagnosticsFixActionBrowser`.
  `scripts/test-ui-regressions.mjs` covers the three-image limit, build-scoped
  diagnostic reset, bounded local feedback, explicit change requests and optional
  asset/model selections. Interactive reload keeps build diagnostics and Agent
  view images; a new build or project resets diagnostics. Readiness accepts HTML
  without a canvas and never reports a gameplay/visual acceptance verdict.
  Replay and live job events may replace the current job only with a newer
  queued job; old terminal/preview events cannot finish a newer job. Project-only
  revision events stay valid. Verify `scripts/test-ui-regressions.mjs`.
  Every library entry carries its own `.gm-project-delete` control: a game is
  deleted from the list without opening it first, and the toolbar entry keeps
  deleting the open project. Both follow `capabilities.allow_delete`; a
  missing grant disables them with `game_maker.delete_notice` (the delete
  grant, never the read-only notice), and a finished deletion reports
  `game_maker.deleted_notice`. The control keeps the studio button frame but
  resets its padding, otherwise the generic studio button padding pushes the
  icon against the border. Verify `TestGameMakerLibraryDeleteBrowser`.

### Texts and formats

- Game Maker missing-modals throws use
  `game_maker.modules_load_failed` via `state.context.t(key)` with
  no placeholder map. Do not change `fail()` itself. Do not
  hardcode English `Game Maker Studio modules failed to load`.

### App theme bridge

- Game Maker preview checkerboard and iframe stay dark (`#0d0e14` / `#050509`);
  chrome uses `--gm-*` aliases mapped to `--vd-theme-*`. Brand purple/teal
  (`--gm-accent`, `--gm-accent-2`) and status badges stay.

## Work Guidance

## Verification

## Child DOX Index

None.
