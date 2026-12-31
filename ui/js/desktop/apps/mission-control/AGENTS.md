# Mission Control

## Purpose

Create, plan and manage agent missions with triggers and schedules.

## Ownership

- Files in `ui/js/desktop/apps/`: `mission-control*.js`. Styles in `ui/css/`: `desktop-app-mission-control.css`.

## Local Contracts

- Mission Control is a master-detail workbench composed of
  `mission-control-schedule.js` (pure cron builder/describer),
  `mission-control-triggers.js` (grouped trigger catalog, picker, config
  panel), `mission-control-menus.js` (inline SVG icons, window + context menu
  builders), `mission-control-list.js`, `mission-control-detail.js`,
  `mission-control-editor.js` and the shell `mission-control.js`. Load order in
  `module-loader.js` is helpers first, shell last; there is no modal module.
  Keep `window.MissionControlApp = { render, dispose }` and every module below
  the desktop JS line budget.
- Mission Control UI text lives under `desktop.mc_*` (all 16 locales,
  `TestDesktopMissionControlTranslationsCoverAllLocales`); trigger labels and
  hints reuse `missions.*`, with leading legacy emoji stripped through
  `MissionControlTriggers.label`. Priorities use the emoji-free
  `desktop.mc_priority_*`, never `missions.form_priority_*`. Window menus use
  `desktop.menu_file` / `desktop.menu_view`; the trigger min-interval uses
  `desktop.rel_time_seconds` with `{{count}}`. Menu `icon` values are desktop
  icon keys (mini/Papirus); the inline `ICONS` map is for in-app markup only.
- The shell persists filter/sort/list width/collapsed state under
  `aurago.desktop.mission-control.prefs`, switches to single-pane below 720 px,
  registers a `beforeClose` dirty guard through `setWindowBeforeClose`, and
  scopes document shortcuts with `isActive()`. Local running missions can be
  cancelled via `POST /api/missions/v2/{id}/cancel`; `next_run` comes from the
  mission payload. The editor re-validates live after the first failed save.
- Operator command saves use the shared confirmation dialog and localized server
  message. Submit the confirmed payload only while the same editor revision is open.
- Aggregate Stop refuses saved durable runs before any effect. In this cancel context,
  `FLOW_DURABLE_GENERATION_CONFLICT` shows `desktop.mc_error_durable_cancel`, directing the
  user through the existing EasyDrag open action to an individual generation-checked Stop.
  Never replay cancellation, show raw server text or announce a partial aggregate success.
- History `status: unknown` is an unverified current state, not Idle or Running. Do not promote
  `last_known_status` to a current claim or show stale output/error prose and elapsed duration.
  Use the neutral Unknown label; confirmed terminal history keeps its existing result/output.
- `.vd-mc [hidden]` forces `display: none` because module display rules
  otherwise beat the UA hidden default; keep the stylesheet theme-native
  (`--vd-theme-*`, `--vd-accent`) and free of dark-only literals. The colour
  reset is `.vd-mc :where(button) { color: inherit }` at (0,1,0) so
  single-class button colours (link, back, tab, quick action, danger) apply,
  while `.vd-mc button { font: inherit }` keeps (0,1,1); accent and danger
  text on buttons and links uses `--mc-accent-ink` / `--mc-danger-ink`, never
  the raw accent or `#e5484d`.

## Work Guidance

## Verification

- Verify with `go test ./ui -run 'MissionControl|RelTime'`,
  `npm run test:mission-control` (schedule, plus flow missions on a stub DOM in
  `scripts/test-mission-control-flows.mjs`), `npm run test:dashboard-cron` and
  the opt-in `TestDesktopMissionControlBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`).
- `go test ./ui/ -run 'TestDesktopMissionControl|TestMissionControlDispose'`
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopMissionControlBrowser -count=1`
- `node scripts/test-mission-control-schedule.mjs`
- `node scripts/test-mission-control-flows.mjs` (or `npm run test:mission-control` for both)
- `node scripts/test-dashboard-cronjobs.mjs` (`npm run test:dashboard-cron`)
- `go test ./ui/ -run TestDesktopRelTimeI18n`

## Child DOX Index

None.
