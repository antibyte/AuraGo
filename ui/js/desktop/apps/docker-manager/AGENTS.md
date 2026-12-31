# Docker Manager

## Purpose

Manage Docker on this server and on remote hosts: containers, stacks, resources, logs and host connections in one window.

## Ownership

- Files in `ui/js/desktop/apps/`: `docker-manager*.js`. Styles in `ui/css/`: `desktop-app-docker-manager*.css`.
- Related guides: `internal/dockerhost/AGENTS.md`, `internal/dockerstacks/AGENTS.md`, `internal/dockerwatch/AGENTS.md`, `internal/dockerutil/AGENTS.md`.

## Local Contracts

- Infra launches with `section: 'containers'`, `host_id: 'local'` and optional `container_id`. Resolve the
  exact ID only after a successful container list read. Reveal its group and Overview without starting a
  terminal or action. A newer target or user navigation cancels a pending selection. The Desktop shell reuses
  a window unless it has an open form, unsaved stack, modal or active terminal. Verify
  `TestDesktopInfraDockerManagerTargetBrowser` and `TestDesktopInfraDockerManagerDraftBrowser`.
- **Clean up** in the toolbar and window menu opens the host and category picker in `docker-manager-dialogs.js`. A host or category change clears the selection. Page checkboxes select visible images only. Volume deletion also requires typing each name. Keep preview available in read-only mode, the size total an estimate, and per-item outcomes visible until refresh. Verify `TestDesktopDockerManagerCleanupBrowser`.
- Load order (module-loader `docker-manager`, pinned by `TestDockerManagerWiring`; `xterm.css`, `xterm.min.js` and `xterm-addon-fit.min.js`
  come first, no WebGL renderer): `docker-manager-model.js` (pure: container
  status and problem derivation, grouping by compose project, search and state filters, the multi-host merge, host health,
  the host form rules, error normalisation; `normalizeError` keeps the answer body in `data`), `docker-manager-stack-model.js`
  (pure: stack status and tone, rows and groups of the stack list, port links, lint helpers, the line diff, command palette
  ranking, `.env` helpers and the reducer that folds an operation's stream events into one entry), `docker-manager-groups.js` (pure: the image groups and the 200-entry caps of long
  lists, see "Long lists" below), `docker-manager-charts.js` (pure
  SVG and text: `sparkline`, `gauge`, `bytes`, `percent`, `loadCell`), `docker-manager-store.js`
  (every request through the desktop `api()` against `/api/docker-manager`, one request in flight per key, per-host container
  and stack listings, the open stack and the open external project, the operations with one `EventSource` each, the live stream,
  the disk usage of the selected host, polling only while the window is visible), `docker-manager-live.js` (the client of
  `/stream`, held by the store), `docker-manager-views.js` (HTML builders: rail with the Stacks and Containers sections and the
  host gauges, banners, table, empty states, detail drawer, line diff), `docker-manager-stacks.js` (HTML builders: stack list with its three groups and the host cards, stack
  pane header, overview, editor shell, the external project pane), `docker-manager-editor.js` (the YAML/.env editor, the debounced
  lint scheduler and the workbench that keeps the drafts of the open stack), `docker-manager-ops.js` (progress drawer and the
  commands that start an operation), `docker-manager-logs.js` (log model and follow panel), `docker-manager-terminal.js` (xterm
  panel), `docker-manager-panes.js` (mounts the follow panels, fills the load cells), `docker-manager-palette.js` (command palette), `docker-manager-dialogs.js` (one native `<dialog>` with a view
  stack: host manager, add/edit form with Test connection, import from nest, confirmations, delete and down-with-volumes lists,
  the revision-conflict diff), `docker-manager-newstack.js` (the new-stack flow), then `docker-manager.js` (composition root:
  skeleton, focus, keyboard, drop, context menus, window menus, toasts). Style: `css/desktop-app-docker-manager.css`. Every file
  stays below 1100 lines and no file touches the DOM at load (`scripts/test-docker-manager-ui.mjs` runs them in a vm). Phase 2
  adds Stacks (the default section, remembered as `section` in the prefs), phase 3 the live data (below); Images, Volumes,
  Networks and Templates come in later phases, and no placeholder is rendered for them.
- The app appears only while Docker is enabled (`docker` capability, `desktopCapabilities` in `internal/server`). `ctx.readonly`
  (read-only desktop) hides container actions and host editing. `docker.readonly` hides the container actions only (host management
  stays): every `GET /hosts` answer carries `docker_readonly` (read per request), `loadHosts` sets and clears
  `state.dockerReadonly` from it, and a `read_only` 403 still sets it at once. The `aurago:desktop-policy` event counts only its
  `readonly` flag, never `enabled`. Docker disabled answers 503 `docker_disabled` on every route and shows one
  explanatory state with a link to `/config#docker`.
- Repaints compare the new HTML with the last one and skip equal markup; controls carry `data-focus-id` and `keepFocus`
  restores the focus on the same control, so a poll never steals it (it calls `focus()` only when the focused element was removed by the repaint:
  `focus()` forces a synchronous style and layout pass). The numbers of the rail are `[data-rail-count]` slots (`views.railParts`: markup with empty slots plus
  their texts) written in place when only they changed, so a reload never replaces the rail buttons. Do not re-render the table from a timer. Sorting uses one cached `Intl.Collator` (`compareText` in the
  model and the stack model; `localeCompare` builds a collator per call, 250 ms for 3,000 containers), and `snapshot()` memoises the rows, the filtered and
  sorted groups, the chip counts and the stack groups on the identity of the listings they come from (the store replaces a host's entry on every load),
  the host list, the scope, the search and the filter (`model.memo`): a paint for anything else sorts nothing. `findRow` (drawer, actions, panes)
  reads a `Map` by container key that is rebuilt on the same terms, not all rows per call. The table is a
  `treegrid` with a roving tab stop: arrows move, Left/Right collapse and expand a group, Enter opens the drawer, Delete asks to
  remove, Escape closes the drawer, `/` focuses the search, Shift+F10 opens the row menu.
- Long lists (a host with thousands of containers; the app was measured with 3,306): nothing is rendered without a bound. The stopped single
  containers (no compose project, not running, paused or restarting, and neither protected nor a helper: those keep their own row and lock) of one image fold into ONE group entry from 5 of them on
  (`docker-manager-groups.js` `entries`; grouped after the search and filter, so fewer than 5 matches show as plain rows; running containers are
  never grouped; plain rows come first, then the groups by image; a list longer than one page is ranked first: running, paused, restarting and
  failed containers, then the groups that hold a failure, then the other rows, then the other groups, so the 200-entry cap hides only stopped
  containers that are fine). In the table the group is a treegrid parent row (`tr.dm-image-row`,
  `aria-expanded`, one `aria-level` below its section, its members one more; Enter, Space, Right open it, Left closes it, Left on a member goes to
  it); in the Stacks list it is a `li` with a button and a nested list (Right/Left work there too). A group is closed until opened; while a
  search (or, in the Containers section, a state filter) is active the groups with matches open by themselves and hold only the matches, but they share
  one page of rows (about 200 including the section's own rows: the groups with the most matches open first, the rest stay closed with their match
  counts, `autoOpen`); a click opens or closes one whatever the budget says and moves no other group, and that choice ends with the next change of the
  search or filter. The open state is shared by both sections, not saved, and
  `Groups.sync` ends the closings and the "show more" steps whenever the section, search or filter changes. Every section (project group,
  single containers, stacks, external projects) and every opened group renders at most 200 entries and ends with "Show 200 more (N hidden)"
  (`data-action="show-more"`; a row of its own in the table, a nested item in the list); Enter on that row works too. The table is patched row
  by row from `views.tbodyItems` (`panes.patchRows`: an unchanged row keeps its element, the roving tab stop and the load cells follow); the
  Stacks list, bounded now, is still replaced as a whole.
  The drawer never sits on a row that is not on the page: `openDetail` (row menu, palette Logs and Terminal, service link) first opens the image
  group that holds the container (`Groups.reveal`), the open drawer's row is pinned (listed after the first 200 of its group or section, left out of
  the hidden count), closing a group that holds the drawer's row closes the drawer, and closing the drawer focuses the row, or its group row or the
  show-more control when the row is not on the page. `Groups.layout` is the list of sections of the last paint that these lookups read.
- Container grouping memo keys use the listing array, excluding loading/error metadata.
  Detail paints and failed refreshes reuse the existing sorted groups.
- A failed container list keeps the last containers of that host and shows a banner with the reason code
  (`dns`, `refused`, `timeout`, `tls`, `auth`, `ssh_host_key`, `socket_missing`, `api_too_old`, `unknown`, texts
  `docker_manager.reason_*`); the browser giving up after 35 s counts as `host_unreachable` with reason `timeout`. A host
  status whose `checked_at` is the zero time (`0001-01-01…`) is "not checked yet", never a date. `GET /hosts` answers from cached
  statuses and refreshes stale ones in the background, so it is polled together with the container lists.
- Secrets are write-only. An edited host with stored credentials shows "stored" and a Replace action instead of empty secret
  fields; blank fields keep the stored value, the TLS PEM fields are sent only when typed (the server merges them one by one),
  and Test connection posts the draft with the host's `id` so the server reuses the stored secrets. A draft the server cannot test
  (400 `invalid_host` with a `field`, e.g. `ssh_secret` or `stacks_dir`) is shown on that field exactly like a rejected save
  (`revealField` opens the Replace secret inputs or the Advanced section); only a connection outcome is a test result. A stored SSH secret follows the
  endpoint it was saved for: when the address (trimmed, case-insensitive, no IPv6 brackets), the effective port (empty = 22) or the
  SSH user changes, or the kind becomes SSH, the server refuses to reuse it (`invalid_host`, field `ssh_secret`) and the form
  (`storedSecretUsable`) asks for it again up front and says why; TLS material is kept. The dialog content is emptied whenever the
  view stack is empty, so a typed password or PEM key never stays in the closed `<dialog>`; `docker-manager.ui.v1` holds prefs only.
  Plain TCP carries a visible warning. Names are unique ignoring case and "Local" is reserved (checked in the form, enforced by the server).
- Protected containers (lock icon) ask before stop, restart, pause, kill and remove. The server never confirms the first four;
  a protected remove answers 409 `container_protected_confirmation_required` with `owner` and `message` (the shared text of
  `/api/containers`, English, ending in the confirm=protected instruction). The dialog does not show that message: it maps the
  `owner` (`self`, `docker-endpoint`, `shared-network`, `unverified`, or an AuraGo owner name) to the same translated
  `protected_*` sentence a lock the client already knew about gets (`views.protectedLabelText`), and the request is repeated with
  `?confirm=protected` (plus `&force=1` when forcing).
- A container exit is labeled as requested only when the exact host and full container ID were listed as running before a successful
  Manager `stop` request, and the fresh list then reports that container exited with a nonzero code within 30 seconds. This is a
  transient in-memory association, not a cause diagnosis: keep the exit code and bad problem tone, including 137, and never infer
  OOM or success from the code. Failed requests, another host, an already-stopped or stale target, and exits outside the short window
  remain unattributed; older causes without retained evidence stay unknown. A changed host connection identity (kind, address,
  effective port or SSH user) clears pending attribution before refreshed containers render; network addresses compare without
  case, local socket paths remain case-sensitive, and non-connection edits do not. A stop action also compares the connection
  before POST with the one after its fresh list; a replacement endpoint cannot inherit the old endpoint's stop attribution.
- The on-demand container Inspect tab summarizes only Engine `state.StartedAt`, `state.FinishedAt`, `state.Health.Status`,
  and the last retained health-log entry with `ExitCode: 0`. Only while Docker reports `Running: true`, label a finish
  earlier than the current start as the previous run's finish. Omit missing, invalid and Go zero-date timestamps. Label health
  status as current or last reported and report when no result or successful result exists in the available log. Do not copy
  health-log output/error text into the summary or add another request. Keep these labels in all sixteen desktop locales and
  verify the synthetic stopped, running, empty and failed/successful records with `node scripts/test-docker-manager-ui.mjs`.
- In narrow or short Docker Manager windows, overlay container and stack details on the main panel. Reset their grid
  placement when positioning them absolutely. Keep 44 px tabs for coarse pointers. In short windows allow scrolling
  through the details and the Inspect panel down to the JSON view. Verify both panels with
  `TestDesktopDockerManagerResponsiveControlsBrowser`.
- Keep a visible stack list below the scrollable navigation, toolbar and warnings. In short windows
  compact the navigation and let the whole new-stack form scroll when its middle row would collapse.
  Keep the active editor line visible on Tab, indentation and resize across the two scrolling layouts.
  Wrap long values visually in new drafts, preserving logical lines in CodeMirror and the textarea fallback.
  Check both edges of the line in a maximized window without the host warning (`TestDesktopDockerManagerStackEditorLineBrowser`).
  Keep transient messages clear of the operations bar and expanded output. Keyboard activation
  opens the selected detail tab. A delayed response may transfer focus from the loading header
  only while the user is still there. Escape from CodeMirror returns to the visible editor tab.
  Leaving a pane restores the visible launcher. Verify `TestDesktopDockerManagerDelayedFocusBrowser`
  and `TestDesktopDockerManagerShortStacksBrowser` with mouse and touch layouts.
- Host colours are the eight `data-host-color` values mapped to theme tokens in the stylesheet; no literal colours, no
  uppercase labels, motion only inside `prefers-reduced-motion: no-preference` on `body:not([data-animations="false"])` (the
  Node test guards this like the Infra test). A modal `<dialog>` sits in the top layer, so toasts raised while it is open are
  moved inside it and moved back into the app when the dialog closes. Code surfaces (editor, diff, preview code) use
  `--dm-mono`; every other label keeps the UI font.
- Stacks section: the list has three groups (own stacks, external compose projects, single containers; the latter open the
  container drawer and a helper container of the Stacks feature carries the lock and "Docker Manager helper"). A host that
  answers 409 `host_not_prepared` shows a card with the helper image and a Prepare host button (a prepare operation), one that
  answers `api_too_old` or an unusable stacks folder shows its reason, and an unreachable host is explained by the banner. The
  Stacks section polls the stack listings with the container lists (every 5 s while visible); the Containers section never
  starts the lister container. The Refresh button, the end of an operation, a create and a project action ask the server to rescan
  (`?refresh=1`); polls and section switches use its 30 s cache. An external project is only started,
  stopped or restarted (`POST .../projects/{p}/{action}`); its row opens the Containers section filtered by the project name.
- Stack pane: header (name, host, folder, age), restart and stop icons, one accent button (Deploy for draft, stopped, partial and
  error, Update for running; the palette offers both for a partial stack), the more menu (pull, stop and remove, stop and remove
  with volumes, delete) and the tabs Overview, Compose and .env. The panels and the editors in them are built once
  per opened stack and only shown or hidden, so a poll never repaints an editor; `docker-manager-editor.js` keeps the drafts.
  Leaving a stack with unsaved edits asks (the stack list, the palette and the host scope all go through `leaveStack`). Deploy
  and Update save unsaved edits first. Ctrl/Cmd+S saves, Ctrl/Cmd+Enter saves and runs `up`.
  While the save is pending, the primary action on that stack shows the saving state and stays disabled.
  Until a save or creation returns, keep the stack and window open. The submitted new-stack form is inert.
  Disable submission while converting or reading dropped files. Apply supported files together after
  all reads succeed. A canceled form ignores late reads, including those finishing after it reopens.
  The window close guard checks both the existing stack and the new-stack draft. A queued close event
  must preserve a reopened dialog, its confirmation, notifications and focus. Four consecutive revision
  conflicts leave the draft editable and report the conflict. A repeated command reports a pending save
  without resubmitting. A later edit to a file being saved stays dirty
  and prevents the previous revision from being deployed. A save sends the revision the edit
  is based on; 409 `revision_conflict` opens the diff dialog (Overwrite with mine = resend with the host's revision, Take the
  host version, Keep editing). Delete lists the folder and the named volumes (`GET .../volumes`), needs the stack name typed
  and deletes the volumes only when asked; "stop and remove with volumes" lists the volumes and needs no typing.
- Editor: CodeMirror comes from `/js/vendor/codemirror-bundle.esm.js` (dynamic import like Code Studio) with `yaml()`,
  `lintGutter()`, `linter(null)` and `setDiagnostics`; a plain textarea is shown at once and is what stays when the bundle fails
  to load. Lint (`POST /hosts/{h}/lint`, 400 ms after the last edit, the newest request wins) feeds the gutter and a problems
  list below the editor. The file is decided by the code: `env_syntax` belongs to the .env editor (its `params.file` is `.env`
  too), every other code to the compose file. Texts are `lint_<code>` with the `service` of the diagnostic and `params` as
  placeholders (`detail`, `value`, `port`, `container`, `variable`); when a placeholder stays open or the code is unknown the
  server's English `message` is shown. A failed
  operation with `error_line` reopens the Compose tab with that line marked until the text changes.
- Progress drawer: a bottom panel that is a status line while nothing runs. It lists the operations started in this window,
  those found with `GET /operations?active=1` when the window opens and those a stack listing names (`operation`). That list
  has its output blanked by the server: for an operation already followed it only updates the state and never the output or
  the progress. One `EventSource` per active operation (`snapshot`, `output`, `progress`, `state`, `done`), closed on `done`; after an error the
  operation is read again and the stream reopened with a growing delay, and a finished operation is never streamed. A busy stack
  (409 `operation_in_progress`) attaches to the running operation. Output has the terminal colour codes removed. When an
  operation ends the listing and the open stack are reloaded.
- New stack: the view replaces the list and the pane (Back asks when the view is filled). The name is checked like the server
  (`^[a-z0-9][a-z0-9_-]{0,62}$`), the host is fixed under a host scope and a picker under All hosts; sources are Paste and
  Convert docker run (`POST /convert/docker-run`, warnings listed). The preview comes from the lint answer (services, ports and
  the containers that use them, storage by kind, variables with "Create random value in .env", hints). Files dropped on the
  window (`.yaml`, `.yml`, `.env`) fill the editors; a drag with files is claimed (`preventDefault` + `stopPropagation`, so the
  desktop does not upload it to the Desktop folder) only while the window may change things. Deploy answers 201 with
  `deploy_error` (`{code, message}`) and no operation when the files were written but the deployment could not start: the
  stack opens as a draft and an error toast names the reason (`error_<code>`, the server message only for unknown codes).
- Live data (phase 3): while the window is visible the store keeps one `DockerManagerLive` client on `GET /stream` (the `eventSource`
  option fakes it in tests, `live: false` switches it off). `hello` names the stream; what the window listens to (`syncLive`: the hosts
  in scope for events, status and operations, the containers whose load cells are on screen for 3 s stats, the selected host for the
  gauges) goes to `PUT /stream/subscriptions` 250 ms after the last change and again after every reconnect (a new stream starts
  empty). The client closes a broken stream itself and reopens it after 1, 2, 4, 8, 16, 30 s; a stream without any message for three
  heartbeats (at least 45 s; EventSource hides comment lines) is asked first: the wish is sent again, and only a 404, an error or no
  answer within 10 s counts as dead (so an idle stream does not flap); a `host_status` per host says `live`,
  `paused`, `unreachable` or `connecting`. A host that is `live` is polled only every 60 s (`stale()` in `pollOnce`); any other
  host, and every host while the stream is down, every 5 s. A container `event` or a `resync` reloads that host (the containers;
  the stacks in the Stacks section only for an event that names a compose project or a resync, because a container without a project
  cannot change a stack; the open stack when its project is named), coalesced to one reload per 300 ms and started at most every 2 s per host (the
  last event of a burst still leads to one; a reload that runs, or a poll in flight, is waited for, never cancelled by it: the containers and the stacks each wait for their own request, then ask again, because `loadStacks` joins a request that is in flight and would keep a state older than the event); `operation`
  messages go through `trackOperation`. A paused host shows the compact "Live updates paused" banner (not for one that has its own
  unreachable banner). Stats never go through `emit()`: the store hands them to `onStats` and `onHostStats` listeners and the app
  patches `[data-load="host/id12"]` cells in place (`panes.patchLoads`, only in the table, the stack or project pane and the drawer body, never in the
  whole app) and repaints only the gauge area; the markup of the table
  and of the stack overview holds empty placeholders, never numbers, so a stats message never repaints them. `panes.visibleLoads`
  collects the rendered cells inside the viewport (at most 50 ids per host, 12-character ids) after every paint and scroll.
- Follow panels: the container drawer (tabs Overview, Logs, Terminal, Inspect), the stack pane (Overview, Compose, .env, Logs,
  Terminal) and the external project pane (Overview, Logs; opened by the project row, closed with Escape like a stack) keep one log
  panel and one terminal panel per container, stack or project (`panes.drawer/stack/project`). A panel is built when its tab is first
  shown, kept while the pane stays on the same thing, and the log panel is told to follow only while its tab is visible, the pane is
  not covered and the window is visible. A connected terminal shell is the exception: it stays open while its pane exists (tab
  switch, covered pane, minimised or hidden window) and is ended (`end` frame, socket closed) when the pane, the container or the
  window closes or read-only is switched on. The log panel (`docker-manager-logs.js`) opens one `EventSource` on `.../logs?follow=1&tail=N` (container 200,
  stack and project 100 per container), keeps a ring of 5000 lines, filters by text and service chips, pauses following when the view
  is scrolled up ("New lines: n" resumes), strips ANSI, and after a broken connection asks for `tail=5000&since=<newest line>` and
  drops what it already has; an EventSource hides why a request failed, so `store.diagnose(path)` repeats it as a plain GET: any 4xx answer
  (and `docker_disabled`, `docker_hosts_unavailable`, `stacks_unavailable`) ends the retries, a 5xx answer, a timeout and a network
  failure are retried. The server's `not_followed` notices (one per failed container, one for the services the budget left out) are
  one line with every service once; `attached` and `detached` name the service. The terminal panel (`docker-manager-terminal.js`) uses
  xterm and the fit addon on `.../terminal` (binary frames, `{"type":"resize"}`, `{"type":"end"}` before it closes); it is created
  only when `window.Terminal` exists, never for a helper or stopped container or in read-only mode (messages instead), asks first for
  a protected container (`?confirm=protected`, also after a 409 found by `store.diagnose`), and takes its colours from the
  `--dm-term-*` properties of the stylesheet. Every keydown in the terminal stays inside it (Escape and Ctrl+K reach the shell);
  Ctrl+] or the Leave terminal button moves the focus to the toolbar. The old one-shot logs view (`loadLogs`) is gone; the route
  `GET .../logs` without `follow` stays on the server.
- Docker Manager clears the debounced result announcement when leaving the list and announces the restored total after filters reset. Keep selection boxes visible on narrow writable tables, remove collapsed sort buttons from the tab order and use the same sort state for the compact picker. Verify `TestDesktopDockerManagerResponsiveControlsBrowser`.
- Keyboard: Ctrl/Cmd+K opens the palette from inside the app and stops the event so Spotlight (a document keydown handler)
  does not open; the palette is a combobox with a listbox and refuses to open over a dialog. Escape closes the innermost of: the
  palette, a dialog, the operations drawer, the new-stack view, the container drawer, the stack pane (never from inside an
  editor). A button that opens a desktop context menu (`more`, `stack-more`) must stop its click: the desktop closes its menu on
  every click it sees. The palette also offers "Logs: <stack or container>" and, outside read-only mode, "Terminal: <container>".
- Strings: `desktop.app_docker_manager` and `docker_manager.*` in all 16 `lang/desktop/*.json` files, local helper `t` with the
  `docker_manager.` prefix (registered in `desktopLocalI18nHelpers`; the key families built at run time are in
  `desktopDynamicI18nPrefixes` in `ui/i18n_lint_test.go` and in the families table of the Node test, which also lists the keys
  passed through a conditional expression). A new string needs its key in all 16 files with the same `{{placeholders}}`;
  `TestDockerManagerLocalesAreComplete` and the Node test check this.

## Work Guidance

## Verification

- Verify: `node scripts/test-docker-manager-ui.mjs` (or `npm run test:docker-manager`),
  `go test ./ui -run DockerManager -count=1`, and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopDockerManager -count=1`.
  Exercise the fallback editor, the stream, stats, gauges and list updates (`...LiveBrowser`), logs, terminals,
  project pane and palette (`...FollowBrowser`). Keep the fake streams short. The fixture routes `/stream`, the follow streams, `/df` and a
  gorilla WebSocket terminal in `desktop_docker_manager_live_browser_test.go`; the audit shell replaces `window.WebSocket` with a stub, so
  the live tests take the native one back from a fresh iframe. The CodeMirror bundle is built by `npm run build:codemirror` from
  `scripts/codemirror-entry.js`; phase 2 only added exports (`yaml`, `linter`, `lintGutter`, `setDiagnostics`), so Code Studio,
  OpenSCAD, notes, CYD Creator and skills keep working. After editing a core file
  (`module-loader.js`, `menus-and-routing.js`, `desktop-foundation.js`, `window-shell-runtime.js`) run `npm run build:ui` and
  `npm run check:ui`. API contract: `internal/server` (`/api/docker-manager`), host registry: `internal/dockerhost`.

## Child DOX Index

None.
