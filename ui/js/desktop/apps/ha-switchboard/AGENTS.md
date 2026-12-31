# HA Switchboard

## Purpose

Control selected Home Assistant switches on a walnut and silver switchboard.

## Ownership

- Files in `ui/js/desktop/apps/`: `ha-switchboard.js`. Styles in `ui/css/`: `ha-switchboard.css`.

## Local Contracts

- `ha-switchboard.js` exposes `window.HASwitchboardApp.render/dispose`. The
  scoped `css/ha-switchboard.css` retains the real shell controls and uses the
  original local walnut/three-pose silver atlas (SVG clips remove its background).
  The SVG dial shares a 240-degree scale/needle pivot and keeps labels below the
  sweep. Size-container queries shrink cabinet chrome and levers for short windows;
  a single row must fit at 1300 x 540/620/700 in every theme. Keep entity IDs in
  plaque/switch tooltips so similarly named HA entities can be distinguished.
  Use the existing admin-only `/api/desktop/home-assistant/{entities,states,switch}`
  routes and shared validated `ha_switchboard.board` setting, never browser HA
  credentials or a second connection setup; seed initial bays from the saved
  setting so offline startups keep saved switches visible and disabled until a
  live read confirms state. The native dialog searches locally,
  preserves failed-save drafts and detects changed selections before saving.
  Poll every five seconds only while visible, cancel obsolete reads, pause in
  inactive Spaces, and release requests/timers/listeners on dispose. Explicit
  on/off writes remain pending until a subsequent state read confirms the target;
  never retry a write automatically. Keep missing entities visible, escape HA
  names, respect desktop/HA read-only and service capabilities, preserve keyboard
  switches and reduced motion. Verify `TestHASwitchboardBrowser` with
  `AURAGO_RUN_BROWSER_SMOKE=1`, `TestHASwitchboardLocales`, focused backend
  `TestHASwitchboard|TestHAContext`, bundle `--check` and pinned asset validation.
  Implementation and acceptance details: `documentation/ha-switchboard-plan.md`.

## Work Guidance

## Verification

## Child DOX Index

None.
