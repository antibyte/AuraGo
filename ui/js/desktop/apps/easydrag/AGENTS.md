# EasyDrag

## Purpose

Build automations visually: connect triggers, AI steps and integrations into flows that run as missions.

## Ownership

- Files in `ui/js/desktop/apps/`: `easydrag*.js`. Styles in `ui/css/`: `desktop-app-easydrag.css`.
- Related guides: `internal/flows/AGENTS.md`.

## Local Contracts

- `easydrag-groups.js` owns flat visual groups, their inspector and device-local collapsed/locked
  view state. Executable selection contains node IDs only. Group commands reuse model recorder,
  undo and saver; membership transfers and node deletion remove empty groups in the same command.
  Copy complete groups with remapped IDs; partial copies contain ordinary nodes. Layout locks
  constrain drag, alignment and position controls, not configuration or execution.
  Collapse retains real geometry/edges and draws boundary endpoints; Fit, minimap and outline use
  the visible presentation. Navigation expands before opening a hidden member. Run ticks patch
  affected counters through the append-only run change journal; never rebuild frames or outline.
  Invalid stored group data remains untouched behind a bounded review and explicit clear action.
  Readonly/history views can inspect, expand and lock locally, but cannot edit group metadata.
- Omitted/null groups preserve existing server metadata on ordinary draft PUT. Legacy load does
  not inject groups. Intentional removal (including acknowledged-save undo), reviewed AI document
  replacement, emergency-copy restore and conflict Keep local send explicit `[]` when group-free.
  Version restore replaces the complete document for both flow and block kinds; an old group-free
  version clears groups. Grouped export files use schema 2, group-free exports schema 1; stored
  drafts stay schema 1. Verify `test-easydrag-groups.mjs`, `test-easydrag-groups-save.mjs` and
  `TestDesktopEasyDragGroupsBrowser`, including mixed selection, local locks, collapse and readonly.
- `easydrag-batches.js` extends the existing pinned block form for `component.each`: one whole
  item goes to an explicitly selected typed input; shared bindings resolve once. Items in literal
  arrays remain data during field previews, key renames and clipboard rewrites. Only a top-level
  list expression and shared bindings use template semantics. Reuse ordinary caret/IME mappings.
  New Add/Insert operations explicitly initialize [], 100 items, concurrency 1 and stop; loading
  damaged documents never supplies missing required values. A longer list fails before any item;
  never truncate input. Pure batches run serially with retry zero and no nested batching or durable work.
  Direct JSON editing preflights 2 MiB UTF-8, 200,000 values and 64 levels; the whole document still
  obeys its existing bound. Keep invalid raw edits visible and decline actions until repaired.
  Stable `BATCH_WORK_LIMIT` issues target `max_items` with localized reduction guidance. Stop
  diagnostics parse only the exact backend index/code grammar under `FLOW_BATCH_ITEM_FAILED`,
  never user/child text, and promise no partial output. Collect output uses static list/count
  fields only; retained rows are bounded, escaped and distinct from processed totals. Missing or
  truncated records/counters remain unknown. Verify `test-easydrag-batches.mjs`, existing model/
  mapping/clipboard checks and the native batch browser journey in both themes and narrow layout.
- `easydrag-metadata.js` owns server-stored flat folders and case-sensitive tags for normal
  flows, plus version notes for flows and blocks. These resources use their own CAS revisions;
  never route metadata through the graph model, autosaver, undo or test-evidence invalidation.
  Selective library PUT omits untouched fields, preserving hidden server tags during folder moves.
  Masked notes/tags require explicit clean replacement; never submit redacted display values.
  Publish notes are atomic with a new version; same-draft repair displays the existing note and
  omits `note`. A partial publish already committed both version and note. Metadata-only
  `library`/`folders`/`version_note` broadcasts never reload editor documents or invalidate tests.
  Dialog requests are identity-bound, aborted on close/navigation and fenced against detached DOM.
  Conflict reload requires confirmation before discarding pending text. Write-403 locks writes
  and probes the same resource's GET without replay/rebase; GET-401/403 clears protected views
  and cached note previews. Successful probes preserve pending edits while scrubbing stale server
  values. UTF-8/codepoint/control checks reject broken surrogate pairs before sending.
  Home derives organization options on dataset reload, retains focused pickers during ordinary
  refresh, and immediately purges newly hidden options; saved filters never restore hidden raw
  tags into the DOM. Verify `test-easydrag-metadata.mjs` and `TestDesktopEasyDragMetadataBrowser`.
- The classic scripts (`easydrag-*.js` and `easydrag.js`) share `window.EasyDrag` and load in the
  order of `DESKTOP_APP_ASSETS.easydrag` (`core/module-loader.js`), `easydrag.js` last.
  `window.EasyDragApp = { render, open, dispose }`; `open` re-routes an existing window by
  `flowId`/`flow_id` and `runId`/`run_id`, and `{section: 'home'}` (Mission Control's New flow)
  shows the start page once the editor's `leave()` allowed it.
- `easydrag-extraction.js` owns the normal-flow selection/context command and bounded read-only
  extraction review. The server alone proves safe linear `logic.set` boundaries and transforms
  references; the UI shows selected labels/keys, typed boundaries, moved/shrunk groups and added
  graph work. Flush pending fields and CAS-save before preview. Apply uses the reviewed IDs/digest
  once, creating a published block and replacing only the parent draft atomically; it never runs
  or publishes the parent. Adopt exact acknowledged records with one recorder command and
  `saver.beginExternal`/`acknowledgeExternal`, preserving document order and Undo without another
  PUT. Undo/Redo edit the parent only; the published block remains. While Apply or reconciliation
  is uncertain, hold autosave and retain the emergency copy/proof. Never resend Apply, regenerate
  IDs, infer failure from missing records, or overwrite later local edits. Explicit recovery uses
  the existing Keep/Reload choice; a dismissed/failed choice retains the hold. Closing the review
  leaves a status/recovery banner; leaving warns even if the pre-transaction model was clean.
  Masked preview field names are bounded display text and never become bindings or Apply data.
  Verify `test-easydrag-extraction.mjs` through the canonical Node entry and the native extraction
  browser journey; inspect mobile/desktop themes and uncertain-reply recovery.
- `easydrag-blocks.js` adapts `/api/desktop/flow-blocks` to the existing editor/saver,
  with a separate paginated library, immutable version inspection, dependency review and isolated
  draft simulation. `blockId` opens a block; `{section: 'blocks'}` opens its library. Block editors
  use the trusted pure catalog and never expose Mission, activation, real run/history, AI or import.
  Publish and simulation require the exact reviewed saved revision and unchanged local model.
  Simulation is synchronous, local and unpersisted; close/cancel aborts and fences pending replies.
- `easydrag-block-fields.js` owns explicit typed boundaries and pinned `component.call` bindings.
  Preserve absent, null, false and zero separately. Required-value submission checks do not prevent
  repairing an incomplete draft. Incompatible legacy values remain visible until explicitly fixed;
  unknown bindings are removed only by an explicit action. Simulation raw JSON and aggregate data
  are preflighted before parse/clone (64 KiB, 10,000 values, 32 levels); rejected edits stay visible.
  Invalid stored boundary declarations use a bounded JSON repair view instead of coercing them
  to an empty list or rendering arbitrary rows. Only explicit Apply replaces them, as one undo;
  accept omitted bool flags as false, enforce 64 fields/32 KiB, and preserve readonly inspection.
  Child inputs resolve under the actual input key's `data` object; parent outputs are direct fields
  on the call key. Dynamic schemas come only from verified immutable server contracts, cached by
  exact block ID/revision. Metadata requests patch changed call IDs, never traverse on run ticks.
  Choosing a newer version requires contract review and one undoable Apply; publication never
  upgrades callers. Call retries stay zero: retain invalid imported counts through unrelated edits,
  and offer an explicit reset. Block editors reuse the same call picker and contract tracker;
  new choices exclude their own ID while invalid stored self-references remain visible for repair.
  Nested pure calls pin exact published versions. The backend rejects Flow-ID cycles and call
  depth over eight edges; never infer dependency validity from a locally loaded contract alone.
  Generic dependency issues remain safe; use node/field navigation only when the server supplies
  it, with local cycle/depth guidance instead of parsing free error text. Simulation retains
  bounded completed child-step evidence without creating child runs. No external steps or batching in blocks.
  Dependency owners may be flows or blocks and include indirect pins; kind published/run is the
  pin type, not the document kind or proof of a direct call. Keep deletion/upgrade wording neutral.
  Block/version/dependency lists retain cursor pagination; retained run pins are not published
  parent versions. Verify `test-easydrag-blocks.mjs` and `TestDesktopEasyDragBlocksBrowser`.
- `easydrag-child-history.js` owns one read-only invocation viewer, loaded after `testing` and
  before `runs`. Inspect from a parent step's Output pane; the same viewer works in the run
  details modal when its parent document is missing. Real requests use actual persisted
  `(run_id, child_history.parent_seq)`, never a node ID or array position. Simulation uses only
  inline `child_traces` and deduplicated `child_documents` from that response, with no run URL.
  Keep trace-local invocation IDs, parent links, item zero, call attempts and frame-local
  `{ordinal,step}` records distinct. Never merge children into the parent model, canvas or SSE.
  Trace reads are lazy and capped at 256 KiB, with local pages of 50 calls/100 records and only
  the selected bounded value rendered. Cache at most two exact block/revision/hash documents;
  requests are abortable and fenced to the current viewer/run. Read denial clears values and
  document labels; navigation, close and disposal invalidate late replies. Missing/redacted/
  oversized documents preserve recorded evidence and never fall back to today's live/draft.
  Larger or already-shortened values use whole-value omission, with no retained prefix or
  file/media preview. Show pending, incomplete, truncated, unavailable and legacy states
  truthfully; no missing record proves a skipped execution. Step times retain their existing
  node-lifetime meaning across retries. Selecting a record replaces its list/pager; Back returns
  to that list. Below 760 px use the same viewer in `core.modal`, promoting an already-open
  embedded view on resize; its original Inspector still owns navigation/disposal. Keep values,
  Back and Close visible together without scrolling past lists. Verify `test-easydrag-child-history.mjs` through the
  canonical Node entry and `TestDesktopEasyDragChildHistoryBrowser` in Standard/Fruity at
  desktop and 320/390 px. C11 durable graphs still exclude calls and batches.
- `easydrag-workspace.js` owns panel resizing, the visible step outline and path framing.
  Preferences contain only view choices in `aurago.easydrag.workspace`, never flow payloads.
  Resizers have keyboard and pointer controls. Keep the selected node visible when a panel
  opens; below 760 px retain graph/inspector turn-taking. Opening a populated flow may collapse
  the palette to preserve readable fit, but must respect an explicit preference. Outline updates
  must not add a full-document traversal to every run event.
  Resize observers schedule writes in animation frames and skip unchanged dimensions; disposal
  cancels those frames. Do not suppress browser observer-loop errors.
- Mapping has an explicit target selector. Never fall back to an arbitrary first field; preserve
  the selected field/caret and pending IME edits. Wide inspectors can show source and target
  together. Result text stays plain text and bounded; tree/table/JSON remain available.
- `easydrag-transform.js` builds up to eight registered template filters from explicit source
  and target choices. Reuse the lexer/evaluator; preserve its quoting rules, including raw CR
  and NUL field names. Mapping attributes receive original references through DOM APIs after
  parsing opaque IDs, for insert, drag and transform alike. Ignore detached/stale rows.
  Local samples have explicit provenance; absent data differs from JSON `null`. Keep sample
  edits window-local, preflight raw JSON and expansion before parsing/evaluating, bound input
  and intermediate JSON to 64 KiB and displayed output to 8 KiB. Explain preview limitations;
  date preview needs an explicit offset and timezone. Apply only the expression through the
  existing caret-aware form insertion, fenced by node, model version, target, IME and readonly
  state. End parameter coalescing around this single undo command. Closing disposes timers
  and drops sample state. Verify `test-easydrag-transform.mjs` and the native browser journey.
- Native canvas double-clicks can be retargeted by pointer capture. Re-hit-test only an exact
  canvas target; preserve port/tool/background actions and readonly inspection boundaries.
- Connection previews are SVG paths: toggle the `hidden` attribute, not the HTML-only
  `.hidden` property. `TestDesktopEasyDragConnectionPreviewBrowser` checks native pointer
  tracking, completed connections and cancelled rewires.
- Form refresh compares parameter/settings/key content, including same-object mutations. Data
  and validation-only refreshes retain existing controls, focus and caret; real content changes
  still update the form. Verify the flagship regression and Decisions browser journey.
- Recipe discovery filters by name/category and uses backend `effects_known`/`local_only`
  metadata. A nonlocal recipe does not imply a missing integration. The introductory local
  recipe provides first-success guidance without accounts, external actions or model calls.
- `easydrag-testing.js` extends the test dialog with clearly separate real/simulated execution.
  Unsaved simulation samples remain window-local; consume the synchronous isolated endpoint, never the
  real test endpoint or SSE. Label results as simulated. Refuse edited test data containing exact
  redaction/omission sentinels before real execution; ordinary text containing similar words is
  valid. An unchanged remembered sample can still use the server's authoritative data.
  Simulated FileRefs stay inert text: never open links, render media or fetch PDF thumbnails.
  Simulated failures never claim that external effects or model usage occurred.
- `easydrag-scenarios.js` owns structured sample fields, private scenario selection and result
  assertions. Stored snapshots are read-only in the client: replay sends only ID/version and
  draft revision; rename sends only the new name/version. Never resubmit scrubbed display data.
  Nested JSON survives simple-field edits; invalid numeric input blocks actions instead of
  using the previous JSON. Stale snapshots require a new scenario. Late responses and disposal
  cannot apply another selection. The private scenario store is separate from flow exports.
- `easydrag-authoring.js` owns goal-only AI proposal review. New-flow proposals create nothing
  before Apply; existing-flow proposals are revision/model-version-bound and apply as one undo
  operation. Never send current drafts, run records, fixtures or Vault data to this endpoint.
  Applying does not publish, activate or execute. Unavailable AI retains manual authoring.
- Run history supports explicit refresh and older retained pages, deduplicates run IDs, and
  searches the loaded rows only. Completed results expose a timeline and failure context without
  repainting it on every live event. Semantic publish review shows bounded before/after changes
  and exact-draft test evidence; a later edit invalidates that evidence. Unknown and omitted
  values remain visible as such. Tests and simulations never silently activate a paused flow.
- `easydrag-durable.js` validates bounded observed capability and checkpoint metadata; it owns
  no execution state. Abortable run-metadata reads have a 15-second deadline; their coalescing
  and visible-window polling lifecycle live here, while snapshot adoption remains in `runs.js`.
  The descriptor `logic.durable_wait` stays known while boot-disabled;
  separate no-store runtime reads gate current selection/admission after live disable. Processing
  remains opt-in and default-off. No checkpoint values/ciphertext, new credentials or automatic
  activation enter the UI. `runs.js` retains one run identity, authoritative committed snapshots,
  existing SSE cursors and old-source fences. Only an explicitly followed active durable run
  persists its `run_id` in window context; restore opens its exact stored RunView, never paints
  over a newer draft. Waiting/blocked are nonterminal metadata, and a nonterminal end/read never
  announces completion. Only visible durable work polls at a bounded cadence, not on every step.
  Stop requires observed generation/cancel_available and the existing administrator/Origin Stop
  exception. Accepted or uncertain Stop is not a terminal result; stale generations refresh
  without mutation replay. Incompatible legacy checkpoints can outlive terminal markerless runs:
  retain their original result, show checkpoint cleanup separately, and preserve known identity
  as unknown during storage diagnosis errors. Read-authority loss clears protected run data.
  Mission history labels Waiting separately; mission tile/activity counters retain their existing
  contract. This initial pure mode promises no completion follow-ups, JSON run-count increment
  or child invocation history. Verify `test-easydrag-durable.mjs`, Config/Mission Control cases
  and the durable browser journeys; all16 locale families and chapter24 EN/DE stay aligned.
- `easydrag-compare.js` compares completed retained runs from the loaded, filtered history.
  Match exact run/flow identities, fence late replies and close its dialog with the editor.
  Compare resolved `params`, outputs and branch/status metadata with bounded work; redacted,
  truncated or omitted values never prove equality. Diagnostic downloads include only whitelisted
  technical metadata, excluding names, documents, payloads and message text. Verify
  `scripts/test-easydrag-compare.mjs` and the history journey.
- Pure modules (template, model, geometry, start-page preview, shortcut table) run in Node; the
  template filters mirror `internal/flows`. Empty-separator split counts Unicode code points
  against its part limit; trim uses Go's whitespace set and preserves U+FEFF. Keep the matching
  Go/JS boundary cases; remaining preview differences are documented beside the filter catalog.
  Template errors keep Go's English message (the parity
  checks compare it) and carry `err.code` (`TPL_*`, `tplError`) with `err.params` ({name},
  {text}); the field preview shows `easydrag.ui.tpl_error_*` (`TPL_ERRORS` in
  `easydrag-forms.js`), an error without a known code the generic error, never the message. Every model command is one undo step. Pans and zooms
  change only `ed.view`, stored per flow on the device (`aurago.easydrag.view.<id>`): the model
  has no viewport command, so they never bump `model.version`, save, or count as unpublished
  changes; a document's own `viewport` (old drafts, imports) is kept as it came and not read.
- `easydrag-canvas.js` draws the world, dot grid and minimap in one animation frame. Keep the
  minimap layers and visible bounds keyed to model identity, document version and group view.
  Panning beyond the flow changes the map scale without scanning steps or rebuilding SVG.
  Verify `TestDesktopEasyDragPanBrowser` and `node scripts/test-easydrag-render-baseline.mjs`.
- State words match Mission Control and the missions page: `state_draft` reads "Not published yet"
  (never published), `state_inactive` and `home_filter_inactive` read "Paused" (published,
  switched off; the filter lists only those). "Draft" is the editable version. The MC hint
  `desktop.mc_flow_cancel_in_easydrag` uses EasyDrag's Stop.
- The editor follows `flows_changed` for its flow (`flow_id`): `enabled`/`published` re-read the
  record (`refreshRecord`: chip, Active switch, Run now), `deleted` goes home with a notice
  (`goneElsewhere`). An event without an id and reason `deleted` or `enabled` is "maybe mine": the
  record is read again and `FLOW_NOT_FOUND` means deleted. Every delete (editor, start-page card,
  elsewhere, a broadcast on the start page) calls `core.forgetFlow(id)`, which drops the five
  per-flow keys (`core.FLOW_KEYS`: emergency copy, view, effects-ok, test-trigger, group-view).
- `flows_changed` with reason `checked` (no flow id) follows the server's start-up check: the start page reloads and
  the editor re-reads its record. `live_issues` shows `state_live_outdated` (`.ed-chip--risk`, `live_outdated_hint`
  as title and `.ed-sr-only` text) on the card and in the header, the latter only while `ed.flow.live_revision` is
  the revision the issues came with; `timers_running: false` shows the `timers_stopped_*` banner (`.ed-home-stale`
  look) on the start page and a `.ed-chip--warn` in the header.
- The key-value editor (`ED.fields.keyValue`) compares trimmed keys; while two rows share one it emits nothing and
  marks them `aria-invalid` with `aria-describedby` on its one `[data-ed-kv-error]` message. An unedited value keeps
  its JSON type (an object is cloned); an edited value is the field's text.
- Below 900 px (`@container`) the header hides the text of Stop and of the Active switch, visually
  only (the `.ed-sr-only` pattern, not `display: none`). Both carry the same words as `aria-label`
  and `title`, so the visible label is part of the name; Stop's name follows its text to "Stopping…"
  (`setStopPending`). A new header button that loses its text needs the same.
- Every menu entry, card tool, header button and registry shortcut goes through the action
  registry (`easydrag-actions.js`, `ED.actions`, W1b): one row per action (label key, icon, glyph,
  shortcut, scope, risk, shared checks), the owning module binds it with `ED.actions.bind(id, impl,
  host)`, and `items`, `button`, `run` and `key` render or run it. A check that fails gives one fixed
  reason (`easydrag.ui.reason_*`), drawn as `disabledHint` in menus and as title plus
  `aria-description` on `aria-disabled` buttons; Run now of a paused flow says `reason_paused`, and a
  stale click gets the server's 409 `FLOW_DISABLED`. `TestEasyDragMenusUseTheActionRegistry` fails on
  a menu entry with its own label or shortcut. `ED.actions.display` alone spells a shortcut for the
  reader (⌘ and ⇧ on macOS, localized key names such as "Strg", "Umschalt", "Entf"); no surface
  translates keys itself.
- Undo affordances live in `easydrag-history.js` (`ED.history.create(ed, {host, toastHost, undo, redo, focusCanvas})`): the header group `[data-ed-history-host]` holds Undo/Redo (`data-ed-history`, `aria-disabled`, never `disabled`, hidden on a read-only desktop) and `.ed-toast` offers Undo after `interact.removeSteps` emits `steps-deleted` ({names}); the toast is no live region (the canvas announced the delete), closes after 8 s or on any other model change, and its Undo acts only on the version right after the delete. No delete confirmation.
- The header row (W1c): Back, the name and the pill (`[data-ed-pill]`, easydrag-pill.js) on the left; on the right a group of the Stop slot (`[data-ed-stop-slot]`, fixed width), Test, Publish, Undo, Redo and ⋯ (8 controls at most; `TestEasyDragControlBudgetsBrowser` counts the state with Publish). Publish ("Veröffentlichen · N Änderungen", plural key `publish_with_changes`) stays in place whenever there is something to publish and is hidden only on a clean live flow or read-only; `[data-ed-primary]` (the filled look) sits on Test until `ED.flowState.isTested` says the exact draft passed, then on Publish (`ED.pill.primaryOf`). Nothing in the header may move when a run starts or ends (`TestEasyDragStopPositions*Browser`). The pill says one thing in a fixed order (a run, a past run, a problem, a pause, the version) and stays at every width, cutting its text with an ellipsis. Its popover (`ED.kit.popover`) holds Active, the next run, Run now, Runs and the action that finishes a partial publish; its entries are `[data-ed-pop]` and run through the action registry. The server's facts (`next_run`, `tested`, `changes`) sit on `ed.flow` (easydrag-flow-state.js): taken from the GET, from every save answer and from every re-read; the popover reads the flow again when it opens. A skipped Run now (202 `{status: "skipped"}`) notifies `run_now_skipped`. The run view hides the revision line and a "Saved" chip; other save states explicitly say they belong to the draft, retaining the same saver and all failure warnings. Its banner offers `rerun-viewed` (Test again with this data: the run's `trigger_data` prefills the test dialog, which still lists effects and asks; nothing is remembered unless ticked). `canRerun` hides that button for stub trigger data (the store keeps oversized data as `{_preview}` or `{_preview: "", _omitted}`: a test would run real effects on the stub) and while a run is going (the viewed run is active, or a live run is parked: `runs.hasParked()`); a click that still finds a run going keeps the run view and notifies `run_going`. `GET runs/{id}?include=doc` without `doc` carries `doc_missing` (`version_pruned` shows `run_view_pruned`).
- The one Stop (W1c): `ED.runStop` (easydrag-run-stop.js: `focusRun`, `paint`, `sync`) paints the header's `[data-ed-cmd="cancel"]` in `[data-ed-stop-slot]` (10.5rem, never resized) for the run in focus: the viewed run while it can be stopped (a durable one by its checkpoint's `cancel_available`), else the editor's own run, also the one parked behind a past run. The run banner and the runs list have no Stop. Pending reads "Wird gestoppt…" with `aria-busy` (the registry adds `aria-disabled`), never `disabled`; when the Stop goes away under the focus, the focus moves to "Zurück zum Entwurf" or the canvas.
- Quick-add (W1c): the header "Schritte nach: X" / "Einfügen nach: X" (`.ed-quick-head`) and at most 5 suggestions (`[data-ed-quick-suggested]`): own history first (localStorage `aurago.easydrag.after`, `{sourceType: {type: count}}`, 8 types per source with the type just used always kept, 40 sources), then the catalog's curated `suggest`; never the source's own type. "Alle anzeigen" (`[data-ed-quick-all]`, Tab from the search) opens the palette scoped to the source over the bus event `palette-scope` (banner `[data-ed-palette-scope]` with Cancel). While scoped, Enter adds the first match that `fits` (no trigger, an input, an output on a wire), a step that does not fit keeps the scope and says why, one add or a drop ends it, and the focus goes back through the opener's `restoreFocus`.
- The JSON editor (`fields.jsonEditor`) keeps `aria-invalid` live on every input but writes the `role="alert"` text only when the error appears and never rewrites identical text (a screen reader would read it on every keystroke); change and blur announce a standing error afresh.
- The editor builds in two steps: `create` makes the shell and `build(app, loaded, opts, guard)` fills it. A build aborted by a dispose, a failure or a newer open cleans up what it made so far.
- Run events repaint in place without markup: `runs.js` logs touched steps in `ed.run.changes`, the canvas (`paintCard`) and wires (`onRun`, `syncPill`) follow that log; a new run object repaints all states. `ed.renderStats` ({cards, paints, wires}) is guarded by the b5 F6 check (300 steps, 1000 events: no card render). `model.incoming/outgoing/edge` use an adjacency index rebuilt on `docGen` and return copies.
- Storage: the clipboard fragment is stored as `{at, frag}` and expires after 24 h (unstamped counts as expired); refused emergency writes back off 0.5 to 8 s and stop after 6 (flushCopy/flush/dispose still write); the port tip is shown until `aurago.easydrag.hint.ports`. Quick-add chooses on `click` (a press only keeps focus).
- DOM modules get the editor state `ed` and talk over `ed.bus`, never through other modules'
  DOM. Focus moves synchronously when a popover or dialog opens; `.ed-app [hidden]` forces
  `display: none`. `ED.canvas.portLabel(t, node, port)` is the one port label. An edge whose
  source port the step does not have is drawn dashed under the card (`.ed-edge.is-broken`)
  and stays selectable; a missing step draws nothing. The server still reports
  `EDGE_PORT_INVALID`.
- `ai.decision` uses `dynamic_outputs: "decision_choices"`: route ports are keyed by stable
  option ID (`choice_<id>`) and move with their option; evaluate ports stay `out`/`uncertain`.
  Keep `model.outputs` and `canvas.portLabel` in sync, and never key a choice wire by its row
  number. The nested question and image-reference forms preserve order, stable IDs, templates
  for instructions/media references, and the server caps; the JSON state field can switch to a
  template. Its detail error-policy picker follows `error_modes` from the catalog.
  Converting `score` to `choice` removes option values while retaining IDs, labels and wires.
- The step inspector (`ED.detail`, `.ed-detail`, `role="region"`) is a non-modal pane appended to
  `.ed-body`. It is not portaled, not `aria-modal`, and has no focus trap or outside-click close.
  Input, Parameters and Output are tabs at every width. Below 760 px (`PANE_BREAK`, class
  `is-inspector`) the graph and the inspector take turns. EasyDrag is not a mobile wide window.
  `appWindowMinSize` is 360×480. The responsive check also uses a 320 px viewport. Supported
  appearances there are Standard, Fruity light and Fruity dark. There is no Standard-light theme.
- Inspector modules: `easydrag-inspector-layout.js` (head, tab row, marks, the two sections
  "Einstellungen" and "Notiz" under the fields, narrow layout), `easydrag-detail.js` (content and
  events), `easydrag-inspector-settings.js` (settings and connections) and `easydrag-output.js`.
  The last is the one output view: `ED.output.mount(ed, host)` then `show({node, step, simulation})`;
  every surface that shows step output mounts it, so bounds, inert simulation data and the
  `/files/`-only rule stay the same. The section heads carry `data-ed-pane` and are bound by the
  inspector (`head.edBound`). A problem param `settings:key` or `on_error` opens Einstellungen.
- Inspector large view (`[data-ed-detail-wide]`, from 1024 px of editor width): Eingabe, Parameter
  and Ausgabe stand side by side over rail, palette and canvas. The covered parts are `inert`;
  Escape and the Connections "Insert" button leave the view first; `frame.dispose()` gives the parts
  back before `detail-closed`. The canvas keeps its size.
- Opening the inspector focuses the inspector itself (step name as accessible name), never the
  name field; F2 or a click renames. The focus hairline shows only when a key brought the user
  (`is-kbd`; `:focus-visible` cannot tell after a scripted focus). A `sensitive_sink` field shows the
  `shield` mark with `field_sink_hint`, not a text character.
- Under a coarse pointer and below 480 px of panel width (`is-snug`) the head tile gives its room to the name.
- The inspector head draws its icon buttons 28 px wide so a normal step name stays whole at 400 px.
  "Test this step" shows its full words, then `detail_test_short`, then the icon; the short word
  must be part of the full one in every language (label in name).
- The settings section of the inspector ends with Connections (`[data-ed-connections]`, `renderConnections`
  in `easydrag-inspector-settings.js`): the step's incoming wires first, then the outgoing ones, each as "From/To
  {step}" with the port the wire leaves (`ED.canvas.portLabel`). It is the keyboard way to what the
  canvas shows on wire hover only: Remove (`core.removeConnection`) and Insert a step (the same
  quick-add as the wire's insert button, `ED.palette.requestInsert`, which takes a `restoreFocus`
  callback so the focus returns to the row, not the canvas). Both buttons name both ends in
  `aria-label`. A read-only desktop and the run view list the wires without buttons. The list redraws
  on every model change while the section is open (a signature of the rows keeps typing from
  redrawing it), also for an undo that touches no step; a redraw keeps the focus in the list (same wire,
  else the row now at that place, else the heading `[data-ed-conns-title]`).
- Keyboard model of the canvas: Tab, Space and Enter keep ordinary control behavior, so the canvas
  is not a focus trap and Tab does not add a step. The canvas is one tab stop and the zoom bar
  follows. With five steps and no selection the browser smoke test counts five stops (canvas plus
  four zoom buttons). A selected card's six tools join that order (`syncTools`; `tabindex="-1"`
  otherwise), eleven stops, and `.ed-node:focus-within` shows a focused tool's toolbar even on an
  unselected card. Arrow keys move the selection (announced through `core.announcer`). Enter opens
  the inspector. Delete/Backspace, D and Ctrl+D act on the selection. C opens the connect picker.
  Card tools are Add, Connect, Test step, Disable, Duplicate and Delete. Add, a port's Add button
  and a wire dropped in empty space open quick-add; Add uses the first outgoing port. Tapping a
  port without dragging opens the picker with that side and port fixed, without changing the
  document or undo/redo history. The picker lists every compatible endpoint and does not guess a side. Ctrl+K, with exactly
  one selected step that has an outgoing port and while the draft can change, opens quick-add
  already wired from that first outgoing port. Otherwise Ctrl+K focuses palette search. It does
  nothing in the run view, and it does not run when a pending field flush fails. Run events and
  hints change badges, run status and the error box in place (`paintState`); markup, tools
  included, is rebuilt only when the step itself changes, so a focused tool keeps focus during a
  run. A rebuild hands that focus to the new button with the same `data-ed-node-tool` while the
  card is selected, else to the canvas. D, Ctrl+D and Del remain keys; Test step is also in the
  inspector (Enter). The screen-reader step list (`.ed-node-list` in `section.ed-node-region`, `canvas.listRegion`,
  appended to `.ed-body` beside the canvas: `role="application"` would keep browse mode out of it) duplicates
  the arrow keys, so its buttons are `tabindex="-1"`. User actions are announced in the canvas's live region
  (`canvas.announce`, `ed.announce`, `core.say`; WCAG 4.1.3): steps added (palette, quick-add,
  paste, duplicate), deleted, turned off or on, moved by Shift+Arrow (one text 500 ms after the last
  key, never for a pointer drag), undo and redo (only when there was something to undo), a removed
  connection (wire button, Delete, inspector), a started test or live run and each step that fails
  during a live run (once per step). One step gives its name, several the count, as separate keys
  (`announce_*_one` takes {name}, `announce_*_many` {count}: languages count differently). Not
  announced: autosave (the save chip has its own live region), a cut (its copy says "Copied"), the
  inspector's switch for a step turned off (a switch speaks its own state), steps that went well.
  Do not add announcements to the model's change descriptor; announce from the user-action site.
  Accessibility acceptance requires screen-reader and user
  task checks, not screenshots alone. The minimap patches selection and run status on existing
  rects (`minimapMarks` / `selectionTick`) without rebuilding geometry. Performance acceptance
  requires measured p95 interaction latency at most 100 ms with the hardware, browser and
  document size recorded. Screen changes move the focus: leaving
  the run view to the canvas, the start page to New flow and then to the card of the flow just
  left (not for Mission Control's New flow or the templates link), the shell's error card to Retry.
- Home's Cards and Compact list reuse the same flow identities and actions. Device-local
  `aurago.easydrag.library` contains only view mode, favorite IDs (up to 1000) and named filters
  (up to 20; name 80 characters, query 4000; status/sort/favorites). Never store graph, run or
  sample payloads there. Normalize the preference allowlist, merge current storage before edits,
  and report refused storage as window-only choices. A disposed home releases its module-local
  change subscription; sibling windows share `core.emitter`, separate tabs follow `storage`.
  List/session access loss hides these controls without rewriting their stored choices. Verify
  `test-easydrag-library.mjs` and the library/phone paths in `TestDesktopEasyDragUXBrowser`.
- Home has four list states. A successful list shows the cards. A later refresh failure keeps that
  list in memory only, shows the stale banner, and turns creates off until retry (`staleError`).
  An empty successful list offers templates, New and Import. The first load, `FLOWS_DISABLED`, or
  auth loss (`authLoss`: every 401 and 403, plus `unauthorized`, `forbidden`, `permission_denied` and `desktop_scope_required`; not `desktop_readonly`) replaces
  the grid and does not keep protected cards; auth loss also clears templates. Nothing for those
  failures is written to storage. Create, import, duplicate, delete, toggle and run follow
  `createOff`. Opening a flow stays available when the list is only read-only.
- The home library's pause selection is temporary, explicit and limited to 50 published normal
  flows. It is never stored with library preferences; changing the query, filter or folder clears
  it. A flow that becomes hidden or unpublished after a live preference/list refresh is pruned
  before a new review. Review uses only `GET /api/desktop/flows/{id}/enabled` and freezes as candidates only the
  flows observed `enabled`. The user must confirm before any write. Execution serially rechecks
  each frozen candidate, sends one `POST {enabled:false}` at most, then makes exactly one status
  readback even when the write reply is lost. Never retry an uncertain write. Acknowledged write
  plus observed `disabled` is “Pause confirmed”; a failed or lost write plus observed `disabled`
  is “Currently paused; saving unconfirmed”. Both describe observation, not proof of causation.
  Missing, mismatch, already-disabled and unavailable states are shown per flow; auth/read-only
  loss, a failed write, any unresolved post-write status (including missing or mismatched ownership), cancellation or the 120-second operation
  deadline stop remaining writes and keep every target result. Review is capped at 60 seconds;
  individual requests at 8 seconds. Closing stops unsent work and fences late painting; teardown
  aborts outstanding requests. This operation only pauses future admission/recovery; accepted runs
  can continue and completed actions are not undone. The house modal keeps Cancel enabled while a
  write is in flight. Once the queue settles, refresh the home list once. When that refresh hides
  the Review control that opened the result, closing the dialog restores focus to library search.
  Verify `test-easydrag-library.mjs` and
  `TestDesktopEasyDragLibraryPauseBrowser` in Standard dark and Fruity light/dark, including 320/390
  pixel layouts, keyboard confirmation, cancellation during a held write, mixed outcomes and the
  long save-uncertain result.
  At widths up to 460px, review/result rows stack the name above a left-aligned full-width status.
  Final results lead with the summary and target rows; the repeated lifecycle intro stays in review
  and progress views.
- `easydrag-library-pause.js` owns the pause request timeout/deadline, authority classification,
  sequential precheck/write/readback queue, and per-target outcomes (`ED.libraryPause`). It loads
  immediately before `easydrag-home.js`, which owns selection and modal composition; keep the
  1,100-line home-module limit. The home module exposes `pauseOps` as a test seam. The canonical UI
  module list and every Node/browser fixture loader must retain this dependency order.
- `easydrag-pack.js` owns the bounded local-pack reader/review/import/reconciliation and attachment
  export. The loader places it after `easydrag-library-pause.js` and before `easydrag-home.js`;
  preserve that order and the 1,100-line home-module limit. The home page keeps plain v1/v2 flow
  import/export as separate actions. A `.easydrag-pack.json` suffix or exact format marker enters the
  pack path; recognized malformed/unsupported packs never fall through to legacy flow creation.
  Preview is read-only and shows the flow, each source block/revision and one escaped, bounded
  document at a time, with clear truncation. Require explicit Import to create a new inactive draft.
  Only an `applied` acknowledgement or matching read-only reconciliation can show Open draft;
  never auto-open, retry Import, publish or run. An ambiguous Import retains its proposal and
  compact local pin expectations in window memory keyed to the live app instance, not pack documents;
  closing the Desktop window or reloading the page releases that state. It offers read-only status checks. Closing aborts/fences UI work but cannot undo a
  server mutation that already completed. If status remains unconfirmed, a second explicit finish
  confirmation clears only the local proposal; it does not alter server state. Tell the user to
  inspect the flow library and Mission Control before importing another pack. Editor export flushes
  and validates pending edits, fetches one bounded attachment, then checks the exported source
  revision and unchanged model before download. Verify `test-easydrag-pack.mjs` and
  `TestDesktopEasyDragPackBrowser` at desktop and 320/390 px in Standard dark and Fruity light/dark,
  including hostile literal text, preview-only behavior, one Import, uncertain reconciliation,
  close fencing, pending-save export and unchanged legacy journeys.
- Strings: `easydrag.ui.*`, `easydrag.decision.*`, `easydrag.availability.*` in
  `ui/lang/easydrag/<16>.json` (shared with the server's catalog keys); built keys (`core.tr`)
  belong to a family of `TestEasyDragUIKeysExistInAllLocales`.
- `createApi` (`easydrag-core.js`) errors carry `err.body.code`, shown as
  `easydrag.ui.error_<code>`. SSE (`/runs/{id}/events?after=<seq>`) is idempotent and
  reconnects at once on `event: resync`. Only `FLOWS_DISABLED` (flows switched off) gets the
  lock card with "Open settings" (`easydrag.js` `showError`, the start page's `errorCard`); the
  other 503 codes (`FLOW_MISSION_CONTROL_UNAVAILABLE`, `FLOW_RUNNER_STOPPED`,
  `FLOW_VAULT_UNAVAILABLE`, `FLOW_REQUEST_CANCELLED`) show their own sentence with Try again
  (`a1008` checks in `scripts/test-easydrag-extra5.mjs`).
- Pure test scope/effect analysis lives in `testing.js`, loaded before `runs.js`; the public
  `ED.runs.effects`/`unknownEffects`/`triggers` entry points remain thin deferred delegates.
- Test effects (`ED.runs.effects`): each step that runs counts with its catalog effects (default
  params) and those of its real params from `GET publish-preview` (`CollectEffects`). Without
  the preview, or with a running step whose catalog entry is risky without effects (a failed
  effects hook), the dialog says so and never starts silently; an edit after the flush is checked
  again before Run. Run confirms the effects shown (`ed.effectsConfirmed`; with "Don't ask again"
  also `aurago.easydrag.effects-ok.<id>`) only once the test POST succeeded: a refused or failed
  test confirms nothing and the next attempt asks again (`a1008` checks in
  `scripts/test-easydrag-extra6.mjs`). The dialog warns that those effects are real
  (`easydrag.ui.effects_real_stop`). Stopping does not roll back steps that already ran. A step
  test counts what the engine runs (`engine_state.go` `run`, `fireTrigger`, `collectReady`); keep
  the two in step.
- `startTest` and `runLive` return without posting while the start dialog is open (`starting`),
  a start POST is in flight (`startPost`), or `isRunning()` (a live run in this editor, not a
  run view and not a stream that was given up). `trackStart` returns that in-flight promise
  instead of posting again. An uncertain result is not sent again. Autosave timing is unchanged.
- Runs that have not ended (`ED.runs.isActive`) get Stop in the drawer and the run-view banner
  (`runs.stopRun`: any run but a test asks first, 409 `FLOW_RUN_FINISHED` refreshes quietly, a
  run no stream here shows is asked for after 1 to 16 s); `run_finished` refreshes both
  (`runs.runFinished`: 250 ms, at most 1 s). The drawer (`aside.ed-drawer`) is appended to
  `.ed-body`, below the header and the run-view banner. The secret field deletes the chosen
  secret and warns with `used_by`.
- Saver: 1 s after the last change; network errors, 5xx, 429 and `FLOWS_DISABLED` go `offline`
  (retry 5 s, doubling to 60 s), `PERMANENT_CODES` and a 4xx without a code go `failed` (a retry
  button), `FLOW_INVALID` waits for the next change. The emergency copy is written at most once
  per 500 ms while changes keep coming (a drag); a held-back change is written by a later change,
  `saver.flushCopy()` (the interact bus event `gesture-end`, `pagehide`, a `visibilitychange`
  to hidden), the next save, `flush()`, `dispose()`, and at the latest by a trailing write
  500 ms later, so a crash loses less than 500 ms; never once the draft is saved. A failed
  `storage.set` leaves the copy pending (`copyPending` stays, `copyAt` does not move) so those
  same paths try again. `dispose` writes before it marks itself disposed when the model is newer
  than the saved version, including while an older save is still in flight. A refused write on
  dispose is tried once more immediately and arms no timer; a timer already waiting is cleared
  with the saver. Model change
  sets and `model.node` look ids up in Maps (`node` rebuilds its Map after each write of the
  node list); `test-easydrag-extra5.mjs` guards a 200-step drag and the 100-to-400-step scaling.
- Run view: `ed.model` is the stored run's document there, `ed.draftModel` always the draft. A
  dropped duplicate step is announced once, on the draft model only, with the existing
  `easydrag.ui.issue_node_id_duplicate` (also after a restore). The
  hints (`publish.refreshIssues`) validate the draft, wait while the run view shows and run again
  on exit; a live run that starts meanwhile is parked (`runs.attach`) and followed on exit. The
  issues foot button is `aria-disabled` in the run view and `openIssues` returns at once there;
  leaving the view renders the button again so it works.
- Dialog holds (`holdAction`, a 429's Retry-After) are kept per button and end when the dialog
  closes; a tree drag's document listeners (`dragend`, `drop`) end with the drag or the next one.
- `flushPendingEdits` runs before save, test, publish, switching steps, the run view and leave.
  It writes the debounced note, calls `form.flush()`, and commits the settings data name. Template
  `flush` writes the open edit and leaves the caret, suggestion list and `is-editing` in place;
  it returns false while an IME composition owns the text. `form.flush` also calls native
  `edCommit` on plain, number and JSON controls, including fields nested in the form. Nested
  decision inputs that have no `edCommit` commit on change, and only the focused one is flushed
  this way. Invalid JSON, a number outside its range, an IME composition, or a data name the
  model refuses stays in the control and blocks the action. The typed text is not replaced.
- A window menu entry the desktop dispatches carries the canonical `shortcut` ("Ctrl+S") plus the
  drawn `shortcutHint` ("Strg+S"); the desktop draws the hint when both are set. The shell
  dispatches a `shortcut` item before the editor sees the key, an entry with only a `shortcutHint`
  ("?") is only drawn. Mod+S is always prevented in the editor. It saves only when no real EasyDrag
  dialog (`.ed-modal-backdrop`) and no `.vd-context-menu` is open. The inspector is not that dialog:
  Ctrl+S, Ctrl+Enter and Ctrl+K still run. `unlessModal` waits for a real dialog or a context menu.
  `unlessOverlay` also waits for quick-add and the restore offer. Under a real dialog, Ctrl+Enter,
  Ctrl+K and Ctrl+F are prevented (the browser would take Ctrl+K to the address bar). Text fields
  keep native undo and IME. The start page disables New and Import while `createOff` is true
  (read-only desktop, `FLOWS_DISABLED`, a stale list, or a lost session). Reload stays enabled. A
  later list that succeeds enables New and Import again unless the desktop is read-only.
- `editor.leave()` aborts a drag, runs `flushPendingEdits` (false keeps the editor open),
  flushes the saver and shares one in-flight promise. `pagehide` and a hidden page flush a
  pending note before the emergency copy. Sessions
  and notification contexts keep `flowId` only when it matches `^flow_[a-z0-9]{10}$`.
- `easydrag-approvals.js` owns the bounded inbox and exact RunView review. The list and detail
  are GET-only; review fields are the direct gate DTO plus nested `review`. Validate the fixed
  state/reason set, server identifier/name bounds and complete review limits before display.
  Opening, refreshing and uncertainty recovery never decide. Approve/Reject require a separate
  explicit confirmation and one session-only POST; after a lost reply, offer GET status checks
  only. Bind late reads and acknowledgements to the exact editor, RunView, flow, run and revision;
  after POST also require the submitted gate, node, owner, generation and digest identity. A
  mismatch stays uncertain with decisions disabled. Historical terminal runs retain a valid gate
  route only when durable state matches the run result and cancellation is unavailable; reopening
  shows decision metadata without retained review data. Defer focus to the enabled status button.
  Close reviews on RunView replacement or exit. Keep the modal header and footer inside app content
  bounds on short viewports, stack title/state on narrow screens, and let the complete summary/data
  scroll as escaped text; never truncate it or enable decisions when the review is incomplete.
  Localize the server-derived `local_admin` actor and keep login-disabled distinct from a missing
  session. Verify `node scripts/test-easydrag-approvals.mjs` and the combined
  `TestDesktopEasyDragApprovalBrowser` journey in Standard dark and Fruity light/dark at 320/390 px.
- Opening: a stored view `{cx, cy, zoom}` per flow (editors wider than 560 px), else the readable
  fit (zoom ≥ 0.8, trigger first); below zoom 0.7 cards show labels only. Under 900 px the
  palette floats over the canvas; the run view keeps it hidden and inert. Do not add a portal
  or a pinned wide window for this layout.
- Other surfaces: Mission Control (`MissionControlTriggers.isFlow`/`isUnpublishedFlow`/
  `upcomingRun`), `ui/js/missions/main.js`, `ui/cfg/flows.js` and the dashboard's cron list
  (`managed_by: easydrag`). User docs: manual chapter 24.

### Editor and run stream

- Palette and quick-add search normalize internal step/operation IDs and match translated choices,
  visible node names, localized tool aliases, virtual-desktop tool-family aliases and operation-level
  aliases from all sixteen EasyDrag locales. Keep virtual-computer aliases separate from desktop
  aliases. An operation search result retains its exact selector name and value through click,
  keyboard, drag and wire split. Exact names rank ahead of description matches. Use conditional
  inputs from the catalog. Generic tools are fixture-only in simulation. Verify the real-schema
  German palette journey with `TestDesktopEasyDragLocalizedDynamicSearchBrowser` and the dynamic
  operation inventory with `node scripts/test-easydrag-coverage.mjs`; keep alias keys translated in
  every locale with `TestEasyDragSearchAliasesAreTranslatedInAllLocales`.
- Run results offer explicit app navigation for live app events. Only pass known identifiers to fixed
  local apps, never an event URL. Check `node scripts/test-easydrag.mjs` and the quick-add smoke test.
- `easydrag-mapping.js` owns bounded plain-text data previews; the inspector retains `ED.detail.previewText` as the same function for existing consumers. Keep the 8,000-character cap and primary output-field selection.
- `easydrag-core.js` owns the app-local SVG dictionary, including the library's
  pause and folder actions. Shared window/context menus use Desktop icon keys.
  `node scripts/test-desktop-icon-resolver.mjs` checks every literal `core.icon`
  call against that dictionary, separately from the shared theme catalogs.
- Node labels are limited to 80 Unicode code points by the shared model for edits and imported
  fragments. The detail input's HTML `maxlength` is 160 UTF-16 units to allow astral characters
  without weakening the model limit.
- Parse and apply run snapshots/events before resetting stream backoff or advancing `lastSeq`.
  Malformed snapshot, event or resync frames follow the normal close, reconnect and read-only
  probe path. Reconnect from the last applied event and never replay a run POST.
- Durable and approval reason allowlists include `runtime_unavailable`; both render translated
  restart guidance from `ui/lang/easydrag/` in all sixteen locales.

## Work Guidance

## Verification

- Verify: `node scripts/test-easydrag.mjs` (with `-extra.mjs` to `-extra7.mjs` and `-ux-batch5.mjs`),
  `node scripts/test-easydrag-approvals.mjs`,
  `npm run test:mission-control`, `npm run test:dashboard-cron`, `npm run test:missions-page`,
  `go test ./ui -run 'EasyDrag|MissionControlShowsFlow|StandaloneMissionsPage'` and the opt-in
  browser tests `TestDesktopEasyDragBrowser`, `TestDesktopEasyDragDecisionBrowser` and
  `TestDesktopEasyDragUXBrowser` (`AURAGO_RUN_BROWSER_SMOKE=1`;
  `ui/desktop_easydrag_browser_test.go`, `ui/desktop_easydrag_decision_browser_test.go`,
  `ui/desktop_easydrag_ux_browser_test.go`; screenshots in `reports/easydrag/`). Strings stay in
  all 16 `ui/lang/easydrag/<locale>.json` files. Backend: `internal/flows`,
  `internal/server/flows_*.go`. EasyDrag source stays owned by the parent UI contract.

## Child DOX Index

None.
