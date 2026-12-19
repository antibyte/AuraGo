# Docker Manager cockpit redesign

Date: 2026-12-19. Status: approved by the user (direction "cockpit + map", images/volumes/networks included).
Builds on `2026-10-26-docker-manager-design.md`. Every existing function stays available.

## Why

The app works but reads as one long list. There is no overview, healthy rows shout in green so real problems do not stand
out, the stack rows are mostly empty space, container details are text only, and data the server already sends (network and
block I/O, pids, events, disk usage per kind, image/volume/network lists) is never shown. Four bugs: the operations bar is
0 px high when no host banner shows; the cleanup button has no icon (`GLYPHS` has no `trash`); the stack count in the rail is
0 until Stacks is opened; Docker's "Up 8 days" is never translated.

## Principles

1. **Calm by default.** Healthy is neutral: small dot, muted text, no coloured bar. Only warn/bad rows carry a coloured edge,
   icon and text. Colour never stands alone: it always comes with a glyph or a word.
2. **One hue for magnitude.** Heat, meters and storage segments are steps of one hue (`--dm-data`, from `--dm-info`). Status
   colours never encode data. Text is always in text tokens, never in a series colour.
3. **Motion only for meaning**: a running operation, a state change, the highlighted path on the map. Everything inside the
   existing reduced-motion and `data-animations` gates.
4. **Tokens only.** No hex, no literal colour functions outside `color-mix()`, no theme ids, no external assets. All 16 desktop
   themes must work. Colour comes from classes and `data-*` attributes, never from inline styles. Geometry (left/top/width of
   map nodes) may be inline.
5. **Scale.** 3,300 containers on one host must stay smooth: bounded lists, in-place patches, no full repaint per stats
   message, no per-row layout reads.
6. All copy goes through `t()`; all 16 locales are complete, informal and short. User data goes through `esc()`.

## Information architecture

Sections (`SECTIONS` in stack-model): `overview` (new default), `map`, `stacks`, `containers`, `images`, `volumes`, `networks`.
The rail keeps the hosts, then the navigation with counts (no count for overview and map), then "Manage hosts", then the
gauges (hidden on the overview, which shows the same figures larger). Saved prefs with a known section stay valid; without a
saved section the app opens on `overview`. The container drawer, the stack pane and the ops bar work in every section
where they can be opened.

The ops bar is hidden while there is no operation at all, and visible (full height, never clipped) as soon as one exists. `.dm-main` becomes robust
against a missing banner row (explicit `grid-row`s or flex).

### Overview

Wide (>= 1000 px): KPI row, then attention (5/12) next to the container grid (7/12), then stack cards, then activity.

- **KPI tiles** (buttons that lead to the filtered view): running n / total; problems (neutral "0" when none); CPU; memory;
  Docker storage. One host in scope: large number plus a 60-point curve for CPU and memory. All hosts: one meter row per host (max 3,
  then "+N"), because host percentages cannot be added up. Storage: total, a segmented bar (images, containers, volumes,
  build cache) with a text legend, and the reclaimable amount.
- **Needs attention**: crashed (exit code), restarting, unhealthy, dead, unreachable hosts, host not prepared, failed operations.
  Each row: glyph, name, host chip under All hosts, plain reason with age, and one or two direct actions (Logs, Start, Restart,
  Retry, Edit host). At most 8, then "show all". Unreachable hosts are listed here instead of as a banner on this section.
  Nothing wrong: a small quiet "Everything is running" line, not a big empty box.
- **Container grid ("fleet")**: one cell per container, grouped by stack, singles last. Heat step from CPU (`data-heat` 0–5: <1, <5,
  <15, <40, <80, >=80 % of one core), legend under the grid. Problem cells use the status tone and a glyph; stopped cells are outlined;
  paused cells show the pause glyph; running without a sample is a flat neutral cell. Hover/focus shows a tooltip with name, state, CPU,
  memory. Click opens the container drawer. Roving tabindex with arrow keys. Max 60 cells per group and 400 in total; the rest folds
  into one "+N" cell that opens the containers section.
- **Stack cards**: problems first, then by name (never by live value, so nothing jumps); max 12, then "All stacks".
- **Activity**: newest first, up to 30 container events since the app opened (start, stop/die with exit code, oom, restart, health change,
  create, destroy) with relative time, one line each; repeats of the same container and action collapse into "×N". Empty: one muted line.

### Stacks

- Toolbar toggle **Cards / List** (saved). Cards are the default.
- **Card**: name, host chip (All hosts), status word only when it is not simply running, a service bar with one segment per service
  (max 12), CPU and memory as numbers with one CPU curve, port links, running-operation badge, "more" menu. The whole card
  opens the stack.
- List rows gain CPU/memory values. External projects and single containers keep their groups.
- **Stack pane**: the close button sits top right in the title line; path and uptime are one muted line; overview starts with
  total CPU/memory/network as small charts, then the services (name, state in words, image, load, port links). New tab `map`.

### Containers

- Columns: selection, status, name, image, ports, CPU, memory, actions. CPU and memory are separate columns with number and curve.
- **Sort** by status, name, image, CPU, memory (header buttons, `aria-sort`); third click returns to the default order. Values for a
  CPU/memory sort are frozen at the click and refreshed by the refresh button, so rows never jump under the pointer. A "group by
  stack" toggle (saved, default on); with grouping on, sorting applies inside the groups.
- **Selection** by checkbox, Space on a row, Shift for ranges. A selection bar replaces the filters: count, Start, Stop, Restart,
  Clear. Runs with 3 requests at a time, shows "3 of 8", ends with one summary toast. Protected containers are named in a
  confirmation and are left out unless confirmed. Not available in read-only.
- **Drawer**: header with Start/Stop and Restart as buttons, the rest (pause, kill, remove, copy id) in "more". Overview tab: four small charts (CPU,
  memory with limit, network in/out, disk read/write) with current value, hover crosshair and time; then connections (stack link,
  port links, networks, mounts with kind); then a compact fact list. Stopped containers show exit code and age instead of charts.

### Map

HTML buttons as nodes over one SVG for the edges, in a stage with pan and zoom (drag, wheel with Ctrl or pinch, +/−/fit
buttons). Layout is a pure deterministic function: same input, same picture. Under All hosts a segmented host picker
selects the host inside the view.

- **Host level**: three columns: published ports (one chip cluster per stack, on the row of its stack) → stacks and single containers
  → networks shared by two or more of them (ordered by barycentre). The default `bridge`, `host` and `none` networks are not drawn as links.
  Stacks without ports or shared networks go into a compact block below.
- **Stack level** (click a stack, or the `map` tab in the stack pane): ports → services in columns by dependency depth
  (label `com.docker.compose.depends_on`) → volumes and binds. Networks are chips above the picture; hover/focus marks their members.
- Nodes show name, state glyph when not healthy, and a CPU meter. Hover or focus highlights the whole connected path and dims the rest; the dash
  flow animation runs only on the highlighted path. Click on a service opens its container drawer. Arrow keys move between nodes; every node has an
  aria-label that names its connections. Above 120 nodes at host level: stopped singles fold into one node.

### Images, volumes, networks

Common frame: storage bar (images and volumes), filter chips All / In use / Unused, search, sortable table, "used by" as
container chips that open the drawer, host chip under All hosts, button "Clean up…" that opens the existing cleanup dialog on
that category (and preselects one item when started from a row).

- Images: name:tag (more tags as "+N"), size with a relative bar, used by, age, "untagged" badge.
- Volumes: name, size with bar (unknown: en dash), driver, used by, created. Volumes are never preselected for deletion by the list itself.
- Networks: name, driver, subnets, containers, built-in badge, "show on map".
- Server: `GET /hosts/{id}/volumes?sizes=1` adds `size` per volume from `dockerhost.CleanupSizeHints` (5 s limit, absent when unknown). Nothing else
  changes on the server.

### Narrow windows

<= 820 px: the rail is replaced by one row with a host select (all hosts included) and "Manage hosts", and a scrollable section
bar with icon and label. Drawer and stack pane cover the content. <= 560 px: KPI tiles in two columns, cards in one, tables reduce to name/state/CPU.
No horizontal page scroll at 400 px. Touch targets are 44 px with a coarse pointer.

## Modules

All classic scripts, no DOM work at load, under 1100 lines, loaded by `module-loader.js` in this order (new ones in bold):
model, stack-model, groups, charts, **insight**, **topology**, store, live, views, stacks, editor, ops, logs, terminal, panes, palette, dialogs,
newstack, **overview**, **containers**, **map**, **resources**, **shell**, root.

| File | Owns | Interface |
| --- | --- | --- |
| `docker-manager-insight.js` | pure derivations | `statusAge(status)` → `{phase:'up'\|'exited'\|…, n, unit}` or null; `attention(snap)`; `fleet(rows, opts)`; `heat(cpu)`; `sumRings(rings)`; `stackRings(stack, getRing)`; `storage(df)`; `foldEvents(list)`; `usage(containers, resources)` |
| `docker-manager-topology.js` | pure graph and layout | `hostGraph(input)`, `stackGraph(input)`, `layout(graph, size)` → nodes with x/y/w/h, edges as paths; `neighbours(graph, id)` |
| `docker-manager-charts.js` | SVG strings | existing functions plus `areaChart(series, opts)`, `segments(parts, opts)`, `meter(value, max, opts)` |
| `docker-manager-overview.js` | overview section | section object |
| `docker-manager-containers.js` | table extras: sorting, selection, bulk run, drawer overview with charts | section helpers used by the root |
| `docker-manager-map.js` | map section and the stack pane tab | section object plus `mount(el, {hostId, stack})` → `{update, dispose}` |
| `docker-manager-resources.js` | images, volumes, networks | one section object per kind |
| `docker-manager-shell.js` | skeleton markup, window menus, narrow bar, shared tooltip | used by the root |

**Section object**: `{ id, html(snap) , patch(el, snap), live(el, keys), loads(el), action(name, el, event) → bool, key(event) → bool, dispose() }`.
`html` is the structure; the root inserts it only when it changed and keeps the focus. `patch` writes numbers in place. `live` gets the
set of "host/id" keys with new stats. `loads` returns the container ids that need stats (`{host: [id]}`, max 50 per host).
Unknown `data-action`s are offered to the active section.

**Store additions**: `state.events` (ring of 120), `state.resources[kind][hostId]` = `{items, loading, error, at}` with `loadResources(kind, hostId)`,
host-stats ring (60) per host, host stats subscribed for all hosts in scope while the overview shows, stacks loaded once at start so
the count in the rail is right, `df` for every reachable host in scope on overview/images/volumes.

**Styles**: the existing file keeps shared parts. New files, one per owner: `desktop-app-docker-manager-overview.css`, `-map.css`,
`-resources.css`, `-containers.css` (also stack cards). The rules at the top of the existing file apply to all of them.

**Translations**: every owner writes `C:/disposable/docker-manager-polish/i18n/<area>.json` (`{key: {cs,da,de,…,zh}}`) and runs
`merge-i18n.mjs`, which merges all area files into `ui/lang/desktop/*.json`. Never edit the locale files by hand in parallel.

## Tests (the necessary minimum)

- Node (`scripts/test-docker-manager-ui.mjs`): statusAge, attention, fleet caps, sumRings, topology layout (deterministic, no overlaps, 120+ nodes),
  sorting, selection ranges, store events and resources; the existing style rules run over all Docker Manager CSS files.
- Go: volumes `sizes=1`; wiring and locale tests updated.
- Browser: existing tests adapted; one new test walks the seven sections, opens a drawer from the fleet, sorts, runs a bulk restart, drills into the map
  and checks the ops bar height without a banner.
- Pictures: the harness in `C:\disposable\docker-manager-polish` before/after, all 16 themes for overview and map, 400/760/1440 px, 400 containers.

## Tasks and file ownership

1. **Foundation** (alone, first): shell extraction, sections and loader, stubs of all new files, store additions, the four bugs, calm rows, insight + charts
   functions, narrow bar, i18n merge script, server `sizes=1`.
2. In parallel, each only in its own files: **A** overview; **B** containers + stack cards + both panes (`views.js`, `stacks.js`, `containers.js`, `groups.js`);
   **C** topology + map; **D** resources + cleanup dialog entry (`dialogs.js`).
   Changes to `docker-manager.js`, `store.js`, `shell.js`, `charts.js` and the shared stylesheet are small, additive and re-read right before the edit.
3. Coordinator: pictures, polish round, tests, one review, landing.
