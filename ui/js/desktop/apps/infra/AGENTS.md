# Infra

## Purpose

Map and manage homelab devices, networks and services on one shared map, with topology and list views.

## Ownership

- Files in `ui/js/desktop/apps/`: `infra*.js`. Styles in `ui/css/`: `desktop-app-infra.css`, `desktop-app-infra-canvas.css`.
- Related guides: `internal/infra/AGENTS.md`.

## Local Contracts

- The inspector and context menu share `app.appLabel` and `model.appLinkContext`. The server's
  `docker-manager` link opens Containers on `local` with the full container ID or the host list for target
  `local`. It stays out of the manual picker. Verify `TestDesktopInfraDockerManagerTargetBrowser` and
  `TestDesktopInfraHeaderActionFitsBrowser`.
- The command bar owns view/search/edit controls; the bottom status bar keeps inventory totals, selection,
  synchronization and explicit Refresh reachable down to 360 px. Totals include unplaced assets, stay hidden until
  the first snapshot, and survive refresh failures. Passive sync updates are not live announcements; paused is neutral.
  Search's clear button keeps type/source/power filters and returns focus to the input. The status reset clears both
  query and filters and returns focus to the map or List view button. Reuse the existing sixteen-locale labels.
  Toasts stay above the canvas tools and status bar. Verify `TestDesktopInfraWorkspacePolishBrowser`,
  `TestDesktopInfraWorkspaceRefreshBrowser` and `TestDesktopInfraWorkspacePolishLocalesBrowser`.
  Screenshot checks wait for visible images only; collapsed shelves and offscreen cards keep lazy images unloaded. The full
  fleet/theme browser matrix uses a bounded two-minute page budget.
- The List distinguishes its first load, an unavailable snapshot, an empty inventory and no filter matches. Empty-state
  actions reuse the command bar's import/create/retry/reset handlers and permissions; resetting filters returns focus to
  the List button. Hide the empty table header, disable select-all without rows and retain known rows on refresh failure.
  The header labels filtered counts as shown; the footer keeps the inventory total. Polling updates status without replacing
  rows or focused actions. Empty-state actions and inspector tabs retain 44 px touch targets. Inspector tabs keep the 14 px font
  with tight padding so the four tabs fit at 360 px in German and English without a scrollbar (`scrollbar-width: none`);
  where they still overflow, the strip scrolls, shows a mask fade at the cut edge (`data-fade-start` / `data-fade-end`,
  set by `paintTabFade`) and reveals the active tab with a 24 px margin within its own horizontal scrollport, including a
  remembered tab after repaint; they never scroll the page. Verify `TestDesktopInfraListRecoveryBrowser`,
  `TestDesktopInfraListInitialStateBrowser` and `TestDesktopInfraInspectorTabVisibilityBrowser`.
- The reachability of an asset rides on its icon. `model.liveState(node)` reads the server's `live`
  projection (`live`, `offline`, `unknown`, or nothing without a signal). The map card and the List row
  show the `.infra-live-dot` next to the icon, and the inspector names the state in an
  `.infra-live-pill`. The dot is decorative (`aria-hidden`); the List row names the state for a screen
  reader. The legend lists the three states. Verify `TestDesktopInfraLiveIndicatorBrowser`.
- Load order (module-loader `infra`): `infra-model.js` (pure helpers: viewport math, geometry, regions, drop rules,
  guests, filters, scene builder, layout intents, history), `infra-lanes.js` (Topology lanes, auto layout; `window.InfraAppLanes`,
  `app.lanes`), `infra-store.js` (state, API, polling and visibility,
  layout queue, undo), `infra-canvas.js` (keyed map rendering), `infra-gestures.js` (pointer and keyboard), `infra-arrange.js` (Arrange and grouping; it loads after infra-gestures.js in both lists),
  `infra-library.js`, `infra-inspector.js`, `infra-table.js`, `infra-dialogs.js`, then `infra.js` (composition root).
  Styles: `desktop-app-infra.css` (shell, panels, dialogs) and `desktop-app-infra-canvas.css` (map). Every file stays
  below 1100 lines and no file touches the DOM at load time (the Node test runs them in a vm).
- World coordinates: an asset placement is the centre of its 216×64 card; a place placement is the top-left of its
  region plus `w`/`h`. Cards sit at `left`/`top` world px inside `[data-scene]`, which carries the only transform
  (`translate(x, y) scale(z)`, zoom 0.25–2).
- On the Map and in Topology, the full card's round 76 px glass lens projects above, below and to the left of the
  frame. Keep the 66 px artwork under the reflection and the indicators and west handle on the rim. Only the artwork
  and reflection move on hover or keyboard focus. Long names may wrap to two lines. Keep compact zoom's centred
  28 px lens, the one-line label and the world bounds unchanged. Verify `TestDesktopInfraLiveIndicatorBrowser`
  and `TestDesktopInfraSemanticZoomBrowser`.
- Every position, parent or size change goes through `store.dispatch` with an `InfraAppStore.commands` object. The
  store keeps one `PUT /layout` in flight per view, coalesces later moves, rebases once on 409 (fresh snapshot, same
  intents) and leaves a second failure unsaved behind `[data-action="retry-layout"]`. A conflict clears that view's
  history. Placing from the library is undoable when the server supports `unplace` (`features.layoutParent`); the
  revert queues `{unplace: true}` intents, which the queue sends as `{id, version, unplace: true}`. A command with a
  `partial()` hook (`setParent`, which writes node by node) keeps a history entry for the nodes it wrote before it failed.
  The connection dialog reads the stored version of the connection at Save and reloads on a 409, like the inline form.
- `PUT /layout` answers `{"nodes": [<changed nodes>]}` and is a patch: merge it through
  `InfraAppModel.applyLayoutPatch` (full nodes also set `parent_id`); only an explicit `snapshot` field replaces the
  atlas.
- The server rejects unknown body fields. `parent_id`, `w` and `h` go out only when the snapshot has `source_hosts`
  (`store.features.layoutParent`); node drafts never gain fields the snapshot did not send.
- Rendering is keyed by id; search and filters dim instead of re-rendering; a snapshot poll repaints the inspector
  only when its draft is clean and focus is outside it; gestures defer snapshot repaints until they end; keep the
  one-repaint-per-frame search guard.
- Full load order: `infra-model.js`, `infra-lanes.js`, `infra-store.js`, `infra-picker.js`, `infra-canvas.js`, `infra-gestures.js`,
  `infra-library.js`, `infra-cleanup.js`, `infra-inspector-forms.js`, `infra-inspector.js`, `infra-table.js`,
  `infra-dialogs.js`, `infra-import.js`, `infra-menus.js`, `infra.js`. The module-loader list and the file list of
  `scripts/test-infra-ui.mjs` must match it.
- Plan C modules: `infra-picker.js` (ARIA combobox, popover and inline; options carry `data-app-target`,
  `data-node-option`, `data-place-option`), `infra-cleanup.js` (Cleanup/Ignored from `InfraAppModel.infraCleanup`,
  dismissals in `infra.dismissed.v1`), `infra-inspector-forms.js` (Details/Sources forms; all four tab panels are
  rendered and inactive ones hidden; app bindings live in the draft), `infra-import.js` (non-modal import sheet,
  `POST /import/batch`, `discoveryRelevance` groups; `InfraAppImport.dropItems` builds the items of a drop: the placement is
  `pinned: true` like a drag, and a discovery bound to an asset that is already placed in the view sends neither placement nor
  `parent_id`, because an import never enters the undo history; the asset is selected and revealed where it stands),
  `infra-menus.js` (context menus through `ctx.showContextMenu`,
  the inspector's more menu, the shortcut sheet and the legend).
- Snapshots always ask `?include_ignored=1`; ignored sources never count in the ledger and appear only under
  Ignored. Ignore, remove-and-ignore, engine hosts and batch import go through the store, which reloads the
  snapshot and says so on an uncertain outcome. `unplace` intents make library placing undoable (only when the
  snapshot has `source_hosts`). Inspector tab per kind persists in `infra.inspector.v1`, List sort in `infra.table.v1`.
- Menus: items are built when the menu opens, writes carry `disabledHint` in read-only windows, and every item hands
  the focus back to its anchor before it acts (the import sheet remembers that element). Shift+F10 and the
  context-menu key open the same menu; `?` (shortcut sheet) and those keys ignore text fields. Do not add global
  Delete or Ctrl A handlers: the table and the import sheet keep their own.
- Selections made with the List checkboxes carry `state.selectionOrigin === 'check'`: in the List view the inspector
  stays closed for them and the bulk bar is the surface (below 1100 px the inspector is an overlay whose scrim would
  cover it). Every other `store.select` resets the origin. Clicking anywhere in an asset's row (not the checkbox, the expander or a link) opens its panel; a double click on an unplaced asset does the same.
- Design QA batch D-fix-1 (amendments A1 to A16):
  - Cards are 216x64 (`CARD_W`, `CARD_H`); a stacked card lands 72 px away (`freeSlot` gap 8), `compactGrid` cells are
    240x96 and Arrange/Topology fall back to a 252x160 grid from (126, 100). The status glyph and the power dot ride on the icon.
  - Semantic zoom lives in `InfraAppModel.zoomLevels(zoom, previousForm)`; `paintLevels` in infra-canvas.js applies it once
    per level change. Classes on `[data-stage]`: `is-compact` (below 0.65, kept until 0.68), `is-tiny` (below 0.4),
    `is-no-handles` (below 0.5), `is-zoom-low` (edge labels, below 0.75), `is-form-switching` (the fade, only while
    `app.animationsEnabled()`). Names, region headers and lane labels are counter-scaled with a transform whose factor is the
    CSS variable `--infra-name-k`, `--infra-header-k` or `--infra-lane-k` on `[data-scene]` (12, 13 and 13 px on screen at
    the least); never change their font size per frame. `--infra-ring` keeps a compact icon's status ring visible. The
    compact form changes no geometry.
  - The minimap is a 168x112 panel without text; `model.sceneFits` hides it while the scene fits. Its toggle sits in the
    tools cluster; the shown count is the toggle's `title` and the cluster's `aria-description`.
  - A connection label that would sit on a card gets `is-label-clash` (`model.edgeLabelClash`) and shows on hover or
    selection only; labels are hidden with `visibility` so they can be measured.
  - Map connections (and the connect preview) are EasyDrag-style splines from `model.edgeCurve`: along the axis with the
    wider gap they leave the facing sides with tangents on that axis, control offset gap / 2 (at least min(48, gap), at
    most 240, never past the ends); overlapping shapes keep the straight centre line. The label anchor is the midpoint.
  - A viewport resize keeps the world where it was inside the app (`placement()`: size plus the viewport's top-left in
    the app root): opening the inspector or dragging the right splitter moves nothing unless the selected card would be covered (see Map polish below), collapsing the library shifts the
    view by the distance the left edge moved. The stored viewport (`infra.viewport.v1.*`) still keeps the centre.
  - Command bar: `fitFilterChips` shows the chips that fit and a `+N` chip (`data-filter-overflow`) that opens the filter
    popover, the search keeps 220 px from 760 px up; below 560 px the search is the `open-search` icon and opens over the bar
    (`data-search-open`, `app.focusSearch()`, which Ctrl K calls and which keeps the event from the desktop's Spotlight).
  - `model.sourceLabels(sources, kindLabel, nameOf)` tells several instances of a source kind apart: the name `nameOf(kind, instance)`
    gives (the import sheet passes the name of the engine's host device, "Docker · nas", shortened after 22 characters, full text in the
    title), else a number ("Docker 1"); a name two instances share counts as no name. The instance id only goes into a title.
    `model.APP_LINK_TARGETS` is the one list of linkable apps.
- Topology lanes (Plan D, amended by D-fix-2, A17 to A27). The pure helpers live in `infra-lanes.js` (`window.InfraAppLanes`,
  `app.lanes`); the model no longer knows lanes (`buildScene` returns no `lanes`, its `bounds` are the drawn cards only).
  - Lanes: four fixed world bands, `LANE_H` = 384 px from y = 0 (internet, network, compute, clients), `laneAt(y)` =
    clamp(floor(y / 384), 0, 3). They are drawn as swimlane stripes in `[data-lanes]` (the first scene layer,
    `aria-hidden`, pointer-events none): static elements 100000 px wide (`LANE_EXTENT` = 50000 each side of x = 0), an
    alternating neutral fill and a separator in `--infra-outline`. They never take part in bounds, fit, the minimap or hit
    tests. Labels are sticky: `paintView` calls `paintLaneLabels`, which sets `--infra-lane-x` (and `--infra-lane-w`) on
    the lanes layer once per frame so the pill sits 12 px from the viewport's left edge; `--infra-lane-k` counter-scales it.
  - A card saved `pinned: true` is in lane `laneAt(y)`; any other card is in `topologyLane(node)`: the network kind, the icon
    (`LANE_ICONS`, real ids of the icon catalog: servers, storage, NVR, database, UPS and PDU are compute, VPN and firewall
    network, modem-ont and cloud-service internet; a single-board computer (`sbc`) goes by its role or guests), words in the role, "has guests", else clients. Auto columns sit `LANE_CELL_W` = 240 px
    apart; a lane has at most two rows (centres at lane top + 96 and + 240, `LANE_ROW_H` = 144), columns per row =
    max(8, ceil(n / 2)), every row centred on x = 0.
  - Order inside a lane (A20): `topologyLayout` starts from the connection order (breadth first over Ethernet, fiber and Wi-Fi)
    and reorders each lane by the barycentre of the neighbours in the other lanes (one sweep down, one up; a card whose links
    stay in its lane borrows their key, unconnected cards go last, ties keep the connection order). `ordering: 'connection'`
    gives the plain order. It is deterministic; the Node test pins the crossing counts of the lab fixture (11 and 5).
  - Placements: Topology ignores a saved `pinned: false` placement (`store.effectivePlacement` returns null for it, A22): it is a
    leftover of the retired layered Arrange. The auto layout never writes: `topologyAutoPositions` slots every eligible asset
    without a placement (not a place, guest or hostless VM/container). The canvas memoizes it (`autoPositions()`,
    `isAutoPlaced(id)`); the library tree and the inspector read it. In Topology the library has no To place section and the
    placed one is titled "In topology". Cards the auto layout moves glide (`is-gliding`, `startGlide`) only while
    `app.animationsEnabled()`.
  - Connections (A19, A28): `topologyPaths(lines, cardAt, ids)` is the one source of every Topology path. Between lanes it is a
    cubic from the bottom edge of the upper card to the top edge of the lower one (control offset max(48, dy / 2)). Inside a
    lane it is the `edgeCurve` spline between the facing sides (flat on one row) while no other card is in the straight segment's way (a drawn card whose box, padded
    by 4 px, touches the segment; `ids` lists every drawn card, so pinned cards count by position and direct neighbours
    stay straight); otherwise it is an arc above the row from the top edge of the left card to that of the right one, rising
    clamp(24 + 0.12 dx, 32, 56) px. The connections on one card edge spread over the middle 60% in slots; on a top edge the
    arcs to the left come first, then the curves arriving from the lane above, then the arcs to the right (each group by the
    other end's x), so arcs never cross arrivals. A slot is kept for every connection of the view, so nothing moves when a
    hidden one appears (A29). The result carries the label anchor `mx, my` (the path's midpoint; `edgeLabelClash` reads it)
    for the A5 clash rule. The canvas draws it for the line, the hit area and the selection, and redraws all of them while a
    card is dragged. Cross-lane curves do not avoid cards of the lanes between.
  - Gestures: a drag or keyboard move highlights its lane (`setLaneTarget`) and announces a lane change. The first move of
    an auto-laid card undoes back to the automatic layout (`{unplace: true}` in `previousIntent`; without unplace support it
    is not undoable). Arrange in Topology (A22) is no layout: it hands the selection, or every card with a saved pin, back to the
    automatic layout as one undoable unplace save (`arrangeIds`, `removeFromMap`); it reads "Arrange automatically" and is
    disabled, with a reason title, without `store.features.unplace` (menu item, window menu and the inspector button).
  - Fit keeps 104 px below the cards (`FIT_PADDING`, `fitView` takes a padding object) so the tools and the names of compact
    cards stay clear. The compact icon is counter-scaled by `--infra-icon-k` (A24: `zoomLevels().icon`).
  - The empty-result action names its cause (A26: `clear-search`, `reset-filters` or `clear-search-filters` on the no-match
    box) and a library section that a query or filter emptied says "No matches". `fitSearchBadge` hides the Ctrl K badge when
    the placeholder would not fit next to it (A27).
  - A query or filter whose matches are all off the map does not say "No asset matches": the box counts them
    (`infra_no_match_unplaced[_one]`) and offers a primary `show-match` action beside the cause's clear action. The count, the
    asset revealed come from the library's own rows, `store.unplacedMatches(view)`: nothing in Topology; in the Map the To place
    rows (`store.toPlace`, `model.toPlaceNodes`: every unplaced asset that is no guest and no hostless vm or container, plus a host
    whose guest matches, since a guest has no row of its own) by name, then the Needs attention rows (`store.attention`, which the
    library section uses too) of hostless guests that are not on the map (`model.unplacedAttention`). Show match, and Enter in the
    search when no placed match exists (`revealUnplacedMatch`), open the first of them in the inspector and show its library row
    selected and in view, in whichever section lists it (`library.showRow`); they never place it. Anything else that matches
    nothing the library lists (a hostless guest with nothing to attend to, a place in Topology) keeps `infra_no_match` without that
    action. Never count or reveal from a second predicate.
- Map polish (perfection round, package 2):
  - `canvas.reveal(id, { sideways })` pans by the smallest distance that leaves 24 px clearance in `uncovered()` (the viewport minus
    absolute panels: overlay inspector, narrow library sheet, import sheet; layout offsets, not rects). The selection route in
    infra.js calls it with `sideways: true` (only when the card is cut at a side) and never while `gestures.active()` or
    `state.interacting`; a card focused with the keyboard (`:focus-visible`) reveals itself; `ensureVisible` is `reveal(id)`.
  - Library drops snap to the 24 px grid through `slotsAt` (infra-gestures.js), which also draws the dashed `[data-drop-slot]`; the
    ghost is centred on the pointer and drawn at the map's zoom clamped to 0.75 to 1.25 (0.5 was unreadable); its hint pill keeps its normal size. Only the map and a place row take a drop;
    any other end of the drag announces `infra_drop_cancelled`.
  - `edgePan` pans while the pointer sits in the 36 px band at a viewport edge (armed once the pointer was well inside); card drags
    subtract the view shift, the marquee keeps its start in world space. Do not tie it to a timer other than requestAnimationFrame.
  - Compact names are one line, at most 216 px wide; `paintNameClash` (infra-canvas.js) hides a name (`is-name-clash`) only when it
    would cover another card's compact icon (24 px x the icon scale) until its card is hovered, focused or selected (z-index only).
    Connection labels also avoid a host's guest badge (14 px below its card).
  - `[data-mode-banner]` (aria-hidden, no pointer events) names the Connect tool and the keyboard move (`canvas.setMode('move')`);
    Escape with no gesture first returns to the Select tool, then clears the selection; Delete with a selected connection and no
    selected card calls `app.dialogs.removeEdge`. Zoom buttons at a limit are disabled with a title; the keys announce a limit once.
    The Arrange label names its scope (`app.arrangeLabelKey()`: topology, selection or map).
- Import, dialogs, menus and feedback (perfection round, packages 3 and 5):
  - Feedback rule: a result the user cannot see where they look (a removal, ignore, restore, background save, partial import or
    deletion, any failure) goes through `store.notify` (toast plus announcement; never both); a result under the pointer (a card that
    lands where it was dropped, the connection popover) only `app.announce`s.
  - Import rows are one folded line (checkbox, icon, name, one meta line, `[data-candidate-toggle]` with `aria-expanded`). The link select,
    the reason and the Import and Ignore buttons sit in `[data-candidate-detail]`; a possible duplicate and a row with an error start open,
    the error `<p>` stays outside the detail. The toggle updates its row in place (focus stays); `restoreFocus` skips controls in a hidden
    detail. A failed first load shows `[data-import-error]` with `retry-import`, never the empty state; a failed background reload keeps
    the rows.
  - Dialogs: the create dialog is `novalidate` and says "enter a name" itself (`[data-name-error]`); a click beside a dialog closes it only
    while nothing was typed (`dataset.touched`, set by `input`). `dialogs.onCaps()` (called from the `caps` route) disables Save in the
    create and connection dialogs and the popover and shows `[data-dialog-readonly]` while the window is read-only. The PDF export always
    toasts the translated failure text. A power action toasts "{name}: {action} ..." for running, completed and failed and the generic
    status text for anything else.
  - Toolbar menus: items are `menuRow(glyph, label, kbd)` (glyph, `.infra-menu-label`, optional `.infra-menu-kbd`) with
    `.infra-menu-sep` separators; `paintArrange` writes the Arrange label into the label span and disables Arrange and Legend in the
    List with the `infra_map_only` title. Card menus show "Show details", the asset's power actions as their own group (`POWER_ICONS`),
    the Delete hint on Remove and distinct removal icons; the place menu says "Remove place".
  - History: `store.nextHistory(view, dir)` names the next step for the undo and redo titles (`historyTitle`); `app.stepHistory(dir)` is
    the one path for the toolbar, both menus and Ctrl Z and announces only what happened. `store.undo` of an optimistic step whose assets are
    all gone returns false and drops it; a conflict that clears a non-empty history toasts `infra_history_cleared`.
  - CSS: toasts (z-index 31) sit above `.infra-layer` (30); the filter popover is a two-column grid (labels, selects of 200 px);
    checkboxes of the import sheet and the List share one look (an 18 px box in a 24 px hit area).
- Design QA batch D-fix-3 (A28 to A31; A28 is in the Connections bullet above):
  - Which connections show (A29/A30) is one pure answer, `model.edgeState({view, kind, id, ends}, {selection, selectedEdge,
    near, dimmed})` -> `{off, linked, faded, dimmed}`, and `paintEdges` (infra-canvas.js) only toggles the classes `is-off`,
    `is-linked`, `is-faded`, `is-dimmed` on the connection groups: no scene render, so a hover costs no layout. `ends` holds
    the two cards of a line and the two assets the connection joins (a guest rides in its host's card). The canvas keeps
    `hoverId` (pointerover on a card, guest chip, host badge or region header) and `focusId` (keyboard focus only, tested with
    `:focus-visible`, so a clicked card does not keep its connections open); both are the `near` set.
  - Topology draws ethernet, fiber, wifi and the membership kinds (`member_of`, `runs_on`) always; `powered_by` and `depends_on`
    are `is-off` (opacity 0, no hit area) until an end is selected, hovered or focused, or the connection itself is selected.
    The Map draws every kind. Hidden connections keep their path and their slots on the card edges, so nothing moves when one
    appears. The inspector's Connections tab lists all of them.
  - A selection (cards, guests, a place or one connection) makes the connections that touch it `is-linked` (accent stroke,
    moved last in `[data-edge-layer]` so they paint above) and the other visible ones `is-faded` (35 %); a hover only reveals.
    A connection with a dimmed (filtered out) end is `is-dimmed` (28 %, like the cards), whether or not it is drawn. The
    opacity change is a transition only while `app.animationsEnabled()` and reduced motion is not asked for.
  - Scene paint order (A31): `.infra-lane-label` has `z-index: 1`, so the sticky lane labels paint above the connection layer
    (the `svg` has no z-index) and below the cards (z-index 1, later in the scene); nothing but z-index decides this.
  - `.infra-canvas-empty` and `.infra-canvas-nomatch` are centred boxes on their own surface (`--vd-theme-panel-bg-strong`, the surface of the tools and the minimap, with
    the theme blur, as the minimap) above the scene; only their buttons take the pointer.
- Visual review fixes (Plan D Task 10/11, screenshots in `reports/infra-ui-review/plan-d/`):
  - Status colours: `--infra-ok/warn/bad` stay the raw tokens for dots and strokes. Text and rings use `--infra-ok-text`,
    `--infra-warn-text`, `--infra-bad-text` and `--infra-ok-ring`, `--infra-warn-ring`, `--infra-bad-ring`, which are
    `light-dark(color-mix(token, --vd-text), token)`: the dark schemes keep the token (the danger text and the link are only
    lightened a little), the light schemes darken it, a belt-and-braces step now: every skin and Fruity light ship
    their own `--ds-color-*-fg` (4.5:1, `TestDesktopThemeTokenContrastBrowser`); Infra's own darkening could be dropped. Accent used as a
    text colour goes through `--infra-link`. Never use the raw tokens as text colour.
  - Surfaces that float over the canvas (tools, lane labels, minimap, empty and no-match boxes) use `--vd-theme-panel-bg-strong`;
    `--vd-theme-overlay-bg` is a modal scrim (the scrim and the dialog backdrop only).
  - The List's columns carry `data-col`. `layoutColumns` in `infra-table.js` measures the header labels once, at the first
    visible paint (the labels are fixed when the app is created; infra.js has no language-change hook), sets `--infra-col-*` widths
    and hides columns by priority (Power, Hardware, Source, Place, Type, Address, Status; the Power header is the short `infra_col_power`, its tooltip the full `infra_power_filter`) in `data-hidden-cols` until they fit the
    scroller beside a name of at least 170 px, so the List never scrolls sideways and no header is cut (a `ResizeObserver` on the
    scroller re-runs it). Spacer rows have no colspan (a colspan would keep the hidden columns' width). An empty inventory or a
    query with no match shows `[data-table-empty]`.
  - List rows: the body has one Tab stop (the name button of the roving row; checkbox and expander have `tabindex="-1"`). Up, Down,
    Home and End move between rows, Right and Left open and close a host (Left on a guest goes to its host), Space toggles the
    checkbox (Shift extends the range), Enter opens the inspector. Every column sorts, including Hardware. The status column
    shows reachability (Live, Offline, Unknown or a dash) plus a compact "!" pill for a stale or removed source, no "Manual" pill;
    sorting follows live, offline, unknown, then no signal last. Truncated cells carry the full text as `title`; the expander
    gutter is 24 px. Verify `TestDesktopInfraListViewBrowser`.
  - While the import sheet is open (`data-import-open`), the tools cluster moves right of it. Compact card names sit on a chip in
    the app colour so connections leaving the bottom edge do not strike through them.
  - Field labels are never capitalised by CSS. The inspector header stacks the kind and the breadcrumbs without a separator.
    Its action button sits left aligned in `.infra-head-cta` under the status pills: one compact button on one line with the
    short app label (the full sentence is `title` and `aria-label`), 44 px high on coarse pointers
    (`TestDesktopInfraHeaderActionFitsBrowser` checks all 16 locales).
  - Inspector forms (Plan perfection, package 1): the Details form is `novalidate` and Save stays enabled while the draft is
    dirty. `validateDetailForm` sets every message with `setCustomValidity` (CIDR, VLAN, IP, MAC, link, required, custom key);
    a message shows below its field after blur or after a save attempt (`aria-invalid`, `aria-describedby`), and a save attempt
    with an invalid field focuses the first one and saves nothing. The client checks (`model.validIP/validMAC/validVLAN`) are
    never stricter than `internal/infra/validate.go`. `inspector.rememberFocus()` plus `focusKey` return focus to the same
    control after a repaint (Save, Discard), or to the active tab. Leaving a dirty draft toasts once per asset. A directed
    connection read from its target uses the `_inverse` label; source-reported connections show a note instead of buttons.
- Focus return (Plan D Task 7): `app.focusReturnTarget(el)` names where focus goes back when a panel opened from `el` closes (a
  menu or popover item hands over to the trigger of its menu through `MENU_TRIGGERS`; anything outside the window, or nothing,
  hands over to the map, or to the active view button in the List) and `app.restoreFocus(el)` focuses it, falling back to the
  same place when `el` is gone or hidden. The dialog host remembers it in `openDialog` and restores it from the dialog's
  `close` event (skipped while another dialog is already open); the import sheet does the same with its own opener. The narrow
  library sheet (`openLibrarySheet` / `closeLibrarySheet`) focuses its first row when it opens and its toggle when it closes
  (toggle, scrim, Escape inside it; an inspector opening over it closes it without moving focus); the toggle's
  `aria-expanded` follows the sheet below 760 px and the docked library above. Live regions: only `[data-announce]` polite,
  `[data-layout-chip]`, the draft and review banners (`role="status"`) and the inline errors (`role="alert"`); `[data-live]`
  has none, so a poll never speaks. A failing poll reports once (`loadSnapshot`, `explicit` always reports). The only
  `role="toolbar"` is the canvas tools, with a roving tab stop and arrows, Home and End.
- UI/UX polish invariants: semantic kind accents (`--infra-kind`, derived strictly from theme tokens) tint map cards,
  library thumbnails, list type tags and the inspector header; `.infra-card:hover` must never alter `transform`
  (shifted bounding boxes break `TestDesktopInfraTopologyCurvesBrowser` and edge anchoring). Library thumbnails
  (`.infra-library-live-dot`, `.infra-library-power-dot`), list rows and minimap cards reflect reachability via
  `data-reach` (never add bare `data-live` to new elements, since `[data-live]` targets the footer sync indicator).
  Inspector Overview renders interactive facts inside `.infra-facts-card` (icon-only IP/MAC copy buttons reusing
  `desktop.copy`/`desktop.copied` so `<dd>` text stays exact for `TestDesktopInfraInspectorOverviewBrowser`, clickable
  place/locate/connections actions, plus hardware specs, tags, validated HTTP links and notes preview when populated).
  Double-clicking an `on-map` library row or a placed/hosted list row switches to the Map view centered on that asset.
  `scripts/test-infra-ui.mjs` guards every `glyph(...)` call across `infra*.js`.

## Work Guidance

## Verification

- Verify `node scripts/test-infra-ui.mjs`, the UI line budget, the i18n and asset guards and
  `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopInfra`. The browser fixture answers `/layout` like the
  server (version CAS, patch reply); never return a full snapshot there.

## Child DOX Index

None.
