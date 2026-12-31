# Calendar

## Purpose

Local calendar with month, week and event views for the Desktop.

## Ownership

- Files in `ui/js/desktop/apps/`: `calendar*.js`. Styles in `ui/css/`: `desktop-app-calendar.css`.
- Related guides: `internal/planner/AGENTS.md`.
- The Calendar is three continuations inside the shared Desktop IIFE, bundled
  in this order after `core/media-keys-runtime.js`: `calendar-views.js` (date
  math, `Intl` formatting, pure HTML renderers for month grid, week/day time
  grid, agenda, mini month, sidebar agenda and skeletons), `calendar-editor.js`
  (appointment editor dialog, quick-peek popover, recurring creation, contact
  participant picker) and `calendar.js` (per-window session state, incremental
  `paintCalendar`, navigation, keyboard, drag/drop, snackbar with undo, window
  menus and cleanup). None of them is loaded lazily. Styles live in
  `ui/css/desktop-app-calendar.css`, registered for `calendar` in
  `module-loader.js`; `desktop-app-planning.css` owns only Todo and the music
  player and must not regain `.vd-calendar-*` rules.
- `calendar-views.js`, `calendar-editor.js` and `calendar.js` are the Calendar
  source of truth. `desktopMainParts` in `scripts/build-ui-bundles.js` must
  keep exactly that order, after `core/media-keys-runtime.js` and before
  `core/menus-and-routing.js`, so `renderCalendar` and its helpers stay inside
  the shared Desktop runtime closure without duplication.
- `calendar.js` / `calendar-views.js` / `calendar-editor.js` - Calendar
  session shell, pure view renderers and editor/peek continuations bundled
  inside the shared Desktop IIFE (see Local Contracts for order and behavior).
  Empty-state load failures use `desktop.load_failed`.

## Local Contracts

- The calendar grid must fit the actual window width including its command bar,
  all seven weekday columns and the hour gutter. Keep date jump and creation
  reachable in the normal and maximized mobile window.
- Calendar contracts: views are `day`, `week`, `month`, `agenda`; view,
  sidebar and completed/cancelled filters persist in localStorage
  `aurago.desktop.calendar.prefs`. Rendering is incremental per session (no
  full shell re-render); loading uses skeletons. A newer list request wins,
  and an older response does not paint. While the document is visible, the
  open calendar reloads at the same 60-second cadence as the current-time
  line. The first load error shows `desktop.load_failed` and a retry button
  only. Reschedule (drag/drop, 15-minute snap in time columns, time kept on
  month cells), status changes and deletes are optimistic with rollback and
  an inline `[data-cal-snackbar]` undo; they never call
  `showDesktopNotification`. Delete commits when the undo snack ends, and
  undo keeps the same appointment id. Overdue is server-derived: moving an
  overdue appointment into the future sends `status: 'upcoming'`. The agenda
  keeps overdue days that are before today. Reminder presets map to
  `notification_at`; enabling "wake the agent" forces a reminder. Repeat
  create sends one `appointments` array. The server inserts 1 to 30 rows in
  one transaction. A single object POST is unchanged. A read-only desktop
  disables create, drag, status and delete, and shows `desktop.cal_readonly`.
  Single-click on a day/slot opens the editor; clicking an event opens the
  peek popover inside `.vd-calendar-shell`. Keyboard: `T`/`Home` today,
  `N` new, `D`/`W`/`M`/`A` views, `/` search, arrows/PageUp/PageDown
  navigate, arrows on month cells move the roving selection, `Esc` clears
  search. Searching switches to the agenda view and restores the previous
  view when cleared. All shell clicks go through one delegated handler in
  `wireCalendarShell` that matches `data-cal-*` selectors with `closest`, so
  the shell element itself must never carry one of those attributes: the
  active view is exposed as `data-cal-mode` and `data-cal-view` belongs to
  the toolbar tabs only. The editor is appended to `document.body` as a
  modal; a document-level capture `keydown` closes it on `Escape` regardless
  of focus and is removed in `closeCalendarEditor`. Closing a window
  disposes only that session's editor. The clock popup matches the local
  calendar day. The stylesheet keeps `[hidden]` authoritative inside
  `.vd-calendar-shell`, `.vd-calendar-editor` and `.vd-calendar-peek`
  because several fields use flex/grid classes. Verify with
  `go test ./ui -run TestDesktopCalendar` (the browser flow needs
  `AURAGO_RUN_BROWSER_SMOKE=1`).

## Work Guidance

## Verification

## Child DOX Index

None.
