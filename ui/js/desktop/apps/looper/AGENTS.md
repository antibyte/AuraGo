# Looper

## Purpose

Goal-driven agent loop: work, evaluate, optional finish, and a saved run history.

## Ownership

- Files in `ui/js/desktop/apps/`: `looper*.js`. Styles in `ui/css/`: `desktop-app-looper.css`.
- `looper.js` / `looper-monitor.js` own Looper v2 (`window.LooperApp` +
  `window.LooperMonitor`). A loop is goal + work + evaluate + optional finish.
  Visible controls are rounds (1–50), target score (50–100), stall rounds
  (0–10, 0 off), provider and model. No context mode, confidence or truncation
  UI. Layout is three columns from 820 px (list | editor | run/history) with
  one footer action bar; below that, compact tabs Setup / Run / History.
  The loop completes when the score reaches the target; evaluator `done`
  is logged only. Review is tool-free JSON against the work report; a failed
  or invalid review logs score 0 and the loop continues. Monitor shows
  `error`, a pending current step, the sparkline, timeline and last 20 saved
  runs. Status SSE
  is `/api/desktop/looper/status`; start/resume stay admin POST. Shell must
  pass `promptDialog` and `confirmDialog`. Readonly disables start/save/delete
  and form edits. Keep `desktop.looper_*` in all 16 desktop locales, including
  cost/token/duration keys shared with System World. No emoji in the app
  sources. Verify `TestDesktopLooper*`, `TestDesktopAuditedI18n*`, bundle
  `--check`, and opt-in `TestDesktopLooperBrowser`
  (`AURAGO_RUN_BROWSER_SMOKE=1`). Backend: `internal/desktop/looper*.go`,
  `internal/server/looper_service.go`, `desktop_looper_handlers.go`.
- `looper.js` / `looper-monitor.js` - Desktop Looper: goal/work/evaluate/optional
  finish. Evaluate is tool-free. A broken review records score 0 and continues.
  Work recovers from `unexpected tool-call text` when the failed step already
  produced tool output; MeshCore still fail-closes on that error. Finish format
  errors keep the completed loop status. Verify
  `go test ./internal/agent ./internal/server -run 'Looper|MinimalLoop|ParseEvaluation'`.

## Local Contracts

- `looper-monitor.js` precedes `looper.js`. The monitor owns the run view
  (`createRunView`), the log-delta merge (`mergeStatus`) and the history views;
  `looper.js` owns the form, presets, drafts and the action bar.
- `/api/desktop/looper/status` sends the whole state first and afterwards only
  log entries appended since (`logs_from` = absolute index of the first sent
  entry, `log_total`, `run_id`). A message without `logs_from` is a full
  replacement. The client merges by absolute index and never rebuilds the
  timeline: new entries are appended in place, finished rounds fold away, and
  following the newest entry stops as soon as the user scrolls up.
- While a run is active the editor is replaced by the summary card
  (`is-focus`); `Edit loop` brings the fields back and is disabled while a run
  is executing. Preset switches are blocked during a run. Unsaved edits show the
  `vd-looper-dirty` dot, are confirmed before being discarded and are kept as a
  draft in `localStorage` (`aurago.looper.draft.v1`, always wrapped in try/catch).
- A pending pause (`pause_requested`) disables the pause button and says so;
  Stop on a paused run discards it (the server files it as `stopped`). A review
  without a usable score is a `failed` evaluate entry, never score 0.
  A run that reaches its time budget parks itself with `pause_reason:
  "timeout"`; the note names the round it resumes with.
- Chart, gauge and hero use theme tokens; keep the grid rows explicit so the
  action bar cannot absorb the free row. Every new string needs all 16 locales.
- The unused run view shows the decorative transparent `img/looper-empty.png`
  illustration with the existing empty-state copy. It shares the monitor's idle
  predicate and disappears for running, paused and finished runs; keep it responsive.
- Costs come from the budget tracker's model rates (`EstimateCost`); `cost_approximate`
  marks a fallback price. Starting or resuming under an exhausted budget answers
  402 with `code: "budget_exceeded"`, and a running loop pauses itself with
  `pause_reason: "budget"`. API errors carry `code` in `err.body.code` (the shared
  `api()` helper sets no `status`), never match on the English message. A start
  while a run waits for a resume answers 409 `paused_run_exists`; a missing
  preset answers 404 `preset_not_found` and a builtin one 409 `preset_builtin`.
  The client translates each of these codes in all 16 locales.
- The active run is checkpointed to `desktop_looper_active` after every round and
  restored paused (`pause_reason: "interrupted"`) on the next start; a graceful
  shutdown keeps the checkpoint instead of filing the run as stopped. A window
  that finds an active run with an empty editor adopts `GET /api/desktop/looper/active`;
  Resume with an empty editor sends `{}` and the server uses the stored settings.
  `LooperRunner.checkpoint` only writes while the run is running or paused and shares
  `checkpointMu` with the removal in `persistFinishedRun`, so a discarded run cannot be
  brought back by a late write. `init()` waits for the first status (max 1.5 s) before
  `restoreDraft()`, otherwise a stale draft would shadow the settings of a restored run.
  A parked run keeps its checkpoint, so the server refuses another start until the run
  is resumed or stopped.
- History records keep their run settings (`config` on `GET .../runs/{id}`), which
  drive "Load into editor" and "Run again"; older records have none.
- The desktop opens a window only when a `virtual_desktop_event` arrives over SSE.
  Looper tool calls run with `looperDesktopBroker`, which forwards just those events
  and drops all other tool feedback; `open_app`/`open_widget` pass only in the finish
  step, because an early Writer window would merely be refocused there, still showing
  an old draft (`TestLooperFinishOpensTheResultInTheDesktop`). The work step gets the
  tool set without the open operations and the broker refuses an open with an error,
  so the model never gets the success of a window the run drops.

### Texts and formats

- Looper log durations use `desktop.looper_duration_ms` and
  `desktop.looper_duration_s`. Do not hardcode `ms`/`s` there. Leave Noisemaker
  `formatDuration` unchanged.
- Looper status cost and token labels use `desktop.looper_cost`,
  `desktop.looper_cost_under`, and `desktop.looper_tokens`. Sysworld
  HUD budget reuses `desktop.looper_cost` only. Do not hardcode `$` /
  `<$0.01` / `tok` there.

## Work Guidance

## Verification

- Verify `TestDesktopLooperUIContract`, `TestDesktopLooperCostI18n`,
  `TestDesktopLooperDurationI18n`, `TestDesktopLooperActionButtonsShareConsistentStyle`
  and the opt-in `TestDesktopLooperBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`).
  Backend: `internal/desktop/looper.go`, `internal/server/looper_service.go`.
- `go test ./ui/ -run TestDesktopLooper`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopLooperBrowser`

## Child DOX Index

None.
