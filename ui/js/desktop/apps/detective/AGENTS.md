# Detective

## Purpose

Research topics with cited sources and export reports as Markdown, PDF or Word.

## Ownership

- Files in `ui/js/desktop/apps/`: `detective*.js`. Styles in `ui/css/`: `desktop-app-detective.css`.
- Related guides: `internal/detective/AGENTS.md`.

## Local Contracts

- `detective-views.js` precedes `detective.js`; both use the native Desktop theme
  tokens and `desktop-app-detective.css`. Register the built-in `detective` app
  with the existing search icon. All sixteen locales use `desktop.detective_*`.
- The case view spends two bands above the report and no more: the topic, status,
  reason and case actions share the header band, the tabs and the export controls
  share the toolbar band, and the report pane owns the only scroll of the column.
  Glyphs are decorative (`aria-hidden`) and every control keeps its text label; a
  live poll rewrites a label span, never the button that carries the glyph. The
  sidebar lists the cases with a status dot and never grows a second column.
- The header band shows the spent budget as two meters — elapsed time and tool
  calls against the accepted profile — beside the status chip, the phase badge and
  the token counts. `v.progressMeters` renders them and stamps a `data-sig` of the
  four numbers; the poll replaces the meters only when that signature changes.
  The phase badge carries `data-phase` and hides itself while the phase is the
  research phase, because the status chip already says it.
- A clarification question gets its own panel inside the header band, above the
  action row: a heading, the `.dt-answer` field and a `data-do="answer"` button
  that posts the same `continue` action with the reply. An empty answer keeps the
  run waiting, marks the field with `aria-invalid` and focuses it instead of
  failing. The generic Continue action in the action row stays available.
- Without a report the report tab shows the live research state
  (`v.livePanel`): the newest activity entries and the number of recorded
  sources. It replaces the empty page, not the tabs.
- One primary action per state — Start, Continue or Finish — carries
  `.dt-btn-primary`; Deepen and Change model stay neutral, Delete is a
  `.dt-btn-danger` and is separated from the rest. The effort control keeps its
  label next to the select.
- The research form keeps **Start research** reachable: the action row is sticky
  at the bottom of the form. The automatic update settings appear only after its
  switch is on, and the form reveals the tools of the server as chips. Without a
  case the sidebar is empty and the form takes the whole width.
- The sidebar rows are reconciled in place. A poll must not replace the list
  markup, because that would drop a click that is on its way to the mouse. A
  running case carries its budget as a thin bar.
- `DetectiveApp` owns a per-window instance with cancellable polling. Disposal
  aborts that window's UI controller only; it does not stop the run. Research
  remains owned by the server. While a case is open, one refresh chain reads
  `GET …/state?after=` (live view plus new events in one round trip) and the case
  list, every 3 seconds while the case is queued, running or waiting, every 10
  seconds otherwise (`v.pollDelay`). A hidden document does no work at all; the
  `visibilitychange` listener polls once as soon as the window is visible again.
  With the research form open only the first list load happens, never a poll.
  Source text and the report render again only when that data changes. A missing
  report and `latest_revision` 0 are the same revision, so an empty report stays in
  place.
  An open source disclosure, a report text selection, scroll position, and a
  focused answer keep their text through a status-only poll. The reason
  paragraph tracks the live reason. `waiting_for_user` shows `.dt-answer` on
  the next poll and removes it when the run leaves that status; a focused
  answer keeps its text and focus while that status remains. Render evidence
  and structured report blocks as escaped text. Only HTTP(S) source links are
  clickable; private integration receipts never masquerade as website links.
  Source disclosures expose `data-id`. Activity items expose `data-event`, and a
  poll does not append an event id that is already in the list. A full load
  stores `latestSourceID` only after the loaded sources match that id, and an
  absent source list becomes an empty list so the next poll does not refetch it.
- Stop stays enabled for an active case when Detective or Virtual Desktop is
  read-only, and when the integration is enabled without a ready runner
  (`v.canStop(caps)` needs only `enabled`; Stop is a server state write). Finish,
  Start, Continue, Deepen, Delete and New stay disabled. A draft offers Start and
  the effort control, not Deepen. Continue does not post `effort`. Start and
  Deepen do. Disabled actions name their reason from `caps.block_reason`
  (`disabled`, `read_only`, `initializing`) through `desktop.detective_block_*`.
- An idle case offers **Change model** in its action row. The dialog reads the
  current case and eligible providers when opened, drops the previous model
  override when selecting a different provider, and shows that provider's
  default. Saving applies to future runs and preserves the current report view.
  Verify the provider switch and continuation in `TestDesktopDetectiveBrowser`.
- The revision selection is view state: `knownReports`/`chosenReport` in
  `detective-views.js` merge current reports, history and the pinned report, and a
  revision that is not in that set falls back to the newest one. A provisional revision (the
  partial a failed continue, deepen or update keeps) never becomes the default:
  `chosenReport` prefers the newest non-provisional revision, the selector marks it,
  and the report tab shows `desktop.detective_provisional_notice` with a button to the
  last full revision. `resetArchive()`
  clears `state.revision` (case switch, "New", and after creating a case, which also
  opens the report tab), so a stale selection can never leave the export bar without
  a report. Test it without a DOM in `scripts/test-ui-regressions.mjs`.
- Idempotency keys use `crypto.randomUUID` in a secure context and fall back to
  `crypto.getRandomValues` on a plain-HTTP LAN install (`Math.random` only without
  any crypto object), so Start/Continue never throw; the key stays under the
  server's 128-character limit.
- The case payload carries source metadata only. A source disclosure starts with a
  `<blockquote aria-busy="true">…</blockquote>` and the `toggle` listener fetches
  `GET …/source?id=` once, caches the text per case (`excerpts`, cleared by
  `resetArchive`), and fills that blockquote in place — no redraw, so the open
  disclosure and the scroll position survive. Archive pages already carry their
  excerpts and render inline.
- Export links name the revision on screen. A live poll rebuilds the export bar
  when the visible revision changes or when the revision set grows or shrinks,
  even if the chosen number stays the same. A poll that leaves both unchanged
  does not rebuild the bar. Autor
  opens a new, create-only DOCX copy. No private model continuation is returned
  to the UI.
- API refusals carry `code` in `err.body.code`; `v.errorText(tr, err)` shows
  `desktop.detective_error_<code>` and keeps the server text for an unknown code.
  `v.formats(caps)` orders the export links: with `caps.pdf_scripts === false`
  (the built-in PDF writer's truth) Word comes before PDF and the PDF link gets
  `aria-describedby` pointing at the `pdf_hint` note, so the limit is visible
  before the download fails.
- Answers and token counts are visible: `startLocked` writes an `answer` event, so the
  activity tab shows the question and the reply after the window was closed, and
  `v.tokenText(usage, tr)` renders `desktop.detective_tokens{,_in,_out,_cached}` in the
  status line, the case list total (`caseTokens`) and the automatic panel (usage of the
  last run). No pricing logic lives here; the budget tracker owns costs. Zero counts
  render nothing.
- Automatic Update settings belong to each case (also available on creation):
  integer hours/days, append/rewrite and a separate update effort. Preserve unsaved
  settings, focus, selected revision, source disclosure and scroll across polls.
  Pause remains available in readonly mode; enabling/changing settings does not.
  Show due/checked/changed times and question/error/permission status. History and
  source pages load on demand; append ancestry loads incrementally. Each export
  stays bound to the selected revision, including all its ancestor additions.
- Notifications: a published revision, `no_changes`, a question and a failed run arrive as
  a Desktop notification with `appId: "detective"` and `context.case_id`. The shell's
  `openApp` calls `window.DetectiveApp.open(existing.id, context)` (window-shell-runtime.js,
  main bundle) and `selectCase` loads that case, resets the archive and opens the report
  tab; a fresh window takes `ctx.context.case_id`/`ctx.launch.case_id`. Test:
  `TestDesktopDetectiveOpensTheNotifiedCase`.
- Accessibility: the case title is the view's `h1`, the report title `h2` and report
  blocks `h3`. Tabs are a real `role="tablist"` with `role="tab"`, `aria-selected` and
  `aria-controls="dt-panel"`; only the selected tab has `tabindex="0"`. Arrow keys, Home
  and End move/activate tabs and restore focus after the view redraw; Enter and Space use
  native button activation. The content area is the single `role="tabpanel"`. Only the
  status/phase line (`<div aria-live="polite">`) is a live region, not the whole status
  section. Deletion requires `ctx.confirmDialog`; there is no `window.confirm` fallback.
  The built-in icon stays `search`: it already denotes research, and a distinct glyph
  would need new artwork in both icon families for a cosmetic change (audit 4.23 kept
  the shared key deliberately). `TestDesktopDetectiveAccessibilityMarkers` pins all of it.
- Detective renders invalid URLs as text.

## Work Guidance

## Verification

- Verify `TestDetectiveTranslations`, `TestDesktopDetectiveBrowser` and the
  Detective config section. Backend contracts: `internal/detective/AGENTS.md`.

## Child DOX Index

None.
